"""Optional part-preserving import for Free MIDI Studio rehearsal."""
from __future__ import annotations

from collections import defaultdict
from fractions import Fraction
import json
import math
import re
from xml.etree import ElementTree as ET

from . import midi_engine as ME
from . import omr_describe as OMR
from . import omr_musicxml as XML
from .midi_engine import MidiStudioError


def import_parts(data: bytes, *, ext: str, fallback_title: str) -> tuple[dict, dict]:
    """Keep the standard API envelope while bypassing arrangement role inference."""
    if data.startswith(b"MThd"):
        kind = "midi"
        session = ME.import_midi_to_session(data, fallback_title=fallback_title, practice=True)
        warnings = session.pop("practice_warnings", [])
    elif ext in (".mxl", ".xml", ".musicxml") or data.startswith(b"PK") or data.lstrip().startswith(b"<"):
        kind = "mxl" if data.startswith(b"PK") else "musicxml"
        session, warnings = _from_score(data, fallback_title)
    elif ext in (".json", ".elemusic-midi", ".elemusic-score"):
        doc = json.loads(data)
        if isinstance(doc, dict) and isinstance(doc.get("session"), dict):
            doc = doc["session"]
        if not isinstance(doc, dict) or not (doc.get("tracks") or doc.get("custom_parts")):
            raise MidiStudioError("Choose a Studio project with playable parts.")
        kind = "session"
        session = ME.normalize_session({**doc, "practice": True})
        warnings = []
    else:
        raise MidiStudioError("For part practice, choose a MIDI, MusicXML, MXL or Studio project file.")

    count = sum(len(track["notes"]) for track in [*session["tracks"].values(), *session["custom_parts"]])
    if not count:
        raise MidiStudioError("No playable notes found. Check the parts in your source score.")
    return session, {
        "kind": kind, "engine": "practice", "warnings": warnings,
        "bpm": session["bpm"], "meter": session["meter"], "key": session["key"],
        "bars": session["bars"], "total_notes": count,
        "custom_parts_count": len(session["custom_parts"]),
    }


_NAVIGATION = "Write out repeats and jumps in your notation app, then re-export the score for practice."
_TOO_LONG = "Select a shorter passage. Part practice supports up to 512 bars after repeats."


def _read_score(data: bytes) -> XML.Score:
    """Reject constructs that the ordinary, best-effort reader would silently simplify."""
    try:
        if data.startswith(b"PK"):
            data = XML.unpack_mxl(data, limit=25 * 1024 * 1024)
        if b"<!ENTITY" in data.replace(b"\x00", b""):
            raise MidiStudioError("Custom XML entities are not supported.")
        root = XML._strip_ns(ET.fromstring(data))
        if root.tag != "score-partwise":
            raise MidiStudioError("Export the score as partwise MusicXML for part practice.")
        if root.find(".//unpitched") is not None:
            raise MidiStudioError("Use MIDI for scores with unpitched percussion, or export just the pitched parts.")
        if root.find(".//measure-repeat") is not None:
            raise MidiStudioError(_NAVIGATION)
        # Constrain numeric input before the reader constructs exact fractions.
        for el in root.iter():
            if el.tag in {"duration", "divisions", "alter", "offset", "octave", "beats",
                          "beat-type", "staff", "staves", "fifths", "chromatic", "octave-change", "clef-octave-change"}:
                value = (el.text or "").strip()
                if el.tag == "beats" and re.fullmatch(r"\d{1,2}(?:\s*\+\s*\d{1,2}){1,4}", value):
                    continue
                if not re.fullmatch(r"[+-]?\d{1,8}(?:\.\d{1,6})?", value):
                    raise MidiStudioError("Check the timing and pitches in your MusicXML file.")
                if el.tag in {"duration", "divisions", "beat-type", "staff", "staves"} and Fraction(value) <= 0:
                    raise MidiStudioError("Durations, divisions, staff numbers and meter must be positive.")
                if el.tag == "alter" and Fraction(value).denominator != 1:
                    raise MidiStudioError("This MIDI player needs pitches in whole semitones.")
            if el.tag == "time" and (len(el.findall("beats")) != 1 or len(el.findall("beat-type")) != 1):
                raise MidiStudioError("For changing meters, export one time signature at a time for part practice.")
        for part in root.findall("part"):
            for measure in part.findall("measure"):
                for child in measure:
                    if child.tag in ("note", "forward"):
                        break
                    if child.tag == "barline" and child.get("location") is None:
                        child.set("location", "left")
            transposes = part.findall("./measure/attributes/transpose")
            if transposes and (transposes[0] not in part.findall("./measure[1]/attributes/transpose")
                               or len({(t.findtext("chromatic"), t.findtext("octave-change"))
                                       for t in transposes}) > 1
                               or any(t.get("number") or t.find("double") is not None for t in transposes)):
                raise MidiStudioError("Export this score at concert pitch to keep the instrument changes accurate.")
        note_count = sum(1 for _ in root.iterfind("./part/measure/note"))
        if note_count > 100_000:
            raise MidiStudioError("Choose a smaller score for part practice.")
        score = XML.parse_root(root)
        if sum(len(p.notes) for p in score.parts) != note_count:
            raise MidiStudioError("One or more notes have no readable pitch. Check the source score.")
        return score
    except MidiStudioError:
        raise
    except (ET.ParseError, ValueError, LookupError, ArithmeticError, TypeError) as exc:
        raise MidiStudioError("Could not read this MusicXML score. Check the file or export a fresh copy.") from exc


