import io
import math
import struct
import wave

import pytest

from app.ringtone_pcm import read_isolated_pcm
from app.ringtone_rip import _verify_clean_receipt


def exercise(pitches, bpm, lengths, *, mixture=False, continuous=False):
    rate = 16000
    pcm = bytearray()
    for pitch, beats in zip(pitches, lengths):
        length = round(rate * 60 / bpm * beats)
        hz = 440 * 2 ** ((pitch - 69) / 12)
        tone = length if continuous else int(0.83 * length)
        for i in range(length):
            env = max(0, min(1, i / (rate * 0.006), (tone - i) / (rate * 0.012)))
            t = i / rate
            signal = (
                0.42
                * env
                * (math.sin(math.tau * hz * t) + 0.18 * math.sin(math.tau * 2 * hz * t))
            )
            if mixture:
                signal += 0.21 * math.sin(math.tau * 110 * t)
            pcm.extend(struct.pack("<h", round(32767 * signal)))
    data = io.BytesIO()
    with wave.open(data, "wb") as w:
        w.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        w.writeframes(pcm)
    return data.getvalue()


@pytest.mark.parametrize(
    "bpm,pitches,beats",
    [
        (120, [60, 64, 67, 69, 67, 64, 62, 60], [1] * 8),
        (96, [52, 55, 57, 55, 60, 59, 55, 52], [1] * 8),
        (150, [72, 76, 74, 79, 77, 74, 76, 72], [1, 1, 0.5, 0.5, 1, 1, 1, 2]),
    ],
)
def test_isolated_notes_and_tempo_survive_the_full_response(bpm, pitches, beats):
    doc = read_isolated_pcm(
        exercise(pitches, bpm, beats),
        title="Original",
        start_s=0,
        duration_s=8,
        auto_hook=True,
    )
    assert _verify_clean_receipt(doc)["receipt"]["engine"] == "elemusic-isolated-pcm-v1"
    assert doc["bpm"] == bpm and doc["counts"]["melody"] == len(pitches)
    assert [n["midi"] for n in doc["session"]["tracks"]["lead"]["notes"]] == pitches
    q = 0
    for event, pitch, length in zip(doc["events"], pitches, beats):
        assert event["pitch"] == pitch and abs(event["start_s"] - q * 60 / bpm) < 0.008
        assert abs(event["dur_s"] - 0.83 * length * 60 / bpm) < 0.012
        q += length


def test_mixed_or_unarticulated_audio_and_long_auto_hooks_use_full_worker():
    p = [60, 65, 69, 72] * 3
    for audio in (
        exercise(p, 120, [1] * 12, mixture=True),
        exercise(p, 120, [1] * 12, continuous=True),
        b"ID3raw",
        b"RIFF",
    ):
        assert (
            read_isolated_pcm(
                audio, title="Original", start_s=0, duration_s=8, auto_hook=False
            )
            is None
        )
    audio = exercise(p, 120, [1] * 12)
    assert (
        read_isolated_pcm(
            audio, title="Original", start_s=0, duration_s=4, auto_hook=True
        )
        is None
    )
    doc = read_isolated_pcm(
        audio, title="Original", start_s=2, duration_s=4, auto_hook=False
    )
    assert doc["start_s"] == 2 and doc["duration_s"] == 4
    assert [n["pitch"] for n in doc["events"]] == p[4:]
