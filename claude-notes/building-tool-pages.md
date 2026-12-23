# building-tool-pages

- `build_tool_apps.py` — builds the four stand-alone calculators (`earth-curvature-calculator`, `gematria`,
  `impermanent-loss-calculator`, `unit-conversion`; cards on `calculators.html`) as tools-hub pages from
  `tool_page_template.html` (the emoji page's shell with `@@tokens@@`). They were bare ChatGPT-era pages pasted into
  GoDaddy, so they were **rewritten from scratch** (2026-09-25): sources live in `tool_apps_src/<slug>/` —
  `content.html` (body), `app.js` (copied to `mes.fm/<slug>/js/<slug>.js`, cache-busted by `js_v` in the script's `APPS`
  table), optional `app.css`, plus `tool_apps_src/_shared.css`, the `.tu-*` widget kit (cards, fields, chips, stat tiles,
  tables, toast; `@@ACCENT@@`/`@@TINT@@` filled from `APPS`). Edit the sources, then run **both** `python3
  build_tool_apps.py --apply` (source-mode apps are rebuilt every run) and `python3 add_tool_page_controls.py --apply`
  (floating bar, A-/A+/moon, derived dark block; the four are in its `TOOLS` list). Dark-mode gotchas: colours must be
  literals (the derive step skips `var(--tint)`, so the builder inlines it) and *selected* states (`aria-pressed` /
  `aria-selected`) need hand-written `body.dark-mode` rules — see the end of `_shared.css`. What each app does: Earth
  Curvature (drop, horizon, hidden height, refraction, diagram, table), Gematria (7 English ciphers + Hebrew, letter
  breakdown, per-word table, `?q=` links), Impermanent Loss (same maths as before: IL vs hold / hold-A / hold-B, fee
  break-even, IL curve, scenario table), Unit Conversion (15 categories, "10 miles to km" search, all-units table, `?c=&v=&f=&t=`).
  The original apps' spreadsheet links are kept (gematria, impermanent-loss, unit-conversion each have their own).
  Artwork: Grok icons/share images from `~/Downloads` (`<slug>/img/logo.png` + `img/<short>-logo.png` at 90% fill with
  the corners cut transparent, `<slug>/img/logo-big.png`); all four share images are real Grok art now. Start a new tool
  page from `tool_page_template.html` the same way.
  **`share`** (2026-09-28, `mes.fm/share`, the MES Share Launcher) is built the same way but is a *tool* (card on `tools.html`,
  Media & Web): paste a post once and get per-site text for ~33 social sites (link in post / in reply / in description / "link in
  bio"), Open copies + opens the compose page. All state is localStorage (`mes-share:*`). Its art is Grok's (one combined image cut into
  `share/img/logo.png` + `img/share-logo.png` at 90% fill with transparent corners, and the 1200x630 `share/img/logo-big.png`).
  **Parsed-field copy icons** (2026-10-06): every field in Share's "Parsed fields" (title, link, description, hashtags, video link, thumbnail, Odysee slug, extra links = `F` in `app.js`) is wrapped in `.sl-iw` with a two-sheets SVG
  `.sl-fcopy` button inside its top-right corner (input gets `padding-right:2.6em`; a first version used absolutely-positioned "Copy" text pills that overlapped labels / borders). Empty field -> "Nothing to copy yet". Dark rule is `body.dark-mode #sl .sl-fcopy`. The `tools` sidebar family no
  longer lists `stats` (its wide table has no sidebar, commit 7d9da3f98), so `add_sidebar.py --family tools` can't re-add it.

**`build_tool_apps.py --apply` now runs the follow-ups itself (2026-11-14).** A rebuild writes the bare template page (no floating bar,
no A- / A+ / moon, no dark theme, no "More like this" sidebar, no bottom ad); mes.fm/darkroom went live like that after a second
`--only=darkroom` rebuild whose follow-ups were never re-run. `run_followups()` at the end of `main()` now runs `add_tool_page_controls.py`,
`add_sidebar.py`, `add_bottom_ad.py` with `--only=<the rebuilt pages>` plus `add_cross_links.py`; each only touches pages in its own lists, so
ad-free / sidebar-less pages are unaffected. `--no-followups` skips it. Still register a NEW tool in those scripts' lists first, and check the
built page has `compact-nav`, `TOOL-DARK` and (if it should) `MES-ASIDE` / `MES-BOTTOM-AD`. **Photo tools family:** `PHOTO_FAM` / `_photo_nav()`
in build_tool_apps.py gives photo, darkroom, draw, gallery and image-converter info-bar + burger links to each other; a new photo tool goes in
`PHOTO_FAM` and gets `**_photo_nav("<slug>")` in its APPS entry.

**Rebuild follow-ups are now stable (2026-11-05).** `add_tool_page_controls.py`, `add_sidebar.py` and `add_bottom_ad.py` take
`--only=<slug>[,<slug>...]` (a folder slug = its `index.html`, or a page file such as `weighted-average-calculator`), so after
`build_tool_apps.py --only=X --apply` run them with `--only=X` and nothing else is touched. Even a full run no longer churns:
(1) the "More like this" cards are picked by a fixed hash of (page, card) (`hpick()` in `add_sidebar.py`, plus the list neighbour),
not by the page's position in the list, so adding a tool changes about 1 page instead of ~170; (2) the TOOL-DARK block goes back exactly
where it was, and on a fresh page after the floating-bar CSS, so a second run no longer swaps the two. Checked: a second full run of all
three (and `add_cross_links.py`) leaves every file byte-identical. If one of them starts rewriting unrelated pages again, that is a bug
in the script to fix, not churn to throw away. `add_sidebar_math.py` got the same treatment on 2026-11-06 (it had rewritten ~210 article
pages on every run): cards = the list neighbour + two `base.hpick()` picks, the `MES-ASIDE-HEAD` block is refreshed where it sits (later
scripts add `<meta name="mes:hive">` after it, and re-appending it before `</head>` made it hop below that tag each run), and `--only=<slug>`;
a second full run changes 0 of 222 pages.
