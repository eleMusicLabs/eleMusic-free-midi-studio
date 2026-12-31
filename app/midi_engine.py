"""eleMusic Free MIDI Studio symbolic engine (100% deterministic Python stdlib, zero AI)."""
from __future__ import annotations
import io
import wave
import zipfile

from collections import Counter, defaultdict, deque
from fractions import Fraction
import hashlib
import json
import math
from pathlib import Path
import re
import struct
import time
import unicodedata

SCHEMA = "elemusic-midi-studio/1"
STUDIO_META_PREFIX = "@ELEMUSIC_MIDI_STUDIO:"
STUDIO_CHORD_PREFIX = "@CHORD:"
PPQ_DEFAULT = 480
DRUM_CHANNEL = 9

TRACK_SPECS = (
    {"id": "lead", "name": "Lead / Melody", "channel": 0, "default_patch": "piano", "role": "melody"},
    {"id": "chords", "name": "Chords & Keys", "channel": 1, "default_patch": "rhodes", "role": "chords"},
    {"id": "bass", "name": "Bass", "channel": 2, "default_patch": "upright_bass", "role": "bass"},
    {"id": "perc", "name": "Percussion & Kit", "channel": 9, "default_patch": "studio_perc", "role": "percussion"},
    {"id": "counter", "name": "Counter / Strings", "channel": 3, "default_patch": "strings", "role": "counter"},
    {"id": "vocal", "name": "Vocal & Lyrics", "channel": 4, "default_patch": "vocal_lead", "role": "vocal"},
)
TRACK_IDS = tuple(t["id"] for t in TRACK_SPECS)
TRACK_BY_ID = {t["id"]: t for t in TRACK_SPECS}

PATCH_GM_PROGRAM = {
    "piano": 0,
    "felt_piano": 0,
    "rhodes": 4,
    "synth": 80,
    "strings": 48,
    "solo_violin": 40,
    "flute": 73,
    "alto_sax": 65,
    "french_horn": 60,
    "nylon_guitar": 24,
    "harp": 46,
    "pluck": 12,
    "pad": 89,
    "upright_bass": 32,
    "electric_bass": 33,
    "synth_bass": 38,
    "cello_bass": 42,
    "studio_perc": 0,
    "vocal_lead": 52,
}

PATCH_DISPLAY_NAMES = {
    "piano": "Grand Piano",
    "felt_piano": "Intimate Felt Piano",
    "rhodes": "Rhodes Electric Piano",
    "synth": "Analog Synth Lead",
    "strings": "Chamber Strings",
    "solo_violin": "Solo Violin",
    "flute": "Expressive Flute",
    "alto_sax": "Alto Saxophone",
    "french_horn": "French Horns",
    "nylon_guitar": "Nylon Acoustic Guitar",
    "harp": "Concert Harp",
    "pluck": "Marimba / Pluck",
    "pad": "Warm Cloud Pad",
    "upright_bass": "Upright Acoustic Bass",
    "electric_bass": "Fingered Electric Bass",
    "synth_bass": "Analog Sub / Synth Bass",
    "cello_bass": "Bowed Cello / Contrabass",
    "studio_perc": "Studio Percussion & Kit",
    "vocal_lead": "Expressive Vocal Lead",
}

# 12 curated Studio Percussion & Kit voices (GM Channel 10 note numbers + musical metadata)
PERC_VOICES = (
    {"id": "shaker", "name": "Shaker", "midi": 82, "kind": "small", "vcsl": "shaker-vcsl", "vcsl_notes": (60, 61)},
    {"id": "tambourine", "name": "Tambourine", "midi": 54, "kind": "small", "vcsl": "tambourine-vcsl", "vcsl_notes": (60, 61)},
    {"id": "cabasa", "name": "Cabasa", "midi": 69, "kind": "small", "vcsl": "cabasa-vcsl", "vcsl_notes": (60, 61)},
    {"id": "claves", "name": "Claves / Wood", "midi": 75, "kind": "small", "vcsl": "claves-vcsl", "vcsl_notes": (60,)},
    {"id": "conga_hi", "name": "Conga High", "midi": 63, "kind": "small", "vcsl": "congas-vcsl", "vcsl_notes": (62, 64)},
    {"id": "conga_lo", "name": "Conga / Cajon", "midi": 64, "kind": "small", "vcsl": "congas-vcsl", "vcsl_notes": (60,)},
    {"id": "rim", "name": "Rim / Cajon Slap", "midi": 37, "kind": "kit", "vcsl": "cajon-vcsl", "vcsl_notes": (62,)},
    {"id": "clap", "name": "Clap / Snap", "midi": 39, "kind": "small", "vcsl": "claps-vcsl", "vcsl_notes": (60,)},
    {"id": "kick", "name": "Warm Kick", "midi": 36, "kind": "kit", "vcsl": None, "vcsl_notes": (36,)},
    {"id": "snare", "name": "Studio Snare", "midi": 38, "kind": "kit", "vcsl": None, "vcsl_notes": (38,)},
    {"id": "chh", "name": "Closed Hat", "midi": 42, "kind": "kit", "vcsl": None, "vcsl_notes": (42,)},
    {"id": "ohh", "name": "Open Hat / Swell", "midi": 46, "kind": "kit", "vcsl": "suspended-cymbal-vcsl", "vcsl_notes": (62,)},
    {"id": "timpani", "name": "Orch Timpani", "midi": 47, "kind": "orch", "vcsl": "timpani-logic", "vcsl_notes": (48,)},
    {"id": "cymbal", "name": "Cymbal Crash", "midi": 49, "kind": "orch", "vcsl": "suspended-cymbal-vcsl", "vcsl_notes": (60,)},
    {"id": "triangle", "name": "Triangle", "midi": 81, "kind": "small", "vcsl": "triangle-vcsl", "vcsl_notes": (60, 62)},
)
PERC_BY_MIDI = {p["midi"]: p for p in PERC_VOICES}
# Broad GM drum aliases when importing third-party DAW MIDI files
GM_DRUM_FAMILY = {
    35: "kick", 36: "kick",
    37: "rim",
    38: "snare", 40: "snare",
    39: "clap",
    41: "timpani", 43: "timpani", 45: "timpani", 47: "timpani", 48: "timpani", 50: "timpani",
    42: "chh", 44: "chh",
    46: "ohh",
    49: "cymbal", 51: "cymbal", 52: "cymbal", 55: "cymbal", 57: "cymbal",
    54: "tambourine",
    56: "claves", 75: "claves", 76: "claves", 77: "claves",
    60: "conga_hi", 62: "conga_hi", 63: "conga_hi",
    61: "conga_lo", 64: "conga_lo", 65: "conga_lo", 66: "conga_lo",
    69: "cabasa", 70: "shaker", 82: "shaker",
    80: "triangle", 81: "triangle",
}

HANDOFF_PRESETS = {
    "auto": {
        "name": "Match Selected Genre Style",
        "genre_tag": "",
        "carrier": "",
        "orchestration_tags": [],
        "sfz_profile": "band",
        "auto_orchestrate": True,
    },
    "cinematic-orchestra": {
        "name": "Add Lush Cinematic Orchestra",
        "genre_tag": "heartfelt cinematic film score",
        "carrier": "soaring strings carry the melody",
        "orchestration_tags": [
            "French horns and solo cello answer",
            "lush string section swells",
            "grand concert hall mix",
        ],
        "sfz_profile": "orchestra",
        "auto_orchestrate": True,
    },
    "chamber-strings": {
        "name": "Intimate Chamber Strings & Felt Piano",
        "genre_tag": "neoclassical piano and chamber strings",
        "carrier": "intimate grand piano plays the melody",
        "orchestration_tags": [
            "warm violin and cello accompaniment",
            "delicate woodwind colors",
            "natural studio room reverb",
        ],
        "sfz_profile": "chamber",
        "auto_orchestrate": True,
    },
    "live-studio-band": {
        "name": "Full Live Studio Band Polish",
        "genre_tag": "modern live studio band",
        "carrier": "expressive grand piano plays the melody",
        "orchestration_tags": [
            "warm electric guitar and keys comping",
            "locked studio rhythm section",
            "crisp punchy analog studio mix",
        ],
        "sfz_profile": "band",
        "auto_orchestrate": False,
    },
    "warm-jazz-studio": {
        "name": "Warm Jazz Quartet & Studio Polish",
        "genre_tag": "1960s warm studio jazz",
        "carrier": "alto saxophone plays the melody",
        "orchestration_tags": [
            "lush Rhodes electric piano chords",
            "walking upright bass",
            "intimate analog room mix",
        ],
        "sfz_profile": "jazz",
        "auto_orchestrate": False,
    },
    "electronic-synthwave": {
        "name": "Electronic & Analog Synth Polish",
        "genre_tag": "melodic analog synthwave",
        "carrier": "warm analog synth lead plays the melody",
        "orchestration_tags": [
            "lush evolving polysynth pads",
            "deep analog sub bass",
            "wide glossy studio master",
        ],
        "sfz_profile": "electronic",
        "auto_orchestrate": False,
    },
}

PATCH_CARRIER_TAG = {
    "piano": "expressive grand piano plays the melody",
    "felt_piano": "intimate felt piano plays the melody",
    "rhodes": "mellow electric piano plays the melody",
    "synth": "warm analog synth lead plays the melody",
    "strings": "soaring violins carry the melody",
    "solo_violin": "expressive solo violin plays the melody",
    "flute": " lyrical flute plays the melody",
    "alto_sax": "warm alto saxophone plays the melody",
    "french_horn": "noble French horns carry the melody",
    "nylon_guitar": "nylon string guitar plays the melody",
    "harp": "concert harp plays the melody",
    "pluck": "bright marimba plays the melody",
}

SUPPORTED_METERS = ("4/4", "3/4", "2/4", "6/8", "9/8", "12/8", "5/4")
VALID_SECTIONS = ("intro", "verse", "pre-chorus", "chorus", "bridge", "interlude", "outro", "instrumental")
SECTION_SYNONYMS = {
    "intro": "intro", "opening": "intro",
    "verse": "verse", "theme": "verse", "a": "verse",
    "pre-chorus": "pre-chorus", "prechorus": "pre-chorus", "pre": "pre-chorus", "build": "pre-chorus",
    "chorus": "chorus", "hook": "chorus", "refrain": "chorus", "b": "chorus",
    "bridge": "bridge", "development": "bridge", "c": "bridge",
    "interlude": "interlude", "break": "interlude", "breakdown": "interlude", "turnaround": "interlude",
    "solo": "instrumental", "instrumental": "instrumental",
    "outro": "outro", "coda": "outro", "ending": "outro",
}

PC_NAMES_SHARP = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
PC_NAMES_FLAT = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
NOTE_TO_PC = {
    "C": 0, "B#": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "Fb": 4,
    "F": 5, "E#": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11, "Cb": 11,
}
KEY_SIG_SF = {
    "C": (0, 0), "G": (1, 0), "D": (2, 0), "A": (3, 0), "E": (4, 0), "B": (5, 0), "F#": (6, 0),
    "F": (-1, 0), "Bb": (-2, 0), "Eb": (-3, 0), "Ab": (-4, 0), "Db": (-5, 0), "Gb": (-6, 0),
    "Am": (0, 1), "Em": (1, 1), "Bm": (2, 1), "F#m": (3, 1), "C#m": (4, 1), "G#m": (5, 1),
    "Dm": (-1, 1), "Gm": (-2, 1), "Cm": (-3, 1), "Fm": (-4, 1), "Bbm": (-5, 1), "Ebm": (-6, 1),
}
SF_TO_KEY = {v: k for k, v in KEY_SIG_SF.items()}
RARE_ENHARMONIC_KEYS = {"F#": "B", "C#": "Db", "Gb": "Db", "Cb": "B", "D#m": "G#m", "A#m": "Bbm", "Ebm": "Bbm", "Abm": "G#m"}

# All 15 Studio-native chord qualities + upper-extension detection templates
NATIVE_CHORD_TEMPLATES = (
    ("", (0, 4, 7), 0.0),
    ("m", (0, 3, 7), 0.0),
    ("7", (0, 4, 7, 10), -0.015),
    ("m7", (0, 3, 7, 10), -0.020),
    ("maj7", (0, 4, 7, 11), -0.025),
    ("sus4", (0, 5, 7), -0.030),
    ("sus2", (0, 2, 7), -0.035),
    ("6", (0, 4, 7, 9), -0.035),
    ("m6", (0, 3, 7, 9), -0.035),
    ("dim", (0, 3, 6), -0.035),
    ("dim7", (0, 3, 6, 9), -0.030),
    ("m7b5", (0, 3, 6, 10), -0.030),
    ("aug", (0, 4, 8), -0.050),
    ("7sus4", (0, 5, 7, 10), -0.035),
    ("m(maj7)", (0, 3, 7, 11), -0.045),
)

class MidiStudioError(ValueError):
    """Invalid MIDI Studio session or uncompilable score."""


def meter_quarters_per_bar(meter: str) -> Fraction:
    m = str(meter or "4/4").strip()
    if "/" not in m:
        return Fraction(4, 1)
    n_s, d_s = m.split("/", 1)
    n, d = max(1, int(n_s)), max(1, int(d_s))
    return Fraction(4 * n, d)


def meter_num_den(meter: str) -> tuple[int, int]:
    m = str(meter or "4/4").strip()
    if "/" not in m:
        return 4, 4
    n_s, d_s = m.split("/", 1)
    return max(1, int(n_s)), max(1, int(d_s))


def normalize_key_name(raw_key: str | None) -> str:
    k = str(raw_key or "C").strip()
    if not k or k.lower() in ("auto", "pent"):
        return "C"
    parts = k.split()
    if len(parts) == 2 and parts[1].lower().startswith("min"):
        cand = parts[0] + "m"
        return cand if cand in KEY_SIG_SF else "Am"
    if len(parts) == 2 and parts[1].lower().startswith("maj"):
        return parts[0] if parts[0] in KEY_SIG_SF else "C"
    return k if k in KEY_SIG_SF else "C"


def key_to_score_language(key_short: str) -> str:
    k = normalize_key_name(key_short)
    if k.endswith("m"):
        return f"{k[:-1]} minor"
    return f"{k} major"


def detect_key_from_notes(notes_by_track: dict[str, list[dict]], chord_overrides: list[dict] | None = None) -> str:
    """Krumhansl-style duration-weighted key estimation over pitched tracks (`lead`, `chords`, `bass`, `counter`, `vocal`)
    plus optional user chord overrides."""
    major_p = (6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88)
    minor_p = (6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17)
    weights = [0.0] * 12
    total = 0.0
    for tid in ("chords", "bass", "lead", "counter", "vocal"):
        role_mult = 1.35 if tid == "bass" else (1.15 if tid == "chords" else 1.0)
        for n in notes_by_track.get(tid) or []:
            dur = max(0.125, float(n.get("dur_q", 0.5)))
            vel = max(20, min(127, int(n.get("velocity", 96)))) / 127.0
            w = dur * (0.5 + 0.5 * vel) * role_mult
            weights[int(n["midi"]) % 12] += w
            total += w
    ov_list = [r for r in (chord_overrides or []) if isinstance(r, dict) and r.get("symbol")]
    for idx_ov, ov in enumerate(ov_list):
        voicing = chord_symbol_to_midi_voicing(str(ov["symbol"]), octave=4)
        edge_mult = 2.2 if idx_ov in (0, len(ov_list) - 1) else 1.3
        for v_i, mp in enumerate(voicing):
            cw = (2.0 if v_i == 0 else 1.0) * edge_mult
            weights[mp % 12] += cw
            total += cw
    if total <= 1e-6:
        return "C"
    best_key, best_score = "C", -1e9
    flat_keys = {5, 10, 3, 8, 1}
    for root in range(12):
        maj_s = sum(weights[(root + i) % 12] * major_p[i] for i in range(12))
        min_s = sum(weights[(root + i) % 12] * minor_p[i] for i in range(12))
        maj_name = PC_NAMES_FLAT[root] if root in flat_keys else PC_NAMES_SHARP[root]
        min_name = (PC_NAMES_FLAT[root] if root in {2, 7, 0, 5, 10} else PC_NAMES_SHARP[root]) + "m"
        if maj_name in KEY_SIG_SF and maj_s > best_score:
            best_score, best_key = maj_s, maj_name
        if min_name in KEY_SIG_SF and min_s > best_score:
            best_score, best_key = min_s, min_name
    return best_key


def grid_step_quarters(grid_spec: str | int) -> tuple[float, bool]:
    """Returns (step_in_quarters, is_triplet)."""
    g = str(grid_spec or "16").strip().upper()
    if g in ("0", "OFF", "NONE", "FREE"):
        return 0.0, False
    if g in ("4", "1/4"):
        return 1.0, False
    if g in ("8", "1/8"):
        return 0.5, False
    if g in ("16", "1/16"):
        return 0.25, False
    if g in ("32", "1/32"):
        return 0.125, False
    if g in ("8T", "1/8T", "12"):
        return 1.0 / 3.0, True
    if g in ("16T", "1/16T", "24"):
        return 1.0 / 6.0, True
    return 0.25, False


def quantize_note_list(
    notes: list[dict],
    *,
    grid: str = "16",
    strength: float = 1.0,
    swing: float = 0.50,
    snap_ends: bool = False,
    legato_monophonic: bool = False,
    humanize: float = 0.0,
    min_duration_q: float = 0.03125,
) -> list[dict]:
    """Non-destructively compute `onset_q`, `dur_q`, and `velocity` from `raw_onset_q` and `raw_dur_q`."""
    step_q, is_triplet = grid_step_quarters(grid)
    strength = max(0.0, min(1.0, float(strength)))
    swing = max(0.50, min(0.75, float(swing)))
    humanize = max(0.0, min(1.0, float(humanize)))
    out = []
    for idx, n in enumerate(notes):
        midi_pitch = max(0, min(127, int(n.get("midi", 60))))
        raw_on = max(0.0, float(n.get("raw_onset_q", n.get("onset_q", 0.0))))
        raw_dur = max(min_duration_q, float(n.get("raw_dur_q", n.get("dur_q", 0.25))))
        raw_vel = max(1, min(127, int(n.get("raw_velocity", n.get("velocity", 96)))))

        q_on = raw_on
        q_dur = raw_dur
        clocked = n.get("fromGrid") is True
        if not clocked and step_q > 0.0 and strength > 0.0:
            grid_idx = round(raw_on / step_q)
            snapped = grid_idx * step_q
            if not is_triplet and swing > 0.5001 and (grid_idx % 2 == 1):
                snapped += (swing - 0.50) * 2.0 * step_q
            q_on = max(0.0, raw_on + strength * (snapped - raw_on))
            if snap_ends:
                snapped_dur = max(step_q, round(raw_dur / step_q) * step_q)
                q_dur = max(0.0625, raw_dur + strength * (snapped_dur - raw_dur))
        elif not clocked and not is_triplet and swing > 0.5001:
            sub = 0.25
            grid_idx = round(raw_on / sub)
            if abs(raw_on - grid_idx * sub) < 0.04 and (grid_idx % 2 == 1):
                q_on = max(0.0, raw_on + (swing - 0.50) * 2.0 * sub)

        vel = raw_vel
        if humanize > 0.0:
            # Deterministic subtle studio humanization so replays hash identically
            h_seed = int(hashlib.sha256(f"{idx}:{midi_pitch}:{raw_on:.4f}".encode("ascii")).hexdigest()[:6], 16)
            t_jit = (((h_seed & 0xFF) / 255.0) - 0.5) * 0.035 * humanize
            v_jit = int(round((((h_seed >> 8) & 0xFF) / 255.0 - 0.5) * 14.0 * humanize))
            q_on = max(0.0, q_on + t_jit)
            vel = max(12, min(127, vel + v_jit))

        note_entry = {
            "midi": midi_pitch,
            "velocity": vel,
            "onset_q": round(q_on, 6),
            "dur_q": round(q_dur, 6),
            "raw_onset_q": round(raw_on, 6),
            "raw_dur_q": round(raw_dur, 6),
            "raw_velocity": raw_vel,
        }
        if clocked:
            note_entry["fromGrid"] = True
        if n.get("staff") in ("treble", "bass"):
            note_entry["staff"] = n["staff"]
        if n.get("voice") in (1, 2):
            note_entry["voice"] = int(n["voice"])
        if n.get("articulation") in ("staccato", "accent", "staccato_accent", "fermata"):
            note_entry["articulation"] = n["articulation"]
        out.append(note_entry)

    out.sort(key=lambda x: (x["onset_q"], -x["midi"]))
    if legato_monophonic and out:
        cleaned = []
        for item in out:
            if cleaned and abs(item["onset_q"] - cleaned[-1]["onset_q"]) < 1e-4:
                # Skyline: keep higher note at simultaneous onset
                continue
            if cleaned:
                prev = cleaned[-1]
                gap = item["onset_q"] - (prev["onset_q"] + prev["dur_q"])
                if gap < 0:
                    prev["dur_q"] = round(max(0.0625, item["onset_q"] - prev["onset_q"]), 6)
                elif 0 < gap <= 0.125:
                    prev["dur_q"] = round(item["onset_q"] - prev["onset_q"], 6)
            cleaned.append(item)
        out = [x for x in cleaned if x["dur_q"] >= 0.05]
    return out


SYNTH_MACROS = {
    "default": {"cutoff": 92, "reso": 8, "attack": 6, "release": 24, "detune": 8},
    "warm_analog": {"cutoff": 58, "reso": 24, "attack": 12, "release": 38, "detune": 34},
    "plucky_arp": {"cutoff": 66, "reso": 42, "attack": 2, "release": 14, "detune": 18},
    "acid_reso": {"cutoff": 48, "reso": 72, "attack": 2, "release": 16, "detune": 12},
    "lush_pad": {"cutoff": 52, "reso": 18, "attack": 62, "release": 76, "detune": 54},
    "sub_bass": {"cutoff": 34, "reso": 26, "attack": 4, "release": 20, "detune": 6},
}

ARP_PATTERNS = ("off", "up", "down", "updown", "order", "random", "chord")
ARP_RATES = {"4": 1.0, "8": 0.5, "8T": 1.0 / 3.0, "16": 0.25, "16T": 1.0 / 6.0, "32": 0.125}


def _normalize_synth_params(raw_synth) -> dict:
    s = raw_synth if isinstance(raw_synth, dict) else {}
    macro = str(s.get("macro") or "default").strip().lower()
    if macro not in SYNTH_MACROS:
        macro = "default"
    defaults = SYNTH_MACROS[macro]
    return {
        "macro": macro,
        "cutoff": max(0, min(100, int(round(float(s.get("cutoff", defaults["cutoff"])))))),
        "reso": max(0, min(100, int(round(float(s.get("reso", defaults["reso"])))))),
        "attack": max(0, min(100, int(round(float(s.get("attack", defaults["attack"])))))),
        "release": max(0, min(100, int(round(float(s.get("release", defaults["release"])))))),
        "detune": max(0, min(100, int(round(float(s.get("detune", defaults["detune"])))))),
    }


def _normalize_arp_config(raw_arp) -> dict:
    a = raw_arp if isinstance(raw_arp, dict) else {}
    pat = str(a.get("pattern") or a.get("order") or "off").strip().lower()
    if pat not in ARP_PATTERNS:
        pat = "off"
    rate = str(a.get("rate") or "16").strip()
    if rate not in ARP_RATES:
        rate = "16"
    octv = max(1, min(3, int(round(float(a.get("octaves", 1))))))
    gate = max(0.25, min(1.10, float(a.get("gate", 0.86))))
    scale_lock = str(a.get("scale_lock") or "dots").strip().lower()
    if scale_lock not in ("off", "dots", "snap"):
        scale_lock = "dots"
    key_chord = str(a.get("key_chord") or "off").strip().lower()
    if key_chord not in ("off", "triad", "7th", "oct"):
        key_chord = "off"
    return {
        "pattern": pat,
        "rate": rate,
        "octaves": octv,
        "gate": round(gate, 3),
        "latch": bool(a.get("latch", False)),
        "scale_lock": scale_lock,
        "key_chord": key_chord,
    }


def expand_arpeggio_notes(
    held_midis: list[int],
    *,
    start_q: float = 0.0,
    dur_q: float = 4.0,
    pattern: str = "up",
    rate: str = "16",
    octaves: int = 1,
    gate: float = 0.86,
    swing: float = 0.50,
    velocity: int = 94,
) -> list[dict]:
    """Deterministically expand held chord/key pitches into beat-phase-locked arpeggiated note dicts
    (honoring `up`, `down`, `updown`, `order`, `random`, `chord`, `1..3` octaves, gate, and `50%..75%` swing)."""
    clean_held = [max(12, min(108, int(m))) for m in held_midis if m is not None]
    if not clean_held:
        return []
    pat = pattern if pattern in ARP_PATTERNS and pattern != "off" else "up"
    step_q = ARP_RATES.get(rate, 0.25)
    oct_span = max(1, min(3, int(octaves)))
    gate_f = max(0.25, min(1.10, float(gate)))
    sw = max(0.50, min(0.75, float(swing)))
    n_steps = max(1, int(round(dur_q / step_q)))

    base_ordered = list(clean_held) if pat == "order" else sorted(set(clean_held))
    pool: list[int] = []
    for oc in range(oct_span):
        for p in base_ordered:
            pool.append(min(108, p + 12 * oc))
    if pat == "down":
        seq = list(reversed(pool))
    elif pat == "updown":
        seq = pool + (list(reversed(pool[1:-1])) if len(pool) > 2 else [])
    else:
        seq = pool

    out: list[dict] = []
    for s_idx in range(n_steps):
        raw_step_q = start_q + s_idx * step_q
        swung_q = raw_step_q
        if sw > 0.501 and rate in ("8", "16") and (s_idx % 2 == 1):
            swung_q += (sw - 0.50) * 2.0 * step_q * 0.5
        note_dur = max(0.0625, step_q * gate_f)
        vel_step = min(127, max(24, velocity + (6 if s_idx % 4 == 0 else (-4 if s_idx % 2 == 1 else 0))))
        if pat == "chord":
            for mp in base_ordered:
                out.append({
                    "midi": mp,
                    "raw_onset_q": round(swung_q, 5),
                    "raw_dur_q": round(note_dur, 5),
                    "raw_velocity": vel_step,
                    "onset_q": round(swung_q, 5),
                    "dur_q": round(note_dur, 5),
                    "velocity": vel_step,
                })
        else:
            if pat == "random":
                pick_idx = ((s_idx * 7 + 3) ^ (s_idx * 13)) % len(seq)
                mp = seq[pick_idx]
            else:
                mp = seq[s_idx % len(seq)]
            out.append({
                "midi": mp,
                "raw_onset_q": round(swung_q, 5),
                "raw_dur_q": round(note_dur, 5),
                "raw_velocity": vel_step,
                "onset_q": round(swung_q, 5),
                "dur_q": round(note_dur, 5),
                "velocity": vel_step,
            })
    return out


