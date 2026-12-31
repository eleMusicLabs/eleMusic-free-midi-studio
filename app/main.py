"""FastAPI application for eleMusic Free MIDI Studio (https://elemusic.studio)."""
from __future__ import annotations

import asyncio
import json
import math
import mimetypes
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlencode

mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("font/woff2", ".woff2")

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from . import audio_dsp as ADSP
from . import midi_engine as ME
from . import practice
from . import ringtone_rip as RR
from . import score_cleaner as SC
from . import security, diagnostics
from . import learning
from . import seo_content as SEO
from . import share_store as SHARES
from . import songbook_pages as SBP
from . import templates_catalog as TCAT
from . import workflows as WF

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"
TEMPLATES_DIR = APP_DIR / "templates"

MAX_IMPORT_BYTES = 25 * 1024 * 1024
MAX_JSON_BYTES = 2 * 1024 * 1024
_RINGTONE_RIP_SEM = asyncio.Semaphore(2)


class _PayloadTooLargeError(ValueError):
    """Raised when a streamed upload body exceeds max_bytes."""


async def _read_bounded_body(request: Request, max_bytes: int) -> bytes:
    cl_header = request.headers.get("content-length", "").strip()
    if cl_header:
        try:
            cl_val = int(cl_header)
        except ValueError as exc:
            raise ValueError("Invalid Content-Length header.") from exc
        if cl_val > max_bytes:
            raise _PayloadTooLargeError(f"Payload exceeds {max_bytes} bytes.")
    buf = bytearray()
    async for chunk in request.stream():
        if not chunk:
            continue
        if len(buf) + len(chunk) > max_bytes:
            raise _PayloadTooLargeError(f"Payload exceeds {max_bytes} bytes.")
        buf.extend(chunk)
    return bytes(buf)

templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

app = FastAPI(
    title="eleMusic Free MIDI Studio",
    description="Free, open-source, zero-AI browser multi-track MIDI workstation & sheet music editor by eleMusic Inc.",
    version=__version__,
    docs_url=None,
    redoc_url=None,
)
app.add_middleware(security.SecurityMiddleware)
app.add_middleware(diagnostics.Monitor)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _safe_slug(raw: str | None, fallback: str = "midi-studio") -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(raw or "").strip().lower()).strip("-")[:48]
    return s or fallback


async def _read_bounded_json(request: Request, max_bytes: int = MAX_JSON_BYTES) -> dict:
    raw = await request.body()
    if not raw:
        raise ME.MidiStudioError("Request JSON body is empty.")
    if len(raw) > max_bytes:
        raise ME.MidiStudioError("Request payload exceeds size limit.")
    try:
        doc = json.loads(raw.decode("utf-8"))
    except Exception as exc:
        raise ME.MidiStudioError("Invalid JSON request payload.") from exc
    if not isinstance(doc, dict):
        raise ME.MidiStudioError("JSON body must be an object.")
    return doc


def _page_context(request: Request, *, path: str = "/", shared_slug: str = "") -> dict:
    return {
        "request": request,
        "version": __version__,
        "diagnostics_enabled": diagnostics.client is not None,
        "site_origin": SEO.SITE_ORIGIN,
        "canonical_url": f"{SEO.SITE_ORIGIN}{path}",
        "site_name": SEO.SITE_NAME,
        "company_legal": SEO.COMPANY_LEGAL,
        "company_url": SEO.COMPANY_URL,
        "founders": SEO.FOUNDERS,
        "brand_line": SEO.BRAND_LINE,
        "company_description": SEO.COMPANY_DESCRIPTION,
        "company_address": SEO.COMPANY_ADDRESS,
        "company_email": SEO.COMPANY_EMAIL,
        "github_repo_url": SEO.GITHUB_REPO_URL,
        "learning": learning,
        "paid_services": SEO.PAID_SERVICES,
        "social_profiles": SEO.OFFICIAL_SOCIAL_PROFILES,
        "discord_community": SEO.DISCORD_COMMUNITY,
        "listen_links": SEO.LISTEN_LINKS,
        "featured_album": SEO.FEATURED_ALBUM,
        "create_public": os.environ.get("ELEMUSIC_CREATE_PUBLIC") == "1",
        "faq_items": SEO.FAQ_ITEMS,
        "all_workflows": WF.list_workflow_pages(),
        "starter_templates": TCAT.list_templates(),
        "shared_slug": shared_slug,
        "clean_ringtone_rip_available": bool(RR.capability_info().get("available")),
    }


