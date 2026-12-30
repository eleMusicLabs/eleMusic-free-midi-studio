"""Offline contract, retry, privacy and failure tests for availability.py."""
import contextlib
import io
import json
import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import availability as a


def check(operation):
    return next(c for c in a.CHECKS if c.operation == operation)


class AvailabilityTests(unittest.TestCase):
    def test_gateway_200_with_bad_database_or_empty_catalog_fails(self):
        body = {"service": "elemusic-fm-gateway", "ok": True, "db": True, "originals_tracks": 1}
        def outcome(**changes):
            return a.validate(check("gateway"), json.dumps({**body, **changes}).encode(), "application/json")
        self.assertIsNone(outcome())
        for value in (False, 1, "true", None):
            self.assertEqual(outcome(db=value), "database")
        self.assertEqual(outcome(originals_tracks=0), "invalid")

    def test_mcp_exact_origin_and_pkce(self):
        def resource(origin):
            payload = {"resource": a.CREATE + "/mcp", "authorization_servers": [origin],
                       "bearer_methods_supported": ["header"]}
            return a.validate(check("mcp-resource"), json.dumps(payload).encode(), "application/json")
        self.assertIsNone(resource(a.CREATE))
        self.assertEqual(resource("https://elsewhere.invalid"), "invalid")
        issuer = {"issuer": a.CREATE, "authorization_endpoint": a.CREATE+"/oauth/authorize",
                  "token_endpoint": a.CREATE+"/oauth/token", "registration_endpoint": a.CREATE+"/oauth/register",
                  "code_challenge_methods_supported": ["S256"]}
        self.assertIsNone(a.validate(check("mcp-issuer"), json.dumps(issuer).encode(), "application/json"))
        issuer["code_challenge_methods_supported"] = ["plain"]
        self.assertEqual(a.validate(check("mcp-issuer"), json.dumps(issuer).encode(), "application/json"), "invalid")

    def test_never_accepts_html_interstitials_or_wrong_health_responses(self):
        for c in a.CHECKS:
            self.assertEqual(a.validate(c, b"<title>Please wait</title>", "text/html"), "invalid")
        self.assertEqual(a.validate(check("gateway"), b"{}", "text/html"), "invalid")
        self.assertIsNone(a.validate(check("public"), b"<title>eleMusic Kids</title>", "text/html"))

    def test_mcp_ping_requires_bearer_challenge_for_our_origin(self):
        for status, url, expected in (
            (401, a.CREATE + "/.well-known/oauth-protected-resource", None),
            (401, a.CREATE + "/.well-known/oauth-protected-resource/mcp", None),
            (401, "https://elsewhere.invalid", "invalid"),
            (503, a.CREATE + "/.well-known/oauth-protected-resource", "overload"),
        ):
            with patch.object(a, "build_opener") as opener:
                headers = {"WWW-Authenticate": f'Bearer resource_metadata="{url}"'}
                opener.return_value.open.side_effect = HTTPError("private", status, "private", headers, None)
                self.assertEqual(a.probe(check("mcp-challenge")), expected)
                req = opener.return_value.open.call_args.args[0]
                self.assertEqual(req.get_method(), "POST")
                self.assertEqual(json.loads(req.data)["method"], "ping")
                self.assertNotIn("Authorization", req.headers)
        self.assertEqual(a.validate(check("mcp-challenge"), b'{"ok":true}', "application/json"), "invalid")

    def test_radio_requires_a_current_music_link(self):
        def outcome(tracks):
            data = json.dumps({"station": "soft-piano", "tracks": tracks}).encode()
            return a.validate(check("radio-queue"), data, "application/json")
        row = {"track_id": "radio/key", "url": "https://example.invalid/test",
               "content_kind": "music", "url_expires_at": int(a.time.time()) + 3600}
        self.assertIsNone(outcome([row]))
        for rows in ([], [None], [{}], [{**row, "url_expires_at": 1}], [{**row, "url": "bad"}]):
            self.assertEqual(outcome(rows), "invalid")

    def test_review_origin_limited_to_the_public_health_path(self):
        origin = "https://valid-service.onrender.com"
        self.assertEqual(a.reviewer(origin).url, origin + "/healthz")
        for value in ("", origin+"/admin", origin+"?test", origin+".invalid",
                      "http://service.onrender.com", "https://hidden@service.onrender.com"):
            with self.assertRaisesRegex(ValueError, "^Missing or invalid review service origin$"):
                a.reviewer(value)

    def test_retry_only_failed_checks(self):
        one, two = a.CHECKS[:2]
        with patch.object(a.time, "sleep") as sleep, patch.object(a, "probe") as probe:
            probe.side_effect = lambda c: "server" if c == two else None
            self.assertEqual(a.failures((one, two)), {two: "server"})
            self.assertEqual(probe.call_count, 4)
            self.assertEqual(sleep.call_count, 2)
            probe.side_effect = ["network", None]
            self.assertEqual(a.failures((one,)), {})

    def test_redirects_and_503_are_not_success(self):
        self.assertIsNone(a.NoRedirect().redirect_request(None))
        for status, category in ((301, "http"), (401, "http"), (503, "overload"), (502, "server")):
            with patch.object(a, "build_opener") as opener:
                opener.return_value.open.side_effect = HTTPError("private", status, "private", {}, None)
                self.assertEqual(a.probe(check("gateway")), category)

    def test_dsn_limited_to_sentry_ingest(self):
        key = "b"*32
        prefix = f"https://{key}@o123.ingest.us.sentry.io"
        self.assertEqual(a.destination(prefix+"/456"), ("https://o123.ingest.us.sentry.io/api/456/envelope/", key))
        for value in ("", prefix+".invalid/456", prefix+"/456?secret", prefix+"/broken",
                      prefix.replace("https","http")+"/456", prefix+":123/456"):
            with self.assertRaises(ValueError):
                a.destination(value)

    def test_only_static_inventory_and_labels_sent_with_matching_receipt(self):
        target = ("https://example.invalid/ingest", "private")
        with patch.object(a, "build_opener") as opener, contextlib.redirect_stdout(io.StringIO()) as output:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status = 200
            response.read.side_effect = lambda n: json.dumps({"id": json.loads(
                opener.return_value.open.call_args.args[0].data.splitlines()[0])["event_id"]})
            self.assertFalse(a.send(target, check("gateway"), "private"))
            self.assertFalse(a.send(target, a.Check("private","private","private"), "server"))
            self.assertTrue(a.send(target, check("gateway"), "database"))
            request = opener.return_value.open.call_args.args[0]
            self.assertNotIn(b"private", request.data)
            self.assertNotIn(b"https://", request.data)
            event = json.loads(request.data.splitlines()[-1])
            self.assertEqual(event["tags"], dict(service="fm", component="availability", operation="gateway", failure="database"))
            self.assertTrue(a.send(target))
            event = json.loads(opener.return_value.open.call_args.args[0].data.splitlines()[-1])
            self.assertEqual(event["level"], "info")
            response.read.side_effect = None
            response.read.return_value = '{"id":"wrong"}'
            self.assertFalse(a.send(target))
            self.assertNotIn("private", output.getvalue())

    def test_workflow_fails_on_unconfigured_or_unhealthy_and_sends_no_routine_success(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(a, "failures", return_value={}) as failures, \
                patch.object(a, "send") as report, contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(a.main(True), 2)
            os.environ["SENTRY_DSN"] = "https://"+"b"*32+"@o123.ingest.sentry.io/456"
            self.assertEqual(a.main(True), 0)
            report.assert_not_called()
            failures.return_value = {a.CHECKS[0]: "network"}
            self.assertEqual(a.main(False), 1)
            report.assert_not_called()
            os.environ["SENTRY_DSN"] = "https://"+"b"*32+"@o123.ingest.sentry.io/456"
            self.assertEqual(a.main(True), 1)
            report.assert_called_once()
