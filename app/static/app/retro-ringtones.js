/* Ringtone playback and export use the browser. Remote recording cleanup requires a separate choice for the selected file. */
(function () {
  "use strict";

  var SR = 22050;
  var TABLE_SIZE = 4096;
  var MASK = TABLE_SIZE - 1;
  var TWO_PI = Math.PI * 2;
  var MAX_CLIP_S = 29.0;
  var DEFAULT_CLIP_S = 24.0;

  var SINE_TBL = new Float32Array(TABLE_SIZE);
  var SQUARE_TBL = new Float32Array(TABLE_SIZE);
  var PULSE25_TBL = new Float32Array(TABLE_SIZE);
  var TRI4_TBL = new Float32Array(TABLE_SIZE);
  var LFSR_NOISE = new Float32Array(16384);

  (function initTables() {
    var i, k, s, stepIdx;
    var odds = [1, 3, 5, 7, 9, 11];
    for (i = 0; i < TABLE_SIZE; i++) {
      SINE_TBL[i] = Math.sin((TWO_PI * i) / TABLE_SIZE);
      s = 0;
      for (k = 0; k < odds.length; k++) {
        s += Math.sin((TWO_PI * odds[k] * i) / TABLE_SIZE) / odds[k];
      }
      SQUARE_TBL[i] = s * (4 / Math.PI) * 0.78;
      PULSE25_TBL[i] = i / TABLE_SIZE < 0.25 ? 1.0 : -0.65;
      stepIdx = Math.floor((i * 32) / TABLE_SIZE);
      TRI4_TBL[i] = stepIdx < 16 ? stepIdx / 7.5 - 1.0 : (31 - stepIdx) / 7.5 - 1.0;
    }
    var reg = 0x7fff;
    for (i = 0; i < LFSR_NOISE.length; i++) {
      var bit = (reg ^ (reg >> 1)) & 1;
      reg = (reg >> 1) | (bit << 14);
      LFSR_NOISE[i] = reg & 1 ? 1.0 : -1.0;
    }
  })();

  var CLASSICS = {
    fur_elise_1810: {
      id: "fur_elise_1810",
      title: "Fur Elise (1810)",
      bpm: 132,
      meter: [3, 4],
      abc: "M:3/4\nL:1/8\nQ:1/4=132\nK:Am\ne^d|e^d eB =dc|A2 zC EA|B2 zE ^GB|c2 zE e^d|e^d eB =dc|A2 zC EA|B2 zE cB|A4 Bc|d2 zG fd|c2 zF ec|B2 zE dB|A2 ze e^d|e^d eB =dc|A2 zC EA|B2 zE cB|A4|]"
    },
    rondo_alla_turca_1783: {
      id: "rondo_alla_turca_1783",
      title: "Turkish March (1783)",
      bpm: 136,
      meter: [2, 4],
      abc: "M:2/4\nL:1/16\nQ:1/4=136\nK:Am\nBA^GA c2z2|dcBc e2z2|fed^c dfed|e2a2 a2a2|ag^fg a2e2|fedc B2e2|dcBc A2c2|B2E2 ^G2E2|BA^GA c2z2|dcBc e2z2|fed^c dfed|e2a2 c'2a2|b2^g2 e2g2|a2e2 c2e2|d2B2 ^G2B2|A4 z4|]"
    },
    entertainer_1902: {
      id: "entertainer_1902",
      title: "The Entertainer (1902)",
      bpm: 144,
      meter: [4, 4],
      abc: "M:4/4\nL:1/8\nQ:1/4=144\nK:C\nd^d|ec' Ec' Ec'3|z2 cd ^de cd|ec' bd g3d|e6 d^d|ec' Ec' Ec'3|z2 ag ^fa c'e'|d'c' ac' d'4|z4 z2 cd|^de cd ec cd|^de cd ec' bd|c'6|]"
    },
    mountain_king_1875: {
      id: "mountain_king_1875",
      title: "Mountain King (1875)",
      bpm: 138,
      meter: [4, 4],
      abc: "M:4/4\nL:1/8\nQ:1/4=138\nK:Bm\nB,C DE ^EF2=E|C=F2E ^DF2z|B,C DE ^EF2B|ge cA e4|B,C DE ^EF2=E|C=F2E ^DF2z|B,C DE ^EF2B|ge fd B4|]"
    },
    ode_to_joy_1824: {
      id: "ode_to_joy_1824",
      title: "Ode to Joy (1824)",
      bpm: 128,
      meter: [4, 4],
      abc: "M:4/4\nL:1/4\nQ:1/4=128\nK:D\nf f g a|a g f e|d d e f|f3/2 e/2 e2|f f g a|a g f e|d d e f|e3/2 d/2 d2|]"
    },
    toccata_d_minor_1708: {
      id: "toccata_d_minor_1708",
      title: "Toccata in Dm (1708)",
      bpm: 116,
      meter: [4, 4],
      abc: "M:4/4\nL:1/16\nQ:1/4=116\nK:Dm\na2ga f2ef d4 ^c4|d8 z4 a2ga|f2ef d2^cd A4 G4|F8 z8|^c2d2 e2f2 g2e2 ^c2A2|d2e2 f2g2 a2f2 d2A2|b2g2 e2^c2 a2f2 d2B2|^c4 A4 d8|]"
    }
  };

  var PHONE_META = {
    id: "razr_realtone",
    label: "2005 Flip-Phone Recording",
    badge: "Original recording",
    desc: "Your selected passage through a small phone speaker, keeping the original voices and instruments."
  };

  var PRESET_META = [
    {
      id: "nokia_mono",
      label: "1999 Brick Phone Mono Buzzer",
      badge: "1-Voice Piezo + RTTTL",
      desc: "Strict monophonic skyline square wave with 2.45 kHz piezo resonance and classic Nokia .rtttl string."
    },
    {
      id: "flip_fm_poly",
      label: "2003 Flip-Phone 16-Voice Poly FM",
      badge: "Yamaha MA-3 2-Op FM",
      desc: "Early-2000s SP-MIDI 2-operator FM bell lead, glassy E-piano chords, slap FM bass, and crispy FM kit."
    },
    {
      id: "chiptune_8bit",
      label: "2005 Pocket 8-Bit Chiptune",
      badge: "Dual Pulse + 55 Hz Arp",
      desc: "Duty-sweep pulse lead, 55 Hz fast arpeggiated chords, 4-bit quantized triangle bass, and LFSR noise drums."
    }
  ];

  var STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var KEY_SHARPS = {
    G: { F: 1 }, EM: { F: 1 },
    D: { F: 1, C: 1 }, BM: { F: 1, C: 1 },
    A: { F: 1, C: 1, G: 1 },
    E: { F: 1, C: 1, G: 1, D: 1 }
  };
  var KEY_FLATS = {
    F: { B: 1 }, DM: { B: 1 },
    BB: { B: 1, E: 1 }, GM: { B: 1, E: 1 },
    EB: { B: 1, E: 1, A: 1 }, CM: { B: 1, E: 1, A: 1 }
  };

  var state = {
    score: null,
    autoWindow: true,
    startSec: 0,
    durSec: DEFAULT_CLIP_S,
    handsetSpeaker: true,
    cleanRipAvailable: false,
    cleanRipSource: null,
    objectUrls: [],
    rendered: null
  };
  var activeCleanRipAbort = null;

  function midiHz(p) {
    return 440 * Math.pow(2, (p - 69) / 12);
  }

  function safeStem(raw) {
    var s = String(raw || "eleMusic-2000s-Ringtone")
      .replace(/[^A-Za-z0-9._ -]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 52)
      .replace(/^[-._]+|[-._]+$/g, "");
    return s || "eleMusic-2000s-Ringtone";
  }

  function revokeOldUrls() {
    var grid = typeof document !== "undefined" ? document.getElementById("rt-takes-grid") : null;
    if (grid) {
      grid.querySelectorAll("audio").forEach(function (a) {
        try {
          a.pause();
          a.removeAttribute("src");
          a.load();
        } catch (_e) {}
      });
    }
    while (state.objectUrls.length) {
      try {
        URL.revokeObjectURL(state.objectUrls.pop());
      } catch (_e2) {}
    }
  }

  function addLightBacking(melodyEvents, bpm, meter) {
    if (!melodyEvents.length) return [];
    var secPerQ = 60 / Math.max(40, bpm || 120);
    var beatsPerBar = Math.max(2, meter[0] || 4) * (4 / Math.max(1, meter[1] || 4));
    var barS = beatsPerBar * secPerQ;
    var totalS = 0;
    melodyEvents.forEach(function (e) {
      if (e.start_s + e.dur_s > totalS) totalS = e.start_s + e.dur_s;
    });
    totalS = Math.min(600, totalS);
    var nBars = Math.min(512, Math.max(1, Math.ceil(totalS / barS)));
    var out = [];
    for (var b = 0; b < nBars; b++) {
      var b0 = b * barS;
      var b1 = b0 + barS;
      var inBar = melodyEvents.filter(function (e) {
        return e.role !== "drums" && e.start_s >= b0 - 0.05 && e.start_s < b1;
      });
      if (inBar.length) {
        var bassP = 36 + (inBar[0].pitch % 12);
        if (bassP > 50) bassP -= 12;
        out.push({ start_s: b0, dur_s: Math.min(barS * 0.45, secPerQ * 0.9), pitch: bassP, velocity: 84, role: "bass" });
        if (beatsPerBar >= 3 && b0 + barS * 0.5 < totalS) {
          out.push({ start_s: b0 + barS * 0.5, dur_s: secPerQ * 0.65, pitch: bassP + 7, velocity: 76, role: "bass" });
        }
        if (b0 + secPerQ < totalS) {
          out.push({ start_s: b0 + secPerQ, dur_s: secPerQ * 0.45, pitch: bassP + 12, velocity: 68, role: "chords" });
          out.push({ start_s: b0 + secPerQ, dur_s: secPerQ * 0.45, pitch: bassP + 19, velocity: 66, role: "chords" });
        }
      }
      var nBeats = Math.max(2, Math.round(beatsPerBar));
      for (var bt = 0; bt < nBeats; bt++) {
        var tb = b0 + bt * secPerQ;
        if (tb >= totalS) break;
        out.push({ start_s: tb, dur_s: 0.12, pitch: bt % 2 === 0 ? 36 : 38, velocity: 82, role: "drums" });
        if (tb + secPerQ * 0.5 < totalS) {
          out.push({ start_s: tb + secPerQ * 0.5, dur_s: 0.06, pitch: 42, velocity: 64, role: "drums" });
        }
      }
    }
    return out;
  }

  function parseAbcScore(abcText, fallbackTitle) {
    var title = "";
    var bpm = 128;
    var meter = [4, 4];
    var unitQ = 0.5;
    var keyCode = "C";
    var bodyLines = [];
    String(abcText || "")
      .split(/\r?\n/)
      .forEach(function (raw) {
        var line = raw.split("%")[0].trim();
        if (!line) return;
        if (/^[A-Za-z]:/.test(line)) {
          var h = line[0].toUpperCase();
          var v = line.slice(2).trim();
          if (h === "T" && !title) title = v.slice(0, 80);
          else if (h === "M" && v.indexOf("/") > 0) {
            var mp = v.split("/");
            meter = [Math.max(2, parseInt(mp[0], 10) || 4), Math.max(2, parseInt(mp[1], 10) || 4)];
          } else if (h === "L" && v.indexOf("/") > 0) {
            var lp = v.split("/");
            unitQ = ((parseFloat(lp[0]) || 1) / Math.max(1, parseFloat(lp[1]) || 8)) * 4.0;
          } else if (h === "Q") {
            var vClean = v.replace(/"[^"]*"/g, " ").trim();
            var mqFrac = vClean.match(/(\d+)\s*\/\s*(\d+)\s*=\s*(\d+(?:\.\d+)?)/);
            var mqEq = vClean.match(/=\s*(\d+(?:\.\d+)?)/);
            var mqNum = vClean.match(/\b(\d+(?:\.\d+)?)\b/);
            if (mqFrac) {
              var beatQ = ((parseFloat(mqFrac[1]) || 1) / Math.max(1, parseFloat(mqFrac[2]) || 4)) * 4.0;
              bpm = Math.max(36, Math.min(260, Math.round(parseFloat(mqFrac[3]) * beatQ)));
            } else if (mqEq) {
              bpm = Math.max(36, Math.min(260, Math.round(parseFloat(mqEq[1]))));
            } else if (mqNum) {
              bpm = Math.max(36, Math.min(260, Math.round(parseFloat(mqNum[1]))));
            }
          } else if (h === "K") {
            keyCode = v.replace(/\s+/g, "").toUpperCase().replace(/MIN$/, "M").replace(/MAJ$/, "");
          }
          return;
        }
        bodyLines.push(line);
      });

    var sharps = KEY_SHARPS[keyCode] || {};
    var flats = KEY_FLATS[keyCode] || {};
    var secPerQ = 60 / bpm;
    var cursorQ = 0;
    var events = [];
    var body = bodyLines.join(" ");
    var barAcc = {};
    var re = /(\^[_^]?|_[_^]?|=)?([A-Ga-gzZ])([,']*)(\d+)?(?:\/(\d*))?/y;
    var idx = 0;
    while (idx < body.length) {
      var ch = body[idx];
      if (ch === "|") {
        barAcc = {};
        idx++;
        continue;
      }
      if (ch === '"') {
        var eq = body.indexOf('"', idx + 1);
        idx = eq > idx ? eq + 1 : idx + 1;
        continue;
      }
      re.lastIndex = idx;
      var m = re.exec(body);
      if (!m) {
        idx++;
        continue;
      }
      idx = re.lastIndex;
      var acc = m[1] || "";
      var letter = m[2];
      var octs = m[3] || "";
      var mult = m[4] ? Math.min(64, parseFloat(m[4])) : 1.0;
      if (m[5] !== undefined) mult /= m[5] ? Math.max(1, parseFloat(m[5])) : 2.0;
      var durQ = Math.min(30 / secPerQ, Math.max(0.0625, unitQ * mult));
      if (cursorQ * secPerQ >= 600 || events.length >= 8000) break;
      if (letter === "z" || letter === "Z") {
        cursorQ = Math.min(600 / secPerQ, cursorQ + durQ);
        continue;
      }
      var up = letter.toUpperCase();
      var octNum = (letter === letter.toLowerCase() ? 5 : 4) + (octs.split("'").length - 1) - (octs.split(",").length - 1);
      var alt = 0;
      if (acc) {
        alt = acc[0] === "^" ? acc.length : acc[0] === "_" ? -acc.length : 0;
        barAcc[up] = alt;
      } else if (barAcc[up] !== undefined) alt = barAcc[up];
      else if (sharps[up]) alt = 1;
      else if (flats[up]) alt = -1;
      var midiP = Math.max(24, Math.min(108, (octNum + 1) * 12 + STEP_SEMI[up] + alt));
      events.push({ start_s: cursorQ * secPerQ, dur_s: durQ * secPerQ, pitch: midiP, velocity: 100, role: "melody" });
      cursorQ += durQ;
    }
    if (!events.length) throw new Error("ABC notation contains no playable notes.");
    events = events.concat(addLightBacking(events, bpm, meter));
    return { title: title || fallbackTitle || "2000s Ringtone", bpm: bpm, meter: meter, events: events, sourceLabel: "ABC Score" };
  }

  function parseFreeStudioSession(sess) {
    if (!sess || !sess.tracks) throw new Error("Current workstation score is empty. Play keys or choose a classic.");
    var bpm = Math.max(36, Math.min(260, Number(sess.bpm) || 120));
    var meter = [4, 4];
    if (typeof sess.meter === "string" && sess.meter.indexOf("/") > 0) {
      var sp = sess.meter.split("/");
      meter = [Math.max(2, parseInt(sp[0], 10) || 4), Math.max(2, parseInt(sp[1], 10) || 4)];
    }
    var secPerQ = 60 / bpm;
    var roleMap = { lead: "melody", vocal: "melody", chords: "chords", counter: "chords", bass: "bass", perc: "drums" };
    var events = [];
    Object.keys(sess.tracks).forEach(function (tid) {
      var tr = sess.tracks[tid];
      if (!tr || tr.muted || tr.mute || !Array.isArray(tr.notes)) return;
      var role = roleMap[tid] || "chords";
      tr.notes.forEach(function (n) {
        var oq = Number(n.onset_q !== undefined ? n.onset_q : n.raw_onset_q || 0);
        var dq = Math.max(0.0625, Number(n.dur_q !== undefined ? n.dur_q : n.raw_dur_q || 0.25));
        var mp = Math.max(21, Math.min(108, Number(n.midi !== undefined ? n.midi : n.pitch || 60)));
        var vel = Math.max(20, Math.min(127, Number(n.velocity !== undefined ? n.velocity : n.raw_velocity || 92)));
        events.push({ start_s: oq * secPerQ, dur_s: dq * secPerQ, pitch: mp, velocity: vel, role: role });
      });
    });
    if (!events.length) throw new Error("Current score has no notes yet. Draw notes or pick a 2000s Classic.");
    var hasBacking = events.some(function (e) {
      return e.role === "bass" || e.role === "chords" || e.role === "drums";
    });
    if (!hasBacking) events = events.concat(addLightBacking(events, bpm, meter));
    return {
      title: String(sess.title || "Studio Arrangement").slice(0, 80),
      bpm: bpm,
      meter: meter,
      events: events,
      sourceLabel: "Current Free MIDI Studio Score"
    };
  }

  function parseMidiArrayBuffer(buf, fallbackTitle) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    if (u8.length < 18 || u8[0] !== 0x4d || u8[1] !== 0x54 || u8[2] !== 0x68 || u8[3] !== 0x64) {
      throw new Error("Invalid Standard MIDI file.");
    }
    var hdrLen = dv.getUint32(4, false);
    var nTracks = dv.getUint16(10, false);
    var div = dv.getUint16(12, false);
    var ppq = div & 0x8000 || !div ? 480 : Math.max(24, div);
    var pos = 8 + hdrLen;
    var parsedTempos = [];
    var studioMetaBpm = 0;
    var meter = [4, 4];
    var foundTitle = "";
    var rawTracks = [];

    function readVlq(p, lim) {
      var val = 0, c = 0;
      while (p < lim && c < 4) {
        var b = u8[p++];
        c++;
        val = (val << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      return [val, p];
    }

    for (var ti = 0; ti < Math.min(64, nTracks) && pos + 8 <= u8.length; ti++) {
      var isMtrk = u8[pos] === 0x4d && u8[pos + 1] === 0x54 && u8[pos + 2] === 0x72 && u8[pos + 3] === 0x6b;
      var tLen = dv.getUint32(pos + 4, false);
      var cur = pos + 8;
      var tEnd = Math.min(u8.length, cur + tLen);
      pos = tEnd;
      if (!isMtrk) continue;
      var tick = 0, runStat = 0, tName = "";
      var progs = {};
      var active = {};
      var notes = [];
      while (cur < tEnd) {
        var vr = readVlq(cur, tEnd);
        tick += vr[0];
        cur = vr[1];
        if (cur >= tEnd) break;
        var st = u8[cur];
        if (st < 0x80) {
          if (!runStat) { cur++; continue; }
          st = runStat;
        } else {
          cur++;
          if (st < 0xf0) runStat = st;
        }
        if (st === 0xff) {
          if (cur >= tEnd) break;
          var mt = u8[cur++];
          var ml = readVlq(cur, tEnd);
          cur = ml[1];
          var mEnd = Math.min(tEnd, cur + ml[0]);
          if (mt === 0x51 && mEnd - cur === 3) {
            var us = (u8[cur] << 16) | (u8[cur + 1] << 8) | u8[cur + 2];
            if (us >= 100000 && us <= 1800000) {
              parsedTempos.push({ tick: tick, us: us, seq: parsedTempos.length });
            }
          } else if (mt === 0x58 && mEnd - cur >= 2) {
            meter = [Math.max(2, u8[cur]), 1 << Math.min(4, u8[cur + 1])];
          } else if (mt === 0x01 && !studioMetaBpm && mEnd > cur) {
            try {
              var txtMeta = new TextDecoder().decode(u8.subarray(cur, mEnd)).trim();
              var metaPref = txtMeta.indexOf("@ELEMUSIC_MIDI_STUDIO:") === 0
                ? "@ELEMUSIC_MIDI_STUDIO:"
                : (txtMeta.indexOf("@ELEMUSIC_STUDIO:") === 0 ? "@ELEMUSIC_STUDIO:" : "");
              if (metaPref) {
                var metaObj = JSON.parse(txtMeta.slice(metaPref.length));
                if (metaObj && Number(metaObj.bpm) >= 36 && Number(metaObj.bpm) <= 260) {
                  studioMetaBpm = Math.round(Number(metaObj.bpm));
                }
              }
            } catch (_em) {}
          } else if (mt === 0x03 && !tName && mEnd > cur) {
            try {
              var dec = new TextDecoder().decode(u8.subarray(cur, mEnd)).trim();
              if (dec) {
                tName = dec.slice(0, 64);
                if (!foundTitle && dec[0] !== "@") foundTitle = tName;
              }
            } catch (_e) {}
          } else if (mt === 0x2f) {
            break;
          }
          cur = mEnd;
          continue;
        }
        if (st === 0xf0 || st === 0xf7) {
          var sl = readVlq(cur, tEnd);
          cur = Math.min(tEnd, sl[1] + sl[0]);
          continue;
        }
        var hi = st & 0xf0, ch = st & 0x0f;
        if (hi === 0xc0 || hi === 0xd0) {
          if (cur < tEnd) {
            var v0 = u8[cur++];
            if (hi === 0xc0) progs[ch] = v0;
          }
          continue;
        }
        if (cur + 1 >= tEnd) break;
        var d1 = u8[cur++], d2 = u8[cur++];
        var ak = ch + ":" + d1;
        if (hi === 0x90 && d2 > 0) {
          if (active[ak] && tick > active[ak][0]) notes.push([active[ak][0], tick, ch, d1, active[ak][1]]);
          active[ak] = [tick, d2];
        } else if (hi === 0x80 || (hi === 0x90 && d2 === 0)) {
          if (active[ak] && tick > active[ak][0]) notes.push([active[ak][0], tick, ch, d1, active[ak][1]]);
          delete active[ak];
        }
      }
      if (notes.length) rawTracks.push({ name: tName, progs: progs, notes: notes });
    }
    if (!rawTracks.length) throw new Error("MIDI file contains zero playable notes.");
    parsedTempos.sort(function (a, b) { return a.tick - b.tick || a.seq - b.seq; });
    var tempos = [];
    parsedTempos.forEach(function (tp) {
      if (tempos.length && tempos[tempos.length - 1].tick === tp.tick) {
        tempos[tempos.length - 1] = { tick: tp.tick, us: tp.us };
      } else {
        tempos.push({ tick: tp.tick, us: tp.us });
      }
    });
    var bpm = studioMetaBpm
      ? studioMetaBpm
      : tempos.length
        ? Math.max(36, Math.min(260, Math.round(60000000 / tempos[0].us)))
        : 120;
    var tempoMap = (!tempos.length || tempos[0].tick > 0)
      ? [{ tick: 0, us: 500000 }].concat(tempos)
      : tempos;

    function tickToSec(tk) {
      var acc = 0, pt = 0, pu = tempoMap[0].us;
      for (var i = 1; i < tempoMap.length; i++) {
        if (tk <= tempoMap[i].tick) break;
        acc += ((tempoMap[i].tick - pt) / ppq) * (pu / 1000000);
        pt = tempoMap[i].tick;
        pu = tempoMap[i].us;
      }
      return acc + ((tk - pt) / ppq) * (pu / 1000000);
    }

    var events = [];
    var sawMel = false;
    rawTracks.forEach(function (rt, idx) {
      var avgP = rt.notes.reduce(function (s, n) { return s + n[3]; }, 0) / rt.notes.length;
      var ln = rt.name.toLowerCase();
      rt.notes.slice(0, 6000).forEach(function (n) {
        var ch = n[2], prg = rt.progs[ch] || 0;
        var role = "chords";
        if (ch === 9 || /drum|perc|kit/.test(ln)) role = "drums";
        else if (/bass|sub/.test(ln) || (prg >= 32 && prg <= 39) || avgP < 49) role = "bass";
        else if (/lead|melody|vocal|vox|solo/.test(ln) || (!sawMel && idx <= 1)) role = "melody";
        var s0 = tickToSec(n[0]), s1 = tickToSec(n[1]);
        if (s1 - s0 >= 0.02) events.push({ start_s: s0, dur_s: s1 - s0, pitch: n[3], velocity: n[4], role: role });
      });
      if (events.some(function (e) { return e.role === "melody"; })) sawMel = true;
    });
    if (!sawMel) {
      var bestByBucket = {};
      events.forEach(function (e, i) {
        if (e.role === "drums") return;
        var b = Math.round(e.start_s / 0.04);
        if (bestByBucket[b] === undefined || e.pitch > events[bestByBucket[b]].pitch) bestByBucket[b] = i;
      });
      Object.keys(bestByBucket).forEach(function (k) { events[bestByBucket[k]].role = "melody"; });
    }
    return {
      title: foundTitle || fallbackTitle || "Imported MIDI",
      bpm: bpm,
      meter: meter,
      events: events,
      sourceLabel: "Local MIDI File (In-Browser)"
    };
  }

  function parseMusicXmlText(xmlText, fallbackTitle) {
    var doc = new DOMParser().parseFromString(xmlText, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("Could not parse MusicXML file.");
    var titleEl = doc.querySelector("work-title, movement-title");
    var title = (titleEl && titleEl.textContent.trim()) || fallbackTitle || "Imported Sheet Music";
    var bpm = 120;
    var soundEl = doc.querySelector("sound[tempo]");
    if (soundEl) {
      bpm = Math.max(36, Math.min(260, Math.round(parseFloat(soundEl.getAttribute("tempo")) || 120)));
    } else {
      var metroEl = doc.querySelector("metronome");
      var pmEl = (metroEl && metroEl.querySelector("per-minute")) || doc.querySelector("per-minute");
      if (pmEl) {
        var pmMatch = (pmEl.textContent || "").match(/(\d+(?:\.\d+)?)/);
        var pmVal = pmMatch ? parseFloat(pmMatch[1]) : 0;
        if (pmVal > 0) {
          var hostMetro = (pmEl.closest && pmEl.closest("metronome")) || metroEl;
          var buEl = hostMetro && hostMetro.querySelector("beat-unit");
          var buTxt = (buEl && buEl.textContent.trim().toLowerCase()) || "quarter";
          var buMap = { whole: 4.0, half: 2.0, quarter: 1.0, eighth: 0.5, "16th": 0.25, "32nd": 0.125 };
          var unitMul = buMap[buTxt] || 1.0;
          if (hostMetro && hostMetro.querySelector("beat-unit-dot")) unitMul *= 1.5;
          bpm = Math.max(36, Math.min(260, Math.round(pmVal * unitMul)));
        }
      }
    }
    var meter = [4, 4];
    var secPerQ = 60 / bpm;
    var events = [];
    var parts = doc.querySelectorAll("part");
    parts.forEach(function (part, pIdx) {
      var div = 1, curQ = 0, lastChordQ = 0;
      Array.prototype.forEach.call(part.children, function (meas) {
        if (meas.tagName !== "measure") return;
        Array.prototype.forEach.call(meas.children, function (ch) {
          if (ch.tagName === "attributes") {
            var dEl = ch.querySelector("divisions");
            if (dEl) div = Math.max(1, parseFloat(dEl.textContent) || 1);
            var bEl = ch.querySelector("time > beats"), btEl = ch.querySelector("time > beat-type");
            if (bEl && btEl) meter = [Math.max(2, parseInt(bEl.textContent, 10) || 4), Math.max(2, parseInt(btEl.textContent, 10) || 4)];
          } else if (ch.tagName === "backup") {
            var bk = ch.querySelector("duration");
            if (bk) curQ = Math.max(0, curQ - Math.min(256, (parseFloat(bk.textContent) || 0) / div));
          } else if (ch.tagName === "forward") {
            var fw = ch.querySelector("duration");
            if (fw) curQ = Math.min(600 / secPerQ, curQ + Math.min(256, (parseFloat(fw.textContent) || 0) / div));
          } else if (ch.tagName === "note") {
            var isRest = Boolean(ch.querySelector("rest"));
            var isChord = Boolean(ch.querySelector("chord"));
            var durEl = ch.querySelector("duration");
            var dq = Math.min(30 / secPerQ, durEl ? (parseFloat(durEl.textContent) || 1) / div : 0.5);
            var oq = isChord ? lastChordQ : curQ;
            if (!isChord) { lastChordQ = curQ; curQ += Math.max(0, dq); }
            if (isRest || dq <= 0 || oq * secPerQ >= 600 || events.length >= 12000) return;
            var pEl = ch.querySelector("pitch");
            if (!pEl) return;
            var step = (pEl.querySelector("step") && pEl.querySelector("step").textContent.trim().toUpperCase()) || "C";
            var oct = parseInt((pEl.querySelector("octave") && pEl.querySelector("octave").textContent) || "4", 10);
            var alt = Math.round(parseFloat((pEl.querySelector("alter") && pEl.querySelector("alter").textContent) || "0"));
            var mp = Math.max(21, Math.min(108, (oct + 1) * 12 + (STEP_SEMI[step] || 0) + alt));
            var role = pIdx > 0 && mp < 52 ? "bass" : pIdx === 0 && !isChord ? "melody" : "chords";
            events.push({ start_s: oq * secPerQ, dur_s: Math.max(0.04, dq * secPerQ), pitch: mp, velocity: role === "melody" ? 98 : 78, role: role });
          }
        });
      });
    });
    if (!events.length) throw new Error("MusicXML score contains no pitched notes.");
    return { title: title.slice(0, 80), bpm: bpm, meter: meter, events: events, sourceLabel: "Local MusicXML (In-Browser)" };
  }

  async function unpackMxlXmlText(arrayBuf) {
    var MAX_UNCOMP_BYTES = 16 * 1024 * 1024;
    var u8 = new Uint8Array(arrayBuf);
    var dv = new DataView(arrayBuf);
    if (u8.length < 30 || dv.getUint32(0, true) !== 0x04034b50) {
      throw new Error("Invalid compressed MusicXML (.mxl) archive.");
    }
    var eocd = -1;
    var minSearch = Math.max(0, u8.length - 65557);
    for (var p = u8.length - 22; p >= minSearch; p--) {
      if (dv.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
    }
    if (eocd < 0) throw new Error("Corrupted .mxl ZIP directory.");
    var cdCount = Math.min(512, dv.getUint16(eocd + 10, true));
    var cdPos = dv.getUint32(eocd + 16, true);
    var entries = [];
    for (var idx = 0; idx < cdCount && cdPos + 46 <= u8.length; idx++) {
      if (dv.getUint32(cdPos, true) !== 0x02014b50) break;
      var method = dv.getUint16(cdPos + 10, true);
      var compSz = dv.getUint32(cdPos + 20, true);
      var uncompSz = dv.getUint32(cdPos + 24, true);
      var nLen = dv.getUint16(cdPos + 28, true);
      var xLen = dv.getUint16(cdPos + 30, true);
      var cLen = dv.getUint16(cdPos + 32, true);
      var locOff = dv.getUint32(cdPos + 42, true);
      if (cdPos + 46 + nLen > u8.length) break;
      var entryName = new TextDecoder().decode(u8.subarray(cdPos + 46, cdPos + 46 + nLen));
      cdPos += 46 + nLen + xLen + cLen;
      entries.push({ name: entryName, lower: entryName.toLowerCase(), method: method, compSz: compSz, uncompSz: uncompSz, locOff: locOff });
    }

    async function readZipEntryText(ent, maxBytes) {
      if (!ent || ent.uncompSz > maxBytes || ent.compSz > maxBytes || ent.locOff + 30 > u8.length) {
        throw new Error("MusicXML entry inside .mxl exceeds size bounds.");
      }
      if (dv.getUint32(ent.locOff, true) !== 0x04034b50) {
        throw new Error("Corrupted local header in .mxl archive.");
      }
      var lnLen = dv.getUint16(ent.locOff + 26, true);
      var lxLen = dv.getUint16(ent.locOff + 28, true);
      var dStart = ent.locOff + 30 + lnLen + lxLen;
      if (dStart < 0 || dStart + ent.compSz > u8.length) {
        throw new Error("Truncated compressed data in .mxl archive.");
      }
      var compSlice = u8.subarray(dStart, dStart + ent.compSz);
      if (ent.method === 0) {
        return new TextDecoder().decode(compSlice);
      }
      if (ent.method === 8 && typeof DecompressionStream === "function") {
        var ds = new DecompressionStream("deflate-raw");
        var decompStream = new Blob([compSlice]).stream().pipeThrough(ds);
        var reader = decompStream.getReader();
        var chunks = [];
        var total = 0;
        while (true) {
          var step = await reader.read();
          if (step.done) break;
          var chunk = step.value;
          total += chunk.byteLength;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch (_c) {}
            throw new Error("Compressed MusicXML archive exceeds 16 MB safety limit.");
          }
          chunks.push(chunk);
        }
        var merged = new Uint8Array(total);
        var off = 0;
        for (var ci = 0; ci < chunks.length; ci++) {
          merged.set(chunks[ci], off);
          off += chunks[ci].byteLength;
        }
        return new TextDecoder().decode(merged);
      }
      throw new Error("Unsupported .mxl compression method.");
    }

    var chosen = null;
    var containerEnt = entries.find(function (e) { return e.lower === "meta-inf/container.xml"; });
    if (containerEnt) {
      try {
        var cXml = await readZipEntryText(containerEnt, 256 * 1024);
        var cDoc = new DOMParser().parseFromString(cXml, "application/xml");
        var rfs = cDoc.querySelectorAll("rootfile[full-path]");
        for (var ri = 0; ri < rfs.length && !chosen; ri++) {
          var fp = (rfs[ri].getAttribute("full-path") || "").trim().replace(/^\/+/, "").toLowerCase();
          if (fp && (fp.endsWith(".musicxml") || fp.endsWith(".xml"))) {
            chosen = entries.find(function (e) { return e.lower === fp; }) || null;
          }
        }
      } catch (_ce) {}
    }
    if (!chosen) {
      chosen = entries.find(function (e) {
        return (e.lower.endsWith(".musicxml") || e.lower.endsWith(".xml")) &&
          e.lower.indexOf("meta-inf/") !== 0 &&
          e.lower !== "container.xml";
      }) || null;
    }
    if (!chosen) {
      throw new Error("No readable MusicXML score found inside .mxl archive.");
    }
    return await readZipEntryText(chosen, MAX_UNCOMP_BYTES);
  }

  var activeNoteWorker = null;
  var sourceSelection = 0;

  function extractStereoSlice22k(decoded, startS, durS) {
    var inSr = decoded.sampleRate;
    var nCh = decoded.numberOfChannels;
    var ch0 = decoded.getChannelData(0);
    var ch1 = nCh > 1 ? decoded.getChannelData(1) : ch0;
    var s0 = Math.max(0, Math.min(decoded.length - 1, Math.floor(startS * inSr)));
    var sLen = Math.max(1, Math.min(decoded.length - s0, Math.floor(durS * inSr)));
    var outLen = Math.max(256, Math.round((sLen * SR) / inSr));
    var mid = new Float32Array(outLen);
    var side = new Float32Array(outLen);
    var leadFocus = new Float32Array(outLen);
    var ratio = sLen / outLen;
    var midEnergy = 0, sideEnergy = 0;
    for (var i = 0; i < outLen; i++) {
      var pos = s0 + i * ratio;
      var i0 = Math.min(decoded.length - 1, pos | 0);
      var i1 = Math.min(decoded.length - 1, i0 + 1);
      var frac = pos - i0;
      var l = ch0[i0] * (1 - frac) + ch0[i1] * frac;
      var r = ch1[i0] * (1 - frac) + ch1[i1] * frac;
      var m = 0.5 * (l + r);
      var sd = 0.5 * (l - r);
      mid[i] = m;
      side[i] = sd;
      midEnergy += m * m;
      sideEnergy += sd * sd;
      leadFocus[i] = 0.76 * m + 0.24 * sd;
    }
    // A stereo recording with reversed channel polarity nearly vanishes in mono.
    // Use the side signal for that crop so the melody and phone preview survive.
    if (midEnergy < 0.025 * sideEnergy) {
      mid.set(side);
      leadFocus.set(side);
      side.fill(0);
    }
    return { mid: mid, side: side, leadFocus: leadFocus };
  }

  function renderPhoneRecording(decoded, startS, durS) {
    var sliced = extractStereoSlice22k(decoded, startS, durS);
    var y = sliced.mid;
    var n = y.length;
    applyBiquad.apply(null, [y].concat(biquadHp(SR, 360, 0.7071)));
    applyBiquad.apply(null, [y].concat(biquadHp(SR, 360, 0.7071)));
    applyBiquad.apply(null, [y].concat(biquadLp(SR, 4150, 0.7071)));
    applyBiquad.apply(null, [y].concat(biquadLp(SR, 4150, 0.7071)));
    applyBiquad.apply(null, [y].concat(biquadPeak(SR, 1150, 1.8, 2.2)));
    applyBiquad.apply(null, [y].concat(biquadPeak(SR, 2380, 2.7, 4.4)));

    // Sliding 35ms RMS pocket ringtone AGC + 60ms gain smoothing
    var win = Math.max(1, Math.round(0.035 * SR));
    var prefixSq = new Float64Array(n + 1);
    var i;
    for (i = 0; i < n; i++) prefixSq[i + 1] = prefixSq[i] + y[i] * y[i];
    var rawGain = new Float32Array(n);
    var halfW = win >> 1;
    for (i = 0; i < n; i++) {
      var a = Math.max(0, i - halfW);
      var b = Math.min(n, i + halfW + 1);
      var rms = Math.sqrt((prefixSq[b] - prefixSq[a]) / Math.max(1, b - a) + 1e-8);
      rawGain[i] = Math.max(0.45, Math.min(3.4, 0.19 / Math.max(rms, 0.025)));
    }
    var gWin = Math.max(1, Math.round(0.060 * SR));
    var halfG = gWin >> 1;
    var prefixG = new Float64Array(n + 1);
    for (i = 0; i < n; i++) prefixG[i + 1] = prefixG[i] + rawGain[i];
    for (i = 0; i < n; i++) {
      var ga = Math.max(0, i - halfG);
      var gb = Math.min(n, i + halfG + 1);
      y[i] *= (prefixG[gb] - prefixG[ga]) / Math.max(1, gb - ga);
    }

    // Sample and hold at 16 kHz, then quantize to 10 bits.
    var previousTick = -1;
    var held = 0;
    for (i = 0; i < n; i++) {
      var tick = Math.floor(i * 16000 / SR);
      if (tick !== previousTick) held = y[i];
      previousTick = tick;
      var driven = Math.tanh(held * 1.25) * 0.78;
      y[i] = Math.round(driven * 511) / 511;
    }

    var fi = Math.min(n >> 2, Math.round(0.035 * SR));
    var fo = Math.min(Math.floor(n / 3), Math.round(0.320 * SR));
    for (i = 0; i < fi; i++) y[i] *= 0.5 * (1 - Math.cos((Math.PI * i) / fi));
    for (i = 0; i < fo; i++) y[n - fo + i] *= 0.5 * (1 + Math.cos((Math.PI * i) / fo));

    var pcm16 = new Int16Array(n * 2);
    for (i = 0; i < n; i++) {
      var s16 = Math.max(-32768, Math.min(32767, Math.round(y[i] * 32767)));
      pcm16[i * 2] = s16;
      pcm16[i * 2 + 1] = s16;
    }
    return { pcm16: pcm16, frames: n, sampleRate: SR };
  }

  function findBestAudioChorusStart(decoded, clipDurS) {
    var totalS = decoded.duration;
    if (totalS <= clipDurS + 1) return 0;
    var inSr = decoded.sampleRate;
    var ch0 = decoded.getChannelData(0);
    var hopS = 0.5;
    var hopSamples = Math.max(1, Math.floor(hopS * inSr));
    var nFrames = Math.floor((totalS * inSr) / hopSamples);
    var rmsEnv = new Float32Array(nFrames);
    for (var f = 0; f < nFrames; f++) {
      var s0 = f * hopSamples;
      var acc = 0, cnt = 0;
      for (var j = 0; j < hopSamples && s0 + j < ch0.length; j += 8) {
        var v = ch0[s0 + j];
        acc += v * v;
        cnt++;
      }
      rmsEnv[f] = Math.sqrt(acc / Math.max(1, cnt));
    }
    var winF = Math.max(2, Math.round(clipDurS / hopS));
    var bestSt = 0, bestSc = -1;
    for (var i = 0; i + winF <= nFrames; i++) {
      var sum = 0;
      for (var k = 0; k < winF; k++) sum += rmsEnv[i + k];
      // Slight preference for chorus arrival after intro (12%..75% of song)
      var posFrac = i / Math.max(1, nFrames);
      var bonus = posFrac >= 0.12 && posFrac <= 0.75 ? 1.08 : 1.0;
      var sc = (sum / winF) * bonus;
      if (sc > bestSc) { bestSc = sc; bestSt = i * hopS; }
    }
    return Math.round(bestSt * 2) / 2;
  }

  async function transcribeAudioArrayBufferInBrowser(arrayBuf, fallbackTitle) {
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error("Web Audio API is unavailable in this browser.");
    var ctx = new AudioCtx();
    var decoded;
    try {
      decoded = await ctx.decodeAudioData(arrayBuf);
    } finally {
      try { await ctx.close(); } catch (_e) {}
    }
    var totalS = decoded.duration;
    if (totalS < 0.5) throw new Error("Audio file is too short to extract a ringtone.");

    var ch0 = decoded.getChannelData(0);
    var nBins = 200;
    var peaks = new Float32Array(nBins);
    var binStep = Math.max(1, Math.floor(totalS * decoded.sampleRate / nBins));
    var maxPk = 0.01;
    for (var bi = 0; bi < nBins; bi++) {
      var b0 = bi * binStep;
      var b1 = Math.min(ch0.length, b0 + binStep);
      var pk = 0;
      for (var bj = b0; bj < b1; bj += 4) {
        var av = Math.abs(ch0[bj]);
        if (av > pk) pk = av;
      }
      peaks[bi] = pk;
      if (pk > maxPk) maxPk = pk;
    }
    for (var bn = 0; bn < nBins; bn++) peaks[bn] = peaks[bn] / maxPk;

    var initDur = Math.min(DEFAULT_CLIP_S, Math.max(1.5, totalS));
    var initStart = findBestAudioChorusStart(decoded, initDur);

    return {
      title: fallbackTitle || "Local Audio Ringtone",
      bpm: 120,
      meter: [4, 4],
      events: [],
      audioBuffer: decoded,
      audioTotalS: totalS,
      autoChorusStart: initStart,
      waveformPeaks: peaks,
      sourceLabel: "Local recording (Zero Upload)"
    };
  }

  function extractSkyline(events, minGap) {
    var gap = minGap === undefined ? 0.016 : minGap;
    var pitched = events.filter(function (e) {
      return e.role !== "drums" && e.pitch >= 24 && e.pitch <= 108 && e.dur_s > 0.02;
    });
    if (!pitched.length) return [];
    var melOnly = pitched.filter(function (e) { return e.role === "melody"; });
    var pool = melOnly.length >= 3
      ? melOnly
      : pitched.filter(function (e) { return e.role !== "bass"; });
    if (!pool.length) pool = pitched;
    var sorted = pool.slice().sort(function (a, b) {
      var ba = Math.round(a.start_s / 0.035), bb = Math.round(b.start_s / 0.035);
      if (ba !== bb) return ba - bb;
      if (b.pitch !== a.pitch) return b.pitch - a.pitch;
      return b.velocity - a.velocity;
    });
    var clusters = [], lastB = null;
    sorted.forEach(function (ev) {
      var b = Math.round(ev.start_s / 0.035);
      if (b === lastB) return;
      lastB = b;
      clusters.push(ev);
    });
    clusters.sort(function (a, b) { return a.start_s - b.start_s; });
    return clusters.map(function (ev, i) {
      var endS = ev.start_s + ev.dur_s;
      if (i + 1 < clusters.length && endS > clusters[i + 1].start_s - gap) {
        endS = Math.max(ev.start_s + 0.035, clusters[i + 1].start_s - gap);
      }
      return { start_s: ev.start_s, dur_s: Math.max(0.035, endS - ev.start_s), pitch: ev.pitch, velocity: ev.velocity, role: "melody" };
    });
  }

  function selectHookWindow(score, manualStart, manualDur, autoPick) {
    var evs = score.events || [];
    var totalS = 0;
    evs.forEach(function (e) { if (e.start_s + e.dur_s > totalS) totalS = e.start_s + e.dur_s; });
    if (score.audioBuffer) totalS = score.audioTotalS;
    if (!score.audioBuffer) totalS = Math.min(600, totalS);
    var bpm = Math.max(36, Math.min(260, score.bpm || 120));
    var meter = score.meter || [4, 4];
    var beatsPerBar = Math.max(2, meter[0]) * (4 / Math.max(1, meter[1]));
    var barS = Math.max(0.75, beatsPerBar * (60 / bpm));
    var durS = Math.max(1.0, Math.min(MAX_CLIP_S, Number.isFinite(Number(manualDur)) ? Number(manualDur) : DEFAULT_CLIP_S));
    var startS = Math.max(0, Number.isFinite(Number(manualStart)) ? Number(manualStart) : 0);

    if (autoPick && score.audioBuffer && typeof score.autoChorusStart === "number") {
      startS = score.autoChorusStart;
      durS = Math.min(DEFAULT_CLIP_S, Math.max(1.5, totalS - startS));
    } else if (autoPick) {
      var barsInWin = Math.max(2, Math.floor((DEFAULT_CLIP_S - 0.2) / barS));
      var snapped = Math.min(MAX_CLIP_S, barsInWin * barS + 0.18);
      if (totalS <= snapped + 0.5) {
        startS = 0;
        durS = Math.min(MAX_CLIP_S, Math.max(1.5, totalS + 0.18));
      } else {
        var bestScore = -1e9, bestStart = 0;
        var maxB = Math.min(512, Math.max(0, Math.floor((totalS - snapped * 0.75) / barS)));
        for (var b = 0; b <= maxB; b++) {
          var w0 = b * barS, w1 = w0 + snapped;
          var sub = evs.filter(function (e) { return e.role !== "drums" && e.start_s >= w0 - 0.02 && e.start_s < w1; });
          if (sub.length < 4) continue;
          var mel = sub.filter(function (e) { return e.role === "melody"; });
          if (!mel.length) mel = sub;
          var pcs = {};
          var pSum = 0;
          mel.forEach(function (m) { pcs[m.pitch % 12] = 1; pSum += m.pitch; });
          var openHits = mel.filter(function (m) { return m.start_s < w0 + barS; }).length;
          var sc = Math.min(8, mel.length / snapped) * 2.2 + Object.keys(pcs).length * 1.2 + (pSum / mel.length - 60) * 0.08 + (openHits >= 2 ? 2.5 : -3.0);
          if (sc > bestScore) { bestScore = sc; bestStart = w0; }
        }
        startS = bestStart;
        durS = snapped;
      }
    }
    if (totalS > 0 && startS >= Math.max(0, totalS - 0.5)) startS = Math.max(0, totalS - Math.min(durS, totalS));
    if (score.audioBuffer) durS = Math.min(durS, totalS - startS);
    else if (totalS > 0) durS = Math.max(1.0, Math.min(durS, Math.max(1.0, totalS - startS + 0.18), MAX_CLIP_S));

    var playLim = Math.max(0.5, durS - 0.16);
    var sliced = [];
    evs.forEach(function (e) {
      var eEnd = e.start_s + e.dur_s;
      if (eEnd <= startS + 0.01 || e.start_s >= startS + playLim) return;
      var rs = Math.max(0, e.start_s - startS);
      var re2 = Math.min(playLim, eEnd - startS);
      if (re2 - rs >= 0.025) {
        sliced.push({ start_s: rs, dur_s: re2 - rs, pitch: e.pitch, velocity: e.velocity, role: e.role, arpPitches: e.arpPitches });
      }
    });
    return { start_s: Math.round(startS * 100) / 100, duration_s: Math.round(durS * 100) / 100, total_s: Math.round(totalS * 100) / 100, bpm: bpm, events: sliced };
  }

  function buildRtttl(title, win) {
    var names = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
    var durs = [[4, "1"], [3, "2."], [2, "2"], [1.5, "4."], [1, "4"], [0.75, "8."], [0.5, "8"], [0.375, "16."], [0.25, "16"], [0.125, "32"]];
    function nearDur(beats) {
      var best = durs[6], err = 1e9;
      durs.forEach(function (d) { var e = Math.abs(beats - d[0]); if (e < err) { err = e; best = d; } });
      var dot = best[1].endsWith(".");
      return [dot ? best[1].slice(0, -1) : best[1], dot];
    }
    var clean = String(title || "eleMusic").replace(/[^A-Za-z0-9 _-]+/g, "").trim().slice(0, 10) || "eleMusic";
    var bpm = win.bpm || 120;
    var spq = 60 / bpm;
    var sky = extractSkyline(win.events);
    if (!sky.length) return clean + ":d=4,o=5,b=" + bpm + ":4c5,4e5,4g5,2c6";
    var phrase = sky.slice(0, 96);
    var pitches = phrase.map(function (ev) { return ev.pitch; });
    // RTTTL supports C4 through B7. Shift a phrase together to preserve its intervals.
    var lowestShift = Math.ceil((60 - Math.min.apply(null, pitches)) / 12);
    var highestShift = Math.floor((107 - Math.max.apply(null, pitches)) / 12);
    var shift = lowestShift <= highestShift ? Math.max(lowestShift, Math.min(0, highestShift)) * 12 : 0;
    var toks = [], cur = 0;
    phrase.forEach(function (ev) {
      var gap = ev.start_s - cur;
      if (gap >= spq * 0.2) {
        var rd = nearDur(gap / spq);
        toks.push((rd[0] === "8" ? "" : rd[0]) + "p" + (rd[1] ? "." : ""));
      }
      var mp = ev.pitch + shift;
      while (mp < 60) mp += 12;
      while (mp > 107) mp -= 12;
      var oct = Math.max(4, Math.min(7, Math.floor(mp / 12) - 1));
      var nd = nearDur(ev.dur_s / spq);
      toks.push((nd[0] === "8" ? "" : nd[0]) + names[mp % 12] + (oct === 5 ? "" : oct) + (nd[1] ? "." : ""));
      cur = ev.start_s + ev.dur_s;
    });
    return clean + ":d=8,o=5,b=" + bpm + ":" + toks.join(",");
  }

  function applyBiquad(buf, b0, b1, b2, a1, a2) {
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < buf.length; i++) {
      var x0 = buf[i];
      var y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      buf[i] = y0;
    }
  }

  function biquadHp(sr, fc, q) {
    var w0 = (TWO_PI * fc) / sr, alpha = Math.sin(w0) / (2 * q), cw = Math.cos(w0);
    var a0 = 1 + alpha;
    return [(1 + cw) * 0.5 / a0, -(1 + cw) / a0, (1 + cw) * 0.5 / a0, (-2 * cw) / a0, (1 - alpha) / a0];
  }

  function biquadLp(sr, fc, q) {
    var w0 = (TWO_PI * fc) / sr, alpha = Math.sin(w0) / (2 * q), cw = Math.cos(w0);
    var a0 = 1 + alpha;
    return [(1 - cw) * 0.5 / a0, (1 - cw) / a0, (1 - cw) * 0.5 / a0, (-2 * cw) / a0, (1 - alpha) / a0];
  }

  function biquadPeak(sr, fc, q, gainDb) {
    var A = Math.pow(10, gainDb / 40), w0 = (TWO_PI * fc) / sr, alpha = Math.sin(w0) / (2 * q), cw = Math.cos(w0);
    var a0 = 1 + alpha / A;
    return [(1 + alpha * A) / a0, (-2 * cw) / a0, (1 - alpha * A) / a0, (-2 * cw) / a0, (1 - alpha / A) / a0];
  }

  function renderPresetPcm16(win, presetId, handsetOn) {
    var nTotal = Math.max(1, Math.round(win.duration_s * SR));
    var left = new Float32Array(nTotal);
    var right = new Float32Array(nTotal);
    var i;

    if (presetId === "nokia_mono") {
      var sky = extractSkyline(win.events);
      sky.forEach(function (ev) {
        var st = Math.round(ev.start_s * SR);
        var dn = Math.min(nTotal - st, Math.max(48, Math.round(ev.dur_s * SR)));
        if (dn <= 0 || st >= nTotal) return;
        var inc = (midiHz(ev.pitch) * TABLE_SIZE) / SR;
        var att = Math.max(1, Math.round(0.0025 * SR));
        var rel = Math.max(1, Math.min(dn >> 2, Math.round(0.012 * SR)));
        var gain = 0.55 + 0.45 * (ev.velocity / 127);
        var ph = 0;
        for (i = 0; i < dn; i++) {
          var s = SQUARE_TBL[ph & MASK] * gain;
          if (i < att) s *= i / att;
          else if (i >= dn - rel) s *= (dn - i) / rel;
          left[st + i] += s;
          ph += inc;
        }
      });
      if (handsetOn) {
        applyBiquad.apply(null, [left].concat(biquadHp(SR, 920, 0.85)));
        applyBiquad.apply(null, [left].concat(biquadPeak(SR, 2450, 2.6, 6.5)));
        applyBiquad.apply(null, [left].concat(biquadLp(SR, 4400, 0.80)));
      }
      right.set(left);
    } else if (presetId === "flip_fm_poly") {
      var prio = { melody: 0, bass: 1, drums: 2, chords: 3, counter: 3 };
      var evs = win.events.slice().sort(function (a, b) {
        return a.start_s - b.start_s || (prio[a.role] || 3) - (prio[b.role] || 3);
      });
      var activeEnds = [];
      evs.forEach(function (ev) {
        activeEnds = activeEnds.filter(function (e) { return e > ev.start_s + 0.005; });
        if (activeEnds.length >= 16) return;
        activeEnds.push(ev.start_s + ev.dur_s);
        var st = Math.round(ev.start_s * SR);
        var dn = Math.min(nTotal - st, Math.max(48, Math.round((ev.dur_s + 0.05) * SR)));
        if (dn <= 0 || st >= nTotal) return;
        if (ev.role === "drums") {
          var dDur = Math.min(dn, Math.round((ev.pitch <= 36 ? 0.13 : ev.pitch <= 40 ? 0.14 : 0.06) * SR));
          var phD = 0;
          for (i = 0; i < dDur; i++) {
            var td = i / SR, sd = 0;
            if (ev.pitch <= 36) {
              phD += ((48 + 125 * Math.exp(-td / 0.024)) * TABLE_SIZE) / SR;
              sd = SINE_TBL[phD & MASK] * Math.exp(-td / 0.048) * 0.9;
            } else if (ev.pitch <= 40) {
              phD += (192 * TABLE_SIZE) / SR;
              sd = (0.45 * SINE_TBL[phD & MASK] * Math.exp(-td / 0.028) + 0.55 * LFSR_NOISE[(i * 3) & 16383] * Math.exp(-td / 0.05)) * 0.78;
            } else {
              sd = LFSR_NOISE[(i * 7) & 16383] * Math.exp(-td / 0.018) * 0.34;
            }
            left[st + i] += sd * 0.78;
            right[st + i] += sd * 0.78;
          }
          return;
        }
        var hz = midiHz(ev.pitch);
        var mr = ev.role === "bass" ? 1.0 : ev.role === "melody" ? 2.0 : 3.0;
        var idx0 = ev.role === "bass" ? 2.9 : ev.role === "melody" ? 2.35 : 1.45;
        var idxFl = ev.role === "bass" ? 0.35 : ev.role === "melody" ? 0.42 : 0.18;
        var idxTau = ev.role === "bass" ? 0.055 : ev.role === "melody" ? 0.13 : 0.09;
        var decTau = ev.role === "bass" ? 0.28 : ev.role === "melody" ? 0.48 : 0.35;
        var sus = ev.role === "melody" ? 0.52 : 0.30;
        var cInc = (hz * TABLE_SIZE) / SR, mInc = (hz * mr * TABLE_SIZE) / SR;
        var modScale = TABLE_SIZE / TWO_PI;
        var cp = 0, mp = 0;
        var att2 = Math.max(1, Math.round(0.004 * SR)), rel2 = Math.max(1, Math.min(dn >> 2, Math.round(0.025 * SR)));
        var vg = (0.38 + 0.62 * (ev.velocity / 127)) * (ev.role === "melody" ? 1.0 : 0.7);
        var panL = ev.role === "chords" ? 0.58 * vg : 0.88 * vg;
        var panR = ev.role === "chords" ? 0.80 * vg : 0.88 * vg;
        for (i = 0; i < dn; i++) {
          var t = i / SR;
          var mVal = SINE_TBL[mp & MASK] * (idxFl + idx0 * Math.exp(-t / idxTau)) * modScale;
          var sig = SINE_TBL[(cp + mVal) & MASK];
          var env = i < att2 ? i / att2 : sus + (1 - sus) * Math.exp(-(t - 0.004) / decTau);
          if (i >= dn - rel2) env *= (dn - i) / rel2;
          left[st + i] += sig * env * panL;
          right[st + i] += sig * env * panR;
          cp += cInc;
          mp += mInc;
        }
      });
      if (handsetOn) {
        for (i = 0; i < nTotal; i++) {
          left[i] = Math.round(left[i] * 2048) / 2048;
          right[i] = Math.round(right[i] * 2048) / 2048;
        }
        applyBiquad.apply(null, [left].concat(biquadHp(SR, 420, 0.75)));
        applyBiquad.apply(null, [right].concat(biquadHp(SR, 420, 0.75)));
      }
    } else {
      var skyChip = extractSkyline(win.events, 0.01);
      skyChip.forEach(function (ev) {
        var st = Math.round(ev.start_s * SR);
        var dn = Math.min(nTotal - st, Math.max(48, Math.round(ev.dur_s * SR)));
        if (dn <= 0 || st >= nTotal) return;
        var inc = (midiHz(ev.pitch) * TABLE_SIZE) / SR;
        var blip = Math.round(0.028 * SR), rel3 = Math.max(1, Math.min(dn >> 2, Math.round(0.014 * SR)));
        var ph = 0;
        for (i = 0; i < dn; i++) {
          var idxT = ph & MASK;
          var s = i < blip ? (idxT < TABLE_SIZE >> 3 ? 0.85 : -0.45) : PULSE25_TBL[idxT];
          var env = (0.35 + 0.65 * Math.exp(-(i / SR) / 0.38)) * (i >= dn - rel3 ? (dn - i) / rel3 : 1);
          left[st + i] += s * env * 0.72;
          right[st + i] += s * env * 0.62;
          ph += inc;
        }
      });
      var rawChordEvents = [];
      var chipEvents = [];
      win.events.forEach(function (ev) {
        if (ev.role === "chords" && !Array.isArray(ev.arpPitches)) {
          rawChordEvents.push(ev);
        } else {
          chipEvents.push(ev);
        }
      });
      rawChordEvents.sort(function (a, b) { return a.start_s - b.start_s || a.pitch - b.pitch; });
      var chipChordClusters = [];
      rawChordEvents.forEach(function (ev) {
        var lastGrp = chipChordClusters.length ? chipChordClusters[chipChordClusters.length - 1] : null;
        if (!lastGrp || ev.start_s - lastGrp.start_s > 0.06) {
          lastGrp = { start_s: ev.start_s, dur_s: ev.dur_s, pitches: [] };
          chipChordClusters.push(lastGrp);
        }
        if (ev.dur_s > lastGrp.dur_s) lastGrp.dur_s = ev.dur_s;
        if (lastGrp.pitches.indexOf(ev.pitch) < 0) {
          lastGrp.pitches.push(ev.pitch);
        }
      });
      chipChordClusters.forEach(function (grp) {
        grp.pitches.sort(function (a, b) { return a - b; });
        var arpList = grp.pitches.slice(0, 4);
        chipEvents.push({
          start_s: grp.start_s,
          dur_s: grp.dur_s,
          pitch: arpList[0],
          velocity: 64,
          role: "chords",
          arpPitches: arpList
        });
      });
      chipEvents.forEach(function (ev) {
        var st = Math.round(ev.start_s * SR);
        var dn = Math.min(nTotal - st, Math.max(48, Math.round(ev.dur_s * SR)));
        if (dn <= 0 || st >= nTotal) return;
        if (ev.role === "bass") {
          var bInc = (midiHz(ev.pitch) * TABLE_SIZE) / SR, bPh = 0;
          for (i = 0; i < dn; i++) {
            var bs = TRI4_TBL[bPh & MASK] * 0.85;
            left[st + i] += bs; right[st + i] += bs; bPh += bInc;
          }
        } else if (ev.role === "chords") {
          var arpFrame = Math.max(1, Math.round(SR / 55));
          var pitches = Array.isArray(ev.arpPitches) ? ev.arpPitches : [ev.pitch];
          if (!pitches.length) return;
          var incs = pitches.map(function (pitch) { return (midiHz(pitch) * TABLE_SIZE) / SR; });
          var aPh = 0;
          for (i = 0; i < dn; i++) {
            var as = SQUARE_TBL[aPh & MASK] * 0.28;
            left[st + i] += as * 0.75; right[st + i] += as * 0.95;
            aPh += incs[Math.floor(i / arpFrame) % incs.length];
          }
        } else if (ev.role === "drums") {
          var dLen = Math.min(dn, Math.round((ev.pitch <= 36 ? 0.10 : 0.08) * SR)), kPh = 0;
          for (i = 0; i < dLen; i++) {
            var td2 = i / SR;
            var ds = ev.pitch <= 36
              ? ((kPh += ((44 + 140 * Math.exp(-td2 / 0.018)) * TABLE_SIZE) / SR), SQUARE_TBL[kPh & MASK] * Math.exp(-td2 / 0.04) * 0.8)
              : LFSR_NOISE[(i >> 1) & 16383] * Math.exp(-td2 / 0.03) * 0.45;
            left[st + i] += ds; right[st + i] += ds;
          }
        }
      });
    }

    var peak = 1e-6;
    var activeSq = 0;
    var activeCnt = 0;
    for (i = 0; i < nTotal; i++) {
      var al = Math.abs(left[i]), ar = Math.abs(right[i]);
      if (al > peak) peak = al;
      if (ar > peak) peak = ar;
      if (al + ar > 1e-4) {
        activeSq += 0.5 * (left[i] * left[i] + right[i] * right[i]);
        activeCnt++;
      }
    }
    var activeRms = activeCnt > 0 ? Math.sqrt(activeSq / activeCnt) : 0;
    var targetRms = presetId === "nokia_mono" ? 0.19 : 0.215;
    var rmsGain = activeRms > 1e-5 ? targetRms / activeRms : 1.0;
    var gainTarget = Math.max(0.20, Math.min(6.0, rmsGain, 1.35 / peak));
    var fadeIn = Math.max(1, Math.round(0.05 * SR));
    var fadeOut = Math.max(1, Math.round(0.20 * SR));
    var foStart = nTotal - fadeOut;
    var pcm16 = new Int16Array(nTotal * 2);
    for (i = 0; i < nTotal; i++) {
      var fEnv = 1.0;
      if (i < fadeIn) fEnv = 0.5 * (1 - Math.cos((Math.PI * i) / fadeIn));
      else if (i >= foStart) fEnv = 0.5 * (1 + Math.cos((Math.PI * (i - foStart)) / fadeOut));
      pcm16[i * 2] = Math.round(Math.tanh(left[i] * gainTarget * fEnv) * 30000);
      pcm16[i * 2 + 1] = Math.round(Math.tanh(right[i] * gainTarget * fEnv) * 30000);
    }
    return { pcm16: pcm16, frames: nTotal, sampleRate: SR };
  }

  function packWavBytes(pcm16, frames, sr) {
    var dataBytes = frames * 4;
    var buf = new ArrayBuffer(44 + dataBytes);
    var dv = new DataView(buf);
    function w4(off, s) { for (var i = 0; i < 4; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
    w4(0, "RIFF");
    dv.setUint32(4, 36 + dataBytes, true);
    w4(8, "WAVE");
    w4(12, "fmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 2, true);
    dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * 4, true);
    dv.setUint16(32, 4, true);
    dv.setUint16(34, 16, true);
    w4(36, "data");
    dv.setUint32(40, dataBytes, true);
    var outOff = 44;
    for (var i = 0; i < pcm16.length; i++) {
      dv.setInt16(outOff, pcm16[i], true);
      outOff += 2;
    }
    return buf;
  }

  /* Pure-JS ISO BMFF ftypM4A Apple Lossless (.m4r iPhone & .m4a Android) encoder:
     55-bit uncompressed ALAC escape frames (exact mirror of app/ringtone_audio.py). */
  function mp4Box(fourcc, payloadU8) {
    var out = new Uint8Array(8 + payloadU8.length);
    var dv = new DataView(out.buffer);
    dv.setUint32(0, out.length, false);
    for (var i = 0; i < 4; i++) out[4 + i] = fourcc.charCodeAt(i);
    out.set(payloadU8, 8);
    return out;
  }

  function mp4FullBox(fourcc, ver, flags, bodyU8) {
    var payload = new Uint8Array(4 + bodyU8.length);
    var dv = new DataView(payload.buffer);
    dv.setUint32(0, ((ver & 0xff) << 24) | (flags & 0xffffff), false);
    payload.set(bodyU8, 4);
    return mp4Box(fourcc, payload);
  }

  function concatU8(list) {
    var total = 0;
    list.forEach(function (a) { total += a.length; });
    var out = new Uint8Array(total), off = 0;
    list.forEach(function (a) { out.set(a, off); off += a.length; });
    return out;
  }

  function packAlacM4rBytes(pcm16, frames, sr) {
    var blockFrames = 4096;
    var packets = [];
    var counts = [];
    for (var f0 = 0; f0 < frames; f0 += blockFrames) {
      var fn = Math.min(blockFrames, frames - f0);
      var rawBytesLen = fn * 4;
      var pkt = new Uint8Array(8 + rawBytesLen);
      // 55-bit header + raw big-endian samples shifted left by 1 bit (8*b_len + 9 bits total -> 8 + b_len bytes):
      // Byte 0..2: tag=1 (ID_CPE stereo) -> 0b001_0000_0 = 0x20, then zeros, byte 2 bit 1..0 & byte 3 bit 7: 9 (hasSize=1, notComp=1)
      // Specifically: header55 = (1 << 52) | (9 << 32) | fn; shifted left by 9 bits -> top 64 bits = (header55 << 9) | (sample0_top9bits)!
      var be = new Uint8Array(rawBytesLen);
      var beDv = new DataView(be.buffer);
      for (var s = 0; s < fn * 2; s++) {
        beDv.setInt16(s * 2, pcm16[f0 * 2 + s], false);
      }
      // Exact 55-bit ALAC uncompressed packet matching Python:
      // pkt_int = (((1 << 52) | (9 << 32) | fn) << (8 * rawBytesLen + 9)) | (be_int << 9) | (0b111 << 6)
      var hdr64Hi = ((0x20001200 | ((fn >>> 23) & 0x1ff)) >>> 0);
      var pcmTop9 = rawBytesLen >= 2 ? ((be[0] << 1) | (be[1] >>> 7)) : (rawBytesLen === 1 ? (be[0] << 1) : 0);
      var hdr64Lo = (((fn << 9) >>> 0) | (pcmTop9 & 0x1ff)) >>> 0;
      var pDv = new DataView(pkt.buffer);
      pDv.setUint32(0, hdr64Hi, false);
      pDv.setUint32(4, hdr64Lo, false);
      for (var b = 0; b < rawBytesLen - 2; b++) {
        pkt[8 + b] = ((be[b + 1] << 1) & 0xfe) | (be[b + 2] >>> 7);
      }
      if (rawBytesLen >= 2) {
        pkt[8 + rawBytesLen - 2] = ((be[rawBytesLen - 1] << 1) & 0xfe) | 0x01;
        pkt[8 + rawBytesLen - 1] = 0xc0;
      }
      packets.push(pkt);
      counts.push(fn);
    }

    var mdatPayload = concatU8(packets);
    var ftypBody = new Uint8Array(16);
    var ftypStr = "M4A \x00\x00\x00\x00M4A mp42";
    for (var fi = 0; fi < 16; fi++) ftypBody[fi] = ftypStr.charCodeAt(fi);
    var ftyp = mp4Box("ftyp", ftypBody);

    var cookie = new Uint8Array(24);
    var cDv = new DataView(cookie.buffer);
    cDv.setUint32(0, blockFrames, false);
    cookie[4] = 0; cookie[5] = 16; cookie[6] = 40; cookie[7] = 10; cookie[8] = 14; cookie[9] = 2;
    cDv.setUint16(10, 255, false);
    cDv.setUint32(12, 8 + blockFrames * 4, false);
    cDv.setUint32(16, sr * 32, false);
    cDv.setUint32(20, sr, false);
    var alacCfg = mp4FullBox("alac", 0, 0, cookie);

    var entry = new Uint8Array(28 + alacCfg.length);
    var eDv = new DataView(entry.buffer);
    eDv.setUint16(6, 1, false);
    eDv.setUint16(16, 2, false);
    eDv.setUint16(18, 16, false);
    eDv.setUint32(24, sr <= 65535 ? (sr << 16) >>> 0 : 0, false);
    entry.set(alacCfg, 28);

    var alacSampleEntry = mp4Box("alac", entry);
    var stsdBody = new Uint8Array(4 + alacSampleEntry.length);
    new DataView(stsdBody.buffer).setUint32(0, 1, false);
    stsdBody.set(alacSampleEntry, 4);
    var stsd = mp4FullBox("stsd", 0, 0, stsdBody);

    var sttsRuns = [];
    counts.forEach(function (cnt) {
      if (sttsRuns.length && sttsRuns[sttsRuns.length - 1][1] === cnt) sttsRuns[sttsRuns.length - 1][0]++;
      else sttsRuns.push([1, cnt]);
    });
    var sttsBody = new Uint8Array(4 + sttsRuns.length * 8);
    var sttsDv = new DataView(sttsBody.buffer);
    sttsDv.setUint32(0, sttsRuns.length, false);
    sttsRuns.forEach(function (r, idx) {
      sttsDv.setUint32(4 + idx * 8, r[0], false);
      sttsDv.setUint32(8 + idx * 8, r[1], false);
    });
    var stts = mp4FullBox("stts", 0, 0, sttsBody);

    var stscBody = new Uint8Array(16);
    var stscDv = new DataView(stscBody.buffer);
    stscDv.setUint32(0, 1, false); stscDv.setUint32(4, 1, false);
    stscDv.setUint32(8, packets.length, false); stscDv.setUint32(12, 1, false);
    var stsc = mp4FullBox("stsc", 0, 0, stscBody);

    var stszBody = new Uint8Array(8 + packets.length * 4);
    var stszDv = new DataView(stszBody.buffer);
    stszDv.setUint32(0, 0, false);
    stszDv.setUint32(4, packets.length, false);
    packets.forEach(function (p, idx) { stszDv.setUint32(8 + idx * 4, p.length, false); });
    var stsz = mp4FullBox("stsz", 0, 0, stszBody);

    function buildMoov(chunkOffset) {
      var stcoBody = new Uint8Array(8);
      var stcoDv = new DataView(stcoBody.buffer);
      stcoDv.setUint32(0, 1, false);
      stcoDv.setUint32(4, chunkOffset, false);
      var stco = mp4FullBox("stco", 0, 0, stcoBody);
      var stbl = mp4Box("stbl", concatU8([stsd, stts, stsc, stsz, stco]));
      var urlBox = mp4FullBox("url ", 0, 1, new Uint8Array(0));
      var drefBody = new Uint8Array(4 + urlBox.length);
      new DataView(drefBody.buffer).setUint32(0, 1, false);
      drefBody.set(urlBox, 4);
      var dinf = mp4Box("dinf", mp4FullBox("dref", 0, 0, drefBody));
      var smhd = mp4FullBox("smhd", 0, 0, new Uint8Array(4));
      var minf = mp4Box("minf", concatU8([smhd, dinf, stbl]));
      var mdhdBody = new Uint8Array(20);
      var mdhdDv = new DataView(mdhdBody.buffer);
      mdhdDv.setUint32(8, sr, false);
      mdhdDv.setUint32(12, frames, false);
      mdhdDv.setUint16(16, 0x55c4, false);
      var mdhd = mp4FullBox("mdhd", 0, 0, mdhdBody);
      var hdlrStr = "\x00\x00\x00\x00soun\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00SoundHandler\x00";
      var hdlrBody = new Uint8Array(hdlrStr.length);
      for (var hi = 0; hi < hdlrStr.length; hi++) hdlrBody[hi] = hdlrStr.charCodeAt(hi);
      var hdlr = mp4FullBox("hdlr", 0, 0, hdlrBody);
      var mdia = mp4Box("mdia", concatU8([mdhd, hdlr, minf]));

      var tkhdBody = new Uint8Array(80);
      var tkhdDv = new DataView(tkhdBody.buffer);
      tkhdDv.setUint32(8, 1, false);
      tkhdDv.setUint32(16, frames, false);
      tkhdDv.setUint16(32, 0x0100, false);
      tkhdDv.setUint32(36, 0x00010000, false);
      tkhdDv.setUint32(52, 0x00010000, false);
      tkhdDv.setUint32(68, 0x40000000, false);
      var tkhd = mp4FullBox("tkhd", 0, 3, tkhdBody);
      var trak = mp4Box("trak", concatU8([tkhd, mdia]));

      var mvhdBody = new Uint8Array(96);
      var mvhdDv = new DataView(mvhdBody.buffer);
      mvhdDv.setUint32(8, sr, false);
      mvhdDv.setUint32(12, frames, false);
      mvhdDv.setUint32(16, 0x00010000, false);
      mvhdDv.setUint16(20, 0x0100, false);
      mvhdDv.setUint32(32, 0x00010000, false);
      mvhdDv.setUint32(48, 0x00010000, false);
      mvhdDv.setUint32(64, 0x40000000, false);
      mvhdDv.setUint32(92, 2, false);
      var mvhd = mp4FullBox("mvhd", 0, 0, mvhdBody);
      return mp4Box("moov", concatU8([mvhd, trak]));
    }

    var probe = buildMoov(0);
    var mdatOff = ftyp.length + probe.length + 8;
    var moov = buildMoov(mdatOff);
    var mdat = mp4Box("mdat", mdatPayload);
    return concatU8([ftyp, moov, mdat]).buffer;
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
  }

  var previewAudioCtx = null;
  var previewSourceNode = null;

  function stopCropPreview() {
    var prevBtn = document.getElementById("rt-preview-crop-btn");
    if (previewSourceNode) {
      try { previewSourceNode.stop(); } catch (_e) {}
      try { previewSourceNode.disconnect(); } catch (_e2) {}
      previewSourceNode = null;
    }
    if (prevBtn) prevBtn.textContent = "Preview Crop";
  }

  function formatCropClock(sec) {
    var s = Math.max(0, Number(sec) || 0);
    var m = Math.floor(s / 60);
    var r = (s - m * 60).toFixed(1);
    return m + ":" + (Number(r) < 10 ? "0" : "") + r;
  }

  function computeScorePeaks(score, totalS) {
    if (score && score.waveformPeaks && score.waveformPeaks.length) return score.waveformPeaks;
    var nBins = 200;
    var peaks = new Float32Array(nBins);
    var span = Math.max(1, totalS || 24);
    var evs = (score && score.events) || [];
    var maxV = 0.05;
    evs.forEach(function (ev) {
      if (ev.role === "drums") return;
      var i0 = Math.max(0, Math.min(nBins - 1, Math.floor((ev.start_s / span) * nBins)));
      var i1 = Math.max(i0, Math.min(nBins - 1, Math.floor(((ev.start_s + ev.dur_s) / span) * nBins)));
      var amp = 0.25 + 0.75 * ((ev.velocity || 90) / 127);
      for (var bi = i0; bi <= i1; bi++) {
        peaks[bi] = Math.min(1.6, peaks[bi] + amp * 0.45);
        if (peaks[bi] > maxV) maxV = peaks[bi];
      }
    });
    for (var k = 0; k < nBins; k++) peaks[k] = Math.max(0.08, peaks[k] / maxV);
    return peaks;
  }

  function drawCropCanvas(totalS, startS, durS) {
    var canvas = document.getElementById("rt-crop-canvas");
    var readout = document.getElementById("rt-crop-readout");
    var startRange = document.getElementById("rt-start-range");
    var durRange = document.getElementById("rt-dur-range");
    var span = Math.max(durS, totalS || 24, 4);
    if (readout) {
      readout.textContent =
        formatCropClock(startS) +
        " - " +
        formatCropClock(startS + durS) +
        " (" +
        durS.toFixed(1) +
        "s of " +
        formatCropClock(span) +
        ")";
    }
    if (startRange) {
      startRange.max = String(Math.max(0, Math.round(Math.max(0, span - Math.min(durS, span)) * 2) / 2));
      startRange.value = String(startS);
    }
    if (durRange) {
      durRange.value = String(durS);
    }
    document.querySelectorAll("[data-rt-size-preset]").forEach(function (btn) {
      var v = Number(btn.getAttribute("data-rt-size-preset") || 0);
      btn.classList.toggle("on", Math.abs(durS - v) < 0.6);
    });
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#101521";
    ctx.fillRect(0, 0, w, h);

    var peaks = computeScorePeaks(state.score, span);
    var barW = w / peaks.length;
    var x0 = Math.max(0, Math.min(w, (startS / span) * w));
    var x1 = Math.max(x0 + 6, Math.min(w, ((startS + durS) / span) * w));

    ctx.fillStyle = "rgba(86, 194, 255, 0.16)";
    ctx.fillRect(x0, 0, x1 - x0, h);

    for (var i = 0; i < peaks.length; i++) {
      var bx = i * barW;
      var bh = Math.max(4, peaks[i] * (h - 14));
      var by = (h - bh) * 0.5;
      var inCrop = bx + barW >= x0 && bx <= x1;
      ctx.fillStyle = inCrop ? "#f0c45a" : "rgba(148, 163, 184, 0.38)";
      ctx.fillRect(bx + 0.5, by, Math.max(1.5, barW - 1.2), bh);
    }

    ctx.strokeStyle = "#56c2ff";
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 1, 1, Math.max(4, x1 - x0 - 2), h - 2);
    ctx.fillStyle = "#56c2ff";
    ctx.fillRect(x0, 0, 5, h);
    ctx.fillRect(Math.max(0, x1 - 5), 0, 5, h);
  }

  function syncCleanRipChoice() {
    var chk = document.getElementById("rt-clean-rip-chk");
    if (!chk) return;
    var eligible = Boolean(state.cleanRipAvailable && state.score && state.score.rawFileBytes);
    if (!eligible || state.cleanRipSource !== state.score) state.cleanRipSource = null;
    chk.disabled = !eligible;
    chk.checked = eligible && state.cleanRipSource === state.score;
  }

  function renderAllTakesUI() {
    syncCleanRipChoice();
    var statusEl = document.getElementById("rt-status");
    var gridEl = document.getElementById("rt-takes-grid");
    var rtttlBox = document.getElementById("rt-rtttl-code");
    var startInput = document.getElementById("rt-start-sec");
    var durInput = document.getElementById("rt-dur-sec");
    if (!state.score || !gridEl) return;

    stopCropPreview();
    revokeOldUrls();
    var win = selectHookWindow(state.score, state.startSec, state.durSec, state.autoWindow);
    var fullTotal = Math.max(win.total_s || 0, (state.score && state.score.audioTotalS) || 0, win.start_s + win.duration_s);
    state.totalSec = fullTotal;
    state.startSec = win.start_s;
    state.durSec = win.duration_s;
    if (startInput) {
      startInput.max = String(Math.max(0, Math.ceil(fullTotal)));
      startInput.value = String(Math.round(win.start_s * 10) / 10);
    }
    if (durInput) durInput.value = String(Math.round(win.duration_s * 10) / 10);
    drawCropCanvas(fullTotal, win.start_s, win.duration_s);

    cancelNoteWorker();
    gridEl.textContent = "";
    var stem = safeStem(state.score.title);
    state.rendered = { rtttl: "", stem: stem, takes: {} };
    var details = state.score.title + " · " + state.score.sourceLabel + " · Window " +
      win.start_s.toFixed(1) + "s to " + (win.start_s + win.duration_s).toFixed(1) + "s";
    function setNotesReady(show) {
      var panel = rtttlBox.closest(".rt-rtttl-panel");
      panel.hidden = !show;
      var rtttl = show ? buildRtttl(state.score.title, win) : "";
      rtttlBox.value = rtttl;
      state.rendered.rtttl = rtttl;
    }
    function renderNotes() {
      statusEl.textContent = details + " · " + win.bpm + " BPM";
      setNotesReady(true);
      PRESET_META.forEach(function (preset) {
        appendTake(preset, renderPresetPcm16(win, preset.id, state.handsetSpeaker));
      });
    }

    if (!state.score.audioBuffer) {
      var openBtnNoAudio = document.getElementById("rt-open-in-studio-btn");
      if (openBtnNoAudio) openBtnNoAudio.hidden = true;
      renderNotes();
      return;
    }
    appendTake(PHONE_META, renderPhoneRecording(state.score.audioBuffer, win.start_s, win.duration_s));
    setNotesReady(false);
    var useServerCleanRip = Boolean(state.cleanRipAvailable && state.cleanRipSource === state.score && state.score.rawFileBytes);
    var cropKey = (useServerCleanRip ? "clean:" : "local:") + (state.autoWindow && useServerCleanRip ? "auto/" + win.duration_s : win.start_s + "/" + win.duration_s);
    var target = state.score;
    var openStudioBtn = document.getElementById("rt-open-in-studio-btn");
    if (openStudioBtn) openStudioBtn.hidden = !target.cleanStudioSession;
    function showAnalysis() {
      if (openStudioBtn) openStudioBtn.hidden = !target.cleanStudioSession;
      if (!target.events.length) {
        statusEl.textContent = details + " · No clear melody in this crop. Try another passage for synthesized takes.";
        return;
      }
      win = selectHookWindow(target, win.start_s, win.duration_s, false);
      renderNotes();
    }
    if (target.analysisKey === cropKey) {
      showAnalysis();
      return;
    }
    if (useServerCleanRip) {
      target.serverUploadAttempted = true;
      target.sourceLabel = "Server transcription requested";
      details = target.title + " · " + target.sourceLabel;
      statusEl.textContent = "Sending the full recording and its filename to eleMusic for transcription…";
      var ctrl = new AbortController();
      activeCleanRipAbort = ctrl;
      var autoFlag = state.autoWindow && !target.cleanHookResolved;
      var apiMeta = document.querySelector('meta[name="elemusic-api-origin"]');
      var apiOrigin = apiMeta && apiMeta.content === "https://elemusic.studio" ? apiMeta.content : "";
      fetch(apiOrigin + "/api/ringtone/transcribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-File-Name": encodeURIComponent(target.rawFileName || "audio.mp3"),
          "X-Start-Sec": String(win.start_s),
          "X-Duration-Sec": String(win.duration_s),
          "X-Auto-Hook": autoFlag ? "1" : "0"
        },
        body: target.rawFileBytes,
        signal: ctrl.signal
      })
        .then(function (resp) {
          return resp.json().then(function (doc) {
            if (!resp.ok || !doc || !doc.ok) {
              throw new Error((doc && doc.message) || "Clean-room rip unavailable.");
            }
            return doc;
          });
        })
        .then(function (doc) {
          if (activeCleanRipAbort !== ctrl || state.score !== target) return;
          activeCleanRipAbort = null;
          var actualStart = typeof doc.start_s === "number" ? doc.start_s : win.start_s;
          var actualDur = typeof doc.duration_s === "number" ? doc.duration_s : win.duration_s;
          target.bpm = doc.bpm || target.bpm || 120;
          target.meter = Array.isArray(doc.meter) && doc.meter.length === 2 ? doc.meter : [4, 4];
          target.key = doc.key || "C";
          target.cleanStudioSession = doc.session || null;
          target.sourceLabel = "Clean-Room Rip (" + ((doc.receipt && doc.receipt.route) || "vocal") + (doc.key ? " · " + doc.key : "") + ")";
          target.events = (doc.events || []).map(function (ev) {
            return {
              start_s: Number(ev.start_s || 0) + actualStart,
              dur_s: Math.max(0.03, Number(ev.dur_s || 0.12)),
              pitch: Number(ev.pitch || 60),
              velocity: Number(ev.velocity || 92),
              role: ev.role || "melody"
            };
          });
          if (autoFlag && (Math.abs(actualStart - win.start_s) > 0.25 || Math.abs(actualDur - win.duration_s) > 0.25)) {
            var nextWin = selectHookWindow(target, actualStart, actualDur, false);
            target.cleanHookResolved = true;
            target.autoChorusStart = nextWin.start_s;
            state.autoWindow = false;
            state.startSec = nextWin.start_s;
            state.durSec = nextWin.duration_s;
            target.analysisKey = "clean:" + nextWin.start_s + "/" + nextWin.duration_s;
            renderAllTakesUI();
            return;
          }
          target.cleanHookResolved = true;
          details = target.title + " · " + target.sourceLabel + " · Window " +
            win.start_s.toFixed(1) + "s to " + (win.start_s + win.duration_s).toFixed(1) + "s";
          target.analysisKey = cropKey;
          showAnalysis();
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          if (activeCleanRipAbort !== ctrl || state.score !== target) return;
          activeCleanRipAbort = null;
          statusEl.textContent = details + " · Falling back to in-browser note analysis…";
          runBrowserNoteWorker("local:" + win.start_s + "/" + win.duration_s);
        });
      return;
    }

    function runBrowserNoteWorker(keyOverride) {
      statusEl.textContent = details + " · Finding notes for the three synthesized takes…";
      try {
        var sliced = extractStereoSlice22k(target.audioBuffer, win.start_s, win.duration_s);
        var worker = new Worker("/static/app/retro-ringtone-notes.js?v=180bcca59708");
        activeNoteWorker = worker;
        worker.onmessage = function ({data}) {
          if (activeNoteWorker !== worker || state.score !== target) return;
          cancelNoteWorker();
          target.events = data.events;
          target.bpm = data.bpm;
          target.cleanStudioSession = null;
          target.sourceLabel = target.serverUploadAttempted
            ? "On-device analysis after a server request"
            : "Local recording (Zero Upload)";
          details = target.title + " · " + target.sourceLabel + " · Window " +
            win.start_s.toFixed(1) + "s to " + (win.start_s + win.duration_s).toFixed(1) + "s";
          target.analysisKey = keyOverride || cropKey;
          showAnalysis();
        };
        worker.onerror = function () {
          if (activeNoteWorker !== worker) return;
          cancelNoteWorker();
          statusEl.textContent = details + " · Note analysis is unavailable. The phone recording is ready.";
        };
        worker.postMessage({ sliced: sliced, start: win.start_s }, [sliced.mid.buffer, sliced.side.buffer, sliced.leadFocus.buffer]);
      } catch (_e) {
        cancelNoteWorker();
        statusEl.textContent = details + " · Note analysis is unavailable. The phone recording is ready.";
      }
    }
    runBrowserNoteWorker();

    function appendTake(pm, pcm) {
      var filenameStem = stem + "-" + (pm === PHONE_META ? "flip-phone-recording" : pm.id) + "-Ringtone";
      var wavBuf = packWavBytes(pcm.pcm16, pcm.frames, pcm.sampleRate);
      var m4rBuf = packAlacM4rBytes(pcm.pcm16, pcm.frames, pcm.sampleRate);
      var wavBlob = new Blob([wavBuf], { type: "audio/wav" });
      var playUrl = URL.createObjectURL(wavBlob);
      state.objectUrls.push(playUrl);
      state.rendered.takes[pm.id] = { wavBuf: wavBuf, m4rBuf: m4rBuf };

      var card = document.createElement("article");
      card.className = "rt-take-card";
      card.setAttribute("data-preset", pm.id);

      var head = document.createElement("div");
      head.className = "rt-take-head";
      var h3 = document.createElement("h3");
      h3.textContent = pm.label;
      var badge = document.createElement("span");
      badge.className = "rt-era-pill";
      badge.textContent = pm.badge;
      head.appendChild(h3);
      head.appendChild(badge);

      var desc = document.createElement("p");
      desc.className = "rt-take-desc";
      desc.textContent = pm.desc;

      var audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = playUrl;
      audio.className = "rt-audio-player";

      var actions = document.createElement("div");
      actions.className = "rt-take-actions";

      var btnM4r = document.createElement("button");
      btnM4r.type = "button";
      btnM4r.className = "button gold-btn small-btn";
      btnM4r.setAttribute("data-rt-dl", pm.id + ":m4r");
      btnM4r.textContent = "iPhone .M4R";
      btnM4r.addEventListener("click", function () {
        triggerDownload(new Blob([m4rBuf], { type: "audio/x-m4r" }), filenameStem + ".m4r");
      });

      var btnAndroid = document.createElement("button");
      btnAndroid.type = "button";
      btnAndroid.className = "button small-btn";
      btnAndroid.setAttribute("data-rt-dl", pm.id + ":m4a");
      btnAndroid.textContent = "Android .M4A";
      btnAndroid.addEventListener("click", function () {
        triggerDownload(new Blob([m4rBuf], { type: "audio/mp4" }), filenameStem + ".m4a");
      });

      var btnWav = document.createElement("button");
      btnWav.type = "button";
      btnWav.className = "button quiet small-btn";
      btnWav.setAttribute("data-rt-dl", pm.id + ":wav");
      btnWav.textContent = "Lossless .WAV";
      btnWav.addEventListener("click", function () {
        triggerDownload(new Blob([wavBuf], { type: "audio/wav" }), filenameStem + ".wav");
      });

      actions.appendChild(btnM4r);
      actions.appendChild(btnAndroid);
      actions.appendChild(btnWav);

      card.appendChild(head);
      card.appendChild(desc);
      card.appendChild(audio);
      card.appendChild(actions);
      gridEl.appendChild(card);
    }
  }

  function cancelNoteWorker() {
    if (activeNoteWorker) activeNoteWorker.terminate();
    activeNoteWorker = null;
    if (activeCleanRipAbort) {
      try { activeCleanRipAbort.abort(); } catch (_e) {}
      activeCleanRipAbort = null;
    }
  }

  async function handleLocalFile(file) {
    var statusEl = document.getElementById("rt-status");
    if (!file) return;
    var selection = ++sourceSelection;
    cancelNoteWorker();
    stopCropPreview();
    revokeOldUrls();
    state.score = null;
    syncCleanRipChoice();
    state.rendered = null;
    var openStudioBtn = document.getElementById("rt-open-in-studio-btn");
    if (openStudioBtn) openStudioBtn.hidden = true;
    document.getElementById("rt-takes-grid").replaceChildren();
    document.querySelector(".rt-rtttl-panel").hidden = true;
    var score;
    var name = file.name || "local-file";
    var stem = name.replace(/\.[^.]+$/, "");
    var ext = (name.split(".").pop() || "").toLowerCase();
    if (statusEl) statusEl.textContent = "Reading " + name + " on this device…";

    try {
      if (file.size > 64 * 1024 * 1024) {
        throw new Error("Choose a file up to 64 MB (or up to 25 MB for clean-room server transcription).");
      }
      if (ext === "mid" || ext === "midi") {
        score = parseMidiArrayBuffer(await file.arrayBuffer(), stem);
      } else if (ext === "musicxml" || ext === "xml") {
        score = parseMusicXmlText(await file.text(), stem);
      } else if (ext === "mxl") {
        var mxlXml = await unpackMxlXmlText(await file.arrayBuffer());
        score = parseMusicXmlText(mxlXml, stem);
      } else if (ext === "abc") {
        score = parseAbcScore(await file.text(), stem);
      } else if (ext === "json" || ext === "elemusic-midi" || ext === "elemusic-score") {
        var parsedJson = JSON.parse(await file.text());
        var sessObj = parsedJson && typeof parsedJson.session === "object" ? parsedJson.session : parsedJson;
        score = parseFreeStudioSession(sessObj);
        score.sourceLabel = "Local Studio JSON (In-Browser)";
      } else if (ext === "pdf") {
        var pdfMod = await import("/static/app/local-pdf.mjs?v=1.3.1");
        var pdfRes = await pdfMod.readLocalPdfScore(file);
        if (pdfRes && pdfRes.musicxml) {
          score = parseMusicXmlText(pdfRes.musicxml, stem);
          score.sourceLabel = "Local PDF Sheet Music (In-Browser)";
        } else {
          throw new Error("Could not extract notes from this PDF locally.");
        }
      } else {
        var rawBuf = await file.arrayBuffer();
        var rawCopy = rawBuf.byteLength <= 25 * 1024 * 1024 ? rawBuf.slice(0) : null;
        score = await transcribeAudioArrayBufferInBrowser(rawBuf, stem);
        score.rawFileBytes = rawCopy;
        score.rawFileName = name;
        score.cleanHookResolved = false;
      }
      if (selection !== sourceSelection) return;
      state.score = score;
      state.autoWindow = true;
      renderAllTakesUI();
    } catch (err) {
      if (selection === sourceSelection && statusEl) statusEl.textContent = "Could not read file: " + (err && err.message ? err.message : String(err));
    }
  }

  function loadCurrentWorkstationScore() {
    sourceSelection++;
    try {
      if (typeof window.eleMusicGetCurrentMidiSession === "function") {
        var sess = window.eleMusicGetCurrentMidiSession();
        state.score = parseFreeStudioSession(sess);
        state.autoWindow = true;
        renderAllTakesUI();
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function loadClassic(classicId) {
    sourceSelection++;
    var c = CLASSICS[classicId] || CLASSICS.fur_elise_1810;
    state.score = parseAbcScore(c.abc, c.title);
    state.score.sourceLabel = "Pre-1931 Public Domain Classic";
    state.autoWindow = true;
    renderAllTakesUI();
  }

  function openRetroModal() {
    var dlg = document.getElementById("retro-ringtone-modal");
    if (!dlg) return;
    if (!loadCurrentWorkstationScore()) {
      loadClassic("fur_elise_1810");
    }
    if (typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
    else dlg.setAttribute("open", "open");
  }

  function closeRetroModal() {
    var dlg = document.getElementById("retro-ringtone-modal");
    if (!dlg) return;
    stopCropPreview();
    dlg.querySelectorAll("audio").forEach(function (a) { try { a.pause(); } catch (_e) {} });
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  function playCropPreview() {
    var prevBtn = document.getElementById("rt-preview-crop-btn");
    if (previewSourceNode) {
      stopCropPreview();
      return;
    }
    if (state.score && state.score.audioBuffer) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!previewAudioCtx) previewAudioCtx = new AudioCtx();
      if (previewAudioCtx.state === "suspended") previewAudioCtx.resume();
      var src = previewAudioCtx.createBufferSource();
      src.buffer = state.score.audioBuffer;
      src.connect(previewAudioCtx.destination);
      var st = Math.max(0, Math.min(src.buffer.duration - 0.2, state.startSec || 0));
      var du = Math.max(0.5, Math.min(MAX_CLIP_S, state.durSec || DEFAULT_CLIP_S, src.buffer.duration - st));
      previewSourceNode = src;
      if (prevBtn) prevBtn.textContent = "Stop Preview";
      src.onended = function () {
        if (previewSourceNode === src) {
          previewSourceNode = null;
          if (prevBtn) prevBtn.textContent = "Preview Crop";
        }
      };
      src.start(0, st, du);
      return;
    }
    var polyAudio = document.querySelector('#rt-takes-grid article[data-preset="flip_fm_poly"] audio');
    if (polyAudio) {
      polyAudio.currentTime = 0;
      polyAudio.play().catch(function () {});
    }
  }

  function wireCropCanvasDrag() {
    var canvas = document.getElementById("rt-crop-canvas");
    if (!canvas) return;
    var dragMode = null;
    var dragStartX = 0;
    var origStart = 0;
    var origDur = 24;

    function clientXToSec(clientX) {
      var rect = canvas.getBoundingClientRect();
      var ratio = rect.width > 0 ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : 0;
      return ratio * Math.max(4, state.totalSec || 24);
    }

    canvas.addEventListener("pointerdown", function (ev) {
      if (!state.score) return;
      var rect = canvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      var span = Math.max(4, state.totalSec || 24);
      var px = ev.clientX - rect.left;
      var x0 = ((state.startSec || 0) / span) * rect.width;
      var x1 = (((state.startSec || 0) + (state.durSec || DEFAULT_CLIP_S)) / span) * rect.width;
      dragStartX = ev.clientX;
      origStart = state.startSec || 0;
      origDur = state.durSec || DEFAULT_CLIP_S;

      if (Math.abs(px - x0) <= 12) {
        dragMode = "left";
      } else if (Math.abs(px - x1) <= 12) {
        dragMode = "right";
      } else if (px > x0 && px < x1) {
        dragMode = "move";
      } else {
        var clickedSec = clientXToSec(ev.clientX);
        state.autoWindow = false;
        state.startSec = Math.round(Math.max(0, Math.min(Math.max(0, span - origDur), clickedSec - origDur * 0.5)) * 2) / 2;
        drawCropCanvas(span, state.startSec, state.durSec);
        dragMode = "move";
        origStart = state.startSec;
      }
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(ev.pointerId); } catch (_e) {}
      }
    });

    canvas.addEventListener("pointermove", function (ev) {
      if (!dragMode || !state.score) return;
      var rect = canvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      var span = Math.max(4, state.totalSec || 24);
      var deltaSec = ((ev.clientX - dragStartX) / rect.width) * span;
      state.autoWindow = false;
      if (dragMode === "move") {
        var maxSt = Math.max(0, span - origDur);
        state.startSec = Math.round(Math.max(0, Math.min(maxSt, origStart + deltaSec)) * 2) / 2;
      } else if (dragMode === "left") {
        var origEnd = origStart + origDur;
        var nextSt = Math.max(0, Math.min(origEnd - 4, origStart + deltaSec));
        if (origEnd - nextSt > MAX_CLIP_S) nextSt = origEnd - MAX_CLIP_S;
        state.startSec = Math.round(nextSt * 2) / 2;
        state.durSec = Math.round(Math.max(4, Math.min(MAX_CLIP_S, origEnd - state.startSec)) * 2) / 2;
      } else if (dragMode === "right") {
        var nextDur = Math.max(4, Math.min(MAX_CLIP_S, span - origStart, origDur + deltaSec));
        state.durSec = Math.round(nextDur * 2) / 2;
      }
      drawCropCanvas(span, state.startSec, state.durSec);
    });

    function finishDrag() {
      if (!dragMode) return;
      dragMode = null;
      renderAllTakesUI();
    }
    canvas.addEventListener("pointerup", finishDrag);
    canvas.addEventListener("pointercancel", finishDrag);
  }

  function initRetroRingtonesUI() {
    var openBtn = document.getElementById("ms-retro-ringtone-open-top");
    var closeBtn = document.getElementById("rt-modal-close");
    var useScoreBtn = document.getElementById("rt-use-current-score");
    var fileInput = document.getElementById("rt-local-file-input");
    var startInput = document.getElementById("rt-start-sec");
    var durInput = document.getElementById("rt-dur-sec");
    var speakerChk = document.getElementById("rt-handset-speaker");
    var copyRtttlBtn = document.getElementById("rt-copy-rtttl");
    var dlRtttlBtn = document.getElementById("rt-dl-rtttl");
    var classicsRow = document.getElementById("rt-classics-row");

    var dialog = document.getElementById("retro-ringtone-modal");
    if (dialog) {
      state.cleanRipAvailable = dialog.getAttribute("data-clean-rip-available") === "true";
      var cleanWrap = document.getElementById("rt-clean-rip-wrap");
      if (cleanWrap) cleanWrap.hidden = !state.cleanRipAvailable;
      dialog.addEventListener("close", function () {
        sourceSelection++;
        cancelNoteWorker();
        stopCropPreview();
        revokeOldUrls();
        state.score = null;
        syncCleanRipChoice();
        state.rendered = null;
        document.getElementById("rt-takes-grid").replaceChildren();
      });
    }
    var cleanChk = document.getElementById("rt-clean-rip-chk");
    if (cleanChk) {
      cleanChk.addEventListener("change", function () {
        state.cleanRipSource = cleanChk.checked && state.cleanRipAvailable && state.score && state.score.rawFileBytes
          ? state.score : null;
        if (state.score) {
          state.score.analysisKey = "";
          renderAllTakesUI();
        }
      });
    }
    var openInStudioBtn = document.getElementById("rt-open-in-studio-btn");
    if (openInStudioBtn) {
      openInStudioBtn.addEventListener("click", function () {
        if (state.score && state.score.cleanStudioSession && typeof window.eleMusicLoadMidiSession === "function") {
          window.eleMusicLoadMidiSession(state.score.cleanStudioSession);
          closeRetroModal();
        }
      });
    }
    if (openBtn) openBtn.addEventListener("click", openRetroModal);
    if (closeBtn) closeBtn.addEventListener("click", closeRetroModal);
    if (useScoreBtn) {
      useScoreBtn.addEventListener("click", function () {
        if (!loadCurrentWorkstationScore()) loadClassic("fur_elise_1810");
      });
    }
    if (classicsRow) {
      Object.keys(CLASSICS).forEach(function (cid) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "oct-pill";
        b.setAttribute("data-classic-id", cid);
        b.textContent = CLASSICS[cid].title;
        b.addEventListener("click", function () { loadClassic(cid); });
        classicsRow.appendChild(b);
      });
    }
    if (fileInput) {
      fileInput.addEventListener("change", function () {
        if (fileInput.files && fileInput.files[0]) handleLocalFile(fileInput.files[0]);
      });
    }
    if (startInput) {
      startInput.addEventListener("change", function () {
        state.autoWindow = false;
        state.startSec = parseFloat(startInput.value) || 0;
        renderAllTakesUI();
      });
    }
    if (durInput) {
      durInput.addEventListener("change", function () {
        state.autoWindow = false;
        state.durSec = Math.max(1, Math.min(MAX_CLIP_S, parseFloat(durInput.value) || DEFAULT_CLIP_S));
        renderAllTakesUI();
      });
    }
    var startRange = document.getElementById("rt-start-range");
    var durRange = document.getElementById("rt-dur-range");
    var prevCropBtn = document.getElementById("rt-preview-crop-btn");
    var autoHookBtn = document.getElementById("rt-auto-hook-btn");
    if (startRange) {
      startRange.addEventListener("input", function () {
        state.autoWindow = false;
        state.startSec = parseFloat(startRange.value) || 0;
        drawCropCanvas(state.totalSec || 24, state.startSec, state.durSec || DEFAULT_CLIP_S);
      });
      startRange.addEventListener("change", function () {
        state.autoWindow = false;
        state.startSec = parseFloat(startRange.value) || 0;
        renderAllTakesUI();
      });
    }
    if (durRange) {
      durRange.addEventListener("input", function () {
        state.autoWindow = false;
        state.durSec = Math.max(4, Math.min(MAX_CLIP_S, parseFloat(durRange.value) || DEFAULT_CLIP_S));
        drawCropCanvas(state.totalSec || 24, state.startSec || 0, state.durSec);
      });
      durRange.addEventListener("change", function () {
        state.autoWindow = false;
        state.durSec = Math.max(4, Math.min(MAX_CLIP_S, parseFloat(durRange.value) || DEFAULT_CLIP_S));
        renderAllTakesUI();
      });
    }
    if (prevCropBtn) {
      prevCropBtn.addEventListener("click", playCropPreview);
    }
    if (autoHookBtn) {
      autoHookBtn.addEventListener("click", function () {
        state.autoWindow = true;
        if (state.score) state.score.cleanHookResolved = false;
        renderAllTakesUI();
      });
    }
    document.querySelectorAll("[data-rt-size-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.autoWindow = false;
        state.durSec = Math.max(4, Math.min(MAX_CLIP_S, Number(btn.getAttribute("data-rt-size-preset") || DEFAULT_CLIP_S)));
        renderAllTakesUI();
      });
    });
    wireCropCanvasDrag();
    if (speakerChk) {
      speakerChk.addEventListener("change", function () {
        state.handsetSpeaker = Boolean(speakerChk.checked);
        if (activeCleanRipAbort || activeNoteWorker) return;
        renderAllTakesUI();
      });
    }
    if (copyRtttlBtn) {
      copyRtttlBtn.addEventListener("click", function () {
        var box = document.getElementById("rt-rtttl-code");
        if (box && navigator.clipboard) {
          navigator.clipboard.writeText(box.value).then(function () {
            copyRtttlBtn.textContent = "Copied RTTTL!";
            setTimeout(function () { copyRtttlBtn.textContent = "Copy .RTTTL"; }, 1800);
          });
        }
      });
    }
    if (dlRtttlBtn) {
      dlRtttlBtn.addEventListener("click", function () {
        if (!state.rendered || !state.rendered.rtttl) return;
        triggerDownload(new Blob([state.rendered.rtttl], { type: "text/plain;charset=utf-8" }), state.rendered.stem + "-Nokia.rtttl");
      });
    }
  }

  window.EleMusicRetroRingtones = {
    open: openRetroModal,
    parseAbcScore: parseAbcScore,
    renderPresetPcm16: renderPresetPcm16,
    packAlacM4rBytes: packAlacM4rBytes
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initRetroRingtonesUI);
  } else {
    initRetroRingtonesUI();
  }
})();
