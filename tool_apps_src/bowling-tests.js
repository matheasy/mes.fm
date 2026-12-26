/* Tests for MES Bowling: node tool_apps_src/bowling-tests.js (scoring of all four games, notation, best possible score, ball motion).
   With RAPIER=/path/to/rapier3d-compat 0.14 (rapier.es.js saved as .mjs) also the pin physics: strikes from the pocket, stable racks. */
"use strict";
const B = require("./bowling/lib.js");
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + ": " + JSON.stringify(a) + " should be " + JSON.stringify(b)); }
const R = (t, s, m) => { const p = B.parse(t, s, m); ok(p.bad === null, "parses " + s + " (" + p.bad + ")"); return p.rolls; }, T = (t, s, m) => B.analyse(t, R(t, s, m), m);
const cums = (a) => a.frames.map((f) => f.cum);
// ten-pin: the examples of the MES video
eq(cums(T("ten", "X X 7/ 5 2")), [27, 47, 62, 69], "MES example"); ok(T("ten", "X X 7/ 52").total === 69, "written together");
eq(T("ten", "-- -- -- -- -- -- -- -- -- X X 7").total, 27, "tenth frame X X 7"); eq(T("ten", "-- -- -- -- -- -- -- -- -- 7/5").total, 15, "tenth frame 7 / 5");
let a = T("ten", "XXXXXXXXXXXX"); ok(a.total === 300 && a.over && a.frames.length === 10, "perfect 300"); eq(cums(a)[4], 150, "30 a frame");
ok(T("ten", "9/9/9/9/9/9/9/9/9/9/9").total === 190, "all spares 190"); ok(T("ten", "9-9-9-9-9-9-9-9-9-9-").total === 90, "90"); ok(T("ten", "5/5/5/5/5/5/5/5/5/5/5").total === 150, "150"); ok(T("ten", "--------------------").total === 0, "gutter game");
ok(T("ten", "X 9/ X 9/ X 9/ X 9/ X 9/ X").total === 200, "Dutch 200"); ok(T("ten", "X 7/ 9- X -8 8/ -6 X X X 8 1").total === 167, "the 167 example");
a = T("ten", "9-9-9-9-9-9-9-9-9- 5 3"); ok(a.over && a.frames[9].r.length === 2, "no third ball without a mark");
a = B.analyse("ten", [10, 10, 7]); eq(a.frames.map((f) => f.score), [27, null, null], "waiting for bonus throws"); eq(a.total, 10 + 10 + 7 + 10 + 7 + 7, "pins and bonuses so far"); eq(a.cur, { f: 2, b: 1, up: 3 }, "three pins stand");
ok(B.analyse("ten", []).max === 300, "max at the start"); ok(B.analyse("ten", [9, 0]).max === 279, "max after an open 9"); ok(B.analyse("ten", [9, 1]).max === 290, "max after a spare"); ok(B.analyse("ten", [5]).max === 290, "max in the middle of a frame");
ok(!B.legal("ten", [7], 4) && B.legal("ten", [7], 3) && !B.legal("ten", new Array(12).fill(10), 0), "legal throws"); ok(B.parse("ten", "75").bad === "5", "7 and 5 do not fit"); ok(B.parse("ten", "/").rolls.length === 1 && B.parse("ten", "4X").bad === "X", "notation errors");
const mk = (t, s) => { const x = T(t, s); return x.frames.map((f, i) => B.marks(t, f, i).join("")); };
eq(mk("ten", "X 7/ 9- -/ 81 X X X X X9/"), ["X", "7/", "9-", "-/", "81", "X", "X", "X", "X", "X9/"], "marks"); eq(mk("ten", "-- -- -- -- -- -- -- -- -- 9/X")[9], "9/X", "tenth marks"); eq(mk("ten", "-- -- -- -- -- -- -- -- -- XXX")[9], "XXX", "three strikes");
eq(B.terms("ten", [10, 10, 7, 3, 5, 2], 1).map((q) => q.v), [10, 7, 3], "terms of frame 2"); eq(B.terms("ten", [7, 3, 5], 0).map((q) => [q.v, !!q.bonus]), [[7, false], [3, false], [5, true]], "terms of a spare");
// current-frame scoring
ok(T("ten", "XXXXXXXXXX", "now").total === 300 && T("ten", "XXXXXXXXXX", "now").over, "ten strikes = 300"); ok(T("ten", "9/9/9/9/9/9/9/9/9/9/", "now").total === 190, "current: 19 a frame"); ok(T("ten", "X 7/ 5 2", "now").total === 30 + 17 + 7, "current mixed");
// five-pin
eq(cums(T("five", "X 3 / 5 3 4")), [30, 50, 62], "MES five-pin example"); ok(T("five", "X X X X X X X X X X X X").total === 450, "450"); ok(B.analyse("five", []).max === 450, "five max");
a = T("five", "5 5 5"); ok(a.frames[0].clear && !a.frames[0].spare && a.frames[0].score === 15 && a.frames[0].done, "third ball clear is no spare"); ok(!B.legal("five", [], 1) && !B.legal("five", [], 14) && B.legal("five", [], 13) && B.legal("five", [13], 2) && !B.legal("five", [13], 1), "values that exist"); ok(B.pts("five", 0b01110) === 11 && B.nameOf("five", 0b01110) === "Aces" && B.nameOf("five", 0b00100) === "Head pin only", "names");
a = T("five", "- - - - - - - - - - - - - - - - - - - - - - - - - - - X 5 /"); ok(a.total === 30 && a.over, "MES tenth frame X 5 / = 30"); eq(B.marks("five", a.frames[9], 9), ["X", "5", "/"], "five tenth marks"); a = T("five", "- - - - - - - - - - - - - - - - - - - - - - - - - - - 5 5 5"); ok(a.total === 15 && a.over && a.frames[9].clear && B.marks("five", a.frames[9], 9).join("") === "555", "tenth, clear with three");
// candlepin and duckpin
ok(T("candle", "XXXXXXXXXXXX").total === 300, "candle 300"); a = T("candle", "4 3 3 X 5/ 2 3 1"); eq(cums(a), [10, 30, 42, 48], "candle mixed"); ok(T("duck", "5/ 5/ 5/ 5/ 5/ 5/ 5/ 5/ 5/ 5/5").total === 150, "duck spares"); a = T("candle", "--- --- --- --- --- --- --- --- --- 5 4 1"); ok(a.over && a.total === 10 && a.frames[9].clear, "three balls in the tenth");
// what is needed
ok(B.need("ten", [], 300).strikes === 12, "300 needs 12"); ok(!B.need("ten", [9, 0], 280).ok, "280 is gone"); ok(B.need("ten", new Array(9).fill([9, 0]).flat(), 100).strikes === 2, "two strikes for 100 from 81 " + JSON.stringify(B.need("ten", new Array(9).fill([9, 0]).flat(), 100)));
// splits
const up = (...l) => l.reduce((m, i) => m | 1 << (i - 1), 0); ok(B.isSplit("ten", up(7, 10)) && B.isSplit("ten", up(4, 6, 7, 10)) && B.isSplit("ten", up(3, 10)) && !B.isSplit("ten", up(2, 4, 5)) && !B.isSplit("ten", up(1, 7)) && !B.isSplit("ten", up(10)) && B.isSplit("ten", up(5, 7)), "splits");
// random games: totals never fall, max never rises, final <= max
const rnd = B.rng("games"); for (const t of ["ten", "five", "candle", "duck"]) for (let g = 0; g < 60; g++) { const r = []; let x = B.analyse(t, r), lm = x.max, lt = 0, good = true; while (!x.over) { const c = B.subsets(t).filter((v) => B.legal(t, r, v)); r.push(rnd() < 0.3 ? x.cur.up : c[Math.floor(rnd() * c.length)]); x = B.analyse(t, r); if (x.total < lt || (x.max !== null && x.max > lm)) good = false; lt = x.total; if (x.max !== null) lm = x.max; } const s = x.frames.map((f, i) => B.marks(t, f, i).join(" ")).join(" "); if (x.total > lm || x.frames[9].cum !== x.total || JSON.stringify(B.parse(t, s).rolls) !== JSON.stringify(r)) good = false; if (!good) { ok(false, "random " + t + " " + s); break; } else pass++; }
// the ball
let b = B.run("ten", { x: 0, a: 0, v: 8, rpm: 0, ax: 0 }, "dry", 60); ok(b.roll && Math.abs(b.vd - 40 / 7) < 0.02, "a sliding ball ends at 5/7 of its speed (" + b.vd + ")"); ok(Math.abs(b.x) < 1e-9, "straight");
const hk = { x: 0.2, a: 0.02, v: 8, rpm: 280, ax: -50 }; b = B.run("ten", hk, "house", 18.288); ok(b.vx < -0.2 && b.t > 2 && b.t < 2.8, "a right-hander's ball hooks left"); const m1 = B.run("ten", hk, "house", 12), str = 0.2 + 12 * Math.tan(0.02); ok(Math.abs(m1.x - str) < 0.2, "little hook in the oil (" + (m1.x - str) + ")"); let l = B.run("ten", { x: -0.2, a: -0.02, v: 8, rpm: 280, ax: 50 }, "house", 18.288); ok(Math.abs(l.x + b.x) < 1e-9, "left-hander is the mirror image");
for (const t of ["ten", "five", "candle", "duck"]) for (const x of [-0.4, 0, 0.066, 0.4]) { const n = B.normal(t, 1), q = B.plan(t, n, "house", x, 18.288); ok(Math.abs(B.run(t, q, "house", 18.288).x - x) < 0.02, t + " aim at " + x); }
b = B.run("ten", { x: 0, a: 0.08, v: 8, rpm: 0, ax: 0 }, "house", 18.288); ok(b.gut === 1 && Math.abs(b.x) > B.LANE.half, "gutter");
(async () => {
	if (process.env.RAPIER) {
		const Ra = (await import(require("path").resolve(process.env.RAPIER))).default; await Ra.init(); const P = require("./bowling/pins.js");
		for (const t of ["ten", "five", "candle", "duck"]) { const D = P.create(Ra, t), F = B.full(t); D.rack(F); for (let i = 0; i < 300; i++) D.step(); ok(D.standing() === F && D.quiet(), t + " rack stands still"); const n = B.normal(t, 1); let s = 0, best = 0; for (let i = 0; i < 6; i++) { D.rack(F); const left = D.sim({ ...n, a: B.aim(t, n, "house", (t === "ten" ? 0.066 : 0.055) + (i - 3) * 0.002, P.HEAD) }, "house"); s += left === 0; best = Math.max(best, B.pts(t, F & ~left)); } console.log(t + ": " + s + " strikes of 6 from the pocket"); ok(t === "ten" ? s >= 4 : best >= 6, t + " pocket"); D.rack(F); D.sim({ x: 0.45, a: 0.05, v: 8, rpm: 0, ax: 0 }, "house"); ok(D.standing() === F, t + " gutter ball touches nothing"); if (t === "ten") { D.rack(up(10)); const x = B.aim(t, { ...n, rpm: 0 }, "house", 0.44, P.HEAD); ok(D.sim({ ...n, rpm: 0, a: x }, "house") === 0, "ten-pin spare"); } D.free(); }
	}
	console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
})();
