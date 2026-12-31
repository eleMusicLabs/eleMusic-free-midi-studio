// Printed page images and SVG scores use the same on-device optical reader as scanned PDFs.
const maxBytes = 32 * 1024 * 1024;
const maxPixels = 64 * 1024 * 1024;
const photoExt = /\.(?:jpe?g|png|webp|heic|heif)$/i;
const photoType = /^image\/(?:jpeg|png|webp|hei[cf](?:-sequence)?)$/i;

const svgNS = 'http://www.w3.org/2000/svg';
const svgMime = 'image/svg+xml';
const maxSvgBytes = 8 * 1024 * 1024;
const svgDecoder = new TextDecoder('utf-8', {fatal:true});

function svgStart(head) {
  if (!head?.length) return false;
  // A file chooser may return an unnamed document with a generic XML MIME type.
  // Prefix matching only routes the file; the XML parser verifies the full root.
  if (![9, 10, 13, 32, 60, 239].includes(head[0])) return false;
  const text = new TextDecoder().decode(head.subarray(0, 16384));
  return /^\s*(?:(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg\b[^>]*>)\s*)*<(?:[\w.-]+:)?svg(?:[\s/>])/.test(text);
}

export function isScoreSvg(file, head) {
  return /\.svg$/i.test(file?.name || '') || (file?.type || '').split(';')[0].trim().toLowerCase() === svgMime || svgStart(head);
}

