"""Discovery surfaces must point at a functioning, canonical rehearsal guide."""
import hashlib
import html
import json
from pathlib import Path
import re
import tomllib
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app import __version__, workflows
from app.main import app
from app.seo_content import SITE_ORIGIN

ROOT = Path(__file__).resolve().parents[1]
client = TestClient(app)
GUIDE = "/choir-practice-tracks"
PLAYER = "/?practice=1"


def graph(markup):
    script = re.search(r'<script type="application/ld\+json">\s*(.*?)</script>', markup, re.S)
    return {n["@id"]: n for n in json.loads(script[1])["@graph"] if "@id" in n}


def test_practice_answers_describe_the_visible_tool():
    home = client.get("/").text
    data = graph(home)
    app_info = data[SITE_ORIGIN + "/#app"]
    assert app_info["softwareVersion"] == __version__
    assert any("Practice my part" in x for x in app_info["featureList"])
    assert app_info["subjectOf"]["@id"] in graph(client.get(GUIDE).text)
    assert data[SITE_ORIGIN + "/#source"]["targetProduct"]["@id"] == app_info["@id"]
    faq = next(n for n in data.values() if n["@type"] == "FAQPage")
    visible = html.unescape(home.split('id="faq-heading"')[1].split("</section>")[0])
    for question in ("How can I hear just my alto part", "Can I make a free practice track"):
        q = next(q for q in faq["mainEntity"] if q["name"].startswith(question))
        assert q["name"] in visible and q["acceptedAnswer"]["text"] in visible
    for path in ("/", "/about"):
        html_text = client.get(path).text
        assert f'href="{GUIDE}"' in html_text and f'href="{PLAYER}"' in html_text
    launch = client.get(PLAYER).text
    assert "<title>Practice my part" in launch
    assert f'rel="canonical" href="{SITE_ORIGIN}/"' in launch
    assert f'property="og:url" content="{SITE_ORIGIN}{PLAYER}"' in launch


def test_workflows_are_discoverable_once():
    urls = [e.text for e in ET.fromstring(client.get("/sitemap.xml").text).iterfind(".//{*}loc")]
    for workflow in workflows.list_workflow_pages():
        assert urls.count(SITE_ORIGIN + workflow["path"]) == 1
    assert not any("practice=" in url for url in urls)
    assert "Sitemap: " + SITE_ORIGIN + "/sitemap.xml" in client.get("/robots.txt").text
    for filename in ("/llms.txt", "/llms-full.txt"):
        text = client.get(filename).text
        for term in (SITE_ORIGIN + GUIDE, SITE_ORIGIN + PLAYER, "Without me", "MusicXML", "separate MIDI", "PDF"):
            assert term in text
    assert "X-Practice-Parts: 1" in client.get("/llms-full.txt").text


def test_practice_release_consistency():
    assert tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["version"] == __version__
    assert f'\nversion: "{__version__}"' in (ROOT / "CITATION.cff").read_text()
    home = client.get("/").text
    for asset in ("free-studio.js", "sheetmusic.js", "part-score.js", "part-practice.js", "part-practice.css", "ele-social.css"):
        digest = hashlib.sha256((ROOT / "app/static/app" / asset).read_bytes()).hexdigest()
        assert asset + "?v=" + digest[:12] in home


def test_open_source_space_includes_free_rehearsal(tmp_path, monkeypatch):
    from tools.export_space import export

    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    export(tmp_path)
    page = (tmp_path / "index.html").read_text()
    assert 'name="elemusic-api-origin" content="https://elemusic.studio"' in page
    assert page.count('name="robots"') == 1 and "noindex, follow" in page
    assert f'href="{SITE_ORIGIN}{GUIDE}"' in page
    assert 'id="ms-practice-open"' in page and 'id="ms-practice-create"' not in page
    for path in re.findall(r'(?:href|src)="(/static/[^"?]+)', page):
        assert (tmp_path / path[1:]).read_bytes() == (ROOT / "app" / path[1:]).read_bytes()
    for name in ("practice-pdf", "local-pdf", "local-pdf-vector", "local-pdf-notation", "local-pdf-omr"):
        module = Path("static/app") / (name + ".mjs")
        assert (tmp_path / module).read_bytes() == (ROOT / "app" / module).read_bytes()
    song = tmp_path / "static/templates/amazing-grace.json"
    assert json.loads(song.read_text())["session"]


def test_practice_previews_show_the_rehearsal_score():
    import struct

    image = "/static/brand/choir-practice.png"
    png = client.get(image).raise_for_status().content
    assert struct.unpack(">II", png[16:24]) == (1200, 630)
    for path in (GUIDE, PLAYER):
        markup = client.get(path).text
        for tag in ("og:image", "twitter:image"):
            assert f'"{tag}" content="{SITE_ORIGIN}{image}?v={__version__}"' in markup
            assert f'"{tag}:alt" content="Practice my part' in markup
    assert graph(client.get(GUIDE).text)[SITE_ORIGIN + GUIDE + "#tool"]["image"] == SITE_ORIGIN + image
