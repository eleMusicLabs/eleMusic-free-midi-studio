"""The OMR bench measures (EXP-0115; docs/BACKING-TRACKS-PLAN.md section 3.1): a read score against its truth, both
read by `omr.musicxml` so the comparison never depends on which tool wrote the file.

Definitions (each is reported per page and pooled per engine, tier and family):
- Bars are aligned first: a monotonic alignment that maximizes the summed per-bar similarity (Dice over the bar's
  (pitch, onset) notes), so a missed or extra barline costs that bar, not the rest of the page.
- note F1: written MIDI pitch plus onset within the bar (tolerance ONSET_TOL quarters), one-to-one inside aligned
  bars, all parts and staves pooled; grace notes left out of both sides; cue notes kept (they are on the page).
- onset F1: the distinct onset positions per aligned bar, pitch ignored (rhythm reading).
- pitch-sequence F1: the onset events of the whole page in reading order, aligned without bars or times; the
  pitches the two sides share per aligned event (the right notes in the right order, whatever the rhythm).
- duration accuracy: among note-F1 matches, the share whose written durations agree within ONSET_TOL.
- rhythm accuracy: the share of read bars whose primary voice in every staff fills the bar the truth expects
  (the aligned truth bar's length; the truth's meter for an unaligned bar).
- bar count: read bars against truth bars on the page (exact agreement and absolute difference).
- key, meter: the first key signature and time signature read against the truth's at the page's first bar.
- clefs: the first clef per staff, top to bottom, against the truth's staves; staves: the count agreement.
- lyric recovery: 1 minus the syllable error rate (Levenshtein over normalized syllables in reading order),
  scored on pages whose truth has at least LYRIC_MIN syllables (some PDMX scores carry a credit line as a lyric).
- chord symbols, dynamics, fermatas: matched per aligned bar; precision and recall (n/a when the truth has none).
"""
from __future__ import annotations

import re
import unicodedata
from fractions import Fraction

from . import omr_musicxml as X

ONSET_TOL = Fraction(1, 24)            # half of the 1/12-quarter grid (cover/workers/w_musicxml.py GRID)
LYRIC_MIN = 8                          # initial: syllables the truth page needs before lyric recovery is scored


def _f1(tp: int, n_read: int, n_truth: int) -> dict:
    p = tp / n_read if n_read else (1.0 if n_truth == 0 else 0.0)
    r = tp / n_truth if n_truth else (1.0 if n_read == 0 else 0.0)
    f = 2 * p * r / (p + r) if p + r > 0 else 0.0
    return {"tp": tp, "read": n_read, "truth": n_truth, "precision": round(p, 4), "recall": round(r, 4),
            "f1": round(f, 4)}


def bars_of(score: X.Score, indices=None) -> list:
    """Per measure index: the notes of every part (no rests, no grace notes), as lists of Note."""
    count = score.measure_count
    wanted = list(range(count)) if indices is None else list(indices)
    pos = {m: i for i, m in enumerate(wanted)}
    out = [[] for _ in wanted]
    for n in score.all_notes(rests=False, grace=False, cue=True):
        i = pos.get(n.measure)
        if i is not None:
            out[i].append(n)
    return out


def match_notes(truth: list, read: list, tol: Fraction = ONSET_TOL) -> list:
    """One-to-one (truth note, read note) pairs with equal pitch and onsets within tol, nearest onset first."""
    by_pitch: dict = {}
    for j, n in enumerate(read):
        by_pitch.setdefault(n.pitch, []).append(j)
    used = set()
    pairs = []
    for t in sorted(truth, key=lambda n: (n.onset, n.pitch)):
        best, best_d = None, None
        for j in by_pitch.get(t.pitch, ()):
            if j in used:
                continue
            d = abs(read[j].onset - t.onset)
            if d <= tol and (best_d is None or d < best_d):
                best, best_d = j, d
        if best is not None:
            used.add(best)
            pairs.append((t, read[best]))
    return pairs


def bar_similarity(truth: list, read: list) -> float:
    if not truth and not read:
        return 1.0
    if not truth or not read:
        return 0.0
    return 2 * len(match_notes(truth, read)) / (len(truth) + len(read))


