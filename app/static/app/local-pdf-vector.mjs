// Decode the same operator list that PDF.js paints. Page coordinates are in points,
// including the page's crop box and rotation, with y increasing downwards.
import {doremi, gonville20, museScore20, smufl, sonata, stampGlyphs} from './local-pdf-symbols.mjs';
import {glyphs as scanShapes} from './local-pdf-scan-glyphs.mjs';

const identity = [1, 0, 0, 1, 0, 0];
const maxElements = 80000;
const maxOperators = 400000;
const complexityError = () => Error('This score page contains too many drawing operations to read on this device.');

function point(m, x, y) {
  return [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]];
}

function compose(m, n) {
  const [a,b,c,d,e,f] = n;
  return [m[0]*a+m[2]*b, m[1]*a+m[3]*b, m[0]*c+m[2]*d, m[1]*c+m[3]*d, ...point(m,e,f)];
}

function staffLines(segments) {
  const horizontal = segments.filter(s =>
    !s.beam && !s.dashed && s.width <= 2 && Math.abs(s.y1-s.y2) <= 0.15 && s.x2-s.x1 >= 12
  ).sort((a,b) => a.y1-b.y1 || a.x1-b.x1);
  const rows = [];
  for (const s of horizontal) {
    if (!rows.length || Math.abs(rows.at(-1)[0].y1 - s.y1) > 0.16) rows.push([]);
    rows.at(-1).push(s);
  }
  const extents = [];
  for (const row of rows) {
    let line;
    for (const s of row.sort((a,b) => a.x1-b.x1)) {
      if (line && s.x1 <= line.right + 3) {
        line.right = Math.max(line.right, s.x2);
      } else {
        line = {left:s.x1, right:s.x2, y:s.y1};
        extents.push(line);
      }
    }
  }
  const clusters = [];
  for (const line of extents) {
    if (line.right-line.left < 22) continue;
    const existing = clusters.find(group => Math.abs(group[0].left-line.left)<2 && Math.abs(group[0].right-line.right)<2);
    if (existing) existing.push(line);
    else {
      if (clusters.length >= 1024) throw complexityError();
      clusters.push([line]);
    }
  }
  const staves = [];
  for (const group of clusters) {
    for (let i = 0; i+4 < group.length; i++) {
      const lines = group.slice(i,i+5);
      const gap = (lines[4].y-lines[0].y)/4;
      if (gap < 1.15 || gap > 18 || lines.some((l,j) => Math.abs(l.y-lines[0].y-gap*j)>0.14*gap)) continue;
      // A sixth evenly spaced line is tablature. Treating it as pitched staff notation changes every pitch.
      if (i+5 < group.length && Math.abs(group[i+5].y-lines[4].y-gap) < 0.14*gap) {
        while (i+1 < group.length && Math.abs(group[i+1].y-group[i].y-gap) < 0.14*gap) i++;
        continue;
      }
      staves.push({top:lines[0].y, bottom:lines[4].y, left:lines[0].left, right:lines[0].right, gap});
      i += 4;
    }
  }
  return staves.sort((a,b) => a.top-b.top || a.left-b.left);
}

function appendSegment(segments, a, b, width, beam, dashed) {
  if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) [a,b] = [b,a];
  if (![...a,...b,width].every(Number.isFinite)) return;
  if (segments.length >= maxElements) throw complexityError();
  segments.push({x1:a[0], y1:a[1], x2:b[0], y2:b[1], width, beam, dashed});
}

function quadCenterLine(pts) {
  const p = pts.slice();
  while (p.length > 1 && Math.hypot(p.at(-1)[0]-p[0][0],p.at(-1)[1]-p[0][1]) < .03) p.pop();
  if (p.length !== 4) return null;
  // A stem, barline or beam may be a filled rectangle or a slanted parallelogram.
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  if (dist(p[0],p[1]) > dist(p[1],p[2])) p.push(p.shift());
  const side = dist(p[0],p[1]), other = dist(p[2],p[3]);
  if (Math.abs(side-other) > .22*Math.max(side,other) || dist(p[1],p[2]) < 1.8*side || side < .03 || side > 12) return null;
  const mid = (a,b) => [(a[0]+b[0])/2,(a[1]+b[1])/2];
  return [mid(p[0],p[1]),mid(p[2],p[3]),(side+other)/2];
}

