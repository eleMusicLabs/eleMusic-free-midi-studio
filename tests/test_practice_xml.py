"""Exercise the opt-in practice path through Studio's public import contract."""
from io import BytesIO
import json
from pathlib import Path
import zipfile

from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.practice import import_parts
from app.midi_engine import MidiStudioError

client = TestClient(app)
FIXTURES = Path(__file__).parent / "fixtures" / "practice"
SHARED = (FIXTURES / "shared.musicxml").read_bytes()
EXPECTED = json.loads((FIXTURES / "expected.json").read_text())["parts"]


def _post(data, name="test.musicxml", *, practice=True):
    headers = {"X-File-Name": name}
    if practice:
        headers["X-Practice-Parts"] = "1"
    return client.post("/api/import", headers=headers, content=data)


def _archive(score, manifest=None):
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/container.xml", manifest or
                   '<container><rootfiles><rootfile full-path="scores/test.musicxml"/></rootfiles></container>')
        z.writestr("other.xml", b"<not-a-score/>")
        z.writestr("scores/test.musicxml", score)
    return buf.getvalue()


def _score(*measures, attrs="", count=1):
    body = "".join(
        f'<measure number="{j}">' + (
            f"<attributes><divisions>3</divisions><time><beats>4</beats><beat-type>4</beat-type></time>{attrs}</attributes>"
            if j == 1 else ""
        ) + m + "</measure>" for j, m in enumerate(measures, 1)
    )
    names = "".join(f'<score-part id="P{i}"><part-name>Line {i}</part-name></score-part>' for i in range(count))
    parts = "".join(f'<part id="P{i}">{body}</part>' for i in range(count))
    return f"<score-partwise><part-list>{names}</part-list>{parts}</score-partwise>".encode()


def _note(step="C", duration=12, *, staff=1, voice="1", extra=""):
    return (f"<note><pitch><step>{step}</step><octave>4</octave></pitch><duration>{duration}</duration>"
            f"<voice>{voice}</voice><staff>{staff}</staff>{extra}</note>")


def _read(data):
    return import_parts(data, ext=".musicxml", fallback_title="Practice")


def _events(part):
    return [[n["onset_q"], n["dur_q"], n["midi"]] for n in part["notes"]]


@pytest.mark.parametrize("compressed", [False, True])
def test_shared_voices_are_separate_through_unisons_and_crossings(compressed):
    result = _post(_archive(SHARED), "compressed.MXL") if compressed else _post(SHARED)
    assert result.status_code == 200
    body = result.json()
    session = body["session"]
    assert body["summary"]["total_notes"] == 96
    assert body["summary"]["warnings"]
    assert session["practice"] and session["bpm"] == 88 and session["bars"] == 8
    assert session["quantize"]["grid"] == "0"
    assert not any(t["notes"] for t in session["tracks"].values())
    assert not body["detected_chords"]
    parts = session["custom_parts"]
    assert [p["name"] for p in parts] == ["Upper · Voice 1", "Upper · Voice 2", "Lower · Voice 1", "Lower · Voice 2"]
    for i, (part, expected) in enumerate(zip(parts, EXPECTED.values(), strict=True)):
        assert part["id"] == f"part_{i + 1}" and "Staff 1" in part["source_label"]
        assert _events(part) == expected


def test_arrangement_import_still_uses_default_roles():
    session = _post(SHARED, practice=False).json()["session"]
    assert not session.get("practice")
    assert sorted(len(t["notes"]) for t in session["tracks"].values() if t["notes"]) == [48, 48]


