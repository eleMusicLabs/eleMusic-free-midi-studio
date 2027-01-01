"""Comprehensive backend API, SEO/AEO, security header, and format round-trip tests."""
from __future__ import annotations

from hashlib import sha256
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app.main import app

ROOT_DIR = Path(__file__).resolve().parents[1]
client = TestClient(app)


def test_health_and_root_assets() -> None:
    r = client.get("/healthz")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["ai"] is False
    assert body["templates"] >= 24

    for route, expected_ct in [
        ("/robots.txt", "text/plain"),
        ("/sitemap.xml", "application/xml"),
        ("/llms.txt", "text/plain"),
        ("/llms-full.txt", "text/plain"),
        ("/manifest.json", "application/manifest+json"),
        ("/favicon.ico", "image/x-icon"),
        ("/favicon.svg", "image/svg+xml"),
        ("/apple-touch-icon.png", "image/png"),
        ("/logo-512.png", "image/png"),
        ("/og-image.png", "image/png"),
        ("/static/app/ele-social.css", "text/css"),
        ("/static/brand/ele-social.svg", "image/svg+xml"),
        ("/static/app/local-pdf.mjs", "javascript"),
        ("/static/app/local-photo.mjs", "javascript"),
    ]:
        res = client.get(route)
        assert res.status_code == 200, f"Failed GET {route}"
        assert expected_ct in res.headers.get("content-type", ""), f"Bad content-type on {route}: {res.headers.get('content-type')}"
        assert len(res.content) > 20
        head_res = client.head(route)
        assert head_res.status_code == 200, f"Failed HEAD {route}"
    assert client.head("/").status_code == 200
    assert client.head("/healthz").status_code == 200


def test_score_photo_import_uses_device_reader() -> None:
    assert {".svg", ".jpeg", ".png", ".webp", ".heic"}.issubset(client.get("/api/info").json()["import_formats"])
    result = client.post("/api/import", content=(ROOT_DIR / "tests/fixtures/printed-duet.png").read_bytes())
    assert result.status_code == 400
    assert result.json()["error"] == "use_browser_photo_reader"
    svg = (ROOT_DIR / "tests/fixtures/printed-duet.svg").read_bytes()
    for headers in ({"content-type": "image/svg+xml; charset=utf-8"}, {"x-file-name": "duet.SVG"}):
        result = client.post("/api/import", content=svg, headers=headers)
        assert result.status_code == 400
        assert result.json()["error"] == "use_browser_photo_reader"



def test_pages_seo_aeo_and_paid_service_links() -> None:
    for path in ["/", "/about", "/privacy", "/terms", "/notices"]:
        res = client.get(path, headers={"Host": "elemusic.studio", "X-Forwarded-Proto": "https"})
        assert res.status_code == 200
        html = res.text
        assert "Content-Security-Policy" in res.headers
        assert "script-src 'self'" in res.headers["Content-Security-Policy"]
        assert "style-src 'self'" in res.headers["Content-Security-Policy"]
        assert "Strict-Transport-Security" in res.headers
        assert "https://create.elemusiclabs.com/login" in html
        assert "https://elemusic.fm" in html
        assert "https://github.com/eleMusicLabs/eleMusic-free-midi-studio" in html
        assert "eleMusic-AI" not in html
        assert "application/ld+json" in html

    home_html = client.get("/").text
    assert "eleMusic Free MIDI Studio" in home_html
    assert "eleMusic Create (Songs &amp; Albums)" in home_html
    assert 'href="https://create.elemusiclabs.com/?release=album"' in home_html
    assert "https://create.elemusiclabs.com/login?utm_source=elemusic.studio" in home_html
    assert "studio.elemusiclabs.com" not in home_html
    assert "ms-note-labels-btn" in home_html
    assert "ms-note-labels-top-btn" in home_html
    assert "ms-kbd-toggle-btn" in home_html
    assert "ms-learn-toggle-btn" in home_html
    assert "ms-songbook-btn" in home_html
    assert "ms-keylights-btn" in home_html

    m = re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', home_html, re.S)
    assert m is not None
    jsonld = json.loads(m.group(1))
    graph_types: set[str] = set()
    for node in jsonld.get("@graph", []):
        t = node.get("@type")
        if isinstance(t, list):
            graph_types.update(str(x) for x in t)
        elif t:
            graph_types.add(str(t))
    assert {"Organization", "WebApplication", "HowTo", "FAQPage"}.issubset(graph_types)

    llms = client.get("/llms.txt").text
    assert "https://elemusiclabs.com" in llms
    assert "https://elemusic.fm" in llms
    assert "https://www.crunchbase.com/organization/elemusic" in llms
    assert "zero AI" in llms or "Zero AI" in llms


def test_dedicated_workflow_pages_and_sitemap() -> None:
    workflow_paths = [
        "/pdf-sheet-music-to-midi",
        "/sheet-music-photo-to-musicxml",
        "/online-midi-editor",
        "/musicxml-viewer",
        "/free-ringtone-maker",
        "/choir-practice-tracks",
    ]
    sitemap = client.get("/sitemap.xml").text
    for path in workflow_paths:
        assert f"<loc>https://elemusic.studio{path}</loc>" in sitemap
        res = client.get(path, headers={"Host": "elemusic.studio", "X-Forwarded-Proto": "https"})
        assert res.status_code == 200, path
        assert client.head(path).status_code == 200, path
        html = res.text
        assert "\u2014" not in html and "\u2013" not in html, f"Em/en dash found in {path}"
        assert f'rel="canonical" href="https://elemusic.studio{path}"' in html
        assert 'id="wf-dropzone"' in html
        assert "/static/app/workflow-launch.js" in html
        assert "style=" not in html, f"Inline style violates CSP on {path}"
        m = re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', html, re.S)
        assert m is not None, path
        doc = json.loads(m.group(1))
        types: set[str] = set()
        for node in doc.get("@graph", []):
            t = node.get("@type")
            if isinstance(t, list):
                types.update(str(x) for x in t)
            elif t:
                types.add(str(t))
        assert {"WebPage", "BreadcrumbList", "WebApplication", "HowTo", "FAQPage"}.issubset(types), (path, types)

    js_res = client.get("/static/app/workflow-launch.js")
    assert js_res.status_code == 200
    assert "elemusic_workflow_handoff_v1" in js_res.text


def test_www_canonical_redirect_and_csrf_origin_guard() -> None:
    r = client.get("/about?ref=test", headers={"Host": "www.elemusic.studio"}, follow_redirects=False)
    assert r.status_code == 301
    assert r.headers["location"] == "https://elemusic.studio/about?ref=test"

    bad = client.post(
        "/api/score/clean",
        json={"tracks": []},
        headers={"Host": "elemusic.studio", "Origin": "https://evil.example.com"},
    )
    assert bad.status_code == 403


