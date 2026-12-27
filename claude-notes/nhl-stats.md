# nhl-stats
- **MES NHL Stats** (2026-12-26, /edits f3b7fcaffd87). Real and adjusted stats of every season since 1917-18. Source `tool_apps_src/nhl-stats/`:
  `lib.js` (MESNHL: loading, factors, adjusting, own formula), `app.js`, `app.css`, `content.html`, `seo.html` (formulas and sources), `build_data.py`.
  Test: `node tool_apps_src/nhl-stats-tests.js`. Build: `python3 build_tool_apps.py --only=nhl-stats --apply`. Debug: `window.__nh`.
- **Data** (`mes.fm/nhl-stats/data/`, made by `build_data.py`, never edited by hand; bump `DATA_V` in `app.js` when it changes):
  `databank.json` = 1917-18 to 2017-18 from the Hockey Databank v13 (free, also commercially, but **its notice must be shown in full**: it is in the file and
  on the page); `wikipedia.json` = 2018-19 onward from the season articles of the teams on English Wikipedia (**CC BY-SA 4.0**: keep it a separate,
  labelled file, with the credit on the page). Not allowed or not free: the NHL's own API, Hockey-Reference, MoneyPuck, the Kaggle copies.
- **New season:** `python3 -I tool_apps_src/nhl-stats/build_data.py <databank folder> <empty folder for Wikipedia> --fetch`, twice (the first run finds which
  player articles it needs, the second uses them). Raise `LAST`. Read the report: `check` lines are teams whose players' goals, games or goalie wins do not
  match the standings (their article has no table or an unfinished one; the script then reads the players' own career tables). Wikipedia answers
  429 when asked too fast: the script waits. A new nickname goes into `ALIAS`, a new team into `WTM`.
- **Adjusting:** factor = target league average / own season's average, one for goals, assists and shots, times season length, times "your extra".
  Ways: `league` (any season), `fixed` (own numbers), `team` (own team's goals to a chosen team), `top` (best scorers), `place` (same rank per game), `raw`.
  Same season as the target = factor 1. "own" takes the player's own goals out of his league average. Rosters: 18 skaters / the season's own size.
- Shots before 1959-60, +/- before 1967-68, and shots and power-play goals after 2017-18 are not in the sources: shown as a dash, never as 0.
- Leaders start at 1942-43 by default: before that the seasons were so short and assists so rare that any league average gives absurd totals.
- The own formula is parsed by `compile` (no `eval`); unknown words are refused. Rules, tab, players and seasons are in the address, so every view has a link.
- No team or league logos or colours on purpose (trademarks): teams are letters only.
- Two wrong rows on Wikipedia are corrected in `FIX`, other spellings of a name go into `SAME` (the report line "perhaps the same man"), players no table names
  into `EXTRA`. Known small gaps on 2026-12-26: 2020-21 Arizona and Columbus and 2025-26 San Jose lack 2 to 5% of their skaters' games.
- Links: Databank players by number, newer ones by name and birth year (`toUrl` / `fromUrl`), because their numbers change with every data build.
- `select.ss-native` needs `width:1px !important` here, or the hidden lists make Fill window scroll sideways.
- Charts use 400 units of width on a phone and 760 elsewhere (`chartW`), so the letters stay readable.
- **Overview, sorting, goals first** (2026-12-26, /edits 589bba2671c8, js_v 2). New first tab `over`: `bars()` = real above adjusted for goals, assists and points of up to 6 players (`MAXP`,
  colours `CC`), totals / per 82 games / best season (`S.om`), goals-against-assists map, top ten careers. Ovechkin is first of the five default players. Goals come first everywhere and
  Leaders starts ranked by goals; Players shows goals, assists and points together (`S.st = "all"`).
- **Sorting:** Leaders sorts the whole list (`S.sort` = the ranking stat, `S.by` = name / real place, `S.dir` -1 = turned round; `o.at` = place in the ranking). Every other table is made
  sortable after each draw by `sortable()` (reads the bold number of a cell, dashes stay last, the `is-sum` row stays at the bottom, the choice is kept in `SORT`). A new `table.nh-tab` gets it for free.
- **First / second assists are not in either source.** Full lists start in 2009-10 (sportsdataverse/fastRhockey-nhl-data, labelled CC BY 4.0, but it is scraped from the NHL's feed, whose terms
  forbid scraping), so they were left out and the page says so. Do not add them without the owner's decision.