// Convert the static SVG to an image document. It is never inserted into the
// application DOM. Browser SVG image mode disables scripts and remote resources.
function svgPage(bytes) {
  if (bytes.byteLength > maxSvgBytes) throw Error('Choose an SVG score of up to 8 MiB.');
  let source;
  try { source = svgDecoder.decode(bytes); }
  catch { throw Error('Save the SVG score as UTF-8 and choose it again.'); }
  // Common SVG 1.1 exporters include a public doctype. Drop its declaration;
  // notation needs neither DTD subsets nor custom XML entities.
  if (/<!ENTITY\b|<!DOCTYPE[^>\[]*\[|<\?xml-stylesheet\b/i.test(source)) throw Error('Choose a self-contained static SVG score.');
  source = source.replace(/<!DOCTYPE\s+svg(?:\s+(?:PUBLIC\s+"[^"]*"\s+"[^"]*"|SYSTEM\s+"[^"]*"|PUBLIC\s+'[^']*'\s+'[^']*'|SYSTEM\s+'[^']*'))?\s*>/i, '');
  if (/<!DOCTYPE\b/i.test(source)) throw Error('Choose a self-contained static SVG score.');
  const doc = new DOMParser().parseFromString(source, svgMime);
  const root = doc.documentElement;
  if (root?.namespaceURI !== svgNS || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) {
    throw Error('Choose a well-formed SVG score.');
  }
  const elements = doc.getElementsByTagName('*');
  if (elements.length > 60000) throw Error('Choose a shorter SVG score.');
  for (const el of elements) {
    if (el.namespaceURI !== svgNS) continue; // XML metadata has no drawing behavior.
    if (/^(?:script|foreignObject|animate.*|set|discard)$/i.test(el.localName)) throw Error('Choose a static SVG score without interactive elements.');
    // Engravers such as LilyPond wrap notes in editor hyperlinks. Discard the
    // navigation target while retaining the visible child glyphs.
    if (el.localName === 'a') {
      el.removeAttribute('href');
      el.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
    }
    for (const attr of el.attributes) {
      const value = attr.value.trim();
      if (/^on/i.test(attr.localName) || (attr.namespaceURI === 'http://www.w3.org/XML/1998/namespace' && attr.localName === 'base')) {
        throw Error('Choose a self-contained static SVG score.');
      }
      if (attr.localName === 'href' && !value.startsWith('#') &&
          !(el.localName === 'image' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(value))) {
        throw Error('Choose a self-contained SVG with its notation and fonts in the file.');
      }
      if (attr.localName === 'style' || /url\(/i.test(value)) checkSvgStyle(value);
    }
    if (el.localName === 'style') checkSvgStyle(el.textContent || '');
  }
  const rawBox = root.getAttribute('viewBox');
  const box = rawBox?.trim().split(/[\s,]+/).map(Number);
  if (rawBox !== null && (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0)) throw Error('The SVG needs a valid page viewBox.');
  const length = name => {
    const value = root.getAttribute(name)?.trim();
    if (!value || value === 'auto' || value.endsWith('%')) return null;
    const match = /^([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|in|cm|mm|q)?$/i.exec(value);
    if (!match || !Number.isFinite(Number(match[1])) || Number(match[1]) <= 0) throw Error('The SVG needs a positive page size.');
    return Number(match[1]) * ({px:1, pt:4/3, pc:16, in:96, cm:96/2.54, mm:96/25.4, q:96/101.6}[(match[2] || 'px').toLowerCase()]);
  };
  let width = length('width'), height = length('height');
  if (box) {
    width ??= height ? height * box[2] / box[3] : box[2];
    height ??= width * box[3] / box[2];
  }
  if (!width || !height) throw Error('The SVG needs a page size or viewBox.');
  // Preserve the coordinate system when replacing physical units with a bounded
  // raster viewport. Rendering at up to three pixels per CSS pixel preserves stems, dots and flags.
  if (!box) root.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  const scale = Math.min(3, 2300 / Math.max(width, height));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  if (!Number.isFinite(w) || !Number.isFinite(h) || Math.min(w, h) < 16) throw Error('Crop the SVG to a readable printed page.');
  root.setAttribute('width', String(w));
  root.setAttribute('height', String(h));
  return new Blob([new XMLSerializer().serializeToString(root)], {type:svgMime});
}

function checkSvgStyle(value) {
  if (/@import\b/i.test(value)) throw Error('Choose a self-contained SVG score.');
  for (const match of value.matchAll(/url\(\s*['"]?([^)'"]*)/gi)) {
    if (!match[1].trim().startsWith('#') && !/^data:(?:font\/|application\/(?:font-|x-font-))[^;,]+;base64,/i.test(match[1])) {
      throw Error('Choose a self-contained SVG with its notation and fonts in the file.');
    }
  }
}

function photoMime(bytes) {
  if (!bytes || bytes.length < 12) return '';
  const prefix = String.fromCharCode(...bytes.subarray(0, 12));
  if (prefix.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (prefix.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (prefix.startsWith('RIFF') && prefix.endsWith('WEBP')) return 'image/webp';
  if (prefix.slice(4, 8) === 'ftyp') {
    const boxSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
    for (let i = 8; i + 4 <= Math.min(bytes.length, boxSize); i += 4) {
      if (i === 12) continue; // minor version
      if (/^(?:hei[cx]|hev[cx]|mif1|msf1)$/.test(String.fromCharCode(...bytes.subarray(i, i + 4)))) return 'image/heif';
    }
  }
  return '';
}

export function isScorePhoto(file, head) {
  return isScoreSvg(file, head) || photoExt.test(file?.name || '') || photoType.test(file?.type || '') || Boolean(photoMime(head));
}

function checkDimensions(width, height) {
  if (!width || !height || width * height > maxPixels) {
    throw Error('Choose a smaller photo, up to 64 megapixels. Crop to the printed page and try again.');
  }
}

// Read declared dimensions before asking the browser to allocate pixels. The JPEG
// frame may follow EXIF or other metadata. All reads are bounded by the file.
function checkHeader(bytes, mime) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png' && bytes.length >= 24) checkDimensions(data.getUint32(16), data.getUint32(20));
  if (mime === 'image/webp' && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.subarray(12, 16));
    if (chunk === 'VP8X') {
      const uint24 = i => bytes[i] + 256 * bytes[i+1] + 65536 * bytes[i+2];
      checkDimensions(1 + uint24(24), 1 + uint24(27));
    } else if (chunk === 'VP8 ') {
      checkDimensions(data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff);
    } else if (chunk === 'VP8L') {
      const size = data.getUint32(21, true);
      checkDimensions(1 + (size & 0x3fff), 1 + ((size >>> 14) & 0x3fff));
    }
  }
  if (mime === 'image/jpeg') {
    for (let i = 2; i + 7 < bytes.length && bytes[i] === 0xff;) {
      while (bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (marker === 0xda || marker === 0xd9 || i + 7 > bytes.length) break;
      const length = data.getUint16(i);
      if (length < 2) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        checkDimensions(data.getUint16(i + 5), data.getUint16(i + 3));
        break;
      }
      i += length;
    }
  }
}

// Some embedded browsers can display HEIC through the system image decoder but
// cannot create an ImageBitmap from it. A data URL also works under Studio's CSP.
async function decodePhoto(blob, signal) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      signal?.throwIfAborted();
    }
  }
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  signal?.throwIfAborted();
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Estimate paper brightness across the page. Interpolating the local backgrounds
// removes camera shadows without softening the narrow staff and notehead edges.
function levelPaper(image) {
  const {data, width, height} = image;
  const tile = 48;
  const cols = Math.ceil(width / tile), rows = Math.ceil(height / tile);
  const paper = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const histogram = new Uint16Array(256);
      let samples = 0;
      for (let y = row * tile; y < Math.min(height, (row + 1) * tile); y += 3) {
        for (let x = col * tile; x < Math.min(width, (col + 1) * tile); x += 3) {
          const i = (y * width + x) * 4;
          histogram[(77 * data[i] + 150 * data[i+1] + 29 * data[i+2]) >> 8]++;
          samples++;
        }
      }
      let light = 255, sum = histogram[255];
      while (light > 0 && sum < samples * 0.15) sum += histogram[--light];
      paper[row * cols + col] = Math.max(40, light);
    }
  }
  for (let y = 0; y < height; y++) {
    const gy = Math.max(0, Math.min(rows - 1, (y + 0.5) / tile - 0.5));
    const top = Math.floor(gy) * cols, bottom = Math.min(top + cols, (rows - 1) * cols);
    const dy = gy % 1;
    for (let x = 0; x < width; x++) {
      const gx = Math.max(0, Math.min(cols - 1, (x + 0.5) / tile - 0.5));
      const left = Math.floor(gx), right = Math.min(left + 1, cols - 1), dx = gx % 1;
      const a = paper[top + left] * (1 - dx) + paper[top + right] * dx;
      const b = paper[bottom + left] * (1 - dx) + paper[bottom + right] * dx;
      const i = (y * width + x) * 4;
      const luminance = (77 * data[i] + 150 * data[i+1] + 29 * data[i+2]) >> 8;
      data[i] = data[i+1] = data[i+2] = 255 * luminance / (a * (1 - dy) + b * dy);
    }
  }
}

function staffTilt({data, width, height}) {
  // Project sampled ink columns onto rows. Parallel staff lines create a sharp
  // peak when their slope is removed. Keep upright pages pixel-for-pixel aligned.
  const columns = [];
  const step = Math.max(2, Math.floor(width / 96));
  for (let x = step; x < width - step; x += step) {
    const ink = [];
    for (let y = 0; y < height; y++) {
      if (data[(y * width + x) * 4] < 150) ink.push(y);
    }
    columns.push({x:x - width / 2, ink});
  }
  const margin = Math.ceil(width * 0.12);
  const hist = new Uint16Array(height + 2 * margin + 1);
  function alignment(degrees) {
    hist.fill(0);
    const slope = Math.tan(degrees * Math.PI / 180);
    for (const {x, ink} of columns) {
      const offset = margin - Math.round(x * slope);
      for (const y of ink) hist[y + offset]++;
    }
    let score = 0;
    for (let y = 2; y < hist.length; y++) score += (hist[y] - hist[y-2]) ** 2;
    return score;
  }
  const upright = alignment(0);
  let best = upright, tilt = 0;
  function test(angle) {
    const score = alignment(angle);
    if (score > best) { best = score; tilt = angle; }
  }
  for (let i = -40; i <= 40; i++) test(i / 4);
  const coarse = tilt;
  for (let i = -12; i <= 12; i++) test(coarse + i / 50);
  return Math.abs(tilt) >= 0.07 && best > upright * 1.12 ? tilt * Math.PI / 180 : 0;
}

function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b-c) + d-a)));
}

