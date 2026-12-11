\version "2.24.4"
\header { title = "Written harmony" tagline = ##f }
\paper { #(set-paper-size "a5") }
\score {
  <<
    \new ChordNames { \chordmode { c2 d4:m e2:m g4 a2:m f4 g2:7 c4 } }
    \new Staff { \key c \major \time 3/4 \tempo 4=76
      c'4 e'4 d'4 | e'4 fis'4 g'4 | a'4 c''4 f'4 | g'4 b'4 c''4 | }
  >>
  \layout { }
}
