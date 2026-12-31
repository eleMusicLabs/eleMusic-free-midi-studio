"""Production-shaped checks for score -> review -> per-voice MIDI and WAV."""
import json
import re
from pathlib import Path
from time import monotonic

import pytest

pw = pytest.importorskip("playwright.sync_api")
from test_playwright_e2e import live_server_url as live_server_url
from test_practice_ui import PARTS, _crossing_energy, _download, _expected, _midi_notes, _mix

FIXTURES = Path(__file__).parent / "fixtures" / "practice"


def check_review(page, filename):
    pw.expect(page.locator("#ms-practice-review")).to_be_visible(timeout=35000)
    fields = page.locator("[data-practice-name]")
    assert fields.evaluate_all("nodes => nodes.map(n => n.value)") == list(PARTS)
    warning = page.locator("#ms-practice-warning")
    pw.expect(warning).to_be_visible()
    if "scan" in filename:
        pw.expect(warning).to_contain_text("Scanned")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def check_choir_exports(page, all_modes=True):
    page.click("#ms-practice-confirm")
    pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 96")
    assert page.locator("#ms-practice-part option").all_text_contents() == list(PARTS)
    pw.expect(page.locator(".pr-measure")).to_have_count(8)
    pw.expect(page.locator(".pr-system canvas").first).to_be_visible()
    for i, name in enumerate(PARTS, 1):
        if not all_modes and i != 2:
            continue
        page.select_option("#ms-practice-part", f"part_{i}")
        for mode, included in (("solo", [name]), ("minus", PARTS.keys() - {name})):
            _mix(page, mode)
            if i == 1 and mode == "solo":
                first_export = monotonic()
            actual = _midi_notes(_download(page, "#ms-practice-midi"))
            assert actual == _expected(included), (mode, name, actual - _expected(included))
    if all_modes:
        page.select_option("#ms-practice-part", "part_2")
        _mix(page, "all")
        assert _midi_notes(_download(page, "#ms-practice-midi")) == _expected(PARTS)
        # Chromium drops the eleventh download in a one-second burst. Keep the
        # nine MIDI files and the WAV/project checks in separate download windows.
        remaining = 1.05 - (monotonic() - first_export)
        if remaining > 0:
            page.wait_for_timeout(remaining * 1000)
        bpm = int(page.input_value("#ms-practice-bpm"))
        for mode in ("focus", "minus"):
            _mix(page, mode)
            alto, soprano = _crossing_energy(_download(page, "#ms-practice-wav"), bpm)
            assert alto > 3*soprano if mode == "focus" else soprano > 5*alto
        saved = json.loads(_download(page, "#ms-practice-save"))
        assert [p["name"] for p in saved["custom_parts"]] == list(PARTS)
        assert sum(len(p["notes"]) for p in saved["custom_parts"]) == 96


@pytest.mark.parametrize("engine,width,filename,route", [
    ("chromium", 1280, "choir.pdf", "/choir-practice-tracks"),
    ("chromium", 1280, "choir-scan.pdf", "/practice-my-part"),
    ("webkit", 390, "choir.pdf", "/practice-my-part"),
    ("webkit", 390, "choir-scan.pdf", "/choir-practice-tracks"),
])
def test_choir_pdf(live_server_url, engine, width, filename, route):
    with pw.sync_playwright() as driver:
        kind = getattr(driver, engine)
        if not Path(kind.executable_path).is_file():
            pytest.skip(f"{engine} missing")
        with kind.launch() as browser:
            page = browser.new_page(viewport={"width":width,"height":840})
            posts, errors = [], []
            page.on("request", lambda r: posts.append(r.url) if r.method == "POST" else None)
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(live_server_url + route)
            assert ".pdf" in page.get_attribute("#wf-file-input", "accept")
            page.set_input_files("#wf-file-input", FIXTURES / filename)
            check_review(page,filename)
            check_choir_exports(page, all_modes=engine=="chromium")
            assert not posts and not errors, (posts,errors)


def test_pdf_cancel_invalid_and_disguised(live_server_url):
    with pw.sync_playwright() as driver, driver.chromium.launch() as browser:
        page = browser.new_page()
        posted = []
        page.on("request", lambda r: posted.append(r.url) if r.method == "POST" else None)
        page.goto(live_server_url + "/?practice=1")
        pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]"))
        page.fill("#ms-title", "My existing project")
        before = _download(page, "#ms-export-mid-top")
        page.set_input_files("#ms-practice-file", {
            "name":"wrong.mid", "mimeType":"audio/midi", "buffer":(FIXTURES / "choir.pdf").read_bytes()
        })
        check_review(page, "choir.pdf")
        page.click("#ms-practice-cancel")
        pw.expect(page.locator("#ms-title")).to_have_value("My existing project")
        assert _download(page, "#ms-export-mid-top") == before
        page.set_input_files("#ms-practice-file", {
            "name":"broken.pdf","mimeType":"application/pdf","buffer":b"%PDF-fake"
        })
        pw.expect(page.locator("#ms-practice-message")).to_contain_text("PDF")
        pw.expect(page.locator("#ms-practice-review")).to_be_hidden()
        pw.expect(page.locator("#ms-title")).to_have_value("My existing project")
        assert _download(page, "#ms-export-mid-top") == before
        assert not posted


