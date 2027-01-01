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
    assert 'rel="canonical" href="https://eletheory.com/studio"' in launch
    assert f'property="og:url" content="{SITE_ORIGIN}{PLAYER}"' in launch


def test_classroom_is_a_separate_school_option():
    from app import learning

    for path in ("/", "/about", "/songbook", "/learn-piano-online"):
        assert f'href="{learning.CLASSROOM}"' in client.get(path).text
    for path in ("/llms.txt", "/llms-full.txt"):
        guide = client.get(path).text
        assert learning.CLASSROOM in guide and "$24.75" in guide and "$0.99" in guide
        assert "10 to 100 devices" in guide and "10 to 100 browser profiles" not in guide
        assert "Each code works once and expires after 10 minutes." in guide
        assert "Personal in-app purchases remain separate." in guide
    for markup in (guide, client.get("/about").text):
        assert "one browser profile, one Kids app and one Academy app on the same device" in markup
        assert "compatible, approved version" in markup
    assert "separate from Family and eleMusic All Access" in guide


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


def test_score_tools_reachable_without_opening_a_file():
    from app import learning

    destinations = (
        "https://eletheory.com/studio/rehearsal",
        "https://eletheory.com/studio/rehearsal#saved",
        "https://eletheory.com/studio?practice=1",
        "https://eletheory.com/studio/transcribe",
    )
    for path in ("/llms.txt", "/llms-full.txt"):
        text = client.get(path).text
        for url in destinations:
            assert f"]({url})" in text
    guides = [item["path"] for item in workflows.list_workflow_pages() if item.get("handoff_practice")]
    assert GUIDE in guides and "/practice-my-part" in guides
    for path in guides:
        main = client.get(path).text.split("<main", 1)[1].split("</main>", 1)[0]
        assert 'href="/?practice=1"' in main and 'id="wf-pick-file-btn"' in main
        assert "create.elemusiclabs.com" not in main
        for url in destinations:
            assert f'href="{url}"' in main, path
    assert f'href="{learning.TRANSCRIBE}"' in client.get("/mp3-to-sheet-music").text


def test_mp3_guide_distinguishes_free_transcription_and_optional_scores():
    from app import learning

    path = "/mp3-to-sheet-music"
    guide = client.get(path).text
    assert 'data-handoff-view="sheet"' in guide and 'href="/?launch=import-dialog&amp;view=sheet"' in guide
    assert 'accept=".wav,audio/wav,.mid,.midi,.musicxml,.mxl,.pdf,.abc"' in guide
    about = client.get("/about").text
    for dest in (learning.TRANSCRIBE, learning.SCORES):
        assert f'href="{dest}"' in guide
        assert f'href="{dest}"' in about
    assert "save MIDI without signing in" in guide
    assert "eleMusic Create arranges your own MP3" not in about
    nodes = graph(guide)
    questions = nodes[SITE_ORIGIN + path + "#faq"]["mainEntity"]
    answer, = (item["acceptedAnswer"]["text"] for item in questions if "transposing sheet music" in item["name"])
    assert "Adults 18 and up" in answer and "Academy Scores" in answer
    assert "music you wrote and a recording you own" in answer and "Third-party covers are excluded" in answer
    assert "Two credits" in answer and "one arrangement" in answer and "30 days" in answer
    assert answer in html.unescape(guide.split("<main", 1)[1])
    for url in ("/", "/llms.txt", "/llms-full.txt"):
        page = html.unescape(client.get(url).text)
        assert answer in page, url
        assert "MP3-to-sheet-music score in eleMusic Create" not in page
    assert "Sheet Music -> Arrange a recording" not in html.unescape(guide)
    assert "93-Instrument MP3 to Sheet Music in eleMusic Create" not in guide
    assert all("Create" not in step["name"] + step["text"] for step in nodes[SITE_ORIGIN + path + "#howto"]["step"])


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
    assert "/" not in paths
    home = client.get("/").text
    assert 'rel="canonical" href="https://eletheory.com/studio"' in home
    reachable = set(re.findall(r'href="(/[^"?#]*)"', home)).intersection(paths)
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


