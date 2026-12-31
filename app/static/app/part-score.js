/* Rehearsal reader. Project tracks, mix groups and written staves are separate:
   even grouped singers keep their own notes at a crossing or a unison. */
window.ElePartScore = function (options) {
  "use strict";
  const {dom, el, state, choose, jump, drawTimeline} = options;
  const sheet = window.EleSheetLive, VF = window.Vex?.Flow;
  const paper = el("paper"), follow = el("follow"), title = el("score-info");
  const hint = title.textContent, ink = "#1c252b", numberLane = 18;
  const views = Array.from(el("reader").querySelectorAll("[data-practice-view]"));
  const playhead = dom.make("span","pr-playhead");
  let view = "score", following = true, active = -1, position = 0, target = 0;
  let lines = [], shown = [], measures = [], systems = [], selection = "", total = 0;
  let loopStart = 0, loopEnd = 0, leadingRest = 0;
  let meter, key, width = 0, scale = 1, frame = 0, observer, unavailable = false;

  function clear() {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    observer = null;
    playhead.remove();
    for (const s of systems) if (s.canvas) s.canvas.width = 0;
    paper.replaceChildren();
    measures = [];
    systems = [];
    active = -1;
  }
  function close() {
    clear();
    lines = shown = [];
    width = total = position = 0;
    selection = "";
    unavailable = false;
    view = "score";
    setFollow(true);
  }
  function fail() {
    // A malformed or unsupported notation must never block audio or exports.
    unavailable = true;
    clear();
    switchView("timeline");
  }
  function refresh(groups, bars, pickup = 0) {
    clear();
    total = bars + Number(!!pickup);
    unavailable = false;
    if (!groups.length) return close();
    try {
      if (!VF || !sheet?.collectBeamsAndTuplets || !window.IntersectionObserver || bars > 512) throw new Error("Notation unavailable");
      const tracks = groups.flatMap(group => group.ids.map(id => ({group, track:state.tracks[id]})));
      meter = sheet.parseMeterInfo(dom.byId("ms-meter-only").value);
      // Align just the displayed score with its printed bar lines. The
      // playback, export and saved project have no extra rest at the start.
      leadingRest = pickup ? meter.qPerBar - pickup : 0;
      key = sheet.detectKeyFromNotes(tracks.flatMap(({track}) => track.notes),dom.byId("web-midi-key").value);
      // Guard against very large sustained clusters before expanding across barlines.
      let segments = 0;
      lines = tracks.map(({track,group}) => {
        let low = 127, high = 0, sum = 0;
        for (const note of track.notes) {
          segments += 1 + Math.floor(note.dur_q / meter.qPerBar);
          low = Math.min(low,note.midi);
          high = Math.max(high,note.midi);
          sum += note.midi;
        }
        if (segments > 100000 || low < 21 || high > 108) throw new Error("Use timeline");
        const clef = sum / track.notes.length < 60 ? "bass" : "treble";
        const notes = track.notes.map(note => ({...note, onset_q:note.onset_q+leadingRest, staffOverride:clef}));
        const score = sheet.transcribeScoreModel({
          bars:total, meter:meter.str, key:key.vf, quantizeGrid:"0", tracks:[{id:track.id,notes}]
        });
        const name = group.ids.length > 1 ? track.displayName || track.name || track.id : group.name;
        const above = Math.max(0,high - (clef === "bass" ? 62 : 81));
        const below = Math.max(0,(clef === "bass" ? 40 : 59) - low);
        return {name, group, clef, above:above*3, height:98+(above+below)*3,
          music:score.measures.map(m => m[clef])};
      });
      selection = el("part").value;
      switchView(view);
    } catch (_) { fail(); }
  }

  function switchView(next) {
    view = next;
    const timeline = next === "timeline";
    for (const button of views) {
      button.setAttribute("aria-pressed",String(button.dataset.practiceView === next));
      button.disabled = unavailable && button.dataset.practiceView !== "timeline";
    }
    paper.hidden = follow.hidden = timeline;
    el("timeline").hidden = !timeline;
    title.textContent = unavailable ? "Staff notation is unavailable for this piece. Use the timeline and bar numbers to rehearse."
      : timeline ? "Select a line to change your part. Tap a bar number to jump." : hint;
    if (timeline) {
      clear();
      drawTimeline();
    } else {
      layout();
    }
  }
  for (const button of views) button.onclick = () => switchView(button.dataset.practiceView);

  // Allocate horizontal space to rhythmic events, accounting for accidentals
  // shared across simultaneous voices. The clef and key are repeated per line.
  function weight(bar) {
    const ticks = new Map();
    for (const line of shown) {
      const m = line.music[bar];
      for (const event of m.voice1.concat(m.voice2 || [])) {
        const accidental = event.notes.some(n => n.spelled.displayAcc);
        ticks.set(event.startTick,Math.max(ticks.get(event.startTick) || 0,accidental ? 37 : 25));
      }
    }
    return Math.max(105,30 + Array.from(ticks.values()).reduce((a,b) => a+b,0));
  }
  function layout() {
    const w = paper.clientWidth;
    if (!lines.length || !w || paper.hidden) return;
    const anchor = !following && systems.find(s => s.element.offsetTop + s.element.offsetHeight > paper.scrollTop);
    clear();
    width = w;
    scale = Math.max(.64,Math.min(1,w/570));
    shown = lines.filter(line => view === "score" || line.group.id === selection);
    const label = w < 490 ? 58 : 96;
    const room = (w - label - 8) / scale;
    const weights = Array.from({length:total},(_,bar) => weight(bar));
    const fragment = document.createDocumentFragment();
    for (let first = 0; first < total;) {
      const lead = 42 + (first ? 0 : 28) + Math.abs(key.fifths)*11;
      let required = lead, end = first;
      while (end < total && end - first < 6 && (end === first || required+weights[end] <= room)) {
        required += weights[end++];
      }
      // Avoid a stretched final system when the last two lines can be balanced.
      const lastLead = 42 + Math.abs(key.fifths)*11;
      let rest = lastLead;
      if (end < total && total-end < end-first-1) {
        for (let j=end; j<total; j++) rest += weights[j];
        while (total-end < end-first-1 && rest + weights[end-1] <= room) {
          rest += weights[--end];
          required -= weights[end];
        }
      }
      const musicWidth = Math.max(room,required);
      const factor = (musicWidth-lead)/(required-lead);
      const ratio = scale * room/musicWidth;
      const element = dom.make("div","pr-system");
      const system = {element, first, end, ratio, label, rows:[], bars:[]};
      let y = 0;
      for (const line of shown) {
        const button = dom.make("button","pr-voice");
        button.appendChild(dom.make("span","",line.name));
        button.type = "button";
        // The part menu is the keyboard equivalent of the repeated staff labels.
        button.tabIndex = -1;
        button.title = "Select " + line.group.name;
        button.setAttribute("aria-label",button.title + " · " + line.name);
        button.style.top = numberLane + y*scale + "px";
        button.style.height = line.height*scale + "px";
        button.style.width = label + "px";
        button.onclick = () => choose(line.group.id);
        element.appendChild(button);
        system.rows.push({line, button, y:y+line.above});
        y += line.height;
      }
      system.height = numberLane + y*scale;
      element.style.height = system.height + "px";
      let x = 0;
      for (let i=first; i<end; i++) {
        const span = weights[i]*factor + (i === first ? lead : 0);
        const button = dom.make("button","pr-measure");
        button.type = "button";
        button.tabIndex = -1;
        button.dataset.index = i;
        const number = leadingRest ? i : i+1;
        button.setAttribute("aria-label",number ? "Jump to bar " + number : "Jump to pickup");
        button.appendChild(dom.make("span","",number ? String(number) : "Pickup"));
        button.style.left = label + x*ratio + "px";
        button.style.width = span*ratio + "px";
        button.onclick = () => { setFollow(true); jump(Math.max(0,i*meter.qPerBar-leadingRest)); reveal(); };
        element.appendChild(button);
        const bar = {system, button, index:i, x, span};
        measures.push(bar);
        system.bars.push(bar);
        x += span;
      }
      systems.push(system);
      fragment.appendChild(element);
      first = end;
    }
    paper.appendChild(fragment);
    if (anchor && measures[anchor.first]) paper.scrollTop = measures[anchor.first].system.element.offsetTop;
    target = paper.scrollTop;
    updateSelection();
    loop(loopStart,loopEnd);
    tick(position);
    // Keep just the viewport and adjacent systems in bitmap memory on phones.
    const byElement = new Map(systems.map(s => [s.element,s]));
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.target.isConnected || !byElement.has(entry.target)) continue;
        const system = byElement.get(entry.target);
        if (entry.isIntersecting) {
          if (!system.canvas) {
            try { engrave(system); } catch (_) { return fail(); }
            tick(position);
          }
        } else if (system.canvas) {
          system.canvas.width = 0;
          system.canvas.remove();
          system.canvas = null;
        }
      }
    },{root:paper, rootMargin:"55% 0px"});
    for (const s of systems) observer.observe(s.element);
  }

  function engrave(system) {
    const canvas = system.canvas = dom.make("canvas");
    const density = Math.min(2.5,window.devicePixelRatio || 1,4096/Math.max(width,system.height));
    canvas.width = Math.ceil(width*density);
    canvas.height = Math.ceil(system.height*density);
    canvas.setAttribute("aria-hidden","true");
    const ctx = canvas.getContext("2d");
    ctx.scale(density,density);
    ctx.translate(system.label,numberLane);
    ctx.scale(system.ratio,scale);
    const vf = new VF.CanvasContext(ctx);
    vf.setFillStyle(ink);
    vf.setStrokeStyle(ink);
    const ties = new Map();
    for (const bar of system.bars) {
      const formatter = new VF.Formatter(), all = [], beams = [], tuplets = [], notes = [];
      const staves = [];
      for (const {line,y} of system.rows) {
        const stave = new VF.Stave(bar.x,y-10,bar.span);
        if (bar.index === system.first) {
          stave.addClef(line.clef);
          if (key.fifths) stave.addKeySignature(key.vf);
          if (bar.index === 0) stave.addTimeSignature(meter.str);
        }
        if (bar.index === total-1) stave.setEndBarType(VF.Barline.type.END);
        stave.setContext(vf).draw();
        staves.push(stave);
        const part = line.music[bar.index];
        const voices = [part.voice1,part.voice2].filter(Boolean).map((timeline,idx) => {
          const stem = part.polyphonic ? (idx ? -1 : 1) : 0;
          const built = sheet.createVfTickablesForTimeline(VF,line.clef,timeline,stem,ink);
          sheet.collectBeamsAndTuplets(VF,built,stem,meter.beatTicks,ink,beams,tuplets);
          const voice = new VF.Voice({num_beats:meter.num,beat_value:meter.den}).setStrict(false);
          voice.addTickables(built.tickables);
          all.push(voice);
          notes.push({line,stave,voice,built});
          return voice;
        });
        formatter.joinVoices(voices);
      }
      const start = Math.max(...staves.map(s => s.getNoteStartX()));
      for (const stave of staves) stave.setNoteStartX(start);
      formatter.format(all,Math.max(38,bar.x+bar.span-start-12));
      const points = new Map([[0,start+4],[meter.barTicks,bar.x+bar.span-3]]);
      for (const {line,stave,voice,built} of notes) {
        voice.draw(vf,stave);
        for (const {item,vfNote,isRest} of built.records) {
          if (item.kind !== "ghost" && !item.fullBarRest) points.set(item.startTick,vfNote.getAbsoluteX()+5);
          if (isRest) continue;
          item.notes.forEach((note,j) => {
            const id = line.group.id + ":" + note.trackId + ":" + note.noteId;
            const prev = ties.get(id);
            if (note.tiePrev) {
              new VF.StaveTie({first_note:prev?.note || null, last_note:vfNote,
                first_indices:[prev?.j ?? j], last_indices:[j]}).setContext(vf).draw();
            }
            if (note.tieNext && bar.index === system.end-1 && item.endTick >= meter.barTicks) {
              new VF.StaveTie({first_note:vfNote, last_note:null, first_indices:[j], last_indices:[j]}).setContext(vf).draw();
            }
            if (note.tieNext) ties.set(id,{note:vfNote,j});
            else ties.delete(id);
          });
        }
      }
      for (const item of beams.concat(tuplets)) item.setContext(vf).draw();
      bar.anchors = Array.from(points,([tick,x]) => ({tick,x})).sort((a,b) => a.tick-b.tick);
    }
    system.element.prepend(canvas);
  }
  function updateSelection() {
    for (const system of systems) {
      for (const {line,button} of system.rows) {
        button.setAttribute("aria-pressed",String(line.group.id === selection));
      }
    }
  }
  function select(id) {
    if (id === selection) return;
    selection = id;
    if (view === "part") layout();
    else { updateSelection(); reveal(); }
  }
  function setFollow(on) {
    following = on;
    follow.setAttribute("aria-pressed",String(on));
    follow.textContent = on ? "Follow" : "Resume";
    follow.title = on ? "Stop following playback" : "Return to the current bar";
  }
  function reveal() {
    if (!following || !measures[active]) return;
    const s = measures[active].system;
    const top = s.element.offsetTop, h = paper.clientHeight;
    let next = top;
    if (s.height > h) {
      const row = s.rows.find(r => r.line.group.id === selection);
      if (row) next += Math.max(0,Math.min(s.height-h,row.button.offsetTop + (row.button.offsetHeight-h)/2));
    } else if (top >= paper.scrollTop && top + s.height <= paper.scrollTop+h) return;
    paper.scrollTop = next;
    target = paper.scrollTop;
  }
  function tick(q) {
    position = q;
    if (!measures.length) return;
    q += leadingRest;
    const bar = Math.min(total-1,Math.max(0,Math.floor(q/meter.qPerBar)));
    const m = measures[bar];
    if (bar !== active) {
      if (measures[active]) {
        measures[active].button.removeAttribute("aria-current");
        measures[active].button.tabIndex = -1;
      }
      active = bar;
      m.button.tabIndex = 0;
      m.button.setAttribute("aria-current","true");
      m.system.element.appendChild(playhead);
      reveal();
    }
    const x = sheet.interpolateXForTick(m.anchors,(q-bar*meter.qPerBar)*sheet.TPQ);
    playhead.style.transform = "translateX("+(m.system.label + m.system.ratio*(x || m.x))+"px)";
  }
  function loop(start,end) {
    loopStart = start;
    loopEnd = end;
    for (const m of measures) m.button.classList.toggle("in-loop",m.index >= start && m.index < end);
  }
  // One tab stop for a score of any length. Arrow keys browse before Enter seeks.
  paper.addEventListener("keydown",event => {
    if (event.altKey || event.metaKey || event.ctrlKey || !measures.length) return;
    const index = Number(event.target.dataset.index ?? active);
    const next = {ArrowLeft:index-1, ArrowRight:index+1, Home:0, End:total-1}[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    const button = measures[Math.max(0,Math.min(total-1,next))].button;
    button.focus({preventScroll:true});
    const row = button.parentElement;
    if (row.offsetTop < paper.scrollTop || row.offsetTop+row.offsetHeight > paper.scrollTop+paper.clientHeight) {
      setFollow(false);
      paper.scrollTop = row.offsetTop;
    }
  });
  follow.onclick = () => { setFollow(!following); reveal(); };
  paper.addEventListener("scroll",() => {
    if (following && Math.abs(paper.scrollTop-target) > 2) setFollow(false);
  },{passive:true});
  if (window.ResizeObserver) new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (paper.clientWidth && paper.clientWidth !== width) layout();
      else reveal();
    });
  }).observe(paper);
  return {refresh, close, tick, select, loop, resume:() => {setFollow(true); reveal();}};
};
