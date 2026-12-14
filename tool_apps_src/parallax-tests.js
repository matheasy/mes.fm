// node tool_apps_src/parallax-tests.js : checks for MESPar (mes.fm/parallax)
"use strict";
var P = require("./parallax/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL: " + m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= (e || 1e-6), m + " (" + a + " vs " + b + ")"); }

// look direction / lookAt round trip
var d = P.lookDir(0, 0); near(d[2], -1, 1e-9, "forward is -z");
var la = P.lookAt([0, 0, 0], [3, 2, -5]), dd = P.lookDir(la.yaw, la.pitch), L = Math.hypot(3, 2, 5);
near(dd[0], 3 / L, 1e-9, "lookAt x"); near(dd[1], 2 / L, 1e-9, "lookAt y"); near(dd[2], -5 / L, 1e-9, "lookAt z");
var b = P.basis({ yaw: 30, pitch: 10, roll: 20 });
near(b.f[0] * b.r[0] + b.f[1] * b.r[1] + b.f[2] * b.r[2], 0, 1e-9, "basis f.r"); near(b.f[0] * b.u[0] + b.f[1] * b.u[1] + b.f[2] * b.u[2], 0, 1e-9, "basis f.u");
near(Math.hypot.apply(null, b.u), 1, 1e-9, "basis u unit");

// every preset: starts / ends sensibly, sorted, finite
P.PRESETS.forEach(function (pr) {
	[false, true].forEach(function (loop) {
		var k = P.presetKeys(pr.id, { dur: 5, amt: 1, focus: 10, fov: 50, loop: loop });
		ok(k.length >= 2, pr.id + " has keys");
		for (var i = 1; i < k.length; i++) ok(k[i].t >= k[i - 1].t, pr.id + " sorted");
		k.forEach(function (q) { P.PK.forEach(function (f) { ok(isFinite(q[f]), pr.id + " finite " + f); }); });
		near(k[0].t, 0, 1e-9, pr.id + " starts at 0");
		near(P.duration(k), loop && pr.id !== "sway" ? 10 : 5, 1e-9, pr.id + " duration loop=" + loop);
		if (loop && pr.id !== "sway") { var a = P.camAt(k, 0), z = P.camAt(k, 10); P.PK.forEach(function (f) { near(a[f], z[f], 1e-6, pr.id + " loop returns " + f); }); }
	});
});
// push moves forward, slide sideways
var push = P.presetKeys("push", { dur: 4, amt: 1, focus: 8 }); ok(P.camAt(push, 4).z < -1, "push goes forward"); near(P.camAt(push, 2).z, -1, 1e-9, "push halfway (smooth)");
var sl = P.presetKeys("slide", { dur: 4, amt: 1, focus: 8 }); ok(P.camAt(sl, 0).x < 0 && P.camAt(sl, 4).x > 0, "slide left to right");
// orbit keeps the focus point straight ahead
var orb = P.presetKeys("orbit", { dur: 6, amt: 1, focus: 10 });
[0, 1.7, 3, 6].forEach(function (t) { var p = P.camAt(orb, t), f = P.lookDir(p.yaw, p.pitch), dx = 0 - p.x, dz = -10 - p.z, l = Math.hypot(dx, dz); ok(Math.abs(f[0] - dx / l) < 0.02 && Math.abs(f[2] - dz / l) < 0.02, "orbit looks at focus t=" + t); });
// vertigo keeps the focus the same size: tan(fov/2) * (F - z) constant
var vk = P.presetKeys("vertigo", { dur: 4, amt: 1, focus: 10, fov: 40 });
[0, 4].forEach(function (t) { var p = P.camAt(vk, t); near(Math.tan(p.fov * Math.PI / 360) * (10 + p.z), Math.tan(20 * Math.PI / 180) * 10, 1e-3, "vertigo size t=" + t); });
// ease
near(P.EASE.smooth(0.5), 0.5, 1e-9, "smooth half"); near(P.EASE["in"](0.5), 0.25, 1e-9, "ease in");

// cards line up from the start camera: a card's corners project to its frame rect whatever its distance
[2, 7, 40].forEach(function (dist) {
	var c = { u0: -0.5, v0: -0.2, u1: 0.3, v1: 0.6, d: dist }, r = P.cardRect(c, 50, 16 / 9), th = Math.tan(25 * Math.PI / 180);
	near((r.x - r.w / 2) / (dist * th * 16 / 9), -0.5, 1e-9, "card left edge d=" + dist); near((r.y + r.h / 2) / (dist * th), 0.6, 1e-9, "card top d=" + dist);
});
var fr = P.fitRect(4000, 3000, 16 / 9); near(fr.v1, 1, 1e-9, "contain: full height"); near(fr.u1, (4 / 3) / (16 / 9), 1e-9, "contain: narrower");
var fc = P.fitRect(4000, 3000, 16 / 9, true); near(fc.u1, 1, 1e-9, "cover: full width"); ok(fc.v1 > 1, "cover: taller than frame");

