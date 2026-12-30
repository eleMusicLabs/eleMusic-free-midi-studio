"""Public guest lessons paired with the skill practiced in Studio."""
from typing import NamedTuple


class Lesson(NamedTuple):
    path: str
    title: str
    prompt: str

    @property
    def url(self) -> str:
        return "https://eletheory.com/courses/" + self.path


CLASSROOM = "https://eletheory.com/schools"
ACADEMY_STUDIO = "https://eletheory.com/studio"
SCORES = ACADEMY_STUDIO + "/rehearsal"
TRANSCRIBE = ACADEMY_STUDIO + "/transcribe"
KIDS_GAMES = "https://elekids.org/practice"
PIANO = Lesson("piano/find-middle-c", "Find middle C", "Look for a pair of black keys. Try the white key just to their left.")
PULSE = Lesson("rhythm/steady-pulse", "Keep a steady beat", "Tap along with the bass. Can you keep the beat going through a pause?")
EAR = Lesson("intervals/direction", "Train your ear", "Listen to two notes. Can you tell which way the melody moves?")
STAFF = Lesson("reading/staff-steps", "Read notes on the staff", "Follow a melody from a line to the next space. Try the same step on the piano.")
TRIAD = Lesson("harmony/build-a-triad", "Build a three-note chord", "Play a chord one note at a time, then listen to all three notes together.")
PHRASE = Lesson("musicianship/shape-a-phrase", "Shape a musical phrase", "Listen for where the melody takes a breath. Try playing toward that point.")

# Use only known public pages. Never derive a destination from a file, query or share ID.
GUIDES = {
    "pdf-sheet-music-to-midi": STAFF,
    "sheet-music-photo-to-musicxml": STAFF,
    "online-midi-editor": TRIAD,
    "musicxml-viewer": STAFF,
    "choir-practice-tracks": EAR,
    "free-ringtone-maker": EAR,
    "practice-my-part": EAR,
    "learn-piano-online": PIANO,
    "minus-one-practice-track-maker": PULSE,
    "satb-vocal-part-isolator": EAR,
    "pdf-choir-and-ensemble-rehearsal": STAFF,
    "sheet-music-tempo-changer-and-looper": PULSE,
    "piano-hand-separation-and-wait-for-note": PIANO,
    "mp3-to-sheet-music": STAFF,
}

SONGS = {
    "ode-to-joy": PULSE,
    "twinkle-little-star": PHRASE,
    "mary-little-lamb": PULSE,
    "chopsticks-waltz": PULSE,
    "jingle-bells": PULSE,
    "frere-jacques": EAR,
    "au-clair-de-la-lune": TRIAD,
    "minuet-in-g": PULSE,
    "canon-in-d": EAR,
    "greensleeves-waltz": PULSE,
    "amazing-grace": PHRASE,
    "scarborough-fair": PHRASE,
    "brahms-lullaby": PHRASE,
    "gymnopedie-no-1": TRIAD,
    "korobeiniki-folk": PULSE,
    "fur-elise": PHRASE,
    "entertainer-rag": PULSE,
    "prelude-in-c": TRIAD,
    "moonlight-sonata": PULSE,
    "turkish-march": PULSE,
    "hall-of-mountain-king": PULSE,
    "boogie-blues-shuffle": PULSE,
    "neo-soul-rhodes": TRIAD,
    "synthwave-horizon": EAR,
}
