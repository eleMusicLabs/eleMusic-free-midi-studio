import {recognize} from "./local-pdf-omr.mjs?v=1.3.2";
import {scanQuarterTempo} from "./local-pdf-tempo.mjs?v=1.3.2";
import {extractVectorPage} from "./local-pdf-vector.mjs?v=1.3.1";
import {formatPdfLyricItems, readNotationPages} from "./local-pdf-notation.mjs?v=1.3.2";

// Keep this choice stable: the older build itself polyfills Promise.withResolvers.
const needsLegacyPdf = typeof Promise.withResolvers !== "function";

// PDF.js 6.x moved 1-bit CCITT and JBIG2 stream decoding out to WASM modules that are not
// loaded under Studio's zero-WASM policy, whereas the bundled 5.4.624 worker decodes both in JS.
function hasBilevelFilter(bytes) {
  const text = new TextDecoder("latin1").decode(bytes);
  return /\/(?:JBIG2Decode|CCITTFaxDecode|CCF)\b/.test(text);
}

const multiply = (m, t) => [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3],
  m[1] * t[2] + m[3] * t[3], m[0] * t[4] + m[2] * t[5] + m[4], m[1] * t[4] + m[3] * t[5] + m[5]];

// A scanned page is one picture, and each browser scales a picture drawn on a canvas its own way (PDF.js also chooses
// smoothing by the screen's pixel ratio), so one file gave the page reader other pixels, and other notes, in Chromium,
// in WebKit and on another screen. Such a page is drawn one image pixel to one canvas pixel and scaled here, the way
// PDF.js has Chromium draw it at a pixel ratio of 1. Only a page whose one picture is an upright image over nearly all
// of it, or alone on its page (a scan pasted on a page with margins), at most 16 megapixels and shrunk by at most half
// (PDF.js halves smaller ones first), is read so; any other page is drawn by the browser as before.
function scanImage(ops, OPS, viewport) {
  const pictures = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject,
    OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObjectGroup,
    OPS.paintImageMaskXObjectRepeat, OPS.paintSolidColorImageMask]);
  const stack = [];
  let ctm = [1, 0, 0, 1, 0, 0], found = null, count = 0;
  for (let k = 0; k < ops.fnArray.length; ++k) {
    const fn = ops.fnArray[k], args = ops.argsArray[k];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (args?.[0]?.length === 6) ctm = multiply(ctm, Array.from(args[0]));
    } else if (fn === OPS.beginGroup) return null;
    else if (pictures.has(fn) && ++count === 1) {
      if (fn === OPS.paintImageXObject) found = {id: args[0], w: args[1], h: args[2], ctm};
      else if (fn === OPS.paintInlineImageXObject) found = {image: args[0], w: args[0]?.width, h: args[0]?.height, ctm};
    }
  }
  if (count !== 1 || !found || !Number.isSafeInteger(found.w) || !Number.isSafeInteger(found.h) || found.w < 1 ||
    found.h < 1 || found.w * found.h > 16777216) return null;
  const [a, b, c, d, e, f] = multiply(viewport.transform, found.ctm);
  if (b || c || !(a >= found.w / 2) || !(-d >= found.h / 2)) return null;
  // PDF.js's drawImageAtIntegerCoords: the corners rounded to whole canvas pixels.
  const x = Math.round(e), y = Math.round(d + f);
  const rect = {x, y, w: Math.abs(Math.round(a + e) - x) || 1, h: Math.abs(Math.round(f) - y) || 1};
  const width = Math.ceil(viewport.width), height = Math.ceil(viewport.height);
  const shown = Math.max(0, Math.min(width, x + rect.w) - Math.max(0, x)) * Math.max(0, Math.min(height, y + rect.h) - Math.max(0, y));
  if (shown < 0.9 * width * height && !pictureAlone(ops, OPS)) return null;
  return {...found, rect, width, height, grow: [a / found.w, -d / found.h]};
}

// A page that holds nothing but its one picture: no text, paths, masks or groups beside it.
function pictureAlone(ops, OPS) {
  const plain = new Set([OPS.save, OPS.restore, OPS.transform, OPS.dependency, OPS.paintImageXObject,
    OPS.paintInlineImageXObject, OPS.beginMarkedContent, OPS.beginMarkedContentProps, OPS.endMarkedContent]);
  return ops.fnArray.every(fn => plain.has(fn));
}

