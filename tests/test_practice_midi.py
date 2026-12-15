"""Source identity and beat-domain regression tests for MIDI practice projects."""
from __future__ import annotations

import json
from pathlib import Path
import struct

from fastapi.testclient import TestClient
import pytest

from app import midi_engine as me
from app.main import app


SCORE = json.loads((Path(__file__).parent / "fixtures/practice/expected.json").read_text())["parts"]


def _file(*tracks, ppq=480, fmt=None):
    kind = int(len(tracks) > 1) if fmt is None else fmt
    return b"MThd" + struct.pack(">IHHH", 6, kind, len(tracks), ppq) + b"".join(tracks)


def _events(notes, ch=0):
    events = []
    for start, duration, pitch in notes:
        events.extend([
            (start, 1, bytes([0x90 | ch, pitch, 80])),
            (start + duration, 0, bytes([0x80 | ch, pitch, 0])),
        ])
    return events


def _lines(variant):
    tempo = (0, -2, b"\xff\x51\x03" + round(60_000_000 / 88).to_bytes(3, "big"))
    tracks = [me._encode_track([tempo, (0, -1, me._meta_text(3, "Tempo"))])]
    combined = []
    for i, (name, line) in enumerate(SCORE.items()):
        notes = [(q * 480, length * 480, pitch) for q, length, pitch in line]
        events = _events(notes, i if variant in ("named", "channels") else 0)
        combined.extend(events)
        tracks.append(me._encode_track([(0, -1, me._meta_text(3, name)), *events]))
    if variant == "channels":
        return _file(me._encode_track([tempo, *combined]))
    if variant == "ambiguous":
        # A single physical G4 for the unison, one channel and no voice assignment.
        return _file(me._encode_track([tempo, *sorted(set(combined))]))
    return _file(*tracks)


def _practice(raw):
    return me.import_midi_to_session(raw, fallback_title="Rehearsal", practice=True)


@pytest.mark.parametrize("variant", ["named", "tracks", "channels"])
def test_explicit_midi_lines_survive_unisons_and_crossings(variant):
    session = _practice(_lines(variant))
    assert session["practice"] is True and session["practice_ppq"] == 480
    assert session["title"] == "Rehearsal"
    assert session["bars"] == 8 and session["bpm"] == 88
    assert session["quantize"]["grid"] == "0" and session["quantize"]["strength"] == 0
    assert not any(t["notes"] for t in session["tracks"].values())
    assert len(session["custom_parts"]) == 4
    for i, (part, (label, line)) in enumerate(zip(session["custom_parts"], SCORE.items()), 1):
        assert part["id"] == f"part_{i}" and part["patch"] == "piano"
        assert part["name"] == (f"Track 1, channel {i}" if variant == "channels" else label)
        assert [[n["onset_q"], n["dur_q"], n["midi"]] for n in part["notes"]] == line
        assert all(n["velocity"] == 80 for n in part["notes"])
    for i in range(4):
        for state in ("solo", "muted"):
            edited = json.loads(json.dumps(session))
            edited["custom_parts"][i][state] = True
            result = _practice(me.export_session_to_midi_bytes(me.normalize_session(edited)))
            selected = [cp for j, cp in enumerate(session["custom_parts"]) if (j == i) == (state == "solo")]
            assert [p["notes"] for p in result["custom_parts"]] == [p["notes"] for p in selected]


def test_ambiguous_file_stays_together_only_when_requested():
    raw = _lines("ambiguous")
    client = TestClient(app)
    headers = {"X-File-Name": "ensemble.mid"}
    normal = client.post("/api/import", content=raw, headers=headers).json()
    assert normal["ok"] and not normal["session"].get("practice")
    assert len([t for t in normal["session"]["tracks"].values() if t["notes"]]) == 3
    practice = client.post("/api/import", content=raw, headers={**headers, "X-Practice-Parts": "1"}).json()
    assert practice["ok"] and practice["summary"]["warnings"]
    part, = practice["session"]["custom_parts"]
    assert part["name"] == "Track 1, channel 1" and len(part["notes"]) == 95


def test_edited_project_round_trip_preserves_names_group_source_and_last_bar():
    session = _practice(_lines("tracks"))
    one, two, *_ = session["custom_parts"]
    one.update(name="Voice A", practice_group=" High\n voices ", solo=True)
    two.update(name="Voice B", practice_group="High voices")
    two["notes"][-1]["raw_onset_q"] = 32
    response = TestClient(app).post("/api/import", json={"session": session},
                                   headers={"X-File-Name": "practice.json"})
    saved = response.json()["session"]
    assert saved["bars"] == 9 and saved["practice"] is True
    first, second, *_ = saved["custom_parts"]
    assert first["name"] == "Voice A" and first["source_label"] == one["source_label"]
    assert second["name"] == "Voice B" and second["source_label"] == two["source_label"]
    assert first["practice_group"] == second["practice_group"] == "High voices"
    assert first["solo"] and not second["active"] and not second["muted"]
    first["solo"] = False
    assert all(cp["active"] for cp in me.normalize_session(saved)["custom_parts"])


