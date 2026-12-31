// Read an explicit quarter-note metronome mark above the opening system.
// Accept a filled note with an unflagged stem, an equals sign, and an
// unambiguous integer. Other units and tempo words require manual review.
const W = 12,
  H = 18;
let digitTemplates;

function sample(box, inkAt) {
  const grid = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sx = box.l + Math.floor(((x + 0.5) * (box.r - box.l + 1)) / W);
      const sy = box.t + Math.floor(((y + 0.5) * (box.b - box.t + 1)) / H);
      grid[y * W + x] = inkAt(sx, sy);
    }
  return grid;
}

function templates() {
  if (digitTemplates) return digitTemplates;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const result = [];
  for (const font of ['serif', 'sans-serif'])
    for (const weight of ['normal', 'bold'])
      for (const size of [18, 20, 22, 24, 26, 28, 30, 32, 34, 36]) {
        ctx.font = weight + ' ' + size + 'px ' + font;
        for (let digit = 0; digit < 10; digit++) {
          ctx.clearRect(0, 0, 48, 48);
          ctx.fillText(String(digit), 4, 38);
          const pixels = ctx.getImageData(0, 0, 48, 48).data;
          // Antialiasing varies with ink weight and raster resolution.
          // Reuse each rendered digit at three coverage thresholds.
          for (const alpha of [96, 160, 208]) {
            const ink = (x, y) => Number(pixels[4 * (y * 48 + x) + 3] >= alpha);
            let l = 48,
              r = 0,
              t = 48,
              b = 0;
            for (let y = 0; y < 48; y++)
              for (let x = 0; x < 48; x++)
                if (ink(x, y)) {
                  l = Math.min(l, x);
                  r = Math.max(r, x);
                  t = Math.min(t, y);
                  b = Math.max(b, y);
                }
            result.push({ digit, grid: sample({ l, r, t, b }, ink), aspect: (r - l + 1) / (b - t + 1) });
          }
        }
      }
  return (digitTemplates = result);
}

function readDigits(bounds, ink) {
  // Split touching digits at columns with little ink; require one confident
  // reading of the entire number even when there are multiple plausible cuts.
  const { l, r, t, b } = bounds,
    height = b - t + 1;
  if (height < 9 || height > 96 || r - l + 1 > 3 * height) return null;
  const cuts = [l];
  for (let x = l + 1; x <= r; x++) {
    let hits = 0;
    for (let y = t; y <= b; y++) hits += ink(x, y);
    if (hits <= Math.max(1, height * 0.3)) cuts.push(x);
  }
  cuts.push(r + 1);
  if (cuts.length > 48) return null;
  const bestByNumber = new Map(),
    segments = new Map();
  function digitAt(x0, x1) {
    const key = x0 * 8192 + x1;
    if (segments.has(key)) return segments.get(key);
    let left = x1,
      right = x0,
      top = b,
      bottom = t;
    for (let x = x0; x < x1; x++)
      for (let y = t; y <= b; y++)
        if (ink(x, y)) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
    const aspect = (right - left + 1) / (bottom - top + 1);
    if (bottom - top < height * 0.68 || aspect < 0.16 || aspect > 1) return null;
    const grid = sample({ l: left, r: right, t: top, b: bottom }, ink),
      scores = Array(10).fill(0);
    for (const ref of templates()) {
      let common = 0,
        total = 0;
      for (let i = 0; i < grid.length; i++) {
        common += grid[i] & ref.grid[i];
        total += grid[i] + ref.grid[i];
      }
      const fit = (2 * common) / Math.max(1, total) - 0.1 * Math.abs(Math.log(aspect / ref.aspect));
      scores[ref.digit] = Math.max(scores[ref.digit], fit);
    }
    const ranked = scores.map((fit, digit) => ({ fit, digit })).sort((a, b) => b.fit - a.fit);
    // A distinct numeral can differ from the browser font in stroke weight.
    // Only accept a lower absolute fit with a much wider winning margin.
    const margin = ranked[0].fit - ranked[1].fit;
    const result = (ranked[0].fit >= .83 && margin >= .025) ||
      (ranked[0].fit >= .80 && margin >= .09) ? ranked[0] : null;
    segments.set(key, result);
    return result;
  }
  function walk(start, value, quality, n) {
    if (n === 3) return;
    for (const end of cuts) {
      if (end - start < height * 0.2 || end - start > height * 1.12) continue;
      const match = digitAt(start, end);
      if (!match || (!n && !match.digit)) continue;
      const number = value * 10 + match.digit,
        fit = Math.min(quality, match.fit);
      if (end === r + 1) {
        if (number >= 36 && number <= 260)
          bestByNumber.set(number, Math.max(bestByNumber.get(number) || 0, fit));
      } else if (number <= 26) walk(end, number, fit, n + 1);
    }
  }
  walk(l, 0, 1, 0);
  const ranked = [...bestByNumber].sort((a, b) => b[1] - a[1]);
  return ranked.length && (!ranked[1] || ranked[0][1] - ranked[1][1] > 0.045) ? ranked[0][0] : null;
}