@app.post("/diagnostics/client-failure", include_in_schema=False)
async def client_failure(request: Request) -> Response:
    if (request.headers.get("origin") != security.canonical_origin()
            or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
            or request.headers.get("content-type") != "application/json"):
        return Response(status_code=403)
    if not diagnostics.browser_limit.allow(security.client_ip(request)):
        return Response(status_code=429)
    try:
        doc = json.loads((await _read_bounded_body(request, 128)).decode("utf-8"))
    except ValueError:
        return Response(status_code=400)
    return Response(status_code=204 if diagnostics.browser_failure(doc) else 400)


@app.api_route("/healthz", methods=["GET", "HEAD"])
async def healthz() -> JSONResponse:
    return JSONResponse({
        "ok": True,
        "service": "elemusic-free-midi-studio",
        "version": __version__,
        "ai": False,
        "templates": len(TCAT.RAW_TEMPLATES),
    })


@app.api_route("/google68ccb77b8a1eaa09.html", methods=["GET", "HEAD"])
async def google_search_console_verify() -> PlainTextResponse:
    return PlainTextResponse("google-site-verification: google68ccb77b8a1eaa09.html")


def _academy_entry(request: Request, song: dict | None) -> str:
    """Carry only recognized public actions. A file handoff stays on its own origin."""
    if request.url.hostname != "elemusic.studio":
        return ""
    allowed = {
        "song": {song["id"]} if song else set(),
        "launch": {"learn", "practice", "ringtone", "blank", "import-dialog"},
        "practice": {"1"}, "learn": {"1"}, "ringtone": {"1"},
        "view": {"split", "roll", "sheet"},
    }
    params = {}
    for key, value in request.query_params.multi_items():
        if key in {"utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_id", "utm_term", "gclid", "fbclid"}:
            continue
        if key in params or value not in allowed.get(key, ()):
            return ""
        params[key] = value
    return learning.ACADEMY_STUDIO + ("?" + urlencode(params) if params else "")


