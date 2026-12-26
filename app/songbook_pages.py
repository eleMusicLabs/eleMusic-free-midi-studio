"""Programmatic SEO & AEO pages for the 24 built-in public-domain & original Songbook pieces on elemusic.studio.

Provides /songbook (CollectionPage + ItemList + FAQPage) and /songbook/{song_id}
(MusicComposition + LearningResource + HowTo + FAQPage), with zero inline styles,
zero em/en dashes, script-safe JSON-LD escaping, and tracked Create waitlist links.
"""
from __future__ import annotations

from functools import lru_cache

from . import seo_content as SEO
from . import templates_catalog as TCAT

TRACK_DISPLAY_NAMES = {
    "lead": "Lead / Melody",
    "chords": "Chords & Keys",
    "bass": "Bass",
    "counter": "Counter / Strings",
    "perc": "Percussion & Kit",
}

SONGBOOK_FAQS = (
    {
        "q": "Can I practice every Songbook piece free with lit-up piano keys and Wait-for-Note mode?",
        "a": (
            "Yes. Every piece in the eleMusic Free MIDI Studio Songbook opens directly in your browser with "
            "Casio-style 61-key LED Key-Lighting (Ruby for Right Hand, Cyan for Left Hand), computer-keyboard "
            "shortcut keycaps, USB and Bluetooth Web MIDI input, Wait-for-Note step guidance that pauses until "
            "you press the right notes, and in-tempo Arcade Flow grading."
        ),
    },
    {
        "q": "Can I isolate individual hands or multi-track parts for minus-one rehearsal?",
        "a": (
            "Yes. Click Practice Individual Parts on any Songbook piece (or open Practice my part in the toolbar) "
            "to switch between My part only, My part louder, All parts, and Without me, loop difficult measure "
            "ranges, slow down the tempo without pitch shift, and export solo or minus-one .midi and Guide .wav files."
        ),
    },
    {
        "q": "Are the .midi and PDF sheet music downloads for these Songbook pieces free?",
        "a": (
            "Yes. All 24 built-in public-domain classical, folk, and original studio arrangements can be played, "
            "edited on the VexFlow Grand Staff and Piano Roll, and exported as Format-1 480 PPQ .midi, .mid, "
            "Multi-Page Vector PDF sheet music, MusicXML 4.0 (.musicxml and .mxl), ABC notation, and stereo WAV "
            "at zero cost with no login required."
        ),
    },
    {
        "q": "Can I ask Beethoven to arrange a song from the free Songbook?",
        "a": (
            "You can practice and edit all 24 lessons here for free. In the US, the separate paid app "
            "eleMusic Create offers private instrumental arrangements of selected public domain songs, "
            "including Jingle Bells and Amazing Grace. Give Beethoven or an authorized MCP assistant the "
            "title and describe the sound you want. Create uses its own reviewed edition of the melody."
        ),
        "guide": SEO.CREATE_ARRANGEMENTS_URL,
    },
)


@lru_cache(maxsize=1)
def _cached_songbook_entries() -> tuple[dict, ...]:
    items = TCAT.list_templates()
    enriched: list[dict] = []
    for item in items:
        detail = TCAT.get_template(item["id"]) or {}
        session = detail.get("session") or {}
        tracks = session.get("tracks") or {}
        active_tracks: list[dict] = []
        for tid, tr in tracks.items():
            notes = tr.get("notes") or []
            if notes:
                active_tracks.append(
                    {
                        "id": tid,
                        "name": tr.get("name") or TRACK_DISPLAY_NAMES.get(tid, tid.capitalize()),
                        "patch": str(tr.get("patch") or "piano").replace("_", " ").title(),
                        "note_count": len(notes),
                    }
                )
        has_drums = bool((tracks.get("perc") or {}).get("notes"))
        enriched.append(
            {
                **item,
                "path": f"/songbook/{item['id']}",
                "utm_slug": item["id"].replace("-", "_"),
                "active_tracks": active_tracks,
                "track_summary": ", ".join(f"{t['name']} ({t['note_count']} notes)" for t in active_tracks)
                or "Solo Piano Grand Staff",
                "has_drums": has_drums,
                "learn_href": f"/?song={item['id']}&learn=1",
                "practice_href": f"/?song={item['id']}&practice=1",
                "editor_href": f"/?song={item['id']}&view=split",
                "ringtone_href": f"/?song={item['id']}&launch=ringtone",
            }
        )
    return tuple(enriched)


