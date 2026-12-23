# shared-sidebar

- **Sidebar rework** (2026-10-02, `aside.js` sections 1 / 2b / 4, `aside.css`, `build_aside_recs.py`): (1) the column is **no longer sticky** -- ad first, then the related cards run down the side with the
  page. (2) **Cross recommendations**: calculator / meme / puzzle / tool / timer pages get a "Free math video tutorials" block, the math-hub article pages (`math-qa`, `cubic-formula`,
  `vector-functions-problems-plus`) a "Free calculators" block, appended by JS from `main_js/aside-recs.json` (curated slug lists in `build_aside_recs.py`, titles/thumbnails from
  `search/index.json` -- run it after `build_search_index.py`); it keeps adding cards until the column is as tall as the content next to it (3-100 cards, so it ends at the footer, re-checked when the content grows or shrinks via a ResizeObserver; extra cards are trimmed again) -- block 1 = the cross-family recommendations, block 2 = filler (more of the page's own family from `aside-random.json`, or the 77-page `mathall` pool for math pages) -- or one row of four when the sidebar sits under the content.
  Not shown on the 9/11 / Hutchison / science / conspiracy / crypto / mathiew / livestreams mirrors. (3) **Hide**: a `›` button next to the switch-sides arrow hides the sidebar (the content takes
  the full width; "Show sidebar" appears as a 4th segment of the Standard | Wide | Theatre switch); saved as localStorage `asideHidden`, restored before first paint by the head snippet
  (`add_page_theatre.py` second pass, also in `add_sidebar.py` HEAD_BLOCK). Only >= 1200px where the sidebar sits beside the content.
- **Smart recommendations + Jump-to rail** (2026-10-02, `build_aside_recs.py` -> `main_js/aside-recs.json`, `aside.js` section 4, `jump-aside.js/css`, `add_jump_aside.py`): the sidebar blocks are
  *context-aware*: every page gets topic tags (`tags.fam` by `data-aside-family` + `tags.pat` path regexes) and items carry tags `g`; blocks are ranked by overlap (ties shuffled).
  Calculator-world pages: "Try it with MES tools" (only where a page has `ctx` deep links) / "Related calculators & tools" (ranked: the percentage calculator gets Grade, Inflation, VAT
  first), "Free math video tutorials", "More from MES" (own family), "More free calculators & tools". Math pages: "Try it with MES tools" -- **deep links that open a calculator with
  the page's own example typed in** (`CTX` in the script: Problems Plus 5 -> CAS with the launch-angle equation + 2D graph of it; Problems Plus 6 -> a 3D helix; cubic formula -> CAS cubic
  + 2D graph; ...) -- then "Calculators for this topic", "More math tutorials" and "Math memes & puzzles". **Math Q/A livestream replays are only ever recommended on other
  `/math-qa*` pages** (pool `qa`, never in `math` / `mathall`; decided 2026-10-02: they look poor outside their own section). Jump-to pages (`cubic-formula`, `vector-functions-problems-plus`,
  `moon`; the Hutchison / ferrocell / Norman Patricia / Nancy reports are left alone on purpose) get the sidebar as a **fixed rail on the side opposite the "Jump to" list from 1500px**
  (`jump-aside.js` builds the markup and loads `aside.js`; Wide / Theatre shrink the article by the rail's width via `--toc-w`; hide / show shares `asideHidden`). Re-run
  `build_search_index.py` then `build_aside_recs.py --apply` after adding pages.
- **Second sidebar ad (300x600)** (2026-10-02, `aside.js` `AD2_SLOT`, `aside.css` end): after the 7th card in the column (counted over the page's own related cards + ours) a labelled, fenced-off
  "Advertisement" box with a responsive Vertical AdSense unit (300x600 / 160x600), only when the content is at least ~760px taller than the column at that point (so short pages never get it), never on the Jump-to rail,
  requested lazily (IntersectionObserver, 300px margin) and collapsed by the same blocker/unfilled watcher as the top ad (more cards then fill the space). **On since 2026-10-02: `AD2_SLOT` = `2932057652`** (the unit; was off until it was set) -- the
  slot id of the AdSense unit "Sidebar Half Page 300x600" (Display, Vertical, Responsive); `?aside-debug` shows a hatched placeholder where it would go (checked: 7 cards, ad, then 40 more cards down to the footer).
- **Cluster + graphing recommendations + "Show sidebar" after an automatic collapse** (2026-10-02): (1) the 9/11, Hutchison and conspiracy pages recommend only each other (`aside.js` `CLUSTER`: 9/11 pages ->
  9/11, Hutchison, conspiracy in that order; Hutchison -> Hutchison, 9/11, conspiracy; conspiracy -> conspiracy, 9/11, Hutchison), never calculators or math; pool `cl` in `aside-recs.json` is built
  from each page's own `data-aside-family`, minus hubs and the graphic jumper clips (`BAD` in `build_aside_recs.py`). **crypto** and **science** pages get the full mix (their own family first -- `cl.crypto` / `cl.science`, tiny pools -- then ranked related calculators/tools (Impermanent Loss first for crypto), math videos, more tools); **mathiew** pages (humour) recommend only math memes (`aside-random.json` `memes`); `livestreams` still gets none. (2) The 2D / 3D
  graphing calculators (wide pages, no column) carry `<aside class="mes-aside mes-aside--inline" data-aside-family="graphing">` in their `content.html` + `aside.css` / `aside.js` tags: a 4-column card grid
  under the tool (up to 12: "Try it with MES tools" deep links like the derivative of x² sin x, related calculators, math videos). (3) When Wide / Theatre collapse the sidebar below the content (1200-1359px),
  "Show sidebar" appears in the width switch and brings it back beside the content (`html.aside-force`, localStorage `asideForce`; choosing any width resets it).
- **Livestream recommendations** (2026-10-02): `build_aside_recs.py` also writes pool `ls` = the numbered MES livestreams from `livestreams/playlist.json` (public + upcoming), tagged by topic from their
  titles (`TOPIC` regexes: hutchison / 911 / conspiracy / science / crypto-AI), with the stream's mes.fm mirror page as the target where one exists (140, 141) and the YouTube video otherwise (opens in a new
  tab, `x: 1`). `aside.js` `LS_PREFS` decides who gets which: Hutchison -> hutchison, science; 9/11 -> 9/11, hutchison, conspiracy; conspiracy -> conspiracy, 9/11, hutchison; science -> hutchison, science;
  crypto -> crypto, science, hutchison -- as a "Related MES livestreams" block (up to 8, best topic match first) right after the page's own family block. **Never on math, calculator, tool, meme or mathiew
  pages.** Also new: blocks are now *mixed in proportion* (3 : 2 : 2 : 1 ...) instead of filled one after the other, so a short page's column still shows a bit of everything.
- `add_sidebar.py` — the "More like this" side column (2026-09-25: piloted on `percentagecalculator`, then rolled out the same day to
  `gradecalculator`, `gpacalculator`, `bmicalculator`, `mortgagecalculator`, `inflationcalculator`, the `timer` quote pages, then
  `vatcalculator`, `pokemongocalculator` and the mes.fm-level `memes/` and `puzzles/` galleries = 925 pages; the two galleries have no
  calculator, so their `hub` card links the gallery and thumbnails come from `mes.fm/img/memes-thumbnail` (found via each page's main image when
  the slug differs); puzzle `solution.html` pages get the aside but are never recommended (`hide_files`); never the gallery/hub pages,
  numeric pagination pages or tool-shell pages; timer/speedreader/emoji/... tool pages, youtubemoney and the build.mjs / Hive-mirror
  pages are deliberately left out). `FAMILIES` is config-driven: per family its
  gallery-item `sections` (folder, card label), tutorial-type top-level pages become the articles; thumbnails are found by
  `<slug>-thumbnail[-2]` anywhere under the family's `img/`. At >=1200px `.outer-page-content` becomes a
  grid: the usual 46em content column + a 300px sticky `<aside id="mes-aside">` (300x250 ad slot + 4 related-page cards + 1
  random card from `main_js/aside-random.json`), with a button to move it to the other side (`html.aside-left`, localStorage
  `asideSide`). Below 1200px there is no ad and no columns — the cards just sit under the content. Assets: `main_js/aside.css`,
  `main_js/aside.js`. Per page, marker-delimited: `MES-ASIDE-HEAD` (css link + saved-side script), `has-aside` on
  `#outer-container`, `MES-ASIDE` (the aside, inserted before the `</div>` that closes `.outer-page-content`), `MES-ASIDE-JS`.
  Cards are static links (crawlable internal links), picked by rotating through the family list so inbound links spread evenly. The random card's title comes from `aside-random.json` and is set with `textContent`, so both generators store it HTML-*decoded* (`html.unescape`); the static cards keep the page's encoded title, which the browser decodes (a title with `&#128591;` / `&#039;` used to show the raw code in the random card).
  The ad slot is AdSense unit "Sidebar 300x250" (`8429975111`, `DEFAULT_SLOT`; `--ad-slot` overrides, re-runs keep each page's own slot);
  with an empty slot the box is hidden and no ad is requested (`?aside-debug` shows where it will sit). `.inner-container`
  gets `overflow: clip` at >=1200px because its template `overflow:hidden` would otherwise stop `position: sticky` working. To
  roll out to another family add it to `FAMILIES` (needs the same `<!-- side bar -->` + `outer-page-content` markup). Keep the
  ad off `youtubemoney`, contact/privacy/donate and the graphic 9/11 mirrors. `percentagecalculator-app/build-www.py` strips the
  aside from the app build. `--remove` strips it again. Idempotent; **dry-runs by default (`-v` lists pages), `--apply` writes.**
  Same session: the percentage calculator's equation rows became wrapping flex lines (`.eq-text` sentence + Answer box) so the
  Answer no longer overlaps the inputs at larger A+ sizes.

  **Wide page option** (2026-09-30): `aside.js` ("2b") puts a "↔ Wide page" pill at the right end of the content column's title row (classic
  `.page-content`; in the math shell inside the "Part of" box), >=1200px only. On = `html.page-wide` (localStorage `pageWide`, shared by every
  sidebar page; restored before first paint by the `MES-ASIDE-HEAD` inline script, back-filled onto the ~1,100 existing pages by
  `add_page_wide.py`, emitted for new ones by `add_sidebar.py`'s `HEAD_BLOCK`): one column (content ~1070-1090px), the sidebar ad hidden
  and never requested (turning Wide off requests it then; the bottom ad is unaffected), the "More like this" cards a 4-column grid under the
  content, the ⇄ side switch hidden. CSS at the end of `aside.css`.
- `add_sidebar_math.py` — the same "More like this" column for the individual MES **article pages in the math-hub shell** (162 pages:
  Problems Plus 1-5, the MES Math Q/A mirrors, cubic-formula step pages, the 9/11 / Hutchison / conspiracy / crypto / science Hive
  mirrors; every `mes.fm/<slug>/index.html` with `<div class="container">`, a "Part of ..." box, an `<article>`, the AdSense loader and
  a Comments block). NOT the Jump-to-menu pages (911, cubic-formula, vector-functions-problems-plus, hutchison-tom-sky, moon, ferrocell,
  norman-patricia), the tile hubs (no `<article>`: conspiracy, crypto, mathiew, science, djw) or ad-free pages. This shell has no
  `.outer-page-content`, so the blocks from the "Part of" box to the Comments box are wrapped in `<!-- MES-COLS-START --><div class="mes-cols">
  <div class="mes-col-main">` ... `</div><aside id="mes-aside">...</aside></div><!-- /MES-COLS-END -->` and `aside.css` makes `.mes-cols` two columns
  from 1200px (`.container.has-aside` widens 760 -> 1092px, footer included); below that the cards sit under the comments, no ad. Cards are
  text-only (the pages' images are big video posters), taken from the page's group = the first link of its "Part of" box, plus that group's hub.
  Same aside.js/aside.css/ad slot as the classic pages (dark rules also match the shell's `body.dark`). **These pages are regenerated by
  build.mjs / build_math_qa_mirrors.py / convert_mirror_pages.py without any of this: re-run `add_sidebar_math.py` and `add_bottom_ad.py`
  after rebuilding one.** Idempotent; **dry-runs by default (`-v` lists pages), `--apply` writes**; `--remove` strips it.
- Tool pages: `add_sidebar.py`'s `tools` family (a "collection": emoji, latex, timezone, symbols, stats, speedreader, timer, youtube-thumbnail
  and the four rebuilt calculators, each recommending the others + the All Tools hub + a calculator) and `add_bottom_ad.py`'s `TOOL_DIRS`
  cover the tool-shell pages. `build_tool_apps.py` regenerates four of them: re-run both scripts after it.

- `add_bottom_ad.py` — a fixed 300x250 AdSense unit ("Bottom 300x250", slot `8852646945`) after the Comments block, just above the
  footer, on individual pages (started on `gradecalculator`, then rolled out 2026-09-25 to percentage, gpa, bmi,
  mortgage, inflation, the timer quote pages, vat, pokemongo and the mes.fm `memes/` + `puzzles/` galleries = 936 pages; sidebar + bottom ad share a page, the two scripts keep their `<script>` tags in a
  fixed order so either can be re-run). Per page: `MES-BOTTOM-AD` (an "Advertisement" label + a reserved 250px holder, so no layout shift) and
  `MES-BOTTOM-AD-JS` (`main_js/bottom-ad.js`: creates the `<ins>` and requests the ad only when the box is within ~300px of the
  viewport, so an unscrolled bottom ad never counts as an unseen impression). Both ad boxes (this and the sidebar's, `aside.js`) collapse
  themselves when the ad is blocked (ad blocker) or unfilled, so no empty hole is left (`watchAd()` polls ~30s). **Only pages that already carry the AdSense loader are
  touched**, which keeps it off the ad-free pages (youtubemoney, contact/privacy/donate, graphic 9/11 mirrors); numeric
  pagination stubs (`1.html`) are skipped too. Add a family to `FAMILIES` to roll out. **Two units:** the fixed "Bottom 300x250" (`8852646945`) everywhere, and "Bottom Square Responsive" (`1532113018`, responsive unit asked for `data-ad-format="rectangle"` / `data-full-width-responsive="false"` by `bottom-ad.js` via `data-ad-mode="rect"`, 310px reserved (a wide ~810x308 rectangle was served live)) on `RESPONSIVE_FAMILIES` (percentage, grade, gpa, and since 2026-09-26 `math` = the 164 article pages in the wide math-hub shell, where a fixed 300x250 looked lost in the column) so the two could be compared per ad unit in AdSense; since 2026-09-28 every family (all calculators, tools, timer, memes, puzzles, math) uses the responsive unit, and the fixed unit is only reachable via `--ad-slot`. Idempotent, `--remove` restores the pages
  byte-for-byte; **dry-runs by default (`-v` lists pages), `--apply` writes.**

- **Sidebar flip on Jump-to pages, timer mute, clock full-screen controls** (2026-10-09): (1) the "More like this" rail on Jump-to pages (`jump-aside.js` builds its markup) now carries the same ⇄ flip button as the other sidebars (aside.js wires it; `jump-aside.css` shows it), so the side can be switched from either the Jump-to list or the rail (one shared `asideSide`). (2) Timer Display tiles have a speaker button next to the tab pin: `S.muted` (list of item keys `t:id` / `s:id` / `a:id` / `po` / `iv`, saved with the timer state) silences the ring / interval cues of that item only (banner still shows; the alarm-group tile mutes all its alarms at once). (3) Clock full screen: a control strip (Analog / Digital / Both, 12/24 h, Sec, Date, Theme) next to Close, auto-fading after 4 s idle; in landscape with Both, the face sits left and time + date right (`.ck-both` + grid) instead of the digital part being pushed off-screen.

- **"Newest calculators & tools" sidebar block** (`main_js/aside.js` section 3b): the 3 newest items of `/newest.json` (`latest`, then `calculators` / `tools`, newest `added` first), skipping the page itself and cards already in the column, right after the "More like this" list (on hub / Jump-to rail / graphing inline asides, which have no static list: after the first block section 4 adds). Not on the 911 / hutchison / conspiracy cluster, livestreams or mathiew (same as the calculator recommendations). The tall 300x600 ad's "after the 7th card" count ignores these 3 cards (`adCards()`) so it never splits the block, and section 4 never repeats one of them. No `?v=` bump: `main_js/` is served `max-age=0, must-revalidate`.
