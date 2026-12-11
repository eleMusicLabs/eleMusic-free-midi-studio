"""Read independent LilyPond engravings, including the two chords within each bar."""
import base64
from pathlib import Path
from urllib.parse import urlsplit

import pytest

HERE = Path(__file__).resolve().parents[1]
ASSETS = HERE / "app/static/app"
FIXTURES = HERE / "tests/fixtures/local_pdf"
EXPECTED_PITCHES = [60, 64, 62, 64, 66, 67, 69, 72, 65, 67, 71, 72]
EXPECTED_CHORDS = [[0,0,1,-1],[960,2,2,-1],[1440,4,2,-1],[2400,7,1,-1],
                   [2880,9,2,-1],[3840,5,1,-1],[4320,7,5,-1],[5280,0,1,-1]]


@pytest.mark.parametrize("engine,legacy", [("chromium", False), ("chromium", True), ("webkit", False)])
def test_written_chords_and_tempo_follow_printed_evidence(engine, legacy):
    pw = pytest.importorskip("playwright.sync_api")
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        browser = browser_type.launch()
        try:
            page = browser.new_page()
            def asset(route):
                path = urlsplit(route.request.url).path
                if path == "/":
                    route.fulfill(body="<html></html>", content_type="text/html")
                elif path.startswith("/static/app/") and (ASSETS / Path(path).name).is_file():
                    route.fulfill(body=(ASSETS / Path(path).name).read_bytes(), content_type="text/javascript")
                else:
                    route.abort()
            page.route("**/*", asset)
            page.goto("http://localhost/")
            for stem, bpm, rhythm, chords in [("printed-harmony", 76, True, EXPECTED_CHORDS),
                                              ("printed-no-marks", 120, False, [])]:
                data = base64.b64encode((FIXTURES / (stem + ".pdf")).read_bytes()).decode()
                result = page.evaluate("""async ([encoded,legacy])=>{
                  const {readPdf}=await import('/static/app/local-pdf.mjs');
                  const result=await readPdf(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],
                    'original.pdf',{type:'application/pdf'}),{forceLegacy:legacy,maxNotes:12000});
                  return {tempo:result.bpm,written:result.pdfReview.tempoWritten,meter:result.meter,
                    notes:result.tracks.lead.map(n=>[n.midi,n.onset_q,n.dur_q]),chords:result.writtenHarmony||[]};
                }""", [data, legacy])
                assert result == {"tempo": bpm, "written": rhythm, "meter":"3/4",
                                  "notes":[[pitch,i,1] for i,pitch in enumerate(EXPECTED_PITCHES)],
                                  "chords": chords}
        finally:
            browser.close()
