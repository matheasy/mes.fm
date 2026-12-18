// node tool_apps_src/vfx-tests.js : the shared effects + sounds of mes.fm/main_js/vfx.js
const X = require("../mes.fm/main_js/vfx.js");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
// rng
const a = X.rng(5), b = X.rng(5); ok(a() === b() && a() === b(), "rng repeats");
const c = X.rng(6); ok(c() !== X.rng(5)(), "rng seeds differ");
// bolt: deterministic, ends where asked, branches follow the setting
const p = { x0: 0.5, y0: 0, x1: 0.4, y1: 1, branches: 0.6 };
const B1 = X.bolt(3, p, 1000, 800), B2 = X.bolt(3, p, 1000, 800), B3 = X.bolt(4, p, 1000, 800);
ok(JSON.stringify(B1) === JSON.stringify(B2), "bolt same seed same shape");
ok(JSON.stringify(B1) !== JSON.stringify(B3), "bolt other seed other shape");
const m = B1.segs[0].pts; ok(m[0] === 500 && m[1] === 0 && m[m.length - 2] === 400 && m[m.length - 1] === 800, "main channel ends");
ok(m.length / 2 === 129, "main channel 7 halvings = 129 points");
ok(B1.segs.every(s => s.pts.every(Number.isFinite)), "finite points");
ok(X.bolt(3, Object.assign({}, p, { branches: 0 }), 1000, 800).segs.length === 1, "no branches");
ok(B1.segs.length > 3, "branches");
// strike times
const T = X.strikeTimes(20, { rate: 1 }, 2); ok(T[0] === 0.05 && T.every((t, i) => !i || t > T[i - 1]) && T[T.length - 1] < 20, "strikes sorted, inside the clip");
ok(X.strikeTimes(20, { rate: 3 }, 2).length > T.length, "faster rate = more strikes");
ok(X.flashAt(0.06, {}, 2).i === 1 && X.flashAt(0.06, {}, 2).n === 0, "bright at the strike");
ok(X.flashAt(0.02, {}, 2).i === 0, "dark before");
ok(X.flashAt(T[1] + 0.6, { rate: 1 }, 2).i === 0 && X.flashAt(T[1] + 0.01, { rate: 1 }, 2).n === 1, "second strike");
// draw: every kind runs on a stub canvas, never throws, still + animated
const grad = { addColorStop() {} };
const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : (k === "createRadialGradient" || k === "createLinearGradient" ? () => grad : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
X.KINDS.forEach(K => { ok(!!X.PARAMS[K.k], "params for " + K.k); let e = null; try { X.draw(ctx, K.k, {}, 640, 360, 1.3, 7); X.draw(ctx, K.k, {}, 640, 360, 0, 7, { anim: false }); } catch (er) { e = er; } ok(!e, "draw " + K.k + (e ? ": " + e.message : "")); });
X.KINDS.forEach(K => (X.PARAMS[K.k] || []).forEach(q => ok(q[0] in K.def, K.k + " default for " + q[0])));
// sounds
X.SOUNDS.forEach(S => {
	const ch = X.sound(S.k, { sr: 8000, seed: 3 }); ok(ch.length === 2 && ch[0].length === Math.round(S.dur * 8000), S.k + " length");
	let pk = 0, ss = 0, fin = true; for (let i = 0; i < ch[0].length; i++) { const v = ch[0][i], w = ch[1][i]; if (!isFinite(v) || !isFinite(w)) fin = false; pk = Math.max(pk, Math.abs(v), Math.abs(w)); ss += v * v; }
	ok(fin, S.k + " finite"); ok(pk <= 0.851 && pk > 0.8, S.k + " peak 0.85 (" + pk + ")"); ok(ss / ch[0].length > 1e-5, S.k + " not silent");
	ok(Math.abs(ch[0][ch[0].length - 1]) < 1e-3, S.k + " ends quiet");
});
const t1 = X.sound("thunder", { sr: 8000, seed: 1 }), t2 = X.sound("thunder", { sr: 8000, seed: 1 }); ok(t1[0].every((v, i) => v === t2[0][i]), "sound repeats with the seed");
ok(X.sound("thunder", { sr: 8000, dur: 12, times: [0.05, 5] })[0].length === 96000, "thunder with times");
const sf = X.soundFor("lightning", {}, 10, 4, 8000); ok(sf && sf.kind === "thunder" && sf.ch[0].length === 14 * 8000, "lightning clip gets thunder 4 s longer");
ok(X.soundFor("rays", {}, 5, 1) === null, "light rays: no sound");
ok(X.soundFor("rain", {}, 6, 1, 8000).ch[0].length === 48000, "rain as long as the clip");
// wav
const w = new DataView(X.wav([new Float32Array([0, 1, -1]), new Float32Array([0.5, 0, 0])], 8000));
ok(w.byteLength === 44 + 12 && w.getUint32(24, true) === 8000 && w.getInt16(46, true) === 16383 && w.getInt16(48, true) === 32767 && w.getInt16(52, true) === -32768, "wav");
console.log(bad ? bad + " of " + n + " failed" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
