// node tool_apps_src/scan-tests.js — MES Document Scanner maths
const S = require("./scan/lib.js");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL:", m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= e, m + " (" + a + " vs " + b + ")"); }

// homography maps the 4 points exactly, inverse goes back
const from = [[0, 0], [100, 0], [100, 50], [0, 50]], to = [[12, 30], [210, 8], [240, 190], [5, 160]];
const H = S.homography(from, to);
from.forEach((p, i) => { const q = S.apply(H, p[0], p[1]); near(q[0], to[i][0], 1e-6, "H x" + i); near(q[1], to[i][1], 1e-6, "H y" + i); });
const Hi = S.invert(H);
for (let k = 0; k < 20; k++) { const x = Math.random() * 100, y = Math.random() * 50, q = S.apply(H, x, y), b = S.apply(Hi, q[0], q[1]); near(b[0], x, 1e-6, "inv x"); near(b[1], y, 1e-6, "inv y"); }
ok(S.homography([[0, 0], [1, 1], [2, 2], [3, 3]], to) === null, "collinear points give no homography");

// corner ordering from every shuffle, and for a rotated page
const want = [[10, 10], [200, 20], [190, 300], [5, 280]];
function perms(a) { if (a.length < 2) return [a]; let r = []; a.forEach((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).forEach(p => r.push([x].concat(p)))); return r; }
perms(want).forEach(p => ok(JSON.stringify(S.orderCorners(p)) === JSON.stringify(want), "order " + JSON.stringify(p)));
const rot = [[100, 0], [200, 100], [100, 200], [0, 100]]; // diamond: tie on x+y -> any start is fine but must be clockwise
const o = S.orderCorners(rot.slice().reverse());
let cw = 0; for (let i = 0; i < 4; i++) { const a = o[i], b = o[(i + 1) % 4], c = o[(i + 2) % 4]; cw += (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0 ? 1 : 0; }
ok(cw === 4, "diamond ordered clockwise on screen");
ok(S.isConvex(want) && !S.isConvex([[0, 0], [100, 0], [10, 10], [0, 100]]), "convex check");
near(S.area([[0, 0], [10, 0], [10, 5], [0, 5]]), 50, 1e-9, "area");
const sz = S.quadSize([[0, 0], [100, 0], [100, 200], [0, 200]]); near(sz.w, 100, 1e-9, "size w"); near(sz.h, 200, 1e-9, "size h");
const os = S.outSize([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 2000); ok(os.w === 2000 && os.h === 1500, "outSize keeps shape");

// rotate points and back
for (let r = 0; r < 4; r++) { const p = [13, 7], d = S.rotPoint(p, 40, 30, r), b = S.unrotPoint(d, 40, 30, r); near(b[0], 13, 1e-9, "unrot x" + r); near(b[1], 7, 1e-9, "unrot y" + r); }
const r1 = S.rotPoint([0, 0], 40, 30, 1); ok(r1[0] === 30 && r1[1] === 0, "rot 90 maps top-left to top-right");

// hull + max quad of a rotated rectangle's boundary = its 4 corners
const rc = [[50, 20], [180, 60], [150, 160], [20, 120]], pts = [];
for (let i = 0; i < 4; i++) { const a = rc[i], b = rc[(i + 1) % 4]; for (let t = 0; t < 1; t += 0.05) pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
const mq = S.orderCorners(S.maxQuad(S.convexHull(pts)));
mq.forEach((p, i) => { near(p[0], S.orderCorners(rc)[i][0], 1e-6, "maxQuad x" + i); near(p[1], S.orderCorners(rc)[i][1], 1e-6, "maxQuad y" + i); });

// synthetic photo: dark table, bright tilted page -> findPage finds its corners (within 3 px at 300 px wide)
function scene(w, h, q) {
  const g = new Float32Array(w * h).fill(60), Hm = S.homography([[0, 0], [1, 0], [1, 1], [0, 1]], q), Hi2 = S.invert(Hm);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = S.apply(Hi2, x + 0.5, y + 0.5); if (u[0] >= 0 && u[0] <= 1 && u[1] >= 0 && u[1] <= 1) g[y * w + x] = 225 - (Math.floor(u[1] * 20) % 4 === 0 && u[0] > 0.1 && u[0] < 0.9 ? 120 : 0); }
  return g;
}
[[[60, 40], [250, 55], [235, 330], [45, 310]], [[110, 30], [280, 130], [180, 340], [15, 230]], [[30, 30], [270, 30], [270, 370], [30, 370]]].forEach((q, k) => {
  const f = S.findPage(scene(300, 400, q), 300, 400);
  ok(!!f, "page found " + k);
  if (f) { const oq = S.orderCorners(q); f.forEach((p, i) => ok(S.dist(p, oq[i]) < 4, "corner " + k + "." + i + " " + p.map(Math.round) + " vs " + oq[i])); }
});
ok(S.findPage(new Float32Array(300 * 400).fill(200), 300, 400) === null, "blank picture: no page");

// warp: flattening a page drawn with a homography gives back the pattern
const sw = 200, sh = 200, src = new Uint8ClampedArray(sw * sh * 4), q = [[20, 30], [180, 10], [170, 190], [30, 170]], Hq = S.homography([[0, 0], [1, 0], [1, 1], [0, 1]], q), Hqi = S.invert(Hq);
for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const u = S.apply(Hqi, x + 0.5, y + 0.5), v = u[0] < 0.5 ? 0 : 255, o = (y * sw + x) * 4; src[o] = src[o + 1] = src[o + 2] = v; src[o + 3] = 255; }
const fl = S.warp(src, sw, sh, q, 100, 100);
let wrong = 0; for (let y = 5; y < 95; y++) for (let x = 5; x < 95; x++) { if (Math.abs(x - 50) < 4) continue; const v = fl[(y * 100 + x) * 4]; if ((x < 50) !== (v < 128)) wrong++; }
ok(wrong === 0, "warp keeps left half dark (" + wrong + " wrong)");

// filters: a shadowed white page turns even white; black & white is only 0 / 255
const fw = 120, fh = 80, page = new Uint8ClampedArray(fw * fh * 4);
for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const shade = 120 + x, ink = (y % 16 < 2 && x > 10 && x < 110) ? 0.3 : 1, o = (y * fw + x) * 4; page[o] = shade * ink; page[o + 1] = shade * ink; page[o + 2] = shade * ink * 0.9; page[o + 3] = 255; }
const g1 = S.filter(new Uint8ClampedArray(page), fw, fh, "gray");
const left = g1[(40 * fw + 5) * 4], right = g1[(40 * fw + 115) * 4];
ok(left > 230 && right > 230, "gray removes shadow (" + left + ", " + right + ")");
const bw = S.filter(new Uint8ClampedArray(page), fw, fh, "bw"); let only = true, inkB = 0;
for (let p = 0; p < fw * fh; p++) { const v = bw[p * 4]; if (v !== 0 && v !== 255) only = false; if (v === 0) inkB++; }
ok(only, "bw is pure black / white"); ok(inkB > fw * fh * 0.05 && inkB < fw * fh * 0.25, "bw keeps the ink lines (" + inkB + ")");
ok(S.FILTERS.length >= 6 && S.FILTERS.every(f => f.length === 2), "filter list");