@app.api_route("/", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def home_page(request: Request) -> Response:
    ctx = _page_context(request, path="/")
    ctx["canonical_url"] = learning.ACADEMY_STUDIO
    ctx["original_editor"] = request.url.hostname == "elemusic.studio"
    ctx["jsonld"] = SEO.build_home_jsonld()
    ctx["page_title"] = "eleMusic Free MIDI Studio: Browser MIDI & Sheet Music Editor"
    ctx["page_description"] = (
        "Play piano, edit MIDI and rehearse sheet music for free. "
        f"Try an Academy lesson or Kids music games without signing in. {SEO.BRAND_LINE}."
    )
    if request.query_params.get("practice") == "1" and not request.query_params.get("song"):
        guide = WF.WORKFLOW_PAGES["choir-practice-tracks"]
        ctx["practice_preview"] = True
        ctx["page_title"] = "Practice my part | Free PDF, MIDI and MusicXML Part Isolator"
        ctx["page_description"] = guide["page_description"]
        ctx["og_url"] = f"{SEO.SITE_ORIGIN}/?practice=1"
    song_id = str(request.query_params.get("song") or "").strip().lower()
    linked_song = next((tpl for tpl in ctx["starter_templates"] if tpl["id"] == song_id), None) if song_id else None
    ctx["academy_entry"] = _academy_entry(request, linked_song)
    if linked_song:
        # Keep named previews on the original URL so share scrapers can re-fetch the right score.
        ctx["page_title"] = f"{linked_song['title']} | Play free on elemusic.studio"
        ctx["og_url"] = f"{SEO.SITE_ORIGIN}/?song={linked_song['id']}"
    return templates.TemplateResponse(request, "index.html", ctx)


@app.api_route("/s/{share_slug}", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def shared_studio_page(share_slug: str, request: Request) -> Response:
    clean_slug = re.sub(r"[^0-9a-f]", "", share_slug.lower())[:24]
    found_session = await run_in_threadpool(SHARES.load_shared_session, clean_slug) if clean_slug else None
    status_code = 200 if found_session is not None else 404
    ctx = _page_context(request, path=f"/s/{clean_slug}" if found_session else "/", shared_slug=clean_slug if found_session else "")
    # A creator's arrangement is not an official profile, even when an expired share opens the empty editor.
    ctx["is_share_page"] = True
    ctx["jsonld"] = ""
    ctx["omit_canonical"] = found_session is None
    ctx["robots_meta"] = "noindex, follow"
    ctx["page_title"] = (
        f"{found_session['title']} | Shared Arrangement | eleMusic Free MIDI Studio"
        if found_session
        else "Shared Arrangement Not Found | eleMusic Free MIDI Studio"
    )
    ctx["page_description"] = (
        "Open, play, edit, and export this shared multi-track arrangement as .midi, .mid, Vector PDF sheet music, or MusicXML in eleMusic Free MIDI Studio."
    )
    resp = templates.TemplateResponse(request, "index.html", ctx, status_code=status_code)
    resp.headers["X-Robots-Tag"] = "noindex"
    return resp


@app.api_route("/about", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def about_page(request: Request) -> Response:
    ctx = _page_context(request, path="/about")
    ctx["jsonld"] = SEO.build_about_jsonld()
    ctx["page_title"] = "About eleMusic Free MIDI Studio & eleMusic Inc. Services"
    ctx["page_description"] = SEO.ABOUT_DESCRIPTION
    return templates.TemplateResponse(request, "about.html", ctx)


@app.api_route("/privacy", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def privacy_page(request: Request) -> Response:
    ctx = _page_context(request, path="/privacy")
    ctx["share_days"] = SHARES.TTL_SECONDS // 86400
    ctx["jsonld"] = SEO.build_page_jsonld(path="/privacy", name="Privacy Policy | eleMusic Free MIDI Studio", breadcrumb_label="Privacy Policy")
    ctx["page_title"] = "Privacy Policy | eleMusic Free MIDI Studio"
    ctx["page_description"] = "See what stays in your browser, what goes to eleMusic Free MIDI Studio for conversion, who can open shared scores and how to request help."
    return templates.TemplateResponse(request, "privacy.html", ctx)


@app.api_route("/terms", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def terms_page(request: Request) -> Response:
    ctx = _page_context(request, path="/terms")
    ctx["jsonld"] = SEO.build_page_jsonld(path="/terms", name="Terms of Use | eleMusic Free MIDI Studio", breadcrumb_label="Terms of Use")
    ctx["page_title"] = "Terms of Use | eleMusic Free MIDI Studio"
    ctx["page_description"] = "Read the eleMusic Free MIDI Studio terms for your own music, third-party scores, exports and share links, and find the open-source software license."
    return templates.TemplateResponse(request, "terms.html", ctx)


@app.api_route("/notices", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def notices_page(request: Request) -> Response:
    ctx = _page_context(request, path="/notices")
    ctx["jsonld"] = SEO.build_page_jsonld(path="/notices", name="Open-Source & Font Notices | eleMusic Free MIDI Studio", breadcrumb_label="Notices")
    ctx["page_title"] = "Open-Source & Font Notices | eleMusic Free MIDI Studio"
    ctx["page_description"] = "Open-source software and music font attributions for eleMusic Free MIDI Studio."
    return templates.TemplateResponse(request, "notices.html", ctx)


_FRAGMENT_PATH_RE = re.compile(r"^/#[A-Za-z0-9_-]{1,64}\Z")


@app.exception_handler(StarletteHTTPException)
async def not_found_page(request: Request, exc: StarletteHTTPException) -> Response:
    """Pages get an HTML 404 with links back; /api and /static keep FastAPI's JSON error body."""
    path = request.url.path
    if exc.status_code != 404 or path.startswith(("/api/", "/static/")):
        return await http_exception_handler(request, exc)
    decoded_path = str(request.scope.get("path") or "")
    if _FRAGMENT_PATH_RE.match(decoded_path):
        # Instagram and some apps store "#" as "%23", so elemusic.studio/#songbook arrives as the path "/#songbook".
        query = str(request.url.query or "")
        target_url = f"/?{query}{decoded_path[1:]}" if query else decoded_path
        return RedirectResponse(url=target_url, status_code=302)
    ctx = _page_context(request, path="/")
    ctx["jsonld"] = ""
    ctx["omit_canonical"] = True
    ctx["robots_meta"] = "noindex, nofollow"
    ctx["page_title"] = "Page not found | eleMusic Free MIDI Studio"
    ctx["page_description"] = "This page does not exist on elemusic.studio. Open the free MIDI studio, the ringtone maker or the PDF to MIDI converter instead."
    resp = templates.TemplateResponse(request, "not_found.html", ctx, status_code=404)
    resp.headers["X-Robots-Tag"] = "noindex"
    return resp


def _make_workflow_handler(slug: str):
    async def _workflow_page(request: Request) -> Response:
        wf = WF.WORKFLOW_PAGES[slug]
        ctx = _page_context(request, path=wf["path"])
        ctx["workflow"] = wf
        ctx["jsonld"] = WF.build_workflow_jsonld(wf)
        ctx["page_title"] = wf["page_title"]
        ctx["page_description"] = wf["page_description"]
        return templates.TemplateResponse(request, "workflow.html", ctx)

    _workflow_page.__name__ = f"workflow_{slug.replace('-', '_')}"
    return _workflow_page


for _wf_slug, _wf_meta in WF.WORKFLOW_PAGES.items():
    app.api_route(_wf_meta["path"], methods=["GET", "HEAD"], response_class=HTMLResponse)(
        _make_workflow_handler(_wf_slug)
    )


@app.api_route("/songbook", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def songbook_index_page(request: Request) -> Response:
    entries = SBP.list_songbook_entries()
    ctx = _page_context(request, path="/songbook")
    ctx["grouped_entries"] = SBP.group_songbook_by_category(entries)
    ctx["songbook_faqs"] = SBP.SONGBOOK_FAQS
    ctx["jsonld"] = SBP.build_songbook_index_jsonld(entries)
    ctx["page_title"] = "Free 24-Piece Piano & MIDI Songbook | eleMusic Studio"
    ctx["page_description"] = (
        "Play 24 public-domain and studio scores free in your browser with 61-key LED Wait-for-Note piano "
        "lessons, part isolation, and .midi / PDF downloads."
    )
    return templates.TemplateResponse(request, "songbook_index.html", ctx)


@app.api_route("/songbook/{song_id}", methods=["GET", "HEAD"], response_class=HTMLResponse)
async def songbook_detail_page(song_id: str, request: Request) -> Response:
    entry = SBP.get_songbook_entry(song_id)
    if entry is None:
        raise StarletteHTTPException(status_code=404, detail="Songbook piece not found.")
    if song_id != entry["id"]:
        query = f"?{request.url.query}" if request.url.query else ""
        return RedirectResponse(url=f"{entry['path']}{query}", status_code=301)
    ctx = _page_context(request, path=entry["path"])
    ctx["song"] = entry
    ctx["song_faqs"] = SBP.build_song_faqs(entry)
    ctx["related_songs"] = SBP.related_lessons(entry)
    ctx["jsonld"] = SBP.build_songbook_detail_jsonld(entry)
    ctx["page_title"] = f"{entry['title']}: Free Sheet Music & MIDI"
    ctx["page_description"] = entry["page_description"]
    return templates.TemplateResponse(request, "songbook_detail.html", ctx)


# ---- SEO, AEO & Brand Root Assets ---------------------------------------------------------------

@app.api_route("/robots.txt", methods=["GET", "HEAD"], response_class=PlainTextResponse)
async def robots_txt() -> Response:
    return PlainTextResponse(SEO.ROBOTS_TXT, headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/fb024fc7dbc7f0e9974c9057f5d3e5bf.txt", methods=["GET", "HEAD"], response_class=PlainTextResponse)
async def indexnow_key() -> Response:
    return PlainTextResponse("fb024fc7dbc7f0e9974c9057f5d3e5bf\n", headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/sitemap.xml", methods=["GET", "HEAD"])
async def sitemap_xml() -> Response:
    return Response(content=SEO.SITEMAP_XML, media_type="application/xml; charset=utf-8", headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/.well-known/mcp.json", methods=["GET", "HEAD"])
async def mcp_manifest() -> FileResponse:
    return FileResponse(
        APP_DIR / "mcp.json", media_type="application/json",
        headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600"},
    )


@app.api_route("/llms.txt", methods=["GET", "HEAD"], response_class=PlainTextResponse)
async def llms_txt() -> Response:
    return PlainTextResponse(SEO.LLMS_TXT, headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/llms-full.txt", methods=["GET", "HEAD"], response_class=PlainTextResponse)
async def llms_full_txt() -> Response:
    return PlainTextResponse(SEO.LLMS_FULL_TXT, headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/manifest.json", methods=["GET", "HEAD"])
async def manifest_json() -> Response:
    return Response(content=SEO.MANIFEST_JSON, media_type="application/manifest+json; charset=utf-8", headers={"Cache-Control": "public, max-age=3600"})


@app.api_route("/favicon.ico", methods=["GET", "HEAD"])
async def favicon_ico() -> FileResponse:
    return FileResponse(STATIC_DIR / "brand/favicon.ico", media_type="image/x-icon", headers={"Cache-Control": "public, max-age=0, must-revalidate"})


@app.api_route("/favicon.svg", methods=["GET", "HEAD"])
async def favicon_svg() -> FileResponse:
    return FileResponse(STATIC_DIR / "brand/favicon.svg", media_type="image/svg+xml", headers={"Cache-Control": "public, max-age=0, must-revalidate"})


@app.api_route("/apple-touch-icon.png", methods=["GET", "HEAD"])
async def apple_touch_icon() -> FileResponse:
    return FileResponse(STATIC_DIR / "brand/apple-touch-icon.png", media_type="image/png", headers={"Cache-Control": "public, max-age=0, must-revalidate"})


@app.api_route("/logo-512.png", methods=["GET", "HEAD"])
async def logo_512() -> FileResponse:
    return FileResponse(STATIC_DIR / "brand/logo-512.png", media_type="image/png", headers={"Cache-Control": "public, max-age=0, must-revalidate"})


@app.api_route("/og-image.png", methods=["GET", "HEAD"])
async def og_image() -> FileResponse:
    return FileResponse(STATIC_DIR / "brand/og-image.png", media_type="image/png", headers={"Cache-Control": "public, max-age=0, must-revalidate"})


# ---- Symbolic MIDI Studio & Sheet Music Backend API (Zero AI) -----------------------------------

@app.get("/api/info")
async def api_info() -> JSONResponse:
    return JSONResponse({
        "ok": True,
        "name": SEO.SITE_NAME,
        "version": __version__,
        "ai": False,
        "import_formats": [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".svg", ".pdf", ".musicxml", ".mxl", ".xml", ".mid", ".midi", ".abc", ".wav", ".json"],
        "export_formats": [".midi", ".mid", ".pdf", ".musicxml", ".mxl", ".svg", ".png", ".abc", ".wav", ".json"],
        "meters": list(ME.SUPPORTED_METERS),
        "patches": list(ME.PATCH_GM_PROGRAM.keys()),
        "percussion_voices": [
            {"id": p["id"], "name": p["name"], "midi": p["midi"], "kind": p["kind"]}
            for p in ME.PERC_VOICES
        ],
        "templates": TCAT.list_templates(),
        "paid_services": [
            {"id": s["id"], "name": s["name"], "url": s["url"]}
            for s in SEO.PAID_SERVICES
        ],
        "clean_ringtone_rip": RR.capability_info(),
    })


@app.get("/api/templates")
async def api_templates_list() -> JSONResponse:
    return JSONResponse({"ok": True, "templates": TCAT.list_templates()})


@app.get("/api/templates/{template_id}")
async def api_template_detail(template_id: str) -> JSONResponse:
    found = TCAT.get_template(template_id)
    if found is None:
        return JSONResponse({"ok": False, "error": "not_found", "message": "Starter template not found."}, status_code=404)
    return JSONResponse({"ok": True, **found})


@app.post("/api/import")
async def api_import_file(request: Request) -> JSONResponse:
    try:
        raw = await _read_bounded_body(request, MAX_IMPORT_BYTES)
    except _PayloadTooLargeError:
        return JSONResponse({"ok": False, "error": "file_too_large", "message": "Choose a score or audio file up to 25 MB."}, status_code=413)
    except ValueError:
        return JSONResponse({"ok": False, "error": "invalid_request", "message": "Invalid file length."}, status_code=400)
    if not raw:
        return JSONResponse({"ok": False, "error": "empty_file", "message": "Uploaded file is empty."}, status_code=400)

    practice_parts = request.headers.get("x-practice-parts") == "1"
    raw_name = unquote(request.headers.get("x-file-name", "imported.mid")).strip()
    base_name = Path(raw_name).name or "imported.mid"
    stem = Path(base_name).stem[:80] or "Imported Score"
    ext = Path(base_name).suffix.lower()

    def _do_import() -> dict:
        if practice_parts:
            session, summary = practice.import_parts(raw, ext=ext, fallback_title=stem)
        elif raw[:4] == b"MThd" or ext in (".mid", ".midi"):
            session = ME.import_midi_to_session(raw, fallback_title=stem)
            summary = {
                "kind": "midi",
                "engine": "smf-480ppq",
                "bpm": session["bpm"],
                "meter": session["meter"],
                "key": session["key"],
                "bars": session["bars"],
                "total_notes": session["stats"]["total_notes"],
            }
        elif ext == ".mxl" or raw[:4] == b"PK\x03\x04":
            session, summary = ME.import_musicxml_bytes_to_session(raw, filename=base_name, fallback_title=stem)
        elif ext in (".musicxml", ".xml") or raw.lstrip()[:5] in (b"<?xml", b"<scor"):
            session, summary = ME.import_musicxml_bytes_to_session(raw, filename=base_name, fallback_title=stem)
        elif ext == ".abc":
            abc_text = raw.decode("utf-8", errors="replace")
            parsed_abc = ME._parse_sheetsage_abc(abc_text)
            session, summary = ME.sheet_abc_to_midi_studio_session(abc_text, fallback_title=parsed_abc.get("title") or stem)
        elif ext == ".wav" or (raw[:4] == b"RIFF" and raw[8:12] == b"WAVE"):
            session, summary = ADSP.import_wav_bytes_to_session(raw, fallback_title=stem)
        else:
            doc = json.loads(raw.decode("utf-8"))
            if isinstance(doc, dict) and isinstance(doc.get("session"), dict):
                doc = doc["session"]
            session = ME.normalize_session(doc)
            summary = {
                "kind": "session",
                "engine": "json",
                "bpm": session["bpm"],
                "meter": session["meter"],
                "key": session["key"],
                "bars": session["bars"],
                "total_notes": session["stats"]["total_notes"],
            }
        # Rehearsal follows the score exactly and needs no inferred accompaniment.
        chords_ev = [] if practice_parts else ME.extract_session_harmony(session)[0]
        return {
            "ok": True,
            "session": session,
            "summary": summary,
            "detected_chords": [{"onset_q": float(w), "symbol": sym} for w, sym in chords_ev],
        }

    if raw.lstrip().startswith(b"%PDF-"):
        return JSONResponse({
            "ok": False,
            "error": "use_browser_pdf_reader",
            "message": "PDF sheet music (engraved and scanned) is transcribed directly in your browser. Use the Import Sheet / MIDI button.",
        }, status_code=400)
    if (ext in (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".svg")
            or request.headers.get("content-type", "").split(";")[0].strip().lower() == "image/svg+xml"
            or raw.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"))
            or (raw[:4] == b"RIFF" and raw[8:12] == b"WEBP")
            or (raw[4:8] == b"ftyp" and raw[8:12] in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"))):
        return JSONResponse({
            "ok": False,
            "error": "use_browser_photo_reader",
            "message": "Use Import Sheet / MIDI in the browser to read an SVG or photo of printed music on your device.",
        }, status_code=400)
    is_supported = (
        raw[:4] in (b"MThd", b"PK\x03\x04")
        or (raw[:4] == b"RIFF" and raw[8:12] == b"WAVE")
        or raw.lstrip()[:5] in (b"<?xml", b"<scor")
        or ext in (".mid", ".midi", ".mxl", ".musicxml", ".xml", ".abc", ".wav", ".json", ".elemusic-midi", ".elemusic-score")
    )
    if not is_supported:
        return JSONResponse({
            "ok": False,
            "error": "unsupported_format",
            "message": "Choose a PDF (.pdf), MusicXML (.musicxml / .mxl / .xml), MIDI (.mid / .midi), ABC (.abc), WAV (.wav), or Studio JSON file.",
        }, status_code=415)

    try:
        payload = await run_in_threadpool(_do_import)
        return JSONResponse(payload)
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError, LookupError, EOFError) as exc:
        return JSONResponse({"ok": False, "error": "import_failed", "message": str(exc)}, status_code=400)


@app.post("/api/export/midi")
async def api_export_midi(request: Request) -> Response:
    try:
        doc = await _read_bounded_json(request)
        raw_sess = doc.get("session") if isinstance(doc.get("session"), dict) else doc
        backing_only = bool(doc.get("backing_only", False))
        fmt_type = ME._safe_int(doc.get("format"), 1)
        ext_choice = ".midi" if str(doc.get("extension") or ".midi").strip().lower() == ".midi" else ".mid"
        expand_loop = bool(doc.get("expand_loop", False))

        def _do_export_midi() -> tuple[bytes, dict]:
            session = ME.normalize_session(raw_sess)
            if expand_loop:
                session = ME.expand_short_loop_session(session)
            if session["stats"]["total_notes"] <= 0 and not session.get("chord_overrides"):
                raise ME.MidiStudioError("Play, draw, or import notes before exporting MIDI.")
            if backing_only:
                session = ME.ensure_backing_tracks_populated(session)
            if fmt_type == 0:
                return ME.export_session_to_format0_midi_bytes(session, backing_only=backing_only), session
            return ME.export_session_to_midi_bytes(session, route_a_safe=False, backing_only=backing_only), session

        midi_bytes, session = await run_in_threadpool(_do_export_midi)
        slug = _safe_slug(session["title"])
        suffix = ".backing" if backing_only else (".fmt0" if fmt_type == 0 else "")
        filename = f"{slug}-{session['bpm']}bpm{suffix}{ext_choice}"
        return Response(
            content=midi_bytes,
            media_type="audio/midi",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "Cache-Control": "no-store",
            },
        )
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "export_failed", "message": str(exc)}, status_code=400)


@app.post("/api/export/mxl")
async def api_export_mxl(request: Request) -> Response:
    try:
        doc = await _read_bounded_json(request)
        xml_text = str(doc.get("musicxml") or "").strip()
        if not xml_text or "<score-partwise" not in xml_text:
            return JSONResponse({"ok": False, "error": "invalid_musicxml", "message": "Valid partwise MusicXML text is required."}, status_code=400)
        title = str(doc.get("title") or "midi-studio")
        slug = _safe_slug(title)
        mxl_bytes = await run_in_threadpool(ME.pack_musicxml_to_mxl_bytes, xml_text, inner_filename=f"{slug}.musicxml")
        return Response(
            content=mxl_bytes,
            media_type="application/vnd.recordare.musicxml",
            headers={
                "Content-Disposition": f'attachment; filename="{slug}-sheet-music.mxl"',
                "Cache-Control": "no-store",
            },
        )
    except (ME.MidiStudioError, ValueError, TypeError) as exc:
        return JSONResponse({"ok": False, "error": "export_failed", "message": str(exc)}, status_code=400)


@app.post("/api/export/abc")
async def api_export_abc(request: Request) -> Response:
    try:
        doc = await _read_bounded_json(request)
        raw_sess = doc.get("session") if isinstance(doc.get("session"), dict) else doc

        def _do_abc() -> tuple[str, str]:
            session = ME.normalize_session(raw_sess)
            return ME.export_session_to_abc(session), _safe_slug(session["title"])

        abc_text, slug = await run_in_threadpool(_do_abc)
        return Response(
            content=abc_text.encode("utf-8"),
            media_type="text/vnd.abc; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{slug}.abc"',
                "Cache-Control": "no-store",
            },
        )
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "export_failed", "message": str(exc)}, status_code=400)


@app.post("/api/export/wav")
async def api_export_wav(request: Request) -> Response:
    try:
        doc = await _read_bounded_json(request)
        raw_sess = doc.get("session") if isinstance(doc.get("session"), dict) else doc
        backing_only = bool(doc.get("backing_only", False))

        def _do_wav() -> tuple[bytes, dict]:
            session = ME.normalize_session(raw_sess)
            if session["stats"]["total_notes"] <= 0 and not (backing_only and session.get("chord_overrides")):
                raise ME.MidiStudioError("Play or draw notes before exporting WAV audio.")
            return ME.synthesize_session_wav_bytes(session, backing_only=backing_only), session

        wav_bytes, session = await run_in_threadpool(_do_wav)
        slug = _safe_slug(session["title"])
        suffix = "-backing" if backing_only else ""
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "Content-Disposition": f'attachment; filename="{slug}-{session["bpm"]}bpm{suffix}.wav"',
                "Cache-Control": "no-store",
            },
        )
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "export_failed", "message": str(exc)}, status_code=400)


@app.post("/api/score/clean")
async def api_score_clean(request: Request) -> JSONResponse:
    """100% deterministic Lerdahl-Jackendoff + Viterbi timing, pickup & rest cleaner (zero AI)."""
    try:
        doc = await _read_bounded_json(request)
        tracks = doc.get("tracks")
        if not isinstance(tracks, list):
            return JSONResponse({"ok": False, "error": "invalid_tracks", "message": "Tracks array is required."}, status_code=400)
        res = await run_in_threadpool(
            lambda: SC.clean_score_symbolic(
                tracks=tracks,
                bpm=max(36, min(260, ME._safe_int(doc.get("bpm"), 120))),
                meter=str(doc.get("meter") or "4/4"),
                bars=max(1, min(512, ME._safe_int(doc.get("bars"), 8))),
                key=str(doc.get("key") or "auto"),
                mode=str(doc.get("mode") or "auto"),
                title=str(doc.get("title") or "Studio Arrangement"),
            )
        )
        return JSONResponse(res)
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "clean_failed", "message": str(exc)}, status_code=400)


@app.post("/api/session/analyze")
async def api_session_analyze(request: Request) -> JSONResponse:
    try:
        doc = await _read_bounded_json(request)
        raw_sess = doc.get("session") if isinstance(doc.get("session"), dict) else doc
        expand = bool(doc.get("expand_loop", False))

        def _do_analyze() -> dict:
            session = ME.normalize_session(raw_sess)
            if expand:
                session = ME.expand_short_loop_session(session)
            chords_ev, ext_colors = ME.extract_session_harmony(session)
            analysis = ME.analyze_arrangement(session)
            return {
                "ok": True,
                "session": session,
                "key": session["key"],
                "key_full": "C pentatonic" if session["key"] == "pent" else ME.key_to_score_language(session["key"]),
                "detected_chords": [{"onset_q": float(w), "symbol": sym} for w, sym in chords_ev],
                "extension_colors": ext_colors,
                "analysis": analysis,
            }

        return JSONResponse(await run_in_threadpool(_do_analyze))
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "analyze_failed", "message": str(exc)}, status_code=400)


