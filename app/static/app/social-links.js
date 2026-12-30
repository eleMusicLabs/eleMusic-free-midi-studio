/* Capture social tags before the editor clears launch parameters. No storage or requests. */
(() => {
  "use strict";
  if (navigator.globalPrivacyControl || [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack]
      .some(value => value === "1" || value === "yes")) return;

  // Only the fixed Studio placement goes to a public Academy lesson. No song,
  // share token, incoming tags, identifiers or editor state leave with the link.
  if (!location.pathname.startsWith("/s/")) {
    const source = location.pathname === "/studio" ? "academy_studio"
      : location.hostname.endsWith(".hf.space") ? "huggingface_space" : "elemusic.studio";
    for (const link of document.querySelectorAll("a[data-academy]")) {
      const url = new URL(link.href);
      if (url.origin !== "https://eletheory.com" || !url.pathname.startsWith("/courses/") ||
          url.search || url.hash || !/^[a-z_]{1,24}$/.test(link.dataset.academy)) continue;
      url.search = new URLSearchParams({
        utm_source: source, utm_medium: source === "academy_studio" ? "internal" : "referral",
        utm_campaign: "free_lessons", utm_content: link.dataset.academy
      });
      link.href = url.href;
    }
  }

  const incoming = new URLSearchParams(location.search);
  const campaign = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_id"]) {
    const values = incoming.getAll(key);
    if (!values.length) continue;
    if (values.length !== 1 || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(values[0])) return;
    campaign.set(key, values[0]);
  }
  if (!campaign.has("utm_campaign") || !["organic_social", "social"].includes(campaign.get("utm_medium"))) return;
  const source = campaign.get("utm_source");
  if (!["x", "twitter", "instagram", "tiktok", "facebook", "linkedin", "threads", "reddit", "youtube"].includes(source)) return;
  if (source === "twitter") campaign.set("utm_source", "x");

  const studio = new Set([
    "/", "/about", "/choir-practice-tracks", "/free-ringtone-maker", "/learn-piano-online",
    "/minus-one-practice-track-maker", "/mp3-to-sheet-music", "/musicxml-viewer",
    "/online-midi-editor", "/pdf-choir-and-ensemble-rehearsal", "/pdf-sheet-music-to-midi",
    "/piano-hand-separation-and-wait-for-note", "/practice-my-part", "/satb-vocal-part-isolator",
    "/sheet-music-photo-to-musicxml", "/sheet-music-tempo-changer-and-looper", "/songbook"
  ]);
  const publicPath = path => studio.has(path) || /^\/songbook\/[a-z0-9-]+$/.test(path);
  if (!publicPath(location.pathname)) return;
  const create = new Set(["/", "/login", "/daw", "/midi-stems", "/mcp-setup"]);
  const guides = new Set([
    "/", "/create/", "/midi-studio/", "/mp3-to-sheet-music/", "/custom-covers/",
    "/custom-instrumental-covers/", "/personalized-comedy-songs/"
  ]);

  function decorate(link) {
    const href = link.getAttribute("href");
    if (!href || href.startsWith("#") || link.hasAttribute("download")) return;
    let url;
    try { url = new URL(link.href); } catch { return; }
    if (url.username || url.password) return;
    const params = url.searchParams;
    if (url.origin === location.origin || url.origin === "https://elemusic.studio") {
      if (!publicPath(url.pathname)) return;
      const launch = ["song", "launch", "view", "practice", "ringtone", "learn"];
      if (Array.from(params.keys()).some(key => !launch.includes(key))) return;
    } else {
      const isCreate = url.origin === "https://create.elemusiclabs.com" && create.has(url.pathname);
      const isGuide = url.origin === "https://elemusiclabs.com" && guides.has(url.pathname);
      if (!isCreate && !isGuide) return;
      // Replace only Studio's own default referral. Never merge two campaigns.
      const defaults = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
      if (defaults.some(key => params.has(key))) {
        if (defaults.some(key => params.getAll(key).length > 1)) return;
        const referral = params.get("utm_source") === "elemusic.studio" &&
          params.get("utm_campaign") === "free_midi_studio" && params.get("utm_medium") === "referral";
        const practice = isCreate && url.pathname === "/daw" && params.get("utm_source") === "free_midi_studio" &&
          params.get("utm_content") === "practice_parts" && !params.has("utm_campaign") && !params.has("utm_medium");
        if (!referral && !practice) return;
        for (const key of defaults) params.delete(key);
      }
      if (url.search && !(isCreate && url.pathname === "/" && url.search === "?release=album")) return;
    }
    for (const [key, value] of campaign) params.set(key, value);
    link.href = url.href;
  }

  // Workflow file launches are generated on demand; carry tags, never the file or handoff ID, to Create.
  const zone = document.getElementById("wf-dropzone");
  if (zone) zone.dataset.socialQuery = campaign.toString();
  for (const link of document.querySelectorAll("a[href]")) decorate(link);
  for (const event of ["pointerdown", "focusin", "click"]) {
    document.addEventListener(event, e => {
      const link = e.target.closest && e.target.closest("a[href]");
      if (link) decorate(link);
    }, true);
  }
})();