def test_templates_and_all_export_import_roundtrips() -> None:
    info = client.get("/api/info").json()
    assert info["ok"] is True
    assert info["ai"] is False
    assert ".midi" in info["export_formats"]
    assert ".pdf" in info["export_formats"]

    tpl_res = client.get("/api/templates/ode-to-joy")
    assert tpl_res.status_code == 200
    tpl = tpl_res.json()
    session = tpl["session"]
    orig_notes = session["stats"]["total_notes"]
    assert orig_notes >= 60

    # 1. Export Format-1 .midi and .mid + Harmony .midi + Format-0 .mid
    for payload, expected_ext in [
        ({"session": session, "extension": ".midi"}, ".midi"),
        ({"session": session, "extension": ".mid"}, ".mid"),
        ({"session": session, "extension": ".midi", "backing_only": True}, ".backing.midi"),
        ({"session": session, "extension": ".mid", "format": 0}, ".fmt0.mid"),
    ]:
        exp = client.post("/api/export/midi", json=payload)
        assert exp.status_code == 200
        assert exp.content[:4] == b"MThd"
        assert expected_ext in exp.headers.get("content-disposition", "")

        imp = client.post("/api/import", content=exp.content, headers={"X-File-Name": f"score{expected_ext}"})
        assert imp.status_code == 200
        imp_json = imp.json()
        assert imp_json["ok"] is True
        assert imp_json["session"]["stats"]["total_notes"] > 0

    # 2. Export & Import ABC notation
    abc_exp = client.post("/api/export/abc", json={"session": session})
    assert abc_exp.status_code == 200
    assert b"X:1" in abc_exp.content
    abc_imp = client.post("/api/import", content=abc_exp.content, headers={"X-File-Name": "ode.abc"})
    assert abc_imp.status_code == 200
    assert abc_imp.json()["session"]["stats"]["total_notes"] >= 60

    # 3. Export & Import MusicXML (.musicxml and compressed .mxl)
    sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>MusicXML Roundtrip</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>4</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>quarter</type></note>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><type>quarter</type></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>8</duration><type>half</type></note>
    </measure>
  </part>
