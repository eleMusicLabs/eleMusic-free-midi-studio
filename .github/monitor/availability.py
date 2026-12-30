"""External read-only suite checks. Run locally without --report to disable delivery."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4


@dataclass(frozen=True)
class Check:
    service: str
    operation: str
    url: str
    contract: str = "html"
    marker: str = "elemusic"


CREATE = "https://create.elemusiclabs.com"
CHECKS = (
    Check("company", "landing", "https://elemusic.io/"),
    Check("labs", "landing", "https://elemusiclabs.com/"),
    Check("fm", "landing", "https://elemusic.fm/", marker="elemusic.fm"),
    Check("fm", "gateway", "https://auth.elemusic.fm/health", "gateway"),
    Check("fm", "radio-queue", "https://elemusic.fm/api/v1/stations/soft-piano/queue?limit=10", "queue"),
    Check("create", "health", CREATE + "/healthz", "text"),
    Check("create", "legacy-host", "https://studio.elemusiclabs.com/healthz", "text"),
    Check("create", "sign-in", CREATE + "/login", marker="elemusic create"),
    Check("create", "mcp-resource", CREATE + "/.well-known/oauth-protected-resource/mcp", "resource"),
    Check("create", "mcp-challenge", CREATE + "/mcp", "challenge"),
    Check("create", "mcp-discovery", CREATE + "/.well-known/oauth-protected-resource", "resource"),
    Check("create", "mcp-issuer", CREATE + "/.well-known/oauth-authorization-server", "issuer"),
    Check("academy", "landing", "https://eletheory.com/", marker="elemusic academy"),
    Check("academy", "health", "https://eletheory.com/healthz", "ok"),
    Check("academy", "classroom", "https://eletheory.com/classroom", marker="classroom"),
    Check("academy", "editor", "https://eletheory.com/studio", marker="studio"),
    Check("kids", "public", "https://elekids.org/", marker="kids"),
    Check("kids", "public-health", "https://elekids.org/healthz", "ok"),
    Check("kids", "app-health", "https://elemusickids.org/healthz", "ok"),
    Check("kids", "family", "https://elemusickids.org/family", marker="elemusic kids"),
    Check("studio", "health", "https://elemusic.studio/healthz", "studio"),
    Check("studio", "editor", "https://elemusic.studio/?studio=local", marker="midi studio"),
)

def reviewer(origin: str) -> Check:
    if not re.fullmatch(r"https://[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.onrender\.com", origin):
        raise ValueError("Missing or invalid review service origin")
    return Check("youtube-review", "health", origin + "/healthz", "ok")


if os.getenv("CHECK_REVIEW") == "true":
    CHECKS += (reviewer(os.environ.pop("REVIEW_MONITOR_ORIGIN", "")),)


FAILURES = {"network", "http", "server", "overload", "invalid", "database"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        # An unexpected redirect is a failure. Never forward credentials.
        return None


def validate(check: Check, data: bytes, mime: str) -> str | None:
    if check.contract == "challenge":
        # An unauthenticated ping must never succeed, including an HTML interstitial.
        return "invalid"
    if check.contract == "text":
        return None if data.strip() == b"ok" else "invalid"
    if check.contract == "html":
        title = re.search(rb"<title>([^<]{1,400})</title>", data, re.I)
        if mime == "text/html" and title and check.marker.encode() in title[1].lower():
            return None
        return "invalid"
    try:
        doc = json.loads(data)
    except (ValueError, RecursionError):
        return "invalid"
    if mime != "application/json" or not isinstance(doc, dict):
        return "invalid"
    if check.contract == "queue":
        tracks = doc.get("tracks")
        if doc.get("station") != "soft-piano" or not isinstance(tracks, list) or not tracks:
            return "invalid"
        # Validate the response in memory. Never follow or log delivery links.
        for item in tracks:
            if (not isinstance(item, dict) or item.get("content_kind") != "music"
                    or not isinstance(item.get("track_id"), str) or not item["track_id"].startswith("radio/")
                    or not isinstance(item.get("url"), str) or not item["url"].startswith("https://")
                    or type(item.get("url_expires_at")) is not int or item["url_expires_at"] < time.time() + 60):
                return "invalid"
        return None
    if check.contract == "resource":
        if (doc.get("resource") == CREATE + "/mcp" and doc.get("authorization_servers") == [CREATE]
                and doc.get("bearer_methods_supported") == ["header"]):
            return None
        return "invalid"
    if check.contract == "issuer":
        if (doc.get("issuer") == CREATE and doc.get("code_challenge_methods_supported") == ["S256"]
                and doc.get("authorization_endpoint") == CREATE + "/oauth/authorize"
                and doc.get("token_endpoint") == CREATE + "/oauth/token"
                and doc.get("registration_endpoint") == CREATE + "/oauth/register"):
            return None
        return "invalid"
    if doc.get("ok") is not True:
        return "invalid"
    if check.contract == "gateway":
        if doc.get("db") is not True:
            return "database"
        if doc.get("service") != "elemusic-fm-gateway" or type(doc.get("originals_tracks")) is not int or doc["originals_tracks"] < 1:
            return "invalid"
    if check.contract == "studio" and (doc.get("service") != "elemusic-free-midi-studio"
                                       or type(doc.get("templates")) is not int or doc["templates"] < 1):
        return "invalid"
    return None


def probe(check: Check) -> str | None:
    req = Request(check.url, headers={"User-Agent": "eleMusic-Availability/1.0 (+https://elemusic.io)",
                                     "Cache-Control": "no-cache", "Accept-Encoding": "identity"})
    if check.contract == "challenge":
        req.data = b'{"jsonrpc":"2.0","id":1,"method":"ping"}'
        req.add_header("Content-Type", "application/json")
        req.add_header("Accept", "application/json, text/event-stream")
    try:
        with build_opener(NoRedirect()).open(req, timeout=8) as response:
            if response.status != 200:
                return "http"
            return validate(check, response.read(65536), response.headers.get_content_type())
    except HTTPError as error:
        error.close()
        if check.contract == "challenge" and error.code == 401:
            challenge = error.headers.get("WWW-Authenticate", "")
            metadata = CREATE + "/.well-known/oauth-protected-resource"
            if (challenge.lower().startswith("bearer ") and
                    any(f'resource_metadata="{url}"' in challenge for url in (metadata, metadata + "/mcp"))):
                return None
            return "invalid"
        if error.code in (429, 503):
            return "overload"
        return "server" if error.code >= 500 else "http"
    except Exception:
        return "network"


def failures(checks=CHECKS):
    pending = list(checks)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for delay in (0, 12, 30):
            if delay:
                time.sleep(delay)
            failed = {c: outcome for c, outcome in zip(pending, pool.map(probe, pending)) if outcome}
            if not failed:
                break
            pending = list(failed)
    return failed


def destination(dsn: str) -> tuple[str, str]:
    d = urlsplit(dsn)
    if (d.scheme != "https" or not re.fullmatch(r"o\d+\.ingest(?:\.[a-z0-9-]+)?\.sentry\.io", d.hostname or "")
            or d.port is not None or d.password is not None or d.query or d.fragment
            or not re.fullmatch(r"[a-fA-F0-9]{32}", d.username or "") or not re.fullmatch(r"/\d+", d.path)):
        raise ValueError("Invalid Sentry configuration")
    return f"https://{d.hostname}/api{d.path}/envelope/", d.username


def send(target, check=None, failure=None):
    # Only ship fixed inventory identifiers and internal categories. No body,
    # URL, HTTP headers, exception text, user, host or runner details.
    if check is None and failure is None:
        service, operation, failure, level = "suite", "delivery", "verification", "info"
    elif check in CHECKS and failure in FAILURES:
        service, operation, level = check.service, check.operation, "error"
    else:
        return False
    endpoint, key = target
    identifier = uuid4().hex
    stamp = datetime.now(timezone.utc).isoformat()
    event = {
        "event_id": identifier, "timestamp": stamp, "environment": "production", "level": level,
        "platform": "python", "message": f"Availability {service} {operation} {failure}",
        "tags": {"service": service, "component": "availability", "operation": operation, "failure": failure},
        "fingerprint": ["availability", service, operation, failure],
    }
    envelope = b"".join(json.dumps(part).encode() + b"\n" for part in (
        {"event_id": identifier, "sent_at": stamp}, {"type": "event"}, event))
    req = Request(endpoint, data=envelope, headers={
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": f"Sentry sentry_version=7, sentry_client=eleMusic/1.0, sentry_key={key}",
    })
    try:
        with build_opener(NoRedirect()).open(req, timeout=5) as response:
            accepted = response.status == 200 and json.loads(response.read(1024)).get("id") == identifier
    except Exception:
        accepted = False
    print(f"Sentry {service} {operation} " + (f"accepted {identifier}" if accepted else "delivery failed"))
    return accepted


def main(report: bool) -> int:
    target = None
    if report:
        try:
            target = destination(os.environ.pop("SENTRY_DSN", ""))
        except ValueError:
            print("Missing or invalid Sentry configuration")
    failed = failures()
    print(f"{len(CHECKS)-len(failed)}/{len(CHECKS)} external checks passed")
    for check, failure in failed.items():
        print(f"Failed {check.service} {check.operation} {failure}")
        if target:
            send(target, check, failure)
    if report and not target:
        return 2
    if not failed and target and os.getenv("VERIFY_DELIVERY") == "true":
        return 0 if send(target) else 2
    return int(bool(failed))


if __name__ == "__main__":
    sys.exit(main("--report" in sys.argv))
