# ideal-gas-simulator

- **Ideal Gas Simulator** (2026-12-23, /edits 9ce073ef2019): piston, thermometer, gauge; keep T, p, V, or no heat in / out. Graphs p-V with the path, p-T and V-T back to -273 °C, Maxwell-Boltzmann speeds; before / after table with the work done; quiz. Physics = `MESGas` in lib.js, tests `node tool_apps_src/ideal-gas-tests.js`. Shared kit and look: school-physics.md.
  - State is V (litres), T, n; p always follows from pV = nRT (litre x kPa = joule), never stored.
  - The path takes steps as powers of V and T, which is exact for all four kinds of change, so a typed jump still follows the right curve and the work is right.
  - The purple arc and all numbers are exact; the red needle uses the counted wall hits of the dots. Dots take up room, so hits are divided by `MESGas.crowd` (Henderson's hard-disc formula) and dots shrink above 10 % filling. Averages 0.94 to 0.99 of the exact value; coarser time steps make it read low (missed collisions).
  - Check without animation: `MESGasDebug.step(seconds)` returns the needle ratio.
