"""Clean-room MP3/WAV ringtone transcription tests for eleMusic Free MIDI Studio."""
from __future__ import annotations

import array
import math
import os
from pathlib import Path
import shutil
import socket
import threading
import time
import wave

from fastapi.testclient import TestClient
import pytest
import uvicorn

from app.main import app
from app import ringtone_rip as RR


def _synth_test_wav(path: Path, pitches: list[int] = [64, 67, 72, 71, 69, 67, 64, 60], sr: int = 22050) -> Path:
    samples = array.array("h")
    for pitch in pitches:
        hz = 440.0 * (2.0 ** ((pitch - 69) / 12.0))
        n = int(0.45 * sr)
        for i in range(n):
            t = i / sr
            env = min(1.0, t / 0.015) * min(1.0, max(0.0, (0.42 - t) / 0.04))
            sig = 0.45 * math.sin(math.tau * hz * t) + 0.18 * math.sin(2.0 * math.tau * hz * t)
            bass = 0.14 * math.sin(math.tau * 110.0 * t)
            samples.append(int(round(28000.0 * (sig * env + bass))))
    with wave.open(str(path), "wb") as wf:
        wf.setparams((1, 2, sr, len(samples), "NONE", "not compressed"))
        wf.writeframes(samples.tobytes())
    return path


