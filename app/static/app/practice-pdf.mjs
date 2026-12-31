/* Convert local PDF notation into Studio's ordinary editable practice parts.
   PDF glyphs have no voice IDs. Stems belong to the written line even during
   crossings. Never split a single-stem chord just by sorting its pitches. */
import {readPdf} from "./local-pdf.mjs?v=1.3.2";

const METERS = new Set(["4/4","2/4","3/4","5/4","6/8","9/8","12/8"]);
const SATB = ["Soprano","Alto","Tenor","Bass"];
const BY_START = (a,b) => a.onset_q - b.onset_q || b.midi - a.midi;
const clean = name => String(name || "").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ")
  .replace(/\s+/g," ").trim().slice(0,60);
const EPS = 1/480;
const partLimit = "Practice supports 12 lines. Export a smaller group of staves and try again.";
const layoutError = "The staff layout changes in this score. Choose an excerpt with the same staves throughout, or import MusicXML.";

// Group only near-simultaneous onsets. Separate voices may move at different
// times, so a held note in the other voice counts as concurrent evidence too.
function columns(notes) {
  const result = [];
  for (const n of notes) {
    if (!result.length || n.onset_q - result.at(-1)[0].onset_q > EPS) result.push([]);
    result.at(-1).push(n);
  }
  return result;
}

function splitEvidence(cols) {
  let upEnd = -1, downEnd = -1, pairs = 0, marked = 0;
  for (const col of cols) {
    const onset = col[0].onset_q;
    let up = false, down = false;
    for (const n of col) {
      if (n.stem === 1) {
        up = true;
        upEnd = Math.max(upEnd,n.onset_q+n.dur_q);
      } else if (n.stem === -1) {
        down = true;
        downEnd = Math.max(downEnd,n.onset_q+n.dur_q);
      }
    }
    if (up || down) marked++;
    if ((up && down) || (up && downEnd > onset+.04) || (down && upEnd > onset+.04)) pairs++;
  }
  // A single offset chord or an accidental overlap is insufficient evidence.
  return pairs >= 2 && (pairs >= 4 || pairs * 4 >= marked);
}

function labelFor(label) {
  const match = /^(s(?:oprano)?|a(?:lto)?|t(?:enor)?|b(?:ass)?)\.?$/i.exec(label);
  return match ? SATB["satb".indexOf(match[1][0].toLowerCase())] : label;
}

function assign(staff, index, review) {
  const cols = columns(staff.notes.sort(BY_START));
  const base = staff.label || "Staff " + (index + 1);
  if (!splitEvidence(cols)) {
    if (cols.some(col => col.length > 1)) review.combined = true;
    return [{name:labelFor(base),source_label:"Staff " + (index+1),notes:staff.notes}];
  }
  const up = [], down = [];
  for (const col of cols) {
    const unknown = [];
    let hasUp = false, hasDown = false;
    for (const note of col) {
      if (note.stem === 1) { up.push(note); hasUp = true; }
      else if (note.stem === -1) { down.push(note); hasDown = true; }
      else unknown.push(note);
    }
    if (!unknown.length) continue;
    // Whole notes have no stems. Continue a demonstrated two-voice texture
    // through paired whole notes. Report this inference for audition.
    review.inferred.add(1 + Math.floor((col[0].onset_q + EPS) / review.bar));
    if (col.length === 2 && unknown.length === 2 && unknown.every(n => n.dur_q >= 4-EPS)) {
      up.push(unknown[0]); down.push(unknown[1]);
    } else if (col.length === 2 && unknown.length === 1 && (hasUp || hasDown)) {
      (hasUp ? down : up).push(unknown[0]);
    } else {
      // There is no defensible voice identity for this material. Preserve
      // the entire staff rather than dropping notes or inventing an entrance.
      review.combined = true;
      return [{name:base,source_label:"Staff " + (index+1),notes:staff.notes}];
    }
  }
  const pair = base.replace(/[\s.+/&,-]/g,"").toLowerCase();
  const names = ["sa","sopranoalto"].includes(pair) ? SATB.slice(0,2) :
    ["tb","tenorbass"].includes(pair) ? SATB.slice(2) : null;
  return [up,down].map((notes,i) => ({
    name:names?.[i] || (base + " · Voice " + (i+1)),
    source_label:"Staff " + (index+1) + (i ? " · Stems down" : " · Stems up"),notes
  }));
}

