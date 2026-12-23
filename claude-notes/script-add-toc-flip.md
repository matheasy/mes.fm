# script-add-toc-flip

- `add_toc_flip.py` — options for the fixed "Jump to" sidebar (`<nav class="toc-sidebar">`, >=1300px): pills under its title —
  **⇄ Side** (other side of the article) and **Hide ›**, plus **↔ Wide / Narrow** at the top right of the article (inside the "Part of" box on the same line when the page has one, else on its own right-aligned row above
  the `<h1>`, like the calculator pages' pill, so it stays reachable while the sidebar is hidden; it falls back into the sidebar row if a page has no
  `.container > h1`): Wide = (article column up to 1100px, `--toc-w` in `toc-flip.css`; the sidebar moves out with
  it instead of hiding, and shrinks back to 760px on screens too narrow to fit both); Hide = (sidebar collapses to a "‹ Jump to"
  tab where it was; click to restore; `jump-to.js` then offers its floating-bar button). Preferences are the "More like this" pages' own
  (`asideSide`, `pageWide`) plus `tocHidden`, restored before first paint by the `TOC-FLIP-HEAD` inline script (so Wide on a calculator
  carries over to the Jump-to pages and back). Files: `main_js/toc-flip.css` + `main_js/toc-flip.js` (`?v=5`). The script (re)writes the
  head block and script tag on the 12 pages that really contain the nav (cubic-formula, ferrocell, hutchison-tom-sky, moon,
  norman-patricia, vector-functions-problems-plus, the Nancy physics report) *and* their `build.mjs`, so it also upgrades older
  versions; the math/911/hutchison/livestreams hubs only carry the sidebar's CSS, not the nav, so they are skipped. New pages cloned from the
  vector-functions-problems-plus shell inherit it. Idempotent; **dry-runs by default, `--apply` writes.**
