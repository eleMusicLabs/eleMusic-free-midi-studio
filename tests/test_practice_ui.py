"""Practice in the actual editor. Check the downloaded notes and audio independently of its mixer."""
from __future__ import annotations

import cmath
from collections import Counter
from fractions import Fraction
from io import BytesIO
import json
from pathlib import Path
import re
import struct
import wave

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url

def _vlq_decode(data, pos):
    """Read SMF variable-length fields independently of the server decoder."""
    value = 0
    for _ in range(4):
        byte = data[pos]
        pos += 1
        value = (value << 7) | (byte & 127)
        if byte < 128:
            return value, pos
    raise AssertionError("bad MIDI length")


FIXTURES = Path(__file__).parent / "fixtures" / "practice"
SCORE = FIXTURES / "shared.musicxml"
PARTS = json.loads((FIXTURES / "expected.json").read_text())["parts"]


@pytest.fixture
def studio(live_server_url, monkeypatch, request):
    engine, width = getattr(request, "param", ("chromium", 1360))
    monkeypatch.delenv("ELEMUSIC_CREATE_PUBLIC", raising=False)
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        browser = browser_type.launch()
        errors = []
        try:
            page = browser.new_page(viewport={"width": width, "height": 850}, has_touch=width < 600)
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(live_server_url + "/", wait_until="domcontentloaded")
            pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]\d+"))
            yield page
            assert not errors
        finally:
            browser.close()


def _review(page, source=SCORE):
    if not page.locator("#ms-practice-panel").is_visible():
        page.click("#ms-practice-open")
    pw.expect(page.locator("#ms-practice-panel")).to_be_visible()
    page.set_input_files("#ms-practice-file", source)
    pw.expect(page.locator("#ms-practice-review")).to_be_visible()


def _practice(page):
    _review(page)
    labels = page.locator("#ms-practice-review [data-practice-name]")
    pw.expect(labels).to_have_count(4)
    for i, name in enumerate(PARTS):
        # The shared staves only identify Upper/Lower and two voice IDs each.
        assert labels.nth(i).input_value() not in PARTS
        labels.nth(i).fill(name)
    page.click("#ms-practice-confirm")
    pw.expect(page.locator("#ms-practice-review")).to_be_hidden()
    pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 96")
    pw.expect(page.locator("#ms-practice-part option")).to_have_count(4)


def _download(page, selector):
    with page.expect_download(timeout=10000) as job:
        page.click(selector)
    return job.value.path().read_bytes()


def _mix(page, mode):
    item = page.locator(f'[data-practice-mix="{mode}"]')
    item.click()
    pw.expect(item).to_have_attribute("aria-pressed", "true")


def _midi_notes(raw):
    """Read Studio's format 1 events, ignoring metadata hints used by the product importer."""
    assert raw[:4] == b"MThd"
    length, fmt, tracks, ppq = struct.unpack_from(">IHHH", raw, 4)
    assert length == 6 and fmt == 1 and ppq > 0
    pos = 14
    result = Counter()
    for _ in range(tracks):
        assert raw[pos:pos + 4] == b"MTrk"
        pos += 8
        end = pos + int.from_bytes(raw[pos - 4:pos], "big")
        name, tick, active = "", 0, {}
        while pos < end:
            delta, pos = _vlq_decode(raw, pos)
            tick += delta
            status = raw[pos]
            pos += 1
            if status == 0xff:
                kind = raw[pos]
                size, pos = _vlq_decode(raw, pos + 1)
                if kind == 3:
                    name = raw[pos:pos + size].decode()
                pos += size
                continue
            if status >> 4 in (0xc, 0xd):
                pos += 1
                continue
            key, velocity = raw[pos:pos + 2]
            pos += 2
            note = status & 15, key
            if status >> 4 == 9 and velocity:
                assert note not in active
                active[note] = tick
            elif status >> 4 in (8, 9):
                onset = active.pop(note)
                result[name, Fraction(onset, ppq), Fraction(tick - onset, ppq), key] += 1
        assert pos == end and not active
    assert pos == len(raw)
    return result


def _expected(names):
    return Counter((label, *event) for label in names for event in PARTS[label])


