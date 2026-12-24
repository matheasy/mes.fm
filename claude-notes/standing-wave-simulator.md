# standing-wave-simulator

- **Standing Wave Simulator** (2026-12-23, /edits 9ce073ef2019): string, open pipe, closed pipe, always shaken at the left end at frequency f. The picture is the exact steady state with a little loss (`MESWave.amp`, complex sin / cos), so resonance appears by itself. The strip below is the size of the swing against f; its red dot snaps to harmonics. Tests `node tool_apps_src/standing-wave-tests.js`. Shared kit and look: school-physics.md.
  - "Two waves": red = e^(-(alpha+ik)x) with the coefficient that makes the total exact, green = total - red (checked 2026-12-23: green is a pure left-going wave in all five cases).
  - `lock` = what a new length / tension / temperature keeps: the harmonic ("n", f follows) or the frequency ("f"). The tuning-fork example uses "f".
  - The drawn height is (gain / peak)^0.6 so that off-resonance swings stay visible. Said on the page.
  - Sound: "Hear it" = pure tone at f, "Pluck" / "Blow" = the harmonics with typical strengths. Stops when the tab is hidden.
