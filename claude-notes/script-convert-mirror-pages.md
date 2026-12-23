# script-convert-mirror-pages

- `convert_mirror_pages.py` — puts the bare Hive-mirror / link-hub pages (dark page, "<- mes.fm/911" back link, plain
  footer) in the math-hub page format used by `911`/`hutchison`/`science`/the Q/A pages: branded header (logo, title,
  tagline by hub: 911, hutchison, science, conspiracy, else the MES.fm mark), A-/A+/moon, hamburger nav, blue nav bar,
  floating compact bar, "Part of <hub>" box, standard footer. Shell = `hive_mirror_template.html` (a copy of
  `cubic-formula/child-template.html` with `@@BRAND_*@@` tokens). Three modes, picked per page: *standard* (rebuild from the
  template, lifting h1 / subtitle / `<article>` / video scripts and any page-specific CSS rules out of the old page),
  *chrome swap* (chaptered / multi-article pages: keep the body, swap only top bar, footer and scripts) and *hub swap*
  (conspiracy / mathiew / crypto link hubs; also sets the favicon + og:image for hubs with a `BRANDS` entry -- conspiracy, crypto). `moon` gets its own brand (`PAGE_BRANDS`: moon logo, "Part of MES Tools · MES Science", favicon + og image from
  `moon/img/`); never touches `bg`; `links`, `911djw` and `chatgpt` don't match and are left as they were. **Generators:** `911-alchemy`, `djw`,
  `ferrocell-specular-reflection`, `hutchison-tom-sky`, `norman-patricia-ai-email`, `conspiracy`, `crypto` and `mathiew` still emit the
  bare shell from `build.mjs`, so each `build.mjs` now ends by running `convert_mirror_pages.py --apply --only=<slug>` —
  a rebuild re-applies the shell instead of reverting it (new mirrors cloned from those templates: same one-liner).
  Idempotent (converted pages have an `#info-bar`); **dry-runs by default, `-v` lists pages, `--apply` writes.**
  `hub_swap` strips the header's A-/A+ buttons unless the page carries its own text-size script (`articleFontScale`); `conspiracy/build.mjs`
  does, and also has Collapse All / per-section fold buttons (a bare `.hidden` lost to `.card-grid`'s `display:grid`, so folds never worked
  until it became `.collapsible.hidden`) and re-runs `fix_mobile_header_controls.py` after converting, since that patch only lives in the output.
  `mes.fm/img/conspiracy-{icon,logo,logo-big}.jpg` (tile 900x600, favicon/brand 512 square, og 1200x630) come from one
  source image; the conspiracy tile sits last in the homepage `icon-grid`. `mes.fm/crypto` (2026-09-25) is the same kind of
  hub (own `build.mjs`, Posts card grid, `BRANDS['/crypto']`, `img/crypto-{icon,logo,logo-big}.jpg`; its tile sits between Science
  and Hutchison Effect, and its five post mirrors carry the Crypto brand + "Part of MES Crypto"). The art is one ChatGPT-made
  scene (a Bitcoin coin beside a red Hive-hexagon coin over a blockchain-node network), cut three ways: the 3:2 image resized
  to the 900x600 tile, a square crop around the coins for the logo, and a second wide render cropped to 1200x630 for og:image.
