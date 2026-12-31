// Coordinates are PDF points (origin at top left). A staff position is one
// diatonic step, i.e. half the space between adjacent ruled lines.
const steps = [0, 2, 4, 5, 7, 9, 11];
const sharps = [3, 0, 4, 1, 5, 2, 6];
const flats = [6, 2, 5, 1, 4, 0, 3];
const alters = {accidentalDoubleFlat:-2, accidentalFlat:-1, accidentalNatural:0,
  accidentalSharp:1, accidentalDoubleSharp:2};
const rests = {restDoubleWhole:8, restWhole:4, restHalf:2, restQuarter:1, rest8th:.5,
  rest16th:.25, rest32nd:.125, rest64th:.0625};
const heads = {noteheadDoubleWhole:8, noteheadWhole:4, noteheadHalf:2, noteheadBlack:1};
const byX = (a, b) => a.x - b.x;
const modulo = (x, n) => (x % n + n) % n;
const staffPosition = (st, y) => Math.round((st.bottom - y) * 2 / st.gap);
const isClef = g => /^[gfc]Clef/.test(g.label);
const isHead = g => Object.hasOwn(heads, g.label);
const isRest = g => Object.hasOwn(rests, g.label);
const isAccidental = g => Object.hasOwn(alters, g.label);
const timeLabel = g => g.label.startsWith('timeSig');
const vertical = s => Math.abs(s.x1 - s.x2) < .22;
const yLow = s => Math.min(s.y1,s.y2);
const yHigh = s => Math.max(s.y1,s.y2);

function barlineFor(line, staff, staffs) {
  const tolerance = staff.gap * .34;
  if (line.x1 < staff.left - tolerance || line.x1 > staff.right + tolerance ||
      yLow(line) > staff.top + tolerance || yHigh(line) < staff.bottom - tolerance) return false;
  return staffs.some(s => Math.abs(yLow(line)-s.top) <= tolerance) &&
    staffs.some(s => Math.abs(yHigh(line)-s.bottom) <= tolerance);
}

function pageSystems(page) {
  // MuseScore can paint a shared barline in segments that meet at the
  // upper rule of the lower staff. Join only touching, collinear strokes.
  const lines = [];
  const byColumn = page.segments.filter(vertical).sort((a,b)=>a.x1-b.x1 || yLow(a)-yLow(b));
  for (const stroke of byColumn) {
    const prev=lines.at(-1);
    if (prev && Math.abs(prev.x1-stroke.x1)<.12 &&
        Math.abs((prev.width || 0)-(stroke.width || 0))<.12 &&
        yLow(stroke)<=yHigh(prev)+.65 && yHigh(stroke)>=yLow(prev)-.65) {
      lines[lines.length-1]={...prev,y1:Math.min(yLow(prev),yLow(stroke)),
        y2:Math.max(yHigh(prev),yHigh(stroke))};
    } else lines.push(stroke);
  }
  const staffs = page.staves.filter(st => st.kind !== 'tab').map(st => ({...st, glyphs:[]}))
    .sort((a,b) => a.top-b.top || a.left-b.left);
  for (const staff of staffs) {
    const rule = page.segments.find(s => Math.abs(s.y1-staff.top)<staff.gap*.1 &&
      Math.abs(s.y2-staff.top)<staff.gap*.1 && Math.abs(s.x2-s.x1)>8*staff.gap);
    staff.barlines = lines.filter(s => (!rule?.width || !s.width || s.width >= rule.width*.85) &&
      barlineFor(s,staff,staffs));
  }
  // Use the bracket or a physical join when adjacent systems have the
  // same clefs and align their bars (a common single-part page layout).
  const systems = [];
  for (const staff of staffs) {
    const prior = systems.at(-1)?.at(-1);
    let joined=false;
    if (prior) {
      const startClef=st=>page.glyphs.find(g=>isClef(g) && g.x>=st.left-st.gap &&
        g.x<=st.left+8*st.gap && g.y>=st.top-st.gap && g.y<=st.bottom+st.gap)?.label;
      const brace=page.glyphs.some(g=>(g.label==='brace' || g.label==='bracket') &&
        g.x>=staff.left-3*staff.gap && g.x<=staff.left+staff.gap &&
        // A brace stamped on the bottom line belongs to the staves above it.
        g.y>prior.bottom+.35*staff.gap && g.y<=staff.bottom+.25*staff.gap);
      const upper=startClef(prior), lower=startClef(staff);
      const alignedBars=staff.barlines.filter(s => s.x1>staff.left + 2*staff.gap && s.x1<staff.right - 2*staff.gap &&
        prior.barlines.some(p => Math.abs(p.x1-s.x1) < staff.gap*.25)).length >= 2;
      joined = staff.barlines.some(s => prior.barlines.includes(s)) || brace ||
        (upper && lower && alignedBars && (upper!==lower ? staff.top-prior.bottom < 6.5 * staff.gap :
          staff.top-prior.bottom < 8.5 * staff.gap && staffs.some((nx,k)=>k>staffs.indexOf(staff) &&
            nx.top-staff.bottom < 7 * staff.gap && startClef(nx)==='fClef')));
    }
    if (joined) systems.at(-1).push(staff);
    else systems.push([staff]);
  }
  const ledgerLines=page.segments.filter(s=>!s.beam && Math.abs(s.y1-s.y2)<.2 && s.x1!==s.x2);
  function followsLedgers(st, glyph, distance) {
    const spaces=distance/st.gap, above=glyph.y<st.top;
    const edge=above ? st.top : st.bottom, sign=above ? -1 : 1;
    const rows=Math.floor(spaces+.2);
    // Ledger length varies with chord width. Every intervening row at this
    // column must exist, including the last one if the head sits on a line.
    if (rows<1 || rows>24) return false;
    const lines=ledgerLines.filter(s=>Math.min(s.x1,s.x2)<=glyph.x && Math.max(s.x1,s.x2)>=glyph.x &&
      Math.abs(s.x1-s.x2)<=st.gap*6);
    for(let i=1;i<=rows;i++) {
      if (!lines.some(l=>Math.abs(l.y1-(edge+sign*i*st.gap))<st.gap*.2)) return false;
    }
    return true;
  }
  for (const glyph of page.glyphs) {
    let best, distance = Infinity;
    for (const staff of staffs) {
      if (glyph.x < staff.left - 2*staff.gap || glyph.x > staff.right + 2*staff.gap) continue;
      const d = Math.max(0, staff.top-glyph.y, glyph.y-staff.bottom);
      if (d < distance) { best = staff; distance = d; }
    }
    if (best && (distance <= 6*best.gap ||
        (isHead(glyph) && followsLedgers(best,glyph,distance)))) best.glyphs.push(glyph);
  }
  for (const staff of staffs) staff.glyphs.sort(byX);
  return systems;
}

