// node tool_apps_src/maps-tests.js
const M = require("./maps/lib.js");
const fs = require("fs"), path = require("path");
let n = 0, bad = 0;
function ok(c, msg) { n++; if (!c) { bad++; console.log("FAIL", msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + " (" + a + " vs " + b + ")"); }

// distances (great circle, mean radius 6371.0088 km)
near(M.dist([-0.1278, 51.5074], [-74.006, 40.7128]), 5570, 10, "London-New York");
near(M.dist([0, 0], [180, 0]), Math.PI * M.R, 0.01, "half the equator");
near(M.dist([0, 90], [0, -90]), Math.PI * M.R, 0.01, "pole to pole");
near(M.bearing([0, 0], [0, 10]), 0, 1e-9, "due north");
near(M.bearing([0, 0], [10, 0]), 90, 1e-9, "due east");
near(M.bearing([-0.1278, 51.5074], [-74.006, 40.7128]), 288.3, 0.5, "London-NY initial bearing");
// rhumb: along the equator equals the great circle; London-NY rhumb longer than great circle
near(M.rhumb([0, 0], [90, 0]).km, M.dist([0, 0], [90, 0]), 0.01, "rhumb on equator");
near(M.rhumb([0, 0], [90, 0]).bearing, 90, 1e-9, "rhumb bearing east");
ok(M.rhumb([-0.1278, 51.5074], [-74.006, 40.7128]).km > M.dist([-0.1278, 51.5074], [-74.006, 40.7128]), "rhumb longer");
near(M.rhumb([0, 0], [0, 45]).km, M.dist([0, 0], [0, 45]), 0.01, "rhumb on a meridian");
const rp = M.rhumbPoints([10, 10], [170, 60], 50);
near(rp[50][0], 170, 1e-9, "rhumb end lon"); near(rp[50][1], 60, 1e-6, "rhumb end lat");
// antimeridian: short way round
near(M.rhumb([170, 0], [-170, 0]).km, M.dist([170, 0], [-170, 0]), 0.01, "rhumb across 180");
ok(M.compass(0) === "N" && M.compass(359) === "N" && M.compass(225) === "SW", "compass");
near(M.mercArea(60), 4, 1e-9, "Mercator 4x at 60");

// mover: carries from->to, keeps distances
const f = M.mover([-42, 72], [20, 0]);
const t = f([-42, 72]);
near(t[0], 20, 1e-9, "mover lon"); near(t[1], 0, 1e-9, "mover lat");
const p1 = [-50, 70], p2 = [-30, 75];
near(M.dist(f(p1), f(p2)), M.dist(p1, p2), 1e-6, "mover keeps distance");
near(M.dist(f(p1), t), M.dist(p1, [-42, 72]), 1e-6, "mover keeps distance to centre");
const g = M.mapCoords({type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]]}, M.mover([0.5, 0.5], [0.5, 60.5]));
ok(g.coordinates[0].length === 4 && g.coordinates[0][0][1] > 59, "mapCoords");

// sun: equinox noon at Greenwich, solstice declination
let s = M.subsolar(new Date(Date.UTC(2026, 2, 20, 12, 0)));
near(s[1], 0, 0.6, "equinox declination"); near(s[0], 0, 3, "noon at Greenwich (equation of time)");
s = M.subsolar(new Date(Date.UTC(2026, 5, 21, 12, 0)));
near(s[1], 23.44, 0.1, "June solstice");
s = M.subsolar(new Date(Date.UTC(2026, 11, 21, 0, 0)));
near(s[1], -23.44, 0.1, "December solstice"); near(Math.abs(s[0]), 180, 3, "midnight UTC -> sun at 180");
ok(M.isDay([0, 0], new Date(Date.UTC(2026, 2, 20, 12))) && !M.isDay([180, 0], new Date(Date.UTC(2026, 2, 20, 12))), "isDay");

