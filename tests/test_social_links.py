"""Cover tagged visits through Free Studio's real guide, practice and export paths."""
from pathlib import Path
from urllib.parse import urlsplit

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url

CREATE = "https://create.elemusiclabs.com"
TAGS = "utm_source=x&utm_medium=organic_social&utm_campaign=practice_my_part&utm_content=alto_challenge&utm_id=post-123"
SCORE = Path(__file__).parent / "fixtures" / "practice" / "shared.musicxml"


@pytest.fixture(scope="module", params=["chromium", "webkit"])
def browser(request):
    with pw.sync_playwright() as driver:
        engine = getattr(driver, request.param)
        if not Path(engine.executable_path).is_file():
            pytest.skip(f"{engine.name} not installed")
        with engine.launch() as instance:
            yield instance


@pytest.fixture
def page(browser, monkeypatch, live_server_url):
    monkeypatch.setenv("ELEMUSIC_CREATE_PUBLIC", "1")
    errors = []
    with browser.new_page() as tab:
        tab.on("pageerror", lambda exc: errors.append(str(exc)))
        tab.route("**/*", lambda route: route.continue_() if route.request.url.startswith(
            live_server_url + "/") else route.abort())
        yield tab
    assert not errors


@pytest.mark.parametrize("path,width", [("/", 375), ("/about", 1280), ("/online-midi-editor", 320)])
def test_discord_link_stays_accessible_and_untagged(page, live_server_url, path, width):
    page.set_viewport_size({"width": width, "height": 812})
    page.goto(live_server_url + path + "?" + TAGS)
    link = page.get_by_role("link", name="eleMusic Discord for adult musicians", exact=True)
    link.scroll_into_view_if_needed()
    link.focus()
    pw.expect(link).to_be_focused()
    pw.expect(link).to_have_attribute("href", "https://elemusic.io/discord")
    page.wait_for_function("document.querySelector('.ele-community use').getBBox().width > 0")
    box = link.bounding_box()
    assert box and box["height"] >= 44 and 0 <= box["x"] <= width - box["width"]


def test_choir_guide_to_practice_and_create(page, live_server_url):
    visit = TAGS.replace("source=x", "source=twitter") + "&email=ignore&code=secret"
    page.goto(live_server_url + "/choir-practice-tracks?" + visit)
    assert page.locator(".footer-create").get_attribute("href") == CREATE + "/login?" + TAGS
    page.locator(".wf-cta-row a").click()
    pw.expect(page.locator("#ms-practice-panel")).to_be_visible()
    assert page.url == live_server_url + "/?practice=1"
    assert page.locator("#ms-practice-create").get_attribute("href") == CREATE + "/daw?" + TAGS + "#guide-file"
    assert page.locator("#ms-banner-revise").get_attribute("href") == CREATE + "/daw?" + TAGS + "#guide-file"
    assert page.locator(f'a[href="{CREATE}/?release=album&{TAGS}"]').count()
    assert page.locator(f'a[href="https://elemusiclabs.com/create/?{TAGS}"]').count()
    assert page.locator('a[href="/privacy"]').count()
    for link in page.locator('a[href*="utm_id"]').evaluate_all("links => links.map(a => a.href)"):
        assert urlsplit(link).hostname in {"127.0.0.1", "create.elemusiclabs.com", "elemusiclabs.com"}
        assert "secret" not in link and "ignore" not in link
    page.reload()
    assert page.locator('a[href*="utm_id"]').count() == 0


def test_file_handoff_keeps_only_campaign_on_create_links(page, live_server_url):
    page.goto(live_server_url + "/choir-practice-tracks?" + TAGS)
    page.set_input_files("#wf-file-input", SCORE)
    pw.expect(page.locator("#ms-practice-review")).to_be_visible(timeout=12000)
    assert page.url == live_server_url + "/?practice=1"
    assert page.locator("#ms-practice-create").get_attribute("href") == CREATE + "/daw?" + TAGS + "#guide-file"
    assert page.locator('a[href*="handoffId"], a[href*="shared.musicxml"]').count() == 0


def test_dynamic_guide_links_only_target_approved_destinations(page, live_server_url):
    page.goto(live_server_url + "/online-midi-editor?" + TAGS)
    assert page.locator(f'a[href="{CREATE}/mcp-setup?{TAGS}"]').count()
    assert page.locator(f'a[href="{CREATE}/midi-stems?{TAGS}#public-domain"]').count()
    excluded = [CREATE + "/login?next=https://example.org", CREATE + "/auth/callback",
                CREATE + "/midi-stems?utm_source=other", CREATE + ".example.org/daw",
                "https://user@create.elemusiclabs.com/login", "http://create.elemusiclabs.com/daw",
                "https://create.elemusiclabs.com:8080/daw", "/s/secret"]
    result = page.evaluate("""urls => urls.map(href => {
      const link = document.createElement("a");
      link.href = href;
      document.body.append(link);
      link.focus();
      return link.getAttribute("href");
    })""", [CREATE + "/midi-stems"] + excluded)
    assert result == [CREATE + "/midi-stems?" + TAGS] + excluded


def test_bad_tags_and_opt_out_keep_ordinary_referrals(page, live_server_url):
    url = live_server_url + "/online-midi-editor?"
    page.goto(url)
    original = page.locator(".footer-create").get_attribute("href")
    assert "utm_source=elemusic.studio" in original
    for query in (TAGS + "&utm_source=reddit", TAGS + "&utm_campaign=dup", TAGS.replace("source=x", "source=unknown"),
                  TAGS.replace("organic_social", "email"), TAGS.replace("post-123", "x%40example.com"),
                  TAGS.replace("post-123", "a" * 65), "utm_campaign=test"):
        page.goto(url + query)
        assert page.locator(".footer-create").get_attribute("href") == original
    page.add_init_script('Object.defineProperty(navigator, "doNotTrack", {value: "1"})')
    page.goto(url + TAGS)
    assert page.locator(".footer-create").get_attribute("href") == original


def test_global_privacy_control_and_public_create_opt_in(page, live_server_url, monkeypatch):
    monkeypatch.delenv("ELEMUSIC_CREATE_PUBLIC", raising=False)
    page.add_init_script('Object.defineProperty(navigator, "globalPrivacyControl", {value: true})')
    page.goto(live_server_url + "/?practice=1&" + TAGS)
    pw.expect(page.locator("#ms-practice-panel")).to_be_visible()
    assert page.locator("#ms-practice-create").count() == 0
    assert page.locator('a[href*="utm_id"]').count() == 0


def test_academy_uses_only_fixed_placement_and_kids_always_gets_clean_url(page, live_server_url):
    page.goto(live_server_url + "/choir-practice-tracks?" + TAGS + "&file=private")
    lesson = page.locator('[data-academy="guide"]')
    guest = "https://eletheory.com/courses/intervals/direction"
    assert lesson.get_attribute("href") == guest + (
        "?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_lessons&utm_content=guide"
    )
    assert page.locator('a[href^="https://elekids.org"]').evaluate_all(
        "links => links.map(a => a.href)") == ["https://elekids.org/practice"] * 3
    page.add_init_script('Object.defineProperty(navigator, "globalPrivacyControl", {value: true})')
    page.reload()
    assert lesson.get_attribute("href") == guest
