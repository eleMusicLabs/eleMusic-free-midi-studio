"""Export the same editor to the public Academy site or static Hugging Face Space."""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import shutil
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import learning, seo_content
from app.main import _page_context, app, templates
from starlette.requests import Request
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
    "fonts/Nunito-OFL.txt", "fonts/nunito.woff2",
    "fonts/OFL.txt", "fonts/source-serif-4-latin.woff2",
)


def academy_page() -> str:
    # Build only from public constants, never an Academy account or guest request.
    request = Request({"type": "http", "path": "/", "headers": [], "query_string": b""})
    ctx = _page_context(request)
    ctx.update(
        academy_host=True, compact_editor=True, canonical_url=learning.ACADEMY_STUDIO,
        diagnostics_enabled=False, editor_faults_url="/static/faults.js?v=1",
        page_title=seo_content.ACADEMY_TITLE, page_description=seo_content.ACADEMY_DESCRIPTION,
        guide_title=seo_content.ACADEMY_GUIDE, guide_steps=seo_content.ACADEMY_STEPS,
        faq_items=seo_content.ACADEMY_FAQS, academy_preview=seo_content.ACADEMY_PREVIEW,
        site_name="eleMusic Academy", jsonld=seo_content.build_home_jsonld(academy=True),
        create_public=False, clean_ringtone_rip_available=True,
    )
    return templates.env.get_template("index.html").render(ctx)


def render_page(home: str, *, academy: bool = False) -> str:
    # Only the Academy page is indexable. The Space is a duplicate UI.
    page, count = re.subn(
        r'<meta name="robots" content="[^"]+">',
        (r'\g<0>' if academy else '<meta name="robots" content="noindex, follow">') + '\n'
        f'  <meta name="elemusic-api-origin" content="{SITE_ORIGIN}">', home,
    )
    if count != 1 or 'id="ms-practice-create"' in page:
        raise ValueError("Unexpected public Studio template")
    page = re.sub(r'  <(?:meta name="google-site-verification"|link rel="manifest")[^>]+>\n', '', page)
    page = re.sub(r'(href|src)="/(favicon\.(?:ico|svg)|apple-touch-icon\.png)', r'\1="/static/brand/\2', page)
    page = re.sub(r"[ \t]+$", "", page, flags=re.M)
    if academy:
        page = page.replace('href="/?', 'href="https://eletheory.com/studio?')
    else:
        page = page.replace('href="/"', f'target="_blank" rel="noopener noreferrer" href="{learning.ACADEMY_STUDIO}"')
        page = page.replace('>MIDI Studio</a>', '>Free Studio at Academy &#8599;</a>')
    page = re.sub(r'(<a\b[^>]*?)href="/(?!static/|\?|["#])', rf'\1target="_blank" rel="noopener" href="{SITE_ORIGIN}/', page)
    page = re.sub(r'href="/(?!static/|\?|["#])', f'href="{SITE_ORIGIN}/', page)
    if academy:
        page = page.replace(f'href="{learning.CLASSROOM}"', 'href="/schools"')
        page = page.replace(f'href="{SITE_ORIGIN}/llms.txt"', 'href="https://eletheory.com/llms.txt"')
    return page


def export(destination: Path, *, academy: bool = False) -> None:
    if destination.resolve().is_relative_to(STATIC.parent.parent):
        raise ValueError("Choose a destination outside the source tree")
    with patch.dict("os.environ", ELEMUSIC_CREATE_PUBLIC="0"), TestClient(app) as client:
        if academy:
            home = academy_page()
        else:
            # Share the compact editor while preserving the Space's Studio identity and links.
            response = client.get("/").raise_for_status()
            home = templates.env.get_template("index.html").render(
                response.context, compact_editor=True, diagnostics_enabled=False,
            )
        page = render_page(home, academy=academy)
        catalog = client.get("/api/templates").raise_for_status()
        songs = catalog.json()["templates"]
        folder = destination / "static" / "templates"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "catalog.json").write_bytes(catalog.content + b"\n")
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
    editor = destination / "studio" if academy else destination
    editor.mkdir(parents=True, exist_ok=True)
    if academy:
        for name in ("LICENSE", "THIRD-PARTY-NOTICES.md"):
            shutil.copyfile(STATIC.parents[1] / name, editor / name)
    (editor / "index.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--academy", action="store_true", help="Generate the public /studio page in an Academy checkout")
    args = parser.parse_args()
    export(args.destination, academy=args.academy)