def list_songbook_entries() -> list[dict]:
    return list(_cached_songbook_entries())


def group_songbook_by_category(entries: list[dict] | None = None) -> list[tuple[str, list[dict]]]:
    rows = entries if entries is not None else list_songbook_entries()
    order: list[str] = []
    buckets: dict[str, list[dict]] = {}
    for row in rows:
        cat = row["category"]
        if cat not in buckets:
            order.append(cat)
            buckets[cat] = []
        buckets[cat].append(row)
    return [(cat, buckets[cat]) for cat in order]


def get_songbook_entry(song_id: str) -> dict | None:
    clean = str(song_id or "").strip().lower()
    for entry in _cached_songbook_entries():
        if entry["id"] == clean:
            return entry
    return None


def build_songbook_index_jsonld(entries: list[dict]) -> str:
    full_url = f"{SEO.SITE_ORIGIN}/songbook"
    graph = [
        {
            "@type": "CollectionPage",
            "@id": f"{full_url}#page",
            "url": full_url,
            "name": "Free 24-Piece Piano & MIDI Songbook | eleMusic Studio",
            "description": (
                "Play 24 public-domain and studio scores free in your browser with 61-key LED Wait-for-Note piano "
                "lessons, part isolation, and .midi / PDF downloads."
            ),
            "isPartOf": {"@id": f"{SEO.SITE_ORIGIN}/#website"},
            "about": {"@id": f"{SEO.SITE_ORIGIN}/#app"},
            "publisher": {"@id": "https://elemusic.fm/#org"},
            "mainEntity": {"@id": f"{full_url}#list"},
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": SEO.SITE_NAME, "item": f"{SEO.SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": "Free Piano & MIDI Songbook", "item": full_url},
            ],
        },
        {
            "@type": "ItemList",
            "@id": f"{full_url}#list",
            "name": "eleMusic Free MIDI Studio 24-Piece Interactive Songbook",
            "numberOfItems": len(entries),
            "itemListElement": [
                {
                    "@type": "ListItem",
                    "position": idx + 1,
                    "name": f"{entry['title']} ({entry['composer']})",
                    "url": f"{SEO.SITE_ORIGIN}{entry['path']}",
                }
                for idx, entry in enumerate(entries)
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
                for item in SONGBOOK_FAQS
            ],
        },
    ]
    return SEO.safe_json_for_script({"@context": "https://schema.org", "@graph": graph})


def build_song_faqs(entry: dict) -> list[dict]:
    title = entry["title"]
    composer = entry["composer"]
    key_sig = entry["key"]
    bpm = entry["bpm"]
    meter = entry["meter"]
    bars = entry["bars"]
    notes = entry["total_notes"]
    faqs = [
        {
            "q": f"How can I learn {title} online free with lit-up piano keys?",
            "a": (
                f"Click Learn with Wait-for-Note Lit Keys on this page to open {title} ({key_sig}, {bpm} BPM, {meter}) "
                f"directly in eleMusic Free MIDI Studio. The 61-key LED piano highlights Right-Hand and Left-Hand notes "
                f"and waits until you play each chord or melody note on your computer keyboard or USB/Bluetooth MIDI piano."
            ),
        },
        {
            "q": f"Can I download free .MIDI and printable PDF sheet music for {title}?",
            "a": (
                f"Yes. Open {title} ({composer}) in the Grand Staff & MIDI Editor and click Export .MIDI for a standard "
                f"480 PPQ Format-1 .midi file ({bars} bars, {notes} notes across {entry['track_summary']}) or Export Sheet Music "
                f"for print-ready Vector PDF and MusicXML 4.0 (.musicxml / .mxl) files with zero login."
            ),
        },
        {
            "q": f"Can I isolate parts or slow down {title} for practice?",
            "a": (
                f"Yes. Open {title} in Practice my part mode to solo any line, boost your part over quieter accompaniment, "
                f"mute your part for minus-one rehearsal, loop specific bars, slow down from {bpm} BPM without changing pitch, "
                f"and download custom practice MIDI or Guide WAV files."
            ),
        },
    ]
    if entry["id"] in SEO.CREATE_SONGBOOK_EXAMPLES:
        song, example = SEO.CREATE_SONGBOOK_EXAMPLES[entry["id"]]
        faqs.append({
            "q": f"How can I make a custom instrumental version of {song}?",
            "a": (
                f"You can edit this {bars}-bar lesson free in your browser. In the US, sign in to the separate "
                f"paid eleMusic Create app and ask Beethoven or an authorized MCP assistant, “{example}” "
                "Create keeps the melody from its own reviewed edition and saves a private MIDI arrangement. "
                "Your lesson stays unchanged."
            ),
            "guide": SEO.CREATE_ARRANGEMENTS_URL,
        })
    return faqs