function pathSegments(target, curves, packed, state, stroke, fill) {
  if (!packed || (!stroke && !fill)) return;
  if (packed.length > 1000000) throw complexityError();
  const width = Math.abs(state.lineWidth) * Math.sqrt(Math.abs(state.ctm[0]*state.ctm[3]-state.ctm[1]*state.ctm[2]));
  let pts = [], controls = [];
  const finish = () => {
    if (controls.length && pts.length > 1) {
      // A filled slur/tie is a thin curved lens. Its two tips are the outermost
      // on-curve points. Control points bound the arc but are never endpoints.
      let left=pts[0], right=left, top=left[1], bottom=top;
      for (const p of pts) {
        if (p[0]<left[0]) left=p;
        if (p[0]>right[0]) right=p;
      }
      for (const p of [...pts,...controls]) { top=Math.min(top,p[1]); bottom=Math.max(bottom,p[1]); }
      const span = right[0]-left[0], height=bottom-top;
      if (span>=3 && height>=.4 && height<Math.min(45,.8*span) && Math.abs(left[1]-right[1])<.6*span) {
        if (curves.length>=maxElements) throw complexityError();
        curves.push({x1:left[0],y1:left[1],x2:right[0],y2:right[1],height,top,bottom});
      }
    }
    if (!controls.length && fill) {
      const line = quadCenterLine(pts);
      if (line) {
        const [a,b,w] = line;
        const beam = w > 1.1 && Math.abs(b[1]-a[1]) < .7*Math.abs(b[0]-a[0]);
        appendSegment(target,a,b,w,beam,false);
      }
    }
    if (!controls.length && stroke) {
      for (let j=1; j<pts.length; ++j) appendSegment(target,pts[j-1],pts[j],width,false,state.dashed);
    }
    pts = [];
    controls = [];
  };
  // The packed DrawOPS format is shared by the bundled PDF.js 5 and 6 renderers.
  for (let i=0; i<packed.length;) {
    switch (packed[i++]) {
      case 0: finish(); pts.push(point(state.ctm, packed[i++],packed[i++])); break;
      case 1: pts.push(point(state.ctm, packed[i++],packed[i++])); break;
      case 2: controls.push(point(state.ctm,packed[i++],packed[i++]));
        controls.push(point(state.ctm,packed[i++],packed[i++])); pts.push(point(state.ctm,packed[i++],packed[i++])); break;
      case 3: controls.push(point(state.ctm,packed[i++],packed[i++]));
        pts.push(point(state.ctm,packed[i++],packed[i++])); break;
      case 4: if (pts.length) pts.push(pts[0]); finish(); break;
      default: return;
    }
  }
  finish();
}

// LilyPond subsets assign new character codes per font. The embedded PostScript
// glyph names are stable, including when two sizes use different encodings.
const lilyNames = new Map(Object.entries({
  'clefs.G':'gClef','clefs.F':'fClef','clefs.C':'cClef','dots.dot':'augmentationDot',
  'timesig.C44':'timeSigCommon','timesig.C22':'timeSigCutCommon',
  'noteheads.s0':'noteheadWhole','noteheads.s1':'noteheadHalf','noteheads.s2':'noteheadBlack',
  'accidentals.sharp':'accidentalSharp','accidentals.flat':'accidentalFlat',
  'accidentals.natural':'accidentalNatural','accidentals.doublesharp':'accidentalDoubleSharp',
  'accidentals.flatflat':'accidentalDoubleFlat',
  ...Object.fromEntries(['Whole','Half','Quarter','8th','16th','32nd','64th'].map((s,i)=>['rests.'+i,'rest'+s])),
  ...Object.fromEntries(['8th','16th','32nd','64th'].flatMap((s,i)=>
    [['flags.u'+(i+3),'flag'+s+'Up'],['flags.d'+(i+3),'flag'+s+'Down']])),
}));

function musicFamily(fontName) {
  if (/doremi/i.test(fontName)) return doremi;
  if (/mscore[- ]?20/i.test(fontName)) return museScore20;
  if (/gonville[- ]?20/i.test(fontName)) return gonville20;
  if (/bravura|leland|petaluma|gonville|musejazz|emmentaler|finale(maestro|ash|broadway|engraver|jazz|legacy)|sebastian|norfolk|pori|gutenberg1939|leipzig|chaconne|improviso/i.test(fontName)) return smufl;
  if (/petrucci|(^|[+ -])(maestro|sonata|opus|helsinki|inkpen2?|reprise|engraver(fontset|text)?|broadwaycopyist|jazz|kousaku|fughetta|susato)\b/i.test(fontName)) return sonata;
  return null;
}

function isWhiteColor(args) {
  if (!args?.length) return false;
  if (typeof args[0] === 'string') return /^#(?:fff|ffffff)$/i.test(args[0]) || args[0] === 'rgb(255,255,255)';
  if (args.length >= 3 && typeof args[0] === 'number') {
    return (args[0] >= 250 && args[1] >= 250 && args[2] >= 250) ||
      (args[0] >= 0.98 && args[0] <= 1 && args[1] >= 0.98 && args[2] >= 0.98);
  }
  return false;
}

