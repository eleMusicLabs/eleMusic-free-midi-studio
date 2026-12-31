"""Exercise actual editor controls and decode downloads independently from Studio."""
from io import BytesIO
import re

import pytest

pw = pytest.importorskip("playwright.sync_api")
mido = pytest.importorskip("mido")
from test_playwright_e2e import live_server_url as live_server_url


def project(bars=5):
    def note(pitch, start, length):
        return {"midi": pitch, "onset_q": start, "dur_q": length, "velocity": 96}

    return {
        "title": "Boundary check", "key": "G", "bars": bars, "bpm": 120, "meter": "4/4",
        "quantize": {"grid": "0", "strength": 100, "swing": 50},
        "tracks": {
            "lead": {"notes": [note(67, 0, 1), note(69, 3.5, 1), note(71, 15.5, 1),
                               note(72, 16, 1), note(74, 17, 1)]},
            "perc": {"notes": [note(36, 1, .25)]},
        },
        "custom_parts": [{"name": "Low", "id": "part_1", "notes": [note(43, 5, .5)]}],
        "sections": [{"bar": 0, "label": "start"}, {"bar": 4, "label": "tail"}],
        "chord_overrides": [{"bar": 0, "symbol": "G/B"}, {"bar": 4, "symbol": "Dm7"}],
    }


@pytest.fixture(params=[("chromium", 1280), ("webkit", 320)])
def editor(request, live_server_url):
    engine, width = request.param
    with pw.sync_playwright() as driver, getattr(driver, engine).launch(headless=True) as browser:
        page = browser.new_page(viewport={"width": width, "height": 700}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(6000)
        page.goto(live_server_url + "/")
        pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]\d+"))
        page.evaluate("p=>window.eleMusicLoadMidiSession(p)", project())
        yield page
        assert errors == []


def session(page):
    return page.evaluate("window.eleMusicGetCurrentMidiSession()")


def download(page, button="#ms-export-mid-top"):
    if button == "#ms-export-mid-top" and not page.locator(button).is_visible():
        page.click("#ms-tools-button")
    with page.expect_download() as result:
        page.click(button)
    return result.value.path().read_bytes()


def decode(raw):
    midi = mido.MidiFile(file=BytesIO(raw))
    notes = []
    tick = 0
    for msg in mido.merge_tracks(midi.tracks):
        tick += msg.time
        if msg.type == "note_on" and msg.velocity:
            notes.append((msg.channel, msg.note, tick / midi.ticks_per_beat))
    return notes, tick / midi.ticks_per_beat


def test_changes_undo_separately(editor):
    original = download(editor)
    editor.select_option("#web-midi-key", "A")
    keyed = download(editor)
    assert decode(keyed) == decode(original) and keyed != original
    editor.fill("#web-midi-bpm", "96")
    editor.locator("#web-midi-bpm").blur()
    slower = download(editor)
    assert session(editor)["bpm"] == 96
    editor.click("#web-midi-undo")
    assert session(editor)["title"] == "Boundary check"
    assert download(editor) == keyed
    editor.click("#web-midi-undo")
    assert download(editor) == original
    editor.click("#ms-redo-btn")
    editor.click("#ms-redo-btn")
    assert download(editor) == slower


def test_four_bar_copy(editor):
    original = download(editor)
    assert decode(original)[1] == 18
    editor.select_option("#ms-bars-select", "4")
    copy = download(editor)
    notes, end = decode(copy)
    assert end == 16 and all(t < 16 for _, _, t in notes)
    assert len(notes) == 5
    assert len(session(editor)["tracks"]["lead"]["notes"]) == 5
    editor.click("#web-midi-undo")
    assert download(editor) == original
    editor.click("#ms-redo-btn")
    assert download(editor) == copy


def test_review_audition_apply_undo(editor):
    original = download(editor)
    # Disconnect the test browser's final output while reading the real synth voices.
    editor.evaluate("""() => {
      window.frequencies = [];
      const schedule = AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime = function(value, time) {
        window.frequencies.push([value,time]);
        return schedule.call(this,value,time);
      };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function(destination,...args) {
        if(destination === this.context.destination) return destination;
        return connect.call(this,destination,...args);
      };
    }""")
    editor.fill("#ms-word-edit", "Transpose to A and set tempo to 96 BPM")
    editor.click("#ms-review-edit")
    pw.expect(editor.locator("#ms-edit-preview")).to_contain_text("G major to A major")
    editor.click("#ms-hear-before")
    def onset(hz):
        values = editor.evaluate("window.frequencies")
        return next(t for v, t in values if abs(v - hz) < .01)

    assert onset(440) - onset(391.995) == pytest.approx(3.5 * 60 / 120, abs=.001)
    editor.evaluate("window.frequencies=[]")
    editor.click("#ms-hear-after")
    assert onset(493.883) - onset(440) == pytest.approx(3.5 * 60 / 96, abs=.001)
    assert download(editor) == original
    editor.click("#ms-apply-edit")
    after = download(editor)
    new = session(editor)
    assert (new["key"], new["bpm"]) == ("A", 96)
    assert [s["symbol"] for s in new["chord_overrides"]] == ["A/C#", "Em7"]
    assert decode(after)[0] == [(c, n if c == 9 else n + 2, t) for c, n, t in decode(original)[0]]
    editor.click("#ms-undo-edit")
    assert download(editor) == original
    editor.click("#ms-redo-btn")
    assert download(editor) == after
    assert editor.evaluate("document.documentElement.scrollWidth <= innerWidth")


