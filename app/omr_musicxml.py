"""A standard-library MusicXML reader for the sheet-music importer and OMR evaluator.

Reads partwise MusicXML (`.musicxml`, `.xml`) and compressed MusicXML (`.mxl`, the zip container) into plain
dataclasses: parts with their staves, measures (number, pickup, the time signature and key in force, barlines with
repeats and endings, page and system breaks, clef changes), notes as written (MIDI pitch from `<pitch>`, onset and
duration in quarters as exact fractions, voice, staff, chord, grace, cue, ties, fermata, breath, caesura, arpeggio,
lyrics), directions (words, dynamics, metronome, wedges, segno, coda, pedal, `<sound>` tempo and jumps) and chord
symbols. Ties are kept as written (one note per notehead), which is what a page shows and what OMR reads; the
playback route merges them elsewhere (cover/workers/w_musicxml.py strips ties through music21).

Why not music21 here: the reader must run in the engine venv (tests, the CLI orchestrator) without a third-party
package, on engine output that is sometimes malformed (oemer writes measures without a time signature), and it
must keep page breaks, cue size and per-staff fermatas that the playback reader drops. No network: the parser
never resolves the DOCTYPE, and `.mxl` members are size-capped before they are read.
"""
from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path
from xml.etree import ElementTree as ET

STEP = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
NOTE_TYPES = {"maxima": Fraction(32), "long": Fraction(16), "breve": Fraction(8), "whole": Fraction(4),
              "half": Fraction(2), "quarter": Fraction(1), "eighth": Fraction(1, 2), "16th": Fraction(1, 4),
              "32nd": Fraction(1, 8), "64th": Fraction(1, 16), "128th": Fraction(1, 32)}
DYNAMIC_MARKS = ("pppppp", "ppppp", "pppp", "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "ffff", "fffff",
                 "ffffff", "sf", "sfz", "sffz", "sfp", "sfpp", "fp", "fz", "rf", "rfz", "pf", "sfzp", "n")
MAX_MXL_MEMBER_BYTES = 64 * 1024 * 1024        # a compressed score larger than this is refused (zip bomb guard)
MAX_NOTES = 250_000                            # a score with more notes is refused (memory guard)


class ReadError(ValueError):
    """The file is not a MusicXML score this reader can use."""


@dataclass
class Lyric:
    number: str
    syllabic: str
    text: str
    extend: bool = False


@dataclass
class Note:
    part: str
    staff: int
    voice: str
    measure: int                 # 0-based measure index in the part
    onset: Fraction              # quarters from the start of the measure
    duration: Fraction           # quarters (0 for grace notes)
    pitch: int | None            # MIDI pitch as written (None for rests)
    rest: bool = False
    chord: bool = False
    grace: bool = False
    cue: bool = False
    tie_start: bool = False
    tie_stop: bool = False
    fermata: bool = False
    breath: bool = False
    caesura: bool = False
    arpeggiate: bool = False
    measure_rest: bool = False
    type: str = ""
    dots: int = 0
    tuplet: bool = False
    lyrics: list = field(default_factory=list)


@dataclass
class Direction:
    part: str
    staff: int | None
    measure: int
    onset: Fraction
    kind: str                    # words | dynamics | metronome | wedge | segno | coda | pedal | rehearsal | sound
    text: str = ""
    value: dict = field(default_factory=dict)
    placement: str = ""


@dataclass
class Harmony:
    part: str
    measure: int
    onset: Fraction
    root: int | None
    text: str
    kind: str = ""
    bass: int | None = None


@dataclass
class Measure:
    index: int
    number: str
    implicit: bool = False
    length: Fraction = Fraction(0)     # the longest voice in the measure, in quarters
    nominal: Fraction | None = None    # the time signature's bar length, in quarters
    time: tuple | None = None          # (beats, beat_type) in force
    key: tuple | None = None           # (fifths, mode) in force
    time_change: bool = False
    key_change: bool = False
    new_page: bool = False
    new_system: bool = False
    page: int = 0
    barlines: list = field(default_factory=list)
    clefs: list = field(default_factory=list)       # (staff, sign, line, octave_change, onset)
    voice_lengths: dict = field(default_factory=dict)  # (staff, voice) -> quarters filled by notes and rests
    staff_keys: dict = field(default_factory=dict)  # staff -> (fifths, mode) where a <key number="N"> overrides `key`


