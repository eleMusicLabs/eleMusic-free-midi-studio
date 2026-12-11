"""Clean-room MP3/WAV ringtone transcription bridge for eleMusic Free MIDI Studio.

Enabled opt-in via `FREE_RINGTONE_RIP_ENABLED=1` (local clean-room worker) or `FREE_RINGTONE_RIP_URL`
(remote clean-room worker). Paid Create/Studio ("Beethoven") remains on its own separate transcriber.
When disabled (default static mode), Free MIDI Studio performs zero server audio uploads.
"""
from __future__ import annotations

import collections
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
from typing import Any
from urllib.parse import quote, urlsplit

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


class UpstreamRipError(RuntimeError):
    """Raised when the remote clean-room worker cannot be reached or times out."""


def reset_rate_limiter() -> None:
    with _RATE_LOCK:
        _IP_TIMESTAMPS.clear()
        _GLOBAL_TIMESTAMPS.clear()


def _caps() -> tuple[int, int]:
    hourly_cap = max(1, int(os.environ.get("FREE_RINGTONE_RIP_HOURLY_PER_IP", str(DEFAULT_HOURLY_PER_IP)) or DEFAULT_HOURLY_PER_IP))
    daily_cap = max(1, int(os.environ.get("FREE_RINGTONE_RIP_DAILY_CAP", str(DEFAULT_DAILY_GLOBAL_CAP)) or DEFAULT_DAILY_GLOBAL_CAP))
    return hourly_cap, daily_cap


def check_rate_limit(client_ip: str, *, now: float | None = None) -> None:
    """Read-only preflight check before buffering an upload stream."""
    ts = time.monotonic() if now is None else float(now)
    ip_key = (client_ip or "unknown").strip()[:128] or "unknown"
    hourly_cap, daily_cap = _caps()
    with _RATE_LOCK:
        cutoff_day = ts - 86400.0
        while _GLOBAL_TIMESTAMPS and _GLOBAL_TIMESTAMPS[0] <= cutoff_day:
            _GLOBAL_TIMESTAMPS.popleft()
        if len(_GLOBAL_TIMESTAMPS) >= daily_cap:
            raise RateLimitExceeded("Daily server ringtone rip allowance reached; falling back to local browser analysis.")
        dq = _IP_TIMESTAMPS.get(ip_key)
        if dq is not None:
            cutoff_hour = ts - 3600.0
            while dq and dq[0] <= cutoff_hour:
                dq.popleft()
            if len(dq) >= hourly_cap:
                raise RateLimitExceeded("Hourly ringtone rip limit reached for this connection; falling back to local browser analysis.")


def check_and_record_rate_limit(client_ip: str, *, now: float | None = None) -> float:
    """Bounded per-IP (hourly) and global (24h) sliding-window circuit breaker for public cloud spend."""
    ts = time.monotonic() if now is None else float(now)
    ip_key = (client_ip or "unknown").strip()[:128] or "unknown"
    hourly_cap, daily_cap = _caps()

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
    return ts


def refund_global_rate_limit_hit(recorded_ts: float | None = None) -> None:
    """Refund global 24h GPU spend quota when an invalid payload fails validation before completing a rip,
    while keeping the caller's per-IP hourly counter incremented to deter bad-payload floods."""
    with _RATE_LOCK:
        if not _GLOBAL_TIMESTAMPS:
            return
        if recorded_ts is not None:
            try:
                _GLOBAL_TIMESTAMPS.remove(recorded_ts)
                return
            except ValueError:
                pass
        _GLOBAL_TIMESTAMPS.pop()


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


def _validate_remote_url(url: str) -> str:
    parsed = urlsplit(url)
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    if scheme == "https" and host:
        return url
    if scheme == "http" and host in {"127.0.0.1", "localhost", "::1"}:
        return url
    raise ValueError("FREE_RINGTONE_RIP_URL must use https:// (or http://localhost for local testing).")