def test_clean_rip_disabled_by_default_and_fail_closed_on_encumbered_receipt(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("FREE_RINGTONE_RIP_ENABLED", raising=False)
    monkeypatch.delenv("FREE_RINGTONE_RIP_URL", raising=False)
    client = TestClient(app)

    info = client.get("/api/info").json()
    assert info["clean_ringtone_rip"]["available"] is False

    res = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE")
    assert res.status_code == 503
    assert res.json()["error"] == "clean_rip_disabled"

    # Fail-closed guard: any receipt claiming non-clean-room or sheetsage2 != False must be rejected
    with pytest.raises(ValueError, match="Refused"):
        RR._verify_clean_receipt({
            "ok": True,
            "receipt": {"clean_room": True, "encumbered_dependencies": False, "sheetsage2": True},
        })
    with pytest.raises(ValueError, match="Refused"):
        RR._verify_clean_receipt({
            "ok": True,
            "receipt": {"clean_room": False, "encumbered_dependencies": True, "sheetsage2": False},
        })


def test_remote_worker_bearer_auth_and_spend_rate_caps(monkeypatch: pytest.MonkeyPatch) -> None:
    RR.reset_rate_limiter()
    monkeypatch.setenv("FREE_RINGTONE_RIP_URL", "https://clean-rip-web.example.com/rip")
    monkeypatch.setenv("FREE_RINGTONE_RIP_TOKEN", "test-secret-token")
    monkeypatch.setenv("FREE_RINGTONE_RIP_HOURLY_PER_IP", "2")
    monkeypatch.setenv("FREE_RINGTONE_RIP_DAILY_CAP", "3")

    captured: list[dict] = []

    class FakeResp:
        status_code = 200

        @staticmethod
        def json() -> dict:
            return {
                "ok": True,
                "title": "Hook",
                "bpm": 120,
                "meter": [4, 4],
                "key": "C",
                "start_s": 0.0,
                "duration_s": 8.0,
                "events": [{"start_s": 0.0, "dur_s": 0.5, "pitch": 60, "velocity": 96, "role": "melody"}],
                "receipt": {"clean_room": True, "encumbered_dependencies": False, "sheetsage2": False},
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, *, content, headers):
            captured.append({"url": url, "len": len(content), "headers": dict(headers)})
            return FakeResp()

    monkeypatch.setattr(RR.httpx, "Client", FakeClient)
    client = TestClient(app)

    r1 = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Forwarded-For": "203.0.113.10"})
    assert r1.status_code == 200
    assert captured[0]["headers"]["Authorization"] == "Bearer test-secret-token"

    r2 = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Forwarded-For": "203.0.113.10"})
    assert r2.status_code == 200

    # 3rd request from same IP within an hour hits per-IP cap (429 -> triggers automatic browser fallback)
    r3 = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Forwarded-For": "203.0.113.10"})
    assert r3.status_code == 429
    assert r3.json()["error"] == "rate_limited"

    # Different IP succeeds on 3rd global call, then 4th global call hits daily spend circuit breaker
    r4 = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Forwarded-For": "203.0.113.11"})
    assert r4.status_code == 200
    r5 = client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Forwarded-For": "203.0.113.12"})
    assert r5.status_code == 429
    assert "Daily" in r5.json()["message"]
    RR.reset_rate_limiter()


def test_clean_rip_live_worker_and_open_in_midi_studio_e2e(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    pw_mod = pytest.importorskip("playwright.sync_api")
    expect, sync_playwright = pw_mod.expect, pw_mod.sync_playwright
    monkeypatch.setenv("FREE_RINGTONE_RIP_ENABLED", "1")
    cap = RR.capability_info()
    if not cap.get("available"):
        pytest.skip("Local clean-room cover-analysis environment not present on this machine")

    wav_path = _synth_test_wav(tmp_path / "clean-hook.wav")

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        port = int(s.getsockname()[1])

    cfg = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(cfg)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 10.0
    while not server.started and time.time() < deadline:
        time.sleep(0.05)
    assert server.started

    console_errors: list[str] = []
    page_errors: list[str] = []
    transcribe_posts: list[str] = []

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1360, "height": 900}, accept_downloads=True)
            page = context.new_page()
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda exc: page_errors.append(str(exc)))
            page.on(
                "request",
                lambda req: transcribe_posts.append(req.url)
                if req.method == "POST" and "/api/ringtone/transcribe" in req.url
                else None,
            )

            page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
            page.click("#ms-retro-ringtone-open-top")
            expect(page.locator("#retro-ringtone-modal")).to_be_visible()
            expect(page.locator("#rt-clean-rip-wrap")).to_be_visible()
            consent = page.locator("#rt-clean-rip-chk")
            expect(consent).not_to_be_checked()
            expect(consent).to_be_disabled()
            expect(page.locator("#rt-clean-rip-privacy")).to_contain_text("entire original audio file and its filename")

            page.set_input_files("#rt-local-file-input", str(wav_path))
            expect(page.locator("#rt-takes-grid article")).to_have_count(4, timeout=90000)
            assert not transcribe_posts
            consent.check()
            expect(page.locator("#rt-takes-grid article")).to_have_count(4, timeout=90000)
            expect(page.locator("#rt-status")).to_contain_text("Clean-Room Rip", timeout=90000)
            expect(page.locator("#rt-open-in-studio-btn")).to_be_visible()
            assert len(transcribe_posts) == 1

            rtttl_val = page.locator("#rt-rtttl-code").input_value()
            assert ":d=8,o=5,b=" in rtttl_val

            with page.expect_download() as dl_info:
                page.click('[data-rt-dl="flip_fm_poly:m4r"]')
            saved_m4r = tmp_path / dl_info.value.suggested_filename
            dl_info.value.save_as(str(saved_m4r))
            assert saved_m4r.read_bytes()[4:12] == b"ftypM4A "
            afinfo = shutil.which("afinfo")
            if afinfo:
                import subprocess
                assert subprocess.run([afinfo, str(saved_m4r)], capture_output=True, timeout=10).returncode == 0

            # Click "Open in MIDI Studio" -> loads clean-room session onto workstation!
            page.click("#rt-open-in-studio-btn")
            expect(page.locator("#retro-ringtone-modal")).to_be_hidden()
            expect(page.locator("#ms-status-banner-text")).to_contain_text("Loaded clean-room ringtone arrangement")
            notes_txt = page.locator("#web-midi-notes").text_content() or ""
            assert int(notes_txt.split(":")[1].strip()) >= 4

            browser.close()
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)

    assert page_errors == []
    assert console_errors == []