def _is_polyphonic_note_stream(notes: list[dict]) -> bool:
    """Return True when `notes` holds genuine polyphonic chord voicings or two-handed playing
    (simultaneous chord tones or sustained accompaniment overlapping moving melody notes)."""
    if not notes or len(notes) < 2:
        return False
    ordered = sorted(
        notes,
        key=lambda x: (float(x.get("raw_onset_q", x.get("onset_q", 0.0))), int(x.get("midi", 60))),
    )
    simul_clusters = 0
    cross_hand_overlaps = 0
    idx = 0
    n_len = len(ordered)
    while idx < n_len:
        on_a = float(ordered[idx].get("raw_onset_q", ordered[idx].get("onset_q", 0.0)))
        j = idx + 1
        pitches = {int(ordered[idx].get("midi", 60))}
        while j < n_len and float(ordered[j].get("raw_onset_q", ordered[j].get("onset_q", 0.0))) - on_a <= 0.12:
            pitches.add(int(ordered[j].get("midi", 60)))
            j += 1
        if len(pitches) >= 3:
            return True
        if len(pitches) >= 2:
            simul_clusters += 1
        idx = j
    if simul_clusters >= 2:
        return True
    for i, a in enumerate(ordered):
        on_a = float(a.get("raw_onset_q", a.get("onset_q", 0.0)))
        dur_a = float(a.get("raw_dur_q", a.get("dur_q", 0.25)))
        end_a = on_a + dur_a
        midi_a = int(a.get("midi", 60))
        for j in range(i + 1, n_len):
            b = ordered[j]
            on_b = float(b.get("raw_onset_q", b.get("onset_q", 0.0)))
            if on_b >= end_a - 0.18:
                break
            midi_b = int(b.get("midi", 60))
            if abs(midi_b - midi_a) >= 4 and (end_a - on_b) >= 0.30:
                cross_hand_overlaps += 1
                if cross_hand_overlaps >= 2 or (simul_clusters >= 1 and cross_hand_overlaps >= 1):
                    return True
    return False


def _safe_float(val: object, default: float = 0.0) -> float:
    if val is None or isinstance(val, bool):
        return default
    try:
        f = float(val)  # type: ignore[arg-type]
        return f if math.isfinite(f) else default
    except (TypeError, ValueError, OverflowError):
        return default


def _safe_int(val: object, default: int = 0) -> int:
    return int(round(_safe_float(val, float(default))))


def _practice_label(value: object, limit: int) -> str:
    """Bound externally supplied display text and discard control characters."""
    if not isinstance(value, str):
        return ""
    text = "".join(" " if unicodedata.category(c).startswith("C") else c for c in value[:1024])
    return " ".join(text.split())[:limit].strip()


def _practice_track_metadata(track: dict) -> dict:
    metadata = {}
    for field, limit in (("source_label", 160), ("practice_group", 64)):
        label = _practice_label(track.get(field), limit)
        if label:
            metadata[field] = label
    return metadata


def normalize_session(raw: dict) -> dict:
    """Validate and normalize an `elemusic-midi-studio/1` JSON payload into canonical beat-domain form."""
    if not isinstance(raw, dict):
        raise MidiStudioError("MIDI Studio session must be a JSON object.")
    title = " ".join(str(raw.get("title") or "MIDI Studio Arrangement").split()).strip()[:100] or "MIDI Studio Arrangement"
    composer = " ".join(str(raw.get("composer") or "").split()).strip()[:80]
    tempo_marking = " ".join(str(raw.get("tempo_marking") or "auto").split()).strip()[:32] or "auto"
    bpm = max(36, min(260, _safe_int(raw.get("bpm"), 120)))
    meter = str(raw.get("meter") or "4/4").strip()
    if meter not in SUPPORTED_METERS:
        if raw.get("practice") is True:
            raise MidiStudioError("This project uses an unsupported time signature. Choose a supported meter.")
        meter = "4/4"
    q_per_bar = float(meter_quarters_per_bar(meter))

    h_early = raw.get("handoff") if isinstance(raw.get("handoff"), dict) else {}
    artic_early = str(h_early.get("articulation") or raw.get("articulation") or "auto").strip().lower()
    practice = raw.get("practice") is True
    is_verbatim_raw = artic_early == "verbatim" or practice
    # Keep the smallest positive SMF note (one tick at 32767 PPQ) in practice projects.
    min_duration_q = 1.0 / 32767 if practice else 0.03125

    q_cfg = raw.get("quantize") if isinstance(raw.get("quantize"), dict) else (
        raw.get("groove") if isinstance(raw.get("groove"), dict) else {}
    )
    raw_grid = q_cfg.get("grid") if q_cfg.get("grid") is not None else q_cfg.get("quantize")
    grid = str(raw_grid if raw_grid is not None else ("0" if is_verbatim_raw else "16")).strip()
    strength = max(0.0, min(1.0, _safe_float(q_cfg.get("strength"), 0.0 if is_verbatim_raw else 1.0)))
    raw_swing = _safe_float(q_cfg.get("swing"), 0.50)
    if raw_swing > 1.0:
        raw_swing = raw_swing / 100.0
    swing = max(0.50, min(0.75, raw_swing))
    snap_ends = bool(q_cfg.get("snap_ends", False))
    legato_lead = bool(q_cfg.get("legato_lead", False))
    raw_hum = q_cfg.get("humanize", 0.0)
    if isinstance(raw_hum, bool):
        humanize = 0.25 if raw_hum else 0.0
    else:
        humanize = max(0.0, min(1.0, _safe_float(raw_hum, 0.0)))

    raw_tracks = raw.get("tracks") if isinstance(raw.get("tracks"), dict) else {}
    sec_per_q = 60.0 / bpm

    tracks_out: dict[str, dict] = {}
    notes_by_track: dict[str, list[dict]] = {}
    max_end_q = 0.0
    any_solo = any(
        isinstance(raw_tracks.get(tid), dict) and bool(raw_tracks[tid].get("solo"))
        for tid in TRACK_IDS
    )

    for spec in TRACK_SPECS:
        tid = spec["id"]
        t_in = raw_tracks.get(tid) if isinstance(raw_tracks.get(tid), dict) else {}
        patch = str(t_in.get("patch") or spec["default_patch"]).strip()
        if patch not in PATCH_GM_PROGRAM:
            patch = spec["default_patch"]
        disp_name = " ".join(str(t_in.get("display_name") or t_in.get("name") or spec["name"]).split()).strip()[:48] or spec["name"]
        if practice:
            disp_name = _practice_label(t_in.get("display_name") or t_in.get("name"), 64) or spec["name"]
        muted = bool(t_in.get("muted", t_in.get("mute", False)))
        solo = bool(t_in.get("solo", False))
        effective_active = solo if any_solo else (not muted)
        vol = max(0.0, min(1.5, _safe_float(t_in.get("volume"), 1.0)))
        pan = max(-1.0, min(1.0, _safe_float(t_in.get("pan"), 0.0)))

        in_notes = t_in.get("notes") if isinstance(t_in.get("notes"), list) else []
        if practice and len(in_notes) > 20000:
            raise MidiStudioError("One track exceeds 20,000 notes. Export a shorter section.")
        norm_in = []
        for n in in_notes[:20000]:
            if not isinstance(n, dict):
                continue
            midi_p = max(0, min(127, _safe_int(n.get("midi"), 60)))
            if "raw_onset_q" in n or "onset_q" in n:
                r_on = _safe_float(n.get("raw_onset_q", n.get("onset_q")), 0.0)
                r_dur = _safe_float(n.get("raw_dur_q", n.get("dur_q")), 0.25)
            else:
                on_s = _safe_float(n.get("onsetSec"), 0.0)
                end_s = _safe_float(n.get("endSec"), on_s + 0.2)
                r_on = max(0.0, on_s / sec_per_q)
                r_dur = max(0.03125, (end_s - on_s) / sec_per_q)
            n_norm: dict = {
                "midi": midi_p,
                "raw_onset_q": max(0.0, r_on),
                "raw_dur_q": max(min_duration_q, r_dur),
                "raw_velocity": max(1, min(127, _safe_int(n.get("raw_velocity", n.get("velocity")), 96))),
            }
            if n.get("fromGrid") is True:
                n_norm["fromGrid"] = True
            staff_v = n.get("staff") or n.get("staffOverride")
            if staff_v in ("treble", "bass"):
                n_norm["staff"] = staff_v
            if n.get("accPref") in ("#", "b", "n"):
                n_norm["accPref"] = n["accPref"]
            if n.get("voice") in (1, 2, "1", "2"):
                n_norm["voice"] = int(n["voice"])
            if n.get("articulation") in ("staccato", "accent", "staccato_accent", "fermata"):
                n_norm["articulation"] = n["articulation"]
            norm_in.append(n_norm)

        # Also expand step-sequencer pattern on `perc` if `pattern` is supplied alongside or instead of `notes`
        step_pattern = t_in.get("pattern") if (tid == "perc" and isinstance(t_in.get("pattern"), dict)) else None
        raw_chords_empty = not (
            isinstance(raw_tracks.get("chords"), dict) and bool(raw_tracks["chords"].get("notes"))
        )
        preserve_poly_lead = (tid == "lead" and raw_chords_empty and _is_polyphonic_note_stream(norm_in))
        q_notes = quantize_note_list(
            norm_in,
            grid=grid if tid != "perc" else (grid if grid != "0" else "16"),
            strength=strength if tid != "vocal" else min(0.65, strength),
            swing=swing,
            snap_ends=snap_ends,
            legato_monophonic=(tid in ("lead", "vocal") and legato_lead and not preserve_poly_lead),
            humanize=humanize if tid != "perc" else humanize * 0.5,
            min_duration_q=min_duration_q,
        )
        if q_notes and (effective_active or practice):
            max_end_q = max(max_end_q, max(x["onset_q"] + x["dur_q"] for x in q_notes))

        tracks_out[tid] = {
            "id": tid,
            "name": disp_name,
            "display_name": disp_name,
            "channel": DRUM_CHANNEL if patch == "studio_perc" else spec["channel"],
            "patch": patch,
            "gm_program": PATCH_GM_PROGRAM.get(patch, 0),
            "volume": round(vol, 3),
            "pan": round(pan, 3),
            "muted": muted,
            "solo": solo,
            "active": effective_active,
            "notes": q_notes,
            "pattern": step_pattern,
            "synth": _normalize_synth_params(t_in.get("synth")),
            **_practice_track_metadata(t_in),
        }
        notes_by_track[tid] = q_notes if effective_active else []

    # Normalize optional user-added `custom_parts` (extra multi-instrument tracks, up to 12)
    raw_custom = raw.get("custom_parts") if isinstance(raw.get("custom_parts"), list) else []
    if practice and len(raw_custom) > 12:
        raise MidiStudioError("Practice supports 12 parts. Choose up to 12 tracks or channels and export again.")
    custom_parts_out: list[dict] = []
    used_core_chs = {tracks_out[tid]["channel"] for tid in TRACK_IDS if tracks_out[tid]["notes"]}
    base_extra = [ch for ch in range(16) if ch != DRUM_CHANNEL and ch not in used_core_chs]
    for fallback_ch in (5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 3, 4):
        if fallback_ch not in base_extra:
            base_extra.append(fallback_ch)
    any_custom_solo = any(isinstance(cp, dict) and bool(cp.get("solo")) for cp in raw_custom)
    global_solo = any_solo or any_custom_solo
    if any_custom_solo and not any_solo:
        for tid in TRACK_IDS:
            tracks_out[tid]["active"] = False
            notes_by_track[tid] = []

    for idx_cp, cp in enumerate(raw_custom[:12]):
        if not isinstance(cp, dict):
            if practice:
                raise MidiStudioError("One practice part has an invalid format. Check the project.")
            continue
        cp_id = re.sub(r"[^a-z0-9_-]", "", str(cp.get("id") or f"part_{idx_cp + 1}").lower())[:24] or f"part_{idx_cp + 1}"
        cp_name = " ".join(str(cp.get("name") or f"Instrument {idx_cp + 1}").split()).strip()[:40] or f"Instrument {idx_cp + 1}"
        if practice:
            if cp_id in (*TRACK_IDS, "__proto__", "constructor") or any(c["id"] == cp_id for c in custom_parts_out):
                raise MidiStudioError("Each practice part needs its own unique track ID.")
            cp_name = _practice_label(cp.get("name"), 64) or f"Part {idx_cp + 1}"
        cp_role = str(cp.get("role") or "counter").strip().lower()
        if cp_role not in ("counter", "chords", "bass", "melody"):
            cp_role = "counter"
        cp_patch = str(cp.get("patch") or "strings").strip()
        if cp_patch not in PATCH_GM_PROGRAM:
            cp_patch = "strings"
        cp_muted = bool(cp.get("muted", cp.get("mute", False)))
        cp_solo = bool(cp.get("solo", False))
        cp_active = cp_solo if global_solo else (not cp_muted)
        cp_vol = max(0.0, min(1.5, _safe_float(cp.get("volume"), 1.0)))
        cp_pan = max(-1.0, min(1.0, _safe_float(cp.get("pan"), 0.15 if idx_cp % 2 == 0 else -0.15)))
        cp_in_notes = cp.get("notes") if isinstance(cp.get("notes"), list) else []
        if practice and len(cp_in_notes) > 8000:
            raise MidiStudioError("One practice part exceeds 8,000 notes. Export a shorter section.")
        cp_norm = []
        for n in cp_in_notes[:8000]:
            if not isinstance(n, dict):
                continue
            midi_p = max(0, min(127, _safe_int(n.get("midi"), 60)))
            if "raw_onset_q" in n or "onset_q" in n:
                r_on = _safe_float(n.get("raw_onset_q", n.get("onset_q")), 0.0)
                r_dur = _safe_float(n.get("raw_dur_q", n.get("dur_q")), 0.25)
            else:
                on_s = _safe_float(n.get("onsetSec"), 0.0)
                end_s = _safe_float(n.get("endSec"), on_s + 0.2)
                r_on = max(0.0, on_s / sec_per_q)
                r_dur = max(0.03125, (end_s - on_s) / sec_per_q)
            cp_item: dict = {
                "midi": midi_p,
                "raw_onset_q": max(0.0, r_on),
                "raw_dur_q": max(min_duration_q, r_dur),
                "raw_velocity": max(1, min(127, _safe_int(n.get("raw_velocity", n.get("velocity")), 92))),
            }
            if n.get("fromGrid") is True:
                cp_item["fromGrid"] = True
            staff_cp = n.get("staff") or n.get("staffOverride")
            if staff_cp in ("treble", "bass"):
                cp_item["staff"] = staff_cp
            if n.get("accPref") in ("#", "b", "n"):
                cp_item["accPref"] = n["accPref"]
            if n.get("voice") in (1, 2, "1", "2"):
                cp_item["voice"] = int(n["voice"])
            if n.get("articulation") in ("staccato", "accent", "staccato_accent", "fermata"):
                cp_item["articulation"] = n["articulation"]
            cp_norm.append(cp_item)
        cp_q = quantize_note_list(
            cp_norm, grid=grid, strength=strength, swing=swing,
            snap_ends=snap_ends, legato_monophonic=(cp_role == "melody" and legato_lead), humanize=humanize,
            min_duration_q=min_duration_q,
        )
        if cp_q and (cp_active or practice):
            # Solo or mute must not shorten the score when the project is reopened.
            max_end_q = max(max_end_q, max(x["onset_q"] + x["dur_q"] for x in cp_q))
        if cp_q and cp_active:
            role_bucket = "lead" if cp_role == "melody" else cp_role
            if practice and cp_patch == "studio_perc":
                role_bucket = "perc"
            notes_by_track[role_bucket] = sorted(notes_by_track[role_bucket] + cp_q, key=lambda x: (x["onset_q"], -x["midi"]))
        ch_num = DRUM_CHANNEL if cp_patch == "studio_perc" else base_extra[idx_cp % len(base_extra)]
        custom_parts_out.append({
            "id": cp_id,
            "name": cp_name,
            "role": cp_role,
            "channel": ch_num,
            "patch": cp_patch,
            "gm_program": PATCH_GM_PROGRAM.get(cp_patch, 48),
            "volume": round(cp_vol, 3),
            "pan": round(cp_pan, 3),
            "muted": cp_muted,
            "solo": cp_solo,
            "active": cp_active,
            "notes": cp_q,
            "synth": _normalize_synth_params(cp.get("synth")),
            **_practice_track_metadata(cp),
        })

    explicit_bars = _safe_int(raw.get("bars"), 0)
    if practice and (explicit_bars > 512 or max_end_q > q_per_bar * 512 + 0.000002):
        raise MidiStudioError("Practice supports up to 512 bars. Export a shorter section.")
    computed_bars = max(1, int(math.ceil(max_end_q / q_per_bar - 1e-6))) if max_end_q > 0 else 4
    n_bars = max(computed_bars, min(512, explicit_bars)) if explicit_bars > 0 else computed_bars

    # Saved XML practice projects may carry an anacrusis. Invalid or stale
    # hints never trim music, change the project grid or invent extra measures.
    pickup = raw.get("practice_pickup")
    practice_timing = {}
    if practice and isinstance(pickup, dict) and pickup.get("meter") == meter:
        count, first, end = (pickup.get(field) for field in ("bars", "quarters", "end"))
        if (type(count) is int and 1 <= count < 512
                and type(first) in (int, float) and 0 < first < q_per_bar
                and type(end) in (int, float) and 0 < end <= n_bars * q_per_bar
                and end >= max_end_q - 0.000002 and end > (n_bars - 1) * q_per_bar
                and first + (count - 1) * q_per_bar < end <= first + count * q_per_bar + 1e-6):
            practice_timing["practice_pickup"] = {"meter": meter, "quarters": first, "bars": count, "end": end}

    # Expand step pattern across bars if `perc` has an active step pattern and no explicit notes yet
    perc_t = tracks_out["perc"]
    if perc_t["pattern"] and not perc_t["notes"]:
        expanded = _expand_step_pattern(perc_t["pattern"], n_bars=n_bars, q_per_bar=q_per_bar, swing=swing)
        perc_t["notes"] = expanded
        if perc_t["active"]:
            notes_by_track["perc"] = expanded

    # Normalize chord overrides (`{"bar": 0, "beat_q": 0.0, "symbol": "Dm7"}` or dict `{"0:0": "Dm7"}`)
    chord_overrides: list[dict] = []
    raw_co = raw.get("chord_overrides")
    if isinstance(raw_co, dict):
        for k_str, sym in raw_co.items():
            sym_s = str(sym or "").strip()
            if not sym_s:
                continue
            if ":" in str(k_str):
                b_s, bt_s = str(k_str).split(":", 1)
                b_i, bt_f = _safe_int(b_s, -1), _safe_float(bt_s, 0.0)
            else:
                b_i, bt_f = _safe_int(k_str, -1), 0.0
            if 0 <= b_i < n_bars:
                chord_overrides.append({"bar": b_i, "beat_q": round(bt_f, 4), "symbol": sym_s})
    elif isinstance(raw_co, list):
        for row in raw_co:
            if isinstance(row, dict) and str(row.get("symbol") or "").strip():
                b_i = _safe_int(row.get("bar"), 0)
                bt_f = _safe_float(row.get("beat_q"), 0.0)
                if 0 <= b_i < n_bars:
                    chord_overrides.append({"bar": b_i, "beat_q": round(bt_f, 4), "symbol": str(row["symbol"]).strip()})
    chord_overrides.sort(key=lambda r: (r["bar"], r["beat_q"]))

    raw_key = str(raw.get("key") or "auto").strip()
    if raw_key.lower() == "pent":
        resolved_key = "pent"
    elif raw_key.lower() in ("", "auto"):
        resolved_key = detect_key_from_notes(notes_by_track, chord_overrides)
    else:
        resolved_key = normalize_key_name(raw_key)

    # Normalize section markers (0-based bar indices)
    raw_sections = raw.get("sections") if isinstance(raw.get("sections"), list) else []
    sec_map: dict[int, str] = {}
    for item in raw_sections:
        if not isinstance(item, dict):
            continue
        b = max(0, min(n_bars - 1, _safe_int(item.get("bar"), 0)))
        lbl_raw = str(item.get("label") or "").strip().lower()
        lbl = SECTION_SYNONYMS.get(lbl_raw, lbl_raw if lbl_raw in VALID_SECTIONS else "")
        if lbl:
            sec_map[b] = lbl
    if not practice and 0 not in sec_map:
        sec_map[0] = "intro" if n_bars >= 8 else "verse"
    if not practice and len(sec_map) == 1 and n_bars >= 8:
        # Sensible musical form defaults when user did not stamp bars manually
        sec_map.setdefault(min(4, n_bars - 1), "verse")
        if n_bars >= 12:
            sec_map.setdefault(min(8, n_bars - 1), "chorus")
        if n_bars >= 16:
            sec_map.setdefault(n_bars - 2, "outro")
    sections_list = [{"bar": b, "label": sec_map[b]} for b in sorted(sec_map)]

    h_in = raw.get("handoff") if isinstance(raw.get("handoff"), dict) else {}
    preset_id = str(h_in.get("preset") or "auto").strip()
    if preset_id not in HANDOFF_PRESETS:
        preset_id = "auto"
    deliv_mode = str(h_in.get("deliverable_mode") or raw.get("deliverable_mode") or "full").strip().lower()
    if deliv_mode not in ("full", "backing", "karaoke_pack"):
        deliv_mode = "full"
    artic_in = str(h_in.get("articulation") or raw.get("articulation") or "auto").strip().lower()
    if artic_in not in ("auto", "legato", "tenuto", "portato", "staccato", "verbatim"):
        artic_in = "auto"
    handoff = {
        "preset": preset_id,
        "deliverable_mode": deliv_mode,
        "articulation": artic_in,
        "count_in": bool(h_in.get("count_in", False)),
        "keep_harmony": bool(h_in.get("keep_harmony", True)),
        "weave_counter": bool(h_in.get("weave_counter", True)),
        "honor_percussion": bool(h_in.get("honor_percussion", True)),
        "producer_notes": " ".join(str(h_in.get("producer_notes") or "").split()).strip()[:240],
    }

    v_in = raw.get("vocal_meta") if isinstance(raw.get("vocal_meta"), dict) else {}
    vocal_lyrics = str(v_in.get("lyrics") or raw.get("lyrics") or "").strip()[:4000]
    voice_hint = str(v_in.get("voice_hint") or raw.get("voice_hint") or "auto").strip().lower()
    if voice_hint not in ("auto", "female", "male", "duet", "soprano", "mezzo_alto", "tenor", "baritone", "choir"):
        voice_hint = "auto"
    voice_prompt = " ".join(str(v_in.get("voice_prompt") or raw.get("voice_prompt") or "").split()).strip()[:400]
    vocal_clause = " ".join(str(v_in.get("vocal_clause") or raw.get("vocal_clause") or "").split()).strip()[:240]
    raw_vpresets = v_in.get("voice_presets") if isinstance(v_in.get("voice_presets"), list) else []
    voice_presets = [str(x).strip()[:32] for x in raw_vpresets if isinstance(x, str) and str(x).strip()][:8]
    v_eng_raw = str(v_in.get("voice_engine") or "").strip().lower()
    if v_eng_raw not in ("instrumental", "vocal_guide", "my_voice"):
        v_eng_raw = "vocal_guide" if vocal_lyrics else "instrumental"
    vocal_source_id = str(v_in.get("vocal_source_id") or "").strip()[:64]
    vocal_meta = {
        "voice_engine": v_eng_raw,
        "lyrics": vocal_lyrics,
        "voice_hint": voice_hint,
        "voice_prompt": voice_prompt,
        "voice_presets": voice_presets,
        "vocal_clause": vocal_clause,
        "vocal_source_id": vocal_source_id,
        "has_vocal": bool(vocal_lyrics or vocal_source_id or notes_by_track.get("vocal")),
    }

    total_notes = sum(len(notes_by_track[tid]) for tid in TRACK_IDS)
    pitched_notes = sum(len(notes_by_track[tid]) for tid in ("lead", "chords", "bass", "counter", "vocal"))

    return {
        "schema": SCHEMA,
        "title": title,
        "composer": composer,
        "tempo_marking": tempo_marking,
        **({
            "practice": True,
            "practice_ppq": max(1, min(32767, _safe_int(raw.get("practice_ppq"), PPQ_DEFAULT))),
            **practice_timing,
        } if practice else {}),
        "bpm": bpm,
        "meter": meter,
        "key": resolved_key,
        "key_mode_requested": raw_key,
        "bars": n_bars,
        "quarters_per_bar": q_per_bar,
        "nominal_seconds": round((n_bars * q_per_bar) * 60.0 / bpm, 3),
        "quantize": {
            "grid": grid,
            "strength": round(strength, 3),
            "swing": round(swing, 3),
            "snap_ends": snap_ends,
            "legato_lead": legato_lead,
            "humanize": round(humanize, 3),
        },
        "arp": _normalize_arp_config(raw.get("arp")),
        "sections": sections_list,
        "chord_overrides": chord_overrides,
        "handoff": handoff,
        "vocal_meta": vocal_meta,
        "tracks": tracks_out,
        "custom_parts": custom_parts_out,
        "stats": {
            "total_notes": total_notes,
            "pitched_notes": pitched_notes,
            "custom_parts_count": len(custom_parts_out),
            "by_track": {tid: len(notes_by_track[tid]) for tid in TRACK_IDS},
        },
    }