// helpers
ok(M.flag("CA") === "\u{1F1E8}\u{1F1E6}", "flag"); ok(M.flag("-99") === "", "bad flag");
ok(M.fmtBig(1.4e9) === "1.40 billion", "fmtBig"); ok(M.fmtKm(1609.344, "mi") === "1,000 mi", "fmtKm");
ok(M.matches("new zea", ["New Zealand"]) && !M.matches("zea new x", ["New Zealand"]), "matches");
ok(M.matches("cote", ["Côte d'Ivoire"]), "accents");
const dec = M.decodeRings([[[100, 200, 50, 0, 0, 50, -150, -250]]]);
ok(dec[0][0][0][0] === 1 && dec[0][0][0][1] === 2 && dec[0][0].length === 5, "decode closes ring");
const r = M.rng(7), pool = ["a", "b", "c", "d", "e", "f"];
const ch = M.choices("c", pool, 4, r, x => x < "d");
ok(ch.length === 4 && ch.indexOf("c") >= 0 && new Set(ch).size === 4, "choices");
ok(M.PROJ.every(p => p.id && p.n && M.FAM[p.fam] && M.KEEPS[p.keeps]), "catalogue complete");
ok(new Set(M.PROJ.map(p => p.id)).size === M.PROJ.length, "unique ids");

// data files
const dir = path.join(__dirname, "..", "mes.fm", "maps", "data");
const meta = JSON.parse(fs.readFileSync(path.join(dir, "countries.json")));
const wa = JSON.parse(fs.readFileSync(path.join(dir, "countries-50m.json")));
const ids = wa.objects.countries.geometries.map(g => g.id || ("x" + M.norm(g.properties.name).replace(/ /g, "")));
ok(ids.every(id => meta[id]), "every shape has metadata");
ok(meta["124"].cap[0] === "Ottawa" && meta["840"].cap[0] === "Washington, D.C." && meta["036"].cap[0] === "Canberra", "capitals");
const sovereign = Object.values(meta).filter(m => m.cap).length;
ok(sovereign >= 195, "capitals for >=195 places (" + sovereign + ")");
const a1 = JSON.parse(fs.readFileSync(path.join(dir, "admin1.json")));
ok(a1.f.length > 280 && a1.f.filter(x => x.cap).length >= a1.f.length - 2, "admin-1 capitals");
const bc = a1.f.find(x => x.n === "British Columbia");
ok(bc && bc.cap && bc.cap[0] === "Victoria", "BC capital");
const tx = a1.f.find(x => x.n === "Texas");
ok(tx && tx.cap[0] === "Austin", "Texas capital");

