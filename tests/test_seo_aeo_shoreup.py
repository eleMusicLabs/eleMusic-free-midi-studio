"""Regression suite for the Dec 15, 2026 SEO & AEO shore-up on elemusic.studio."""
from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app.main import app
from app import templates_catalog as TCAT

client = TestClient(app)

RETIRED_CREATE_PHRASES = (
    "brand jingles",
    "brand jingle",
    "parodies",
    "licensed cover",
    "music videos",
    "24 fps",
    "Create Credits",
    "studio AI ringtones",
)


def _assert_current_positioning(path: str, text: str) -> None:
    stale = re.search(
        r"\b(?:dental|dentists?|treatment rooms?|waiting rooms?|per location|14-day trial|"
        r"invite[- ]only|invitation[- ]only|by invitation)\b",
        text, re.I,
    )
    assert not stale, (path, stale.group())


def _extract_jsonld_types(html: str) -> set[str]:
    m = re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', html, re.S)
    assert m is not None
    doc = json.loads(m.group(1))
    types: set[str] = set()
    for node in doc.get("@graph", []):
        t = node.get("@type")
        if isinstance(t, list):
            types.update(str(x) for x in t)
        elif t:
            types.add(str(t))
    return types


def test_new_practice_and_piano_learning_workflows_indexed_and_clean() -> None:
    sitemap = client.get("/sitemap.xml").text
    tree = ET.fromstring(sitemap)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = {el.text for el in tree.findall("sm:url/sm:loc", ns)}
    assert len(locs) >= 43

    for core_path in ("/", "/about"):
        core_html = client.get(core_path).text
        assert "\u2014" not in core_html and "\u2013" not in core_html, core_path
        assert "style=" not in core_html, core_path

    seen_titles: set[str] = set()
    seen_descs: set[str] = set()
    for path, expected_flag in [
        ("/choir-practice-tracks", 'data-handoff-practice="1"'),
        ("/practice-my-part", 'data-handoff-practice="1"'),
        ("/minus-one-practice-track-maker", 'data-handoff-practice="1"'),
        ("/satb-vocal-part-isolator", 'data-handoff-practice="1"'),
        ("/pdf-choir-and-ensemble-rehearsal", 'data-handoff-practice="1"'),
        ("/sheet-music-tempo-changer-and-looper", 'data-handoff-practice="1"'),
        ("/learn-piano-online", 'data-handoff-learn="1"'),
        ("/piano-hand-separation-and-wait-for-note", 'data-handoff-learn="1"'),
        ("/mp3-to-sheet-music", 'data-handoff-view="sheet"'),
    ]:
        assert f"https://elemusic.studio{path}" in locs
        res = client.get(path)
        assert res.status_code == 200
        assert client.head(path).status_code == 200
        html = res.text
        title_m = re.search(r"<title>(.*?)</title>", html)
        desc_m = re.search(r'<meta name="description" content="([^"]+)"', html)
        assert title_m and desc_m, path
        assert title_m.group(1) not in seen_titles, (path, title_m.group(1))
        assert desc_m.group(1) not in seen_descs, (path, desc_m.group(1))
        seen_titles.add(title_m.group(1))
        seen_descs.add(desc_m.group(1))
        assert expected_flag in html
        assert f'rel="canonical" href="https://elemusic.studio{path}"' in html
        assert "\u2014" not in html and "\u2013" not in html
        assert "style=" not in html
        for phrase in RETIRED_CREATE_PHRASES:
            assert phrase not in html, (path, phrase)
        hrefs = re.findall(r'href="(https://(?:elemusiclabs\.com/|create\.elemusiclabs\.com/login\?)[^"]*)"', html)
        assert hrefs and all("utm_content=" in h for h in hrefs), (path, hrefs)
        types = _extract_jsonld_types(html)
        assert {"WebPage", "BreadcrumbList", "WebApplication", "HowTo", "FAQPage"}.issubset(types)


