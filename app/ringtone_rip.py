"""Clean-room MP3/WAV ringtone transcription bridge for eleMusic Free MIDI Studio.

Enabled opt-in via `FREE_RINGTONE_RIP_ENABLED=1` (local clean-room worker) or `FREE_RINGTONE_RIP_URL`
(remote clean-room worker). Paid Create/Studio ("Beethoven") remains on its own separate transcriber.
When disabled (default static mode), Free MIDI Studio performs zero server audio uploads.
"""
from __future__ import annotations

import collections
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
from typing import Any

import httpx

ENGINE_ID = "elemusic-clean-ringtone-rip-v1"
MAX_RINGTONE_AUDIO_BYTES = 25 * 1024 * 1024
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac", ".webm"}
DEFAULT_HOURLY_PER_IP = 10
DEFAULT_DAILY_GLOBAL_CAP = 250

_RATE_LOCK = threading.Lock()
_IP_TIMESTAMPS: dict[str, collections.deque[float]] = {}
_GLOBAL_TIMESTAMPS: collections.deque[float] = collections.deque()


class RateLimitExceeded(PermissionError):
    """Raised when per-IP hourly or global daily clean-room rip cap is reached."""


def reset_rate_limiter() -> None:
    with _RATE_LOCK:
        _IP_TIMESTAMPS.clear()
        _GLOBAL_TIMESTAMPS.clear()


def check_and_record_rate_limit(client_ip: str, *, now: float | None = None) -> None:
    """Bounded per-IP (hourly) and global (24h) sliding-window circuit breaker for public cloud spend."""
    ts = time.monotonic() if now is None else float(now)
    ip_key = (client_ip or "unknown").strip()[:128] or "unknown"
    hourly_cap = max(1, int(os.environ.get("FREE_RINGTONE_RIP_HOURLY_PER_IP", str(DEFAULT_HOURLY_PER_IP)) or DEFAULT_HOURLY_PER_IP))
    daily_cap = max(1, int(os.environ.get("FREE_RINGTONE_RIP_DAILY_CAP", str(DEFAULT_DAILY_GLOBAL_CAP)) or DEFAULT_DAILY_GLOBAL_CAP))

    with _RATE_LOCK:
        cutoff_day = ts - 86400.0
        while _GLOBAL_TIMESTAMPS and _GLOBAL_TIMESTAMPS[0] <= cutoff_day:
            _GLOBAL_TIMESTAMPS.popleft()
        if len(_GLOBAL_TIMESTAMPS) >= daily_cap:
            raise RateLimitExceeded("Daily server ringtone rip allowance reached; falling back to local browser analysis.")

        dq = _IP_TIMESTAMPS.get(ip_key)
        if dq is None:
            dq = collections.deque()
            _IP_TIMESTAMPS[ip_key] = dq
        cutoff_hour = ts - 3600.0
        while dq and dq[0] <= cutoff_hour:
            dq.popleft()
        if len(dq) >= hourly_cap:
            raise RateLimitExceeded("Hourly ringtone rip limit reached for this connection; falling back to local browser analysis.")

        dq.append(ts)
        _GLOBAL_TIMESTAMPS.append(ts)
        if len(_IP_TIMESTAMPS) > 4096:
            stale = [k for k, q in _IP_TIMESTAMPS.items() if not q or q[-1] <= cutoff_hour]
            for k in stale:
                _IP_TIMESTAMPS.pop(k, None)


def _default_labs_home() -> Path:
    env_home = os.environ.get("ELEMUSIC_LABS_HOME", "").strip()
    if env_home:
        return Path(env_home).expanduser().resolve()
    return (Path.home() / "Data" / "elemusic-labs").resolve()


def _default_worker_python() -> Path:
    custom = os.environ.get("FREE_RINGTONE_RIP_PYTHON", "").strip()
    if custom:
        return Path(custom).expanduser().resolve()
    return _default_labs_home() / "venvs" / "cover-analysis" / "bin" / "python"


def _fallback_labs_src() -> Path:
    custom = os.environ.get("FREE_RINGTONE_RIP_LABS_SRC", "").strip()
    if custom:
        return Path(custom).expanduser().resolve()
    p1 = (Path(__file__).resolve().parents[2] / "elemusic-labs" / "labs" / "src").resolve()
    if (p1 / "elemusic_labs" / "ee" / "free_ringtone_rip.py").is_file():
        return p1
    return (Path.home() / "Developer" / "GitHub" / "elemusic-labs" / "labs" / "src").resolve()


def is_enabled() -> bool:
    if os.environ.get("FREE_RINGTONE_RIP_URL", "").strip():
        return True
    flag = os.environ.get("FREE_RINGTONE_RIP_ENABLED", "").strip().lower()
    return flag in {"1", "true", "yes", "on"}