function bottomAtClef(staff, glyph) {
  const pos = 2*Math.round(staffPosition(staff,glyph.y)/2);
  const ref = {g:32, f:24, c:28}[glyph.label[0]];
  const octave = glyph.label.match(/(8v|15m)([ab])/);
  const shift = octave ? (octave[1]==='8v'?7:14) * (octave[2]==='a'?1:-1) : 0;
  return ref - pos + shift;
}

function meterAt(glyphs, staff, words) {
  const valid = glyphs.filter(g => g.size !== 'cue' && g.y >= staff.top - 0.65 * staff.gap && g.y <= staff.bottom + 0.65 * staff.gap);
  if (valid.some(g => g.label === 'timeSigCommon')) return '4/4';
  if (valid.some(g => g.label === 'timeSigCutCommon')) return '2/2';
  const digits = valid.filter(g => /^timeSig[0-9]+$/.test(g.label));
  const mid = (staff.top+staff.bottom)/2;
  const number = row => Number(row.sort(byX).map(g=>g.label.slice(7)).join(''));
  const upper = digits.filter(g=>g.y<mid), lower = digits.filter(g=>g.y>=mid);
  if (upper.length && lower.length && Math.abs(upper[0].x - lower[0].x) <= staff.gap * 1.8) {
    const n = number(upper), d = number(lower);
    if (n>0 && n<=32 && [1,2,4,8,16,32].includes(d)) return n+'/'+d;
  }
  if (words?.length) {
    const numWords = words.filter(w => /^\d{1,2}$/.test(w.text.trim()) && w.y >= staff.top - staff.gap && w.y <= staff.bottom + staff.gap);
    const wu = numWords.filter(w => w.y < mid), wl = numWords.filter(w => w.y >= mid);
    if (wu.length === 1 && wl.length === 1 && Math.abs(wu[0].x - wl[0].x) <= staff.gap * 1.8) {
      const n = Number(wu[0].text.trim()), d = Number(wl[0].text.trim());
      if (n>0 && n<=32 && [1,2,4,8,16,32].includes(d)) return n+'/'+d;
    }
  }
  return null;
}

// A missing signature can only be estimated. Two simultaneous lines
// that fill the same span count once, even when their rhythms differ.
function firstBarDuration(events, gap, practice) {
  const row=events.filter(e=>e.staff===events[0].staff);
  const duration=lane=>lane.reduce((sum,e)=>sum+e.dur,0);
  if (practice && row.every(e=>e.voice)) {
    const up=row.filter(e=>e.voice==='up'), down=row.filter(e=>e.voice==='down');
    if (up.length && down.length && Math.abs(up[0].x-down[0].x)<.6*gap &&
        Math.abs(duration(up)-duration(down))<.001) return duration(up);
  }
  return duration(row);
}

function readSignature(st, glyphs, bottom, left, firstEvent, previous) {
  const skip = new Set();
  let edge = glyphs.find(g => isClef(g) && g.x<firstEvent)?.x ?? left;
  const run = [];
  for (const g of glyphs) {
    if (g.x<=edge || g.x>=firstEvent || !isAccidental(g) || g.size==='cue') continue;
    if (g.x-edge > st.gap*(run.length ? 2.8 : 6)) break;
    if (glyphs.some(head => isHead(head) && head.x>=g.x && head.x-g.x<1.9*st.gap &&
        Math.abs(head.y-g.y)<.25*st.gap)) break;
    run.push(g);
    edge = g.x;
  }
  let count = 0, direction = 0;
  for (const glyph of run) {
    const alter = alters[glyph.label];
    const step = modulo(bottom+staffPosition(st,glyph.y),7);
    if (alter === 0 && !count) {
      const order = previous>0 ? sharps : flats;
      if (!(Math.abs(previous)>0 && order.slice(0,Math.abs(previous)).includes(step))) break;
    } else {
      if (Math.abs(alter)!==1 || (direction && alter!==direction) ||
          (alter>0 ? sharps : flats)[count]!==step) break;
      direction = alter;
      count++;
    }
    skip.add(glyph);
  }
  if (!count && skip.size !== Math.abs(previous)) skip.clear();
  return {fifths:skip.size ? direction*count : null, skip};
}

function barEdges(staff) {
  const xs = [staff.left, ...staff.barlines.map(s=>s.x1), staff.right].sort((a,b)=>a-b);
  return xs.filter((x,i) => !i || x-xs[i-1] > staff.gap*1.2);
}

// A unison may be engraved as one shared head, or as the same head
// stamped twice. Count the opposing stem tips, never the duplicated ink.
// For a chord sharing a single stem, an interior head may touch its shaft.
function stemsFor(head, segments, gap, practice) {
  let best, up, down, cost = Infinity, upCost = Infinity, downCost = Infinity;
  for (const s of segments) {
    const dx = Math.abs(head.x - s.x1);
    if (!vertical(s) || dx>gap*.93 || yHigh(s)-yLow(s)<gap*1.7 ||
        yLow(s)>head.y+gap*.45 || yHigh(s)<head.y-gap*.45) continue;
    const d = Math.abs(dx-.58*gap);
    if (d<cost) { best=s; cost=d; }
    if (!practice || d > gap*.23) continue;
    const above = head.y-yHigh(s), below = yLow(s)-head.y;
    if (s.x1>head.x && above>=-gap*.12 && d<upCost) { up=s; upCost=d; }
    if (s.x1<head.x && below>=-gap*.12 && d<downCost) { down=s; downCost=d; }
  }
  if (up && down) return [up,down];
  return [up || down || best];
}

function blackDuration(group, segments, glyphs, gap, flagsAcrossStaves) {
  const stem = group.stem;
  if (!stem) return 1;
  const top = yLow(stem), bottom = yHigh(stem);
  const y = group.notes.reduce((v,n)=>v+n.y,0)/group.notes.length;
  const tip = Math.abs(top-y) > Math.abs(bottom-y) ? top : bottom;
  const flag = glyphs.find(g => /^flag(8th|16th|32nd|64th)/.test(g.label) &&
    Math.abs(g.x-stem.x1) < gap*1.3 && Math.abs(g.y-tip) < gap*2.5) ||
    // A flag at the end of a cross-staff stem may sit nearer the neighboring
    // staff than its notehead. Recover it only at the actual stem tip.
    flagsAcrossStaves.find(g => Math.abs(g.x-stem.x1) < gap*.35 && Math.abs(g.y-tip) < gap*.55);
  if (flag) return 4/parseInt(flag.label.slice(4),10);
  const offsets = [];
  for (const beam of segments) {
    if (!beam.beam || Math.abs(beam.x2-beam.x1)<gap*.4) continue;
    if (stem.x1<Math.min(beam.x1,beam.x2)-gap*.23 || stem.x1>Math.max(beam.x1,beam.x2)+gap*.23) continue;
    const t = (stem.x1-beam.x1)/(beam.x2-beam.x1);
    const py = beam.y1 + t*(beam.y2-beam.y1);
    if (Math.abs(tip-py)>gap*2.5 || py<top-gap*.45 || py>bottom+gap*.45) continue;
    if (!offsets.some(v=>Math.abs(v-py)<gap*.28)) offsets.push(py);
  }
  return 1/2**Math.min(4,offsets.length);
}

