# script-add-floating-bar-everywhere

- `add_floating_bar_everywhere.py` — loads `main_js/display-controls.js` (with `data-scale="main" data-dark="derive"`) on the
  ~1,000 classic-shell calculator / meme / quote / dream-home / tip / puzzle pages that had no floating bar. That one script
  builds the floating compact bar at runtime (title from `.calculator-title` minus "by MES", logo from `#logo`, colour
  from the computed `#info-bar` background, home link from the logo's link), adds A-/A+/moon, scales `#main-content`, and
  **derives the dark theme from the page's own stylesheets** (CSSOM walk: every colour rule gets a mapped `body.dark-mode`
  twin; `style=""` attributes are mapped in place and restored for light mode) so calculator widgets go dark without a
  hand-written rule per site. Bump `VERSION` (and `DC_TAG` in `add_tool_page_controls.py`, the hubs' tags) when the JS
  changes and run with `--refresh --apply`. Idempotent; **dry-runs by default, `--apply` writes.**
