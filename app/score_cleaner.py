"""Deterministic Music-Theory Score & Rhythm Cleaner for eleMusic Free MIDI Studio.

100% algorithmic symbolic music-theory & Lerdahl-Jackendoff metric alignment solver
with Viterbi straight/triplet rhythm disambiguation (zero AI, zero external API calls):
  1. Removes accidental leading rests from live Record delay while preserving genuine anacruses/pickups.
  2. Multi-track coherent phase shifting across Lead, Chords, Bass, Counter, and Percussion.
  3. Unifies simultaneous two-hand / rolled chords (<= 0.11q finger stagger).
  4. Heals finger-lift micro-rests and trims monophonic micro-overlaps for clean VexFlow engraving.
  5. Per-beat Viterbi straight (1/8, 1/16) vs. eighth-note triplet (TPQ=24: 8 ticks) disambiguation.
  6. Optional free-time BPM scale alignment and key-brush glitch pruning.
"""
from __future__ import annotations

import math
from typing import Any

TPQ = 24  # Matches EleSheetLive (sheetmusic.js): 24 ticks per quarter (16th=6, 8T=8, 8th=12, quarter=24)
NOTE_NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")

KS_MAJOR = (6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88)
KS_MINOR = (6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17)
KEY_TONIC_BY_NAME: dict[str, tuple[int, bool]] = {
    "C": (0, False), "C#": (1, False), "Db": (1, False), "D": (2, False),
    "Eb": (3, False), "E": (4, False), "F": (5, False), "F#": (6, False),
    "Gb": (6, False), "G": (7, False), "Ab": (8, False), "A": (9, False),
    "Bb": (10, False), "B": (11, False),
    "Cm": (0, True), "C#m": (1, True), "Dm": (2, True), "Ebm": (3, True),
    "Em": (4, True), "Fm": (5, True), "F#m": (6, True), "Gm": (7, True),
    "G#m": (8, True), "Am": (9, True), "Bbm": (10, True), "Bm": (11, True),
}

VALID_MODES = frozenset({
    "auto",
    "remove_start_rest",
    "keep_pickup",
    "rhythm_clean",
    "tempo_align",
})

CANONICAL_ATOM_TICKS = frozenset({
    6,    # 1/16 (0.25q)
    8,    # 1/8 triplet (0.3333q)
    12,   # 1/8 (0.5q)
    16,   # quarter triplet / 2x 8T (0.6667q)
    18,   # dotted 1/8 (0.75q)
    24,   # 1/4 (1.0q)
    36,   # dotted 1/4 (1.5q)
    48,   # 1/2 (2.0q)
    72,   # dotted 1/2 (3.0q)
    96,   # whole (4.0q)
    144,  # dotted whole (6.0q)
})

CLEAN_STRONG_TICKS = frozenset({12, 24, 36, 48, 72, 96, 144})


def midi_to_name(midi_val: int) -> str:
    m = max(0, min(127, int(round(midi_val))))
    return f"{NOTE_NAMES[m % 12]}{(m // 12) - 1}"


def parse_meter(meter_str: str | None) -> dict[str, Any]:
    clean = str(meter_str or "4/4").strip().split("-")[0]
    parts = clean.split("/")
    try:
        num = max(1, min(16, int(parts[0])))
        den = max(1, min(16, int(parts[1]))) if len(parts) > 1 else 4
    except ValueError:
        num, den = 4, 4
    if den not in (2, 4, 8, 16):
        den = 4
    q_per_bar = num * (4.0 / den)
    compound = (den == 8 and num % 3 == 0 and num >= 6)
    beat_q = 1.5 if compound else (4.0 / den)
    return {
        "meter": f"{num}/{den}",
        "num": num,
        "den": den,
        "q_per_bar": q_per_bar,
        "bar_ticks": int(round(q_per_bar * TPQ)),
        "compound": compound,
        "beat_q": beat_q,
        "beat_ticks": int(round(beat_q * TPQ)),
    }


def _num_float(val: Any, default: float = 0.0) -> float:
    if val is None or isinstance(val, bool):
        return default
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


def _num_int(val: Any, default: int = 0) -> int:
    return int(round(_num_float(val, float(default))))


def infer_key(pitched_notes: list[dict[str, Any]], explicit_key: str | None = None) -> dict[str, Any]:
    clean_k = str(explicit_key or "").strip()
    if clean_k.lower() == "pent":
        return {
            "key": "pent",
            "tonic_pc": 0,
            "minor": False,
            "triad_pcs": frozenset({0, 2, 4, 7, 9}),
            "dominant_pc": 7,
        }
    if clean_k and clean_k.lower() not in ("auto", ""):
        base = clean_k.split()[0]
        if base in KEY_TONIC_BY_NAME:
            t_pc, is_min = KEY_TONIC_BY_NAME[base]
            third_pc = (t_pc + (3 if is_min else 4)) % 12
            fifth_pc = (t_pc + 7) % 12
            return {
                "key": base,
                "tonic_pc": t_pc,
                "minor": is_min,
                "triad_pcs": frozenset({t_pc, third_pc, fifth_pc}),
                "dominant_pc": fifth_pc,
            }

    if not pitched_notes:
        return {
            "key": "C",
            "tonic_pc": 0,
            "minor": False,
            "triad_pcs": frozenset({0, 4, 7}),
            "dominant_pc": 7,
        }

    hist = [0.0] * 12
    for n in pitched_notes:
        pc = int(round(n["midi"])) % 12
        w = max(0.125, float(n["dur_q"])) * (0.6 + 0.4 * (float(n.get("velocity", 96)) / 127.0))
        if n.get("role") == "bass":
            w *= 1.45
        hist[pc] += w

    best_name = "C"
    best_pc = 0
    best_min = False
    best_score = -1e9
    for r in range(12):
        maj_s = sum(hist[(r + i) % 12] * KS_MAJOR[i] for i in range(12))
        if maj_s > best_score:
            best_score = maj_s
            best_name = NOTE_NAMES[r]
            best_pc = r
            best_min = False
        min_s = sum(hist[(r + i) % 12] * KS_MINOR[i] for i in range(12))
        if min_s > best_score + 0.12:
            best_score = min_s
            best_name = f"{NOTE_NAMES[r]}m"
            best_pc = r
            best_min = True

    third_pc = (best_pc + (3 if best_min else 4)) % 12
    fifth_pc = (best_pc + 7) % 12
    return {
        "key": best_name,
        "tonic_pc": best_pc,
        "minor": best_min,
        "triad_pcs": frozenset({best_pc, third_pc, fifth_pc}),
        "dominant_pc": fifth_pc,
    }


