# eleMusic Free MIDI Studio (`elemusic.studio`)

**eleMusic: Technology for Musicians**

[**Open Free Studio in eleMusic Academy**](https://eletheory.com/studio) to play piano, edit a score or save a MIDI file without signing in. [Find middle C in a free lesson](https://eletheory.com/courses/piano/find-middle-c) for ages 13 and up. Families can [play free music games in eleMusic Kids](https://elekids.org/practice) for ages 4 to 12.

**For school teachers** · [Set up eleMusic Classroom on school iPads](https://eletheory.com/schools). The separate monthly web plan includes Kids for ages 4 to 12 and all Academy courses for ages 13 and up. Choose 10 to 100 devices at $0.99 USD each per month, plus applicable tax. A set of 25 costs $24.75 per month before tax. One slot covers one browser profile, one Kids app and one Academy app on the same device. App access requires a compatible, approved version. Personal in-app purchases remain separate. Students can take turns without signing in. Teens need guardian permission. The public Studio editor remains free.

If you started a project on elemusic.studio, [open your earlier draft](https://elemusic.studio/?studio=local) in the same browser. Save it as a Studio JSON project, then import it in Academy. Each site keeps a separate local draft.

Want to practice a piece? [Isolate a choir part](https://elemusic.studio/choir-practice-tracks) or [learn one hand at a time](https://elemusic.studio/learn-piano-online) in the free editor. For a new recording, [compare one melody in six styles](https://elemusiclabs.com/custom-covers/#listen). Custom covers are a separate U.S. service, quoted individually for public release by eleMusic.

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25079229.svg)](https://doi.org/10.5281/zenodo.25079229)

[![CI](https://github.com/eleMusicLabs/eleMusic-free-midi-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/eleMusicLabs/eleMusic-free-midi-studio/actions/workflows/ci.yml)
[![Live Web App](https://img.shields.io/badge/Live_App-eleMusic_Academy-2563eb?style=flat-square)](https://eletheory.com/studio)
[![Hugging Face Space](https://img.shields.io/badge/Hugging_Face-Interactive_Space-f59e0b?style=flat-square)](https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](LICENSE)

**Live Web App** [Free Studio in Academy](https://eletheory.com/studio) | **Hugging Face Space:** [elemusic/eleMusic-free-midi-studio](https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio) | **Organization:** [eleMusicLabs](https://github.com/eleMusicLabs)

**eleMusic Free MIDI Studio** is a free browser-based multi-track MIDI workstation, VexFlow 4.2.5 Double-Bar Piano Grand Staff sheet music editor, PDF/MusicXML/MIDI score importer, computer keyboard + hardware Web MIDI controller console, and unrestricted `.midi` / `.mid` + printable Vector PDF & MusicXML exporter.

---

Adult musicians can [play ear games and trade feedback on the eleMusic Discord](https://elemusic.io/discord). Try two bass lines under your own melody and ask which one gives it more room.

## Turn a recording into editable notes

Open [Academy Transcribe](https://eletheory.com/studio/transcribe) and choose an MP3, M4A, FLAC or WAV you have permission to use. Files can be up to 10 minutes and 100 MiB. A downloaded note detector reads the recording on your device. In the Academy web editor you can also drop an MP3, M4A or FLAC to open Transcribe. For a local WAV, choose it in Transcribe. Ordinary WAV import in the editor sends the file and filename to elemusic.studio.

Listen for missed notes and check the tempo. Choose **Edit in Studio** to copy the notes and tempo into a new tab. If the browser blocks the tab, choose **Save MIDI**. Importing that MIDI in the editor sends the file and filename to elemusic.studio.

## Hear your own MIDI as a recording

If you are 18 or older, export a MIDI file with a pitched part and 8 seconds to 5 minutes of music you wrote. When available, choose **Review this MIDI in Create**, confirm ownership and keep Studio open while you sign in. Choose **Review exported MIDI** in Create to receive the exported file directly from the Studio tab. Check the title, composer and track names before sharing. The link carries no music. The offer lasts five minutes, including sign-in. You can always [open the file importer in Create](https://create.elemusiclabs.com/local-import) and choose your downloaded MIDI.

Check the notes, rights, processing and credit price before approving a recording. Review alone costs no credits. Where available, Creative arrangement makes a private take that can change the melody or timing. Eligible new users may receive [6 free credits on their first verified Google or Apple sign-in](https://create.elemusiclabs.com/terms).

## Privacy and sharing

The hosted editor and Hugging Face Space use elemusic.studio for file conversions, Clean Score and some exports. **Create Share Link** uploads a copy immediately, even if you cancel the next sharing step. Anyone with the link can open and export the score. Check the title, composer, track names and lyrics before sharing. See [file handling and link expiry](https://elemusic.studio/privacy), [Studio terms](https://elemusic.studio/terms) and the [eleMusic legal directory](https://elemusic.io/legal).

## Practice my part

[Make choir practice tracks from PDF, MIDI and MusicXML](https://elemusic.studio/choir-practice-tracks) with the open-source part isolator in v1.3.0. The same controls work for instrumental ensembles.

Open [free MIDI rehearsal](https://elemusic.studio/?practice=1) or choose **Practice my part** in Studio. Select **Try four voices** for an eight-bar example. Play Alto at bar 5 to hear it cross Soprano, then meet on the same G. Use **My part only**, **My part louder**, **All parts** or **Without me** without changing the editor's original track mutes.

- Read **Full score** or switch to **My part** without changing what you hear. Select a staff label to change parts, tap a bar to start there, or use the left and right arrow keys and Enter. Scroll ahead and select **Resume** to follow playback again. The expand button opens a music stand that reflows as you rotate or unfold your screen.
- The reader draws a rehearsal score from the imported notes. It rounds rhythms for legibility and shows one staff per source line, including grouped parts. Playback and exports keep the original note timing. Choose **Timeline** for an overview or when staff notation is unavailable.
- **PDF rehearsal**. In **Practice my part**, choose **Import parts** and open a printed or scanned PDF up to 25 MB. The browser reads the PDF locally. Listen before confirming. Separate staves and opposing stems can identify independent voices. Two paired staves can suggest SATB. A shared stem, a scan or a change in layout can leave lines combined or rhythms uncertain. Use a clear, consistent excerpt and check against the page. For explicit voice identities, prefer MusicXML. The editor's ordinary PDF import remains available for arranging.
- Choose **Import parts** for MIDI, MusicXML, compressed MXL or a Studio project. The selected file and filename go to the Studio conversion endpoint. Listen, name the parts and optionally group related lines. Cancel to keep the current arrangement. The ordinary **Import Sheet / MIDI** workflow remains available for arranging, PDFs and photos.
- Rehearsal preserves written voices and distinct MIDI tracks or channels. Chords in one anonymous stream stay together. A singer's identity cannot be recovered from pitch order alone. Instrumental guides follow a steady tempo. For a changing meter or complex jumps, use a section in a single meter with repeats written out. Import up to 12 additional parts.
- Select a part, tap a bar number to jump there or loop a range. **Download MIDI** and **Guide WAV** follow the practice mix and tempo. When looping, both download the chosen bars. For WAV guides over 15 minutes, use a range or export the whole MIDI. **Save project** keeps all tracks and labels, including parts temporarily inaudible in the practice mix.
- The practice workflow needs no account, generation credits or external model. Set `ELEMUSIC_CREATE_PUBLIC=1` to show an optional link from practice to the separate [eleMusic Create](https://create.elemusiclabs.com/login) workspace. It stays hidden by default. The link does not transfer the score.

## Supported Import & Export Formats

| Direction | Supported Formats | Technical Details |
|---|---|---|
| **Export (MIDI & Audio)** | `.midi`, `.mid`, `.wav` | Multi-track **Format-1 480 PPQ** (full arrangement or harmony/backing only), **Format-0** single-track, Channel 10 GM drums, tempo/meter/key meta events, and stereo **16-bit 44.1 kHz PCM WAV** |
| **Export (Sheet Music)** | `.pdf`, `.musicxml`, `.mxl`, `.svg`, `.png`, `.abc` | Multi-page **Vector PDF** (`612x792 pt` US Letter), uncompressed **MusicXML 4.0**, compressed **`.mxl`** ZIP container, **Vector SVG**, **Concert PNG**, and **ABC Notation** across all 30 major/minor keys |
| **Import** | `.svg`, `.jpg`, `.jpeg`, `.png`, `.webp`, device-supported `.heic` / `.heif`, `.pdf`, `.musicxml`, `.mxl`, `.xml`, `.mid`, `.midi`, `.abc`, `.wav`, `.json` | Browser-based optical music recognition for PDF, SVG and score photos. MIDI, MusicXML (including MXL), ABC, WAV and Studio JSON files and their names go to elemusic.studio for conversion. |

---

## Highlights

- **Unrestricted `.MIDI` / `.MID` & Sheet Music Export:**
  - Multi-track **Format-1 480 PPQ `.midi` & `.mid`** (full arrangement, harmony/backing-only, and single-track Format-0) with tempo, meter, key signature, GM program numbers, and Channel 10 percussion preserved for Logic Pro, Ableton Live, FL Studio, Pro Tools, Reaper, Cubase, and GarageBand.
  - **Sheet Music Exports:** Multi-Page **Vector PDF** (`.pdf`), uncompressed **MusicXML 4.0** (`.musicxml`), compressed **MusicXML** (`.mxl` for MuseScore, Dorico, Sibelius, Finale), **Vector SVG** (`.svg`), **Concert PNG** (`.png`), **ABC Notation** (`.abc`), and **Stereo 16-Bit WAV** (`.wav`).
- **Import Sheet Music & MIDI:**
  - Self-contained SVG scores and single-page photos of printed scores are transcribed into editable tracks on-device. JPEG, PNG and WebP work across browsers. HEIC/HEIF requires a device decoder.
  - Engraved vector & scanned PDF sheet music (decoded locally in the browser via Apache-2.0 PDF.js + deterministic vector/pixel optical music recognition).
  - Uncompressed & compressed MusicXML (`.musicxml`, `.mxl`, `.xml`), Standard MIDI Files (`.mid`, `.midi`), ABC notation (`.abc`), PCM `.wav` melodies, and Studio JSON projects.
- **Casio-Style 61-Key LED Key-Lighting, Step-Up Learn Mode & 24-Song Songbook:**
  - **5-Octave 61-Key Casio Deck (`C2` to `C7`)** with Right-Hand (Ruby) and Left-Hand (Cyan) LED lenses, look-ahead pre-glow, visible computer-keyboard keycaps (`[CAPS-\]` Full 2-Octave default + `[A-DEL]` DAW Standard 1-click toggle) and note names on both keys and the VexFlow Grand Staff, and Auto-Follow Octave.
  - **3-Stage Step-Up Lessons (`Watch Lights`, `Wait for Note`, `Arcade Flow`)** with Smart Chord Latch, directional miss hints, A-B phrase loops, 3-star completion summaries, and **24 built-in public-domain and original songs** across Easy, Medium, Showstoppers, and Studio Grooves.
- **Keyboard Button, Note Names Toggle & Hardware Web MIDI Control:**
  - Dedicated **Keyboard Control** toggle, **1-click Keyboard Map toggle** (`Full 2-Oct [CAPS-\]` default for realistic left-to-right 2-octave play vs `DAW [A-DEL]` with `Backspace`/`Delete` as top `C+2`), **Note Names (`On / Off`, shortcut `N`)** key-label toggle (`C4`, `D4`, `F#4` / `Gb`), and a shortcut guide that shows both upper black keys (`.` for G#5 and `/` for A#5 at the default octave), octave shifts and chord pads (`Z/X` octave shift, `1-=` chord pads, `Space` play/stop, `M` metronome).
  - Plug-and-play **USB & Bluetooth Web MIDI** controller support with sustain pedal (`CC64`), pitch bend, mod wheel (`CC1`), filter cutoff (`CC74`), split-hand routing, velocity curves, and `24 PPQN` external clock sync.
- **Full Multi-Track Browser Workstation:**
  - `Lead`, `Chords`, `Bass`, `Percussion & Kit`, `Counter / Strings`, `Vocal Melody`, plus up to `12` custom instrument tracks across `19` Web Audio instruments and a 5-knob filter/envelope/chorus synth strip.
  - Real-time `Piano Roll` | `Sheet Music` | `Split Both` views, `12` Diatonic + Borrowed Smart Chord Pads with 4-bar progression stamping, Beat-Phase Arpeggiator + Latch, `16-Step` Percussion Sequencer, and a deterministic Lerdahl-Jackendoff + Viterbi **Clean Score** solver.

---

## Run Locally

Requires Python `3.12+` (or Docker).

```bash
pip install -r requirements.txt
python -m app.serve
```

Then open `http://localhost:8000` in your browser.

### Docker

```bash
docker build -t elemusic-free-midi-studio .
docker run --rm -p 7860:7860 elemusic-free-midi-studio
```

### Run Automated Tests

```bash
pytest -q tests/test_backend_api.py tests/test_practice_midi.py tests/test_practice_xml.py
# With Playwright plus Chromium and WebKit installed
pytest -q tests/test_practice_ui.py
```

---

## Deploy on Render

Includes a turnkey [`render.yaml`](render.yaml) blueprint for deploying as a standalone Python 3.12 FastAPI service (`healthCheckPath: /healthz`, zero external database or API keys required).

---

## Free Studio in eleMusic Academy

[Free Studio](https://eletheory.com/studio) is the browser editor in [eleMusic Academy](https://eletheory.com/). Start with a [free piano lesson for ages 13+](https://eletheory.com/courses/piano/find-middle-c) or [music games for ages 4 to 12](https://elekids.org/practice). The editor and those activities work without an account.

On Academy and the Hugging Face Space, choose Song to start a new piece, Edit for score or piano roll tools, Tracks for instruments and mixing, and Timing for tempo and meter. Open Import to review the file notice before choosing a score. Academy provides its own keyboard player, editor diagnostics and link preview in `static/band/keys.svg`, `static/faults.js` and `static/studio-share.png`. Check the exported layout in `tests/test_compact_workstation.py` and Academy's `tests/test_phone_layouts.py`.

Use `python -m tools.export_space --academy ../elemusic-academy` from a tested checkout to update the Academy editor, local catalog and browser assets together. Review the generated `studio/`, `static/app/`, `static/brand/`, `static/fonts/` and `static/templates/` changes in Academy. Keep the editor scripts byte-identical, include the notices and verify the canonical URL, the public API origin and file workflows before release. Academy serves its own editor code. The conversion and share APIs stay at elemusic.studio. Studio sends no Academy credentials to them.

Studio reads its own exported PDF outlines on the device. PDF groups voices by staff and may flag measures for review. To preserve track assignments, save a project or MIDI file too.

The editor remembers drafts separately per site and browser profile. To move an earlier draft, [open the original editor](https://elemusic.studio/?studio=local), export a Studio JSON project, then import that file in Academy. The import sends the project to elemusic.studio for conversion. No share link is necessary.

## Rebuild the static Hugging Face Space

Run `python -m tools.export_space ../studio-space` from this repository with the requirements installed. Choose a separate directory or a checkout of the [static Space](https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio). The exporter writes the page, browser assets and song templates. It does not publish anything. The static edition uses elemusic.studio for imports and some exports. Run the full server locally to use your own conversion endpoint.

## Related Open-Source Music & MIR Tools (`eleMusicLabs`)

Companion open-source audio and Music Information Retrieval (MIR) packages on [GitHub (`@eleMusicLabs`)](https://github.com/eleMusicLabs) and [Hugging Face (`@elemusic`)](https://huggingface.co/elemusic):

- **[elemusic-melodia](https://github.com/eleMusicLabs/elemusic-melodia)** ([PyPI](https://pypi.org/project/elemusic-melodia/) · [Hugging Face](https://huggingface.co/elemusic/elemusic-melodia-v1), `Apache-2.0`) - Clean-room, AGPL-free Python/NumPy/SciPy implementation of Salamon & Gomez (2012) predominant-melody `f0` contour extraction (`r = 0.9767`, `42.3x` real-time).
- **[elemusic-voicedetect](https://github.com/eleMusicLabs/elemusic-voicedetect)** ([PyPI](https://pypi.org/project/elemusic-voicedetect/) · [Hugging Face](https://huggingface.co/elemusic/elemusic-voicedetect-v1), `Apache-2.0`) - Compact `6.38 MiB` neural vocal & speech bleed detector trained from scratch on `CC BY 4.0` / `CC0` audio (`0.9467` ROC-AUC, `0.0000` solo-instrument FPR).
- **[elemusic-studio-mcp](https://github.com/eleMusicLabs/elemusic-studio-mcp)** ([npm `@elemusic/mcp`](https://www.npmjs.com/package/@elemusic/mcp) · [Glama](https://glama.ai/mcp/connectors/com.elemusiclabs/mcp), `MIT`) - Official OAuth 2.1 Remote MCP connector bundle for eleMusic Create (`https://create.elemusiclabs.com/mcp`).

---

## About & License

[Joshua Nelson](https://elemusic.io/founders#joshua) and [Amanda Grutza](https://elemusic.io/founders#amanda) co-founded [eleMusic Inc.](https://elemusic.io/).

Built and maintained by **[eleMusic Labs](https://elemusiclabs.com)** ([GitHub](https://github.com/eleMusicLabs) · [elemusic.studio](https://elemusic.studio) · [eleMusic.fm](https://elemusic.fm) · [LinkedIn](https://www.linkedin.com/company/elemusic) · [Hugging Face](https://huggingface.co/elemusic)).

Released under the [MIT License](LICENSE) by **eleMusic Inc.** (`2108 N St #4693, Sacramento, CA 95816, USA`). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for VexFlow, PDF.js, SMuFL, and Source Serif 4 attributions.