def build_songbook_detail_jsonld(entry: dict) -> str:
    full_url = f"{SEO.SITE_ORIGIN}{entry['path']}"
    faqs = build_song_faqs(entry)
    is_house_composer = entry["composer"] == SEO.SITE_NAME
    composer_node = (
        {"@type": "Organization", "@id": "https://elemusic.fm/#org", "name": SEO.COMPANY_LEGAL}
        if is_house_composer
        else {"@type": "Person", "name": entry["composer"]}
    )
    graph = [
        {
            "@type": "WebPage",
            "@id": f"{full_url}#page",
            "url": full_url,
            "name": f"{entry['title']}: Free Sheet Music & MIDI",
            "description": (
                f"Play {entry['title']} ({entry['key']}, {entry['bpm']} BPM) free in your browser with 61-key LED piano "
                f"guidance, part isolation, and 480 PPQ .midi & PDF export."
            ),
            "isPartOf": {"@id": f"{SEO.SITE_ORIGIN}/#website"},
            "about": {"@id": f"{full_url}#composition"},
            "publisher": {"@id": "https://elemusic.fm/#org"},
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": SEO.SITE_NAME, "item": f"{SEO.SITE_ORIGIN}/"},
                {"@type": "ListItem", "position": 2, "name": "Songbook", "item": f"{SEO.SITE_ORIGIN}/songbook"},
                {"@type": "ListItem", "position": 3, "name": entry["title"], "item": full_url},
            ],
        },
        {
            "@type": "MusicComposition",
            "@id": f"{full_url}#composition",
            "name": entry["title"],
            "composer": composer_node,
            "musicalKey": entry["key"],
            "isAccessibleForFree": True,
        },
        {
            "@type": "LearningResource",
            "@id": f"{full_url}#lesson",
            "name": f"{entry['title']} Interactive Piano & Multi-Part MIDI Lesson",
            "educationalLevel": entry["difficulty_badge"],
            "learningResourceType": ["Interactive Piano Lesson", "Sheet Music", "MIDI Practice File"],
            "isAccessibleForFree": True,
            "license": "https://opensource.org/licenses/MIT",
            "provider": {"@id": "https://elemusic.fm/#org"},
            "url": full_url,
        },
        {
            "@type": "HowTo",
            "@id": f"{full_url}#howto",
            "name": f"How to Learn {entry['title']} on Piano or Export Free .MIDI & Sheet Music",
            "step": [
                {
                    "@type": "HowToStep",
                    "position": 1,
                    "name": f"Open {entry['title']} in Wait-for-Note Lesson Mode",
                    "text": f"Click Learn with Wait-for-Note Lit Keys to load {entry['title']} ({entry['key']}, {entry['bpm']} BPM, {entry['meter']}) onto the 61-key LED piano and VexFlow Grand Staff.",
                },
                {
                    "@type": "HowToStep",
                    "position": 2,
                    "name": "Practice Hands or Individual Parts with Bar Loops",
                    "text": "Play along on your computer keyboard or a USB/Bluetooth MIDI keyboard, switch to Practice Individual Parts for minus-one rehearsal, or loop tricky measures at a slower BPM.",
                },
                {
                    "@type": "HowToStep",
                    "position": 3,
                    "name": "Download Free .MIDI, Vector PDF, or MusicXML",
                    "text": "Export a standard 480 PPQ Format-1 .midi file for Logic Pro, Ableton Live, FL Studio, or GarageBand, or download print-ready Vector PDF and MusicXML 4.0 scores.",
                },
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
                for item in faqs
            ],
        },
    ]
    return SEO.safe_json_for_script({"@context": "https://schema.org", "@graph": graph})
