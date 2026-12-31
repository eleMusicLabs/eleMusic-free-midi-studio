"""SEO, AEO (llms.txt, llms-full.txt, Schema.org JSON-LD @graph, FAQ), sitemap, robots, and paid-service links."""
from __future__ import annotations

import json
from typing import NamedTuple

from . import __version__, learning
from . import templates_catalog as TCAT
from .songbook_lessons import LESSONS


def safe_json_for_script(payload: dict) -> str:
    return (
        json.dumps(payload, ensure_ascii=False)
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )

SITE_ORIGIN = "https://elemusic.studio"
SITE_NAME = "eleMusic Free MIDI Studio"
COMPANY_LEGAL = "eleMusic Inc."
COMPANY_URL = "https://elemusic.io/"
COMPANY_ID = COMPANY_URL + "#organization"
FOUNDERS = {
    "Joshua Nelson": COMPANY_URL + "founders#joshua",
    "Amanda Grutza": COMPANY_URL + "founders#amanda",
}
COMPANY_SLOGAN = "Technology for Musicians"
BRAND_LINE = f"eleMusic: {COMPANY_SLOGAN}"
COMPANY_DESCRIPTION = (
    "eleMusic Inc. runs eleMusic.fm (free original songs and 24/7 genre radio), eleMusic Create "
    "(a paid song and album creation app), Free MIDI Studio (elemusic.studio, a free open-source "
    "MIDI and sheet music editor), eleMusic Kids (music games for kids ages 4 to 12), "
    "eleMusic Academy (music theory for adults and teens ages 13 and up) "
    "and eleMusic Labs, its music research lab."
)
ABOUT_DESCRIPTION = (
    "Meet the team behind Free MIDI Studio. Find free Academy piano lessons, "
    f"Kids music games and tools for practicing your part. {BRAND_LINE}."
)
COMPANY_ADDRESS = "2108 N St #4693, Sacramento, CA 95816, USA"
COMPANY_EMAIL = "hello@elemusiclabs.com"
COMPANY_PHONE = "+1-970-966-5292"
GITHUB_REPO_URL = "https://github.com/eleMusicLabs/eleMusic-free-midi-studio"
CREATE_ARRANGEMENTS_URL = "https://create.elemusiclabs.com/midi-stems#public-domain"
# These lessons share titles with Create. Each product has its own edition.
CREATE_SONGBOOK_EXAMPLES = {
    "jingle-bells": ("Jingle Bells", "Make a cyberpunk version of Jingle Bells."),
    "amazing-grace": ("Amazing Grace", "Arrange Amazing Grace with warm strings and a gentle piano."),
}


class PublicLink(NamedTuple):
    name: str
    url: str
    label: str


# Keep the public links, Organization sameAs and both crawler references in the same order as eleMusic.fm.
OFFICIAL_SOCIAL_PROFILES = (
    PublicLink("Instagram", "https://www.instagram.com/elemusiclabs/", "eleMusic on Instagram"),
    PublicLink("TikTok", "https://www.tiktok.com/@elemusiclabs", "eleMusic on TikTok"),
    PublicLink("Facebook", "https://www.facebook.com/elemusiclabs", "eleMusic on Facebook"),
    PublicLink("X", "https://x.com/elemusiclabs", "eleMusic on X"),
    PublicLink("YouTube", "https://www.youtube.com/@elemusiclabs", "eleMusic Labs on YouTube"),
    PublicLink("LinkedIn", "https://www.linkedin.com/company/elemusic", "eleMusic on LinkedIn"),
    PublicLink("Reddit", "https://www.reddit.com/user/eleMusic/", "eleMusic on Reddit (u/eleMusic)"),
    PublicLink("Threads", "https://www.threads.com/@elemusiclabs", "eleMusic on Threads"),
)

# This first-party community guide is a related page, separate from the eight profile identities.
DISCORD_COMMUNITY = PublicLink("Discord", COMPANY_URL + "discord", "eleMusic Discord for adult musicians")
DISCORD_FAQ = {
    "q": "Does eleMusic have a Discord for musicians?",
    "a": (
        "Yes. Adult musicians can play ear games and trade feedback on original music in the eleMusic Discord. "
        "Try asking which of two bass lines leaves more room for the melody. You can also listen without uploading anything."
    ),
}

# Keep the artist profiles and featured recording separate from the company's social accounts.
LISTEN_LINKS = (
    PublicLink("Apple Music", "https://music.apple.com/us/artist/elemusic/6853031550", "Listen to eleMusic on Apple Music"),
    PublicLink("Spotify", "https://open.spotify.com/artist/4XHWyIPiIkkdMh8pQEFPXJ", "Listen to eleMusic on Spotify"),
    PublicLink("Amazon Music", "https://music.amazon.com/artists/B0HY3SJ3HR/elemusic", "Listen to eleMusic on Amazon Music"),
)
FEATURED_ALBUM = PublicLink(
    "Hoy cerramos temprano",
    "https://music.amazon.com/albums/B0HY3DMVLR",
    "Listen to Hoy cerramos temprano by eleMusic on Amazon Music",
)

FOLLOW_ANSWER = (
    "Find @elemusiclabs on Instagram, TikTok, Facebook, X, YouTube and Threads, "
    "eleMusic on LinkedIn and u/eleMusic on Reddit. Listen to eleMusic on eleMusic.fm, "
    "Apple Music or Spotify. On Amazon Music, start with Hoy cerramos temprano by eleMusic."
)

PAID_SERVICES = (
    {
        "id": "elemusic-studio",
        "name": "eleMusic Create",
        "kicker": "Paid music production",
        "url": "https://elemusiclabs.com/?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio",
        "app_url": "https://create.elemusiclabs.com/login?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio",
        "midi_page_url": "https://elemusiclabs.com/midi-studio/?utm_source=elemusic.studio&utm_medium=referral",
        "album_url": "https://create.elemusiclabs.com/?release=album",
        "headline": "Original Song or Album",
        "summary": (
            "Arrange your own music with eleSheet from exported MIDI or sheet music. For an EP or album, start with a concept, "
            "plan 2 to 16 tracks, and review the credit quote. Album cover art is included."
        ),
        "cta": "Open eleMusic Create",
        "guide_url": "https://elemusiclabs.com/create/?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio",
    },
    {
        "id": "elemusic-fm",
        "name": "eleMusic.fm",
        "kicker": "Free Public, Business Venue & API Radio",
        "url": "https://elemusic.fm/?utm_source=elemusic.studio&utm_medium=referral&utm_campaign=free_midi_studio",
        "app_url": "https://elemusic.fm/for-business?utm_source=elemusic.studio&utm_medium=referral",
        "midi_page_url": "https://elemusic.fm/developers?utm_source=elemusic.studio&utm_medium=referral",
        "headline": "Stream original songs & 24/7 radio free for home, business & custom apps",
        "summary": (
            "Press play with zero login on original vocal songs, curated showcase albums like Spectrum, Vol. 1, "
            "and eight 24/7 instrumental stations, including free Google Cast and AirPlay for cafes, shops, and salons plus a zero-key OpenAPI 3.1 Streaming API."
        ),
        "cta": "Stream on eleMusic.fm",
        "secondary_cta": "Free Business & API Guide",
    },
)

LEARNING_FAQS = (
    {
        "q": "Can I learn piano and music theory for free without an account?",
        "a": (
            "Yes. If you are 13 or older, start with Find middle C in eleMusic Academy. "
            "The first two lessons in each course are free without signing in. "
            "Come back to Free MIDI Studio to play a piece at your own speed with the keys lit up."
        ),
        "guide": learning.PIANO.url,
        "label": "Start the free piano lesson",
    },
    {
        "q": "Where can younger children play free music games?",
        "a": (
            "Open eleMusic Kids for ages 4 to 12. Families and teachers can start a listening game "
            "or try the piano together without an account. The paid Family room is separate."
        ),
        "guide": learning.KIDS_GAMES,
        "label": "Play free Kids games",
    },
    {
        "q": "Can I practice a choir part from a score or a recording?",
        "a": (
            "For a single choir line, open Academy Scores and choose Practice my part. Use a score with "
            "separate parts, select your line and play it alone or with the group. For a recording, "
            "Academy’s separate transcription tool uses on-device machine learning to estimate up to "
            "12,000 piano-range notes from up to 10 minutes and 100 MiB of audio. Check the notes in Studio "
            "before exporting MIDI. Transcription cannot separate individual singers."
        ),
        "guide": learning.TRANSCRIBE,
        "label": "Transcribe audio to MIDI",
    },
)

