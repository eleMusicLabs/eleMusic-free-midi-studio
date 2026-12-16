# Rehearsal test scores

These short, original exercises are fixtures for the MIT-licensed Studio tests.

- `choir.pdf` comes from `shared.musicxml` via musicxml2ly and LilyPond. The two staves include voice crossings, a unison and a stemless ending. `choir-scan.pdf` is a grayscale 144 dpi rendering. `expected.json` contains the 96 reference notes by voice.
- `paired.ly` and `four.ly` contain the same 48 notes in 3/4 on two shared or four named staves. LilyPond produced the PDFs. The corresponding image-only files use 144 dpi and 200 dpi respectively. The reference pitches are in `test_practice_pdf.py`.

The image-only files simulate scans. They do not measure accuracy on photographed pages or on scores from other publishers.
