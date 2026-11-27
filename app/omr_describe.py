"""The piano-vocal reading (docs/BACKING-TRACKS-PLAN.md section 3.2): `score-read.json`, schema
`elemusic-backing-read/1`, from a score read by omr.musicxml.

Everything is per bar (1-based, in reading order; the printed measure number is kept beside it) and beat (1-based,
in the bar's beat unit), with the source (`musicxml`, `midi`, `omr:<engine>`) and a confidence. The rules, each
stated where it is applied:
- the voice: the staff with lyrics (most syllables); else a single-staff part whose name says voice (a hint only,
  never copied into output text); else the top staff over a grand staff when it is monophonic; else none.
- the piano: a two-staff part (grand staff) that is not the voice; else adjacent treble and bass single-staff parts.
- tempo: the first metronome mark; else a tempo word through TEMPO_WORDS (the plan's six Italian anchors, initial,
  plus their common English and German synonyms mapped onto the same anchors); else the file's <sound tempo>.
- flags: a bar whose primary voice in some staff does not fill the bar (pickup and final bars exempt), a missing
  time signature, notes outside the instrument's range, a meter change that alters the bar's length in quarters
  (score language v1 takes one; 4/4 to 2/2 keeps the grid and is only listed), a key change in one staff that the
  other staves do not share (`key-mismatch`), and on a score read from a page the marks a recognizer misses, which
  a track then plays wrong (EXP-0119 verify: two printed rit., a final fermata and Moderato missed, a slur read as a
  fermata; none was flagged):
  - `tempo-mark-missed`: a tempo or expression word in the engine's own text layer (Audiveris's OCR sentences, any
    role but lyrics and credits: it filed one Moderato as a title) that no read mark matches within a bar;
  - `hold-suspect`: a fermata the engine itself graded under FERMATA_GRADE_MIN, a slur or a tie misread as a hold;
  - `hold-check`: the final chord with no fermata read;
  - `tempo-check`: a bar that repeats a marked bar (notes REPEAT_SIMILARITY alike, REPEAT_MIN_DISTANCE bars away)
    without the slow-down, a tempo or hold the marked one reads.
  The engine layer is kept in the document (`engine_layer`) so a corrected score is checked against it again.
No title, composer or credit text is copied; part names are used as hints and reported only as generic roles.
"""
from __future__ import annotations

import re
from fractions import Fraction

READ_SCHEMA = "elemusic-omr-read/1"
from . import omr_metrics as M
from . import omr_musicxml as X

# the plan's table (section 3.2, initial, tuned by ear), plus synonyms mapped onto the same six anchors (initial)
TEMPO_ANCHORS = {"largo": 50, "adagio": 66, "andante": 80, "moderato": 100, "allegretto": 112, "allegro": 132}
TEMPO_WORDS = {
    "largo": "largo", "larghetto": "largo", "lento": "largo", "grave": "largo", "very slowly": "largo",
    "adagio": "adagio", "slowly": "adagio", "slow": "adagio", "langsam": "adagio", "lent": "adagio",
    "andante": "andante", "andantino": "andante", "moderately slow": "andante", "gehend": "andante",
    "moderato": "moderato", "moderately": "moderato", "moderate": "moderato", "mässig": "moderato",
    "mäßig": "moderato", "massig": "moderato", "modéré": "moderato", "modere": "moderato",
    "allegretto": "allegretto", "moderately fast": "allegretto", "brisk": "allegretto",
    "allegro": "allegro", "brightly": "allegro", "bright": "allegro", "lively": "allegro", "fast": "allegro",
    "rasch": "allegro", "lebhaft": "allegro", "vif": "allegro", "animé": "allegro", "anime": "allegro",
}
EXPRESSION = (   # (regex on the lowercased text, kind)
    (r"\brit(ard(ando)?)?\b\.?|\britard\.", "ritardando"), (r"\brall(entando)?\b\.?", "rallentando"),
    (r"\briten(uto)?\b\.?", "ritenuto"), (r"\baccel(erando)?\b\.?", "accelerando"),
    (r"\ba\s*tempo\b", "a tempo"), (r"\btempo i\b|\btempo primo\b|\btempo 1\b", "tempo primo"),
    (r"\bcolla voce\b|\bcol canto\b|\bcolla parte\b", "colla voce"), (r"\bfreely\b|\blibre(ment)?\b", "freely"),
    (r"\bad lib(itum)?\b\.?", "ad libitum"), (r"\brubato\b", "rubato"), (r"\bmorendo\b", "morendo"),
    (r"\bcalando\b", "calando"), (r"\bstringendo\b", "stringendo"), (r"\ballargando\b|\ballarg\.", "allargando"),
    (r"\bsmorz(ando)?\b", "smorzando"), (r"\bsostenuto\b|\bsost\.", "sostenuto"), (r"\bcresc(endo)?\b\.?", "crescendo"),
    (r"\bdecresc(endo)?\b\.?", "decrescendo"), (r"\bdim(inuendo)?\b\.?", "diminuendo"), (r"\bvamp\b", "vamp"),
    (r"\bcolla 8|\b8va\b", "ottava"), (r"\bsenza\b", "senza"), (r"\bpoco a poco\b", "poco a poco"),
)
JUMPS = ((r"\bd\.?\s?s\.?\b|\bdal segno\b", "dal segno"), (r"\bd\.?\s?c\.?\b|\bda capo\b", "da capo"),
         (r"\bal coda\b", "al coda"), (r"\bal fine\b", "al fine"), (r"\bto coda\b|\bvers la coda\b", "to coda"),
         (r"^\s*fine\s*$|\bfine\b", "fine"), (r"^\s*coda\s*$", "coda"))