// PDF.js smooths an image it draws (getImageSmoothingEnabled) when it asks to be interpolated or, at a pixel ratio of
// 1, grows by at most 4/3 both ways.
function smoothed(image, scan) {
  return Boolean(image?.interpolate) || scan.grow.every(grow => grow <= Math.fround(96 / 72));
}

// The picture as PDF.js decoded it, once its worker has sent it. A read cancelled while it waits ends there with the
// signal's AbortError: cancelling destroys the worker, so the picture never comes.
function pictureOf(page, scan, wait, signal) {
  if (scan.image) return scan.image;
  const pool = String(scan.id).startsWith("g_") ? page.commonObjs : page.objs;
  if (wait) {
    return new Promise((resolve, reject) => {
      const abort = () => { try { signal.throwIfAborted(); } catch (error) { reject(error); } };
      signal?.addEventListener("abort", abort, {once:true});
      if (signal?.aborted) abort();
      pool.get(scan.id, image => { signal?.removeEventListener("abort", abort); resolve(image); });
    });
  }
  return pool?.has(scan.id) ? pool.get(scan.id) : null;
}

// Drawing the decoded picture one pixel to one canvas pixel only to read the same pixels back costs more than reading
// the page. When the page holds nothing but the picture, its red, green and blue (and an alpha that is opaque
// throughout) are read as PDF.js decoded them; any other page, or a picture kept in another form, is drawn.
async function scanPicture(page, ops, {OPS, ImageKind}, scan, signal) {
  if (!ImageKind || !pictureAlone(ops, OPS)) return null;
  const image = await pictureOf(page, scan, true, signal);
  const channels = image?.kind === ImageKind.RGB_24BPP ? 3 : image?.kind === ImageKind.RGBA_32BPP ? 4 : 0;
  if (!channels || image.bitmap || image.width !== scan.w || image.height !== scan.h || !ArrayBuffer.isView(image.data) ||
    image.data.length !== scan.w * scan.h * channels) return null;
  for (let i = 3; channels === 4 && i < image.data.length; i += 4) if (image.data[i] !== 255) return null;
  return {data:image.data, width:scan.w, height:scan.h, channels, interpolate:image.interpolate};
}

// Chromium's sampling of a scaled image (Skia's SkBitmapProcState): a canvas pixel's centre goes back through the
// float32 inverse scale to 32.32 fixed point, less half a pixel when smoothing (the two source pixels and the second's
// weight in sixteenths) or 1/65536 when not (the nearest pixel), and each next pixel steps on by the inverse scale. A
// smoothed row starts again from its own float32 position every 127 pixels (Skia's buffer), each row from its own.
function taps(n, m, start, from, to, smooth, restart) {
  const fround = Math.fround, unit = 2 ** 32;
  const inverse = fround(1 / fround(m / n)), shift = fround(-start * inverse), step = Math.trunc(inverse * unit);
  const count = to - from, near = new Int32Array(count), far = new Int32Array(count), weight = new Uint8Array(count);
  let at = 0;
  for (let k = 0; k < count; ++k) {
    at = k % restart ? at + step : Math.trunc(fround(fround((from + k + 0.5) * inverse) + shift) * unit) - (smooth ? 2 ** 31 : 2 ** 16);
    const fixed = Math.floor(at / 65536), index = Math.floor(fixed / 65536);
    near[k] = Math.min(n - 1, Math.max(0, index));
    far[k] = smooth ? Math.min(n - 1, Math.max(0, index + 1)) : near[k];
    weight[k] = smooth ? Math.floor(fixed / 4096) & 15 : 0;
  }
  return {near, far, weight};
}

