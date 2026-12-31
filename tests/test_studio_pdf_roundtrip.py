"""Studio draws its own score PDFs as filled outlines without a music font."""
import base64
import re
from pathlib import Path

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url


def _notes(page):
    # The print arrangement groups the accompaniment by staff, not source track.
    return sorted(page.evaluate("""() => Object.values(window.eleMusicGetCurrentMidiSession().tracks)
        .flatMap(track => track.notes.map(n => [n.midi, n.onset_q, n.dur_q]))"""))


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_studio_pdf_roundtrip(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(is_mobile=True, has_touch=True, viewport={"width":390,"height":844})
            posts, errors = [], []
            page.on("request", lambda req: posts.append(req.url) if req.method=="POST" else None)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(live_server_url)
            pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 67")
            original = _notes(page)
            page.locator("#ms-tools-button").tap()
            with page.expect_download() as download:
                page.locator("#ms-export-pdf-top").tap()
            pdf = download.value.path().read_bytes()
            page.set_input_files("#ms-import-file", {
                "name":"roundtrip.pdf", "mimeType":"application/pdf", "buffer":pdf
            })
            banner = page.locator("#ms-status-banner-text")
            pw.expect(banner).to_contain_text("Imported PDF sheet music: roundtrip.pdf", timeout=20000)
            pw.expect(banner).to_contain_text("Restored the note timing saved with this Studio PDF.")
            assert _notes(page) == original
            assert page.evaluate("window.eleMusicGetCurrentMidiSession().bpm") == 116
            assert not posts and not errors, (posts, errors)


def test_unknown_outline_falls_back_and_note_limit_is_enforced(live_server_url):
    with pw.sync_playwright() as driver, driver.chromium.launch() as browser:
        page = browser.new_page()
        page.goto(live_server_url)
        pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 67")
        with page.expect_download() as download:
            page.click("#ms-export-pdf-top")
        data = download.value.path().read_bytes()
        # Nudge one control point inside a black notehead without changing its
        # bounding box, the number of curves, PDF byte offsets or overall layout.
        closed = rb"\n([\d.]+) ([\d.]+) m\n([\d.]+) [\d. ]+ c\n(?:[\d. ]+ c\n){2}[\d. ]+ \1 \2 c\nf\n"
        head = next(m for m in re.finditer(closed, data) if 1.9 < float(m[3])-float(m[1]) < 2.1)
        idx = head.end(3) - 2
        altered = data[:idx] + str((int(data[idx:idx+1]) + 1) % 10).encode() + data[idx+1:]
        result = page.evaluate("""async ([good, changed]) => {
            const {readPdf} = await import('/static/app/local-pdf.mjs');
            const file = s => new File([Uint8Array.from(atob(s), c=>c.charCodeAt(0))], 'score.pdf');
            const clean = await readPdf(file(good), {practice:true, forceLegacy:true});
            const fallback = await readPdf(file(changed), {practice:true});
            let limit;
            try { await readPdf(file(good), {maxNotes:66}); } catch (e) { limit = e.message; }
            return [clean.pdfReview.scanPages, fallback.pdfReview.scanPages, limit];
        }""", [base64.b64encode(x).decode() for x in (data, altered)])
        assert result[:2] == [[], [1]]
        assert "up to 66 notes" in result[2]


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_new_multipage_pdf_keeps_bar_tempo_key_note_times_and_scope(live_server_url, engine):
    """An edited, dense 16-bar score stays playable. Excluded tracks stay out of the PDF."""
    with pw.sync_playwright() as driver, getattr(driver, engine).launch() as browser:
        page = browser.new_page()
        posts = []
        page.on("request", lambda r: posts.append(r.url) if r.method == "POST" else None)
        page.goto(live_server_url)
        pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]"))
        piece = {
            "title": "Timing study", "bpm": 120, "meter": "4/4", "bars": 16, "key": "G",
            "quantize": {"grid": "0", "strength": 0, "swing": 50},
            "tracks": {
                "lead": {"notes": [{"midi": 65 + (i * 3) % 9, "onset_q": i / 2, "dur_q": .375}
                                   for i in range(128)]},
                "bass": {"notes": [{"midi": 42 + (i * 5) % 8, "onset_q": i, "dur_q": .75}
                                   for i in range(64)]},
                "counter": {"muted": True, "display_name": "private-line",
                            "notes": [{"midi": 97, "onset_q": 0, "dur_q": 1}]},
            },
        }
        page.evaluate("piece=>window.eleMusicLoadMidiSession(piece)", piece)
        page.select_option("#web-midi-key", "A")
        page.fill("#web-midi-bpm", "96")
        page.locator("#web-midi-bpm").blur()
        expected = [n for n in _notes(page) if n[0] != 97]
        assert len(expected) == 192
        with page.expect_download() as download:
            page.click("#ms-export-pdf-top")
        pdf = download.value.path().read_bytes()
        assert b"private-line" not in pdf
        assert pdf.count(b"/Type /Page ") >= 2
        page.set_input_files("#ms-import-file", {"name": "study.pdf", "mimeType": "application/pdf", "buffer": pdf})
        pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Restored the note timing")
        assert _notes(page) == expected
        session = page.evaluate("window.eleMusicGetCurrentMidiSession()")
        assert (session["bars"], session["bpm"], session["meter"]) == (16, 96, "4/4")
        assert page.input_value("#web-midi-key") == "A"
        assert not posts


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_scan_import_calls_for_review_before_use(live_server_url, engine):
    with pw.sync_playwright() as driver, getattr(driver, engine).launch() as browser:
        page = browser.new_page()
        page.goto(live_server_url)
        pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]"))
        page.set_input_files("#ms-import-file", Path(__file__).parent / "fixtures" / "local_pdf" / "piano-scan.pdf")
        banner = page.locator("#ms-status-banner-text")
        pw.expect(banner).to_contain_text("Verify every part, note and rhythm", timeout=20000)
        pw.expect(banner).to_contain_text("Check the tempo")