def _play_order(score: XML.Score) -> list[int]:
    """Expand simple repeat sections, including the common first / second ending pair."""
    if score.measure_count > 512:
        raise MidiStudioError(_TOO_LONG)
    if not score.measure_count or any(len(p.measures) != score.measure_count for p in score.parts):
        raise MidiStudioError("Check that all parts have the same number of measures.")
    repeats = defaultdict(list)
    for part in score.parts:
        for m in part.measures:
            for mark in m.barlines:
                if mark.get("segno") or mark.get("coda"):
                    raise MidiStudioError(_NAVIGATION)
                if not ("repeat" in mark or "ending" in mark):
                    continue
                if mark["location"] == "middle":
                    raise MidiStudioError(_NAVIGATION)
                # A forward sign printed on the preceding right barline starts
                # the next measure. A backward sign on a left barline ends the last.
                i = m.index
                if mark.get("repeat") == "forward" and mark["location"] == "right":
                    i += 1
                if mark.get("repeat") == "backward" and mark["location"] == "left":
                    i -= 1
                if not 0 <= i < score.measure_count:
                    raise MidiStudioError(_NAVIGATION)
                repeats[i].append(mark)
    order = []
    start = 0
    explicit_start = False
    first_ending = None
    for i in range(score.measure_count):
        bars = repeats[i]
        if any(b.get("repeat") == "forward" for b in bars):
            if explicit_start:
                raise MidiStudioError(_NAVIGATION)
            explicit_start, start = True, i
        endings = {b["ending"]["number"].strip() for b in bars
                   if b.get("ending", {}).get("type") == "start"}
        if endings == {"1"} and first_ending is None:
            first_ending = i
        elif endings and endings != {"2"}:
            raise MidiStudioError(_NAVIGATION)
        order.append(i)
        counts = {b.get("times", 2) for b in bars if b.get("repeat") == "backward"}
        if counts:
            if len(counts) != 1 or (count := counts.pop()) not in range(1, 17):
                raise MidiStudioError(_NAVIGATION)
            if first_ending is not None and count != 2:
                raise MidiStudioError(_NAVIGATION)
            stop = first_ending if first_ending is not None else i + 1
            if stop <= start:
                raise MidiStudioError(_NAVIGATION)
            if len(order) + (count - 1) * (stop - start) > 512:
                raise MidiStudioError(_TOO_LONG)
            order.extend(list(range(start, stop)) * (count - 1))
            start, explicit_start, first_ending = i + 1, False, None
    if explicit_start or first_ending is not None:
        raise MidiStudioError(_NAVIGATION)
    if len(order) > 512:
        raise MidiStudioError(_TOO_LONG)
    return order


def _tempo(score: XML.Score, warnings: list[str]) -> int:
    tempos = []
    marks = []
    for part in score.parts:
        for d in part.directions:
            if d.kind == "words":
                if OMR._match(d.text, OMR.JUMPS):
                    raise MidiStudioError(_NAVIGATION)
                _, suggested = OMR.tempo_word(d.text)
                if suggested:
                    marks.append((d.measure, d.onset, suggested))
            if d.kind in ("segno", "coda") or d.value.keys() & {
                "dacapo", "dalsegno", "tocoda", "fine", "forward-repeat", "segno", "coda",
            }:
                raise MidiStudioError(_NAVIGATION)
            value = d.value.get("tempo", d.value.get("quarter_bpm"))
            if value is not None:
                bpm = float(value)
                if not math.isfinite(bpm) or bpm <= 0:
                    raise MidiStudioError("Check the tempo marking in the source score.")
                tempos.append((d.measure, d.onset, d.kind != "sound", bpm))
    if not tempos:
        if marks:
            bpm = round(min(marks)[-1])
            warnings.append(f"Practice starts at {bpm} BPM based on the written tempo word.")
            return bpm
        warnings.append("No tempo marking found. Start at 100 BPM or choose your own tempo.")
        return 100
    bpm = min(tempos)[-1]
    result = min(260, max(36, round(bpm)))
    if any(t[-1] != result for t in tempos):
        warnings.append(f"Practice uses a steady {result} BPM. The original tempo markings are simplified.")
    return result