function staffEvents(st, symbols, segments, signature, previous, idx, flagsAcrossStaves, practice) {
  const accidentals = symbols.filter(g=>isAccidental(g) && !signature.skip.has(g));
  const available = new Set(accidentals);
  const local = new Map();
  const clefs = symbols.filter(isClef);
  const groups = [];
  let clefIndex = 0, bottom=previous.bottom;
  for (const g of symbols) {
    while (clefIndex < clefs.length && clefs[clefIndex].x<=g.x) bottom=bottomAtClef(st,clefs[clefIndex++]);
    if (!isHead(g) && !isRest(g)) continue;
    if (isRest(g)) {
      groups.push({x:g.x, y:g.y, notes:[],dur:rests[g.label],staff:idx});
      continue;
    }
    const dia = bottom + staffPosition(st,g.y), step = modulo(dia,7);
    const attached = accidentals.findLast(a => available.has(a) && a.x<g.x &&
      g.x-a.x <= st.gap*3.6 && Math.abs(g.y-a.y)<st.gap*.32);
    if (attached) {
      available.delete(attached);
      local.set(dia,alters[attached.label]);
    }
    const written = (signature.current>0 ? sharps : flats).slice(0,Math.abs(signature.current));
    const midi = (Math.floor(dia/7)+1)*12 + steps[step] + (local.get(dia) ??
      (written.includes(step) ? Math.sign(signature.current) : 0));
    if (midi<0 || midi>127) throw Error('A printed note is outside the supported pitch range.');
    const stems = practice && heads[g.label]>=4 ? [undefined] : stemsFor(g,segments,st.gap,practice);
    for (const stem of stems) {
      let group = groups.findLast(e => e.notes.length && e.label===g.label &&
        (stem && e.stem===stem || Math.abs(g.x-e.x)<st.gap*.33 && (!stem || !e.stem)));
      if (!group) {
        group = {x:g.x, y:g.y, stem, label:g.label, dur:heads[g.label], notes:[], staff:idx};
        groups.push(group);
      }
      if (practice && group.notes.some(n=>n.midi===midi && Math.abs(n.x-g.x)<st.gap*.15)) continue;
      group.notes.push({midi, x:g.x, y:g.y});
    }
  }
  for (const e of groups) {
    if (e.stem) {
      const mid=e.notes.reduce((v,n)=>v+n.y,0)/e.notes.length;
      e.voice = mid-yLow(e.stem) >= yHigh(e.stem)-mid ? 'up' : 'down';
    }
    if (e.label==='noteheadBlack') e.dur = blackDuration(e,segments,symbols,st.gap,flagsAcrossStaves);
    const ys = e.notes.length ? e.notes.map(n=>n.y) : [e.y];
    const dots = symbols.filter(g=>g.label==='augmentationDot' && g.x>e.x && g.x-e.x<2.9*st.gap &&
      ys.some(y=>Math.abs(y-g.y)<st.gap*.65) && !groups.some(next=>next.x>e.x+st.gap*.5 && next.x<g.x-st.gap*.3));
    const dotColumns=[];
    for(const d of dots) if (!dotColumns.some(x=>Math.abs(x-d.x)<st.gap*.35)) dotColumns.push(d.x);
    if (dotColumns.length) e.dur *= 2 - 1/(2**Math.min(3,dotColumns.length));
  }
  previous.bottom = bottom;
  return groups;
}

// Tuplet numbers can sit on either side of the beams, including between the
// two staves in a cross-staff run. Match the bracket's centered number to a
// consecutive run of equal subdivisions, independent of the hand playing it.
function applyTuplets(events, words, gap) {
  const candidates=events.filter(e=>e.stem && e.dur<=.5).sort(byX);
  const lanes=[candidates];
  for (const staff of new Set(candidates.map(e=>e.staff)))
    lanes.push(candidates.filter(e=>e.staff===staff));
  for (const word of words) {
    if (!/^(3|5|6|7|9|12)$/.test(word.text)) continue;
    const n=Number(word.text), center=word.x+gap*.35;
    let best, cost=Infinity;
    for (const lane of lanes) {
      for (let i=0;i+n<=lane.length;i++) {
        const group=lane.slice(i,i+n), left=group[0].x, right=group.at(-1).x;
        if (left>=center || right<=center || group.some((e,j)=>e.tuplet || e.dur!==group[0].dur ||
            (j && (e.x-group[j-1].x < gap*.65 || e.x-group[j-1].x>gap*5)))) continue;
        const horizontal=Math.abs(center-(left+right)/2);
        if (horizontal>gap*1.2) continue;
        const nearest=group.reduce((a,b)=>Math.abs(a.x-center)<Math.abs(b.x-center)?a:b);
        const distance=e=>Math.max(0,yLow(e.stem)-word.y,word.y-yHigh(e.stem));
        const vertical=distance(nearest);
        if (vertical>gap*3.7) continue;
        const d=horizontal+vertical*.25+group.reduce((a,e)=>a+distance(e),0)*.15/n;
        if (d<cost) {cost=d;best=group;}
      }
    }
    if (best) {
      const normal=2**Math.floor(Math.log2(n));
      for (const e of best) {e.dur*=normal/n; e.tuplet=true;}
    }
  }
}

