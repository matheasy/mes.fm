# script-fix-compact-nav-controls-zindex

- `fix_compact_nav_controls_zindex.py` — the floating compact-nav bar (`#compact-nav`, z-index 15) hid its own
  A-/A+/theme buttons and hamburger on every page using the class-based `.header-controls` header (Problems Plus,
  cubic formula and its video pages, ...): the `body.is-stuck` rules that pin those controls into the bar had no
  z-index, so the bar painted over them. Adds `z-index: 20` (as `911`/`hutchison`/`science` already had, and as the
  math-hub family's `#header-controls` has in its base CSS) to those pages, the generators' `build.mjs` and
  `cubic-formula/child-template.html`, so a rebuild can't bring it back. Idempotent; **dry-runs by default, `--apply`
  writes.** If you clone a new page from one of these templates, run it (or copy the `z-index: 20`).
