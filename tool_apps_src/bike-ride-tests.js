/* node tool_apps_src/bike-ride-tests.js */
const R = require("./bike-ride/lib.js"); let pass = 0, fail = 0;
function ok(c, t) { if (c) pass++; else { fail++; console.log("FAIL " + t); } }
function near(a, b, e, t) { ok(Math.abs(a - b) <= e, t + ": " + a + " vs " + b); }
// the same ride every time
const A = R.world({ place: "ridge", seed: "a1", km: 2 }), B = R.world({ place: "ridge", seed: "a1", km: 2 }), C = R.world({ place: "ridge", seed: "a2", km: 2 });
ok(A.H(40, 500) === B.H(40, 500) && A.H(40, 500) !== C.H(40, 500), "seeded");
for (const pl of R.ORDER) for (const km of [2, 5, 10]) for (const seed of ["1", "k7", "zz9"]) {
	const W = R.world({ place: pl, seed, km }), tag = pl + km + seed; let maxStep = 0, minG = 9, maxG = -9, minR = 1e9, hAt = 0;
	near(W.at(0).y, W.top, 0.01, tag + " top"); near(W.at(W.len).y, 2.4, 0.05, tag + " ends by the water");
	for (let s = 0; s < W.len; s += 5) {
		const p = W.at(s), q = W.at(s + 5), h = W.H(p.x, p.z), t = W.trail(p.x, p.z); hAt = Math.max(hAt, Math.abs(h - p.y)); if (Math.abs(t.d) > 0.05 || Math.abs(t.s - s) > 0.1) { ok(false, tag + " trail lookup " + s); break; }
		const g = (q.y - p.y) / 5; minG = Math.min(minG, g); maxG = Math.max(maxG, g); minR = Math.min(minR, 5 / Math.max(1e-6, Math.abs(q.th - p.th))); ok(Math.abs(p.th) < 1.45, tag + " never turns back"); if (fail > 20) break;
		for (const d of [-60, -20, -3, 3, 20, 60]) { const a = W.H(p.x + d, p.z), b = W.H(p.x + d + 0.5, p.z); maxStep = Math.max(maxStep, Math.abs(a - b)); if (!isFinite(a)) ok(false, tag + " finite"); }
	}
	ok(hAt < 0.12, tag + " ground = trail height, off by " + hAt.toFixed(3)); ok(minG > -0.2 && maxG < 0.06, tag + " slopes " + minG.toFixed(3) + " " + maxG.toFixed(3)); ok(minR > 13, tag + " bends " + minR.toFixed(1));
	ok(W.H(W.at(W.len).x, W.zEnd + 200) < 0, tag + " sea at the end");
}
// is the sea in sight? some ground within 3 km is under water
for (const pl of R.ORDER) { const W = R.world({ place: pl, seed: "3", km: 5 }); let sea = 0; for (let i = 0; i < 40; i++) { const p = W.at(i * 120); for (let x = 200; x < 3000; x += 200) if (W.H(p.x + x, p.z) < 0 || W.H(p.x - x, p.z) < 0) { sea++; break; } } ok(sea > 12, pl + " water in sight " + sea + "/40"); }
// physics on a plane: a made-up world
function plane(g, len) { return { len: len || 1e6, place: { free: 1e9 }, trail: (x, z, o) => { o = o || {}; o.d = 0; o.s = z; o.th = 0; o.e = 100; return o; }, at: (s) => ({ x: 0, z: s, y: 0, th: 0 }), H: (x, z) => g * z, slopeAt: () => g }; }
const run = (b, W, c, t, dt = 1 / 120) => { for (let i = 0; i < t / dt; i++) R.step(b, W, c, dt); return b; };
let W = plane(-0.05), b = R.bikeAt(W, 0); run(b, W, {}, 200); near(b.v, R.rollSpeed(0.05), 0.05, "terminal speed on 5 %"); ok(b.v > 9 && b.v < 11, "about 36 km/h: " + b.v);
W = plane(0); b = R.bikeAt(W, 0); b.v = 8; run(b, W, {}, 1); near(b.v, 8 - (0.016 * 9.81 + 0.3 * 60 / 86), 0.05, "coasting slows"); run(b, W, {}, 400); ok(b.v === 0, "stops on the flat");
b = R.bikeAt(W, 0); run(b, W, { pedal: 1 }, 200); near(170, (0.016 * 86 * 9.81 + 0.3 * b.v * b.v) * b.v, 3, "170 W = drag x speed"); ok(b.v * 3.6 > 22 && b.v * 3.6 < 30, "170 W gives " + (b.v * 3.6).toFixed(1) + " km/h");
b = R.bikeAt(W, 0); b.v = 10; let d0 = b.dist; run(b, W, { brake: 1 }, 6); ok(b.v === 0 && b.dist < 14 && b.dist > 8, "full brakes from 36 km/h: " + b.dist.toFixed(1) + " m"); run(plane && b, plane(-0.05), { brake: 1 }, 5); ok(b.v === 0, "brakes hold on a slope");
// leaning: turn rate = g tan(lean) / v
b = R.bikeAt(W, 0); b.v = 8; for (let i = 0; i < 240; i++) { b.v = 8; R.step(b, W, { steer: 0.5 }, 1 / 120); } const psi = b.psi; b.v = 8; R.step(b, W, { steer: 0.5 }, 1 / 120); near((psi - b.psi) * 120, 9.81 * Math.tan(b.lean) / b.v, 0.03, "lean and turn"); ok(b.x < 0 && b.lean > 0.2, "right is -x");
b = R.bikeAt(W, 0); b.v = 8; R.step(b, W, { steer: 1 }, 1 / 60); R.step(b, W, { steer: 1 }, 1 / 60); ok(b.bar < 0, "countersteer first");
// energy never appears from nowhere
W = plane(-0.03); b = R.bikeAt(W, 0); let e0 = 0; for (let i = 0; i < 6000; i++) { R.step(b, W, {}, 1 / 120); const E = 0.5 * 86 * b.v * b.v + 86 * 9.81 * -0.03 * b.z; if (E > e0 + 0.6) { ok(false, "energy grows"); break; } e0 = E; }
// the ride that steers itself stays on the trail, at every pace, in every place, down to the beach
for (const pl of R.ORDER) for (const pace of [5, 7, 10]) { const W = R.world({ place: pl, seed: "q" + pace, km: 2 }), b = R.bikeAt(W, 0); let off = 0, lean = 0, t = 0, vm = 0; while (!b.end && t < 1500) { R.step(b, W, R.autopilot(b, W, pace), 1 / 60); t += 1 / 60; off = Math.max(off, Math.abs(b.d)); lean = Math.max(lean, Math.abs(b.lean)); vm = Math.max(vm, b.v); }
	ok(b.end, pl + pace + " arrives (s " + b.s.toFixed(0) + ", v " + b.v.toFixed(2) + ")"); ok(off < 0.9, pl + pace + " on the trail: " + off.toFixed(2)); ok(lean < 0.45, pl + pace + " calm lean " + lean.toFixed(2)); ok(vm < pace + 1.6, pl + pace + " pace " + vm.toFixed(1)); if (pace === 7) console.log(pl, "2 km in", (t / 60).toFixed(1), "min, off", off.toFixed(2), "lean", lean.toFixed(2)); }