@dataclass
class Part:
    id: str
    name: str = ""
    abbreviation: str = ""
    instrument: str = ""
    program: int | None = None
    staves: int = 1
    transpose_octave: int = 0
    transpose_chromatic: int = 0
    measures: list = field(default_factory=list)
    notes: list = field(default_factory=list)
    directions: list = field(default_factory=list)
    harmonies: list = field(default_factory=list)


@dataclass
class Score:
    parts: list
    path: str = ""
    sha256: str = ""
    version: str = ""
    software: str = ""
    credits: int = 0
    title_present: bool = False
    title: str = ""
    composer: str = ""

    @property
    def measure_count(self) -> int:
        return max((len(p.measures) for p in self.parts), default=0)

    def all_notes(self, *, rests: bool = False, grace: bool = False, cue: bool = True) -> list:
        out = []
        for p in self.parts:
            for n in p.notes:
                if n.rest and not rests:
                    continue
                if n.grace and not grace:
                    continue
                if n.cue and not cue:
                    continue
                out.append(n)
        return out

    def staff_keys(self) -> list:
        """(part id, staff) in score order, top to bottom."""
        return [(p.id, s) for p in self.parts for s in range(1, max(1, p.staves) + 1)]

    def pages(self) -> int:
        return max((m.page for p in self.parts for m in p.measures), default=0) + 1 if self.parts else 0


def _text(el, path: str, default: str = "") -> str:
    found = el.find(path) if el is not None else None
    return (found.text or "").strip() if found is not None and found.text else default


def _num(text, default=None):
    if text is None:
        return default
    try:
        value = Fraction(str(text).strip())
    except (ValueError, ZeroDivisionError):
        try:
            value = Fraction(float(text)).limit_denominator(10_000)
        except (ValueError, OverflowError):
            return default
    return value


def _int(text, default=None):
    value = _num(text)
    return int(value) if value is not None else default


def midi_pitch(step: str, octave: int, alter=0) -> int:
    return (int(octave) + 1) * 12 + STEP[step.upper()] + int(round(float(alter or 0)))


def _strip_ns(root):
    for el in root.iter():
        if isinstance(el.tag, str) and "}" in el.tag:
            el.tag = el.tag.split("}", 1)[1]
    return root


def load_bytes(path: Path) -> bytes:
    """The score's XML bytes; `.mxl` through META-INF/container.xml (first rootfile), size-capped."""
    path = Path(path)
    raw = path.read_bytes()
    if raw[:2] != b"PK":
        return raw
    return unpack_mxl(raw, name=path.name)


def unpack_mxl(raw: bytes, *, name: str = "score.mxl", limit: int = MAX_MXL_MEMBER_BYTES) -> bytes:
    """Read the advertised XML member without writing untrusted archive paths to disk."""
    import zlib

    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
        names = zf.namelist()
        target = None
        if "META-INF/container.xml" in names:
            try:
                manifest = zf.getinfo("META-INF/container.xml")
                if manifest.file_size > 1024 * 1024:
                    raise ReadError("Oversized MusicXML container manifest.")
                xml = zf.read(manifest)
                if b"<!ENTITY" in xml.replace(b"\x00", b""):
                    raise ReadError("Custom XML entities are not supported.")
                container = _strip_ns(ET.fromstring(xml))
                rootfile = container.find(".//rootfile")
                if rootfile is not None and rootfile.get("full-path") in names:
                    target = rootfile.get("full-path")
            except (ET.ParseError, KeyError, zlib.error, EOFError, RuntimeError):
                target = None
        if target is None:
            candidates = [n for n in names if not n.startswith("META-INF/") and n.lower().endswith((".xml", ".musicxml"))]
            if not candidates:
                raise ReadError(f"{name}: the .mxl holds no MusicXML file")
            target = sorted(candidates)[0]
        info = zf.getinfo(target)
        if info.file_size > limit:
            raise ReadError(f"{name}: score exceeds the uncompressed size limit ({limit} bytes)")
        return zf.read(target)
    except ReadError:
        raise
    except (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError, NotImplementedError, KeyError) as exc:
        raise ReadError(f"{name}: not a readable .mxl archive ({exc})") from exc


