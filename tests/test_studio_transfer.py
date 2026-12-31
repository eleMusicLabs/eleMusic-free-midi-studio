"""A real guest starts at Import. All file reads stay in disposable browser contexts."""
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright
from test_playwright_e2e import live_server_url as live_server_url
from tools.export_space import academy_page


@pytest.mark.parametrize("browser,width", [("chromium",1280), ("webkit",375)])
def test_audio_import_handoff_without_upload(live_server_url, browser, width):
    with sync_playwright() as driver, getattr(driver, browser).launch() as b:
        ctx=b.new_context(viewport={"width":width,"height":812}, has_touch=width<600)
        page=ctx.new_page()
        page.route(live_server_url+"/studio",lambda r:r.fulfill(content_type="text/html",body=academy_page().replace("https://eletheory.com/studio/transcribe",live_server_url+"/studio/transcribe")))
        ctx.route("**/studio/transcribe*",lambda r:r.fulfill(content_type="text/html",body="""<script>
          const ch = new BroadcastChannel("studio-audio-" + location.hash.split("=")[1]);
          ch.onmessage = e => { document.title = e.data.file.size + " bytes"; ch.postMessage({type:"received"}); };
          ch.postMessage({type:"ready"});
        </script>"""))
        writes=[]
        ctx.on("request",lambda r:writes.append(r.method) if r.method!="GET" else None)
        page.goto(live_server_url+"/studio")
        page.locator("#ms-import-open-top").click()
        menu=page.locator("#studio-import")
        for word in ["MP3","recording","PDF","photo","MIDI"]:
            assert word in menu.inner_text()
        picker=page.locator("#ms-import-file")
        assert ".mp3" in picker.get_attribute("accept")
        with ctx.expect_page(timeout=5000) as child:
            picker.set_input_files({"name":"private-test.mp3","mimeType":"audio/mpeg","buffer":b"ID3"+bytes(10)})
        expect(child.value).to_have_title("13 bytes")
        assert "private-test" not in child.value.url
        assert not writes
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")


@pytest.mark.parametrize("browser,width", [("chromium",1280), ("webkit",320)])
def test_choir_challenge_and_return_to_normal_mix(live_server_url,browser,width):
    with sync_playwright() as driver, getattr(driver,browser).launch() as b:
        page=b.new_page(viewport={"width":width,"height":568},has_touch=width<500,is_mobile=width<500)
        page.goto(live_server_url+"/?practice=1")
        pr=lambda part:page.locator("#ms-practice-"+part)
        pr("demo").click()
        pr("confirm").click()
        expect(pr("part")).to_be_focused()
        expect(pr("crossing")).to_be_visible()
        assert pr("loop").bounding_box()["y"]<560
        pr("crossing").click()
        expect(pr("mix-label")).to_have_text("Alto only")
        expect(pr("span")).to_have_text("Bars 5 to 6 · 66 BPM")
        expect(pr("bar")).to_have_text("Bar 5 of 8")
        expect(pr("play")).to_have_text("Play")
        page.locator('[data-practice-mix=minus]').click()
        expect(pr("mix-label")).to_have_text("Without Alto")
        expect(pr("coach")).to_contain_text("Soprano")
        pr("loop").uncheck()
        pr("normal").click()
        expect(pr("span")).to_have_text("Whole piece · 88 BPM")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
