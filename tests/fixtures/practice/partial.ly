\version "2.24.0"
\header { title = "Rehearsal in three" tagline = ##f }
\paper { indent = 2\cm ragged-last = ##f }
\score { \new ChoirStaff <<
\new Staff { \clef treble \time 3/4 \partial 4 << { \voiceOne e'4 | g'4 a'4 b'4 | c''4 b'4 a'4 | g'4 f'4 g'4 | a'4 g'4 f'4 | } \\ { \voiceTwo c'4 | e'4 f'4 g'4 | a'4 g'4 f'4 | a'4 a'4 g'4 | f'4 e'4 d'4 | } >> }
\new Staff { \clef bass \time 3/4 \partial 4 << { \voiceOne c'4 | g4 c'4 b4 | a4 b4 c'4 | b4 a4 b4 | c'4 b4 a4 | } \\ { \voiceTwo g4 | c4 d4 e4 | f4 e4 d4 | e4 f4 g4 | f4 e4 d4 | } >> }
 >> }