// hands off the bars, or steering hard to one side: never past the free strip
for (const st of [0, 1, -1]) { const W = R.world({ place: "ridge", seed: "e", km: 2 }), b = R.bikeAt(W, 0); let off = 0; for (let i = 0; i < 60 * 200; i++) { R.step(b, W, { steer: st, pedal: 0.3 }, 1 / 60); off = Math.max(off, Math.abs(b.d)); } ok(off < W.place.free + 6, "stays near with steer " + st + ": " + off.toFixed(1)); }
// breathing
let q = R.breath("box", 0); ok(q.word === "Breathe in" && q.left === 4 && q.size === 0, "box in"); ok(R.breath("box", 5).word === "Hold" && R.breath("box", 9).word === "Breathe out" && R.breath("box", 13).size === 0 && R.breath("box", 17).n === 1, "box"); ok(R.breath("calm", 4.1).word === "Breathe out", "no empty hold");
// quality
let g = R.governor(3, 4); for (let i = 0; i < 200; i++) g.add(0.035); ok(g.level < 3, "slow: down"); g = R.governor(2, 4); for (let i = 0; i < 60 * 30; i++) g.add(1 / 60); ok(g.level === 4, "fast: up"); g = R.governor(3, 4); for (let i = 0; i < 60 * 30; i++) g.add(1 / 48); ok(g.level === 3, "in between: stays"); g = R.governor(3, 4); for (let i = 0; i < 90; i++) g.add(0.035); for (let i = 0; i < 3000; i++) g.add(1 / 60); ok(g.level === 2 || g.level === 1, "does not swing back to a level that failed: " + g.level); ok(!g.add(3), "a pause is not slowness");
// codes
ok(JSON.stringify(R.parse(R.code({ place: "mesa", km: 10, seed: "ab1" }))) === JSON.stringify({ place: "mesa", km: 10, seed: "ab1" }), "code"); ok(!R.parse("9-5-a") && !R.parse("1-3-a") && !R.parse("x") && !R.parse("1-5-<b>"), "bad codes");
let t0 = process.hrtime.bigint(); for (let i = 0; i < 2e5; i++) A.H((i % 900) - 450, i % 2000); console.log("H: " + (Number(process.hrtime.bigint() - t0) / 2e5).toFixed(0) + " ns"); console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
