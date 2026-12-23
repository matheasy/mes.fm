# projectile-motion-simulator

- **Projectile Motion Simulator** (2026-12-22, /edits 9ce073ef2019): drag the arrow (speed, angle), the platform height and a target; planets, objects, quadratic drag; range / height / time steps with your numbers; graphs; quiz. Physics = `MESProj` in lib.js, tests `node tool_apps_src/projectile-motion-tests.js` (also tests the kit's number format). Shared kit, look and gaps: see school-physics.md.
  - Without air the closed formulas are used; with air it is integrated numerically (drag ½ρCdAv²). Changing a value keeps the fraction of the flight, so the ball does not jump to the end.
  - `fit()` keeps room for the aiming arrow above a high platform. Debug: `window.MESProjDebug`.