function mergeSystems(decoded, review) {
  const systems = decoded.practiceSystems || [];
  if (!systems.length || decoded.pdfReview.unsplit) {
    review.combined = true;
    return Object.entries(decoded.tracks).filter(([,notes]) => notes.length)
      .map(([name,notes]) => ({name:name[0].toUpperCase()+name.slice(1),source_label:"Combined staff",notes}));
  }
  const count = systems[0].staves.length;
  if (!count || count > 12) throw Error(partLimit);
  const staves = Array.from({length:count},() => ({label:"",notes:[]}));
  for (const system of systems) {
    if (system.staves.length !== count) throw Error(layoutError);
    if (system.uncertain) review.combined = true;
    for (const [i,staff] of system.staves.entries()) {
      const dest = staves[i];
      const label = labelFor(clean(staff.label));
      if (!dest.label) dest.label = label;
      if (label && label !== dest.label && staves.some((st,j) => j !== i && st.label === label))
        throw Error(layoutError);
      for (const n of staff.notes) dest.notes.push(n);
    }
  }
  const lines = staves.map((staff,i) => assign(staff,i,review));
  if (count === 2 && lines.every(pair => pair.length === 2) &&
      staves.every(s => !s.label || /^(upper|lower|treble|bass|sa|tb|sopranoalto|tenorbass)$/i.test(s.label.replace(/[\s.+/&,-]/g,"")))) {
    // A conventional two-staff choral score is a suggestion, not proof.
    lines.flat().forEach((line,i) => { line.name = SATB[i]; });
    review.satb = true;
  }
  return lines.flat().filter(line => line.notes.length);
}

function numbered(noun,values) {
  const unique = [...new Set(values)].sort((a,b)=>a-b);
  return noun + (unique.length === 1 ? " " : "s ") + unique.slice(0,8).join(", ") + (unique.length > 8 ? " and others" : "");
}