def capability_info() -> dict[str, Any]:
    if not is_enabled():
        return {
            "available": False,
            "engine": "browser-dsp",
            "clean_room": True,
        }
    remote_url = os.environ.get("FREE_RINGTONE_RIP_URL", "").strip()
    if remote_url:
        return {
            "available": True,
            "mode": "remote-clean-room",
            "engine": ENGINE_ID,
            "clean_room": True,
        }
    py = _default_worker_python()
    src = _fallback_labs_src()
    ok = py.is_file() and (src / "elemusic_labs" / "ee" / "free_ringtone_rip.py").is_file()
    return {
        "available": bool(ok),
        "mode": "local-clean-room" if ok else "unavailable",
        "engine": ENGINE_ID if ok else "browser-dsp",
        "clean_room": True,
    }


def _verify_clean_receipt(doc: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(doc, dict) or not doc.get("ok"):
        raise ValueError((doc or {}).get("message") or "Clean-room ringtone transcription failed.")
    receipt = doc.get("receipt")
    if not isinstance(receipt, dict):
        raise ValueError("Missing provenance receipt from ringtone transcriber.")
    if receipt.get("clean_room") is not True or receipt.get("encumbered_dependencies") is not False:
        raise ValueError("Refused non-clean-room transcription receipt in Free MIDI Studio.")
    if receipt.get("sheetsage2") is not False:
        raise ValueError("Refused encumbered transcription receipt in Free MIDI Studio.")
    return doc


def transcribe_audio_bytes(
    raw: bytes,
    *,
    filename: str = "upload.mp3",
    start_s: float = 0.0,
    duration_s: float = 24.0,
    auto_hook: bool = False,
) -> dict[str, Any]:
    if not raw:
        raise ValueError("Uploaded audio file is empty.")
    if len(raw) > MAX_RINGTONE_AUDIO_BYTES:
        raise ValueError("Choose an audio file up to 25 MB.")
    cap = capability_info()
    if not cap.get("available"):
        raise PermissionError("Clean-room server ringtone transcription is not enabled on this instance.")

    safe_name = Path(filename or "upload.mp3").name
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        ext = ".wav" if (raw[:4] == b"RIFF" and raw[8:12] == b"WAVE") else ".mp3"
    title = (Path(safe_name).stem or "Ringtone").strip()[:80]
    clamped_start = max(0.0, min(600.0, float(start_s or 0.0)))
    clamped_dur = max(4.0, min(29.0, float(duration_s or 24.0)))

    remote_url = os.environ.get("FREE_RINGTONE_RIP_URL", "").strip()
    if remote_url:
        headers = {
            "X-File-Name": safe_name,
            "X-Start-Sec": str(clamped_start),
            "X-Duration-Sec": str(clamped_dur),
            "X-Auto-Hook": "1" if auto_hook else "0",
        }
        tok = os.environ.get("FREE_RINGTONE_RIP_TOKEN", "").strip()
        if tok:
            headers["Authorization"] = f"Bearer {tok}"
        with httpx.Client(timeout=90.0) as client:
            resp = client.post(remote_url, content=raw, headers=headers)
        if resp.status_code != 200:
            raise ValueError(f"Remote ringtone worker returned HTTP {resp.status_code}.")
        return _verify_clean_receipt(resp.json())

    py = _default_worker_python()
    src = _fallback_labs_src()
    with tempfile.TemporaryDirectory(prefix="free-rt-rip-") as tmpd:
        in_path = Path(tmpd) / f"input{ext}"
        out_path = Path(tmpd) / "result.json"
        in_path.write_bytes(raw)
        cmd = [
            str(py),
            "-m",
            "elemusic_labs.ee.free_ringtone_rip",
            "--audio",
            str(in_path),
            "--start",
            f"{clamped_start:.3f}",
            "--duration",
            f"{clamped_dur:.3f}",
            "--title",
            title,
            "--out",
            str(out_path),
        ]
        if auto_hook:
            cmd.append("--auto-hook")
        env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin:/usr/sbin:/sbin"),
            "HOME": os.environ.get("HOME", str(Path.home())),
            "PYTHONPATH": str(src),
            "PYTHONDONTWRITEBYTECODE": "1",
            "OMP_NUM_THREADS": "2",
            "MKL_NUM_THREADS": "2",
        }
        if os.environ.get("ELEMUSIC_LABS_HOME"):
            env["ELEMUSIC_LABS_HOME"] = os.environ["ELEMUSIC_LABS_HOME"]
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=120)
        if proc.returncode != 0 or not out_path.is_file():
            err_tail = (proc.stderr or proc.stdout or "worker exited non-zero").strip().splitlines()[-1:]
            raise ValueError(f"Clean-room ringtone rip failed: {err_tail[0] if err_tail else 'unknown error'}")
        doc = json.loads(out_path.read_text())
        return _verify_clean_receipt(doc)