// ---- buildings (buildings.js): tile maths, PMTiles, vector tiles ----
const BL = require("./maps/buildings.js");
near(BL.y2lat(BL.lat2y(49.28, 14), 14), 49.28, 1e-9, "lat <-> tile y");
near(BL.x2lon(BL.lon2x(-123.12, 14), 14), -123.12, 1e-9, "lon <-> tile x");
ok(BL.lon2x(0, 1) === 1 && Math.abs(BL.lat2y(0, 1) - 1) < 1e-12, "tile centre at z1");
near(BL.zoomFor(156543.034 / 2, 0), 1, 1e-4, "zoom for metres per pixel");
ok(BL.tileZoom(12.9) === null && BL.tileZoom(13.2) === 13 && BL.tileZoom(16) === 14, "tile zoom bands");
const tr = BL.tileRange([-123.2, 49.2, -123.0, 49.3], 14);
ok(tr.n > 0 && tr.n < 100 && tr.x0 <= tr.x1 && tr.y0 <= tr.y1, "tile range for Vancouver");
// PMTiles tile ids: spec values (z1 Hilbert order) and the z0..2 offsets
ok([[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]].map(a => BL.pmTileId(...a)).join() === "0,1,2,3,4", "pmtiles ids z0-1");
ok(BL.pmTileId(2, 0, 0) === 5 && BL.pmTileId(3, 0, 0) === 21, "pmtiles zoom offsets");
const ids2 = new Set(); for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) ids2.add(BL.pmTileId(2, x, y));
ok(ids2.size === 16 && Math.min(...ids2) === 5 && Math.max(...ids2) === 20, "z2 ids are a permutation");
// Hilbert neighbours: consecutive ids are adjacent tiles
const inv = {}; for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) inv[BL.pmTileId(3, x, y)] = [x, y];
let adj = true; for (let i = 21; i < 84; i++) { const a = inv[i], b = inv[i + 1]; if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) adj = false; }
ok(adj, "Hilbert curve steps to a neighbour");
// directory encode -> decode round trip, find
function vint(n) { const o = []; while (n >= 128) { o.push((n % 128) | 128); n = Math.floor(n / 128); } o.push(n); return o; }
const ents = [{id: 0, run: 1, len: 10, off: 0}, {id: 5, run: 3, len: 20, off: 10}, {id: 9, run: 0, len: 50, off: 0}, {id: 40, run: 1, len: 7, off: 300}];
let bytes = vint(ents.length), last = 0;
ents.forEach(e => { bytes = bytes.concat(vint(e.id - last)); last = e.id; });
ents.forEach(e => { bytes = bytes.concat(vint(e.run)); });
ents.forEach(e => { bytes = bytes.concat(vint(e.len)); });
ents.forEach((e, i) => { bytes = bytes.concat(vint(i > 0 && e.off === ents[i - 1].off + ents[i - 1].len ? 0 : e.off + 1)); });
const pdec = BL.pmDir(Uint8Array.from(bytes));
ok(JSON.stringify(pdec) === JSON.stringify(ents), "pmtiles directory round trip");
ok(BL.pmFind(pdec, 6).tile.id === 5 && BL.pmFind(pdec, 8) === null, "find tile in a run / gap");
ok(BL.pmFind(pdec, 9).leaf && BL.pmFind(pdec, 30).leaf.id === 9 && BL.pmFind(pdec, 40).tile.off === 300, "find leaf / exact tile");
ok(BL.pmFind(pdec, 0).tile.id === 0, "find first");
// header
const hb = new Uint8Array(127); hb.set([..."PMTiles"].map(c => c.charCodeAt(0))); hb[7] = 3;
const hv = new DataView(hb.buffer); hv.setUint32(8, 127, true); hv.setUint32(16, 300, true); hv.setUint32(56, 5000, true); hv.setUint32(60, 2, true);
hb[96] = 1; hb[97] = 2; hb[98] = 2; hb[99] = 1; hb[101] = 14;
const H0 = BL.pmHeader(hb);
ok(H0.rootOff === 127 && H0.rootLen === 300 && H0.dataOff === 2 * 4294967296 + 5000 && H0.maxz === 14 && H0.clustered && H0.tcomp === 2, "pmtiles header (64-bit offsets)");
let threw = false; try { BL.pmHeader(new Uint8Array(127)); } catch (e) { threw = true; } ok(threw, "rejects a non-PMTiles file");
// vector tile: hand-built layer "building" with one square, one key/value, plus another layer
function zz(n) { return n < 0 ? -2 * n - 1 : 2 * n; }
function fld(f, wt) { return vint(f * 8 + wt); }
function ld(f, arr) { return fld(f, 2).concat(vint(arr.length), arr); }
function sb(s) { return [...Buffer.from(s, "utf8")]; }
const geom = [9, zz(10), zz(10), 26, zz(100), 0, 0, zz(100), zz(-100), 0, 15];
const featB = ld(2, [0, 0]).concat(fld(3, 0), [3]).concat(ld(4, geom.flatMap(vint)));
const val = ld(1, sb("Google Open Buildings"));
const layerB = ld(1, sb("building")).concat(ld(2, featB), ld(3, sb("@geometry_source")), ld(4, val), fld(5, 0), vint(4096));
const layerX = ld(1, sb("water")).concat(fld(5, 0), vint(512));
const tile = Uint8Array.from(ld(3, layerX).concat(ld(3, layerB)));
const LY = BL.mvtLayer(tile, "building", ["@geometry_source"]);
ok(LY.extent === 4096 && LY.feats.length === 1, "decodes the building layer");
ok(JSON.stringify(LY.feats[0].rings) === JSON.stringify([[10, 10, 110, 10, 110, 110, 10, 110]]), "ring coordinates");
ok(LY.feats[0].p["@geometry_source"] === "Google Open Buildings" && BL.srcGroup(LY.feats[0].p["@geometry_source"]) === "google", "source property");
ok(BL.mvtLayer(tile, "nope").feats.length === 0, "missing layer = no features");
ok(BL.srcGroup("OpenStreetMap") === "osm" && BL.srcGroup("Microsoft ML Buildings") === "ms" && BL.srcGroup("Esri") === "other" && BL.srcGroup("") === "osm", "source groups");
ok(BL.hBand(3) === 0 && BL.hBand(12) === 2 && BL.hBand(80) === 4 && BL.heightOf({num_floors: 10}) === 32, "height bands");
ok(BL.groupOf({height: 30}, "height") === "h3" && BL.groupOf({}, "one") === "one", "colour groups");

