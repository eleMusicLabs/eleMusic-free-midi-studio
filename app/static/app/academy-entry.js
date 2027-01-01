/* A plain HTTP redirect would strand drafts saved in the original browser origin. */
(() => {
  "use strict";
  if (location.origin !== "https://elemusic.studio" || location.pathname !== "/" ||
      window.top !== window.self || (location.hash && location.hash !== "#ms-keys-deck")) return;
  const target = new URL(document.currentScript.dataset.destination);
  if (target.origin !== "https://eletheory.com" || target.pathname !== "/studio") return;
  target.hash = location.hash;

  // This script runs in the head. Keep the editor laid out but unpainted until
  // we know it belongs here, including while the next document is loading.
  const root = document.documentElement;
  root.dataset.academyEntry = "checking";
  const interrupts = ["pointerdown", "keydown", "wheel", "touchstart", "hashchange"];
  let timer = setTimeout(stay, 2500);
  for (const event of interrupts) addEventListener(event, stay, {passive: true});
  function finishCheck() {
    clearTimeout(timer);
    for (const event of interrupts) removeEventListener(event, stay);
  }
  function showEditor() {
    finishCheck();
    delete root.dataset.academyEntry;
    const recovery = document.getElementById("academy-recovery");
    if (recovery) recovery.hidden = true;
  }
  function stay() {
    if (root.dataset.academyEntry === "checking") showEditor();
  }
  function enter() {
    if (root.dataset.academyEntry !== "checking") return;
    if (location.hash !== target.hash) return stay();
    finishCheck();
    root.dataset.academyEntry = "leaving";
    // A stalled or cancelled navigation must not strand someone on a blank page.
    timer = setTimeout(() => {
      const recovery = document.getElementById("academy-recovery");
      if (!recovery) return;
      recovery.querySelector("a").href = target.href;
      recovery.hidden = false;
    }, 5000);
    try { location.replace(target.href); } catch { showEditor(); }
  }
  addEventListener("pageshow", event => { if (event.persisted) showEditor(); });

  // Check for a key, never read or forward the saved music. Stay on Studio if
  // the browser blocks storage, has another DB version, or can't confirm.
  try {
    const request = indexedDB.open("elemusic-free-midi-studio-v1", 1);
    request.onblocked = request.onerror = stay;
    request.onupgradeneeded = () => {
      // No database yet. The expected abort error must not undo a redirect.
      request.transaction.abort();
      enter();
    };
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (!db.objectStoreNames.contains("drafts")) return stay();
        const tx = db.transaction("drafts");
        tx.onabort = stay;
        const lookup = tx.objectStore("drafts").getKey("active");
        lookup.onerror = stay;
        lookup.onsuccess = () => { if (lookup.result === undefined) enter(); else stay(); };
      } catch { stay(); }
      finally { db.close(); }
    };
  } catch { stay(); }
})();
