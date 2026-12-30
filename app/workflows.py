"""Dedicated, functional high-intent workflow pages for eleMusic Free MIDI Studio (elemusic.studio).

Each workflow page pairs an interactive zero-login file dropzone / direct workstation mode launcher
with technical specifications, step-by-step HowTo JSON-LD, and workflow-specific FAQPage JSON-LD.
All outward strings maintain zero em/en dashes.
"""
from __future__ import annotations

from . import seo_content as SEO

WORKFLOW_PAGES: dict[str, dict] = {
    "pdf-sheet-music-to-midi": {
        "slug": "pdf-sheet-music-to-midi",
        "path": "/pdf-sheet-music-to-midi",
        "nav_label": "PDF to MIDI",
        "kicker": "Free sheet music converter · No login",
        "h1": "Convert PDF Sheet Music to MIDI & MusicXML Online Free",
        "page_title": "PDF Sheet Music to MIDI & MusicXML Online Free | eleMusic",
        "page_description": (
            "Convert printed or scanned PDF sheet music to MIDI or MusicXML free in your browser. Check the notes against the page before you export. No login."
        ),
        "lead": (
            "Choose a PDF of printed sheet music. Your browser reads the notes on your device. "
            "Check the result in the piano roll, then choose MIDI for a sequencer or MusicXML for a notation editor. "
            "A clear score exported from notation software is the best starting point."
        ),
        "drop_title": "Drop PDF Sheet Music Here or Choose a .PDF Score",
        "drop_hint": "Choose a PDF up to 25 MB. The PDF stays on your device.",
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
                "name": "Check the first bar and one difficult passage",
                "text": "Compare the key and time signatures against the printed page. Listen across a bar line with a tie or a rest. If the passage drifts, check the note lengths in the piano roll before correcting pitches.",
            },
            {
                "name": "Download 480 PPQ .MIDI, MusicXML, or Practice on Lit Keys",
                "text": "Click Export .MIDI (or .MID) to open every part in Logic Pro, Ableton Live, FL Studio, Reaper, or GarageBand, export MusicXML 4.0 for MuseScore or Dorico, or press Learn to Play for 61-key LED lessons.",
            },
        ],
        "faqs": [
            {
                "q": "Can I practice just the alto line from my PDF?",
                "a": "Yes, if the score gives the alto its own staff or clear stem directions. Use PDF part rehearsal to listen to the proposed lines before you accept them. Notes that share a stem can remain combined.",
                "guide": "/pdf-choir-and-ensemble-rehearsal",
                "label": "Check the parts in a choir PDF",
            },
            {
                "q": "Can it read scanned or slightly curved songbook PDFs as well as digital PDFs?",
                "a": "Yes, but a shadow near the binding can hide a staff line or accidental. Try a straight, evenly lit scan with the full width of each staff visible. Compare the last bar on the page with the original before importing a longer passage.",
            },
            {
                "q": "Will my exported .midi file keep tempo, time signature, key signature, and separate hands?",
                "a": "Format 1 MIDI saves the tempo, meter, key signature and separate tracks you see in the editor. If the reader combined two lines, exporting alone will keep them together. When you also have the original MusicXML file, try opening it directly.",
                "guide": "/musicxml-viewer",
                "label": "Open a MusicXML or MXL score",
            },
            {
                "q": "Can I turn my converted PDF score into a full studio song recording afterward?",
                "a": "Export your .midi or MusicXML free here. To arrange your own song with eleSheet in our paid app, eleMusic Create, sign up or sign in with Google, Apple or a password at https://create.elemusiclabs.com/login.",
            },
        ],
    },
    "sheet-music-photo-to-musicxml": {
        "slug": "sheet-music-photo-to-musicxml",
        "path": "/sheet-music-photo-to-musicxml",
        "nav_label": "Photo to MusicXML",
        "kicker": "100% Free · Smartphone Score Photo OMR · Zero Login",
        "h1": "Convert a Photo of Sheet Music to MusicXML & MIDI Free",
        "page_title": "Photo of Sheet Music to MusicXML & MIDI Free | eleMusic",
        "page_description": (
            "Turn a photo of printed sheet music into editable MusicXML or MIDI free in your browser. Check the notes before export. The photo stays on your device."
        ),
        "lead": (
            "Choose a photo of one printed page. Check the clefs, rests and accidentals against the image, "
            "then export MusicXML for notation software or MIDI for a sequencer. The reader works on your device."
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
                "a": "Both store notation. A .musicxml file is plain XML, while an .mxl file is a compressed package. Try reopening the file and checking the first and last measures before sharing it.",
                "guide": "/musicxml-viewer",
                "label": "Check an exported score in the MusicXML viewer",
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
        "h1": "Free online MIDI editor with piano roll and sheet music",
        "page_title": "Free Online Multi-Track MIDI Editor & Sequencer | eleMusic",
        "page_description": (
            "Edit a MIDI file online with a piano roll and sheet music side by side. Move notes, change instruments and export separate MIDI tracks or a PDF free."
        ),
        "lead": (
            "Open a .mid or .midi file, or start with a blank score. Drag a note in the piano roll and check the change "
            "on the staff beside it. You can save separate tracks, print a PDF or listen to a WAV without signing in."
        ),
        "drop_title": "Drop a .MID or .MIDI File to Edit, or Launch a Blank Canvas",
        "drop_hint": "The editor sends the selected MIDI file and its name to elemusic.studio for conversion. Format-0 and Format-1 files are supported.",
        "accept": ".mid,.midi,audio/midi,audio/x-midi",
        "button_label": "Open .MID / .MIDI File",
        "launch_href": "/?launch=blank&view=split",
        "launch_label": "Start a blank score",
        "handoff_view": "split",
        "specs_heading": "Browser MIDI Sequencer & DAW Interoperability Specs",
        "specs": [
            ("Tracks", "Melody, chords, bass, percussion, counterline and vocals, plus up to 12 custom parts"),
            ("Timing Resolution", "480 pulses per quarter note (480 PPQ) with 1/4, 1/8, 1/16, 1/32, and triplet snap plus deterministic Viterbi score cleanup"),
            ("Live Performance Inputs", "2-octave laptop keyboard (CapsLock-\\ or DAW A-Delete), 12 diatonic chord pads, arpeggiator, and USB/Bluetooth Web MIDI (CC64 sustain, pitch bend, CC1 mod)"),
            ("Sound", "19 Web Audio instruments and a 16-step drum machine"),
            ("DAW Compatibility", "Logic Pro, Ableton Live, FL Studio, Pro Tools, Reaper, Cubase, Studio One, Bitwig, and GarageBand"),
        ],
        "steps_heading": "How to Edit or Compose Multi-Track MIDI Online",
        "steps": [
            {
                "name": "Open a .MID File or Launch a Blank Multi-Track Session",
                "text": "Choose a MIDI file above or select Start a blank score. To try editing without a file, open a lesson in the Songbook and choose its sheet music view.",
            },
            {
                "name": "Draw, Record, Stamp Chords & Arrange Drums",
                "text": "Draw or drag notes in the Piano Roll while watching real-time Grand Staff notation update in Split View. Trigger diatonic chord pads (keys 1 to 9), program a 16-step drum groove, or record live via USB/Bluetooth MIDI.",
            },
            {
                "name": "Choose what to save",
                "text": "Use Export .MIDI for a multitrack file or Export Sheet Music (PDF) for a printout. Export WAV when the listener needs to hear the instrument sounds you chose.",
            },
        ],
        "faqs": [
            {
                "q": "How do I keep drums and bass on separate MIDI tracks?",
                "a": "Start with two distinct tracks and export the full arrangement as Format 1. Open the result in your sequencer and solo the bass. If the drums play too, check whether the source file already combined the parts. Try the five tracks in Neon Horizon as a comparison.",
                "guide": "/songbook/synthwave-horizon",
                "label": "Try the five-part Neon Horizon lesson",
            },
            {
                "q": "Can I ask for an instrumental recording of a favorite song?",
                "a": "For a new recording with an instrument carrying the vocal melody, eleMusic offers a separate US service. The inquiry is free. The team reviews eligibility and sends an individual USD quote. You decide whether to approve a public release under eleMusic before payment. You receive store links when available.",
                "guide": "https://elemusiclabs.com/custom-instrumental-covers/?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio&utm_content=workflow_midi_instrumental",
                "label": "Explore custom instrumental covers",
            },
            {
                "q": "Do I need to create an account or pay to save and export .midi files?",
                "a": "No. eleMusic Free MIDI Studio requires zero login, saves your active draft automatically in local browser IndexedDB, and exports unlimited .midi, .mid, Vector PDF, MusicXML, and WAV files at $0.",
            },
            {
                "q": "Can I connect a physical USB or Bluetooth MIDI keyboard?",
                "a": "In a browser with Web MIDI support, connect or pair your keyboard, choose Connect MIDI and allow access. If your browser cannot detect it, use the computer keyboard or the onscreen keys.",
            },
            {
                "q": "Does the editor use generative AI to alter my notes?",
                "a": "Never. Every note, chord pad, arpeggiator pattern, and Clean Score rhythm alignment on elemusic.studio is 100% deterministic music-theory and DSP code with zero AI.",
            },
            {
                "q": "Can I turn a text prompt into editable MIDI and WAV stems?",
                "a": "Yes, in the separate paid eleMusic Create app. Ask Beethoven for MIDI & Stems. Choose a key, tempo and instruments. Open the saved song to hear five parts and download the multitrack MIDI, individual MIDI files and synchronized WAV stems. You can import the .mid file here to edit it for free.",
                "guide": "https://create.elemusiclabs.com/midi-stems",
                "label": "Hear the five parts and see Create pricing",
            },
            {
                "q": "Can I keep the melody of a public domain song and change the backing?",
                "a": (
                    "You can edit the backing tracks yourself in Free MIDI Studio. In the US, the separate paid "
                    "eleMusic Create app can arrange selected songs from reviewed editions. Tell Beethoven or an "
                    "authorized MCP assistant the title, instruments and rhythm you want. Create keeps the melody "
                    "and saves a private instrumental MIDI arrangement."
                ),
                "guide": SEO.CREATE_ARRANGEMENTS_URL,
                "label": "See the current US song list in Create",
            },
            {
                "q": "Can I automate multi-track MIDI compilation over Model Context Protocol (MCP)?",
                "a": "Free MIDI Studio works without an account and has no MCP server. Sign in to eleMusic Create and approve the requested permissions to connect our OAuth 2.1 remote MCP server (com.elemusiclabs/mcp). Ask for a five-part MIDI & Stems session. The assistant calls elemusic_compose_midi_studio with stem_session=true and returns a private song link for the 480 PPQ MIDI and WAV files. Sign up or sign in with Google, Apple or a password at https://create.elemusiclabs.com/login.",
                "guide": "https://create.elemusiclabs.com/mcp-setup",
                "label": "Connect an assistant to Create",
            },
        ],
    },
    "musicxml-viewer": {
        "slug": "musicxml-viewer",
        "path": "/musicxml-viewer",
        "nav_label": "MusicXML Viewer",
        "kicker": "100% Free · Browser .MusicXML & .MXL Player & Converter",
        "h1": "Free Online MusicXML & MXL Viewer, Player & MIDI Converter",
        "page_title": "Free Online MusicXML & MXL Viewer & MIDI Player | eleMusic",
        "page_description": (
            "Open, play, edit, and convert MusicXML (.musicxml / .xml) and compressed .mxl scores free in your browser with zero install. Export .midi, PDF, or WAV."
        ),
        "lead": (
            "Open a .musicxml, .xml or .mxl score to hear the notes, edit a passage or print a PDF. "
            "You can choose a compressed MXL file directly. The viewer opens the score inside it."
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
            ("Software", "Free, open source and available without an account"),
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
                "a": "Yes. Drop the .mxl file directly into the viewer. If a file fails to open, try exporting it again from your notation software as uncompressed partwise MusicXML.",
            },
            {
                "q": "Can I edit notes inside a MusicXML file and re-export it?",
                "a": "Yes. Move a note or change its length, then export a new MusicXML or MXL file. Keep the source file as well. The exported score can use different page breaks and spacing.",
                "guide": "/online-midi-editor",
                "label": "Edit notes in the piano roll",
            },
            {
                "q": "Does playback work on iPad, iPhone, Android, Chromebook, Mac, and Windows?",
                "a": "Yes. Rendering and synthesis use standard HTML5 Canvas/SVG and the Web Audio API, running smoothly across desktop, tablet, Chromebook, and mobile browsers with zero plugins.",
            },
            {
                "q": "Can I share an interactive link to a loaded MusicXML arrangement with students or bandmates?",
                "a": "Yes. Choose Share Link in the studio toolbar. Anyone with the link can open the score and use the export buttons. For a rehearsal file that learners can play offline, download a Guide WAV instead.",
                "guide": "/practice-my-part",
                "label": "Make a practice file for one part",
            },
        ],
    },
    "choir-practice-tracks": {
        "slug": "choir-practice-tracks",
        "path": "/choir-practice-tracks",
        "nav_label": "Choir Practice Tracks",
        "kicker": "Practice my part · Free MIDI rehearsal",
        "h1": "Free choir practice tracks from PDF, MIDI and MusicXML",
        "page_title": "Free Choir Practice Tracks (PDF, MIDI, MusicXML) | eleMusic",
        "page_description": (
            "Open a choir PDF, MIDI or MusicXML score. Hear your part alone, louder or muted. "
            "Loop tricky bars and download MIDI or WAV practice tracks free. No login."
        ),
        "lead": (
            "Make a rehearsal track for soprano, alto, tenor or bass. Choose your score, listen to each line, "
            "then save an instrumental guide with your part alone, louder or muted. No account required."
        ),
        "drop_title": "Choose or drop a score",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives MIDI, MusicXML, MXL and project files with their filenames for conversion.",
        "accept": ".mid,.midi,.musicxml,.xml,.mxl,.json,.elemusic-midi,.pdf,application/pdf",
        "button_label": "Choose a file",
        "launch_href": "/?practice=1",
        "launch_label": "Open Practice my part",
        "handoff_view": "roll",
        "handoff_practice": True,
        "specs_heading": "What works with the part isolator?",
        "specs": [
            ("Sheet music PDF", "Studio reads separate staves and looks for up and down stems on shared staves. Check the suggested parts, especially on scans, at crossings and on long notes without stems."),
            ("MIDI", "Separate tracks or channels identify the parts. Notes in a single unnamed channel on one track stay together."),
            ("MusicXML and MXL", "Separate parts and written voices can share a staff. A chord in a single voice stays together."),
            ("Tempo and score length", "Rehearse at a steady tempo in one meter. Import up to 12 additional parts and 512 bars. For meter changes, export one section at a time."),
            ("Practice files", "Download the mix as MIDI or an instrumental stereo WAV. For a WAV longer than 15 minutes, export shorter loops or use MIDI."),
            ("Studio project", "Save project keeps every track and its labels, including parts you muted for practice. Reopen the JSON file with Import parts."),
        ],
        "steps_heading": "How to make a choir practice track",
        "steps": [
            {
                "name": "Check the parts",
                "text": "Choose your file above. Press Listen beside each line, name it and select Start practicing. To rehearse two lines together, give them the same group name.",
            },
            {
                "name": "Find your entrance",
                "text": "Select your line under Your part. Tap a bar in Full score or My part, then press My part only and Play. Scroll ahead and choose Resume to follow playback again. Try Loop bars at 75% speed for a difficult phrase.",
            },
            {
                "name": "Sing with the ensemble",
                "text": "Choose My part louder to hear the harmony behind you. Try All parts at the original balance, then switch to Without me and sing the missing line.",
            },
            {
                "name": "Take your mix with you",
                "text": "Choose Download MIDI or Guide WAV. The download uses the selected tempo and mix. Leave Loop bars on for just that passage or turn it off for the whole piece.",
            },
        ],
        "faqs": [
            {
                "q": "How can I hear just the alto part for free?",
                "a": "Open Practice my part, choose Import parts and review the lines in your PDF, MIDI or MusicXML file. Select Alto, My part only and Play. You can practice and download the guide without an account or credits.",
            },
            {
                "q": "How do I make two rehearsal tracks for the same section?",
                "a": "Select Alto and choose My part louder. Download Guide WAV for the first pass. Leave the tempo and bar range unchanged, switch to Without me and save a second WAV. Singers can now practice with the same cues while the guide line drops out.",
                "guide": "/minus-one-practice-track-maker",
                "label": "Make a minus-one rehearsal track",
            },
            {
                "q": "Can I practice an instrument instead of a choir part?",
                "a": "Yes. The same controls work for a band or orchestra. For example, choose second violin and loop the bars around your entrance. Listen once with My part louder, then play along with Without me.",
            },
            {
                "q": "Can I separate two singers on the same staff?",
                "a": "Often. On a PDF, look for stems pointing in opposite directions on each staff. Listen to each line before accepting the names. If notes share a single stem, try MusicXML with written voices or MIDI with separate tracks.",
                "guide": "/satb-vocal-part-isolator",
                "label": "Check a soprano and alto crossing",
            },
            {
                "q": "Can I make choir practice tracks from a scanned PDF?",
                "a": "Yes. Choose Import parts and open your PDF. Studio reads it on your device. Preview each part and check the notes and timing against the page. Clear digital scores work best. A scan can miss notes or combine voices. For a photo, use Import Sheet / MIDI in the main editor.",
                "guide": "/pdf-choir-and-ensemble-rehearsal",
                "label": "Review a scanned choir score",
            },
            {
                "q": "Can I isolate a voice in an MP3 of my choir?",
                "a": "Practice my part plays instrumental guides from written notes or MIDI. It cannot extract a singer from a mixed recording or sing the lyrics.",
            },
        ],
    },
    "free-ringtone-maker": {
        "slug": "free-ringtone-maker",
        "path": "/free-ringtone-maker",
        "nav_label": "Free Ringtone Maker",
        "kicker": "100% Free · Native iPhone .M4R & Android .MP3 · Retro & Studio",
        "h1": "Free Online iPhone (.m4r) & Android (.mp3) Ringtone Maker from MIDI & Sheet Music",
        "page_title": "Free iPhone (.m4r) & Android Ringtone Maker | eleMusic",
        "page_description": (
            "Make free iPhone (.m4r) and Android (.mp3 / .wav) ringtones in your browser from MIDI, PDF scores, or Nokia RTTTL, with retro synth modes and loop crop."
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
                "a": "elemusic.studio synthesizes deterministic, zero-AI instrumental and retro chip/FM ringtones completely free from scores and MIDI. eleMusic Create is a separate paid app. Sign up or sign in with Google, Apple or a password at https://create.elemusiclabs.com/login.",
            },
            {
                "q": "Are exported ringtones watermarked or rate-limited behind an email gate?",
                "a": "You can make a ringtone from your own MIDI without a watermark or an email signup. For a cleaner loop, adjust the note lengths in the editor before opening the ringtone tool.",
                "guide": "/online-midi-editor",
                "label": "Edit the timing of your MIDI file",
            },
        ],
    },
    "practice-my-part": {
        "slug": "practice-my-part",
        "path": "/practice-my-part",
        "nav_label": "Part Breakdown & Rehearsal",
        "kicker": "100% Free · Multi-Track Part Isolator · Minus-One MIDI & WAV · Zero AI",
        "h1": "Practice my part from PDF, MIDI or MusicXML",
        "page_title": "Practice My Part | Free PDF, MIDI & MusicXML Part Isolator",
        "page_description": (
            "Rehearse any vocal or instrument part from PDF, MIDI, or MusicXML. Solo your line, play over a minus-one mix, loop bars, slow BPM, and export MIDI or WAV."
        ),
        "lead": (
            "Listen to your instrument by itself or rehearse a whole section together. For example, give Violin I "
            "and Violin II the same group name to hear both lines. Leave the names separate to practice just one."
        ),
        "drop_title": "Choose or drop a PDF, MIDI or MusicXML score",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives other files and their names for conversion.",
        "accept": ".mid,.midi,.musicxml,.mxl,.xml,.json,.elemusic-midi,.pdf,application/pdf",
        "button_label": "Choose a score",
        "launch_href": "/?practice=1",
        "launch_label": "Open Practice My Part Mixer",
        "handoff_view": "split",
        "handoff_practice": True,
        "specs_heading": "Part Breakdown, Grouping & Minus-One Export Capabilities",
        "specs": [
            ("Multi-Instrument & Ensemble Scope", "Isolate band, orchestral, chamber, quartet, worship, and choral parts across Format-1 multi-track MIDI, Type-0 multi-channel MIDI, and MusicXML / MXL"),
            ("Audition & Section Grouping", "5-second instant line audition before import, editable part names, and optional section grouping (for example pairing Violin I + II or Tenor + Bass)"),
            ("Music stand", "Read the full score or your selected part. Tap a bar to seek, scroll ahead or switch to Timeline without changing the mix."),
            ("Live Rehearsal Controls", "Click-free real-time gain switching across My part only, My part louder (22% backing), All parts, and Without me (minus-one), plus bar ruler jump"),
            ("Speed and loops", "Choose 75% for three quarters of the original speed, type a tempo from 36 to 260 BPM or choose Original. Loop bars repeats the selected passage."),
            ("Clean Practice Exports", "Solo and minus-one Format-1 .midi (preserving unison channel separation) and stereo 16-bit Guide .wav downloads"),
        ],
        "steps_heading": "How to practice one part of a score",
        "steps": [
            {
                "name": "Open your score",
                "text": "Choose a PDF, MIDI or MusicXML file. PDF parts are estimates. Check each line against your score before you practice.",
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
                "a": "Yes. Select your instrument under Your part and choose Without me. Use Guide WAV or Download MIDI to save the backing. If you see only one part, try a file with separate tracks, voices or channels.",
                "guide": "/songbook/canon-in-d",
                "label": "Try following the lead over the strings in Canon in D",
            },
            {
                "q": "What happens when two parts play the exact same unison note?",
                "a": "When two parts contain the same note, muting Clarinet 1 leaves Clarinet 2 audible in playback and MIDI or WAV downloads. On a PDF, listen to both parts first. One printed notehead can hide a unison.",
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
        "page_title": "Learn Piano Online Free: 61-Key LED MIDI Tutor | eleMusic",
        "page_description": (
            "Learn piano free in your browser with 61-key LED key lighting, Wait-for-Note lessons, 24 Songbook pieces, laptop keycaps, Web MIDI, and PDF/MIDI import."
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
            ("Structured Music Theory Courses", "Pair open score practice with eleMusic Academy (eletheory.com): 16 interactive music theory, ear training, rhythm, and piano courses (216 lessons, first 2 lessons per course free) for ages 13+"),
        ],
        "steps_heading": "How to Learn Any Piano Song Online Free with Wait-for-Note Key Lighting",
        "steps": [
            {
                "name": "Pick a Built-In Songbook Piece or Drop Your Own MIDI / Sheet Music PDF",
                "text": "Choose a Songbook lesson or drop a MIDI, PDF or MusicXML score above. In Wait-for-Note, start by finding the first highlighted key. Release it before playing a repeated note.",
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
                "guide": "/songbook/ode-to-joy",
                "label": "Try the eight-bar Ode to Joy lesson",
            },
            {
                "q": "Can I upload a PDF of printed sheet music and learn it with lit-up keys?",
                "a": "Yes. Your browser reads the printed page on your device. Check both hands against the PDF before you practice. A blurred scan or a shared staff can cause the reader to miss notes or combine voices.",
                "guide": "/pdf-sheet-music-to-midi",
                "label": "Check the notes after importing a PDF",
            },
            {
                "q": "Is there a daily minute cap, paywall, or account signup to learn songs?",
                "a": "No. You can practice all 24 Songbook lessons or import your own score for free, without signing in.",
                "guide": "/songbook",
                "label": "Choose a lesson by skill and difficulty",
            },
            {
                "q": "Where can I take structured music theory, rhythm, and ear-training courses?",
                "a": "eleMusic Academy (eletheory.com) offers 16 structured music theory, piano, rhythm, solfege, harmony, and ear-training courses with 216 interactive lessons for teens and adults ages 13 and up. The first two lessons in every course (32 lessons total) are free in your browser without an account.",
                "guide": "https://eletheory.com/courses",
                "label": "Browse 16 music theory courses on eleMusic Academy",
            },
        ],
    },
    "minus-one-practice-track-maker": {
        "slug": "minus-one-practice-track-maker",
        "path": "/minus-one-practice-track-maker",
        "nav_label": "Minus-One Practice Track Maker",
        "kicker": "100% Free · Without-Me Accompaniment · Band, Orchestra & Choir · Zero AI",
        "h1": "Free Minus-One Practice Track Maker for Band, Orchestra, Quartet & Choir",
        "page_title": "Free Minus-One Practice Track Maker (PDF & MIDI) | eleMusic",
        "page_description": (
            "Mute your instrument or vocal line in any PDF, MIDI, or MusicXML score for minus-one accompaniment. Loop bars, slow BPM, and export WAV or MIDI free."
        ),
        "lead": (
            "Make a backing track that leaves room for your part. Choose a score with separate lines and select "
            "Without me. Start the loop one bar before your entrance to hear the cue, then export a WAV or MIDI file."
        ),
        "drop_title": "Choose or drop a PDF, MIDI or MusicXML ensemble score",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives MIDI, MusicXML, MXL and project files with their filenames for conversion.",
        "accept": ".mid,.midi,.musicxml,.mxl,.xml,.json,.elemusic-midi,.pdf,application/pdf",
        "button_label": "Choose ensemble score",
        "launch_href": "/?practice=1",
        "launch_label": "Open Minus-One Mixer",
        "handoff_view": "split",
        "handoff_practice": True,
        "specs_heading": "Minus-One Accompaniment & Ensemble Rehearsal Specifications",
        "specs": [
            ("Supported Ensemble Formats", "Format-1 multi-track MIDI, Type-0 multi-channel MIDI, uncompressed .musicxml, compressed .mxl, and on-device printed/scanned PDF scores"),
            ("Four Instant Mixes", "My part only (100% solo), My part louder (full line over 22% ensemble), All parts (reference balance), and Without me (true minus-one)"),
            ("Unison & Section Integrity", "Muting Flute 1 or Soprano 1 preserves unison notes played simultaneously by Flute 2 or Alto on separate MIDI channels or MusicXML voices"),
            ("Section Pairing", "Assign matching group names (such as Violins, Horns, or Tenor + Bass) to solo or mute an entire section together"),
            ("Offline Rehearsal Exports", "Download your exact minus-one mix (full piece or selected measure loop, at your chosen tempo) as stereo 16-bit Guide .wav or Format-1 .midi"),
        ],
        "steps_heading": "How to make a free minus-one practice track",
        "steps": [
            {
                "name": "Import your ensemble score",
                "text": "Drop a MusicXML, MXL, MIDI, or PDF score above. Preview each detected line with Listen so you know which part is yours before starting.",
            },
            {
                "name": "Rehearse from solo to Without me",
                "text": "Select your instrument or voice under Your part. Learn tough intervals on My part only, check intonation against My part louder, then click Without me to play solo over the accompaniment.",
            },
            {
                "name": "Loop bars and download Guide WAV or MIDI",
                "text": "Set Loop bars around tricky transitions, dial speed to 75% if needed, and download Guide WAV or MIDI for offline rehearsal on any phone or tablet.",
            },
        ],
        "faqs": [
            {
                "q": "What is a minus-one practice track?",
                "a": "A minus-one track plays the entire ensemble arrangement except for the single instrument or vocal line you perform. Practicing over Without me verifies that you can count rests, hear harmonic cues, and hold your line without leaning on a guide melody.",
            },
            {
                "q": "Why can I still hear my melody after muting it?",
                "a": "Another instrument may double your line. In Full score, check which parts move together, then choose Edit parts. Give the tracks you want to silence the same group name. Select that group and try Without me again.",
                "guide": "/songbook/boogie-blues-shuffle",
                "label": "Practice a missing bass line with drums and piano",
            },
            {
                "q": "Can I remove a lead instrument or singer from an MP3 audio recording?",
                "a": "No. Practice my part builds clean minus-one mixes deterministically from symbolic scores (PDF staves/stems, MusicXML voices, and MIDI tracks). It does not perform neural stem separation on mixed MP3 or WAV recordings.",
            },
            {
                "q": "Does the downloaded minus-one WAV keep my slower practice tempo?",
                "a": "Yes. Both Download MIDI and Guide WAV render the exact mix mode (such as Without me), BPM tempo, and active bar-loop range you selected in the rehearsal bar.",
            },
        ],
    },
    "satb-vocal-part-isolator": {
        "slug": "satb-vocal-part-isolator",
        "path": "/satb-vocal-part-isolator",
        "nav_label": "SATB Vocal Part Isolator",
        "kicker": "Free choir rehearsal · No login",
        "h1": "Isolate soprano, alto, tenor or bass from an SATB score",
        "page_title": "Free SATB Vocal Part Isolator (Soprano to Bass) | eleMusic",
        "page_description": (
            "Practice one SATB choir part from a PDF, MusicXML or MIDI score. Check shared staves, follow voice crossings and save a free instrumental WAV or MIDI guide."
        ),
        "lead": (
            "Open a score and select a voice to hear an instrumental guide for that line. "
            "MusicXML with written voices or MIDI with separate tracks works best when the alto goes above the soprano. "
            "For a PDF, check each suggested part against the page."
        ),
        "drop_title": "Choose or drop a choral PDF, MusicXML, MXL or MIDI score",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives MIDI, MusicXML, MXL and project files with their filenames for conversion.",
        "accept": ".mid,.midi,.musicxml,.mxl,.xml,.json,.elemusic-midi,.pdf,application/pdf",
        "button_label": "Choose choral score",
        "launch_href": "/?practice=1",
        "launch_label": "Open SATB Part Isolator",
        "handoff_view": "roll",
        "handoff_practice": True,
        "specs_heading": "Choral Voicing, Shared-Staff & Harmony Learning Capabilities",
        "specs": [
            ("Supported Voicings", "SATB, SAB, SSA, SSAA, TTBB, barbershop quartet (Tenor, Lead, Baritone, Bass), 2-part treble, and up to 12-part divisi"),
            ("Shared-Staff Voice Crossings", "Preserves explicit MusicXML voice tags and multi-track MIDI channels when Alto crosses above Soprano or Tenor crosses below Bass"),
            ("Closed-Score Hymnals & PDFs", "On-device PDF reader separates treble and bass staves and inspects up-stems versus down-stems for 4-part hymn and octavo layouts"),
            ("Contour Strip Visualizer", "Horizontal per-voice pitch contour strips show your interval jumps and rhythmic entrances visually as the score plays"),
            ("Zero Per-Singer Fees", "100% free and MIT open source with no choir-member seat limits, no accounts, and unlimited MIDI and Guide WAV downloads"),
        ],
        "steps_heading": "How to isolate Soprano, Alto, Tenor, or Bass from a score",
        "steps": [
            {
                "name": "Load your choral score or try the four-voice demo",
                "text": "Drop a MuseScore / Finale / Dorico .mxl or .musicxml file, multi-track .mid, or choral PDF above, or click Open SATB Part Isolator and select Try four voices.",
            },
            {
                "name": "Confirm the lines",
                "text": "Press Listen on each line. Check the labels and select Start practicing. For two soprano lines, give each a distinct name so you can practice them individually.",
            },
            {
                "name": "Test the crossing",
                "text": "In the example, loop bars 4 to 6 and select Alto. Listen with My part only, then watch Full score with All parts. At bar 5, follow the alto above the soprano and back to a shared note. Try singing it with Without me.",
            },
        ],
        "faqs": [
            {
                "q": "What if I see two parts instead of four?",
                "a": "Two printed staves can carry four voices. Look for opposing stems on each staff. If both notes share a stem, Studio may keep them together. Ask for MusicXML with the four voices written separately or a MIDI export with one track per section.",
                "guide": "/pdf-choir-and-ensemble-rehearsal",
                "label": "Check a shared staff in a choir PDF",
            },
            {
                "q": "Which file format gives the cleanest SATB separation?",
                "a": "Choose MusicXML or MXL with a distinct voice for each singer, or MIDI with a separate track or channel for each line. A chord saved as a single voice can stay together in either format. Listen to the lines before accepting the labels.",
            },
            {
                "q": "Can choir directors export all four SATB learning mixes for their singers?",
                "a": "Yes. Select Soprano and download My part louder or My part only as Guide WAV, then switch the dropdown to Alto, Tenor, Bass, and Without me to download clean rehearsal files for the whole choir at zero cost.",
            },
            {
                "q": "Does the SATB isolator synthesize sung words or instrumental guide tones?",
                "a": "You hear instrumental guide tones. Studio reads the score and leaves the words to you. This tool cannot extract one singer from a choir recording.",
            },
        ],
    },
    "pdf-choir-and-ensemble-rehearsal": {
        "slug": "pdf-choir-and-ensemble-rehearsal",
        "path": "/pdf-choir-and-ensemble-rehearsal",
        "nav_label": "PDF Score Part Rehearsal",
        "kicker": "Practice my part · On-device PDF reader",
        "h1": "Rehearse one choir or ensemble part from a PDF score",
        "page_title": "Practice Choir & Ensemble Parts from PDF Scores | eleMusic",
        "page_description": (
            "Open a printed or scanned PDF score in your browser to preview and rehearse individual staves and opposing stems on-device. Free, no login, zero AI."
        ),
        "lead": (
            "Choose a printed or scanned score. Listen to each suggested line before starting rehearsal. "
            "Separate staves and stems pointing in opposite directions help the reader distinguish singers on the same page."
        ),
        "drop_title": "Choose or drop a printed or scanned PDF score",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives other supported files and their names for conversion.",
        "accept": ".pdf,application/pdf,.musicxml,.mxl,.xml,.mid,.midi,.json,.elemusic-midi",
        "button_label": "Choose a PDF score",
        "launch_href": "/?practice=1",
        "launch_label": "Open PDF Part Rehearsal",
        "handoff_view": "split",
        "handoff_practice": True,
        "specs_heading": "On-Device PDF Part Extraction & Review Specifications",
        "specs": [
            ("100% Local Browser Privacy", "PDF pages render and transcribe inside your browser tab via PDF.js and deterministic staff/stem geometry; raw PDFs never upload"),
            ("Open-Score & Closed-Score Staves", "Follows separate staves per system (open choral or chamber score) as well as up-stem versus down-stem voices on shared staves"),
            ("Pre-Practice Audition & Warnings", "Preview each inferred line for 5 seconds, inspect flagged uncertain measures, rename parts, or group accompaniment staves before rehearsal"),
            ("Note-Level Correction", "Open any imported score on the VexFlow Grand Staff and Piano Roll to fix a misread scan accidental or tie, then reopen Practice my part"),
            ("Export to MusicXML & MIDI", "Save your reviewed PDF rehearsal parts as reusable Studio JSON, multi-track .midi, MusicXML 4.0 (.musicxml / .mxl), or Guide .wav"),
        ],
        "steps_heading": "How to rehearse your part from a PDF score",
        "steps": [
            {
                "name": "Select your PDF score",
                "text": "Choose a digital or scanned PDF above (or open Practice my part and click Import parts). Your browser reads the staves and opposing stems locally.",
            },
            {
                "name": "Audition suggested lines and check warnings",
                "text": "Count the parts on the first system and compare them with the suggested lines. Press Listen beside each one. Check a unison, a whole note and a page turn against your copy before you rely on the guide.",
            },
            {
                "name": "Rehearse, fix any note, and export",
                "text": "Practice with My part only, My part louder, and Without me, loop tough measures at 75% tempo, and export your rehearsal MIDI or Guide WAV.",
            },
        ],
        "faqs": [
            {
                "q": "Is my choir or band PDF uploaded to a cloud server?",
                "a": "No. PDF rehearsal runs completely inside your browser on your computer, tablet, or phone. Your PDF file stays on your device.",
            },
            {
                "q": "How does Studio separate two voices printed on the same staff in a PDF?",
                "a": "When two voices share one staff (such as Soprano and Alto in a hymn), Studio inspects opposing stem directions (stems up versus stems down) and vertical voice continuity across each system. Always audition both lines first, since whole notes lack stems and a single notehead can represent a unison.",
            },
            {
                "q": "What if a scanned PDF misses a note or merges a measure?",
                "a": "Check the first bar where the timing changes. Try a clearer scan or correct the notes in the piano roll. If the staff layout changes between pages, try one consistent section at a time. Save the corrected project before continuing.",
                "guide": "/pdf-sheet-music-to-midi",
                "label": "Convert a PDF into editable MIDI or MusicXML",
            },
            {
                "q": "Can I also take a smartphone photo of paper sheet music?",
                "a": "Yes. Take a straight, evenly lit photo of one page. Open the photo reader to edit it, or choose Import Sheet / MIDI in the main studio. PDF rehearsal accepts PDF scores directly.",
                "guide": "/sheet-music-photo-to-musicxml",
                "label": "Use the photo reader for a single page",
            },
        ],
    },
    "sheet-music-tempo-changer-and-looper": {
        "slug": "sheet-music-tempo-changer-and-looper",
        "path": "/sheet-music-tempo-changer-and-looper",
        "nav_label": "Sheet Music Tempo & Bar Looper",
        "kicker": "100% Free · 36-260 BPM Pitch-True Clock · Exact Measure A/B Loops · Zero AI",
        "h1": "Free Sheet Music & MIDI Tempo Changer and Measure Looper (Zero Pitch Shift)",
        "page_title": "Free Sheet Music Tempo Changer & Measure Looper | eleMusic",
        "page_description": (
            "Slow down measures in PDF sheet music, MusicXML, or MIDI from 36 to 260 BPM with zero pitch shift. Loop exact bar ranges and export WAV or MIDI free."
        ),
        "lead": (
            "Choose two difficult bars in a PDF, MusicXML or MIDI score. Include the bar before them so you can hear "
            "the entrance. Choose 75% to practice at three quarters of the original speed without changing pitch."
        ),
        "drop_title": "Choose or drop a PDF, MusicXML or MIDI score to loop and slow down",
        "drop_hint": "Up to 25 MB. PDFs stay on this device. Studio receives MIDI, MusicXML, MXL and project files with their filenames for conversion.",
        "accept": ".mid,.midi,.musicxml,.mxl,.xml,.json,.elemusic-midi,.pdf,application/pdf",
        "button_label": "Choose a score to loop",
        "launch_href": "/?practice=1",
        "launch_label": "Open Tempo & Bar Looper",
        "handoff_view": "split",
        "handoff_practice": True,
        "specs_heading": "Tempo Scaling, Measure Looping & Practice Export Details",
        "specs": [
            ("Practice tempo", "Set 36 to 260 BPM. The 75% button uses the original tempo each time. Original restores the written tempo."),
            ("Measure-Exact Loop Bounds", "Set exact Start Bar and End Bar numbers (or tap any bar on the timeline ruler) for seamless, beat-accurate A/B phrase repetition"),
            ("Combined Part Isolation", "Pair bar looping with My part only, My part louder, Without me, or 61-key LED Wait-for-Note piano step lessons"),
            ("Metronome & Count-In", "Toggleable Web Audio click track (hotkey M) synchronized to the active meter and slowed practice BPM"),
            ("Slow-Tempo File Exports", "Download your looped passage or full score at the slowed practice BPM as a stereo Guide .wav or 480 PPQ .midi file"),
        ],
        "steps_heading": "How to loop and slow down difficult bars in a score",
        "steps": [
            {
                "name": "Load your PDF, MusicXML, or MIDI file",
                "text": "Drop your score above and confirm the detected parts (or open any built-in piece from the 24-song Songbook).",
            },
            {
                "name": "Set your Start Bar, End Bar, and slow BPM",
                "text": "Enable Loop bars over the phrase you are drilling, click 75% speed (or type any custom BPM down to 36 BPM), and press Play.",
            },
            {
                "name": "Step tempo up or export a slow rehearsal WAV",
                "text": "Once the passage feels effortless solo, raise BPM in 5 to 10 BPM increments, switch to Without me, or download a slow Guide WAV.",
            },
        ],
        "faqs": [
            {
                "q": "How do I build speed without changing the saved score?",
                "a": "Try Prelude in C at 88 BPM. Choose 75% to rehearse at 66 BPM. After two steady runs, type 70 in the BPM box. Choose Original when you are ready to test all eight bars. Save project keeps the original tempo.",
                "guide": "/songbook/prelude-in-c",
                "label": "Use the eight-bar Prelude in C exercise",
            },
            {
                "q": "Can I export just a 4-bar loop as a WAV or MIDI file?",
                "a": "Yes. While Loop bars is active in Practice my part, clicking Download MIDI or Guide WAV exports that exact looped measure range at your chosen mix and tempo. Turn Loop bars off to export the full piece.",
            },
            {
                "q": "Can I also loop 2-bar and 4-bar phrases in piano Wait-for-Note mode?",
                "a": "Yes. Switch to Learn to Play at the top of the studio and choose Loop 2 Bars or Loop 4 Bars in the lesson bar to drill phrases step-by-step on lit piano keys.",
            },
            {
                "q": "Does changing tempo alter the key signature or concert pitch?",
                "a": "Never. Tempo and transposition are completely independent controls in elemusic.studio.",
            },
        ],
    },
    "piano-hand-separation-and-wait-for-note": {
        "slug": "piano-hand-separation-and-wait-for-note",
        "path": "/piano-hand-separation-and-wait-for-note",
        "nav_label": "Piano Hand Separation & Wait-for-Note",
        "kicker": "100% Free · Right-Hand Ruby & Left-Hand Cyan LEDs · Web MIDI Tutor · Zero AI",
        "h1": "Practice Right-Hand & Left-Hand Piano Parts Separately with Wait-for-Note Key Lighting",
        "page_title": "Piano Hand Separation & Wait-for-Note MIDI Tutor | eleMusic",
        "page_description": (
            "Isolate Right-Hand (Ruby LED) and Left-Hand (Cyan LED) piano lines from MIDI, MusicXML, or PDF scores with Wait-for-Note and USB/Bluetooth Web MIDI."
        ),
        "lead": (
            "Choose Right Hand or Left Hand in Wait-for-Note. The score pauses for the highlighted keys. "
            "Repeat a short phrase with each hand, then try Both Hands at a slower tempo."
        ),
        "drop_title": "Start Hands-Separate Piano Practice or Drop Any .MID, .PDF, or .MusicXML Score",
        "drop_hint": "PDFs and score photos run on-device. MIDI and MusicXML files send the file and its name to elemusic.studio for conversion.",
        "accept": ".mid,.midi,.pdf,.musicxml,.mxl,.xml,.svg,.jpg,.jpeg,.png",
        "button_label": "Import Piano Score (.MID / .PDF / .MusicXML)",
        "launch_href": "/?launch=learn&view=split",
        "launch_label": "Open Hands-Separate Piano Tutor",
        "handoff_view": "split",
        "handoff_learn": True,
        "specs_heading": "Right/Left Hand Separation & Wait-for-Note Lesson Features",
        "specs": [
            ("Independent Hand Modes", "Switch live between Right Hand Only (Ruby key LEDs), Left Hand Only (Cyan key LEDs), and Both Hands Together"),
            ("Wait-for-Note Step Clock", "Playback pauses patiently at every chord or note on the Grand Staff and 61-key LED stage until you strike the exact keys"),
            ("Phrase Looping & Speed", "2-bar and 4-bar phrase steppers with < / > navigation, slow practice BPM, and +25% Speed Up progression after completion"),
            ("Plug-and-Play Hardware MIDI", "Connect Yamaha, Roland, Casio, Kawai, Nord, Arturia, Akai, or Novation keyboards over USB or Bluetooth Web MIDI with sustain CC64"),
            ("On-Staff Reading Helpers", "Toggleable note names (C4, F#4) and laptop keycaps rendered directly on VexFlow Grand Staff noteheads and piano keys"),
        ],
        "steps_heading": "How to Practice Piano Hands Separately in Your Browser",
        "steps": [
            {
                "name": "Load a Built-In Songbook Classic or Import Your Piano PDF / MIDI",
                "text": "Click Open Hands-Separate Piano Tutor (or pick any piece in /songbook, or drop a .pdf, .musicxml, or .mid file above) to display treble and bass staves above the 61-key LED keyboard.",
            },
            {
                "name": "Drill Right Hand, Then Left Hand in Wait-for-Note Mode",
                "text": "Select Right Hand in the Learn bar and step through the melody in Wait-for-Note mode, then switch to Left Hand to lock in bass and chord voicings over 2-bar or 4-bar loops.",
            },
            {
                "name": "Combine Both Hands and Test Timing in Arcade Flow",
                "text": "Select Both Hands at 75% tempo, watch Ruby and Cyan LEDs guide finger placement together, and switch to Arcade Flow for in-tempo accuracy and streak scoring.",
            },
        ],
        "faqs": [
            {
                "q": "How does the tutor separate Right Hand and Left Hand in imported MIDI or PDF files?",
                "a": "MusicXML treble and bass staves, multi-track Lead versus Chords/Bass tracks, and split-point piano voicings map automatically onto Right-Hand (Ruby LED) treble targets and Left-Hand (Cyan LED) bass/harmony targets.",
            },
            {
                "q": "How do I get both hands to meet after a rest?",
                "a": "Choose one hand in Wait-for-Note. Start a bar before the other hand enters, count through the rest and practice the entry alone. Switch to Both Hands at a slower speed and listen for the two parts landing together.",
                "guide": "/songbook/fur-elise",
                "label": "Practice the opening of Fur Elise",
            },
            {
                "q": "Which digital pianos and MIDI controllers are compatible?",
                "a": "Use a MIDI controller your device recognizes and a browser that supports Web MIDI. Select Connect MIDI and allow the browser to use the keyboard. You can also play with laptop keys or the onscreen piano.",
            },
            {
                "q": "Can I practice one hand for free?",
                "a": "Yes. Practice either hand with your own score or a Songbook lesson. There is no account or daily practice limit.",
            },
            {
                "q": "Does eleMusic offer structured piano, rhythm, and music theory courses?",
                "a": "Yes. eleMusic Academy (eletheory.com) provides 16 interactive music theory, piano, ear training, and harmony courses (216 lessons) for ages 13 and up, with the first two lessons in every course free without signing in.",
                "guide": "https://eletheory.com/courses",
                "label": "Explore 16 courses on eleMusic Academy",
            },
        ],
    },
    "mp3-to-sheet-music": {
        "slug": "mp3-to-sheet-music",
        "path": "/mp3-to-sheet-music",
        "nav_label": "WAV & MP3 to Sheet Music",
        "kicker": "Free Browser WAV Melody Importer · Plus 93-Instrument MP3 to Sheet Music in Create",
        "h1": "WAV Melody & MP3 to Sheet Music (PDF, MusicXML & MIDI)",
        "page_title": "WAV Melody & MP3 to Sheet Music (PDF & MIDI) | eleMusic",
        "page_description": (
            "Import a WAV melody, MIDI, MusicXML, or PDF free in your browser to export PDF, MusicXML, and MIDI, or arrange your own MP3 across 93 instruments in Create."
        ),
        "lead": (
            "For a single melody in a PCM WAV file, use the free importer below. You can edit the notes and export "
            "PDF, MusicXML or MIDI. For an MP3 recording of a song you wrote and own, use the separate eleMusic Create app. "
            "Preview the arrangement free and review the credit cost before unlocking downloads."
        ),
        "drop_title": "Drop a .WAV Melody, .MID, .MusicXML, or .PDF Score Free (Zero Login)",
        "drop_hint": "PDFs stay on this device. Studio receives other supported files and their names for conversion. For a full MP3 you wrote and own, see the separate Create guide below.",
        "accept": ".wav,audio/wav,.mid,.midi,.musicxml,.mxl,.pdf,.abc",
        "button_label": "Choose WAV Melody or Score",
        "launch_href": "/?launch=import-dialog&view=sheet",
        "launch_label": "Open Free Sheet Music Editor",
        "handoff_view": "sheet",
        "create_guide_url": "https://elemusiclabs.com/mp3-to-sheet-music/?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio&utm_content=workflow_mp3_to_sheet_music_guide",
        "create_guide_label": "Explore 93-Instrument MP3 to Sheet Music in eleMusic Create",
        "specs_heading": "Audio & Score to Sheet Music: Free MIDI Studio vs. eleMusic Create",
        "specs": [
            ("Free at elemusic.studio (Zero Login, Zero AI)", "PCM .wav melody import, on-device PDF & photo score OMR, MusicXML/MIDI Grand Staff editor, 61-key LED piano lessons, Practice my part, and free Vector PDF / MusicXML 4.0 / 480 PPQ .midi export"),
            ("MP3, M4A, WAV & FLAC in eleMusic Create", "Sheet Music -> Arrange a recording reads your own compositions locally on your device (covers excluded) and previews a scrollable score with piano guides for free"),
            ("93 Transposing & Concert Instruments (Create)", "Automatic written keys, clefs, and MusicXML transpose tags for B-flat trumpet, alto & tenor sax, clarinet, horn in F, viola (alto clef), cello, violin, flute, guitar, and grand-staff piano"),
            ("Four Arrangement Styles & Lyrics (Create)", "Single-line Melody, Lead sheet with estimated chord symbols, two-hand Piano accompaniment, or up to a 10-part Orchestra sketch, plus up to 4 verses of engraved lyrics"),
            ("Pricing & 30-Day Key Changes", "elemusic.studio is 100% free ($0); in eleMusic Create, preview and practice audio are free, and 2 credits unlock PDF, MusicXML, and MIDI for one arrangement with 30 days of key changes included"),
        ],
        "steps_heading": "How to Turn a Melody Recording or Score into Printable Sheet Music",
        "steps": [
            {
                "name": "Import a WAV Melody or Score Free in Your Browser",
                "text": "Drop a monophonic PCM .wav melody, PDF score, MusicXML file, or .mid file into the box above (or play notes live from your laptop keyboard or USB/Bluetooth Web MIDI controller).",
            },
            {
                "name": "Refine Pitch, Key, Meter & Bars on the Grand Staff",
                "text": "Use Split View (VexFlow 4.2.5 Grand Staff + Piano Roll) and Clean Score to align barlines, set key and time signatures, and audition playback across 19 instruments.",
            },
            {
                "name": "Export Free PDF, MusicXML & MIDI (or Arrange Full MP3s in Create)",
                "text": "Download Multi-Page Vector PDF, MusicXML 4.0 (.musicxml / .mxl), and Format-1 480 PPQ .midi free here. For full MP3, M4A, WAV, or FLAC recordings you wrote and own, use Arrange a recording in eleMusic Create for 93-instrument transposing parts and four-verse lyrics.",
            },
        ],
        "faqs": [
            {
                "q": "Can I convert a WAV melody or recorded idea to sheet music for free at elemusic.studio?",
                "a": "Yes. Free MIDI Studio imports monophonic PCM .wav melodies (alongside PDF scores, score photos, MusicXML, ABC, and MIDI) and lets you play or record directly from a Web MIDI keyboard or laptop keys, then export Multi-Page Vector PDF, MusicXML 4.0, and 480 PPQ .midi completely free with zero login.",
            },
            {
                "q": "How do I convert a full MP3, M4A, or FLAC song I wrote into transposing sheet music?",
                "a": "Full MP3, M4A, WAV, and FLAC song-to-sheet-music arrangement lives in eleMusic Create (see https://elemusiclabs.com/mp3-to-sheet-music/). In Sheet Music -> Arrange a recording, your raw audio stays locally on your device while you preview a scrollable score across 93 instruments and four arrangement styles (Melody, Lead sheet, Piano, Orchestra) for free, align up to four verses of lyrics, and unlock PDF, MusicXML, and MIDI for 2 credits with 30 days of key changes included.",
            },
            {
                "q": "Does either tool split or transcribe copyrighted cover MP3 recordings?",
                "a": "No. Free MIDI Studio does not separate mixed stereo MP3 songs into singers or instruments, and Arrange a recording in eleMusic Create is strictly for compositions you wrote and recordings you own (third-party covers are excluded). If you already have a PDF, MusicXML, or MIDI score and want free part isolation, open Practice my part at https://elemusic.studio/?practice=1.",
            },
            {
                "q": "Which notation apps and DAWs open the exported files?",
                "a": "Both elemusic.studio and eleMusic Create export standard PDF scores for printing or tablet music stands, MusicXML (.musicxml) for MuseScore, Dorico, Sibelius, and Finale, and standard MIDI (.mid / .midi) for Logic Pro, Ableton Live, FL Studio, Reaper, Cubase, and GarageBand.",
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
        SEO.PUBLISHER,
        {
            "@type": "WebPage",
            "@id": f"{full_url}#page",
            "url": full_url,
            "name": wf["page_title"],
            "description": wf["page_description"],
            "isPartOf": {"@id": f"{SEO.SITE_ORIGIN}/#website"},
            "about": {"@id": f"{full_url}#tool"},
            "publisher": {"@id": SEO.COMPANY_ID},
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
            "description": wf["page_description"],
            **({"alternateName": ["Practice my part", "Part Isolator"]} if wf.get("handoff_practice") else {}),
            "url": full_url,
            "applicationCategory": "MultimediaApplication",
            "operatingSystem": "Any (Web Browser: macOS, Windows, Linux, iOS, iPadOS, Android, ChromeOS)",
            "isAccessibleForFree": True,
            "license": "https://opensource.org/licenses/MIT",
            "codeRepository": SEO.GITHUB_REPO_URL,
            "publisher": {"@id": SEO.COMPANY_ID},
            "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD",
                "availability": "https://schema.org/InStock",
            },
            "image": (f"{SEO.SITE_ORIGIN}/static/brand/choir-practice.png" if wf.get("handoff_practice")
                      else f"{SEO.SITE_ORIGIN}/og-image.png"),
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
