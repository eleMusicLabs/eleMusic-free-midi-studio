// On-device recognition of printed staves, key signatures and measured notes from page pixels.
import { glyphs } from './local-pdf-scan-glyphs.mjs';

const pitchClasses = [0, 2, 4, 5, 7, 9, 11];
const staffFailure = 'Studio could not identify readable staff lines on this page.';
const notationFailure = 'Some printed notation on this page could not be transcribed confidently.';
function noStaff() {
  return Object.assign(new Error(staffFailure), { code: 'NO_STAFF' });
}

function inkPage({ width, height, data }) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 64 ||
    height < 32 ||
    width > 4096 ||
    height > 6144 ||
    width * height > 10000000 ||
    !ArrayBuffer.isView(data) ||
    data.BYTES_PER_ELEMENT !== 1
  )
    throw Error(staffFailure);
  const size = width * height;
  const rgba = data.length === size * 4;
  if (!rgba && data.length !== size) throw Error(staffFailure);
  const gray = new Uint8Array(size),
    histogram = new Uint32Array(256);
  for (let i = 0; i < size; ++i) {
    const j = i * 4;
    const luminance = rgba ? (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8 : data[i];
    gray[i] = rgba ? 255 - Math.round(((255 - luminance) * data[j + 3]) / 255) : luminance;
    histogram[gray[i]]++;
  }
  let bright = 255,
    dark = 0,
    count = 0;
  while (bright > 0 && count + histogram[bright] < size * 0.3) count += histogram[bright--];
  count = 0;
  while (dark < bright && count + histogram[dark] < size * 0.0005) count += histogram[dark++];
  if (bright - dark < 55) throw noStaff();
  const threshold = Math.min(bright - 20, Math.round(dark + 0.75 * (bright - dark)));
  for (let i = 0; i < size; ++i) gray[i] = gray[i] < threshold ? 1 : 0;
  return { width, height, ink: gray };
}

function deskewedRows({ width, height, ink }) {
  const rows = [];
  const block = Math.max(8, Math.round(width / 96));
  const maxThick = Math.max(4, Math.round(width / 300));
  const minSeg = Math.max(56, width * 0.16);
  for (let y = 0; y < height; ++y) {
    let start = null,
      left = 0,
      right = 0;
    for (let x = 0; x < width + block; x += block) {
      let n = 0;
      for (let k = x; k < Math.min(width, x + block); ++k) n += ink[y * width + k];
      if (n > 0.48 * block) {
        start ??= x;
      } else if (start !== null) {
        if (x - start > right - left) {
          left = start;
          right = x;
        }
        start = null;
      }
    }
    if (right - left < width * 0.2) continue;
    const last = rows.at(-1);
    const overlap = last ? Math.min(last.right, right) - Math.max(last.left, left) : -1;
    const minSpan = last ? Math.min(last.right - last.left, right - left) : 0;
    if (
      last &&
      y === last.bottom + 1 &&
      (overlap > 0.7 * minSpan || (overlap >= -block && y - last.top <= maxThick))
    ) {
      last.bottom = y;
      last.y = (last.top + y) / 2;
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
    } else rows.push({ top: y, bottom: y, y, left, right });
  }
  const maxCurl = Math.max(6, Math.round(width / 160));
  for (const line of rows) {
    // Extend endpoints across book-spine curl near margins while tracking the full vertical walk envelope.
    let minWalkY = line.top,
      maxWalkY = line.bottom;
    const walkEndpoint = (stepDir) => {
      let curY = Math.round(line.y);
      while (stepDir < 0 ? line.left >= block : line.right + block <= width) {
        const bx0 = stepDir < 0 ? line.left - block : line.right;
        const bx1 = Math.min(width, bx0 + block);
        let bestDy = 0,
          bestHits = 0;
        for (const dy of [0, -1, 1, -2, 2]) {
          const yy = curY + dy;
          if (yy < 0 || yy >= height || Math.abs(yy - line.y) > maxCurl) continue;
          let hits = 0;
          for (let k = bx0; k < bx1; ++k) hits += ink[yy * width + k];
          if (hits > bestHits) {
            bestHits = hits;
            bestDy = dy;
          }
        }
        if (bestHits <= 0.45 * (bx1 - bx0)) break;
        if (stepDir < 0) line.left = bx0;
        else line.right = bx1;
        curY += bestDy;
        if (curY < minWalkY) minWalkY = curY;
        if (curY > maxWalkY) maxWalkY = curY;
      }
    };
    walkEndpoint(-1);
    walkEndpoint(1);
    // Rotating a thresholded scan leaves an antialiased rim on one or both
    // sides of a line. Exclude it from the symbol mask, keeping notes intact.
    --line.top;
    ++line.bottom;
    let left = width,
      right = -1,
      segStart = 0,
      lastHit = -block - 1,
      segments = 0;
    const yLo = Math.max(0, Math.min(line.top - 2, minWalkY - 1)),
      yHi = Math.min(height - 1, Math.max(line.bottom + 2, maxWalkY + 1));
    for (let x = 0; x < width; ++x) {
      let hit = 0;
      for (let yy = yLo; yy <= yHi && !hit; ++yy) hit = ink[yy * width + x];
      if (!hit) continue;
      if (x - lastHit > Math.max(12, block)) {
        if (lastHit - segStart >= minSeg) ++segments;
        segStart = x;
      }
      if (x >= line.left - block && x < line.right + block) {
        left = Math.min(left, x);
        right = x;
      }
      lastHit = x;
    }
    if (lastHit - segStart >= minSeg) ++segments;
    line.left = left <= right ? left : line.left;
    line.right = left <= right ? right : line.right;
    line.parallel = segments > 1;
  }
  const merged = [];
  for (const line of rows) {
    const prev = merged.at(-1);
    if (prev && line.y - prev.y <= 3.5) {
      const overlap = Math.min(prev.right, line.right) - Math.max(prev.left, line.left);
      const minSpan = Math.min(prev.right - prev.left, line.right - line.left);
      if (overlap > 0.5 * minSpan) {
        prev.top = Math.min(prev.top, line.top);
        prev.bottom = Math.max(prev.bottom, line.bottom);
        prev.y = (prev.top + prev.bottom) / 2;
        prev.left = Math.min(prev.left, line.left);
        prev.right = Math.max(prev.right, line.right);
        prev.parallel ||= line.parallel;
        continue;
      }
    }
    merged.push(line);
  }
  return merged;
}

