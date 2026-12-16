import {recognize} from "./local-pdf-omr.mjs?v=1.3.0";
import {scanQuarterTempo} from "./local-pdf-tempo.mjs";
import {extractVectorPage} from "./local-pdf-vector.mjs?v=1.3.0";
import {formatPdfLyricItems, readNotationPages} from "./local-pdf-notation.mjs?v=1.3.0";

// Keep this choice stable: the older build itself polyfills Promise.withResolvers.
const needsLegacyPdf = typeof Promise.withResolvers !== "function";

// PDF.js 6.x moved 1-bit CCITT and JBIG2 stream decoding out to WASM modules that are not
// loaded under Studio's zero-WASM policy, whereas the bundled 5.4.624 worker decodes both in JS.
function hasBilevelFilter(bytes) {
  const text = new TextDecoder("latin1").decode(bytes);
  return /\/(?:JBIG2Decode|CCITTFaxDecode|CCF)\b/.test(text);
}

async function readScan(page, options) {
  const natural = page.getViewport({scale:1});
  // Older Android canvas interpolation distorts bitmap notation at 216 DPI.
  const scale = Math.min(needsLegacyPdf ? 2 : 3, 2300 / Math.max(natural.width, natural.height));
  const viewport = page.getViewport({scale});
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    const ctx = canvas.getContext("2d", {willReadFrequently:true});
    if (!ctx) throw Error("This browser cannot read score pages.");
    await page.render({canvasContext:ctx, canvas, viewport, background:"#fff", annotationMode:0}).promise;
    options.signal?.throwIfAborted();
    return await recognize(ctx.getImageData(0,0,canvas.width,canvas.height), options);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function readPdf(file, {signal, onProgress, maxNotes = 12000, forceLegacy = false, practice = false} = {}) {
  if (file.size > 32 * 1024 * 1024) throw Error("Choose a PDF of up to 32 MiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const useLegacy = forceLegacy || needsLegacyPdf || Boolean(globalThis.pdfjsWorker) || hasBilevelFilter(bytes);
  const bundle = useLegacy ? "./pdfjs-legacy-5.4.624.mjs" : "./pdfjs-6.5.438.mjs";
  const worker = useLegacy ? "./pdfjs-worker-legacy-5.4.624.mjs" : "./pdfjs-worker-6.5.438.mjs";
  const pdfjs = await import(bundle);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(worker, import.meta.url).href;
  signal?.throwIfAborted();
  const task = pdfjs.getDocument({data:bytes, isEvalSupported:false, useSystemFonts:false, disableFontFace:true,
    fontExtraProperties:true, useWorkerFetch:false, useWasm:false, enableXfa:false, stopAtErrors:!useLegacy, verbosity:0,
    maxImageSize:67108864, isOffscreenCanvasSupported:false});
  const cancel = () => { task.destroy().catch(() => {}); };
  signal?.addEventListener("abort", cancel, {once:true});
  let pageNumber = 0;
  const review = {rhythmMeasures:[], measureStarts:[], skippedScans:[], signatures:[], repeats:false, lyricItems:[]};
  const result = {title:"Local arrangement", tracks:{}, bars:0, pdfReview:review};
  const options = {signal, scanQuarterTempo, practice};
  if (practice) {
    result.practiceSystems = [];
    review.scanPages = [];
  }
  let offset = 0, count = 0;
  const vectorPages = [];
  function append(decoded, scanPage = null) {
    if (practice) {
      if (scanPage !== null) review.scanPages.push(scanPage);
      for (const m of decoded.missingStaffMeasures || [])
        (review.missingStaffMeasures ||= []).push(result.bars + m);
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
          append(await readScan(fallbackPage, options), geom.pageNumber);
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
            append(await readScan(page, options), pageNumber);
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
