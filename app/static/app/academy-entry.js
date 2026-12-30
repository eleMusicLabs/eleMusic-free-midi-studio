/* A plain HTTP redirect would strand drafts saved in the original browser origin. */
(() => {
  "use strict";
  if (location.origin !== "https://elemusic.studio" || location.pathname !== "/" ||
      window.top !== window.self || (location.hash && location.hash !== "#ms-keys-deck")) return;
  const target = new URL(document.currentScript.dataset.destination);
  if (target.origin !== "https://eletheory.com" || target.pathname !== "/studio") return;
  target.hash = location.hash;

  let interrupted = false;
  const stay = () => { interrupted = true; };
  for (const event of ["pointerdown", "keydown", "wheel", "touchstart"]) {
    addEventListener(event, stay, {once: true, passive: true});
  }
  function enter() {
    if (!interrupted && location.hash === target.hash) location.replace(target.href);
  }

  // Check for a key, never read or forward the saved music. Stay on Studio if
  // the browser blocks storage, has another DB version, or can't confirm.
  try {
    const request = indexedDB.open("elemusic-free-midi-studio-v1", 1);
    request.onblocked = stay;
    request.onupgradeneeded = () => {
      request.transaction.abort();
      enter();
    };
    request.onsuccess = () => {
      const db = request.result;
      if (db.objectStoreNames.contains("drafts")) {
        const lookup = db.transaction("drafts").objectStore("drafts").getKey("active");
        lookup.onsuccess = () => { if (lookup.result === undefined) enter(); };
      }
      db.close();
    };
  } catch { /* Keep the fully working editor here. */ }
})();
