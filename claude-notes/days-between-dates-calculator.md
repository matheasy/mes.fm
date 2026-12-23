# days-between-dates-calculator

- **Days Between Dates** (2026-10-01, canonical `mes.fm/days-between-dates-calculator`, green `#2f7d32`; `/days`, `/days-between`, `/days-calculator`,
  `/days-between-calculator`, `/days-between-dates` 308-redirect to it in `mes.fm/vercel.json`). `build_tool_apps.py` got a `lib_from` option: the page's js is the
  calendar's `lib.js` (holiday engine `MESCal`, used for the business-day holiday regions) + its own `lib.js` (`DC`, date maths on "naive" wall-clock ms: calendar
  months with end-of-month clamping, user-chosen unit combinations `breakdown()`, weekday counts, business days, ISO week, DST-aware elapsed via Intl) + `app.js`.
  Inclusive-end option, time of day, weekend picker, custom days off, shareable `?start=&end=&u=` links. Logos are PIL placeholders until Grok art lands.