@pytest.mark.parametrize("export", [me.export_session_to_midi_bytes, me.export_session_to_format0_midi_bytes])
def test_one_tick_running_status_and_original_resolution(export):
    # Note-on velocity zero under running status ends the note.
    body = b"\x01\x90\x3c\x49\x01\x3c\x00\x00\xff\x2f\x00"
    session = _practice(_file(b"MTrk" + struct.pack(">I", len(body)) + body, ppq=960))
    notes = session["custom_parts"][0]["notes"]
    assert len(notes) == 1 and notes[0]["velocity"] == 73
    assert notes[0]["onset_q"] == notes[0]["dur_q"] == round(1 / 960, 6)
    exported = export(session)
    assert int.from_bytes(exported[12:14], "big") == 960
    assert _practice(exported)["custom_parts"][0]["notes"] == notes


def test_duplicate_names_untrusted_metadata_and_drums():
    tracks = []
    for ch in (1, 2, 9):
        tracks.append(me._encode_track([
            (0, -3, me._meta_text(3, "Duet\x00 ")),
            (0, -2, me._meta_text(1, '@ELEMUSIC_PART:{"name":"Wrong","id":"lead"}')),
            *_events([(0, 480, 37)], ch),
        ]))
    session = _practice(_file(*tracks))
    assert session["stats"]["pitched_notes"] == 2
    parts = session["custom_parts"]
    assert len({p["name"] for p in parts}) == 3
    assert all(p["name"].startswith("Duet · Track") and "\x00" not in p["name"] for p in parts)
    assert parts[-1]["patch"] == "studio_perc" and parts[-1]["channel"] == 9
    assert parts[-1]["notes"][0]["midi"] == 37


def test_tempo_change_warns_and_preserves_initial_120_meter_change_rejected():
    events = [(0, -2, b"\xff\x51\x03\x07\xa1\x20"), (240, -1, b"\xff\x51\x03\x09\x27\xc0"),
              *_events([(0, 480, 65)])]
    session = _practice(_file(me._encode_track(events)))
    assert session["bpm"] == 120 and any("steady 120" in w for w in session["practice_warnings"])
    events.append((480, 0, b"\xff\x58\x04\x03\x02\x18\x08"))
    with pytest.raises(me.MidiStudioError, match="time signature"):
        _practice(_file(me._encode_track(events)))


def test_limits_reject_entire_input_without_silent_loss():
    track = me._encode_track(_events([(0, 480, 60)]))
    assert len(_practice(_file(*([track] * 12)))["custom_parts"]) == 12
    with pytest.raises(me.MidiStudioError, match="12 parts"):
        _practice(_file(*([track] * 13)))
    with pytest.raises(me.MidiStudioError, match="8,000"):
        _practice(_file(me._encode_track(_events([(i, 1, 60) for i in range(8001)]))))
    with pytest.raises(me.MidiStudioError, match="512"):
        _practice(_file(me._encode_track(_events([(480 * 512 * 4, 1, 60)]))))


@pytest.mark.parametrize("raw", [
    _file(me._encode_track(_events([(0, 480, 60)])), fmt=2),
    _file(me._encode_track(_events([(0, 480, 60)])))[:-1],
    _file(b"MTrk\x00\x00\x00\x03\x00\x90\x40"),
    _file(b"MTrk\x00\x00\x00\x05\x80\x80\x80\x80\x00"),
    _file(me._encode_track([(0, 0, b"\x90\x40\x50")])),
    _file(me._encode_track([])),
])
def test_bad_midi_does_not_return_a_partial_session(raw):
    with pytest.raises(me.MidiStudioError):
        _practice(raw)


@pytest.mark.parametrize("export", [me.export_session_to_midi_bytes, me.export_session_to_format0_midi_bytes])
def test_final_rests_survive_solo_export(export):
    session = _practice(_file(
        me._encode_track(_events([(0, 480, 62)])),
        me._encode_track(_events([(8 * 480, 480, 60)])),
    ))
    assert not session["sections"]  # no invented chorus or verse markers
    session["custom_parts"][0]["solo"] = True
    result = _practice(export(me.normalize_session(session)))
    assert result["bars"] == session["bars"] == 3
    assert result["stats"]["total_notes"] == 1


def test_invalid_project_cannot_reassign_notes_to_another_track():
    session = _practice(_lines("named"))
    parts = session["custom_parts"]
    parts[1]["id"] = parts[0]["id"]
    with pytest.raises(me.MidiStudioError, match="unique track"):
        me.normalize_session(session)
    parts[1]["id"] = "lead"
    with pytest.raises(me.MidiStudioError, match="unique track"):
        me.normalize_session(session)


def test_existing_studio_tracks_retain_their_practice_group():
    session = me.normalize_session({
        "practice": True,
        "tracks": {"bass": {"display_name": "Cello", "practice_group": " Low  strings ",
                            "source_label": "String 4", "notes": [{"midi": 48, "onset_q": 0, "dur_q": 1}]}},
        "custom_parts": [{"name": "Viola", "practice_group": "Low strings",
                          "notes": [{"midi": 55, "onset_q": 0, "dur_q": 1}]}],
    })
    bass = session["tracks"]["bass"]
    assert bass["display_name"] == "Cello" and bass["source_label"] == "String 4"
    assert bass["practice_group"] == session["custom_parts"][0]["practice_group"] == "Low strings"
