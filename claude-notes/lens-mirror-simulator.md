# lens-mirror-simulator

- **Lens & Mirror Simulator** (2026-12-22, /edits 9ce073ef2019): converging / diverging lens, concave / convex / plane mirror. Drag the object tip and F; principal rays with dashed virtual parts, screen with real defocus blur, case table, graphs (v, magnification, 1/u-1/v), worked steps in the "real is positive" or Cartesian sign rule, quiz. Physics = `MESLens` in lib.js, tests `node tool_apps_src/lens-mirror-tests.js`. Shared kit, look and gaps: see school-physics.md.
  - Picture coordinates: x > 0 is to the right of the lens / mirror; for a mirror the real image is on the left, so `im.x` = v for a lens and −v for a mirror. The height scale is stretched on purpose (said on the page).
  - "Real rays" traces the true spherical surfaces (Snell / reflection) and shows spherical aberration; principal rays are paraxial. While dragging, the view is frozen and refits on release.