def _timeline(score: XML.Score, warnings: list[str]) -> tuple[str, list, int, dict | None]:
    order = _play_order(score)
    if len(order) != score.measure_count:
        warnings.append("Written repeats are expanded. Bar numbers follow playback order.")
    signatures = {m.time for p in score.parts for m in p.measures if m.time}
    if len(signatures) > 1:
        raise MidiStudioError("For changing meters, export one time signature at a time for part practice.")
    if not signatures:
        warnings.append("No time signature found. Practice uses 4/4.")
    beats, unit = next(iter(signatures), (4, 4))
    meter = f"{beats}/{unit}"
    if meter == "2/2":
        warnings.append("Cut time uses a 4/4 grid. Tempo is in quarter notes.")
        meter = "4/4"
    if meter not in ME.SUPPORTED_METERS:
        raise MidiStudioError("For this time signature, use ordinary import or export a supported meter.")
    bar = ME.meter_quarters_per_bar(meter)
    clock = Fraction(0)
    timeline = []
    partial = False
    # Some exporters emit a nominal whole-bar rest in silent parts during
    # the pickup. Only count actual entrances when sizing that partial bar.
    audible = {(n.part, n.measure) for p in score.parts for n in p.notes if not n.rest and not n.grace}
    for i in order:
        # One clock for the whole ensemble. A short/resting line must not advance early.
        measures = [p.measures[i] for p in score.parts]
        length = max(m.length for m in measures) or bar
        if i == 0 or any(m.implicit for m in measures):
            length = max((p.measures[i].length for p in score.parts if (p.id, i) in audible),
                         default=length) or bar
        if length < bar and i > 0 and i != score.measure_count - 1 and not any(m.implicit for m in measures):
            length = bar
        partial |= length != bar and i != score.measure_count - 1
        timeline.append((i, clock))
        clock += length
        if clock > 512 * bar:
            raise MidiStudioError(_TOO_LONG)
    # Only an explicit zero followed by consecutive printed numbers gives
    # an unambiguous offset. Never pad the actual performance with silent beats.
    pickup = None
    if (1 < len(timeline) <= 512 and order == list(range(score.measure_count))
            and 0 < timeline[1][1] < bar
            and all(m.number == str(m.index) for p in score.parts for m in p.measures)
            and all(t == timeline[1][1] + (i - 1) * bar for i, t in timeline[1:])
            and 0 < clock - timeline[-1][1] <= bar):
        pickup = {"meter": meter, "quarters": float(timeline[1][1]),
                  "bars": len(timeline) - 1, "end": float(clock)}
        warnings.append("Pickup before bar 1. Rehearsal loops use the printed bar numbers.")
    elif partial:
        warnings.append("Pickup or partial measures are kept. The MIDI bar grid starts on the first beat heard.")
    return meter, timeline, math.ceil(clock / bar), pickup