def _expand_step_pattern(pattern: dict, *, n_bars: int, q_per_bar: float, swing: float) -> list[dict]:
    """Expand a 16- or 32-step percussion grid `{voice_id_or_midi: [0|1|2|3, ...]}` across `n_bars`."""
    steps_dict = pattern.get("steps") if isinstance(pattern.get("steps"), dict) else pattern
    step_q = 0.25
    voice_by_id = {p["id"]: p["midi"] for p in PERC_VOICES}
    vel_map = {1: 88, 2: 56, 3: 118}
    notes = []
    total_q = n_bars * q_per_bar
    for k, arr in steps_dict.items():
        if not isinstance(arr, list) or not arr:
            continue
        midi_p = voice_by_id.get(str(k))
        if midi_p is None:
            try:
                midi_p = int(k)
            except ValueError:
                continue
        pat_len = len(arr)
        pat_span_q = pat_len * step_q
        if pat_span_q <= 0:
            continue
        cursor = 0.0
        while cursor < total_q - 1e-6:
            for s_idx, level in enumerate(arr):
                lvl = int(level or 0)
                if lvl <= 0:
                    continue
                raw_on = cursor + s_idx * step_q
                if raw_on >= total_q - 1e-6:
                    break
                on_q = raw_on + ((swing - 0.50) * 2.0 * step_q if (swing > 0.5001 and s_idx % 2 == 1) else 0.0)
                vel = vel_map.get(lvl, min(127, max(24, lvl)))
                notes.append({
                    "midi": midi_p,
                    "velocity": vel,
                    "onset_q": round(on_q, 6),
                    "dur_q": 0.2,
                    "raw_onset_q": round(raw_on, 6),
                    "raw_dur_q": 0.2,
                    "raw_velocity": vel,
                })
            cursor += pat_span_q
    notes.sort(key=lambda x: (x["onset_q"], x["midi"]))
    return notes


# --------------------------------------------------------------------------- Harmony, Bass & Counter-Melody Analysis

def _pc_name(pc: int, prefer_flats: bool) -> str:
    return PC_NAMES_FLAT[pc % 12] if prefer_flats else PC_NAMES_SHARP[pc % 12]


def _normalize_chord_symbol(symbol: str, prefer_flats: bool = False) -> tuple[str | None, list[str]]:
    """Map an arbitrary user/detected chord symbol onto Studio's 15 native qualities (+ optional `/bass`), returning
    `(native_symbol, extension_colors_lost)`."""
    s = str(symbol or "").strip().replace("6/9", "69")
    if not s or s.upper() in ("N", "NC", "N.C.", "NONE", "X"):
        return None, []
    # Normalize music21 flat ('B-m', 'E-maj7', 'D/F-') and modifier spellings before parsing root & quality
    s = re.sub(r"^([A-G])-(?=(?:m|M|maj|min|dim|aug|sus|add|power|o|\+|6|7|9|11|13|\u00f8|/|$))", r"\1b", s)
    s = re.sub(r"/([A-G])-$", r"/\1b", s)
    s = re.sub(r"\bsus\s+add\s+b7\b", "7sus4", s)
    s = re.sub(r"\badd\s+9\b", "add9", s)
    s = re.sub(r"\s+alter\s+#5\b", "", s)
    s = re.sub(r"power\b", "", s)
    s = s.replace("\u00f87", "m7b5").replace("\u00f8", "m7b5").strip()
    m = re.match(r"^([A-G](?:#|b)?)(.*?)(?:/([A-G](?:#|b)?))?$", s)
    if not m:
        return None, []
    root_s, qual, bass_s = m.group(1), m.group(2).strip(), m.group(3)
    if root_s not in NOTE_TO_PC:
        return None, []
    root_pc = NOTE_TO_PC[root_s]
    root_clean = _pc_name(root_pc, prefer_flats)
    bass_tail = ""
    if bass_s and bass_s in NOTE_TO_PC:
        b_pc = NOTE_TO_PC[bass_s]
        if b_pc != root_pc:
            bass_tail = "/" + _pc_name(b_pc, prefer_flats)

    aliases = {
        "maj": "", "M": "", "major": "", "5": "", "min": "m", "mi": "m", "-": "m", "minor": "m",
        "o": "dim", "+": "aug", "dom7": "7", "M7": "maj7", "ma7": "maj7", "Δ7": "maj7", "Δ": "maj7",
        "min7": "m7", "mi7": "m7", "-7": "m7", "o7": "dim7", "hdim7": "m7b5", "m7(b5)": "m7b5",
        "sus": "sus4", "maj6": "6", "min6": "m6", "7sus": "7sus4", "mmaj7": "m(maj7)", "mM7": "m(maj7)",
        "min(maj7)": "m(maj7)",
    }
    reductions = {
        "9": ("7", "dominant 9th voicings"),
        "11": ("7", "suspended 11th voicings"),
        "13": ("7", "lush 13th chord voicings"),
        "maj9": ("maj7", "lush maj9 chord voicings"),
        "maj13": ("maj7", "extended maj13 harmony"),
        "m9": ("m7", "warm minor 9th chords"),
        "min9": ("m7", "warm minor 9th chords"),
        "m11": ("m7", "deep minor 11th voicings"),
        "add9": ("", "shimmering add9 chords"),
        "add2": ("", "shimmering add9 chords"),
        "madd9": ("m", "minor add9 voicings"),
        "69": ("6", "warm 6/9 jazz voicings"),
        "9sus4": ("7sus4", "9sus4 voicings"),
    }
    native_set = {t[0] for t in NATIVE_CHORD_TEMPLATES}
    if qual in native_set:
        return root_clean + qual + bass_tail, []
    if qual in aliases:
        return root_clean + aliases[qual] + bass_tail, []
    if qual in reductions:
        base_q, color_note = reductions[qual]
        return root_clean + base_q + bass_tail, [color_note]
    return root_clean + bass_tail, []


def extract_session_harmony(session: dict) -> tuple[list[tuple[Fraction, str]], list[str]]:
    """Extract sub-bar beat-accurate Studio chord events `[(onset_quarters, native_symbol), ...]` plus detected upper
    extension descriptions (`["lush maj9 chord voicings", ...]`) from `chords`, `bass`, `lead`, and `chord_overrides`."""
    key = session["key"]
    sf, _is_min = KEY_SIG_SF.get(key, (0, 0))
    prefer_flats = sf < 0
    n_bars = int(session["bars"])
    q_bar = meter_quarters_per_bar(session["meter"])
    q_bar_f = float(q_bar)
    half_q = q_bar / 2 if q_bar in (Fraction(4, 1), Fraction(3, 1), Fraction(6, 1)) else q_bar

    chords_notes = list(session["tracks"]["chords"]["notes"]) if session["tracks"]["chords"]["active"] else []
    bass_notes = list(session["tracks"]["bass"]["notes"]) if session["tracks"]["bass"]["active"] else []
    counter_notes = list(session["tracks"]["counter"]["notes"]) if session["tracks"]["counter"]["active"] else []
    lead_notes = list(session["tracks"]["lead"]["notes"]) if session["tracks"]["lead"]["active"] else []
    for cp in session.get("custom_parts") or []:
        if not cp.get("active") or not cp.get("notes"):
            continue
        c_role = cp.get("role", "counter")
        if c_role == "chords":
            chords_notes.extend(cp["notes"])
        elif c_role == "bass":
            bass_notes.extend(cp["notes"])
        elif c_role == "melody":
            lead_notes.extend(cp["notes"])
        else:
            counter_notes.extend(cp["notes"])

    override_map: dict[tuple[int, Fraction], str] = {}
    for ov in session.get("chord_overrides") or []:
        override_map[(int(ov["bar"]), Fraction(str(round(float(ov["beat_q"]), 4))))] = ov["symbol"]

    extension_colors: list[str] = []
    acc_pool = chords_notes + bass_notes + counter_notes
    lead_poly = _is_polyphonic_note_stream(lead_notes)
    lead_cluster_ids: set[int] = set()
    if lead_notes:
        sorted_lead = sorted(lead_notes, key=lambda x: x["onset_q"])
        for i_ln, ln_a in enumerate(sorted_lead):
            if ln_a["midi"] <= 57:
                lead_cluster_ids.add(id(ln_a))
            for j_ln in range(i_ln + 1, len(sorted_lead)):
                ln_b = sorted_lead[j_ln]
                if ln_b["onset_q"] - ln_a["onset_q"] > 0.12:
                    break
                if abs(ln_b["midi"] - ln_a["midi"]) >= 2:
                    lead_cluster_ids.add(id(ln_a))
                    lead_cluster_ids.add(id(ln_b))

    color_src = chords_notes if chords_notes else (lead_notes if lead_poly else [])
    # Detect rich 9th/11th/13th clusters directly from polyphonic `chords` (or two-handed `lead`) voicings
    for b in range(n_bars):
        a_q, z_q = b * q_bar_f, (b + 1) * q_bar_f
        sounding = [n for n in color_src if n["onset_q"] < z_q - 1e-4 and (n["onset_q"] + n["dur_q"]) > a_q + 1e-4]
        pcs = {n["midi"] % 12 for n in sounding}
        if len(pcs) >= 4:
            for r in pcs:
                ivs = {(p - r) % 12 for p in pcs}
                if {0, 4, 7, 11, 2}.issubset(ivs) and "lush maj9 chord voicings" not in extension_colors:
                    extension_colors.append("lush maj9 chord voicings")
                elif {0, 3, 7, 10, 2}.issubset(ivs) and "warm minor 9th chords" not in extension_colors:
                    extension_colors.append("warm minor 9th chords")
                elif {0, 4, 7, 2} == ivs and "shimmering add9 chords" not in extension_colors:
                    extension_colors.append("shimmering add9 chords")

    def _window_chord(a_f: float, b_f: float) -> tuple[str | None, float]:
        weights = [0.0] * 12
        bass_pc = None
        lowest_pitch = 999
        for n in acc_pool:
            n_on, n_end = n["onset_q"], n["onset_q"] + n["dur_q"]
            ov_len = min(b_f, n_end) - max(a_f, n_on)
            if ov_len <= 0.02:
                continue
            vel_w = (0.5 + n["velocity"] / 254.0) * 1.55
            weights[n["midi"] % 12] += ov_len * vel_w
        for n in lead_notes:
            n_on, n_end = n["onset_q"], n["onset_q"] + n["dur_q"]
            ov_len = min(b_f, n_end) - max(a_f, n_on)
            if ov_len <= 0.02:
                continue
            in_clust = id(n) in lead_cluster_ids
            role_mul = 2.05 if in_clust else (0.45 if acc_pool else (0.75 if lead_poly else 1.0))
            vel_w = (0.5 + n["velocity"] / 254.0) * role_mul
            weights[n["midi"] % 12] += ov_len * vel_w
        bass_cand_src = bass_notes or chords_notes or ([n for n in lead_notes if id(n) in lead_cluster_ids and n["midi"] <= 60] if lead_poly else [])
        for bn in bass_cand_src:
            n_on, n_end = bn["onset_q"], bn["onset_q"] + bn["dur_q"]
            if n_on < b_f - 0.02 and n_end > a_f + 0.02:
                if n_on <= a_f + 0.5 and bn["midi"] < lowest_pitch:
                    lowest_pitch = bn["midi"]
                    bass_pc = bn["midi"] % 12
        norm = math.sqrt(sum(w * w for w in weights))
        if norm <= 1e-6:
            return None, 0.0
        # Key diatonic prior keeps solo/sparse passages musically grounded
        key_root = NOTE_TO_PC.get(key[:-1] if key.endswith("m") else key, 0)
        scale_pcs = {(key_root + iv) % 12 for iv in ((0, 2, 3, 5, 7, 8, 10) if key.endswith("m") else (0, 2, 4, 5, 7, 9, 11))}
        best_sym, best_sc, best_root, best_ivs = None, -1e9, 0, (0, 4, 7)
        has_harm_voicing = bool(acc_pool or lead_poly)
        for root in range(12):
            for qual, ivs, prior in NATIVE_CHORD_TEMPLATES:
                chord_pcs = [(root + i) % 12 for i in ivs]
                dot = sum(weights[p] for p in chord_pcs)
                sc = (dot / (norm * math.sqrt(len(ivs)))) + prior
                if bass_pc is not None and bass_pc == root:
                    sc += 0.09
                if all(p in scale_pcs for p in chord_pcs):
                    sc += 0.025
                if not has_harm_voicing and qual not in ("", "m", "7", "m7", "maj7"):
                    sc -= 0.08  # Solo melody: prefer clean diatonic triads/7ths
                if sc > best_sc:
                    best_sc = sc
                    best_root = root
                    best_ivs = ivs
                    best_sym = _pc_name(root, prefer_flats) + qual
        if best_sym and bass_pc is not None and bass_pc != best_root and (bass_notes or (lead_poly and lowest_pitch <= 55)):
            if bass_pc in {(best_root + i) % 12 for i in best_ivs}:
                best_sym = f"{best_sym}/{_pc_name(bass_pc, prefer_flats)}"
        return best_sym, best_sc

    events: list[tuple[Fraction, str]] = []
    last_sym: str | None = None
    ov_by_bar: dict[int, list[tuple[Fraction, str]]] = defaultdict(list)
    unit_snap = Fraction(1, 8)  # 32nd-note grid safe across simple & compound meters
    for (ob, bt), sym in override_map.items():
        snapped_bt = max(Fraction(0), min(q_bar - unit_snap, round(bt / unit_snap) * unit_snap))
        ov_by_bar[ob].append((snapped_bt, sym))

    for b in range(n_bars):
        bar_start = b * q_bar
        bar_ovs = sorted(ov_by_bar.get(b) or [], key=lambda x: x[0])
        if bar_ovs:
            for bt_off, sym_raw in bar_ovs:
                nat_s, cols_s = _normalize_chord_symbol(sym_raw, prefer_flats)
                for c in cols_s:
                    if c not in extension_colors:
                        extension_colors.append(c)
                if nat_s and nat_s != last_sym:
                    events.append((bar_start + bt_off, nat_s))
                    last_sym = nat_s
            continue

        # Automatic sub-bar vs whole-bar detection
        whole_sym, whole_sc = _window_chord(float(bar_start), float(bar_start + q_bar))
        if half_q < q_bar and (acc_pool or lead_poly):
            h1_sym, h1_sc = _window_chord(float(bar_start), float(bar_start + half_q))
            h2_sym, h2_sc = _window_chord(float(bar_start + half_q), float(bar_start + q_bar))
            min_half_sc = min(h1_sc, h2_sc)
            if h1_sym and h2_sym and h1_sym != h2_sym and (
                min_half_sc >= max(0.72, whole_sc + 0.04)
                or min_half_sc >= max(0.84, whole_sc - 0.025)
            ):
                if h1_sym != last_sym:
                    events.append((bar_start, h1_sym))
                    last_sym = h1_sym
                if h2_sym != last_sym:
                    events.append((bar_start + half_q, h2_sym))
                    last_sym = h2_sym
                continue

        chosen = whole_sym or last_sym or (_pc_name(NOTE_TO_PC.get(key.rstrip("m"), 0), prefer_flats) + ("m" if key.endswith("m") else ""))
        if chosen and chosen != last_sym:
            events.append((bar_start, chosen))
            last_sym = chosen

    if not events:
        tonic_sym = _pc_name(NOTE_TO_PC.get(key.rstrip("m"), 0), prefer_flats) + ("m" if key.endswith("m") else "")
        events.append((Fraction(0), tonic_sym))
    return events, extension_colors


def _skyline_monophonic(notes: list[dict]) -> list[dict]:
    if not notes:
        return []
    by_on: dict[float, dict] = {}
    for n in sorted(notes, key=lambda x: (x["onset_q"], -x["midi"])):
        key_on = round(n["onset_q"], 4)
        if key_on not in by_on or n["midi"] > by_on[key_on]["midi"]:
            by_on[key_on] = dict(n)
    ordered = [by_on[k] for k in sorted(by_on)]
    out = []
    for item in ordered:
        if out:
            prev = out[-1]
            if prev["onset_q"] + prev["dur_q"] > item["onset_q"] - 1e-5:
                if item["midi"] < prev["midi"] and (prev["onset_q"] + prev["dur_q"] - item["onset_q"]) > 0.25:
                    continue
                prev["dur_q"] = max(0.0625, item["onset_q"] - prev["onset_q"])
        out.append(item)
    return [x for x in out if x["dur_q"] >= 0.0625]


def synthesize_guide_melody_tuples(
    session: dict,
    chord_events: list[tuple[Fraction, str]] | None = None,
    *,
    backing_only: bool = False,
) -> list[tuple[Fraction, Fraction, int]]:
    """Synthesize a voice-led, phrase-shaped monophonic Studio Guide Melody (`MIDI 63..77` treble register)
    from `chord_events` when a user only stamped chords/arpeggios/bass without a dedicated `lead` or `vocal` line."""
    if chord_events is None:
        chord_events, _ = extract_session_harmony(session)
    n_bars = int(session["bars"])
    q_bar = meter_quarters_per_bar(session["meter"])
    key_short = normalize_key_name(session.get("key") or "C")
    tonic_pc = NOTE_TO_PC.get(key_short.rstrip("m"), 0)
    is_min = key_short.endswith("m")
    scale_ivs = (0, 2, 3, 5, 7, 8, 10) if is_min else (0, 2, 4, 5, 7, 9, 11)
    scale_pcs = {(tonic_pc + iv) % 12 for iv in scale_ivs}

    reg_lo, reg_hi = (60, 72) if backing_only else (63, 77)
    prev_p = reg_lo + ((tonic_pc + (3 if is_min else 4)) % 12)
    if prev_p > reg_hi - 2:
        prev_p -= 12

    sec_by_bar: dict[int, str] = {}
    cur_sec = "verse"
    for r in session.get("sections") or []:
        sec_by_bar[int(r["bar"])] = str(r["label"])

    def _chord_sym_at(q_pos: Fraction) -> str:
        sym = chord_events[0][1] if chord_events else (key_short if is_min else key_short)
        for w, s_c in chord_events or []:
            if w <= q_pos:
                sym = s_c
        return sym

    def _pick_pitch(sym_str: str, center_p: int, offset_step: int = 0, use_scale: bool = False) -> int:
        voicing = chord_symbol_to_midi_voicing(sym_str, octave=4)
        pcs = scale_pcs if use_scale else {vp % 12 for vp in voicing}
        pool = [m for m in range(reg_lo, reg_hi + 1) if (m % 12) in pcs]
        if not pool:
            pool = [m for m in range(reg_lo, reg_hi + 1) if (m % 12) in scale_pcs] or [67]
        best_i = min(range(len(pool)), key=lambda i: abs(pool[i] - center_p))
        return pool[max(0, min(len(pool) - 1, best_i + offset_step))]

    out: list[tuple[Fraction, Fraction, int]] = []
    for b in range(n_bars):
        if b in sec_by_bar:
            cur_sec = sec_by_bar[b]
        b_start = b * q_bar
        if b == n_bars - 1 and n_bars >= 4:
            final_p = reg_lo + ((tonic_pc - (reg_lo % 12)) % 12)
            if abs((final_p + 12) - prev_p) < abs(final_p - prev_p) and final_p + 12 <= reg_hi:
                final_p += 12
            dur_end = max(Fraction(1, 1), q_bar - Fraction(1, 1)) if q_bar >= Fraction(2, 1) else q_bar
            out.append((b_start, dur_end, final_p))
            prev_p = final_p
            continue

        center = (reg_hi - 3) if cur_sec == "chorus" else (reg_lo + 5)
        sym0 = _chord_sym_at(b_start)
        if q_bar >= Fraction(4, 1):
            if b % 2 == 0:
                p1 = _pick_pitch(sym0, center if b % 4 == 0 else prev_p, 1 if b % 4 == 0 else 0)
                p2 = _pick_pitch(sym0, p1, 1, use_scale=True)
                sym_mid = _chord_sym_at(b_start + Fraction(2, 1))
                p3 = _pick_pitch(sym_mid, p2, -1)
                out.extend([
                    (b_start, Fraction(3, 2), p1),
                    (b_start + Fraction(3, 2), Fraction(1, 2), p2),
                    (b_start + Fraction(2, 1), Fraction(2, 1), p3),
                ])
                prev_p = p3
            else:
                p4 = _pick_pitch(sym0, prev_p, 0)
                p5 = _pick_pitch(sym0, p4, -1 if b % 4 == 3 else 1, use_scale=True)
                sym_mid2 = _chord_sym_at(b_start + Fraction(2, 1))
                p6 = _pick_pitch(sym_mid2, p5, 0)
                # Leave beat 3..4 as a 1-beat breathing rest so phrase & hook analysis segment cleanly
                out.extend([
                    (b_start, Fraction(1, 1), p4),
                    (b_start + Fraction(1, 1), Fraction(1, 1), p5),
                    (b_start + Fraction(2, 1), Fraction(1, 1), p6),
                ])
                prev_p = p6
        elif q_bar >= Fraction(3, 1):
            w1 = _pick_pitch(sym0, prev_p, 1 if b % 2 == 0 else 0)
            out.append((b_start, Fraction(2, 1), w1))
            if b % 2 == 0:
                w2 = _pick_pitch(sym0, w1, -1, use_scale=True)
                out.append((b_start + Fraction(2, 1), Fraction(1, 1), w2))
                prev_p = w2
            else:
                prev_p = w1
        else:
            d1 = _pick_pitch(sym0, prev_p, 1 if b % 2 == 0 else -1)
            out.append((b_start, q_bar if b % 2 == 0 else max(Fraction(1, 2), q_bar - Fraction(1, 2)), d1))
            prev_p = d1
    return out


