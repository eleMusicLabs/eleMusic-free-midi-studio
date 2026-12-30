"""Discovery surfaces must point at a functioning, canonical rehearsal guide."""
import hashlib
import html
import json
from collections import Counter
from pathlib import Path
import re
import tomllib
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app import __version__, songbook_pages, templates_catalog, workflows
from app.main import app
from app.seo_content import SITE_ORIGIN
from app.songbook_lessons import LESSONS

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


def test_public_sitemap_is_reachable_without_scripts_or_a_file():
    tree = ET.fromstring(client.get("/sitemap.xml").content)
    paths = [node.text.removeprefix(SITE_ORIGIN) for node in tree.iterfind(".//{*}loc")]
    assert len(set(paths)) == len(paths)
    links = {}
    for path in paths:
        assert path.startswith("/") and "?" not in path and not path.startswith(("/api/", "/s/", "/static/"))
        response = client.get(path, follow_redirects=False)
        assert response.status_code == 200
        assert "noindex" not in response.headers.get("x-robots-tag", "").lower()
        assert 'name="robots" content="index, follow' in response.text
        assert response.text.count(f'rel="canonical" href="{SITE_ORIGIN}{path}"') == 1
        anchors = set(re.findall(r'<a\b[^>]*?href="(/[^"?#]*)"', response.text))
        links[path] = anchors.intersection(paths)
    reachable = {"/"} | links["/"]
    assert reachable.union(*(links[p] for p in reachable)) == set(paths)


def test_songbook_has_individual_visible_lessons_and_balanced_peer_links():
    assert set(LESSONS) == {item["id"] for item in templates_catalog.list_templates()}
    summary = client.get("/llms-full.txt").text
    hub = html.unescape(client.get("/songbook").text.split("<main", 1)[1])
    pages = songbook_pages.list_songbook_entries()
    incoming = Counter()
    focuses, exercises = set(), set()
    for entry in pages:
        path = entry["path"]
        lesson = LESSONS[entry["id"]]
        markup = client.get(path).text
        main = html.unescape(markup.split("<main", 1)[1].split("</main>", 1)[0])
        for peer in set(re.findall(r'href="(/songbook/[^"]+)"', main)):
            assert peer != path
            incoming[peer] += 1
        nodes = graph(markup)
        url = SITE_ORIGIN + path
        assert nodes[url + "#page"]["mainEntity"]["@id"] == url + "#lesson"
        assert nodes[url + "#lesson"]["teaches"] == lesson.focus
        composition = nodes[url + "#composition"]
        assert composition["creditText"] in main
        if entry["composer"].startswith("Traditional"):
            assert "composer" not in composition
        elif composition["composer"]["@type"] == "Person":
            assert composition["composer"]["name"] in entry["composer"]
            assert "(" not in composition["composer"]["name"]
        assert lesson.focus in main and lesson.focus in summary and lesson.focus in hub
        steps = nodes[url + "#howto"]["step"]
        assert [step["text"] for step in steps] == [lesson.listen, lesson.exercise]
        assert all(step["text"] in main for step in steps)
        for question in nodes[url + "#faq"]["mainEntity"]:
            assert question["name"] in main and question["acceptedAnswer"]["text"] in main
        assert f'{entry["bars"]}-bar arrangement' in main
        assert f'href="{entry["practice_href"]}"' in main
        focuses.add(lesson.focus)
        exercises.add(lesson.exercise)
    assert len(focuses) == len(exercises) == len(pages)
    assert set(incoming) == {item["path"] for item in pages}
    assert min(incoming.values()) >= 2


def test_guide_answers_and_contextual_links_match_the_visible_tool():
    for page in workflows.list_workflow_pages():
        path = page["path"]
        markup = client.get(path).text
        main = html.unescape(markup.split("<main", 1)[1].split("</main>", 1)[0])
        faq = graph(markup)[SITE_ORIGIN + path + "#faq"]["mainEntity"]
        for item in faq:
            assert item["name"] in main and item["acceptedAnswer"]["text"] in main, path
        for item in page["faqs"]:
            if "guide" in item:
                assert f'href="{item["guide"]}"' in main
                if item["guide"].startswith("/"):
                    assert client.get(item["guide"], follow_redirects=False).status_code == 200
    editor = client.get("/online-midi-editor").text
    assert "https://elemusiclabs.com/custom-instrumental-covers/?utm_source=elemusic.studio" in editor
    assert "individual USD quote" in editor and "public release under eleMusic" in editor
    assert "exact note-for-note voice separation" not in client.get("/satb-vocal-part-isolator").text


def test_practice_release_consistency():
    assert tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["version"] == __version__
    assert f'\nversion: "{__version__}"' in (ROOT / "CITATION.cff").read_text()
    home = client.get("/").text
    for asset in ("social-links.js", "free-studio.js", "sheetmusic.js", "part-score.js", "part-practice.js",
                  "part-practice.css", "ele-social.css", "studio.css", "studio-disclosures.js"):
        digest = hashlib.sha256((ROOT / "app/static/app" / asset).read_bytes()).hexdigest()
        assert asset + "?v=" + digest[:12] in home
    launch = hashlib.sha256((ROOT / "app/static/app/workflow-launch.js").read_bytes()).hexdigest()
    assert "workflow-launch.js?v=" + launch[:12] in client.get("/choir-practice-tracks").text


def test_open_source_space_includes_free_rehearsal(tmp_path, monkeypatch):
    from tools.export_space import export

    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    export(tmp_path)
    page = (tmp_path / "index.html").read_text()
    assert 'name="elemusic-api-origin" content="https://elemusic.studio"' in page
    assert page.count('name="robots"') == 1 and "noindex, follow" in page
    assert "eleMusic: Technology for Musicians" in page.split("<footer", 1)[1]
    assert '<link rel="canonical" href="https://elemusic.studio/">' in page
    assert f'href="{SITE_ORIGIN}{GUIDE}"' in page
    assert 'id="ms-practice-open"' in page and 'id="ms-practice-create"' not in page
    assert page.count('href="https://elemusic.io/discord"') == 1
    assert 'aria-describedby="ms-share-privacy"' in page and 'id="ms-share-privacy"' in page
    for url in (f"{SITE_ORIGIN}/privacy#share-links", f"{SITE_ORIGIN}/terms", "https://elemusic.io/legal"):
        assert f'href="{url}"' in page
    assert 'id="discord"' in (tmp_path / "static/brand/ele-social.svg").read_text()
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
