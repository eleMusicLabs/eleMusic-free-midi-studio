"""Free Studio navigation, live piano anchors and rehearsal controls across resizes."""
import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url


def _check_dialog(page, selector):
    panel = page.locator(selector)
    pw.expect(panel).to_be_visible()
    assert panel.evaluate("""dialog => {
        const css = getComputedStyle(dialog);
        return css.colorScheme === "light" && css.fontFamily.includes("Nunito") &&
            parseFloat(css.borderTopLeftRadius) >= 24 &&
            dialog.scrollWidth <= dialog.clientWidth + 1 &&
            [...dialog.querySelectorAll("button, input[type=number], input[type=text], .rt-file-label")]
                .filter(el => el.getClientRects().length)
                .every(el => el.getBoundingClientRect().height >= 44);
    }""")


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
            _check_dialog(page, "#retro-ringtone-modal")
            if engine == "chromium":
                page.locator("#rt-use-current-score").focus()
                page.keyboard.press("Tab")
            else:
                # WebKit's default mobile Tab order skips native file pickers.
                page.locator("#rt-local-file-input").focus()
            pw.expect(page.locator("#rt-local-file-input")).to_be_focused()
            pw.expect(page.locator(".rt-file-label")).to_have_css("outline-style", "solid")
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
            _check_dialog(page, "#ms-practice-review")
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


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_academy_entry_leaves_drafts_and_local_handoffs_on_their_original_site(engine):
    from fastapi.testclient import TestClient
    from app.main import app

    origin = "https://elemusic.studio"
    academy = "https://eletheory.com/studio"
    with TestClient(app, base_url=origin) as client, pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page()
            def serve(route):
                if route.request.url.startswith(academy):
                    return route.fulfill(body="academy", content_type="text/plain")
                if route.request.url == origin + "/seed":
                    return route.fulfill(body="seed", content_type="text/html")
                if route.request.resource_type in ("document", "stylesheet") or "academy-entry.js" in route.request.url:
                    response = client.get(route.request.url)
                    return route.fulfill(body=response.content, content_type=response.headers["content-type"],
                                         headers={"Content-Security-Policy": response.headers["content-security-policy"]})
                route.fulfill(body="", status=204)
            page.route("**/*", serve)
            page.goto(origin + "/?utm_source=example#ms-keys-deck", wait_until="commit")
            page.wait_for_url(academy + "#ms-keys-deck")
            page.goto(origin + "/seed")
            page.evaluate("""() => new Promise((resolve,reject) => {
              const req = indexedDB.open('elemusic-free-midi-studio-v1',1);
              req.onupgradeneeded = () => req.result.createObjectStore('drafts');
              req.onsuccess = () => {
                const tx = req.result.transaction('drafts','readwrite');
                tx.objectStore('drafts').put({snapshot:{title:'My draft'}},'active');
                tx.oncomplete = () => { req.result.close(); resolve(); };
                tx.onerror = reject;
              };
            })""")
            page.goto(origin + "/", wait_until="networkidle")
            assert page.url == origin + "/"
            assert page.locator('a[href="' + academy + '"]').count() > 0
            assert page.locator("#ms-play-a-song").is_visible()

            # Hold the draft decision through page load and simulate the error
            # that follows aborting a new database on a first visit.
            visits = []
            page.on("request", lambda request: visits.append(request.url) if request.url.startswith(academy) else None)
            page.add_init_script("""(() => {
              indexedDB.open = () => window.check = {transaction: {abort() {}}};
            })()""")
            page.goto(origin + "/?practice=1", wait_until="load")
            button = page.locator("#ms-play-a-song")
            assert button.evaluate("el => el.offsetWidth > 0")
            assert not button.is_visible()
            with page.expect_request(academy + "?practice=1"):
                # Read in the same task as the expected abort. Playwright normally
                # waits for a pending navigation before evaluating a new locator.
                assert page.evaluate("""() => {
                  check.onupgradeneeded();
                  check.onerror?.();
                  return ["#ms-play-a-song", ".site-header"].every(selector =>
                    getComputedStyle(document.querySelector(selector)).visibility === "hidden");
                }""")
            page.wait_for_url(academy + "?practice=1")

            for cancel in ("check.onblocked()", "check.onerror()", "window.dispatchEvent(new Event('wheel'))"):
                page.goto(origin + "/")
                assert not button.is_visible()
                page.evaluate(cancel)
                assert button.is_visible()
                page.evaluate("check.onupgradeneeded()")
                assert button.is_visible()
                assert visits == [academy + "?practice=1"]
            # An unresponsive storage request must release the editor, even if a
            # "no draft" callback subsequently arrives.
            page.goto(origin + "/")
            assert not button.is_visible()
            pw.expect(button).to_be_visible(timeout=5000)
            page.evaluate("check.onupgradeneeded()")
            assert button.is_visible()
            assert visits == [academy + "?practice=1"]
            for path in ("/?studio=local", "/?launch=handoff", "/#local"):
                page.goto(origin + path)
                assert button.is_visible()
                assert not page.evaluate("Boolean(window.check)")


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_piano_keys_stay_aligned_when_badges_are_wider_than_the_keys(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce")
            page.goto(live_server_url + "/#ms-keys-deck")
            page.wait_for_selector("#web-midi-keys .pop-key")
            page.evaluate("document.fonts.ready")
            for width in (280, 320, 375, 390, 840, 1280):
                page.set_viewport_size({"width": width, "height": 680})
                for mode in ("oct1", "wide", "wide61", "stacked"):
                    page.locator(f'.web-layout-btn[data-layout="{mode}"]').click()
                    page.locator("#ms-keys-deck").evaluate("el => el.scrollIntoView({block:'start',behavior:'instant'})")
                    keys = page.locator("#web-midi-keys .pop-key")
                    assert keys.count() >= 13
                    missed = keys.evaluate_all("""items => items.filter(el => {
                        const r = el.getBoundingClientRect();
                        return !el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
                    }).map(el => el.dataset.midi)""")
                    assert not missed, (width, mode, missed)


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_create_invitation_only_for_suitable_midi_exports(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(viewport={"width": 320, "height": 568}, reduced_motion="reduce")
            requests = []
            page.on("request", lambda req: requests.append(req.url) if req.method == "POST" or "create.elemusiclabs" in req.url else None)
            page.goto(live_server_url, wait_until="networkidle")
            invite = page.locator("#ms-create-track")
            def export(selector="#ms-export-mid-top"):
                tools = page.locator("#ms-tools-button")
                if tools.is_visible() and tools.get_attribute("aria-expanded") == "false":
                    tools.click()
                with page.expect_download() as download:
                    page.locator(selector).click()
                assert download.value.path().read_bytes()[:4] == b"MThd"
                return download.value.suggested_filename
            # A Songbook lesson never suggests claiming ownership in Create.
            export()
            pw.expect(invite).to_be_hidden()
            def fixture(ticks):
                page.evaluate("""ticks => {
                  const s = window.eleMusicGetCurrentMidiSession();
                  s.title = "QA file only"; s.bpm = 120; s.bars = 8; s.custom_parts = [];
                  for (const [k,t] of Object.entries(s.tracks)) {
                    t.notes = k === "lead" ? [0, ticks].map(q => ({
                        midi: 60, onset_q: q, dur_q: 1, velocity: 90
                    })) : [];
                  }
                  window.eleMusicLoadMidiSession(s);
                }""", ticks)
            fixture(1)
            export()
            pw.expect(invite).to_be_hidden()
            pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("8 seconds")
            _reachable(page, ["#ms-status-banner-text"])
            fixture(16)
            for selector in ("#ms-export-midi-top", "#ms-export-mid-btn"):
                name = export(selector)
                pw.expect(invite).to_be_visible()
                pw.expect(invite).to_contain_text("6 free credits")
                pw.expect(invite).to_contain_text("18+")
                pw.expect(page.locator("#ms-export-lessons")).to_be_visible()
                pw.expect(page.locator("#ms-status-banner-text")).to_contain_text(name)
                link = page.locator("#ms-create-import")
                pw.expect(link).to_have_attribute("href", "https://create.elemusiclabs.com/local-import?studio=midi")
                pw.expect(link).to_have_attribute("rel", "noopener noreferrer")
                _reachable(page, ["#ms-create-import"])
                page.locator("#ms-status-banner-close").click()
                pw.expect(invite).to_be_hidden()
            export("#ms-revise-song")
            pw.expect(invite).to_be_hidden()
            pw.expect(page.locator("#ms-banner-revise")).to_be_visible()
            assert not requests


def _academy_routes(page):
    """Exercise the actual generated document on the same origin as its source tab."""
    from tools.export_space import academy_page, render_page
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as client:
        editor = render_page(academy_page(), academy=True)
        default = client.get("/api/templates/ode-to-joy").json()
    page.route(re.compile(r"/studio(?:\?.*)?$"), lambda r: r.fulfill(content_type="text/html", body=editor))
    page.route("**/static/templates/ode-to-joy.json", lambda r: r.fulfill(json=default))


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_academy_scores_and_direct_part_picker(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce")
            _academy_routes(page)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            for width, height in ((280, 480), (320, 474), (568, 320), (1280, 800)):
                page.set_viewport_size({"width": width, "height": height})
                page.goto(live_server_url + "/studio")
                page.evaluate("document.fonts.ready")
                nav = ".header-nav" if width >= 1100 else ".lesson-shortcuts"
                _reachable(page, [nav + " .nav-scores", "#ms-practice-open"])
                pw.expect(page.locator(nav + " .nav-scores")).to_have_attribute(
                    "href", "https://eletheory.com/studio/rehearsal")
                page.goto(live_server_url + "/studio?practice=1")
                page.wait_for_function("() => parseInt(document.querySelector('#web-midi-notes').textContent.match(/\\d+/)?.[0]) > 0")
                page.evaluate("document.fonts.ready")
                _reachable(page, ["#ms-practice-heading", "#ms-practice-import",
                                  "#ms-practice-demo", "#ms-practice-close"])
                pw.expect(page.locator(".practice .score-links a")).to_have_count(3)
            page.locator("#ms-practice-demo").tap()
            page.locator("#ms-practice-confirm").tap()
            page.locator("#ms-practice-part").select_option(label="Alto")
            pw.expect(page.locator("#ms-practice-part option:checked")).to_have_text("Alto")
            pw.expect(page.locator("#ms-practice-part")).to_be_visible()
            assert not errors


def test_academy_piano_accepts_only_valid_local_recordings(live_server_url):
    with pw.sync_playwright() as driver, driver.chromium.launch() as browser:
        context = browser.new_context()
        page = context.new_page()
        _academy_routes(page)
        transfers = []
        page.on("request", lambda r: transfers.append(r.url) if r.method != "GET" else None)
        page.goto(live_server_url + "/")
        source = context.new_page()
        source.goto(live_server_url + "/")

        def send(payload, kind="academy"):
            page.goto("about:blank")
            channel = source.evaluate("""([data, kind]) => {
              const id = crypto.randomUUID();
              const pipe = new BroadcastChannel((kind === 'academy' ? 'academy-piano-' : 'academy-transcription-') + id);
              pipe.onmessage = e => {
                if (e.data === 'ready') { pipe.postMessage(data); pipe.close(); }
              };
              return id;
            }""", [payload, kind])
            page.goto(live_server_url + "/studio#" + kind + "-" + channel)
            pw.expect(page).to_have_url(live_server_url + "/studio")

        status = page.locator("#ms-status-banner-text")
        title = page.locator("#ms-title")
        key = [60, 0, 1, 96]
        for kind, bpm, notes in [
            ("academy", 320, [key]), ("academy", 80, [key] * 257),
            ("academy", 80, [[60, 60, 0.2, 96]]),
            ("transcription", 100, [key] * 12001), ("transcription", 100.5, [key]),
            ("transcription", 80, [[60, 599, 1.1, 96]]),
            ("transcription", 80, [[60, 2, 1, 96], key]),
            ("transcription", 80, [[109, 0, 1, 96]]), ("transcription", 80, [[60, 0, 1, 128]]),
        ]:
            send({"notes": notes, "bpm": bpm}, kind)
            pw.expect(status).to_contain_text("Could not copy")
            pw.expect(title).not_to_have_value("Practice recording")
            pw.expect(title).not_to_have_value("Transcribed notes")

        send({"notes": [[60, 0, 1.5, 96]], "bpm": 80})
        pw.expect(page.locator("#ms-title")).to_have_value("Practice recording")
        score = page.evaluate("window.eleMusicGetCurrentMidiSession()")
        assert score["bpm"] == 80
        note, = score["tracks"]["lead"]["notes"]
        assert (note["midi"], note["dur_q"], note["velocity"]) == (60, 2, 96)
        pw.expect(page.locator("#ms-draft-status")).to_contain_text("Saved locally")

        prompts = []
        page.once("dialog", lambda dialog: (prompts.append(dialog.message), dialog.dismiss()))
        send({"notes": [key] * 12000, "bpm": 200}, "transcription")
        pw.expect(status).to_contain_text("Draft kept")
        assert len(prompts) == 1 and "transcribed notes" in prompts[0]
        pw.expect(title).to_have_value("Practice recording")

        page.once("dialog", lambda dialog: dialog.accept())
        notes = [[60, i * 2, 1, 92] for i in range(256)] + [[108, 599.5, 0.5, 127]]
        send({"notes": notes, "bpm": 120}, "transcription")
        pw.expect(title).to_have_value("Transcribed notes")
        pw.expect(status).to_contain_text("Copied the transcribed notes")
        pw.expect(page.locator("#ms-roll-pane")).to_be_visible()
        score = page.evaluate("window.eleMusicGetCurrentMidiSession()")
        part = score["tracks"]["lead"]["notes"]
        assert score["bpm"] == 120 and score["bars"] == 300 and len(part) == 257
        end = part[-1]
        assert (end["midi"], end["onset_q"], end["dur_q"], end["velocity"]) == (108, 1199, 1, 127)
        pw.expect(page.locator("#ms-draft-status")).to_contain_text("Saved locally")
        page.reload()
        pw.expect(title).to_have_value("Transcribed notes")
        assert not transfers


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_example_titles_and_tempos_fit_closed_picker(live_server_url, engine):
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion="reduce")
            page.goto(live_server_url + "/?studio=local")
            page.evaluate("document.fonts.ready")
            picker = page.locator("#ms-template-select")
            assert picker.locator("option").count() > 0
            for width in (280, 300, 320, 360, 382, 612, 640, 669, 842):
                page.set_viewport_size({"width": width, "height": 540})
                picker.scroll_into_view_if_needed()
                # A native select reports only its box, even when selected text is cut off.
                clipped = picker.evaluate("""el => {
                    const css = getComputedStyle(el);
                    const sample = document.createElement('span');
                    const usable = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
                    Object.assign(sample.style, {
                        position: 'fixed', visibility: 'hidden', width: usable + 'px',
                        font: css.font, lineHeight: css.lineHeight, letterSpacing: css.letterSpacing,
                        whiteSpace: css.whiteSpace, textWrap: css.textWrap
                    });
                    document.body.append(sample);
                    const bad = [...el.options].filter(option => {
                        sample.textContent = option.text;
                        return sample.scrollWidth > sample.clientWidth || sample.offsetHeight > el.clientHeight;
                    }).map(option => option.value);
                    sample.remove();
                    return bad;
                }""")
                assert not clipped, (width, clipped)
                _reachable(page, ["#ms-template-select"])


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
@pytest.mark.parametrize("host", ["academy", "space"])
def test_static_playback_and_file_controls(live_server_url, engine, host, tmp_path):
    """Use the exported editor, including its default song and touch controls."""
    with pw.sync_playwright() as driver:
        browser_type = getattr(driver, engine)
        if not Path(browser_type.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser_type.launch() as browser:
            page = browser.new_page(viewport={"width": 390, "height": 844},
                                    has_touch=True, is_mobile=True, reduced_motion="reduce")
            if host == "academy":
                _academy_routes(page)
                page.goto(live_server_url + "/studio")
            else:
                from tools.export_space import export

                export(tmp_path)

                def serve_space(route):
                    path = urlsplit(route.request.url).path.lstrip("/") or "index.html"
                    file = (tmp_path / path).resolve()
                    if file.is_relative_to(tmp_path.resolve()) and file.is_file():
                        route.fulfill(path=file)
                    else:
                        route.fulfill(status=404)

                page.route("https://studio.hf.space/**", serve_space)
                page.goto("https://studio.hf.space/")
                _reachable(page, [".studio-hero h1 a", ".lesson-shortcuts .nav-scores"])
                pw.expect(page.locator(".studio-hero h1 a")).to_have_attribute(
                    "href", "https://eletheory.com/studio")
            pw.expect(page.locator("#web-midi-notes")).to_contain_text(re.compile(r"Notes: [1-9]"))
            page.evaluate("document.fonts.ready")
            _reachable(page, ["#web-midi-play", "#web-midi-rec", "#web-midi-stop", "#web-midi-canvas"])
            page.locator("#web-midi-play").tap()
            pw.expect(page.locator("#web-midi-timer")).not_to_have_text("0:00.0")
            page.locator("#web-midi-stop").tap()
            page.locator('[aria-controls="studio-timing"]').tap()
            pw.expect(page.locator("#ms-q-strength")).to_have_value("100")
            pw.expect(page.locator("#ms-swing")).to_have_value("50")
            page.locator("#web-midi-bpm").fill("92")
            page.locator('[aria-controls="studio-edit"]').tap()
            pw.expect(page.locator("#studio-timing")).to_be_hidden()
            page.locator('[data-ms-view="sheet"]').tap()
            pw.expect(page.locator("#ms-sheet-toolbar")).to_be_visible()
            page.locator("#ms-play-a-song").tap()
            _reachable(page, ["#web-midi-rec", "#web-midi-keys"])
            page.locator("#ms-import-open-top").tap()
            pw.expect(page.locator("#ms-import-privacy")).to_be_visible()
            with page.expect_file_chooser() as chooser:
                page.locator("#ms-import-open-btn").tap()
            chooser.value.set_files([])
            page.locator("#ms-tools-button").tap()
            pw.expect(page.locator("#studio-import")).to_be_hidden()
            pw.expect(page.locator("#ms-share-privacy")).to_be_visible()
            with page.expect_download() as result:
                page.locator("#ms-export-midi-top").tap()
            assert "92bpm" in result.value.suggested_filename
            assert result.value.path().read_bytes().startswith(b"MThd")
