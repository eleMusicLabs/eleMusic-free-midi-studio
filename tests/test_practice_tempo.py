"""Rehearsal speed changes the guide and transport, leaving the source score intact."""
from __future__ import annotations

import json

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url
from test_practice_ui import _download, studio as studio


def _demo(page):
    page.click("#ms-practice-open")
    page.click("#ms-practice-demo")
    page.click("#ms-practice-confirm")
    assert page.input_value("#web-midi-bpm") == "88"


def _midi_bpm(raw):
    # Standard MIDI Set Tempo stores microseconds per quarter note.
    start = raw.index(b"\xff\x51\x03") + 3
    return round(60_000_000 / int.from_bytes(raw[start:start + 3], "big"))


@pytest.mark.parametrize("studio", [("chromium", 1360), ("webkit", 390)], indirect=True)
def test_rehearsal_speed_is_temporary(studio):
    _demo(studio)
    if studio.locator("#ms-tools-button").is_visible():
        studio.locator("#ms-tools-button").click()
    baseline = _download(studio, "#ms-export-mid-top")
    assert _midi_bpm(baseline) == 88
    pw.expect(studio.locator("#ms-draft-status")).to_have_text("Saved locally in browser", timeout=10000)
    studio.evaluate("""() => {
        window.draftChanges = 0;
        new MutationObserver(() => window.draftChanges++).observe(
            document.querySelector('#ms-draft-status'), {childList: true, characterData: true, subtree: true});
    }""")
    studio.click("#ms-practice-slower")
    assert studio.input_value("#ms-practice-bpm") == "66"
    assert studio.input_value("#web-midi-bpm") == "88"
    assert _midi_bpm(_download(studio, "#ms-practice-midi")) == 66
    assert json.loads(_download(studio, "#ms-practice-save"))["bpm"] == 88
    assert _download(studio, "#ms-export-mid-top") == baseline
    studio.click("#ms-practice-close")
    studio.click("#ms-practice-open")
    assert studio.input_value("#ms-practice-bpm") == "88"
    studio.click("#ms-practice-slower")
    assert studio.input_value("#ms-practice-bpm") == "66"
    studio.click("#ms-practice-normal")
    assert studio.input_value("#ms-practice-bpm") == "88"
    studio.fill("#ms-practice-bpm", "70")
    studio.locator("#ms-practice-bpm").blur()
    assert studio.input_value("#ms-practice-bpm") == "70"
    assert studio.evaluate("window.draftChanges") == 0


def _expect_transport(page, bpm):
    # Compare playhead quarters and elapsed score time in the same animation
    # frame. This works without relying on the machine's playback/frame rate.
    page.wait_for_function("""bpm => {
        const quarters = Number(document.querySelector('#ms-practice-seek').value);
        const [minutes, seconds] = document.querySelector('#web-midi-timer').textContent.split(':').map(Number);
        return quarters > 16 && Math.abs(quarters * 60 / (minutes * 60 + seconds) - bpm) < 2;
    }""", arg=bpm, timeout=5000)


def test_live_rehearsal_tempo_and_exports(studio):
    _demo(studio)
    if studio.locator("#ms-tools-button").is_visible():
        studio.locator("#ms-tools-button").click()
    baseline = _download(studio, "#ms-export-mid-top")
    studio.click('#ms-practice-ruler button[aria-label="Start at bar 5"]')
    studio.click("#ms-practice-slower")
    studio.click("#ms-practice-play")
    _expect_transport(studio, 66)
    assert json.loads(_download(studio, "#ms-practice-save"))["bpm"] == 88
    assert _download(studio, "#ms-export-mid-top") == baseline
    studio.click("#ms-practice-normal")
    _expect_transport(studio, 88)
    studio.fill("#ms-practice-bpm", "56")
    studio.locator("#ms-practice-bpm").blur()
    _expect_transport(studio, 56)
    studio.click("#ms-practice-play")
    assert studio.input_value("#web-midi-bpm") == "88"
    studio.fill("#web-midi-bpm", "120")
    studio.locator("#web-midi-bpm").blur()
    assert studio.input_value("#ms-practice-bpm") == "120"
    studio.click("#ms-practice-slower")
    assert studio.input_value("#ms-practice-bpm") == "90"