// All parts share engraving columns. Fit missing subdivisions between explicit
// beats on a complete staff, keeping multiple voices at one x simultaneous.
function schedule(events, gap, length, pickup) {
  const columns=[];
  for (const e of events.sort(byX)) {
    let col=columns.at(-1);
    if (!col || e.x-col.x > .6*gap) {
      col={x:e.x, events:[]};
      columns.push(col);
    }
    col.events.push(e);
  }
  if (!columns.length) return {columns, length, uncertain:false};
  const anchors = new Map([[0,0]]);
  const byStaff = new Map();
  for (const [col,c] of columns.entries()) {
    c.weight = Math.min(...c.events.map(e=>e.dur));
    for (const staff of new Set(c.events.map(e=>e.staff))) {
      if (!byStaff.has(staff)) byStaff.set(staff,[]);
      byStaff.get(staff).push([col,Math.min(...c.events.filter(e=>e.staff===staff).map(e=>e.dur))]);
    }
  }
  const sum=columns.reduce((n,c)=>n+c.weight,0);
  // The total duration of the opening partial measure is written into the
  // timeline so everything following it lands on the correct downbeat.
  if (pickup && sum<length && columns.at(-1).events.every(e=>e.dur < length)) length=sum;
  const lanes = [...byStaff.values()];
  // Opposite stem directions can denote independent voices on one staff.
  // Engravers offset simultaneous seconds horizontally to clear the heads.
  // A lane whose written durations fill the measure provides its own clock.
  for (const staff of byStaff.keys()) {
    for (const direction of ['up','down']) {
      const lane=[];
      columns.forEach((c,i)=>{
        const groups=c.events.filter(e=>e.staff===staff && e.voice===direction);
        if(groups.length) lane.push([i, Math.min(...groups.map(e=>e.dur)),groups]);
      });
      if (lane.length) lanes.push(lane);
    }
  }
  for (const lane of lanes.sort((a,b)=>b.length-a.length)) {
    if (Math.abs(lane.reduce((n,e)=>n+e[1],0)-length)>1e-4) continue;
    let offset=0;
    for (const [index,duration,groups] of lane) {
      if (!anchors.has(index)) anchors.set(index,offset);
      for(const event of groups || []) event.onset=offset;
      offset+=duration;
    }
  }
  anchors.set(columns.length,length);
  let startIndex=0,startQ=0, uncertain=false;
  for (const [endIndex,endQ] of [...anchors].sort((a,b)=>a[0]-b[0])) {
    if (!endIndex || endQ<startQ) continue;
    const slice = columns.slice(startIndex,endIndex);
    const total = slice.reduce((n,c)=>n+c.weight,0);
    // A spacing-based repair is audible and needs review unless every affected
    // note already has an independent complete-voice clock.
    if (Math.abs(endQ-startQ-total)>.001 && slice.some(c=>
      c.events.some(e=>e.notes.length && e.onset==null))) uncertain=true;
    let onset=startQ;
    for (const c of slice) {
      c.onset=onset;
      onset+=(endQ-startQ)*c.weight/total;
    }
    startIndex=endIndex;
    startQ=endQ;
  }
  return {columns,length,uncertain};
}

// At a shared head a tie above belongs to the up-stem line and a
// tie below to the down-stem line. Do not apply this rule to a solo
// melody: its ties often curve away from the stem.
function markUnisons(notes) {
  const seen = new Map();
  for (const n of notes) {
    if (!n.event.stem) continue;
    const key = [n.staff,n.event.onset_q,n.event.midi].join("/");
    const other = seen.get(key);
    if (other && other.event.stem !== n.event.stem) other.unison = n.unison = true;
    seen.set(key, n);
  }
}

function matchesArc(n,arc) {
  if (!n.unison) return true;
  const dy = arc.y1 + arc.y2 - arc.top - arc.bottom;
  return !Number.isFinite(dy) || Math.abs(dy)<.1 || n.event.stem===Math.sign(dy);
}

// A tie must join adjacent sounding events at the same pitch. Beam, slur
// and brace outlines can have similar curvature, so geometry alone is
// insufficient. Each arc and each note endpoint can participate only once.
function matchTies(arcs, notes, gap, next, ends) {
  const proposals=[];
  for (const arc of arcs) {
    if (arc.x2<=arc.x1 || arc.height>3.1*gap || Math.abs(arc.y1-arc.y2)>gap*.55) continue;
    const nearby=(n,x,y,dir)=>dir*(x-n.x)>=-.45*gap && dir*(x-n.x)<=2.25*gap &&
      Math.abs(n.y-y)<=gap*1.2 && matchesArc(n,arc);
    const starts=notes.filter(n=>nearby(n,arc.x1,arc.y1,1));
    const ends=notes.filter(n=>nearby(n,arc.x2,arc.y2,-1));
    for(const a of starts) for(const b of ends) {
      if (a.staff!==b.staff || a.event.midi!==b.event.midi ||
          Math.abs(a.event.onset_q+a.event.dur_q-b.event.onset_q)>.008) continue;
      const cost=Math.abs(a.y-arc.y1)+Math.abs(b.y-arc.y2)+
        .25*(Math.abs(a.x-arc.x1)+Math.abs(b.x-arc.x2));
      proposals.push({arc,a:a.event,b:b.event,cost});
    }
  }
  const usedArcs=new Set();
  for(const {arc,a,b} of proposals.sort((a,b)=>a.cost-b.cost)) {
    if (usedArcs.has(arc) || next.has(a) || ends.has(b)) continue;
    usedArcs.add(arc); ends.add(b); next.set(a,b);
  }
  return usedArcs;
}

function edgeTies(arcs, used, notes, gap, edge, isStart) {
  const choices=[];
  for (const arc of arcs) {
    if (used.has(arc) || arc.height>3*gap || Math.abs(arc.y2-arc.y1)>gap*.55) continue;
    // At the start a continuation arc begins after the key and clef.
    if (isStart ? arc.x1 < edge-gap || arc.x1-edge>12*gap : Math.abs(arc.x2-edge)>1.4*gap) continue;
    for (const n of notes) {
      const dx=isStart ? n.x-arc.x2 : arc.x1-n.x;
      const dy=Math.abs(n.y-(isStart ? arc.y2 : arc.y1));
      if (dx<-.45*gap || dx>2.25*gap || dy>1.2*gap || !matchesArc(n,arc)) continue;
      choices.push({arc,n,cost:dy+Math.abs(dx)*.25});
    }
  }
  const hits=new Set();
  for(const {arc,n} of choices.sort((a,b)=>a.cost-b.cost)) {
    if (used.has(arc) || hits.has(n)) continue;
    used.add(arc);hits.add(n);
  }
  return [...hits];
}

function sustainTies(next, ends) {
  for (const start of next.keys()) {
    if (ends.has(start)) continue;
    let cursor=start;
    while(next.has(cursor)) cursor=next.get(cursor);
    start.dur_q=cursor.onset_q+cursor.dur_q-start.onset_q;
  }
}