def test_standalone_appearance_metadata():
    for path in ("/?studio=local", "/songbook", GUIDE, "/terms", "/missing"):
        page = client.get(path).text
        assert "system-appearance.css?v=" in page
        assert 'name="color-scheme" content="light dark"' in page
        for scheme in ("light", "dark"):
            assert f'name="theme-color" media="(prefers-color-scheme: {scheme})"' in page


def test_practice_release_consistency():
    assert tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["version"] == __version__
    assert f'\nversion: "{__version__}"' in (ROOT / "CITATION.cff").read_text()
    home = client.get("/").text
    for asset in ("social-links.js", "free-studio.js", "sheetmusic.js", "part-score.js", "part-practice.js",
                  "part-practice.css", "ele-social.css", "studio.css", "system-appearance.css", "studio-disclosures.js"):
        digest = hashlib.sha256((ROOT / "app/static/app" / asset).read_bytes()).hexdigest()
        assert asset + "?v=" + digest[:12] in home
    launch = hashlib.sha256((ROOT / "app/static/app/workflow-launch.js").read_bytes()).hexdigest()
    assert "workflow-launch.js?v=" + launch[:12] in client.get("/choir-practice-tracks").text


def test_open_source_space_includes_free_rehearsal(tmp_path, monkeypatch):
    from tools.export_space import export

    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    export(tmp_path)
    page = (tmp_path / "index.html").read_text()
    assert "system-appearance.css" not in page
    assert 'name="elemusic-api-origin" content="https://elemusic.studio"' in page
    assert page.count('name="robots"') == 1 and "noindex, follow" in page
    assert "eleMusic: Technology for Musicians" in page.split("<footer", 1)[1]
    assert '<link rel="canonical" href="https://eletheory.com/studio">' in page
    assert 'href="https://eletheory.com/studio">Free Studio at Academy' in page
    assert 'data-academy-editor' in page and 'id="studio-edit" class="studio-panel" hidden' in page
    assert '<span>eleMusic Free MIDI Studio</span>' in page and 'id="academy-lessons"' not in page
    assert '/static/band/' not in page and '/static/faults.js' not in page
    assert f'href="{SITE_ORIGIN}/llms.txt"' in page
    assert 'data-academy-editor' not in client.get("/").text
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
    for name in ("nunito.woff2", "Nunito-OFL.txt"):
        font = Path("static/fonts") / name
        assert (tmp_path / font).read_bytes() == (ROOT / "app" / font).read_bytes()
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


def test_public_learning_paths_and_answers_do_not_depend_on_javascript():
    from app import learning
    from app.seo_content import LEARNING_FAQS

    assert set(learning.GUIDES) == set(workflows.WORKFLOW_PAGES)
    assert set(learning.SONGS) == set(LESSONS)
    for path, lesson in [
        ("/", learning.PIANO), ("/songbook", learning.PIANO), ("/about", learning.PIANO),
        *(("/" + slug, lesson) for slug, lesson in learning.GUIDES.items()),
        *(("/songbook/" + slug, lesson) for slug, lesson in learning.SONGS.items()),
    ]:
        markup = client.get(path).raise_for_status().text
        pair = markup.split('<div class="learning-pair">', 1)[1].split('<p class="lesson-note">', 1)[0]
        assert lesson.title in pair and f'href="{lesson.url}"' in pair, path
        assert 'href="https://elekids.org/practice"' in pair, path
        assert pair.count('rel="noopener noreferrer"') == 2
        assert "Ages 13+" in pair and "Ages 4 to 12" in pair
    home = client.get("/").text
    faq = next(n for n in graph(home).values() if n["@type"] == "FAQPage")
    visible = html.unescape(home.split('id="faq-heading"')[1].split("</section>")[0])
    for item in LEARNING_FAQS:
        entry = next(q for q in faq["mainEntity"] if q["name"] == item["q"])
        assert entry["acceptedAnswer"]["text"] == item["a"]
        assert item["a"] in visible and item["guide"] in visible
        for guide in ("/llms.txt", "/llms-full.txt"):
            text = client.get(guide).text
            assert item["a"] in text and item["guide"] in text