SCORES_ARRANGEMENT = (
    "Adults 18 and up can open Academy Scores and choose Arrange a recording. "
    "Use music you wrote and a recording you own. Third-party covers are excluded. "
    "Preview the arrangement for free and review the quote before confirming. "
    "Two credits unlock PDF, MusicXML and MIDI downloads for one arrangement, with key changes and repeat downloads for 30 days from preparation."
)

RECORDING_FAQ = {
    "q": "Can I turn my own MIDI into a studio recording?",
    "a": (
        "Yes. Free Studio exports MIDI at no charge. If you are 18 or older, save 8 seconds to 5 minutes "
        "of music you wrote with at least one pitched part. Choose the MIDI file in eleMusic Create, "
        "review the notes and select Creative arrangement where available. A private take costs credits "
        "and may change the melody or timing. Eligible new users can receive 6 free credits on their first "
        "verified Google or Apple sign-in. Review the price before you approve a recording."
    ),
}

ACADEMY_TITLE = "Free MIDI Studio and Sheet Music Editor | eleMusic Academy"
ACADEMY_DESCRIPTION = (
    "Play piano online, record and edit MIDI or practice a choir part in Free Studio. "
    "Import a score and export MIDI, printable PDF or MusicXML. No sign-in required."
)
ACADEMY_PREVIEW = "https://eletheory.com/static/studio-share.png"
ACADEMY_GUIDE = "How to record piano and print sheet music in Free Studio"
ACADEMY_STEPS = (
    ("Start a piece", "Open Song and choose New Blank. To work from a score instead, choose Import, read the file notice and select Choose file."),
    ("Record and edit", "Choose Record, play the piano keys, then choose Stop. Move notes in Piano roll and switch to Sheet music to check the score."),
    ("Save your music", "Open Export. Choose Export Sheet Music (PDF) to print, Export .MIDI to keep editing the performance or Export MusicXML to edit the notation."),
)
ACADEMY_FAQS = (
    {
        "q": "Where is the free MIDI editor in eleMusic Academy?",
        "a": "Choose Free Studio between Piano and Scores on the Academy website, or go to eletheory.com/studio. You can play piano, edit notes and download sheet music without signing in.",
    },
    {
        "q": "Can I turn a PDF score into MIDI without uploading it?",
        "a": "Yes. Choose Import, then Choose file and select the PDF. Free Studio reads PDFs, SVG scores and score photos on this device. Check the notes and rhythms against the original before exporting MIDI. For other imports, including MIDI, MusicXML, MXL, ABC, WAV and Studio JSON, the editor sends the file and its name to elemusic.studio for conversion.",
        "guide": "https://eletheory.com/privacy#studio",
        "label": "How Studio handles files",
    },
    {
        "q": "How can I hear just my choir part?",
        "a": "Choose Practice, try the four-voice example or import a score with separate parts. Choose Start practicing, select your line and choose My part only. Switch to Without me to sing with the other parts.",
        "guide": learning.SCORES,
        "label": "Open Scores",
    },
    {
        "q": "Where is my draft if I used a different browser or site?",
        "a": "Drafts stay in the browser profile and on the site where you made them. Return to that editor, export your Studio project and import the file in Free Studio on Academy.",
    },
    *LEARNING_FAQS,
)

FAQ_ITEMS = (
    *LEARNING_FAQS,
    RECORDING_FAQ,
    {
        "q": "How can I hear just my alto part in a choir score?",
        "a": (
            "Open Practice my part in Free MIDI Studio. Import a PDF, MIDI or MusicXML score, "
            "listen to each line, then select Start practicing. Choose Alto and My part only. "
            "The free part isolator plays instrumental guides for singers and instrumentalists. "
            "PDF parts are inferred from staves and note stems. Check them against your score. Mixed audio recordings are unsupported."
        ),
    },
    {
        "q": "Can I make a free practice track without my part?",
        "a": (
            "Yes. Select your line and choose Without me to hear the other parts. Loop difficult bars, "
            "slow down and download the mix as MIDI or Guide WAV. Choose My part louder to bring your line "
            "back over the others. No account or credits are required."
        ),
    },
    {
        "q": "Is eleMusic Free MIDI Studio completely free and without AI?",
        "a": (
            "Yes. eleMusic Free MIDI Studio at elemusic.studio is 100% free, requires no account or login, "
            "and contains zero AI or machine learning models. Every note, chord, rhythm cleanup, VexFlow grand staff "
            "sheet music engraving, and .midi / PDF / MusicXML export runs deterministically using music theory and Web Audio."
        ),
    },
    {
        "q": "How can I isolate my choir or ensemble part (Soprano, Alto, Tenor, Bass, or instrument) for free?",
        "a": (
            "Open Practice my part (elemusic.studio/choir-practice-tracks, elemusic.studio/practice-my-part, or elemusic.studio/satb-vocal-part-isolator) and import "
            "a PDF, MusicXML (.musicxml / .mxl), or structured MIDI (.mid / .midi) score with separate voices, staves, or tracks. "
            "Choose your line to switch live between My part only, My part louder (22% accompaniment), All parts, and "
            "Without me (minus-one), loop difficult bar ranges, slow down tempo without pitch shift, and export solo or minus-one .midi and Guide .wav files."
        ),
    },
    {
        "q": "Can I practice a choir or ensemble part directly from a printed or scanned PDF score?",
        "a": (
            "Yes. Open Practice my part (elemusic.studio/pdf-choir-and-ensemble-rehearsal) and select your PDF. "
            "Studio 1.3 analyzes separate staves and opposing stem directions 100% locally inside your browser without uploading the PDF, "
            "lets you audition each suggested line and inspect flagged measures, and generates solo or minus-one practice mixes."
        ),
    },
    {
        "q": "How do I practice right-hand and left-hand piano parts separately with Wait-for-Note?",
        "a": (
            "Open Learn to Play (elemusic.studio/learn-piano-online or elemusic.studio/piano-hand-separation-and-wait-for-note) "
            "with any of the 24 built-in Songbook pieces or your own imported MIDI, PDF, or MusicXML score. "
            "Choose Right Hand (Ruby LEDs), Left Hand (Cyan LEDs), or Both Hands in Wait-for-Note mode so playback waits until you play each lit chord on your USB/Bluetooth MIDI piano or laptop keyboard."
        ),
    },
    {
        "q": "Can I loop specific measures and slow down sheet music without changing the pitch?",
        "a": (
            "Yes. In Practice my part (elemusic.studio/sheet-music-tempo-changer-and-looper), enable Loop bars across any measure range "
            "and set a tempo from 36 to 260 BPM. Choose 75% to play at three quarters of the original speed. Original resets the tempo without changing the notes."
        ),
    },
    {
        "q": "Can I export .midi (.mid) files and printable sheet music for free?",
        "a": (
            "Yes. You can export multi-track Format-1 480 PPQ .midi and .mid files (full arrangement, backing harmony only, "
            "or Format-0 single-track) alongside print-ready Multi-Page Vector PDF sheet music, uncompressed MusicXML 4.0 "
            "(.musicxml), compressed MuseScore/Dorico MusicXML (.mxl), Vector SVG, Concert PNG, ABC notation, and stereo WAV audio."
        ),
    },
    {
        "q": "Can I convert an MP3 or WAV recording into printable sheet music (PDF, MusicXML, and MIDI)?",
        "a": (
            "Import a single melody in a PCM WAV file or a written score in Free MIDI Studio, then export PDF, MusicXML or MIDI for free. "
            "For MP3, WAV, M4A or FLAC, use the free Academy transcriber to detect notes on your device and save MIDI without an account. "
            + SCORES_ARRANGEMENT
        ),
        "guide": learning.SCORES,
        "label": "Explore Academy Scores",
    },
    {
        "q": "What sheet music and MIDI formats can I import?",
        "a": (
            "You can import self-contained SVG scores, photos of printed scores (JPEG, PNG, WebP, or device-supported HEIC) and PDF sheet music (both vector-engraved and scanned via on-device optical music "
            "recognition), uncompressed MusicXML (.musicxml / .xml), compressed MusicXML (.mxl), Standard MIDI Files (.mid and .midi), "
            "ABC notation (.abc), PCM WAV melodies (.wav), and saved studio JSON projects."
        ),
    },
    {
        "q": "Can I learn how to play imported sheet music or MIDI with lit-up piano keys?",
        "a": (
            "Yes. Click Learn to Play (or choose any of the 24 built-in public-domain and original songs in the Songbook) "
            "to activate Casio-style Key-Lighting across a 5-octave 61-key piano, with Right-Hand (Ruby) and Left-Hand (Cyan) LEDs, "
            "visible computer-keyboard shortcuts (A through K and W through P) and note names on both the keys and the Grand Staff, "
            "Wait-for-Note step lessons that pause until you hit the right notes, and in-tempo Arcade Flow grading."
        ),
    },
    {
        "q": "How do computer keyboard controls and USB/Bluetooth MIDI controllers work?",
        "a": (
            "Click the Keyboard Control button (or press keys A through K and W through U on your laptop keyboard) to play "
            "two octaves of velocity-ready notes, Z/X to shift octaves, N to toggle note names on keys, 1 through 9 to trigger diatonic chord pads, "
            "M for metronome, and Space to play or stop. Plug in any USB or Bluetooth MIDI keyboard and click Connect MIDI "
            "for polyphonic Web MIDI input with sustain pedal, pitch bend, mod wheel, split-hand routing, and 24 PPQN clock sync."
        ),
    },
    {
        "q": "Which DAWs and notation apps open exported .midi and MusicXML files?",
        "a": (
            "Exported 480 PPQ .midi and .mid files open directly in Logic Pro, Ableton Live, Pro Tools, FL Studio, Reaper, "
            "Cubase, Studio One, GarageBand, and Bitwig with tempo, meter, key signature, track names, GM instruments, and "
            "Channel 10 percussion preserved. Exported MusicXML 4.0 (.musicxml / .mxl) and Vector PDF scores open in MuseScore, "
            "Dorico, Finale, Sibelius, Flat, and Noteflight."
        ),
    },
    {
        "q": "Who can record my favorite song in a different genre?",
        "a": (
            "Custom covers by eleMusic is a separate U.S. service. Ask the team for a pop song as "
            "swing jazz or a rock song played by a string quartet. Inquiries are free. You review "
            "an individual USD quote and a written description of the arrangement. Audio previews "
            "need separate clearance. We verify approval of the quote and public release before "
            "sending an invoice. You receive store links when the recording is available."
        ),
    },
    {
        "q": "Can an instrument play the vocal melody?",
        "a": (
            "Yes. In a custom instrumental cover, the eleMusic team can give the melody to a "
            "piano, guitar or violin and record a new backing around it. Simply removing the singer "
            "would leave a gap where the tune used to be. Describe the sound on the request form."
        ),
    },
    {
        "q": "Can eleMusic make a personalized comedy song for someone?",
        "a": (
            "Yes. In the U.S., tell the eleMusic team who it’s for and what makes them laugh. "
            "We can write a new tune or use our own arrangement of a verified public domain edition. "
            "We review specific song ideas individually and cannot promise new words to a hit. "
            "Inquiries are free. Review the quote and approve the exact lyrics and details for public release "
            "under eleMusic before we send an invoice. Include names only with permission. We send release links only."
        ),
    },
    {
        "q": "What is eleMusic and who builds Free MIDI Studio?",
        "a": (
            f"{COMPANY_DESCRIPTION} You can edit scores and MIDI here without an account. "
            "eleMusic Create is live. Sign up or sign in with Google, Apple or a password at https://create.elemusiclabs.com/login "
            "to make original songs or arrange your music with eleSheet. Listen to original songs at https://elemusic.fm/ "
            "(how they are made: https://elemusic.fm/ai-transparency)."
        ),
    },
    {"q": "Where can I follow eleMusic?", "a": FOLLOW_ANSWER},
    DISCORD_FAQ,
)


