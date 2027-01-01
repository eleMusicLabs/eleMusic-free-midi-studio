"""A rehearsal must leave the browser's active personal project intact."""
from pathlib import Path
import re

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url


SCORE = Path(__file__).parent / "fixtures" / "practice" / "shared.musicxml"
GUIDE = "/satb-vocal-part-isolator"
# Compare the full record, including savedAt. Even a write of identical music
# would be unsafe if another editor tab had saved a newer version.
ACTIVE = """async () => {
    const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('elemusic-free-midi-studio-v1');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    try {
        return await new Promise((resolve, reject) => {
            const req = db.transaction('drafts').objectStore('drafts').get('active');
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => reject(req.error);
        });
    } finally { db.close(); }
}"""


@pytest.fixture(params=["chromium", "webkit"])
def studio(request, live_server_url):
    with pw.sync_playwright() as driver:
        engine = getattr(driver, request.param)
        if not Path(engine.executable_path).is_file():
            pytest.skip(f"{request.param} not installed")
        with engine.launch(headless=True) as browser:
            width = 1280 if request.param == "chromium" else 390
            context = browser.new_context(viewport={"width": width, "height": 844})
            errors = []
            context.on("weberror", lambda err: errors.append(str(err.error)))
            page = context.new_page()
            page.goto(live_server_url + "/")
            pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]\d+"))
            yield page
            context.close()
            assert not errors


def _active(page):
    return page.evaluate(ACTIVE)


def _score(page):
    # Compare the visible project and its exported notes, independently of IDB.
    session = page.evaluate("window.eleMusicGetCurrentMidiSession()")
    return {k: session[k] for k in ("title", "bpm", "meter", "tracks", "custom_parts")}


def _save(page, title="Original rehearsal draft"):
    page.fill("#ms-title", title)
    page.locator("#ms-title").blur()
    pw.expect(page.locator("#ms-draft-status")).to_have_text("Saved locally in browser")
    record = _active(page)
    assert record["snapshot"]["title"] == title
    assert any(track["notes"] for track in record["snapshot"]["tracks"].values())
    return record


def _unchanged(page, expected):
    # Negative check must outlive the 300 ms editor debounce.
    page.wait_for_timeout(550)
    assert _active(page) == expected


def _restored(page, score):
    pw.expect(page.locator("#ms-title")).to_have_value(score["title"])
    pw.expect(page.locator("#ms-practice-return")).to_be_hidden()
    assert _score(page) == score


def _open_demo(page):
    page.click("#ms-practice-demo")
    pw.expect(page.locator("#ms-practice-review")).to_be_visible()
    pw.expect(page.locator("[data-practice-name]")).to_have_count(4)


def _start(page):
    page.click("#ms-practice-confirm")
    pw.expect(page.locator("#ms-practice-review")).to_be_hidden()
    pw.expect(page.locator("#ms-practice-part option")).to_have_count(4)


def test_guide_demo_cancel_edit_return_and_reload(studio, live_server_url):
    page = studio
    saved = _save(page)
    original = _score(page)
    page.goto(live_server_url + GUIDE)
    page.get_by_role("link", name="Try the free choir example").click()
    _restored(page, original)
    _open_demo(page)
    page.locator("[data-practice-name]").first.fill("Canceled review")
    page.click("#ms-practice-cancel")
    _restored(page, original)
    _unchanged(page, saved)

    _open_demo(page)
    _start(page)
    page.select_option("#ms-practice-part", label="Alto")
    for control, number in (("from", "5"), ("to", "6")):
        page.fill("#ms-practice-" + control, number)
        page.locator("#ms-practice-" + control).blur()
    page.check("#ms-practice-loop")
    page.click("#ms-practice-slower")
    pw.expect(page.locator("#ms-practice-bpm")).to_have_value("66")
    page.click('[data-practice-mix="minus"]')
    pw.expect(page.locator("#ms-practice-mix-label")).to_have_text("Without Alto")
    _unchanged(page, saved)

    page.fill("#ms-title", "Only for this rehearsal")
    page.click("#ms-practice-close")
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    _unchanged(page, saved)
    page.click("#ms-practice-open")
    pw.expect(page.locator("#ms-title")).to_have_value("Only for this rehearsal")
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.click("#ms-practice-return")
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    pw.expect(page.locator("#ms-title")).to_have_value("Only for this rehearsal")
    assert _active(page) == saved
    dialogs = []

    def discard(dialog):
        dialogs.append(dialog.type)
        dialog.accept()

    page.once("dialog", discard)
    page.click("#ms-practice-return")
    assert dialogs == ["confirm"]
    _restored(page, original)
    _unchanged(page, saved)
    page.reload()
    _restored(page, original)
    assert _active(page) == saved


