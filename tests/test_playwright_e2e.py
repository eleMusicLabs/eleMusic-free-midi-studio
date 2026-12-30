"""End-to-end Playwright browser verification for eleMusic Free MIDI Studio."""
from __future__ import annotations

import contextlib
import json
import re
from pathlib import Path
import socket
import threading
import time

from playwright.sync_api import expect, sync_playwright
import pytest
import uvicorn

from app.main import app


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture(scope="module")
def live_server_url() -> str:
    port = _free_port()
    cfg = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(cfg)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 10.0
    while not server.started and time.time() < deadline:
        time.sleep(0.05)
    assert server.started, "Uvicorn test server failed to start"
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)


def test_studio_desktop_and_mobile_e2e(live_server_url: str, tmp_path: Path) -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []

    with sync_playwright() as pw:
        # Keep the headless Web Audio clock in sync on loaded macOS runners.
        browser = pw.chromium.launch(headless=True, args=["--audio-buffer-size=2048"])
        context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.add_init_script(
            """
            window.__cspViolations = [];
            document.addEventListener("securitypolicyviolation", function (e) {
              window.__cspViolations.push(e.violatedDirective + ":" + e.blockedURI);
            });
            """
        )

        page.goto(live_server_url + "/", wait_until="networkidle")

        # 1. Starter score ("Ode to Joy") auto-loads cleanly with >60 notes and zero overflow
        page.wait_for_function(
            """() => {
              const el = document.getElementById('web-midi-notes');
              if (!el) return false;
              const m = el.textContent.match(/(\\d+)/);
              return m && Number(m[1]) >= 60;
            }""",
            timeout=10000,
        )
        overflow_px = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert overflow_px <= 0, f"Desktop horizontal overflow: {overflow_px}px"

        # 2. Verify Note Names Toggle on Keys (#ms-note-labels-btn, #ms-note-labels-top-btn, and hotkey 'n')
        assert page.locator("#ms-note-labels-btn").text_content() == "Note Names: On"
        assert page.locator("#ms-note-labels-top-btn").text_content() == "Note Names: On"
        c4_visible = page.evaluate(
            """() => {
              const lbl = document.querySelector('#web-midi-keys .note-lbl');
              return Boolean(lbl && lbl.textContent.trim().length >= 2 && getComputedStyle(lbl).display !== 'none');
            }"""
        )
        assert c4_visible is True

        page.click("#ms-note-labels-btn")
        assert page.locator("#ms-note-labels-btn").text_content() == "Note Names: Off"
        assert page.locator("#ms-note-labels-top-btn").text_content() == "Note Names: Off"
        hidden_state = page.evaluate(
            """() => {
              const stage = document.getElementById('web-midi-keys');
              const lbl = document.querySelector('#web-midi-keys .note-lbl');
              return stage.classList.contains('piano-hide-notes') && getComputedStyle(lbl).display === 'none';
            }"""
        )
        assert hidden_state is True

        # Press shortcut 'n' to turn Note Names back On
        page.keyboard.press("n")
        assert page.locator("#ms-note-labels-btn").text_content() == "Note Names: On"
        assert page.evaluate("() => !document.getElementById('web-midi-keys').classList.contains('piano-hide-notes')") is True

        # 3. Verify Keyboard Control button, Shortcuts drawer, Blank Canvas & Computer Keyboard note entry
        page.click("#ms-kbd-help-btn")
        assert page.locator("#ms-kbd-cheatsheet").is_visible()
        page.click("#ms-kbd-cheatsheet-close")
        assert not page.locator("#ms-kbd-cheatsheet").is_visible()

        page.click("#ms-kbd-toggle-btn")
        assert "Off" in (page.locator("#ms-kbd-toggle-btn").text_content() or "")
        page.click("#ms-kbd-toggle-btn")
        assert "On" in (page.locator("#ms-kbd-toggle-btn").text_content() or "")

        page.click("#ms-new-blank-btn")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 0"
        page.get_by_role("button", name="Revise with Beethoven").click()
        assert page.locator("#ms-banner-revise").is_hidden()
        assert "before exporting MIDI" in page.locator("#ms-status-banner-text").inner_text()


        # Switch Freeplay: Off so typing A, D, G writes step-captured notes onto armed Lead track
        page.click("#ms-freeplay-btn")
        assert "Freeplay: Off" in (page.locator("#ms-freeplay-btn").text_content() or "")
        for key in ["a", "d", "g"]:
            page.keyboard.down(key)
            page.wait_for_timeout(60)
            page.keyboard.up(key)
        page.wait_for_function("() => document.getElementById('web-midi-notes').textContent === 'Notes: 3'")

        # 4. Stamp 4-bar chord progression + Load 16-step drum groove + Phrase-locked Chord Pad slide & Live Loop swap
        page.click('[data-ms-deck="chords"]')
        assert page.locator("#ms-chord-finish-phrase").get_attribute("aria-pressed") == "true"
        assert page.locator("#ms-arp-finish-phrase").get_attribute("aria-pressed") == "true"

        # Enable Freeplay + Arpeggiator Up 1/8; slide from pad 0 across pad 1 onto pad 2 mid-phrase
        page.click("#ms-freeplay-btn")
        assert "Freeplay: On" in (page.locator("#ms-freeplay-btn").text_content() or "")
        page.select_option("#ms-arp-order", "up")
        page.select_option("#ms-arp-rate", "8")
        # The deck may still be scrolling. Center the pads before capturing fixed drag coordinates.
        page.locator('.ms-chord-pad[data-pad-idx="0"]').evaluate(
            "(el) => el.scrollIntoView({block: 'center', behavior: 'instant'})"
        )
        box0 = page.locator('.ms-chord-pad[data-pad-idx="0"]').bounding_box()
        box1 = page.locator('.ms-chord-pad[data-pad-idx="1"]').bounding_box()
        box2 = page.locator('.ms-chord-pad[data-pad-idx="2"]').bounding_box()
        assert box0 and box1 and box2
        page.mouse.move(box0["x"] + box0["width"] / 2, box0["y"] + box0["height"] / 2)
        page.mouse.down()
        page.wait_for_timeout(160)
        page.mouse.move(box1["x"] + box1["width"] / 2, box1["y"] + box1["height"] / 2)
        page.mouse.move(box2["x"] + box2["width"] / 2, box2["y"] + box2["height"] / 2)
        page.mouse.up()
        assert "latched" in (page.locator('.ms-chord-pad[data-pad-idx="0"]').get_attribute("class") or "")
        assert "up-next" in (page.locator('.ms-chord-pad[data-pad-idx="2"]').get_attribute("class") or "")
        page.wait_for_function(
            """() => {
              const p2 = document.querySelector('.ms-chord-pad[data-pad-idx="2"]');
              return p2 && p2.classList.contains('latched') && !p2.classList.contains('up-next');
            }""",
            timeout=3000,
        )
        page.click("#web-midi-stop")
        page.select_option("#ms-arp-order", "off")
        page.click("#ms-freeplay-btn")

        page.click("#ms-prog-stamp-btn")
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) >= 20;
            }"""
        )
        # Verify live loop progression swap waits for current bar phrase
        page.click("#web-midi-play")
        page.wait_for_timeout(200)
        page.select_option("#ms-prog-preset", "neo_soul")
        page.click("#ms-prog-stamp-btn")
        assert "Finishing Bar" in (page.locator("#web-midi-badge").text_content() or "")
        page.wait_for_function(
            "() => (document.getElementById('web-midi-badge').textContent || '').includes('Stamped 4 Bars:')",
            timeout=3500,
        )
        page.click("#web-midi-stop")
        page.click('[data-ms-deck="perc"]')
        page.click("#ms-perc-apply-btn")
        page.click('[data-ms-deck="keys"]')

        # 5. Switch between Piano Roll, Sheet Music (VexFlow Grand Staff), and Both (Split) + Clean Score
        page.click('[data-ms-view="sheet"]')
        assert page.locator("#ms-sheet-pane").is_visible()
        sheet_box = page.locator("#ms-sheet-canvas").bounding_box()
        assert sheet_box is not None and sheet_box["width"] > 300 and sheet_box["height"] > 200

        page.click('[data-ms-view="split"]')
        assert page.locator("#ms-roll-pane").is_visible()
        assert page.locator("#ms-sheet-pane").is_visible()

        # Verify Metronome audio click scheduling + Tap Tempo live re-anchoring
        page.evaluate(
            """() => {
              window.__metroBufferStarts = 0;
              const origBuf = AudioContext.prototype.createBufferSource;
              AudioContext.prototype.createBufferSource = function () {
                window.__metroBufferStarts += 1;
                return origBuf.apply(this, arguments);
              };
            }"""
        )
        page.click("#ms-metro-btn")
        assert "Metronome: On" in (page.locator("#ms-metro-btn").text_content() or "")
        assert "Metronome: On" in (page.locator("#ms-sheet-metro-btn").text_content() or "")
        page.click("#web-midi-tap")
        page.wait_for_timeout(280)
        page.click("#web-midi-tap")
        page.wait_for_timeout(650)
        metro_clicks = page.evaluate("() => window.__metroBufferStarts")
        assert metro_clicks >= 3, f"Expected >=3 metronome woodblock snaps, got {metro_clicks}"
        page.click("#ms-metro-btn")
        assert page.locator("#ms-metro-btn").text_content() == "Metronome: Off"

        page.click("#ms-clean-score-btn")
        page.wait_for_function("() => !document.getElementById('ms-clean-score-btn').disabled")

        # 5b. Deep-dive regressions:
        # - Spacebar while a toolbar button is focused toggles Play/Stop instead of re-clicking the focused button
        page.focus("#ms-metro-btn")
        page.keyboard.press("Space")
        page.wait_for_timeout(120)
        assert page.locator("#ms-metro-btn").text_content() == "Metronome: Off"
        assert not page.locator("#web-midi-stop").is_disabled()
        # BPM input remains editable during active playback
        assert not page.locator("#web-midi-bpm").is_disabled()
        page.keyboard.press("Space")
        page.wait_for_timeout(80)

        # - Bars dropdown shrinks empty bars cleanly (8 -> 4)
        page.click("#ms-new-blank-btn")
        page.select_option("#ms-bars-select", "4")
        assert "Bars: 4" in (page.locator("#ms-conditioning-preview").text_content() or "")

        # - Harmony .MIDI warns cleanly without downloading empty file when only Lead has notes
        # (Freeplay is still Off from step 3, so typing 'a' step-writes onto Lead)
        assert "Freeplay: Off" in (page.locator("#ms-freeplay-btn").text_content() or "")
        page.keyboard.down("a")
        page.wait_for_timeout(50)
        page.keyboard.up("a")
        page.wait_for_function("() => document.getElementById('web-midi-notes').textContent.includes('Notes: 1')")
        page.click("#ms-export-backing-btn")
        assert "before exporting Harmony .MIDI" in (page.locator("#ms-status-banner-text").text_content() or "")

        # - Latch toggle releases held chord bass voice cleanly when turned off
        page.click("#ms-freeplay-btn")  # Switch to Freeplay: On
        assert "Freeplay: On" in (page.locator("#ms-freeplay-btn").text_content() or "")
        page.click('[data-ms-deck="chords"]')
        page.click("#ms-arp-latch")
        assert "Latch: On" in (page.locator("#ms-arp-latch").text_content() or "")
        page.keyboard.down("1")
        page.wait_for_timeout(60)
        page.keyboard.up("1")
        assert not page.locator("#web-midi-stop").is_disabled()
        page.click("#ms-arp-latch")
        page.wait_for_timeout(60)
        assert page.locator("#web-midi-stop").is_disabled()
        page.click('[data-ms-deck="keys"]')

        # - 16-step sequencer click preserves live/imported drum hits (fromStepGrid separation)
        page.click('[data-ms-deck="perc"]')
        page.click("#ms-freeplay-btn")  # Freeplay: Off -> live pad hit writes to perc
        page.locator("#ms-drum-pads .ms-drum-pad").first.click()
        live_perc_before = int((page.locator('[data-track-id="perc"] .ms-track-cnt').text_content() or "0"))
        assert live_perc_before >= 1
        page.locator("#ms-step-grid .ms-step-cell").first.click()
        perc_with_grid = int((page.locator('[data-track-id="perc"] .ms-track-cnt').text_content() or "0"))
        assert perc_with_grid > live_perc_before
        page.click("#ms-perc-clear-grid")
        perc_after_clear_grid = int((page.locator('[data-track-id="perc"] .ms-track-cnt').text_content() or "0"))
        assert perc_after_clear_grid == live_perc_before
        page.click("#ms-freeplay-btn")  # Back to Freeplay: On
        page.click('[data-ms-deck="keys"]')

        # 6. Reload Ode to Joy and verify real browser downloads (.MIDI, .MID, Vector PDF, MusicXML)
        page.click("#ms-load-template-btn")
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) >= 60;
            }"""
        )

        with page.expect_download() as dl_midi_info:
            page.click("#ms-export-midi-top")
        dl_midi = dl_midi_info.value
        midi_path = tmp_path / dl_midi.suggested_filename
        dl_midi.save_as(str(midi_path))
        expect(page.locator('#ms-export-lessons [data-academy="export"]')).to_be_visible()
        expect(page.locator('#ms-export-lessons a[href="https://elekids.org/practice"]')).to_be_visible()
        expect(page.locator("#ms-banner-revise")).to_be_hidden()
        assert midi_path.suffix == ".midi"
        assert midi_path.read_bytes()[:4] == b"MThd"

        with page.expect_download() as revision_file:
            page.get_by_role("button", name="Revise with Beethoven").click()
        revision_download = revision_file.value
        revision_path = tmp_path / "revision.mid"
        revision_download.save_as(str(revision_path))
        assert revision_path.read_bytes() == midi_path.read_bytes()
        assert revision_download.suggested_filename in page.locator("#ms-status-banner-text").inner_text()
        workspace = page.get_by_role("link", name="Open Beethoven workspace")
        assert workspace.is_visible()
        assert workspace.get_attribute("href") == "https://create.elemusiclabs.com/daw#guide-file"


        with page.expect_download() as dl_mid_info:
            page.click("#ms-export-mid-top")
        dl_mid = dl_mid_info.value
        mid_path = tmp_path / dl_mid.suggested_filename
        dl_mid.save_as(str(mid_path))
        assert mid_path.suffix == ".mid"
        assert mid_path.read_bytes()[:4] == b"MThd"

        with page.expect_download() as dl_pdf_info:
            page.click("#ms-export-pdf-top")
        dl_pdf = dl_pdf_info.value
        pdf_path = tmp_path / dl_pdf.suggested_filename
        dl_pdf.save_as(str(pdf_path))
        assert pdf_path.suffix == ".pdf"
        assert pdf_path.read_bytes()[:5] == b"%PDF-"
        assert pdf_path.stat().st_size > 1500

        with page.expect_download() as dl_xml_info:
            page.click("#ms-export-xml-top")
        dl_xml = dl_xml_info.value
        xml_path = tmp_path / dl_xml.suggested_filename
        dl_xml.save_as(str(xml_path))
        assert xml_path.suffix == ".musicxml"
        assert "<score-partwise" in xml_path.read_text(encoding="utf-8")

        # 7. Browser Import Round-Trip: re-import exported .MIDI AND exported Vector PDF Sheet Music!
        page.click("#ms-new-blank-btn")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 0"
        page.set_input_files("#ms-import-file", str(midi_path))
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) >= 60;
            }""",
            timeout=10000,
        )

        page.click("#ms-new-blank-btn")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 0"
        page.set_input_files("#ms-import-file", str(pdf_path))
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) > 0;
            }""",
            timeout=20000,
        )

        # 8. Share Link Permalink creation & reload
        page.click("#ms-share-btn")
        page.wait_for_function("() => window.location.pathname.startsWith('/s/')", timeout=8000)
        share_path = page.evaluate("() => window.location.pathname")
        page.goto(live_server_url + share_path, wait_until="networkidle")
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) > 0;
            }""",
            timeout=10000,
        )

        csp_violations = page.evaluate("() => window.__cspViolations || []")
        assert csp_violations == [], f"CSP violations detected: {csp_violations}"

        # 9. Mobile learners have a direct path, with production services one disclosure away.
        mob_page = browser.new_page(viewport={"width": 390, "height": 844})
        mob_page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        mob_page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        mob_page.goto(live_server_url + "/", wait_until="networkidle")
        mob_overflow = mob_page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert mob_overflow <= 0, f"Mobile horizontal overflow: {mob_overflow}px"
        for selector in (".lesson-shortcuts .nav-academy", ".lesson-shortcuts .nav-kids"):
            expect(mob_page.locator(selector)).to_be_in_viewport()
        assert not mob_page.locator(".more-services").evaluate("el => el.open")
        mob_page.locator(".more-services summary").click()
        assert mob_page.locator('a[href^="https://create.elemusiclabs.com/login"]').first.is_visible()
        assert mob_page.locator('a[href^="https://elemusic.fm"]').first.is_visible()

        with contextlib.suppress(Exception):
            browser.close()

    assert page_errors == [], f"Uncaught page errors: {page_errors}"
    assert console_errors == [], f"Browser console errors: {console_errors}"


def test_casio_key_lights_songbook_and_learn_mode(live_server_url: str) -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.add_init_script(
            """
            window.__cspViolations = [];
            document.addEventListener("securitypolicyviolation", function (e) {
              window.__cspViolations.push(e.violatedDirective + ":" + e.blockedURI);
            });
            """
        )

        page.goto(live_server_url + "/", wait_until="networkidle")
        page.wait_for_function(
            """() => {
              const m = document.getElementById('web-midi-notes').textContent.match(/(\\d+)/);
              return m && Number(m[1]) >= 60;
            }""",
            timeout=10000,
        )

        # 1. Open Casio Songbook Jukebox and verify >= 24 built-in songs + difficulty filters
        page.click("#ms-songbook-btn")
        assert page.locator("#ms-songbook-drawer").is_visible()
        page.wait_for_function("() => document.querySelectorAll('#ms-songbook-grid .ms-song-card').length >= 24", timeout=8000)
        page.click('.ms-sb-filter[data-sb-filter="easy"]')
        easy_cnt = page.locator("#ms-songbook-grid .ms-song-card").count()
        assert easy_cnt >= 6
        page.click('.ms-sb-filter[data-sb-filter="pro"]')
        pro_cnt = page.locator("#ms-songbook-grid .ms-song-card").count()
        assert pro_cnt >= 5
        page.click('.ms-sb-filter[data-sb-filter="all"]')

        # 2. Launch Learn Mode directly on Twinkle, Twinkle, Little Star
        twinkle_card = page.locator('#ms-songbook-grid .ms-song-card[data-song-id="twinkle-little-star"]')
        twinkle_card.locator("button", has_text="Learn").click()

        expect(page.locator("#ms-learn-bar")).to_be_visible()
        expect(page.locator("#ms-sheet-pane")).to_be_visible()
        assert page.locator("#web-midi-keys .pop-key").count() == 61  # Full 5-Octave C2..C7 Casio keyboard!

        notes_before = page.locator("#web-midi-notes").text_content()
        # Default layout is Full 2-Oct [CAPS-\]: at baseOctave=4 (C4..C6), Step 1 of Twinkle is C4 (MIDI 60 -> 'CAPS'), C6 (MIDI 84 -> '\')
        expect(page.locator("#ms-kbd-map-btn")).to_have_text("Kbd Map: Full 2-Oct [CAPS-\\]")
        assert page.locator('#web-midi-keys .pop-key[data-midi="60"]').evaluate("el => el.classList.contains('casio-rh')") is True
        assert page.locator('#web-midi-keys .pop-key[data-midi="60"] .kbd-hint').text_content() == "CAPS"
        assert page.locator('#web-midi-keys .pop-key[data-midi="84"] .kbd-hint').text_content() == "\\"
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("CAPS")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("C4")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 1 / 42")

        # 3. Wrong key ('a' -> D4 = MIDI 62 in Full 2-Oct mode) coaches without advancing or mutating the score
        page.keyboard.press("a")
        expect(page.locator("#ms-learn-grade")).to_have_text("TRY AGAIN")
        expect(page.locator("#ms-learn-next-hint")).to_contain_text("C4 [CAPS]")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 1 / 42")
        assert page.locator("#web-midi-notes").text_content() == notes_before

        # 4. Right key ('CapsLock' -> C4 = MIDI 60) advances Step 1 & Step 2, then G4 ('f') & A4 ('g') at baseOctave=4
        page.keyboard.press("CapsLock")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 2 / 42")
        page.keyboard.press("CapsLock")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 3 / 42")
        assert page.locator('#web-midi-keys .pop-key[data-midi="67"]').evaluate("el => el.classList.contains('casio-rh')") is True

        # Shift down to C3..C5 (2 Oct Wide): in Full 2-Oct mode, G4 is "'" and A4 is "ENT" and C5 (MIDI 72) is "\"!
        page.click('.web-layout-btn[data-layout="wide"]')
        page.click("#web-midi-oct-down")  # baseOctave = 3 (C3 to C5)
        assert page.locator('#web-midi-keys .pop-key[data-midi="60"] .kbd-hint').text_content() == "J"
        assert page.locator('#web-midi-keys .pop-key[data-midi="67"] .kbd-hint').text_content() == "'"
        assert page.locator('#web-midi-keys .pop-key[data-midi="69"] .kbd-hint').text_content() == "ENT"
        assert page.locator('#web-midi-keys .pop-key[data-midi="72"] .kbd-hint').text_content() == "\\"
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("'")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("G4")

        page.keyboard.press("'")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 4 / 42")
        page.keyboard.press("'")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 5 / 42")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("ENT")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("A4")
        page.focus("#ms-learn-toggle-btn")
        page.keyboard.press("Enter")
        expect(page.locator("#ms-learn-bar")).to_be_visible()  # Did NOT accidentally toggle button!
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 6 / 42")

        # 4b. Verify 1-click toggle to DAW Standard [A-DEL] (A = C, CapsLock = B-1, DEL = C+2)!
        page.click("#ms-kbd-map-btn")
        expect(page.locator("#ms-kbd-map-btn")).to_have_text("Kbd Map: DAW [A-DEL]")
        assert page.locator('#web-midi-keys .pop-key[data-midi="48"] .kbd-hint').text_content() == "A"
        assert page.locator('#web-midi-keys .pop-key[data-midi="69"] .kbd-hint').text_content() == "]"
        assert page.locator('#web-midi-keys .pop-key[data-midi="72"] .kbd-hint').text_content() == "DEL"
        # Step 6 of Twinkle is A4 (MIDI 69 -> ']' at baseOctave=3 in DAW mode)
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("]")
        page.keyboard.press("]")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 7 / 42")

        # Shift back up to baseOctave=4 (C4..C6) in DAW mode: verify C6 (MIDI 84) is labeled DEL and Backspace triggers MIDI 84!
        page.click("#web-midi-oct-up")  # baseOctave = 4 (C4 to C6)
        assert page.locator('#web-midi-keys .pop-key[data-midi="84"] .kbd-hint').text_content() == "DEL"
        page.keyboard.down("Backspace")
        assert page.locator('#web-midi-keys .pop-key[data-midi="84"]').evaluate("el => el.classList.contains('active')") is True
        page.keyboard.up("Backspace")

        # Verify CapsLock plays B3 (MIDI 59) at baseOctave=4 in DAW mode on In the Hall of the Mountain King (Step 1 = B3!)
        page.select_option("#ms-template-select", "hall-of-mountain-king")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("CAPS")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("B3")
        # Full has no B below its low C. Switch in place and play B3 using the newly centered map.
        page.click("#ms-kbd-map-btn")
        expect(page.locator("#ms-learn-keycaps")).to_contain_text("H")
        assert page.locator('#web-midi-keys .pop-key[data-midi="59"] .kbd-hint').text_content() == "H"
        page.keyboard.press("h")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 2 /")

        # Keep the Full 2-Oct [CAPS-\] mode for 2-note dyad chord latch on Chopsticks ([D] F4 + [F] G4 at baseOctave=4)
        expect(page.locator("#ms-kbd-map-btn")).to_have_text("Kbd Map: Full 2-Oct [CAPS-\\]")
        page.select_option("#ms-template-select", "chopsticks-waltz")
        expect(page.locator("#ms-title")).to_have_value("The Celebrated Chop Waltz (Chopsticks)")
        assert page.locator('#web-midi-keys .pop-key[data-midi="65"]').evaluate("el => el.classList.contains('casio-rh')") is True
        assert page.locator('#web-midi-keys .pop-key[data-midi="67"]').evaluate("el => el.classList.contains('casio-rh')") is True

        # Hit F4 ('d') first -> latches green, waits for G4 ('f')
        page.keyboard.press("d")
        assert page.locator('#web-midi-keys .pop-key[data-midi="65"]').evaluate("el => el.classList.contains('casio-hit')") is True
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 1 /")
        page.keyboard.press("f")
        expect(page.locator("#ms-learn-progress")).to_contain_text("Step 2 /")

        # Skip remaining steps via Tab to verify Song Complete 3-star celebration card
        total_steps = int((page.locator("#ms-learn-progress").text_content() or "1 / 1").split("/")[1].strip())
        for _ in range(total_steps - 1):
            page.keyboard.press("Tab")
        expect(page.locator("#ms-learn-summary")).to_be_visible()
        expect(page.locator("#ms-learn-summary-title")).to_contain_text("Complete!")
        expect(page.locator('#ms-learn-summary [data-academy="complete"]')).to_be_visible()
        expect(page.locator('#ms-learn-summary a[href="https://elekids.org/practice"]')).to_be_visible()

        overflow_desktop = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert overflow_desktop <= 0, f"Desktop Learn Mode overflow: {overflow_desktop}px"
        assert page.evaluate("() => window.__cspViolations || []") == []

        # 6. Mobile viewport (390x844) with Learn Mode open stays 0px overflow and tappable 1-octave auto-follow
        mob = browser.new_page(viewport={"width": 390, "height": 844})
        mob.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        mob.on("pageerror", lambda exc: page_errors.append(str(exc)))
        mob.goto(live_server_url + "/", wait_until="networkidle")
        mob.click("#ms-learn-toggle-btn")
        expect(mob.locator("#ms-learn-bar")).to_be_visible()
        assert mob.locator("#web-midi-keys .pop-key").count() == 13  # Keeps tappable 1-oct auto-panning deck on <=680px phones
        mob_overflow = mob.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert mob_overflow <= 0, f"Mobile Learn Mode overflow: {mob_overflow}px"

        with contextlib.suppress(Exception):
            browser.close()

    assert page_errors == [], f"Uncaught page errors: {page_errors}"
    assert console_errors == [], f"Browser console errors: {console_errors}"


# type, key, Caps Lock modifier, event timestamp, number of physical piano presses.
# Safari on iOS can report a duplicate from a different clock. Android Chrome
# can repeat a physical keydown with repeat=false and flip the flag on keyup.
_CAPS_TRACES = {
    "iPhone": [
        ("keydown", "A", True, 12787, 0), ("keyup", "A", True, 12787, 0),
        ("keyup", "CapsLock", False, 13327, 1), ("keyup", "CapsLock", False, 277292293436221060, 1),
        ("keydown", "CapsLock", True, 13876, 2),
        ("keyup", "CapsLock", False, 14415.000000000002, 3),
        ("keyup", "CapsLock", False, 277293372604762050, 3),
        ("keydown", "CapsLock", True, 14986, 4), ("keydown", "CapsLock", True, 277293938588971070, 4),
        ("keydown", "A", True, 15555, 4), ("keyup", "A", True, 15555, 4),
    ],
    "Linux armv8l": [
        ("keydown", "CapsLock", True, 40741.6, 1), ("keydown", "CapsLock", True, 41199.1, 1),
        ("keydown", "CapsLock", True, 41224.1, 1), ("keydown", "CapsLock", True, 41255.9, 1),
        ("keyup", "CapsLock", False, 41375.5, 1),
        ("keydown", "CapsLock", False, 41943.6, 2), ("keydown", "CapsLock", False, 42338.2, 2),
        ("keyup", "CapsLock", True, 42357.5, 2),
        ("keydown", "CapsLock", True, 42762.6, 3), ("keydown", "CapsLock", True, 43164.8, 3),
        ("keyup", "CapsLock", False, 43179.7, 3),
        ("keydown", "CapsLock", False, 43638.8, 4), ("keydown", "CapsLock", False, 44039.7, 4),
        ("keyup", "CapsLock", True, 44064.4, 4),
    ],
}


@pytest.mark.parametrize("platform", _CAPS_TRACES)
@pytest.mark.parametrize("browser_name", ["chromium", "webkit"])
def test_caps_lock_advances_once_per_physical_press(live_server_url, browser_name, platform):
    track = bytes.fromhex("00903c608360803c00") * 10 + bytes.fromhex("00ff2f00")
    midi = bytes.fromhex("4d546864000000060000000101e04d54726b") + len(track).to_bytes(4, "big") + track
    with sync_playwright() as pw, getattr(pw, browser_name).launch() as browser:
        page = browser.new_page()
        page.add_init_script(f"Object.defineProperty(navigator, 'platform', {{value: {json.dumps(platform)}}})")
        page.goto(live_server_url, wait_until="networkidle")
        page.locator("#ms-import-file").set_input_files({"name": "ten-cs.mid", "mimeType": "audio/midi", "buffer": midi})
        page.click("#ms-banner-learn-btn")
        page.locator("#web-midi-oct-ribbon").get_by_role("button", name="C4", exact=True).click()
        progress = page.locator("#ms-learn-progress")
        expect(progress).to_contain_text("Step 1 / 10")

        def check(event_type, key, state, stamp, count):
            page.evaluate("""([type, key, state, stamp]) => {
                const event = new KeyboardEvent(type, {key, code: key === 'A' ? 'KeyA' : key, bubbles: true});
                Object.defineProperties(event, {
                    timeStamp: {value: stamp},
                    getModifierState: {value: flag => flag === 'CapsLock' && state}
                });
                document.body.dispatchEvent(event);
            }""", [event_type, key, state, stamp])
            expect(progress).to_contain_text(f"Step {count + 1} / 10")

        for event in _CAPS_TRACES[platform]:
            check(*event)
        # Losing focus clears stale duplicate history. A pending paired release remains a release.
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        check("keyup", "CapsLock", True, 45000, 4)
        check("keydown", "CapsLock", False, 45100, 5)
        if platform == "Linux armv8l":
            page.wait_for_timeout(350)
            expect(page.locator('#web-midi-keys [data-midi="60"]')).to_have_class(re.compile(r"\bactive\b"))
        check("keyup", "CapsLock", False, 45200, 5)
        expect(page.locator('#web-midi-keys [data-midi="60"]')).not_to_have_class(re.compile(r"\bactive\b"))


@pytest.mark.parametrize("browser_name", ["chromium", "webkit"])
def test_two_octave_keyboard_plays_every_pitch(live_server_url, browser_name):
    full = ["CapsLock", "q", "a", "w", "s", "d", "r", "f", "t", "g", "y", "h", "j",
            "i", "k", "o", "l", ";", "[", "'", ".", "Enter", "/", "]", "\\"]
    daw = ["a", "w", "s", "e", "d", "f", "t", "g", "y", "h", "u", "j", "k",
           "o", "l", "p", ";", "'", "[", "Enter", ".", "]", "/", "\\", "Backspace"]
    with sync_playwright() as pw, getattr(pw, browser_name).launch() as browser:
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(live_server_url, wait_until="networkidle")
        toggle = page.locator("#ms-kbd-map-top-btn")
        for keys in (full, daw):
            expect(toggle).to_have_attribute("aria-pressed", "true" if keys == full else "false")
            page.evaluate("document.activeElement.blur()")
            for midi, key in enumerate(keys, start=60):
                note = page.locator(f'#web-midi-keys [data-midi="{midi}"]')
                expected_label = {"CapsLock": "CAPS", "Enter": "ENT", "Backspace": "DEL"}.get(key, key.upper())
                expect(note.locator(".kbd-hint")).to_have_text(expected_label)
                page.keyboard.down(key)
                assert note.evaluate("el => el.classList.contains('active')"), (key, midi)
                page.keyboard.up(key)
                expect(note).not_to_have_class(re.compile(r"\bactive\b"))
            if keys == full:
                # Changing maps while a note is down must release the original pitch.
                page.keyboard.down("a")
                toggle.click()
                expect(page.locator('#web-midi-keys [data-midi="62"]')).not_to_have_class(re.compile(r"\bactive\b"))
                page.keyboard.up("a")
                page.reload(wait_until="networkidle")
        page.keyboard.down("Delete")
        expect(page.locator('#web-midi-keys [data-midi="84"]')).to_have_class(re.compile(r"\bactive\b"))
        page.keyboard.up("Delete")
        page.click("#ms-kbd-help-btn")
        expect(page.locator("#kbd-card-black")).to_contain_text("G#5/Ab5")
        expect(page.locator("#kbd-card-black")).to_contain_text("A#5/Bb5")
        page.locator("#ms-title").focus()
        title = page.locator("#ms-title").input_value()
        page.keyboard.press("End")
        page.keyboard.type("./")
        assert page.locator("#ms-title").input_value() == title + "./"


@pytest.mark.parametrize("browser_name", ["chromium", "webkit"])
def test_score_photo_import_recovers_editable_notes(live_server_url, browser_name):
    """The original two-bar piano fixture includes a printed natural in D major."""

    fixtures = Path(__file__).parent / "fixtures"
    with sync_playwright() as pw, getattr(pw, browser_name).launch() as browser:
        page = browser.new_page(accept_downloads=True)
        imports = []
        page.on("request", lambda req: imports.append(req.url) if req.method == "POST" else None)
        page.goto(live_server_url)
        picker = page.locator("#ms-import-file")
        assert {"image/jpeg", "image/png", "image/webp", "image/svg+xml"}.issubset(picker.get_attribute("accept").split(","))
        for fixture in ("printed-duet.png", "photographed-duet.jpg", "printed-duet.svg", "viewbox.svg", "studio.svg"):
            if fixture == "viewbox.svg":
                text = (fixtures / "printed-duet.svg").read_text().replace('width="595pt" height="298pt" ', '')
                picker.set_input_files({"name": fixture, "mimeType": "image/svg+xml", "buffer": text.encode()})
            elif fixture == "studio.svg":
                page.select_option("#ms-export-sheet-fmt", "svg")
                with page.expect_download() as exported:
                    page.click("#ms-export-sheet-btn")
                picker.set_input_files({"name": fixture, "mimeType": "image/svg+xml",
                                        "buffer": exported.value.path().read_bytes()})
            else:
                picker.set_input_files(fixtures / fixture)
            banner = page.locator("#ms-status-banner-text")
            kind = "SVG score" if fixture.endswith(".svg") else "score photo"
            expect(banner).to_contain_text(f"Imported {kind}: {fixture}", timeout=60000)
            assert page.locator("#ms-meter-only").input_value() == "3/4"
            page.select_option("#ms-export-sheet-fmt", "json")
            with page.expect_download() as download:
                page.click("#ms-export-sheet-btn")
            score = json.loads(download.value.path().read_text())
            assert score["key_code"] == "D"
            assert [(n["midi"], n["onset_q"], n["dur_q"]) for n in score["tracks"]["lead"]["notes"]] == [
                (62, 0, 1), (66, 1, 1), (69, 3, 1), (72, 4, 1), (74, 5, 1)]
            assert [(n["midi"], n["onset_q"], n["dur_q"]) for n in score["tracks"]["bass"]["notes"]] == [
                (50, 0, 2), (45, 2, 1), (50, 3, 3)]
        # A linked glyph is an ordinary but non-portable SVG. It must not trigger a fetch.
        linked = (fixtures / "printed-duet.svg").read_bytes().replace(b'xlink:href="#glyph-', b'xlink:href="glyphs.svg#glyph-')
        reads = []
        page.on("request", lambda req: reads.append(req.url))
        picker.set_input_files({"name": "linked.svg", "mimeType": "image/svg+xml", "buffer": linked})
        expect(banner).to_contain_text("self-contained SVG")
        assert not any("glyphs.svg" in url for url in reads)
        picker.set_input_files({"name": "invalid.svg", "mimeType": "image/svg+xml", "buffer": b"<not-a-score/>"})
        expect(banner).to_contain_text("well-formed SVG")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 8"

        picker.set_input_files(fixtures / "printed-viola.png")
        expect(banner).to_contain_text("Imported score photo: printed-viola.png", timeout=60000)
        assert page.locator("#ms-meter-only").input_value() == "2/4"
        assert page.locator("#web-midi-key").input_value() == "Gm"
        assert page.locator("#web-midi-notes").text_content() == "Notes: 6"

        blank = page.evaluate("""() => {
            const c = document.createElement('canvas');
            c.width = 300; c.height = 180;
            return Array.from(Uint8Array.from(atob(c.toDataURL().split(',')[1]), ch => ch.charCodeAt(0)));
        }""")
        picker.set_input_files({"name": "blank.png", "mimeType": "image/png", "buffer": bytes(blank)})
        expect(banner).to_contain_text("No readable staff lines")
        picker.set_input_files({"name": "invalid.jpg", "mimeType": "image/jpeg", "buffer": b"broken"})
        expect(banner).to_contain_text("Choose a JPEG")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 6"
        huge = bytearray((fixtures / "printed-duet.png").read_bytes())
        huge[16:20] = (1_000_000).to_bytes(4, "big")
        picker.set_input_files({"name": "oversized.png", "mimeType": "image/png", "buffer": bytes(huge)})
        expect(banner).to_contain_text("up to 64 megapixels")
        assert page.locator("#web-midi-notes").text_content() == "Notes: 6"
        assert not any(url.endswith("/api/import") for url in imports)


@pytest.mark.parametrize("first_action", ["blank", "write", "import", "untouched"])
def test_late_welcome_score_respects_first_action(live_server_url, first_action):
    # Hold the decoded response until the musician has had time to use the canvas.
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        page = browser.new_page()
        page.add_init_script(r"""(() => {
          const originalFetch = window.fetch.bind(window);
          window.fetch = async (...args) => {
            const response = await originalFetch(...args);
            if (/\/ode-to-joy(?:\.json)?$/.test(new URL(response.url).pathname)) {
              const json = response.json.bind(response);
              response.json = async () => {
                const data = await json();
                await new Promise(resolve => {
                  window.releaseWelcome = resolve;
                  document.documentElement.dataset.welcome = 'waiting';
                });
                setTimeout(() => { document.documentElement.dataset.welcome = 'settled'; }, 0);
                return data;
              };
            }
            return response;
          };
        })()""")
        page.goto(live_server_url)
        expect(page.locator("html")).to_have_attribute("data-welcome", "waiting")
        notes = page.locator("#web-midi-notes")
        if first_action == "blank":
            page.click("#ms-new-blank-btn")
        elif first_action == "write":
            page.click("#ms-freeplay-btn")
            page.keyboard.press("a")
            expect(notes).to_have_text("Notes: 1")
        elif first_action == "import":
            # One C4 quarter note, written as standard format 0 MIDI.
            midi = bytes.fromhex("4d546864000000060000000101e0"
                                 "4d54726b0000000d00903c608360803c0000ff2f00")
            page.evaluate("""() => {
              const read = Blob.prototype.arrayBuffer;
              Blob.prototype.arrayBuffer = async function () {
                await new Promise(resolve => {
                  window.releaseImport = resolve;
                  document.documentElement.dataset.importRead = 'waiting';
                });
                Blob.prototype.arrayBuffer = read;
                return read.call(this);
              };
            }""")
            page.set_input_files("#ms-import-file", {
                "name": "first-note.mid", "mimeType": "audio/midi", "buffer": midi,
            })
            expect(page.locator("html")).to_have_attribute("data-import-read", "waiting")
        page.evaluate("window.releaseWelcome()")
        expect(page.locator("html")).to_have_attribute("data-welcome", "settled")
        if first_action == "untouched":
            expect(page.locator("#ms-title")).to_have_value(re.compile(r"^Ode to Joy"))
            assert int(notes.inner_text().split(": ")[1]) > 60
        elif first_action == "import":
            expect(notes).to_have_text("Notes: 0")
            page.evaluate("window.releaseImport()")
            expect(notes).to_have_text("Notes: 1")
        else:
            expect(notes).to_have_text("Notes: 0" if first_action == "blank" else "Notes: 1")


def test_retro_2000s_ringtone_client_side_zero_upload_e2e(live_server_url: str, tmp_path: Path) -> None:
    import math
    import shutil
    import struct
    import subprocess

    sr = 22050
    notes_hz = [523.25, 659.25, 783.99, 1046.50, 783.99, 659.25]
    samples = bytearray()
    for hz in notes_hz:
        n_samp = int(0.32 * sr)
        for i in range(n_samp):
            val = int(14000.0 * math.sin(2.0 * math.pi * hz * (i / sr)))
            samples.extend(struct.pack("<h", val))
        samples.extend(b"\x00\x00" * int(0.05 * sr))
    wav_path = tmp_path / "local-melody.wav"
    fmt_c = struct.pack("<4sIHHIIHH", b"fmt ", 16, 1, 1, sr, sr * 2, 2, 16)
    wav_path.write_bytes(
        struct.pack("<4sI4s", b"RIFF", 4 + len(fmt_c) + 8 + len(samples), b"WAVE")
        + fmt_c
        + struct.pack("<4sI", b"data", len(samples))
        + bytes(samples)
    )

    api_posts: list[str] = []
    console_errors: list[str] = []
    page_errors: list[str] = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 860}, accept_downloads=True)
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.on("request", lambda req: api_posts.append(req.url) if req.method == "POST" else None)
        page.add_init_script(
            """
            window.__cspViolations = [];
            document.addEventListener("securitypolicyviolation", function (e) {
              window.__cspViolations.push(e.violatedDirective + ":" + e.blockedURI);
            });
            """
        )

        page.goto(live_server_url + "/", wait_until="networkidle")
        api_posts.clear()

        # Open 2000s Ringtone modal -> renders current Ode to Joy score into 3 takes
        page.click("#ms-retro-ringtone-open-top")
        assert page.locator("#retro-ringtone-modal").is_visible()
        assert page.locator("#rt-takes-grid .rt-take-card").count() == 3
        rtttl_initial = page.locator("#rt-rtttl-code").input_value()
        assert ":d=8,o=5,b=" in rtttl_initial

        # Switch to Fur Elise classic -> updates RTTTL and keeps zero inline styles
        page.click('[data-classic-id="fur_elise_1810"]')
        assert "Fur Elise" in page.locator("#rt-rtttl-code").input_value()
        inline_styles = page.evaluate(
            "() => document.querySelectorAll('#retro-ringtone-modal [style]').length"
        )
        assert inline_styles == 0

        # Upload local audio WAV -> decoded & transcribed 100% client-side with ZERO POSTs to server
        page.set_input_files("#rt-local-file-input", str(wav_path))
        page.wait_for_function(
            "() => (document.getElementById('rt-status')?.textContent || '').includes('Zero Upload')",
            timeout=10000,
        )
        assert api_posts == [], f"Expected zero server POSTs for local ringtone conversion, saw: {api_posts}"

        # Download iPhone .m4r from 2003 Flip-Phone Poly FM take and validate with macOS CoreAudio afinfo
        with page.expect_download() as dl_info:
            page.click('[data-rt-dl="flip_fm_poly:m4r"]')
        dl = dl_info.value
        assert dl.suggested_filename.endswith(".m4r")
        saved_m4r = tmp_path / dl.suggested_filename
        dl.save_as(str(saved_m4r))
        raw_m4r = saved_m4r.read_bytes()
        assert raw_m4r[4:12] == b"ftypM4A "

        afinfo = shutil.which("afinfo") or ("/usr/bin/afinfo" if Path("/usr/bin/afinfo").is_file() else None)
        if afinfo:
            proc = subprocess.run([afinfo, str(saved_m4r)], capture_output=True, text=True, timeout=10)
            assert proc.returncode == 0, f"afinfo rejected browser .m4r: {proc.stderr}"

        assert page.evaluate("() => window.__cspViolations || []") == []
        browser.close()

    assert page_errors == []
    assert console_errors == []


def test_real_recording_crop_preserves_hook_and_transcribes_melody(live_server_url: str, tmp_path: Path) -> None:
    import array
    import cmath
    import math
    import shutil
    import subprocess
    import wave

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        pytest.skip("ffmpeg is required to encode the MP3 input")
    rate = 22050
    pitches = [72, 76, 79, 74, 77, 71, 72, 79]
    score = array.array("h", [0] * (rate * 4))
    for index, pitch in enumerate(pitches):
        hz = 440 * 2 ** ((pitch - 69) / 12)
        for sample in range(rate // 2):
            t = sample / rate
            phase = math.tau * t * hz
            envelope = min(1, t / 0.01) * min(1, max(0, (0.46 - t) / 0.05))
            lead = 0.24 * math.cos(phase) + 0.065 * math.cos(2 * phase) + 0.03 * math.cos(3 * phase)
            bass = 0.10 * math.sin(math.tau * (130.81 if index < 4 else 98) * t)
            kick = 0.055 * math.exp(-25 * t) * math.sin(math.tau * 60 * t)
            score.append(round(32767 * (lead * envelope + bass + kick)))
    score.extend([0] * (rate * 4))
    wave_file = tmp_path / "source.wav"
    with wave.open(str(wave_file), "wb") as wav:
        wav.setparams((1, 2, rate, len(score), "NONE", "not compressed"))
        wav.writeframes(score.tobytes())
    mp3 = tmp_path / "known-hook.mp3"
    subprocess.run([ffmpeg, "-loglevel", "error", "-i", str(wave_file), str(mp3)], check=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()
        page.goto(live_server_url, wait_until="networkidle")
        page.click("#ms-retro-ringtone-open-top")
        requests = []
        context.on("request", lambda req: requests.append((req.method, req.url, req.post_data_buffer)))
        page.set_input_files("#rt-local-file-input", str(mp3))
        phone = page.locator('[data-preset="razr_realtone"]')
        expect(phone).to_be_visible(timeout=30000)
        page.locator("#rt-dur-sec").fill("4")
        page.locator("#rt-dur-sec").press("Enter")
        page.locator("#rt-start-sec").fill("4")
        page.locator("#rt-start-sec").press("Enter")
        expect(page.locator("#rt-status")).to_contain_text("4.0s to 8.0s")
        expect(page.locator("#rt-takes-grid article")).to_have_count(4, timeout=45000)
        assert page.locator("#rt-takes-grid article").first.get_attribute("data-preset") == "razr_realtone"
        rtttl = page.locator("#rt-rtttl-code").input_value().split(":")[-1]
        note_names = [n for n in re.findall(r"[a-g]#?|p", rtttl) if n != "p"]
        assert note_names == ["c", "e", "g", "d", "f", "b", "c", "g"], rtttl
        with page.expect_download() as download:
            phone.get_by_text("Lossless .WAV").click()
        output = tmp_path / "phone.wav"
        download.value.save_as(output)
        with wave.open(str(output)) as wav:
            assert wav.getnframes() == 4 * rate
            assert wav.getnchannels() == 2
            samples = array.array("h", wav.readframes(wav.getnframes()))[::2]
        # Every note in the exported phone recording has the selected hook's pitch.
        for index, pitch in enumerate(pitches):
            chunk = samples[int(rate * (index / 2 + 0.15)):int(rate * (index / 2 + 0.30)):2]
            def energy(midi: int) -> float:
                hz = 440 * 2 ** ((midi - 69) / 12)
                return abs(sum(x * cmath.exp(-2j * math.tau * hz * i / rate) for i, x in enumerate(chunk)))
            assert max(set(pitches), key=energy) == pitch

        page.locator("#rt-start-sec").fill("9")
        page.locator("#rt-start-sec").press("Enter")
        expect(page.locator("#rt-status")).to_contain_text("No clear melody", timeout=45000)
        expect(page.locator("#rt-takes-grid article")).to_have_count(1)
        expect(page.locator("#rt-rtttl-code")).to_be_hidden()
        with page.expect_download() as download:
            phone.get_by_text("iPhone .M4R").click()
        path = tmp_path / "silent.m4r"
        download.value.save_as(path)
        assert path.read_bytes()[4:12] == b"ftypM4A "
        http_requests = [(method, url, body) for method, url, body in requests if url.startswith("http")]
        assert all(method == "GET" and url.startswith(live_server_url + "/static/") and
                   "known-hook" not in url and body is None for method, url, body in http_requests), http_requests
        context.close()
        browser.close()


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
@pytest.mark.parametrize("bpm,notes,beats,octave_shift", [
    (96, [52, 55, 57, 55, 60, 59, 55, 52], [1] * 8, 12),
    (120, [60, 64, 62, 67, 65, 62, 64, 60], [1] * 8, 0),
    (150, [72, 76, 74, 79, 77, 74, 76, 72], [1, 1, .5, .5, 1, 1, 1, 2], 0),
])
def test_zero_upload_ringtone_preserves_recorded_register(live_server_url, tmp_path, engine, bpm, notes, beats, octave_shift):
    import array
    import math
    import statistics
    import wave
    from test_isolated_ringtone import exercise

    source = tmp_path / "Local melody.wav"
    source.write_bytes(exercise(notes, bpm, beats))
    with sync_playwright() as pw:
        browser = getattr(pw, engine).launch()
        try:
            page = browser.new_page(accept_downloads=True)
            posts = []
            page.on("request", lambda r: posts.append(r.url) if r.method == "POST" else None)
            page.goto(live_server_url)
            page.click("#ms-retro-ringtone-open-top")
            clean = page.locator("#rt-clean-rip-chk")
            if clean.count() and clean.is_visible():
                clean.uncheck()
            page.locator("#rt-handset-speaker").uncheck()
            page.set_input_files("#rt-local-file-input", source)
            expect(page.locator("#rt-status")).to_contain_text(f"{bpm} BPM")
            card = page.locator(".rt-take-card").filter(has_text="1999 Brick Phone Mono Buzzer")
            with page.expect_download() as download:
                card.get_by_text("Lossless .WAV").click()
            path = tmp_path / "buzzer.wav"
            download.value.save_as(path)
            with wave.open(str(path)) as wav:
                sr = wav.getframerate()
                assert wav.getsampwidth() == 2
                samples = array.array("h", wav.readframes(wav.getnframes()))[::wav.getnchannels()]
            tick = 0
            pitches = []
            for length in beats:
                # Probe the middle of the actual square-wave note away from the ramps.
                left = int((tick + .30 * length) * 60 / bpm * sr)
                right = int((tick + .62 * length) * 60 / bpm * sr)
                ups = [i for i in range(left + 1, right) if samples[i-1] <= 0 < samples[i]]
                period = statistics.median(b-a for a,b in zip(ups, ups[1:]))
                pitches.append(round(69 + 12 * math.log2(sr / period / 440)))
                tick += length
            assert pitches == notes
            with page.expect_download() as download:
                page.click("#rt-dl-rtttl")
            text = Path(download.value.path()).read_text()
            assert f"b={bpm}:" in text
            pcs = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)
            actual = []
            for tok in text.split(":")[-1].split(","):
                m = re.fullmatch(r"\d*([a-gp])(#?)([4-7]?)[.]?", tok)
                assert m
                note, sharp, octave = m.groups()
                if note != "p":
                    actual.append((int(octave or 5)+1)*12 + pcs[note] + bool(sharp))
            assert actual == [n + octave_shift for n in notes]
            assert posts == []
        finally:
            browser.close()


def test_song_deep_link_offers_a_saved_draft_back(live_server_url: str) -> None:
    page_errors: list[str] = []
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        page = browser.new_page()
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.goto(live_server_url + "/", wait_until="networkidle")
        page.wait_for_function("() => Number((document.getElementById('web-midi-notes').textContent.match(/(\\d+)/) || [0, 0])[1]) > 0", timeout=15000)
        page.fill("#ms-title", "My Saved Draft")
        expect(page.locator("#ms-draft-status")).to_have_text("Saved locally in browser", timeout=10000)

        page.goto(live_server_url + "/?song=jingle-bells", wait_until="networkidle")
        expect(page.locator("#ms-title")).to_have_value(re.compile("Jingle Bells"))
        restore = page.locator("#ms-restore-draft-btn")
        expect(restore).to_be_visible()
        expect(page.locator("#ms-status-banner-text")).to_have_text("You have a saved draft: My Saved Draft. Editing this song replaces it.")
        restore.click()
        expect(page.locator("#ms-title")).to_have_value("My Saved Draft")
        expect(restore).to_be_hidden()
        expect(page.locator("#ms-draft-status")).to_have_text("Restored local draft")
        assert page.evaluate("() => window.location.search") == ""
        assert "Jingle Bells" not in page.title()

        # Reloading after restoring the draft keeps the restored draft, and editing a linked song disarms the restore button
        page.reload(wait_until="networkidle")
        expect(page.locator("#ms-title")).to_have_value("My Saved Draft")

        page.goto(live_server_url + "/?song=jingle-bells", wait_until="networkidle")
        expect(restore).to_be_visible()
        page.fill("#ms-title", "Jingle Bells Edited")
        expect(restore).to_be_hidden()
    assert page_errors == [], page_errors


def test_song_deep_link_opens_the_linked_song(live_server_url: str) -> None:
    page_errors: list[str] = []
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.goto(live_server_url + "/?song=jingle-bells", wait_until="networkidle")
        expect(page.locator("#ms-template-select")).to_have_value("jingle-bells")
        expect(page.locator("#ms-title")).to_have_value(re.compile("Jingle Bells"))
        page.wait_for_timeout(500)
        expect(page.locator("#ms-title")).to_have_value(re.compile("Jingle Bells"))
        assert page.evaluate("() => window.location.search") == "?song=jingle-bells"
        expect(page.locator("#ms-restore-draft-btn")).to_be_hidden()

        page.goto(live_server_url + "/?song=not-a-song", wait_until="networkidle")
        expect(page.locator("#ms-title")).to_have_value(re.compile("Ode to Joy"))
    assert page_errors == [], page_errors


@pytest.mark.parametrize("path", [
    "/about",
    "/pdf-sheet-music-to-midi",
    "/sheet-music-photo-to-musicxml",
    "/online-midi-editor",
    "/musicxml-viewer",
    "/free-ringtone-maker",
    "/choir-practice-tracks",
])
def test_info_and_tool_pages_fit_a_390px_phone(live_server_url: str, path: str) -> None:
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=3)
        page = context.new_page()
        page.goto(live_server_url + path, wait_until="networkidle")
        widths = page.evaluate("() => [window.innerWidth, document.documentElement.scrollWidth]")
        split_words = page.evaluate("""() => {
          const split = [];
          for (const cell of document.querySelectorAll('.data-table th, .data-table td')) {
            const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
              const re = /[A-Za-z]{4,}/g;
              let m;
              while ((m = re.exec(node.data))) {
                const r = document.createRange();
                r.setStart(node, m.index);
                r.setEnd(node, m.index + m[0].length);
                if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) split.push(m[0]);
              }
            }
          }
          return split;
        }""")
        assert split_words == [], f"{path} breaks table words mid-word on a 390 px phone: {split_words}"
        assert widths == [390, 390], f"{path} is wider than a 390 px phone: innerWidth, scrollWidth = {widths}"


def test_play_a_song_is_on_the_first_phone_screen(live_server_url: str) -> None:
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        page = context.new_page()
        page.goto(live_server_url + "/", wait_until="networkidle")
        link = page.locator("#ms-play-a-song")
        box = link.bounding_box()
        assert box is not None and box["y"] + box["height"] <= 844, box
        assert page.locator(".hero-export-cluster").get_attribute("aria-label") == "Play a song, import and export"
        # Open another deck first (Chord Pads hides the piano): the link must still land on the piano.
        page.locator('.ms-deck-tab[data-ms-deck="chords"]').tap()
        expect(page.locator("#ms-keys-deck")).to_be_hidden()
        page.evaluate("() => window.scrollTo(0, 0)")
        link.tap()
        expect(page.locator("#ms-keys-deck")).to_be_visible()
        page.wait_for_function("() => Math.abs(document.getElementById('ms-keys-deck').getBoundingClientRect().top) < 120")
        assert page.evaluate("() => window.location.hash") == "#ms-keys-deck"


@pytest.mark.parametrize("outcome,clipboard", [
    ("resolve", "ok"),
    ("NotAllowedError", "ok"),
    ("NotAllowedError", "blocked"),
    ("AbortError", "ok"),
    ("desktop", "blocked"),
])
def test_share_link_uses_the_share_sheet_on_touch_devices(live_server_url: str, outcome: str, clipboard: str) -> None:
    touch = outcome != "desktop"
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        context = browser.new_context(viewport={"width": 1280, "height": 900}, has_touch=touch)
        page = context.new_page()
        page.add_init_script("""(() => {
          window.__shareCalls = [];
          window.__clipboardWrites = [];
          const outcome = %r;
          const clipboard = %r;
          navigator.share = (data) => {
            window.__shareCalls.push({ title: data.title, url: data.url });
            if (outcome === "resolve") { return Promise.resolve(); }
            return Promise.reject(new DOMException("blocked", outcome));
          };
          Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (text) => {
            window.__clipboardWrites.push(text);
            if (clipboard === "ok") { return Promise.resolve(); }
            return Promise.reject(new DOMException("blocked", "NotAllowedError"));
          } } });
        })()""" % (outcome, clipboard))
        page.goto(live_server_url + "/", wait_until="networkidle")
        page.wait_for_function("() => Number((document.getElementById('web-midi-notes').textContent.match(/(\\d+)/) || [0, 0])[1]) > 0", timeout=15000)
        page.click("#ms-share-btn")
        page.wait_for_function("() => window.location.pathname.startsWith('/s/')", timeout=8000)
        calls = page.evaluate("() => window.__shareCalls")
        if touch:
            assert len(calls) == 1, calls
            assert calls[0]["url"].startswith(live_server_url + "/s/")
            assert calls[0]["title"].endswith(" | eleMusic Free MIDI Studio")
        else:
            assert calls == [], calls
        writes = page.evaluate("() => window.__clipboardWrites")
        if outcome in ("NotAllowedError", "desktop"):
            assert len(writes) == 1 and writes[0].startswith(live_server_url + "/s/"), writes
        else:
            assert writes == [], writes
        banner = page.locator("#ms-status-banner-text")
        expected = {
            ("resolve", "ok"): "Shared: ",
            ("NotAllowedError", "ok"): "Share link copied to clipboard: ",
            ("NotAllowedError", "blocked"): "Share link: ",
            ("AbortError", "ok"): "Share link: ",
            ("desktop", "blocked"): "Share link: ",
        }[(outcome, clipboard)]
        expect(banner).to_have_text(re.compile("^" + re.escape(expected) + re.escape(live_server_url) + "/s/"))


def test_midi_export_links_directly_to_beethoven_workspace(live_server_url: str, tmp_path: Path) -> None:
    with sync_playwright() as pw, pw.chromium.launch(headless=True) as browser:
        page = browser.new_page(accept_downloads=True)
        page.goto(live_server_url + "/", wait_until="networkidle")
        expect(page.locator("#ms-banner-waitlist")).to_have_count(0)
        workspace = page.locator("#ms-banner-revise")
        assert workspace.is_hidden()
        page.wait_for_function("() => Number((document.getElementById('web-midi-notes').textContent.match(/(\\d+)/) || [0, 0])[1]) > 0", timeout=15000)
        with page.expect_download():
            page.get_by_role("button", name="Revise with Beethoven").click()
        expect(workspace).to_be_visible()
        expect(workspace).to_be_focused()
        expect(workspace).to_have_attribute("href", "https://create.elemusiclabs.com/daw#guide-file")
        expect(page.locator("#ms-status-banner-text")).to_contain_text("sign in to Create")
        expect(page.locator("#ms-status-banner-text")).to_contain_text("Import a MIDI arrangement")
        page.click("#ms-status-banner-close")
        page.click("#ms-share-btn")
        expect(page.locator("#ms-status-banner-text")).to_contain_text("Share link")
        assert workspace.is_hidden()