function showGlyphs(state, string, glyphs) {
  const m = compose(state.ctm, state.text);
  const fs = state.fontSize;
  const displaySize = Math.abs(fs)*Math.hypot(m[2],m[3]);
  const family = state.family;
  for (const g of string) {
    if (typeof g === 'number') {
      state.x -= g * fs / 1000 * state.hScale;
      continue;
    }
    let label, anchorX = g.width / 2000, anchorY = 0;
    if (family?.lilyEncoding) {
      const name = family.lilyEncoding.get?.(g.originalCharCode) ?? family.lilyEncoding[g.originalCharCode];
      label = lilyNames.get(name);
      // Emmentaler uses plain digits on the middle and bottom staff lines
      // for numeric meters. Center them one staff space above the baseline
      // so meterAt can require a stacked pair before the first note.
      if (family.practice && !name && /^[0-9]$/.test(g.unicode)) {
        label = 'timeSig' + g.unicode;
        anchorY = -.25;
      }
      if (label?.startsWith('flag')) anchorX = 0;
      if (!label && typeof name === 'string' && /^(?:noteheads|rests|flags|clefs|accidentals)\./.test(name)) family.unsupported = true;
    } else if (family === doremi) {
      const entry = doremi.get(g.originalCharCode);
      if (entry) [label,anchorX,anchorY] = entry;
    } else if (family === sonata) {
      const cp = g.unicode?.codePointAt(0);
      if (cp >= 0xE000 && cp <= 0xF3FF && smufl.has(cp)) {
        label = smufl.get(cp);
      } else {
        const orig = Number.isInteger(g.originalCharCode) ? (g.originalCharCode & 0xFF) : -1;
        const symCp = cp >= 0xF000 && cp <= 0xF0FF ? (cp & 0xFF) : cp;
        label = sonata.get(orig) || sonata.get(symCp);
      }
      if (label?.startsWith('flag')) anchorX = 0;
    } else {
      const cp = g.unicode?.codePointAt(0);
      // A non-music font may legitimately use arbitrary private-use codepoints.
      // Standard Unicode musical characters have a meaning independent of the font.
      label = (family || (cp>=0x1D100 && cp<=0x1D1FF ? smufl : null))?.get(cp);
      if (!label && family === smufl && cp != null && cp < 0xE000) {
        const orig = Number.isInteger(g.originalCharCode) ? (g.originalCharCode & 0xFF) : -1;
        label = sonata.get(orig) || sonata.get(cp);
      }
      if (label?.startsWith('flag')) anchorX = 0;
    }
    if (label && state.renderMode !== 3 && state.fillAlpha > 0) {
      const [x,y] = point(m, state.x + anchorX*fs*state.hScale, state.lineY + state.rise-anchorY*fs);
      if (Number.isFinite(x) && Number.isFinite(y) && displaySize > 0) {
        if (glyphs.length >= maxElements) throw complexityError();
        glyphs.push({label,x,y,...(family?.lilyEncoding ? {lily:true} : {}),fs:displaySize, emPerGap:family===doremi ? 440/90 : 4});
      }
    }
    state.x += (g.width * fs / 1000 + state.charSpace + (g.isSpace ? state.wordSpace : 0))*state.hScale;
  }
}

function stampShapeFit(mask, name) {
  const shape = scanShapes[name];
  if (!shape) return 0;
  const {cropW: width, cropH: height, cropBits} = mask;
  let overlap = 0, source = 0, reference = 0;
  for (let y = 0; y < height; ++y) {
    const row = shape.rows[Math.min(shape.rows.length - 1, Math.floor(((y + 0.5) * shape.rows.length) / height))];
    for (let x = 0; x < width; ++x) {
      const col = Math.min(17, Math.floor(((x + 0.5) * 18) / width));
      const expected = (row >> col) & 1;
      const actual = cropBits[y * width + x];
      overlap += actual & expected;
      source += actual;
      reference += expected;
    }
  }
  return (2 * overlap) / Math.max(1, source + reference);
}

