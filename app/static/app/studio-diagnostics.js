// First-party diagnostics. Never serialize URLs, errors or the user's arrangement.
(() => {
  "use strict";
  const assets = new Map([
    ["free-studio.js", "editor"], ["part-practice.js", "practice"],
    ["part-score.js", "score"], ["sheetmusic.js", "sheet"],
    ["retro-ringtones.js", "ringtone"], ["retro-ringtone-notes.js", "ringtone"],
    ["academy-entry.js", "navigation"], ["workflow-launch.js", "navigation"],
  ]);
  const sent = new Set();
  function report(operation, kind, line = 0) {
    const key = operation + kind;
    if (sent.size >= 5 || sent.has(key)) return;
    sent.add(key);
    try {
      void fetch("/diagnostics/client-failure", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        mode: "same-origin", redirect: "error", keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, kind, line: Number.isInteger(line) && line > 0 && line <= 100000 ? line : 0 }),
      }).catch(() => {});
    } catch {}
  }
  window.addEventListener("error", event => {
    const resource = event.target instanceof HTMLScriptElement;
    const url = resource ? event.target.src : event.filename;
    if (typeof url !== "string" || !url.startsWith(location.origin + "/static/")) return;
    const name = url.split("?")[0].split("/").pop();
    report(assets.get(name) || "page", resource ? "resource" : "script", event.lineno);
  }, true);
  window.addEventListener("unhandledrejection", () => report("page", "promise"));
})();
