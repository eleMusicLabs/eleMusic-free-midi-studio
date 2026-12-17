"""Rehearse a complete score independently of mix choice, pitch order and viewport."""
import json

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url
from test_practice_ui import PARTS, _download, _expected, _midi_notes, _mix, _practice, _review, studio as studio


PAPER = "#ms-practice-paper"
ACTIVE = ".pr-measure[aria-current]"
FOLLOW = "#ms-practice-follow"


def _view(page, mode):
    button = page.locator(f'[data-practice-view="{mode}"]')
    button.click()
    pw.expect(button).to_have_attribute("aria-pressed", "true")


def _long_piece(page, bars=93):
    _practice(page)
    song = json.loads(_download(page, "#ms-practice-save"))
    song.update(bars=bars, meter="3/4", bpm=240)
    for i, line in enumerate(song["custom_parts"]):
        line["notes"] = [
            {"midi": 74 - 7*i + n % 2, "onset_q": n, "dur_q": 1, "velocity": 88}
            for n in range(bars*3)
        ]
    _review(page, {"name": "long.json", "mimeType": "application/json", "buffer": json.dumps(song).encode()})
    page.click("#ms-practice-confirm")
    pw.expect(page.locator(".pr-measure")).to_have_count(bars)


def _expect_paper(page):
    """Check real ink, a visible current bar, adjacent measures and a bounded scroll area."""
    page.wait_for_function("""() => {
        const paper=document.querySelector('#ms-practice-paper'), stage=paper.getBoundingClientRect();
        const active=paper.querySelector('.pr-measure[aria-current]');
        const canvas=active?.parentElement.querySelector('canvas');
        if (!canvas || stage.width < 200 || stage.height < 150) return false;
        const visible=Array.from(paper.querySelectorAll('.pr-measure')).filter(b=>{
            const r=b.getBoundingClientRect();
            return r.bottom > stage.top + 35 && r.top < stage.bottom - 35 &&
                r.left >= stage.left - 1 && r.right <= stage.right + 1;
        });
        const ctx=canvas.getContext('2d');
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        return visible.includes(active) && visible.length >= 2 &&
               pixels.some((p,i) => i%4===3 && p>64) &&
               paper.scrollWidth <= paper.clientWidth+1 && document.documentElement.scrollWidth <= innerWidth;
    }""", timeout=6000)


@pytest.mark.parametrize("studio", [("chromium", 1360), ("webkit", 390)], indirect=True)
def test_read_ahead_rejoin_follow_loop_and_reflow(studio):
    page = studio
    page.evaluate("""() => {
        window.violations=[];
        document.addEventListener('securitypolicyviolation',e=>window.violations.push(e.violatedDirective));
    }""")
    _long_piece(page)
    _expect_paper(page)
    assert page.locator(".pr-system").count() > 10
    assert page.locator(".pr-system canvas").count() < 10
    page.locator(".pr-system").first.get_by_role("button", name="Select Alto", exact=False).click()
    pw.expect(page.locator("#ms-practice-part")).to_have_value("part_2")
    _mix(page, "focus")
    page.click("#ms-practice-expand")
    _expect_paper(page)
    page.locator('.pr-measure[aria-label="Jump to bar 33"]').click()
    pw.expect(page.locator("#ms-practice-bar")).to_have_text("Bar 33 of 93")
    assert float(page.input_value("#ms-practice-seek")) == 96
    page.click("#ms-practice-play")
    page.wait_for_function("() => Number(document.getElementById('ms-practice-seek').value) > 99")
    _expect_paper(page)
    page.locator(PAPER).evaluate("p => p.scrollTop=p.scrollHeight")
    pw.expect(page.locator(FOLLOW)).to_have_attribute("aria-pressed", "false")
    now = float(page.input_value("#ms-practice-seek"))
    page.wait_for_function("q => Number(document.getElementById('ms-practice-seek').value) > q+4", arg=now)
    assert page.locator(PAPER).evaluate("p => p.scrollTop+p.clientHeight >= p.scrollHeight-2")
    page.click(FOLLOW)
    _expect_paper(page)
    page.click("#ms-practice-play")
    for width, height in [(320,580), (760,360), (840,850), (1180,800)]:
        page.set_viewport_size({"width":width, "height":height})
        _expect_paper(page)
        pw.expect(page.locator("#ms-practice-play")).to_be_in_viewport()
        pw.expect(page.locator("#ms-practice-expand")).to_be_in_viewport()
        pw.expect(page.locator(FOLLOW)).to_have_attribute("aria-pressed", "true")
    for key, value in (("from", "81"), ("to", "82")):
        page.fill("#ms-practice-"+key,value)
        page.locator("#ms-practice-"+key).blur()
    page.check("#ms-practice-loop")
    pw.expect(page.locator(".in-loop")).to_have_count(2)
    pw.expect(page.locator(ACTIVE)).to_have_attribute("aria-label","Jump to bar 81")
    _expect_paper(page)
    page.locator('.pr-measure[aria-label="Jump to bar 93"]').click()
    pw.expect(page.locator("#ms-practice-loop")).not_to_be_checked()
    pw.expect(page.locator(ACTIVE)).to_have_attribute("aria-label","Jump to bar 93")
    _expect_paper(page)
    page.keyboard.press("Escape")
    pw.expect(page.locator("#ms-practice-stand")).to_be_hidden()
    pw.expect(page.locator("#ms-practice-part")).to_have_value("part_2")
    pw.expect(page.locator('[data-practice-mix="focus"]')).to_have_attribute("aria-pressed","true")
    page.click("#ms-practice-rewind")
    pw.expect(page.locator(ACTIVE)).to_have_attribute("aria-label","Jump to bar 1")
    _expect_paper(page)
    assert page.evaluate("window.violations") == []


