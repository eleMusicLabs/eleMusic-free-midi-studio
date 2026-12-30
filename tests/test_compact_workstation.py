"""Free Studio navigation, live piano anchors and rehearsal controls across resizes."""
from pathlib import Path

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url


def _reachable(page, selectors):
    page.wait_for_function("""selectors => document.documentElement.scrollWidth <= innerWidth &&
        selectors.every(selector => {
          const n = document.querySelector(selector);
          const r = n.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.top >= -1 && r.left >= -1 &&
            r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 &&
            n.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
        })""", arg=selectors, timeout=5000)


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_small_studio_controls_and_piano_stay_accessible(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce",
                                    viewport={"width": 320, "height": 474})
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(live_server_url + "/")
            page.evaluate("document.fonts.ready")
            menu = page.locator("#studio-menu-button")
            menu.press("Enter")
            pw.expect(page.locator(".header-nav a:visible")).to_have_count(10)
            page.locator(".header-nav a").first.press("Escape")
            pw.expect(menu).to_be_focused()
            pw.expect(page.locator(".header-nav")).to_be_hidden()
            menu.tap()
            page.locator('.header-nav a[href="/practice-my-part"]').tap()
            page.wait_for_url("**/practice-my-part")
            menu.tap()
            page.locator('.header-nav a[href="/"]').tap()
            page.wait_for_url(live_server_url + "/")
            tools = page.locator("#ms-tools-button")
            tools.press("Space")
            pw.expect(page.locator("#ms-tools button:visible")).to_have_count(6)
            page.locator("#ms-retro-ringtone-open-top").tap()
            pw.expect(page.locator("#retro-ringtone-modal")).to_be_visible()
            page.locator("#rt-modal-close").tap()
            tools.tap()

            for width, height in [(320, 474), (382, 580), (390, 844), (568, 320), (842, 281),
                                   (669, 819), (720, 720), (768, 1024), (1024, 768)]:
                page.set_viewport_size({"width": width, "height": height})
                page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
                _reachable(page, ["#studio-menu-button", "#ms-play-a-song", "#ms-practice-open",
                                  "#ms-import-open-top", "#ms-tools-button"])
                page.locator("#ms-play-a-song").tap()
                _reachable(page, ["#web-midi-keys"])
                page.locator("#web-midi-keys .pop-key.white").first.tap()
            for width, height in [(1100, 701), (1366, 768)]:
                page.set_viewport_size({"width": width, "height": height})
                page.locator("#ms-play-a-song").tap()
                _reachable(page, [".ms-deck-tabs", "#web-midi-keys"])
                page.locator("#ms-practice-open").tap()
                _reachable(page, ["#ms-practice-import", "#ms-practice-demo", "#ms-practice-close"])
                page.locator("#ms-practice-close").tap()
            pw.expect(menu).to_be_hidden()
            pw.expect(page.locator(".header-nav a:visible")).to_have_count(10)
            pw.expect(page.locator("#ms-tools button:visible")).to_have_count(6)
            page.set_viewport_size({"width": 320, "height": 474})
            page.goto(live_server_url + "/?practice=1")
            _reachable(page, ["#ms-practice-heading", "#ms-practice-import",
                              "#ms-practice-demo", "#ms-practice-close"])
            page.locator("#ms-practice-demo").tap()
            page.locator("#ms-practice-confirm").tap()
            page.locator("#ms-practice-part").select_option(label="Alto")
            pw.expect(page.locator("#ms-practice-part option:checked")).to_have_text("Alto")
            page.goto(live_server_url + "/?learn=1")
            _reachable(page, ["#ms-learn-prompt", "#web-midi-keys"])
            assert not errors


def test_dual_screen_studio_does_not_put_keys_or_buttons_on_the_hinge(live_server_url):
    with pw.sync_playwright() as driver, driver.chromium.launch() as browser:
        page = browser.new_page(viewport={"width": 1114, "height": 720}, is_mobile=True, has_touch=True)
        page.goto(live_server_url + "/")
        cdp = page.context.new_cdp_session(page)
        cdp.send("Emulation.setDeviceMetricsOverride", {
            "width": 1114, "height": 720, "deviceScaleFactor": 1, "mobile": True,
            "displayFeature": {"orientation": "vertical", "offset": 520, "maskLength": 34},
        })
        page.wait_for_function("matchMedia('(horizontal-viewport-segments: 2)').matches")
        page.locator("#ms-practice-open").tap()
        page.locator("#ms-practice-play").wait_for()
        for selector in ("#ms-title", "#web-midi-play", "#ms-practice-part", "#ms-practice-play"):
            box = page.locator(selector).bounding_box()
            assert box and box["x"] + box["width"] <= 520
        for selector in ("#ms-play-a-song", "#ms-practice-import", "#ms-practice-paper", "#web-midi-keys"):
            box = page.locator(selector).bounding_box()
            assert box and box["x"] >= 554 and box["x"] + box["width"] <= 1114


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_direct_piano_entry_after_score_load(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            for width, height in [(320, 650), (375, 690), (1280, 800)]:
                page = browser.new_page(is_mobile=True, has_touch=True, viewport={"width": width, "height": height})
                page.goto(live_server_url + "/#ms-keys-deck")
                page.wait_for_function("() => parseInt(document.querySelector('#web-midi-notes').textContent.match(/\\d+/)?.[0]) > 0")
                page.evaluate("document.fonts.ready")
                assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
                _reachable(page, ["#web-midi-keys"])
                page.locator("#web-midi-keys .pop-key.white").first.tap()
                page.close()
