# script-remove-gtm

- **2026-12-22 (/edits 76d9509dadf0): every container removed.** The owner uses no Tag Manager or old Analytics any more. The script now matches any GTM id and also cleans the root templates; the last 1,027 pages (all tool pages from `tool_page_template.html`, mortgage, grade, BMI, timer ...) are clean. Page views come from `main_js/track.js` only. Never add a GTM block back.

- `remove_gtm.py` — removes the dead Google Tag Manager container (`GTM-T7H6J87`) from the 140 `mes.fm/percentagecalculator` pages that still
  loaded it (head snippet + body `<noscript>`). The container only held a Universal Analytics event tag (`UA-18189318-5`, dead since 2023), a
  scroll-depth listener and a custom-HTML tag pushing a `calculation` dataLayer event that only fed that dead tag: a ~390 KB `gtm.js` per page
  (and a "tracker" flag in Brave/uBlock) for no data; page views come from `main_js/track.js`. `percentagecalculator-app/build-www.py` now
  anchors its head-strip on the "Legacy Universal Analytics removed" comment that follows the old snippet (app output unchanged apart from
  whitespace). Idempotent; **dry-runs by default (`-v` lists pages), `--apply` writes.**