function classifyUnknownStamp(mask, inkX0, inkY0, inkW, inkH, staff) {
  const g = staff.gap;
  if (inkX0 <= staff.left + 1.2 * g && inkW < 4.5 * g && inkH > 7 * g) {
    return {label: 'brace', x: inkX0 + inkW / 2, y: inkY0 + inkH / 2, size: 'normal'};
  }
  const wg = inkW / g, hg = inkH / g;
  if (wg < 0.22 || wg > 4.2 || hg < 0.22 || hg > 9.5) return null;
  if (wg >= 0.28 && wg <= 0.62 && hg >= 0.28 && hg <= 0.65 && mask.fillRatio > 0.55) {
    return {label: 'augmentationDot', x: inkX0 + inkW / 2, y: inkY0 + inkH / 2, size: wg < 0.4 ? 'cue' : 'normal'};
  }
  if (wg >= 0.95 && wg <= 1.45 && hg >= 0.38 && hg <= 0.68 && mask.fillRatio > 0.8) {
    const onLine1 = Math.abs((inkY0 - staff.top) / g - 1) <= 0.28;
    const onLine2 = Math.abs((inkY0 + inkH - staff.top) / g - 2) <= 0.28;
    if (onLine1) return {label: 'restWhole', x: inkX0 + inkW / 2, y: inkY0 + inkH / 2, size: 'normal'};
    if (onLine2) return {label: 'restHalf', x: inkX0 + inkW / 2, y: inkY0 + inkH / 2, size: 'normal'};
  }
  const candidates = [
    ['treble', 'gClef', 0.5, 0.651, 0.58],
    ['bass', 'fClef', 0.5, 0.303, 0.56],
    ['cClef', 'cClef', 0.5, 0.5, 0.6],
    ['black', 'noteheadBlack', 0.5, 0.5, 0.72],
    ['half', 'noteheadHalf', 0.5, 0.5, 0.68],
    ['whole', 'noteheadWhole', 0.5, 0.5, 0.68],
    ['sharp', 'accidentalSharp', 0.5, 0.5, 0.6],
    ['flat', 'accidentalFlat', 0.5, 0.756, 0.6],
    ['natural', 'accidentalNatural', 0.5, 0.5, 0.6],
    ['quarterRest', 'restQuarter', 0.5, 0.5, 0.6],
    ['eighthRest', 'rest8th', 0.5, 0.5, 0.6],
    ['sixteenthRest', 'rest16th', 0.5, 0.5, 0.6],
    ['common', 'timeSigCommon', 0.5, 0.5, 0.68],
    ['cut', 'timeSigCutCommon', 0.5, 0.5, 0.68],
  ];
  for (let d = 1; d <= 9; ++d) candidates.push(['digit' + d, 'timeSig' + d, 0.5, 0.5, 0.64]);
  let best = null;
  for (const [shapeName, label, rx, ry, minScore] of candidates) {
    const shape = scanShapes[shapeName];
    if (!shape) continue;
    for (const scale of [1, 0.68]) {
      const err = Math.abs(Math.log(wg / (shape.width * scale))) + Math.abs(Math.log(hg / (shape.height * scale)));
      if (err > 0.75) continue;
      const score = stampShapeFit(mask, shapeName) - 0.18 * err;
      if (score >= minScore && (!best || score > best.score)) {
        best = {label, x: inkX0 + rx * inkW, y: inkY0 + ry * inkH, size: scale < 1 ? 'cue' : 'normal', score};
      }
    }
  }
  return best;
}

// Studio's PDF recorder paints Bravura as filled outlines, not text. Compare
// the actual drawing commands with the bundled renderer, including every
// control point. A bounding box alone cannot distinguish a rest from a note.
function studioTemplates(VF) {
  const templates = new Map();
  let path = [], x, y;
  const ctx = {
    beginPath() { path = []; },
    moveTo(a,b) { x=a; y=b; path.push(0,x,y); },
    lineTo(a,b) { x=a; y=b; path.push(1,x,y); },
    bezierCurveTo(a,b,c,d,e,f) { x=e; y=f; path.push(2,a,b,c,d,x,y); },
    quadraticCurveTo(a,b,c,d) {
      this.bezierCurveTo((x+2*a)/3, (y+2*b)/3, (c+2*a)/3, (d+2*b)/3, c,d);
    },
    fill() {}, stroke() {}, save() {}, restore() {}, setLineWidth() {}, setFont() {}
  };
  function add(label) {
    if (!templates.has(path.length)) templates.set(path.length, []);
    templates.get(path.length).push({label, path});
  }
  const labels = ['gClef','fClef','noteheadBlack','noteheadWhole','noteheadHalf',
    'accidentalSharp','accidentalNatural','accidentalFlat','restWhole','restHalf','restQuarter',
    'rest8th','rest16th','flag8thUp','flag8thDown','flag16thUp','flag16thDown',
    ...Array.from({length:10}, (_,i) => 'timeSig' + i)];
  for (const label of labels) {
    VF.Glyph.renderGlyph(ctx, 0, 0, VF.NOTATION_FONT_SCALE, label);
    add(label);
  }
  // These marks are drawn directly rather than taken from the music font.
  for (const [label,r] of [['augmentationDot',2], ['metNoteQuarterUp',3.3], ['metAugmentationDot',1.3]]) {
    const k = 0.55228475*r;
    path = [0,r,0, 2,r,k,k,r,0,r, 2,-k,r,-r,k,-r,0, 2,-r,-k,-k,-r,0,-r, 2,k,-r,r,-k,r,0];
    add(label);
  }
  const connector = new VF.StaveConnector(new VF.Stave(0,0,100), new VF.Stave(0,94,100));
  connector.setType(VF.StaveConnector.type.BRACE).setContext(ctx).draw();
  add('brace');
  return templates;
}

