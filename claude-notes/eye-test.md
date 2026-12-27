# eye-test
- **MES Eye Test** (2026-12-26, /edits 6ef63c133312, `mes.fm/eye-test`, teal `#0c6b78`). Source `tool_apps_src/eye-test/`: `lib.js` (MESEye, pure), `app.js`,
  `app.css`, `content.html`, `seo.html`. Test: `node tool_apps_src/eye-test-tests.js` (add `v` for the simulated people's numbers). Build:
  `python3 build_tool_apps.py --only=eye-test --apply`. Icon and share picture are drawn (no AI art).
- **Sizes are real**: the person fits a drawing to a bank card (85.6 mm; on a phone the card stands up and its 53.98 mm side is used) or types the screen
  diagonal. Kept as **device** pixels per mm per screen (`S.cals["<w>x<h>"]`), so browser zoom in Chrome does not spoil it; Safari's zoom does (text says so).
  Every length goes through `px(mm)` (CSS px) or `dpm()` (device px on the canvas).
- **Honest floor**: `floorLevel()` = smallest line whose strokes are 1.5 device pixels wide. The test ends there, the result is then "or sharper" (`limit: "floor"`),
  no warning is given for it, and the distance screen says how far back to sit for 20/20.
- **Staircase** `Stair()`: one sign a line down to the first miss, back two lines, then 5 a line until fewer than 3 are right; scored by the letter. The contrast
  test (levels = minus log contrast, 3 a line) and the colour test (levels 0..-5, 2 a line) use the same machine. Tested on simulated people: within 0.05 logMAR.
- **Colour plates**: gray dots and dots moved along one confusion line in u'v' at the same light level, brightness mixed at random (idea of the Cambridge Colour Test).
- The paper is white in both themes: `--ey-paper`, `--ey-pink`, `--ey-sel` are properties because TOOL-DARK rewrites literal colours.
- Not built on purpose: red / green (duochrome) test and any glasses prescription (screen colours are too broad, and people would order glasses from it).
- One box: `show({title, eye, cls, stage, panel, keys})`; `is-test` = white stage with a canvas. Phones open Fill window by themselves (`big()`).
  Results only in localStorage `mes-eye-test:v1`. Debug: `__ey.d()` = `{cur(), give(answer | null = right)}`, `__ey.run("far")`.