def test_programmatic_songbook_hub_and_all_24_piece_pages() -> None:
    sitemap = client.get("/sitemap.xml").text
    assert "<loc>https://elemusic.studio/songbook</loc>" in sitemap

    hub = client.get("/songbook")
    assert hub.status_code == 200
    assert client.head("/songbook").status_code == 200
    hub_html = hub.text
    assert "\u2014" not in hub_html and "\u2013" not in hub_html
    assert "style=" not in hub_html
    assert {"CollectionPage", "BreadcrumbList", "ItemList", "FAQPage"}.issubset(_extract_jsonld_types(hub_html))
    hub_hrefs = re.findall(r'href="(https://(?:elemusiclabs\.com/|create\.elemusiclabs\.com/login\?)[^"]*)"', hub_html)
    assert hub_hrefs and all("utm_content=" in h for h in hub_hrefs)

    templates = TCAT.list_templates()
    assert len(templates) == 24
    for tpl in templates:
        path = f"/songbook/{tpl['id']}"
        assert f"<loc>https://elemusic.studio{path}</loc>" in sitemap
        res = client.get(path)
        assert res.status_code == 200, path
        html = res.text
        assert f'rel="canonical" href="https://elemusic.studio{path}"' in html
        assert f"/?song={tpl['id']}&amp;learn=1" in html
        assert f"/?song={tpl['id']}&amp;practice=1" in html
        assert "\u2014" not in html and "\u2013" not in html
        assert "style=" not in html
        for phrase in RETIRED_CREATE_PHRASES:
            assert phrase not in html, (path, phrase)
        hrefs = re.findall(r'href="(https://(?:elemusiclabs\.com/|create\.elemusiclabs\.com/login\?)[^"]*)"', html)
        assert hrefs and all("utm_content=" in h for h in hrefs), (path, hrefs)
        types = _extract_jsonld_types(html)
        assert {"WebPage", "BreadcrumbList", "MusicComposition", "LearningResource", "HowTo", "FAQPage"}.issubset(types)

    missing = client.get("/songbook/not-a-real-piece")
    assert missing.status_code == 404
    assert missing.headers.get("x-robots-tag") == "noindex"


def test_free_lessons_distinguish_create_arrangements_in_visible_and_structured_answers() -> None:
    from html import unescape

    from tools.export_space import render_page

    guide = "https://create.elemusiclabs.com/midi-stems#public-domain"
    examples = {"jingle-bells": "cyberpunk version of Jingle Bells", "amazing-grace": "Arrange Amazing Grace"}
    for path in ("/songbook", "/online-midi-editor", *(f"/songbook/{slug}" for slug in examples)):
        page = client.get(path).raise_for_status().text
        body = unescape(page.split("<body", 1)[1])
        assert body.count(f'href="{guide}"') == 1
        raw = re.search(r'<script type="application/ld\+json">\s*(.*?)</script>', page, re.S)
        graph = json.loads(raw[1])["@graph"]
        faq = next(item for item in graph if item["@type"] == "FAQPage")
        question, = [q for q in faq["mainEntity"] if "reviewed edition" in q["acceptedAnswer"]["text"]]
        answer = question["acceptedAnswer"]["text"]
        assert question["name"] in body and answer in body
        assert all(s in answer for s in ("US", "paid", "eleMusic Create", "Beethoven", "authorized MCP", "private"))
        if path.startswith("/songbook/"):
            assert examples[path.rsplit("/", 1)[1]] in answer
            assert "8-bar lesson free" in answer
            assert next(n for n in graph if n["@type"] == "LearningResource")["isAccessibleForFree"] is True
    for entry in TCAT.list_templates():
        if entry["id"] not in examples:
            assert guide not in client.get("/songbook/" + entry["id"]).text
    for path in ("/llms.txt", "/llms-full.txt"):
        summary = client.get(path).text
        assert guide in summary and "paid eleMusic Create" in summary
        assert all(f"https://elemusic.studio/songbook/{slug}" in summary for slug in examples)
    space = render_page(client.get("/").text)
    assert "noindex, follow" in space and guide not in space