// ---------- Stories (stories.js): timeline, camera, helpers, data checks ----------
const SS = require("./maps/stories.js");
ok(SS.STORIES.length === 3 && SS.byId("911") && SS.byId("mh370") && SS.byId("hutchison"), "three stories");
SS.STORIES.forEach(function (st) {
  const errs = SS.validate(st);
  ok(errs.length === 0, st.id + " validates: " + errs.join("; "));
  const c = SS.compile(st);
  ok(c.dur > 30 && c.dur < 120, st.id + " length " + c.dur);
  ok(c.sheets.length === st.beats.length, st.id + " one caption per beat");
  ok(c.marks.some(function (m) { return m.k === "title"; }), st.id + " has a title card");
  // every caption is on screen long enough to read (~16 characters a second)
  c.sheets.forEach(function (sh) { ok((sh.t1 - sh.t) * 16 >= sh.text.length * 0.9, st.id + " caption readable: " + sh.text.slice(0, 30)); });
  // camera: starts at the first beat's view, ends at the last, never jumps
  const c0 = SS.camAt(c, 0), cl = SS.camAt(c, c.dur);
  near(c0.s, st.beats[0].cam.s, 1e-9, st.id + " first camera");
  const last = st.beats.filter(function (b) { return b.cam; }).pop().cam;
  near(cl.s, last.s, 1e-6, st.id + " last camera span"); near(cl.c[1], last.c[1], 1e-6, st.id + " last camera lat");
  let prev = SS.camAt(c, 0), jump = 0;
  for (let t = 1 / 30; t <= c.dur; t += 1 / 30) { const k = SS.camAt(c, t); jump = Math.max(jump, Math.abs(Math.log(k.s / prev.s))); prev = k; }
  ok(jump < 0.25, st.id + " camera zoom is smooth (" + jump.toFixed(3) + ")");
  ok(c.marks.every(function (m) { return m.t1 <= c.dur + 1e-9; }), st.id + " every element ends");
});
// 9/11: "plane" always in quotes, in every word the story puts on screen
const T911 = SS.texts(SS.byId("911"));
ok(T911.every(SS.planeQuoted), "9/11 story quotes every plane: " + T911.filter(function (t) { return !SS.planeQuoted(t); }).join(" | "));
ok(!SS.planeQuoted("four planes") && SS.planeQuoted("four “planes”") && SS.planeQuoted("no aircraft word"), "plane quote checker");
ok(T911.join(" ").match(/plane/gi).length >= 3, "9/11 story talks about the planes");
// facts that come from the map itself: distances quoted in captions match the coordinates
near(SS.dist(SS.P.NYC, SS.P.ERIN), 800, 30, "Erin about 800 km from New York (NHC 11 AM position)");
ok(T911.join(" ").indexOf("about 800 km") >= 0, "Erin caption says 800 km");
near(SS.dist(SS.P.ARC, SS.P.REU), 4000, 120, "Réunion about 4,000 km from the search area");
near(SS.dist(SS.P.PEN, SS.P.LASTR) / 1.852, 200, 30, "last radar about 200 nmi NW of Penang");
ok(SS.texts(SS.byId("mh370")).join(" ").indexOf("239 people") >= 0, "MH370: 239 on board");
// 7th arc: a small circle round the satellite point, through the 2016 search area
const arc = SS.smallCircle(SS.P.INM, SS.P.ARC, -20, -40, 30), r0 = SS.dist(SS.P.INM, SS.P.ARC);
ok(arc.length === 30 && arc.every(function (p) { return Math.abs(SS.dist(SS.P.INM, p) - r0) < 1; }), "7th arc is a circle round 64.5°E");
// helpers
near(SS.smooth(0), 0, 0, "smooth 0"); near(SS.smooth(1), 1, 0, "smooth 1"); near(SS.smooth(0.5), 0.5, 1e-12, "smooth mid");
near(SS.twos(0.05), 0, 1e-12, "on twos"); near(SS.twos(0.07), 2 / 30, 1e-12, "on twos 2");
ok(SS.slap(0.9, 1) === 0 && SS.slap(1.0, 1) === 1.1 && SS.slap(1 + 2.5 / 30, 1) === 0.98 && SS.slap(1.5, 1) === 1, "slap 1.1 -> 0.98 -> 1");
const b1 = SS.boil(4, 0.1), b2 = SS.boil(4, 0.12), b3 = SS.boil(4, 0.4);
ok(b1[0] === b2[0] && (b1[0] !== b3[0] || b1[1] !== b3[1]) && Math.abs(b1[0]) <= 1.5 && Math.abs(b1[2]) <= 0.4, "boil steps every 8 frames, within ±1.5 px / ±0.4°");
ok(SS.typed("hello", 0.1, 0, 30) === "hel" && SS.typed("hello", 9, 0, 30) === "hello", "type-on");
const al = SS.along([[0, 0], [10, 0], [10, 10]], 0.75);
near(al.x, 10, 1e-9, "along x"); near(al.y, 5, 1e-9, "along y"); near(al.a, Math.PI / 2, 1e-9, "along heading");
const ga = SS.greatArc([-74, 40.7], [-0.13, 51.5], 20);
near(ga[20][0], -0.13, 1e-6, "great arc end"); ok(ga[10][1] > 51.5, "great arc bows north");
near(SS.dist(ga[0], ga[10]) + SS.dist(ga[10], ga[20]), SS.dist(ga[0], ga[20]), 0.5, "great arc stays on the circle");
const chk = SS.chaikin([[0, 0], [1, 0], [1, 1]], 3);
ok(chk.length > 10 && chk[0][0] === 0 && chk[chk.length - 1][1] === 1, "chaikin keeps the ends");

