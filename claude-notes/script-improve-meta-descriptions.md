# script-improve-meta-descriptions

- `improve_meta_descriptions.py` — lengthens too-short `<meta name="description">` text under `mes.fm/` (Bing Webmaster
  Tools' "Meta descriptions on many of your pages are too short", 281 pages flagged 2026-09-24; Bing wants ~150-160
  chars, the script's floor is 120). ~800 templated calculator-site pages (memes, quotes, dream homes, articles) get
  the page's own description (or, when it is just the "Title – Category – Site." boilerplate, title + category
  phrase) plus a site-specific tail sentence; ~50 standalone pages have hand-written copy in `HAND_WRITTEN`. Keeps
  `og:description`/`twitter:description` in sync and inserts a missing description. Also repairs four pages whose
  description attribute HTTrack corrupted (whole article stuffed in, closing quote missing, so the tag swallowed the
  next `<meta>`). Skips generated pages (`GENERATED` set) — for those the description lives in the generator
  (`build.mjs` / `build_math_qa_mirrors.py`), and the short ones were fixed there *and* in the output by hand, with no
  rebuild. Idempotent; **dry-runs by default (`-v` lists every change), `--apply` writes.** Not touched: ~130 article
  pages whose description is the whole article body (>320 chars; Google truncates, Bing doesn't flag) and the
  `1.html` "Page Not Found" pagination stubs.
