# graphing-calculators

- **2D: Format, labels, picture preview, short links, My graphs** (2026-12-26, js_v 4; tests `node tool_apps_src/2d-graphing-calculator-tests.js`). Look = `St`, checked by `GC.styleOf` against `GC.STYLE`; per row `w d f lab lt lx ly` through `GC.rowOf` (links come from strangers and colours land in innerHTML, so nothing skips those two). **Links** are now `mes.fm/2d?g=...` (`GC.encodeLink / decodeLink`: rows joined by `~`, spaces `_`, awkward signs `!g` = ≥ etc., options after `:`, `y=` look, `v=` centre + half width + half height so any screen shows the same part). `/2d` is a redirect that turns `+` into a space, which is why a raw space reads back as `+`. Old `?s=` base64 and `?f=` links still open. `picture(o)` draws the graph anew by swapping W / H / dpr / ctx / view and calling `paint(false)`; never leave those swapped (try / finally). Labels: `drawLabels` picks a free place from the `spots` noted while each curve is drawn; dragged ones keep graph coordinates. The toast lives inside `.gc-layout` (it used to be behind the Fill window layer, so Link looked dead). Fill window and full screen keep the equations list. `window.MESGraph` for tests in a hidden pane.
- **2D Graphing Calculator** (2026-10-01, `mes.fm/2d-graphing-calculator`, capital D as requested; blue `#2160d0`) -- Desmos-style, built by
  `build_tool_apps.py` from `tool_apps_src/2d-graphing-calculator/`. `lib.js` = tokenizer + parser that emits JS source from a whitelist only (no raw user text
  is executed): functions, `x=`, implicit `F(x,y)=G`, inequalities (shaded), parametric `(x(t),y(t))`, polar `r=`, `{restrictions}` / `{0<=t<=6π}` ranges, sliders for
  free letters or `a = 2` rows, user functions `f(x)=...`, `⌊x⌋`/`⌈x⌉`/`|x|`; plus key-point numerics (zeros, extrema, intersections; node-testable).
  `app.js` = canvas renderer (grid, marching squares, adaptive function sampling that breaks at jumps/asymptotes, pan/zoom/pinch, trace, PNG, `?s=`/`?f=` links,
  localStorage `mes-graph2d:v1`). It is a wide page (`.outer-container` 80em override in `app.css`), so it is NOT in the `add_sidebar.py` collection.
  Run the same four scripts as the calculator after edits.