def test_llms_txt_covers_part_practice_piano_learning_and_songbook() -> None:
    llms = client.get("/llms.txt").text
    llms_full = client.get("/llms-full.txt").text
    _assert_current_positioning("/llms.txt", llms)
    _assert_current_positioning("/llms-full.txt", llms_full)
    for expected in (
        "https://elemusic.studio/choir-practice-tracks",
        "https://elemusic.studio/practice-my-part",
        "https://elemusic.studio/minus-one-practice-track-maker",
        "https://elemusic.studio/satb-vocal-part-isolator",
        "https://elemusic.studio/pdf-choir-and-ensemble-rehearsal",
        "https://elemusic.studio/sheet-music-tempo-changer-and-looper",
        "https://elemusic.studio/learn-piano-online",
        "https://elemusic.studio/piano-hand-separation-and-wait-for-note",
        "https://elemusic.studio/mp3-to-sheet-music",
        "https://elemusiclabs.com/mp3-to-sheet-music/",
        "https://elemusic.studio/songbook",
        "https://elekids.org/",
        "https://eletheory.com/",
        "https://eletheory.com/courses",
        "https://create.elemusiclabs.com/mcp",
        "npx -y @elemusic/mcp setup",
        "## Direct Answers for Search & Assistants",
    ):
        assert expected in llms
    for learn_path in ("/learn-piano-online", "/piano-hand-separation-and-wait-for-note"):
        learn_html = client.get(learn_path).text
        assert "eleMusic Academy" in learn_html and "https://eletheory.com/courses" in learn_html
    assert "https://elemusic.studio/songbook/fur-elise" in llms_full
    assert "https://elemusic.studio/songbook/canon-in-d" in llms_full
    assert "\u2014" not in llms_full and "\u2013" not in llms_full
    for phrase in RETIRED_CREATE_PHRASES:
        assert phrase not in llms_full


def test_all_sitemap_urls_have_bounded_unique_serp_metadata_and_robots_parity() -> None:
    import html as htmllib

    robots = client.get("/robots.txt").text
    assert "Content-Signal: search=yes, ai-input=yes, ai-train=yes" in robots
    assert "Disallow: /api/" in robots
    for bot in (
        "Googlebot",
        "bingbot",
        "GPTBot",
        "OAI-SearchBot",
        "ChatGPT-User",
        "ClaudeBot",
        "Claude-SearchBot",
        "Claude-User",
        "PerplexityBot",
        "Perplexity-User",
        "DuckAssistBot",
        "Meta-WebIndexer",
        "MistralAI-User",
        "YouBot",
        "GrokBot",
        "Google-Extended",
        "Applebot-Extended",
        "CCBot",
    ):
        assert f"User-agent: {bot}" in robots, bot

    sitemap = client.get("/sitemap.xml").text
    tree = ET.fromstring(sitemap)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [el.text for el in tree.findall("sm:url/sm:loc", ns)]
    assert len(locs) == 43
    assert "https://elemusic.studio/" not in locs

    seen_titles: set[str] = set()
    seen_descs: set[str] = set()
    for loc in locs:
        path = loc.replace("https://elemusic.studio", "") or "/"
        res = client.get(path)
        assert res.status_code == 200, path
        title = htmllib.unescape(re.search(r"<title>(.*?)</title>", res.text, re.S).group(1)).strip()
        desc = htmllib.unescape(re.search(r'<meta name="description" content="([^"]+)"', res.text).group(1)).strip()
        _assert_current_positioning(path, res.text)
        assert "Organization" in _extract_jsonld_types(res.text), path
        assert "https://elemusic.fm/#org" not in res.text, path
        footer = res.text.split("<footer", 1)[1]
        assert 'href="https://elemusic.io/"' in footer, path
        for slug in ("joshua", "amanda"):
            assert f'href="https://elemusic.io/founders#{slug}"' in footer, path
        assert "eleMusic: Technology for Musicians" in res.text.split("<footer", 1)[1], path
        assert f'rel="canonical" href="{loc}"' in res.text, path
        assert f'property="og:url" content="{loc}"' in res.text, path
        for attr, network in (("property", "og"), ("name", "twitter")):
            for key, expected in (("title", title), ("description", desc)):
                tag = re.search(f'<meta {attr}="{network}:{key}" content="([^"]+)"', res.text)
                assert tag and htmllib.unescape(tag.group(1)) == expected, (path, network, key)
        assert 20 <= len(title) <= 65, (path, len(title), title)
        assert 70 <= len(desc) <= 160, (path, len(desc), desc)
        assert title not in seen_titles, (path, title)
        assert desc not in seen_descs, (path, desc)
        seen_titles.add(title)
        seen_descs.add(desc)


