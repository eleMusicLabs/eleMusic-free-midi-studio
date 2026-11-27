# Security Policy

## Reporting a Vulnerability

If you discover a security issue in `eleMusic Free MIDI Studio` (`elemusic.studio`), please report it privately to **eleMusic Inc.** at:

- **Email:** `hello@elemusiclabs.com` or `hello@elemusic.fm`
- **Mailing Address:** eleMusic Inc., 2108 N St #4693, Sacramento, CA 95816, USA

Please include steps to reproduce and any relevant request/response details. We acknowledge valid security reports promptly and coordinate fixes before public disclosure.

## Design Guardrails

- **Zero AI / Zero Third-Party Model Calls:** All MIDI sequencing, grand-staff engraving, PDF/MusicXML/MIDI import, rhythm cleaning, and `.midi`/PDF/MusicXML/SVG/WAV exports execute deterministically without external AI APIs or foundation models.
- **Strict Content Security Policy (CSP):** Zero inline scripts (`script-src 'self'`), zero inline styles (`style-src 'self'`), `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, and HSTS on HTTPS origins.
- **Bounded File Parsing:** Uploaded `.mid`, `.midi`, `.musicxml`, `.xml`, `.mxl`, `.abc`, and `.wav` files enforce strict byte, decompression, XML entity (`XXE` disabled), and note-count caps.
