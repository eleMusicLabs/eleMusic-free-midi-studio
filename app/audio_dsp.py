"""Pure deterministic WAV PCM pitch & tempo reader (zero AI, zero neural weights)."""
from __future__ import annotations

import io
import math
import struct
import wave
from . import midi_engine as ME

MAX_WAV_BYTES = 25 * 1024 * 1024
MAX_WAV_SECONDS = 180.0


def _yin_pitch_hz(frame: list[float], sr: int) -> float:
    n = len(frame)
    if n < 128:
        return 0.0
    mean = sum(frame) / float(n)
    rms = math.sqrt(sum((x - mean) * (x - mean) for x in frame) / float(n))
    if rms < 0.012:
        return 0.0
    decim = 2 if sr >= 32000 else 1
    sr_eff = sr / float(decim)
    sub = [frame[i] - mean for i in range(0, n, decim)]
    m = len(sub)
    tau_min = max(4, int(sr_eff / 960.0))
    tau_max = min(m // 2, int(sr_eff / 75.0))
    w_half = m - tau_max
    if w_half < 24 or tau_max <= tau_min + 2:
        return 0.0

    cmnd = [1.0] * (tau_max + 1)
    cum = 0.0
    chosen = -1
    for tau in range(1, tau_max + 1):
        d = 0.0
        for i in range(w_half):
            diff = sub[i] - sub[i + tau]
            d += diff * diff
        cum += d
        cmnd[tau] = (d * tau) / cum if cum > 1e-12 else 1.0
    for tau in range(tau_min, tau_max):
        if cmnd[tau] < 0.18:
            while tau + 1 < tau_max and cmnd[tau + 1] <= cmnd[tau]:
                tau += 1
            chosen = tau
            break
    if chosen < 0:
        best_tau = min(range(tau_min, tau_max), key=lambda t: cmnd[t])
        if cmnd[best_tau] < 0.26:
            chosen = best_tau
    if chosen <= 0:
        return 0.0
    return sr_eff / float(chosen)


def import_wav_bytes_to_session(data: bytes, *, fallback_title: str = "Imported Audio Melody") -> tuple[dict, dict]:
    """Decode uncompressed 8/16/24/32-bit PCM WAV bytes via Python stdlib wave + YIN pitch tracking."""
    if len(data) > MAX_WAV_BYTES:
        raise ME.MidiStudioError("Choose a WAV file up to 25 MB.")
    try:
        wf = wave.open(io.BytesIO(data), "rb")
        with wf:
            n_ch = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            sr = wf.getframerate()
            n_frames = wf.getnframes()
            if n_ch < 1 or n_ch > 8 or sr < 8000 or sr > 192000 or sampwidth not in (1, 2, 3, 4):
                raise ME.MidiStudioError("Unsupported WAV channel count or sample rate.")
            max_frames = int(min(n_frames, MAX_WAV_SECONDS * sr))
            raw = wf.readframes(max_frames)
    except ME.MidiStudioError:
        raise
    except (wave.Error, EOFError, struct.error, ValueError) as exc:
        raise ME.MidiStudioError(f"Invalid or truncated PCM WAV file: {exc}") from exc

    step_bytes = sampwidth * n_ch
    total_frames = len(raw) // step_bytes
    if total_frames < sr // 8:
        raise ME.MidiStudioError("WAV recording is too short to extract notes.")

    # Downsample to ~8 kHz mono for fast deterministic YIN pitch analysis
    dec = max(1, sr // 8000)
    eff_sr = sr // dec
    mono: list[float] = []
    for f_idx in range(0, total_frames, dec):
        off = f_idx * step_bytes
        acc = 0.0
        for c in range(n_ch):
            co = off + c * sampwidth
            if sampwidth == 1:
                val = (raw[co] - 128) / 128.0
            elif sampwidth == 2:
                val = struct.unpack_from("<h", raw, co)[0] / 32768.0
            elif sampwidth == 3:
                b0, b1, b2 = raw[co], raw[co + 1], raw[co + 2]
                ival = b0 | (b1 << 8) | (b2 << 16)
                if ival & 0x800000:
                    ival -= 0x1000000
                val = ival / 8388608.0
            else:
                val = struct.unpack_from("<i", raw, co)[0] / 2147483648.0
            acc += val
        mono.append(acc / float(n_ch))

    win = max(256, int(eff_sr * 0.045))
    hop = max(128, int(eff_sr * 0.02))
    bpm = 120
    q_per_sec = bpm / 60.0

    frames_midi: list[tuple[float, int]] = []
    for pos in range(0, len(mono) - win, hop):
        hz = _yin_pitch_hz(mono[pos:pos + win], eff_sr)
        midi_p = int(round(69.0 + 12.0 * math.log2(hz / 440.0))) if hz > 0.0 else 0
        if midi_p < 28 or midi_p > 96:
            midi_p = 0
        frames_midi.append((pos / float(eff_sr), midi_p))

    notes: list[dict] = []
    cur_midi = 0
    cur_start = 0.0
    cur_last = 0.0
    hop_s = hop / float(eff_sr)
    for t_s, mp in frames_midi:
        if mp == cur_midi and mp > 0:
            cur_last = t_s + hop_s
        else:
            if cur_midi > 0 and (cur_last - cur_start) >= 0.075:
                notes.append({
                    "midi": cur_midi,
                    "raw_onset_q": round(cur_start * q_per_sec, 4),
                    "raw_dur_q": round(max(0.125, (cur_last - cur_start) * q_per_sec), 4),
                    "raw_velocity": 94,
                })
            cur_midi = mp
            cur_start = t_s
            cur_last = t_s + hop_s
    if cur_midi > 0 and (cur_last - cur_start) >= 0.075:
        notes.append({
            "midi": cur_midi,
            "raw_onset_q": round(cur_start * q_per_sec, 4),
            "raw_dur_q": round(max(0.125, (cur_last - cur_start) * q_per_sec), 4),
            "raw_velocity": 94,
        })

    if not notes:
        raise ME.MidiStudioError("No clear pitched melody notes were detected in this WAV file.")

    session = ME.normalize_session({
        "title": fallback_title[:80] or "Imported WAV Melody",
        "bpm": bpm,
        "meter": "4/4",
        "key": "auto",
        "quantize": {"grid": "16", "strength": 0.85, "swing": 0.50},
        "tracks": {"lead": {"patch": "piano", "notes": notes}},
    })
    summary = {
        "kind": "wav",
        "engine": "yin-dsp",
        "bpm": session["bpm"],
        "meter": session["meter"],
        "key": session["key"],
        "bars": session["bars"],
        "total_notes": session["stats"]["total_notes"],
        "warnings": [],
    }
    return session, summary
