# taxi-fare-calculator
- **MES Taxi Fare Calculator** (2026-12-28, /edits 8ff2d83e430b, `mes.fm/taxi-fare-calculator`, amber `#8a6100`; short links `/taxi`, `/cab-fare` ...). Source `tool_apps_src/taxi-fare-calculator/`
  (`lib.js` = TX, pure; `data.js` = rates, one line per city, layout in its first lines). Test: `node tool_apps_src/taxi-fare-calculator-tests.js`. Build: `python3 build_tool_apps.py --only=taxi-fare-calculator --apply`.
- **Never show Uber or Lyft prices or compare with them** (their rules forbid it): only plain buttons to their sites.
- **Rates only from an official source** (`s`, `sn`) with the day it was read (`chk`). No official rate = city left out. Left out in December 2026: Kamloops, Whistler, Mississauga, London ON, Moncton, Fredericton, Charlottetown, Yellowknife,
  Chicago, Dallas, Austin, Portland, Honolulu, Paris, Berlin, Hamburg, Zurich, Lisbon, Mexico City, Singapore.
- To change a rate: read the source again, edit the city's line, set `chk` (and `eff`), run the tests. A rate known in advance goes in `next: {from, t}`; the page changes over by itself (Amsterdam, 1 January 2027).
- To look at again: Philadelphia fuel surcharge (monthly), Copenhagen (new figures from 1 January 2027), Madrid (2027 rise announced), Vancouver (a 3.92% rise was offered in May 2026, not in the November 2026 manual), Las Vegas fuel surcharge tier, Quebec (hearing on 17 February 2027).
- Least sure: Houston and Denver (unit of the waiting rate assumed), Brussels (time while driving not stated), Halifax (default rate; brokers may differ), Saint John (undated PDF), Tokyo (no late-night surcharge in the document).
- The fare is worked out without the meter's small steps: Calgary's, Vienna's and the Dutch government's own examples come out to the cent that way (they are in the tests). A real meter can be one step higher.
- `both: 1` (Vienna, Amsterdam, Copenhagen) = time is charged for the whole ride: a third slider appears, 30 km/h until it is moved.
- The comparison list holds only cities with the same money, so no exchange rates are needed.
- On phones the meter comes first and a yellow pill with the total appears when it is off the screen (sticky does not work: a parent has overflow hidden).
- Colours are custom properties under `html body.dark-mode #tx.tx`: with a plain `body.dark-mode #tx` the generated TOOL-DARK block wins and spoils the meter.
- Links `?c=vancouver&km=8&w=5&t=1&f=0&m=16&tip=15&x=0:1`, own rates `?own=start,perKm,perMin,least,CAD`. Debug `__tx`. Icon: Gemini.
