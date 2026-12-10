"""SQLite and optional S3/R2 SigV4-backed shareable composition store for eleMusic Free MIDI Studio."""
from __future__ import annotations

import contextlib
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
from typing import Any
from urllib.parse import quote, urlsplit

import httpx

from . import midi_engine as ME

MAX_SHARE_BYTES = 512 * 1024
MAX_ROWS = 5000
TTL_SECONDS = 90 * 86400
_LOCK = threading.Lock()
_INITIALIZED_DBS: set[str] = set()
_HTTP_TRANSPORT: httpx.BaseTransport | None = None
_BUCKET_RE = re.compile(r"^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$")
_PREFIX_RE = re.compile(r"^[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*$")
_SLUG_HEX_RE = re.compile(r"^[0-9a-f]{1,24}$")


def _db_path() -> Path:
    raw = os.environ.get("SHARE_DB_PATH", "").strip()
    if raw:
        p = Path(raw)
    else:
        p = Path("/tmp/elemusic-free-midi-shares.sqlite3")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _s3_config() -> dict[str, str] | None:
    bucket = os.environ.get("SHARE_S3_BUCKET", "").strip()
    access_key = os.environ.get("SHARE_S3_ACCESS_KEY_ID", "").strip()
    secret_key = os.environ.get("SHARE_S3_SECRET_ACCESS_KEY", "").strip()
    if not (bucket and access_key and secret_key):
        return None
    if not _BUCKET_RE.fullmatch(bucket) or ".." in bucket:
        raise ME.MidiStudioError("Invalid SHARE_S3_BUCKET configuration.")
    region = os.environ.get("SHARE_S3_REGION", "").strip() or "auto"
    raw_endpoint = os.environ.get("SHARE_S3_ENDPOINT", "").strip().rstrip("/")
    if not raw_endpoint:
        region = "us-west-2" if region == "auto" else region
        endpoint = f"https://s3.{region}.amazonaws.com"
    else:
        parsed_ep = urlsplit(raw_endpoint)
        if (
            parsed_ep.scheme not in ("https", "http")
            or not parsed_ep.hostname
            or parsed_ep.username is not None
            or parsed_ep.password is not None
            or parsed_ep.query
            or parsed_ep.fragment
            or ".." in (parsed_ep.path or "")
        ):
            raise ME.MidiStudioError("Invalid SHARE_S3_ENDPOINT configuration.")
        ep_host = parsed_ep.hostname.lower()
        default_port = 443 if parsed_ep.scheme == "https" else 80
        ep_netloc = ep_host if parsed_ep.port in (None, default_port) else f"{ep_host}:{parsed_ep.port}"
        ep_path = (parsed_ep.path or "").rstrip("/")
        endpoint = f"{parsed_ep.scheme}://{ep_netloc}{ep_path}"
    prefix = os.environ.get("SHARE_S3_PREFIX", "free-midi-shares").strip().strip("/") or "free-midi-shares"
    if not _PREFIX_RE.fullmatch(prefix) or ".." in prefix.split("/"):
        raise ME.MidiStudioError("Invalid SHARE_S3_PREFIX configuration.")
    return {
        "bucket": bucket,
        "access_key": access_key,
        "secret_key": secret_key,
        "region": region,
        "endpoint": endpoint,
        "prefix": prefix,
    }


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_headers(
    method: str,
    url: str,
    body: bytes,
    *,
    access_key: str,
    secret_key: str,
    region: str,
    content_type: str = "",
    now_dt: datetime | None = None,
) -> dict[str, str]:
    dt = (now_dt or datetime.now(timezone.utc)).astimezone(timezone.utc)
    amz_date = dt.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = dt.strftime("%Y%m%d")
    parsed = urlsplit(url)
    hostname = (parsed.hostname or "").lower()
    default_port = 443 if parsed.scheme == "https" else 80
    host = hostname if parsed.port in (None, default_port) else f"{hostname}:{parsed.port}"
    canonical_uri = quote(parsed.path or "/", safe="/-_.~")
    payload_hash = hashlib.sha256(body).hexdigest()

    headers_to_sign: dict[str, str] = {
        "host": host,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    if content_type:
        headers_to_sign["content-type"] = content_type

    sorted_keys = sorted(headers_to_sign.keys())
    canonical_headers = "".join(f"{k}:{headers_to_sign[k]}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)
    canonical_request = "\n".join(
        [
            method.upper(),
            canonical_uri,
            "",
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )
    k_date = _hmac_sha256(f"AWS4{secret_key}".encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, "s3")
    k_signing = _hmac_sha256(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    out = {
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        ),
    }
    if content_type:
        out["Content-Type"] = content_type
    return out


def _s3_object_url(cfg: dict[str, str], slug: str) -> str:
    if not _SLUG_HEX_RE.fullmatch(slug):
        raise ME.MidiStudioError("Invalid share slug.")
    return f"{cfg['endpoint']}/{cfg['bucket']}/{cfg['prefix']}/{slug}.json"


def _s3_put_share(cfg: dict[str, str], *, slug: str, title: str, payload_json: str, created_ts: int) -> None:
    envelope = json.dumps(
        {
            "schema": "elemusic-free-midi-share/1",
            "slug": slug,
            "title": title,
            "created_ts": created_ts,
            "payload_json": payload_json,
        },
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    url = _s3_object_url(cfg, slug)
    headers = _sigv4_headers(
        "PUT",
        url,
        envelope,
        access_key=cfg["access_key"],
        secret_key=cfg["secret_key"],
        region=cfg["region"],
        content_type="application/json",
    )
    with httpx.Client(timeout=6.0, follow_redirects=False, trust_env=False, transport=_HTTP_TRANSPORT) as client:
        resp = client.put(url, content=envelope, headers=headers)
    if resp.status_code not in (200, 201, 204):
        raise ME.MidiStudioError(f"Could not persist share link to object storage (HTTP {resp.status_code}).")


def _s3_get_share(cfg: dict[str, str], slug: str) -> tuple[str, str, int] | None:
    url = _s3_object_url(cfg, slug)
    headers = _sigv4_headers(
        "GET",
        url,
        b"",
        access_key=cfg["access_key"],
        secret_key=cfg["secret_key"],
        region=cfg["region"],
    )
    try:
        with httpx.Client(timeout=5.0, follow_redirects=False, trust_env=False, transport=_HTTP_TRANSPORT) as client:
            resp = client.get(url, headers=headers)
    except httpx.HTTPError:
        return None
    if resp.status_code != 200 or len(resp.content) > MAX_SHARE_BYTES + 16384:
        return None
    try:
        doc: dict[str, Any] = json.loads(resp.content.decode("utf-8"))
        payload_json = str(doc["payload_json"])
        title = str(doc.get("title") or "Untitled")
        created_ts = int(doc["created_ts"])
    except Exception:
        return None
    return title, payload_json, created_ts


def _connect() -> sqlite3.Connection:
    db_p = _db_path()
    db_file = str(db_p)
    needs_init = db_file not in _INITIALIZED_DBS or not db_p.exists() or db_p.stat().st_size == 0
    conn = sqlite3.connect(db_file, timeout=5.0)
    if needs_init:
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS shared_sessions (
                    slug TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_ts INTEGER NOT NULL
                )
                """
            )
            conn.commit()
            _INITIALIZED_DBS.add(db_file)
        except Exception:
            conn.close()
            raise
    return conn


def _cache_sqlite_row(*, slug: str, title: str, payload_json: str, created_ts: int) -> None:
    cutoff = int(time.time()) - TTL_SECONDS
    with _LOCK, contextlib.closing(_connect()) as conn, conn:
        conn.execute("DELETE FROM shared_sessions WHERE created_ts < ?", (cutoff,))
        conn.execute(
            """
            INSERT INTO shared_sessions (slug, title, payload_json, created_ts)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(slug) DO UPDATE SET created_ts = excluded.created_ts
            """,
            (slug, title, payload_json, created_ts),
        )
        cnt = conn.execute("SELECT COUNT(*) FROM shared_sessions").fetchone()[0]
        if cnt > MAX_ROWS:
            conn.execute(
                """
                DELETE FROM shared_sessions WHERE slug IN (
                    SELECT slug FROM shared_sessions ORDER BY created_ts ASC LIMIT ?
                )
                """,
                (cnt - MAX_ROWS,),
            )


def save_shared_session(raw_session: dict) -> dict:
    session = ME.normalize_session(raw_session)
    if session["stats"]["total_notes"] <= 0 and not session.get("chord_overrides"):
        raise ME.MidiStudioError("Add at least one note or chord before creating a share link.")
    encoded = json.dumps(session, separators=(",", ":"), ensure_ascii=False)
    if len(encoded.encode("utf-8")) > MAX_SHARE_BYTES:
        raise ME.MidiStudioError("Arrangement exceeds the 512 KB share link size limit. Export as .midi instead.")
    digest = hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:10]
    now_ts = int(time.time())

    s3_cfg = _s3_config()
    if s3_cfg is not None:
        _s3_put_share(s3_cfg, slug=digest, title=session["title"], payload_json=encoded, created_ts=now_ts)

    try:
        _cache_sqlite_row(slug=digest, title=session["title"], payload_json=encoded, created_ts=now_ts)
    except sqlite3.Error as exc:
        if s3_cfg is None:
            raise ME.MidiStudioError(f"Could not save share link right now: {exc}") from exc
    return {"slug": digest, "title": session["title"], "bars": session["bars"], "total_notes": session["stats"]["total_notes"]}


def load_shared_session(slug: str) -> dict | None:
    clean = str(slug or "").strip().lower()
    if not clean or len(clean) > 24 or not all(c in "0123456789abcdef" for c in clean):
        return None
    cutoff = int(time.time()) - TTL_SECONDS
    row = None
    try:
        with _LOCK, contextlib.closing(_connect()) as conn:
            row = conn.execute(
                "SELECT payload_json, created_ts FROM shared_sessions WHERE slug = ? AND created_ts >= ?",
                (clean, cutoff),
            ).fetchone()
    except sqlite3.Error:
        row = None

    payload_str: str | None = str(row[0]) if row else None
    if payload_str is None:
        s3_cfg = _s3_config()
        if s3_cfg is not None:
            fetched = _s3_get_share(s3_cfg, clean)
            if fetched is not None:
                title, remote_payload, created_ts = fetched
                if created_ts >= cutoff:
                    payload_str = remote_payload
                    with contextlib.suppress(sqlite3.Error):
                        _cache_sqlite_row(
                            slug=clean,
                            title=title,
                            payload_json=remote_payload,
                            created_ts=created_ts,
                        )

    if not payload_str:
        return None
    try:
        data = json.loads(payload_str)
        return ME.normalize_session(data)
    except Exception:
        return None
