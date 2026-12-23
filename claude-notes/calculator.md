# calculator

- **Calculator** (2026-10-01, `mes.fm/calculator`, rose `#c2255c`; card on `calculators.html` "Everyday Math & Health"). Built like `calendar` by
  `build_tool_apps.py` from `tool_apps_src/calculator/`: `lib.js` = pure maths (no `eval`: tokenizer + recursive-descent parser with `^`, `%`, `!`, implicit
  multiplication, `of`, deg/rad trig, `root`/`gcd`/`nCr`...; BigInt exact decimal multiply/divide with repeating-cycle detection; factorization, fractions,
  bases, Roman numerals, list stats; runs in node: `require('./tool_apps_src/calculator/lib.js')`), `app.js` = keypad + live result + history
  (localStorage `mes-calculator:v1`, `?q=` / `?tab=` links) + seven "More calculations" panels. It is registered in the same script lists as `unit-conversion`
  (`add_tool_page_controls`, `add_bottom_ad`, `add_cross_links` CALC_DIRS, `add_sidebar` tools family, `build_search_index`, `organize_hub_cards`).
  After editing run `build_tool_apps.py --apply`, `add_tool_page_controls.py --apply`, `add_sidebar.py --apply`, `add_bottom_ad.py --apply`. Logos are placeholders
  (PIL-drawn) until Grok art lands (`calculator/img/logo.png`, `logo-big.png` 1200x630, `img/calculator-logo.png`: same names). The "2D Graphing Calculator / 3D"
  cards at the bottom are real `<a class="mc-link">` links now that both pages exist.

  **Phone UX** (2026-10-03): at <=700px wide or <=800px tall the display (`#mc-display`: expression + live result) is `position:sticky; top:52px` (just under the 52px `#compact-nav`; `.inner-container{overflow:clip}` is forced there because its `overflow:hidden` breaks sticky) with a shadow and a card-coloured background (dark rule uses the `#mc` id prefix). A "Scientific keys" chip above the keypad toggles the x²/sin/... block; default = hidden when display + full keypad don't fit the viewport, and the choice is saved in `mes-calculator:v1` only once the person toggles (`sciPick`; the old `sci` flag alone is ignored). On `(pointer: coarse)` the field is `readOnly` + `inputmode=none` so keypad taps don't raise the system keyboard; the "Keyboard" chip (or tapping the field) enables it. Keypad keys are >=44px with `touch-action:manipulation`; the expression scrolls to its end while typing.
- **Calculator SI prefixes** (`tool_apps_src/calculator/lib.js` `PREFIX` / `PREFIX_RE` / `engFmt`): a prefix letter straight after a number (4.7k, 2M, 5m, 10u / 10µ, 3n, 22p) unless more letters follow (2pi, 3sin keep working); optional unit label after it (4.7kΩ, 100nF, 5ms) is ignored and reported. `#mc-note` line under the answer: "Read as ...", the engineering form, prefix help. "SI prefixes" chip = always show the engineering form.
