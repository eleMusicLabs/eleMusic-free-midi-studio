\version "2.24.0"
\header { title = "Rehearsal in three" tagline = ##f }
\paper { indent = 2\cm ragged-last = ##f }
\score { \new ChoirStaff <<
\new Staff \with { instrumentName = "Soprano" } { \clef treble \time 3/4 \tempo 4 = 72 g'4 a'4 b'4 | c''4 b'4 a'4 | g'4 f'4 g'4 | a'4 g'4 f'4 | }
\new Staff \with { instrumentName = "Alto" } { \clef treble \time 3/4 e'4 f'4 g'4 | a'4 g'4 f'4 | a'4 a'4 g'4 | f'4 e'4 d'4 | }
\new Staff \with { instrumentName = "Tenor" } { \clef bass \time 3/4 g4 c'4 b4 | a4 b4 c'4 | b4 a4 b4 | c'4 b4 a4 | }
\new Staff \with { instrumentName = "Bass" } { \clef bass \time 3/4 c4 d4 e4 | f4 e4 d4 | e4 f4 g4 | f4 e4 d4 | }
 >> }