@pytest.mark.parametrize("handoff", [False, True], ids=["picker", "guide-handoff"])
def test_confirmed_practice_import_does_not_replace_project(studio, live_server_url, handoff):
    page = studio
    saved = _save(page)
    original = _score(page)
    if handoff:
        page.goto(live_server_url + GUIDE)
        page.set_input_files("#wf-file-input", SCORE)
    else:
        page.click("#ms-practice-open")
        page.set_input_files("#ms-practice-file", SCORE)
    pw.expect(page.locator("#ms-practice-review")).to_be_visible(timeout=12000)
    _start(page)
    pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 96")
    _unchanged(page, saved)
    page.click("#ms-practice-return")
    _restored(page, original)
    _unchanged(page, saved)
    page.reload()
    _restored(page, original)
    assert _active(page) == saved


def test_pending_personal_edit_is_saved_before_demo(studio):
    page = studio
    _save(page)
    page.click("#ms-practice-open")
    original = _score(page)
    # One JS turn guarantees the ordinary save timer cannot beat confirmation.
    original["title"] = "Final change before practice"
    page.evaluate("""title => {
        const field = document.querySelector('#ms-title');
        field.value = title;
        field.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector('#ms-practice-demo').click();
        document.querySelector('#ms-practice-confirm').click();
    }""", original["title"])
    pw.expect(page.locator("#ms-practice-part option")).to_have_count(4)
    page.wait_for_timeout(550)
    saved = _active(page)
    assert saved["snapshot"]["title"] == original["title"]
    page.click("#ms-practice-return")
    _restored(page, original)
    page.reload()
    _restored(page, original)
    assert _active(page) == saved


def test_other_tab_saved_during_review_wins_on_reload(studio, live_server_url):
    first = studio
    _save(first)
    original = _score(first)
    second = first.context.new_page()
    second.goto(live_server_url + "/?practice=1")
    _restored(second, original)
    _open_demo(second)
    first.bring_to_front()
    latest = _save(first, "New edit in the original tab")
    updated = _score(first)
    second.bring_to_front()
    _start(second)
    _unchanged(second, latest)
    second.click("#ms-practice-return")
    _restored(second, original)
    _unchanged(second, latest)
    # Even a normal edit after Return must not replace the other tab's revision.
    second.fill("#ms-title", "An edit based on the stale copy")
    pw.expect(second.locator("#ms-draft-status")).to_contain_text("another tab")
    assert _active(second) == latest
    second.reload()
    _restored(second, updated)
    assert _active(second) == latest


def test_fresh_profile_still_saves_first_rehearsal(studio):
    page = studio
    assert _active(page) is None
    page.click("#ms-practice-open")
    _open_demo(page)
    _start(page)
    pw.expect(page.locator("#ms-practice-return")).to_be_hidden()
    pw.expect(page.locator("#ms-draft-status")).to_have_text("Saved locally in browser")
    saved = _active(page)
    original = _score(page)
    assert saved["snapshot"]["title"] == original["title"] == "Eight bars for four voices"
    page.reload()
    _restored(page, original)
    assert _active(page) == saved