def expand_short_loop_session(session_in: dict) -> dict:
    """Expand a short <= 12-bar loop (< 32s) into a structured ~44-52s `[verse] -> [chorus] -> [outro]` Studio song form
    with a resolved tonic final-bar chord so Studio never hits `semantic_cap` mid-phrase without an ending."""
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    n_bars = int(s["bars"])
    nom_s = float(s["nominal_seconds"])
    if n_bars > 12 or nom_s >= 32.0:
        return s
    repeats = max(2, min(6, int(round(48.0 / max(4.0, nom_s)))))
    if repeats <= 1:
        return s

    q_bar = float(s["quarters_per_bar"])
    active_q = n_bars * q_bar
    total_bars = n_bars * repeats
    final_bar_q = (total_bars - 1) * q_bar
    key_short = normalize_key_name(s.get("key") or "C")
    tonic_pc = NOTE_TO_PC.get(key_short.rstrip("m"), 0)
    prefer_flats = key_short in {"F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"}
    tonic_sym = (PC_NAMES_FLAT[tonic_pc] if prefer_flats else PC_NAMES_SHARP[tonic_pc]) + ("m" if key_short.endswith("m") else "")

    new_tracks = {}
    for tid, tr in s["tracks"].items():
        tiled = []
        for rep in range(repeats):
            off_q = rep * active_q
            for n in tr.get("notes") or []:
                st_q = round(float(n["onset_q"]) + off_q, 6)
                if tid != "perc" and st_q >= final_bar_q:
                    continue
                copy_n = dict(n, onset_q=st_q, raw_onset_q=st_q)
                tiled.append(copy_n)
        if tid == "lead" and tiled:
            cad_p = 60 + tonic_pc + (12 if 60 + tonic_pc < 62 else 0)
            tiled.append({
                "midi": cad_p, "velocity": 96, "onset_q": final_bar_q, "dur_q": max(1.0, q_bar - 1.0),
                "raw_onset_q": final_bar_q, "raw_dur_q": max(1.0, q_bar - 1.0), "raw_velocity": 96,
            })
        new_tracks[tid] = dict(tr, notes=tiled)

    new_custom = []
    for cp in s.get("custom_parts") or []:
        cp_tiled = []
        for rep in range(repeats):
            off_q = rep * active_q
            for n in cp.get("notes") or []:
                st_q = round(float(n["onset_q"]) + off_q, 6)
                if st_q >= final_bar_q:
                    continue
                cp_tiled.append(dict(n, onset_q=st_q, raw_onset_q=st_q))
        new_custom.append(dict(cp, notes=cp_tiled))

    base_harm, _ = extract_session_harmony(s)
    new_co = []
    for rep in range(repeats):
        bar_off = rep * n_bars
        for when_q, sym in base_harm:
            b_local = int(float(when_q) // q_bar)
            bt_rem = round(float(when_q) - b_local * q_bar, 4)
            t_bar = bar_off + b_local
            if t_bar < total_bars - 1:
                new_co.append({"bar": t_bar, "beat_q": bt_rem, "symbol": sym})
    new_co.append({"bar": total_bars - 1, "beat_q": 0.0, "symbol": tonic_sym})

    new_secs = []
    for rep in range(repeats):
        lbl = "outro" if rep == repeats - 1 else ("intro" if (repeats >= 4 and rep == 0) else ("chorus" if rep % 2 == 1 else "verse"))
        new_secs.append({"bar": rep * n_bars, "label": lbl})

    out = dict(
        s,
        bars=total_bars,
        nominal_seconds=round(total_bars * q_bar * (60.0 / int(s["bpm"])), 3),
        tracks=new_tracks,
        custom_parts=new_custom,
        sections=new_secs,
        chord_overrides=new_co,
    )
    return out


def weave_lead_and_counter(session: dict) -> tuple[list[tuple[Fraction, Fraction, int]], dict]:
    """Build the monophonic beat-domain melody note list `[(onset_q, dur_q, midi_pitch), ...]` on Studio's legal
    power-of-two grid (`1/8` quarter = 32nd note), weaving `counter` (or `chords` skyline) into rests >= 2 quarters."""
    total_q = Fraction(int(session["bars"])) * meter_quarters_per_bar(session["meter"])
    unit = Fraction(1, 8)  # 32nd note = 1/8 of a quarter note (`L:1/32` safe across all simple & /8 meters)

    lead_raw = session["tracks"]["lead"]["notes"] if session["tracks"]["lead"]["active"] else []
    vocal_raw = session["tracks"]["vocal"]["notes"] if ("vocal" in session["tracks"] and session["tracks"]["vocal"]["active"]) else []
    counter_raw = session["tracks"]["counter"]["notes"] if session["tracks"]["counter"]["active"] else []
    chords_raw = session["tracks"]["chords"]["notes"] if session["tracks"]["chords"]["active"] else []
    mel_custom = [
        n for cp in (session.get("custom_parts") or [])
        if cp.get("active") and cp.get("role") == "melody"
        for n in (cp.get("notes") or [])
    ]
    if mel_custom:
        lead_raw = sorted(list(lead_raw) + mel_custom, key=lambda x: (x["onset_q"], -x["midi"]))

    # When two-handed polyphonic piano was played onto `lead` (`chords` empty), separate RH treble melody from LH/inner chords
    if lead_raw and not chords_raw and _is_polyphonic_note_stream(lead_raw):
        rh_lead, inner_chords, _lh_bass = _decompose_grand_staff_notes(lead_raw, extract_lead=True)
        if rh_lead:
            lead_raw = quantize_note_list(rh_lead, grid="0", strength=0.0, legato_monophonic=False)
        if inner_chords:
            chords_raw = quantize_note_list(inner_chords, grid="0", strength=0.0, legato_monophonic=False)

    if not lead_raw and not vocal_raw and not counter_raw:
        # Check non-chord/non-bass custom parts (e.g. imported Alto/Tenor) before synthesizing a guide melody
        melodic_cps = [
            cp["notes"] for cp in (session.get("custom_parts") or [])
            if cp.get("active") and cp.get("role") not in ("chords", "bass") and cp.get("notes")
        ]
        if melodic_cps:
            counter_raw = max(melodic_cps, key=lambda nl: sum(int(x["midi"]) for x in nl) / len(nl))
        elif chords_raw or session.get("chord_overrides"):
            guide_tuples = synthesize_guide_melody_tuples(session)
            return guide_tuples, {"lead_notes": len(guide_tuples), "counter_fill_notes": 0, "ornaments_merged": 0, "synthesized_guide": True}

    if vocal_raw and len(vocal_raw) > len(lead_raw):
        primary_src = vocal_raw
        secondary_fill_pool = lead_raw + counter_raw if (lead_raw or counter_raw) else chords_raw
    else:
        primary_src = lead_raw if lead_raw else (vocal_raw if vocal_raw else (counter_raw if counter_raw else chords_raw))
        secondary_fill_pool = counter_raw if counter_raw else chords_raw
    lead_mono = _skyline_monophonic(primary_src)

    def _snap_q(val: float) -> Fraction:
        steps = int(math.floor(val / float(unit) + 0.5))
        return max(Fraction(0), steps * unit)

    placed: list[list] = []
    dropped_ornaments = 0
    for idx, n in enumerate(lead_mono):
        on_q = _snap_q(n["onset_q"])
        if on_q >= total_q:
            continue
        dur_q = max(unit, _snap_q(n["dur_q"]))
        if on_q + dur_q > total_q:
            dur_q = total_q - on_q
        if dur_q <= 0:
            continue
        if placed and on_q <= placed[-1][0]:
            if int(n["midi"]) > placed[-1][2]:
                placed[-1] = [placed[-1][0], dur_q, int(n["midi"])]
            else:
                dropped_ornaments += 1
            continue
        if placed and placed[-1][0] + placed[-1][1] > on_q:
            placed[-1][1] = on_q - placed[-1][0]
            if placed[-1][1] <= 0:
                placed.pop()
        placed.append([on_q, dur_q, int(n["midi"])])

    # Weave `counter` (or rhythmic `chords` topline) during lead/vocal rests >= 2.0 quarters (never when verbatim)
    woven_count = 0
    is_verbatim = session["handoff"].get("articulation") == "verbatim"
    if session["handoff"].get("weave_counter", True) and not is_verbatim and (lead_raw or vocal_raw) and secondary_fill_pool:
        fill_src = _skyline_monophonic(secondary_fill_pool)
        lead_med = sorted(p[2] for p in placed)[len(placed) // 2] if placed else 64
        rest_spans: list[tuple[Fraction, Fraction]] = []
        cursor = Fraction(0)
        for on_q, dur_q, _p in placed:
            if on_q - cursor >= Fraction(2, 1):
                rest_spans.append((cursor, on_q))
            cursor = on_q + dur_q
        if total_q - cursor >= Fraction(2, 1):
            rest_spans.append((cursor, total_q))

        fill_events: list[list] = []
        for r_lo, r_hi in rest_spans:
            for fn in fill_src:
                f_on = _snap_q(fn["onset_q"])
                f_dur = max(unit, _snap_q(fn["dur_q"]))
                if f_on < r_lo or f_on >= r_hi:
                    continue
                if f_on + f_dur > r_hi:
                    f_dur = r_hi - f_on
                if f_dur < unit:
                    continue
                pitch = int(fn["midi"])
                while pitch < lead_med - 12 and pitch + 12 <= 96:
                    pitch += 12
                while pitch > lead_med + 14 and pitch - 12 >= 48:
                    pitch -= 12
                if fill_events and f_on <= fill_events[-1][0]:
                    continue
                if fill_events and fill_events[-1][0] + fill_events[-1][1] > f_on:
                    fill_events[-1][1] = f_on - fill_events[-1][0]
                fill_events.append([f_on, f_dur, pitch])
                woven_count += 1
        placed = sorted(placed + fill_events, key=lambda x: x[0])
        # Final strict non-overlap pass
        for i in range(len(placed) - 1):
            if placed[i][0] + placed[i][1] > placed[i + 1][0]:
                placed[i][1] = placed[i + 1][0] - placed[i][0]
        placed = [p for p in placed if p[1] > 0]

    return [(p[0], p[1], p[2]) for p in placed], {
        "lead_notes": len(placed) - woven_count,
        "counter_fill_notes": woven_count,
        "ornaments_merged": dropped_ornaments,
    }


# --------------------------------------------------------------------------- Beat-Domain -> Studio ABC Compiler

def analyze_arrangement(session_in: dict) -> dict:
    """Inspect all 5 tracks + quantize/swing + sections to build structured Producer conditioning descriptors."""
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    n_bars = max(1, int(s["bars"]))
    q_bar = float(s["quarters_per_bar"])

    # 1. Percussion groove signature
    perc_notes = s["tracks"]["perc"]["notes"] if s["tracks"]["perc"]["active"] else []
    fam_counts: dict[str, int] = defaultdict(int)
    for n in perc_notes:
        fam = GM_DRUM_FAMILY.get(int(n["midi"]))
        if fam:
            fam_counts[fam] += 1

    perc_tags: list[str] = []
    small_hits = sum(fam_counts[k] for k in ("shaker", "tambourine", "cabasa", "claves", "conga_hi", "conga_lo", "clap", "triangle"))
    kit_hits = sum(fam_counts[k] for k in ("kick", "snare", "rim", "chh", "ohh"))
    orch_hits = sum(fam_counts[k] for k in ("timpani", "cymbal"))

    if perc_notes and s["handoff"].get("honor_percussion", True):
        if fam_counts["shaker"] and fam_counts["tambourine"]:
            perc_tags.append("crisp shaker and tambourine groove")
        elif fam_counts["shaker"]:
            perc_tags.append("steady sixteenth shaker pocket")
        elif fam_counts["tambourine"]:
            perc_tags.append("bright tambourine backbeat")
        if fam_counts["conga_hi"] or fam_counts["conga_lo"] or fam_counts["cabasa"] or fam_counts["claves"]:
            perc_tags.append("warm congas and hand percussion")
        if orch_hits and not kit_hits:
            perc_tags.append("dramatic timpani and cymbal swells")
        elif kit_hits:
            kicks_per_bar = fam_counts["kick"] / n_bars
            if kicks_per_bar >= 3.5:
                perc_tags.append("driving four-on-the-floor drum beat")
            elif fam_counts["rim"] > fam_counts["snare"]:
                perc_tags.append("intimate rimshot and brushed drums")
            else:
                perc_tags.append("tight punchy studio drum kit")

    # 2. Swing / groove feel
    swing = float(s["quantize"]["swing"])
    feel_tag = ""
    if swing >= 0.56:
        feel_tag = "warm swung pocket feel"
    elif str(s["quantize"]["grid"]).endswith("T") or s["meter"] in ("6/8", "9/8", "12/8"):
        feel_tag = "rolling compound triplet feel"

    # 3. Bass motion
    bass_notes = s["tracks"]["bass"]["notes"] if s["tracks"]["bass"]["active"] else []
    bass_tag = ""
    if bass_notes:
        b_per_bar = len(bass_notes) / n_bars
        avg_dur = sum(n["dur_q"] for n in bass_notes) / len(bass_notes)
        b_patch = s["tracks"]["bass"]["patch"]
        b_timbre = "upright bass" if b_patch == "upright_bass" else (
            "synth bass" if b_patch == "synth_bass" else (
                "bowed contrabass" if b_patch == "cello_bass" else "electric bass"
            )
        )
        if avg_dur >= 2.2:
            bass_tag = f"deep sustained {b_timbre} pedal"
        elif b_per_bar >= 5.0:
            bass_tag = f"syncopated {b_timbre} groove"
        else:
            bass_tag = f"warm walking {b_timbre}"

    # 4. Chords & Counter texture
    chords_notes = s["tracks"]["chords"]["notes"] if s["tracks"]["chords"]["active"] else []
    counter_notes = s["tracks"]["counter"]["notes"] if s["tracks"]["counter"]["active"] else []
    _, ext_colors = extract_session_harmony(s)
    comp_tag = ""
    if chords_notes:
        onsets = sorted({round(n["onset_q"], 3) for n in chords_notes})
        if len(onsets) / n_bars >= 6.0:
            comp_tag = "flowing arpeggiated keyboard accompaniment"
        elif ext_colors:
            comp_tag = ext_colors[0]
        else:
            c_patch = s["tracks"]["chords"]["patch"]
            comp_tag = "warm Rhodes chord voicings" if c_patch == "rhodes" else "rich piano and pad chords"
    counter_tag = ""
    if counter_notes:
        ct_patch = s["tracks"]["counter"]["patch"]
        counter_tag = "soaring string counterlines" if ct_patch == "strings" else (
            "warm French horn counterlines" if ct_patch == "french_horn" else "interlocking melodic counterlines"
        )

    # 5. Dynamic contour across bars
    early_vels, peak_vels = [], []
    for tid in ("lead", "chords", "bass", "counter"):
        for n in (s["tracks"][tid]["notes"] if s["tracks"][tid]["active"] else []):
            if n["onset_q"] < min(4.0 * q_bar, n_bars * q_bar * 0.35):
                early_vels.append(n["velocity"])
            else:
                peak_vels.append(n["velocity"])
    dynamic_tag = ""
    if early_vels and peak_vels and (sum(peak_vels) / len(peak_vels) - sum(early_vels) / len(early_vels)) >= 14:
        dynamic_tag = "gentle intro building to grand climax"

    return {
        "percussion_families": dict(fam_counts),
        "small_perc_hits": small_hits,
        "kit_hits": kit_hits,
        "orch_perc_hits": orch_hits,
        "perc_tags": perc_tags,
        "feel_tag": feel_tag,
        "bass_tag": bass_tag,
        "comp_tag": comp_tag,
        "counter_tag": counter_tag,
        "dynamic_tag": dynamic_tag,
        "extension_colors": ext_colors,
    }


def _vlq_encode(val: int) -> bytes:
    v = max(0, int(val))
    out = [v & 0x7F]
    v >>= 7
    while v > 0:
        out.insert(0, (v & 0x7F) | 0x80)
        v >>= 7
    return bytes(out)


def _vlq_decode(data: bytes, pos: int, end: int) -> tuple[int, int]:
    val = 0
    # SMF variable-length quantities use at most four bytes within a single track.
    for _ in range(4):
        if pos >= end:
            raise MidiStudioError("Incomplete MIDI event length or tick value.")
        b = data[pos]
        pos += 1
        val = (val << 7) | (b & 0x7F)
        if not (b & 0x80):
            return val, pos
    raise MidiStudioError("Invalid MIDI event length or tick value.")


def _encode_track(events: list[tuple[int, int, bytes]], *, end_tick: int = 0) -> bytes:
    """`events`: `[(tick, sort_order, raw_bytes), ...]`."""
    ordered = sorted(events, key=lambda x: (max(0, x[0]), x[1]))
    body = bytearray()
    last_tick = 0
    for tick, _ord, payload in ordered:
        t = max(last_tick, int(tick))
        body.extend(_vlq_encode(t - last_tick))
        body.extend(payload)
        last_tick = t
    # Preserve final rests when the last phrase belongs to a muted part.
    body.extend(_vlq_encode(max(0, end_tick - last_tick)))
    body.extend(b"\xff\x2f\x00")
    return b"MTrk" + struct.pack(">I", len(body)) + bytes(body)


def _meta_text(meta_type: int, text: str) -> bytes:
    raw = text.encode("utf-8")[:16380]
    return bytes([0xFF, meta_type & 0x7F]) + _vlq_encode(len(raw)) + raw


def export_session_to_midi_bytes(
    session_in: dict,
    *,
    route_a_safe: bool = False,
    backing_only: bool = False,
    expand_short_loop: bool = False,
) -> bytes:
    """Encode a `MidiStudioSession` into a Format-1 Standard MIDI File.

    - `route_a_safe=False` (default DAW / archival export): exports Conductor Track (Tempo, real Time Signature
      including `6/8`/`9/8`/`12/8`, Key Signature, Section Markers, Chord Text, and embedded Studio Session metadata)
      plus all 5 named MIDI tracks (`lead`, `chords`, `bass`, `counter`, and `perc` on GM Ch. 10).
    - `route_a_safe=True` (Engine Score-Import SMF for `ee rip` / `cover from-score` / Modal `rip_score`):
      1. Isolates and omits GM Ch. 10 drum notes from pitched tracks so `score_in.py` never mistakes hi-hats/shakers
         for chord tones or skyline melody (while preserving full Studio metadata in Track 0).
      2. Weaves `counter` rest-fills directly into Track 1 (`lead`) when `weave_counter` is enabled (or synthesizes a
         voice-led Octave-5 Studio Guide Melody when the user only stamped chords/arpeggios/bass).
      3. Synthesizes clean chord accompaniment voicings on Track 2 (`chords`) and root bass on Track 3 (`bass`) from
         detected/overridden harmony so `mode=full` always has accurate bar/sub-bar chords.
      4. Maps compound `/8` meters (`6/8`, `9/8`, `12/8`) onto Score Language v1's legal `/4` twin (`2/4`, `3/4`, `4/4`)
         with compound beat scaling so `midi_import.score_from_midi` (`N/4` with `2 <= N <= 7`) imports every bar cleanly!
    """
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    if route_a_safe and expand_short_loop:
        s = expand_short_loop_session(s)
    ppq = s.get("practice_ppq", PPQ_DEFAULT) if s.get("practice") else PPQ_DEFAULT
    min_ticks = 1 if s.get("practice") else 15
    n_num, n_den = meter_num_den(s["meter"])
    bpm = int(s["bpm"])
    is_compound_8 = route_a_safe and n_den == 8 and n_num in (6, 9, 12)

    if is_compound_8:
        # Score Language v1 S1 twin: 6/8 -> 2/4, 9/8 -> 3/4, 12/8 -> 4/4; 1 dotted-quarter beat = 1.5 SMF quarters
        eff_num, eff_den = n_num // 3, 4
        q_scale = 2.0 / 3.0
        eff_bpm = max(25.0, bpm * (2.0 / 3.0))
    elif route_a_safe and (n_den != 4 or not (2 <= n_num <= 7)):
        eff_num, eff_den = 4, 4
        q_scale = 1.0
        eff_bpm = float(bpm)
    else:
        eff_num, eff_den = n_num, n_den
        q_scale = 1.0
        eff_bpm = float(bpm)

    mpqn = max(1, int(round(60_000_000.0 / eff_bpm)))
    den_pow = int(round(math.log2(eff_den)))
    sf, is_min = KEY_SIG_SF.get(s["key"], (0, 0))
    sf_byte = (sf + 256) if sf < 0 else sf

    t0: list[tuple[int, int, bytes]] = [
        (0, 0, _meta_text(0x03, s["title"])),
        (0, 1, bytes([0xFF, 0x51, 0x03, (mpqn >> 16) & 0xFF, (mpqn >> 8) & 0xFF, mpqn & 0xFF])),
        (0, 2, bytes([0xFF, 0x58, 0x04, eff_num & 0xFF, den_pow & 0xFF, 24, 8])),
        (0, 3, bytes([0xFF, 0x59, 0x02, sf_byte & 0xFF, is_min & 0xFF])),
    ]
    # Compact Studio session header for round-trip `.mid` re-import and Producer conditioning
    compact_meta = {
        "schema": SCHEMA,
        "title": s["title"],
        "composer": s.get("composer") or "",
        "bpm": s["bpm"],
        "meter": s["meter"],
        "key": s["key"],
        "bars": s["bars"],
        "quantize": s["quantize"],
        "arp": s.get("arp") or _normalize_arp_config(None),
        "track_synths": {
            tid: s["tracks"][tid]["synth"]
            for tid in TRACK_IDS
            if s["tracks"].get(tid) and (s["tracks"][tid].get("synth") or {}).get("macro", "default") != "default"
        },
        "handoff": s["handoff"],
        "vocal_meta": s.get("vocal_meta") or {},
        "sections": s["sections"],
        "chord_overrides": s["chord_overrides"],
    }
    t0.append((0, 4, _meta_text(0x01, STUDIO_META_PREFIX + json.dumps(compact_meta, separators=(",", ":")))))

    q_bar = float(s["quarters_per_bar"])
    for sec in s["sections"]:
        tick = int(round(int(sec["bar"]) * q_bar * q_scale * ppq))
        t0.append((tick, 5, _meta_text(0x06, sec["label"])))

    if s.get("practice") and not route_a_safe:
        # Practice exports only written/edited markers, never inferred harmony.
        chord_events = [(row["bar"] * q_bar + row["beat_q"], row["symbol"]) for row in s["chord_overrides"]]
    else:
        chord_events, _ = extract_session_harmony(s)
    for when_q, sym in chord_events:
        tick = int(round(float(when_q) * q_scale * ppq))
        t0.append((tick, 6, _meta_text(0x01, STUDIO_CHORD_PREFIX + sym)))

    end_tick = int(s["bars"] * q_bar * ppq) if s.get("practice") and not route_a_safe else 0
    tracks_bin = [_encode_track(t0, end_tick=end_tick)]

    is_backing = backing_only or (route_a_safe and s["handoff"].get("deliverable_mode") == "backing")

    if route_a_safe:
        weave_meta: dict = {}
        if is_backing:
            # Backing Track Mode: drive Track 1 from accompaniment ostinato (`counter` -> guide melody)
            bg_src = dict(s)
            bg_tracks = dict(s["tracks"])
            bg_tracks["lead"] = dict(bg_tracks["lead"], notes=[], active=False)
            if "vocal" in bg_tracks:
                bg_tracks["vocal"] = dict(bg_tracks["vocal"], notes=[], active=False)
            bg_src["tracks"] = bg_tracks
            lead_tuples, weave_meta = weave_lead_and_counter(bg_src)
            if not lead_tuples and chord_events:
                lead_tuples = synthesize_guide_melody_tuples(s, chord_events, backing_only=True)
                weave_meta = {"synthesized_guide": True}
        else:
            lead_tuples, weave_meta = weave_lead_and_counter(s)

        t_lead: list[tuple[int, int, bytes]] = [
            (0, 0, _meta_text(0x03, "lead")),
            (0, 1, bytes([0xC0, s["tracks"]["lead"]["gm_program"] & 0x7F])),
        ]
        for on_q, dur_q, pitch in lead_tuples:
            st = int(round(float(on_q) * q_scale * ppq))
            en = max(st + 20, int(round(float(on_q + dur_q) * q_scale * ppq)))
            t_lead.append((st, 3, bytes([0x90, pitch & 0x7F, 92 if is_backing else 100])))
            t_lead.append((en, 2, bytes([0x80, pitch & 0x7F, 0])))
        if len(t_lead) > 2:
            tracks_bin.append(_encode_track(t_lead))

        # If two-handed polyphonic piano was played onto `lead` while `chords`/`bass` are empty, extract played chords & bass
        decomp_chords: list[dict] = []
        decomp_bass: list[dict] = []
        lead_tr_notes = s["tracks"]["lead"]["notes"] if s["tracks"]["lead"]["active"] else []
        chords_notes = s["tracks"]["chords"]["notes"] if s["tracks"]["chords"]["active"] else []
        bass_notes = s["tracks"]["bass"]["notes"] if s["tracks"]["bass"]["active"] else []
        if lead_tr_notes and not chords_notes and _is_polyphonic_note_stream(lead_tr_notes):
            _rh_l, raw_dc_ch, raw_dc_bs = _decompose_grand_staff_notes(lead_tr_notes, extract_lead=True)
            decomp_chords = quantize_note_list(raw_dc_ch, grid="0", strength=0.0, legato_monophonic=False)
            decomp_bass = quantize_note_list(raw_dc_bs, grid="0", strength=0.0, legato_monophonic=False)
            if decomp_chords:
                chords_notes = decomp_chords
            if decomp_bass and not bass_notes:
                bass_notes = decomp_bass

        # Track 2: Chords (voiced block harmony pads when guide was synthesized or chords empty, else user chords)
        use_clean_pad_voicings = bool(weave_meta.get("synthesized_guide")) or not chords_notes
        t_chords: list[tuple[int, int, bytes]] = [
            (0, 0, _meta_text(0x03, "chords")),
            (0, 1, bytes([0xC1, s["tracks"]["chords"]["gm_program"] & 0x7F])),
        ]
        if not use_clean_pad_voicings and chords_notes:
            for n in chords_notes:
                st = int(round(n["onset_q"] * q_scale * ppq))
                en = max(st + 20, int(round((n["onset_q"] + n["dur_q"]) * q_scale * ppq)))
                t_chords.append((st, 3, bytes([0x91, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
                t_chords.append((en, 2, bytes([0x81, n["midi"] & 0x7F, 0])))
        elif chord_events:
            total_q = Fraction(int(s["bars"])) * meter_quarters_per_bar(s["meter"])
            for idx_c, (when_q, sym) in enumerate(chord_events):
                stop_q = chord_events[idx_c + 1][0] if idx_c + 1 < len(chord_events) else total_q
                voicing = chord_symbol_to_midi_voicing(sym, octave=3)
                st = int(round(float(when_q) * q_scale * ppq))
                en = max(st + 30, int(round(float(stop_q) * q_scale * ppq)) - 4)
                for vp in voicing:
                    t_chords.append((st, 3, bytes([0x91, vp & 0x7F, 74])))
                    t_chords.append((en, 2, bytes([0x81, vp & 0x7F, 0])))
        if len(t_chords) > 2:
            tracks_bin.append(_encode_track(t_chords))

        # Track 3: Bass (user bass if present, else root bass anchors from `chord_events` so bar_chord gets BASS_BONUS)
        if bass_notes:
            t_bass: list[tuple[int, int, bytes]] = [
                (0, 0, _meta_text(0x03, "bass")),
                (0, 1, bytes([0xC2, s["tracks"]["bass"]["gm_program"] & 0x7F])),
            ]
            for n in bass_notes:
                st = int(round(n["onset_q"] * q_scale * ppq))
                en = max(st + 20, int(round((n["onset_q"] + n["dur_q"]) * q_scale * ppq)))
                t_bass.append((st, 3, bytes([0x92, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
                t_bass.append((en, 2, bytes([0x82, n["midi"] & 0x7F, 0])))
            tracks_bin.append(_encode_track(t_bass))
        elif chord_events and s["handoff"].get("keep_harmony", True):
            total_q_b = Fraction(int(s["bars"])) * meter_quarters_per_bar(s["meter"])
            t_bass_syn: list[tuple[int, int, bytes]] = [
                (0, 0, _meta_text(0x03, "bass")),
                (0, 1, bytes([0xC2, 32])),
            ]
            for idx_b, (when_q, sym) in enumerate(chord_events):
                stop_q = chord_events[idx_b + 1][0] if idx_b + 1 < len(chord_events) else total_q_b
                v_b = chord_symbol_to_midi_voicing(sym, octave=2)
                root_b = max(34, min(47, v_b[0]))
                st = int(round(float(when_q) * q_scale * ppq))
                en = max(st + 30, int(round(float(stop_q) * q_scale * ppq)) - 6)
                t_bass_syn.append((st, 3, bytes([0x92, root_b & 0x7F, 90])))
                t_bass_syn.append((en, 2, bytes([0x82, root_b & 0x7F, 0])))
            if len(t_bass_syn) > 2:
                tracks_bin.append(_encode_track(t_bass_syn))
    else:
        for spec in TRACK_SPECS:
            tid = spec["id"]
            if is_backing and tid in ("lead", "vocal"):
                continue
            tr = s["tracks"].get(tid)
            if not tr or not tr["active"] or not tr["notes"]:
                continue
            ch = int(spec["channel"]) & 0x0F
            t_ev: list[tuple[int, int, bytes]] = [(0, 0, _meta_text(0x03, tid))]
            if ch != DRUM_CHANNEL:
                t_ev.append((0, 1, bytes([0xC0 | ch, tr["gm_program"] & 0x7F])))
            for n in tr["notes"]:
                st = int(round(n["onset_q"] * ppq))
                en = max(st + min_ticks, int(round((n["onset_q"] + n["dur_q"]) * ppq)))
                t_ev.append((st, 3, bytes([0x90 | ch, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
                t_ev.append((en, 2, bytes([0x80 | ch, n["midi"] & 0x7F, 0])))
            tracks_bin.append(_encode_track(t_ev))

        for cp in s.get("custom_parts") or []:
            if not cp.get("active") or not cp.get("notes"):
                continue
            if is_backing and cp.get("role") == "melody":
                continue
            ch = int(cp.get("channel", 5)) & 0x0F
            cp_tag = "@ELEMUSIC_PART:" + json.dumps({
                "id": cp["id"], "name": cp["name"], "role": cp["role"],
                "patch": cp["patch"], "volume": cp["volume"], "pan": cp["pan"],
            }, separators=(",", ":"))
            t_cp: list[tuple[int, int, bytes]] = [
                (0, 0, _meta_text(0x03, cp["name"])),
                (0, 0, _meta_text(0x01, cp_tag)),
                (0, 1, bytes([0xC0 | ch, int(cp.get("gm_program", 48)) & 0x7F])),
            ]
            for n in cp["notes"]:
                st = int(round(n["onset_q"] * ppq))
                en = max(st + min_ticks, int(round((n["onset_q"] + n["dur_q"]) * ppq)))
                t_cp.append((st, 3, bytes([0x90 | ch, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
                t_cp.append((en, 2, bytes([0x80 | ch, n["midi"] & 0x7F, 0])))
            tracks_bin.append(_encode_track(t_cp))

    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks_bin), ppq)
    return header + b"".join(tracks_bin)


def chord_symbol_to_midi_voicing(symbol: str, *, octave: int = 4) -> list[int]:
    """Convert a chord symbol (`Dm7`, `G7/B`, `Cmaj7`, `F#m7b5`) to closed studio MIDI pitches."""
    m = re.match(r"^([A-G](?:#|b)?)(.*?)(?:/([A-G](?:#|b)?))?$", str(symbol or "C").strip())
    if not m:
        return [48, 52, 55]
    root_pc = NOTE_TO_PC.get(m.group(1), 0)
    qual = m.group(2).strip()
    bass_s = m.group(3)
    iv_map = {t[0]: t[1] for t in NATIVE_CHORD_TEMPLATES}
    ivs = iv_map.get(qual, (0, 4, 7))
    base_midi = (octave + 1) * 12 + root_pc
    pitches = [base_midi + iv for iv in ivs]
    if bass_s and bass_s in NOTE_TO_PC:
        b_midi = octave * 12 + NOTE_TO_PC[bass_s]
        pitches = [b_midi] + pitches
    return [max(24, min(96, p)) for p in pitches]


def _midi_practice_session(
    *,
    streams: dict[tuple[int, int], list[tuple[int, int, int, int]]],
    track_names: dict[int, str],
    programs: dict[tuple[int, int], int],
    ppq: int,
    end_tick: int,
    tempos: dict[int, int],
    meters: dict[int, str],
    key: str,
    fallback_title: str,
    warnings: set[str],
) -> dict:
    """Keep explicit (track, channel) pairs, even across unisons and voice crossings."""
    if not streams:
        raise MidiStudioError("This MIDI file has no playable notes. Choose a file with pitched parts or drums.")

    # Studio has a single bar grid. A changing meter would place the loop boundaries on wrong beats.
    meter = meters.get(0, "4/4")
    if any(value != meter for value in meters.values()):
        raise MidiStudioError("This piece changes time signature. Export a section in one meter for practice.")
    if meter == "2/2":
        meter = "4/4"
        warnings.add("Cut time is shown as 4/4 with the same bar lengths.")
    if meter not in SUPPORTED_METERS:
        raise MidiStudioError(f"Practice cannot display {meter}. Export a section in a supported meter.")
    us = tempos.get(0, 500000)
    exact_bpm = 60_000_000 / us
    bpm = max(36, min(260, round(exact_bpm)))
    if any(value != us for value in tempos.values()):
        warnings.add(f"This piece changes tempo. Practice uses a steady {bpm} BPM.")
    elif abs(bpm - exact_bpm) > 0.01:
        warnings.add(f"Studio uses whole tempos from 36 to 260 BPM. Practice starts at {bpm} BPM.")

    # Labels are editable. Keep a separate source description so repeated names and
    # anonymous channels can always be identified after renaming or grouping.
    counts = Counter(track for track, _ in streams)
    names = Counter(track_names.get(track, "")[:64].casefold() for track in counts)
    parts = []
    for (track, channel), spans in sorted(streams.items()):
        name = track_names.get(track, "")
        location = f"Track {track + 1}, channel {channel + 1}"
        drum = channel == DRUM_CHANNEL
        if not name:
            label = f"Drums · {location}" if drum else location
        else:
            suffix = ""
            if names[name[:64].casefold()] > 1:
                suffix += f" · Track {track + 1}"
            if counts[track] > 1:
                suffix += f" · Ch {channel + 1}"
            label = name[:64 - len(suffix)] + suffix
        program = programs.get((track, channel))
        source = location + (f" · GM {program + 1}" if program is not None and not drum else "")
        if name:
            source += f" · {name}"
        parts.append({
            "id": f"part_{len(parts) + 1}",
            "name": label,
            "source_label": source,
            "role": "counter",
            "patch": "studio_perc" if drum else "piano",
            "volume": 0.9,
            "pan": 0.0,
            "notes": [
                {"midi": pitch, "raw_onset_q": start / ppq,
                 "raw_dur_q": (stop - start) / ppq, "raw_velocity": velocity}
                for start, stop, pitch, velocity in spans
            ],
        })
    if len(parts) == 1:
        warnings.add("This file has one MIDI part. Its notes stay together.")
    elif any(count > 1 for count in counts.values()) or any(count > 1 for count in names.values()) or "" in names:
        warnings.add("Listen to the numbered tracks or channels and name them before practicing.")
    title = track_names.get(0, "") if 0 not in counts else ""
    if not title or title.casefold() in {"tempo", "conductor", "tempo track", "conductor track"}:
        title = fallback_title
    session = normalize_session({
        "practice": True, "practice_ppq": ppq,
        "title": title,
        "bpm": bpm, "meter": meter, "key": key,
        "bars": math.ceil(Fraction(end_tick, ppq) / meter_quarters_per_bar(meter)),
        "custom_parts": parts,
    })
    session["practice_warnings"] = sorted(warnings)
    return session


def import_midi_to_session(data: bytes, *, fallback_title: str = "Imported MIDI", practice: bool = False) -> dict:
    """Import SMF 0 or 1. Practice preserves source lines before arrangement-role assignment."""
    if len(data) < 14 or data[:4] != b"MThd":
        raise MidiStudioError("Not a valid Standard MIDI File (missing MThd header).")
    hdr_len = struct.unpack(">I", data[4:8])[0]
    _fmt, n_trks, division = struct.unpack(">HHH", data[8:14])
    if division & 0x8000 or division == 0:
        raise MidiStudioError("SMPTE timecode MIDI files are not supported; export with PPQ musical ticks.")
    ppq = division
    pos = 8 + hdr_len
    if practice and (_fmt not in (0, 1) or n_trks == 0 or (_fmt == 0 and n_trks != 1)):
        raise MidiStudioError("Practice needs a single piece. Export it as MIDI type 0 or 1.")
    if practice and (hdr_len < 6 or pos > len(data)):
        raise MidiStudioError("The MIDI header is incomplete.")
    practice_warnings: set[str] = set()
    tempos: dict[int, int] = {}
    meters: dict[int, str] = {}
    end_tick = 0
    note_counts: Counter[tuple[int, int]] = Counter()
    event_count = 0

    bpm = 120
    meter = "4/4"
    key = "auto"
    embedded_meta: dict | None = None
    sections_raw: list[tuple[int, str]] = []
    chord_markers: list[tuple[int, str]] = []
    smf_lyric_events: list[tuple[int, str]] = []
    # Per `(track_idx, channel)` spans: `[(on_tick, off_tick, pitch, vel)]`
    chan_notes: dict[tuple[int, int], list[tuple[int, int, int, int]]] = defaultdict(list)
    chan_prog: dict[tuple[int, int], int] = {}
    track_names: dict[int, str] = {}
    track_part_meta: dict[int, dict] = {}

    for t_idx in range(n_trks):
        if pos + 8 > len(data) or data[pos:pos + 4] != b"MTrk":
            if practice:
                raise MidiStudioError("A MIDI track is missing or damaged. Export the piece again.")
            break
        t_len = struct.unpack(">I", data[pos + 4:pos + 8])[0]
        if practice and pos + 8 + t_len > len(data):
            raise MidiStudioError("This MIDI track is incomplete. Export the piece again.")
        t_end = min(len(data), pos + 8 + t_len)
        cur = pos + 8
        tick = 0
        running_status = 0
        open_notes: dict[tuple[int, int], deque[tuple[int, int]]] = defaultdict(deque)

        while cur < t_end:
            dt, cur = _vlq_decode(data, cur, t_end)
            tick += dt
            if practice:
                event_count += 1
                if event_count > 500_000:
                    raise MidiStudioError("This MIDI file contains too many events. Export a shorter section.")
            if cur >= t_end:
                if practice:
                    raise MidiStudioError("A MIDI event is incomplete.")
                break
            b0 = data[cur]
            if b0 == 0xFF:
                cur += 1
                if cur >= t_end:
                    if practice:
                        raise MidiStudioError("A MIDI metadata event is incomplete.")
                    break
                m_type = data[cur]
                cur += 1
                m_len, cur = _vlq_decode(data, cur, t_end)
                if practice and cur + m_len > t_end:
                    raise MidiStudioError("MIDI metadata exceeds its track length.")
                m_bytes = data[cur:cur + m_len]
                cur += m_len
                if practice:
                    if m_type == 0x51:
                        if m_len != 3 or not int.from_bytes(m_bytes, "big"):
                            raise MidiStudioError("Invalid MIDI tempo.")
                        tempos[tick] = int.from_bytes(m_bytes, "big")
                    elif m_type == 0x58:
                        if m_len < 2 or m_bytes[0] == 0 or m_bytes[1] > 7:
                            raise MidiStudioError("Invalid MIDI time signature.")
                        meters[tick] = f"{m_bytes[0]}/{1 << m_bytes[1]}"
                    elif m_type == 0x03 and t_idx not in track_names:
                        try:
                            decoded = m_bytes[:1024].decode("utf-8")
                        except UnicodeDecodeError:
                            decoded = m_bytes[:1024].decode("cp1252", errors="replace")
                        name = _practice_label(decoded, 96)
                        if name:
                            track_names[t_idx] = name
                    # Ignore embedded Studio metadata, lyrics and markers. They must
                    # never reroute, retime or rename the actual MIDI streams.
                    if m_type != 0x59:
                        continue
                if m_type == 0x51 and len(m_bytes) == 3 and bpm == 120:
                    us = int.from_bytes(m_bytes, "big")
                    if us > 0:
                        bpm = max(36, min(260, int(round(60_000_000 / us))))
                elif m_type == 0x58 and len(m_bytes) >= 2:
                    n_ts, d_ts = m_bytes[0], 2 ** m_bytes[1]
                    cand_m = f"{n_ts}/{d_ts}"
                    if cand_m in SUPPORTED_METERS:
                        meter = cand_m
                    elif (n_ts, d_ts) == (2, 2):
                        meter = "4/4"
                elif m_type == 0x59 and len(m_bytes) == 2 and key == "auto":
                    sf_v = m_bytes[0] - 256 if m_bytes[0] > 127 else m_bytes[0]
                    k_found = SF_TO_KEY.get((sf_v, 1 if m_bytes[1] else 0))
                    if k_found:
                        key = k_found
                elif m_type in (0x01, 0x03, 0x05, 0x06):
                    txt_raw = m_bytes.decode("utf-8", errors="ignore")
                    txt = txt_raw.strip()
                    if m_type == 0x05 and txt:
                        smf_lyric_events.append((tick, txt_raw))
                    elif m_type == 0x03 and txt and t_idx not in track_names:
                        track_names[t_idx] = txt
                    elif m_type == 0x01 and txt.startswith(STUDIO_META_PREFIX):
                        try:
                            parsed_m = json.loads(txt[len(STUDIO_META_PREFIX):])
                            if isinstance(parsed_m, dict):
                                embedded_meta = parsed_m
                        except ValueError:
                            pass
                    elif m_type == 0x01 and txt.startswith("@ELEMUSIC_PART:"):
                        try:
                            parsed_pm = json.loads(txt[len("@ELEMUSIC_PART:"):])
                            if isinstance(parsed_pm, dict):
                                track_part_meta[t_idx] = parsed_pm
                        except ValueError:
                            pass
                    elif m_type == 0x01 and txt.startswith(STUDIO_CHORD_PREFIX):
                        chord_markers.append((tick, txt[len(STUDIO_CHORD_PREFIX):].strip()))
                    elif m_type == 0x06 and txt:
                        sections_raw.append((tick, txt.lower()))
            elif b0 in (0xF0, 0xF7):
                cur += 1
                s_len, cur = _vlq_decode(data, cur, t_end)
                cur += s_len
                if practice and cur > t_end:
                    raise MidiStudioError("A MIDI system event exceeds its track length.")
            else:
                if b0 & 0x80:
                    running_status = b0
                    cur += 1
                status = running_status
                cmd = status & 0xF0
                ch = status & 0x0F
                if practice:
                    length = 1 if cmd in (0xC0, 0xD0) else 2
                    if not 0x80 <= status <= 0xEF or cur + length > t_end or max(data[cur:cur + length]) > 127:
                        raise MidiStudioError("Invalid or incomplete MIDI channel event.")
                if cmd in (0xC0, 0xD0):
                    val = data[cur] if cur < t_end else 0
                    cur += 1
                    if cmd == 0xC0:
                        chan_prog.setdefault((t_idx, ch), val)
                elif cmd in (0x80, 0x90, 0xA0, 0xB0, 0xE0):
                    d1 = data[cur] if cur < t_end else 0
                    d2 = data[cur + 1] if cur + 1 < t_end else 0
                    cur += 2
                    if practice and (cmd == 0xE0 or (cmd == 0xB0 and d1 == 64)):
                        practice_warnings.add("The guide plays written notes without pitch bends or sustain pedal.")
                    if cmd == 0x90 and d2 > 0:
                        if practice:
                            note_counts[(t_idx, ch)] += 1
                            if len(note_counts) > 12:
                                raise MidiStudioError("Practice supports 12 parts. Choose up to 12 tracks or channels and export again.")
                            if note_counts[(t_idx, ch)] > 8000:
                                raise MidiStudioError("One practice part exceeds 8,000 notes. Export a shorter section.")
                            if open_notes[(ch, d1)]:
                                practice_warnings.add("Some notes overlap at the same pitch. Check their lengths by ear.")
                        open_notes[(ch, d1)].append((tick, d2))
                    elif cmd == 0x80 or (cmd == 0x90 and d2 == 0):
                        stack = open_notes.get((ch, d1))
                        if stack:
                            on_t, vel = stack.popleft()
                            if practice and tick <= on_t:
                                raise MidiStudioError("A note has no duration. Correct it in the MIDI file and try again.")
                            if tick > on_t:
                                chan_notes[(t_idx, ch)].append((on_t, tick, d1, vel))
                else:
                    break

        end_tick = max(end_tick, tick)
        for (ch, pitch), leftovers in open_notes.items():
            if practice and leftovers:
                raise MidiStudioError("A MIDI note has no ending. Export the complete piece again.")
            for on_t, vel in leftovers:
                chan_notes[(t_idx, ch)].append((on_t, on_t + ppq // 2, pitch, vel))
        pos = t_end

    if practice:
        if pos != len(data):
            raise MidiStudioError("MIDI track count does not match the file. Export the piece again.")
        return _midi_practice_session(
            streams=chan_notes, track_names=track_names, programs=chan_prog, ppq=ppq,
            end_tick=end_tick, tempos=tempos, meters=meters, key=key,
            fallback_title=fallback_title, warnings=practice_warnings,
        )

    # Route parsed `(t_idx, ch)` streams into the 6 core Studio tracks + `custom_parts`
    bucket: dict[str, list[dict]] = {tid: [] for tid in TRACK_IDS}
    track_patches: dict[str, str] = {}
    custom_parts_parsed: list[dict] = []
    pitched_streams = []

    def _gm_to_patch(prog_num: int) -> str:
        if 4 <= prog_num <= 7:
            return "rhodes"
        if 8 <= prog_num <= 15:
            return "pluck"
        if 24 <= prog_num <= 31:
            return "nylon_guitar"
        if prog_num == 32:
            return "upright_bass"
        if 33 <= prog_num <= 35:
            return "electric_bass"
        if 36 <= prog_num <= 39:
            return "synth_bass"
        if prog_num == 40:
            return "solo_violin"
        if prog_num in (42, 43):
            return "cello_bass"
        if prog_num == 46:
            return "harp"
        if 48 <= prog_num <= 51:
            return "strings"
        if 52 <= prog_num <= 54:
            return "vocal_lead"
        if 56 <= prog_num <= 63:
            return "french_horn"
        if 64 <= prog_num <= 71:
            return "alto_sax"
        if 72 <= prog_num <= 79:
            return "flute"
        if 80 <= prog_num <= 87:
            return "synth"
        if 88 <= prog_num <= 95:
            return "pad"
        return "piano"

    for (t_idx, ch), spans in chan_notes.items():
        if not spans:
            continue
        t_name = (track_names.get(t_idx) or "").strip().lower()
        notes_q = [{
            "midi": p,
            "raw_onset_q": round(on_t / ppq, 6),
            "raw_dur_q": round(max(0.03125, (off_t - on_t) / ppq), 6),
            "raw_velocity": vel,
        } for on_t, off_t, p, vel in spans]

        if t_idx in track_part_meta:
            pm = track_part_meta[t_idx]
            custom_parts_parsed.append({
                "id": pm.get("id") or f"part_{len(custom_parts_parsed) + 1}",
                "name": pm.get("name") or track_names.get(t_idx) or f"Part {len(custom_parts_parsed) + 1}",
                "role": pm.get("role") or "counter",
                "patch": pm.get("patch") or pm.get("preset") or _gm_to_patch(chan_prog.get((t_idx, ch), 48)),
                "volume": pm.get("volume", 0.95),
                "pan": pm.get("pan", 0.0),
                "notes": notes_q,
            })
        elif ch == DRUM_CHANNEL or t_name in ("perc", "drums"):
            for n in notes_q:
                fam = GM_DRUM_FAMILY.get(n["midi"])
                if fam:
                    canon_midi = next((pv["midi"] for pv in PERC_VOICES if pv["id"] == fam), n["midi"])
                    n["midi"] = canon_midi
            bucket["perc"].extend(notes_q)
        elif t_name in ("lead", "chords", "bass", "counter", "vocal"):
            bucket[t_name].extend(notes_q)
            if (t_idx, ch) in chan_prog and t_name not in track_patches:
                track_patches[t_name] = _gm_to_patch(chan_prog[(t_idx, ch)])
        else:
            prog = chan_prog.get((t_idx, ch), 0)
            pitches = [n["midi"] for n in notes_q]
            med_pitch = sorted(pitches)[len(pitches) // 2]
            onsets = [round(n["raw_onset_q"], 3) for n in notes_q]
            poly_share = 1.0 - (len(set(onsets)) / max(1, len(onsets)))
            pitched_streams.append({
                "notes": notes_q, "prog": prog, "med_pitch": med_pitch, "poly_share": poly_share,
                "name": t_name, "orig_name": (track_names.get(t_idx) or "").strip(),
            })

    # Classify unassigned pitched streams from external DAW `.mid` files (preserving extra tracks as `custom_parts`!)
    for st in pitched_streams:
        prog = st["prog"]
        p_patch = _gm_to_patch(prog)
        if (32 <= prog <= 39 or "bass" in st["name"] or (st["med_pitch"] < 52 and st["poly_share"] < 0.2)) and not bucket["bass"]:
            bucket["bass"].extend(st["notes"])
            track_patches["bass"] = p_patch if p_patch in ("upright_bass", "electric_bass", "synth_bass", "cello_bass") else "upright_bass"
        elif (52 <= prog <= 54 or "vox" in st["name"] or "vocal" in st["name"] or "sing" in st["name"]) and not bucket["vocal"]:
            bucket["vocal"].extend(st["notes"])
            track_patches["vocal"] = "vocal_lead"
        elif (st["poly_share"] >= 0.22 or "chord" in st["name"] or "pad" in st["name"] or "comp" in st["name"]) and not bucket["chords"]:
            bucket["chords"].extend(st["notes"])
            track_patches["chords"] = p_patch if p_patch != "vocal_lead" else "piano"
        elif not bucket["lead"]:
            bucket["lead"].extend(st["notes"])
            track_patches["lead"] = p_patch if p_patch != "vocal_lead" else "piano"
        elif not bucket["counter"]:
            cur_med = sorted(n["midi"] for n in bucket["lead"])[len(bucket["lead"]) // 2]
            if st["med_pitch"] > cur_med + 4:
                bucket["counter"].extend(bucket["lead"])
                track_patches["counter"] = track_patches.get("lead", "strings")
                bucket["lead"] = list(st["notes"])
                track_patches["lead"] = p_patch
            else:
                bucket["counter"].extend(st["notes"])
                track_patches["counter"] = p_patch if p_patch != "piano" else "strings"
        elif len(custom_parts_parsed) < 12:
            custom_parts_parsed.append({
                "id": f"part_{len(custom_parts_parsed) + 1}",
                "name": st["orig_name"] or f"Part {len(custom_parts_parsed) + 1}",
                "role": "chords" if st["poly_share"] >= 0.22 else "counter",
                "patch": p_patch,
                "volume": 0.95,
                "pan": 0.18 if len(custom_parts_parsed) % 2 == 0 else -0.18,
                "notes": st["notes"],
            })
        else:
            bucket["counter"].extend(st["notes"])

    # If a single-track piano file has both hands merged into `chords` and `lead` is empty, decompose into `lead` + `chords` + `bass`!
    if not bucket["lead"] and bucket["chords"] and len(chan_notes) == 1 and embedded_meta is None:
        lead_sp, chords_sp, bass_sp = _decompose_grand_staff_notes(bucket["chords"], extract_lead=True)
        bucket["lead"] = lead_sp
        bucket["chords"] = chords_sp
        if not bucket["bass"] and bass_sp:
            bucket["bass"] = bass_sp
            track_patches.setdefault("bass", "upright_bass")
        track_patches.setdefault("lead", "piano")
        track_patches.setdefault("chords", "piano")

    q_bar = float(meter_quarters_per_bar(meter))
    sections_parsed = []
    for tick, lbl in sections_raw:
        b_idx = int(round((tick / ppq) / q_bar))
        mapped = SECTION_SYNONYMS.get(lbl)
        if mapped:
            sections_parsed.append({"bar": max(0, b_idx), "label": mapped})

    co_parsed = []
    for tick, sym in chord_markers:
        q_pos = tick / ppq
        b_idx = int(q_pos // q_bar)
        bt_rem = round(q_pos - b_idx * q_bar, 4)
        co_parsed.append({"bar": max(0, b_idx), "beat_q": bt_rem, "symbol": sym})

    vocal_meta_out = dict((embedded_meta or {}).get("vocal_meta") or {})
    if not vocal_meta_out.get("lyrics") and smf_lyric_events:
        smf_lyric_events.sort(key=lambda x: x[0])
        joined_lyr = "".join(
            ("\n" if tok.startswith(("\n", "\r", "/")) else (" " if idx_l > 0 and not prev_tok.endswith(("-", " ", "\n")) else ""))
            + tok.lstrip("/\r\n")
            for idx_l, ((_t, tok), (_pt, prev_tok)) in enumerate(zip(smf_lyric_events, [(0, "")] + smf_lyric_events[:-1]))
        ).strip()
        if joined_lyr:
            vocal_meta_out["lyrics"] = joined_lyr if joined_lyr.startswith("[") else ("[Verse]\n" + joined_lyr)

    emb_synths = (embedded_meta or {}).get("track_synths") if isinstance((embedded_meta or {}).get("track_synths"), dict) else {}
    raw_doc = {
        "schema": SCHEMA,
        "title": (embedded_meta or {}).get("title") or track_names.get(0) or fallback_title,
        "composer": (embedded_meta or {}).get("composer") or "",
        "bpm": (embedded_meta or {}).get("bpm") or bpm,
        "meter": (embedded_meta or {}).get("meter") or meter,
        "key": (embedded_meta or {}).get("key") or key,
        "bars": (embedded_meta or {}).get("bars"),
        "quantize": (embedded_meta or {}).get("quantize") or {"grid": "0", "strength": 0.0, "swing": 0.50, "legato_lead": False},
        "arp": (embedded_meta or {}).get("arp") or {},
        "handoff": (embedded_meta or {}).get("handoff") or {"preset": "auto", "keep_harmony": True, "weave_counter": True, "honor_percussion": True},
        "vocal_meta": vocal_meta_out,
        "sections": (embedded_meta or {}).get("sections") or sections_parsed,
        "chord_overrides": (embedded_meta or {}).get("chord_overrides") or co_parsed,
        "tracks": {
            tid: {
                "patch": track_patches.get(tid),
                "notes": bucket[tid],
                "synth": emb_synths.get(tid),
            }
            for tid in TRACK_IDS
        },
        "custom_parts": custom_parts_parsed,
    }
    return normalize_session(raw_doc)


def _clean_stream_notes(notes: list[dict], *, vel_offset: int = 0, min_dur: float = 0.03125) -> list[dict]:
    """Merge exact unison duplicates and trim same-pitch overlaps while preserving polyphonic chord clusters."""
    if not notes:
        return []
    by_key: dict[tuple[float, int], dict] = {}
    for n in notes:
        on_q = max(0.0, float(n.get("raw_onset_q", n.get("onset_q", 0.0))))
        dur_q = max(min_dur, float(n.get("raw_dur_q", n.get("dur_q", 0.25))))
        pitch = max(0, min(127, int(n.get("midi", 60))))
        vel = max(18, min(126, int(n.get("raw_velocity", n.get("velocity", 84))) + vel_offset))
        v_num = int(n["voice"]) if n.get("voice") in (1, 2, "1", "2") else 0
        k = (round(on_q, 5), pitch, v_num)
        if k in by_key:
            prev = by_key[k]
            prev["raw_dur_q"] = max(prev["raw_dur_q"], dur_q)
            prev["raw_velocity"] = max(prev["raw_velocity"], vel)
        else:
            entry = {
                "midi": pitch,
                "raw_onset_q": round(on_q, 6),
                "raw_dur_q": round(dur_q, 6),
                "raw_velocity": vel,
            }
            if n.get("staff") in ("treble", "bass"):
                entry["staff"] = n["staff"]
            if v_num in (1, 2):
                entry["voice"] = v_num
            if n.get("articulation") in ("staccato", "accent", "staccato_accent", "fermata"):
                entry["articulation"] = n["articulation"]
            by_key[k] = entry
    ordered = sorted(by_key.values(), key=lambda x: (x["raw_onset_q"], x["midi"]))
    out: list[dict] = []
    last_by_pitch: dict[tuple[int, int], int] = {}
    for item in ordered:
        p_key = (item["midi"], int(item.get("voice") or 0))
        prev_idx = last_by_pitch.get(p_key)
        if prev_idx is not None:
            prev_n = out[prev_idx]
            if prev_n["raw_onset_q"] + prev_n["raw_dur_q"] > item["raw_onset_q"] + 1e-5:
                prev_n["raw_dur_q"] = round(max(min_dur, item["raw_onset_q"] - prev_n["raw_onset_q"]), 6)
        last_by_pitch[p_key] = len(out)
        out.append(item)
    return [x for x in out if x["raw_dur_q"] >= min_dur - 1e-6]


def _split_lh_bass_and_chords(lh_notes: list[dict]) -> tuple[list[dict], list[dict]]:
    """Separate a keyboard left-hand stream into a clean monophonic bass floorline and upper LH chord clusters
    (preserving ragtime / stride / oom-pah offbeat LH triads AND explicit 2-voice Bass-clef polyphony intact)."""
    cleaned = _clean_stream_notes(lh_notes)
    if not cleaned:
        return [], []
    # When explicit 2-voice polyphony (`voice=1` upper vs `voice=2` lower) exists on the LH staff, keep both 1:1 intact!
    if any(n.get("voice") == 2 for n in cleaned):
        v2_bass = [dict(n, voice=2) for n in cleaned if n.get("voice") == 2]
        v1_upper = [dict(n, voice=1) for n in cleaned if n.get("voice") != 2]
        return v2_bass, v1_upper

    by_onset: dict[float, list[dict]] = defaultdict(list)
    for n in cleaned:
        by_onset[round(n["raw_onset_q"], 4)].append(n)
    onset_keys = sorted(by_onset)
    lowest_per_onset = sorted(min(x["midi"] for x in by_onset[k]) for k in onset_keys)
    low_anchor = lowest_per_onset[max(0, len(lowest_per_onset) // 4)]

    bass_raw: list[dict] = []
    upper_chords: list[dict] = []
    for k in onset_keys:
        grp = sorted(by_onset[k], key=lambda x: x["midi"])
        low_n = grp[0]
        # Keep sustained bass floor intact when a higher inner voice (`>= +4` semitones) enters mid-beat!
        if bass_raw:
            prev_b = bass_raw[-1]
            if prev_b["raw_onset_q"] + prev_b["raw_dur_q"] > k + 0.05 and low_n["midi"] >= prev_b["midi"] + 4:
                upper_chords.extend(dict(x, voice=1) for x in grp)
                continue
        # Stride / oom-pah mid-register chord cluster: >= 2 notes starting >= E3 (52) and >6 semitones above bass anchor
        if len(grp) >= 2 and low_n["midi"] >= 52 and low_n["midi"] > low_anchor + 6:
            upper_chords.extend(dict(x, voice=1) for x in grp)
            continue
        if low_n["midi"] <= 62:
            bass_raw.append(dict(low_n, raw_velocity=min(124, max(36, low_n["raw_velocity"] + 4))))
            for extra in grp[1:]:
                upper_chords.append(dict(extra, voice=1))
        else:
            upper_chords.extend(dict(x, voice=1) for x in grp)

    # Trim monophonic bass overlaps so consecutive bass roots articulate cleanly
    bass_mono: list[dict] = []
    for bn in sorted(bass_raw, key=lambda x: (x["raw_onset_q"], x["midi"])):
        if bass_mono:
            prev = bass_mono[-1]
            if prev["raw_onset_q"] + prev["raw_dur_q"] > bn["raw_onset_q"] + 1e-5:
                prev["raw_dur_q"] = round(max(0.03125, bn["raw_onset_q"] - prev["raw_onset_q"]), 6)
        bass_mono.append(bn)
    if upper_chords:
        for bm in bass_mono:
            bm.setdefault("voice", 2)
    return bass_mono, upper_chords


def _split_rh_melody_and_chords(rh_notes: list[dict]) -> tuple[list[dict], list[dict]]:
    """Separate a right-hand / polyphonic stream into a clean skyline `lead` melody and inner `chords` harmony
    without duplicating a single note or truncating sustained polyphonic voices."""
    cleaned = _clean_stream_notes(rh_notes)
    if not cleaned:
        return [], []
    if any(n.get("voice") == 2 for n in cleaned):
        v1_notes = [dict(n, voice=1) for n in cleaned if n.get("voice") != 2]
        v2_notes = [dict(n, voice=2) for n in cleaned if n.get("voice") == 2]
        # Keep top of Voice 1 in `lead` and chordal notes + Voice 2 in `inner_out` without chopping durations
        by_on1: dict[float, list[dict]] = defaultdict(list)
        for n in v1_notes:
            by_on1[round(n["raw_onset_q"], 4)].append(n)
        lead_v1: list[dict] = []
        inner_v1: list[dict] = list(v2_notes)
        for k in sorted(by_on1):
            grp = sorted(by_on1[k], key=lambda x: -x["midi"])
            lead_v1.append(grp[0])
            inner_v1.extend(grp[1:])
        return lead_v1, inner_v1
    by_onset: dict[float, list[dict]] = defaultdict(list)
    for n in cleaned:
        by_onset[round(n["raw_onset_q"], 4)].append(n)
    onset_keys = sorted(by_onset)

    lead_out: list[dict] = []
    inner_out: list[dict] = []
    for k in onset_keys:
        grp = sorted(by_onset[k], key=lambda x: -x["midi"])
        top = grp[0]
        # If a melody note is still sustaining across an inner accompaniment pulse, keep pulse in Voice 2 accompaniment
        if lead_out:
            prev = lead_out[-1]
            prev_end = prev["raw_onset_q"] + prev["raw_dur_q"]
            if (prev_end - top["raw_onset_q"]) > 0.24:
                inner_out.extend(dict(x, voice=2, raw_velocity=max(24, x["raw_velocity"] - 6)) for x in grp)
                continue
            if prev_end > top["raw_onset_q"] + 1e-5:
                prev["raw_dur_q"] = round(max(0.03125, top["raw_onset_q"] - prev["raw_onset_q"]), 6)
        lead_out.append(dict(top, raw_velocity=min(126, top["raw_velocity"] + 6)))
        for inner in grp[1:]:
            inner_out.append(dict(inner, raw_velocity=max(24, inner["raw_velocity"] - 6)))
    return lead_out, inner_out


def _decompose_grand_staff_notes(all_notes: list[dict], *, extract_lead: bool = True) -> tuple[list[dict], list[dict], list[dict]]:
    """Split a merged single-channel keyboard stream into `(lead, chords, bass)` by register and skyline/floorline."""
    cleaned = _clean_stream_notes(all_notes)
    if not cleaned:
        return [], [], []
    lh_pool = [n for n in cleaned if n["midi"] < 58]
    rh_pool = [n for n in cleaned if n["midi"] >= 58]
    if not rh_pool and lh_pool:
        med = sorted(n["midi"] for n in lh_pool)[len(lh_pool) // 2]
        rh_pool = [n for n in cleaned if n["midi"] >= med]
        lh_pool = [n for n in cleaned if n["midi"] < med]
    bass_out, lh_chords = _split_lh_bass_and_chords(lh_pool)
    if extract_lead:
        lead_out, rh_chords = _split_rh_melody_and_chords(rh_pool)
    else:
        lead_out, rh_chords = [], _clean_stream_notes(rh_pool, vel_offset=-4)
    chords_out = _clean_stream_notes(rh_chords + lh_chords)
    return lead_out, chords_out, bass_out


def _resolve_studio_meter_and_scale(raw_meter: list | tuple | None) -> tuple[str, float, str]:
    """Map any written MusicXML/PDF time signature `[num, den]` onto `SUPPORTED_METERS` with minimal scaling.
    Returns `(studio_meter, quarter_scale, written_meter)`."""
    if not raw_meter or len(raw_meter) < 2:
        return "4/4", 1.0, "4/4"
    num, den = max(1, int(raw_meter[0])), max(1, int(raw_meter[1]))
    written = f"{num}/{den}"
    if written in SUPPORTED_METERS:
        return written, 1.0, written
    if (num, den) == (2, 2):
        return "4/4", 1.0, written
    if (num, den) == (3, 2):
        return "3/4", 0.5, written
    if (num, den) == (3, 8):
        return "3/4", 2.0, written
    if (num, den) == (6, 4):
        return "6/8", 0.5, written
    if (num, den) == (4, 8):
        return "2/4", 1.0, written
    if (num, den) == (8, 8):
        return "4/4", 1.0, written
    if (num, den) == (10, 8):
        return "5/4", 1.0, written
    q_len = (4.0 * num) / den
    if abs(q_len - 3.0) < 1e-4:
        return "3/4", 1.0, written
    if abs(q_len - 6.0) < 1e-4:
        return "12/8", 1.0, written
    if abs(q_len - 5.0) < 1e-4:
        return "5/4", 1.0, written
    if abs(q_len - 2.0) < 1e-4:
        return "2/4", 1.0, written
    return "4/4", 4.0 / max(1.0, q_len), written


def _extract_formatted_score_lyrics(
    primary_vocal_part: dict | None,
    sections_list: list[dict],
    q_per_bar: float,
    shift_q: float,
    scale: float,
    score_read: dict | None = None,
) -> str:
    """Format printed lyrics from `sung_notes` (via `score_passes.sung_line` when available) into `[Section]` blocks."""
    sec_starts = sorted(sections_list, key=lambda s: int(s["bar"])) if sections_list else [{"bar": 0, "label": "verse"}]

    def _sec_title_for_bar(b_idx: int) -> str:
        chosen = "verse"
        for s in sec_starts:
            if int(s["bar"]) <= b_idx:
                chosen = s["label"]
        if chosen in ("intro", "instrumental", "interlude"):
            chosen = "verse"
        return "[" + chosen.title() + "]"

    if primary_vocal_part and primary_vocal_part.get("sung_notes"):
        sung_rows = primary_vocal_part["sung_notes"]
        syllable_items: list[dict] = []
        if False:
            pass
        else:
            for sn in sung_rows:
                ly_list = sn.get("lyrics") or []
                if not ly_list:
                    continue
                ly0 = ly_list[0]
                on_q = float(sn.get("offset_quarters", 0.0)) * scale + shift_q
                syllable_items.append({
                    "bar": max(0, int(on_q // q_per_bar)),
                    "text": str(ly0.get("text") or ""),
                    "syllabic": str(ly0.get("syllabic") or "single"),
                })
        if syllable_items:
            blocks: list[tuple[str, list[str]]] = []
            cur_tag = ""
            cur_tokens: list[str] = []
            cur_start_bar = 0
            last_bar = 0

            def _flush_phrase() -> None:
                nonlocal cur_tokens
                if not cur_tokens:
                    return
                line_s = re.sub(r"\s+", " ", "".join(cur_tokens)).strip()
                cur_tokens = []
                if not line_s:
                    return
                if not blocks or blocks[-1][0] != cur_tag:
                    blocks.append((cur_tag or "[Verse]", [line_s]))
                else:
                    blocks[-1][1].append(line_s)

            for idx_s, item in enumerate(syllable_items):
                b = item["bar"]
                tag = _sec_title_for_bar(b)
                if idx_s == 0:
                    cur_tag = tag
                    cur_start_bar = b
                elif tag != cur_tag or (b - last_bar >= 2) or (b - cur_start_bar >= 4 and item["syllabic"] in ("single", "begin")):
                    if cur_tokens and not cur_tokens[-1].endswith("-"):
                        _flush_phrase()
                        cur_tag = tag
                        cur_start_bar = b
                txt = item["text"].strip()
                if not txt:
                    continue
                syl = item["syllabic"]
                if cur_tokens and not cur_tokens[-1].endswith(" "):
                    cur_tokens.append(txt + (" " if syl in ("single", "end") else ""))
                else:
                    cur_tokens.append(txt + (" " if syl in ("single", "end") else ""))
                last_bar = b
            _flush_phrase()
            if blocks:
                return "\n\n".join(tag + "\n" + "\n".join(lns) for tag, lns in blocks).strip()[:4000]

    raw_sr_lyr = ((score_read or {}).get("lyrics") or {}).get("text")
    if isinstance(raw_sr_lyr, dict):
        sr_text = "\n\n".join(str(v).strip() for v in raw_sr_lyr.values() if str(v).strip()).strip()
    else:
        sr_text = str(raw_sr_lyr or "").strip()
    if sr_text:
        return (sr_text if sr_text.startswith("[") else ("[Verse]\n" + sr_text))[:4000]
    return ""


def score_notes_to_midi_studio_session(
    doc: dict,
    *,
    score_read: dict | None = None,
    fallback_title: str = "Imported Score",
    bpm_override: float | None = None,
    key_override: str | None = None,
) -> tuple[dict, dict]:
    """Compile a `w_musicxml.py` `elemusic-cover-score-notes/1` document (+ optional `score-read.json`) directly into
    a lossless, beat-exact multi-track `elemusic-midi-studio/1` session and an `import_summary` dict."""
    if not isinstance(doc, dict) or not isinstance(doc.get("parts"), list):
        raise MidiStudioError("Score notes document is empty or invalid.")

    meter, scale, meter_written = _resolve_studio_meter_and_scale(doc.get("meter"))
    q_per_bar = float(meter_quarters_per_bar(meter))

    sr_tempo = ((score_read or {}).get("tempo") or {}).get("nominal_bpm")
    raw_bpm = bpm_override or doc.get("tempo_bpm") or sr_tempo or 120.0
    bpm = max(36, min(260, int(round(float(raw_bpm) * scale))))

    pickup_raw = float(doc.get("pickup_quarters") or 0.0) * scale
    shift_q = (q_per_bar - pickup_raw) if (0.0 < pickup_raw < q_per_bar - 1e-5) else 0.0

    raw_key_str = doc.get("key") or (((score_read or {}).get("key") or {}).get("first") or {}).get("name") or key_override or "auto"
    key_code = "auto" if str(raw_key_str).strip().lower() in ("", "auto", "none") else normalize_key_name(str(raw_key_str))
    sf_val, _ = KEY_SIG_SF.get(key_code, (0, 0))
    prefer_flats = sf_val < 0

    def _convert_part_notes(
        p_row: dict,
        *,
        use_sung_line: bool = False,
        vel_bias: int = 0,
        forced_staff: str | None = None,
    ) -> list[dict]:
        src_notes = p_row.get("notes") or []
        part_clef = str(p_row.get("clef") or "").strip().lower()
        staff_tag = forced_staff or ("bass" if part_clef == "bass" else ("treble" if part_clef == "treble" else None))
        converted: list[dict] = []
        for n in src_notes:
            dur_raw = float(n.get("quarters", 0.0)) * scale
            if dur_raw <= 0.0:
                continue
            gate = float(n.get("gate", 1.0))
            # Preserve 1:1 written sheet-music duration (`dur_raw`) rather than shrinking notes by playback `gate`!
            eff_dur = max(0.03125, dur_raw)
            on_q = max(0.0, float(n.get("offset_quarters", 0.0)) * scale + shift_q)
            base_v = int(n.get("expr_velocity", n.get("velocity", 82)))
            # Subtle metrical phrasing when velocities were flat default 80
            beat_in_bar = on_q % q_per_bar
            phrase_bump = 0
            if "expr_velocity" not in n and base_v == 80:
                if beat_in_bar < 0.05:
                    phrase_bump = 5
                elif abs(beat_in_bar - q_per_bar * 0.5) < 0.05:
                    phrase_bump = 2
            art_val = str(n.get("articulation") or "").strip()
            if not art_val:
                has_stacc = gate < 0.72
                has_acc = int(n.get("expr_velocity", 0)) >= 88
                if gate > 1.15:
                    art_val = "fermata"
                elif has_stacc and has_acc:
                    art_val = "staccato_accent"
                elif has_stacc:
                    art_val = "staccato"
                elif has_acc:
                    art_val = "accent"
            c_item: dict = {
                "midi": max(0, min(127, int(n.get("pitch", 60)))),
                "raw_onset_q": round(on_q, 6),
                "raw_dur_q": round(eff_dur, 6),
                "raw_velocity": max(20, min(126, base_v + phrase_bump + vel_bias)),
            }
            if staff_tag:
                c_item["staff"] = staff_tag
            if n.get("voice") in (1, 2, "1", "2"):
                c_item["voice"] = int(n["voice"])
            if art_val in ("staccato", "accent", "staccato_accent", "fermata"):
                c_item["articulation"] = art_val
            converted.append(c_item)
        return _clean_stream_notes(converted)

    bucket: dict[str, list[dict]] = {tid: [] for tid in TRACK_IDS}
    track_patches: dict[str, str] = {}
    custom_parts_out: list[dict] = []

    parts_in = list(doc.get("parts") or [])
    consumed: set[int] = set()

    # 1. Extract Percussion / Unpitched Drum Staves -> `tracks["perc"]`
    for idx, p in enumerate(parts_in):
        p_perc = p.get("perc_notes") or (p.get("notes") if p.get("is_percussion") else None)
        if p_perc:
            for pn in p_perc:
                on_q = max(0.0, float(pn.get("offset_quarters", 0.0)) * scale + shift_q)
                m_num = int(pn.get("pitch", 38))
                fam = GM_DRUM_FAMILY.get(m_num)
                if fam:
                    m_num = next((pv["midi"] for pv in PERC_VOICES if pv["id"] == fam), m_num)
                bucket["perc"].append({
                    "midi": m_num,
                    "raw_onset_q": round(on_q, 6),
                    "raw_dur_q": 0.25,
                    "raw_velocity": max(30, min(126, int(pn.get("velocity", 92)))),
                })
        if p.get("is_percussion") and not p.get("notes"):
            consumed.add(idx)

    # 2. Identify Sung Vocal Staves -> primary to `vocal`, harmonies to `counter` / `custom_parts`
    vocal_indices = [
        (int(p.get("lyrics") or 0), len(p.get("notes") or []), -idx, idx)
        for idx, p in enumerate(parts_in)
        if idx not in consumed and int(p.get("lyrics") or 0) > 0 and p.get("notes")
        and "piano" not in str(p.get("name") or "").lower()
    ]
    vocal_indices.sort(reverse=True)
    primary_vocal_part: dict | None = None
    has_vocal = False
    if vocal_indices:
        lead_v_idx = vocal_indices[0][3]
        primary_vocal_part = parts_in[lead_v_idx]
        v_notes = _convert_part_notes(primary_vocal_part, use_sung_line=True, vel_bias=10)
        if v_notes:
            bucket["vocal"] = v_notes
            track_patches["vocal"] = "vocal_lead"
            has_vocal = True
            consumed.add(lead_v_idx)
        for rank_h, (_lc, _nc, _neg, h_idx) in enumerate(vocal_indices[1:], 1):
            h_notes = _convert_part_notes(parts_in[h_idx], vel_bias=2)
            consumed.add(h_idx)
            if not h_notes:
                continue
            if not bucket["counter"]:
                bucket["counter"] = h_notes
                track_patches["counter"] = "strings"
            elif len(custom_parts_out) < 12:
                custom_parts_out.append({
                    "id": f"part_{len(custom_parts_out) + 1}",
                    "name": f"Backing Vocals {rank_h}",
                    "role": "counter",
                    "patch": "flute" if rank_h % 2 == 1 else "strings",
                    "volume": 0.90,
                    "pan": 0.22 if len(custom_parts_out) % 2 == 0 else -0.22,
                    "notes": h_notes,
                })

    # 3. Check if any dedicated Bass instrument exists outside keyboard grand staves
    has_dedicated_bass = any(
        idx not in consumed and p.get("notes")
        and (p.get("studio_patch") in ("upright_bass", "electric_bass", "synth_bass", "cello_bass")
             or str(p.get("name") or "").lower() == "bass")
        for idx, p in enumerate(parts_in)
    )

    # 4. Pair Grand-Staff Keyboard Parts (`is_part_staff` sharing `staff_group`, or adjacent treble+bass piano parts)
    idx = 0
    while idx < len(parts_in):
        if idx in consumed:
            idx += 1
            continue
        p_a = parts_in[idx]
        if idx + 1 < len(parts_in) and (idx + 1) not in consumed:
            p_b = parts_in[idx + 1]
            same_grand = (
                bool(p_a.get("is_part_staff") and p_b.get("is_part_staff") and p_a.get("staff_group") == p_b.get("staff_group"))
                or (
                    str(p_a.get("name") or "") in ("piano", "organ", "keyboard", "harp")
                    and str(p_b.get("name") or "") == str(p_a.get("name") or "")
                    and p_a.get("clef", "treble") != "bass"
                    and p_b.get("clef") == "bass"
                )
            )
            if same_grand and (p_a.get("notes") or p_b.get("notes")):
                consumed.add(idx)
                consumed.add(idx + 1)
                kb_patch = p_a.get("studio_patch") if p_a.get("studio_patch") in PATCH_GM_PROGRAM else "piano"
                if kb_patch == "vocal_lead":
                    kb_patch = "piano"
                rh_conv = _convert_part_notes(p_a, vel_bias=0, forced_staff="treble")
                lh_conv = _convert_part_notes(p_b, vel_bias=0, forced_staff="bass")
                lh_bass, lh_upper = _split_lh_bass_and_chords(lh_conv)
                other_melody_parts = any(
                    j not in consumed and parts_in[j].get("notes")
                    and parts_in[j].get("studio_patch") not in ("upright_bass", "electric_bass", "synth_bass", "cello_bass")
                    for j in range(len(parts_in))
                )
                if not has_vocal and not bucket["lead"] and not other_melody_parts:
                    lead_sp, rh_inner = _split_rh_melody_and_chords(rh_conv)
                    bucket["lead"] = lead_sp
                    track_patches["lead"] = kb_patch
                    comp_pool = _clean_stream_notes(rh_inner + lh_upper, vel_offset=-4)
                else:
                    comp_pool = _clean_stream_notes(rh_conv + lh_upper, vel_offset=-4)
                if not bucket["chords"] and comp_pool:
                    bucket["chords"] = comp_pool
                    track_patches["chords"] = kb_patch
                elif comp_pool and len(custom_parts_out) < 12:
                    custom_parts_out.append({
                        "id": f"part_{len(custom_parts_out) + 1}",
                        "name": PATCH_DISPLAY_NAMES.get(kb_patch, "Grand Piano"),
                        "role": "chords",
                        "patch": kb_patch,
                        "volume": 0.92,
                        "pan": -0.16,
                        "notes": comp_pool,
                    })
                if not has_dedicated_bass and not bucket["bass"] and lh_bass:
                    bucket["bass"] = lh_bass
                    track_patches["bass"] = "upright_bass"
                elif lh_bass:
                    bucket["chords"] = _clean_stream_notes(bucket["chords"] + lh_bass)
                idx += 2
                continue
        idx += 1

    # 5. Route Remaining Standalone Instrumental Parts (Strings, Winds, Brass, Guitars, Bass, Solo Piano)
    for idx, p in enumerate(parts_in):
        if idx in consumed or not p.get("notes"):
            continue
        consumed.add(idx)
        p_notes = _convert_part_notes(p)
        if not p_notes:
            continue
        patch = str(p.get("studio_patch") or "piano")
        if patch not in PATCH_GM_PROGRAM or patch == "vocal_lead":
            patch = "piano"
        pitches = [n["midi"] for n in p_notes]
        med_p = sorted(pitches)[len(pitches) // 2]
        onsets = [round(n["raw_onset_q"], 3) for n in p_notes]
        poly_share = 1.0 - (len(set(onsets)) / max(1, len(onsets)))

        # Single-staff merged keyboard part
        if str(p.get("name") or "") in ("piano", "keyboard", "organ") and poly_share >= 0.20 and (max(pitches) - min(pitches)) >= 24:
            l_sp, c_sp, b_sp = _decompose_grand_staff_notes(p_notes, extract_lead=(not has_vocal and not bucket["lead"]))
            if l_sp and not bucket["lead"]:
                bucket["lead"] = l_sp
                track_patches["lead"] = patch
            if c_sp and not bucket["chords"]:
                bucket["chords"] = c_sp
                track_patches["chords"] = patch
            if b_sp and not bucket["bass"]:
                bucket["bass"] = b_sp
                track_patches["bass"] = "upright_bass"
            continue

        if (patch in ("upright_bass", "electric_bass", "synth_bass", "cello_bass") or (med_p < 52 and poly_share < 0.25)) and not bucket["bass"]:
            b_mono, b_up = _split_lh_bass_and_chords(p_notes)
            bucket["bass"] = b_mono if b_mono else p_notes
            track_patches["bass"] = patch if patch in ("upright_bass", "electric_bass", "synth_bass", "cello_bass") else "upright_bass"
            if b_up and not bucket["chords"]:
                bucket["chords"] = b_up
                track_patches["chords"] = "piano"
        elif not has_vocal and not bucket["lead"] and poly_share < 0.35:
            bucket["lead"] = p_notes
            track_patches["lead"] = patch
        elif poly_share >= 0.25 and not bucket["chords"]:
            bucket["chords"] = p_notes
            track_patches["chords"] = patch
        elif not bucket["lead"] and not has_vocal:
            l_sp, c_sp = _split_rh_melody_and_chords(p_notes)
            bucket["lead"] = l_sp
            track_patches["lead"] = patch
            if c_sp and not bucket["chords"]:
                bucket["chords"] = c_sp
                track_patches["chords"] = patch
        elif not bucket["counter"]:
            bucket["counter"] = p_notes
            track_patches["counter"] = patch if patch != "piano" else "strings"
        elif not bucket["lead"]:
            bucket["lead"] = p_notes
            track_patches["lead"] = patch
        elif not bucket["chords"]:
            bucket["chords"] = p_notes
            track_patches["chords"] = patch
        elif len(custom_parts_out) < 12:
            base_lbl = PATCH_DISPLAY_NAMES.get(patch, "Instrument")
            same_cnt = sum(1 for cp in custom_parts_out if cp["patch"] == patch)
            cp_lbl = f"{base_lbl} {same_cnt + 1}" if same_cnt else base_lbl
            custom_parts_out.append({
                "id": f"part_{len(custom_parts_out) + 1}",
                "name": cp_lbl[:40],
                "role": "chords" if poly_share >= 0.25 else "counter",
                "patch": patch,
                "volume": 0.92,
                "pan": 0.20 if len(custom_parts_out) % 2 == 0 else -0.20,
                "notes": p_notes,
            })
        else:
            bucket["counter"] = _clean_stream_notes(bucket["counter"] + p_notes)

    all_active_notes = [n for tid in TRACK_IDS for n in bucket[tid]] + [n for cp in custom_parts_out for n in cp["notes"]]
    if not all_active_notes:
        raise MidiStudioError("This score contains no playable notes.")

    max_end_q = max(n["raw_onset_q"] + n["raw_dur_q"] for n in all_active_notes)
    n_bars = max(1, min(512, int(math.ceil(max_end_q / q_per_bar - 1e-6))))

    # 6. Populate Written Chord Overrides (`chord_overrides`) at exact `(bar, beat_q)` positions
    chord_overrides: list[dict] = []
    seen_co: set[tuple[int, float]] = set()
    raw_chords = doc.get("all_chord_symbols") or doc.get("chord_symbols") or []
    for cs in raw_chords:
        nat_sym = ""
        for raw_fig in (cs.get("figure"), cs.get("clean")):
            cand_fig = str(raw_fig or "").strip()
            if cand_fig:
                nat_sym, _ = _normalize_chord_symbol(cand_fig, prefer_flats)
                if nat_sym:
                    break
        if not nat_sym:
            continue
        at_q = max(0.0, float(cs.get("offset_quarters", 0.0)) * scale + shift_q)
        b_idx = int(at_q // q_per_bar)
        if not (0 <= b_idx < n_bars):
            continue
        bt_rem = round(at_q - b_idx * q_per_bar, 4)
        if (b_idx, bt_rem) not in seen_co:
            seen_co.add((b_idx, bt_rem))
            chord_overrides.append({"bar": b_idx, "beat_q": bt_rem, "symbol": nat_sym})
    if not chord_overrides and score_read and score_read.get("chord_symbols"):
        for cs in score_read["chord_symbols"]:
            nat_sym, _ = _normalize_chord_symbol(str(cs.get("text") or ""), prefer_flats)
            b_idx = int(cs.get("bar", 1)) - 1
            if nat_sym and 0 <= b_idx < n_bars:
                bt_rem = round(max(0.0, float(cs.get("beat", 1.0)) - 1.0), 4)
                if (b_idx, bt_rem) not in seen_co:
                    seen_co.add((b_idx, bt_rem))
                    chord_overrides.append({"bar": b_idx, "beat_q": bt_rem, "symbol": nat_sym})

    # 7. Populate Structural Section Markers (`sections`) from Rehearsal Marks + Vocal Entry/Exit + Phrase Form
    sec_map: dict[int, str] = {}
    for sm in doc.get("section_marks") or []:
        at_q = max(0.0, float(sm.get("offset_quarters", 0.0)) * scale + shift_q)
        b_idx = max(0, min(n_bars - 1, int(round(at_q / q_per_bar))))
        s_lbl = str(sm.get("section") or "").strip().lower()
        if s_lbl in VALID_SECTIONS:
            sec_map[b_idx] = s_lbl

    if has_vocal and bucket["vocal"]:
        first_voc_bar = int(min(n["raw_onset_q"] for n in bucket["vocal"]) // q_per_bar)
        last_voc_bar = int(max(n["raw_onset_q"] + n["raw_dur_q"] for n in bucket["vocal"]) // q_per_bar)
        if first_voc_bar >= 2:
            sec_map.setdefault(0, "intro")
            sec_map.setdefault(min(n_bars - 1, first_voc_bar), "verse")
        else:
            sec_map.setdefault(0, "verse")
        if last_voc_bar + 2 < n_bars:
            sec_map.setdefault(min(n_bars - 1, last_voc_bar + 1), "outro")
    else:
        sec_map.setdefault(0, "intro" if n_bars >= 16 else "verse")
        if n_bars >= 16 and len(sec_map) == 1:
            sec_map.setdefault(4, "verse")

    if len(sec_map) < 3 and n_bars >= 24:
        # Place musical form landmarks (verse -> chorus -> bridge -> chorus -> outro) when sheet had no rehearsal letters
        v_start = next((b for b, l in sorted(sec_map.items()) if l == "verse"), 0)
        span = n_bars - v_start
        if span >= 20:
            sec_map.setdefault(min(n_bars - 1, v_start + max(8, (span // 4) // 4 * 4)), "chorus")
        if span >= 40:
            sec_map.setdefault(min(n_bars - 1, v_start + max(16, (span // 2) // 4 * 4)), "bridge")
        if span >= 56:
            sec_map.setdefault(min(n_bars - 1, v_start + max(24, (3 * span // 4) // 4 * 4)), "chorus")
        if n_bars >= 20:
            sec_map.setdefault(max(0, n_bars - 4), "outro")

    sections_list = [{"bar": b, "label": sec_map[b]} for b in sorted(sec_map)]
    lyrics_text = _extract_formatted_score_lyrics(primary_vocal_part, sections_list, q_per_bar, shift_q, scale, score_read)

    resolved_title = str(doc.get("title") or fallback_title or "Imported Score").strip()[:100] or "Imported Score"
    resolved_composer = str(doc.get("composer") or "").strip()[:80]
    raw_session = {
        "schema": SCHEMA,
        "title": resolved_title,
        "composer": resolved_composer,
        "bpm": bpm,
        "meter": meter,
        "key": key_code,
        "bars": n_bars,
        "quantize": {"grid": "0", "strength": 0.0, "swing": 0.50, "snap_ends": False, "legato_lead": False, "humanize": 0.0},
        "handoff": {
            "preset": "auto",
            "deliverable_mode": "full",
            "keep_harmony": True,
            "weave_counter": True,
            "honor_percussion": bool(bucket["perc"]),
        },
        "vocal_meta": {
            "voice_engine": "vocal_guide" if (has_vocal or lyrics_text) else "instrumental",
            "lyrics": lyrics_text,
            "voice_hint": "auto",
        },
        "sections": sections_list,
        "chord_overrides": chord_overrides,
        "tracks": {
            tid: {
                "patch": track_patches.get(tid),
                "notes": bucket[tid],
            }
            for tid in TRACK_IDS
        },
        "custom_parts": custom_parts_out,
    }
    session = normalize_session(raw_session)
    tracks_pop = [tid for tid in TRACK_IDS if session["tracks"][tid]["notes"]]
    summary = {
        "meter": session["meter"],
        "meter_written": meter_written,
        "bpm": session["bpm"],
        "key": session["key"],
        "bars": session["bars"],
        "pickup_quarters": round(pickup_raw, 4),
        "total_notes": session["stats"]["total_notes"],
        "pitched_notes": session["stats"]["pitched_notes"],
        "perc_notes": session["stats"]["by_track"]["perc"],
        "tracks_populated": tracks_pop,
        "custom_parts_count": len(session.get("custom_parts") or []),
        "written_chords": len(chord_overrides),
        "has_lyrics": bool(lyrics_text),
    }
    return session, summary


def _stdlib_musicxml_to_notes_doc(xml_path: Path) -> dict:
    """Pure-stdlib MusicXML / `.mxl` converter using `omr_musicxml`."""
    from . import omr_describe as OMRD, omr_musicxml as OMRX

    sc = OMRX.parse(xml_path)
    sr = OMRD.describe(sc, source={"kind": "musicxml", "path": str(xml_path)})
    m_first = sc.parts[0].measures[0] if (sc.parts and sc.parts[0].measures) else None
    meter_pair = list(m_first.time) if (m_first and m_first.time) else [4, 4]
    key_str = OMRX.fifths_name(*m_first.key) if (m_first and m_first.key) else None
    tempo_bpm = (sr.get("tempo") or {}).get("nominal_bpm")
    pickup_q = float((sr.get("pickup") or {}).get("quarters") or 0.0)

    parts_out = []
    all_chords = []
    for p_idx, part in enumerate(sc.parts):
        # Compute measure start offsets in quarters
        m_offsets: list[Fraction] = []
        cur_q = Fraction(0)
        for m in part.measures:
            m_offsets.append(cur_q)
            cur_q += m.length if m.length > 0 else (m.nominal or Fraction(4))
        _xml_kind_suffix = {
            "major": "",
            "minor": "m",
            "dominant": "7",
            "major-seventh": "maj7",
            "minor-seventh": "m7",
            "diminished": "dim",
            "diminished-seventh": "dim7",
            "half-diminished": "m7b5",
            "augmented": "aug",
            "suspended-fourth": "sus4",
            "suspended-second": "sus2",
            "major-sixth": "6",
            "minor-sixth": "m6",
            "dominant-ninth": "9",
            "major-ninth": "maj9",
            "minor-ninth": "m9",
        }
        for h in part.harmonies:
            if 0 <= h.measure < len(m_offsets) and h.text and h.text != "N.C.":
                fig_txt = h.text
                if len(fig_txt) <= 3 and fig_txt[0] in "ABCDEFG" and all(c in "#b" for c in fig_txt[1:]):
                    fig_txt = fig_txt + _xml_kind_suffix.get(str(getattr(h, "kind", "") or "").lower(), "")
                all_chords.append({
                    "offset_quarters": round(float(m_offsets[h.measure] + h.onset), 6),
                    "figure": fig_txt,
                    "clean": fig_txt,
                })
        n_staves = max(1, int(part.staves or 1))
        for st_num in range(1, n_staves + 1):
            st_notes_raw = [n for n in part.notes if n.staff == st_num and not n.rest and not n.grace and n.pitch is not None]
            st_v_ids = sorted(
                {str(n.voice or "1").strip() for n in st_notes_raw},
                key=lambda s: (0 if s.isdigit() else 1, int(s) if s.isdigit() else 99, s),
            )
            primary_st_v = st_v_ids[0] if st_v_ids else "1"
            # Merge tied noteheads on same `(voice, pitch)`
            merged: list[dict] = []
            open_ties: dict[tuple[str, int], dict] = {}
            for n in st_notes_raw:
                s_pitch = int(OMRX.sounding(part, n.pitch) or n.pitch)
                abs_on = float(m_offsets[n.measure] + n.onset) if n.measure < len(m_offsets) else float(n.onset)
                dur_f = float(n.duration)
                v_str = str(n.voice or "1").strip()
                tkey = (v_str, s_pitch)
                if n.tie_stop and tkey in open_ties:
                     open_ties[tkey]["quarters"] = round(open_ties[tkey]["quarters"] + dur_f, 6)
                     if not n.tie_start:
                         open_ties.pop(tkey, None)
                     continue
                row_n = {
                    "offset_quarters": round(abs_on, 6),
                    "quarters": round(max(0.03125, dur_f), 6),
                    "pitch": s_pitch,
                    "velocity": 82,
                    "voice": 1 if v_str == primary_st_v else 2,
                    "lyrics": [{"number": int(ly.number or 1) if str(ly.number or "1").isdigit() else 1,
                                "text": ly.text, "syllabic": ly.syllabic or "single"} for ly in n.lyrics if ly.text],
                }
                merged.append(row_n)
                if n.tie_start:
                    open_ties[tkey] = row_n
            clef_sign = "treble"
            for m in part.measures[:2]:
                for (cs_num, sign, _ln, _oct, _on) in m.clefs:
                    if cs_num == st_num:
                        clef_sign = "bass" if sign == "F" else ("percussion" if sign == "percussion" else "treble")
                        break
            lyr_cnt = sum(len(x.get("lyrics") or []) for x in merged)
            is_piano = n_staves >= 2 or "piano" in (part.name or "").lower() or "piano" in (part.instrument or "").lower()
            parts_out.append({
                "id": f"p{len(parts_out) + 1}",
                "name": "piano" if is_piano else ("voice" if lyr_cnt > 0 else "part"),
                "midi_program": part.program,
                "clef": clef_sign,
                "studio_patch": "vocal_lead" if lyr_cnt > 0 else ("piano" if is_piano else "strings"),
                "is_part_staff": n_staves >= 2,
                "staff_group": p_idx + 1,
                "is_percussion": clef_sign == "percussion",
                "notes": [{k: v for k, v in x.items() if k != "lyrics"} for x in merged],
                "lyrics": lyr_cnt,
                "sung_notes": [dict(x, voice="1", pass_no=1, pass_=1, measure=None) for x in merged] if lyr_cnt else [],
            })
            if lyr_cnt:
                for sn in parts_out[-1]["sung_notes"]:
                    sn["pass"] = 1
    return {
        "schema": "elemusic-cover-score-notes/1",
        "tool": "omr.musicxml stdlib",
        "title": sc.title,
        "composer": sc.composer,
        "meter": meter_pair,
        "meters": [meter_pair],
        "key": key_str,
        "tempo_bpm": tempo_bpm,
        "pickup_quarters": pickup_q,
        "measures": sc.measure_count,
        "parts": parts_out,
        "chord_symbols": all_chords,
        "all_chord_symbols": all_chords,
        "section_marks": [],
        "lyrics_count": sum(p["lyrics"] for p in parts_out),
        "warnings": [],
        "_score_read": sr,
    }


_ABC_SECTION_RELABEL = {
    "silence": "",
    "post-chorus": "chorus",
    "fade-out": "outro",
    "loop": "chorus",
    "rap": "verse",
    "preshot": "instrumental",
    "irregular": "verse",
    "intro and verse": "verse",
    "pre-chorus and chorus": "chorus",
    "verse and pre-chorus": "verse",
    "solo": "instrumental",
    "theme": "verse",
    "development": "bridge",
    "variation": "verse",
    "pre-outro": "outro",
}

_ABC_KEY_SIG_ALTS: dict[str, dict[str, int]] = {
    "C": {}, "Am": {},
    "G": {"F": 1}, "Em": {"F": 1},
    "D": {"F": 1, "C": 1}, "Bm": {"F": 1, "C": 1},
    "A": {"F": 1, "C": 1, "G": 1}, "F#m": {"F": 1, "C": 1, "G": 1},
    "E": {"F": 1, "C": 1, "G": 1, "D": 1}, "C#m": {"F": 1, "C": 1, "G": 1, "D": 1},
    "B": {"F": 1, "C": 1, "G": 1, "D": 1, "A": 1}, "G#m": {"F": 1, "C": 1, "G": 1, "D": 1, "A": 1},
    "F#": {"F": 1, "C": 1, "G": 1, "D": 1, "A": 1, "E": 1}, "D#m": {"F": 1, "C": 1, "G": 1, "D": 1, "A": 1, "E": 1},
    "C#": {"F": 1, "C": 1, "G": 1, "D": 1, "A": 1, "E": 1, "B": 1},
    "F": {"B": -1}, "Dm": {"B": -1},
    "Bb": {"B": -1, "E": -1}, "Gm": {"B": -1, "E": -1},
    "Eb": {"B": -1, "E": -1, "A": -1}, "Cm": {"B": -1, "E": -1, "A": -1},
    "Ab": {"B": -1, "E": -1, "A": -1, "D": -1}, "Fm": {"B": -1, "E": -1, "A": -1, "D": -1},
    "Db": {"B": -1, "E": -1, "A": -1, "D": -1, "G": -1}, "Bbm": {"B": -1, "E": -1, "A": -1, "D": -1, "G": -1},
    "Gb": {"B": -1, "E": -1, "A": -1, "D": -1, "G": -1, "C": -1},
    "Ebm": {"B": -1, "E": -1, "A": -1, "D": -1, "G": -1, "C": -1},
}


def _parse_sheetsage_abc(abc_text: str) -> dict:
    """Pure-stdlib parser for standard single-voice and multi-voice ABC (`V: Vocal` + `V: Ins`), preserving exact
    `Fraction` note timings, ties across barlines, key signatures, chords, title, composer, and section markers."""
    title_str = ""
    composer_str = ""
    meter_str = "4/4"
    unit_q = Fraction(1, 2)  # default L:1/8 -> 0.5 quarter notes
    bpm = 120
    cur_key = "C"
    cur_voice = "ins"
    voice_cursors: dict[str, Fraction] = {"vocal": Fraction(0), "ins": Fraction(0)}
    voice_notes: dict[str, list[dict]] = {"vocal": [], "ins": []}
    open_ties: dict[str, dict[int, dict]] = {"vocal": {}, "ins": {}}
    chord_events: list[tuple[Fraction, str]] = []
    sections: list[tuple[Fraction, str]] = []
    pending_section: str | None = None

    nat_pc = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

    def _q_bar(m_s: str) -> Fraction:
        if "/" in m_s:
            n_s, d_s = m_s.split("/", 1)
            n_i = max(1, _safe_int(n_s, 4))
            d_i = max(1, _safe_int(d_s, 4))
            return Fraction(n_i * 4, d_i)
        return Fraction(4, 1)

    def _parse_mult(s: str) -> Fraction:
        if not s:
            return Fraction(1, 1)
        if "/" not in s:
            return Fraction(max(1, _safe_int(s, 1)), 1)
        a_s, b_s = s.split("/", 1)
        num = max(1, _safe_int(a_s, 1)) if a_s else 1
        if not b_s:
            return Fraction(num, 2 ** s.count("/"))
        return Fraction(num, max(1, _safe_int(b_s, 2)))

    token_re = re.compile(
        r'"([^"]*)"'                                   # 1: chord symbol
        r"|\[([A-Za-z]):([^\]]*)\]"                    # 2,3: inline field [V:...], [K:...], [M:...]
        r"|Z(\d*)"                                     # 4: multi-bar rest
        r"|[zx](\d*(?:/\d*)?)"                         # 5: beat rest
        r"|(\^{1,2}|_{1,2}|=)?([A-Ga-g])([,']*)(\d*(?:/\d*)?)(-?)"  # 6..10: pitched note
        r"|(\|)"                                       # 11: barline
    )

    for raw_line in str(abc_text or "").splitlines():
        s = raw_line.strip()
        if not s:
            continue
        if s.startswith("%"):
            raw_sec = s[1:].strip().lower()
            mapped = raw_sec if raw_sec in VALID_SECTIONS else _ABC_SECTION_RELABEL.get(raw_sec, "")
            if mapped:
                pending_section = mapped
            continue
        if len(s) >= 2 and s[1] == ":" and s[0].isalpha() and ("|" not in s or s[0].upper() in ("V", "W", "T", "C", "N", "Z", "H")):
            fld, val = s[0].upper(), s[2:].split("%", 1)[0].strip()
            if fld == "T" and not title_str:
                title_str = val
            elif fld == "C" and not composer_str:
                composer_str = val
            elif fld == "P":
                raw_sec_p = val.strip().lower()
                mapped_p = raw_sec_p if raw_sec_p in VALID_SECTIONS else _ABC_SECTION_RELABEL.get(raw_sec_p, "")
                if mapped_p:
                    pending_section = mapped_p
            elif fld == "M":
                if val == "C":
                    meter_str = "4/4"
                elif val == "C|":
                    meter_str = "2/2"
                elif re.fullmatch(r"\d+/\d+", val):
                    mn_s, md_s = val.split("/", 1)
                    if int(mn_s) >= 1 and int(md_s) >= 1:
                        meter_str = val
            elif fld == "L" and "/" in val:
                n_l, d_l = val.split("/", 1)
                nl_i, dl_i = max(1, _safe_int(n_l, 1)), max(1, _safe_int(d_l, 8))
                unit_q = Fraction(nl_i * 4, dl_i)
            elif fld == "Q":
                q_clean = re.sub(r'"[^"]*"', "", val).strip()
                if "=" in q_clean:
                    lhs, rhs = q_clean.split("=", 1)
                    rhs_num = _safe_float(rhs.strip(), 120.0)
                    if "/" in lhs:
                        ln_s, ld_s = lhs.strip().split("/", 1)
                        beat_q = max(0.125, _safe_float(ln_s, 1.0)) * 4.0 / max(1.0, _safe_float(ld_s, 4.0))
                        bpm = max(36, min(260, int(round(rhs_num * beat_q))))
                    else:
                        bpm = max(36, min(260, int(round(rhs_num))))
                elif q_clean:
                    bpm = max(36, min(260, _safe_int(q_clean, bpm)))
            elif fld == "K":
                k_tok = val.split()[0] if val.split() else "C"
                if k_tok.lower() != "none":
                    cur_key = normalize_key_name(k_tok)
            elif fld == "V":
                v_word = (val.split()[0] if val.split() else "").lower()
                cur_voice = "vocal" if v_word.startswith("vocal") else "ins"
                if pending_section is not None:
                    sections.append((voice_cursors[cur_voice], pending_section))
                    pending_section = None
            continue

        body = s.split("%", 1)[0]
        if pending_section is not None:
            sections.append((voice_cursors[cur_voice], pending_section))
            pending_section = None

        bar_acc: dict[tuple[str, int], int] = {}
        sig_map = _ABC_KEY_SIG_ALTS.get(cur_key, {})

        for m in token_re.finditer(body):
            if m.group(1) is not None:
                norm_c = _normalize_chord_symbol(m.group(1))[0]
                if norm_c:
                    chord_events.append((voice_cursors[cur_voice], norm_c))
            elif m.group(2) is not None:
                ifld, ival = m.group(2).upper(), m.group(3).strip()
                if ifld == "V":
                    cur_voice = "vocal" if ival.lower().startswith("vocal") else "ins"
                elif ifld == "P":
                    raw_sec_i = ival.strip().lower()
                    mapped_i = raw_sec_i if raw_sec_i in VALID_SECTIONS else _ABC_SECTION_RELABEL.get(raw_sec_i, "")
                    if mapped_i:
                        sections.append((voice_cursors[cur_voice], mapped_i))
                elif ifld == "K":
                    k_tok = ival.split()[0] if ival.split() else cur_key
                    if k_tok.lower() != "none":
                        cur_key = normalize_key_name(k_tok)
                        sig_map = _ABC_KEY_SIG_ALTS.get(cur_key, {})
                elif ifld == "M" and re.fullmatch(r"\d+/\d+", ival):
                    mn_i, md_i = ival.split("/", 1)
                    if int(mn_i) >= 1 and int(md_i) >= 1:
                        meter_str = ival
            elif m.group(4) is not None:
                cnt = int(m.group(4)) if m.group(4) else 1
                voice_cursors[cur_voice] += _q_bar(meter_str) * cnt
                bar_acc.clear()
            elif m.group(5) is not None:
                voice_cursors[cur_voice] += unit_q * _parse_mult(m.group(5))
            elif m.group(7) is not None:
                acc_s, ltr, oct_s, dur_s, tie_s = m.group(6), m.group(7), m.group(8) or "", m.group(9) or "", m.group(10) or ""
                up = ltr.upper()
                oct_shift = (1 if ltr.islower() else 0) + oct_s.count("'") - oct_s.count(",")
                if acc_s is not None:
                    alt = {"^^": 2, "^": 1, "=": 0, "_": -1, "__": -2}[acc_s]
                    bar_acc[(up, oct_shift)] = alt
                else:
                    alt = bar_acc.get((up, oct_shift), sig_map.get(up, 0))
                midi_p = max(0, min(127, 60 + oct_shift * 12 + nat_pc[up] + alt))
                dur_q = unit_q * _parse_mult(dur_s)
                cur_q = voice_cursors[cur_voice]
                ties = open_ties[cur_voice]
                if midi_p in ties and abs(float(cur_q - (ties[midi_p]["onset"] + ties[midi_p]["dur"]))) < 1e-4:
                    ties[midi_p]["dur"] += dur_q
                    if not tie_s:
                        ties.pop(midi_p, None)
                else:
                    ev = {"midi": midi_p, "onset": cur_q, "dur": dur_q}
                    voice_notes[cur_voice].append(ev)
                    if tie_s:
                        ties[midi_p] = ev
                voice_cursors[cur_voice] += dur_q
            elif m.group(11) is not None:
                bar_acc.clear()

    norm_meter = meter_str if meter_str in SUPPORTED_METERS else ("4/4" if meter_str == "2/2" else "4/4")
    return {
        "title": title_str,
        "composer": composer_str,
        "meter": norm_meter,
        "meter_written": meter_str,
        "bpm": bpm,
        "key": cur_key,
        "vocal_notes": voice_notes["vocal"],
        "ins_notes": voice_notes["ins"],
        "chords": sorted(chord_events, key=lambda x: x[0]),
        "sections": sections,
        "end_q": max(voice_cursors["vocal"], voice_cursors["ins"]),
    }


def sheet_abc_to_midi_studio_session(
    abc_text: str,
    *,
    wav_path: Path | None = None,
    samples_22k: list[float] | None = None,
    fallback_title: str = "Imported Recording",
    bpm_override: float | None = None,
    key_override: str | None = None,
    lyrics_text: str = "",
) -> tuple[dict, dict]:
    """Convert a Route-B open-source (`ee-oss-v1`) / Studio ABC transcription (plus optional decoded audio WAV for real
    low-band Bass, 3-band Drum Kit, and dynamic velocity envelopes) into a full multi-track `elemusic-midi-studio/1`
    session."""
    parsed = _parse_sheetsage_abc(abc_text)
    meter = parsed["meter"]
    q_per_bar = float(meter_quarters_per_bar(meter))
    bpm = max(36, min(260, int(round(float(bpm_override if bpm_override is not None else parsed["bpm"])))))
    resolved_key = (
        normalize_key_name(key_override)
        if key_override and str(key_override).strip().lower() not in ("", "auto")
        else parsed["key"]
    )

    max_q = float(parsed["end_q"])
    for lst in (parsed["vocal_notes"], parsed["ins_notes"]):
        for n in lst:
            max_q = max(max_q, float(n["onset"] + n["dur"]))
    n_bars = max(1, min(512, int(math.ceil(max_q / q_per_bar - 1e-6)))) if max_q > 0 else 4

    dedup_chords: dict[float, str] = {}
    for cq, csym in parsed["chords"]:
        qf = round(float(cq), 4)
        if 0.0 <= qf < n_bars * q_per_bar:
            dedup_chords[qf] = csym
    chord_events = sorted(dedup_chords.items())

    chords_voiced_notes: list[dict] = []
    bass_voiced_notes: list[dict] = []
    total_abc_q = float(n_bars) * q_per_bar
    for idx_c, (cq, csym) in enumerate(chord_events):
        next_cq = float(chord_events[idx_c + 1][0]) if idx_c + 1 < len(chord_events) else total_abc_q
        span_q = max(0.25, round(next_cq - float(cq), 4))
        voicing = chord_symbol_to_midi_voicing(csym, octave=4)
        for vp in voicing:
            chords_voiced_notes.append({"midi": vp, "raw_onset_q": round(float(cq), 4), "raw_dur_q": span_q, "raw_velocity": 78})
        bass_root = max(34, min(48, voicing[0] - 12))
        bass_voiced_notes.append({"midi": bass_root, "raw_onset_q": round(float(cq), 4), "raw_dur_q": span_q, "raw_velocity": 88})

    groove = {
        "chords_notes": chords_voiced_notes,
        "bass_notes": bass_voiced_notes,
        "perc_notes": [],
        "vel_at_q": lambda _q, lo, hi: int(round((lo + hi) * 0.5)),
    }
    vel_fn = groove["vel_at_q"]

    vocal_track_notes: list[dict] = []
    lead_track_notes: list[dict] = []
    counter_track_notes: list[dict] = []

    raw_voc = parsed["vocal_notes"]
    raw_ins = parsed["ins_notes"]
    if raw_voc and raw_ins:
        for n in raw_voc:
            oq = round(float(n["onset"]), 5)
            dq = max(0.0625, round(float(n["dur"]), 5))
            vocal_track_notes.append({"midi": n["midi"], "raw_onset_q": oq, "raw_dur_q": dq, "raw_velocity": vel_fn(oq, 64, 112)})
        for n in raw_ins:
            oq = round(float(n["onset"]), 5)
            dq = max(0.0625, round(float(n["dur"]), 5))
            overlaps_voc = any(
                vn["raw_onset_q"] < oq + dq - 0.05 and vn["raw_onset_q"] + vn["raw_dur_q"] > oq + 0.05
                for vn in vocal_track_notes
            )
            dst = counter_track_notes if overlaps_voc else lead_track_notes
            dst.append({"midi": n["midi"], "raw_onset_q": oq, "raw_dur_q": dq, "raw_velocity": vel_fn(oq, 56, 104)})
    else:
        src_mel = raw_ins or raw_voc
        target = vocal_track_notes if (raw_voc and not raw_ins) else lead_track_notes
        for n in src_mel:
            oq = round(float(n["onset"]), 5)
            dq = max(0.0625, round(float(n["dur"]), 5))
            target.append({"midi": n["midi"], "raw_onset_q": oq, "raw_dur_q": dq, "raw_velocity": vel_fn(oq, 62, 110)})

    if not vocal_track_notes and not lead_track_notes and not groove["chords_notes"]:
        raise MidiStudioError("No playable notes or chords were found in this ABC score.")

    chord_overrides = [
        {"bar": int(cq // q_per_bar), "beat_q": round(cq % q_per_bar, 4), "symbol": sym}
        for cq, sym in chord_events
        if 0 <= int(cq // q_per_bar) < n_bars
    ]
    sec_rows = []
    seen_sec_bars: set[int] = set()
    for sq, slbl in parsed["sections"]:
        b_i = max(0, min(n_bars - 1, int(float(sq) // q_per_bar)))
        if b_i not in seen_sec_bars:
            seen_sec_bars.add(b_i)
            sec_rows.append({"bar": b_i, "label": slbl})

    raw_session = {
        "schema": SCHEMA,
        "title": " ".join(str(parsed.get("title") or fallback_title or "Imported Recording").split()).strip()[:100] or "Imported Recording",
        "composer": " ".join(str(parsed.get("composer") or "").split()).strip()[:80],
        "bpm": bpm,
        "meter": meter,
        "bars": n_bars,
        "key": resolved_key,
        "quantize": {"grid": "0", "strength": 0.0, "swing": 0.50, "snap_ends": False, "legato_lead": False, "humanize": 0.0},
        "tracks": {
            "vocal": {"patch": "vocal_lead", "volume": 1.0, "pan": 0.0, "notes": vocal_track_notes},
            "lead": {"patch": "rhodes" if vocal_track_notes else "piano", "volume": 0.95, "pan": 0.08, "notes": lead_track_notes},
            "chords": {"patch": "piano", "volume": 0.82, "pan": -0.15, "notes": groove["chords_notes"]},
            "bass": {"patch": "electric_bass", "volume": 0.92, "pan": 0.0, "notes": groove["bass_notes"]},
            "counter": {"patch": "strings", "volume": 0.78, "pan": 0.22, "notes": counter_track_notes},
            "perc": {"patch": "studio_perc", "volume": 0.88, "pan": 0.0, "notes": groove["perc_notes"]},
        },
        "sections": sec_rows,
        "chord_overrides": chord_overrides,
        "vocal_meta": {
            "lyrics": str(lyrics_text or "").strip(),
            "voice_engine": "vocal_guide" if (vocal_track_notes and str(lyrics_text or "").strip()) else "instrumental",
        },
    }
    session = normalize_session(raw_session)
    summary = {
        "kind": "abc",
        "engine": "abc-parser",
        "pages_read": None,
        "meter": session["meter"],
        "meter_written": parsed["meter_written"],
        "bpm": session["bpm"],
        "key": session["key"],
        "bars": session["bars"],
        "total_notes": session["stats"]["total_notes"],
        "pitched_notes": session["stats"]["pitched_notes"],
        "perc_notes": session["stats"]["by_track"]["perc"],
        "tracks_populated": [tid for tid in TRACK_IDS if session["tracks"][tid]["notes"]],
        "custom_parts_count": 0,
        "written_chords": len(session.get("chord_overrides") or []),
        "has_lyrics": bool((session.get("vocal_meta") or {}).get("lyrics")),
        "warnings": [],
    }
    return session, summary



def export_session_to_format0_midi_bytes(session_in: dict, *, backing_only: bool = False) -> bytes:
    """Encode Format 0 with the practice project resolution or 480 PPQ by default."""
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    ppq = s.get("practice_ppq", PPQ_DEFAULT) if s.get("practice") else PPQ_DEFAULT
    min_ticks = 1 if s.get("practice") else 15
    n_num, n_den = meter_num_den(s["meter"])
    bpm = int(s["bpm"])
    mpqn = max(1, int(round(60_000_000.0 / float(bpm))))
    den_pow = int(round(math.log2(n_den)))
    sf, is_min = KEY_SIG_SF.get(s["key"], (0, 0))
    sf_byte = (sf + 256) if sf < 0 else sf

    events: list[tuple[int, int, bytes]] = [
        (0, 0, _meta_text(0x03, s["title"])),
        (0, 1, bytes([0xFF, 0x51, 0x03, (mpqn >> 16) & 0xFF, (mpqn >> 8) & 0xFF, mpqn & 0xFF])),
        (0, 2, bytes([0xFF, 0x58, 0x04, n_num & 0xFF, den_pow & 0xFF, 24, 8])),
        (0, 3, bytes([0xFF, 0x59, 0x02, sf_byte & 0xFF, is_min & 0xFF])),
    ]
    for spec in TRACK_SPECS:
        tid = spec["id"]
        if backing_only and tid in ("lead", "vocal"):
            continue
        tr = s["tracks"].get(tid)
        if not tr or not tr["active"] or not tr["notes"]:
            continue
        ch = int(spec["channel"]) & 0x0F
        if ch != DRUM_CHANNEL:
            events.append((0, 4, bytes([0xC0 | ch, tr["gm_program"] & 0x7F])))
        for n in tr["notes"]:
            st = int(round(n["onset_q"] * ppq))
            en = max(st + min_ticks, int(round((n["onset_q"] + n["dur_q"]) * ppq)))
            events.append((st, 6, bytes([0x90 | ch, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
            events.append((en, 5, bytes([0x80 | ch, n["midi"] & 0x7F, 0])))
    for cp in s.get("custom_parts") or []:
        if not cp.get("active") or not cp.get("notes"):
            continue
        if backing_only and cp.get("role") == "melody":
            continue
        ch = int(cp.get("channel", 5)) & 0x0F
        events.append((0, 4, bytes([0xC0 | ch, int(cp.get("gm_program", 48)) & 0x7F])))
        for n in cp["notes"]:
            st = int(round(n["onset_q"] * ppq))
            en = max(st + min_ticks, int(round((n["onset_q"] + n["dur_q"]) * ppq)))
            events.append((st, 6, bytes([0x90 | ch, n["midi"] & 0x7F, n["velocity"] & 0x7F])))
            events.append((en, 5, bytes([0x80 | ch, n["midi"] & 0x7F, 0])))

    end_tick = int(s["bars"] * s["quarters_per_bar"] * ppq) if s.get("practice") else 0
    trk = _encode_track(events, end_tick=end_tick)
    header = b"MThd" + struct.pack(">IHHH", 6, 0, 1, ppq)
    return header + trk


def import_musicxml_bytes_to_session(data: bytes, *, filename: str = "score.musicxml", fallback_title: str = "Imported Score") -> tuple[dict, dict]:
    """Import uncompressed MusicXML (.musicxml / .xml) or compressed MusicXML (.mxl) bytes into a multi-track session."""
    import tempfile
    ext = ".mxl" if filename.lower().endswith(".mxl") or data[:4] == b"PK\x03\x04" else ".musicxml"
    if ext == ".musicxml":
        head_txt = data[:4096].decode("utf-8", errors="ignore")
        if re.search(r"<!ENTITY\b", head_txt, re.I):
            raise MidiStudioError("MusicXML files with custom XML entities are not permitted.")
    with tempfile.TemporaryDirectory(prefix="free-ms-xml-") as tmp:
        p = Path(tmp) / ("score" + ext)
        p.write_bytes(data)
        notes_doc = _stdlib_musicxml_to_notes_doc(p)
        sr = notes_doc.get("_score_read")
        session, summary = score_notes_to_midi_studio_session(
            notes_doc,
            score_read=sr,
            fallback_title=fallback_title,
        )
        summary.update({
            "kind": "mxl" if ext == ".mxl" else "musicxml",
            "engine": "stdlib-musicxml",
            "warnings": list(notes_doc.get("warnings") or []),
        })
        return session, summary


def pack_musicxml_to_mxl_bytes(musicxml_text: str, *, inner_filename: str = "score.musicxml") -> bytes:
    """Package a MusicXML 4.0 string into a standard compressed .mxl ZIP container for MuseScore / Dorico / Finale / Sibelius."""
    safe_inner = re.sub(r"[^a-zA-Z0-9._-]", "_", inner_filename) or "score.musicxml"
    if not safe_inner.endswith((".musicxml", ".xml")):
        safe_inner += ".musicxml"
    container_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<container>\n'
        '  <rootfiles>\n'
        f'    <rootfile full-path="{safe_inner}" media-type="application/vnd.recordare.musicxml+xml"/>\n'
        '  </rootfiles>\n'
        '</container>\n'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("mimetype", b"application/vnd.recordare.musicxml", compress_type=zipfile.ZIP_STORED)
        zf.writestr("META-INF/container.xml", container_xml.encode("utf-8"))
        zf.writestr(safe_inner, musicxml_text.encode("utf-8"))
    return buf.getvalue()


def export_session_to_abc(session_in: dict) -> str:
    """Export a MidiStudioSession into standard human-readable ABC notation with chords, sections, and melody."""
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    title = s["title"]
    composer = s.get("composer") or "eleMusic Free MIDI Studio"
    meter = s["meter"]
    bpm = int(s["bpm"])
    key = s["key"]
    q_bar = float(s["quarters_per_bar"])
    n_bars = max(1, int(s["bars"]))
    chord_events, _ = extract_session_harmony(s)
    chord_by_bar: dict[int, list[tuple[float, str]]] = defaultdict(list)
    for w_q, sym in chord_events:
        b_i = int(float(w_q) // q_bar)
        chord_by_bar[b_i].append((float(w_q) - b_i * q_bar, sym))
    sec_by_bar = {int(sec["bar"]): sec["label"] for sec in (s.get("sections") or [])}

    lead_tuples, _ = weave_lead_and_counter(s)
    notes_by_bar: dict[int, list[tuple[float, float, int]]] = defaultdict(list)
    for on_q, dur_q, midi_p in lead_tuples:
        b_i = int(float(on_q) // q_bar)
        if 0 <= b_i < n_bars:
            notes_by_bar[b_i].append((float(on_q) - b_i * q_bar, float(dur_q), int(midi_p)))

    abc_key = "C" if key == "pent" else key
    sf, _ = KEY_SIG_SF.get(abc_key, (0, 0))
    sig_alts = _ABC_KEY_SIG_ALTS.get(abc_key, {})
    nat_pc_map = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    sharp_letters = (("C", 0), ("C", 1), ("D", 0), ("D", 1), ("E", 0), ("F", 0), ("F", 1), ("G", 0), ("G", 1), ("A", 0), ("A", 1), ("B", 0))
    flat_letters = (("C", 0), ("D", -1), ("D", 0), ("E", -1), ("E", 0), ("F", 0), ("G", -1), ("G", 0), ("A", -1), ("A", 0), ("B", -1), ("B", 0))
    letter_table = flat_letters if sf < 0 else sharp_letters

    def _midi_to_abc_pitch(m: int, bar_acc_state: dict[tuple[str, int], int]) -> str:
        pc = m % 12
        octv = (m // 12) - 1
        ltr, desired_alt = letter_table[pc]
        oct_shift = octv - 4
        cur_alt = bar_acc_state.get((ltr, oct_shift), sig_alts.get(ltr, 0))
        acc_prefix = ""
        if desired_alt != cur_alt:
            acc_prefix = {1: "^", 0: "=", -1: "_"}[desired_alt]
            bar_acc_state[(ltr, oct_shift)] = desired_alt
        body_tok = ltr.lower() + ("'" * (octv - 5)) if octv >= 5 else (ltr + ("," * (4 - octv)) if octv < 4 else ltr)
        return acc_prefix + body_tok

    def _dur_tok(d_q: float) -> str:
        thirtyseconds = max(1, int(round(d_q * 8)))
        frac = Fraction(thirtyseconds, 4)  # relative to L:1/8 (0.5q)
        if frac == 1:
            return ""
        if frac.denominator == 1:
            return str(frac.numerator)
        if frac.numerator == 1:
            return f"/{frac.denominator}"
        return f"{frac.numerator}/{frac.denominator}"

    header = [
        "X:1",
        f"T:{title}",
        f"C:{composer}",
        f"M:{meter}",
        "L:1/8",
        f"Q:1/4={bpm}",
        f"K:{abc_key}",
    ]
    bar_strs: list[str] = []
    for b in range(n_bars):
        tokens: list[str] = []
        if b in sec_by_bar:
            tokens.append(f"[P:{sec_by_bar[b].title()}]")
        bar_chords = chord_by_bar.get(b) or []
        b_notes = sorted(notes_by_bar.get(b) or [], key=lambda x: x[0])
        if not b_notes:
            c_prefix = f'"{bar_chords[0][1]}"' if bar_chords else ""
            bar_strs.append((" ".join(tokens) + " " if tokens else "") + f"{c_prefix}z{_dur_tok(q_bar)}")
            continue
        cursor = 0.0
        parts_b: list[str] = list(tokens)
        used_chords: set[int] = set()
        bar_acc_state: dict[tuple[str, int], int] = {}
        for on_rel, dur_q, mp in b_notes:
            if on_rel - cursor >= 0.12:
                parts_b.append("z" + _dur_tok(on_rel - cursor))
                cursor = on_rel
            c_lbl = ""
            for ci, (cw, csym) in enumerate(bar_chords):
                if ci not in used_chords and abs(cw - on_rel) <= 0.5:
                    c_lbl = f'"{csym}"'
                    used_chords.add(ci)
                    break
            clamped_dur = max(0.125, min(dur_q, q_bar - on_rel))
            parts_b.append(c_lbl + _midi_to_abc_pitch(mp, bar_acc_state) + _dur_tok(clamped_dur))
            cursor = max(cursor, min(q_bar, on_rel + clamped_dur))
        if q_bar - cursor >= 0.12:
            parts_b.append("z" + _dur_tok(q_bar - cursor))
        bar_strs.append(" ".join(parts_b))

    lines_out = list(header)
    for idx in range(0, len(bar_strs), 4):
        lines_out.append(" | ".join(bar_strs[idx:idx + 4]) + " |")
    return "\n".join(lines_out) + "\n"


def ensure_backing_tracks_populated(s: dict) -> dict:
    """Ensure a normalized session has audible backing notes for `backing_only=True` exports.
    If no non-melody tracks have notes, synthesize studio chord voicings + bass roots from `chord_overrides`,
    or raise `MidiStudioError` when no harmony or rhythm backing exists."""
    has_backing = any(
        s["tracks"][tid]["active"] and bool(s["tracks"][tid]["notes"])
        for tid in ("chords", "bass", "perc", "counter")
    ) or any(
        cp.get("active") and cp.get("role") != "melody" and bool(cp.get("notes"))
        for cp in (s.get("custom_parts") or [])
    )
    if has_backing:
        return s
    ov_list = s.get("chord_overrides") or []
    if not ov_list:
        raise MidiStudioError("Add Chords, Bass, Percussion, or Chord Pads before exporting Harmony .MIDI.")
    q_bar = float(s["quarters_per_bar"])
    total_q = float(s["bars"]) * q_bar
    evs = sorted((float(ov["bar"]) * q_bar + float(ov["beat_q"]), str(ov["symbol"])) for ov in ov_list)
    syn_chords: list[dict] = []
    syn_bass: list[dict] = []
    for idx_e, (on_q, sym) in enumerate(evs):
        end_q = evs[idx_e + 1][0] if idx_e + 1 < len(evs) else total_q
        dur_q = max(0.25, round(end_q - on_q, 4))
        voicing = chord_symbol_to_midi_voicing(sym, octave=4)
        for mp in voicing:
            syn_chords.append({"midi": mp, "onset_q": round(on_q, 4), "dur_q": dur_q, "velocity": 82})
        root_b = max(34, min(48, voicing[0] - 12))
        syn_bass.append({"midi": root_b, "onset_q": round(on_q, 4), "dur_q": dur_q, "velocity": 90})
    import copy
    s2 = copy.deepcopy(s)
    s2["tracks"]["chords"]["notes"] = syn_chords
    s2["tracks"]["chords"]["active"] = True
    s2["tracks"]["bass"]["notes"] = syn_bass
    s2["tracks"]["bass"]["active"] = True
    return s2


def synthesize_session_wav_bytes(session_in: dict, *, backing_only: bool = False, sample_rate: int = 44100) -> bytes:
    """Render a MidiStudioSession deterministically to stereo 16-bit PCM WAV bytes (capped at 90s for instant response)."""
    s = session_in if session_in.get("schema") == SCHEMA and "quarters_per_bar" in session_in else normalize_session(session_in)
    if backing_only:
        s = ensure_backing_tracks_populated(s)
    sr = max(22050, min(48000, int(sample_rate)))
    bpm = int(s["bpm"])
    sec_per_q = 60.0 / float(bpm)
    total_q = float(s["bars"]) * float(s["quarters_per_bar"])
    dur_sec = min(90.0, max(1.5, total_q * sec_per_q + 0.6))
    n_samples = int(math.ceil(dur_sec * sr))
    left = [0.0] * n_samples
    right = [0.0] * n_samples

    all_tracks = []
    for spec in TRACK_SPECS:
        tid = spec["id"]
        if backing_only and tid in ("lead", "vocal"):
            continue
        tr = s["tracks"].get(tid)
        if tr and tr["active"] and tr["notes"]:
            all_tracks.append((tid, tr["patch"], tr["volume"], tr["pan"], tr.get("role", spec["role"]), tr["notes"]))
    for cp in s.get("custom_parts") or []:
        if not cp.get("active") or not cp.get("notes"):
            continue
        if backing_only and cp.get("role") == "melody":
            continue
        all_tracks.append((cp["id"], cp["patch"], cp["volume"], cp["pan"], cp["role"], cp["notes"]))

    two_pi = 2.0 * math.pi
    for tid, patch, vol, pan, role, notes in all_tracks:
        eff_pan = float(pan if pan is not None else (-0.15 if tid == "chords" else (0.18 if tid == "counter" else 0.0)))
        eff_vol = float(vol if vol is not None else 1.0)
        if eff_vol <= 0.0005:
            continue
        gain_l = math.cos(((eff_pan + 1.0) * math.pi) / 4.0) * eff_vol
        gain_r = math.sin(((eff_pan + 1.0) * math.pi) / 4.0) * eff_vol
        is_perc = tid == "perc" or patch == "studio_perc"
        for n in notes[:4000]:
            s0 = max(0, int(n["onset_q"] * sec_per_q * sr))
            if s0 >= n_samples:
                continue
            amp = 0.22 * (float(n.get("velocity", 96)) / 127.0)
            if is_perc:
                is_kick = int(n["midi"]) in (35, 36, 47)
                s1 = min(n_samples, s0 + int(sr * (0.22 if is_kick else 0.08)))
                for idx in range(s0, s1):
                    tp = (idx - s0) / float(sr)
                    if is_kick:
                        sig = math.sin(two_pi * (125.0 * math.exp(-tp * 14.0) + 44.0) * tp) * math.exp(-tp * 11.0)
                    else:
                        sig = math.sin(idx * 12.9898) * 0.6 * math.exp(-tp * 34.0)
                    left[idx] += amp * sig * gain_l
                    right[idx] += amp * sig * gain_r
            else:
                freq = 440.0 * (2.0 ** ((int(n["midi"]) - 69) / 12.0))
                s1 = min(n_samples, int((n["onset_q"] + n["dur_q"]) * sec_per_q * sr + sr * 0.06))
                decay = 1.15 if role in ("chords", "bass") else 2.0
                w1 = two_pi * freq / float(sr)
                for idx in range(s0, s1):
                    k = idx - s0
                    t = k / float(sr)
                    env = (t / 0.008) if t < 0.008 else math.exp(-t * decay)
                    ph = w1 * k
                    sig = math.sin(ph) + 0.32 * math.sin(2.0 * ph) + 0.11 * math.sin(3.0 * ph)
                    left[idx] += amp * env * sig * gain_l
                    right[idx] += amp * env * sig * gain_r

    peak = max(max((abs(x) for x in left), default=0.0), max((abs(x) for x in right), default=0.0))
    scale_g = min(2.5, 0.88 / peak) if peak > 1e-4 else 1.0
    pcm = bytearray(n_samples * 4)
    pack_into = struct.pack_into
    for i in range(n_samples):
        li = max(-32767, min(32767, int(left[i] * scale_g * 32767.0)))
        ri = max(-32767, min(32767, int(right[i] * scale_g * 32767.0)))
        pack_into("<hh", pcm, i * 4, li, ri)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(bytes(pcm))
    return buf.getvalue()