def parse(path, *, sha256: str = "") -> Score:
    """Read a MusicXML or .mxl file into a Score."""
    path = Path(path)
    data = load_bytes(path)
    return parse_bytes(data, path=str(path), sha256=sha256)


def parse_bytes(data: bytes, *, path: str = "", sha256: str = "") -> Score:
    try:
        root = _strip_ns(ET.fromstring(data))
    except ET.ParseError as exc:
        raise ReadError(f"{Path(path).name or 'score'}: not well-formed XML ({exc})") from exc
    return parse_root(root, path=path, sha256=sha256)


def parse_root(root, *, path: str = "", sha256: str = "") -> Score:
    """Read a namespace-stripped element tree after any caller-specific validation."""
    if root.tag == "score-timewise":
        raise ReadError("score-timewise MusicXML is not supported (export partwise)")
    if root.tag != "score-partwise":
        raise ReadError(f"root element <{root.tag}> is not <score-partwise>")
    score = Score(parts=[], path=path, sha256=sha256, version=root.get("version", ""))
    score.software = ";".join(e.text.strip() for e in root.findall("./identification/encoding/software") if e.text)
    score.credits = len(root.findall("./credit"))
    raw_title = _text(root, "./work/work-title") or _text(root, "./movement-title")
    if not raw_title:
        for cr in root.findall("./credit"):
            if (cr.findtext("credit-type") or "").strip().lower() == "title":
                raw_title = (cr.findtext("credit-words") or "").strip()
                if raw_title:
                    break
    raw_composer = ""
    for cr_el in root.findall("./identification/creator"):
        if (cr_el.get("type") or "").strip().lower() in ("composer", "lyricist", "arranger") and (cr_el.text or "").strip():
            raw_composer = cr_el.text.strip()
            if (cr_el.get("type") or "").strip().lower() == "composer":
                break
    score.title = raw_title
    score.composer = raw_composer
    score.title_present = bool(raw_title)
    headers = {}
    for sp in root.findall("./part-list/score-part"):
        pid = sp.get("id", "")
        program = _int(_text(sp, "./midi-instrument/midi-program"))
        headers[pid] = dict(name=_text(sp, "part-name"), abbreviation=_text(sp, "part-abbreviation"),
                            instrument=_text(sp, "./score-instrument/instrument-name"),
                            program=(program - 1) if program is not None and 1 <= program <= 128 else None)
    total = 0
    for pel in root.findall("./part"):
        pid = pel.get("id", f"P{len(score.parts) + 1}")
        part = Part(id=pid, **headers.get(pid, {}))
        _read_part(part, pel)
        total += len(part.notes)
        if total > MAX_NOTES:
            raise ReadError(f"more than {MAX_NOTES} notes; refused")
        score.parts.append(part)
    if not score.parts:
        raise ReadError("the file holds no <part>")
    return score