function staffRows(page) {
  const { ink, width, height } = page,
    rows = page.deskewed ? deskewedRows(page) : [];
  const minimum = Math.max(56, width * 0.16);
  for (let y = 0; !page.deskewed && y < height; ++y) {
    let start = 0,
      last = -4,
      left = 0,
      right = -1,
      segments = 0;
    for (let x = 0; x < width; ++x) {
      if (!ink[y * width + x]) continue;
      if (x - last > 3) {
        if (last - start >= minimum) ++segments;
        start = x;
      }
      if (x - start > right - left) {
        left = start;
        right = x;
      }
      last = x;
    }
    if (right - left < minimum) continue;
    if (last - start >= minimum) ++segments;
    const prior = rows[rows.length - 1];
    if (prior && prior.bottom === y - 1 && Math.abs(prior.left - left) < 9 && Math.abs(prior.right - right) < 9) {
      prior.bottom = y;
      prior.parallel ||= segments > 1;
      prior.y = (prior.top + y) / 2;
    } else rows.push({ top: y, bottom: y, y, left, right, parallel: segments > 1 });
  }
  const staves = [];
  for (let i = 0; i < rows.length; ) {
    const lines = rows.slice(i, i + 5);
    const gap = lines.length === 5 ? (lines[4].y - lines[0].y) / 4 : 0;
    if (
      gap >= 4 &&
      gap <= 48 &&
      lines.every(
        (line, j) =>
          Math.abs(line.y - (lines[0].y + j * gap)) <= 0.2 * gap &&
          Math.abs(line.left - lines[0].left) <= (page.deskewed ? 2 : 1) * gap &&
          Math.abs(line.right - lines[0].right) <= gap,
      )
    ) {
      if (lines.filter((l) => l.parallel).length >= 3) {
        throw Error('Studio could not determine the reading order across the columns on this page.');
      }
      staves.push({
        lines,
        gap,
        top: lines[0].y,
        bottom: lines[4].y,
        left: Math.max(...lines.map((l) => l.left)),
        right: Math.min(...lines.map((l) => l.right)),
      });
      i += 5;
    } else ++i;
  }
  if (!staves.length) throw noStaff();
  if (staves.length > 40) throw Error(notationFailure);
  // A partly obscured additional staff must not disappear beside a readable one.
  const used = new Set(staves.flatMap((s) => s.lines));
  const unmatched = rows.filter((row) => !used.has(row));
  for (const base of unmatched) {
    const nearest = staves.reduce((best, s) => (Math.abs(s.top - base.y) < Math.abs(best.top - base.y) ? s : best));
    const gap = nearest.gap;
    const siblings = unmatched.filter((row) => {
      const steps = (row.y - base.y) / gap;
      return (
        steps >= 0 &&
        steps < 4.25 &&
        Math.abs(steps - Math.round(steps)) < 0.22 &&
        Math.abs(base.left - row.left) < 2 * gap &&
        Math.abs(base.right - row.right) < 2 * gap
      );
    });
    if (siblings.length >= 3) staves.partialStaff = true;
  }
  return staves;
}

// A photographed or scanned page may be rotated several degrees. Estimate its
// single dominant staff slope from sparse vertical profiles before allocating
// one corrected image. A text-only page still has to pass five-line detection.
function straighten(page) {
  const { width, height, ink } = page;
  const columns = [];
  const stride = Math.max(4, Math.floor(width / 150));
  for (let x = Math.floor(stride / 2); x < width; x += stride) {
    const marks = [];
    for (let y = 0; y < height; ++y) {
      if (ink[y * width + x]) marks.push(y);
    }
    columns.push({ x, marks });
  }
  const histogram = new Uint16Array(height);
  function contrast(slope) {
    histogram.fill(0);
    for (const { x, marks } of columns) {
      const shift = Math.round((x - width / 2) * slope);
      for (const y of marks) {
        const row = y - shift;
        if (row >= 0 && row < height) ++histogram[row];
      }
    }
    let score = 0;
    for (const hits of histogram) {
      if (hits > columns.length * 0.16) score += hits ** 3;
    }
    return score;
  }
  let best = { slope: 0, score: contrast(0) };
  const test = (slope) => {
    const score = contrast(slope);
    if (score > best.score) best = { slope, score };
  };
  for (let n = -20; n <= 20; ++n) test(n * 0.005);
  const coarse = best.slope;
  for (let n = -10; n <= 10; ++n) test(coarse + n * 0.0005);
  if (Math.abs(best.slope) * width < 1) return { width, height, ink, deskewed: true };
  const result = new Uint8Array(ink.length);
  const angle = Math.atan(best.slope),
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  for (let y = 0; y < height; ++y) {
    let sourceX = width / 2 - (width / 2) * cos - (y - height / 2) * sin;
    let sourceY = height / 2 - (width / 2) * sin + (y - height / 2) * cos;
    for (let x = 0; x < width; ++x, sourceX += cos, sourceY += sin) {
      const xx = Math.round(sourceX),
        yy = Math.round(sourceY);
      if (xx >= 0 && xx < width && yy >= 0 && yy < height) result[y * width + x] = ink[yy * width + xx];
    }
  }
  return { width, height, ink: result, deskewed: true };
}

function flattenStavePage(page, stave) {
  if (!page.deskewed) return page;
  const { width, height, ink } = page;
  const { gap, left, right, lines } = stave;
  const y0 = Math.max(0, Math.floor(Math.min(stave.top - 2.15 * gap, Math.max(stave.clipTop ?? 0, stave.top - 3.3 * gap)) - 4));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(stave.bottom + 1.95 * gap, Math.min(stave.clipBottom ?? height - 1, stave.bottom + 3.3 * gap)) + 4));
  const x0 = Math.max(0, left),
    x1 = Math.min(width - 1, right);
  const w = x1 - x0 + 1;
  if (w < 32) return page;
  const sliceW = Math.max(32, Math.round(4 * gap));
  const numSlices = Math.max(1, Math.ceil(w / sliceW));
  const shifts = new Float32Array(numSlices);
  const maxDy = Math.ceil(0.42 * gap);
  const mid = Math.min(numSlices - 1, Math.max(0, Math.floor(numSlices / 2)));
  const measureSlice = (s, refDy, constrain) => {
    const sx0 = x0 + s * sliceW,
      sx1 = Math.min(x1, sx0 + sliceW - 1),
      span = sx1 - sx0 + 1;
    let bestDy = refDy,
      bestScore = -Infinity;
    for (let dy = -maxDy; dy <= maxDy; ++dy) {
      if (constrain && Math.abs(dy - refDy) > 2) continue;
      let score = -0.15 * Math.abs(dy) * span;
      for (const line of lines) {
        const raw0 = Math.floor(line.y) + dy;
        const raw1 = Math.ceil(line.y) + dy;
        if (raw1 < 0 || raw0 >= height) continue;
        const c0 = Math.max(0, raw0);
        const c1 = Math.min(height - 1, raw1);
        for (let x = sx0; x <= sx1; ++x) {
          for (let ry = c0; ry <= c1; ++ry) score += 2 * ink[ry * width + x];
          if (c0 > 0) score += ink[(c0 - 1) * width + x];
          if (c1 + 1 < height) score += ink[(c1 + 1) * width + x];
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestDy = dy;
      }
    }
    return bestDy;
  };
  shifts[mid] = measureSlice(mid, 0, false);
  for (let s = mid + 1; s < numSlices; ++s) shifts[s] = measureSlice(s, shifts[s - 1], true);
  for (let s = mid - 1; s >= 0; --s) shifts[s] = measureSlice(s, shifts[s + 1], true);
  if (shifts.every((d) => d === 0)) return page;
  const out = ink.slice();
  for (let y = y0; y <= y1; ++y) {
    for (let x = x0; x <= x1; ++x) {
      const f = (x - x0) / sliceW - 0.5;
      const s0 = Math.max(0, Math.min(numSlices - 1, Math.floor(f)));
      const s1 = Math.max(0, Math.min(numSlices - 1, s0 + 1));
      const t = Math.max(0, Math.min(1, f - s0));
      const dy = Math.round(shifts[s0] * (1 - t) + shifts[s1] * t);
      const sy = y + dy;
      out[y * width + x] = sy >= 0 && sy < height ? ink[sy * width + x] : 0;
    }
  }
  return { ...page, ink: out };
}

