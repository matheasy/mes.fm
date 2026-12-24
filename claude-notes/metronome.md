# metronome
- **Metronome** (2026-12-23, /edits ab6fe52128be): `/metronome`. Shared parts: see `chords.md`. Tests `node tool_apps_src/metronome-tests.js`.
  - Clicks are planned on the audio clock 0.12 s ahead (1.6 s when the tab is hidden) by a 25 ms worker timer; timing is counted in fractions of a bar, so it cannot drift. The picture reads the same clock.
  - When the number of beats changes in mid-bar the position is converted in beats, not bar fractions (it gave a double click before).
  - A phone may still pause a page whose screen is locked: the page says so and keeps the screen on while it runs.
  - Checked in the browser: exact 0.6 s at 100, trainer, silent bars, tap, keys, saved tempos, links. Not checked: long runs in a background tab, a real phone.
  - Debug: `MESMetroDebug` (`seen()` = the latest clicks, `frame()` draws by hand, because animation frames stop in a hidden pane).
  - Icon and share picture are drawn stand-ins: on 2026-12-23 ChatGPT was out of images, Gemini gave errors, Grok hung. Prompts are at the end of `grok-prompts-placeholders.md`; import with `/usr/bin/python3 import_grok_art.py metronome --apply` and bump the card's `?v=`.
