# half-life-simulator

- **Half-Life Simulator** (2026-12-23, /edits 9ce073ef2019): grid of nuclei beside the N-t curve, 16 real isotopes, count-rate and ln N graphs, age from % left, Geiger clicks, quiz. Physics = `MESHalf` in lib.js, tests `node tool_apps_src/half-life-tests.js`. Shared kit and look: school-physics.md.
  - Every nucleus gets its own random life (in half-lives) once per sample, so time can be dragged back and forth and the count is always the same at the same time. Changing T does not draw a new sample, changing N does.
  - Time inside the page runs in half-lives (`x`, 0 to 6). `MESHalfDebug.x = 2` sets it and stops the run (use it in a hidden pane).
  - Decay products count as stable: no chains. Said on the page.