VOICE_HINTS = ("voice", "vocal", "voix", "stimme", "gesang", "singstimme", "soprano", "mezzo", "alto", "contralto",
               "tenor", "baritone", "bass voice", "melody", "singer", "canto", "solo")
PIANO_RANGE = (21, 108)
VOICE_RANGE = (36, 96)          # C2 to C7: a sung line outside this is almost certainly a misread
MONOPHONY_MIN = 0.8             # score_in.MONOPHONY_MIN (initial)
METER_V1 = {(2, 2): ("4/4", 2.0), (6, 8): ("2/4", 1.0), (12, 8): ("4/4", 1.0), (3, 8): ("3/4", 2.0),
            (9, 8): ("3/4", 1.0)}   # docs/BACKING-TRACKS-PLAN.md section 2: written meter -> v1 meter, tempo factor
# the marks a track plays (tempo.py): each family is one kind of check
SLOWING = ("ritardando", "rallentando", "ritenuto", "allargando", "morendo", "calando", "smorzando")
FAMILIES = {**{k: "slow-down" for k in SLOWING}, "a tempo": "a tempo", "tempo primo": "a tempo",
            "accelerando": "speed-up", "stringendo": "speed-up", "colla voce": "free", "freely": "free",
            "ad libitum": "free", "rubato": "free"}
FERMATA_GRADE_MIN = 0.5     # initial, from Audiveris's own grades (2026-11-02): the 5 fermatas of the Nobody Knows
                            # scan its transcription confirms graded 0.671 to 0.727; the 2 it read where none is
                            # printed (the Ball Game scan's bar 57 slur, a bench photo) 0.261 and 0.192
REPEAT_SIMILARITY = 0.8     # initial: a bar this alike (Dice over pitch and onset, omr.metrics) repeats a marked bar
REPEAT_MIN_DISTANCE = 4     # initial: bars apart (a sequence of neighbours is not a repeat of the passage)
MARK_WINDOW_BARS = 1        # a mark this many bars away still counts as the one the page prints


def _beat(onset: Fraction, time) -> float:
    unit = Fraction(4, time[1]) if time else Fraction(1)
    return round(float(onset / unit) + 1.0, 4)


def staff_table(score: X.Score) -> list:
    """Per staff, top to bottom: part, staff, notes, syllables, clef, monophony, sounding range, voice-name hint."""
    rows = []
    for pi, part in enumerate(score.parts):
        hint = any(h in (part.name or "").lower() or h in (part.instrument or "").lower() for h in VOICE_HINTS)
        for staff in range(1, max(1, part.staves) + 1):
            notes = [n for n in part.notes if n.staff == staff and not n.rest and not n.grace]
            onsets: dict = {}
            for n in notes:
                onsets.setdefault((n.measure, n.onset), 0)
                onsets[(n.measure, n.onset)] += 1
            mono = (sum(1 for c in onsets.values() if c == 1) / len(onsets)) if onsets else 0.0
            pitches = [X.sounding(part, n.pitch) for n in notes if n.pitch is not None]
            clef = ""
            for m in part.measures[:1]:
                for (s, sign, line, octave, _o) in m.clefs:
                    if s == staff:
                        clef = f"{sign}{line or ''}" + (f"{octave:+d}" if octave else "")
            rows.append({"part": part.id, "part_index": pi, "staff": staff, "notes": len(notes),
                         "syllables": sum(len(n.lyrics) for n in notes), "clef": clef, "monophony": round(mono, 3),
                         "low": min(pitches) if pitches else None, "high": max(pitches) if pitches else None,
                         "voice_hint": hint and part.staves == 1})
    return rows


