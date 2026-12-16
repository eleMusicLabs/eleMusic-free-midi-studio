"""Dedicated, functional high-intent workflow pages for eleMusic Free MIDI Studio (elemusic.studio).

Each workflow page pairs an interactive zero-login file dropzone / direct workstation mode launcher
with technical specifications, step-by-step HowTo JSON-LD, and workflow-specific FAQPage JSON-LD.
All outward strings maintain zero em/en dashes.
"""
from __future__ import annotations

import json

from . import seo_content as SEO

WORKFLOW_PAGES: dict[str, dict] = {
    "pdf-sheet-music-to-midi": {
        "slug": "pdf-sheet-music-to-midi",
        "path": "/pdf-sheet-music-to-midi",
        "nav_label": "PDF to MIDI",
        "kicker": "100% Free · Local Browser PDF OMR · Zero AI",
        "h1": "Convert PDF Sheet Music to MIDI & MusicXML Online Free",
        "page_title": "Convert PDF Sheet Music to MIDI & MusicXML Online Free | eleMusic Free MIDI Studio",
        "page_description": (
            "Convert vector or scanned PDF sheet music into editable multi-track Format-1 480 PPQ .midi, .mid, "
            "and MusicXML 4.0 files free in your browser. Zero login, zero cloud PDF storage, and zero watermarks."
        ),
        "lead": (
            "Drop any vector-engraved or scanned printed PDF score below to read its staves, clefs, key signature, "
            "time signature, and notes directly inside your browser, then edit on the VexFlow Grand Staff or Piano Roll "
            "and download standard 480 PPQ .midi, .mid, MusicXML 4.0 (.musicxml / .mxl), or clean Vector PDF scores."
        ),
        "drop_title": "Drop PDF Sheet Music Here or Choose a .PDF Score",
        "drop_hint": "Runs client-side in WebAssembly & JavaScript (up to 25 MB). Raw PDFs stay on your device.",
        "accept": ".pdf,application/pdf",
        "button_label": "Choose PDF Sheet Music",
        "launch_href": "/?launch=import-dialog&view=split",
        "launch_label": "Open Studio PDF Importer",
        "handoff_view": "split",
        "specs_heading": "PDF Optical Music Recognition (OMR) & Export Specifications",
        "specs": [
            ("Accepted PDF Inputs", "Vector-engraved PDFs (MuseScore, Finale, Dorico, Sibelius, LilyPond) and scanned songbook pages"),
            ("Curved-Scan & Grand-Staff Handling", "Automatic horizontal staff-strip projection, spine-curl staff flattening, clef/key detection, and vocal + two-hand piano separation"),
            ("MIDI Export Formats", "Format-1 multi-track 480 PPQ (.midi and .mid), harmony backing-only MIDI, and Format-0 single-track MIDI"),
            ("Notation & Audio Exports", "MusicXML 4.0 (.musicxml), compressed .mxl, Multi-Page Vector PDF, Vector SVG, ABC notation, and 16-bit stereo WAV"),
            ("Privacy & Cost", "100% free (MIT open-source), zero account required, client-side PDF reading in browser memory"),
        ],
        "steps_heading": "How to Convert a Sheet Music PDF into Editable MIDI",
        "steps": [
            {
                "name": "Select or Drop Your PDF Score",
                "text": "Drop a vector or scanned sheet-music PDF into the converter box above (or click Choose PDF Sheet Music). Your browser reads every page locally using PDF.js and the deterministic local OMR engine.",
            },
            {
                "name": "Inspect & Clean Notes on the Grand Staff and Piano Roll",
                "text": "Review the transcribed notes in Split View (VexFlow 4.2.5 Grand Staff + interactive Piano Roll), audition playback across 19 instruments, or click Clean Score to tighten rests and barlines.",
            },
            {
                "name": "Download 480 PPQ .MIDI, MusicXML, or Practice on Lit Keys",
                "text": "Click Export .MIDI (or .MID) to open every part in Logic Pro, Ableton Live, FL Studio, Reaper, or GarageBand, export MusicXML 4.0 for MuseScore or Dorico, or press Learn to Play for 61-key LED lessons.",
            },
        ],
        "faqs": [
            {
                "q": "Does converting a PDF score upload my sheet music to a cloud dataset?",
                "a": "No. PDF rasterization, vector glyph parsing, and scanned-page optical music recognition run directly inside your browser via local-pdf.mjs and local-pdf-omr.mjs. Your PDF is never stored in a training corpus.",
            },
            {
                "q": "Can it read scanned or slightly curved songbook PDFs as well as digital PDFs?",
                "a": "Yes. Vector PDFs use direct SMuFL and path geometry extraction when available, while scanned image PDFs pass through multi-strip horizontal staff projection, local vertical staff flattening, deskewing, and grand-staff voice separation.",
            },
            {
                "q": "Will my exported .midi file keep tempo, time signature, key signature, and separate hands?",
                "a": "Yes. Exported Format-1 480 PPQ .midi and .mid files embed standard MIDI tempo, time-signature, and key-signature meta events alongside separate tracks for vocal/lead staves and right/left-hand accompaniment.",
            },
            {
                "q": "Can I turn my converted PDF score into a full studio song recording afterward?",
                "a": "Export your .midi or MusicXML free here. eleMusic Create, our paid app for arranging a song from MIDI or sheet music, is invitation-only for now: join the waitlist at https://elemusiclabs.com/#waitlist.",
            },
        ],
    },
    "sheet-music-photo-to-musicxml": {
        "slug": "sheet-music-photo-to-musicxml",
        "path": "/sheet-music-photo-to-musicxml",
        "nav_label": "Photo to MusicXML",
        "kicker": "100% Free · Smartphone Score Photo OMR · Zero Login",
        "h1": "Convert a Photo of Sheet Music to MusicXML & MIDI Free",
        "page_title": "Convert a Photo of Sheet Music to MusicXML & MIDI Free | eleMusic Free MIDI Studio",
        "page_description": (
            "Snap or upload a smartphone photo of printed sheet music (JPEG, PNG, WebP, HEIC, or SVG) and convert it "
            "into editable MusicXML 4.0 (.musicxml / .mxl) and 480 PPQ MIDI free in your browser."
        ),
        "lead": (
            "Upload a smartphone photo or scan of printed sheet music to deskew camera tilt, flatten curved staves, "
            "and convert printed notation into editable VexFlow Grand Staff music ready for MusicXML 4.0 (.musicxml and .mxl) "
            "and multi-track .midi export."
        ),
        "drop_title": "Drop a Score Photo (JPG, PNG, WebP, HEIC, SVG) or Take Photo",
        "drop_hint": "Processed on-device in your browser. Supports phone camera photos, flatbed scans, and SVG scores.",
        "accept": "image/jpeg,image/png,image/webp,image/heic,image/heif,image/svg+xml,.jpg,.jpeg,.png,.webp,.heic,.heif,.svg",
        "button_label": "Choose Score Photo",
        "launch_href": "/?launch=import-dialog&view=sheet",
        "launch_label": "Open Studio Photo Reader",
        "handoff_view": "sheet",
        "specs_heading": "Score Photo Deskewing & MusicXML 4.0 Export Details",
        "specs": [
            ("Supported Image Formats", "JPEG (.jpg / .jpeg), PNG (.png), WebP (.webp), device-supported Apple HEIC/HEIF, and vector SVG (.svg)"),
            ("Camera & Lighting Compensation", "Adaptive illumination normalization, two-pass rotational deskew, and spine-curl horizontal staff tracking"),
            ("MusicXML Outputs", "Uncompressed MusicXML 4.0 (.musicxml) and compressed ZIP MusicXML (.mxl with META-INF/container.xml)"),
            ("Compatible Notation Editors", "MuseScore 4, Steinberg Dorico, Finale, Avid Sibelius, Flat.io, Noteflight, and Guitar Pro"),
            ("Additional Free Exports", "Format-1 480 PPQ .midi / .mid, Multi-Page Vector PDF, ABC lead sheets, and stereo WAV"),
        ],
        "steps_heading": "How to Turn a Smartphone Photo of Sheet Music into MusicXML",
        "steps": [
            {
                "name": "Capture a Clear Overhead Photo & Drop It Above",
                "text": "Photograph one printed page in even lighting with all staff lines visible from left brace to right barline, then drop the image above.",
            },
            {
                "name": "Verify Pitch, Key & Rhythm on the Interactive Grand Staff",
                "text": "The on-device reader opens your score directly on the VexFlow Grand Staff. Use Draw/Move or Clean Score to refine any smudged accidentals or rests.",
            },
            {
                "name": "Export .MusicXML, Compressed .MXL, or .MIDI",
                "text": "Click Export MusicXML (or .MXL inside Export Sheet Music) to open the editable engraving in MuseScore, Dorico, or Sibelius, or export 480 PPQ .MIDI for your DAW.",
            },
        ],
        "faqs": [
            {
                "q": "What tips give the highest accuracy when photographing printed sheet music?",
                "a": "Lay the page as flat as possible in bright, even light without harsh glare, hold your phone parallel to the page so all five lines of each staff remain crisp, and capture one page at a time at full camera resolution.",
            },
            {
                "q": "What is the difference between .musicxml and .mxl exports?",
                "a": "Both carry full MusicXML 4.0 notation (pitches, durations, clefs, key/time signatures, and lyrics/chords). .musicxml is plain UTF-8 XML text, whereas .mxl is the standard compressed ZIP package preferred for compact sharing in MuseScore and Dorico.",
            },
            {
                "q": "Are my camera photos uploaded to an external server?",
                "a": "No. Photo decoding and optical music recognition run locally inside your browser via local-photo.mjs. In fact, the server API explicitly refuses raw photo uploads so score images stay on your device.",
            },
            {
                "q": "Can I transpose or change tempo before exporting MusicXML or PDF?",
                "a": "Yes. Once your photo opens in the studio, you can adjust BPM, meter, key, instrument patches, and individual notes before exporting clean Vector PDF, MusicXML 4.0, or .midi.",
            },
        ],
    },
    "online-midi-editor": {
        "slug": "online-midi-editor",
        "path": "/online-midi-editor",
        "nav_label": "Online MIDI Editor",
        "kicker": "100% Free · 480 PPQ Multi-Track Browser Sequencer · Web MIDI",
        "h1": "Free Online Multi-Track MIDI Editor, Piano Roll & Grand Staff Sequencer",
        "page_title": "Free Online Multi-Track MIDI Editor, Piano Roll & Sequencer (Zero Login) | eleMusic",
        "page_description": (
            "Compose, edit, and export multi-track 480 PPQ .midi and .mid files in your browser with zero login. "
            "Includes Piano Roll, VexFlow Grand Staff, laptop keyboard & USB Web MIDI play, 19 instruments, and drum sequencer."
        ),
        "lead": (
            "Open an existing .mid or .midi file or start a clean multi-track 480 PPQ arrangement right in your browser. "
            "Switch live between Piano Roll, VexFlow Grand Staff, and Split View, play two octaves from your computer keyboard "
            "or hardware MIDI controller, and export DAW-ready Format-1 MIDI with zero account or paywall."
        ),
        "drop_title": "Drop a .MID or .MIDI File to Edit, or Launch a Blank Canvas",
        "drop_hint": "The editor sends the selected MIDI file and its name to elemusic.studio for conversion. Format-0 and Format-1 files are supported.",
        "accept": ".mid,.midi,audio/midi,audio/x-midi",
        "button_label": "Open .MID / .MIDI File",
        "launch_href": "/?launch=blank&view=split",
        "launch_label": "Launch Blank 5-Track Canvas",
        "handoff_view": "split",
        "specs_heading": "Browser MIDI Sequencer & DAW Interoperability Specs",
        "specs": [
            ("Track Architecture", "5 core studio buses (Lead, Chords & Keys, Bass, GM Channel 10 Percussion, Counter/Strings) + up to 12 custom parts"),
            ("Timing Resolution", "480 pulses per quarter note (480 PPQ) with 1/4, 1/8, 1/16, 1/32, and triplet snap plus deterministic Viterbi score cleanup"),
            ("Live Performance Inputs", "2-octave laptop keyboard (CapsLock-\\ or DAW A-Delete), 12 diatonic chord pads, arpeggiator, and USB/Bluetooth Web MIDI (CC64 sustain, pitch bend, CC1 mod)"),
            ("Sound Engine", "19 zero-latency Web Audio instruments with 5-knob filter/envelope/chorus strip + 15-voice 16-step drum machine"),
            ("DAW Compatibility", "Logic Pro, Ableton Live, FL Studio, Pro Tools, Reaper, Cubase, Studio One, Bitwig, and GarageBand"),
        ],
        "steps_heading": "How to Edit or Compose Multi-Track MIDI Online",
        "steps": [
            {
                "name": "Open a .MID File or Launch a Blank Multi-Track Session",
                "text": "Drop any .mid or .midi file above, pick one of the 24+ built-in Songbook templates, or click Launch Blank 5-Track Canvas to start from bar 1.",
            },
            {
                "name": "Draw, Record, Stamp Chords & Arrange Drums",
                "text": "Draw or drag notes in the Piano Roll while watching real-time Grand Staff notation update in Split View. Trigger diatonic chord pads (keys 1 to 9), program a 16-step drum groove, or record live via USB/Bluetooth MIDI.",
            },
            {
                "name": "Export Format-1 480 PPQ .MIDI, Stem Backing, or WAV",
                "text": "Download full Format-1 multi-track .midi / .mid files, harmony-only backing MIDI, printable Vector PDF sheet music, or stereo 16-bit WAV audio with one click.",
            },
        ],
        "faqs": [
            {
                "q": "Do I need to create an account or pay to save and export .midi files?",
                "a": "No. eleMusic Free MIDI Studio requires zero login, saves your active draft automatically in local browser IndexedDB, and exports unlimited .midi, .mid, Vector PDF, MusicXML, and WAV files at $0.",
            },
            {
                "q": "Can I connect a physical USB or Bluetooth MIDI keyboard?",
                "a": "Yes. Plug in any class-compliant USB or Bluetooth MIDI keyboard in Chrome, Edge, Opera, or supported browsers and click Connect MIDI for polyphonic velocity input, sustain pedal (CC64), pitch bend, mod wheel (CC1), and 24 PPQN clock sync.",
            },
            {
                "q": "Does the editor use generative AI to alter my notes?",
                "a": "Never. Every note, chord pad, arpeggiator pattern, and Clean Score rhythm alignment on elemusic.studio is 100% deterministic music-theory and DSP code with zero AI.",
            },
            {
                "q": "Can I automate multi-track MIDI compilation over Model Context Protocol (MCP)?",
                "a": "Not on elemusic.studio, which needs no account. Invited eleMusic Create accounts can connect our OAuth 2.1 remote MCP server (com.elemusiclabs/mcp at create.elemusiclabs.com/mcp-setup) to compile 5-track 480 PPQ DAW .mid files inside MCP-compatible coding editors and assistants. Create is invitation-only for now (waitlist: https://elemusiclabs.com/#waitlist).",
            },
        ],
    },
    "musicxml-viewer": {
        "slug": "musicxml-viewer",
        "path": "/musicxml-viewer",
        "nav_label": "MusicXML Viewer",
        "kicker": "100% Free · Browser .MusicXML & .MXL Player & Converter",
        "h1": "Free Online MusicXML & MXL Viewer, Player & MIDI Converter",
        "page_title": "Free Online MusicXML & MXL Viewer, Player & MIDI Converter | eleMusic Free MIDI Studio",
        "page_description": (
            "Open, play, practice, edit, and convert uncompressed MusicXML (.musicxml / .xml) and compressed .mxl files "
            "online in your browser with zero software install or login. Export to .midi, Vector PDF, or WAV."
        ),
        "lead": (
            "Open any uncompressed MusicXML (.musicxml, .xml) or compressed .mxl archive directly in your browser without "
            "installing desktop notation software. Audition playback, practice with 61-key LED Key-Lighting, make edits, "
            "and convert cleanly to Multi-Page Vector PDF, 480 PPQ .midi, ABC, or stereo WAV."
        ),
        "drop_title": "Drop a .MusicXML, .MXL, or .XML Score to View & Play",
        "drop_hint": "The editor sends the selected MusicXML or MXL file and its name to elemusic.studio for conversion. MusicXML 3.x and 4.0 partwise scores are supported.",
        "accept": ".musicxml,.mxl,.xml,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml,text/xml,application/xml",
        "button_label": "Open MusicXML / .MXL File",
        "launch_href": "/?launch=import-dialog&view=sheet",
        "launch_label": "Open Grand Staff Viewer",
        "handoff_view": "sheet",
        "specs_heading": "MusicXML Rendering, Practice & Conversion Capabilities",
        "specs": [
            ("Supported Inputs", "Uncompressed MusicXML (.musicxml, .xml) and compressed MusicXML archives (.mxl)"),
            ("Engraving Engine", "Real-time VexFlow 4.2.5 Double-Bar Grand Staff with Steinberg Bravura SMuFL glyphs and detected chord symbols"),
            ("Interactive Practice", "Casio-style 61-key LED Key-Lighting (Right-Hand Ruby, Left-Hand Cyan), note-name keycaps, Wait-for-Note lessons, and tempo control"),
            ("One-Click Conversions", "MusicXML to .MIDI / .MID (480 PPQ), MusicXML to Multi-Page Vector PDF, MusicXML to ABC, and MusicXML to 16-bit WAV"),
            ("License & Ownership", "100% free MIT open-source web tool; your scores and converted downloads remain 100% yours"),
        ],
        "steps_heading": "How to View, Play, and Convert MusicXML Files Online",
        "steps": [
            {
                "name": "Drop Your .MusicXML or .MXL File Above",
                "text": "Select any .musicxml, .xml, or compressed .mxl score exported from MuseScore, Dorico, Finale, Sibelius, or Hal Leonard / sheet-music libraries.",
            },
            {
                "name": "Listen Back, Adjust Tempo, or Practice Hands Separately",
                "text": "Press Space to play the score immediately in your browser, slow down BPM for practice, or click Learn to Play for Wait-for-Note step guidance on your keyboard or MIDI piano.",
            },
            {
                "name": "Convert to Print-Ready Vector PDF, .MIDI, or Stereo WAV",
                "text": "Click Export Sheet Music (PDF) for crisp printable engraving, Export .MIDI for DAW production, or Export WAV to share an audio bounce.",
            },
        ],
        "faqs": [
            {
                "q": "Can I open compressed .mxl files from MuseScore without unzipping them first?",
                "a": "Yes. Drop the .mxl file directly into the viewer; the importer reads META-INF/container.xml automatically, extracts the primary score partwise XML, and loads all parts onto the Grand Staff.",
            },
            {
                "q": "Can I edit notes inside a MusicXML file and re-export it?",
                "a": "Yes. Unlike read-only score viewers, eleMusic Free MIDI Studio lets you add, move, erase, or transpose notes, edit title and composer metadata, and re-export updated .musicxml, .mxl, Vector PDF, or .midi files.",
            },
            {
                "q": "Does playback work on iPad, iPhone, Android, Chromebook, Mac, and Windows?",
                "a": "Yes. Rendering and synthesis use standard HTML5 Canvas/SVG and the Web Audio API, running smoothly across desktop, tablet, Chromebook, and mobile browsers with zero plugins.",
            },
            {
                "q": "Can I share an interactive link to a loaded MusicXML arrangement with students or bandmates?",
                "a": "Yes. Click Share Link in the studio toolbar to generate a permalink (/s/...) that opens the playable score, piano roll, and export buttons immediately for anyone with the link.",
            },
        ],
    },
    "free-ringtone-maker": {
        "slug": "free-ringtone-maker",
        "path": "/free-ringtone-maker",
        "nav_label": "Free Ringtone Maker",
        "kicker": "100% Free · Native iPhone .M4R & Android .MP3 · Retro & Studio",
        "h1": "Free Online iPhone (.m4r) & Android (.mp3) Ringtone Maker from MIDI & Sheet Music",
        "page_title": "Free Online iPhone (.m4r) & Android (.mp3) Ringtone Maker | eleMusic Free MIDI Studio",
        "page_description": (
            "Make free iPhone (.m4r) and Android (.mp3 / .wav) ringtones in your browser from MIDI files, sheet music PDFs, "
            "Nokia RTTTL codes, or built-in classics. Includes 2000s Nokia beep, flip-phone FM, 8-bit chiptune, and loop crop."
        ),
        "lead": (
            "Turn any MIDI arrangement, sheet-music PDF, Nokia RTTTL ringtone string, or original melody into a crisp, "
            "loop-cropped iPhone (.m4r) or Android (.mp3 / .wav) ringtone right in your browser with authentic 2000s Nokia "
            "monophonic piezo, flip-phone 2-operator FM, 8-bit chiptune, and polyphonic studio voices."
        ),
        "drop_title": "Drop a .MID, .PDF, or .MusicXML Melody, or Launch the Ringtone Synth",
        "drop_hint": "Ringtone playback and export start on your device. Optional server transcription sends the entire recording and filename to eleMusic, even for a short excerpt.",
        "accept": ".mid,.midi,.pdf,.musicxml,.mxl,.xml,.abc,.wav",
        "button_label": "Import Melody for Ringtone",
        "launch_href": "/?launch=ringtone",
        "launch_label": "Launch 2000s & Studio Ringtone Maker",
        "handoff_view": "split",
        "handoff_ringtone": True,
        "specs_heading": "Ringtone Synthesis Modes & Phone Export Specifications",
        "specs": [
            ("Phone Export Formats", "Apple iPhone native .m4r (AAC-LC in MPEG-4 container, <= 30s) and Android / universal .mp3 and 16-bit PCM .wav"),
            ("Synthesis Engines", "Nokia 3310 Monophonic Piezo Beep, Early-2000s Flip-Phone 2-Op FM, 8-Bit NES/GameBoy Chiptune, and Polyphonic Studio"),
            ("Text & Score Inputs", "Paste or generate Nokia RTTTL ringtone codes, import .mid / .pdf / .musicxml, or play notes live on the 2-octave keyboard"),
            ("Loop & Level Shaping", "Interactive visual crop canvas (drag start/end handles up to 30 seconds), click-free micro-fades, and clean peak headroom"),
            ("Pricing & Rights", "100% free with zero watermarks and zero account required on elemusic.studio"),
        ],
        "steps_heading": "How to Create a Custom iPhone or Android Ringtone Free",
        "steps": [
            {
                "name": "Load a Melody, RTTTL Code, or Built-In Classic",
                "text": "Click Launch 2000s & Studio Ringtone Maker (or drop a .mid / .pdf score above) to load your melody into the ringtone workbench.",
            },
            {
                "name": "Audition Nokia Beep, Flip-Phone FM, 8-Bit, or Polyphonic Voices & Crop Loop",
                "text": "Switch live between authentic retro hardware voices, tweak tempo or octave so the hook cuts cleanly through a pocket speaker, and drag the loop crop handles up to 30 seconds.",
            },
            {
                "name": "Download Native .M4R for iPhone or .MP3 / .WAV for Android",
                "text": "Download .m4r for iPhone (drag into Finder / Apple Devices or GarageBand iOS) or .mp3 / .wav for Android Settings -> Sound & Vibration -> Phone Ringtone.",
            },
        ],
        "faqs": [
            {
                "q": "What file format does an iPhone require for custom ringtones?",
                "a": "iPhones use the .m4r extension (AAC audio packaged in an MPEG-4 container) with a maximum ringtone loop length of 30 to 40 seconds. Our exporter generates compliant .m4r files ready for macOS Finder, Windows Apple Devices, or iOS GarageBand.",
            },
            {
                "q": "Can I paste classic Nokia RTTTL ringtone codes?",
                "a": "Yes. The 2000s Ringtone drawer includes a live bidirectional RTTTL editor so you can paste any classic RTTTL string, hear it immediately through the monophonic piezo or FM synth, and export it to .m4r, .mp3, or .midi.",
            },
            {
                "q": "How is this different from ringtones made in eleMusic Create?",
                "a": "elemusic.studio synthesizes deterministic, zero-AI instrumental and retro chip/FM ringtones completely free from scores and MIDI. eleMusic Create, a separate paid app, is invitation-only for now: join the waitlist at https://elemusiclabs.com/#waitlist.",
            },
            {
                "q": "Are exported ringtones watermarked or rate-limited behind an email gate?",
                "a": "Never. There is no spoken audio tag, no email signup gate, and no limit on local browser ringtone renders.",
            },
        ],
    },
    "choir-practice-tracks": {
        "slug": "choir-practice-tracks",
        "path": "/choir-practice-tracks",
        "nav_label": "Choir Practice Tracks",
        "kicker": "100% Free · SATB Voice Isolator · Shared-Staff MusicXML & MIDI · Zero AI",
        "h1": "Free Choir Practice Track Maker: Isolate Soprano, Alto, Tenor & Bass Online",
        "page_title": "Free Choir Practice Track Maker: Isolate SATB Parts from MusicXML & MIDI | eleMusic Free MIDI Studio",
        "page_description": (
            "Create free SATB choir practice tracks in your browser from MusicXML, MXL, or multi-track MIDI scores. "
            "Hear your part alone, louder, or muted (minus-one), loop bars, slow tempo, and export MIDI or Guide WAV with no login."
        ),
        "lead": (
            "Upload any choir MusicXML (.musicxml / .mxl) or structured MIDI (.mid / .midi) score with separate voices to isolate "
            "Soprano, Alto, Tenor, Bass, SSA, TTBB, or divisi lines. Switch instantly between My part only, My part louder, All parts, "
            "and Without me, loop tricky bars, slow down tempo without pitch shift, and export exact solo or minus-one MIDI and Guide WAV files free."
        ),
        "drop_title": "Drop a Choir .MusicXML, .MXL, or Multi-Track .MID File, or Try the 4-Voice Example",
        "drop_hint": "Preserves shared-staff voice crossings and unisons. Sends the selected MIDI or MusicXML file and its name to elemusic.studio for conversion.",
        "accept": ".musicxml,.mxl,.xml,.mid,.midi,.json",
        "button_label": "Import Choir Parts (MusicXML / MIDI)",
        "launch_href": "/?practice=1",
        "launch_label": "Launch Practice My Part (4-Voice Demo)",
        "handoff_view": "sheet",
        "handoff_practice": True,
        "specs_heading": "Choir Rehearsal Mixer & Symbolic Voice-Isolation Specifications",
        "specs": [
            ("Supported Choral Inputs", "Named MusicXML 4.0 (.musicxml, .xml), compressed MuseScore/Dorico/Finale/Sibelius (.mxl), multi-track or multi-channel MIDI (.mid, .midi), up to 12 distinct lines"),
            ("Shared-Staff & Voice-Crossing Fidelity", "Preserves independent written voices on shared staves (for example Alto crossing above Soprano or singing unison pitches) without pitch-sorting errors"),
            ("Four Reversible Rehearsal Mixes", "My part only (100% solo), My part louder (100% target over 22% ensemble), All parts (full blend), and Without me (exact minus-one accompaniment)"),
            ("Loop, Speed & Exports", "Measure-range A/B looping, non-detuning tempo slowdown, exact solo and minus-one Format-1 .midi downloads, and synthesized stereo Guide .wav exports"),
            ("Pricing & Account Policy", "100% free (MIT open-source, zero AI), zero login, zero singer seat fees, and zero director paywall"),
        ],
        "steps_heading": "How to Make Free SATB Choir Learning Tracks from Sheet Music Exports",
        "steps": [
            {
                "name": "Import MusicXML or MIDI Parts (or Open the 4-Voice SATB Demo)",
                "text": "Drop your .musicxml, .mxl, or .mid score above (or click Launch Practice My Part and choose Try four voices) to inspect and audition each detected voice line before confirming names.",
            },
            {
                "name": "Switch Between Solo, Boosted, Full Choir, and Minus-One Mixes",
                "text": "Select Alto, Soprano, Tenor, Bass, or a custom section group. Practice tricky entrances with My part only, blend in context with My part louder, and test memory with Without me.",
            },
            {
                "name": "Loop Difficult Bars, Slow Tempo, and Download Practice WAV or MIDI",
                "text": "Set start and end bar numbers to drill chromatic passages at 75% tempo, then export Guide WAV or exact solo / minus-one .midi files for your section.",
            },
        ],
        "faqs": [
            {
                "q": "Why use symbolic MusicXML or MIDI part isolation instead of an audio stem splitter for choir music?",
                "a": "Standard audio stem splitters separate lead vocals from instruments, or blur overlapping choir voices when Alto and Soprano cross pitches or meet on a unison. Symbolic isolation reads the exact written voice streams from MusicXML or MIDI so your section hears every note cleanly with zero bleed.",
            },
            {
                "q": "Does it keep Alto and Soprano separate when two voices share one treble staff?",
                "a": "Yes. When a MusicXML or MXL score encodes distinct voice tokens on a shared staff, the Practice importer preserves each voice independently instead of flattening them or guessing by highest pitch, and lets you audition and rename any line before practicing.",
            },
            {
                "q": "Do choir directors or singers need an account or per-member subscription?",
                "a": "No. Practice my part on elemusic.studio is 100% free for singers, section leaders, and choir directors with no login, no member limits, and no credits.",
            },
            {
                "q": "Can it split a mixed live choir MP3 recording or an unreviewed chord block?",
                "a": "No. Practice my part requires structured symbolic parts (MusicXML, MXL, or multi-track/multi-channel MIDI) and plays clean instrumental guide tones. Anonymous block chords stay together rather than fabricating uncertain voice assignments.",
            },
        ],
    },
    "practice-my-part": {
        "slug": "practice-my-part",
        "path": "/practice-my-part",
        "nav_label": "Part Breakdown & Rehearsal",
        "kicker": "100% Free · Multi-Track Part Isolator · Minus-One MIDI & WAV · Zero AI",
        "h1": "Practice My Part: Free Online MIDI & MusicXML Part Breakdown & Minus-One Mixer",
        "page_title": "Practice My Part: Free MIDI & MusicXML Part Isolator & Minus-One Mixer | eleMusic Free MIDI Studio",
        "page_description": (
            "Break down multi-track MIDI and MusicXML arrangements by instrument or vocal part free in your browser. "
            "Solo your part, play over a minus-one mix, loop measures, slow BPM, and export practice MIDI or WAV."
        ),
        "lead": (
            "Break down any ensemble MusicXML (.musicxml / .mxl) or multi-track MIDI (.mid / .midi) arrangement into selectable "
            "instrument and vocal lines (Violin II, Clarinet, Horn, Bass, Lead, Harmony, or SATB). Solo your line, bring the band "
            "in quietly behind you, mute your part for true minus-one rehearsal, loop measures, and download practice files free."
        ),
        "drop_title": "Drop an Ensemble .MID, .MIDI, .MusicXML, or .MXL File to Break Down Parts",
        "drop_hint": "Supports up to 12 custom parts plus 5 studio tracks. Sends the file and its name to elemusic.studio for conversion.",
        "accept": ".mid,.midi,.musicxml,.mxl,.xml,.json",
        "button_label": "Choose MIDI or MusicXML Score",
        "launch_href": "/?practice=1",
        "launch_label": "Open Practice My Part Mixer",
        "handoff_view": "split",
        "handoff_practice": True,
        "specs_heading": "Part Breakdown, Grouping & Minus-One Export Capabilities",
        "specs": [
            ("Multi-Instrument & Ensemble Scope", "Isolate band, orchestral, chamber, quartet, worship, and choral parts across Format-1 multi-track MIDI, Type-0 multi-channel MIDI, and MusicXML / MXL"),
            ("Audition & Section Grouping", "5-second instant line audition before import, editable part names, and optional section grouping (for example pairing Violin I + II or Tenor + Bass)"),
            ("Live Rehearsal Controls", "Click-free real-time gain switching across My part only, My part louder (22% backing), All parts, and Without me (minus-one), plus bar ruler jump"),
            ("Speed & Loop Precision", "One-click 75% Slower and Normal BPM buttons, custom 36 to 260 BPM tempo clock with zero audio detuning, and exact measure-range loop bounds"),
            ("Clean Practice Exports", "Solo and minus-one Format-1 480 PPQ .midi (preserving unison channel separation) and stereo 16-bit Guide .wav downloads"),
        ],
        "steps_heading": "How to Break Down and Practice Your Part in Any MIDI or MusicXML Score",
        "steps": [
            {
                "name": "Upload Your Score in Practice Mode",
                "text": "Drop a .mid, .midi, .musicxml, or .mxl file above (or open any current studio project and click Practice my part) to inspect every track, channel, and written voice.",
            },
            {
                "name": "Audition, Label, or Group Lines",
                "text": "Click Listen beside any anonymous track or channel to confirm which instrument or harmony line is yours, rename it clearly, and click Start practicing.",
            },
            {
                "name": "Drill Loops with Focus & Minus-One Mixes",
                "text": "Learn notes with My part only, lock in ensemble timing with My part louder, rehearse solo over Without me, and export your custom loop or full minus-one mix.",
            },
        ],
        "faqs": [
            {
                "q": "Can I mute just my instrument to create a custom minus-one rehearsal track?",
                "a": "Yes. Choose your instrument or voice in the Part selector and click Without me. Every other part continues playing in time while your line is muted cleanly, and clicking Export WAV or Export MIDI downloads that exact minus-one mix.",
            },
            {
                "q": "What happens when two parts play the exact same unison note?",
                "a": "Because Practice my part preserves distinct source events and channels per part rather than merging pitches on one piano roll, muting Clarinet 1 leaves Clarinet 2's unison note intact on both live playback and exported minus-one MIDI/WAV files.",
            },
            {
                "q": "Can I slow down fast passages without changing the musical key or pitch?",
                "a": "Yes. Tempo adjustments scale the symbolic MIDI clock directly (36 to 260 BPM or one-click 75% speed), so every note renders at concert pitch with zero time-stretch phase artifacts.",
            },
            {
                "q": "Can I switch from part breakdown into lit-up piano key lessons?",
                "a": "Yes. At any moment you can click Learn to Play in the top studio bar to view notes on the 61-key LED piano with Wait-for-Note step guidance or edit notes directly on the VexFlow Grand Staff.",
            },
        ],
    },
    "learn-piano-online": {
        "slug": "learn-piano-online",
        "path": "/learn-piano-online",
        "nav_label": "Learn Piano Online",
        "kicker": "100% Free · 61-Key LED Key-Lighting · Wait-for-Note & Web MIDI · Zero AI",
        "h1": "Learn Piano Online Free in Your Browser: 61-Key LED Key-Lighting & Wait-for-Note",
        "page_title": "Learn Piano Online Free: Browser 61-Key LED Key-Lighting & Wait-for-Note MIDI Tutor | eleMusic Free MIDI Studio",
        "page_description": (
            "Learn piano free in your browser with Casio-style 61-key LED key lighting, Wait-for-Note step lessons, "
            "Arcade Flow grading, 24 built-in Songbook pieces, laptop keyboard keycaps, USB/Bluetooth Web MIDI, and custom MIDI/PDF upload."
        ),
        "lead": (
            "Plug in any USB or Bluetooth MIDI keyboard (or play immediately on your laptop keyboard with visible note and shortcut keycaps) "
            "to practice 24 built-in Songbook classics or any imported .mid, .pdf, or .musicxml score with Casio-style Right-Hand Ruby and "
            "Left-Hand Cyan LED key-lighting, Wait-for-Note step mode, and real-time VexFlow Grand Staff notation."
        ),
        "drop_title": "Launch the 61-Key LED Piano Tutor or Drop Any .MID, .PDF, or .MusicXML Song to Learn",
        "drop_hint": "PDFs and score photos run on-device. MIDI and MusicXML files send the file and its name to elemusic.studio for conversion.",
        "accept": ".mid,.midi,.pdf,.musicxml,.mxl,.xml,.svg,.jpg,.jpeg,.png",
        "button_label": "Import Your Own Song (.MID / .PDF / .MusicXML)",
        "launch_href": "/?launch=learn&view=split",
        "launch_label": "Start Free 61-Key LED Piano Lesson",
        "handoff_view": "split",
        "handoff_learn": True,
        "specs_heading": "Interactive Browser Piano Tutor & Hardware Web MIDI Specifications",
        "specs": [
            ("Lesson Modes", "Wait-for-Note (pauses scrolling until you strike the exact required notes), Watch & Listen (Casio Light Show demo), and Arcade Flow (in-tempo rhythm accuracy grading)"),
            ("Hand & Part Selection", "Both Hands Together, Right-Hand Melody Only (Ruby LEDs), Left-Hand Harmony/Bass Only (Cyan LEDs), and bar-range A/B section loop drills"),
            ("Hardware & Keyboard Input", "Zero-driver Web MIDI API for USB and Bluetooth digital pianos (sustain pedal CC64, velocity, auto-octave centering) plus full 2-octave computer keyboard layout"),
            ("Visual Reading Aids", "Synchronized VexFlow 4.2.5 Double-Bar Grand Staff + Piano Roll + 61-key virtual keyboard with toggleable note names (C4, F#4) and laptop keycaps"),
            ("Built-In & Custom Repertoire", "24 built-in Beginner, Classical, Ragtime, and Groove pieces (/songbook) plus unlimited custom .mid, .musicxml, .mxl, .pdf, and score photo imports"),
        ],
        "steps_heading": "How to Learn Any Piano Song Online Free with Wait-for-Note Key Lighting",
        "steps": [
            {
                "name": "Pick a Built-In Songbook Piece or Drop Your Own MIDI / Sheet Music PDF",
                "text": "Click Start Free 61-Key LED Piano Lesson (or browse all 24 pieces in /songbook, or drop any .mid, .pdf, or .musicxml score above) to load the notes onto the Grand Staff and 61-key LED stage.",
            },
            {
                "name": "Connect Your MIDI Keyboard or Use Laptop Keys in Wait-for-Note Mode",
                "text": "Plug in a USB/Bluetooth MIDI piano and click Connect MIDI (or press laptop keys right away). In Wait-for-Note mode, the score waits patiently until you hit each lit chord or melody note.",
            },
            {
                "name": "Loop Tricky Bars, Separate Hands, and Graduate to Arcade Flow",
                "text": "Isolate Right Hand or Left Hand, loop tough 2-bar or 4-bar phrases at 50% to 75% speed, then switch to Arcade Flow to earn star ratings in real musical time.",
            },
        ],
        "faqs": [
            {
                "q": "Does Wait-for-Note mode work with my physical USB or Bluetooth digital piano?",
                "a": "Yes. In Chrome, Edge, Opera, and Web MIDI-enabled browsers, plug your digital piano or MIDI controller in via USB (or pair Bluetooth MIDI) and click Connect MIDI. The tutor reads polyphonic chords, sustain pedal, and velocity live with zero software install.",
            },
            {
                "q": "Can I practice if I do not own a MIDI keyboard yet?",
                "a": "Yes. Every lit piano key and Grand Staff note can display its matching laptop keyboard shortcut (two full chromatic octaves plus Z/X octave shift), and you can also tap notes directly on touchscreen tablets and phones.",
            },
            {
                "q": "Can I upload a PDF of printed sheet music and learn it with lit-up keys?",
                "a": "Yes. Drop any vector or scanned sheet-music PDF into the importer; client-side optical music recognition transcribes the treble and bass staves in your browser so you can immediately launch Wait-for-Note LED lessons.",
            },
            {
                "q": "Is there a daily minute cap, paywall, or account signup to learn songs?",
                "a": "Never. All 24 Songbook lessons, custom MIDI/PDF/MusicXML uploads, hand separation, bar looping, and Arcade Flow grading on elemusic.studio are 100% free forever under the MIT open-source license.",
            },
        ],
    },
}


