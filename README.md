# eleMusic Free MIDI Studio (`elemusic.studio`)

[![Live Web App](https://img.shields.io/badge/Live_App-elemusic.studio-2563eb?style=flat-square)](https://elemusic.studio)
[![Hugging Face Space](https://img.shields.io/badge/Hugging_Face-Interactive_Space-f59e0b?style=flat-square)](https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=flat-square)](LICENSE)
[![AI / LLMs: Zero](https://img.shields.io/badge/AI_%2F_LLMs-Zero_(Deterministic_DSP)-475569?style=flat-square)](https://elemusic.studio/about)

**Live Web App:** [https://elemusic.studio](https://elemusic.studio) | **Hugging Face Space:** [elemusic/eleMusic-free-midi-studio](https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio) | **Organization:** [eleMusicLabs](https://github.com/eleMusicLabs)

**eleMusic Free MIDI Studio** is a standalone, 100% free, zero-AI browser multi-track MIDI workstation, VexFlow 4.2.5 Double-Bar Piano Grand Staff sheet music editor, PDF/MusicXML/MIDI score importer, computer keyboard + hardware Web MIDI controller console, and unrestricted `.midi` / `.mid` + printable Vector PDF & MusicXML exporter.

---

## Supported Import & Export Formats

| Direction | Supported Formats | Technical Details |
|---|---|---|
| **Export (MIDI & Audio)** | `.midi`, `.mid`, `.wav` | Multi-track **Format-1 480 PPQ** (full arrangement or harmony/backing only), **Format-0** single-track, Channel 10 GM drums, tempo/meter/key meta events, and stereo **16-bit 44.1 kHz PCM WAV** |
| **Export (Sheet Music)** | `.pdf`, `.musicxml`, `.mxl`, `.svg`, `.png`, `.abc` | Multi-page **Vector PDF** (`612x792 pt` US Letter), uncompressed **MusicXML 4.0**, compressed **`.mxl`** ZIP container, **Vector SVG**, **Concert PNG**, and **ABC Notation** across all 30 major/minor keys |
| **Import** | `.pdf`, `.musicxml`, `.mxl`, `.xml`, `.mid`, `.midi`, `.abc`, `.wav`, `.json` | Client-side vector & scanned **PDF Optical Music Recognition (OMR)** via Apache-2.0 PDF.js, MusicXML, Standard MIDI Files, ABC lead sheets, monophonic PCM WAV pitch tracking, and Studio JSON |

---

## Highlights

- **Unrestricted `.MIDI` / `.MID` & Sheet Music Export:**
  - Multi-track **Format-1 480 PPQ `.midi` & `.mid`** (full arrangement, harmony/backing-only, and single-track Format-0) with tempo, meter, key signature, GM program numbers, and Channel 10 percussion preserved for Logic Pro, Ableton Live, FL Studio, Pro Tools, Reaper, Cubase, and GarageBand.
  - **Sheet Music Exports:** Multi-Page **Vector PDF** (`.pdf`), uncompressed **MusicXML 4.0** (`.musicxml`), compressed **MusicXML** (`.mxl` for MuseScore, Dorico, Sibelius, Finale), **Vector SVG** (`.svg`), **Concert PNG** (`.png`), **ABC Notation** (`.abc`), and **Stereo 16-Bit WAV** (`.wav`).
- **Import Sheet Music & MIDI:**
  - Engraved vector & scanned PDF sheet music (decoded locally in the browser via Apache-2.0 PDF.js + deterministic vector/pixel optical music recognition).
  - Uncompressed & compressed MusicXML (`.musicxml`, `.mxl`, `.xml`), Standard MIDI Files (`.mid`, `.midi`), ABC notation (`.abc`), PCM `.wav` melodies, and Studio JSON projects.
- **Keyboard Button, Note Names Toggle & Hardware Web MIDI Control:**
  - Dedicated **Keyboard Control (`[A-K]`)** toggle, **Note Names (`On / Off`, shortcut `N`)** key-label toggle (`C4`, `D4`, `F#4` / `Gb`), and visual shortcuts cheatsheet (`A-K` white keys, `W-U` sharps/flats, `Z/X` octave shift, `1-9` chord pads, `Space` play/stop, `M` metronome).
  - Plug-and-play **USB & Bluetooth Web MIDI** controller support with sustain pedal (`CC64`), pitch bend, mod wheel (`CC1`), filter cutoff (`CC74`), split-hand routing, velocity curves, and `24 PPQN` external clock sync.
- **Full Multi-Track Browser Workstation:**
  - `Lead`, `Chords`, `Bass`, `Percussion & Kit`, `Counter / Strings`, `Vocal Melody`, plus up to `12` custom instrument tracks across `19` Web Audio instruments and a 5-knob filter/envelope/chorus synth strip.
  - Real-time `Piano Roll` | `Sheet Music` | `Split Both` views, `12` Diatonic + Borrowed Smart Chord Pads with 4-bar progression stamping, Beat-Phase Arpeggiator + Latch, `16-Step` Percussion Sequencer, and a deterministic Lerdahl-Jackendoff + Viterbi **Clean Score** solver.

---

## Commercial Services by eleMusic Inc.

1. **[eleMusic Studio](https://elemusiclabs.com/)** ([Sign In](https://studio.elemusiclabs.com/)) - Turn your exported `.midi` or sheet music into mastered 48 kHz studio songs, sung vocals, commercial brand jingles, clean style parodies, licensed covers, 2K artwork, and 24 fps music videos.
2. **[elemusic.fm](https://elemusic.fm/)** - Calm, licensing-clean multi-room background music streaming engineered for dental practices, healthcare clinics, spas, and modern workplaces.

---

## Run Locally

Requires Python `3.12+`.

```bash
pip install -r requirements.txt
python -m app.serve
```

Then open `http://localhost:8000` in your browser.

### Run Automated Tests

```bash
pytest -q
```

---

## Deploy on Render

This repository includes a turnkey [`render.yaml`](render.yaml) blueprint for deploying as a standalone Python 3.12 FastAPI service (`healthCheckPath: /healthz`, zero external database or AI keys required).

---

## Related Open-Source Music & MIR Tools by eleMusic Labs

Explore our companion open-source audio, MIR, and music research tools on [GitHub (`@eleMusicLabs`)](https://github.com/eleMusicLabs) and [Hugging Face (`@elemusic`)](https://huggingface.co/elemusic):

- **[elemusic-melodia](https://github.com/eleMusicLabs/elemusic-melodia)** ([Hugging Face](https://huggingface.co/elemusic/elemusic-melodia-v1), `Apache-2.0`) - Clean-room, AGPL-free Python/NumPy/SciPy implementation of Salamon & Gomez (2012) predominant-melody `f0` contour extraction (`r = 0.9767`, `42.3x` real-time).
- **[elemusic-voicedetect](https://github.com/eleMusicLabs/elemusic-voicedetect)** ([Hugging Face](https://huggingface.co/elemusic/elemusic-voicedetect-v1), `Apache-2.0`) - Compact `6.38 MiB` neural vocal & speech bleed detector trained from scratch on `CC BY 4.0` / `CC0` audio (`0.9467` ROC-AUC, `0.0000` solo-instrument FPR).
- **[yue2-sft-kto-trainer](https://github.com/eleMusicLabs/yue2-sft-kto-trainer)** ([Hugging Face Collection](https://huggingface.co/collections/elemusic/elemusic-open-music-mir-and-yue2-tools-6b0a53fa62edc30a0fe65ec8), `Apache-2.0`) - Rejection-sampling SFT-anchored & `<|music_end|>`-preserving KTO LoRA trainer for `m-a-p/YuE2-3B`, paired with open research adapters (`YuE2-3B-elemusic-kto-v3` and `YuE2-3B-elemusic-lead-v1`).

---

## License

Released under the [MIT License](LICENSE) by **eleMusic Inc.** (`2108 N St #4693, Sacramento, CA 95816, USA`). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for VexFlow, PDF.js, SMuFL, and Source Serif 4 attributions.
