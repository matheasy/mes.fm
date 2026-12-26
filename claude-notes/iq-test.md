# iq-test
- **MES IQ Test** (2026-12-26, /edits 4dff765e1ce5; ideas from the cousin's eyes.mes.fm/iq, all questions our own). Source `tool_apps_src/iq-test/`:
  `lib.js` (MESIQ engine), `bank.js` (word questions), `app.js`, `app.css`, `content.html`, `seo.html`. Server `mes.fm/api/iq.js`.
  Test: `node tool_apps_src/iq-test-tests.js`. Build: `python3 build_tool_apps.py --only=iq-test --apply`.
- **`lib.js` and `bank.js` are copied byte for byte to `mes.fm/api/_iq-lib.js` / `_iq-bank.js`** (the test checks): `cp` after every edit. The server
  gives out the seed, keeps the clock and scores the answers with the same code. **Changing a generator or the word bank changes what an old seed
  gives**: old results keep their score, but their questions are hidden ("The questions were changed since this test") when the count no longer fits.
- **Questions:** `KIND` = 19 kinds, `MODES[..].plan` = "kind + level 1-5" in order (full 36 / 30 min, quick 12 / 10 min, pics 30 / 25 min without words).
  A generator returns null when a draw is not clean (two answers fit, mirror image equals the shape, two rules explain the rows) and `makeQ` draws
  again. Pictures are dark ink on white paper in both themes: `--iq-paper` is a property because TOOL-DARK rewrites literal `background:#ffffff`.
- **Score:** 3-parameter model with guessing, b = -2..2 for level 1-5 (our own guess), normal prior, mean of the posterior. All right = 139 (full), 125
  (quick); pure guessing is about 63. The page says clearly that it is for fun and not clinical: keep that note on the start, the result and the text.
- **Server data (Upstash):** `iq:s:<id>` one-time start (3 h), `iq:r:<rid>` result (400 days; edit key kept as a hash), `iq:b:<mode>:all|YYYY-MM` boards,
  `iq:h:<mode>` how many got each score (percentile shown from 30 results on), `iq:items` right / wrong per kind and level: **use it to set the levels
  better once there are a few hundred results.** Not ranked: over time + 90 s, under 4 s a question, more than half empty. Optional `IQ_ADMIN_KEY`
  removes a name (`{a:"admin", admin, rid}`).
- On localhost or with `?mock=1` a stand-in in localStorage answers instead of the server. Debug: `window.__iq` (`fill(8)` answers 8 of 10 right).
- Art (2026-12-26): icon ChatGPT, share picture Gemini.
- Links: `?r=<rid>` checked result, `?v=<text>` unchecked result, `?q=<mode>.<seed>` the same questions for a friend (not ranked).
- Hive: `MESScoreShare` for a post, `MESHiveStore` app `iq-test` for the list of results (locked by default).