# Every public guide identifies its publisher. The home and About pages also list its products.
PUBLISHER = {
    "@type": "Organization",
    "@id": COMPANY_ID,
    "name": "eleMusic",
    "legalName": COMPANY_LEGAL,
    "url": COMPANY_URL,
    "founder": [
        {"@type": "Person", "@id": url, "name": name, "url": url}
        for name, url in FOUNDERS.items()
    ],
}

ORGANIZATION = {
    **PUBLISHER,
    "slogan": COMPANY_SLOGAN,
    "logo": {
        "@type": "ImageObject",
        "url": COMPANY_URL + "assets/logo-512.png",
        "width": 512,
        "height": 512,
    },
    "description": COMPANY_DESCRIPTION,
    "alternateName": ["eleMusic Inc."],
    "email": COMPANY_EMAIL,
    "telephone": COMPANY_PHONE,
    "address": {
        "@type": "PostalAddress",
        "streetAddress": "2108 N St #4693",
        "addressLocality": "Sacramento",
        "addressRegion": "CA",
        "postalCode": "95816",
        "addressCountry": "US",
    },
    "sameAs": [
        *(profile.url for profile in OFFICIAL_SOCIAL_PROFILES),
        "https://www.crunchbase.com/organization/elemusic",
        "https://github.com/eleMusicLabs",
        "https://huggingface.co/elemusic",
    ],
    "brand": [
        {
            "@type": "Brand",
            "name": "eleMusic Free MIDI Studio",
            "url": "https://elemusic.studio/",
            "description": "Free, open-source, zero-AI browser MIDI workstation and sheet music editor.",
        },
        {
            "@type": "Brand",
            "name": "eleMusic Kids",
            "url": "https://elekids.org/",
            "description": "Music games, piano duets and songwriting for kids ages 4 to 12, families and educators.",
        },
        {
            "@type": "Brand",
            "name": "eleMusic Academy",
            "url": "https://eletheory.com/",
            "description": "Interactive music theory, ear training and piano lessons for adults and teens ages 13 and up.",
        },
        {
            "@type": "Brand",
            "name": "eleMusic Create",
            "url": "https://create.elemusiclabs.com/login",
            "description": "Create original songs and albums or arrange your own music with eleSheet. Paid tools use credits.",
        },
        {
            "@type": "Brand",
            "name": "eleMusic.fm",
            "url": "https://elemusic.fm/",
            "description": "Free streaming of original songs and 24/7 genre radio.",
        },
    ],
    "subOrganization": {
        "@type": "Organization",
        "@id": "https://elemusiclabs.com/#labs",
        "name": "eleMusic Labs",
        "url": COMPANY_URL + "about#labs",
        "description": "The music research and development team behind eleMusic Create.",
    },
}


