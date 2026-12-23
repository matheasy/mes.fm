# inflationcalculator

- **Inflation Calculator 2.0** (2026-10-02, `mes.fm/inflationcalculator`) -- rewritten; the 2018/2019 MySQL-era snapshot and the Google Charts / jQuery code are gone.
  **Data is live:** `mes.fm/api/inflation.js` (Vercel function, edge-cached `s-maxage=12h` + `stale-while-revalidate=7d`) pulls World Bank `FP.CPI.TOTL` (annual, ~190 countries),
  FRED `CPIAUCNS` (US BLS CPI-U, monthly since 1913), StatCan vector 41690973 (Canada, monthly since 1914) and ONS `D7BT` (UK CPI, monthly since 1988) and returns one JSON
  (`v:2`, per country `{iso, cur, a:{s,v}, m:{s,v}}`; `a` = complete years only, the client derives the current year's YTD average from `m`; BLS skipped Oct 2025, so an annual mean needs >= 11 months).
  If one publisher fails its source is filled from the committed snapshot `inflationcalculator/data/inflation-data.json` (flagged `stale`); refresh that snapshot with
  `node mes.fm/api/inflation.js --write` (exits non-zero if any source failed). UK years before 1988 come from `data/uk-long-run-pre-1989.json` (the old retail-price-based long-run series),
  scaled to join the CPI in 1988 -- disclosed on the page. `data/legacy-cpi-2019.json` is the *old* snapshot, kept only so old `/inflationcalculator/s/<id>` share links (which stored CPI values, not years)
  can be mapped to the closest year; new share links are plain query strings (`?c=&s=&from=&to=&amt=`, `from`/`to` = `2000` or `2000-03`), no Redis. Front end = `js/inflation.js` (vanilla) + Chart.js 4 from jsDelivr
  (unpkg fallback): charts are `responsive` so Standard / Wide / Theatre resize them live (the old Google charts needed a refresh), each card has Expand (fixed full-screen overlay, Esc closes),
  PNG, range select and log scale; the data table has filter, newest-first, CSV, Expand. Don't use `container-type` on `#ic-app` -- it would become the containing block of the fixed Expand card;
  a ResizeObserver sets `data-w` instead. Page-level CSS is inline in `index.html` (so `display-controls.js` derives the dark theme); chart colours follow `body.dark-mode` via a MutationObserver.
  **Compare countries** (same day): the inflation chart card has a "+ Compare with..." select (up to 4 countries, removable chips, `&cmp=A|B` in share links). Each compared country uses its
  best source (monthly when the main chart is monthly and it has monthly data, else annual; an annual-only country on a monthly chart shows its year's rate); lines get their own colours
  (`cmpColors()`), a legend appears, and the main line's red/blue sign colouring and fill switch off while comparing.
  The inflation chart also has a **Log scale** toggle: rates can be negative, so it is a symmetric log (`y = sign(v)*log10(1+|v|)`; data plotted transformed, ticks from `SL_TICKS`, tooltips read the untransformed `dataset.raw`).
  **Money Facts links** (`add_inflation_fact_links.py`, idempotent, `--apply` writes): the eight facts that state an old price (bread, soup, gasoline, household income, first cell phone / PC, 1970 house, 1896 speeding ticket)
  get an "Adjust it for inflation" box after `#main-content`; `js/fact-cta.js` fills in today's value from `data/inflation-data.json` and the button opens the calculator pre-filled (`?c=&s=&from=&amt=`; `to` omitted = latest).
  Add a page to `FACTS` to extend it. The sidebar's "Try it" cards for the calculator and Money Facts pages are `CTX` entries in `build_aside_recs.py`.
  Bump `?v=` on the `inflation.js` tag when it changes.