// ---------- 3D city (city-lib.js) ----------
const CY = require("./maps/city-lib.js");
const FR = CY.frame(49.28, -123.12);
{ const p = FR.toXZ(49.29, -123.12), q = FR.toXZ(49.28, -123.11), b = FR.toLL(1234, -567), c = FR.toXZ(b[0], b[1]);
  near(-p[1], M.dist([-123.12, 49.28], [-123.12, 49.29]) * 1000, 5, "3D: metres north (z is south)"); near(q[0], M.dist([-123.12, 49.28], [-123.11, 49.28]) * 1000, 5, "3D: metres east");
  near(c[0], 1234, 1e-3, "3D: there and back x"); near(c[1], -567, 1e-3, "3D: there and back z");
  near(CY.frame(0, 179.99).toXZ(0, -179.99)[0], 2226, 2, "3D: across the date line");
  const T = FR.tile(14, 2588, 5605), t = FR.toTile(T.x + T.s / 2, T.z + T.s / 4, 14); near(t[0], 2588.5, 1e-6, "3D: tile x"); near(t[1], 5605.25, 1e-6, "3D: tile y"); }
// clipping at the tile edge: two halves add up to the whole
{ const sq = [-50, 10, 50, 10, 50, 60, -50, 60], a = CY.clip(sq, 4096), b = CY.clip(sq.map((v, i) => i % 2 ? v : v + 4096), 4096);
  near(CY.area(a), 2500, 1e-9, "3D: right half"); near(CY.area(b), 2500, 1e-9, "3D: left half"); ok(CY.clip([5000, 1, 5100, 1, 5100, 50], 4096).length === 0, "3D: outside the tile = nothing"); ok(CY.clip(sq.map(v => v + 100), 4096).length === 8, "3D: inside is left alone"); }