def test_every_practice_midi_keeps_the_correct_voice_at_crossings_and_unisons(studio):
    _practice(studio)
    for i, name in enumerate(PARTS, start=1):
        studio.select_option("#ms-practice-part", value=f"part_{i}")
        for mode, included in (("solo", [name]), ("minus", PARTS.keys() - {name})):
            _mix(studio, mode)
            assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(included)
    _mix(studio, "all")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(PARTS)


def _crossing_energy(raw, bpm):
    # At bar 5 the alto crosses above soprano. Check the instrumental guide
    # itself, since a correct MIDI export alone cannot catch an ignored WAV mix.
    with wave.open(BytesIO(raw)) as wav:
        sr = wav.getframerate()
        assert wav.getsampwidth() == 2 and wav.getnchannels() == 2
        assert wav.getnframes() >= int(32 * 60 / bpm * sr)
        wav.setpos(int((16 * 60 / bpm + 0.10) * sr))
        samples = [left for left, _ in struct.iter_unpack("<hh", wav.readframes(sr // 3))]

    def energy(freq):
        w = -2j * cmath.pi * freq / sr
        return abs(sum(sample * cmath.exp(w * i) for i, sample in enumerate(samples)))

    return energy(440), energy(392)


def test_practice_wav_emphasis_and_minus_one_follow_the_playback_tempo(studio):
    _practice(studio)
    studio.select_option("#ms-practice-part", value="part_2")
    studio.fill("#ms-practice-bpm", "76")
    studio.locator("#ms-practice-bpm").blur()
    for mode in ("focus", "minus"):
        _mix(studio, mode)
        alto, soprano = _crossing_energy(_download(studio, "#ms-practice-wav"), 76)
        if mode == "focus":
            assert alto > 2 * soprano > 0
        else:
            assert soprano > 5 * alto


def test_cancel_preserves_the_draft_and_standard_import_keeps_its_own_path(studio):
    before = _download(studio, "#ms-export-mid-top")
    _review(studio)
    studio.locator("[data-practice-name]").first.fill("Should never be applied")
    studio.click("#ms-practice-cancel")
    pw.expect(studio.locator("#ms-practice-review")).to_be_hidden()
    assert _download(studio, "#ms-export-mid-top") == before
    with studio.expect_response("**/api/import") as req:
        studio.set_input_files("#ms-import-file", SCORE)
    assert req.value.ok
    assert req.value.request.headers.get("x-practice-parts") != "1"
    pw.expect(studio.locator("#web-midi-notes")).to_have_text("Notes: 96")
    pw.expect(studio.locator("#ms-practice-review")).to_be_hidden()


def test_saved_practice_keeps_all_voices_while_soloed(studio):
    _practice(studio)
    studio.select_option("#ms-practice-part", value="part_2")
    _mix(studio, "solo")
    saved = _download(studio, "#ms-practice-save")
    parts = json.loads(saved)["custom_parts"]
    assert [cp["name"] for cp in parts] == list(PARTS)
    assert [len(cp["notes"]) for cp in parts] == [24] * 4
    assert all(not cp.get("muted") and not cp.get("solo") for cp in parts)
    _review(studio, {"name": "practice.json", "mimeType": "application/json", "buffer": saved})
    labels = studio.locator("[data-practice-name]")
    assert [field.input_value() for field in labels.all()] == list(PARTS)
    studio.click("#ms-practice-confirm")
    _mix(studio, "all")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(PARTS)


@pytest.mark.parametrize("studio", [("chromium", 390), ("webkit", 390)], indirect=True)
def test_mobile_practice_loop_and_create_gate(studio):
    _practice(studio)
    pw.expect(studio.locator("#ms-practice-create")).to_be_hidden()
    assert studio.evaluate("document.documentElement.scrollWidth <= innerWidth")
    studio.select_option("#ms-practice-part", value="part_2")
    for selector in ("#ms-practice-from", "#ms-practice-to"):
        studio.fill(selector, "5")
        studio.locator(selector).blur()
    studio.check("#ms-practice-loop")
    studio.click("#ms-practice-play")
    pw.expect(studio.locator("#ms-practice-bar")).to_contain_text("Bar 5")
    _mix(studio, "minus")
    pw.expect(studio.locator("#ms-practice-bar")).to_contain_text("Bar 5")
    studio.click("#ms-practice-play")
    pw.expect(studio.locator("#ms-practice-create")).to_be_hidden()
    _mix(studio, "solo")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == Counter(
        ("Alto", q - 16, dur, pitch) for q, dur, pitch in PARTS["Alto"] if 16 <= q < 20
    )


def test_public_create_link_is_opt_in(studio, monkeypatch):
    pw.expect(studio.locator("#ms-practice-create")).to_have_count(0)
    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    studio.reload()
    studio.click("#ms-practice-open")
    link = studio.locator("#ms-practice-create")
    pw.expect(link).to_be_visible()
    assert link.get_attribute("href").startswith("https://create.elemusiclabs.com/daw")
    assert "noopener" in link.get_attribute("rel").split()


def test_wav_has_the_last_chord_after_three_minutes(studio):
    # 32 bars at 40 BPM = 192 seconds. The ordinary WAV preview caps at 180.
    xml = SCORE.read_text().replace('tempo="88"', 'tempo="40"').replace(
        '</measure>\n  </part>',
        '<barline location="right"><repeat direction="backward" times="4"/></barline></measure>\n  </part>',
    )
    _review(studio, {"name": "repeat.musicxml", "mimeType": "application/xml", "buffer": xml.encode()})
    studio.click("#ms-practice-confirm")
    _mix(studio, "all")
    with studio.expect_download(timeout=30000) as wav_job:
        studio.click("#ms-practice-wav")
    with wave.open(str(wav_job.value.path())) as wav:
        rate = wav.getframerate()
        assert wav.getnframes() >= 192 * rate
        wav.setpos(186 * rate + rate // 10)
        assert any(wav.readframes(rate // 4))


def test_groups_preserve_independent_notes_and_reopen_in_the_same_project(studio):
    _practice(studio)
    studio.click("#ms-practice-edit")
    for i in (0, 1):
        studio.locator("[data-practice-group]").nth(i).fill("Upper voices")
    studio.click("#ms-practice-confirm")
    pw.expect(studio.locator("#ms-practice-part option")).to_have_count(3)
    studio.select_option("#ms-practice-part", label="Upper voices")
    _mix(studio, "solo")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(["Soprano", "Alto"])
    saved = _download(studio, "#ms-practice-save")
    _review(studio, {"name": "sections.json", "mimeType": "application/json", "buffer": saved})
    assert studio.locator("[data-practice-group]").nth(1).input_value() == "Upper voices"
    studio.click("#ms-practice-confirm")
    studio.select_option("#ms-practice-part", label="Upper voices")
    _mix(studio, "minus")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(["Tenor", "Bass"])
    studio.click("#ms-practice-close")
    assert _midi_notes(_download(studio, "#ms-export-mid-top")) == _expected(PARTS)


def test_practice_demo_deep_link_and_raw_short_notes(studio, live_server_url):
    studio.goto(live_server_url + "/?practice=1")
    pw.expect(studio.locator("#ms-practice-panel")).to_be_visible()
    studio.click("#ms-practice-demo")
    studio.click("#ms-practice-confirm")
    pw.expect(studio.locator("#ms-practice-part option")).to_have_count(4)
    studio.click('#ms-practice-ruler button[aria-label="Start at bar 5"]')
    pw.expect(studio.locator("#ms-practice-bar")).to_have_text("Bar 5 of 8")
    assert _midi_notes(_download(studio, "#ms-practice-midi")) == _expected(PARTS)
    project = json.loads(_download(studio, "#ms-practice-save"))
    project["practice_ppq"] = 960
    project["custom_parts"][0]["notes"][0]["dur_q"] = 1/960
    _review(studio, {"name": "short.json", "mimeType": "application/json", "buffer": json.dumps(project).encode()})
    studio.click("#ms-practice-confirm")
    _mix(studio, "solo")
    result = _midi_notes(_download(studio, "#ms-practice-midi"))
    assert ("Soprano", 0, Fraction(1, 960), 76) in result
    for control in ("#ms-q-grid", "#ms-q-strength", "#ms-swing"):
        assert studio.locator(control).input_value()


def test_failed_practice_import_and_undo_leave_the_editor_recoverable(studio):
    baseline = _download(studio, "#ms-export-mid-top")
    studio.click("#ms-practice-open")
    with studio.expect_response("**/api/import") as r:
        studio.set_input_files("#ms-practice-file", {"name":"broken.mid","mimeType":"audio/midi","buffer":b"MThd"})
    assert r.value.status == 400
    pw.expect(studio.locator("#ms-practice-message")).not_to_be_empty()
    assert _download(studio, "#ms-export-mid-top") == baseline
    _practice(studio)
    studio.click("#web-midi-undo")
    pw.expect(studio.locator("#ms-practice-panel")).to_be_hidden()
    assert _download(studio, "#ms-export-mid-top") == baseline


def test_reopen_with_one_core_track_solo_does_not_mute_the_other_tracks(studio):
    studio.click("#ms-practice-open")
    studio.locator('[data-track-id="lead"] button[aria-label^="Solo "]').click()
    original = _download(studio, "#ms-practice-save")
    _review(studio, {"name": "solo.json", "mimeType": "application/json", "buffer": original})
    studio.click("#ms-practice-confirm")
    saved = json.loads(_download(studio, "#ms-practice-save"))
    assert saved["tracks"]["lead"]["solo"]
    assert not saved["tracks"]["bass"]["muted"]
    assert not saved["tracks"]["chords"]["muted"]


@pytest.mark.parametrize("studio", [("chromium",1280), ("webkit",375)], indirect=True)
def test_pickup_stays_before_bar_one_in_rehearsal_and_excerpt(studio):
    from test_practice_xml import _score, _note
    data = _score(_note("C",3), *[_note(step) for step in "DEFGAB"])
    for i in range(1,8):
        data = data.replace(f'number="{i}"'.encode(),f'number="{i-1}"'.encode())
    _review(studio, {"name":"pickup.musicxml","mimeType":"application/xml","buffer":data})
    studio.click("#ms-practice-confirm")
    def bar(k): return studio.locator("#ms-practice-"+k)
    pw.expect(bar("bar")).to_have_text("Pickup before bar 1",timeout=3000)
    studio.locator('#ms-practice-paper [aria-label="Jump to bar 5"]').click()
    assert float(bar("seek").input_value()) == 17
    pw.expect(bar("bar")).to_have_text("Bar 5 of 6")
    bar("from").fill("5")
    bar("to").fill("6")
    bar("loop").check()
    pw.expect(bar("span")).to_contain_text("Bars 5 to 6")
    pw.expect(studio.locator(".pr-measure.in-loop")).to_have_count(2)
    def events(selector):
        return sorted((on,dur,pitch) for name,on,dur,pitch in _midi_notes(_download(studio,selector)))
    assert events("#ms-practice-midi") == [(0,4,69),(4,4,71)]
    with wave.open(BytesIO(_download(studio,"#ms-practice-wav"))) as wav:
        assert wav.getnframes()/wav.getframerate() == pytest.approx(8*.6+.25,abs=.001)
    saved = _download(studio,"#ms-practice-save")
    assert json.loads(saved)["practice_pickup"]["quarters"] == 1
    _review(studio, {"name":"saved.json","mimeType":"application/json","buffer":saved})
    bar("confirm").click()
    pw.expect(bar("bar")).to_have_text("Pickup before bar 1")
    bar("loop").uncheck()
    assert events("#ms-practice-midi")[0] == (0,1,60)
    bar("close").click()
    studio.evaluate("""() => {
      document.getElementById("ms-range-from").value=5;
      document.getElementById("ms-range-to").value=6;
      document.getElementById("ms-range-to").dispatchEvent(new Event("input"))
    }""")
    with studio.expect_download() as d:
        studio.locator("#ms-range-export").evaluate("button=>button.click()")
    assert sorted((o,t,n) for k,o,t,n in _midi_notes(d.value.path().read_bytes())) == [(0,4,69),(4,4,71)]
