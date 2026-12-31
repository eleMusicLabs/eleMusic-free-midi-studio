// On-device recognition of printed staves, key signatures and measured notes from page pixels.
import { glyphs } from './local-pdf-scan-glyphs.mjs';

const pitchClasses = [0, 2, 4, 5, 7, 9, 11];
const staffFailure = 'Studio could not identify readable staff lines on this page.';
const notationFailure = 'Some printed notation on this page could not be transcribed confidently.';
function noStaff() {
  return Object.assign(new Error(staffFailure), { code: 'NO_STAFF' });
}

function inkPage({ width, height, data }, thresholdRatio = .75) {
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
  const threshold = Math.min(bright - 20, Math.round(dark + thresholdRatio * (bright - dark)));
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
        throw Error('Create could not determine the reading order across the columns on this page.');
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
  const ledgerDots = [];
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
        // A separate augmentation dot in the first space beyond the
        // ledger is disconnected from both the staff and its note.
        const markWidth = cRight-cLeft+1, markHeight = cBottom-cTop+1;
        const ledgerDot = markWidth >= .22*gap && markHeight >= .22*gap &&
          markWidth <= .6*gap && markHeight <= .6*gap && tail >= .55*markWidth*markHeight &&
          Math.abs(Math.abs((cTop+cBottom)/2 - (stave.top+stave.bottom)/2) / gap - 3.5) < .2;
        if (ledgerDot && !touchesCore && !ledgerWhole)
          ledgerDots.push({left:cLeft,right:cRight,top:cTop,bottom:cBottom});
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
  // Projecting the dot along with the ledger can fuse the two regions.
  // Restore it as a separate mark only next to the preceding column.
  if (ledgerDots.length && ledgerDots.length <= list.length) {
    ledgerDots.sort((a,b)=>a.left-b.left);
    let i = 0;
    for (const mark of ledgerDots) {
      while (i < list.length && list[i].right < mark.left) i++;
      const prior = list[i-1];
      if (prior && prior.right-prior.left >= gap && mark.left-prior.right < gap &&
          (!list[i] || list[i].left > mark.right) && prior.top <= mark.bottom && prior.bottom >= mark.top)
        list.splice(i++,0,mark);
    }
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

function readClef(page, list, at, stave, rows, expected) {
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
      if (expected && name !== expected.name) continue;
      const floor = (minFit > 0.5 && name === 'cClef' ? 0.62 : minFit) - (expected ? 0.075 : 0);
      const fit = glyphFit(page, box, stave, rows, name);
      if (fit < floor || (best && fit <= best.fit)) continue;
      const refY = box.top - glyphs[name].top * g;
      const line = Math.round((stave.bottom - refY) / g);
      // A rasterized treble curl may extend one extra pixel above the grid.
      const tolerance = page.practice && name === 'treble' && line === 1 && fit >= .57 ? .475 : .42;
      if (line < 0 || line > 4 || Math.abs(refY - (stave.bottom - line * g)) > tolerance * g) continue;
      const bottom = refDiatonic - 2 * line;
      if (expected && bottom !== expected.bottom) continue;
      best = { name, bottom, fit, size, cropRight };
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
  if (!best && expected && first && first.left < stave.left + 4*g) {
    const shape = glyphs[expected.name];
    const reference = {treble:32,bass:24,cClef:28}[expected.name];
    const top = stave.bottom - (reference-expected.bottom)/2*g + shape.top*g;
    for (let x = Math.max(first.left, stave.left); x < Math.min(first.right, stave.left+5*g); x++) {
      const right = Math.round(x+shape.width*g);
      const last = list.findIndex((box,i) => i>=at && box.right >= right-0.3*g);
      if (last < at || last > at+2) continue;
      const box = cropInk(page,{left:x,right,top:Math.floor(top-.2*g),bottom:Math.ceil(top+(shape.height+.2)*g)},rows);
      checkBox(box,last-at+1,.57,last===at && right < first.right-.8*g ? right : null);
    }
  }
  // A small 8 joined to a treble clef can make the entire tenor staff
  // unreadable. Require both the treble shape at G and a two-loop numeral
  // underneath it. Do not lower a part simply because it is the third staff.
  if (!best && first && first.left < stave.left + 4*g && first.bottom > stave.bottom + 2.2*g &&
      first.bottom < stave.bottom + 3.1*g && Math.abs(first.top - (stave.top-1.4*g)) < .5*g &&
      first.right-first.left > 2*g && first.right-first.left < 3.2*g) {
    const split = Math.round(stave.bottom + 1.55*g);
    const clefBox = cropInk(page, {...first,bottom:split-1}, rows);
    const digit = cropInk(page, {...first,top:split}, rows);
    if (digit && digit.right-digit.left < 1.1*g && Math.abs(digit.left+digit.right-first.left-first.right) < g &&
        shapeFit(page,digit,rows,glyphs.digit8.rows) >= .60) {
      let lobes = 0, open = false;
      for (let y=digit.top; y<=digit.bottom; y++) {
        let strokes = 0;
        for (let x=digit.left; x<=digit.right; x++) {
          const at = y*page.width+x;
          if (page.ink[at] && (x===digit.left || !page.ink[at-1])) strokes++;
        }
        if (strokes===2 && !open) lobes++;
        open = strokes===2;
      }
      if (lobes===2) {
        checkBox(clefBox,1,.57);
        if (best?.name==='treble' && best.bottom===30) best.bottom-=7;
        else best=undefined;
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
    // A narrow, antialiased barline can have a faint interior column
    // after deskewing. Still require a solid column across the whole staff.
    else if (n && x > box.left && x < box.right &&
             !(page.practice && box.right - box.left <= .42 * stave.gap)) return false;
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
            const left = Math.round(box.left + k * width + (k ? trim * stave.gap : 0));
            const right = Math.round(box.left + (k + 1) * width - (k + 1 < n ? trim * stave.gap : 0)) - 1;
            const targetStep = first + offsets[count + k];
            const targetY = stave.bottom - targetStep * stave.gap / 2;
            // A strip through joined accidentals can include the neighboring glyph's tail.
            // In addition to the full strip, fit ink inside the expected accidental envelope
            // at its written staff position. Keep the same pitch, size and shape checks.
            for (const slack of n > 1 ? [null, 0.12] : [null]) {
              const top = slack == null ? box.top : Math.max(box.top, Math.floor(targetY + (glyphs[type].top - slack) * stave.gap));
              const bottom = slack == null ? box.bottom : Math.min(box.bottom, Math.ceil(targetY + (glyphs[type].top + glyphs[type].height + slack) * stave.gap));
              const member = cropInk(page, { left, right, top, bottom }, rows);
              if (!member) continue;
              const center = member.top - glyphs[type].top * stave.gap;
              const step = Math.round(2 * (stave.bottom - center) / stave.gap);
              if (step === targetStep) bestFit = Math.max(bestFit, glyphFit(page, member, stave, rows, type));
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

function hasLedgerLines(page, box, stave, step, centerX, requireCenteredLast = false) {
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
        // A stroke extending past *both* sides of this particular head is
        // independent evidence of its line, even if resampling shifts the fit.
        if (!requireCenteredLast || k < count ||
            (x >= centerX + 0.68 * g && x - run + 1 <= centerX - 0.68 * g))
          longest = Math.max(longest, run);
      }
    }
    if (longest < 1.45 * g) return false;
  }
  return true;
}

// Vertical strokes long enough to be stems. Group adjacent columns of the same stem.
function stemsIn(page, box, gap, adjacentColumn, minLength = 2.55) {
  const stems = [];
  for (let x = box.left; x <= box.right; ++x) {
    let start = box.top,
      last = box.top - 3,
      longest = 0,
      top,
      bottom;
    for (let y = box.top; y <= box.bottom; ++y) {
      const pos = y * page.width + x;
      if (!page.ink[pos] && !(adjacentColumn && x < box.right && page.ink[pos + 1])) continue;
      if (y - last > 2) start = y;
      if (y - start + 1 > longest) {
        longest = y - start + 1;
        top = start;
        bottom = y;
      }
      last = y;
    }
    if (longest < minLength * gap) continue;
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

function readStem(page, box, stave, rows, stem, extended = false) {
  const g = stave.gap;
  let best;
  for (const up of [true, false]) {
    const cx = stem.x + (up ? -0.56 : 0.56) * g;
    if (cx < box.left || cx > box.right) continue;
    const candidates = [];
    for (let step = extended ? -8 : -6; step <= (extended ? 16 : 14); ++step) {
      const cy = stave.bottom - step * 0.5 * g;
      if (
        cy < box.top ||
        cy > box.bottom ||
        (up ? cy - stem.top : stem.bottom - cy) < (extended ? 2.2 : 2.35) * g ||
        (up ? cy - stem.bottom : stem.top - cy) > 0.55 * g
      )
        continue;
      const offsets = [-0.1, 0, 0.1];
      const black = Math.max(...offsets.map((dx) => headFit(page, stave, rows, cx + dx * g, step, 'black')));
      let half = Math.max(...offsets.map((dx) => headFit(page, stave, rows, cx + dx * g, step, 'half')));
      // Ink between two neighboring half notes can resemble one filled
      // note. Require an actual opening in each independently fitted head.
      if (extended && half >= .71 && openHead(page, rows, cx, cy, g)) half += .085;
      const fit = Math.max(black, half);
      if (fit >= 0.77 && hasLedgerLines(page, box, stave, step, cx)) {
        candidates.push({
          step,
          fit,
          duration: half > black || (half > 0.74 && openHead(page, rows, cx, cy, g)) ? 2 : 1,
        });
      }
    }
    // With a deskewed ledger line, the head can look almost as round one
    // half-step nearer the staff. Only the outer candidate requires an actual
    // extended ledger stroke, which hasLedgerLines already established.
    for (const head of candidates) {
      head.rank = head.fit;
      if (!page.deskewed || head.step % 2 || (head.step >= 0 && head.step <= 8)) continue;
      const inward = candidates.find((other) => other.step === head.step + (head.step < 0 ? 1 : -1));
      const centered = inward && head.fit >= 0.80 && hasLedgerLines(page, box, stave, head.step, cx, true);
      if (inward && head.duration === inward.duration && (centered || inward.fit - head.fit <= 0.025))
        head.rank = Math.max(head.fit, inward.fit + Number.EPSILON);
    }
    candidates.sort((a, b) => b.rank - a.rank);
    const heads = [];
    for (const head of candidates) {
      if (!heads.some((h) => Math.abs(h.step - head.step) <= 1)) heads.push(head);
    }
    if (!heads.length || !heads.every((h) => h.duration === heads[0].duration)) continue;
    const edge = (stave.bottom - (up ? stem.bottom : stem.top)) / (0.5 * g);
    if (!heads.some(h => Math.abs(h.step - edge) <= 1.2)) {
      // The two heads of a blurred third can overlap. When the middle
      // pitch misses the stem end, require two independently fitted heads.
      const outside = candidates.find(h => h.fit >= .82 && Math.abs(h.step - edge) <= 1);
      const inside = outside && candidates.find(h => h.fit >= .82 && h.duration === outside.duration &&
        h.step === outside.step + (up ? 2 : -2));
      if (inside && heads.length === 1 && Math.abs(heads[0].step - outside.step) === 1) {
        heads.splice(0, 1, outside, inside);
      } else if (!(extended && heads.some(h => h.fit >= .9 && Math.abs(h.step - edge) <= 1.4))) continue;
    }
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
    // Flush the final run through the same staff-line check. Counting a partial
    // staff rule at the window edge turns unflagged quarters into eighths.
    const limit = Math.ceil(2.45 * g);
    for (let off = 0; off <= limit + 1; ++off) {
      const yy = Math.round(tipY + dir * off);
      const inBox = off <= limit && yy >= box.top && yy <= box.bottom && yy >= 0 && yy < page.height;
      const inHead = heads.some(({ step }) => {
        const cy = stave.bottom - (step * g) / 2;
        return Math.abs(x - cx) < 0.82 * g && Math.abs(yy - cy) < 0.68 * g;
      });
      if (inBox && !inHead && page.ink[yy * page.width + x]) ++run;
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
    counts.push(strokes);
  }
  const best = counts.length ? Math.max(...counts) : 0;
  // The curved tip of one flag can cross the outer sampling column
  // twice. A second flag must also branch from close to the stem.
  if (best >= 2 && counts[0] >= 2) return 0.25;
  if (best >= 1 || (up && box.right - stem.x > 0.72 * g)) return 0.5;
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
  try {
    return readNoteEvents(page, box, stave, rows, false);
  } catch (error) {
    if (!page.deskewed) throw error;
    // Nearest-neighbor rotation can divide one thin printed stem between
    // adjoining pixel columns. Retry only rejected regions, retaining the
    // normal stem length, notehead, ledger, duration and unexplained-ink checks.
    return readNoteEvents(page, box, stave, rows, true);
  }
}

function readNoteEvents(page, box, stave, rows, adjacentColumn) {
  const g = stave.gap;
  const stems = stemsIn(page, box, g, adjacentColumn);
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
      const note = readStem(page, box, stave, rows, stem);
      const prev = notes.at(-1);
      // Halftone gaps can split one printed stem into two nearby vertical runs.
      // Require the same heads and stem direction to preserve adjacent voices.
      if (prev && note.up === prev.up && stem.x - prev.stem.x < 0.35 * g &&
          note.heads.length === prev.heads.length &&
          note.heads.every(h => prev.heads.some(other => other.step === h.step))) {
        if (note.score > prev.score) notes[notes.length - 1] = note;
      } else notes.push(note);
    } catch {
      // Ignore non-note vertical strokes (e.g. hairpin tips or dynamic stems) when other stems succeed.
    }
  }
  if (!notes.length) throw Error(notationFailure);
  // A flat printed underneath a beam can look like an opposing stem.
  // Require a continuous beam between its neighbors and a matched flat
  // centered at a head on the next stem before deleting that false note.
  for (let i=1; i<notes.length-1; i++) {
    const prev = notes[i-1], mark = notes[i], next = notes[i+1];
    if (!prev.up || mark.up || !next.up || mark.heads.length !== 1 ||
        mark.stem.x-prev.stem.x > g || next.stem.x-mark.stem.x < 1.8*g ||
        next.stem.x-mark.stem.x > 3.5*g || !beamDuration(page,prev,next,stave)) continue;
    const shape = glyphs.flat;
    const matched = next.heads.filter(head => {
      const y = stave.bottom - head.step*g/2;
      if (Math.abs(mark.stem.bottom-y) > g) return false;
      const bound = {left:mark.stem.x, right:Math.round(mark.stem.x+shape.width*g),
        top:Math.round(y+shape.top*g),bottom:Math.round(y+(shape.top+shape.height)*g)};
      return bound.top >= box.top && bound.bottom <= box.bottom && glyphFit(page,bound,stave,rows,'flat') >= .7;
    });
    if (matched.length === 1) {
      next.flatStep = matched[0].step;
      notes.splice(i,1);
    }
  }
  validateNoteInk(page, box, stave, rows, notes);
  const beams = notes.slice(1).map((right, i) => beamDuration(page, notes[i], right, stave));
  return notes.map((note, i) => {
    const beamed = beams[i] ?? beams[i - 1] ?? null;
    const duration =
      beamed != null
        ? Math.min(beams[i] ?? 1, beams[i - 1] ?? 1)
        : flagDuration(page, box, stave, note);
    return { steps: note.heads.map((h) => h.step), flatStep:note.flatStep, duration, stem: note.up ? 1 : -1, x: note.stem.x, headX: note.stem.x + (note.up ? -.56 : .56)*g };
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
    let fit = glyphFit(page, box, stave, rows, name);
    // Resampling thickens the two outside edges of a natural. Test a
    // one-pixel inset without changing the pitch or the competing rest.
    if (name === 'natural' && fit >= .55 && fit < .62 && box.right-box.left > .75*stave.gap)
      fit = Math.max(fit, glyphFit(page, {...box,left:box.left+1,right:box.right-1}, stave, rows, name));
    if (fit < 0.62 || fit <= restFit || (best && fit <= best.fit)) continue;
    const center = box.top - glyphs[name].top * stave.gap;
    best = { step: Math.round((2 * (stave.bottom - center)) / stave.gap), alter, fit };
  }
  return best;
}

// A slur or tie can join a barline to another symbol in the projected image.
// Locate that stroke using a clear barline in another staff of the same system.
// Confirm ink through the target staff before splitting its symbol regions.
function systemBarColumns(page, system) {
  if (system.length < 2) return [];
  const columns = [];
  for (const stave of system) {
    const {list, offLine, maskedPage, effectiveStave} = staveRegions(page, stave);
    for (const box of list) {
      if (box.left <= stave.left + 5 * stave.gap || box.right >= stave.right - stave.gap ||
          !barline(maskedPage, box, effectiveStave, offLine)) continue;
      const x = (box.left + box.right) / 2;
      if (!columns.some(other => Math.abs(other - x) < 0.45 * stave.gap)) columns.push(x);
    }
  }
  return columns.sort((a, b) => a - b);
}

// An interior barline present on two staves also bounds a measure on the
// full system, including a rest-only vocal staff.
function confirmedSystemBars(page, system, columns) {
  if (system.length < 2) return 0;
  let count = 0;
  for (const x of columns) {
    let staves = 0;
    for (const staff of system) {
      const top = Math.ceil(staff.top), bottom = Math.floor(staff.bottom);
      const radius = Math.max(1, Math.round(staff.gap * 0.18));
      let stroke = false;
      for (let col = Math.round(x) - radius; col <= Math.round(x) + radius && !stroke; col++) {
        if (col < 0 || col >= page.width) continue;
        let ink = 0;
        for (let y = top; y <= bottom; y++) ink += page.ink[y * page.width + col];
        stroke = ink >= 0.85 * (bottom - top + 1);
      }
      if (stroke && ++staves >= 2) { count++; break; }
    }
  }
  return count ? count + 1 : 0;
}

function splitJoinedBarlines(reg, columns) {
  const {list, maskedPage:page, effectiveStave:stave, offLine:rows} = reg;
  const inside = rows.filter(y => y > stave.top && y < stave.bottom);
  if (!inside.length || !columns.length) return list.slice();
  return list.flatMap(box => {
    if (box.right - box.left < 0.95 * stave.gap || box.top > stave.top + 0.4 * stave.gap ||
        box.bottom < stave.bottom - 0.4 * stave.gap) return [box];
    const spans = [];
    for (const column of columns) {
      if (column < box.left - 1 || column > box.right + 1) continue;
      let left, right;
      for (let x = Math.max(box.left, Math.floor(column - 0.33 * stave.gap));
           x <= Math.min(box.right, Math.ceil(column + 0.33 * stave.gap)); ++x) {
        let hits = 0;
        for (const y of inside) hits += page.ink[y * page.width + x];
        if (hits < 0.87 * inside.length) continue;
        if (left != null && right !== x - 1) break;
        left ??= x;
        right = x;
      }
      if (left != null && right - left < 0.6 * stave.gap) spans.push({left, right});
    }
    if (!spans.length) return [box];
    const pieces = [];
    let from = box.left;
    for (const span of spans) {
      if (span.left < from) continue;
      const before = cropInk(page, {...box, left:from, right:span.left - 1}, rows);
      if (before) pieces.push(before);
      pieces.push({...span, top:stave.top, bottom:stave.bottom, sharedBar:true});
      from = span.right + 1;
    }
    const after = cropInk(page, {...box, left:from}, rows);
    if (after) pieces.push(after);
    return pieces;
  });
}

// The two enclosed counters of a printed 8 precede the dashed ottava bracket.
// Check only the small label area once the dashed rule and its end hook are found.
function octaveLabelStart(page, dashLeft, lineY, gap) {
  const left = Math.max(0, Math.floor(dashLeft - 4.6 * gap));
  const top = Math.max(0, Math.floor(lineY - 1.7 * gap));
  const w = dashLeft - left, h = Math.min(page.height - top, Math.ceil(3.6 * gap));
  if (w < 3 || h < 3) return null;
  const seen = new Uint8Array(w * h);
  const holes = [];
  for (let p = 0; p < seen.length; ++p) {
    if (seen[p] || page.ink[(top + Math.floor(p / w)) * page.width + left + p % w]) continue;
    const queue = [p];
    seen[p] = 1;
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < queue.length; ++k) {
      const pos = queue[k], x = pos % w, y = Math.floor(pos / w);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const next of [x > 0 ? pos - 1 : -1, x + 1 < w ? pos + 1 : -1, pos - w, pos + w]) {
        if (next < 0 || next >= seen.length || seen[next]) continue;
        if (page.ink[(top + Math.floor(next / w)) * page.width + left + next % w]) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    if (x0 && y0 && x1 < w - 1 && y1 < h - 1 && queue.length >= Math.max(2, 0.035 * gap * gap) &&
        x1 - x0 < gap && y1 - y0 < gap) holes.push({x:left + (x0 + x1) / 2, y:top + (y0 + y1) / 2});
  }
  for (const lower of holes) {
    for (const upper of holes) {
      if (lower.y - upper.y < 0.38 * gap || lower.y - upper.y > 1.25 * gap ||
          Math.abs(lower.x - upper.x) > 0.48 * gap || Math.abs(upper.y - lineY) > 0.8 * gap ||
          lower.x > dashLeft - 0.6 * gap) continue;
      return Math.min(lower.x, upper.x) - gap;
    }
  }
  return null;
}

function octaveBracketsAbove(page, stave) {
  const g = stave.gap, spans = [];
  const top = Math.max(0, Math.ceil(stave.clipTop || 0), Math.floor(stave.top - 7 * g));
  for (let y = top; y < stave.top - 0.75 * g; ++y) {
    let count = 0, first = 0, previousEnd = 0;
    for (let x = stave.left; x <= stave.right; ++x) {
      if (!page.ink[y * page.width + x]) continue;
      const start = x;
      while (x < stave.right && page.ink[y * page.width + x + 1]) ++x;
      const width = x - start + 1, space = start - previousEnd - 1;
      if (width < 0.22 * g || width > 1.6 * g) { count = 0; continue; }
      if (!count || space < 0.18 * g || space > 1.6 * g) { count = 0; first = start; }
      ++count;
      previousEnd = x;
      if (count < 4 || x - first < 4 * g || spans.some(span => Math.abs(span.right - x) < g)) continue;
      // The right hook turns down toward the staff at the last dash.
      for (let xx = Math.max(start, x - Math.ceil(0.24 * g)); xx <= x; ++xx) {
        let depth = 1;
        while (depth < 2 * g && page.ink[(y + depth) * page.width + xx]) ++depth;
        if (depth < 0.40 * g || depth >= 2 * g) continue;
        // Text above a choir system can look like a series of dashes.
        // Most of an octave rule's ink should have clear space on both sides.
        if (page.practice) {
          const distance = Math.max(1, Math.round(.28 * g));
          let ink = 0, clear = 0;
          for (let k = first; k < start; ++k) {
            if (!page.ink[y * page.width + k]) continue;
            ++ink;
            if (!page.ink[(y-distance)*page.width+k] && !page.ink[(y+distance)*page.width+k]) ++clear;
          }
          if (clear < .72 * ink) continue;
        }
        const left = octaveLabelStart(page, first, y, g);
        if (left != null) spans.push({left, right:x + 0.5 * g});
        break;
      }
    }
  }
  return spans;
}

// Printed repeat dots occupy the two middle spaces beside a double barline.
function repeatBar(page, list, stave, rows) {
  const g = stave.gap;
  const strokes = list.filter(box => box.sharedBar || barline(page, box, stave, rows));
  for (let i = 1; i < strokes.length; i++) {
    const left = strokes[i-1], right = strokes[i];
    if (right.left - left.right > 1.35 * g) continue;
    for (const box of list) {
      if (!(box.right < left.left && left.left-box.right <= 1.2*g ||
            box.left > right.right && box.left-right.right <= 1.2*g)) continue;
      const width = (box.right - box.left + 1) / g;
      if (width < .22 || width > .82 || Math.abs((box.top-stave.top)/g-1.5) > .46 ||
          Math.abs((box.bottom-stave.top)/g-2.5) > .46) continue;
      let rowsNearDots = [0, 0], stray = 0;
      for (const y of rows) {
        if (y < box.top || y > box.bottom) continue;
        const row = (y-stave.top)/g;
        for (let x=box.left; x<=box.right; x++) {
          if (!page.ink[y*page.width+x]) continue;
          if (Math.abs(row-1.5) <= .38) rowsNearDots[0]++;
          else if (Math.abs(row-2.5) <= .38) rowsNearDots[1]++;
          else stray++;
        }
      }
      if (stray <= 1 && Math.min(...rowsNearDots) > .06*g*g &&
          Math.min(...rowsNearDots) >= .55*Math.max(...rowsNearDots)) return true;
    }
  }
  return false;
}

// A staccato dot or tenuto stroke at either head indicates a rearticulated
// note under a slur. Look for an isolated mark, excluding the head and stem.
function hasArticulation(page, stave, cx, cy) {
  const g = stave.gap,
    radius = Math.ceil(0.85 * g);
  for (const side of [-1, 1]) {
    const xl = Math.max(0, Math.round(cx) - radius),
      xr = Math.min(page.width - 1, Math.round(cx) + radius);
    const yl = Math.max(0, Math.floor(cy + (side < 0 ? -2.7 : 0.7) * g));
    const yr = Math.min(page.height - 1, Math.ceil(cy + (side < 0 ? -0.7 : 2.7) * g));
    const w = xr - xl + 1,
      h = yr - yl + 1;
    if (w < 3 || h < 3) continue;
    const seen = new Uint8Array(w * h);
    for (let pos = 0; pos < seen.length; pos++) {
      if (seen[pos] || !page.ink[(yl + Math.floor(pos / w)) * page.width + xl + (pos % w)]) continue;
      const queue = [pos];
      seen[pos] = 1;
      let left = w,
        right = 0,
        top = h,
        bottom = 0;
      for (let i = 0; i < queue.length; i++) {
        const p = queue[i],
          x = p % w,
          y = Math.floor(p / w);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const next = ny * w + nx;
            if (!seen[next] && page.ink[(yl + ny) * page.width + xl + nx]) {
              seen[next] = 1;
              queue.push(next);
            }
          }
      }
      const sw = right - left + 1,
        sh = bottom - top + 1;
      if (
        left &&
        top &&
        right < w - 1 &&
        bottom < h - 1 &&
        sw > 0.15 * g &&
        sw < 1.25 * g &&
        sh > 0.1 * g &&
        sh < 0.72 * g &&
        Math.abs(xl + (left + right) / 2 - cx) < 0.5 * g &&
        queue.length >= 0.5 * sw * sh
      )
        return true;
    }
  }
  return false;
}

// Test for an uninterrupted, shallow tie arc between adjacent noteheads
// across a bar on one physical staff. Ignore ruled-line pixels and require
// contrasting paper on both sides of the stroke in all three parts of the arc.
function hasRasterTie(page, stave, a, b) {
  const g = stave.gap,
    span = b.x - a.x;
  if (a.step !== b.step || span < 3.6 * g || span > 22 * g) return false;
  const yHead = stave.bottom - (a.step * g) / 2;
  if (hasArticulation(page, stave, a.x, yHead) || hasArticulation(page, stave, b.x, yHead)) return false;
  const yMin = Math.floor(yHead - 3 * g),
    yMax = Math.ceil(yHead + 3 * g);
  if (yMin < 0 || yMax >= page.height) return false;
  const onRule = (y) => stave.lines.some((line) => y >= line.top - 1 && y <= line.bottom + 1);
  const ink = (x, y) => page.ink[y * page.width + x];
  for (const side of [-1, 1])
    for (const inset of [0.75, 1, 1.25]) {
      const left = a.x + inset * g,
        right = b.x - inset * g;
      if (right - left < 2 * g) continue;
      for (const lift of [0.2, 0.4, 0.6, 0.8])
        for (const height of [0.45, 0.65, 0.85, 1.05, 1.3, 1.55]) {
          const seen = [0, 0, 0],
            hit = [0, 0, 0];
          for (let i = 0; i < 27; i++) {
            const t = (i + 0.5) / 27,
              region = Math.floor(i / 9),
              x = Math.round(left + t * (right - left));
            const y = Math.round(yHead + side * g * (lift + height * 4 * t * (1 - t)));
            if (onRule(y)) continue;
            let stroke = false;
            const near = Math.max(1, Math.round(g * 0.13)),
              clearance = Math.max(3, Math.round(g * 0.36));
            for (let yy = y - near; yy <= y + near; yy++) {
              if (!onRule(yy) && ink(x, yy) &&
                  (!ink(x, yy - clearance) || onRule(yy - clearance)) &&
                  (!ink(x, yy + clearance) || onRule(yy + clearance)))
                stroke = true;
            }
            seen[region]++;
            if (stroke) hit[region]++;
          }
          if (
            seen.every((n, j) => n >= 3 && hit[j] >= n * 0.76) &&
            hit.reduce((sum, n) => sum + n, 0) >= 0.9 * seen.reduce((sum, n) => sum + n, 0)
          )
            return true;
        }
    }
  return false;
}

function openingClef(page, list, stave, rows, expected) {
  let i = 0;
  let clef = readClef(page, list, i, stave, rows, expected);
  while (!clef && i < list.length &&
    (barline(page,list[i],stave,rows) || list[i].left < stave.left + 3.2 * stave.gap)) {
    clef = readClef(page, list, ++i, stave, rows, expected);
  }
  return {i,clef};
}

// For rehearsal, look for two written voices sharing a column. The ordinary
// projection clips away lyrics, but also the tips of stems above ledger lines.
// Revisit only a narrow musical symbol in the original pixels. Its head must
// match the staff grid and every intervening ledger line, including unisons.
function rehearsalColumn(raw, box, stave, rows) {
  const g = stave.gap;
  const width = box.right - box.left + 1;
  // A tie can carry a column to the barline. Still require exactly
  // two opposing stems with near-coincident heads below.
  if (width < .88*g || width > 8*g) return null;
  // An opposing stem can extend a couple of pixels past the clipped head
  // below it. Accept shorter strokes only with a second, opposing voice.
  const extended = {
    left: Math.max(0, box.left - 2), right: Math.min(raw.width - 1, box.right + 2),
    top: rows[0], bottom: rows.at(-1),
  };
  const stems = stemsIn(raw, extended, g, false, 2.3)
    .filter(stroke => stroke.bottom >= stave.top - 4.5*g && stroke.top <= stave.bottom + 4.5*g);
  if (!stems.length && width >= 1.4*g && width <= 2.35*g) {
    // Whole notes have no stems. Match their fixed size at staff positions
    // instead of fitting one large glyph to a stack of separate heads.
    const cx = (box.left + box.right) / 2;
    const heads = [];
    for (let step = -8; step <= 16; ++step) {
      const cy = stave.bottom - step*g/2;
      if (cy < box.top || cy > box.bottom || !hasLedgerLines(raw, box, stave, step, cx)) continue;
      const fit = headFit(raw, stave, rows, cx, step, 'whole');
      if (fit >= .74 && openHead(raw, rows, cx, cy, g)) heads.push(step);
    }
    if (heads.length === 2 && heads[1] - heads[0] >= 2)
      return [{steps: heads, duration:4, stem:0, headX:cx}];
  }
  if (stems.length < 2 || stems.length > 8) return null;
  const found = [];
  for (const stroke of stems) {
    let note;
    try { note = readStem(raw, extended, stave, rows, stroke, true); }
    catch { continue; }
    if (note.heads.length > 2) continue;
    // Ledger ink may be disconnected from the tightly clipped column,
    // but the full readStem check above requires each printed ledger.
    note.heads = note.heads.filter(({step}) => {
      const y = stave.bottom - step*g/2;
      if (y < (stave.clipTop ?? 0) || y > (stave.clipBottom ?? raw.height)) return false;
      return step < -1 || step > 9 || (y >= box.top - g && y <= box.bottom + g);
    });
    if (!note.heads.length) continue;
    // Resampling may split a stem into adjacent strokes. Keep its far tip.
    const prior = found.find(n => n.up === note.up && Math.abs(n.stem.x - stroke.x) < .25*g);
    if (prior) {
      if (note.up ? prior.stem.top <= stroke.top : prior.stem.bottom >= stroke.bottom) continue;
      found.splice(found.indexOf(prior), 1);
    }
    found.push({...note, headX:stroke.x + (note.up ? -.56 : .56)*g});
  }
  if (found.length !== 2 || found[0].up === found[1].up ||
      Math.abs(found[0].headX - found[1].headX) > 1.6*g) return null;
  // Touching heads can match both stems. Honor an unambiguous match first,
  // even when the voices cross. Use pitch order only if both stems match
  // both heads. A shared single head with two stems is a written unison.
  if (new Set(found.flatMap(n => n.heads.map(h => h.step))).size > 2) return null;
  return found.map((n, i) => {
    const other = found[1-i];
    let [head] = n.heads;
    if (n.heads.length === 2) {
      head = other.heads.length === 1 ? n.heads.find(h => h.step !== other.heads[0].step)
        : n.heads.reduce((a, b) => (a.step > b.step) === n.up ? a : b);
    }
    // Opposing heads and ledger ink must not be counted as flags.
    return {steps:[head.step], duration:head.duration, stem:n.up ? 1 : -1, headX:n.headX, x:n.stem.x};
  });
}

function readStaff(rawPage, rawStave, prevMeter, prevFifths, barColumns, neighbors, practice) {
  try {
    const reg = staveRegions(rawPage, rawStave);
    const list = splitJoinedBarlines(reg, barColumns);
    const octaveSpans = octaveBracketsAbove(rawPage, rawStave);
    const { offLine: rows, maskedPage: page, effectiveStave: stave } = reg;
    const rehearsalRows = [];
    if (practice) {
      // Stem tips can extend across the midpoint between two close staves.
      // Head centers must stay on their own side of that boundary.
      const top = Math.max(0, Math.ceil((stave.clipTop ?? 0) - 1.5*stave.gap), Math.floor(stave.top - 7*stave.gap));
      const bottom = Math.min(page.height-1, Math.floor((stave.clipBottom ?? page.height-1) + 1.5*stave.gap),
                              Math.ceil(stave.bottom + 7*stave.gap));
      for (let y = top; y <= bottom; ++y)
        if (!stave.lines.some(line => y >= line.top && y <= line.bottom)) rehearsalRows.push(y);
    }
    let {i,clef} = openingClef(page, list, stave, rows);
    // Only a normal optical read may corroborate the same staff on a neighboring system.
    rawStave.readClef = clef;
    if (!clef && neighbors) {
      const [before, after] = neighbors;
      if (before?.readClef && after) {
        const regAfter = staveRegions(rawPage, after);
        const next = openingClef(regAfter.maskedPage, regAfter.list, regAfter.effectiveStave, regAfter.offLine).clef;
        if (next && next.name === before.readClef.name && next.bottom === before.readClef.bottom) {
          ({i,clef} = openingClef(page, list, stave, rows, next));
        }
      }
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
  const geometry=new WeakMap();
  let previousBarX;
  let voices = null;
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
    if (voices && Math.abs(voices[1] - voices[-1]) > .01) uncertainBar = true;
    voices = null;
    bars.push({ notes, duration: time, uncertain: uncertainBar });
    notes = [];
    time = 0;
    uncertainBar = false;
    pending = [];
    alters.clear();
  }
  for (; i < list.length; ++i) {
    const box = list[i];
    if (box.sharedBar || barline(page, box, stave, rows)) {
      const x = (box.left + box.right) / 2;
      if (!time && bars.length && x - previousBarX < 1.35 * stave.gap) bars.at(-1).doubleAfter = true;
      previousBarX = x;
      closeBar();
      continue;
    }
    const alter = accidentalAt(page, box, stave, rows);
    if (alter) {
      pending.push(alter);
      continue;
    }
    // A ledger line can touch the accidental belonging to the next
    // column. Separate only a clear accidental with another note nearby.
    const next = list[i+1], gap = stave.gap;
    if (next && next.left-box.right < gap && next.right-next.left >= .85*gap &&
        box.right-box.left > 2.2*gap && box.right-box.left < 3.4*gap && box.bottom > stave.bottom+gap) {
      let best = null;
      for (let cut = box.right-Math.ceil(1.2*gap); cut < box.right-.55*gap; cut++) {
        const tail = cropInk(page,{...box, left:cut},rows);
        if (!tail) continue;
        const sign = accidentalAt(page,tail,stave,rows);
        if (!sign || sign.fit < .73 || (best && sign.fit <= best.fit)) continue;
        const front = cropInk(page,{...box, right:cut-1},rows);
        if (!front || front.right-front.left < 1.2*gap) continue;
        try {
          const current = noteEvents(page,front,stave,rows);
          const following = noteEvents(page,next,stave,rows);
          if (current.length === 1 && current[0].steps.some(step=>step<=-2) &&
              following[0]?.steps.includes(sign.step)) best={...sign,front,tail};
        } catch { /* Keep the original region if either note fails. */ }
      }
      if (best) {
        Object.assign(box,best.front);
        list.splice(i+1,0,best.tail);
      }
    }
    const paired = practice && rehearsalColumn(rawPage, box, stave, rehearsalRows);
    const rest = paired ? null : restValue(page, box, stave, rows, capacity);
    let events;
    if (paired) {
      events = paired;
    } else if (rest) {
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
      if (paired?.length === 2) {
        // A single augmentation dot belongs to the adjacent head.
        const mark = list[i + 1];
        const step = (2 * stave.bottom - mark.top - mark.bottom) / stave.gap;
        const near = events.filter(event => Math.abs(step - event.steps[0]) < 1.35);
        if (near.length === 1) near[0].duration *= 1.5;
        else uncertainBar = true;
      } else events.at(-1).duration *= 1.5;
      ++i;
    }
    if (paired?.length === 2) {
      if (voices && Math.abs(voices[1] - voices[-1]) > .01) uncertainBar = true;
      voices = {1:time, '-1':time};
    }
    for (const ev of events) {
      if (voices && !ev.stem) {
        if (Math.abs(voices[1] - voices[-1]) > .01) uncertainBar = true;
        voices = null;
      }
      const attack = voices ? voices[ev.stem] : time;
      if (pending.length && ev.steps.length) {
        // A mark printed before simultaneous voices can belong to either one.
        const steps = paired ? paired.flatMap(e => e.steps) : ev.steps;
        for (const p of pending) {
          const matchStep = paired && steps.includes(p.step)
            ? p.step : steps.find(step => Math.abs(step - p.step) <= 1);
          if (matchStep !== undefined) alters.set(matchStep, p.alter);
          if (paired && matchStep !== p.step) uncertainBar = true;
        }
        pending = [];
      }
      if (ev.flatStep != null) alters.set(ev.flatStep,-1);
      const eventX = ev.x ?? (box.left + box.right) / 2;
      const octaveShift = octaveSpans.some(span => eventX >= span.left && eventX <= span.right) ? 12 : 0;
      for (const step of ev.steps) {
        const diatonic = clef.bottom + step;
        const pc = ((diatonic % 7) + 7) % 7;
        const midi = octaveShift + 12 * (Math.floor(diatonic / 7) + 1) + pitchClasses[pc] + (alters.get(step) ?? scale[pc]);
        if (midi >= 0 && midi <= 127) {
          const note={midi, onset_q:attack, dur_q:ev.duration, velocity:80};
          if (practice) note.stem = ev.stem || 0;
          notes.push(note); geometry.set(note,{x:ev.headX ?? eventX,step});
        }
      }
      if (voices) {
        voices[ev.stem] = attack + ev.duration;
        time = Math.max(voices[1], voices[-1]);
      } else time += ev.duration;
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
  const ties=new Map();
  for(let j=1;j<bars.length;j++){
    const before=bars[j-1], after=bars[j];
    const starts=before.notes.filter(note=>Math.abs(note.onset_q+note.dur_q-before.duration)<.001);
    const ends=after.notes.filter(note=>note.onset_q===0);
    for (const first of starts) {
      // Require a unique match within this voice at both ends of the tie.
      const same = note => note.midi === first.midi && note.stem === first.stem;
      if (starts.filter(same).length !== 1) continue;
      const matches = ends.filter(same);
      if (matches.length === 1 && hasRasterTie(rawPage,rawStave,geometry.get(first),geometry.get(matches[0])))
        ties.set(matches[0],first);
    }
  }
  return { bars, ties, geometry, gap: stave.gap, meter, fifths, capacity, clef: clef.name, hasRepeats: repeatBar(page, list, stave, rows) };
  } finally {
    rawStave._reg = null;
  }
}

// A singer and piano can double a phrase. Use the supporting staff as a clock only
// when every observed lead pitch matches a distinct, vertically aligned piano attack.
function alignDoubledNotes(parts, capacity) {
  if (parts.length < 3) return;
  const [voice, piano] = parts;
  if (voice.staffIndex !== 0 || piano.staffIndex !== 1 || voice.clef === 'bass' || piano.clef === 'bass') return;

  const proposed = [];
  for (const [from, bar] of voice.bars.entries()) {
    if (!bar || bar.notes.length < 2 || (!bar.uncertain && Math.abs(bar.duration - capacity) < 0.01)) continue;
    const options = [];
    for (const [to, supportingBar] of piano.bars.entries()) {
      if (supportingBar.uncertain || Math.abs(supportingBar.duration - capacity) > 0.01) continue;
      if (to !== from && voice.bars[to]) continue;
      const attacks = [];
      for (const head of bar.notes) {
        const x = voice.geometry.get(head).x;
        const matches = supportingBar.notes.filter(note => note.midi === head.midi &&
          Math.abs(x - piano.geometry.get(note).x) < voice.gap * 0.65);
        if (matches.length !== 1) break;
        attacks.push(matches[0].onset_q);
      }
      if (attacks.length === bar.notes.length && attacks.every((at, i) => i === 0 || at > attacks[i - 1])) {
        options.push({from, to, bar, attacks});
      }
    }
    if (options.length === 1) proposed.push(options[0]);
  }
  for (const {from, to, bar, attacks} of proposed) {
    if (proposed.some(other => other.to === to && other.from !== from)) continue;
    if (to !== from) {
      voice.bars[from] = null;
      voice.bars[to] = bar;
    }
    bar.notes.forEach((note, i) => { note.onset_q = attacks[i]; });
    bar.duration = capacity;
  }
}

function connected(page, upper, lower) {
  const g = Math.max(upper.gap, lower.gap);
  const y0 = Math.ceil(upper.bottom + 0.5 * g),
    y1 = Math.floor(lower.top - 0.5 * g);
  if (y1 <= y0) return false;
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

export async function recognize(image, { signal, previousMeter, previousFifths, previousBpm, scanQuarterTempo, practice = false } = {}) {
  signal?.throwIfAborted();
  async function transcribeStaves(curPage, curStaves) {
    if (practice) curPage = {...curPage, practice:true};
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
      const practiceSystems = [];
      const tracks = {},
        keyChanges = [],
        rhythmReviewMeasures = [],
        missingStaffMeasures = [],
        measureStarts = [];
      let meter = previousMeter,
        fifths = previousFifths,
        initialFifths,
        bars = 0,
        omittedPrintedBars = 0,
        time = 0,
        firstStaffError = null,
        unreadableSystem = false,
        hasRepeats = false;
      for (const [systemIndex, system] of systems.entries()) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        signal?.throwIfAborted();
        const parts = [];
        const staves = practice ? system.map(() => ({label:'', notes:[]})) : null;
        const startQ = time;
        const barColumns = systemBarColumns(curPage, system);
        for (const [sIdx, stave] of system.entries()) {
          if (sIdx > 0 && sIdx % 4 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0));
            signal?.throwIfAborted();
          }
          let part;
          try {
            const adjacent = [systems[systemIndex-1], systems[systemIndex+1]];
            const neighbors = adjacent.every(s => s?.length === system.length) ? adjacent.map(s => s[sIdx]) : null;
            part = readStaff(curPage, stave, meter, fifths, barColumns, neighbors, practice);
            part.staffIndex = sIdx;
            hasRepeats ||= part.hasRepeats;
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
        if (!parts.length) { unreadableSystem = true; continue; }
        alignDoubledNotes(parts, parts[0].capacity);
        const emitted=new WeakMap();
        const maxBars = Math.max(...parts.map((p) => p.bars.length));
        omittedPrintedBars += Math.max(0, confirmedSystemBars(curPage, system, barColumns) - maxBars);
        const barCountMismatch = !parts.every((p) => p.bars.length === maxBars);
        for (let bar = 0; bar < maxBars; ++bar) {
          const refMeasure = parts[0].bars[bar] || parts.find((p) => p.bars[bar])?.bars[bar];
          const rawDuration = refMeasure ? refMeasure.duration : parts[0].capacity;
          const isEdgeBar = bar === 0 || bar === maxBars - 1;
          // Preserve genuine pickups when all parts support a partial bar. A missing
          // rest on the singer's staff cannot shorten a full bar played by the piano.
          const measures = parts.map(part => part.bars[bar]);
          const opening = !bars && !previousMeter;
          const partial = isEdgeBar && rawDuration < parts[0].capacity - 0.01 &&
            (opening || !barCountMismatch) && parts.length === system.length && measures.every(measure =>
              measure && !measure.uncertain && Math.abs(measure.duration - rawDuration) < 0.01);
          let duration = partial ? rawDuration : parts[0].capacity;
          // A section may split a measure at a double bar. Honor the pickup
          // when independent parts agree and the preceding notes complete it.
          for (const cut of [bar - 1, bar]) {
            if (cut < 0 || !parts.some(part => part.bars[cut]?.doubleAfter)) continue;
            const pickup = parts.map(part => part.bars[cut+1]?.duration);
            if (pickup.length < 2 || !(pickup[0] > 0 && pickup[0] < parts[0].capacity) ||
                !pickup.every(value => value != null && Math.abs(value-pickup[0]) < .01)) continue;
            const before = parts[0].capacity - pickup[0];
            if (parts.some(part => Math.abs((part.bars[cut]?.duration ?? 0) - before) < .01)) {
              duration = cut === bar ? before : pickup[0];
            }
          }
          let needsReview = Boolean(barCountMismatch || refMeasure?.uncertain || rawDuration < parts[0].capacity - 0.01);
          for (const part of parts) {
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
            const role = part.staffIndex === 0 && part.clef !== 'bass' ? 'lead' : part.clef === 'bass' ? 'bass' : 'chords';
            const track = (tracks[role] ||= []);
            for (const note of measure.notes) {
              const timed={
                ...note,
                onset_q: note.onset_q * scaleFactor + time,
                dur_q: Math.min(note.dur_q * scaleFactor, Math.max(0.125, duration - note.onset_q * scaleFactor)),
              };
              const prior=emitted.get(part.ties.get(note));
              if(prior && Math.abs(prior.onset_q+prior.dur_q-timed.onset_q)<.001) {
                prior.dur_q=timed.onset_q+timed.dur_q-prior.onset_q;
                emitted.set(note,prior);
              } else {
                track.push(timed);
                emitted.set(note,timed);
                if (practice) staves[part.staffIndex].notes.push(timed);
              }
            }
          }
          if (parts.length < system.length) missingStaffMeasures.push(bars + 1);
          if (needsReview) rhythmReviewMeasures.push(bars + 1);
          measureStarts.push(time);
          time += duration;
          ++bars;
        }
        if (practice) practiceSystems.push({startQ, endQ:time, staves});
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
        practiceSystems,
        omittedPrintedBars,
        unreadableSystem,
        missingStaffMeasures,
        hasRepeats,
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
      (staves.partialStaff || out.unreadableSystem || out.missingStaffMeasures.length || !out.hasNotes || !staves.every((st) => st.hasClef) || out.rhythmReviewMeasures.length > 0))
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
            (out.unreadableSystem && !dOut.unreadableSystem) ||
            dClefs > outClefs ||
            (dClefs === outClefs && dOut.omittedPrintedBars <= out.omittedPrintedBars &&
              (dOut.omittedPrintedBars < out.omittedPrintedBars || dOut.rhythmReviewMeasures.length < out.rhythmReviewMeasures.length))))
      ) {
        page = dPage;
        staves = dStaves;
        out = dOut;
      }
    } catch (retryError) {
      if (retryError?.name === 'AbortError' || !out) throw retryError;
    }
  }
  if ((staves.partialStaff || out.unreadableSystem) && (out.hasNotes || out.sawClef)) {
    throw Error(notationFailure);
  }
  if (!out.hasNotes) {
    throw out.sawClef ? out.firstStaffError || Error(notationFailure) : noStaff();
  }
  // On blurred scans, neighboring heads or flags may touch. Try a slightly
  // thinner ink mask once if several bars have uncertain durations. Keep
  // it only when the printed grid agrees and fewer bars need time repair.
  if (out.rhythmReviewMeasures.length >= 2 && !out.missingStaffMeasures.length) {
    signal?.throwIfAborted();
    try {
      const thin = inkPage(image, .73);
      const lines = staffRows(thin);
      if (!lines.partialStaff && lines.length===staves.length) {
        const alt = await transcribeStaves(thin,lines);
        const size = item => Object.values(item.tracks).reduce((n,list)=>n+list.length,0);
        if (!alt.unreadableSystem && !alt.missingStaffMeasures.length && alt.hasNotes &&
            alt.meter===out.meter && alt.initialFifths===out.initialFifths && alt.time===out.time &&
            alt.bars===out.bars && alt.measureStarts.every((beat,i)=>beat===out.measureStarts[i]) &&
            alt.rhythmReviewMeasures.length < out.rhythmReviewMeasures.length &&
            alt.rhythmReviewMeasures.every(i=>out.rhythmReviewMeasures.includes(i)) &&
            size(alt)>=size(out) && size(alt)<=size(out)*1.1) {
          out = alt;
        }
      }
    } catch (error) {
      if (error.name==='AbortError') throw error;
    }
  }
  const writtenTempo = scanQuarterTempo?.(page, staves[0]);
  return {
    bpm: writtenTempo || previousBpm || 120,
    tempoWritten: Boolean(writtenTempo),
    scanned: true,
    hasRepeats: out.hasRepeats,
    meter: out.meter,
    fifths: out.initialFifths ?? 0,
    finalFifths: out.fifths ?? 0,
    keyChanges: out.keyChanges,
    rhythmReviewMeasures: out.rhythmReviewMeasures,
    missingStaffMeasures: out.missingStaffMeasures,
    measureStarts: out.measureStarts,
    bars: out.bars,
    lengthQ: out.time,
    tracks: out.tracks,
    ...(practice ? {practiceSystems:out.practiceSystems} : {}),
  };
}
