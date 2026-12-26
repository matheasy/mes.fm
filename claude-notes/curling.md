# curling

- **MES Curling Simulator** (2026-12-26, `mes.fm/curling`, blue `#1c5fb8`, /edits a1338db8c31f; short links `/curling-simulator`, `/curling-rules` ... in one `vercel.json` rule). Shared 3D stage, settings kit and styles: `shared-sports-games.md`.
- `lib.js` (`MESCurl`, pure, metres: y = 0 is the tee of the far house, the stone comes from y = 28.35, x right): friction `a = K / sqrt(v)` (K 0.0693, so a tee draw is 1.89 m/s and 25 s), curl turns the path by `C K / v^1.5` (about 1.2 m on a draw). Both have closed forms (`speedFor`, `distFor`, `timeFor`) that the tests compare with the stepped simulation: change K or C only together with them. Sweeping: 20 % less friction, 40 % less curl, energy bar.
- Rules in the lib: hog / side / back line, free guard zone (first 5 stones), hammer, blank end keeps it, extra end, early finish when the lead is out of reach. The computer (`ai`, 4 levels) tries candidate shots with the real simulation and adds an error by level; about 110 ms with a full house.
- `app.js`: match / draw contest / 8 puzzles / practice, computer or two players on one device, tap the house map to aim (the solver finds weight and broom), release by button or by timing. `window.MESCurlingDebug` drives it from a test (`aimAt`, `throwNow`, `skip`). The tests read the puzzles out of `app.js` and prove that each can be solved.
- The 2D view draws the house map itself, so `draw2D` hides the small map. It returns early while the stage has no size (another tab is open), or the radii become negative.
- No online play: a throw is one number set, so a later `/api` could copy the basketball one (`basketball.md`).
- Test: `node tool_apps_src/curling-tests.js`. Build: `python3 build_tool_apps.py --only=curling --apply`.