function regions(rawStavePage, stave) {
  const page = flattenStavePage(rawStavePage, stave);
  const { width, height, ink } = page;
  const { gap, left, right, lines } = stave;
  const y0 = Math.max(0, Math.floor(Math.min(stave.top - 2.15 * gap, Math.max(stave.clipTop ?? 0, stave.top - 3.3 * gap))));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(stave.bottom + 1.95 * gap, Math.min(stave.clipBottom ?? height - 1, stave.bottom + 3.3 * gap))));
  const x0 = Math.max(0, left), x1 = Math.min(width - 1, right);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const isStaffRow = new Uint8Array(Math.max(0, h));
  const offLine = [];
  const flattened = page !== rawStavePage;
  const maxHalf = Math.max(2, Math.ceil(0.24 * gap));
  const effectiveLines = flattened && w > 0
    ? lines.map((line) => {
        const scanLo = Math.max(0, line.top, Math.floor(line.y) - maxHalf);
        const scanHi = Math.min(height - 1, line.bottom, Math.ceil(line.y) + maxHalf);
        let t0 = Infinity,
          t1 = -1;
        for (let ry = scanLo; ry <= scanHi; ++ry) {
          let hits = 0;
          for (let x = x0; x <= x1; ++x) hits += ink[ry * width + x];
          if (hits > 0.42 * w) {
            if (ry < t0) t0 = ry;
            t1 = ry;
          }
        }
        if (t1 < t0) {
          t0 = Math.max(0, Math.floor(line.y));
          t1 = Math.min(height - 1, Math.ceil(line.y));
        }
        return {
          ...line,
          top: Math.max(line.top, t0 - 1),
          bottom: Math.min(line.bottom, t1 + 1),
        };
      })
    : lines;
  const effectiveStave = effectiveLines === lines ? stave : { ...stave, lines: effectiveLines };
  for (let y = y0; y <= y1; ++y) {
    if (effectiveLines.some((line) => y >= line.top && y <= line.bottom)) isStaffRow[y - y0] = 1;
    else offLine.push(y);
  }
  let cleanInk = ink;
  if (w > 0 && h > 0) {
    // Connected off-line components that never approach the 5-line staff (lyrics below,
    // chord symbols, tempo words, measure numbers or fretboards above) are excluded so
    // vertical column projection does not fuse text into clefs, meters or stems.
    const maxLineThick = Math.max(2, ...effectiveLines.map((l) => l.bottom - l.top + 2));
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    const coreTop = stave.top - 0.95 * gap, coreBottom = stave.bottom + 0.95 * gap;
    // If flattenStavePage already allocated a private copy, mutate it in place instead of cloning 10 MB twice.
    let copied = flattened;
    for (let ry = 0; ry < h; ++ry) {
      if (isStaffRow[ry]) continue;
      const py = y0 + ry;
      for (let rx = 0; rx < w; ++rx) {
        const idx = ry * w + rx;
        if (visited[idx] || !ink[py * width + (x0 + rx)]) continue;
        visited[idx] = 1;
        let head = 0, tail = 0;
        queue[tail++] = idx;
        let cTop = py, cBottom = py, cLeft = x0 + rx, cRight = x0 + rx;
        while (head < tail) {
          const cur = queue[head++];
          const cy = Math.floor(cur / w), cx = cur - cy * w;
          const absY = y0 + cy, absX = x0 + cx;
          if (absY < cTop) cTop = absY;
          if (absY > cBottom) cBottom = absY;
          if (absX < cLeft) cLeft = absX;
          if (absX > cRight) cRight = absX;
          for (let dy = -1; dy <= 1; ++dy) {
            for (let dx = -1; dx <= 1; ++dx) {
              if (!dx && !dy) continue;
              let ny = cy + dy;
              const nx = cx + dx;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              if (isStaffRow[ny] && dy !== 0) {
                let steps = 0;
                while (ny >= 0 && ny < h && isStaffRow[ny] && steps <= maxLineThick) {
                  ny += dy;
                  ++steps;
                }
                if (ny < 0 || ny >= h || isStaffRow[ny]) continue;
              } else if (isStaffRow[ny]) continue;
              const nIdx = ny * w + nx;
              if (!visited[nIdx] && ink[(y0 + ny) * width + (x0 + nx)]) {
                visited[nIdx] = 1;
                queue[tail++] = nIdx;
              }
            }
          }
        }
        const touchesCore = cBottom >= coreTop && cTop <= coreBottom;
        let ledgerWhole = false;
        if (!touchesCore && (cRight - cLeft + 1) <= 2.6 * gap && (cBottom - cTop + 1) <= 1.8 * gap) {
          const step = Math.round((2 * (stave.bottom - (cTop + cBottom) / 2)) / gap);
          if (
            Math.abs(step) <= 16 &&
            hasLedgerLines(
              page,
              { left: Math.max(0, Math.floor(cLeft - gap)), right: Math.min(width - 1, Math.ceil(cRight + gap)) },
              stave,
              step,
              (cLeft + cRight) / 2,
            )
          ) {
            ledgerWhole = true;
          }
        }
        if (!touchesCore && !ledgerWhole) {
          if (!copied) {
            cleanInk = ink.slice();
            copied = true;
          }
          for (let k = 0; k < tail; ++k) {
            const cur = queue[k];
            const cy = Math.floor(cur / w), cx = cur - cy * w;
            cleanInk[(y0 + cy) * width + (x0 + cx)] = 0;
          }
        }
      }
    }
  }
  const maskedPage = cleanInk === ink ? page : { ...page, ink: cleanInk };
  const list = [];
  for (let x = left; x <= right; ++x) {
    let top = y1 + 1,
      bottom = -1;
    for (const y of offLine) {
      if (cleanInk[y * width + x]) {
        top = Math.min(top, y);
        bottom = y;
      }
    }
    if (bottom < 0) continue;
    const prior = list[list.length - 1];
    if (prior && x - prior.right <= Math.max(2, 0.16 * gap)) {
      prior.right = x;
      prior.top = Math.min(prior.top, top);
      prior.bottom = Math.max(prior.bottom, bottom);
    } else list.push({ left: x, right: x, top, bottom });
  }
  return { list, offLine, maskedPage, effectiveStave };
}

function staveRegions(page, stave) {
  stave._reg ??= regions(page, stave);
  return stave._reg;
}

function shapeFit(page, region, offLine, pattern) {
  const width = region.right - region.left + 1,
    height = region.bottom - region.top + 1;
  let overlap = 0,
    source = 0,
    reference = 0;
  for (const y of offLine) {
    if (y < region.top || y > region.bottom) continue;
    const row = pattern[Math.min(pattern.length - 1, Math.floor(((y - region.top + 0.5) * pattern.length) / height))];
    for (let x = region.left; x <= region.right; ++x) {
      const column = Math.min(17, Math.floor(((x - region.left + 0.5) * 18) / width));
      const expected = (row >> column) & 1,
        actual = page.ink[y * page.width + x];
      overlap += actual & expected;
      source += actual;
      reference += expected;
    }
  }
  return (2 * overlap) / Math.max(1, source + reference);
}