def test_parent_brand_supports_studio_without_relabeling_the_editor_or_shared_music():
    line = "eleMusic: Technology for Musicians"
    for path in ("/", "/about"):
        markup = client.get(path).text
        graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', markup, re.S)[1])["@graph"]
        org = next(n for n in graph if n.get("@id") == "https://elemusic.io/#organization")
        assert org["url"] == "https://elemusic.io/"
        assert [(person["@type"], person["name"], person["@id"], person["url"]) for person in org["founder"]] == [
            ("Person", name, f"https://elemusic.io/founders#{slug}", f"https://elemusic.io/founders#{slug}")
            for name, slug in (("Joshua Nelson", "joshua"), ("Amanda Grutza", "amanda"))
        ]
        assert org["slogan"] == "Technology for Musicians"
        assert org["name"] == "eleMusic" and org["legalName"] == "eleMusic Inc."
        assert 'property="og:site_name" content="eleMusic Free MIDI Studio"' in markup
        assert line in re.search(r'<meta property="og:description" content="([^"]+)"', markup)[1]
    for path in ("/llms.txt", "/llms-full.txt"):
        assert line in client.get(path).text
    expired = client.get("/s/" + "0" * 24)
    assert expired.status_code == 404 and "noindex" in expired.headers["x-robots-tag"]
    assert line not in expired.text
    assert "https://elemusic.io/founders" not in expired.text
    for path in ("/about", "/llms.txt", "/llms-full.txt"):
        body = client.get(path).text.split("<footer", 1)[0]
        assert "Who founded eleMusic?" in body
        assert "https://elemusic.io/founders#joshua" in body and "https://elemusic.io/founders#amanda" in body
        assert "https://elekids.org/" in body and "https://eletheory.com/" in body
        assert "adults and teens ages 13 and up" in body and "https://elemusickids.org/" not in body


def test_custom_cover_service_is_separate_from_the_free_editor():
    page = client.get("/").text
    guide = "https://elemusiclabs.com/custom-covers/"
    assert guide + "?utm_source=elemusic.studio" in page
    assert "utm_content=home_custom_covers" in page
    about = client.get("/about").text
    assert "utm_content=about_custom_covers#listen" in about
    assert "utm_content=about_instrumental_covers" in about
    assert "separate U.S. service" in about and "public release by eleMusic" in about
    assert "utm_content=home_instrumental_covers" in page
    assert page.count("Can an instrument play the vocal melody?") >= 2
    assert "individual USD quote" in page and "Audio previews" in page
    assert "Request a custom cover by eleMusic" in page
    assert page.count("Who can record my favorite song in a different genre?") >= 2
    for path in ("/llms.txt", "/llms-full.txt"):
        text = client.get(path).text
        assert guide in text and "separate U.S. service" in text
        assert "public release under eleMusic" in text
        assert "https://elemusiclabs.com/custom-instrumental-covers/" in text
        assert "https://elemusiclabs.com/custom-covers/#listen" in text


def test_personalized_comedy_is_a_separate_service_with_public_release():
    page = client.get("/").text
    guide = "https://elemusiclabs.com/personalized-comedy-songs/"
    assert guide + "?utm_source=elemusic.studio" in page
    assert "utm_content=home_personalized_comedy" in page
    assert "mailto:hello@elemusiclabs.com" in page
    assert "900 credits" not in page
    assert page.count("Can eleMusic make a personalized comedy song for someone?") >= 2
    assert "cannot promise new words to a hit" in page
    assert 'href="https://create.elemusiclabs.com/custom-covers?kind=comedy' not in page
    for path in ("/llms.txt", "/llms-full.txt"):
        text = client.get(path).text
        assert guide in text and "individual USD quote" in text
        assert "invoice" in text and "900 credits" not in text
        assert "Replies go to our team." in text
        assert "Use personal details only with permission." in text


def test_create_mcp_discovery_manifest():
    path = "/.well-known/mcp.json"
    manifest = client.get(path, headers={"Origin": "https://example.org"})
    assert manifest.status_code == 200 and manifest.headers["content-type"] == "application/json"
    assert manifest.headers["access-control-allow-origin"] == "*"
    assert "set-cookie" not in manifest.headers
    assert manifest.json()["name"] == "com.elemusiclabs/mcp"
    assert manifest.json()["remotes"] == [
        {"type": "streamable-http", "url": "https://create.elemusiclabs.com/mcp"}
    ]
    assert client.head(path).status_code == 200
    assert client.post(path).status_code in (403, 405)
    for guide in ("/llms.txt", "/llms-full.txt"):
        text = client.get(guide).text
        assert "https://elemusic.studio" + path in text
        assert "npx -y @elemusic/mcp setup --client vscode" in text
        assert "npx -y @elemusic/mcp setup --client workspace" in text