export function practiceFromScore(decoded,title) {
  const pdf = decoded.pdfReview;
  if (pdf.mixedMeter) throw Error("Choose a section with a single time signature for practice.");
  const meter = decoded.meter === "2/2" ? "4/4" : decoded.meter;
  if (!METERS.has(meter)) throw Error("Unsupported meter. Try the regular sheet music importer.");
  const [n,d] = meter.split("/").map(Number);
  const bar = n*4/d;
  const review = {inferred:new Set(),bar};
  const lines = mergeSystems(decoded,review);
  if (!lines.length) throw Error("No readable parts. Try a clearer PDF or MusicXML.");
  if (lines.length > 12) throw Error(partLimit);
  let total = 0, end = 0;
  const names = new Set();
  const parts = lines.map((line,i) => {
    if (line.notes.length > 8000 || (total += line.notes.length) > 12000)
      throw Error("Too many notes. Choose a shorter PDF excerpt.");
    const notes = line.notes.map(({midi,onset_q,dur_q,velocity}) => {
      if (!Number.isInteger(midi) || midi < 0 || midi > 127 || !Number.isFinite(onset_q) ||
          onset_q < 0 || !Number.isFinite(dur_q) || dur_q <= 0)
        throw Error("Some notes could not be timed. Try a clearer score or MusicXML.");
      end = Math.max(end,onset_q+dur_q);
      return {midi,onset_q,dur_q,velocity:Math.max(1,Math.min(127,Math.round(Number(velocity) || 80)))};
    });
    const base = clean(line.name) || "Part " + (i+1);
    let name = base, suffix = 1;
    while (names.has(name.toLowerCase())) name = base.slice(0,48)+" ("+(++suffix)+")";
    names.add(name.toLowerCase());
    return {id:"part_"+(i+1),name,source_label:line.source_label,role:"counter",
      patch:"piano",pan:0,volume:.9,notes};
  });
  const starts = pdf.measureStarts || [];
  const pickup = starts[1], length = decoded.lengthQ;
  const cleanOpening = !pdf.skippedScans?.length && !pdf.missingStaffMeasures?.length &&
    !pdf.unsplit && !review.combined && !pdf.rhythmMeasures?.some(i => i !== 1);
  // Keep the written pickup only when independent staves establish it
  // and all subsequent printed barlines share a single regular spacing.
  const verifiedPickup = cleanOpening && starts.length === decoded.bars && starts[0] === 0 &&
    pickup > EPS && pickup < bar-EPS && starts.slice(1).every((q,i) => Math.abs(q-pickup-i*bar) < EPS) &&
    Number.isFinite(length) && length >= end-EPS && length > starts.at(-1) && length <= starts.at(-1)+bar+EPS &&
    (!pdf.scanPages?.length || (decoded.practiceSystems?.[0]?.staves.length >= 2 &&
      decoded.practiceSystems[0].staves.every(staff => staff.notes.some(note => note.onset_q < pickup-EPS))));
  const bars = verifiedPickup ? Math.ceil((length-EPS)/bar) : Math.max(decoded.bars,Math.ceil((end-.000001)/bar));
  if (!Number.isInteger(bars) || bars < 1 || bars > 512)
    throw Error("Choose a PDF excerpt with up to 512 bars.");
  const warnings = [];
  if (pdf.skippedScans?.length) warnings.push("Skipped " + numbered("page",pdf.skippedScans) + ". Check for missing music.");
  if (pdf.scanPages?.length) warnings.push("Scanned music can miss notes or shift rhythms. Check against the page before practicing.");
  if (pdf.missingStaffMeasures?.length) warnings.push("Check for missing parts in "+numbered("bar",pdf.missingStaffMeasures)+
    ". A staff may be missing. If you cannot find every line, try MusicXML or separate MIDI tracks.");
  if (review.combined) warnings.push("Some voices could not be separated. Use MusicXML or separate MIDI tracks for individual lines.");
  if (review.satb) warnings.push("Suggested SATB from the printed stems. Listen and correct the names.");
  if (review.inferred.size) warnings.push("Check inferred voices in "+numbered("bar",review.inferred)+".");
  if (pdf.rhythmMeasures?.length) warnings.push("Check timing in "+numbered("bar",pdf.rhythmMeasures)+".");
  if (pdf.repeats) warnings.push("Repeats are played as written once.");
  if (verifiedPickup) warnings.push("Check the pickup before bar 1 against the printed score.");
  else if (pdf.measureStarts?.some((start,i)=>Math.abs(start-i*bar)>.01))
    warnings.push("A partial measure may shift bar numbers.");
  const bpm = Math.max(36,Math.min(260,Math.round(decoded.bpm || 120)));
  if (!pdf.tempoWritten || decoded.timingChanges || bpm !== decoded.bpm)
    warnings.push("Steady guide tempo "+bpm+" BPM. Adjust it in Practice.");
  if (!warnings.length) warnings.push("Check each line against the printed score.");
  const fifths = pdf.signatures?.[0]?.fifths;
  const keys = pdf.signatures?.[0]?.mode === "minor"
    ? ["Abm","Ebm","Bbm","Fm","Cm","Gm","Dm","Am","Em","Bm","F#m","C#m","G#m","D#m","A#m"]
    : ["Cb","Gb","Db","Ab","Eb","Bb","F","C","G","D","A","E","B","F#","C#"];
  const key = keys[fifths+7] || "auto";
  return {ok:true,session:{
    title:clean(title) || "PDF rehearsal", practice:true, pdf_parts:true, practice_ppq:960,
    suggest_satb:parts.length===4 && !review.satb && parts.some((p,i)=>p.name!==SATB[i]),
    meter,bpm,bars,key,tracks:{},custom_parts:parts,
    ...(verifiedPickup ? {practice_pickup:{meter, quarters:pickup, bars:starts.length-1, end:length}} : {}),
    quantize:{grid:"0",strength:0,humanize:0,legato_lead:false}
  },summary:{warnings}};
}

export async function readPracticePdf(file,{signal,onProgress}={}) {
  if (!file.size || file.size > 25*1024*1024) throw Error("Choose a nonempty PDF up to 25 MB.");
  const decoded = await readPdf(file,{signal,onProgress,practice:true});
  signal?.throwIfAborted();
  return practiceFromScore(decoded,file.name.replace(/\.pdf$/i,""));
}