def align(sim_rows: int, sim_cols: int, sim) -> list:
    """Monotonic alignment maximizing the summed similarity sim(i, j) (weighted LCS); returns [(i, j)]."""
    n, m = sim_rows, sim_cols
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    move = [[0] * (m + 1) for _ in range(n + 1)]
    cache = {}
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            s = cache.setdefault((i - 1, j - 1), sim(i - 1, j - 1))
            diag = best[i - 1][j - 1] + s if s > 0 else -1.0
            up, left = best[i - 1][j], best[i][j - 1]
            if diag >= up and diag >= left and s > 0:
                best[i][j], move[i][j] = diag, 0
            elif up >= left:
                best[i][j], move[i][j] = up, 1
            else:
                best[i][j], move[i][j] = left, 2
    pairs = []
    i, j = n, m
    while i > 0 and j > 0:
        if move[i][j] == 0:
            pairs.append((i - 1, j - 1))
            i, j = i - 1, j - 1
        elif move[i][j] == 1:
            i -= 1
        else:
            j -= 1
    return pairs[::-1]


def _onsets(notes: list) -> list:
    return sorted({n.onset for n in notes})


def _match_onsets(a: list, b: list, tol: Fraction = ONSET_TOL) -> int:
    used = set()
    hits = 0
    for x in a:
        for k, y in enumerate(b):
            if k not in used and abs(x - y) <= tol:
                used.add(k)
                hits += 1
                break
    return hits


def events(bars: list) -> list:
    """Onset events in reading order: per bar, per distinct onset, the sorted pitches sounding there."""
    out = []
    for notes in bars:
        groups: dict = {}
        for n in notes:
            groups.setdefault(n.onset, []).append(n.pitch)
        for onset in sorted(groups):
            out.append(sorted(groups[onset]))
    return out


def _common(a: list, b: list) -> int:
    pool = list(b)
    hits = 0
    for p in a:
        if p in pool:
            pool.remove(p)
            hits += 1
    return hits


def primary_voice_lengths(score: X.Score, index: int) -> dict:
    """Per (part, staff): the filled length of the voice with the most notes in that staff, in this measure."""
    out = {}
    for p in score.parts:
        if index >= len(p.measures):
            continue
        m = p.measures[index]
        counts: dict = {}
        for n in p.notes:
            if n.measure == index and not n.grace and not n.chord:
                counts[(n.staff, n.voice)] = counts.get((n.staff, n.voice), 0) + 1
        for staff in range(1, max(1, p.staves) + 1):
            voices = [(c, v) for (s, v), c in counts.items() if s == staff]
            if not voices:
                continue
            voices.sort(key=lambda cv: (-cv[0], cv[1]))
            out[(p.id, staff)] = m.voice_lengths.get((staff, voices[0][1]), Fraction(0))
    return out


def first_clefs(score: X.Score, start_index: int = 0) -> list:
    """The clef in force per staff at measure start_index, top to bottom, as 'G2', 'F4', 'C3' (octave marks kept)."""
    out = []
    for p in score.parts:
        for staff in range(1, max(1, p.staves) + 1):
            clef = ""
            for m in p.measures[: start_index + 1]:
                for (s, sign, line, octave, _onset) in m.clefs:
                    if s == staff and sign:
                        clef = f"{sign}{line or ''}{'' if not octave else ('+' if octave > 0 else '-') + str(abs(octave))}"
            out.append(clef or "?")
    return out


def _norm_syllable(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", text.lower())


def syllables(score: X.Score, indices=None) -> list:
    wanted = None if indices is None else set(indices)
    out = []
    for p in score.parts:
        for n in sorted(p.notes, key=lambda n: (n.measure, n.onset, n.staff)):
            if wanted is not None and n.measure not in wanted:
                continue
            for ly in sorted(n.lyrics, key=lambda ly: ly.number):
                s = _norm_syllable(ly.text)
                if s:
                    out.append((n.measure, ly.number, s))
    # reading order: verse by verse within each bar range is how a singer reads; keep bar then verse then onset
    out.sort(key=lambda t: (t[1], t[0]))
    return [s for _, _, s in out]


def levenshtein(a: list, b: list) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (0 if x == y else 1))
        prev = cur
    return prev[-1]


def _marks(score: X.Score, kind: str, indices) -> list:
    pos = {m: i for i, m in enumerate(indices)}
    out = []
    for p in score.parts:
        for d in p.directions:
            if d.kind == kind and d.measure in pos:
                out.append((pos[d.measure], d.text))
    return out