// The image drawn over `rect` of the page canvas, as the gray levels the page reader takes from a canvas: Skia's
// bilinear weights (sixteenths each way, the sum shifted down by 8) on red, green and blue, then the luminance.
// White off the image. Each source row is blended across the columns once.
function scaleScan({data, width: w, height: h, channels = 4}, {rect, smooth, width, height}) {
  const gray = new Uint8Array(width * height).fill(255);
  const left = Math.max(0, rect.x), right = Math.min(width, rect.x + rect.w);
  const top = Math.max(0, rect.y), bottom = Math.min(height, rect.y + rect.h), span = right - left;
  if (span <= 0 || bottom <= top) return {width, height, data:gray};
  const columns = taps(w, rect.w, rect.x, left, right, smooth, smooth ? 127 : Infinity);
  const rows = taps(h, rect.h, rect.y, top, bottom, smooth, 1);
  const blended = [{row:-1, sums:new Uint16Array(span * 3)}, {row:-1, sums:new Uint16Array(span * 3)}];
  const blend = (row, keep) => {
    const cached = blended.find(entry => entry.row === row);
    if (cached) return cached.sums;
    const entry = blended[0] === keep ? blended[1] : blended[0], sums = entry.sums, base = row * w * channels;
    entry.row = row;
    for (let k = 0, o = 0; k < span; ++k, o += 3) {
      const p = base + columns.near[k] * channels, q = base + columns.far[k] * channels, b = columns.weight[k], a = 16 - b;
      sums[o] = data[p] * a + data[q] * b;
      sums[o + 1] = data[p + 1] * a + data[q + 1] * b;
      sums[o + 2] = data[p + 2] * a + data[q + 2] * b;
    }
    return sums;
  };
  for (let j = 0; j < bottom - top; ++j) {
    const upper = blend(rows.near[j], null), lower = blend(rows.far[j], blended.find(entry => entry.sums === upper));
    const b = rows.weight[j], a = 16 - b, out = (top + j) * width + left;
    for (let k = 0, o = 0; k < span; ++k, o += 3) {
      gray[out + k] = (((upper[o] * a + lower[o] * b) >> 8) * 77 + ((upper[o + 1] * a + lower[o + 1] * b) >> 8) * 150 +
        ((upper[o + 2] * a + lower[o + 2] * b) >> 8) * 29) >> 8;
    }
  }
  return {width, height, data:gray};
}