def _part_lines(part: XML.Part, timeline: list, warnings: list[str]) -> list[dict]:
    """Keep chords together and retain voice identity when one line changes staff."""
    by_measure = defaultdict(list)
    used_staves = defaultdict(set)
    split = set()
    has_chords = False
    for note in part.notes:
        if note.grace or note.cue:
            continue
        if note.duration <= 0 or note.onset < 0:
            raise MidiStudioError("Check for missing or invalid note durations in the source score.")
        if note.rest:
            continue
        by_measure[note.measure].append(note)
        used_staves[note.voice].add(note.staff)
        has_chords |= note.chord
    # Some exporters restart voice numbers at 1 on each staff. Overlapping
    # independent attacks distinguish this case from cross-staff writing.
    for notes in by_measure.values():
        active = {}
        for note in sorted(notes, key=lambda n: n.onset):
            if note.chord:
                continue
            previous = active.get(note.voice)
            if previous and previous.onset + previous.duration > note.onset:
                if previous.staff != note.staff:
                    split.add(note.voice)
                else:
                    has_chords = True
            active[note.voice] = note

    if has_chords:
        warnings.append("Chords stay together within their written voice.")

    streams = {}
    ties = {}
    loose_tie = False
    for index, start in timeline:
        for note in by_measure[index]:
            voice = note.voice
            key = (voice, note.staff if voice in split else None)
            lane = streams.setdefault(key, [])
            if len(streams) > 12:
                raise MidiStudioError("Choose up to 12 parts or voices in your notation app and export again.")
            pitch = XML.sounding(part, note.pitch)
            if pitch is None or not 0 <= pitch <= 127:
                raise MidiStudioError("One or more notes are outside the MIDI range. Check the score transposition.")
            onset = start + note.onset
            tie_key = (key, pitch)
            previous = ties.pop(tie_key, None)
            if note.tie_stop and previous and previous["raw_onset_q"] + previous["raw_dur_q"] == onset:
                event = previous
                event["raw_dur_q"] += note.duration
            else:
                loose_tie |= note.tie_stop or previous is not None
                event = {"midi": pitch, "raw_onset_q": onset, "raw_dur_q": note.duration, "raw_velocity": 88}
                lane.append(event)
                if len(lane) > 8000:
                    raise MidiStudioError("Choose a shorter passage with up to 8,000 notes per part.")
            if note.tie_start:
                ties[tie_key] = event
    if loose_tie or ties:
        warnings.append("A tie has no matching note. Check the entrance and ending in the guide.")

    result = []
    name = " ".join((part.name or part.abbreviation or part.instrument or part.id).split())
    for (voice, staff), events in streams.items():
        staves = [staff] if staff is not None else sorted(used_staves[voice])
        staff_text = "/".join(map(str, staves))
        label = f"Staff {staff_text} · Voice {voice}"
        if len(streams) == 1:
            display = name
        else:
            detail = label if part.staves > 1 or staff is not None else f"Voice {voice}"
            suffix = " · " + detail[:40]
            display = name[:64 - len(suffix)] + suffix
        result.append({
            "name": display, "source_label": f"{part.id[:24]} · {label[:64]} · {name[:64]}",
            "role": "counter", "patch": "piano", "pan": 0, "volume": 0.9, "notes": events,
        })
    return result


def _resolution(voices: list[dict], warnings: list[str]) -> int:
    """Keep tuplets exact on the MIDI tick grid when possible."""
    ppq = ME.PPQ_DEFAULT
    for voice in voices:
        for n in voice["notes"]:
            target = math.lcm(ppq, n["raw_onset_q"].denominator, n["raw_dur_q"].denominator)
            if target <= 32767:
                ppq = target
            else:
                warnings.append("Some timing values must round to the closest MIDI tick on export.")
                return ppq
    return ppq


def _from_score(data: bytes, title: str) -> tuple[dict, list[str]]:
    score = _read_score(data)
    warnings = []
    meter, timeline, bars, pickup = _timeline(score, warnings)
    bpm = _tempo(score, warnings)
    voices = []
    for part in score.parts:
        voices.extend(_part_lines(part, timeline, warnings))
        if len(voices) > 12:
            raise MidiStudioError("Choose up to 12 parts or voices in your notation app and export again.")
    if not voices:
        raise MidiStudioError("No playable pitched notes found. Check the source score.")
    if any(n.grace or n.cue for p in score.parts for n in p.notes):
        warnings.append("Grace and cue notes are omitted from the practice guide.")
    if len(voices) == 1:
        warnings.append("This score has one written line. Export separate voices to practice them independently.")
    elif len(voices) > len(score.parts):
        warnings.append("Preview each numbered voice and name your part before practicing.")
    names = set()
    for i, voice in enumerate(voices, 1):
        voice["id"] = f"part_{i}"
        base = ME._practice_label(voice["name"], 64) or f"Part {i}"
        name, index = base, 2
        while name.casefold() in names:
            name = f"{base[:58]} ({index})"
            index += 1
        voice["name"] = name
        names.add(name.casefold())

    first = score.parts[0]
    signature = first.measures[0].key
    key = "auto"
    if signature:
        fifths, mode = signature
        if first.transpose_chromatic:
            fifths = XML.sounding_fifths(fifths, first.transpose_chromatic)
        key = XML.fifths_name(fifths, mode)
    session = ME.normalize_session({
        "practice": True, "practice_ppq": _resolution(voices, warnings), "practice_pickup": pickup,
        "title": score.title or title, "composer": score.composer,
        "meter": meter, "key": key, "bpm": bpm, "bars": bars,
        "quantize": {"grid": "0", "strength": 0, "humanize": 0, "legato_lead": False},
        "tracks": {}, "custom_parts": voices,
    })
    return session, list(dict.fromkeys(warnings))