</score-partwise>"""
    xml_imp = client.post("/api/import", content=sample_xml.encode("utf-8"), headers={"X-File-Name": "test.musicxml"})
    assert xml_imp.status_code == 200
    assert xml_imp.json()["session"]["stats"]["total_notes"] == 3

    mxl_exp = client.post("/api/export/mxl", json={"title": "MusicXML Roundtrip", "musicxml": sample_xml})
    assert mxl_exp.status_code == 200
    assert mxl_exp.content[:4] == b"PK\x03\x04"
    mxl_imp = client.post("/api/import", content=mxl_exp.content, headers={"X-File-Name": "test.mxl"})
    assert mxl_imp.status_code == 200
    assert mxl_imp.json()["session"]["stats"]["total_notes"] == 3

    # 4. Export & Import Stereo WAV audio
    mini_melody = {
        "title": "Synth Melody",
        "bpm": 120,
        "meter": "4/4",
        "bars": 2,
        "tracks": {
            "lead": {
                "patch": "flute",
                "notes": [
                    {"midi": 64, "onset_q": 0.0, "dur_q": 1.0, "velocity": 108},
                    {"midi": 67, "onset_q": 1.5, "dur_q": 1.0, "velocity": 108},
                    {"midi": 72, "onset_q": 3.0, "dur_q": 1.5, "velocity": 110},
                ],
            }
        },
    }
    wav_exp = client.post("/api/export/wav", json={"session": mini_melody})
    assert wav_exp.status_code == 200
    assert wav_exp.content[:4] == b"RIFF"
    wav_imp = client.post("/api/import", content=wav_exp.content, headers={"X-File-Name": "melody.wav"})
    assert wav_imp.status_code == 200
    assert wav_imp.json()["session"]["stats"]["total_notes"] >= 1

    # 5. Import Studio JSON
    json_imp = client.post("/api/import", content=json.dumps({"session": session}).encode("utf-8"), headers={"X-File-Name": "ode.json"})
    assert json_imp.status_code == 200
    assert json_imp.json()["session"]["stats"]["total_notes"] == orig_notes


def test_score_clean_analyze_and_share_permalink() -> None:
    clean_res = client.post(
        "/api/score/clean",
        json={
            "title": "Sloppy Take",
            "bpm": 120,
            "meter": "4/4",
            "bars": 4,
            "mode": "auto",
            "tracks": [
                {
                    "id": "lead",
                    "role": "melody",
                    "notes": [
                        {"id": "0", "midi": 60, "onset_q": 4.03, "dur_q": 0.94, "velocity": 100},
                        {"id": "1", "midi": 64, "onset_q": 5.02, "dur_q": 0.96, "velocity": 98},
                        {"id": "2", "midi": 67, "onset_q": 6.01, "dur_q": 1.92, "velocity": 102},
                    ],
                }
            ],
        },
    )
    assert clean_res.status_code == 200
    cdata = clean_res.json()
    assert cdata["ok"] is True
    assert cdata["tracks"][0]["notes"][0]["onset_q"] == 0.0

    tpl = client.get("/api/templates/canon-in-d").json()["session"]
    an_res = client.post("/api/session/analyze", json={"session": tpl})
    assert an_res.status_code == 200
    assert an_res.json()["ok"] is True
    assert len(an_res.json()["detected_chords"]) >= 4

    sh_res = client.post("/api/share", json={"session": tpl})
    assert sh_res.status_code == 200
    slug = sh_res.json()["slug"]
    assert len(slug) >= 8

    sh_get = client.get(f"/api/share/{slug}")
    assert sh_get.status_code == 200
    assert sh_get.json()["session"]["title"] == tpl["title"]

    sh_html = client.get(f"/s/{slug}")
    assert sh_html.status_code == 200
    assert f'<meta property="og:url" content="https://elemusic.studio/s/{slug}">' in sh_html.text
    assert f'data-shared-slug="{slug}"' in sh_html.text

    missing_share = client.get("/s/nonexistent-slug-99999")
    assert missing_share.status_code == 404
    assert 'id="ms-share-unavailable" role="status">' in missing_share.text
    assert 'id="ms-share-unavailable" role="status" hidden>' in sh_html.text
    assert 'id="ms-share-unavailable"' not in client.get("/").text
    assert 'rel="canonical"' not in missing_share.text and 'property="og:url"' not in missing_share.text

    for share in (sh_html, missing_share):
        assert "noindex" in share.headers["X-Robots-Tag"]
        assert '<meta name="robots" content="noindex, follow">' in share.text
        assert "application/ld+json" not in share.text
        assert 'name="author"' not in share.text and 'name="twitter:creator"' not in share.text
        assert '<meta name="twitter:site" content="@elemusiclabs">' in share.text
        assert all("me" not in rel.split() for rel in re.findall(r'rel="([^"]+)"', share.text))
        for _, url in OFFICIAL_PROFILES + LISTEN_LINKS:
            assert f'href="{url}" target="_blank" rel="noopener"' in share.text
        assert f'href="{FEATURED_URL}" rel="noopener"' in share.text


def test_edge_cases_multipart_musicxml_corrupt_inputs_and_backing_guards() -> None:
    # 1. Multi-part MusicXML with work-title, composer, and lyrics (regression for PATCH_DISPLAY_NAMES + lyric dict leak)
    multi_xml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Chamber Trio</work-title></work>
  <identification><creator type="composer">Clara Schumann</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>Violin</part-name></score-part>
    <score-part id="P2"><part-name>Cello</part-name></score-part>
    <score-part id="P3"><part-name>Flute</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration><lyric number="1"><text>Sing</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>4</duration><lyric number="1"><text>clear</text></lyric></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>4</divisions></attributes>
      <note><pitch><step>F</step><octave>2</octave></pitch><duration>8</duration></note>
    </measure>
  </part>
  <part id="P3">
    <measure number="1">
      <attributes><divisions>4</divisions></attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration></note>
    </measure>
  </part>
</score-partwise>"""
    r_xml = client.post("/api/import", content=multi_xml.encode("utf-8"), headers={"X-File-Name": "trio.musicxml"})
    assert r_xml.status_code == 200
    sess = r_xml.json()["session"]
    assert sess["title"] == "Chamber Trio"
    assert sess["composer"] == "Clara Schumann"
    assert "Sing clear" in sess["vocal_meta"]["lyrics"]
    assert "{" not in sess["vocal_meta"]["lyrics"]
    assert sess["stats"]["total_notes"] == 4

    # 2. Malformed / truncated WAV, MXL, and ABC /0 division return clean 400 (never 500)
    bad_wav = client.post("/api/import", content=b"RIFF\x10\x00\x00\x00WAVEfmt ", headers={"X-File-Name": "trunc.wav"})
    assert bad_wav.status_code == 400
    bad_mxl = client.post("/api/import", content=b"PK\x03\x04corrupted", headers={"X-File-Name": "corrupt.mxl"})
    assert bad_mxl.status_code == 400
    zero_div_abc = b'X:1\nT:Test Tune\nC:Anon\nQ: "Allegro" 1/4=132\nM:4/4\nL:1/8\nK:F\nF/0 A2 B2 =B2 |\n'
    abc_res = client.post("/api/import", content=zero_div_abc, headers={"X-File-Name": "edge.abc"})
    assert abc_res.status_code == 200
    abc_sess = abc_res.json()["session"]
    assert abc_sess["title"] == "Test Tune"
    assert abc_sess["composer"] == "Anon"
    assert abc_sess["bpm"] == 132

    # 3. Pentatonic key preservation + ABC accidentals against key signature
    pent_exp = client.post(
        "/api/export/abc",
        json={
            "session": {
                "title": "Pent Test",
                "key": "pent",
                "bpm": 110,
                "meter": "4/4",
                "bars": 2,
                "tracks": {"lead": {"notes": [{"midi": 60, "onset_q": 0, "dur_q": 1.0}]}},
            }
        },
    )
    assert pent_exp.status_code == 200
    assert b"K:C\n" in pent_exp.content

    f_nat_exp = client.post(
        "/api/export/abc",
        json={
            "session": {
                "title": "G Major Natural F",
                "key": "G",
                "bpm": 110,
                "meter": "4/4",
                "bars": 1,
                "tracks": {"lead": {"notes": [{"midi": 65, "onset_q": 0, "dur_q": 1.0}]}},
            }
        },
    )
    assert f_nat_exp.status_code == 200
    assert b"=F" in f_nat_exp.content or b"=f" in f_nat_exp.content

    # 4. Harmony .MIDI backing_only: 400 when lead-only with no chords, 200 when chord_overrides exist
    lead_only = {"title": "Solo", "bpm": 120, "meter": "4/4", "bars": 2, "tracks": {"lead": {"notes": [{"midi": 60, "onset_q": 0, "dur_q": 1}]}}}
    assert client.post("/api/export/midi", json={"session": lead_only, "backing_only": True}).status_code == 400
    with_chords = dict(lead_only, chord_overrides=[{"bar": 0, "symbol": "Am7"}, {"bar": 1, "symbol": "Fmaj7"}])
    backing_ok = client.post("/api/export/midi", json={"session": with_chords, "backing_only": True})
    assert backing_ok.status_code == 200
    assert len(backing_ok.content) > 80

    # 5. Legal pages have per-page WebPage JSON-LD matching their own URL
    for slug_path in ["/privacy", "/terms", "/notices"]:
        p_html = client.get(slug_path, headers={"Host": "elemusic.studio", "X-Forwarded-Proto": "https"}).text
        assert f"https://elemusic.studio{slug_path}#page" in p_html

    # 6. Hugging Face Space iframe embed & SEO canonical protection
    hf_resp = client.get("/", headers={"Host": "elemusic-elemusic-free-midi-studio.hf.space", "X-Forwarded-Proto": "https"})
    assert hf_resp.status_code == 200
    assert hf_resp.headers.get("X-Robots-Tag") == "noindex"
    assert "X-Frame-Options" not in hf_resp.headers
    assert "https://huggingface.co" in hf_resp.headers.get("Content-Security-Policy", "")
    assert 'rel="canonical" href="https://eletheory.com/studio"' in hf_resp.text


def test_codebase_hygiene_zero_ai_zero_inline_styles_zero_em_dash() -> None:
    ai_re = re.compile(r"\b(openai|anthropic|gemini|claude|gpt-4|yue2|sheetsage_model|whisper|basic_pitch|mert|torch|tensorflow|onnxruntime)\b", re.I)
    secret_re = re.compile(r"(rnd_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,})")

    for p in ROOT_DIR.rglob("*"):
        if not p.is_file() or "tests" in p.parts or "__pycache__" in p.parts or ".git" in p.parts:
            continue
        if p.suffix not in {".py", ".html", ".css", ".js", ".mjs", ".md", ".yaml", ".txt"}:
            continue
        txt = p.read_text(encoding="utf-8", errors="ignore")
        assert not secret_re.search(txt), f"Potential secret found in {p}"
        if p.name not in {"vexflow.js", "THIRD-PARTY-NOTICES.md"}:
            assert "\u2014" not in txt, f"Em-dash found in {p}"
        if p.suffix == ".html" or p.name == "free-studio.js":
            assert not re.search(r"style\s*=\s*[\"\x27]", txt), f"Inline style attribute found in {p}"
        if p.name not in {"seo_content.py", "README.md", "index.html", "about.html", "THIRD-PARTY-NOTICES.md", "vexflow.js"}:
            assert not ai_re.search(txt), f"AI dependency keyword found in {p}"