def _harmonies(score: X.Score, indices) -> list:
    pos = {m: i for i, m in enumerate(indices)}
    return [(pos[h.measure], h.root, h.kind) for p in score.parts for h in p.harmonies if h.measure in pos]


def _fermatas(score: X.Score, indices) -> list:
    pos = {m: i for i, m in enumerate(indices)}
    out = [pos[n.measure] for p in score.parts for n in p.notes if n.fermata and n.measure in pos and not n.chord]
    for p in score.parts:
        for m in p.measures:
            if m.index in pos and any(b.get("fermata") for b in m.barlines):
                out.append(pos[m.index])
    return out


def _match_marks(truth: list, read: list, amap: dict) -> int:
    pool = list(read)
    hits = 0
    for (bar, value) in truth:
        target = amap.get(bar)
        if target is None:
            continue
        for k, (rb, rv) in enumerate(pool):
            if rb == target and rv == value:
                pool.pop(k)
                hits += 1
                break
    return hits


def compare(truth: X.Score, read: X.Score, *, truth_bars=None, read_bars=None) -> dict:
    """All bench measures for one page (or one score): truth_bars and read_bars are measure indices (default all)."""
    t_idx = list(range(truth.measure_count)) if truth_bars is None else list(truth_bars)
    r_idx = list(range(read.measure_count)) if read_bars is None else list(read_bars)
    tb, rb = bars_of(truth, t_idx), bars_of(read, r_idx)
    pairs = align(len(tb), len(rb), lambda i, j: bar_similarity(tb[i], rb[j]))
    amap = {i: j for i, j in pairs}
    n_truth = sum(len(b) for b in tb)
    n_read = sum(len(b) for b in rb)
    tp = 0
    on_tp = on_truth = on_read = 0
    dur_ok = 0
    for i, j in pairs:
        m = match_notes(tb[i], rb[j])
        tp += len(m)
        dur_ok += sum(1 for t, r in m if abs(t.duration - r.duration) <= ONSET_TOL)
        on_tp += _match_onsets(_onsets(tb[i]), _onsets(rb[j]))
    on_truth = sum(len(_onsets(b)) for b in tb)
    on_read = sum(len(_onsets(b)) for b in rb)
    te, re_ = events(tb), events(rb)
    seq_pairs = align(len(te), len(re_), lambda i, j: _common(te[i], re_[j]) / max(len(te[i]), len(re_[j]), 1))
    seq_tp = sum(_common(te[i], re_[j]) for i, j in seq_pairs)
    # rhythm: primary voice per staff fills the bar the truth expects
    t_part = truth.parts[0]
    inv = {j: i for i, j in pairs}
    ok_bars = 0
    checked = 0
    for jj, j in enumerate(r_idx):
        i = inv.get(jj)
        if i is not None and t_idx[i] < len(t_part.measures):
            expected = t_part.measures[t_idx[i]].length
        else:
            first = t_part.measures[t_idx[0]] if t_idx and t_idx[0] < len(t_part.measures) else None
            expected = first.nominal if first is not None and first.nominal else None
        lengths = primary_voice_lengths(read, j)
        if not lengths or expected is None:
            continue
        checked += 1
        if all(abs(v - expected) <= ONSET_TOL for v in lengths.values()):
            ok_bars += 1
    t0 = t_part.measures[t_idx[0]] if t_idx and t_idx[0] < len(t_part.measures) else None
    r0 = read.parts[0].measures[r_idx[0]] if r_idx and read.parts and r_idx[0] < len(read.parts[0].measures) else None
    t_key = t0.key[0] if t0 is not None and t0.key else None
    r_key = r0.key[0] if r0 is not None and r0.key else None
    t_time = tuple(t0.time) if t0 is not None and t0.time else None
    r_time = tuple(r0.time) if r0 is not None and r0.time else None
    t_clefs = first_clefs(truth, t_idx[0] if t_idx else 0)
    r_clefs = first_clefs(read, r_idx[0] if r_idx else 0)
    clef_hits = sum(1 for a, b in zip(t_clefs, r_clefs) if a == b)
    t_syl, r_syl = syllables(truth, t_idx), syllables(read, r_idx)
    lyric = None
    if len(t_syl) >= LYRIC_MIN:          # a page with a credit line set as one lyric is not a sung page
        ser = levenshtein(t_syl, r_syl) / len(t_syl)
        lyric = {"truth_syllables": len(t_syl), "read_syllables": len(r_syl), "ser": round(ser, 4),
                 "recovery": round(max(0.0, 1.0 - ser), 4)}
    t_h, r_h = _harmonies(truth, t_idx), _harmonies(read, r_idx)
    chords = None
    if t_h:
        hits = _match_marks([(b, (root, kind)) for b, root, kind in t_h], [(b, (root, kind)) for b, root, kind in r_h],
                            amap)
        chords = _f1(hits, len(r_h), len(t_h))
    t_dyn, r_dyn = _marks(truth, "dynamics", t_idx), _marks(read, "dynamics", r_idx)
    dynamics = _f1(_match_marks(t_dyn, r_dyn, amap), len(r_dyn), len(t_dyn)) if t_dyn else None
    t_fer, r_fer = _fermatas(truth, t_idx), _fermatas(read, r_idx)
    fermatas = None
    if t_fer:
        hits = _match_marks([(b, 1) for b in t_fer], [(b, 1) for b in r_fer], amap)
        fermatas = _f1(hits, len(r_fer), len(t_fer))
    return {
        "bars": {"truth": len(t_idx), "read": len(r_idx), "aligned": len(pairs), "exact": len(t_idx) == len(r_idx),
                 "abs_diff": abs(len(t_idx) - len(r_idx))},
        "note": _f1(tp, n_read, n_truth),
        "onset": _f1(on_tp, on_read, on_truth),
        "pitch_sequence": _f1(seq_tp, n_read, n_truth),
        "duration_accuracy": round(dur_ok / tp, 4) if tp else None,
        "rhythm": {"bars_checked": checked, "bars_ok": ok_bars,
                   "accuracy": round(ok_bars / checked, 4) if checked else None},
        "key": {"truth": t_key, "read": r_key, "ok": t_key == r_key},
        "meter": {"truth": list(t_time) if t_time else None, "read": list(r_time) if r_time else None,
                  "ok": t_time == r_time},
        "clefs": {"truth": t_clefs, "read": r_clefs,
                  "accuracy": round(clef_hits / max(len(t_clefs), len(r_clefs)), 4) if (t_clefs or r_clefs) else None},
        "staves": {"truth": len(t_clefs), "read": len(r_clefs), "ok": len(t_clefs) == len(r_clefs)},
        "lyrics": lyric,
        "chord_symbols": chords,
        "dynamics": dynamics,
        "fermatas": fermatas,
    }