def _read_part(part: Part, pel) -> None:
    divisions = Fraction(1)
    time = None
    key = None
    staff_key: dict = {}
    page = 0
    staves = 1
    for index, mel in enumerate(pel.findall("./measure")):
        m = Measure(index=index, number=mel.get("number", str(index + 1)), implicit=mel.get("implicit") == "yes")
        cursor = Fraction(0)
        high = Fraction(0)
        last_onset = Fraction(0)
        lengths: dict = {}
        for el in mel:
            tag = el.tag
            if tag == "attributes":
                d = _num(_text(el, "divisions"))
                if d:
                    divisions = d
                st = _int(_text(el, "staves"))
                if st:
                    staves = max(staves, st)
                tel = el.find("time")
                if tel is not None:
                    beats = _text(tel, "beats")
                    beat_type = _int(_text(tel, "beat-type"))
                    total = sum((_num(b, Fraction(0)) for b in re.split(r"\+", beats) if b.strip()), Fraction(0)) \
                        if beats else None
                    if total and beat_type:
                        time = (int(total) if total.denominator == 1 else float(total), beat_type)
                        m.time_change = True
                for kel in el.findall("key"):
                    if kel.find("fifths") is None:
                        continue
                    value = (_int(_text(kel, "fifths"), 0), _text(kel, "mode", "major") or "major")
                    number = _int(kel.get("number"))
                    if number:                    # one staff's own key (MusicXML <key number="N">)
                        staff_key[number] = value
                        if number == 1 or key is None:
                            key = value           # `key` stays the key of the part's first staff
                    else:
                        key = value
                        staff_key = {}
                    m.key_change = True
                for cel in el.findall("clef"):
                    m.clefs.append((_int(cel.get("number"), 1), _text(cel, "sign"), _int(_text(cel, "line")),
                                    _int(_text(cel, "clef-octave-change"), 0), cursor))
                tr = el.find("transpose")
                if tr is not None:
                    part.transpose_octave = _int(_text(tr, "octave-change"), 0)
                    part.transpose_chromatic = _int(_text(tr, "chromatic"), 0)
            elif tag == "print":
                if el.get("new-page") == "yes":
                    if index > 0:
                        page += 1
                    m.new_page = index > 0
                if el.get("new-system") == "yes" or m.new_page:
                    m.new_system = True
            elif tag == "note":
                n = _read_note(part.id, index, el, divisions, cursor, last_onset)
                if n is None:
                    continue
                if not n.chord:
                    last_onset = n.onset
                    if not n.grace:
                        cursor = n.onset + n.duration
                        k = (n.staff, n.voice)
                        lengths[k] = max(lengths.get(k, Fraction(0)), cursor)
                high = max(high, cursor)
                part.notes.append(n)
            elif tag == "backup":
                cursor = max(Fraction(0), cursor - (_num(_text(el, "duration"), Fraction(0)) / divisions))
            elif tag == "forward":
                cursor += _num(_text(el, "duration"), Fraction(0)) / divisions
                high = max(high, cursor)
            elif tag == "direction":
                _read_direction(part, index, el, divisions, cursor)
            elif tag == "harmony":
                _read_harmony(part, index, el, divisions, cursor)
            elif tag == "sound":
                _read_sound(part, index, None, cursor, el)
            elif tag == "barline":
                m.barlines.append(_read_barline(el))
        m.time, m.key, m.page = time, key, page
        m.staff_keys = dict(staff_key)
        if time:
            m.nominal = Fraction(time[0]) * Fraction(4, time[1]) if isinstance(time[0], int) else \
                Fraction(time[0]).limit_denominator(64) * Fraction(4, time[1])
        m.length = high if high > 0 else (m.nominal or Fraction(0))
        m.voice_lengths = lengths
        part.measures.append(m)
    part.staves = staves