ok(CY.inside([0, 0, 10, 0, 10, 10, 0, 10], 5, 5) && !CY.inside([0, 0, 10, 0, 10, 10, 0, 10], 15, 5), "3D: point in ring");
ok(CY.polys([[0, 0, 10, 0, 10, 10, 0, 10], [2, 2, 2, 4, 4, 4, 4, 2], [20, 0, 30, 0, 30, 10]]).map(p => p.length).join() === "2,1", "3D: holes go with their outer ring");
// heights and where they come from
ok(CY.height({height: 120}, 500, 9).how === "rec" && CY.height({height: 120}, 500, 9).h === 120, "3D: recorded height wins");
{ const f = CY.height({num_floors: 10}, 500, 0); ok(f.how === "floors" && f.h === 32, "3D: floors x 3.2"); }
{ const g = CY.height({}, 300, 18), h = CY.height({}, 30, 18), k = CY.height({class: "garage"}, 300, 18); ok(g.how === "guess" && g.h === 18 && h.h === 3 && k.h === 2.8, "3D: guesses: neighbours, small, kind"); ok(CY.height({}, 900, 200).h <= 24, "3D: a guess is never a skyscraper"); }
// sun: noon height = 90 - lat + declination, due south in the north, due north in the south; night; summer day longer
near(CY.decl(6, 21), 23.45, 0.1, "3D: June declination"); near(CY.decl(12, 21), -23.45, 0.1, "3D: December declination"); near(CY.decl(3, 21), 0, 1, "3D: March declination");
{ const s = CY.sun(49, 23.45, 12), w = CY.sun(-34, 23.45, 12), m = CY.sun(49, 0, 6), e = CY.sun(49, 0, 18); near(s.alt, 64.45, 0.01, "3D: noon height"); near(s.az, 180, 0.01, "3D: noon south"); near(Math.min(w.az, 360 - w.az), 0, 0.01, "3D: noon north in Sydney"); near(m.alt, 0, 0.01, "3D: equinox sunrise at 6"); near(m.az, 90, 0.01, "3D: rises in the east"); near(e.az, 270, 0.01, "3D: sets in the west"); ok(CY.sun(49, 0, 0).alt < -30, "3D: midnight"); }
near(CY.sunTime(new Date(Date.UTC(2026, 0, 1, 12, 0)), -120), 4, 1e-9, "3D: sun time at 120 W"); ok(CY.clock(13.5) === "13:30" && CY.clock(24) === "0:00", "3D: clock");
{ const d = CY.light(50), n = CY.light(-30); ok(d.night === 0 && n.night === 1 && d.sunI > n.sunI, "3D: day and night light"); for (let a = -20; a < 60; a += 0.5) { const l = CY.light(a); ok(l.top.concat(l.hor, l.sun).every(v => v >= 0 && v <= 1), "3D: colours in range at " + a); } }
// link there and back; rubbish refused
{ const v = {lat: 48.8584, lon: 2.2945, up: 123.4, hd: 318.2, pitch: -12.3, mode: "fly", hour: 15.25, md: "12-22"}, l = CY.toLink(v), b = CY.fromLink(l.at, l.m, l.sun);
  ok(b.full && ["lat", "lon", "up", "hd", "pitch", "mode", "hour", "md"].every(k => b[k] === v[k]), "3D: share link round trip " + JSON.stringify(b)); }
