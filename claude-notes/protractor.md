# protractor

- **MES Protractor** (2026-12-26, /edits e8f38d27ce38; `mes.fm/protractor`, source `tool_apps_src/protractor/`): measure angles on a photo, the camera picture, an on-screen protractor, with the tilt sensor as a level, and the height of a tree.
  Build `python3 build_tool_apps.py --only=protractor --apply`, tests `node tool_apps_src/protractor-tests.js` (166 checks), debug object `window.__pt` (`onTilt({beta,gamma})` fakes the sensor, `docs.photo.items`, `value(item, doc)`).
- One canvas for all five tabs. Photo / camera / screen each keep their own `Doc` (picture, view, items, undo); level and height only draw `sensor.u`, the "up" direction in screen axes from `A.toScreen(A.upVec(beta, gamma), screenAngle)`. Without a sensor the same `u` comes from dragging (`sensor.demo`).
- **Item types:** `angle` (points a, corner, b), `lines` (two lines, may meet outside the picture), `slope` (against the picture's level, or a line the user calls level = `doc.level`). `o` = the other side (360 - a, or 180 - a for lines). Values are worked out in `value()`, never stored.
- **Photo taken from the side:** four corners of a real rectangle -> homography (`A.flat`) -> all points are mapped before measuring. Points past the horizon of that surface show "?".
- **Snap to edges** (`A.edge`, `A.snap3`): fits a line through the strongest gray step across the given line. On the drawn example it finds 116.0 (true 116) and 9.5 (true 9.5) from lines put 5 to 10 px off; keep that as the check after changes.
- Traps: some desktop browsers also have `DeviceOrientationEvent.requestPermission`, so its presence does not mean "iPhone": the try-out text shows until a real reading arrives. `toScreen` sign for a turned screen is in the tests; do not "fix" it by eye. The camera stops when the tab is left or the page is hidden.
- "Set it exactly" = two-way check: read, turn the phone by 180 degrees on the same spot, read again, keep the middle (`calX`, `calY`, `calR` in localStorage `mes-protractor:v1`).
- Not checked on a real phone's sensor or camera.
