"""Device appearance must be a display change only, even halfway through an edit."""
from pathlib import Path

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_edit_score import decode, download, project, session
from test_playwright_e2e import live_server_url as live_server_url


def switch(page, mode):
    page.emulate_media(color_scheme=mode)
    page.wait_for_function("""mode => {
        const color = getComputedStyle(document.documentElement).colorScheme;
        const tags = [...document.querySelectorAll('meta[name=theme-color]')];
        return color === mode && tags.filter(t => matchMedia(t.media).matches).length === 1;
    }""", arg=mode)


def canvas_ink(page, light):
    page.wait_for_function("""light => ['web-midi-canvas', 'ms-wheels-canvas'].every(id => {
        const ctx = document.getElementById(id).getContext('2d');
        const [r, g, b, a] = ctx.getImageData(2, 2, 1, 1).data;
        return a === 255 && (light ? Math.min(r,g,b) > 180 : Math.max(r,g,b) < 60);
    })""", arg=light)
    # Keep the handle in the scrub strip and the line out of all three text rows.
    assert page.evaluate("""light => {
        const canvas = document.getElementById('web-midi-canvas');
        const ctx = canvas.getContext('2d');
        const ink = light ? [195, 70, 37] : [245, 208, 97];
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let handle = false, line = false;
        for (let i = 0; i < data.length; i += 4) {
            if (data[i] !== ink[0] || data[i+1] !== ink[1] || data[i+2] !== ink[2]) continue;
            const y = Math.floor(i / (4 * canvas.width));
            if (y < 4) handle = true;
            else if (y >= 52) line = true;
            else return false;
        }
        return handle && line;
    }""", light)


def drag_scrub_handle(page):
    canvas = page.locator("#web-midi-canvas")
    canvas.evaluate("c => c.scrollIntoView({block: 'center', behavior: 'instant'})")
    position = page.locator("#ms-pos-readout")
    before = position.text_content()
    point = canvas.evaluate("""c => {
        const row = c.getContext('2d').getImageData(0, 1, c.width, 1).data;
        const xs = [];
        for (let i = 0; i < row.length; i += 4)
            if (row[i] === 245 && row[i+1] === 208 && row[i+2] === 97) xs.push(i/4);
        if (!xs.length) throw Error('no visible scrub handle');
        const r = c.getBoundingClientRect();
        if (xs[0] < 52) throw Error('the handle overlaps the rewind button');
        const x = xs[Math.floor(xs.length / 2)] + 0.5;
        return {x:r.left + x*r.width/c.width,
                y:r.top + 2*r.height/c.height, end:r.left + r.width * 0.6};
    }""")
    page.mouse.move(point["x"], point["y"])
    page.mouse.down()
    page.mouse.move(point["end"], point["y"] + 60, steps=6)
    page.mouse.up()
    pw.expect(position).not_to_have_text(before)


@pytest.mark.parametrize("engine,width", [("chromium", 1366), ("webkit", 390)])
def test_switch_during_edit_and_keep_chosen_paper(live_server_url, engine, width):
    with pw.sync_playwright() as driver:
        browser = getattr(driver, engine)
        if not Path(browser.executable_path).is_file():
            pytest.skip(f"{engine} not installed")
        with browser.launch() as instance:
            page = instance.new_page(viewport={"width": width, "height": 844},
                                     color_scheme="dark", is_mobile=width < 600, has_touch=width < 600)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.set_default_timeout(8000)
            page.goto(live_server_url + "/?studio=local")
            page.wait_for_function("() => /[1-9]/.test(document.querySelector('#web-midi-notes').textContent)")
            page.evaluate("p => window.eleMusicLoadMidiSession(p)", project())
            page.click("[data-ms-view=roll]")
            canvas_ink(page, False)
            original = download(page)
            page.click('[data-roll-tool="draw"]')
            drag_scrub_handle(page)
            assert download(page) == original
            prompt = page.locator("#ms-word-edit")
            prompt.fill("Transpose to A and set tempo to 96 BPM")
            prompt.press("Enter")
            assert prompt.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
            prompt.focus()
            switch(page, "light")
            canvas_ink(page, True)
            pw.expect(prompt).to_be_focused()
            pw.expect(page.locator("#ms-edit-preview")).to_contain_text("G major to A major")
            page.click("#ms-apply-edit")
            edited = download(page)
            assert session(page)["bpm"] == 96
            assert decode(edited)[0] == [(c, n if c == 9 else n + 2, t) for c, n, t in decode(original)[0]]
            page.click("[data-ms-view=sheet]")
            paper = page.locator("#ms-sheet-paper-btn")
            pw.expect(paper).to_have_text("Paper: Ivory")
            switch(page, "dark")
            pw.expect(paper).to_have_text("Paper: Dark")
            paper.click()
            switch(page, "light")
            switch(page, "dark")
            pw.expect(paper).to_have_text("Paper: Ivory")
            assert not page.locator("#ms-sheet-scroll").evaluate("el => el.classList.contains('dark-paper')")
            assert download(page) == edited
            page.click("#ms-undo-edit")
            assert download(page) == original
            page.click("[data-ms-deck=perc]")
            for mode in ("light", "dark"):
                switch(page, mode)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.click("#ms-new-blank-btn")
            switch(page, "light")
            play = page.locator("#web-midi-play")
            pw.expect(play).to_be_disabled()
            assert play.evaluate("""el => getComputedStyle(el).backgroundColor ===
                getComputedStyle(document.querySelector('#web-midi-stop')).backgroundColor""")
            assert not errors


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_scan_timing_and_unedited_excerpt(live_server_url, engine):
    with pw.sync_playwright() as driver, getattr(driver, engine).launch() as browser:
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.goto(live_server_url + "/?studio=local")
        page.wait_for_function("() => /[1-9]/.test(document.querySelector('#web-midi-notes').textContent)")
        # A custom range belongs to this score, not to its replacement.
        page.fill("#ms-range-to", "8")
        pw.expect(page.locator("#ms-range-to")).to_have_value("8")
        page.set_input_files("#ms-import-file", Path(__file__).parent / "fixtures/local_pdf/piano-scan.pdf")
        pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Verify every part", timeout=30000)
        pw.expect(page.locator("#ms-q-strength")).to_have_value("100")
        pw.expect(page.locator("#ms-swing")).to_have_value("50")
        pw.expect(page.locator("#ms-range-to")).to_have_value("2")
        main = download(page)
        notes, quarters = decode(download(page, "#ms-range-export"))
        assert len(notes) == 8 and quarters == 6
        assert decode(main)[0] == notes
        assert download(page) == main
        page.select_option("#ms-q-strength", "65")
        page.select_option("#ms-swing", "58")
        page.fill("#ms-range-to", "1")
        switch(page, "dark")
        page.fill("#web-midi-bpm", "96")
        page.locator("#web-midi-bpm").blur()
        pw.expect(page.locator("#ms-range-to")).to_have_value("1")
        assert decode(download(page, "#ms-range-export"))[1] == 3
        page.click("#web-midi-undo")
        switch(page, "light")
        pw.expect(page.locator("#ms-range-to")).to_have_value("1")
        pw.expect(page.locator("#ms-q-strength")).to_have_value("65")
        pw.expect(page.locator("#ms-swing")).to_have_value("58")

        # Crossing into a different score keeps separate choices for both.
        page.evaluate("p => window.eleMusicLoadMidiSession(p)", project())
        page.fill("#ms-range-from", "3")
        page.fill("#ms-range-to", "5")
        page.click("#web-midi-undo")
        pw.expect(page.locator("#ms-range-from")).to_have_value("1")
        pw.expect(page.locator("#ms-range-to")).to_have_value("1")
        assert decode(download(page, "#ms-range-export"))[1] == 3
        page.click("#ms-redo-btn")
        pw.expect(page.locator("#ms-range-from")).to_have_value("3")
        pw.expect(page.locator("#ms-range-to")).to_have_value("5")