// overscan: still camera needs 1; sliding needs more; looking backwards is impossible
near(P.overscan(P.presetKeys("still", { dur: 3 }), 20, 50, 16 / 9), 1, 1e-9, "still overscan 1");
var os = P.overscan(sl, 20, 50, 16 / 9); ok(os > 1 && os < 1.5, "slide overscan " + os);
ok(P.overscan([P.pose({ yaw: 180 })].map(function (q) { q.t = 0; return q; }), 20, 50, 1.7) === Infinity, "looking away = Infinity");

// depth helpers
near(P.depthToDist(1, 2, 50), 2, 1e-9, "nearest"); near(P.depthToDist(0, 2, 50), 50, 1e-9, "farthest");
var g = P.resample(Float32Array.from([0, 1, 2, 3]), 2, 2, 3, 3); near(g[4], 1.5, 1e-9, "resample middle"); near(g[8], 3, 1e-9, "resample corner");
var nd = P.normDepth(Float32Array.from({ length: 1000 }, function (_, i) { return i; })); near(nd[0], 0, 1e-9, "norm 0"); near(nd[999], 1, 1e-9, "norm 1");
var cuts = P.cutLevels(Float32Array.from({ length: 100 }, function (_, i) { return i / 99; }), 4); ok(cuts.length === 3 && cuts[0] < cuts[1] && cuts[1] < cuts[2], "cut levels");
ok(P.layerOf(0, cuts) === 0 && P.layerOf(1, cuts) === 3, "layerOf");

// fill holes: a hole in a flat colour fills with that colour; a split picture fills with its surroundings
var W = 32, H = 16, px = new Uint8ClampedArray(W * H * 4), mk = new Uint8Array(W * H);
for (var i = 0; i < W * H; i++) { var x = i % W; px[i * 4] = x < 16 ? 200 : 20; px[i * 4 + 1] = 100; px[i * 4 + 2] = 50; px[i * 4 + 3] = 255; mk[i] = (x >= 12 && x < 20 && (i / W | 0) > 3 && (i / W | 0) < 12) ? 0 : 1; }
var keep = Array.from(px);
P.fillHoles(px, W, H, mk);
ok(px[(8 * W + 12) * 4] > 150, "filled near the red side stays red: " + px[(8 * W + 12) * 4]);
ok(px[(8 * W + 19) * 4] < 80, "filled near the dark side stays dark: " + px[(8 * W + 19) * 4]);
var same = true; for (i = 0; i < W * H; i++) if (mk[i] && px[i * 4] !== keep[i * 4]) same = false; ok(same, "known pixels untouched");
for (i = 0; i < W * H; i++) ok(px[i * 4 + 1] === 100, "flat channel filled exactly");

// split into depth cards
var v = new Float32Array(W * H), rg = new Uint8ClampedArray(W * H * 4).fill(255);
for (i = 0; i < W * H; i++) v[i] = (i % W) / (W - 1);
var cards = P.splitDepth(rg, W, H, v, 3, { feather: 0, grow: 0 });
ok(cards.length === 3, "3 cards"); ok(cards[0].level < cards[1].level && cards[1].level < cards[2].level, "cards ordered far to near");
for (i = 0; i < W * H; i++) ok(cards[0].rgba[i * 4 + 3] === 255, "far card opaque everywhere");
ok(cards[2].rgba[3] === 0 && cards[2].rgba[(W - 1) * 4 + 3] === 255, "near card only on the near side");
var sh = cards.reduce(function (s, c) { return s + c.share; }, 0); near(sh, 1, 1e-9, "shares add up");