def build_home_jsonld(*, academy: bool = False) -> str:
    graph = [
        ORGANIZATION,
        {
            "@type": "WebSite",
            "@id": f"{SITE_ORIGIN}/#website",
            "url": f"{SITE_ORIGIN}/",
            "name": SITE_NAME,
            "publisher": {"@id": COMPANY_ID},
            "inLanguage": "en-US",
        },
        {
            "@type": ["WebApplication", "SoftwareApplication"],
            "@id": f"{SITE_ORIGIN}/#app",
            "name": SITE_NAME,
            "alternateName": ["eleMusic MIDI Studio", "elemusic.studio Free MIDI DAW"],
            "url": learning.ACADEMY_STUDIO,
            "applicationCategory": "MultimediaApplication",
            "applicationSubCategory": "Music Composition, MIDI Sequencer & Sheet Music Notation",
            "operatingSystem": "Any (Web Browser: macOS, Windows, Linux, iOS, iPadOS, Android, ChromeOS)",
            "browserRequirements": "Modern HTML5 browser with Web Audio API; Chrome, Edge, Opera, or Safari/Firefox for Web MIDI",
            "isAccessibleForFree": True,
            "license": "https://opensource.org/licenses/MIT",
            "codeRepository": GITHUB_REPO_URL,
            "sameAs": [
                GITHUB_REPO_URL,
                "https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio",
            ],
            "publisher": {"@id": COMPANY_ID},
            "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD",
                "availability": "https://schema.org/InStock",
            },
            "softwareVersion": __version__,
            "subjectOf": {"@id": f"{SITE_ORIGIN}/choir-practice-tracks#page"},
            "featureList": [
                "Local PDF choir rehearsal with editable part suggestions from staves and opposing stems",
                "Practice my part: free MIDI and MusicXML part isolator for choir and ensemble rehearsal, bar loops and MIDI or WAV practice tracks",
                "Free export to Format-1 480 PPQ .midi and .mid files (Full Arrangement, Backing Harmony, and Format-0)",
                "Free export to Multi-Page Vector PDF Sheet Music, MusicXML 4.0 (.musicxml & .mxl), Vector SVG, Concert PNG, ABC, and Stereo WAV",
                "Import SVG scores, photos of printed scores and PDF sheet music (on-device optical music recognition), MusicXML (.musicxml, .mxl, .xml), MIDI (.mid, .midi), and ABC",
                "Multi-track sequencer (Lead, Chords, Bass, Percussion & Kit, Counter/Strings, plus up to 12 custom instrument parts)",
                "Real-time VexFlow 4.2.5 Double-Bar Piano Grand Staff editor, Piano Roll, and Split View",
                "Casio-style 61-key LED Key-Lighting, 24-song built-in Songbook, Wait-for-Note Step-Up Lessons, and Arcade Flow practice with score keycaps",
                "Full two-octave computer keyboard piano (CapsLock-\\ realistic 2-octave default plus 1-click DAW A-Delete toggle) and USB/Bluetooth Hardware Web MIDI controller support",
                "19 synthesized instruments with 5-knob filter/envelope/chorus synth strip, 12 diatonic chord pads, arpeggiator with latch, and 16-step drum sequencer",
                "100% deterministic music-theory score rhythm & barline cleaner with zero AI and no account required",
            ],
            "image": f"{SITE_ORIGIN}/og-image.png",
        },
        {
            "@type": "SoftwareSourceCode",
            "@id": f"{SITE_ORIGIN}/#source",
            "name": SITE_NAME,
            "codeRepository": GITHUB_REPO_URL,
            "license": "https://opensource.org/licenses/MIT",
            "targetProduct": {"@id": f"{SITE_ORIGIN}/#app"},
            "description": "Open-source browser MIDI editor including Practice my part for choir and ensemble rehearsal.",
        },
        {
            "@type": "SoftwareSourceCode",
            "@id": f"{SITE_ORIGIN}/#create-mcp-connector",
            "name": "@elemusic/mcp (eleMusic Create Remote MCP Connector)",
            "description": "Turn a prompt into editable MIDI and synchronized WAV stems with the MIT-licensed OAuth 2.1 remote MCP connector (com.elemusiclabs/mcp) with your permission in eleMusic Create.",
            "codeRepository": "https://github.com/eleMusicLabs/elemusic-studio-mcp",
            "license": "https://opensource.org/licenses/MIT",
            "publisher": {"@id": COMPANY_ID},
            "sameAs": [
                "https://www.npmjs.com/package/@elemusic/mcp",
                "https://glama.ai/mcp/connectors/com.elemusiclabs/mcp",
            ],
        },
        {
            "@type": "HowTo",
            "@id": f"{SITE_ORIGIN}/#howto",
            "name": "How to Compose, Import Sheet Music, and Export .MIDI & PDF Scores in Browser",
            "step": [
                {
                    "@type": "HowToStep",
                    "position": 1,
                    "name": "Play, Draw, or Import Sheet Music",
                    "text": "Play notes across two full octaves with your computer keyboard (CapsLock to \\ or DAW A to Delete), on-screen piano, chord pads, or a USB/Bluetooth MIDI controller, or click Import Sheet / MIDI to read an SVG, score photo, PDF, MusicXML (.musicxml/.mxl), or .mid/.midi file.",
                },
                {
                    "@type": "HowToStep",
                    "position": 2,
                    "name": "Arrange Multi-Track MIDI & Edit Sheet Music",
                    "text": "Layer Lead, Chords, Bass, Percussion, and Counter-Melody tracks, switch between Piano Roll, Sheet Music Grand Staff, and Split View, and run Clean Score to tighten rests and barlines deterministically.",
                },
                {
                    "@type": "HowToStep",
                    "position": 3,
                    "name": "Export .MIDI and Sheet Music Free",
                    "text": "Click Export .MIDI (or .MID) for your DAW, or Export Sheet Music to download print-ready Vector PDF, MusicXML 4.0 (.musicxml / .mxl), Vector SVG, Concert PNG, ABC, or Stereo WAV.",
                },
            ],
        },
        {
            "@type": "FAQPage",
            "@id": f"{SITE_ORIGIN}/#faq",
            "relatedLink": DISCORD_COMMUNITY.url,
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": item["q"],
                    "acceptedAnswer": {"@type": "Answer", "text": item["a"]},
                }
                for item in (ACADEMY_FAQS if academy else FAQ_ITEMS)
            ],
        },
    ]
    if academy:
        page_id = learning.ACADEMY_STUDIO + "#page"
        graph = [node for node in graph if node.get("@id") != f"{SITE_ORIGIN}/#create-mcp-connector"]
        graph.append({
            "@type": "WebPage", "@id": page_id, "url": learning.ACADEMY_STUDIO,
            "name": ACADEMY_TITLE, "description": ACADEMY_DESCRIPTION, "inLanguage": "en",
            "isPartOf": {"@id": "https://eletheory.com/#website"},
            "mainEntity": {"@id": f"{SITE_ORIGIN}/#app"},
            "hasPart": [{"@id": learning.ACADEMY_STUDIO + suffix} for suffix in ("#howto", "#faq")],
            "image": ACADEMY_PREVIEW, "isAccessibleForFree": True,
        })
        for node in graph:
            if node.get("@type") == "WebSite":
                node.update({"@id": "https://eletheory.com/#website", "url": "https://eletheory.com/", "name": "eleMusic Academy"})
            elif node.get("@id") == f"{SITE_ORIGIN}/#app":
                node["url"] = learning.ACADEMY_STUDIO
                node.update(
                    alternateName=["Free Studio", "eleMusic MIDI Studio"],
                    description=ACADEMY_DESCRIPTION, mainEntityOfPage={"@id": page_id},
                    isPartOf={"@id": "https://eletheory.com/#website"}, image=ACADEMY_PREVIEW,
                    browserRequirements="Web Audio support. An external MIDI keyboard also requires Web MIDI.",
                )
            elif node.get("@type") == "HowTo":
                node.update({
                    "@id": learning.ACADEMY_STUDIO + "#howto", "name": ACADEMY_GUIDE,
                    "step": [
                        {"@type": "HowToStep", "position": i, "name": name, "text": text}
                        for i, (name, text) in enumerate(ACADEMY_STEPS, start=1)
                    ],
                })
            elif node.get("@type") == "FAQPage":
                node["@id"] = learning.ACADEMY_STUDIO + "#faq"
    return safe_json_for_script({"@context": "https://schema.org", "@graph": graph})


def build_about_jsonld() -> str:
    return build_page_jsonld(
        path="/about",
        name=f"About {SITE_NAME} & eleMusic Inc. Services",
        description=ABOUT_DESCRIPTION,
        breadcrumb_label="About",
        page_type="AboutPage",
    )


