"""Public rehearsal page, answer parity and review-before-import in Studio."""
from html import unescape
from importlib.util import find_spec
import json
from pathlib import Path
import re

from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.workflows import WORKFLOW_PAGES

if find_spec("playwright"):
    from playwright.sync_api import expect, sync_playwright
    from test_playwright_e2e import live_server_url as live_server_url

PATH = "/choir-practice-tracks"
URL = "https://elemusic.studio" + PATH
SCORE = Path(__file__).parent / "fixtures" / "practice" / "shared.musicxml"
browser_test = pytest.mark.skipif(not find_spec("playwright"), reason="Requires Playwright")


def test_practice_page_answers_match_visible_copy_and_link_both_ways():
    client = TestClient(app)
    response = client.get(PATH)
    assert response.status_code == client.head(PATH).status_code == 200
    html = response.text
    assert f'rel="canonical" href="{URL}"' in html
    assert f'property="og:url" content="{URL}"' in html
    assert 'href="/?practice=1"' in html
    assert 'data-handoff-practice="1"' in html
    assert 'utm_content=workflow_choir_practice_tracks_create' not in html
    assert '<h1>Free choir practice tracks from PDF, MIDI and MusicXML</h1>' in html
    graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)[1])["@graph"]
    nodes = {node["@id"]: node for node in graph if "@id" in node}
    assert nodes[URL + "#page"]["url"] == URL
    assert nodes[URL + "#tool"]["offers"]["price"] == "0"
    assert nodes[URL + "#tool"]["isAccessibleForFree"] is True
    questions = nodes[URL + "#faq"]["mainEntity"]
    assert len(questions) >= 4
    for item in questions:
        assert f'<h3>{item["name"]}</h3>' in unescape(html)
        assert f'<p>{item["acceptedAnswer"]["text"]}</p>' in unescape(html)
    for index, step in enumerate(nodes[URL + "#howto"]["step"], 1):
        assert step["position"] == index
        assert f'<strong>{step["name"]}.</strong> {step["text"]}' in unescape(html)
    for page in WORKFLOW_PAGES.values():
        if page["path"] != PATH:
            assert f'class="wf-related-card" href="{page["path"]}"' in html
            assert f'class="wf-related-card" href="{PATH}"' in client.get(page["path"]).text