const FOOTER_LINE_RE = /\u00a9|copyright|all rights reserved|musicnotes|halleonard|hal leonard|published by|arranged by|words and music|unauthorized|international copyright|printed in|compliments of|licensed to|www\.|\.com\b|\.org\b|https?:\/\/|\bpage\s+\d+\b|\bmn\d{5,}\b/i;
const DYNAMICS_TOKEN_RE = /^(?:p{1,4}|f{1,4}|mp|mf|sfz?|rfz?|fp|fz|sffz|ped\.?|\*|8v[ab]?|15m[ab]?|loco|n\.?c\.?|tacet|sim\.?|simile|cresc\.?|decresc\.?|dim\.?|rit\.?|rall\.?|accel\.?|ten\.?|arco|pizz\.?|unis\.?|div\.?|d\.?c\.?|d\.?s\.?|fine|coda|segno)$/i;
const DIRECTION_LINE_RE = /^(?:a\s+tempo|poco\s+a\s+poco|molto\s+\w+|piu\s+mosso|meno\s+mosso|con\s+ped(?:ale|\.)?|senza\s+ped(?:\.)?|una\s+corda|tre\s+corde|da\s+capo|dal\s+segno|to\s+coda|al\s+coda|al\s+fine|1st\s+time|2nd\s+time|last\s+time|opt\.?|optional|repeat(?:\s+ad\s+lib\.?)?|tacet)$/i;
const CHORD_TOKEN_RE = /^[A-G](?:#|b|\u266f|\u266d)?(?:m|min|maj|dim|aug|sus|add|M|\+|-|\u00b0|\u00f8)?(?:2|4|5|6|7|9|11|13)?(?:(?:#|b|\u266f|\u266d|\+|-)(?:5|9|11|13))*(?:sus[24]?|add\d+)?(?:\/[A-G](?:#|b|\u266f|\u266d)?)?$/;
const KEEP_HYPHEN_RE = /^(?:uh-huh|mm-hmm|na-na(?:-na)*|la-la(?:-la)*|oh-oh(?:-oh)*|ah-ah(?:-ah)*|ba-da(?:-bop)?|shoo-be(?:-doo)?|doo-wop)$/i;

function isChordSymbolToken(raw) {
  const clean = raw.replace(/^[(\[]+|[)\]]+$/g, "");
  return Boolean(clean) && (CHORD_TOKEN_RE.test(clean) || /^(?:n\.?c\.?|\/|\|)$/i.test(clean));
}

function normalizeSyllableHyphens(word) {
  if (!word.includes("-") || KEEP_HYPHEN_RE.test(word)) return word;
  return word.replace(/^([A-Za-z']+)(?:-[a-z']+)+([.,!?;:"')]*)$/, (full) => full.replace(/-/g, ""));
}

// Read a chord line only when its printed symbols form a horizontal row above
// the staff and align with actual note attacks. Rehearsal letters, lyrics and
// isolated text are not evidence of a chord chart.
function printedHarmony(page, staff, bars, sounding) {
  const gap=staff.gap, groups=[];
  const suffixes=['','m','dim','aug','7','maj7','m7','dim7','m7b5','sus4','sus2','6','m6','7sus4','m(maj7)','7#9'];
  const pc=(n,alt)=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[n]+(alt==='#'?1:alt==='b'?-1:0)+12)%12;
  const near=(page.words || []).filter(w=>w.y<staff.top-.5*gap && w.y>=staff.top-5*gap &&
    w.x>=staff.left-gap && w.x<=staff.right);
  if (near.length>512) return [];
  for (const word of near) {
    const row=groups.find(r=>Math.abs(r[0].y-word.y)<.4*gap);
    if (row) row.push(word); else groups.push([word]);
  }
  const lines=[];
  for (const group of groups) {
    const out=[];let invalid=false;
    // The compatibility PDF decoder can split "Dm" into adjacent "D" and
    // "m" text runs from one printed symbol. Never join spaced text labels.
    const tokens=[];
    for (const w of group.sort((a,b)=>a.x-b.x)) {
      const prev=tokens.at(-1), gapX=prev ? w.x-prev.x-prev.width : Infinity;
      if (prev && /^[A-G]/.test(prev.text) && !/^[A-G]/.test(w.text) &&
          gapX>=-.12*gap && gapX<=.2*gap) {
        prev.text+=w.text.trim(); prev.width=w.x+w.width-prev.x;
      } else tokens.push({...w});
    }
    for (const w of tokens) {
      const superscripts=near.filter(other=>other!==w && other.y<w.y-.4*gap &&
        other.y>w.y-1.8*gap && Math.abs(other.x-(w.x+(w.width || 0)))<.35*gap);
      if (superscripts.length>1) { invalid=true;break; }
      const symbol=(w.text.trim()+(superscripts[0]?.text.trim() || '')).replace(/♯/g,'#').replace(/♭/g,'b');
      const m=/^([A-G])([b#]?)([^/]*)(?:\/([A-G])([b#]?))?$/.exec(symbol);
      if (!m || !suffixes.includes(m[3])) { invalid=true; break; }
      // Some engravers center the chord label. Its ink spans the anchor,
      // whereas a left-aligned label can begin at the attack.
      const x=w.x+Math.min(w.width || 0,4*gap)/2;
      const bar=bars.find(b=>x>=b.left && x<b.right);
      if (!bar) { invalid=true;break; }
      const notes=sounding.filter(n=>n.staff===0 && n.x>=bar.left && n.x<bar.right)
        .sort((a,b)=>Math.abs(x-a.x)-Math.abs(x-b.x));
      const note=notes[0];
      if (!note || Math.min(Math.abs(note.x-x), Math.abs(note.x-w.x))>1.3*gap) { invalid=true;break; }
      const tick=Math.round(note.event.onset_q*480);
      if (out.length && tick<=out.at(-1)[0]) { invalid=true;break; }
      out.push([tick,pc(m[1],m[2]),suffixes.indexOf(m[3])+1,m[4]?pc(m[4],m[5]):-1]);
    }
    const alphabet=group.every((w,i)=>/^[A-G]$/.test(w.text.trim()) && (!i ||
      w.text.trim().charCodeAt(0)===group[i-1].text.trim().charCodeAt(0)+1));
    if (!invalid && out.length>=2 && !alphabet) lines.push(out);
  }
  return lines.length===1 ? lines[0] : [];
}

function quarterAtX(x, bars) {
  if (!bars.length) return 0;
  for (const bar of bars) {
    if (x <= bar.right) {
      const span = Math.max(1e-3, bar.right - bar.left);
      const t = Math.max(0, Math.min(1, (x - bar.left) / span));
      return bar.startQ + t * bar.lengthQ;
    }
  }
  const last = bars.at(-1);
  return last.startQ + last.lengthQ;
}

function extractSystemLyrics(page, system, nextSystemTop, systemBars, sungStaves) {
  if (!page.words?.length || !systemBars.length) return [];
  const first = system[0], gap = first.gap || 4;
  const minX = first.left - 2 * gap, maxX = first.right + 3 * gap;
  const items = [];
  for (const [j, st] of system.entries()) {
    const minY = st.bottom + 0.35 * gap;
    let maxY;
    if (j + 1 < system.length) {
      maxY = Math.min(st.bottom + 11 * gap, system[j + 1].top - 0.8 * gap);
    } else if (nextSystemTop != null) {
      maxY = Math.min(st.bottom + 10 * gap, nextSystemTop - 4.2 * gap);
    } else {
      const footerGuard = page.height ? page.height - Math.max(28, 5.5 * gap) : Infinity;
      maxY = Math.min(st.bottom + 9.5 * gap, footerGuard);
    }
    if (!(maxY > minY)) continue;
    const candidates = page.words
      .filter(w => w.x >= minX && w.x <= maxX && w.y >= minY && w.y <= maxY && w.text?.trim())
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (!candidates.length) continue;
    const rows = [];
    for (const w of candidates) {
      const row = rows.find(r => Math.abs(w.y - r.y) <= 0.85 * gap);
      if (row) {
        row.y = (row.y * row.words.length + w.y) / (row.words.length + 1);
        row.words.push(w);
      } else {
        rows.push({y: w.y, words: [w]});
      }
    }
    rows.sort((a, b) => a.y - b.y);
    let verseIndex = 0;
    for (const row of rows) {
      row.words.sort(byX);
      const rawLine = row.words.map(w => w.text.trim()).join(" ");
      if (FOOTER_LINE_RE.test(rawLine)) continue;
      const expanded = [];
      for (const w of row.words) {
        const parts = w.text.trim().split(/\s+/);
        parts.forEach((part, k) => { if (part) expanded.push({text: part, x: w.x + k * 0.01}); });
      }
      const tokens = [];
      let pendingJoin = false;
      let explicitVerse = null;
      for (let k = 0; k < expanded.length; k++) {
        let tok = expanded[k].text.replace(/^_+|_+$/g, "");
        if (!tok) continue;
        if (!tokens.length && explicitVerse === null && /^([1-6])[.)]$/.test(tok)) {
          explicitVerse = Number(tok[0]) - 1;
          continue;
        }
        if (/^[-_\u2013\u2014]+$/.test(tok)) {
          if (tok.includes("-") && tokens.length) tokens[tokens.length - 1].joinNext = true;
          continue;
        }
        if (/^\d+\.?$/.test(tok) || /^=\s*\d+$/.test(tok) || DYNAMICS_TOKEN_RE.test(tok)) continue;
        const joinHere = pendingJoin;
        pendingJoin = false;
        let joinNext = false;
        if (tok.length > 1 && tok.endsWith("-") && !tok.endsWith("--")) {
          tok = tok.slice(0, -1);
          joinNext = true;
        }
        tokens.push({text: tok, x: expanded[k].x, joinPrev: joinHere, joinNext});
        pendingJoin = joinNext;
      }
      if (!tokens.length) continue;
      if (tokens.length === 1 && /^[A-Z]$/.test(tokens[0].text) && !tokens[0].joinNext) continue;
      const plainCheck = tokens.map(t => t.text).join(" ");
      if (tokens.length <= 3 && DIRECTION_LINE_RE.test(plainCheck)) continue;
      if (tokens.every(t => !t.joinNext && !t.joinPrev && isChordSymbolToken(t.text))) continue;
      let built = "";
      for (let k = 0; k < tokens.length; k++) {
        const cur = normalizeSyllableHyphens(tokens[k].text);
        if (!k) {
          built = cur;
        } else if (tokens[k - 1].joinNext || tokens[k].joinPrev) {
          built += /^[a-z']/.test(cur) ? cur : "-" + cur;
        } else {
          built += " " + cur;
        }
      }
      built = built.replace(/\s+/g, " ").trim();
      if (!built || !/[A-Za-z]/.test(built)) continue;
      // A lyric row under a staff is evidence for its role when multiple
      // distinct syllables line up with actual noteheads in that staff.
      const heads = st.glyphs.filter(isHead);
      const aligned = tokens.filter((t,k) => (!k || t.x - tokens[k-1].x > gap) &&
        heads.some(note => Math.abs(note.x - t.x) <= 2 * gap));
      if (aligned.length >= 2) sungStaves.add(j);
      const verse = explicitVerse !== null ? explicitVerse : verseIndex;
      verseIndex = Math.max(verseIndex, verse + 1);
      items.push({
        onset_q: quarterAtX(tokens[0].x, systemBars),
        end_q: quarterAtX(tokens.at(-1).x, systemBars),
        staff: j,
        verse,
        trailingHyphen: Boolean(tokens.at(-1).joinNext),
        text: built,
      });
    }
  }
  return items;
}

export function formatPdfLyricItems(items) {
  if (!Array.isArray(items) || !items.length) return "";
  const groups = new Map();
  for (const item of items) {
    const key = (item.staff || 0) * 16 + (item.verse || 0);
    if (!groups.has(key)) groups.set(key, []);
    const list = groups.get(key);
    if (list.length && list.at(-1).trailingHyphen && /^[a-z']/.test(item.text)) {
      const prev = list.at(-1);
      prev.text = prev.text + item.text;
      prev.trailingHyphen = Boolean(item.trailingHyphen);
    } else {
      list.push({text: item.text, trailingHyphen: Boolean(item.trailingHyphen)});
    }
  }
  const verses = [];
  for (const [, list] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const block = list.map(entry => entry.text.trim()).filter(Boolean).join("\n").trim();
    if (block && !verses.includes(block)) verses.push(block);
  }
  return verses.join("\n\n");
}

// Printed staff labels are hints for review. Only use words immediately
// to the left of the staff, never a lyric, title or implicit voice name.
function staffName(staff, words) {
  const {left,top,bottom,gap}=staff;
  const names=words.filter(w=>w.x<left && w.x>left-24*gap && w.x+(w.width || 0)<=left+.15*gap &&
    w.y>=top-.25*gap && w.y<=bottom+.5*gap && /\p{L}/u.test(w.text));
  return names.sort((a,b)=>Math.abs(a.y-b.y)<gap*.55 ? a.x-b.x : a.y-b.y)
    .map(w=>w.text.trim()).join(" ").replace(/[\u0000-\u001f\u007f]/g,"").slice(0,64);
}

// Some publishers draw the octave "8" under a tenor clef separately.
// Only accept a small numeral centered beneath the clef, not a lyric.
function markOctaveClefs(staff, words) {
  staff.glyphs=staff.glyphs.map(g=>{
    if (g.label!=="gClef") return g;
    const gap=staff.gap;
    const below=words.some(w=>w.text.trim()==="8" && w.width>0 && w.width<gap*1.5 &&
      Math.abs(w.x+w.width/2-g.x)<gap*.65 && w.y>staff.bottom+1.6*gap && w.y<staff.bottom+3.5*gap);
    return below ? {...g,label:"gClef8vb"} : g;
  });
}

// Accept an explicit BPM heading above the first stave. Body lyrics, single
// numbers and competing suggestions are not tempo declarations.
function headingTempo(page) {
  const staff = page.staves[0];
  if (!staff) return;
  const words = (page.words || []).filter(w => w.y < staff.top - staff.gap && w.text.trim())
    .sort((a,b) => a.y-b.y || a.x-b.x);
  const lines = [];
  for (const word of words) {
    if (!lines.length || word.y - lines.at(-1)[0].y > staff.gap * .4) lines.push([]);
    lines.at(-1).push(word);
  }
  const values = new Set();
  for (const line of lines) {
    const text = line.sort(byX).map(w=>w.text.trim()).join(" ");
    for (const match of text.matchAll(/(?:^|[\s·|,(])(\d{2,3})\s*BPM(?=$|[\s·|,)])/gi)) {
      const bpm = Number(match[1]);
      if (bpm >= 36 && bpm <= 260) values.add(bpm);
    }
  }
  return values.size === 1 ? [...values][0] : undefined;
}

export function readNotationPages(pages, {previousMeter, previousFifths, signal, practice=false}={}) {
  const practiceSystems=[];
  const tracks = {};
  const keyChanges=[], measureStarts=[], lyricItems=[], writtenHarmony=[];
  const continuations=new Set(), ties=new Map();
  let outgoing=[], priorVocalStaff=null, priorStaffCount=0;
  let firstFifths, currentFifths=previousFifths ?? 0;
  let firstMeter, meter=previousMeter, bars=0, quarter=0, lineState=[];
  const rhythmReviewMeasures=[];
  let timingChanges=false, hasRepeats=false, hasOrnaments=false, cueNoteCount=0;
  let bpm;
  for (const page of pages) {
    signal?.throwIfAborted();
    hasRepeats ||= page.glyphs.some(g=>g.label==='repeatDots' || g.label==='repeatDot');
    hasOrnaments ||= page.glyphs.some(g=>g.label.startsWith('ornament') || g.label==='arpeggiato');
    cueNoteCount+=page.glyphs.filter(g=>g.size==='cue' && isHead(g)).length;
    // A metronome mark specifies both the beat unit and the number of beats.
    for(const mark of page.glyphs.filter(g=>/^metNote(Quarter|Half|8th)Up$/.test(g.label))) {
      const gap=page.staves[0]?.gap || 4;
      const words=(page.words || []).filter(w=>w.x>=mark.x-gap && w.x<=mark.x+8*gap &&
        Math.abs(w.y-mark.y)<2*gap).sort(byX);
      const equals=words.find(w=>w.text.includes('='));
      const number=words.map(w=>w.text).join(' ').match(/=\s*(\d{2,3})\b/);
      if (!number) continue;
      const dotted=page.glyphs.some(g=>(g.label==='metAugmentationDot' || g.label==='augmentationDot') &&
        g.x>mark.x && g.x<=Math.min(equals.x+gap*.25,mark.x+2.5*gap) && Math.abs(g.y-mark.y)<=1.7*gap);
      const quarters=mark.label==='metNoteHalfUp' ? 2 : mark.label==='metNote8thUp' ? .5 : 1;
      // The Studio score stores an integer quarter-note BPM.
      const value=Math.round(Number(number[1])*quarters*(dotted ? 1.5 : 1));
      if (value>=36 && value<=260) {
        if (bpm && bpm!==value) timingChanges=true;
        bpm ??= value;
      }
    }
    const systems = pageSystems(page);
    for (let sysIdx = 0; sysIdx < systems.length; sysIdx++) {
      const system = systems[sysIdx];
      const nextSystemTop = systems[sysIdx + 1]?.[0]?.top ?? null;
      const first = system[0], gap=first.gap;
      const sounding=[], systemStart=quarter, systemBars=[];
      if (practice) for (const staff of system) markOctaveClefs(staff,page.words || []);
      let edges = barEdges(first);
      if (system.length > 1) {
        // An isolated note stem can run exactly from line one to line five.
        // Parallel parts on a connected system share the printed bar columns.
        const otherEdges = system.slice(1).map(barEdges);
        const shared = edges.filter((x,i) => i === 0 || i === edges.length - 1 ||
          otherEdges.every(row => row.some(other => Math.abs(x-other) < .45*gap)));
        // A system containing only one bar has no internal column to confirm.
        // A cross-staff stroke at both margins still establishes its full span.
        const outer = system.at(-1);
        const spansSystemAt = x => first.barlines.some(line => Math.abs(line.x1-x) < gap &&
          yLow(line) <= first.top + gap*.35 && yHigh(line) >= outer.bottom - gap*.35);
        if (shared.length > 2 || (spansSystemAt(edges[0]) && spansSystemAt(edges.at(-1)))) edges = shared;
      }
      const states = system.map((st,i)=>({bottom:lineState[i]?.bottom,
        fifths:lineState[i]?.fifths ?? currentFifths}));
      for (let i=0;i<edges.length-1;i++) {
        const left=edges[i],right=edges[i+1];
        const symbols=system.map(st=>st.glyphs.filter(g=>g.x>=left && g.x<right));
        const events=[];
        const flagsAcrossStaves=symbols.flat().filter(g => /^flag(8th|16th|32nd|64th)/.test(g.label));
        const signatures=[];
        for (const [j,st] of system.entries()) {
          const s=symbols[j], state=states[j], clef=s.find(isClef);
          const firstNote=s.find(g=>isHead(g)||isRest(g))?.x ?? Infinity;
          if (clef && clef.x<firstNote) state.bottom=bottomAtClef(st,clef);
          if (state.bottom==null) {
            if (!s.some(isHead)) continue;
            throw Object.assign(Error('Could not identify the printed clef for a staff with notes.'),{pageNumber:page.pageNumber});
          }
          const sigWords=(page.words || []).filter(w=>w.x>=(clef?.x ?? left) && w.x<firstNote);
          const writtenMeter=meterAt(s.filter(g=>g.x < firstNote && timeLabel(g)),st,sigWords);
          if (writtenMeter) meter=writtenMeter;
          const sig=readSignature(st,s,state.bottom,left,firstNote,state.fifths);
          if(sig.fifths!==null) state.fifths=sig.fifths;
          signatures.push(state.fifths);
          const onStaff = page.segments.filter(l => Math.max(l.x1,l.x2)>=left-gap && Math.min(l.x1,l.x2)<=right+gap &&
            yHigh(l)>=st.top-10*gap && yLow(l)<=st.bottom+10*gap && !st.barlines.includes(l));
          events.push(...staffEvents(st,s,onStaff,{...sig,current:state.fifths},state,j,flagsAcrossStaves,practice));
        }
        if (!events.length && (i===0 || i===edges.length-2)) continue;
        if (!signatures.length && !events.length) continue;
        currentFifths=signatures[0] ?? currentFifths;
        if (firstFifths===undefined) firstFifths=currentFifths;
        if (!keyChanges.length || keyChanges.at(-1).fifths!==currentFifths) keyChanges.push({onset_q:quarter,measure:bars+1,fifths:currentFifths});
        if (!meter) {
          const guessed = firstBarDuration(events,gap,practice);
          meter = Math.abs(guessed - 3) < 0.05 ? '3/4' : Math.abs(guessed - 2) < 0.05 ? '2/4' : Math.abs(guessed - 6) < 0.05 ? '6/8' : '4/4';
        }
        if (!firstMeter) firstMeter=meter;
        else if (meter!==firstMeter) timingChanges=true;
        const [n,d]=meter.split('/').map(Number);
        const words=(page.words || []).filter(w=>w.x>=left && w.x<right &&
          w.y>=first.top-gap*7 && w.y<=system.at(-1).bottom+gap*7);
        applyTuplets(events,words,gap);
        // A double bar can close a short section and introduce a new pickup.
        // Require agreement of the written durations across independent staves.
        const doubleBarAt = edge => first.barlines.some(line => line.x1 > edge + .2*gap &&
          line.x1 < edge + 1.2*gap);
        const besideDoubleBar = system.length > 1 && (doubleBarAt(left) || doubleBarAt(right));
        const durations = besideDoubleBar ? system.map((_,j) => {
          const staffEvents = events.filter(e => e.staff === j);
          return staffEvents.reduce((total,e) => total + e.dur, 0);
        }) : [];
        const partial = durations[0] > 0 && durations[0] < n*4/d &&
          durations.every(value => Math.abs(value - durations[0]) < .001);
        const barLength = partial ? durations[0] : n*4/d;
        const {columns,length,uncertain}=schedule(events,gap,barLength,!bars&&!previousMeter);
        if (uncertain) rhythmReviewMeasures.push(bars+1);
        for (const c of columns) {
          for (const event of c.events) {
            const onset = event.onset ?? c.onset;
            for (const note of event.notes) {
              const entry={midi:note.midi,onset_q:quarter+onset,
                dur_q:Math.min(event.dur,length-onset),velocity:80};
              if (practice) entry.stem = event.voice==="up" ? 1 : event.voice==="down" ? -1 : 0;
              sounding.push({x:note.x,y:note.y,staff:event.staff,event:entry});
            }
          }
        }
        systemBars.push({left, right, startQ: quarter, lengthQ: length});
        measureStarts.push(quarter);
        quarter+=length;
        bars++;
      }
      writtenHarmony.push(...printedHarmony(page,first,systemBars,sounding));
      const sungStaves = new Set();
      lyricItems.push(...extractSystemLyrics(page, system, nextSystemTop, systemBars, sungStaves));
      const labelled = system.filter(st => (page.words || []).some(word =>
        word.x < st.left && word.x > st.left - 20*gap && word.y >= st.top - gap && word.y <= st.bottom + gap &&
        /^(?:voice|vocal|singer|singstimme|voix|soprano|mezzo[- ]soprano|tenor|baritone|contralto)$/i.test(word.text.trim())));
      let vocal = labelled.length === 1 ? system.indexOf(labelled[0]) :
        sungStaves.size === 1 ? [...sungStaves][0] : null;
      if (vocal == null && !labelled.length && !sungStaves.size && system.length === priorStaffCount) vocal = priorVocalStaff;
      for (const note of sounding) {
        const staff = note.staff;
        let role;
        if (vocal != null) role = staff === vocal ? 'lead' :
          staff === system.length - 1 && (vocal === 0 || states[staff].bottom < 24) ? 'bass' : 'counter';
        else role = staff === 0 ? (system.length === 1 && states[0].bottom < 24 ? 'bass' : 'lead') :
          staff === system.length - 1 ? 'bass' : 'counter';
        (tracks[role] ||= []).push(note.event);
      }
      if (practice && quarter>systemStart) {
        markUnisons(sounding);
        const staves=system.map(st=>({label:staffName(st,page.words || []),notes:[]}));
        for (const note of sounding) staves[note.staff].notes.push(note.event);
        practiceSystems.push({startQ:systemStart,endQ:quarter,staves});
      }
      priorVocalStaff = vocal;
      priorStaffCount = system.length;
      const arcs=(page.curves || []).filter(a=>a.y1>=first.top-6*gap && a.y1<=system.at(-1).bottom+6*gap);
      const used=matchTies(arcs,sounding,gap,ties,continuations);
      const firstNotes=sounding.filter(n=>Math.abs(n.event.onset_q-systemStart)<.008);
      const incoming=edgeTies(arcs,used,firstNotes,gap,first.left,true);
      for (const end of incoming) {
        const start=outgoing.find(n=>n.staff===end.staff && n.event.midi===end.event.midi &&
          (!n.unison || !end.unison || n.event.stem===end.event.stem) &&
          !ties.has(n.event) && Math.abs(n.event.onset_q+n.event.dur_q-end.event.onset_q)<.008);
        if (start && !continuations.has(end.event)) {
          ties.set(start.event,end.event); continuations.add(end.event);
        }
      }
      const lastNotes=sounding.filter(n=>Math.abs(n.event.onset_q+n.event.dur_q-quarter)<.008);
      outgoing=edgeTies(arcs,used,lastNotes,gap,first.right,false);
      lineState=states;
    }
  }
  // A notated metronome with an explicit beat unit takes priority.
  if (!bpm && pages[0]?.pageNumber !== undefined && pages[0].pageNumber === 1) bpm = headingTempo(pages[0]);
  sustainTies(ties,continuations);
  for (const role of Object.keys(tracks)) tracks[role]=tracks[role].filter(n=>!continuations.has(n));
  if (!Object.values(tracks).some(notes=>notes.length)) throw Error('Could not identify pitched notes on the printed staves.');
  for (const system of practiceSystems) {
    for (const staff of system.staves) {
      staff.notes=staff.notes.filter(n=>!continuations.has(n)).sort((a,b)=>a.onset_q-b.onset_q);
    }
  }
  const lyrics = formatPdfLyricItems(lyricItems);
  return {...(practice ? {practiceSystems} : {}),bpm:bpm || 120,meter:firstMeter,finalMeter:meter,bars,tracks,fifths:firstFifths,
    finalFifths:currentFifths,keyChanges,measureStarts,writtenHarmony,lengthQ:quarter,timingChanges,rhythmReviewMeasures,rhythmReviewBars:rhythmReviewMeasures.length,tempoWritten:Boolean(bpm),tiedContinuations:continuations.size,hasRepeats,hasOrnaments,cueNoteCount,lyrics,lyricItems};
}