def test_academy_build_keeps_the_complete_editor_and_its_local_catalog(tmp_path):
    from tools.export_space import ASSETS, export

    export(tmp_path, academy=True)
    page = (tmp_path / "studio/index.html").read_text()
    assert "system-appearance.css" not in page
    assert 'rel="canonical" href="https://eletheory.com/studio"' in page
    assert 'property="og:url" content="https://eletheory.com/studio"' in page
    assert 'name="elemusic-api-origin" content="https://elemusic.studio"' in page
    assert 'href="https://elemusic.studio/?studio=local"' in page
    assert 'href="https://eletheory.com/studio?practice=1"' in page
    assert 'href="https://eletheory.com/studio/rehearsal">Scores</a>' in page
    assert 'href="https://eletheory.com/studio/rehearsal#saved"' in page
    assert 'href="https://eletheory.com/studio/transcribe"' in page
    assert 'name="robots" content="index, follow' in page
    assert 'data-clean-rip-available="true"' in page
    assert 'src="/static/brand/favicon.svg?' in page
    assert 'href="/schools"' in page and 'href="https://elemusic.studio/schools"' not in page
    assert 'data-academy-editor' in page and '<span>eleMusic Academy</span>' in page
    assert 'title="LLMs Summary" href="https://eletheory.com/llms.txt"' in page
    assert f'title="Full Studio reference" href="{SITE_ORIGIN}/llms-full.txt"' in page
    faults = '<script src="/static/faults.js?v=1" data-editor></script>'
    assert page.count(faults) == 1 and page.index(faults) < page.index('/static/app/studio-disclosures.js')
    assert 'data-classroom' in (tmp_path / "static/app/free-studio.js").read_text()
    assert 'id="rt-clean-rip-privacy"' in page
    assert 'id="ms-practice-create"' not in page and 'name="google-site-verification"' not in page
    ids = lambda s: set(re.findall(r'\bid="([^"]+)"', s))
    assert ids(client.get("/").text) - {"ms-practice-create"} <= ids(page)
    assert graph(page)[SITE_ORIGIN + "/#app"]["url"] == "https://eletheory.com/studio"
    catalog = json.loads((tmp_path / "static/templates/catalog.json").read_text())
    assert len(catalog["templates"]) == 24
    for song in catalog["templates"]:
        assert (tmp_path / ("static/templates/" + song["id"] + ".json")).is_file()
    for name in ASSETS:
        assert (tmp_path / "static" / name).read_bytes() == (ROOT / "app/static" / name).read_bytes()


def test_academy_search_answers_match_the_visible_editor():
    from app import learning
    from tools.export_space import academy_page, render_page

    page = render_page(academy_page(), academy=True)
    nodes = graph(page)
    url = learning.ACADEMY_STUDIO
    web = nodes[url + "#page"]
    assert web["url"] == url
    assert web["mainEntity"]["@id"] == SITE_ORIGIN + "/#app"
    assert f'<title>{web["name"]}</title>' in html.unescape(page)
    visible = html.unescape(page.split("<main ", 1)[1].split("</main>", 1)[0])
    assert web["description"] in visible
    assert web["image"] == "https://eletheory.com/static/studio-share.png"
    assert page.count('content="' + web["image"] + '"') == 2
    for question in nodes[url + "#faq"]["mainEntity"]:
        assert question["name"] in visible and question["acceptedAnswer"]["text"] in visible
    howto = nodes[url + "#howto"]
    assert howto["name"] in visible
    for step in howto["step"]:
        assert step["name"] in visible and step["text"] in visible
    assert "Import Sheet / MIDI" not in json.dumps(howto)
    assert SITE_ORIGIN + "/#create-mcp-connector" not in nodes
