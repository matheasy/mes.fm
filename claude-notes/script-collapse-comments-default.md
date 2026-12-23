# script-collapse-comments-default

- `collapse_comments_default.py` — the Comments block now starts **collapsed** on every page (decided 2026-09-24): bar
  outlined (`hide-div-button button` / `mes-comments-toggle`, no `selected`) and `<div id="comments-box" class="hide">`.
  Collapsed means FastComments' embed + iframe load only on the first click of the bar (the IntersectionObserver in
  `main.js`/`comments.js` can't fire on a `display:none` target), so readers who never comment don't download it, and
  there's no layout shift at the footer. Patched across ~1,220 pages, every `build.mjs`, `child-template.html` and
  `math_qa_mirror_template.html`; `add_fastcomments.py`'s block() and `percentagecalculator-app/build-www.py`'s
  comment-stripper (now `[^>]*` on the box tag) were updated to match. Idempotent; **dry-runs by default, `--apply`
  writes.** New pages: use the collapsed markup above.
  Because a collapsed widget never loads, the bar shows the count itself: `main.js` / `comments.js` fetch
  `fastcomments.com/widgets/comment-count/<tenant>?urlId=<page URL>` (the endpoint FastComments' own count widget uses,
  CORS-open, ~100 bytes) when the bar nears the viewport and turn "Comments" into "Comments (N)" when N > 0 (nothing
  shown for 0; fails silently). `main.js?v=1.0.5` / `comments.js?v=1.0.1` carry it, bumped on every page that loads them.
