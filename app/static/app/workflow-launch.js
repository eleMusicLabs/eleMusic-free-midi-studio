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

  function stageFileAndLaunch(file, viewKind, openRingtone, openPractice, openLearn) {
    var statusEl = document.getElementById("wf-status-msg");
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.textContent = "Opening " + file.name + " in eleMusic Free MIDI Studio...";
    }
    var targetUrl = "/?launch=handoff&view=" + encodeURIComponent(viewKind || "split") +
      (openRingtone ? "&ringtone=1" : "") +
      (openPractice ? "&practice=1" : "") +
      (openLearn ? "&learn=1" : "");
    openHandoffDb()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put({
            file: file,
            name: file.name || "score",
            type: file.type || "",
            view: viewKind || "split",
            ringtone: Boolean(openRingtone),
            practice: Boolean(openPractice),
            learn: Boolean(openLearn),
            ts: Date.now()
          }, KEY_NAME);
          tx.oncomplete = function () { db.close(); resolve(); };
          tx.onerror = function () { db.close(); reject(tx.error || new Error("Write failed")); };
        });
      })
      .then(function () {
        window.location.href = targetUrl;
      })
      .catch(function () {
        if (openPractice) {
          window.location.href = "/?practice=1";
          return;
        }
        window.location.href = "/?launch=import-dialog&view=" + encodeURIComponent(viewKind || "split") + (openLearn ? "&learn=1" : "");
      });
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

    pickBtn.addEventListener("click", function () {
      inputEl.value = "";
      inputEl.click();
    });

    inputEl.addEventListener("change", function () {
      var f = inputEl.files && inputEl.files[0];
      if (f) { stageFileAndLaunch(f, viewKind, openRingtone, openPractice, openLearn); }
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
      if (f) { stageFileAndLaunch(f, viewKind, openRingtone, openPractice, openLearn); }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWorkflowDropzone);
  } else {
    initWorkflowDropzone();
  }
})();
