/* Without scripting the navigation and tools stay in the document flow. */
for (const toggle of document.querySelectorAll(".studio-toggle")) {
  const panel = document.getElementById(toggle.getAttribute("aria-controls"));
  if (!panel) continue;

  toggle.addEventListener("click", () => {
    toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true"));
  });
  toggle.parentElement.addEventListener("keydown", event => {
    if (event.key === "Escape" && toggle.offsetWidth && toggle.getAttribute("aria-expanded") === "true") {
      toggle.setAttribute("aria-expanded", "false");
      toggle.focus();
    }
  });
  toggle.hidden = false;
}