@browser_test
@pytest.mark.parametrize("engine,width", [("chromium", 1200), ("webkit", 390)])
def test_tempo_guide_leads_to_the_described_lesson(live_server_url, engine, width):
    with sync_playwright() as pw:
        driver = getattr(pw, engine)
        if not Path(driver.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with driver.launch(headless=True) as browser:
            page = browser.new_page(viewport={"width": width, "height": 850})
            page.goto(live_server_url + "/sheet-music-tempo-changer-and-looper")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.locator('main a[href="/songbook/prelude-in-c"]').click()
            expect(page.locator("h1")).to_contain_text("Prelude in C")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.locator('main a[href="/?song=prelude-in-c&practice=1"]').click()
            expect(page.locator("#ms-practice-panel")).to_be_visible()
            expect(page.locator("#ms-practice-bpm")).to_have_value("88")
            expect(page.locator("#ms-practice-to")).to_have_value("8")
            expect(page.locator("#ms-practice-part option")).to_have_text(["Lead / Melody", "Bass"])
            page.locator("#ms-practice-slower").click()
            expect(page.locator("#ms-practice-bpm")).to_have_value("66")
            page.locator("#ms-practice-normal").click()
            expect(page.locator("#ms-practice-bpm")).to_have_value("88")


@browser_test
@pytest.mark.parametrize("engine,width", [("chromium", 1200), ("webkit", 390)])
def test_practice_score_handoff_requires_confirmation_and_clears_file(live_server_url, engine, width):
    with sync_playwright() as pw:
        driver = getattr(pw, engine)
        if not Path(driver.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with driver.launch() as browser:
            page = browser.new_page(viewport={"width": width, "height": 850})
            errors = []
            requests = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.on("request", lambda r: requests.append(r) if r.url.endswith("/api/import") else None)
            page.goto(live_server_url + "/")
            expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]\d+"))
            page.fill("#ms-title", "My arrangement")
            expect(page.locator("#ms-draft-status")).to_have_text("Saved locally in browser", timeout=10000)
            page.goto(live_server_url + PATH)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.set_input_files("#wf-file-input", SCORE)
            expect(page.locator("#ms-practice-review")).to_be_visible(timeout=12000)
            expect(page.locator("[data-practice-name]")).to_have_count(4)
            assert page.url == live_server_url + "/?practice=1"
            assert len(requests) == 1 and requests[0].headers["x-practice-parts"] == "1"
            page.click("#ms-practice-cancel")
            expect(page.locator("#ms-title")).to_have_value("My arrangement")
            assert page.evaluate("""async () => {
                const db = await new Promise(resolve => {
                    const req = indexedDB.open("elemusic_workflow_handoff_v1");
                    req.onsuccess = () => resolve(req.result);
                });
                const request = db.transaction("pending_imports").objectStore("pending_imports").count();
                const count = await new Promise(resolve => {request.onsuccess = () => resolve(request.result);});
                db.close();
                return count;
            }""") == 0
            page.reload()
            expect(page.locator("#ms-practice-panel")).to_be_visible()
            expect(page.locator("#ms-title")).to_have_value("My arrangement")
            assert len(requests) == 1
            page.goto(live_server_url + PATH)
            page.set_input_files("#wf-file-input", SCORE)
            page.click("#ms-practice-confirm", timeout=12000)
            expect(page.locator("#ms-practice-part option")).to_have_count(4)
            expect(page.locator("#web-midi-notes")).to_have_text("Notes: 96")
            assert not errors


@browser_test
def test_invalid_files_and_unavailable_handoff_storage_never_trigger_ordinary_import(live_server_url):
    with sync_playwright() as pw, pw.chromium.launch() as browser:
        page = browser.new_page()
        uploaded = []
        page.on("request", lambda r: uploaded.append(r) if r.url.endswith("/api/import") else None)
        page.add_init_script('Object.defineProperty(window, "indexedDB", {value: undefined});')
        page.goto(live_server_url + PATH)
        page.set_input_files("#wf-file-input", {"name": "choir.mp3", "mimeType": "audio/mpeg", "buffer": b"mp3"})
        expect(page.locator("#wf-status-msg")).to_contain_text("Choose a nonempty MIDI")
        assert page.url == live_server_url + PATH
        page.set_input_files("#wf-file-input", SCORE)
        expect(page.locator("#ms-practice-panel")).to_be_visible()
        assert page.url == live_server_url + "/?practice=1"
        expect(page.locator("#ms-practice-review")).to_be_hidden()
        assert not uploaded


def test_satb_example_is_first_and_matches_the_visible_instructions():
    client = TestClient(app)
    path = "/satb-vocal-part-isolator"
    canonical = "https://elemusic.studio" + path
    html = client.get(path).text
    assert f'rel="canonical" href="{canonical}"' in html
    assert "<title>Free SATB Vocal Part Isolator (Soprano to Bass) | eleMusic</title>" in html
    body = unescape(html.split("<main", 1)[1].split("</main>", 1)[0])
    assert body.count('href="/?practice=1"') == 1
    assert body.index('href="/?practice=1"') < body.index('id="wf-dropzone"')
    assert 'aria-describedby="choir-example-steps"' in body
    assert "No file or account needed" in body
    assert body.index("Try four voices") < body.index("Start practicing") < body.index("My part only")
    assert 'aria-describedby="wf-drop-hint"' in body and 'href="/privacy"' in body
    assert 'href="https://eletheory.com/courses/intervals/direction"' in body
    assert 'id="choir-example-steps"' not in client.get(PATH).text
    graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)[1])["@graph"]
    nodes = {node["@id"]: node for node in graph if "@id" in node}
    for question in nodes[canonical + "#faq"]["mainEntity"]:
        assert question["name"] in body and question["acceptedAnswer"]["text"] in body
    for step in nodes[canonical + "#howto"]["step"]:
        assert step["name"] in body and step["text"] in body
    assert "bars 5 and 6 at 75%" in body and "bars 4 to 6" not in body


@browser_test
@pytest.mark.parametrize("engine,width", [("chromium", 1280), ("webkit", 375)])
def test_satb_rehearsal_with_no_file(live_server_url, engine, width):
    with sync_playwright() as pw:
        driver = getattr(pw, engine)
        if not Path(driver.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with driver.launch(headless=True) as browser:
            page = browser.new_page(viewport={"width": width, "height": 667})
            imports = []
            page.on("request", lambda r: imports.append(r) if "/api/import" in r.url else None)
            page.goto(live_server_url + "/satb-vocal-part-isolator")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            start = page.get_by_role("link", name="Try the free choir example")
            expect(start).to_be_in_viewport(ratio=1)
            start.click()
            page.click("#ms-practice-demo")
            page.click("#ms-practice-confirm")
            page.select_option("#ms-practice-part", label="Alto")
            for name, number in (("from", "5"), ("to", "6")):
                field = page.locator("#ms-practice-" + name)
                field.fill(number)
                field.blur()
            page.check("#ms-practice-loop")
            page.click("#ms-practice-slower")
            expect(page.locator("#ms-practice-bpm")).to_have_value("66")
            page.click('[data-practice-mix="solo"]')
            expect(page.locator("#ms-practice-mix-label")).to_have_text("Alto only")
            page.click("#ms-practice-play")
            expect(page.locator("#ms-practice-bar")).to_contain_text("Bar 5")
            page.click('[data-practice-mix="minus"]')
            expect(page.locator("#ms-practice-mix-label")).to_have_text("Without Alto")
            page.click("#ms-practice-play")
            expect(page.locator('[data-academy="practice"]')).to_have_attribute(
                "href", re.compile(r"^https://eletheory\.com/courses/intervals/direction(?:\?|$)"))
            assert not imports