def test_share_store_s3_r2_multi_instance_round_trip(monkeypatch, tmp_path) -> None:
    import httpx
    from app import share_store as SHARES

    objects: dict[str, bytes] = {}
    auth_headers: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        auth = request.headers.get("Authorization", "")
        assert auth.startswith("AWS4-HMAC-SHA256 Credential=test-access/")
        assert "x-amz-content-sha256" in request.headers
        auth_headers.append(auth)
        key = request.url.path
        if request.method == "PUT":
            objects[key] = request.content
            return httpx.Response(200)
        if request.method == "GET":
            if key not in objects:
                return httpx.Response(404)
            return httpx.Response(200, content=objects[key])
        return httpx.Response(405)

    monkeypatch.setattr(SHARES, "_HTTP_TRANSPORT", httpx.MockTransport(handler))
    monkeypatch.setenv("SHARE_S3_BUCKET", "elemusic-free-midi-shares")
    monkeypatch.setenv("SHARE_S3_ENDPOINT", "https://object.example.test")
    monkeypatch.setenv("SHARE_S3_REGION", "auto")
    monkeypatch.setenv("SHARE_S3_ACCESS_KEY_ID", "test-access")
    monkeypatch.setenv("SHARE_S3_SECRET_ACCESS_KEY", "test-secret")

    # Instance A writes share link with its own ephemeral SQLite DB
    monkeypatch.setenv("SHARE_DB_PATH", str(tmp_path / "instance-a.sqlite3"))
    tpl = client.get("/api/templates/canon-in-d").json()["session"]
    sh_res = client.post("/api/share", json={"session": tpl})
    assert sh_res.status_code == 200
    slug = sh_res.json()["slug"]
    assert f"/elemusic-free-midi-shares/free-midi-shares/{slug}.json" in objects

    # Instance B starts with an empty ephemeral SQLite DB and reads the share link via S3/R2
    monkeypatch.setenv("SHARE_DB_PATH", str(tmp_path / "instance-b.sqlite3"))
    sh_get = client.get(f"/api/share/{slug}")
    assert sh_get.status_code == 200
    assert sh_get.json()["session"]["title"] == tpl["title"]
    puts_and_gets_after_miss = len(auth_headers)
    assert puts_and_gets_after_miss == 2

    # Second read on Instance B hits local SQLite cache with zero upstream GETs
    sh_get_cached = client.get(f"/api/share/{slug}")
    assert sh_get_cached.status_code == 200
    assert len(auth_headers) == puts_and_gets_after_miss

    # Default AWS S3 mode (no SHARE_S3_ENDPOINT) resolves 'auto' region to 'us-west-2' consistently
    monkeypatch.delenv("SHARE_S3_ENDPOINT", raising=False)
    monkeypatch.delenv("SHARE_S3_REGION", raising=False)
    aws_cfg = SHARES._s3_config()
    assert aws_cfg is not None
    assert aws_cfg["region"] == "us-west-2"
    assert aws_cfg["endpoint"] == "https://s3.us-west-2.amazonaws.com"

    # Uppercase host and default :443 port normalize cleanly for SigV4 host matching
    monkeypatch.setenv("SHARE_S3_ENDPOINT", "https://OBJECT.EXAMPLE.TEST:443")
    norm_cfg = SHARES._s3_config()
    assert norm_cfg is not None and norm_cfg["endpoint"] == "https://object.example.test"


def test_file_chooser_discloses_local_and_service_conversions_before_selection() -> None:
    from html.parser import HTMLParser

    class Elements(HTMLParser):
        def __init__(self):
            super().__init__()
            self.by_id = {}

        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            if "id" in attrs:
                self.by_id[attrs["id"]] = attrs

    page = client.get("/").text
    elements = Elements()
    elements.feed(page)
    for element in ("ms-import-open-top", "ms-import-open-btn", "ms-import-file"):
        assert elements.by_id[element]["aria-describedby"] == "ms-import-privacy"
    note = re.search(r'<p id="ms-import-privacy"[^>]*>(.*?)</p>', page, re.S).group(1)
    assert "PDFs, SVG scores and score photos are read on this device" in note
    assert "MIDI, MusicXML (including MXL), ABC, WAV and Studio JSON" in note
    assert "selected file and its name to elemusic.studio" in note
    assert 'href="/privacy"' in note
    for route in ("/online-midi-editor", "/musicxml-viewer"):
        assert "file and its name to elemusic.studio for conversion" in client.get(route).text
    privacy = client.get("/privacy").text
    assert "file bytes and filename" in privacy and "single-track Format-0 MIDI" in privacy
    assert 'href="https://eletheory.com/studio/transcribe"' in privacy and "keep a WAV local" in privacy
    assert "Review exported MIDI" in privacy and "five minutes" in privacy
    assert "no music, filename or project ID" in privacy and "title, composer and track names" in privacy
    assert "sends the file and its name" in client.get("/llms.txt").text
    assert "33-tool" not in client.get("/online-midi-editor").text.lower()
    assert "entire recording and filename" in client.get("/free-ringtone-maker").text


def test_share_notice_and_editor_policies() -> None:
    from app.share_store import TTL_SECONDS

    page = client.get("/").text
    assert re.search(r'<button id="ms-share-btn"[^>]*aria-describedby="ms-share-privacy"', page)
    hint = re.search(r'<p class="hint" id="ms-share-privacy">(.*?)</p>', page, re.S)[1]
    assert "uploads your arrangement immediately" in hint and "names and lyrics" in hint
    assert "Anyone with the link" in hint and 'href="/privacy#share-links"' in hint
    privacy = client.get("/privacy").text
    assert 'id="share-links"' in privacy and f"up to {TTL_SECONDS // 86400} days" in privacy
    assert "renew the same link" in privacy and "until cleanup" in privacy
    assert 'href="https://huggingface.co/privacy"' in privacy
    assert 'href="https://create.elemusiclabs.com/privacy"' in privacy
    terms = client.get("/terms").text
    assert "You keep the rights you hold" in terms and "personal study" not in terms
    assert 'href="https://create.elemusiclabs.com/terms"' in terms
    for text in (page, terms, privacy, client.get("/llms.txt").text, client.get("/llms-full.txt").text):
        assert "https://elemusic.io/legal" in text
        assert "100% user ownership" not in text