function matchStudioPath(packed, {label, path}, scale, height) {
  const left = packed[1] - path[1]*scale, top = height - packed[2] - path[2]*scale;
  let min = Infinity, max = -Infinity, low = Infinity, high = -Infinity;
  for (let i=0; i<path.length;) {
    const op = path[i];
    if (packed[i++] !== op) return null;
    for (let n=op===2 ? 3 : 1; n>0; --n) {
      const x=packed[i], y=height-packed[i+1];
      // PDF coordinates are rounded to hundredths of a point.
      if (!Number.isFinite(x+y) || Math.abs(x-left-path[i]*scale) > .04 ||
          Math.abs(y-top-path[i+1]*scale) > .04) return null;
      min=Math.min(min,x); max=Math.max(max,x);
      low=Math.min(low,y); high=Math.max(high,y);
      i+=2;
    }
  }
  return {label, x:label.startsWith('flag') ? left : (min+max)/2,
    y:label==='brace' ? (low+high)/2 : top, size:'normal'};
}

function studioOutlines(paths, staves, viewport) {
  const VF = globalThis.Vex?.Flow;
  if (!VF || !staves.length || staves.length>10 || staves.length%2) return [];
  const gap = staves[0].gap, result = [];
  if (staves.some(st=>Math.abs(st.gap-gap)>.01)) return [];
  let templates;
  try { templates = studioTemplates(VF); }
  catch { return []; } // Another VexFlow build may use different glyphs.
  for (const p of paths) {
    if (!p?.length) return [];
    // Filled rectangles are stems and bar lines, already handled by pathSegments.
    if (p.length===13 && p[0]===0 && p[3]===1 && p[6]===1 && p[9]===1 && p[12]===4 &&
        p[1]===p[10] && p[2]===p[5] && p[4]===p[7] && p[8]===p[11]) continue;
    let glyph;
    for (const template of templates.get(p.length) || []) {
      glyph=matchStudioPath(p,template,gap/10,viewport.height);
      if (glyph) break;
    }
    // Never pass a partial set of symbols to the notation reader.
    if (!glyph) return [];
    result.push(glyph);
  }
  if (!result.some(g=>g.label.startsWith('notehead')) ||
      !staves.every((st,i)=>result.some(g=>g.label===(i%2?'fClef':'gClef') &&
        g.x>=st.left && g.x<=st.left+4*gap && g.y>=st.top && g.y<=st.bottom))) return [];
  return result;
}