def list_workflow_pages() -> list[dict]:
    return list(WORKFLOW_PAGES.values())


def get_workflow_page(slug: str) -> dict | None:
    return WORKFLOW_PAGES.get(slug)


def build_workflow_jsonld(wf: dict) -> str:
    full_url = f"{SEO.SITE_ORIGIN}{wf['path']}"
    graph = [
        {
            "@type": "WebPage",
            "@id": f"{full_url}#page",
            "url": full_url,
            "name": wf["page_title"],
            "description": wf["page_description"],
            "isPartOf": {"@id": f"{SEO.SITE_ORIGIN}/#website"},
            "about": {"@id": f"{full_url}#tool"},
            "publisher": {"@id": "https://elemusic.fm/#org"},
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": SEO.SITE_NAME, "item": f"{SEO.SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": wf["nav_label"], "item": full_url},
            ],
        },
        {
            "@type": ["WebApplication", "SoftwareApplication"],
            "@id": f"{full_url}#tool",
            "name": f"{wf['nav_label']} | {SEO.SITE_NAME}",
            "url": full_url,
            "applicationCategory": "MultimediaApplication",
            "operatingSystem": "Any (Web Browser: macOS, Windows, Linux, iOS, iPadOS, Android, ChromeOS)",
            "isAccessibleForFree": True,
            "license": "https://opensource.org/licenses/MIT",
            "codeRepository": SEO.GITHUB_REPO_URL,
            "publisher": {"@id": "https://elemusic.fm/#org"},
            "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD",
                "availability": "https://schema.org/InStock",
            },
            "image": f"{SEO.SITE_ORIGIN}/og-image.png",
        },
        {
            "@type": "HowTo",
            "@id": f"{full_url}#howto",
            "name": wf["steps_heading"],
            "step": [
                {
                    "@type": "HowToStep",
                    "position": idx + 1,
                    "name": step["name"],
                    "text": step["text"],
                }
                for idx, step in enumerate(wf["steps"])
            ],
        },
        {
            "@type": "FAQPage",
            "@id": f"{full_url}#faq",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": item["q"],
                    "acceptedAnswer": {"@type": "Answer", "text": item["a"]},
                }
                for item in wf["faqs"]
            ],
        },
    ]
    return SEO.safe_json_for_script({"@context": "https://schema.org", "@graph": graph})
