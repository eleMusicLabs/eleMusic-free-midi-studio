"""Clocked notes stay on the arpeggiator's subdivision in the browser and during server normalization."""
import math

import pytest
from playwright.sync_api import sync_playwright, expect
from test_playwright_e2e import live_server_url

from app.midi_engine import normalize_session


def test_shared_session_preserves_clocked_notes_and_still_quantizes_keyboard_input():
    source = {"quantize": {"grid": "16", "strength": 1}, "tracks": {"chords": {"notes": [
        {"midi": 59, "onset_q": .125, "dur_q": .0625, "fromGrid": True},
        {"midi": 55, "onset_q": .16, "dur_q": .2},
        {"midi": 52, "onset_q": .16, "dur_q": .2, "fromGrid": "true"},
    ]}}}
    for _ in range(2):  # save then collect
        source = normalize_session(source)
        notes = {n["midi"]: n for n in source["tracks"]["chords"]["notes"]}
        assert notes[59]["fromGrid"] is True and notes[59]["onset_q"] == .125 and notes[59]["dur_q"] == .0625
        assert notes[55]["onset_q"] == notes[52]["onset_q"] == .25
        assert "fromGrid" not in notes[55] and "fromGrid" not in notes[52]


@pytest.mark.parametrize("browser_name", ["chromium", "webkit"])
def test_slow_capture_preserves_first_attack_and_all_clocked_subdivisions(live_server_url, browser_name):
    with sync_playwright() as pw:
        browser = getattr(pw, browser_name).launch()
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.goto(live_server_url)
        page.locator("#ms-new-blank-btn").click()
        page.locator('[data-ms-deck="chords"]').click()
        page.select_option("#ms-arp-order", "random")
        page.select_option("#ms-arp-rate", "32")
        page.select_option("#ms-arp-gate", "0.38")
        page.locator("#ms-freeplay-btn").click()
        pad = page.locator(".ms-chord-sym").first
        pad.scroll_into_view_if_needed()
        box = pad.bounding_box()
        page.evaluate("""() => {
          const stringify = JSON.stringify, set = AudioParam.prototype.setValueAtTime;
          const start = OscillatorNode.prototype.start, hz = new WeakMap(), attacks = new Map();
          let delayed = false;
          JSON.stringify = function(o) {
            if (!delayed && o?.notes && o.patch && new Error().stack.includes('pushUndoSnapshot')) {
              delayed = true;
              const end = performance.now() + 40;
              while (performance.now() < end) {}
            }
            return stringify.apply(this, arguments);
          };
          AudioParam.prototype.setValueAtTime = function(v) { hz.set(this, v); return set.apply(this, arguments); };
          OscillatorNode.prototype.start = function(at) {
            if (hz.has(this.frequency) && !attacks.has(at)) attacks.set(at, hz.get(this.frequency));
            return start.apply(this, arguments);
          };
          window.stopArpProbe = () => {
            JSON.stringify = stringify;
            AudioParam.prototype.setValueAtTime = set;
            OscillatorNode.prototype.start = start;
            return {delayed, frequencies: Array.from(attacks.values())};
          };
        }""")
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        try:
            page.wait_for_function("() => window.eleMusicGetCurrentMidiSession().tracks.chords.notes.length >= 8")
        finally:
            page.mouse.up()
        probe = page.evaluate("stopArpProbe()")
        expected = [59, 55, 48, 52] * 2
        assert probe["delayed"] and [round(69 + 12 * math.log2(f / 440)) for f in probe["frequencies"][:8]] == expected
        read = "() => window.eleMusicGetCurrentMidiSession().tracks.chords.notes.slice(0,8).map(n=>[n.midi,n.onset_q,n.dur_q])"
        exact = [[p, i / 8, .0625] for i, p in enumerate(expected)]
        assert page.evaluate(read) == exact
        expect(page.locator("#ms-draft-status")).to_contain_text("saved", ignore_case=True)
        page.reload()
        page.wait_for_function("() => window.eleMusicGetCurrentMidiSession?.().tracks.chords.notes.length >= 8")
        assert page.evaluate(read) == exact
        browser.close()
