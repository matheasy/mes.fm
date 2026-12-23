# hookes-law-simulator

- **Hooke's Law & Springs Simulator** (2026-12-22, /edits 9ce073ef2019): pull the mass and let go; one spring, 2 or 3 in series / parallel; ruler, forces, energy bars, force-extension graph, elastic limit, record readings like an experiment (with optional ±1 mm reading error), period. Physics = `MESSpring` in lib.js, tests `node tool_apps_src/hookes-law-tests.js`. Shared kit, look and gaps: see school-physics.md.
  - Springs have no mass; damping is linear (N s/m). The period card shows the damped period when it differs. Debug: `window.MESHookeDebug` (`kick(m)`, `step(s)`).