def test_score_selection_is_independent_of_mix_and_groups(studio):
    page = studio
    _practice(page)
    first = page.locator(".pr-system").first
    assert first.locator(".pr-voice").all_text_contents() == list(PARTS)
    first.locator(".pr-voice").nth(1).click()
    _mix(page,"minus")
    _view(page,"part")
    assert first.locator(".pr-voice").all_text_contents() == ["Alto"]
    assert _midi_notes(_download(page, "#ms-practice-midi")) == _expected(PARTS.keys() - {"Alto"})
    _view(page,"timeline")
    page.locator(".pr-lane").nth(2).click()
    _view(page,"score")
    assert first.locator(".pr-voice[aria-pressed=true]").inner_text() == "Tenor"
    page.locator(ACTIVE).focus()
    page.keyboard.press("End")
    for _ in range(3):
        page.keyboard.press("ArrowLeft")
    page.keyboard.press("Space")
    pw.expect(page.locator("#ms-practice-bar")).to_have_text("Bar 5 of 8")
    pw.expect(page.locator("#ms-practice-play")).to_have_text("Play")
    page.click("#ms-practice-edit")
    for idx in (0,1):
        page.locator("[data-practice-group]").nth(idx).fill("Upper")
    page.click("#ms-practice-confirm")
    page.select_option("#ms-practice-part",label="Upper")
    _view(page,"part")
    assert first.locator(".pr-voice").all_text_contents() == ["Soprano","Alto"]
    assert _midi_notes(_download(page, "#ms-practice-midi")) == _expected(["Tenor","Bass"])


def test_engraving_failure_leaves_timeline_and_export_available(studio):
    page = studio
    page.evaluate("() => {window.EleSheetLive.transcribeScoreModel=()=>{throw Error('Unavailable')}}")
    _practice(page)
    pw.expect(page.locator("#ms-practice-timeline")).to_be_visible()
    pw.expect(page.locator("#ms-practice-score-info")).to_contain_text("unavailable")
    page.locator(".pr-lane").last.click()
    _mix(page,"solo")
    assert _midi_notes(_download(page, "#ms-practice-midi")) == _expected(["Bass"])


def test_expanded_stand_keeps_both_sides_of_a_fold_clear(studio):
    page = studio
    _practice(page)
    page.click("#ms-practice-expand")
    cdp = page.context.new_cdp_session(page)
    for width, height, hinge, offset in ((1114,720,"vertical",520), (720,1114,"horizontal",540)):
        mask = 34
        cdp.send("Emulation.setDeviceMetricsOverride", {
            "width":width, "height":height, "deviceScaleFactor":1, "mobile":True,
            "displayFeature":{"orientation":hinge, "offset":offset, "maskLength":mask},
        })
        _expect_paper(page)
        page.wait_for_function("""() => {
            const paper=document.getElementById('ms-practice-paper');
            const canvas=paper.querySelector('canvas');
            return canvas && Math.abs(canvas.width-paper.clientWidth) <= 1;
        }""")
        controls = page.locator(".pr-choices, .pr-transport, .pr-settings")
        score = page.locator(".pr-tools, .pr-paper, .pr-system:first-child .pr-voice")
        assert controls.count() == 3 and score.count() == 6
        for group in (controls, score):
            for item in group.all():
                b = item.bounding_box()
                assert b and b["width"] > 0 and b["height"] > 0
                if hinge == "vertical":
                    if group is controls:
                        assert b["x"] + b["width"] <= offset
                    else:
                        assert b["x"] >= offset + mask
                elif group is controls:
                    assert b["y"] >= offset + mask
                else:
                    assert b["y"] + b["height"] <= offset
        page.locator(".pr-system").first.locator(".pr-voice").nth(1).click()
        pw.expect(page.locator("#ms-practice-part")).to_have_value("part_2")
        page.locator(".pr-measure").nth(1).click()
        pw.expect(page.locator("#ms-practice-bar")).to_have_text("Bar 2 of 8")