def test_named_part_transposition_unequal_voices_chords_and_ties():
    # Written notes have an explicit octave transposition and an octave clef.
    # Apply transpose exactly once and honor a tie that changes staff.
    attrs = ('<staves>2</staves><clef><sign>G</sign><clef-octave-change>-1</clef-octave-change></clef>'
             '<transpose><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>')
    one = ('<sound tempo="76"/>' + _note("D", 3, voice="inner", extra='<tie type="start"/>'))
    two = (_note("D", 3, staff=2, voice="inner", extra='<tie type="stop"/>') +
           _note("E", 9, staff=2, voice="inner") +
           '<backup><duration>12</duration></backup><forward><duration>3</duration></forward>' +
           _note("F", 9, voice="upper") +
           _note("A", 9, voice="upper").replace("<note>", "<note><chord/>"))
    session, summary = _read(_score(one, two, attrs=attrs))
    a, b = session["custom_parts"]
    assert "inner" in a["name"] and "upper" in b["name"]
    assert _events(a) == [[0, 2, 50], [2, 3, 52]]
    assert sorted(_events(b)) == [[2, 3, 53], [2, 3, 57]]
    assert any("Pickup" in w for w in summary["warnings"])
    assert any("Chords" in w for w in summary["warnings"])


def test_three_voice_tokens_and_reused_staff_numbers():
    rewind = "<backup><duration>12</duration></backup>"
    m = rewind.join([_note("C", voice="one"), _note("D", voice="two"), _note("E", voice="third"),
                     _note("C", staff=2, voice="one")])
    session, _ = _read(_score(m, attrs="<staves>2</staves>"))
    parts = session["custom_parts"]
    assert [p["notes"][0]["midi"] for p in parts] == [60, 62, 64, 60]
    assert len({p["name"] for p in parts}) == 4
    assert "Staff 2" in parts[-1]["source_label"]


def test_steady_tempo_simple_repeats_and_first_second_endings():
    session, summary = _read(_score(
        '<barline location="left"><repeat direction="forward"/></barline><sound tempo="80"/>' + _note(),
        '<barline location="left"><ending number="1" type="start"/></barline>' + _note("D") +
        '<barline><ending type="stop" number="1"/><repeat direction="backward"/></barline>',
        '<barline location="left"><ending number="2" type="start"/></barline><sound tempo="112"/>' + _note("E")
    ))
    assert session["bpm"] == 80 and session["bars"] == 4
    assert _events(session["custom_parts"][0]) == [[0, 4, 60], [4, 4, 62], [8, 4, 60], [12, 4, 64]]
    assert any("steady" in w for w in summary["warnings"])
    assert any("repeats" in w for w in summary["warnings"])


def test_musicxml_tuplets_and_whole_project_round_trip():
    data = _score(_note(duration=1) * 7).replace(b"<divisions>3", b"<divisions>7")
    session, _ = _read(data)
    assert session["practice_ppq"] % 7 == 0
    part = session["custom_parts"][0]
    assert part["name"] == "Line 0"
    assert [n["onset_q"] for n in part["notes"]] == pytest.approx([i/7 for i in range(7)], abs=1e-6)
    part.update(muted=True, name="Alto", practice_group="Voices")
    saved = _post(json.dumps(session).encode(), "project.json").json()
    restored = saved["session"]["custom_parts"][0]
    assert restored["source_label"] == part["source_label"] and restored["name"] == "Alto"
    assert restored["muted"] and restored["practice_group"] == "Voices"
    assert saved["summary"]["total_notes"] == 7


def test_limits_never_drop_extra_parts_or_long_endings():
    assert len(_read(_score(_note(), count=12))[0]["custom_parts"]) == 12
    with pytest.raises(MidiStudioError, match="12"):
        _read(_score(_note(), count=13))
    with pytest.raises(MidiStudioError, match="512"):
        _read(_score(*([_note()] * 513)))