DISCORD_PAGE = "https://elemusic.io/discord"
OFFICIAL_PROFILES = (
    ("Instagram", "https://www.instagram.com/elemusiclabs/"),
    ("TikTok", "https://www.tiktok.com/@elemusiclabs"),
    ("Facebook", "https://www.facebook.com/elemusiclabs"),
    ("X", "https://x.com/elemusiclabs"),
    ("YouTube", "https://www.youtube.com/@elemusiclabs"),
    ("LinkedIn", "https://www.linkedin.com/company/elemusic"),
    ("Reddit", "https://www.reddit.com/user/eleMusic/"),
    ("Threads", "https://www.threads.com/@elemusiclabs"),
)


LISTEN_LINKS = (
    ("Apple Music", "https://music.apple.com/us/artist/elemusic/6853031550"),
    ("Spotify", "https://open.spotify.com/artist/4XHWyIPiIkkdMh8pQEFPXJ"),
    ("Amazon Music", "https://music.amazon.com/artists/B0HY3SJ3HR/elemusic"),
)
FEATURED_URL = "https://music.amazon.com/albums/B0HY3DMVLR"
FEATURED_LABEL = "Listen to Hoy cerramos temprano by eleMusic on Amazon Music"


def _assert_in_order(haystack: str, needles: list[str], where: str) -> None:
    pos = -1
    for needle in needles:
        found = haystack.find(needle, pos + 1)
        assert found > pos, f"{needle!r} missing or out of house order in {where}"
        pos = found


def _home_organization() -> dict:
    html = client.get("/").text
    m = re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', html, re.S)
    assert m is not None
    return next(node for node in json.loads(m.group(1))["@graph"] if node.get("@type") == "Organization")


def test_official_profiles_in_house_order() -> None:
    urls = [url for _, url in OFFICIAL_PROFILES]

    same_as = _home_organization()["sameAs"]
    positions = [same_as.index(url) for url in urls]
    assert positions == list(range(positions[0], positions[0] + len(urls))), same_as

    llms_lines = [
        f"Official {label}{' Channel' if label == 'YouTube' else ''}: {url}\n" for label, url in OFFICIAL_PROFILES
    ]
    for path in ("/llms.txt", "/llms-full.txt"):
        _assert_in_order(client.get(path).text, llms_lines, path)

    assert len(same_as) == len(set(same_as))
    assert all(url not in same_as for _, url in LISTEN_LINKS)
    assert DISCORD_PAGE not in same_as
    assert FEATURED_URL not in same_as
    assert not any(re.search(r"spotify|music\.apple|music\.amazon", url, re.I) for url in same_as)


def test_social_profiles_and_listening_links_appear_once_per_public_page() -> None:
    sprite = "/static/brand/ele-social.svg"
    artwork = client.get(sprite).raise_for_status().content
    version = sha256(artwork).hexdigest()[:12]
    symbols = ET.fromstring(artwork)
    icons = {node.get("id") for node in symbols.findall("{*}symbol")}
    sitemap = ET.fromstring(client.get("/sitemap.xml").content)
    paths = [loc.text.removeprefix("https://elemusic.studio") for loc in sitemap.findall(".//{*}loc")]
    assert "/" not in paths  # Academy lists the canonical editor.
    paths.append("/")
    assert {"/about", "/privacy", "/free-ringtone-maker", "/songbook"}.issubset(paths)
    for path in paths:
        html = client.get(path).raise_for_status().text
        assert html.count('id="follow-elemusic"') == 1, path
        assert 'href="/static/app/ele-social.css?v=' in html
        container = "main" if path in ("/", "/about") else "footer"
        region = html.split(f"<{container}", 1)[1].split(f"</{container}>", 1)[0]
        block = re.search(r'<div class="ele-connect".*?</ul>\s*<div class="ele-featured">.*?</div>\s*</div>\s*</div>', region, re.S)
        assert block, path
        tree = ET.fromstring(block[0])
        links = tree.findall(".//nav//a")
        assert [a.get("href") for a in links] == [url for _, url in OFFICIAL_PROFILES], path
        for link, (name, url) in zip(links, OFFICIAL_PROFILES):
            assert html.count(f'href="{url}"') == 1, (path, name)
            assert link.get("target") == "_blank" and link.get("rel") == "me noopener"
            assert name in link.get("aria-label") and "".join(link.itertext()).strip() == name
        assert "Reddit (u/eleMusic)" in block[0]
        assert '<p class="ele-title" id="ele-stream-title">Listen to eleMusic</p>' in block[0]
        assert "coming soon" not in block[0].lower()
        community, = tree.findall('./div[@class="ele-community"]/a')
        assert community.get("href") == DISCORD_PAGE and html.count(f'href="{DISCORD_PAGE}"') == 1, path
        assert community.get("target") == "_blank" and community.get("rel") == "noopener noreferrer"
        assert "Discord for adult musicians" in "".join(community.itertext())
        assert not re.search(r"discord\.gg/|discord\.com/(?:invite|channels)/", html)
        services = tree.findall(".//ul/li/a")
        assert [a.get("href") for a in services] == [url for _, url in LISTEN_LINKS]
        for link, (name, url) in zip(services, LISTEN_LINKS):
            assert html.count(f'href="{url}"') == 1, path
            assert link.get("target") == "_blank" and link.get("rel") == "noopener"
            assert name in link.get("aria-label") and "".join(link.itertext()).strip() == name
        assert services[-1].get("aria-label") == "Listen to eleMusic on Amazon Music"
        featured = tree.find('./div[@class="ele-stream"]/div[@class="ele-featured"]')
        assert featured is not None and featured.text.strip() == "Featured album"
        album, = featured.findall("a")
        assert album.get("href") == FEATURED_URL and html.count(f'href="{FEATURED_URL}"') == 1
        assert album.get("rel") == "noopener" and album.get("aria-label") == FEATURED_LABEL
        assert album.text == "Hoy cerramos temprano"
        profiles = OFFICIAL_PROFILES + (("Discord", DISCORD_PAGE),) + LISTEN_LINKS
        for item, (name, _) in zip(links + [community] + services, profiles, strict=True):
            icon = name.lower().replace(" ", "")
            assert icon in icons
            assert item.find("svg").get("aria-hidden") == "true"
            assert item.find("svg/use").get("href") == f"{sprite}?v={version}#{icon}"