def test_bad_or_stale_edits_do_not_apply(editor):
    original = download(editor)
    for text in ("transpose to A and erase all", "down 13 semitones", "set tempo to 800 BPM",
                 "transpose to C minor", "up 1 semitone and down 1 semitone"):
        editor.fill("#ms-word-edit", text)
        editor.click("#ms-review-edit")
        assert not editor.locator("#ms-apply-edit").is_visible()
    editor.fill("#ms-word-edit", "down one whole step")
    editor.click("#ms-review-edit")
    editor.click("#ms-cancel-edit")
    assert download(editor) == original
    editor.click("#ms-review-edit")
    editor.select_option("#web-midi-key", "F")
    editor.click("#ms-apply-edit")
    pw.expect(editor.locator("#ms-edit-preview")).to_contain_text("score changed")
    assert session(editor)["key"] == "F"
    assert decode(download(editor)) == decode(original)


def test_independent_excerpt(editor):
    source = project(32)
    editor.evaluate("p=>window.eleMusicLoadMidiSession(p)", source)
    original = download(editor)
    editor.fill("#ms-range-from", "2")
    editor.fill("#ms-range-to", "5")
    pw.expect(editor.locator("#ms-range-count")).to_contain_text("1 shortened")
    notes, end = decode(download(editor, "#ms-range-export"))
    assert end == 16
    assert notes == [(0, 69, 0), (5, 43, 1), (0, 71, 11.5), (0, 72, 12), (0, 74, 13)]
    assert download(editor) == original
    for a,b in [("2", "1"), ("0", "1"), ("-2", "2"), ("6", "9"), ("1", "513"), ("2.5", "4")]:
        editor.fill("#ms-range-from", a)
        editor.fill("#ms-range-to", b)
        assert editor.locator("#ms-range-export").is_disabled()
    assert session(editor)["bars"] == 32
    assert download(editor) == original


def test_meter_grid_and_extreme_pitch(editor):
    original = download(editor)
    editor.select_option("#ms-meter-only", "3/4")
    assert session(editor)["meter"] == "3/4"
    assert decode(download(editor, "#ms-range-export"))[1] == 12
    editor.select_option("#ms-q-grid", "4")
    editor.click("#web-midi-undo")
    assert session(editor)["quantize"]["grid"] == "0"
    assert session(editor)["meter"] == "3/4"
    editor.click("#web-midi-undo")
    assert download(editor) == original
    source = project()
    source["tracks"]["lead"]["notes"][0]["midi"] = 108
    editor.evaluate("p=>window.eleMusicLoadMidiSession(p)", source)
    editor.fill("#ms-word-edit", "Up one semitone and set tempo to 90 BPM")
    editor.click("#ms-review-edit")
    pw.expect(editor.locator("#ms-edit-preview")).to_contain_text("outside")
    assert not editor.locator("#ms-apply-edit").is_visible()
    assert session(editor)["bpm"] == 120


def test_two_clause_edit_keeps_minor_mode(editor):
    source = project()
    source["key"] = "Gm"
    editor.evaluate("p=>window.eleMusicLoadMidiSession(p)", source)
    original = download(editor)
    editor.fill("#ms-word-edit", "Move this up a whole step and slow it to 96 BPM.")
    editor.click("#ms-review-edit")
    pw.expect(editor.locator("#ms-edit-preview")).to_contain_text("G minor to A minor")
    editor.click("#ms-apply-edit")
    assert (session(editor)["key"], session(editor)["bpm"]) == ("Am", 96)
    editor.click("#ms-undo-edit")
    assert download(editor) == original


def test_single_track_respects_explicit_bars(editor):
    editor.select_option("#ms-bars-select", "4")
    editor.select_option("#ms-export-sheet-fmt", "fmt0_mid")
    raw = download(editor, "#ms-export-sheet-btn")
    assert mido.MidiFile(file=BytesIO(raw)).type == 0
    notes, end = decode(raw)
    assert end == 16 and len(notes) == 5 and all(t < 16 for _, _, t in notes)
    assert not session(editor).get("practice")
    assert len(session(editor)["tracks"]["lead"]["notes"]) == 5