def test_four_bar_bpm_96_120_150_and_8bit_minor_harmony_e2e(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Regression for Dec 6 brief: 4-bar score at 96, 120, 150 BPM holds across MIDI/XML/MXL/ABC/WAV ringtone uploads,
    in-browser audio worker does not lock to 78 BPM, 8-bit chiptune preserves minor triads, and blob cleanup emits 0 errors."""
    import cmath

    pw_mod = pytest.importorskip("playwright.sync_api")
    expect, sync_playwright = pw_mod.expect, pw_mod.sync_playwright
    monkeypatch.delenv("FREE_RINGTONE_RIP_ENABLED", raising=False)
    monkeypatch.delenv("FREE_RINGTONE_RIP_URL", raising=False)

    client = TestClient(app)
    base_tpl = client.get("/api/templates/neo-soul-rhodes").json()["session"]

    midi_files: dict[int, Path] = {}
    wav_files: dict[int, Path] = {}
    for target_bpm in (96, 120, 150):
        sess = dict(base_tpl, bpm=target_bpm, bars=4)
        mid_res = client.post("/api/export/midi", json={"session": sess, "extension": ".midi"})
        assert mid_res.status_code == 200
        mp = tmp_path / f"four-bar-{target_bpm}.midi"
        mp.write_bytes(mid_res.content)
        midi_files[target_bpm] = mp

        # Main Studio MIDI import holds 96, 120, 150 BPM
        imp_res = client.post("/api/import", content=mid_res.content, headers={"X-File-Name": mp.name})
        assert imp_res.status_code == 200
        assert imp_res.json()["session"]["bpm"] == target_bpm

        wav_res = client.post("/api/export/wav", json={"session": sess})
        assert wav_res.status_code == 200
        wp = tmp_path / f"four-bar-{target_bpm}.wav"
        wp.write_bytes(wav_res.content)
        wav_files[target_bpm] = wp

    # MusicXML with <per-minute> only (no <sound tempo>), plus .mxl and ABC with trailing tempo text
    per_min_xml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>PerMinute 96</work-title></work>
  <part-list><score-part id="P1"><part-name>Lead</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>96</per-minute></metronome></direction-type></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration></note>
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration></note>
    </measure>
  </part>
</score-partwise>"""
    xml_path = tmp_path / "per-min-96.musicxml"
    xml_path.write_text(per_min_xml, encoding="utf-8")
    mxl_res = client.post("/api/export/mxl", json={"title": "PerMinute 96", "musicxml": per_min_xml})
    assert mxl_res.status_code == 200
    mxl_path = tmp_path / "per-min-96.mxl"
    mxl_path.write_bytes(mxl_res.content)

    abc_path = tmp_path / "moderato-150.abc"
    abc_path.write_text('X:1\nT:Moderato 150\nM:4/4\nL:1/4\nQ:1/4=150 "Allegro"\nK:C\nC E G c |\n', encoding="utf-8")

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        port = int(s.getsockname()[1])

    cfg = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(cfg)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.time() + 10.0
    while not server.started and time.time() < deadline:
        time.sleep(0.05)
    assert server.started

    console_errors: list[str] = []
    page_errors: list[str] = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1360, "height": 900})
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda exc: page_errors.append(str(exc)))

            page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
            page.click("#ms-retro-ringtone-open-top")
            expect(page.locator("#retro-ringtone-modal")).to_be_visible()

            # 1. MIDI upload path preserves 96, 120, and 150 BPM (never collapses to 120)
            for target_bpm in (96, 120, 150):
                page.set_input_files("#rt-local-file-input", str(midi_files[target_bpm]))
                expect(page.locator("#rt-status")).to_contain_text(f"{target_bpm} BPM")
                assert f"b={target_bpm}:" in page.locator("#rt-rtttl-code").input_value()

            # 2. MusicXML <per-minute>, compressed .mxl, and ABC with trailing tempo marking preserve BPM
            page.set_input_files("#rt-local-file-input", str(xml_path))
            expect(page.locator("#rt-status")).to_contain_text("96 BPM")
            page.set_input_files("#rt-local-file-input", str(mxl_path))
            expect(page.locator("#rt-status")).to_contain_text("96 BPM")
            page.set_input_files("#rt-local-file-input", str(abc_path))
            expect(page.locator("#rt-status")).to_contain_text("150 BPM")

            # 3. In-browser zero-upload WAV analysis does not lock to 78 BPM and tracks 96, 120, 150 BPM
            for target_bpm in (96, 120, 150):
                page.set_input_files("#rt-local-file-input", str(wav_files[target_bpm]))
                expect(page.locator("#rt-takes-grid article")).to_have_count(4, timeout=15000)
                st_txt = page.locator("#rt-status").text_content() or ""
                import re as _re
                m_bpm = _re.search(r"(\d+)\s*BPM", st_txt)
                assert m_bpm is not None, f"Missing BPM in status: {st_txt}"
                est_bpm = int(m_bpm.group(1))
                assert abs(est_bpm - target_bpm) <= 4, f"Expected ~{target_bpm} BPM on WAV upload, got {est_bpm} ({st_txt})"

            # 4. 8-bit chiptune preserves C-minor chord tones (step 1 = Eb4 311.1 Hz, never E4 329.6 Hz) and preset loudness stays balanced
            synth_diag = page.evaluate(
                """() => {
                  const R = window.EleMusicRetroRingtones;
                  const chordOnlyWin = {
                    start_s: 0,
                    duration_s: 1.5,
                    total_s: 1.5,
                    bpm: 120,
                    events: [
                      { start_s: 0.0, dur_s: 0.08, pitch: 72, velocity: 90, role: 'melody' },
                      { start_s: 0.1, dur_s: 0.08, pitch: 75, velocity: 90, role: 'melody' },
                      { start_s: 0.2, dur_s: 0.08, pitch: 79, velocity: 90, role: 'melody' },
                      { start_s: 0.0, dur_s: 1.4, pitch: 60, velocity: 68, role: 'chords' },
                      { start_s: 0.0, dur_s: 1.4, pitch: 63, velocity: 68, role: 'chords' },
                      { start_s: 0.0, dur_s: 1.4, pitch: 67, velocity: 68, role: 'chords' }
                    ]
                  };
                  const chordOut = R.renderPresetPcm16(chordOnlyWin, 'chiptune_8bit', false);
                  const chordLeft = new Array(chordOut.frames);
                  for (let i = 0; i < chordOut.frames; i++) chordLeft[i] = chordOut.pcm16[i * 2] / 32768;

                  const fullWin = {
                    start_s: 0,
                    duration_s: 2.0,
                    total_s: 2.0,
                    bpm: 120,
                    events: [
                      { start_s: 0.0, dur_s: 1.8, pitch: 72, velocity: 100, role: 'melody' },
                      { start_s: 0.0, dur_s: 1.8, pitch: 60, velocity: 68, role: 'chords' },
                      { start_s: 0.0, dur_s: 1.8, pitch: 63, velocity: 68, role: 'chords' },
                      { start_s: 0.0, dur_s: 1.8, pitch: 67, velocity: 68, role: 'chords' },
                      { start_s: 0.0, dur_s: 0.9, pitch: 36, velocity: 86, role: 'bass' }
                    ]
                  };
                  const presets = ['nokia_mono', 'flip_fm_poly', 'chiptune_8bit'];
                  const rmsDb = {};
                  for (const pid of presets) {
                    const out = R.renderPresetPcm16(fullWin, pid, true);
                    let sq = 0;
                    for (let i = 0; i < out.frames; i++) {
                      const s = out.pcm16[i * 2] / 32768;
                      sq += s * s;
                    }
                    rmsDb[pid] = 20 * Math.log10(Math.sqrt(sq / out.frames) + 1e-9);
                  }
                  return { rmsDb, chordLeft, sr: chordOut.sampleRate };
                }"""
            )
            sr = synth_diag["sr"]
            samples_c = synth_diag["chordLeft"]
            arp_frame = round(sr / 55)
            # Steps 0, 1, 2 (f_idx = 30, 31, 32 after 0.3s melody ends) must cycle exact C-minor triad [60, 63, 67]
            for f_idx, expected_midi in ((30, 60.0), (31, 63.0), (32, 67.0)):
                seg = samples_c[f_idx * arp_frame + 12:(f_idx + 1) * arp_frame - 12]
                crossings: list[float] = []
                for idx_s in range(len(seg) - 1):
                    if seg[idx_s] <= 0.0 < seg[idx_s + 1]:
                        crossings.append(idx_s + (-seg[idx_s]) / (seg[idx_s + 1] - seg[idx_s]))
                assert len(crossings) >= 3
                est_hz = (len(crossings) - 1) * sr / (crossings[-1] - crossings[0])
                est_midi = 69.0 + 12.0 * math.log2(est_hz / 440.0)
                assert abs(est_midi - expected_midi) < 0.25, (
                    f"Expected MIDI {expected_midi} on step {f_idx % 3}, got MIDI {est_midi:.2f} ({est_hz:.1f} Hz)"
                )

            rms_vals = list(synth_diag["rmsDb"].values())
            assert max(rms_vals) - min(rms_vals) <= 4.5, f"Preset loudness spread too wide: {synth_diag['rmsDb']}"

            browser.close()
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)

    assert page_errors == []
    assert console_errors == []


