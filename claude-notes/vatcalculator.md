# vatcalculator

- **VAT Calculator 2.0** (2026-10-03, `mes.fm/vatcalculator`, olive-gold `#7a6200`; card on `calculators.html` "Money & Finance", `img/vatcalculator-logo.png`) -- rewritten from the 2013 jQuery
  page (old `js/calculatorf9e3.js` deleted). Built by `build_tool_apps.py` from `tool_apps_src/vatcalculator/` (`lib.js` + `app.js` + `app.css` + `content.html`, one served `js/vatcalculator.js`); **keeps ads**
  (AdSense, sidebar, bottom ad) unlike youtubemoney: it is in `add_sidebar.py`'s `tools` collection (its old one-page FAMILIES entry was removed), `add_bottom_ad.py` `TOOL_DIRS`, `add_tool_page_controls` TOOLS,
  `build_aside_recs.py` CALC + a `CTX` "Try it" pair on `/percentagecalculator` (VAT out of 120 in the UK, Ontario HST); `add_cross_links` / `build_search_index` / `organize_hub_cards` already listed it.
  Modes: net -> gross, gross -> net, VAT amount -> both, net + gross -> the rate; itemised invoice (qty x unit price, net or gross, per-line rate, 0% = exempt / zero-rated / reverse charge) totalled **per rate**
  (VAT rounded once per rate, the usual invoice method, or per line); country + province/state picker, rate chips, currency, rounding (cent / none / whole unit / 0.05), compare two rates, quick-reference table,
  worked steps, copy sentence / text / CSV, print, click a result tile to copy. **Maths is exact**: every amount is a BigInt rational in `lib.js`, rounded only where the tax is derived (half away from zero);
  number parsing accepts `1,234.56` / `1.234,56` / `1 234,56`. Tests: `node tool_apps_src/vatcalculator-tests.js` (12 groups; run after touching lib.js).
  **Rate table = `COUNTRIES` / `CA_ROWS` / `US_ROWS` at the top of `lib.js`** (row = code, name, group, currency, tax name, standard %, [[reduced %, label]], note); to refresh, update the rows, set `RATES_VERIFIED`
  (shown on the page + in the "all countries" table, with `SOURCES`), run the tests and `build_tool_apps.py --apply` (+ the follow-up scripts below). Verified 2026-10-03 against Tax Foundation (Jan 2026 Europe table; 1 Jul 2026 US
  state table), PwC Worldwide Tax Summaries (reviewed Jun-Sep 2026), TaxTips.ca (Canada) and news checks: Thailand stays at 7% (extended to 30 Sep 2027, statutory 10%), Russia is 22% since 1 Jan 2026, Vietnam 8% temporary
  to 31 Dec 2026, India GST 2.0 = 5 / 18 / 40, Indonesia effective 11% (12% statutory on 11/12 of the base; 12% on luxury goods), Estonia 24, Finland 25.5 / 13.5, Romania 21 / 11, Slovakia 23, Nova Scotia HST 14. Brazil has no single
  rate (note only); US = state base rates only (local taxes extra, said on the page). **Share links are plain query strings**: `?mode=net|gross|vat|rate&net=|gross=|vat=&rate=&c=<ISO>&g=<province/state>&cur=<ISO|none>&round=cent|none|unit|nickel`
  and `?view=items&items=<desc~qty~price~net|gross~rate rows split by |, each field URL-encoded>&how=line`; localStorage `mes-vatcalculator:v1`. **Old `/vatcalculator/s/<id>` links**: `vercel.json` rewrites them to the page, `fromOldShare()` fetches
  `/api/share?calc=vat&id=<id>` and maps the stored `{tax, value, rate}` (tax true = "add tax", value is the net price; false / `"false"` = gross) to a mode + rate in USD (the old page showed `$`), then rewrites the URL to the query form; a
  dead id shows a notice and a fresh calculator. `/vat` 308-redirects to it (already in `vercel.json`). Logos are PIL placeholders (`vatcalculator/img/logo.png` 512, `logo-big.png` 1200x630, `img/vatcalculator-logo.png` 512) until Grok art lands.
  After editing run `build_tool_apps.py --apply` (rebuilds every app: `git checkout` other apps' pages), `add_tool_page_controls.py --apply`, `add_sidebar.py --apply`, `add_bottom_ad.py --apply`, then `build_search_index.py` and `build_aside_recs.py --apply`.