def test_unavailable_storage_preserves_in_memory_project(studio):
    page = studio
    saved = _save(page)
    # Some private browsers throw on access, before even returning an IDB factory.
    page.add_init_script("""Object.defineProperty(window, 'indexedDB', {
        configurable: true, get() { throw new DOMException('Disabled', 'SecurityError'); }
    });""")
    page.reload()
    status = page.locator("#ms-draft-status")
    pw.expect(status).to_contain_text("unavailable")
    pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]\d+"))
    page.fill("#ms-title", "Unsaved local idea")
    original = _score(page)
    page.click("#ms-practice-open")
    _open_demo(page)
    _start(page)
    pw.expect(status).to_contain_text("Temporary")
    page.click("#ms-practice-return")
    _restored(page, original)
    pw.expect(status).to_contain_text("unavailable")
    # Reopen in the same profile with storage available again. The init
    # script above is scoped to the original tab.
    restored = page.context.new_page()
    restored.goto(page.url)
    pw.expect(restored.locator("#ms-title")).to_have_value(saved["snapshot"]["title"])
    assert _active(restored) == saved


@pytest.mark.parametrize("failure", ["throw", "abort"])
def test_failed_draft_transaction_never_claims_success(studio, failure):
    page = studio
    saved = _save(page)
    page.evaluate("""failure => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(...args) {
            if (this.name === 'drafts') {
                if (failure === 'throw') throw new DOMException('Full', 'QuotaExceededError');
                this.transaction.abort();
                return;
            }
            return put.apply(this, args);
        };
    }""", failure)
    page.fill("#ms-title", "Work with no space to save")
    status = page.locator("#ms-draft-status")
    pw.expect(status).to_contain_text("unavailable")
    assert _active(page) == saved
    page.click("#ms-practice-open")
    _open_demo(page)
    _start(page)
    page.click("#ms-practice-return")
    pw.expect(page.locator("#ms-title")).to_have_value("Work with no space to save")
    pw.expect(status).to_contain_text("unavailable")
    assert _active(page) == saved
    page.reload()
    pw.expect(page.locator("#ms-title")).to_have_value(saved["snapshot"]["title"])


def test_undo_from_rehearsal_keeps_draft_and_allows_later_autosave(studio):
    page = studio
    saved = _save(page)
    original = _score(page)
    page.click("#ms-practice-open")
    _open_demo(page)
    _start(page)
    page.click("#web-midi-undo")
    _restored(page, original)
    _unchanged(page, saved)
    newer = _save(page, "Continued editing after practice")
    page.reload()
    pw.expect(page.locator("#ms-title")).to_have_value(newer["snapshot"]["title"])
    assert _active(page) == newer


def test_expired_share_explains_fallback_without_replacing_saved_score(studio, live_server_url):
    page = studio
    saved = _save(page)
    original = _score(page)
    notice = page.locator("#ms-share-unavailable")
    response = page.goto(live_server_url + "/s/" + "f" * 24)
    assert response.status == 404
    pw.expect(notice).to_be_in_viewport()
    pw.expect(notice).to_contain_text("Ask the sender for a new link")
    _restored(page, original)
    _unchanged(page, saved)

    # The HTML can succeed just before a share disappears or its JSON fails.
    share = page.request.get(live_server_url + "/api/templates/canon-in-d").json()["session"]
    slug = page.request.post(live_server_url + "/api/share", data={"session": share}).json()["slug"]
    assert page.goto(live_server_url + "/s/" + slug).status == 200
    pw.expect(page.locator("#ms-title")).to_have_value(share["title"])
    pw.expect(notice).to_be_hidden()
    _unchanged(page, saved)
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    page.fill("#ms-title", "Temporary shared arrangement")
    page.locator("#ms-title").blur()
    page.fill("#ms-range-to", "1")
    _unchanged(page, saved)
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.click("#ms-practice-return")
    pw.expect(page.locator("#ms-title")).to_have_value("Temporary shared arrangement")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#ms-practice-return")
    _restored(page, original)
    pw.expect(page.locator("#ms-range-to")).to_have_value("4")
    _unchanged(page, saved)
    page.route("**/api/share/" + slug, lambda r: r.fulfill(status=404, json={"ok": False}))
    page.reload()
    pw.expect(notice).to_be_in_viewport()
    _restored(page, original)
    _unchanged(page, saved)