// bent mesh: tears drop triangles where depth jumps, vertices sit on the start camera's rays
var vv = new Float32Array(16 * 9); for (i = 0; i < vv.length; i++) vv[i] = (i % 16) < 8 ? 0 : 1;
var bm = P.bentMesh(vv, 16, 9, { u0: -1, v0: -1, u1: 1, v1: 1 }, 2, 40, 50, 16 / 9, 3);
ok(bm.dropped > 0 && bm.index.length === (15 * 8 * 2 - bm.dropped) * 3, "tears: " + bm.dropped);
var bm2 = P.bentMesh(vv, 16, 9, { u0: -1, v0: -1, u1: 1, v1: 1 }, 2, 40, 50, 16 / 9, 0); ok(bm2.dropped === 0, "no tear");
var th = Math.tan(25 * Math.PI / 180); near(bm.pos[0] / (-bm.pos[2] * th * 16 / 9), -1, 1e-6, "vertex on its ray x"); near(bm.pos[1] / (-bm.pos[2] * th), 1, 1e-6, "vertex on its ray y");

// output helpers + settings
ok(P.avcCodec(1920, 1080, 30) === "avc1.640028", "avc 1080p30"); ok(P.avcCodec(3840, 2160, 30) === "avc1.640033", "avc 4k30");
ok(P.fmtTime(65.25) === "1:05.3", "fmtTime " + P.fmtTime(65.25));
var cs = P.cleanSettings({ preset: "nope", dur: 999, fps: 7, view: "x", bg: "red", size: "1080x1920" });
ok(cs.preset === "push" && cs.dur === 120 && cs.fps === 30 && cs.view === "both" && cs.bg === "#0b1220" && cs.size === "1080x1920", "cleanSettings");
near(P.aspectOf("1080x1920"), 0.5625, 1e-9, "aspect");

// cut-out masks
var mw = 20, mh = 10, mm = new Uint8Array(mw * mh); P.polyFill(mm, mw, mh, [[2, 2], [12, 2], [12, 8], [2, 8]], 1);
ok(P.maskCount(mm) === 60, "square polygon fills 10x6: " + P.maskCount(mm)); ok(mm[2 * mw + 2] === 1 && mm[1 * mw + 2] === 0 && mm[2 * mw + 12] === 0, "polygon edges");
var tri = P.polyFill(new Uint8Array(mw * mh), mw, mh, [[0, 0], [20, 0], [0, 10]], 1); ok(Math.abs(P.maskCount(tri) - 100) <= 6, "triangle area ~100: " + P.maskCount(tri));
var dot = P.stamp(new Uint8Array(400), 20, 20, 10, 10, 3, 1); ok(Math.abs(P.maskCount(dot) - Math.PI * 9) <= 4, "dab area ~28: " + P.maskCount(dot));
var line = P.stroke(new Uint8Array(400), 20, 20, [2, 10], [18, 10], 1.5, 1); ok(line[10 * 20 + 10] === 1 && line[0] === 0, "stroke");
P.stamp(dot, 20, 20, 10, 10, 3, 0); ok(P.maskCount(dot) === 0, "erase dab");
var g2 = P.grow(mm, mw, mh, 1); ok(P.maskCount(g2) === 96, "grow 1px: " + P.maskCount(g2)); ok(P.maskCount(P.grow(mm, mw, mh, -1)) === 32, "shrink 1px");
var fa = P.feather(mm, mw, mh, 2); ok(fa[5 * mw + 7] === 1 && fa[5 * mw + 2] < 1 && fa[5 * mw + 2] > 0, "feather softens the edge only");
var dp = P.depthPick(Float32Array.from([0, 0.3, 0.6, 0.9]), 0.5); ok(dp.join("") === "0011", "depthPick");

// the Video Editor's 3D parallax look settings
global.window = global.window || {}; var V = require("./video/lib.js"); V = V.MESVed || V;
ok(V.pxOf({}) === null && V.pxOf({ px: { on: false } }) === null, "pxOf off");
var px = V.pxOf({ px: { on: true, preset: "nope", amt: 9, n: 1, ratio: 0, mode: "x" } });
ok(px.preset === "push" && px.amt === 3 && px.n === 2 && px.ratio === 5 && px.mode === "split", "pxOf cleans " + JSON.stringify(px));
ok(V.PX_PRESETS.every(function (q) { return P.PRESETS.some(function (r) { return r.id === q[0]; }); }), "video presets exist in MESPar");
ok(V.pxKey("m1", px) !== V.pxKey("m1", Object.assign({}, px, { n: 3 })) && V.pxKey("m1", px) === V.pxKey("m1", Object.assign({}, px, { preset: "orbit", amt: 2 })), "pxKey: cards change it, the move does not");