def test_company_identity_matches_home_about_and_crawler_text() -> None:
    org = _home_organization()
    assert org["@id"] == "https://elemusic.io/#organization"
    assert org["legalName"] == "eleMusic Inc."
    assert org["logo"]["url"] == "https://elemusic.io/assets/logo-512.png"
    assert {brand["name"]: brand["url"] for brand in org["brand"]} == {
        "eleMusic.fm": "https://elemusic.fm/",
        "eleMusic Create": "https://create.elemusiclabs.com/login",
        "eleMusic Free MIDI Studio": "https://elemusic.studio/",
        "eleMusic Kids": "https://elekids.org/",
        "eleMusic Academy": "https://eletheory.com/",
    }
    assert org["subOrganization"]["name"] == "eleMusic Labs"
    assert all(brand["url"] not in org["sameAs"] for brand in org["brand"])
    about = client.get("/about").text
    graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', about, re.S).group(1))["@graph"]
    assert [node for node in graph if node["@type"] == "Organization"] == [org]
    page = next(node for node in graph if node["@type"] == "AboutPage")
    assert page["relatedLink"] == DISCORD_PAGE
    assert page["publisher"] == {"@id": org["@id"]}
    assert page["publisher"] in page["about"]
    for path in ("/", "/about", "/llms.txt", "/llms-full.txt"):
        body = client.get(path).text
        assert org["description"] in body.split("</head>")[-1], path
        assert set(re.findall(r"kids ages (\d+ to \d+)", body, re.I)) == {"4 to 12"}, path
        assert "https://create.elemusiclabs.com/login" in body and "#waitlist" not in body, path
        assert "free original songs and 24/7 genre radio" in body, path
        assert "eleMusic Labs, its music research lab" in body, path


def test_spoken_name_and_alternate_name() -> None:
    line = "Pronunciation: eleMusic is said Ella-Music and always written eleMusic.\n"
    for path in ("/llms.txt", "/llms-full.txt"):
        assert "Canonical URL: https://eletheory.com/studio\n" + line in client.get(path).text
    assert _home_organization()["alternateName"] == ["eleMusic Inc."]


def test_product_urls_sit_on_their_product_nodes_not_the_organization() -> None:
    html = client.get("/").text
    m = re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', html, re.S)
    assert m is not None
    graph = json.loads(m.group(1))["@graph"]
    org = next(n for n in graph if n.get("@type") == "Organization")
    app_node = next(n for n in graph if n.get("@id") == "https://elemusic.studio/#app")
    connector = next(n for n in graph if n.get("@id") == "https://elemusic.studio/#create-mcp-connector")
    repo = "https://github.com/eleMusicLabs/eleMusic-free-midi-studio"
    space = "https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio"
    npm = "https://www.npmjs.com/package/@elemusic/mcp"
    glama = "https://glama.ai/mcp/connectors/com.elemusiclabs/mcp"
    for url in (repo, space, npm, glama):
        assert url not in org["sameAs"], url
    assert app_node["sameAs"] == [repo, space]
    assert connector["sameAs"] == [npm, glama]
    assert "https://github.com/eleMusicLabs" in org["sameAs"] and "https://huggingface.co/elemusic" in org["sameAs"]


def test_fm_marketing_lines_drop_ai_and_keep_the_disclosure_link() -> None:
    home = client.get("/").text
    for path in ("/", "/about", "/free-ringtone-maker", "/llms.txt", "/llms-full.txt"):
        body = client.get(path).text
        assert "original AI" not in body, path
    fm_card = home[home.index('<article class="paid-card">'):]
    fm_card = fm_card[: fm_card.index("</article>")]
    assert 'href="https://elemusic.fm/ai-transparency"' in fm_card
    assert ">How eleMusic.fm music is made &#8599;</a>" in fm_card
    assert "how they are made: https://elemusic.fm/ai-transparency" in home


def test_fm_product_name_is_written_elemusic_fm() -> None:
    home = client.get("/").text
    assert ">eleMusic.fm (Originals &amp; Radio)" in home
    assert ">elemusic.fm (" not in home
    assert "<h3>eleMusic.fm: " in home
    brands = {b["name"] for b in _home_organization()["brand"]}
    assert "eleMusic.fm" in brands and "elemusic.fm" not in brands
    assert "2. **eleMusic.fm (https://elemusic.fm/" in client.get("/llms.txt").text


def test_x_cards_credit_the_x_profile() -> None:
    for path in ("/", "/about", "/free-ringtone-maker"):
        assert '<meta name="twitter:site" content="@elemusiclabs">' in client.get(path).text, path


def test_song_deep_link_names_the_song_and_keeps_the_canonical() -> None:
    linked = client.get("/?song=jingle-bells").text
    assert "<title>Jingle Bells (Chorus) | Play free on elemusic.studio</title>" in linked
    assert '<meta property="og:title" content="Jingle Bells (Chorus) | Play free on elemusic.studio">' in linked
    assert 'rel="canonical" href="https://eletheory.com/studio"' in linked
    assert '<meta property="og:url" content="https://elemusic.studio/?song=jingle-bells">' in linked
    unknown = client.get("/?song=not-a-song").text
    assert '<meta property="og:url" content="https://eletheory.com/studio">' in unknown
    assert "<title>eleMusic Free MIDI Studio: Browser MIDI &amp; Sheet Music Editor</title>" in unknown


def test_unknown_pages_get_an_html_404_with_a_way_back() -> None:
    res = client.get("/ringtone", headers={"Host": "elemusic.studio", "X-Forwarded-Proto": "https"})
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("text/html")
    assert "noindex" in res.headers.get("X-Robots-Tag", "")
    assert "script-src 'self'" in res.headers["Content-Security-Policy"]
    assert 'href="/"' in res.text and 'href="/free-ringtone-maker"' in res.text
    assert "Page not found | eleMusic Free MIDI Studio" in res.text
    assert 'rel="canonical"' not in res.text
    assert 'property="og:url"' not in res.text
    assert '<meta name="robots" content="noindex, nofollow">' in res.text
    assert "style=" not in res.text and "\u2014" not in res.text and "\u2013" not in res.text
    assert client.head("/ringtone").status_code == 404

    hop = client.get("/%23songbook", follow_redirects=False)
    assert hop.status_code == 302 and hop.headers["location"] == "/#songbook"
    hop_q = client.get("/%23songbook?utm_source=ig", follow_redirects=False)
    assert hop_q.status_code == 302 and hop_q.headers["location"] == "/?utm_source=ig#songbook"
    assert client.get("/%23songbook%0a", follow_redirects=False).status_code == 404

    for path in ("/api/not-a-route", "/static/app/not-a-file.js"):
        api = client.get(path)
        assert api.status_code == 404, path
        assert api.json() == {"detail": "Not Found"}, path


def test_ringtone_page_leads_with_the_no_file_action() -> None:
    html = client.get("/free-ringtone-maker").text
    row = html[html.index('<div class="wf-cta-row">'):]
    row = row[: row.index("</div>")]
    assert row.index('href="/?launch=ringtone"') < row.index('id="wf-pick-file-btn"')
    assert '<a class="button gold-btn" href="/?launch=ringtone">' in row
    pdf = client.get("/pdf-sheet-music-to-midi").text
    assert '<button id="wf-pick-file-btn" type="button" class="button gold-btn">' in pdf


