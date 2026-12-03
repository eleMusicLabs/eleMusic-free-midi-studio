"""Curated public-domain classical, folk & original studio starter arrangements for eleMusic Free MIDI Studio."""
from __future__ import annotations

from . import midi_engine as ME


def _n(midi: int, onset_q: float, dur_q: float, vel: int = 96) -> dict:
    return {"midi": midi, "raw_onset_q": onset_q, "raw_dur_q": dur_q, "raw_velocity": vel}


def _chord(pitches: list[int], onset_q: float, dur_q: float, vel: int = 80) -> list[dict]:
    return [_n(p, onset_q, dur_q, vel) for p in pitches]


def _broken_prelude_bar(pitches: list[int], bar_idx: int, vel: int = 88) -> tuple[list[dict], list[dict]]:
    """Generate one bar of Bach BWV 846 broken-chord 16ths split cleanly between LH (bass/tenor) and RH (alto/soprano)."""
    b0 = bar_idx * 4.0
    p0, p1, p2, p3, p4 = pitches
    lh: list[dict] = []
    rh: list[dict] = []
    for half in (0.0, 2.0):
        t = b0 + half
        lh.append(_n(p0, t, 1.9, vel - 4))
        lh.append(_n(p1, t + 0.25, 1.65, vel - 6))
        rh.extend([
            _n(p2, t + 0.50, 0.25, vel),
            _n(p3, t + 0.75, 0.25, vel + 2),
            _n(p4, t + 1.00, 0.25, vel + 5),
            _n(p2, t + 1.25, 0.25, vel - 2),
            _n(p3, t + 1.50, 0.25, vel),
            _n(p4, t + 1.75, 0.25, vel + 3),
        ])
    return rh, lh


_PRELUDE_C_PROGRESSION = [
    [60, 64, 67, 72, 76],  # Bar 1: C maj
    [60, 62, 69, 74, 77],  # Bar 2: Dm7/C
    [59, 62, 67, 74, 77],  # Bar 3: G7/B
    [60, 64, 67, 72, 76],  # Bar 4: C maj
    [60, 64, 69, 76, 81],  # Bar 5: Am/C
    [60, 62, 66, 69, 74],  # Bar 6: D7/C
    [59, 62, 67, 74, 79],  # Bar 7: G/B
    [59, 60, 64, 67, 72],  # Bar 8: Cmaj7/B
]
_PRELUDE_RH: list[dict] = []
_PRELUDE_LH: list[dict] = []
for _b_idx, _voicing in enumerate(_PRELUDE_C_PROGRESSION):
    _rh_b, _lh_b = _broken_prelude_bar(_voicing, _b_idx)
    _PRELUDE_RH.extend(_rh_b)
    _PRELUDE_LH.extend(_lh_b)


