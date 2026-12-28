"""Teaching notes for the short arrangements included in Free MIDI Studio."""
from typing import NamedTuple


class Lesson(NamedTuple):
    focus: str
    listen: str
    exercise: str


LESSONS = {
    "ode-to-joy": Lesson(
        "Keep the pulse through a phrase ending",
        "Follow the bass while you hum the lead. Notice how the beat continues when the melody holds a note.",
        "Loop bars 3 to 5. Count through the end of bar 4 and play straight into the next phrase without a pause.",
    ),
    "twinkle-little-star": Lesson(
        "Recognize a returning phrase",
        "Compare the first four bars with the last four. Follow the lead first, then listen for the chords underneath.",
        "Loop the middle four bars. When you can hear the opening coming back, turn off the loop and play the return from memory.",
    ),
    "mary-little-lamb": Lesson(
        "Coordinate a moving melody with a steady bass",
        "Select Bass and tap each entrance on your knee. Keep tapping as you bring back the lead.",
        "Play the melody with the bass alone as your guide. If you lose the beat, count one full bar before coming back in.",
    ),
    "chopsticks-waltz": Lesson(
        "Balance paired notes in a waltz",
        "Listen to the lead in isolation. Watch for notes that start together and check whether you hear a single clean attack.",
        "Play the paired notes slowly. Give the first beat a little weight and keep the other two beats light, even when your hands move apart.",
    ),
    "jingle-bells": Lesson(
        "Play repeated notes cleanly",
        "Follow the lead through the chorus. Notice where repeated notes need a fresh attack and where a longer note should ring.",
        "Loop the first two bars at 75% speed. Let the key come back up between attacks, then add the bass and chords without shortening the long notes.",
    ),
    "frere-jacques": Lesson(
        "Play an echo without losing time",
        "Listen for the short phrases that repeat. Tap the bass pulse while you wait for each echo.",
        "Take turns with a partner. One person plays the first phrase and the other answers at the same speed and volume. Switch roles on the next pass.",
    ),
    "au-clair-de-la-lune": Lesson(
        "Connect the tune over changing chords",
        "Select the chords and hum the tune. Notice where a change in the harmony gives you a cue to move.",
        "Play the lead softly over the chords. Choose one place to breathe at the end of a phrase and keep the line connected up to that point.",
    ),
    "minuet-in-g": Lesson(
        "Keep a dance pulse in three",
        "Listen to the bass and count three light steps per bar. Keep counting when the bass note lasts more than one beat.",
        "Play the lead over the bass. Make the first beat easy to hear without slowing down before it. Loop across the bar line that feels least steady.",
    ),
    "canon-in-d": Lesson(
        "Hear the melody above a busy string part",
        "Compare the lead with Counter / Strings. Follow one line through all four bars, then listen to both and keep your attention on the slower one.",
        "Mute the lead with Without me. Play its long notes over the moving strings, counting the smaller pulses so each change arrives on time.",
    ),
    "greensleeves-waltz": Lesson(
        "Feel two large beats in 6/8",
        "Count six even subdivisions through each bar. Tap a stronger pulse on counts one and four while you follow the bass.",
        "Play the lead while tapping only the two large beats. If the rhythm starts to sound like three equal pairs, go back to counting two groups of three.",
    ),
    "amazing-grace": Lesson(
        "Sustain a hymn tune through the accompaniment",
        "Hum the lead while the chords play. Listen for a chord change that happens before you need to take another breath.",
        "Select the lead and choose Without me. Carry the tune over the other two tracks, giving each long note its full value before you breathe.",
    ),
    "scarborough-fair": Lesson(
        "Shape a long line at a steady tempo",
        "Follow the lead and mark one high point in the phrase. Listen again with the bass and chords to hear how the harmony supports it.",
        "Play a little more firmly as you approach that point, then ease back. Keep counting in three so the change in volume leaves the tempo steady.",
    ),
    "brahms-lullaby": Lesson(
        "Keep the bass soft under a singing line",
        "Listen to the two parts separately. Notice which bass entrances fall under a note the lead is already holding.",
        "Start with a very quiet left hand. Hum the tune over it, then play both parts and check that the melody remains easy to follow.",
    ),
    "gymnopedie-no-1": Lesson(
        "Leave space between the bass and chords",
        "Select the lead and choose Without me. Count the three beats while you listen to the low notes and the answering chords.",
        "Keep the accompaniment at its original pace. Play the melody over it and listen for smooth releases at the ends of the long notes.",
    ),
    "korobeiniki-folk": Lesson(
        "Keep a fast dance steady through a turn",
        "Listen to the lead at 75% speed. Pick the quickest change of direction and check how the bass moves underneath it.",
        "Loop the bar before that turn and the bar containing it. Raise the tempo by five BPM after two even passes, stopping at the original pace.",
    ),
    "fur-elise": Lesson(
        "Pass a phrase between the hands",
        "Watch the lead and bass in Full score. Look for the moment when the bass enters after the opening figure.",
        "Start one bar before that entrance. Practice the transition with the left hand ready in advance, then listen for a gap or a sudden accent at the handoff.",
    ),
    "entertainer-rag": Lesson(
        "Place syncopation against a steady left hand",
        "Tap the bass pulse and speak the rhythm of the lead. Notice the attacks that land between your taps.",
        "Loop two bars. Keep the bass even while you play the offbeats lightly. Check the next downbeat with All parts before increasing speed.",
    ),
    "prelude-in-c": Lesson(
        "Keep broken chords even across bar lines",
        "Follow the lead in the first two bars. Listen for an uneven gap where the pattern starts again over a different bass.",
        "Loop those bars at a slower tempo. Prepare the next hand shape before the change, then move the loop forward one bar and repeat.",
    ),
    "moonlight-sonata": Lesson(
        "Count four groups of three in 12/8",
        "Tap four slow beats per bar. Count three smaller pulses under each tap, then listen to how the lead and chords sit against the bass.",
        "Loop the first two bars. Keep counting the small pulses during held notes and aim for a quiet, even sound as each group begins.",
    ),
    "turkish-march": Lesson(
        "Land on the downbeat after a quick figure",
        "Count two beats per bar with the bass. Follow the lead and listen for the short notes that carry you into the next downbeat.",
        "Loop across that downbeat and play the quick notes lightly. Let the bass confirm where you land before you try a faster pass.",
    ),
    "hall-of-mountain-king": Lesson(
        "Build speed without rushing a repeated figure",
        "Listen to the lead at a slower pace. Choose a short figure you recognize when it returns and keep tapping the bass pulse.",
        "Play two bars twice at the same speed. Increase the BPM between passes. If the ending runs ahead of the bass, return to your last steady tempo.",
    ),
    "boogie-blues-shuffle": Lesson(
        "Lock the bass to the drums",
        "Focus on the bass and listen for its attacks against the drum part. Tap the beat while the lead plays across it.",
        "Select Bass and switch to Without me. Play the missing line with the drums and lead. Compare your timing with All parts before repeating.",
    ),
    "neo-soul-rhodes": Lesson(
        "Place chords around the drum groove",
        "Compare the chords with the bass and percussion over all four bars. Listen for the space between one chord release and the next attack.",
        "Mute the chords and play them yourself. Shorten one release, then lengthen it on the next pass. Keep the attack in the same place and listen to the difference.",
    ),
    "synthwave-horizon": Lesson(
        "Follow a counterline through a five-part mix",
        "Pick Counter / Strings in Your part. Start with My part only, then bring back the drums, bass, chords and lead with My part louder.",
        "Loop all four bars. Follow the counterline through the return to bar 1, then switch to All parts and check whether you can still tap its rhythm.",
    ),
}
