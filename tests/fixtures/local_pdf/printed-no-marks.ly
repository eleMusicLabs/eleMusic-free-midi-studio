\version "2.24.4"
\header { title = "An unmarked study" tagline = ##f }
\paper { #(set-paper-size "a5") }
\score {
  \new Staff { \key c \major \time 3/4
    \mark \markup { \box "A" } c'4^\markup { "76" } e'4 d'4 |
    e'4 fis'4 g'4 | a'4 c''4 f'4 | g'4 b'4 c''4 | }
  \layout { }
}
