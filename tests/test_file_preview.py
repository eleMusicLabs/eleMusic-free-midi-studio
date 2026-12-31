"""An explicit file or example choice must protect the right draft."""
from test_rehearsal_drafts import (
    SCORE, _active, _restored, _save, _score, _unchanged, live_server_url, pw, studio,
)


def test_first_file_autosaves_without_marking_the_picker_as_an_edit(studio):
    page = studio
    assert _active(page) is None
    page.set_input_files("#ms-import-file", SCORE)
    pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Imported")
    pw.expect(page.locator("#ms-practice-return")).to_be_hidden()
    pw.expect(page.locator("#ms-draft-status")).to_have_text("Saved locally in browser")
    imported = _score(page)
    page.reload()
    _restored(page, imported)


def test_selecting_example_preserves_previous_project(studio):
    page = studio
    saved = _save(page)
    original = _score(page)
    page.select_option("#ms-template-select", index=1)
    pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Loaded song")
    _unchanged(page, saved)
    page.click("#ms-practice-return", timeout=3500)
    _restored(page, original)


def test_second_file_is_temporary_and_edits_stay_separate(studio):
    page = studio
    saved = _save(page)
    original = _score(page)
    page.set_input_files("#ms-import-file", SCORE)
    pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Imported")
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    assert original != _score(page)
    page.fill("#ms-title", "A temporary change")
    _unchanged(page, saved)
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#ms-practice-return")
    _restored(page, original)
    _unchanged(page, saved)


def test_failed_import_never_activates_a_draft(studio):
    page = studio
    page.set_input_files("#ms-import-file", {
        "name": "bad.txt", "mimeType": "text/plain", "buffer": b"not a score",
    })
    pw.expect(page.locator("#ms-status-banner-text")).to_contain_text("Choose a score")
    _unchanged(page, None)


def test_songbook_learn_returns_to_previous_project(studio):
    page = studio
    saved = _save(page)
    original = _score(page)
    page.click("#ms-songbook-btn")
    page.locator(".ms-song-btns").first.get_by_role("button", name="Learn").click()
    pw.expect(page.locator("#ms-practice-return")).to_be_visible()
    _unchanged(page, saved)
    page.click("#ms-practice-return")
    _restored(page, original)
    _unchanged(page, saved)