@pytest.mark.parametrize("data", [
    b"<score-timewise/>",
    b"<score-partwise>",
    b"PKnot-xml",
    b"<!DOCTYPE score-partwise [<!ENTITY title 'Example'>]>" + SHARED,
    _archive(b"<!DOCTYPE score-partwise [<!ENTITY title 'Example'>]>" + SHARED),
    _archive(SHARED, b"<!DOCTYPE container [<!ENTITY title 'Example'>]><container/>"),
    _score(_note(duration=-1)),
    _score(_note("X")),
    _score(_note() + '<sound dacapo="yes"/>'),
    _score(_note(), '<attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>' + _note()),
])
def test_invalid_files_are_actionable_and_never_rerouted(data):
    result = _post(data)
    assert result.status_code == 400
    body = result.json()
    assert body["error"] == "import_failed" and body["message"] and "session" not in body


def test_preflight_and_create_context(monkeypatch):
    trusted = "https://elemusic-elemusic-free-midi-studio.hf.space"
    headers = {"Origin": trusted, "Access-Control-Request-Headers": "X-Practice-Parts"}
    response = client.options("/api/import", headers=headers)
    assert response.status_code == 204
    assert response.headers["access-control-allow-origin"] == trusted
    assert "X-Practice-Parts" in response.headers["access-control-allow-headers"]
    assert "X-Practice-Parts" not in client.options("/api/export/midi", headers=headers).headers["access-control-allow-headers"]
    headers["Origin"] = "https://example.org"
    assert "access-control-allow-origin" not in client.options("/api/import", headers=headers).headers
    monkeypatch.delenv("ELEMUSIC_CREATE_PUBLIC", raising=False)
    assert client.get("/").context["create_public"] is False
    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    assert client.get("/").context["create_public"] is True


def test_full_measure_rest_in_accompaniment_keeps_pickup_length():
    pickup = _note("C", 3)
    data = _score(pickup, _note("E"), count=2).decode()
    rest = '<note><rest measure="yes"/><duration>12</duration></note>'
    data = data.replace(pickup, rest, 1).encode()
    session, _ = _read(data)
    accompaniment, melody = session["custom_parts"]
    assert _events(accompaniment) == [[1, 4, 64]]
    assert _events(melody) == [[0, 1, 60], [1, 4, 64]]


def test_shared_repeat_boundary_and_written_tempo_word():
    music = _score(
        '<direction><direction-type><words>Allegro</words></direction-type></direction>' +
        _note() + '<barline location="right"><repeat direction="forward"/></barline>',
        _note("D"),
        '<barline location="left"><repeat direction="backward"/></barline>' + _note("E"))
    session, summary = _read(music)
    assert _events(session["custom_parts"][0]) == [[0, 4, 60], [4, 4, 62], [8, 4, 62], [12, 4, 64]]
    assert any("tempo word" in w for w in summary["warnings"])
    with pytest.raises(MidiStudioError, match="jumps"):
        _read(music.replace(b"Allegro", b"D.C. al fine"))


def test_numbered_pickup_round_trips_without_padding_or_moving_events():
    data = _score(_note("C",3), _note("E"), _note("G",9))
    for i in range(1,4):
        data = data.replace(f'number="{i}"'.encode(),f'number="{i-1}"'.encode())
    session, summary = _read(data)
    assert session["practice_pickup"] == dict(meter="4/4", quarters=1, bars=2, end=8)
    assert any("Pickup" in w and "bar 1" in w for w in summary["warnings"])
    assert _events(session["custom_parts"][0]) == [[0,1,60],[1,4,64],[5,3,67]]
    def restore(metadata):
        return import_parts(json.dumps({**session, "practice_pickup":metadata}).encode(),
                            ext=".json",fallback_title="Reopened")[0]
    info = session["practice_pickup"]
    assert restore(info)["practice_pickup"] == info
    for bad in [None, [], {**info,"end":7}, {**info,"bars":4096}, {**info,"meter":"3/4"},
                {**info,"quarters":-1}, {**info,"quarters":True}, {**info,"quarters":"1"}]:
        assert "practice_pickup" not in restore(bad)
    assert "practice_pickup" not in _read(data.replace(b'number="2"', b'number="4"'))[0]