function deskew(pixels, angle, phaseX, phaseY, brighten) {
  // Deskew before binarization. Cubic interpolation preserves narrow accidentals
  // more consistently than browser-specific canvas rotation and smoothing.
  const {width:w, height:h, data} = pixels;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const width = Math.ceil(w*cos + h*Math.abs(sin)) + phaseX;
  const height = Math.ceil(h*cos + w*Math.abs(sin)) + phaseY;
  const gray = new Uint8ClampedArray(width * height).fill(255);
  const stride = w * 4;
  const sampleRow = (i, t) => cubic(data[i], data[i+4], data[i+8], data[i+12], t);
  for (let y = 0; y < height; y++) {
    const dy = y - (height - 1) / 2;
    let sx = (w - 1) / 2 - cos*(width - 1)/2 - sin*dy;
    let sy = (h - 1) / 2 - sin*(width - 1)/2 + cos*dy;
    for (let x = 0; x < width; x++, sx += cos, sy += sin) {
      if (sx < 1 || sx >= w-2 || sy < 1 || sy >= h-2) continue;
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix;
      const i = ((iy - 1)*w + ix - 1) * 4;
      gray[y*width+x] = cubic(sampleRow(i, fx), sampleRow(i + stride, fx),
        sampleRow(i + 2*stride, fx), sampleRow(i + 3*stride, fx), sy-iy);
    }
  }
  if (brighten) {
    // A lighter exposure separates antialiased beams and accidentals that touch after rotation.
    const levels = Uint8Array.from({length:256}, (_, i) => Math.round(255 * (i / 255) ** (2 / 3)));
    for (let i = 0; i < gray.length; i++) gray[i] = levels[gray[i]];
  }
  return {width, height, data:gray};
}

