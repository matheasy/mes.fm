# march-madness

- **MES March Madness** (2026-10-27, `mes.fm/march-madness`, blue `#1d4ed8`; card in `tools.html` "Games &amp; Chance"; tools sidebar + bottom ad). NCAA men's + women's bracket maker.
  - **Shared lib:** `tool_apps_src/march-madness/lib.js` (`MESMM`) **must stay byte-identical to `mes.fm/api/_mm-lib.js`** (`cp` after editing; the tests check).
  - **Game numbers:** 0-31 R64, 32-47 R32, 48-55 S16, 56-59 E8, 60-61 F4 (60 = regions 0+1), 62 final, 63-66 First Four. Picks are 0/1/2 per game, 2 bits each, encoded as base64url with a "1" prefix.
  - **Model:** round 1 uses historical seed-pairing rates (`HIST`); later rounds use fitted seed ratings `SEED_R` (women ×1.3). Record nudge = 3 × (win% − usual for the seed). Finished games count 1 / 0; live games use ESPN's win probability.
  - **Results API:** `api/mm-bracket.js` reads ESPN's keyless scoreboard, one request per day from Selection Sunday + 1 to + 24 (Selection Sunday = 20 days before the first Saturday of April), plus the game summary for live odds.
    - Before Selection Sunday it answers "pending", so the page plays the last saved tournament, blind until "Show real results".
    - Cache: 30 s while live, 5 min during the tournament, 1 day after.
    - **After each tournament run `node mes.fm/api/mm-bracket.js --write <year>`** (writes `mes.fm/march-madness/data/{m,w}-<year>.json` + `index.json`) and commit.
    - If ESPN's Final Four games have no teams yet, set the region pairing in `PAIRING` in mm-bracket.js.
  - **Leaderboard:** `api/mm-picks.js` on Upstash (`mmb:<g>:<year>:e`, hashed edit key, 20 writes per IP hash per hour, env `MM_PICKS_ADMIN_KEY` for admin remove). A bracket posted or changed after the first R64 tip-off goes to a separate "Replay" board.
  - **Tests:** `node tool_apps_src/march-madness-tests.js`.
  - **Art:** placeholder PIL logos until Grok art lands (`import_grok_art.py march-madness --apply`, then bump the `tools.html` card's `?v=`).
  - **Rebuild:** `build_tool_apps.py --only=march-madness --apply` + the usual four follow-ups.