export function scanQuarterTempo(page, staff) {
  if (!staff || typeof document === 'undefined') return null;
  const gap = staff.gap,
    top = Math.max(0, Math.round(staff.top - 18 * gap));
  const left = Math.max(0, Math.floor(staff.left - 3 * gap));
  const width = Math.min(page.width - left, Math.ceil(staff.right - left + gap));
  const height = Math.min(page.height - top, Math.floor(staff.top - top - gap * 0.75));
  if (width <= 0 || height <= 0) return null;
  const ink = (x, y) => page.ink[y * page.width + x];
  const seen = new Uint8Array(width * height),
    queue = new Int32Array(width * height),
    boxes = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || !ink(left + (i % width), top + Math.floor(i / width))) continue;
    let head = 0,
      tail = 1,
      l = width,
      r = 0,
      t = height,
      b = 0;
    queue[0] = i;
    seen[i] = 1;
    while (head < tail) {
      const p = queue[head++],
        x = p % width,
        y = Math.floor(p / width);
      l = Math.min(l, x);
      r = Math.max(r, x);
      t = Math.min(t, y);
      b = Math.max(b, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const next = ny * width + nx;
          if (!seen[next] && ink(left + nx, top + ny)) {
            seen[next] = 1;
            queue[tail++] = next;
          }
        }
    }
    if (tail >= 2 && r - l < 7 * gap && b - t < 5 * gap)
      boxes.push({ l: left + l, r: left + r, t: top + t, b: top + b, pixels: tail });
    if (boxes.length > 4000) return null;
  }
  const bars = boxes.filter(
    (q) =>
      q.r - q.l >= gap * 0.45 &&
      q.r - q.l <= 2.6 * gap &&
      q.b - q.t + 1 <= (q.r - q.l + 1) * 0.3 &&
      q.pixels > 0.72 * (q.r - q.l + 1) * (q.b - q.t + 1)
  );
  if (bars.length > 80) return null;
  const found = new Set();
  let candidates = 0;
  for (const a of bars)
    for (const z of bars) {
      if (
        z.t <= a.b ||
        z.t - a.t > gap * 0.85 ||
        Math.abs(a.l - z.l) > gap * 0.2 ||
        Math.abs(a.r - z.r) > gap * 0.2
      )
        continue;
      const mid = (a.t + z.b) / 2;
      const beat = boxes.find(
        (q) =>
          q.r < a.l &&
          a.l - q.r < 1.8 * gap &&
          q.b > mid &&
          q.t < mid &&
          q.b - q.t >= gap &&
          q.b - q.t < 3.5 * gap &&
          q.r - q.l > gap * 0.35 &&
          q.r - q.l < (q.b - q.t) * 0.64
      );
      if (!beat) continue;
      const bw = beat.r - beat.l + 1,
        bh = beat.b - beat.t + 1;
      let stemInk = 0,
        headInk = 0;
      for (let y = beat.t; y <= beat.b; y++)
        for (let x = beat.l; x <= beat.r; x++) {
          if (!ink(x, y)) continue;
          if (y < beat.t + 0.55 * bh && x < beat.l + 0.62 * bw) stemInk++;
          if (y >= beat.t + 0.68 * bh) headInk++;
        }
      if (stemInk > bh * 0.09 || headInk < 0.14 * bh * bw) continue;
      // Dots or flags change the beat unit. Abstain if an extra mark appears between beat and equals.
      if (boxes.some((q) => q !== beat && q.l > beat.r && q.r < a.l && q.b >= beat.t && q.t <= beat.b))
        continue;
      // A half-note head has a white interior; a flag branches near the upper stem.
      let interiorWhite = 0;
      for (let y = beat.t + Math.floor(0.68 * bh); y < beat.b; y++) {
        let first = -1,
          last = -1;
        for (let x = beat.l; x <= beat.r; x++)
          if (ink(x, y)) {
            if (first < 0) first = x;
            last = x;
          }
        if (first >= 0 && last - first > bw * 0.45)
          for (let x = first + 1; x < last; x++) if (!ink(x, y)) interiorWhite++;
      }
      // Allow a one-pixel notch where the stem meets a filled head.
      if (interiorWhite > 1 || (interiorWhite && bw < 12)) continue;
      let group = null;
      for (const q of boxes
        .filter((q) => q.l > Math.max(a.r, z.r) && q.t <= mid && q.b >= mid)
        .sort((u, v) => u.l - v.l)) {
        if (q.l - (group?.r ?? a.r) > (group ? gap * 0.52 : gap * 1.5)) break;
        if (q.b - q.t < 0.65 * gap || q.b - q.t > 3 * gap) break;
        group = group
          ? { l: group.l, r: q.r, t: Math.min(group.t, q.t), b: Math.max(group.b, q.b) }
          : { ...q };
      }
      if (group) {
        if (++candidates > 8) return null;
        // Do not silently accept just the first number in a tempo range or decimal.
        if (
          boxes.some(
            (q) =>
              q.l > group.r &&
              q.l - group.r < gap * 0.75 &&
              q.b >= group.t &&
              q.t <= group.b &&
              q.b - q.t < gap * 0.65
          )
        )
          continue;
        const value = readDigits(group, ink);
        if (value) found.add(value);
      }
    }
  return found.size === 1 ? [...found][0] : null;
}
