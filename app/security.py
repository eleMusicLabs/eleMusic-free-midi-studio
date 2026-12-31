"""Security headers, strict CSP, canonical host redirect, and bounded IP rate limiting."""
from __future__ import annotations

from collections import OrderedDict, deque
import os
import threading
import time
from urllib.parse import urlsplit

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, RedirectResponse

CSP_BASE_DIRECTIVES = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
]

CSP_POLICY = "; ".join([*CSP_BASE_DIRECTIVES, "frame-ancestors 'none'"])
CSP_HF_SPACE_POLICY = "; ".join([
    *CSP_BASE_DIRECTIVES,
    "frame-ancestors 'self' https://huggingface.co https://*.hf.space",
])

PERMISSIONS_POLICY = "camera=(), geolocation=(), payment=(), usb=(), microphone=(self), midi=(self)"


def canonical_origin() -> str:
    return os.environ.get("CANONICAL_ORIGIN", "https://elemusic.studio").rstrip("/")


class RateLimiter:
    """Bounded LRU in-memory sliding-window per-IP rate limiter for API mutations."""

    def __init__(self, max_requests: int = 120, window_seconds: float = 60.0, max_keys: int = 4096) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = threading.Lock()

    def allow(self, ip: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits.get(ip)
            if q is None:
                while len(self._hits) >= self.max_keys:
                    self._hits.popitem(last=False)
                q = deque()
                self._hits[ip] = q
            else:
                self._hits.move_to_end(ip)
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True


api_limiter = RateLimiter(max_requests=120, window_seconds=60.0)


def _extract_host(raw_host: str) -> str:
    first = (raw_host or "").split(",")[0].strip()
    if not first:
        return ""
    try:
        return (urlsplit(f"//{first}").hostname or "").lower()
    except ValueError:
        return first.split(":")[0].strip().lower()


TRUSTED_HF_SPACE_HOSTS = frozenset({
    "elemusic-elemusic-free-midi-studio.hf.space",
    "elemusic-elemusic-free-midi-studio.static.hf.space",
    "elemusiclabs-elemusic-free-midi-studio.hf.space",
    "elemusiclabs-elemusic-free-midi-studio.static.hf.space",
})


# Only the public editor calls these endpoints. Academy credentials are never
# requested, and no wildcard, subdomain or arbitrary port is trusted.
ACADEMY_EDITOR_ROUTES = frozenset({
    "/api/import", "/api/export/midi", "/api/export/mxl", "/api/export/abc",
    "/api/score/clean", "/api/share", "/api/ringtone/transcribe",
})


def client_ip(request: Request) -> str:
    if os.environ.get("TRUST_CF_CONNECTING_IP", "").strip() == "1" and request.headers.get("cf-ray", "").strip():
        cf_ip = request.headers.get("cf-connecting-ip", "").strip()
        if cf_ip:
            return cf_ip[:64]
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        if parts:
            return parts[-1][:64]
    return (request.client.host if request.client else "unknown")[:64]


def _is_trusted_hf_space_host(hostname: str) -> bool:
    return (hostname or "").lower() in TRUSTED_HF_SPACE_HOSTS


class SecurityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        host = _extract_host(request.headers.get("x-forwarded-host") or request.headers.get("host") or "")
        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "http").split(",")[0].strip().lower()
        origin = request.headers.get("origin", "").strip()
        try:
            origin_host = (urlsplit(origin).hostname or "").lower() if origin and origin != "null" else ""
        except ValueError:
            origin_host = ""
        trusted_editor = (
            origin == "https://eletheory.com" and request.url.path in ACADEMY_EDITOR_ROUTES
        ) or (
            request.url.path.startswith("/api/") and _is_trusted_hf_space_host(origin_host)
            and origin == "https://" + origin_host
        )

        # Canonicalize www.elemusic.studio -> https://elemusic.studio
        if host == "www.elemusic.studio":
            target = f"https://elemusic.studio{request.url.path}"
            if request.url.query:
                target += f"?{request.url.query}"
            return RedirectResponse(url=target, status_code=301)

        if request.method == "OPTIONS" and trusted_editor:
            preflight = Response(status_code=204)
            preflight.headers["Access-Control-Allow-Origin"] = f"https://{origin_host}"
            preflight.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            preflight.headers["Access-Control-Allow-Headers"] = "Content-Type, X-File-Name"
            if request.url.path == "/api/ringtone/transcribe":
                preflight.headers["Access-Control-Allow-Headers"] += ", X-Start-Sec, X-Duration-Sec, X-Auto-Hook"
            if request.url.path == "/api/import":
                preflight.headers["Access-Control-Allow-Headers"] += ", X-Practice-Parts"
            preflight.headers["Access-Control-Max-Age"] = "86400"
            preflight.headers["Vary"] = "Origin"
            return preflight

        if request.method == "POST" and request.url.path.startswith("/api/"):
            if not api_limiter.allow(client_ip(request)):
                return JSONResponse(
                    {"ok": False, "error": "rate_limited", "message": "Too many requests. Please wait a moment and try again."},
                    status_code=429,
                )
            sec_fetch_site = request.headers.get("sec-fetch-site", "").strip().lower()
            if origin == "null" or (sec_fetch_site == "cross-site" and not trusted_editor):
                return JSONResponse(
                    {"ok": False, "error": "origin_refused", "message": "Cross-origin POST requests are not allowed."},
                    status_code=403,
                )
            if origin:
                canon_host = (urlsplit(canonical_origin()).hostname or "elemusic.studio").lower()
                allowed_hosts = {host, canon_host}
                if host in ("localhost", "127.0.0.1", "::1", "testserver"):
                    allowed_hosts.update({"localhost", "127.0.0.1", "::1", "testserver"})
                if (not origin_host) or (host and origin_host not in allowed_hosts and not trusted_editor):
                    return JSONResponse(
                        {"ok": False, "error": "origin_refused", "message": "Cross-origin POST requests are not allowed."},
                        status_code=403,
                    )

        is_hf_space = host.endswith(".hf.space") or bool(os.environ.get("SPACE_ID"))
        response = await call_next(request)
        if trusted_editor:
            response.headers["Access-Control-Allow-Origin"] = f"https://{origin_host}"
            response.headers["Vary"] = "Origin"
        if is_hf_space:
            response.headers.setdefault("Content-Security-Policy", CSP_HF_SPACE_POLICY)
            response.headers.setdefault("X-Robots-Tag", "noindex")
        else:
            response.headers.setdefault("Content-Security-Policy", CSP_POLICY)
            response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        # The URL itself grants access. Avoid caching copies or passing the
        # path to subresources and external destinations after sharing.
        if request.url.path == "/api/share" or request.url.path.startswith(("/api/share/", "/s/")):
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["X-Robots-Tag"] = "noindex"
        elif request.url.path == "/":
            # The editor can switch to a share URL with history.replaceState.
            response.headers["Referrer-Policy"] = "no-referrer"
        else:
            response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.url.path == "/api/ringtone/transcribe":
            response.headers["Cache-Control"] = "private, no-store"
        response.headers.setdefault("Permissions-Policy", PERMISSIONS_POLICY)
        if proto == "https" or host.endswith("elemusic.studio"):
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload")
        return response
