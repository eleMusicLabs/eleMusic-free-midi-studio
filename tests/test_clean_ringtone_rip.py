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
from playwright.sync_api import expect, sync_playwright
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
    monkeypatch.setenv("FREE_RINGTONE_RIP_URL", "https://elemusic-rnd--labs-free-ringtone-rip-web.modal.run/rip")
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
            assert page.locator("#rt-clean-rip-chk").is_checked()

            page.set_input_files("#rt-local-file-input", str(wav_path))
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
