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