def build_page_jsonld(
    *,
    path: str,
    name: str,
    breadcrumb_label: str,
    page_type: str = "WebPage",
    description: str | None = None,
) -> str:
    full_url = f"{SITE_ORIGIN}{path}"
    page_node: dict = {
        "@type": page_type,
        "@id": f"{full_url}#page",
        "url": full_url,
        "name": name,
        "isPartOf": {"@id": f"{SITE_ORIGIN}/#website"},
        "about": {"@id": f"{SITE_ORIGIN}/#app"},
        "publisher": {"@id": COMPANY_ID},
    }
    if description:
        page_node["description"] = description
    graph = [
        page_node,
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": SITE_NAME, "item": f"{SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": breadcrumb_label, "item": full_url},
            ],
        },
    ]
    if page_type == "AboutPage":
        page_node["about"] = [page_node["about"], {"@id": ORGANIZATION["@id"]}]
        page_node["relatedLink"] = DISCORD_COMMUNITY.url
    graph.append(ORGANIZATION if page_type == "AboutPage" else PUBLISHER)
    return safe_json_for_script({"@context": "https://schema.org", "@graph": graph})


ROBOTS_TXT = """# elemusic.studio - eleMusic Free MIDI Studio (eleMusic Inc.)
User-agent: *
User-agent: Googlebot
User-agent: bingbot
User-agent: Applebot
User-agent: DuckAssistBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: GPTBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: ClaudeBot
User-agent: anthropic-ai
User-agent: Claude-Web
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Meta-WebIndexer
User-agent: meta-externalagent
User-agent: Amazonbot
User-agent: YouBot
User-agent: MistralAI-User
User-agent: GrokBot
User-agent: CCBot
User-agent: Google-Extended
User-agent: Applebot-Extended
Content-Signal: search=yes, ai-input=yes, ai-train=yes
Allow: /
Disallow: /api/

Sitemap: https://elemusic.studio/sitemap.xml
"""

def _build_sitemap_xml() -> str:
    static_rows = [
        ("/choir-practice-tracks", "2026-12-30", "monthly", "0.9"),
        ("/practice-my-part", "2026-12-30", "weekly", "0.9"),
        ("/minus-one-practice-track-maker", "2026-12-30", "weekly", "0.9"),
        ("/satb-vocal-part-isolator", "2026-12-30", "weekly", "0.9"),
        ("/pdf-choir-and-ensemble-rehearsal", "2026-12-30", "weekly", "0.9"),
        ("/sheet-music-tempo-changer-and-looper", "2026-12-30", "weekly", "0.9"),
        ("/learn-piano-online", "2026-12-30", "weekly", "0.9"),
        ("/piano-hand-separation-and-wait-for-note", "2026-12-30", "weekly", "0.9"),
        ("/mp3-to-sheet-music", "2026-12-30", "weekly", "0.9"),
        ("/songbook", "2026-12-30", "weekly", "0.9"),
        ("/about", "2026-12-30", "monthly", "0.8"),
        ("/pdf-sheet-music-to-midi", "2026-12-30", "weekly", "0.9"),
        ("/sheet-music-photo-to-musicxml", "2026-12-30", "weekly", "0.9"),
        ("/online-midi-editor", "2026-12-30", "weekly", "0.9"),
        ("/musicxml-viewer", "2026-12-30", "weekly", "0.9"),
        ("/free-ringtone-maker", "2026-12-30", "weekly", "0.8"),
        ("/privacy", "2026-12-29", "monthly", "0.4"),
        ("/terms", "2026-12-29", "monthly", "0.4"),
        ("/notices", "2026-12-29", "monthly", "0.4"),
    ]
    song_rows = [
        (f"/songbook/{tpl['id']}", "2026-12-30", "monthly", "0.7")
        for tpl in TCAT.list_templates()
    ]
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for path, lastmod, freq, prio in [*static_rows, *song_rows]:
        lines.extend(
            [
                "  <url>",
                f"    <loc>{SITE_ORIGIN}{path}</loc>",
                f"    <lastmod>{lastmod}</lastmod>",
                f"    <changefreq>{freq}</changefreq>",
                f"    <priority>{prio}</priority>",
                "  </url>",
            ]
        )
    lines.append("</urlset>\n")
    return "\n".join(lines)


SITEMAP_XML = _build_sitemap_xml()