RAW_TEMPLATES: list[dict] = [
    # ---- 1. Beginner Songbook (Easy) ----
    {
        "id": "ode-to-joy",
        "label": "Ode to Joy (Beethoven - Easy C Major)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Ode to Joy",
            "composer": "Ludwig van Beethoven (Public Domain)",
            "bpm": 116,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "sections": [{"bar": 0, "label": "verse"}, {"bar": 4, "label": "chorus"}],
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(64, 0, 1, 100), _n(64, 1, 1, 98), _n(65, 2, 1, 100), _n(67, 3, 1, 104),
                        _n(67, 4, 1, 104), _n(65, 5, 1, 98), _n(64, 6, 1, 98), _n(62, 7, 1, 94),
                        _n(60, 8, 1, 100), _n(60, 9, 1, 96), _n(62, 10, 1, 98), _n(64, 11, 1, 102),
                        _n(64, 12, 1.5, 104), _n(62, 13.5, 0.5, 90), _n(62, 14, 2, 96),
                        _n(64, 16, 1, 102), _n(64, 17, 1, 98), _n(65, 18, 1, 102), _n(67, 19, 1, 106),
                        _n(67, 20, 1, 106), _n(65, 21, 1, 100), _n(64, 22, 1, 98), _n(62, 23, 1, 96),
                        _n(60, 24, 1, 102), _n(60, 25, 1, 98), _n(62, 26, 1, 100), _n(64, 27, 1, 104),
                        _n(62, 28, 1.5, 102), _n(60, 29.5, 0.5, 92), _n(60, 30, 2, 106),
                    ],
                },
                "chords": {
                    "patch": "strings",
                    "notes": (
                        _chord([48, 52, 55], 0, 4, 76) + _chord([55, 59, 62], 4, 4, 76)
                        + _chord([48, 52, 55], 8, 4, 76) + _chord([55, 59, 62], 12, 4, 78)
                        + _chord([48, 52, 55], 16, 4, 80) + _chord([53, 57, 60], 20, 4, 80)
                        + _chord([48, 52, 55], 24, 2, 80) + _chord([55, 59, 62], 26, 2, 80)
                        + _chord([48, 52, 55, 60], 28, 4, 84)
                    ),
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [
                        _n(36, 0, 4, 88), _n(43, 4, 4, 86), _n(36, 8, 4, 88), _n(43, 12, 4, 88),
                        _n(36, 16, 4, 90), _n(41, 20, 4, 90), _n(36, 24, 2, 90), _n(43, 26, 2, 90), _n(36, 28, 4, 94),
                    ],
                },
            },
        },
    },
    {
        "id": "twinkle-little-star",
        "label": "Twinkle, Twinkle, Little Star (Traditional - Easy C Major)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Twinkle, Twinkle, Little Star",
            "composer": "Traditional / W.A. Mozart Theme (Public Domain)",
            "bpm": 104,
            "meter": "4/4",
            "key": "C",
            "bars": 12,
            "sections": [{"bar": 0, "label": "verse"}, {"bar": 4, "label": "bridge"}, {"bar": 8, "label": "verse"}],
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(60, 0, 1, 98), _n(60, 1, 1, 96), _n(67, 2, 1, 102), _n(67, 3, 1, 100),
                        _n(69, 4, 1, 104), _n(69, 5, 1, 102), _n(67, 6, 2, 100),
                        _n(65, 8, 1, 98), _n(65, 9, 1, 96), _n(64, 10, 1, 98), _n(64, 11, 1, 96),
                        _n(62, 12, 1, 96), _n(62, 13, 1, 94), _n(60, 14, 2, 102),
                        _n(67, 16, 1, 100), _n(67, 17, 1, 98), _n(65, 18, 1, 98), _n(65, 19, 1, 96),
                        _n(64, 20, 1, 98), _n(64, 21, 1, 96), _n(62, 22, 2, 96),
                        _n(67, 24, 1, 100), _n(67, 25, 1, 98), _n(65, 26, 1, 98), _n(65, 27, 1, 96),
                        _n(64, 28, 1, 98), _n(64, 29, 1, 96), _n(62, 30, 2, 98),
                        _n(60, 32, 1, 100), _n(60, 33, 1, 98), _n(67, 34, 1, 104), _n(67, 35, 1, 102),
                        _n(69, 36, 1, 106), _n(69, 37, 1, 104), _n(67, 38, 2, 102),
                        _n(65, 40, 1, 100), _n(65, 41, 1, 98), _n(64, 42, 1, 100), _n(64, 43, 1, 98),
                        _n(62, 44, 1, 98), _n(62, 45, 1, 96), _n(60, 46, 2, 106),
                    ],
                },
                "chords": {
                    "patch": "piano",
                    "notes": (
                        _chord([48, 52, 55], 0, 4, 72) + _chord([53, 57, 60], 4, 2, 74) + _chord([48, 52, 55], 6, 2, 72)
                        + _chord([53, 57, 60], 8, 2, 72) + _chord([48, 52, 55], 10, 2, 72) + _chord([55, 59], 12, 2, 72) + _chord([48, 52, 55], 14, 2, 76)
                        + _chord([48, 55], 16, 2, 72) + _chord([53, 57], 18, 2, 72) + _chord([48, 52], 20, 2, 72) + _chord([55, 59], 22, 2, 74)
                        + _chord([48, 55], 24, 2, 72) + _chord([53, 57], 26, 2, 72) + _chord([48, 52], 28, 2, 72) + _chord([55, 59], 30, 2, 74)
                        + _chord([48, 52, 55], 32, 4, 74) + _chord([53, 57, 60], 36, 2, 74) + _chord([48, 52, 55], 38, 2, 74)
                        + _chord([53, 57, 60], 40, 2, 74) + _chord([48, 52, 55], 42, 2, 74) + _chord([55, 59], 44, 2, 74) + _chord([48, 52, 55], 46, 2, 80)
                    ),
                },
            },
        },
    },
    {
        "id": "mary-little-lamb",
        "label": "Mary Had a Little Lamb (Traditional - 5-Finger C Major)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Mary Had a Little Lamb",
            "composer": "Traditional 1830 Melody (Public Domain)",
            "bpm": 112,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(64, 0, 1, 100), _n(62, 1, 1, 96), _n(60, 2, 1, 98), _n(62, 3, 1, 98),
                        _n(64, 4, 1, 102), _n(64, 5, 1, 100), _n(64, 6, 2, 104),
                        _n(62, 8, 1, 98), _n(62, 9, 1, 96), _n(62, 10, 2, 100),
                        _n(64, 12, 1, 102), _n(67, 13, 1, 106), _n(67, 14, 2, 106),
                        _n(64, 16, 1, 100), _n(62, 17, 1, 96), _n(60, 18, 1, 98), _n(62, 19, 1, 98),
                        _n(64, 20, 1, 102), _n(64, 21, 1, 100), _n(64, 22, 1, 102), _n(64, 23, 1, 100),
                        _n(62, 24, 1, 98), _n(62, 25, 1, 96), _n(64, 26, 1, 102), _n(62, 27, 1, 98),
                        _n(60, 28, 4, 106),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(48, 0, 4, 82), _n(48, 4, 4, 82), _n(43, 8, 4, 82), _n(48, 12, 4, 84),
                        _n(48, 16, 4, 82), _n(48, 20, 4, 84), _n(43, 24, 4, 84), _n(48, 28, 4, 88),
                    ],
                },
            },
        },
    },
    {
        "id": "chopsticks-waltz",
        "label": "Chopsticks (Euphemia Allen 1877 - Classic 2-Finger Waltz)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "The Celebrated Chop Waltz (Chopsticks)",
            "composer": "Euphemia Allen (1877, Public Domain)",
            "bpm": 138,
            "meter": "3/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": (
                        _chord([65, 67], 0, 0.85, 98) + _chord([65, 67], 1, 0.85, 94) + _chord([65, 67], 2, 0.85, 94)
                        + _chord([65, 67], 3, 0.85, 98) + _chord([65, 67], 4, 0.85, 94) + _chord([65, 67], 5, 0.85, 94)
                        + _chord([64, 67], 6, 0.85, 98) + _chord([64, 67], 7, 0.85, 94) + _chord([64, 67], 8, 0.85, 94)
                        + _chord([64, 67], 9, 0.85, 98) + _chord([64, 67], 10, 0.85, 94) + _chord([64, 67], 11, 0.85, 94)
                        + _chord([62, 71], 12, 0.85, 100) + _chord([62, 71], 13, 0.85, 96) + _chord([62, 71], 14, 0.85, 96)
                        + _chord([62, 71], 15, 0.85, 100) + _chord([60, 72], 16, 0.85, 102) + _chord([62, 71], 17, 0.85, 98)
                        + _chord([60, 72], 18, 2.5, 106)
                        + _chord([60, 72], 21, 0.85, 100) + _chord([62, 71], 22, 0.85, 98) + _chord([64, 67], 23, 0.85, 102)
                    ),
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(43, 0, 1, 86), _n(55, 1, 1, 74), _n(55, 2, 1, 74),
                        _n(43, 3, 1, 84), _n(55, 4, 1, 74), _n(55, 5, 1, 74),
                        _n(48, 6, 1, 86), _n(55, 7, 1, 74), _n(55, 8, 1, 74),
                        _n(48, 9, 1, 84), _n(55, 10, 1, 74), _n(55, 11, 1, 74),
                        _n(43, 12, 1, 86), _n(55, 13, 1, 74), _n(55, 14, 1, 74),
                        _n(43, 15, 1, 86), _n(48, 16, 1, 84), _n(43, 17, 1, 82),
                        _n(48, 18, 3, 90), _n(36, 21, 3, 90),
                    ],
                },
            },
        },
    },
    {
        "id": "jingle-bells",
        "label": "Jingle Bells Chorus (Pierpont 1857 - Easy C Major)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Jingle Bells (Chorus)",
            "composer": "James Lord Pierpont (1857, Public Domain)",
            "bpm": 128,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(64, 0, 1, 100), _n(64, 1, 1, 98), _n(64, 2, 2, 104),
                        _n(64, 4, 1, 100), _n(64, 5, 1, 98), _n(64, 6, 2, 104),
                        _n(64, 8, 1, 102), _n(67, 9, 1, 104), _n(60, 10, 1.5, 100), _n(62, 11.5, 0.5, 96),
                        _n(64, 12, 4, 106),
                        _n(65, 16, 1, 102), _n(65, 17, 1, 100), _n(65, 18, 1.5, 102), _n(65, 19.5, 0.5, 96),
                        _n(65, 20, 1, 100), _n(64, 21, 1, 100), _n(64, 22, 1, 98), _n(64, 23, 0.5, 94), _n(64, 23.5, 0.5, 94),
                        _n(64, 24, 1, 100), _n(62, 25, 1, 98), _n(62, 26, 1, 98), _n(64, 27, 1, 102),
                        _n(62, 28, 2, 102), _n(67, 30, 2, 108),
                    ],
                },
                "chords": {
                    "patch": "strings",
                    "notes": (
                        _chord([48, 52, 55], 0, 8, 74) + _chord([48, 52, 55], 8, 8, 76)
                        + _chord([53, 57, 60], 16, 4, 78) + _chord([48, 52, 55], 20, 4, 76)
                        + _chord([50, 54, 57], 24, 4, 78) + _chord([55, 59, 62], 28, 4, 82)
                    ),
                },
                "bass": {
                    "patch": "upright_bass",
                    "notes": [
                        _n(36, 0, 2, 88), _n(43, 2, 2, 84), _n(36, 4, 2, 88), _n(43, 6, 2, 84),
                        _n(36, 8, 2, 88), _n(43, 10, 2, 84), _n(36, 12, 4, 90),
                        _n(41, 16, 2, 90), _n(48, 18, 2, 86), _n(36, 20, 2, 88), _n(43, 22, 2, 84),
                        _n(38, 24, 2, 88), _n(45, 26, 2, 86), _n(43, 28, 4, 92),
                    ],
                },
            },
        },
    },
    {
        "id": "frere-jacques",
        "label": "Frere Jacques / Are You Sleeping (1780 Canon - Easy C Major)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Frere Jacques (Are You Sleeping)",
            "composer": "Traditional French Canon (1780, Public Domain)",
            "bpm": 112,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(60, 0, 1, 98), _n(62, 1, 1, 98), _n(64, 2, 1, 100), _n(60, 3, 1, 96),
                        _n(60, 4, 1, 98), _n(62, 5, 1, 98), _n(64, 6, 1, 100), _n(60, 7, 1, 96),
                        _n(64, 8, 1, 100), _n(65, 9, 1, 100), _n(67, 10, 2, 104),
                        _n(64, 12, 1, 100), _n(65, 13, 1, 100), _n(67, 14, 2, 104),
                        _n(67, 16, 0.5, 102), _n(69, 16.5, 0.5, 100), _n(67, 17, 0.5, 98), _n(65, 17.5, 0.5, 96), _n(64, 18, 1, 100), _n(60, 19, 1, 98),
                        _n(67, 20, 0.5, 102), _n(69, 20.5, 0.5, 100), _n(67, 21, 0.5, 98), _n(65, 21.5, 0.5, 96), _n(64, 22, 1, 100), _n(60, 23, 1, 98),
                        _n(60, 24, 1, 100), _n(55, 25, 1, 94), _n(60, 26, 2, 104),
                        _n(60, 28, 1, 100), _n(55, 29, 1, 94), _n(60, 30, 2, 106),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(48, 0, 2, 80), _n(43, 2, 2, 78), _n(48, 4, 2, 80), _n(43, 6, 2, 78),
                        _n(48, 8, 2, 80), _n(43, 10, 2, 80), _n(48, 12, 2, 80), _n(43, 14, 2, 80),
                        _n(48, 16, 2, 82), _n(43, 18, 2, 80), _n(48, 20, 2, 82), _n(43, 22, 2, 80),
                        _n(48, 24, 2, 82), _n(43, 26, 2, 80), _n(48, 28, 4, 88),
                    ],
                },
            },
        },
    },
    {
        "id": "au-clair-de-la-lune",
        "label": "Au Clair de la Lune (French Lullaby - Gentle 3-Note Start)",
        "category": "Beginner Songbook",
        "difficulty": "easy",
        "session": {
            "title": "Au Clair de la Lune",
            "composer": "Traditional 18th-Century French Melody (Public Domain)",
            "bpm": 96,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "felt_piano",
                    "notes": [
                        _n(60, 0, 1, 94), _n(60, 1, 1, 92), _n(60, 2, 1, 94), _n(62, 3, 1, 96),
                        _n(64, 4, 2, 100), _n(62, 6, 2, 96),
                        _n(60, 8, 1, 96), _n(64, 9, 1, 100), _n(62, 10, 1, 96), _n(62, 11, 1, 94),
                        _n(60, 12, 4, 100),
                        _n(62, 16, 1, 96), _n(62, 17, 1, 94), _n(62, 18, 1, 96), _n(62, 19, 1, 94),
                        _n(57, 20, 2, 94), _n(57, 22, 2, 92),
                        _n(62, 24, 1, 98), _n(60, 25, 1, 96), _n(59, 26, 1, 94), _n(57, 27, 1, 92),
                        _n(55, 28, 4, 96),
                    ],
                },
                "chords": {
                    "patch": "felt_piano",
                    "notes": (
                        _chord([48, 52, 55], 0, 4, 70) + _chord([48, 52, 55], 4, 2, 70) + _chord([43, 50, 55], 6, 2, 70)
                        + _chord([48, 52, 55], 8, 2, 72) + _chord([43, 50, 55], 10, 2, 70) + _chord([48, 52, 55], 12, 4, 74)
                        + _chord([43, 50, 55], 16, 4, 70) + _chord([45, 52, 57], 20, 4, 70)
                        + _chord([38, 50, 54], 24, 4, 72) + _chord([43, 50, 55], 28, 4, 74)
                    ),
                },
            },
        },
    },

    # ---- 2. Classical & Folk Favorites (Medium) ----
    {
        "id": "minuet-in-g",
        "label": "Minuet in G Major, BWV Anh. 114 (Petzold / Bach Notebook)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Minuet in G Major (BWV Anh. 114)",
            "composer": "Christian Petzold / J.S. Bach Notebook (1725, Public Domain)",
            "bpm": 114,
            "meter": "3/4",
            "key": "G",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(74, 0.0, 1.0, 100), _n(67, 1.0, 0.5, 90), _n(69, 1.5, 0.5, 92), _n(71, 2.0, 0.5, 94), _n(72, 2.5, 0.5, 96),
                        _n(74, 3.0, 1.0, 100), _n(67, 4.0, 1.0, 90), _n(67, 5.0, 1.0, 88),
                        _n(76, 6.0, 1.0, 102), _n(72, 7.0, 0.5, 92), _n(74, 7.5, 0.5, 94), _n(76, 8.0, 0.5, 96), _n(78, 8.5, 0.5, 98),
                        _n(79, 9.0, 1.0, 104), _n(67, 10.0, 1.0, 90), _n(67, 11.0, 1.0, 88),
                        _n(72, 12.0, 1.0, 98), _n(74, 13.0, 0.5, 96), _n(72, 13.5, 0.5, 94), _n(71, 14.0, 0.5, 92), _n(69, 14.5, 0.5, 90),
                        _n(71, 15.0, 1.0, 98), _n(72, 16.0, 0.5, 94), _n(71, 16.5, 0.5, 92), _n(69, 17.0, 0.5, 90), _n(67, 17.5, 0.5, 88),
                        _n(66, 18.0, 1.0, 94), _n(67, 19.0, 0.5, 90), _n(69, 19.5, 0.5, 92), _n(71, 20.0, 0.5, 94), _n(67, 20.5, 0.5, 90),
                        _n(69, 21.0, 3.0, 100),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(55, 0, 2, 82), _n(57, 2, 1, 80), _n(59, 3, 3, 84),
                        _n(60, 6, 3, 84), _n(59, 9, 3, 84),
                        _n(57, 12, 3, 82), _n(55, 15, 3, 82),
                        _n(50, 18, 2, 82), _n(43, 20, 1, 80), _n(50, 21, 1, 86), _n(38, 22, 2, 86),
                    ],
                },
            },
        },
    },
    {
        "id": "canon-in-d",
        "label": "Canon in D (Pachelbel - Strings, Harp & Cello)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Canon in D Major",
            "composer": "Johann Pachelbel (Public Domain)",
            "bpm": 76,
            "meter": "4/4",
            "key": "D",
            "bars": 4,
            "tracks": {
                "lead": {
                    "patch": "solo_violin",
                    "notes": [
                        _n(78, 0, 2, 98), _n(76, 2, 2, 96), _n(74, 4, 2, 98), _n(73, 6, 2, 94),
                        _n(71, 8, 2, 96), _n(69, 10, 2, 94), _n(71, 12, 2, 98), _n(73, 14, 2, 100),
                    ],
                },
                "chords": {
                    "patch": "strings",
                    "notes": (
                        _chord([62, 66, 69], 0, 2, 74) + _chord([57, 61, 64], 2, 2, 74)
                        + _chord([59, 62, 66], 4, 2, 74) + _chord([54, 57, 61], 6, 2, 74)
                        + _chord([55, 59, 62], 8, 2, 76) + _chord([50, 54, 57], 10, 2, 74)
                        + _chord([55, 59, 62], 12, 2, 76) + _chord([57, 61, 64], 14, 2, 78)
                    ),
                },
                "counter": {
                    "patch": "harp",
                    "notes": [
                        _n(62, 0.0, 0.5, 78), _n(66, 0.5, 0.5, 76), _n(69, 1.0, 0.5, 78), _n(74, 1.5, 0.5, 80),
                        _n(57, 2.0, 0.5, 76), _n(61, 2.5, 0.5, 76), _n(64, 3.0, 0.5, 78), _n(69, 3.5, 0.5, 80),
                        _n(59, 4.0, 0.5, 76), _n(62, 4.5, 0.5, 76), _n(66, 5.0, 0.5, 78), _n(71, 5.5, 0.5, 80),
                        _n(54, 6.0, 0.5, 74), _n(57, 6.5, 0.5, 74), _n(61, 7.0, 0.5, 76), _n(66, 7.5, 0.5, 78),
                        _n(55, 8.0, 0.5, 76), _n(59, 8.5, 0.5, 76), _n(62, 9.0, 0.5, 78), _n(67, 9.5, 0.5, 80),
                        _n(50, 10.0, 0.5, 74), _n(54, 10.5, 0.5, 74), _n(57, 11.0, 0.5, 76), _n(62, 11.5, 0.5, 78),
                        _n(55, 12.0, 0.5, 78), _n(59, 12.5, 0.5, 78), _n(62, 13.0, 0.5, 80), _n(67, 13.5, 0.5, 82),
                        _n(57, 14.0, 0.5, 80), _n(61, 14.5, 0.5, 80), _n(64, 15.0, 0.5, 82), _n(69, 15.5, 0.5, 84),
                    ],
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [
                        _n(50, 0, 2, 90), _n(45, 2, 2, 88), _n(47, 4, 2, 88), _n(42, 6, 2, 86),
                        _n(43, 8, 2, 90), _n(38, 10, 2, 88), _n(43, 12, 2, 90), _n(45, 14, 2, 92),
                    ],
                },
            },
        },
    },
    {
        "id": "greensleeves-waltz",
        "label": "Greensleeves (Traditional 6/8 Compound Ballad)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Greensleeves",
            "composer": "Traditional English Melody (Public Domain)",
            "bpm": 96,
            "meter": "6/8",
            "key": "Am",
            "bars": 4,
            "tracks": {
                "lead": {
                    "patch": "nylon_guitar",
                    "notes": [
                        _n(69, 0.0, 1.0, 96), _n(72, 1.0, 0.5, 92), _n(74, 1.5, 0.75, 98), _n(76, 2.25, 0.25, 90), _n(74, 2.5, 0.5, 92),
                        _n(72, 3.0, 1.0, 96), _n(69, 4.0, 0.5, 88), _n(64, 4.5, 0.75, 90), _n(67, 5.25, 0.25, 86), _n(69, 5.5, 0.5, 92),
                        _n(71, 6.0, 1.0, 96), _n(67, 7.0, 0.5, 88), _n(67, 7.5, 0.75, 90), _n(66, 8.25, 0.25, 86), _n(67, 8.5, 0.5, 90),
                        _n(69, 9.0, 1.0, 98), _n(66, 10.0, 0.5, 88), _n(64, 10.5, 1.5, 94),
                    ],
                },
                "chords": {
                    "patch": "harp",
                    "notes": (
                        _chord([57, 60, 64], 0, 1.5, 74) + _chord([55, 59, 62], 1.5, 1.5, 74)
                        + _chord([57, 60, 64], 3.0, 3.0, 76)
                        + _chord([55, 59, 62], 6.0, 3.0, 74)
                        + _chord([52, 56, 59], 9.0, 3.0, 76)
                    ),
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [_n(45, 0, 1.5, 88), _n(43, 1.5, 1.5, 86), _n(45, 3.0, 3.0, 88), _n(43, 6.0, 3.0, 88), _n(40, 9.0, 3.0, 90)],
                },
            },
        },
    },
    {
        "id": "amazing-grace",
        "label": "Amazing Grace (1835 New Britain Hymn - 3/4 G Major)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Amazing Grace",
            "composer": "Traditional New Britain (1835, Public Domain)",
            "bpm": 88,
            "meter": "3/4",
            "key": "G",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(62, 2.0, 1.0, 92),
                        _n(67, 3.0, 2.0, 100), _n(71, 5.0, 0.5, 96), _n(67, 5.5, 0.5, 92),
                        _n(71, 6.0, 2.0, 102), _n(69, 8.0, 1.0, 96),
                        _n(67, 9.0, 2.0, 100), _n(64, 11.0, 1.0, 92),
                        _n(62, 12.0, 2.0, 96), _n(62, 14.0, 1.0, 92),
                        _n(67, 15.0, 2.0, 102), _n(71, 17.0, 0.5, 98), _n(67, 17.5, 0.5, 94),
                        _n(71, 18.0, 2.0, 104), _n(69, 20.0, 1.0, 98),
                        _n(74, 21.0, 3.0, 108),
                    ],
                },
                "chords": {
                    "patch": "strings",
                    "notes": (
                        _chord([55, 59, 62], 3, 3, 74) + _chord([55, 59, 62], 6, 3, 76)
                        + _chord([48, 52, 55], 9, 3, 74) + _chord([55, 59, 62], 12, 3, 74)
                        + _chord([55, 59, 62], 15, 3, 76) + _chord([52, 55, 59], 18, 3, 76)
                        + _chord([50, 54, 57, 62], 21, 3, 80)
                    ),
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [
                        _n(43, 3, 3, 86), _n(43, 6, 3, 86), _n(36, 9, 3, 86), _n(43, 12, 3, 86),
                        _n(43, 15, 3, 88), _n(40, 18, 3, 86), _n(38, 21, 3, 90),
                    ],
                },
            },
        },
    },
    {
        "id": "scarborough-fair",
        "label": "Scarborough Fair (Traditional Dorian Ballad - 3/4)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Scarborough Fair",
            "composer": "Traditional English Ballad (Public Domain)",
            "bpm": 102,
            "meter": "3/4",
            "key": "Am",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "flute",
                    "notes": [
                        _n(69, 0, 2, 96), _n(69, 2, 1, 92), _n(76, 3, 2, 102), _n(76, 5, 1, 96),
                        _n(71, 6, 1.5, 96), _n(72, 7.5, 0.5, 92), _n(71, 8, 1, 94), _n(69, 9, 3, 98),
                        _n(76, 12, 1, 98), _n(79, 13, 2, 104), _n(81, 15, 2, 106), _n(79, 17, 1, 100),
                        _n(76, 18, 1, 98), _n(78, 19, 1, 96), _n(74, 20, 1, 94), _n(76, 21, 3, 102),
                    ],
                },
                "chords": {
                    "patch": "harp",
                    "notes": (
                        _chord([57, 60, 64], 0, 6, 72) + _chord([55, 59, 62], 6, 3, 72) + _chord([57, 60, 64], 9, 3, 74)
                        + _chord([48, 55, 60], 12, 3, 74) + _chord([57, 60, 64], 15, 3, 76)
                        + _chord([50, 57, 62], 18, 3, 74) + _chord([52, 59, 64], 21, 3, 78)
                    ),
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [
                        _n(45, 0, 6, 86), _n(43, 6, 3, 84), _n(45, 9, 3, 86),
                        _n(48, 12, 3, 86), _n(45, 15, 3, 88), _n(50, 18, 3, 86), _n(40, 21, 3, 90),
                    ],
                },
            },
        },
    },
    {
        "id": "brahms-lullaby",
        "label": "Brahms' Lullaby / Wiegenlied (Op. 49 No. 4 - Gentle 3/4)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Wiegenlied (Brahms' Lullaby)",
            "composer": "Johannes Brahms (1868, Public Domain)",
            "bpm": 84,
            "meter": "3/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "felt_piano",
                    "notes": [
                        _n(64, 2.0, 0.5, 88), _n(64, 2.5, 0.5, 88),
                        _n(67, 3.0, 2.0, 96), _n(64, 5.0, 0.5, 88), _n(64, 5.5, 0.5, 88),
                        _n(67, 6.0, 2.0, 96), _n(64, 8.0, 0.5, 90), _n(67, 8.5, 0.5, 92),
                        _n(72, 9.0, 1.0, 100), _n(71, 10.0, 1.5, 98), _n(69, 11.5, 0.5, 92),
                        _n(69, 12.0, 1.0, 96), _n(67, 13.0, 1.0, 94), _n(62, 14.0, 0.5, 88), _n(64, 14.5, 0.5, 90),
                        _n(65, 15.0, 1.0, 96), _n(62, 16.0, 1.0, 92), _n(62, 17.0, 0.5, 88), _n(64, 17.5, 0.5, 90),
                        _n(65, 18.0, 2.0, 98), _n(62, 20.0, 0.5, 90), _n(65, 20.5, 0.5, 94),
                        _n(71, 21.0, 0.5, 98), _n(69, 21.5, 0.5, 96), _n(67, 22.0, 1.0, 96), _n(71, 23.0, 1.0, 98),
                    ],
                },
                "bass": {
                    "patch": "felt_piano",
                    "notes": [
                        _n(48, 3, 1, 78), _n(55, 4, 2, 72), _n(48, 6, 1, 78), _n(55, 7, 2, 72),
                        _n(48, 9, 1, 78), _n(53, 10, 2, 74), _n(48, 12, 1, 78), _n(55, 13, 2, 72),
                        _n(43, 15, 1, 78), _n(55, 16, 2, 72), _n(43, 18, 1, 78), _n(55, 19, 2, 72),
                        _n(43, 21, 1, 78), _n(48, 22, 2, 80),
                    ],
                },
            },
        },
    },
    {
        "id": "gymnopedie-no-1",
        "label": "Gymnopedie No. 1 (Erik Satie 1888 - Dreamy Grand Piano)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Gymnopedie No. 1",
            "composer": "Erik Satie (1888, Public Domain)",
            "bpm": 72,
            "meter": "3/4",
            "key": "D",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "felt_piano",
                    "notes": [
                        _n(78, 7, 1, 92), _n(81, 8, 1, 96), _n(79, 9, 1, 94), _n(78, 10, 1, 92), _n(73, 11, 1, 88),
                        _n(71, 12, 1, 90), _n(73, 13, 1, 92), _n(74, 14, 1, 94), _n(69, 15, 3, 96),
                        _n(66, 18, 6, 94),
                    ],
                },
                "chords": {
                    "patch": "felt_piano",
                    "notes": (
                        _chord([59, 62, 66], 1, 2, 72) + _chord([57, 61, 66], 4, 2, 72)
                        + _chord([59, 62, 66], 7, 2, 72) + _chord([57, 61, 66], 10, 2, 72)
                        + _chord([59, 62, 66], 13, 2, 72) + _chord([57, 61, 66], 16, 2, 72)
                        + _chord([59, 62, 66], 19, 2, 72) + _chord([57, 61, 66], 22, 2, 72)
                    ),
                },
                "bass": {
                    "patch": "felt_piano",
                    "notes": [
                        _n(43, 0, 3, 80), _n(38, 3, 3, 80), _n(43, 6, 3, 80), _n(38, 9, 3, 80),
                        _n(43, 12, 3, 80), _n(38, 15, 3, 80), _n(43, 18, 3, 80), _n(38, 21, 3, 82),
                    ],
                },
            },
        },
    },
    {
        "id": "korobeiniki-folk",
        "label": "Korobeiniki (1861 Folk Dance - Upbeat Arcade Melody)",
        "category": "Classical & Folk Favorites",
        "difficulty": "medium",
        "session": {
            "title": "Korobeiniki (1861 Folk Dance)",
            "composer": "Traditional 1861 Folk Song (Public Domain)",
            "bpm": 134,
            "meter": "4/4",
            "key": "Am",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(76, 0.0, 1.0, 104), _n(71, 1.0, 0.5, 96), _n(72, 1.5, 0.5, 98), _n(74, 2.0, 1.0, 102), _n(72, 3.0, 0.5, 96), _n(71, 3.5, 0.5, 94),
                        _n(69, 4.0, 1.0, 102), _n(69, 5.0, 0.5, 96), _n(72, 5.5, 0.5, 98), _n(76, 6.0, 1.0, 106), _n(74, 7.0, 0.5, 100), _n(72, 7.5, 0.5, 96),
                        _n(71, 8.0, 1.5, 102), _n(72, 9.5, 0.5, 96), _n(74, 10.0, 1.0, 102), _n(76, 11.0, 1.0, 104),
                        _n(72, 12.0, 1.0, 100), _n(69, 13.0, 1.0, 98), _n(69, 14.0, 2.0, 102),
                        _n(74, 16.5, 1.0, 104), _n(77, 17.5, 0.5, 102), _n(81, 18.0, 1.0, 108), _n(79, 19.0, 0.5, 104), _n(77, 19.5, 0.5, 100),
                        _n(76, 20.0, 1.5, 104), _n(72, 21.5, 0.5, 98), _n(76, 22.0, 1.0, 104), _n(74, 23.0, 0.5, 100), _n(72, 23.5, 0.5, 96),
                        _n(71, 24.0, 1.0, 102), _n(71, 25.0, 0.5, 96), _n(72, 25.5, 0.5, 98), _n(74, 26.0, 1.0, 102), _n(76, 27.0, 1.0, 104),
                        _n(72, 28.0, 1.0, 100), _n(69, 29.0, 1.0, 98), _n(69, 30.0, 2.0, 106),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(40, 0, 1, 88), _n(52, 1, 1, 78), _n(40, 2, 1, 86), _n(52, 3, 1, 78),
                        _n(45, 4, 1, 88), _n(57, 5, 1, 78), _n(45, 6, 1, 86), _n(57, 7, 1, 78),
                        _n(44, 8, 1, 88), _n(52, 9, 1, 78), _n(40, 10, 1, 86), _n(52, 11, 1, 78),
                        _n(45, 12, 1, 88), _n(57, 13, 1, 78), _n(45, 14, 2, 88),
                        _n(38, 16, 1, 90), _n(50, 17, 1, 78), _n(38, 18, 1, 88), _n(50, 19, 1, 78),
                        _n(36, 20, 1, 90), _n(48, 21, 1, 78), _n(36, 22, 1, 88), _n(48, 23, 1, 78),
                        _n(40, 24, 1, 88), _n(52, 25, 1, 78), _n(40, 26, 1, 86), _n(52, 27, 1, 78),
                        _n(45, 28, 1, 90), _n(52, 29, 1, 82), _n(45, 30, 2, 94),
                    ],
                },
            },
        },
    },

    # ---- 3. Piano Showstoppers (Pro) ----
    {
        "id": "fur-elise",
        "label": "Fur Elise (Beethoven - 3/4 Solo Grand Piano)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "Fur Elise (Opening Theme)",
            "composer": "Ludwig van Beethoven (Public Domain)",
            "bpm": 126,
            "meter": "3/4",
            "key": "Am",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(76, 2.0, 0.5, 92), _n(75, 2.5, 0.5, 90),
                        _n(76, 3.0, 0.5, 96), _n(75, 3.5, 0.5, 92), _n(76, 4.0, 0.5, 96), _n(71, 4.5, 0.5, 94), _n(74, 5.0, 0.5, 96), _n(72, 5.5, 0.5, 94),
                        _n(69, 6.0, 1.5, 100), _n(60, 8.0, 0.5, 86), _n(64, 8.5, 0.5, 90),
                        _n(69, 9.0, 0.5, 96), _n(71, 9.5, 1.5, 100), _n(64, 11.0, 0.5, 88), _n(68, 11.5, 0.5, 92),
                        _n(71, 12.0, 0.5, 96), _n(72, 12.5, 1.5, 100), _n(64, 14.0, 0.5, 86), _n(76, 14.5, 0.5, 92),
                        _n(75, 15.0, 0.5, 92), _n(76, 15.5, 0.5, 96), _n(75, 16.0, 0.5, 92), _n(76, 16.5, 0.5, 96), _n(71, 17.0, 0.5, 94), _n(74, 17.5, 0.5, 96),
                        _n(72, 18.0, 0.5, 94), _n(69, 18.5, 1.5, 100), _n(60, 20.0, 0.5, 88), _n(64, 20.5, 0.5, 90),
                        _n(69, 21.0, 0.5, 96), _n(71, 21.5, 0.5, 98), _n(64, 22.0, 0.5, 90), _n(72, 22.5, 0.5, 96), _n(71, 23.0, 0.5, 94), _n(69, 23.5, 0.5, 102),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(45, 6.0, 0.5, 80), _n(52, 6.5, 0.5, 76), _n(57, 7.0, 1.0, 78),
                        _n(40, 9.5, 0.5, 80), _n(52, 10.0, 0.5, 76), _n(56, 10.5, 1.0, 78),
                        _n(45, 12.5, 0.5, 80), _n(52, 13.0, 0.5, 76), _n(57, 13.5, 1.0, 78),
                        _n(45, 18.5, 0.5, 80), _n(52, 19.0, 0.5, 76), _n(57, 19.5, 1.0, 78),
                        _n(40, 21.5, 0.5, 80), _n(52, 22.0, 0.5, 78), _n(45, 23.0, 1.0, 86),
                    ],
                },
            },
        },
    },
    {
        "id": "entertainer-rag",
        "label": "The Entertainer (Scott Joplin 1902 - Classic Piano Ragtime)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "The Entertainer (Opening Rag)",
            "composer": "Scott Joplin (1902, Public Domain)",
            "bpm": 106,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(74, 0.0, 0.5, 100), _n(76, 0.5, 0.5, 102), _n(72, 1.0, 0.5, 98), _n(69, 1.5, 1.0, 102), _n(71, 2.5, 0.5, 98), _n(67, 3.0, 1.0, 100),
                        _n(62, 4.0, 0.5, 98), _n(64, 4.5, 0.5, 100), _n(60, 5.0, 0.5, 96), _n(57, 5.5, 1.0, 98), _n(59, 6.5, 0.5, 96), _n(55, 7.0, 0.5, 98),
                        _n(62, 7.5, 0.25, 94), _n(63, 7.75, 0.25, 98),
                        _n(64, 8.0, 0.5, 102), _n(72, 8.5, 1.0, 106), _n(64, 9.5, 0.5, 96), _n(72, 10.0, 1.0, 104), _n(64, 11.0, 0.5, 96),
                        _n(72, 11.5, 2.5, 106),
                        _n(72, 14.5, 0.5, 100), _n(74, 15.0, 0.5, 102), _n(75, 15.5, 0.5, 104),
                        _n(76, 16.0, 0.5, 106), _n(72, 16.5, 0.5, 100), _n(74, 17.0, 0.5, 102), _n(76, 17.5, 1.0, 106), _n(71, 18.5, 0.5, 98), _n(74, 19.0, 1.0, 102),
                        _n(72, 20.0, 3.0, 106), _n(62, 23.5, 0.25, 94), _n(63, 23.75, 0.25, 98),
                        _n(64, 24.0, 0.5, 102), _n(72, 24.5, 1.0, 106), _n(64, 25.5, 0.5, 96), _n(72, 26.0, 1.0, 104), _n(64, 27.0, 0.5, 96),
                        _n(72, 27.5, 4.5, 108),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(50, 0.0, 0.5, 84), _n(52, 0.5, 0.5, 84), _n(48, 1.0, 0.5, 82), _n(45, 1.5, 1.0, 84), _n(47, 2.5, 0.5, 82), _n(43, 3.0, 1.0, 84),
                        _n(38, 4.0, 0.5, 84), _n(40, 4.5, 0.5, 84), _n(36, 5.0, 0.5, 82), _n(33, 5.5, 1.0, 84), _n(35, 6.5, 0.5, 82), _n(31, 7.0, 1.0, 86),
                        _n(36, 8, 1, 88), _n(52, 9, 1, 78), _n(36, 10, 1, 86), _n(52, 11, 1, 78),
                        _n(41, 12, 1, 88), _n(53, 13, 1, 78), _n(36, 14, 2, 86),
                        _n(36, 16, 1, 88), _n(52, 17, 1, 78), _n(43, 18, 1, 88), _n(53, 19, 1, 78),
                        _n(36, 20, 1, 88), _n(52, 21, 1, 78), _n(36, 22, 2, 88),
                        _n(36, 24, 1, 88), _n(52, 25, 1, 78), _n(36, 26, 1, 86), _n(52, 27, 1, 78),
                        _n(41, 28, 1, 88), _n(43, 29, 1, 86), _n(36, 30, 2, 92),
                    ],
                },
            },
        },
    },
    {
        "id": "prelude-in-c",
        "label": "Prelude in C Major, BWV 846 (J.S. Bach - 16th-Note Light Cascade)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "Prelude in C Major (BWV 846)",
            "composer": "Johann Sebastian Bach (1722, Public Domain)",
            "bpm": 88,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "tracks": {
                "lead": {"patch": "piano", "notes": _PRELUDE_RH},
                "bass": {"patch": "piano", "notes": _PRELUDE_LH},
            },
        },
    },
    {
        "id": "moonlight-sonata",
        "label": "Moonlight Sonata 1st Mvt (Beethoven - Hypnotic C#m Adagio)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "Moonlight Sonata (Op. 27 No. 2, Adagio)",
            "composer": "Ludwig van Beethoven (1801, Public Domain)",
            "bpm": 58,
            "meter": "12/8",
            "key": "C#m",
            "bars": 6,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        # Bar 1-4 flowing C#m broken-chord ostinato (12 eighth-pulses = 6q per 12/8 bar) + Bar 5-6 G#4 entrance
                        *[
                            _n(p, bar_q + beat_i * 0.5, 0.48, 76 + (beat_i % 3) * 3)
                            for bar_q, tri in [
                                (0.0, [56, 61, 64]),
                                (6.0, [56, 61, 64]),
                                (12.0, [57, 61, 64]),
                                (18.0, [56, 60, 63]),
                            ]
                            for beat_i, p in enumerate(tri * 4)
                        ],
                        _n(68, 25.5, 1.125, 102), _n(68, 26.625, 0.375, 94), _n(68, 27.0, 3.0, 104),
                        _n(68, 30.0, 4.5, 104), _n(69, 34.5, 1.5, 100),
                    ],
                },
                "chords": {
                    "patch": "piano",
                    "notes": [
                        *[
                            _n(p, bar_q + beat_i * 0.5, 0.48, 72)
                            for bar_q, tri in [(24.0, [56, 61, 64]), (30.0, [56, 62, 66])]
                            for beat_i, p in enumerate(tri * 4)
                        ],
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(37, 0.0, 6.0, 86), _n(35, 6.0, 6.0, 84), _n(33, 12.0, 3.0, 84), _n(30, 15.0, 3.0, 84),
                        _n(32, 18.0, 6.0, 86), _n(37, 24.0, 6.0, 88), _n(35, 30.0, 6.0, 86),
                    ],
                },
            },
        },
    },
    {
        "id": "turkish-march",
        "label": "Rondo Alla Turca / Turkish March (Mozart - Fast Finger Run)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "Rondo Alla Turca (Turkish March)",
            "composer": "Wolfgang Amadeus Mozart (1783, Public Domain)",
            "bpm": 122,
            "meter": "2/4",
            "key": "Am",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(71, 0.0, 0.25, 96), _n(69, 0.25, 0.25, 94), _n(68, 0.5, 0.25, 94), _n(69, 0.75, 0.25, 98),
                        _n(72, 1.0, 1.0, 104),
                        _n(74, 2.0, 0.25, 98), _n(72, 2.25, 0.25, 96), _n(71, 2.5, 0.25, 96), _n(72, 2.75, 0.25, 100),
                        _n(76, 3.0, 1.0, 106),
                        _n(77, 4.0, 0.25, 100), _n(76, 4.25, 0.25, 98), _n(75, 4.5, 0.25, 98), _n(76, 4.75, 0.25, 102),
                        _n(83, 5.0, 0.25, 104), _n(81, 5.25, 0.25, 100), _n(80, 5.5, 0.25, 100), _n(81, 5.75, 0.25, 104),
                        _n(83, 6.0, 0.25, 104), _n(81, 6.25, 0.25, 100), _n(80, 6.5, 0.25, 100), _n(81, 6.75, 0.25, 104),
                        _n(84, 7.0, 1.0, 108),
                        _n(81, 8.0, 0.5, 102), _n(84, 8.5, 0.5, 106),
                        _n(79, 9.0, 0.5, 100), _n(81, 9.5, 0.5, 102), _n(78, 10.0, 0.5, 98), _n(79, 10.5, 0.5, 100),
                        _n(81, 11.0, 0.5, 102), _n(79, 11.5, 0.5, 100), _n(78, 12.0, 0.5, 98), _n(79, 12.5, 0.5, 100),
                        _n(76, 13.0, 1.0, 104), _n(69, 14.0, 2.0, 106),
                    ],
                },
                "bass": {
                    "patch": "piano",
                    "notes": [
                        _n(45, 1.0, 0.5, 84), _n(57, 1.5, 0.5, 78),
                        _n(45, 3.0, 0.5, 84), _n(57, 3.5, 0.5, 78),
                        _n(45, 5.0, 0.5, 84), _n(57, 5.5, 0.5, 78),
                        _n(45, 7.0, 0.5, 86), _n(57, 7.5, 0.5, 80),
                        _n(41, 8.0, 0.5, 86), _n(53, 8.5, 0.5, 78),
                        _n(43, 9.0, 0.5, 86), _n(55, 9.5, 0.5, 78), _n(40, 10.0, 1.0, 86),
                        _n(45, 11.0, 0.5, 86), _n(43, 11.5, 0.5, 84), _n(42, 12.0, 1.0, 84),
                        _n(40, 13.0, 1.0, 88), _n(45, 14.0, 2.0, 92),
                    ],
                },
            },
        },
    },
    {
        "id": "hall-of-mountain-king",
        "label": "In the Hall of the Mountain King (Grieg 1875 - Dramatic Build)",
        "category": "Piano Showstoppers",
        "difficulty": "pro",
        "session": {
            "title": "In the Hall of the Mountain King",
            "composer": "Edvard Grieg (1875, Public Domain)",
            "bpm": 124,
            "meter": "4/4",
            "key": "Bm",
            "bars": 8,
            "tracks": {
                "lead": {
                    "patch": "piano",
                    "notes": [
                        _n(59, 0.0, 0.5, 84), _n(61, 0.5, 0.5, 86), _n(62, 1.0, 0.5, 88), _n(64, 1.5, 0.5, 90),
                        _n(66, 2.0, 0.5, 94), _n(62, 2.5, 0.5, 90), _n(66, 3.0, 1.0, 98),
                        _n(65, 4.0, 0.5, 94), _n(61, 4.5, 0.5, 90), _n(65, 5.0, 1.0, 98),
                        _n(64, 6.0, 0.5, 94), _n(60, 6.5, 0.5, 90), _n(64, 7.0, 1.0, 98),
                        _n(59, 8.0, 0.5, 90), _n(61, 8.5, 0.5, 92), _n(62, 9.0, 0.5, 94), _n(64, 9.5, 0.5, 96),
                        _n(66, 10.0, 0.5, 100), _n(62, 10.5, 0.5, 96), _n(66, 11.0, 0.5, 102), _n(71, 11.5, 0.5, 106),
                        _n(69, 12.0, 0.5, 104), _n(66, 12.5, 0.5, 100), _n(62, 13.0, 0.5, 98), _n(66, 13.5, 0.5, 102),
                        _n(69, 14.0, 2.0, 108),
                        _n(71, 16.0, 0.5, 98), _n(73, 16.5, 0.5, 100), _n(74, 17.0, 0.5, 102), _n(76, 17.5, 0.5, 104),
                        _n(78, 18.0, 0.5, 106), _n(74, 18.5, 0.5, 102), _n(78, 19.0, 1.0, 108),
                        _n(77, 20.0, 0.5, 106), _n(73, 20.5, 0.5, 102), _n(77, 21.0, 1.0, 108),
                        _n(76, 22.0, 0.5, 106), _n(72, 22.5, 0.5, 102), _n(76, 23.0, 1.0, 108),
                        _n(71, 24.0, 0.5, 102), _n(73, 24.5, 0.5, 104), _n(74, 25.0, 0.5, 106), _n(76, 25.5, 0.5, 108),
                        _n(78, 26.0, 0.5, 110), _n(74, 26.5, 0.5, 106), _n(78, 27.0, 1.0, 112),
                        _n(77, 28.0, 0.5, 108), _n(73, 28.5, 0.5, 104), _n(77, 29.0, 1.0, 110),
                        _n(78, 30.0, 2.0, 114),
                    ],
                },
                "bass": {
                    "patch": "cello_bass",
                    "notes": [
                        _n(35, 0, 1, 82), _n(42, 1, 1, 78), _n(35, 2, 1, 82), _n(42, 3, 1, 78),
                        _n(35, 4, 1, 82), _n(41, 5, 1, 78), _n(35, 6, 1, 82), _n(40, 7, 1, 78),
                        _n(35, 8, 1, 84), _n(42, 9, 1, 80), _n(35, 10, 1, 84), _n(42, 11, 1, 82),
                        _n(38, 12, 1, 86), _n(45, 13, 1, 82), _n(38, 14, 2, 88),
                        _n(35, 16, 1, 92), _n(42, 17, 1, 88), _n(35, 18, 1, 92), _n(42, 19, 1, 88),
                        _n(35, 20, 1, 92), _n(41, 21, 1, 88), _n(35, 22, 1, 92), _n(40, 23, 1, 88),
                        _n(35, 24, 1, 94), _n(42, 25, 1, 90), _n(35, 26, 1, 94), _n(42, 27, 1, 90),
                        _n(37, 28, 1, 94), _n(41, 29, 1, 92), _n(42, 30, 2, 98),
                    ],
                },
            },
        },
    },

    # ---- 4. Studio Grooves & Blues ----
    {
        "id": "boogie-blues-shuffle",
        "label": "Suitcase Blues Boogie (C Blues Riff & Walking Bass)",
        "category": "Studio Grooves & Blues",
        "difficulty": "medium",
        "session": {
            "title": "Suitcase Blues Boogie",
            "composer": "eleMusic Free MIDI Studio",
            "bpm": 114,
            "meter": "4/4",
            "key": "C",
            "bars": 8,
            "quantize": {"grid": "16", "strength": 1.0, "swing": 0.58},
            "tracks": {
                "lead": {
                    "patch": "rhodes",
                    "notes": [
                        _n(72, 0.0, 0.5, 102), _n(75, 0.5, 0.5, 100), _n(76, 1.0, 0.5, 104), _n(79, 1.5, 1.0, 106), _n(76, 2.5, 0.5, 98), _n(72, 3.0, 1.0, 100),
                        _n(72, 4.0, 0.5, 100), _n(75, 4.5, 0.5, 98), _n(76, 5.0, 0.5, 102), _n(72, 5.5, 1.5, 102),
                        _n(77, 8.0, 0.5, 104), _n(80, 8.5, 0.5, 102), _n(81, 9.0, 0.5, 106), _n(84, 9.5, 1.0, 108), _n(81, 10.5, 0.5, 100), _n(77, 11.0, 1.0, 102),
                        _n(72, 12.0, 0.5, 102), _n(75, 12.5, 0.5, 100), _n(76, 13.0, 0.5, 104), _n(72, 13.5, 1.5, 102),
                        _n(79, 16.0, 1.0, 106), _n(78, 17.0, 0.5, 100), _n(77, 17.5, 0.5, 102), _n(75, 18.0, 1.0, 102), _n(72, 19.0, 1.0, 100),
                        _n(77, 20.0, 1.0, 104), _n(75, 21.0, 1.0, 100), _n(72, 22.0, 1.0, 102), _n(70, 23.0, 1.0, 98),
                        _n(72, 24.0, 0.5, 102), _n(75, 24.5, 0.5, 100), _n(76, 25.0, 0.5, 104), _n(79, 25.5, 1.5, 106),
                        _n(74, 28.0, 1.0, 102), _n(75, 29.0, 0.5, 100), _n(76, 29.5, 0.5, 104), _n(72, 30.0, 2.0, 108),
                    ],
                },
                "bass": {
                    "patch": "upright_bass",
                    "notes": [
                        _n(36, 0, 1, 94), _n(40, 1, 1, 90), _n(43, 2, 1, 92), _n(45, 3, 1, 90),
                        _n(46, 4, 1, 92), _n(45, 5, 1, 90), _n(43, 6, 1, 90), _n(40, 7, 1, 88),
                        _n(41, 8, 1, 94), _n(45, 9, 1, 90), _n(48, 10, 1, 92), _n(50, 11, 1, 90),
                        _n(36, 12, 1, 94), _n(40, 13, 1, 90), _n(43, 14, 1, 92), _n(46, 15, 1, 90),
                        _n(43, 16, 1, 96), _n(47, 17, 1, 90), _n(50, 18, 1, 92), _n(47, 19, 1, 90),
                        _n(41, 20, 1, 94), _n(45, 21, 1, 90), _n(48, 22, 1, 92), _n(45, 23, 1, 90),
                        _n(36, 24, 1, 94), _n(40, 25, 1, 90), _n(43, 26, 1, 92), _n(45, 27, 1, 90),
                        _n(43, 28, 1, 96), _n(41, 29, 1, 92), _n(36, 30, 2, 98),
                    ],
                },
                "perc": {
                    "patch": "studio_perc",
                    "notes": (
                        [_n(36, b * 2.0, 0.25, 104) for b in range(16)]
                        + [_n(38, b * 2.0 + 1.0, 0.25, 98) for b in range(16)]
                        + [_n(42, b * 1.0, 0.25, 76) for b in range(32)]
                    ),
                },
            },
        },
    },
    {
        "id": "neo-soul-rhodes",
        "label": "Neo-Soul Rhodes & Swung Pocket (Multi-Track Groove)",
        "category": "Studio Grooves & Blues",
        "difficulty": "medium",
        "session": {
            "title": "Midnight Rhodes Pocket",
            "composer": "eleMusic Free MIDI Studio",
            "bpm": 92,
            "meter": "4/4",
            "key": "Fm",
            "bars": 4,
            "quantize": {"grid": "16", "strength": 1.0, "swing": 0.58},
            "tracks": {
                "lead": {
                    "patch": "flute",
                    "notes": [
                        _n(72, 0.5, 1.0, 94), _n(75, 1.5, 0.5, 90), _n(77, 2.0, 1.5, 98),
                        _n(75, 4.5, 1.0, 92), _n(72, 5.5, 0.5, 88), _n(70, 6.0, 1.5, 94),
                        _n(68, 8.5, 1.0, 92), _n(70, 9.5, 0.5, 90), _n(72, 10.0, 1.5, 98),
                        _n(75, 12.0, 1.0, 96), _n(72, 13.0, 1.0, 92), _n(68, 14.0, 1.75, 90),
                    ],
                },
                "chords": {
                    "patch": "rhodes",
                    "notes": (
                        _chord([53, 56, 60, 63, 67], 0, 3.5, 82)
                        + _chord([51, 55, 58, 62], 4, 3.5, 80)
                        + _chord([56, 60, 63, 67], 8, 3.5, 82)
                        + _chord([55, 58, 63, 67], 12, 3.5, 82)
                    ),
                },
                "bass": {
                    "patch": "electric_bass",
                    "notes": [
                        _n(41, 0, 1.5, 96), _n(48, 1.5, 0.5, 84), _n(41, 2.0, 1.5, 92),
                        _n(39, 4, 1.5, 94), _n(46, 5.5, 0.5, 84), _n(39, 6.0, 1.5, 90),
                        _n(44, 8, 1.5, 96), _n(51, 9.5, 0.5, 86), _n(44, 10.0, 1.5, 92),
                        _n(43, 12, 1.5, 94), _n(36, 14.0, 1.75, 96),
                    ],
                },
                "perc": {
                    "patch": "studio_perc",
                    "notes": [
                        _n(36, 0.0, 0.25, 106), _n(42, 0.5, 0.25, 74), _n(37, 1.0, 0.25, 96), _n(42, 1.5, 0.25, 70),
                        _n(36, 2.5, 0.25, 98), _n(37, 3.0, 0.25, 98), _n(82, 3.5, 0.25, 72),
                        _n(36, 4.0, 0.25, 106), _n(42, 4.5, 0.25, 74), _n(37, 5.0, 0.25, 96), _n(42, 5.5, 0.25, 70),
                        _n(36, 6.5, 0.25, 98), _n(37, 7.0, 0.25, 98), _n(82, 7.5, 0.25, 72),
                        _n(36, 8.0, 0.25, 106), _n(42, 8.5, 0.25, 74), _n(37, 9.0, 0.25, 96), _n(42, 9.5, 0.25, 70),
                        _n(36, 10.5, 0.25, 98), _n(37, 11.0, 0.25, 98), _n(82, 11.5, 0.25, 72),
                        _n(36, 12.0, 0.25, 106), _n(42, 12.5, 0.25, 74), _n(37, 13.0, 0.25, 96), _n(36, 13.75, 0.25, 90),
                        _n(37, 15.0, 0.25, 102), _n(82, 15.5, 0.25, 78),
                    ],
                },
            },
        },
    },
    {
        "id": "synthwave-horizon",
        "label": "Analog Synthwave Arpeggio & Sub Bass (118 BPM)",
        "category": "Studio Grooves & Blues",
        "difficulty": "medium",
        "session": {
            "title": "Neon Horizon",
            "composer": "eleMusic Free MIDI Studio",
            "bpm": 118,
            "meter": "4/4",
            "key": "Am",
            "bars": 4,
            "tracks": {
                "lead": {
                    "patch": "synth",
                    "synth": {"macro": "warm_analog", "cutoff": 68, "reso": 26, "attack": 8, "release": 36, "detune": 32},
                    "notes": [
                        _n(76, 0, 1.5, 102), _n(74, 1.5, 0.5, 94), _n(72, 2.0, 2.0, 100),
                        _n(74, 4, 1.5, 100), _n(72, 5.5, 0.5, 92), _n(71, 6.0, 2.0, 96),
                        _n(72, 8, 1.5, 102), _n(76, 9.5, 0.5, 98), _n(79, 10.0, 2.0, 108),
                        _n(76, 12, 1.5, 102), _n(74, 13.5, 0.5, 96), _n(71, 14.0, 2.0, 98),
                    ],
                },
                "chords": {
                    "patch": "pad",
                    "synth": {"macro": "lush_pad", "cutoff": 54, "reso": 18, "attack": 55, "release": 72, "detune": 48},
                    "notes": (
                        _chord([57, 60, 64, 69], 0, 4, 76)
                        + _chord([53, 57, 60, 65], 4, 4, 76)
                        + _chord([48, 55, 60, 64], 8, 4, 78)
                        + _chord([55, 59, 62, 67], 12, 4, 78)
                    ),
                },
                "counter": {
                    "patch": "synth",
                    "synth": {"macro": "plucky_arp", "cutoff": 70, "reso": 40, "attack": 2, "release": 14, "detune": 18},
                    "notes": (
                        ME.expand_arpeggio_notes([57, 60, 64], start_q=0, dur_q=4, pattern="updown", rate="16", octaves=2, velocity=82)
                        + ME.expand_arpeggio_notes([53, 57, 60], start_q=4, dur_q=4, pattern="updown", rate="16", octaves=2, velocity=82)
                        + ME.expand_arpeggio_notes([48, 52, 55], start_q=8, dur_q=4, pattern="updown", rate="16", octaves=2, velocity=84)
                        + ME.expand_arpeggio_notes([55, 59, 62], start_q=12, dur_q=4, pattern="updown", rate="16", octaves=2, velocity=84)
                    ),
                },
                "bass": {
                    "patch": "synth_bass",
                    "notes": (
                        [_n(45, i * 0.5, 0.42, 98) for i in range(8)]
                        + [_n(41, 4 + i * 0.5, 0.42, 98) for i in range(8)]
                        + [_n(36, 8 + i * 0.5, 0.42, 100) for i in range(8)]
                        + [_n(43, 12 + i * 0.5, 0.42, 100) for i in range(8)]
                    ),
                },
                "perc": {
                    "patch": "studio_perc",
                    "notes": (
                        [_n(36, b * 1.0, 0.25, 112) for b in range(16)]
                        + [_n(38, b, 0.25, 108) for b in (1, 3, 5, 7, 9, 11, 13, 15)]
                        + [_n(42, b * 0.5 + 0.5, 0.2, 82) for b in range(16)]
                    ),
                },
            },
        },
    },
]

