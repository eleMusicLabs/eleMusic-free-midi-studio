"""Programmatic SEO & AEO pages for the 24 built-in public-domain & original Songbook pieces on elemusic.studio.

Provides /songbook (CollectionPage + ItemList + FAQPage) and /songbook/{song_id}
(MusicComposition + LearningResource + HowTo + FAQPage), with zero inline styles,
zero em/en dashes, script-safe JSON-LD escaping, and direct Create signup links.
"""
from __future__ import annotations

from functools import lru_cache

from . import seo_content as SEO
from . import templates_catalog as TCAT
from .songbook_lessons import LESSONS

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
        lesson = LESSONS[item["id"]]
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
                        "name": tr.get("display_name") or tr.get("name") or tid.capitalize(),
                        "patch": str(tr.get("patch") or "piano").replace("_", " ").title(),
                        "note_count": len(notes),
                    }
                )
        has_drums = bool((tracks.get("perc") or {}).get("notes"))
        enriched.append(
            {
                **item,
                "focus": lesson.focus,
                "page_description": (
                    f"{lesson.focus} in this {item['bars']}-bar lesson on {item['title']}. "
                    "Practice free and download the MIDI or printable PDF."
                ),
                "steps": [
                    ("Listen for the cue", lesson.listen),
                    ("Try it yourself", lesson.exercise),
                ],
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


def related_lessons(entry: dict) -> list[dict]:
    """Give every lesson in a collection the same number of incoming links."""
    group = [e for e in _cached_songbook_entries() if e["category"] == entry["category"]]
    index = group.index(entry)
    return (group[index + 1:] + group[:index])[:3]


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
                    "description": entry["focus"],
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
    bars = entry["bars"]
    names = [track["name"] for track in entry["active_tracks"]]
    parts = " and ".join(names) if len(names) <= 2 else ", ".join(names[:-1]) + ", and " + names[-1]
    faqs = [
        {
            "q": f"How much of {title} does this lesson cover?",
            "a": (
                f"This practice arrangement has {bars} bars in {entry['meter']} at {entry['bpm']} BPM. "
                f"The free MIDI and PDF downloads cover these same {bars} bars."
            ),
        },
        {
            "q": f"Which parts of {title} can I practice separately?",
            "a": (
                f"This lesson includes {parts}. "
                "Select a track under Your part. Choose My part only to hear it alone or Without me to play it yourself."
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
    # The catalogue credit may include a source, a date or a traditional attribution.
    # Keep it intact without identifying a tune or a collection as a person.
    credit = entry["composer"]
    composer = None
    if credit == SEO.SITE_NAME:
        composer = {"@type": "Organization", "@id": "https://elemusic.fm/#org", "name": SEO.COMPANY_LEGAL}
    elif credit and not credit.startswith("Traditional"):
        composer = {"@type": "Person", "name": credit.partition(" (")[0].partition(" / ")[0]}
    graph = [
        {
            "@type": "WebPage",
            "@id": f"{full_url}#page",
            "url": full_url,
            "name": f"{entry['title']}: Free Sheet Music & MIDI",
            "description": entry["page_description"],
            "isPartOf": {"@id": f"{SEO.SITE_ORIGIN}/#website"},
            "about": {"@id": f"{full_url}#composition"},
            "mainEntity": {"@id": f"{full_url}#lesson"},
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
            "creditText": credit,
            **({"composer": composer} if composer else {}),
            "musicalKey": entry["key"],
            "isAccessibleForFree": True,
        },
        {
            "@type": "LearningResource",
            "@id": f"{full_url}#lesson",
            "name": f"{entry['title']} Interactive Piano & Multi-Part MIDI Lesson",
            "educationalLevel": entry["difficulty_badge"],
            "teaches": entry["focus"],
            "about": {"@id": f"{full_url}#composition"},
            "hasPart": {"@id": f"{full_url}#howto"},
            "learningResourceType": ["Interactive Piano Lesson", "Sheet Music", "MIDI Practice File"],
            "isAccessibleForFree": True,
            "license": "https://opensource.org/licenses/MIT",
            "provider": {"@id": "https://elemusic.fm/#org"},
            "url": full_url,
        },
        {
            "@type": "HowTo",
            "@id": f"{full_url}#howto",
            "name": entry["focus"],
            "step": [
                {"@type": "HowToStep", "position": i, "name": name, "text": text}
                for i, (name, text) in enumerate(entry["steps"], 1)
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