function cropInk(page, bounds, rows) {
  let left = Infinity,
    right = -1,
    top = Infinity,
    bottom = -1;
  for (const y of rows) {
    if (y < bounds.top || y > bounds.bottom) continue;
    for (let x = bounds.left; x <= bounds.right; ++x) {
      if (!page.ink[y * page.width + x]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right >= left ? { left, right, top, bottom } : null;
}

function glyphFit(page, box, stave, rows, name) {
  if (!box) return 0;
  const shape = glyphs[name];
  const width = (box.right - box.left + 1) / stave.gap;
  const height = (box.bottom - box.top + 1) / stave.gap;
  const error = Math.abs(Math.log(width / shape.width)) + Math.abs(Math.log(height / shape.height));
  return error > 0.8 ? 0 : shapeFit(page, box, rows, shape.rows) - 0.2 * error;
}

function joinBoxes(boxes) {
  return {
    left: boxes[0].left,
    right: boxes.at(-1).right,
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

function readClef(page, list, at, stave, rows) {
  // Bass dots and C-clef strokes sometimes form separate regions.
  const g = stave.gap;
  let best;
  const checkBox = (box, size, minFit = 0.5, cropRight = null) => {
    if (!box) return;
    for (const [name, refDiatonic] of [
      ['treble', 32],
      ['bass', 24],
      ['cClef', 28],
    ]) {
      const floor = minFit > 0.5 && name === 'cClef' ? 0.62 : minFit;
      const fit = glyphFit(page, box, stave, rows, name);
      if (fit < floor || (best && fit <= best.fit)) continue;
      const refY = box.top - glyphs[name].top * g;
      const line = Math.round((stave.bottom - refY) / g);
      if (line < 0 || line > 4 || Math.abs(refY - (stave.bottom - line * g)) > 0.42 * g) continue;
      best = { name, bottom: refDiatonic - 2 * line, fit, size, cropRight };
    }
  };
  for (let size = 1; size <= 3 && at + size <= list.length; ++size) {
    checkBox(joinBoxes(list.slice(at, at + size)), size);
  }
  // On scanned grand/vocal systems, a curly brace, thick bracket or gutter speckle can bridge
  // the left system barline into the clef (and optionally into adjacent key/time signatures).
  const first = list[at];
  if (!best && first && first.left < stave.left + 2.5 * g && first.right - first.left + 1 > 1.8 * g) {
    const stepPx = Math.max(1, Math.round(0.18 * g));
    const topClip = Math.floor(stave.top - 2.6 * g);
    const botClip = Math.ceil(stave.bottom + 2.6 * g);
    const maxStart = Math.min(first.right - Math.round(1.2 * g), Math.round(stave.left + 4.5 * g));
    for (let size = 1; size <= 3 && at + size <= list.length; ++size) {
      const joined = joinBoxes(list.slice(at, at + size));
      if (size > 1 && joined.right - first.left > 6.5 * g) break;
      const yTop = Math.max(joined.top, topClip),
        yBot = Math.min(joined.bottom, botClip);
      for (let xStart = first.left; xStart <= maxStart; xStart += stepPx) {
        if (xStart > first.left && joined.right - xStart <= 4.5 * g) {
          checkBox(cropInk(page, { left: xStart, right: joined.right, top: yTop, bottom: yBot }, rows), size, 0.52, null);
        }
        if (size === 1) {
          for (const wMult of [2.65, 2.85, 3.1]) {
            const xEnd = Math.min(first.right, Math.round(xStart + wMult * g));
            if ((xStart > first.left || xEnd < first.right) && xEnd - xStart >= 1.5 * g) {
              checkBox(
                cropInk(page, { left: xStart, right: xEnd, top: yTop, bottom: yBot }, rows),
                1,
                0.52,
                xEnd <= first.right - Math.round(0.95 * g) ? xEnd : null,
              );
            }
          }
        }
      }
    }
  }
  if (best && best.name === 'bass' && best.size === 1 && best.cropRight == null && at + 1 < list.length) {
    const prevRight = list[at + best.size - 1].right;
    const dots = list[at + best.size];
    if (
      dots.left - prevRight < 0.75 * g &&
      dots.right - dots.left + 1 < 0.62 * g &&
      dots.top >= stave.top + 0.1 * g &&
      dots.bottom <= stave.top + 2.0 * g
    ) {
      best = { ...best, size: best.size + 1 };
    }
  }
  return best;
}

function barline(page, box, stave, rows) {
  if (
    !box ||
    box.top > stave.top + 0.4 * stave.gap ||
    box.bottom < stave.bottom - 0.4 * stave.gap ||
    box.right - box.left > 0.95 * stave.gap
  )
    return false;
  const inside = rows.filter((y) => y > stave.top && y < stave.bottom);
  let solid = false;
  for (let x = box.left; x <= box.right; ++x) {
    let n = 0;
    for (const y of inside) n += page.ink[y * page.width + x];
    if (n >= 0.85 * inside.length) solid = true;
    else if (n && x > box.left && x < box.right) return false;
  }
  return solid;
}

const sharpOrder = [3, 0, 4, 1, 5, 2, 6];
const flatOrder = [6, 2, 5, 1, 4, 0, 3];

function readSignature(page, list, start, stave, rows, clef) {
  // Engravers frequently join adjacent sharps horizontally. Fit each member in
  // canonical order, including the vertical position of its pitch on this clef.
  let count = 0,
    sign = 0,
    at = start;
  while (at < list.length && count < 7) {
    const box = list[at];
    let match;
    for (const type of ['sharp', 'flat']) {
      if (sign && sign !== (type === 'sharp' ? 1 : -1)) continue;
      const isSharp = type === 'sharp';
      const order = isSharp ? sharpOrder : flatOrder;
      const offsets = isSharp ? [0, -3, 1, -2, -5, -1, -4] : [0, 3, -1, 2, -2, 1, -3];
      const base = isSharp ? 4 : 1;
      const first = base + ((((order[0] - clef.bottom - base) % 7) + 7) % 7);
      for (let n = 1; n <= 7 - count; ++n) {
        const width = (box.right - box.left + 1) / n;
        if (width / stave.gap < 0.63 || width / stave.gap > 1.43) continue;
        const threshold = page.deskewed && n > 1 ? 0.5 : 0.55;
        let quality = 1,
          sum = 0;
        for (let k = 0; k < n && quality >= threshold; ++k) {
          let bestFit = 0;
          for (const trim of [-0.08, 0, 0.07, 0.15]) {
            const member = cropInk(
              page,
              {
                ...box,
                left: Math.round(box.left + k * width + (k ? trim * stave.gap : 0)),
                right: Math.round(box.left + (k + 1) * width - (k + 1 < n ? trim * stave.gap : 0)) - 1,
              },
              rows,
            );
            if (!member) continue;
            const center = member.top - glyphs[type].top * stave.gap;
            const step = Math.round((2 * (stave.bottom - center)) / stave.gap);
            if (step === first + offsets[count + k]) {
              bestFit = Math.max(bestFit, glyphFit(page, member, stave, rows, type));
            }
          }
          quality = Math.min(quality, bestFit);
          sum += bestFit;
        }
        if (quality >= threshold && sum / n >= 0.57 && (!match || quality > match.quality))
          match = { n, quality, sign: type === 'sharp' ? 1 : -1 };
      }
    }
    if (!match) break;
    sign = match.sign;
    count += match.n;
    ++at;
  }
  return { fifths: sign * count, at };
}

function timeSignature(page, box, stave, rows) {
  if (!box) return null;
  const g = stave.gap;
  if (Math.abs((box.top + box.bottom) / 2 - (stave.top + 2 * g)) > 0.45 * g) return null;
  for (const [name, meter] of [
    ['common', '4/4'],
    ['cut', '2/2'],
  ]) {
    if (glyphFit(page, box, stave, rows, name) > 0.52) return meter;
  }
  if (Math.abs(box.top - stave.top) > 0.58 * g || Math.abs(box.bottom - stave.bottom) > 0.58 * g) return null;
  const mid = (stave.top + stave.bottom) / 2;
  const readHalfNumber = (half, allowTwoDigits) => {
    const bounds = cropInk(page, half, rows);
    if (!bounds) return null;
    const single = Array.from({ length: 9 }, (_, i) => [
      i + 1,
      glyphFit(page, bounds, stave, rows, 'digit' + (i + 1)),
    ]).sort((a, b) => b[1] - a[1]);
    if (single[0][1] >= 0.46) return single[0][0];
    if (allowTwoDigits && (bounds.right - bounds.left + 1) > 1.75 * g) {
      const splitX = Math.round((bounds.left + bounds.right) / 2);
      const leftB = cropInk(page, { ...bounds, right: splitX - 1 }, rows);
      const rightB = cropInk(page, { ...bounds, left: splitX }, rows);
      if (leftB && rightB && glyphFit(page, leftB, stave, rows, 'digit1') >= 0.48) {
        const tens = Array.from({ length: 10 }, (_, d) => [d, glyphFit(page, rightB, stave, rows, 'digit' + d)]).sort(
          (a, b) => b[1] - a[1],
        );
        if (tens[0][1] >= 0.48) return 10 + tens[0][0];
      }
    }
    return null;
  };
  const num = readHalfNumber({ ...box, bottom: Math.floor(mid) - 1 }, true);
  const den = readHalfNumber({ ...box, top: Math.ceil(mid) + 1 }, true);
  return num && [2, 4, 8, 16].includes(den) ? `${num}/${den}` : null;
}

function hasLedgerLines(page, box, stave, step, centerX) {
  const below = step < 0;
  const count = Math.floor(Math.max(0, below ? -step : step - 8) / 2);
  const g = stave.gap;
  for (let k = 1; k <= count; ++k) {
    const line = below ? stave.bottom + k * g : stave.top - k * g;
    let longest = 0;
    for (let y = Math.round(line - 0.16 * g); y <= Math.round(line + 0.16 * g); ++y) {
      let run = 0;
      for (
        let x = Math.max(box.left, Math.floor(centerX - 1.25 * g));
        x <= Math.min(box.right, Math.ceil(centerX + 1.25 * g));
        ++x
      ) {
        run = page.ink[y * page.width + x] ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    }
    if (longest < 1.45 * g) return false;
  }
  return true;
}

// Vertical strokes long enough to be stems. Group adjacent columns of the same stem.
function stemsIn(page, box, gap) {
  const stems = [];
  for (let x = box.left; x <= box.right; ++x) {
    let start = box.top,
      last = box.top - 3,
      longest = 0,
      top,
      bottom;
    for (let y = box.top; y <= box.bottom; ++y) {
      if (!page.ink[y * page.width + x]) continue;
      if (y - last > 2) start = y;
      if (y - start + 1 > longest) {
        longest = y - start + 1;
        top = start;
        bottom = y;
      }
      last = y;
    }
    if (longest < 2.55 * gap) continue;
    const prev = stems.at(-1);
    if (prev && x === prev.right + 1 && Math.abs(prev.top - top) + Math.abs(prev.bottom - bottom) < 1.3 * gap) {
      prev.right = x;
      if (longest > prev.length) Object.assign(prev, { x, top, bottom, length: longest });
    } else stems.push({ x, top, bottom, right: x, length: longest });
  }
  return stems;
}

function headFit(page, stave, rows, cx, step, type) {
  const g = stave.gap,
    cy = stave.bottom - (step * g) / 2;
  const shape = glyphs[type];
  // Fixed physical size prevents a flag or a stem tip from resizing into a head.
  const width = shape.width * g,
    height = shape.height * g;
  const box = {
    left: Math.max(0, Math.round(cx - width / 2)),
    right: Math.min(page.width - 1, Math.round(cx + width / 2)),
    top: Math.round(cy - height / 2),
    bottom: Math.round(cy + height / 2),
  };
  const usableRows = rows.filter(
    (y) => !((step < 0 || step > 8) && Math.abs((y - stave.bottom) / g - Math.round((y - stave.bottom) / g)) < 0.1),
  );
  return shapeFit(page, box, usableRows, shape.rows);
}

function openHead(page, rows, cx, cy, gap) {
  let white = 0,
    area = 0;
  for (const y of rows) {
    if (Math.abs(y - cy) > 0.33 * gap) continue;
    for (let x = Math.round(cx - 0.36 * gap); x <= cx + 0.36 * gap; ++x) {
      const dx = (x - cx) / gap,
        dy = (y - cy) / gap;
      if (Math.abs(dy + 0.45 * dx) > 0.18) continue;
      ++area;
      if (!page.ink[y * page.width + x]) ++white;
    }
  }
  return area >= 4 && white > area * 0.48;
}

function readStem(page, box, stave, rows, stem) {
  const g = stave.gap;
  let best;
  for (const up of [true, false]) {
    const cx = stem.x + (up ? -0.56 : 0.56) * g;
    if (cx < box.left || cx > box.right) continue;
    const candidates = [];
    for (let step = -6; step <= 14; ++step) {
      const cy = stave.bottom - step * 0.5 * g;
      if (
        cy < box.top ||
        cy > box.bottom ||
        (up ? cy - stem.top : stem.bottom - cy) < 2.35 * g ||
        (up ? cy - stem.bottom : stem.top - cy) > 0.55 * g
      )
        continue;
      const offsets = [-0.1, 0, 0.1];
      const black = Math.max(...offsets.map((dx) => headFit(page, stave, rows, cx + dx * g, step, 'black')));
      const half = Math.max(...offsets.map((dx) => headFit(page, stave, rows, cx + dx * g, step, 'half')));
      const fit = Math.max(black, half);
      if (fit >= 0.77 && hasLedgerLines(page, box, stave, step, cx)) {
        candidates.push({
          step,
          fit,
          duration: half > black || (half > 0.74 && openHead(page, rows, cx, cy, g)) ? 2 : 1,
        });
      }
    }
    candidates.sort((a, b) => b.fit - a.fit);
    const heads = [];
    for (const head of candidates) {
      if (!heads.some((h) => Math.abs(h.step - head.step) <= 1)) heads.push(head);
    }
    if (!heads.length || !heads.every((h) => h.duration === heads[0].duration)) continue;
    const edge = (stave.bottom - (up ? stem.bottom : stem.top)) / (0.5 * g);
    if (Math.min(...heads.map((h) => Math.abs(h.step - edge))) > 1.2) continue;
    const score = heads.reduce((sum, h) => sum + h.fit, 0);
    if (!best || score > best.score) best = { heads, score, stem, up };
  }
  if (!best) throw Error(notationFailure);
  return best;
}

function beamDuration(page, left, right, stave) {
  const gap = stave.gap;
  if (left.up !== right.up) return null;
  // At the midspan each beam is a band of ink near the stem tips. Staff lines
  // are thinner than beams. Sample several columns so a crossing line/mark is not decisive.
  const bands = [];
  for (const fraction of [0.35, 0.5, 0.65]) {
    const x = Math.round(left.stem.x + fraction * (right.stem.x - left.stem.x));
    const tip = left.up ? 'top' : 'bottom';
    const y = left.stem[tip] + fraction * (right.stem[tip] - left.stem[tip]);
    let run = 0,
      count = 0;
    for (let offset = Math.floor(-0.45 * gap); offset <= 1.9 * gap; ++offset) {
      const yy = Math.round(y + (left.up ? 1 : -1) * offset);
      if (yy >= 0 && yy < page.height && page.ink[yy * page.width + x]) ++run;
      else {
        const firstY = yy - (left.up ? run : -run);
        const lastY = yy - (left.up ? 1 : -1);
        const onStaff = stave.lines.some(
          (line) => Math.min(firstY, lastY) >= line.top - 1 && Math.max(firstY, lastY) <= line.bottom + 1,
        );
        if (!onStaff && run >= Math.max(2, 0.24 * gap)) ++count;
        run = 0;
      }
    }
    bands.push(count);
  }
  bands.sort((a, b) => a - b);
  if (!bands[1] || bands[1] > 3) return null;
  return 1 / 2 ** bands[1];
}

function flagDuration(page, box, stave, note) {
  const g = stave.gap;
  if (note.heads[0].duration !== 1) return note.heads[0].duration;
  const { stem, up, heads } = note;
  const tipY = up ? stem.top : stem.bottom;
  const dir = up ? 1 : -1;
  const cx = stem.x + (up ? -0.56 : 0.56) * g;
  const counts = [];
  for (const dx of [0.42, 0.66]) {
    const x = Math.round(stem.x + dx * g);
    if (x > box.right || x >= page.width) continue;
    let run = 0,
      strokes = 0;
    for (let off = 0; off <= Math.ceil(2.45 * g); ++off) {
      const yy = Math.round(tipY + dir * off);
      if (yy < box.top || yy > box.bottom || yy < 0 || yy >= page.height) continue;
      const inHead = heads.some(({ step }) => {
        const cy = stave.bottom - (step * g) / 2;
        return Math.abs(x - cx) < 0.82 * g && Math.abs(yy - cy) < 0.68 * g;
      });
      if (!inHead && page.ink[yy * page.width + x]) ++run;
      else {
        const firstY = yy - dir * run,
          lastY = yy - dir;
        const onStaff = stave.lines.some(
          (line) => Math.min(firstY, lastY) >= line.top - 1 && Math.max(firstY, lastY) <= line.bottom + 1,
        );
        if (!onStaff && run >= Math.max(1, Math.floor(0.16 * g))) ++strokes;
        run = 0;
      }
    }
    if (run >= Math.max(1, Math.floor(0.16 * g))) ++strokes;
    counts.push(strokes);
  }
  const best = counts.length ? Math.max(...counts) : 0;
  if (best >= 2) return 0.25;
  if (best === 1 || (up && box.right - stem.x > 0.72 * g)) return 0.5;
  return 1;
}

function validateNoteInk(page, box, stave, rows, notes) {
  const g = stave.gap;
  let stray = 0;
  for (const y of rows) {
    if (y < box.top || y > box.bottom) continue;
    for (let x = box.left; x <= box.right; ++x) {
      if (!page.ink[y * page.width + x]) continue;
      const explained = notes.some(({ stem, up, heads }) => {
        if (Math.abs(x - stem.x) < 0.28 * g && y >= stem.top - 0.2 * g && y <= stem.bottom + 0.2 * g) return true;
        if (
          x >= stem.x - 0.1 * g &&
          x <= stem.x + 1.65 * g &&
          (up ? y >= stem.top - 0.2 * g && y <= stem.top + 2.65 * g : y <= stem.bottom + 0.2 * g && y >= stem.bottom - 2.65 * g)
        )
          return true;
        const cx = stem.x + (up ? -0.56 : 0.56) * g;
        return heads.some(({ step }) => {
          const cy = stave.bottom - (step * g) / 2;
          if (Math.abs(x - cx) < 0.88 * g && Math.abs(y - cy) < 0.74 * g) return true;
          const position = (y - stave.bottom) / g;
          return (
            (step < 0 || step > 8) &&
            (position > 0.5 || position < -4.5) &&
            Math.abs(position - Math.round(position)) < 0.22 &&
            Math.abs(x - cx) < 1.45 * g
          );
        });
      });
      if (explained) continue;
      if (notes.length > 1) {
        const j = notes.findIndex((n) => n.stem.x > x);
        if (j > 0) {
          const l = notes[j - 1],
            r = notes[j],
            tip = l.up ? 'top' : 'bottom';
          const t = (x - l.stem.x) / (r.stem.x - l.stem.x);
          const offset = (y - (l.stem[tip] + t * (r.stem[tip] - l.stem[tip]))) * (l.up ? 1 : -1);
          if (offset >= -0.35 * g && offset < 2.2 * g) continue;
        }
      }
      if (++stray > Math.max(12, 2.5 * g * g)) throw Error(notationFailure);
    }
  }
}

function noteEvents(page, box, stave, rows) {
  const g = stave.gap;
  const stems = stemsIn(page, box, g);
  if (!stems.length) {
    const cx = (box.left + box.right) / 2;
    const minStep = Math.floor((2 * (stave.bottom - box.bottom)) / g) - 1;
    const maxStep = Math.ceil((2 * (stave.bottom - box.top)) / g) + 1;
    const candidates = [];
    for (let s = minStep; s <= maxStep; s++) {
      const cy = stave.bottom - (s * g) / 2;
      const subBox = {
        left: Math.max(0, Math.floor(cx - 0.95 * g)),
        right: Math.min(page.width - 1, Math.ceil(cx + 0.95 * g)),
        top: Math.max(0, Math.floor(cy - 0.62 * g)),
        bottom: Math.min(page.height - 1, Math.ceil(cy + 0.62 * g)),
      };
      const fit = glyphFit(page, subBox, stave, rows, 'whole');
      if (fit > 0.60) candidates.push({ step: s, fit });
    }
    candidates.sort((a, b) => b.fit - a.fit);
    const picked = [];
    for (const cand of candidates) {
      if (!picked.some((p) => Math.abs(p.step - cand.step) <= 1)) picked.push(cand);
    }
    if (picked.length) {
      picked.sort((a, b) => a.step - b.step);
      return [{ steps: picked.map((p) => p.step), duration: 4 }];
    }
    const step = Math.round((2 * (stave.bottom - (box.top + box.bottom) / 2)) / g);
    if (glyphFit(page, box, stave, rows, 'whole') > 0.65) return [{ steps: [step], duration: 4 }];
    throw Error(notationFailure);
  }
  const notes = [];
  for (const stem of stems) {
    try {
      notes.push(readStem(page, box, stave, rows, stem));
    } catch {
      // Ignore non-note vertical strokes (e.g. hairpin tips or dynamic stems) when other stems succeed.
    }
  }
  if (!notes.length) throw Error(notationFailure);
  validateNoteInk(page, box, stave, rows, notes);
  const beams = notes.slice(1).map((right, i) => beamDuration(page, notes[i], right, stave));
  return notes.map((note, i) => {
    const beamed = beams[i] ?? beams[i - 1] ?? null;
    const duration =
      beamed != null
        ? Math.min(beams[i] ?? 1, beams[i - 1] ?? 1)
        : flagDuration(page, box, stave, note);
    return { steps: note.heads.map((h) => h.step), duration, x: note.stem.x };
  });
}

function dot(box, stave) {
  return box && box.right - box.left < 0.52 * stave.gap && box.bottom - box.top < 0.58 * stave.gap;
}

function restValue(page, box, stave, rows, capacity) {
  for (const [name, duration] of [
    ['quarterRest', 1],
    ['eighthRest', 0.5],
    ['sixteenthRest', 0.25],
  ]) {
    if (glyphFit(page, box, stave, rows, name) > 0.62) return duration;
  }
  const g = stave.gap,
    width = (box.right - box.left + 1) / g,
    height = (box.bottom - box.top + 1) / g;
  if (width < 0.85 || width > 1.65 || height < 0.17 || height > 0.62) return 0;
  let ink = 0,
    area = 0;
  for (const y of rows) {
    if (y < box.top || y > box.bottom) continue;
    for (let x = box.left; x <= box.right; ++x) {
      ink += page.ink[y * page.width + x];
      ++area;
    }
  }
  if (ink < 0.8 * area) return 0;
  if (Math.abs((box.top - stave.top) / g - 1) <= 0.28) return capacity;
  if (Math.abs((box.bottom - stave.top) / g - 2) <= 0.28) return 2;
  return 0;
}

function accidentalAt(page, box, stave, rows) {
  const restFit = Math.max(
    glyphFit(page, box, stave, rows, 'quarterRest'),
    glyphFit(page, box, stave, rows, 'eighthRest'),
    glyphFit(page, box, stave, rows, 'sixteenthRest'),
  );
  let best = null;
  for (const [name, alter] of [
    ['natural', 0],
    ['sharp', 1],
    ['flat', -1],
  ]) {
    const fit = glyphFit(page, box, stave, rows, name);
    if (fit < 0.62 || fit <= restFit || (best && fit <= best.fit)) continue;
    const center = box.top - glyphs[name].top * stave.gap;
    best = { step: Math.round((2 * (stave.bottom - center)) / stave.gap), alter, fit };
  }
  return best;
}

function readStaff(rawPage, rawStave, prevMeter, prevFifths) {
  try {
    const reg = staveRegions(rawPage, rawStave);
    const list = reg.list.slice();
    const { offLine: rows, maskedPage: page, effectiveStave: stave } = reg;
    let i = 0;
    let clef = readClef(page, list, i, stave, rows);
    while (
      !clef &&
      i < list.length &&
      (barline(page, list[i], stave, rows) || list[i].left < stave.left + 3.2 * stave.gap)
    ) {
      clef = readClef(page, list, ++i, stave, rows);
    }
    if (!clef) throw Error('Studio could not identify the printed clef on this staff.');
    rawStave.hasClef = true;
    if (clef.cropRight != null) {
      const minSymbolCol = Math.max(3, Math.floor(0.22 * stave.gap));
      let remLeft = clef.cropRight + 1;
      while (remLeft <= list[i].right) {
        let hits = 0;
        for (const y of rows) {
          if (y >= list[i].top && y <= list[i].bottom) hits += page.ink[y * page.width + remLeft];
        }
        if (hits > minSymbolCol) break;
        ++remLeft;
      }
      const remainder =
        remLeft <= list[i].right
          ? cropInk(page, { left: remLeft, right: list[i].right, top: list[i].top, bottom: list[i].bottom }, rows)
          : null;
      if (remainder) list[i] = remainder;
      else ++i;
    } else {
      i += clef.size;
    }
  const signature = readSignature(page, list, i, stave, rows, clef);
  i = signature.at;
  let writtenMeter = timeSignature(page, list[i], stave, rows);
  if (writtenMeter) ++i;
  else if (i + 1 < list.length && list[i + 1].left - list[i].right < 0.45 * stave.gap) {
    const joinedMeter = timeSignature(page, joinBoxes([list[i], list[i + 1]]), stave, rows);
    if (joinedMeter) {
      writtenMeter = joinedMeter;
      i += 2;
    }
  }
  let meter = writtenMeter ?? prevMeter;
  const inferredMeter = !meter;
  if (!meter) meter = '4/4';
  const fifths = signature.fifths || (!writtenMeter && Number.isInteger(prevFifths) ? prevFifths : 0);
  const [n, d] = meter.split('/').map(Number);
  let capacity = (n * 4) / d;
  const bars = [],
    alters = new Map();
  const scale = Array(7).fill(0);
  for (const letter of (fifths >= 0 ? sharpOrder : flatOrder).slice(0, Math.abs(fifths)))
    scale[letter] = Math.sign(fifths);
  let notes = [],
    time = 0,
    uncertainBar = false,
    pending = [];
  function closeBar() {
    if (!time && !notes.length) {
      pending = [];
      alters.clear();
      return;
    }
    if (time > capacity + 0.01) {
      const factor = capacity / time;
      for (const nNote of notes) {
        nNote.onset_q *= factor;
        nNote.dur_q *= factor;
      }
      time = capacity;
      uncertainBar = true;
    }
    bars.push({ notes, duration: time, uncertain: uncertainBar });
    notes = [];
    time = 0;
    uncertainBar = false;
    pending = [];
    alters.clear();
  }
  for (; i < list.length; ++i) {
    const box = list[i];
    if (barline(page, box, stave, rows)) {
      closeBar();
      continue;
    }
    const alter = accidentalAt(page, box, stave, rows);
    if (alter) {
      pending.push(alter);
      continue;
    }
    const rest = restValue(page, box, stave, rows, capacity);
    let events;
    if (rest) {
      events = [{ steps: [], duration: rest }];
    } else {
      try {
        events = noteEvents(page, box, stave, rows);
      } catch {
        // Skip unrecognized non-note markings (slurs, dynamics, fingerings, ornaments).
        uncertainBar = true;
        continue;
      }
    }
    if (dot(list[i + 1], stave) && list[i + 1].left - box.right < 1.25 * stave.gap) {
      events.at(-1).duration *= 1.5;
      ++i;
    }
    for (const ev of events) {
      if (pending.length && ev.steps.length) {
        for (const p of pending) {
          const matchStep = ev.steps.find((stStep) => Math.abs(stStep - p.step) <= 1);
          if (matchStep !== undefined) alters.set(matchStep, p.alter);
        }
        pending = [];
      }
      for (const step of ev.steps) {
        const diatonic = clef.bottom + step;
        const pc = ((diatonic % 7) + 7) % 7;
        const midi = 12 * (Math.floor(diatonic / 7) + 1) + pitchClasses[pc] + (alters.get(step) ?? scale[pc]);
        if (midi >= 0 && midi <= 127) {
          notes.push({ midi, onset_q: time, dur_q: ev.duration, velocity: 80 });
        }
      }
      time += ev.duration;
    }
  }
  closeBar();
  if (!bars.length) throw Error(notationFailure);
  if (inferredMeter && bars.length >= 2) {
    const interior = bars.slice(1, -1).length ? bars.slice(1, -1) : bars;
    const avg = interior.reduce((s, b) => s + b.duration, 0) / interior.length;
    if (Math.abs(avg - 3) < 0.25) {
      meter = '3/4';
      capacity = 3;
    } else if (Math.abs(avg - 2) < 0.25) {
      meter = '2/4';
      capacity = 2;
    }
  }
  return { bars, meter, fifths, capacity, clef: clef.name };
  } finally {
    rawStave._reg = null;
  }
}

function connected(page, upper, lower) {
  const g = Math.max(upper.gap, lower.gap);
  const y0 = Math.ceil(upper.bottom + 0.5 * g),
    y1 = Math.floor(lower.top - 0.5 * g);
  if (y1 <= y0 || y1 - y0 > 15 * g) return false;
  // A system barline spans the gap. Distinct staves with their own time axis
  // have no connecting stroke, even when the left margins line up.
  for (const edge of [upper.left, upper.right]) {
    for (let x = Math.max(0, Math.floor(edge - g)); x <= Math.min(page.width - 1, Math.ceil(edge + g)); ++x) {
      let hits = 0;
      for (let y = y0; y <= y1; ++y) hits += page.ink[y * page.width + x];
      if (hits > 0.87 * (y1 - y0 + 1)) return true;
    }
  }
  // Some editions leave the instrumental staves disconnected. Repeated time
  // signatures plus aligned interior barlines identify parallel parts even
  // without a bracket. Similar margins alone are ambiguous across systems.
  if (y1 - y0 > 7 * g || Math.abs(upper.right - lower.right) > g) return false;
  const info = [upper, lower].map((stave) => {
    const { list, offLine, maskedPage, effectiveStave } = staveRegions(page, stave);
    const range = list.filter((box) => box.left < effectiveStave.left + 17 * effectiveStave.gap);
    const meter = range.map((box) => timeSignature(maskedPage, box, effectiveStave, offLine)).find(Boolean);
    const bars = list
      .filter(
        (box) =>
          box.left > effectiveStave.left + 4 * g &&
          box.right < effectiveStave.right - g &&
          barline(maskedPage, box, effectiveStave, offLine),
      )
      .map((box) => (box.left + box.right) / 2);
    return { meter, bars };
  });
  return Boolean(
    info[0].meter &&
      info[0].meter === info[1].meter &&
      info[0].bars.length &&
      info[0].bars.length === info[1].bars.length &&
      info[0].bars.every((x, i) => Math.abs(x - info[1].bars[i]) < 0.45 * g),
  );
}

export async function recognize(image, { signal, previousMeter, previousFifths } = {}) {
  signal?.throwIfAborted();
  async function transcribeStaves(curPage, curStaves) {
    try {
      for (let i = 1; i < curStaves.length; ++i) {
        const middle = (curStaves[i - 1].bottom + curStaves[i].top) / 2;
        curStaves[i - 1].clipBottom = middle;
        curStaves[i].clipTop = middle;
      }
      const systems = [];
      for (const [i, stave] of curStaves.entries()) {
        if (i > 0 && i % 4 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          signal?.throwIfAborted();
        }
        const prev = curStaves[i - 1];
        if (prev && connected(curPage, prev, stave)) systems.at(-1).push(stave);
        else systems.push([stave]);
      }
      const tracks = {},
        keyChanges = [],
        rhythmReviewMeasures = [],
        measureStarts = [];
      let meter = previousMeter,
        fifths = previousFifths,
        initialFifths,
        bars = 0,
        time = 0,
        firstStaffError = null;
      for (const system of systems) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        signal?.throwIfAborted();
        const parts = [];
        for (const [sIdx, stave] of system.entries()) {
          if (sIdx > 0 && sIdx % 4 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0));
            signal?.throwIfAborted();
          }
          let part;
          try {
            part = readStaff(curPage, stave, meter, fifths);
          } catch (err) {
            firstStaffError ??= err;
            continue;
          }
          if (!parts.length) {
            meter = part.meter;
            if (part.fifths !== fifths || !keyChanges.length)
              keyChanges.push({ onset_q: time, measure: bars + 1, fifths: part.fifths });
            fifths = part.fifths;
            initialFifths ??= fifths;
          } else if (part.meter !== meter && parts[0].bars.length) {
            const avg0 = parts[0].bars.reduce((s, b) => s + b.duration, 0) / parts[0].bars.length;
            if (Math.abs(avg0 - part.capacity) + 0.1 < Math.abs(avg0 - parts[0].capacity)) {
              meter = part.meter;
            }
          }
          parts.push(part);
        }
        if (!parts.length) continue;
        const maxBars = Math.max(...parts.map((p) => p.bars.length));
        const barCountMismatch = !parts.every((p) => p.bars.length === maxBars);
        for (let bar = 0; bar < maxBars; ++bar) {
          const refMeasure = parts[0].bars[bar] || parts.find((p) => p.bars[bar])?.bars[bar];
          const rawDuration = refMeasure ? refMeasure.duration : parts[0].capacity;
          const isEdgeBar = bar === 0 || bar === maxBars - 1;
          const duration = !isEdgeBar && rawDuration < parts[0].capacity - 0.01 ? parts[0].capacity : rawDuration;
          let needsReview = Boolean(barCountMismatch || refMeasure?.uncertain || rawDuration < parts[0].capacity - 0.01);
          for (const [j, part] of parts.entries()) {
            const measure = part.bars[bar];
            if (!measure) {
              needsReview = true;
              continue;
            }
            if (measure.uncertain || Math.abs(measure.duration - duration) > 0.01) needsReview = true;
            const scaleFactor =
              measure.duration > 0.01 && Math.abs(measure.duration - duration) > 0.01 && !isEdgeBar
                ? duration / measure.duration
                : 1;
            const role = j === 0 && part.clef !== 'bass' ? 'lead' : part.clef === 'bass' ? 'bass' : 'chords';
            const track = (tracks[role] ||= []);
            for (const note of measure.notes) {
              track.push({
                ...note,
                onset_q: note.onset_q * scaleFactor + time,
                dur_q: Math.min(note.dur_q * scaleFactor, Math.max(0.125, duration - note.onset_q * scaleFactor)),
              });
            }
          }
          if (needsReview) rhythmReviewMeasures.push(bars + 1);
          measureStarts.push(time);
          time += duration;
          ++bars;
        }
      }
      const hasNotes = Object.values(tracks).some((notes) => notes.length);
      const sawClef = curStaves.some((st) => Boolean(st.hasClef));
      return {
        tracks,
        keyChanges,
        rhythmReviewMeasures,
        measureStarts,
        meter,
        fifths,
        initialFifths,
        bars,
        time,
        firstStaffError,
        hasNotes,
        sawClef,
      };
    } finally {
      for (const st of curStaves) st._reg = null;
    }
  }

  let page = inkPage(image),
    staves,
    out = null;
  try {
    staves = staffRows(page);
    out = await transcribeStaves(page, staves);
  } catch (error) {
    if (error.code !== 'NO_STAFF') throw error;
  }
  if (
    !out ||
    (!page.deskewed &&
      (staves.partialStaff || !out.hasNotes || !staves.every((st) => st.hasClef) || out.rhythmReviewMeasures.length > 0))
  ) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    try {
      const dPage = straighten(page);
      const dStaves = staffRows(dPage);
      const dOut = await transcribeStaves(dPage, dStaves);
      const outClefs = staves ? staves.filter((st) => st.hasClef).length : 0;
      const dClefs = dStaves.filter((st) => st.hasClef).length;
      if (
        !out ||
        !out.hasNotes ||
        (dOut.hasNotes &&
          !dStaves.partialStaff &&
          (staves.partialStaff ||
            dClefs > outClefs ||
            (dClefs === outClefs && dOut.rhythmReviewMeasures.length < out.rhythmReviewMeasures.length)))
      ) {
        page = dPage;
        staves = dStaves;
        out = dOut;
      }
    } catch (retryError) {
      if (retryError?.name === 'AbortError' || !out) throw retryError;
    }
  }
  if (staves.partialStaff && (out.hasNotes || out.sawClef)) {
    throw Error(notationFailure);
  }
  if (!out.hasNotes) {
    throw out.sawClef ? out.firstStaffError || Error(notationFailure) : noStaff();
  }
  return {
    bpm: 120,
    meter: out.meter,
    fifths: out.initialFifths ?? 0,
    finalFifths: out.fifths ?? 0,
    keyChanges: out.keyChanges,
    rhythmReviewMeasures: out.rhythmReviewMeasures,
    measureStarts: out.measureStarts,
    bars: out.bars,
    lengthQ: out.time,
    tracks: out.tracks,
  };
}
