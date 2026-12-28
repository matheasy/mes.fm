# new-years-resolutions
- **MES New Year's Resolutions** (2026-12-27, /edits 804dfbc32acd, `mes.fm/new-years-resolutions`, green `#1c7a50`; short links `/resolutions`, `/habit-tracker`, `/goal-tracker` ...). Source `tool_apps_src/new-years-resolutions/`
  (`lib.js` = NR, pure). Test: `node tool_apps_src/new-years-resolutions-tests.js`. Build: `python3 build_tool_apps.py --only=new-years-resolutions --apply`.
- Goal kinds: `week` (1-7 days a week), `total` (reach a number), `once`. `log` = {day: amount}. All in localStorage `mes-new-years-resolutions:v1` (cleaned by `NR.state` at every load and import).
- Streaks: every-day goals count days, all others count **weeks** in which the target was reached (Monday first). A day or week still running never breaks a streak.
- Pace compares with the whole days already behind us, today not counted; no verdict on the first day.
- From October on the page plans the next year (`planYear`). Old years stay behind the year buttons; "Bring over my goals" copies them without their ticks.
- An id must be a string: `/regex/.test(undefined)` is true for "undefined", which once gave every goal the same id (there is a test).
- Card = canvas, A4 at 150 dpi, first 12 goals. Printing puts the picture in `#nr-paper` and hides the rest of the page.
- Debug: `__nr.today("2027-03-11")` pretends another day. Icon: Gemini.
