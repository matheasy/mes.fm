# circuit-simulator

- **Circuit Simulator** (2026-12-22, /edits 9ce073ef2019): DC circuits on a grid: drag parts from the bar, draw wires, tap to select, moving charges, voltage colours, series / parallel total worked out in steps, I-V graph, fuse that melts, share link. Physics = `MESCirc` in lib.js (`solve` nodal analysis with diode / bulb iteration, `reduce` series-parallel steps, `iv`), tests `node tool_apps_src/circuit-tests.js` (1,321, including every example circuit on the page). Shared kit, look and gaps: see school-physics.md.
  - `reduce` first prunes dead ends and self loops, and returns null when the battery ends are not joined.
  - `fit()` leaves 52 px on the right when a vertical part sits on the right edge, for its label.
  - Ammeters and wires are near-ideal; capacitors, coils and AC are not included (a listed gap).