def test_slow_share_cannot_save_over_a_personal_draft(studio, live_server_url):
    page = studio
    saved = _save(page)
    original = _score(page)
    share = page.request.get(live_server_url + "/api/templates/canon-in-d").json()["session"]
    slug = page.request.post(live_server_url + "/api/share", data={"session": share}).json()["slug"]
    held = []
    page.route("**/api/share/" + slug, lambda route: held.append(route))
    with page.expect_request("**/api/share/" + slug):
        page.goto(live_server_url + "/s/" + slug, wait_until="domcontentloaded")
    page.fill("#ms-title", "Started typing before the shared score loaded")
    _unchanged(page, saved)
    assert len(held) == 1
    held.pop().fulfill(json={"ok": True, "session": share})
    page.wait_for_load_state("networkidle")
    pw.expect(page.locator("#ms-title")).to_have_value("Started typing before the shared score loaded")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#ms-practice-return", timeout=5000)
    _restored(page, original)
    _unchanged(page, saved)


def _delay_draft_read(page):
    # Pause only the editor's first open. Release the actual browser database,
    # including its saved revision, after the first interaction has completed.
    page.add_init_script("""{
        const open = IDBFactory.prototype.open;
        IDBFactory.prototype.open = function(name, ...args) {
            const req = open.call(this, name, ...args);
            if (name === 'elemusic-free-midi-studio-v1') {
                IDBFactory.prototype.open = open;
                req.addEventListener('success', event => {
                    event.stopImmediatePropagation();
                    window.finishDraftRead = () => req.onsuccess(event);
                }, {once:true});
            }
            return req;
        };
    }""")


@pytest.mark.parametrize("source", ["file", "songbook"])
def test_slow_storage_preview_returns_to_saved_music(studio, live_server_url, source):
    page = studio
    saved = _save(page)
    original = _score(page)
    share = page.request.get(live_server_url + "/api/templates/canon-in-d").json()["session"]
    slug = page.request.post(live_server_url + "/api/share", data={"session": share}).json()["slug"]
    _delay_draft_read(page)
    page.goto(live_server_url + "/s/" + slug)
    page.wait_for_function("() => !!window.finishDraftRead")
    if source == "file":
        page.set_input_files("#ms-import-file", SCORE)
        pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Imported")
    else:
        page.select_option("#ms-template-select", index=1)
        pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Loaded song")
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    assert _score(page) != original
    if source == "file":
        page.click("#ms-practice-return")
    page.evaluate("window.finishDraftRead()")
    if source == "songbook":
        _unchanged(page, saved)
        page.click("#web-midi-undo")
    _restored(page, original)
    _unchanged(page, saved)
    newer = _save(page, "Continued after preview")
    restored = page.context.new_page()
    restored.goto(live_server_url + "/?studio=local")
    _restored(restored, {**original, "title": "Continued after preview"})
    assert _active(restored) == newer
    restored.close()


def test_slow_storage_expired_link_preserves_draft_while_typing(studio, live_server_url):
    page = studio
    saved = _save(page)
    original = _score(page)
    _delay_draft_read(page)
    assert page.goto(live_server_url + "/s/" + "f" * 24).status == 404
    pw.expect(page.locator("#ms-share-unavailable")).to_be_visible()
    page.wait_for_function("() => !!window.finishDraftRead")
    page.fill("#ms-title", "An idea while waiting")
    page.evaluate("window.finishDraftRead()")
    _unchanged(page, saved)
    pw.expect(page.locator("#ms-title")).to_have_value("An idea while waiting")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#ms-practice-return")
    _restored(page, original)
    _unchanged(page, saved)
