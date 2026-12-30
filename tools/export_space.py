"""Export Studio into a checkout of its static Hugging Face Space."""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import shutil
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.seo_content import SITE_ORIGIN

STATIC = Path(__file__).resolve().parents[1] / "app" / "static"
# Explicit allowlist so a local user file can never become a public asset.
ASSETS = (
    "app/free-studio.js", "app/part-practice.js", "app/part-score.js", "app/part-practice.css", "app/practice-pdf.mjs",
    "app/studio-disclosures.js", "app/social-links.js", "app/ele-social.css", "brand/ele-social.svg",
    "app/sheetmusic.js", "app/studio.css", "app/vexflow.js",
    "app/retro-ringtone-notes.js", "app/retro-ringtones.js",
    "app/local-pdf-glyphs-license.txt", "app/local-photo.mjs",
    "app/local-pdf.mjs", "app/local-pdf-notation.mjs", "app/local-pdf-omr.mjs",
    "app/local-pdf-scan-glyphs.mjs", "app/local-pdf-symbols.mjs",
    "app/local-pdf-tempo.mjs", "app/local-pdf-vector.mjs",
    "app/pdfjs-6.5.438.mjs", "app/pdfjs-legacy-5.4.624.mjs", "app/pdfjs-license.txt",
    "app/pdfjs-worker-6.5.438.mjs", "app/pdfjs-worker-legacy-5.4.624.mjs",
    "brand/apple-touch-icon.png", "brand/favicon.ico", "brand/favicon.svg",
    "brand/logo-512.png", "brand/og-image.png", "brand/choir-practice.png",
    "fonts/OFL.txt", "fonts/source-serif-4-latin.woff2",
)


def render_page(home: str) -> str:
    # The Space is a duplicate UI. The indexable guide and APIs live on Studio.
    page, count = re.subn(
        r'<meta name="robots" content="[^"]+">',
        '<meta name="robots" content="noindex, follow">\n'
        f'  <meta name="elemusic-api-origin" content="{SITE_ORIGIN}">', home,
    )
    if count != 1 or 'id="ms-practice-create"' in page:
        raise ValueError("Unexpected public Studio template")
    page = re.sub(r'  <(?:meta name="google-site-verification"|link rel="manifest")[^>]+>\n', '', page)
    page = re.sub(r'href="/(favicon\.(?:ico|svg)|apple-touch-icon\.png)', r'href="/static/brand/\1', page)
    page = re.sub(r"[ \t]+$", "", page, flags=re.M)
    page = re.sub(r'(<a\b[^>]*?)href="/(?!static/|\?|["#])', rf'\1target="_blank" rel="noopener" href="{SITE_ORIGIN}/', page)
    return re.sub(r'href="/(?!static/|\?|["#])', f'href="{SITE_ORIGIN}/', page)


def export(destination: Path) -> None:
    if destination.resolve().is_relative_to(STATIC.parent.parent):
        raise ValueError("Choose a destination outside the source tree")
    with patch.dict("os.environ", ELEMUSIC_CREATE_PUBLIC="0"), TestClient(app) as client:
        page = render_page(client.get("/").raise_for_status().text)
        songs = client.get("/api/templates").raise_for_status().json()["templates"]
        folder = destination / "static" / "templates"
        folder.mkdir(parents=True, exist_ok=True)
        for song in songs:
            key = song["id"]
            if not re.fullmatch(r"[a-zA-Z0-9_-]+", key):
                raise ValueError("Unexpected template id")
            data = client.get("/api/templates/" + key).raise_for_status()
            (folder / (key + ".json")).write_bytes(data.content + b"\n")
    for name in ASSETS:
        path = destination / "static" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(STATIC / name, path)
    (destination / "index.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    export(parser.parse_args().destination)
