/* A reversible mix on top of Studio's tracks. Keep the original notes, mutes,
   velocities and identities intact when a singer changes what they hear. */
window.ElePartPractice = function (host) {
  "use strict";
  const { dom, state, tracks, bars, bpm, qpb, stop, play, seek, clean, snapshot, download, slug } = host;
  const el = key => dom.byId("ms-practice-" + key);
  const panel = el("panel"), review = el("review"), select = el("part");
  const modes = Array.from(panel.querySelectorAll("[data-practice-mix]"));
  const outputs = new Map();
  const stand = el("stand"), reader = el("reader"), expand = el("expand");
  const score = window.ElePartScore?.({dom,el,state,choose,jump,drawTimeline:draw});
  if (!score) {
    reader.querySelector(".pr-tools").hidden = el("paper").hidden = true;
    el("timeline").hidden = false;
    el("score-info").textContent = "The score did not load. Use the timeline or refresh Studio.";
  }
  let mix = "all", originalBpm = 0, groups = [], lastBar = 0, pending = null;
  // Rehearsal speed never changes the score, local draft or saved project.
  let rehearsalBpm = null;
  const tempoBpm = () => originalBpm === bpm() && rehearsalBpm !== null ? rehearsalBpm : bpm();
  let request = null, auditions = [], previewTimer = 0, paintFrame = 0;
  let visible = false, total = 1, perBar = 4, lineSignature = "";
  let pickup = 0, pieceEnd = 4;
  const barStart = bar => pickup + (bar-1)*perBar;
  const running = () => visible && groups.length > 0 && !host.lesson();
  const hasChoice = id => groups.some(group => group.id === id);
  const selected = tid => groups.some(g => g.id === select.value && g.ids.includes(tid));
  const level = tid => {
    if (!visible || mix === "all") return 1;
    if (mix === "minus") return selected(tid) ? 0 : 1;
    return selected(tid) ? 1 : (mix === "focus" ? 0.22 : 0);
  };
  const tell = message => { el("message").textContent = message || ""; };
  const bound = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));
  const nameOf = tr => tr.displayName || tr.name || tr.id;
  const loop = () => running() && el("loop").checked;
  function range() {
    const a = bound(el("from").value, 1, total);
    const b = bound(el("to").value, a, total);
    return loop() ? [barStart(a), Math.min(pieceEnd,barStart(b+1))] : [0, pieceEnd];
  }

  // One post-synth gain per line lets held notes follow changes with no reattack.
  function output(ctx, tid, destination) {
    if (!running()) return destination;
    let bus = outputs.get(tid);
    if (!bus || bus.context !== ctx) {
      bus = ctx.createGain();
      bus.gain.value = level(tid);
      bus.connect(destination);
      outputs.set(tid, bus);
    }
    return bus;
  }
  function clearBuses() {
    for (const bus of outputs.values()) bus.disconnect();
    outputs.clear();
  }
  function silent(tid) {
    const t = state.tracks[tid];
    return t.mute || t.volume === 0 || (!t.solo && tracks().some(id => state.tracks[id].solo));
  }
  function updateMix() {
    const group = groups.find(g => g.id === select.value);
    if (!group) return;
    if (groups.length === 1 && ["minus","focus"].includes(mix)) mix = "all";
    for (const button of modes) {
      button.setAttribute("aria-pressed", String(button.dataset.practiceMix === mix));
      button.disabled = groups.length === 1 && button.dataset.practiceMix !== "all" && button.dataset.practiceMix !== "solo";
    }
    for (const [id, bus] of outputs) {
      bus.gain.setTargetAtTime(level(id), bus.context.currentTime, 0.012);
    }
    for (const row of el("lines").children) {
      row.setAttribute("aria-pressed", String(row.dataset.track === select.value));
      row.dataset.level = String(level(row.dataset.track));
    }
    score?.select(group.id);
    const label = {all:"All parts", solo:group.name + " only", focus:group.name + " louder", minus:"Without " + group.name};
    el("mix-label").textContent = label[mix];
    const [a,b] = range();
    const from = Number(el("from").value), to = Number(el("to").value);
    score?.loop(from-1+Number(!!pickup), loop() ? to+Number(!!pickup) : 0);
    const band = el("region");
    band.setAttribute("x",String(1000*a/pieceEnd));
    band.setAttribute("width",loop() ? String(1000*(b-a)/pieceEnd) : "0");
    const muted = groups.some(g => g.ids.some(id => level(id) > 0 && silent(id)));
    el("span").textContent = (loop() ? "Bars " + from + " to " + to : "Whole piece") +
      " · " + tempoBpm() + " BPM" + (muted ? " · Check muted or solo tracks in the mixer" : "");
    el("bpm").value = tempoBpm();
    el("normal").textContent = "Original " + originalBpm;
    el("slower").title = "Set tempo to " + bound(originalBpm * .75,36,260) + " BPM";
    el("seek").max = pieceEnd;
    tick(state.playheadQ || 0);
  }
  function tick(q) {
    if (!visible) return;
    const bar = q < pickup ? 0 : Math.min(total, Math.floor((q-pickup)/perBar+1e-8) + 1);
    if (lastBar !== bar) {
      el("bar").textContent = bar ? "Bar " + bar + " of " + total : "Pickup before bar 1";
      el("seek").setAttribute("aria-valuetext", el("bar").textContent);
      lastBar = bar;
    }
    score?.tick(q);
    el("seek").value = q;
    const cursor = el("cursor");
    const pos = String(Math.max(0,Math.min(1000,1000*q/pieceEnd)));
    cursor.setAttribute("x1",pos);
    cursor.setAttribute("x2",pos);
    const action = state.playingBack ? "Pause" : "Play";
    if (el("play").textContent !== action) el("play").textContent = action;
  }
  function draw() {
    cancelAnimationFrame(paintFrame);
    paintFrame = requestAnimationFrame(() => {
      if (!visible || el("timeline").hidden) return;
      const ratio = Math.min(2,window.devicePixelRatio || 1);
      for (const [i, group] of groups.entries()) {
        const canvas = el("lines").children[i].querySelector("canvas");
        const w = canvas.width = Math.round(canvas.clientWidth * ratio);
        const h = canvas.height = Math.round(canvas.clientHeight * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx || !w) continue;
        const notes = group.ids.flatMap(id => state.tracks[id].notes);
        const low = notes.reduce((m,n) => Math.min(m,n.midi),127);
        const high = notes.reduce((m,n) => Math.max(m,n.midi),0);
        const scale = w / pieceEnd;
        ctx.fillStyle = "#344047";
        const stride = Math.max(1, Math.ceil(total / 64));
        for (let j = 0; j < total; j+=stride) ctx.fillRect(barStart(j+1)*scale,0,1,h);
        ctx.fillStyle = ["#aee0d4","#f4d582","#a6cafa","#e9b7bd"][i%4];
        for (const n of notes) {
          const y = high === low ? .5 : (high-n.midi)/(high-low);
          ctx.fillRect(n.onset_q*scale, .12*h + y*.65*h, Math.max(1, n.dur_q*scale-1.5*ratio), Math.max(2,h*.13));
        }
      }
    });
  }
  function choose(id) {
    if (!hasChoice(id)) return;
    select.value = id;
    updateMix();
    host.targetChanged();
  }
  function jump(q) {
    if (loop() && (q < range()[0] || q >= range()[1])) {
      el("loop").checked = false;
      updateMix();
    }
    seek(q);
    tick(state.playheadQ);
  }
  function refresh(force) {
    if (!visible) return;
    if (!groups.length || originalBpm !== bpm()) {
      originalBpm = bpm();
      rehearsalBpm = null;
    }
    const old = select.value, oldTotal = total;
    perBar = qpb();
    const timing = host.pickup?.();
    pickup = timing?.quarters || 0;
    total = timing?.bars || bars();
    pieceEnd = timing?.end || total*perBar;
    lastBar = -1;
    el("pickup").hidden = !timing;
    if (timing) el("offset").hidden = true;
    el("title").textContent = dom.byId("ms-title").value;
    el("from").max = el("to").max = total;
    if (!el("loop").checked && (force || oldTotal !== total)) el("to").value = total;
    el("from").value = bound(el("from").value,1,total);
    el("to").value = bound(el("to").value,Number(el("from").value),total);
    const map = new Map();
    for (const id of tracks()) {
      const tr = state.tracks[id];
      if (!tr || !tr.notes.length) continue;
      const groupName = tr.practice_group;
      const key = groupName ? "g:" + groupName : id;
      if (!map.has(key)) map.set(key, {id, name:groupName || nameOf(tr), ids:[]});
      map.get(key).ids.push(id);
    }
    groups = Array.from(map.values());
    if (demoParts && (groups.length !== 4 || groups.some((g,i)=>state.tracks[g.id] !== demoParts[i]) ||
        groups.map(g=>g.name).join(",") !== "Soprano,Alto,Tenor,Bass" || total !== 8 || perBar !== 4)) {
      demoParts = null;
      el("coach").hidden = true;
    }
    el("work").hidden = !groups.length;
    el("empty").hidden = Boolean(groups.length);
    const counts = new Map();
    for (const g of groups) {
      const index = (counts.get(g.name) || 0) + 1;
      counts.set(g.name,index);
      if (index > 1) g.name += " ("+index+")";
    }
    const sig = JSON.stringify([total,perBar,pickup,pieceEnd,groups]);
    if (force || lineSignature !== sig) {
      lineSignature = sig;
      dom.clear(el("ruler"));
      const every = Math.max(1,Math.ceil(total/8));
      for (let bar=1;bar<=total;bar+=every) {
        const mark = dom.make("button","",String(bar));
        mark.type = "button";
        mark.title = "Start at bar " + bar;
        mark.setAttribute("aria-label",mark.title);
        mark.onclick = () => { score?.resume(); jump(barStart(bar)); };
        const cell = document.createElement("td");
        cell.setAttribute("width",String(Math.min(every,total-bar+1)*100/total)+"%");
        cell.appendChild(mark);
        el("ruler").appendChild(cell);
      }
      dom.clear(select);
      dom.clear(el("lines"));
      for (const g of groups) {
        select.add(new Option(g.name,g.id));
        const row = dom.make("button","pr-lane");
        row.type = "button";
        row.dataset.track = g.id;
        row.title = g.name;
        row.append(dom.make("span","",g.name),dom.make("canvas"));
        row.addEventListener("click", () => choose(g.id));
        el("lines").appendChild(row);
      }
      select.value = hasChoice(old) ? old : (groups[0]?.id || "");
    }
    if (score) score.refresh(groups,total,pickup); else draw();
    updateMix();
  }
  function open(scroll) {
    if (scroll && !visible) host.endLesson();
    if (!visible) {
      if (state.playingBack) stop();
      visible = true;
      panel.hidden = false;
      el("open").setAttribute("aria-expanded","true");
      originalBpm = bpm();
      lastBar = 0;
      mix = "all";
      el("loop").checked = false;
      el("from").value = 1;
      el("to").value = bars();
      tell("");
    }
    refresh(true);
    if (scroll) scrollToPractice(panel);
  }
  function scrollToPractice(element) {
    const header = document.querySelector(".site-header");
    const sticky = header && getComputedStyle(header).position === "sticky";
    const margin = 10 + (sticky ? header.offsetHeight : 0);
    element.style.scrollMarginTop = margin + "px";
    element.scrollIntoView({block:"start",behavior:"instant"});
  }
  function setStand(open) {
    if (open) {
      stand.appendChild(reader);
      stand.showModal();
    } else {
      stand.close();
      el("work").prepend(reader);
      expand.focus({preventScroll:true});
    }
    expand.title = open ? "Exit music stand" : "Expand music stand";
    expand.setAttribute("aria-label",expand.title);
  }
  expand.onclick = () => setStand(!stand.open);
  stand.addEventListener("cancel",event => { event.preventDefault(); setStand(false); });
  function close() {
    if (!visible) return;
    if (stand.open) setStand(false);
    score?.close();
    cancelRead();
    stopPreview();
    if (review.open) review.close();
    if (state.playingBack) stop();
    clearBuses();
    visible = false;
    rehearsalBpm = null;
    groups = [];
    demoParts = null;
    el("coach").hidden = el("offset").hidden = true;
    mix = "all";
    panel.hidden = true;
    el("open").setAttribute("aria-expanded","false");
  }

  function stopPreview() {
    clearTimeout(previewTimer);
    for (const v of auditions) {
      for (const osc of [v.osc1,v.osc2,v.lfo]) { if (osc) try { osc.stop(); } catch (_) {} }
    }
    auditions = [];
    review.querySelectorAll("[data-listen]").forEach(b => { b.textContent = "Listen"; });
  }
  function preview(button, tr, tempo) {
    const again = button.textContent === "Stop";
    stopPreview();
    if (again) return;
    const ctx = host.audio();
    if (!ctx) return;
    const origin = tr.notes.reduce((a,n) => Math.min(a,n.onset_q),Infinity);
    const sec = 60/tempo;
    const at = ctx.currentTime + .04;
    let length = 0;
    for (const note of tr.notes) {
      const s = (note.onset_q-origin)*sec;
      if (s >= 5 || auditions.length >= 80) continue;
      const d = Math.min(5-s,note.dur_q*sec);
      const v = host.voice(note.midi,note.velocity || 88,at+s,d,tr.patch,.83);
      if (v) auditions.push(v);
      length = Math.max(length,s+d);
    }
    button.textContent = "Stop";
    previewTimer = setTimeout(stopPreview,(length+.45)*1000);
  }
  // Only offer the shortcut for the unmodified built-in exercise. Never infer
  // a singer from an imported track label or a user-controlled filename.
  let demoParts = null;
  function reviewLines(session, warnings, demo = false) {
    if (state.recording || state.vocalRecording) return tell("Stop recording before reviewing parts.");
    const list = session ? Object.entries(session.tracks).map(([id,t]) => ({...t,id,name:t.display_name || state.tracks[id]?.short || id}))
      .concat(session.custom_parts) : tracks().map(id => state.tracks[id]);
    const parts = list.filter(t => t.notes?.length);
    if (!parts.length) throw new Error("No playable parts found.");
    if (state.playingBack) stop();
    const notes = Array.from(new Set(warnings || []));
    if (session && host.temporaryPractice?.()) {
      notes.unshift("Temporary rehearsal. Your current project stays separate. Use Save project to keep this rehearsal.");
    }
    if (parts.length === 1 && !notes.length) notes.push("One line is available. Chords stay together. For separate parts, use individual tracks or written voices.");
    dom.clear(el("warning"));
    for (const message of notes) el("warning").appendChild(dom.make("li","",message));
    el("source").textContent = (session?.title || dom.byId("ms-title").value) + " · " + parts.length + (parts.length === 1 ? " line" : " lines");
    dom.clear(el("rows"));
    const rows = parts.map((tr,i) => {
      const row = dom.make("div","pr-map");
      const label = tr.source_label || ("Track " + (i+1));
      row.appendChild(dom.make("small","",label + " · " + tr.notes.length + (tr.notes.length === 1 ? " note" : " notes")));
      const field = (text,value) => {
        const lab = dom.make("label","",text);
        const input = dom.make("input");
        input.type = "text";
        input.maxLength = 64;
        input.autocomplete = "off";
        input.value = value || "";
        input.setAttribute("aria-label", text + " for " + label);
        lab.appendChild(input);
        row.appendChild(lab);
        return input;
      };
      const fieldName = field("Part name",nameOf(tr));
      fieldName.dataset.practiceName = tr.id;
      fieldName.required = true;
      const group = field("Group (optional)",tr.practice_group);
      group.dataset.practiceGroup = tr.id;
      const listen = dom.make("button","pr-quiet","Listen");
      listen.type = "button";
      listen.dataset.listen = tr.id;
      listen.setAttribute("aria-label","Listen to " + label);
      listen.onclick = () => preview(listen,tr,session?.bpm || tempoBpm());
      row.appendChild(listen);
      el("rows").appendChild(row);
      return {tr,fieldName,group};
    });
    pending = {session,rows,demo,offset:notes.some(n => /pickup|partial measure|bar numbers follow/i.test(n))};
    const suggest = session?.pdf_parts && session.suggest_satb && rows.length === 4;
    el("satb-options").hidden = !suggest;
    if (suggest) {
      el("satb").textContent = "Name as SATB";
      el("satb-hint").textContent = "Use Soprano, Alto, Tenor and Bass in this order if it matches your score.";
    }
    el("confirm").textContent = session ? "Start practicing" : "Apply changes";
    review.showModal();
    review.scrollTop = 0;
  }
  el("satb").onclick = () => {
    if (!pending || el("satb-options").hidden) return;
    const restore = pending.priorNames;
    const names = restore || ["Soprano","Alto","Tenor","Bass"];
    pending.priorNames = restore ? null : pending.rows.map(row => row.fieldName.value);
    pending.rows.forEach((row,i) => { row.fieldName.value = names[i]; });
    el("satb").textContent = restore ? "Name as SATB" : "Restore names";
    el("satb-hint").textContent = restore ? "Previous names restored." :
      "Named Soprano, Alto, Tenor and Bass. Listen to check the order and edit any name.";
  };
  function confirm(event) {
    event.preventDefault();
    if (!pending) return;
    if (state.recording || state.vocalRecording) {
      review.close();
      return tell("Stop recording before changing parts. Your current project is unchanged.");
    }
    const {session,rows} = pending;
    const invalid = rows.find(r => !clean(r.fieldName.value));
    if (invalid) {
      invalid.fieldName.value = "";
      invalid.fieldName.reportValidity();
      return;
    }
    if (!session) host.undo();
    for (const {tr,fieldName,group} of rows) {
      const entry = session ? session.tracks[tr.id] || tr : tr;
      const name = clean(fieldName.value);
      if (session ? session.tracks[tr.id] : !tr.custom) entry.display_name = entry.displayName = name;
      entry.name = entry.short = name;
      entry.practice_group = clean(group.value);
    }
    stopPreview();
    review.close();
    if (session) {
      host.commit(session);
      if (!visible) open(false);
      demoParts = pending.demo && groups.map(g=>g.name).join(",")==="Soprano,Alto,Tenor,Bass"
        ? groups.map(g=>state.tracks[g.id]) : null;
      el("coach").hidden = !demoParts;
      el("offset").hidden = !!pickup || !pending.offset;
      select.focus({preventScroll:true});
      scrollToPractice(reader);
      if (groups.length === 1) tell("This project contains one playable group. Use Edit parts to review its lines.");
    } else {
      host.changed();
    }
    pending = null;
  }
  function cancelRead() {
    if (!request) return;
    request.abort();
    request = null;
    el("cancel-read").hidden = true;
    tell("");
  }
  el("cancel-read").onclick = () => {
    cancelRead();
    tell("Import canceled. Your project is unchanged.");
    el("import").focus();
  };
  const localOnly = document.documentElement.hasAttribute("data-classroom");
  // Restricted editors have no server import. Accept only complete Studio saves,
  // and validate before review so a damaged file cannot replace a good score.
  function readPracticeProject(raw) {
    const invalid = new Error("Choose a Studio JSON file from Save project or Export. Your current project is unchanged.");
    function check(ok) { if (!ok) throw invalid; }
    const text = value => typeof value === "string" && value.length <= 1024;
    const number = (v,min,max) => Number.isFinite(v) && v >= min && v <= max;
    const integer = (v,min,max) => Number.isInteger(v) && number(v,min,max);
    let song;
    try {
      song = JSON.parse(raw, (key,value) => {
        check(!Object.hasOwn(Object.prototype,key) && key !== "prototype");
        if (typeof value === "number") check(Number.isFinite(value));
        return value;
      });
    } catch { throw invalid; }
    check(song?.schema === "elemusic-midi-studio/1" && (song.practice === true || song.practice === undefined));
    // Export > Studio JSON uses the same schema without the practice marker.
    song.practice = true;
    check(text(song.title) && text(song.composer) && text(song.key_code) && text(song.tempo_marking));
    song.key = song.key_code;
    // Regular arrangements omit PPQ.
    if (song.practice_ppq === undefined) song.practice_ppq = 480;
    check(integer(song.bars,1,512) && number(song.bpm,36,260) && integer(song.practice_ppq,1,32767));
    check(["2/4","3/4","4/4","5/4","6/8","9/8","12/8"].includes(song.meter));
    const [beats,unit] = song.meter.split("/").map(Number);
    const bar = 4*beats/unit, limit = bar*512 + .000002;
    const q = song.quantize;
    check(text(q?.grid) && number(q.strength,0,100) && number(q.swing,0,100));
    // Save project already baked in timing and velocity. Never swing or humanize twice.
    song.quantize = {grid:"0",strength:100,swing:50,humanize:false,legato_lead:false};
    check(typeof song.vocal_meta?.lyrics === "string");
    check(Array.isArray(song.sections) && song.sections.length <= 512 &&
      song.sections.every(s => integer(s?.bar,0,511) && text(s.label)));
    check(Array.isArray(song.chord_overrides) && song.chord_overrides.length <= 16384 &&
      song.chord_overrides.every(c => integer(c?.bar,0,511) && number(c.beat_q,0,256) && text(c.symbol)));

    const core = ["lead","chords","bass","perc","counter","vocal"];
    const ids = new Set(core);
    check(song.tracks && Object.keys(song.tracks).length === ids.size &&
      core.every(id => Array.isArray(song.tracks[id]?.notes)));
    check(Array.isArray(song.custom_parts) && song.custom_parts.length <= 12);
    for (const part of song.custom_parts) {
      check(text(part?.name) && text(part.id) && /^[a-zA-Z0-9_-]{1,64}$/.test(part.id) && !ids.has(part.id) &&
        !Object.hasOwn(Object.prototype,part.id) && part.id !== "prototype");
      ids.add(part.id);
    }
    let end = 0;
    for (const [index,track] of [...Object.values(song.tracks), ...song.custom_parts].entries()) {
      check(Array.isArray(track.notes) && track.notes.length <= (index < core.length ? 20000 : 8000));
      check(text(track.patch) && number(track.volume,0,2) && number(track.pan,-1,1));
      for (const key of ["display_name","practice_group","source_label","role"]) {
        if (track[key] != null) check(text(track[key]));
      }
      if (track.synth) check(Object.entries(track.synth).every(([key,value]) => key === "macro" ? text(value)
        : ["cutoff","reso","attack","release","detune"].includes(key) && number(value,0,100)));
      if (track.pattern) check(Object.values(track.pattern).every(row => Array.isArray(row) &&
        row.length <= 16 && row.every(v => number(v,0,127))));
      for (const n of track.notes) {
        check(integer(n?.midi,0,127) && number(n.onset_q,0,limit) && number(n.dur_q,0,limit) &&
          n.dur_q > 0 && integer(n.velocity,1,127));
        end = Math.max(end,n.onset_q+n.dur_q);
        if (n.voice != null) check(integer(n.voice,1,128));
        for (const key of ["articulation","accPref","staffOverride","staff"]) {
          if (n[key] != null) check(text(n[key]));
        }
      }
    }
    check(end > 0 && end <= limit);
    song.bars = Math.max(song.bars, Math.ceil(end/bar - 1e-6));
    const p = song.practice_pickup;
    if (p != null) check(p.meter === song.meter && integer(p.bars,1,511) &&
      number(p.quarters,0,bar) && p.quarters > 0 && p.quarters < bar &&
      number(p.end,end-.000002,song.bars*bar) && p.end > (song.bars-1)*bar &&
      p.end > p.quarters+(p.bars-1)*bar && p.end <= p.quarters+p.bars*bar+1e-6);
    return song;
  }

  async function read(file) {
    if (!file || !visible || review.open) return;
    cancelRead();
    if (state.recording || state.vocalRecording) return tell("Stop recording before you import parts.");
    if (file.size > 25*1024*1024 || !file.size) return tell("Choose a nonempty file up to 25 MB.");
    const controller = request = new AbortController();
    const {signal} = controller;
    el("cancel-read").hidden = false;
    scrollToPractice(panel);
    tell("Reading the parts…");
    try {
      // Check the header before any network call, even for a PDF renamed to .mid.
      const header = new TextDecoder("latin1").decode(await file.slice(0,16384).arrayBuffer());
      signal.throwIfAborted();
      const pdf = /\.pdf$/i.test(file.name) || /^application\/(?:x-)?pdf\b/i.test(file.type) || header.includes("%PDF-");
      let data;
      if (localOnly && /\.json$/i.test(file.name)) {
        const raw = await file.text();
        signal.throwIfAborted();
        const session = readPracticeProject(raw);
        const warnings = [];
        if (session.composer && !dom.byId("ms-composer")) {
          warnings.push("This editor omits the composer name. Keep the original file.");
        }
        if (session.vocal_meta.lyrics && !dom.byId("ms-vocal-lyrics")) {
          warnings.push("This editor omits lyric text. Keep the original file.");
        }
        data = {ok:true,session,summary:{warnings}};
      } else if (localOnly && !/^\s*%PDF-\d\.\d/.test(header)) {
        return tell("Choose a PDF or a saved practice project. Your current project is unchanged.");
      } else if (pdf) {
        const onProgress = ratio => {
          if (!signal.aborted) tell("Reading PDF on this device · " + bound(ratio*100,0,100) + "%");
        };
        onProgress(0);
        const {readPracticePdf} = await import("/static/app/practice-pdf.mjs?v=1.3.2");
        signal.throwIfAborted();
        data = await readPracticePdf(file,{signal,onProgress});
      } else if (!localOnly) {
        if (!/\.(midi?|mxl|musicxml|xml|json|elemusic-midi)$/i.test(file.name)) {
          return tell("Choose PDF, MIDI, MusicXML, MXL or a Studio project.");
        }
        const response = await fetch(host.url("/api/import"),{
          method:"POST", signal, body:file,
          headers:{"Content-Type":"application/octet-stream","X-File-Name":encodeURIComponent(file.name),"X-Practice-Parts":"1"}
        });
        data = await response.json();
        if (!response.ok) throw new Error(data.message || "Could not read this score. Your project is unchanged.");
      }
      if (request !== controller || signal.aborted) return;
      if (!data.ok) throw new Error(data.message || "Could not read this score. Your project is unchanged.");
      if (!data.session?.practice) throw new Error("Preserving parts is unavailable. Your project is unchanged. Try again after refreshing Studio.");
      tell("");
      reviewLines(data.session,data.summary?.warnings);
    } catch (e) {
      if (!signal.aborted) tell(e.message || "Could not read these parts.");
    } finally {
      if (request === controller) {
        request = null;
        el("cancel-read").hidden = true;
      }
    }
  }

  // Create a separate export view. A practice mix never writes to a project track.
  function arrangement() {
    const song = snapshot();
    song.bpm = tempoBpm();
    const [a,b] = range();
    song.bars = Math.ceil((b-a)/perBar-1e-8);
    song.rangeTicks = Math.round((b-a)*(song.practice_ppq || 480));
    const start = loop() ? Number(el("from").value)-1 : 0;
    for (const key of ["sections","chord_overrides"]) {
      song[key] = song[key].filter(s => s.bar >= start && s.bar < start + song.bars)
        .map(s => ({...s,bar:s.bar-start}));
    }
    const lines = [...Object.entries(song.tracks), ...song.custom_parts.map(t => [t.id,t])];
    let count = 0;
    for (const [id,t] of lines) {
      const gain = level(id);
      t.active = t.active && gain > 0;
      t.notes = t.active ? t.notes.filter(n => n.onset_q < b && n.onset_q + n.dur_q > a).map(n => {
        const x = Math.max(a,n.onset_q);
        const y = Math.min(b,n.onset_q+n.dur_q);
        const v = Math.max(1,Math.round(n.velocity * gain));
        return {...n,start_q:x-a,onset_q:x-a,dur_q:y-x,vel:v,velocity:v};
      }) : [];
      count += t.notes.length;
    }
    if (!count) throw new Error("There are no audible notes in this mix. Check the part, loop and mixer.");
    song.practice = true;
    return song;
  }
  async function exportFile(format) {
    const button = el(format);
    button.disabled = true;
    try {
      const title = slug(dom.byId("ms-title").value);
      if (format === "save") {
        const saved = snapshot();
        saved.practice = true;
        download(new Blob([JSON.stringify(saved)],{type:"application/json"}),title+"-practice.json");
        tell(localOnly ? "Saved all tracks and labels. Reopen with Import PDF or project."
          : "Saved all tracks and labels. Open the project with Import parts.");
        return;
      }
      const song = arrangement();
      const name = title + "-" + slug(el("mix-label").textContent) + (loop() ? "-bars-"+el("from").value+"-"+el("to").value : "") + "-" + song.bpm + "bpm";
      if (format === "midi") {
        download(host.midi(song,false),name+".mid");
        tell("Downloaded your practice mix as multitrack MIDI.");
      } else {
        const blob = await renderGuide(song,perBar,tell);
        download(blob,name+".wav");
        tell("Downloaded an instrumental guide for the selected mix.");
      }
    } catch (error) {
      tell(error.message || "Could not prepare this mix. Try a shorter range.");
    } finally {
      button.disabled = false;
    }
  }

  // Synthesize in bounded blocks instead of cutting a long rehearsal at 180 s.
  // Continuous phase across block edges, a short attack and a release on every note.
  async function renderGuide(song,quarters,progress) {
    const sr = 44100, seconds = 60/song.bpm;
    const duration = song.rangeTicks / (song.practice_ppq || 480) * seconds;
    if (duration > 900) throw new Error("For guides longer than 15 minutes, loop a shorter section or download the complete MIDI.");
    const frames = Math.ceil((duration + .25)*sr);
    const header = new ArrayBuffer(44);
    const view = new DataView(header);
    const put = (i,v) => view.setUint32(i,v,true);
    const short = (i,v) => view.setUint16(i,v,true);
    const tag = (i,s) => Array.from(s).forEach((c,k) => view.setUint8(i+k,c.charCodeAt(0)));
    tag(0,"RIFF"); put(4,36+frames*4); tag(8,"WAVE"); tag(12,"fmt "); put(16,16);
    short(20,1); short(22,2); put(24,sr); put(28,sr*4); short(32,4); short(34,16);
    tag(36,"data"); put(40,frames*4);
    const chunks = [header], events = [];
    for (const t of [...Object.values(song.tracks),...song.custom_parts]) {
      if (!t.active) continue;
      const pan = (Math.max(-1,Math.min(1,t.pan || 0))+1)*Math.PI/4;
      const drum = ["studio_perc","drum_kit"].includes(t.patch);
      for (const note of t.notes) {
        const start = Math.round(note.onset_q*seconds*sr);
        const length = Math.max(1,Math.round(note.dur_q*seconds*sr));
        const amp = .24 * (note.velocity/127) * t.volume;
        const freq = drum ? (note.midi < 38 ? 78 : 330) : 440*Math.pow(2,(note.midi-69)/12);
        events.push({start, length, end:start+length+Math.ceil(.08*sr), drum,
          phase:2*Math.PI*freq/sr, l:amp*Math.cos(pan), r:amp*Math.sin(pan)});
      }
    }
    events.sort((x,y) => x.start-y.start);
    let cursor = 0, active = [];
    for (let a=0; a<frames; a+=sr*3) {
      const b = Math.min(frames,a+sr*3);
      while (cursor < events.length && events[cursor].start < b) active.push(events[cursor++]);
      const buffer = new Float32Array((b-a)*2);
      for (const e of active) {
        const end = Math.min(e.end,b);
        for (let k=Math.max(a,e.start); k<end; k++) {
          const j = k-e.start, t = j/sr, ph = j*e.phase;
          const attack = Math.min(1,j/Math.min(e.length*.4,sr*.009));
          const release = Math.max(0,1-Math.max(0,j-e.length)/(sr*.08));
          const wave = e.drum ? Math.sin(ph+3*Math.sin(.21*ph))*Math.exp(-19*t)
            : (Math.sin(ph)+.22*Math.sin(2*ph)+.075*Math.sin(3*ph))*(.46+.54*Math.exp(-3*t));
          const sample = wave*attack*release*release;
          buffer[(k-a)*2] += sample*e.l;
          buffer[(k-a)*2+1] += sample*e.r;
        }
      }
      active = active.filter(e => e.end > b);
      const pcm = new Int16Array(buffer.length);
      for (let k=0;k<buffer.length;k++) pcm[k] = Math.round(32767*Math.tanh(buffer[k]));
      chunks.push(new Blob([pcm]));
      if (a % (sr*12) === 0) {
        progress("Preparing guide WAV · " + Math.round(b*100/frames) + "%");
        await new Promise(resolve => setTimeout(resolve,0));
      }
    }
    return new Blob(chunks,{type:"audio/wav"});
  }

  function tempo(value) {
    const next = bound(value,36,260);
    if (next !== tempoBpm()) {
      rehearsalBpm = next === originalBpm ? null : next;
      host.tempoChanged(tempoBpm());
    }
    updateMix();
  }
  function loopChanged() {
    el("from").value = bound(el("from").value,1,total);
    el("to").value = bound(el("to").value,Number(el("from").value),total);
    if (loop()) { score?.resume(); seek(range()[0]); }
    else if (state.playingBack) seek(state.playheadQ);
    updateMix();
  }
  el("open").addEventListener("click", () => open(true));
  el("close").onclick = () => { close(); el("open").focus(); };
  el("import").onclick = () => { cancelRead(); el("file").value = ""; el("file").click(); };
  el("file").onchange = () => read(el("file").files[0]);
  el("demo").onclick = () => {
    if (state.recording || state.vocalRecording) return tell("Stop recording before opening the example.");
    cancelRead();
    const parts = Object.entries({"Soprano":[[0,1,76],[1,1,74],[2,1,72],[3,1,67],[4,2,69],[6,1,72],[7,1,74],[8,1,76],[9,1,77],[10,1,76],[11,1,74],[12,2,72],[14,2,71],[16,1,67],[17,1,69],[18,1,67],[19,1,64],[20,1,65],[21,1,67],[22,1,69],[23,1,67],[24,2,72],[26,2,71],[28,4,72]],"Alto":[[0,1,67],[1,1,67],[2,1,64],[3,1,64],[4,2,65],[6,1,69],[7,1,71],[8,1,72],[9,1,72],[10,1,72],[11,1,69],[12,2,69],[14,2,67],[16,1,69],[17,1,67],[18,1,67],[19,1,60],[20,1,62],[21,1,64],[22,1,65],[23,1,64],[24,2,65],[26,2,67],[28,4,64]],"Tenor":[[0,1,60],[1,1,59],[2,1,55],[3,1,60],[4,2,60],[6,1,60],[7,1,65],[8,1,67],[9,1,69],[10,1,67],[11,1,65],[12,2,65],[14,2,62],[16,1,64],[17,1,64],[18,1,64],[19,1,55],[20,1,57],[21,1,60],[22,1,60],[23,1,60],[24,2,57],[26,2,62],[28,4,55]],"Bass":[[0,1,48],[1,1,43],[2,1,45],[3,1,48],[4,2,41],[6,1,41],[7,1,43],[8,1,48],[9,1,41],[10,1,45],[11,1,50],[12,2,41],[14,2,43],[16,1,45],[17,1,48],[18,1,48],[19,1,48],[20,1,50],[21,1,48],[22,1,41],[23,1,48],[24,2,50],[26,2,43],[28,4,48]]});
    reviewLines({
      title:"Eight bars for four voices", bpm:88, meter:"4/4", bars:8, key:"C",
      practice:true, tracks:{}, quantize:{grid:"0",strength:0,swing:50,legato_lead:false,humanize:false},
      custom_parts:parts.map(([name,events],i) => ({
        id:"part_"+(i+1),name,patch:"piano",volume:.92,role:"counter",
        notes:events.map(([onset_q,dur_q,midi]) => ({onset_q,dur_q,midi,velocity:88}))
      }))
    },["Try Alto at bar 5. Alto starts above Soprano, moves below on beat 2 and meets Soprano on G on beat 3."],true);
  };
  el("crossing").onclick = () => {
    if (!demoParts || state.recording || state.vocalRecording) return;
    if (state.playingBack) stop();
    mix = "solo";
    choose(groups[1].id);
    el("loop").checked = true;
    el("from").value = 5;
    el("to").value = 6;
    tempo(originalBpm * .75);
    loopChanged();
    el("play").focus({preventScroll:true});
    scrollToPractice(reader);
  };
  el("edit").onclick = () => { cancelRead(); reviewLines(null); };
  el("cancel").onclick = () => review.close();
  review.addEventListener("close", () => {
    if (review.open) return;
    stopPreview();
    pending = null;
    dom.clear(el("rows"));
  });
  el("form").onsubmit = confirm;
  select.onchange = () => choose(select.value);
  for (const btn of modes) btn.onclick = () => { mix = btn.dataset.practiceMix; tell(""); updateMix(); };
  el("play").onclick = () => {
    if (state.recording || state.vocalRecording) return tell("Stop recording before playing a practice mix.");
    host.endLesson();
    if (state.playingBack) stop(); else play();
    tick(state.playheadQ);
  };
  el("pickup").onclick = () => { score?.resume(); jump(0); };
  el("rewind").onclick = () => { score?.resume(); jump(range()[0]); };
  el("seek").oninput = () => { score?.resume(); jump(Number(el("seek").value)); };
  el("bpm").onchange = () => tempo(el("bpm").value || tempoBpm());
  el("slower").onclick = () => tempo(originalBpm*.75);
  el("normal").onclick = () => tempo(originalBpm);
  for (const key of ["from","to","loop"]) el(key).onchange = loopChanged;
  for (const key of ["midi","wav","save"]) el(key).onclick = () => exportFile(key);
  if (window.ResizeObserver) new ResizeObserver(draw).observe(el("lines"));
  return {open,close,read,tell,refresh,output,clearBuses,tick,running,loop,range,selected,tempoBpm,
    hasTarget:() => visible && groups.length > 0,
    editing:() => review.open};
};
