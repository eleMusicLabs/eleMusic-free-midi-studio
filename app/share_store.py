"""Lightweight SQLite-backed shareable composition store for eleMusic Free MIDI Studio."""
from __future__ import annotations

import contextlib
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
import time

from . import midi_engine as ME

MAX_SHARE_BYTES = 512 * 1024
MAX_ROWS = 5000
TTL_SECONDS = 90 * 86400
_LOCK = threading.Lock()
_INITIALIZED_DBS: set[str] = set()


def _db_path() -> Path:
    raw = os.environ.get("SHARE_DB_PATH", "").strip()
    if raw:
        p = Path(raw)
    else:
        p = Path("/tmp/elemusic-free-midi-shares.sqlite3")
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _connect() -> sqlite3.Connection:
    db_file = str(_db_path())
    conn = sqlite3.connect(db_file, timeout=5.0)
    if db_file not in _INITIALIZED_DBS:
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
    return conn


def save_shared_session(raw_session: dict) -> dict:
    session = ME.normalize_session(raw_session)
    if session["stats"]["total_notes"] <= 0 and not session.get("chord_overrides"):
        raise ME.MidiStudioError("Add at least one note or chord before creating a share link.")
    encoded = json.dumps(session, separators=(",", ":"), ensure_ascii=False)
    if len(encoded.encode("utf-8")) > MAX_SHARE_BYTES:
        raise ME.MidiStudioError("Arrangement exceeds the 512 KB share link size limit. Export as .midi instead.")
    digest = hashlib.sha256(encoded.encode("utf-8")).hexdigest()[:10]
    now_ts = int(time.time())
    cutoff = now_ts - TTL_SECONDS

    try:
        with _LOCK, contextlib.closing(_connect()) as conn, conn:
            conn.execute("DELETE FROM shared_sessions WHERE created_ts < ?", (cutoff,))
            conn.execute(
                """
                INSERT INTO shared_sessions (slug, title, payload_json, created_ts)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(slug) DO UPDATE SET created_ts = excluded.created_ts
                """,
                (digest, session["title"], encoded, now_ts),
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
    except sqlite3.Error as exc:
        raise ME.MidiStudioError(f"Could not save share link right now: {exc}") from exc
    return {"slug": digest, "title": session["title"], "bars": session["bars"], "total_notes": session["stats"]["total_notes"]}


def load_shared_session(slug: str) -> dict | None:
    clean = str(slug or "").strip().lower()
    if not clean or len(clean) > 24 or not all(c in "0123456789abcdef" for c in clean):
        return None
    cutoff = int(time.time()) - TTL_SECONDS
    try:
        with _LOCK, contextlib.closing(_connect()) as conn:
            row = conn.execute(
                "SELECT payload_json, created_ts FROM shared_sessions WHERE slug = ? AND created_ts >= ?",
                (clean, cutoff),
            ).fetchone()
    except sqlite3.Error:
        return None
    if not row:
        return None
    try:
        data = json.loads(row[0])
        return ME.normalize_session(data)
    except Exception:
        return None
