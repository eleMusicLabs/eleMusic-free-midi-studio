"""Check signed key signatures on rotated image-only scores against the original notes."""
from pathlib import Path

import os

import pytest

pw = pytest.importorskip("playwright.sync_api")
ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "app" / "static" / "app"
FIXTURES = Path(__file__).parent / "fixtures" / "local_pdf"


@pytest.mark.parametrize(
    ("fixture", "fifths", "notes"),
    [
        ("scan-three-sharps.pdf", 3, [61, 62, 64, 66, 68, 69, 66, 64]),
        ("scan-two-flats.pdf", -2, [60, 62, 63, 65, 67, 69, 65, 63]),
        ("scan-one-sharp-reserve.pdf", 1, [62, 66, 69, 71, 67, 76, 74, 78]),
        ("scan-three-flats-reserve.pdf", -3, [65, 68, 70, 67, 75, 74, 70, 67]),
        ("scan-fresh-d-major.pdf", 2, [69, 67, 66, 64, 62, 66, 67, 69]),
        ("scan-fresh-b-flat-major.pdf", -2, [65, 67, 69, 70, 72, 74, 75, 77]),
        ("scanned.pdf", 0, [60, 62, 64, 65, 67, 69, 65, 64]),
    ],
)
def test_rotated_image_keeps_written_key(fixture, fifths, notes):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, os.environ.get("PDF_SCAN_BROWSER", "chromium"))
        if not Path(browser_type.executable_path).is_file():
            pytest.skip("requested Playwright browser is unavailable")
        browser = browser_type.launch()
        try:
            page = browser.new_page()
            page.route("http://localhost/", lambda r: r.fulfill(body="<html></html>", content_type="text/html"))
            for name in ("pdfjs-6.5.438.mjs", "pdfjs-worker-6.5.438.mjs", "local-pdf-omr.mjs", "local-pdf-scan-glyphs.mjs"):
                page.route("http://localhost/" + name, lambda r: r.fulfill(
                    path=ASSETS / r.request.url.rsplit("/", 1)[1], content_type="text/javascript"))
            page.route("http://localhost/score.pdf", lambda r: r.fulfill(path=FIXTURES / fixture, content_type="application/pdf"))
            page.goto("http://localhost/")
            angles = [-1.2,0,2.2] if "fresh" in fixture else [-2.4, 0, 1.75] if "reserve" in fixture else [-1.65, 0, 2.35]
            results = page.evaluate("""async (angles) => {
                const {getDocument, GlobalWorkerOptions} = await import('/pdfjs-6.5.438.mjs');
                const {recognize} = await import('/local-pdf-omr.mjs');
                GlobalWorkerOptions.workerSrc = '/pdfjs-worker-6.5.438.mjs';
                const task = getDocument({url:'/score.pdf'});
                const pdf = await task.promise;
                try {
                    const page = await pdf.getPage(1);
                    const viewport = page.getViewport({scale:3});
                    const canvas = () => Object.assign(document.createElement('canvas'), {
                        width:Math.ceil(viewport.width), height:Math.ceil(viewport.height)
                    });
                    const source = canvas();
                    await page.render({canvas:source,viewport}).promise;
                    const decoded = [];
                    for (const degrees of angles) {
                        const rotated = canvas(), ctx = rotated.getContext('2d');
                        const {width,height} = rotated;
                        ctx.fillStyle = 'white';
                        ctx.fillRect(0,0,width,height);
                        ctx.translate(width/2,height/2);
                        ctx.rotate(degrees*Math.PI/180);
                        ctx.drawImage(source,-width/2,-height/2);
                        const r = await recognize(ctx.getImageData(0,0,width,height));
                        decoded.push([r.fifths, r.meter, r.tracks.lead.map(n => n.midi)]);
                    }
                    return decoded;
                } finally { await task.destroy(); }
            }""", angles)
        finally:
            browser.close()
    assert results == [[fifths, "4/4", notes]] * 3
