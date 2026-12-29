/* Workflow landing page file-handoff launcher for elemusic.studio (strict CSP 'self', zero AI). */
(function () {
  "use strict";

  var DB_NAME = "elemusic_workflow_handoff_v1";
  var STORE_NAME = "pending_imports";
  var KEY_NAME = "latest";

  function openHandoffDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("Could not open handoff storage")); };
    });
  }

  // Give each practice tab its own one-use key so two scores cannot trade places.
  function practiceId() {
    var bytes = window.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, function (n) { return n.toString(16).padStart(2, "0"); }).join("");
  }

  function removeAbandonedImports(store) {
    var range = IDBKeyRange.bound("practice:", "practice:\uffff");
    var cutoff = Date.now() - 10 * 60 * 1000;
    var req = store.openCursor(range);
    req.onsuccess = function () {
      var cursor = req.result;
      if (!cursor) { return; }
      if (cursor.value.ts < cutoff) { cursor.delete(); }
      cursor.continue();
    };
  }

  async function stageFileAndLaunch(file, viewKind, openRingtone, openPractice, openLearn) {
    var statusEl = document.getElementById("wf-status-msg");
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = "Opening " + file.name + " in eleMusic Free MIDI Studio...";
    }
    var targetUrl = "/?launch=handoff&view=" + encodeURIComponent(viewKind || "split") +
      (openRingtone ? "&ringtone=1" : "") +
      (openLearn ? "&learn=1" : "");
    var db;
    try {
      var key = KEY_NAME;
      var entry = {name: file.name || "score", type: file.type || "", ts: Date.now()};
      if (openPractice) {
        var id = practiceId();
        key = "practice:" + id;
        targetUrl += "&practice=1&handoffId=" + id;
        entry.practice = true;
        // WebKit private sessions can store bytes even when IndexedDB rejects File objects.
        entry.bytes = await file.arrayBuffer();
      } else {
        entry.file = file;
        entry.view = viewKind || "split";
        entry.ringtone = Boolean(openRingtone);
        entry.learn = Boolean(openLearn);
      }
      db = await openHandoffDb();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readwrite");
        var store = tx.objectStore(STORE_NAME);
        if (openPractice) { removeAbandonedImports(store); }
        store.put(entry, key);
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = reject;
      });
    } catch (_) {
      // No token means Studio explains how to retry through Import parts.
      targetUrl = openPractice
        ? "/?launch=handoff&practice=1"
        : "/?launch=import-dialog&view=" + encodeURIComponent(viewKind || "split") + (openLearn ? "&learn=1" : "");
    } finally {
      if (db) { db.close(); }
    }
    var zone = document.getElementById("wf-dropzone");
    if (zone && zone.dataset.socialQuery) targetUrl += "&" + zone.dataset.socialQuery;
    window.location.href = targetUrl;
  }

  function initWorkflowDropzone() {
    var zone = document.getElementById("wf-dropzone");
    var pickBtn = document.getElementById("wf-pick-file-btn");
    var inputEl = document.getElementById("wf-file-input");
    if (!zone || !pickBtn || !inputEl) { return; }

    var viewKind = zone.getAttribute("data-handoff-view") || "split";
    var openRingtone = zone.getAttribute("data-handoff-ringtone") === "1";
    var openPractice = zone.getAttribute("data-handoff-practice") === "1";
    var openLearn = zone.getAttribute("data-handoff-learn") === "1";

    function stage(file) {
      if (!file || pickBtn.disabled) { return; }
      if (openPractice) {
        var extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
        var accepted = inputEl.accept.toLowerCase().split(",");
        var isPdf = file.type === "application/pdf" && accepted.includes(".pdf");
        if (file.size < 1 || file.size > 25 * 1024 * 1024 || (!isPdf && !accepted.includes(extension))) {
          var statusEl = document.getElementById("wf-status-msg");
          statusEl.hidden = false;
          statusEl.textContent = "Choose a nonempty MIDI, MusicXML, MXL, PDF or Studio project file up to 25 MB.";
          return;
        }
        pickBtn.disabled = true;
      }
      stageFileAndLaunch(file, viewKind, openRingtone, openPractice, openLearn);
    }
    if (openPractice) {
      window.addEventListener("pageshow", function () {
        pickBtn.disabled = false;
        document.getElementById("wf-status-msg").hidden = true;
        inputEl.value = "";
      });
    }

    pickBtn.addEventListener("click", function () {
      inputEl.value = "";
      inputEl.click();
    });

    inputEl.addEventListener("change", function () {
      var f = inputEl.files && inputEl.files[0];
      stage(f);
    });

    ["dragenter", "dragover"].forEach(function (evtName) {
      zone.addEventListener(evtName, function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        zone.classList.add("wf-dropzone-active");
      });
    });

    ["dragleave", "drop"].forEach(function (evtName) {
      zone.addEventListener(evtName, function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        zone.classList.remove("wf-dropzone-active");
      });
    });

    zone.addEventListener("drop", function (ev) {
      var dt = ev.dataTransfer;
      var f = dt && dt.files && dt.files[0];
      stage(f);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWorkflowDropzone);
  } else {
    initWorkflowDropzone();
  }
})();