@pytest.mark.parametrize("filename", ["four.pdf", "paired.pdf", "four-scan.pdf", "paired-scan.pdf", "tenor-scan.pdf"])
def test_three_quarter_score(live_server_url, filename):
    """Same 48 original quarter notes printed on four and two staves."""
    from collections import Counter

    pitches = {
        "Soprano": [67,69,71, 72,71,69, 67,65,67, 69,67,65],
        "Alto":    [64,65,67, 69,67,65, 69,69,67, 65,64,62],
        "Tenor":   [55,60,59, 57,59,60, 59,57,59, 60,59,57],
        "Bass":    [48,50,52, 53,52,50, 52,53,55, 53,52,50],
    }
    with pw.sync_playwright() as driver:
        if not Path(driver.chromium.executable_path).is_file():
            pytest.skip("Chromium missing")
        with driver.chromium.launch() as browser:
            page = browser.new_page()
            page.goto(live_server_url + "/?practice=1")
            pw.expect(page.locator("#web-midi-notes")).to_have_text(re.compile(r"Notes: [1-9]"))
            page.set_input_files("#ms-practice-file", FIXTURES / filename)
            pw.expect(page.locator("#ms-practice-review")).to_be_visible(timeout=35000)
            if filename in ("four-scan.pdf", "tenor-scan.pdf"):
                names = page.locator("[data-practice-name]")
                first = names.first.input_value()
                page.click("#ms-practice-satb")
                pw.expect(names.first).to_have_value("Soprano")
                page.click("#ms-practice-satb")
                pw.expect(names.first).to_have_value(first)
                page.click("#ms-practice-satb")
            check_review(page, filename)
            page.click("#ms-practice-confirm")
            pw.expect(page.locator("#web-midi-notes")).to_have_text("Notes: 48")
            _mix(page, "all")
            saved = json.loads(_download(page, "#ms-practice-save"))
            assert (saved["meter"], saved["bars"]) == ("3/4", 4)
            expected = Counter((voice, t, 1, midi) for voice, notes in pitches.items()
                               for t, midi in enumerate(notes))
            assert _midi_notes(_download(page, "#ms-practice-midi")) == expected


def test_pdf_review_handles_ambiguity_and_limits(live_server_url):
    with pw.sync_playwright() as driver:
        if not Path(driver.chromium.executable_path).is_file():
            pytest.skip("Chromium missing")
        with driver.chromium.launch() as browser:
            page = browser.new_page()
            page.goto(live_server_url)
            result = page.evaluate("""async () => {
              const {practiceFromScore} = await import('/static/app/practice-pdf.mjs');
              const chord = [60,64,67].map(midi=>({midi, onset_q:0, dur_q:1, stem:1}));
              const staff = {notes:chord};
              const score = {meter:'4/4',bars:1,practiceSystems:[{staves:[staff]}],
                pdfReview:{rhythmMeasures:[1],skippedScans:[2],missingStaffMeasures:[1]}};
              const result = practiceFromScore(score,'Chord');
              const fails = (extra) => {
                try { practiceFromScore({...score,...extra},'Test'); }
                catch (err) { return err.message; }
                return '';
              };
              return [result, fails({pdfReview:{mixedMeter:true}}),
                fails({practiceSystems:[{staves:[staff]}, {staves:[staff,staff]}]}),
                fails({practiceSystems:[{staves:Array(13).fill(staff)}]}),
                fails({bars:513})];
            }""")
            parts = result[0]["session"]["custom_parts"]
            assert len(parts) == 1 and len(parts[0]["notes"]) == 3
            warnings = " ".join(result[0]["summary"]["warnings"])
            for fragment in ("could not be separated", "timing in bar 1", "Skipped page 2", "missing parts in bar 1"):
                assert fragment in warnings
            for expected, error in zip(("single time", "layout changes", "12 lines", "512 bars"), result[1:]):
                assert expected in error


@pytest.mark.parametrize("engine", ["chromium", "webkit"])
def test_scanned_choir_rhythm_pickup_and_tempo(live_server_url, engine):
    """Independent note tuples catch bar shifts, split holds and cross-voice dot errors."""
    from base64 import b64encode

    pitches = [
        [67,69,71, 72,71,69, 67,65,67, 69,67,65],
        [64,65,67, 69,67,65, 69,69,67, 65,64,62],
        [55,60,59, 57,59,60, 59,57,59, 60,59,57],
        [48,50,52, 53,52,50, 52,53,55, 53,52,50],
    ]
    with pw.sync_playwright() as driver, getattr(driver, engine).launch() as browser:
        page = browser.new_page()
        page.goto(live_server_url)
        for exercise in ("tie", "rhythm", "partial", "partial-144", "tempo", "tempo-300"):
            name = exercise.split("-")[0]
            data = b64encode((FIXTURES / (exercise + "-scan.pdf")).read_bytes()).decode()
            result = page.evaluate("""async b => {
              const {readPracticePdf} = await import('/static/app/practice-pdf.mjs');
              return readPracticePdf(new File([Uint8Array.from(atob(b), x => x.charCodeAt(0))], 'exercise.pdf'));
            }""", data)
            session = result["session"]
            assert any("Scanned" in line for line in result["summary"]["warnings"])
            assert session["meter"] == "3/4"
            assert session["bpm"] == (72 if name == "tempo" else 120)
            assert len(session["custom_parts"]) == 4
            assert session["bars"] == (5 if name == "partial" else 4)
            if name == "partial":
                assert session["practice_pickup"] == dict(meter="3/4", quarters=1, bars=4, end=13)
            else:
                assert "practice_pickup" not in session
            for i, part in enumerate(session["custom_parts"]):
                expected = [(m, t, 1) for t, m in enumerate(pitches[i])]
                if name == "partial":
                    expected = [([64, 60, 60, 55][i], 0, 1)] + [(m, t+1, d) for m,t,d in expected]
                if i == 1 and name == "tie":
                    expected[2:4] = [(69, 2, 2)]
                if i == 1 and name == "rhythm":
                    expected[:2] = [(64, 0, 1.5), (65, 1.5, .5)]
                assert [(n["midi"], n["onset_q"], n["dur_q"]) for n in part["notes"]] == expected, (name, i)