// text angle: lines drawn at 4 degrees are measured back
function lines(w, h, deg) { const g = new Float32Array(w * h).fill(240), a = deg * Math.PI / 180; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = -(x - w / 2) * Math.sin(a) + (y - h / 2) * Math.cos(a); if (((Math.round(v) % 18) + 18) % 18 < 3 && x > 30 && x < w - 30) g[y * w + x] = 20; } return g; }
[-6, -2, 0, 3, 7].forEach(d => { const t = S.textAngle(lines(400, 300, d), 400, 300); near(t.angle, d, 0.35, "text angle " + d); ok(!t.sideways, "not sideways " + d); });
function vlines(w, h) { const g = new Float32Array(w * h).fill(240); for (let y = 30; y < h - 30; y++) for (let x = 0; x < w; x++) if (x % 18 < 3) g[y * w + x] = 20; return g; }
ok(S.textAngle(vlines(400, 300), 400, 300).sideways, "up-and-down lines flagged sideways");

// page placement
const pA = S.placeOnPage(1000, 1414, "a4", 0); near(pA.w, 595.28, 0.5, "a4 width"); ok(pA.pw < pA.ph, "a4 portrait");
const pL = S.placeOnPage(2000, 1000, "letter", 18); ok(pL.pw > pL.ph, "wide picture turns the page"); ok(pL.x >= 18 - 1e-9 && pL.y >= 18 - 1e-9, "margin kept");
const pF = S.placeOnPage(1500, 3000, "fit", 0, 150); near(pF.pw, 720, 1e-9, "fit 150 dpi"); near(pF.ph, 1440, 1e-9, "fit 150 dpi h");
const sp = S.textSpots([{ text: "Hello", bbox: { x0: 100, y0: 200, x1: 300, y1: 240 } }, { text: "", bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }], 1000, 1414, pA);
ok(sp.length === 1 && sp[0].x > 59 && sp[0].x < 60 && sp[0].y > 0 && sp[0].y < pA.ph, "text spot placed");
ok(S.winAnsi("é “ok” — 日本") === 'é "ok" - ??', "winAnsi");
ok(/^Scan \d{4}-\d\d-\d\d \d\d\.\d\d$/.test(S.scanName()), "scan name");
ok(S.safeName('a/b:c*?') === "a b c", "safe name");
ok(JSON.stringify(S.move([1, 2, 3, 4], 0, 2)) === "[2,3,1,4]", "move");

console.log((bad ? "FAILED " + bad + " of " : "OK ") + n + " checks");
process.exit(bad ? 1 : 0);