def test_social_faq_matches_visible_copy_and_crawler_references() -> None:
    home = client.get("/").text
    raw = re.search(r'<script type="application/ld\+json">(.*?)</script>', home, re.S)
    graph = json.loads(raw[1])["@graph"]
    faq = next(n for n in graph if n["@type"] == "FAQPage")
    assert faq["relatedLink"] == DISCORD_PAGE
    questions = faq["mainEntity"]
    community, = [q for q in questions if "Discord" in q["name"]]
    guidance = community["acceptedAnswer"]["text"]
    assert "Adult musicians" in guidance and "without uploading" in guidance
    follow = next(q for q in questions if q["name"] == "Where can I follow eleMusic?")
    answer = follow["acceptedAnswer"]["text"]
    assert all(name in answer for name, _ in OFFICIAL_PROFILES)
    assert all(name in answer for name, _ in LISTEN_LINKS)
    assert "coming soon" not in answer.lower()
    assert "On Amazon Music, start with Hoy cerramos temprano by eleMusic." in answer
    body = home.split("</head>")[1]
    assert follow["name"] in body and answer in body
    assert community["name"] in body and guidance in body
    for path in ("/llms.txt", "/llms-full.txt"):
        text = client.get(path).text
        assert follow["name"] in text and answer in text
        assert community["name"] in text and guidance in text and text.count(DISCORD_PAGE) == 1
        assert "## Listen to eleMusic" in text
        assert text.count(f"[{FEATURED_LABEL}]({FEATURED_URL})") == 1
        assert "[Listen to eleMusic on Amazon Music](https://music.amazon.com/artists/B0HY3SJ3HR/elemusic)" in text
        assert "elemusic.fm/about#amazon-music" not in text
        for name, url in LISTEN_LINKS:
            assert text.count(f"{name}]({url})") == 1


def test_links_to_elemusiclabs_carry_utm_content_per_placement() -> None:
    home = client.get("/").text
    base = "utm_source=elemusic.studio&amp;utm_medium=referral&amp;utm_campaign=free_midi_studio&amp;utm_content="
    assert 'href="https://create.elemusiclabs.com/login?' + base + 'home_card"' in home
    assert 'data-academy="export"' in home and "utm_content=midi_export" not in home
    assert 'href="https://elemusiclabs.com/midi-studio/?' + base + 'home_card_guide"' in home
    assert 'href="https://elemusiclabs.com/create/?' + base + 'home_guide"' in home
    ringtone = client.get("/free-ringtone-maker").text
    assert 'href="https://create.elemusiclabs.com/login?' + base + 'workflow_free_ringtone_maker_create"' in ringtone
    hrefs = re.findall(r'href="(https://elemusiclabs\.com/[^"]*)"', home + ringtone)
    assert hrefs and all("utm_content=" in h for h in hrefs), hrefs


def test_create_links_offer_direct_signup_across_pages_and_crawler_text() -> None:
    signup = "https://create.elemusiclabs.com/login?utm_source=elemusic.studio&amp;utm_medium=referral&amp;utm_campaign=free_midi_studio&amp;utm_content="
    home = client.get("/").text
    assert 'class="nav-academy" href="https://eletheory.com/courses/piano/find-middle-c"' in home
    assert signup + 'footer" target="_blank" rel="noopener">Open eleMusic Create</a>' in home
    assert signup + 'home_card"' in home and "Open the album composer" in home
    assert 'href="https://create.elemusiclabs.com/account"' in home
    assert signup + 'home_hint"' in home and "Sign up or sign in with Google, Apple or a password" in home
    about = client.get("/about").text
    assert signup + 'about"' in about and "<td>Paid credits</td>" in about
    assert "Paid Plans &amp; Create Credits" not in about
    assert "Free games without sign-in" in about and "Optional paid Family room" in about
    locations = re.findall(r"<loc>https://elemusic.studio([^<]+)</loc>", client.get("/sitemap.xml").text)
    assert "/" not in locations and "/songbook/jingle-bells" in locations
    locations.append("/")
    for path in [*locations, "/llms.txt", "/llms-full.txt"]:
        page = client.get(path).raise_for_status().text
        for old in ("#waitlist", "join the waitlist", "create waitlist", "invited?", "waitlist_url"):
            assert old not in page.lower(), (path, old)
        assert "https://create.elemusiclabs.com/login" in page, path
        if path in locations:
            header = page.split("<header", 1)[1].split("</header>", 1)[0]
            assert "https://eletheory.com/courses/piano/find-middle-c" in header
            assert 'href="https://elekids.org/practice"' in header
            assert "create.elemusiclabs.com" not in header and signup + 'footer"' in page, path
    assert "waitlist" not in (ROOT_DIR / "app/static/app/free-studio.js").read_text().lower()