ok(CY.fromLink("48.85,2.29").full === false && CY.fromLink("abc") === null && CY.fromLink("95,10") === null && CY.fromLink("") === null && CY.fromLink(null) === null && CY.fromLink("10,20", "swim").mode === "orbit", "3D: short and broken links");
ok(JSON.stringify(CY.parseLL("49.28, -123.12")) === "[49.28,-123.12]" && CY.parseLL("10 Downing Street") === null && CY.parseLL("95, 10") === null, "3D: typed coordinates");
// elevation PNG: every filter kind, checked against a plain encoder
{ const zlib = require("zlib"), w = 5, h = 5, px = []; for (let i = 0; i < w * h; i++) px.push([128, (i * 53) % 256, (i * 97) % 256]);
  const raw = []; for (let y = 0; y < h; y++) { raw.push(y); for (let i = 0; i < w * 3; i++) { const at = (xx, yy) => xx < 0 || yy < 0 ? 0 : px[yy * w + Math.floor(xx / 3)][xx % 3], a = i >= 3 ? at(i - 3, y) : 0, b = at(i, y - 1), c = i >= 3 ? at(i - 3, y - 1) : 0; const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c), pr = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][y]; raw.push((at(i, y) - pr) & 255); } }
  const ch = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "latin1"); Buffer.from(d).copy(b, 8); return b; }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch("IHDR", ih), ch("IDAT", zlib.deflateSync(Buffer.from(raw))), ch("IEND", [])]);
  const o = CY.pngParts(png), m = CY.pngMetres(o, zlib.inflateSync(Buffer.concat(o.idat))); ok(m.length === 25 && px.every((p, i) => Math.abs(m[i] - (p[1] + p[2] / 256)) < 1e-3), "3D: elevation PNG with all five filters");
  let t = false; try { CY.pngParts(Buffer.from("not a png at all")); } catch (e) { t = true; } ok(t, "3D: rejects other files"); }
{ let bump = (x, z) => 100 + x * 0.1 + (Math.hypot(x, z) < 25 ? 60 : 0); ok(CY.smooth(bump, 0, 0, 70) < 105, "3D: a roof seen by the radar is not a hill"); near(CY.smooth(() => 42, 0, 0, 70), 42, 1e-9, "3D: flat stays flat"); }
// walls stop you, you slide along them, you never get through
{ const wl = [0, -50, 0, 50]; let x = -5, z = 0; for (let i = 0; i < 200; i++) { const p = CY.push(x + 0.3, z + 0.1, 0.55, wl); x = p[0]; z = p[1]; } ok(x <= -0.549 && z > 15, "3D: wall stops and slides"); }
{ const r = CY.nearest([0, 0, 100, 0], 30, 7); ok(r[0] === 7 && r[1] === 30 && r[3] === 90, "3D: nearest point of a street"); }
// meshes: a box, a box with a yard, every roof kind; closed, facing out, right height
{ const fan = pg => { const n = pg[0].length / 2, t = []; for (let i = 1; i + 1 < n; i++) t.push([0, i, i + 1]); return t; };
  const mk = (rs, n, extra) => { const r = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * Math.PI; r.push(10 * Math.cos(a) * (n === 4 ? 1.6 : 1), 10 * Math.sin(a)); } return Object.assign({poly: [r], h: 20, min: 0, y: 5, m2: Math.abs(CY.area(r)), rs: rs, rh: 6, seed: 12345, how: "rec"}, extra); };
  ["", "flat", "gabled", "hipped", "pyramidal", "dome", "onion", "mansard"].forEach(rs => [4, 8].forEach(n => ["real", "how", "height"].forEach(mode => {
    const m = CY.mesh([mk(rs, n)], mode, fan), P = m.pos, I = m.idx; let top = -1e9, up = 0, badN = 0;
    for (let i = 0; i < I.length; i += 3) { const v = k => [P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]], a = v(0), b = v(1), c = v(2), u = b.map((q, k) => q - a[k]), w = c.map((q, k) => q - a[k]);
      const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], s = [0, 1, 2].map(k => m.nor[I[i] * 3 + k]); if (nn[0] * s[0] + nn[1] * s[1] + nn[2] * s[2] <= 0) badN++; if (nn[0] * a[0] + nn[2] * a[2] < -1e-3) badN++; up += nn[1] / 2; }
    for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
    ok(badN === 0, "3D: " + (rs || "none") + " " + n + " sides faces outwards (" + badN + ")"); near(top, 25, 1e-3, "3D: " + rs + n + " top"); near(up, CY.area(mk(rs, n).poly[0]), 0.05, "3D: " + rs + n + " roof covers the footprint"); }))); 
  const cut = CY.mesh([mk("", 4, {poly: [[0, 0, 10, 0, 10, 10, 0, 10]], cut: true, edge: {x: 0, z: -50, s: 100}})], "real", fan); ok(cut.walls.length === 3 * 6, "3D: no wall on the tile edge"); }
