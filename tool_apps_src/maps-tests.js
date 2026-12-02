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

console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks pass");
process.exit(bad ? 1 : 0);
