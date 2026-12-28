/* MES Maps: pure helpers (no DOM, no d3). Node-testable: tool_apps_src/maps-tests.js */
(function (root) {
  "use strict";
  var R = 6371.0088, D = Math.PI / 180;
  var M = {};
  M.R = R;

  /* ---------- projection catalogue (maths lives in d3; this is what the page says about each) ---------- */
  // fam: cyl | pcyl | az | conic | poly | comp ; keeps: conformal | equal-area | equidistant | compromise | gnomonic | none
  M.PROJ = [
    {id: "equal-earth", n: "Equal Earth", fam: "pcyl", keeps: "equal-area", by: "Šavrič, Patterson & Jenny", y: 2018, use: "World maps where size must be fair; used by NASA and many atlases.", note: "Every country has its true size relative to the others, and the shapes stay close to the globe's."},
    {id: "mercator", n: "Mercator", fam: "cyl", keeps: "conformal", by: "Gerardus Mercator", y: 1569, use: "Sea navigation (a straight line is a constant compass bearing) and web maps when zoomed in.", note: "Angles and small shapes are right, but size grows fast towards the poles: at 60° latitude everything is drawn 4 times too big, Greenland looks as big as Africa. The poles are infinitely far away, so the map is cut at about 85°."},
    {id: "equirect", n: "Equirectangular (plate carrée)", fam: "cyl", keeps: "equidistant", by: "Marinus of Tyre", y: 100, use: "Raw data grids, satellite textures, quick plots: longitude and latitude are just x and y.", note: "North-south distances are true everywhere; east-west distances stretch more and more towards the poles."},
    {id: "gall-peters", n: "Gall-Peters", fam: "cyl", keeps: "equal-area", by: "James Gall (1855), Arno Peters (1973)", y: 1855, use: "Showing true sizes with a rectangle; famous from the 1970s debate about Mercator.", note: "Equal area, but shapes near the equator are stretched tall and those near the poles squashed flat."},
    {id: "miller", n: "Miller cylindrical", fam: "cyl", keeps: "compromise", by: "Osborn Miller", y: 1942, use: "A Mercator look-alike that can show the poles.", note: "Like Mercator with the latitudes squeezed, so the poles fit; neither conformal nor equal area."},
    {id: "robinson", n: "Robinson", fam: "pcyl", keeps: "compromise", by: "Arthur Robinson", y: 1963, use: "General world maps (National Geographic 1988-1998).", note: "Made to look right rather than to keep any one property: everything is a little off, nothing is badly off."},
    {id: "winkel3", n: "Winkel tripel", fam: "comp", keeps: "compromise", by: "Oswald Winkel", y: 1921, use: "National Geographic's world map since 1998.", note: "Balances the three distortions (area, direction, distance), hence 'tripel'. Among the lowest overall distortion of world maps."},
    {id: "natural-earth", n: "Natural Earth", fam: "pcyl", keeps: "compromise", by: "Tom Patterson", y: 2011, use: "Small-scale world maps with a friendly shape.", note: "A compromise with rounded corners where the poles are lines, not points."},
    {id: "mollweide", n: "Mollweide", fam: "pcyl", keeps: "equal-area", by: "Karl Mollweide", y: 1805, use: "Global data where area matters: the cosmic microwave background, climate maps.", note: "An ellipse twice as wide as tall; equal area, shapes get sheared near the edges."},
    {id: "sinusoidal", n: "Sinusoidal", fam: "pcyl", keeps: "equal-area", by: "Jean Cossin and others", y: 1570, use: "MODIS satellite tiles; teaching.", note: "Every parallel has its true length, so area is right, but the edges are badly sheared."},
    {id: "eckert4", n: "Eckert IV", fam: "pcyl", keeps: "equal-area", by: "Max Eckert-Greifendorff", y: 1906, use: "Equal-area world maps with rounded sides.", note: "Poles are half the length of the equator, which keeps the high latitudes less squashed than Mollweide."},
    {id: "hammer", n: "Hammer", fam: "comp", keeps: "equal-area", by: "Ernst Hammer", y: 1892, use: "Equal-area world maps, astronomy.", note: "An equal-area ellipse whose curved parallels reduce the shearing at the edges."},
    {id: "aitoff", n: "Aitoff", fam: "comp", keeps: "compromise", by: "David Aitoff", y: 1889, use: "The parent of Winkel tripel and Hammer.", note: "A stretched half of the azimuthal equidistant map; neither equal area nor conformal."},
    {id: "vandergrinten", n: "Van der Grinten", fam: "comp", keeps: "compromise", by: "Alphons van der Grinten", y: 1898, use: "National Geographic's world map 1922-1988.", note: "The whole world inside a circle, with Mercator-like exaggeration of the high latitudes."},
    {id: "loximuthal", n: "Loximuthal", fam: "pcyl", keeps: "none", by: "Karl Siemon", y: 1935, use: "From the centre point (here 40°N), a straight line is a rhumb line with its true length and bearing.", note: "Unusual heart-like outline; a curiosity for navigation."},
    {id: "az-north", n: "Azimuthal equidistant (North Pole)", fam: "az", keeps: "equidistant", by: "known since antiquity; al-Biruni", y: 1000, use: "The emblem of the United Nations; radio and air routes from one point; the picture often called the 'flat earth map'.", note: "Distances and directions from the centre (the North Pole) are true. Everything else stretches with distance from the centre: Antarctica becomes a ring round the edge, and Australia is drawn about twice as wide as it is."},
    {id: "az-ea", n: "Lambert azimuthal equal-area", fam: "az", keeps: "equal-area", by: "Johann Heinrich Lambert", y: 1772, use: "Continent maps, the EU's official grid (ETRS89-LAEA).", note: "Equal area all the way to the antipode, which becomes the whole outer circle."},
    {id: "stereo", n: "Stereographic", fam: "az", keeps: "conformal", by: "Hipparchus", y: -150, use: "Polar maps, crystallography, astrolabes.", note: "Conformal: circles on the globe stay circles. Size grows quickly away from the centre (cut at 140° here)."},
    {id: "gnomonic", n: "Gnomonic", fam: "az", keeps: "gnomonic", by: "Thales of Miletus", y: -580, use: "Planning great-circle routes: every straight line is the shortest path.", note: "Projects from the globe's centre, so it can show less than a hemisphere (cut at 60° here) and distorts fast."},
    {id: "ortho", n: "Orthographic (globe)", fam: "az", keeps: "none", by: "Hipparchus", y: -150, use: "Pictures of the Earth as seen from far away.", note: "What a camera far out in space sees: one hemisphere, squeezed towards the rim."},
    {id: "albers", n: "Albers equal-area conic", fam: "conic", keeps: "equal-area", by: "Heinrich Albers", y: 1805, use: "Maps of the USA, Canada and other mid-latitude countries (standard parallels 20° and 50° here).", note: "Like a cone wrapped round the globe; true scale on two standard parallels and equal area everywhere."},
    {id: "lcc", n: "Lambert conformal conic", fam: "conic", keeps: "conformal", by: "Johann Heinrich Lambert", y: 1772, use: "Aviation charts and many national grids (standard parallels 30° and 60° here).", note: "Conformal like Mercator but on a cone, so mid-latitude countries keep both shape and nearly true size. Far south it blows up (cut at 60°S)."},
    {id: "bonne", n: "Bonne", fam: "pcyl", keeps: "equal-area", by: "Rigobert Bonne", y: 1752, use: "Old atlas maps of continents.", note: "Heart-shaped equal-area map; true scale along every parallel and the central meridian."},
    {id: "homolosine", n: "Goode homolosine (interrupted)", fam: "pcyl", keeps: "equal-area", by: "J. Paul Goode", y: 1923, use: "Land-cover maps: the cuts fall in the oceans, so continents are barely distorted.", note: "An 'orange peel' map: equal area with very good land shapes, paid for by gaps in the oceans.", cut: true},
    {id: "butterfly", n: "Waterman butterfly", fam: "poly", keeps: "compromise", by: "Steve Waterman", y: 1996, use: "Low-distortion world maps; folds into a polyhedron.", note: "The globe flattened as a truncated octahedron and opened like a butterfly.", cut: true},
    {id: "peirce", n: "Peirce quincuncial", fam: "poly", keeps: "conformal", by: "Charles Sanders Peirce", y: 1879, use: "A conformal world in a square that tiles the plane.", note: "Conformal everywhere except four points; the four corners are the southern hemisphere.", cut: true},
    {id: "berghaus", n: "Berghaus star", fam: "poly", keeps: "none", by: "Hermann Berghaus", y: 1879, use: "The logo of the Association of American Geographers.", note: "An azimuthal equidistant northern hemisphere with the southern one cut into five star points.", cut: true}
  ];
  /* which projections people actually meet (1 = the most used one, 2 = common); shown as a star on the picker, thumbnails and info box */
  M.COMMON = {
    mercator: [1, "Most used map in the world: Web Mercator is the map behind Google Maps, Apple Maps, Bing Maps, OpenStreetMap and nearly every website and phone map."],
    winkel3: [2, "Common for world maps: National Geographic's world map since 1998, used in many atlases and classrooms."],
    robinson: [2, "Common for world maps: long the classroom wall map and National Geographic's map from 1988 to 1998."],
    equirect: [2, "Common for data: world data, satellite pictures and globe textures are usually stored this way (a plain latitude / longitude grid)."],
    "equal-earth": [2, "Common and growing: NASA and many newer atlases use it when sizes must be fair."]
  };
  M.FAM = {cyl: "Cylindrical", pcyl: "Pseudocylindrical", az: "Azimuthal", conic: "Conic", comp: "Other (compromise)", poly: "Interrupted / polyhedral"};
  M.KEEPS = {conformal: "Conformal (keeps angles and small shapes)", "equal-area": "Equal area (keeps sizes)", equidistant: "Equidistant (keeps some distances)", compromise: "Compromise (a bit of everything)", gnomonic: "Gnomonic (great circles are straight)", none: "No special property"};
  M.proj = function (id) { for (var i = 0; i < M.PROJ.length; i++) if (M.PROJ[i].id === id) return M.PROJ[i]; return null; };

  /* ---------- geodesy on a sphere (mean Earth radius) ---------- */
  M.dist = function (a, b) { // [lon, lat] degrees -> km (haversine)
    var p1 = a[1] * D, p2 = b[1] * D, dp = p2 - p1, dl = (b[0] - a[0]) * D;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  M.bearing = function (a, b) { // initial great-circle bearing, degrees 0..360
    var p1 = a[1] * D, p2 = b[1] * D, dl = (b[0] - a[0]) * D;
    var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) / D + 360) % 360;
  };
  function mercY(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * D / 2)); }
  M.rhumb = function (a, b) { // {km, bearing} along the loxodrome
    var p1 = a[1] * D, p2 = b[1] * D, dp = p2 - p1;
    var dl = (b[0] - a[0]) * D;
    if (Math.abs(dl) > Math.PI) dl = dl > 0 ? dl - 2 * Math.PI : dl + 2 * Math.PI;
    var dpsi = mercY(b[1]) - mercY(a[1]);
    var q = Math.abs(dpsi) > 1e-12 ? dp / dpsi : Math.cos(p1);
    var km = Math.sqrt(dp * dp + q * q * dl * dl) * R;
    var brg = (Math.atan2(dl, dpsi) / D + 360) % 360;
    return {km: km, bearing: brg};
  };
  M.rhumbPoints = function (a, b, n) { // points along the rhumb line (straight in Mercator)
    var dl = b[0] - a[0];
    if (Math.abs(dl) > 180) dl = dl > 0 ? dl - 360 : dl + 360;
    var y1 = mercY(a[1]), y2 = mercY(b[1]), out = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, y = y1 + (y2 - y1) * t;
      var lat = (2 * Math.atan(Math.exp(y)) - Math.PI / 2) / D;
      if (Math.abs(y2 - y1) < 1e-12) lat = a[1];
      var lon = a[0] + dl * t;
      lon = ((lon + 540) % 360) - 180;
      out.push([lon, lat]);
    }
    return out;
  };
  M.compass = function (deg) {
    var n = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return n[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  };
  // Mercator area scale relative to the equator at latitude lat (sec^2)
  M.mercArea = function (lat) { var c = Math.cos(Math.min(89.9, Math.abs(lat)) * D); return 1 / (c * c); };

  /* ---------- spherical rotation (True size: move a shape without changing it) ---------- */
  function toXYZ(p) { var l = p[0] * D, f = p[1] * D, c = Math.cos(f); return [c * Math.cos(l), c * Math.sin(l), Math.sin(f)]; }
  function toLL(v) { return [Math.atan2(v[1], v[0]) / D, Math.asin(Math.max(-1, Math.min(1, v[2]))) / D]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  // Rotation that carries point `from` to point `to`, keeping north as near to up as possible:
  // first slide along the meridian (change latitude about `from`), then turn about the polar axis.
  M.mover = function (from, to) {
    var dLon = (to[0] - from[0]) * D;
    var a = toXYZ([from[0], from[1]]), b = toXYZ([from[0], to[1]]);
    var ax = cross(a, b), s = Math.sqrt(dot(ax, ax)), c = dot(a, b);
    if (s > 1e-12) ax = [ax[0] / s, ax[1] / s, ax[2] / s];
    var ang = Math.atan2(s, c);
    var ca = Math.cos(ang), sa = Math.sin(ang), cl = Math.cos(dLon), sl = Math.sin(dLon);
    return function (p) {
      var v = toXYZ(p);
      if (s > 1e-12) { // Rodrigues
        var k = ax, kv = cross(k, v), kd = dot(k, v);
        v = [v[0] * ca + kv[0] * sa + k[0] * kd * (1 - ca), v[1] * ca + kv[1] * sa + k[1] * kd * (1 - ca), v[2] * ca + kv[2] * sa + k[2] * kd * (1 - ca)];
      }
      v = [v[0] * cl - v[1] * sl, v[0] * sl + v[1] * cl, v[2]];
      return toLL(v);
    };
  };
  M.mapCoords = function (geom, f) { // deep-copy a GeoJSON geometry through f([lon,lat])
    function ring(r) { return r.map(function (p) { return f(p); }); }
    if (geom.type === "Polygon") return {type: "Polygon", coordinates: geom.coordinates.map(ring)};
    if (geom.type === "MultiPolygon") return {type: "MultiPolygon", coordinates: geom.coordinates.map(function (pg) { return pg.map(ring); })};
    return geom;
  };

  /* ---------- the sun (day / night line) ---------- */
  M.subsolar = function (date) { // NOAA-style approximation, good to ~0.1 degree
    var d = (date.getTime() / 86400000) + 2440587.5 - 2451545.0; // days since J2000
    var g = (357.529 + 0.98560028 * d) * D;
    var q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D;
    var e = (23.439 - 0.00000036 * d) * D;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    var dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var lon = (ra / D - gmst * 15);
    lon = ((lon % 360) + 540) % 360 - 180;
    return [lon, dec / D];
  };
  M.isDay = function (p, date) { var s = M.subsolar(date); return M.dist(p, s) < Math.PI / 2 * R; };

  /* ---------- data helpers ---------- */
  M.decodeRings = function (polys) { // admin1 compact encoding -> MultiPolygon coordinates
    return polys.map(function (pg) {
      return pg.map(function (r) {
        var out = [], x = 0, y = 0;
        for (var i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; out.push([x / 100, y / 100]); }
        if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
        return out;
      });
    });
  };
  M.flag = function (a2) {
    if (!a2 || a2.length !== 2 || !/^[A-Z]{2}$/.test(a2)) return "";
    return String.fromCodePoint(0x1F1E6 + a2.charCodeAt(0) - 65, 0x1F1E6 + a2.charCodeAt(1) - 65);
  };
  M.fmtInt = function (n) { return Math.round(n).toLocaleString("en-US"); };
  M.fmtBig = function (n) {
    var a = Math.abs(n);
    if (a >= 1e12) return (n / 1e12).toFixed(a >= 1e13 ? 1 : 2) + " trillion";
    if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 1 : 2) + " billion";
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + " million";
    return M.fmtInt(n);
  };
  M.fmtKm = function (km, unit) {
    if (unit === "mi") return M.fmtInt(km / 1.609344) + " mi";
    if (unit === "nmi") return M.fmtInt(km / 1.852) + " nmi";
    return M.fmtInt(km) + " km";
  };
  M.fmtArea = function (km2, unit) {
    if (unit === "mi") return M.fmtInt(km2 / 2.589988) + " mi²";
    return M.fmtInt(km2) + " km²";
  };
  M.norm = function (s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); };
  M.matches = function (q, fields) { // every word of q starts a word in one of the fields
    var w = M.norm(q).split(" ").filter(Boolean);
    if (!w.length) return true;
    var hay = " " + fields.map(M.norm).join(" ") + " ";
    return w.every(function (x) { return hay.indexOf(" " + x) >= 0; });
  };

  /* ---------- quiz ---------- */
  M.rng = function (seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; }; };
  M.shuffle = function (arr, r) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  // n answer choices: the right one plus n-1 others, preferring the same region (harder, fairer)
  M.choices = function (right, pool, n, r, same) {
    var others = pool.filter(function (x) { return x !== right; });
    var near = same ? others.filter(function (x) { return same(x); }) : [];
    var pick = M.shuffle(near, r).slice(0, n - 1);
    if (pick.length < n - 1) pick = pick.concat(M.shuffle(others.filter(function (x) { return pick.indexOf(x) < 0; }), r).slice(0, n - 1 - pick.length));
    return M.shuffle(pick.concat([right]), r);
  };

  if (typeof module !== "undefined" && module.exports) module.exports = M;
  else root.MESMaps = M;
})(this);

/* MES Maps: building footprints when zoomed into a city (2026-12-01).
   Sources (both read straight from the browser, CORS-open, no key):
   - "ovt": Overture Maps buildings PMTiles (OpenStreetMap + Google Open Buildings + Microsoft + others merged,
     ODbL; Google's footprints CC BY 4.0 / ODbL). The release folder changes monthly, so the file is found from
     Overture's STAC catalog ("latest"). Overture says its tiles are "for data inspection", so own hosting may come later.
   - "osm": OpenFreeMap vector tiles (OpenMapTiles schema, layer "building", OpenStreetMap only, free incl. commercial use).
   Pure parts (PMTiles header / directories / tile ids, vector-tile decoding, tile maths) are node-testable:
   tool_apps_src/maps-tests.js. The layer itself (fetch, cache, draw) needs a browser (Path2D, fetch). */
(function (root) {
  "use strict";
  var B = {};
  var D2R = Math.PI / 180;

  /* ---------- tile maths (web mercator slippy tiles) ---------- */
  B.lon2x = function (lon, z) { return (lon + 180) / 360 * Math.pow(2, z); };
  B.lat2y = function (lat, z) { var s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * D2R); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * Math.pow(2, z); };
  B.x2lon = function (x, z) { return x / Math.pow(2, z) * 360 - 180; };
  B.y2lat = function (y, z) { var n = Math.PI * (1 - 2 * y / Math.pow(2, z)); return Math.atan(Math.sinh(n)) / D2R; };
  // slippy zoom level whose 256 px tiles have this many metres per pixel at this latitude
  B.zoomFor = function (mpp, lat) { return Math.log(40075016.686 * Math.cos(lat * D2R) / (256 * mpp)) / Math.LN2; };
  // which tile zoom to load for a view zoom: null = too far out for buildings
  B.MINZ = 13;
  B.tileZoom = function (vz) { return vz < B.MINZ ? null : vz < 13.6 ? 13 : 14; };
  // tiles covering a lon/lat box [w, s, e, n] (no wrap across the antimeridian: the box is split by the caller)
  B.tileRange = function (bb, z) {
    var n = Math.pow(2, z);
    var x0 = Math.max(0, Math.floor(B.lon2x(bb[0], z))), x1 = Math.min(n - 1, Math.floor(B.lon2x(bb[2], z)));
    var y0 = Math.max(0, Math.floor(B.lat2y(bb[3], z))), y1 = Math.min(n - 1, Math.floor(B.lat2y(bb[1], z)));
    return {z: z, x0: x0, x1: x1, y0: y0, y1: y1, n: Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1)};
  };

  /* ---------- PMTiles v3 (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md) ---------- */
  function u64(dv, o) { return dv.getUint32(o + 4, true) * 4294967296 + dv.getUint32(o, true); }
  B.pmHeader = function (buf) {
    var u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (String.fromCharCode.apply(null, u.subarray(0, 7)) !== "PMTiles") throw new Error("not a PMTiles file");
    if (u[7] !== 3) throw new Error("PMTiles version " + u[7] + " not supported");
    return {rootOff: u64(dv, 8), rootLen: u64(dv, 16), metaOff: u64(dv, 24), metaLen: u64(dv, 32), leafOff: u64(dv, 40), leafLen: u64(dv, 48),
      dataOff: u64(dv, 56), dataLen: u64(dv, 64), clustered: u[96] === 1, icomp: u[97], tcomp: u[98], ttype: u[99], minz: u[100], maxz: u[101]};
  };
  // varint reader over a Uint8Array; returns plain numbers (exact up to 2^53)
  function Reader(u) { this.u = u; this.p = 0; }
  Reader.prototype.v = function () {
    var u = this.u, r = 0, m = 1, b;
    do { b = u[this.p++]; r += (b & 0x7f) * m; m *= 128; } while (b & 0x80 && this.p <= u.length);
    return r;
  };
  B.pmDir = function (bytes) {
    var rd = new Reader(new Uint8Array(bytes)), n = rd.v(), e = new Array(n), i, last = 0;
    for (i = 0; i < n; i++) { last += rd.v(); e[i] = {id: last, run: 0, len: 0, off: 0}; }
    for (i = 0; i < n; i++) e[i].run = rd.v();
    for (i = 0; i < n; i++) e[i].len = rd.v();
    for (i = 0; i < n; i++) { var v = rd.v(); e[i].off = (v === 0 && i > 0) ? e[i - 1].off + e[i - 1].len : v - 1; }
    return e;
  };
  // tile id = number of tiles in all lower zooms + Hilbert index inside zoom z
  B.pmTileId = function (z, x, y) {
    var acc = (Math.pow(4, z) - 1) / 3, d = 0, s = Math.pow(2, z - 1), rx, ry, t;
    while (s >= 1) {
      rx = (x & s) ? 1 : 0; ry = (y & s) ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (ry === 0) { if (rx === 1) { x = s - 1 - (x % s); y = s - 1 - (y % s); } t = x; x = y; y = t; }
      s /= 2;
    }
    return acc + d;
  };
  // entry for a tile id: {tile: entry} | {leaf: entry} | null
  B.pmFind = function (entries, id) {
    var lo = 0, hi = entries.length - 1;
    while (lo <= hi) {
      var m = (lo + hi) >> 1, c = id - entries[m].id;
      if (c > 0) lo = m + 1; else if (c < 0) hi = m - 1; else return entries[m].run > 0 ? {tile: entries[m]} : {leaf: entries[m]};
    }
    if (hi >= 0) { var e = entries[hi]; if (e.run === 0) return {leaf: e}; if (id - e.id < e.run) return {tile: e}; }
    return null;
  };

  /* ---------- Mapbox Vector Tile (protobuf) decoding: one layer, polygons only ---------- */
  function Pbf(u) { this.u = u; this.p = 0; this.end = u.length; }
  Pbf.prototype.v = Reader.prototype.v;
  Pbf.prototype.skip = function (wt) {
    if (wt === 0) this.v(); else if (wt === 1) this.p += 8; else if (wt === 2) { var l = this.v(); this.p += l; } else if (wt === 5) this.p += 4;
    else throw new Error("bad wire type " + wt);
  };
  function str(u, a, b) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(u.subarray(a, b));
    return Buffer.from(u.subarray(a, b)).toString("utf8");
  }
  function zz(n) { return (n % 2) ? -(n + 1) / 2 : n / 2; }
  function readValue(pb, end) {
    var val = null, dv = new DataView(pb.u.buffer, pb.u.byteOffset, pb.u.byteLength);
    while (pb.p < end) {
      var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
      if (f === 1) { var l = pb.v(); val = str(pb.u, pb.p, pb.p + l); pb.p += l; }
      else if (f === 2) { val = dv.getFloat32(pb.p, true); pb.p += 4; }
      else if (f === 3) { val = dv.getFloat64(pb.p, true); pb.p += 8; }
      else if (f === 4 || f === 5) val = pb.v();
      else if (f === 6) val = zz(pb.v());
      else if (f === 7) val = !!pb.v();
      else pb.skip(wt);
    }
    return val;
  }
  // geometry commands -> rings [[x,y,x,y,...], ...] in tile units
  B.mvtRings = function (cmds) {
    var rings = [], cur = null, x = 0, y = 0, i = 0;
    while (i < cmds.length) {
      var c = cmds[i++], id = c & 7, cnt = c >> 3;
      if (id === 1 || id === 2) {
        for (var k = 0; k < cnt; k++) {
          x += zz(cmds[i++]); y += zz(cmds[i++]);
          if (id === 1) { cur = [x, y]; rings.push(cur); } else if (cur) cur.push(x, y);
        }
      } else if (id !== 7) break;
    }
    return rings;
  };
  // decode the named layer; keep only polygon features and the wanted property keys
  B.mvtLayer = function (buf, name, want) {
    var u = new Uint8Array(buf), pb = new Pbf(u), out = null;
    while (pb.p < pb.end) {
      var tag = pb.v();
      if (tag === 26) { // field 3 (layers), length-delimited
        var len = pb.v(), end = pb.p + len, L = parseLayer(pb, end, name, want);
        pb.p = end; if (L) { out = L; break; }
      } else pb.skip(tag & 7);
    }
    return out || {extent: 4096, feats: []};
  };
  /* decode several layers at once, points and lines too: want = {layer: [property keys]} -> {layer: {extent, feats: [{type 1 point / 2 line / 3 polygon, rings, p}]}} */
  B.mvtLayers = function (buf, want) {
    var u = new Uint8Array(buf), pb = new Pbf(u), out = {};
    while (pb.p < pb.end) {
      var tag = pb.v();
      if (tag === 26) { var len = pb.v(), end = pb.p + len, L = parseLayer(pb, end, null, null, want); pb.p = end; if (L) out[L.name] = L; }
      else pb.skip(tag & 7);
    }
    return out;
  };
  function parseLayer(pb, end, name, want, many) {
    var start = pb.p, lname = null, extent = 4096, keys = [], vals = [], featPos = [];
    while (pb.p < end) {
      var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
      if (f === 1) { var l = pb.v(); lname = str(pb.u, pb.p, pb.p + l); pb.p += l; if (many) { if (!Object.prototype.hasOwnProperty.call(many, lname)) return null; name = lname; want = many[lname]; } else if (lname !== name) return null; }
      else if (f === 2) { var fl = pb.v(); featPos.push([pb.p, pb.p + fl]); pb.p += fl; }
      else if (f === 3) { var kl = pb.v(); keys.push(str(pb.u, pb.p, pb.p + kl)); pb.p += kl; }
      else if (f === 4) { var vl = pb.v(), ve = pb.p + vl; vals.push(readValue(pb, ve)); pb.p = ve; }
      else if (f === 5) extent = pb.v();
      else pb.skip(wt);
    }
    if (lname !== name) return null;
    var wantIdx = {}; (want || []).forEach(function (k) { var i = keys.indexOf(k); if (i >= 0) wantIdx[i] = k; });
    var feats = [];
    featPos.forEach(function (fp) {
      pb.p = fp[0]; var type = 0, geom = null, props = {};
      while (pb.p < fp[1]) {
        var tag = pb.v(), f = Math.floor(tag / 8), wt = tag & 7;
        if (f === 3) type = pb.v();
        else if (f === 2) { var tl = pb.v(), te = pb.p + tl; while (pb.p < te) { var ki = pb.v(), vi = pb.v(); if (wantIdx[ki]) props[wantIdx[ki]] = vals[vi]; } }
        else if (f === 4) { var gl = pb.v(), ge = pb.p + gl; geom = []; while (pb.p < ge) geom.push(pb.v()); }
        else pb.skip(wt);
      }
      if ((many || type === 3) && geom) feats.push(many ? {type: type, rings: B.mvtRings(geom), p: props} : {rings: B.mvtRings(geom), p: props});
    });
    void start;
    return {name: lname, extent: extent, feats: feats};
  }

  /* ---------- sources, colours ---------- */
  B.SOURCES = {
    ovt: {n: "Overture Maps (OpenStreetMap + Google + Microsoft)", layer: "building", maxz: 14, want: ["@geometry_source", "height", "num_floors"],
      credit: "Buildings: © OpenStreetMap contributors, © Overture Maps Foundation (incl. Google Open Buildings CC BY 4.0, Microsoft ODbL)"},
    osm: {n: "OpenStreetMap only (OpenFreeMap)", layer: "building", maxz: 14, want: ["render_height"],
      credit: "Buildings: © OpenStreetMap contributors, tiles OpenFreeMap"}
  };
  B.STAC = "https://stac.overturemaps.org/catalog.json";
  B.OVT_URL = function (rel) { return "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/" + rel + "/buildings.pmtiles"; };
  B.OFM = "https://tiles.openfreemap.org/planet";
  // where an outline came from -> group (Overture "@geometry_source")
  B.srcGroup = function (s) {
    s = String(s || "").toLowerCase();
    if (!s || s.indexOf("openstreetmap") >= 0 || s === "osm") return "osm";
    if (s.indexOf("google") >= 0) return "google";
    if (s.indexOf("microsoft") >= 0) return "ms";
    return "other";
  };
  B.SRC_LAB = {osm: "OpenStreetMap", google: "Google Open Buildings", ms: "Microsoft", other: "Other sources"};
  B.SRC_COL = {osm: ["#8a7a6a", "#c9b9a6"], google: ["#2f74c0", "#6fb0f0"], ms: ["#2f9e44", "#69db7c"], other: ["#a05ac0", "#d0a0ec"]};
  // height in metres (or floors x 3.2) -> band 0..4
  B.H_EDGES = [6, 12, 24, 50];
  B.H_LAB = ["under 6 m", "6-12 m", "12-24 m", "24-50 m", "50 m+"];
  B.H_COL = [["#9a8f84", "#cfc4b6"], ["#b7834f", "#e0b27e"], ["#c85a3c", "#f08a62"], ["#a3305a", "#e86a9a"], ["#5b2a86", "#b48ae6"]];
  B.heightOf = function (p) { var h = +(p.height || p.render_height || 0); if (!h && p.num_floors) h = p.num_floors * 3.2; return h > 0 ? h : 0; };
  B.hBand = function (h) { var i = 0; while (i < B.H_EDGES.length && h >= B.H_EDGES[i]) i++; return i; };
  B.groupOf = function (p, mode) {
    if (mode === "height") return "h" + B.hBand(B.heightOf(p));
    if (mode === "source") return B.srcGroup(p["@geometry_source"]);
    return "one";
  };

  /* ---------- the layer (browser) ---------- */
  function gunzip(buf) {
    var u = new Uint8Array(buf);
    if (!(u[0] === 0x1f && u[1] === 0x8b)) return Promise.resolve(buf);
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot unzip map tiles"));
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }
  B.gunzip = gunzip;
  function range(url, off, len) {
    return fetch(url, {headers: {Range: "bytes=" + off + "-" + (off + len - 1)}}).then(function (r) {
      if (!(r.status === 206 || r.status === 200)) throw new Error("HTTP " + r.status);
      return r.arrayBuffer().then(function (b) { return r.status === 200 ? b.slice(off, off + len) : b; });
    });
  }

  /* one PMTiles file on a CORS-open server: get(z, x, y) -> Promise(unzipped tile bytes | null) */
  B.pmtiles = function (url) {
    var h = null, root = null, leafs = new Map();
    var ready = range(url, 0, 16384).then(function (b) {
      h = B.pmHeader(b);
      var rootP = h.rootOff + h.rootLen <= 16384 ? Promise.resolve(b.slice(h.rootOff, h.rootOff + h.rootLen)) : range(url, h.rootOff, h.rootLen);
      return rootP.then(gunzip).then(function (d) { root = B.pmDir(d); return h; });
    });
    function leaf(e) {
      var k = e.off;
      if (leafs.has(k)) return leafs.get(k);
      var p = range(url, h.leafOff + e.off, e.len).then(gunzip).then(B.pmDir);
      leafs.set(k, p); p.catch(function () { leafs.delete(k); });
      if (leafs.size > 60) leafs.delete(leafs.keys().next().value);
      return p;
    }
    return {url: url, ready: ready, get: function (z, x, y) {
      return ready.then(function () {
        var id = B.pmTileId(z, x, y);
        function look(entries, depth) {
          var f = B.pmFind(entries, id);
          if (!f) return null;
          if (f.tile) return range(url, h.dataOff + f.tile.off, f.tile.len).then(gunzip);
          if (depth > 3) return null;
          return leaf(f.leaf).then(function (d) { return look(d, depth + 1); });
        }
        return look(root, 0);
      });
    }};
  };
  // newest Overture release (they keep only the last two), asked once per page
  var relP = null;
  B.release = function () {
    if (!relP) { relP = fetch(B.STAC).then(function (r) { return r.json(); }).then(function (c) { return c.latest; }); relP.catch(function () { relP = null; }); }
    return relP;
  };

  /* opt: {onTile(), onError(msg, src)} ; returns {draw, setSource, stats, ...} */
  B.layer = function (opt) {
    var cache = new Map(), queue = [], inflight = 0, MAXF = 6, MAXC = 220;
    var src = "ovt", pm = null, pmP = null, ofmP = null;
    var stats = {n: 0, groups: {}, tiles: 0, loading: 0, z: null, why: ""};
    function key(z, x, y) { return src + "/" + z + "/" + x + "/" + y; }
    function ovt() {
      if (pmP) return pmP;
      pmP = B.release().then(function (rel) {
        var f = B.pmtiles(B.OVT_URL(rel));
        return f.ready.then(function () { pm = {file: f, rel: rel}; return pm; });
      });
      pmP.catch(function () { pmP = null; });
      return pmP;
    }
    function ofm() {
      if (ofmP) return ofmP;
      ofmP = fetch(B.OFM).then(function (r) { return r.json(); }).then(function (tj) { return tj.tiles[0]; });
      ofmP.catch(function () { ofmP = null; });
      return ofmP;
    }
    function ovtTile(z, x, y) { return ovt().then(function (o) { return o.file.get(z, x, y); }); }
    function osmTile(z, x, y) {
      return ofm().then(function (tpl) {
        return fetch(tpl.replace("{z}", z).replace("{x}", x).replace("{y}", y)).then(function (r) {
          if (r.status === 204 || r.status === 404) return null;
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.arrayBuffer().then(gunzip);
        });
      });
    }
    function build(t, buf) {
      var s = B.SOURCES[t.src], L = buf ? B.mvtLayer(buf, s.layer, s.want) : {extent: 4096, feats: []};
      t.ext = L.extent; t.feats = L.feats; t.st = "ok"; t.paths = null; t.mode = null;
    }
    function pump() {
      while (inflight < MAXF && queue.length) {
        var t = queue.shift();
        if (t.st !== "want") continue;
        t.st = "load"; inflight++;
        (function (t) {
          var p = t.src === "ovt" ? ovtTile(t.z, t.x, t.y) : osmTile(t.z, t.x, t.y);
          p.then(function (buf) { build(t, buf); }, function (e) {
            t.st = "err"; t.err = String(e && e.message || e);
            if (t.src === "ovt" && !pm && opt.onError) opt.onError("Overture's building tiles could not load (" + t.err + ").", "ovt");
          }).then(function () { inflight--; pump(); if (opt.onTile) opt.onTile(); });
        })(t);
      }
    }
    function want(list) {
      var ks = {};
      list.forEach(function (c) {
        var k = key(c.z, c.x, c.y); ks[k] = 1;
        var t = cache.get(k);
        if (t) { cache.delete(k); cache.set(k, t); if (t.st === "err" && Date.now() - (t.at || 0) > 15000) { t.st = "want"; t.at = Date.now(); queue.push(t); } return; }
        t = {src: src, z: c.z, x: c.x, y: c.y, st: "want", d: c.d, at: Date.now()};
        cache.set(k, t); queue.push(t);
      });
      queue = queue.filter(function (t) { return ks[key(t.z, t.x, t.y)] && t.src === src; });
      queue.sort(function (a, b) { return a.d - b.d; });
      while (cache.size > MAXC) { var old = cache.keys().next().value, ot = cache.get(old); if (ks[old] || ot.st === "load") break; cache.delete(old); }
      pump();
    }
    function pathsFor(t, mode) {
      if (t.paths && t.mode === mode) return t.paths;
      var ps = {}, cnt = {};
      t.feats.forEach(function (f) {
        var gk = B.groupOf(f.p, mode), p = ps[gk] || (ps[gk] = new Path2D());
        cnt[gk] = (cnt[gk] || 0) + 1;
        f.rings.forEach(function (r) { p.moveTo(r[0], r[1]); for (var i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); });
      });
      t.paths = ps; t.cnt = cnt; t.mode = mode;
      return ps;
    }
    function colour(gk, dark) {
      var c = gk === "one" ? ["#7d6e60", "#cbbba8"] : gk.charAt(0) === "h" ? B.H_COL[+gk.slice(1)] : B.SRC_COL[gk];
      return (c || ["#888", "#bbb"])[dark ? 1 : 0];
    }
    /* v = {g (2d ctx), proj, W, H, DPR, dark, mode, ok(lonlat) visibility test, mpp, lat, bbs: [[w,s,e,n],...]} */
    function draw(v) {
      stats = {n: 0, groups: {}, tiles: 0, loading: 0, z: null, why: ""};
      var vz = B.zoomFor(v.mpp, v.lat), tz = B.tileZoom(vz);
      stats.vz = vz;
      if (tz == null) { stats.why = "far"; return stats; }
      stats.z = tz;
      var list = [], cx = 0, cy = 0;
      v.bbs.forEach(function (bb) {
        var r = B.tileRange(bb, tz);
        for (var x = r.x0; x <= r.x1; x++) for (var y = r.y0; y <= r.y1; y++) list.push({z: tz, x: x, y: y});
      });
      if (list.length > (v.maxTiles || 48)) { stats.why = "many"; return stats; }
      var n = Math.pow(2, tz), c0 = v.center;
      if (c0) { cx = B.lon2x(c0[0], tz); cy = B.lat2y(c0[1], tz); }
      list.forEach(function (c) { c.d = Math.hypot(c.x + 0.5 - cx, c.y + 0.5 - cy); });
      want(list);
      var g = v.g, P = v.proj;
      list.forEach(function (c) {
        var t = cache.get(key(c.z, c.x, c.y));
        if (!t || t.st !== "ok") { if (t && (t.st === "load" || t.st === "want")) stats.loading++; return; }
        stats.tiles++;
        if (!t.feats.length) return;
        var lonA = B.x2lon(c.x, tz), lonB = B.x2lon(c.x + 1, tz), latA = B.y2lat(c.y, tz), latB = B.y2lat(c.y + 1, tz);
        var mid = [(lonA + lonB) / 2, (latA + latB) / 2];
        if (v.ok && !v.ok(mid)) return;
        var p0 = P([lonA, latA]), p1 = P([lonB, latA]), p2 = P([lonA, latB]);
        if (!p0 || !p1 || !p2 || !isFinite(p0[0] + p1[0] + p2[0] + p0[1] + p1[1] + p2[1])) return;
        var e = t.ext, a = (p1[0] - p0[0]) / e, b = (p1[1] - p0[1]) / e, cc = (p2[0] - p0[0]) / e, d = (p2[1] - p0[1]) / e;
        var k = v.DPR, ps = pathsFor(t, v.mode), sc = Math.sqrt(Math.abs(a * d - b * cc)) || 1e-9;
        g.setTransform(k * a, k * b, k * cc, k * d, k * p0[0], k * p0[1]);
        for (var gk in ps) {
          g.fillStyle = colour(gk, v.dark); g.fill(ps[gk]);
          stats.groups[gk] = (stats.groups[gk] || 0) + t.cnt[gk]; stats.n += t.cnt[gk];
          if (sc * e > 900) { g.lineWidth = 0.6 / sc; g.strokeStyle = v.dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.6)"; g.stroke(ps[gk]); }
        }
      });
      g.setTransform(v.DPR, 0, 0, v.DPR, 0, 0);
      void n;
      return stats;
    }
    return {
      draw: draw,
      source: function () { return src; },
      setSource: function (s) { if (B.SOURCES[s] && s !== src) { src = s; queue = []; } },
      stats: function () { return stats; },
      release: function () { return pm ? pm.rel : null; },
      _cache: cache
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = B;
  else root.MESBld = B;
})(this);

/* MES Maps: "Stories" = animated map explainers on an engraved paper map (idea: a Vox-style map prompt by @treyscalez).
   Pure data + helpers (no DOM, no d3): node-testable, tool_apps_src/maps-tests.js.
   A story is a list of beats. Each beat has a length (s), an optional camera move (c = [lon, lat] centre, s = degrees of
   longitude across the picture), a caption sheet and marks whose times are relative to the beat's start. compile() turns that
   into one absolute timeline. Every date, number and place must be real; coastlines are approximations.
   9/11: "plane" is always written in quotes (MES questions what was in the sky that morning); a test checks it. */
(function (root) {
  "use strict";
  var ST = {};
  var D = Math.PI / 180;

  /* ---------- places (lon, lat) ---------- */
  var P = {
    BOS: [-71.005, 42.364], WTC1: [-74.0134, 40.7127], WTC2: [-74.0121, 40.7111], NYC: [-74.006, 40.713],
    IAD: [-77.456, 38.944], PENT: [-77.0563, 38.8719], EWR: [-74.169, 40.692], SHANK: [-78.9056, 40.0503], CLE: [-81.69, 41.50],
    ERIN: [-65.5, 37.6],
    KUL: [101.71, 2.745], IGARI: [103.585, 6.936], KBR: [102.29, 6.17], PEN: [100.33, 5.41], LASTR: [97.721, 6.827],
    ARC: [92.8, -35.6], REU: [55.65, -20.95], PEK: [116.58, 40.08], INM: [64.5, 0],
    GROUSE: [-123.082, 49.380], LYNN: [-123.04, 49.336], NVAN: [-123.075, 49.320], HAST: [-123.085, 49.281], NWEST: [-122.92, 49.207],
    VAN: [-123.12, 49.28], LANL: [-106.30, 35.88], TOR: [-79.38, 43.65], ESQ: [-123.42, 48.43], TOKYO: [139.69, 35.68]
  };
  ST.P = P;

  /* ---------- 9/11 flight paths: approximate, after the NTSB flight path studies (2002) and the 9/11 Commission times ---------- */
  var AA11 = [P.BOS, [-71.6, 42.52], [-72.6, 42.72], [-73.4, 42.83], [-73.78, 42.62], [-73.92, 42.1], [-73.95, 41.5], [-73.97, 41.05], P.WTC1];
  var UA175 = [P.BOS, [-72.0, 42.05], [-73.2, 41.7], [-74.4, 41.3], [-75.1, 40.95], [-75.25, 40.6], [-74.85, 40.35], [-74.35, 40.42], [-74.13, 40.6], P.WTC2];
  var AA77 = [P.IAD, [-78.4, 39.05], [-79.9, 39.0], [-81.4, 38.85], [-82.6, 38.68], [-82.75, 38.5], [-82.2, 38.62], [-80.6, 38.78], [-78.9, 38.86], [-77.6, 38.86], [-77.15, 38.81], [-77.09, 38.85], P.PENT];
  var UA93 = [P.EWR, [-75.3, 40.9], [-77.2, 41.1], [-79.3, 41.28], [-80.7, 41.34], [-81.55, 41.36], [-81.75, 41.2], [-81.3, 40.95], [-80.5, 40.6], [-79.7, 40.3], P.SHANK];
  /* MH370: Kuala Lumpur, IGARI, the turn back over the peninsula (military radar), Penang, the last radar fix at 02:22 */
  var MH_A = [P.KUL, [102.2, 3.8], [102.9, 5.1], P.IGARI];
  var MH_B = [P.IGARI, [103.75, 7.05], [103.3, 6.75], P.KBR, [101.2, 5.85], P.PEN, [99.4, 5.95], [98.5, 6.4], P.LASTR];

  /* Inmarsat "7th arc": a circle round the satellite's sub-point (64.5°E on the equator) through the most likely area
     named by the 2016 review (35.6°S 92.8°E). Pure spherical geometry; drawn from 20°S to 40°S. */
  ST.smallCircle = function (c, through, lat0, lat1, n) {
    var rad = ST.dist(c, through) / 6371.0088, out = [];
    var p1 = c[1] * D, l1 = c[0] * D;
    for (var i = 0; i <= 720; i++) {
      var b = i / 720 * 2 * Math.PI;
      var p2 = Math.asin(Math.sin(p1) * Math.cos(rad) + Math.cos(p1) * Math.sin(rad) * Math.cos(b));
      var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(rad) * Math.cos(p1), Math.cos(rad) - Math.sin(p1) * Math.sin(p2));
      var p = [((l2 / D + 540) % 360) - 180, p2 / D];
      if (p[1] <= lat0 && p[1] >= lat1 && p[0] > c[0]) out.push(p);
    }
    out.sort(function (a, b) { return b[1] - a[1]; });
    if (n && out.length > n) { var k = (out.length - 1) / (n - 1), o2 = []; for (var j = 0; j < n; j++) o2.push(out[Math.round(j * k)]); out = o2; }
    return out;
  };
  ST.dist = function (a, b) {
    var p1 = a[1] * D, p2 = b[1] * D, dp = p2 - p1, dl = (b[0] - a[0]) * D;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  var ARC7 = ST.smallCircle(P.INM, P.ARC, -20, -40, 40);
  /* a route from the last radar fix bending south to the arc (the ATSB's straight southern track is a model, drawn dashed) */
  var MH_C = [P.LASTR, [95.6, 4.5], [94.6, 0], [94.2, -8], [93.8, -16], [93.4, -24], [93.1, -30], P.ARC];

  /* ---------- the stories ---------- */
  ST.STORIES = [
    {id: "911", title: "Four “planes”", fig: "FIG. 01", sub: "September 11, 2001: the flight paths we are told", rose: [-67.2, 41.5],
      oceans: [["Atlantic Ocean", -69.5, 39.6]],
      beats: [
        {d: 6, cam: {c: [-76.6, 40.6], s: 15}, sheet: "Four “planes”, we are told, were hijacked on the morning of September 11, 2001.",
          marks: [{k: "title", t: 0.2, lines: ["September 11, 2001", "Four “planes”"], keep: 1},
            {k: "place", at: P.BOS, name: "Boston", t: 1.2, dx: 1, keep: true}, {k: "place", at: P.NYC, name: "New York", t: 1.5, dx: -1, keep: true},
            {k: "place", at: P.IAD, name: "Washington", t: 1.8, dy: 14, keep: true}, {k: "ransom", text: "4", at: [-76.6, 41.4], t: 2.6, size: 70}]},
        {d: 7, cam: {c: [-72.8, 42.1], s: 6}, sheet: "American 11 is said to leave Boston at 7:59, fly west, then turn south down the Hudson.",
          marks: [{k: "route", id: "aa11", pts: AA11, t: 0.9, d: 5, keep: true, label: "AA 11"}, {k: "mover", route: "aa11", icon: "ghost", t: 0.9, d: 5},
            {k: "tag", at: P.BOS, text: "AA 11 · BOSTON 7:59", t: 0.6, dx: -230, dy: 46}]},
        {d: 7, cam: {c: [-74.05, 40.8], s: 2.2}, sheet: "8:46: the North Tower is hit. Almost no one filmed it: the best-known clip is a few seconds by the Naudet brothers.",
          marks: [{k: "x", at: P.WTC1, t: 0.6, keep: true}, {k: "tag", at: P.WTC1, text: "WTC 1 · 8:46", t: 0.9, dx: -260, dy: -50},
            {k: "note", text: "who filmed it?", at: P.WTC1, t: 2.6, dx: 40, dy: -80, rot: -3}]},
        {d: 7, cam: {c: [-73.5, 41.2], s: 4.8}, sheet: "United 175 leaves Boston at 8:14 and swings over New Jersey before turning back to Manhattan.",
          marks: [{k: "route", id: "ua175", pts: UA175, t: 0.8, d: 5, keep: true, label: "UA 175"}, {k: "mover", route: "ua175", icon: "ghost", t: 0.8, d: 5},
            {k: "tag", at: P.BOS, text: "UA 175 · BOSTON 8:14", t: 0.5, dx: 10, dy: 24}]},
        {d: 7, cam: {c: [-74.05, 40.78], s: 2.2}, sheet: "9:03: the South Tower. Flight data shown live on MSNBC still listed United 175 as airborne after the hit.",
          marks: [{k: "x", at: P.WTC2, t: 0.5, keep: true}, {k: "tag", at: P.WTC2, text: "WTC 2 · 9:03", t: 0.8, dx: 40, dy: 50},
            {k: "note", text: "still airborne?", at: P.WTC2, t: 2.4, dx: 40, dy: -70, rot: -4}]},
        {d: 7, cam: {c: [-79.9, 38.85], s: 7}, sheet: "American 77 leaves Dulles at 8:20, flies west to the Ohio border, and its transponder goes dark.",
          marks: [{k: "route", id: "aa77", pts: AA77, t: 0.9, d: 5.2, keep: true, label: "AA 77"}, {k: "mover", route: "aa77", icon: "ghost", t: 0.9, d: 5.2},
            {k: "tag", at: P.IAD, text: "AA 77 · DULLES 8:20", t: 0.6, dx: 12, dy: 26}, {k: "circle", at: [-82.7, 38.6], t: 3.2, r: 28}]},
        {d: 6, cam: {c: [-77.1, 38.9], s: 1.8}, sheet: "9:37: the Pentagon. A Boeing 757 is 38 metres from wingtip to wingtip.",
          marks: [{k: "x", at: P.PENT, t: 0.5, keep: true}, {k: "tag", at: P.PENT, text: "PENTAGON · 9:37", t: 0.8, dx: 24, dy: 30},
            {k: "note", text: "where are the wings?", at: P.PENT, t: 2.2, dx: -230, dy: -80, rot: -3}]},
        {d: 7, cam: {c: [-78.2, 40.75], s: 8}, sheet: "United 93 leaves Newark at 8:42, turns back near Cleveland and is said to come down at Shanksville at 10:03.",
          marks: [{k: "route", id: "ua93", pts: UA93, t: 0.9, d: 5.2, keep: true, label: "UA 93"}, {k: "mover", route: "ua93", icon: "ghost", t: 0.9, d: 5.2},
            {k: "tag", at: P.EWR, text: "UA 93 · NEWARK 8:42", t: 0.6, dx: 12, dy: 26}, {k: "place", at: P.CLE, name: "Cleveland", t: 1.4, keep: true}]},
        {d: 7, cam: {c: [-78.95, 40.1], s: 1.9}, sheet: "The county coroner said he stopped being a coroner after 20 minutes, because there were no bodies there.",
          marks: [{k: "x", at: P.SHANK, t: 0.5, keep: true}, {k: "circle", at: P.SHANK, t: 0.9, r: 36}, {k: "tag", at: P.SHANK, text: "SHANKSVILLE · 10:03", t: 1.0, dx: 30, dy: 34},
            {k: "note", text: "“no bodies there”", at: P.SHANK, t: 2.3, dx: -240, dy: -70, rot: 3}]},
        {d: 7, cam: {c: [-74.05, 40.78], s: 2.4}, sheet: "By 10:28 both towers were gone, turned mostly to dust in seconds.",
          marks: [{k: "tag", at: P.WTC2, text: "WTC 2 GONE · 9:59", t: 0.6, dx: 40, dy: 50}, {k: "tag", at: P.WTC1, text: "WTC 1 GONE · 10:28", t: 1.4, dx: -300, dy: -50},
            {k: "ransom", text: "DUST", at: P.NYC, t: 2.2, dy: -150, size: 70}]},
        {d: 8, cam: {c: [-69.8, 38.9], s: 16}, sheet: "Off the coast sat Hurricane Erin, about 800 km from New York at 11 AM, barely mentioned on TV that morning.",
          marks: [{k: "icon", icon: "hurricane", at: P.ERIN, t: 0.9, keep: true}, {k: "tag", at: P.ERIN, text: "HURRICANE ERIN · 11 AM", t: 1.4, dx: -40, dy: 50},
            {k: "arc", a: P.NYC, b: P.ERIN, t: 2.2, d: 1.4}]},
        {d: 9, cam: {c: [-75.6, 40.2], s: 15}, sheet: "Four “planes”. Ask what really flew that morning, and where did the towers go?", hl: "towers",
          marks: [{k: "ransom", text: "WHERE DID THE TOWERS GO?", at: [-75.6, 41.9], t: 1.0, size: 40}]}
      ]},
    {id: "mh370", title: "MH370", fig: "FIG. 02", sub: "March 8, 2014: the last known route of Malaysia Airlines 370", rose: [80, -12],
      oceans: [["Indian Ocean", 78, -24], ["South China Sea", 110, 11], ["Andaman Sea", 96.2, 11.5]],
      beats: [
        {d: 7, cam: {c: [101.5, 5.2], s: 15}, sheet: "On March 8, 2014, Malaysia Airlines 370 left Kuala Lumpur for Beijing at 00:41 with 239 people on board.",
          marks: [{k: "title", t: 0.2, lines: ["March 8, 2014", "Malaysia Airlines 370"], keep: 1}, {k: "region", ids: ["MYS"], t: 1.3, keep: 3},
            {k: "place", at: P.KUL, name: "Kuala Lumpur", t: 1.0, dy: 14, keep: true}, {k: "ransom", text: "239", at: P.KUL, t: 3.0, dx: 90, dy: 40, size: 56}]},
        {d: 7, cam: {c: [102.8, 5.4], s: 7}, sheet: "At 01:19, near waypoint IGARI, the last words: “Good night, Malaysian three seven zero.”",
          marks: [{k: "route", id: "a", pts: MH_A, t: 0.6, d: 2.6, keep: true}, {k: "mover", route: "a", icon: "plane", t: 0.6, d: 2.6},
            {k: "tag", at: P.IGARI, text: "IGARI · 01:19", t: 3.0, dx: 16, dy: -30}, {k: "note", text: "“good night”", at: P.IGARI, t: 3.6, dx: -300, dy: 70, rot: -3}]},
        {d: 8, cam: {c: [100.6, 6.0], s: 9}, sheet: "At 01:21 its transponder went off, and military radar watched it turn back west over Malaysia.",
          marks: [{k: "route", id: "b", pts: MH_B, t: 0.8, d: 5.4, keep: true, dash: true}, {k: "mover", route: "b", icon: "plane", t: 0.8, d: 5.4},
            {k: "tag", at: P.IGARI, text: "TRANSPONDER OFF · 01:21", t: 0.5, dx: 16, dy: 26}, {k: "place", at: P.PEN, name: "Penang", t: 2.6, dy: 14, keep: true}]},
        {d: 7, cam: {c: [98.6, 6.3], s: 6}, sheet: "The last radar fix came at 02:22, about 200 nautical miles northwest of Penang.",
          marks: [{k: "x", at: P.LASTR, t: 0.6, keep: true}, {k: "tag", at: P.LASTR, text: "LAST RADAR · 02:22", t: 0.9, dx: -200, dy: -36}]},
        {d: 8, cam: {c: [88, -10], s: 60}, sheet: "Then only a satellite: hourly handshakes with Inmarsat over the Indian Ocean, the last at 08:19.",
          marks: [{k: "icon", icon: "sat", at: P.INM, t: 0.9, keep: true}, {k: "tag", at: P.INM, text: "INMARSAT 3F1 · 64.5°E", t: 1.4, dx: 18, dy: 30},
            {k: "route", id: "arc", pts: ARC7, t: 2.4, d: 2.0, keep: true, col: "yellow", w: 2.4}, {k: "tag", at: ARC7[0], text: "7TH ARC · 08:19", t: 3.6, dx: 16, dy: -14}]},
        {d: 8, cam: {c: [92, -18], s: 50}, sheet: "Investigators put its end on that “7th arc”, far into the southern Indian Ocean.",
          marks: [{k: "route", id: "c", pts: MH_C, t: 0.6, d: 4.5, keep: true, dash: true}, {k: "mover", route: "c", icon: "plane", t: 0.6, d: 4.5},
            {k: "circle", at: P.ARC, t: 5.4, r: 44, keep: true}]},
        {d: 8, cam: {c: [92.8, -35.6], s: 18}, sheet: "Ships searched 120,000 km² of sea floor there until January 2017. Nothing was found.",
          marks: [{k: "tag", at: P.ARC, text: "SEARCH ENDS · JAN 2017", t: 0.8, dx: 30, dy: 40}, {k: "ransom", text: "120,000 KM²", at: P.ARC, t: 1.8, dy: -90, size: 46}]},
        {d: 8, cam: {c: [74, -27], s: 55}, sheet: "In July 2015 a wing flap washed up on Réunion, about 4,000 km from that area.",
          marks: [{k: "icon", icon: "doc", at: P.REU, t: 0.7, keep: true}, {k: "tag", at: P.REU, text: "RÉUNION · JULY 2015", t: 1.0, dx: -60, dy: 44},
            {k: "arc", a: P.ARC, b: P.REU, t: 1.8, d: 1.6}]},
        {d: 8, cam: {c: [98, -5], s: 60}, sheet: "Years later, viral videos said orbs “teleported” MH370. Their clouds turned out to be stock photos.",
          marks: [{k: "note", text: "teleported? lol", at: [101, 4], t: 1.4, dx: 30, dy: 20, rot: -4}, {k: "ransom", text: "PSYOP", at: [99, -2], t: 2.6, size: 54}]},
        {d: 9, cam: {c: [95, -8], s: 64}, sheet: "MH370 has never been found. The “teleportation” cartoons? A litmus test for spooks.", hl: "spooks",
          marks: [{k: "ransom", text: "WHERE IS MH370?", at: [92, 12], t: 1.0, size: 42}]}
      ]},
    {id: "hutchison", title: "The Hutchison Effect", fig: "FIG. 03", sub: "John Hutchison's labs, visitors and tests, 1965 to 2026", rose: [-128.5, 46],
      oceans: [["Pacific Ocean", -133, 44], ["Atlantic Ocean", -40, 38]],
      beats: [
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.6}, sheet: "In 1965 or 1966 a 20-year-old John Hutchison made the local news flying foil-wrapped hydrogen balloons over Grouse Mountain.",
          marks: [{k: "title", t: 0.2, lines: ["The Hutchison Effect", "Vancouver, 1965 to 2026"], keep: 1}, {k: "place", at: P.GROUSE, name: "Grouse Mountain", t: 1.0, dx: -1, keep: 1},
            {k: "icon", icon: "balloon", at: P.GROUSE, t: 2.0, dx: 26, dy: -40}, {k: "tag", at: P.GROUSE, text: "BALLOONS · 1965/66", t: 2.6, dx: 20, dy: 24}]},
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.2}, sheet: "In 1979, in Lynn Valley, he was repeating Nikola Tesla's experiments with two Tesla coils when objects began to lift and metals to break.",
          marks: [{k: "place", at: P.LYNN, name: "Lynn Valley", t: 0.6, dx: 1}, {k: "icon", icon: "coil", at: P.LYNN, t: 1.4, dx: 34, dy: -30},
            {k: "tag", at: P.LYNN, text: "FIRST LAB · 1979", t: 1.8, dx: 20, dy: 26}, {k: "ransom", text: "LIFT", at: P.LYNN, t: 3.4, dx: -60, dy: 90, size: 50}]},
        {d: 8, cam: {c: [-101, 46], s: 62}, sheet: "From 1981 Toronto engineer George Hathaway worked with him and filmed the effects on 8 mm film.",
          marks: [{k: "place", at: P.TOR, name: "Toronto", t: 0.9, keep: true}, {k: "place", at: P.VAN, name: "Vancouver", t: 0.6, dx: -1, keep: true},
            {k: "arc", a: P.TOR, b: P.VAN, t: 1.6, d: 1.5}, {k: "tag", at: P.TOR, text: "HATHAWAY · 1981", t: 1.2, dx: 14, dy: 26}]},
        {d: 8, cam: {c: [-123.05, 49.3], s: 1.2}, sheet: "The lab moved to North Vancouver in 1982, then to East Hastings Street in Vancouver in 1983.",
          marks: [{k: "place", at: P.NVAN, name: "North Vancouver", t: 0.5, dx: -1}, {k: "tag", at: P.NVAN, text: "LAB · 1982", t: 0.9, dx: -200, dy: -70},
            {k: "place", at: P.HAST, name: "East Hastings St", t: 2.2, dx: 1}, {k: "tag", at: P.HAST, text: "LAB · 1983", t: 2.6, dx: 30, dy: 50}]},
        {d: 8, cam: {c: [-114, 43], s: 44}, sheet: "In June 1983 a Los Alamos and US Army intelligence team wrote a report on the effect before filming the lab.",
          marks: [{k: "place", at: P.LANL, name: "Los Alamos", t: 0.7, keep: true}, {k: "arc", a: P.LANL, b: P.VAN, t: 1.4, d: 1.6},
            {k: "icon", icon: "doc", at: P.LANL, t: 2.6, dx: -50, dy: -40}, {k: "tag", at: P.LANL, text: "LOS ALAMOS · JUNE 1983", t: 3.0, dx: 16, dy: 30}]},
        {d: 8, cam: {c: [-123.25, 48.85], s: 4.2}, sheet: "Col. John Alexander ran controlled tests in 1985, and Canada's Defence Research Establishment Pacific visited in 1986.",
          marks: [{k: "place", at: P.ESQ, name: "Esquimalt", t: 0.6, keep: true}, {k: "tag", at: P.VAN, text: "ALEXANDER TESTS · 1985", t: 1.0, dx: 16, dy: -30},
            {k: "tag", at: P.ESQ, text: "DREP VISIT · 1986", t: 2.4, dx: 16, dy: 28}, {k: "arc", a: P.ESQ, b: P.VAN, t: 3.0, d: 1.0}]},
        {d: 8, cam: {c: [-20, 45], s: 190}, sheet: "Samples went to the Max Planck Institute in 1986, which found their crystal structure “changing very rapidly over time”.",
          marks: [{k: "region", ids: ["DEU"], t: 0.8, keep: 1}, {k: "tag", at: [10.4, 51.2], text: "MAX PLANCK · 1986", t: 1.3, dx: 16, dy: 30},
            {k: "arc", a: P.VAN, b: [10.4, 51.2], t: 1.8, d: 1.8}]},
        {d: 8, cam: {c: [170, 42], s: 120}, sheet: "Japan's TV Asahi featured the effect in a 1993 UFO special, and Japanese TV news followed in 1994.",
          marks: [{k: "place", at: P.TOKYO, name: "Tokyo", t: 0.6, keep: true}, {k: "region", ids: ["JPN"], t: 0.9, keep: 1},
            {k: "tag", at: P.TOKYO, text: "TV ASAHI · 1993", t: 1.4, dx: 16, dy: 28}, {k: "arc", a: P.VAN, b: P.TOKYO, t: 2.0, d: 1.8}]},
        {d: 8, cam: {c: [-123.0, 49.25], s: 1.4}, sheet: "Later he worked in New Westminster, and in 1996 rebuilt the apparatus with electronics salvaged from Canadian Navy ships.",
          marks: [{k: "place", at: P.NWEST, name: "New Westminster", t: 0.6, dx: 1}, {k: "tag", at: P.NWEST, text: "NAVY PARTS · 1996", t: 1.4, dx: 20, dy: 28},
            {k: "icon", icon: "coil", at: P.NWEST, t: 2.0, dx: 36, dy: -34}]},
        {d: 8, cam: {c: [-99, 45], s: 64}, sheet: "In 2008 he swore an affidavit for Dr. Judy Wood's 9/11 case, listing the effects he had seen since 1979.",
          marks: [{k: "place", at: P.NYC, name: "New York", t: 0.6, keep: true}, {k: "arc", a: P.VAN, b: P.NYC, t: 1.2, d: 1.8},
            {k: "icon", icon: "doc", at: P.NYC, t: 2.6, dx: -46, dy: -40}, {k: "tag", at: P.NYC, text: "AFFIDAVIT · 2008", t: 3.0, dx: 16, dy: 28}]},
        {d: 9, cam: {c: [-123.05, 49.3], s: 1.6}, sheet: "Levitation, metals that bend and split like jelly, fused materials. In 2026 John turned 81. The footage lives on at mes.fm.", hl: "81",
          marks: [{k: "ransom", text: "HUTCHISON EFFECT", at: [-123.08, 49.37], t: 0.8, size: 40}, {k: "tag", at: P.VAN, text: "81ST BIRTHDAY · 2026", t: 2.2, dx: 20, dy: 34}]}
      ]}
  ];
  ST.byId = function (id) { for (var i = 0; i < ST.STORIES.length; i++) if (ST.STORIES[i].id === id) return ST.STORIES[i]; return null; };

  /* ---------- timeline ---------- */
  ST.MOVE = 1.3;      // seconds a camera move takes
  ST.HOLD = 1.3;      // hold after the last beat
  ST.compile = function (story) {
    if (story._c) return story._c;
    var t = 0, cams = [], sheets = [], marks = [], starts = [];
    story.beats.forEach(function (b, bi) { starts.push(t); t += b.d; });
    var end = t + ST.HOLD;
    story.beats.forEach(function (b, bi) {
      var t0 = starts[bi], t1 = t0 + b.d;
      if (b.cam) cams.push({t: bi === 0 ? 0 : t0, d: bi === 0 ? 0 : (b.cam.d || ST.MOVE), c: b.cam.c, s: b.cam.s});
      if (b.sheet) sheets.push({t: t0 + 0.2, t1: bi === story.beats.length - 1 ? end : t1, text: b.sheet, hl: b.hl || null, beat: bi});
      (b.marks || []).forEach(function (m, mi) {
        var o = {}; for (var k in m) o[k] = m[k];
        o.t = t0 + (m.t || 0);
        if (m.keep === true) o.t1 = end;
        else if (typeof m.keep === "number") o.t1 = starts[Math.min(story.beats.length - 1, bi + m.keep)] + story.beats[Math.min(story.beats.length - 1, bi + m.keep)].d;
        else o.t1 = Math.max(t1, o.t + (m.d || 0));
        if (o.t1 > end) o.t1 = end;
        o.beat = bi; o.seed = bi * 31 + mi * 7 + 3;
        marks.push(o);
      });
    });
    return (story._c = {cams: cams, sheets: sheets, marks: marks, starts: starts, dur: end});
  };
  ST.smooth = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  ST.FPS = 30;
  ST.twos = function (t) { return Math.floor(t * ST.FPS / 2) * 2 / ST.FPS; }; // everything animates on twos
  /* camera at time t: centre eased with smoothstep, span interpolated in log space; holds between moves */
  ST.camAt = function (c, t) {
    var cams = c.cams, cur = {c: cams[0].c.slice(), s: cams[0].s};
    for (var i = 1; i < cams.length; i++) {
      var k = cams[i];
      if (t <= k.t) break;
      var f = k.d > 0 ? ST.smooth((t - k.t) / k.d) : 1;
      var dl = ((k.c[0] - cur.c[0] + 540) % 360) - 180;
      // a long move pulls out a little in the middle, so the viewer sees where they are going
      var far = ST.dist(cur.c, k.c) / 111.2, mid = Math.max(cur.s, k.s), pull = far > mid * 0.8 ? Math.min(3, far / mid) : 1;
      var ls = Math.log(cur.s) + (Math.log(k.s) - Math.log(cur.s)) * f + Math.log(pull) * Math.sin(Math.PI * f) * 0.6;
      cur = {c: [cur.c[0] + dl * f, cur.c[1] + (k.c[1] - cur.c[1]) * f], s: Math.exp(ls)};
    }
    if (cur.c[0] > 180) cur.c[0] -= 360; if (cur.c[0] < -180) cur.c[0] += 360;
    return cur;
  };
  ST.moving = function (c, t) { for (var i = 1; i < c.cams.length; i++) { var k = c.cams[i]; if (t > k.t && t < k.t + k.d) return true; } return false; };
  /* pieces arrive with a slap: 1.1 -> 0.98 -> 1.0, stepped on twos */
  ST.slap = function (t, t0) { var f = Math.floor((t - t0) * ST.FPS); if (f < 0) return 0; if (f < 2) return 1.1; if (f < 4) return 0.98; return 1; };
  /* every paper piece "boils" +-1.5 px and +-0.4 deg, a new jitter every 8 frames (3 seeds cycled) */
  ST.boil = function (seed, t) {
    var s = (Math.floor(t * ST.FPS / 8) % 3) + seed * 3;
    var r = function (n) { var x = Math.sin((s + n) * 12.9898 + seed * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
    return [r(1) * 1.5, r(2) * 1.5, r(3) * 0.4];
  };
  ST.typed = function (text, t, t0, cps) { var n = Math.floor(Math.max(0, t - t0) * cps); return text.slice(0, Math.min(text.length, n)); };
  ST.reveal = function (t, t0, d) { return d > 0 ? ST.smooth((t - t0) / d) : (t >= t0 ? 1 : 0); };
  ST.active = function (m, t) { return t >= m.t && t < m.t1; };
  /* polyline helpers in screen space (pts = [[x, y], ...]) */
  ST.lengths = function (pts) { var L = [0]; for (var i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return L; };
  ST.along = function (pts, f) { // point + heading at fraction f of the length
    var L = ST.lengths(pts), tot = L[L.length - 1], want = Math.max(0, Math.min(1, f)) * tot;
    for (var i = 1; i < pts.length; i++) if (L[i] >= want || i === pts.length - 1) {
      var seg = L[i] - L[i - 1] || 1, u = Math.max(0, Math.min(1, (want - L[i - 1]) / seg));
      return {x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, y: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u, a: Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), i: i};
    }
    return {x: pts[0][0], y: pts[0][1], a: 0, i: 1};
  };
  /* geographic polyline made smooth (Chaikin, 3 passes; ends kept) and dense along great circles */
  ST.chaikin = function (pts, passes) {
    var p = pts;
    for (var k = 0; k < (passes == null ? 3 : passes); k++) {
      if (p.length < 3) return p;
      var o = [p[0]];
      for (var i = 0; i < p.length - 1; i++) { var a = p[i], b = p[i + 1]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      o.push(p[p.length - 1]); p = o;
    }
    return p;
  };
  ST.greatArc = function (a, b, n) { // n+1 points on the great circle a -> b
    var p1 = a[1] * D, l1 = a[0] * D, p2 = b[1] * D, l2 = b[0] * D, out = [];
    var d = ST.dist(a, b) / 6371.0088;
    if (d < 1e-9) return [a, b];
    for (var i = 0; i <= n; i++) {
      var f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      var x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
      out.push([Math.atan2(y, x) / D, Math.atan2(z, Math.sqrt(x * x + y * y)) / D]);
    }
    return out;
  };
  ST.fmtKm = function (km) { return km >= 1000 ? Math.round(km / 10) * 10 : Math.round(km); };
  /* all the words a story puts on screen (for checks) */
  ST.texts = function (story) {
    var out = [story.title, story.sub];
    story.beats.forEach(function (b) {
      if (b.sheet) out.push(b.sheet);
      (b.marks || []).forEach(function (m) { if (m.text) out.push(m.text); if (m.name) out.push(m.name); if (m.lines) out = out.concat(m.lines); });
    });
    return out;
  };
  /* "plane" (and "planes") must always sit inside quotes in the 9/11 story */
  ST.planeQuoted = function (txt) {
    var re = /planes?/gi, m;
    while ((m = re.exec(txt))) {
      var before = txt.charAt(m.index - 1), after = txt.charAt(m.index + m[0].length);
      if (!/[“"‘']/.test(before) || !/[”"’']/.test(after)) return false;
    }
    return true;
  };
  ST.validate = function (story) {
    var errs = [], c = ST.compile(story);
    if (!story.beats.length) errs.push("no beats");
    if (!story.beats[0].cam) errs.push("first beat needs a camera");
    c.marks.forEach(function (m) {
      if (!(m.t >= 0 && m.t1 > m.t && m.t1 <= c.dur + 1e-9)) errs.push(m.k + " bad times");
      ["at", "a", "b"].forEach(function (key) { var p = m[key]; if (p && !(Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)) errs.push(m.k + " bad " + key); });
      if (m.k === "route" && !(m.pts && m.pts.length >= 2 && m.id)) errs.push("route needs id + points");
      if (m.k === "mover" && !c.marks.some(function (r) { return r.k === "route" && r.id === m.route && r.beat <= m.beat; })) errs.push("mover without route " + m.route);
      if (m.k === "region" && !(m.ids && m.ids.length)) errs.push("region needs ids");
      if (m.t > (c.starts[m.beat] + story.beats[m.beat].d)) errs.push(m.k + " starts after its beat");
    });
    c.cams.forEach(function (k) { if (!(k.s > 0.05 && k.s <= 360)) errs.push("camera span " + k.s); });
    return errs;
  };

  root.MESMapStories = ST;
  if (typeof module !== "undefined" && module.exports) module.exports = ST;
})(typeof window !== "undefined" ? window : this);

/* MES Maps: engraved paper look + Stories player (animated map explainers) + WebM export.
   window.MESMapStory(api) is started by app.js; story data and pure helpers live in stories.js (window.MESMapStories).
   Style after a Vox-style map prompt (@treyscalez): ONE engraved paper map, palette board #EFEBE3, ink #1D1C20,
   yellow #EDBD2E, beige #F1EDE4; coast-parallel sea lines, hatched land, dashed borders, dotted graticule, compass rose,
   collage pieces that slap in and "boil", everything on twos. All drawn in code, no photos, no likenesses. */
(function () {
  "use strict";
  var ST = window.MESMapStories;
  var BOARD = "#EFEBE3", INK = "#1D1C20", YEL = "#EDBD2E", BEIGE = "#F1EDE4", LAND = "#F4F0E8";
  var F = {cas: "'Libre Caslon Text', Georgia, 'Times New Roman', serif", mark: "'Permanent Marker', 'Comic Sans MS', cursive",
    elite: "'Special Elite', 'Courier New', monospace", anton: "Anton, Impact, 'Arial Narrow', sans-serif"};
  var FONT_CSS = "https://fonts.googleapis.com/css2?family=Anton&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Permanent+Marker&family=Special+Elite&display=swap";
  var fontsP = null;
  function loadFonts() {
    if (fontsP) return fontsP;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = FONT_CSS; document.head.appendChild(l);
    fontsP = new Promise(function (ok) {
      l.onload = function () {
        if (!document.fonts || !document.fonts.load) return ok();
        Promise.all(["400 20px 'Libre Caslon Text'", "italic 400 20px 'Libre Caslon Text'", "700 20px 'Libre Caslon Text'", "20px 'Permanent Marker'", "20px 'Special Elite'", "20px Anton"].map(function (f) { return document.fonts.load(f).catch(function () {}); })).then(function () { ok(); });
      };
      l.onerror = function () { ok(); };
      setTimeout(ok, 6000);
    });
    return fontsP;
  }
  function spacing(g, v) { if ("letterSpacing" in g) g.letterSpacing = v; }
  function mk(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

  /* ---------- patterns and paper (cached) ---------- */
  var patCache = {};
  function hatch(g, sp, dpr, cross, alpha) {
    var key = sp.toFixed(2) + "|" + dpr + "|" + (cross ? 1 : 0) + "|" + alpha;
    var p = patCache[key];
    if (!p) {
      var n = Math.max(2, Math.round(sp * dpr)), c = mk(n, n), x = c.getContext("2d");
      x.strokeStyle = "rgba(29,28,32," + alpha + ")"; x.lineWidth = Math.max(0.8, dpr * 0.9);
      x.beginPath(); [-n, 0, n].forEach(function (o) { x.moveTo(o, n); x.lineTo(o + n, 0); if (cross) { x.moveTo(o, 0); x.lineTo(o + n, n); } }); x.stroke();
      p = patCache[key] = {c: c};
    }
    var pat = g.createPattern(p.c, "repeat");
    return pat;
  }
  function placePat(pat, ax, ay, dpr) { if (pat && pat.setTransform && window.DOMMatrix) pat.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, ax, ay])); return pat; }
  var halftone = null;
  function halftonePat(g, k) {
    var n = Math.max(4, Math.round(5 * k * 2)), key = n;
    if (!halftone || halftone.n !== key) {
      var c = mk(n, n), x = c.getContext("2d");
      x.fillStyle = INK; x.beginPath(); x.arc(n / 2, n / 2, n * 0.28, 0, 7); x.arc(0, 0, n * 0.28, 0, 7); x.arc(n, 0, n * 0.28, 0, 7); x.arc(0, n, n * 0.28, 0, 7); x.arc(n, n, n * 0.28, 0, 7); x.fill();
      halftone = {n: key, c: c};
    }
    return g.createPattern(halftone.c, "repeat");
  }
  var paper = null;
  function paperTex(w, h) {
    if (paper && paper.w === w && paper.h === h) return paper.c;
    var c = mk(w, h), x = c.getContext("2d"), r = rng(7);
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    [[40, 24, 0.55], [140, 80, 0.3]].forEach(function (o) {
      var s = mk(o[0], o[1]), sx = s.getContext("2d"), id = sx.createImageData(o[0], o[1]);
      for (var i = 0; i < id.data.length; i += 4) { var v = 222 + Math.floor(r() * 33); id.data[i] = v; id.data[i + 1] = v - 3; id.data[i + 2] = v - 9; id.data[i + 3] = 255; }
      sx.putImageData(id, 0, 0); x.globalAlpha = o[2]; x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, w, h);
    });
    x.globalAlpha = 1;
    var sc = Math.min(w, h) / 1080;
    x.lineWidth = Math.max(0.6, sc);
    for (var f = 0; f < 340; f++) { var fx = r() * w, fy = r() * h, a = r() * 6.28, L = (8 + r() * 30) * sc; x.strokeStyle = "rgba(120,96,60," + (0.04 + r() * 0.06) + ")"; x.beginPath(); x.moveTo(fx, fy); x.quadraticCurveTo(fx + Math.cos(a + 0.5) * L / 2, fy + Math.sin(a + 0.5) * L / 2, fx + Math.cos(a) * L, fy + Math.sin(a) * L); x.stroke(); }
    for (var cr = 0; cr < 2; cr++) { var y0 = r() * h, y1 = r() * h; x.strokeStyle = "rgba(110,90,60,.07)"; x.lineWidth = 2 * sc; x.beginPath(); x.moveTo(0, y0); x.lineTo(w, y1); x.stroke(); x.strokeStyle = "rgba(255,255,255,.5)"; x.beginPath(); x.moveTo(0, y0 + 2 * sc); x.lineTo(w, y1 + 2 * sc); x.stroke(); }
    var gn = mk(128, 128), gx = gn.getContext("2d"), gd = gx.createImageData(128, 128);
    for (var j = 0; j < gd.data.length; j += 4) { var gv = Math.floor(r() * 255); gd.data[j] = gd.data[j + 1] = gd.data[j + 2] = gv; gd.data[j + 3] = 16; }
    gx.putImageData(gd, 0, 0); x.fillStyle = x.createPattern(gn, "repeat"); x.fillRect(0, 0, w, h);
    var vg = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    vg.addColorStop(0, "rgba(255,255,255,0)"); vg.addColorStop(1, "rgba(120,96,64,.22)"); x.fillStyle = vg; x.fillRect(0, 0, w, h);
    paper = {w: w, h: h, c: c};
    return c;
  }

  window.MESMapStory = function (api) {
    var d3 = api.d3, $ = api.$;
    var SPHERE = {type: "Sphere"};
    var grat10 = null;

    /* ======================= engraved base map ======================= */
    /* o: {g, W, H, DPR, k, path, proj, lite, grat, featured, states} */
    function engrave(o) {
      var g = o.g, W = o.W, H = o.H, k = o.k, path = o.path, proj = o.proj, data = api.data();
      var feats = o.lite ? data.feats110 : data.feats50, coast = o.lite ? data.coast110 : data.coast50, mesh = o.lite ? data.mesh110 : data.mesh50;
      var anc = proj([0, 0]) || proj.translate();
      var rk = o.fine ? k * 0.42 : k, lk = o.fine ? 0.6 : 1;   // world maps: tighter sea lines, thinner ink
      g.fillStyle = BOARD; g.fillRect(0, 0, W, H);
      g.save(); g.beginPath(); path(SPHERE); g.clip();
      // sea: wavy horizontal lines every 22 px
      var sp = 22 * k, wl = 64 * k;
      g.beginPath();
      for (var y = ((anc[1] % sp) + sp) % sp - sp; y < H + sp; y += sp) {
        for (var x = -10; x <= W + 10; x += Math.max(3, 7 * k)) { var yy = y + Math.sin((x - anc[0]) / wl * 6.283) * 2.4 * k; if (x === -10) g.moveTo(x, yy); else g.lineTo(x, yy); }
      }
      g.strokeStyle = "rgba(29,28,32,.32)"; g.lineWidth = Math.max(0.6, 1.2 * k); g.stroke();
      // a clear band round every coast, then 4 coast-parallel lines at 8 / 19 / 32 / 48 px
      g.lineJoin = "round"; g.lineCap = "round";
      g.beginPath(); path(coast);
      g.strokeStyle = BOARD; g.lineWidth = 2 * 60 * rk; g.stroke();
      var rw = Math.max(0.6, 1.4 * k * lk);
      (o.fine ? [48, 27, 10] : [48, 32, 19, 8]).forEach(function (dd, i) {
        g.strokeStyle = "rgba(29,28,32," + (0.3 + i * 0.08) + ")"; g.lineWidth = 2 * dd * rk + rw; g.stroke();
        g.strokeStyle = BOARD; g.lineWidth = Math.max(0.5, 2 * dd * rk - rw); g.stroke();
      });
      // land: paper with a diagonal hatch every 22 px
      g.beginPath(); feats.forEach(function (f) { path(f); });
      g.fillStyle = LAND; g.fill();
      g.fillStyle = placePat(hatch(g, 22 * k, o.DPR, false, 0.3), anc[0], anc[1], o.DPR); g.fill();
      // featured regions: yellow, multiplied at 90 %, cross-hatched every 13 px, revealed south -> north
      (o.featured || []).forEach(function (fe) {
        if (!fe.f || fe.p <= 0) return;
        var b = path.bounds(fe.f); if (!isFinite(b[0][0])) return;
        g.save();
        var top = b[1][1] - (b[1][1] - b[0][1]) * fe.p;
        g.beginPath(); g.rect(b[0][0] - 2, top, b[1][0] - b[0][0] + 4, b[1][1] - top + 2); g.clip();
        g.beginPath(); path(fe.f);
        g.globalCompositeOperation = "multiply"; g.globalAlpha = 0.9; g.fillStyle = YEL; g.fill();
        g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
        g.fillStyle = placePat(hatch(g, 13 * k, o.DPR, true, 0.32), anc[0], anc[1], o.DPR); g.fill();
        g.restore();
      });
      if (o.states && o.states.length) {
        g.beginPath(); o.states.forEach(function (f) { path(f); });
        g.setLineDash([2 * k + 1, 6 * k + 2]); g.strokeStyle = "rgba(29,28,32,.45)"; g.lineWidth = Math.max(0.6, 1.4 * k); g.stroke(); g.setLineDash([]);
      }
      // borders: dashed 22 on / 18 off
      g.beginPath(); path(mesh);
      g.setLineDash([22 * k * lk, 18 * k * lk]); g.strokeStyle = "rgba(29,28,32,.8)"; g.lineWidth = Math.max(0.8, 3 * k * lk); g.lineCap = "butt"; g.stroke(); g.setLineDash([]);
      // coastline
      g.beginPath(); path(coast); g.lineCap = "round"; g.strokeStyle = INK; g.lineWidth = Math.max(o.fine ? 0.9 : 1.3, 4.6 * k * lk); g.stroke();
      g.restore();
      // dotted graticule every 10 degrees
      if (o.grat !== false) {
        grat10 = grat10 || d3.geoGraticule().step([10, 10])();
        g.beginPath(); path(grat10);
        g.setLineDash([0.01, Math.max(4, 9 * k)]); g.lineCap = "round"; g.strokeStyle = "rgba(29,28,32,.6)"; g.lineWidth = Math.max(1.4, 2.6 * k); g.stroke(); g.setLineDash([]);
      }
      if (o.rim) { g.beginPath(); path(SPHERE); g.strokeStyle = INK; g.lineWidth = Math.max(1.5, 3 * k); g.stroke(); }
    }
    function rose(g, x, y, r, k) {
      g.save(); g.translate(x, y);
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = Math.max(0.8, 1.6 * k);
      g.beginPath(); g.arc(0, 0, r * 0.62, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.stroke();
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4, L = i % 2 ? r * 0.55 : r, w = i % 2 ? r * 0.1 : r * 0.16;
        g.save(); g.rotate(a);
        g.beginPath(); g.moveTo(0, -L); g.lineTo(w, 0); g.lineTo(0, 0); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(0, -L); g.lineTo(-w, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = BEIGE; g.fill(); g.stroke(); g.fillStyle = INK;
        g.restore();
      }
      g.font = "700 " + Math.round(r * 0.34) + "px " + F.cas; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("N", 0, -r - r * 0.24);
      g.restore();
    }

    /* ======================= story player ======================= */
    var KEY = "mes-maps:story";
    var st = {id: "911", T: 0, playing: false, speed: 1, sound: true};
    try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); if (sv.id && ST.byId(sv.id)) st.id = sv.id; if (sv.sound === false) st.sound = false; if (sv.speed) st.speed = sv.speed; } catch (e) {}
    var q0 = new URLSearchParams(location.search).get("story"); if (q0 && ST.byId(q0)) st.id = q0;
    function saveSt() { try { localStorage.setItem(KEY, JSON.stringify({id: st.id, sound: st.sound, speed: st.speed})); } catch (e) {} }
    function story() { return ST.byId(st.id); }
    function comp() { return ST.compile(story()); }
    var lastWall = 0, lastT = 0, rec = null, baseCache = null;
    var exporting = false;

    function kOf(W, H) { return Math.max(0.3, Math.min(W, H) / 1080); }   // floor: words stay readable on a phone (recordings are >= 1080 tall, so unchanged)
    function storyProj(cam, W, H) {
      var w = Math.min(W, H * 16 / 9);
      return d3.geoMercator().rotate([-cam.c[0], 0]).center([0, cam.c[1]]).scale(w / (cam.s * Math.PI / 180)).translate([W / 2, H * 0.44]).precision(0.3);
    }

    /* ---------- marks ---------- */
    function pinXY(proj, m, k, b) {
      var p = proj(m.at || [0, 0]); if (!p) return null;
      return [p[0] + (m.dx || 0) * k + (b ? b[0] * k : 0), p[1] + (m.dy || 0) * k + (b ? b[1] * k : 0)];
    }
    function geoPts(m) {
      if (m._g) return m._g;
      var dense = [];
      for (var i = 0; i < m.pts.length - 1; i++) {
        var a = m.pts[i], b = m.pts[i + 1], km = ST.dist(a, b), n = Math.max(1, Math.ceil(km / 150));
        var seg = ST.greatArc(a, b, n); if (i) seg.shift(); dense = dense.concat(seg);
      }
      return (m._g = ST.chaikin(dense, m.pts.length > 3 ? 2 : 0));
    }
    function screenPts(proj, gp) { var out = []; gp.forEach(function (p) { var q = proj(p); if (q) out.push(q); }); return out; }
    function polyPart(g, pts, f) {
      if (pts.length < 2) return null;
      var L = ST.lengths(pts), want = L[L.length - 1] * f, tip = null;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) {
        if (L[i] <= want) { g.lineTo(pts[i][0], pts[i][1]); tip = [pts[i][0], pts[i][1], Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; continue; }
        var u = (want - L[i - 1]) / ((L[i] - L[i - 1]) || 1), x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u;
        g.lineTo(x, y); tip = [x, y, Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; break;
      }
      return tip;
    }
    /* felt marker: an ink stroke plus a thinner dry crayon pass (max-merged by drawing the crayon only where ink is) */
    function marker(g, k, col, w, dash) {
      g.lineJoin = "round"; g.lineCap = "round";
      if (dash) g.setLineDash([27 * k, 19 * k]);
      if (col === "yellow") { g.strokeStyle = INK; g.lineWidth = (w || 5.5) * k + 2.4 * k; g.stroke(); g.strokeStyle = YEL; g.lineWidth = (w || 5.5) * k; g.stroke(); }
      else { g.strokeStyle = INK; g.lineWidth = Math.max(1.6, (w || 5.5) * k); g.stroke(); g.strokeStyle = "rgba(60,58,64,.55)"; g.lineWidth = Math.max(0.6, (w || 5.5) * k * 0.32); g.stroke(); }
      g.setLineDash([]);
    }
    function arrowHead(g, tip, k, col) {
      var L = 26 * k, a = 0.48;
      g.beginPath(); g.moveTo(tip[0] - Math.cos(tip[2] - a) * L, tip[1] - Math.sin(tip[2] - a) * L); g.lineTo(tip[0], tip[1]); g.lineTo(tip[0] - Math.cos(tip[2] + a) * L, tip[1] - Math.sin(tip[2] + a) * L);
      g.strokeStyle = INK; g.lineWidth = Math.max(1.6, 5.5 * k); g.lineCap = "round"; g.lineJoin = "round"; g.stroke();
    }
    function withPiece(g, xy, m, t, k, fn) { // slap + boil around a centre
      var s = ST.slap(ST.twos(t), m.t); if (!s) return;
      var b = ST.boil(m.seed || 1, t);
      g.save(); g.translate(xy[0] + b[0] * k, xy[1] + b[1] * k); g.rotate(((m.rot || 0) + b[2]) * Math.PI / 180); g.scale(s, s);
      fn(); g.restore();
    }
    function shadowed(g, k, fn) {
      g.save(); g.shadowColor = "rgba(29,28,32,.32)"; g.shadowOffsetX = 5 * k; g.shadowOffsetY = 7 * k; g.shadowBlur = 6 * k; fn(); g.restore();
    }
    function strip(g, text, k, fontPx, bg, fg) { // a paper strip with a typewriter label, centred at 0,0 left edge
      g.font = Math.round(fontPx * k) + "px " + F.elite; spacing(g, Math.round(2.4 * k) + "px");
      var w = g.measureText(text).width + 22 * k, h = fontPx * k * 1.55;
      shadowed(g, k, function () { g.fillStyle = bg; g.fillRect(0, -h / 2, w, h); });
      g.fillStyle = fg; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(text, 11 * k, 1 * k);
      spacing(g, "0px");
      return [w, h];
    }
    function cutout(g, k, drawShape, ghost) {
      shadowed(g, k, function () { drawShape(); g.fillStyle = "#fff"; g.fill(); });
      drawShape(); g.strokeStyle = "#fff"; g.lineWidth = 7 * k; g.lineJoin = "round"; g.stroke();
      drawShape();
      if (ghost) { g.fillStyle = "rgba(241,237,228,.9)"; g.fill(); g.setLineDash([5 * k, 4 * k]); g.strokeStyle = INK; g.lineWidth = Math.max(1, 2 * k); g.stroke(); g.setLineDash([]); return; }
      g.fillStyle = "#8d8a86"; g.fill(); g.save(); g.clip(); g.globalAlpha = 0.34; g.fillStyle = halftonePat(g, k); g.rotate(Math.PI / 4); g.fillRect(-400 * k, -400 * k, 800 * k, 800 * k); g.restore();
      drawShape(); g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.4 * k); g.stroke();
    }
    function planeShape(g, s) { // pointing +x
      return function () {
        g.beginPath();
        g.moveTo(s * 1.0, 0); g.quadraticCurveTo(s * 0.9, -s * 0.09, s * 0.7, -s * 0.1); g.lineTo(s * 0.18, -s * 0.12); g.lineTo(-s * 0.18, -s * 0.78); g.lineTo(-s * 0.34, -s * 0.78); g.lineTo(-s * 0.12, -s * 0.12);
        g.lineTo(-s * 0.7, -s * 0.1); g.lineTo(-s * 0.86, -s * 0.36); g.lineTo(-s * 0.98, -s * 0.36); g.lineTo(-s * 0.9, 0);
        g.lineTo(-s * 0.98, s * 0.36); g.lineTo(-s * 0.86, s * 0.36); g.lineTo(-s * 0.7, s * 0.1); g.lineTo(-s * 0.12, s * 0.12); g.lineTo(-s * 0.34, s * 0.78); g.lineTo(-s * 0.18, s * 0.78); g.lineTo(s * 0.18, s * 0.12);
        g.lineTo(s * 0.7, s * 0.1); g.quadraticCurveTo(s * 0.9, s * 0.09, s * 1.0, 0); g.closePath();
      };
    }
    function drawIcon(g, kind, k, t, seed) {
      var s = 42 * k;
      if (kind === "hurricane") {
        g.save(); g.rotate(-t * 0.9);
        for (var arm = 0; arm < 2; arm++) { g.beginPath(); for (var i = 0; i <= 40; i++) { var a = i / 40 * 4.2 + arm * Math.PI, r = s * 0.15 + i / 40 * s * 1.3; var x = Math.cos(a) * r, y = Math.sin(a) * r; if (!i) g.moveTo(x, y); else g.lineTo(x, y); } g.strokeStyle = INK; g.lineWidth = Math.max(1.5, 5 * k); g.lineCap = "round"; g.stroke(); }
        g.beginPath(); g.arc(0, 0, s * 0.22, 0, 7); g.fillStyle = YEL; g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(1, 2.5 * k); g.stroke();
        g.restore(); return;
      }
      if (kind === "sat") {
        cutout(g, k, function () { g.beginPath(); g.rect(-s * 0.25, -s * 0.25, s * 0.5, s * 0.5); g.rect(-s * 1.1, -s * 0.18, s * 0.7, s * 0.36); g.rect(s * 0.4, -s * 0.18, s * 0.7, s * 0.36); });
        g.beginPath(); for (var c = -2; c <= 2; c++) { g.moveTo(-s * 1.1 + (c + 2.5) * s * 0.14, -s * 0.18); g.lineTo(-s * 1.1 + (c + 2.5) * s * 0.14, s * 0.18); g.moveTo(s * 0.4 + (c + 2.5) * s * 0.14, -s * 0.18); g.lineTo(s * 0.4 + (c + 2.5) * s * 0.14, s * 0.18); }
        g.strokeStyle = INK; g.lineWidth = Math.max(0.6, k); g.stroke(); return;
      }
      if (kind === "doc") {
        var w = s * 1.0, h = s * 1.3;
        shadowed(g, k, function () { g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = BEIGE; g.fill(); });
        g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.6 * k); g.strokeRect(-w / 2, -h / 2, w, h);
        g.beginPath(); for (var l = 0; l < 6; l++) { var ly = -h / 2 + h * (0.2 + l * 0.12); g.moveTo(-w * 0.36, ly); g.lineTo(w * (l === 5 ? 0.05 : 0.36), ly); } g.lineWidth = Math.max(0.6, 1.2 * k); g.stroke();
        return;
      }
      if (kind === "coil") {
        cutout(g, k, function () { g.beginPath(); g.rect(-s * 0.22, -s * 0.5, s * 0.44, s * 1.2); g.moveTo(s * 0.5, -s * 0.5); g.arc(0, -s * 0.62, s * 0.5, 0, Math.PI * 2); g.rect(-s * 0.6, s * 0.7, s * 1.2, s * 0.22); });
        g.beginPath(); for (var w2 = 0; w2 < 7; w2++) { var wy = -s * 0.4 + w2 * s * 0.15; g.moveTo(-s * 0.22, wy); g.lineTo(s * 0.22, wy + s * 0.05); } g.strokeStyle = INK; g.lineWidth = Math.max(0.6, k); g.stroke();
        var r2 = rng((seed || 3) + Math.floor(t * 15)); g.beginPath(); g.moveTo(0, -s * 1.1); for (var z = 0; z < 5; z++) g.lineTo((r2() - 0.5) * s * 0.9, -s * 1.15 - z * s * 0.16); g.strokeStyle = YEL; g.lineWidth = Math.max(1.4, 3.4 * k); g.stroke();
        return;
      }
      if (kind === "balloon") {
        g.beginPath(); g.moveTo(0, s * 0.55); g.quadraticCurveTo(s * 0.2, s * 0.9, 0, s * 1.3); g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.4 * k); g.stroke();
        cutout(g, k, function () { g.beginPath(); g.ellipse(0, 0, s * 0.42, s * 0.55, 0, 0, 7); });
        g.beginPath(); g.ellipse(-s * 0.12, -s * 0.18, s * 0.1, s * 0.16, -0.4, 0, 7); g.fillStyle = "rgba(255,255,255,.75)"; g.fill();
        return;
      }
    }
    function wrap(g, text, maxW) {
      var words = text.split(" "), lines = [], cur = "";
      words.forEach(function (w) { var tryL = cur ? cur + " " + w : w; if (g.measureText(tryL).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tryL; });
      if (cur) lines.push(cur);
      return lines;
    }
    var RANSOM = [["700", F.cas], ["400", F.anton], ["400", F.elite]];
    function ransom(g, text, t, t0, k, size, seed) {
      var px = size * k, n = 0, chars = text.split(""), r = rng(seed * 97 + 11);
      var shown = Math.floor(Math.max(0, ST.twos(t) - t0) * ST.FPS / 3.5) + 1;
      var tiles = [], x = 0;
      chars.forEach(function (ch, i) {
        if (ch === " ") { x += px * 0.45; return; }
        var f = RANSOM[i % 3], bgi = Math.floor(r() * 3);
        g.font = f[0] + " " + Math.round(px * (0.82 + r() * 0.3)) + "px " + f[1];
        var w = Math.max(px * 0.62, g.measureText(ch).width + px * 0.24);
        tiles.push({ch: ch, x: x, w: w, font: g.font, bg: [INK, BEIGE, YEL][bgi], fg: bgi === 0 ? BEIGE : INK, rot: (r() - 0.5) * 0.22, dy: (r() - 0.5) * px * 0.14, idx: n++});
        x += w + px * 0.08;
      });
      var off = -x / 2;
      tiles.forEach(function (tl) {
        if (tl.idx >= shown) return;
        var age = Math.floor((ST.twos(t) - t0) * ST.FPS) - tl.idx * 3.5, s = age < 2 ? 1.1 : age < 4 ? 0.98 : 1;
        g.save(); g.translate(off + tl.x + tl.w / 2, tl.dy); g.rotate(tl.rot); g.scale(s, s);
        shadowed(g, k, function () { g.fillStyle = tl.bg; g.fillRect(-tl.w / 2, -px * 0.62, tl.w, px * 1.24); });
        g.font = tl.font; g.fillStyle = tl.fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(tl.ch, 0, px * 0.04);
        g.restore();
      });
      return tiles.length;
    }

    function drawMarks(g, c, t, proj, path, W, H, k) {
      var data = api.data(), marks = c.marks, byRoute = {};
      marks.forEach(function (m) { if (m.k === "route") byRoute[m.id] = m; });
      var on = marks.filter(function (m) { return ST.active(m, t); });
      var order = {route: 1, arc: 1, x: 2, circle: 2, place: 3, icon: 4, mover: 5, tag: 6, note: 7, ransom: 8, title: 9};
      on.sort(function (a, b) { return (order[a.k] || 5) - (order[b.k] || 5); });
      on.forEach(function (m) {
        var tw = ST.twos(t);
        if (m.k === "route" || m.k === "arc") {
          var gp = m.k === "route" ? geoPts(m) : (m._g = m._g || ST.greatArc(m.a, m.b, 48));
          var pts = screenPts(proj, gp), f = ST.reveal(tw, m.t, m.d || 1.2);
          var tip = polyPart(g, pts, f); if (!tip) return;
          if (m.k === "arc") {
            marker(g, k, "ink", 3.6, true);
            if (f >= 1) { var mid = ST.along(pts, 0.5), km = ST.dist(m.a, m.b); withPiece(g, [mid.x, mid.y - 24 * k], {t: m.t + (m.d || 1.2), seed: m.seed}, t, k, function () { var sz = strip(g, "≈ " + ST.fmtKm(km).toLocaleString("en-US") + " KM", k, 22, YEL, INK); }); }
            return;
          }
          marker(g, k, m.col || "ink", m.w ? m.w * 2.2 : 5.5, m.dash);
          if (m.col !== "yellow") arrowHead(g, tip, k);
          if (m.label && f >= 1 && pts.length > 2) {
            var lp = ST.along(pts, m.lp || 0.5);
            withPiece(g, [lp.x + 10 * k, lp.y - 18 * k], {t: m.t + (m.d || 1.2), seed: m.seed + 5}, t, k, function () { strip(g, m.label, k, 20, BEIGE, INK); });
          }
          return;
        }
        if (m.k === "mover") {
          var rt = byRoute[m.route]; if (!rt) return;
          var pp = screenPts(proj, geoPts(rt)), fm = ST.reveal(tw, m.t, m.d || 1.2);
          if (pp.length < 2) return;
          var at = ST.along(pp, fm), bo = ST.boil(m.seed, t);
          g.save(); g.translate(at.x, at.y); g.rotate(at.a + bo[2] * 0.17); // +-4 deg wobble
          cutout(g, k, planeShape(g, Math.max(15, 44 * k)), m.icon === "ghost");
          if (m.icon === "ghost") { g.rotate(-at.a); g.font = "700 " + Math.round(24 * k) + "px " + F.cas; g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", 0, 1 * k); }
          g.restore();
          return;
        }
        if (m.k === "x") {
          var p = proj(m.at); if (!p) return;
          var fx = Math.min(1, Math.max(0, (tw - m.t) * ST.FPS / 6)), L = 20 * k;
          g.beginPath(); g.moveTo(p[0] - L, p[1] - L); g.lineTo(p[0] - L + 2 * L * Math.min(1, fx * 2), p[1] - L + 2 * L * Math.min(1, fx * 2));
          if (fx > 0.5) { var f2 = (fx - 0.5) * 2; g.moveTo(p[0] + L, p[1] - L); g.lineTo(p[0] + L - 2 * L * f2, p[1] - L + 2 * L * f2); }
          g.strokeStyle = INK; g.lineWidth = Math.max(2, 6 * k); g.lineCap = "round"; g.stroke();
          return;
        }
        if (m.k === "circle") {
          var pc = proj(m.at); if (!pc) return;
          var fc = Math.min(1, Math.max(0, (tw - m.t) * ST.FPS / 12)), r = (m.r || 30) * k, bc = ST.boil(m.seed, t);
          g.beginPath(); for (var i = 0; i <= 48 * fc; i++) { var a = -1.2 + i / 48 * 6.6, rr = r * (1 + 0.06 * Math.sin(a * 3 + m.seed)); var x = pc[0] + bc[0] * k + Math.cos(a) * rr * 1.15, y = pc[1] + bc[1] * k + Math.sin(a) * rr; if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
          marker(g, k, "ink", 5);
          return;
        }
        if (m.k === "place") {
          var pl = proj(m.at); if (!pl || pl[0] < -50 || pl[0] > W + 50 || pl[1] < -50 || pl[1] > H + 50) return;
          var s0 = ST.slap(tw, m.t); if (!s0) return;
          g.beginPath(); g.arc(pl[0], pl[1], Math.max(2.5, 6 * k), 0, 7); g.fillStyle = INK; g.fill(); g.strokeStyle = BOARD; g.lineWidth = Math.max(1, 2 * k); g.stroke();
          var fs = Math.round((m.small ? 26 : 32) * k);
          g.font = "400 " + fs + "px " + F.cas; spacing(g, Math.round(fs * 0.18) + "px"); g.textAlign = "center"; g.textBaseline = "middle";
          var ly = pl[1] + ((m.dy || -1) < 0 ? -fs * 0.95 : fs * 1.1), lx = pl[0];
          if (m.dx) { lx = pl[0] + (m.dx > 0 ? 12 * k : -12 * k); ly = pl[1]; g.textAlign = m.dx > 0 ? "left" : "right"; }
          g.lineJoin = "round"; g.strokeStyle = BOARD; g.lineWidth = Math.max(2, 7 * k); g.strokeText(m.name.toUpperCase(), lx, ly); g.fillStyle = INK; g.fillText(m.name.toUpperCase(), lx, ly);
          spacing(g, "0px");
          return;
        }
        if (m.k === "icon") {
          var pi = pinXY(proj, m, k); if (!pi) return;
          withPiece(g, pi, m, t, k, function () { drawIcon(g, m.icon, k, t, m.seed); });
          return;
        }
        if (m.k === "tag") {
          var pt = proj(m.at); if (!pt) return;
          var tx = pt[0] + (m.dx || 0) * k, ty = pt[1] + (m.dy || 0) * k;
          if (ST.slap(tw, m.t)) { g.beginPath(); g.moveTo(pt[0], pt[1]); g.lineTo(tx + 6 * k, ty); g.strokeStyle = "rgba(29,28,32,.7)"; g.lineWidth = Math.max(0.8, 1.6 * k); g.stroke(); }
          withPiece(g, [tx, ty], m, t, k, function () { strip(g, m.text, k, 24, YEL, INK); });
          return;
        }
        if (m.k === "note") {
          var pn = pinXY(proj, m, k); if (!pn) return;
          var txt = ST.typed(m.text.toLowerCase(), tw, m.t, 1.3 * ST.FPS); if (!txt) return;
          var b = ST.boil(m.seed, t);
          g.save(); g.translate(pn[0] + b[0] * k, pn[1] + b[1] * k); g.rotate(((m.rot || 0) + b[2]) * Math.PI / 180);
          g.font = Math.round(60 * k) + "px " + F.mark; g.textAlign = "left"; g.textBaseline = "middle";
          g.lineJoin = "round"; g.strokeStyle = BOARD; g.lineWidth = Math.max(2, 8 * k); g.strokeText(txt, 0, 0); g.fillStyle = INK; g.fillText(txt, 0, 0);
          g.restore();
          return;
        }
        if (m.k === "ransom") {
          var pr = pinXY(proj, m, k); if (!pr) return;
          var bb = ST.boil(m.seed, t);
          g.save(); g.translate(Math.max(60 * k, Math.min(W - 60 * k, pr[0])) + bb[0] * k, Math.max(70 * k, Math.min(H - 150 * k, pr[1])) + bb[1] * k);
          var maxW = W * 0.86, guess = (m.size || 56) * k * 0.78 * m.text.length;
          var sz = guess > maxW ? (m.size || 56) * maxW / guess : (m.size || 56);
          ransom(g, m.text, t, m.t, k, sz, m.seed);
          g.restore();
          return;
        }
        if (m.k === "title") titleCard(g, m, t, k, W);
      });
      // featured regions are drawn by the base, see featuredAt()
    }
    function titleCard(g, m, t, k, W) {
      var s0 = ST.slap(ST.twos(t), m.t); if (!s0) return;
      var fs = 58 * k, w = Math.min(560 * k, W * 0.6), lines = m.lines, h = (lines.length * fs * 1.22) + 64 * k;
      var b = ST.boil(m.seed, t);
      g.save(); g.translate(30 * k + b[0] * k, 44 * k + b[1] * k); g.rotate((-1.2 + b[2]) * Math.PI / 180); g.scale(s0, s0);
      shadowed(g, k, function () { g.fillStyle = BEIGE; g.fillRect(0, 0, w, h); });
      g.strokeStyle = "rgba(29,28,32,.5)"; g.lineWidth = Math.max(0.8, 1.4 * k); g.strokeRect(8 * k, 8 * k, w - 16 * k, h - 16 * k);
      var typed = Math.max(0, ST.twos(t) - m.t) * ST.FPS, used = 0;
      g.fillStyle = INK; g.textAlign = "left"; g.textBaseline = "alphabetic";
      lines.forEach(function (ln, i) {
        var size = i ? fs : fs * 0.62;
        g.font = (i ? "700 " : "italic 400 ") + Math.round(size) + "px " + F.cas;
        var maxw = w - 44 * k, sc = Math.min(1, maxw / Math.max(1, g.measureText(ln).width));
        g.font = (i ? "700 " : "italic 400 ") + Math.round(size * sc) + "px " + F.cas;
        var part = ln.slice(0, Math.max(0, Math.min(ln.length, Math.floor(typed - used)))); used += ln.length;
        g.fillText(part, 22 * k, 30 * k + (i ? fs * 0.62 * 1.2 + fs * 1.1 * i : fs * 0.62));
      });
      g.translate(w - 118 * k, 2 * k); g.rotate(2 * Math.PI / 180);
      strip(g, story().fig, k, 22, YEL, INK);
      g.restore();
    }
    function sheet(g, sh, t, k, W, H) {
      var s0 = ST.slap(ST.twos(t), sh.t); if (!s0) return;
      var fs = 40 * k, maxW = Math.min(W * 0.82, 1300 * k);
      g.font = "700 " + Math.round(fs) + "px " + F.cas;
      var lines = wrap(g, sh.text, maxW - 50 * k), w = 0;
      lines.forEach(function (l) { w = Math.max(w, g.measureText(l).width); });
      w += 56 * k; var h = lines.length * fs * 1.28 + 34 * k;
      var b = ST.boil(sh.beat * 5 + 2, t);
      g.save(); g.translate(W / 2 + b[0] * k, H - h / 2 - 26 * k + b[1] * k); g.rotate((0.5 * (sh.beat % 2 ? -1 : 1) + b[2]) * Math.PI / 180); g.scale(s0, s0);
      shadowed(g, k, function () { g.fillStyle = BEIGE; g.fillRect(-w / 2, -h / 2, w, h); });
      g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = INK;
      lines.forEach(function (l, i) {
        var y = -h / 2 + 17 * k + fs * 1.28 * (i + 0.5), x0 = -w / 2 + 28 * k;
        if (sh.hl) {
          var idx = l.toLowerCase().indexOf(sh.hl.toLowerCase());
          if (idx >= 0) { var a = g.measureText(l.slice(0, idx)).width, ww = g.measureText(l.slice(idx, idx + sh.hl.length)).width; g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = YEL; g.fillRect(x0 + a - 4 * k, y - fs * 0.42, ww + 8 * k, fs * 0.84); g.restore(); g.fillStyle = INK; }
        }
        g.fillText(l, x0, y);
      });
      g.restore();
    }
    function featuredAt(c, t) {
      var out = [], data = api.data();
      c.marks.forEach(function (m) {
        if (m.k !== "region" || !ST.active(m, t)) return;
        var p = Math.min(1, Math.max(0, (ST.twos(t) - m.t) * ST.FPS / 16));
        m.ids.forEach(function (a3) { var f = api.byA3(a3); if (f) out.push({f: f, p: p}); });
      });
      return out;
    }

    /* ---------- one frame ---------- */
    function drawStory(g, W, H, DPR, t) {
      var data = api.data(); if (!data) return;
      var c = comp(), k = kOf(W, H), cam = ST.camAt(c, ST.twos(t)), proj = storyProj(cam, W, H), path = d3.geoPath(proj, g);
      var feat = featuredAt(c, t), moving = ST.moving(c, ST.twos(t));
      var key = [cam.c[0].toFixed(4), cam.c[1].toFixed(4), cam.s.toFixed(4), W, H, DPR].join("|"), featKey = feat.map(function (f) { return f.f.id + ":" + f.p.toFixed(2); }).join(",");
      if (!baseCache || baseCache.key !== key || baseCache.feat !== featKey) {
        var bc = baseCache && baseCache.c.width === Math.round(W * DPR) && baseCache.c.height === Math.round(H * DPR) ? baseCache.c : mk(W * DPR, H * DPR);
        var bg = bc.getContext("2d"); bg.setTransform(DPR, 0, 0, DPR, 0, 0);
        var bpath = d3.geoPath(proj, bg);
        engrave({g: bg, W: W, H: H, DPR: DPR, k: k, path: bpath, proj: proj, lite: cam.s > 26 || (moving && cam.s > 6), featured: feat});
        var s = story();
        if (s.rose) { var rp = proj(s.rose); if (rp && rp[0] > 60 * k && rp[0] < W - 60 * k && rp[1] > 60 * k && rp[1] < H - 60 * k) rose(bg, rp[0], rp[1], Math.max(26, 64 * k), k); }
        (s.oceans || []).forEach(function (o) {
          var op = proj([o[1], o[2]]); if (!op || op[0] < 0 || op[0] > W || op[1] < 0 || op[1] > H) return;
          var fs = Math.round(34 * k); bg.font = "italic 400 " + fs + "px " + F.cas; spacing(bg, Math.round(fs * 0.3) + "px"); bg.textAlign = "center"; bg.textBaseline = "middle";
          bg.strokeStyle = BOARD; bg.lineWidth = Math.max(2, 8 * k); bg.lineJoin = "round"; bg.strokeText(o[0].toUpperCase(), op[0], op[1]); bg.fillStyle = INK; bg.fillText(o[0].toUpperCase(), op[0], op[1]); spacing(bg, "0px");
        });
        baseCache = {key: key, feat: featKey, c: bc};
      }
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(baseCache.c, 0, 0);
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      drawMarks(g, c, t, proj, path, W, H, k);
      c.sheets.forEach(function (sh) { if (t >= sh.t && t < sh.t1) sheet(g, sh, t, k, W, H); });
      // paper texture multiplied over every frame, plus dust swapped every 8 frames
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "multiply"; g.drawImage(paperTex(Math.round(W * DPR), Math.round(H * DPR)), 0, 0); g.globalCompositeOperation = "source-over";
      var dr = rng(1 + Math.floor(t * ST.FPS / 8)); g.fillStyle = "rgba(29,28,32,.35)";
      for (var i = 0; i < 14; i++) { g.beginPath(); g.arc(dr() * W * DPR, dr() * H * DPR, (0.4 + dr() * 1.2) * DPR * Math.max(0.6, k * 1.5), 0, 7); g.fill(); }
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    /* ---------- sound (synthesised: slap, marker scratch, typewriter ticks, scribble, whoosh) ---------- */
    var AC = null, master = null, noise = null, recDest = null;
    function audio() {
      if (AC) return AC;
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      AC = new C(); master = AC.createGain(); master.gain.value = 0.32; master.connect(AC.destination);
      try { var keep = AC.createConstantSource(); keep.offset.value = 0; keep.connect(master); keep.start(); } catch (e) {} // keeps the recorded sound track ticking during silences
      noise = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return AC;
    }
    function burst(kind, when) {
      if (!st.sound || !AC) return;
      var t0 = AC.currentTime + (when || 0), src = AC.createBufferSource(), f = AC.createBiquadFilter(), gn = AC.createGain();
      src.buffer = noise; src.loop = true; src.connect(f); f.connect(gn); gn.connect(master);
      var dur = 0.08;
      if (kind === "slap") { f.type = "lowpass"; f.frequency.value = 1400; gn.gain.setValueAtTime(0.9, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09); dur = 0.1; }
      else if (kind === "tick") { f.type = "bandpass"; f.frequency.value = 3200; f.Q.value = 3; gn.gain.setValueAtTime(0.35, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.025); dur = 0.03; }
      else if (kind === "scratch") { f.type = "bandpass"; f.frequency.value = 2400; f.Q.value = 1.2; gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(0.28, t0 + 0.04); gn.gain.linearRampToValueAtTime(0.22, t0 + 0.32); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42); dur = 0.45; }
      else if (kind === "whoosh") { f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(300, t0); f.frequency.exponentialRampToValueAtTime(1800, t0 + 0.5); gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(0.4, t0 + 0.25); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6); dur = 0.65; }
      src.start(t0); src.stop(t0 + dur + 0.02);
    }
    var lastHit = {};
    function sounds(c, a, b) {
      if (!st.sound || !AC || b <= a || b - a > 0.5) return;
      function hit(kind) { if (lastHit[kind] != null && Math.abs(b - lastHit[kind]) < 0.1) return; lastHit[kind] = b; burst(kind); }   // abs: after a story switch / seek back the clock is below the last hit (that silenced every sound)
      c.cams.forEach(function (cm, i) { if (i && cm.t > a && cm.t <= b) hit("whoosh"); });
      c.sheets.forEach(function (sh) { if (sh.t > a && sh.t <= b) hit("slap"); });
      c.marks.forEach(function (m) {
        if (m.t > a && m.t <= b) hit({route: "scratch", arc: "scratch", x: "scratch", circle: "scratch", region: "scratch", note: "scratch"}[m.k] || "slap");
        if (m.k === "title" && b > m.t && b < m.t + 1.6 && Math.floor(b * 15) !== Math.floor(a * 15)) hit("tick");
        if (m.k === "ransom") { var n = m.text.replace(/ /g, "").length, i0 = Math.floor((a - m.t) * ST.FPS / 3.5), i1 = Math.floor((b - m.t) * ST.FPS / 3.5); if (i1 > i0 && i1 >= 0 && i1 < n) hit("slap"); }
      });
    }

    /* ---------- player ---------- */
    function fmt(s) { s = Math.max(0, s); return Math.floor(s / 60) + ":" + ("0" + Math.floor(s % 60)).slice(-2); }
    function sync() {
      var c = comp(), sc = $("mp-sscrub"), tm = $("mp-stime");
      if (sc && document.activeElement !== sc) sc.value = Math.round(st.T / c.dur * 1000);
      if (tm) tm.textContent = fmt(st.T) + " / " + fmt(c.dur);
      if (rec && !rec.cancelled) $("mp-srecst").textContent = "Recording " + fmt(st.T) + " / " + fmt(c.dur) + "…";
      var lab = st.playing ? "❚❚" : "▶";
      if ($("mp-splay")) { $("mp-splay").textContent = lab; $("mp-splay").setAttribute("aria-label", st.playing ? "Pause" : "Play"); }
      if ($("mp-splay2")) $("mp-splay2").textContent = st.playing ? "❚❚ Pause" : (st.T >= c.dur - 0.01 ? "↺ Play again" : "▶ Play");
      var cur = -1; c.sheets.forEach(function (sh, i) { if (st.T >= sh.t - 0.25) cur = i; });
      api.qa("#mp-sbeats li").forEach(function (li, i) { li.classList.toggle("on", i === cur); });
    }
    function play() {
      var c = comp();
      if (st.T >= c.dur - 0.01) st.T = 0;
      st.playing = true; lastWall = 0; lastT = st.T;
      if (audio() && AC.state === "suspended") AC.resume();
      loadFonts().then(api.redraw);
      sync(); api.redraw();
    }
    function pause() { st.playing = false; sync(); api.redraw(); }
    function toggle() { if (st.playing) pause(); else play(); }
    function seek(T) { lastHit = {}; st.T = Math.max(0, Math.min(comp().dur, T)); lastT = st.T; sync(); api.redraw(); }
    function tick(now) {
      if (!st.playing) return false;
      if (lastWall) {
        var dt = Math.min(0.25, (now - lastWall) / 1000), sp = rec ? 1 : st.speed;
        var prev = st.T; st.T = Math.min(comp().dur, st.T + dt * sp);
        sounds(comp(), prev, st.T);
      }
      lastWall = now;
      if (st.T >= comp().dur) { st.playing = false; if (rec) finishRec(); }
      if (Math.floor(st.T * 4) !== Math.floor(lastT * 4) || !st.playing) sync();
      lastT = st.T;
      return true;
    }

    /* ---------- export WebM (canvas captureStream + MediaRecorder) ---------- */
    var SIZES = {"720": [1280, 720], "1080": [1920, 1080], "sq": [1080, 1080], "vert": [1080, 1920]};
    function pickType() {
      if (!window.MediaRecorder) return null;
      var c = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1,mp4a", "video/mp4"];
      for (var i = 0; i < c.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(c[i])) return c[i];
      return "";
    }
    function startRec() {
      var cv = api.canvas();
      if (!cv.captureStream || pickType() === null) { api.toast("This browser can't record the map. Try Chrome, Edge, Brave or Firefox on a computer."); return; }
      var size = SIZES[$("mp-ssize").value] || SIZES["1080"];
      $("mp-srec").disabled = true; $("mp-srecst").textContent = "Loading fonts…";
      var ready = st.sound && audio() ? AC.resume().catch(function () {}) : Promise.resolve();
      Promise.all([loadFonts(), ready]).then(function () {
        exporting = true; baseCache = null;
        api.setSize(size[0], size[1]);
        var type = pickType(), stream = cv.captureStream(30);
        if (st.sound && audio() && AC.state === "running") { recDest = AC.createMediaStreamDestination(); master.connect(recDest); recDest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); }); }
        var chunks = [], mr;
        try { mr = new MediaRecorder(stream, type ? {mimeType: type, videoBitsPerSecond: size[0] * size[1] > 1.5e6 ? 10e6 : 6e6} : {}); }
        catch (e) { exporting = false; api.resize(); $("mp-srec").disabled = false; $("mp-srecst").textContent = ""; api.toast("Recording could not start: " + e.message); return; }
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          if (recDest) { try { master.disconnect(recDest); } catch (e) {} recDest = null; }
          stream.getTracks().forEach(function (tr) { tr.stop(); });
          var cancelled = rec && rec.cancelled; rec = null; exporting = false; baseCache = null; api.resize();
          $("mp-srec").disabled = false; $("mp-srec").textContent = "⏺ Record video"; $("mp-scancel").hidden = true;
          if (cancelled) { $("mp-srecst").textContent = "Recording cancelled."; return; }
          var mime = (type || "video/webm").split(";")[0], ext = mime.indexOf("mp4") >= 0 ? "mp4" : "webm";
          var blob = new Blob(chunks, {type: mime}), a = document.createElement("a");
          a.href = URL.createObjectURL(blob); a.download = "mes-map-story-" + st.id + "-" + size[0] + "x" + size[1] + "." + ext;
          document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
          $("mp-srecst").textContent = "Saved " + a.download + " (" + (blob.size / 1048576).toFixed(1) + " MB).";
        };
        rec = {mr: mr, cancelled: false};
        st.T = 0; lastT = 0; mr.start(1000);
        $("mp-srec").textContent = "⏺ Recording…"; $("mp-scancel").hidden = false;
        setTimeout(play, 250);
      });
    }
    function finishRec() { if (!rec) return; var r = rec; setTimeout(function () { if (r.mr.state !== "inactive") r.mr.stop(); }, 600); }
    function cancelRec() { if (!rec) return; rec.cancelled = true; st.playing = false; rec.mr.stop(); }

    /* ---------- UI ---------- */
    function renderCards() {
      var box = $("mp-scards"); if (!box) return;
      box.innerHTML = ST.STORIES.map(function (s) {
        var c = ST.compile(s);
        return "<button type='button' class='mp-scard' data-s='" + s.id + "' aria-pressed='" + (s.id === st.id) + "'><span class='mp-sfig'>" + api.esc(s.fig) + "</span><b>" + api.esc(s.title) + "</b><small>" + api.esc(s.sub) + " · " + fmt(c.dur) + "</small></button>";
      }).join("");
      api.qa("[data-s]", box).forEach(function (b) { b.onclick = function () { choose(b.dataset.s); }; });
    }
    function renderBeats() {
      var ol = $("mp-sbeats"); if (!ol) return;
      var c = comp();
      ol.innerHTML = c.sheets.map(function (sh, i) { return "<li><button type='button' data-t='" + sh.t.toFixed(2) + "'><span>" + fmt(sh.t) + "</span>" + api.esc(sh.text) + "</button></li>"; }).join("");
      api.qa("[data-t]", ol).forEach(function (b) { b.onclick = function () { seek(+b.dataset.t - 0.15); if (!st.playing) play(); }; });
    }
    function choose(id) {
      if (rec) return;
      st.id = id; st.T = 0; st.playing = false; baseCache = null; lastHit = {}; saveSt();
      renderCards(); renderBeats(); sync(); api.redraw();
    }
    function initUI() {
      renderCards(); renderBeats();
      $("mp-splay").onclick = toggle; $("mp-splay2").onclick = toggle;
      $("mp-srestart").onclick = function () { seek(0); play(); };
      var sc = $("mp-sscrub");
      sc.oninput = function () { seek(+sc.value / 1000 * comp().dur); };
      var ss = $("mp-ssound"); ss.checked = st.sound; ss.onchange = function () { st.sound = ss.checked; saveSt(); };
      /* speed: one select under the map and one in the on-map player bar (also in Fill window), kept in step */
      var sps = [$("mp-sspeed"), $("mp-sspeed2")].filter(Boolean);
      sps.forEach(function (sp) { sp.value = String(st.speed); sp.onchange = function () { st.speed = +sp.value; sps.forEach(function (o) { o.value = sp.value; }); saveSt(); }; });
      $("mp-srec").onclick = startRec; $("mp-scancel").onclick = cancelRec;
      if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) { $("mp-srec").disabled = true; $("mp-srecst").textContent = "Video recording needs Chrome, Edge, Brave or Firefox on a computer."; }
      document.addEventListener("keydown", function (e) {
        if (api.tab() !== "stories" || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target || {}).tagName || "")) return;
        if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); seek(st.T - 5); } else if (e.key === "ArrowRight") { e.preventDefault(); seek(st.T + 5); }
        else if (e.key === "Home") seek(0);
      });
      sync();
    }

    return {
      engrave: engrave, rose: rose, fonts: loadFonts, F: F, INK: INK, BOARD: BOARD, YEL: YEL,
      draw: function (g, W, H, DPR) { drawStory(g, W, H, DPR, st.T); },
      tick: tick, toggle: toggle, play: play, pause: pause, seek: seek, init: initUI, choose: choose,
      enter: function () { loadFonts().then(function () { baseCache = null; api.redraw(); }); sync(); },
      leave: function () { if (rec) cancelRec(); pause(); },
      get exporting() { return exporting; }, get state() { return st; }, get rec() { return rec; }, comp: comp
    };
  };
})();

/* MES Maps, 3D city tab (2026-12-22): the pure parts (no DOM, no three.js), node-tested in tool_apps_src/maps-tests.js.
   Local frame: metres round an origin, x = east, z = SOUTH, y = up. Heading 0 = north, 90 = east; pitch < 0 looks down.
   Written from scratch; the idea (any place on Earth as a 3D city in the browser, and saying what is measured and what is guessed)
   comes from OpenGeoWorld by Urban Geo Analytics (MIT, github.com/perezjoan/opengeoworld). No code of it is used. */
(function (root) {
  "use strict";
  var C = {}, D2R = Math.PI / 180, EQ = 40075016.686;

  /* ---------- places ---------- */
  function mx(lon) { return (lon + 180) / 360; }
  function my(lat) { var s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * D2R); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }
  C.frame = function (lat0, lon0) {
    var k = EQ * Math.cos(lat0 * D2R), x0 = mx(lon0), y0 = my(lat0);
    return {lat0: lat0, lon0: lon0, k: k,
      toXZ: function (lat, lon) { var d = mx(lon) - x0; d -= Math.round(d); return [d * k, (my(lat) - y0) * k]; },
      toLL: function (x, z) { var X = x0 + x / k, Y = y0 + z / k; X -= Math.floor(X); return [Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) / D2R, X * 360 - 180]; },
      // tile z/x/y -> its square in local metres; x may run past the date line
      tile: function (z, tx, ty) { var n = Math.pow(2, z); return {x: (tx / n - x0) * k, z: (ty / n - y0) * k, s: k / n}; },
      // local metres -> fractional tile numbers (not wrapped)
      toTile: function (x, zz, z) { var n = Math.pow(2, z); return [(x0 + x / k) * n, (y0 + zz / k) * n]; }};
  };

  /* ---------- rings ---------- */
  C.area = function (r) { var a = 0, n = r.length; for (var i = 0; i < n; i += 2) { var j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; };
  C.bbox = function (r) { var b = [Infinity, Infinity, -Infinity, -Infinity]; for (var i = 0; i < r.length; i += 2) { if (r[i] < b[0]) b[0] = r[i]; if (r[i] > b[2]) b[2] = r[i]; if (r[i + 1] < b[1]) b[1] = r[i + 1]; if (r[i + 1] > b[3]) b[3] = r[i + 1]; } return b; };
  C.inside = function (r, x, y) {
    var c = false, n = r.length;
    for (var i = 0, j = n - 2; i < n; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
    return c;
  };
  // cut a ring to the square 0..e (Sutherland-Hodgman); buildings that cross a tile edge are cut there, one half in each tile
  C.clip = function (r, e) {
    var b = C.bbox(r);
    if (b[0] >= 0 && b[1] >= 0 && b[2] <= e && b[3] <= e) return r;
    if (b[2] <= 0 || b[3] <= 0 || b[0] >= e || b[1] >= e) return [];
    for (var side = 0; side < 4 && r.length; side++) {
      var ax = side < 2 ? 0 : 1, lim = side % 2 ? e : 0, up = side % 2, out = [], n = r.length;
      for (var i = 0; i < n; i += 2) {
        var j = (i + 2) % n, a = r[i + ax], c = r[j + ax], ia = up ? a <= lim : a >= lim, ic = up ? c <= lim : c >= lim;
        if (ia) out.push(r[i], r[i + 1]);
        if (ia !== ic) { var t = (lim - a) / (c - a), p = [r[i] + (r[j] - r[i]) * t, r[i + 1] + (r[j + 1] - r[i + 1]) * t]; p[ax] = lim; out.push(p[0], p[1]); }
      }
      r = out;
    }
    return r.length >= 6 ? r : [];
  };
  // vector-tile rings -> polygons [outer, hole, hole...] (outer rings have a positive area with y down)
  C.polys = function (rings) {
    var out = [];
    rings.forEach(function (r) { if (r.length < 6) return; var a = C.area(r); if (a > 0) out.push([r]); else if (a < 0 && out.length) out[out.length - 1].push(r); });
    return out;
  };

  /* ---------- heights: recorded, from floors, or guessed (always marked) ---------- */
  C.FLOOR = 3.2;
  var KIND = {garage: 2.8, garages: 2.8, carport: 2.6, shed: 2.6, hut: 2.8, roof: 4, kiosk: 3, greenhouse: 3, toilets: 3, bungalow: 4.5, static_caravan: 3, houseboat: 4,
    house: 6.5, detached: 6.5, semidetached_house: 7, terrace: 8, residential: 9, farm: 6, barn: 7, apartments: 14, dormitory: 13, hotel: 18, office: 16, commercial: 10,
    retail: 7, supermarket: 7, industrial: 9, warehouse: 9, church: 14, cathedral: 28, mosque: 13, temple: 11, school: 9, university: 13, hospital: 16, stadium: 20, parking: 10};
  C.median = function (a) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
  // p = tile properties, m2 = footprint, near = median known height round here (0 = none) -> {h, how}
  C.height = function (p, m2, near) {
    var h = +p.height || 0;
    if (h > 0) return {h: h, how: "rec"};
    if (+p.num_floors > 0) return {h: p.num_floors * C.FLOOR + (+p.roof_height || 0), how: "floors"};
    var g = KIND[p.class];
    if (!g) {
      g = m2 < 40 ? 3 : m2 < 150 ? 5.5 : m2 < 500 ? 8 : 11;
      if (near && m2 >= 60) g = Math.max(3, Math.min(24, near));
    }
    return {h: g, how: "guess"};
  };

  /* ---------- sun ---------- */
  // declination of the sun on a date (Cooper's formula, within about half a degree)
  C.decl = function (month, day) { var N = Math.floor((new Date(2023, month - 1, day, 12) - new Date(2023, 0, 1, 0)) / 864e5) + 1; return 23.45 * Math.sin(2 * Math.PI * (284 + N) / 365); };
  // hour = sun time (12 = the sun is due south / north) -> {alt, az} in degrees, az clockwise from north
  C.sun = function (lat, decl, hour) {
    var H = (hour - 12) * 15 * D2R, f = lat * D2R, d = decl * D2R;
    var sa = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H), alt = Math.asin(Math.max(-1, Math.min(1, sa)));
    var az = Math.atan2(-Math.cos(d) * Math.sin(H), Math.sin(d) * Math.cos(f) - Math.cos(d) * Math.cos(H) * Math.sin(f));
    return {alt: alt / D2R, az: (az / D2R + 360) % 360};
  };
  // the sun's clock at a longitude right now (without the equation of time: up to 16 minutes off)
  C.sunTime = function (date, lon) { var h = date.getUTCHours() + date.getUTCMinutes() / 60 + lon / 15; return ((h % 24) + 24) % 24; };
  // light for a sun height: colours 0..1 sRGB, strengths, night 0..1 (lit windows)
  var SKY = [
    [-14, [.03, .05, .11], [.08, .11, .20], [.55, .65, .95], .35, .7, 1],
    [-6, [.08, .13, .29], [.30, .27, .38], [.60, .65, .95], .3, .95, 1],
    [-1, [.20, .30, .52], [.86, .55, .40], [1, .55, .30], .6, 1.4, .7],
    [4, [.33, .50, .75], [.98, .77, .56], [1, .70, .42], 2.2, 1.75, .12],
    [14, [.33, .58, .88], [.82, .88, .93], [1, .90, .74], 3.0, 2.0, 0],
    [40, [.25, .52, .87], [.77, .87, .95], [1, .97, .91], 3.3, 2.1, 0]];
  C.light = function (alt) {
    var i = 0; while (i < SKY.length - 1 && alt > SKY[i + 1][0]) i++;
    var a = SKY[i], b = SKY[Math.min(i + 1, SKY.length - 1)], t = b === a ? 0 : Math.max(0, Math.min(1, (alt - a[0]) / (b[0] - a[0])));
    function m(x, y) { return typeof x === "number" ? x + (y - x) * t : x.map(function (v, k) { return v + (y[k] - v) * t; }); }
    return {top: m(a[1], b[1]), hor: m(a[2], b[2]), sun: m(a[3], b[3]), sunI: m(a[4], b[4]), amb: m(a[5], b[5]), night: m(a[6], b[6])};
  };
  C.clock = function (h) { var m = Math.round(h * 60) % 1440; return Math.floor(m / 60) + ":" + ("0" + m % 60).slice(-2); };

  /* ---------- share link ---------- */
  C.MODES = ["orbit", "fly", "walk"];
  function rd(v, d) { return String(+(+v).toFixed(d)); }
  // view = {lat, lon, up: metres above the ground, hd, pitch, mode, hour, md: "12-22"} <-> {at, m, sun}
  C.toLink = function (v) {
    return {at: [rd(v.lat, 6), rd(v.lon, 6), rd(v.up, 1), rd(((v.hd % 360) + 360) % 360, 1), rd(v.pitch, 1)].join(","), m: v.mode, sun: rd(v.hour, 2) + (v.md ? "," + v.md : "")};
  };
  C.fromLink = function (at, m, sun) {
    var a = String(at || "").split(",").map(function (s) { return s.trim() === "" ? NaN : Number(s); });
    if (a.length < 2 || !isFinite(a[0]) || !isFinite(a[1]) || Math.abs(a[0]) > 84.5 || Math.abs(a[1]) > 180) return null;
    var v = {lat: a[0], lon: a[1], mode: C.MODES.indexOf(m) >= 0 ? m : "orbit"};
    v.full = a.length >= 5 && isFinite(a[2]) && isFinite(a[3]) && isFinite(a[4]);
    if (v.full) { v.up = Math.max(1, Math.min(6000, a[2])); v.hd = a[3] >= 0 && a[3] < 360 ? a[3] : ((a[3] % 360) + 360) % 360; v.pitch = Math.max(-89, Math.min(80, a[4])); }
    var s = String(sun || "").split(","), h = parseFloat(s[0]), md = /^(\d{1,2})-(\d{1,2})$/.exec(s[1] || "");
    if (h >= 0 && h <= 24) v.hour = h;
    if (md && +md[1] >= 1 && +md[1] <= 12 && +md[2] >= 1 && +md[2] <= 31) v.md = md[1] + "-" + md[2];
    return v;
  };
  // "49.28, -123.12" typed in the search box
  C.parseLL = function (s) { var m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*$/.exec(s); return m && Math.abs(+m[1]) <= 84.5 && Math.abs(+m[2]) <= 180 ? [+m[1], +m[2]] : null; };

  /* ---------- ground ---------- */
  /* Smoothed ground height from raw samples. Worldwide elevation comes from radar that partly sees roofs, so in cities it is bumpy:
     the lower half of 13 samples within `r` metres is averaged, which drops roofs and keeps hills. */
  C.smooth = function (raw, x, z, r) {
    var a = [raw(x, z)];
    for (var i = 0; i < 12; i++) { var q = i < 6 ? r * 0.5 : r, t = i * Math.PI / 3 + (i < 6 ? 0 : Math.PI / 6); a.push(raw(x + q * Math.cos(t), z + q * Math.sin(t))); }
    a.sort(function (p, q2) { return p - q2; });
    var s = 0; for (i = 0; i < 7; i++) s += a[i];
    return s / 7;
  };

  /* ---------- walking: a circle against walls ---------- */
  // walls = [x1, z1, x2, z2, ...]; returns the point pushed out so that it stays r away from every wall
  C.push = function (x, z, r, walls) {
    for (var pass = 0; pass < 3; pass++) {
      var moved = false;
      for (var i = 0; i < walls.length; i += 4) {
        var ax = walls[i], az = walls[i + 1], dx = walls[i + 2] - ax, dz = walls[i + 3] - az, l = dx * dx + dz * dz;
        var t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.hypot(ex, ez);
        if (d < r && d > 1e-6) { x += ex / d * (r - d); z += ez / d * (r - d); moved = true; }
      }
      if (!moved) break;
    }
    return [x, z];
  };
  // nearest point on a polyline [x,z,x,z...] -> [dist, x, z, heading]
  C.nearest = function (l, x, z) {
    var b = [Infinity, 0, 0, 0];
    for (var i = 0; i + 3 < l.length; i += 2) {
      var dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], q = dx * dx + dz * dz, t = q ? Math.max(0, Math.min(1, ((x - l[i]) * dx + (z - l[i + 1]) * dz) / q)) : 0;
      var px = l[i] + dx * t, pz = l[i + 1] + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < b[0]) b = [d, px, pz, (Math.atan2(dx, -dz) / D2R + 360) % 360];
    }
    return b;
  };

  C.rng = function (a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  C.hash = function (s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------- building meshes ---------- */
  function hex(c) { var m = /^#?([0-9a-f]{6})$/i.exec(c || ""), s = /^#?([0-9a-f]{3})$/i.exec(c || ""); if (s) m = [0, s[1].replace(/./g, "$&$&")]; if (!m) return null; var n = parseInt(m[1], 16); return [n >> 16, n >> 8 & 255, n & 255]; }
  C.hex = hex;
  var LIN = []; for (var li = 0; li < 256; li++) { var lc = li / 255; LIN.push(Math.round((lc <= 0.04045 ? lc / 12.92 : Math.pow((lc + 0.055) / 1.055, 2.4)) * 255)); }
  var LOWC = ["#d8c7ae", "#c9b49a", "#cf9f82", "#e4dccd", "#bfae9b", "#d9d2c6", "#b98f77", "#cfc4b4"].map(hex), MIDC = ["#cbbfae", "#bfb9b0", "#c7ab90", "#dcd6cb", "#a99f94", "#b7a698"].map(hex), HIGHC = ["#8fa3b3", "#a8b4bd", "#7f8f9e", "#b9bdbf", "#9aa9a9", "#c2bcb2"].map(hex);
  C.H_COL = ["#cfc4b6", "#e0b27e", "#f08a62", "#d0578a", "#8d5fd0"]; C.H_EDGES = [6, 12, 24, 50];
  C.HOW_COL = {rec: "#4c9f70", floors: "#7fb7e6", guess: "#e8a33d"};
  C.wallColour = function (b, mode) {
    if (mode === "how") return hex(C.HOW_COL[b.how]);
    if (mode === "height") { var i = 0; while (i < 4 && b.h >= C.H_EDGES[i]) i++; return hex(C.H_COL[i]); }
    if (b.fc) return b.fc;
    var set = b.h > 45 ? HIGHC : b.h > 15 ? MIDC : LOWC, c = set[b.seed % set.length], j = ((b.seed >>> 8) % 21) - 10;
    return [c[0] + j, c[1] + j, c[2] + j];
  };
  C.roofColour = function (b, mode, w) {
    if (mode !== "real") return w.map(function (v) { return Math.min(255, v + 14); });
    if (b.rc) return b.rc;
    if (b.h <= 12 && b.m2 < 400) return [[158, 98, 78], [128, 118, 110], [146, 134, 122], [112, 108, 108]][(b.seed >>> 4) % 4];
    var g = 150 + (b.seed >>> 5) % 46; return [g, g - 2, g - 6];
  };
  function Mesh() { this.p = []; this.n = []; this.c = []; this.w = []; this.i = []; this.nv = 0; }
  Mesh.prototype.v = function (x, y, z, nx, ny, nz, c, u, v, k) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127); this.c.push(c[0], c[1], c[2]); this.w.push(u, v, k); return this.nv++; };
  // one triangle with its own flat normal, turned to face up / outwards from (cx, cz)
  Mesh.prototype.tri = function (a, b, c, col, out) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    var flip = out ? nx * out[0] + nz * out[1] < 0 : ny < 0; if (flip) { var t = b; b = c; c = t; l = -l; }
    nx /= l; ny /= l; nz /= l;
    this.i.push(this.v(a[0], a[1], a[2], nx, ny, nz, col, 0, 0, -1), this.v(b[0], b[1], b[2], nx, ny, nz, col, 0, 0, -1), this.v(c[0], c[1], c[2], nx, ny, nz, col, 0, 0, -1));
  };
  function lin(c) { return c.map(function (v) { return LIN[Math.max(0, Math.min(255, Math.round(v)))]; }); }
  /* list of {poly: [outer, holes...] in local metres, edge: tile square or null, h, min, y (ground), rs, rh, ...} -> typed arrays.
     triangulate(poly) -> index triples over the concatenated points. */
  C.mesh = function (list, mode, triangulate) {
    var M = new Mesh(), walls = [], start = [];   // start[i] = first index of building i (to find a clicked one)
    list.forEach(function (b) {
      start.push(M.i.length);
      var wc = C.wallColour(b, mode), col = lin(wc), rc = lin(C.roofColour(b, mode, wc)), y0 = b.y + b.min, top = b.y + b.h, o = b.poly[0], nO = o.length / 2;
      var shape = b.poly.length === 1 && !b.cut ? b.rs : "", rh = 0;
      if (/^(pyramidal|conical|cone|dome|onion|hipped|gabled)$/.test(shape || "") && (nO === 4 || !/hipped|gabled/.test(shape))) {
        rh = b.rh > 0 ? b.rh : Math.min((b.h - b.min) * 0.35, Math.sqrt(b.m2) * (shape === "dome" || shape === "onion" ? 0.5 : 0.35));
        rh = Math.min(rh, b.h - b.min);
      } else shape = "";
      var wt = top - rh, bot = b.min > 0.5 ? y0 : y0 - 2, hh = wt - y0, glass = b.h > 45 ? 2 : 0, k = glass + (b.seed % 997) / 1000 * 0.98;
      var floors = hh > 2.2 && !b.plain ? Math.max(1, Math.round(hh / 3.3)) : 0, below = floors ? (bot - y0) * floors / hh : 0;
      if (hh > 0.05) b.poly.forEach(function (r, ri) {
        var a = C.area(r); if ((a > 0) !== (ri === 0)) { var q = []; for (var s = r.length - 2; s >= 0; s -= 2) q.push(r[s], r[s + 1]); r = q; b.poly[ri] = q; }
        for (var i = 0; i < r.length; i += 2) {
          var j = (i + 2) % r.length, x1 = r[i], z1 = r[i + 1], x2 = r[j], z2 = r[j + 1], dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
          if (len < 0.02 || (b.edge && onEdge(b.edge, x1, z1, x2, z2))) continue;
          var nx = dz / len, nz = -dx / len, cols = len > 2 && floors ? Math.max(1, Math.round(len / 3)) : 0, fl = cols ? floors : 0, bl = cols ? below : 0;
          var A = M.v(x1, bot, z1, nx, 0, nz, col, 0, bl, k), B = M.v(x2, bot, z2, nx, 0, nz, col, cols, bl, k), D = M.v(x2, wt, z2, nx, 0, nz, col, cols, fl, k), E = M.v(x1, wt, z1, nx, 0, nz, col, 0, fl, k);
          M.i.push(B, A, E, B, E, D);
          walls.push(x1, z1, x2, z2, y0, top);
        }
      });
      o = b.poly[0];
      if (!shape) {
        var flat = b.poly.length === 1 ? o : [].concat.apply([], b.poly), base = M.nv, T = triangulate(b.poly);
        for (var i2 = 0; i2 < flat.length; i2 += 2) M.v(flat[i2], top, flat[i2 + 1], 0, 1, 0, rc, 0, 0, -1);
        var up = [];
        T.forEach(function (t) { var a = t[0] * 2, c = t[1] * 2, d = t[2] * 2, s = (flat[c] - flat[a]) * (flat[d + 1] - flat[a + 1]) - (flat[d] - flat[a]) * (flat[c + 1] - flat[a + 1]); if (s > 0) up.push(t[0], t[2], t[1]); else up.push(t[0], t[1], t[2]); });
        for (i2 = 0; i2 < up.length; i2++) M.i.push(base + up[i2]);
        if (b.min > 2) { var b2 = M.nv; for (i2 = 0; i2 < flat.length; i2 += 2) M.v(flat[i2], y0, flat[i2 + 1], 0, -1, 0, col, 0, 0, -1); for (i2 = 0; i2 < up.length; i2 += 3) M.i.push(b2 + up[i2], b2 + up[i2 + 2], b2 + up[i2 + 1]); }
      } else if (shape === "gabled" || shape === "hipped") {
        var P = [0, 2, 4, 6].map(function (q) { return [o[q], o[q + 1]]; });
        if (Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) > Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1])) P.push(P.shift());   // P0-P1 and P2-P3 are the short ends
        var m1 = [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2], m2 = [(P[2][0] + P[3][0]) / 2, (P[2][1] + P[3][1]) / 2], rl = Math.hypot(m2[0] - m1[0], m2[1] - m1[1]) || 1, ins = shape === "hipped" ? Math.min(0.45, Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / 2 / rl) : 0;
        var r1 = [m1[0] + (m2[0] - m1[0]) * ins, top, m1[1] + (m2[1] - m1[1]) * ins], r2 = [m2[0] + (m1[0] - m2[0]) * ins, top, m2[1] + (m1[1] - m2[1]) * ins];
        var V = P.map(function (p) { return [p[0], wt, p[1]]; }), away = [m1[0] - m2[0], m1[1] - m2[1]], endc = ins ? rc : col;
        M.tri(V[1], V[2], r2, rc); M.tri(V[1], r2, r1, rc); M.tri(V[3], V[0], r1, rc); M.tri(V[3], r1, r2, rc);
        M.tri(V[0], V[1], r1, endc, away); M.tri(V[2], V[3], r2, endc, [-away[0], -away[1]]);
      } else {
        // pyramid, cone, dome: rings shrinking to the middle
        var cx = 0, cz = 0, st = shape === "dome" || shape === "onion" ? 4 : 1; for (i2 = 0; i2 < o.length; i2 += 2) { cx += o[i2]; cz += o[i2 + 1]; } cx /= nO; cz /= nO;
        for (var s2 = 0; s2 < st; s2++) {
          var f0 = st === 1 ? 1 : Math.cos(s2 / st * Math.PI / 2), f1 = st === 1 ? 0 : Math.cos((s2 + 1) / st * Math.PI / 2), h0 = st === 1 ? 0 : Math.sin(s2 / st * Math.PI / 2), h1 = st === 1 ? 1 : Math.sin((s2 + 1) / st * Math.PI / 2);
          if (f1 < 1e-6) f1 = 0;
          for (i2 = 0; i2 < o.length; i2 += 2) {
            var j2 = (i2 + 2) % o.length, ax = o[i2] - cx, az = o[i2 + 1] - cz, bx = o[j2] - cx, bz = o[j2 + 1] - cz, od = [ax + bx, az + bz];
            var a0 = [cx + ax * f0, wt + rh * h0, cz + az * f0], b0 = [cx + bx * f0, wt + rh * h0, cz + bz * f0], a1 = [cx + ax * f1, wt + rh * h1, cz + az * f1], b1 = [cx + bx * f1, wt + rh * h1, cz + bz * f1];
            M.tri(a0, b0, b1, rc, od); if (f1) M.tri(a0, b1, a1, rc, od);
          }
        }
      }
    });
    return {pos: new Float32Array(M.p), nor: new Int8Array(M.n), col: new Uint8Array(M.c), win: new Float32Array(M.w), idx: M.nv > 65535 ? new Uint32Array(M.i) : new Uint16Array(M.i), nv: M.nv, start: start, walls: new Float32Array(walls)};
  };
  function onEdge(e, x1, z1, x2, z2) {
    var t = 0.01;
    return (Math.abs(x1 - e.x) < t && Math.abs(x2 - e.x) < t) || (Math.abs(x1 - e.x - e.s) < t && Math.abs(x2 - e.x - e.s) < t) || (Math.abs(z1 - e.z) < t && Math.abs(z2 - e.z) < t) || (Math.abs(z1 - e.z - e.s) < t && Math.abs(z2 - e.z - e.s) < t);
  }

  /* ---------- tile layers -> building records ---------- */
  // no office windows on churches, monuments, sheds, canopies
  var PLAIN = /^(church|cathedral|chapel|mosque|temple|synagogue|shrine|monastery|roof|shelter|carport|greenhouse|garage|garages|shed|hut|barn|silo|storage_tank|bunker|toilets|stadium|grandstand|bridge_structure|transformer_tower|tower|monument)$/;
  function soft(v) { return 58 + v * 0.75; }   // a recorded pure black or white would look like a hole
  // layers = {building, building_part} (Overture) or {building} (OpenFreeMap); T = the tile's square in local metres
  C.buildings = function (layers, T, osm) {
    var out = [], known = [], G = 4, cell = {}, host = {};
    if (layers.building && layers.building_part) layers.building.feats.forEach(function (f) { if (f.p.has_parts && f.p.id) host[f.p.id] = f.p; });   // a part takes its name and kind from its building
    function one(L, part) {
      if (!L) return; var sc = T.s / L.extent;
      L.feats.forEach(function (f) {
        var p = f.p; if (f.type !== 3 || p.is_underground || p.hide_3d || (!part && p.has_parts)) return;
        var own = part && host[p.building_id] || p, kind = own.class || "", canopy = !part && /^(roof|shelter|carport)$/.test(kind);
        C.polys(f.rings).forEach(function (pg) {
          var full = pg[0], bb = C.bbox(full), cut = bb[0] < 0 || bb[1] < 0 || bb[2] > L.extent || bb[3] > L.extent, m2 = Math.abs(C.area(full)) * sc * sc;
          if (m2 < 1.5) return;
          if (cut) pg = pg.map(function (r) { return C.clip(r, L.extent); });
          if (!pg[0].length) return;
          pg = pg.filter(function (r) { return r.length >= 6; }).map(function (r) { var o = new Array(r.length); for (var i = 0; i < r.length; i += 2) { o[i] = T.x + r[i] * sc; o[i + 1] = T.z + r[i + 1] * sc; } return o; });
          var b = C.bbox(pg[0]), min = +(p.min_height || p.render_min_height) || (part && p.min_floor > 0 ? p.min_floor * C.FLOOR : 0);
          var rec = {poly: pg, cut: cut, edge: cut ? T : null, bb: b, cx: (b[0] + b[2]) / 2, cz: (b[1] + b[3]) / 2, m2: m2, min: min, p: p, rs: p.roof_shape, rh: +p.roof_height || 0, seed: C.hash(p.building_id || p.id || Math.round(m2 * 10) + "/" + (p.render_height || 0)), fc: hex(p.facade_color || p.colour), rc: hex(p.roof_color),
            canopy: canopy, plain: canopy || /^(entertainment|religious)$/.test(own.subtype || "") || PLAIN.test(kind), name: own["@name"] || "", floors: +p.num_floors || 0, cls: kind};
          if (rec.fc) rec.fc = rec.fc.map(soft); if (rec.rc) rec.rc = rec.rc.map(soft);
          // OpenFreeMap writes 5 m when nothing is recorded, so there a plain 5 counts as a guess
          if (osm) { rec.h = +p.render_height || 5; rec.how = rec.h === 5 ? "guess" : "rec"; }
          else if (+p.height > 0 || p.num_floors > 0) { known.push(rec); }
          out.push(rec);
        });
      });
    }
    one(layers.building, false); one(layers.building_part, true);
    if (!osm) {
      var all = [];
      known.forEach(function (r) { if (r.m2 < 60) return; var h = +r.p.height || r.p.num_floors * C.FLOOR; all.push(h); var k = Math.floor((r.cx - T.x) / T.s * G) + "," + Math.floor((r.cz - T.z) / T.s * G); (cell[k] = cell[k] || []).push(h); });
      var med = all.length >= 12 ? C.median(all) : 0;
      out.forEach(function (r) {
        var c = cell[Math.floor((r.cx - T.x) / T.s * G) + "," + Math.floor((r.cz - T.z) / T.s * G)], g = C.height(r.p, r.m2, c && c.length >= 6 ? C.median(c) : med);
        r.h = g.h; r.how = g.how;
      });
    }
    out.forEach(function (r) { if (r.h <= r.min) r.h = r.min + 1; if (r.canopy && !r.min) r.min = Math.max(0, r.h - 0.5); r.p = null; });
    return out;
  };

  /* ---------- elevation tiles: a small PNG reader ----------
     The numbers are read from the file itself, not through a canvas: Brave slightly changes canvas pixels on purpose, and one
     changed red value would be a 256 m spike. 8-bit RGB / RGBA, not interlaced. */
  C.pngParts = function (buf) {
    var u = new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), p = 8, o = {idat: []};
    if (u[0] !== 137 || u[1] !== 80) throw new Error("not a PNG");
    while (p + 8 <= u.length) {
      var len = dv.getUint32(p), t = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
      if (t === "IHDR") { o.w = dv.getUint32(p + 8); o.h = dv.getUint32(p + 12); o.bpp = u[p + 17] === 6 ? 4 : u[p + 17] === 2 ? 3 : 0; if (!o.bpp || u[p + 16] !== 8 || u[p + 20]) throw new Error("PNG kind not supported"); }
      else if (t === "IDAT") o.idat.push(u.subarray(p + 8, p + 8 + len));
      else if (t === "IEND") break;
      p += 12 + len;
    }
    return o;
  };
  // unzipped picture data -> metres
  C.pngMetres = function (o, d) {
    var w = o.w, h = o.h, b = o.bpp, st = w * b, out = new Float32Array(w * h), prev = new Uint8Array(st), cur = new Uint8Array(st), p = 0;
    for (var y = 0; y < h; y++) {
      var f = d[p++];
      for (var i = 0; i < st; i++) {
        var a = i >= b ? cur[i - b] : 0, up = prev[i], c = i >= b ? prev[i - b] : 0, v = d[p++];
        if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
        else if (f === 4) { var q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
        cur[i] = v & 255;
      }
      for (var x = 0; x < w; x++) out[y * w + x] = cur[x * b] * 256 + cur[x * b + 1] + cur[x * b + 2] / 256 - 32768;
      var tmp = prev; prev = cur; cur = tmp;
    }
    return out;
  };

  /* ---------- pieces of a tile to show round a point, nearest first ---------- */
  // -> [{k, z14 tile x, y, cell i, j, x, z, s, d}] for squares (tile / n) closer than R
  C.pieces = function (F, x, z, R, n) {
    var a = F.toTile(x - R, z - R, 14), b = F.toTile(x + R, z + R, 14), out = [], s = F.k / 16384 / n;
    for (var X = Math.floor(a[0] * n); X <= Math.floor(b[0] * n); X++) for (var Y = Math.max(0, Math.floor(a[1] * n)); Y <= Math.min(16384 * n - 1, Math.floor(b[1] * n)); Y++) {
      var tx = Math.floor(X / n), ty = Math.floor(Y / n), T = F.tile(14, tx, ty), px = T.x + (X - tx * n) * s, pz = T.z + (Y - ty * n) * s;
      var d = Math.hypot(Math.max(px - x, 0, x - px - s), Math.max(pz - z, 0, z - pz - s));
      if (d <= R) out.push({k: X + "/" + Y, tx: tx, ty: ty, i: X - tx * n, j: Y - ty * n, x: px, z: pz, s: s, d: d});
    }
    return out.sort(function (p, q) { return p.d - q.d; });
  };

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  else root.MESCity = C;
})(this);

/* MES Maps, 3D city tab (2026-12-22): any place on Earth in 3D from open map tiles. three.js 0.170 (MIT) loaded on first use.
   Pure parts: city-lib.js (MESCity). Tile readers: buildings.js (MESBld). Started by app.js: window.MESMapCity(api).
   Data: OpenFreeMap tiles (streets, water, parks, spare buildings), Overture Maps (buildings with recorded heights, single trees),
   AWS Terrain Tiles (ground height), Photon by komoot (place search). All keyless and free to use on a page with ads. */
window.MESMapCity = function (api) {
  "use strict";
  var C = window.MESCity, B = window.MESBld, $ = api.$, esc = api.esc, box = $("mpc"), root = $("mp");
  var D2R = Math.PI / 180, KEY = "mes-maps:city", N8 = 8, GRID = 10;
  var T3 = null, renderer = null, scene, cam, sunL, hemi, sky, farPlane, bMat, tMat, treeGeo, cv = null;
  var coarse = !!(window.matchMedia && matchMedia("(pointer:coarse)").matches), small = coarse || Math.min(screen.width, screen.height) < 600;
  var Q = {   // R = metres loaded round you, dpr = sharpest pixels, tex = ground picture sizes (near, middle, far), sh = shadow map
    low: {R: 650, dpr: 1.25, tex: [512, 256, 128], sh: 1024, tiles: 8, ms: 7}, mid: {R: 1000, dpr: 1.6, tex: [1024, 512, 128], sh: 1536, tiles: 14, ms: 8},
    high: {R: 1800, dpr: 2, tex: [1024, 512, 256], sh: 2048, tiles: 30, ms: 10}, max: {R: 3000, dpr: 2, tex: [2048, 512, 256], sh: 4096, tiles: 60, ms: 12}};
  var O = {q: small ? "mid" : "high", col: "real", shadow: true, terrain: true, trees: !small, names: true, hour: 13.5, last: null, bare: false};
  try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in O) O[k] = sv[k]; if (!Q[O.q]) O.q = "mid"; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(O)); } catch (e) {} }
  // name, latitude, longitude of the point looked at, heading, distance
  var CITIES = [["New York", 40.7075, -74.0113, 28, 1100], ["Paris", 48.8584, 2.2945, 318, 620], ["London", 51.5138, -0.0817, 330, 900], ["Vancouver", 49.2855, -123.1175, 215, 900],
    ["Chicago", 41.8819, -87.6278, 250, 1100], ["Toronto", 43.6455, -79.3815, 330, 1000], ["Dubai", 25.1972, 55.2744, 330, 1100], ["Hong Kong", 22.2822, 114.1588, 195, 1000],
    ["Tokyo", 35.6897, 139.6922, 290, 900], ["Singapore", 1.2835, 103.8520, 280, 900], ["Sydney", -33.8640, 151.2090, 195, 1000], ["Rome", 41.8902, 12.4922, 120, 420],
    ["Barcelona", 41.4036, 2.1744, 315, 520], ["Berlin", 52.5208, 13.4094, 60, 600], ["Mexico City", 19.4339, -99.1406, 60, 700], ["Rio de Janeiro", -22.9068, -43.1780, 200, 900],
    ["São Paulo", -23.5614, -46.6559, 320, 900], ["Lagos", 6.4535, 3.3925, 20, 800], ["Cape Town", -33.9211, 18.4231, 200, 900], ["Sofia", 42.6977, 23.3219, 200, 800]];

  /* ---------------- state ---------------- */
  var F = null, on = false, ready = false, gen = 0;       // gen = which place the loaded pieces belong to
  var P = {x: 0, y: 200, z: 0, hd: 0, pitch: -20}, mode = "orbit", tgt = {x: 0, y: 0, z: 0, d: 600};
  var tiles = new Map(), elev = new Map(), trees = new Map(), pcs = new Map(), list = [], lastList = null, inflight = 0, seaClamp = true, e0 = 0;
  var hMemo = new Map(), dirty = true, raf = 0, lastT = 0, keys = {}, joy = [0, 0], lift = 0, fly = null, dayPlay = false, wantWalk = false;
  var date = new Date(), md = [date.getMonth() + 1, date.getDate()], place = "", W = 800, H = 500, dprCut = 1, slow = [], errBld = "", errBase = "", shadowAt = null, vel = [0, 0, 0];
  function q() { return Q[O.q]; }

  /* ---------------- small helpers ---------------- */
  function len(m) { return api.unit() === "km" ? (m < 10 ? m.toFixed(1) : m < 1000 ? Math.round(m) : (m / 1000).toFixed(1) + " k") + (m < 1000 ? " m" : "m") : Math.round(m * 3.28084).toLocaleString("en-US") + " ft"; }
  function fwd() { var h = P.hd * D2R, p = P.pitch * D2R; return [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)]; }
  function wake() { dirty = true; if (on && !raf) raf = requestAnimationFrame(tick); }
  function say(t) { var e = $("mpc-load"); if (e.textContent !== t) e.textContent = t; e.hidden = !t; }
  function lin(c) { return new T3.Color().setRGB(c[0], c[1], c[2], T3.SRGBColorSpace); }

  /* ---------------- three.js scene ---------------- */
  function loadThree() {
    if (T3) return Promise.resolve();
    say("Loading the 3D engine…");
    return import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js").catch(function () { return import("https://unpkg.com/three@0.170.0/build/three.module.min.js"); }).then(function (m) { T3 = m; initScene(); });
  }
  var uni = {uNight: {value: 0}, uWin: {value: 1}};
  function initScene() {
    cv = $("mpc-cv");
    renderer = new T3.WebGLRenderer({canvas: cv, antialias: true, powerPreference: "high-performance"});
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    scene = new T3.Scene(); scene.fog = new T3.Fog(0xffffff, 100, 2000);
    cam = new T3.PerspectiveCamera(60, 1.6, 0.5, 9000); cam.rotation.order = "YXZ";
    hemi = new T3.HemisphereLight(0xffffff, 0xb8b0a0, 1.6); scene.add(hemi);
    sunL = new T3.DirectionalLight(0xffffff, 3); scene.add(sunL); scene.add(sunL.target);
    sunL.shadow.bias = -0.0006; sunL.shadow.normalBias = 0.6;
    sky = new T3.Mesh(new T3.SphereGeometry(1, 32, 16), new T3.ShaderMaterial({side: T3.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {top: {value: new T3.Vector3()}, hor: {value: new T3.Vector3()}, sun: {value: new T3.Vector3()}, sc: {value: new T3.Vector3()}, day: {value: 1}},
      vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec3 d; uniform vec3 top, hor, sun, sc; uniform float day; void main(){ vec3 v = normalize(d); float h = max(v.y, 0.0); vec3 c = mix(hor, top, pow(smoothstep(0.0, 0.75, h), 0.6)); float s = max(dot(v, sun), 0.0); c += sc * (pow(s, 1200.0) * 1.2 + pow(s, 24.0) * 0.16) * day; gl_FragColor = vec4(c, 1.0); }"}));
    sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
    farPlane = new T3.Mesh(new T3.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new T3.MeshLambertMaterial({color: 0xcfcabd})); scene.add(farPlane);
    // walls: windows are drawn by the shader from (columns, floors) along each wall, so they cost no memory
    bMat = new T3.MeshLambertMaterial({vertexColors: true});
    bMat.onBeforeCompile = function (s) {
      s.uniforms.uNight = uni.uNight; s.uniforms.uWin = uni.uWin;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 win; varying vec3 vWin;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWin = win;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWin; uniform float uNight, uWin; float mesH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n vec3 mesGlow = vec3(0.0); if (vWin.z > -0.5 && uWin > 0.5) { vec2 g = vWin.xy, c = fract(g), w = fwidth(g); float hi = step(1.9, vWin.z); vec2 lo2 = mix(vec2(0.24, 0.26), vec2(0.07, 0.14), hi), up2 = mix(vec2(0.76, 0.80), vec2(0.93, 0.92), hi);" +
          " vec2 e = max(w, vec2(0.015)); vec2 m2 = smoothstep(lo2 - e, lo2 + e, c) * (1.0 - smoothstep(up2 - e, up2 + e, c)); float near = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y)); float area = (up2.x - lo2.x) * (up2.y - lo2.y);" +
          " float on = step(0.0, g.y) * mix(area, m2.x * m2.y, near); vec3 glass = mix(vec3(0.06, 0.085, 0.11), vec3(0.10, 0.17, 0.24), hi); diffuseColor.rgb = mix(diffuseColor.rgb, glass, on * 0.8);" +
          " float lit = step(0.62, mesH(floor(g) + floor(vWin.z * 977.0))); mesGlow = vec3(1.0, 0.72, 0.38) * on * mix(0.38, lit, near) * uNight; }")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += mesGlow * 0.8;");
    };
    tMat = new T3.MeshLambertMaterial({vertexColors: true});
    treeGeo = (function () {
      var a = new T3.CylinderGeometry(0.028, 0.04, 0.4, 5, 1, true).translate(0, 0.2, 0).toNonIndexed(), b = new T3.IcosahedronGeometry(0.34, 1).scale(1, 1.1, 1).translate(0, 0.63, 0);
      var g = new T3.BufferGeometry(), n = a.attributes.position.count + b.attributes.position.count, col = new Float32Array(n * 3);
      ["position", "normal"].forEach(function (k) { var A = new Float32Array(n * 3); A.set(a.attributes[k].array); A.set(b.attributes[k].array, a.attributes.position.count * 3); g.setAttribute(k, new T3.BufferAttribute(A, 3)); });
      for (var i = 0; i < n; i++) { var t = i < a.attributes.position.count ? [0.12, 0.07, 0.04] : [1, 1, 1]; col.set(t, i * 3); }
      g.setAttribute("color", new T3.BufferAttribute(col, 3)); return g;
    })();
    cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); say("The graphics card was reset. Press a city or Go to load the place again."); });
    cv.addEventListener("webglcontextrestored", function () { say(""); drop(); relist(true); });
  }

  /* ---------------- light ---------------- */
  function light() {
    if (!T3 || !F) return;
    var s = C.sun(F.lat0, C.decl(md[0], md[1]), O.hour), L = C.light(s.alt), a = s.alt * D2R, z = s.az * D2R;
    var dir = [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)];
    light.dir = dir.slice(); if (dir[1] < 0.12) { dir[1] = 0.12 + Math.max(0, -dir[1]) * 0.6; }   // never lights from below
    var l = Math.hypot(dir[0], dir[1], dir[2]); light.v = dir.map(function (v) { return v / l; });
    sunL.color.copy(lin(L.sun)); sunL.intensity = L.sunI; hemi.intensity = L.amb;
    hemi.color.copy(lin([0.6 + L.top[0] * 0.4, 0.68 + L.top[1] * 0.32, 0.8 + L.top[2] * 0.2])); hemi.groundColor.copy(lin([0.62, 0.58, 0.52]));
    scene.fog.color.copy(lin(L.hor)); uni.uNight.value = L.night;
    var u = sky.material.uniforms; u.top.value.fromArray(L.top); u.hor.value.fromArray(L.hor); u.sun.value.fromArray(light.dir); u.sc.value.fromArray(L.sun); u.day.value = s.alt > -4 ? 1 : 0;
    sunL.castShadow = O.shadow && s.alt > 0.5; shadowAt = null;
    $("mpc-hour").value = O.hour; $("mpc-hourv").textContent = (s.alt > 0 ? "☀️ " : "🌙 ") + C.clock(O.hour); $("mpc-hour").setAttribute("aria-valuetext", C.clock(O.hour) + ", sun " + Math.round(s.alt) + "° high");
    wake();
  }
  function shadows() {
    if (!sunL.castShadow) { if (shadowAt !== "off") { shadowAt = "off"; renderer.shadowMap.needsUpdate = true; } return; }
    var up = P.y - ground(P.x, P.z), r = Math.max(130, Math.min(q().R * 0.6, mode === "orbit" ? tgt.d * 1.1 : up * 2.2 + 130)), f = fwd(), m = Math.hypot(f[0], f[2]) || 1;
    var ah = mode === "orbit" ? null : r * 0.55, x = ah == null ? tgt.x : P.x + f[0] / m * ah, z = ah == null ? tgt.z : P.z + f[2] / m * ah;
    if (shadowAt && shadowAt !== "off" && Math.hypot(shadowAt[0] - x, shadowAt[1] - z) < r * 0.14 && Math.abs(shadowAt[2] - r) < r * 0.2 && !shadowAt[3]) return;
    shadowAt = [x, z, r, 0];
    var y = ground(x, z), s = sunL.shadow, c = s.camera, sz = q().sh, d = 1400;
    if (s.mapSize.x !== sz) { s.mapSize.set(sz, sz); if (s.map) { s.map.dispose(); s.map = null; } }
    sunL.target.position.set(x, y, z); sunL.position.set(x + light.v[0] * d, y + light.v[1] * d, z + light.v[2] * d); sunL.target.updateMatrixWorld();
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = d * 2; c.updateProjectionMatrix();
    s.normalBias = Math.max(0.15, r / sz * 1.6);
    renderer.shadowMap.needsUpdate = true;
  }

  /* ---------------- ground height ---------------- */
  function rawH(x, z) {
    var t = F.toTile(x, z, 12), n = 4096, fx = t[0] * 256 - 0.5, fy = t[1] * 256 - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
    function g(i, j) { var tx = ((Math.floor(i / 256) % n) + n) % n, ty = Math.floor(j / 256), e = elev.get(tx + "/" + ty); if (!e || !e.h) return e0; var v = e.h[(j - ty * 256) * 256 + (((i % 256) + 256) % 256)]; return seaClamp && v < 0 ? 0 : v; }
    return (g(ix, iy) * (1 - ax) + g(ix + 1, iy) * ax) * (1 - ay) + (g(ix, iy + 1) * (1 - ax) + g(ix + 1, iy + 1) * ax) * ay;
  }
  // height of one crossing of the ground net (the same net the ground picture is stretched over)
  function node(i, j) {
    var k = i * 2097152 + j, v = hMemo.get(k);
    if (v === undefined) { var T = F.tile(14, i / (N8 * GRID), j / (N8 * GRID)); v = C.smooth(rawH, T.x, T.z, 70) - e0; if (hMemo.size > 250000) hMemo.clear(); hMemo.set(k, v); }
    return v;
  }
  function ground(x, z) {
    if (!O.terrain || !F) return 0;
    var t = F.toTile(x, z, 14), n = N8 * GRID, a = t[0] * n, b = t[1] * n, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
    return (node(i, j) * (1 - u) + node(i + 1, j) * u) * (1 - v) + (node(i, j + 1) * (1 - u) + node(i + 1, j + 1) * u) * v;
  }
  function elevTile(tx, ty) {
    var n = 4096; tx = ((tx % n) + n) % n; var k = tx + "/" + ty, e = elev.get(k);
    if (e) return e;
    e = {st: "load"}; elev.set(k, e);
    e.p = fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/" + tx + "/" + ty + ".png").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }).then(function (b) {
      var o = C.pngParts(b);
      return new Response(new Blob(o.idat).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then(function (d) { e.h = C.pngMetres(o, new Uint8Array(d)); e.st = "ok"; });
    }).catch(function () { e.st = "err"; }).then(function () { wake(); });
    return e;
  }
  // true once every elevation tile under a square (plus a margin) has arrived or failed
  function elevReady(x, z, s) {
    if (!O.terrain) return true;
    var a = F.toTile(x - 110, z - 110, 12), b = F.toTile(x + s + 110, z + s + 110, 12), okk = true;
    for (var i = Math.floor(a[0]); i <= Math.floor(b[0]); i++) for (var j = Math.floor(a[1]); j <= Math.floor(b[1]); j++) if (elevTile(i, j).st === "load") okk = false;
    return okk;
  }

  /* ---------------- map tiles ---------------- */
  var ofmP = null, ovtB = null, ovtT = null;
  function ofm() { if (!ofmP) { ofmP = fetch(B.OFM).then(function (r) { return r.json(); }).then(function (t) { return t.tiles[0]; }); ofmP.catch(function () { ofmP = null; }); } return ofmP; }
  function ovt(which) {
    if (which === "b") { if (!ovtB) { ovtB = B.release().then(function (r) { return B.pmtiles(B.OVT_URL(r)); }); ovtB.catch(function () { ovtB = null; }); } return ovtB; }
    if (!ovtT) { ovtT = B.release().then(function (r) { return B.pmtiles(B.OVT_URL(r).replace("buildings.pmtiles", "base.pmtiles")); }); ovtT.catch(function () { ovtT = null; }); } return ovtT;
  }
  var WANT = {water: ["class"], waterway: ["class"], landcover: ["class", "subclass"], landuse: ["class"], park: ["class"], aeroway: ["class"], transportation: ["class", "subclass", "brunnel", "oneway"], transportation_name: ["name", "class"], building: ["render_height", "render_min_height", "hide_3d", "colour"]};
  var OWANT = {building: ["id", "height", "num_floors", "has_parts", "is_underground", "class", "subtype", "min_height", "roof_shape", "roof_height", "roof_color", "facade_color", "@name"],
    building_part: ["building_id", "height", "num_floors", "is_underground", "min_height", "min_floor", "roof_shape", "roof_height", "roof_color", "facade_color", "@name"]};
  function wrapX(x, n) { return ((x % n) + n) % n; }
  function tile(tx, ty) {
    var k = tx + "/" + ty, t = tiles.get(k);
    if (t) { tiles.delete(k); tiles.set(k, t); if ((t.base === "err") && Date.now() - t.at > 12000) startTile(t); return t; }
    if (inflight >= 4) return null;
    t = {tx: tx, ty: ty, T: F.tile(14, tx, ty), base: "load", bld: "load", at: 0};
    tiles.set(k, t); startTile(t); return t;
  }
  function startTile(t) {
    var g = gen, x = wrapX(t.tx, 16384); t.at = Date.now(); t.base = "load"; inflight++;
    var base = ofm().then(function (tpl) { return fetch(tpl.replace("{z}", 14).replace("{x}", x).replace("{y}", t.ty)); }).then(function (r) { if (r.status === 204 || r.status === 404) return null; if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }).then(function (b) { return b && b.byteLength ? B.gunzip(b) : null; })
      .then(function (b) { if (g !== gen) return; prepBase(t, b ? B.mvtLayers(b, WANT) : {}); t.base = "ok"; errBase = ""; }).catch(function (e) { t.base = "err"; setTimeout(wake, 12500); t.feats = t.feats || []; t.roads = t.roads || []; errBase = "Streets could not load (" + e.message + "), trying again."; });
    base.then(function () { if (g === gen) inflight--; wake(); });
    if (t.bld === "ok") return;
    inflight++;
    ovt("b").then(function (f) { return f.get(14, x, t.ty); }).then(function (b) {
      if (g !== gen) return; t.recs = b ? C.buildings(B.mvtLayers(b, OWANT), t.T) : []; errBld = "";
      // a hole in Overture's tiles: use OpenFreeMap's copy
      if (!t.recs.length) return base.then(function () { if (t.osm) { t.recs = C.buildings({building: t.osm}, t.T, true); } });
    }).catch(function (e) {
      errBld = "Overture's buildings could not load (" + e.message + "), so these come from OpenFreeMap: neighbouring houses are merged and a missing height is a plain 5 m.";
      return base.then(function () { t.recs = t.osm ? C.buildings({building: t.osm}, t.T, true) : []; });
    }).then(function () {
      if (g === gen) { t.cells = {}; (t.recs || []).forEach(function (r) { var i = Math.max(0, Math.min(N8 - 1, Math.floor((r.cx - t.T.x) / t.T.s * N8))), j = Math.max(0, Math.min(N8 - 1, Math.floor((r.cz - t.T.z) / t.T.s * N8))), k = i + "/" + j; (t.cells[k] = t.cells[k] || []).push(r); }); t.recs = null; t.osm = null; t.bld = "ok"; inflight--; }
      wake();
    });
  }
  var ORDER = {landuse: 0, landcover: 1, park: 2, water: 3, waterway: 4, aeroway: 5, transportation: 6};
  function prepBase(t, L) {
    t.osm = L.building; t.feats = []; t.roads = []; t.names = []; t.woods = [];
    Object.keys(ORDER).forEach(function (n) {
      var l = L[n]; if (!l) return; t.ext = l.extent; var sc = t.T.s / l.extent;
      l.feats.forEach(function (f) {
        if (f.type === 1 || (n === "park" && f.type !== 3) || f.p.brunnel === "tunnel") return;
        var b = [Infinity, Infinity, -Infinity, -Infinity]; f.rings.forEach(function (r) { var c = C.bbox(r); b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[2]); b[3] = Math.max(b[3], c[3]); });
        t.feats.push({n: n, o: ORDER[n], poly: f.type === 3, rings: f.rings, c: f.p.class || "", sub: f.p.subclass || "", br: f.p.brunnel === "bridge", ow: !!f.p.oneway, bb: b});
        if (n === "landcover" && f.p.class === "wood" && f.type === 3) t.woods.push({pg: C.polys(f.rings), bb: b});
        if (n === "transportation" && f.type === 2 && !/^(rail|transit|motorway|ferry|aerialway|cable_car|gondola)/.test(f.p.class) && !f.br) f.rings.forEach(function (r) { var l = world(r, t.T, sc); l.st = /^(primary|secondary|tertiary|minor|pedestrian)$/.test(f.p.class); t.roads.push(l); });
      });
    });
    t.feats.sort(function (a, b) { return a.o - b.o; });
    if (L.transportation_name) L.transportation_name.feats.forEach(function (f) { if (f.type === 2 && f.p.name && !/^(rail|transit|ferry)/.test(f.p.class)) f.rings.forEach(function (r) { t.names.push({n: f.p.name, r: r, bb: C.bbox(r), l: world(r, t.T, t.T.s / L.transportation_name.extent)}); }); });
    if (!t.ext) t.ext = 4096;
  }
  function world(r, T, sc) { var o = new Array(r.length); for (var i = 0; i < r.length; i += 2) { o[i] = T.x + r[i] * sc; o[i + 1] = T.z + r[i + 1] * sc; } return o; }
  function treeTile(tx, ty) {
    var k = (tx >> 1) + "/" + (ty >> 1), t = trees.get(k); if (t) return t;
    if (inflight >= 4) return null;
    t = {st: "load", cells: {}}; trees.set(k, t); inflight++; var g = gen, x = wrapX(tx, 16384) >> 1, y = ty >> 1, X0 = (tx >> 1) * 2 * N8, Y0 = y * 2 * N8;
    ovt("t").then(function (f) { return f.get(13, x, y); }).then(function (b) {
      if (g !== gen || !b) return; var L = B.mvtLayers(b, {land: ["class"]}).land; if (!L) return;
      var T = F.tile(13, tx >> 1, y), sc = T.s / L.extent, n = 2 * N8;
      L.feats.forEach(function (f) { if (f.type !== 1 || f.p.class !== "tree") return; f.rings.forEach(function (r) { var i = Math.floor(r[0] / L.extent * n), j = Math.floor(r[1] / L.extent * n); if (i < 0 || j < 0 || i >= n || j >= n) return; var c = (X0 + i) + "/" + (Y0 + j); (t.cells[c] = t.cells[c] || []).push(T.x + r[0] * sc, T.z + r[1] * sc); }); });
    }).catch(function () {}).then(function () { t.st = "ok"; if (g === gen) inflight--; wake(); });
    return t;
  }

  /* ---------------- the ground picture of one piece ---------------- */
  var FILL = {grass: "#a3bf82", wood: "#86a86c", farmland: "#d3cfa0", sand: "#e8dcb2", rock: "#bdb6a8", ice: "#eef4f8", wetland: "#a5bfa0",
    cemetery: "#a9c290", pitch: "#86b56a", playground: "#d8c79b", track: "#c98d6d", park: "#abc78c", industrial: "#cbc5bb", commercial: "#d6cfc3", retail: "#dad0c2", school: "#d9d3c0", university: "#d6d1bf", hospital: "#dcd2ca", stadium: "#cfc9ba", railway: "#bdb5a8", quarry: "#c4b9a5", military: "#cdc7b4", zoo: "#b3cb98", garages: "#c9c4bb"};
  var WID = {motorway: 11, trunk: 11, primary: 11, secondary: 9.5, tertiary: 8, minor: 6.5, busway: 7, service: 3.6, track: 3, path: 2.2, pedestrian: 5, raceway: 9};
  function paint(t, i, j, px, mPer) {
    var c = document.createElement("canvas"), e = t.ext / N8, s = px / e, x0 = i * e, y0 = j * e, u = t.ext / t.T.s, pad = 20 * u; c.width = c.height = px;
    var g = c.getContext("2d", {alpha: false}); g.fillStyle = "#cfc9bc"; g.fillRect(0, 0, px, px);
    var fs = t.feats.filter(function (f) { return f.bb[2] >= x0 - pad && f.bb[0] <= x0 + e + pad && f.bb[3] >= y0 - pad && f.bb[1] <= y0 + e + pad; });
    g.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); g.lineJoin = "round"; g.lineCap = "round";
    function path(f) { if (!f.path) { var p = f.path = new Path2D(); f.rings.forEach(function (r) { p.moveTo(r[0], r[1]); for (var k = 2; k < r.length; k += 2) p.lineTo(r[k], r[k + 1]); if (f.poly) p.closePath(); }); } return f.path; }
    fs.forEach(function (f) {
      if (f.n === "transportation") return;
      if (f.n === "water") { g.fillStyle = "#4f88b2"; g.fill(path(f)); g.strokeStyle = "#8f8a7e"; g.lineWidth = 1.2 * u; g.stroke(path(f)); }
      else if (f.n === "waterway") { g.strokeStyle = "#4f88b2"; g.lineWidth = (f.c === "river" ? 9 : f.c === "canal" ? 7 : 2.5) * u; g.stroke(path(f)); }
      else if (f.n === "aeroway") { if (f.poly) { g.fillStyle = "#b9b8b4"; g.fill(path(f)); } else { g.strokeStyle = "#8c8e92"; g.lineWidth = (f.c === "runway" ? 45 : 18) * u; g.stroke(path(f)); } }
      else if (f.poly) { var col = f.n === "park" ? null : FILL[f.c]; if (f.c === "wood" || f.sub === "wood" || f.sub === "forest") col = FILL.wood; if (col) { g.fillStyle = col; g.fill(path(f)); } }
    });
    var roads = fs.filter(function (f) { return f.n === "transportation"; });
    roads.forEach(function (f) { if (f.poly) { g.fillStyle = f.c === "pier" ? "#b8ab96" : f.br ? "#c2beb6" : "#ddd6c8"; g.fill(path(f)); } });
    var veh = roads.filter(function (f) { return !f.poly && WID[f.c]; });
    function w(f) { return WID[f.c] * (f.ow && !/path|pedestrian|service|track/.test(f.c) ? 0.8 : 1); }
    // pavements first, then the carriageway, then the lines
    veh.forEach(function (f) { if (/^(primary|secondary|tertiary|minor|busway)$/.test(f.c)) { g.strokeStyle = "#bcb8b0"; g.lineWidth = (w(f) + 5) * u; g.stroke(path(f)); } });
    veh.forEach(function (f) { var foot = /^(path|pedestrian)$/.test(f.c); g.strokeStyle = foot ? "#ddd4c2" : f.c === "track" ? "#c4b597" : f.c === "service" ? "#a3a29f" : "#84878c"; g.lineWidth = w(f) * u; g.stroke(path(f)); });
    if (mPer < 0.8) { g.lineCap = "butt"; veh.forEach(function (f) { if (/^(motorway|trunk|primary|secondary|tertiary)$/.test(f.c)) { g.strokeStyle = "rgba(245,243,232,.85)"; g.lineWidth = 0.18 * u; g.setLineDash([3 * u, 4.5 * u]); g.stroke(path(f)); } }); g.setLineDash([]); }
    roads.forEach(function (f) { if (!f.poly && /^(rail|transit)$/.test(f.c)) { g.strokeStyle = "#9b9184"; g.lineWidth = 3 * u; g.stroke(path(f)); g.strokeStyle = "#5e5a55"; g.lineWidth = 0.3 * u; [-0.75, 0.75].forEach(function (o) { g.save(); g.translate(o * u * 0.7, o * u * 0.7); g.stroke(path(f)); g.restore(); }); } });
    if (O.names && t.names && mPer < 1.3) names(g, t, x0, y0, e, u);
    return c;
  }
  // street names written along the longest straight bit inside this piece
  function names(g, t, x0, y0, e, u) {
    var fs = 4.2 * u; g.font = "600 " + fs + "px 'Open Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = fs * 0.2; g.lineJoin = "round";
    t.names.forEach(function (n) {
      if (n.bb[2] < x0 || n.bb[0] > x0 + e || n.bb[3] < y0 || n.bb[1] > y0 + e) return;
      var best = 0, b = null; for (var i = 0; i + 3 < n.r.length; i += 2) { var ax = n.r[i], ay = n.r[i + 1], bx = n.r[i + 2], by = n.r[i + 3], mx = (ax + bx) / 2, my = (ay + by) / 2; if (mx < x0 || my < y0 || mx > x0 + e || my > y0 + e) continue; var l = Math.hypot(bx - ax, by - ay); if (l > best) { best = l; b = [mx, my, Math.atan2(by - ay, bx - ax)]; } }
      if (!b || g.measureText(n.n).width > best * 1.05) return;
      var a = b[2]; if (a > Math.PI / 2) a -= Math.PI; else if (a <= -Math.PI / 2) a += Math.PI;
      g.save(); g.translate(b[0], b[1]); g.rotate(a); g.strokeStyle = "rgba(70,73,78,.75)"; g.strokeText(n.n, 0, 0); g.fillStyle = "#fdfcf6"; g.fillText(n.n, 0, 0); g.restore();
    });
  }

  /* ---------------- pieces ---------------- */
  function level(d) { if (mode === "walk" && d < 45 && !small && q().tex[0] < 2048) return -1; return d < q().R * 0.16 + 30 ? 0 : d < q().R * 0.5 ? 1 : 2; }
  function buildGround(p, o, t) {
    var lv = level(p.d), px = q().tex[lv] * (lv === -1 ? 0 : 1) || q().tex[0] * 2, n = GRID + 1;
    if (!o.g) {
      var pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [], X = p.tx * N8 * GRID + p.i * GRID, Y = p.ty * N8 * GRID + p.j * GRID;
      for (var j = 0; j < n; j++) for (var i = 0; i < n; i++) { var a = j * n + i; pos[a * 3] = p.x + p.s * i / GRID; pos[a * 3 + 1] = O.terrain ? node(X + i, Y + j) : 0; pos[a * 3 + 2] = p.z + p.s * j / GRID; uv[a * 2] = i / GRID; uv[a * 2 + 1] = 1 - j / GRID; if (i < GRID && j < GRID) idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
      var geo = new T3.BufferGeometry(); geo.setAttribute("position", new T3.BufferAttribute(pos, 3)); geo.setAttribute("uv", new T3.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      o.g = new T3.Mesh(geo, new T3.MeshLambertMaterial()); o.g.receiveShadow = true; o.g.matrixAutoUpdate = false; scene.add(o.g);
    }
    var c = paint(t, p.i, p.j, px, p.s / px), tex = new T3.CanvasTexture(c); tex.colorSpace = T3.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.onUpdate = function () { tex.onUpdate = null; c.width = c.height = 1; };      // the graphics card has it now
    if (o.g.material.map) o.g.material.map.dispose(); else o.g.material.needsUpdate = true;
    o.g.material.map = tex; o.lv = lv; o.base = t.base;
  }
  function tri(poly) {
    var pt = function (r) { var a = []; for (var i = 0; i < r.length; i += 2) a.push(new T3.Vector2(r[i], r[i + 1])); return a; };
    return T3.ShapeUtils.triangulateShape(pt(poly[0]), poly.slice(1).map(pt));
  }
  function buildBld(p, o, t) {
    var recs = t.cells[p.i + "/" + p.j] || []; o.b = 1; if (!recs.length) return;
    recs.forEach(function (r) { var y = Infinity, a = r.poly[0]; if (!O.terrain) y = 0; else for (var i = 0; i < a.length; i += Math.max(2, 2 * Math.floor(a.length / 24))) y = Math.min(y, ground(a[i], a[i + 1])); r.y = y; });
    var m = C.mesh(recs, O.col, tri), geo = new T3.BufferGeometry();
    geo.setAttribute("position", new T3.BufferAttribute(m.pos, 3)); geo.setAttribute("normal", new T3.BufferAttribute(m.nor, 3, true)); geo.setAttribute("color", new T3.BufferAttribute(m.col, 3, true)); geo.setAttribute("win", new T3.BufferAttribute(m.win, 3)); geo.setIndex(new T3.BufferAttribute(m.idx, 1));
    o.m = new T3.Mesh(geo, bMat); o.m.castShadow = o.m.receiveShadow = true; o.m.matrixAutoUpdate = false; o.m.userData = {recs: recs, start: m.start}; scene.add(o.m);
    o.walls = m.walls; o.recs = recs; o.cnt = {rec: 0, floors: 0, guess: 0}; recs.forEach(function (r) { o.cnt[r.how]++; });
    if (shadowAt && shadowAt !== "off") shadowAt[3] = 1;
  }
  function buildTrees(p, o, t, tt) {
    o.t = 1; var pts = (tt && tt.cells[p.k] || []).slice(0, 1600), mapped = pts.length / 2, rnd = C.rng(C.hash(p.k)), u = t.ext / t.T.s;
    var x0 = p.i * t.ext / N8, y0 = p.j * t.ext / N8, e = t.ext / N8;
    (t.woods || []).forEach(function (w) {
      var a = Math.max(x0, w.bb[0]), b = Math.max(y0, w.bb[1]), c = Math.min(x0 + e, w.bb[2]), d = Math.min(y0 + e, w.bb[3]); if (c <= a || d <= b) return;
      var n = Math.min(260, Math.round((c - a) * (d - b) / u / u / 130)); for (var i = 0; i < n && pts.length < 3200; i++) { var x = a + rnd() * (c - a), y = b + rnd() * (d - b); if (w.pg.some(function (g) { return C.inside(g[0], x, y) && !g.slice(1).some(function (h) { return C.inside(h, x, y); }); })) pts.push(t.T.x + x / u, t.T.z + y / u); }
    });
    if (!pts.length) return;
    var im = new T3.InstancedMesh(treeGeo, tMat, pts.length / 2), M = new T3.Matrix4(), c3 = new T3.Color();
    for (var i = 0; i < pts.length; i += 2) { var h = 6.5 + rnd() * 6; M.makeRotationY(rnd() * 6.28).scale(new T3.Vector3(h * (0.85 + rnd() * 0.3), h, h * (0.85 + rnd() * 0.3))).setPosition(pts[i], ground(pts[i], pts[i + 1]) - 0.1, pts[i + 1]); im.setMatrixAt(i / 2, M); im.setColorAt(i / 2, c3.setHSL(0.24 + rnd() * 0.07, 0.36 + rnd() * 0.14, 0.24 + rnd() * 0.1)); }
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); o.tr = im; o.nt = [mapped, pts.length / 2 - mapped];
    if (shadowAt && shadowAt !== "off") shadowAt[3] = 1;
  }
  function kill(o, what) {
    if ((!what || what === "g") && o.g) { scene.remove(o.g); o.g.geometry.dispose(); if (o.g.material.map) o.g.material.map.dispose(); o.g.material.dispose(); o.g = null; }
    if (!what || what === "b") { if (o.m) { scene.remove(o.m); o.m.geometry.dispose(); o.m = null; } o.b = 0; o.walls = o.recs = o.cnt = null; }
    if ((!what || what === "t")) { if (o.tr) { scene.remove(o.tr); o.tr.dispose(); o.tr = null; } o.t = 0; o.nt = null; }
  }
  function drop(what) { pcs.forEach(function (o) { kill(o, what); }); if (!what) pcs.clear(); hMemo.clear(); shadowAt = null; wake(); }

  function focus() {
    if (mode === "orbit") return [tgt.x, tgt.z];
    var f = fwd(), m = Math.hypot(f[0], f[2]) || 1, a = mode === "walk" ? 60 : q().R * 0.45; return [P.x + f[0] / m * a, P.z + f[2] / m * a];
  }
  function relist(force) {
    if (!F || !ready) return;
    var f = focus(); if (!force && lastList && Math.hypot(lastList[0] - f[0], lastList[1] - f[1]) < 45) return;
    lastList = f; var R = q().R * (mode === "walk" ? 0.75 : 1); list = C.pieces(F, f[0], f[1], R, N8);
    var keep = {}; C.pieces(F, f[0], f[1], R * 1.2 + 100, N8).forEach(function (p) { keep[p.k] = 1; });
    pcs.forEach(function (o, k) { if (!keep[k]) { kill(o); pcs.delete(k); } });
    var used = {}; list.forEach(function (p) { used[p.tx + "/" + p.ty] = 1; });
    tiles.forEach(function (t, k) { if (tiles.size > q().tiles && !used[k] && t.base !== "load" && t.bld === "ok") tiles.delete(k); });
    if (trees.size > 12) trees.forEach(function (t, k) { if (trees.size > 12 && t.st === "ok") trees.delete(k); });
  }
  // build what is missing, nearest first, for a few milliseconds per frame; true = more to do now
  function work(ms) {
    if (!ready) return false;
    var t0 = performance.now(), waiting = 0, more = false, done = 0;
    for (var n = 0; n < list.length; n++) {
      var p = list[n], o = pcs.get(p.k), t = tile(p.tx, p.ty); if (!t) { waiting++; continue; }
      if (!o) pcs.set(p.k, o = {}); o.p = p;
      var el = elevReady(p.x, p.z, p.s); if (!el) { waiting++; continue; }
      if (t.base === "load") waiting++;
      else if (!o.g || (o.base === "err" && t.base === "ok") || level(p.d) < o.lv || (level(p.d) > o.lv + 1)) { buildGround(p, o, t); done++; }
      if (performance.now() - t0 > ms) { more = true; break; }
      if (t.bld !== "ok") waiting++; else if (!o.b) { buildBld(p, o, t); done++; }
      if (performance.now() - t0 > ms) { more = true; break; }
      if (O.trees && p.d < q().R * 0.62 && !o.t && t.base === "ok") { var tt = treeTile(p.tx, p.ty); if (tt && tt.st === "ok") { buildTrees(p, o, t, tt); done++; } }
      if (performance.now() - t0 > ms) { more = true; break; }
    }
    var tot = list.length; work.left = waiting; work.pct = tot ? Math.round(100 * list.filter(function (p) { var o = pcs.get(p.k); return o && o.g && o.b; }).length / tot) : 0;
    if (done) dirty = true;
    return more;
  }

  /* ---------------- moving ---------------- */
  function near(x, z, r) {   // walls close by: [x1, z1, x2, z2, foot, top] of the nine pieces round here
    var t = F.toTile(x, z, 14), X = Math.floor(t[0] * N8), Y = Math.floor(t[1] * N8), out = [];
    for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) { var o = pcs.get((X + i) + "/" + (Y + j)); if (!o || !o.walls) continue; var w = o.walls; for (var k = 0; k < w.length; k += 6) if (P.y < w[k + 5] && P.y + 0.3 > w[k + 4] && Math.min(w[k], w[k + 2]) - r < x && Math.max(w[k], w[k + 2]) + r > x && Math.min(w[k + 1], w[k + 3]) - r < z && Math.max(w[k + 1], w[k + 3]) + r > z) out.push(w[k], w[k + 1], w[k + 2], w[k + 3]); }
    return out;
  }
  function inBld(x, z) {
    var t = F.toTile(x, z, 14), X = Math.floor(t[0] * N8), Y = Math.floor(t[1] * N8), hit = null;
    for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) { var o = pcs.get((X + i) + "/" + (Y + j)); if (o && o.recs) o.recs.forEach(function (r) { if (r.min < 2 && x > r.bb[0] && x < r.bb[2] && z > r.bb[1] && z < r.bb[3] && C.inside(r.poly[0], x, z) && !r.poly.slice(1).some(function (h) { return C.inside(h, x, z); })) hit = r; }); }
    return hit;
  }
  function step(dx, dz) {   // slide along walls
    var r = mode === "walk" ? 0.55 : 2.2, d = Math.hypot(dx, dz), n = Math.min(12, Math.max(1, Math.ceil(d / (r * 0.8))));
    for (var i = 0; i < n; i++) { var x = P.x + dx / n, z = P.z + dz / n, w = near(x, z, r), p = w.length ? C.push(x, z, r, w) : [x, z]; P.x = p[0]; P.z = p[1]; }
  }
  // nearest place to stand: a real street within 120 m, else any road or path
  function road(x, z, max) { return roadIn(x, z, 120, true) || roadIn(x, z, max, false); }
  function roadIn(x, z, max, st) {
    var b = null; tiles.forEach(function (t) { if (t.roads) t.roads.forEach(function (l) { if (st && !l.st) return; var c = C.nearest(l, x, z); if (c[0] < (b ? b[0] : max) && !inBld(c[1], c[2])) b = c; }); }); return b;
  }
  function orbitFrom() {   // look-at point of the present view: where the middle of the picture meets the ground
    var h = hitGround(fwd()); if (h && h[3] < 2500) { tgt = {x: h[0], y: h[1], z: h[2], d: Math.max(25, h[3])}; return; }
    var f = fwd(), m = Math.hypot(f[0], f[2]) || 1, d = 350; tgt = {x: P.x + f[0] / m * d, z: P.z + f[2] / m * d, y: 0, d: d}; tgt.y = ground(tgt.x, tgt.z);
    tgt.d = Math.hypot(d, P.y - tgt.y); P.pitch = Math.atan2(tgt.y - P.y, d) / D2R; orbitPlace();
  }
  function orbitPlace() {
    P.pitch = Math.max(-89, Math.min(-3, P.pitch)); tgt.d = Math.max(20, Math.min(3500, tgt.d)); tgt.y = ground(tgt.x, tgt.z);
    var f = fwd(); P.x = tgt.x - f[0] * tgt.d; P.y = tgt.y - f[1] * tgt.d; P.z = tgt.z - f[2] * tgt.d;
    var g = ground(P.x, P.z) + 2; if (P.y < g) P.y = g;
  }
  function hitGround(d) {
    var s = 2, x = P.x, y = P.y, z = P.z, t = 0;
    for (var i = 0; i < 700; i++) { s = Math.max(0.5, (y - ground(x, z)) * 0.5); s = Math.min(s, 40); t += s; x = P.x + d[0] * t; y = P.y + d[1] * t; z = P.z + d[2] * t; if (y <= ground(x, z) + 0.1) return [x, ground(x, z), z, t]; if (t > 6000) break; }
    return null;
  }
  function ray(px, py) { var v = new T3.Vector3(px / W * 2 - 1, 1 - py / H * 2, 0.5).unproject(cam).sub(cam.position).normalize(); return v; }
  function pick(px, py) {   // building or ground under a point of the picture
    cam.updateMatrixWorld(); var v = ray(px, py), rc = new T3.Raycaster(cam.position.clone(), v, 0.1, 5000), ms = []; pcs.forEach(function (o) { if (o.m) ms.push(o.m); });
    var h = rc.intersectObjects(ms, false)[0], g = hitGround([v.x, v.y, v.z]);
    if (h && (!g || h.distance < g[3] + 1)) { var u = h.object.userData, i = h.faceIndex * 3, a = 0; while (a + 1 < u.start.length && u.start[a + 1] <= i) a++; return {b: u.recs[a], x: h.point.x, z: h.point.z, d: h.distance}; }
    return g ? {x: g[0], z: g[2], d: g[3]} : null;
  }
  function glide(to, ms, then) { fly = {a: {x: P.x, y: P.y, z: P.z, hd: P.hd, pitch: P.pitch}, b: to, t: 0, ms: ms || 900, then: then}; wake(); }
  function setMode(m, quiet) {
    if (fly) { var fin = fly; fly = null; Object.assign(P, fin.b); }
    vel = [0, 0, 0]; wantWalk = false;
    if (m === "walk") {
      if (!F || !ready) { mode = m; wantWalk = true; paintMode(); return; }
      var s = mode === "orbit" ? [tgt.x, tgt.z] : [P.x, P.z], r = road(s[0], s[1], 500);
      if (!r && (work.left || inflight)) { tgt.x = s[0]; tgt.z = s[1]; mode = "walk"; wantWalk = true; paintMode(); say("Finding a street…"); wake(); return; }
      var x = r ? r[1] : s[0], z = r ? r[2] : s[1], hd = r ? r[3] : P.hd; if (r && Math.cos((hd - P.hd) * D2R) < 0) hd = (hd + 180) % 360;
      mode = "walk"; glide({x: x, z: z, y: ground(x, z) + 1.7, hd: hd, pitch: 2}, quiet ? 1 : 1200);
    } else if (m === "fly") { var was = mode; mode = "fly"; if (was === "walk") glide({x: P.x, z: P.z, y: Math.max(P.y, ground(P.x, P.z) + 60), hd: P.hd, pitch: -12}, 1100); }
    else { mode = "orbit"; if (P.y - ground(P.x, P.z) < 30) { var f = fwd(), c = Math.hypot(f[0], f[2]) || 1, tx = P.x, tz = P.z; glide({x: tx - f[0] / c * 160, z: tz - f[2] / c * 160, y: ground(tx, tz) + 130, hd: P.hd, pitch: -39}, 1000, orbitFrom); } else orbitFrom(); }
    paintMode(); relist(true); wake();
  }
  function paintMode() {
    api.qa("[data-m]", box).forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === mode ? "true" : "false"); });
    box.setAttribute("data-mode", mode);
    $("mpc-help").innerHTML = touchy ? {orbit: "One finger turns, two fingers zoom and move. Tap a building for its height.", fly: "Left stick flies, drag the picture to look, ▲ ▼ go up and down.", walk: "Left stick walks, drag the picture to look round."}[mode]
      : {orbit: "Drag to turn, right-drag to move, " + (filled() ? "scroll" : "Ctrl + scroll") + " to zoom. Click a building for its height, double-click to go there.", fly: "<b>W A S D</b> or arrows fly, <b>Space</b> up, <b>C</b> down, <b>Shift</b> fast, drag to look.", walk: "<b>W A S D</b> or arrows walk, <b>Shift</b> runs, drag to look round. <b>F</b> flies."}[mode];
    clearTimeout(paintMode.t); $("mpc-help").classList.add("on"); paintMode.t = setTimeout(function () { $("mpc-help").classList.remove("on"); }, 7000);
  }
  function filled() { return root.classList.contains("mp-filled") || !!document.fullscreenElement; }
  function moveBy(dt) {
    var k = keys, up = 0, moved = false, turn = 0, a = 0, b = 0;
    if (k.w || k.arrowup) a += 1; if (k.s || k.arrowdown) a -= 1; if (k.d) b += 1; if (k.a) b -= 1; if (k.arrowright) turn += 1; if (k.arrowleft) turn -= 1; if (k.e && mode === "orbit") turn += 1; if (k.q && mode === "orbit") turn -= 1;
    a -= joy[1]; b += joy[0]; if (k[" "] || k.e) up += 1; if (k.c || k.q) up -= 1; up += lift;
    var l = Math.hypot(a, b); if (l > 1) { a /= l; b /= l; }
    var fast = k.shift ? 2.6 : 1;
    if (turn) { P.hd = (P.hd + turn * 75 * dt + 360) % 360; moved = true; }
    var h = P.hd * D2R, vx = Math.sin(h) * a + Math.cos(h) * b, vz = -Math.cos(h) * a + Math.sin(h) * b;
    if (mode === "orbit") {
      var s = tgt.d * 0.7 * fast; if (vx || vz) { tgt.x += vx * s * dt; tgt.z += vz * s * dt; moved = true; } if (k["+"] || k["="]) { tgt.d *= Math.exp(-1.4 * dt); moved = true; } if (k["-"]) { tgt.d *= Math.exp(1.4 * dt); moved = true; }
      if (moved) orbitPlace(); return moved;
    }
    var g = ground(P.x, P.z), sp = mode === "walk" ? 4.2 * fast : Math.max(14, Math.min(220, (P.y - g) * 0.75)) * fast, e = Math.min(1, dt * 7);
    vel[0] += (vx * sp - vel[0]) * e; vel[2] += (vz * sp - vel[2]) * e; vel[1] += ((mode === "fly" ? up * sp * 0.6 : 0) - vel[1]) * e;
    if (Math.hypot(vel[0], vel[1], vel[2]) > 0.03) { step(vel[0] * dt, vel[2] * dt); if (mode === "fly") P.y = Math.min(2500, P.y + vel[1] * dt); moved = true; } else vel = [0, 0, 0];
    g = ground(P.x, P.z);
    if (mode === "walk") { var y = g + 1.7; if (Math.abs(P.y - y) > 0.004) { P.y += (y - P.y) * Math.min(1, dt * 10); moved = true; } } else if (P.y < g + 2) P.y = g + 2;
    return moved;
  }

  /* ---------------- frame ---------------- */
  function tick(t) {
    raf = 0; if (!on || !T3) return;
    var gap = lastT ? t - lastT : 0, dt = Math.min(0.1, gap / 1000 || 0.016); lastT = t;
    var busy = frame(dt, q().ms);
    // slow machine while moving: fewer pixels first
    if (busy && gap && gap < 400) { slow.push(gap); if (slow.length >= 50) { var m = C.median(slow); slow = []; if (m > 38 && dprCut > 0.5) { dprCut = Math.max(0.5, dprCut * 0.8); size(); } } }
    if (busy || dirty) raf = requestAnimationFrame(tick); else lastT = 0;
  }
  function frame(dt, ms) {
    var busy = false;
    if (fly) { fly.t += dt * 1000; var k = Math.min(1, fly.t / fly.ms), e = k * k * (3 - 2 * k), a = fly.a, b = fly.b, dh = ((b.hd - a.hd + 540) % 360) - 180; P.x = a.x + (b.x - a.x) * e; P.y = a.y + (b.y - a.y) * e; P.z = a.z + (b.z - a.z) * e; P.hd = (a.hd + dh * e + 360) % 360; P.pitch = a.pitch + (b.pitch - a.pitch) * e; busy = true; if (k >= 1) { var th = fly.then; fly = null; if (th) th(); keep(); } }
    else if (ready && !wantWalk && moveBy(dt)) { busy = true; clearTimeout(keep.t); keep.t = setTimeout(keep, 800); }
    if (dayPlay) { O.hour = (O.hour + dt * 0.7) % 24; light(); busy = true; }
    relist(); var more = work(ms); if (more || inflight || work.left) busy = true;
    if (wantWalk && ready) { var r = road(tgt.x, tgt.z, 500); if (r || (!inflight && !work.left)) { wantWalk = false; say(""); mode = "orbit"; setMode("walk"); } }
    if (mode === "walk" && !fly && !wantWalk && ready && !more && inBld(P.x, P.z)) { var rr = road(P.x, P.z, 400); if (rr) { P.x = rr[1]; P.z = rr[2]; } }
    if (ready) render();
    dirty = false; busy = busy || !!fly; hud(!busy);
    return busy;
  }
  function render() {
    var R = q().R * (mode === "walk" ? 0.75 : 1), f = focus(), up = P.y - ground(P.x, P.z);
    var reach = mode === "orbit" ? tgt.d + R : R * 1.4;
    cam.position.set(P.x, P.y, P.z); cam.rotation.set(P.pitch * D2R, -P.hd * D2R, 0); cam.near = mode === "walk" ? 0.15 : Math.max(0.6, Math.min(8, up * 0.03)); cam.far = Math.max(4000, reach * 2.5); cam.updateProjectionMatrix();
    scene.fog.near = reach * 0.45; scene.fog.far = reach * 1.02;
    sky.position.copy(cam.position); sky.scale.setScalar(cam.far * 0.5);
    farPlane.position.set(f[0], lowest() - 1.5, f[1]); farPlane.scale.setScalar(cam.far * 0.9);
    shadows(); renderer.render(scene, cam);
  }
  function lowest() { if (!O.terrain) return 0; var m = 0; if (list.length && lowest.k !== lastList) { list.forEach(function (p) { var o = pcs.get(p.k); if (o && o.g) { var a = o.g.geometry.attributes.position.array; for (var i = 1; i < a.length; i += 30) if (a[i] < m) m = a[i]; } }); lowest.v = m; if (!work.left) lowest.k = lastList; } return lowest.v || 0; }
  function size() {
    if (!renderer) return; var r = box.getBoundingClientRect(); W = Math.max(200, Math.round(r.width)); H = Math.max(150, Math.round(r.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q().dpr) * dprCut); renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.fov = W < H ? 72 : 58; cam.updateProjectionMatrix();
    box.classList.toggle("mpc-s", W < 620); box.classList.toggle("mpc-low", H < 430 && W > H * 1.2); wake();
  }

  /* ---------------- words on the picture ---------------- */
  var lastHud = 0, hudTxt = "";
  function hud(force) {
    var now = performance.now(); if (!force && now - lastHud < 250) return; lastHud = now;
    $("mpc-needle").style.transform = "rotate(" + (-P.hd) + "deg)";
    if (!F || !ready) return;
    var up = P.y - ground(P.x, P.z), f = mode === "orbit" ? [tgt.x, tgt.z] : [P.x, P.z], best = [mode === "walk" ? 16 : 45, ""];
    if (mode === "walk" || up < 250 || mode === "orbit") tiles.forEach(function (t) { if (t.names && f[0] > t.T.x - 50 && f[0] < t.T.x + t.T.s + 50 && f[1] > t.T.z - 50 && f[1] < t.T.z + t.T.s + 50) t.names.forEach(function (n) { var d = C.nearest(n.l, f[0], f[1])[0]; if (d < best[0]) best = [d, n.n]; }); });
    var a = [best[1], place && place !== best[1] ? place : ""].filter(Boolean), s = a.join(" · ") + (mode === "walk" ? "" : (a.length ? " · " : "") + len(Math.max(0, up)) + " up") + " · facing " + api.compass(P.hd);
    if (s !== hudTxt) $("mpc-hud").textContent = hudTxt = s;
    var c = {rec: 0, floors: 0, guess: 0}, tr = [0, 0]; pcs.forEach(function (o) { if (o.cnt) { c.rec += o.cnt.rec; c.floors += o.cnt.floors; c.guess += o.cnt.guess; } if (o.nt) { tr[0] += o.nt[0]; tr[1] += o.nt[1]; } });
    var n = c.rec + c.floors + c.guess, pc = function (v) { return v ? Math.max(1, Math.round(100 * v / n)) + "%" : "0%"; }, F2 = function (v) { return Math.round(v).toLocaleString("en-US"); };
    var st = n ? "<b>" + F2(n) + "</b> buildings in view range. Height: <i class='mpc-k' style='background:" + C.HOW_COL.rec + "'></i><b>" + pc(c.rec) + "</b> recorded, <i class='mpc-k' style='background:" + C.HOW_COL.floors + "'></i><b>" + pc(c.floors) + "</b> worked out from the number of floors, <i class='mpc-k' style='background:" + C.HOW_COL.guess + "'></i><b>" + pc(c.guess) + "</b> guessed." + (tr[0] + tr[1] ? " Trees: " + F2(tr[0]) + " mapped one by one, " + F2(tr[1]) + " filled in where the map says wood." : "") : work.left || inflight ? "Loading buildings…" : "No buildings are mapped here.";
    if (errBld || errBase) st += " " + esc(errBase || errBld);
    if (hud.st !== st) { hud.st = st; $("mpc-stat").innerHTML = st; $("mpc-stat2").innerHTML = st; }
    if (!wantWalk) say(!navigator.onLine ? "You are offline: the map tiles cannot load." : work.left && work.pct < 96 ? "Building the city… " + work.pct + "%" : "");
  }
  function info(p) {
    var e = $("mpc-info"), b = p && p.b; if (!b) { e.hidden = true; return; }
    var tall = b.h;
    e.innerHTML = (b.name ? "<b>" + esc(b.name) + "</b><br>" : "") + "<b>" + len(tall) + "</b> tall" + ({rec: ", recorded in the open data", floors: b.floors ? ", worked out from " + b.floors + " floor" + (b.floors > 1 ? "s" : "") + " × 3.2 m" : ", worked out from its floors", guess: ": a guess, nobody has recorded it"})[b.how] + (b.min > 0.5 ? "<br><small>This part starts " + len(b.min) + " above the ground.</small>" : "");
    e.hidden = false; clearTimeout(info.t); info.t = setTimeout(function () { e.hidden = true; }, 6000);
  }

  /* ---------------- going places ---------------- */
  // v = {lat, lon, name, full, up, hd, pitch, dist, mode, hour, md}
  function go(v) {
    place = v.name || ""; var g = ++gen; ready = false; fly = null; dayPlay = false; vel = [0, 0, 0]; paintPlay();
    if (v.hour != null) O.hour = v.hour; if (v.md) { var m = v.md.split("-"); md = [+m[0], +m[1]]; }
    $("mpc-res").hidden = true; info(null);
    return loadThree().then(function () {
      if (g !== gen) return;
      drop(); tiles.clear(); trees.clear(); elev.clear(); list = []; lastList = null; inflight = 0; work.left = 1; work.pct = 0;
      F = C.frame(v.lat, v.lon); e0 = 0; seaClamp = true; say("Loading " + (place || "this place") + "…"); size();
      var et = F.toTile(0, 0, 12), wait = O.terrain ? Promise.race([elevTile(Math.floor(et[0]), Math.floor(et[1])).p, new Promise(function (ok) { setTimeout(ok, 5000); })]) : Promise.resolve();
      return wait.then(function () {
        if (g !== gen) return;
        seaClamp = false; if (O.terrain) { var r = rawH(0, 0); seaClamp = r > -20; e0 = C.smooth(rawH, 0, 0, 70); } hMemo.clear();
        ready = true; mode = "orbit";
        if (v.full) { P = {x: 0, z: 0, y: ground(0, 0) + v.up, hd: v.hd, pitch: v.pitch}; mode = v.mode || "fly"; if (mode === "orbit") orbitFrom(); }
        else { P.hd = v.hd != null ? v.hd : 0; P.pitch = v.pitch != null ? v.pitch : -24; tgt = {x: 0, y: 0, z: 0, d: v.dist || 700}; orbitPlace(); if (v.mode === "walk") { wantWalk = true; mode = "walk"; } else if (v.mode === "fly") mode = "fly"; }
        light(); paintMode(); relist(true); keep(); wake();
      });
    }).catch(function (e) { say("Sorry, the 3D city could not start: " + e.message + ". It needs WebGL and a connection."); });
  }
  function view() { var l = F.toLL(P.x, P.z); return {lat: l[0], lon: l[1], up: P.y - ground(P.x, P.z), hd: P.hd, pitch: P.pitch, mode: mode, hour: O.hour, md: md[0] + "-" + md[1]}; }
  function keep() { if (!F || !ready || wantWalk) return; O.last = C.toLink(view()); O.last.name = place; save(); }
  function cityGo(c) { go({lat: c[1], lon: c[2], hd: c[3], dist: c[4], pitch: -22, name: c[0], mode: "orbit"}); }

  /* ---------------- search (Photon, OpenStreetMap data) ---------------- */
  var sN = 0, sel = -1, found = [];
  function results(list2, note) {
    var e = $("mpc-res"); found = list2; sel = -1;
    e.innerHTML = list2.map(function (r, i) { return "<button type='button' role='option' data-i='" + i + "'><b>" + esc(r.name) + "</b>" + (r.sub ? " <small>" + esc(r.sub) + "</small>" : "") + "</button>"; }).join("") + (note ? "<p>" + esc(note) + "</p>" : ""); e.hidden = !list2.length && !note;
    api.qa("button", e).forEach(function (b) { b.onclick = function () { choose(found[+b.dataset.i]); }; });
  }
  function mark(i) { sel = i; api.qa("button", $("mpc-res")).forEach(function (b, k) { b.classList.toggle("on", k === i); }); }
  function choose(r) { $("mpc-q").value = r.name; $("mpc-q").blur(); box.classList.remove("mpc-find"); if (r.c) cityGo(r.c); else go({lat: r.lat, lon: r.lon, name: r.name, hd: 0, dist: r.d || 650, mode: "orbit"}); cv && cv.focus({preventScroll: true}); }
  function local(t) { var n = api.norm(t); return CITIES.filter(function (c) { return !n || api.norm(c[0]).indexOf(n) >= 0; }).map(function (c) { return {name: c[0], sub: n ? "" : "", c: c}; }); }
  function search(t, now) {
    t = t.trim(); var id = ++sN, ll = C.parseLL(t); if (ll) { var r = {name: ll[0].toFixed(4) + ", " + ll[1].toFixed(4), sub: "this point", lat: ll[0], lon: ll[1]}; results([r]); if (now) choose(r); return; }
    var L = local(t), caps = t.length > 1 ? api.capitals(t).filter(function (c) { return !L.some(function (x) { return x.name === c.name; }); }) : [];
    results(L.concat(caps)); if (t.length < 3) return;
    clearTimeout(search.t); search.t = setTimeout(function () {
      var bias = F ? "&lat=" + F.lat0.toFixed(1) + "&lon=" + F.lon0.toFixed(1) : "";
      fetch("https://photon.komoot.io/api/?limit=8&lang=en&q=" + encodeURIComponent(t) + bias).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
        if (id !== sN) return; var seen = {}, out = (j.features || []).map(function (f) { var p = f.properties, c = f.geometry.coordinates, nm = p.name || [p.street, p.housenumber].filter(Boolean).join(" "); return {name: nm, sub: [p.name && p.street, p.city !== nm && p.city, p.state, p.country].filter(Boolean).join(", "), lat: c[1], lon: c[0], d: /^(house|street)$/.test(p.type) || p.osm_value === "attraction" ? 420 : 800}; }).filter(function (r) { var k = r.name + "|" + r.sub; if (!r.name || seen[k] || Math.abs(r.lat) > 84.5) return false; seen[k] = 1; return true; });
        var all = L.concat(out); results(all.length ? all : [], all.length ? "" : "Nothing found for “" + t + "”."); if (now && (all.length === 1 || L.length)) choose(all[0]); else if (now && all.length) mark(0);   // several places share the name: show them, Go again takes the first
      }).catch(function () { if (id === sN) { results(L.concat(caps), "The place search does not answer right now. The cities above and typed coordinates still work."); if (now && L.concat(caps).length) choose(L.concat(caps)[0]); } });
    }, now ? 0 : 450);
  }

  /* ---------------- picture + link ---------------- */
  var CREDIT = "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles · Overture Maps Foundation";
  function credit() { return CREDIT + (O.terrain ? " · Terrain: Tilezen / AWS Terrain Tiles" : ""); }
  function png() {
    if (!ready) return; render(); var c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; var g = c.getContext("2d"); g.drawImage(cv, 0, 0);
    var s = Math.max(11, Math.round(c.width / 110)), t = credit() + " · mes.fm/3d-city"; g.font = s + "px Arial, sans-serif"; while (g.measureText(t).width > c.width - 20 && s > 6) { s--; g.font = s + "px Arial, sans-serif"; }
    var w = g.measureText(t).width; g.fillStyle = "rgba(12,18,28,.65)"; g.fillRect(c.width - w - 16, c.height - s * 1.9, w + 16, s * 1.9); g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(t, c.width - w - 8, c.height - s * 0.92);
    c.toBlob(function (b) { if (!b) return; var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "mes-3d-city" + (place ? "-" + place.toLowerCase().replace(/[^a-z0-9]+/g, "-") : "") + ".png"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); api.toast("Picture saved"); }, "image/png");
    return c;
  }
  function linkTo() { var v = C.toLink(view()), u = new URL(location.origin + "/maps"); u.searchParams.set("tab", "city"); u.searchParams.set("m", v.m); return u.toString() + "&at=" + v.at + "&sun=" + v.sun; }
  function copy() { if (!ready) return; var s = linkTo(); (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(function () { api.toast("Link to this exact view copied"); }, function () { prompt("Copy this link:", s); }); }

  /* ---------------- controls ---------------- */
  var touchy = coarse, ptr = {}, dg = null, inited = false;
  function paintPlay() { $("mpc-play").textContent = dayPlay ? "⏸" : "▶"; $("mpc-play").setAttribute("aria-label", dayPlay ? "Stop the day" : "Play a whole day"); }
  function paintBare() { box.classList.toggle("mpc-bare", O.bare); var b = $("mpc-hide"); b.setAttribute("aria-pressed", O.bare ? "true" : "false"); b.title = O.bare ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); }
  function init() {
    if (inited) return; inited = true; cv = $("mpc-cv");
    box.classList.toggle("mpc-touch", touchy);
    function look(dx, dy) { var k = 0.18 * (cam ? cam.fov / 58 : 1); P.hd = (P.hd - dx * k * (mode === "orbit" ? -1.4 : 1) + 360) % 360; P.pitch = Math.max(-89, Math.min(80, P.pitch + dy * k * (mode === "orbit" ? -1.2 : 1))); if (mode === "orbit") orbitPlace(); wake(); keepSoon(); }
    function pan(dx, dy) { var h = P.hd * D2R, s = tgt.d * 1.15 / H, a = dy * s / Math.max(0.3, Math.sin(-P.pitch * D2R)), b = -dx * s; tgt.x += Math.sin(h) * a + Math.cos(h) * b; tgt.z += -Math.cos(h) * a + Math.sin(h) * b; orbitPlace(); wake(); keepSoon(); }
    function keepSoon() { clearTimeout(keep.t); keep.t = setTimeout(keep, 800); }
    cv.addEventListener("pointerdown", function (e) {
      if (!ready || fly) return; cv.focus({preventScroll: true}); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      if (e.pointerType === "touch" && !touchy) { touchy = true; box.classList.add("mpc-touch"); paintMode(); }
      ptr[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(ptr); dg = {n: ids.length, sx: e.clientX, sy: e.clientY, moved: false, pan: e.button === 1 || e.button === 2 || e.shiftKey, two: null}; if (ids.length > 1) dg.moved = true;
    });
    cv.addEventListener("pointermove", function (e) {
      var o = ptr[e.pointerId]; if (!o || !dg) return; var dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr[e.pointerId] = [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - dg.sx, e.clientY - dg.sy) > 5) dg.moved = true; if (!dg.moved) return;
      var ids = Object.keys(ptr);
      if (ids.length >= 2) {
        var a = ptr[ids[0]], b = ptr[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (dg.two && mode === "orbit") { tgt.d *= dg.two[0] / Math.max(20, d); pan(m[0] - dg.two[1], m[1] - dg.two[2]); } dg.two = [d, m[0], m[1]]; return;
      }
      if (mode === "orbit" && dg.pan) pan(dx, dy); else look(dx, dy);
    });
    function end(e) { if (!ptr[e.pointerId]) return; delete ptr[e.pointerId]; if (dg && !dg.moved && e.type === "pointerup" && !e.button) { var r = cv.getBoundingClientRect(); closeAll(); info(pick(e.clientX - r.left, e.clientY - r.top)); } if (dg) dg.two = null; if (!Object.keys(ptr).length) dg = null; }
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    cv.addEventListener("dblclick", function (e) {
      if (!ready || fly) return; var r = cv.getBoundingClientRect(), p = pick(e.clientX - r.left, e.clientY - r.top); if (!p) return;
      if (mode === "orbit") { tgt.x = p.x; tgt.z = p.z; tgt.y = ground(p.x, p.z); var d = Math.max(60, tgt.d * 0.55), s = Object.assign({}, P); tgt.d = d; orbitPlace(); var b = Object.assign({}, P); P = s; glide(b, 700); }
      else if (mode === "walk") { var w = road(p.x, p.z, 200); if (w) glide({x: w[1], z: w[2], y: ground(w[1], w[2]) + 1.7, hd: P.hd, pitch: P.pitch}, 900); }
      else { var f = Math.max(0, 1 - 80 / Math.max(81, p.d)); glide({x: P.x + (p.x - P.x) * f, z: P.z + (p.z - P.z) * f, y: Math.max(ground(P.x + (p.x - P.x) * f, P.z + (p.z - P.z) * f) + 25, P.y * (1 - f * 0.6)), hd: P.hd, pitch: P.pitch}, 900); }
    });
    cv.addEventListener("wheel", function (e) {
      if (!filled() && !e.ctrlKey && !e.metaKey) { api.note("Hold Ctrl (or ⌘) and scroll to zoom"); return; } e.preventDefault(); if (!ready || fly) return; var s = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1)));
      if (mode === "orbit") { tgt.d *= Math.exp(s * 0.0016); orbitPlace(); } else if (mode === "fly") { var f = fwd(), up = P.y - ground(P.x, P.z), k = -s * 0.004 * Math.max(15, up); step(f[0] * k, f[2] * k); P.y = Math.max(ground(P.x, P.z) + 2, P.y + f[1] * k); } wake(); keepSoon();
    }, {passive: false});
    function typing(e) { return /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox"; }
    document.addEventListener("keydown", function (e) {
      if (!on || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; var a = document.activeElement; if (!(box.contains(a) || filled())) return;
      if (a && a !== cv && (e.key === " " || e.key === "Enter" || (a.type === "range" && /^Arrow/.test(e.key)))) return;
      var k = e.key.toLowerCase(); if (k === "1" || k === "2" || k === "3") { setMode(C.MODES[+k - 1]); return; } if (k === "f") { setMode(mode === "fly" ? "walk" : "fly"); return; } if (k === "h") { $("mpc-hide").click(); return; } if (k === "escape") { closeAll(); return; }
      if (/^(w|a|s|d|q|e|c| |shift|arrow(up|down|left|right)|\+|=|-)$/.test(k)) { keys[k] = 1; if (k !== "shift") e.preventDefault(); wake(); }
    });
    document.addEventListener("keyup", function (e) { delete keys[e.key.toLowerCase()]; if (e.key === "Shift") delete keys.shift; if (e.key === "_" || e.key === "+") { delete keys["-"]; delete keys["="]; } });
    window.addEventListener("blur", function () { keys = {}; });
    // thumb stick
    var jy = $("mpc-joy"), kn = $("mpc-knob"), jid = null;
    function jm(e) { var r = jy.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy = [Math.abs(x) < 0.12 ? 0 : x, Math.abs(y) < 0.12 ? 0 : y]; kn.style.transform = "translate(" + x * 34 + "px," + y * 34 + "px)"; wake(); }
    jy.addEventListener("pointerdown", function (e) { e.preventDefault(); jid = e.pointerId; try { jy.setPointerCapture(jid); } catch (x) {} jm(e); }); jy.addEventListener("pointermove", function (e) { if (e.pointerId === jid) jm(e); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { jy.addEventListener(n, function () { jid = null; joy = [0, 0]; kn.style.transform = ""; }); });
    [["mpc-up", 1], ["mpc-down", -1]].forEach(function (a) { var b = $(a[0]); b.addEventListener("pointerdown", function (e) { e.preventDefault(); lift = a[1]; wake(); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { lift = 0; }); }); b.addEventListener("contextmenu", function (e) { e.preventDefault(); }); });
    // buttons
    api.qa("[data-m]", box).forEach(function (b) { b.onclick = function () { setMode(b.dataset.m); cv.focus({preventScroll: true}); }; });
    function zoom(f) { if (!ready || fly) return; if (mode === "orbit") { var s = Object.assign({}, P); tgt.d *= f; orbitPlace(); var b = Object.assign({}, P); P = s; glide(b, 250); } else if (mode === "fly") { var v = fwd(), k = (f < 1 ? 1 : -1) * Math.max(15, (P.y - ground(P.x, P.z)) * 0.5); step(v[0] * k, v[2] * k); P.y = Math.max(ground(P.x, P.z) + 2, P.y + v[1] * k); wake(); } }
    $("mpc-in").onclick = function () { zoom(0.65); }; $("mpc-out").onclick = function () { zoom(1.55); };
    $("mpc-north").onclick = function () { if (!ready || fly) return; if (mode === "orbit") { var s = Object.assign({}, P); P.hd = 0; orbitPlace(); var b = Object.assign({}, P, {hd: 0}); P = s; glide(b, 600); } else glide(Object.assign({}, P, {hd: 0}), 500); };
    $("mpc-png").onclick = $("mpc-png2").onclick = png; $("mpc-link").onclick = copy; $("mpc-link2").onclick = copy;
    $("mpc-fill").onclick = function () { api.fill(); setTimeout(paintMode, 60); }; $("mpc-fs").onclick = function () { api.full(); };
    $("mpc-hide").onclick = function () { O.bare = !O.bare; if (O.bare) closeAll(); save(); paintBare(); }; paintBare();
    $("mpc-set").onclick = function (e) { var o = $("mpc-opt"); o.hidden = !o.hidden; this.setAttribute("aria-expanded", o.hidden ? "false" : "true"); $("mpc-res").hidden = true; e.stopPropagation(); };
    $("mpc-optx").onclick = closeAll;
    function closeAll() { $("mpc-opt").hidden = true; $("mpc-set").setAttribute("aria-expanded", "false"); $("mpc-res").hidden = true; box.classList.remove("mpc-find"); }
    $("mpc-hour").oninput = function () { O.hour = +this.value; dayPlay = false; paintPlay(); light(); }; $("mpc-hour").onchange = function () { keep(); save(); };
    $("mpc-play").onclick = function () { dayPlay = !dayPlay; paintPlay(); wake(); };
    $("mpc-now").onclick = function () { if (!F) return; var d = new Date(); md = [d.getMonth() + 1, d.getDate()]; O.hour = C.sunTime(d, F.lon0); dayPlay = false; paintPlay(); light(); keep(); api.toast("Light as it is there now"); };
    function opt(id, k, fn) { var e = $(id), c = e.type === "checkbox"; if (c) e.checked = !!O[k]; else e.value = O[k]; e.onchange = function () { O[k] = c ? e.checked : e.value; save(); if (T3 && F) fn(); }; }
    opt("mpc-q2", "q", function () { dprCut = 1; size(); drop("g"); relist(true); light(); }); opt("mpc-col", "col", function () { uni.uWin.value = O.col === "real" ? 1 : 0; drop("b"); key(); });
    opt("mpc-shadow", "shadow", light); opt("mpc-terrain", "terrain", function () { var v = view(); go(Object.assign(v, {full: true, name: place})); credits(); }); opt("mpc-trees", "trees", function () { if (!O.trees) drop("t"); wake(); }); opt("mpc-names", "names", function () { drop("g"); });
    function credits() { $("mpc-cr2").textContent = O.terrain ? " · Terrain: Tilezen / AWS" : ""; } credits();
    function key() { uni.uWin.value = O.col === "real" ? 1 : 0; $("mpc-key").innerHTML = O.col === "how" ? [["rec", "recorded height"], ["floors", "from the floors"], ["guess", "guessed"]].map(function (a) { return "<span><i class='mpc-k' style='background:" + C.HOW_COL[a[0]] + "'></i>" + a[1] + "</span>"; }).join("") : O.col === "height" ? B.H_LAB.map(function (l, i) { return "<span><i class='mpc-k' style='background:" + C.H_COL[i] + "'></i>" + l + "</span>"; }).join("") : ""; $("mpc-key").hidden = O.col === "real"; } key();
    // search
    var qi = $("mpc-q"); qi.addEventListener("focus", function () { $("mpc-opt").hidden = true; search(qi.value === place ? "" : qi.value); qi.select(); }); qi.addEventListener("input", function () { search(qi.value); });
    qi.addEventListener("keydown", function (e) { var bs = api.qa("button", $("mpc-res")); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!bs.length) return; sel = (sel + (e.key === "ArrowDown" ? 1 : bs.length - 1 + (sel < 0 ? 1 : 0))) % bs.length; bs.forEach(function (b, i) { b.classList.toggle("on", i === sel); }); bs[sel].scrollIntoView({block: "nearest"}); } else if (e.key === "Escape") { e.stopPropagation(); closeAll(); qi.blur(); } });
    $("mpc-form").onsubmit = function (e) { e.preventDefault(); if (sel >= 0 && found[sel]) choose(found[sel]); else if (qi.value.trim()) search(qi.value, true); };
    $("mpc-find").onclick = function () { box.classList.toggle("mpc-find"); if (box.classList.contains("mpc-find")) qi.focus(); else closeAll(); };
    document.addEventListener("pointerdown", function (e) { if (!e.target.closest || (!e.target.closest(".mpc-top") && !e.target.closest("#mpc-opt") && !e.target.closest("#mpc-set"))) closeAll(); });
    $("mpc-me").onclick = function () { if (!navigator.geolocation) { api.toast("This browser cannot share your place."); return; } api.toast("Asking the browser where you are…"); navigator.geolocation.getCurrentPosition(function (p) { go({lat: p.coords.latitude, lon: p.coords.longitude, name: "Where you are", dist: 420, mode: "orbit"}); }, function () { api.toast("Your place was not shared."); }, {timeout: 12000}); };
    var ch = $("mpc-cities"); ch.innerHTML = CITIES.map(function (c, i) { return "<button type='button' class='mp-chip' data-c='" + i + "'>" + esc(c[0]) + "</button>"; }).join(""); api.qa("[data-c]", ch).forEach(function (b) { b.onclick = function () { cityGo(CITIES[+b.dataset.c]); box.scrollIntoView({block: "nearest", behavior: "smooth"}); }; });
    document.addEventListener("visibilitychange", function () { lastT = 0; if (!document.hidden) wake(); });
  }

  return {
    enter: function (link) {
      init(); on = true; box.hidden = false; lastT = 0; keys = {}; paintMode();
      if (link) { go(link); return; }
      if (F) { size(); wake(); return; }
      var l = O.last, v = l && C.fromLink(l.at, l.m, l.sun); if (v) { v.name = l.name || ""; v.md = null; go(v); } else cityGo(CITIES[0]);
    },
    leave: function () { on = false; dayPlay = false; keys = {}; box.hidden = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    resize: function () { if (on) size(); },
    show: function (lat, lon, name) { return {lat: lat, lon: lon, name: name || "", dist: 750, hd: 0, mode: "orbit"}; },
    parse: C.fromLink,
    // for checks in a hidden pane, where requestAnimationFrame does not run
    dbg: {step: function (dt) { return frame(dt || 0.016, 40); }, get P() { return P; }, get tgt() { return tgt; }, get mode() { return mode; }, setMode: setMode, go: go, city: cityGo, link: linkTo, png: png, pick: pick, info: info, ground: ground, near: near, inBld: inBld, O: O, light: light, size: size, keys: function (k) { keys = k; }, render: render,
      get st() { var tr = renderer ? renderer.info : null; return {ready: ready, left: work.left, pct: work.pct, inflight: inflight, pieces: pcs.size, tiles: tiles.size, calls: tr && tr.render.calls, tris: tr && tr.render.triangles, tex: tr && tr.memory.textures, dprCut: dprCut, errBld: errBld, errBase: errBase, e0: e0}; }}
  };
};

/* MES Maps: projections, globe, countries & capitals, true size, distances, quiz.
   Geometry and projection maths: d3 7.9.0 + d3-geo-projection 4.0.0 + topojson-client 3.1.0 (loaded on start).
   Pure helpers: lib.js (window.MESMaps). */
(function () {
  "use strict";
  var L = window.MESMaps, root = document.getElementById("mp");
  if (!root || !L) return;
  var $ = function (id) { return document.getElementById(id); };
  var qa = function (sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); };
  var D2R = Math.PI / 180, SPHERE = {type: "Sphere"}, d3, topo;
  var LIBS = ["https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js",
    "https://cdn.jsdelivr.net/npm/d3-geo-projection@4.0.0/dist/d3-geo-projection.min.js",
    "https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/dist/topojson-client.min.js"];
  var DATA = "/maps/data/";
  var KEY = "mes-maps:v1";
  var TABS = ["proj", "globe", "countries", "truesize", "dist", "quiz", "stories", "city"];

  /* ---------------- settings ---------------- */
  var S = {tab: "proj", p: "equal-earth", ep: "equal-earth", tp: "mercator", dp: "equal-earth", qp: "ortho", flat: "equirect",
    color: "continent", grat: true, labels: true, caps: true, states: true, scaps: true, night: false, tissot: false, dist: false,
    animate: true, spin: true, speed: 4, unit: "km", qmode: "find", qreg: "World", small: false,
    bld: false, bsrc: "ovt", bcol: "source", look: "normal"};
  try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in S) S[k] = sv[k]; if (!sv.st2) S.states = true; } catch (e) {}
  var Q0 = new URLSearchParams(location.search);
  if (TABS.indexOf(Q0.get("tab")) >= 0) S.tab = Q0.get("tab");
  if (Q0.get("p") && L.proj(Q0.get("p"))) S.p = Q0.get("p");
  if (Q0.get("story")) S.tab = "stories";
  if (Q0.get("look") === "engraved" || Q0.get("look") === "normal") S.look = Q0.get("look");
  if (Q0.get("at")) S.tab = "city";
  var CT = null, ctLink = null;   // 3D city (city.js, window.MESMapCity)
  var SY = null;              // engraved look + Stories player (story.js, window.MESMapStory)
  function save() { try { var o = JSON.parse(JSON.stringify(S)); o.st2 = 1; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  /* States / provinces are on by default (2026-11-27, owner: "include states for USA and provinces for Canada");
     st2 marks settings saved after that, so an older saved "off" is switched on once. */
  function stateSize(f, pp) { var b = pp.bounds(f); return Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]); }

  /* ---------------- state ---------------- */
  var data = null;            // {feats110, feats50, mesh110, mesh50, coast50, byId, list}
  var admin1 = null, admin1Loading = false;
  var V = {rot: [-10, 0, 0], z: 1, x: 0, y: 0};
  var curId = "equal-earth";  // projection on screen
  var anim = null;            // morph / view animation
  var sel = null;             // selected country id
  var selA1 = null;           // selected admin-1 feature
  var hover = null;
  var pulses = [];            // [{p:[lon,lat], t0, color}]
  var ghosts = [];            // true size copies
  var DP = {a: [-123.12, 49.28, "Vancouver"], b: [-0.13, 51.51, "London"], next: "a"};
  var quiz = null;
  var cv = $("mp-cv"), ctx = cv.getContext("2d"), W = 800, H = 450, DPR = 1;
  var stars = [];
  var projCache = {}, normCache = {};
  var drag = null, lastFrame = 0, raf = 0, lastUserMove = 0;
  var bldLayer = null, bldStats = null, bldPaper = false;   // building footprints (buildings.js, window.MESBld)

  /* ---------------- projection specs ---------------- */
  function clampRaw(raw, lo, hi) {
    var f = function (l, p) { return raw(l, Math.max(lo * D2R, Math.min(hi * D2R, p))); };
    if (raw.invert) f.invert = raw.invert;
    return f;
  }
  function spec(id) {
    switch (id) {
      case "equal-earth": return {raw: d3.geoEqualEarthRaw};
      case "mercator": return {raw: clampRaw(d3.geoMercatorRaw, -85, 85), fit: {type: "MultiPoint", coordinates: [[-179.99, -62], [179.99, 84]]}};
      case "equirect": return {raw: d3.geoEquirectangularRaw};
      case "gall-peters": return {raw: d3.geoCylindricalEqualAreaRaw(45 * D2R)};
      case "miller": return {raw: d3.geoMillerRaw};
      case "robinson": return {raw: d3.geoRobinsonRaw};
      case "winkel3": return {raw: d3.geoWinkel3Raw};
      case "natural-earth": return {raw: d3.geoNaturalEarth1Raw};
      case "mollweide": return {raw: d3.geoMollweideRaw};
      case "sinusoidal": return {raw: d3.geoSinusoidalRaw};
      case "eckert4": return {raw: d3.geoEckert4Raw};
      case "hammer": return {raw: d3.geoHammerRaw(2)};
      case "aitoff": return {raw: d3.geoAitoffRaw};
      case "vandergrinten": return {raw: d3.geoVanDerGrintenRaw};
      case "loximuthal": return {raw: d3.geoLoximuthalRaw(40 * D2R)};
      case "az-north": return {raw: d3.geoAzimuthalEquidistantRaw, clip: 179.5, lat: -90};
      case "az-ea": return {raw: d3.geoAzimuthalEqualAreaRaw, clip: 179.5, free: true};
      case "stereo": return {raw: d3.geoStereographicRaw, clip: 140, free: true};
      case "gnomonic": return {raw: d3.geoGnomonicRaw, clip: 60, free: true};
      case "ortho": return {raw: d3.geoOrthographicRaw, clip: 90, free: true};
      case "albers": return {raw: d3.geoConicEqualAreaRaw(20 * D2R, 50 * D2R)};
      case "lcc": return {raw: clampRaw(d3.geoConicConformalRaw(30 * D2R, 60 * D2R), -60, 89.5)};
      case "bonne": return {raw: d3.geoBonneRaw(45 * D2R)};
      case "homolosine": return {factory: d3.geoInterruptedHomolosine};
      case "butterfly": return {factory: d3.geoPolyhedralWaterman, dl: 20};
      case "peirce": return {factory: d3.geoPeirceQuincuncial, lat: -90, roll: 45};
      case "berghaus": return {factory: d3.geoBerghaus, lat: -90};
    }
    return {raw: d3.geoEqualEarthRaw};
  }
  function available(id) { try { var s = spec(id); return !!(s.raw || (s.factory && s.factory())); } catch (e) { return false; } }
  function rotFor(id, r) {
    var s = spec(id);
    return [r[0] + (s.dl || 0), s.lat != null ? s.lat : (s.free ? r[1] : 0), s.roll || 0];
  }
  function build(id) {
    if (projCache[id]) return projCache[id];
    var s = spec(id), p = s.factory ? s.factory() : d3.geoProjection(s.raw);
    if (s.clip) p.clipAngle(s.clip);
    p.precision(0.4);
    return (projCache[id] = p);
  }
  function box() { var pad = Math.max(10, Math.min(W, H) * 0.03); return [[pad, pad], [W - pad, H - pad]]; }
  function applyView(p, v, globe) {
    var s = p.scale(), t = p.translate(), cx = W / 2, cy = H / 2;
    var z = v.z, px = globe ? 0 : v.x, py = globe ? 0 : v.y;
    p.scale(s * z).translate([cx + z * (t[0] - cx) + px, cy + z * (t[1] - cy) + py]);
    return p;
  }
  function projFor(id, v) {
    var p = build(id);
    p.rotate(rotFor(id, v.rot));
    var sp = spec(id), fo = sp.fit;
    if (fo) fo = {type: "MultiPoint", coordinates: fo.coordinates.map(function (c) { return [c[0] - v.rot[0] + (c[0] < 0 ? 0.02 : -0.02), c[1]]; })};
    p.precision(0.4).clipExtent(null);
    p.fitExtent(box(), fo || SPHERE);
    applyView(p, v, id === "ortho");
    /* zoomed far in (buildings): the view covers well under a degree, so straight lines between vertices are exact enough
       and clipping to the canvas keeps the country outlines cheap */
    if (v.z > 6) p.clipExtent([[-40, -40], [W + 40, H + 40]]);
    if (v.z > 40) p.precision(0);
    return p;
  }
  // normalised raw: the sphere's outline fitted into a 2x2 box, so two projections can be blended smoothly
  function normRaw(id) {
    if (normCache[id]) return normCache[id];
    var s = spec(id), p = d3.geoProjection(s.raw).scale(1).translate([0, 0]);
    if (s.clip) p.clipAngle(s.clip);
    var b = d3.geoPath(p).bounds(SPHERE);
    var cx = (b[0][0] + b[1][0]) / 2, cy = -(b[0][1] + b[1][1]) / 2, k = 2 / Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]);
    var raw = s.raw, f = function (l, q) { var r = raw(l, q); return [(r[0] - cx) * k, (r[1] - cy) * k]; };
    return (normCache[id] = f);
  }
  function lerpAng(a, b, t) { var d = ((b - a + 540) % 360) - 180; return a + d * t; }
  function morphProj(a, b, t, va, vb) {
    var ra = normRaw(a), rb = normRaw(b);
    var m = d3.geoProjectionMutator(function (tt) { return function (l, q) { var p = ra(l, q), r = rb(l, q); return [p[0] + (r[0] - p[0]) * tt, p[1] + (r[1] - p[1]) * tt]; }; });
    var p = m(t);
    var ca = spec(a).clip, cb = spec(b).clip;
    if (ca || cb) { var c = (ca || 180) + ((cb || 180) - (ca || 180)) * t; p.clipAngle(c >= 179.6 ? 179.6 : c); }
    var r0 = rotFor(a, va.rot), r1 = rotFor(b, vb.rot);
    p.rotate([lerpAng(r0[0], r1[0], t), r0[1] + (r1[1] - r0[1]) * t, r0[2] + (r1[2] - r0[2]) * t]).precision(0.8);
    p.fitExtent(box(), SPHERE);
    var v = {z: va.z + (vb.z - va.z) * t, x: va.x + (vb.x - va.x) * t, y: va.y + (vb.y - va.y) * t};
    return applyView(p, v, false);
  }
  function morphable(id) { return !spec(id).factory; }

  /* ---------------- colours ---------------- */
  function dark() { return document.body.classList.contains("dark-mode"); }
  var CONT = {"Africa": "#e8b04b", "Asia": "#e07a5f", "Europe": "#7fb59b", "North America": "#6c9fd1", "South America": "#b98bd6", "Oceania": "#47b5a8", "Antarctica": "#e3eaf0", "Seven seas (open ocean)": "#b9b9b9"};
  var CONT_D = {"Africa": "#b9893a", "Asia": "#b45f49", "Europe": "#5f8d78", "North America": "#517ca6", "South America": "#8d68a6", "Oceania": "#368a80", "Antarctica": "#8796a3", "Seven seas (open ocean)": "#777"};
  var SEQ = ["#fff7d6", "#fde49c", "#fdc35a", "#f99a3e", "#ea6c31", "#cf4528", "#a32a24", "#6e1a1f"];
  var SEQ_D = ["#3b3a2a", "#5c5530", "#8a7431", "#b0832f", "#cf6f2c", "#d9502b", "#e5463f", "#ff6b6b"];
  var MODES = {
    density: {t: [5, 25, 50, 100, 200, 400, 1000], f: function (m, a) { return m.p && a ? m.p / a : null; }, lab: "People per km²", fmt: function (x) { return L.fmtInt(x); }},
    population: {t: [1e6, 5e6, 1e7, 3e7, 6e7, 1e8, 3e8], f: function (m) { return m.p || null; }, lab: "Population (2019 est.)", fmt: function (x) { return x >= 1e6 ? (x / 1e6) + "M" : L.fmtInt(x); }},
    gdppc: {t: [1000, 2500, 5000, 10000, 20000, 40000, 60000], f: function (m) { return m.p && m.g ? m.g * 1e6 / m.p : null; }, lab: "GDP per person, US$ (2019)", fmt: function (x) { return "$" + (x >= 1000 ? (x / 1000) + "k" : x); }},
    area: {t: [1e4, 5e4, 1e5, 3e5, 1e6, 3e6, 1e7], f: function (m, a) { return a || null; }, lab: "Area, km²", fmt: function (x) { return x >= 1e6 ? (x / 1e6) + "M" : (x / 1e3) + "k"; }}
  };
  function pal() {
    var d = dark();
    return {d: d, ocean0: d ? "#14324a" : "#dff1fb", ocean1: d ? "#0a1c2b" : "#a8d4ef", grat: d ? "rgba(160,200,230,.16)" : "rgba(40,90,140,.18)",
      border: d ? "rgba(10,14,20,.85)" : "rgba(255,255,255,.95)", coast: d ? "rgba(140,190,220,.35)" : "rgba(30,70,110,.35)",
      land: d ? "#56616b" : "#d9d3c4", txt: d ? "#f1f4f7" : "#1d2733", halo: d ? "rgba(10,15,22,.85)" : "rgba(255,255,255,.9)",
      sel: d ? "#ffd166" : "#d6336c", hov: d ? "rgba(255,255,255,.22)" : "rgba(255,255,255,.45)", rim: d ? "rgba(150,200,240,.6)" : "rgba(40,90,140,.55)",
      cont: d ? CONT_D : CONT, seq: d ? SEQ_D : SEQ, nodata: d ? "#3a3f45" : "#e6e6e6"};
  }
  function fillFor(f, P) {
    var m = f.m;
    if (S.color === "continent") return P.cont[m.c] || P.land;
    if (S.color === "plain") return P.land;
    var M = MODES[S.color]; if (!M) return P.land;
    var v = M.f(m, f.area); if (v == null) return P.nodata;
    var i = 0; while (i < M.t.length && v >= M.t[i]) i++;
    return P.seq[i];
  }

  /* ---------------- loading ---------------- */
  function loadScript(u) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = function () { no(new Error("Could not load " + u)); }; document.head.appendChild(s); }); }
  function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function idOf(g) { return g.id || ("x" + L.norm(g.properties.name).replace(/ /g, "")); }
  function prep(features, meta) {
    return features.map(function (f) {
      var id = idOf(f), m = meta[id] || {n: f.properties.name};
      var big = f.geometry, best = 0;
      if (f.geometry && f.geometry.type === "MultiPolygon") {
        f.geometry.coordinates.forEach(function (pg) { var a = d3.geoArea({type: "Polygon", coordinates: pg}); if (a > best) { best = a; big = {type: "Polygon", coordinates: pg}; } });
      }
      return {type: "Feature", id: id, geometry: f.geometry, m: m, b: d3.geoBounds(f), lab: d3.geoCentroid(big), big: big, area: d3.geoArea(f) * L.R * L.R};
    });
  }
  function start() {
    setLoading("Loading map tools…");
    var chain = Promise.resolve();
    LIBS.forEach(function (u) { chain = chain.then(function () { return loadScript(u); }); });
    chain.then(function () {
      d3 = window.d3; topo = window.topojson;
      setLoading("Loading countries…");
      return Promise.all([getJSON(DATA + "countries-110m.json"), getJSON(DATA + "countries-50m.json"), getJSON(DATA + "countries.json")]);
    }).then(function (r) {
      var c110 = r[0], c50 = r[1], meta = r[2];
      var f110 = prep(topo.feature(c110, c110.objects.countries).features, meta);
      var f50 = prep(topo.feature(c50, c50.objects.countries).features, meta);
      // areas from the detailed outline
      var area = {}; f50.forEach(function (f) { area[f.id] = f.area; });
      f110.forEach(function (f) { if (area[f.id]) f.area = area[f.id]; });
      var byId = {}; f50.forEach(function (f) { byId[f.id] = f; });
      var by110 = {}; f110.forEach(function (f) { by110[f.id] = f; });
      data = {feats110: f110, feats50: f50, byId: byId, by110: by110,
        mesh110: topo.mesh(c110, c110.objects.countries, function (a, b) { return a !== b; }),
        mesh50: topo.mesh(c50, c50.objects.countries, function (a, b) { return a !== b; }),
        coast110: topo.mesh(c110, c110.objects.countries, function (a, b) { return a === b; }),
        coast50: topo.mesh(c50, c50.objects.countries, function (a, b) { return a === b; }),
        list: f50.filter(function (f) { return f.m && f.m.a3; }).sort(function (a, b) { return a.m.n.localeCompare(b.m.n); })};
      PROJ_OK = L.PROJ.filter(function (p) { return available(p.id); });
      setLoading("");
      initUI();
      if (S.states) loadAdmin1();
      var c = Q0.get("c");
      if (c) { var f = data.list.filter(function (x) { return x.m.a3 === c.toUpperCase(); })[0]; if (f) select(f.id, true); }
      setTab(S.tab, true);
    }).catch(function (e) { setLoading("Sorry, the map could not load: " + e.message + ". Check your connection and reload the page."); });
  }
  var PROJ_OK = [];
  function setLoading(t) { var el = $("mp-loading"); el.textContent = t; el.hidden = !t; }
  function loadAdmin1() {
    if (admin1 || admin1Loading) return;
    admin1Loading = true; toast("Loading states and provinces…");
    getJSON(DATA + "admin1.json").then(function (j) {
      admin1 = j.f.map(function (r) {
        var coords = L.decodeRings(r.g).map(function (pg) {
          if (d3.geoArea({type: "Polygon", coordinates: pg}) > 2 * Math.PI) pg = pg.map(function (ring) { return ring.slice().reverse(); });
          return pg;
        });
        var f = {type: "Feature", geometry: {type: "MultiPolygon", coordinates: coords}, m: r, country: j.countries[r.a3]};
        f.b = d3.geoBounds(f); f.lab = d3.geoCentroid(f);
        return f;
      });
      admin1Countries = j.countries;
      admin1Loading = false; renderInfo(); redraw();
    }).catch(function () { admin1Loading = false; toast("Could not load the states and provinces."); });
  }
  var admin1Countries = {};

  /* ---------------- sizing ---------------- */
  function resize() {
    if (SY && SY.exporting) return;
    if (CT) setTimeout(CT.resize, 0);
    var wrap = $("mp-stage"), r = wrap.getBoundingClientRect();
    var fill = root.classList.contains("mp-filled");
    W = Math.max(280, Math.round(r.width));
    if (fill) H = Math.max(240, Math.round(r.height));
    else {
      var narrow = W < 560, globe = S.tab === "globe" || curId === "ortho" || (S.tab === "quiz" && S.qp === "ortho");
      var ideal = S.tab === "city" ? (narrow ? Math.max(W * 1.15, 420) : W * 0.56) : S.tab === "stories" ? W * (narrow ? 0.9 : 0.5625) : globe ? W * (narrow ? 0.95 : 0.72) : W * (narrow ? 0.62 : 0.56);
      H = Math.round(Math.max(narrow ? 220 : 300, Math.min(ideal, window.innerHeight * 0.78)));
      /* a height dragged with the grip under the map (main_js/height-grip.js) wins */
      var gh = parseFloat(wrap.style.getPropertyValue("--mes-gh"));
      if (gh > 0) H = Math.round(gh);
      wrap.style.height = "var(--mes-gh, " + H + "px)";
    }
    /* small map (phone, sideways phone, short window): compact toolbar with a ⋯ panel (app.css .mp-small) */
    var small = W < 560 || H < 500;
    root.classList.toggle("mp-small", small);
    if (!small) setTbOpen(false);
    DPR = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + "px"; cv.style.height = H + "px";
    stars = []; var rnd = L.rng(42);
    for (var i = 0; i < 260; i++) stars.push([rnd() * W, rnd() * H, rnd() * 1.3 + 0.2, rnd()]);
    redraw();
  }

  function setTbOpen(on) {
    root.classList.toggle("mp-tbopen", !!on);
    var b = $("mp-tbmore"); if (b) b.setAttribute("aria-expanded", on ? "true" : "false");
  }

  /* ---------------- drawing ---------------- */
  var needDraw = false, frameT = 0;
  function redraw() { needDraw = true; loop(); }
  function loop() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(t) {
    raf = 0;
    var dt = lastFrame ? Math.min(0.1, (t - lastFrame) / 1000) : 0; lastFrame = t; frameT = t;
    var busy = false;
    if (anim) { busy = true; stepAnim(t); }
    if (S.spin && curId === "ortho" && S.tab === "globe" && !drag && !anim && V.z < 3 && t - lastUserMove > 2500) { V.rot[0] += S.speed * dt; busy = true; needDraw = true; }
    if (drag && drag.vx == null) {} // nothing
    if (inertia && !drag) { V.rot[0] += inertia[0] * dt; V.rot[1] = Math.max(-89, Math.min(89, V.rot[1] + inertia[1] * dt)); inertia[0] *= Math.pow(0.04, dt); inertia[1] *= Math.pow(0.04, dt); if (Math.abs(inertia[0]) + Math.abs(inertia[1]) < 1) inertia = null; busy = true; needDraw = true; syncSliders(); }
    pulses = pulses.filter(function (p) { return t - p.t0 < 1800; });
    if (pulses.length) { busy = true; needDraw = true; }
    if (SY && S.tab === "stories" && SY.tick(t)) busy = true;
    if (needDraw || busy) { needDraw = false; draw(t); }
    if (busy) loop(); else lastFrame = 0;
  }
  var inertia = null;
  var curProj = null, crossSnap = null;

  function draw(t) {
    if (!data || S.tab === "city") return;
    if (S.tab === "stories" && SY) { SY.draw(ctx, W, H, DPR); return; }
    var ENG = S.look === "engraved" && SY;
    var P = pal(), fast = !!(anim || (drag && drag.moved) || inertia);
    if (ENG) { P.d = false; P.eng = true; P.halo = SY.BOARD; P.txt = SY.INK; P.sel = SY.INK; P.rim = SY.INK; }
    var spinning = !fast && S.spin && S.tab === "globe" && curId === "ortho" && V.z < 3;
    var proj;
    if (anim && anim.kind === "morph") proj = morphProj(anim.a, anim.b, ease(anim.k), anim.va, anim.vb);
    else proj = projFor(curId, V);
    curProj = (anim && anim.kind === "morph") ? null : proj;
    var lite = fast || spinning;
    if (V.z > 12 && !(anim && anim.kind === "morph")) lite = false;   // at city zoom the 110m coast is kilometres off
    var feats = lite ? data.feats110 : data.feats50;
    var g = ctx; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
    var path = d3.geoPath(proj, g);
    var isGlobe = curId === "ortho" || (anim && anim.kind === "morph" && (anim.a === "ortho" || anim.b === "ortho"));
    if (ENG) SY.engrave({g: g, W: W, H: H, DPR: DPR, k: Math.max(0.42, Math.min(W, H) / 1080), path: path, proj: proj, lite: lite, grat: S.grat && V.z < 60, states: S.states && admin1 && !fast ? admin1 : null, rim: true, fine: V.z < 4});
    if (!ENG) {
    // space background for the globe
    if (isGlobe && curId === "ortho" && !anim) {
      var sp = g.createLinearGradient(0, 0, 0, H); sp.addColorStop(0, P.d ? "#05070d" : "#0b1730"); sp.addColorStop(1, P.d ? "#0a1020" : "#1c2f55");
      g.fillStyle = sp; g.fillRect(0, 0, W, H);
      stars.forEach(function (s) { g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 1300 + s[3] * 9)); g.fillStyle = "#fff"; g.fillRect(s[0], s[1], s[2], s[2]); });
      g.globalAlpha = 1;
      var c = proj.translate(), rr = proj.scale();
      var glow = g.createRadialGradient(c[0], c[1], rr * 0.98, c[0], c[1], rr * 1.18);
      glow.addColorStop(0, "rgba(120,190,255,.55)"); glow.addColorStop(1, "rgba(120,190,255,0)");
      g.fillStyle = glow; g.beginPath(); g.arc(c[0], c[1], rr * 1.18, 0, 7); g.fill();
    }
    // ocean
    g.beginPath(); path(SPHERE);
    var oc;
    if (curId === "ortho" && !anim) { var c2 = proj.translate(), r2 = proj.scale(); oc = g.createRadialGradient(c2[0] - r2 * 0.35, c2[1] - r2 * 0.4, r2 * 0.1, c2[0], c2[1], r2); oc.addColorStop(0, P.d ? "#2a5d84" : "#bfe3fa"); oc.addColorStop(1, P.d ? "#0c2236" : "#5fa4d6"); }
    else { oc = g.createLinearGradient(0, 0, 0, H); oc.addColorStop(0, P.ocean0); oc.addColorStop(0.5, P.ocean1); oc.addColorStop(1, P.ocean0); }
    g.fillStyle = oc; g.fill();
    // graticule
    if (S.grat && V.z < 60) { g.beginPath(); path(d3.geoGraticule10()); g.strokeStyle = P.grat; g.lineWidth = 0.7; g.stroke(); }
    // land, grouped by colour
    var groups = {};
    var dimOthers = S.tab === "truesize";
    feats.forEach(function (f) { var c = dimOthers ? P.land : fillFor(f, P); (groups[c] = groups[c] || []).push(f); });
    for (var col in groups) { g.beginPath(); groups[col].forEach(function (f) { path(f); }); g.fillStyle = col; g.fill(); }
    if (S.dist && S.tab === "proj" && !anim) drawDistortion(g, path, proj);
    // states / provinces
    if (S.states && admin1 && !fast) {
      g.beginPath(); admin1.forEach(function (f) { path(f); }); g.strokeStyle = P.d ? "rgba(255,255,255,.45)" : "rgba(40,40,40,.5)"; g.lineWidth = 0.8; g.stroke();
    }
    } // !ENG: the engraved look drew its own sea, land, states, borders and coast
    // building footprints (only when zoomed into a city)
    bldStats = null; bldPaper = false;
    if (S.bld && S.tab !== "quiz" && curProj && !(anim && anim.kind !== "view")) bldStats = drawBuildings(g, proj, P);
    // borders and coast
    if (!ENG) { g.beginPath(); path(lite ? data.mesh110 : data.mesh50); g.strokeStyle = P.border; g.lineWidth = lite ? 0.6 : 0.8; g.stroke(); }
    if (!bldPaper && !ENG) { g.beginPath(); path(lite ? data.coast110 : data.coast50); g.strokeStyle = P.coast; g.lineWidth = 0.6; g.stroke(); }
    // globe shading (3D feel)
    if (curId === "ortho" && !anim && !ENG) {
      var c3 = proj.translate(), r3 = proj.scale(), sh = g.createRadialGradient(c3[0] - r3 * 0.3, c3[1] - r3 * 0.35, r3 * 0.2, c3[0], c3[1], r3 * 1.02);
      sh.addColorStop(0, "rgba(255,255,255,.12)"); sh.addColorStop(0.7, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,10,30,.35)");
      g.beginPath(); path(SPHERE); g.fillStyle = sh; g.fill();
    }
    // day / night
    if (S.night) drawNight(g, path);
    // Tissot circles
    if (S.tissot && S.tab === "proj") drawTissot(g, path);
    // hover + selection
    if (hover && hover.geometry && !fast) { g.beginPath(); path(hover); g.fillStyle = P.hov; g.fill(); }
    var sf = sel && (lite ? data.by110[sel] || data.byId[sel] : data.byId[sel]);
    if (sf && S.tab !== "truesize") { g.beginPath(); path(sf); g.fillStyle = P.d ? "rgba(255,209,102,.28)" : "rgba(214,51,108,.22)"; g.fill(); g.strokeStyle = P.sel; g.lineWidth = 2.2; g.stroke(); }
    if (selA1) { g.beginPath(); path(selA1); g.strokeStyle = P.d ? "#9be7ff" : "#1864ab"; g.lineWidth = 2; g.stroke(); }
    if (quiz && quiz.mark) quiz.mark.forEach(function (mk) { var f = data.byId[mk.id]; if (!f) return; g.beginPath(); path(f); g.fillStyle = mk.c; g.globalAlpha = 0.75; g.fill(); g.globalAlpha = 1; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.stroke(); });
    // tab overlays
    if (S.tab === "truesize") drawGhosts(g, path, proj, P);
    if (S.tab === "dist") drawRoute(g, path, proj, P);
    // sphere rim
    if (!ENG) { g.beginPath(); path(SPHERE); g.strokeStyle = P.rim; g.lineWidth = 1.2; g.stroke(); }
    // labels
    var quizHide = quiz && quiz.live;
    if (!fast && !quizHide) drawLabels(g, path, proj, P);
    // pulses
    pulses.forEach(function (pu) {
      var xy = visible(proj, pu.p); if (!xy) return;
      var k = (t - pu.t0) / 1800;
      for (var i = 0; i < 2; i++) { var kk = (k + i * 0.35) % 1; g.beginPath(); g.arc(xy[0], xy[1], 6 + kk * 40, 0, 7); g.strokeStyle = pu.c; g.globalAlpha = (1 - kk) * 0.9; g.lineWidth = 2.5; g.stroke(); }
      g.globalAlpha = 1;
    });
    if (bldStats && bldStats.n) bldCredit(g, P);
    if (crossSnap && anim && anim.kind === "fade") { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1 - ease(anim.k); g.drawImage(crossSnap, 0, 0); g.globalAlpha = 1; }
    updateBadge();
  }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function visible(proj, p) {
    var r = proj.rotate();
    if (curId === "ortho" || spec(curId).clip) { var cl = (spec(curId).clip || 90) * D2R; if (d3.geoDistance(p, [-r[0], -r[1]]) > cl - 0.02) return null; }
    var xy = proj(p); if (!xy || !isFinite(xy[0])) return null;
    if (xy[0] < -40 || xy[1] < -40 || xy[0] > W + 40 || xy[1] > H + 40) return null;
    return xy;
  }
  function drawNight(g, path) {
    var s = L.subsolar(new Date()), anti = [s[0] + 180, -s[1]];
    [90, 84, 78, 72].forEach(function (r, i) {
      g.beginPath(); path(d3.geoCircle().center(anti).radius(r)()); g.fillStyle = "rgba(4,10,30," + (i === 0 ? 0.18 : 0.1) + ")"; g.fill();
    });
    var xy = visible(curProj || projFor(curId, V), s);
    if (xy) { g.beginPath(); g.arc(xy[0], xy[1], 7, 0, 7); g.fillStyle = "#ffd43b"; g.fill(); g.strokeStyle = "#f08c00"; g.lineWidth = 2; g.stroke(); }
  }
  function drawTissot(g, path) {
    g.beginPath();
    for (var lat = -75; lat <= 75; lat += 25) for (var lon = -165; lon <= 165; lon += 30) path(d3.geoCircle().center([lon, lat]).radius(4.2).precision(10)());
    g.fillStyle = "rgba(230,50,70,.45)"; g.fill(); g.strokeStyle = "rgba(160,20,40,.8)"; g.lineWidth = 0.8; g.stroke();
  }
  var distCells = null;
  function drawDistortion(g, path, proj) {
    if (!distCells) {
      distCells = [];
      for (var la = -85; la < 85; la += 10) for (var lo = -180; lo < 180; lo += 10) {
        var top = Math.min(85, la + 10), ring = [[lo, la], [lo, top], [lo + 10, top], [lo + 10, la], [lo, la]];
        var poly = {type: "Polygon", coordinates: [ring]};
        if (d3.geoArea(poly) > 2 * Math.PI) poly = {type: "Polygon", coordinates: [ring.slice().reverse()]};
        distCells.push({g: poly, a: d3.geoArea(poly), lat: la + 5});
      }
    }
    var pp = d3.geoPath(proj), ref = 0, cnt = 0;
    distCells.forEach(function (c) { c.pa = pp.area(c.g); if (Math.abs(c.lat) < 20 && c.pa > 0) { ref += c.pa / c.a; cnt++; } });
    ref = cnt ? ref / cnt : 1;
    distCells.forEach(function (c) {
      if (!(c.pa > 0)) return;
      var k = Math.log2((c.pa / c.a) / ref), x = Math.max(-1, Math.min(1, k / 3));
      var col = x > 0 ? "rgba(220,40,60," + (0.06 + x * 0.6) + ")" : "rgba(40,90,220," + (0.06 - x * 0.6) + ")";
      g.beginPath(); path(c.g); g.fillStyle = col; g.fill();
    });
  }
  function textBox(g, txt, x, y, size, P, weight, placed) {
    var eng = S.look === "engraved" && SY;
    g.font = eng ? ((weight || 600) >= 600 ? "700 " : "400 ") + Math.round(size * 1.08) + "px " + SY.F.cas : (weight || 600) + " " + size + "px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
    if (eng && "letterSpacing" in g) g.letterSpacing = Math.round(size * 0.12) + "px";
    var w = g.measureText(txt).width, h = size;
    var r = [x - w / 2 - 2, y - h / 2 - 1, w + 4, h + 2];
    for (var i = 0; i < placed.length; i++) { var q = placed[i]; if (r[0] < q[0] + q[2] && r[0] + r[2] > q[0] && r[1] < q[1] + q[3] && r[1] + r[3] > q[1]) return false; }
    placed.push(r);
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    g.strokeStyle = eng ? SY.BOARD : P.halo; g.lineWidth = eng ? 4 : 3; g.strokeText(txt, x, y);
    g.fillStyle = eng ? SY.INK : P.txt; g.fillText(txt, x, y);
    if (eng && "letterSpacing" in g) g.letterSpacing = "0px";
    return true;
  }
  function drawLabels(g, path, proj, P) {
    var placed = [];
    var pp = d3.geoPath(proj);
    // selected first
    if (sel && data.byId[sel]) { var sf = data.byId[sel], xy = visible(proj, sf.lab); if (xy) textBox(g, sf.m.n, xy[0], xy[1] - (S.caps ? 12 : 0), 14, P, 700, placed); }
    // national capitals
    var caps = [], showCaps = S.caps && S.tab !== "truesize" && S.tab !== "dist";
    if (showCaps) {
      data.list.forEach(function (f) { if (f.m.cap) caps.push({c: f.m.cap, f: f}); });
      caps.sort(function (a, b) { return (b.c[3] || 0) - (a.c[3] || 0); });
      caps.forEach(function (o) {
        var xy = visible(proj, [o.c[1], o.c[2]]); if (!xy) return;
        o.xy = xy;
        g.beginPath(); star(g, xy[0], xy[1], 4.2); g.fillStyle = P.eng ? "#1D1C20" : P.d ? "#ffd166" : "#c92a2a"; g.fill(); g.strokeStyle = P.halo; g.lineWidth = 1; g.stroke();
      });
    }
    // state capitals (own switch: on a zoomed US map country + state capital names crowd each other)
    if (S.states && S.scaps && admin1) {
      admin1.forEach(function (f) {
        if (!f.m.cap || stateSize(f, pp) < 34) return; var xy = visible(proj, [f.m.cap[1], f.m.cap[2]]); if (!xy) return;
        g.beginPath(); g.arc(xy[0], xy[1], 2.6, 0, 7); g.fillStyle = P.eng ? "#1D1C20" : P.d ? "#9be7ff" : "#1864ab"; g.fill();
      });
    }
    if (!S.labels && !showCaps && !(S.states && admin1)) return;
    // country names (biggest first) if they fit inside the country
    if (S.labels) {
      var order = data.feats50.filter(function (f) { return f.m.a3; }).sort(function (a, b) { return b.area - a.area; });
      order.forEach(function (f) {
        if (f.id === sel) return;
        var xy = visible(proj, f.lab); if (!xy) return;
        var b = pp.bounds(f.big), bw = b[1][0] - b[0][0];
        if (!(bw > 0) || bw > W * 1.5) return;
        var size = Math.max(10, Math.min(15, bw / 9));
        g.font = "600 " + size + "px system-ui,sans-serif";
        var tw = g.measureText(f.m.n).width;
        if (tw > bw * 0.95 || bw > W * 0.6) return;
        if (pp.area(f.big) < tw * size * 1.1) return;
        textBox(g, f.m.n, xy[0], xy[1], size, P, 600, placed);
      });
    }
    if (showCaps) caps.forEach(function (o) { if (o.xy) textBox(g, o.c[0], o.xy[0], o.xy[1] + 11, 11, P, 500, placed); });
    if (S.states && admin1) {
      admin1.forEach(function (f) {
        var xy = visible(proj, f.lab); if (!xy) return;
        var b = pp.bounds(f), bw = b[1][0] - b[0][0];
        g.font = "italic 500 10.5px system-ui,sans-serif";
        if (g.measureText(f.m.n).width < bw * 0.9) textBox(g, f.m.n, xy[0], xy[1], 10.5, P, "italic 500", placed);
        if (S.scaps && f.m.cap && Math.max(bw, b[1][1] - b[0][1]) >= 60) { var c = visible(proj, [f.m.cap[1], f.m.cap[2]]); if (c) textBox(g, f.m.cap[0], c[0], c[1] + 9, 9.5, P, 400, placed); }
      });
    }
  }
  function star(g, x, y, r) {
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.closePath();
  }

  /* ---------------- animation ---------------- */
  function stepAnim(t) {
    var k = Math.min(1, (t - anim.t0) / anim.dur); anim.k = k;
    if (anim.kind === "view") {
      var e = ease(k), a = anim.va, b = anim.vb;
      V.rot = [lerpAng(a.rot[0], b.rot[0], e), a.rot[1] + (b.rot[1] - a.rot[1]) * e, 0];
      V.z = a.z + (b.z - a.z) * e; V.x = a.x + (b.x - a.x) * e; V.y = a.y + (b.y - a.y) * e;
    }
    if (anim.kind === "fly") stepFly(anim, ease(k));
    if (k >= 1) {
      var done = anim; anim = null;
      if (done.kind === "morph") { curId = done.b; V = clone(done.vb); }
      if (done.kind === "fade") crossSnap = null;
      if (done.kind === "fly") recentre();
      resizeIfNeeded();
      if (done.then) done.then();
      syncSliders();
    }
  }
  function clone(v) { return {rot: v.rot.slice(), z: v.z, x: v.x, y: v.y}; }
  function goProj(id, opt) {
    opt = opt || {};
    if (!data) return;
    var vb = opt.view ? opt.view : {rot: V.rot.slice(), z: 1, x: 0, y: 0};
    if (spec(id).lat != null) vb.rot[1] = 0;
    if (!spec(id).free && !opt.view) vb.rot[1] = 0;
    if (id === curId && !anim) { animateView(vb, 500, opt.then); return; }
    if (anim) { if (anim.kind === "morph") { curId = anim.b; V = clone(anim.vb); } anim = null; crossSnap = null; }
    var dur = opt.dur || 1400;
    if (!S.animate && !opt.force) { curId = id; V = vb; resizeIfNeeded(); redraw(); if (opt.then) opt.then(); syncSliders(); return; }
    if (morphable(id) && morphable(curId)) {
      anim = {kind: "morph", a: curId, b: id, va: clone(V), vb: vb, t0: performance.now(), dur: dur, k: 0, then: opt.then};
    } else {
      crossSnap = document.createElement("canvas"); crossSnap.width = cv.width; crossSnap.height = cv.height; crossSnap.getContext("2d").drawImage(cv, 0, 0);
      curId = id; V = vb; resizeIfNeeded();
      anim = {kind: "fade", t0: performance.now(), dur: 650, k: 0, then: opt.then};
    }
    loop();
  }
  function animateView(vb, ms, then) {
    if (!S.animate) { V = clone(vb); redraw(); syncSliders(); if (then) then(); return; }
    anim = {kind: "view", va: clone(V), vb: clone(vb), t0: performance.now(), dur: ms || 900, k: 0, then: then}; loop();
  }
  var lastH = 0;
  function resizeIfNeeded() { var want = S.tab === "globe" || curId === "ortho"; if (want !== lastH) { lastH = want; resize(); } }
  function focusFeature(f, zoomIn, fill) {
    if (!f) return;
    var c = f.lab, vb = {rot: [-c[0], spec(curId).free ? -c[1] : V.rot[1], 0], z: 1, x: 0, y: 0};
    if (zoomIn) {
      var tmp = projFor(curId, vb), b = d3.geoPath(tmp).bounds(f.big || f), bw = b[1][0] - b[0][0], bh = b[1][1] - b[0][1];
      if (bw > 0 && bh > 0) {
        var z = fill ? Math.max(1, Math.min(curId === "ortho" ? 4 : maxZoom(), Math.min(W * fill / bw, H * fill / bh)))
          : Math.max(1, Math.min(curId === "ortho" ? 4 : 6, Math.min(W * 0.32 / bw, H * 0.32 / bh)));
        var ctr = tmp(c) || [W / 2, H / 2];
        vb.z = z;
        if (curId !== "ortho") { vb.x = (W / 2 - ctr[0]) * z; vb.y = (H / 2 - ctr[1]) * z; }
      }
    }
    animateView(vb, 1100);
  }


  /* ---------------- buildings (buildings.js: Overture / OpenFreeMap vector tiles) ---------------- */
  var BLD_CITIES = [["Vancouver", -123.1207, 49.2827], ["New York", -73.9855, 40.758], ["London", -0.1276, 51.5072], ["Lagos", 3.3792, 6.5244],
    ["Nairobi", 36.8219, -1.2921], ["Jakarta", 106.8456, -6.2088], ["São Paulo", -46.6333, -23.5505], ["Tokyo", 139.7671, 35.6812]];
  function bldMpp(proj) {
    var c = geoAt(W / 2, H / 2), c2 = geoAt(W / 2 + 10, H / 2);
    if (!c || !c2) return null;
    return {c: c, mpp: d3.geoDistance(c, c2) * 6371008.8 / 10};
  }
  function drawBuildings(g, proj, P) {
    if (!window.MESBld) return null;
    if (!bldLayer) bldLayer = window.MESBld.layer({
      onTile: function () { redraw(); },
      onError: function () { if (S.bsrc !== "ovt") return; S.bsrc = "osm"; save(); syncBldUI(); toast("Overture's buildings did not load: showing OpenStreetMap buildings"); redraw(); }
    });
    bldLayer.setSource(S.bsrc);
    var m = bldMpp(proj);
    if (!m) { renderBldStatus({why: "far", vz: 0}); return null; }
    var c = m.c, lons = [], lats = [];
    for (var i = 0; i <= 6; i++) for (var j = 0; j <= 6; j++) {
      var q = geoAt(W * i / 6, H * j / 6); if (!q) continue;
      lons.push(c[0] + (((q[0] - c[0]) % 360 + 540) % 360 - 180)); lats.push(q[1]);
    }
    if (lons.length < 4) { renderBldStatus({why: "far", vz: 0}); return null; }
    var w = Math.min.apply(null, lons), e = Math.max.apply(null, lons), sB = Math.min.apply(null, lats), nB = Math.max.apply(null, lats);
    var bbs = [[w, sB, e, nB]];
    if (w < -180) bbs = [[w + 360, sB, 180, nB], [-180, sB, e, nB]]; else if (e > 180) bbs = [[w, sB, 180, nB], [-180, sB, e - 360, nB]];
    var ok = null;
    if (curId === "ortho") { var r = proj.rotate(); ok = function (pt) { return d3.geoDistance(pt, [-r[0], -r[1]]) < Math.PI / 2 - 0.005; }; }
    /* at city zoom Natural Earth's coast is kilometres off (it calls most of Manhattan sea), so draw plain "paper"
       under the buildings: half see-through while zooming in, solid once the buildings show */
    var vz = window.MESBld.zoomFor(m.mpp, c[1]);
    bldPaper = vz >= window.MESBld.MINZ;
    if (vz >= window.MESBld.MINZ - 1) { var al = Math.min(1, 0.45 + 0.55 * (vz - window.MESBld.MINZ + 1)); g.fillStyle = P.d ? "rgba(30,33,40," + al + ")" : "rgba(242,238,230," + al + ")"; g.fillRect(0, 0, W, H); }
    var st = bldLayer.draw({g: g, proj: proj, W: W, H: H, DPR: DPR, dark: P.d, mode: S.bcol, ok: ok, mpp: m.mpp, lat: c[1], center: c, bbs: bbs, maxTiles: W < 700 ? 24 : 48});
    st.km = m.mpp * W / 1000;
    renderBldStatus(st);
    return st;
  }
  function bldCredit(g, P) {
    var src = window.MESBld.SOURCES[S.bsrc] || {};
    var txt = W < 640 ? (S.bsrc === "ovt" ? "Buildings © OSM, Overture, Google Open Buildings, Microsoft" : "Buildings © OpenStreetMap, OpenFreeMap") : src.credit;
    g.font = "10px system-ui, sans-serif";
    var tw = g.measureText(txt).width, x = 8, y = H - 8;
    g.fillStyle = P.d ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.78)"; g.fillRect(x - 4, y - 11, tw + 8, 15);
    g.fillStyle = P.d ? "#ddd" : "#333"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillText(txt, x, y);
  }
  var bldLast = "";
  function renderBldStatus(st) {
    var el = $("mp-bstat"); if (!el) return;
    var B = window.MESBld, h;
    if (!S.bld) h = "";
    else if (st.why === "far") h = "Zoom in to a city to see buildings" + (st.km ? " (the view is about " + L.fmtInt(Math.round(st.km)) + " km across; buildings show from about 30 km)" : "") + ", or pick a city.";
    else if (st.why === "many") h = "Zoom in a little more to load the buildings.";
    else if (!st.n && st.loading) h = "Loading buildings…";
    else if (!st.n) h = st.tiles ? "No buildings mapped here." : "Loading buildings…";
    else {
      var keys = Object.keys(st.groups).sort(function (a, b) { return st.groups[b] - st.groups[a]; });
      h = "<b>" + L.fmtInt(st.n) + "</b> buildings drawn" + (st.loading ? " (loading more…)" : "");
      if (S.bcol !== "one") h += "<span class='mp-bkey'>" + keys.map(function (k) {
        var lab = k.charAt(0) === "h" ? B.H_LAB[+k.slice(1)] : B.SRC_LAB[k], col = k.charAt(0) === "h" ? B.H_COL[+k.slice(1)] : B.SRC_COL[k];
        return "<span><i style='background:" + (col ? col[document.body.classList.contains("dark-mode") ? 1 : 0] : "#888") + "'></i>" + esc(lab) + " " + Math.round(100 * st.groups[k] / st.n) + "%</span>";
      }).join("") + "</span>";
    }
    if (h !== bldLast) { bldLast = h; el.innerHTML = h; }
  }
  // fly to a point, zooming geometrically and turning the map so the point ends up in the middle of the projection
  function flyTo(ll, zT, ms) {
    if (anim && anim.kind === "morph") { curId = anim.b; V = clone(anim.vb); anim = null; resizeIfNeeded(); curProj = projFor(curId, V); }
    if (anim) { anim = null; crossSnap = null; }
    var free = spec(curId).free, globe = curId === "ortho";
    var rb = [-ll[0], globe || free ? -ll[1] : V.rot[1], 0];
    var s0 = curProj ? curProj(ll) : null;
    if (!s0 || !isFinite(s0[0])) s0 = [W / 2, H / 2];
    if (!S.animate) { anim = {kind: "fly", ll: ll, za: zT, zb: zT, ra: rb, rb: rb, s0: [W / 2, H / 2]}; stepFly(anim, 1); anim = null; syncSliders(); redraw(); return; }
    anim = {kind: "fly", ll: ll, za: V.z, zb: zT, ra: V.rot.slice(), rb: rb, s0: s0, t0: performance.now(), dur: 2600, k: 0};
    loop();
  }
  function stepFly(a, e) {
    var z = Math.exp(Math.log(a.za) + (Math.log(a.zb) - Math.log(a.za)) * e);
    V.rot = [lerpAng(a.ra[0], a.rb[0], e), a.ra[1] + (a.rb[1] - a.ra[1]) * e, 0]; V.z = z;
    if (curId === "ortho") { V.x = 0; V.y = 0; return; }
    var p = projFor(curId, {rot: V.rot, z: z, x: 0, y: 0})(a.ll);
    if (!p) return;
    V.x = a.s0[0] + (W / 2 - a.s0[0]) * e - p[0]; V.y = a.s0[1] + (H / 2 - a.s0[1]) * e - p[1];
  }
  // zoom level that shows ~2 m per pixel (slippy zoom ~16) at a point
  function cityZoom(ll) {
    var free = spec(curId).free, globe = curId === "ortho";
    var pr = projFor(curId, {rot: [-ll[0], globe || free ? -ll[1] : V.rot[1], 0], z: 1, x: 0, y: 0});
    var a = pr(ll), b = pr([ll[0] + 0.01, ll[1]]);
    if (!a || !b) return 20000;
    var px = Math.hypot(b[0] - a[0], b[1] - a[1]), m = d3.geoDistance(ll, [ll[0] + 0.01, ll[1]]) * 6371008.8;
    var want = 40075016.686 * Math.cos(ll[1] * D2R) / (256 * Math.pow(2, 15.6));
    return Math.max(1, Math.min(BLD_MAXZ * 0.9, (m / px) / want));
  }
  function flyToCity(ll, name) { if (name) toast("Flying to " + name + "…"); flyTo(ll, cityZoom(ll)); }
  // turn the map so the middle of the screen is on the projection's central meridian (far from it, buildings look sheared)
  function recentre() {
    if (curId === "ortho" || V.z < 20 || !curProj || anim) return;
    var c = geoAt(W / 2, H / 2); if (!c) return;
    var free = spec(curId).free, dl = ((c[0] + V.rot[0]) % 360 + 540) % 360 - 180;
    if (Math.abs(dl) < 0.3 && (!free || Math.abs(c[1] + V.rot[1]) < 0.3)) return;
    V.rot[0] = -c[0]; if (free) V.rot[1] = -c[1];
    var p = projFor(curId, {rot: V.rot, z: V.z, x: 0, y: 0})(c); if (!p) return;
    V.x = W / 2 - p[0]; V.y = H / 2 - p[1];
    syncSliders(); redraw();
  }
  function bldTarget() {
    if (selA1 && selA1.m.cap) return [[selA1.m.cap[1], selA1.m.cap[2]], selA1.m.cap[0]];
    var f = sel && data.byId[sel];
    if (!f) { var c = geoAt(W / 2, H / 2); f = c && countryAt(c); }
    if (f && f.m && f.m.cap) return [[f.m.cap[1], f.m.cap[2]], f.m.cap[0]];
    return [[BLD_CITIES[0][1], BLD_CITIES[0][2]], BLD_CITIES[0][0]];
  }
  function setBld(on, fly) {
    S.bld = !!on; save(); syncBldUI();
    if (!S.bld) { if (V.z > maxZoom()) animateView({rot: V.rot.slice(), z: maxZoom(), x: V.x * maxZoom() / V.z, y: V.y * maxZoom() / V.z}, 600); renderBldStatus({}); redraw(); return; }
    if (S.tab === "quiz") setTab("proj");
    var m = curProj && bldMpp(curProj);
    if (fly !== false && (!m || window.MESBld.zoomFor(m.mpp, m.c[1]) < window.MESBld.MINZ)) { var t = bldTarget(); flyToCity(t[0], t[1]); }
    redraw();
  }
  function syncBldUI() {
    var b = $("mp-bldbtn"); if (b) { b.classList.toggle("on", !!S.bld); b.setAttribute("aria-pressed", S.bld ? "true" : "false"); }
    var ck = $("mp-o-bld"); if (ck) ck.checked = !!S.bld;
    var row = $("mp-brow"); if (row) row.hidden = !S.bld;
    var bs = $("mp-bsrc"); if (bs) bs.value = S.bsrc;
    var bc = $("mp-bcol"); if (bc) bc.value = S.bcol;
  }
  function initBldUI() {
    var b = $("mp-bldbtn"); if (b) b.onclick = function () { setBld(!S.bld); };
    var ck = $("mp-o-bld"); if (ck) ck.onchange = function () { setBld(ck.checked); };
    var bs = $("mp-bsrc"); if (bs) bs.onchange = function () { S.bsrc = bs.value; save(); bldLast = ""; redraw(); };
    var bc = $("mp-bcol"); if (bc) bc.onchange = function () { S.bcol = bc.value; save(); bldLast = ""; redraw(); };
    var cs = $("mp-bcities");
    if (cs) { cs.innerHTML = BLD_CITIES.map(function (c, i) { return "<button type='button' class='mp-chip' data-bc='" + i + "'>" + esc(c[0]) + "</button>"; }).join(""); qa("[data-bc]", cs).forEach(function (el) { el.onclick = function () { var c = BLD_CITIES[+el.dataset.bc]; if (S.tab === "quiz") setTab("proj"); flyToCity([c[1], c[2]], c[0]); }; }); }
    syncBldUI();
  }

  /* ---------------- picking ---------------- */
  function geoAt(x, y) {
    if (!curProj || !curProj.invert) return null;
    var p = curProj.invert([x, y]); if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
    var back = curProj(p); if (!back || Math.abs(back[0] - x) > 2 || Math.abs(back[1] - y) > 2) return null;
    if (spec(curId).clip) { var r = curProj.rotate(); if (d3.geoDistance(p, [-r[0], -r[1]]) > spec(curId).clip * D2R) return null; }
    return p;
  }
  function inBounds(b, p) {
    if (p[1] < b[0][1] - 0.01 || p[1] > b[1][1] + 0.01) return false;
    if (b[0][0] <= b[1][0]) return p[0] >= b[0][0] - 0.01 && p[0] <= b[1][0] + 0.01;
    return p[0] >= b[0][0] || p[0] <= b[1][0];
  }
  function countryAt(p) {
    if (!p) return null;
    for (var i = 0; i < data.feats50.length; i++) { var f = data.feats50[i]; if (inBounds(f.b, p) && d3.geoContains(f, p)) return f; }
    return null;
  }
  function admin1At(p) {
    if (!p || !admin1 || !S.states) return null;
    for (var i = 0; i < admin1.length; i++) { var f = admin1[i]; if (inBounds(f.b, p) && d3.geoContains(f, p)) return f; }
    return null;
  }

  /* ---------------- pointer ---------------- */
  var ptrs = {};
  function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function onDown(e) {
    if (!data) return;
    if (S.tab === "stories") { if (SY) SY.toggle(); return; }
    cv.setPointerCapture(e.pointerId);
    var p = pos(e); ptrs[e.pointerId] = p;
    lastUserMove = performance.now(); inertia = null;
    if (anim && anim.kind === "view") anim = null;
    var ids = Object.keys(ptrs);
    if (ids.length === 2) { var a = ptrs[ids[0]], b = ptrs[ids[1]]; drag = {pinch: Math.hypot(a[0] - b[0], a[1] - b[1]), z0: V.z, x0: V.x, y0: V.y, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; return; }
    drag = {s: p, last: p, moved: false, rot0: V.rot.slice(), x0: V.x, y0: V.y, t: performance.now(), vx: 0, vy: 0};
    var g = geoAt(p[0], p[1]);
    if (S.tab === "truesize" && g) {
      for (var i = ghosts.length - 1; i >= 0; i--) if (d3.geoContains(ghosts[i].geo, g)) { drag.ghost = ghosts[i]; drag.goff = [ghosts[i].at[0] - g[0], ghosts[i].at[1] - g[1]]; ghosts.push(ghosts.splice(i, 1)[0]); break; }
    }
    if (S.tab === "dist" && curProj) {
      ["a", "b"].forEach(function (k) { var xy = curProj([DP[k][0], DP[k][1]]); if (xy && Math.hypot(xy[0] - p[0], xy[1] - p[1]) < 16) drag.pt = k; });
    }
  }
  function onMove(e) {
    var p = pos(e);
    if (ptrs[e.pointerId]) ptrs[e.pointerId] = p;
    if (!drag) { if (S.tab !== "stories") hoverAt(p); return; }
    lastUserMove = performance.now();
    if (drag.pinch) {
      var ids = Object.keys(ptrs); if (ids.length < 2) return;
      var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomTo(drag.z0 * d / drag.pinch, drag.mid, {z: drag.z0, x: drag.x0, y: drag.y0}); return;
    }
    var dx = p[0] - drag.last[0], dy = p[1] - drag.last[1];
    if (Math.hypot(p[0] - drag.s[0], p[1] - drag.s[1]) > 4) drag.moved = true;
    if (!drag.moved) return;
    var now = performance.now(), dtt = Math.max(1, now - drag.t);
    drag.t = now; drag.last = p;
    if (drag.ghost) { var gg = geoAt(p[0], p[1]); if (gg) { moveGhost(drag.ghost, [gg[0] + drag.goff[0], Math.max(-80, Math.min(80, gg[1] + drag.goff[1]))]); redraw(); } return; }
    if (drag.pt) { var gp = geoAt(p[0], p[1]); if (gp) { DP[drag.pt] = [gp[0], gp[1], ""]; renderDist(); redraw(); } return; }
    hideTip();
    var globe = curId === "ortho";
    if (!globe && V.z > 1.05) { V.x += dx; V.y += dy; redraw(); return; }
    var k = 180 / (curProj ? curProj.scale() * Math.PI : 300) * (globe ? 1 : 1.2);
    V.rot[0] += dx * k * (globe ? 1 : 1);
    if (spec(curId).free) V.rot[1] = Math.max(-89, Math.min(89, V.rot[1] - dy * k));
    drag.vx = dx * k / dtt * 1000; drag.vy = (spec(curId).free ? -dy * k : 0) / dtt * 1000;
    syncSliders(); redraw();
  }
  function onUp(e) {
    delete ptrs[e.pointerId];
    if (!drag) return;
    var d = drag; drag = null;
    if (d.pinch) { redraw(); return; }
    if (!d.moved) click(pos(e));
    else if (!d.ghost && !d.pt && curId === "ortho" && performance.now() - d.t < 80 && Math.hypot(d.vx, d.vy) > 20) { inertia = [d.vx, d.vy]; loop(); }
    if (d.ghost) renderGhosts();
    if (d.pt) renderDist();
    recentre();
    redraw();
  }
  function zoomTo(z, at, base) {
    base = base || V;
    z = Math.max(0.6, Math.min(maxZoom(), z));
    var cx = W / 2, cy = H / 2;
    if (curId !== "ortho") { V.x = at[0] - cx - z * (at[0] - cx - base.x) / base.z; V.y = at[1] - cy - z * (at[1] - cy - base.y) / base.z; }
    V.z = z;
    if (V.z <= 1.001 && curId !== "ortho") { V.x = 0; V.y = 0; }
    redraw();
  }
  function maxZoom() { return S.bld && S.tab !== "quiz" ? BLD_MAXZ : curId === "ortho" ? 8 : 24; }
  var BLD_MAXZ = 60000;
  function onWheel(e) {
    if (!data || S.tab === "stories") return;
    var fill = root.classList.contains("mp-filled") || document.fullscreenElement;
    if (!fill && !e.ctrlKey && !e.metaKey) { showNote("Hold Ctrl (or ⌘) and scroll to zoom, or use + / −"); return; }
    e.preventDefault(); lastUserMove = performance.now();
    zoomTo(V.z * Math.exp(-e.deltaY * 0.0022), pos(e));
    clearTimeout(onWheel.t); onWheel.t = setTimeout(recentre, 350);
  }
  function hoverAt(p) {
    if (!curProj || anim) return;
    var g = geoAt(p[0], p[1]);
    var a1 = admin1At(g), f = countryAt(g);
    var h = a1 || f;
    if (h !== hover) { hover = h; redraw(); }
    if (!h || (quiz && quiz.live)) { hideTip(); cv.style.cursor = drag ? "grabbing" : "grab"; return; }
    cv.style.cursor = "pointer";
    var tip = $("mp-tip"), m = h.m, html;
    if (a1) html = "<b>" + esc(m.n) + "</b> <small>" + esc(m.t || "") + ", " + esc(h.country || "") + "</small>" + (m.cap ? "<br>Capital: " + esc(m.cap[0]) : "");
    else html = "<b>" + L.flag(m.a2) + " " + esc(m.n) + "</b>" + (m.cap ? "<br>Capital: " + esc(m.cap[0]) : "") + (m.p ? "<br>" + L.fmtBig(m.p) + " people" : "");
    if (S.tab === "truesize") html += "<br><small>Click to add a copy you can drag</small>";
    tip.innerHTML = html; tip.hidden = false;
    var tx = Math.min(W - tip.offsetWidth - 6, p[0] + 14), ty = p[1] + 16;
    if (ty + tip.offsetHeight > H) ty = p[1] - tip.offsetHeight - 10;
    tip.style.left = Math.max(4, tx) + "px"; tip.style.top = Math.max(4, ty) + "px";
  }
  function hideTip() { $("mp-tip").hidden = true; }
  function click(p) {
    var g = geoAt(p[0], p[1]);
    if (S.tab === "dist") { if (g) { DP[DP.next] = [g[0], g[1], ""]; DP.next = DP.next === "a" ? "b" : "a"; renderDist(); redraw(); } return; }
    var a1 = admin1At(g), f = countryAt(g);
    if (quiz && quiz.live && quiz.q && quiz.q.kind === "find") { if (f) answerFind(f); return; }
    if (S.tab === "truesize") {
      /* copy what the tooltip names (a state / province when one is under the pointer, else the country), put it right beside its
         home and frame both, so the copy is on screen at any zoom (it used to copy the whole country 12° away: off screen in a city) */
      var tf = a1 || f; if (!tf) return;
      var tb = tf.b || d3.geoBounds(tf), span = Math.max(0.02, Math.min(40, (tb[1][0] - tb[0][0] + 360) % 360 || 0.02));
      var gh = addGhost(a1 ? "a1:" + (a1.m.c || a1.m.n) : f.id, [tf.lab[0] + span * 1.15, tf.lab[1]], a1 || null);
      if (gh) focusFeature({type: "Feature", lab: [tf.lab[0] + span * 0.575, tf.lab[1]], geometry: {type: "GeometryCollection", geometries: [tf.geometry, gh.geo.geometry]}}, true, 0.7);
      return;
    }
    if (a1) { selA1 = a1; select(countryIdByA3(a1.m.a3)); return; }
    selA1 = null;
    if (f) select(f.id); else { sel = null; renderInfo(); redraw(); }
  }
  function countryIdByA3(a3) { var f = data.list.filter(function (x) { return x.m.a3 === a3; })[0]; return f ? f.id : null; }

  /* ---------------- selection + info card ---------------- */
  function select(id, fly) {
    sel = id; var f = data.byId[id];
    if (f) { pulses.push({p: f.m.cap ? [f.m.cap[1], f.m.cap[2]] : f.lab, t0: performance.now(), c: pal().sel}); }
    renderInfo(); redraw();
    if (fly && f) focusFeature(f, S.tab !== "proj");
    qa(".mp-crow").forEach(function (r) { r.classList.toggle("on", r.dataset.id === id); });
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function stat(k, v) { return "<div class='mp-stat'><span>" + k + "</span><b>" + v + "</b></div>"; }
  function renderInfo() {
    var box = $("mp-info");
    if (!sel || !data.byId[sel] || S.tab === "truesize" || S.tab === "dist" || (quiz && quiz.live)) { box.hidden = true; return; }
    var f = data.byId[sel], m = f.m, u = S.unit === "mi" ? "mi" : "km";
    var dens = m.p && f.area ? m.p / (u === "mi" ? f.area / 2.589988 : f.area) : 0;
    var h = "<button type='button' class='mp-x' id='mp-infox' aria-label='Close'>×</button>";
    h += "<div class='mp-ihead'><span class='mp-flag'>" + L.flag(m.a2) + "</span><div><h3>" + esc(m.n) + "</h3>" + (m.ln && m.ln !== m.n ? "<small>" + esc(m.ln) + "</small>" : "") + "</div></div>";
    h += "<div class='mp-stats'>";
    if (m.cap) {
      var day = L.isDay([m.cap[1], m.cap[2]], new Date());
      h += stat("Capital", esc(m.cap[0]) + (m.alt ? " <small>(also " + m.alt.map(function (a) { return esc(a[0]); }).join(", ") + ")</small>" : "") + " <small title='At the capital right now'>" + (day ? "☀️ day now" : "🌙 night now") + "</small>");
    }
    if (m.p) h += stat("Population (2019 est.)", L.fmtInt(m.p));
    if (f.area) h += stat("Area (from the map outline)", "≈ " + L.fmtArea(f.area, u));
    if (dens) h += stat("People per " + u + "²", L.fmtInt(dens));
    if (m.c) h += stat("Continent / region", esc(m.c) + (m.s ? " · " + esc(m.s) : ""));
    if (m.g) h += stat("GDP (2019)", "US$ " + L.fmtBig(m.g * 1e6) + (m.p ? " <small>($" + L.fmtInt(m.g * 1e6 / m.p) + " per person)</small>" : ""));
    if (m.cap) h += stat("Capital coordinates", Math.abs(m.cap[2]).toFixed(2) + "°" + (m.cap[2] >= 0 ? "N" : "S") + ", " + Math.abs(m.cap[1]).toFixed(2) + "°" + (m.cap[1] >= 0 ? "E" : "W"));
    if (m.a3) h += stat("Codes", esc(m.a2 || "") + " · " + esc(m.a3));
    h += "</div>";
    // states / provinces
    var a3 = m.a3, has = Object.keys(admin1Countries).length ? !!admin1Countries[a3] : ["USA", "CAN", "AUS", "BRA", "CHN", "IND", "IDN", "RUS", "ZAF"].indexOf(a3) >= 0;
    if (has) {
      if (!admin1) h += "<p class='mp-imore'><button type='button' class='mp-btn' id='mp-ishow'>Show its states / provinces and their capitals</button></p>";
      else {
        var rows = admin1.filter(function (x) { return x.m.a3 === a3; });
        h += "<details class='mp-subs'" + (selA1 ? " open" : "") + "><summary>" + rows.length + " states / provinces / regions and their capitals</summary><div class='mp-sublist'>";
        rows.forEach(function (x, i) { h += "<button type='button' data-a1='" + admin1.indexOf(x) + "'" + (x === selA1 ? " class='on'" : "") + "><b>" + esc(x.m.n) + "</b><span>" + esc(x.m.cap ? x.m.cap[0] : "") + "</span></button>"; });
        h += "</div></details>";
      }
    }
    h += "<p class='mp-ilinks'><a href='https://en.wikipedia.org/wiki/" + encodeURIComponent(m.n.replace(/ /g, "_")) + "' target='_blank' rel='noopener'>Wikipedia ↗</a> · <button type='button' class='mp-lnk' id='mp-ifly'>Zoom to it</button> · <button type='button' class='mp-lnk' id='mp-ilink'>Copy link</button>" + (S.tab !== "truesize" ? " · <button type='button' class='mp-lnk' id='mp-its'>Compare its true size</button>" : "") + "</p>";
    box.innerHTML = h; box.hidden = false;
    $("mp-infox").onclick = function () { sel = null; selA1 = null; renderInfo(); redraw(); };
    $("mp-ifly").onclick = function () { focusFeature(f, true); };
    $("mp-ilink").onclick = function () { copyLink({c: m.a3}); };
    if ($("mp-its")) $("mp-its").onclick = function () { setTab("truesize"); addGhost(f.id); };
    if ($("mp-ishow")) $("mp-ishow").onclick = function () { S.states = true; $("mp-o-states").checked = true; save(); loadAdmin1(); var b = $("mp-stbtn"); if (b) { b.classList.add("on"); b.setAttribute("aria-pressed", "true"); } };
    qa("[data-a1]", box).forEach(function (b) { b.onclick = function () { selA1 = admin1[+b.dataset.a1]; renderInfo(); redraw(); if (selA1.m.cap) pulses.push({p: [selA1.m.cap[1], selA1.m.cap[2]], t0: performance.now(), c: "#1c7ed6"}); focusFeature(selA1, true); loop(); }; });
  }

  /* ---------------- true size ---------------- */
  var GHOST_COL = ["#e8590c", "#7048e8", "#0ca678", "#d6336c", "#1c7ed6", "#f59f00", "#ae3ec9", "#2f9e44"];
  function addGhost(id, at, feat) {
    var f = feat || data.byId[id]; if (!f) return null;
    if (f.area == null) f.area = d3.geoArea(f) * L.R * L.R;   // states / provinces
    var home = f.lab.slice();
    var gh = {id: id, home: home, at: home.slice(), col: GHOST_COL[ghosts.length % GHOST_COL.length], f: f};
    moveGhost(gh, at || [home[0] + 12, Math.max(-60, Math.min(60, home[1] * 0.5))]);
    ghosts.push(gh); renderGhosts(); redraw();
    return gh;
  }
  function moveGhost(gh, at) { gh.at = at; gh.geo = {type: "Feature", geometry: L.mapCoords(gh.f.geometry, L.mover(gh.home, at))}; }
  function drawGhosts(g, path, proj, P) {
    ghosts.forEach(function (gh) {
      var home = gh.f;
      g.beginPath(); path(home); g.setLineDash([4, 3]); g.strokeStyle = gh.col; g.lineWidth = 1.4; g.stroke(); g.setLineDash([]);
      g.beginPath(); path(gh.geo); g.fillStyle = gh.col; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; g.strokeStyle = gh.col; g.lineWidth = 2; g.stroke();
      var gb = d3.geoPath(proj).bounds(gh.geo), xy = visible(proj, gh.at);
      if (xy && isFinite(gb[1][1]) && gb[1][1] - gb[0][1] < H * 0.8) xy = [xy[0], Math.min(H - 16, gb[1][1] + 16)];
      if (xy) {
        var k = curId === "mercator" ? L.mercArea(gh.at[1]) / L.mercArea(gh.home[1]) : 1;
        var lab = gh.f.m.n + (curId === "mercator" ? " · drawn " + (k >= 1 ? k.toFixed(k < 10 ? 1 : 0) + "×" : "1/" + (1 / k).toFixed(1 / k < 10 ? 1 : 0)) + " vs home" : "");
        g.font = "700 12.5px system-ui,sans-serif"; var w = g.measureText(lab).width;
        g.fillStyle = P.d ? "rgba(15,20,28,.85)" : "rgba(255,255,255,.92)"; roundRect(g, xy[0] - w / 2 - 7, xy[1] - 11, w + 14, 22, 11); g.fill();
        g.strokeStyle = gh.col; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = P.txt; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(lab, xy[0], xy[1]);
      }
    });
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function renderGhosts() {
    var box = $("mp-tslist"); if (!box) return;
    if (!ghosts.length) { box.innerHTML = "<p class='tu-note'>No copies yet. Click a country on the map, pick one above or try an example.</p>"; return; }
    box.innerHTML = ghosts.map(function (gh, i) {
      var m = gh.f.m, kHome = L.mercArea(gh.home[1]), kHere = L.mercArea(gh.at[1]);
      return "<div class='mp-ghost'><span class='mp-sw' style='background:" + gh.col + "'></span><div><b>" + (m.a2 ? L.flag(m.a2) + " " : "") + esc(m.n) + (gh.f.country ? ", " + esc(gh.f.country) : "") + "</b> <small>real area ≈ " + L.fmtArea(gh.f.area, S.unit === "mi" ? "mi" : "km") + "</small><br><small>On Mercator: drawn " + kHome.toFixed(1) + "× too big at home (" + Math.abs(gh.home[1]).toFixed(0) + "°" + (gh.home[1] >= 0 ? "N" : "S") + "), " + kHere.toFixed(1) + "× where it is now (" + Math.abs(gh.at[1]).toFixed(0) + "°" + (gh.at[1] >= 0 ? "N" : "S") + ")</small></div><button type='button' class='mp-x' data-rm='" + i + "' aria-label='Remove " + esc(m.n) + "'>×</button></div>";
    }).join("");
    qa("[data-rm]", box).forEach(function (b) { b.onclick = function () { ghosts.splice(+b.dataset.rm, 1); renderGhosts(); redraw(); }; });
  }
  var TS_PRE = [
    ["Greenland vs Africa", [["304", [20, 3]]]],
    ["Russia at the equator", [["643", [95, 0]]]],
    ["Canada vs USA", [["124", [-100, 30]]]],
    ["Antarctica? Australia at the pole", [["036", [0, 72]]]],
    ["UK at the equator", [["826", [15, 0]]]],
    ["DR Congo over Europe", [["180", [12, 50]]]],
    ["Brazil over Russia", [["076", [90, 58]]]],
    ["India over the USA", [["356", [-98, 40]]]]
  ];

  /* ---------------- distances ---------------- */
  function drawRoute(g, path, proj, P) {
    var a = [DP.a[0], DP.a[1]], b = [DP.b[0], DP.b[1]];
    g.beginPath(); path({type: "LineString", coordinates: L.rhumbPoints(a, b, 240)}); g.setLineDash([7, 5]); g.strokeStyle = P.d ? "#ffa94d" : "#e8590c"; g.lineWidth = 2.4; g.stroke(); g.setLineDash([]);
    g.beginPath(); path({type: "LineString", coordinates: [a, b]}); g.strokeStyle = P.d ? "#74c0fc" : "#1971c2"; g.lineWidth = 3.2; g.stroke();
    // moving plane dot along the great circle
    var ip = d3.geoInterpolate(a, b), tt = (frameT / 4000) % 1, pt = visible(proj, ip(tt));
    if (pt) { g.beginPath(); g.arc(pt[0], pt[1], 4.5, 0, 7); g.fillStyle = "#fff"; g.fill(); g.strokeStyle = "#1971c2"; g.lineWidth = 2; g.stroke(); needDraw = true; loop(); }
    [["A", a, DP.a[2]], ["B", b, DP.b[2]]].forEach(function (o) {
      var xy = visible(proj, o[1]); if (!xy) return;
      g.beginPath(); g.arc(xy[0], xy[1], 9, 0, 7); g.fillStyle = o[0] === "A" ? "#2f9e44" : "#c92a2a"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
      g.fillStyle = "#fff"; g.font = "700 11px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(o[0], xy[0], xy[1] + 0.5);
      if (o[2]) textBox(g, o[2], xy[0], xy[1] - 18, 12, P, 700, []);
    });
  }
  function fmtLL(p) { return Math.abs(p[1]).toFixed(2) + "°" + (p[1] >= 0 ? "N" : "S") + " " + Math.abs(p[0]).toFixed(2) + "°" + (p[0] >= 0 ? "E" : "W"); }
  function renderDist() {
    var out = $("mp-dout"); if (!out) return;
    var a = [DP.a[0], DP.a[1]], b = [DP.b[0], DP.b[1]], u = S.unit;
    var gc = L.dist(a, b), rh = L.rhumb(a, b), brg = L.bearing(a, b);
    var hrs = gc / 880 + 0.5;
    $("mp-da").value = DP.a[2] || fmtLL(a); $("mp-db").value = DP.b[2] || fmtLL(b);
    out.innerHTML = "<div class='mp-dres'><div class='mp-dcard mp-gc'><span>Great circle (shortest)</span><b>" + L.fmtKm(gc, u) + "</b><small>Start heading " + brg.toFixed(0) + "° " + L.compass(brg) + "</small></div>" +
      "<div class='mp-dcard mp-rh'><span>Rhumb line (constant compass heading)</span><b>" + L.fmtKm(rh.km, u) + "</b><small>Heading " + rh.bearing.toFixed(0) + "° " + L.compass(rh.bearing) + " all the way · " + (gc > 1 ? "+" + ((rh.km / gc - 1) * 100).toFixed(1) + "%" : "") + "</small></div>" +
      "<div class='mp-dcard'><span>Flight time (about 880 km/h + 30 min)</span><b>" + Math.floor(hrs) + " h " + Math.round((hrs % 1) * 60) + " min</b><small>Antipode of A: " + fmtLL([a[0] > 0 ? a[0] - 180 : a[0] + 180, -a[1]]) + "</small></div></div>" +
      "<p class='tu-note'>The <b style='color:#1971c2'>solid line</b> is the great circle, the <b style='color:#e8590c'>dashed line</b> the rhumb line. On Mercator the rhumb line is straight; on the gnomonic map the great circle is straight; on the globe you can see the great circle really is the shorter one.</p>";
  }
  function cityLookup(txt) {
    var q = L.norm(txt); if (!q) return null;
    var best = null;
    data.list.forEach(function (f) {
      var m = f.m; if (!m.cap) return;
      if (L.norm(m.cap[0]) === q || L.norm(m.cap[0] + ", " + m.n) === q) best = best || [m.cap[1], m.cap[2], m.cap[0]];
    });
    if (!best && admin1) admin1.forEach(function (f) { if (f.m.cap && L.norm(f.m.cap[0]) === q) best = best || [f.m.cap[1], f.m.cap[2], f.m.cap[0]]; });
    if (!best) data.list.forEach(function (f) { var m = f.m; if (m.cap && L.norm(m.n) === q) best = best || [m.cap[1], m.cap[2], m.cap[0]]; });
    if (!best) { var mm = txt.match(/(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?[ ,]+(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?/i); if (mm) { var la = +mm[1] * (/s/i.test(mm[2] || "") ? -1 : 1), lo = +mm[3] * (/w/i.test(mm[4] || "") ? -1 : 1); if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) best = [lo, la, ""]; } }
    return best;
  }

  /* ---------------- quiz ---------------- */
  var QREG = ["World", "Africa", "Asia", "Europe", "North America", "South America", "Oceania"];
  function quizPool() {
    return data.list.filter(function (f) {
      var m = f.m; if (!m.cap || !m.p || m.c === "Antarctica" || m.c === "Seven seas (open ocean)") return false;
      if (S.qreg !== "World" && m.c !== S.qreg) return false;
      if (S.qmode === "find" && !S.small && f.area < 9000) return false;
      if (m.p < 60000) return false;
      return true;
    });
  }
  function startQuiz() {
    if (S.qmode === "scap" && !admin1) { loadAdmin1(); toast("Loading states and provinces… press Start again in a moment."); return; }
    var r = L.rng((Date.now() % 1e9) + 7), pool;
    if (S.qmode === "scap") pool = admin1.filter(function (f) { return f.m.cap && (S.qreg === "World" || f.m.a3 === S.qreg); });
    else pool = quizPool();
    if (pool.length < 4) { toast("Not enough places in that region."); return; }
    quiz = {live: true, r: r, pool: pool, list: L.shuffle(pool, r).slice(0, 10), i: 0, score: 0, streak: 0, best: 0, mark: [], answered: false};
    sel = null; selA1 = null; renderInfo();
    if (S.qp === "ortho") goProj("ortho"); else goProj(S.qp);
    nextQ();
  }
  function nextQ() {
    var Qd = quiz; Qd.mark = []; Qd.answered = false;
    if (Qd.i >= Qd.list.length) { endQuiz(); return; }
    var f = Qd.list[Qd.i], kind = S.qmode, q = {kind: kind, f: f};
    var sameReg = function (x) { return x.m.c === f.m.c || x.m.a3 === f.m.a3; };
    if (kind === "capital") { q.text = "What is the capital of " + L.flag(f.m.a2) + " <b>" + esc(f.m.n) + "</b>?"; q.opts = L.choices(f, Qd.pool, 4, Qd.r, sameReg).map(function (x) { return {f: x, t: x.m.cap[0]}; }); }
    else if (kind === "which") { q.text = "Which country is highlighted?"; q.opts = L.choices(f, Qd.pool, 4, Qd.r, sameReg).map(function (x) { return {f: x, t: L.flag(x.m.a2) + " " + x.m.n}; }); Qd.mark = [{id: f.id, c: "#f59f00"}]; focusFeature(f, true); }
    else if (kind === "scap") { q.text = "What is the capital of <b>" + esc(f.m.n) + "</b> <small>(" + esc(f.country) + ")</small>?"; q.opts = L.choices(f, Qd.pool, 4, Qd.r, function (x) { return x.m.a3 === f.m.a3; }).map(function (x) { return {f: x, t: x.m.cap[0]}; }); selA1 = f; focusFeature(f, true); }
    else { q.text = "Where is " + L.flag(f.m.a2) + " <b>" + esc(f.m.n) + "</b>? Click it on the map."; }
    Qd.q = q; renderQuiz(); redraw();
  }
  function renderQuiz() {
    var box = $("mp-qbox"), Qd = quiz;
    if (!Qd) { box.innerHTML = "<p class='tu-note'>Pick a game and a region, then press <b>Start</b>. 10 questions a round; your best score is kept on this device.</p>"; return; }
    if (!Qd.live) return;
    var q = Qd.q, h = "<div class='mp-qtop'><span>Question " + (Qd.i + 1) + " of " + Qd.list.length + "</span><span>Score " + Qd.score + (Qd.streak > 1 ? " · 🔥 " + Qd.streak + " in a row" : "") + "</span></div><p class='mp-qtext'>" + q.text + "</p>";
    if (q.opts) h += "<div class='mp-qopts'>" + q.opts.map(function (o, i) { return "<button type='button' data-o='" + i + "'>" + esc(o.t).replace(/&lt;/g, "<") + "</button>"; }).join("") + "</div>";
    h += "<div class='mp-qfb' id='mp-qfb' aria-live='polite'></div><div class='mp-qact'><button type='button' class='mp-btn' id='mp-qskip'>" + (Qd.answered ? "Next →" : "Skip") + "</button> <button type='button' class='mp-lnk' id='mp-qstop'>Stop</button></div>";
    box.innerHTML = h;
    qa("[data-o]", box).forEach(function (b) { b.onclick = function () { answerOpt(+b.dataset.o, b); }; });
    $("mp-qskip").onclick = function () { if (!Qd.answered) { reveal(false); } else { Qd.i++; nextQ(); } };
    $("mp-qstop").onclick = function () { quiz = null; selA1 = null; renderQuiz(); renderInfo(); redraw(); };
  }
  function feedback(ok, txt) {
    var Qd = quiz; Qd.answered = true;
    if (ok) { Qd.score++; Qd.streak++; } else Qd.streak = 0;
    var fb = $("mp-qfb"); fb.className = "mp-qfb " + (ok ? "ok" : "no"); fb.innerHTML = txt;
    $("mp-qskip").textContent = Qd.i + 1 >= Qd.list.length ? "See my score →" : "Next →";
    if (ok) setTimeout(function () { if (quiz === Qd && Qd.answered && Qd.live) { Qd.i++; nextQ(); } }, 1400);
  }
  function answerFind(f) {
    var Qd = quiz; if (Qd.answered) return;
    var right = Qd.q.f, ok = f.id === right.id;
    Qd.mark = [{id: right.id, c: "#2f9e44"}]; if (!ok) Qd.mark.push({id: f.id, c: "#e03131"});
    pulses.push({p: right.lab, t0: performance.now(), c: "#2f9e44"});
    var km = L.dist(f.lab, right.lab);
    feedback(ok, ok ? "✓ Yes! That is " + esc(right.m.n) + "." : "✗ That is " + esc(f.m.n) + ". " + esc(right.m.n) + " is the green one, about " + L.fmtKm(km, S.unit) + " away.");
    if (!ok) focusFeature(right, false);
    redraw();
  }
  function answerOpt(i, btn) {
    var Qd = quiz; if (Qd.answered) return;
    var o = Qd.q.opts[i], right = Qd.q.f, ok = o.f === right;
    qa("[data-o]").forEach(function (b, j) { b.disabled = true; if (Qd.q.opts[j].f === right) b.classList.add("ok"); });
    if (!ok) btn.classList.add("no");
    if (S.qmode === "which") Qd.mark = [{id: right.id, c: "#2f9e44"}];
    if (S.qmode === "capital") { Qd.mark = [{id: right.id, c: "#2f9e44"}]; pulses.push({p: [right.m.cap[1], right.m.cap[2]], t0: performance.now(), c: "#2f9e44"}); focusFeature(right, true); }
    var name = S.qmode === "scap" ? right.m.cap[0] : (S.qmode === "which" ? right.m.n : right.m.cap[0]);
    feedback(ok, ok ? "✓ Right: " + esc(name) + "." : "✗ It is " + esc(name) + ".");
    redraw();
  }
  function reveal() {
    var Qd = quiz, right = Qd.q.f;
    if (Qd.q.kind === "find") { Qd.mark = [{id: right.id, c: "#2f9e44"}]; focusFeature(right, false); pulses.push({p: right.lab, t0: performance.now(), c: "#2f9e44"}); feedback(false, "It is the green one: " + esc(right.m.n) + "."); }
    else { var j = Qd.q.opts.map(function (o) { return o.f; }).indexOf(right); answerOpt(j, qa("[data-o]")[j]); }
    redraw();
  }
  function endQuiz() {
    var Qd = quiz; Qd.live = false; Qd.mark = []; selA1 = null;
    var key = KEY + ":best:" + S.qmode + ":" + S.qreg, best = 0;
    try { best = +localStorage.getItem(key) || 0; if (Qd.score > best) localStorage.setItem(key, Qd.score); } catch (e) {}
    var msg = Qd.score === 10 ? "Perfect! 🌍" : Qd.score >= 8 ? "Excellent!" : Qd.score >= 5 ? "Good going!" : "Keep practising!";
    $("mp-qbox").innerHTML = "<div class='mp-qend'><b>" + Qd.score + " / " + Qd.list.length + "</b><p>" + msg + (Qd.score > best ? " New best for this game." : " Best: " + best + " / 10.") + "</p><button type='button' class='mp-btn mp-pri' id='mp-qagain'>Play again</button></div>";
    $("mp-qagain").onclick = startQuiz;
    redraw();
  }

  /* ---------------- UI ---------------- */
  function toast(t) { var el = $("mp-toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, 2600); }
  function showNote(t) { var el = $("mp-note"); el.textContent = t; el.classList.add("on"); clearTimeout(showNote.t); showNote.t = setTimeout(function () { el.classList.remove("on"); }, 1600); }
  function copyLink(extra) {
    var u = new URL(location.origin + location.pathname);
    u.searchParams.set("tab", S.tab); if (S.tab === "proj") u.searchParams.set("p", S.p);
    if (extra && extra.c) u.searchParams.set("c", extra.c);
    var s = u.toString();
    (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(function () { toast("Link copied"); }, function () { prompt("Copy this link:", s); });
  }
  function updateBadge() {
    var b = $("mp-badge"), id = anim && anim.kind === "morph" ? anim.b : curId, p = L.proj(id);
    var txt = p ? p.n : "";
    if (anim && anim.kind === "morph") txt = (L.proj(anim.a) || {}).n + " → " + txt;
    if (b.textContent !== txt) b.textContent = txt;
  }
  function syncSliders() {
    var lo = $("mp-lon"), la = $("mp-lat");
    if (lo) { var v = ((-V.rot[0] + 540) % 360) - 180; lo.value = Math.round(v); $("mp-lonv").textContent = Math.round(v) + "°"; }
    if (la) { la.value = Math.round(-V.rot[1]); $("mp-latv").textContent = Math.round(-V.rot[1]) + "°"; la.disabled = !spec(curId).free; }
  }
  function tabProj(tab) { return tab === "globe" ? "ortho" : tab === "countries" ? S.ep : tab === "truesize" ? S.tp : tab === "dist" ? S.dp : tab === "quiz" ? S.qp : S.p; }
  function setTab(tab, first) {
    if (TABS.indexOf(tab) < 0) tab = "proj";
    S.tab = tab; save();
    qa(".mp-tabs [data-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false"); });
    qa("[data-panel]").forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    if (tab !== "quiz" && quiz) { quiz = null; renderQuiz(); }
    if (tab === "proj") { buildThumbs(); syncPbar(); }
    if (tab === "countries") renderTable();
    if (tab === "truesize") renderGhosts();
    if (tab === "dist") renderDist();
    if (tab === "quiz") renderQuiz();
    renderInfo(); renderLegend();
    root.setAttribute("data-tab", tab);
    if (SY) { if (tab === "stories") SY.enter(); else SY.leave(); }
    if (CT) { if (tab === "city") { var lk = ctLink || (first === true && window.MESMapCity && CT.parse(Q0.get("at"), Q0.get("m"), Q0.get("sun"))) || null; ctLink = null; anim = null; hideTip(); setTimeout(function () { CT.enter(lk); }, 0); } else CT.leave(); }
    if (tab === "stories" || tab === "city") { anim = null; lastH = null; resize(); return; }
    var id = tabProj(tab), vb = {rot: V.rot.slice(), z: 1, x: 0, y: 0};
    if (tab === "truesize" && !ghosts.length && first !== "keep") { addGhost("304", [20, 3]); }
    if (tab === "globe" && Math.abs(vb.rot[1]) < 1) vb.rot[1] = -18;
    if (tab === "dist") { var mid = d3.geoInterpolate([DP.a[0], DP.a[1]], [DP.b[0], DP.b[1]])(0.5); vb.rot = [-mid[0], spec(id).free ? -mid[1] : 0, 0]; }
    if (first === true) { curId = id; V = vb; lastH = !lastH; resizeIfNeeded(); syncSliders(); redraw(); return; }
    goProj(id, {view: vb});
    lastH = null; setTimeout(resizeIfNeeded, 0);
  }
  var thumbsBuilt = false;
  function buildThumbs() {
    var grid = $("mp-pgrid");
    if (!thumbsBuilt) {
      thumbsBuilt = true;
      var fams = ["pcyl", "cyl", "comp", "az", "conic", "poly"];
      grid.innerHTML = fams.map(function (fam) {
        var items = PROJ_OK.filter(function (p) { return p.fam === fam; }); if (!items.length) return "";
        return "<div class='mp-fam'><h4>" + L.FAM[fam] + "</h4><div class='mp-thumbs'>" + items.map(function (p) {
          return "<button type='button' class='mp-th' data-p='" + p.id + "' title='" + esc(p.n) + "'>" + popTag(p.id) + "<canvas width='176' height='100' aria-hidden='true'></canvas><span>" + esc(p.n.replace(/ \(.*\)/, "")) + "</span><i class='mp-k mp-k-" + p.keeps + "'>" + ({conformal: "angles", "equal-area": "area", equidistant: "distance", compromise: "balance", gnomonic: "routes", none: "view"})[p.keeps] + "</i></button>";
        }).join("") + "</div></div>";
      }).join("");
      qa(".mp-th", grid).forEach(function (b) { b.onclick = function () { stopTour(); pickProj(b.dataset.p); }; });
      // draw thumbnails progressively
      var list = qa(".mp-th canvas", grid), i = 0;
      (function next() { if (i >= list.length) return; drawThumb(list[i], list[i].parentNode.dataset.p); i++; setTimeout(next, 16); })();
    }
    qa(".mp-th", grid).forEach(function (b) { b.classList.toggle("on", b.dataset.p === S.p); b.setAttribute("aria-pressed", b.dataset.p === S.p ? "true" : "false"); });
    renderProjInfo();
  }
  function drawThumb(c, id) {
    var g = c.getContext("2d"), P = pal(), p = build(id), w = c.width, h = c.height;
    var r = rotFor(id, [0, 0, 0]); p.rotate(r).fitExtent([[4, 4], [w - 4, h - 4]], SPHERE);
    var path = d3.geoPath(p, g); g.clearRect(0, 0, w, h);
    g.beginPath(); path(SPHERE); g.fillStyle = P.ocean1; g.fill();
    g.beginPath(); path(d3.geoGraticule().step([30, 30])()); g.strokeStyle = P.grat; g.lineWidth = 0.5; g.stroke();
    g.beginPath(); data.feats110.forEach(function (f) { path(f); }); g.fillStyle = P.d ? "#9aa5ae" : "#7f9a6e"; g.fill();
    g.beginPath(); path(SPHERE); g.strokeStyle = P.rim; g.lineWidth = 1; g.stroke();
    projCache[id] = null; delete projCache[id]; // thumbnails used their own fit
  }
  function popTag(id) { var c = (L.COMMON || {})[id]; return c ? "<b class='mp-pop'>" + (c[0] === 1 ? "★ Most used" : "☆ Common") + "</b>" : ""; }
  /* projection picker on the map itself (Projections tab): searchable list, most used first, ‹ › step through them */
  function pbarIds() { var C = L.COMMON || {}; var pop = PROJ_OK.filter(function (p) { return C[p.id]; }).sort(function (a, b) { return C[a.id][0] - C[b.id][0]; }); return pop.concat(PROJ_OK.filter(function (p) { return !C[p.id]; })).map(function (p) { return p.id; }); }
  function syncPbar() {
    var sel = $("mp-psel"), C = L.COMMON || {}; if (!sel) return;
    if (!sel.options.length) {
      var pop = PROJ_OK.filter(function (p) { return C[p.id]; }).sort(function (a, b) { return C[a.id][0] - C[b.id][0]; });
      var h = "<optgroup label='Most used'>" + pop.map(function (p) { return "<option value='" + p.id + "' data-search='common popular most used'>" + (C[p.id][0] === 1 ? "★ " : "☆ ") + esc(p.n) + "</option>"; }).join("") + "</optgroup>";
      ["pcyl", "cyl", "comp", "az", "conic", "poly"].forEach(function (fam) {
        var it = PROJ_OK.filter(function (p) { return p.fam === fam && !C[p.id]; }); if (!it.length) return;
        h += "<optgroup label='" + esc(L.FAM[fam]) + "'>" + it.map(function (p) { return "<option value='" + p.id + "'>" + esc(p.n) + "</option>"; }).join("") + "</optgroup>";
      });
      sel.innerHTML = h;
      sel.onchange = function () { stopTour(); pickProj(sel.value); };
      var step = function (d) { var ids = pbarIds(), i = ids.indexOf(S.p); stopTour(); pickProj(ids[(i + d + ids.length) % ids.length]); };
      $("mp-pprev").onclick = function () { step(-1); }; $("mp-pnext").onclick = function () { step(1); };
      if (window.MESSelect) try { MESSelect.enhance(sel, {placeholder: "Search projections…", noun: "projections"}); } catch (e) {}
    }
    sel.value = S.p;
    var c = C[S.p], tag = $("mp-ppop");
    if (tag) { tag.hidden = !c; if (c) { tag.textContent = c[0] === 1 ? "★ Most used map in the world" : "☆ Common"; tag.title = c[1]; tag.classList.toggle("is-common", c[0] !== 1); } }
  }
  function pickProj(id) {
    S.p = id; save(); syncPbar();
    qa(".mp-th").forEach(function (b) { b.classList.toggle("on", b.dataset.p === id); b.setAttribute("aria-pressed", b.dataset.p === id ? "true" : "false"); });
    renderProjInfo();
    var vb = {rot: [V.rot[0], spec(id).free ? V.rot[1] : 0, 0], z: 1, x: 0, y: 0};
    if (id === "albers" || id === "lcc") vb.rot[0] = 96;
    goProj(id, {view: vb});
  }
  function renderProjInfo() {
    var p = L.proj(S.p), box = $("mp-pinfo"); if (!p || !box) return;
    var yr = p.y < 0 ? (-p.y) + " BC" : (p.y < 1500 ? "about " + p.y : p.y);
    var h = "<h3>" + esc(p.n) + "</h3><p class='mp-pmeta'><span class='mp-k mp-k-" + p.keeps + "'>" + esc(L.KEEPS[p.keeps]) + "</span> <span class='mp-tag'>" + esc(L.FAM[p.fam]) + "</span> <span class='mp-tag'>" + esc(p.by) + ", " + yr + "</span></p>";
    var cm = (L.COMMON || {})[p.id]; if (cm) h += "<p class='mp-pcom'>" + (cm[0] === 1 ? "★ " : "☆ ") + esc(cm[1]) + "</p>";
    h += "<p>" + esc(p.note) + "</p><p><b>Good for:</b> " + esc(p.use) + "</p>";
    var gr = greenland(p.id); if (gr) h += "<p class='mp-gr'>On this map <b>Greenland is drawn " + gr + "</b> the size of Africa. On the globe it is <b>7%</b> (2.2 vs 30.3 million km²).</p>";
    box.innerHTML = h;
  }
  var grCache = {};
  function greenland(id) {
    if (grCache[id]) return grCache[id];
    try {
      var p = build(id); p.rotate(rotFor(id, [0, 0, 0])).fitExtent([[0, 0], [1000, 600]], SPHERE);
      var pp = d3.geoPath(p), gA = pp.area(data.by110["304"]), aA = 0;
      data.feats110.forEach(function (f) { if (f.m.c === "Africa") aA += pp.area(f); });
      projCache[id] = null; delete projCache[id];
      if (!(gA > 0 && aA > 0)) return "";
      return (grCache[id] = Math.round(gA / aA * 100) + "%");
    } catch (e) { return ""; }
  }
  var tour = null;
  function startTour() {
    if (tour) { stopTour(); return; }
    var ids = PROJ_OK.map(function (p) { return p.id; }), i = Math.max(0, ids.indexOf(S.p));
    $("mp-tour").textContent = "■ Stop tour"; $("mp-tour").setAttribute("aria-pressed", "true");
    function next() { i = (i + 1) % ids.length; pickProj(ids[i]); tour = setTimeout(next, 3600); }
    tour = setTimeout(next, 200);
  }
  function stopTour() { if (!tour) return; clearTimeout(tour); tour = null; var b = $("mp-tour"); b.textContent = "▶ Tour all projections"; b.setAttribute("aria-pressed", "false"); }
  function renderLegend() {
    var el = $("mp-legend"), P = pal();
    var parts = [];
    if (S.tab !== "truesize" && S.look !== "engraved") {
      if (S.color === "continent") parts.push(Object.keys(P.cont).slice(0, 7).map(function (k) { return "<span><i style='background:" + P.cont[k] + "'></i>" + k + "</span>"; }).join(""));
      else if (MODES[S.color]) { var M = MODES[S.color]; parts.push("<b>" + M.lab + "</b> " + P.seq.map(function (c, i) { return "<span><i style='background:" + c + "'></i>" + (i ? "≥" + M.fmt(M.t[i - 1]) : "<" + M.fmt(M.t[0])) + "</span>"; }).join("")); }
    }
    if (S.dist && S.tab === "proj") parts.push("<b>Area drawn</b> <span><i style='background:rgba(40,90,220,.6)'></i>smaller</span><span><i style='background:rgba(230,230,230,.6)'></i>true</span><span><i style='background:rgba(220,40,60,.6)'></i>bigger (×8 = darkest)</span>");
    if (S.caps) parts.push("<span><i class='mp-star'>★</i>capital</span>");
    el.innerHTML = parts.map(function (p) { return "<div>" + p + "</div>"; }).join("");
    el.hidden = !parts.length || $("mp-o-legend") && !$("mp-o-legend").checked;
  }
  var sortKey = "n";
  function renderTable() {
    var tb = $("mp-ctable"); if (!tb || !data) return;
    var q = $("mp-csearch").value, cont = S.ccont || "All", u = S.unit === "mi" ? "mi" : "km";
    var rows = data.list.filter(function (f) { var m = f.m; return (cont === "All" || m.c === cont) && L.matches(q, [m.n, m.ln || "", m.cap ? m.cap[0] : "", m.a3 || "", (m.alt || []).map(function (a) { return a[0]; }).join(" ")]); });
    var dens = function (f) { return f.m.p && f.area ? f.m.p / f.area : 0; };
    var cmp = {n: function (a, b) { return a.m.n.localeCompare(b.m.n); }, cap: function (a, b) { return (a.m.cap ? a.m.cap[0] : "~").localeCompare(b.m.cap ? b.m.cap[0] : "~"); }, p: function (a, b) { return (b.m.p || 0) - (a.m.p || 0); }, a: function (a, b) { return b.area - a.area; }, d: function (a, b) { return dens(b) - dens(a); }}[sortKey];
    rows.sort(cmp);
    $("mp-ccount").textContent = rows.length + " countries and territories";
    tb.innerHTML = rows.map(function (f, i) {
      var m = f.m;
      return "<tr class='mp-crow" + (f.id === sel ? " on" : "") + "' data-id='" + f.id + "' tabindex='0'><td>" + (i + 1) + "</td><td><span class='mp-fl'>" + L.flag(m.a2) + "</span> " + esc(m.n) + "</td><td>" + esc(m.cap ? m.cap[0] : "–") + "</td><td class='r'>" + (m.p ? L.fmtBig(m.p).replace(" million", "M").replace(" billion", "B") : "–") + "</td><td class='r'>" + L.fmtInt(u === "mi" ? f.area / 2.589988 : f.area) + "</td><td class='r'>" + (dens(f) ? L.fmtInt(u === "mi" ? dens(f) * 2.589988 : dens(f)) : "–") + "</td></tr>";
    }).join("");
    qa(".mp-crow", tb).forEach(function (r) {
      r.onclick = function () { selA1 = null; select(r.dataset.id, true); };
      r.onkeydown = function (e) { if (e.key === "Enter") r.onclick(); };
    });
    qa("#mp-cthead th[data-s]").forEach(function (th) { th.setAttribute("aria-sort", th.dataset.s === sortKey ? (sortKey === "n" || sortKey === "cap" ? "ascending" : "descending") : "none"); });
  }
  function fillCountryList() {
    var dl = $("mp-clist"); dl.innerHTML = data.list.map(function (f) { return "<option value='" + esc(f.m.n) + "'>"; }).join("");
    var dc = $("mp-cities"); dc.innerHTML = data.list.filter(function (f) { return f.m.cap; }).map(function (f) { return "<option value='" + esc(f.m.cap[0] + ", " + f.m.n) + "'>"; }).join("");
  }
  function findCountry(txt) {
    var q = L.norm(txt); if (!q) return null;
    var exact = data.list.filter(function (f) { return L.norm(f.m.n) === q || L.norm(f.m.ln || "") === q || L.norm(f.m.a3) === q; })[0];
    return exact || data.list.filter(function (f) { return L.matches(txt, [f.m.n, f.m.ln || ""]); })[0] || null;
  }
  function seg(id, key, onChange) {
    var el = $(id); if (!el) return;
    qa("button", el).forEach(function (b) {
      b.setAttribute("aria-pressed", b.dataset.v === String(S[key]) ? "true" : "false");
      b.onclick = function () { S[key] = b.dataset.v; save(); qa("button", el).forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); if (onChange) onChange(b.dataset.v); };
    });
  }
  function check(id, key, onChange) {
    var el = $(id); if (!el) return; el.checked = !!S[key];
    el.onchange = function () { S[key] = el.checked; save(); if (onChange) onChange(); renderLegend(); redraw(); };
  }
  function fillSel(el, items, val) { el.innerHTML = items.map(function (p) { return "<option value='" + p.id + "'" + (p.id === val ? " selected" : "") + ">" + esc(p.n) + "</option>"; }).join(""); }

  function initUI() {
    if (window.MESMapStory && window.MESMapStories) {
      SY = window.MESMapStory({d3: d3, $: $, qa: qa, esc: esc, data: function () { return data; }, canvas: function () { return cv; },
        byA3: function (a3) { return data.list.filter(function (x) { return x.m.a3 === a3; })[0] || null; },
        redraw: redraw, resize: resize, toast: toast, tab: function () { return S.tab; },
        setSize: function (w, h) { W = w; H = h; DPR = 1; cv.width = w; cv.height = h; cv.style.width = "100%"; cv.style.height = "auto"; $("mp-stage").style.height = "auto"; redraw(); }});
      SY.init();
      if (S.look === "engraved") SY.fonts().then(redraw);
    }
    if (window.MESMapCity && window.MESCity) {
      CT = window.MESMapCity({$: $, qa: qa, esc: esc, toast: toast, note: showNote, norm: L.norm, compass: L.compass, unit: function () { return S.unit === "mi" ? "mi" : "km"; },
        fill: function () { $("mp-fill").click(); }, full: function () { $("mp-fs").click(); },
        capitals: function (t) { var out = [], n = L.norm(t); data.list.forEach(function (f) { var c = f.m.cap; if (c && L.norm(c[0]).indexOf(n) === 0) out.push({name: c[0], sub: "capital of " + f.m.n, lat: c[2], lon: c[1], d: 800}); }); return out.slice(0, 4); }});
      /* the middle of the map when it is zoomed in, else the capital of the selected country, else the last 3D place */
      $("mp-3dbtn").onclick = function () {
        var c = V.z > 8 && geoAt(W / 2, H / 2), t = !c && (sel || selA1) ? bldTarget() : null;
        if (c && Math.abs(c[1]) < 84) ctLink = CT.show(c[1], c[0], ""); else if (t) ctLink = CT.show(t[0][1], t[0][0], t[1]);
        setTab("city"); toast(c ? "The middle of the map in 3D" : t ? t[1] + " in 3D" : "Zoom in or pick a country first to choose the place");
      };
    }
    var lk = $("mp-look"); if (lk) { lk.value = S.look; lk.onchange = function () { S.look = lk.value; save(); if (SY && S.look === "engraved") SY.fonts().then(redraw); renderLegend(); redraw(); }; }
    // tabs
    qa(".mp-tabs [data-tab]").forEach(function (b) {
      b.onclick = function () { setTab(b.dataset.tab); };
      b.onkeydown = function (e) { var t = qa(".mp-tabs [data-tab]"), i = t.indexOf(b); if (e.key === "ArrowRight" || e.key === "ArrowLeft") { var n = t[(i + (e.key === "ArrowRight" ? 1 : t.length - 1)) % t.length]; n.focus(); n.click(); } };
    });
    // canvas events
    cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp); cv.addEventListener("pointercancel", onUp);
    cv.addEventListener("pointerleave", function () { if (!drag) { hover = null; hideTip(); redraw(); } });
    cv.addEventListener("wheel", onWheel, {passive: false});
    cv.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 20 : 5, k = e.key;
      if (k === "ArrowLeft") V.rot[0] += step; else if (k === "ArrowRight") V.rot[0] -= step;
      else if (k === "ArrowUp" && spec(curId).free) V.rot[1] = Math.max(-89, V.rot[1] - step);
      else if (k === "ArrowDown" && spec(curId).free) V.rot[1] = Math.min(89, V.rot[1] + step);
      else if (k === "+" || k === "=") zoomTo(V.z * 1.3, [W / 2, H / 2]); else if (k === "-") zoomTo(V.z / 1.3, [W / 2, H / 2]);
      else return;
      e.preventDefault(); lastUserMove = performance.now(); syncSliders(); redraw();
    });
    // toolbar
    $("mp-tbmore").onclick = function (e) { e.stopPropagation(); setTbOpen(!root.classList.contains("mp-tbopen")); };
    /* the ⋯ panel closes after a choice, on a tap elsewhere and on Esc */
    $("mp-tbx").addEventListener("click", function (e) { if (e.target.closest("button") && root.classList.contains("mp-small")) setTimeout(function () { setTbOpen(false); }, 120); });
    document.addEventListener("pointerdown", function (e) { if (root.classList.contains("mp-tbopen") && !e.target.closest(".mp-tb")) setTbOpen(false); }, true);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && root.classList.contains("mp-tbopen")) { setTbOpen(false); e.stopImmediatePropagation(); } }, true);
    $("mp-zin").onclick = function () { zoomTo(V.z * 1.5, [W / 2, H / 2]); recentre(); };
    $("mp-zout").onclick = function () { zoomTo(V.z / 1.5, [W / 2, H / 2]); };
    initBldUI();
    $("mp-zreset").onclick = function () { animateView({rot: [V.rot[0], spec(curId).free && curId !== "ortho" ? V.rot[1] : (curId === "ortho" ? -20 : 0), 0], z: 1, x: 0, y: 0}, 600); };
    $("mp-png").onclick = function () { draw(performance.now()); cv.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "mes-map-" + curId + ".png"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }); };
    $("mp-fill").onclick = function () { setFill(!root.classList.contains("mp-filled")); };
    $("mp-fs").onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else if (root.requestFullscreen) root.requestFullscreen().then(function () { setFill(true); }).catch(function () { setFill(true); }); else setFill(true); };
    $("mp-fside").onclick = function () { FP.hide = FP.hide ? 0 : 1; saveFP(); paintFP(); setTimeout(resize, 30); };
    $("mp-fclose").onclick = function () { setFill(false); };
    document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && root.classList.contains("mp-filled") && root.dataset.fs) { delete root.dataset.fs; setFill(false); } else if (document.fullscreenElement === root) root.dataset.fs = "1"; setTimeout(resize, 60); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && root.classList.contains("mp-filled") && !(e.target.id === "mpc-q")) setFill(false); });
    // layers
    var cs = $("mp-color"); cs.value = S.color; cs.onchange = function () { S.color = cs.value; save(); renderLegend(); redraw(); };
    /* Names / Capitals buttons on the map itself, kept in step with the two tick boxes under it */
    function paintLabBtns() { var sb = $("mp-scapbtn"); if (sb) sb.hidden = !S.states; ["mp-nmbtn", "mp-capbtn", "mp-scapbtn"].forEach(function (id) { var b = $(id); if (!b) return; var on = !!S[b.dataset.key]; b.setAttribute("aria-pressed", on ? "true" : "false"); b.classList.toggle("on", on); }); }
    check("mp-o-labels", "labels", paintLabBtns); check("mp-o-caps", "caps", paintLabBtns); check("mp-o-scaps", "scaps", paintLabBtns);
    ["mp-nmbtn", "mp-capbtn", "mp-scapbtn"].forEach(function (id) { var b = $(id); if (!b) return; b.onclick = function () { var k = b.dataset.key; S[k] = !S[k]; var box = $(b.dataset.box); if (box) box.checked = S[k]; save(); paintLabBtns(); renderLegend(); redraw(); toast(({caps: "Country capitals ", scaps: "State & province capitals ", labels: "Country names "})[k] + (S[k] ? "on" : "off")); }; });
    paintLabBtns(); check("mp-o-grat", "grat"); check("mp-o-night", "night");
    function paintStBtn() { var b = $("mp-stbtn"); if (b) { b.setAttribute("aria-pressed", S.states ? "true" : "false"); b.classList.toggle("on", !!S.states); } var sb = $("mp-scapbtn"); if (sb) sb.hidden = !S.states; }
    check("mp-o-states", "states", function () { if (S.states) loadAdmin1(); paintStBtn(); });
    $("mp-stbtn").onclick = function () { S.states = !S.states; $("mp-o-states").checked = S.states; save(); if (S.states) loadAdmin1(); paintStBtn(); renderInfo(); redraw(); toast(S.states ? "States & provinces on" : "States & provinces off"); };
    paintStBtn();
    $("mp-o-legend").onchange = renderLegend;
    var us = $("mp-unit"); us.value = S.unit; us.onchange = function () { S.unit = us.value; save(); renderInfo(); renderTable(); renderDist(); renderGhosts(); };
    $("mp-link").onclick = function () { copyLink(sel ? {c: data.byId[sel].m.a3} : null); };
    // projections tab
    check("mp-o-tissot", "tissot"); check("mp-o-dist", "dist");
    check("mp-animate", "animate");
    $("mp-tour").onclick = startTour;
    $("mp-lon").oninput = function () { V.rot[0] = -(+this.value); $("mp-lonv").textContent = this.value + "°"; lastUserMove = performance.now(); redraw(); };
    $("mp-lat").oninput = function () { V.rot[1] = -(+this.value); $("mp-latv").textContent = this.value + "°"; redraw(); };
    $("mp-toglobe").onclick = function () { stopTour(); S.flat = curId === "ortho" ? S.flat : curId; save(); goProj("ortho", {dur: 1800, view: {rot: [V.rot[0], -20, 0], z: 1, x: 0, y: 0}, then: function () { setTab("globe", "keep"); }}); };
    // globe tab
    var spinB = $("mp-spin"); function spinLab() { spinB.textContent = S.spin ? "⏸ Stop spinning" : "▶ Spin"; spinB.setAttribute("aria-pressed", S.spin ? "true" : "false"); }
    spinLab(); spinB.onclick = function () { S.spin = !S.spin; save(); spinLab(); lastUserMove = 0; loop(); };
    var sp = $("mp-speed"); sp.value = S.speed; sp.oninput = function () { S.speed = +sp.value; save(); };
    var flat = PROJ_OK.filter(function (p) { return morphable(p.id) && p.id !== "ortho"; });
    fillSel($("mp-unrollto"), flat, S.flat); $("mp-unrollto").onchange = function () { S.flat = this.value; save(); };
    $("mp-unroll").onclick = function () { var to = $("mp-unrollto").value; S.p = to; save(); goProj(to, {dur: 2200, force: true, view: {rot: [V.rot[0], 0, 0], z: 1, x: 0, y: 0}, then: function () { setTab("proj", "keep"); }}); };
    $("mp-gform").onsubmit = function (e) { e.preventDefault(); var f = findCountry($("mp-gsearch").value); if (f) { S.spin = false; spinLab(); save(); selA1 = null; select(f.id, true); } else toast("No country called that"); };
    $("mp-gnight").onclick = function () { S.night = true; $("mp-o-night").checked = true; save(); var s = L.subsolar(new Date()); animateView({rot: [-s[0] - 90, -s[1] * 0.6, 0], z: 1, x: 0, y: 0}, 1200); renderLegend(); };
    // countries tab
    fillSel($("mp-eproj"), PROJ_OK.filter(function (p) { return ["equal-earth", "ortho", "winkel3", "robinson", "mercator", "natural-earth", "mollweide"].indexOf(p.id) >= 0; }), S.ep);
    $("mp-eproj").onchange = function () { S.ep = this.value; save(); goProj(S.ep); };
    $("mp-csearch").oninput = renderTable;
    var conts = ["All", "Africa", "Asia", "Europe", "North America", "South America", "Oceania"];
    $("mp-cchips").innerHTML = conts.map(function (c) { return "<button type='button' data-c='" + c + "' aria-pressed='" + ((S.ccont || "All") === c) + "'>" + c + "</button>"; }).join("");
    qa("[data-c]", $("mp-cchips")).forEach(function (b) { b.onclick = function () { S.ccont = b.dataset.c; qa("[data-c]", $("mp-cchips")).forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); renderTable(); }; });
    qa("#mp-cthead th[data-s]").forEach(function (th) { th.onclick = function () { sortKey = th.dataset.s; renderTable(); }; th.onkeydown = function (e) { if (e.key === "Enter") th.onclick(); }; });
    // true size
    seg("mp-tsproj", "tp", function (v) { goProj(v); });
    $("mp-tsform").onsubmit = function (e) { e.preventDefault(); var f = findCountry($("mp-tsadd").value); if (f) { addGhost(f.id); $("mp-tsadd").value = ""; } else toast("No country called that"); };
    $("mp-tspre").innerHTML = TS_PRE.map(function (p, i) { return "<button type='button' data-ts='" + i + "'>" + esc(p[0]) + "</button>"; }).join("");
    qa("[data-ts]").forEach(function (b) { b.onclick = function () { ghosts = []; TS_PRE[+b.dataset.ts][1].forEach(function (x) { addGhost(x[0], x[1]); }); if (S.tp !== "mercator") { S.tp = "mercator"; save(); seg("mp-tsproj", "tp", function (v) { goProj(v); }); goProj("mercator"); } }; });
    $("mp-tsclear").onclick = function () { ghosts = []; renderGhosts(); redraw(); };
    // distances
    fillSel($("mp-dproj"), PROJ_OK.filter(function (p) { return ["equal-earth", "mercator", "gnomonic", "ortho", "az-north", "equirect", "winkel3"].indexOf(p.id) >= 0; }), S.dp);
    $("mp-dproj").onchange = function () { S.dp = this.value; save(); var mid = d3.geoInterpolate([DP.a[0], DP.a[1]], [DP.b[0], DP.b[1]])(0.5); goProj(S.dp, {view: {rot: [-mid[0], spec(S.dp).free ? -mid[1] : 0, 0], z: 1, x: 0, y: 0}}); };
    $("mp-dform").onsubmit = function (e) {
      e.preventDefault();
      var a = cityLookup($("mp-da").value.split(",")[0]) || cityLookup($("mp-da").value), b = cityLookup($("mp-db").value.split(",")[0]) || cityLookup($("mp-db").value);
      if (!a || !b) { toast("Type a capital city (e.g. Tokyo) or coordinates like 49.3 N, 123.1 W"); return; }
      DP.a = a; DP.b = b; renderDist(); $("mp-dproj").onchange();
    };
    $("mp-dswap").onclick = function () { var t = DP.a; DP.a = DP.b; DP.b = t; renderDist(); redraw(); };
    // quiz
    seg("mp-qmode", "qmode", function () { fillQreg(); });
    function fillQreg() {
      var el = $("mp-qreg"), opts = S.qmode === "scap" ? [["World", "All 9 countries"]].concat(Object.keys(admin1Countries).length ? Object.keys(admin1Countries).map(function (k) { return [k, admin1Countries[k]]; }) : [["USA", "United States"], ["CAN", "Canada"], ["AUS", "Australia"], ["BRA", "Brazil"], ["IND", "India"], ["CHN", "China"], ["RUS", "Russia"], ["IDN", "Indonesia"], ["ZAF", "South Africa"]]) : QREG.map(function (r) { return [r, r]; });
      if (!opts.some(function (o) { return o[0] === S.qreg; })) S.qreg = opts[0][0];
      el.innerHTML = opts.map(function (o) { return "<option value='" + o[0] + "'" + (o[0] === S.qreg ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
    }
    fillQreg(); $("mp-qreg").onchange = function () { S.qreg = this.value; save(); };
    seg("mp-qmap", "qp", function (v) { goProj(v); });
    check("mp-qsmall", "small");
    $("mp-qstart").onclick = startQuiz;
    fillCountryList();
    // dark mode follows the page
    new MutationObserver(function () { thumbsBuilt = false; if (S.tab === "proj") buildThumbs(); renderLegend(); redraw(); }).observe(document.body, {attributes: true, attributeFilter: ["class"]});
    if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(resize.t); resize.t = setTimeout(resize, 60); }).observe($("mp-stage"));
    window.addEventListener("resize", function () { clearTimeout(resize.t); resize.t = setTimeout(resize, 80); });
    setInterval(function () { if (S.night) redraw(); }, 60000);
    resize(); setTimeout(resize, 400); window.addEventListener("load", function () { setTimeout(resize, 50); });
  }
  /* the whole tool in the window: the map + a side panel holding the layers, building options, info card and every tab's panel
     (the same elements are moved, comment placeholders put them back) */
  var FP = {side: "r", hide: 0}; try { var fp0 = JSON.parse(localStorage.getItem("mes-maps:fill") || "{}"); if (fp0.side) FP.side = fp0.side; FP.hide = fp0.hide ? 1 : 0; } catch (e) {}
  function saveFP() { try { localStorage.setItem("mes-maps:fill", JSON.stringify(FP)); } catch (e) {} }
  var fMoved = null;
  function paintFP() {
    root.classList.toggle("mp-noside", !!FP.hide); root.classList.toggle("mp-fleft", FP.side === "l");
    var b = $("mp-fside"); if (b) b.textContent = FP.hide ? "Show panel" : "Hide panel";
  }
  function fillLayout(on) {
    if (on && !fMoved) {
      var body = document.createElement("div"); body.id = "mp-fbody";
      var side = document.createElement("aside"); side.id = "mp-side"; side.setAttribute("aria-label", "Map options");
      side.innerHTML = "<div class='mp-shead'><span>Options</span><button type='button' data-f='swap' title='Move the panel to the other side'>⇄ Side</button><button type='button' data-f='hide' title='Hide the panel'>Hide ›</button></div>";
      var wrap = $("mp-stagewrap"), list = [wrap].concat([].slice.call(root.querySelectorAll(":scope > .mp-layers, :scope > .mp-brow, :scope > .mp-info, :scope > section[data-panel]")));
      fMoved = list.map(function (el) { var ph = document.createComment("mp"); el.parentNode.insertBefore(ph, el); return [el, ph]; });
      root.insertBefore(body, $("mp-stagewrap"));
      body.appendChild(wrap); body.appendChild(side);
      list.slice(1).forEach(function (el) { side.appendChild(el); });
      side.querySelector("[data-f=swap]").onclick = function () { FP.side = FP.side === "l" ? "r" : "l"; saveFP(); paintFP(); setTimeout(resize, 30); };
      side.querySelector("[data-f=hide]").onclick = function () { FP.hide = 1; saveFP(); paintFP(); setTimeout(resize, 30); };
      paintFP();
    } else if (!on && fMoved) {
      fMoved.forEach(function (m) { m[1].parentNode.insertBefore(m[0], m[1]); m[1].remove(); });
      fMoved = null; var b = $("mp-fbody"); if (b) b.remove();
      root.classList.remove("mp-noside", "mp-fleft");
    }
  }
  function setFill(on) {
    if (!on && document.fullscreenElement === root) { document.exitFullscreen(); return; }
    fillLayout(on);
    root.classList.toggle("mp-filled", on);
    document.body.classList.toggle("mp-filling", on);
    $("mp-fill").setAttribute("aria-pressed", on ? "true" : "false");
    var cf = $("mpc-fill"); if (cf) { cf.title = on ? "Back to the page (Esc)" : "Fill window"; cf.setAttribute("aria-label", cf.title); cf.textContent = on ? "✕" : "⤢"; }
    $("mp-fill").title = on ? "Back to the page (Esc)" : "Fill window"; var fsp = $("mp-fill").querySelector("span"); if (fsp) fsp.textContent = on ? " Back to page" : " Fill window";
    if (!on) $("mp-stage").style.height = "";
    setTimeout(resize, 30);
  }

  window.MESMapsDebug = {S: S, get V() { return V; }, get anim() { return anim; }, get data() { return data; }, draw: function () { draw(performance.now()); }, goProj: goProj, setTab: setTab, select: select, get cur() { return curId; }, get story() { return SY; }, get city() { return CT && CT.dbg; }, stepAll: function () { while (anim) { anim.t0 -= anim.dur; stepAnim(performance.now()); } draw(performance.now()); }};
  start();
})();