export async function recognizePhoto(pixels, signal) {
  const {recognize} = await import('./local-pdf-omr.mjs?v=1.3.2');
  const {scanQuarterTempo} = await import('./local-pdf-tempo.mjs?v=1.3.2');
  levelPaper(pixels);
  const angle = staffTilt(pixels);
  if (!angle) return recognize(pixels, {signal, scanQuarterTempo});

  // Rotating a low-resolution staff by half a pixel can join or split a natural
  // sign. Check independent sampling grids before choosing the transcription.
  const readings = new Map();
  let firstError;
  for (const [x, y, brighten] of [[1, 0, false], [0, 0, false], [0, 1, true]]) {
    signal?.throwIfAborted();
    try {
      const result = await recognize(deskew(pixels, angle, x, y, brighten), {signal, scanQuarterTempo});
      const key = JSON.stringify([result.meter, result.keyChanges, result.tracks, result.measureStarts]);
      if (readings.has(key)) return result;
      readings.set(key, result);
    } catch (error) {
      signal?.throwIfAborted();
      firstError ??= error;
    }
  }
  if (!readings.size) throw firstError;
  const result = readings.values().next().value;
  result.rhythmReviewMeasures = Array.from({length:result.bars}, (_, i) => i + 1);
  return result;
}

export async function readPhoto(file, {signal, onProgress, maxNotes = 12000} = {}) {
  signal?.throwIfAborted();
  if (!file.size || file.size > maxBytes) throw Error('Choose a nonempty score photo of up to 32 MiB.');
  if (isScoreSvg(file) && file.size > maxSvgBytes) throw Error('Choose an SVG score of up to 8 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  const mime = photoMime(bytes) || (isScoreSvg(file, bytes) ? svgMime : '');
  if (!mime) throw Error('Choose a JPEG, PNG, WebP, HEIC or SVG file of the printed score.');
  checkHeader(bytes, mime);
  const blob = mime === svgMime ? svgPage(bytes) : file.slice(0, file.size, mime);
  let image;
  const canvas = document.createElement('canvas');
  try {
    try {
      image = await decodePhoto(blob, signal);
    } catch {
      signal?.throwIfAborted();
      if (mime === 'image/heif') throw Error('This device could not open the HEIC photo. Export the page as JPEG or PNG and choose it again.');
      throw Error('This photo could not be opened. Choose a readable photo of the printed score.');
    }
    signal?.throwIfAborted();
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    checkDimensions(width, height);
    // Browser image decoding honors the camera orientation. Match scanned PDF working resolution.
    const scale = Math.min(1, 2300 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    if (!ctx) throw Error('This device cannot read score photos.');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    onProgress?.(0.25);
    let decoded;
    try {
      decoded = await recognizePhoto(ctx.getImageData(0, 0, canvas.width, canvas.height), signal);
    } catch (error) {
      if (error.code === 'NO_STAFF') {
        throw Error('No readable staff lines were found. Crop to one printed page and photograph it straight on in even light.');
      }
      throw error;
    }
    signal?.throwIfAborted();
    const count = Object.values(decoded.tracks).reduce((n, track) => n + track.length, 0);
    if (count > maxNotes) throw Error('Choose a shorter excerpt with up to ' + maxNotes.toLocaleString('en-US') + ' notes.');
    onProgress?.(1);
    return {title:'Local arrangement', sourceFormat:'image', bpm:decoded.bpm, meter:decoded.meter,
      bars:decoded.bars, tracks:decoded.tracks, pdfReview:{rhythmMeasures:decoded.rhythmReviewMeasures || [],
        measureStarts:decoded.measureStarts, skippedScans:[], signatures:decoded.keyChanges || [],
        repeats:Boolean(decoded.hasRepeats), tempoWritten:Boolean(decoded.tempoWritten), lyricItems:[]}};
  } finally {
    canvas.width = canvas.height = 0;
    image?.close?.();
    image?.removeAttribute?.('src');
  }
}
