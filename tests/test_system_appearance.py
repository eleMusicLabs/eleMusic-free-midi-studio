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