def _read_note(pid, index, el, divisions, cursor, last_onset):
    grace = el.find("grace") is not None
    chord = el.find("chord") is not None
    rest_el = el.find("rest")
    dur = _num(_text(el, "duration"), None)
    duration = (dur / divisions) if (dur is not None and not grace) else Fraction(0)
    measure_rest = rest_el is not None and rest_el.get("measure") == "yes"
    ntype = _text(el, "type")
    dots = len(el.findall("dot"))
    if duration == 0 and not grace and ntype in NOTE_TYPES:
        base = NOTE_TYPES[ntype]
        duration = base * (2 - Fraction(1, 2 ** dots))
    pitch = None
    pel = el.find("pitch")
    if pel is not None:
        step = _text(pel, "step")
        octave = _int(_text(pel, "octave"))
        if step.upper() in STEP and octave is not None:
            pitch = midi_pitch(step, octave, _num(_text(pel, "alter"), 0))
    else:
        uel = el.find("unpitched")
        if uel is not None:
            step = _text(uel, "display-step")
            octave = _int(_text(uel, "display-octave"))
            if step.upper() in STEP and octave is not None:
                pitch = midi_pitch(step, octave)
    if pitch is None and rest_el is None:
        return None
    onset = last_onset if chord else cursor
    n = Note(part=pid, staff=_int(_text(el, "staff"), 1) or 1, voice=_text(el, "voice", "1") or "1", measure=index,
             onset=onset, duration=duration, pitch=pitch, rest=rest_el is not None, chord=chord, grace=grace,
             cue=el.find("cue") is not None or (el.find("type") is not None and el.find("type").get("size") == "cue"),
             measure_rest=measure_rest, type=ntype, dots=dots, tuplet=el.find("time-modification") is not None)
    for t in el.findall("tie"):
        if t.get("type") == "start":
            n.tie_start = True
        elif t.get("type") == "stop":
            n.tie_stop = True
    for nt in el.findall("notations"):
        for t in nt.findall("tied"):
            if t.get("type") == "start":
                n.tie_start = True
            elif t.get("type") == "stop":
                n.tie_stop = True
        if nt.find("fermata") is not None:
            n.fermata = True
        if nt.find("arpeggiate") is not None:
            n.arpeggiate = True
        arts = nt.find("articulations")
        if arts is not None:
            n.breath = n.breath or arts.find("breath-mark") is not None
            n.caesura = n.caesura or arts.find("caesura") is not None
    for lel in el.findall("lyric"):
        texts = [t.text or "" for t in lel.findall("text")]
        if not texts:
            continue
        n.lyrics.append(Lyric(number=lel.get("number", "1"), syllabic=_text(lel, "syllabic", "single"),
                              text="".join(texts).strip(), extend=lel.find("extend") is not None))
    return n


def _read_direction(part: Part, index: int, el, divisions, cursor) -> None:
    offset = _num(_text(el, "offset"), Fraction(0)) / divisions
    at = max(Fraction(0), cursor + offset)
    staff = _int(_text(el, "staff"))
    placement = el.get("placement", "")
    for dt in el.findall("direction-type"):
        for child in dt:
            tag = child.tag
            if tag == "words":
                text = (child.text or "").strip()
                if text:
                    part.directions.append(Direction(part.id, staff, index, at, "words", text, {}, placement))
            elif tag == "dynamics":
                for mark in child:
                    name = mark.tag if mark.tag != "other-dynamics" else (mark.text or "").strip()
                    part.directions.append(Direction(part.id, staff, index, at, "dynamics", name, {}, placement))
            elif tag == "metronome":
                unit = _text(child, "beat-unit")
                dots = len(child.findall("beat-unit-dot"))
                per = _num(_text(child, "per-minute"))
                quarters = NOTE_TYPES.get(unit)
                value = {"beat_unit": unit, "dots": dots, "per_minute": float(per) if per else None}
                if quarters and per:
                    value["quarter_bpm"] = round(float(per * quarters * (2 - Fraction(1, 2 ** dots))), 3)
                part.directions.append(Direction(part.id, staff, index, at, "metronome",
                                                 f"{unit}{'.' * dots}={value['per_minute']}", value, placement))
            elif tag == "wedge":
                part.directions.append(Direction(part.id, staff, index, at, "wedge", child.get("type", ""),
                                                 {"number": child.get("number", "1")}, placement))
            elif tag in ("segno", "coda"):
                part.directions.append(Direction(part.id, staff, index, at, tag, tag, {}, placement))
            elif tag == "pedal":
                part.directions.append(Direction(part.id, staff, index, at, "pedal", child.get("type", ""), {},
                                                 placement))
            elif tag == "rehearsal":
                part.directions.append(Direction(part.id, staff, index, at, "rehearsal", (child.text or "").strip(),
                                                 {}, placement))
    snd = el.find("sound")
    if snd is not None:
        _read_sound(part, index, staff, at, snd)