def _metric_weight_in_bar(pos_q: float, m_info: dict[str, Any]) -> float:
    """Lerdahl-Jackendoff metric salience at bar offset pos_q in [0, q_per_bar)."""
    qpb = m_info["q_per_bar"]
    pos = pos_q % qpb
    dist_down = min(pos, abs(qpb - pos))
    if dist_down <= 0.09:
        return 1.0 - (dist_down / 0.09) * 0.20

    if m_info["compound"]:
        beat_idx_f = pos / 1.5
        nearest_beat = round(beat_idx_f) * 1.5
        if abs(pos - nearest_beat) <= 0.09:
            return 0.62
        sub_f = pos / 0.5
        if abs(pos - round(sub_f) * 0.5) <= 0.08:
            return 0.16
        return -0.45

    if m_info["meter"] == "4/4" and abs(pos - 2.0) <= 0.09:
        return 0.58 - (abs(pos - 2.0) / 0.09) * 0.12

    beat_q = m_info["beat_q"]
    nearest_b = round(pos / beat_q) * beat_q
    if abs(pos - nearest_b) <= 0.09:
        return 0.30

    half_b = round(pos / (beat_q * 0.5)) * (beat_q * 0.5)
    if abs(pos - half_b) <= 0.075:
        return 0.04

    quarter_b = round(pos / (beat_q * 0.25)) * (beat_q * 0.25)
    if abs(pos - quarter_b) <= 0.06:
        return -0.18

    triplet_b = round(pos / (beat_q / 3.0)) * (beat_q / 3.0)
    if abs(pos - triplet_b) <= 0.055:
        return -0.12

    return -0.60


def _build_onset_clusters(flat_notes: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], set[int]]:
    """Cluster simultaneous chord/two-hand attacks and detect ultra-short semitone bounce glitches."""
    pitched = [n for n in flat_notes if n["role"] != "perc"]
    if not pitched:
        return [], set()

    glitches: set[int] = set()
    by_onset = sorted(pitched, key=lambda x: (x["onset_q"], -x["dur_q"], x["midi"]))
    for i, cand in enumerate(by_onset):
        if cand["dur_q"] >= 0.085:
            continue
        for j in range(max(0, i - 3), min(len(by_onset), i + 4)):
            if i == j:
                continue
            other = by_onset[j]
            if other["track_id"] != cand["track_id"]:
                continue
            if abs(other["onset_q"] - cand["onset_q"]) <= 0.065 and other["dur_q"] >= max(0.22, cand["dur_q"] * 3.0):
                if 1 <= abs(other["midi"] - cand["midi"]) <= 2 and cand["velocity"] <= other["velocity"] * 0.82:
                    glitches.add(cand["global_idx"])
                    break

    clean_notes = [n for n in by_onset if n["global_idx"] not in glitches]
    if not clean_notes:
        clean_notes = by_onset
        glitches = set()

    clusters: list[dict[str, Any]] = []
    idx = 0
    while idx < len(clean_notes):
        seed = clean_notes[idx]
        group = [seed]
        j = idx + 1
        while j < len(clean_notes):
            nxt = clean_notes[j]
            gap = nxt["onset_q"] - seed["onset_q"]
            if gap > 0.105:
                break
            # Do not merge a fast stepwise melodic ornament where seed already released before nxt!
            seed_end = seed["onset_q"] + seed["dur_q"]
            is_melodic_step = (
                nxt["track_id"] == seed["track_id"]
                and seed["role"] in ("melody", "vocal")
                and gap >= 0.045
                and seed_end <= nxt["onset_q"] + 0.02
                and 1 <= abs(nxt["midi"] - seed["midi"]) <= 4
            )
            if is_melodic_step:
                break
            group.append(nxt)
            j += 1

        vel_sum = sum(max(1, g["velocity"]) for g in group)
        weighted_onset = sum(g["onset_q"] * max(1, g["velocity"]) for g in group) / float(vel_sum)
        max_dur = max(g["dur_q"] for g in group)
        has_bass = any(g["role"] == "bass" or g["midi"] < 52 for g in group)
        has_chord = len({g["midi"] % 12 for g in group}) >= 3 or any(g["role"] == "chords" for g in group)
        top_note = max(group, key=lambda g: g["midi"])
        low_note = min(group, key=lambda g: g["midi"])
        clusters.append({
            "onset_q": weighted_onset,
            "min_onset_q": min(g["onset_q"] for g in group),
            "spread_q": max(g["onset_q"] for g in group) - min(g["onset_q"] for g in group),
            "max_dur_q": max_dur,
            "mean_vel": vel_sum / float(len(group)),
            "count": len(group),
            "has_bass": has_bass,
            "has_chord": has_chord,
            "top_midi": top_note["midi"],
            "low_midi": low_note["midi"],
            "member_indices": [g["global_idx"] for g in group],
        })
        idx = j

    return clusters, glitches


def _estimate_tempo_scales(clusters: list[dict[str, Any]], mode: str) -> list[float]:
    if len(clusters) < 4:
        return [1.0]
    iois = [
        clusters[i + 1]["onset_q"] - clusters[i]["onset_q"]
        for i in range(len(clusters) - 1)
        if 0.16 <= (clusters[i + 1]["onset_q"] - clusters[i]["onset_q"]) <= 4.2
    ]
    if len(iois) < 3:
        return [1.0]

    canonical = (0.25, 1.0 / 3.0, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0)

    def ioi_err(scale: float) -> float:
        total = 0.0
        for d in iois:
            sd = d * scale
            best = min(abs(sd - c) for c in canonical)
            total += best
        return total / float(len(iois))

    base_err = ioi_err(1.0)
    if mode not in ("tempo_align", "auto") or (mode == "auto" and base_err <= 0.082):
        return [1.0]

    best_scale = 1.0
    best_err = base_err
    for step_i in range(62, 162, 2):
        sc = step_i / 100.0
        if 0.95 <= sc <= 1.05:
            continue
        e = ioi_err(sc)
        if e < best_err:
            best_err = e
            best_scale = sc

    threshold = 0.78 if mode == "tempo_align" else 0.54
    if best_scale != 1.0 and best_err < base_err * threshold:
        return [1.0, round(best_scale, 3)]
    return [1.0]


