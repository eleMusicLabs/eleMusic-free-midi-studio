"""Security headers, strict CSP, canonical host redirect, and bounded IP rate limiting."""
from __future__ import annotations

from collections import deque
import os
import threading
import time
from urllib.parse import urlsplit

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse, RedirectResponse

CSP_POLICY = "; ".join([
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
    "frame-ancestors 'none'",
])

PERMISSIONS_POLICY = "camera=(), geolocation=(), payment=(), usb=(), microphone=(self), midi=(self)"


def canonical_origin() -> str:
    return os.environ.get("CANONICAL_ORIGIN", "https://elemusic.studio").rstrip("/")


class RateLimiter:
    """In-memory sliding-window per-IP rate limiter for API mutations."""

    def __init__(self, max_requests: int = 90, window_seconds: float = 60.0) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, ip: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            if len(self._hits) > 4096:
                stale = [k for k, q in self._hits.items() if not q or q[-1] < cutoff]
                for k in stale:
                    self._hits.pop(k, None)
            q = self._hits.setdefault(ip, deque())
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                return False
            q.append(now)
            return True


api_limiter = RateLimiter(max_requests=90, window_seconds=60.0)


def client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()[:64] or "unknown"
    return (request.client.host if request.client else "unknown")[:64]


class SecurityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0].strip().lower()
        proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "http").split(",")[0].strip().lower()

        # Canonicalize www.elemusic.studio -> https://elemusic.studio
        if host == "www.elemusic.studio":
            target = f"https://elemusic.studio{request.url.path}"
            if request.url.query:
                target += f"?{request.url.query}"
            return RedirectResponse(url=target, status_code=301)

        if request.method == "POST" and request.url.path.startswith("/api/"):
            if not api_limiter.allow(client_ip(request)):
                return JSONResponse(
                    {"ok": False, "error": "rate_limited", "message": "Too many requests. Please wait a moment and try again."},
                    status_code=429,
                )
            origin = request.headers.get("origin", "").strip()
            if origin and origin != "null":
                parsed_origin = urlsplit(origin)
                origin_host = (parsed_origin.hostname or "").lower()
                if origin_host and host and origin_host != host and origin_host not in ("elemusic.studio", "localhost", "127.0.0.1"):
                    return JSONResponse(
                        {"ok": False, "error": "origin_refused", "message": "Cross-origin POST requests are not allowed."},
                        status_code=403,
                    )

        response = await call_next(request)
        response.headers.setdefault("Content-Security-Policy", CSP_POLICY)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", PERMISSIONS_POLICY)
        if proto == "https" or host.endswith("elemusic.studio"):
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload")
        return response