def test_adversarial_security_rate_limit_and_header_hardening(monkeypatch: pytest.MonkeyPatch) -> None:
    """Covers adversarial review findings: CF-Connecting-IP spoofing, Origin: null, HF Space wildcard CORS,
    NaN/Inf window bounds, oversized Content-Length, non-ASCII/dash filenames, HTTPS remote URL, and global quota refund."""
    monkeypatch.setenv("FREE_RINGTONE_RIP_URL", "https://clean-rip.example.com/rip")
    monkeypatch.setenv("FREE_RINGTONE_RIP_TOKEN", "test-token")
    monkeypatch.setenv("FREE_RINGTONE_RIP_HOURLY_PER_IP", "2")
    monkeypatch.setenv("FREE_RINGTONE_RIP_DAILY_CAP", "2")
    RR.reset_rate_limiter()

    seen_headers: list[dict] = []
    should_fail = {"flag": False}

    class FakeResp:
        @property
        def status_code(self) -> int:
            return 400 if should_fail["flag"] else 200

        def json(self):
            return {
                "ok": True,
                "title": "Unicode Safe",
                "bpm": 120,
                "meter": [4, 4],
                "key": "Db",
                "start_s": 0.0,
                "duration_s": 16.0,
                "total_s": 32.0,
                "hooks": [],
                "events": [{"start_s": 0.0, "dur_s": 0.5, "pitch": 61, "velocity": 100, "role": "melody"}],
                "counts": {"melody": 1, "chords": 0, "bass": 0, "drums": 0},
                "session": {
                    "title": "Unicode Safe",
                    "bpm": 120,
                    "meter": "4/4",
                    "bars": 4,
                    "key": "Db",
                    "tracks": {
                        "lead": {"patch": "synth", "notes": [{"midi": 61, "onset_q": 0.0, "dur_q": 1.0, "velocity": 100}]},
                        "chords": {"patch": "pad", "notes": []},
                        "bass": {"patch": "electric_bass", "notes": []},
                        "perc": {"patch": "studio_perc", "notes": []},
                    },
                },
                "receipt": {
                    "engine": RR.ENGINE_ID,
                    "clean_room": True,
                    "encumbered_dependencies": False,
                    "sheetsage2": False,
                    "encumbered_632m": False,
                },
            }

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, *, content, headers):
            seen_headers.append(dict(headers))
            return FakeResp()

    monkeypatch.setattr(RR.httpx, "Client", FakeClient)
    client = TestClient(app)

    # 1. Cross-site Origin: null, Sec-Fetch-Site: cross-site, and spoofed third-party elemusic-fan.hf.space refused
    assert client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"Host": "elemusic.studio", "Origin": "null"}).status_code == 403
    assert client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"Host": "elemusic.studio", "Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert client.post(
        "/api/ringtone/transcribe",
        content=b"RIFF....WAVE",
        headers={"Host": "elemusic.studio", "Origin": "https://elemusic-fan-evil.hf.space"},
    ).status_code == 403

    # 2. NaN/Inf window rejected with 400 bad_window before touching quota, and >25 MB Content-Length rejected with 413
    assert client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Start-Sec": "nan"}).status_code == 400
    assert client.post("/api/ringtone/transcribe", content=b"RIFF....WAVE", headers={"X-Duration-Sec": "inf"}).status_code == 400
    assert client.post(
        "/api/ringtone/transcribe",
        content=b"x",
        headers={"Content-Length": str(RR.MAX_RINGTONE_AUDIO_BYTES + 10)},
    ).status_code == 413

    # 3. 400 upstream decode error refunds global 24h GPU cap so other IPs are not locked out
    should_fail["flag"] = True
    bad_r = client.post("/api/ringtone/transcribe", content=b"junk", headers={"X-Forwarded-For": "198.51.100.50"})
    assert bad_r.status_code == 400
    should_fail["flag"] = False

    # 4. Non-ASCII + leading-dash filename encodes cleanly and preserves Db key & synth patch; rotating CF-Connecting-IP cannot bypass per-IP cap
    from urllib.parse import quote
    ok1 = client.post(
        "/api/ringtone/transcribe",
        content=b"RIFF....WAVE",
        headers={
            "X-Forwarded-For": "198.51.100.10",
            "CF-Connecting-IP": "1.1.1.1",
            "X-File-Name": quote("--auto-hook-曲.mp3"),
        },
    )
    assert ok1.status_code == 200
    assert ok1.json()["session"]["key"] == "Db"
    assert ok1.json()["session"]["tracks"]["lead"]["patch"] == "synth"
    assert "%E6%9B%B2" in seen_headers[-1]["X-File-Name"]

    ok2 = client.post(
        "/api/ringtone/transcribe",
        content=b"RIFF....WAVE",
        headers={"X-Forwarded-For": "198.51.100.10", "CF-Connecting-IP": "2.2.2.2"},
    )
    assert ok2.status_code == 200

    blocked_spoof = client.post(
        "/api/ringtone/transcribe",
        content=b"RIFF....WAVE",
        headers={"X-Forwarded-For": "198.51.100.10", "CF-Connecting-IP": "3.3.3.3"},
    )
    assert blocked_spoof.status_code == 429

    # 5. Non-HTTPS remote URL and non-clean boolean receipt flags refused
    with pytest.raises(ValueError):
        RR._validate_remote_url("http://evil.example.com/rip")
    with pytest.raises(ValueError):
        RR._verify_clean_receipt({"ok": True, "receipt": {"clean_room": True, "encumbered_dependencies": False, "sheetsage2": False, "extra_encumbered": True}})

    RR.reset_rate_limiter()