def _read_sound(part: Part, index: int, staff, at, snd) -> None:
    value = {k: v for k, v in snd.attrib.items() if k in ("tempo", "dynamics", "dacapo", "dalsegno", "fine",
                                                           "tocoda", "segno", "coda", "forward-repeat")}
    if value:
        part.directions.append(Direction(part.id, staff, index, at, "sound", "", value, ""))


def _read_harmony(part: Part, index: int, el, divisions, cursor) -> None:
    offset = _num(_text(el, "offset"), Fraction(0)) / divisions
    root_step = _text(el, "./root/root-step")
    alter = _num(_text(el, "./root/root-alter"), 0)
    root = (STEP[root_step.upper()] + int(round(float(alter)))) % 12 if root_step.upper() in STEP else None
    kind_el = el.find("kind")
    kind = (kind_el.text or "").strip() if kind_el is not None and kind_el.text else ""
    text = kind_el.get("text", "") if kind_el is not None else ""
    bass_step = _text(el, "./bass/bass-step")
    bass = (STEP[bass_step.upper()] + int(round(float(_num(_text(el, "./bass/bass-alter"), 0))))) % 12 \
        if bass_step.upper() in STEP else None
    name = ""
    if root_step:
        name = root_step.upper() + {1: "#", -1: "b", 2: "##", -2: "bb"}.get(int(round(float(alter))), "")
    if kind == "none":
        # N.C. (no chord): MuseScore and some exporters write a placeholder root C; ignore root so it reads "N.C."
        root, name, text = None, "", text or "N.C."
    part.harmonies.append(Harmony(part.id, index, max(Fraction(0), cursor + offset), root, (name + text).strip(),
                                  kind, bass))


def _read_barline(el) -> dict:
    out = {"location": el.get("location", "right"), "style": _text(el, "bar-style")}
    rep = el.find("repeat")
    if rep is not None:
        out["repeat"] = rep.get("direction", "")
        if rep.get("times"):
            out["times"] = _int(rep.get("times"))
    end = el.find("ending")
    if end is not None:
        out["ending"] = {"number": end.get("number", ""), "type": end.get("type", ""),
                         "text": (end.text or "").strip()}
    if el.find("fermata") is not None:
        out["fermata"] = True
    if el.find("segno") is not None:
        out["segno"] = True
    if el.find("coda") is not None:
        out["coda"] = True
    return out


def key_on_staff(measure: Measure, staff: int):
    """The key in force on one staff of a measure: its own <key number="N"> if one was read, else the part's."""
    return measure.staff_keys.get(staff, measure.key)


def sounding_fifths(fifths: int, chromatic: int = 0) -> int:
    """A written key signature as the sounding one for a part transposed by `chromatic` semitones (-6 to 5)."""
    return ((int(fifths) + 7 * int(chromatic)) + 6) % 12 - 6


def sounding(part: Part, pitch: int | None) -> int | None:
    """Written pitch to sounding pitch through the part's <transpose> (a tenor's octave-down treble clef)."""
    if pitch is None:
        return None
    return pitch + 12 * part.transpose_octave + part.transpose_chromatic


def fifths_name(fifths: int | None, mode: str = "major") -> str:
    """A key signature as a key name (C major, A minor, Bb major ...)."""
    if fifths is None:
        return ""
    majors = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"]
    minors = ["Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#", "G#", "D#", "A#"]
    i = max(-7, min(7, int(fifths))) + 7
    return f"{(minors if mode == 'minor' else majors)[i]} {'minor' if mode == 'minor' else 'major'}"


NAMES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")


def pitch_name(pitch: int | None) -> str:
    if pitch is None:
        return ""
    return f"{NAMES[pitch % 12]}{pitch // 12 - 1}"