// own keyframes + the engine's keys
ok(P.cleanKeys([{ t: 1 }]) === null && P.cleanKeys("x") === null && P.cleanKeys([{ t: 0 }, { t: 0 }]) === null, "cleanKeys needs two different times");
var ck = P.cleanKeys([{ t: 2, x: 1, fov: 999, ease: "nope" }, { t: 0, pitch: 200 }, null]);
ok(ck.length === 2 && ck[0].t === 0 && ck[0].pitch === 89 && ck[1].fov === 120 && ck[1].ease === "smooth", "cleanKeys sorts + clamps " + JSON.stringify(ck));
var lk = P.lookKeys({ preset: "push", amt: 1 }, 5), lk2 = P.presetKeys("push", { dur: 1, amt: 1, focus: 4 * 1.6, fov: 50 });
ok(JSON.stringify(lk) === JSON.stringify(lk2), "lookKeys = the engine's old preset keys");
var own = P.lookKeys({ preset: "push", keys: [{ u: 0, z: 0 }, { u: 1, z: -3, yaw: 10 }] }, 5);
ok(own.length === 2 && own[1].t === 1 && own[1].z === -3 && own[1].yaw === 10 && own[0].u === undefined, "lookKeys uses the look's own keys");
near(P.camAt(own, 0.5).z, -1.5, 1e-9, "own keys interpolate");
ok(P.lookKeys({ preset: "push", keys: [{ u: 0.5 }] }, 5).length === lk.length, "one own key = the preset");

// scene file
var bend = { v: Float32Array.from([0, 0.123456, 0.5, 1]), gw: 2, gh: 2, near: 4, far: 20, tear: 1.12 };
var sj = P.sceneJson({ preset: "orbit", dur: 8 }, [{ t: 0 }, { t: 8, x: 2 }], [{ name: "Sky", d: 90, size: 110, u0: -1, v0: -1, u1: 1, v1: 1, w: 1600, h: 900, fit: "cover", canvas: {}, tex: {} }, { name: "Hill", kind: "bent", d: 20, bend: bend, w: 800, h: 450 }], 1);
ok(sj.app === "mes-parallax" && sj.cards[0].file === "cards/1.png" && sj.cards[1].sel && !sj.cards[0].canvas && !sj.cards[0].tex, "sceneJson cards");
ok(sj.cards[1].bend.v[1] === 0.1235 && sj.keys.length === 2 && sj.settings.preset === "orbit", "sceneJson rounds depth, keeps keys");
var rs = P.readScene(JSON.parse(JSON.stringify(sj)));
ok(rs.cards.length === 2 && rs.cards[0].d === 90 && rs.cards[0].size === 110 && rs.cards[0].fit === "cover" && rs.cards[1].sel && rs.keys[1].x === 2 && rs.settings.dur === 8, "readScene round trip");
ok(rs.cards[1].bend.v instanceof Float32Array && rs.cards[1].bend.gw === 2 && Math.abs(rs.cards[1].bend.v[2] - 0.5) < 1e-6, "readScene bend grid");
function throws(f) { try { f(); return false; } catch (e) { return true; } }
ok(throws(function () { P.readScene({ app: "other", cards: [] }); }), "readScene: not ours");
ok(throws(function () { P.readScene({ app: "mes-parallax", cards: [{ file: "../x.png" }] }); }), "readScene: bad file name");
ok(throws(function () { P.readScene({ app: "mes-parallax", cards: [{ file: "cards/1.png", kind: "bent", bend: { gw: 3, gh: 3, v: [1] } }] }); }), "readScene: damaged bend");
ok(throws(function () { P.readScene({ app: "mes-parallax", v: 99, cards: [] }); }), "readScene: newer version");

var pk = V.pxOf({ px: { on: true, own: true, keys: [{ u: 1, x: 2, fov: 999 }, { u: -1, ease: "zz" }] } });
ok(pk.own && pk.keys.length === 2 && pk.keys[0].u === 0 && pk.keys[1].fov === 120 && pk.keys[0].ease === "smooth", "pxOf own keys " + JSON.stringify(pk.keys));
ok(!V.pxOf({ px: { on: true, own: true, keys: [{ u: 0.3 }] } }).own && !V.pxOf({ px: { on: true, own: false, keys: pk.keys } }).own, "pxOf: own needs two keys and the tick");
ok(V.pxKey("m1", pk) === V.pxKey("m1", V.pxOf({ px: { on: true } })), "own keys do not prepare the picture again");
var pv = P.lookKeys(pk, pk.ratio); ok(pv.length === 2 && pv[1].x === 2, "video keys go through MESPar.lookKeys");

console.log((bad ? bad + " of " : "all ") + n + " checks " + (bad ? "FAILED" : "passed"));
process.exit(bad ? 1 : 0);