@app.post("/api/share")
async def api_create_share(request: Request) -> JSONResponse:
    try:
        doc = await _read_bounded_json(request)
        raw_sess = doc.get("session") if isinstance(doc.get("session"), dict) else doc
        saved = await run_in_threadpool(SHARES.save_shared_session, raw_sess)
        slug = saved["slug"]
        return JSONResponse({
            "ok": True,
            **saved,
            "path": f"/s/{slug}",
            "url": f"{security.canonical_origin()}/s/{slug}",
        })
    except (ME.MidiStudioError, ValueError, TypeError, OverflowError) as exc:
        return JSONResponse({"ok": False, "error": "share_failed", "message": str(exc)}, status_code=400)


@app.get("/api/share/{share_slug}")
async def api_get_share(share_slug: str) -> JSONResponse:
    session = await run_in_threadpool(SHARES.load_shared_session, share_slug)
    if session is None:
        return JSONResponse({"ok": False, "error": "not_found", "message": "Shared arrangement was not found or has expired."}, status_code=404)
    chords_ev, _ = await run_in_threadpool(ME.extract_session_harmony, session)
    return JSONResponse({
        "ok": True,
        "slug": share_slug,
        "session": session,
        "detected_chords": [{"onset_q": float(w), "symbol": sym} for w, sym in chords_ev],
    })