async function readScan(page, options, pdfjs) {
  const natural = page.getViewport({scale:1});
  // Older Android canvas interpolation distorts bitmap notation at 216 DPI.
  const scale = Math.min(needsLegacyPdf ? 2 : 3, 2300 / Math.max(natural.width, natural.height));
  const viewport = page.getViewport({scale});
  const ops = pdfjs?.OPS ? await page.getOperatorList({annotationMode:0}) : null;
  const scan = ops ? scanImage(ops, pdfjs.OPS, viewport) : null;
  const picture = scan ? await scanPicture(page, ops, pdfjs, scan, options.signal) : null;
  options.signal?.throwIfAborted();
  // Upsampling a small image can merge a clef into the next symbol. If
  // entire staves are missing, retry once at a lower resolution. Accept
  // only a complete reading that preserves the previously heard lines.
  async function readPicture(pixels, image) {
    const first = await recognize(scaleScan(pixels, {...scan, smooth:smoothed(image, scan)}), options);
    if (!options.practice || !first.missingStaffMeasures?.length || scale <= 2.5 ||
        !scan.grow.every(v => v > 4/3)) return first;
    options.signal?.throwIfAborted();
    const reduced = scanImage(ops, pdfjs.OPS, page.getViewport({scale:2.5}));
    if (!reduced) return first;
    try {
      const next = await recognize(scaleScan(pixels, {...reduced,smooth:true}), options);
      if (next.missingStaffMeasures.length || first.bars !== next.bars || first.meter !== next.meter ||
          first.fifths !== next.fifths || first.practiceSystems.length !== next.practiceSystems.length ||
          (first.tempoWritten && (!next.tempoWritten || first.bpm !== next.bpm))) return first;
      // A missing line can hide a pickup. Compare each note at its
      // position within the printed bar, even if that first bar shrinks.
      const sameLine = (oldNotes,newNotes) => {
        if (oldNotes.length !== newNotes.length) return false;
        let bar = 0;
        return oldNotes.every((n,k) => {
          const m = newNotes[k];
          while (first.measureStarts[bar+1] <= n.onset_q) bar++;
          return n.midi === m.midi && n.dur_q === m.dur_q && n.stem === m.stem &&
            Math.abs(n.onset_q-first.measureStarts[bar]-(m.onset_q-next.measureStarts[bar])) < .001;
        });
      };
      for (const [i,system] of first.practiceSystems.entries()) {
        const after = next.practiceSystems[i];
        if (system.staves.length !== after.staves.length) return first;
        for (const [j,staff] of system.staves.entries()) {
          const notes = after.staves[j].notes;
          if (!notes.length || (staff.notes.length && !sameLine(staff.notes,notes))) return first;
        }
      }
      return next;
    } catch (error) {
      if (error.name === "AbortError") throw error;
      return first;
    }
  }
  if (picture) return await readPicture(picture, picture);
  const canvas = document.createElement("canvas");
  canvas.width = scan ? scan.w : Math.ceil(viewport.width);
  canvas.height = scan ? scan.h : Math.ceil(viewport.height);
  try {
    const ctx = canvas.getContext("2d", {willReadFrequently:true});
    if (!ctx) throw Error("This browser cannot read score pages.");
    // The image's unit square onto the whole canvas, upright: one image pixel to one canvas pixel.
    const [a, , , d, e, f] = scan ? multiply(natural.transform, scan.ctm) : [];
    const transform = scan ? [scan.w / a, 0, 0, -scan.h / d, -scan.w * e / a, scan.h + scan.h * f / d] : null;
    await page.render({canvasContext:ctx, canvas, viewport:scan ? natural : viewport, transform, background:"#fff",
      annotationMode:0}).promise;
    options.signal?.throwIfAborted();
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
    return scan ? await readPicture(pixels, pictureOf(page, scan)) : await recognize(pixels, options);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// A reprinted PDF or one edited elsewhere no longer has a matching map.
// Treat every field as untrusted even when the stale-data check matches.
function studioTiming(bytes, practice) {
  const prefix = "%PDF-1.4\n%eleMusic-score-1 ";
  const decoder = new TextDecoder("latin1");
  const head = decoder.decode(bytes.subarray(0,128));
  if (!head.startsWith(prefix)) return;
  const header = /^([0-9a-f]{8}) (\d{1,2}) (\d{1,3}) (2\/4|3\/4|4\/4|5\/4|6\/8|9\/8|12\/8) (\d{2,3}) (-?[0-7]) ([01]) (\d{1,5})\n/.exec(head.slice(prefix.length));
  if (!header) return;
  const [, tag, pageCount, barCount, meter, speed, signature, minor, count] = header;
  const pages=Number(pageCount), bars=Number(barCount), bpm=Number(speed), total=Number(count);
  if (pages<1 || pages>64 || bars<1 || bars>512 || bpm<36 || bpm>260 || total<1 || total>12000) return;
  let sum = 2166136261;
  for (let i=0;i<bytes.length;i++) {
    const value = i>=prefix.length && i<prefix.length+8 ? 48 : bytes[i];
    sum = Math.imul(sum ^ value,16777619);
  }
  if ((sum >>> 0) !== Number.parseInt(tag,16)) return;
  const [n,d] = meter.split("/").map(Number), bar=n*4/d, lengthQ=bars*bar;
  let pos=prefix.length+header[0].length;
  const tracks={}, staves=[];
  for (let i=0;i<total;i++) {
    const next = bytes.indexOf(10,pos);
    if (next<pos || next-pos>40) return;
    const row = /^%n (\d{1,2}) ([01]) (\d{2,3}) (\d{1,10}) (\d{1,10})$/.exec(decoder.decode(bytes.subarray(pos,next)));
    if (!row) return;
    const [,part,bass,midi,onset,duration] = row.map(Number);
    if (part>staves.length || part>=24 || midi<21 || midi>108 || !duration || onset+duration>lengthQ*1e6) return;
    const note = {midi, onset_q:onset/1e6, dur_q:duration/1e6, velocity:80};
    (tracks[bass ? "bass" : "lead"] ||= []).push(note);
    (staves[part] ||= {label:"Part "+(part+1), notes:[]}).notes.push(note);
    pos=next+1;
  }
  if (decoder.decode(bytes.subarray(pos,pos+7)) !== "1 0 obj") return;
  return {pages, total, score:{
    title:"Local arrangement", tracks, bpm, meter, bars, lengthQ,
    quantize:{grid:"0", strength:0, swing:50, humanize:false, legato_lead:false},
    ...(practice ? {practiceSystems:[{startQ:0,endQ:lengthQ,staves}]} : {}),
    pdfReview:{studioTiming:true, scanPages:[], missingStaffMeasures:[], rhythmMeasures:[], skippedScans:[],
      tempoWritten:true, measureStarts:Array.from({length:bars},(_,i)=>i*bar),
      signatures:[{onset_q:0, measure:1, fifths:Number(signature), mode:minor==="1"?"minor":"major"}]}
  }};
}

export async function readPdf(file, {signal, onProgress, maxNotes = 12000, forceLegacy = false, practice = false} = {}) {
  if (file.size > 32 * 1024 * 1024) throw Error("Choose a PDF of up to 32 MiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const timing = studioTiming(bytes, practice);
  const useLegacy = forceLegacy || needsLegacyPdf || Boolean(globalThis.pdfjsWorker) || hasBilevelFilter(bytes);
  const bundle = useLegacy ? "./pdfjs-legacy-5.4.624.mjs" : "./pdfjs-6.5.438.mjs";
  const worker = useLegacy ? "./pdfjs-worker-legacy-5.4.624.mjs" : "./pdfjs-worker-6.5.438.mjs";
  const pdfjs = await import(bundle);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(worker, import.meta.url).href;
  signal?.throwIfAborted();
  const task = pdfjs.getDocument({data:bytes, isEvalSupported:false, useSystemFonts:false, disableFontFace:true,
    fontExtraProperties:true, useWorkerFetch:false, useWasm:false, enableXfa:false, stopAtErrors:!useLegacy, verbosity:0,
    maxImageSize:67108864, isOffscreenCanvasSupported:false, isImageDecoderSupported:false});
  const cancel = () => { task.destroy().catch(() => {}); };
  signal?.addEventListener("abort", cancel, {once:true});
  let pageNumber = 0;
  const review = {scanPages:[], missingStaffMeasures:[], rhythmMeasures:[], measureStarts:[], skippedScans:[], signatures:[], repeats:false, lyricItems:[]};
  const result = {title:"Local arrangement", tracks:{}, bars:0, pdfReview:review};
  const options = {signal, scanQuarterTempo, practice};
  if (practice) {
    result.practiceSystems = [];
  }
  let offset = 0, count = 0;
  const vectorPages = [];
  function append(decoded, scanPage = null) {
    if (scanPage !== null) review.scanPages.push(scanPage);
    for (const m of decoded.missingStaffMeasures || []) review.missingStaffMeasures.push(result.bars + m);
    if (practice) {
      if (decoded.meter !== (result.meter || decoded.meter) ||
          (decoded.finalMeter && decoded.finalMeter !== decoded.meter)) review.mixedMeter = true;
      // A batch can comprise many engraved pages, or a single raster page.
      // Keep note time relative to the score and retain stems until the part review.
      const systems = decoded.practiceSystems;
      if (!systems?.length) {
        review.unsplit = true;
      } else {
        for (const system of systems) {
          result.practiceSystems.push({
            startQ: offset + system.startQ, endQ: offset + system.endQ,
            uncertain: Boolean(system.uncertain),
            staves: system.staves.map(staff => ({
              label: staff.label,
              notes: staff.notes.map(note => ({...note, onset_q: offset + note.onset_q}))
            }))
          });
        }
      }
    }
    if (!result.meter) {
      result.meter = decoded.meter;
      result.bpm = decoded.bpm;
      review.tempoWritten = Boolean(decoded.tempoWritten);
    }
    if (result.meter !== decoded.meter || result.bpm !== decoded.bpm || decoded.timingChanges) {
      result.timingChanges = true;
    }
    for (const m of decoded.rhythmReviewMeasures || []) review.rhythmMeasures.push(result.bars + m);
    review.repeats ||= Boolean(decoded.hasRepeats);
    for (const k of [{onset_q:0, measure:1, fifths:decoded.fifths}, ...(decoded.keyChanges || [])]) {
      if (Number.isInteger(k.fifths) && k.fifths !== review.signatures.at(-1)?.fifths) {
        review.signatures.push({onset_q:offset + k.onset_q, fifths:k.fifths,
          measure:k.measure ? result.bars + k.measure : null});
      }
    }
    if (decoded.writtenHarmony?.length) {
      const rows=result.writtenHarmony ||= [];
      for (const [tick,...chord] of decoded.writtenHarmony) rows.push([tick+Math.round(offset*480),...chord]);
    }
    for (const [role, notes] of Object.entries(decoded.tracks)) {
      const combined = result.tracks[role] ||= [];
      for (const note of notes) {
        if (++count > maxNotes) throw Error("Choose a shorter excerpt with up to " + maxNotes.toLocaleString("en-US") + " notes.");
        combined.push({...note, onset_q:note.onset_q + offset});
      }
    }
    for (const item of decoded.lyricItems || []) {
      review.lyricItems.push({...item, onset_q:item.onset_q + offset, end_q:(item.end_q ?? item.onset_q) + offset});
    }
    const [n,d] = decoded.meter.split("/").map(Number);
    for (let i=0; i<decoded.bars; i++) {
      review.measureStarts.push(offset + (decoded.measureStarts?.[i] ?? i * n * 4 / d));
    }
    offset += decoded.lengthQ ?? decoded.bars * n * 4 / d;
    result.bars += decoded.bars;
    options.previousBpm = decoded.bpm;
    options.previousMeter = decoded.finalMeter || decoded.meter;
    options.previousFifths = decoded.finalFifths ?? decoded.fifths;
  }
  async function finishEngraving(pdf) {
    if (!vectorPages.length) return;
    const batch = vectorPages.splice(0, vectorPages.length);
    let decoded;
    try {
      decoded = readNotationPages(batch, options);
    } catch (vecError) {
      // Only recognition may fall back. A size limit or cancellation during
      // append must never append the same notes a second time.
      signal?.throwIfAborted();
      if (!pdf) throw vecError;
      for (const geom of batch) {
        const fallbackPage = await pdf.getPage(geom.pageNumber);
        try {
          append(await readScan(fallbackPage, options, pdfjs), geom.pageNumber);
        } catch (scanErr) {
          signal?.throwIfAborted();
          if (scanErr.code !== "NO_STAFF") throw (practice ? scanErr : vecError);
          if (practice) review.skippedScans.push(geom.pageNumber);
        } finally {
          fallbackPage.cleanup();
        }
      }
      return;
    }
    append(decoded);
  }
  try {
    const pdf = await task.promise;
    const pages = pdf.numPages;
    if (pages > 64) throw Error("Choose a PDF excerpt with up to 64 pages.");
    if (timing?.pages === pages) {
      pageNumber = 1;
      signal?.throwIfAborted();
      if (timing.total > maxNotes) throw Error("Choose a shorter excerpt with up to " + maxNotes.toLocaleString("en-US") + " notes.");
      onProgress?.(1);
      return timing.score;
    }
    let geometrySize = 0;
    for (pageNumber = 1; pageNumber <= pages; pageNumber++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(pageNumber);
      try {
        const geometry = await extractVectorPage(page, pdfjs, {signal, practice});
        if (geometry.emptyOps && !useLegacy) {
          const retryErr = new Error("Bilevel stream requires compatibility PDF decoder.");
          retryErr.retryLegacy = true;
          throw retryErr;
        }
        geometry.pageNumber = pageNumber;
        if (geometry.hasNotation && geometry.staves.length) {
          geometrySize += geometry.glyphs.length + geometry.segments.length + geometry.curves.length + geometry.words.length;
          if (geometrySize > 500000) throw Error("This engraving is too large to read on this device. Choose a shorter excerpt.");
          vectorPages.push(geometry);
        } else {
          await finishEngraving(pdf);
          try {
            append(await readScan(page, options, pdfjs), pageNumber);
          } catch (error) {
            // Clear text front matter may contain a logo. For image-only material, tell
            // the musician which unrecognized pages were left out of the transcription.
            if (error.code !== "NO_STAFF" || geometry.staves.length) throw error;
            if (practice || geometry.hasLargeImage) review.skippedScans.push(pageNumber);
          }
        }
      } finally {
        page.cleanup();
      }
      onProgress?.(pageNumber / pages);
    }
    pageNumber = pages;
    await finishEngraving(pdf);
    if (practice) result.lengthQ = offset;
    if (!count) {
      if (/\/JPXDecode\b/.test(new TextDecoder("latin1").decode(bytes))) {
        throw Error("This PDF uses JPEG2000 page images that cannot be decoded offline. Re-save or print to standard PDF first.");
      }
      throw Error("No readable sheet music was found in this PDF.");
    }
    const fullLyrics = formatPdfLyricItems(review.lyricItems);
    if (fullLyrics) result.vocal_meta = {lyrics:fullLyrics};
    return result;
  } catch (error) {
    signal?.throwIfAborted();
    if (error.name === "PasswordException") throw Error("Choose a PDF you have permission to open without a password.");
    if (!useLegacy && (error.retryLegacy || error.name === "Jbig2Error" || /jbig2|ccitt/i.test(error.message || ""))) {
      await task.destroy().catch(() => {});
      signal?.removeEventListener("abort", cancel);
      return await readPdf(file, {signal, onProgress, maxNotes, practice, forceLegacy: true});
    }
    if (!pageNumber) {
      if (error.message === "Choose a PDF excerpt with up to 64 pages.") throw error;
      throw Error("Studio could not open this PDF. Choose a readable sheet-music PDF.");
    }
    throw Error("PDF page " + (error.pageNumber || pageNumber) + "  -  " + (error.message || "the notation could not be read."));
  } finally {
    signal?.removeEventListener("abort", cancel);
    await task.destroy();
  }
}