def pick_voice(rows: list) -> dict | None:
    with_lyrics = [r for r in rows if r["syllables"] > 0]
    if with_lyrics:
        best = max(with_lyrics, key=lambda r: (r["syllables"], -r["part_index"]))
        return dict(best, rule="the staff with lyrics", confidence=0.95)
    hinted = [r for r in rows if r["voice_hint"] and r["notes"] > 0]
    if hinted:
        return dict(hinted[0], rule="a single-staff part named as a voice (hint)", confidence=0.7)
    if len(rows) >= 3 and rows[0]["notes"] > 0 and rows[0]["monophony"] >= MONOPHONY_MIN and \
            rows[0]["clef"].startswith("G"):
        return dict(rows[0], rule="the monophonic top staff over a grand staff", confidence=0.6)
    return None


def pick_piano(score: X.Score, rows: list, voice: dict | None) -> dict | None:
    vkey = (voice["part"], voice["staff"]) if voice else None
    for part in score.parts:
        if part.staves == 2 and vkey not in ((part.id, 1), (part.id, 2)):
            return {"part": part.id, "staves": [1, 2], "rule": "a two-staff part (grand staff)"}
    for part in score.parts:
        if part.staves >= 3 and vkey and vkey[0] == part.id:
            rest = [s for s in range(1, part.staves + 1) if s != vkey[1]]
            return {"part": part.id, "staves": rest[-2:], "rule": "the two staves under the voice in one part"}
    singles = [r for r in rows if (voice is None or (r["part"], r["staff"]) != vkey)]
    for a, b in zip(singles, singles[1:]):
        if a["clef"].startswith("G") and b["clef"].startswith("F"):
            return {"parts": [a["part"], b["part"]], "staves": [a["staff"], b["staff"]],
                    "rule": "adjacent treble and bass staves"}
    others = [r for r in rows if voice is None or (r["part"], r["staff"]) != vkey]
    if others:
        return {"parts": sorted({r["part"] for r in others}), "rule": "every staff that is not the voice"}
    return None


def _match(text: str, table) -> str | None:
    low = text.lower()
    for pattern, kind in table:
        if re.search(pattern, low):
            return kind
    return None


def _match_all(text: str, table) -> list:
    low = text.lower()
    return [kind for pattern, kind in table if re.search(pattern, low)]


def tempo_word(text: str) -> tuple:
    """(anchor, bpm) for a tempo word, or (None, None). The longest synonym found in the text wins; the dance and
    march words of old song sheets ("Tempo di Valse", "Tempo di Marcia") take the renderer's values (DANCE_TEMPI)."""
    low = text.lower().strip()
    table = {**{w: (a, TEMPO_ANCHORS[a]) for w, a in TEMPO_WORDS.items()}, **DANCE_TEMPI}
    hits = [w for w in table if re.search(r"(?<![a-zäöüé])" + re.escape(w) + r"(?![a-zäöüé])", low)]
    if not hits:
        return None, None
    return table[max(hits, key=len)]


# the renderer's values for these words (labs/src/elemusic_labs/backing/read.py TEMPO_WORDS, initial, quarter BPM), so
# the read and the track agree on the tempo of a waltz or march song
DANCE_TEMPI = {"tempo di valse": ("valse", 160), "tempo di valzer": ("valse", 160), "valse lente": ("valse", 120),
               "valse": ("valse", 160), "waltz": ("valse", 160), "tempo di marcia": ("march", 112),
               "march": ("march", 112), "marcia": ("march", 112)}