- **3D Graphing Calculator** (2026-10-01, `mes.fm/3d-graphing-calculator`, capital D like 2D; purple `#6a3fc4`; card on `calculators.html` "Everyday Math & Health",
  Grok art `3d-graphing-calculator/img/{logo,logo-big}.png` + `img/graphing-calculator-3d-logo.png`). Desmos-3D-lite, built by `build_tool_apps.py` from
  `tool_apps_src/3d-graphing-calculator/`. `lib.js` (`G3`, node-testable: `require('./tool_apps_src/3d-graphing-calculator/lib.js')`) = the 2D page's whitelist
  tokenizer/parser copied and extended: compiled functions take `(x, y, z, u, v, t)`, `θ` = `t`, sliders `P["a"]`, user functions `f(x, y) = ...` (1-3 args; a 2-arg one
  is also drawn). Row kinds: `surface` (`z = f(x,y)`, bare `f(x,y)`, also `x = f(y,z)` / `y = f(x,z)`), `implicit` (`F(x,y,z) = G`), `curve` `(x(t), y(t), z(t))`,
  `psurface` `(x(u,v), ...)` (ranges from `{0<=u<=2π, -1<=v<=1}`, default 0..2π), `point`, `param`, `def`; `{z < 3}` restrictions; inequalities are rejected with a hint.
  Meshing is in lib.js too, in data coordinates: `gridMesh` drops quads with a missing corner and **breaks edges that cross a jump** (bisects towards the bigger gap;
  a continuous piece shrinks, a jump / asymptote doesn't -- so `tan x`, `1/x`, `⌊x⌋` leave gaps instead of walls) and nudges removable holes (`sin(r)/r` at 0);
  implicit surfaces use **naive surface nets** (one vertex per sign-changing cell, consistent winding, checked against the gradient in the tests). `app.js` = rows / sliders /
  box inputs UI (mirrors 2D) + renderer: **three.js 0.170.0 core** (`three.module.min.js`, self-contained) is `import()`ed from jsDelivr (unpkg fallback) only after the page
  is interactive (`requestIdleCallback`), via `new Function('u','return import(u)')` so the classic deferred script still parses; no OrbitControls add-on -- the
  orbit / pan (right- or Shift-drag, two fingers) / zoom (wheel, pinch) controls are our own. If WebGL or the CDN is missing, the stage shows a message and the rows still
  work. The box is mapped to a ~10-unit scene cube (true proportions unless the x/y/z ranges differ by >4x, then each axis is stretched) and every surface is cut at the box
  by six `clippingPlanes`. Surfaces: Phong + hemisphere light + a head light that follows the camera; per row (⚙) solid or **by height** (viridis vertex colours),
  grid lines (on by default except implicit, where it is a faint wireframe) and opacity. Curves are `TubeGeometry` pieces. Labels (ticks, axis names, point coordinates) are
  HTML spans projected each frame (box mode puts them on the box edges nearest the camera); PNG export re-renders and copies the WebGL canvas in the same task, then draws
  the labels on top. Resolution drops while a slider is dragged / animated (rebuild ~260 ms later at full res); only shape changes rebuild geometry (`geoKey`), colour /
  style / opacity just restyle. Hover = raycast readout `(x, y, z)`. Also: top/front/side/iso views (tweened), Spin, Box/Axes, Grid, Deg/Rad (examples reset to Rad),
  Theatre toggle (same as 2D: `pageMode` / `pageWide`, restore snippet as `content.html`'s first line), fullscreen, `?s=` (base64 JSON incl. box + camera) / `?f=` links,
  localStorage `mes-graph3d:v1`, dark mode via a `body.dark-mode` MutationObserver. Wide page (`.outer-container` override in `app.css`), NOT in the `add_sidebar.py`
  collection. Registered in the same lists as 2D (`add_tool_page_controls` TOOLS, `add_bottom_ad` TOOL_DIRS, `add_cross_links` CALC_DIRS, `build_search_index`,
  `organize_hub_cards`). After editing run `build_tool_apps.py --apply`, `add_tool_page_controls.py --apply`, `add_sidebar.py --apply`, `add_bottom_ad.py --apply`,
  `add_cross_links.py --apply` (the first rebuilds every app and strips what the others add). Gotcha: re-running `add_bottom_ad.py` currently also re-orders its
  `MES-BOTTOM-AD-JS` tag after the `HUB-THEATRE-JS` block on 9 gallery pages (`bmicalculator/memes.html`, `timer/inspirational-quotes.html`, ...): harmless churn, don't commit it
  with unrelated work.
- **Graphing equation inputs** (2026-10-03, 2D + 3D): the row input is now an auto-growing `<textarea rows=1>` (`.gc-in` / `.g3-in`; `autosize()` on input, render, slider-driven text and a ResizeObserver; newlines are stripped, Enter still adds a row), so a long equation wraps instead of being cut off. >=16px font (1.1em desktop, 1.2em phones). <=640px: the row wraps, colour dot + eye/gear/X (40px targets) sit on a line above and the field spans the full row. Side panel 22em -> 27em (Theatre 24 -> 29). Symbol keys / `§` caret logic unchanged (works on textarea selection). At 375px the field is 304px wide (was ~150px beside the buttons); at 1280px 264-301px (was ~190-230px).
- **3D grapher spherical harmonics**: `ylm(l, m, θ, φ)` (real, orthonormal, Condon-Shortley) and `legendre(l, m, x)` in `G3.makeM()`; examples can carry slider meta (`[name, rows, box, {l: [min, max, step]}]`, saved as a 4th element of `s.p`); `?ex=<part of an example name>` opens an example (the spherical-harmonics page's sidebar CTX links use it).