def test_create_claims_keep_account_requirements_and_drop_retired_lanes() -> None:
    retired = ("brand jingles", "brand jingle", "parodies", "licensed cover", "music videos", "24 fps", "Create Credits", "studio AI ringtones")
    pages = ["/", "/about", "/llms.txt", "/llms-full.txt", "/pdf-sheet-music-to-midi", "/free-ringtone-maker", "/online-midi-editor"]
    for path in pages:
        body = client.get(path).text
        for phrase in retired:
            assert phrase not in body, (path, phrase)
    llms = client.get("/llms.txt").text
    assert "[Sign up or sign in with Google, Apple or a password](https://create.elemusiclabs.com/login)" in llms
    assert "(`com.elemusiclabs/mcp`) with your permission in eleMusic Create." in llms
    brands = {b["name"]: b["description"] for b in _home_organization()["brand"]}
    assert brands["eleMusic Create"] == "Create original songs and albums or arrange your own music with eleSheet. Paid tools use credits."
    home = client.get("/").text
    graph = json.loads(re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', home, re.S).group(1))["@graph"]
    connector = next(n for n in graph if n.get("@id") == "https://elemusic.studio/#create-mcp-connector")
    assert connector["description"].endswith("with your permission in eleMusic Create.")
    ringtone = client.get("/free-ringtone-maker").text
    assert "How is this different from ringtones made in eleMusic Create?" in ringtone
    assert "eleMusic Create is a separate paid app." in ringtone
    assert "_create" in ringtone and "#waitlist" not in ringtone


def test_mcp_faq_explains_direct_signup_and_authorization() -> None:
    page = client.get("/online-midi-editor").text
    assert "Sign in to eleMusic Create and approve the requested permissions to connect our OAuth 2.1 remote MCP server" in page
    assert "Sign up or sign in with Google, Apple or a password at https://create.elemusiclabs.com/login." in page
    assert "Developers and producers using eleMusic Create can also connect" not in page


def test_share_card_is_the_refreshed_1200x630_image_with_matching_alt_text() -> None:
    import hashlib
    import struct

    png = client.get("/og-image.png").content
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    assert struct.unpack(">II", png[16:24]) == (1200, 630)
    assert hashlib.sha256(png).hexdigest() == "38bf3a9dbfb5c03036a0bb6a645c2dce987a8f7d3ee24fe790ae518f769264dc"
    home = client.get("/").text
    alt = "Free MIDI Studio: play piano on your keyboard, turn sheet music into MIDI, make ringtones. Free, no login, open source. elemusic.studio by eleMusic Inc."
    assert '<meta property="og:image:type" content="image/png">' in home
    assert f'<meta property="og:image:alt" content="{alt}">' in home
    assert f'<meta name="twitter:image:alt" content="{alt}">' in home
    from app import __version__
    assert f"/og-image.png?v={__version__}" in home


def test_editor_separates_free_editing_from_prompt_to_midi_and_stems() -> None:
    from html import unescape

    page = client.get("/online-midi-editor").text
    body = unescape(page.split("<body", 1)[1])
    graph = json.loads(re.search(r'<script type="application/ld\+json">\s*(\{.*?\})\s*</script>', page, re.S)[1])
    questions = next(item for item in graph["@graph"] if item["@type"] == "FAQPage")["mainEntity"]
    entry = next(q for q in questions if "MIDI and WAV stems" in q["name"])
    answer = entry["acceptedAnswer"]["text"]
    assert entry["name"] in body and answer in body
    assert "separate paid eleMusic Create app" in answer
    assert 'href="https://create.elemusiclabs.com/midi-stems"' in body
    assert 'href="https://create.elemusiclabs.com/mcp-setup"' in body
    assert "stem_session=true" in body and "stem_session=true" in client.get("/llms-full.txt").text


def test_academy_conversions_are_origin_scoped_without_credentials():
    from app.security import ACADEMY_EDITOR_ROUTES

    academy = "https://eletheory.com"
    for path in ACADEMY_EDITOR_ROUTES:
        preflight = client.options(path, headers={"Origin": academy, "Access-Control-Request-Method": "POST"})
        assert preflight.status_code == 204
        assert preflight.headers["access-control-allow-origin"] == academy
        assert "access-control-allow-credentials" not in preflight.headers
        allowed = preflight.headers["access-control-allow-headers"]
        assert ("X-Practice-Parts" in allowed) == (path == "/api/import")
        assert ("X-Auto-Hook" in allowed) == (path == "/api/ringtone/transcribe")
    for bad in ("null", "http://eletheory.com", "https://eletheory.com:444", "https://eletheory.com.example.org"):
        headers = {"Origin": bad, "Sec-Fetch-Site": "cross-site"}
        assert "access-control-allow-origin" not in client.options("/api/import", headers=headers).headers
        assert client.post("/api/import", headers=headers).status_code == 403
    assert "access-control-allow-origin" not in client.options("/api/session/analyze", headers={"Origin": academy}).headers
    session = client.get("/api/templates/ode-to-joy").json()["session"]
    response = client.post("/api/export/midi", json=session, headers={"Origin": academy, "Sec-Fetch-Site": "cross-site"})
    assert response.headers["access-control-allow-origin"] == academy
    assert response.status_code == 200 and response.content.startswith(b"MThd")


def test_academy_handoff_only_accepts_public_actions_and_drops_incoming_identifiers():
    def entry(path):
        response = client.get(path, headers={"Host": "elemusic.studio"})
        assert response.status_code == 200
        return response.context.get("academy_entry")

    academy = "https://eletheory.com/studio"
    assert entry("/") == academy
    html = client.get("/", headers={"Host": "elemusic.studio"}).text
    digest = sha256((ROOT_DIR / "app/static/app/academy-entry.js").read_bytes()).hexdigest()[:12]
    script = f'<script src="/static/app/academy-entry.js?v={digest}" data-destination="{academy}"></script>'
    assert html.index("system-appearance.css") < html.index(script) < html.index("</head>")
    assert entry("/?utm_source=foo&gclid=private") == academy
    assert entry("/?song=ode-to-joy&learn=1&utm_id=private") == academy + "?song=ode-to-joy&learn=1"
    assert entry("/?practice=1") == academy + "?practice=1"
    assert entry("/?launch=learn&view=split") == academy + "?launch=learn&view=split"
    for path in ("/?studio=local", "/?launch=handoff", "/?handoffId=private", "/?song=unknown",
                 "/?song=ode-to-joy&song=ode-to-joy", "/?next=https://example.org", "/?view=private"):
        assert not entry(path)
    assert 'src="/static/app/academy-entry.js' not in client.get("/").text
    assert "academy-entry.js" not in client.get("/s/" + "0" * 24, headers={"Host": "elemusic.studio"}).text


def test_arrangement_links_and_api_responses_are_not_cached(monkeypatch, tmp_path):
    monkeypatch.setenv("SHARE_DB_PATH", str(tmp_path / "privacy.sqlite3"))
    monkeypatch.delenv("SHARE_S3_BUCKET", raising=False)
    music = {"title": "Local privacy check", "bpm": 100, "bars": 1, "tracks": {
        "lead": {"notes": [{"midi": 60, "onset_q": 0, "dur_q": 1, "velocity": 80}]}
    }}
    saved = client.post("/api/share", json={"session": music})
    assert saved.status_code == 200
    slug = saved.json()["slug"]
    for response in (saved, client.get(f"/api/share/{slug}"), client.get(f"/s/{slug}"),
                     client.head(f"/s/{slug}"), client.get("/s/expired"), client.get("/api/share/expired")):
        assert response.headers.get("Cache-Control") == "private, no-store"
        assert response.headers.get("Referrer-Policy") == "no-referrer"
        assert "noindex" in response.headers.get("X-Robots-Tag", "")
    assert client.get("/").headers["Referrer-Policy"] == "no-referrer"
    assert "private" not in client.get("/sitemap.xml").headers["Cache-Control"]


def test_worker_errors_do_not_return_filename_stderr_or_command(monkeypatch):
    import subprocess
    from app import ringtone_rip as worker

    monkeypatch.setattr(worker, "capability_info", lambda: {"available": True})
    monkeypatch.setattr(worker, "check_rate_limit", lambda _: None)
    monkeypatch.setattr(worker, "check_and_record_rate_limit", lambda _: None)
    for exc in (ValueError("private-sample.wav"), subprocess.TimeoutExpired(["worker", "private-sample.wav"], 1),
                PermissionError("private-sample.wav"), worker.UpstreamRipError("private-sample.wav")):
        def fail(*args, **kwargs):
            raise exc

        monkeypatch.setattr(worker, "transcribe_audio_bytes", fail)
        response = client.post("/api/ringtone/transcribe", content=b"synthetic", headers={"X-File-Name": "private-sample.wav"})
        assert response.status_code in (400, 502, 503)
        assert response.json()["ok"] is False
        assert "private-sample" not in response.text
        assert "no-store" in response.headers["Cache-Control"]