def describe(score: X.Score, *, source: dict, engine: dict | None = None, pages: list | None = None,
             expected_note_f1: float | None = None, layer: dict | None = None) -> dict:
    """The score-read.json document for a read score. `layer`: what the engine saw beside its MusicXML
    ({"texts": [...], "fermatas": [...]} with a `bar` each; omr.read from engines.audiveris_layer)."""
    src_kind = source.get("kind", "musicxml")
    src_label = f"omr:{engine['name']}" if engine and engine.get("name") not in (None, "musicxml", "midi") else src_kind
    rows = staff_table(score)
    voice = pick_voice(rows)
    piano = pick_piano(score, rows, voice)
    ref = score.parts[0]
    n_bars = score.measure_count
    measures = ref.measures
    first = measures[0] if measures else None
    out = {"schema": READ_SCHEMA, "source": source, "engine": engine or {"name": src_kind},
           "read_source": src_label, "bars": n_bars, "parts": [], "flags": []}
    # parts and staves (generic roles only)
    vkey = (voice["part"], voice["staff"]) if voice else None
    for p in score.parts:
        staves = []
        for r in (r for r in rows if r["part"] == p.id):
            role = "voice" if (r["part"], r["staff"]) == vkey else "other"
            if piano and role != "voice":
                if piano.get("part") == p.id and r["staff"] in piano.get("staves", []):
                    role = "piano-rh" if r["staff"] == min(piano["staves"]) else "piano-lh"
                elif p.id in piano.get("parts", []):
                    if piano.get("rule") == "adjacent treble and bass staves":
                        role = "piano-rh" if r["clef"].startswith("G") else "piano-lh"
                    else:
                        role = "accompaniment"
            staves.append({"staff": r["staff"], "role": role, "clef": r["clef"], "notes": r["notes"],
                           "syllables": r["syllables"], "monophony": r["monophony"],
                           "range": [X.pitch_name(r["low"]), X.pitch_name(r["high"])] if r["low"] is not None else None})
        out["parts"].append({"id": p.id, "staves": staves, "midi_program": p.program,
                             "transpose_octave": p.transpose_octave or 0})
    out["voice"] = None
    if voice:
        vpart = next(p for p in score.parts if p.id == voice["part"])
        vnotes = sorted((n for n in vpart.notes if n.staff == voice["staff"] and not n.rest and not n.grace),
                        key=lambda n: (n.measure, n.onset))
        out["voice"] = {"part": voice["part"], "staff": voice["staff"], "rule": voice["rule"],
                        "confidence": voice["confidence"],
                        "range": {"low": voice["low"], "high": voice["high"], "low_name": X.pitch_name(voice["low"]),
                                  "high_name": X.pitch_name(voice["high"])},
                        "first_note_bar": vnotes[0].measure + 1 if vnotes else None,
                        "last_note_bar": vnotes[-1].measure + 1 if vnotes else None}
    out["piano"] = piano
    # meter, key, pickup
    times = []
    for m in measures:                       # a time signature restated unchanged (a new page) is not a change
        if m.time_change and m.time and (not times or tuple(times[-1][1]) != tuple(m.time)):
            times.append((m.index + 1, m.time))
    keys = [(m.index + 1, m.key) for m in measures if m.key_change and m.key]

    def bar_quarters(t) -> Fraction:
        return Fraction(t[0]) * 4 / Fraction(t[1])

    q_first = bar_quarters(first.time) if first is not None and first.time else None
    # a change that keeps the bar's length in quarters (4/4 and 2/2, 3/4 and 6/8) keeps the renderer's grid
    # (backing.build), so it is listed, not flagged; any other change is flagged
    out["meter"] = {"first": f"{first.time[0]}/{first.time[1]}" if first is not None and first.time else None,
                    "changes": [{"bar": b, "meter": f"{t[0]}/{t[1]}",
                                 "same_bar_length": q_first is not None and bar_quarters(t) == q_first}
                                for b, t in times[1:]],
                    "read": bool(first is not None and first.time)}
    if first is not None and first.time and tuple(first.time) in METER_V1:
        v1, factor = METER_V1[tuple(first.time)]
        out["meter"]["score_language_v1"] = {"meter": v1, "tempo_factor": factor,
                                             "basis": "docs/BACKING-TRACKS-PLAN.md section 2"}
    if first is not None and not first.time:
        out["flags"].append({"bar": 1, "kind": "meter-missing", "detail": "no time signature was read"})
    other = [c for c in out["meter"]["changes"] if not c["same_bar_length"]]
    if other:
        out["flags"].append({"bar": other[0]["bar"], "kind": "meter-change",
                             "detail": "score language v1 takes one bar length per piece (v1.1 per-bar beats)"})
    out["key"] = {"first": {"fifths": first.key[0], "mode": first.key[1], "name": X.fifths_name(*first.key)}
                  if first is not None and first.key else None,
                  "changes": [{"bar": b, "fifths": k[0], "mode": k[1], "name": X.fifths_name(*k)} for b, k in keys[1:]]}
    pickup = None
    if first is not None and first.nominal and first.length < first.nominal and (first.implicit or n_bars > 1):
        pickup = {"bar": 1, "quarters": float(first.length), "number": first.number}
    elif first is not None and first.implicit:
        pickup = {"bar": 1, "quarters": float(first.length), "number": first.number}
    out["pickup"] = pickup
    # tempo
    marks = []
    for p in score.parts:
        for d in p.directions:
            mt = measures[d.measure].time if d.measure < len(measures) else None
            if d.kind == "metronome" and d.value.get("quarter_bpm"):
                marks.append({"bar": d.measure + 1, "beat": _beat(d.onset, mt), "kind": "metronome",
                              "text": d.text, "bpm": d.value["quarter_bpm"]})
            elif d.kind == "words":
                anchor, bpm = tempo_word(d.text)
                if anchor:
                    marks.append({"bar": d.measure + 1, "beat": _beat(d.onset, mt), "kind": "word", "text": d.text,
                                  "anchor": anchor, "bpm": bpm, "bpm_basis": "TEMPO_WORDS (initial)"})
            elif d.kind == "sound" and d.value.get("tempo"):
                try:
                    marks.append({"bar": d.measure + 1, "beat": _beat(d.onset, mt), "kind": "sound",
                                  "bpm": round(float(d.value["tempo"]), 3)})
                except ValueError:
                    pass
    marks.sort(key=lambda m: (m["bar"], m["beat"]))
    nominal, basis = None, None
    for mark_kind in ("metronome", "word", "sound"):
        hit = next((m for m in marks if m["kind"] == mark_kind), None)
        if hit:
            nominal, basis = hit["bpm"], mark_kind
            break
    out["tempo"] = {"nominal_bpm": nominal, "basis": basis or "none read (the caller sets --tempo)", "marks": marks}
    if nominal is None:
        out["flags"].append({"bar": 1, "kind": "tempo-missing", "detail": "no metronome mark or known tempo word"})
    # expression, dynamics, wedges, pedal, form
    expression, dynamics, wedges, pedal, jumps, segno, coda = [], [], [], [], [], [], []
    open_wedges: dict = {}
    for p in score.parts:
        for d in p.directions:
            mt = measures[d.measure].time if d.measure < len(measures) else None
            at = {"bar": d.measure + 1, "beat": _beat(d.onset, mt), "part": p.id, "staff": d.staff}
            if d.kind == "words":
                k = _match(d.text, EXPRESSION)
                if k:
                    expression.append(dict(at, kind=k, text=d.text))
                for j in _match_all(d.text, JUMPS):
                    jumps.append(dict(at, kind=j, text=d.text))
            elif d.kind == "dynamics":
                dynamics.append(dict(at, mark=d.text))
            elif d.kind == "wedge":
                key = (p.id, d.value.get("number", "1"))
                if d.text in ("crescendo", "diminuendo"):
                    open_wedges[key] = dict(at, kind=d.text)
                elif d.text == "stop" and key in open_wedges:
                    w = open_wedges.pop(key)
                    wedges.append({"kind": w["kind"], "from": {"bar": w["bar"], "beat": w["beat"]},
                                   "to": {"bar": at["bar"], "beat": at["beat"]}, "part": p.id, "staff": w["staff"]})
            elif d.kind == "pedal":
                pedal.append(dict(at, type=d.text))
            elif d.kind == "segno":
                segno.append(at)
            elif d.kind == "coda":
                coda.append(at)
            elif d.kind == "sound":
                for attr, jump in (("dacapo", "da capo"), ("dalsegno", "dal segno"), ("fine", "fine"),
                                   ("tocoda", "to coda")):
                    if d.value.get(attr):
                        jumps.append(dict(at, kind=jump, text=f"<sound {attr}>"))
    for key, w in open_wedges.items():
        wedges.append({"kind": w["kind"], "from": {"bar": w["bar"], "beat": w["beat"]}, "to": None, "part": key[0],
                       "staff": w["staff"]})
    repeats, endings = [], []
    for m in measures:
        for b in m.barlines:
            if b.get("repeat"):
                repeats.append({"bar": m.index + 1, "direction": b["repeat"], "times": b.get("times")})
            if b.get("ending"):
                endings.append({"bar": m.index + 1, **b["ending"]})
            if b.get("segno"):
                segno.append({"bar": m.index + 1, "beat": 1.0})
            if b.get("coda"):
                coda.append({"bar": m.index + 1, "beat": 1.0})
    out["marks"] = {"expression": expression, "dynamics": dynamics, "wedges": wedges, "pedal": pedal}
    out["form"] = {"repeats": repeats, "endings": endings, "segno": segno, "coda": coda, "jumps": jumps,
                   "expandable": _form_ok(repeats, jumps, segno, coda)}
    # notes: fermatas, breaths, caesuras, arpeggios, cue, grace; lyrics
    fermatas, breaths, caesuras, arps, syllables = [], [], [], [], []
    cue = grace = 0
    for p in score.parts:
        for n in p.notes:
            mt = measures[n.measure].time if n.measure < len(measures) else None
            at = {"bar": n.measure + 1, "beat": _beat(n.onset, mt), "part": p.id, "staff": n.staff}
            if n.grace:
                grace += 1
            if n.cue:
                cue += 1
            if n.chord:
                continue
            if n.fermata:
                fermatas.append(dict(at, on="rest" if n.rest else "note", quarters=float(n.duration)))
            if n.breath:
                breaths.append(at)
            if n.caesura:
                caesuras.append(at)
            if n.arpeggiate:
                arps.append(at)
        for m in p.measures:
            if any(b.get("fermata") for b in m.barlines):
                fermatas.append({"bar": m.index + 1, "beat": None, "part": p.id, "staff": None, "on": "barline"})
    if voice:
        vpart = next(p for p in score.parts if p.id == voice["part"])
        for n in sorted((n for n in vpart.notes if n.staff == voice["staff"]), key=lambda n: (n.measure, n.onset)):
            mt = measures[n.measure].time if n.measure < len(measures) else None
            for ly in n.lyrics:
                syllables.append({"bar": n.measure + 1, "beat": _beat(n.onset, mt), "verse": ly.number,
                                  "syllabic": ly.syllabic, "text": ly.text, "extend": ly.extend})
    out["marks"].update(fermatas=fermatas, breaths=breaths, caesuras=caesuras, arpeggios=arps)
    out["notes"] = {"cue": cue, "grace": grace, "total": len(score.all_notes())}
    out["lyrics"] = {"syllables": len(syllables), "verses": sorted({s["verse"] for s in syllables}),
                     "text": _verse_text(syllables), "items": syllables}
    chords = []
    for p in score.parts:
        for h in p.harmonies:
            mt = measures[h.measure].time if h.measure < len(measures) else None
            chords.append({"bar": h.measure + 1, "beat": _beat(h.onset, mt), "text": h.text, "kind": h.kind})
    out["chord_symbols"] = sorted(chords, key=lambda c: (c["bar"], c["beat"]))
    # intro and ending
    if out["voice"] and out["voice"]["first_note_bar"]:
        fb, lb = out["voice"]["first_note_bar"], out["voice"]["last_note_bar"]
        out["intro_bars"] = [1, fb - 1] if fb > 1 else None
        out["ending_bars"] = [lb + 1, n_bars] if lb < n_bars else None
    else:
        out["intro_bars"] = out["ending_bars"] = None
    # bars and flags
    bars = []
    for m in measures:
        lengths = M.primary_voice_lengths(score, m.index)
        nominal = m.nominal
        flag = []
        last = m.index == n_bars - 1
        if nominal and lengths and not (m.index == 0 and pickup) and not last:
            short = [f"{k[0]}:{k[1]}" for k, v in lengths.items() if abs(v - nominal) > M.ONSET_TOL]
            if short:
                flag.append({"kind": "rhythm", "detail": f"staves {', '.join(short)} do not fill {float(nominal)} "
                                                         f"quarters"})
        for p in score.parts:
            for n in p.notes:
                if n.measure != m.index or n.pitch is None or n.rest:
                    continue
                s = X.sounding(p, n.pitch)
                lo, hi = VOICE_RANGE if vkey == (p.id, n.staff) else PIANO_RANGE
                if not lo <= s <= hi:
                    flag.append({"kind": "range", "detail": f"{X.pitch_name(s)} outside {X.pitch_name(lo)} to "
                                                            f"{X.pitch_name(hi)}"})
                    break
        conf = 1.0 if src_kind in ("musicxml", "midi") else (expected_note_f1 if expected_note_f1 is not None else None)
        if flag and conf is not None:
            conf = min(conf, 0.5)
        bars.append({"bar": m.index + 1, "number": m.number, "page": m.page + 1,
                     "meter": f"{m.time[0]}/{m.time[1]}" if m.time else None,
                     "quarters": float(m.length), "flags": flag, "confidence": conf})
        for f in flag:
            out["flags"].append({"bar": m.index + 1, **f})
    # the checks a bar's notes do not show: a key one staff alone changes, and on a page read by an engine the
    # tempo marks and holds it likely missed or invented
    extra = key_mismatches(score, rows)
    if src_kind not in ("musicxml", "midi"):
        extra += tempo_mark_checks(score, out, layer)
    out["engine_layer"] = layer
    by_bar = {b["bar"]: b for b in bars}
    for f in sorted(extra, key=lambda f: f["bar"]):
        out["flags"].append(f)
        row = by_bar.get(f["bar"])
        if row is not None:
            row["flags"].append({k: v for k, v in f.items() if k != "bar"})
            if row["confidence"] is not None:
                row["confidence"] = min(row["confidence"], 0.5)
    out["bar_table"] = bars
    out["confidence_basis"] = ("exact: read from a symbolic file" if src_kind in ("musicxml", "midi") else
                               "the engine's measured note F1 for this input class (omr/policy.py, EXP-0115); "
                               "flagged bars capped at 0.5")
    out["pages"] = pages or []
    out["summary"] = summary_line(out)
    return out


