/* eleMusic Free MIDI Studio (https://elemusic.studio)
   Standalone multi-track browser MIDI workstation, VexFlow 4.2.5 Double-Bar Piano Grand Staff editor,
   computer keyboard + Web MIDI controller console, PDF/MusicXML/MIDI importer, deterministic score cleaner,
   and unrestricted .midi / .mid + Vector PDF / MusicXML / MXL / SVG / PNG / ABC / WAV exporter.
   100% deterministic music theory & Web Audio - zero AI, zero inline styles. */
(function () {
  "use strict";

  var classroom = document.documentElement.hasAttribute("data-classroom");
  const academyEditor = document.querySelector && document.querySelector("[data-academy-editor]");
  // The standalone site follows the device. Embedded editors keep the host palette.
  const darkScreen = !academyEditor && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  function lightInstruments() { return !darkScreen || !darkScreen.matches; }
  var practice = null;
  var playbackGeneration = 0;
  var DOT = " \u00b7 ";
  var NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

  var dom = {
    byId: function (id) { return document.getElementById(id); },
    clear: function (el) {
      if (!el) { return; }
      while (el.firstChild) { el.removeChild(el.firstChild); }
    },
    make: function (tag, cls, text) {
      var el = document.createElement(tag);
      if (cls) { el.className = cls; }
      if (text !== undefined && text !== null && text !== "") { el.textContent = String(text); }
      return el;
    }
  };

  function resolveApiBase() {
    var m = typeof document !== "undefined" && document.querySelector
      ? document.querySelector('meta[name="elemusic-api-origin"]')
      : null;
    return m ? String(m.getAttribute("content") || "").replace(/\/+$/, "") : "";
  }

  function apiUrl(path) {
    if (classroom) throw Error("Classroom uses local tools only. Choose a PDF score, score image or MusicXML file.");
    return resolveApiBase() + path;
  }

  function prefRead(key, fallback) {
    try {
      var v = window.localStorage && window.localStorage.getItem(key);
      return v === null || v === undefined ? fallback : v;
    } catch (_e) {
      return fallback;
    }
  }

  function prefWrite(key, val) {
    try {
      if (window.localStorage) { window.localStorage.setItem(key, String(val)); }
    } catch (_e) {}
  }

  function safeSlug(raw) {
    return String(raw || "midi-studio")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 44) || "midi-studio";
  }

  var bannerTimer = 0;
  function showStatusBanner(message, opts) {
    var box = dom.byId("ms-status-banner");
    var txt = dom.byId("ms-status-banner-text");
    if (!box || !txt) { return; }
    clearTimeout(bannerTimer);
    var options = opts || {};
    var createTrack = dom.byId("ms-create-track");
    if (createTrack) createTrack.hidden = !options.showCreate;
    if (cancelCreateTransfer) cancelCreateTransfer();
    if (!message) {
      box.hidden = true;
      txt.textContent = "";
      return;
    }
    txt.textContent = message;
    box.classList.toggle("warn", Boolean(options.warn));
    if (dom.byId("ms-banner-learn-btn")) {
      dom.byId("ms-banner-learn-btn").hidden = !options.showLearnCta;
    }
    if (dom.byId("ms-import-cancel-btn")) {
      dom.byId("ms-import-cancel-btn").hidden = !options.showCancelImport;
    }
    if (dom.byId("ms-restore-draft-btn")) {
      dom.byId("ms-restore-draft-btn").hidden = !options.showRestoreDraft;
    }
    if (dom.byId("ms-clean-undo-btn")) {
      dom.byId("ms-clean-undo-btn").hidden = !options.showUndoClean;
    }
    if (dom.byId("ms-export-lessons")) {
      dom.byId("ms-export-lessons").hidden = !options.showLessons;
    }
    var workspace = dom.byId("ms-banner-revise");
    if (workspace) workspace.hidden = !options.showWorkspace;
    box.hidden = false;
    if (createTrack && options.showCreate) createTrack.scrollIntoView({ block: "nearest" });
    else if (options.showExportTip) txt.scrollIntoView({ block: "nearest" });
    if (options.autoHideMs && options.autoHideMs > 0) {
      bannerTimer = setTimeout(function () {
        box.hidden = true;
      }, options.autoHideMs);
    }
  }

  if (dom.byId("ms-status-banner-close")) {
    dom.byId("ms-status-banner-close").addEventListener("click", function () {
      showStatusBanner("");
    });
  }

  /* ---- Web Audio Engine & Pitch Helpers ---- */

  var webAudioCtx = null;
  var webAudioUnlocked = false;
  var webPianoComp = null;

  function getAudioCtx() {
    if (!webAudioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return null; }
      try { webAudioCtx = new AC(); } catch (_e) { return null; }
    }
    if (webAudioCtx.state !== "running" && webAudioCtx.resume) {
      try {
        var p = webAudioCtx.resume();
        if (p && p.catch) { p.catch(function () {}); }
      } catch (_e2) {}
    }
    return webAudioCtx;
  }

  function unlockAudioCtx() {
    var ctx = getAudioCtx();
    if (!ctx) { return null; }
    if (!webAudioUnlocked && ctx.createBuffer && ctx.createBufferSource) {
      try {
        var buf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        if (ctx.state === "running") { webAudioUnlocked = true; }
      } catch (_e) {}
    }
    return ctx;
  }

  function getPianoOut(ctx) {
    if (!ctx) { return null; }
    if (!webPianoComp && ctx.createDynamicsCompressor) {
      try {
        webPianoComp = ctx.createDynamicsCompressor();
        webPianoComp.threshold.setValueAtTime(-14, ctx.currentTime);
        webPianoComp.knee.setValueAtTime(18, ctx.currentTime);
        webPianoComp.ratio.setValueAtTime(4, ctx.currentTime);
        webPianoComp.attack.setValueAtTime(0.003, ctx.currentTime);
        webPianoComp.release.setValueAtTime(0.18, ctx.currentTime);
        webPianoComp.connect(ctx.destination);
      } catch (_e) {
        webPianoComp = null;
      }
    }
    return webPianoComp || ctx.destination;
  }

  function raf(fn) {
    return typeof window.requestAnimationFrame === "function" ? window.requestAnimationFrame(fn) : 0;
  }

  function midiToName(midi) {
    var m = Math.max(0, Math.min(127, Math.round(midi)));
    return NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function formatRecClock(sec) {
    var s = Math.max(0, sec);
    var m = Math.floor(s / 60);
    var r = (s - m * 60).toFixed(1);
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  var metroSnapBuf = null;
  function getMetroSnapBuffer(ctx) {
    if (metroSnapBuf && metroSnapBuf.sampleRate === ctx.sampleRate) { return metroSnapBuf; }
    try {
      var len = Math.max(32, Math.floor((ctx.sampleRate || 44100) * 0.008));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        var env = Math.pow(1 - i / len, 2.6);
        ch[i] = ((i % 2 === 0 ? 0.85 : -0.85) + (((i * 73) % 19) / 19 - 0.5) * 0.4) * env;
      }
      metroSnapBuf = buf;
      return buf;
    } catch (_e) {
      return null;
    }
  }

  function scheduleClickNow(ctx, isDownbeat, whenSec, isStrongSub) {
    var t = Math.max(ctx.currentTime + 0.001, whenSec !== undefined ? whenSec : (ctx.currentTime + 0.002));
    var out = ctx.destination;
    var osc = ctx.createOscillator();
    var body = ctx.createOscillator();
    var g = ctx.createGain();
    var bg = ctx.createGain();
    var hiHz = isDownbeat ? 1760 : (isStrongSub ? 1318.5 : 1174.66);
    var loHz = isDownbeat ? 880 : (isStrongSub ? 659.25 : 587.33);
    var peak = isDownbeat ? 0.72 : (isStrongSub ? 0.54 : 0.48);
    osc.type = "triangle";
    body.type = "sine";
    osc.frequency.setValueAtTime(hiHz, t);
    osc.frequency.exponentialRampToValueAtTime(hiHz * 0.68, t + 0.042);
    body.frequency.setValueAtTime(loHz, t);
    body.frequency.exponentialRampToValueAtTime(loHz * 0.86, t + 0.036);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.0018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.056);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(peak * 0.55, t + 0.0018);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.040);
    osc.connect(g);
    g.connect(out);
    body.connect(bg);
    bg.connect(out);

    var snapSrc = null;
    var snapBuf = getMetroSnapBuffer(ctx);
    if (snapBuf) {
      try {
        snapSrc = ctx.createBufferSource();
        snapSrc.buffer = snapBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(isDownbeat ? 2600 : 1950, t);
        bp.Q.setValueAtTime(2.2, t);
        var sg = ctx.createGain();
        sg.gain.setValueAtTime(isDownbeat ? 0.42 : 0.28, t);
        snapSrc.connect(bp);
        bp.connect(sg);
        sg.connect(out);
        snapSrc.start(t);
      } catch (_eSnap) {
        snapSrc = null;
      }
    }

    osc.start(t);
    osc.stop(t + 0.062);
    body.start(t);
    body.stop(t + 0.046);
    return {
      stop: function () {
        try { osc.stop(); body.stop(); if (snapSrc) { snapSrc.stop(); } } catch (_e) {}
      }
    };
  }

  function scheduleClick(ctx, isDownbeat, whenSec, isStrongSub) {
    if (!ctx) { return { stop: function () {} }; }
    if (ctx.state !== "running" && ctx.resume && (whenSec === undefined || whenSec <= ctx.currentTime + 0.03)) {
      var stopped = false;
      var inner = null;
      try {
        ctx.resume().then(function () {
          if (!stopped) { inner = scheduleClickNow(ctx, isDownbeat, ctx.currentTime + 0.004, isStrongSub); }
        }).catch(function () {});
      } catch (_e) {}
      return { stop: function () { stopped = true; if (inner) { inner.stop(); } } };
    }
    return scheduleClickNow(ctx, isDownbeat, whenSec, isStrongSub);
  }

  /* Deterministic YIN Cumulative Mean Normalized Difference Pitch Detector (Zero AI) */
  function detectPitchHz(buf, sr) {
    if (!buf || buf.length < 128) { return { rms: 0, hz: 0, midiFloat: 0, aperiodicity: 1 }; }
    var sumSq = 0;
    var mean = 0;
    var i;
    for (i = 0; i < buf.length; i++) {
      mean += buf[i];
      sumSq += buf[i] * buf[i];
    }
    mean /= buf.length;
    var rms = Math.sqrt(sumSq / buf.length);
    if (rms < 0.011) { return { rms: rms, hz: 0, midiFloat: 0, aperiodicity: 1 }; }
    var decim = sr >= 32000 ? 2 : 1;
    var srEff = sr / decim;
    var nLen = Math.floor(buf.length / decim);
    var tauMin = Math.max(4, Math.floor(srEff / 960));
    var tauMax = Math.min(Math.floor(nLen * 0.5), Math.floor(srEff / 78));
    var wHalf = nLen - tauMax;
    if (wHalf < 24 || tauMax <= tauMin + 2) { return { rms: rms, hz: 0, midiFloat: 0, aperiodicity: 1 }; }
    var sub = new Float32Array(nLen);
    for (i = 0; i < nLen; i++) { sub[i] = buf[i * decim] - mean; }
    var cmnd = new Float32Array(tauMax + 1);
    cmnd[0] = 1;
    var cum = 0;
    var tau;
    for (tau = 1; tau <= tauMax; tau++) {
      var d = 0;
      for (i = 0; i < wHalf; i++) {
        var df = sub[i] - sub[i + tau];
        d += df * df;
      }
      cum += d;
      cmnd[tau] = cum > 1e-12 ? (d * tau) / cum : 1;
    }
    var chosen = -1;
    for (tau = tauMin; tau < tauMax; tau++) {
      if (cmnd[tau] < 0.175) {
        while (tau + 1 < tauMax && cmnd[tau + 1] <= cmnd[tau]) { tau++; }
        chosen = tau;
        break;
      }
    }
    if (chosen < 0) {
      var minVal = 1;
      var minIdx = -1;
      for (tau = tauMin; tau < tauMax; tau++) {
        if (cmnd[tau] < minVal) { minVal = cmnd[tau]; minIdx = tau; }
      }
      if (minIdx > 0 && minVal < 0.26) { chosen = minIdx; }
    }
    if (chosen <= 0) { return { rms: rms, hz: 0, midiFloat: 0, aperiodicity: 1 }; }
    var tauEst = chosen;
    if (chosen > 1 && chosen < tauMax) {
      var y0 = cmnd[chosen - 1], y1 = cmnd[chosen], y2 = cmnd[chosen + 1];
      var denom = 2 * (2 * y1 - y2 - y0);
      if (Math.abs(denom) > 1e-9) {
        var shift = (y2 - y0) / denom;
        if (shift > -1 && shift < 1) { tauEst += shift; }
      }
    }
    var hz = srEff / tauEst;
    var mf = 69 + 12 * Math.log2(hz / 440);
    return { rms: rms, hz: hz, midiFloat: mf, aperiodicity: cmnd[chosen] };
  }

  /* ---- Scales, Tracks, Synths & Grooves ---- */

  var SCALE_PCS = {
    C: [0, 2, 4, 5, 7, 9, 11], G: [7, 9, 11, 0, 2, 4, 6], D: [2, 4, 6, 7, 9, 11, 1],
    A: [9, 11, 1, 2, 4, 6, 8], E: [4, 6, 8, 9, 11, 1, 3], B: [11, 1, 3, 4, 6, 8, 10],
    "F#": [6, 8, 10, 11, 1, 3, 5], Gb: [6, 8, 10, 11, 1, 3, 5],
    Db: [1, 3, 5, 6, 8, 10, 0], "C#": [1, 3, 5, 6, 8, 10, 0],
    Ab: [8, 10, 0, 1, 3, 5, 7], Eb: [3, 5, 7, 8, 10, 0, 2],
    Bb: [10, 0, 2, 3, 5, 7, 9], F: [5, 7, 9, 10, 0, 2, 4],
    Am: [9, 11, 0, 2, 4, 5, 7], Em: [4, 6, 7, 9, 11, 0, 2], Bm: [11, 1, 2, 4, 6, 7, 9],
    "F#m": [6, 8, 9, 11, 1, 2, 4], "C#m": [1, 3, 4, 6, 8, 9, 11], "G#m": [8, 10, 11, 1, 3, 4, 6],
    Abm: [8, 10, 11, 1, 3, 4, 6], Ebm: [3, 5, 6, 8, 10, 11, 1], "D#m": [3, 5, 6, 8, 10, 11, 1],
    Bbm: [10, 0, 1, 3, 5, 6, 8], "A#m": [10, 0, 1, 3, 5, 6, 8], Fm: [5, 7, 8, 10, 0, 1, 3],
    Cm: [0, 2, 3, 5, 7, 8, 10], Gm: [7, 9, 10, 0, 2, 3, 5], Dm: [2, 4, 5, 7, 9, 10, 0],
    pent: [0, 2, 4, 7, 9]
  };
  var KEY_ROOT_PC = {
    C: 0, G: 7, D: 2, A: 9, E: 4, B: 11, "F#": 6, Gb: 6, Db: 1, "C#": 1, Ab: 8, Eb: 3, Bb: 10, F: 5,
    Am: 9, Em: 4, Bm: 11, "F#m": 6, "C#m": 1, "G#m": 8, Abm: 8, Ebm: 3, "D#m": 3, Bbm: 10, "A#m": 10,
    Fm: 5, Cm: 0, Gm: 7, Dm: 2, pent: 0
  };
  var KEY_FULL_NAME = {
    C: "C major", G: "G major", D: "D major", A: "A major", E: "E major", B: "B major",
    "F#": "F# major", Gb: "Gb major", Db: "Db major", "C#": "C# major", Ab: "Ab major",
    Eb: "Eb major", Bb: "Bb major", F: "F major",
    Am: "A minor", Em: "E minor", Bm: "B minor", "F#m": "F# minor", "C#m": "C# minor",
    "G#m": "G# minor", Abm: "Ab minor", Ebm: "Eb minor", "D#m": "D# minor",
    Bbm: "Bb minor", "A#m": "A# minor", Fm: "F minor", Cm: "C minor", Gm: "G minor", Dm: "D minor",
    pent: "C major"
  };
  var FLAT_SPELL = { 1: "Db", 3: "Eb", 6: "Gb", 8: "Ab", 10: "Bb" };
  var SHARP_SPELL = { 1: "C#", 3: "D#", 6: "F#", 8: "G#", 10: "A#" };

  var KBD_MAPS = {
    full: {
      capslock: 0, q: 1, a: 2, w: 3, s: 4, d: 5, r: 6, f: 7, t: 8, g: 9, y: 10, h: 11,
      j: 12, i: 13, k: 14, o: 15, l: 16, ";": 17, "[": 18, "'": 19, ".": 20, enter: 21, "/": 22, "]": 23, "\\": 24
    },
    daw: {
      q: -2, capslock: -1,
      a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8,
      h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ";": 16, "'": 17,
      "[": 18, enter: 19, ".": 20, "]": 21, "/": 22, "\\": 23, backspace: 24, "delete": 24
    }
  };
  var KBD_DISPLAY_LABELS = {
    capslock: "CAPS",
    enter: "ENT",
    backspace: "DEL",
    "delete": "DEL"
  };
  var KBD_MAP = KBD_MAPS.full;

  var CORE_TRACK_DEFS = [
    { id: "lead", name: "Lead Melody", short: "Lead", tone: 0, color: "#8fc1b5", patch: "piano", defaultOct: 4, role: "melody" },
    { id: "chords", name: "Chords & Pad", short: "Chords", tone: 1, color: "#7aa8e8", patch: "rhodes", defaultOct: 3, role: "chords" },
    { id: "bass", name: "Bassline", short: "Bass", tone: 2, color: "#e5c467", patch: "upright_bass", defaultOct: 2, role: "bass" },
    { id: "perc", name: "Percussion & Kit", short: "Perc", tone: 3, color: "#e08a7b", patch: "studio_perc", defaultOct: 3, role: "perc" },
    { id: "counter", name: "Counter / Strings", short: "Counter", tone: 4, color: "#c59be8", patch: "strings", defaultOct: 4, role: "counter" },
    { id: "vocal", name: "Vocal Melody", short: "Vocal", tone: 5, color: "#f2a8c6", patch: "flute", defaultOct: 4, role: "vocal" }
  ];

  var EXTRA_PART_TEMPLATES = [
    { name: "French Horns", patch: "french_horn", role: "chords", tone: 6, color: "#f0b26a", defaultOct: 3 },
    { name: "Solo Violin", patch: "solo_violin", role: "counter", tone: 7, color: "#9be0c8", defaultOct: 4 },
    { name: "Chamber Strings", patch: "strings", role: "chords", tone: 8, color: "#8ab8f0", defaultOct: 4 },
    { name: "Bowed Cello", patch: "cello_bass", role: "bass", tone: 6, color: "#d9a96c", defaultOct: 2 },
    { name: "Alto Sax", patch: "alto_sax", role: "counter", tone: 3, color: "#f09c8a", defaultOct: 4 },
    { name: "Expressive Flute", patch: "flute", role: "counter", tone: 9, color: "#a5e3e0", defaultOct: 5 },
    { name: "Nylon Guitar", patch: "nylon_guitar", role: "chords", tone: 2, color: "#c9d98c", defaultOct: 3 },
    { name: "Concert Harp", patch: "harp", role: "counter", tone: 4, color: "#dfb3f2", defaultOct: 4 },
    { name: "Marimba", patch: "pluck", role: "counter", tone: 2, color: "#f2cf7e", defaultOct: 4 },
    { name: "Analog Synth", patch: "synth", role: "counter", tone: 9, color: "#7ed6f2", defaultOct: 4 }
  ];

  var PERC_PAD_LIST = [
    { id: "shaker", name: "Shaker", sub: "Perc", midi: 82 },
    { id: "tambourine", name: "Tambourine", sub: "Perc", midi: 54 },
    { id: "cabasa", name: "Cabasa", sub: "Perc", midi: 69 },
    { id: "claves", name: "Claves", sub: "Perc", midi: 75 },
    { id: "conga_hi", name: "Conga Hi", sub: "Perc", midi: 63 },
    { id: "rim", name: "Rim / Cajon", sub: "Perc", midi: 37 },
    { id: "clap", name: "Handclap", sub: "Perc", midi: 39 },
    { id: "triangle", name: "Triangle", sub: "Perc", midi: 81 },
    { id: "kick", name: "Studio Kick", sub: "Kit", midi: 36 },
    { id: "snare", name: "Crisp Snare", sub: "Kit", midi: 38 },
    { id: "hat_closed", name: "Closed Hat", sub: "Kit", midi: 42 },
    { id: "timpani", name: "Timpani", sub: "Orch", midi: 47 }
  ];

  var STEP_GRID_ROWS = [
    { id: "shaker", name: "Shaker", midi: 82 },
    { id: "tambourine", name: "Tambourine", midi: 54 },
    { id: "rim", name: "Rim / Cajon", midi: 37 },
    { id: "claves", name: "Claves", midi: 75 },
    { id: "conga_hi", name: "Conga", midi: 63 },
    { id: "hat_closed", name: "Closed Hat", midi: 42 },
    { id: "snare", name: "Snare", midi: 38 },
    { id: "kick", name: "Studio Kick", midi: 36 }
  ];

  var PERC_GROOVE_PRESETS = {
    shaker_rim: {
      shaker: [1, 3, 2, 3, 1, 3, 2, 3, 1, 3, 2, 3, 1, 3, 2, 3],
      rim: [0, 0, 0, 0, 1, 0, 0, 3, 0, 0, 0, 0, 2, 0, 0, 0],
      kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0]
    },
    motown_tamb: {
      tambourine: [0, 0, 1, 0, 2, 0, 1, 0, 0, 0, 1, 0, 2, 0, 1, 3],
      snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      hat_closed: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      kick: [2, 0, 0, 1, 0, 0, 1, 0, 2, 0, 1, 0, 0, 0, 0, 0]
    },
    bossa_clave: {
      shaker: [1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3],
      claves: [2, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 2, 0, 0, 0],
      conga_hi: [0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 2, 0],
      rim: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0],
      kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0]
    },
    cinematic_timp: {
      shaker: [3, 0, 1, 0, 3, 0, 1, 0, 3, 0, 1, 0, 3, 0, 2, 0],
      tambourine: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      conga_hi: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 2, 0, 1, 0],
      kick: [2, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 1, 0, 1, 0]
    },
    lofi_dust: {
      shaker: [0, 3, 0, 3, 0, 3, 0, 3, 0, 3, 0, 3, 0, 3, 0, 3],
      hat_closed: [1, 0, 3, 0, 1, 0, 3, 1, 1, 0, 3, 0, 1, 0, 3, 0],
      rim: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 3],
      kick: [2, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0]
    },
    cajon_acoustic: {
      shaker: [1, 3, 2, 3, 1, 3, 2, 3, 1, 3, 2, 3, 1, 3, 2, 3],
      rim: [0, 0, 0, 3, 2, 0, 0, 1, 0, 3, 0, 0, 2, 0, 0, 3],
      kick: [2, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 0, 0, 0, 0]
    },
    four_floor: {
      kick: [2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0],
      hat_closed: [0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 3],
      snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      tambourine: [1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 1, 0, 2, 0, 1, 1]
    }
  };

  var SECTION_CYCLE = ["intro", "verse", "pre-chorus", "chorus", "bridge", "instrumental", "outro"];

  var SYNTH_MACROS = {
    default: { cutoff: 92, reso: 8, attack: 6, release: 24, detune: 8 },
    warm_analog: { cutoff: 58, reso: 24, attack: 12, release: 38, detune: 34 },
    plucky_arp: { cutoff: 66, reso: 42, attack: 2, release: 14, detune: 18 },
    acid_reso: { cutoff: 48, reso: 72, attack: 2, release: 16, detune: 12 },
    lush_pad: { cutoff: 52, reso: 18, attack: 62, release: 76, detune: 54 },
    sub_bass: { cutoff: 34, reso: 26, attack: 4, release: 20, detune: 6 }
  };

  function makeDefaultSynth(patchName) {
    if (patchName === "synth") { return { macro: "warm_analog", cutoff: 58, reso: 24, attack: 12, release: 38, detune: 34 }; }
    if (patchName === "pad") { return { macro: "lush_pad", cutoff: 52, reso: 18, attack: 62, release: 76, detune: 54 }; }
    if (patchName === "synth_bass") { return { macro: "sub_bass", cutoff: 34, reso: 26, attack: 4, release: 20, detune: 6 }; }
    return { macro: "default", cutoff: 92, reso: 8, attack: 6, release: 24, detune: 8 };
  }

  function makeEmptyTrackMap() {
    var map = {};
    CORE_TRACK_DEFS.forEach(function (d) {
      map[d.id] = {
        id: d.id, name: d.name, short: d.short, tone: d.tone, color: d.color,
        patch: d.patch, role: d.role, defaultOct: d.defaultOct,
        volume: 1.0, pan: 0.0, mute: false, solo: false, notes: [], custom: false,
        synth: makeDefaultSynth(d.patch)
      };
    });
    return map;
  }

  function makeEmptyStepGrid() {
    var g = {};
    STEP_GRID_ROWS.forEach(function (r) {
      g[r.id] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    });
    return g;
  }

  function encodeStereoWav16(left, right, sr) {
    var n = Math.min(left.length, right.length);
    var peak = 0;
    var i;
    for (i = 0; i < n; i++) {
      var m = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      if (m > peak) { peak = m; }
    }
    var scale = peak > 0.0005 ? Math.min(2.4, 0.88 / peak) : 1.0;
    var buf = new ArrayBuffer(44 + n * 4);
    var view = new DataView(buf);
    view.setUint32(0, 0x52494646, false);
    view.setUint32(4, 36 + n * 4, true);
    view.setUint32(8, 0x57415645, false);
    view.setUint32(12, 0x666d7420, false);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    view.setUint32(36, 0x64617461, false);
    view.setUint32(40, n * 4, true);
    var offset = 44;
    for (i = 0; i < n; i++) {
      var l = Math.max(-1, Math.min(1, left[i] * scale));
      var r = Math.max(-1, Math.min(1, right[i] * scale));
      view.setInt16(offset, l < 0 ? l * 32768 : l * 32767, true);
      view.setInt16(offset + 2, r < 0 ? r * 32768 : r * 32767, true);
      offset += 4;
    }
    return new window.Blob([buf], { type: "audio/wav" });
  }

  /* ---- Studio State ---- */

  var webMidi = {
    initialized: false,
    midiAccess: null,
    selectedMidiInput: "all",
    midiRouting: "armed",
    velCurve: "natural",
    kbdEnabled: prefRead("elemusic-kbd-enabled-v1", "on") !== "off",
    kbdMode: prefRead("elemusic-kbd-map-v1", "full") === "daw" ? "daw" : "full",
    showNoteNames: prefRead("elemusic-note-names-v1", "on") !== "off",
    keyLightsOn: prefRead("elemusic-keylights-v1", "on") !== "off",
    activeTemplateId: "ode-to-joy",
    pitchBendSemis: 0,
    modWheel: 0,
    armedTrack: "lead",
    activeDeck: "keys",
    pianoTrack: "lead",
    liveDrums: new Set(),
    freePlay: prefRead("elemusic-freeplay-v1", "on") !== "off",
    rollTool: "draw",
    baseOctave: 4,
    layout: (typeof window !== "undefined" && window.innerWidth <= 680) ? "oct1" : "wide",
    tracks: makeEmptyTrackMap(),
    customPartIds: [],
    customPartSeq: 0,
    stepGrid: makeEmptyStepGrid(),
    sections: { 0: "verse", 4: "chorus" },
    chordOverrides: {},
    subBarChords: [],
    chordStampBar: 0,
    activeVoices: new Map(),
    activeRecNotes: new Map(),
    activePointers: new Map(),
    activeChordPointers: new Map(),
    currentChordBank: [],
    latchedPadIdx: -1,
    lastChordPadDragMs: 0,
    arpLatch: false,
    finishPhrase: (function () {
      try { return window.localStorage.getItem("elemusic_midi_finish_phrase") !== "0"; }
      catch (_e) { return true; }
    })(),
    freeArpPad: null,
    arpStartStep: 0,
    nextArpSwitch: null,
    finishingHoldPool: null,
    nextLoopChordStamp: null,
    arpVoices: [],
    physHeldSources: new Map(),
    latchedNotes: [],
    arpEntryOriginQ: 0,
    arpEpochTime: -1,
    arpLastScheduledStep: -1,
    arpClockActive: false,
    arpTimer: 0,
    arpKeyGlowUntil: new Map(),
    extClockDeltaMs: 0,
    extClockLastMs: 0,
    extClockTickCount: 0,
    wheelDrag: null,
    wheelSpringActive: false,
    sustainDown: false,
    sustainedNotes: new Set(),
    recording: false,
    playingBack: false,
    recStartTime: 0,
    recOriginQ: 0,
    playStartTime: 0,
    playOriginQ: 0,
    schedCursorQ: 0,
    playheadQ: 0,
    freeOriginSec: -1,
    freeOriginQ: 0,
    freeLastSec: 0,
    freePhraseSeq: 0,
    rollSizeIdx: 1,
    rollViewStartBar: 0,
    playOscs: [],
    clickOscs: [],
    metroLiveOn: false,
    metroRafId: 0,
    metroEpochSec: 0,
    metroNextBeatIdx: 0,
    metroPhaseQ: 0,
    metroLastBpm: 120,
    metroLastMeter: "4/4",
    metroTransScheduledIdx: -1,
    tapTimes: [],
    undoStack: [],
    redoStack: [],
    lastCleanUndo: null,
    vocalRecording: false,
    vocalStream: null,
    vocalAnalyser: null,
    vocalRafId: 0,
    vocalPunchIn: false,
    vocalOpenNote: null,
    vocalPitchFrames: [],
    importAbort: null,
    keyEls: new Map()
  };

  function allTrackIds() {
    return CORE_TRACK_DEFS.map(function (d) { return d.id; }).concat(webMidi.customPartIds);
  }

  function getTrack(tid) {
    return webMidi.tracks[tid] || webMidi.tracks.lead;
  }

  var learnState = {
    active: false,
    mode: "wait",
    hand: "rh",
    speed: 1.0,
    loopBarsSetting: "all",
    loopStartBar: -1,
    loopEndBar: -1,
    showScoreKeycaps: prefRead("elemusic-score-keycaps-v1", "on") !== "off",
    prevLayout: null,
    prevViewKind: null,
    steps: [],
    allBackingEvents: [],
    stepIdx: 0,
    latchedSet: new Set(),
    stepHadMiss: false,
    hits: 0,
    misses: 0,
    streak: 0,
    bestStreak: 0,
    points: 0,
    wrongFlashTimers: new Map(),
    backingTimers: [],
    songbookCatalog: [],
    songbookFilter: "all"
  };

  function getScoreBpm() {
    var b = dom.byId("web-midi-bpm");
    return Math.max(36, Math.min(260, Number(b && b.value) || 120));
  }

  function getMsBpm() {
    if (webMidi.transportBpm && (webMidi.playingBack || webMidi.recording || webMidi.vocalRecording)) {
      return webMidi.transportBpm;
    }
    return getScoreBpm();
  }

  function getMsMeter() {
    var m = dom.byId("ms-meter-only");
    return (m && m.value) || "4/4";
  }

  function quartersPerBar(meter) {
    var parts = String(meter || "4/4").split("/");
    var n = Number(parts[0] || 4);
    var d = Number(parts[1] || 4);
    return n * (4 / d);
  }

  function getSelectedMsBars() {
    var sel = dom.byId("ms-bars-select");
    return Math.max(1, Number((sel && sel.value) || 8));
  }

  function getMsBars() {
    var minBars = getSelectedMsBars();
    if (webMidi.userShrankBars) { return minBars; }
    var qpb = quartersPerBar(getMsMeter());
    var minTotalQ = minBars * qpb;
    var maxBars = minBars;
    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (!tr) { return; }
      (tr.notes || []).forEach(function (n) {
        if (n.fromStepGrid) { return; }
        var onQ = n.onset_q !== undefined ? n.onset_q : (n.rawOnsetQ || 0);
        var duQ = n.dur_q !== undefined ? n.dur_q : (n.rawDurQ || 0.25);
        if (onQ >= minTotalQ - 0.02) {
          var needed = Math.ceil((onQ + Math.min(duQ, qpb)) / Math.max(0.5, qpb));
          if (needed > maxBars) { maxBars = needed; }
        }
      });
    });
    return maxBars;
  }

  function setMsBarsValue(barsNum) {
    var barsSel = dom.byId("ms-bars-select");
    if (!barsSel || !barsNum) { return; }
    var bVal = String(Math.max(1, Math.round(Number(barsNum || 8))));
    var hasB = Array.prototype.some.call(barsSel.children || [], function (o) { return o.value === bVal; });
    if (!hasB) {
      var bOpt = dom.make("option", "", bVal + " bars");
      bOpt.setAttribute("value", bVal);
      barsSel.appendChild(bOpt);
    }
    barsSel.value = bVal;
  }

  function formatWebBarBeat(qVal) {
    var qpb = Math.max(1, quartersPerBar(getMsMeter()));
    var cleanQ = Math.max(0, Number(qVal) || 0);
    var barNum = Math.floor(cleanQ / qpb) + 1;
    var beatInBar = (cleanQ % qpb) + 1;
    var beatWhole = Math.floor(beatInBar + 0.0001);
    var sub = Math.floor(((beatInBar - beatWhole) * 4) + 0.01) + 1;
    if (sub > 1 && sub <= 4) { return "Bar " + barNum + "." + beatWhole + "." + sub; }
    return "Bar " + barNum + "." + beatWhole;
  }

  function syncWebPlayheadUI(qOverride) {
    var qVal = qOverride !== undefined ? qOverride : (webMidi.playheadQ || 0);
    var posEl = dom.byId("ms-pos-readout");
    if (posEl) { posEl.textContent = formatWebBarBeat(qVal); }
    if (!webMidi.recording && !webMidi.playingBack && !webMidi.vocalRecording && dom.byId("web-midi-timer")) {
      dom.byId("web-midi-timer").textContent = formatRecClock(Math.max(0, qVal * (60 / getMsBpm())));
    }
  }

  function ensureWebPlayheadVisible(qVal) {
    var zoomSel = dom.byId("ms-roll-zoom");
    var zVal = (zoomSel && zoomSel.value) || "fit";
    var bars = getMsBars();
    if (zVal === "fit") {
      webMidi.rollViewStartBar = 0;
      return;
    }
    var visBars = Math.min(bars, Math.max(2, Number(zVal) || bars));
    var qpb = Math.max(1, quartersPerBar(getMsMeter()));
    var curBar = Math.floor(Math.max(0, qVal) / qpb);
    if (curBar < webMidi.rollViewStartBar) {
      webMidi.rollViewStartBar = curBar;
    } else if (curBar >= webMidi.rollViewStartBar + visBars) {
      webMidi.rollViewStartBar = Math.max(0, Math.min(bars - visBars, curBar - Math.floor(visBars * 0.25)));
    }
  }

  function totalNotesCount() {
    var total = 0;
    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (tr && tr.notes) { total += tr.notes.length; }
    });
    return total + webMidi.activeRecNotes.size;
  }

  /* ---- Undo / Redo & IndexedDB Local Draft Storage ---- */

  var startupScoreSuperseded = false;
  var pendingStartupDraft = null;
  var midiDraft = {
    db: null, ready: false, dirty: false, writing: false, timer: 0, suppressMark: false,
    revision: null, temporary: null, reading: true
  };
  var storageWarning = "Local saving unavailable. Export your project before leaving.";

  // A rehearsal can use the whole editor without taking ownership of its saved draft.
  function needsTemporaryPractice() {
    return !classroom && (midiDraft.temporary || !midiDraft.ready ||
      midiDraft.revision !== null || midiDraft.dirty || midiDraft.writing);
  }

  function beginTemporaryPractice() {
    // An edit can arrive before the share request (or even the draft read) finishes.
    // Nothing typed into that placeholder belongs to the saved project.
    var savedSnapshot = pendingStartupDraft;
    if (savedSnapshot) {
      pendingStartupDraft = null;
      midiDraft.dirty = false;
    }
    var snap = savedSnapshot || captureUndoSnapshot();
    midiDraft.temporary = {
      snapshot: snap, undo: savedSnapshot ? [] : webMidi.undoStack,
      redo: savedSnapshot ? [] : webMidi.redoStack, edited: false
    };
    // A pending timer, pagehide or write completion must only flush the original.
    clearTimeout(midiDraft.timer);
    saveMidiDraftNow();
    webMidi.undoStack = [];
    webMidi.redoStack = [];
    var notice = dom.byId("ms-practice-protected");
    if (notice) { notice.hidden = false; }
    showDraftStatus("Temporary project. Export to keep changes.");
  }

  function returnFromPractice() {
    var previous = midiDraft.temporary;
    if (!previous) { return; }
    if (midiDraft.reading && !academyEditor) {
      previous.returnWhenReady = true;
      showDraftStatus("Opening your saved project...");
      return;
    }
    if (webMidi.recording || webMidi.vocalRecording) {
      showStatusBanner("Stop recording before returning to your project.", { warn: true });
      return;
    }
    if (previous.edited && !window.confirm("Discard your temporary edits and return to the previous project? Cancel to export first.")) { return; }
    if (webMidi.importAbort) { webMidi.importAbort.abort(); }
    stopWebMidiPlaybackOnly();
    if (learnState.active) { exitLearnMode(); }
    practice.close();
    webMidi.undoStack = previous.undo;
    webMidi.redoStack = previous.redo;
    restoreSnapshot(previous.snapshot, true);
    midiDraft.temporary = null;
    var notice = dom.byId("ms-practice-protected");
    if (notice) { notice.hidden = true; }
    showDraftStatus(midiDraft.ready ? "Returned to previous project" : storageWarning);
    dom.byId("ms-practice-open").focus();
  }

  function showDraftStatus(msg) {
    var el = dom.byId("ms-draft-status");
    if (el && el.textContent !== msg) { el.textContent = msg; }
  }

  function markMidiDraftChanged() {
    invalidateExport();
    if (midiDraft.suppressMark) { return; }
    if (pendingStartupDraft && !midiDraft.temporary) {
      startupScoreSuperseded = true;
      beginTemporaryPractice();
    }
    if (midiDraft.temporary) {
      midiDraft.temporary.edited = true;
      return;
    }
    var restoreBtn = dom.byId("ms-restore-draft-btn");
    if (restoreBtn && !restoreBtn.hidden) {
      restoreBtn.hidden = true;
      restoreBtn.onclick = null;
      showStatusBanner("");
    }
    startupScoreSuperseded = true;
    midiDraft.dirty = true;
    if (!midiDraft.ready) { return; }
    showDraftStatus("Saving local draft...");
    clearTimeout(midiDraft.timer);
    midiDraft.timer = setTimeout(saveMidiDraftNow, 300);
  }

  function captureUndoSnapshot() {
    var snap = {
      activeTemplateId: webMidi.activeTemplateId,
      practice: Boolean(webMidi.practice), practice_ppq: webMidi.practicePpq, practice_pickup: webMidi.practicePickup,
      grid: dom.byId("ms-q-grid").value, strength: dom.byId("ms-q-strength").value,
      swing: dom.byId("ms-swing").value, humanize: dom.byId("ms-humanize-btn").classList.contains("on"),
      legato: dom.byId("ms-legato-btn").classList.contains("on"),
      title: (dom.byId("ms-title") && dom.byId("ms-title").value) || "Studio Arrangement",
      composer: (dom.byId("ms-composer") && dom.byId("ms-composer").value) || "",
      tempoMarking: (dom.byId("ms-tempo-marking") && dom.byId("ms-tempo-marking").value) || "auto",
      lyrics: (dom.byId("ms-vocal-lyrics") && dom.byId("ms-vocal-lyrics").value) || "",
      bpm: getScoreBpm(),
      meter: getMsMeter(),
      key: (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto",
      bars: getMsBars(), userShrankBars: Boolean(webMidi.userShrankBars),
      tracks: {},
      customPartIds: webMidi.customPartIds.slice(),
      stepGrid: JSON.parse(JSON.stringify(webMidi.stepGrid)),
      sections: JSON.parse(JSON.stringify(webMidi.sections)),
      chordOverrides: JSON.parse(JSON.stringify(webMidi.chordOverrides)),
      subBarChords: JSON.parse(JSON.stringify(webMidi.subBarChords || []))
    };
    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (tr) { snap.tracks[tid] = JSON.parse(JSON.stringify(tr)); }
    });
    // A range is local UI state, not part of the MIDI or a proposed edit.
    if (!academyEditor) { excerptHistory.set(snap, scoreExcerpt); }
    return snap;
  }

  function pushUndoSnapshot() {
    markMidiDraftChanged();
    if (webMidi.recording) { return; }
    webMidi.undoStack.push(captureUndoSnapshot());
    if (webMidi.undoStack.length > 40) { webMidi.undoStack.shift(); }
    webMidi.redoStack = [];
  }

  function restoreSnapshot(snap, skipDraftMark) {
    invalidateExport();
    if (!snap) { return; }
    if (!skipDraftMark) { markMidiDraftChanged(); }
    if (practice && !skipDraftMark) { practice.close(); }
    if (!academyEditor && (skipDraftMark || excerptHistory.has(snap))) {
      restoreExcerpt(excerptHistory.get(snap));
    }
    webMidi.activeTemplateId = typeof snap.activeTemplateId === "string" ? snap.activeTemplateId : "";
    webMidi.practice = snap.practice === true;
    webMidi.practicePpq = snap.practice_ppq || 480;
    webMidi.practicePickup = snap.practice_pickup || null;
    if (snap.grid !== undefined) {
      dom.byId("ms-q-grid").value = snap.grid;
      dom.byId("ms-q-strength").value = academyEditor && !snap.strength ? "100" : snap.strength;
      dom.byId("ms-swing").value = academyEditor && !snap.swing ? "50" : snap.swing;
      dom.byId("ms-humanize-btn").classList.toggle("on", Boolean(snap.humanize));
      dom.byId("ms-legato-btn").classList.toggle("on", Boolean(snap.legato));
    }
    webMidi.userShrankBars = Boolean(snap.userShrankBars);
    if (snap.title !== undefined && dom.byId("ms-title")) { dom.byId("ms-title").value = snap.title; }
    if (snap.composer !== undefined && dom.byId("ms-composer")) { dom.byId("ms-composer").value = snap.composer; }
    if (snap.tempoMarking !== undefined && dom.byId("ms-tempo-marking")) {
      dom.byId("ms-tempo-marking").value = snap.tempoMarking || "auto";
      if (webSheetCtrl) { webSheetCtrl.setTempoPreset(snap.tempoMarking || "auto"); }
    }
    if (snap.lyrics !== undefined && dom.byId("ms-vocal-lyrics")) { dom.byId("ms-vocal-lyrics").value = snap.lyrics; }
    if (snap.bpm && dom.byId("web-midi-bpm")) {
      dom.byId("web-midi-bpm").value = String(snap.bpm);
      reanchorLiveTransportBpm(snap.bpm);
    }
    if (snap.meter && dom.byId("ms-meter-only")) {
      var mSel = dom.byId("ms-meter-only");
      var hasMOpt = Array.prototype.some.call(mSel.children || [], function (o) { return o.value === snap.meter; });
      if (!hasMOpt) {
        var newOpt = dom.make("option", "", snap.meter);
        newOpt.setAttribute("value", snap.meter);
        mSel.appendChild(newOpt);
      }
      mSel.value = snap.meter;
    }
    if (snap.key && dom.byId("web-midi-key")) { dom.byId("web-midi-key").value = snap.key; }
    if (snap.bars) { setMsBarsValue(snap.bars); }
    webMidi.tracks = makeEmptyTrackMap();
    webMidi.customPartIds = (snap.customPartIds || []).slice();
    webMidi.customPartIds.forEach(function (id) {
      var num = /^part_(\d+)$/.exec(id);
      if (num) { webMidi.customPartSeq = Math.max(webMidi.customPartSeq, Number(num[1])); }
    });
    Object.keys(snap.tracks || {}).forEach(function (tid) {
      webMidi.tracks[tid] = JSON.parse(JSON.stringify(snap.tracks[tid]));
    });
    webMidi.stepGrid = JSON.parse(JSON.stringify(snap.stepGrid || makeEmptyStepGrid()));
    webMidi.sections = JSON.parse(JSON.stringify(snap.sections || { 0: "verse" }));
    webMidi.chordOverrides = JSON.parse(JSON.stringify(snap.chordOverrides || {}));
    webMidi.subBarChords = JSON.parse(JSON.stringify(snap.subBarChords || []));
    if (!webMidi.tracks[webMidi.armedTrack]) { webMidi.armedTrack = "lead"; }
    if (webSheetCtrl && webSheetCtrl.state) {
      webSheetCtrl.state.selectedRef = null;
      webSheetCtrl.invalidate();
    }
    selectArmedTrack(webMidi.armedTrack, true);
    renderWebPianoKeys();
    renderChordPads();
    renderStepSequencerGrid();
    syncWebMidiReadout(null);
    updateConditioningPreview();
    drawWebPianoRoll();
    if (learnState.active) { restartLearnPass(); }
    if (practice && webMidi.practice) { practice.open(false); }
  }

  function disableDraftSaving(message) {
    if (midiDraft.db) { midiDraft.db.close(); }
    midiDraft.db = null;
    midiDraft.ready = false;
    clearTimeout(midiDraft.timer);
    if (!classroom) { showDraftStatus(message || storageWarning); }
  }

  function saveMidiDraftNow() {
    if (!midiDraft.ready || !midiDraft.dirty || !midiDraft.db || midiDraft.writing) { return; }
    midiDraft.dirty = false;
    midiDraft.writing = true;
    var conflict = false;
    function failed() {
      midiDraft.writing = false;
      disableDraftSaving(conflict ? "Draft changed in another tab. Export your work before reloading." : storageWarning);
    }
    try {
      var snap = midiDraft.temporary ? midiDraft.temporary.snapshot : captureUndoSnapshot();
      var revision = midiDraft.revision;
      var updated = Math.max(Date.now(), (revision || 0) + 1);
      var tx = midiDraft.db.transaction(["drafts"], "readwrite");
      var store = tx.objectStore("drafts");
      // Compare and save in one transaction, including the initially empty slot.
      var current = store.get("active");
      current.onsuccess = function () {
        if ((current.result ? current.result.savedAt || 0 : null) !== revision) {
          conflict = true;
          tx.abort();
          return;
        }
        try {
          store.put({ version: 1, savedAt: updated, snapshot: snap }, "active");
        } catch (_e) { tx.abort(); }
      };
      tx.oncomplete = function () {
        midiDraft.revision = updated;
        midiDraft.writing = false;
        if (midiDraft.dirty) { saveMidiDraftNow(); }
        else if (midiDraft.ready && !midiDraft.temporary) { showDraftStatus("Saved locally in browser"); }
      };
      tx.onabort = failed;
    } catch (_e) { failed(); }
  }

  function resolveStartupDraft(savedSnap, sharedSlug) {
    midiDraft.reading = false;
    if (academyEditor) { return; }
    var preview = midiDraft.temporary;
    if (snapshotHasDraft(savedSnap)) {
      if (preview) {
        // A file or example opened before storage returned. Both Return and Undo
        // must lead back to the actual saved project, never the startup placeholder.
        var index = webMidi.undoStack.indexOf(preview.snapshot);
        if (index !== -1) { webMidi.undoStack[index] = savedSnap; }
        preview.snapshot = savedSnap;
        preview.undo = [];
        preview.redo = [];
        midiDraft.dirty = false;
      } else if (sharedSlug || midiDraft.dirty || (startupScoreSuperseded && !linkedSongLoad)) {
        pendingStartupDraft = savedSnap;
      }
    }
    if (preview && preview.returnWhenReady) {
      returnFromPractice();
    } else if (preview && midiDraft.ready) {
      showDraftStatus("Temporary project. Export to keep changes.");
    }
  }

  function openLocalDraftDb() {
    return new Promise(function (resolve) {
      if (classroom) { resolve(null); return; }
      var finished = false;
      var timer = setTimeout(unavailable, 5000);
      function unavailable() {
        if (finished) { return; }
        finished = true;
        clearTimeout(timer);
        disableDraftSaving();
        resolve(null);
      }
      try {
        var req = window.indexedDB.open("elemusic-free-midi-studio-v1", 1);
        req.onupgradeneeded = function () {
          req.result.createObjectStore("drafts");
        };
        req.onerror = req.onblocked = unavailable;
        req.onsuccess = function () {
          var db = req.result;
          if (finished) { db.close(); return; }
          midiDraft.db = db;
          db.onversionchange = db.onclose = function () {
            if (finished) { disableDraftSaving(); } else { unavailable(); }
          };
          try {
            var tx = db.transaction(["drafts"], "readonly");
            var g = tx.objectStore("drafts").get("active");
            tx.onabort = unavailable;
            tx.oncomplete = function () {
              if (finished) { return; }
              finished = true;
              clearTimeout(timer);
              midiDraft.revision = g.result ? g.result.savedAt || 0 : null;
              midiDraft.ready = true;
              showDraftStatus("Local autosave ready");
              resolve(g.result && g.result.snapshot ? g.result.snapshot : null);
            };
          } catch (_e) { unavailable(); }
        };
      } catch (_e) { unavailable(); }
    });
  }

  /* ---- Quantize, Synthesis & Active Voices ---- */

  function quantizeStepQuarters() {
    var g = (dom.byId("ms-q-grid") && dom.byId("ms-q-grid").value) || "16";
    if (g === "0") { return 0; }
    if (g === "4") { return 1.0; }
    if (g === "8") { return 0.5; }
    if (g === "16") { return 0.25; }
    if (g === "32") { return 0.125; }
    if (g === "8T") { return 1.0 / 3.0; }
    if (g === "16T") { return 1.0 / 6.0; }
    return 0.25;
  }

  function isClientNoteListPolyphonic(notesList) {
    if (!notesList || notesList.length < 2) { return false; }
    var sorted = notesList.slice().sort(function (a, b) {
      return (a.onset_q || 0) - (b.onset_q || 0) || (a.midi || 0) - (b.midi || 0);
    });
    var chordClusters = 0;
    var i = 0;
    while (i < sorted.length) {
      var io = sorted[i].onset_q || 0;
      var pcs = new Set([((Number(sorted[i].midi) % 12) + 12) % 12]);
      var j = i + 1;
      while (j < sorted.length && Math.abs((sorted[j].onset_q || 0) - io) <= 0.085) {
        pcs.add(((Number(sorted[j].midi) % 12) + 12) % 12);
        j++;
      }
      if (pcs.size >= 3) { return true; }
      if (pcs.size === 2) { chordClusters += 1; }
      i = Math.max(i + 1, j);
    }
    return chordClusters >= 2;
  }

  function recomputeTrackQuantize(tid) {
    var tr = webMidi.tracks[tid];
    if (!tr || !tr.notes) { return; }
    var step = quantizeStepQuarters();
    var strength = Number((dom.byId("ms-q-strength") && dom.byId("ms-q-strength").value) || 100) / 100;
    var swingPct = Number((dom.byId("ms-swing") && dom.byId("ms-swing").value) || 50);
    var humanize = Boolean(dom.byId("ms-humanize-btn") && dom.byId("ms-humanize-btn").classList.contains("on"));
    var legatoLead = Boolean(dom.byId("ms-legato-btn") && dom.byId("ms-legato-btn").classList.contains("on"));

    tr.notes.forEach(function (n, idx) {
      var rawOn = n.rawOnsetQ !== undefined ? n.rawOnsetQ : (n.onset_q || 0);
      var rawDur = n.rawDurQ !== undefined ? n.rawDurQ : (n.dur_q || 0.25);
      var strumOff = Number(n.strumOffsetQ || 0);
      n.rawOnsetQ = rawOn;
      n.rawDurQ = rawDur;
      var qOn = rawOn;
      var clocked = n.fromStepGrid || n.fromGrid;
      if (webMidi.practice && step === 0 && !humanize) {
        n.onset_q = rawOn;
        n.dur_q = rawDur;
        n.velocity = n.rawVel !== undefined ? n.rawVel : (n.velocity || 96);
        return;
      }
      var minDur = clocked ? 0.0625 : 0.08;
      var qDur = Math.max(minDur, rawDur);
      if (step > 0 && !clocked) {
        var baseRawOn = Math.max(0, rawOn - strumOff);
        var snapped = Math.round(baseRawOn / step) * step;
        qOn = baseRawOn + (snapped - baseRawOn) * strength + strumOff;
        if (!n.sheetExplicitDur) {
          var fullRawDur = rawDur + strumOff;
          var snappedFullDur = Math.max(step * 0.5, Math.round(fullRawDur / step) * step);
          var fullQuantDur = fullRawDur + (snappedFullDur - fullRawDur) * (strength * 0.75);
          qDur = Math.max(0.08, fullQuantDur - strumOff);
        }
      }
      if (swingPct > 50.5 && (step === 0.25 || step === 0.5) && !clocked) {
        var baseQOn = Math.max(0, qOn - strumOff);
        var subIdx = Math.round(baseQOn / step);
        if (Math.abs(baseQOn - subIdx * step) < step * 0.24 && subIdx % 2 === 1) {
          qOn += ((swingPct - 50) / 50) * step * 0.66;
        }
      }
      var vel = n.rawVel !== undefined ? n.rawVel : (n.velocity || 96);
      n.rawVel = vel;
      if (humanize) {
        var hSeed = Math.sin((idx + 1) * 12.9898 + n.midi * 78.233) * 43758.5453;
        var frac = hSeed - Math.floor(hSeed);
        qOn = Math.max(0, qOn + (frac - 0.5) * 0.022);
        vel = Math.max(24, Math.min(126, Math.round(vel + (frac - 0.5) * 10)));
      }
      n.onset_q = Math.max(0, Number(qOn.toFixed(4)));
      n.dur_q = Math.max(minDur, Number(qDur.toFixed(4)));
      if (n.loopEndQ > 0) {
        n.onset_q = Math.min(n.onset_q, n.loopEndQ - 0.08);
        n.dur_q = Math.min(n.dur_q, n.loopEndQ - n.onset_q);
      }
      n.velocity = vel;
    });

    tr.notes.sort(function (a, b) { return a.onset_q - b.onset_q || b.midi - a.midi; });

    if (tid === "lead" && legatoLead && tr.notes.length > 1 && !isClientNoteListPolyphonic(tr.notes)) {
      var k;
      for (k = 0; k < tr.notes.length - 1; k++) {
        var cur = tr.notes[k];
        var nxt = tr.notes[k + 1];
        if (Math.abs(nxt.onset_q - cur.onset_q) <= 0.085) { continue; }
        var gap = nxt.onset_q - (cur.onset_q + cur.dur_q);
        if (gap < 0 && cur.dur_q < 1.75) {
          cur.dur_q = Math.max(0.08, Number((nxt.onset_q - cur.onset_q - 0.01).toFixed(4)));
        } else if (gap > 0 && gap <= 0.14) {
          cur.dur_q = Number((nxt.onset_q - cur.onset_q).toFixed(4));
        }
      }
    }
  }

  function recomputeAllQuantizedNotes() {
    allTrackIds().forEach(recomputeTrackQuantize);
  }

  function markWebKeyActive(midi, on) {
    var list = webMidi.keyEls.get(midi);
    if (!list) { return; }
    list.forEach(function (elNode) {
      elNode.classList.toggle("active", Boolean(on));
    });
  }

  function markWebKeyArpLit(midi, on) {
    var list = webMidi.keyEls.get(midi);
    if (!list) { return; }
    list.forEach(function (elNode) {
      elNode.classList.toggle("arp-lit", Boolean(on));
    });
  }

  function tidIsPerc(tid, patchOverride) {
    var tr = getTrack(tid);
    var p = patchOverride || (tr && tr.patch) || "piano";
    return tid === "perc" || p === "studio_perc" || p === "drum_kit";
  }

  var percNoiseBuf = null;
  function getPercNoiseBuffer(ctx) {
    if (percNoiseBuf && percNoiseBuf.sampleRate === ctx.sampleRate) { return percNoiseBuf; }
    try {
      var sr = ctx.sampleRate || 44100;
      var len = Math.floor(sr * 0.65);
      var buf = ctx.createBuffer(1, len, sr);
      var ch = buf.getChannelData(0);
      var seed = 0x1234567;
      for (var i = 0; i < len; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        ch[i] = (seed / 2147483648.0) - 1.0;
      }
      percNoiseBuf = buf;
      return buf;
    } catch (_e) {
      return null;
    }
  }

  function playPercussionVoice(midi, velocity, volScale, startAtSec, destination) {
    var ctx = getAudioCtx();
    if (!ctx || !isFinite(midi)) { return null; }
    var vScale = volScale !== undefined && isFinite(volScale) ? Number(volScale) : 1.0;
    if (vScale <= 0.001) { return null; }
    try {
      var now = Math.max(ctx.currentTime, startAtSec !== undefined && isFinite(startAtSec) ? startAtSec : ctx.currentTime);
      var vel = Math.max(0.15, Math.min(1.0, (Number(velocity) || 100) / 127)) * Math.min(1.5, vScale);
      var out = destination || getPianoOut(ctx);
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var flt = ctx.createBiquadFilter();
      var master = ctx.createGain();

      if (midi === 36 || midi === 35 || midi === 47) {
        var isTimp = midi === 47;
        var kDur = isTimp ? 0.65 : 0.28;
        osc1.type = "sine";
        osc2.type = "triangle";
        osc1.frequency.setValueAtTime(isTimp ? 132 : 154, now);
        osc1.frequency.exponentialRampToValueAtTime(isTimp ? 64 : 46, now + (isTimp ? 0.28 : 0.10));
        osc2.frequency.setValueAtTime(isTimp ? 198 : 96, now);
        osc2.frequency.exponentialRampToValueAtTime(42, now + 0.08);
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(isTimp ? 640 : 420, now);
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(Math.max(0.001, 0.80 * vel), now + 0.003);
        master.gain.exponentialRampToValueAtTime(0.0001, now + kDur);
        osc1.connect(flt); osc2.connect(flt); flt.connect(master); master.connect(out);
        osc1.start(now); osc2.start(now);
        osc1.stop(now + kDur + 0.03); osc2.stop(now + kDur + 0.03);
        return { osc1: osc1, osc2: osc2, master: master, endAt: now + kDur + 0.05 };
      }

      var nBuf = getPercNoiseBuffer(ctx);
      var isSnareOrClap = midi === 38 || midi === 40 || midi === 39;
      var isHatOrShaker = midi === 42 || midi === 44 || midi === 46 || midi === 49 || midi === 54 || midi === 69 || midi === 82;
      if (nBuf && (isSnareOrClap || isHatOrShaker)) {
        var nSrc = ctx.createBufferSource();
        nSrc.buffer = nBuf;
        var nFlt = ctx.createBiquadFilter();
        var nGain = ctx.createGain();
        var nDur = midi === 49 ? 0.55 : midi === 46 ? 0.30 : midi === 54 ? 0.16 : midi === 38 || midi === 40 ? 0.19 : midi === 39 ? 0.15 : midi === 69 ? 0.11 : 0.075;
        if (isSnareOrClap) {
          nFlt.type = "bandpass";
          nFlt.frequency.setValueAtTime(midi === 39 ? 1350 : 2100, now);
          nFlt.Q.setValueAtTime(midi === 39 ? 1.9 : 0.9, now);
          nGain.gain.setValueAtTime(0.0001, now);
          if (midi === 39) {
            nGain.gain.linearRampToValueAtTime(0.50 * vel, now + 0.002);
            nGain.gain.linearRampToValueAtTime(0.12 * vel, now + 0.011);
            nGain.gain.linearRampToValueAtTime(0.55 * vel, now + 0.014);
            nGain.gain.linearRampToValueAtTime(0.14 * vel, now + 0.024);
            nGain.gain.linearRampToValueAtTime(0.62 * vel, now + 0.027);
          } else {
            nGain.gain.linearRampToValueAtTime(0.58 * vel, now + 0.002);
          }
          nGain.gain.exponentialRampToValueAtTime(0.0001, now + nDur);
        } else {
          nFlt.type = midi === 82 || midi === 69 ? "bandpass" : "highpass";
          nFlt.frequency.setValueAtTime(midi === 82 ? 5800 : midi === 69 ? 4400 : midi === 54 ? 6600 : 7400, now);
          nFlt.Q.setValueAtTime(midi === 82 || midi === 69 ? 1.8 : 0.8, now);
          nGain.gain.setValueAtTime(0.0001, now);
          nGain.gain.linearRampToValueAtTime((midi === 42 ? 0.42 : 0.48) * vel, now + (midi === 82 ? 0.008 : 0.002));
          nGain.gain.exponentialRampToValueAtTime(0.0001, now + nDur);
        }
        nSrc.connect(nFlt); nFlt.connect(nGain); nGain.connect(out);
        nSrc.start(now); nSrc.stop(now + nDur + 0.02);

        if (midi === 38 || midi === 40 || midi === 54) {
          osc1.type = "triangle"; osc2.type = "sine";
          osc1.frequency.setValueAtTime(midi === 54 ? 3150 : 196, now);
          osc1.frequency.exponentialRampToValueAtTime(midi === 54 ? 2800 : 128, now + 0.07);
          osc2.frequency.setValueAtTime(midi === 54 ? 4720 : 330, now);
          master.gain.setValueAtTime(0.0001, now);
          master.gain.linearRampToValueAtTime((midi === 54 ? 0.16 : 0.36) * vel, now + 0.002);
          master.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
          osc1.connect(master); osc2.connect(master); master.connect(out);
          osc1.start(now); osc2.start(now);
          osc1.stop(now + 0.10); osc2.stop(now + 0.10);
        }
        return { osc1: nSrc, osc2: nSrc, master: nGain, endAt: now + nDur + 0.03 };
      }

      var isWood = midi === 75 || midi === 37 || midi === 63 || midi === 64;
      osc1.type = midi === 81 ? "sine" : (isWood ? "triangle" : "square");
      osc2.type = "sine";
      var fBase = midi === 75 ? 2350 : midi === 37 ? 1180 : midi === 63 ? 330 : midi === 64 ? 215 : midi === 81 ? 3520 : 240;
      osc1.frequency.setValueAtTime(fBase, now);
      if (midi === 63 || midi === 64) {
        osc1.frequency.exponentialRampToValueAtTime(fBase * 0.76, now + 0.14);
      }
      osc2.frequency.setValueAtTime(fBase * (midi === 81 ? 1.51 : 1.58), now);
      flt.type = "bandpass";
      flt.frequency.setValueAtTime(fBase * 1.15, now);
      flt.Q.setValueAtTime(midi === 75 ? 4.5 : 1.6, now);
      var dur = midi === 81 ? 0.45 : (midi === 63 || midi === 64) ? 0.22 : 0.11;
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(Math.max(0.001, 0.56 * vel), now + 0.002);
      master.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc1.connect(flt); osc2.connect(flt); flt.connect(master); master.connect(out);
      osc1.start(now); osc2.start(now);
      osc1.stop(now + dur + 0.02); osc2.stop(now + dur + 0.02);
      return { osc1: osc1, osc2: osc2, master: master, endAt: now + dur + 0.05 };
    } catch (_e) {
      return null;
    }
  }

  function playSynthVoice(midi, velocity, startAtSec, durationSec, patchOverride, volScale, synthCfg, trackIdRef, destination) {
    var ctx = getAudioCtx();
    if (!ctx || !isFinite(midi)) { return null; }
    var patchBox = dom.byId("web-midi-patch");
    var patch = patchOverride || (patchBox && patchBox.value) || "piano";
    if (patch === "studio_perc" || patch === "drum_kit") {
      return playPercussionVoice(midi, velocity, volScale, startAtSec, destination);
    }
    var vScale = volScale !== undefined && isFinite(volScale) ? Number(volScale) : 1.0;
    if (vScale <= 0.001) { return null; }

    try {
      var ratio1 = 1, ratio2 = 2;
      var safeMidi = Math.max(0, Math.min(127, Number(midi)));
      var modulation = webMidi.modWheel || 0;
      var bendMul = Math.pow(2, (webMidi.pitchBendSemis || 0) / 12);
      var freq = midiToFreq(safeMidi) * bendMul;
      if (!isFinite(freq) || freq <= 10) { return null; }
      var vel = Math.max(0.14, Math.min(1.0, (Number(velocity) || 100) / 127)) * Math.min(1.5, vScale);
      var now = Math.max(ctx.currentTime, startAtSec !== undefined && isFinite(startAtSec) ? startAtSec : ctx.currentTime);

      var master = ctx.createGain();
      var filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      var g2 = ctx.createGain();
      var attSec = 0.005, peakMul = 0.58, susMul = 0.24, relSec = 0.12;

      if (patch === "rhodes" || patch === "felt_piano") {
        var isFelt = patch === "felt_piano";
        osc1.type = "sine"; osc2.type = "triangle";
        ratio2 = isFelt ? 1.001 : 2;
        g2.gain.setValueAtTime(Math.max(0.001, (isFelt ? 0.22 : 0.32) * vel), now);
        g2.gain.exponentialRampToValueAtTime(0.012, now + 0.48);
        filter.frequency.setValueAtTime(isFelt ? 1200 + vel * 900 : 2600 + vel * 2000, now);
        attSec = 0.008; peakMul = 0.54; susMul = 0.18;
      } else if (patch === "synth" || patch === "alto_sax" || patch === "french_horn") {
        var isHorn = patch === "french_horn";
        osc1.type = "sawtooth"; osc2.type = isHorn ? "triangle" : "sawtooth";
        ratio2 = 1.004;
        g2.gain.setValueAtTime(0.5, now);
        filter.frequency.setValueAtTime(isHorn ? 950 + vel * 1400 : 1200 + vel * 3000, now);
        filter.Q.setValueAtTime(isHorn ? 1.4 : 2.6, now);
        attSec = isHorn ? 0.038 : 0.012; peakMul = 0.46; susMul = 0.28;
      } else if (patch === "strings" || patch === "solo_violin" || patch === "cello_bass" || patch === "pad" || patch === "flute" || patch === "vocal_lead") {
        var isFlute = patch === "flute" || patch === "vocal_lead";
        osc1.type = isFlute ? "triangle" : "sawtooth"; osc2.type = "sine";
        ratio1 = 0.999; ratio2 = 1.002;
        g2.gain.setValueAtTime(isFlute ? 0.36 : 0.58, now);
        filter.frequency.setValueAtTime(isFlute ? 3000 : 2200, now);
        attSec = isFlute ? 0.022 : 0.055; peakMul = 0.46; susMul = 0.32; relSec = 0.16;
      } else if (patch === "upright_bass" || patch === "electric_bass" || patch === "synth_bass") {
        osc1.type = patch === "synth_bass" ? "sawtooth" : "triangle"; osc2.type = "sine";
        g2.gain.setValueAtTime(Math.max(0.001, 0.26 * vel), now);
        filter.frequency.setValueAtTime(patch === "synth_bass" ? 950 + vel * 1200 : 760 + vel * 600, now);
        attSec = 0.006; peakMul = 0.66; susMul = 0.24;
      } else if (patch === "pluck" || patch === "harp" || patch === "nylon_guitar") {
        osc1.type = "triangle"; osc2.type = "sine";
        g2.gain.setValueAtTime(Math.max(0.001, 0.34 * vel), now);
        g2.gain.exponentialRampToValueAtTime(0.002, now + 0.22);
        filter.frequency.setValueAtTime(3400, now);
        filter.frequency.exponentialRampToValueAtTime(800, now + 0.65);
        attSec = 0.003; peakMul = 0.60; susMul = 0.08;
      } else {
        osc1.type = "triangle"; osc2.type = "sine";
        g2.gain.setValueAtTime(Math.max(0.001, 0.42 * vel), now);
        g2.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        filter.frequency.setValueAtTime(1900 + vel * 3000, now);
        filter.frequency.exponentialRampToValueAtTime(900, now + 1.3);
        attSec = 0.004; peakMul = 0.62; susMul = 0.20;
      }

      osc1.frequency.setValueAtTime(freq * ratio1, now);
      osc2.frequency.setValueAtTime(freq * ratio2, now);
      var defSyn = makeDefaultSynth(patch);
      var syn = synthCfg || defSyn;
      var synCut = isFinite(syn.cutoff) ? Number(syn.cutoff) : defSyn.cutoff;
      var synRes = isFinite(syn.reso) ? Number(syn.reso) : defSyn.reso;
      var synAtt = isFinite(syn.attack) ? Number(syn.attack) : defSyn.attack;
      var synRel = isFinite(syn.release) ? Number(syn.release) : defSyn.release;
      var synDet = isFinite(syn.detune) ? Number(syn.detune) : defSyn.detune;
      var isCustomTone = syn.macro !== defSyn.macro || Math.abs(synCut - defSyn.cutoff) >= 1 ||
        Math.abs(synRes - defSyn.reso) >= 1 || Math.abs(synAtt - defSyn.attack) >= 1 ||
        Math.abs(synRel - defSyn.release) >= 1 || Math.abs(synDet - defSyn.detune) >= 1;
      if (isCustomTone) {
        if (Math.abs(synCut - defSyn.cutoff) >= 1 || syn.macro !== defSyn.macro) {
          var baseCut = 180 * Math.pow(13500 / 180, Math.max(0, Math.min(100, synCut)) / 100);
          var effCut = Math.min(16000, baseCut + vel * (syn.macro === "plucky_arp" || syn.macro === "acid_reso" ? 2600 : 700));
          if (filter.frequency.cancelScheduledValues) { filter.frequency.cancelScheduledValues(now); }
          filter.frequency.setValueAtTime(Math.max(80, effCut), now);
          if (syn.macro === "plucky_arp" || syn.macro === "acid_reso") {
            filter.frequency.exponentialRampToValueAtTime(Math.max(160, baseCut * 0.42), now + 0.24);
          }
        }
        if (Math.abs(synRes - defSyn.reso) >= 1 || syn.macro !== defSyn.macro) {
          filter.Q.setValueAtTime(0.7 + (Math.max(0, Math.min(100, synRes)) / 100) * 11.5, now);
        }
        if (synDet > 0 && osc1.detune && osc2.detune) {
          var cents = (synDet / 100) * 28;
          osc1.detune.setValueAtTime(-cents * 0.5, now);
          osc2.detune.setValueAtTime(cents * 0.5, now);
        }
        if (Math.abs(synAtt - defSyn.attack) >= 1 || syn.macro !== defSyn.macro) {
          attSec = 0.002 + Math.pow(Math.max(0, Math.min(100, synAtt)) / 100, 2.0) * 0.58;
        }
        if (Math.abs(synRel - defSyn.release) >= 1 || syn.macro !== defSyn.macro) {
          relSec = 0.04 + Math.pow(Math.max(0, Math.min(100, synRel)) / 100, 1.8) * 1.65;
        }
      }

      var peakGain = Math.max(0.001, peakMul * vel);
      var endAt = 0;
      if (durationSec !== undefined && isFinite(durationSec)) {
        var safeDur = destination ? Math.max(0.012, durationSec) : Math.max(0.045, Math.min(12.0, durationSec));
        var effAtt = Math.min(attSec, safeDur * 0.45);
        var tPeak = now + Math.max(0.003, effAtt);
        var tStop = Math.max(tPeak + 0.008, now + safeDur);
        var tEnd = tStop + Math.max(0.03, relSec);
        if (now > ctx.currentTime) { master.gain.setValueAtTime(0.0001, ctx.currentTime); }
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(peakGain, tPeak);
        master.gain.exponentialRampToValueAtTime(Math.max(0.0003, susMul * vel), tStop);
        master.gain.exponentialRampToValueAtTime(0.0001, tEnd);
        endAt = tEnd + 0.03;
      } else {
        if (now > ctx.currentTime) { master.gain.setValueAtTime(0.0001, ctx.currentTime); }
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(peakGain, now + Math.max(0.003, attSec));
        master.gain.exponentialRampToValueAtTime(Math.max(0.0003, susMul * vel), now + Math.max(0.08, attSec + 1.2));
      }

      filter.detune.setValueAtTime(modulation * 1200, now);
      var lfoRef = null, lfoGainRef = null;
      if (modulation > 0.03 || patch === "solo_violin" || patch === "flute" || patch === "alto_sax" || patch === "vocal_lead") {
        var lfo = ctx.createOscillator();
        var lfoG = ctx.createGain();
        lfo.frequency.setValueAtTime(5.5, now);
        lfoG.gain.setValueAtTime(freq * (0.002 + 0.010 * (modulation || 0.20)), now);
        lfo.connect(lfoG); lfoG.connect(osc1.frequency); lfoG.connect(osc2.frequency);
        lfo.start(now);
        if (endAt > 0) { lfo.stop(endAt); }
        lfoRef = lfo; lfoGainRef = lfoG;
      }

      osc1.connect(filter); osc2.connect(g2); g2.connect(filter); filter.connect(master); master.connect(destination || getPianoOut(ctx));
      osc1.start(now); osc2.start(now);
      if (endAt > 0) { osc1.stop(endAt); osc2.stop(endAt); }
      return { osc1: osc1, osc2: osc2, filter: filter, master: master, lfo: lfoRef, lfoGain: lfoGainRef, ratio1: ratio1, ratio2: ratio2, cutoff: synCut, resonance: synRes, detune: synDet, modulation: modulation, baseMidi: safeMidi, rel: relSec, attack: attSec, peakGain: peakGain, startAt: now, trackId: trackIdRef || "lead", endAt: endAt };
    } catch (_e2) {
      return null;
    }
  }

  function playTrackVoice(tid, midi, velocity, startAtSec, durationSec, destination) {
    var tr = getTrack(tid);
    if (tr) {
      var anySolo = allTrackIds().some(function (id) { return webMidi.tracks[id] && webMidi.tracks[id].solo; });
      if (tr.mute || (anySolo && !tr.solo)) { return null; }
    }
    var volVal = tr && tr.volume !== undefined ? Number(tr.volume) : 1.0;
    return playSynthVoice(midi, velocity, startAtSec, durationSec, tr ? tr.patch : "piano", volVal, tr ? tr.synth : null, tid, destination);
  }

  function updateActiveWebSynthVoicesLive() {
    if (!webAudioCtx) { return; }
    var now = webAudioCtx.currentTime;
    var bendMul = Math.pow(2, (webMidi.pitchBendSemis || 0) / 12);
    webMidi.activeVoices.forEach(function (v) {
      if (!v || v.baseMidi === undefined) { return; }
      var tr = getTrack(v.trackId);
      var syn = (tr && tr.synth) || makeDefaultSynth(tr && tr.patch);
      var f = midiToFreq(v.baseMidi) * bendMul;
      try {
        if (v.osc1.frequency.setTargetAtTime) {
          v.osc1.frequency.setTargetAtTime(f * v.ratio1, now, 0.014);
          v.osc2.frequency.setTargetAtTime(f * v.ratio2, now, 0.014);
        }
        if (v.cutoff !== syn.cutoff && v.filter && v.filter.frequency.setTargetAtTime) {
          var cutHz = Math.min(16000, 180 * Math.pow(13500 / 180, syn.cutoff / 100));
          v.filter.frequency.cancelScheduledValues(now);
          v.filter.frequency.setTargetAtTime(cutHz, now, 0.02);
          v.cutoff = syn.cutoff;
        }
        if (v.resonance !== syn.reso && v.filter) {
          v.resonance = syn.reso;
          v.filter.Q.setTargetAtTime(0.7 + (syn.reso / 100) * 11.5, now, 0.02);
        }
        if (v.modulation !== webMidi.modWheel && v.filter) {
          v.modulation = webMidi.modWheel || 0;
          v.filter.detune.setTargetAtTime(v.modulation * 1200, now, 0.02);
        }
        if (v.detune !== syn.detune && v.osc1.detune && v.osc1.detune.setTargetAtTime) {
          v.detune = syn.detune;
          var cents = (syn.detune / 100) * 28;
          v.osc1.detune.setTargetAtTime(-cents * 0.5, now, 0.02);
          v.osc2.detune.setTargetAtTime(cents * 0.5, now, 0.02);
        }
      } catch (_e) {}
    });
  }

  function applyVelocityCurve(vel) {
    var curve = (dom.byId("ms-vel-curve") && dom.byId("ms-vel-curve").value) || "natural";
    var v = Math.max(1, Math.min(127, Math.round(vel || 100)));
    if (curve === "fixed") { return 100; }
    var norm = v / 127;
    if (curve === "soft") { return Math.max(20, Math.min(127, Math.round(Math.pow(norm, 0.65) * 127))); }
    if (curve === "hard") { return Math.max(16, Math.min(127, Math.round(Math.pow(norm, 1.45) * 127))); }
    return v;
  }

  function resolveIncomingTargetTrack(midi, midiChannel) {
    if (midiChannel === 9) { return "perc"; }
    var route = (dom.byId("ms-midi-routing") && dom.byId("ms-midi-routing").value) || "armed";
    if (route === "omni" && midiChannel !== undefined) {
      if (midiChannel === 0) { return "lead"; }
      if (midiChannel === 1) { return "chords"; }
      if (midiChannel === 2) { return "bass"; }
      if (midiChannel === 3) { return "counter"; }
      if (midiChannel >= 4 && webMidi.customPartIds[midiChannel - 4]) {
        return webMidi.customPartIds[midiChannel - 4];
      }
    } else if (route === "split" || route === "piano") {
      if (midi < 48) { return "bass"; }
      if (midi < 60) { return "chords"; }
      return "lead";
    }
    return webMidi.armedTrack || "lead";
  }

  /* ---- Note Capture, Metronome & Arpeggiator ---- */

  function resolveWebCaptureBeatQ(ctx) {
    var secPerQ = 60 / getMsBpm();
    var qpb = quartersPerBar(getMsMeter());
    var totalLoopQ = getMsBars() * qpb;
    var loopOn = Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));
    var nowSec = ctx.currentTime;
    if (webMidi.recording) {
      var recElapQ = Math.max(0, (nowSec - webMidi.recStartTime) / secPerQ);
      var recAbsQ = (webMidi.recOriginQ || 0) + recElapQ;
      return (loopOn && totalLoopQ > 0) ? (recAbsQ % totalLoopQ) : recAbsQ;
    }
    var gapLimitSec = Math.min(3.2, Math.max(1.4, qpb * secPerQ * 1.15));
    var inPhrase = webMidi.freeOriginSec >= 0 && (
      webMidi.activeRecNotes.size > 0 ||
      webMidi.physHeldSources.size > 0 ||
      (nowSec - webMidi.freeLastSec) <= gapLimitSec
    );
    if (!inPhrase) {
      var anchorQ = webMidi.playheadQ || 0;
      if (totalLoopQ > 0 && anchorQ >= totalLoopQ - 0.05) { anchorQ = 0; }
      if (webMidi.metroLiveOn && webMidi.metroEpochSec > 0) {
        var barDurSec = qpb * secPerQ;
        var barsSinceEpoch = Math.floor((nowSec - webMidi.metroEpochSec + 0.06) / Math.max(0.2, barDurSec));
        webMidi.freeOriginSec = webMidi.metroEpochSec + barsSinceEpoch * barDurSec;
        webMidi.freeOriginQ = Math.floor((anchorQ + 0.05) / qpb) * qpb;
      } else {
        webMidi.freeOriginSec = nowSec;
        webMidi.freeOriginQ = anchorQ;
      }
      webMidi.freePhraseSeq += 1;
      webMidi.arpEpochTime = webMidi.freeOriginSec;
      webMidi.arpLastScheduledStep = -1;
    }
    webMidi.freeLastSec = nowSec;
    var freeRawQ = (webMidi.freeOriginQ || 0) + Math.max(0, (nowSec - webMidi.freeOriginSec) / secPerQ);
    var outQ = (loopOn && totalLoopQ > 0) ? (freeRawQ % totalLoopQ) : freeRawQ;
    webMidi.playheadQ = outQ;
    ensureWebPlayheadVisible(outQ);
    syncWebPlayheadUI(outQ);
    return outQ;
  }

  function commitCapturedWebNote(tid, midi, vel, onsetQ, durQ, phraseTag, strumOffsetQ, fromGrid) {
    var tr = getTrack(tid);
    var qpb = quartersPerBar(getMsMeter());
    var totalLoopQ = getMsBars() * qpb;
    var loopOn = Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));
    var minDur = fromGrid ? 0.0625 : 0.125;
    var cleanDur = Math.max(minDur, durQ);
    if (loopOn && totalLoopQ > 0 && onsetQ < totalLoopQ) {
      cleanDur = Math.min(cleanDur, Math.max(minDur, totalLoopQ - onsetQ));
    }
    var overdub = !dom.byId("ms-overdub-btn") || dom.byId("ms-overdub-btn").classList.contains("on");
    if (!overdub && !webMidi.recording && phraseTag) {
      tr.notes = (tr.notes || []).filter(function (ex) {
        if (ex.phraseTag === phraseTag) { return true; }
        var exEnd = ex.onset_q + ex.dur_q;
        return exEnd <= onsetQ + 0.02 || ex.onset_q >= onsetQ + cleanDur - 0.02;
      });
    }
    tr.notes.push({
      loopEndQ: loopOn ? totalLoopQ : undefined,
      fromGrid: fromGrid,
      midi: midi,
      rawVel: vel,
      velocity: vel,
      rawOnsetQ: onsetQ,
      rawDurQ: cleanDur,
      onset_q: onsetQ,
      dur_q: cleanDur,
      phraseTag: phraseTag || 0,
      strumOffsetQ: strumOffsetQ || 0
    });
    if (!webMidi.recording && !webMidi.playingBack) {
      var phraseCurQ = (webMidi.freeOriginSec >= 0 && webAudioCtx)
        ? ((webMidi.freeOriginQ || 0) + Math.max(0, (webAudioCtx.currentTime - webMidi.freeOriginSec) / (60 / getMsBpm())))
        : (onsetQ + cleanDur);
      var rawNextPh = Math.max(onsetQ + cleanDur, phraseCurQ);
      var nextPh = (loopOn && totalLoopQ > 0) ? (rawNextPh >= totalLoopQ - 0.02 ? 0 : (rawNextPh % totalLoopQ)) : rawNextPh;
      webMidi.playheadQ = nextPh;
      webMidi.chordStampBar = Math.min(getMsBars() - 1, Math.max(0, Math.floor(nextPh / qpb)));
      ensureWebPlayheadVisible(nextPh);
      syncWebPlayheadUI(nextPh);
    }
  }

  function flushActiveWebMidiNotes() {
    if (!webMidi.activeRecNotes.size || !webAudioCtx) { return; }
    var secPerQ = 60 / getMsBpm();
    var nowSec = webAudioCtx.currentTime;
    var touched = {};
    pushUndoSnapshot();
    webMidi.activeRecNotes.forEach(function (n) {
      var durQ = n.startedAt !== undefined ? Math.max(0.125, (nowSec - n.startedAt) / secPerQ) : 0.25;
      if (n.startedAt <= nowSec) {
        commitCapturedWebNote(n.tid, n.midi, n.velocity, n.onsetQ, durQ, n.phraseTag, n.strumOffsetQ);
      }
      touched[n.tid] = true;
    });
    webMidi.activeRecNotes.clear();
    Object.keys(touched).forEach(recomputeTrackQuantize);
    renderTrackRack();
    updateConditioningPreview();
  }

  function isWebNotePhysicallyHeld(tid, midi) {
    var held = false;
    webMidi.physHeldSources.forEach(function (entry) {
      if (held || !entry) { return; }
      if (entry.tid === tid && entry.notes && entry.notes.indexOf(midi) >= 0) { held = true; }
      if (tid === "bass" && entry.bassMidi === midi) { held = true; }
    });
    return held;
  }

  var FULL_CHORD_TEMPLATES = [
    { suf: "", iv: [0, 4, 7], prior: 0 },
    { suf: "m", iv: [0, 3, 7], prior: 0 },
    { suf: "maj7", iv: [0, 4, 7, 11], prior: -0.02 },
    { suf: "m7", iv: [0, 3, 7, 10], prior: -0.02 },
    { suf: "7", iv: [0, 4, 7, 10], prior: -0.015 },
    { suf: "maj9", iv: [0, 2, 4, 7, 11], prior: -0.03 },
    { suf: "m9", iv: [0, 2, 3, 7, 10], prior: -0.03 },
    { suf: "9", iv: [0, 2, 4, 7, 10], prior: -0.03 },
    { suf: "add9", iv: [0, 2, 4, 7], prior: -0.032 },
    { suf: "6", iv: [0, 4, 7, 9], prior: -0.038 },
    { suf: "m6", iv: [0, 3, 7, 9], prior: -0.038 },
    { suf: "sus4", iv: [0, 5, 7], prior: -0.032 },
    { suf: "sus2", iv: [0, 2, 7], prior: -0.038 },
    { suf: "7sus4", iv: [0, 5, 7, 10], prior: -0.035 },
    { suf: "dim", iv: [0, 3, 6], prior: -0.035 },
    { suf: "m7b5", iv: [0, 3, 6, 10], prior: -0.035 },
    { suf: "aug", iv: [0, 4, 8], prior: -0.045 }
  ];

  function currentWebPreferFlats() {
    var kVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    if (kVal === "auto" || kVal === "pent") { kVal = detectWebMidiKeyCode(); }
    return ["F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"].indexOf(kVal) >= 0;
  }

  function inferChordSymbolFromMidiSet(midiArr, preferFlats) {
    if (!midiArr || midiArr.length < 2) { return ""; }
    var pcs = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var uniqPcs = 0;
    var lowest = 999;
    midiArr.forEach(function (m) {
      var pc = ((Number(m) % 12) + 12) % 12;
      if (pcs[pc] === 0) { uniqPcs += 1; }
      pcs[pc] += Number(m) < 55 ? 1.55 : 1.0;
      if (Number(m) < lowest) { lowest = Number(m); }
    });
    if (uniqPcs < 2) { return ""; }
    var bassPc = ((lowest % 12) + 12) % 12;
    var names = preferFlats
      ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
      : ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    if (uniqPcs === 2) {
      var hiPc = -1;
      for (var pi = 0; pi < 12; pi++) {
        if (pi !== bassPc && pcs[pi] > 0) { hiPc = pi; break; }
      }
      var iv2 = (hiPc - bassPc + 12) % 12;
      if (iv2 === 7) { return names[bassPc] + "5"; }
      if (iv2 === 4) { return names[bassPc]; }
      if (iv2 === 3) { return names[bassPc] + "m"; }
      if (iv2 === 9) { return names[hiPc] + "m"; }
      if (iv2 === 8) { return names[hiPc]; }
      return "";
    }
    var sumW = pcs.reduce(function (a, b) { return a + b; }, 0);
    var bestSym = "", bestRoot = 0, bestTpl = null, bestSc = -999;
    for (var root = 0; root < 12; root++) {
      FULL_CHORD_TEMPLATES.forEach(function (tpl) {
        if (pcs[root] <= 0) { return; }
        var inSum = 0, matchedTones = 0;
        for (var pc = 0; pc < 12; pc++) {
          if (tpl.iv.indexOf((pc - root + 12) % 12) >= 0) {
            inSum += pcs[pc];
            if (pcs[pc] > 0) { matchedTones += 1; }
          } else {
            inSum -= pcs[pc] * 0.58;
          }
        }
        if (matchedTones < Math.min(uniqPcs, Math.min(3, tpl.iv.length))) { return; }
        var missingPenalty = (tpl.iv.length - matchedTones) * (sumW * 0.16);
        var sc = (inSum - missingPenalty) + (root === bassPc ? sumW * 0.24 : 0) + tpl.prior * sumW;
        if (sc > bestSc) {
          bestSc = sc; bestRoot = root; bestTpl = tpl; bestSym = names[root] + tpl.suf;
        }
      });
    }
    if (bestSym && lowest < 56 && bassPc !== bestRoot && bestTpl && bestTpl.iv.indexOf((bassPc - bestRoot + 12) % 12) >= 0) {
      bestSym += "/" + names[bassPc];
    }
    return bestSym;
  }

  function detectLiveHeldWebChord() {
    var heldMidis = [];
    var seenM = new Set();
    webMidi.activeRecNotes.forEach(function (an) {
      if (an.tid !== "perc" && !seenM.has(an.midi)) { seenM.add(an.midi); heldMidis.push(an.midi); }
    });
    webMidi.activeVoices.forEach(function (_v, vk) {
      var sp = vk.split(":");
      var tid = sp[0];
      var m = Number(sp[1]);
      if (tid !== "perc" && isFinite(m) && !seenM.has(m)) { seenM.add(m); heldMidis.push(m); }
    });
    if (heldMidis.length < 2) { return { chord: "", count: heldMidis.length }; }
    return { chord: inferChordSymbolFromMidiSet(heldMidis, currentWebPreferFlats()), count: heldMidis.length };
  }

  function ensureLiveHeldRollTick() {
    if (webMidi.liveHeldRafActive || webMidi.recording || webMidi.playingBack) { return; }
    if (!webMidi.activeRecNotes || webMidi.activeRecNotes.size === 0) { return; }
    webMidi.liveHeldRafActive = true;
    function stepLiveHeld() {
      if (!webMidi.activeRecNotes || webMidi.activeRecNotes.size === 0 || webMidi.recording || webMidi.playingBack) {
        webMidi.liveHeldRafActive = false;
        return;
      }
      drawWebPianoRoll();
      raf(stepLiveHeld);
    }
    raf(stepLiveHeld);
  }

  function pulseWebBeatLeds(beatFloatQ) {
    var box = dom.byId("ms-clock-leds");
    if (!box || !box.children) { return; }
    var qBar = quartersPerBar(getMsMeter());
    var numLeds = box.children.length || 4;
    var beatInBar = Math.floor(((beatFloatQ % qBar) + qBar) % qBar) % numLeds;
    var lit = (beatFloatQ - Math.floor(beatFloatQ)) < 0.36;
    for (var i = 0; i < box.children.length; i++) {
      box.children[i].classList.toggle("pulse", Boolean(lit && i === beatInBar));
    }
  }

  function clearWebBeatLeds() {
    var box = dom.byId("ms-clock-leds");
    if (!box || !box.children) { return; }
    for (var i = 0; i < box.children.length; i++) { box.children[i].classList.remove("pulse"); }
  }

  function getWebMeterBeatGrid(meterStr) {
    var parts = String(meterStr || getMsMeter() || "4/4").split("/");
    var num = Math.max(1, Number(parts[0] || 4));
    var den = Math.max(1, Number(parts[1] || 4));
    var qBar = num * (4 / den);
    var isCompound = (den === 8 && num % 3 === 0);
    return { num: num, den: den, qBar: qBar, isCompound: isCompound, beatStepQ: 4 / den, beatsInBar: num };
  }

  function setSheetCls(el, cls, on) {
    if (el && el.classList) { el.classList.toggle(cls, Boolean(on)); }
  }

  function isTransportClickAlwaysOn() {
    var sel = dom.byId("ms-click-choice");
    return Boolean(sel && sel.value === "always");
  }

  function isMetroClickActive() {
    return Boolean(webMidi.metroLiveOn || ((webMidi.playingBack || webMidi.recording) && isTransportClickAlwaysOn()));
  }

  function reanchorLiveTransportBpm(newBpm) {
    var cleanBpm = Math.max(36, Math.min(260, Math.round(Number(newBpm) || 120)));
    var prevBpm = webMidi.transportBpm || cleanBpm;
    webMidi.transportBpm = cleanBpm;
    if (webAudioCtx && webMidi.playingBack) {
      var now = webAudioCtx.currentTime;
      var curQ = webMidi.playheadQ || 0;
      webMidi.playOriginQ = curQ;
      webMidi.playStartTime = now;
      webMidi.metroPlayOrigin = curQ;
      webMidi.metroPlayStart = now;
      webMidi.schedCursorQ = curQ;
      webMidi.metroTransScheduledIdx = -1;
    } else if (webAudioCtx && webMidi.recording && webAudioCtx.currentTime >= webMidi.recStartTime) {
      var nowR = webAudioCtx.currentTime;
      var prevSecQ = 60 / prevBpm;
      var curRecQ = (webMidi.recOriginQ || 0) + Math.max(0, (nowR - webMidi.recStartTime) / prevSecQ);
      webMidi.recOriginQ = curRecQ;
      webMidi.recStartTime = nowR;
      webMidi.metroTransScheduledIdx = -1;
    } else {
      webMidi.metroTransScheduledIdx = -1;
    }
  }

  function syncWebMetroButtons(beatNum, beatsInBar, flashKind) {
    var on = Boolean(webMidi.metroLiveOn);
    var label = on ? ("Metronome: On | " + (beatNum || 1) + "/" + (beatsInBar || 4)) : "Metronome: Off";
    ["ms-metro-btn", "ms-sheet-metro-btn"].forEach(function (id) {
      var btn = dom.byId(id);
      if (!btn) { return; }
      setSheetCls(btn, "on", on);
      setSheetCls(btn, "downbeat-flash", on && flashKind === "down");
      setSheetCls(btn, "beat-flash", on && flashKind === "sub");
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      if (btn.textContent !== label) { btn.textContent = label; }
    });
  }

  function pumpMetroAudioClicks() {
    if (!isMetroClickActive()) {
      if (webMidi.metroIntervalId) { clearInterval(webMidi.metroIntervalId); webMidi.metroIntervalId = 0; }
      return;
    }
    var ctx = webAudioCtx || getAudioCtx();
    if (!ctx) { return; }
    if (ctx.state !== "running") {
      if (ctx.resume) { try { ctx.resume(); } catch (_e) {} }
      return;
    }
    var now = ctx.currentTime;
    var bpm = getMsBpm();
    var secPerQ = 60 / bpm;
    var mg = getWebMeterBeatGrid();
    var beatDurSec = mg.beatStepQ * secPerQ;
    var lookaheadSec = 0.12;

    if (webMidi.recording && now < webMidi.recStartTime) {
      webMidi.metroTransScheduledIdx = -1;
      return;
    }

    if (webMidi.playingBack || webMidi.recording) {
      var tStart = webMidi.recording ? webMidi.recStartTime : webMidi.metroPlayStart;
      var tOriginQ = webMidi.recording ? (webMidi.recOriginQ || 0) : (webMidi.metroPlayOrigin || 0);
      var curAbsQ = tOriginQ + Math.max(0, (now - tStart) / secPerQ);
      var curBeatIdx = Math.floor(curAbsQ / mg.beatStepQ);
      var maxBeatIdx = Math.floor((curAbsQ + lookaheadSec / secPerQ) / mg.beatStepQ);
      if (webMidi.metroTransScheduledIdx < curBeatIdx - 1 || webMidi.metroTransScheduledIdx > maxBeatIdx + 1) {
        webMidi.metroTransScheduledIdx = curBeatIdx - 1;
      }
      for (var bi = webMidi.metroTransScheduledIdx + 1; bi <= maxBeatIdx; bi++) {
        var beatQ = bi * mg.beatStepQ;
        var whenT = tStart + (beatQ - tOriginQ) * secPerQ;
        if (whenT >= now - 0.03) {
          var bInBarT = ((bi % mg.beatsInBar) + mg.beatsInBar) % mg.beatsInBar;
          scheduleClickNow(ctx, bInBarT === 0, Math.max(now + 0.002, whenT), mg.isCompound && bInBarT !== 0 && (bInBarT % 3 === 0));
        }
        webMidi.metroTransScheduledIdx = bi;
      }
      var phaseQT = ((curAbsQ % mg.qBar) + mg.qBar) % mg.qBar;
      webMidi.metroPhaseQ = phaseQT;
      webMidi.metroEpochSec = now - phaseQT * secPerQ;
      webMidi.metroNextBeatIdx = Math.ceil(phaseQT / mg.beatStepQ);
      return;
    }

    webMidi.metroTransScheduledIdx = -1;
    var curMeterStr = getMsMeter();
    if (bpm !== webMidi.metroLastBpm || curMeterStr !== webMidi.metroLastMeter) {
      webMidi.metroLastBpm = bpm;
      webMidi.metroLastMeter = curMeterStr;
      webMidi.metroEpochSec = now - (webMidi.metroPhaseQ || 0) * secPerQ;
      webMidi.metroNextBeatIdx = Math.max(0, Math.ceil((now - webMidi.metroEpochSec - 0.005) / beatDurSec));
    }
    if (webMidi.metroEpochSec <= 0 || now - (webMidi.metroEpochSec + webMidi.metroNextBeatIdx * beatDurSec) > 0.30) {
      webMidi.metroEpochSec = now + 0.006;
      webMidi.metroNextBeatIdx = 0;
    }
    while (webMidi.metroEpochSec + webMidi.metroNextBeatIdx * beatDurSec <= now + lookaheadSec) {
      var whenS = Math.max(now + 0.002, webMidi.metroEpochSec + webMidi.metroNextBeatIdx * beatDurSec);
      var bInBarS = ((webMidi.metroNextBeatIdx % mg.beatsInBar) + mg.beatsInBar) % mg.beatsInBar;
      scheduleClickNow(ctx, bInBarS === 0, whenS, mg.isCompound && bInBarS !== 0 && (bInBarS % 3 === 0));
      webMidi.metroNextBeatIdx += 1;
    }
    webMidi.metroPhaseQ = (Math.max(0, (now - webMidi.metroEpochSec) / secPerQ)) % mg.qBar;
  }

  function runWebMetroVisuals() {
    if (!isMetroClickActive()) { webMidi.metroRafId = 0; return; }
    var ctx = webAudioCtx;
    if (ctx && ctx.state === "running") {
      var now = ctx.currentTime;
      var secPerQ = 60 / getMsBpm();
      var mg = getWebMeterBeatGrid();
      var phaseQ = 0;
      if (webMidi.playingBack || webMidi.recording) {
        var tStart = webMidi.recording ? webMidi.recStartTime : webMidi.metroPlayStart;
        var tOriginQ = webMidi.recording ? (webMidi.recOriginQ || 0) : (webMidi.metroPlayOrigin || 0);
        var curAbsQ = tOriginQ + Math.max(0, (now - tStart) / secPerQ);
        phaseQ = ((curAbsQ % mg.qBar) + mg.qBar) % mg.qBar;
      } else {
        phaseQ = (Math.max(0, (now - (webMidi.metroEpochSec || now)) / secPerQ)) % mg.qBar;
      }
      webMidi.metroPhaseQ = phaseQ;
      var dispBeat = Math.min(mg.beatsInBar, Math.floor((phaseQ / mg.qBar) * mg.beatsInBar) + 1);
      var beatFrac = (phaseQ / mg.beatStepQ) - Math.floor(phaseQ / mg.beatStepQ);
      pulseWebBeatLeds(phaseQ);
      if (webMidi.metroLiveOn) {
        syncWebMetroButtons(dispBeat, mg.beatsInBar, beatFrac < 0.34 ? (dispBeat === 1 ? "down" : "sub") : "");
      }
      if (!webMidi.playingBack && !webMidi.recording) {
        var nowPerf = Date.now();
        if (!webMidi.metroLastDrawMs || nowPerf - webMidi.metroLastDrawMs >= 42) {
          webMidi.metroLastDrawMs = nowPerf;
          drawWebPianoRoll();
        }
      }
    }
    webMidi.metroRafId = raf(runWebMetroVisuals);
  }

  function ensureMetroEngineRunning() {
    if (!isMetroClickActive()) { return; }
    pumpMetroAudioClicks();
    if (!webMidi.metroIntervalId) {
      webMidi.metroIntervalId = window.setInterval(pumpMetroAudioClicks, 25);
    }
    if (!webMidi.metroRafId) {
      webMidi.metroRafId = raf(runWebMetroVisuals);
    }
  }

  function stopMetroEngineIfIdle() {
    if (isMetroClickActive()) { return; }
    if (webMidi.metroIntervalId) { clearInterval(webMidi.metroIntervalId); webMidi.metroIntervalId = 0; }
    if (webMidi.metroRafId && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(webMidi.metroRafId);
    }
    webMidi.metroRafId = 0;
    webMidi.metroTransScheduledIdx = -1;
    clearWebBeatLeds();
    syncWebMetroButtons(1, 4, "");
  }

  function toggleWebStudioMetronome(forceOn) {
    var nextOn = forceOn !== undefined ? Boolean(forceOn) : !webMidi.metroLiveOn;
    if (!nextOn) {
      webMidi.metroLiveOn = false;
      syncWebMetroButtons(1, 4, "");
      stopMetroEngineIfIdle();
      drawWebPianoRoll();
      return false;
    }
    var ctx = unlockAudioCtx();
    webMidi.metroLiveOn = true;
    webMidi.metroLastBpm = getMsBpm();
    webMidi.metroLastMeter = getMsMeter();
    webMidi.metroNextBeatIdx = 0;
    webMidi.metroPhaseQ = 0;
    webMidi.metroTransScheduledIdx = -1;
    webMidi.freeOriginSec = -1;
    var mg = getWebMeterBeatGrid();
    syncWebMetroButtons(1, mg.beatsInBar, "down");

    if (ctx && ctx.state === "running") {
      webMidi.metroEpochSec = ctx.currentTime + 0.005;
      ensureMetroEngineRunning();
    } else if (ctx && ctx.resume) {
      webMidi.metroEpochSec = 0;
      ctx.resume().then(function () {
        if (!webMidi.metroLiveOn) { return; }
        webMidi.metroEpochSec = ctx.currentTime + 0.005;
        webMidi.metroNextBeatIdx = 0;
        ensureMetroEngineRunning();
      }).catch(function () {});
      ensureMetroEngineRunning();
    }
    return true;
  }

  function setWebPadLatched(card, latched) {
    card.classList.toggle("latched", Boolean(latched));
    var trigger = card.querySelector(".ms-chord-sym");
    if (trigger) { trigger.setAttribute("aria-pressed", String(Boolean(latched))); }
  }

  function silenceAllWebMidiVoices() {
    webMidi.freeArpPad = null;
    webMidi.nextArpSwitch = null;
    webMidi.finishingHoldPool = null;
    webMidi.nextLoopChordStamp = null;
    cancelWebArpVoices();
    webMidi.activeVoices.forEach(function (v) {
      try { v.osc1.stop(); v.osc2.stop(); if (v.lfo) { v.lfo.stop(); } } catch (_e) {}
    });
    webMidi.activeVoices.clear();
    webMidi.sustainedNotes.clear();
    webMidi.activePointers.clear();
    webMidi.activeChordPointers.clear();
    webMidi.liveDrums.clear();
    document.querySelectorAll(".ms-drum-pad.active").forEach(function (pad) { pad.classList.remove("active"); });
    webMidi.latchedPadIdx = -1;
    webMidi.physHeldSources.clear();
    webMidi.latchedNotes = [];
    webMidi.arpKeyGlowUntil.clear();
    webMidi.keyEls.forEach(function (_list, mKey) {
      markWebKeyActive(mKey, false);
      markWebKeyArpLit(mKey, false);
    });
    document.querySelectorAll(".ms-chord-pad").forEach(function (c) {
      setWebPadLatched(c, false);
      c.classList.remove("active");
      c.classList.remove("up-next");
    });
  }

  function syncWebMidiReadout(lastMidi) {
    var count = totalNotesCount();
    var notesEl = dom.byId("web-midi-notes");
    if (notesEl) {
      var liveHeld = detectLiveHeldWebChord();
      var labelTxt = "";
      if (liveHeld.chord) {
        labelTxt = "Chord: " + liveHeld.chord + " (" + liveHeld.count + " held)";
      } else if (typeof lastMidi === "string") {
        labelTxt = lastMidi;
      } else if (lastMidi) {
        labelTxt = midiToName(lastMidi);
      }
      notesEl.textContent = labelTxt ? (labelTxt + DOT + "Notes: " + count) : ("Notes: " + count);
    }
    var hasAnyContent = count > 0 || Object.keys(webMidi.chordOverrides || {}).length > 0;
    var armedCount = (getTrack(webMidi.armedTrack).notes || []).length;
    if (dom.byId("web-midi-play")) { dom.byId("web-midi-play").disabled = count === 0; }
    if (dom.byId("web-midi-clear")) { dom.byId("web-midi-clear").disabled = !hasAnyContent; }
    if (dom.byId("ms-clear-track-btn")) {
      var stepHasAny = webMidi.armedTrack === "perc" && hasActiveStepGridCells();
      dom.byId("ms-clear-track-btn").disabled = armedCount === 0 && !stepHasAny;
    }
    if (dom.byId("web-midi-undo")) { dom.byId("web-midi-undo").disabled = webMidi.undoStack.length === 0; }
    if (dom.byId("ms-redo-btn")) { dom.byId("ms-redo-btn").disabled = webMidi.redoStack.length === 0; }
    if (dom.byId("web-midi-stop")) {
      var hasHeld = webMidi.activeRecNotes.size || webMidi.sustainedNotes.size || webMidi.activeVoices.size ||
        webMidi.physHeldSources.size || webMidi.latchedNotes.length || webMidi.freeArpPad;
      dom.byId("web-midi-stop").disabled = !(webMidi.recording || webMidi.playingBack || webMidi.vocalRecording || hasHeld);
    }
  }

  function rawWebNoteOn(midi, velocity, targetTid, batchOpts) {
    startupScoreSuperseded = true;
    var tid = targetTid || webMidi.armedTrack || "lead";
    var vKey = tid + ":" + midi;
    var ctx = webAudioCtx || getAudioCtx();
    webMidi.sustainedNotes.delete(vKey);
    if (webMidi.activeVoices.has(vKey) || webMidi.activeRecNotes.has(vKey)) {
      rawWebNoteOff(midi, true, tid, batchOpts);
    }
    var vel = applyVelocityCurve(velocity || 100);
    var startAtSec = (batchOpts && batchOpts.startAtSec !== undefined) ? batchOpts.startAtSec : undefined;
    var strumOffsetQ = (batchOpts && batchOpts.strumOffsetQ) ? Number(batchOpts.strumOffsetQ) : 0;
    var v = playTrackVoice(tid, midi, vel, startAtSec);
    if (v) { webMidi.activeVoices.set(vKey, v); }
    markWebKeyActive(midi, true);

    if (ctx && !webMidi.playingBack && !(webMidi.freePlay && !webMidi.recording)) {
      if (!webMidi.recording || ctx.currentTime >= webMidi.recStartTime || !tidIsPerc(tid)) {
        var onsetQ = (batchOpts && batchOpts.onsetQ !== undefined) ? batchOpts.onsetQ : resolveWebCaptureBeatQ(ctx);
        var startedAt = (startAtSec !== undefined && isFinite(startAtSec)) ? startAtSec : ctx.currentTime;
        if (tidIsPerc(tid, getTrack(tid).patch)) {
          if (batchOpts) {
            if (!batchOpts.undoPushed) { pushUndoSnapshot(); batchOpts.undoPushed = true; }
            commitCapturedWebNote(tid, midi, vel, onsetQ, 0.25, webMidi.recording ? 0 : webMidi.freePhraseSeq, strumOffsetQ);
            batchOpts.dirtyTracks.add(tid);
          } else {
            pushUndoSnapshot();
            commitCapturedWebNote(tid, midi, vel, onsetQ, 0.25, webMidi.recording ? 0 : webMidi.freePhraseSeq, strumOffsetQ);
            recomputeTrackQuantize(tid);
            renderTrackRack();
            updateConditioningPreview();
          }
        } else {
          webMidi.activeRecNotes.set(vKey, {
            tid: tid, midi: midi, velocity: vel, onsetQ: onsetQ,
            startedAt: webMidi.recording ? Math.max(startedAt, webMidi.recStartTime) : startedAt,
            phraseTag: webMidi.recording ? 0 : webMidi.freePhraseSeq,
            strumOffsetQ: strumOffsetQ
          });
          ensureLiveHeldRollTick();
        }
      }
    }
    if (!batchOpts) {
      syncWebMidiReadout(midi);
      drawWebPianoRoll();
    }
  }

  function rawWebNoteOff(midi, immediate, targetTid, batchOpts) {
    var tid = targetTid || webMidi.armedTrack || "lead";
    var vKey = tid + ":" + midi;
    if (webMidi.activeRecNotes.has(vKey) && webAudioCtx) {
      if (batchOpts) {
        if (!batchOpts.undoPushed) { pushUndoSnapshot(); batchOpts.undoPushed = true; }
      } else {
        pushUndoSnapshot();
      }
      var n = webMidi.activeRecNotes.get(vKey);
      webMidi.activeRecNotes.delete(vKey);
      var secPerQ = 60 / getMsBpm();
      var nowOff = webAudioCtx.currentTime;
      if (!webMidi.recording) { webMidi.freeLastSec = nowOff; }
      var durQ = n.startedAt !== undefined ? Math.max(0.125, (nowOff - n.startedAt) / secPerQ) : 0.25;
      if (n.startedAt <= nowOff) {
        commitCapturedWebNote(n.tid, n.midi, n.velocity, n.onsetQ, durQ, n.phraseTag, n.strumOffsetQ);
      }
      if (batchOpts) {
        batchOpts.dirtyTracks.add(n.tid);
      } else {
        recomputeTrackQuantize(n.tid);
        renderTrackRack();
        updateConditioningPreview();
        syncWebMidiReadout(null);
      }
    }
    if (webMidi.sustainDown && !immediate && !tidIsPerc(tid)) {
      webMidi.sustainedNotes.add(vKey);
      if (!batchOpts) { syncWebMidiReadout(null); drawWebPianoRoll(); }
      return;
    }
    webMidi.sustainedNotes.delete(vKey);
    var v = webMidi.activeVoices.get(vKey);
    if (v && webAudioCtx) {
      var now = webAudioCtx.currentTime;
      var rel = immediate ? 0.02 : (v.rel || 0.12);
      var vStart = v.startAt || now;
      var vAtt = Math.max(0.008, v.attack || 0.012);
      try {
        if (immediate && now < vStart) {
          if (v.master.gain.cancelScheduledValues) { v.master.gain.cancelScheduledValues(now); }
          v.master.gain.setValueAtTime(0.0001, now);
          v.osc1.stop(vStart + 0.01); v.osc2.stop(vStart + 0.01);
          if (v.lfo) { v.lfo.stop(vStart + 0.01); }
        } else if (!immediate && now < vStart + vAtt) {
          var tRel = vStart + Math.max(0.025, vAtt);
          if (v.master.gain.cancelScheduledValues) { v.master.gain.cancelScheduledValues(tRel); }
          v.master.gain.setValueAtTime(Math.max(0.0005, v.peakGain || 0.08), tRel);
          v.master.gain.exponentialRampToValueAtTime(0.0001, tRel + rel);
          v.osc1.stop(tRel + rel + 0.02); v.osc2.stop(tRel + rel + 0.02);
          if (v.lfo) { v.lfo.stop(tRel + rel + 0.02); }
        } else {
          var curG = Math.max(0.0001, Number(v.master.gain.value) || Math.min(0.08, Number(v.peakGain) || 0.08));
          if (v.master.gain.cancelAndHoldAtTime) {
            v.master.gain.cancelAndHoldAtTime(now);
          } else {
            if (v.master.gain.cancelScheduledValues) { v.master.gain.cancelScheduledValues(now); }
            v.master.gain.setValueAtTime(curG, now);
          }
          v.master.gain.exponentialRampToValueAtTime(0.0001, now + rel);
          v.osc1.stop(now + rel + 0.02); v.osc2.stop(now + rel + 0.02);
          if (v.lfo) { v.lfo.stop(now + rel + 0.02); }
        }
      } catch (_e) {}
      webMidi.activeVoices.delete(vKey);
    }
    markWebKeyActive(midi, false);
    if (!batchOpts) { drawWebPianoRoll(); }
  }

  /* ---- Scale Snap, 1-Key Chord Assist & Beat-Phase Arpeggiator ---- */

  function getWebArpOrder() {
    return (dom.byId("ms-arp-order") && dom.byId("ms-arp-order").value) || "off";
  }

  function getWebArpStepQ(r) {
    if (r === "4") { return 1.0; }
    if (r === "8") { return 0.5; }
    if (r === "8T") { return 1 / 3; }
    if (r === "16T") { return 1 / 6; }
    if (r === "32") { return 0.125; }
    return 0.25;
  }

  function getWebArpTiming(syncopated) {
    var rate = syncopated ? "8" : ((dom.byId("ms-arp-rate") && dom.byId("ms-arp-rate").value) || "16");
    return {
      rate: rate,
      stepQ: getWebArpStepQ(rate),
      octaves: Math.max(1, Math.min(3, Number((dom.byId("ms-arp-oct") && dom.byId("ms-arp-oct").value) || 1))),
      gate: Number((dom.byId("ms-arp-gate") && dom.byId("ms-arp-gate").value) || 0.86)
    };
  }

  function syncWebChordFeelControl() {
    var active = getWebArpOrder() !== "off";
    if (dom.byId("ms-chord-style")) { dom.byId("ms-chord-style").disabled = active; }
    if (dom.byId("ms-chord-feel-help")) { dom.byId("ms-chord-feel-help").hidden = !active; }
  }

  function snapWebMidiToScale(rawMidi) {
    var lockChoice = (dom.byId("ms-scale-lock") && dom.byId("ms-scale-lock").value) || "dots";
    if (lockChoice !== "snap") { return rawMidi; }
    var keyVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var effKey = keyVal === "auto" ? detectWebMidiKeyCode() : keyVal;
    var pcs = SCALE_PCS[effKey] || SCALE_PCS.C;
    if (!pcs || !pcs.length) { return rawMidi; }
    var pc = ((rawMidi % 12) + 12) % 12;
    if (pcs.indexOf(pc) >= 0) { return rawMidi; }
    for (var d = 1; d <= 6; d++) {
      if (pcs.indexOf((pc - d + 12) % 12) >= 0) { return rawMidi - d; }
      if (pcs.indexOf((pc + d) % 12) >= 0) { return rawMidi + d; }
    }
    return rawMidi;
  }

  function expandWebKeyChordAssist(snappedMidi) {
    var assist = (dom.byId("ms-key-chord") && dom.byId("ms-key-chord").value) || "off";
    if (assist === "off") { return [snappedMidi]; }
    if (assist === "oct") { return [snappedMidi, Math.min(108, snappedMidi + 12)]; }
    var keyVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var effKey = keyVal === "auto" ? detectWebMidiKeyCode() : keyVal;
    var pcs = SCALE_PCS[effKey === "pent" ? "C" : effKey] || SCALE_PCS.C;
    var ladder = [];
    for (var oct = 1; oct <= 8; oct++) {
      pcs.forEach(function (p) { ladder.push(oct * 12 + p); });
    }
    ladder.sort(function (a, b) { return a - b; });
    var bestIdx = 0, bestDist = 999;
    ladder.forEach(function (m, idx) {
      var dist = Math.abs(m - snappedMidi);
      if (dist < bestDist) { bestDist = dist; bestIdx = idx; }
    });
    var out = [ladder[bestIdx]];
    if (bestIdx + 2 < ladder.length) { out.push(ladder[bestIdx + 2]); }
    if (bestIdx + 4 < ladder.length) { out.push(ladder[bestIdx + 4]); }
    if (assist === "7th" && bestIdx + 6 < ladder.length) { out.push(ladder[bestIdx + 6]); }
    return out;
  }

  function activeWebArpPool() {
    if (webMidi.freeArpPad) { return webMidi.freeArpPad.pool; }
    if (webMidi.arpLatch && webMidi.latchedNotes.length) { return webMidi.latchedNotes.slice(); }
    if (webMidi.finishingHoldPool && webMidi.finishingHoldPool.length) { return webMidi.finishingHoldPool.slice(); }
    var out = [], seen = new Set();
    webMidi.physHeldSources.forEach(function (entry) {
      (entry.notes || []).forEach(function (m) {
        var k = entry.tid + ":" + m;
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ midi: m, velocity: entry.velocity, tid: entry.tid, syncopated: entry.syncopated, bassMidi: entry.bassMidi });
        }
      });
    });
    return out;
  }

  function webArpPhraseSteps(seqLen, effOrder, syncopated, stepQ) {
    if (syncopated) {
      return Math.max(4, Math.round(quartersPerBar(getMsMeter()) / (stepQ || 0.5)));
    }
    var pitchesPerCycle = effOrder === "chord" ? 1 : Math.max(1, seqLen);
    var steps = pitchesPerCycle;
    while (steps % 4 !== 0) { steps += pitchesPerCycle; }
    return steps;
  }

  function cancelWebArpVoicesFromStep(minStep) {
    var now = webAudioCtx ? webAudioCtx.currentTime : 0;
    webMidi.arpVoices = webMidi.arpVoices.filter(function (scheduled) {
      if (scheduled.step < minStep) { return true; }
      webMidi.arpLastScheduledStep = Math.min(webMidi.arpLastScheduledStep, scheduled.step - 1);
      var voice = scheduled.voice;
      if (voice && voice.endAt > now) {
        var stopAt = scheduled.at > now ? now : now + 0.012;
        try {
          if (stopAt > now && voice.master && voice.master.gain) {
            var gain = voice.master.gain;
            if (gain.cancelAndHoldAtTime) { gain.cancelAndHoldAtTime(now); }
            else { gain.cancelScheduledValues(now); }
            gain.setTargetAtTime(0.0001, now, 0.003);
          }
          voice.osc1.stop(stopAt); voice.osc2.stop(stopAt);
          if (voice.lfo) { voice.lfo.stop(stopAt); }
        } catch (_e) {}
      }
      return false;
    });
  }

  function syncAllWebChordPadCards() {
    var bankLen = (webMidi.currentChordBank && webMidi.currentChordBank.length) || 12;
    for (var i = 0; i < bankLen; i++) { syncWebChordPadCardActive(i); }
  }

  function resolveWebPhraseSwitchStep(ctx, currentPool, startStep) {
    if (!webMidi.finishPhrase || !webMidi.arpClockActive || !ctx || !currentPool || !currentPool.length) {
      return null;
    }
    var bpm = getMsBpm();
    var secPerQ = 60 / bpm;
    var originSec = currentWebClockOriginSec(ctx);
    var curBeatQ = Math.max(0, (ctx.currentTime - originSec) / secPerQ);
    var sync = getWebArpOrder() === "off" && currentPool[0] && currentPool[0].syncopated;
    var ord = sync ? "chord" : getWebArpOrder();
    if (ord === "off") { return null; }
    var timing = getWebArpTiming(sync);
    var seq = buildWebArpSequence(currentPool, ord, timing.octaves);
    var phraseSteps = webArpPhraseSteps(seq.length, ord, sync, timing.stepQ);
    var baseStep = Math.max(0, Number(startStep) || 0);
    var elapsedFromStartSec = ctx.currentTime - (originSec + baseStep * timing.stepQ * secPerQ);
    if (elapsedFromStartSec < 0.018) { return null; }
    var elapsedSteps = Math.max(0, (curBeatQ - baseStep * timing.stepQ) / timing.stepQ);
    var cycles = Math.max(1, Math.ceil((elapsedSteps - 0.02) / phraseSteps));
    var switchStep = baseStep + cycles * phraseSteps;
    var remSec = (originSec + switchStep * timing.stepQ * secPerQ) - ctx.currentTime;
    return remSec > 0.018 ? switchStep : null;
  }

  function promoteWebNextArpSwitch(sw) {
    if (!sw) { return; }
    webMidi.nextArpSwitch = null;
    webMidi.arpStartStep = sw.step;
    if (sw.mode === "free") {
      webMidi.freeArpPad = {
        index: sw.index, symbol: sw.symbol, source: sw.source, startStep: sw.step, pool: sw.pool
      };
    } else if (sw.mode === "latch") {
      webMidi.latchedNotes.forEach(function (prev) { markWebKeyActive(prev.midi, false); });
      webMidi.latchedNotes = sw.pool.slice();
      webMidi.latchedPadIdx = sw.index !== undefined ? sw.index : -1;
      webMidi.latchedNotes.forEach(function (it) { markWebKeyActive(it.midi, true); });
    } else if (sw.mode === "hold") {
      if (webMidi.finishingHoldPool) {
        webMidi.finishingHoldPool.forEach(function (prev) { markWebKeyActive(prev.midi, false); });
      }
      webMidi.finishingHoldPool = null;
      sw.pool.forEach(function (it) { markWebKeyActive(it.midi, true); });
    }
    syncAllWebChordPadCards();
    if (sw.symbol) { syncWebMidiReadout(sw.symbol); }
  }

  function setWebFinishPhrase(enabled) {
    webMidi.finishPhrase = Boolean(enabled);
    try { window.localStorage.setItem("elemusic_midi_finish_phrase", webMidi.finishPhrase ? "1" : "0"); }
    catch (_e) {}
    ["ms-arp-finish-phrase", "ms-chord-finish-phrase"].forEach(function (id) {
      var btn = dom.byId(id);
      if (btn) {
        btn.classList.toggle("on", webMidi.finishPhrase);
        btn.setAttribute("aria-pressed", String(webMidi.finishPhrase));
      }
    });
    if (!webMidi.finishPhrase && webMidi.nextArpSwitch) {
      var pending = webMidi.nextArpSwitch;
      var ctx = webAudioCtx || getAudioCtx();
      var nowStep = 0;
      if (ctx) {
        var sync = getWebArpOrder() === "off" && pending.pool[0] && pending.pool[0].syncopated;
        var timing = getWebArpTiming(sync);
        var secPerQ = 60 / getMsBpm();
        var curBeatQ = Math.max(0, (ctx.currentTime - currentWebClockOriginSec(ctx)) / secPerQ);
        nowStep = Math.max(0, Math.ceil((curBeatQ - 0.015) / timing.stepQ));
      }
      pending.step = nowStep;
      promoteWebNextArpSwitch(pending);
      cancelWebArpVoices(true);
      ensureWebMasterArpClock();
    }
    if (!webMidi.finishPhrase && webMidi.nextLoopChordStamp) {
      var loopAct = webMidi.nextLoopChordStamp;
      webMidi.nextLoopChordStamp = null;
      loopAct.applyNow();
    }
  }

  function currentWebClockOriginSec(ctx) {
    if (webMidi.recording && webMidi.recStartTime > 0) { return webMidi.recStartTime; }
    if (webMidi.playingBack && webMidi.playStartTime > 0) { return webMidi.playStartTime; }
    if (webMidi.arpEpochTime === -1 || webMidi.arpEpochTime > ctx.currentTime) {
      webMidi.arpEpochTime = ctx.currentTime;
    }
    return webMidi.arpEpochTime;
  }

  function buildWebArpSequence(pool, patOrder, octSpan) {
    var base = patOrder === "order" ? pool.slice() : pool.slice().sort(function (a, b) { return a.midi - b.midi; });
    var expanded = [];
    for (var oc = 0; oc < octSpan; oc++) {
      base.forEach(function (item) {
        expanded.push({ midi: Math.min(108, item.midi + 12 * oc), velocity: item.velocity, tid: item.tid });
      });
    }
    if (patOrder === "random") {
      var seed = expanded.reduce(function (acc, item) { return (acc * 31 + item.midi) >>> 0; }, 1);
      for (var i = expanded.length - 1; i > 0; i--) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        var j = Math.floor(seed / 4294967296 * (i + 1));
        var swap = expanded[i]; expanded[i] = expanded[j]; expanded[j] = swap;
      }
    }
    if (patOrder === "down") { return expanded.slice().reverse(); }
    if (patOrder === "updown") {
      return expanded.length <= 2 ? expanded : expanded.concat(expanded.slice(1, -1).reverse());
    }
    return expanded;
  }

  function commitDueWebArpNotes(now) {
    var dirty = new Set();
    webMidi.arpVoices.forEach(function (scheduled) {
      if (!scheduled.capture || scheduled.at > now) { return; }
      var cap = scheduled.capture;
      scheduled.capture = null;
      commitCapturedWebNote(cap.tid, cap.midi, cap.velocity, cap.onset, cap.duration, cap.phrase, 0, true);
      dirty.add(cap.tid);
    });
    if (!dirty.size) { return; }
    dirty.forEach(function (tid) { recomputeTrackQuantize(tid); });
    renderTrackRack();
    markMidiDraftChanged();
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  function cancelWebArpVoices(keepSounding) {
    var now = webAudioCtx ? webAudioCtx.currentTime : 0;
    commitDueWebArpNotes(now);
    webMidi.arpVoices = webMidi.arpVoices.filter(function (scheduled) {
      var voice = scheduled.voice;
      if (keepSounding && scheduled.at <= now) { return voice && voice.endAt > now; }
      if (scheduled.at > now) {
        webMidi.arpLastScheduledStep = Math.min(webMidi.arpLastScheduledStep, scheduled.step - 1);
      }
      if (!voice || voice.endAt <= now) { return false; }
      var stopAt = scheduled.at > now ? now : now + 0.012;
      try {
        if (stopAt > now) {
          var gain = voice.master.gain;
          if (gain.cancelAndHoldAtTime) { gain.cancelAndHoldAtTime(now); }
          else { gain.cancelScheduledValues(now); }
          gain.setTargetAtTime(0.0001, now, 0.003);
        }
        voice.osc1.stop(stopAt); voice.osc2.stop(stopAt);
        if (voice.lfo) { voice.lfo.stop(stopAt); }
      } catch (_e) {}
      return false;
    });
    webMidi.arpKeyGlowUntil.forEach(function (_time, midi) { markWebKeyArpLit(midi, false); });
    webMidi.arpKeyGlowUntil.clear();
  }

  function playWebArpVoice(tid, midi, velocity, at, duration, step, onsetQ, durationQ) {
    var voice = playTrackVoice(tid, midi, velocity, at, duration);
    var capture = onsetQ === null ? null : {
      tid: tid, midi: midi, velocity: velocity, onset: onsetQ,
      duration: durationQ, phrase: webMidi.recording ? 0 : webMidi.freePhraseSeq
    };
    webMidi.arpVoices.push({ voice: voice, at: at, step: step, capture: capture });
  }

  function tickWebArp(startIdleCapture) {
    var ctx = webAudioCtx || getAudioCtx();
    if (!ctx) { webMidi.arpClockActive = false; return; }
    var nowSec = ctx.currentTime;
    // A fresh idle take starts after the synchronous undo snapshot and readout.
    if (startIdleCapture) { webMidi.arpEpochTime = nowSec; }
    commitDueWebArpNotes(nowSec);
    webMidi.arpVoices = webMidi.arpVoices.filter(function (s) { return s.voice ? s.voice.endAt > nowSec : s.at > nowSec; });
    var previousLights = webMidi.arpKeyGlowUntil.size;
    webMidi.arpKeyGlowUntil.forEach(function (offAt, mKey) {
      if (nowSec >= offAt) { webMidi.arpKeyGlowUntil.delete(mKey); markWebKeyArpLit(mKey, false); }
      else { markWebKeyArpLit(mKey, true); }
    });
    if (webMidi.arpKeyGlowUntil.size !== previousLights) { drawWebPianoRoll(); }

    var pool = activeWebArpPool();
    var first = pool[0];
    var pattern = getWebArpOrder();
    var syncopated = pattern === "off" && first && first.syncopated;
    var effOrder = syncopated ? "chord" : pattern;
    var arpRunning = pool.length > 0 && effOrder !== "off";
    var transportRunning = webMidi.playingBack || webMidi.recording;

    if (!arpRunning && !transportRunning && webMidi.arpKeyGlowUntil.size === 0) {
      webMidi.arpClockActive = false;
      webMidi.arpLastScheduledStep = -1;
      if (!isMetroClickActive()) { clearWebBeatLeds(); }
      return;
    }

    var bpm = getMsBpm();
    var secPerQ = 60 / bpm;
    var originSec = currentWebClockOriginSec(ctx);
    var curBeatQ = Math.max(0, (nowSec - originSec) / secPerQ);
    if (!isMetroClickActive()) { pulseWebBeatLeds(curBeatQ); }

    if (arpRunning && (!webMidi.recording || nowSec >= webMidi.recStartTime - 0.105)) {
      var timing = getWebArpTiming(syncopated);
      var stepQ = timing.stepQ;
      var swingPct = Number((dom.byId("ms-swing") && dom.byId("ms-swing").value) || 50);
      var lookaheadQ = (nowSec + 0.105 - originSec) / secPerQ;
      var dueStep = Math.floor(curBeatQ / stepQ);
      if (webMidi.arpLastOrigin !== originSec || webMidi.arpLastStepQ !== stepQ || webMidi.arpLastScheduledStep < dueStep - 1) {
        webMidi.arpLastOrigin = originSec;
        webMidi.arpLastStepQ = stepQ;
        webMidi.arpLastScheduledStep = Math.max(0, Math.ceil((curBeatQ - 0.015) / stepQ)) - 1;
      }
      var seq = buildWebArpSequence(pool, effOrder, timing.octaves);
      if (webMidi.nextArpSwitch && curBeatQ >= webMidi.nextArpSwitch.step * stepQ - 0.02) {
        promoteWebNextArpSwitch(webMidi.nextArpSwitch);
        pool = activeWebArpPool();
        first = pool[0];
        syncopated = pattern === "off" && first && first.syncopated;
        effOrder = syncopated ? "chord" : pattern;
        seq = buildWebArpSequence(pool, effOrder, timing.octaves);
      }
      var totalLoopQ = getMsBars() * quartersPerBar(getMsMeter());
      var loopOn = Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));

      while ((webMidi.arpLastScheduledStep + 1) * stepQ <= lookaheadQ) {
        webMidi.arpLastScheduledStep += 1;
        var sIdx = webMidi.arpLastScheduledStep;
        var useNext = Boolean(webMidi.nextArpSwitch && sIdx >= webMidi.nextArpSwitch.step);
        var stepPool = useNext ? webMidi.nextArpSwitch.pool : pool;
        var stepFirst = stepPool[0];
        var stepBase = useNext ? webMidi.nextArpSwitch.step : (webMidi.arpStartStep || 0);
        var stepSync = pattern === "off" && stepFirst && stepFirst.syncopated;
        var stepOrder = stepSync ? "chord" : pattern;
        var stepSeq = useNext ? buildWebArpSequence(stepPool, stepOrder, timing.octaves) : seq;
        var stepBeatQ = sIdx * stepQ;
        if (swingPct > 50 && (timing.rate === "8" || timing.rate === "16") && (sIdx % 2 === 1)) {
          stepBeatQ += ((swingPct - 50) / 50) * (stepQ * 0.62);
        }
        var fireSec = Math.max(nowSec, originSec + stepBeatQ * secPerQ);
        var durQ = Math.max(0.0625, stepQ * timing.gate);
        var durSec = Math.max(0.045, durQ * secPerQ);
        var relStep = Math.max(0, sIdx - stepBase);
        var accent = (relStep % 4 === 0) ? 7 : ((relStep % 2 === 1) ? -4 : 0);
        var onsetQ = null;
        if (webMidi.recording || (!webMidi.freePlay && !webMidi.playingBack)) {
          var rawQ = (webMidi.recording ? webMidi.recOriginQ : webMidi.arpEntryOriginQ) + stepBeatQ;
          if (rawQ < totalLoopQ || loopOn) { onsetQ = loopOn ? rawQ % totalLoopQ : rawQ; }
        }
        if (stepOrder === "chord") {
          stepPool.forEach(function (item) {
            var vStep = Math.max(28, Math.min(126, applyVelocityCurve(item.velocity + accent)));
            playWebArpVoice(item.tid, item.midi, vStep, fireSec, durSec, sIdx, onsetQ, durQ);
            webMidi.arpKeyGlowUntil.set(item.midi, fireSec + durSec * 0.9);
          });
          if (stepFirst && stepFirst.bassMidi && relStep % 4 === 0) {
            playWebArpVoice("bass", stepFirst.bassMidi, 100, fireSec, durSec * 1.8, sIdx, onsetQ, durQ * 1.8);
          }
        } else if (stepSeq.length > 0) {
          var pick = stepSeq[((relStep % stepSeq.length) + stepSeq.length) % stepSeq.length];
          var vSingle = Math.max(28, Math.min(126, applyVelocityCurve(pick.velocity + accent)));
          playWebArpVoice(pick.tid, pick.midi, vSingle, fireSec, durSec, sIdx, onsetQ, durQ);
          webMidi.arpKeyGlowUntil.set(pick.midi, fireSec + durSec * 0.9);
          markWebKeyArpLit(pick.midi, true);
        }
        if (!webMidi.recording) { drawWebPianoRoll(); }
      }
    }
    webMidi.arpTimer = setTimeout(tickWebArp, 25);
  }

  function ensureWebMasterArpClock(startIdleCapture) {
    clearTimeout(webMidi.arpTimer);
    webMidi.arpClockActive = true;
    tickWebArp(startIdleCapture);
  }

  function stopFreeWebArpPad(keepSounding) {
    var pad = webMidi.freeArpPad;
    var hadNext = webMidi.nextArpSwitch;
    if (!pad && !hadNext) { return; }
    webMidi.freeArpPad = null;
    webMidi.nextArpSwitch = null;
    cancelWebArpVoices(keepSounding);
    if (pad) { syncWebChordPadCardActive(pad.index); }
    if (hadNext && hadNext.index !== undefined) { syncWebChordPadCardActive(hadNext.index); }
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  function pressWebControllerSource(sourceId, rawNotesArray, velocity, explicitTid, opts) {
    stopFreeWebArpPad();
    var tid = explicitTid || webMidi.armedTrack || "lead";
    var options = opts || {};
    if (tidIsPerc(tid, getTrack(tid).patch)) {
      rawNotesArray.forEach(function (m) { rawWebNoteOn(m, velocity, tid); });
      return;
    }
    var wasAllUp = webMidi.physHeldSources.size === 0;
    var keepGlissClock = Boolean((options.glissando || webMidi.arpLatch) && webMidi.arpClockActive);
    var ctx = getAudioCtx();
    var arpModeActive = getWebArpOrder() !== "off" || Boolean(options.syncopated);
    var padIdxOpt = options.padIdx !== undefined ? options.padIdx : -1;

    if (arpModeActive && padIdxOpt >= 0 && webMidi.finishPhrase && webMidi.arpClockActive) {
      var curActivePool = webMidi.arpLatch && webMidi.latchedNotes.length ? webMidi.latchedNotes : webMidi.finishingHoldPool;
      var activePadIdx = webMidi.arpLatch ? webMidi.latchedPadIdx : (webMidi.finishingHoldPool && webMidi.finishingHoldPool.padIdx !== undefined ? webMidi.finishingHoldPool.padIdx : -1);
      if (curActivePool && curActivePool.length) {
        if (activePadIdx === padIdxOpt && webMidi.nextArpSwitch) {
          var cancelledStep = webMidi.nextArpSwitch.step;
          webMidi.nextArpSwitch = null;
          cancelWebArpVoicesFromStep(cancelledStep);
          webMidi.physHeldSources.set(sourceId, {
            notes: rawNotesArray.slice(), velocity: velocity, tid: tid,
            syncopated: options.syncopated, bassMidi: options.bassMidi || null, padIdx: padIdxOpt
          });
          if (!webMidi.arpLatch) { webMidi.finishingHoldPool = null; }
          syncAllWebChordPadCards();
          if (options.readoutLabel) { syncWebMidiReadout(options.readoutLabel); }
          ensureWebMasterArpClock();
          return;
        }
        var swStep = activePadIdx !== padIdxOpt ? resolveWebPhraseSwitchStep(ctx, curActivePool, webMidi.arpStartStep) : null;
        if (swStep !== null) {
          var nextPool = rawNotesArray.map(function (m) {
            return { midi: m, velocity: velocity, tid: tid, syncopated: options.syncopated, bassMidi: options.bassMidi || null };
          });
          webMidi.physHeldSources.set(sourceId, {
            notes: rawNotesArray.slice(), velocity: velocity, tid: tid,
            syncopated: options.syncopated, bassMidi: options.bassMidi || null, padIdx: padIdxOpt
          });
          webMidi.nextArpSwitch = {
            step: swStep,
            mode: webMidi.arpLatch ? "latch" : "hold",
            index: padIdxOpt,
            symbol: options.readoutLabel || null,
            source: sourceId,
            pool: nextPool
          };
          cancelWebArpVoicesFromStep(swStep);
          syncAllWebChordPadCards();
          if (options.readoutLabel) { syncWebMidiReadout(options.readoutLabel + " next"); }
          ensureWebMasterArpClock();
          return;
        }
      }
    }

    webMidi.finishingHoldPool = null;
    webMidi.nextArpSwitch = null;

    if (webMidi.arpLatch && wasAllUp) {
      var prevLatchBatch = { undoPushed: false, dirtyTracks: new Set() };
      webMidi.latchedNotes.forEach(function (prev) {
        rawWebNoteOff(prev.midi, false, prev.tid, prevLatchBatch);
        if (prev.bassMidi) { rawWebNoteOff(prev.bassMidi, false, "bass", prevLatchBatch); }
      });
      if (prevLatchBatch.dirtyTracks.size > 0) {
        prevLatchBatch.dirtyTracks.forEach(recomputeTrackQuantize);
        renderTrackRack();
        updateConditioningPreview();
      }
      webMidi.latchedNotes = [];
      webMidi.latchedPadIdx = -1;
      document.querySelectorAll(".ms-chord-pad").forEach(function (c) { setWebPadLatched(c, false); });
      if (!keepGlissClock && !webMidi.playingBack && !webMidi.recording && ctx) {
        webMidi.arpEpochTime = ctx.currentTime;
        webMidi.arpLastScheduledStep = -1;
        webMidi.arpStartStep = 0;
      }
    } else if (!webMidi.arpLatch && wasAllUp && !keepGlissClock && !webMidi.playingBack && !webMidi.recording && ctx) {
      webMidi.arpEpochTime = ctx.currentTime;
      webMidi.arpLastScheduledStep = -1;
      webMidi.arpStartStep = 0;
    }

    webMidi.physHeldSources.set(sourceId, {
      notes: rawNotesArray.slice(), velocity: velocity, tid: tid,
      syncopated: options.syncopated, bassMidi: options.bassMidi || null, padIdx: padIdxOpt
    });

    if (webMidi.arpLatch) {
      if (options.padIdx !== undefined && options.padIdx >= 0) { webMidi.latchedPadIdx = options.padIdx; }
      rawNotesArray.forEach(function (m) {
        if (!webMidi.latchedNotes.some(function (x) { return x.midi === m && x.tid === tid; })) {
          webMidi.latchedNotes.push({ midi: m, velocity: velocity, tid: tid, syncopated: options.syncopated, bassMidi: options.bassMidi || null });
        }
        markWebKeyActive(m, true);
      });
    }

    if (getWebArpOrder() !== "off" || options.syncopated) {
      rawNotesArray.forEach(function (m) { markWebKeyActive(m, true); });
      var startIdleCapture = !webMidi.freePlay && !webMidi.recording && !webMidi.playingBack && ctx && wasAllUp && !keepGlissClock;
      if (startIdleCapture) {
        webMidi.arpEntryOriginQ = resolveWebCaptureBeatQ(ctx);
        webMidi.arpLastScheduledStep = -1;
        pushUndoSnapshot();
      }
      if (options.readoutLabel) { syncWebMidiReadout(options.readoutLabel); }
      ensureWebMasterArpClock(startIdleCapture);
    } else {
      var strumSec = options.strumSec || 0;
      var baseStartSec = ctx ? ctx.currentTime : 0;
      var secPerQ = 60 / getMsBpm();
      var canCap = Boolean(!learnState.active && webAudioCtx && !webMidi.playingBack && !(webMidi.freePlay && !webMidi.recording) && (!webMidi.recording || webAudioCtx.currentTime >= webMidi.recStartTime));
      var batchOn = { onsetQ: canCap ? resolveWebCaptureBeatQ(webAudioCtx) : undefined, undoPushed: false, dirtyTracks: new Set() };
      rawNotesArray.forEach(function (m, idx) {
        var delaySec = (strumSec > 0 && idx > 0) ? (idx * strumSec) : 0;
        var velStep = Math.max(40, velocity - idx * (strumSec > 0 ? 3 : 2));
        if (delaySec > 0 && ctx) {
          var strumOffQ = delaySec / secPerQ;
          var noteBatch = {
            onsetQ: batchOn.onsetQ !== undefined ? (batchOn.onsetQ + strumOffQ) : undefined,
            startAtSec: baseStartSec + delaySec,
            strumOffsetQ: strumOffQ,
            undoPushed: batchOn.undoPushed,
            dirtyTracks: batchOn.dirtyTracks
          };
          rawWebNoteOn(m, velStep, tid, noteBatch);
          batchOn.undoPushed = noteBatch.undoPushed;
        } else {
          rawWebNoteOn(m, velStep, tid, batchOn);
        }
      });
      if (options.bassMidi) {
        rawWebNoteOn(options.bassMidi, Math.min(124, velocity + 6), "bass", batchOn);
      }
      if (batchOn.dirtyTracks.size > 0) {
        batchOn.dirtyTracks.forEach(recomputeTrackQuantize);
        renderTrackRack();
        updateConditioningPreview();
      }
      syncWebMidiReadout(options.readoutLabel || rawNotesArray[rawNotesArray.length - 1] || null);
      drawWebPianoRoll();
    }
  }

  function releaseWebControllerSource(sourceId, opts) {
    var entry = webMidi.physHeldSources.get(sourceId);
    if (!entry) { return; }
    webMidi.physHeldSources.delete(sourceId);
    if (webMidi.arpLatch) { return; }
    var options = opts || {};
    if (getWebArpOrder() !== "off" || entry.syncopated) {
      if (options.glissando && webMidi.finishPhrase && webMidi.arpClockActive && entry.padIdx !== undefined && entry.padIdx >= 0) {
        if (!webMidi.finishingHoldPool) {
          var carryPool = (entry.notes || []).map(function (m) {
            return { midi: m, velocity: entry.velocity, tid: entry.tid, syncopated: entry.syncopated, bassMidi: entry.bassMidi || null };
          });
          carryPool.padIdx = entry.padIdx;
          webMidi.finishingHoldPool = carryPool;
        }
        return;
      }
      entry.notes.forEach(function (m) { markWebKeyActive(m, false); });
      if (!options.glissando && webMidi.physHeldSources.size === 0) {
        if (webMidi.finishingHoldPool) {
          webMidi.finishingHoldPool.forEach(function (it) { markWebKeyActive(it.midi, false); });
          webMidi.finishingHoldPool = null;
        }
        webMidi.nextArpSwitch = null;
        cancelWebArpVoices();
        webMidi.arpLastScheduledStep = -1;
        syncAllWebChordPadCards();
      }
    } else {
      var batchOff = { undoPushed: false, dirtyTracks: new Set() };
      entry.notes.forEach(function (m) { rawWebNoteOff(m, false, entry.tid, batchOff); });
      if (entry.bassMidi) { rawWebNoteOff(entry.bassMidi, false, "bass", batchOff); }
      if (batchOff.dirtyTracks.size > 0) {
        batchOff.dirtyTracks.forEach(recomputeTrackQuantize);
        renderTrackRack();
        updateConditioningPreview();
      }
    }
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  function webNoteOn(midi, velocity, targetTid, sourceTag) {
    var tid = targetTid || webMidi.armedTrack || "lead";
    if (learnState.active) {
      if (tidIsPerc(tid)) { tid = "lead"; }
      pressWebControllerSource(sourceTag || ("note_" + tid + "_" + midi), [midi], velocity || 100, tid, {});
      handleLearnNoteInput(midi, velocity || 100, sourceTag || "");
      return;
    }
    if (tidIsPerc(tid)) { rawWebNoteOn(midi, velocity, tid); return; }
    var snapped = snapWebMidiToScale(midi);
    var list = expandWebKeyChordAssist(snapped);
    pressWebControllerSource(sourceTag || ("note_" + tid + "_" + midi), list, velocity || 100, tid, {});
  }

  function webNoteOff(midi, immediate, targetTid, sourceTag) {
    var tid = targetTid || webMidi.armedTrack || "lead";
    if (sourceTag && webMidi.physHeldSources.has(sourceTag)) {
      releaseWebControllerSource(sourceTag);
      return;
    }
    if (tidIsPerc(tid) || immediate) { rawWebNoteOff(midi, immediate, tid); return; }
    releaseWebControllerSource(sourceTag || ("note_" + tid + "_" + midi));
  }

  /* ---- Track Rack, Mixer & Synth Strip ---- */

  function showsMidiExpression() {
    return webMidi.activeDeck === "chords" || (webMidi.activeDeck === "keys" && !tidIsPerc(webMidi.armedTrack));
  }

  function syncWebSynthStripUI(tr) {
    if (!tr) { return; }
    if (dom.byId("ms-performance-expression")) {
      dom.byId("ms-performance-expression").hidden = !showsMidiExpression();
    }
    var tone = dom.byId("ms-track-tone");
    if (tone) {
      tone.hidden = tr.patch === "studio_perc" || tr.patch === "drum_kit";
      if (dom.byId("ms-tone-heading")) {
        dom.byId("ms-tone-heading").textContent = (tr.short || tr.name) + " Tone";
      }
    }
    if (!tr.synth) { tr.synth = makeDefaultSynth(tr.patch); }
    var macroSel = dom.byId("ms-synth-macro");
    if (macroSel) {
      var mVal = tr.synth.macro || "default";
      if (mVal === "custom" && !Array.prototype.some.call(macroSel.children || [], function (o) { return o.value === "custom"; })) {
        var cOpt = dom.make("option", "", "Custom Tone");
        cOpt.setAttribute("value", "custom");
        macroSel.appendChild(cOpt);
      }
      macroSel.value = mVal;
    }
    if (dom.byId("ms-synth-cutoff")) { dom.byId("ms-synth-cutoff").value = String(tr.synth.cutoff); }
    if (dom.byId("ms-synth-reso")) { dom.byId("ms-synth-reso").value = String(tr.synth.reso); }
    if (dom.byId("ms-synth-attack")) { dom.byId("ms-synth-attack").value = String(tr.synth.attack); }
    if (dom.byId("ms-synth-release")) { dom.byId("ms-synth-release").value = String(tr.synth.release); }
    if (dom.byId("ms-synth-detune")) { dom.byId("ms-synth-detune").value = String(tr.synth.detune); }
  }

  function silenceMutedOrUnsoloedVoices() {
    var anySolo = allTrackIds().some(function (id) { return webMidi.tracks[id] && webMidi.tracks[id].solo; });
    function isSilenced(tid) {
      var tr = webMidi.tracks[tid];
      if (!tr) { return false; }
      var vol = tr.volume !== undefined ? Number(tr.volume) : 1;
      return Boolean(tr.mute || vol <= 0.001 || (anySolo && !tr.solo));
    }
    if (webMidi.playOscs && webMidi.playOscs.length) {
      webMidi.playOscs = webMidi.playOscs.filter(function (v) {
        if (v && v.trackId && isSilenced(v.trackId)) {
          try { v.osc1.stop(); v.osc2.stop(); if (v.lfo) { v.lfo.stop(); } } catch (_e) {}
          return false;
        }
        return true;
      });
    }
    webMidi.activeVoices.forEach(function (v, vk) {
      if (v && v.trackId && isSilenced(v.trackId)) {
        try { v.osc1.stop(); v.osc2.stop(); if (v.lfo) { v.lfo.stop(); } } catch (_e2) {}
        webMidi.activeVoices.delete(vk);
      }
    });
  }

  function selectArmedTrack(tid, fromDeck) {
    if (!webMidi.tracks[tid]) { return; }
    webMidi.armedTrack = tid;
    var tr = webMidi.tracks[tid];
    if (dom.byId("web-midi-patch")) { dom.byId("web-midi-patch").value = tr.patch || "piano"; }
    if (dom.byId("ms-track-vol")) { dom.byId("ms-track-vol").value = String(Math.round((tr.volume !== undefined ? tr.volume : 1) * 100)); }
    if (dom.byId("ms-part-role")) {
      dom.byId("ms-part-role").hidden = !tr.custom;
      if (tr.custom) { dom.byId("ms-part-role").value = tr.role || "counter"; }
    }
    if (dom.byId("ms-del-part-btn")) { dom.byId("ms-del-part-btn").hidden = !tr.custom; }
    syncWebSynthStripUI(tr);
    if (tr.defaultOct && webMidi.activeDeck === "keys") {
      webMidi.baseOctave = tr.defaultOct;
      renderWebPianoKeys();
    }
    if (!fromDeck) {
      var surface = tid === "perc" ? "perc" : tid === "vocal" ? "vocal" : tid === "chords" ? "chords" : "keys";
      switchMsDeck(surface, true);
    }
    renderTrackRack();
    drawWebPianoRoll();
  }

  function cleanTrackName(value) {
    if (typeof value !== "string") { return ""; }
    return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim()).slice(0, 64).join("");
  }

  function renderTrackRack() {
    var strip = dom.byId("ms-track-strip");
    if (!strip) { return; }
    dom.clear(strip);
    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (!tr) { return; }
      var isArmed = webMidi.armedTrack === tid;
      var toneCls = "tr-tone-" + ((tr.tone || 0) % 10);
      var pill = dom.make("div", "ms-track-pill " + toneCls + (isArmed ? " armed" : ""));
      pill.setAttribute("role", "tab");
      pill.setAttribute("aria-selected", isArmed ? "true" : "false");
      pill.setAttribute("data-track-id", tid);

      var trName = tr.short || tr.name || "track";
      var dot = dom.make("span", "ms-track-dot " + toneCls, "");
      var lbl = dom.make("span", "ms-track-lbl", trName);
      var cnt = dom.make("span", "ms-track-cnt", String((tr.notes || []).length));
      cnt.setAttribute("title", (tr.notes || []).length + " notes");

      var mBtn = dom.make("button", "ms-ms-btn" + (tr.mute ? " mute-on" : ""), "M");
      mBtn.setAttribute("type", "button");
      mBtn.setAttribute("aria-label", "Mute " + trName);
      mBtn.setAttribute("aria-pressed", tr.mute ? "true" : "false");
      mBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        tr.mute = !tr.mute;
        silenceMutedOrUnsoloedVoices();
        markMidiDraftChanged();
        renderTrackRack();
        updateConditioningPreview();
        drawWebPianoRoll();
      });

      var sBtn = dom.make("button", "ms-ms-btn" + (tr.solo ? " solo-on" : ""), "S");
      sBtn.setAttribute("type", "button");
      sBtn.setAttribute("aria-label", "Solo " + trName);
      sBtn.setAttribute("aria-pressed", tr.solo ? "true" : "false");
      sBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        tr.solo = !tr.solo;
        silenceMutedOrUnsoloedVoices();
        markMidiDraftChanged();
        renderTrackRack();
        updateConditioningPreview();
        drawWebPianoRoll();
      });

      pill.appendChild(dot); pill.appendChild(lbl); pill.appendChild(cnt); pill.appendChild(mBtn); pill.appendChild(sBtn);
      pill.addEventListener("click", function () { selectArmedTrack(tid); });
      strip.appendChild(pill);
    });
  }

  function switchMsDeck(deckName, fromTrack) {
    var changed = webMidi.activeDeck !== deckName;
    if (changed) {
      flushActiveWebMidiNotes();
      silenceAllWebMidiVoices();
      if (webMidi.vocalRecording) { stopVocalMicCapture(); }
    }
    webMidi.activeDeck = deckName;
    document.querySelectorAll(".ms-deck-tab").forEach(function (button) {
      var selected = button.getAttribute("data-ms-deck") === deckName;
      button.setAttribute("aria-pressed", String(selected));
      button.classList.toggle("on", selected);
      var panel = dom.byId(button.getAttribute("aria-controls"));
      if (panel) { panel.hidden = !selected; }
    });
    document.querySelectorAll("[data-ms-options]").forEach(function (options) {
      options.hidden = options.getAttribute("data-ms-options") !== deckName;
    });
    if (changed && !fromTrack) {
      var track = deckName === "keys" ? webMidi.pianoTrack : deckName;
      if (deckName === "chords" && getTrack(webMidi.armedTrack).custom) { track = webMidi.armedTrack; }
      selectArmedTrack(webMidi.tracks[track] ? track : "lead", true);
    }
    if (deckName === "keys") {
      webMidi.pianoTrack = webMidi.armedTrack;
      drawWebWheelsCanvas();
    } else if (deckName === "vocal") {
      drawVocalMicCanvas(null);
    }
    syncWebSynthStripUI(getTrack(webMidi.armedTrack));
    syncFreeplayControl();
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  /* ---- 12 Diatonic + Borrowed Smart Chord Pads ---- */

  var CHORD_PAD_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];
  var PROGRESSION_PRESETS = {
    pop_anthem: [0, 4, 5, 3],
    cinema_lift: [5, 3, 0, 4],
    neo_soul: [1, 4, 0, 5],
    royal_road: [3, 4, 2, 5],
    night_drive: [5, 3, 0, 7],
    borrowed_lift: [0, 4, 8, 0]
  };
  var PROGRESSION_PRESETS_MINOR = {
    pop_anthem: [0, 5, 2, 6],
    cinema_lift: [0, 3, 5, 4],
    neo_soul: [3, 6, 0, 5],
    royal_road: [3, 6, 2, 5],
    night_drive: [0, 5, 2, 6],
    borrowed_lift: [0, 7, 8, 0]
  };

  function applyWebChordInversion(notes, invCode) {
    var out = notes.slice().sort(function (a, b) { return a - b; });
    if (out.length < 2 || invCode === "root") { return out; }
    var isPowerOct = out.length === 3 && (out[2] - out[0]) === 12;
    if (isPowerOct) {
      if (invCode === "inv1") { return [out[1], out[0] + 12, out[1] + 12]; }
      if (invCode === "inv2") { return [out[1] - 12, out[0], out[1]]; }
      if (invCode === "drop2") { return [out[0] - 12, out[1], out[2]]; }
      return out;
    }
    if (invCode === "inv1") { out[0] += 12; return out.sort(function (a, b) { return a - b; }); }
    if (invCode === "inv2" && out.length >= 3) { out[0] += 12; out[1] += 12; return out.sort(function (a, b) { return a - b; }); }
    if (invCode === "drop2" && out.length >= 3) {
      var sorted = out.slice();
      if (sorted.length >= 5) {
        sorted[1] += 12;
      } else {
        var dropCand = sorted[sorted.length - 2] - 12;
        if (Math.abs(sorted[0] - dropCand) <= 1) {
          sorted[1] += 12;
        } else {
          sorted[sorted.length - 2] = dropCand;
        }
      }
      return sorted.sort(function (a, b) { return a - b; });
    }
    return out;
  }

  function buildDiatonicChordBank() {
    var scaleVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var effKey = scaleVal === "auto" ? detectWebMidiKeyCode() : scaleVal;
    if (effKey === "pent") { effKey = "C"; }
    var isMinor = effKey.length >= 2 && effKey.charAt(effKey.length - 1) === "m";
    var rootPc = KEY_ROOT_PC[effKey] !== undefined ? KEY_ROOT_PC[effKey] : 0;
    var ext = (dom.byId("ms-chord-ext") && dom.byId("ms-chord-ext").value) || "7th";
    var inv = (dom.byId("ms-chord-inv") && dom.byId("ms-chord-inv").value) || "root";
    var useFlats = currentWebPreferFlats() || ["F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm", "Abm"].indexOf(effKey) >= 0;
    var spellNames = useFlats
      ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
      : ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

    var specs = isMinor
      ? [
          { rom: "i", off: 0, q: "m", borrowed: false }, { rom: "ii0", off: 2, q: "dim", borrowed: false },
          { rom: "III", off: 3, q: "M", borrowed: false }, { rom: "iv", off: 5, q: "m", borrowed: false },
          { rom: "v", off: 7, q: "m", borrowed: false }, { rom: "VI", off: 8, q: "M", borrowed: false },
          { rom: "VII", off: 10, q: "M", borrowed: false }, { rom: "V7", off: 7, q: "dom", borrowed: true },
          { rom: "IV", off: 5, q: "M", borrowed: true }, { rom: "bII", off: 1, q: "M", borrowed: true },
          { rom: "V/iv", off: 0, q: "dom", borrowed: true }, { rom: "V/VI", off: 3, q: "dom", borrowed: true }
        ]
      : [
          { rom: "I", off: 0, q: "M", borrowed: false }, { rom: "ii", off: 2, q: "m", borrowed: false },
          { rom: "iii", off: 4, q: "m", borrowed: false }, { rom: "IV", off: 5, q: "M", borrowed: false },
          { rom: "V", off: 7, q: "dom", borrowed: false }, { rom: "vi", off: 9, q: "m", borrowed: false },
          { rom: "vii0", off: 11, q: "dim", borrowed: false }, { rom: "bVII", off: 10, q: "M", borrowed: true },
          { rom: "iv", off: 5, q: "m", borrowed: true }, { rom: "bVI", off: 8, q: "M", borrowed: true },
          { rom: "V/vi", off: 4, q: "dom", borrowed: true }, { rom: "V/V", off: 2, q: "dom", borrowed: true }
        ];

    return specs.map(function (sp, idx) {
      var cPc = (rootPc + sp.off) % 12;
      var rootName = spellNames[cPc];
      var iv = [0, 4, 7], suf = "";
      if (ext === "power") { iv = [0, 7, 12]; suf = "5"; }
      else if (sp.q === "m") {
        iv = ext === "9th" ? [0, 3, 7, 10, 14] : ext === "7th" ? [0, 3, 7, 10] : ext === "sus" ? [0, 5, 7] : [0, 3, 7];
        suf = ext === "9th" ? "m9" : ext === "7th" ? "m7" : ext === "sus" ? "sus4" : "m";
      } else if (sp.q === "dom") {
        iv = ext === "9th" ? [0, 4, 7, 10, 14] : ext === "7th" ? [0, 4, 7, 10] : ext === "sus" ? [0, 5, 7, 10] : [0, 4, 7];
        suf = ext === "9th" ? "9" : ext === "7th" ? "7" : ext === "sus" ? "7sus4" : "";
      } else if (sp.q === "dim") {
        iv = ext === "triad" ? [0, 3, 6] : [0, 3, 6, 10];
        suf = ext === "triad" ? "dim" : "m7b5";
      } else {
        iv = ext === "9th" ? [0, 4, 7, 11, 14] : ext === "7th" ? [0, 4, 7, 11] : ext === "sus" ? [0, 2, 4, 7] : [0, 4, 7];
        suf = ext === "9th" ? "maj9" : ext === "7th" ? "maj7" : ext === "sus" ? "add9" : "";
      }
      var baseMidi = 48 + cPc;
      var midis = applyWebChordInversion(iv.map(function (x) { return baseMidi + x; }), inv);
      return {
        roman: sp.rom, symbol: rootName + suf, bassMidi: 36 + cPc, midis: midis,
        borrowed: Boolean(sp.borrowed), hotkey: CHORD_PAD_HOTKEYS[idx] || "",
        noteNames: midis.map(function (m) { return spellNames[((m % 12) + 12) % 12]; }).join(" ")
      };
    });
  }

  function syncWebChordPadCardActive(padIdx) {
    if (padIdx === null || padIdx === undefined || padIdx < 0) { return; }
    var card = document.querySelector('.ms-chord-pad[data-pad-idx="' + padIdx + '"]');
    if (!card) { return; }
    var stillHeld = false;
    webMidi.activeChordPointers.forEach(function (idx) { if (idx === padIdx) { stillHeld = true; } });
    if (!stillHeld && webMidi.physHeldSources.has("hkpad_" + padIdx)) { stillHeld = true; }
    var latched = webMidi.freeArpPad ? webMidi.freeArpPad.index === padIdx : (webMidi.arpLatch && webMidi.latchedPadIdx === padIdx);
    var upNext = Boolean(webMidi.nextArpSwitch && webMidi.nextArpSwitch.index === padIdx);
    setWebPadLatched(card, latched);
    card.classList.toggle("up-next", upNext);
    card.classList.toggle("active", stillHeld);
  }

  function triggerChordPadDown(padObj, padEl, holdKey, extraOpts) {
    var ctx = unlockAudioCtx();
    if (!ctx) { return; }
    var opts = extraOpts || {};
    var feel = (dom.byId("ms-chord-style") && dom.byId("ms-chord-style").value) || "block";
    var targetTid = (webMidi.armedTrack !== "perc" && webMidi.tracks[webMidi.armedTrack] && webMidi.tracks[webMidi.armedTrack].custom) ? webMidi.armedTrack : "chords";
    var syncopated = feel === "comp";
    var arpActive = getWebArpOrder() !== "off";
    var padIdx = opts.padIdx !== undefined ? opts.padIdx : (padEl && padEl.getAttribute ? Number(padEl.getAttribute("data-pad-idx")) : -1);
    if (padEl) { padEl.classList.add("active"); }

    var repeat = webMidi.freePlay && !webMidi.recording && (arpActive || syncopated);
    if (opts.refresh && !repeat) { stopFreeWebArpPad(); return; }
    if (repeat) {
      var nextPool = padObj.midis.map(function (midi) {
        return { midi: midi, velocity: 94, tid: targetTid, syncopated: syncopated, bassMidi: padObj.bassMidi };
      });
      var previous = webMidi.freeArpPad;
      if (previous) {
        var sameAsCurrent = previous.index === padIdx;
        var sameAsPending = Boolean(webMidi.nextArpSwitch && webMidi.nextArpSwitch.index === padIdx);
        if (sameAsCurrent && webMidi.nextArpSwitch && (opts.glissando || opts.refresh)) {
          var cancelStep = webMidi.nextArpSwitch.step;
          webMidi.nextArpSwitch = null;
          cancelWebArpVoicesFromStep(cancelStep);
          syncAllWebChordPadCards();
          syncWebMidiReadout(previous.symbol || padObj.symbol);
          ensureWebMasterArpClock();
          return;
        }
        var sameTapStop = !opts.glissando && !opts.refresh && ((sameAsCurrent && !webMidi.nextArpSwitch) || sameAsPending);
        if (sameTapStop) {
          stopFreeWebArpPad(false);
          return;
        }
        if (!opts.refresh && !sameAsCurrent && webMidi.finishPhrase) {
          var switchStep = resolveWebPhraseSwitchStep(ctx, previous.pool, previous.startStep || webMidi.arpStartStep || 0);
          if (switchStep !== null) {
            webMidi.nextArpSwitch = {
              step: switchStep,
              mode: "free",
              index: padIdx,
              symbol: padObj.symbol,
              source: holdKey,
              pool: nextPool
            };
            cancelWebArpVoicesFromStep(switchStep);
            syncAllWebChordPadCards();
            syncWebMidiReadout((previous.symbol || "Chord") + " -> " + padObj.symbol + " next");
            ensureWebMasterArpClock();
            return;
          }
        }
        stopFreeWebArpPad(true);
      } else {
        webMidi.latchedNotes.forEach(function (item) {
          rawWebNoteOff(item.midi, true, item.tid);
          if (item.bassMidi) { rawWebNoteOff(item.bassMidi, true, "bass"); }
          markWebKeyActive(item.midi, false);
        });
        webMidi.latchedNotes = [];
        var priorPadIdx = webMidi.latchedPadIdx;
        webMidi.latchedPadIdx = -1;
        syncWebChordPadCardActive(priorPadIdx);
        cancelWebArpVoices();
        if (!webMidi.playingBack) { webMidi.arpEpochTime = ctx.currentTime; }
        webMidi.arpLastScheduledStep = -1;
        webMidi.arpStartStep = 0;
      }
      var curStepStart = 0;
      if (previous && webMidi.arpClockActive) {
        var curTiming = getWebArpTiming(syncopated);
        var curBeat = Math.max(0, (ctx.currentTime - currentWebClockOriginSec(ctx)) / (60 / getMsBpm()));
        curStepStart = Math.max(0, Math.ceil((curBeat - 0.015) / curTiming.stepQ));
      }
      webMidi.arpStartStep = curStepStart;
      webMidi.freeArpPad = {
        index: padIdx, symbol: padObj.symbol, source: holdKey, startStep: curStepStart, pool: nextPool
      };
      syncAllWebChordPadCards();
      syncWebMidiReadout(padObj.symbol);
      ensureWebMasterArpClock();
      return;
    }

    pressWebControllerSource(holdKey || ("pad_" + padObj.symbol), padObj.midis, 94, targetTid, {
      syncopated: syncopated,
      strumSec: feel === "strum" ? 0.026 : 0,
      bassMidi: arpActive || feel !== "strum" ? padObj.bassMidi : null,
      glissando: Boolean(opts.glissando),
      padIdx: padIdx,
      readoutLabel: padObj.symbol
    });

    if (webMidi.arpLatch && padEl && !webMidi.nextArpSwitch) {
      document.querySelectorAll(".ms-chord-pad").forEach(function (c) { setWebPadLatched(c, false); });
      setWebPadLatched(padEl, true);
      if (padIdx >= 0) { webMidi.latchedPadIdx = padIdx; }
    }
  }

  function releaseChordPadUp(holdKey, extraOpts) {
    releaseWebControllerSource(holdKey, extraOpts);
  }

  function stampWebSingleChordBarAt(padObj, barIdx) {
    var qpb = quartersPerBar(getMsMeter());
    var startQ = barIdx * qpb, endQ = startQ + qpb;
    var feel = (dom.byId("ms-chord-style") && dom.byId("ms-chord-style").value) || "block";
    var globalArp = getWebArpOrder();
    var swingPct = Number((dom.byId("ms-swing") && dom.byId("ms-swing").value) || 50);

    webMidi.tracks.chords.notes = (webMidi.tracks.chords.notes || []).filter(function (n) {
      return n.onset_q < startQ - 0.02 || n.onset_q >= endQ - 0.02;
    });

    if (globalArp !== "off") {
      var timing = getWebArpTiming(false);
      var stepQ = timing.stepQ;
      var pool = padObj.midis.map(function (m) { return { midi: m, velocity: 90, tid: "chords" }; });
      var seq = buildWebArpSequence(pool, globalArp, timing.octaves);
      var steps = Math.max(1, Math.round(qpb / stepQ));
      for (var s = 0; s < steps; s++) {
        var onQ = startQ + s * stepQ;
        if (swingPct > 50 && (timing.rate === "8" || timing.rate === "16") && (s % 2 === 1)) {
          onQ += ((swingPct - 50) / 50) * (stepQ * 0.62);
        }
        var dQ = Math.max(0.0625, stepQ * timing.gate);
        if (globalArp === "chord") {
          padObj.midis.forEach(function (m) {
            webMidi.tracks.chords.notes.push({ midi: m, rawVel: 90, velocity: 90, rawOnsetQ: onQ, rawDurQ: dQ, onset_q: onQ, dur_q: dQ, fromGrid: true });
          });
        } else {
          var item = seq[s % seq.length];
          webMidi.tracks.chords.notes.push({ midi: item.midi, rawVel: 90, velocity: 90, rawOnsetQ: onQ, rawDurQ: dQ, onset_q: onQ, dur_q: dQ, fromGrid: true });
        }
      }
    } else if (feel === "comp") {
      [0, 1.5, 2.5, 3.0].filter(function (b) { return b < qpb; }).forEach(function (off, cIdx) {
        var dQC = cIdx === 1 ? 0.75 : 0.45;
        padObj.midis.forEach(function (m) {
          webMidi.tracks.chords.notes.push({ midi: m, rawVel: 92, velocity: 92, rawOnsetQ: startQ + off, rawDurQ: dQC, onset_q: startQ + off, dur_q: dQC });
        });
      });
    } else {
      padObj.midis.forEach(function (m, idx) {
        var strumQ = feel === "strum" ? idx * 0.05 : 0;
        var durB = Math.max(0.25, qpb - strumQ - 0.04);
        webMidi.tracks.chords.notes.push({ midi: m, rawVel: 88, velocity: 88, rawOnsetQ: startQ + strumQ, rawDurQ: durB, onset_q: startQ + strumQ, dur_q: durB, strumOffsetQ: strumQ });
      });
    }
    webMidi.tracks.chords.notes.sort(function (a, c) { return a.onset_q - c.onset_q || bPitchCmp(a, c); });

    webMidi.tracks.bass.notes = (webMidi.tracks.bass.notes || []).filter(function (n) {
      return n.onset_q < startQ - 0.02 || n.onset_q >= endQ - 0.02;
    });
    webMidi.tracks.bass.notes.push({ midi: padObj.bassMidi, rawVel: 96, velocity: 96, rawOnsetQ: startQ, rawDurQ: qpb * 0.48, onset_q: startQ, dur_q: qpb * 0.48 });
    if (qpb >= 4) {
      webMidi.tracks.bass.notes.push({ midi: padObj.bassMidi, rawVel: 90, velocity: 90, rawOnsetQ: startQ + qpb * 0.5, rawDurQ: qpb * 0.46, onset_q: startQ + qpb * 0.5, dur_q: qpb * 0.46 });
    }
    webMidi.tracks.bass.notes.sort(function (a, c) { return a.onset_q - c.onset_q; });
    webMidi.subBarChords = (webMidi.subBarChords || []).filter(function (sc) { return sc.bar !== barIdx; });
    webMidi.chordOverrides[barIdx] = padObj.symbol;
  }

  function bPitchCmp(a, c) { return (a.midi || 0) - (c.midi || 0); }

  function pruneFutureWebChordBassOscs(afterAudioSec) {
    var now = webAudioCtx ? webAudioCtx.currentTime : 0;
    webMidi.playOscs = (webMidi.playOscs || []).filter(function (v) {
      if (!v || (v.playTid !== "chords" && v.playTid !== "bass")) { return true; }
      if (!(v.playStartAt >= afterAudioSec - 0.002)) { return true; }
      var stopAt = v.playStartAt > now ? now : now + 0.012;
      try {
        if (stopAt > now && v.master && v.master.gain) {
          var g = v.master.gain;
          if (g.cancelAndHoldAtTime) { g.cancelAndHoldAtTime(now); }
          else { g.cancelScheduledValues(now); }
          g.setTargetAtTime(0.0001, now, 0.003);
        }
        v.osc1.stop(stopAt); v.osc2.stop(stopAt);
        if (v.lfo) { v.lfo.stop(stopAt); }
      } catch (_e) {}
      return false;
    });
  }

  function rescheduleWebLiveChordBassFrom(fromQ, switchAudioSec) {
    if (!webMidi.playingBack || !webAudioCtx) { return; }
    pruneFutureWebChordBassOscs(switchAudioSec);
    if ((webMidi.schedCursorQ || 0) > fromQ) {
      var prevMutes = {};
      allTrackIds().forEach(function (tid) {
        var tr = getTrack(tid);
        prevMutes[tid] = Boolean(tr.mute);
        if (tid !== "chords" && tid !== "bass") { tr.mute = true; }
      });
      try {
        pumpWebArrangementWindow(webAudioCtx, webMidi.playStartTime, webMidi.playOriginQ || 0, fromQ, webMidi.schedCursorQ, null);
      } finally {
        allTrackIds().forEach(function (tid) { getTrack(tid).mute = prevMutes[tid]; });
      }
    }
  }

  function stampChordAtNextBar(padObj) {
    unlockAudioCtx();
    var bars = getMsBars();
    var qpb = quartersPerBar(getMsMeter());
    var ctx = getAudioCtx();

    if (webMidi.playingBack && ctx) {
      var curQ = webMidi.playheadQ || 0;
      var curBar = Math.min(bars - 1, Math.max(0, Math.floor(curQ / qpb) % bars));
      var inBarQ = curQ % qpb;
      var applyLiveBar = function (barTarget, fromQ, switchAudioSec) {
        pushUndoSnapshot();
        stampWebSingleChordBarAt(padObj, barTarget);
        webMidi.chordStampBar = (barTarget + 1) % bars;
        rescheduleWebLiveChordBassFrom(fromQ, switchAudioSec);
        renderTrackRack();
        syncWebMidiReadout(padObj.symbol);
        updateConditioningPreview();
        drawWebPianoRoll(webMidi.playheadQ);
        if (dom.byId("web-midi-badge")) {
          dom.byId("web-midi-badge").textContent = "Stamped " + padObj.symbol + " on Bar " + (barTarget + 1);
          dom.byId("web-midi-badge").className = "rec-badge on";
        }
      };
      if (webMidi.finishPhrase && inBarQ > 0.06 && (qpb - inBarQ) > 0.06) {
        var switchQ = (Math.floor(curQ / qpb) + 1) * qpb;
        var nextTargetBar = (curBar + 1) % bars;
        webMidi.nextLoopChordStamp = {
          switchQ: switchQ,
          applyAtBoundary: function (boundaryAudioSec, boundaryLoopQ) {
            applyLiveBar(nextTargetBar, boundaryLoopQ, boundaryAudioSec);
          },
          applyNow: function () {
            applyLiveBar(curBar, webMidi.playheadQ || 0, ctx.currentTime + 0.01);
          }
        };
        if (dom.byId("web-midi-badge")) {
          dom.byId("web-midi-badge").textContent = "Finishing Bar " + (curBar + 1) + " -> " + padObj.symbol + " on Bar " + (nextTargetBar + 1);
          dom.byId("web-midi-badge").className = "rec-badge on";
        }
        return;
      }
      applyLiveBar(curBar, curQ, ctx.currentTime + 0.01);
      return;
    }

    pushUndoSnapshot();
    var barIdx = Math.min(bars - 1, Math.max(0, Math.floor((webMidi.playheadQ || 0) / qpb)));
    stampWebSingleChordBarAt(padObj, barIdx);
    var nextBar = (barIdx + 1) % bars;
    webMidi.chordStampBar = nextBar;
    setWebPlayheadQ(nextBar * qpb, { skipDraw: true });
    if (ctx) {
      padObj.midis.forEach(function (m, i) { playTrackVoice("chords", m, 88, ctx.currentTime + i * 0.02, 0.42); });
      playTrackVoice("bass", padObj.bassMidi, 94, ctx.currentTime, 0.46);
    }
    renderTrackRack();
    syncWebMidiReadout(padObj.symbol);
    updateConditioningPreview();
    drawWebPianoRoll();
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = "Stamped " + padObj.symbol + " on Bar " + (barIdx + 1);
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function stampWebProgressionPreset() {
    unlockAudioCtx();
    var scaleVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var effKey = scaleVal === "auto" ? detectWebMidiKeyCode() : scaleVal;
    var isMinor = effKey.length >= 2 && effKey.charAt(effKey.length - 1) === "m";
    var bank = buildDiatonicChordBank();
    var presetId = (dom.byId("ms-prog-preset") && dom.byId("ms-prog-preset").value) || "pop_anthem";
    var mapTable = isMinor ? PROGRESSION_PRESETS_MINOR : PROGRESSION_PRESETS;
    var idxs = mapTable[presetId] || mapTable.pop_anthem;
    var bars = getMsBars();
    var qpb = quartersPerBar(getMsMeter());
    var ctx = getAudioCtx();

    if (webMidi.playingBack && ctx) {
      var curQ = webMidi.playheadQ || 0;
      var curBar = Math.min(bars - 1, Math.max(0, Math.floor(curQ / qpb) % bars));
      var inBarQ = curQ % qpb;
      var previewSyms = idxs.map(function (padIdx) { return (bank[padIdx] || bank[0]).symbol; });
      var applyLiveProg = function (startBar, fromQ, switchAudioSec) {
        pushUndoSnapshot();
        var symsLive = [];
        idxs.forEach(function (padIdx, offset) {
          var p = bank[padIdx] || bank[0];
          stampWebSingleChordBarAt(p, (startBar + offset) % bars);
          symsLive.push(p.symbol);
        });
        rescheduleWebLiveChordBassFrom(fromQ, switchAudioSec);
        renderTrackRack();
        syncWebMidiReadout(null);
        updateConditioningPreview();
        drawWebPianoRoll(webMidi.playheadQ);
        if (dom.byId("web-midi-badge")) {
          dom.byId("web-midi-badge").textContent = "Stamped 4 Bars: " + symsLive.join(" -> ");
          dom.byId("web-midi-badge").className = "rec-badge on";
        }
      };
      if (webMidi.finishPhrase && inBarQ > 0.06 && (qpb - inBarQ) > 0.06) {
        var switchQ = (Math.floor(curQ / qpb) + 1) * qpb;
        var nextProgBar = (curBar + 1) % bars;
        webMidi.nextLoopChordStamp = {
          switchQ: switchQ,
          applyAtBoundary: function (boundaryAudioSec, boundaryLoopQ) {
            applyLiveProg(nextProgBar, boundaryLoopQ, boundaryAudioSec);
          },
          applyNow: function () {
            applyLiveProg(curBar, webMidi.playheadQ || 0, ctx.currentTime + 0.01);
          }
        };
        if (dom.byId("web-midi-badge")) {
          dom.byId("web-midi-badge").textContent = "Finishing Bar " + (curBar + 1) + " -> " + previewSyms.join(" -> ") + " on Bar " + (nextProgBar + 1);
          dom.byId("web-midi-badge").className = "rec-badge on";
        }
        return;
      }
      applyLiveProg(curBar, curQ, ctx.currentTime + 0.01);
      return;
    }

    pushUndoSnapshot();
    var baseBar = Math.min(bars - 1, Math.max(0, Math.floor((webMidi.playheadQ || 0) / qpb)));
    if (baseBar + idxs.length > bars) {
      webMidi.userShrankBars = false;
      setMsBarsValue(baseBar + idxs.length);
      bars = getMsBars();
    }
    var syms = [];
    idxs.forEach(function (padIdx, offset) {
      var p = bank[padIdx] || bank[0];
      stampWebSingleChordBarAt(p, baseBar + offset);
      syms.push(p.symbol);
    });
    setWebPlayheadQ(((baseBar + idxs.length) % bars) * qpb, { skipDraw: true });
    if (ctx && bank[idxs[0]]) {
      bank[idxs[0]].midis.forEach(function (m, i) { playTrackVoice("chords", m, 88, ctx.currentTime + i * 0.02, 0.40); });
      playTrackVoice("bass", bank[idxs[0]].bassMidi, 94, ctx.currentTime, 0.44);
    }
    renderTrackRack();
    syncWebMidiReadout(null);
    updateConditioningPreview();
    drawWebPianoRoll();
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = "Stamped 4 Bars: " + syms.join(" -> ");
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function bindWebChordPadsGlissando() {
    var box = dom.byId("ms-chord-pads");
    if (!box || box.getAttribute("data-bound") === "1") { return; }
    box.setAttribute("data-bound", "1");

    function padCardFromTarget(node) {
      var cur = node;
      while (cur && cur !== box) {
        if (cur.classList && cur.classList.contains("ms-chord-stamp-btn")) { return null; }
        if (cur.getAttribute && cur.getAttribute("data-pad-idx") !== null) { return cur; }
        cur = cur.parentNode;
      }
      return null;
    }

    function padCardAtPoint(cx, cy) {
      return typeof document.elementFromPoint === "function" ? padCardFromTarget(document.elementFromPoint(cx, cy)) : null;
    }

    box.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button > 0) { return; }
      if (ev.target && ev.target.closest && ev.target.closest(".ms-chord-stamp-btn")) { return; }
      unlockAudioCtx();
      ev.preventDefault();
      if (box.setPointerCapture && ev.pointerId !== undefined) {
        try { box.setPointerCapture(ev.pointerId); } catch (_e) {}
      }
      var pid = ev.pointerId !== undefined ? ev.pointerId : 1;
      var card = padCardFromTarget(ev.target) || padCardAtPoint(ev.clientX, ev.clientY);
      if (card) {
        var idx = Number(card.getAttribute("data-pad-idx"));
        var padObj = (webMidi.currentChordBank || [])[idx];
        webMidi.activeChordPointers.set(pid, idx);
        card.classList.add("active");
        if (padObj) { triggerChordPadDown(padObj, card, "pad_ptr_" + pid, { padIdx: idx }); }
      }
    });

    box.addEventListener("pointermove", function (ev) {
      var pid = ev.pointerId !== undefined ? ev.pointerId : 1;
      if (!webMidi.activeChordPointers.has(pid)) { return; }
      ev.preventDefault();
      var prevIdx = webMidi.activeChordPointers.get(pid);
      var card = padCardAtPoint(ev.clientX, ev.clientY);
      var curIdx = card ? Number(card.getAttribute("data-pad-idx")) : null;
      if (curIdx !== null && curIdx !== prevIdx) {
        webMidi.lastChordPadDragMs = Date.now();
        if (prevIdx >= 0) { releaseChordPadUp("pad_ptr_" + pid, { glissando: true }); }
        webMidi.activeChordPointers.set(pid, curIdx);
        if (prevIdx >= 0) { syncWebChordPadCardActive(prevIdx); }
        card.classList.add("active");
        var nextPad = (webMidi.currentChordBank || [])[curIdx];
        if (nextPad) { triggerChordPadDown(nextPad, card, "pad_ptr_" + pid, { glissando: prevIdx >= 0, padIdx: curIdx }); }
      }
    });

    function releasePtr(ev) {
      var pid = ev && ev.pointerId !== undefined ? ev.pointerId : 1;
      if (!webMidi.activeChordPointers.has(pid)) { return; }
      var prevIdx = webMidi.activeChordPointers.get(pid);
      webMidi.activeChordPointers.delete(pid);
      if (prevIdx >= 0) {
        if (ev && ev.type !== "pointerup") {
          if (webMidi.nextArpSwitch && webMidi.nextArpSwitch.source === "pad_ptr_" + pid) {
            var cancStep = webMidi.nextArpSwitch.step;
            webMidi.nextArpSwitch = null;
            cancelWebArpVoicesFromStep(cancStep);
            syncAllWebChordPadCards();
          }
          if (webMidi.freeArpPad && webMidi.freeArpPad.source === "pad_ptr_" + pid) {
            stopFreeWebArpPad();
          }
        }
        releaseChordPadUp("pad_ptr_" + pid);
        syncWebChordPadCardActive(prevIdx);
      }
    }
    box.addEventListener("pointerup", releasePtr);
    box.addEventListener("pointercancel", releasePtr);
    box.addEventListener("lostpointercapture", releasePtr);
  }

  function updatePadScroll() {
    var box = dom.byId("ms-chord-pads");
    var prev = dom.byId("ms-pads-prev");
    var next = dom.byId("ms-pads-next");
    var pos = dom.byId("ms-pads-position");
    if (!box) { return; }
    var maxScroll = Math.max(0, (box.scrollWidth || 0) - (box.clientWidth || 0));
    var canScroll = maxScroll > 4;
    if (prev) { prev.hidden = !canScroll; prev.disabled = !canScroll || box.scrollLeft <= 2; }
    if (next) { next.hidden = !canScroll; next.disabled = !canScroll || box.scrollLeft >= maxScroll - 2; }
    if (pos) {
      pos.hidden = !canScroll;
      if (canScroll) { pos.value = String(Math.round((box.scrollLeft / maxScroll) * 100)); }
    }
  }

  function refreshFreeArpPadIfActive() {
    if (!webMidi.freeArpPad) { return; }
    var idx = webMidi.freeArpPad.index;
    var padObj = (webMidi.currentChordBank || [])[idx];
    var card = document.querySelector('.ms-chord-pad[data-pad-idx="' + idx + '"]');
    if (padObj) {
      triggerChordPadDown(padObj, card, webMidi.freeArpPad.source, { padIdx: idx, refresh: true });
    }
  }

  function renderChordPads() {
    var box = dom.byId("ms-chord-pads");
    if (!box) { return; }
    dom.clear(box);
    var bank = buildDiatonicChordBank();
    webMidi.currentChordBank = bank;
    bank.forEach(function (padObj, idx) {
      var latched = webMidi.freeArpPad ? webMidi.freeArpPad.index === idx : (webMidi.arpLatch && webMidi.latchedPadIdx === idx);
      var upNext = Boolean(webMidi.nextArpSwitch && webMidi.nextArpSwitch.index === idx);
      var cls = "ms-chord-pad" + (padObj.borrowed ? " borrowed" : "") + (latched ? " latched" : "") + (upNext ? " up-next" : "");
      var card = dom.make("div", cls);
      card.setAttribute("data-pad-idx", String(idx));

      var top = dom.make("div", "ms-chord-pad-top");
      var leftMeta = dom.make("span", "ms-pair");
      leftMeta.appendChild(dom.make("span", "ms-chord-roman", padObj.roman));
      if (padObj.hotkey) { leftMeta.appendChild(dom.make("span", "ms-chord-kbd", padObj.hotkey)); }
      top.appendChild(leftMeta);

      var stampBtn = dom.make("button", "ms-chord-stamp-btn", "+ Bar");
      stampBtn.setAttribute("type", "button");
      stampBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (Date.now() - (webMidi.lastChordPadDragMs || 0) < 80) { return; }
        stampChordAtNextBar(padObj);
      });
      top.appendChild(stampBtn);
      card.appendChild(top);

      var trigger = dom.make("button", "ms-chord-sym", padObj.symbol);
      trigger.type = "button";
      trigger.setAttribute("aria-label", "Play " + padObj.symbol);
      trigger.setAttribute("aria-pressed", String(Boolean(latched)));
      card.appendChild(trigger);
      card.appendChild(dom.make("div", "ms-chord-notes", padObj.noteNames));
      box.appendChild(card);
    });
    bindWebChordPadsGlissando();
    updatePadScroll();
  }

  /* ---- 16-Step Percussion Sequencer & 12 Velocity Drum Pads ---- */

  function hasActiveStepGridCells() {
    return STEP_GRID_ROWS.some(function (row) {
      var cells = (webMidi.stepGrid && webMidi.stepGrid[row.id]) || [];
      return cells.some(function (v) { return Number(v) > 0; });
    });
  }

  function syncStepGridToPercTrack() {
    var bars = getMsBars();
    var qpb = quartersPerBar(getMsMeter());
    var stepQ = qpb / 16.0;
    var swingPct = Number((dom.byId("ms-swing") && dom.byId("ms-swing").value) || 50);
    var liveNotes = (webMidi.tracks.perc.notes || []).filter(function (n) { return !n.fromStepGrid; });
    var gridNotes = [];
    for (var b = 0; b < bars; b++) {
      var barBaseQ = b * qpb;
      STEP_GRID_ROWS.forEach(function (row) {
        var cells = webMidi.stepGrid[row.id] || [];
        for (var s = 0; s < 16; s++) {
          var st = cells[s] || 0;
          if (!st) { continue; }
          var vel = st === 2 ? 116 : st === 3 ? 58 : 92;
          var swingOff = (s % 2 === 1 && swingPct > 50.5) ? ((swingPct - 50) / 50) * stepQ * 0.6 : 0;
          var onQ = Number((barBaseQ + s * stepQ + swingOff).toFixed(4));
          var dQ = Number((stepQ * 0.85).toFixed(4));
          gridNotes.push({ midi: row.midi, rawVel: vel, velocity: vel, rawOnsetQ: onQ, rawDurQ: dQ, onset_q: onQ, dur_q: dQ, fromStepGrid: true });
        }
      });
    }
    webMidi.tracks.perc.notes = liveNotes.concat(gridNotes).sort(function (a, c) { return a.onset_q - c.onset_q; });
    renderTrackRack();
    syncWebMidiReadout(null);
    updateConditioningPreview();
    drawWebPianoRoll();
  }

  function renderStepSequencerGrid() {
    var wrap = dom.byId("ms-step-grid");
    if (!wrap) { return; }
    dom.clear(wrap);
    STEP_GRID_ROWS.forEach(function (row) {
      var rEl = dom.make("div", "ms-step-row");
      var lbl = dom.make("span", "ms-step-lbl", row.name);
      lbl.addEventListener("click", function () {
        unlockAudioCtx();
        playPercussionVoice(row.midi, 102, webMidi.tracks.perc.volume);
      });
      rEl.appendChild(lbl);
      var cells = webMidi.stepGrid[row.id];
      for (var s = 0; s < 16; s++) {
        (function (stepIdx) {
          var st = cells[stepIdx] || 0;
          var btn = dom.make("button", "ms-step-cell" + (stepIdx % 4 === 0 ? " beat-start" : "") + (st ? " vel-" + st : ""), "");
          btn.setAttribute("type", "button");
          btn.setAttribute("data-step-col", String(stepIdx));
          btn.setAttribute("aria-label", row.name + " step " + (stepIdx + 1));
          btn.addEventListener("click", function () {
            unlockAudioCtx();
            pushUndoSnapshot();
            var next = (cells[stepIdx] + 1) % 4;
            cells[stepIdx] = next;
            if (next > 0) {
              playPercussionVoice(row.midi, next === 2 ? 116 : next === 3 ? 58 : 94, webMidi.tracks.perc.volume);
            }
            renderStepSequencerGrid();
            syncStepGridToPercTrack();
          });
          rEl.appendChild(btn);
        })(s);
      }
      wrap.appendChild(rEl);
    });
  }

  function renderDrumPads() {
    var box = dom.byId("ms-drum-pads");
    if (!box || box.getAttribute("data-built") === "1") { return; }
    box.setAttribute("data-built", "1");
    PERC_PAD_LIST.forEach(function (p) {
      var btn = dom.make("button", "ms-drum-pad");
      btn.setAttribute("type", "button");
      btn.appendChild(dom.make("small", "", p.sub));
      btn.appendChild(dom.make("span", "", p.name));
      btn.setAttribute("aria-label", "Play " + p.name);
      function hitPad() {
        if (webMidi.liveDrums.has(p.midi)) { return; }
        unlockAudioCtx();
        webMidi.liveDrums.add(p.midi);
        btn.classList.add("active");
        rawWebNoteOn(p.midi, 106, "perc");
        syncWebMidiReadout(p.name);
      }
      function releasePad() {
        if (!webMidi.liveDrums.delete(p.midi)) { return; }
        btn.classList.remove("active");
        rawWebNoteOff(p.midi, false, "perc");
        syncWebMidiReadout(null);
        drawWebPianoRoll();
      }
      btn.addEventListener("pointerdown", function (ev) {
        if (ev.button !== 0) { return; }
        if (btn.setPointerCapture && ev.pointerId !== undefined) { try { btn.setPointerCapture(ev.pointerId); } catch (_e) {} }
        hitPad();
      });
      btn.addEventListener("pointerup", releasePad);
      btn.addEventListener("pointercancel", releasePad);
      btn.addEventListener("lostpointercapture", releasePad);
      btn.addEventListener("click", function (ev) { if (ev.detail === 0) { hitPad(); releasePad(); } });
      box.appendChild(btn);
    });
  }

  /* ---- Interactive Piano Keys, Note Names Toggle, Keyboard Button & Wheels ---- */

  function syncNoteNamesButtons() {
    var on = Boolean(webMidi.showNoteNames);
    var label = on ? "Note Names: On" : "Note Names: Off";
    ["ms-note-labels-btn", "ms-note-labels-top-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (!b) { return; }
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      b.textContent = label;
    });
    var stage = dom.byId("web-midi-keys");
    if (stage) {
      stage.classList.toggle("piano-hide-notes", !on);
    }
  }

  function toggleNoteNamesOnKeys(forceOn) {
    webMidi.showNoteNames = forceOn !== undefined ? Boolean(forceOn) : !webMidi.showNoteNames;
    prefWrite("elemusic-note-names-v1", webMidi.showNoteNames ? "on" : "off");
    syncNoteNamesButtons();
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = webMidi.showNoteNames ? "Piano Note Names: Shown on keys" : "Piano Note Names: Hidden";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  var INV_KBD_OFFSET = {};
  var releaseHeldKeyboardNotesFn = null;

  function rebuildActiveKbdMap() {
    KBD_MAP = webMidi.kbdMode === "daw" ? KBD_MAPS.daw : KBD_MAPS.full;
    INV_KBD_OFFSET = {};
    Object.keys(KBD_MAP).forEach(function (k) {
      var off = KBD_MAP[k];
      if (INV_KBD_OFFSET[off] === undefined) {
        INV_KBD_OFFSET[off] = KBD_DISPLAY_LABELS[k] || k.toUpperCase();
      }
    });
  }
  rebuildActiveKbdMap();

  function renderCheatsheetCards() {
    var whiteEl = dom.byId("kbd-card-white");
    var blackEl = dom.byId("kbd-card-black");
    if (!whiteEl || !blackEl) { return; }
    dom.clear(whiteEl);
    dom.clear(blackEl);
    whiteEl.appendChild(dom.make("strong", "", "White Piano Keys"));
    blackEl.appendChild(dom.make("strong", "", "Sharps / Flats (Black Keys)"));
    Object.keys(INV_KBD_OFFSET).map(Number).sort(function (a, b) { return a - b; }).forEach(function (off) {
      var pc = (off + 12) % 12;
      var card = SHARP_SPELL[pc] ? blackEl : whiteEl;
      var oct = Math.floor((webMidi.baseOctave * 12 + off) / 12);
      var note = midiToName((webMidi.baseOctave + 1) * 12 + off);
      if (SHARP_SPELL[pc]) { note = SHARP_SPELL[pc] + oct + "/" + FLAT_SPELL[pc] + oct; }
      if (card.childElementCount > 1) { card.appendChild(document.createTextNode(DOT)); }
      var shortcut = INV_KBD_OFFSET[off];
      var keyName = { CAPS: "CapsLock", ENT: "Enter", DEL: "Backspace/Delete" }[shortcut] || shortcut;
      card.appendChild(dom.make("kbd", "", keyName));
      card.appendChild(document.createTextNode(" " + note));
    });
  }

  function syncKeyboardMapButtons() {
    var isFull = webMidi.kbdMode !== "daw";
    var lbl = isFull ? "Kbd Map: Full 2-Oct [CAPS-\\]" : "Kbd Map: DAW [A-DEL]";
    ["ms-kbd-map-btn", "ms-kbd-map-top-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (b) {
        b.classList.toggle("on", isFull);
        b.setAttribute("aria-pressed", String(isFull));
        b.textContent = lbl;
      }
    });
    var sheetBtn = dom.byId("ms-kbd-map-sheet-btn");
    if (sheetBtn) {
      sheetBtn.textContent = isFull ? "Switch to DAW [A-DEL]" : "Switch to Full 2-Oct [CAPS-\\]";
    }
    renderCheatsheetCards();
  }

  function toggleKeyboardMapMode(forceMode) {
    if (releaseHeldKeyboardNotesFn) { releaseHeldKeyboardNotesFn(); }
    var nextMode = (forceMode === "daw" || forceMode === "full")
      ? forceMode
      : (webMidi.kbdMode === "daw" ? "full" : "daw");
    webMidi.kbdMode = nextMode;
    prefWrite("elemusic-kbd-map-v1", nextMode);
    rebuildActiveKbdMap();
    if (learnState.active && learnState.steps && learnState.steps[learnState.stepIdx]) {
      autoCenterOctaveForTargets(learnState.steps[learnState.stepIdx].required);
    }
    renderWebPianoKeys();
    if (webSheetCtrl) { webSheetCtrl.invalidate(); }
    drawWebPianoRoll();
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = nextMode === "full"
        ? "Keyboard Map: Full 2-Octave (CapsLock = C to \\ = C+2)"
        : "Keyboard Map: DAW Standard (A = C to DEL = C+2, CapsLock = B-1)";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function syncKeyboardControlButton() {
    var on = Boolean(webMidi.kbdEnabled);
    var rangeTag = webMidi.kbdMode === "daw" ? "[A-DEL]" : "[CAPS-\\]";
    var btn = dom.byId("ms-kbd-toggle-btn");
    if (btn) {
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? ("Keyboard Control: On " + rangeTag) : "Keyboard Control: Off";
    }
    var stage = dom.byId("web-midi-keys");
    if (stage) {
      stage.classList.toggle("piano-hide-kbd", !on);
    }
    syncKeyboardMapButtons();
  }

  function toggleKeyboardControl(forceOn) {
    webMidi.kbdEnabled = forceOn !== undefined ? Boolean(forceOn) : !webMidi.kbdEnabled;
    prefWrite("elemusic-kbd-enabled-v1", webMidi.kbdEnabled ? "on" : "off");
    if (!webMidi.kbdEnabled && releaseHeldKeyboardNotesFn) { releaseHeldKeyboardNotesFn(); }
    syncKeyboardControlButton();
    if (webMidi.kbdEnabled && webMidi.activeDeck !== "keys") {
      switchMsDeck("keys");
    }
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = webMidi.kbdEnabled
        ? (webMidi.kbdMode === "daw"
          ? "Computer Keyboard Active (DAW A-DEL white keys, see Shortcuts for sharps, Z/X octave)"
          : "Computer Keyboard Active (Full 2-Octave CapsLock-\\ white keys, see Shortcuts for sharps, Z/X octave)")
        : "Computer Keyboard Piano Off";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function renderWebOctaveRibbon() {
    var rib = dom.byId("web-midi-oct-ribbon");
    if (!rib) { return; }
    dom.clear(rib);
    var spanOct = webMidi.layout === "oct1" ? 1 : 2;
    for (var oct = 1; oct <= 6; oct++) {
      (function (oNum) {
        var isOn = oNum >= webMidi.baseOctave && oNum < webMidi.baseOctave + spanOct;
        var b = dom.make("button", "oct-pill" + (isOn ? " on" : ""), "C" + oNum);
        b.setAttribute("type", "button");
        b.addEventListener("click", function () {
          unlockAudioCtx();
          webMidi.baseOctave = Math.max(1, Math.min(6, oNum));
          renderWebPianoKeys();
          var lo = webMidi.baseOctave * 12 + 12;
          playTrackVoice(webMidi.armedTrack, lo, 78, undefined, 0.18);
        });
        rib.appendChild(b);
      })(oct);
    }
  }

  function kbdLabelForMidi(midi) {
    if (!webMidi.kbdEnabled) { return ""; }
    var off = midi - (webMidi.baseOctave * 12 + 12);
    return INV_KBD_OFFSET[off] || "";
  }

  function labelPianoKey(key, note, first) {
    key.setAttribute("data-midi", String(note));
    key.setAttribute("role", "button");
    key.setAttribute("aria-label", "Play " + midiToName(note));
    key.setAttribute("tabindex", first ? "0" : "-1");
  }

  function buildWebDeckRow(startMidi, numOctaves, compact, tagText, kbdLabels, scalePcs) {
    var wrap = dom.make("div", "piano-deck-wrap");
    if (tagText) { wrap.appendChild(dom.make("span", "piano-deck-tag", tagText)); }
    var deckCls = "piano-deck" + (compact ? " compact" : "") + (numOctaves === 5 ? " casio-61" : "");
    var deck = dom.make("div", deckCls);
    var endMidi = startMidi + numOctaves * 12;
    var blackIdx = 0;
    for (var m = startMidi; m <= endMidi; m++) {
      var pc = m % 12;
      var octNum = Math.floor(m / 12) - 1;
      var inScale = scalePcs && scalePcs.indexOf(pc) >= 0;
      if ([0, 2, 4, 5, 7, 9, 11].indexOf(pc) >= 0) {
        var wk = dom.make("div", "pop-key white" + (inScale ? " in-scale" : ""));
        labelPianoKey(wk, m, m === startMidi);
        wk.appendChild(dom.make("span", "casio-led", ""));
        wk.appendChild(dom.make("span", "scale-dot", ""));
        if (kbdLabels[m]) { wk.appendChild(dom.make("span", "kbd-hint", kbdLabels[m])); }
        wk.appendChild(dom.make("span", "note-lbl", midiToName(m)));
        deck.appendChild(wk);
        if (!webMidi.keyEls.has(m)) { webMidi.keyEls.set(m, []); }
        webMidi.keyEls.get(m).push(wk);
      } else {
        var clsPrefix = numOctaves === 1 ? "oct1-bk-" : (numOctaves === 5 ? "wide61-bk-" : "wide-bk-");
        var bk = dom.make("div", "pop-key black " + clsPrefix + blackIdx + (inScale ? " in-scale" : ""));
        labelPianoKey(bk, m, false);
        bk.appendChild(dom.make("span", "casio-led", ""));
        bk.appendChild(dom.make("span", "scale-dot", ""));
        if (kbdLabels[m]) { bk.appendChild(dom.make("span", "kbd-hint", kbdLabels[m])); }
        bk.appendChild(dom.make("span", "note-lbl", (SHARP_SPELL[pc] || "") + octNum));
        bk.appendChild(dom.make("span", "acc-sub", FLAT_SPELL[pc] || ""));
        deck.appendChild(bk);
        if (!webMidi.keyEls.has(m)) { webMidi.keyEls.set(m, []); }
        webMidi.keyEls.get(m).push(bk);
        blackIdx++;
      }
    }
    wrap.appendChild(deck);
    return wrap;
  }

  function renderWebPianoKeys() {
    var wrap = dom.byId("web-midi-keys");
    if (!wrap) { return; }
    dom.clear(wrap);
    webMidi.keyEls.clear();
    renderWebOctaveRibbon();

    var startMidi = webMidi.baseOctave * 12 + 12;
    var keyBox = dom.byId("web-midi-key");
    var scaleKey = (keyBox && keyBox.value) || "auto";
    var effScaleKey = scaleKey === "auto" ? detectWebMidiKeyCode() : scaleKey;
    var lockChoice = (dom.byId("ms-scale-lock") && dom.byId("ms-scale-lock").value) || "dots";
    var scalePcs = lockChoice === "off" ? null : (SCALE_PCS[effScaleKey] || SCALE_PCS.C);
    var kbdLabels = {};
    Object.keys(INV_KBD_OFFSET).forEach(function (off) {
      kbdLabels[startMidi + Number(off)] = INV_KBD_OFFSET[off];
    });

    var tr = getTrack(webMidi.armedTrack);
    var tName = tr ? tr.short : "Piano";
    var narrowViewport = typeof window !== "undefined" && window.innerWidth <= 760;
    if (webMidi.layout === "oct1") {
      wrap.appendChild(buildWebDeckRow(startMidi, 1, false, tName + ": " + midiToName(startMidi) + " to " + midiToName(startMidi + 12), kbdLabels, scalePcs));
    } else if (webMidi.layout === "stacked") {
      var upperMidi = Math.min(96, startMidi + 12);
      wrap.appendChild(buildWebDeckRow(upperMidi, 1, true, tName + " Upper: " + midiToName(upperMidi) + " to " + midiToName(upperMidi + 12), kbdLabels, scalePcs));
      wrap.appendChild(buildWebDeckRow(startMidi, 1, true, tName + " Lower: " + midiToName(startMidi) + " to " + midiToName(startMidi + 12), kbdLabels, scalePcs));
    } else if (webMidi.layout === "wide61" && !narrowViewport) {
      var kbdSpanTag = webMidi.kbdMode === "daw"
        ? ("Keys [CAPS..DEL]: " + midiToName(startMidi - 1) + " to " + midiToName(startMidi + 24))
        : ("Keys [CAPS..\\]: " + midiToName(startMidi) + " to " + midiToName(startMidi + 24));
      wrap.appendChild(buildWebDeckRow(36, 5, false, "Casio 61-Key (C2 to C7)" + DOT + kbdSpanTag, kbdLabels, scalePcs));
    } else {
      wrap.appendChild(buildWebDeckRow(startMidi, 2, false, tName + " Wide: " + midiToName(startMidi) + " to " + midiToName(startMidi + 24), kbdLabels, scalePcs));
    }

    document.querySelectorAll(".web-layout-btn").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-layout") === webMidi.layout);
    });
    webMidi.activeVoices.forEach(function (_v, vk) {
      var sp = String(vk).split(":");
      if (sp.length > 1) { markWebKeyActive(Number(sp[1]), true); }
    });
    webMidi.physHeldSources.forEach(function (entry) {
      (entry.notes || []).forEach(function (m) { markWebKeyActive(m, true); });
    });
    webMidi.latchedNotes.forEach(function (it) { markWebKeyActive(it.midi, true); });
    webMidi.arpKeyGlowUntil.forEach(function (_offAt, m) { markWebKeyArpLit(m, true); });
    syncCasioKeyLights(webMidi.playheadQ || 0);
    if (learnState.active) { renderLearnPromptHUD(); }
    syncNoteNamesButtons();
    syncKeyboardControlButton();
    drawWebWheelsCanvas();
  }

  function drawWebWheelsCanvas() {
    var c = dom.byId("ms-wheels-canvas");
    if (!c || !c.getContext) { return; }
    var g = c.getContext("2d");
    var light = lightInstruments();
    var w = c.width || 76, h = c.height || 184;
    g.clearRect(0, 0, w, h);
    g.fillStyle = light ? "#e8f6ee" : "#080b10";
    g.fillRect(0, 0, w, h);

    function drawSlot(x, label, normVal, isBipolar, accentColor, valText) {
      var slotW = 24, slotY = 22, slotH = h - 42;
      g.fillStyle = light ? "#d2e8df" : "#111720";
      g.fillRect(x, slotY, slotW, slotH);
      g.strokeStyle = light ? "#93bdaf" : "#26323e";
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, slotY + 0.5, slotW - 1, slotH - 1);

      g.fillStyle = accentColor;
      g.globalAlpha = 0.25;
      if (isBipolar) {
        var midY = slotY + slotH * 0.5;
        var curY = slotY + (1 - normVal) * slotH;
        g.fillRect(x + 2, Math.min(midY, curY), slotW - 4, Math.abs(curY - midY));
        g.globalAlpha = 0.65;
        g.fillRect(x + 1, midY - 0.5, slotW - 2, 1);
      } else {
        var fillH = normVal * slotH;
        g.fillRect(x + 2, slotY + slotH - fillH, slotW - 4, fillH);
      }
      g.globalAlpha = 1;

      var thumbH = 20;
      var thumbY = Math.max(slotY + 1, Math.min(slotY + slotH - thumbH - 1, slotY + (1 - normVal) * (slotH - thumbH)));
      g.fillStyle = light ? "#ffffff" : "#222c37";
      g.fillRect(x + 2, thumbY, slotW - 4, thumbH);
      g.strokeStyle = accentColor;
      g.strokeRect(x + 2.5, thumbY + 0.5, slotW - 5, thumbH - 1);
      g.fillStyle = accentColor;
      g.fillRect(x + 4, thumbY + thumbH * 0.5 - 1, slotW - 8, 2);

      g.fillStyle = light ? "#174442" : "#95a1ad";
      g.font = academyEditor ? "900 11px Nunito, sans-serif" : "700 11px ui-monospace, monospace";
      g.textAlign = "center";
      g.fillText(label, x + slotW * 0.5, 14);
      g.fillStyle = light ? "#174442" : "#dce4ec";
      g.font = academyEditor ? "600 8.5px ui-monospace, monospace" : "600 10px ui-monospace, monospace";
      g.fillText(valText, x + slotW * 0.5, h - 6);
    }

    var bendNorm = Math.max(0, Math.min(1, ((webMidi.pitchBendSemis || 0) + 2) / 4));
    var modNorm = Math.max(0, Math.min(1, webMidi.modWheel || 0));
    drawSlot(8, "BEND", bendNorm, true, light ? "#006956" : "#8fc1b5", (webMidi.pitchBendSemis >= 0 ? "+" : "") + (webMidi.pitchBendSemis || 0).toFixed(1));
    drawSlot(44, "MOD", modNorm, false, light ? "#985900" : "#e5c467", Math.round(modNorm * 100) + "%");
  }

  function startWebPitchBendSpring() {
    if (webMidi.wheelSpringActive) { return; }
    webMidi.wheelSpringActive = true;
    function stepSpring() {
      if (webMidi.wheelDrag === "bend") { webMidi.wheelSpringActive = false; return; }
      if (Math.abs(webMidi.pitchBendSemis) < 0.03) {
        webMidi.pitchBendSemis = 0;
        webMidi.wheelSpringActive = false;
        updateActiveWebSynthVoicesLive();
        drawWebWheelsCanvas();
        return;
      }
      webMidi.pitchBendSemis *= 0.68;
      updateActiveWebSynthVoicesLive();
      drawWebWheelsCanvas();
      raf(stepSpring);
    }
    raf(stepSpring);
  }

  function bindWebWheelsCanvas() {
    var c = dom.byId("ms-wheels-canvas");
    if (!c || c.getAttribute("data-bound") === "1") { return; }
    c.setAttribute("data-bound", "1");

    function applyFromEv(ev) {
      var rect = c.getBoundingClientRect();
      var relY = Math.max(0, Math.min(1, 1 - ((ev.clientY || 0) - rect.top - 20) / Math.max(40, (rect.height || 184) - 40)));
      if (webMidi.wheelDrag === "bend") { webMidi.pitchBendSemis = (relY - 0.5) * 4.0; }
      else if (webMidi.wheelDrag === "mod") { webMidi.modWheel = relY; }
      updateActiveWebSynthVoicesLive();
      drawWebWheelsCanvas();
    }

    c.addEventListener("pointerdown", function (ev) {
      unlockAudioCtx();
      ev.preventDefault();
      if (c.setPointerCapture && ev.pointerId !== undefined) { try { c.setPointerCapture(ev.pointerId); } catch (_e) {} }
      var rect = c.getBoundingClientRect();
      webMidi.wheelDrag = ((ev.clientX || 0) - rect.left) < (rect.width || 76) * 0.5 ? "bend" : "mod";
      applyFromEv(ev);
    });
    c.addEventListener("pointermove", function (ev) {
      if (!webMidi.wheelDrag) { return; }
      ev.preventDefault();
      applyFromEv(ev);
    });
    function endWheel() {
      if (!webMidi.wheelDrag) { return; }
      var wasBend = webMidi.wheelDrag === "bend";
      webMidi.wheelDrag = null;
      if (wasBend) { startWebPitchBendSpring(); }
    }
    c.addEventListener("pointerup", endWheel);
    c.addEventListener("pointercancel", endWheel);
    c.addEventListener("lostpointercapture", endWheel);
  }

  function bindWebStageGlissando() {
    var stage = dom.byId("web-midi-keys");
    if (!stage || stage.getAttribute("data-bound") === "1") { return; }
    stage.setAttribute("data-bound", "1");

    function keyNodeFromTarget(node) {
      var cur = node;
      while (cur && cur !== stage) {
        if (cur.getAttribute && cur.getAttribute("data-midi")) { return cur; }
        cur = cur.parentNode;
      }
      return null;
    }

    function keyNodeAtPoint(cx, cy) {
      return typeof document.elementFromPoint === "function" ? keyNodeFromTarget(document.elementFromPoint(cx, cy)) : null;
    }

    function velFromKeyPos(kn, clientY) {
      var r = kn.getBoundingClientRect();
      if (!r.height) { return 104; }
      var ratio = Math.max(0, Math.min(1, ((clientY || 0) - r.top) / r.height));
      return Math.round(68 + ratio * 54);
    }

    stage.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button > 0) { return; }
      unlockAudioCtx();
      ev.preventDefault();
      if (stage.setPointerCapture && ev.pointerId !== undefined) { try { stage.setPointerCapture(ev.pointerId); } catch (_e) {} }
      var kn = keyNodeFromTarget(ev.target) || keyNodeAtPoint(ev.clientX, ev.clientY);
      if (kn) {
        var m = Number(kn.getAttribute("data-midi"));
        var pid = ev.pointerId !== undefined ? ev.pointerId : 1;
        webMidi.activePointers.set(pid, m);
        webNoteOn(m, velFromKeyPos(kn, ev.clientY), undefined, "ptr_" + pid);
      }
    });

    stage.addEventListener("pointermove", function (ev) {
      var pid = ev.pointerId !== undefined ? ev.pointerId : 1;
      if (!webMidi.activePointers.has(pid)) { return; }
      ev.preventDefault();
      var prevM = webMidi.activePointers.get(pid);
      var kn = keyNodeAtPoint(ev.clientX, ev.clientY);
      var curM = kn ? Number(kn.getAttribute("data-midi")) : null;
      if (curM !== null && curM !== prevM) {
        webNoteOff(prevM, false, undefined, "ptr_" + pid);
        webMidi.activePointers.set(pid, curM);
        webNoteOn(curM, velFromKeyPos(kn, ev.clientY), undefined, "ptr_" + pid);
      }
    });

    function releasePtr(ev) {
      var pid = ev && ev.pointerId !== undefined ? ev.pointerId : 1;
      if (!webMidi.activePointers.has(pid)) { return; }
      var prevM = webMidi.activePointers.get(pid);
      webMidi.activePointers.delete(pid);
      webNoteOff(prevM, false, undefined, "ptr_" + pid);
    }
    stage.addEventListener("pointerup", releasePtr);
    stage.addEventListener("pointercancel", releasePtr);
    stage.addEventListener("lostpointercapture", releasePtr);
  }

  /* ---- Harmony Detection, Piano Roll & VexFlow Sheet Music Controller ---- */

  function detectWebMidiKeyCode(importedTracks, fifths) {
    var majorP = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    var minorP = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    var weights = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var total = 0;
    var tids = importedTracks ? Object.keys(importedTracks) : allTrackIds();
    tids.forEach(function (tid) {
      if (tid === "perc") { return; }
      var tr = importedTracks ? { role: tid, notes: importedTracks[tid] } : webMidi.tracks[tid];
      if (!tr || tr.mute || !(tr.notes || []).length) { return; }
      var mult = tr.role === "bass" ? 1.35 : tr.role === "chords" ? 1.2 : 1.0;
      tr.notes.forEach(function (n) {
        var w = Math.max(0.125, Number(n.dur_q || 0.5)) * mult;
        weights[((Number(n.midi) % 12) + 12) % 12] += w;
        total += w;
      });
    });
    if (total <= 0.001) { return "C"; }
    var majNames = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    var minNames = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
    var bestKey = "C", bestScore = -1e9;
    var writtenRoot = Number.isInteger(fifths) ? ((fifths * 7) % 12 + 12) % 12 : null;
    for (var root = 0; root < 12; root++) {
      var majS = 0, minS = 0;
      for (var i = 0; i < 12; i++) {
        majS += weights[(root + i) % 12] * majorP[i];
        minS += weights[(root + i) % 12] * minorP[i];
      }
      if ((writtenRoot === null || root === writtenRoot) && majS > bestScore) { bestScore = majS; bestKey = majNames[root]; }
      if ((writtenRoot === null || root === (writtenRoot + 9) % 12) && minS > bestScore) { bestScore = minS; bestKey = minNames[root]; }
    }
    return bestKey;
  }

  function detectChordForWindow(w0, w1) {
    var weights = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var lowestMidi = 999;
    allTrackIds().forEach(function (tid) {
      if (tid === "perc") { return; }
      var tr = webMidi.tracks[tid];
      if (!tr || tr.mute || !(tr.notes || []).length) { return; }
      var baseW = tr.role === "chords" ? 1.55 : tr.role === "bass" ? 1.85 : 0.72;
      tr.notes.forEach(function (n) {
        var ov = Math.min(w1, n.onset_q + n.dur_q) - Math.max(w0, n.onset_q);
        if (ov <= 0.01) { return; }
        weights[((n.midi % 12) + 12) % 12] += ov * baseW * (n.midi < 55 ? 1.55 : 1.0);
        if (n.midi < lowestMidi) { lowestMidi = n.midi; }
      });
    });
    var sumW = weights.reduce(function (a, b) { return a + b; }, 0);
    if (sumW < 0.05) { return { symbol: "", score: 0 }; }
    var activePcs = 0;
    weights.forEach(function (w) { if (w > sumW * 0.06) { activePcs += 1; } });
    var bassPc = lowestMidi < 999 ? (((lowestMidi % 12) + 12) % 12) : -1;
    var names = currentWebPreferFlats()
      ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
      : ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    if (activePcs === 1 && bassPc >= 0) {
      return { symbol: names[bassPc], score: 0.45 };
    }
    var norm = Math.sqrt(weights.reduce(function (a, b) { return a + b * b; }, 0)) || 1;
    var bestSym = "C", bestSc = -999;
    for (var root = 0; root < 12; root++) {
      FULL_CHORD_TEMPLATES.forEach(function (tpl) {
        if (tpl.iv.length >= 4 && activePcs < 3) { return; }
        var dot = 0, outPen = 0, present = 0;
        for (var pc = 0; pc < 12; pc++) {
          if (tpl.iv.indexOf((pc - root + 12) % 12) >= 0) {
            dot += weights[pc];
            if (weights[pc] > sumW * 0.05) { present += 1; }
          } else {
            outPen += weights[pc] * 0.36;
          }
        }
        if (present < Math.min(activePcs, Math.min(3, tpl.iv.length))) { return; }
        var sc = (dot - outPen) / (norm * Math.sqrt(tpl.iv.length)) + tpl.prior + (root === bassPc ? 0.12 : 0);
        if (sc > bestSc) { bestSc = sc; bestSym = names[root] + tpl.suf; }
      });
    }
    return { symbol: bestSym, score: bestSc };
  }

  function detectHalfBarChordsForBar(barIdx) {
    var qpb = quartersPerBar(getMsMeter());
    var subOvs = (webMidi.subBarChords || []).filter(function (sc) { return sc.bar === barIdx && sc.beat_q > 0; });
    if (webMidi.chordOverrides[barIdx]) {
      var outOv = [{ beat_q: 0, symbol: webMidi.chordOverrides[barIdx], override: true }];
      subOvs.forEach(function (so) { outOv.push({ beat_q: so.beat_q, symbol: so.symbol, override: true }); });
      return outOv;
    }
    var b0 = barIdx * qpb;
    var whole = detectChordForWindow(b0, b0 + qpb);
    if (!whole.symbol) { return []; }
    if (qpb >= 4) {
      var half = qpb * 0.5;
      var h1 = detectChordForWindow(b0, b0 + half);
      var h2 = detectChordForWindow(b0 + half, b0 + qpb);
      var minH = Math.min(h1.score, h2.score);
      if (h1.symbol && h2.symbol && h1.symbol !== h2.symbol && minH >= Math.max(0.60, whole.score - 0.02)) {
        return [{ beat_q: 0, symbol: h1.symbol, override: false }, { beat_q: half, symbol: h2.symbol, override: false }];
      }
    }
    return [{ beat_q: 0, symbol: whole.symbol, override: false }];
  }

  // Undo entries for one piece share its latest choice. Leaving that piece
  // and coming back should not pick up the next piece's export range.
  var excerptHistory = new WeakMap();
  var scoreExcerpt = {};
  function restoreExcerpt(previous) {
    if (academyEditor || !dom.byId("ms-range-from")) { return; }
    scoreExcerpt = previous || {};
    dom.byId("ms-range-from").value = scoreExcerpt.edited ? scoreExcerpt.first : "1";
    if (scoreExcerpt.edited) { dom.byId("ms-range-to").value = scoreExcerpt.last; }
  }

  function updateConditioningPreview() {
    if (!academyEditor && dom.byId("ms-edit-tools")) {
      // Reflect the engine's existing fallbacks when a file or older draft has no
      // matching percentage option. Do not dispatch change or requantize the take.
      if (!dom.byId("ms-q-strength").value) { dom.byId("ms-q-strength").value = "100"; }
      if (!dom.byId("ms-swing").value) { dom.byId("ms-swing").value = "50"; }
      if (!scoreExcerpt.edited) {
        var pickup = printedPickup();
        dom.byId("ms-range-to").value = String(Math.min(4, pickup ? pickup.bars : getMsBars()));
      }
    }
    rememberTiming();
    if (!rangeFrame && dom.byId("ms-edit-tools")) {
      rangeFrame = raf(function () {
        rangeFrame = 0;
        if (dom.byId("ms-edit-tools").getClientRects().length) previewMidiRange();
      });
    }
    if (practice) { practice.refresh(); }
    var elPrev = dom.byId("ms-conditioning-preview");
    if (!elPrev) { return; }
    var bars = getMsBars();
    var chords = [];
    for (var b = 0; b < Math.min(bars, 8); b++) {
      detectHalfBarChordsForBar(b).forEach(function (ce) {
        if (ce.symbol && chords[chords.length - 1] !== ce.symbol) { chords.push(ce.symbol); }
      });
    }
    var activeTrNames = allTrackIds()
      .filter(function (tid) { return (webMidi.tracks[tid].notes || []).length > 0 && !webMidi.tracks[tid].mute; })
      .map(function (tid) { return webMidi.tracks[tid].short || webMidi.tracks[tid].name; });
    var rawKeyUi = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var effKeyUi = (rawKeyUi === "auto" || rawKeyUi === "pent") ? detectWebMidiKeyCode() : rawKeyUi;
    var keyDispUi = rawKeyUi === "auto" ? ("Auto -> " + effKeyUi) : effKeyUi;
    elPrev.textContent =
      "Arrangement" + DOT + getMsBpm() + " BPM " + getMsMeter() +
      " | Key: " + keyDispUi +
      " | Bars: " + bars +
      " | Active Tracks: " + (activeTrNames.length ? activeTrNames.join(", ") : "None yet") +
      " | Chords: " + (chords.length ? chords.join(" -> ") : "Auto");
  }

  var ROLL_SIZE_PRESETS = [
    { cls: "roll-size-compact", h: 184, label: "Height: Compact" },
    { cls: "", h: 276, label: "Height: Standard" },
    { cls: "roll-size-tall", h: 390, label: "Height: Tall" },
    { cls: "roll-size-xl", h: 510, label: "Height: XL" }
  ];

  function getPianoRollGeometry(canvas) {
    var w = Number(canvas.width || 1360);
    var h = Number(canvas.height || 276);
    var scrubH = 20, secH = 16, chordH = 16, headerH = 52, keyGutter = 52;
    var bars = getMsBars();
    var qpb = quartersPerBar(getMsMeter());
    var totalQ = Math.max(qpb, bars * qpb);
    var zoomSel = dom.byId("ms-roll-zoom");
    var zVal = (zoomSel && zoomSel.value) || "fit";
    var visBars = zVal === "fit" ? bars : Math.min(bars, Math.max(2, Number(zVal) || bars));
    var startBar = Math.max(0, Math.min(bars - visBars, webMidi.rollViewStartBar || 0));
    webMidi.rollViewStartBar = startBar;
    var viewStartQ = startBar * qpb;
    var viewSpanQ = Math.max(qpb, visBars * qpb);
    var scrollH = visBars < bars ? 6 : 0;

    var tr = getTrack(webMidi.armedTrack);
    var isPercArmed = tidIsPerc(webMidi.armedTrack, tr.patch);
    var basePitch = 12 * (webMidi.baseOctave + 1);
    var minM = isPercArmed ? 35 : basePitch;
    var maxM = isPercArmed ? 84 : basePitch + (webMidi.layout === "oct1" ? 12 : 24);
    allTrackIds().forEach(function (tid) {
      if ((tid === "perc") !== isPercArmed) { return; }
      (webMidi.tracks[tid].notes || []).forEach(function (n) {
        if (n.midi < minM) { minM = n.midi; }
        if (n.midi > maxM) { maxM = n.midi; }
      });
    });
    minM = Math.max(0, minM - 2);
    maxM = Math.min(127, maxM + 2);
    var spanM = Math.max(16, maxM - minM + 1);
    return {
      w: w, h: h, scrubH: scrubH, secH: secH, chordH: chordH, headerH: headerH,
      keyGutter: keyGutter, scrollH: scrollH, gridW: w - keyGutter, gridH: h - headerH - scrollH - 2,
      bars: bars, visBars: visBars, startBar: startBar, qpb: qpb, totalQ: totalQ,
      viewStartQ: viewStartQ, viewSpanQ: viewSpanQ, minM: minM, maxM: maxM, spanM: spanM, isPercArmed: isPercArmed
    };
  }

  var webSheetCtrl = null;
  var paperChosen = false;

  function displaySheetPaper(theme) {
    var button = dom.byId("ms-sheet-paper-btn");
    if (!webSheetCtrl || !button) { return; }
    setSheetCls(button, "on", theme === "ivory");
    button.textContent = theme === "ivory" ? "Paper: Ivory" : "Paper: Dark";
    setSheetCls(dom.byId("ms-sheet-scroll"), "dark-paper", theme === "dark");
    if (webSheetCtrl.state.themeName !== theme) { webSheetCtrl.setTheme(theme); }
  }

  function followScreen() {
    // Do not rebuild the keyboard or reset a held note, selection, draft or transport.
    drawWebWheelsCanvas();
    drawWebPianoRoll();
    if (!webMidi.vocalRecording) { drawVocalMicCanvas(null); }
    if (!paperChosen) { displaySheetPaper(lightInstruments() ? "ivory" : "dark"); }
  }

  // Only the on-screen ink changes. Project and export track colors are stable.
  const lightRollInk = {
    paper: "#fffefa", ruler: "#e2f4ec", sections: "#eff9f4", chords: "#f5f9ff", corner: "#d7eee5",
    scrubLabel: "#794405", sectionLabel: "#075448", chordLabel: "#285982", barLabel: "#153e40",
    sectionBox: "#c5eadc", sectionText: "#075448", override: "#824603",
    blackRow: "#e9f4ef", scaleRow: "#fffefa", otherRow: "#f5faf7", litRow: "#b9eedb",
    octave: "#9ec8ba", fourth: "#c8dfd5", bar: "#90b8ac", beat: "#cde3d9", sub: "#dcebe4",
    drumHit: "#ffdb76", drumDark: "#d4ece3", drumLight: "#e8f5ef", drumText: "#153e40", drumPitch: "#40615d",
    whiteKey: "#e2f1eb", blackKey: "#345455", keyFace: "#153e40", litKey: "#87dfc3", litFace: "#ffdb76",
    octaveText: "#123c3c", pitchText: "#335553", leftKey: "#087664", rightKey: "#b62d53",
    leftFace: "#075448", rightFace: "#972343", liveNote: "#975105", noteText: "#ffffff",
    playhead: "#c34625", backingAlpha: 0.72,
    tracks: ["#087461", "#295b9a", "#905600", "#ac4333", "#70449c", "#a53668", "#a34e15", "#18694b", "#245c84", "#126872"]
  };
  const darkRollInk = {
    paper: "#070a0e", ruler: "#0c131b", sections: "#101822", chords: "#0b1118", corner: "#080d13",
    scrubLabel: "#f5df97", sectionLabel: "#8fc1b5", chordLabel: "#9ec2e6", barLabel: "#b8c5d2",
    sectionBox: "rgba(143, 193, 181, 0.22)", sectionText: "#a8e0d2", override: "#f3dc99",
    blackRow: "#090c11", scaleRow: "#0e141c", otherRow: "#0b1016", litRow: "#345b53",
    octave: "#24303d", fourth: "#151d26", bar: "#2e3c4a", beat: "#1a232d", sub: "#121921",
    drumHit: "#e5c467", drumDark: "#121820", drumLight: "#18202a", drumText: "#cfe3dc", drumPitch: "#a0b1c1",
    whiteKey: "#d6dde4", blackKey: "#182028", keyFace: "#1f2933", litKey: "#8fc1b5", litFace: "#e5c467",
    octaveText: "#0c1821", pitchText: "#3a4652", leftKey: "#14e6c7", rightKey: "#ff3b5c",
    leftFace: "#0ea38c", rightFace: "#d92648", liveNote: "#f5d76e", noteText: "#061015",
    playhead: "#f5d061", backingAlpha: 0.58
  };

  function drawWebPianoRoll(playheadQOverride) {
    var rollInk = lightInstruments() ? lightRollInk : darkRollInk;
    var secPerQ = 60 / getMsBpm();
    var loopOn = Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));
    var totalRollQ = Math.max(quartersPerBar(getMsMeter()), getMsBars() * quartersPerBar(getMsMeter()));
    var phQ = webMidi.playheadQ || 0;
    if (playheadQOverride !== undefined) {
      phQ = playheadQOverride;
    } else if (webMidi.recording && webAudioCtx && webAudioCtx.currentTime >= webMidi.recStartTime) {
      phQ = (webMidi.recOriginQ || 0) + Math.max(0, (webAudioCtx.currentTime - webMidi.recStartTime) / secPerQ);
      if (loopOn && totalRollQ > 0) { phQ = phQ % totalRollQ; }
    }
    syncWebPlayheadUI(phQ);

    var c = dom.byId("web-midi-canvas");
    if (c && c.getContext && (!dom.byId("ms-roll-pane") || !dom.byId("ms-roll-pane").hidden)) {
      var ctx = c.getContext("2d");
      if (c.clientWidth && c.clientHeight && (c.width !== c.clientWidth || c.height !== c.clientHeight)) {
        c.width = c.clientWidth;
        c.height = c.clientHeight;
      }
      var g = getPianoRollGeometry(c);
      ctx.fillStyle = rollInk.paper;
      ctx.fillRect(0, 0, g.w, g.h);

      ctx.fillStyle = rollInk.ruler; ctx.fillRect(0, 0, g.w, g.scrubH);
      ctx.fillStyle = rollInk.sections; ctx.fillRect(0, g.scrubH, g.w, g.secH);
      ctx.fillStyle = rollInk.chords; ctx.fillRect(0, g.scrubH + g.secH, g.w, g.chordH);

      ctx.fillStyle = rollInk.corner; ctx.fillRect(0, 0, g.keyGutter, g.headerH);
      ctx.font = "700 8.5px ui-monospace, monospace";
      ctx.fillStyle = rollInk.scrubLabel; ctx.fillText("SCRUB", 6, 13);
      ctx.fillStyle = rollInk.sectionLabel; ctx.fillText("SECT", 6, g.scrubH + 11);
      ctx.fillStyle = rollInk.chordLabel; ctx.fillText("CHORD", 6, g.scrubH + g.secH + 11);

      var keyVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
      var scaleSet = SCALE_PCS[keyVal === "auto" ? detectWebMidiKeyCode() : keyVal] || SCALE_PCS.C;
      var soundingMidis = new Set();
      webMidi.activeVoices.forEach(function (_v, vk) {
        var sp = vk.split(":");
        if (sp.length > 1) { soundingMidis.add(Number(sp[1])); }
      });
      webMidi.activeRecNotes.forEach(function (an) { soundingMidis.add(an.midi); });
      webMidi.arpKeyGlowUntil.forEach(function (_time, pitch) { soundingMidis.add(pitch); });

      var learnTargetSet = null;
      var learnBassSet = null;
      if (learnState.active && learnState.steps.length > 0 && learnState.stepIdx < learnState.steps.length) {
        var curStepRoll = learnState.steps[learnState.stepIdx];
        learnTargetSet = curStepRoll.requiredSet;
        learnBassSet = curStepRoll.lhSet;
      }

      var rh = g.gridH / g.spanM;
      for (var r = 0; r < g.spanM; r++) {
        var midi = g.maxM - r;
        var y = g.headerH + r * rh;
        var pc = ((midi % 12) + 12) % 12;
        var isBlack = [1, 3, 6, 8, 10].indexOf(pc) >= 0;
        var inScale = scaleSet.indexOf(pc) >= 0;
        var isLit = soundingMidis.has(midi);
        var isLearnTarget = Boolean(learnTargetSet && learnTargetSet.has(midi));
        var isLearnBass = Boolean(isLearnTarget && learnBassSet && learnBassSet.has(midi));

        ctx.fillStyle = isLearnTarget
          ? (isLearnBass ? "rgba(20, 230, 199, 0.24)" : "rgba(255, 46, 76, 0.24)")
          : (isLit ? rollInk.litRow : (isBlack ? rollInk.blackRow : (inScale ? rollInk.scaleRow : rollInk.otherRow)));
        ctx.fillRect(g.keyGutter, y, g.gridW, rh);

        if (pc === 0 || pc === 5) {
          ctx.strokeStyle = pc === 0 ? rollInk.octave : rollInk.fourth;
          ctx.lineWidth = pc === 0 ? 1.1 : 0.6;
          ctx.beginPath(); ctx.moveTo(g.keyGutter, y + rh); ctx.lineTo(g.w, y + rh); ctx.stroke();
        }

        if (g.isPercArmed) {
          ctx.fillStyle = isLit ? rollInk.drumHit : (isBlack ? rollInk.drumDark : rollInk.drumLight);
          ctx.fillRect(0, y, g.keyGutter - 2, Math.max(1, rh - 0.6));
          if (rh >= 8) {
            var pHit = PERC_PAD_LIST.find(function (p) { return p.midi === midi; });
            if (pHit || pc === 0) {
              ctx.fillStyle = pHit ? rollInk.drumText : rollInk.drumPitch;
              ctx.font = "600 8.5px ui-monospace, monospace";
              ctx.fillText(pHit ? pHit.name.slice(0, 7) : midiToName(midi), 4, y + rh - 2);
            }
          }
        } else {
          ctx.fillStyle = isLearnTarget
            ? (isLearnBass ? rollInk.leftKey : rollInk.rightKey)
            : (isLit ? rollInk.litKey : (isBlack ? rollInk.blackKey : rollInk.whiteKey));
          ctx.fillRect(0, y, g.keyGutter - 2, Math.max(1, rh - 0.6));
          if (isBlack) {
            ctx.fillStyle = isLearnTarget
              ? (isLearnBass ? rollInk.leftFace : rollInk.rightFace)
              : (isLit ? rollInk.litFace : rollInk.keyFace);
            ctx.fillRect(0, y, Math.round(g.keyGutter * 0.62), Math.max(1, rh - 0.6));
          }
          if (isLearnTarget || pc === 0 || (rh >= 10.5 && !isBlack)) {
            var kHintRoll = isLearnTarget ? kbdLabelForMidi(midi) : "";
            ctx.fillStyle = isLearnTarget ? "#ffffff" : (pc === 0 ? rollInk.octaveText : rollInk.pitchText);
            ctx.font = ((pc === 0 || isLearnTarget) ? "700 " : "600 ") + "8.5px ui-monospace, monospace";
            ctx.fillText(kHintRoll ? (midiToName(midi) + "[" + kHintRoll + "]") : midiToName(midi), isLearnTarget ? 3 : (g.keyGutter - 23), y + Math.min(rh - 1.5, rh * 0.82));
          }
        }
      }

      var pxPerQ = g.gridW / g.viewSpanQ;
      var subStepQ = pxPerQ >= 52 ? 0.25 : (pxPerQ >= 26 ? 0.5 : 1.0);
      var firstQ = Math.floor(g.viewStartQ / subStepQ) * subStepQ;
      for (var qCursor = firstQ; qCursor <= g.viewStartQ + g.viewSpanQ + 0.001; qCursor += subStepQ) {
        if (qCursor < g.viewStartQ - 0.001) { continue; }
        var gx = g.keyGutter + ((qCursor - g.viewStartQ) / g.viewSpanQ) * g.gridW;
        var isBarLine = Math.abs(qCursor % g.qpb) < 0.015;
        var isBeatLine = Math.abs(qCursor - Math.round(qCursor)) < 0.015;
        ctx.strokeStyle = isBarLine ? rollInk.bar : (isBeatLine ? rollInk.beat : rollInk.sub);
        ctx.lineWidth = isBarLine ? 1.4 : (isBeatLine ? 0.9 : 0.5);
        ctx.beginPath();
        ctx.moveTo(gx, isBarLine ? 0 : (isBeatLine ? 13 : g.headerH));
        ctx.lineTo(gx, g.headerH + g.gridH);
        ctx.stroke();
      }

      var sampleBarW = (g.qpb / g.viewSpanQ) * g.gridW;
      var barStride = sampleBarW >= 26 ? 1 : (sampleBarW >= 14 ? 2 : 4);
      var lastSecEndX = -999, lastChordEndX = -999, lastChordSym = "";
      for (var barIdx = g.startBar; barIdx < g.startBar + g.visBars; barIdx++) {
        var bx = g.keyGutter + (((barIdx * g.qpb) - g.viewStartQ) / g.viewSpanQ) * g.gridW;
        if (barIdx === g.startBar || (barIdx % barStride) === 0) {
          ctx.font = "700 9.5px ui-monospace, monospace";
          ctx.fillStyle = rollInk.barLabel;
          ctx.fillText(sampleBarW >= 54 ? ("Bar " + (barIdx + 1)) : String(barIdx + 1), bx + 4, 13.5);
        }
        var sec = webMidi.sections[barIdx];
        if (sec && bx >= lastSecEndX + 3) {
          var secTxt = "[" + sec.toUpperCase() + "]";
          var secBoxW = Math.max(24, Math.min(Math.max(sampleBarW - 3, 52), secTxt.length * 6.2 + 8));
          ctx.fillStyle = rollInk.sectionBox;
          ctx.fillRect(bx + 2, g.scrubH + 2, secBoxW, g.secH - 4);
          ctx.font = "700 9px ui-monospace, monospace";
          ctx.fillStyle = rollInk.sectionText;
          ctx.fillText(secTxt, bx + 5, g.scrubH + 11.5);
          lastSecEndX = bx + secBoxW + 2;
        }
        detectHalfBarChordsForBar(barIdx).forEach(function (ce) {
          var cx = g.keyGutter + ((((barIdx * g.qpb) + ce.beat_q) - g.viewStartQ) / g.viewSpanQ) * g.gridW;
          if (ce.symbol && cx >= lastChordEndX + 4 && (sampleBarW >= 34 || ce.symbol !== lastChordSym)) {
            ctx.fillStyle = ce.override ? rollInk.override : rollInk.chordLabel;
            ctx.font = "700 10px ui-monospace, monospace";
            ctx.fillText(ce.symbol, cx + 4, g.scrubH + g.secH + 12);
            lastChordEndX = cx + 4 + ce.symbol.length * 6.2;
            lastChordSym = ce.symbol;
          }
        });
      }

      var anySolo = allTrackIds().some(function (tid) { return webMidi.tracks[tid] && webMidi.tracks[tid].solo; });
      var noteH = Math.max(4.5, rh - 1.1);

      function noteColor(track) {
        return rollInk.tracks ? rollInk.tracks[(track.tone || 0) % 10] : (track.color || "#8fc1b5");
      }

      allTrackIds().forEach(function (tid) {
        if (tid === webMidi.armedTrack) { return; }
        var tr = webMidi.tracks[tid];
        if (!tr || tr.mute || (anySolo && !tr.solo)) { return; }
        if ((tid === "perc") !== g.isPercArmed) { return; }
        (tr.notes || []).forEach(function (n) {
          if (n.midi < g.minM || n.midi > g.maxM) { return; }
          if (n.onset_q + n.dur_q < g.viewStartQ || n.onset_q > g.viewStartQ + g.viewSpanQ) { return; }
          var visOn = Math.max(g.viewStartQ, n.onset_q);
          var visEnd = Math.min(g.viewStartQ + g.viewSpanQ, n.onset_q + n.dur_q);
          var nx = g.keyGutter + ((visOn - g.viewStartQ) / g.viewSpanQ) * g.gridW;
          var nw = Math.max(3.5, ((visEnd - visOn) / g.viewSpanQ) * g.gridW);
          var ny = g.headerH + ((g.maxM - n.midi) / g.spanM) * g.gridH + 0.5;
          ctx.globalAlpha = rollInk.backingAlpha;
          ctx.fillStyle = noteColor(tr);
          ctx.fillRect(nx, ny, nw, noteH);
        });
      });

      ctx.globalAlpha = 1.0;
      var armedTr = getTrack(webMidi.armedTrack);
      if (armedTr && !armedTr.mute && (!anySolo || armedTr.solo)) {
        var armedNotes = (armedTr.notes || []).slice();
        if (webAudioCtx) {
          var liveNowSec = webAudioCtx.currentTime;
          webMidi.activeRecNotes.forEach(function (an) {
            if (an.tid === webMidi.armedTrack) {
              var liveDur = an.startedAt !== undefined ? Math.max(0.125, (liveNowSec - an.startedAt) / secPerQ) : 0.25;
              armedNotes.push({ midi: an.midi, onset_q: an.onsetQ, dur_q: liveDur, velocity: an.velocity, liveHeld: true });
            }
          });
        }
        armedNotes.forEach(function (n) {
          if (n.midi < g.minM || n.midi > g.maxM) { return; }
          if (n.onset_q + n.dur_q < g.viewStartQ || n.onset_q > g.viewStartQ + g.viewSpanQ) { return; }
          var visOn = Math.max(g.viewStartQ, n.onset_q);
          var visEnd = Math.min(g.viewStartQ + g.viewSpanQ, n.onset_q + n.dur_q);
          var nx = g.keyGutter + ((visOn - g.viewStartQ) / g.viewSpanQ) * g.gridW;
          var nw = Math.max(5, ((visEnd - visOn) / g.viewSpanQ) * g.gridW - 0.8);
          var ny = g.headerH + ((g.maxM - n.midi) / g.spanM) * g.gridH + 0.5;
          ctx.fillStyle = n.liveHeld ? rollInk.liveNote : noteColor(armedTr);
          ctx.fillRect(nx, ny, nw, noteH);
          ctx.strokeStyle = "rgba(255,255,255,0.72)";
          ctx.lineWidth = 0.85;
          ctx.strokeRect(nx, ny, nw, noteH);
          if (webMidi.showNoteNames && nw >= 22 && noteH >= 9) {
            ctx.fillStyle = rollInk.noteText;
            ctx.font = "700 8.5px ui-monospace, monospace";
            ctx.fillText(midiToName(n.midi), nx + 4, ny + Math.min(noteH - 1.5, 9.5));
          }
        });
      }

      if (phQ >= g.viewStartQ - 0.05 && phQ <= g.viewStartQ + g.viewSpanQ + 0.05) {
        var px = g.keyGutter + Math.max(0, Math.min(1, (phQ - g.viewStartQ) / g.viewSpanQ)) * g.gridW;
        // Leave the bar, section and chord rows readable, including while paused.
        var cursorTop = academyEditor ? 0 : g.headerH;
        ctx.strokeStyle = rollInk.playhead;
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(px, cursorTop); ctx.lineTo(px, g.h - g.scrollH); ctx.stroke();
        ctx.fillStyle = rollInk.playhead;
        ctx.beginPath();
        // Keep the handle in the scrub strip. The grid below accepts new notes.
        ctx.moveTo(academyEditor ? px - 6.5 : Math.max(g.keyGutter, px - 6.5), academyEditor ? 1 : 0);
        ctx.lineTo(px + 6.5, academyEditor ? 1 : 0);
        if (academyEditor) {
          ctx.lineTo(px + 6.5, 11); ctx.lineTo(px, 19); ctx.lineTo(px - 6.5, 11);
        } else {
          ctx.lineTo(px, 4);
        }
        ctx.closePath(); ctx.fill();
      }
    }

    if (webSheetCtrl) {
      webSheetCtrl.render(phQ);
    }
  }

  function ensureWebSheetController() {
    if (webSheetCtrl) { return webSheetCtrl; }
    if (!window.EleSheetLive) { return null; }
    webSheetCtrl = window.EleSheetLive.createController({
      standaloneEditor: !academyEditor,
      getCanvas: function () { return dom.byId("ms-sheet-canvas"); },
      getScrollBox: function () { return dom.byId("ms-sheet-scroll"); },
      getActiveTool: function () { return webMidi.rollTool || "draw"; },
      getQuantizeStepQ: function () { return quantizeStepQuarters() || 0.25; },
      midiToName: midiToName,
      unlockAudio: unlockAudioCtx,
      pushUndo: pushUndoSnapshot,
      setPlayheadQ: function (q) { setWebPlayheadQ(q); },
      previewNote: function (tid, midi, vel, durSec) {
        playTrackVoice(tid || webMidi.armedTrack, midi, vel || 94, undefined, durSec || 0.18);
      },
      focusHeaderField: function (which) {
        var target = which === "composer" ? dom.byId("ms-composer") : (which === "bpm" ? dom.byId("web-midi-bpm") : dom.byId("ms-title"));
        if (target) {
          var panel = academyEditor && target.closest(".studio-panel[hidden]");
          if (panel) setStudioPanel(panel.id);
          target.focus();
          if (target.select) { target.select(); }
        }
      },
      insertNote: function (spec) {
        var routeSel = (dom.byId("ms-midi-routing") && dom.byId("ms-midi-routing").value) || "armed";
        var targetTid = webMidi.armedTrack || "lead";
        if (tidIsPerc(targetTid, getTrack(targetTid).patch)) {
          targetTid = spec.clef === "bass" ? "bass" : "lead";
        } else if (routeSel === "split" || routeSel === "piano") {
          targetTid = spec.clef === "bass" ? (spec.midi < 48 ? "bass" : "chords") : "lead";
        }
        var tr = getTrack(targetTid);
        var newNote = {
          midi: spec.midi, rawVel: 98, velocity: 98,
          rawOnsetQ: spec.onsetQ, rawDurQ: spec.durQ, onset_q: spec.onsetQ, dur_q: spec.durQ,
          staffOverride: spec.clef, accPref: spec.accPref || null,
          sheetExplicitDur: Boolean(webSheetCtrl && webSheetCtrl.state && webSheetCtrl.state.drawDurQ > 0)
        };
        tr.notes.push(newNote);
        recomputeTrackQuantize(tr.id);
        return { trackId: tr.id, noteRef: newNote };
      },
      deleteNote: function (tid, noteRef) {
        var tr = webMidi.tracks[tid] || getTrack(webMidi.armedTrack);
        if (!tr || !tr.notes) { return; }
        var idx = tr.notes.indexOf(noteRef);
        if (idx >= 0) { tr.notes.splice(idx, 1); }
      },
      notifyNotesChanged: function (lastMidi, liveDragging) {
        if (!liveDragging) {
          markMidiDraftChanged();
          renderTrackRack();
          syncWebMidiReadout(lastMidi);
          updateConditioningPreview();
        }
        drawWebPianoRoll();
      },
      finalizeEdit: function () {
        allTrackIds().forEach(function (tid) {
          if (!tidIsPerc(tid, webMidi.tracks[tid] && webMidi.tracks[tid].patch)) {
            recomputeTrackQuantize(tid);
          }
        });
        markMidiDraftChanged();
        renderTrackRack();
        syncWebMidiReadout(null);
        updateConditioningPreview();
        drawWebPianoRoll();
      },
      getSnapshot: function (scopeKind, showAuditions) {
        var bars = getMsBars();
        var anySolo = allTrackIds().some(function (tid) { return webMidi.tracks[tid].solo; });
        var secPerQ = 60 / getMsBpm();
        var liveNow = webAudioCtx ? webAudioCtx.currentTime : 0;
        var soundingMidis = new Set();
        webMidi.activeVoices.forEach(function (_v, vk) {
          var sp = String(vk).split(":");
          if (sp.length > 1) { soundingMidis.add(Number(sp[1])); }
        });
        var hasLiveHeld = false;
        var tracksOut = [];
        var tids = scopeKind === "armed"
          ? [tidIsPerc(webMidi.armedTrack, getTrack(webMidi.armedTrack).patch) ? "lead" : webMidi.armedTrack]
          : allTrackIds();

        tids.forEach(function (tid) {
          var tr = webMidi.tracks[tid];
          if (!tr || tid === "perc" || tidIsPerc(tid, tr.patch)) { return; }
          if (scopeKind !== "armed" && (tr.mute || (anySolo && !tr.solo))) { return; }
          var notesCopy = (tr.notes || []).slice();
          if (webAudioCtx && webMidi.activeRecNotes) {
            webMidi.activeRecNotes.forEach(function (an) {
              if (an.tid === tid) {
                hasLiveHeld = true;
                soundingMidis.add(an.midi);
                var liveDur = an.startedAt !== undefined ? Math.max(0.125, (liveNow - an.startedAt) / secPerQ) : 0.25;
                notesCopy.push({ midi: an.midi, onset_q: an.onsetQ, dur_q: liveDur, velocity: an.velocity || 96, active: true, live: true });
              }
            });
          }
          if (showAuditions && webMidi.freePlay && !webMidi.recording && !webMidi.playingBack && !learnState.active) {
            var audition = new Set();
            webMidi.physHeldSources.forEach(function (source) {
              if (source.tid === tid) { source.notes.forEach(function (m) { audition.add(m); }); }
              if (tid === "bass" && source.bassMidi) { audition.add(source.bassMidi); }
            });
            audition.forEach(function (midi) {
              hasLiveHeld = true;
              notesCopy.push({ midi: midi, onset_q: webMidi.playheadQ || 0, dur_q: 0.25, velocity: 96, live: true });
            });
          }
          tracksOut.push({
            id: tid,
            role: tr.role || (tid === "bass" ? "bass" : (tid === "chords" ? "chords" : "melody")),
            color: tr.color,
            notes: notesCopy
          });
        });

        var barChords = [];
        for (var b = 0; b < bars; b++) { barChords.push(detectHalfBarChordsForBar(b)); }
        var curStepObj = (learnState.active && learnState.steps.length > 0 && learnState.stepIdx < learnState.steps.length)
          ? learnState.steps[learnState.stepIdx]
          : null;
        var learnOverlay = learnState.active ? {
          active: true,
          mode: learnState.mode,
          hand: learnState.hand,
          stepOnsetQ: curStepObj ? curStepObj.onsetQ : null,
          targetMidis: curStepObj ? curStepObj.requiredSet : null,
          latchedMidis: learnState.latchedSet,
          rhMidis: curStepObj ? curStepObj.rhSet : null,
          lhMidis: curStepObj ? curStepObj.lhSet : null,
          loopStartBar: learnState.loopStartBar,
          loopEndBar: learnState.loopEndBar,
          showScoreKeycaps: learnState.showScoreKeycaps,
          kbdLabelForMidi: kbdLabelForMidi
        } : null;
        return {
          title: (dom.byId("ms-title") && dom.byId("ms-title").value.trim()) || "Studio Arrangement",
          composer: (dom.byId("ms-composer") && dom.byId("ms-composer").value.trim()) || "",
          bpm: getScoreBpm(),
          meter: getMsMeter(),
          key: (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto",
          bars: bars,
          quantizeGrid: (dom.byId("ms-q-grid") && dom.byId("ms-q-grid").value) || "16",
          lyrics: (dom.byId("ms-vocal-lyrics") && dom.byId("ms-vocal-lyrics").value) || "",
          sections: Object.assign({}, webMidi.sections),
          barChords: barChords,
          tracks: tracksOut,
          drumNotes: (webMidi.tracks.perc && webMidi.tracks.perc.notes && webMidi.tracks.perc.notes.length) ? webMidi.tracks.perc.notes : null,
          liveDrum: webMidi.liveDrums.size > 0,
          playheadQ: webMidi.playheadQ || 0,
          playing: Boolean(webMidi.playingBack),
          recording: Boolean(webMidi.recording || webMidi.vocalRecording),
          metroActive: Boolean(webMidi.metroLiveOn),
          metroPhaseQ: Number(webMidi.metroPhaseQ || 0),
          hasLiveHeld: hasLiveHeld,
          soundingMidis: soundingMidis,
          learnOverlay: learnOverlay
        };
      }
    });
    if (!lightInstruments()) { displaySheetPaper("dark"); }
    return webSheetCtrl;
  }

  function setWebMsViewKind(viewKind) {
    var vk = viewKind || "roll";
    var ctrl = ensureWebSheetController();
    document.querySelectorAll(".ms-view-btn").forEach(function (btn) {
      var on = btn.getAttribute("data-ms-view") === vk;
      setSheetCls(btn, "on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (dom.byId("ms-roll-pane")) { dom.byId("ms-roll-pane").hidden = (vk === "sheet"); }
    if (dom.byId("ms-sheet-pane")) { dom.byId("ms-sheet-pane").hidden = (vk === "roll"); }
    if (dom.byId("ms-sheet-toolbar")) { dom.byId("ms-sheet-toolbar").hidden = (vk === "roll"); }
    setSheetCls(dom.byId("ms-stage-dual"), "split-active", vk === "split");
    if (ctrl) { ctrl.setViewKind(vk); }
    drawWebPianoRoll();
  }

  function bindInteractivePianoRoll() {
    var c = dom.byId("web-midi-canvas");
    if (!c || c.getAttribute("data-roll-bound") === "1") { return; }
    c.setAttribute("data-roll-bound", "1");
    var dragOp = null;

    function posFromEvent(ev) {
      var rect = c.getBoundingClientRect();
      var sx = (c.width || 1360) / Math.max(1, rect.width);
      var sy = (c.height || 276) / Math.max(1, rect.height);
      return { x: ((ev.clientX || 0) - rect.left) * sx, y: ((ev.clientY || 0) - rect.top) * sy };
    }

    function qFromX(g, xCoord) {
      var raw = g.viewStartQ + ((xCoord - g.keyGutter) / Math.max(1, g.gridW)) * g.viewSpanQ;
      return Math.max(0, Math.min(g.totalQ - 0.05, raw));
    }

    c.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button > 0) { return; }
      unlockAudioCtx();
      var pt = posFromEvent(ev);
      var g = getPianoRollGeometry(c);

      if (pt.x < g.keyGutter) {
        if (pt.y <= g.scrubH) { rewindWebMidiToTop(); return; }
        if (pt.y > g.headerH && pt.y <= g.headerH + g.gridH) {
          var keyMidi = Math.max(21, Math.min(108, Math.floor(g.maxM + 1 - ((pt.y - g.headerH) / g.gridH) * g.spanM)));
          playTrackVoice(webMidi.armedTrack, keyMidi, 98, undefined, 0.28);
        }
        return;
      }

      var qPos = qFromX(g, pt.x);
      var barIdx = Math.min(g.bars - 1, Math.max(0, Math.floor(qPos / g.qpb)));

      if (pt.y <= g.scrubH || webMidi.rollTool === "scrub" || ev.shiftKey) {
        var snapSub = ev.altKey ? 0.0625 : 0.25;
        setWebPlayheadQ(Math.max(0, Math.round(qPos / snapSub) * snapSub));
        dragOp = { action: "scrub" };
        if (c.setPointerCapture && ev.pointerId !== undefined) { try { c.setPointerCapture(ev.pointerId); } catch (_e) {} }
        return;
      }

      if (pt.y <= g.scrubH + g.secH) {
        pushUndoSnapshot();
        var curSec = webMidi.sections[barIdx] || "";
        var idx = SECTION_CYCLE.indexOf(curSec);
        if (idx < 0) { webMidi.sections[barIdx] = SECTION_CYCLE[0]; }
        else if (idx === SECTION_CYCLE.length - 1) { delete webMidi.sections[barIdx]; }
        else { webMidi.sections[barIdx] = SECTION_CYCLE[idx + 1]; }
        updateConditioningPreview();
        drawWebPianoRoll();
        return;
      }

      if (pt.y <= g.headerH) {
        pushUndoSnapshot();
        var bank = buildDiatonicChordBank();
        var syms = [""];
        bank.forEach(function (b) { if (syms.indexOf(b.symbol) < 0) { syms.push(b.symbol); } });
        var curOv = webMidi.chordOverrides[barIdx] || "";
        var curSymIdx = syms.indexOf(curOv);
        var nextSym = syms[(curSymIdx + 1) % syms.length];
        if (nextSym) { webMidi.chordOverrides[barIdx] = nextSym; } else { delete webMidi.chordOverrides[barIdx]; }
        syncWebMidiReadout(null);
        updateConditioningPreview();
        drawWebPianoRoll();
        return;
      }

      var midi = Math.max(21, Math.min(108, Math.floor(g.maxM + 1 - ((pt.y - g.headerH) / g.gridH) * g.spanM)));
      var tr = getTrack(webMidi.armedTrack);
      var hit = (tr.notes || []).find(function (n) {
        return n.midi === midi && qPos >= n.onset_q - 0.05 && qPos <= n.onset_q + n.dur_q + 0.06;
      });

      if (webMidi.rollTool === "erase" || ev.altKey) {
        if (c.setPointerCapture && ev.pointerId !== undefined) { try { c.setPointerCapture(ev.pointerId); } catch (_eEr) {} }
        var erasedFirst = false;
        if (hit) {
          pushUndoSnapshot();
          erasedFirst = true;
          tr.notes = tr.notes.filter(function (n) { return n !== hit; });
          renderTrackRack();
          syncWebMidiReadout(null);
          updateConditioningPreview();
          drawWebPianoRoll();
        }
        dragOp = { action: "erase", undoPushed: erasedFirst };
        return;
      }

      pushUndoSnapshot();
      if (c.setPointerCapture && ev.pointerId !== undefined) { try { c.setPointerCapture(ev.pointerId); } catch (_e2) {} }
      if (hit) {
        var nearRight = qPos >= hit.onset_q + hit.dur_q - Math.min(0.14, Math.max(0.03, hit.dur_q * 0.32));
        dragOp = { action: nearRight ? "resize" : "move", note: hit, startQ: qPos, origOn: hit.onset_q };
        playTrackVoice(webMidi.armedTrack, hit.midi, hit.velocity || 96, undefined, 0.18);
      } else {
        var step = quantizeStepQuarters() || 0.25;
        var snapQ = Math.floor(qPos / step) * step;
        var newNote = { midi: midi, rawVel: 96, velocity: 96, rawOnsetQ: snapQ, rawDurQ: step, onset_q: snapQ, dur_q: step };
        tr.notes.push(newNote);
        dragOp = { action: "resize", note: newNote, startQ: snapQ, origOn: snapQ };
        playTrackVoice(webMidi.armedTrack, midi, 96, undefined, 0.20);
        renderTrackRack();
        syncWebMidiReadout(midi);
        updateConditioningPreview();
        drawWebPianoRoll();
      }
    });

    c.addEventListener("pointermove", function (ev) {
      if (!dragOp) { return; }
      var pt = posFromEvent(ev);
      var g = getPianoRollGeometry(c);
      var qPos = qFromX(g, pt.x);

      if (dragOp.action === "scrub") {
        var snapSub = ev.altKey ? 0.0625 : 0.25;
        setWebPlayheadQ(Math.max(0, Math.round(qPos / snapSub) * snapSub));
        return;
      }

      var midi = Math.max(21, Math.min(108, Math.floor(g.maxM + 1 - ((pt.y - g.headerH) / g.gridH) * g.spanM)));
      var tr = getTrack(webMidi.armedTrack);
      if (dragOp.action === "erase") {
        var hit = (tr.notes || []).find(function (n) {
          return n.midi === midi && qPos >= n.onset_q - 0.05 && qPos <= n.onset_q + n.dur_q + 0.06;
        });
        if (hit) {
          if (!dragOp.undoPushed) { pushUndoSnapshot(); dragOp.undoPushed = true; }
          tr.notes = tr.notes.filter(function (n) { return n !== hit; });
          markMidiDraftChanged();
          renderTrackRack();
          syncWebMidiReadout(null);
          updateConditioningPreview();
          drawWebPianoRoll();
        }
        return;
      }

      var step = quantizeStepQuarters() || 0.125;
      if (dragOp.action === "resize") {
        var d = Math.max(step, Math.round((qPos - dragOp.note.onset_q + step * 0.4) / step) * step);
        dragOp.note.rawDurQ = d;
        dragOp.note.dur_q = d;
        dragOp.note.fromStepGrid = false;
        dragOp.note.fromGrid = false;
        dragOp.note.sheetExplicitDur = true;
      } else {
        var nextOn = Math.max(0, Math.round((dragOp.origOn + (qPos - dragOp.startQ)) / step) * step);
        dragOp.note.rawOnsetQ = nextOn;
        dragOp.note.onset_q = nextOn;
        dragOp.note.fromStepGrid = false;
        dragOp.note.fromGrid = false;
        if (dragOp.note.midi !== midi) {
          dragOp.note.midi = midi;
          playTrackVoice(webMidi.armedTrack, midi, 88, undefined, 0.12);
        }
      }
      drawWebPianoRoll();
    });

    function finishRollDrag() {
      if (!dragOp) { return; }
      var wasScrub = dragOp.action === "scrub";
      dragOp = null;
      if (!wasScrub) {
        recomputeTrackQuantize(webMidi.armedTrack);
        markMidiDraftChanged();
        updateConditioningPreview();
      }
      drawWebPianoRoll();
    }
    c.addEventListener("pointerup", finishRollDrag);
    c.addEventListener("pointercancel", finishRollDrag);
    c.addEventListener("lostpointercapture", finishRollDrag);
    window.addEventListener("pointerup", finishRollDrag);
  }

  /* ---- Transport: Play, Record, Stop, Rewind ---- */

  function setWebPlayheadQ(nextQ, opts) {
    var options = opts || {};
    var bars = getMsBars();
    var qpb = quartersPerBar(getMsMeter());
    var totalQ = Math.max(qpb, bars * qpb);
    var clamped = Math.max(0, Number(nextQ) || 0);
    if (!options.allowBeyond && clamped >= totalQ) {
      clamped = options.wrapToZero ? 0 : Math.max(0, totalQ - 0.0625);
    }
    webMidi.playheadQ = clamped;
    webMidi.freeOriginSec = -1;
    webMidi.freeOriginQ = clamped;
    webMidi.freeLastSec = 0;
    webMidi.chordStampBar = Math.min(bars - 1, Math.max(0, Math.floor(clamped / qpb)));
    ensureWebPlayheadVisible(clamped);
    if (webMidi.playingBack && !options.fromPlayback && webAudioCtx) {
      webMidi.playOscs.forEach(function (v) { try { v.osc1.stop(); v.osc2.stop(); if (v.lfo) { v.lfo.stop(); } } catch (_e) {} });
      webMidi.playOscs = [];
      silenceAllWebMidiVoices();
      webMidi.playOriginQ = clamped;
      webMidi.schedCursorQ = clamped;
      webMidi.playStartTime = webAudioCtx.currentTime + 0.02;
      webMidi.metroPlayOrigin = clamped;
      webMidi.metroPlayStart = webMidi.playStartTime;
      webMidi.metroTransScheduledIdx = -1;
      var seekSecPerQ = 60 / getMsBpm();
      pumpWebArrangementWindow(webAudioCtx, webMidi.playStartTime, clamped, clamped, clamped + 0.35 / seekSecPerQ, null);
      webMidi.schedCursorQ = clamped + 0.35 / seekSecPerQ;
    }
    if (practice) { practice.tick(clamped); }
    syncWebPlayheadUI(clamped);
    if (!options.skipDraw) { drawWebPianoRoll(); }
  }

  function rewindWebMidiToTop() {
    stopFreeWebArpPad();
    if (webMidi.vocalRecording) { stopVocalMicCapture(); }
    if (webMidi.recording) { stopWebMidiRec(); }
    if (webMidi.playingBack) { stopWebMidiPlaybackOnly(); }
    flushActiveWebMidiNotes();
    webMidi.rollViewStartBar = 0;
    setWebPlayheadQ(0, { wrapToZero: true });
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = "At Top (Bar 1.1) " + DOT + " Ready";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function pruneWebPlayOscs(nowSec) {
    if (!webMidi.playOscs || webMidi.playOscs.length < 32) { return; }
    webMidi.playOscs = webMidi.playOscs.filter(function (v) { return !v || !v.endAt || v.endAt > nowSec; });
  }

  function pumpWebArrangementWindow(ctx, passStartAudioTime, passOriginQ, fromQ, toQ, skipTrackId) {
    if (!ctx || toQ <= fromQ) { return; }
    pruneWebPlayOscs(ctx.currentTime);
    var bpm = getMsBpm();
    var secPerQ = 60 / bpm;
    var firstWindow = fromQ === passOriginQ;
    fromQ = Math.max(fromQ, passOriginQ + (ctx.currentTime - passStartAudioTime - 0.035) / secPerQ);
    var totalQ = getMsBars() * quartersPerBar(getMsMeter());
    var rehearsing = practice && practice.running();
    var practiceEnd = rehearsing ? practice.range()[1] : totalQ;
    var clampToQ = Math.min(totalQ, toQ, practiceEnd);
    if (clampToQ <= fromQ) { return; }

    var anySolo = allTrackIds().some(function (tid) { return webMidi.tracks[tid] && webMidi.tracks[tid].solo; });
    var prioOrder = ["lead", "vocal", "bass", "chords", "counter"].concat(webMidi.customPartIds).concat(["perc"]);
    var due = [];
    prioOrder.forEach(function (tid, pIdx) {
      if (tid === skipTrackId) { return; }
      var tr = webMidi.tracks[tid];
      var volVal = tr && tr.volume !== undefined ? Number(tr.volume) : 1;
      if (!tr || tr.mute || (anySolo && !tr.solo) || volVal <= 0.001) { return; }
      (tr.notes || []).forEach(function (n) {
        if (learnState.active && learnState.mode === "flow" && learnState.flowTargetNoteRefs && learnState.flowTargetNoteRefs.has(n)) {
          return;
        }
        var onQ = Number(n.onset_q);
        // At a seek or loop boundary resume notes that started in the preceding bar.
        if (rehearsing && firstWindow && onQ < fromQ && onQ + n.dur_q > fromQ) { onQ = fromQ; }
        if (isFinite(onQ) && onQ >= fromQ - (rehearsing ? 0 : 0.0001) && onQ < clampToQ) {
          due.push({ tid: tid, note: n, onQ: onQ, prio: pIdx });
        }
      });
    });
    if (!due.length) { return; }
    due.sort(function (a, b) { return a.onQ - b.onQ || a.prio - b.prio; });

    var bucketCounts = {};
    due.forEach(function (item) {
      var bucketKey = Math.round(item.onQ * 8);
      var curCnt = bucketCounts[bucketKey] || 0;
      if (curCnt >= (rehearsing ? 96 : 18)) { return; }
      bucketCounts[bucketKey] = curCnt + 1;
      var when = Math.max(ctx.currentTime + 0.004, passStartAudioTime + (item.onQ - passOriginQ) * secPerQ);
      var dur = Math.max((item.note.fromStepGrid || item.note.fromGrid) ? 0.045 : 0.055, Math.min(10.0, (Number(item.note.dur_q) || 0.25) * secPerQ));
      var destination;
      if (rehearsing) {
        destination = practice.output(ctx,item.tid,getPianoOut(ctx));
        dur = (Math.min(practiceEnd,item.note.onset_q + item.note.dur_q) - item.onQ) * secPerQ;
      }
      var v = playTrackVoice(item.tid, item.note.midi, item.note.velocity || 92, when, dur, destination);
      if (v) {
        v.playTid = item.tid;
        v.playStartAt = when;
        v.playOnQ = item.onQ;
        webMidi.playOscs.push(v);
      }
    });
  }

  function stopWebMidiPlaybackOnly() {
    playbackGeneration++;
    webMidi.playingBack = false;
    if (practice) {
      practice.clearBuses();
      practice.tick(webMidi.playheadQ);
    }
    webMidi.transportBpm = null;
    clearLearnBackingTimers();
    webMidi.playOscs.forEach(function (v) {
      try { v.osc1.stop(); v.osc2.stop(); if (v.lfo) { v.lfo.stop(); } } catch (_e) {}
    });
    webMidi.playOscs = [];
    silenceAllWebMidiVoices();
    stopMetroEngineIfIdle();
    document.querySelectorAll(".ms-step-cell").forEach(function (c) { c.classList.remove("play-col"); });
    syncCasioKeyLights(webMidi.playheadQ || 0);
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  function syncFreeplayControl() {
    var button = dom.byId("ms-freeplay-btn");
    if (!button) { return; }
    var audition = webMidi.freePlay && !webMidi.recording;
    button.disabled = webMidi.recording;
    button.classList.toggle("on", audition);
    button.setAttribute("aria-pressed", String(audition));
    button.textContent = audition ? "Freeplay: On" : "Freeplay: Off (Write)";
    var help = dom.byId("ms-freeplay-help");
    if (help) {
      help.textContent = webMidi.recording
        ? "Recording live take. Press Stop when finished."
        : audition
          ? "Play keys, chord pads, or your MIDI keyboard to listen. Click Record (or toggle Freeplay: Off) to write notes onto the score."
          : "Step-Write Active: notes you play on keys, chord pads, or MIDI are added directly to the armed track.";
    }
  }

  function setWebFreePlay(nextOn) {
    if (Boolean(nextOn) !== webMidi.freePlay) {
      flushActiveWebMidiNotes();
      silenceAllWebMidiVoices();
    }
    webMidi.freePlay = Boolean(nextOn);
    prefWrite("elemusic-freeplay-v1", webMidi.freePlay ? "on" : "off");
    if (webMidi.freePlay && !webMidi.recording) { webMidi.activeRecNotes.clear(); }
    syncFreeplayControl();
    syncWebMidiReadout(null);
    drawWebPianoRoll();
  }

  function stopWebMidiRec() {
    if (!webMidi.recording) { return; }
    cancelWebArpVoices();
    flushActiveWebMidiNotes();
    webMidi.recording = false;
    syncFreeplayControl();
    webMidi.clickOscs.forEach(function (o) { try { o.stop(); } catch (_e) {} });
    webMidi.clickOscs = [];
    stopWebMidiPlaybackOnly();
    if (dom.byId("web-midi-rec")) { dom.byId("web-midi-rec").disabled = false; }
    if (dom.byId("web-midi-stop")) { dom.byId("web-midi-stop").disabled = true; }
    syncWebMidiReadout(null);
    updateConditioningPreview();
    drawWebPianoRoll();
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = totalNotesCount() > 0
        ? ("Arrangement captured (" + totalNotesCount() + " notes)")
        : "No notes recorded: play keys, chord pads, or MIDI";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function startWebMidiRec() {
    if (webMidi.recording) { return; }
    var ctx = unlockAudioCtx();
    if (!ctx) { return; }
    stopWebMidiPlaybackOnly();

    var bpm = getMsBpm();
    webMidi.transportBpm = bpm;
    var secPerQ = 60 / bpm;
    var meterStr = getMsMeter();
    var qpb = quartersPerBar(meterStr);
    var totalQ = getMsBars() * qpb;
    var startQ = (webMidi.playheadQ || 0) >= totalQ - 0.125 ? 0 : Math.max(0, webMidi.playheadQ || 0);

    var overdub = !dom.byId("ms-overdub-btn") || dom.byId("ms-overdub-btn").classList.contains("on");
    pushUndoSnapshot();
    if (!overdub) {
      var tr = getTrack(webMidi.armedTrack);
      tr.notes = startQ <= 0.05 ? [] : (tr.notes || []).filter(function (n) { return n.onset_q < startQ - 0.02; });
      renderTrackRack();
    }

    var clickChoice = (dom.byId("ms-click-choice") && dom.byId("ms-click-choice").value) || "countin";
    var clickMeter = getWebMeterBeatGrid(meterStr);
    var beatsPerBar = clickMeter.beatsInBar;
    var beatSec = secPerQ * clickMeter.beatStepQ;
    var countInDur = clickChoice === "off" ? 0 : beatsPerBar * beatSec;

    webMidi.activeRecNotes.clear();
    webMidi.recording = true;
    syncFreeplayControl();
    webMidi.recOriginQ = startQ;
    webMidi.schedCursorQ = startQ;
    webMidi.playheadQ = startQ;
    webMidi.recStartTime = ctx.currentTime + countInDur;
    webMidi.metroTransScheduledIdx = -1;
    webMidi.clickOscs = [];

    var countInClicks = clickChoice !== "off" ? beatsPerBar : 0;
    for (var b = 0; b < countInClicks; b++) {
      webMidi.clickOscs.push(scheduleClick(ctx, b % beatsPerBar === 0, ctx.currentTime + b * beatSec));
    }
    ensureMetroEngineRunning();

    var skipTid = overdub ? null : webMidi.armedTrack;
    var lookaheadQ = 0.35 / secPerQ;
    if (countInDur <= 0.32) {
      pumpWebArrangementWindow(ctx, webMidi.recStartTime, startQ, startQ, startQ + lookaheadQ, skipTid);
      webMidi.schedCursorQ = startQ + lookaheadQ;
    }
    ensureWebMasterArpClock();
    ensureWebPlayheadVisible(startQ);
    drawWebPianoRoll(startQ);

    if (dom.byId("web-midi-rec")) { dom.byId("web-midi-rec").disabled = true; }
    if (dom.byId("web-midi-stop")) { dom.byId("web-midi-stop").disabled = false; }
    var badge = dom.byId("web-midi-badge");
    if (badge) {
      badge.textContent = countInDur > 0 ? ("Count-in (" + beatsPerBar + " beats)...") : ("RECORDING " + getTrack(webMidi.armedTrack).short.toUpperCase());
      badge.className = "rec-badge rec";
    }

    var passAudioStart = webMidi.recStartTime;
    var passOriginQ = startQ;
    var lastLoopPass = Math.floor(startQ / Math.max(1, totalQ));
    function tickRec() {
      if (!webMidi.recording || !webAudioCtx) { return; }
      var nowT = webAudioCtx.currentTime;
      var liveSecPerQ = 60 / getMsBpm();
      var liveLookQ = 0.35 / liveSecPerQ;

      if (nowT < webMidi.recStartTime) {
        if (webMidi.recStartTime - nowT <= 0.32 && webMidi.schedCursorQ <= startQ) {
          pumpWebArrangementWindow(webAudioCtx, passAudioStart, passOriginQ, startQ, startQ + liveLookQ, skipTid);
          webMidi.schedCursorQ = startQ + liveLookQ;
        }
        if (badge) { badge.textContent = "Count-in (" + Math.ceil((webMidi.recStartTime - nowT) / beatSec) + ")..."; }
      } else {
        var absQ = startQ + (nowT - webMidi.recStartTime) / liveSecPerQ;
        var liveTotalQ = getMsBars() * qpb;
        var liveLoop = Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));
        var passIdx = liveTotalQ > 0 ? Math.floor(absQ / liveTotalQ) : 0;
        if (passIdx > lastLoopPass && liveTotalQ > 0) {
          if (liveLoop) {
            lastLoopPass = passIdx;
            passAudioStart = nowT - (absQ % liveTotalQ) * liveSecPerQ;
            passOriginQ = 0;
            webMidi.schedCursorQ = 0;
          } else {
            stopWebMidiRec();
            return;
          }
        }
        var curQ = (liveLoop && liveTotalQ > 0) ? (absQ % liveTotalQ) : absQ;
        var horizonQ = curQ + liveLookQ;
        if (horizonQ > webMidi.schedCursorQ) {
          pumpWebArrangementWindow(webAudioCtx, passAudioStart, passOriginQ, webMidi.schedCursorQ, horizonQ, passIdx > 0 ? null : skipTid);
          webMidi.schedCursorQ = Math.min(liveTotalQ, horizonQ);
        }
        webMidi.playheadQ = curQ;
        ensureWebPlayheadVisible(curQ);
        if (badge) { badge.textContent = "RECORDING " + getTrack(webMidi.armedTrack).short.toUpperCase() + DOT + formatWebBarBeat(curQ); }
        if (dom.byId("web-midi-timer")) { dom.byId("web-midi-timer").textContent = formatRecClock(curQ * liveSecPerQ); }
        drawWebPianoRoll(curQ);
      }
      raf(tickRec);
    }
    raf(tickRec);
  }

  function playWebMidiRec() {
    flushActiveWebMidiNotes();
    if (totalNotesCount() === 0) {
      showStatusBanner("Play keys, draw notes, or click Load Song first.", { warn: true, autoHideMs: 4000 });
      return;
    }
    var ctx = unlockAudioCtx();
    if (!ctx) { return; }
    stopWebMidiPlaybackOnly();

    var speedMult = (learnState.active && (learnState.mode === "watch" || learnState.mode === "flow")) ? (learnState.speed || 1.0) : 1.0;
    var scoreTempo = practice && practice.running() ? practice.tempoBpm() : getScoreBpm();
    var bpm = Math.max(24, Math.min(320, Math.round(scoreTempo * speedMult * 10) / 10));
    webMidi.transportBpm = bpm;
    var secPerQ = 60 / bpm;
    var qpb = quartersPerBar(getMsMeter());
    var totalQ = Math.max(qpb, getMsBars() * qpb);
    var loopSubActive = Boolean(learnState.active && learnState.loopStartBar >= 0 && learnState.loopEndBar > learnState.loopStartBar);
    var boundStartQ = loopSubActive ? (learnState.loopStartBar * qpb) : 0;
    var boundEndQ = loopSubActive ? Math.min(totalQ, learnState.loopEndBar * qpb) : totalQ;
    var playGeneration = playbackGeneration;
    var nextPracticePass = null;
    if (practice && practice.running()) {
      var bounds = practice.range();
      boundStartQ = bounds[0];
      boundEndQ = bounds[1];
    }
    var initialStartQ = loopSubActive
      ? boundStartQ
      : ((webMidi.playheadQ || 0) >= boundEndQ - 0.125 ? boundStartQ : Math.max(boundStartQ, webMidi.playheadQ || 0));

    webMidi.playingBack = true;
    webMidi.playOriginQ = initialStartQ;
    webMidi.schedCursorQ = initialStartQ;
    webMidi.playStartTime = ctx.currentTime + 0.03;
    webMidi.metroPlayStart = webMidi.playStartTime;
    webMidi.metroPlayOrigin = initialStartQ;
    webMidi.metroTransScheduledIdx = -1;
    ensureMetroEngineRunning();
    syncWebMidiReadout(null);
    ensureWebPlayheadVisible(initialStartQ);

    var badge = dom.byId("web-midi-badge");
    if (badge) {
      badge.textContent = (learnState.active
        ? (learnState.mode === "flow" ? "Arcade Flow live" : "Casio Light Show")
        : ("Playing from " + formatWebBarBeat(initialStartQ))) + "...";
      badge.className = "rec-badge on";
    }

    var initLookQ = 0.35 / secPerQ;
    pumpWebArrangementWindow(ctx, webMidi.playStartTime, initialStartQ, initialStartQ, Math.min(boundEndQ, initialStartQ + initLookQ), null);
    webMidi.schedCursorQ = Math.min(boundEndQ, initialStartQ + initLookQ);
    ensureWebMasterArpClock();

    function tickPlay() {
      if (!webMidi.playingBack || !webAudioCtx || playGeneration !== playbackGeneration) { return; }
      var liveSecPerQ = 60 / getMsBpm();
      var liveQpb = quartersPerBar(getMsMeter());
      var liveFullQ = Math.max(liveQpb, getMsBars() * liveQpb);
      var subLoopNow = Boolean(learnState.active && learnState.loopStartBar >= 0 && learnState.loopEndBar > learnState.loopStartBar);
      var liveStartQ = subLoopNow ? (learnState.loopStartBar * liveQpb) : 0;
      var liveEndQ = subLoopNow ? Math.min(liveFullQ, learnState.loopEndBar * liveQpb) : liveFullQ;
      var inPractice = practice && practice.running();
      if (inPractice) {
        var liveBounds = practice.range();
        liveStartQ = liveBounds[0];
        liveEndQ = liveBounds[1];
      }
      var liveSpanQ = Math.max(inPractice ? 1 / 32767 : liveQpb, liveEndQ - liveStartQ);
      var elap = Math.max(0, webAudioCtx.currentTime - webMidi.playStartTime);
      var curQ = (webMidi.playOriginQ || 0) + elap / liveSecPerQ;

      if (webMidi.nextLoopChordStamp && curQ + 0.04 / liveSecPerQ >= webMidi.nextLoopChordStamp.switchQ) {
        var pendingStamp = webMidi.nextLoopChordStamp;
        webMidi.nextLoopChordStamp = null;
        var wrappedQ = liveFullQ > 0 ? (pendingStamp.switchQ % liveFullQ) : 0;
        var bAudioSec = webMidi.playStartTime + (pendingStamp.switchQ - (webMidi.playOriginQ || 0)) * liveSecPerQ;
        pendingStamp.applyAtBoundary(bAudioSec, wrappedQ);
      }

      if (learnState.active && (learnState.mode === "flow" || learnState.mode === "watch")) {
        tickLearnRollingProgress(curQ);
      }

      if (nextPracticePass && nextPracticePass.origin !== webMidi.playStartTime) { nextPracticePass = null; }
      if (curQ >= liveEndQ) {
        if (learnState.active && learnState.mode === "flow" && !subLoopNow) {
          stopWebMidiPlaybackOnly();
          setWebPlayheadQ(liveStartQ);
          finishLearnSongPass();
          return;
        }
        var shouldLoop = inPractice ? practice.loop() : subLoopNow || Boolean(dom.byId("ms-loop-btn") && dom.byId("ms-loop-btn").classList.contains("on"));
        if (shouldLoop && liveSpanQ > 0) {
          pruneWebPlayOscs(webAudioCtx.currentTime);
          var overQ = (curQ - liveStartQ) % liveSpanQ;
          webMidi.playOriginQ = liveStartQ;
          webMidi.schedCursorQ = liveStartQ;
          webMidi.playStartTime = webAudioCtx.currentTime - overQ * liveSecPerQ;
          webMidi.metroPlayOrigin = liveStartQ;
          webMidi.metroPlayStart = webMidi.playStartTime;
          webMidi.metroTransScheduledIdx = -1;
          if (learnState.active && (learnState.mode === "flow" || learnState.mode === "watch")) {
            resetFlowStepMarkersForLoop();
          }
          var loopLookQ = Math.min(liveEndQ, liveStartQ + overQ + 0.35 / liveSecPerQ);
          var loopFromQ = liveStartQ;
          if (nextPracticePass && Math.abs(nextPracticePass.at - webMidi.playStartTime) < 0.001) {
            loopFromQ = nextPracticePass.until;
          }
          nextPracticePass = null;
          pumpWebArrangementWindow(webAudioCtx, webMidi.playStartTime, liveStartQ, loopFromQ, loopLookQ, null);
          webMidi.schedCursorQ = loopLookQ;
          webMidi.playheadQ = liveStartQ;
          drawWebPianoRoll(liveStartQ);
          raf(tickPlay);
          return;
        }
        stopWebMidiPlaybackOnly();
        setWebPlayheadQ(inPractice ? liveStartQ : (initialStartQ <= 0.05 ? 0 : initialStartQ));
        if (badge) { badge.textContent = "Playback complete"; }
        return;
      }

      var horizonQ = Math.min(liveEndQ, curQ + 0.35 / liveSecPerQ);
      if (horizonQ > webMidi.schedCursorQ) {
        pumpWebArrangementWindow(webAudioCtx, webMidi.playStartTime, webMidi.playOriginQ || 0, webMidi.schedCursorQ, horizonQ, null);
        webMidi.schedCursorQ = horizonQ;
      }
      // Schedule the downbeat on Web Audio time, before the animation frame wraps.
      if (inPractice && practice.loop() && horizonQ >= liveEndQ) {
        var nextAt = webMidi.playStartTime + (liveEndQ - webMidi.playOriginQ) * liveSecPerQ;
        if (!nextPracticePass || nextPracticePass.at !== nextAt || nextPracticePass.origin !== webMidi.playStartTime) {
          var until = Math.min(liveEndQ, liveStartQ + 0.32 / liveSecPerQ);
          pumpWebArrangementWindow(webAudioCtx, nextAt, liveStartQ, liveStartQ, until, null);
          nextPracticePass = { at: nextAt, origin: webMidi.playStartTime, until: until };
        }
      }
      webMidi.playheadQ = curQ;
      if (practice) { practice.tick(curQ); }
      ensureWebPlayheadVisible(curQ);
      if (dom.byId("web-midi-timer")) { dom.byId("web-midi-timer").textContent = formatRecClock(curQ * liveSecPerQ); }

      var guideIds = inPractice ? allTrackIds().filter(practice.selected) : [webMidi.armedTrack];
      webMidi.keyEls.forEach(function (_list, mKey) { markWebKeyActive(mKey, false); });
      guideIds.forEach(function (tid) {
        (getTrack(tid).notes || []).forEach(function (n) {
          if (curQ >= n.onset_q && curQ < n.onset_q + n.dur_q) { markWebKeyActive(n.midi, true); }
        });
      });
      syncCasioKeyLights(curQ);

      if (webMidi.activeDeck === "perc") {
        var stepCol = Math.floor(((curQ % liveQpb) / liveQpb) * 16);
        document.querySelectorAll(".ms-step-cell").forEach(function (cell) {
          cell.classList.toggle("play-col", Number(cell.getAttribute("data-step-col")) === stepCol);
        });
      }
      drawWebPianoRoll(curQ);
      raf(tickPlay);
    }
    raf(tickPlay);
  }

  /* ---- Casio Key-Light System, Step-Up Lesson Engine & 24-Song Jukebox ---- */

  function markCasioKeyCls(midi, clsName, on) {
    var list = webMidi.keyEls.get(midi);
    if (!list) { return; }
    for (var i = 0; i < list.length; i++) {
      list[i].classList.toggle(clsName, Boolean(on));
    }
  }

  function clearCasioKeyLights() {
    webMidi.keyEls.forEach(function (list) {
      for (var i = 0; i < list.length; i++) {
        list[i].classList.remove("casio-rh", "casio-lh", "casio-next", "casio-hit");
      }
    });
  }

  function collectGrandStaffClassifiedNotes() {
    var anySolo = allTrackIds().some(function (tid) { return webMidi.tracks[tid] && webMidi.tracks[tid].solo; });
    var rawItems = [];
    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (!tr || tid === "perc" || tidIsPerc(tid, tr.patch)) { return; }
      if (tr.mute || (anySolo && !tr.solo)) { return; }
      var role = tr.role || (tid === "bass" ? "bass" : (tid === "chords" ? "chords" : "melody"));
      (tr.notes || []).forEach(function (n) {
        var onQ = Number(n.onset_q);
        var duQ = Math.max(0.0625, Number(n.dur_q) || 0.25);
        if (!isFinite(onQ)) { return; }
        rawItems.push({
          midi: Number(n.midi) || 60,
          startTick: Math.round(onQ * 24),
          endTick: Math.round((onQ + duQ) * 24),
          onsetQ: onQ,
          durQ: duQ,
          velocity: Number(n.velocity) || 92,
          role: role,
          trackId: tid,
          staffPref: n.staffOverride || n.staff || null,
          noteRef: n
        });
      });
    });
    if (window.EleSheetLive && window.EleSheetLive.assignNotesToGrandStaff) {
      window.EleSheetLive.assignNotesToGrandStaff(rawItems);
    } else {
      rawItems.forEach(function (it) {
        it.staff = it.staffPref || (it.role === "bass" || it.midi < 60 ? "bass" : "treble");
      });
    }
    return rawItems;
  }

  function syncCasioKeyLights(curQ) {
    clearCasioKeyLights();
    if (learnState.active && (learnState.mode === "wait" || learnState.mode === "flow")) {
      if (learnState.steps.length > 0 && learnState.stepIdx < learnState.steps.length) {
        var step = learnState.steps[learnState.stepIdx];
        step.required.forEach(function (m) {
          if (learnState.latchedSet.has(m)) {
            markCasioKeyCls(m, "casio-hit", true);
          } else if (step.lhSet.has(m) && !step.rhSet.has(m)) {
            markCasioKeyCls(m, "casio-lh", true);
          } else {
            markCasioKeyCls(m, "casio-rh", true);
          }
        });
        var nextStep = learnState.steps[learnState.stepIdx + 1];
        if (nextStep) {
          nextStep.required.forEach(function (nm) {
            if (!step.requiredSet.has(nm)) {
              markCasioKeyCls(nm, "casio-next", true);
            }
          });
        }
      }
      return;
    }

    if (!webMidi.playingBack || (!webMidi.keyLightsOn && !(learnState.active && learnState.mode === "watch"))) {
      return;
    }
    var items = collectGrandStaffClassifiedNotes();
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (practice && practice.running() && !practice.selected(it.trackId)) { continue; }
      if (curQ >= it.onsetQ - 0.02 && curQ <= it.onsetQ + it.durQ) {
        markCasioKeyCls(it.midi, it.staff === "bass" ? "casio-lh" : "casio-rh", true);
      } else if (it.onsetQ > curQ && it.onsetQ <= curQ + 0.65) {
        markCasioKeyCls(it.midi, "casio-next", true);
      }
    }
  }

  function clearLearnBackingTimers() {
    (learnState.backingTimers || []).forEach(function (tid) { clearTimeout(tid); });
    learnState.backingTimers = [];
  }

  function isMidiPlayableOnKbdAtOctave(midi, oct, narrow) {
    var base = oct * 12 + 12;
    if (narrow) {
      var visSpan = webMidi.layout === "oct1" ? 12 : 24;
      return midi >= base && midi <= base + visSpan;
    }
    return INV_KBD_OFFSET[midi - base] !== undefined;
  }

  function autoPickSongHomeOctave(steps) {
    if (!steps || !steps.length) { return; }
    var narrow = typeof window !== "undefined" && window.innerWidth <= 760;
    if (!narrow && !webMidi.kbdEnabled) { return; }
    var allMidis = [];
    for (var s = 0; s < steps.length; s++) {
      var req = steps[s].required;
      for (var r = 0; r < req.length; r++) { allMidis.push(req[r]); }
    }
    if (!allMidis.length) { return; }

    var bestOct = webMidi.baseOctave;
    var bestScore = -1;
    var bestDist = 9999;
    var avgM = allMidis.reduce(function (sum, v) { return sum + v; }, 0) / allMidis.length;
    for (var oct = 1; oct <= 6; oct++) {
      var base = oct * 12 + 12;
      var visHi = base + (webMidi.layout === "oct1" ? 12 : 24);
      var score = 0;
      for (var i = 0; i < allMidis.length; i++) {
        var m = allMidis[i];
        if (isMidiPlayableOnKbdAtOctave(m, oct, narrow)) {
          score += (webMidi.layout === "wide61" || (m >= base && m <= visHi)) ? 10 : 7;
        }
      }
      var dist = Math.abs((base + 10) - avgM) + (oct === 4 ? 0 : 0.35);
      if (score > bestScore || (score === bestScore && dist < bestDist)) {
        bestScore = score;
        bestDist = dist;
        bestOct = oct;
      }
    }
    if (bestOct !== webMidi.baseOctave) {
      webMidi.baseOctave = bestOct;
      renderWebPianoKeys();
    }
  }

  function autoCenterOctaveForTargets(midis) {
    if (!midis || !midis.length) { return; }
    var narrow = typeof window !== "undefined" && window.innerWidth <= 760;
    if (!narrow && !webMidi.kbdEnabled) { return; }
    var allFit = midis.every(function (m) { return isMidiPlayableOnKbdAtOctave(m, webMidi.baseOctave, narrow); });
    if (allFit) { return; }

    var bestOct = webMidi.baseOctave;
    var bestHits = -1;
    var bestDist = 9999;
    var avgM = midis.reduce(function (s, v) { return s + v; }, 0) / midis.length;
    for (var oct = 1; oct <= 6; oct++) {
      var lo = oct * 12 + 12;
      var hits = 0;
      for (var i = 0; i < midis.length; i++) {
        if (isMidiPlayableOnKbdAtOctave(midis[i], oct, narrow)) { hits += 1; }
      }
      var centerDist = Math.abs((lo + 10) - avgM) + Math.abs(oct - webMidi.baseOctave) * 0.5;
      if (hits > bestHits || (hits === bestHits && centerDist < bestDist)) {
        bestHits = hits;
        bestDist = centerDist;
        bestOct = oct;
      }
    }
    if (bestOct !== webMidi.baseOctave) {
      webMidi.baseOctave = bestOct;
      renderWebPianoKeys();
    }
  }

  function compileLessonSteps() {
    var qpb = quartersPerBar(getMsMeter());
    var bars = getMsBars();
    var totalQ = bars * qpb;
    if (learnState.loopBarsSetting === "all") {
      learnState.loopStartBar = -1;
      learnState.loopEndBar = -1;
    } else {
      var span = Math.max(1, Number(learnState.loopBarsSetting) || 2);
      var stBar = learnState.loopStartBar >= 0 ? Math.min(Math.max(0, bars - 1), learnState.loopStartBar) : 0;
      learnState.loopStartBar = stBar;
      learnState.loopEndBar = Math.min(bars, stBar + span);
    }

    var minQ = learnState.loopStartBar >= 0 ? (learnState.loopStartBar * qpb - 0.02) : -0.02;
    var maxQ = learnState.loopEndBar > learnState.loopStartBar ? (learnState.loopEndBar * qpb - 0.01) : (totalQ + 0.02);

    var items = collectGrandStaffClassifiedNotes().filter(function (it) {
      return it.onsetQ >= minQ && it.onsetQ <= maxQ;
    });
    items.sort(function (a, b) { return a.onsetQ - b.onsetQ || a.midi - b.midi; });

    var drumEvents = [];
    var percTr = webMidi.tracks.perc;
    if (percTr && !percTr.mute && Array.isArray(percTr.notes)) {
      percTr.notes.forEach(function (dn) {
        var dq = Number(dn.onset_q);
        if (isFinite(dq) && dq >= minQ && dq <= maxQ) {
          drumEvents.push({ tid: "perc", midi: Number(dn.midi) || 36, onsetQ: dq, durQ: 0.15, velocity: Number(dn.velocity) || 92 });
        }
      });
    }

    var hasAnyTreble = items.some(function (x) { return x.staff === "treble"; });
    var hasAnyBass = items.some(function (x) { return x.staff === "bass"; });
    var clusters = [];
    for (var i = 0; i < items.length; i++) {
      var cur = items[i];
      if (!clusters.length || cur.onsetQ - clusters[clusters.length - 1].onsetQ > 0.055) {
        clusters.push({ onsetQ: cur.onsetQ, items: [cur] });
      } else {
        clusters[clusters.length - 1].items.push(cur);
      }
    }

    var flowTargetRefs = new Set();
    var steps = [];
    var allBacking = drumEvents.slice();

    for (var c = 0; c < clusters.length; c++) {
      var cl = clusters[c];
      var trebleItems = cl.items.filter(function (x) { return x.staff === "treble"; });
      var bassItems = cl.items.filter(function (x) { return x.staff === "bass"; });
      var chosenItems = [];
      var autoItems = [];

      if (learnState.hand === "both") {
        chosenItems = cl.items.slice();
      } else if (learnState.hand === "lh") {
        if (hasAnyBass) {
          chosenItems = bassItems;
          autoItems = trebleItems;
        } else {
          var lowest = cl.items[0];
          chosenItems = [lowest];
          autoItems = cl.items.slice(1);
        }
      } else if (learnState.hand === "melody" && practice && practice.hasTarget()) {
        chosenItems = cl.items.filter(function (x) { return practice.selected(x.trackId); });
        autoItems = cl.items.filter(function (x) { return !practice.selected(x.trackId); });
      } else if (learnState.hand === "melody") {
        var pool = trebleItems.length ? trebleItems : (hasAnyTreble ? [] : cl.items);
        if (pool.length) {
          var topItem = pool[pool.length - 1];
          chosenItems = [topItem];
          autoItems = cl.items.filter(function (x) { return x !== topItem; });
        } else {
          autoItems = cl.items.slice();
        }
      } else {
        /* Default "rh": Right Hand (Treble) */
        if (hasAnyTreble) {
          chosenItems = trebleItems;
          autoItems = bassItems;
        } else {
          chosenItems = cl.items.slice();
        }
      }

      autoItems.forEach(function (ai) {
        allBacking.push({ tid: ai.trackId, midi: ai.midi, onsetQ: ai.onsetQ, durQ: ai.durQ, velocity: ai.velocity });
      });

      if (!chosenItems.length) { continue; }

      var reqMidis = [];
      var rhSet = new Set();
      var lhSet = new Set();
      var maxDurQ = 0.25;
      chosenItems.forEach(function (ci) {
        if (ci.noteRef) { flowTargetRefs.add(ci.noteRef); }
        if (reqMidis.indexOf(ci.midi) < 0) { reqMidis.push(ci.midi); }
        if (ci.staff === "bass") { lhSet.add(ci.midi); } else { rhSet.add(ci.midi); }
        if (ci.durQ > maxDurQ) { maxDurQ = ci.durQ; }
      });
      reqMidis.sort(function (a, b) { return a - b; });

      steps.push({
        onsetQ: cl.onsetQ,
        durQ: maxDurQ,
        required: reqMidis,
        requiredSet: new Set(reqMidis),
        rhSet: rhSet,
        lhSet: lhSet,
        flowResolved: false
      });
    }

    allBacking.sort(function (a, b) { return a.onsetQ - b.onsetQ; });
    learnState.steps = steps;
    learnState.allBackingEvents = allBacking;
    learnState.flowTargetNoteRefs = flowTargetRefs;
    autoPickSongHomeOctave(steps);
    syncLearnLoopUI();
  }

  function syncLearnLoopUI() {
    var prevBtn = dom.byId("ms-learn-loop-prev");
    var nextBtn = dom.byId("ms-learn-loop-next");
    var lbl = dom.byId("ms-learn-loop-label");
    var subOn = learnState.loopStartBar >= 0 && learnState.loopEndBar > learnState.loopStartBar;
    if (prevBtn) { prevBtn.hidden = !subOn; }
    if (nextBtn) { nextBtn.hidden = !subOn; }
    if (lbl) {
      lbl.hidden = !subOn;
      if (subOn) {
        lbl.textContent = "Bars " + (learnState.loopStartBar + 1) + "-" + learnState.loopEndBar;
      }
    }
  }

  function setLearnGradeBadge(text, clsMod) {
    var g = dom.byId("ms-learn-grade");
    if (!g) { return; }
    g.textContent = text;
    g.className = "ms-learn-grade" + (clsMod ? (" " + clsMod) : "");
  }

  function renderLearnPromptHUD(wrongCoachMsg) {
    var box = dom.byId("ms-learn-keycaps");
    var hintEl = dom.byId("ms-learn-next-hint");
    var kicker = document.querySelector(".ms-learn-prompt-kicker");
    var streakEl = dom.byId("ms-learn-streak");
    var progEl = dom.byId("ms-learn-progress");
    var accEl = dom.byId("ms-learn-accuracy");
    if (!box) { return; }

    dom.clear(box);
    var totalSteps = learnState.steps.length;
    var curIdx = Math.min(totalSteps, learnState.stepIdx);
    var attempts = learnState.hits + learnState.misses;
    var accPct = attempts > 0 ? Math.round((learnState.hits / attempts) * 100) : 100;

    if (streakEl) { streakEl.textContent = "Streak: " + learnState.streak; }
    if (progEl) { progEl.textContent = totalSteps > 0 ? ("Step " + Math.min(totalSteps, curIdx + 1) + " / " + totalSteps) : "No notes"; }
    if (accEl) { accEl.textContent = accPct + "%"; }

    if (kicker) {
      kicker.textContent = learnState.mode === "watch" ? "WATCH" : (learnState.mode === "flow" ? "FLOW" : "HIT NOW");
    }

    if (!totalSteps) {
      if (hintEl) {
        hintEl.className = "ms-learn-next-hint";
        hintEl.textContent = "Import sheet music or pick a song from the Songbook above.";
      }
      return;
    }

    var step = learnState.steps[Math.min(totalSteps - 1, learnState.stepIdx)];
    step.required.forEach(function (m) {
      var isBass = step.lhSet.has(m) && !step.rhSet.has(m);
      var isDone = learnState.latchedSet.has(m);
      var chip = dom.make("span", "ms-target-chip" + (isBass ? " lh" : "") + (isDone ? " done" : ""));
      var kCap = kbdLabelForMidi(m);
      if (kCap) {
        chip.appendChild(dom.make("kbd", "ms-target-kbd", kCap));
      }
      var handTag = learnState.hand === "both" ? (isBass ? " LH" : " RH") : "";
      chip.appendChild(dom.make("span", "", midiToName(m) + handTag + (isDone ? " OK" : "")));
      box.appendChild(chip);
    });

    if (hintEl) {
      if (wrongCoachMsg) {
        hintEl.className = "ms-learn-next-hint coach-warn";
        hintEl.textContent = wrongCoachMsg;
      } else {
        hintEl.className = "ms-learn-next-hint";
        var nxt = learnState.steps[learnState.stepIdx + 1];
        if (nxt) {
          var nxtTxt = nxt.required.map(function (nm) {
            var kc = kbdLabelForMidi(nm);
            return midiToName(nm) + (kc ? (" [" + kc + "]") : "");
          }).join(" + ");
          hintEl.textContent = "Next -> " + nxtTxt;
        } else {
          hintEl.textContent = "Final note of pass!";
        }
      }
    }
  }

  function scheduleBackingWindowForWaitStep(fromQ, toQ) {
    clearLearnBackingTimers();
    var ctx = getAudioCtx();
    if (!ctx) { return; }
    var effBpm = Math.max(24, getScoreBpm() * (learnState.speed || 1.0));
    var secPerQ = 60 / effBpm;
    learnState.allBackingEvents.forEach(function (ev) {
      if (ev.onsetQ >= fromQ - 0.055 && ev.onsetQ < toQ - 0.03) {
        var delayQ = Math.max(0, ev.onsetQ - fromQ);
        var delayMs = Math.min(2800, Math.round(delayQ * secPerQ * 1000));
        var durSec = Math.max(0.08, Math.min(3.5, ev.durQ * secPerQ));
        if (delayMs <= 12) {
          playTrackVoice(ev.tid, ev.midi, Math.max(48, Math.round(ev.velocity * 0.86)), undefined, durSec);
        } else {
          var timerId = setTimeout(function () {
            if (!learnState.active || learnState.mode !== "wait") { return; }
            playTrackVoice(ev.tid, ev.midi, Math.max(48, Math.round(ev.velocity * 0.86)), undefined, durSec);
          }, delayMs);
          learnState.backingTimers.push(timerId);
        }
      }
    });
  }

  function positionAtWaitStep(idx, playIntroLeadIn) {
    learnState.latchedSet.clear();
    learnState.stepHadMiss = false;
    if (!learnState.steps.length) {
      syncCasioKeyLights(0);
      renderLearnPromptHUD();
      drawWebPianoRoll(0);
      return;
    }
    learnState.stepIdx = Math.max(0, Math.min(learnState.steps.length - 1, idx));
    var step = learnState.steps[learnState.stepIdx];
    if (playIntroLeadIn && learnState.stepIdx === 0) {
      var startWindowQ = learnState.loopStartBar >= 0 ? (learnState.loopStartBar * quartersPerBar(getMsMeter())) : 0;
      if (step.onsetQ > startWindowQ + 0.06) {
        scheduleBackingWindowForWaitStep(startWindowQ, step.onsetQ);
      }
    }
    autoCenterOctaveForTargets(step.required);
    setWebPlayheadQ(step.onsetQ, { skipDraw: true });
    if (webSheetCtrl && webSheetCtrl.state) { webSheetCtrl.state.focusCurrentMeasure = true; }
    syncCasioKeyLights(step.onsetQ);
    renderLearnPromptHUD();
    drawWebPianoRoll(step.onsetQ);
  }

  function playVictoryChime(stars) {
    var ctx = unlockAudioCtx();
    if (!ctx) { return; }
    var notes = stars >= 3 ? [60, 64, 67, 72, 76] : (stars === 2 ? [60, 64, 67, 72] : [60, 64, 67]);
    var t0 = ctx.currentTime + 0.04;
    for (var i = 0; i < notes.length; i++) {
      playTrackVoice("lead", notes[i], 96 + i * 3, t0 + i * 0.085, i === notes.length - 1 ? 0.55 : 0.22);
    }
  }

  function readSongStarsMap() {
    try {
      var raw = prefRead("elemusic-song-stars-v1", "{}");
      var obj = JSON.parse(raw);
      return (obj && typeof obj === "object") ? obj : {};
    } catch (_e) {
      return {};
    }
  }

  function saveSongStarsRecord(songKey, stars, accPct, bestStreak) {
    if (!songKey) { return; }
    var map = readSongStarsMap();
    var prev = map[songKey] || { stars: 0, bestAcc: 0, bestStreak: 0 };
    map[songKey] = {
      stars: Math.max(prev.stars || 0, stars),
      bestAcc: Math.max(prev.bestAcc || 0, accPct),
      bestStreak: Math.max(prev.bestStreak || 0, bestStreak)
    };
    prefWrite("elemusic-song-stars-v1", JSON.stringify(map));
  }

  function currentSongProgressKey() {
    if (webMidi.activeTemplateId) { return webMidi.activeTemplateId; }
    return safeSlug((dom.byId("ms-title") && dom.byId("ms-title").value) || "imported-score");
  }

  function finishLearnSongPass() {
    clearLearnBackingTimers();
    clearCasioKeyLights();
    var attempts = learnState.hits + learnState.misses;
    var accPct = attempts > 0 ? Math.round((learnState.hits / attempts) * 100) : 100;
    var stars = accPct >= 92 ? 3 : (accPct >= 75 ? 2 : 1);
    var starStr = (stars >= 1 ? "\u2605" : "\u2606") + " " + (stars >= 2 ? "\u2605" : "\u2606") + " " + (stars >= 3 ? "\u2605" : "\u2606");

    saveSongStarsRecord(currentSongProgressKey(), stars, accPct, learnState.bestStreak);
    renderSongbookCards();

    setLearnGradeBadge(stars === 3 ? "3 STARS!" : (stars === 2 ? "GREAT PASS!" : "FINISHED!"), stars >= 2 ? "perfect" : "good");
    var sumBox = dom.byId("ms-learn-summary");
    if (sumBox) {
      sumBox.hidden = false;
      if (dom.byId("ms-learn-stars")) { dom.byId("ms-learn-stars").textContent = starStr; }
      var titleVal = (dom.byId("ms-title") && dom.byId("ms-title").value.trim()) || "Arrangement";
      if (dom.byId("ms-learn-summary-title")) {
        dom.byId("ms-learn-summary-title").textContent = titleVal + " Complete!";
      }
      if (dom.byId("ms-learn-summary-stats")) {
        dom.byId("ms-learn-summary-stats").textContent =
          "Accuracy: " + accPct + "%" + DOT + "Best Streak: " + learnState.bestStreak + DOT + "Score: " + learnState.points + " pts";
      }
    }
    playVictoryChime(stars);
    drawWebPianoRoll();
  }

  function advanceWaitStep(triggeredBacking) {
    var curStep = learnState.steps[learnState.stepIdx];
    var nextStep = learnState.steps[learnState.stepIdx + 1];
    if (triggeredBacking && curStep) {
      var horizonQ = nextStep ? nextStep.onsetQ : (curStep.onsetQ + Math.max(1.0, curStep.durQ + 0.5));
      scheduleBackingWindowForWaitStep(curStep.onsetQ, horizonQ);
    }
    if (learnState.stepIdx + 1 < learnState.steps.length) {
      positionAtWaitStep(learnState.stepIdx + 1, false);
      return;
    }
    if (learnState.loopStartBar >= 0 && learnState.loopEndBar > learnState.loopStartBar) {
      setLearnGradeBadge("LOOP CLEAR!", "perfect");
      positionAtWaitStep(0, true);
      return;
    }
    finishLearnSongPass();
  }

  function flashWrongCasioKey(midi) {
    markCasioKeyCls(midi, "casio-wrong", true);
    if (learnState.wrongFlashTimers.has(midi)) {
      clearTimeout(learnState.wrongFlashTimers.get(midi));
    }
    var tid = setTimeout(function () {
      markCasioKeyCls(midi, "casio-wrong", false);
      learnState.wrongFlashTimers.delete(midi);
    }, 320);
    learnState.wrongFlashTimers.set(midi, tid);
  }

  function handleLearnNoteInput(midi, _velocity, _sourceTag) {
    if (!learnState.active) { return; }
    if (dom.byId("ms-learn-summary") && !dom.byId("ms-learn-summary").hidden) { return; }
    if (!learnState.steps.length) { return; }

    if (learnState.mode === "watch") {
      return;
    }

    if (learnState.mode === "flow") {
      if (!webMidi.playingBack) {
        playWebMidiRec();
        return;
      }
      var curQ = webMidi.playheadQ || 0;
      var matchedIdx = -1;
      var bestDelta = 999;
      for (var i = 0; i < learnState.steps.length; i++) {
        var st = learnState.steps[i];
        if (st.flowResolved) { continue; }
        var dq = Math.abs(curQ - st.onsetQ);
        if (dq <= 0.52 && st.requiredSet.has(midi) && dq < bestDelta) {
          bestDelta = dq;
          matchedIdx = i;
        }
      }
      if (matchedIdx >= 0) {
        var fStep = learnState.steps[matchedIdx];
        learnState.stepIdx = matchedIdx;
        learnState.latchedSet.add(midi);
        var allFlowDone = fStep.required.every(function (m) { return learnState.latchedSet.has(m); });
        if (allFlowDone) {
          fStep.flowResolved = true;
          learnState.latchedSet.clear();
          learnState.hits += 1;
          learnState.streak += 1;
          if (learnState.streak > learnState.bestStreak) { learnState.bestStreak = learnState.streak; }
          var isPerf = bestDelta <= 0.20;
          learnState.points += (isPerf ? 100 : 70) + Math.min(50, learnState.streak * 5);
          setLearnGradeBadge(isPerf ? (learnState.streak >= 5 ? ("PERFECT x" + learnState.streak + "!") : "PERFECT!") : "GOOD!", isPerf ? "perfect" : "good");
          if (matchedIdx + 1 < learnState.steps.length) {
            learnState.stepIdx = matchedIdx + 1;
            autoCenterOctaveForTargets(learnState.steps[learnState.stepIdx].required);
          }
        }
        syncCasioKeyLights(curQ);
        renderLearnPromptHUD();
      } else {
        learnState.misses += 1;
        learnState.streak = 0;
        flashWrongCasioKey(midi);
        setLearnGradeBadge("OFF KEY", "miss");
        renderLearnPromptHUD();
      }
      return;
    }

    /* Stage 2: Wait for Note */
    var step = learnState.steps[learnState.stepIdx];
    if (!step) { return; }

    if (step.requiredSet.has(midi)) {
      learnState.latchedSet.add(midi);
      syncCasioKeyLights(step.onsetQ);
      var completed = step.required.every(function (m) { return learnState.latchedSet.has(m); });
      if (!completed) {
        setLearnGradeBadge("HOLD / NEXT KEY", "good");
        renderLearnPromptHUD();
        drawWebPianoRoll(step.onsetQ);
        return;
      }
      learnState.hits += 1;
      if (!learnState.stepHadMiss) {
        learnState.streak += 1;
        if (learnState.streak > learnState.bestStreak) { learnState.bestStreak = learnState.streak; }
        learnState.points += 100 + Math.min(60, learnState.streak * 5);
        setLearnGradeBadge(learnState.streak >= 5 ? ("STREAK x" + learnState.streak + "!") : "PERFECT!", "perfect");
      } else {
        learnState.points += 50;
        setLearnGradeBadge("GOT IT!", "good");
      }
      advanceWaitStep(true);
      return;
    }

    /* Wrong note in Wait Mode -> coach directionally without advancing! */
    learnState.misses += 1;
    learnState.streak = 0;
    learnState.stepHadMiss = true;
    flashWrongCasioKey(midi);
    setLearnGradeBadge("TRY AGAIN", "miss");

    var nearest = step.required[0];
    var bestGap = Math.abs(nearest - midi);
    for (var r = 1; r < step.required.length; r++) {
      var cand = step.required[r];
      if (!learnState.latchedSet.has(cand) && Math.abs(cand - midi) < bestGap) {
        nearest = cand;
        bestGap = Math.abs(cand - midi);
      }
    }
    var diff = nearest - midi;
    var dirWord = diff > 0 ? "right (higher)" : "left (lower)";
    var kHint = kbdLabelForMidi(nearest);
    var msg = "Hit " + midiToName(midi) + " -> move " + Math.abs(diff) + " half-step" + (Math.abs(diff) === 1 ? "" : "s") + " " + dirWord + " to " + midiToName(nearest) + (kHint ? (" [" + kHint + "]") : "");
    renderLearnPromptHUD(msg);
  }

  function tickLearnRollingProgress(curQ) {
    if (!learnState.steps.length) { return; }
    if (learnState.mode === "watch") {
      var wIdx = 0;
      for (var w = 0; w < learnState.steps.length; w++) {
        if (learnState.steps[w].onsetQ <= curQ + 0.06) { wIdx = w; } else { break; }
      }
      if (wIdx !== learnState.stepIdx) {
        learnState.stepIdx = wIdx;
        autoCenterOctaveForTargets(learnState.steps[wIdx].required);
        renderLearnPromptHUD();
      }
      return;
    }

    /* Arcade Flow: mark steps passed > 0.48q ago as missed and advance target pointer */
    var changed = false;
    for (var i = 0; i < learnState.steps.length; i++) {
      var st = learnState.steps[i];
      if (!st.flowResolved && curQ > st.onsetQ + 0.48) {
        st.flowResolved = true;
        learnState.latchedSet.clear();
        learnState.misses += 1;
        learnState.streak = 0;
        setLearnGradeBadge("MISSED", "miss");
        changed = true;
      }
    }
    for (var j = 0; j < learnState.steps.length; j++) {
      if (!learnState.steps[j].flowResolved) {
        if (learnState.stepIdx !== j) {
          learnState.stepIdx = j;
          autoCenterOctaveForTargets(learnState.steps[j].required);
          changed = true;
        }
        break;
      }
    }
    if (changed) { renderLearnPromptHUD(); }
  }

  function resetFlowStepMarkersForLoop() {
    learnState.latchedSet.clear();
    learnState.stepIdx = 0;
    for (var i = 0; i < learnState.steps.length; i++) {
      learnState.steps[i].flowResolved = false;
    }
    if (learnState.steps.length) {
      autoCenterOctaveForTargets(learnState.steps[0].required);
    }
    renderLearnPromptHUD();
  }

  function skipCurrentLearnStep() {
    if (!learnState.active || !learnState.steps.length) { return; }
    if (learnState.mode !== "wait") { return; }
    var step = learnState.steps[learnState.stepIdx];
    if (!step) { return; }
    unlockAudioCtx();
    step.required.forEach(function (m) {
      playTrackVoice("lead", m, 94, undefined, Math.max(0.18, Math.min(0.8, step.durQ * (60 / getScoreBpm()))));
    });
    setLearnGradeBadge("SKIPPED", "");
    advanceWaitStep(true);
  }

  function restartLearnPass() {
    if (!learnState.active) { return; }
    stopWebMidiPlaybackOnly();
    if (dom.byId("ms-learn-summary")) { dom.byId("ms-learn-summary").hidden = true; }
    learnState.hits = 0;
    learnState.misses = 0;
    learnState.streak = 0;
    learnState.bestStreak = 0;
    learnState.points = 0;
    learnState.stepIdx = 0;
    learnState.latchedSet.clear();
    compileLessonSteps();
    setLearnGradeBadge("READY", "");

    if (learnState.mode === "watch" || learnState.mode === "flow") {
      resetFlowStepMarkersForLoop();
      var qpb = quartersPerBar(getMsMeter());
      var startQ = learnState.loopStartBar >= 0 ? (learnState.loopStartBar * qpb) : 0;
      setWebPlayheadQ(startQ, { skipDraw: true });
      playWebMidiRec();
    } else {
      positionAtWaitStep(0, true);
    }
  }

  function setLearnStageMode(nextMode) {
    learnState.mode = nextMode || "wait";
    document.querySelectorAll(".ms-learn-mode-btn").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-learn-mode") === learnState.mode);
    });
    if (dom.byId("ms-learn-skip-btn")) {
      dom.byId("ms-learn-skip-btn").disabled = (learnState.mode !== "wait");
    }
    if (learnState.active) {
      restartLearnPass();
    }
  }

  function enterLearnMode(initialMode) {
    if (webMidi.recording) { stopWebMidiRec(); }
    if (webMidi.vocalRecording) { stopVocalMicCapture(); }
    stopWebMidiPlaybackOnly();
    unlockAudioCtx();

    var opening = !learnState.active;
    if (opening) {
      learnState.prevLayout = webMidi.layout;
      learnState.prevViewKind = (webSheetCtrl && webSheetCtrl.state && webSheetCtrl.state.viewKind) || "roll";
    }
    learnState.active = true;
    if (initialMode) { learnState.mode = initialMode; }

    switchMsDeck("keys", true);
    if (!learnState.prevViewKind || learnState.prevViewKind === "roll") {
      setWebMsViewKind("sheet");
    }
    if (typeof window !== "undefined" && window.innerWidth > 760 && webMidi.layout !== "wide61") {
      webMidi.layout = "wide61";
      renderWebPianoKeys();
    }

    if (dom.byId("ms-learn-bar")) { dom.byId("ms-learn-bar").hidden = false; }
    if (dom.byId("ms-learn-toggle-btn")) {
      dom.byId("ms-learn-toggle-btn").classList.add("on");
      dom.byId("ms-learn-toggle-btn").setAttribute("aria-pressed", "true");
      dom.byId("ms-learn-toggle-btn").textContent = "Learn Mode: On";
    }
    document.querySelectorAll(".ms-learn-mode-btn").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-learn-mode") === learnState.mode);
    });
    if (dom.byId("ms-learn-skip-btn")) {
      dom.byId("ms-learn-skip-btn").disabled = (learnState.mode !== "wait");
    }
    restartLearnPass();
    // A lesson can be opened from the songbook or a deep link far above the piano.
    if (opening) {
      dom.byId("ms-learn-prompt").scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  function exitLearnMode() {
    if (!learnState.active) { return; }
    stopWebMidiPlaybackOnly();
    clearLearnBackingTimers();
    learnState.active = false;
    learnState.latchedSet.clear();
    clearCasioKeyLights();
    if (dom.byId("ms-learn-bar")) { dom.byId("ms-learn-bar").hidden = true; }
    if (dom.byId("ms-learn-summary")) { dom.byId("ms-learn-summary").hidden = true; }
    if (dom.byId("ms-learn-toggle-btn")) {
      dom.byId("ms-learn-toggle-btn").classList.remove("on");
      dom.byId("ms-learn-toggle-btn").setAttribute("aria-pressed", "false");
      dom.byId("ms-learn-toggle-btn").textContent = "Learn to Play";
    }
    drawWebPianoRoll();
  }

  function renderSongbookCards() {
    var grid = dom.byId("ms-songbook-grid");
    if (!grid) { return; }
    dom.clear(grid);
    var starsMap = readSongStarsMap();
    var list = learnState.songbookCatalog || [];
    var filt = learnState.songbookFilter || "all";

    list.forEach(function (tpl) {
      var diff = String(tpl.difficulty || "medium").toLowerCase();
      if (filt !== "all" && diff !== filt) { return; }

      var card = dom.make("div", "ms-song-card" + (webMidi.activeTemplateId === tpl.id ? " active" : ""));
      card.setAttribute("role", "listitem");
      card.setAttribute("data-song-id", tpl.id);

      var top = dom.make("div", "ms-song-card-top");
      var textWrap = dom.make("div", "");
      textWrap.appendChild(dom.make("div", "ms-song-title", tpl.title));
      textWrap.appendChild(dom.make("div", "ms-song-meta", tpl.category + DOT + tpl.key + " " + DOT + tpl.meter + " " + DOT + tpl.bpm + " BPM"));
      top.appendChild(textWrap);
      top.appendChild(dom.make("span", "ms-diff-badge " + diff, tpl.difficulty_badge || "Medium"));
      card.appendChild(top);

      var foot = dom.make("div", "ms-song-card-foot");
      var rec = starsMap[tpl.id];
      var sCount = rec ? (rec.stars || 0) : 0;
      var starTxt = sCount > 0
        ? ((sCount >= 1 ? "\u2605" : "\u2606") + (sCount >= 2 ? "\u2605" : "\u2606") + (sCount >= 3 ? "\u2605" : "\u2606") + " " + (rec.bestAcc || 100) + "%")
        : "\u2606\u2606\u2606 Ready";
      foot.appendChild(dom.make("span", "ms-song-stars", starTxt));

      var btns = dom.make("div", "ms-song-btns");
      var watchBtn = dom.make("button", "oct-pill", "Watch");
      watchBtn.setAttribute("type", "button");
      watchBtn.addEventListener("click", function () {
        unlockAudioCtx();
        if (dom.byId("ms-template-select")) { dom.byId("ms-template-select").value = tpl.id; }
        loadTemplateById(tpl.id, { silent: true }).then(function () {
          toggleSongbookDrawer(false);
          enterLearnMode("watch");
        });
      });

      var learnBtn = dom.make("button", "oct-pill ms-learn-cta-pill", "Learn");
      learnBtn.setAttribute("type", "button");
      learnBtn.addEventListener("click", function () {
        unlockAudioCtx();
        if (dom.byId("ms-template-select")) { dom.byId("ms-template-select").value = tpl.id; }
        loadTemplateById(tpl.id, { silent: true }).then(function () {
          toggleSongbookDrawer(false);
          enterLearnMode("wait");
        });
      });

      btns.appendChild(watchBtn);
      btns.appendChild(learnBtn);
      foot.appendChild(btns);
      card.appendChild(foot);
      grid.appendChild(card);
    });
  }

  function ensureSongbookLoaded() {
    if (learnState.songbookCatalog && learnState.songbookCatalog.length) {
      renderSongbookCards();
      return;
    }
    fetch(classroom || resolveApiBase() ? "/static/templates/catalog.json" : apiUrl("/api/templates"))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data && data.ok && Array.isArray(data.templates)) {
          learnState.songbookCatalog = data.templates;
          renderSongbookCards();
        }
      })
      .catch(function () {});
  }

  function toggleSongbookDrawer(forceOpen) {
    var drawer = dom.byId("ms-songbook-drawer");
    var btn = dom.byId("ms-songbook-btn");
    if (!drawer) { return; }
    var nextOpen = forceOpen !== undefined ? Boolean(forceOpen) : drawer.hidden;
    drawer.hidden = !nextOpen;
    if (btn) {
      btn.classList.toggle("on", nextOpen);
      btn.setAttribute("aria-expanded", String(nextOpen));
    }
    if (nextOpen) {
      ensureSongbookLoaded();
      if (academyEditor) drawer.scrollIntoView({block: "start", behavior: "instant"});
    }
  }

  /* ---- Deterministic YIN Microphone Melody Capture (Zero AI) ---- */

  function drawVocalMicCanvas(buf) {
    var c = dom.byId("ms-vocal-canvas");
    if (!c || !c.getContext) { return; }
    var g = c.getContext("2d");
    var light = darkScreen && lightInstruments();
    var w = c.width || 520, h = c.height || 68;
    g.fillStyle = light ? "#edf8f3" : "#06080b";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = light ? "#8eb3a9" : "#1d2732";
    g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke();
    if (!buf || !buf.length) { return; }
    g.strokeStyle = light ? "#096a59" : "#8fc1b5";
    g.lineWidth = 1.4;
    g.beginPath();
    var step = Math.max(1, Math.floor(buf.length / w));
    for (var x = 0; x < w; x++) {
      var v = buf[Math.min(buf.length - 1, x * step)] || 0;
      var y = (0.5 - v * 0.45) * h;
      if (x === 0) { g.moveTo(x, y); } else { g.lineTo(x, y); }
    }
    g.stroke();
  }

  function stopVocalMicCapture() {
    if (!webMidi.vocalRecording) { return; }
    webMidi.vocalRecording = false;
    if (webMidi.vocalRafId && window.cancelAnimationFrame) { window.cancelAnimationFrame(webMidi.vocalRafId); }
    if (webMidi.vocalOpenNote && webAudioCtx) {
      var secPerQ = 60 / getMsBpm();
      var durQ = Math.max(0.125, (webAudioCtx.currentTime - webMidi.vocalOpenNote.startedSec) / secPerQ);
      webMidi.tracks.vocal.notes.push({
        midi: webMidi.vocalOpenNote.midi, rawVel: 96, velocity: 96,
        rawOnsetQ: webMidi.vocalOpenNote.onsetQ, rawDurQ: durQ,
        onset_q: webMidi.vocalOpenNote.onsetQ, dur_q: durQ
      });
      webMidi.vocalOpenNote = null;
    }
    if (webMidi.vocalStream) {
      webMidi.vocalStream.getTracks().forEach(function (t) { try { t.stop(); } catch (_e) {} });
      webMidi.vocalStream = null;
    }
    stopWebMidiPlaybackOnly();
    recomputeTrackQuantize("vocal");
    markMidiDraftChanged();
    if (dom.byId("ms-vocal-rec-btn")) { dom.byId("ms-vocal-rec-btn").disabled = false; }
    if (dom.byId("ms-vocal-stop-btn")) { dom.byId("ms-vocal-stop-btn").disabled = true; }
    if (dom.byId("ms-vocal-badge")) {
      dom.byId("ms-vocal-badge").textContent = "Captured " + webMidi.tracks.vocal.notes.length + " vocal MIDI notes";
      dom.byId("ms-vocal-badge").className = "rec-badge on";
    }
    renderTrackRack();
    syncWebMidiReadout(null);
    updateConditioningPreview();
    drawWebPianoRoll();
  }

  function startVocalMicCapture() {
    if (webMidi.vocalRecording) { return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showStatusBanner("Microphone input is not available in this browser.", { warn: true });
      return;
    }
    if (webMidi.recording) { stopWebMidiRec(); }
    if (webMidi.playingBack) { stopWebMidiPlaybackOnly(); }
    var ctx = unlockAudioCtx();
    if (!ctx) { return; }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      pushUndoSnapshot();
      webMidi.transportBpm = getMsBpm();
      var qpb = quartersPerBar(getMsMeter());
      var totalQ = Math.max(qpb, getMsBars() * qpb);
      var startQ = webMidi.vocalPunchIn ? Math.min(totalQ - 0.125, Math.max(0, webMidi.playheadQ || 0)) : 0;
      if (!webMidi.vocalPunchIn) { webMidi.tracks.vocal.notes = []; }
      else { webMidi.tracks.vocal.notes = webMidi.tracks.vocal.notes.filter(function (n) { return n.onset_q < startQ - 0.02; }); }

      var src = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      var pcm = new Float32Array(analyser.fftSize);
      var recStartSec = ctx.currentTime + 0.05;
      var vocalSchedCursorQ = startQ;
      webMidi.vocalStream = stream;
      webMidi.vocalAnalyser = analyser;
      webMidi.vocalRecording = true;
      webMidi.vocalOpenNote = null;

      if (dom.byId("ms-vocal-rec-btn")) { dom.byId("ms-vocal-rec-btn").disabled = true; }
      if (dom.byId("ms-vocal-stop-btn")) { dom.byId("ms-vocal-stop-btn").disabled = false; }
      if (dom.byId("ms-vocal-badge")) {
        dom.byId("ms-vocal-badge").textContent = "Listening (Sing or hum)...";
        dom.byId("ms-vocal-badge").className = "rec-badge rec";
      }
      syncWebMidiReadout(null);

      var initLookQ = 0.35 / (60 / getMsBpm());
      pumpWebArrangementWindow(ctx, recStartSec, startQ, startQ, Math.min(totalQ, startQ + initLookQ), "vocal");
      vocalSchedCursorQ = Math.min(totalQ, startQ + initLookQ);

      function pollMic() {
        if (!webMidi.vocalRecording || !webAudioCtx) { return; }
        analyser.getFloatTimeDomainData(pcm);
        drawVocalMicCanvas(pcm);
        var det = detectPitchHz(pcm, webAudioCtx.sampleRate || 48000);
        var secPerQ = 60 / getMsBpm();
        var liveTotalQ = Math.max(qpb, getMsBars() * qpb);
        var curQ = startQ + Math.max(0, (webAudioCtx.currentTime - recStartSec) / secPerQ);
        if (curQ >= liveTotalQ) {
          stopVocalMicCapture();
          return;
        }
        var horizonQ = Math.min(liveTotalQ, curQ + 0.35 / secPerQ);
        if (horizonQ > vocalSchedCursorQ) {
          pumpWebArrangementWindow(webAudioCtx, recStartSec, startQ, vocalSchedCursorQ, horizonQ, "vocal");
          vocalSchedCursorQ = horizonQ;
        }
        webMidi.playheadQ = curQ;
        ensureWebPlayheadVisible(curQ);
        if (dom.byId("web-midi-timer")) { dom.byId("web-midi-timer").textContent = formatRecClock(curQ * secPerQ); }

        if (det.hz >= 80 && det.hz <= 980 && det.aperiodicity < 0.24) {
          var midi = Math.max(36, Math.min(88, Math.round(det.midiFloat)));
          if (dom.byId("ms-vocal-pitch-readout")) {
            dom.byId("ms-vocal-pitch-readout").textContent = "Pitch: " + midiToName(midi);
          }
          if (!webMidi.vocalOpenNote) {
            webMidi.vocalOpenNote = { midi: midi, onsetQ: curQ, startedSec: webAudioCtx.currentTime };
          } else if (Math.abs(midi - webMidi.vocalOpenNote.midi) >= 1) {
            var durPrev = Math.max(0.125, (webAudioCtx.currentTime - webMidi.vocalOpenNote.startedSec) / secPerQ);
            if (durPrev >= 0.14) {
              webMidi.tracks.vocal.notes.push({
                midi: webMidi.vocalOpenNote.midi, rawVel: 96, velocity: 96,
                rawOnsetQ: webMidi.vocalOpenNote.onsetQ, rawDurQ: durPrev,
                onset_q: webMidi.vocalOpenNote.onsetQ, dur_q: durPrev
              });
            }
            webMidi.vocalOpenNote = { midi: midi, onsetQ: curQ, startedSec: webAudioCtx.currentTime };
          }
        } else if (webMidi.vocalOpenNote) {
          var durEnd = Math.max(0.125, (webAudioCtx.currentTime - webMidi.vocalOpenNote.startedSec) / secPerQ);
          if (durEnd >= 0.14) {
            webMidi.tracks.vocal.notes.push({
              midi: webMidi.vocalOpenNote.midi, rawVel: 96, velocity: 96,
              rawOnsetQ: webMidi.vocalOpenNote.onsetQ, rawDurQ: durEnd,
              onset_q: webMidi.vocalOpenNote.onsetQ, dur_q: durEnd
            });
          }
          webMidi.vocalOpenNote = null;
        }
        drawWebPianoRoll(curQ);
        webMidi.vocalRafId = raf(pollMic);
      }
      webMidi.vocalRafId = raf(pollMic);
    }).catch(function () {
      showStatusBanner("Microphone permission was declined.", { warn: true });
    });
  }

  /* ---- Hardware USB / Bluetooth Web MIDI Controller Support ---- */

  function releaseSustainedWebMidiNotes() {
    if (!webMidi.sustainedNotes || !webMidi.sustainedNotes.size) { return; }
    var batchPedal = { undoPushed: false, dirtyTracks: new Set() };
    var keepSustained = [];
    webMidi.sustainedNotes.forEach(function (vk) {
      var parts = vk.split(":");
      var tid = parts[0];
      var m = Number(parts[1]);
      if (isWebNotePhysicallyHeld(tid, m)) { keepSustained.push(vk); }
      else { rawWebNoteOff(m, false, tid, batchPedal); }
    });
    webMidi.sustainedNotes.clear();
    keepSustained.forEach(function (vk) { webMidi.sustainedNotes.add(vk); });
    if (batchPedal.dirtyTracks.size > 0) {
      batchPedal.dirtyTracks.forEach(recomputeTrackQuantize);
      renderTrackRack();
      updateConditioningPreview();
      syncWebMidiReadout(null);
    }
    drawWebPianoRoll();
  }

  function parseMidiPacketMessages(u8, portState) {
    var out = [];
    if (!u8 || !u8.length) { return out; }
    var stState = portState || { runningStatus: 0 };
    var i = 0;
    while (i < u8.length) {
      var b = u8[i] & 0xff;
      if (b >= 0xf8) { out.push({ realtime: b }); i += 1; continue; }
      if (b >= 0xf0) {
        stState.runningStatus = 0;
        if (b === 0xf0) { while (i < u8.length && (u8[i] & 0xff) !== 0xf7) { i += 1; } i += 1; }
        else if (b === 0xf1 || b === 0xf3) { i += 2; }
        else if (b === 0xf2) { i += 3; }
        else { i += 1; }
        continue;
      }
      var status = 0;
      if (b >= 0x80) { status = b; stState.runningStatus = b; i += 1; }
      else if (stState.runningStatus >= 0x80) { status = stState.runningStatus; }
      else { i += 1; continue; }
      var hi = status & 0xf0, ch = status & 0x0f;
      if (hi === 0xc0 || hi === 0xd0) {
        if (i >= u8.length) { break; }
        out.push({ cmd: hi, ch: ch, d1: u8[i++] & 0x7f, d2: 0 });
      } else {
        while (i < u8.length && (u8[i] & 0xff) >= 0xf8) { out.push({ realtime: u8[i++] & 0xff }); }
        if (i >= u8.length || (u8[i] & 0xff) >= 0x80) { continue; }
        var d1 = u8[i++] & 0x7f;
        while (i < u8.length && (u8[i] & 0xff) >= 0xf8) { out.push({ realtime: u8[i++] & 0xff }); }
        if (i >= u8.length || (u8[i] & 0xff) >= 0x80) { continue; }
        out.push({ cmd: hi, ch: ch, d1: d1, d2: u8[i++] & 0x7f });
      }
    }
    return out;
  }

  function bindHardwareMidi(event) {
    if (event && event.port && event.port.type === "input" && event.port.state === "disconnected") {
      flushActiveWebMidiNotes();
      silenceAllWebMidiVoices();
    }
    if (!webMidi.midiAccess) { return; }
    var sel = dom.byId("ms-midi-in");
    var prevVal = (sel && sel.value) || "all";
    if (sel) {
      dom.clear(sel);
      var allOpt = dom.make("option", "", "All MIDI Controllers");
      allOpt.value = "all";
      sel.appendChild(allOpt);
    }

    var count = 0;
    webMidi.midiAccess.inputs.forEach(function (input) {
      count += 1;
      if (sel) {
        var o = dom.make("option", "", input.name || ("MIDI Device " + count));
        o.value = input.id;
        sel.appendChild(o);
      }
      var portState = { runningStatus: 0 };
      input.onmidimessage = function (ev) {
        var chosenIn = (dom.byId("ms-midi-in") && dom.byId("ms-midi-in").value) || "all";
        if (chosenIn !== "all" && input.id !== chosenIn) { return; }
        var msgs = parseMidiPacketMessages(ev && ev.data, portState);
        for (var mi = 0; mi < msgs.length; mi++) {
          var m = msgs[mi];
          if (m.realtime !== undefined) {
            var clockCfg = (dom.byId("ms-midi-clock") && dom.byId("ms-midi-clock").value) || "internal";
            if (clockCfg !== "auto") { continue; }
            if (m.realtime === 0xf8) {
              var nowMs = ev.timeStamp || Date.now();
              if (webMidi.extClockLastMs > 0) {
                var dt = nowMs - webMidi.extClockLastMs;
                if (dt >= 11 && dt <= 62) {
                  webMidi.extClockDeltaMs = webMidi.extClockDeltaMs > 0 ? (webMidi.extClockDeltaMs * 0.88 + dt * 0.12) : dt;
                  webMidi.extClockTickCount += 1;
                  if (webMidi.extClockTickCount >= 48 && webMidi.extClockTickCount % 24 === 0) {
                    var estBpm = Math.max(45, Math.min(200, Math.round(60000 / (webMidi.extClockDeltaMs * 24))));
                    if (dom.byId("web-midi-bpm")) { dom.byId("web-midi-bpm").value = String(estBpm); }
                    reanchorLiveTransportBpm(estBpm);
                    updateConditioningPreview();
                  }
                }
              }
              webMidi.extClockLastMs = nowMs;
            } else if (m.realtime === 0xfa || m.realtime === 0xfb) {
              if (!webMidi.playingBack && !webMidi.recording) { playWebMidiRec(); }
            } else if (m.realtime === 0xfc) {
              if (webMidi.playingBack) { stopWebMidiPlaybackOnly(); }
            }
            continue;
          }

          var cmd = m.cmd, ch = m.ch, note = m.d1, vel = m.d2;
          if (cmd === 0x90 && vel > 0) {
            unlockAudioCtx();
            var targetTid = resolveIncomingTargetTrack(note, ch);
            webNoteOn(note, vel, targetTid, "hw_" + input.id + "_" + ch + "_" + note);
          } else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) {
            var offTid = resolveIncomingTargetTrack(note, ch);
            webNoteOff(note, false, offTid, "hw_" + input.id + "_" + ch + "_" + note);
          } else if (cmd === 0xb0) {
            if (note === 64) {
              webMidi.sustainDown = vel >= 64;
              if (dom.byId("web-midi-sustain")) {
                dom.byId("web-midi-sustain").classList.toggle("on", webMidi.sustainDown);
                dom.byId("web-midi-sustain").setAttribute("aria-pressed", String(webMidi.sustainDown));
                dom.byId("web-midi-sustain").textContent = "Sustain: " + (webMidi.sustainDown ? "On" : "Off");
              }
              if (!webMidi.sustainDown) { releaseSustainedWebMidiNotes(); }
            } else if (note === 120 || note === 123) {
              flushActiveWebMidiNotes();
              silenceAllWebMidiVoices();
              drawWebPianoRoll();
            } else if (note === 1) {
              webMidi.modWheel = vel / 127;
              updateActiveWebSynthVoicesLive();
              drawWebWheelsCanvas();
            } else if (note === 74) {
              var trCut = getTrack(resolveIncomingTargetTrack(60, ch));
              if (trCut && trCut.synth) {
                trCut.synth.cutoff = Math.round((vel / 127) * 100);
                trCut.synth.macro = "custom";
                if (trCut === getTrack(webMidi.armedTrack)) { syncWebSynthStripUI(trCut); }
                updateActiveWebSynthVoicesLive();
              }
            }
          } else if (cmd === 0xe0) {
            webMidi.pitchBendSemis = ((((vel << 7) | note) - 8192) / 8192) * 2.0;
            updateActiveWebSynthVoicesLive();
            drawWebWheelsCanvas();
          }
        }
      };
    });

    if (sel && Array.prototype.some.call(sel.children || [], function (o) { return o.value === prevVal; })) {
      sel.value = prevVal;
    }
    var usbBtn = dom.byId("web-midi-usb");
    if (usbBtn) {
      usbBtn.textContent = count > 0 ? (count + " MIDI Device" + (count > 1 ? "s" : "") + " Live") : "Connect MIDI";
      usbBtn.classList.toggle("on", count > 0);
    }
  }

  function connectWebMidiControllers(showFeedback) {
    if (!navigator.requestMIDIAccess) {
      if (showFeedback) {
        showStatusBanner("Web MIDI requires Chrome, Edge, Opera, or a compatible desktop browser. You can still play with your computer keyboard or import .mid/.midi files.", { warn: true });
      }
      return;
    }
    navigator.requestMIDIAccess({ sysex: false }).then(function (access) {
      webMidi.midiAccess = access;
      bindHardwareMidi();
      access.onstatechange = bindHardwareMidi;
      if (showFeedback) {
        var cnt = access.inputs ? access.inputs.size : 0;
        showStatusBanner(
          cnt > 0
            ? ("Connected " + cnt + " hardware MIDI controller" + (cnt > 1 ? "s" : "") + ". Play keys, sustain pedal, pitch bend, or mod wheel.")
            : "Web MIDI ready. Plug in any USB or Bluetooth MIDI keyboard and it will connect automatically.",
          { autoHideMs: 5000 }
        );
      }
    }).catch(function () {
      if (showFeedback) { showStatusBanner("Browser Web MIDI permission was denied.", { warn: true }); }
    });
  }

  /* ---- Serialization, Client Format-1 SMF Exporter/Parser & Backend Import/Export ---- */

  function normalizeWebKeyCode(rawKey) {
    var k = String(rawKey || "").trim();
    if (!k || k === "auto") { return "auto"; }
    if (k === "pent") { return "pent"; }
    var aliases = { Gb: "F#", "C#": "Db", Abm: "G#m", "D#m": "Ebm", "A#m": "Bbm", Cb: "B" };
    if (aliases[k]) { k = aliases[k]; }
    var m = k.match(/^([A-G][#b]?)\s*(major|maj|minor|min|m)?$/i);
    if (m) {
      var root = m[1].charAt(0).toUpperCase() + m[1].slice(1);
      var qual = (m[2] || "").toLowerCase();
      var code = (qual === "minor" || qual === "min" || qual === "m") ? (root + "m") : root;
      return aliases[code] || code;
    }
    return k;
  }

  function serializeNoteItem(n) {
    var out = {
      midi: n.midi, pitch: n.midi,
      onset_q: n.onset_q, start_q: n.onset_q,
      dur_q: n.dur_q,
      velocity: n.velocity || 96, vel: n.velocity || 96
    };
    if (n.staffOverride) { out.staffOverride = n.staffOverride; }
    if (n.accPref) { out.accPref = n.accPref; }
    if (n.voice) { out.voice = n.voice; }
    if (n.articulation) { out.articulation = n.articulation; }
    if (n.fromStepGrid) { out.fromStepGrid = true; }
    if (n.fromGrid === true) { out.fromGrid = true; }
    if (n.sheetExplicitDur) { out.sheetExplicitDur = true; }
    return out;
  }

  function printedPickup() {
    var p = webMidi.practicePickup;
    if (!webMidi.practice || !p || p.meter !== getMsMeter()) return null;
    var q = quartersPerBar(p.meter);
    if (!Number.isInteger(p.bars) || p.bars < 1 || p.bars >= 512 ||
        !Number.isFinite(p.quarters) || p.quarters <= 0 || p.quarters >= q ||
        !Number.isFinite(p.end) || p.end <= p.quarters + (p.bars-1)*q ||
        p.end > p.quarters + p.bars*q + 1e-6 || Math.ceil(p.end/q) !== getMsBars()) return null;
    if (allTrackIds().some(id => webMidi.tracks[id].notes.some(n => n.onset_q+n.dur_q > p.end+.000002))) return null;
    return {meter:p.meter, quarters:p.quarters, bars:p.bars, end:p.end};
  }

  function serializeWebMidiSession() {
    recomputeAllQuantizedNotes();
    var bpm = (practice && practice.running() ? getScoreBpm() : getMsBpm());
    var meter = getMsMeter();
    var bars = getMsBars();
    var rawKeyVal = (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto";
    var resolvedKeyCode = rawKeyVal === "pent"
      ? "pent"
      : (rawKeyVal === "auto" ? detectWebMidiKeyCode() : normalizeWebKeyCode(rawKeyVal));
    if (!KEY_FULL_NAME[resolvedKeyCode]) { resolvedKeyCode = "C"; }
    var title = (dom.byId("ms-title") && dom.byId("ms-title").value.trim()) || "Studio Arrangement";
    var composer = (dom.byId("ms-composer") && dom.byId("ms-composer").value.trim()) || "";
    var tempoMarking = (dom.byId("ms-tempo-marking") && dom.byId("ms-tempo-marking").value) || "auto";

    var sectionsArr = Object.keys(webMidi.sections)
      .map(function (b) { return { bar: Number(b), label: webMidi.sections[b] }; })
      .sort(function (a, c) { return a.bar - c.bar; });
    var chordOvArr = Object.keys(webMidi.chordOverrides)
      .map(function (b) { return { bar: Number(b), beat_q: 0, symbol: webMidi.chordOverrides[b] }; })
      .concat((webMidi.subBarChords || []).slice())
      .sort(function (a, c) { return a.bar - c.bar || (a.beat_q || 0) - (c.beat_q || 0); });

    var soloActive = allTrackIds().some(function (id) { return webMidi.tracks[id].solo; });
    var tracksPayload = {};
    CORE_TRACK_DEFS.forEach(function (d) {
      var tr = webMidi.tracks[d.id];
      var vol = tr.volume !== undefined ? Number(tr.volume) : 1;
      var entry = {
        display_name: tr.displayName || undefined,
        source_label: tr.source_label || undefined, practice_group: tr.practice_group || undefined,
        patch: tr.patch,
        preset: tr.patch,
        volume: vol,
        pan: tr.pan !== undefined ? Number(tr.pan) : 0,
        active: !Boolean(tr.mute || vol <= 0.001 || (soloActive && !tr.solo)),
        muted: Boolean(tr.mute),
        solo: Boolean(tr.solo),
        synth: tr.synth ? Object.assign({}, tr.synth) : undefined,
        notes: (tr.notes || []).map(serializeNoteItem)
      };
      if (d.id === "perc") {
        entry.pattern = JSON.parse(JSON.stringify(webMidi.stepGrid));
      }
      tracksPayload[d.id] = entry;
    });

    var customPartsPayload = webMidi.customPartIds.map(function (cid) {
      var tr = webMidi.tracks[cid];
      var vol = tr.volume !== undefined ? Number(tr.volume) : 0.95;
      return {
        id: tr.id, name: tr.name, role: tr.role || "counter",
        source_label: tr.source_label || undefined, practice_group: tr.practice_group || undefined,
        patch: tr.patch, preset: tr.patch, volume: vol,
        pan: tr.pan !== undefined ? Number(tr.pan) : 0,
        active: !Boolean(tr.mute || vol <= 0.001 || (soloActive && !tr.solo)),
        muted: Boolean(tr.mute),
        solo: Boolean(tr.solo),
        synth: tr.synth ? Object.assign({}, tr.synth) : undefined,
        notes: (tr.notes || []).map(serializeNoteItem)
      };
    });

    return {
      schema: "elemusic-midi-studio/1",
      practice_pickup: printedPickup() || undefined,
      practice: webMidi.practice || undefined, practice_ppq: webMidi.practice ? webMidi.practicePpq : undefined,
      title: title,
      composer: composer,
      tempo_marking: tempoMarking,
      bpm: bpm,
      meter: meter,
      key: resolvedKeyCode,
      key_code: resolvedKeyCode,
      bars: bars,
      quantize: {
        grid: (dom.byId("ms-q-grid") && dom.byId("ms-q-grid").value) || "16",
        strength: Number((dom.byId("ms-q-strength") && dom.byId("ms-q-strength").value) || 100),
        swing: Number((dom.byId("ms-swing") && dom.byId("ms-swing").value) || 50),
        legato_lead: Boolean(dom.byId("ms-legato-btn") && dom.byId("ms-legato-btn").classList.contains("on")),
        humanize: Boolean(dom.byId("ms-humanize-btn") && dom.byId("ms-humanize-btn").classList.contains("on"))
      },
      sections: sectionsArr.length ? sectionsArr : [{ bar: 0, label: "verse" }],
      chord_overrides: chordOvArr,
      vocal_meta: { lyrics: (dom.byId("ms-vocal-lyrics") && dom.byId("ms-vocal-lyrics").value) || "" },
      tracks: tracksPayload,
      custom_parts: customPartsPayload
    };
  }

  function chordSymbolToBackingMidis(sym) {
    var m = String(sym || "").trim().match(/^([A-G])([#b]?)(.*)$/);
    if (!m) { return null; }
    var baseMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    var pc = (baseMap[m[1]] + (m[2] === "#" ? 1 : (m[2] === "b" ? 11 : 0))) % 12;
    var rest = m[3].split("/")[0].toLowerCase();
    var iv = [0, 4, 7];
    if (rest.indexOf("m7b5") === 0 || rest.indexOf("dim") === 0) { iv = [0, 3, 6]; }
    else if (rest.indexOf("maj7") === 0) { iv = [0, 4, 7, 11]; }
    else if (rest.indexOf("m7") === 0) { iv = [0, 3, 7, 10]; }
    else if (rest.indexOf("m") === 0 && rest.indexOf("maj") !== 0) { iv = [0, 3, 7]; }
    else if (rest.indexOf("7") >= 0) { iv = [0, 4, 7, 10]; }
    else if (rest.indexOf("sus4") >= 0) { iv = [0, 5, 7]; }
    else if (rest.indexOf("5") === 0) { iv = [0, 7, 12]; }
    return {
      bassMidi: 36 + pc,
      chordMidis: iv.map(function (x) { return 48 + pc + x; })
    };
  }

  // Both explicit excerpt downloads and a shortened Bars control use a detached
  // copy. Work in integer MIDI ticks so a short note at a boundary cannot spill.
  function selectedMidiRange(first, last, session) {
    var excerpt = first === undefined;
    if (excerpt) {
      first = dom.byId("ms-range-from").valueAsNumber;
      last = dom.byId("ms-range-to").valueAsNumber;
      if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > 512) return null;
    }
    var sess = session || serializeWebMidiSession();
    var info = { session: sess, first: first, last: last, included: 0, trimmed: 0, omitted: 0 };
    var tpq = midiTicksPerQuarter(sess);
    var qpb = quartersPerBar(sess.meter);
    // User-selected excerpts follow the printed loop. The editor Bars
    // control continues to describe the underlying MIDI grid.
    var pickup = excerpt && sess.practice_pickup;
    if (pickup && last > pickup.bars) return null;
    var shift = pickup ? pickup.quarters : 0;
    var start = Math.round((shift + (first - 1) * qpb) * tpq);
    var end = Math.round(Math.min(shift + last * qpb, pickup ? pickup.end : Infinity) * tpq);
    delete sess.practice_pickup;
    sess.bars = last - first + 1;
    sess.rangeTicks = end - start;
    Object.values(sess.tracks).concat(sess.custom_parts).forEach(function (part) {
      part.notes = part.notes.filter(function (note) {
        var on = Math.round(note.start_q * tpq);
        var off = Math.max(on + 1, Math.round((note.start_q + note.dur_q) * tpq));
        var audible = part.active && !part.muted;
        if (on >= end || off <= start) {
          if (audible) info.omitted++;
          return false;
        }
        if (audible) {
          info.included++;
          if (on < start || off > end) info.trimmed++;
        }
        note.start_q = note.onset_q = (Math.max(start, on) - start) / tpq;
        note.dur_q = (Math.min(end, off) - Math.max(start, on)) / tpq;
        return true;
      });
    });
    function markers(list) {
      return list.filter(function (item) {
        var tick = Math.round((item.bar * qpb + (item.beat_q || 0)) * tpq);
        return tick >= start && tick < end;
      }).map(function (item) {
        var pos = Math.max(0, item.bar * qpb + (item.beat_q || 0) - shift - (first-1)*qpb);
        return Object.assign({}, item, { bar: Math.floor(pos/qpb) },
          item.symbol ? { beat_q: pos % qpb } : {});
      });
    }
    sess.sections = markers(sess.sections);
    sess.chord_overrides = markers(sess.chord_overrides);
    return info;
  }

  function midiTicksPerQuarter(sess) {
    return sess.practice && Number.isInteger(sess.practice_ppq) && sess.practice_ppq > 0 &&
      sess.practice_ppq <= 32767 ? sess.practice_ppq : 480;
  }

  function describeMidiRange(info) {
    return "Bars " + info.first + " to " + info.last + ". " + info.included +
      " notes included, " + info.trimmed + " shortened, " + info.omitted + " outside.";
  }

  function previewMidiRange() {
    var info = selectedMidiRange();
    var pickup = printedPickup();
    dom.byId("ms-range-count").textContent = !info ? "Choose whole bars from 1 to " + (pickup ? pickup.bars : 512) + ", in order."
      : !info.included ? "No audible notes in this range. Check the bars and track mutes."
      : describeMidiRange(info) + (pickup ? " Printed numbers exclude the pickup." : "");
    dom.byId("ms-range-export").disabled = !info || !info.included;
    var warning = dom.byId("ms-bars-warning");
    var current = webMidi.userShrankBars ? selectedMidiRange(1, getMsBars()) : null;
    warning.textContent = current && (current.omitted || current.trimmed)
      ? "Main MIDI export also follows the Bars setting. " + describeMidiRange(current) +
        " Increase Bars to include the rest." : "";
  }

  function exportMidiRange() {
    if (webMidi.recording || webMidi.vocalRecording) {
      showStatusBanner("Stop recording before downloading an excerpt.", { warn: true });
      return;
    }
    var info = selectedMidiRange();
    if (!info || !info.included) { previewMidiRange(); return; }
    var sess = info.session;
    var blob = serializeSessionToFormat1MidiBlob(sess, false);
    var file = safeSlug(sess.title) + "-bars-" + info.first + "-" + info.last + "-" + sess.bpm + "bpm.mid";
    triggerBlobDownload(blob, file);
    showMidiExport("Downloaded " + file + ". " + describeMidiRange(info), creativeExportHint(sess, blob.size), blob);
  }

  function serializeSessionToFormat1MidiBlob(sess, backingOnly) {
    var tpq = midiTicksPerQuarter(sess);
    var mpqn = Math.round(60000000 / sess.bpm);
    var mParts = sess.meter.split("/");
    var num = Number(mParts[0] || 4);
    var den = Number(mParts[1] || 4);
    var denPow = Math.round(Math.log2(den));
    var KEY_SF = {
      C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, Gb: -6, Db: -5, "C#": 7, Ab: -4, Eb: -3, Bb: -2, F: -1,
      Am: 0, Em: 1, Bm: 2, "F#m": 3, "C#m": 4, "G#m": 5, Abm: -7, Ebm: -6, "D#m": 6, Bbm: -5, "A#m": 7,
      Fm: -4, Cm: -3, Gm: -2, Dm: -1, pent: 0
    };
    var isMinor = sess.key_code && sess.key_code.length >= 2 && sess.key_code.slice(-1) === "m" ? 1 : 0;
    var sf = KEY_SF[sess.key_code] || 0;

    function vlq(n) {
      var v = Math.max(0, Math.round(n));
      var out = [v & 0x7f];
      v >>= 7;
      while (v > 0) { out.unshift((v & 0x7f) | 0x80); v >>= 7; }
      return out;
    }
    function metaText(mtype, text) {
      var sb = Array.from(new TextEncoder().encode(String(text || "")));
      return [0xff, mtype].concat(vlq(sb.length), sb);
    }
    function buildTrk(events, endTick) {
      events.sort(function (a, b) { return a.tick - b.tick || a.order - b.order; });
      var bytes = [], last = 0;
      events.forEach(function (e) {
        var dt = Math.max(0, e.tick - last);
        last = e.tick;
        vlq(dt).forEach(function (b) { bytes.push(b); });
        e.bytes.forEach(function (b) { bytes.push(b); });
      });
      vlq(Math.max(0, (endTick || 0) - last)).forEach(function (b) { bytes.push(b); });
      bytes.push(0xff, 0x2f, 0x00);
      var len = bytes.length;
      return [0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff].concat(bytes);
    }

    var metaSummary = JSON.stringify({
      schema: "elemusic-midi-studio/1",
      studio_origin: "elemusic_free_midi_studio",
      title: sess.title,
      composer: sess.composer || "",
      tempo_marking: sess.tempo_marking || "auto",
      bpm: sess.bpm,
      key_code: sess.key_code,
      meter: sess.meter,
      bars: sess.bars,
      sections: sess.sections,
      chord_overrides: sess.chord_overrides
    });

    var t0 = [
      { tick: 0, order: 0, bytes: metaText(0x03, sess.title) },
      { tick: 0, order: 1, bytes: metaText(0x01, "@ELEMUSIC_MIDI_STUDIO:" + metaSummary) },
      { tick: 0, order: 2, bytes: [0xff, 0x51, 0x03, (mpqn >>> 16) & 0xff, (mpqn >>> 8) & 0xff, mpqn & 0xff] },
      { tick: 0, order: 3, bytes: [0xff, 0x58, 0x04, num, denPow, 24, 8] },
      { tick: 0, order: 4, bytes: [0xff, 0x59, 0x02, sf & 0xff, isMinor] }
    ];
    var qpbExp = quartersPerBar(sess.meter);
    sess.sections.forEach(function (sec) {
      t0.push({ tick: Math.round(sec.bar * qpbExp * tpq), order: 5, bytes: metaText(0x06, sec.label) });
    });
    (sess.chord_overrides || []).forEach(function (chOv) {
      if (!chOv || !chOv.symbol) { return; }
      var chTick = Math.max(0, Math.round((Number(chOv.bar || 0) * qpbExp + Number(chOv.beat_q || 0)) * tpq));
      t0.push({ tick: chTick, order: 6, bytes: metaText(0x01, "@CHORD:" + chOv.symbol) });
    });

    var tracksBin = [buildTrk(t0, sess.rangeTicks || (sess.practice ? Math.round(sess.bars * qpbExp * tpq) : 0))];
    var GM_PROG = {
      piano: 0, vocal_lead: 52, felt_piano: 0, rhodes: 4, solo_violin: 40, strings: 48, flute: 73,
      alto_sax: 65, french_horn: 60, nylon_guitar: 24, harp: 46, pluck: 12, synth: 81,
      pad: 89, upright_bass: 32, electric_bass: 33, synth_bass: 38, cello_bass: 42
    };

    var exportList = [];
    CORE_TRACK_DEFS.forEach(function (d) {
      if (backingOnly && (d.id === "lead" || d.id === "vocal")) { return; }
      var tr = sess.tracks[d.id];
      if (!tr || tr.muted || tr.active === false || !tr.notes.length) { return; }
      var isPerc = d.id === "perc" || tr.patch === "studio_perc" || tr.patch === "drum_kit";
      exportList.push({
        id: d.id,
        name: d.id === "perc" ? "drums" : (tr.display_name || d.id),
        ch: isPerc ? 9 : { lead: 0, chords: 1, bass: 2, counter: 3, vocal: 4, perc: 9 }[d.id],
        patch: tr.patch,
        notes: tr.notes,
        partMeta: null
      });
    });

    var chPool = [5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
    if (sess.practice) {
      [0, 1, 2, 3, 4].forEach(function (ch) {
        if (!exportList.some(function (line) { return line.ch === ch; })) { chPool.push(ch); }
      });
    }
    sess.custom_parts.forEach(function (cp, idx) {
      if (backingOnly && cp.role === "melody") { return; }
      if (cp.muted || cp.active === false || !cp.notes.length) { return; }
      var isPercCp = cp.patch === "studio_perc" || cp.patch === "drum_kit";
      var ch = isPercCp ? 9 : chPool[idx % chPool.length];
      exportList.push({
        id: cp.id, name: cp.name, ch: ch, port: isPercCp ? 0 : Math.floor(idx / chPool.length),
        patch: cp.patch, notes: cp.notes,
        partMeta: JSON.stringify({ id: cp.id, name: cp.name, preset: cp.patch, role: cp.role })
      });
    });

    if (backingOnly && exportList.length === 0) {
      var synChords = [], synBass = [];
      (sess.chord_overrides || []).forEach(function (ov) {
        if (!ov || !ov.symbol) { return; }
        var voiced = chordSymbolToBackingMidis(ov.symbol);
        if (!voiced) { return; }
        var stQ = Math.max(0, Number(ov.bar || 0) * qpbExp + Number(ov.beat_q || 0));
        var duQ = Math.max(0.5, qpbExp - Number(ov.beat_q || 0));
        voiced.chordMidis.forEach(function (m) {
          synChords.push({ pitch: m, start_q: stQ, dur_q: duQ * 0.94, vel: 88 });
        });
        synBass.push({ pitch: voiced.bassMidi, start_q: stQ, dur_q: duQ * 0.90, vel: 94 });
      });
      if (synChords.length) {
        exportList.push({ id: "chords", name: "chords", ch: 1, patch: "rhodes", notes: synChords, partMeta: null });
      }
      if (synBass.length) {
        exportList.push({ id: "bass", name: "bass", ch: 2, patch: "upright_bass", notes: synBass, partMeta: null });
      }
      if (exportList.length === 0) { return null; }
    }

    exportList.forEach(function (item) {
      var evs = [{ tick: 0, order: 0, bytes: metaText(0x03, item.name) }];
      if (item.port) { evs.push({ tick: 0, order: 0, bytes: [0xff, 0x21, 0x01, item.port] }); }
      if (item.partMeta) { evs.push({ tick: 0, order: 1, bytes: metaText(0x01, "@ELEMUSIC_PART:" + item.partMeta) }); }
      if (item.ch !== 9) { evs.push({ tick: 0, order: 2, bytes: [0xc0 | item.ch, GM_PROG[item.patch] || 0] }); }
      item.notes.forEach(function (n) {
        var st = Math.max(0, Math.round(n.start_q * tpq));
        var en = Math.max(st + (sess.practice || sess.rangeTicks ? 1 : 20), Math.round((n.start_q + n.dur_q) * tpq));
        evs.push({ tick: st, order: 4, bytes: [0x90 | item.ch, n.pitch & 0x7f, Math.max(1, Math.min(127, n.vel || 96))] });
        evs.push({ tick: en, order: 3, bytes: [0x80 | item.ch, n.pitch & 0x7f, 0] });
      });
      tracksBin.push(buildTrk(evs, sess.rangeTicks));
    });

    var nTrks = tracksBin.length;
    var body = [0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x01, (nTrks >>> 8) & 0xff, nTrks & 0xff, (tpq >>> 8) & 0xff, tpq & 0xff];
    tracksBin.forEach(function (tb) { body = body.concat(tb); });
    return new window.Blob([new Uint8Array(body)], { type: "audio/midi" });
  }

  function triggerBlobDownload(blob, filename) {
    var a = dom.make("a", "");
    var url = URL.createObjectURL(blob);
    a.setAttribute("href", url);
    a.setAttribute("download", filename);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  // Mirror the obvious local score limits. Create checks ownership, availability
  // and price after the musician chooses a file. No file or metadata is sent here.
  function creativeExportHint(sess, bytes) {
    if (webMidi.activeTemplateId || sess.practice || !dom.byId("ms-create-track")) return null;
    if (!/^([23]\/2|[2-7]\/4|(?:6|9|12)\/8)$/.test(String(sess.meter)) ||
        !Number.isInteger(sess.bpm) || sess.bpm < 36 || sess.bpm > 260) return null;
    var parts = Object.keys(sess.tracks).map(function (key) { return sess.tracks[key]; }).concat(sess.custom_parts);
    var count = 0, end = 0, duration = 0, pitched = false, outsideRange = false;
    parts.forEach(function (part) {
      if (!part.active || part.muted) return;
      var drums = part === sess.tracks.perc || part.patch === "studio_perc" || part.patch === "drum_kit";
      part.notes.forEach(function (note) {
        count++;
        if (!drums) {
          pitched = true;
          if (note.pitch < 21 || note.pitch > 108) outsideRange = true;
        }
        end = Math.max(end, note.start_q + note.dur_q);
        duration += note.dur_q;
      });
    });
    if (count > 12000 || bytes > 2097152 || duration > 16 * end || outsideRange) return null;
    if (!pitched) return "Add a pitched part to use your own music in Create (18+).";
    var seconds = end * 60 / sess.bpm;
    if (seconds < 8 || seconds > 300) return "For a studio take in Create (18+), export 8 seconds to 5 minutes of your own music.";
    return "";
  }

  var cancelCreateTransfer, exportRevision = 0;
  function invalidateExport() {
    exportRevision++;
    if (cancelCreateTransfer) cancelCreateTransfer();
    var offer = dom.byId("ms-create-track");
    if (offer) offer.hidden = true;
  }
  function offerCreateTransfer(blob) {
    var button = dom.byId("ms-create-transfer"), label = dom.byId("ms-create-status");
    if (classroom || !button || !label) return;
    label.textContent = "";
    button.hidden = !blob || blob.size > 2097152 ||
      !["https://eletheory.com","https://elemusic.studio"].includes(location.origin);
    if (button.hidden) return;
    var origin = "https://create.elemusiclabs.com";
    var fallback = "Choose your saved MIDI in Create or export again. Your project is still here.";
    var receiver, id, end, timer, sending = false;
    function close(message) {
      if (cancelCreateTransfer !== cancel) return;
      clearInterval(timer);
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", cancel);
      cancelCreateTransfer = null;
      button.onclick = null;
      button.hidden = true;
      label.textContent = message;
      receiver = null;
      blob = null;
    }
    function cancel() {
      if (receiver && !receiver.closed && id) receiver.postMessage({type:"studio-midi-cancel",id:id},origin);
      close("");
    }
    function ping() {
      if (!receiver || receiver.closed || Date.now() >= end) return close(fallback);
      // Do not poll an identity provider with a payload. Only the exact Create
      // origin may receive this music-free offer while the login tab redirects.
      if (!sending) receiver.postMessage({type:"studio-midi-offer",id:id,expires:end},origin);
    }
    async function receive(event) {
      if (!receiver || event.source !== receiver || event.origin !== origin ||
          !event.data || event.data.id !== id) return;
      if (sending && event.data.type === "studio-midi-received") return close("MIDI received. Check the notes in Create before replacing anything.");
      if (sending && event.data.type === "studio-midi-declined") return close(fallback);
      if (sending) return;
      if (event.data.type === "studio-midi-dismiss") return close("Canceled. Choose a saved MIDI or export again.");
      if (event.data.type !== "studio-midi-request") return;
      sending = true;
      try {
        var bytes = await blob.arrayBuffer();
        if (!receiver || receiver.closed || Date.now() >= end) return close(fallback);
        receiver.postMessage({type:"studio-midi-data",id:id,bytes:bytes},origin,[bytes]);
        end = Math.min(end, Date.now() + 10000);
      } catch (_) { close(fallback); }
    }
    cancelCreateTransfer = cancel;
    button.onclick = function () {
      if (!window.confirm("I am 18 or older and own this music. Share this exported MIDI with my Create tab for review after sign-in? No recording or purchase will start.")) return;
      try {
        id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
        receiver = window.open("about:blank","_blank");
        if (!receiver) return close(fallback);
        // Keep a handle for a bounded offer while withholding opener access during sign-in.
        receiver.opener = null;
        receiver.location.replace(origin + "/local-import?studio=midi");
        button.hidden = true;
        label.textContent = "Keep this tab open. You have five minutes from now to sign in and choose Review exported MIDI.";
        end = Date.now() + 300000;
        window.addEventListener("message", receive);
        window.addEventListener("pagehide", cancel, {once:true});
        timer = setInterval(ping, 1000);
      } catch (_) { close(fallback); }
    };
  }

  function showMidiExport(message, hint, blob) {
    exportRevision++;
    showStatusBanner(message + (hint ? " " + hint : ""), {
      showCreate: hint === "", showExportTip: Boolean(hint), showLessons: true, autoHideMs: hint === "" ? 0 : 12000
    });
    if (hint === "") offerCreateTransfer(blob);
  }

  function exportMidiFile(ext, backingOnly, forRevision) {
    flushActiveWebMidiNotes();
    if (totalNotesCount() === 0 && Object.keys(webMidi.chordOverrides || {}).length === 0) {
      showStatusBanner("Play keys, draw notes, or load an example score before exporting MIDI.", { warn: true });
      return;
    }
    var sess = serializeWebMidiSession();
    if (webMidi.userShrankBars) {
      var selection = selectedMidiRange(1, sess.bars, sess);
      if (!selection.included && !(backingOnly && sess.chord_overrides.length)) {
        showStatusBanner("No audible notes in these bars. Increase Bars or check track mutes.", { warn: true });
        return;
      }
    }
    var blob = serializeSessionToFormat1MidiBlob(sess, Boolean(backingOnly));
    if (!blob || (blob.size <= 40 && backingOnly)) {
      showStatusBanner("Add Chords, Bass, Percussion, or Chord Pads before exporting Harmony .MIDI.", { warn: true });
      return;
    }
    var cleanExt = ext === ".mid" ? ".mid" : ".midi";
    var fname = safeSlug(sess.title) + "-" + sess.bpm + "bpm" + (backingOnly ? "-harmony" : "") + cleanExt;
    triggerBlobDownload(blob, fname);
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = "Exported " + fname;
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
    var message = "Downloaded " + fname + ".";
    if (forRevision) {
      showStatusBanner(message + " Open the Beethoven workspace, sign in to Create and choose this file under Import a MIDI arrangement.", { showWorkspace: true });
    } else {
      showMidiExport(message, backingOnly ? null : creativeExportHint(sess, blob.size), blob);
    }
  }

  function renderArrangementStereoAudioBuffer() {
    recomputeAllQuantizedNotes();
    var sr = 44100;
    var bpm = (practice && practice.running() ? getScoreBpm() : getMsBpm());
    var secPerQ = 60 / bpm;
    var totalQ = getMsBars() * quartersPerBar(getMsMeter());
    var durSec = Math.min(180, Math.max(2, totalQ * secPerQ + 0.8));
    var totalSamples = Math.ceil(durSec * sr);
    var left = new Float32Array(totalSamples);
    var right = new Float32Array(totalSamples);
    var anySolo = allTrackIds().some(function (id) { return webMidi.tracks[id] && webMidi.tracks[id].solo; });

    allTrackIds().forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      var vol = tr && tr.volume !== undefined ? Number(tr.volume) : 1;
      if (!tr || tr.mute || (anySolo && !tr.solo) || vol <= 0.001 || !(tr.notes || []).length) { return; }
      var pan = tr.pan !== undefined ? Number(tr.pan) : (tid === "chords" ? -0.15 : tid === "counter" ? 0.18 : 0);
      var gainL = Math.cos(((pan + 1) * Math.PI) / 4) * vol;
      var gainR = Math.sin(((pan + 1) * Math.PI) / 4) * vol;

      tr.notes.forEach(function (n) {
        var s0 = Math.max(0, Math.floor(n.onset_q * secPerQ * sr));
        var s1 = Math.min(totalSamples, Math.floor((n.onset_q + n.dur_q) * secPerQ * sr + sr * 0.08));
        var amp = 0.24 * ((n.velocity || 96) / 127);
        var idx;
        if (tidIsPerc(tid, tr.patch)) {
          var isKick = n.midi === 36 || n.midi === 35 || n.midi === 47;
          for (idx = s0; idx < Math.min(s1, s0 + Math.floor(sr * (isKick ? 0.24 : 0.09))); idx++) {
            var tp = (idx - s0) / sr;
            var sig = isKick
              ? Math.sin(2 * Math.PI * (130 * Math.exp(-tp * 14) + 42) * tp) * Math.exp(-tp * 11)
              : (Math.sin(idx * 12.9898) * 0.65) * Math.exp(-tp * 32);
            left[idx] += amp * sig * gainL;
            right[idx] += amp * sig * gainR;
          }
        } else {
          var freq = midiToFreq(n.midi);
          for (idx = s0; idx < s1; idx++) {
            var t = (idx - s0) / sr;
            var env = t < 0.01 ? t / 0.01 : Math.exp(-t * (tr.role === "chords" ? 1.2 : 2.1));
            var wave = Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(4 * Math.PI * freq * t) + 0.12 * Math.sin(6 * Math.PI * freq * t);
            left[idx] += amp * env * wave * gainL;
            right[idx] += amp * env * wave * gainR;
          }
        }
      });
    });
    return { left: left, right: right, sampleRate: sr };
  }

  function runSheetOrAudioExport(fmt) {
    flushActiveWebMidiNotes();
    if (totalNotesCount() === 0 && Object.keys(webMidi.chordOverrides || {}).length === 0) {
      showStatusBanner("Play keys, draw notes, or load an example score before exporting.", { warn: true });
      return;
    }
    var ctrl = ensureWebSheetController();
    var sess = serializeWebMidiSession();
    var slug = safeSlug(sess.title);

    if (fmt === "pdf" || fmt === "musicxml" || fmt === "svg" || fmt === "png") {
      if (!ctrl) { return; }
      var res = ctrl.exportFormat(fmt);
      if (res) {
        if (dom.byId("web-midi-badge")) { dom.byId("web-midi-badge").textContent = "Exported " + res.filename; }
        showStatusBanner("Downloaded sheet music: " + res.filename, { showLessons: true, autoHideMs: 9000 });
      }
      return;
    }

    if (fmt === "mxl") {
      if (!ctrl || !window.EleSheetLive) { return; }
      var model = ctrl.buildCurrentScoreModel();
      var xmlStr = window.EleSheetLive.exportMusicXmlString(model);
      fetch(apiUrl("/api/export/mxl"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ musicxml: xmlStr, title: sess.title })
      }).then(function (r) {
        if (!r.ok) { throw new Error("Could not build compressed .mxl archive."); }
        return r.blob();
      }).then(function (blob) {
        var fn = slug + "-sheet-music.mxl";
        triggerBlobDownload(blob, fn);
        showStatusBanner("Downloaded compressed MusicXML: " + fn, { showLessons: true, autoHideMs: 9000 });
      }).catch(function (err) {
        showStatusBanner(err.message || "MXL export failed.", { warn: true });
      });
      return;
    }

    if (fmt === "abc") {
      fetch(apiUrl("/api/export/abc"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: sess })
      }).then(function (r) {
        if (!r.ok) { throw new Error("Could not compile ABC notation."); }
        return r.blob();
      }).then(function (blob) {
        var fn = slug + ".abc";
        triggerBlobDownload(blob, fn);
        showStatusBanner("Downloaded ABC lead sheet: " + fn, { showLessons: true, autoHideMs: 8000 });
      }).catch(function (err) {
        showStatusBanner(err.message || "ABC export failed.", { warn: true });
      });
      return;
    }

    if (fmt === "fmt0_mid") {
      if (webMidi.userShrankBars && !selectedMidiRange(1, sess.bars, sess).included) {
        showStatusBanner("No audible notes in these bars. Increase Bars or check track mutes.", { warn: true });
        return;
      }
      var requestedRevision = ++exportRevision;
      var hint = creativeExportHint(sess, 0);
      if (sess.rangeTicks) {
        // The server's exact-timing mode preserves one-tick releases and trailing
        // rests. Notes are already quantized and clipped. Do not quantize again.
        sess.practice_ppq = midiTicksPerQuarter(sess);
        sess.practice = true;
        sess.quantize = { grid: "0", strength: 0, swing: 50 };
        delete sess.tracks.perc.pattern;
        Object.values(sess.tracks).concat(sess.custom_parts).forEach(function (part) {
          if (!part.active || part.muted) part.notes = [];
        });
      }
      fetch(apiUrl("/api/export/midi"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: sess, format: 0, extension: ".mid" })
      }).then(function (r) {
        if (!r.ok) { throw new Error("Format-0 MIDI export failed."); }
        return r.blob();
      }).then(function (blob) {
        var fn = slug + "-" + sess.bpm + "bpm-fmt0.mid";
        triggerBlobDownload(blob, fn);
        if (requestedRevision !== exportRevision) return;
        showMidiExport("Downloaded Single-Track Format-0 MIDI: " + fn, blob.size > 2097152 ? null : hint, blob);
      }).catch(function (err) {
        showStatusBanner(err.message || "MIDI export failed.", { warn: true });
      });
      return;
    }

    if (fmt === "wav") {
      var pcm = renderArrangementStereoAudioBuffer();
      var wavBlob = encodeStereoWav16(pcm.left, pcm.right, pcm.sampleRate);
      var wavFn = slug + "-" + sess.bpm + "bpm.wav";
      triggerBlobDownload(wavBlob, wavFn);
      showStatusBanner("Downloaded stereo 16-bit WAV preview: " + wavFn, { showLessons: true, autoHideMs: 9000 });
      return;
    }

    if (fmt === "json") {
      var jBlob = new window.Blob([JSON.stringify(sess, null, 2)], { type: "application/json" });
      var jFn = slug + ".elemusic-midi.json";
      triggerBlobDownload(jBlob, jFn);
      showStatusBanner("Downloaded editable Studio JSON project: " + jFn, { autoHideMs: 7000 });
    }
  }

  /* ---- Apply Imported Session & Unified File Importer (PDF + MusicXML + MXL + MIDI + ABC + WAV + JSON) ---- */

  var WEB_PATCH_ALIASES = {
    grand_piano: "piano", electric_piano: "rhodes", acoustic_guitar: "nylon_guitar",
    electric_guitar: "nylon_guitar", standard_kit: "studio_perc", drum_kit: "studio_perc",
    synth_lead: "synth", warm_pad: "pad", pizzicato_strings: "pluck", brass_section: "french_horn"
  };

  function normalizeWebPatchName(rawPatch, fallbackPatch) {
    var p = String(rawPatch || "").trim();
    if (!p) { return fallbackPatch || "piano"; }
    if (WEB_PATCH_ALIASES[p]) { return WEB_PATCH_ALIASES[p]; }
    var sel = dom.byId("web-midi-patch");
    if (sel && Array.prototype.some.call(sel.children || [], function (o) { return o.value === p; })) {
      return p;
    }
    return fallbackPatch || "piano";
  }

  function mapImportedNoteObj(n) {
    var midi = n.midi !== undefined ? Number(n.midi) : Number(n.pitch || 60);
    var onQ = n.onset_q !== undefined ? Number(n.onset_q) : Number(n.start_q || 0);
    var durQ = Math.max(webMidi.practice ? 1/32767 : 0.0625, n.dur_q !== undefined ? Number(n.dur_q) : 0.25);
    var vel = Math.max(1, Math.min(127, Number(n.velocity !== undefined ? n.velocity : (n.vel || 96))));
    var out = { midi: midi, rawVel: vel, velocity: vel, rawOnsetQ: onQ, rawDurQ: durQ, onset_q: onQ, dur_q: durQ };
    if (n.fromStepGrid) { out.fromStepGrid = true; }
    if (n.fromGrid === true) { out.fromGrid = true; }
    if (n.sheetExplicitDur) { out.sheetExplicitDur = true; }
    if (n.staff || n.staffOverride) {
      out.staff = n.staff || n.staffOverride;
      out.staffOverride = n.staffOverride || n.staff;
    }
    if (n.accPref) { out.accPref = String(n.accPref); }
    if (n.voice) { out.voice = Number(n.voice); }
    if (n.articulation) { out.articulation = String(n.articulation); }
    return out;
  }

  function applyImportedWebSession(sess, opts) {
    invalidateExport();
    if (!sess || typeof sess !== "object") { return; }
    var options = opts || {};
    var selectedExample = options.templateId && !options.suppressDraft;
    if ((options.rehearsal || options.filePreview || selectedExample) && !midiDraft.temporary && needsTemporaryPractice()) {
      beginTemporaryPractice();
      webMidi.undoStack.push(midiDraft.temporary.snapshot);
    } else if (!options.skipUndo) { pushUndoSnapshot(); }
    webMidi.activeTemplateId = options.templateId || "";
    if (practice && !options.suppressDraft) { practice.close(); }
    webMidi.practice = sess.practice === true;
    webMidi.practicePpq = sess.practice_ppq || 480;
    webMidi.practicePickup = sess.practice_pickup || null;
    if (options.suppressDraft) { midiDraft.suppressMark = true; }
    webMidi.userShrankBars = false;

    try {
      if (dom.byId("ms-title")) { dom.byId("ms-title").value = sess.title || "Imported Arrangement"; }
      if (dom.byId("ms-composer")) { dom.byId("ms-composer").value = sess.composer || ""; }
      if (dom.byId("ms-tempo-marking")) {
        var tmVal = sess.tempo_marking || "auto";
        dom.byId("ms-tempo-marking").value = tmVal;
        if (webSheetCtrl) { webSheetCtrl.setTempoPreset(tmVal); }
      }
      if (dom.byId("web-midi-bpm")) {
        dom.byId("web-midi-bpm").value = String(Math.max(36, Math.min(260, Math.round(Number(sess.bpm || 120)))));
      }
      if (dom.byId("ms-meter-only") && sess.meter) {
        var meterSel = dom.byId("ms-meter-only");
        var hasM = Array.prototype.some.call(meterSel.children || [], function (o) { return o.value === sess.meter; });
        if (!hasM) {
          var mOpt = dom.make("option", "", sess.meter);
          mOpt.setAttribute("value", sess.meter);
          meterSel.appendChild(mOpt);
        }
        meterSel.value = sess.meter;
      }
      if (sess.bars) { setMsBarsValue(sess.bars); }
      if (dom.byId("web-midi-key")) {
        var keySel = dom.byId("web-midi-key");
        var kCode = normalizeWebKeyCode(sess.key_code || sess.key || "auto");
        var hasK = Array.prototype.some.call(keySel.children || [], function (o) { return o.value === kCode; });
        keySel.value = hasK ? kCode : "auto";
      }
      if (sess.quantize && typeof sess.quantize === "object") {
        if (sess.quantize.grid !== undefined && dom.byId("ms-q-grid")) { dom.byId("ms-q-grid").value = String(sess.quantize.grid); }
        if (sess.quantize.strength !== undefined && dom.byId("ms-q-strength")) { dom.byId("ms-q-strength").value = String(sess.quantize.strength); }
        if (sess.quantize.swing !== undefined && dom.byId("ms-swing")) { dom.byId("ms-swing").value = String(sess.quantize.swing); }
        if (webMidi.practice || academyEditor) {
          // Built-in songs use fractions, while the controls and saved projects use percentages.
          var strength = Number(sess.quantize.strength);
          if (academyEditor && strength > 0 && strength <= 1) { dom.byId("ms-q-strength").value = String(Math.round(100 * strength)); }
          var swing = Number(sess.quantize.swing);
          if (swing > 0 && swing <= 1) { dom.byId("ms-swing").value = String(Math.round(100 * swing)); }
          if (!dom.byId("ms-q-strength").value) { dom.byId("ms-q-strength").value = "100"; }
          if (!dom.byId("ms-swing").value) { dom.byId("ms-swing").value = "50"; }
        }
        if (sess.quantize.legato_lead !== undefined && dom.byId("ms-legato-btn")) { dom.byId("ms-legato-btn").classList.toggle("on", Boolean(sess.quantize.legato_lead)); }
        if (sess.quantize.humanize !== undefined && dom.byId("ms-humanize-btn")) { dom.byId("ms-humanize-btn").classList.toggle("on", Boolean(sess.quantize.humanize)); }
      }

      webMidi.tracks = makeEmptyTrackMap();
      webMidi.customPartIds = [];
      webMidi.stepGrid = makeEmptyStepGrid();

      CORE_TRACK_DEFS.forEach(function (d) {
        var rawEntry = sess.tracks && (
          sess.tracks[d.id] ||
          (d.id === "lead" ? sess.tracks.melody : null) ||
          (d.id === "perc" ? sess.tracks.drums : null)
        );
        var list = [];
        if (Array.isArray(rawEntry)) {
          list = rawEntry;
        } else if (rawEntry && typeof rawEntry === "object") {
          list = Array.isArray(rawEntry.notes) ? rawEntry.notes : [];
          webMidi.tracks[d.id].source_label = rawEntry.source_label;
          webMidi.tracks[d.id].practice_group = cleanTrackName(rawEntry.practice_group);
          var label = cleanTrackName(rawEntry.display_name);
          if (label) { webMidi.tracks[d.id].displayName = webMidi.tracks[d.id].name = webMidi.tracks[d.id].short = label; }
          if (rawEntry.patch || rawEntry.preset) {
            webMidi.tracks[d.id].patch = normalizeWebPatchName(rawEntry.patch || rawEntry.preset, d.patch);
            webMidi.tracks[d.id].synth = makeDefaultSynth(webMidi.tracks[d.id].patch);
          }
          if (rawEntry.synth && typeof rawEntry.synth === "object") {
            webMidi.tracks[d.id].synth = Object.assign(makeDefaultSynth(webMidi.tracks[d.id].patch), rawEntry.synth);
          }
          if (rawEntry.volume !== undefined) { webMidi.tracks[d.id].volume = Number(rawEntry.volume); }
          if (rawEntry.pan !== undefined) { webMidi.tracks[d.id].pan = Number(rawEntry.pan); }
          if (rawEntry.solo !== undefined) { webMidi.tracks[d.id].solo = Boolean(rawEntry.solo); }
          // Inactive can mean a different part is soloed. Only legacy files lack a mute flag.
          var legacyInactive = rawEntry.mute === undefined && rawEntry.muted === undefined &&
            rawEntry.active === false && list.length > 0 && !rawEntry.solo;
          webMidi.tracks[d.id].mute = Boolean(rawEntry.mute || rawEntry.muted || legacyInactive);
          if (d.id === "perc" && rawEntry.pattern && typeof rawEntry.pattern === "object") {
            STEP_GRID_ROWS.forEach(function (r) {
              if (Array.isArray(rawEntry.pattern[r.id])) {
                webMidi.stepGrid[r.id] = rawEntry.pattern[r.id].slice(0, 16).map(function (v) { return Number(v) || 0; });
              }
            });
          }
        }
        webMidi.tracks[d.id].notes = list.map(mapImportedNoteObj);
      });

      (sess.custom_parts || []).slice(0, 12).forEach(function (cp, idx) {
        var cid = cp.id || ("part_" + (idx + 1));
        var mId = /^part_(\d+)$/.exec(cid);
        webMidi.customPartSeq = Math.max(webMidi.customPartSeq, mId ? Number(mId[1]) : (idx + 1));
        var tpl = EXTRA_PART_TEMPLATES[idx % EXTRA_PART_TEMPLATES.length];
        var cpPatch = normalizeWebPatchName(cp.patch || cp.preset, tpl.patch || "strings");
        var cpSynth = (cp.synth && typeof cp.synth === "object")
          ? Object.assign(makeDefaultSynth(cpPatch), cp.synth)
          : makeDefaultSynth(cpPatch);
        webMidi.tracks[cid] = {
          id: cid, name: cleanTrackName(cp.name) || ("Part " + (idx + 1)), short: cleanTrackName(cp.name) || ("Part " + (idx + 1)),
          tone: tpl.tone, color: tpl.color, patch: cpPatch, role: cp.role || "counter", defaultOct: 4,
          volume: cp.volume !== undefined ? Number(cp.volume) : 0.95,
          pan: cp.pan !== undefined ? Number(cp.pan) : 0,
          mute: Boolean(cp.mute || cp.muted), solo: Boolean(cp.solo), custom: true,
          source_label: cp.source_label, practice_group: cleanTrackName(cp.practice_group),
          synth: cpSynth,
          notes: (cp.notes || []).map(mapImportedNoteObj)
        };
        webMidi.customPartIds.push(cid);
      });

      webMidi.sections = {};
      (sess.sections || []).forEach(function (s) {
        var lbl = String(s.label || s.name || "verse").trim();
        if (lbl) { webMidi.sections[Math.max(0, Number(s.bar || 0))] = lbl.toLowerCase(); }
      });
      if (!Object.keys(webMidi.sections).length) { webMidi.sections = { 0: "verse" }; }

      webMidi.chordOverrides = {};
      webMidi.subBarChords = [];
      (sess.chord_overrides || []).forEach(function (c) {
        if (!c || !(c.symbol || c.chord)) { return; }
        var sym = String(c.symbol || c.chord).trim();
        var bNum = Math.max(0, Number(c.bar || 0));
        var beatQ = Number(c.beat_q || 0);
        if (beatQ <= 0.05 || !webMidi.chordOverrides[bNum]) {
          webMidi.chordOverrides[bNum] = sym;
          if (beatQ > 0.05) { webMidi.subBarChords.push({ bar: bNum, beat_q: beatQ, symbol: sym }); }
        } else {
          webMidi.subBarChords.push({ bar: bNum, beat_q: beatQ, symbol: sym });
        }
      });

      if (dom.byId("ms-vocal-lyrics")) {
        dom.byId("ms-vocal-lyrics").value = (sess.vocal_meta && sess.vocal_meta.lyrics) ? String(sess.vocal_meta.lyrics) : "";
      }

      var nonVocalFirst = ["lead", "chords", "bass", "counter"].concat(webMidi.customPartIds).concat(["vocal", "perc"]);
      var firstPop = nonVocalFirst.filter(function (tid) { return webMidi.tracks[tid] && (webMidi.tracks[tid].notes || []).length > 0; })[0];
      selectArmedTrack(firstPop || "lead", true);

      webMidi.rollViewStartBar = 0;
      if (dom.byId("ms-roll-zoom")) { dom.byId("ms-roll-zoom").value = getMsBars() > 16 ? "16" : "fit"; }
      setWebPlayheadQ(0, { wrapToZero: true, skipDraw: true });
      renderTrackRack();
      renderWebPianoKeys();
      renderChordPads();
      renderStepSequencerGrid();
      restoreExcerpt();
      syncWebMidiReadout(null);
      updateConditioningPreview();
      if (webSheetCtrl) {
        if (webSheetCtrl.state) { webSheetCtrl.state.selectedRef = null; }
        webSheetCtrl.invalidate();
      }
      if (learnState.active) {
        learnState.loopStartBar = learnState.loopBarsSetting === "all" ? -1 : 0;
        restartLearnPass();
      } else {
        drawWebPianoRoll(0);
      }
      if (pendingLearnAfterImport) {
        pendingLearnAfterImport = false;
        enterLearnMode("wait");
      }
    } finally {
      midiDraft.suppressMark = false;
    }
    if (practice && webMidi.practice) { practice.open(false); }
  }

  // Open the local reader in a separate tab without a file URL or server request.
  var cancelAudioTransfer;
  function openAudioReader(file) {
    var link = dom.byId("ms-transcribe-link");
    var fallback = "Open MP3 or recording to MIDI and choose the recording there. Your score is unchanged.";
    if (cancelAudioTransfer) cancelAudioTransfer();
    if (!file.size || file.size > 100 * 1024 * 1024) {
      showStatusBanner("Choose a nonempty recording up to 100 MiB.", {warn:true});
      return;
    }
    if (!link || new URL(link.href).origin !== location.origin || !window.BroadcastChannel) {
      showStatusBanner(fallback, {warn:true});
      return;
    }
    var channel, timer, sent = false;
    function finish(message, warn) {
      if (cancelAudioTransfer !== cancel) return;
      clearTimeout(timer);
      if (channel) channel.close();
      cancelAudioTransfer = null;
      if (message) showStatusBanner(message, {warn:warn});
    }
    function cancel() { finish(); }
    cancelAudioTransfer = cancel;
    try {
      var id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
      channel = new BroadcastChannel("studio-audio-" + id);
      channel.onmessage = function (ev) {
        if (cancelAudioTransfer !== cancel) return;
        if (!sent && ev.data?.type === "ready") {
          sent = true;
          try { channel.postMessage({type:"file", file:file}); }
          catch (_) { finish(fallback, true); }
        } else if (sent && ev.data?.type === "received") {
          finish("Check the recording in Transcribe, then choose Edit in Studio. This project is unchanged.");
        }
      };
      channel.onmessageerror = function () { finish(fallback, true); };
      timer = setTimeout(function () { finish(fallback, true); }, 30000);
      showStatusBanner("Opening Transcribe. If the tab is blocked, use MP3 or recording to MIDI in Import.");
      window.open(link.href + "#studio-audio=" + id, "_blank", "noopener,noreferrer");
    } catch (_) { finish(fallback, true); }
  }

  function isLocalRecording(file) {
    return !classroom && /[.](mp3|m4a|flac)$/i.test(file.name);
  }

  async function importScoreOrMidiFile(file) {
    if (!file) { return; }
    if (webMidi.importAbort) webMidi.importAbort.abort();
    if (isLocalRecording(file)) {
      if (dom.byId("ms-transcribe-link")) {
        setStudioPanel("studio-import");
        openAudioReader(file);
      } else {
        showStatusBanner("Choose Transcribe audio to MIDI in Academy to open this recording on your device.", {warn:true});
      }
      return;
    }
    if (cancelAudioTransfer) cancelAudioTransfer();
    startupScoreSuperseded = true;
    var controller = new AbortController();
    webMidi.importAbort = controller;
    try {
      await readScoreOrMidiFile(file, controller.signal);
    } catch (err) {
      if (webMidi.importAbort === controller) {
        if (controller.signal.aborted) {
          showStatusBanner("Import canceled.", { autoHideMs: 3500 });
        } else {
          showStatusBanner((err && err.message) || "Could not import this file.", { warn: true });
        }
      }
    } finally {
      if (webMidi.importAbort === controller) { webMidi.importAbort = null; }
    }
  }

  async function readScoreOrMidiFile(file, signal) {
    stopWebMidiPlaybackOnly();
    var name = String(file.name || "Imported score");
    var ext = (name.match(/\.([^.\/]+)$/) || ["", ""])[1].toLowerCase();
    var stem = name.replace(/\.[^.]+$/, "") || "Imported Score";

    var headBytes = new Uint8Array(await file.slice(0, 16384).arrayBuffer());
    var magic = String.fromCharCode.apply(null, Array.from(headBytes));
    var isPdf = ext === "pdf" || /^application\/(?:x-)?pdf\b/i.test(file.type) || magic.indexOf("%PDF-") !== -1;
    signal.throwIfAborted();
    // A dropped local practice project goes through the same review as the picker.
    if (classroom && practice && ext === "json" && !isPdf) {
      if (dom.byId("ms-practice-panel").hidden) practice.open(true);
      await practice.read(file);
      return;
    }
    if (isPdf && practice && !dom.byId("ms-practice-panel").hidden) {
      await practice.read(file);
      return;
    }
    var photo = await import("/static/app/local-photo.mjs?v=1.3.2");
    signal.throwIfAborted();
    var isPhoto = photo.isScorePhoto(file, headBytes);
    if (isPdf || isPhoto) {
      var kind = photo.isScoreSvg(file, headBytes) ? "SVG score" : isPhoto ? "score photo" : "PDF sheet music";
      var read = isPhoto ? photo.readPhoto : (await import("/static/app/local-pdf.mjs?v=1.3.2")).readPdf;
      showStatusBanner("Reading " + kind + " in browser (0%)...", { showCancelImport: true });
      var parsed = await read(file, {
        signal: signal,
        maxNotes: 12000,
        onProgress: function (ratio) {
          if (!signal.aborted) {
            showStatusBanner("Reading " + kind + " in browser (" + Math.round(ratio * 100) + "%)...", { showCancelImport: true });
          }
        }
      });
      signal.throwIfAborted();
      parsed.title = stem;
      if (parsed.writtenHarmony && parsed.pdfReview?.measureStarts) {
        const starts = parsed.pdfReview.measureStarts, names = ['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
        const qualities = ['','m','dim','aug','7','maj7','m7','dim7','m7b5','sus4','sus2','6','m6','7sus4','m(maj7)','7#9'];
        parsed.chord_overrides = parsed.writtenHarmony.map(([tick,root,quality,bass]) => {
          const beat = tick / 480, bar = starts.findLastIndex(start => start <= beat);
          return {bar, beat_q:beat-starts[bar], symbol:names[root]+qualities[quality-1]+(bass>=0?'/'+names[bass]:'')};
        });
      }
      if (parsed.pdfReview && parsed.pdfReview.signatures && parsed.pdfReview.signatures.length) {
        var sig0 = parsed.pdfReview.signatures[0];
        var fifths = sig0.fifths;
        var majList = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];
        var minList = ["Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m"];
        if (Number.isInteger(fifths) && fifths >= -7 && fifths <= 7) {
          // Keep the written signature. Estimate only the relative mode when
          // a printed key signature alone cannot distinguish major and minor.
          var minor = sig0.mode ? sig0.mode === "minor" : detectWebMidiKeyCode(parsed.tracks, fifths).endsWith("m");
          parsed.key = (minor ? minList : majList)[fifths + 7] || "auto";
        }
      }
      applyImportedWebSession(parsed, {filePreview:true});
      if (webSheetCtrl && webSheetCtrl.state.viewKind === "roll") {
        setWebMsViewKind("split");
      }
      var status = "Imported " + kind + ": " + name + " (" + totalNotesCount() + " notes across " + getMsBars() + " bars).";
      var review = parsed.pdfReview && parsed.pdfReview.rhythmMeasures;
      var scanned = isPdf && parsed.pdfReview?.scanPages?.length;
      if (isPdf && parsed.pdfReview?.studioTiming) status += " Restored the note timing saved with this Studio PDF.";
      if (scanned) status += " Scanned score. Verify every part, note and rhythm against the page before rehearsing.";
      if (isPdf && parsed.pdfReview?.missingStaffMeasures?.length) status += " A staff may be missing. Try MusicXML or separate MIDI tracks.";
      if (isPdf && !parsed.pdfReview?.tempoWritten) status += " Check the tempo. The guide uses " + parsed.bpm + " BPM.";
      if (isPdf && parsed.pdfReview?.signatures?.length && !parsed.pdfReview.signatures[0].mode) status += " Suggested key " + parsed.key + ". Check major or minor against your score.";
      if (review && review.length) {
        status += " Check the notes and timing in " + (review.length === 1 ? "measure " : "measures ") + review.slice(0, 12).join(", ") + (review.length > 12 ? " and later measures." : ".");
      }
      showStatusBanner(status, { warn: Boolean(scanned), autoHideMs: scanned ? 0 : 9000, showLearnCta: totalNotesCount() > 0 });
      return;
    }
    if (/^image\//i.test(file.type) || /^(?:gif|tiff?|bmp|avif)$/.test(ext)) {
      throw Error("Choose an SVG, JPEG, PNG, WebP or HEIC file of the printed score.");
    }

    var knownFormat = /^(?:mid|midi|musicxml|mxl|xml|abc|wav|json|elemusic-midi|elemusic-score)$/.test(ext)
      || magic.startsWith("MThd") || magic.startsWith("PK\x03\x04")
      || (magic.startsWith("RIFF") && magic.slice(8, 12) === "WAVE") || /^<(?:\?xml|score)/.test(magic.trimStart());
    if (!knownFormat) { throw Error("Choose a score photo, PDF, MIDI, MusicXML, ABC, WAV or Studio project."); }

    showStatusBanner("Importing " + name + "...", {});
    try {
      // Keep the existing local XML fallback below. Never send a restricted import.
      if (classroom) throw Error("Open a PDF, score image or uncompressed MusicXML. For a saved rehearsal, choose Practice and then Import PDF or project.");
      var rawBuf = await file.arrayBuffer();
      signal.throwIfAborted();
      var resp = await fetch(apiUrl("/api/import"), {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-File-Name": encodeURIComponent(name)
        },
        signal: signal,
        body: rawBuf
      });
      var data = await resp.json();
      signal.throwIfAborted();
      if (!resp.ok || !data.ok) {
        throw new Error((data && data.message) || "Could not import this file.");
      }
      applyImportedWebSession(data.session, {filePreview:true});
      if ((ext === "musicxml" || ext === "mxl" || ext === "xml" || ext === "abc") && webSheetCtrl && webSheetCtrl.state.viewKind === "roll") {
        setWebMsViewKind("split");
      }
      showStatusBanner(
        "Imported " + name + " (" + totalNotesCount() + " notes" + DOT + data.session.bpm + " BPM" + DOT + data.session.meter + " " + data.session.key + ").",
        { autoHideMs: 9000, showLearnCta: totalNotesCount() > 0 }
      );
    } catch (err) {
      signal.throwIfAborted();
      if ((ext === "musicxml" || ext === "xml") && window.EleSheetLive && window.EleSheetLive.parseMusicXmlToSession) {
        var xmlFallback = window.EleSheetLive.parseMusicXmlToSession(await file.text(), stem);
        signal.throwIfAborted();
        if (xmlFallback) {
          applyImportedWebSession(xmlFallback, {filePreview:true});
          setWebMsViewKind("split");
          showStatusBanner("Imported MusicXML locally: " + name + " (" + totalNotesCount() + " notes).", { autoHideMs: 9000, showLearnCta: totalNotesCount() > 0 });
          return;
        }
      }
      showStatusBanner((err && err.message) || "Import failed.", { warn: true });
    }
  }

  /* ---- Deterministic Lerdahl-Jackendoff + Viterbi Score Cleaner (POST /api/score/clean) ---- */

  function runDeterministicScoreClean() {
    flushActiveWebMidiNotes();
    var targetTids = allTrackIds();

    var tracksPayload = [];
    var totalPitched = 0;
    targetTids.forEach(function (tid) {
      var tr = webMidi.tracks[tid];
      if (!tr || !tr.notes || !tr.notes.length) { return; }
      var isPerc = tid === "perc" || tidIsPerc(tid, tr.patch);
      var role = isPerc ? "perc" : (tr.role || (tid === "bass" ? "bass" : (tid === "chords" ? "chords" : (tid === "vocal" ? "vocal" : "melody"))));
      if (!isPerc) { totalPitched += tr.notes.length; }
      tracksPayload.push({
        id: tid,
        role: role,
        notes: tr.notes.map(function (n, idx) {
          var onQ = Number(n.onset_q !== undefined ? n.onset_q : 0);
          var duQ = Number(n.dur_q !== undefined ? n.dur_q : 0.25);
          return {
            id: String(idx),
            midi: Number(n.midi || 60),
            onset_q: onQ,
            dur_q: duQ,
            rawOnsetQ: Number(n.rawOnsetQ !== undefined ? n.rawOnsetQ : onQ),
            rawDurQ: Number(n.rawDurQ !== undefined ? n.rawDurQ : duQ),
            velocity: Number(n.velocity || n.rawVel || 96),
            staffOverride: n.staffOverride || undefined,
            accPref: n.accPref || undefined
          };
        })
      });
    });

    if (totalPitched === 0) {
      showStatusBanner("Play, draw, or import pitched notes first, then click Clean Score.", { warn: true, autoHideMs: 4500 });
      return;
    }

    ["ms-clean-score-btn", "ms-sheet-clean-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (b) { b.disabled = true; b.textContent = "Cleaning..."; }
    });

    fetch(apiUrl("/api/score/clean"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: (dom.byId("ms-title") && dom.byId("ms-title").value.trim()) || "Studio Arrangement",
        bpm: (practice && practice.running() ? getScoreBpm() : getMsBpm()),
        meter: getMsMeter(),
        bars: getMsBars(),
        key: (dom.byId("web-midi-key") && dom.byId("web-midi-key").value) || "auto",
        mode: (dom.byId("ms-clean-mode") && dom.byId("ms-clean-mode").value) || "auto",
        tracks: tracksPayload
      })
    }).then(function (r) { return r.json(); }).then(function (data) {
      ["ms-clean-score-btn", "ms-sheet-clean-btn"].forEach(function (id) {
        var b = dom.byId(id);
        if (b) { b.disabled = false; b.textContent = "Clean Score"; }
      });
      if (!data || !data.ok) {
        showStatusBanner((data && data.message) || "Could not clean score right now.", { warn: true });
        return;
      }
      if (!data.stats || !data.stats.changed) {
        showStatusBanner(data.summary || "Your score barlines, chords, and rests are already cleanly aligned.", { autoHideMs: 6000 });
        return;
      }

      pushUndoSnapshot();
      webMidi.lastCleanUndo = webMidi.undoStack[webMidi.undoStack.length - 1];
      (data.tracks || []).forEach(function (trOut) {
        var trDest = webMidi.tracks[trOut.id];
        if (!trDest) { return; }
        var stepGridNotes = trOut.id === "perc"
          ? (trDest.notes || []).filter(function (ex) { return ex.fromStepGrid; })
          : [];
        var cleanedNotes = (trOut.notes || []).map(function (n) {
          var onQ = Number(n.onset_q || 0);
          var duQ = Math.max(0.08, Number(n.dur_q || 0.25));
          var vel = Number(n.velocity || 96);
          return {
            midi: Number(n.midi || 60), onset_q: onQ, dur_q: duQ,
            rawOnsetQ: onQ, rawDurQ: duQ, velocity: vel, rawVel: vel,
            staffOverride: n.staffOverride || null, accPref: n.accPref || null
          };
        });
        trDest.notes = stepGridNotes.length
          ? cleanedNotes.filter(function (cn) { return !stepGridNotes.some(function (sn) { return sn.midi === cn.midi && Math.abs(sn.onset_q - cn.onset_q) < 0.03; }); }).concat(stepGridNotes).sort(function (a, c) { return a.onset_q - c.onset_q; })
          : cleanedNotes;
      });

      var shiftQ = Number((data.stats && data.stats.global_shift_q) || 0);
      if (shiftQ > 0) {
        var qpbShift = Math.max(1, quartersPerBar(getMsMeter()));
        var barShift = Math.round(shiftQ / qpbShift);
        if (barShift > 0) {
          var nextOv = {};
          Object.keys(webMidi.chordOverrides || {}).forEach(function (bKey) {
            var nb = Number(bKey) - barShift;
            if (nb >= 0) { nextOv[nb] = webMidi.chordOverrides[bKey]; }
          });
          webMidi.chordOverrides = nextOv;
          webMidi.subBarChords = (webMidi.subBarChords || []).map(function (sc) {
            return { bar: sc.bar - barShift, beat_q: sc.beat_q, symbol: sc.symbol };
          }).filter(function (sc) { return sc.bar >= 0; });
          var nextSec = {};
          Object.keys(webMidi.sections || {}).forEach(function (sKey) {
            var ns = Math.max(0, Number(sKey) - barShift);
            nextSec[ns] = webMidi.sections[sKey];
          });
          webMidi.sections = Object.keys(nextSec).length ? nextSec : { 0: "verse" };
        }
      }

      if (data.bpm && dom.byId("web-midi-bpm") && Number(data.bpm) !== (practice && practice.running() ? getScoreBpm() : getMsBpm())) {
        dom.byId("web-midi-bpm").value = String(Math.round(Number(data.bpm)));
      }
      if (data.bars && Number(data.bars) > getMsBars()) { setMsBarsValue(data.bars); }
      webMidi.playheadQ = 0;
      renderTrackRack();
      syncWebMidiReadout(null);
      updateConditioningPreview();
      if (webSheetCtrl) {
        if (webSheetCtrl.state) { webSheetCtrl.state.selectedRef = null; }
        webSheetCtrl.invalidate();
      }
      drawWebPianoRoll(0);
      showStatusBanner("Score Cleaned (100% deterministic): " + (data.summary || "Aligned barlines and note lengths."), { showUndoClean: true });
    }).catch(function () {
      ["ms-clean-score-btn", "ms-sheet-clean-btn"].forEach(function (id) {
        var b = dom.byId(id);
        if (b) { b.disabled = false; b.textContent = "Clean Score"; }
      });
      showStatusBanner("Could not reach deterministic score cleaner.", { warn: true });
    });
  }

  /* ---- Starter Examples, Blank Canvas & Share Links ---- */

  function loadTemplateById(tplId, opts) {
    var options = opts || {};
    if (options.startup) {
      if (startupScoreSuperseded) { return Promise.resolve(false); }
    } else {
      startupScoreSuperseded = true;
    }
    var primaryUrl = classroom || resolveApiBase()
      ? ("/static/templates/" + encodeURIComponent(tplId) + ".json")
      : apiUrl("/api/templates/" + encodeURIComponent(tplId));
    return fetch(primaryUrl)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (options.startup && startupScoreSuperseded) { return false; }
        if (!data || !data.ok || !data.session) { throw new Error("Template not found."); }
        applyImportedWebSession(data.session, Object.assign({}, options, { templateId: tplId }));
        renderSongbookCards();
        if (!options.silent) {
          var sTitle = data.title || data.session.title || tplId;
          showStatusBanner("Loaded song: " + sTitle + " (" + data.session.bpm + " BPM " + data.session.meter + ").", { autoHideMs: 7000, showLearnCta: true });
        }
        return true;
      })
      .catch(function () {
        if (!options.silent) { showStatusBanner("Could not load starter score.", { warn: true }); }
        return false;
      });
  }

  function resetToBlankCanvas() {
    invalidateExport();
    if (learnState.active) { exitLearnMode(); }
    stopWebMidiPlaybackOnly();
    if (webMidi.vocalRecording) { stopVocalMicCapture(); }
    if (webMidi.recording) { stopWebMidiRec(); }
    pushUndoSnapshot();
    if (practice) { practice.close(); }
    webMidi.practice = false;
    webMidi.practicePpq = 480;
    webMidi.practicePickup = null;
    webMidi.activeTemplateId = "";
    webMidi.userShrankBars = false;
    restoreExcerpt();
    if (dom.byId("ms-title")) { dom.byId("ms-title").value = "Untitled Arrangement"; }
    if (dom.byId("ms-composer")) { dom.byId("ms-composer").value = ""; }
    if (dom.byId("web-midi-bpm")) { dom.byId("web-midi-bpm").value = "120"; }
    if (dom.byId("ms-meter-only")) { dom.byId("ms-meter-only").value = "4/4"; }
    if (dom.byId("web-midi-key")) { dom.byId("web-midi-key").value = "auto"; }
    if (dom.byId("ms-bars-select")) { dom.byId("ms-bars-select").value = "8"; }
    if (dom.byId("ms-vocal-lyrics")) { dom.byId("ms-vocal-lyrics").value = ""; }
    webMidi.tracks = makeEmptyTrackMap();
    webMidi.customPartIds = [];
    webMidi.stepGrid = makeEmptyStepGrid();
    webMidi.chordOverrides = {};
    webMidi.subBarChords = [];
    webMidi.sections = { 0: "verse", 4: "chorus" };
    webMidi.armedTrack = "lead";
    webMidi.rollViewStartBar = 0;
    setWebPlayheadQ(0, { wrapToZero: true, skipDraw: true });
    renderTrackRack();
    renderWebPianoKeys();
    renderChordPads();
    renderStepSequencerGrid();
    syncWebMidiReadout(null);
    updateConditioningPreview();
    if (webSheetCtrl) { webSheetCtrl.invalidate(); }
    drawWebPianoRoll(0);
    if (dom.byId("web-midi-badge")) {
      dom.byId("web-midi-badge").textContent = "Blank 8-bar canvas ready";
      dom.byId("web-midi-badge").className = "rec-badge on";
    }
  }

  function createSharePermalink() {
    flushActiveWebMidiNotes();
    if (totalNotesCount() === 0 && Object.keys(webMidi.chordOverrides || {}).length === 0) {
      showStatusBanner("Add notes or chords before creating a Share Link.", { warn: true });
      return;
    }
    var sess = serializeWebMidiSession();
    fetch(apiUrl("/api/share"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: sess })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data || !data.ok) { throw new Error((data && data.message) || "Share failed."); }
      var remoteBase = resolveApiBase();
      var fullUrl = (remoteBase || window.location.origin) + data.path;
      if (!remoteBase && window.history && window.history.replaceState) {
        window.history.replaceState(null, "", data.path);
      }
      var showLink = function () {
        showStatusBanner("Share link: " + fullUrl, { autoHideMs: 10000 });
      };
      /* Say "copied" only when the clipboard write succeeds; Safari also refuses it once the tap's activation expires. */
      var copyLink = function () {
        var write = null;
        try {
          write = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(fullUrl) : null;
        } catch (_clipErr) {
          write = null;
        }
        if (!write || typeof write.then !== "function") {
          showLink();
          return;
        }
        write.then(function () {
          showStatusBanner("Share link copied to clipboard: " + fullUrl, { autoHideMs: 10000 });
        }, showLink);
      };
      if (typeof navigator.share !== "function" || !(navigator.maxTouchPoints > 0)) {
        copyLink();
        return;
      }
      /* Phones open the share sheet. The link is created by a network call first, so the tap's user activation can
         expire (NotAllowedError, mostly Safari); any refusal falls back to the clipboard. Closing the sheet keeps the
         link on screen. */
      navigator.share({ title: String(sess.title || "My song") + " | eleMusic Free MIDI Studio", url: fullUrl })
        .then(function () {
          showStatusBanner("Shared: " + fullUrl, { autoHideMs: 10000 });
        })
        .catch(function (shareErr) {
          if (shareErr && shareErr.name === "AbortError") {
            showLink();
            return;
          }
          copyLink();
        });
    }).catch(function (err) {
      showStatusBanner(err.message || "Could not create Share Link.", { warn: true });
    });
  }

  /* ---- Bind All UI Controls & Shortcuts ---- */

  // Keep a single group open, without moving the controls or replacing their state.
  function setStudioPanel(id) {
    if (!academyEditor) return;
    academyEditor.querySelectorAll("[data-studio-panel]").forEach(function (button) {
      var panel = dom.byId(button.getAttribute("aria-controls"));
      panel.hidden = panel.id !== id;
      button.setAttribute("aria-expanded", String(!panel.hidden));
    });
  }

  function bindStudioPanels() {
    if (!academyEditor) return;
    academyEditor.querySelectorAll("[data-studio-panel]").forEach(function (button) {
      var id = button.getAttribute("aria-controls");
      button.addEventListener("click", function () {
        setStudioPanel(dom.byId(id).hidden ? id : null);
      });
      function close(ev) {
        if (ev.key === "Escape" && !dom.byId(id).hidden) {
          ev.stopPropagation();
          setStudioPanel(null);
          button.focus();
        }
      }
      button.addEventListener("keydown", close);
      dom.byId(id).addEventListener("keydown", close);
    });
    ["ms-practice-open", "ms-play-a-song", "ms-songbook-btn"].forEach(function (id) {
      var button = dom.byId(id);
      if (button) button.addEventListener("click", function () { setStudioPanel(null); });
    });
  }

  // A select's change event arrives after its value changes. Remember the last
  // committed control values across loads, edits, history traversal and drafts.
  var timingFields = ["ms-meter-only", "ms-bars-select", "web-midi-key", "ms-q-grid",
    "ms-q-strength", "ms-swing", "web-midi-bpm", "ms-tempo-marking"];
  var lastTiming = {}, pendingTempo = null, rangeFrame = 0;

  function rememberTiming() {
    timingFields.forEach(function (id) {
      var input = dom.byId(id);
      if (input) lastTiming[id] = input.value;
    });
  }

  // This is deliberately a small, local command language. Reject an entire
  // request if any clause is unknown or would drop a note.
  function reviewScoreEdit(text, next) {
    var detected = next.key === "auto";
    var source = detected ? detectWebMidiKeyCode() : next.key;
    var minor = source.endsWith("m");
    var interval = null, bpm = null;
    var request = text.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]$/, "");
    var unknown = "Try “transpose up 2 semitones” or “set tempo to 96 BPM”. Use one of each at most.";
    if (!request || request.length > 100) throw Error(unknown);
    request.split(" and ").forEach(function (clause) {
      var slower = clause.startsWith("slow it to ");
      if (slower) clause = "set tempo to " + clause.slice("slow it to ".length);
      var tempo = /^(?:(?:set |change )?(?:the )?(?:tempo|bpm) (?:to )?)?(\d{2,3}) bpm$/.exec(clause) ||
        /^(?:set |change )?(?:the )?(?:tempo|bpm) (?:to )?(\d{2,3})$/.exec(clause);
      if (tempo && bpm === null) {
        bpm = Number(tempo[1]);
        if (slower && bpm > next.bpm) throw Error("Choose a lower tempo to slow this score.");
        if (bpm < 36 || bpm > 260) throw Error("Choose a tempo from 36 to 260 BPM.");
        return;
      }
      if (interval !== null) throw Error(unknown);
      var move = /^(?:(?:transpose|move) (?:(?:it|this) )?)?(up|down) (a|an|one|two|\d{1,2}) (semitones?|half steps?|whole steps?|octave)$/.exec(clause);
      var key = /^transpose to ([a-g][#b]?)(m| minor| major)?$/.exec(clause);
      if (move) {
        var steps = ({a:1, an:1, one:1, two:2})[move[2]] || Number(move[2]);
        interval = steps * (move[3] === "octave" ? 12 : move[3].startsWith("whole") ? 2 : 1);
        if (interval < 1 || interval > 12) throw Error("Transpose by 1 to 12 semitones at a time.");
        if (move[1] === "down") interval *= -1;
      } else if (key) {
        if (key[2] && (key[2] !== " major") !== minor) throw Error("Transposing keeps the original major or minor mode.");
        var root = normalizeWebKeyCode(key[1][0].toUpperCase() + key[1].slice(1));
        if (!Number.isInteger(KEY_ROOT_PC[root])) throw Error("Choose a supported key.");
        interval = (KEY_ROOT_PC[root] - KEY_ROOT_PC[source] + 18) % 12 - 6;
      } else {
        throw Error(unknown);
      }
    });
    var summary = [];
    if (interval) {
      if (source === "pent") throw Error("Select a major or minor key signature before transposing.");
      if (next.humanize) throw Error("Turn off Humanize before transposing to keep your note timing.");
      var destination = Array.from(dom.byId("web-midi-key").options, function (o) { return o.value; }).find(function (key) {
        return key !== "pent" && key.endsWith("m") === minor && KEY_ROOT_PC[key] === (KEY_ROOT_PC[source] + interval + 12) % 12;
      });
      if (!destination) throw Error("Choose a supported major or minor key signature.");
      var count = 0;
      Object.entries(next.tracks).forEach(function (entry) {
        var track = entry[1];
        if (tidIsPerc(entry[0], track.patch)) return;
        track.notes.forEach(function (note) {
          note.midi += interval;
          if (!Number.isInteger(note.midi) || note.midi < 21 || note.midi > 108)
            throw Error("This would move a note outside the piano range A0 to C8. Choose a smaller change.");
          delete note.accPref;
          count++;
        });
      });
      if (!count) throw Error("Add pitched notes before transposing.");
      function chord(symbol) {
        if (/^N\.?C\.?$/i.test(symbol)) return symbol;
        var match = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(symbol);
        function shifted(name) {
          var pc = KEY_ROOT_PC[normalizeWebKeyCode(name)];
          if (!Number.isInteger(pc)) throw Error("Check your chord labels before transposing.");
          var destPc = (pc + interval + 12) % 12;
          var flats = ["F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"];
          return (flats.includes(destination) ? FLAT_SPELL : SHARP_SPELL)[destPc] || NOTE_NAMES[destPc];
        }
        if (!match) throw Error("Check your chord labels before transposing.");
        return shifted(match[1]) + match[2] + (match[3] ? "/" + shifted(match[3]) : "");
      }
      for (var bar in next.chordOverrides) next.chordOverrides[bar] = chord(next.chordOverrides[bar]);
      next.subBarChords.forEach(function (item) { item.symbol = chord(item.symbol); });
      next.key = destination;
      summary.push((detected ? "Estimated " : "") + KEY_FULL_NAME[source] + " to " + KEY_FULL_NAME[destination] +
        ". Move " + count + " pitched notes " + (interval > 0 ? "up " : "down ") + Math.abs(interval) +
        " semitone" + (Math.abs(interval) === 1 ? "" : "s") + " across all tracks. Drums stay unchanged.");
    }
    if (bpm && bpm !== next.bpm) {
      summary.push("Tempo from " + next.bpm + " to " + bpm + " BPM.");
      next.bpm = bpm;
    }
    if (!summary.length) throw Error("Your score already matches that request.");
    return summary.join(" ");
  }

  function bindWordEditor() {
    var input = dom.byId("ms-word-edit"), actions = dom.byId("ms-edit-actions");
    var preview = dom.byId("ms-edit-preview"), undo = dom.byId("ms-undo-edit");
    var proposal = null, lastEdit = null, bus = null, timeout = 0;
    function silence() {
      clearTimeout(timeout);
      if (bus) { bus.disconnect(); bus = null; }
    }
    function clear(message) {
      silence();
      proposal = null;
      actions.hidden = true;
      undo.hidden = true;
      preview.textContent = message;
    }
    function ready() {
      if (webMidi.recording || webMidi.vocalRecording || webMidi.playingBack || learnState.active) {
        clear("Stop playback, recording or Learn mode before editing.");
        return false;
      }
      return true;
    }
    function review() {
      if (!ready()) return;
      clear("");
      var source = captureUndoSnapshot();
      var copy = JSON.parse(JSON.stringify(source));
      try {
        var summary = reviewScoreEdit(input.value, copy);
        proposal = { source: source, next: copy, summary: summary };
        preview.textContent = summary + " Compare the opening notes before applying.";
        actions.hidden = false;
      } catch (e) { clear(e.message); }
    }
    function current() {
      if (!proposal || !ready()) return false;
      if (JSON.stringify(captureUndoSnapshot()) !== JSON.stringify(proposal.source)) {
        clear("Your score changed. Review the edit again.");
        return false;
      }
      return true;
    }
    function audition(edited) {
      if (!current()) return;
      silence();
      var score = edited ? proposal.next : proposal.source;
      var ctx = unlockAudioCtx();
      if (!ctx) { preview.textContent = "Audio unavailable. Check the browser’s audio settings."; return; }
      var notes = [];
      var solo = Object.values(score.tracks).some(function (t) { return t.solo; });
      Object.entries(score.tracks).forEach(function (pair) {
        if (pair[1].mute || pair[1].volume === 0 || (solo && !pair[1].solo)) return;
        pair[1].notes.forEach(function (note) {
          notes.push({ id: pair[0], note: note });
        });
      });
      notes.sort(function (a, b) { return a.note.onset_q - b.note.onset_q; });
      bus = ctx.createGain();
      bus.connect(getPianoOut(ctx));
      var origin = ctx.currentTime + .06, played = 0;
      for (var item of notes) {
        var note = item.note;
        var offset = (note.onset_q - notes[0].note.onset_q) * 60 / score.bpm;
        if (offset >= 6 || played >= 96) break;
        if (playTrackVoice(item.id, note.midi, note.velocity, origin + offset, Math.min(6 - offset, note.dur_q * 60 / score.bpm), bus)) played++;
      }
      timeout = setTimeout(silence, 6500);
      preview.textContent = proposal.summary + (played ? (edited ? " Playing edit." : " Playing original.") : " No audible notes. Check the track mutes.");
    }
    input.addEventListener("input", function () { clear(""); });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); review(); }
    });
    dom.byId("ms-review-edit").onclick = review;
    dom.byId("ms-hear-before").onclick = function () { audition(false); };
    dom.byId("ms-hear-after").onclick = function () { audition(true); };
    dom.byId("ms-cancel-edit").onclick = function () { clear("Canceled. No edits applied."); input.focus(); };
    dom.byId("ms-apply-edit").onclick = function () {
      if (!current()) return;
      pushUndoSnapshot();
      lastEdit = webMidi.undoStack[webMidi.undoStack.length - 1];
      restoreSnapshot(proposal.next);
      clear("Applied. " + proposal.summary);
      undo.hidden = false;
      undo.focus();
    };
    undo.onclick = function () {
      if (!ready()) return;
      if (webMidi.undoStack[webMidi.undoStack.length - 1] !== lastEdit) {
        clear("You made another change. Use the editor’s Undo to step back.");
        return;
      }
      dom.byId("web-midi-undo").click();
      clear("Edit undone.");
      input.focus();
    };
    window.addEventListener("pagehide", silence);
  }

  function bindScoreEdits() {
    rememberTiming();
    var tempo = dom.byId("web-midi-bpm");
    tempo.addEventListener("input", function () {
      if (pendingTempo === null) pendingTempo = lastTiming[tempo.id];
    });
    timingFields.forEach(function (id) {
      var field = dom.byId(id);
      if (!field) return;
      field.addEventListener("change", function () {
        var before = field === tempo && pendingTempo !== null ? pendingTempo : lastTiming[id];
        if (field === tempo) {
          pendingTempo = null;
          if (!tempo.value || !tempo.validity.valid) {
            tempo.value = before;
            reanchorLiveTransportBpm(getScoreBpm());
            showStatusBanner("Use a whole number from 36 to 260 BPM. The original tempo is unchanged.", { warn: true });
            updateConditioningPreview();
            return;
          }
        }
        var after = field.value;
        if (before === after) return;
        // Capture all dependent values, including bars inferred from the old meter.
        field.value = before;
        try { pushUndoSnapshot(); } finally { field.value = after; }
        lastTiming[id] = after;
        syncWebMidiReadout(null);
      });
    });
    var tools = dom.byId("ms-edit-tools");
    if (!tools) return;
    bindWordEditor();
    ["ms-range-from", "ms-range-to"].forEach(function (id) {
      dom.byId(id).addEventListener("input", function () {
        if (!academyEditor) {
          scoreExcerpt.edited = true;
          scoreExcerpt.first = dom.byId("ms-range-from").value;
          scoreExcerpt.last = dom.byId("ms-range-to").value;
        }
        previewMidiRange();
      });
    });
    dom.byId("ms-range-export").addEventListener("click", exportMidiRange);
    var timingButton = document.querySelector('[aria-controls="studio-timing"]');
    if (timingButton) timingButton.addEventListener("click", previewMidiRange);
  }

  function bindAllControls() {
    bindStudioPanels();
    bindScoreEdits();
    /* Keyboard Control, Keyboard Map & Note Names Toggles */
    if (dom.byId("ms-kbd-toggle-btn")) {
      dom.byId("ms-kbd-toggle-btn").addEventListener("click", function () {
        unlockAudioCtx();
        toggleKeyboardControl();
      });
    }
    ["ms-kbd-map-btn", "ms-kbd-map-top-btn", "ms-kbd-map-sheet-btn"].forEach(function (id) {
      var mb = dom.byId(id);
      if (mb) {
        mb.addEventListener("click", function () {
          unlockAudioCtx();
          toggleKeyboardMapMode();
        });
      }
    });
    ["ms-note-labels-btn", "ms-note-labels-top-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (b) {
        b.addEventListener("click", function () {
          toggleNoteNamesOnKeys();
          drawWebPianoRoll();
        });
      }
    });
    if (dom.byId("ms-kbd-help-btn") && dom.byId("ms-kbd-cheatsheet")) {
      dom.byId("ms-kbd-help-btn").addEventListener("click", function () {
        var box = dom.byId("ms-kbd-cheatsheet");
        box.hidden = !box.hidden;
        dom.byId("ms-kbd-help-btn").setAttribute("aria-expanded", String(!box.hidden));
        dom.byId("ms-kbd-help-btn").classList.toggle("on", !box.hidden);
      });
    }
    if (dom.byId("ms-kbd-cheatsheet-close")) {
      dom.byId("ms-kbd-cheatsheet-close").addEventListener("click", function () {
        dom.byId("ms-kbd-cheatsheet").hidden = true;
        if (dom.byId("ms-kbd-help-btn")) {
          dom.byId("ms-kbd-help-btn").setAttribute("aria-expanded", "false");
          dom.byId("ms-kbd-help-btn").classList.remove("on");
        }
      });
    }

    /* Starter Templates, Casio Songbook, Blank Score & File Import + Drag-and-Drop */
    if (dom.byId("ms-template-select")) {
      dom.byId("ms-template-select").addEventListener("change", function () {
        unlockAudioCtx();
        var tid = dom.byId("ms-template-select").value || "ode-to-joy";
        loadTemplateById(tid);
      });
    }
    if (dom.byId("ms-load-template-btn")) {
      dom.byId("ms-load-template-btn").addEventListener("click", function () {
        unlockAudioCtx();
        var tid = (dom.byId("ms-template-select") && dom.byId("ms-template-select").value) || "ode-to-joy";
        loadTemplateById(tid);
      });
    }
    if (dom.byId("ms-songbook-btn")) {
      dom.byId("ms-songbook-btn").addEventListener("click", function () {
        toggleSongbookDrawer();
      });
    }
    if (dom.byId("ms-songbook-close")) {
      dom.byId("ms-songbook-close").addEventListener("click", function () {
        toggleSongbookDrawer(false);
      });
    }
    document.querySelectorAll(".ms-sb-filter").forEach(function (btn) {
      btn.addEventListener("click", function () {
        learnState.songbookFilter = btn.getAttribute("data-sb-filter") || "all";
        document.querySelectorAll(".ms-sb-filter").forEach(function (b) { b.classList.toggle("on", b === btn); });
        renderSongbookCards();
      });
    });

    /* Casio Key-Lights & Step-Up Learn Mode Controls */
    if (dom.byId("ms-keylights-btn")) {
      var syncKeyLightsBtn = function () {
        var kb = dom.byId("ms-keylights-btn");
        if (!kb) { return; }
        kb.classList.toggle("on", webMidi.keyLightsOn);
        kb.setAttribute("aria-pressed", String(webMidi.keyLightsOn));
        kb.textContent = "Key Lights: " + (webMidi.keyLightsOn ? "On" : "Off");
      };
      syncKeyLightsBtn();
      dom.byId("ms-keylights-btn").addEventListener("click", function () {
        webMidi.keyLightsOn = !webMidi.keyLightsOn;
        prefWrite("elemusic-keylights-v1", webMidi.keyLightsOn ? "on" : "off");
        syncKeyLightsBtn();
        syncCasioKeyLights(webMidi.playheadQ || 0);
      });
    }
    if (dom.byId("ms-banner-learn-btn")) {
      dom.byId("ms-banner-learn-btn").addEventListener("click", function () {
        showStatusBanner("");
        enterLearnMode("wait");
      });
    }
    if (dom.byId("ms-learn-toggle-btn")) {
      dom.byId("ms-learn-toggle-btn").addEventListener("click", function () {
        if (learnState.active) { exitLearnMode(); } else { enterLearnMode("wait"); }
      });
    }
    document.querySelectorAll(".ms-learn-mode-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        unlockAudioCtx();
        setLearnStageMode(btn.getAttribute("data-learn-mode") || "wait");
      });
    });
    if (dom.byId("ms-learn-hand")) {
      dom.byId("ms-learn-hand").addEventListener("change", function () {
        learnState.hand = dom.byId("ms-learn-hand").value || "rh";
        if (learnState.active) { restartLearnPass(); }
      });
    }
    if (dom.byId("ms-learn-speed")) {
      dom.byId("ms-learn-speed").addEventListener("change", function () {
        learnState.speed = Number(dom.byId("ms-learn-speed").value) || 1.0;
        if (learnState.active && (learnState.mode === "watch" || learnState.mode === "flow") && webMidi.playingBack) {
          reanchorLiveTransportBpm(Math.max(24, Math.min(320, Math.round(getScoreBpm() * learnState.speed * 10) / 10)));
        }
      });
    }
    if (dom.byId("ms-learn-loop")) {
      dom.byId("ms-learn-loop").addEventListener("change", function () {
        learnState.loopBarsSetting = dom.byId("ms-learn-loop").value || "all";
        learnState.loopStartBar = learnState.loopBarsSetting === "all" ? -1 : 0;
        if (learnState.active) { restartLearnPass(); }
      });
    }
    if (dom.byId("ms-learn-loop-prev")) {
      dom.byId("ms-learn-loop-prev").addEventListener("click", function () {
        var span = Math.max(1, Number(learnState.loopBarsSetting) || 2);
        learnState.loopStartBar = Math.max(0, (learnState.loopStartBar || 0) - span);
        if (learnState.active) { restartLearnPass(); }
      });
    }
    if (dom.byId("ms-learn-loop-next")) {
      dom.byId("ms-learn-loop-next").addEventListener("click", function () {
        var span = Math.max(1, Number(learnState.loopBarsSetting) || 2);
        var maxStart = Math.max(0, getMsBars() - span);
        learnState.loopStartBar = Math.min(maxStart, (learnState.loopStartBar || 0) + span);
        if (learnState.active) { restartLearnPass(); }
      });
    }
    if (dom.byId("ms-learn-score-hints")) {
      var syncScoreHintsBtn = function () {
        var hb = dom.byId("ms-learn-score-hints");
        if (!hb) { return; }
        hb.classList.toggle("on", learnState.showScoreKeycaps);
        hb.setAttribute("aria-pressed", String(learnState.showScoreKeycaps));
        hb.textContent = "Score Keycaps: " + (learnState.showScoreKeycaps ? "On" : "Off");
      };
      syncScoreHintsBtn();
      dom.byId("ms-learn-score-hints").addEventListener("click", function () {
        learnState.showScoreKeycaps = !learnState.showScoreKeycaps;
        prefWrite("elemusic-score-keycaps-v1", learnState.showScoreKeycaps ? "on" : "off");
        syncScoreHintsBtn();
        drawWebPianoRoll();
      });
    }
    if (dom.byId("ms-learn-restart-btn")) {
      dom.byId("ms-learn-restart-btn").addEventListener("click", function () {
        unlockAudioCtx();
        restartLearnPass();
      });
    }
    if (dom.byId("ms-learn-skip-btn")) {
      dom.byId("ms-learn-skip-btn").addEventListener("click", skipCurrentLearnStep);
    }
    if (dom.byId("ms-learn-exit-btn")) {
      dom.byId("ms-learn-exit-btn").addEventListener("click", exitLearnMode);
    }
    if (dom.byId("ms-learn-again-btn")) {
      dom.byId("ms-learn-again-btn").addEventListener("click", function () {
        unlockAudioCtx();
        restartLearnPass();
      });
    }
    if (dom.byId("ms-learn-faster-btn")) {
      dom.byId("ms-learn-faster-btn").addEventListener("click", function () {
        unlockAudioCtx();
        var spSel = dom.byId("ms-learn-speed");
        var nextSp = learnState.speed < 0.75 ? "0.75" : (learnState.speed < 1.0 ? "1" : "1.25");
        learnState.speed = Number(nextSp);
        if (spSel) { spSel.value = nextSp; }
        if (learnState.mode === "wait") {
          setLearnStageMode("flow");
        } else {
          restartLearnPass();
        }
      });
    }
    if (dom.byId("ms-learn-next-song-btn")) {
      dom.byId("ms-learn-next-song-btn").addEventListener("click", function () {
        toggleSongbookDrawer(true);
      });
    }
    if (dom.byId("ms-new-blank-btn")) {
      dom.byId("ms-new-blank-btn").addEventListener("click", resetToBlankCanvas);
    }
    var micLink = dom.byId("ms-import-mic");
    if (micLink && !classroom) micLink.addEventListener("click", function () {
      setStudioPanel(null);
      document.querySelector('[data-ms-deck="vocal"]').click();
      dom.byId("ms-vocal-rec-btn").focus();
      dom.byId("ms-vocal-deck").scrollIntoView({block:"center"});
    });
    ["ms-import-open-btn", "ms-import-open-top"].forEach(function (id) {
      var btn = dom.byId(id);
      if (btn && !btn.hasAttribute("data-studio-panel") && dom.byId("ms-import-file")) {
        btn.addEventListener("click", function () {
          dom.byId("ms-import-file").value = "";
          dom.byId("ms-import-file").click();
        });
      }
    });
    if (dom.byId("ms-import-file")) {
      dom.byId("ms-import-file").addEventListener("change", function (ev) {
        var f = ev.target && ev.target.files && ev.target.files[0];
        if (f) {
          setStudioPanel(null);
          importScoreOrMidiFile(f);
        }
      });
    }
    if (dom.byId("ms-import-cancel-btn")) {
      dom.byId("ms-import-cancel-btn").addEventListener("click", function () {
        if (webMidi.importAbort) { webMidi.importAbort.abort(); }
      });
    }
    var shell = dom.byId("workstation-shell");
    if (shell) {
      shell.addEventListener("dragover", function (ev) {
        ev.preventDefault();
        shell.classList.add("drag-over");
      });
      shell.addEventListener("dragleave", function () { shell.classList.remove("drag-over"); });
      shell.addEventListener("drop", function (ev) {
        ev.preventDefault();
        shell.classList.remove("drag-over");
        var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (!f) return;
        // Dragging a file bypasses the chooser and its upload disclosure.
        if (!isLocalRecording(f) && academyEditor && !classroom && dom.byId("studio-import").hidden &&
            !window.confirm(dom.byId("ms-import-privacy").textContent + "\n\nImport this file?")) return;
        importScoreOrMidiFile(f);
      });
      function draftInput(event) {
        // A picker change is not a project edit. Commit only a successful import.
        if (!event.target.closest("#ms-edit-tools, #ms-import-file, #ms-template-select")) markMidiDraftChanged();
      }
      shell.addEventListener("input", draftInput);
      shell.addEventListener("change", draftInput);
    }

    /* Exports (.MIDI, .MID, Harmony .MIDI, Sheet Music PDF/MusicXML/MXL/SVG/PNG/ABC/WAV/JSON, Share Link) */
    var reviseSong = dom.byId("ms-revise-song");
    if (reviseSong) reviseSong.addEventListener("click", function () {
      exportMidiFile(".midi", false, true);
      var banner = dom.byId("ms-status-banner");
      if (banner && !banner.hidden) {
        banner.scrollIntoView({block: "nearest"});
        var workspace = dom.byId("ms-banner-revise");
        if (workspace && !workspace.hidden) workspace.focus({preventScroll: true});
      }
    });
    ["ms-export-midi-top", "ms-export-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (b) { b.addEventListener("click", function () { exportMidiFile(".midi", false); }); }
    });
    ["ms-export-mid-top", "ms-export-mid-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (b) { b.addEventListener("click", function () { exportMidiFile(".mid", false); }); }
    });
    if (dom.byId("ms-export-backing-btn")) {
      dom.byId("ms-export-backing-btn").addEventListener("click", function () { exportMidiFile(".midi", true); });
    }
    if (dom.byId("ms-export-pdf-top")) {
      dom.byId("ms-export-pdf-top").addEventListener("click", function () { runSheetOrAudioExport("pdf"); });
    }
    if (dom.byId("ms-export-xml-top")) {
      dom.byId("ms-export-xml-top").addEventListener("click", function () { runSheetOrAudioExport("musicxml"); });
    }
    if (dom.byId("ms-export-sheet-btn")) {
      dom.byId("ms-export-sheet-btn").addEventListener("click", function () {
        var fmt = (dom.byId("ms-export-sheet-fmt") && dom.byId("ms-export-sheet-fmt").value) || "pdf";
        runSheetOrAudioExport(fmt);
      });
    }
    if (dom.byId("ms-sheet-pdf-btn")) { dom.byId("ms-sheet-pdf-btn").addEventListener("click", function () { runSheetOrAudioExport("pdf"); }); }
    if (dom.byId("ms-sheet-xml-btn")) { dom.byId("ms-sheet-xml-btn").addEventListener("click", function () { runSheetOrAudioExport("musicxml"); }); }
    if (dom.byId("ms-sheet-mxl-btn")) { dom.byId("ms-sheet-mxl-btn").addEventListener("click", function () { runSheetOrAudioExport("mxl"); }); }
    if (dom.byId("ms-sheet-svg-btn")) { dom.byId("ms-sheet-svg-btn").addEventListener("click", function () { runSheetOrAudioExport("svg"); }); }
    if (dom.byId("ms-share-btn")) { dom.byId("ms-share-btn").addEventListener("click", createSharePermalink); }

    /* Track Rack, Synth Strip & Rename */
    if (dom.byId("ms-add-part-btn")) {
      dom.byId("ms-add-part-btn").addEventListener("click", function () {
        unlockAudioCtx();
        if (webMidi.customPartIds.length >= 12) {
          showStatusBanner("Up to 12 custom instrument parts are supported.", { warn: true, autoHideMs: 4000 });
          return;
        }
        pushUndoSnapshot();
        var slotNum = 1;
        while (webMidi.tracks["part_" + slotNum]) { slotNum += 1; }
        webMidi.customPartSeq = Math.max(webMidi.customPartSeq, slotNum);
        var tpl = EXTRA_PART_TEMPLATES[(slotNum - 1) % EXTRA_PART_TEMPLATES.length];
        var cid = "part_" + slotNum;
        webMidi.tracks[cid] = {
          id: cid, name: tpl.name, short: tpl.name, tone: tpl.tone, color: tpl.color,
          patch: tpl.patch, role: tpl.role, defaultOct: tpl.defaultOct,
          volume: 0.95, pan: (slotNum % 2 === 0 ? -0.22 : 0.22),
          mute: false, solo: false, notes: [], custom: true, synth: makeDefaultSynth(tpl.patch)
        };
        webMidi.customPartIds.push(cid);
        switchMsDeck("keys");
        selectArmedTrack(cid);
      });
    }
    if (dom.byId("ms-del-part-btn")) {
      dom.byId("ms-del-part-btn").addEventListener("click", function () {
        var tid = webMidi.armedTrack;
        var tr = webMidi.tracks[tid];
        if (!tr || !tr.custom) { return; }
        pushUndoSnapshot();
        delete webMidi.tracks[tid];
        webMidi.customPartIds = webMidi.customPartIds.filter(function (x) { return x !== tid; });
        selectArmedTrack("lead");
        updateConditioningPreview();
        syncWebMidiReadout(null);
      });
    }
    if (dom.byId("web-midi-patch")) {
      dom.byId("web-midi-patch").addEventListener("change", function () {
        var ctx = unlockAudioCtx();
        var tr = getTrack(webMidi.armedTrack);
        if (tr) {
          tr.patch = dom.byId("web-midi-patch").value;
          tr.synth = makeDefaultSynth(tr.patch);
          syncWebSynthStripUI(tr);
        }
        if (ctx) { playTrackVoice(webMidi.armedTrack, webMidi.baseOctave * 12 + 12, 102, ctx.currentTime + 0.01, 0.30); }
        updateConditioningPreview();
        drawWebPianoRoll();
      });
    }
    if (dom.byId("ms-part-role")) {
      dom.byId("ms-part-role").addEventListener("change", function () {
        var tr = getTrack(webMidi.armedTrack);
        if (tr && tr.custom) { tr.role = dom.byId("ms-part-role").value; updateConditioningPreview(); drawWebPianoRoll(); }
      });
    }
    if (dom.byId("ms-track-vol")) {
      dom.byId("ms-track-vol").addEventListener("input", function () {
        var tr = getTrack(webMidi.armedTrack);
        if (tr) {
          tr.volume = Number(dom.byId("ms-track-vol").value || 0) / 100;
          if (tr.volume <= 0.001) { silenceMutedOrUnsoloedVoices(); }
        }
      });
    }
    var renamingTrack = null;
    function finishRename(save) {
      var field = dom.byId("ms-track-name");
      var btn = dom.byId("ms-rename-track-btn");
      if (!renamingTrack || !field || !btn) { return; }
      var tr = webMidi.tracks[renamingTrack];
      renamingTrack = null;
      field.hidden = true;
      btn.hidden = false;
      if (save && tr) {
        var nm = cleanTrackName(field.value);
        if (nm) {
          pushUndoSnapshot();
          tr.displayName = tr.name = tr.short = nm;
          renderTrackRack();
          renderWebPianoKeys();
          syncWebSynthStripUI(tr);
          updateConditioningPreview();
          if (webSheetCtrl) { webSheetCtrl.invalidate(); }
          drawWebPianoRoll();
        }
      }
    }
    if (dom.byId("ms-rename-track-btn") && dom.byId("ms-track-name")) {
      dom.byId("ms-rename-track-btn").addEventListener("click", function () {
        var tr = webMidi.tracks[webMidi.armedTrack];
        if (!tr) { return; }
        renamingTrack = webMidi.armedTrack;
        var field = dom.byId("ms-track-name");
        field.value = tr.short || tr.name || "";
        dom.byId("ms-rename-track-btn").hidden = true;
        field.hidden = false;
        field.focus();
        field.select();
      });
      dom.byId("ms-track-name").addEventListener("blur", function () { finishRename(true); });
      dom.byId("ms-track-name").addEventListener("keydown", function (ev) {
        ev.stopPropagation();
        if (ev.key === "Enter" || ev.key === "Escape") {
          ev.preventDefault();
          finishRename(ev.key === "Enter");
        }
      });
    }

    if (dom.byId("ms-synth-macro")) {
      dom.byId("ms-synth-macro").addEventListener("change", function () {
        var tr = getTrack(webMidi.armedTrack);
        var m = dom.byId("ms-synth-macro").value || "default";
        if (m === "default") {
          tr.synth = makeDefaultSynth(tr.patch);
        } else if (SYNTH_MACROS[m]) {
          var p = SYNTH_MACROS[m];
          tr.synth = { macro: m, cutoff: p.cutoff, reso: p.reso, attack: p.attack, release: p.release, detune: p.detune };
        }
        syncWebSynthStripUI(tr);
        updateActiveWebSynthVoicesLive();
      });
    }
    [["ms-synth-cutoff", "cutoff"], ["ms-synth-reso", "reso"], ["ms-synth-attack", "attack"], ["ms-synth-release", "release"], ["ms-synth-detune", "detune"]].forEach(function (pair) {
      var el = dom.byId(pair[0]);
      if (!el) { return; }
      el.addEventListener("input", function () {
        var tr = getTrack(webMidi.armedTrack);
        if (!tr.synth) { tr.synth = makeDefaultSynth(tr.patch); }
        tr.synth[pair[1]] = Number(el.value || 0);
        tr.synth.macro = "custom";
        syncWebSynthStripUI(tr);
        updateActiveWebSynthVoicesLive();
      });
    });

    /* Decks, Views, Sheet Controls & Tools */
    document.querySelectorAll(".ms-deck-tab").forEach(function (btn) {
      btn.addEventListener("click", function () { switchMsDeck(btn.getAttribute("data-ms-deck")); });
    });
    /* "Play a song" jumps to the piano: open the keys deck first, in case Chord Pads, Drums or Mic is showing. */
    if (dom.byId("ms-play-a-song")) {
      dom.byId("ms-play-a-song").addEventListener("click", function () {
        if (webMidi.activeDeck !== "keys") { switchMsDeck("keys"); }
      });
    }
    document.querySelectorAll(".ms-view-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { setWebMsViewKind(btn.getAttribute("data-ms-view") || "roll"); });
    });
    document.querySelectorAll(".ms-tool-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        webMidi.rollTool = btn.getAttribute("data-roll-tool") || "draw";
        document.querySelectorAll(".ms-tool-btn").forEach(function (b) { b.classList.toggle("on", b === btn); });
      });
    });
    document.querySelectorAll(".web-layout-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        unlockAudioCtx();
        webMidi.layout = btn.getAttribute("data-layout") || "wide";
        renderWebPianoKeys();
      });
    });

    if (dom.byId("ms-sheet-scope")) {
      dom.byId("ms-sheet-scope").addEventListener("change", function () {
        var ctrl = ensureWebSheetController();
        if (ctrl) { ctrl.setScopeKind(dom.byId("ms-sheet-scope").value || "full"); }
      });
    }
    if (dom.byId("ms-tempo-marking")) {
      dom.byId("ms-tempo-marking").addEventListener("change", function () {
        var ctrl = ensureWebSheetController();
        if (ctrl) { ctrl.setTempoPreset(dom.byId("ms-tempo-marking").value || "auto"); }
      });
    }
    document.querySelectorAll(".ms-sheet-dur").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".ms-sheet-dur").forEach(function (b) { setSheetCls(b, "on", b === btn); });
        var ctrl = ensureWebSheetController();
        var dotted = Boolean(dom.byId("ms-sheet-dot-btn") && dom.byId("ms-sheet-dot-btn").classList.contains("on"));
        if (ctrl) { ctrl.applyDurationToSelected(Number(btn.getAttribute("data-sheet-dur") || 0), dotted); }
      });
    });
    if (dom.byId("ms-sheet-dot-btn")) {
      dom.byId("ms-sheet-dot-btn").addEventListener("click", function () {
        var dotBtn = dom.byId("ms-sheet-dot-btn");
        var nextDot = !dotBtn.classList.contains("on");
        setSheetCls(dotBtn, "on", nextDot);
        var durVal = 0;
        document.querySelectorAll(".ms-sheet-dur").forEach(function (b) {
          if (b.classList.contains("on")) { durVal = Number(b.getAttribute("data-sheet-dur") || 0); }
        });
        var ctrl = ensureWebSheetController();
        if (ctrl) { ctrl.applyDurationToSelected(durVal, nextDot); }
      });
    }
    document.querySelectorAll(".ms-sheet-acc").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".ms-sheet-acc").forEach(function (b) { setSheetCls(b, "on", b === btn); });
        var ctrl = ensureWebSheetController();
        if (ctrl) { ctrl.applyAccidentalToSelected(btn.getAttribute("data-sheet-acc") || ""); }
      });
    });
    if (dom.byId("ms-sheet-chords-btn")) {
      dom.byId("ms-sheet-chords-btn").addEventListener("click", function () {
        var ctrl = ensureWebSheetController();
        if (!ctrl) { return; }
        var nextCh = !ctrl.state.showChords;
        setSheetCls(dom.byId("ms-sheet-chords-btn"), "on", nextCh);
        dom.byId("ms-sheet-chords-btn").textContent = nextCh ? "Chords: On" : "Chords: Off";
        ctrl.setShowChords(nextCh);
      });
    }
    if (dom.byId("ms-sheet-paper-btn")) {
      dom.byId("ms-sheet-paper-btn").addEventListener("click", function () {
        var ctrl = ensureWebSheetController();
        if (!ctrl) { return; }
        paperChosen = true;
        displaySheetPaper(ctrl.state.themeName === "ivory" ? "dark" : "ivory");
      });
    }
    if (dom.byId("ms-sheet-layout-btn")) {
      dom.byId("ms-sheet-layout-btn").addEventListener("click", function () {
        var ctrl = ensureWebSheetController();
        if (!ctrl) { return; }
        var nextLayout = ctrl.state.layoutKind === "page" ? "strip" : "page";
        setSheetCls(dom.byId("ms-sheet-layout-btn"), "on", nextLayout === "page");
        dom.byId("ms-sheet-layout-btn").textContent = nextLayout === "page" ? "Layout: Page" : "Layout: Strip";
        setSheetCls(dom.byId("ms-sheet-scroll"), "strip-layout", nextLayout === "strip");
        ctrl.setLayoutKind(nextLayout);
      });
    }

    /* Chord Pads, Drum Grooves, Arpeggiator & Metronome */
    ["ms-chord-ext", "ms-chord-inv", "ms-chord-style"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).addEventListener("change", function () {
          renderChordPads();
          refreshFreeArpPadIfActive();
        });
      }
    });
    var padsBox = dom.byId("ms-chord-pads");
    if (padsBox) {
      padsBox.addEventListener("scroll", updatePadScroll);
      window.addEventListener("resize", updatePadScroll);
      if (dom.byId("ms-pads-prev")) {
        dom.byId("ms-pads-prev").addEventListener("click", function () {
          padsBox.scrollBy({ left: -Math.max(180, Math.round(padsBox.clientWidth * 0.65)), behavior: "smooth" });
        });
      }
      if (dom.byId("ms-pads-next")) {
        dom.byId("ms-pads-next").addEventListener("click", function () {
          padsBox.scrollBy({ left: Math.max(180, Math.round(padsBox.clientWidth * 0.65)), behavior: "smooth" });
        });
      }
      if (dom.byId("ms-pads-position")) {
        dom.byId("ms-pads-position").addEventListener("input", function () {
          var maxS = Math.max(0, padsBox.scrollWidth - padsBox.clientWidth);
          padsBox.scrollLeft = (Number(dom.byId("ms-pads-position").value || 0) / 100) * maxS;
          updatePadScroll();
        });
      }
    }
    if (dom.byId("ms-prog-stamp-btn")) { dom.byId("ms-prog-stamp-btn").addEventListener("click", stampWebProgressionPreset); }
    if (dom.byId("ms-perc-apply-btn")) {
      dom.byId("ms-perc-apply-btn").addEventListener("click", function () {
        unlockAudioCtx();
        var pid = (dom.byId("ms-perc-preset") && dom.byId("ms-perc-preset").value) || "shaker_rim";
        var preset = PERC_GROOVE_PRESETS[pid];
        if (!preset) { return; }
        pushUndoSnapshot();
        webMidi.stepGrid = makeEmptyStepGrid();
        Object.keys(preset).forEach(function (rk) { if (webMidi.stepGrid[rk]) { webMidi.stepGrid[rk] = preset[rk].slice(); } });
        renderStepSequencerGrid();
        syncStepGridToPercTrack();
      });
    }
    if (dom.byId("ms-perc-clear-grid")) {
      dom.byId("ms-perc-clear-grid").addEventListener("click", function () {
        pushUndoSnapshot();
        webMidi.stepGrid = makeEmptyStepGrid();
        webMidi.tracks.perc.notes = (webMidi.tracks.perc.notes || []).filter(function (n) { return !n.fromStepGrid; });
        renderStepSequencerGrid();
        renderTrackRack();
        syncWebMidiReadout(null);
        updateConditioningPreview();
        drawWebPianoRoll();
      });
    }
    ["ms-arp-finish-phrase", "ms-chord-finish-phrase"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).classList.toggle("on", webMidi.finishPhrase);
        dom.byId(id).setAttribute("aria-pressed", String(webMidi.finishPhrase));
        dom.byId(id).addEventListener("click", function () {
          setWebFinishPhrase(!webMidi.finishPhrase);
        });
      }
    });
    if (dom.byId("ms-arp-latch")) {
      dom.byId("ms-arp-latch").addEventListener("click", function () {
        unlockAudioCtx();
        stopFreeWebArpPad();
        webMidi.arpLatch = !webMidi.arpLatch;
        var b = dom.byId("ms-arp-latch");
        b.classList.toggle("on", webMidi.arpLatch);
        b.setAttribute("aria-pressed", String(webMidi.arpLatch));
        b.textContent = webMidi.arpLatch ? "Latch: On" : "Latch";
        if (webMidi.arpLatch) {
          webMidi.physHeldSources.forEach(function (entry) {
            (entry.notes || []).forEach(function (m) {
              if (!webMidi.latchedNotes.some(function (x) { return x.midi === m && x.tid === entry.tid; })) {
                webMidi.latchedNotes.push({
                  midi: m, velocity: entry.velocity || 96, tid: entry.tid,
                  syncopated: entry.syncopated, bassMidi: entry.bassMidi || null
                });
              }
              markWebKeyActive(m, true);
            });
          });
        } else {
          cancelWebArpVoices();
          var latchOffBatch = { undoPushed: false, dirtyTracks: new Set() };
          webMidi.latchedNotes.forEach(function (it) {
            rawWebNoteOff(it.midi, false, it.tid, latchOffBatch);
            if (it.bassMidi) { rawWebNoteOff(it.bassMidi, false, "bass", latchOffBatch); }
            markWebKeyActive(it.midi, false);
          });
          if (latchOffBatch.dirtyTracks.size > 0) {
            latchOffBatch.dirtyTracks.forEach(recomputeTrackQuantize);
            renderTrackRack();
            updateConditioningPreview();
          }
          webMidi.latchedNotes = [];
          webMidi.latchedPadIdx = -1;
          document.querySelectorAll(".ms-chord-pad").forEach(function (c) { setWebPadLatched(c, false); });
          syncWebMidiReadout(null);
          drawWebPianoRoll();
        }
      });
    }
    if (dom.byId("ms-arp-order")) {
      dom.byId("ms-arp-order").addEventListener("change", function () {
        syncWebChordFeelControl();
        if (getWebArpOrder() === "off") {
          stopFreeWebArpPad();
          cancelWebArpVoices();
        } else {
          webMidi.activeVoices.forEach(function (_v, vk) {
            var sp = String(vk).split(":");
            if (sp.length > 1) { rawWebNoteOff(Number(sp[1]), true, sp[0]); }
          });
          ensureWebMasterArpClock();
        }
      });
    }
    if (dom.byId("ms-arp-rate")) {
      dom.byId("ms-arp-rate").addEventListener("change", function () {
        if (webMidi.arpClockActive) {
          cancelWebArpVoices(true);
          ensureWebMasterArpClock();
        }
      });
    }

    ["ms-metro-btn", "ms-sheet-metro-btn"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).addEventListener("click", function () { toggleWebStudioMetronome(); });
      }
    });
    if (dom.byId("ms-click-choice")) {
      dom.byId("ms-click-choice").addEventListener("change", function () {
        var ctx = unlockAudioCtx();
        var mode = dom.byId("ms-click-choice").value;
        if (mode !== "off" && ctx) {
          scheduleClick(ctx, true);
        }
        if (isMetroClickActive()) {
          ensureMetroEngineRunning();
        } else {
          stopMetroEngineIfIdle();
        }
      });
    }
    if (dom.byId("web-midi-tap")) {
      dom.byId("web-midi-tap").addEventListener("click", function () {
        var ctx = unlockAudioCtx();
        if (ctx) { scheduleClick(ctx, webMidi.tapTimes.length === 0); }
        var nowMs = Date.now();
        webMidi.tapTimes = webMidi.tapTimes.filter(function (t) { return nowMs - t < 2600; });
        webMidi.tapTimes.push(nowMs);
        if (webMidi.tapTimes.length >= 2) {
          var sum = 0;
          for (var i = 1; i < webMidi.tapTimes.length; i++) { sum += webMidi.tapTimes[i] - webMidi.tapTimes[i - 1]; }
          var bpm = Math.max(40, Math.min(220, Math.round(60000 / (sum / (webMidi.tapTimes.length - 1)))));
          if (bpm !== getScoreBpm()) {
            pushUndoSnapshot();
            dom.byId("web-midi-bpm").value = String(bpm);
            syncWebMidiReadout(null);
          }
          reanchorLiveTransportBpm(bpm);
          dom.byId("web-midi-tap").textContent = "Tap (" + bpm + " BPM)";
          updateConditioningPreview();
          drawWebPianoRoll();
        }
      });
    }

    /* Clean Score & Undo Clean */
    ["ms-clean-score-btn", "ms-sheet-clean-btn"].forEach(function (id) {
      if (dom.byId(id)) { dom.byId(id).addEventListener("click", runDeterministicScoreClean); }
    });
    if (dom.byId("ms-clean-undo-btn")) {
      dom.byId("ms-clean-undo-btn").addEventListener("click", function () {
        if (midiDraft.temporary && webMidi.undoStack[webMidi.undoStack.length - 1] === midiDraft.temporary.snapshot) {
          returnFromPractice();
          return;
        }
        if (webMidi.undoStack.length) {
          var cur = captureUndoSnapshot();
          var prev = webMidi.undoStack.pop();
          webMidi.redoStack.push(cur);
          restoreSnapshot(prev);
          showStatusBanner("Reverted score cleanup.", { autoHideMs: 4000 });
        }
      });
    }

    /* Octave, Sustain, Freeplay, Quantize, Loop/Overdub & Zoom */
    if (dom.byId("web-midi-oct-down")) {
      dom.byId("web-midi-oct-down").addEventListener("click", function () {
        unlockAudioCtx();
        webMidi.baseOctave = Math.max(1, webMidi.baseOctave - 1);
        renderWebPianoKeys();
        drawWebPianoRoll();
      });
    }
    if (dom.byId("web-midi-oct-up")) {
      dom.byId("web-midi-oct-up").addEventListener("click", function () {
        unlockAudioCtx();
        webMidi.baseOctave = Math.min(6, webMidi.baseOctave + 1);
        renderWebPianoKeys();
        drawWebPianoRoll();
      });
    }
    if (dom.byId("web-midi-sustain")) {
      dom.byId("web-midi-sustain").addEventListener("click", function () {
        unlockAudioCtx();
        webMidi.sustainDown = !webMidi.sustainDown;
        var sb = dom.byId("web-midi-sustain");
        sb.classList.toggle("on", webMidi.sustainDown);
        sb.setAttribute("aria-pressed", String(webMidi.sustainDown));
        sb.textContent = "Sustain: " + (webMidi.sustainDown ? "On" : "Off");
        if (!webMidi.sustainDown) { releaseSustainedWebMidiNotes(); }
      });
    }
    if (dom.byId("ms-freeplay-btn")) {
      dom.byId("ms-freeplay-btn").addEventListener("click", function () {
        unlockAudioCtx();
        setWebFreePlay(!webMidi.freePlay);
      });
    }
    ["ms-q-grid", "ms-q-strength", "ms-swing"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).addEventListener("change", function () {
          recomputeAllQuantizedNotes();
          updateConditioningPreview();
          if (id === "ms-swing" && hasActiveStepGridCells()) {
            syncStepGridToPercTrack();
          } else {
            drawWebPianoRoll();
          }
        });
      }
    });
    ["ms-meter-only", "ms-bars-select", "web-midi-key"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).addEventListener("change", function () {
          if (id === "ms-bars-select") {
            webMidi.userShrankBars = true;
            var maxBarQ = getMsBars() * quartersPerBar(getMsMeter());
            if (webMidi.tracks.perc && webMidi.tracks.perc.notes) {
              webMidi.tracks.perc.notes = webMidi.tracks.perc.notes.filter(function (n) {
                return !n.fromStepGrid || n.onset_q < maxBarQ - 0.01;
              });
            }
            if ((webMidi.playheadQ || 0) >= maxBarQ) {
              setWebPlayheadQ(0, { wrapToZero: true, skipDraw: true });
            }
          }
          if ((id === "ms-bars-select" || id === "ms-meter-only") && hasActiveStepGridCells()) {
            syncStepGridToPercTrack();
          }
          renderWebPianoKeys();
          renderChordPads();
          if (id === "web-midi-key") { refreshFreeArpPadIfActive(); }
          updateConditioningPreview();
          if (webSheetCtrl) { webSheetCtrl.invalidate(); }
          drawWebPianoRoll();
        });
      }
    });
    if (dom.byId("ms-scale-lock")) { dom.byId("ms-scale-lock").addEventListener("change", renderWebPianoKeys); }
    ["ms-legato-btn", "ms-humanize-btn", "ms-loop-btn", "ms-overdub-btn"].forEach(function (id) {
      var b = dom.byId(id);
      if (!b) { return; }
      b.addEventListener("click", function () {
        if (id === "ms-legato-btn" || id === "ms-humanize-btn") {
          pushUndoSnapshot();
          syncWebMidiReadout(null);
        }
        b.classList.toggle("on");
        if (id === "ms-loop-btn") { b.textContent = "Loop: " + (b.classList.contains("on") ? "On" : "Off"); }
        if (id === "ms-legato-btn" || id === "ms-humanize-btn") {
          recomputeAllQuantizedNotes();
        }
        drawWebPianoRoll();
      });
    });
    ["ms-title", "ms-composer", "web-midi-bpm", "ms-vocal-lyrics"].forEach(function (id) {
      var f = dom.byId(id);
      if (f) {
        f.addEventListener("input", function () {
          if (id === "web-midi-bpm") {
            var v = Number(f.value);
            if (v >= 36 && v <= 260) {
              reanchorLiveTransportBpm(practice && practice.running() ? practice.tempoBpm() : v);
              if (practice && practice.running() && webMidi.playingBack) { setWebPlayheadQ(webMidi.playheadQ); }
            }
          }
          if (webSheetCtrl && webSheetCtrl.state.viewKind !== "roll") { webSheetCtrl.invalidate(); }
          updateConditioningPreview();
        });
      }
    });

    if (dom.byId("ms-roll-zoom")) {
      dom.byId("ms-roll-zoom").addEventListener("change", function () {
        ensureWebPlayheadVisible(webMidi.playheadQ || 0);
        drawWebPianoRoll();
      });
    }
    if (dom.byId("ms-roll-prev-btn")) {
      dom.byId("ms-roll-prev-btn").addEventListener("click", function () {
        var c = dom.byId("web-midi-canvas");
        if (!c) { return; }
        var g = getPianoRollGeometry(c);
        if (g.visBars >= g.bars && dom.byId("ms-roll-zoom")) {
          dom.byId("ms-roll-zoom").value = g.bars > 8 ? "8" : "4";
          g = getPianoRollGeometry(c);
        }
        webMidi.rollViewStartBar = Math.max(0, (webMidi.rollViewStartBar || 0) - Math.max(1, Math.floor(g.visBars * 0.5)));
        drawWebPianoRoll();
      });
    }
    if (dom.byId("ms-roll-next-btn")) {
      dom.byId("ms-roll-next-btn").addEventListener("click", function () {
        var c = dom.byId("web-midi-canvas");
        if (!c) { return; }
        var g = getPianoRollGeometry(c);
        if (g.visBars >= g.bars && dom.byId("ms-roll-zoom")) {
          dom.byId("ms-roll-zoom").value = g.bars > 8 ? "8" : "4";
          g = getPianoRollGeometry(c);
        }
        webMidi.rollViewStartBar = Math.max(0, Math.min(g.bars - g.visBars, (webMidi.rollViewStartBar || 0) + Math.max(1, Math.floor(g.visBars * 0.5))));
        drawWebPianoRoll();
      });
    }
    if (dom.byId("ms-roll-size-btn")) {
      dom.byId("ms-roll-size-btn").addEventListener("click", function () {
        webMidi.rollSizeIdx = ((webMidi.rollSizeIdx || 1) + 1) % ROLL_SIZE_PRESETS.length;
        var preset = ROLL_SIZE_PRESETS[webMidi.rollSizeIdx];
        var c = dom.byId("web-midi-canvas");
        if (c) {
          ROLL_SIZE_PRESETS.forEach(function (p) { if (p.cls) { c.classList.remove(p.cls); } });
          if (preset.cls) { c.classList.add(preset.cls); }
          c.height = preset.h;
        }
        var sh = dom.byId("ms-sheet-scroll");
        if (sh) {
          ROLL_SIZE_PRESETS.forEach(function (p) { if (p.cls) { sh.classList.remove(p.cls); } });
          if (preset.cls) { sh.classList.add(preset.cls); }
        }
        dom.byId("ms-roll-size-btn").textContent = preset.label;
        drawWebPianoRoll();
      });
    }

    /* Transport, Undo/Redo, Clear, Test Sound, Vocal Mic & Hardware MIDI */
    ["ms-top-btn", "ms-roll-top-btn"].forEach(function (id) {
      if (dom.byId(id)) { dom.byId(id).addEventListener("click", rewindWebMidiToTop); }
    });
    if (dom.byId("web-midi-play")) { dom.byId("web-midi-play").addEventListener("click", playWebMidiRec); }
    if (dom.byId("web-midi-rec")) { dom.byId("web-midi-rec").addEventListener("click", startWebMidiRec); }
    if (dom.byId("web-midi-stop")) {
      dom.byId("web-midi-stop").addEventListener("click", function () {
        var wasRunning = webMidi.vocalRecording || webMidi.recording || webMidi.playingBack;
        if (webMidi.vocalRecording) { stopVocalMicCapture(); }
        if (webMidi.recording) { stopWebMidiRec(); }
        if (webMidi.playingBack) { stopWebMidiPlaybackOnly(); }
        if (!wasRunning) {
          flushActiveWebMidiNotes();
          silenceAllWebMidiVoices();
          rewindWebMidiToTop();
        }
      });
    }
    if (dom.byId("web-midi-undo")) {
      dom.byId("web-midi-undo").addEventListener("click", function () {
        flushActiveWebMidiNotes();
        if (midiDraft.temporary && webMidi.undoStack[webMidi.undoStack.length - 1] === midiDraft.temporary.snapshot) {
          returnFromPractice();
          return;
        }
        if (webMidi.undoStack.length) {
          var cur = captureUndoSnapshot();
          var snap = webMidi.undoStack.pop();
          webMidi.redoStack.push(cur);
          restoreSnapshot(snap);
        }
      });
    }
    if (dom.byId("ms-redo-btn")) {
      dom.byId("ms-redo-btn").addEventListener("click", function () {
        if (webMidi.redoStack.length) {
          var cur = captureUndoSnapshot();
          var nxt = webMidi.redoStack.pop();
          webMidi.undoStack.push(cur);
          restoreSnapshot(nxt);
        }
      });
    }
    if (dom.byId("ms-clear-track-btn")) {
      dom.byId("ms-clear-track-btn").addEventListener("click", function () {
        pushUndoSnapshot();
        var tr = getTrack(webMidi.armedTrack);
        tr.notes = [];
        if (webMidi.armedTrack === "perc") {
          webMidi.stepGrid = makeEmptyStepGrid();
          renderStepSequencerGrid();
        }
        renderTrackRack();
        syncWebMidiReadout(null);
        updateConditioningPreview();
        drawWebPianoRoll();
      });
    }
    if (dom.byId("web-midi-clear")) {
      dom.byId("web-midi-clear").addEventListener("click", resetToBlankCanvas);
    }
    if (dom.byId("web-midi-test")) {
      dom.byId("web-midi-test").addEventListener("click", function () {
        var ctx = unlockAudioCtx();
        if (!ctx) { return; }
        var root = webMidi.baseOctave * 12 + 12;
        var t0 = ctx.currentTime + 0.02;
        playTrackVoice(webMidi.armedTrack, root, 104, t0, 0.22);
        playTrackVoice(webMidi.armedTrack, root + 4, 100, t0 + 0.12, 0.22);
        playTrackVoice(webMidi.armedTrack, root + 7, 102, t0 + 0.24, 0.28);
        playTrackVoice(webMidi.armedTrack, root + 12, 108, t0 + 0.36, 0.42);
        if (dom.byId("web-midi-badge")) {
          dom.byId("web-midi-badge").textContent = "Sound OK (" + getTrack(webMidi.armedTrack).name + ")";
          dom.byId("web-midi-badge").className = "rec-badge on";
        }
      });
    }
    ["web-midi-usb", "ms-midi-connect-btn"].forEach(function (id) {
      if (dom.byId(id)) {
        dom.byId(id).addEventListener("click", function () {
          unlockAudioCtx();
          connectWebMidiControllers(true);
        });
      }
    });
    if (dom.byId("ms-vocal-rec-btn")) { dom.byId("ms-vocal-rec-btn").addEventListener("click", startVocalMicCapture); }
    if (dom.byId("ms-vocal-stop-btn")) { dom.byId("ms-vocal-stop-btn").addEventListener("click", stopVocalMicCapture); }
    if (dom.byId("ms-vocal-punch-btn")) {
      dom.byId("ms-vocal-punch-btn").addEventListener("click", function () {
        webMidi.vocalPunchIn = !webMidi.vocalPunchIn;
        var b = dom.byId("ms-vocal-punch-btn");
        b.classList.toggle("on", webMidi.vocalPunchIn);
        b.textContent = webMidi.vocalPunchIn ? "Punch-In: Playhead" : "Start: Bar 1.1";
      });
    }

    /* Computer Keyboard Piano, Chord Hotkeys, Octave Z/X, Note Names N, Metronome M & Undo/Redo */
    var held = new Map();
    var heldPadKeys = new Set();
    var appleCapsLock = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
    var lastCapsType = "";
    var lastCapsState = false;
    var releasedCapsDownState = null;
    var capsReleaseTimer = 0;

    releaseHeldKeyboardNotesFn = function () {
      clearTimeout(capsReleaseTimer);
      if (lastCapsType === "keydown") { releasedCapsDownState = lastCapsState; }
      lastCapsType = "";
      held.forEach(function (entry, hk) {
        webNoteOff(entry.midi, false, entry.tid, "kbd_" + hk);
      });
      held.clear();
    };

    function triggerCapsLockPianoNote() {
      if (!webMidi.kbdEnabled || KBD_MAP.capslock === undefined) { return; }
      clearTimeout(capsReleaseTimer);
      if (held.has("capslock")) {
        var prev = held.get("capslock");
        held.delete("capslock");
        webNoteOff(prev.midi, false, prev.tid, "kbd_capslock");
      }
      var playedMidi = webMidi.baseOctave * 12 + 12 + KBD_MAP.capslock;
      var playedTid = webMidi.armedTrack || "lead";
      held.set("capslock", { midi: playedMidi, tid: playedTid });
      unlockAudioCtx();
      webNoteOn(playedMidi, 100, playedTid, "kbd_capslock");
      if (!appleCapsLock) { return; } // Paired hardware events hold the note until keyup.
      capsReleaseTimer = setTimeout(function () {
        if (held.has("capslock")) {
          var cur = held.get("capslock");
          held.delete("capslock");
          webNoteOff(cur.midi, false, cur.tid, "kbd_capslock");
        }
      }, 240);
    }

    function keyboardReservedForControl(ev) {
      var el = ev.target;
      if (ev.key === " " && el && el.closest && el.closest(".ms-view-btn[data-ms-view]")) { return true; }
      if (el && el.closest && el.closest(".site-header, .hero-export-cluster, [data-studio-panel], .studio-options summary") &&
          (ev.key === "Enter" || ev.key === " " || ev.key === "Tab" || ev.key === "Escape")) { return true; }
      return Boolean(el && (el.isContentEditable || (el.closest && el.closest("input, textarea, select, dialog[open], #ms-edit-tools button, #ms-practice-panel button, #ms-practice-paper"))));
    }

    function handleCapsLock(ev) {
      var state = ev.getModifierState("CapsLock");
      if (ev.repeat || (lastCapsType === ev.type && (!appleCapsLock || lastCapsState === state))) { return; }
      // Apple can send only keyup for an off-toggle. Android can flip the flag on an ordinary release.
      var press = ev.type === "keydown" || (appleCapsLock && (lastCapsType !== "keydown" || lastCapsState !== state));
      if (ev.type === "keyup" && releasedCapsDownState === state) { press = false; }
      releasedCapsDownState = null;
      lastCapsType = ev.type;
      lastCapsState = state;
      if (press && webMidi.kbdEnabled && !keyboardReservedForControl(ev) && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        triggerCapsLockPianoNote();
      } else if (ev.type === "keyup" && held.has("capslock")) {
        clearTimeout(capsReleaseTimer);
        var entry = held.get("capslock");
        held.delete("capslock");
        webNoteOff(entry.midi, false, entry.tid, "kbd_capslock");
      }
    }

    window.addEventListener("keydown", function (ev) {
      if (practice && practice.editing()) { return; }
      if (ev.code === "CapsLock" || ev.key === "CapsLock") { handleCapsLock(ev); return; }
      var tag = (ev.target && ev.target.tagName) || "";
      if (keyboardReservedForControl(ev)) { return; }

      if ((ev.metaKey || ev.ctrlKey) && String(ev.key || "").toLowerCase() === "z") {
        ev.preventDefault();
        if (ev.shiftKey) {
          if (dom.byId("ms-redo-btn")) { dom.byId("ms-redo-btn").click(); }
        } else if (dom.byId("web-midi-undo")) {
          dom.byId("web-midi-undo").click();
        }
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey) { return; }

      if (ev.key === "Home") {
        ev.preventDefault();
        rewindWebMidiToTop();
        return;
      }
      if (ev.key === "Tab" && learnState.active && learnState.mode === "wait") {
        ev.preventDefault();
        skipCurrentLearnStep();
        return;
      }
      if (ev.key === "Escape") {
        if (dom.byId("ms-songbook-drawer") && !dom.byId("ms-songbook-drawer").hidden) {
          ev.preventDefault();
          toggleSongbookDrawer(false);
          return;
        }
      }
      if (!learnState.active && webSheetCtrl && webSheetCtrl.handleSelectedNoteKey(ev)) {
        ev.preventDefault();
        return;
      }
      if (ev.key === " ") {
        ev.preventDefault();
        if (webMidi.playingBack || webMidi.recording || webMidi.vocalRecording) {
          if (dom.byId("web-midi-stop")) { dom.byId("web-midi-stop").click(); }
        } else {
          playWebMidiRec();
        }
        return;
      }

      var k = String(ev.key || "").toLowerCase();
      if (k === "n" && !ev.repeat) {
        toggleNoteNamesOnKeys();
        drawWebPianoRoll();
        return;
      }
      if (k === "m" && !ev.repeat) {
        toggleWebStudioMetronome();
        return;
      }
      if (k === "z" && !ev.repeat) {
        if (dom.byId("web-midi-oct-down")) { dom.byId("web-midi-oct-down").click(); }
        return;
      }
      if (k === "x" && !ev.repeat) {
        if (dom.byId("web-midi-oct-up")) { dom.byId("web-midi-oct-up").click(); }
        return;
      }

      if (!webMidi.kbdEnabled) { return; }
      if (k === "enter" && (tag === "A" || tag === "SUMMARY" ||
          (tag === "BUTTON" && !learnState.active && ev.target.matches(":focus-visible")))) { return; }

      var padIdx = CHORD_PAD_HOTKEYS.indexOf(k);
      if (padIdx >= 0 && !heldPadKeys.has(k)) {
        heldPadKeys.add(k);
        unlockAudioCtx();
        var bank = (webMidi.currentChordBank && webMidi.currentChordBank.length) ? webMidi.currentChordBank : buildDiatonicChordBank();
        var padObj = bank[padIdx];
        var card = document.querySelector('.ms-chord-pad[data-pad-idx="' + padIdx + '"]');
        if (padObj) { triggerChordPadDown(padObj, card, "hkpad_" + padIdx, { padIdx: padIdx }); }
        return;
      }

      if (KBD_MAP[k] !== undefined) {
        if (k === "enter" || k === "backspace" || k === "delete" || k === "'" || k === "[" || k === "]" || k === "\\") {
          ev.preventDefault();
        }
        if (!ev.repeat && !held.has(k)) {
          var playedMidi = webMidi.baseOctave * 12 + 12 + KBD_MAP[k];
          var playedTid = webMidi.armedTrack || "lead";
          held.set(k, { midi: playedMidi, tid: playedTid });
          unlockAudioCtx();
          webNoteOn(playedMidi, 100, playedTid, "kbd_" + k);
        }
      }
    }, true);

    window.addEventListener("keyup", function (ev) {
      var k = String(ev.key || "").toLowerCase();
      if (ev.code === "CapsLock" || k === "capslock") { handleCapsLock(ev); return; }
      var padIdx = CHORD_PAD_HOTKEYS.indexOf(k);
      if (padIdx >= 0 && heldPadKeys.has(k)) {
        heldPadKeys.delete(k);
        releaseChordPadUp("hkpad_" + padIdx);
        syncWebChordPadCardActive(padIdx);
      }
      if (KBD_MAP[k] !== undefined && held.has(k)) {
        var entry = held.get(k);
        held.delete(k);
        webNoteOff(entry.midi, false, entry.tid, "kbd_" + k);
      }
    }, true);

    window.addEventListener("blur", function () {
      releaseHeldKeyboardNotesFn();
      heldPadKeys.forEach(function (k) {
        var pIdx = CHORD_PAD_HOTKEYS.indexOf(k);
        if (pIdx >= 0) { releaseChordPadUp("hkpad_" + pIdx); syncWebChordPadCardActive(pIdx); }
      });
      heldPadKeys.clear();
      webMidi.activePointers.forEach(function (m, pid) { webNoteOff(m, false, undefined, "ptr_" + pid); });
      webMidi.activePointers.clear();
      webMidi.activeChordPointers.forEach(function (idx, pid) {
        if (idx >= 0) { releaseChordPadUp("pad_ptr_" + pid); syncWebChordPadCardActive(idx); }
      });
      webMidi.activeChordPointers.clear();
      webMidi.liveDrums.forEach(function (m) { rawWebNoteOff(m, false, "perc"); });
      webMidi.liveDrums.clear();
      document.querySelectorAll(".ms-drum-pad.active").forEach(function (pad) { pad.classList.remove("active"); });
      stopFreeWebArpPad();
    });

    window.addEventListener("pagehide", saveMidiDraftNow);
  }

  window.eleMusicGetCurrentMidiSession = function () {
    flushActiveWebMidiNotes();
    return serializeWebMidiSession();
  };

  window.eleMusicLoadMidiSession = function (sess) {
    if (!sess || typeof sess !== "object") { return false; }
    startupScoreSuperseded = true;
    if (webMidi.importAbort) { webMidi.importAbort.abort(); webMidi.importAbort = null; }
    stopWebMidiPlaybackOnly();
    flushActiveWebMidiNotes();
    applyImportedWebSession(sess);
    if (webSheetCtrl && webSheetCtrl.state.viewKind === "roll") {
      setWebMsViewKind("split");
    }
    showStatusBanner(
      "Loaded clean-room ringtone arrangement (" + totalNotesCount() + " notes" + DOT + (sess.bpm || getMsBpm()) + " BPM" + DOT + (sess.meter || getMsMeter()) + " " + (sess.key || "C") + ").",
      { autoHideMs: 9000, showLearnCta: totalNotesCount() > 0 }
    );
    return true;
  };

  /* A shared link such as /?song=jingle-bells opens that built-in song. Unknown ids fall through to the normal start.
     Like the welcome score, it skips the undo snapshot and the draft mark, so a returning visitor's saved draft
     stays in storage until they edit the linked song. */
  var linkedSongLoad = null;
  function loadLinkedSong(songId) {
    var sel = dom.byId("ms-template-select");
    if (!songId || !sel || !/^[a-z0-9-]{1,48}$/.test(songId)) { return false; }
    var known = Array.prototype.some.call(sel.options, function (opt) { return opt.value === songId; });
    if (!known) { return false; }
    sel.value = songId;
    linkedSongLoad = loadTemplateById(songId, { skipUndo: true, suppressDraft: true });
    return true;
  }

  /* The linked song opened over a saved draft: say so, and offer the draft back before an edit replaces it. */
  function offerSavedDraftOverLinkedSong(savedSnap) {
    Promise.resolve(linkedSongLoad).then(function (loaded) {
      if (!loaded) { return; }
      var btn = dom.byId("ms-restore-draft-btn");
      if (!btn || midiDraft.dirty) { return; }
      var draftTitle = String(savedSnap.title || "Untitled Arrangement");
      showStatusBanner("You have a saved draft: " + draftTitle + ". Editing this song replaces it.", { showRestoreDraft: true });
      btn.onclick = function () {
        if (midiDraft.temporary) {
          returnFromPractice();
          if (midiDraft.temporary) { return; }
        }
        btn.onclick = null;
        btn.hidden = true;
        if (learnState.active) { exitLearnMode(); }
        stopWebMidiPlaybackOnly();
        if (webMidi.vocalRecording) { stopVocalMicCapture(); }
        if (webMidi.recording) { stopWebMidiRec(); }
        restoreSnapshot(savedSnap, true);
        clearTimeout(midiDraft.timer);
        midiDraft.dirty = false;
        renderSongbookCards();
        document.title = "eleMusic Free MIDI Studio: Free Browser MIDI Editor, Sheet Music & .MIDI Export";
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", window.location.pathname + window.location.hash);
        }
        showStatusBanner("");
        showDraftStatus("Restored local draft");
      };
    });
  }

  // A file chosen on the practice guide belongs only to this launch. Never
  // consume the conventional import slot or replace a draft before confirmation.
  function openPracticeHandoff(id) {
    if (!practice) { return; }
    practice.open(true);
    if (classroom) {
      practice.tell("Choose Import PDF or project to open your file on this device. Your current score is unchanged.");
      return;
    }
    function retry() {
      practice.tell("Choose Import parts to reopen the file. Your current score is unchanged.");
    }
    if (!/^[a-f0-9]{32}$/.test(id)) { retry(); return; }
    var request;
    try {
      request = window.indexedDB.open("elemusic_workflow_handoff_v1", 1);
    } catch (_) {
      retry();
      return;
    }
    request.onupgradeneeded = function () { request.transaction.abort(); };
    request.onerror = request.onblocked = retry;
    request.onsuccess = function () {
      var db = request.result;
      if (!db.objectStoreNames.contains("pending_imports")) { db.close(); retry(); return; }
      var tx = db.transaction("pending_imports", "readwrite");
      var store = tx.objectStore("pending_imports");
      var key = "practice:" + id;
      var read = store.get(key);
      store.delete(key);
      tx.onabort = function () { db.close(); retry(); };
      tx.oncomplete = function () {
        db.close();
        var entry = read.result;
        if (dom.byId("ms-practice-panel").hidden || practice.editing()) { return; }
        if (!entry || entry.practice !== true || !Number.isFinite(entry.ts) ||
            entry.ts > Date.now() || Date.now() - entry.ts > 600000 || !(entry.bytes instanceof ArrayBuffer) ||
            entry.bytes.byteLength > 25 * 1024 * 1024 || typeof entry.name !== "string") {
          retry();
          return;
        }
        practice.read(new File([entry.bytes], entry.name, {type: typeof entry.type === "string" ? entry.type : ""}));
      };
    };
  }

  var pendingPracticeOpen = false;
  var pendingStartupLearn = false;
  var pendingLearnAfterImport = false;

  function consumeWorkflowLaunchParams() {
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (_e) {
      return false;
    }
    var launch = params.get("launch") || "";
    var view = params.get("view") || "";
    var song = (params.get("song") || "").toLowerCase();
    var wantRingtone = params.get("ringtone") === "1" || launch === "ringtone";
    var wantPractice = params.get("practice") === "1" || launch === "practice";
    var wantLearn = params.get("learn") === "1" || launch === "learn";
    var linkedSong = (launch === "" || launch === "ringtone" || launch === "learn" || launch === "practice") ? loadLinkedSong(song) : false;
    if (wantPractice && launch !== "handoff") {
      pendingPracticeOpen = true;
    }
    if (!launch && !view && !wantRingtone && !wantLearn && !wantPractice) { return linkedSong; }

    var practiceTransfer = launch === "handoff" && params.get("practice") === "1";
    if (practiceTransfer) {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, "", window.location.pathname + "?practice=1" + window.location.hash);
      }
      openPracticeHandoff(params.get("handoffId") || "");
      return true;
    }

    var keepParams = new URLSearchParams();
    if (linkedSong && song) { keepParams.set("song", song); }
    if (wantPractice && !launch && !song) { keepParams.set("practice", "1"); }
    var cleanQuery = keepParams.toString();
    var nextUrl = window.location.pathname + (cleanQuery ? ("?" + cleanQuery) : "") + window.location.hash;
    if (window.history && window.history.replaceState && (window.location.pathname + window.location.search + window.location.hash) !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }

    if (view === "sheet" || view === "split" || view === "roll") {
      setWebMsViewKind(view);
    }

    if (launch === "blank") {
      startupScoreSuperseded = true;
      var blankBtn = dom.byId("ms-new-blank-btn");
      if (blankBtn) { blankBtn.click(); }
      return true;
    }

    if (launch === "import-dialog") {
      pendingLearnAfterImport = Boolean(wantLearn);
      setTimeout(function () {
        var impBtn = dom.byId("ms-import-open-top");
        if (impBtn) { impBtn.click(); }
      }, 120);
      return false;
    }

    if (launch === "learn" || (wantLearn && launch !== "handoff")) {
      if (linkedSong) {
        Promise.resolve(linkedSongLoad || true).then(function () {
          setTimeout(function () { enterLearnMode("wait"); }, 80);
        });
      } else {
        pendingStartupLearn = true;
      }
      return linkedSong;
    }

    if (launch === "ringtone") {
      setTimeout(function () {
        var rtBtn = dom.byId("ms-retro-ringtone-open-top");
        if (rtBtn) { rtBtn.click(); }
      }, 120);
      return false;
    }

    if (launch === "handoff" && window.indexedDB) {
      startupScoreSuperseded = true;
      var fallbackHandoff = function () {
        loadTemplateById("ode-to-joy", { startup: true, skipUndo: true, suppressDraft: true, silent: true });
        if (wantPractice && practice) { practice.open(true); }
      };
      var req = window.indexedDB.open("elemusic_workflow_handoff_v1", 1);
      req.onerror = fallbackHandoff;
      req.onsuccess = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("pending_imports")) {
          db.close();
          fallbackHandoff();
          return;
        }
        var tx = db.transaction("pending_imports", "readwrite");
        var store = tx.objectStore("pending_imports");
        var getReq = store.get("latest");
        getReq.onerror = fallbackHandoff;
        getReq.onsuccess = function () {
          var rec = getReq.result;
          store.delete("latest");
          if (rec && rec.file) {
            if ((wantPractice || rec.practice) && practice && typeof practice.read === "function") {
              loadTemplateById("ode-to-joy", { startup: true, skipUndo: true, suppressDraft: true, silent: true });
              practice.open(true);
              practice.read(rec.file);
              return;
            }
            Promise.resolve(importScoreOrMidiFile(rec.file)).then(function () {
              if (rec.view === "sheet" || rec.view === "split" || rec.view === "roll") {
                setWebMsViewKind(rec.view);
              }
              if (wantRingtone || rec.ringtone) {
                var rtBtn = dom.byId("ms-retro-ringtone-open-top");
                if (rtBtn) { rtBtn.click(); }
              } else if (wantLearn || rec.learn) {
                enterLearnMode("wait");
              }
            });
          } else {
            fallbackHandoff();
          }
        };
        tx.oncomplete = function () { db.close(); };
      };
      return true;
    }
    return linkedSong;
  }

  function snapshotHasDraft(savedSnap) {
    var hasSavedDraft = false;
    if (savedSnap && typeof savedSnap === "object") {
      if (savedSnap.tracks) {
        Object.keys(savedSnap.tracks).forEach(function (tid) {
          var t = savedSnap.tracks[tid];
          if (t && Array.isArray(t.notes) && t.notes.length > 0) { hasSavedDraft = true; }
        });
      }
      if (savedSnap.lyrics || savedSnap.composer ||
          (savedSnap.customPartIds && savedSnap.customPartIds.length > 0) ||
          (savedSnap.chordOverrides && Object.keys(savedSnap.chordOverrides).length > 0) ||
          (savedSnap.title && savedSnap.title !== "Ode to Joy (Studio Arrangement)" && savedSnap.title !== "Studio Arrangement" && savedSnap.title !== "Untitled Arrangement")) {
        hasSavedDraft = true;
      }
    }
    return hasSavedDraft;
  }

  /* ---- Initialize Workstation ---- */

  // Academy sends only note events after the user chooses to edit in Studio.
  // The random channel is local to this browser origin and never stores notes.
  function receiveAcademyRecording(hasDraft) {
    var id = /^#(academy|transcription)-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(location.hash);
    if (!id || !dom.byId("academy-lessons") || location.pathname !== "/studio") return;
    history.replaceState(null, "", location.pathname + location.search);
    var transcription = id[1] === "transcription";
    if (classroom && transcription) return;
    var maxNotes = transcription ? 12000 : 256;
    var maxStart = transcription ? 600 : 60;
    var maxEnd = transcription ? 600 : 60.1;
    var channel, timer;
    function close() {
      clearTimeout(timer);
      window.removeEventListener("pagehide", close);
      if (channel) {
        channel.onmessage = channel.onmessageerror = null;
        channel.close();
      }
    }
    function failed() {
      close();
      showStatusBanner(transcription
        ? "Could not copy the notes. Keep the transcription tab open and try again."
        : "Could not copy the recording. Keep the practice tab open and try Edit my recording again.", { warn: true });
    }
    try {
      channel = new BroadcastChannel((transcription ? "academy-transcription-" : "academy-piano-") + id[2]);
      channel.onmessageerror = failed;
      timer = setTimeout(failed, 15000);
      window.addEventListener("pagehide", close, { once: true });
      channel.onmessage = function (event) {
        var data = event.data;
        if (!data || !Array.isArray(data.notes) || !data.notes.length || data.notes.length > maxNotes ||
            !Number.isInteger(data.bpm) || data.bpm < 40 || data.bpm > 200) return failed();
        var beat = data.bpm / 60, end = 0, last = 0, notes = [];
        for (var row of data.notes) {
          if (!Array.isArray(row) || row.length !== 4 || !Number.isFinite(row[1]) || !Number.isFinite(row[2])) return failed();
          var pitch = row[0], start = row[1], duration = row[2], velocity = row[3];
          if (!Number.isInteger(pitch) || pitch < 21 || pitch > 108 || start < last || start > maxStart ||
              duration <= 0 || start + duration > maxEnd || !Number.isInteger(velocity) ||
              velocity < 1 || velocity > 127) return failed();
          notes.push({ midi: pitch, onset_q: start * beat, dur_q: duration * beat, velocity: velocity });
          end = Math.max(end, (start + duration) * beat);
          last = start;
        }
        close();
        if ((hasDraft || midiDraft.dirty || startupScoreSuperseded) &&
            !window.confirm(transcription
              ? "Replace this Studio draft with the transcribed notes? Cancel to keep the draft and export it first. Your notes will stay in the transcription tab."
              : "Replace this Studio draft with your practice recording? Cancel to keep the draft and export it first. Your recording will stay in the practice tab.")) {
          showStatusBanner(transcription
            ? "Draft kept. Your notes are still in the transcription tab."
            : "Draft kept. Your recording is still in the practice tab.");
          return;
        }
        stopWebMidiPlaybackOnly();
        applyImportedWebSession({
          title: transcription ? "Transcribed notes" : "Practice recording",
          bpm: data.bpm, bars: Math.max(1, Math.ceil(end / 4)), meter: "4/4",
          tracks: { lead: { notes: notes, patch: "piano" } },
          quantize: { grid: "0", swing: 50, strength: 100, legato_lead: false }
        });
        setWebMsViewKind(transcription ? "roll" : "split");
        showStatusBanner(transcription
          ? "Copied the transcribed notes. Press Play to check pitch and timing, edit the notes or export MIDI to keep a copy."
          : "Copied your practice recording. Press Play to hear it, edit the notes or export MIDI to keep a copy.", { showLearnCta: true });
        dom.byId("ms-status-banner").scrollIntoView({ block: "nearest" });
      };
      channel.postMessage("ready");
    } catch (_e) { failed(); }
  }

  function initFreeMidiStudio() {
    if (!dom.byId("workstation-shell")) { return; }
    ensureWebSheetController();
    renderTrackRack();
    renderWebPianoKeys();
    bindWebStageGlissando();
    bindWebWheelsCanvas();
    bindInteractivePianoRoll();
    renderChordPads();
    renderStepSequencerGrid();
    renderDrumPads();
    syncFreeplayControl();
    syncNoteNamesButtons();
    syncKeyboardControlButton();
    bindAllControls();
    if (window.ElePartPractice && dom.byId("ms-practice-panel")) {
      practice = window.ElePartPractice({
        dom: dom, state: webMidi, tracks: allTrackIds, bars: getMsBars, bpm: getScoreBpm,
        pickup: printedPickup, qpb: function () { return quartersPerBar(getMsMeter()); },
        url: apiUrl, audio: unlockAudioCtx, voice: playSynthVoice, stop: stopWebMidiPlaybackOnly,
        play: playWebMidiRec, seek: setWebPlayheadQ, clean: cleanTrackName, slug: safeSlug,
        download: triggerBlobDownload, snapshot: serializeWebMidiSession, midi: serializeSessionToFormat1MidiBlob,
        undo: pushUndoSnapshot, lesson: function () { return learnState.active; }, endLesson: exitLearnMode,
        tempoChanged: function (value) {
          if (webMidi.playingBack && practice.running()) {
            reanchorLiveTransportBpm(value);
            setWebPlayheadQ(webMidi.playheadQ);
          }
        },
        targetChanged: function () {
          if (learnState.active && learnState.hand === "melody") { restartLearnPass(); }
        },
        temporaryPractice: needsTemporaryPractice,
        commit: function (session) {
          if (webMidi.importAbort) { webMidi.importAbort.abort(); }
          startupScoreSuperseded = true;
          exitLearnMode();
          applyImportedWebSession(session, { rehearsal: true });
        },
        changed: function () {
          renderTrackRack();
          updateConditioningPreview();
          drawWebPianoRoll();
        }
      });
    }
    ensureSongbookLoaded();
    switchMsDeck("keys", true);
    connectWebMidiControllers(false);
    var pianoEntry = window.location.hash === "#ms-keys-deck" && !window.location.search && ["/", "/studio"].includes(window.location.pathname);
    if (!classroom) consumeWorkflowLaunchParams();
    else {
      // A link saved before a hold must not consume the personal handoff slot.
      var entry = new URLSearchParams(window.location.search);
      if (entry.get("launch") === "handoff" && entry.get("practice") === "1") openPracticeHandoff("");
    }

    if (darkScreen) {
      if (darkScreen.addEventListener) { darkScreen.addEventListener("change", followScreen); }
      else if (darkScreen.addListener) { darkScreen.addListener(followScreen); }
    }
    if (window.ResizeObserver && dom.byId("web-midi-canvas")) {
      new ResizeObserver(function () { drawWebPianoRoll(); }).observe(dom.byId("web-midi-canvas"));
    }

    if (practice && dom.byId("ms-practice-panel").hidden &&
        (pendingPracticeOpen || new URLSearchParams(window.location.search).get("practice") === "1")) {
      pendingPracticeOpen = false;
      practice.open(true);
    }
    var mainEl = dom.byId("main-content");
    var sharedSlug = (mainEl && mainEl.getAttribute("data-shared-slug")) || "";
    var returnButton = dom.byId("ms-practice-return");
    if (returnButton) { returnButton.onclick = returnFromPractice; }
    var confirmPractice = dom.byId("ms-practice-confirm");
    if (confirmPractice) { confirmPractice.disabled = true; }
    openLocalDraftDb().then(function (savedSnap) {
      if (confirmPractice) { confirmPractice.disabled = false; }
      var finishStartupLearn = function () {
        receiveAcademyRecording(snapshotHasDraft(savedSnap));
        // A restored draft or starter score can shift the piano after fragment navigation.
        if (pianoEntry && !startupScoreSuperseded && window.location.hash === "#ms-keys-deck" &&
            webMidi.activeDeck === "keys" && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) {
          dom.byId("ms-keys-deck").scrollIntoView({block: "start", behavior: "instant"});
        }
        if (pendingStartupLearn) {
          pendingStartupLearn = false;
          setTimeout(function () { enterLearnMode("wait"); }, 60);
        }
      };
      resolveStartupDraft(savedSnap, sharedSlug);
      if (startupScoreSuperseded) {
        if (midiDraft.dirty) {
          markMidiDraftChanged();
        } else if (linkedSongLoad && snapshotHasDraft(savedSnap)) {
          offerSavedDraftOverLinkedSong(savedSnap);
        }
        finishStartupLearn();
        return;
      }
      function openLocalScore() {
        if (snapshotHasDraft(savedSnap)) {
          restoreSnapshot(savedSnap, true);
          showDraftStatus("Restored local draft");
          finishStartupLearn();
        } else {
          Promise.resolve(loadTemplateById("ode-to-joy", { startup: true, skipUndo: true, suppressDraft: true, silent: true })).then(finishStartupLearn);
        }
      }
      if (sharedSlug) {
        function unavailableShare() {
          if (startupScoreSuperseded) { return; }
          pendingStartupDraft = null;
          var notice = dom.byId("ms-share-unavailable");
          if (notice) { notice.hidden = false; }
          openLocalScore();
        }
        fetch(apiUrl("/api/share/" + encodeURIComponent(sharedSlug)))
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (startupScoreSuperseded) { return; }
            if (data && data.ok && data.session) {
              if (pendingStartupDraft) { beginTemporaryPractice(); }
              applyImportedWebSession(data.session, { skipUndo: true, suppressDraft: true });
              setWebMsViewKind("split");
              showStatusBanner("Opened shared arrangement: " + data.session.title, { autoHideMs: 6000 });
              finishStartupLearn();
            } else {
              unavailableShare();
            }
          })
          .catch(unavailableShare);
        return;
      }

      openLocalScore();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFreeMidiStudio);
  } else {
    initFreeMidiStudio();
  }
})();
