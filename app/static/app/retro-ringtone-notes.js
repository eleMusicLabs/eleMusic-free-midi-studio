"use strict";

// Only cropped, resampled PCM enters this local worker.
const SR = 22050;
const TWO_PI = Math.PI * 2;

function midiHz(p) {
  return 440 * Math.pow(2, (p - 69) / 12);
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

function radix2FftInplace(re, im) {
  var n = re.length;
  var i, j = 0, bit, len, half, ang, wRe, wIm, uRe, uIm, vRe, vIm, tmp;
  for (i = 1; i < n; i++) {
    bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }
  for (len = 2; len <= n; len <<= 1) {
    half = len >> 1;
    ang = -TWO_PI / len;
    var stepRe = Math.cos(ang), stepIm = Math.sin(ang);
    for (i = 0; i < n; i += len) {
      wRe = 1.0; wIm = 0.0;
      for (j = 0; j < half; j++) {
        uRe = re[i + j]; uIm = im[i + j];
        vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe; im[i + j + half] = uIm - vIm;
        tmp = wRe * stepRe - wIm * stepIm;
        wIm = wRe * stepIm + wIm * stepRe;
        wRe = tmp;
      }
    }
  }
}

function extractMultiHarmonicNotesDsp(yHarm, sideArr, sr) {
  // 2048-pt Hann STFT @ 22,050 Hz (hop 441 = 20ms = 50 fps), stereo side attenuation + multi-harmonic comb salience
  var nfft = 2048, hop = 441;
  var hann = new Float32Array(nfft);
  for (var w = 0; w < nfft; w++) hann[w] = 0.5 * (1 - Math.cos((TWO_PI * w) / nfft));
  var nFrames = Math.max(1, Math.floor((yHarm.length - nfft) / hop) + 1);
  if (yHarm.length < nfft) return { notes: [], melody: [] };
  var nBins = (nfft >> 1) + 1;
  var magMat = new Array(nFrames);
  var re = new Float32Array(nfft), im = new Float32Array(nfft);
  var sRe = new Float32Array(nfft), sIm = new Float32Array(nfft);

  for (var f = 0; f < nFrames; f++) {
    var off = f * hop;
    for (var k = 0; k < nfft; k++) {
      re[k] = yHarm[off + k] * hann[k];
      im[k] = 0;
      sRe[k] = sideArr ? sideArr[off + k] * hann[k] : 0;
      sIm[k] = 0;
    }
    radix2FftInplace(re, im);
    if (sideArr) radix2FftInplace(sRe, sIm);
    var row = new Float32Array(nBins);
    for (var b = 0; b < nBins; b++) {
      var mMid = Math.hypot(re[b], im[b]);
      var mSide = sideArr ? Math.hypot(sRe[b], sIm[b]) : 0;
      row[b] = Math.max(0, mMid - 0.55 * mSide);
    }
    magMat[f] = row;
  }

  // Median across time rejects short attacks. Preserve relative linear energy so a
  // faint overtone cannot become as salient as a foreground voice in a dense mix.
  const firstPitch = 32;
  const lastPitch = 92;
  const partialBins = Array.from({length: lastPitch - firstPitch + 1}, (_, offset) =>
    [0.5, 1, 2, 3, 4].map(partial => midiHz(firstPitch + offset) * partial * nfft / sr));
  const salMat = [];
  let globalMax = 0;
  const spectrum = new Float32Array(nBins);
  for (let t = 0; t < nFrames; t++) {
    const left = magMat[Math.max(0, t - 2)];
    const center = magMat[t];
    const right = magMat[Math.min(nFrames - 1, t + 2)];
    for (let bin = 0; bin < nBins; bin++) {
      spectrum[bin] = Math.max(Math.min(left[bin], center[bin]), Math.min(Math.max(left[bin], center[bin]), right[bin]));
    }
    const row = new Float32Array(partialBins.length);
    for (let pi = 0; pi < row.length; pi++) {
      const levels = partialBins[pi].map(pos => {
        const bin = Math.floor(pos);
        return bin + 1 < nBins ? spectrum[bin] + (pos - bin) * (spectrum[bin + 1] - spectrum[bin]) : 0;
      });
      const [sub, fundamental, second, third, fourth] = levels;
      // A strong upper partial by itself also fits numerous subharmonics.
      // Require energy at the fundamental before awarding the harmonic bonus.
      const harmonics = 0.6 * second + 0.37 * third + 0.18 * fourth;
      row[pi] = Math.max(0, fundamental + Math.min(2 * fundamental, harmonics) - 0.25 * sub);
      globalMax = Math.max(globalMax, row[pi]);
    }
    salMat.push(row);
  }

  if (globalMax < 0.01) return { notes: [], melody: [] };
  const candidates = [];
  var active = {};
  var outNotes = [];
  var frameS = hop / sr;
  for (var ft = 0; ft < nFrames; ft++) {
    var srRow = salMat[ft];
    var framePks = [];
    for (var pIdx = 1; pIdx < srRow.length - 1; pIdx++) {
      var v = srRow[pIdx] / globalMax;
      if (v >= 0.055 && srRow[pIdx] >= srRow[pIdx - 1] && srRow[pIdx] >= srRow[pIdx + 1]) {
        framePks.push({ pitch: firstPitch + pIdx, amp: v });
      }
    }
    framePks.sort(function (a3, b3) { return b3.amp - a3.amp; });
    const melodic = framePks.filter(note => note.pitch >= 50).slice(0, 5);
    melodic.push({pitch: 0, amp: 0.045});
    candidates.push(melodic);
    var topSet = {};
    framePks.slice(0, 4).forEach(function (pk) { topSet[pk.pitch] = pk.amp; });

    Object.keys(active).forEach(function (pkStr) {
      var mp = Number(pkStr);
      if (topSet[mp] !== undefined) {
        active[mp].lastF = ft;
        active[mp].ampSum += topSet[mp];
        active[mp].cnt++;
        delete topSet[mp];
      } else if (ft - active[mp].lastF >= 2) {
        var durF = active[mp].lastF - active[mp].startF + 1;
        if (durF >= 4) {
          outNotes.push({
            onset_s: active[mp].startF * frameS,
            offset_s: (active[mp].lastF + 1) * frameS,
            pitch: mp,
            amp: active[mp].ampSum / Math.max(1, active[mp].cnt)
          });
        }
        delete active[mp];
      }
    });
    Object.keys(topSet).forEach(function (pkStr2) {
      var mp2 = Number(pkStr2);
      active[mp2] = { startF: ft, lastF: ft, ampSum: topSet[mp2], cnt: 1 };
    });
  }
  Object.keys(active).forEach(function (pkStr3) {
    var mp3 = Number(pkStr3);
    var durF2 = active[mp3].lastF - active[mp3].startF + 1;
    if (durF2 >= 4) {
      outNotes.push({
        onset_s: active[mp3].startF * frameS,
        offset_s: (active[mp3].lastF + 1) * frameS,
        pitch: mp3,
        amp: active[mp3].ampSum / Math.max(1, active[mp3].cnt)
      });
    }
  });
  // Pick a continuous lead through the frame candidates. A rest state lets the
  // path fall silent as the foreground disappears. Bass remains in the polyphony.
  let previous = [];
  const links = [];
  for (let f = 0; f < candidates.length; f++) {
    const frame = candidates[f];
    const back = [];
    const current = frame.map(note => {
      let score = 0;
      let index = 0;
      if (f) {
        score = -Infinity;
        for (let j = 0; j < previous.length; j++) {
          const prior = candidates[f - 1][j];
          const leap = Math.abs(prior.pitch - note.pitch);
          const penalty = !prior.pitch || !note.pitch ? 0.045 : (leap ? 0.14 + Math.min(24, leap) * 0.012 : 0);
          const value = previous[j] - penalty;
          if (value > score) { score = value; index = j; }
        }
      }
      back.push(index);
      return score + (note.pitch && note.pitch < 55 ? note.amp * 0.35 : note.amp);
    });
    previous = current;
    links.push(back);
  }
  let index = previous.indexOf(Math.max(...previous));
  const path = new Array(candidates.length);
  for (let f = path.length - 1; f >= 0; f--) {
    path[f] = candidates[f][index];
    index = links[f][index];
  }
  const melody = [];
  for (let start = 0; start < path.length;) {
    let end = start + 1;
    let strength = path[start].amp;
    while (end < path.length && path[end].pitch === path[start].pitch) strength += path[end++].amp;
    if (path[start].pitch && end - start >= 4) {
      const halfWindow = nfft / (2 * sr);
      melody.push({ pitch: path[start].pitch, amp: strength / (end - start),
        onset_s: start === 0 ? 0 : start * frameS + halfWindow, offset_s: end * frameS + halfWindow });
    }
    start = end;
  }
  return { notes: outNotes, melody: melody };
}

function analyzeCrop(sliced, sliceStartS) {
  var y22k = sliced.leadFocus;
  var durS = y22k.length / SR;

  // Attenuate low kick drum (< 150 Hz) before multi-harmonic STFT so sub-bass hits never masquerade as melody notes
  var yHarm = new Float32Array(sliced.mid);
  applyBiquad.apply(null, [yHarm].concat(biquadHp(SR, 145, 0.7071)));

  // Estimate BPM + percussive ratio from sub-band envelope flux
  var yKick = new Float32Array(y22k);
  applyBiquad.apply(null, [yKick].concat(biquadLp(SR, 155, 0.7071)));
  var ySnare = new Float32Array(y22k);
  applyBiquad.apply(null, [ySnare].concat(biquadHp(SR, 240, 0.7071)));
  applyBiquad.apply(null, [ySnare].concat(biquadLp(SR, 2400, 0.7071)));
  var yHat = new Float32Array(y22k);
  applyBiquad.apply(null, [yHat].concat(biquadHp(SR, 5200, 0.7071)));

  var hop = 256, hopS = hop / SR;
  var nFrames = Math.max(1, Math.floor(y22k.length / hop));
  var fullEnv = new Float32Array(nFrames);
  var kickFlux = new Float32Array(nFrames);
  var snareFlux = new Float32Array(nFrames);
  var hatFlux = new Float32Array(nFrames);
  var prevF = 0, prevK = 0, prevS = 0, prevH = 0;
  var crestSum = 0, rmsSum = 0;
  for (var fi = 0; fi < nFrames; fi++) {
    var base = fi * hop;
    var ef = 0, ek = 0, es = 0, eh = 0;
    for (var j = 0; j < hop; j++) {
      var vf = y22k[base + j];
      var vk = yKick[base + j];
      var vs = ySnare[base + j];
      var vh = yHat[base + j];
      ef += vf * vf; ek += vk * vk; es += vs * vs; eh += vh * vh;
    }
    var rf = Math.sqrt(ef / hop), rk = Math.sqrt(ek / hop), rs = Math.sqrt(es / hop), rh = Math.sqrt(eh / hop);
    fullEnv[fi] = Math.max(0, rf - prevF);
    kickFlux[fi] = Math.max(0, rk - prevK);
    snareFlux[fi] = Math.max(0, rs - prevS);
    hatFlux[fi] = Math.max(0, rh - prevH);
    prevF = rf; prevK = rk; prevS = rs; prevH = rh;
    crestSum += fullEnv[fi];
    rmsSum += rf;
  }

  var bestBpm = 120, bestAc = -1;
  if (nFrames >= 80) {
    var rawPulse = new Float32Array(nFrames);
    for (var pi = 0; pi < nFrames; pi++) {
      rawPulse[pi] = fullEnv[pi] + 0.85 * kickFlux[pi] + 0.85 * snareFlux[pi] + 0.35 * hatFlux[pi];
    }
    var zEnv = new Float32Array(nFrames);
    var pulsePeak = 0;
    for (var zi = 0; zi < nFrames; zi++) {
      var za = Math.max(0, zi - 16), zb = Math.min(nFrames, zi + 17);
      var zSum = 0;
      for (var zk = za; zk < zb; zk++) zSum += rawPulse[zk];
      var zVal = Math.max(0, rawPulse[zi] - zSum / Math.max(1, zb - za));
      zEnv[zi] = zVal;
      if (zVal > pulsePeak) pulsePeak = zVal;
    }
    function corrAtLag(lagF) {
      var li = lagF | 0;
      var frac = lagF - li;
      if (li <= 2 || li + 2 >= nFrames) return 0;
      var cntL = nFrames - li - 1;
      var accL = 0;
      for (var m = 0; m < cntL; m++) {
        var vNext = zEnv[m + li] * (1 - frac) + zEnv[m + li + 1] * frac;
        accL += zEnv[m] * vNext;
      }
      return accL / Math.max(1, cntL);
    }
    if (pulsePeak > 1e-4) {
      var candC1 = new Float32Array(180);
      var candC4 = new Float32Array(180);
      var candSc = new Float32Array(180);
      for (var cb = 78; cb <= 172; cb++) {
        var lag = 60 / cb / hopS;
        if (lag <= 3 || lag >= nFrames >> 1) continue;
        var c1 = corrAtLag(lag);
        var c2 = corrAtLag(2 * lag);
        var c4 = (4 * lag + 4 < nFrames) ? corrAtLag(4 * lag) : c2;
        var ch = corrAtLag(0.5 * lag);
        candC1[cb] = c1;
        candC4[cb] = c4;
        var prior = Math.exp(-0.5 * Math.pow((cb - 120) / 48, 2));
        var sc = (c1 + 0.45 * c2 + 0.45 * c4 + 0.22 * ch) * (0.88 + 0.12 * prior);
        candSc[cb] = sc;
        if (sc > bestAc) { bestAc = sc; bestBpm = cb; }
      }
      // If a dotted-quarter 2/3 alias (e.g. 100 BPM for a 150 BPM 4/4 groove) won, prefer 1.5x only when its 4-beat bar periodicity is stronger
      var up32 = Math.round(bestBpm * 1.5);
      if (
        bestBpm >= 88 &&
        bestBpm <= 114 &&
        up32 <= 172 &&
        candSc[up32] >= 0.78 * bestAc &&
        candC1[up32] >= 0.55 * candC1[bestBpm] &&
        candC4[up32] >= 1.05 * candC4[bestBpm]
      ) {
        bestBpm = up32;
      }
    }
  }

  const tracking = extractMultiHarmonicNotesDsp(yHarm, sliced.side, SR);
  const rawNotes = tracking.notes;
  const picked = tracking.melody;
  var leadEvents = [];
  if (picked.length) {
    // Coalesce rapid +-1 semitone vibrato trills
    var merged = [];
    var idx = 0;
    while (idx < picked.length) {
      var cur = { onset_s: picked[idx].onset_s, offset_s: picked[idx].offset_s, pitch: picked[idx].pitch, amp: picked[idx].amp };
      while (idx + 2 < picked.length) {
        var midN = picked[idx + 1], nxtN = picked[idx + 2];
        if (
          nxtN.pitch === cur.pitch &&
          Math.abs(midN.pitch - cur.pitch) <= 1 &&
          midN.offset_s - midN.onset_s <= 0.145 &&
          midN.onset_s - cur.offset_s <= 0.06 &&
          nxtN.onset_s - midN.offset_s <= 0.06
        ) {
          cur.offset_s = Math.max(cur.offset_s, nxtN.offset_s);
          idx += 2;
        } else {
          break;
        }
      }
      if (merged.length && merged[merged.length - 1].pitch === cur.pitch && cur.onset_s - merged[merged.length - 1].offset_s <= 0.045) {
        merged[merged.length - 1].offset_s = Math.max(merged[merged.length - 1].offset_s, cur.offset_s);
      } else {
        merged.push(cur);
      }
      idx++;
    }

    var step16 = 60 / bestBpm / 4;
    for (var li = 0; li < merged.length; li++) {
      var n0 = merged[li];
      var onQ = 0.65 * (Math.round(n0.onset_s / step16) * step16) + 0.35 * n0.onset_s;
      var offQ = Math.max(onQ + 0.09, 0.65 * (Math.round(n0.offset_s / step16) * step16) + 0.35 * n0.offset_s);
      if (li + 1 < merged.length) {
        var nxtOn = 0.65 * (Math.round(merged[li + 1].onset_s / step16) * step16) + 0.35 * merged[li + 1].onset_s;
        if (offQ > nxtOn - 0.012) offQ = Math.max(onQ + 0.075, nxtOn - 0.012);
      }
      var pAdj = n0.pitch;
      while (pAdj < 52) pAdj += 12;
      while (pAdj > 91) pAdj -= 12;
      leadEvents.push({
        start_s: sliceStartS + Math.max(0, onQ),
        dur_s: Math.max(0.08, Math.min(4.0, offQ - onQ)),
        pitch: pAdj,
        velocity: Math.max(88, Math.min(120, Math.round(92 + (n0.amp || 0.7) * 26))),
        role: "melody"
      });
    }

    if (leadEvents.length) {
      var sortedP = leadEvents.map(function (e) { return e.pitch; }).sort(function (a, b) { return a - b; });
      var medP = sortedP[sortedP.length >> 1];
      if (medP < 69) {
        leadEvents = leadEvents.map(function (e) {
          return { start_s: e.start_s, dur_s: e.dur_s, pitch: Math.min(92, e.pitch + 12), velocity: e.velocity, role: "melody" };
        });
      }
    }
  }

  // Clean Half-Bar Major/Minor Triad Chord Pads + Beat-Locked Root Bass
  var backingEvents = [];
  var halfBarS = 2 * (60 / bestBpm);
  var nSlots = Math.max(1, Math.ceil(durS / halfBarS));
  var majT = [1.2, 0, 0, 0, 1.0, 0, 0, 1.05, 0, 0, 0, 0];
  var minT = [1.2, 0, 0, 1.0, 0, 0, 0, 1.05, 0, 0, 0, 0];
  for (var si = 0; si < nSlots; si++) {
    var t0 = si * halfBarS, t1 = Math.min(durS, (si + 1) * halfBarS);
    if (t1 - t0 < 0.22) continue;
    var cVec = new Float32Array(12);
    var bVec = new Float32Array(12);
    rawNotes.forEach(function (rn) {
      var ov = Math.min(t1, rn.offset_s) - Math.max(t0, rn.onset_s);
      if (ov > 0.05) {
        var pc = ((rn.pitch % 12) + 12) % 12;
        cVec[pc] += ov * (rn.amp || 0.5) * 1.4;
        if (rn.pitch <= 53) bVec[pc] += ov * (rn.amp || 0.5) * 2.2;
      }
    });
    var maxC = 0;
    for (var cIdx = 0; cIdx < 12; cIdx++) if (cVec[cIdx] > maxC) maxC = cVec[cIdx];
    if (maxC < 0.04 && leadEvents.length) {
      leadEvents.forEach(function (le) {
        var lRel = le.start_s - sliceStartS;
        var ov2 = Math.min(t1, lRel + le.dur_s) - Math.max(t0, lRel);
        if (ov2 > 0.04) { cVec[le.pitch % 12] += ov2; maxC = Math.max(maxC, cVec[le.pitch % 12]); }
      });
    }
    if (maxC < 0.02) continue;
    var bestRoot = 0, bestMinor = false, bestChordSc = -1e9;
    for (var rt = 0; rt < 12; rt++) {
      var smaj = 0.35 * bVec[rt], smin = 0.35 * bVec[rt];
      for (var iv = 0; iv < 12; iv++) {
        smaj += cVec[(rt + iv) % 12] * majT[iv];
        smin += cVec[(rt + iv) % 12] * minT[iv];
      }
      if (smaj > bestChordSc) { bestChordSc = smaj; bestRoot = rt; bestMinor = false; }
      if (smin > bestChordSc) { bestChordSc = smin; bestRoot = rt; bestMinor = true; }
    }
    var padDur = Math.max(0.20, (t1 - t0) * 0.90);
    var triad = bestMinor ? [0, 3, 7] : [0, 4, 7];
    const chordPitches = triad.map(interval => {
      const pitch = 48 + (bestRoot + interval) % 12;
      return pitch < 52 ? pitch + 12 : pitch;
    }).sort((a, b) => a - b);
    chordPitches.forEach((pitch, i) => {
      // FM plays all chord voices. The 8-bit take has a single arpeggio channel.
      backingEvents.push({ start_s: sliceStartS + t0, dur_s: padDur, pitch, velocity: 60,
        role: "chords", arpPitches: i === 0 ? chordPitches : [] });
    });
    var bassP = 36 + bestRoot;
    if (bassP > 45) bassP -= 12;
    var beatDur = 60 / bestBpm;
    backingEvents.push({ start_s: sliceStartS + t0, dur_s: Math.min(padDur, beatDur * 0.88), pitch: bassP, velocity: 84, role: "bass" });
    if (t0 + beatDur < t1 - 0.12) {
      var fifthP = 36 + ((bestRoot + 7) % 12);
      if (fifthP > 47) fifthP -= 12;
      backingEvents.push({ start_s: sliceStartS + t0 + beatDur, dur_s: Math.min(t1 - (t0 + beatDur), beatDur * 0.85), pitch: fifthP, velocity: 76, role: "bass" });
    }
  }

  // Smart Percussive-Ratio Drum Gate (ballads stay drum-free; groove tracks get real kick/snare/hat hits!)
  var transientRatio = crestSum / Math.max(1e-6, rmsSum);
  if (transientRatio >= 0.11) {
    var drumBands = [
      [36, kickFlux, 0.36, 106],
      [38, snareFlux, 0.40, 96],
      [42, hatFlux, 0.38, 74]
    ];
    var minWait = Math.max(2, Math.round((0.12 * SR) / hop));
    drumBands.forEach(function (db) {
      var dPitch = db[0], flx = db[1], relTh = db[2], bVel = db[3];
      var mx = 0;
      for (var z = 0; z < flx.length; z++) if (flx[z] > mx) mx = flx[z];
      if (mx < 1e-4) return;
      var lastPk = -minWait;
      for (var ti = 2; ti < flx.length - 2; ti++) {
        if (ti - lastPk < minWait) continue;
        var vn = flx[ti] / mx;
        var avg = 0, cnt2 = 0;
        for (var w = Math.max(0, ti - 6); w <= Math.min(flx.length - 1, ti + 6); w++) { avg += flx[w] / mx; cnt2++; }
        avg /= Math.max(1, cnt2);
        if (vn >= avg + relTh && flx[ti] >= flx[ti - 1] && flx[ti] >= flx[ti + 1]) {
          lastPk = ti;
          backingEvents.push({
            start_s: sliceStartS + ti * hopS,
            dur_s: 0.09,
            pitch: dPitch,
            velocity: Math.max(48, Math.min(118, Math.round(bVel * (0.65 + 0.35 * vn)))),
            role: "drums"
          });
        }
      }
    });
  }

  return { bpm: bestBpm, events: leadEvents.length ? leadEvents.concat(backingEvents) : [] };
}

self.onmessage = function ({ data }) {
  self.postMessage(analyzeCrop(data.sliced, data.start));
};