def key_mismatches(score: X.Score, rows: list) -> list:
    """`key-mismatch` flags: the first bar where the staves that hold notes stop agreeing on the (sounding) key
    signature, because one of them changed key and another did not (EXP-0119 verify: the voice read a change to no
    flats at bar 34 of a page that keeps three)."""
    staves = [(r["part"], r["staff"]) for r in rows if r["notes"] > 0]
    if len(staves) < 2:
        return []
    parts = {p.id: p for p in score.parts}
    n = score.measure_count

    def key_at(pid, staff, i):
        part = parts[pid]
        if i >= len(part.measures):
            return None
        k = X.key_on_staff(part.measures[i], staff)
        return None if k is None else X.sounding_fifths(k[0], part.transpose_chromatic)

    def name(known, s):
        return X.fifths_name(known[s], "major").replace(" major", "")

    flags, agreeing = [], True
    for i in range(n):
        keys = {s: key_at(s[0], s[1], i) for s in staves}
        known = {s: k for s, k in keys.items() if k is not None}
        differ = len(set(known.values())) > 1
        if differ and agreeing:
            changed = [s for s in known if i > 0 and key_at(s[0], s[1], i - 1) != known[s]]
            kept = [s for s in known if s not in changed]
            listing = "; ".join(f"part {p} staff {st}: {name(known, (p, st))}" for p, st in known)
            if i == 0:
                flags.append({"bar": 1, "kind": "key-mismatch",
                              "detail": f"the staves start in different keys ({listing}); check the key signatures"})
            elif changed and kept:
                said = "; ".join(f"part {p} staff {st} to {name(known, (p, st))}" for p, st in changed)
                others = "; ".join(f"part {p} staff {st}: {name(known, (p, st))}" for p, st in kept)
                flags.append({"bar": i + 1, "kind": "key-mismatch",
                              "detail": f"a key change ({said}) the other staves do not share ({others}); check "
                                        "the key signature on the page"})
        agreeing = not differ
    return flags


