"""Recognize a short isolated, pitched PCM melody before scheduling a separation worker."""

from __future__ import annotations

from array import array
import io
import math
from statistics import median
import sys
import wave

from . import midi_engine as ME


def _pitch(samples, rate):
    # A narrow gate: each note must be stationary, tuned, and almost entirely
    # explained by its fundamental and second harmonic. A mixed band, noisy
    # voice, bend or uncertain note goes through the existing full transcriber.
    if len(samples) < 0.095 * rate:
        return None
    lo, hi = int(0.18 * len(samples)), int(0.82 * len(samples))
    # Analyze bounded windows at both ends, keeping phase/frequency tests local.
    width = min(hi - lo, round(0.085 * rate))
    guesses = []
    for start in (lo, hi - width):
        xs = samples[start : start + width]
        mean = sum(xs) / len(xs)
        ys = [x - mean for x in xs]
        crossings = [
            i - ys[i] / (ys[i + 1] - ys[i])
            for i in range(len(ys) - 1)
            if ys[i] <= 0 < ys[i + 1]
        ]
        if len(crossings) < 5:
            return None
        periods = [b - a for a, b in zip(crossings, crossings[1:])]
        period = median(periods)
        if not 78 <= rate / period <= 1200 or any(
            abs(v / period - 1) > 0.065 for v in periods
        ):
            return None
        hz = rate * (len(crossings) - 1) / (crossings[-1] - crossings[0])
        midi = 69 + 12 * math.log2(hz / 440)
        if abs(midi - round(midi)) > 0.25:
            return None
        # Use whole periods to avoid attributing spectral leakage to overtones.
        i0, i1 = math.ceil(crossings[0]), math.ceil(crossings[-1])
        block = ys[i0:i1]
        energy = sum(v * v for v in block)
        if not energy:
            return None
        powers = []
        for harmonic in (1, 2):
            omega = math.tau * hz * harmonic / rate
            c = sum(v * math.cos(i * omega) for i, v in enumerate(block))
            s = sum(v * math.sin(i * omega) for i, v in enumerate(block))
            powers.append(2 * (c * c + s * s) / (len(block) * energy))
        if powers[0] < 0.65 or sum(powers) < 0.95:
            return None
        guesses.append(round(midi))
    return guesses[0] if guesses[0] == guesses[1] else None


def read_isolated_pcm(raw, *, title, start_s, duration_s, auto_hook):
    """Return a score only for a confidently articulated single-voice passage."""
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return None
    try:
        with wave.open(io.BytesIO(raw), "rb") as w:
            rate = w.getframerate()
            frames = w.getnframes()
            total = frames / rate
            if (
                w.getnchannels() != 1
                or w.getsampwidth() != 2
                or w.getcomptype() != "NONE"
                or not 8000 <= rate <= 96000
                or (auto_hook and total > duration_s + 0.01)
            ):
                return None
            begin = round(start_s * rate)
            count = min(round(duration_s * rate), frames - begin)
            if count < rate or count > 29 * rate:
                return None
            w.setpos(begin)
            body = w.readframes(count)
    except (wave.Error, EOFError, ValueError, ZeroDivisionError):
        return None
    if len(body) != count * 2:
        return None
    pcm = array("h")
    pcm.frombytes(body)
    if sys.byteorder != "little":
        pcm.byteswap()
    step = max(1, rate // 11025)
    xs = pcm[::step]
    rate = rate / step
    hop = max(1, round(0.005 * rate))
    levels = [max(map(abs, xs[i : i + hop]), default=0) for i in range(0, len(xs), hop)]
    peak = max(levels, default=0)
    if peak < 512:
        return None
    active = [i for i, l in enumerate(levels) if l > 0.035 * peak]
    if not active:
        return None
    spans = []
    a = prev = active[0]
    for i in active[1:]:
        if i - prev >= 4:
            spans.append((a * hop, min(len(xs), (prev + 1) * hop)))
            a = i
        prev = i
    spans.append((a * hop, min(len(xs), (prev + 1) * hop)))
    if not 4 <= len(spans) <= 64:
        return None
    events = []
    for a, b in spans:
        # A partially clipped trailing/leading note is kept at the actual crop boundary.
        pitch = _pitch(xs[a:b], rate)
        if pitch is None:
            return None
        events.append(
            dict(
                start_s=round(a / rate, 5),
                dur_s=round((b - a) / rate, 5),
                pitch=pitch,
                velocity=90,
                role="melody",
            )
        )
    if len({e["pitch"] for e in events}) < 3:
        return None
    gaps = [b["start_s"] - a["start_s"] for a, b in zip(events, events[1:])]
    clusters = [[v for v in gaps if abs(v - g) < max(0.014, g * 0.035)] for g in gaps]
    common = sorted(clusters, key=lambda c: (-len(c), -median(c)))[0]
    beat = median(common)
    if len(common) < max(2, len(gaps) // 2):
        return None
    # Refine across the whole phrase to remove block-boundary jitter.
    units = [round(g / beat * 2) / 2 for g in gaps]
    if any(
        q < 0.5 or q > 4 or abs(g - q * beat) > max(0.015, 0.035 * beat)
        for g, q in zip(gaps, units)
    ):
        return None
    bpm = round(60 * sum(units) / sum(gaps))
    if not 55 <= bpm <= 205:
        return None
    notes = [
        dict(
            midi=e["pitch"],
            onset_q=e["start_s"] * bpm / 60,
            dur_q=e["dur_s"] * bpm / 60,
            velocity=e["velocity"],
        )
        for e in events
    ]
    session = ME.normalize_session(
        dict(
            title=title,
            bpm=bpm,
            meter="4/4",
            key="auto",
            tracks={"lead": {"patch": "synth", "notes": notes}},
        )
    )
    return dict(
        ok=True,
        title=title,
        bpm=bpm,
        meter=[4, 4],
        key=session["key"],
        start_s=start_s,
        duration_s=round(count / (rate * step), 5),
        total_s=total,
        events=events,
        hooks=[],
        counts=dict(melody=len(events), bass=0, chords=0, drums=0),
        session=session,
        receipt=dict(
            engine="elemusic-isolated-pcm-v1",
            route="isolated melody",
            clean_room=True,
            encumbered_dependencies=False,
            sheetsage2=False,
            encumbered_632m=False,
            cached=False,
        ),
    )