def transpose(score: X.Score, semitones: int) -> X.Score:
    """A copy of the score with every written pitch moved by semitones and every key signature with it (a truth
    transcribed from another key's edition of the same arrangement)."""
    import copy

    out = copy.deepcopy(score)
    shift = ((semitones * 7) % 12 + 6) % 12 - 6          # semitones to circle-of-fifths steps, in -6..5
    for part in out.parts:
        for n in part.notes:
            if n.pitch is not None:
                n.pitch += semitones
        for m in part.measures:
            if m.key:
                f = m.key[0] + shift
                f = f - 12 if f > 7 else (f + 12 if f < -7 else f)
                m.key = (f, m.key[1])
    return out


def self_check(read: X.Score, *, nominal: Fraction | None = None) -> dict:
    """Measures that need no truth (a scan without a transcription): bars, notes, the share of bars whose primary
    voices agree with each other and with the meter, key and meter read, staves, lyrics read."""
    count = read.measure_count
    first = read.parts[0].measures[0] if read.parts and read.parts[0].measures else None
    meter = nominal or (first.nominal if first is not None else None)
    consistent = ok = checked = 0
    for j in range(count):
        lengths = primary_voice_lengths(read, j)
        if not lengths:
            continue
        checked += 1
        values = list(lengths.values())
        if all(abs(v - values[0]) <= ONSET_TOL for v in values):
            consistent += 1
            if meter is not None and abs(values[0] - meter) <= ONSET_TOL:
                ok += 1
    notes = read.all_notes()
    return {"bars": count, "notes": len(notes), "bars_checked": checked,
            "staff_agreement": round(consistent / checked, 4) if checked else None,
            "meter_fill": round(ok / checked, 4) if checked and meter is not None else None,
            "key": first.key[0] if first is not None and first.key else None,
            "meter": list(first.time) if first is not None and first.time else None,
            "staves": len(first_clefs(read)), "syllables": len(syllables(read))}