// tile layers -> buildings
{ const sq = (x, y, s) => [[x, y, x + s, y, x + s, y + s, x, y + s]], f = (x, y, s, p) => ({type: 3, rings: sq(x, y, s), p: p}), T = {x: 0, z: 0, s: 4096};
  const L = {building: {extent: 4096, feats: [f(10, 10, 20, {id: "a", height: 50, "@name": "Tower"}), f(100, 10, 20, {id: "b", has_parts: true, "@name": "Church", class: "church"}), f(200, 10, 20, {id: "c", is_underground: true}), f(-10, 100, 20, {id: "d", num_floors: 2}), f(300, 10, 20, {id: "e", class: "roof", height: 5})]},
    building_part: {extent: 4096, feats: [f(100, 10, 20, {building_id: "b", height: 30, min_height: 10})]}}, r = CY.buildings(L, T);
  ok(r.length === 4 && r[0].h === 50 && r[0].name === "Tower", "3D: underground and outlines with parts are left out"); near(CY.area(r[1].poly[0]), 200, 1e-9, "3D: cut at the edge"); ok(r[1].cut && r[1].m2 === 400, "3D: size of the whole building kept");
  ok(r[3].name === "Church" && r[3].plain && r[3].min === 10, "3D: a part takes the name and kind of its building"); ok(r[2].min === 4.5, "3D: a canopy is open below");
  const o = CY.buildings({building: {extent: 4096, feats: [f(1, 1, 20, {render_height: 5}), f(50, 1, 20, {render_height: 33})]}}, T, true); ok(o[0].how === "guess" && o[1].how === "rec" && o[1].h === 33, "3D: OpenFreeMap's plain 5 m counts as a guess"); }
{ const ps = CY.pieces(FR, 0, 0, 900, 8); ok(ps.length > 40 && ps.length < 160 && ps[0].d === 0 && ps.every((p, i) => !i || p.d >= ps[i - 1].d) && new Set(ps.map(p => p.k)).size === ps.length, "3D: pieces round you, nearest first (" + ps.length + ")"); }
// the multi-layer tile reader keeps lines and points
{ const line = ld(2, fld(3, 0).concat([2], ld(4, [9, zz(3), zz(4), 10, zz(5), 0].flatMap(vint)))), pt = ld(2, fld(3, 0).concat([1], ld(4, [9, zz(7), zz(8)].flatMap(vint)))), ly = ld(1, sb("transportation")).concat(line, pt, fld(5, 0), vint(4096)), o = BL.mvtLayers(Uint8Array.from(ld(3, layerX).concat(ld(3, ly))), {transportation: ["class"]});
  ok(!o.water && o.transportation.feats.length === 2 && o.transportation.feats[0].type === 2 && o.transportation.feats[0].rings[0].join() === "3,4,8,4" && o.transportation.feats[1].type === 1, "3D: lines and points decoded"); }
// page and short links
{ const html = fs.readFileSync(path.join(__dirname, "../mes.fm/maps/index.html"), "utf8"), js = fs.readFileSync(path.join(__dirname, "maps/city.js"), "utf8"), vj = JSON.parse(fs.readFileSync(path.join(__dirname, "../mes.fm/vercel.json"), "utf8"));
  const ids = [...js.matchAll(/\$\("(mpc-[a-z0-9]+)"\)/g)].map(m => m[1]); ok(ids.length > 40 && ids.every(i => html.includes('id="' + i + '"')), "3D: every element the script uses is on the page: " + ids.filter(i => !html.includes('id="' + i + '"')));
  ok(html.includes("OpenStreetMap contributors") && html.includes("Tilezen") && html.includes("overturemaps.org") && html.includes("photon.komoot.io"), "3D: sources named on the page");
  ok(vj.redirects.some(r => /3d-city/.test(r.source) && /3d-map/.test(r.source) && r.destination === "/maps?tab=city"), "3D: short links"); }

console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks pass");
process.exit(bad ? 1 : 0);