def _family(kind: str | None) -> str | None:
    return FAMILIES.get(kind) if kind else None


def tempo_mark_checks(score: X.Score, doc: dict, layer: dict | None) -> list:
    """The tempo-mark and hold checks of a score read from a page (see the module docstring)."""
    flags, seen = [], set()

    def add(bar, kind, detail):
        if bar is None or (bar, kind) in seen:
            return
        seen.add((bar, kind))
        flags.append({"bar": int(bar), "kind": kind, "detail": detail})

    marks = doc["marks"]
    family_bars: dict = {}
    for e in marks.get("expression", []):
        fam = _family(e["kind"])
        if fam:
            family_bars.setdefault(fam, set()).add(e["bar"])
    hold_bars = {f["bar"] for f in marks.get("fermatas", [])}
    tempo_bars = {m["bar"] for m in doc["tempo"]["marks"]}

    def near(bars: set, bar: int) -> bool:
        return any(abs(b - bar) <= MARK_WINDOW_BARS for b in bars)

    # 1. the engine's text layer: tempo and expression words its export left out
    for t in (layer or {}).get("texts", []):
        bar = t.get("bar")
        if bar is None:
            continue
        text = t.get("text") or ""
        anchor, bpm = tempo_word(text)
        fam = _family(_match(text, EXPRESSION))
        if anchor and not near(tempo_bars, bar):
            add(bar, "tempo-mark-missed", f"the page's text {text!r} (read by the engine as {t.get('role')}) is a "
                                          f"tempo word the read score does not carry, so its tempo ({bpm} BPM) is "
                                          "not played; check it and add it")
        elif fam and not near(family_bars.get(fam, set()), bar):
            add(bar, "tempo-mark-missed", f"the page's text {text!r} (read by the engine as {t.get('role')}) is a "
                                          f"mark ({fam}) the read score does not carry, so it is not played; check it "
                                          "and add it")
    # 2. holds the engine graded low: a slur or a tie read as a fermata
    for f in (layer or {}).get("fermatas", []):
        g = f.get("grade")
        if f.get("bar") is not None and g is not None and g < FERMATA_GRADE_MIN:
            add(f["bar"], "hold-suspect", f"a fermata read with the engine's own grade {g} ({f.get('shape')}; the "
                                          f"fermatas it reads where one is printed grade 0.67 to 0.73): it may be a "
                                          "slur or a tie, and the track holds this bar; check the page")
    # 3. a held final chord (it rings to the bar line, half the bar or longer) with no fermata read; a short final
    # stroke with a rest after it (a song sheet's button ending, the Ball Game scan's bar 77) is not checked
    notes = score.all_notes(rests=False, grace=False)
    if notes:
        li = max(n.measure for n in notes)
        in_last = [n for n in notes if n.measure == li]
        onset = max(n.onset for n in in_last)
        chord = [n for n in in_last if n.onset == onset]
        ref = score.parts[0].measures[li] if li < len(score.parts[0].measures) else None
        bar_len = (ref.nominal or ref.length) if ref is not None else None
        held = bar_len is not None and any(n.onset + n.duration >= bar_len - M.ONSET_TOL and
                                           n.duration >= bar_len / 2 - M.ONSET_TOL for n in chord)
        if held and (li + 1) not in hold_bars:
            add(li + 1, "hold-check", "the final chord is held to the bar line with no fermata read; if the page "
                                      "prints one, add it (a hold that is not read is not played: the track's own "
                                      "final slow-down plays instead)")
    # 4. a bar that repeats a marked bar without its slow-down or its hold (the marks whose absence changes the
    # track; a missed a tempo changes little, since an unclosed slow-down ends by itself after two bars)
    bar_notes = M.bars_of(score)
    marked = [(b, "slow-down") for b in family_bars.get("slow-down", set())] + [(b, "hold") for b in hold_bars]
    have = {"slow-down": family_bars.get("slow-down", set()), "hold": hold_bars}
    for b, fam in sorted(marked):
        if not 1 <= b <= len(bar_notes) or not bar_notes[b - 1]:
            continue
        for j in range(len(bar_notes)):
            other = j + 1
            if abs(other - b) < REPEAT_MIN_DISTANCE or not bar_notes[j]:
                continue
            sim = M.bar_similarity(bar_notes[b - 1], bar_notes[j])
            if sim >= REPEAT_SIMILARITY and not near(have.get(fam, set()), other):
                what = "a fermata" if fam == "hold" else f"a {fam} mark"
                add(other, "tempo-check", f"this bar repeats bar {b} (notes {sim:.2f} alike), which reads {what}; "
                                          "none is read here: check the page")
    return flags


