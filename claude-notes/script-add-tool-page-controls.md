# script-add-tool-page-controls

- `add_tool_page_controls.py` — gives the eight tools-hub pages (`emoji`, `latex`, `timezone`, `symbols`, `speedreader`,
  `timer`, `youtube-thumbnail`, `stats`) the same floating header bar and A-/A+/moon controls as the hub pages and
  `mes.fm/math`: the `#compact-nav` CSS/markup/JS is imported from `add_compact_nav_bar.py` (hub blue swapped for the
  tool's own shell colour, tool logo + title), `main_js/display-controls.js` is loaded, and `#main-content` becomes
  `data-tool data-text-scale` (text size scales the whole tool area; `<body>` gets `.tool-page`, which switches off the
  hub-specific dark text/link rules in display-controls.js). Each tool's widget is light-only CSS, so the dark theme is
  *derived* from that page's own tool `<style>` into a `TOOL-DARK` block (every colour-setting rule gets a mapped
  `body.dark-mode ...` twin: neutrals lightness-inverted, pastels darkened, accents lightened; near-white text kept) —
  re-run it after editing a tool's CSS to refresh the block. Idempotent; **dry-runs by default, `--apply` writes.** New
  tool pages: add them to `TOOLS` and run it. `display-controls.js?v=` is bumped in the script's `DC_TAG` when the JS changes.
