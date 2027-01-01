# new-year-countdown
- **MES New Year Countdown** (2026-12-27, /edits 804dfbc32acd, `mes.fm/new-year-countdown`, indigo `#4338a8`; short links `/new-year`, `/new-years-eve` ...). Source `tool_apps_src/new-year-countdown/`:
  `lib.js` (NY, pure; uses the Clock's CK and the Calendar's MESCal through `lib_from`), `app.js`, `app.css`, `content.html`, `seo.html`. Test: `node tool_apps_src/new-year-countdown-tests.js`.
  Build: `python3 build_tool_apps.py --only=new-year-countdown --apply`. Its partner is `/new-years-resolutions` (own page, because people search for it separately).
- **Nothing to update each year**: the year comes from the clock. "Happy New Year" stays for `KEEP` = 1 hour after midnight, then the next year starts; `worldYear()` moves on an hour after the last place.
- Zones go through CK / MESZone, so B.C., Alberta, Manitoba and Cuba follow their 2026 changes also on old browsers.
- `CITIES` holds one place at least for each inhabited zone (37 different midnights). Niue shares American Samoa's. A new city: one line, the tests check it.
- Other New Years = `EVENTS`. Islamic and Jewish ones begin at sunset: counted to 6 pm the evening before (the note on the page says so). Nowruz = the moment of the equinox, the same everywhere.
- The visitor's message sits in the `#m=` part of the link, so it never reaches the server or the statistics; no entry in `track.js` needed.
- The stage is a night sky in both themes: colours are `--ny-*` properties because TOOL-DARK rewrites literal ones. Fonts there use container units (cqw / cqh), so Fill window and full screen scale by themselves.
- Rehearsal: `shift` moves the page's clock. Debug: `__ny.to(ms before midnight)`, `__ny.draw(n)`, `__ny.real()`.
- Icon: Gemini. Share picture = that icon with the title, drawn with PIL. The world map reads `/maps/data/countries-110m.json`.
- Not built twice on purpose: any other date is `/countdown-to-date`, an event for people in several zones is `/reminder`.
- **Search work, 2026-12-31** (Search Console: 3,169 views, 13 clicks, position 8; words "new year countdown", "new year's eve clock", "count down clock to new year"). `doc_title` and the heading now start with those words. The running clock is in the tab's name only while the tab is hidden (`document.hidden`): Google renders the page and keeps the name it sees, so a visible page keeps a real title with the year (it rolls over by itself an hour after midnight). `#ny-ans` in `seo.html` answers "how long until New Year" live. The table "which countries first" is written by hand from `NY.groups()` (London and New York times); redo it if a zone changes its offset.
- **Full screen, practice, order of places (owner's request, 2026-12-31).** In Fill window / Full screen the sky covers everything and `#ny-menu` (bar + `#ny-pull` tab) lies over it: opens hidden, pulled down by drag, tap or H; the tab fades after 3.5 s. No `stage` is passed to MESPanel, so there is no side panel here. The toast moves into the filled card.
- Practice = `#ny-try` buttons Real time / 10 sec / 1 min / 5 min (`prac`), plus a "Back to real time" pill on the sky. The world part always uses the real time.
- The world part steps through `G.groups` by index (`sel`, `follow` = now): arrows, slider, list and Play all call `go2(i)`. The list scrolls inside itself, never the page. City buttons in the card set the big clock.