@app.post("/api/ringtone/transcribe")
async def api_ringtone_transcribe(request: Request) -> JSONResponse:
    """Opt-in clean-room vocal/lead + band ringtone transcriber for Free MIDI Studio."""
    if not RR.capability_info().get("available"):
        request.state.studio_disabled = True
        return JSONResponse(
            {
                "ok": False,
                "error": "clean_rip_disabled",
                "message": "Clean-room server ringtone transcription is not enabled on this server.",
            },
            status_code=503,
        )

    raw_name = unquote(request.headers.get("x-file-name", "ringtone.mp3")).strip() or "ringtone.mp3"
    try:
        start_s = float(request.headers.get("x-start-sec", "0") or 0.0)
        duration_s = float(request.headers.get("x-duration-sec", "24") or 24.0)
    except ValueError:
        return JSONResponse({"ok": False, "error": "bad_window", "message": "Start and duration must be valid numbers."}, status_code=400)
    if not (math.isfinite(start_s) and math.isfinite(duration_s)) or start_s < 0.0 or start_s > 600.0 or duration_s <= 0.0 or duration_s > 60.0:
        return JSONResponse({"ok": False, "error": "bad_window", "message": "Start and duration must be finite values within range."}, status_code=400)
    auto_hook = request.headers.get("x-auto-hook", "0").strip().lower() in {"1", "true", "yes"}

    client_ip = security.client_ip(request)
    try:
        RR.check_rate_limit(client_ip)
    except RR.RateLimitExceeded as exc:
        return JSONResponse({"ok": False, "error": "rate_limited", "rate_limited": True, "message": str(exc)}, status_code=429)

    try:
        raw = await _read_bounded_body(request, RR.MAX_RINGTONE_AUDIO_BYTES)
    except _PayloadTooLargeError:
        return JSONResponse({"ok": False, "error": "file_too_large", "message": "Choose an audio file up to 25 MB."}, status_code=413)
    except ValueError as exc:
        return JSONResponse({"ok": False, "error": "bad_request", "message": str(exc)}, status_code=400)
    if not raw:
        return JSONResponse({"ok": False, "error": "empty_file", "message": "Uploaded audio file is empty."}, status_code=400)

    try:
        await asyncio.wait_for(_RINGTONE_RIP_SEM.acquire(), timeout=15.0)
    except asyncio.TimeoutError:
        return JSONResponse(
            {"ok": False, "error": "server_busy", "message": "Ringtone transcriber is busy; falling back to local browser analysis."},
            status_code=503,
        )

    recorded_ts: float | None = None
    try:
        try:
            recorded_ts = RR.check_and_record_rate_limit(client_ip)
        except RR.RateLimitExceeded as exc:
            return JSONResponse({"ok": False, "error": "rate_limited", "rate_limited": True, "message": str(exc)}, status_code=429)

        def _run_rip() -> dict:
            doc = RR.transcribe_audio_bytes(
                raw,
                filename=raw_name,
                start_s=start_s,
                duration_s=duration_s,
                auto_hook=auto_hook,
            )
            if isinstance(doc.get("session"), dict):
                doc["session"] = ME.normalize_session(doc["session"])
            return doc

        try:
            payload = await run_in_threadpool(_run_rip)
            return JSONResponse(payload)
        except PermissionError:
            request.state.studio_disabled = True
            if recorded_ts is not None:
                RR.refund_global_rate_limit_hit(recorded_ts)
            return JSONResponse({"ok": False, "error": "clean_rip_disabled", "message": "Server transcription is unavailable. Use local analysis."}, status_code=503)
        except RR.UpstreamRipError:
            if recorded_ts is not None:
                RR.refund_global_rate_limit_hit(recorded_ts)
            return JSONResponse({"ok": False, "error": "upstream_unavailable", "message": "The transcription service is temporarily unavailable. Use local analysis."}, status_code=502)
        except (ME.MidiStudioError, ValueError, TypeError, subprocess.TimeoutExpired) as exc:
            if recorded_ts is not None:
                RR.refund_global_rate_limit_hit(recorded_ts)
            if isinstance(exc, subprocess.TimeoutExpired):
                diagnostics._report("server", "api_ringtone_transcribe", "timeout")
            # The exception may contain the source filename, command or worker output.
            return JSONResponse({"ok": False, "error": "transcribe_failed", "message": "We could not transcribe this recording. Try local analysis or choose a different file."}, status_code=400)
    finally:
        _RINGTONE_RIP_SEM.release()
