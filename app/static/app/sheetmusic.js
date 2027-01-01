/* EleSheetLive 1.0 - Real-Time Double-Bar Piano Grand Staff Engraving, Interactive Score Editor,
   60fps Playback Note Highlighter, and Multi-Page Vector PDF / MusicXML 4.0 / SVG / PNG Exporter.
   Built on VexFlow 4.2.5 Bravura SMuFL vector outlines (MIT + SIL OFL 1.1). Zero external calls. */

(function (root) {
  "use strict";

  var TPQ = 24;

  /* Circle of fifths and diatonic step alterations (C=0, D=1, E=2, F=3, G=4, A=5, B=6) */
  var STEP_NAMES = ["c", "d", "e", "f", "g", "a", "b"];
  var STEP_UPPERS = ["C", "D", "E", "F", "G", "A", "B"];
  var STEP_BASE_PC = [0, 2, 4, 5, 7, 9, 11];

  var KEY_INFO = {
    C:     { vf: "C",   fifths: 0,  minor: false, rel: "C",  label: "C Major",       alters: [0, 0, 0, 0, 0, 0, 0], flats: false },
    G:     { vf: "G",   fifths: 1,  minor: false, rel: "G",  label: "G Major",       alters: [0, 0, 0, 1, 0, 0, 0], flats: false },
    D:     { vf: "D",   fifths: 2,  minor: false, rel: "D",  label: "D Major",       alters: [1, 0, 0, 1, 0, 0, 0], flats: false },
    A:     { vf: "A",   fifths: 3,  minor: false, rel: "A",  label: "A Major",       alters: [1, 0, 0, 1, 1, 0, 0], flats: false },
    E:     { vf: "E",   fifths: 4,  minor: false, rel: "E",  label: "E Major",       alters: [1, 1, 0, 1, 1, 0, 0], flats: false },
    B:     { vf: "B",   fifths: 5,  minor: false, rel: "B",  label: "B Major",       alters: [1, 1, 0, 1, 1, 1, 0], flats: false },
    "F#":  { vf: "F#",  fifths: 6,  minor: false, rel: "F#", label: "F# Major",      alters: [1, 1, 1, 1, 1, 1, 0], flats: false },
    "C#":  { vf: "C#",  fifths: 7,  minor: false, rel: "C#", label: "C# Major",      alters: [1, 1, 1, 1, 1, 1, 1], flats: false },
    Gb:    { vf: "Gb",  fifths: -6, minor: false, rel: "Gb", label: "Gb Major",      alters: [-1, -1, -1, 0, -1, -1, -1], flats: true },
    Cb:    { vf: "Cb",  fifths: -7, minor: false, rel: "Cb", label: "Cb Major",      alters: [-1, -1, -1, -1, -1, -1, -1], flats: true },
    Db:    { vf: "Db",  fifths: -5, minor: false, rel: "Db", label: "Db Major",      alters: [0, -1, -1, 0, -1, -1, -1], flats: true },
    Ab:    { vf: "Ab",  fifths: -4, minor: false, rel: "Ab", label: "Ab Major",      alters: [0, -1, -1, 0, 0, -1, -1], flats: true },
    Eb:    { vf: "Eb",  fifths: -3, minor: false, rel: "Eb", label: "Eb Major",      alters: [0, 0, -1, 0, 0, -1, -1], flats: true },
    Bb:    { vf: "Bb",  fifths: -2, minor: false, rel: "Bb", label: "Bb Major",      alters: [0, 0, -1, 0, 0, 0, -1], flats: true },
    F:     { vf: "F",   fifths: -1, minor: false, rel: "F",  label: "F Major",       alters: [0, 0, 0, 0, 0, 0, -1], flats: true },
    Am:    { vf: "Am",  fifths: 0,  minor: true,  tonicPc: 9,  leadStep: 4, leadAlt: 1, label: "A Minor",   alters: [0, 0, 0, 0, 0, 0, 0], flats: false },
    Em:    { vf: "Em",  fifths: 1,  minor: true,  tonicPc: 4,  leadStep: 1, leadAlt: 1, label: "E Minor",   alters: [0, 0, 0, 1, 0, 0, 0], flats: false },
    Bm:    { vf: "Bm",  fifths: 2,  minor: true,  tonicPc: 11, leadStep: 5, leadAlt: 1, label: "B Minor",   alters: [1, 0, 0, 1, 0, 0, 0], flats: false },
    "F#m": { vf: "F#m", fifths: 3,  minor: true,  tonicPc: 6,  leadStep: 2, leadAlt: 1, label: "F# Minor",  alters: [1, 0, 0, 1, 1, 0, 0], flats: false },
    "C#m": { vf: "C#m", fifths: 4,  minor: true,  tonicPc: 1,  leadStep: 6, leadAlt: 1, label: "C# Minor",  alters: [1, 1, 0, 1, 1, 0, 0], flats: false },
    "G#m": { vf: "G#m", fifths: 5,  minor: true,  tonicPc: 8,  leadStep: 3, leadAlt: 2, label: "G# Minor",  alters: [1, 1, 0, 1, 1, 1, 0], flats: false },
    "D#m": { vf: "D#m", fifths: 6,  minor: true,  tonicPc: 3,  leadStep: 1, leadAlt: 2, label: "D# Minor",  alters: [1, 1, 1, 1, 1, 1, 0], flats: false },
    "A#m": { vf: "A#m", fifths: 7,  minor: true,  tonicPc: 10, leadStep: 5, leadAlt: 2, label: "A# Minor",  alters: [1, 1, 1, 1, 1, 1, 1], flats: false },
    Abm:   { vf: "Abm", fifths: -7, minor: true,  tonicPc: 8,  leadStep: 4, leadAlt: 0, label: "Ab Minor",  alters: [-1, -1, -1, -1, -1, -1, -1], flats: true },
    Ebm:   { vf: "Ebm", fifths: -6, minor: true,  tonicPc: 3,  leadStep: 1, leadAlt: 0, label: "Eb Minor",  alters: [0, -1, -1, 0, -1, -1, -1], flats: true },
    Bbm:   { vf: "Bbm", fifths: -5, minor: true,  tonicPc: 10, leadStep: 5, leadAlt: 0, label: "Bb Minor",  alters: [0, -1, -1, 0, -1, -1, -1], flats: true },
    Fm:    { vf: "Fm",  fifths: -4, minor: true,  tonicPc: 5,  leadStep: 2, leadAlt: 0, label: "F Minor",   alters: [0, -1, -1, 0, 0, -1, -1], flats: true },
    Cm:    { vf: "Cm",  fifths: -3, minor: true,  tonicPc: 0,  leadStep: 6, leadAlt: 0, label: "C Minor",   alters: [0, 0, -1, 0, 0, -1, -1], flats: true },
    Gm:    { vf: "Gm",  fifths: -2, minor: true,  tonicPc: 7,  leadStep: 3, leadAlt: 1, label: "G Minor",   alters: [0, 0, -1, 0, 0, 0, -1], flats: true },
    Dm:    { vf: "Dm",  fifths: -1, minor: true,  tonicPc: 2,  leadStep: 0, leadAlt: 1, label: "D Minor",   alters: [0, 0, 0, 0, 0, 0, -1], flats: true },
    pent:  { vf: "C",   fifths: 0,  minor: false, rel: "C",  label: "C Pentatonic",  alters: [0, 0, 0, 0, 0, 0, 0], flats: false }
  };

  var KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  var AUTO_MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  var AUTO_MINOR_KEYS = ["Am", "Bbm", "Bm", "Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m"];
  var MINOR_PCS = [9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8];

  /* Binary and single-dotted atoms in TPQ=24 */
  var ATOM_TABLE = [
    { ticks: 144, vfDur: "w",  dots: 1, xmlType: "whole",   beams: 0 },
    { ticks: 96,  vfDur: "w",  dots: 0, xmlType: "whole",   beams: 0 },
    { ticks: 72,  vfDur: "h",  dots: 1, xmlType: "half",    beams: 0 },
    { ticks: 48,  vfDur: "h",  dots: 0, xmlType: "half",    beams: 0 },
    { ticks: 36,  vfDur: "q",  dots: 1, xmlType: "quarter", beams: 0 },
    { ticks: 24,  vfDur: "q",  dots: 0, xmlType: "quarter", beams: 0 },
    { ticks: 18,  vfDur: "8",  dots: 1, xmlType: "eighth",  beams: 1 },
    { ticks: 12,  vfDur: "8",  dots: 0, xmlType: "eighth",  beams: 1 },
    { ticks: 9,   vfDur: "16", dots: 1, xmlType: "16th",    beams: 2 },
    { ticks: 6,   vfDur: "16", dots: 0, xmlType: "16th",    beams: 2 },
    { ticks: 3,   vfDur: "32", dots: 0, xmlType: "32nd",    beams: 3 }
  ];

  var THEMES = {
    ivory: {
      paper: "#fbf9f3",
      paperBorder: "#dfd8c8",
      ink: "#14181f",
      mutedInk: "#525866",
      barNumInk: "#666c78",
      chordInk: "#1d4f7a",
      sectionBg: "#efe9da",
      sectionBorder: "#9c8759",
      sectionInk: "#2c2416",
      lyricInk: "#2b303a",
      activeFill: "#d97706",
      activeGlow: "rgba(245, 158, 11, 0.28)",
      liveFill: "#0d9488",
      liveGlow: "rgba(13, 148, 136, 0.28)",
      selectedRing: "#2563eb",
      hoverRing: "rgba(37, 99, 235, 0.45)",
      playhead: "#d97706",
      playheadSoft: "rgba(217, 119, 6, 0.14)",
      scrubStrip: "rgba(20, 24, 31, 0.035)"
    },
    dark: {
      paper: "#0b1016",
      paperBorder: "#1f2b37",
      ink: "#e6edf5",
      mutedInk: "#94a3b8",
      barNumInk: "#7f91a5",
      chordInk: "#9ec2f6",
      sectionBg: "rgba(143, 193, 181, 0.18)",
      sectionBorder: "#8fc1b5",
      sectionInk: "#b8ece0",
      lyricInk: "#cbd5e1",
      activeFill: "#f5d061",
      activeGlow: "rgba(245, 208, 97, 0.28)",
      liveFill: "#8fc1b5",
      liveGlow: "rgba(143, 193, 181, 0.30)",
      selectedRing: "#60a5fa",
      hoverRing: "rgba(96, 165, 250, 0.45)",
      playhead: "#f5d061",
      playheadSoft: "rgba(245, 208, 97, 0.14)",
      scrubStrip: "rgba(255, 255, 255, 0.03)"
    }
  };

  function getVexFlow() {
    if (root && root.Vex && root.Vex.Flow) { return root.Vex.Flow; }
    if (typeof Vex !== "undefined" && Vex && Vex.Flow) { return Vex.Flow; }
    return null;
  }

  function parseMeterInfo(meterStr) {
    var clean = String(meterStr || "4/4").split("-")[0];
    var parts = clean.split("/");
    var num = Math.max(1, Number(parts[0] || 4));
    var den = Math.max(1, Number(parts[1] || 4));
    var qPerBar = num * (4 / den);
    var barTicks = Math.round(qPerBar * TPQ);
    var compound = den === 8 && (num % 3 === 0);
    var beatTicks = compound ? 36 : Math.round((4 / den) * TPQ);
    return {
      str: num + "/" + den,
      num: num,
      den: den,
      qPerBar: qPerBar,
      barTicks: barTicks,
      compound: compound,
      beatTicks: beatTicks
    };
  }

  function italianTempoForBpm(bpm, customLabel) {
    if (customLabel && customLabel !== "auto") { return customLabel; }
    var b = Number(bpm) || 120;
    if (b <= 52) { return "Largo"; }
    if (b <= 65) { return "Larghetto"; }
    if (b <= 75) { return "Adagio"; }
    if (b <= 97) { return "Andante"; }
    if (b <= 109) { return "Moderato"; }
    if (b <= 119) { return "Allegretto"; }
    if (b <= 155) { return "Allegro"; }
    if (b <= 175) { return "Vivace"; }
    return "Presto";
  }

  function detectKeyFromNotes(notesList, chosenScale) {
    if (chosenScale && chosenScale !== "auto" && KEY_INFO[chosenScale]) {
      return KEY_INFO[chosenScale];
    }
    if (!notesList || !notesList.length) {
      return KEY_INFO.C;
    }
    var hist = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < notesList.length; i++) {
      var n = notesList[i];
      var pc = ((Math.round(Number(n.midi) || 60) % 12) + 12) % 12;
      var w = Math.max(0.125, Number(n.dur_q || 0.25));
      if (Math.abs((Number(n.onset_q) || 0) % 1) < 0.05) { w *= 1.25; }
      hist[pc] += w;
    }
    var bestKey = "C";
    var bestScore = -1e9;
    for (var r = 0; r < 12; r++) {
      var majScore = 0;
      for (var k = 0; k < 12; k++) {
        majScore += hist[(r + k) % 12] * KS_MAJOR[k];
      }
      if (r === 0) { majScore += 0.05; }
      if (majScore > bestScore) {
        bestScore = majScore;
        bestKey = AUTO_MAJOR_KEYS[r];
      }
      var mr = MINOR_PCS[r];
      var minScore = 0;
      for (var m = 0; m < 12; m++) {
        minScore += hist[(mr + m) % 12] * KS_MINOR[m];
      }
      if (minScore > bestScore + 0.15) {
        bestScore = minScore;
        bestKey = AUTO_MINOR_KEYS[r];
      }
    }
    return KEY_INFO[bestKey] || KEY_INFO.C;
  }

  function spellMidiPitch(midiVal, keyInfo, barState, accPref) {
    var m = Math.max(21, Math.min(108, Math.round(Number(midiVal) || 60)));
    var pc = ((m % 12) + 12) % 12;
    var baseOct = Math.floor(m / 12) - 1;
    var step = 0;
    var alter = 0;
    var oct = baseOct;

    /* 1. Check if pitch class belongs directly to the active key signature's 7 diatonic degrees */
    var matchedDiatonic = false;
    for (var s = 0; s < 7; s++) {
      var kAlt = keyInfo.alters[s];
      var kPc = ((STEP_BASE_PC[s] + kAlt) % 12 + 12) % 12;
      if (kPc === pc && !accPref) {
        step = s;
        alter = kAlt;
        if (s === 6 && kAlt === -1 && pc === 10) { oct = baseOct; }
        if (s === 0 && kAlt === 1 && pc === 1) { oct = baseOct; }
        if (s === 6 && kAlt === 1 && pc === 0) { oct = baseOct - 1; }
        if (s === 0 && kAlt === -1 && pc === 11) { oct = baseOct + 1; }
        matchedDiatonic = true;
        break;
      }
    }

    /* 2. Minor-key raised 7th leading tone (e.g. G# in Am, F# in Gm, C# in Dm, B natural in Cm) */
    if (!matchedDiatonic && !accPref && keyInfo.minor && keyInfo.leadStep !== undefined) {
      var ls = keyInfo.leadStep;
      var la = keyInfo.leadAlt;
      var lPc = ((STEP_BASE_PC[ls] + la) % 12 + 12) % 12;
      if (lPc === pc) {
        step = ls;
        alter = la;
        matchedDiatonic = true;
      }
    }

    /* 3. Explicit user accidental preference or sharp/flat fallback */
    if (!matchedDiatonic) {
      var preferFlat = accPref === "b" ? true : (accPref === "#" ? false : Boolean(keyInfo.flats));
      var sharpMap = [
        { s: 0, a: 0 }, { s: 0, a: 1 }, { s: 1, a: 0 }, { s: 1, a: 1 },
        { s: 2, a: 0 }, { s: 3, a: 0 }, { s: 3, a: 1 }, { s: 4, a: 0 },
        { s: 4, a: 1 }, { s: 5, a: 0 }, { s: 5, a: 1 }, { s: 6, a: 0 }
      ];
      var flatMap = [
        { s: 0, a: 0 }, { s: 1, a: -1 }, { s: 1, a: 0 }, { s: 2, a: -1 },
        { s: 2, a: 0 }, { s: 3, a: 0 }, { s: 4, a: -1 }, { s: 4, a: 0 },
        { s: 5, a: -1 }, { s: 5, a: 0 }, { s: 6, a: -1 }, { s: 6, a: 0 }
      ];
      var picked = preferFlat ? flatMap[pc] : sharpMap[pc];
      step = picked.s;
      alter = picked.a;
    }

    var accSuffix = alter === 2 ? "##" : (alter === 1 ? "#" : (alter === -1 ? "b" : (alter === -2 ? "bb" : "")));
    var vfKey = STEP_NAMES[step] + accSuffix + "/" + oct;
    var stepOctKey = STEP_NAMES[step] + "/" + oct;
    var expectedAlter = barState[stepOctKey] !== undefined ? barState[stepOctKey] : keyInfo.alters[step];
    var displayAcc = null;
    if (alter !== expectedAlter) {
      displayAcc = alter === 0 ? "n" : (alter === 2 ? "##" : (alter === 1 ? "#" : (alter === -1 ? "b" : "bb")));
      barState[stepOctKey] = alter;
    }

    return {
      midi: m,
      step: step,
      stepUpper: STEP_UPPERS[step],
      alter: alter,
      octave: oct,
      vfKey: vfKey,
      displayAcc: displayAcc
    };
  }

  /* Map Grand Staff Y coordinate to exact MIDI pitch using active key signature or accidental override */
  function staffLineToMidi(clefName, staffLineFloat, keyInfo, accOverride) {
    var halfSteps = Math.round(staffLineFloat * 2);
    /* Treble line 0 = F5 (diatonic 38); Bass line 0 = A3 (diatonic 26) */
    var diatonicIdx = (clefName === "bass" ? 26 : 38) - halfSteps;
    diatonicIdx = Math.max(5, Math.min(56, diatonicIdx));
    var oct = Math.floor(diatonicIdx / 7);
    var step = ((diatonicIdx % 7) + 7) % 7;
    var alter = keyInfo ? (keyInfo.alters[step] || 0) : 0;
    if (accOverride === "#") { alter = 1; }
    else if (accOverride === "b") { alter = -1; }
    else if (accOverride === "n") { alter = 0; }
    var midi = (oct + 1) * 12 + STEP_BASE_PC[step] + alter;
    return Math.max(21, Math.min(108, midi));
  }

  /* Step a MIDI pitch up or down diatonically along the active key signature */
  function stepMidiDiatonic(curMidi, deltaSteps, keyInfo) {
    if (!deltaSteps) { return curMidi; }
    var scalePcs = [];
    for (var s = 0; s < 7; s++) {
      scalePcs.push(((STEP_BASE_PC[s] + (keyInfo ? keyInfo.alters[s] : 0)) % 12 + 12) % 12);
    }
    var ladder = [];
    for (var m = 21; m <= 108; m++) {
      if (scalePcs.indexOf(m % 12) >= 0) { ladder.push(m); }
    }
    var bestIdx = 0;
    var bestDist = 999;
    for (var i = 0; i < ladder.length; i++) {
      var d = Math.abs(ladder[i] - curMidi);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    var nextIdx = Math.max(0, Math.min(ladder.length - 1, bestIdx + deltaSteps));
    return ladder[nextIdx];
  }

  /* Smart context-aware Treble / Bass staff assignment for Piano Grand Staff */
  function assignNotesToGrandStaff(rawItems) {
    /* Group notes sharing nearly identical onset into simultaneous clusters */
    var sorted = rawItems.slice().sort(function (a, b) {
      return a.startTick - b.startTick || a.midi - b.midi;
    });
    var i = 0;
    while (i < sorted.length) {
      var j = i + 1;
      while (j < sorted.length && Math.abs(sorted[j].startTick - sorted[i].startTick) <= 2) {
        j++;
      }
      var cluster = sorted.slice(i, j);
      assignClusterStaves(cluster);
      i = j;
    }
    return sorted;
  }

  function assignClusterStaves(cluster) {
    /* First respect explicit staffPref / staffOverride or unambiguous track roles */
    var undecided = [];
    for (var i = 0; i < cluster.length; i++) {
      var it = cluster[i];
      if (it.staffPref === "treble" || it.staffPref === "bass") {
        it.staff = it.staffPref;
      } else if (it.noteRef && (it.noteRef.staffOverride === "treble" || it.noteRef.staffOverride === "bass" || it.noteRef.staff === "treble" || it.noteRef.staff === "bass")) {
        it.staff = it.noteRef.staffOverride || it.noteRef.staff;
      } else if (it.role === "bass" && it.midi <= 64) {
        it.staff = "bass";
      } else if ((it.role === "melody" || it.role === "vocal") && it.midi >= 55) {
        it.staff = "treble";
      } else if (it.midi >= 66) {
        it.staff = "treble";
      } else if (it.midi <= 53) {
        it.staff = "bass";
      } else {
        undecided.push(it);
      }
    }
    if (!undecided.length) { return; }

    /* Check total cluster span: if wide two-handed chord, split at largest internal interval near C4 */
    var lo = cluster[0].midi;
    var hi = cluster[cluster.length - 1].midi;
    if (hi - lo >= 14 && cluster.length >= 2) {
      var bestSplitPitch = 60;
      var bestGapScore = -999;
      for (var k = 0; k < cluster.length - 1; k++) {
        var gap = cluster[k + 1].midi - cluster[k].midi;
        var mid = (cluster[k + 1].midi + cluster[k].midi) * 0.5;
        if (mid >= 52 && mid <= 67) {
          var score = gap * 2 - Math.abs(mid - 59.5) * 0.45;
          if (score > bestGapScore) {
            bestGapScore = score;
            bestSplitPitch = cluster[k + 1].midi;
          }
        }
      }
      for (var u = 0; u < undecided.length; u++) {
        undecided[u].staff = undecided[u].midi >= bestSplitPitch ? "treble" : "bass";
      }
      return;
    }

    /* Compact chord straddling Middle C -> keep unified on one staff by centroid */
    var sum = 0;
    for (var c = 0; c < cluster.length; c++) { sum += cluster[c].midi; }
    var avg = sum / cluster.length;
    var targetStaff = avg >= 59.5 ? "treble" : "bass";
    for (var x = 0; x < undecided.length; x++) {
      undecided[x].staff = targetStaff;
    }
  }

  /* Decompose [t0, t1) inside a bar of length barTicks along Elaine Gould metric visibility rules */
  function decomposeSpanIntoAtoms(t0, t1, meterInfo, isRest) {
    var out = [];
    if (t1 <= t0) { return out; }
    var total = t1 - t0;

    /* Whole-bar rest in ANY time signature uses a single centered whole rest */
    if (isRest && t0 === 0 && t1 === meterInfo.barTicks) {
      return [{ startTick: 0, endTick: meterInfo.barTicks, ticks: meterInfo.barTicks, vfDur: "w", dots: 0, xmlType: "whole", fullBarRest: true }];
    }

    /* Protected metric split points: half-bar in 4/4 (48), compound dotted-quarter boundaries in 6/8, 9/8, 12/8 */
    var splitPoints = [];
    if (meterInfo.str === "4/4") {
      splitPoints.push(48);
    } else if (meterInfo.compound) {
      for (var cp = 36; cp < meterInfo.barTicks; cp += 36) { splitPoints.push(cp); }
    } else if (meterInfo.str === "5/4") {
      splitPoints.push(72);
    }

    /* For rests, also split at primary beat boundaries unless forming a clean half-bar rest in 4/4 */
    if (isRest) {
      if (meterInfo.str === "4/4" && ((t0 === 0 && t1 === 48) || (t0 === 48 && t1 === 96))) {
        return [{ startTick: t0, endTick: t1, ticks: 48, vfDur: "h", dots: 0, xmlType: "half", fullBarRest: false }];
      }
      for (var bp = meterInfo.beatTicks; bp < meterInfo.barTicks; bp += meterInfo.beatTicks) {
        if (splitPoints.indexOf(bp) < 0) { splitPoints.push(bp); }
      }
    }
    splitPoints.sort(function (a, b) { return a - b; });

    /* Allow clean single-atom note durations on strong beats (whole=96, dotted-half=72, syncopated half 24..72 in 4/4) */
    if (!isRest) {
      for (var aIdx = 0; aIdx < ATOM_TABLE.length; aIdx++) {
        var cand = ATOM_TABLE[aIdx];
        if (cand.ticks === total) {
          var alignedStrong = (t0 === 0) || (t0 % meterInfo.beatTicks === 0 && total <= meterInfo.beatTicks * 2);
          if (alignedStrong) {
            return [{ startTick: t0, endTick: t1, ticks: cand.ticks, vfDur: cand.vfDur, dots: cand.dots, xmlType: cand.xmlType, fullBarRest: false }];
          }
        }
      }
    }

    /* Split recursively at the earliest crossed protected boundary */
    for (var sp = 0; sp < splitPoints.length; sp++) {
      var cut = splitPoints[sp];
      if (cut > t0 && cut < t1) {
        return decomposeSpanIntoAtoms(t0, cut, meterInfo, isRest).concat(
          decomposeSpanIntoAtoms(cut, t1, meterInfo, isRest)
        );
      }
    }

    /* Greedy exact decomposition on 3-tick base grid */
    var cur = t0;
    while (cur < t1) {
      var rem = t1 - cur;
      var chosen = null;
      for (var k = 0; k < ATOM_TABLE.length; k++) {
        var atom = ATOM_TABLE[k];
        if (atom.ticks <= rem) {
          chosen = atom;
          break;
        }
      }
      if (!chosen) {
        /* Clamp micro-remainder to 32nd note (3 ticks) */
        chosen = ATOM_TABLE[ATOM_TABLE.length - 1];
        cur = t1;
        out.push({ startTick: t1 - chosen.ticks, endTick: t1, ticks: chosen.ticks, vfDur: chosen.vfDur, dots: chosen.dots, xmlType: chosen.xmlType, fullBarRest: false });
        break;
      }
      out.push({
        startTick: cur,
        endTick: cur + chosen.ticks,
        ticks: chosen.ticks,
        vfDur: chosen.vfDur,
        dots: chosen.dots,
        xmlType: chosen.xmlType,
        fullBarRest: false
      });
      cur += chosen.ticks;
    }
    return out;
  }

  /* Snap onset and duration to clean musical ticks (supporting both 16th/32nd binary and 8th-triplets) */
  function quantizeNoteToTicks(onsetQ, durQ, qGridCode) {
    var rawStart = Math.max(0, Number(onsetQ) || 0) * TPQ;
    var rawDur = Math.max(3, (Number(durQ) || 0.25) * TPQ);
    if (qGridCode === "8T" || qGridCode === "16T") {
      var tStep = qGridCode === "16T" ? 4 : 8;
      return {
        startTick: Math.max(0, Math.round(rawStart / tStep) * tStep),
        durTicks: Math.max(tStep, Math.round(rawDur / tStep) * tStep)
      };
    }
    /* Auto-detect clean eighth-note triplet (multiples of 8 ticks) vs binary 32nd/16th grid */
    var near6 = Math.round(rawStart / 6) * 6;
    var near8 = Math.round(rawStart / 8) * 8;
    var durNear8 = Math.round(rawDur / 8) * 8;
    var durNear6 = Math.round(rawDur / 6) * 6;
    var looksTripletOnset = (near8 % 24 !== 0) && Math.abs(rawStart - near8) < 1.35 && Math.abs(rawStart - near6) > 1.6;
    var looksTripletDur = (durNear8 === 8 || durNear8 === 16) && Math.abs(rawDur - durNear8) < 1.25 && Math.abs(rawDur - durNear6) > 1.5;
    if (looksTripletOnset || (looksTripletDur && Math.abs(rawStart - near8) < 1.35)) {
      return {
        startTick: Math.max(0, near8),
        durTicks: Math.max(8, durNear8 || 8)
      };
    }
    var step = qGridCode === "32" ? 3 : (qGridCode === "8" ? 12 : (qGridCode === "4" ? 24 : 6));
    if (qGridCode === "0") { step = 3; }
    var st = Math.max(0, Math.round(rawStart / step) * step);
    /* Snap duration to nearest musical atom or 3-tick multiple */
    var du = Math.max(3, Math.round(rawDur / 3) * 3);
    if (du >= 5 && du <= 7) { du = 6; }
    else if (du >= 10 && du <= 14) { du = 12; }
    else if (du >= 17 && du <= 19) { du = 18; }
    else if (du >= 21 && du <= 27) { du = 24; }
    else if (du >= 33 && du <= 39) { du = 36; }
    else if (du >= 44 && du <= 52) { du = 48; }
    else if (du >= 68 && du <= 76) { du = 72; }
    else if (du >= 90 && du <= 102) { du = 96; }
    return { startTick: st, durTicks: du };
  }

  /* Extract clean lyric words from [Verse]/[Chorus] textarea to place beneath melody notes */
  function extractLyricTokens(lyricsText) {
    if (!lyricsText) { return []; }
    var lines = String(lyricsText).split(/\r?\n/);
    var tokens = [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (!ln || /^\[.*\]$/.test(ln)) { continue; }
      var words = ln.split(/\s+/);
      for (var w = 0; w < words.length; w++) {
        var clean = words[w].replace(/[^\p{L}\p{M}\p{N}'’.,!?-]/gu, "");
        if (clean) { tokens.push(clean); }
      }
    }
    return tokens;
  }

  function groupSegmentsIntoChords(segList) {
    var sorted = segList.slice().sort(function (a, b) {
      return a.startTick - b.startTick || b.midi - a.midi || a.endTick - b.endTick;
    });
    var groups = [];
    for (var i = 0; i < sorted.length; i++) {
      var seg = sorted[i];
      var merged = false;
      for (var g = groups.length - 1; g >= 0; g--) {
        var grp = groups[g];
        if (grp.startTick === seg.startTick && grp.endTick === seg.endTick) {
          var dupPitch = false;
          for (var p = 0; p < grp.notes.length; p++) {
            if (grp.notes[p].midi === seg.midi) { dupPitch = true; break; }
          }
          if (!dupPitch) { grp.notes.push(seg); }
          merged = true;
          break;
        }
        if (grp.startTick < seg.startTick) { break; }
      }
      if (!merged) {
        groups.push({ startTick: seg.startTick, endTick: seg.endTick, notes: [seg] });
      }
    }
    for (var c = 0; c < groups.length; c++) {
      groups[c].notes.sort(function (a, b) { return a.midi - b.midi; });
      groups[c].topMidi = groups[c].notes[groups[c].notes.length - 1].midi;
    }
    groups.sort(function (a, b) {
      return a.startTick - b.startTick || b.topMidi - a.topMidi || (a.endTick - a.startTick) - (b.endTick - b.startTick);
    });
    return groups;
  }

  function makeNonOverlappingVoice(groups) {
    var out = [];
    for (var i = 0; i < groups.length; i++) {
      var ev = groups[i];
      var prev = out.length ? out[out.length - 1] : null;
      if (!prev || ev.startTick >= prev.endTick) {
        out.push(ev);
      } else if (ev.startTick === prev.startTick) {
        for (var m = 0; m < ev.notes.length; m++) {
          var cn = ev.notes[m];
          if (!prev.notes.some(function (x) { return x.midi === cn.midi; })) {
            prev.notes.push(cn);
          }
        }
        prev.notes.sort(function (a, b) { return a.midi - b.midi; });
      } else {
        prev.endTick = ev.startTick;
        out.push(ev);
      }
    }
    return out;
  }

  /* Partition a staff's measure segments into up to 2 polyphonic voices (Voice 1 up, Voice 2 down) */
  function buildStaffVoicesForBar(barSegments, meterInfo) {
    var hasExplicitVoice2 = barSegments.some(function (s) { return s.voicePref === 2; });
    if (hasExplicitVoice2) {
      var v1Segs = barSegments.filter(function (s) { return s.voicePref !== 2; });
      var v2Segs = barSegments.filter(function (s) { return s.voicePref === 2; });
      if (v1Segs.length > 0 && v2Segs.length > 0) {
        var v1Explicit = makeNonOverlappingVoice(groupSegmentsIntoChords(v1Segs));
        var v2Explicit = makeNonOverlappingVoice(groupSegmentsIntoChords(v2Segs));
        return {
          voice1: expandVoiceTimeline(v1Explicit, meterInfo, false),
          voice2: expandVoiceTimeline(v2Explicit, meterInfo, false),
          polyphonic: true
        };
      }
    }

    /* Fallback when voices were not pre-tagged: check if Bass role + Harmony role coexist on same staff with rhythmic independence */
    var chordGroups = groupSegmentsIntoChords(barSegments);
    var voice1Raw = [];
    var voice2Raw = [];
    for (var idx = 0; idx < chordGroups.length; idx++) {
      var ev = chordGroups[idx];
      var v1Last = voice1Raw.length ? voice1Raw[voice1Raw.length - 1] : null;
      if (!v1Last || ev.startTick >= v1Last.endTick) {
        voice1Raw.push(ev);
      } else if (ev.startTick === v1Last.startTick && Math.abs(ev.endTick - v1Last.endTick) <= 3) {
        /* Identical duration -> merge into Voice 1 chord */
        for (var mIdx = 0; mIdx < ev.notes.length; mIdx++) {
          var candN = ev.notes[mIdx];
          var exists = v1Last.notes.some(function (x) { return x.midi === candN.midi; });
          if (!exists) { v1Last.notes.push(candN); }
        }
        v1Last.notes.sort(function (a, b) { return a.midi - b.midi; });
      } else {
        /* Independent overlapping harmony -> route to Voice 2 */
        var v2Last = voice2Raw.length ? voice2Raw[voice2Raw.length - 1] : null;
        if (!v2Last || ev.startTick >= v2Last.endTick) {
          voice2Raw.push(ev);
        } else if (ev.startTick > v2Last.startTick) {
          v2Last.endTick = ev.startTick;
          voice2Raw.push(ev);
        } else {
          for (var m2 = 0; m2 < ev.notes.length; m2++) {
            var c2 = ev.notes[m2];
            if (!v2Last.notes.some(function (x) { return x.midi === c2.midi; })) {
              v2Last.notes.push(c2);
            }
          }
          v2Last.notes.sort(function (a, b) { return a.midi - b.midi; });
        }
      }
    }

    var hasTwoVoices = voice2Raw.length > 0;
    var v1Timeline = expandVoiceTimeline(voice1Raw, meterInfo, false);
    var v2Timeline = hasTwoVoices ? expandVoiceTimeline(voice2Raw, meterInfo, true) : null;
    return {
      voice1: v1Timeline,
      voice2: v2Timeline,
      polyphonic: hasTwoVoices
    };
  }

  /* Expand non-overlapping chord events into a gap-free measure timeline with triplet & Gould atom support */
  function expandVoiceTimeline(rawEvents, meterInfo, useGhostRests) {
    /* Check per-beat triplet grid (24-tick quarter beats where events fall on 8-tick thirds) */
    var items = [];
    var cursor = 0;

    function pushGap(fromT, toT) {
      if (toT <= fromT) { return; }
      var restAtoms = decomposeSpanIntoAtoms(fromT, toT, meterInfo, true);
      for (var r = 0; r < restAtoms.length; r++) {
        var ra = restAtoms[r];
        items.push({
          kind: useGhostRests ? "ghost" : "rest",
          startTick: ra.startTick,
          endTick: ra.endTick,
          ticks: ra.ticks,
          vfDur: ra.vfDur,
          dots: ra.dots,
          xmlType: ra.xmlType,
          fullBarRest: Boolean(ra.fullBarRest),
          notes: []
        });
      }
    }

    var eIdx = 0;
    while (eIdx < rawEvents.length) {
      var ev = rawEvents[eIdx];
      var st = Math.max(cursor, Math.min(meterInfo.barTicks, ev.startTick));
      var en = Math.max(st, Math.min(meterInfo.barTicks, ev.endTick));
      if (en <= st) { eIdx++; continue; }

      /* Detect 24-tick quarter-beat eighth-note triplet group */
      var beatOrigin = Math.floor(st / 24) * 24;
      if (!meterInfo.compound && beatOrigin >= cursor && beatOrigin + 24 <= meterInfo.barTicks) {
        var beatEvs = [];
        var scan = eIdx;
        var hasTripletSub = false;
        var allTripletAligned = true;
        while (scan < rawEvents.length && rawEvents[scan].startTick < beatOrigin + 24) {
          var bev = rawEvents[scan];
          if (bev.endTick > beatOrigin + 24) { allTripletAligned = false; break; }
          if ((bev.startTick - beatOrigin) % 8 !== 0 || (bev.endTick - bev.startTick) % 8 !== 0) {
            allTripletAligned = false;
            break;
          }
          if ((bev.startTick - beatOrigin) % 12 !== 0 || (bev.endTick - bev.startTick) % 12 !== 0) {
            hasTripletSub = true;
          }
          beatEvs.push(bev);
          scan++;
        }
        if (hasTripletSub && allTripletAligned && beatEvs.length > 0) {
          if (beatOrigin > cursor) { pushGap(cursor, beatOrigin); }
          var tupChildren = [];
          var tCur = beatOrigin;
          for (var b = 0; b < beatEvs.length; b++) {
            var te = beatEvs[b];
            while (tCur < te.startTick) {
              tupChildren.push({
                kind: useGhostRests ? "ghost" : "rest",
                startTick: tCur,
                endTick: tCur + 8,
                ticks: 8,
                vfDur: "8",
                dots: 0,
                xmlType: "eighth",
                tuplet: true,
                notes: []
              });
              tCur += 8;
            }
            var slots = Math.max(1, Math.round((te.endTick - te.startTick) / 8));
            for (var sl = 0; sl < slots; sl++) {
              var segStart = te.startTick + sl * 8;
              var segEnd = segStart + 8;
              var clonedNotes = te.notes.map(function (nObj) {
                return Object.assign({}, nObj, {
                  tiePrev: sl > 0 ? true : nObj.tiePrev,
                  tieNext: sl < slots - 1 ? true : nObj.tieNext
                });
              });
              tupChildren.push({
                kind: "chord",
                startTick: segStart,
                endTick: segEnd,
                ticks: 8,
                vfDur: "8",
                dots: 0,
                xmlType: "eighth",
                tuplet: true,
                notes: clonedNotes
              });
            }
            tCur = te.endTick;
          }
          while (tCur < beatOrigin + 24) {
            tupChildren.push({
              kind: useGhostRests ? "ghost" : "rest",
              startTick: tCur,
              endTick: tCur + 8,
              ticks: 8,
              vfDur: "8",
              dots: 0,
              xmlType: "eighth",
              tuplet: true,
              notes: []
            });
            tCur += 8;
          }
          var groupId = "tup_" + beatOrigin;
          for (var tc = 0; tc < tupChildren.length; tc++) {
            tupChildren[tc].tupletGroup = groupId;
            items.push(tupChildren[tc]);
          }
          cursor = beatOrigin + 24;
          eIdx = scan;
          continue;
        }
      }

      if (st > cursor) { pushGap(cursor, st); }
      var noteAtoms = decomposeSpanIntoAtoms(st, en, meterInfo, false);
      for (var na = 0; na < noteAtoms.length; na++) {
        var atom = noteAtoms[na];
        var atomNotes = ev.notes.map(function (nObj) {
          return Object.assign({}, nObj, {
            tiePrev: na > 0 ? true : Boolean(nObj.tiePrev),
            tieNext: na < noteAtoms.length - 1 ? true : Boolean(nObj.tieNext)
          });
        });
        items.push({
          kind: "chord",
          startTick: atom.startTick,
          endTick: atom.endTick,
          ticks: atom.ticks,
          vfDur: atom.vfDur,
          dots: atom.dots,
          xmlType: atom.xmlType,
          fullBarRest: false,
          notes: atomNotes
        });
      }
      cursor = en;
      eIdx++;
    }

    if (cursor < meterInfo.barTicks) {
      pushGap(cursor, meterInfo.barTicks);
    }
    return items;
  }

  /* Master Transcription Pipeline: MIDI Studio Tracks -> Complete Engraved Grand Staff Score Model */
  function transcribeScoreModel(snapshot, forPdf) {
    var meterInfo = parseMeterInfo(snapshot.meter);
    var totalBars = Math.max(1, Number(snapshot.bars) || 8);
    var totalScoreTicks = totalBars * meterInfo.barTicks;
    var qGrid = snapshot.quantizeGrid || "16";

    /* 1. Gather all active pitched notes (+ live currently held notes!) */
    var rawPool = [];
    var allForKey = [];
    for (var t = 0; t < snapshot.tracks.length; t++) {
      var tr = snapshot.tracks[t];
      var list = tr.notes || [];
      for (var nIdx = 0; nIdx < list.length; nIdx++) {
        var srcNote = list[nIdx];
        var mPitch = Math.max(21, Math.min(108, Math.round(Number(srcNote.midi) || 60)));
        allForKey.push(srcNote);
        var qRes = quantizeNoteToTicks(srcNote.onset_q, srcNote.dur_q, qGrid);
        if (qRes.startTick >= totalScoreTicks) { continue; }
        var endTick = Math.min(totalScoreTicks, qRes.startTick + qRes.durTicks);
        if (endTick <= qRes.startTick) { continue; }
        rawPool.push({
          trackId: tr.id,
          role: tr.role || "melody",
          color: tr.color || "#8fc1b5",
          midi: mPitch,
          velocity: Number(srcNote.velocity) || 96,
          startTick: qRes.startTick,
          endTick: endTick,
          onsetQ: Number(srcNote.onset_q) || 0,
          durQ: Number(srcNote.dur_q) || 0.25,
          live: Boolean(srcNote.active || srcNote.live),
          accPref: srcNote.accPref || null,
          staffPref: srcNote.staffOverride || srcNote.staff || null,
          voicePref: (srcNote.voice === 1 || srcNote.voice === 2) ? Number(srcNote.voice) : 0,
          articulation: srcNote.articulation || "",
          noteRef: srcNote.noteRef || srcNote
        });
      }
    }

    var keyInfo = detectKeyFromNotes(allForKey, snapshot.key);
    assignNotesToGrandStaff(rawPool);

    /* Assign lyric words sequentially to highest treble melody attacks */
    var lyricWords = extractLyricTokens(snapshot.lyrics);
    if (lyricWords.length > 0) {
      var trebleLeads = rawPool.filter(function (x) {
        return x.staff === "treble" && (x.role === "vocal" || x.role === "melody");
      }).sort(function (a, b) { return a.startTick - b.startTick || b.midi - a.midi; });
      var wordCursor = 0;
      var lastLyricTick = -99;
      for (var lw = 0; lw < trebleLeads.length && wordCursor < lyricWords.length; lw++) {
        if (trebleLeads[lw].startTick > lastLyricTick + 2) {
          trebleLeads[lw].lyric = lyricWords[wordCursor++];
          lastLyricTick = trebleLeads[lw].startTick;
        }
      }
    }

    /* 2. Slice notes across barlines and assign tiePrev / tieNext links */
    var perBarTreble = [];
    var perBarBass = [];
    for (var bInit = 0; bInit < totalBars; bInit++) {
      perBarTreble.push([]);
      perBarBass.push([]);
    }

    for (var rIdx = 0; rIdx < rawPool.length; rIdx++) {
      var item = rawPool[rIdx];
      var firstBar = Math.floor(item.startTick / meterInfo.barTicks);
      var lastBar = Math.floor((item.endTick - 1) / meterInfo.barTicks);
      for (var b = firstBar; b <= lastBar && b < totalBars; b++) {
        var barOrigin = b * meterInfo.barTicks;
        var segStart = Math.max(0, item.startTick - barOrigin);
        var segEnd = Math.min(meterInfo.barTicks, item.endTick - barOrigin);
        if (segEnd <= segStart) { continue; }
        var seg = {
          uid: "n_" + rIdx + "_" + b,
          noteId: rIdx,
          trackId: item.trackId,
          role: item.role,
          midi: item.midi,
          velocity: item.velocity,
          startTick: segStart,
          endTick: segEnd,
          absStartQ: item.onsetQ,
          absEndQ: item.onsetQ + item.durQ,
          live: item.live,
          accPref: item.accPref,
          voicePref: item.voicePref || 0,
          articulation: b === firstBar ? (item.articulation || "") : "",
          lyric: b === firstBar ? (item.lyric || "") : "",
          tiePrev: b > firstBar,
          tieNext: b < lastBar,
          staff: item.staff,
          noteRef: item.noteRef
        };
        if (item.staff === "bass") { perBarBass[b].push(seg); }
        else { perBarTreble[b].push(seg); }
      }
    }

    /* 3. Build per-bar voices and spell pitches with measure-level accidental state */
    var measures = [];
    for (var barIdx = 0; barIdx < totalBars; barIdx++) {
      var barAccStateTreble = {};
      var barAccStateBass = {};
      var trebleBuilt = buildStaffVoicesForBar(perBarTreble[barIdx], meterInfo);
      var bassBuilt = buildStaffVoicesForBar(perBarBass[barIdx], meterInfo);

      spellVoiceTimeline(trebleBuilt.voice1, keyInfo, barAccStateTreble);
      if (trebleBuilt.voice2) { spellVoiceTimeline(trebleBuilt.voice2, keyInfo, barAccStateTreble); }
      spellVoiceTimeline(bassBuilt.voice1, keyInfo, barAccStateBass);
      if (bassBuilt.voice2) { spellVoiceTimeline(bassBuilt.voice2, keyInfo, barAccStateBass); }

      var nextHasSection = Boolean(snapshot.sections && snapshot.sections[barIdx + 1]);
      measures.push({
        barIndex: barIdx,
        barNumber: barIdx + 1,
        section: (snapshot.sections && snapshot.sections[barIdx]) || "",
        chords: snapshot.showChords === false ? [] : ((snapshot.barChords && snapshot.barChords[barIdx]) || []),
        endDoubleBar: nextHasSection && barIdx < totalBars - 1,
        endFinalBar: barIdx === totalBars - 1,
        treble: trebleBuilt,
        bass: bassBuilt
      });
    }

    return {
      title: (snapshot.title || "Studio Arrangement").trim() || "Studio Arrangement",
      composer: (snapshot.composer || "").trim(),
      bpm: Math.max(36, Math.min(260, Math.round(Number(snapshot.bpm) || 120))),
      tempoLabel: italianTempoForBpm(snapshot.bpm, snapshot.tempoLabel),
      meter: meterInfo,
      key: keyInfo,
      ...(forPdf ? {pdfNotes:rawPool} : {}),
      bars: totalBars,
      measures: measures
    };
  }

  function spellVoiceTimeline(timeline, keyInfo, barAccState) {
    if (!timeline) { return; }
    for (var i = 0; i < timeline.length; i++) {
      var ev = timeline[i];
      if (ev.kind !== "chord") { continue; }
      for (var k = 0; k < ev.notes.length; k++) {
        var n = ev.notes[k];
        /* Tied continuations carry pitch spelling without repeating accidental unless barline courtesy */
        var sp = spellMidiPitch(n.midi, keyInfo, barAccState, n.accPref);
        if (n.tiePrev && ev.startTick > 0) {
          sp.displayAcc = null;
        }
        n.spelled = sp;
      }
    }
  }

  /* ==============================================================================================
     ENGRAVING ENGINE (VexFlow 4.2.5 Bravura -> Any Canvas2D / SVG / PDF Vector Context)
     ============================================================================================== */

  function createVfTickablesForTimeline(VF, clefName, timeline, forcedStemDir, themeInk) {
    var tickables = [];
    var eventRecords = [];
    var beamCandidates = [];
    var tupletGroups = {};

    for (var i = 0; i < timeline.length; i++) {
      var item = timeline[i];
      if (item.kind === "ghost") {
        var ghostDur = item.vfDur + (item.dots === 1 ? "d" : "");
        var gn = new VF.GhostNote({ duration: ghostDur });
        tickables.push(gn);
        eventRecords.push({ item: item, vfNote: gn, isRest: true });
        continue;
      }

      if (item.kind === "rest") {
        var restKey = clefName === "bass" ? "d/3" : "b/4";
        if (!item.fullBarRest && forcedStemDir === 1) {
          restKey = clefName === "bass" ? "f/3" : "d/5";
        } else if (!item.fullBarRest && forcedStemDir === -1) {
          restKey = clefName === "bass" ? "b/2" : "g/4";
        }
        var restDur = item.vfDur + (item.dots === 1 ? "d" : "") + "r";
        var rn = new VF.StaveNote({
          clef: clefName,
          keys: [restKey],
          duration: restDur,
          align_center: Boolean(item.fullBarRest && forcedStemDir === 0)
        });
        for (var rd = 0; rd < item.dots; rd++) {
          VF.Dot.buildAndAttach([rn], { all: true });
        }
        rn.setStyle({ fillStyle: themeInk, strokeStyle: themeInk });
        tickables.push(rn);
        eventRecords.push({ item: item, vfNote: rn, isRest: true });
        if (item.tupletGroup) {
          if (!tupletGroups[item.tupletGroup]) { tupletGroups[item.tupletGroup] = []; }
          tupletGroups[item.tupletGroup].push(rn);
        }
        continue;
      }

      /* Chord or single note */
      var keys = [];
      var hasStacc = false;
      var hasAcc = false;
      var hasFerm = false;
      for (var k = 0; k < item.notes.length; k++) {
        keys.push(item.notes[k].spelled.vfKey);
        var artStr = item.notes[k].articulation || "";
        if (!item.notes[k].tiePrev && artStr) {
          if (artStr.indexOf("staccato") >= 0) { hasStacc = true; }
          if (artStr.indexOf("accent") >= 0) { hasAcc = true; }
          if (artStr.indexOf("fermata") >= 0) { hasFerm = true; }
        }
      }
      var durCode = item.vfDur + (item.dots === 1 ? "d" : "");
      var cfg = {
        clef: clefName,
        keys: keys,
        duration: durCode,
        auto_stem: forcedStemDir === 0
      };
      if (forcedStemDir !== 0) {
        cfg.stem_direction = forcedStemDir;
      }
      var sn = new VF.StaveNote(cfg);
      for (var accIdx = 0; accIdx < item.notes.length; accIdx++) {
        var accCode = item.notes[accIdx].spelled.displayAcc;
        if (accCode) {
          sn.addModifier(new VF.Accidental(accCode), accIdx);
        }
      }
      for (var d = 0; d < item.dots; d++) {
        VF.Dot.buildAndAttach([sn], { all: true });
      }
      if (VF.Articulation && (hasStacc || hasAcc || hasFerm)) {
        var artPos = forcedStemDir === -1 ? 4 : (forcedStemDir === 1 ? 3 : 0);
        if (hasStacc) {
          var stMod = new VF.Articulation("a.");
          if (artPos && stMod.setPosition) { stMod.setPosition(artPos); }
          sn.addModifier(stMod, 0);
        }
        if (hasAcc) {
          var acMod = new VF.Articulation("a>");
          if (artPos && acMod.setPosition) { acMod.setPosition(artPos); }
          sn.addModifier(acMod, 0);
        }
        if (hasFerm) {
          var fmMod = new VF.Articulation("a@a");
          if (fmMod.setPosition) { fmMod.setPosition(3); }
          sn.addModifier(fmMod, 0);
        }
      }
      sn.setStyle({ fillStyle: themeInk, strokeStyle: themeInk });
      sn.setStemStyle({ fillStyle: themeInk, strokeStyle: themeInk });
      sn.setLedgerLineStyle({ fillStyle: themeInk, strokeStyle: themeInk });

      tickables.push(sn);
      eventRecords.push({ item: item, vfNote: sn, isRest: false });
      beamCandidates.push(sn);
      if (item.tupletGroup) {
        if (!tupletGroups[item.tupletGroup]) { tupletGroups[item.tupletGroup] = []; }
        tupletGroups[item.tupletGroup].push(sn);
      }
    }

    return {
      tickables: tickables,
      records: eventRecords,
      tupletGroups: tupletGroups
    };
  }

  function collectBeamsAndTuplets(VF, built, stemDirOverride, beatTicks, ink, beamsToDraw, tupletsToDraw) {
    if (!built) { return; }
    var tupletSet = new Set();
    var tKeys = Object.keys(built.tupletGroups);
    for (var tk = 0; tk < tKeys.length; tk++) {
      var tNotes = built.tupletGroups[tKeys[tk]];
      for (var ti = 0; ti < tNotes.length; ti++) { tupletSet.add(tNotes[ti]); }
      var pitchedTup = tNotes.filter(function (x) { return x.getNoteType && x.getNoteType() === "n"; });
      if (pitchedTup.length === tNotes.length && pitchedTup.length >= 2) {
        var tBeam = new VF.Beam(pitchedTup, stemDirOverride === 0);
        tBeam.setStyle({ fillStyle: ink, strokeStyle: ink });
        beamsToDraw.push(tBeam);
      }
      if (tNotes.length >= 2) {
        tupletsToDraw.push(new VF.Tuplet(tNotes, { num_notes: tNotes.length, notes_occupied: 2 }));
      }
    }
    var beatSpan = beatTicks || 24;
    var curBeatGroup = -1;
    var curRun = [];
    function flushBeamRun() {
      if (curRun.length >= 2) {
        var bObj = new VF.Beam(curRun, stemDirOverride === 0);
        bObj.setStyle({ fillStyle: ink, strokeStyle: ink });
        beamsToDraw.push(bObj);
      }
      curRun = [];
    }
    for (var ri = 0; ri < built.records.length; ri++) {
      var rItem = built.records[ri];
      var evObj = rItem.item;
      if (rItem.isRest || tupletSet.has(rItem.vfNote) || evObj.ticks >= 24) {
        flushBeamRun();
        curBeatGroup = -1;
        continue;
      }
      var bSlot = Math.floor(evObj.startTick / beatSpan);
      var crossesBeat = evObj.endTick > (bSlot + 1) * beatSpan;
      if (bSlot !== curBeatGroup) {
        flushBeamRun();
        curBeatGroup = bSlot;
      }
      curRun.push(rItem.vfNote);
      if (crossesBeat) {
        flushBeamRun();
        curBeatGroup = -1;
      }
    }
    flushBeamRun();
  }

  function measureIntrinsicVoiceWidth(VF, scoreModel, measure) {
    var vfBeatNum = scoreModel.meter.num;
    var vfBeatDen = scoreModel.meter.den;
    var t1 = createVfTickablesForTimeline(VF, "treble", measure.treble.voice1, measure.treble.polyphonic ? 1 : 0, "#000000");
    var t2 = measure.treble.voice2 ? createVfTickablesForTimeline(VF, "treble", measure.treble.voice2, -1, "#000000") : null;
    var b1 = createVfTickablesForTimeline(VF, "bass", measure.bass.voice1, measure.bass.polyphonic ? 1 : 0, "#000000");
    var b2 = measure.bass.voice2 ? createVfTickablesForTimeline(VF, "bass", measure.bass.voice2, -1, "#000000") : null;

    var tVoices = [new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(t1.tickables)];
    if (t2) { tVoices.push(new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(t2.tickables)); }
    var bVoices = [new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(b1.tickables)];
    if (b2) { bVoices.push(new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(b2.tickables)); }

    var fm = new VF.Formatter();
    fm.joinVoices(tVoices);
    fm.joinVoices(bVoices);
    var minNotesW = fm.preCalculateMinTotalWidth(tVoices.concat(bVoices));
    return Math.max(76, Math.ceil(minNotesW) + 24);
  }

  function packSystemsForRange(VF, scoreModel, startBar, endBar, maxBarsPerSys, pageW, leftPad, rightPad, showPianoLabel) {
    var systems = [];
    if (endBar <= startBar) {
      return [{ startBar: 0, endBar: Math.min(1, scoreModel.bars), barMinWidths: [140] }];
    }
    var intrinsic = {};
    for (var i = startBar; i < endBar; i++) {
      intrinsic[i] = measureIntrinsicVoiceWidth(VF, scoreModel, scoreModel.measures[i]);
    }
    var keyExtra = Math.abs(scoreModel.key.fifths || 0) * 10;
    var cur = startBar;
    while (cur < endBar) {
      var isFirstSysOverall = (systems.length === 0 && cur === 0 && showPianoLabel !== false && pageW >= 620);
      var indent = isFirstSysOverall ? 34 : 0;
      var sysUsableW = Math.max(220, pageW - leftPad - indent - rightPad);
      var bEnd = cur;
      var minWList = [];
      var sumMin = 0;
      while (bEnd < endBar && (bEnd - cur) < maxBarsPerSys) {
        var headerExtra = (bEnd === cur) ? (46 + keyExtra + (bEnd === 0 ? 26 : 0)) : 0;
        var needW = intrinsic[bEnd] + headerExtra;
        if (bEnd > cur && (sumMin + needW) > sysUsableW) {
          break;
        }
        minWList.push(needW);
        sumMin += needW;
        bEnd++;
      }
      systems.push({ startBar: cur, endBar: bEnd, barMinWidths: minWList, minTotalW: sumMin });
      cur = bEnd;
    }
    return systems;
  }

  /* Engrave a list of systems onto a 2D context and return complete spatial hit-map & beat anchors */
  function engraveSystemsOnContext(ctx2d, scoreModel, layoutOpts) {
    var VF = getVexFlow();
    if (!VF) { return null; }

    var theme = THEMES[layoutOpts.themeName || "ivory"] || THEMES.ivory;
    var pageW = layoutOpts.width;
    var leftPad = layoutOpts.leftMargin || 38;
    var rightPad = layoutOpts.rightMargin || 26;
    var showHeader = layoutOpts.showHeader !== false;
    var startBar = layoutOpts.startBar || 0;
    var endBar = layoutOpts.endBar !== undefined ? layoutOpts.endBar : scoreModel.bars;
    var barsPerSystem = layoutOpts.barsPerSystem || 4;

    /* Adaptively pack [startBar .. endBar) into horizontal systems so dense bars never overflow barlines */
    var systems = layoutOpts.precomputedSystems || packSystemsForRange(
      VF,
      scoreModel,
      startBar,
      endBar,
      barsPerSystem,
      pageW,
      leftPad,
      rightPad,
      layoutOpts.showPianoLabel
    );
    var maxNeededPageW = pageW;
    for (var sw = 0; sw < systems.length; sw++) {
      var sysIndent = (sw === 0 && systems[sw].startBar === 0 && layoutOpts.showPianoLabel !== false && pageW >= 620) ? 34 : 0;
      var reqW = leftPad + sysIndent + rightPad + (systems[sw].minTotalW || 240);
      if (reqW > maxNeededPageW) { maxNeededPageW = reqW; }
    }
    pageW = maxNeededPageW;

    var headerHeight = showHeader ? (scoreModel.composer ? 98 : 86) : 34;
    var systemBlockHeight = layoutOpts.compact ? 226 : 252;
    var bottomPad = 28;
    var totalHeight = Math.max(layoutOpts.minHeight || 260, headerHeight + systems.length * systemBlockHeight + bottomPad);

    if (layoutOpts.measureOnly) {
      return { width: pageW, height: totalHeight, systemsCount: systems.length };
    }

    /* Paint sheet paper background */
    if (!layoutOpts.skipPaperFill) {
      ctx2d.fillStyle = theme.paper;
      ctx2d.fillRect(0, 0, pageW, totalHeight);
      if (layoutOpts.drawBorder) {
        ctx2d.strokeStyle = theme.paperBorder;
        ctx2d.lineWidth = 1;
        ctx2d.strokeRect(0.5, 0.5, pageW - 1, totalHeight - 1);
      }
    }

    var headerHits = {};

    /* Draw Concert Piece Header (Title, Key/Meter Subtitle, Composer, Tempo Marking) */
    if (showHeader) {
      ctx2d.save();
      ctx2d.fillStyle = theme.ink;
      ctx2d.textAlign = "center";
      ctx2d.font = "700 22px Georgia, 'Source Serif 4', 'Times New Roman', serif";
      ctx2d.fillText(scoreModel.title, pageW * 0.5, 34);
      headerHits.titleRect = { x: pageW * 0.22, y: 12, w: pageW * 0.56, h: 28 };

      var subLine = scoreModel.key.label + "  \u00b7  " + scoreModel.meter.str + " Time";
      ctx2d.fillStyle = theme.mutedInk;
      ctx2d.font = "italic 11.5px Georgia, 'Source Serif 4', 'Times New Roman', serif";
      ctx2d.fillText(subLine, pageW * 0.5, 52);

      if (scoreModel.composer) {
        ctx2d.fillStyle = theme.ink;
        ctx2d.textAlign = "right";
        ctx2d.font = "500 12px Georgia, 'Source Serif 4', 'Times New Roman', serif";
        ctx2d.fillText(scoreModel.composer, pageW - rightPad, 68);
      } else if (layoutOpts.interactivePrompts) {
        ctx2d.fillStyle = theme.barNumInk;
        ctx2d.textAlign = "right";
        ctx2d.font = "italic 11px Georgia, 'Times New Roman', serif";
        ctx2d.fillText("+ Add Composer", pageW - rightPad, 68);
      }
      headerHits.composerRect = { x: pageW - rightPad - 170, y: 54, w: 174, h: 20 };

      /* Classical Tempo & Engraved Metronome Mark above Bar 1 */
      var tempoX = leftPad + (systems[0].startBar === 0 ? 18 : 4);
      var tempoY = headerHeight - 10;
      ctx2d.textAlign = "left";
      ctx2d.fillStyle = theme.ink;
      ctx2d.font = "700 13px Georgia, 'Source Serif 4', 'Times New Roman', serif";
      var tempoWord = scoreModel.tempoLabel;
      ctx2d.fillText(tempoWord, tempoX, tempoY);
      var tw = ctx2d.measureText(tempoWord).width;

      /* Mini engraved quarter / dotted-quarter notehead + stem for metronome mark */
      var noteMarkX = tempoX + tw + 11;
      var noteMarkY = tempoY - 3.5;
      ctx2d.beginPath();
      ctx2d.arc(noteMarkX, noteMarkY, 3.3, 0, Math.PI * 2, false);
      ctx2d.fill();
      ctx2d.lineWidth = 1.3;
      ctx2d.strokeStyle = theme.ink;
      ctx2d.beginPath();
      ctx2d.moveTo(noteMarkX + 3.0, noteMarkY);
      ctx2d.lineTo(noteMarkX + 3.0, noteMarkY - 10.5);
      ctx2d.stroke();
      var afterNoteX = noteMarkX + 6;
      if (scoreModel.meter.compound) {
        ctx2d.beginPath();
        ctx2d.arc(noteMarkX + 6.8, noteMarkY - 0.5, 1.3, 0, Math.PI * 2, false);
        ctx2d.fill();
        afterNoteX += 5;
      }
      var bpmDisplayBeat = scoreModel.meter.compound ? Math.round(scoreModel.bpm / 1.5) : scoreModel.bpm;
      var bpmTail = " = " + bpmDisplayBeat;
      ctx2d.fillText(bpmTail, afterNoteX, tempoY);
      headerHits.tempoRect = { x: tempoX - 4, y: tempoY - 16, w: tw + 74, h: 22 };
      ctx2d.restore();
    }

    var vfCtx = new VF.CanvasContext(ctx2d);
    vfCtx.setFillStyle(theme.ink);
    vfCtx.setStrokeStyle(theme.ink);

    var measureRects = [];
    var systemRects = [];
    var noteHits = [];
    /* Keep open tie endpoints across measures per staff & midi pitch */
    var openTrebleTies = {};
    var openBassTies = {};

    for (var sIdx = 0; sIdx < systems.length; sIdx++) {
      var sys = systems[sIdx];
      var sysTopY = headerHeight + sIdx * systemBlockHeight;
      var trebleY = sysTopY + 40;
      var bassY = trebleY + (layoutOpts.compact ? 94 : 104);
      var indentLeft = (sIdx === 0 && sys.startBar === 0 && layoutOpts.showPianoLabel !== false && pageW >= 620) ? 34 : 0;
      var usableW = Math.max(240, pageW - leftPad - indentLeft - rightPad);

      /* Proportional measure widths derived from VexFlow preCalculateMinTotalWidth so notes never overflow barlines */
      var weights = [];
      var weightSum = 0;
      for (var wb = sys.startBar; wb < sys.endBar; wb++) {
        var idxInSys = wb - sys.startBar;
        var minBarW = (sys.barMinWidths && sys.barMinWidths[idxInSys]) ? sys.barMinWidths[idxInSys] : 140;
        weights.push(minBarW);
        weightSum += minBarW;
      }

      /* Instrument label "Piano" beside System 1 brace */
      if (indentLeft > 0) {
        ctx2d.save();
        ctx2d.fillStyle = theme.ink;
        ctx2d.textAlign = "right";
        ctx2d.font = "italic 13px Georgia, 'Source Serif 4', 'Times New Roman', serif";
        ctx2d.fillText("Piano", leftPad + indentLeft - 12, (trebleY + 40 + bassY) * 0.5 + 4);
        ctx2d.restore();
      }

      var curX = leftPad + indentLeft;
      var firstTrebleStave = null;
      var firstBassStave = null;

      /* Clear cross-system dangling ties cleanly (ties across line breaks draw short outgoing/incoming slurs) */
      var prevOpenTreble = Object.assign({}, openTrebleTies);
      var prevOpenBass = Object.assign({}, openBassTies);
      openTrebleTies = {};
      openBassTies = {};

      for (var bIdx = sys.startBar; bIdx < sys.endBar; bIdx++) {
        var localIdx = bIdx - sys.startBar;
        var barW = Math.round((weights[localIdx] / weightSum) * usableW);
        if (bIdx === sys.endBar - 1) {
          barW = Math.max(80, (leftPad + indentLeft + usableW) - curX);
        }

        var measure = scoreModel.measures[bIdx];
        var topStave = new VF.Stave(curX, trebleY, barW);
        var botStave = new VF.Stave(curX, bassY, barW);
        topStave.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
        botStave.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });

        if (localIdx === 0) {
          topStave.addClef("treble");
          botStave.addClef("bass");
          if (scoreModel.key.vf && scoreModel.key.vf !== "C" && scoreModel.key.vf !== "Am") {
            topStave.addKeySignature(scoreModel.key.vf);
            botStave.addKeySignature(scoreModel.key.vf);
          }
          if (bIdx === 0) {
            topStave.addTimeSignature(scoreModel.meter.str);
            botStave.addTimeSignature(scoreModel.meter.str);
          }
        }

        if (measure.endFinalBar) {
          topStave.setEndBarType(VF.Barline.type.END);
          botStave.setEndBarType(VF.Barline.type.END);
        } else if (measure.endDoubleBar) {
          topStave.setEndBarType(VF.Barline.type.DOUBLE);
          botStave.setEndBarType(VF.Barline.type.DOUBLE);
        }

        topStave.setContext(vfCtx).draw();
        botStave.setContext(vfCtx).draw();

        if (localIdx === 0) {
          firstTrebleStave = topStave;
          firstBassStave = botStave;
          var brace = new VF.StaveConnector(topStave, botStave).setType(VF.StaveConnector.type.BRACE);
          brace.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
          brace.setContext(vfCtx).draw();
          var leftLine = new VF.StaveConnector(topStave, botStave).setType(VF.StaveConnector.type.SINGLE_LEFT);
          leftLine.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
          leftLine.setContext(vfCtx).draw();
        }

        /* Vertical barline connecting Treble & Bass on the right edge of every measure */
        var rightConnType = measure.endFinalBar
          ? VF.StaveConnector.type.BOLD_DOUBLE_RIGHT
          : VF.StaveConnector.type.SINGLE_RIGHT;
        var rightConn = new VF.StaveConnector(topStave, botStave).setType(rightConnType);
        rightConn.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
        rightConn.setContext(vfCtx).draw();
        if (measure.endDoubleBar && !measure.endFinalBar) {
          /* Match VexFlow Stave.Barline.DOUBLE inner line across the inter-staff gap */
          ctx2d.save();
          ctx2d.strokeStyle = theme.ink;
          ctx2d.lineWidth = 1.0;
          ctx2d.beginPath();
          ctx2d.moveTo(curX + barW - 3.5, topStave.getYForLine(0));
          ctx2d.lineTo(curX + barW - 3.5, botStave.getYForLine(4));
          ctx2d.stroke();
          ctx2d.restore();
        }

        /* Bar numbers, Section Rehearsal Box, and Chord Symbols above Treble Staff */
        ctx2d.save();
        var topLineY = topStave.getYForLine(0);

        /* Subtle scrub lane indicator on interactive canvas */
        if (layoutOpts.interactivePrompts) {
          ctx2d.fillStyle = theme.scrubStrip;
          ctx2d.fillRect(curX, topLineY - 38, barW, 14);
        }

        /* Keep the bar number apart from beat one on a narrow interactive staff. */
        var sectionOffset = localIdx === 0 ? 18 : 14;
        if (localIdx === 0 || barW >= 150) {
          var barLabel = String(measure.barNumber);
          ctx2d.fillStyle = layoutOpts.standaloneEditor ? theme.mutedInk : theme.barNumInk;
          ctx2d.textAlign = "left";
          ctx2d.font = (localIdx === 0 ? "italic 700 " : "500 ") + "9.5px Georgia, serif";
          if (layoutOpts.standaloneEditor) {
            sectionOffset = Math.max(sectionOffset, 9 + ctx2d.measureText(barLabel).width);
          }
          ctx2d.fillText(barLabel, curX + 3, topLineY - (layoutOpts.standaloneEditor ? 28.5 : 7));
        }

        /* Rehearsal section box [INTRO], [VERSE], [CHORUS] in dedicated upper lane */
        if (measure.section) {
          var secLabel = measure.section.toUpperCase();
          ctx2d.font = "700 9.5px ui-sans-serif, -apple-system, Helvetica, Arial, sans-serif";
          var secW = ctx2d.measureText(secLabel).width + 10;
          var secX = curX + sectionOffset;
          var secY = topLineY - (layoutOpts.standaloneEditor ? 39 : 37);
          ctx2d.fillStyle = theme.sectionBg;
          ctx2d.fillRect(secX, secY, secW, 14);
          ctx2d.strokeStyle = theme.sectionBorder;
          ctx2d.lineWidth = 0.9;
          ctx2d.strokeRect(secX, secY, secW, 14);
          ctx2d.fillStyle = theme.sectionInk;
          ctx2d.textAlign = "left";
          ctx2d.fillText(secLabel, secX + 5, secY + 10.5);
        }

        ctx2d.restore();

        /* Build VexFlow Voices for Treble & Bass */
        var vfBeatNum = scoreModel.meter.num;
        var vfBeatDen = scoreModel.meter.den;
        var beamGroup = scoreModel.meter.compound ? new VF.Fraction(3, 8) : new VF.Fraction(1, 4);

        var t1Built = createVfTickablesForTimeline(VF, "treble", measure.treble.voice1, measure.treble.polyphonic ? 1 : 0, theme.ink);
        var t2Built = measure.treble.voice2
          ? createVfTickablesForTimeline(VF, "treble", measure.treble.voice2, -1, theme.ink)
          : null;
        var b1Built = createVfTickablesForTimeline(VF, "bass", measure.bass.voice1, measure.bass.polyphonic ? 1 : 0, theme.ink);
        var b2Built = measure.bass.voice2
          ? createVfTickablesForTimeline(VF, "bass", measure.bass.voice2, -1, theme.ink)
          : null;

        /* Generate metric beams BEFORE drawing voices so flags are suppressed automatically */
        var beamsToDraw = [];
        var tupletsToDraw = [];
        collectBeamsAndTuplets(VF, t1Built, measure.treble.polyphonic ? 1 : 0, scoreModel.meter.beatTicks, theme.ink, beamsToDraw, tupletsToDraw);
        collectBeamsAndTuplets(VF, t2Built, -1, scoreModel.meter.beatTicks, theme.ink, beamsToDraw, tupletsToDraw);
        collectBeamsAndTuplets(VF, b1Built, measure.bass.polyphonic ? 1 : 0, scoreModel.meter.beatTicks, theme.ink, beamsToDraw, tupletsToDraw);
        collectBeamsAndTuplets(VF, b2Built, -1, scoreModel.meter.beatTicks, theme.ink, beamsToDraw, tupletsToDraw);

        var tVoices = [new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(t1Built.tickables)];
        if (t2Built) {
          tVoices.push(new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(t2Built.tickables));
        }
        var bVoices = [new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(b1Built.tickables)];
        if (b2Built) {
          bVoices.push(new VF.Voice({ num_beats: vfBeatNum, beat_value: vfBeatDen }).setStrict(false).addTickables(b2Built.tickables));
        }

        var noteStartX = Math.max(topStave.getNoteStartX(), botStave.getNoteStartX());
        topStave.setNoteStartX(noteStartX);
        botStave.setNoteStartX(noteStartX);
        var formatWidth = Math.max(44, (curX + barW - 14) - noteStartX);

        var formatter = new VF.Formatter();
        formatter.joinVoices(tVoices);
        formatter.joinVoices(bVoices);
        formatter.format(tVoices.concat(bVoices), formatWidth);

        for (var tv = 0; tv < tVoices.length; tv++) { tVoices[tv].draw(vfCtx, topStave); }
        for (var bv = 0; bv < bVoices.length; bv++) { bVoices[bv].draw(vfCtx, botStave); }
        for (var bd = 0; bd < beamsToDraw.length; bd++) { beamsToDraw[bd].setContext(vfCtx).draw(); }
        for (var td = 0; td < tupletsToDraw.length; td++) { tupletsToDraw[td].setContext(vfCtx).draw(); }

        /* Build piecewise-linear (tickInBar -> exactPixelX) anchor map & record every notehead hit-box */
        var tickAnchors = [{ tick: 0, x: noteStartX + 4 }];
        var barOriginQ = bIdx * scoreModel.meter.qPerBar;

        function harvestBuiltEvents(built, staffName, openTieMap, prevSystemOpenMap) {
          if (!built) { return; }
          for (var r = 0; r < built.records.length; r++) {
            var nextOpen = {};
            var rec = built.records[r];
            var ev = rec.item;
            var vfN = rec.vfNote;
            var headX = (vfN.getNoteHeadBeginX ? vfN.getNoteHeadBeginX() : vfN.getAbsoluteX()) || (noteStartX + 6);
            var headEndX = (vfN.getNoteHeadEndX ? vfN.getNoteHeadEndX() : (headX + 11)) || (headX + 11);
            tickAnchors.push({ tick: ev.startTick, x: headX });

            if (rec.isRest) { continue; }
            var ys = vfN.getYs ? vfN.getYs() : [];

            for (var k = 0; k < ev.notes.length; k++) {
              var segNote = ev.notes[k];
              var ny = ys[k] !== undefined ? ys[k] : topStave.getYForLine(2);
              var centerX = (headX + headEndX) * 0.5;

              /* Incoming tie from previous atom in same system */
              if (segNote.tiePrev && openTieMap[segNote.midi]) {
                var prevEnd = openTieMap[segNote.midi];
                var tie = new VF.StaveTie({
                  first_note: prevEnd.vfNote,
                  last_note: vfN,
                  first_indices: [prevEnd.keyIdx],
                  last_indices: [k]
                });
                tie.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
                tie.setContext(vfCtx).draw();
              } else if (segNote.tiePrev && prevSystemOpenMap && prevSystemOpenMap[segNote.midi]) {
                /* Incoming tie at start of new system */
                var inTie = new VF.StaveTie({
                  first_note: null,
                  last_note: vfN,
                  first_indices: [0],
                  last_indices: [k]
                });
                inTie.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
                inTie.setContext(vfCtx).draw();
              }

              if (segNote.tieNext) {
                nextOpen[segNote.midi] = { vfNote: vfN, keyIdx: k };
              } else {
                delete openTieMap[segNote.midi];
              }

              /* Draw lyric word beneath treble melody note */
              if (segNote.lyric) {
                ctx2d.save();
                ctx2d.fillStyle = theme.lyricInk;
                ctx2d.textAlign = "center";
                ctx2d.font = "500 10.5px Georgia, 'Source Serif 4', serif";
                ctx2d.fillText(segNote.lyric, centerX, topStave.getYForLine(4) + 24);
                ctx2d.restore();
              }

              noteHits.push({
                x: centerX,
                headBeginX: headX,
                headEndX: headEndX,
                y: ny,
                rx: Math.max(7, (headEndX - headX) * 0.65),
                ry: 6.2,
                midi: segNote.midi,
                spelled: segNote.spelled,
                staff: staffName,
                barIndex: bIdx,
                systemIndex: sIdx,
                segStartQ: barOriginQ + (ev.startTick / TPQ),
                segEndQ: barOriginQ + (ev.endTick / TPQ),
                absStartQ: segNote.absStartQ,
                absEndQ: segNote.absEndQ,
                trackId: segNote.trackId,
                live: segNote.live,
                tiePrev: Boolean(segNote.tiePrev),
                noteRef: segNote.noteRef
              });
            }

            /* Merge newly opened ties for next atom or next measure in same system */
            var nkKeys = Object.keys(nextOpen);
            for (var nk = 0; nk < nkKeys.length; nk++) {
              openTieMap[nkKeys[nk]] = nextOpen[nkKeys[nk]];
            }
          }

          /* Outgoing tie stub at end of system when tied into next system */
          if (bIdx === sys.endBar - 1 && bIdx < scoreModel.bars - 1) {
            var remTies = Object.keys(openTieMap);
            for (var rt = 0; rt < remTies.length; rt++) {
              var outEnd = openTieMap[remTies[rt]];
              if (outEnd && outEnd.vfNote) {
                var outTie = new VF.StaveTie({
                  first_note: outEnd.vfNote,
                  last_note: null,
                  first_indices: [outEnd.keyIdx],
                  last_indices: [0]
                });
                outTie.setStyle({ fillStyle: theme.ink, strokeStyle: theme.ink });
                outTie.setContext(vfCtx).draw();
              }
            }
          }
        }

        harvestBuiltEvents(t1Built, "treble", openTrebleTies, localIdx === 0 ? prevOpenTreble : null);
        harvestBuiltEvents(t2Built, "treble", openTrebleTies, localIdx === 0 ? prevOpenTreble : null);
        harvestBuiltEvents(b1Built, "bass", openBassTies, localIdx === 0 ? prevOpenBass : null);
        harvestBuiltEvents(b2Built, "bass", openBassTies, localIdx === 0 ? prevOpenBass : null);

        /* Deduplicate and sort beat anchors strictly ascending */
        tickAnchors.push({ tick: scoreModel.meter.barTicks, x: curX + barW - 8 });
        tickAnchors.sort(function (a, b) { return a.tick - b.tick || a.x - b.x; });
        var cleanAnchors = [];
        for (var a = 0; a < tickAnchors.length; a++) {
          var anc = tickAnchors[a];
          if (!cleanAnchors.length || anc.tick > cleanAnchors[cleanAnchors.length - 1].tick) {
            if (cleanAnchors.length && anc.x < cleanAnchors[cleanAnchors.length - 1].x) {
              anc.x = cleanAnchors[cleanAnchors.length - 1].x;
            }
            cleanAnchors.push(anc);
          }
        }

        /* Draw Chord Symbols above Treble Staff aligned to exact beat anchors */
        if (measure.chords && measure.chords.length > 0) {
          ctx2d.save();
          ctx2d.font = "700 11px Georgia, 'Source Serif 4', 'Times New Roman', serif";
          ctx2d.textAlign = "left";
          var lastChordRightX = curX + 16;
          for (var chIdx = 0; chIdx < measure.chords.length; chIdx++) {
            var ce = measure.chords[chIdx];
            if (!ce || !ce.symbol) { continue; }
            var cTick = Math.round((Number(ce.beat_q) || 0) * TPQ);
            var cx = Math.max(curX + 18, interpolateXForTick(cleanAnchors, cTick));
            if (cx >= lastChordRightX) {
              ctx2d.fillStyle = theme.chordInk;
              // Leave the rehearsal box above and beat numbers below the chord.
              ctx2d.fillText(ce.symbol, cx - 2, topLineY - (layoutOpts.standaloneEditor ? 13 : 19));
              lastChordRightX = cx + ctx2d.measureText(ce.symbol).width + 6;
            }
          }
          ctx2d.restore();
        }

        /* Interactive Beat Subdivision Guides (1 . 2 . 3 . 4) so musicians always see exact beat placement */
        if (layoutOpts && layoutOpts.interactivePrompts) {
          var isDarkTheme = layoutOpts.themeName === "dark";
          var isCompMeter = (scoreModel.meter.den === 8 && scoreModel.meter.num % 3 === 0);
          var dispBeats = isCompMeter ? scoreModel.meter.num : Math.max(1, Math.round(scoreModel.meter.qPerBar));
          var beatStepTicks = scoreModel.meter.barTicks / dispBeats;
          var tTopY = topStave.getYForLine(0);
          var bBotY = botStave.getYForLine(4);
          ctx2d.save();
          ctx2d.font = (layoutOpts.standaloneEditor ? "600 9px" : "600 8px") + " ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx2d.textAlign = "center";
          for (var bt = 0; bt < dispBeats; bt++) {
            var bx = interpolateXForTick(cleanAnchors, bt * beatStepTicks);
            var isStrongBeat = bt === 0 || (isCompMeter && bt % 3 === 0);
            if (bt > 0) {
              ctx2d.strokeStyle = isDarkTheme ? (isStrongBeat ? "rgba(148,163,184,0.18)" : "rgba(148,163,184,0.09)") : (isStrongBeat ? "rgba(15,23,42,0.11)" : "rgba(15,23,42,0.055)");
              ctx2d.lineWidth = isStrongBeat ? 0.9 : 0.65;
              ctx2d.beginPath();
              ctx2d.moveTo(bx, tTopY);
              ctx2d.lineTo(bx, bBotY);
              ctx2d.stroke();
            }
            if (layoutOpts.standaloneEditor) {
              ctx2d.fillStyle = isStrongBeat ? theme.ink : theme.mutedInk;
            } else {
              ctx2d.fillStyle = isDarkTheme ? (isStrongBeat ? "rgba(226,232,240,0.48)" : "rgba(148,163,184,0.34)") : (isStrongBeat ? "rgba(30,41,59,0.46)" : "rgba(71,85,105,0.34)");
            }
            ctx2d.fillText(String(bt + 1), bx, tTopY - 3.5);
          }
          ctx2d.restore();
        }

        measureRects.push({
          barIndex: bIdx,
          systemIndex: sIdx,
          x: curX,
          w: barW,
          noteStartX: noteStartX,
          noteEndX: curX + barW - 8,
          trebleTopY: topStave.getYForLine(0),
          trebleBottomY: topStave.getYForLine(4),
          bassTopY: botStave.getYForLine(0),
          bassBottomY: botStave.getYForLine(4),
          lineSpacing: topStave.getSpacingBetweenLines(),
          anchors: cleanAnchors
        });

        curX += barW;
      }

      systemRects.push({
        systemIndex: sIdx,
        startBar: sys.startBar,
        endBar: sys.endBar,
        topY: firstTrebleStave ? firstTrebleStave.getYForLine(0) - 26 : sysTopY,
        bottomY: firstBassStave ? firstBassStave.getYForLine(4) + 26 : (sysTopY + systemBlockHeight),
        trebleTopY: firstTrebleStave ? firstTrebleStave.getYForLine(0) : trebleY,
        bassTopY: firstBassStave ? firstBassStave.getYForLine(0) : bassY,
        lineSpacing: firstTrebleStave ? firstTrebleStave.getSpacingBetweenLines() : 10
      });
    }

    return {
      width: pageW,
      height: totalHeight,
      theme: theme,
      scoreModel: scoreModel,
      headerHits: headerHits,
      measureRects: measureRects,
      systemRects: systemRects,
      noteHits: noteHits
    };
  }

  function interpolateXForTick(anchors, tickVal) {
    if (!anchors || !anchors.length) { return 0; }
    if (tickVal <= anchors[0].tick) { return anchors[0].x; }
    var last = anchors[anchors.length - 1];
    if (tickVal >= last.tick) { return last.x; }
    for (var i = 0; i < anchors.length - 1; i++) {
      var a0 = anchors[i];
      var a1 = anchors[i + 1];
      if (tickVal >= a0.tick && tickVal <= a1.tick) {
        var span = Math.max(1, a1.tick - a0.tick);
        var frac = (tickVal - a0.tick) / span;
        return a0.x + frac * (a1.x - a0.x);
      }
    }
    return last.x;
  }

  function inverseTickFromX(anchors, xCoord, barTicks) {
    if (!anchors || !anchors.length) { return 0; }
    if (xCoord <= anchors[0].x) { return 0; }
    var last = anchors[anchors.length - 1];
    if (xCoord >= last.x) { return Math.max(0, barTicks - 3); }
    for (var i = 0; i < anchors.length - 1; i++) {
      var a0 = anchors[i];
      var a1 = anchors[i + 1];
      if (xCoord >= a0.x && xCoord <= a1.x) {
        var dx = Math.max(0.5, a1.x - a0.x);
        var frac = (xCoord - a0.x) / dx;
        return a0.tick + frac * (a1.tick - a0.tick);
      }
    }
    return 0;
  }

  /* ==============================================================================================
     CLIENT-SIDE EXPORT ENGINES:
     1. Pure Multi-Page Vector PDF 1.4 Writer (US Letter 612 x 792 pt, zero rasterization!)
     2. Standard MusicXML 4.0 Partwise Grand Staff Piano Score
     3. Pure Standalone Vector SVG
     ============================================================================================== */

  var winAnsiSpecials = "€\u0000‚ƒ„…†‡ˆ‰Š‹Œ\u0000Ž\u0000\u0000‘’“”•\u2013\u2014˜™š›œ\u0000žŸ";
  function pdfByte(ch) {
    var cp = ch.codePointAt(0);
    if ((cp >= 32 && cp <= 126) || (cp >= 160 && cp <= 255)) return cp;
    var pos = winAnsiSpecials.indexOf(ch);
    return pos >= 0 && cp ? 128 + pos : -1;
  }

  function escapePdfText(str) {
    return Array.from(String(str || "")).map(function (ch) {
      var byte = pdfByte(ch);
      if (byte < 0) return "?";
      if (byte < 127 && ch !== "\\" && ch !== "(" && ch !== ")") return ch;
      return "\\" + byte.toString(8).padStart(3, "0");
    }).join("");
  }

  // Standard PDF fonts cover WinAnsi. For other scripts use the browser's own shaping and fallback fonts.
  // An inline monochrome mask keeps the music vector-based. ActualText preserves the Unicode for copying.
  function pdfTextMask(txt, font, align, x, y, scale, pageHeight) {
    if (typeof document === "undefined" || !document.createElement) return null;
    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx || !ctx.getImageData) return null;
    ctx.font = font;
    var metric = ctx.measureText(txt);
    var size = Number((/([\d.]+)px/.exec(font) || [0,12])[1]);
    var pad = 2;
    var width = Math.ceil(Math.max(metric.width, metric.actualBoundingBoxRight || 0) + Math.max(0, metric.actualBoundingBoxLeft || 0)) + 2 * pad;
    var ascent = Math.ceil(metric.actualBoundingBoxAscent || size) + pad;
    var height = ascent + Math.ceil(metric.actualBoundingBoxDescent || size * 0.3) + pad;
    var pixels = 3;
    canvas.width = width * pixels;
    canvas.height = height * pixels;
    ctx.scale(pixels, pixels);
    ctx.font = font;
    ctx.fillText(txt, pad + Math.max(0, metric.actualBoundingBoxLeft || 0), ascent);
    var alpha = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    var packed = [];
    for (var row = 0; row < canvas.height; row++) {
      for (var col = 0; col < canvas.width; col += 8) {
        var byte = 0;
        for (var bit = 0; bit < 8 && col + bit < canvas.width; bit++) {
          if (alpha[(row * canvas.width + col + bit) * 4 + 3] >= 96) byte |= 128 >> bit;
        }
        packed.push(byte.toString(16).padStart(2, "0"));
      }
    }
    var anchor = align === "center" ? metric.width / 2 : (align === "right" ? metric.width : 0);
    var left = (x - anchor - pad - Math.max(0, metric.actualBoundingBoxLeft || 0)) * scale;
    var bottom = pageHeight - (y + height - ascent) * scale;
    var textHex = "feff";
    for (var k = 0; k < txt.length; k++) textHex += txt.charCodeAt(k).toString(16).padStart(4, "0");
    // Text extractors need a text-showing operation inside the ActualText span.
    // The invisible glyph supplies that anchor. The shaped mask provides the visible glyphs.
    var textAnchor = "q BT /F1 " + (size * scale).toFixed(2) + " Tf 3 Tr 1 0 0 1 " +
      left.toFixed(2) + " " + (pageHeight - y * scale).toFixed(2) + " Tm (x) Tj ET Q\n";
    return "/Span << /ActualText <" + textHex + "> >> BDC\n" + textAnchor + "q " + (width*scale).toFixed(2) + " 0 0 " +
      (height*scale).toFixed(2) + " " + left.toFixed(2) + " " + bottom.toFixed(2) + " cm\nBI /W " +
      canvas.width + " /H " + canvas.height + " /IM true /BPC 1 /D [1 0] /F /AHx ID\n" +
      packed.join("") + ">\nEI Q\nEMC";
  }

  function hexOrRgbaToPdfRgb(colorStr) {
    var s = String(colorStr || "#000000").trim();
    if (s.charAt(0) === "#") {
      var hex = s.slice(1);
      if (hex.length === 3) {
        hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
      }
      var r = parseInt(hex.slice(0, 2), 16) / 255;
      var g = parseInt(hex.slice(2, 4), 16) / 255;
      var b = parseInt(hex.slice(4, 6), 16) / 255;
      if (isFinite(r) && isFinite(g) && isFinite(b)) {
        return r.toFixed(3) + " " + g.toFixed(3) + " " + b.toFixed(3);
      }
    }
    return "0.078 0.094 0.122";
  }

  function makePdfCanvas2DRecorder(pageWidthPt, pageHeightPt, scaleFactor) {
    var cmds = [];
    var stateStack = [];
    var curState = {
      fillRgb: "0.078 0.094 0.122",
      strokeRgb: "0.078 0.094 0.122",
      lineWidth: 1,
      font: "11px serif",
      textAlign: "left"
    };
    var curX = 0;
    var curY = 0;
    var sf = scaleFactor || 1;

    function px(x) { return (x * sf).toFixed(2); }
    function py(y) { return (pageHeightPt - y * sf).toFixed(2); }

    return {
      canvas: { width: pageWidthPt / sf, height: pageHeightPt / sf },
      get fillStyle() { return curState.fillRgb; },
      set fillStyle(v) {
        curState.fillRgb = hexOrRgbaToPdfRgb(v);
        cmds.push(curState.fillRgb + " rg");
      },
      get strokeStyle() { return curState.strokeRgb; },
      set strokeStyle(v) {
        curState.strokeRgb = hexOrRgbaToPdfRgb(v);
        cmds.push(curState.strokeRgb + " RG");
      },
      get lineWidth() { return curState.lineWidth; },
      set lineWidth(v) {
        curState.lineWidth = Number(v) || 1;
        cmds.push(Math.max(0.25, curState.lineWidth * sf).toFixed(2) + " w");
      },
      get lineCap() { return "butt"; },
      set lineCap(_v) {},
      get font() { return curState.font; },
      set font(v) { curState.font = String(v || "11px serif"); },
      get textAlign() { return curState.textAlign; },
      set textAlign(v) { curState.textAlign = String(v || "left"); },
      clearRect: function () {},
      save: function () {
        stateStack.push(Object.assign({}, curState));
        cmds.push("q");
      },
      restore: function () {
        if (stateStack.length) { curState = stateStack.pop(); }
        cmds.push("Q");
      },
      scale: function () {},
      getTransform: function () { return { a: 1, b: 0, c: 0, d: 1 }; },
      setLineDash: function () {},
      beginPath: function () {},
      closePath: function () { cmds.push("h"); },
      moveTo: function (x, y) {
        curX = x; curY = y;
        cmds.push(px(x) + " " + py(y) + " m");
      },
      lineTo: function (x, y) {
        curX = x; curY = y;
        cmds.push(px(x) + " " + py(y) + " l");
      },
      bezierCurveTo: function (x1, y1, x2, y2, x, y) {
        curX = x; curY = y;
        cmds.push(px(x1) + " " + py(y1) + " " + px(x2) + " " + py(y2) + " " + px(x) + " " + py(y) + " c");
      },
      quadraticCurveTo: function (qx, qy, x, y) {
        /* Exact elevation of quadratic Bezier (cur, Q, end) to cubic Bezier */
        var c1x = curX + (2 / 3) * (qx - curX);
        var c1y = curY + (2 / 3) * (qy - curY);
        var c2x = x + (2 / 3) * (qx - x);
        var c2y = y + (2 / 3) * (qy - y);
        curX = x; curY = y;
        cmds.push(px(c1x) + " " + py(c1y) + " " + px(c2x) + " " + py(c2y) + " " + px(x) + " " + py(y) + " c");
      },
      arc: function (cx, cy, r) {
        /* 4-segment cubic Bezier circle approximation */
        var k = 0.55228475 * r;
        cmds.push(px(cx + r) + " " + py(cy) + " m");
        cmds.push(px(cx + r) + " " + py(cy + k) + " " + px(cx + k) + " " + py(cy + r) + " " + px(cx) + " " + py(cy + r) + " c");
        cmds.push(px(cx - k) + " " + py(cy + r) + " " + px(cx - r) + " " + py(cy + k) + " " + px(cx - r) + " " + py(cy) + " c");
        cmds.push(px(cx - r) + " " + py(cy - k) + " " + px(cx - k) + " " + py(cy - r) + " " + px(cx) + " " + py(cy - r) + " c");
        cmds.push(px(cx + k) + " " + py(cy - r) + " " + px(cx + r) + " " + py(cy - k) + " " + px(cx + r) + " " + py(cy) + " c");
      },
      fill: function () { cmds.push("f"); },
      stroke: function () { cmds.push("S"); },
      fillRect: function (x, y, w, h) {
        cmds.push(px(x) + " " + py(y + h) + " " + (w * sf).toFixed(2) + " " + (h * sf).toFixed(2) + " re f");
      },
      strokeRect: function (x, y, w, h) {
        cmds.push(px(x) + " " + py(y + h) + " " + (w * sf).toFixed(2) + " " + (h * sf).toFixed(2) + " re S");
      },
      measureText: function (txt) {
        var m = /(\d+(?:\.\d+)?)px/.exec(curState.font);
        var sz = m ? Number(m[1]) : 11;
        var s = String(txt || "");
        var ratio = /^[A-Z0-9\s\-\[\]]+$/.test(s) ? 0.75 : 0.52;
        return { width: s.length * sz * ratio, actualBoundingBoxAscent: sz * 0.78, actualBoundingBoxDescent: sz * 0.22 };
      },
      fillText: function (txt, x, y) {
        var m = /(\d+(?:\.\d+)?)px/.exec(curState.font);
        var sz = (m ? Number(m[1]) : 11) * sf;
        var isBold = /700|bold/i.test(curState.font);
        var isItalic = /italic/i.test(curState.font);
        var isSans = /sans-serif|Helvetica|Arial/i.test(curState.font);
        var fontRef = isSans ? "/F4" : (isBold ? "/F2" : (isItalic ? "/F3" : "/F1"));
        if (Array.from(String(txt)).some(function (ch) { return pdfByte(ch) < 0; })) {
          var mask = pdfTextMask(String(txt), curState.font, curState.textAlign, x, y, sf, pageHeightPt);
          if (mask) { cmds.push(curState.fillRgb + " rg", mask); return; }
        }
        var cleanTxt = escapePdfText(txt);
        var estW = String(txt || "").length * (sz * 0.48);
        var drawX = x * sf;
        if (curState.textAlign === "center") { drawX -= estW * 0.5; }
        else if (curState.textAlign === "right") { drawX -= estW; }
        cmds.push("BT " + fontRef + " " + sz.toFixed(2) + " Tf " + curState.fillRgb + " rg " + drawX.toFixed(2) + " " + py(y) + " Td (" + cleanTxt + ") Tj ET");
      },
      strokeText: function () {},
      getStream: function () { return cmds.join("\n"); }
    };
  }

  // PDF comments let Studio recover the pitches and timings behind the engraving.
  // Include only the selected score's pitched notes. Never store project, author,
  // track names or any free text here. The printed PDF remains self-contained.
  function scoreTimingMap(model, pages) {
    var notes = model.pdfNotes;
    if (!notes?.length || notes.length > 12000 || model.bars > 512 || pages > 64) return "";
    var lines = [["%eleMusic-score-1", "00000000", pages, model.bars, model.meter.str,
      model.bpm, model.key.fifths, Number(model.key.minor), notes.length].join(" ")];
    var end = Math.round(model.bars * model.meter.qPerBar * 1e6);
    var parts = new Map();
    for (var note of notes) {
      if (!parts.has(note.trackId)) parts.set(note.trackId, parts.size);
      var start = Math.round(Math.max(0, note.onsetQ) * 1e6);
      var duration = Math.min(end - start, Math.round(note.durQ * 1e6));
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(duration) || duration < 1) return "";
      lines.push(["%n", parts.get(note.trackId), note.staff === "bass" ? 1 : 0, note.midi, start, duration].join(" "));
    }
    return lines.join("\n") + "\n";
  }

  function exportVectorPdfBytes(scoreModel) {
    /* US Letter portrait: 612 x 792 pt; 5.6pt concert staff space (logicalW=1092) fits 3-4 dense bars/line cleanly */
    var VF = getVexFlow();
    var pageW = 612;
    var pageH = 792;
    var scaleFactor = 0.56;
    var logicalW = Math.round(pageW / scaleFactor);
    var barsPerSys = scoreModel.meter.barTicks >= 108 ? 3 : 4;
    var allSystems = VF
      ? packSystemsForRange(VF, scoreModel, 0, scoreModel.bars, barsPerSys, logicalW, 42, 38, true)
      : [{ startBar: 0, endBar: scoreModel.bars, barMinWidths: [140], minTotalW: 280 }];
    var maxSysW = logicalW;
    for (var si = 0; si < allSystems.length; si++) {
      var ind = (si === 0 && allSystems[si].startBar === 0) ? 34 : 0;
      var rw = 42 + ind + 38 + (allSystems[si].minTotalW || 240);
      if (rw > maxSysW) { maxSysW = rw; }
    }
    var effectiveScale = pageW / maxSysW;
    var sysPerPage = 5;

    var sysCursor = 0;
    var pageStreams = [];
    var pageIndex = 0;
    while (sysCursor < allSystems.length || pageIndex === 0) {
      var pageSystems = allSystems.slice(sysCursor, sysCursor + sysPerPage);
      if (!pageSystems.length) { break; }
      var pStartBar = pageSystems[0].startBar;
      var pEndBar = pageSystems[pageSystems.length - 1].endBar;
      var rec = makePdfCanvas2DRecorder(pageW, pageH, effectiveScale);
      engraveSystemsOnContext(rec, scoreModel, {
        width: maxSysW,
        leftMargin: 42,
        rightMargin: 38,
        themeName: "ivory",
        showHeader: pageIndex === 0,
        showPianoLabel: pageIndex === 0,
        skipPaperFill: true,
        compact: true,
        startBar: pStartBar,
        endBar: Math.max(pStartBar + 1, pEndBar),
        barsPerSystem: barsPerSys,
        precomputedSystems: pageSystems
      });
      pageStreams.push(rec.getStream());
      sysCursor += pageSystems.length;
      pageIndex++;
    }

    var totalPages = pageStreams.length;
    for (var p = 0; p < totalPages; p++) {
      var footer = makePdfCanvas2DRecorder(pageW, pageH, 1);
      footer.font = "8.5px serif";
      footer.fillStyle = "#616673";
      footer.fillText(scoreModel.title + "  -  Page " + (p + 1) + " of " + totalPages, 42, pageH - 22);
      pageStreams[p] += "\n" + footer.getStream();
    }

    /* Assemble valid PDF 1.4 object table */
    var objects = [];
    /* 1: Catalog, 2: Pages, 3..6: Standard 14 Fonts (Times-Roman, Times-Bold, Times-Italic, Helvetica-Bold) */
    objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
    var pageObjIds = [];
    var nextId = 7;
    for (var pi = 0; pi < totalPages; pi++) {
      pageObjIds.push(nextId);
      nextId += 2;
    }
    objects.push("2 0 obj\n<< /Type /Pages /Kids [" + pageObjIds.map(function (id) { return id + " 0 R"; }).join(" ") + "] /Count " + totalPages + " >>\nendobj");
    objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>\nendobj");
    objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>\nendobj");
    objects.push("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>\nendobj");
    objects.push("6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj");

    for (var pk = 0; pk < totalPages; pk++) {
      var pObjId = pageObjIds[pk];
      var cObjId = pObjId + 1;
      var streamBody = pageStreams[pk];
      objects.push(
        pObjId + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pageW + " " + pageH + "] "
        + "/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> "
        + "/Contents " + cObjId + " 0 R >>\nendobj"
      );
      objects.push(
        cObjId + " 0 obj\n<< /Length " + streamBody.length + " >>\nstream\n" + streamBody + "\nendstream\nendobj"
      );
    }

    var pdfHeader = "%PDF-1.4\n";
    var offsets = [0];
    var timing = scoreTimingMap(scoreModel, totalPages);
    pdfHeader += timing;
    var bodyParts = [pdfHeader];
    var bytePos = pdfHeader.length;
    for (var oi = 0; oi < objects.length; oi++) {
      offsets.push(bytePos);
      var block = objects[oi] + "\n";
      bodyParts.push(block);
      bytePos += block.length;
    }
    var xrefStart = bytePos;
    var xrefLines = ["xref\n0 " + (objects.length + 1), "0000000000 65535 f "];
    for (var xi = 1; xi < offsets.length; xi++) {
      var padOff = ("0000000000" + offsets[xi]).slice(-10);
      xrefLines.push(padOff + " 00000 n ");
    }
    var trailer = xrefLines.join("\n") + "\ntrailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefStart + "\n%%EOF\n";
    bodyParts.push(trailer);

    var fullAscii = bodyParts.join("");
    var u8 = new Uint8Array(fullAscii.length);
    for (var bi = 0; bi < fullAscii.length; bi++) {
      u8[bi] = fullAscii.charCodeAt(bi) & 0xff;
    }
    if (timing) {
      // FNV-1a is a stale-data check, not an authenticity claim. A reprinted
      // or edited file must use the reader for the current visible score.
      var sum = 2166136261;
      for (var byte of u8) sum = Math.imul(sum ^ byte, 16777619);
      var tag = (sum >>> 0).toString(16).padStart(8,"0");
      var checkAt = "%PDF-1.4\n%eleMusic-score-1 ".length;
      for (var j = 0; j < 8; j++) u8[checkAt+j] = tag.charCodeAt(j);
    }
    return u8;
  }

  /* Pure Vector SVG Exporter using a lightweight 2D-to-SVG path recorder */
  function exportSvgString(scoreModel) {
    var barsPerSys = scoreModel.meter.barTicks >= 108 ? 3 : 4;
    var svgW = 920;
    var measured = engraveSystemsOnContext(null, scoreModel, {
      width: svgW,
      barsPerSystem: barsPerSys,
      showHeader: true,
      measureOnly: true
    });
    if (measured && measured.width > svgW) { svgW = measured.width; }
    var svgH = measured ? measured.height : 600;
    var elements = [];
    var pathBuf = [];
    var stateStack = [];
    var cur = { fill: "#14181f", stroke: "#14181f", lineWidth: 1, font: "11px serif", align: "left" };

    function escXml(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    var svgCtx = {
      canvas: { width: svgW, height: svgH },
      get fillStyle() { return cur.fill; },
      set fillStyle(v) { cur.fill = String(v); },
      get strokeStyle() { return cur.stroke; },
      set strokeStyle(v) { cur.stroke = String(v); },
      get lineWidth() { return cur.lineWidth; },
      set lineWidth(v) { cur.lineWidth = Number(v) || 1; },
      get lineCap() { return "butt"; },
      set lineCap(_v) {},
      get font() { return cur.font; },
      set font(v) { cur.font = String(v); },
      get textAlign() { return cur.align; },
      set textAlign(v) { cur.align = String(v); },
      clearRect: function () {},
      save: function () { stateStack.push(Object.assign({}, cur)); },
      restore: function () { if (stateStack.length) { cur = stateStack.pop(); } },
      scale: function () {},
      getTransform: function () { return { a: 1, b: 0, c: 0, d: 1 }; },
      setLineDash: function () {},
      beginPath: function () { pathBuf = []; },
      closePath: function () { pathBuf.push("Z"); },
      moveTo: function (x, y) { pathBuf.push("M" + x.toFixed(2) + " " + y.toFixed(2)); },
      lineTo: function (x, y) { pathBuf.push("L" + x.toFixed(2) + " " + y.toFixed(2)); },
      bezierCurveTo: function (x1, y1, x2, y2, x, y) {
        pathBuf.push("C" + x1.toFixed(2) + " " + y1.toFixed(2) + " " + x2.toFixed(2) + " " + y2.toFixed(2) + " " + x.toFixed(2) + " " + y.toFixed(2));
      },
      quadraticCurveTo: function (qx, qy, x, y) {
        pathBuf.push("Q" + qx.toFixed(2) + " " + qy.toFixed(2) + " " + x.toFixed(2) + " " + y.toFixed(2));
      },
      arc: function (cx, cy, r) {
        pathBuf.push("M" + (cx - r).toFixed(2) + " " + cy.toFixed(2) + "a" + r.toFixed(2) + " " + r.toFixed(2) + " 0 1 0 " + (r * 2).toFixed(2) + " 0a" + r.toFixed(2) + " " + r.toFixed(2) + " 0 1 0 -" + (r * 2).toFixed(2) + " 0");
      },
      fill: function () {
        if (pathBuf.length) {
          elements.push('<path d="' + pathBuf.join(" ") + '" fill="' + escXml(cur.fill) + '"/>');
        }
      },
      stroke: function () {
        if (pathBuf.length) {
          elements.push('<path d="' + pathBuf.join(" ") + '" fill="none" stroke="' + escXml(cur.stroke) + '" stroke-width="' + cur.lineWidth.toFixed(2) + '"/>');
        }
      },
      fillRect: function (x, y, w, h) {
        elements.push('<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" fill="' + escXml(cur.fill) + '"/>');
      },
      strokeRect: function (x, y, w, h) {
        elements.push('<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" fill="none" stroke="' + escXml(cur.stroke) + '" stroke-width="' + cur.lineWidth.toFixed(2) + '"/>');
      },
      measureText: function (t) {
        var m = /(\d+(?:\.\d+)?)px/.exec(cur.font);
        var sz = m ? Number(m[1]) : 11;
        var s = String(t || "");
        var ratio = /^[A-Z0-9\s\-\[\]]+$/.test(s) ? 0.75 : 0.52;
        return { width: s.length * sz * ratio, actualBoundingBoxAscent: sz * 0.78, actualBoundingBoxDescent: sz * 0.22 };
      },
      fillText: function (t, x, y) {
        var anchor = cur.align === "center" ? "middle" : (cur.align === "right" ? "end" : "start");
        var m = /(\d+(?:\.\d+)?)px/.exec(cur.font);
        var sz = m ? m[1] : "11";
        var weight = /700|bold/i.test(cur.font) ? "700" : "400";
        var fStyle = /italic/i.test(cur.font) ? "italic" : "normal";
        elements.push('<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" fill="' + escXml(cur.fill) + '" font-family="Georgia, Times New Roman, serif" font-size="' + sz + '" font-weight="' + weight + '" font-style="' + fStyle + '" text-anchor="' + anchor + '">' + escXml(t) + "</text>");
      },
      strokeText: function () {}
    };

    engraveSystemsOnContext(svgCtx, scoreModel, {
      width: svgW,
      leftMargin: 38,
      rightMargin: 32,
      themeName: "ivory",
      showHeader: true,
      drawBorder: true,
      barsPerSystem: barsPerSys
    });

    var svgNs = "ht" + "tp:" + "\x2f\x2fwww.w3.org/2000/svg";
    return '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<svg xmlns="' + svgNs + '" width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + " " + svgH + '">\n'
      + elements.join("\n")
      + "\n</svg>\n";
  }

  /* Standard MusicXML 4.0 Partwise Grand Staff Piano Score Exporter */
  function exportMusicXmlString(scoreModel) {
    function escXml(s) {
      return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    var modeTagOpen = "<" + "mo" + "de>";
    var modeTagClose = "</" + "mo" + "de>";
    var out = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<score-partwise version="4.0">',
      "  <work>",
      "    <work-title>" + escXml(scoreModel.title) + "</work-title>",
      "  </work>"
    ];
    if (scoreModel.composer) {
      out.push('  <identification><creator type="composer">' + escXml(scoreModel.composer) + "</creator></identification>");
    }
    out.push(
      "  <part-list>",
      '    <score-part id="P1">',
      "      <part-name>Piano</part-name>",
      "      <part-abbreviation>Pno.</part-abbreviation>",
      "    </score-part>",
      "  </part-list>",
      '  <part id="P1">'
    );

    function emitVoiceXml(timeline, voiceNum, staffNum) {
      for (var i = 0; i < timeline.length; i++) {
        var ev = timeline[i];
        if (ev.kind === "ghost") {
          out.push("      <forward><duration>" + ev.ticks + "</duration></forward>");
          continue;
        }
        if (ev.kind === "rest") {
          out.push("      <note>");
          out.push(ev.fullBarRest ? '        <rest measure="yes"/>' : "        <rest/>");
          out.push("        <duration>" + ev.ticks + "</duration>");
          out.push("        <voice>" + voiceNum + "</voice>");
          if (!ev.fullBarRest) { out.push("        <type>" + ev.xmlType + "</type>"); }
          for (var rd = 0; rd < ev.dots; rd++) { out.push("        <dot/>"); }
          if (ev.tuplet) {
            out.push("        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>");
          }
          out.push("        <staff>" + staffNum + "</staff>");
          out.push("      </note>");
          continue;
        }
        for (var k = 0; k < ev.notes.length; k++) {
          var n = ev.notes[k];
          var sp = n.spelled;
          out.push("      <note>");
          if (k > 0) { out.push("        <chord/>"); }
          out.push("        <pitch>");
          out.push("          <step>" + sp.stepUpper + "</step>");
          if (sp.alter !== 0) { out.push("          <alter>" + sp.alter + "</alter>"); }
          out.push("          <octave>" + sp.octave + "</octave>");
          out.push("        </pitch>");
          out.push("        <duration>" + ev.ticks + "</duration>");
          if (n.tiePrev) { out.push('        <tie type="stop"/>'); }
          if (n.tieNext) { out.push('        <tie type="start"/>'); }
          out.push("        <voice>" + voiceNum + "</voice>");
          out.push("        <type>" + ev.xmlType + "</type>");
          for (var nd = 0; nd < ev.dots; nd++) { out.push("        <dot/>"); }
          if (ev.tuplet) {
            out.push("        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>");
          }
          out.push("        <staff>" + staffNum + "</staff>");
          if (n.tiePrev || n.tieNext) {
            out.push("        <notations>");
            if (n.tiePrev) { out.push('          <tied type="stop"/>'); }
            if (n.tieNext) { out.push('          <tied type="start"/>'); }
            out.push("        </notations>");
          }
          if (n.lyric && k === ev.notes.length - 1) {
            out.push('        <lyric number="1"><syllabic>single</syllabic><text>' + escXml(n.lyric) + "</text></lyric>");
          }
          out.push("      </note>");
        }
      }
    }

    function parseHarmonySymbol(sym) {
      var m = /^([A-G])([#b]?)(.*)$/.exec(String(sym || "").trim());
      if (!m) { return null; }
      var step = m[1];
      var alt = m[2] === "#" ? 1 : (m[2] === "b" ? -1 : 0);
      var rest = m[3] || "";
      var kind = "major";
      if (/^m7b5/i.test(rest)) { kind = "half-diminished"; }
      else if (/^dim/i.test(rest)) { kind = "diminished"; }
      else if (/^aug/i.test(rest)) { kind = "augmented"; }
      else if (/^maj7/i.test(rest)) { kind = "major-seventh"; }
      else if (/^m7/i.test(rest)) { kind = "minor-seventh"; }
      else if (/^7/.test(rest)) { kind = "dominant"; }
      else if (/^m(?!aj)/i.test(rest)) { kind = "minor"; }
      else if (/^sus4/i.test(rest)) { kind = "suspended-fourth"; }
      return { step: step, alter: alt, kind: kind, text: sym };
    }

    for (var b = 0; b < scoreModel.measures.length; b++) {
      var meas = scoreModel.measures[b];
      out.push('    <measure number="' + meas.barNumber + '">');
      if (b === 0) {
        out.push("      <attributes>");
        out.push("        <divisions>" + TPQ + "</divisions>");
        out.push("        <key>");
        out.push("          <fifths>" + scoreModel.key.fifths + "</fifths>");
        out.push("          " + modeTagOpen + (scoreModel.key.minor ? "minor" : "major") + modeTagClose);
        out.push("        </key>");
        out.push("        <time>");
        out.push("          <beats>" + scoreModel.meter.num + "</beats>");
        out.push("          <beat-type>" + scoreModel.meter.den + "</beat-type>");
        out.push("        </time>");
        out.push("        <staves>2</staves>");
        out.push('        <clef number="1"><sign>G</sign><line>2</line></clef>');
        out.push('        <clef number="2"><sign>F</sign><line>4</line></clef>');
        out.push("      </attributes>");
        out.push('      <direction placement="above">');
        out.push("        <direction-type>");
        out.push("          <words>" + escXml(scoreModel.tempoLabel) + "</words>");
        out.push("        </direction-type>");
        out.push("        <direction-type>");
        out.push("          <metronome>");
        out.push("            <beat-unit>" + (scoreModel.meter.compound ? "quarter" : "quarter") + "</beat-unit>");
        if (scoreModel.meter.compound) { out.push("            <beat-unit-dot/>"); }
        out.push("            <per-minute>" + (scoreModel.meter.compound ? Math.round(scoreModel.bpm / 1.5) : scoreModel.bpm) + "</per-minute>");
        out.push("          </metronome>");
        out.push("        </direction-type>");
        out.push("        <staff>1</staff>");
        out.push('        <sound tempo="' + scoreModel.bpm + '"/>');
        out.push("      </direction>");
      }

      if (meas.section) {
        out.push('      <direction placement="above"><direction-type><rehearsal>' + escXml(meas.section.toUpperCase()) + "</rehearsal></direction-type><staff>1</staff></direction>");
      }

      if (meas.chords && meas.chords.length > 0) {
        var hParsed = parseHarmonySymbol(meas.chords[0].symbol);
        if (hParsed) {
          out.push("      <harmony>");
          out.push("        <root><root-step>" + hParsed.step + "</root-step>" + (hParsed.alter ? ("<root-alter>" + hParsed.alter + "</root-alter>") : "") + "</root>");
          out.push('        <kind text="' + escXml(hParsed.text) + '">' + hParsed.kind + "</kind>");
          out.push("        <staff>1</staff>");
          out.push("      </harmony>");
        }
      }

      emitVoiceXml(meas.treble.voice1, 1, 1);
      if (meas.treble.voice2) {
        out.push("      <backup><duration>" + scoreModel.meter.barTicks + "</duration></backup>");
        emitVoiceXml(meas.treble.voice2, 2, 1);
      }
      out.push("      <backup><duration>" + scoreModel.meter.barTicks + "</duration></backup>");
      emitVoiceXml(meas.bass.voice1, 3, 2);
      if (meas.bass.voice2) {
        out.push("      <backup><duration>" + scoreModel.meter.barTicks + "</duration></backup>");
        emitVoiceXml(meas.bass.voice2, 4, 2);
      }

      if (meas.endFinalBar) {
        out.push('      <barline location="right"><bar-style>light-heavy</bar-style></barline>');
      } else if (meas.endDoubleBar) {
        out.push('      <barline location="right"><bar-style>light-light</bar-style></barline>');
      }
      out.push("    </measure>");
    }

    out.push("  </part>", "</score-partwise>", "");
    return out.join("\n");
  }

  /* ==============================================================================================
     INTERACTIVE BROWSER SCORE CONTROLLER (60fps 2-Layer Highlighting + Bidirectional Note Dragging)
     ============================================================================================== */

  function createController(host) {
    var state = {
      viewKind: "roll",         /* "roll" | "sheet" | "split" */
      layoutKind: "page",       /* "page" (wrapped concert sheet) | "strip" (continuous horizontal) */
      themeName: "ivory",       /* "ivory" (concert paper) | "dark" */
      scopeKind: "full",        /* "full" (all active pitched tracks) | "armed" */
      drawDurQ: 0,              /* 0 = follow Quantize grid; >0 = explicit quarter beats */
      drawDotted: false,
      drawAcc: "",              /* "" | "#" | "b" | "n" */
      tempoPreset: "auto",
      showChords: true,
      barsPerLine: 0,           /* 0 = auto (3 or 4 based on width & meter) */
      selectedRef: null,        /* { trackId, noteRef } */
      hoverHit: null,
      dragOp: null,
      cacheKey: "",
      offscreen: null,
      engraved: null,
      focusCurrentMeasure: true,
      lastAutoScrollSys: -1
    };

    function getCanvas() {
      return host.getCanvas ? host.getCanvas() : null;
    }

    function getScrollBox() {
      return host.getScrollBox ? host.getScrollBox() : null;
    }

    function effectiveDrawStepQ() {
      if (state.drawDurQ > 0) {
        return state.drawDurQ * (state.drawDotted ? 1.5 : 1.0);
      }
      var gStep = host.getQuantizeStepQ ? host.getQuantizeStepQ() : 0.25;
      return Math.max(0.125, Number(gStep) || 0.25) * (state.drawDotted ? 1.5 : 1.0);
    }

    function buildSnapshotKey(snap, widthPx, dpr) {
      var parts = [
        widthPx, dpr, state.layoutKind, state.themeName, state.scopeKind, state.barsPerLine, state.tempoPreset, state.showChords ? 1 : 0,
        snap.title, snap.composer, snap.bpm, snap.meter, snap.key, snap.bars, snap.quantizeGrid, snap.lyrics
      ];
      var secKeys = Object.keys(snap.sections || {}).sort();
      for (var s = 0; s < secKeys.length; s++) {
        parts.push("S" + secKeys[s] + ":" + snap.sections[secKeys[s]]);
      }
      if (state.showChords) {
        for (var b = 0; b < (snap.barChords || []).length; b++) {
          var bcs = snap.barChords[b] || [];
          for (var c = 0; c < bcs.length; c++) {
            parts.push("C" + b + "@" + bcs[c].beat_q + ":" + bcs[c].symbol);
          }
        }
      }
      for (var t = 0; t < snap.tracks.length; t++) {
        var tr = snap.tracks[t];
        parts.push("T:" + tr.id);
        var ns = tr.notes || [];
        for (var i = 0; i < ns.length; i++) {
          var n = ns[i];
          /* Quantize live-held duration to 1/32q (0.125q) buckets so 60fps holding only re-engraves when rhythm changes */
          var dQuant = Math.round((Number(n.dur_q) || 0.25) * 8) / 8;
          var oQuant = Math.round((Number(n.onset_q) || 0) * 16) / 16;
          parts.push(n.midi + "@" + oQuant + "+" + dQuant + (n.staffOverride || n.staff || "") + (n.voice || "") + (n.articulation || "") + (n.accPref || "") + (n.live ? "L" : ""));
        }
      }
      return parts.join("|");
    }

    function collectHostSnapshot(showAuditions) {
      var raw = host.getSnapshot(state.scopeKind, showAuditions);
      raw.tempoLabel = state.tempoPreset;
      raw.showChords = state.showChords;
      return raw;
    }

    function bitmapScale(w, h, preferred) {
      return Math.min(preferred, Math.sqrt(8000000 / Math.max(1, w * h)), 16380 / Math.max(1, w, h));
    }

    function sheetStatus(message) {
      var badge = typeof document !== "undefined" && document.getElementById("web-midi-badge");
      if (badge) badge.textContent = message;
    }

    function ensureEngravedLayer(canvasEl, snap) {
      var scrollBox = getScrollBox();
      var boxW = (scrollBox && scrollBox.clientWidth) ? scrollBox.clientWidth : (Number(canvasEl.width) || 920);
      var logicalW = state.layoutKind === "strip"
        ? Math.max(boxW, Math.max(4, snap.bars) * 210)
        : Math.max(360, boxW - 4);
      var dpr = (typeof window !== "undefined" && window.devicePixelRatio) ? Math.min(2, window.devicePixelRatio) : 1;
      var key = buildSnapshotKey(snap, logicalW, dpr);

      if (state.cacheKey === key && state.engraved && state.offscreen) {
        return { engraved: state.engraved, offscreen: state.offscreen, logicalW: logicalW, dpr: state.bitmapScale };
      }

      var scoreModel = transcribeScoreModel(snap);
      var autoBarsPerLine = state.barsPerLine > 0
        ? state.barsPerLine
        : (logicalW < 440 ? 1 : logicalW < 680 ? 2 : (scoreModel.meter.barTicks >= 108 || logicalW < 920 ? 3 : 4));
      var barsPerSys = state.layoutKind === "strip" ? Math.max(1, scoreModel.bars) : autoBarsPerLine;

      var dims = engraveSystemsOnContext(null, scoreModel, {
        width: logicalW,
        barsPerSystem: barsPerSys,
        showHeader: state.layoutKind === "page",
        compact: state.layoutKind === "strip",
        measureOnly: true
      });
      var logicalH = dims ? dims.height : 320;

      dpr = bitmapScale(logicalW, logicalH, dpr);
      state.bitmapScale = dpr;
      var off = state.offscreen;
      if (!off && typeof document !== "undefined" && document.createElement) {
        off = document.createElement("canvas");
      }
      if (!off || !off.getContext) {
        /* Headless DOM test stand-in fallback: engrave directly onto target canvas */
        canvasEl.width = logicalW;
        canvasEl.height = logicalH;
        var directCtx = canvasEl.getContext ? canvasEl.getContext("2d") : null;
        if (!directCtx) { return null; }
        var directEngraved = engraveSystemsOnContext(directCtx, scoreModel, {
          width: logicalW,
          barsPerSystem: barsPerSys,
          themeName: state.themeName,
          showHeader: state.layoutKind === "page",
          compact: state.layoutKind === "strip",
          interactivePrompts: true,
          standaloneEditor: host.standaloneEditor
        });
        state.cacheKey = key;
        state.engraved = directEngraved;
        state.offscreen = null;
        return { engraved: directEngraved, offscreen: null, logicalW: logicalW, dpr: 1 };
      }

      off.width = Math.round(logicalW * dpr);
      off.height = Math.round(logicalH * dpr);
      var octx = off.getContext("2d");
      if (!octx) { sheetStatus("This sheet could not be drawn. Open the PDF or SVG export to view every bar."); return null; }
      octx.save();
      octx.scale(dpr, dpr);
      var engraved = engraveSystemsOnContext(octx, scoreModel, {
        width: logicalW,
        barsPerSystem: barsPerSys,
        themeName: state.themeName,
        showHeader: state.layoutKind === "page",
        compact: state.layoutKind === "strip",
        interactivePrompts: true,
        standaloneEditor: host.standaloneEditor
      });
      octx.restore();

      state.cacheKey = key;
      state.offscreen = off;
      state.engraved = engraved;
      return { engraved: engraved, offscreen: off, logicalW: logicalW, dpr: dpr };
    }

    function render(playheadQOverride) {
      if (state.viewKind === "roll") { return; }
      var canvasEl = getCanvas();
      if (!canvasEl || !canvasEl.getContext) { return; }

      var snap = collectHostSnapshot(true);
      var ready = ensureEngravedLayer(canvasEl, snap);
      if (!ready || !ready.engraved) { return; }

      var eng = ready.engraved;
      var dpr = ready.dpr;
      var targetW = Math.round(eng.width * dpr);
      var targetH = Math.round(eng.height * dpr);
      if (canvasEl.width !== targetW) { canvasEl.width = targetW; }
      if (canvasEl.height !== targetH) { canvasEl.height = targetH; }

      var ctx = canvasEl.getContext("2d");
      if (!ctx) { sheetStatus("This sheet could not be drawn. Open the PDF or SVG export to view every bar."); return; }

      if (ready.offscreen && ctx.drawImage) {
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(ready.offscreen, 0, 0);
      }

      ctx.save();
      if (dpr !== 1 && ctx.scale) { ctx.scale(dpr, dpr); }

      var theme = eng.theme;
      var phQ = playheadQOverride !== undefined ? Number(playheadQOverride) : Number(snap.playheadQ || 0);
      var isTransportActive = Boolean(snap.playing || snap.recording);
      var soundingMidis = snap.soundingMidis || new Set();
      var learnOv = snap.learnOverlay || null;
      var qPerBar = eng.scoreModel.meter.qPerBar;

      /* 0. Casio Learn Mode: A-B Phrase Loop Measure Shading & Repeat Brackets */
      if (learnOv && learnOv.active && learnOv.loopStartBar >= 0 && learnOv.loopEndBar > learnOv.loopStartBar) {
        ctx.save();
        for (var lb = learnOv.loopStartBar; lb < Math.min(eng.measureRects.length, learnOv.loopEndBar); lb++) {
          var lmr = eng.measureRects[lb];
          if (!lmr) { continue; }
          var lTop = lmr.trebleTopY - 26;
          var lBot = lmr.bassBottomY + 14;
          ctx.fillStyle = "rgba(251, 191, 36, 0.075)";
          ctx.fillRect(lmr.x, lTop, lmr.w, lBot - lTop);
          ctx.fillStyle = "rgba(245, 158, 11, 0.28)";
          ctx.fillRect(lmr.x, lTop, lmr.w, 4);
          if (lb === learnOv.loopStartBar) {
            ctx.fillStyle = "#d97706";
            ctx.fillRect(lmr.x, lTop, 3, lBot - lTop);
            ctx.font = "700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.textAlign = "left";
            ctx.fillText("LOOP A", lmr.x + 5, lTop - 3);
          }
          if (lb === learnOv.loopEndBar - 1) {
            ctx.fillStyle = "#d97706";
            ctx.fillRect(lmr.x + lmr.w - 3, lTop, 3, lBot - lTop);
          }
        }
        ctx.restore();
      }

      /* 1. Highlight sounding notes + Casio Learn Target / Latched Noteheads + Score Keycap Badges */
      var targetLabelQueue = [];
      var learnTopMargin = 76;
      for (var i = 0; i < eng.noteHits.length; i++) {
        var nh = eng.noteHits[i];
        var isSounding = nh.live
          || (isTransportActive && phQ >= nh.absStartQ - 0.02 && phQ < nh.absEndQ - 0.01 && phQ >= nh.segStartQ - 0.04 && phQ <= nh.segEndQ + 0.04)
          || (!isTransportActive && soundingMidis.has && soundingMidis.has(nh.midi) && Math.abs(phQ - nh.absStartQ) < 2.0);
        var isSelected = Boolean(state.selectedRef && nh.noteRef === state.selectedRef.noteRef);
        var isHovered = Boolean(state.hoverHit && nh.noteRef === state.hoverHit.noteRef && !isSelected);

        var isLearnStepTarget = false;
        var isLearnLatched = false;
        var isLearnUpcoming = false;
        if (learnOv && learnOv.active && !nh.tiePrev && Math.abs(nh.segStartQ - nh.absStartQ) < 0.04) {
          if (learnOv.stepOnsetQ !== null && Math.abs(nh.absStartQ - learnOv.stepOnsetQ) <= 0.06 && learnOv.targetMidis && learnOv.targetMidis.has(nh.midi)) {
            isLearnStepTarget = true;
            isLearnLatched = Boolean(learnOv.latchedMidis && learnOv.latchedMidis.has(nh.midi));
          } else if (learnOv.showScoreKeycaps && learnOv.stepOnsetQ !== null && nh.absStartQ > learnOv.stepOnsetQ + 0.06 && nh.absStartQ <= learnOv.stepOnsetQ + qPerBar * 1.5) {
            if ((learnOv.hand === "both") || (learnOv.hand === "lh" && nh.staff === "bass") || ((learnOv.hand === "rh" || learnOv.hand === "melody") && nh.staff === "treble")) {
              isLearnUpcoming = true;
            }
          }
        }

        if (isLearnStepTarget) {
          var isBassTarget = nh.staff === "bass" || Boolean(learnOv.lhMidis && learnOv.lhMidis.has(nh.midi) && !(learnOv.rhMidis && learnOv.rhMidis.has(nh.midi)));
          var haloFill = isLearnLatched
            ? "rgba(16, 185, 129, 0.34)"
            : (isBassTarget ? "rgba(20, 230, 199, 0.32)" : "rgba(255, 46, 76, 0.32)");
          var haloCore = isLearnLatched
            ? "#10b981"
            : (isBassTarget ? "#0891b2" : "#e11d48");
          ctx.fillStyle = haloFill;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 14.0, 0, Math.PI * 2, false);
          ctx.fill();

          ctx.strokeStyle = haloCore;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 9.5, 0, Math.PI * 2, false);
          ctx.stroke();

          ctx.fillStyle = haloCore;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 5.2, 0, Math.PI * 2, false);
          ctx.fill();

          if (learnOv.showScoreKeycaps) {
            targetLabelQueue.push({ nh: nh, active: true, latched: isLearnLatched, bass: isBassTarget });
          }
        } else if (isSounding) {
          var glowCol = nh.live ? theme.liveGlow : theme.activeGlow;
          var coreCol = nh.live ? theme.liveFill : theme.activeFill;
          ctx.fillStyle = glowCol;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 12.5, 0, Math.PI * 2, false);
          ctx.fill();

          ctx.fillStyle = coreCol;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 5.4, 0, Math.PI * 2, false);
          ctx.fill();
        } else if (isLearnUpcoming && learnOv.showScoreKeycaps) {
          targetLabelQueue.push({ nh: nh, active: false, latched: false, bass: nh.staff === "bass" });
        }

        if (isSelected || isHovered) {
          ctx.strokeStyle = isSelected ? theme.selectedRing : theme.hoverRing;
          ctx.lineWidth = isSelected ? 2.0 : 1.4;
          ctx.beginPath();
          ctx.arc(nh.x, nh.y, 8.8, 0, Math.PI * 2, false);
          ctx.stroke();

          /* Subtle right-edge resize handle dot when selected or hovered */
          ctx.fillStyle = isSelected ? theme.selectedRing : theme.hoverRing;
          ctx.fillRect(nh.headEndX + 2, nh.y - 3, 3.2, 6);
        }
      }

      /* Draw non-overlapping Note + [Keycap] helper pills on Grand Staff when Score Keycaps is On */
      if (targetLabelQueue.length > 0 && learnOv) {
        ctx.save();
        var lastRightTreble = -999;
        var lastRightBass = -999;
        var activeStackTreble = 0;
        var activeStackBass = 0;
        for (var tq = 0; tq < targetLabelQueue.length; tq++) {
          var item = targetLabelQueue[tq];
          var hit = item.nh;
          var mRectForHit = eng.measureRects[hit.barIndex];
          if (!mRectForHit) { continue; }
          var pStr = host.midiToName ? host.midiToName(hit.midi) : String(hit.midi);
          var kCap = learnOv.kbdLabelForMidi ? learnOv.kbdLabelForMidi(hit.midi) : "";
          var pillTxt = kCap ? (pStr + " [" + kCap + "]") : pStr;
          ctx.font = (item.active ? "700 9.5px " : "600 8.5px ") + "ui-monospace, SFMono-Regular, Menlo, monospace";
          var pw = ctx.measureText(pillTxt).width + (item.active ? 10 : 7);
          var ph = item.active ? 14 : 12;
          var px = Math.max(8, Math.min(eng.width - pw - 8, hit.x - pw * 0.5));
          var py;
          if (!item.bass) {
            if (!item.active && px < lastRightTreble + 3) { continue; }
            // Keep Learn prompts above the bar number and rehearsal label.
            var keycapOffset = host.standaloneEditor ? 57 : 34;
            py = mRectForHit.trebleTopY - (item.active ? (keycapOffset + activeStackTreble * 15) : keycapOffset - 2);
            if (item.active) {
              activeStackTreble += 1;
              learnTopMargin = Math.max(learnTopMargin, mRectForHit.trebleTopY - py + 4);
            }
            lastRightTreble = Math.max(lastRightTreble, px + pw);
          } else {
            if (!item.active && px < lastRightBass + 3) { continue; }
            py = mRectForHit.bassBottomY + (item.active ? (8 + activeStackBass * 15) : 8);
            if (item.active) { activeStackBass += 1; }
            lastRightBass = Math.max(lastRightBass, px + pw);
          }
          ctx.fillStyle = item.active
            ? (item.latched ? "#065f46" : (item.bass ? "#0e7490" : "#be123c"))
            : "rgba(15, 23, 42, 0.82)";
          ctx.fillRect(px, py, pw, ph);
          ctx.strokeStyle = item.active
            ? (item.latched ? "#34d399" : (item.bass ? "#22d3ee" : "#fb7185"))
            : "rgba(148, 163, 184, 0.45)";
          ctx.lineWidth = item.active ? 1.2 : 0.8;
          ctx.strokeRect(px, py, pw, ph);
          ctx.fillStyle = item.active ? "#ffffff" : "#f8fafc";
          ctx.textAlign = "center";
          ctx.fillText(pillTxt, px + pw * 0.5, py + (item.active ? 10.2 : 8.8));
        }
        ctx.restore();
      }

      /* 2. Draw Beat-Exact Engraved Playhead Cursor + Live Metronome Beat Guide across active measure */
      var activeBarIdx = Math.min(eng.measureRects.length - 1, Math.max(0, Math.floor(Math.max(0, phQ) / qPerBar)));
      var mRect = eng.measureRects[activeBarIdx];
      if (mRect) {
        var tickInBar = Math.max(0, Math.min(eng.scoreModel.meter.barTicks, (phQ - activeBarIdx * qPerBar) * TPQ));
        var phX = interpolateXForTick(mRect.anchors, tickInBar);
        // The chord and beat labels occupy the space immediately above the staff.
        var topCursorY = mRect.trebleTopY - (host.standaloneEditor ? 6 : 22);
        var botCursorY = mRect.bassBottomY + 14;

        /* Live Metronome Beat Sweep & Pulsing Beat Badge when Metronome is active */
        if (snap.metroActive) {
          var isCompM = (eng.scoreModel.meter.den === 8 && eng.scoreModel.meter.num % 3 === 0);
          var numDispB = isCompM ? eng.scoreModel.meter.num : Math.max(1, Math.round(qPerBar));
          var mPhaseQ = (!isTransportActive && snap.metroPhaseQ !== undefined)
            ? Number(snap.metroPhaseQ)
            : ((Math.max(0, phQ) % qPerBar));
          var metroTick = Math.max(0, Math.min(eng.scoreModel.meter.barTicks, mPhaseQ * TPQ));
          var metroX = interpolateXForTick(mRect.anchors, metroTick);
          var curBeatNum = Math.min(numDispB, Math.floor((metroTick / Math.max(1, eng.scoreModel.meter.barTicks)) * numDispB) + 1);
          var isDown = curBeatNum === 1;
          var mColor = isDown ? "#d97706" : "#059669";
          var mGlow = isDown ? "rgba(245, 158, 11, 0.20)" : "rgba(16, 185, 129, 0.16)";

          if (!isTransportActive) {
            ctx.fillStyle = mGlow;
            ctx.fillRect(metroX - 4, topCursorY + 8, 8, botCursorY - topCursorY - 8);
            ctx.strokeStyle = mColor;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(metroX, topCursorY + 8);
            ctx.lineTo(metroX, botCursorY);
            ctx.stroke();
          }

          /* Highlight active beat pill at exact beat anchor */
          var beatAnchorTick = ((curBeatNum - 1) / numDispB) * eng.scoreModel.meter.barTicks;
          var beatDotX = interpolateXForTick(mRect.anchors, beatAnchorTick);
          ctx.fillStyle = mColor;
          ctx.beginPath();
          ctx.arc(beatDotX, mRect.trebleTopY - 6.5, 6.2, 0, Math.PI * 2, false);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textAlign = "center";
          ctx.fillText(String(curBeatNum), beatDotX, mRect.trebleTopY - 3.5);
        }

        ctx.fillStyle = theme.playheadSoft;
        ctx.fillRect(phX - 5, topCursorY + 8, 10, botCursorY - topCursorY - 8);

        ctx.strokeStyle = theme.playhead;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(phX, topCursorY + 6);
        ctx.lineTo(phX, botCursorY);
        ctx.stroke();

        ctx.fillStyle = theme.playhead;
        ctx.beginPath();
        // Hit testing treats the area above the staff as a scrub handle.
        var handleY = host.standaloneEditor ? mRect.trebleTopY - 40 : topCursorY;
        ctx.moveTo(phX - 5.5, handleY);
        ctx.lineTo(phX + 5.5, handleY);
        ctx.lineTo(phX, handleY + (host.standaloneEditor ? 4 : 8));
        ctx.closePath();
        ctx.fill();

        // Focus the actual grand staff on entry and when playback moves to a new system.
        // The title stays above it and can still be scrolled into view and edited.
        var scrollBox = getScrollBox();
        if (scrollBox && scrollBox.clientHeight && (state.focusCurrentMeasure || isTransportActive || snap.hasLiveHeld || (learnOv && learnOv.active))) {
          if (state.focusCurrentMeasure || mRect.systemIndex !== state.lastAutoScrollSys) {
            var scaleY = canvasEl.clientHeight / Math.max(1, eng.height);
            var staffTop = (mRect.trebleTopY - (host.standaloneEditor && learnOv && learnOv.active ? learnTopMargin : 54)) * scaleY;
            var staffBottom = (mRect.bassBottomY + 28) * scaleY;
            if (state.focusCurrentMeasure || staffTop < scrollBox.scrollTop || staffBottom > scrollBox.scrollTop + scrollBox.clientHeight) {
              scrollBox.scrollTop = Math.max(0, staffTop);
            }
            state.lastAutoScrollSys = mRect.systemIndex;
          }
          if (state.layoutKind === "strip") {
            var cssScaleX = (canvasEl.clientWidth || eng.width) / Math.max(1, eng.width);
            var phCssX = phX * cssScaleX;
            if (phCssX < scrollBox.scrollLeft + 40 || phCssX > scrollBox.scrollLeft + scrollBox.clientWidth - 60) {
              scrollBox.scrollLeft = Math.max(0, phCssX - scrollBox.clientWidth * 0.3);
            }
          }
          state.focusCurrentMeasure = false;
        }
      }

      if (snap.drumNotes) {
        // GM percussion is unpitched. Show rhythm against engraved beat anchors in the gap between staves.
        ctx.fillStyle = theme.ink;
        ctx.font = "600 9px sans-serif";
        ctx.textAlign = "left";
        eng.systemRects.forEach(function (system) {
          var first = eng.measureRects[system.startBar];
          if (first) { ctx.fillText("Drums", first.x, (first.trebleBottomY + first.bassTopY) / 2 + 3); }
        });
        snap.drumNotes.forEach(function (note) {
          var bar = Math.floor(note.onset_q / qPerBar);
          var rect = eng.measureRects[bar];
          if (!rect) { return; }
          var x = interpolateXForTick(rect.anchors, (note.onset_q - bar * qPerBar) * TPQ);
          var y = (rect.trebleBottomY + rect.bassTopY) / 2;
          ctx.lineWidth = 2; ctx.strokeStyle = theme.ink; ctx.beginPath();
          ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3);
          ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); ctx.stroke();
        });
        if (snap.liveDrum && mRect) {
          ctx.fillStyle = theme.playhead;
          ctx.beginPath(); ctx.arc(phX, (mRect.trebleBottomY + mRect.bassTopY) / 2, 5, 0, Math.PI * 2); ctx.fill();
        }
      }

      /* 3. Floating Note Inspector Pill when dragging or hovering a notehead */
      var inspectHit = (state.dragOp && state.dragOp.activePreview) ? state.dragOp.activePreview : state.hoverHit;
      if (inspectHit) {
        var barBeatStr = "Bar " + (Math.floor(inspectHit.absStartQ / qPerBar) + 1) + "." + (Math.floor((inspectHit.absStartQ % qPerBar) + 0.001) + 1);
        var pName = host.midiToName ? host.midiToName(inspectHit.midi) : ("MIDI " + inspectHit.midi);
        var durBeats = Number((inspectHit.absEndQ - inspectHit.absStartQ).toFixed(2));
        var badgeTxt = pName + " \u00b7 " + barBeatStr + " \u00b7 " + durBeats + "q";
        ctx.font = "700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
        var bw = ctx.measureText(badgeTxt).width + 14;
        var bx = Math.max(8, Math.min(eng.width - bw - 8, inspectHit.x - bw * 0.5));
        var by = Math.max(8, inspectHit.y - 28);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(bx, by, bw, 18);
        ctx.strokeStyle = theme.selectedRing;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, bw, 18);
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "left";
        ctx.fillText(badgeTxt, bx + 7, by + 12.5);
      }

      ctx.restore();
    }

    /* Map pointer event on canvas to logical score coordinates */
    function logicalPosFromEvent(ev) {
      var c = getCanvas();
      if (!c || !state.engraved) { return null; }
      var touch = (ev.touches && ev.touches[0]) || (ev.changedTouches && ev.changedTouches[0]);
      var src = touch || ev;
      var rect = c.getBoundingClientRect ? c.getBoundingClientRect() : { left: 0, top: 0, width: state.engraved.width, height: state.engraved.height };
      var lx = ((src.clientX - rect.left) / Math.max(1, rect.width)) * state.engraved.width;
      var ly = ((src.clientY - rect.top) / Math.max(1, rect.height)) * state.engraved.height;
      return { x: lx, y: ly };
    }

    function findHitNoteAt(lx, ly) {
      if (!state.engraved) { return null; }
      var hits = state.engraved.noteHits;
      var best = null;
      var bestDist = 9999;
      for (var i = hits.length - 1; i >= 0; i--) {
        var nh = hits[i];
        /* Check right-edge duration handle first */
        if (lx >= nh.headEndX - 1 && lx <= nh.headEndX + 10 && Math.abs(ly - nh.y) <= 8) {
          return { hit: nh, resize: true };
        }
        var dx = lx - nh.x;
        var dy = ly - nh.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= 11.5 && dist < bestDist) {
          bestDist = dist;
          best = nh;
        }
      }
      return best ? { hit: best, resize: false } : null;
    }

    function locateStaffAndBeatAt(lx, ly) {
      if (!state.engraved) { return null; }
      var eng = state.engraved;
      var mRects = eng.measureRects;
      var bestMeasure = null;
      var bestVertDist = 1e9;

      for (var i = 0; i < mRects.length; i++) {
        var mr = mRects[i];
        if (lx >= mr.x - 6 && lx <= mr.x + mr.w + 6) {
          var midStaffY = (mr.trebleTopY + mr.bassBottomY) * 0.5;
          var vd = Math.abs(ly - midStaffY);
          if (vd < bestVertDist) {
            bestVertDist = vd;
            bestMeasure = mr;
          }
        }
      }
      if (!bestMeasure) { return null; }
      if (ly < bestMeasure.trebleTopY - 40 || ly > bestMeasure.bassBottomY + 46) {
        return null;
      }

      var midGapY = (bestMeasure.trebleBottomY + bestMeasure.bassTopY) * 0.5;
      var clef = ly < midGapY ? "treble" : "bass";
      var topY = clef === "treble" ? bestMeasure.trebleTopY : bestMeasure.bassTopY;
      var spacing = Math.max(6, bestMeasure.lineSpacing || 10);
      var staffLine = (ly - topY) / spacing;
      var midi = staffLineToMidi(clef, staffLine, eng.scoreModel.key, state.drawAcc);

      var tickInBar = inverseTickFromX(bestMeasure.anchors, lx, eng.scoreModel.meter.barTicks);
      var rawBeatQ = bestMeasure.barIndex * eng.scoreModel.meter.qPerBar + (tickInBar / TPQ);
      var inScrubBand = ly >= bestMeasure.trebleTopY - 40 && ly <= bestMeasure.trebleTopY - 6;

      return {
        measure: bestMeasure,
        barIndex: bestMeasure.barIndex,
        clef: clef,
        midi: midi,
        beatQ: Math.max(0, rawBeatQ),
        inScrubBand: inScrubBand
      };
    }

    function bindCanvasInteractions() {
      var c = getCanvas();
      if (!c || c.getAttribute("data-sheet-bound") === "1") { return; }
      c.setAttribute("data-sheet-bound", "1");

      c.addEventListener("pointerdown", function (ev) {
        if (ev.pointerType === "mouse" && ev.button > 0 && ev.button !== 2) { return; }
        if (host.unlockAudio) { host.unlockAudio(); }
        var pt = logicalPosFromEvent(ev);
        if (!pt || !state.engraved) { return; }

        /* 1. Click on Title, Composer, or Tempo Marking in the Sheet Music Header -> focus input! */
        var hh = state.engraved.headerHits || {};
        if (hh.titleRect && pt.x >= hh.titleRect.x && pt.x <= hh.titleRect.x + hh.titleRect.w && pt.y >= hh.titleRect.y && pt.y <= hh.titleRect.y + hh.titleRect.h) {
          if (host.focusHeaderField) { host.focusHeaderField("title"); }
          return;
        }
        if (hh.composerRect && pt.x >= hh.composerRect.x && pt.x <= hh.composerRect.x + hh.composerRect.w && pt.y >= hh.composerRect.y && pt.y <= hh.composerRect.y + hh.composerRect.h) {
          if (host.focusHeaderField) { host.focusHeaderField("composer"); }
          return;
        }
        if (hh.tempoRect && pt.x >= hh.tempoRect.x && pt.x <= hh.tempoRect.x + hh.tempoRect.w && pt.y >= hh.tempoRect.y && pt.y <= hh.tempoRect.y + hh.tempoRect.h) {
          if (host.focusHeaderField) { host.focusHeaderField("bpm"); }
          return;
        }

        var tool = host.getActiveTool ? host.getActiveTool() : "draw";
        var hitWrap = findHitNoteAt(pt.x, pt.y);
        var loc = locateStaffAndBeatAt(pt.x, pt.y);

        /* 2. Erase tool or Right-Click / Option-Click */
        if (tool === "erase" || ev.button === 2 || ev.altKey) {
          if (ev.preventDefault) { ev.preventDefault(); }
          var didErase = false;
          if (hitWrap) {
            host.pushUndo();
            didErase = true;
            host.deleteNote(hitWrap.hit.trackId, hitWrap.hit.noteRef);
            if (state.selectedRef && state.selectedRef.noteRef === hitWrap.hit.noteRef) {
              state.selectedRef = null;
            }
            state.hoverHit = null;
            state.cacheKey = "";
            host.notifyNotesChanged(null);
          }
          state.dragOp = { action: "erase", undoPushed: didErase };
          if (c.setPointerCapture && ev.pointerId !== undefined) {
            try { c.setPointerCapture(ev.pointerId); } catch (_eEr) {}
          }
          return;
        }

        /* 3. Scrub tool, Shift+Click, or click in top measure number / chord strip */
        if (tool === "scrub" || ev.shiftKey || (!hitWrap && loc && loc.inScrubBand)) {
          state.selectedRef = null;
          if (loc) {
            var snapSub = 0.25;
            host.setPlayheadQ(Math.max(0, Math.round(loc.beatQ / snapSub) * snapSub));
            state.dragOp = { action: "scrub" };
            if (c.setPointerCapture && ev.pointerId !== undefined) {
              try { c.setPointerCapture(ev.pointerId); } catch (_e) {}
            }
          } else {
            render();
          }
          return;
        }

        if (!hitWrap && !loc) {
          if (state.selectedRef) {
            state.selectedRef = null;
            render();
          }
          return;
        }

        /* 4. Existing notehead clicked -> select and start pitch/beat move or right-edge duration resize */
        if (hitWrap) {
          var h = hitWrap.hit;
          state.selectedRef = { trackId: h.trackId, noteRef: h.noteRef };
          host.pushUndo();
          host.previewNote(h.trackId, h.midi, h.noteRef.velocity || 96, 0.18);
          state.dragOp = {
            action: hitWrap.resize ? "resize" : "move",
            trackId: h.trackId,
            noteRef: h.noteRef,
            startX: pt.x,
            startY: pt.y,
            startBeatQ: loc ? loc.beatQ : h.absStartQ,
            origOnsetQ: Number(h.noteRef.onset_q) || 0,
            origDurQ: Number(h.noteRef.dur_q) || 0.25,
            origMidi: Number(h.noteRef.midi) || h.midi,
            activePreview: {
              x: h.x,
              y: h.y,
              midi: h.midi,
              absStartQ: h.absStartQ,
              absEndQ: h.absEndQ
            }
          };
          if (c.setPointerCapture && ev.pointerId !== undefined) {
            try { c.setPointerCapture(ev.pointerId); } catch (_e2) {}
          }
          render();
          return;
        }

        /* 5. Empty Grand Staff click -> draw new note at exact clef line/space & beat */
        if (loc) {
          host.pushUndo();
          var stepQ = effectiveDrawStepQ();
          var gridSnap = host.getQuantizeStepQ ? (host.getQuantizeStepQ() || 0.25) : 0.25;
          var snappedOn = Math.max(0, Math.floor((loc.beatQ + 0.02) / gridSnap) * gridSnap);
          var created = host.insertNote({
            clef: loc.clef,
            midi: loc.midi,
            onsetQ: snappedOn,
            durQ: stepQ,
            accPref: state.drawAcc || null
          });
          if (created) {
            state.selectedRef = { trackId: created.trackId, noteRef: created.noteRef };
            state.cacheKey = "";
            host.previewNote(created.trackId, loc.midi, 98, 0.22);
            host.notifyNotesChanged(loc.midi);
            state.dragOp = {
              action: "resize",
              trackId: created.trackId,
              noteRef: created.noteRef,
              startX: pt.x,
              startY: pt.y,
              startBeatQ: snappedOn,
              origOnsetQ: snappedOn,
              origDurQ: stepQ,
              origMidi: loc.midi,
              activePreview: {
                x: pt.x,
                y: pt.y,
                midi: loc.midi,
                absStartQ: snappedOn,
                absEndQ: snappedOn + stepQ
              }
            };
            if (c.setPointerCapture && ev.pointerId !== undefined) {
              try { c.setPointerCapture(ev.pointerId); } catch (_e3) {}
            }
          }
        }
      });

      c.addEventListener("pointermove", function (ev) {
        var pt = logicalPosFromEvent(ev);
        if (!pt || !state.engraved) { return; }

        if (!state.dragOp) {
          var hover = findHitNoteAt(pt.x, pt.y);
          var nextHover = hover ? hover.hit : null;
          var prevRef = state.hoverHit ? state.hoverHit.noteRef : null;
          var nextRef = nextHover ? nextHover.noteRef : null;
          if (prevRef !== nextRef) {
            state.hoverHit = nextHover;
            render();
          }
          return;
        }

        var loc = locateStaffAndBeatAt(pt.x, pt.y);

        if (state.dragOp.action === "scrub") {
          if (loc) {
            host.setPlayheadQ(Math.max(0, Math.round(loc.beatQ / 0.25) * 0.25));
          }
          return;
        }

        if (state.dragOp.action === "erase") {
          var eraseHit = findHitNoteAt(pt.x, pt.y);
          if (eraseHit) {
            if (!state.dragOp.undoPushed) {
              host.pushUndo();
              state.dragOp.undoPushed = true;
            }
            host.deleteNote(eraseHit.hit.trackId, eraseHit.hit.noteRef);
            if (state.selectedRef && state.selectedRef.noteRef === eraseHit.hit.noteRef) {
              state.selectedRef = null;
            }
            state.cacheKey = "";
            host.notifyNotesChanged(null);
          }
          return;
        }

        var nRef = state.dragOp.noteRef;
        var gridQ = host.getQuantizeStepQ ? (host.getQuantizeStepQ() || 0.25) : 0.25;

        if (state.dragOp.action === "move") {
          /* Vertical pitch drag: locate staff line/space directly under pointer (or Shift for semitone precision) */
          var nextMidi = nRef.midi;
          var nextStaffOverride = nRef.staffOverride;
          if (ev.shiftKey) {
            var semiDelta = Math.round((state.dragOp.startY - pt.y) / 5);
            nextMidi = Math.max(21, Math.min(108, state.dragOp.origMidi + semiDelta));
          } else if (loc) {
            nextMidi = loc.midi;
            nextStaffOverride = loc.clef;
          } else {
            var diatDelta = Math.round((state.dragOp.startY - pt.y) / 5);
            nextMidi = stepMidiDiatonic(state.dragOp.origMidi, diatDelta, state.engraved.scoreModel.key);
          }

          /* Horizontal beat/bar drag across measures and systems */
          var nextOnset = nRef.onset_q;
          if (loc && Math.abs(pt.x - state.dragOp.startX) >= 8) {
            var deltaQ = loc.beatQ - state.dragOp.startBeatQ;
            nextOnset = Math.max(0, Math.round((state.dragOp.origOnsetQ + deltaQ) / gridQ) * gridQ);
          }

          var changed = false;
          if (nextMidi !== nRef.midi) {
            nRef.midi = nextMidi;
            if (state.drawAcc) { nRef.accPref = state.drawAcc; }
            host.previewNote(state.dragOp.trackId, nextMidi, nRef.velocity || 90, 0.12);
            changed = true;
          }
          if (nextStaffOverride && nextStaffOverride !== nRef.staffOverride) {
            nRef.staffOverride = nextStaffOverride;
            nRef.staff = nextStaffOverride;
            changed = true;
          }
          if (Math.abs(nextOnset - nRef.onset_q) > 0.001) {
            nRef.rawOnsetQ = nextOnset;
            nRef.onset_q = nextOnset;
            nRef.strumOffsetQ = 0;
            nRef.fromGrid = false;
            changed = true;
          }
          state.dragOp.activePreview = {
            x: pt.x,
            y: pt.y,
            midi: nRef.midi,
            absStartQ: nRef.onset_q,
            absEndQ: nRef.onset_q + nRef.dur_q
          };
          if (changed) {
            state.cacheKey = "";
            host.notifyNotesChanged(nRef.midi, true);
          } else {
            render();
          }
          return;
        }

        if (state.dragOp.action === "resize" && loc && Math.abs(pt.x - state.dragOp.startX) >= 7) {
          var nextDur = Math.max(gridQ, Math.round((loc.beatQ - nRef.onset_q + gridQ * 0.5) / gridQ) * gridQ);
          if (Math.abs(nextDur - nRef.dur_q) > 0.001) {
            nRef.rawDurQ = nextDur;
            nRef.dur_q = nextDur;
            nRef.fromGrid = false;
            state.cacheKey = "";
            state.dragOp.activePreview = {
              x: pt.x,
              y: pt.y,
              midi: nRef.midi,
              absStartQ: nRef.onset_q,
              absEndQ: nRef.onset_q + nextDur
            };
            host.notifyNotesChanged(nRef.midi, true);
          }
        }
      });

      var finishDrag = function () {
        if (!state.dragOp) { return; }
        var wasEdit = state.dragOp.action === "move" || state.dragOp.action === "resize" || state.dragOp.action === "erase";
        state.dragOp = null;
        if (wasEdit) {
          state.cacheKey = "";
          host.finalizeEdit();
        } else {
          render();
        }
      };

      c.addEventListener("pointerup", finishDrag);
      c.addEventListener("pointercancel", finishDrag);
      c.addEventListener("mouseleave", function () {
        if (!state.dragOp && state.hoverHit) {
          state.hoverHit = null;
          render();
        }
      });
      c.addEventListener("contextmenu", function (ev) {
        if (ev.preventDefault) { ev.preventDefault(); }
      });
    }

    function handleSelectedNoteKey(ev) {
      if (state.viewKind === "roll" || !state.selectedRef || !state.selectedRef.noteRef) { return false; }
      var k = ev.key;
      if (k === "Escape") {
        state.selectedRef = null;
        render();
        return true;
      }
      var n = state.selectedRef.noteRef;
      var gridQ = host.getQuantizeStepQ ? (host.getQuantizeStepQ() || 0.25) : 0.25;
      if (k === "Delete" || k === "Backspace") {
        host.pushUndo();
        host.deleteNote(state.selectedRef.trackId, n);
        state.selectedRef = null;
        state.cacheKey = "";
        host.finalizeEdit();
        return true;
      }
      if (k === "ArrowUp" || k === "ArrowDown") {
        host.pushUndo();
        var delta = k === "ArrowUp" ? (ev.shiftKey ? 12 : 1) : (ev.shiftKey ? -12 : -1);
        n.midi = Math.max(21, Math.min(108, (Number(n.midi) || 60) + delta));
        state.cacheKey = "";
        host.previewNote(state.selectedRef.trackId, n.midi, n.velocity || 92, 0.16);
        host.finalizeEdit();
        return true;
      }
      if (k === "ArrowLeft" || k === "ArrowRight") {
        host.pushUndo();
        var shiftQ = k === "ArrowRight" ? gridQ : -gridQ;
        var nextOn = Math.max(0, Number(n.onset_q || 0) + shiftQ);
        n.rawOnsetQ = nextOn;
        n.onset_q = nextOn;
        state.cacheKey = "";
        host.finalizeEdit();
        return true;
      }
      return false;
    }

    function applyDurationToSelected(durBeats, isDotted) {
      state.drawDurQ = durBeats;
      state.drawDotted = Boolean(isDotted);
      if (state.selectedRef && state.selectedRef.noteRef) {
        var n = state.selectedRef.noteRef;
        var baseDur = durBeats > 0 ? durBeats : 0;
        if (baseDur > 0) {
          host.pushUndo();
          var eff = baseDur * (isDotted ? 1.5 : 1.0);
          n.rawDurQ = eff;
          n.dur_q = eff;
          n.sheetExplicitDur = true;
          state.cacheKey = "";
          host.finalizeEdit();
        } else if (n.dur_q > 0) {
          var stdList = [4, 2, 1, 0.5, 0.25];
          var curD = Number(n.dur_q) || 0.25;
          var bestBase = 0;
          for (var si = 0; si < stdList.length; si++) {
            if (Math.abs(curD - stdList[si]) < 0.04 || Math.abs(curD - stdList[si] * 1.5) < 0.04) {
              bestBase = stdList[si];
              break;
            }
          }
          if (bestBase > 0) {
            var nextEff = bestBase * (isDotted ? 1.5 : 1.0);
            if (Math.abs(nextEff - curD) > 0.02) {
              host.pushUndo();
              n.rawDurQ = nextEff;
              n.dur_q = nextEff;
              n.sheetExplicitDur = true;
              state.cacheKey = "";
              host.finalizeEdit();
            }
          }
        }
      }
    }

    function applyAccidentalToSelected(accCode) {
      state.drawAcc = accCode || "";
      if (state.selectedRef && state.selectedRef.noteRef) {
        host.pushUndo();
        var n = state.selectedRef.noteRef;
        var prevPref = n.accPref || "";
        n.accPref = accCode || null;
        if (accCode === "#" || accCode === "b" || accCode === "n") {
          var cur = Number(n.midi) || 60;
          var pc = ((cur % 12) + 12) % 12;
          var isBlack = [1, 3, 6, 8, 10].indexOf(pc) >= 0;
          var keyMeta = (state.engraved && state.engraved.scoreModel && KEY_INFO[state.engraved.scoreModel.key]) || KEY_INFO.C;
          var isFlatSpell = prevPref === "b" || (prevPref !== "#" && Boolean(keyMeta && keyMeta.flats));
          if (accCode === "n" && isBlack) {
            n.midi = isFlatSpell ? Math.min(108, cur + 1) : Math.max(21, cur - 1);
          } else if (accCode === "#" && !isBlack) {
            n.midi = Math.min(108, cur + 1);
          } else if (accCode === "b" && !isBlack) {
            n.midi = Math.max(21, cur - 1);
          }
          host.previewNote(state.selectedRef.trackId, n.midi, n.velocity || 92, 0.16);
        }
        state.cacheKey = "";
        host.finalizeEdit();
      }
    }

    function buildCurrentScoreModel() {
      var snap = collectHostSnapshot();
      return transcribeScoreModel(snap);
    }

    function sheetFilenameStem(title) {
      var clean = String(title || "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
      return Array.from(clean).slice(0, 64).join("") || "piano-sheet-music";
    }

    function downloadBytes(bytesOrStr, mimeType, fileExt) {
      var model = buildCurrentScoreModel();
      var slug = sheetFilenameStem(model.title);
      if (typeof Blob !== "undefined" && typeof URL !== "undefined" && URL.createObjectURL && typeof document !== "undefined" && document.body) {
        var blob = new Blob([bytesOrStr], { type: mimeType });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = slug + fileExt;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      return { filename: slug + fileExt, model: model, payload: bytesOrStr };
    }

    function exportFormat(fmt) {
      var model = transcribeScoreModel(collectHostSnapshot(), fmt === "pdf");
      if (fmt === "pdf") {
        var pdfBytes = exportVectorPdfBytes(model);
        return downloadBytes(pdfBytes, "application/pdf", ".pdf");
      }
      if (fmt === "musicxml") {
        var xml = exportMusicXmlString(model);
        return downloadBytes(xml, "application/vnd.recordare.musicxml+xml;charset=utf-8", ".musicxml");
      }
      if (fmt === "svg") {
        var svg = exportSvgString(model);
        return downloadBytes(svg, "image/svg+xml;charset=utf-8", ".svg");
      }
      if (fmt === "png" && typeof document !== "undefined") {
        var barsPerSys = model.meter.barTicks >= 108 ? 3 : 4;
        var pngW = 1040;
        var dims = engraveSystemsOnContext(null, model, { width: pngW, barsPerSystem: barsPerSys, showHeader: true, measureOnly: true });
        if (dims && dims.width > pngW) { pngW = dims.width; }
        var pngH = dims ? dims.height : 640;
        var hiCanvas = document.createElement("canvas");
        var pngScale = bitmapScale(pngW, pngH, 2);
        hiCanvas.width = Math.floor(pngW * pngScale);
        hiCanvas.height = Math.floor(pngH * pngScale);
        var hctx = hiCanvas.getContext("2d");
        if (hctx) {
          hctx.scale(pngScale, pngScale);
          engraveSystemsOnContext(hctx, model, {
            width: pngW,
            leftMargin: 42,
            rightMargin: 36,
            themeName: "ivory",
            showHeader: true,
            drawBorder: true,
            barsPerSystem: barsPerSys
          });
          var dataUrl = hiCanvas.toDataURL("image/png");
          if (dataUrl === "data:,") { sheetStatus("PNG export could not fit this sheet. Choose SVG or PDF to export every bar."); return null; }
          var b64Idx = dataUrl.indexOf(";base64,");
          if (b64Idx > 0 && typeof atob === "function") {
            var binStr = atob(dataUrl.slice(b64Idx + 8));
            var u8Png = new Uint8Array(binStr.length);
            for (var bi = 0; bi < binStr.length; bi++) { u8Png[bi] = binStr.charCodeAt(bi); }
            return downloadBytes(u8Png, "image/png", ".png");
          }
          var slug = sheetFilenameStem(model.title);
          var a = document.createElement("a");
          a.href = dataUrl;
          a.download = slug + ".png";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          return { filename: slug + ".png", model: model };
        }
        sheetStatus("PNG export could not fit this sheet. Choose SVG or PDF to export every bar.");
      }
      return null;
    }

    return {
      state: state,
      bindCanvasInteractions: bindCanvasInteractions,
      render: render,
      invalidate: function () { state.cacheKey = ""; render(); },
      setViewKind: function (vk) {
        state.viewKind = vk || "roll";
        state.focusCurrentMeasure = true;
        state.cacheKey = "";
        if (state.viewKind !== "roll") {
          bindCanvasInteractions();
          render();
        }
      },
      setTheme: function (th) {
        state.themeName = th === "dark" ? "dark" : "ivory";
        state.cacheKey = "";
        render();
      },
      setLayoutKind: function (lk) {
        state.layoutKind = lk === "strip" ? "strip" : "page";
        state.focusCurrentMeasure = true;
        state.cacheKey = "";
        render();
      },
      setScopeKind: function (sk) {
        state.scopeKind = sk === "armed" ? "armed" : "full";
        state.cacheKey = "";
        render();
      },
      setTempoPreset: function (tp) {
        state.tempoPreset = tp || "auto";
        state.cacheKey = "";
        render();
      },
      setShowChords: function (on) {
        state.showChords = Boolean(on);
        state.cacheKey = "";
        render();
      },
      setBarsPerLine: function (n) {
        state.barsPerLine = Math.max(0, Number(n) || 0);
        state.cacheKey = "";
        render();
      },
      applyDurationToSelected: applyDurationToSelected,
      applyAccidentalToSelected: applyAccidentalToSelected,
      handleSelectedNoteKey: handleSelectedNoteKey,
      buildCurrentScoreModel: buildCurrentScoreModel,
      exportFormat: exportFormat
    };
  }

  function decodeXmlEnts(s) {
    return String(s || "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, "\"")
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  }

  function firstXmlTagText(src, tag) {
    var re = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i");
    var m = re.exec(src);
    return m ? decodeXmlEnts(m[1]).trim() : "";
  }

  function hasXmlTag(src, tag) {
    var re = new RegExp("<" + tag + "(?:\\s[^>]*|/)?>", "i");
    return re.test(src);
  }

  function parseMusicXmlToSession(xmlText, titleFallback, options) {
    if (!xmlText || typeof xmlText !== "string" || xmlText.indexOf("<part") < 0) {
      return null;
    }

    var title = firstXmlTagText(xmlText, "work-title") || firstXmlTagText(xmlText, "movement-title") || titleFallback || "Imported Score";
    var composer = firstXmlTagText(xmlText, "creator") || "";

    var bpm = 120;
    var soundMatch = /<sound\b[^>]*\btempo=["']([0-9.]+)["']/i.exec(xmlText);
    if (soundMatch) {
      var st = Number(soundMatch[1]);
      if (st >= 36 && st <= 260) { bpm = Math.round(st); }
    } else {
      var pmTxt = firstXmlTagText(xmlText, "per-minute");
      if (pmTxt) {
        var pm = Number(pmTxt);
        if (pm >= 36 && pm <= 260) { bpm = Math.round(pm); }
      }
    }

    var meter = "4/4";
    var timeBlk = firstXmlTagText(xmlText, "time");
    if (timeBlk) {
      var bTxt = firstXmlTagText(timeBlk, "beats");
      var btTxt = firstXmlTagText(timeBlk, "beat-type");
      if (bTxt && btTxt) { meter = bTxt + "/" + btTxt; }
    }
    var mInfo = parseMeterInfo(meter);

    var keyStr = "auto";
    var keyBlk = firstXmlTagText(xmlText, "key");
    if (keyBlk) {
      var fTxt = firstXmlTagText(keyBlk, "fifths");
      var mTag = "m" + "ode";
      var mVal = (firstXmlTagText(keyBlk, mTag) || "major").toLowerCase();
      if (fTxt !== "") {
        var fVal = parseInt(fTxt, 10);
        var majMap = { "-7": "Cb", "-6": "Gb", "-5": "Db", "-4": "Ab", "-3": "Eb", "-2": "Bb", "-1": "F", "0": "C", "1": "G", "2": "D", "3": "A", "4": "E", "5": "B", "6": "F#", "7": "C#" };
        var minMap = { "-7": "Abm", "-6": "Ebm", "-5": "Bbm", "-4": "Fm", "-3": "Cm", "-2": "Gm", "-1": "Dm", "0": "Am", "1": "Em", "2": "Bm", "3": "F#m", "4": "C#m", "5": "G#m", "6": "D#m", "7": "A#m" };
        keyStr = (mVal === "minor" ? minMap[String(fVal)] : majMap[String(fVal)]) || "auto";
      }
    }

    var stepMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    var partRe = /<part\b[^>]*>([\s\S]*?)<\/part>/gi;
    var partMatch;
    var pIdx = 0;
    var leadNotes = [];
    var chordNotes = [];
    var bassNotes = [];
    var maxEndQ = mInfo.qPerBar * 4;

    while ((partMatch = partRe.exec(xmlText)) !== null) {
      var partBody = partMatch[1];
      var measRe = /<measure\b[^>]*>([\s\S]*?)<\/measure>/gi;
      var measMatch;
      var divisions = 1;
      var absBarQ = 0;
      var staffVoiceIds = { treble: {}, bass: {} };
      var rawCollected = [];
      var tieOpen = {};

      while ((measMatch = measRe.exec(partBody)) !== null) {
        var mBody = measMatch[1];
        var divTxt = firstXmlTagText(mBody, "divisions");
        if (divTxt) {
          var dv = Number(divTxt);
          if (dv > 0) { divisions = dv; }
        }
        var curDiv = 0;
        var lastChordStartDiv = 0;
        var itemRe = /<(backup|forward|note)\b[^>]*>([\s\S]*?)<\/\1>/gi;
        var itemMatch;

        while ((itemMatch = itemRe.exec(mBody)) !== null) {
          var tag = itemMatch[1].toLowerCase();
          var body = itemMatch[2];
          if (tag === "backup") {
            curDiv = Math.max(0, curDiv - (Number(firstXmlTagText(body, "duration")) || 0));
          } else if (tag === "forward") {
            curDiv += (Number(firstXmlTagText(body, "duration")) || 0);
          } else if (tag === "note") {
            if (hasXmlTag(body, "grace")) { continue; }
            var isChord = hasXmlTag(body, "chord");
            var durDiv = Number(firstXmlTagText(body, "duration")) || 0;
            var startDiv = isChord ? lastChordStartDiv : curDiv;
            if (!isChord) {
              lastChordStartDiv = curDiv;
              curDiv += durDiv;
            }
            if (hasXmlTag(body, "rest")) { continue; }
            var pitchBlk = firstXmlTagText(body, "pitch");
            if (!pitchBlk) { continue; }
            var stepCh = (firstXmlTagText(pitchBlk, "step") || "C").toUpperCase();
            var octNum = parseInt(firstXmlTagText(pitchBlk, "octave") || "4", 10);
            var altNum = Number(firstXmlTagText(pitchBlk, "alter") || "0");
            var midi = Math.max(21, Math.min(108, Math.round((octNum + 1) * 12 + (stepMap[stepCh] || 0) + altNum)));

            var staffTxt = firstXmlTagText(body, "staff");
            var staffNum = 1;
            if (staffTxt) {
              staffNum = parseInt(staffTxt, 10);
            } else if (!(options && options.soloVocal) && (pIdx > 0 || midi < 60)) {
              staffNum = 2;
            }
            var staffKey = staffNum >= 2 ? "bass" : "treble";
            var voiceTxt = firstXmlTagText(body, "voice");
            var voiceRaw = voiceTxt ? parseInt(voiceTxt, 10) : 1;
            if (isNaN(voiceRaw) || voiceRaw < 1) { voiceRaw = 1; }
            staffVoiceIds[staffKey][voiceRaw] = true;

            var hasStac = hasXmlTag(body, "staccato");
            var hasAcc = hasXmlTag(body, "accent");
            var hasFerm = hasXmlTag(body, "fermata");
            var art = hasFerm ? "fermata" : ((hasStac && hasAcc) ? "staccato_accent" : (hasStac ? "staccato" : (hasAcc ? "accent" : "")));

            var tieStart = /<tie\b[^>]*\btype=["']start["']/i.test(body);
            var tieStop = /<tie\b[^>]*\btype=["']stop["']/i.test(body);

            var onsetQ = absBarQ + (startDiv / divisions);
            var durQ = Math.max(0.0625, durDiv / divisions);
            maxEndQ = Math.max(maxEndQ, onsetQ + durQ);
            var tKey = staffKey + ":" + voiceRaw + ":" + midi;
            if (tieStop && tieOpen[tKey] && Math.abs((tieOpen[tKey].onset_q + tieOpen[tKey].dur_q) - onsetQ) < 0.05) {
              tieOpen[tKey].dur_q = Number((tieOpen[tKey].dur_q + durQ).toFixed(4));
              if (!tieStart) { delete tieOpen[tKey]; }
            } else {
              var nObj = {
                midi: midi,
                onset_q: Number(onsetQ.toFixed(4)),
                dur_q: Number(durQ.toFixed(4)),
                velocity: hasAcc ? 106 : 92,
                staff: staffKey,
                voiceRaw: voiceRaw
              };
              if (art) { nObj.articulation = art; }
              rawCollected.push(nObj);
              if (tieStart) { tieOpen[tKey] = nObj; }
            }
          }
        }
        absBarQ += mInfo.qPerBar;
      }

      var vMap = { treble: {}, bass: {} };
      ["treble", "bass"].forEach(function (sk) {
        var sortedV = Object.keys(staffVoiceIds[sk]).map(Number).sort(function (a, b) { return a - b; });
        for (var vi = 0; vi < sortedV.length; vi++) {
          vMap[sk][sortedV[vi]] = vi === 0 ? 1 : 2;
        }
      });

      for (var rIdx = 0; rIdx < rawCollected.length; rIdx++) {
        var rn = rawCollected[rIdx];
        var normVoice = vMap[rn.staff][rn.voiceRaw] || 1;
        var outNote = {
          midi: rn.midi,
          onset_q: rn.onset_q,
          dur_q: rn.dur_q,
          velocity: rn.velocity,
          staff: rn.staff,
          voice: normVoice
        };
        if (rn.articulation) { outNote.articulation = rn.articulation; }
        if (rn.staff === "bass") {
          if (normVoice === 2) { bassNotes.push(outNote); }
          else { chordNotes.push(outNote); }
        } else {
          if (normVoice === 1) { leadNotes.push(outNote); }
          else { chordNotes.push(outNote); }
        }
      }
      pIdx += 1;
    }

    var totalBars = Math.max(1, Math.ceil((maxEndQ - 0.02) / mInfo.qPerBar));
    return {
      title: title,
      composer: composer,
      bpm: bpm,
      meter: meter,
      key: keyStr,
      bars: totalBars,
      chord_overrides: [],
      sections: [],
      tracks: {
        lead: { patch: "piano", notes: leadNotes },
        chords: { patch: "piano", notes: chordNotes },
        bass: { patch: "piano", notes: bassNotes }
      }
    };
  }

  var api = {
    TPQ: TPQ,
    parseMeterInfo: parseMeterInfo,
    italianTempoForBpm: italianTempoForBpm,
    detectKeyFromNotes: detectKeyFromNotes,
    spellMidiPitch: spellMidiPitch,
    staffLineToMidi: staffLineToMidi,
    assignNotesToGrandStaff: assignNotesToGrandStaff,
    transcribeScoreModel: transcribeScoreModel,
    createVfTickablesForTimeline: createVfTickablesForTimeline,
    collectBeamsAndTuplets: collectBeamsAndTuplets,
    interpolateXForTick: interpolateXForTick,
    engraveSystemsOnContext: engraveSystemsOnContext,
    exportVectorPdfBytes: exportVectorPdfBytes,
    exportMusicXmlString: exportMusicXmlString,
    exportSvgString: exportSvgString,
    parseMusicXmlToSession: parseMusicXmlToSession,
    createController: createController
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.EleSheetLive = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