def _form_ok(repeats, jumps, segno, coda) -> dict:
    fwd = sum(1 for r in repeats if r["direction"] == "forward")
    back = sum(1 for r in repeats if r["direction"] == "backward")
    needs_segno = any(j["kind"] == "dal segno" for j in jumps)
    needs_coda = any(j["kind"] in ("to coda", "al coda") for j in jumps)
    problems = []
    if fwd > back:
        problems.append("a forward repeat without its backward repeat")
    if needs_segno and not segno:
        problems.append("D.S. without a segno")
    if needs_coda and not coda:
        problems.append("a coda jump without a coda sign")
    return {"ok": not problems, "problems": problems}


def _verse_text(syllables: list) -> dict:
    out: dict = {}
    for s in syllables:
        t = out.get(s["verse"], "")
        joiner = "" if t.endswith("-") else (" " if t else "")
        piece = s["text"] + ("-" if s["syllabic"] in ("begin", "middle") else "")
        out[s["verse"]] = t + joiner + piece
    return out


def summary_line(doc: dict) -> str:
    v = doc.get("voice")
    parts = [f"{doc['bars']} bars", f"meter {doc['meter']['first'] or 'not read'}",
             f"key {(doc['key']['first'] or {}).get('name') or 'not read'}",
             f"tempo {doc['tempo']['nominal_bpm'] or 'not read'}"]
    if v:
        parts.append(f"voice {v['part']} staff {v['staff']} ({v['range']['low_name']} to {v['range']['high_name']})")
    else:
        parts.append("no voice staff")
    parts.append(f"{doc['lyrics']['syllables']} syllables")
    parts.append(f"{len(doc['flags'])} flags")
    return "; ".join(parts)