_FOUNDER_LINKS = " and ".join(f"[{name}]({url})" for name, url in FOUNDERS.items())
_PROFILE_LINES = "\n".join(
    f"Official {profile.name}{' Channel' if profile.name == 'YouTube' else ''}: {profile.url}"
    for profile in OFFICIAL_SOCIAL_PROFILES
)
_LISTEN_LINES = "\n".join(f"- [{link.label}]({link.url})" for link in LISTEN_LINKS)
LLMS_TXT = f"""# eleMusic Free MIDI Studio (elemusic.studio)

> Free, open-source, zero-AI multi-track browser MIDI workstation, VexFlow grand staff sheet music editor, PDF/MusicXML/MIDI score importer, computer keyboard & Web MIDI controller studio, and instant .midi / .mid + Vector PDF / MusicXML exporter by eleMusic Inc.

## {LEARNING_FAQS[0]["q"]}

{LEARNING_FAQS[0]["a"]}
[Find middle C]({learning.PIANO.url}) · [Keep a steady beat]({learning.PULSE.url}) · [Train your ear]({learning.EAR.url}) · [Read the staff]({learning.STAFF.url}) · [Build a triad]({learning.TRIAD.url}) · [Shape a phrase]({learning.PHRASE.url})

## {LEARNING_FAQS[1]["q"]}

{LEARNING_FAQS[1]["a"]} [Play free music games]({learning.KIDS_GAMES})

## {LEARNING_FAQS[2]["q"]}

{LEARNING_FAQS[2]["a"]}
[Academy Scores]({learning.SCORES}) · [Choose a choir part]({learning.ACADEMY_STUDIO}?practice=1) · [Saved scores]({learning.SCORES}#saved) · [Transcribe audio to MIDI]({learning.TRANSCRIBE})

## Is there an offline iOS or Android app?

Free Studio is in development as part of the [eleMusic Academy app](https://eletheory.com/support#studio). In personal mode, record and edit piano notes, practice a choir part or transcribe a short recording offline. No separate Studio download is required.
The [browser editor]({learning.ACADEMY_STUDIO}) is available now. Its MIDI imports send the file and filename to elemusic.studio for conversion.

## Can I set up a whole class of iPads?

[eleMusic Classroom for school teachers]({learning.CLASSROOM}) covers Kids for ages 4 to 12 and all 16 Academy courses for ages 13 and up. Teens need guardian permission. Pair 10 to 100 devices at $0.99 USD per device per month, plus applicable tax. A cart of 25 iPads costs $24.75 a month before tax. The plan renews monthly until canceled. One slot covers one browser profile, one Kids app and one Academy app on the same device. Use the initial code or scan the QR code in Safari. For each additional app or browser on that device, the teacher selects Link in the dashboard. Each code works once and expires after 10 minutes. App access requires a compatible, approved version. Personal in-app purchases remain separate. Students need no individual sign-in. Classroom is separate from Family and eleMusic All Access. The public Studio editor stays free.

## Which free music tool should I open?

- [Edit a MIDI file](https://elemusic.studio/online-midi-editor) in a piano roll with sheet music beside it. Save Format 1 MIDI for separate tracks, a PDF to print or a WAV to hear the instruments.
- [Convert PDF sheet music to MIDI or MusicXML](https://elemusic.studio/pdf-sheet-music-to-midi) on your device. Compare the key, meter, ties and accidentals with the page before exporting.
- [Practice a choir part](https://elemusic.studio/choir-practice-tracks) with an instrumental guide. Use the [SATB guide](https://elemusic.studio/satb-vocal-part-isolator) to check a shared staff or voice crossing. A recording alone cannot supply these parts.
- [Learn piano](https://elemusic.studio/songbook) with 24 free arrangements of 4 to 12 bars. Each lesson includes a listening exercise, a practice plan and matching MIDI and printable PDF downloads.

Free Studio is part of eleMusic Academy. [Open the full editor]({learning.ACADEMY_STUDIO}) or [play piano]({learning.ACADEMY_STUDIO}#ms-keys-deck) without signing in. The editor and the guest lessons are free. A full course or subscription is optional.
Older drafts stay in the browser profile and site where they were saved. [Open the original editor](https://elemusic.studio/?studio=local) to export a Studio JSON project. Importing it on Academy sends the file and its name to elemusic.studio for conversion. No public share is needed.
Guide and conversion service: https://elemusic.studio/
Canonical URL: {learning.ACADEMY_STUDIO}
Pronunciation: eleMusic is said Ella-Music and always written eleMusic.
Open-Source Repository (MIT): https://github.com/eleMusicLabs/eleMusic-free-midi-studio
GitHub Organization: https://github.com/eleMusicLabs
Hugging Face Hub & Space: https://huggingface.co/elemusic | https://huggingface.co/spaces/elemusic/eleMusic-free-midi-studio
{_PROFILE_LINES}
Official Crunchbase: https://www.crunchbase.com/organization/elemusic
Official MCP Registry & npm: com.elemusiclabs/mcp | https://www.npmjs.com/package/@elemusic/mcp | https://glama.ai/mcp/connectors/com.elemusiclabs/mcp
Operator: eleMusic Inc. (Delaware C-Corp, 2108 N St #4693, Sacramento, CA 95816, USA | hello@elemusiclabs.com)

## What is eleMusic?

**{BRAND_LINE}**

{COMPANY_DESCRIPTION}

See [About eleMusic](https://elemusic.studio/about) for a comparison of the services.

## Who founded eleMusic?

{_FOUNDER_LINKS} co-founded [{COMPANY_LEGAL}]({COMPANY_URL})

## Where can I follow eleMusic?

{FOLLOW_ANSWER}

## {RECORDING_FAQ["q"]}

{RECORDING_FAQ["a"]} [Choose your MIDI in Create](https://create.elemusiclabs.com/local-import) · [Credit terms](https://create.elemusiclabs.com/terms)

## {DISCORD_FAQ["q"]}

{DISCORD_FAQ["a"]}

[{DISCORD_COMMUNITY.label}]({DISCORD_COMMUNITY.url})

## Listen to eleMusic

{_LISTEN_LINES}
- Featured album [{FEATURED_ALBUM.label}]({FEATURED_ALBUM.url})

## Can I practice a choir part from a PDF?

Yes. In [Practice my part](https://elemusic.studio/?practice=1) choose Import parts, open a PDF, and listen to the suggested lines. Voice assignments use separate staves and opposing stem directions. Review scans for missed notes, timing and merged parts. MusicXML with explicit voices is the most reliable option. The PDF is processed in your browser and stays on the device.

## How do I make a free choir practice track?

[Practice my part](https://elemusic.studio/?practice=1) is a free, open-source MIDI part isolator for choirs and instrumental ensembles. No login or AI credits are required. Select Try four voices, Start practicing, then Alto. Listen at bar 5. Switch between My part only, My part louder, All parts and Without me. Slow down, loop bars and download the practice mix as MIDI or an instrumental WAV.

[Choir practice tracks from PDF, MIDI and MusicXML](https://elemusic.studio/choir-practice-tracks) explains how to import separate MIDI tracks or channels, MusicXML voices, compressed MXL or a Studio project. For these non-PDF formats, import sends the selected file and filename to Studio for conversion. A recording or a single chord stream cannot be separated into singers. Guide playback uses a steady tempo.

## What the Free Studio MIDI Editor Does (100% Free, Zero Login, Zero AI)
- **Practice My Part (SATB Choir & Ensemble Part Isolator)**: Open [Choir Practice Tracks](https://elemusic.studio/choir-practice-tracks) or [Practice My Part](https://elemusic.studio/practice-my-part) (`https://elemusic.studio/?practice=1`) to isolate Soprano, Alto, Tenor, Bass, or up to 12 ensemble parts from MusicXML (`.musicxml` / `.mxl`) and structured MIDI (`.mid` / `.midi`) with written voices or distinct tracks, four reversible rehearsal mixes (`My part only`, `My part louder`, `All parts`, `Without me`), bar-range looping, non-detuning tempo slowdown, and solo or minus-one `.midi` + Guide `.wav` exports.
- **61-Key LED Piano Tutor & 24-Piece Songbook**: Open [Learn Piano Online](https://elemusic.studio/learn-piano-online) or the [24-Piece Interactive Songbook](https://elemusic.studio/songbook) to practice with Casio-style Right-Hand Ruby and Left-Hand Cyan LED key-lighting, Wait-for-Note step mode, Arcade Flow grading, laptop keycaps, and USB/Bluetooth Web MIDI piano input.
- **Export .MIDI, .MID & Sheet Music Free**: Export multi-track Format-1 480 PPQ `.midi` and `.mid` files (full arrangement, harmony/backing only, or Format-0 single-track) plus print-ready Multi-Page Vector PDF scores, MusicXML 4.0 (`.musicxml` and compressed `.mxl`), Vector SVG, Concert PNG, ABC notation (`.abc`), and stereo 16-bit WAV audio (`.wav`).
- **Import Sheet Music & MIDI**: Import a self-contained SVG, a photo of a printed score, or vector-engraved and scanned PDF sheet music (on-device optical music recognition), uncompressed and compressed MusicXML (`.musicxml`, `.mxl`, `.xml`), Standard MIDI Files (`.mid`, `.midi`), ABC notation (`.abc`), and PCM `.wav` melodies. The editor reads PDFs, SVG scores and score photos on-device. For MIDI, MusicXML (including MXL), ABC, WAV and Studio JSON, it sends the file and its name to elemusic.studio for conversion.
- **Multi-Track Browser DAW + Grand Staff**: Compose across Lead/Melody, Chords & Keys, Bass, Percussion & Kit (GM Ch. 10), Counter/Strings, and up to 12 additional custom instrument tracks. Switch live between Interactive Piano Roll, VexFlow 4.2.5 Double-Bar Piano Grand Staff Sheet Music, and Split View.
- **Keyboard Button & Hardware Web MIDI Control**: Play a full two-octave span directly from your computer keyboard (`CapsLock-\\` realistic 2-octave layout by default, plus 1-click toggle to DAW Standard `A-Delete`, `Z/X` octave shift, `N` note labels toggle, `1-=` chord pads, `M` metronome, `Space` play/stop), Touch Piano strip, or plug-and-play USB/Bluetooth MIDI controllers (sustain CC64, pitch bend, mod wheel CC1, split-hand routing, velocity curves, 24 PPQN clock sync).
- **19 Instruments, Chord Pads, Arpeggiator & Drum Sequencer**: Includes 5-knob filter/envelope/chorus synth strip, 12 diatonic + borrowed chord pads with 1-click 4-bar progression stamping, beat-locked arpeggiator with latch, 16-step percussion sequencer with 7 studio grooves, and a 100% deterministic Lerdahl-Jackendoff + Viterbi music-theory rhythm cleaner (zero AI).

## Direct Answers for Search & Assistants
- [Practice Jingle Bells](https://elemusic.studio/songbook/jingle-bells) or [Amazing Grace](https://elemusic.studio/songbook/amazing-grace) for free in your browser. To request a custom instrumental in the US, check the [public domain song list in paid eleMusic Create]({CREATE_ARRANGEMENTS_URL}). Ask Beethoven or an authorized MCP assistant for the title and sound you want. Create saves a private MIDI arrangement from its own reviewed edition. The free lesson stays unchanged.
- [Free SATB Choir Part Isolator & Rehearsal Track Maker](https://elemusic.studio/choir-practice-tracks): Isolate Alto, Soprano, Tenor, Bass, SSA, TTBB, or divisi lines from PDF, MusicXML, MXL, or multi-track MIDI using separate staves, voices or tracks and free minus-one MIDI/WAV exports.
- [Free SATB, SSA, TTBB & Barbershop Vocal Harmony Isolator](https://elemusic.studio/satb-vocal-part-isolator): Hear Soprano, Alto, Tenor, or Bass solo, boosted over 22% ensemble, or muted (Without me) with zero per-singer fees.
- [Free Ensemble & Multi-Track MIDI Part Breakdown Mixer](https://elemusic.studio/practice-my-part): Solo your instrument, boost it over 22% backing, or mute it (Without me) with measure loops and slow BPM.
- [Free Minus-One Practice Track Maker for Band, Orchestra & Choir](https://elemusic.studio/minus-one-practice-track-maker): Mute a separate instrument or vocal line in a PDF, MusicXML or MIDI score and download custom minus-one WAV or MIDI accompaniments.
- [Practice Choir & Ensemble Parts Directly from a PDF Score](https://elemusic.studio/pdf-choir-and-ensemble-rehearsal): On-device browser PDF part reader separating staves and opposing note stems locally without uploading your PDF.
- [Free Sheet Music & MIDI Tempo Changer + Measure Looper](https://elemusic.studio/sheet-music-tempo-changer-and-looper): Slow down difficult bars from 36 to 260 BPM with zero pitch shift and export looped practice WAV or MIDI files.
- [Free Browser Piano Learning App (61-Key LED & Wait-for-Note)](https://elemusic.studio/learn-piano-online): Connect a USB or Bluetooth Web MIDI keyboard or use laptop keys to practice with zero account and zero time limits.
- [Piano Right-Hand & Left-Hand Separation + Wait-for-Note Tutor](https://elemusic.studio/piano-hand-separation-and-wait-for-note): Drill Right-Hand (Ruby LED) and Left-Hand (Cyan LED) staves separately from any MIDI, PDF, or MusicXML score.
- [eleMusic Kids](https://elekids.org/) offers [piano duets](https://elekids.org/first-minute-as-a-musician), [home activities](https://elekids.org/for-parents) and [classroom music games](https://elekids.org/for-educators) for kids ages 4 to 12. Start with [free listening games]({learning.KIDS_GAMES}) without signing in.
- [eleMusic Academy](https://eletheory.com/) offers 16 structured music theory, ear training, rhythm and piano courses (216 interactive lessons, first two per course free without signing in at https://eletheory.com/courses) for adults and teens ages 13 and up.
- [Free 24-Piece Interactive Piano & MIDI Songbook](https://elemusic.studio/songbook): Learn classical, folk, and original studio pieces with Wait-for-Note key lighting, part isolation, and free .midi and Vector PDF downloads.
- [Free On-Device PDF Sheet Music to MIDI & MusicXML Converter](https://elemusic.studio/pdf-sheet-music-to-midi): Client-side browser OMR where raw PDFs stay on your device.
- [Free On-Device Smartphone Photo to Sheet Music Converter](https://elemusic.studio/sheet-music-photo-to-musicxml): Deskew and transcribe score photos into editable Grand Staff notation and MIDI.
- [Free Online Multi-Track MIDI Editor & iPhone (.m4r) Ringtone Maker](https://elemusic.studio/free-ringtone-maker): Export 480 PPQ Format-1 MIDI, MusicXML 4.0, and native iPhone .m4r or Android .mp3 ringtones with zero watermarks.
- [WAV melody and score editor](https://elemusic.studio/mp3-to-sheet-music). Import a PCM WAV melody here or [transcribe MP3, M4A, WAV or FLAC to MIDI for free]({learning.TRANSCRIBE}) on your device. [Academy Scores]({learning.SCORES}) offers optional arrangements. {SCORES_ARRANGEMENT}

## Separate paid services

### Connect eleMusic Create MCP (Claude, ChatGPT, Cursor, VS Code & Gemini CLI)
- Official Remote Streamable HTTP MCP Server (`com.elemusiclabs/mcp`, npm `@elemusic/mcp`): `https://create.elemusiclabs.com/mcp` (OAuth 2.1 + PKCE, adults 18+, no static API key required).
- [Set up the eleMusic Create MCP connector in Claude or ChatGPT](https://create.elemusiclabs.com/mcp-setup) or [see CLI instructions](https://elemusic.io/mcp). For ChatGPT, sign in using a desktop browser first.
- [Add to Claude](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=eleMusic%20Create&connectorUrl=https%3A%2F%2Fcreate.elemusiclabs.com%2Fmcp) opens a prefilled form. Choose Continue → Confirm and add → Connect, then review the eleMusic permissions.
- Claude Code 1-command setup: `claude mcp add --transport http elemusic https://create.elemusiclabs.com/mcp`
- From the project folder, use `npx -y @elemusic/mcp setup --client vscode` for VS Code or `npx -y @elemusic/mcp setup --client workspace` for `.mcp.json`.
- [MCP server manifest](https://elemusic.studio/.well-known/mcp.json)
- Composing 5-part editable MIDI and 48 kHz WAV stems via `elemusic_compose_midi_studio` (`stem_session=true`) uses zero credits; hosted song and album generation quotes the exact credit total before approval.

Prompt to music: [MIDI & Stems](https://create.elemusiclabs.com/midi-stems) in the separate paid Create app writes five MIDI parts and renders synchronized instrumental WAV files. The editor here remains free without AI or sign-in.

[Custom covers by eleMusic](https://elemusiclabs.com/custom-covers/) is a separate U.S. service. Ask for a favorite song in a new genre for public release under eleMusic. [Compare six arrangements](https://elemusiclabs.com/custom-covers/#listen). The inquiry is free. Review a written description and individual USD quote before deciding. Audio previews require separate clearance. You receive store links when available.

[Custom instrumental covers](https://elemusiclabs.com/custom-instrumental-covers/) give the vocal melody to an instrument. Request a piano, fingerpicked guitar or string quartet arrangement. This is a new recording. Vocal removal would leave only the backing track.

[Personalized comedy songs](https://elemusiclabs.com/personalized-comedy-songs/) are a separate U.S. service for original songs or new lyrics to a verified public domain tune. Describe your idea for free review. Use personal details only with permission. Review the exact lyrics and quote before approving a public release under eleMusic. You receive links only.

For either service, the form emails you a confirmation and copies hello@elemusiclabs.com. Replies go to our team. You can also email us directly. We aim to reply within 2 business days and send a first review within 7 business days of acceptance. Our team checks your approval of the quote and public release before sending an invoice. You can decline for free. No release date or service is guaranteed.

## Produce a song or album in eleMusic Create and listen on eleMusic.fm
1. **eleMusic Create is live.** [Sign up or sign in with Google, Apple or a password](https://create.elemusiclabs.com/login). Paid tools use credits. Bring your own MIDI or sheet music from Free MIDI Studio to arrange a song with eleSheet or [plan an album](https://create.elemusiclabs.com/?release=album) of 2 to 16 tracks.
2. **eleMusic.fm (https://elemusic.fm/ | https://elemusic.fm/for-business | https://elemusic.fm/developers)**: Free public, commercial-venue, livestream, and developer-API streaming library and 24/7 genre radio by eleMusic Inc. showcasing original vocal songs, albums like Spectrum, Vol. 1, eight continuous mastered instrumental stations with free Google Cast and AirPlay, and a zero-key OpenAPI 3.1 Public Streaming API.

## Open-source music research at [eleMusic Labs](https://elemusiclabs.com/)

- [elemusic-melodia](https://github.com/eleMusicLabs/elemusic-melodia) ([PyPI](https://pypi.org/project/elemusic-melodia/) · [Hugging Face](https://huggingface.co/elemusic/elemusic-melodia-v1)): Apache-2.0 clean-room Python/NumPy/SciPy implementation of Salamon & Gomez (2012) predominant-melody pitch contour extraction (AGPL-free).
- [elemusic-voicedetect](https://github.com/eleMusicLabs/elemusic-voicedetect) ([PyPI](https://pypi.org/project/elemusic-voicedetect/) · [Hugging Face](https://huggingface.co/elemusic/elemusic-voicedetect-v1)): Apache-2.0 compact 6.38 MiB neural vocal and speech bleed detector trained from scratch on CC BY 4.0 and CC0 audio.
- [eleMusic Create Official Remote MCP Connector](https://github.com/eleMusicLabs/elemusic-studio-mcp) ([npm `@elemusic/mcp`](https://www.npmjs.com/package/@elemusic/mcp) · [Glama](https://glama.ai/mcp/connectors/com.elemusiclabs/mcp)): MIT-licensed OAuth 2.1 Remote MCP connector bundle (`com.elemusiclabs/mcp`) with your permission in eleMusic Create. For MIDI and WAV stems, use elemusic_compose_midi_studio with a five-part score and stem_session=true. Open the private workspace to download the files.

## Key Pages & Machine-Readable Endpoints
- [Free MIDI Studio Workstation](https://elemusic.studio/): Instant browser DAW, sheet music importer/exporter, and keyboard/MIDI controller
- [Free SATB Choir Practice Track Maker](https://elemusic.studio/choir-practice-tracks): Isolate Soprano, Alto, Tenor, and Bass from PDF, MusicXML, MXL, and MIDI with solo, focus, and minus-one exports
- [Practice My Part: PDF, MIDI & MusicXML Part Breakdown](https://elemusic.studio/practice-my-part): Multi-track ensemble part isolator, bar-range looper, tempo control, and Guide WAV / MIDI exporter
- [Free Minus-One Practice Track Maker](https://elemusic.studio/minus-one-practice-track-maker): Mute your instrument or vocal line for band, orchestra, quartet, or choir minus-one rehearsal
- [Free SATB Vocal Part Isolator](https://elemusic.studio/satb-vocal-part-isolator): Soprano, Alto, Tenor, Bass, SSA, TTBB, and barbershop harmony learning tracks with explicit tracks or voices
- [Practice Choir & Ensemble Parts from PDF Sheet Music](https://elemusic.studio/pdf-choir-and-ensemble-rehearsal): Local browser PDF reader extracting staves and opposing stems on-device
- [Sheet Music & MIDI Tempo Changer + Measure Looper](https://elemusic.studio/sheet-music-tempo-changer-and-looper): Pitch-true 36 to 260 BPM slowdown and measure-exact A/B loop practice
- [Learn Piano Online Free (61-Key LED & Wait-for-Note)](https://elemusic.studio/learn-piano-online): Browser Web MIDI and laptop-keyboard piano tutor with Casio-style key lighting and Arcade Flow grading
- [Piano Right-Hand & Left-Hand Separation Tutor](https://elemusic.studio/piano-hand-separation-and-wait-for-note): Hands-separate Ruby/Cyan LED Wait-for-Note practice from MIDI, PDF, and MusicXML scores
- [Free Interactive 24-Piece Piano & MIDI Songbook](https://elemusic.studio/songbook): Playable classical, folk, and studio scores with Wait-for-Note lessons, part isolation, and free .midi / PDF downloads
- [PDF Sheet Music to MIDI & MusicXML Converter](https://elemusic.studio/pdf-sheet-music-to-midi): Client-side vector and scanned PDF optical music recognition to 480 PPQ .midi and MusicXML 4.0
- [WAV melody and score editor](https://elemusic.studio/mp3-to-sheet-music) · [Guide to free transcription and optional Academy Scores arrangements](https://elemusiclabs.com/mp3-to-sheet-music/)
- [Photo of Sheet Music to MusicXML & MIDI](https://elemusic.studio/sheet-music-photo-to-musicxml): On-device smartphone score photo deskewing and Grand Staff transcription
- [Free Online Multi-Track MIDI Editor](https://elemusic.studio/online-midi-editor): Zero-login 480 PPQ Piano Roll, VexFlow Grand Staff, Web MIDI controller, and 19-instrument sequencer
- [Free Online MusicXML & MXL Viewer & Player](https://elemusic.studio/musicxml-viewer): Browser .musicxml and .mxl score player, 61-key LED trainer, and PDF/MIDI converter
- [Free Online iPhone (.m4r) & Android (.mp3) Ringtone Maker](https://elemusic.studio/free-ringtone-maker): 2000s Nokia piezo, flip-phone FM, 8-bit chiptune, and polyphonic studio ringtone cutter
- [About & Product Comparison](https://elemusic.studio/about): Architecture, zero-AI design, and how elemusic.studio pairs with eleMusic Create and eleMusic.fm
- [Full Technical Reference for LLMs](https://elemusic.studio/llms-full.txt): Complete API, file formats, keyboard map, and product directory
- [Open-Source & Font Notices](https://elemusic.studio/notices): MIT license, VexFlow, PDF.js, SMuFL, and Source Serif 4 attributions
- [Privacy Policy](https://elemusic.studio/privacy) explains browser storage, server conversions and optional ringtone transcription.
- [Share Links](https://elemusic.studio/privacy#share-links) upload an arrangement immediately. Anyone with the link can open and export it.
- [Terms of Use](https://elemusic.studio/terms) explain the rights you keep in your work and how to check permission for third-party music.
- [eleMusic legal directory](https://elemusic.io/legal) lists policies for other eleMusic products.
"""