def _score_hypothesis(
    clusters: list[dict[str, Any]],
    *,
    shift_q: float,
    tempo_scale: float,
    m_info: dict[str, Any],
    key_info: dict[str, Any],
    mode: str,
) -> dict[str, Any]:
    qpb = m_info["q_per_bar"]
    if not clusters:
        return {
            "global_shift_q": 0.0,
            "tempo_scale": 1.0,
            "leading_rest_q": 0.0,
            "anacrusis_beats": 0.0,
            "score": 0.0,
            "barline_ties": 0,
            "bar1_preview": [],
        }

    med_dur = sorted(c["max_dur_q"] for c in clusters)[len(clusters) // 2]
    med_dur = max(0.25, med_dur)

    weighted_sum = 0.0
    weight_norm = 0.0
    barline_ties = 0

    shifted_first = clusters[0]["onset_q"] * tempo_scale + shift_q
    if shifted_first < -0.04:
        return {
            "global_shift_q": round(shift_q, 4),
            "tempo_scale": round(tempo_scale, 4),
            "leading_rest_q": 0.0,
            "anacrusis_beats": 0.0,
            "score": -999.0,
            "barline_ties": 99,
            "bar1_preview": [],
        }

    for idx_c, cl in enumerate(clusters):
        t_on = max(0.0, cl["onset_q"] * tempo_scale + shift_q)
        dur = max(0.125, cl["max_dur_q"] * tempo_scale)
        m_w = _metric_weight_in_bar(t_on, m_info)

        agogic = min(2.4, max(0.55, dur / med_dur))
        harm_bonus = 1.0 + (0.70 if cl["has_bass"] else 0.0) + (0.55 if cl["has_chord"] else 0.0)
        top_pc = cl["top_midi"] % 12
        low_pc = cl["low_midi"] % 12
        tonal_bonus = 1.0
        if top_pc == key_info["tonic_pc"] or low_pc == key_info["tonic_pc"]:
            tonal_bonus += 0.28
        elif top_pc in key_info["triad_pcs"]:
            tonal_bonus += 0.12

        note_weight = agogic * harm_bonus * tonal_bonus
        if idx_c < 8:
            note_weight *= 1.25  # Early bar establishment matters strongly

        weighted_sum += m_w * note_weight
        weight_norm += note_weight

        # Penalize short/medium notes straddling barlines (symptom of wrong bar phase)
        bar_idx = int(math.floor((t_on + 0.04) / qpb))
        bar_end = (bar_idx + 1) * qpb
        if dur <= qpb * 0.65 and (t_on + 0.09) < bar_end < (t_on + dur - 0.09):
            barline_ties += 1

    norm_metric = weighted_sum / max(1e-6, weight_norm)
    tie_ratio = barline_ties / float(max(1, len(clusters)))
    lead_rest = max(0.0, round(shifted_first * 4.0) / 4.0)

    # Leading rest / pickup prior
    rest_prior = 0.0
    anacrusis_beats = 0.0
    if abs(shifted_first) <= 0.06:
        rest_prior += 0.24  # Clean Bar 1 Beat 1 start (no weird starting rest!)
        if mode == "remove_start_rest":
            rest_prior += 0.90
    else:
        # Check if shifted_first sits cleanly at end of Bar 1 as a classic pickup (anacrusis) into Bar 2 Beat 1
        rem_in_bar1 = qpb - shifted_first
        clean_pickup_sizes = (0.5, 1.0, 1.5, 2.0) if not m_info["compound"] else (0.5, 1.0, 1.5)
        is_clean_pickup = (
            0.45 <= rem_in_bar1 <= min(2.05, qpb * 0.55)
            and any(abs(rem_in_bar1 - p) <= 0.07 for p in clean_pickup_sizes)
        )
        # Verify an actual note attacks near Bar 2 Beat 1 (qpb)!
        has_bar2_downbeat = any(
            abs((c["onset_q"] * tempo_scale + shift_q) - qpb) <= 0.14
            and (c["max_dur_q"] >= clusters[0]["max_dur_q"] * 1.15 or c["has_chord"] or c["has_bass"])
            for c in clusters[1:8]
        )
        if is_clean_pickup and has_bar2_downbeat:
            anacrusis_beats = round(rem_in_bar1 * 2.0) / 2.0
            first_is_short_upbeat = clusters[0]["max_dur_q"] < med_dur * 0.82
            rest_prior += 0.19 if first_is_short_upbeat else 0.12
            if mode == "keep_pickup":
                rest_prior += 0.75
        elif abs(shifted_first % qpb) <= 0.07 and shifted_first >= qpb - 0.07:
            # Multi-track stem entering cleanly on Bar 2+ Beat 1
            rest_prior += 0.04
        else:
            # Awkward non-downbeat leading rest (e.g. 0.25q, 0.75q, 1.25q, 1.75q, 2.5q without Bar 2 anchor)
            rest_prior -= 0.34
            if abs(shifted_first * 2.0 - round(shifted_first * 2.0)) > 0.12:
                rest_prior -= 0.22  # 16th-rest leading offset is almost always human reaction delay

    if abs(tempo_scale - 1.0) > 0.01 and mode != "tempo_align":
        rest_prior -= 0.12

    total_score = norm_metric - (tie_ratio * 0.55) + rest_prior

    preview = []
    for cl in clusters[:8]:
        t_on_snap = round(max(0.0, cl["onset_q"] * tempo_scale + shift_q) * 4.0) / 4.0
        b_num = int(math.floor((t_on_snap + 1e-6) / qpb)) + 1
        beat_in_bar = round((t_on_snap - (b_num - 1) * qpb) + 1.0, 2)
        preview.append(
            f"Bar {b_num} Beat {beat_in_bar}: {midi_to_name(cl['top_midi'])} ({round(cl['max_dur_q'] * tempo_scale, 2)}q)"
        )

    return {
        "global_shift_q": round(shift_q, 4),
        "tempo_scale": round(tempo_scale, 4),
        "leading_rest_q": round(max(0.0, shifted_first), 3),
        "anacrusis_beats": anacrusis_beats,
        "score": round(total_score, 4),
        "metric_fit": round(norm_metric, 4),
        "barline_ties": barline_ties,
        "bar1_preview": preview,
    }


def generate_alignment_hypotheses(
    clusters: list[dict[str, Any]],
    *,
    m_info: dict[str, Any],
    key_info: dict[str, Any],
    mode: str,
) -> list[dict[str, Any]]:
    if not clusters:
        return []
    qpb = m_info["q_per_bar"]
    first_on = clusters[0]["onset_q"]

    if mode == "rhythm_clean":
        h = _score_hypothesis(clusters, shift_q=0.0, tempo_scale=1.0, m_info=m_info, key_info=key_info, mode=mode)
        h["id"] = "H0"
        h["label"] = "Keep current bar placement; clean rests, durations & chord alignment only"
        return [h]

    scales = _estimate_tempo_scales(clusters, mode)
    candidates: list[tuple[str, float, float]] = []

    for sc in scales:
        sc_first = first_on * sc
        # 1. Direct snap of first attack onto Bar 1 Beat 1 (removes any starting rest completely)
        candidates.append(("Start squarely on Bar 1 Beat 1 (remove leading rest)", -sc_first, sc))

        # 2. Keep near-zero / current grid if first attack is already near a clean beat or Bar 2+
        nearest_bar = round(sc_first / qpb) * qpb
        if nearest_bar >= qpb and abs(sc_first - nearest_bar) <= 0.85:
            candidates.append((f"Snap entry to Bar {int(round(nearest_bar / qpb)) + 1} Beat 1", nearest_bar - sc_first, sc))

        if sc == 1.0:
            candidates.append(("Keep original bar offset (no global shift)", 0.0, 1.0))

        # 3. Candidate pickup (anacrusis) alignments: test if cluster k in 1..4 is the true Bar 2 Beat 1 downbeat!
        if mode != "remove_start_rest":
            for k_idx in range(1, min(5, len(clusters))):
                cand_down_on = clusters[k_idx]["onset_q"] * sc
                span_before = cand_down_on - sc_first
                if 0.35 <= span_before <= min(2.25, qpb * 0.6):
                    shift_for_bar2 = qpb - cand_down_on
                    if sc_first + shift_for_bar2 >= -0.02:
                        pickup_len = round(qpb - (sc_first + shift_for_bar2), 2)
                        candidates.append(
                            (f"Preserve {pickup_len}q pickup (anacrusis) into Bar 2 Beat 1 downbeat", shift_for_bar2, sc)
                        )

    deduped: list[dict[str, Any]] = []
    seen_keys: set[tuple[int, int]] = set()
    for label, sh, sc in candidates:
        key_pair = (int(round(sh * 48)), int(round(sc * 100)))
        if key_pair in seen_keys:
            continue
        seen_keys.add(key_pair)
        scored = _score_hypothesis(clusters, shift_q=sh, tempo_scale=sc, m_info=m_info, key_info=key_info, mode=mode)
        if scored["score"] <= -500:
            continue
        scored["label"] = label
        deduped.append(scored)

    if mode == "remove_start_rest":
        deduped.sort(key=lambda h: (0 if h["leading_rest_q"] <= 0.05 else 1, -h["score"]))
    elif mode == "keep_pickup":
        deduped.sort(key=lambda h: (0 if h["anacrusis_beats"] > 0 else 1, -h["score"]))
    else:
        deduped.sort(key=lambda h: -h["score"])

    top = deduped[:5]
    for i, item in enumerate(top):
        item["id"] = f"H{i}"
    return top


def _quantize_beat_onsets_ticks(
    raw_ticks_list: list[float],
    *,
    bar_ticks: int,
    beat_ticks: int,
    compound: bool,
    allow_triplets: bool,
    smallest_grid: str,
) -> list[int]:
    """Quantize a list of raw tick positions (TPQ=24) using per-beat straight vs triplet Viterbi scoring."""
    if not raw_ticks_list:
        return []

    if compound:
        # Compound 6/8, 9/8, 12/8: beat_ticks = 36 (dotted quarter = three 12-tick eighths or six 6-tick 16ths)
        step = 6 if smallest_grid == "16" else 12
        return [max(0, int(round(t / float(step))) * step) for t in raw_ticks_list]

    min_step = 12 if smallest_grid == "8" else 6
    binary_offsets = [o for o in range(0, beat_ticks + 1, min_step)]
    triplet_offsets = [0, 8, 16, 24] if beat_ticks == 24 else binary_offsets

    # Group indices by beat bucket
    by_beat: dict[int, list[tuple[int, float]]] = {}
    for idx, rt in enumerate(raw_ticks_list):
        b_idx = max(0, int(math.floor((rt + 2.5) / float(beat_ticks))))
        by_beat.setdefault(b_idx, []).append((idx, rt))

    out = [0] * len(raw_ticks_list)
    for b_idx, items in by_beat.items():
        beat_origin = b_idx * beat_ticks
        # Evaluate binary grid error + complexity penalty
        bin_snapped: list[int] = []
        bin_cost = 0.0
        for _, rt in items:
            rel = rt - beat_origin
            best_o = min(binary_offsets, key=lambda o: abs(rel - o) + (0.35 if o in (6, 18) else 0.0))
            bin_snapped.append(beat_origin + best_o)
            bin_cost += abs(rel - best_o) + (0.45 if best_o in (6, 18) else (0.10 if best_o == 12 else 0.0))

        use_triplet = False
        trip_snapped: list[int] = []
        if allow_triplets and beat_ticks == 24 and len(items) >= 2:
            trip_cost = 0.0
            non_zero_trip = 0
            for _, rt in items:
                rel = rt - beat_origin
                best_o = min(triplet_offsets, key=lambda o: abs(rel - o))
                if best_o in (8, 16):
                    non_zero_trip += 1
                trip_snapped.append(beat_origin + best_o)
                trip_cost += abs(rel - best_o)
            # Choose triplet subdivision only when >=2 attacks genuinely fit 1/3-beat spacing much better than 1/16
            distinct_trip = len(set(trip_snapped))
            if non_zero_trip >= 1 and distinct_trip >= 2 and trip_cost + 1.15 < bin_cost * 0.58:
                use_triplet = True

        chosen = trip_snapped if use_triplet else bin_snapped
        for (orig_idx, _), snap_t in zip(items, chosen):
            out[orig_idx] = max(0, snap_t)

    return out


def _snap_duration_ticks(
    raw_dur_ticks: float,
    *,
    start_tick: int,
    on_triplet_grid: bool,
    bar_ticks: int,
    beat_ticks: int,
) -> int:
    if on_triplet_grid:
        trip_durs = (8, 16, 24, 48)
        return min(trip_durs, key=lambda d: abs(raw_dur_ticks - d))

    candidates = [6, 12, 18, 24, 36, 48, 72, 96]
    if bar_ticks not in candidates and bar_ticks <= 144:
        candidates.append(bar_ticks)

    in_bar = start_tick % bar_ticks
    on_beat = (in_bar % beat_ticks) == 0
    on_eighth = (in_bar % 12) == 0

    def dur_cost(d: int) -> float:
        err = abs(raw_dur_ticks - d)
        # Mild preference against dotted-8th (18) or 16th (6) when note started on a primary beat and is close to quarter/8th
        simplicity = 0.0
        if on_beat and d == 18 and raw_dur_ticks >= 18.2:
            simplicity += 2.2
        elif on_beat and d == 6 and raw_dur_ticks >= 8.5:
            simplicity += 1.4
        elif not on_eighth and d in (36, 48, 72, 96):
            simplicity += 2.0
        return err + simplicity

    return max(6, min(candidates, key=dur_cost))


def apply_engraving_polish(
    tracks_in: list[dict[str, Any]],
    *,
    m_info: dict[str, Any],
    decision: dict[str, Any],
    glitches: set[int],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Apply verified shift, tempo scale, chord alignment, Viterbi rhythm, and micro-rest healing."""
    shift_q = float(decision.get("global_shift_q") or 0.0)
    tempo_scale = float(decision.get("tempo_scale") or 1.0)
    tempo_scale = max(0.5, min(2.0, tempo_scale))
    allow_triplets = str(decision.get("subdivision_policy") or "triplet_aware") == "triplet_aware"
    smallest_grid = "8" if str(decision.get("smallest_grid") or "16") == "8" else "16"
    heal_micro_rests = decision.get("heal_micro_rests") is not False
    max_heal_q = max(0.0, min(0.5, float(decision.get("max_micro_rest_heal_q") or 0.34)))
    max_heal_ticks = int(round(max_heal_q * TPQ))
    preserve_staccato = str(decision.get("articulation_mode") or "legato_clean") == "preserve_staccato"
    align_chords = decision.get("align_chords") is not False
    prune_set = set(glitches)

    overrides_by_idx: dict[int, dict[str, float]] = {}
    for ov in decision.get("note_overrides") or []:
        if isinstance(ov, dict) and type(ov.get("idx")) is int and not ({"midi", "pitch"} & ov.keys()):
            overrides_by_idx[int(ov["idx"])] = ov

    bar_ticks = m_info["bar_ticks"]
    beat_ticks = m_info["beat_ticks"]
    compound = m_info["compound"]

    # Flatten with global index matching analyzer
    flat: list[dict[str, Any]] = []
    g_counter = 0
    for t_pos, tr in enumerate(tracks_in):
        role = str(tr.get("role") or ("perc" if tr.get("id") == "perc" else "melody"))
        for n_pos, n in enumerate(tr.get("notes") or []):
            if not isinstance(n, dict):
                continue
            flat.append({
                "global_idx": g_counter,
                "track_pos": t_pos,
                "track_id": str(tr.get("id") or f"track_{t_pos}"),
                "role": role,
                "note_pos": n_pos,
                "orig": n,
                "midi": max(0, min(127, _num_int(n.get("midi"), 60))),
                "raw_on": max(0.0, _num_float(n.get("rawOnsetQ", n.get("onset_q")), 0.0)),
                "raw_dur": max(0.05, _num_float(n.get("rawDurQ", n.get("dur_q")), 0.25)),
                "cur_on": max(0.0, _num_float(n.get("onset_q"), 0.0)),
                "cur_dur": max(0.05, _num_float(n.get("dur_q"), 0.25)),
                "velocity": max(1, min(127, _num_int(n.get("velocity"), 96))),
            })
            g_counter += 1

    kept = [item for item in flat if item["global_idx"] not in prune_set]
    glitches_pruned = len(flat) - len(kept)

    # 1. Apply coherent global shift + tempo scale
    for item in kept:
        shifted_on = item["raw_on"] * tempo_scale + shift_q
        item["shifted_on_q"] = max(0.0, shifted_on)
        item["shifted_dur_q"] = max(0.08, item["raw_dur"] * tempo_scale)

    # If pruning a pre-roll glitch left a residual offset when mode intended Bar 1 Beat 1 start, close it cleanly
    pitched_kept = [it for it in kept if it["role"] != "perc"]
    if pitched_kept and abs(decision.get("target_start_q", -1.0)) <= 0.01:
        min_after = min(it["shifted_on_q"] for it in pitched_kept)
        if 0.0 < min_after <= 0.5:
            for it in kept:
                it["shifted_on_q"] = max(0.0, it["shifted_on_q"] - min_after)

    # 2. Simultaneous chord onset unification within harmonic/two-hand attacks
    chords_aligned = 0
    if align_chords and pitched_kept:
        by_time = sorted(pitched_kept, key=lambda x: (x["shifted_on_q"], x["midi"]))
        i = 0
        while i < len(by_time):
            j = i + 1
            while j < len(by_time) and (by_time[j]["shifted_on_q"] - by_time[i]["shifted_on_q"]) <= 0.105:
                # Skip stepwise monophonic melody succession
                if (
                    by_time[j]["track_pos"] == by_time[i]["track_pos"]
                    and by_time[i]["role"] in ("melody", "vocal")
                    and (by_time[j]["shifted_on_q"] - by_time[i]["shifted_on_q"]) >= 0.05
                    and (by_time[i]["shifted_on_q"] + by_time[i]["shifted_dur_q"]) <= by_time[j]["shifted_on_q"] + 0.02
                ):
                    break
                j += 1
            group = by_time[i:j]
            if len(group) >= 2:
                spread = max(g["shifted_on_q"] for g in group) - min(g["shifted_on_q"] for g in group)
                if spread > 0.012:
                    v_tot = sum(max(1, g["velocity"]) for g in group)
                    shared_on = sum(g["shifted_on_q"] * max(1, g["velocity"]) for g in group) / float(v_tot)
                    for g in group:
                        g["shifted_on_q"] = shared_on
                    chords_aligned += 1
                # Unify same-track block chord durations that release nearly together
                by_tr: dict[int, list[dict[str, Any]]] = {}
                for g in group:
                    by_tr.setdefault(g["track_pos"], []).append(g)
                for tr_grp in by_tr.values():
                    if len(tr_grp) >= 2:
                        d_max = max(x["shifted_dur_q"] for x in tr_grp)
                        d_min = min(x["shifted_dur_q"] for x in tr_grp)
                        if d_max - d_min <= 0.30:
                            avg_d = sum(x["shifted_dur_q"] for x in tr_grp) / float(len(tr_grp))
                            for x in tr_grp:
                                x["shifted_dur_q"] = avg_d
            i = j

    # 3. Quantize onsets & durations per track onto exact TPQ=24 engraving ticks
    tracks_out: list[dict[str, Any]] = []
    micro_rests_healed = 0
    overlaps_trimmed = 0
    triplets_preserved = 0
    notes_adjusted = 0

    by_track_pos: dict[int, list[dict[str, Any]]] = {idx: [] for idx in range(len(tracks_in))}
    for it in kept:
        by_track_pos[it["track_pos"]].append(it)

    for t_pos, tr in enumerate(tracks_in):
        t_items = sorted(by_track_pos[t_pos], key=lambda x: (x["shifted_on_q"], -x["midi"]))
        role = str(tr.get("role") or ("perc" if tr.get("id") == "perc" else "melody"))
        if not t_items:
            tracks_out.append({**tr, "notes": []})
            continue

        if role == "perc":
            out_perc = []
            step_t = 6
            for it in t_items:
                st_tick = max(0, int(round((it["shifted_on_q"] * TPQ) / float(step_t))) * step_t)
                new_on = round(st_tick / float(TPQ), 4)
                new_dur = round(max(0.125, it["cur_dur"]), 4)
                if abs(new_on - it["cur_on"]) >= 0.01:
                    notes_adjusted += 1
                n_copy = dict(it["orig"])
                n_copy["onset_q"] = new_on
                n_copy["rawOnsetQ"] = new_on
                n_copy["dur_q"] = new_dur
                n_copy["rawDurQ"] = new_dur
                out_perc.append(n_copy)
            tracks_out.append({**tr, "notes": out_perc})
            continue

        raw_ticks = [it["shifted_on_q"] * TPQ for it in t_items]
        snapped_starts = _quantize_beat_onsets_ticks(
            raw_ticks,
            bar_ticks=bar_ticks,
            beat_ticks=beat_ticks,
            compound=compound,
            allow_triplets=allow_triplets,
            smallest_grid=smallest_grid,
        )

        # Detect if track is predominantly staccato (intentionally crisp short duty cycle)
        duty_ratios: list[float] = []
        for idx_n in range(len(t_items) - 1):
            ioi_q = t_items[idx_n + 1]["shifted_on_q"] - t_items[idx_n]["shifted_on_q"]
            if 0.35 <= ioi_q <= 2.5:
                duty_ratios.append(t_items[idx_n]["shifted_dur_q"] / ioi_q)
        track_is_staccato = preserve_staccato or (
            len(duty_ratios) >= 4 and sorted(duty_ratios)[len(duty_ratios) // 2] < 0.44
        )

        for it, st_tick in zip(t_items, snapped_starts):
            on_trip = (st_tick % beat_ticks) in (8, 16) and not compound
            if on_trip:
                triplets_preserved += 1
            d_tick = _snap_duration_ticks(
                it["shifted_dur_q"] * TPQ,
                start_tick=st_tick,
                on_triplet_grid=on_trip,
                bar_ticks=bar_ticks,
                beat_ticks=beat_ticks,
            )
            it["start_tick"] = st_tick
            it["dur_tick"] = d_tick
            it["on_triplet"] = on_trip

        # Group by quantized onset cluster within this track for clean voice/rest healing
        clusters_tr: list[list[dict[str, Any]]] = []
        for it in t_items:
            if clusters_tr and clusters_tr[-1][0]["start_tick"] == it["start_tick"]:
                clusters_tr[-1].append(it)
            else:
                clusters_tr.append([it])

        # Deduplicate exact unison double-triggers landed on identical start_tick
        for grp_idx, grp in enumerate(clusters_tr):
            by_pitch: dict[int, dict[str, Any]] = {}
            for g in grp:
                existing = by_pitch.get(g["midi"])
                if existing is None or g["dur_tick"] > existing["dur_tick"]:
                    by_pitch[g["midi"]] = g
            clusters_tr[grp_idx] = sorted(by_pitch.values(), key=lambda x: -x["midi"])

        # 4. Heal unintended finger-lift micro-rests & trim unintended monophonic overlaps!
        is_melodic_track = role in ("melody", "vocal", "counter") or all(len(g) == 1 for g in clusters_tr)
        for c_i in range(len(clusters_tr) - 1):
            cur_grp = clusters_tr[c_i]
            nxt_start = clusters_tr[c_i + 1][0]["start_tick"]
            cur_start = cur_grp[0]["start_tick"]
            span_to_next = nxt_start - cur_start
            if span_to_next <= 0:
                continue

            for g in cur_grp:
                cur_end = cur_start + g["dur_tick"]
                overlap = cur_end - nxt_start
                gap = nxt_start - cur_end

                # Trim slight finger-legato overlap (<= 8 ticks = 0.33q) on melodic tracks or repeated pitch
                same_pitch_next = any(nx["midi"] == g["midi"] for nx in clusters_tr[c_i + 1])
                if overlap > 0 and (same_pitch_next or (is_melodic_track and overlap <= 8)):
                    g["dur_tick"] = max(6, span_to_next)
                    overlaps_trimmed += 1
                elif (
                    heal_micro_rests
                    and not track_is_staccato
                    and 0 < gap <= max_heal_ticks
                    and span_to_next in CANONICAL_ATOM_TICKS
                ):
                    # Extend across tiny finger-lift rest (e.g. dotted-8th 18 + 16th rest 6 -> quarter 24!)
                    makes_cleaner = (
                        span_to_next in CLEAN_STRONG_TICKS
                        or g["dur_tick"] == 18
                        or (gap <= 6 and span_to_next <= 48)
                    )
                    if makes_cleaner:
                        g["dur_tick"] = span_to_next
                        micro_rests_healed += 1

        # 5. Phrase-final cadential note rounding (e.g. 3.25q on Bar Beat 1 -> 4.0q whole or 3.0q dotted half)
        if clusters_tr:
            last_grp = clusters_tr[-1]
            l_start = last_grp[0]["start_tick"]
            in_bar_l = l_start % bar_ticks
            rem_bar = bar_ticks - in_bar_l
            for g in last_grp:
                raw_last_ticks = g["shifted_dur_q"] * TPQ
                if in_bar_l == 0 and bar_ticks == 96 and 80 <= raw_last_ticks <= 108 and g["dur_tick"] == 72:
                    g["dur_tick"] = 96
                elif rem_bar in CANONICAL_ATOM_TICKS and 0 < (rem_bar - g["dur_tick"]) <= 6 and raw_last_ticks >= g["dur_tick"] - 2:
                    g["dur_tick"] = rem_bar

        # 6. Apply safe AI per-note overrides (never altering pitch!)
        final_notes: list[dict[str, Any]] = []
        for grp in clusters_tr:
            for g in grp:
                ov = overrides_by_idx.get(g["global_idx"])
                st_t = g["start_tick"]
                du_t = g["dur_tick"]
                if ov is not None:
                    if isinstance(ov.get("onset_q"), (int, float)):
                        cand_st = int(round(max(0.0, float(ov["onset_q"])) * TPQ))
                        # Guardrail: AI override may adjust a note by at most 2 bars from shifted onset
                        if abs(cand_st - st_t) <= bar_ticks * 2:
                            st_t = cand_st
                    if isinstance(ov.get("dur_q"), (int, float)):
                        cand_du = int(round(max(0.25, min(16.0, float(ov["dur_q"]))) * TPQ))
                        du_t = max(6, cand_du)

                new_on_q = round(st_t / float(TPQ), 4)
                new_dur_q = round(max(6, du_t) / float(TPQ), 4)
                if abs(new_on_q - g["cur_on"]) >= 0.008 or abs(new_dur_q - g["cur_dur"]) >= 0.008:
                    notes_adjusted += 1

                n_out = dict(g["orig"])
                n_out["midi"] = g["midi"]
                n_out["onset_q"] = new_on_q
                n_out["dur_q"] = new_dur_q
                n_out["rawOnsetQ"] = new_on_q
                n_out["rawDurQ"] = new_dur_q
                n_out["fromGrid"] = True
                final_notes.append(n_out)

        final_notes.sort(key=lambda x: (x["onset_q"], -x["midi"]))
        tracks_out.append({**tr, "notes": final_notes})

    # Compute resulting bar count
    max_end_q = 0.0
    min_start_after_q: float | None = None
    for tr in tracks_out:
        for n in tr.get("notes") or []:
            st = float(n["onset_q"])
            en = st + float(n["dur_q"])
            if en > max_end_q:
                max_end_q = en
            if tr.get("id") != "perc":
                if min_start_after_q is None or st < min_start_after_q:
                    min_start_after_q = st

    min_start_before_q: float | None = None
    for it in flat:
        if it["role"] != "perc":
            if min_start_before_q is None or it["cur_on"] < min_start_before_q:
                min_start_before_q = it["cur_on"]

    leading_removed_q = 0.0
    if min_start_before_q is not None and min_start_after_q is not None:
        leading_removed_q = round(max(0.0, min_start_before_q - min_start_after_q), 3)

    qpb = m_info["q_per_bar"]
    needed_bars = max(1, int(math.ceil((max_end_q - 0.02) / qpb))) if max_end_q > 0 else 4

    changed = (
        notes_adjusted > 0
        or glitches_pruned > 0
        or abs(tempo_scale - 1.0) >= 0.015
    )

    stats = {
        "changed": changed,
        "notes_adjusted": notes_adjusted,
        "global_shift_q": round(shift_q, 4),
        "tempo_scale": round(tempo_scale, 4),
        "leading_rest_removed_q": leading_removed_q,
        "anacrusis_beats": float(decision.get("anacrusis_beats") or 0.0),
        "chords_aligned": chords_aligned,
        "micro_rests_healed": micro_rests_healed,
        "overlaps_trimmed": overlaps_trimmed,
        "triplets_preserved": triplets_preserved,
        "glitches_pruned": glitches_pruned,
        "needed_bars": needed_bars,
    }
    return tracks_out, stats


def build_default_summary(stats: dict[str, Any], key_name: str, new_bpm: int, old_bpm: int, meter: str) -> str:
    if not stats.get("changed"):
        return f"Your {key_name} ({meter}) score is already cleanly aligned to the beat grid."
    clauses: list[str] = []
    rem = float(stats.get("leading_rest_removed_q") or 0.0)
    anac = float(stats.get("anacrusis_beats") or 0.0)
    if rem >= 0.12 and anac == 0.0:
        clauses.append(f"removed the {rem:g}-beat starting rest so Bar 1 begins right on Beat 1")
    elif anac > 0:
        clauses.append(f"aligned the {anac:g}-beat pickup cleanly into Bar 2 Beat 1")
    elif abs(float(stats.get("global_shift_q") or 0.0)) >= 0.08:
        clauses.append("locked downbeats cleanly to barlines")

    if new_bpm != old_bpm:
        clauses.append(f"matched tempo ({old_bpm} -> {new_bpm} BPM)")
    if int(stats.get("chords_aligned") or 0) > 0:
        clauses.append(f"aligned {stats['chords_aligned']} rolled chord(s)")
    if int(stats.get("micro_rests_healed") or 0) > 0:
        clauses.append(f"healed {stats['micro_rests_healed']} finger-lift micro-rest(s)")
    if int(stats.get("triplets_preserved") or 0) > 0:
        clauses.append(f"preserved {stats['triplets_preserved']} triplet subdivision(s)")
    if int(stats.get("glitches_pruned") or 0) > 0:
        clauses.append(f"cleaned {stats['glitches_pruned']} key-bounce glitch(es)")
    if not clauses:
        clauses.append(f"snapped {stats.get('notes_adjusted', 0)} note(s) to clean {meter} sheet notation")

    first = clauses[0]
    joined = first[0].upper() + first[1:]
    if len(clauses) > 1:
        joined += ", " + ", ".join(clauses[1:])
    return joined + "."



def _prepare_correction_context(
    *,
    tracks: list[dict[str, Any]],
    bpm: int,
    meter: str,
    key: str,
    mode: str,
    title: str,
    user_hint: str,
) -> dict[str, Any]:
    clean_mode = mode if mode in VALID_MODES else "auto"
    clean_bpm = max(36, min(260, int(round(float(bpm or 120)))))
    m_info = parse_meter(meter)

    flat_notes: list[dict[str, Any]] = []
    g_idx = 0
    for tr in tracks:
        role = str(tr.get("role") or ("perc" if tr.get("id") == "perc" else "melody"))
        for n in tr.get("notes") or []:
            midi_val = max(0, min(127, int(round(float(n.get("midi", 60))))))
            raw_on = float(n.get("rawOnsetQ", n.get("onset_q", 0.0)))
            raw_dur = max(0.05, float(n.get("rawDurQ", n.get("dur_q", 0.25))))
            vel = max(1, min(127, int(round(float(n.get("velocity", 96))))))
            flat_notes.append({
                "global_idx": g_idx,
                "track_id": str(tr.get("id") or "lead"),
                "role": role,
                "midi": midi_val,
                "onset_q": raw_on,
                "dur_q": raw_dur,
                "velocity": vel,
            })
            g_idx += 1

    pitched = [n for n in flat_notes if n["role"] != "perc"]
    key_info = infer_key(pitched, key)
    clusters, glitches = _build_onset_clusters(flat_notes)
    hypotheses = generate_alignment_hypotheses(clusters, m_info=m_info, key_info=key_info, mode=clean_mode)
    return {
        "clean_mode": clean_mode,
        "clean_bpm": clean_bpm,
        "m_info": m_info,
        "key_info": key_info,
        "flat_notes": flat_notes,
        "pitched": pitched,
        "clusters": clusters,
        "glitches": glitches,
        "hypotheses": hypotheses,
        "title": title,
        "user_hint": user_hint,
    }


def _fallback_decision_from_hypotheses(hypotheses: list[dict[str, Any]], mode: str) -> dict[str, Any]:
    top = hypotheses[0] if hypotheses else None
    shift_q = float(top["global_shift_q"]) if top else 0.0
    sc = float(top["tempo_scale"]) if top else 1.0
    anac = float(top["anacrusis_beats"]) if top else 0.0
    if mode == "rhythm_clean":
        shift_q = 0.0
        sc = 1.0
        anac = 0.0
    target_start = 0.0 if (anac == 0.0 and top and top["leading_rest_q"] <= 0.06) else -1.0
    return {
        "selected_hypothesis_id": top["id"] if top else "H0",
        "global_shift_q": shift_q,
        "tempo_scale": sc,
        "anacrusis_beats": anac,
        "target_start_q": target_start,
        "subdivision_policy": "triplet_aware",
        "smallest_grid": "16",
        "articulation_mode": "legato_clean",
        "heal_micro_rests": True,
        "max_micro_rest_heal_q": 0.34,
        "align_chords": True,
        "prune_glitch_indices": [],
        "note_overrides": [],
        "summary": "",
    }



def clean_score_symbolic(
    *,
    tracks: list[dict[str, Any]],
    bpm: int = 120,
    meter: str = "4/4",
    bars: int = 8,
    key: str = "auto",
    mode: str = "auto",
    title: str = "Studio Arrangement",
) -> dict[str, Any]:
    """Run deterministic Music-Theory + Viterbi score timing and rest cleanup."""
    ctx = _prepare_correction_context(
        tracks=tracks, bpm=bpm, meter=meter, key=key, mode=mode, title=title, user_hint=""
    )
    if not ctx["pitched"]:
        return {
            "ok": True,
            "source": "empty",
            "bpm": ctx["clean_bpm"],
            "meter": ctx["m_info"]["meter"],
            "bars": max(1, int(bars or 4)),
            "detected_key": ctx["key_info"]["key"],
            "tracks": tracks,
            "stats": {"changed": False, "notes_adjusted": 0},
            "summary": "Play or draw notes first, then run Smart Clean Score.",
        }

    decision = _fallback_decision_from_hypotheses(ctx["hypotheses"], ctx["clean_mode"])
    decision["prune_glitch_indices"] = sorted(ctx["glitches"])
    tracks_out, stats = apply_engraving_polish(
        tracks,
        m_info=ctx["m_info"],
        decision=decision,
        glitches=ctx["glitches"],
    )

    old_bpm = ctx["clean_bpm"]
    sc = float(stats["tempo_scale"])
    new_bpm = old_bpm
    if abs(sc - 1.0) >= 0.02:
        new_bpm = max(36, min(260, int(round(old_bpm / sc))))

    out_bars = max(int(bars or 4), int(stats["needed_bars"]))
    summary = build_default_summary(stats, ctx["key_info"]["key"], new_bpm, old_bpm, ctx["m_info"]["meter"])
    return {
        "ok": True,
        "source": "symbolic",
        "engine": "lerdahl-jackendoff-viterbi",
        "bpm": new_bpm,
        "meter": ctx["m_info"]["meter"],
        "bars": out_bars,
        "detected_key": ctx["key_info"]["key"],
        "tracks": tracks_out,
        "stats": stats,
        "summary": summary,
    }
