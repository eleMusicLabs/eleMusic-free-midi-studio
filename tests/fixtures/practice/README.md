# Rehearsal test scores

These short, original exercises are fixtures for the MIT-licensed Studio tests.

- `choir.pdf` comes from `shared.musicxml` via musicxml2ly and LilyPond. The two staves include voice crossings, a unison and a stemless ending. `choir-scan.pdf` is a grayscale 144 dpi rendering. `expected.json` contains the 96 reference notes by voice.
- `paired.ly` and `four.ly` contain the same 48 notes in 3/4 on two shared or four named staves. LilyPond produced the PDFs. The corresponding image-only files use 144 dpi and 200 dpi respectively. The reference pitches are in `test_practice_pdf.py`.
- `tenor.ly` changes the four-staff exercise to use an octave-down tenor treble clef. `tenor-scan.pdf` is a grayscale 200 dpi simulation with the octave numeral touching the clef. Rebuild from `lilypond -dno-point-and-click tenor.ly` and `gs -q -dSAFER -dBATCH -dNOPAUSE -sDEVICE=pdfimage8 -r200 -sOutputFile=tenor-scan.pdf tenor.pdf`.

The image-only files simulate scans. They do not measure accuracy on photographed pages or on scores from other publishers.

The 200 dpi grayscale exercises in `tie.ly`, `rhythm.ly`, `partial.ly` and `tempo.ly` isolate a shared-staff tie, a dotted pulse in one voice, a one-quarter pickup and a printed metronome marking. They use the same LilyPond and Ghostscript commands as the tenor scan, with each exercise's filename. The additional `partial-144-scan.pdf` uses `partial.ly` at 144 dpi to exercise recovery of an unreadable upper clef. The `tempo-300-scan.pdf` fixture uses `tempo.ly` at 300 dpi to check the same metronome mark at higher resolution.
