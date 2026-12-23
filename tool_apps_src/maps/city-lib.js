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
