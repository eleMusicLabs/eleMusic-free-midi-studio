"""Curated public-domain classical & original studio starter arrangements for eleMusic Free MIDI Studio."""
from __future__ import annotations

from . import midi_engine as ME


def _n(midi: int, onset_q: float, dur_q: float, vel: int = 96) -> dict:
    return {"midi": midi, "raw_onset_q": onset_q, "raw_dur_q": dur_q, "raw_velocity": vel}


def _chord(pitches: list[int], onset_q: float, dur_q: float, vel: int = 80) -> list[dict]:
    return [_n(p, onset_q, dur_q, vel) for p in pitches]


RAW_TEMPLATES: list[dict] = [
    {
        "id": "ode-to-joy",
        "label": "Ode to Joy (Beethoven - Grand Piano & Strings)",
        "category": "Classical Public Domain",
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
        "id": "fur-elise",
        "label": "Fur Elise (Beethoven - 3/4 Solo Grand Piano)",
        "category": "Classical Public Domain",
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
        "id": "canon-in-d",
        "label": "Canon in D (Pachelbel - Strings, Harp & Cello)",
        "category": "Classical Public Domain",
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
        "id": "neo-soul-rhodes",
        "label": "Neo-Soul Rhodes & Swung Pocket (Multi-Track Groove)",
        "category": "Studio Multi-Track",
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
        "category": "Studio Multi-Track",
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
    {
        "id": "greensleeves-waltz",
        "label": "Greensleeves (Traditional 6/8 Compound Ballad)",
        "category": "Classical Public Domain",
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
]


def list_templates() -> list[dict]:
    out = []
    for row in RAW_TEMPLATES:
        norm = ME.normalize_session(row["session"])
        out.append({
            "id": row["id"],
            "label": row["label"],
            "category": row["category"],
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
            return {
                "id": row["id"],
                "label": row["label"],
                "category": row["category"],
                "session": norm,
                "detected_chords": [{"onset_q": float(w), "symbol": sym} for w, sym in chords_ev],
            }
    return None