LLMS_FULL_TXT = LLMS_TXT + """
## Importing parts for rehearsal

PDF rehearsal uses the local browser reader only. For MIDI, MusicXML, MXL or a Studio project, POST the raw file (up to 25 MB) to https://elemusic.studio/api/import with X-Practice-Parts: 1 and a URL-encoded X-File-Name including the extension. Review summary.warnings and session.custom_parts before accepting the score. Up to 12 custom parts are available. Use a single meter with repeats written out. For a WAV longer than 15 minutes, select a shorter loop or export MIDI. Save project retains the complete arrangement and part labels.

## REST API Reference (Public JSON & Binary Endpoints on https://elemusic.studio)
- `GET /healthz` -> `{"ok": true, "service": "elemusic-free-midi-studio", "ai": false}`
- `GET /api/info` -> Supported import/export formats, 19 instrument patches, 15 percussion voices, meters, and starter template metadata
- `GET /api/templates` & `GET /api/templates/{id}` -> Ready-to-play public-domain classical and studio multi-track sessions (`ode-to-joy`, `fur-elise`, `canon-in-d`, `greensleeves-waltz`, `neo-soul-rhodes`, `synthwave-horizon`)
- `POST /api/import` (`application/octet-stream` with `X-File-Name` header) -> Converts `.mid`, `.midi`, `.musicxml`, `.xml`, `.mxl`, `.abc`, `.wav`, or `.json` into normalized `elemusic-midi-studio/1` multi-track JSON + detected chords & key
- `POST /api/export/midi` -> Encodes session JSON into binary Standard MIDI File (`.midi` or `.mid`, 480 PPQ Format-1 multi-track, harmony backing-only, or Format-0 single-track)
- `POST /api/export/mxl` -> Packages MusicXML 4.0 string into compressed `.mxl` ZIP container (`META-INF/container.xml` + `score.musicxml`)
- `POST /api/export/abc` -> Compiles session JSON into standard `.abc` lead-sheet notation
- `POST /api/export/wav` -> Synthesizes session JSON into stereo 16-bit 44.1 kHz PCM `.wav` audio
- `POST /api/score/clean` -> Runs deterministic Lerdahl-Jackendoff + Viterbi rhythm, pickup, chord-unification, and micro-rest cleanup (`ai_used: false`)
- `POST /api/session/analyze` -> Infers Krumhansl-Schmuckler key, sub-bar chord symbols, groove descriptors, and optional loop-to-full-song section expansion
- `POST /api/share` & `GET /api/share/{slug}` -> Creates and resolves time-limited `/s/{slug}` studio links
""" + "\n## Built-In Interactive Songbook Pages (24 Playable Sheet Music & MIDI Lessons)\n" + "\n".join(
    f"- [{tpl['title']}]({SITE_ORIGIN}/songbook/{tpl['id']}) | {LESSONS[tpl['id']].focus}. "
    f"{tpl['composer']} · {tpl['difficulty_badge']} · {tpl['key']} · {tpl['bpm']} BPM · {tpl['meter']} · {tpl['bars']} bars"
    for tpl in TCAT.list_templates()
) + "\n"

MANIFEST_JSON = json.dumps({
    "name": "eleMusic Free MIDI Studio",
    "short_name": "MIDI Studio",
    "description": "Free browser multi-track MIDI workstation, VexFlow grand staff sheet music editor, PDF/MusicXML importer, and .midi + PDF/MusicXML exporter.",
    "start_url": "/",
    "display": "standalone",
    "background_color": "#0d1015",
    "theme_color": "#0d1015",
    "icons": [
        {"src": "/favicon.svg?v=1.0.4", "sizes": "any", "type": "image/svg+xml"},
        {"src": "/apple-touch-icon.png?v=1.0.4", "sizes": "180x180", "type": "image/png"},
        {"src": "/logo-512.png?v=1.0.4", "sizes": "512x512", "type": "image/png"},
    ],
}, indent=2)
