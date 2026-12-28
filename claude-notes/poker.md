# poker

- **Poker** (`/poker`, notes started 2026-12-24): No-Limit Hold'em with play chips against computer players, odds calculator, hand rankings. Source `tool_apps_src/poker/`, tests `node tool_apps_src/poker-tests.js` (119).
- **Fill window** (2026-12-24, js v2): `addPanel()` puts `main_js/panel-view.js` on `#pk-game`, the stage is `#pk-table`. Sideways the panel holds the buttons and the table takes the height; at 520px height or less the seats are smaller (0.68em) and the centre sits higher, or the plates cover the pot.
- The table's colours are variables; in dark mode the suits and speech bubbles need their own values, because the generated TOOL-DARK block lightens them to the point where red on white can't be read.
- Not in the MES Games app any more (Apple, 2026-12-28, see `app-bundles.md`). "Play money only" stays visible on the page: the stores' answers about simulated gambling rest on it.