DIFFICULTY_BADGES = {
    "easy": "Easy",
    "medium": "Medium",
    "pro": "Pro",
}


def list_templates() -> list[dict]:
    out = []
    for row in RAW_TEMPLATES:
        norm = ME.normalize_session(row["session"])
        diff = str(row.get("difficulty") or "medium").lower()
        out.append({
            "id": row["id"],
            "label": row["label"],
            "category": row["category"],
            "difficulty": diff,
            "difficulty_badge": DIFFICULTY_BADGES.get(diff, "Medium"),
            "title": norm["title"],
            "composer": norm["composer"],
            "bpm": norm["bpm"],
            "meter": norm["meter"],
            "key": norm["key"],
            "bars": norm["bars"],
            "total_notes": norm["stats"]["total_notes"],
        })
    return out


def get_template(template_id: str) -> dict | None:
    tid = str(template_id or "").strip().lower()
    for row in RAW_TEMPLATES:
        if row["id"] == tid:
            norm = ME.normalize_session(row["session"])
            chords_ev, _ = ME.extract_session_harmony(norm)
            diff = str(row.get("difficulty") or "medium").lower()
            return {
                "id": row["id"],
                "label": row["label"],
                "category": row["category"],
                "difficulty": diff,
                "difficulty_badge": DIFFICULTY_BADGES.get(diff, "Medium"),
                "session": norm,
                "detected_chords": [{"onset_q": float(w), "symbol": sym} for w, sym in chords_ev],
            }
    return None
