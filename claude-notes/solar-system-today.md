# solar-system-today

- **Solar System Today** (2026-10-03, `mes.fm/solar-system-today`, indigo `#3730a3`; `/earth-today`, `/solar-system`, `/orrery`, `/planets` 308 to it; card in `tools.html` "Sky & Space"). Where the Sun,
  planets, Pluto, the Moon and Halley's Comet are on any date (clamped 1000-3000), with playback from real time to 100 years/s. Built by `build_tool_apps.py` from `tool_apps_src/solar-system-today/`;
  the page script is `lib.js` + `view.js` + `app.js` (new `js_parts` option) and `extra_js` also writes `mes.fm/solar-system-today/js/orrery-embed.js` = `lib.js` + `view.js` + `embed.js`, the limited
  widget on `mes.fm/moon` ("Earth, Moon & the Solar System Right Now": Earth & Moon / inner / whole system, play, +-1 day, Now; Ctrl+scroll zooms so the page still scrolls). **All astronomy is Astronomy
  Engine** (the copy `mes.fm/moon/js/astronomy.browser.min.js` already ships; the page loads it via `pre_js`, so don't move that file): `lib.js` = positions (heliocentric ecliptic J2000),
  geocentric view (constellation, elongation, magnitude, retrograde), Moon info, `events()` (next moon quarters, lunar/solar eclipse, equinoxes/solstices, Earth perihelion/aphelion, oppositions, greatest
  elongations -- each a "Jump" row), Halley (two-body from 1986 elements, good to a few months), zodiac boundaries. Node tests: `node tool_apps_src/solar-system-tests.js`. `view.js` = canvas renderer: orrery
  (drag = rotate/tilt, shift/right-drag pan, wheel/pinch zoom, "Squeeze distances" = r^p with p = 1-0.62*c so every planet fits, trails computed live, belts / Trojans as Kepler-moving particles, Saturn
  rings, procedural Earth/Moon/Jupiter), Earth & Moon (Sun fixed on the left so phases read in order; no shadow cone on purpose -- the 5 degree orbit tilt would imply an eclipse every full moon; "True
  scale" toggle; phase inset with maria) and the zodiac band. Wide page like the graphing calculators (not in `add_sidebar.py`), Theatre via `pageMode`. Dark-theme gotcha: the planetarium stage colours are
  custom properties (`--ss-bg`...) because `add_tool_page_controls.py` would lighten a literal near-black background. Logos are PIL placeholders (`solar-system-today/img/logo.png`, `logo-big.png`,
  `img/solar-system-today-logo.png`) until Grok art lands. `build_tool_apps.py --only=slug,slug` now rebuilds just those apps.
- **Names never overlap** (2026-12-27, /edits 22b49f37c154, js_v 7, moon page `orrery-embed.js?v=2`): `view.js` places each name in the first free spot around its dot (selected world, Earth, Sun first; Halley last, left out if nothing is free) with a thin line when it had to move away; `label()` keeps left-aligned text inside the right edge.
