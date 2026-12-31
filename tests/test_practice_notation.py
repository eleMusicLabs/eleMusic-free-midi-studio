"""The vector reader must use engraved stems, not pitch rank or duplicated ink."""
from pathlib import Path

import pytest

pw = pytest.importorskip("playwright.sync_api")
ASSET = Path(__file__).resolve().parents[1] / "app/static/app/local-pdf-notation.mjs"


@pytest.fixture(scope="module")
def reader():
    with pw.sync_playwright() as driver:
        if not Path(driver.chromium.executable_path).is_file():
            pytest.skip("Chromium unavailable")
        with driver.chromium.launch() as browser:
            page = browser.new_page()
            page.route("http://localhost/", lambda route: route.fulfill(body="<html></html>", content_type="text/html"))
            page.route("http://localhost/score.mjs", lambda route: route.fulfill(path=ASSET, content_type="text/javascript"))
            page.goto("http://localhost/")
            yield lambda score, practice=True: page.evaluate("""async ([score, practice]) => {
                const {readNotationPages} = await import('/score.mjs');
                return readNotationPages(Array.isArray(score) ? score : [score], {practice});
            }""", [score, practice])


def _staff():
    return {
        "staves": [dict(top=40, bottom=80, left=80, right=400, gap=10)],
        "glyphs": [dict(x=100, y=70, label="gClef"), dict(x=130, y=60, label="timeSigCommon")],
        "segments": [],
        "words": [],
    }


def _note(score, x, y, *directions, label="noteheadBlack"):
    score["glyphs"].append(dict(x=x, y=y, label=label))
    for direction in directions:
        stem_x = x + direction * 5.8
        score["segments"].append(dict(x1=stem_x, x2=stem_x, y1=y-2*direction, y2=y-34*direction))


def test_crossings_unisons_and_a_tie_under_only_one_voice(reader):
    score = _staff()
    # In engraving, a crossing second offsets one notehead horizontally.
    _note(score, 163, 70, 1)
    _note(score, 150, 65, -1)
    _note(score, 200, 65, 1)
    _note(score, 213, 70, -1)
    _note(score, 250, 70, 1, -1)
    _note(score, 300, 70, 1, -1)
    # The two coincident heads may be printed once or twice. A filled
    # and stroked tie can likewise appear twice among the PDF paths.
    _note(score, 300, 70)
    score["curves"] = [dict(x1=260, x2=290, y1=73, y2=73, top=73, bottom=77, height=4)] * 2
    result = reader(score)
    assert result["rhythmReviewMeasures"] == []
    notes = result["practiceSystems"][0]["staves"][0]["notes"]

    def by_stem(stem):
        return [(n["midi"], n["onset_q"], n["dur_q"]) for n in notes if n["stem"] == stem]

    assert by_stem(1) == [(67, 0, 1), (69, 1, 1), (67, 2, 1), (67, 3, 1)]
    assert by_stem(-1) == [(69, 0, 1), (67, 1, 1), (67, 2, 2)]


def test_separate_octave_number_and_independent_rhythms(reader):
    score = _staff()
    score["words"] = [dict(text="Tenor", x=20, width=39, y=58), dict(text="8", x=96, width=8, y=105)]
    _note(score, 170, 55, 1, label="noteheadHalf")
    _note(score, 270, 50, 1, label="noteheadHalf")
    for x in (170, 220, 270, 320):
        _note(score, x, 70, -1)
    staff = reader(score)["practiceSystems"][0]["staves"][0]
    assert staff["label"] == "Tenor"
    assert [(n["midi"], n["onset_q"], n["dur_q"]) for n in staff["notes"] if n["stem"] == 1] == [
        (60, 0, 2), (62, 2, 2)
    ]
    assert [(n["midi"], n["onset_q"]) for n in staff["notes"] if n["stem"] == -1] == [
        (55, 0), (55, 1), (55, 2), (55, 3)
    ]
    ordinary = reader(score, False)
    assert "practiceSystems" not in ordinary
    assert all("stem" not in n for n in ordinary["tracks"]["lead"])


def test_one_tie_at_shared_unison_across_page_turn(reader):
    first, second = _staff(), _staff()
    for score in (first, second):
        for x in (170, 230, 300, 360):
            _note(score, x, 70, 1, -1)
    first["curves"] = [dict(x1=370, x2=398, y1=73, y2=73, top=73, bottom=77, height=4)]
    second["curves"] = [dict(x1=140, x2=160, y1=73, y2=73, top=73, bottom=77, height=4)]
    pages = reader([first, second])["practiceSystems"]
    notes = [n for page in pages for n in page["staves"][0]["notes"] if 3 <= n["onset_q"] <= 4]
    assert sorted((n["stem"], n["onset_q"], n["dur_q"]) for n in notes) == [
        (-1, 3, 2), (1, 3, 1), (1, 4, 1)
    ]


@pytest.mark.parametrize("digits, expected", [("34", "3/4"), ("68", "6/8"), ("", "3/4")])
def test_written_meter_precedes_fallback_for_two_simultaneous_lines(reader, digits, expected):
    score = _staff()
    score["glyphs"].pop()
    for digit, y in zip(digits, (50, 70)):
        score["glyphs"].append(dict(x=130, y=y, label="timeSig" + digit))
    for x in (170, 250, 330):
        _note(score, x, 55, 1)
        _note(score, x, 70, -1)
    result = reader(score)
    assert result["meter"] == expected
    assert result["lengthQ"] == 3
    assert result["rhythmReviewMeasures"] == []


@pytest.mark.parametrize("words,expected", [
    ([("Practice · 104 BPM", 12)], 104),
    ([("104", 12), ("bpm", 12)], 104),
    ([("112 BPM", 12), ("90 BPM", 18)], 120),
    ([("Study 104", 12)], 120),
    ([("780 BPM", 12)], 120),
    ([("104 BPM", 96)], 120),
])
def test_only_clear_tempo_in_the_heading_sets_playback(reader, words, expected):
    page = _staff()
    page["pageNumber"] = 1
    page["words"] = [dict(text=text, x=120+index*20, width=18, y=y) for index, (text, y) in enumerate(words)]
    _note(page, 200, 65, 1)
    result = reader(page, False)
    assert result["bpm"] == expected
    assert result["tempoWritten"] == (expected == 104)
