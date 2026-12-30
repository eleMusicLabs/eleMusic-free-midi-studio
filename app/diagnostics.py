"""Anonymous Studio failures. Never give the SDK an exception, request or user scope."""
from __future__ import annotations

import atexit
import logging
import os
from pathlib import Path
import re
import time

from . import __version__, security

_COMPONENTS = {"server", "browser"}
_ASSETS = {"editor", "practice", "score", "sheet", "ringtone", "navigation", "page"}
_KINDS = {"script", "resource", "promise"}
_APP = Path(__file__).resolve().parent
# Keep anonymous client traffic from exhausting the budget for server errors.
_budgets = {name: security.RateLimiter(12, 60) for name in _COMPONENTS}
_cooldown = security.RateLimiter(1, 60, 256)
browser_limit = security.RateLimiter(5, 60)


def _safe_event(event, hint):
    # Drop SDK-added thread snapshots and request context, even if SDK defaults change.
    return {k: event[k] for k in ("event_id", "timestamp", "platform", "environment", "release",
                                          "message", "level", "tags", "fingerprint", "exception", "extra") if k in event}


def _configure():
    dsn = os.environ.get("SENTRY_DSN", "").strip()
    if not dsn:
        return None
    try:
        from sentry_sdk import Client

        revision = os.environ.get("SENTRY_RELEASE") or os.environ.get("RENDER_GIT_COMMIT") or __version__
        if not re.fullmatch(r"[a-zA-Z0-9@._+-]{1,100}", revision):
            revision = __version__
        environment = os.environ.get("SENTRY_ENVIRONMENT") or ("production" if os.getenv("RENDER") else "development")
        if not re.fullmatch("[a-zA-Z0-9_-]{1,40}", environment):
            environment = "unknown"
        # Isolate this client from all SDK enrichment (including logging,
        # framework handlers, breadcrumbs, tracing and host identifiers).
        client = Client(
            dsn=dsn, environment=environment, release=revision, server_name="studio",
            default_integrations=False, auto_enabling_integrations=False,
            attach_stacktrace=False, before_send=_safe_event,
            auto_session_tracking=False, send_client_reports=False, max_breadcrumbs=0,
            max_request_body_size="never", transport_queue_size=24, shutdown_timeout=2,
        )
        atexit.register(client.close)
        return client
    except Exception:
        logging.getLogger(__name__).warning("Studio diagnostics unavailable")
        return None


client = _configure()


def _frames(error: Exception) -> list[dict]:
    # Only code locations in our own modules. No locals, source, paths or error text.
    frames = []
    tb = error.__traceback__
    while tb:
        code = tb.tb_frame.f_code
        path = Path(code.co_filename)
        if path.parent == _APP and path.suffix == ".py":
            frames.append({"filename": f"app/{path.name}", "function": code.co_name,
                           "lineno": tb.tb_lineno, "in_app": True})
        tb = tb.tb_next
    return frames[-12:]


def _report(component, operation, kind, *, error=None, line=None):
    if client is None:
        return
    try:
        key = ["studio", component, operation, kind]
        if not _cooldown.allow(":".join(key)) or not _budgets[component].allow("all"):
            return
        tags = {"service": "studio", "component": component, "operation": operation, "kind": kind}
        event = {
            "level": "warning" if kind in {"slow", "overload"} else "error",
            "message": f"Studio {component} {operation} {kind}",
            "tags": tags, "fingerprint": key,
            "platform": "javascript" if component == "browser" else "python",
        }
        if error is not None:
            frames = _frames(error)
            if frames:
                key.extend([frames[-1]["filename"], frames[-1]["function"]])
                event["exception"] = {"values": [{"type": "StudioError", "value": event["message"],
                                                   "stacktrace": {"frames": frames}}]}
        elif line:
            event["extra"] = {"script_line": line}
        client.capture_event(event)
    except Exception:
        # Diagnostic failures must never affect editing, playback or API results.
        pass


def browser_failure(doc) -> bool:
    if not isinstance(doc, dict) or set(doc) != {"operation", "kind", "line"}:
        return False
    operation, kind, line = doc["operation"], doc["kind"], doc["line"]
    if (not isinstance(operation, str) or operation not in _ASSETS
            or not isinstance(kind, str) or kind not in _KINDS
            or type(line) is not int or not 0 <= line <= 100_000):
        return False
    _report("browser", operation, kind, line=line)
    return True


class Monitor:
    """Observe the final HTTP outcome, including handled upstream and capacity failures."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or client is None or scope["path"] == "/diagnostics/client-failure":
            return await self.app(scope, receive, send)
        started = time.monotonic()
        status = 0

        async def observe(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        def operation():
            # Developer-defined route names only, never raw URLs or path parameters.
            return getattr(scope.get("route"), "name", None) or "http"

        try:
            await self.app(scope, receive, observe)
        except Exception as exc:
            _report("server", operation(), "unhandled", error=exc)
            raise
        if scope.get("state", {}).get("studio_disabled"):
            return
        if status in {429, 503}:
            _report("server", operation(), "overload")
        elif status >= 500:
            _report("server", operation(), "http_5xx" if status not in {500, 502, 504} else f"http_{status}")
        elif 200 <= status < 300 and operation().startswith("api_") and time.monotonic() - started > 15:
            _report("server", operation(), "slow")
