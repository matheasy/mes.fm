# shared-ride-kit

- **`tool_apps_src/ride-kit/scene.js`** (`MESRideKit`, 2026-12-28; bike-ride and skytrain, put in with `js_parts`): outdoor scenery for three.js pages. No textures are downloaded, all are made in the page. A change needs a new `js_v` of both pages.
  - `K.init(THREE)`, `K.setSky({hour, cover, mist, far, az})` = sun, sky colours, haze and cloud shadows for every material at once (shared uniforms `K.U`); own materials through `K.mat({vs, fs})` with the GLSL helpers `skyBase`, `haze`, `lit`, `cloudShade`, ending with `K.END` (colour grade + tone mapping; it must start on its own line).
  - `K.skyDome`, `K.water`, `K.Ground` (tiles with levels of detail, skirts against gaps), `K.Field` (grass / flowers per cell), `K.Scatter` (trees, houses: detailed near, light far), `K.Bag` (build shapes with vertex colours and leaf cards) + `K.plantMat`, `K.Sound` (noise loops, hums, tones). All `update(x, z, ms)` calls take a time budget and return what is still waiting.