def test_learn_chord_cues_fit_after_following_a_new_system(live_server_url):
    with pw.sync_playwright() as driver, driver.chromium.launch() as browser:
        page = browser.new_page(viewport={"width": 960, "height": 720})
        page.goto(live_server_url + "/?studio=local", wait_until="networkidle")
        score = project(bars=12)
        score["custom_parts"] = []
        score["tracks"] = {"lead": {"notes": [
            {"midi": pitch, "onset_q": start, "dur_q": 1, "velocity": 96}
            for start, pitch in [(0, 72), (44, 72), (44, 76), (44, 79)]
        ]}}
        page.evaluate("p => window.eleMusicLoadMidiSession(p)", score)
        page.click("[data-ms-view=sheet]")
        page.click("#ms-learn-toggle-btn")
        page.click("#ms-learn-skip-btn")
        pw.expect(page.locator("#ms-learn-progress")).to_contain_text("Step 2 / 2")
        # Inspect the painted red badges on the new system at their actual scroll offset.
        page.wait_for_function("""() => {
            const box = document.querySelector('#ms-sheet-scroll');
            const c = document.querySelector('#ms-sheet-canvas');
            if (!box.scrollTop) return false;
            const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            const rows = new Set();
            for (let i = 0; i < px.length; i += 4) {
                if (px[i] === 190 && px[i+1] === 18 && px[i+2] === 60)
                    rows.add(Math.floor(i / (4*c.width)));
            }
            if (rows.size < 33) return false;
            const rect = c.getBoundingClientRect();
            const clip = box.getBoundingClientRect();
            return rect.top + Math.min(...rows) * rect.height/c.height >= clip.top &&
                   rect.top + Math.max(...rows) * rect.height/c.height <= clip.bottom;
        }""", timeout=5000, polling=250)


@pytest.mark.parametrize("engine", ["webkit", "chromium"])
def test_space_selects_a_focused_view_tab_and_still_controls_transport(live_server_url, engine):
    with pw.sync_playwright() as driver, getattr(driver, engine).launch() as browser:
        page = browser.new_page(viewport={"width": 375, "height": 667}, is_mobile=True,
                                has_touch=True, reduced_motion="reduce")
        page.goto(live_server_url + "/?studio=local", wait_until="networkidle")
        page.set_default_timeout(2400)
        stop = page.locator("#web-midi-stop")
        notes = session(page)["tracks"]
        for target, key in [("sheet", "Enter"), ("roll", "Space"), ("split", "Space")]:
            tab = page.locator(f".ms-view-btn[data-ms-view={target}]")
            tab.focus()
            page.keyboard.press(key)
            assert (tab.get_attribute("aria-selected"), stop.is_disabled()) == ("true", True), target
            assert page.locator("#web-midi-canvas").is_visible() == (target != "sheet")
            assert page.locator("#ms-sheet-canvas").is_visible() == (target != "roll")
        page.focus("#ms-metro-btn")
        page.keyboard.press("Space")
        pw.expect(stop).to_be_enabled(timeout=2000)
        page.keyboard.press("Space")
        pw.expect(stop).to_be_disabled(timeout=2000)
        assert session(page)["tracks"] == notes
