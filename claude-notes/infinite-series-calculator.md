# infinite-series-calculator

- **MES Infinite Series Calculator and MES Alternating Series Calculator** (2026-12-27, /edits 218ea495d9cc): two pages, one source
  (`tool_apps_src/infinite-series-calculator/`). `mes.fm/alternating-series-calculator` is its own `APPS` entry with
  `content-alternating.html` and loads the other page's script, so **bump `js_v` in both entries** and build both:
  `python3 build_tool_apps.py --only=infinite-series-calculator,alternating-series-calculator --apply`.
  Two pages because the searches differ ("alternating series" had 15,900 impressions in 90 days, "geometric series" 1,500);
  the texts, examples, first chart view (`data-page="alt"` opens on Hops) and FAQs are written separately.
- **Files:** `lib.js` = `MESSeries` (reads the formula, decides, sums), `steps.js` = `MESSeriesSteps.explain(r)` (the written solution and
  the list of tests), `app.js` = page. Debug object `window.MESSeriesDebug`. Address: `?a=<formula>&n=<first n>`; a bare `+` in it is a plus.
- **How it decides:** a_n is expanded for large n (exact fractions, powers of n, ln n, exponentials, factorials, separately for even / odd or
  every residue when signs repeat; sin / cos of non-multiples of pi are "waves"). The verdict follows from the leading part that does not
  cancel: comparison / Bertrand, Dirichlet for waves and repeating signs, geometric or factorial size. It is then checked against real terms.
  **When no rule applies the verdict is `none` ("Not decided") and only numbers are shown. Never turn that into a guess**: e.g. the
  Flint Hills series, `sin(n!)/n`, `1/n^(2+sin n)`.
- **Traps:** numbers typed as decimals can sit extremely close to a border case (`1/n^(1+10^-15)`), so exponents stay exact
  fractions; do not subtract nearly equal doubles. `(-1)^n/(sqrt(n)+(-1)^n)` alternates, goes to 0 and **diverges**. A sum is called "=" only when
  derived (geometric, telescoping, partial fractions, known power series); a match of digits is worded as a match.
- **Tests:** `node tool_apps_src/infinite-series-calculator-tests.js` (5,700 checks: verdicts of 397 series, sums, every solution's
  text and LaTeX, no test line that contradicts the verdict, every formula in `add_series_calc_links.py`). Four independent parts side by side:
  `for i in 1 2 3 4; do node tool_apps_src/infinite-series-calculator-tests.js $i/4 & done; wait`. Speed is measured in processor time.
- **Links from the lessons:** `add_series_calc_links.py --apply` puts the box under the `<h1>` of 22 lessons (SERIES-CALC markers, "In short"
  text for three) and sets title + description of `/alternating-series` and `/infinite-series-geometric-series-examples` (both at position 3 to 4 with
  0 clicks in 90 days). Run it again after rebuilding a lesson page.
- `/series-calculator`, `/sigma-calculator` and similar still go to `/sum-of-integers-calculator` on purpose.
- Pictures: Gemini (Brave), 2026-12-28.
- **Artwork** (2026-12-28): both icons and the alternating share banner are from Gemini; the infinite series share picture `img/logo-big.png` is put together from the icon and text (Gemini could not make the banner that night).