def test_ringtone_upload_is_per_recording_and_can_be_cancelled(monkeypatch, tmp_path):
    """The fallback uses the browser. Selecting another original never inherits an earlier approval."""
    from playwright.sync_api import expect, sync_playwright
    from test_playwright_e2e import _free_port

    monkeypatch.setattr(RR, "capability_info", lambda: {"available": True})
    fixture = _synth_test_wav(tmp_path / "first-tune.wav")
    raw = fixture.read_bytes()
    port = _free_port()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started and time.monotonic() < deadline:
            time.sleep(.05)
        assert server.started
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page()
            # Intercept the exact request before any bytes leave the browser. Retain only safe fixture facts.
            page.add_init_script("""(() => {
                window.__ripCalls = [];
                const original = window.fetch.bind(window);
                window.fetch = (url, opt) => {
                    if (!String(url).endsWith('/api/ringtone/transcribe')) return original(url, opt);
                    const record = {name:decodeURIComponent(opt.headers['X-File-Name']),len:opt.body.byteLength, aborted:false};
                    window.__ripCalls.push(record);
                    return new Promise((resolve,reject) => opt.signal.addEventListener('abort', () => {
                        record.aborted=true; reject(new DOMException('cancelled','AbortError'));
                    }, {once:true}));
                };
            })()""")
            page.goto(f"http://127.0.0.1:{port}/")
            page.locator("#ms-retro-ringtone-open-top").click()
            consent = page.locator("#rt-clean-rip-chk")
            expect(consent).not_to_be_checked()
            expect(consent).to_be_disabled()
            for ix, name in enumerate(("first-tune.wav", "second-tune.wav")):
                page.set_input_files("#rt-local-file-input", {"name": name, "mimeType":"audio/wav", "buffer":raw})
                expect(consent).to_be_enabled()
                expect(consent).not_to_be_checked()
                expect(page.locator("#rt-takes-grid article")).to_have_count(4, timeout=60000)
                assert len(page.evaluate("window.__ripCalls")) == ix
                consent.check()
                page.wait_for_function("n => window.__ripCalls.length === n", arg=ix+1)
                assert page.evaluate("window.__ripCalls.at(-1)") == {"name":name,"len":len(raw),"aborted":False}
                if ix == 0:
                    consent.uncheck()
                    expect(page.locator("#rt-status")).to_contain_text("after a server request", timeout=60000)
                else:
                    page.keyboard.press("Escape")
                page.wait_for_function("() => window.__ripCalls.at(-1).aborted")
            browser.close()
    finally:
        server.should_exit = True
        thread.join(timeout=5)