def _verify_clean_receipt(doc: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(doc, dict) or not doc.get("ok"):
        raise ValueError((doc or {}).get("message") or "Clean-room ringtone transcription failed.")
    receipt = doc.get("receipt")
    if not isinstance(receipt, dict):
        raise ValueError("Missing provenance receipt from ringtone transcriber.")
    if receipt.get("clean_room") is not True or receipt.get("encumbered_dependencies") is not False:
        raise ValueError("Refused non-clean-room transcription receipt in Free MIDI Studio.")
    if receipt.get("sheetsage2") is not False or receipt.get("encumbered_632m", False) is not False:
        raise ValueError("Refused encumbered transcription receipt in Free MIDI Studio.")
    allowed_true_flags = {"clean_room", "cached", "doubled_half_tempo"}
    for key, val in receipt.items():
        if isinstance(val, bool) and key not in allowed_true_flags and val is not False:
            raise ValueError(f"Refused non-clean-room flag ({key}) in transcription receipt.")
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
    f_start = float(0.0 if start_s is None else start_s)
    f_dur = float(24.0 if duration_s is None else duration_s)
    if not (math.isfinite(f_start) and math.isfinite(f_dur)) or f_start < 0.0 or f_dur <= 0.0:
        raise ValueError("Start and duration must be finite non-negative numbers.")
    cap = capability_info()
    if not cap.get("available"):
        raise PermissionError("Clean-room server ringtone transcription is not enabled on this instance.")

    cleaned_name = re.sub(r"[\x00-\x1f\x7f]+", "", str(filename or "upload.mp3")).strip() or "upload.mp3"
    safe_name = Path(cleaned_name).name or "upload.mp3"
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        ext = ".wav" if (raw[:4] == b"RIFF" and raw[8:12] == b"WAVE") else ".mp3"
    title = (Path(safe_name).stem or "Ringtone").strip()[:80] or "Ringtone"
    clamped_start = max(0.0, min(600.0, f_start))
    clamped_dur = max(4.0, min(29.0, f_dur))

    remote_url = os.environ.get("FREE_RINGTONE_RIP_URL", "").strip()
    if remote_url:
        _validate_remote_url(remote_url)
    from .ringtone_pcm import read_isolated_pcm
    fast = read_isolated_pcm(
        raw, title=title, start_s=clamped_start, duration_s=clamped_dur, auto_hook=auto_hook
    )
    if fast is not None:
        return _verify_clean_receipt(fast)
    if remote_url:
        validated_url = _validate_remote_url(remote_url)
        headers = {
            "X-File-Name": quote(safe_name, safe="._-"),
            "X-Start-Sec": str(clamped_start),
            "X-Duration-Sec": str(clamped_dur),
            "X-Auto-Hook": "1" if auto_hook else "0",
        }
        tok = os.environ.get("FREE_RINGTONE_RIP_TOKEN", "").strip()
        if tok:
            headers["Authorization"] = f"Bearer {tok}"
        try:
            with httpx.Client(timeout=125.0) as client:
                resp = client.post(validated_url, content=raw, headers=headers)
        except httpx.HTTPError as exc:
            raise UpstreamRipError("Remote clean-room ringtone worker is temporarily unreachable.") from exc
        if resp.status_code >= 500:
            raise UpstreamRipError(f"Remote ringtone worker returned HTTP {resp.status_code}.")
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
            f"--audio={in_path}",
            f"--start={clamped_start:.3f}",
            f"--duration={clamped_dur:.3f}",
            f"--title={title}",
            f"--out={out_path}",
        ]
        if auto_hook:
            cmd.append("--auto-hook")
        env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin:/usr/sbin:/sbin"),
            "HOME": os.environ.get("HOME", str(Path.home())),
            "PYTHONPATH": str(src),
            "PYTHONDONTWRITEBYTECODE": "1",
            "HF_HUB_OFFLINE": "1",
            "TRANSFORMERS_OFFLINE": "1",
            "ORT_DISABLE_TELEMETRY": "1",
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
