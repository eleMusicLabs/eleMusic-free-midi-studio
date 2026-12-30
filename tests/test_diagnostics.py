"""Inspect actual SDK envelopes without making external requests."""
import json
from pathlib import Path
import subprocess

import pytest
from fastapi.testclient import TestClient

from app import diagnostics as diag, main, security


@pytest.fixture
def events(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", "https://abc@example.invalid/123")
    monkeypatch.setenv("SENTRY_RELEASE", "studio-test")
    monkeypatch.setenv("SENTRY_ENVIRONMENT", "test")
    monkeypatch.setenv("CANONICAL_ORIGIN", "https://elemusic.studio")
    sdk = diag._configure()
    captured = []
    monkeypatch.setattr(sdk.transport, "capture_envelope", lambda e: captured.append(e.get_event()))
    monkeypatch.setattr(diag, "client", sdk)
    monkeypatch.setattr(diag, "browser_limit", security.RateLimiter(5))
    monkeypatch.setattr(diag, "_cooldown", security.RateLimiter(1))
    monkeypatch.setattr(diag, "_budgets", {k: security.RateLimiter(12) for k in ("browser", "server")})
    yield captured
    sdk.close()


client = TestClient(main.app, raise_server_exceptions=False)
endpoint = "/diagnostics/client-failure"
headers = {"origin": "https://elemusic.studio"}
browser = {"operation": "score", "kind": "script", "line": 352}


def test_disabled_or_invalid_configuration_is_safe(monkeypatch, caplog):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    assert diag._configure() is None
    monkeypatch.setenv("SENTRY_DSN", "malformed-private-config")
    assert diag._configure() is None
    assert "malformed-private-config" not in caplog.text
    monkeypatch.setattr(diag, "client", None)
    assert "studio-diagnostics.js" not in client.get("/privacy").text
    assert client.get("/healthz").json()["ok"]


def test_unexpected_share_error_excludes_all_request_and_exception_details(events, monkeypatch):
    def fail(_):
        raise RuntimeError("private-song.wav")

    monkeypatch.setattr(main.SHARES, "load_shared_session", fail)
    for slug in ["private-slug", "private-other"]:
        res = client.get("/api/share/" + slug + "?id=private-query", headers={
            "authorization": "Bearer private-key", "cookie": "id=private-user",
        })
        assert res.status_code == 500
    event, = events
    assert "private" not in json.dumps(event)
    assert not set(event).intersection({"server", "user", "request", "contexts", "breadcrumbs", "extra"})
    assert event["tags"] == {"service": "studio", "component": "server",
                             "operation": "api_get_share", "kind": "unhandled"}
    assert event["release"] == "studio-test"
    assert event["exception"]["values"][0]["stacktrace"]["frames"][-1]["filename"] == "app/main.py"


def test_bad_input_disabled_transcriber_and_misses_are_quiet(events, monkeypatch):
    monkeypatch.setattr(main.RR, "capability_info", lambda: {"available": False})
    assert client.post("/api/ringtone/transcribe", content=b"unused").status_code == 503
    assert client.post("/api/import", content=b"").status_code == 400
    assert client.get("/api/missing").status_code == 404
    assert events == []


@pytest.mark.parametrize("status,kind", [(429, "overload"), (503, "overload"), (502, "http_502"), (200, "slow")])
def test_capacity_and_handled_errors(events, monkeypatch, status, kind):
    import asyncio
    import types

    async def inner(scope, receive, send):
        await send({"type": "http.response.start", "status": status})

    async def discard(message):
        pass

    clock = iter([10., 26.])
    monkeypatch.setattr(diag, "time", types.SimpleNamespace(monotonic=lambda: next(clock)))
    asyncio.run(diag.Monitor(inner)({"type": "http", "path": "/any",
                "route": types.SimpleNamespace(name="api_import_file")}, None, discard))
    assert events[0]["tags"]["kind"] == kind


def test_browser_origin_schema_size_rate_and_deduplication(events):
    assert "studio-diagnostics.js" in client.get("/privacy").text
    assert client.post(endpoint, json=browser, headers={"origin": "https://bad.example"}).status_code == 403
    assert client.post(endpoint, json=browser).status_code == 403
    assert client.post(endpoint, json={**browser, "url": "private"}, headers=headers).status_code == 400
    assert client.post(endpoint, json={**browser, "operation": ["score"]}, headers=headers).status_code == 400
    assert client.post(endpoint, json={**browser, "kind": "x"*129}, headers=headers).status_code == 400
    assert client.post(endpoint, json=browser, headers=headers).status_code == 204
    assert client.post(endpoint, json=browser, headers=headers).status_code == 204
    assert client.post(endpoint, json=browser, headers=headers).status_code == 429
    event, = events
    assert set(event) <= {"event_id", "timestamp", "platform", "environment", "release", "message",
                          "level", "tags", "fingerprint", "extra"}
    assert event["tags"]["component"] == "browser"
    assert event["extra"] == {"script_line": 352}
    assert "private" not in json.dumps(event)


def test_sdk_failure_never_changes_outcome(events, monkeypatch):
    def fail(*_):
        raise RuntimeError("down")
    monkeypatch.setattr(diag.client, "capture_event", fail)
    assert client.post(endpoint, json=browser, headers=headers).status_code == 204


def test_browser_does_not_forward_location_or_reason():
    script = (Path(__file__).resolve().parents[1] / "app/static/app/studio-diagnostics.js").read_text()
    harness = """
    const assert = require("node:assert/strict");
    const listeners = {}, posts = [];
    global.window = {addEventListener: (key, fn) => { listeners[key] = fn; }};
    global.location = {origin: "https://elemusic.studio"};
    global.HTMLScriptElement = class {};
    global.fetch = async (url, options) => { posts.push({url, ...options}); throw Error("private"); };
    """
    checks = """
    const err = {filename: location.origin + "/static/app/free-studio.js?private", lineno: 43, message: "private"};
    listeners.error(err);
    listeners.error(err);
    listeners.error({filename: "https://unrelated.invalid/script.js"});
    listeners.unhandledrejection({reason: "private"});
    assert.equal(posts.length, 2);
    assert.equal(posts[0].credentials, "omit");
    assert.equal(posts[0].referrerPolicy, "no-referrer");
    assert.equal(JSON.stringify(posts).includes("private"), false);
    assert.deepEqual(JSON.parse(posts[0].body), {operation:"editor", kind:"script", line:43});
    """
    subprocess.run(["node", "-e", harness + script + checks], check=True)
