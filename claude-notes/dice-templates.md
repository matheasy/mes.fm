# dice-templates

- **MES Dice Templates** (`mes.fm/dice-templates`, 2026-12-31, /edits 59ddce7a4241): printable paper dice, source `tool_apps_src/dice-templates/` (`lib.js` = `MESDice`, pure). Test: `node tool_apps_src/dice-templates-tests.js` (about 9 s). Debug: `window.__dt`. Accent teal, wide by default, settings in the hash (`#die=d20&join=slots`).
- Solids come from face planes, so a new die = its planes and numbering. Opposite faces add up to the same total. 29 dice: d3 to d120 and rollers b3 to b12.
- Joining: glue tabs, slots without glue, or plain edges. Nets are scored **per joining method** (both directions of each tab are tried): d3, d4, d6 and d8 need no tape with slots, most others 2 to 6 pieces, the big ones more. The page says how many.
- Glue tabs are not drawn once the die is folded 0.985 or more (they showed through the closed die).
- `flips(t, top)` underlines a number only if the turned number also exists on that die (6 / 9).
- Sheets: `sheet`, `mm` or `poster` size; a giant die is split over pages with 10 mm overlap. The PDF and STL writers are our own, no library.
- Options column rules at 820px and below are limited to `:not(.mes-pside)`, or Fill window on a sideways phone has an empty column.
- The logo is drawn from the page's own geometry. Not tried: folding a real printed sheet.
- "Open 3D Studio" goes to `/3d-studio?template=dice-d20` (d4, d8, d10, d12, d20), see `3d-studio.md`.