export async function extractVectorPage(page, pdfjs, {signal,practice=false}={}) {
  signal?.throwIfAborted();
  const viewport = page.getViewport({scale:1});
  const [ops,text] = await Promise.all([page.getOperatorList({annotationMode:0}), page.getTextContent({disableNormalization:true})]);
  signal?.throwIfAborted();
  if (ops.fnArray.length > maxOperators) throw complexityError();
  const O = pdfjs.OPS, fontFamilies = new Map(), glyphs = [], segments = [], curves = [], stack = [];
  // Other SMuFL-compliant fonts may ship under arbitrary or subset names. Require both
  // a canonical clef and a head in the same font before interpreting private-use symbols.
  const signatures = new Map();
  for (const item of text.items) {
    if (!item.str || signatures.get(item.fontName) === 3) continue;
    let flags = signatures.get(item.fontName) || 0;
    for (const c of item.str) {
      const label = smufl.get(c.codePointAt(0));
      if (label?.endsWith('Clef')) flags |= 1;
      if (label?.startsWith('notehead')) flags |= 2;
    }
    signatures.set(item.fontName, flags);
  }
  const strokes = new Set([O.stroke,O.closeStroke,O.fillStroke,O.eoFillStroke,O.closeFillStroke,O.closeEOFillStroke]);
  const fills = new Set([O.fill,O.eoFill,O.fillStroke,O.eoFillStroke,O.closeFillStroke,O.closeEOFillStroke]);
  const images = new Set([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject,O.paintImageXObjectRepeat,
    O.paintInlineImageXObjectGroup,O.paintImageMaskXObjectGroup,O.paintImageMaskXObjectRepeat]);
  let maxImageFraction = 0, imageArea = 0, hasImages = false;
  const maskCache = new Map(), rawMaskPlacements = [];
  let maskCanvas = null, maskCtx = null;
  function resolvePageObj(id) {
    if (page.objs.has(id)) return Promise.resolve(page.objs.get(id));
    if (page.commonObjs.has(id)) return Promise.resolve(page.commonObjs.get(id));
    return new Promise(resolve => {
      let settled = false;
      const done = val => { if (!settled) { settled = true; clearTimeout(timer); resolve(val || null); } };
      const timer = setTimeout(() => done(null), 1500);
      try { page.objs.get(id, done); } catch { done(null); }
    });
  }
  async function decodeMask(imgArg) {
    const id = typeof imgArg?.data === 'string' ? imgArg.data : null;
    if (id && maskCache.has(id)) return maskCache.get(id);
    const obj = id ? await resolvePageObj(id) : imgArg;
    const bm = obj?.bitmap, raw = ArrayBuffer.isView(obj?.data) ? obj.data : null;
    const w = obj?.width || bm?.width || 0, h = obj?.height || bm?.height || 0;
    if ((!bm && !raw) || w <= 0 || h <= 0 || w > 512 || h > 2048) {
      if (id) maskCache.set(id, null);
      return null;
    }
    let bits = null;
    if (raw) {
      const rowBytes = (w + 7) >> 3;
      if (raw.length === rowBytes * h) {
        bits = new Uint8Array(w * h);
        for (let r = 0; r < h; ++r) {
          const base = r * rowBytes, out = r * w;
          for (let c = 0; c < w; ++c) {
            bits[out + c] = ((raw[base + (c >> 3)] >> (7 - (c & 7))) & 1) === 0 ? 1 : 0;
          }
        }
      } else if (raw.length === w * h * 4) {
        bits = new Uint8Array(w * h);
        for (let k = 0; k < w * h; ++k) bits[k] = raw[k * 4 + 3] >= 128 ? 1 : 0;
      }
    }
    if (!bits && bm && typeof document !== 'undefined') {
      if (!maskCanvas) {
        maskCanvas = document.createElement('canvas');
        maskCtx = maskCanvas.getContext('2d', {willReadFrequently: true});
      }
      if (maskCtx) {
        maskCanvas.width = w; maskCanvas.height = h;
        maskCtx.clearRect(0, 0, w, h);
        maskCtx.drawImage(bm, 0, 0);
        const rgba = maskCtx.getImageData(0, 0, w, h).data;
        bits = new Uint8Array(w * h);
        for (let k = 0; k < w * h; ++k) bits[k] = rgba[k * 4 + 3] >= 128 ? 1 : 0;
      }
    }
    if (!bits) {
      if (id) maskCache.set(id, null);
      return null;
    }
    let fnv = (2166136261 ^ w) >>> 0;
    fnv = Math.imul(fnv, 16777619) >>> 0;
    fnv = Math.imul(fnv ^ h, 16777619) >>> 0;
    for (let k = 0; k < bits.length; ++k) {
      fnv = Math.imul(fnv ^ bits[k], 16777619) >>> 0;
    }
    const hkey = `${w}x${h}:${fnv.toString(36)}`;
    const known = stampGlyphs.get(hkey);
    let info;
    if (known) {
      info = {known};
    } else {
      let rx0 = w, ry0 = h, rx1 = 0, ry1 = 0, inkCount = 0;
      for (let py = 0; py < h; ++py) {
        const srcRow = (h - 1 - py) * w;
        for (let px = 0; px < w; ++px) {
          if (bits[srcRow + px]) {
            ++inkCount;
            if (px < rx0) rx0 = px;
            if (px + 1 > rx1) rx1 = px + 1;
            if (py < ry0) ry0 = py;
            if (py + 1 > ry1) ry1 = py + 1;
          }
        }
      }
      if (!inkCount) info = null;
      else {
        const cropW = rx1 - rx0, cropH = ry1 - ry0;
        const cropBits = new Uint8Array(cropW * cropH);
        for (let cy = 0; cy < cropH; ++cy) {
          const srcRow = (h - 1 - (ry0 + cy)) * w;
          for (let cx = 0; cx < cropW; ++cx) {
            cropBits[cy * cropW + cx] = bits[srcRow + rx0 + cx];
          }
        }
        info = {w, h, rx0, ry0, cropW, cropH, cropBits, fillRatio: inkCount / (cropW * cropH)};
      }
    }
    if (id) maskCache.set(id, info);
    return info;
  }
  function queueMask(imgArg, ctm) {
    if (s.fill === '#ffffff' || s.fillAlpha <= 0) return;
    const p00 = point(ctm, 0, 0), p11 = point(ctm, 1, 1);
    const boxW = Math.abs(p11[0] - p00[0]), boxH = Math.abs(p11[1] - p00[1]);
    if (!Number.isFinite(boxW) || !Number.isFinite(boxH) || boxW <= 0 || boxH <= 0 || boxW > 90 || boxH > 260) return;
    const x0 = Math.min(p00[0], p11[0]), y0 = Math.min(p00[1], p11[1]);
    rawMaskPlacements.push({imgArg, x0, y0, boxW, boxH});
  }
  let s = {ctm:viewport.transform, text:identity, lineWidth:1, fontSize:0, family:null, x:0, lineX:0, lineY:0,
    leading:0, rise:0, hScale:1, charSpace:0, wordSpace:0, dashed:false, fill:'#000000', stroke:'#000000',
    fillAlpha:1, strokeAlpha:1, renderMode:0};
  const move = (x,y) => { s.x = s.lineX += x; s.lineY += y; };
  // Studio writes untransformed letter pages. Keep only references to their
  // visible fills, and never retain more paths than the glyph budget.
  const studioPage = viewport.width===612 && viewport.height===792 && !viewport.rotation &&
    text.items.some(item=>item.transform?.[4]===42 && item.transform[5]===22 && /- Page \d+ of \d+$/.test(item.str));
  let studioPaths = studioPage ? [] : null;
  for (let i=0; i<ops.fnArray.length; ++i) {
    const op = ops.fnArray[i], a = ops.argsArray[i] || [];
    if ((i & 2047) === 0) signal?.throwIfAborted();
    if (op===O.transform || op===O.paintFormXObjectBegin || op===O.setGState) studioPaths=null;
    switch (op) {
      case O.save:
      case O.paintFormXObjectBegin:
        stack.push({...s});
        if (op === O.paintFormXObjectBegin && a[0]) s.ctm = compose(s.ctm,a[0]);
        break;
      case O.restore:
      case O.paintFormXObjectEnd: s = stack.pop() || s; break;
      case O.transform: s.ctm = compose(s.ctm,a); break;
      case O.setLineWidth: s.lineWidth=a[0]; break;
      case O.setDash: s.dashed=Boolean(a[0]?.length); break;
      case O.setFillRGBColor: s.fill = isWhiteColor(a) ? '#ffffff' : '#000000'; break;
      case O.setStrokeRGBColor: s.stroke = isWhiteColor(a) ? '#ffffff' : '#000000'; break;
      case O.setFillGray: s.fill = a[0] >= 0.98 ? '#ffffff' : '#000000'; break;
      case O.setStrokeGray: s.stroke = a[0] >= 0.98 ? '#ffffff' : '#000000'; break;
      case O.setGState:
        for (const [k,v] of a[0]) {
          if (k==='LW') s.lineWidth=v;
          if (k==='CA') s.strokeAlpha=v;
          if (k==='ca') s.fillAlpha=v;
          if (k==='D') s.dashed=Boolean(v[0]?.length);
        }
        break;
      case O.constructPath:
        if (studioPaths && a[0]!==O.stroke) {
          if (a[0]!==O.fill || s.fill==='#ffffff' || studioPaths.length>=maxElements) studioPaths=null;
          else studioPaths.push(a[1]?.[0]);
        }
        pathSegments(segments,curves,a[1]?.[0],s,
          strokes.has(a[0]) && s.stroke !== '#ffffff' && s.strokeAlpha>0,
          fills.has(a[0]) && s.fill !== '#ffffff' && s.fillAlpha>0);
        break;
      case O.beginText: s.text=identity; s.x=s.lineX=s.lineY=0; break;
      case O.setFont: {
        if (!fontFamilies.has(a[0])) {
          const font = page.commonObjs.has(a[0]) ? page.commonObjs.get(a[0]) : null;
          const lily = /(?:^|[+ -])Emmentaler(?:[- ]|$)/i.test(font?.name || '') && font?.differences;
          fontFamilies.set(a[0], lily ? {lilyEncoding:lily,practice} :
            musicFamily(font?.name || '') || (signatures.get(a[0]) === 3 ? smufl : null));
        }
        s.family=fontFamilies.get(a[0]); s.fontSize=a[1]; break;
      }
      case O.setTextMatrix: s.text=a[0]; s.x=s.lineX=s.lineY=0; break;
      case O.moveText: move(a[0],a[1]); break;
      case O.setLeadingMoveText: s.leading=-a[1]; move(a[0],a[1]); break;
      case O.setLeading: s.leading=a[0]; break;
      case O.nextLine: move(0,-s.leading); break;
      case O.setTextRise: s.rise=a[0]; break;
      case O.setHScale: s.hScale=a[0]/100; break;
      case O.setCharSpacing: s.charSpace=a[0]; break;
      case O.setWordSpacing: s.wordSpace=a[0]; break;
      case O.setTextRenderingMode: s.renderMode=a[0]; break;
      case O.showText: showGlyphs(s,a[0],glyphs); break;
      default:
        if (images.has(op)) {
          hasImages=true;
          const fraction = Math.abs(s.ctm[0]*s.ctm[3]-s.ctm[1]*s.ctm[2])/(viewport.width*viewport.height);
          maxImageFraction=Math.max(maxImageFraction,fraction);
          imageArea+=fraction;
          if (op === O.paintImageMaskXObject) {
            queueMask(a[0], s.ctm);
          } else if (op === O.paintImageMaskXObjectGroup && Array.isArray(a[0])) {
            for (const item of a[0]) if (item?.transform) queueMask(item, compose(s.ctm, item.transform));
          } else if (op === O.paintImageMaskXObjectRepeat && Array.isArray(a[5])) {
            const pos = a[5];
            for (let k = 0; k + 1 < pos.length; k += 2) {
              queueMask(a[0], compose(s.ctm, [a[1], a[2] || 0, a[3] || 0, a[4], pos[k], pos[k + 1]]));
            }
          }
        }
    }
  }
  const staves = staffLines(segments);
  if (staves.length > 128) throw complexityError();
  if (staves.length && rawMaskPlacements.length) {
    for (const {imgArg, x0, y0, boxW, boxH} of rawMaskPlacements) {
      const info = await decodeMask(imgArg);
      if (!info) continue;
      if (info.known) {
        const [label, ax, ay, cue] = info.known;
        if (glyphs.length >= maxElements) throw complexityError();
        glyphs.push({label, x: x0 + ax, y: y0 + ay, size: cue ? 'cue' : 'normal', fixedSize: true});
        continue;
      }
      const inkX0 = x0 + (info.rx0 / info.w) * boxW, inkY0 = y0 + (info.ry0 / info.h) * boxH;
      const inkW = (info.cropW / info.w) * boxW, inkH = (info.cropH / info.h) * boxH;
      const cx = inkX0 + inkW / 2, cy = inkY0 + inkH / 2;
      let nearest = null, bestDist = Infinity;
      for (const st of staves) {
        const d = Math.max(0, st.top - cy, cy - st.bottom) + Math.max(0, st.left - cx, cx - st.right);
        if (d < bestDist) { bestDist = d; nearest = st; }
      }
      if (!nearest || bestDist > 12 * nearest.gap) continue;
      const classified = classifyUnknownStamp(info, inkX0, inkY0, inkW, inkH, nearest);
      if (classified) {
        if (glyphs.length >= maxElements) throw complexityError();
        glyphs.push({label: classified.label, x: classified.x, y: classified.y, size: classified.size, fixedSize: true});
      }
    }
  }
  if (maskCanvas) maskCanvas.width = maskCanvas.height = 0;
  for (const glyph of glyphs) {
    if (glyph.fixedSize) {
      delete glyph.fixedSize;
      continue;
    }
    let gap = 0, distance = Infinity;
    for (const staff of staves) {
      const d = Math.max(0,staff.top-glyph.y,glyph.y-staff.bottom) + Math.max(0,staff.left-glyph.x,glyph.x-staff.right);
      if (d < distance) { distance=d; gap=staff.gap; }
    }
    glyph.size=gap && glyph.fs < .85*glyph.emPerGap*gap ? 'cue' : 'normal';
    delete glyph.emPerGap;
  }
  signal?.throwIfAborted();
  const words = [];
  for (const item of text.items) {
    if (!item.str?.trim() || fontFamilies.get(item.fontName)) continue;
    const [x,y] = point(viewport.transform,item.transform[4],item.transform[5]);
    words.push({text:item.str,x,y,width:Math.abs(item.width || 0)});
  }
  if (studioPaths?.length && !hasImages && !glyphs.length) {
    for (const g of studioOutlines(studioPaths,staves,viewport)) glyphs.push(g);
  }
  // LilyPond prints a metronome note as a head plus a separately drawn stem.
  // Require the printed equals/number and a real stem above the staff. A tempo
  // number, a rehearsal mark or an ordinary high melody note alone is insufficient.
  for (const head of glyphs.filter(g=>g.lily && /^(?:noteheadBlack|noteheadHalf)$/.test(g.label))) {
    const st=staves.find(s=>head.x>=s.left && head.x<=s.right && head.y<s.top-2*s.gap && head.y>=s.top-12*s.gap);
    if (!st) continue;
    const gap=st.gap;
    const text=words.filter(w=>w.x>head.x && w.x<head.x+8*gap && Math.abs(w.y-head.y)<1.3*gap)
      .sort((a,b)=>a.x-b.x).map(w=>w.text.trim()).join(' ');
    if (!/^=\s*\d{2,3}\b/.test(text)) continue;
    const stem=segments.find(s=>Math.abs(s.x2-s.x1)<.15*gap && s.x1>=head.x && s.x1<=head.x+gap &&
      Math.abs(Math.max(s.y1,s.y2)-head.y)<.45*gap && head.y-Math.min(s.y1,s.y2)>1.6*gap);
    if (!stem) continue;
    const flag=glyphs.find(g=>g.lily && g.label.startsWith('flag') && Math.abs(g.x-stem.x1)<gap &&
      Math.abs(g.y-Math.min(stem.y1,stem.y2))<gap);
    head.label=flag ? (flag.label==='flag8thUp' ? 'metNote8thUp' : 'unsupportedMetronome') :
      (head.label==='noteheadHalf' ? 'metNoteHalfUp' : 'metNoteQuarterUp');
  }
  return {width:viewport.width, height:viewport.height, staves, glyphs, segments, curves, words,
    emptyOps:ops.fnArray.length===0,
    hasNotation:![...fontFamilies.values()].some(f=>f?.unsupported) && glyphs.some(g=>/^(?:[gfc]Clef|notehead)/.test(g.label)), hasImages, maxImageFraction, hasLargeImage:imageArea > .06, pageNumber:page.pageNumber};
}
