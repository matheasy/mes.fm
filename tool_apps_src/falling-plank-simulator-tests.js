/* node tool_apps_src/falling-plank-simulator-tests.js */
var P = require("./falling-plank-simulator/lib.js"), ok = 0, all = 0, D = P.D;
function near(n, a, b, tol) { all++; if (Math.abs(a - b) <= (tol == null ? 1e-9 : tol)) ok++; else console.log("FAIL", n, a, b); } function yes(n, v) { near(n, v ? 1 : 0, 1); }
function S(o) { return Object.assign({ l: 1, M: 1, m: 0, s: 1, a: 30, g: 9.81 }, o); }
/* the known facts of a bare plank */
near("k", P.body(S()).k, 1.5); near("I", P.body(S({ l: 2, M: 3 })).I, 4); near("critical", P.critical(1.5), Math.acos(Math.sqrt(2 / 3)) / D); near("critical 35.26", P.critical(1.5), 35.264, 1e-3); near("coins 2l/3", P.body(S({ l: 3 })).keep, 2);
[0, 10, 30, 35.2644, 60, 80].forEach(function (a) { near("down " + a, P.now(S(), a * D).down, 1.5 * 9.81 * Math.pow(Math.cos(a * D), 2), 1e-9); near("end " + a, P.now(S(), a * D).a, 1.5 * 9.81 * Math.cos(a * D), 1e-9); }); near("exactly g", P.now(S(), P.critical(1.5) * D).down, 9.81, 1e-9);
/* moment of inertia by adding up 20,000 slices, with and without the extra mass */
[[1, 0, 1], [2, 0.7, 0.4], [0.5, 3, 1.7]].forEach(function (q) { var l = 1.8, n = 20000, I = 0, C = 0; for (var i = 0; i < n; i++) { var r = (i + 0.5) * l / n; I += q[0] / n * r * r; C += q[0] / n * r; } var b = P.body(S({ l: l, M: q[0], m: q[1], s: q[2] })); near("I sum", b.I, I + q[1] * q[2] * q[2], 1e-6); near("C sum", b.C, C + q[1] * q[2], 1e-9); });
/* extra mass: at 2/3 changes nothing, nearer the hinge speeds the end up, at the end slows it, never below g on the floor */
near("mass at 2/3", P.body(S({ m: 5, s: 2 / 3 })).k, 1.5, 1e-12); yes("mass at end slows", P.body(S({ m: 1 })).k < 1.5 && P.body(S({ m: 1 })).k > 1); near("huge end mass -> 1", P.body(S({ m: 1e6 })).k, 1, 1e-5); yes("mass near middle speeds up", P.body(S({ m: 5, s: 0.4 })).k > 1.5);
/* time: small-angle limit (constant acceleration k g), scaling, and an independent brute-force run */
near("tiny angle", P.plankTime(S({ a: 0.01 })) / P.ballTime(S({ a: 0.01 })), Math.sqrt(1 / 1.5), 1e-5); near("length scaling", P.plankTime(S({ l: 4 })), 2 * P.plankTime(S()), 1e-9); near("mass free", P.plankTime(S({ M: 9 })), P.plankTime(S()), 1e-12);
[[10, 0, 1], [30, 0, 1], [55, 0.8, 1], [75, 2, 0.3], [88, 0, 1]].forEach(function (q) { var p = S({ a: q[0], m: q[1], s: q[2] }), b = P.body(p), th = q[0] * D, w = 0, t = 0, h = 2e-6; while (th > 0) { w += h * p.g * Math.cos(th) * b.C / b.I; th -= h * w; t += h; } near("brute T " + q, P.plankTime(p), t, 2e-5); });
/* RK4: lands at 0, keeps the energy, final speed */
[5, 30, 60, 85].forEach(function (a) { var p = S({ a: a, m: 0.6, s: 0.8, l: 1.3 }), f = P.fall(p); near("lands " + a, f.pts[600].th, 0, 1e-7); near("end speed " + a, -f.pts[600].w, f.wEnd, 1e-7); var worst = 0; f.pts.forEach(function (q) { worst = Math.max(worst, Math.abs(f.b.I * q.w * q.w / 2 + p.g * f.b.C * (Math.sin(q.th) - Math.sin(a * D)))); }); near("energy " + a, worst, 0, 1e-7);
	/* end acceleration from the path itself: second difference of the height against the formula, at three moments */
	[100, 300, 500].forEach(function (i) { var y = function (j) { return p.l * Math.sin(f.pts[j].th); }, num = -(y(i + 1) - 2 * y(i) + y(i - 1)) / (f.h * f.h); near("a_y " + a + "/" + i, num, P.now(p, f.pts[i].th, f.pts[i].w).downAll, 2e-3 * num); }); });
/* hinge force: Newton's law for the centre of mass, from the path */
(function () { var p = S({ a: 50, m: 0.5, s: 0.9 }), f = P.fall(p), i = 350, r = f.b.cm, X = function (j) { return r * Math.cos(f.pts[j].th); }, Y = function (j) { return r * Math.sin(f.pts[j].th); }, dd = function (F) { return (F(i + 1) - 2 * F(i) + F(i - 1)) / f.h / f.h; }, n = P.now(p, f.pts[i].th, f.pts[i].w); near("hx", n.hx, 1.5 * dd(X), 1e-2); near("hy", n.hy, 1.5 * (dd(Y) + 9.81), 1e-2); near("hinge at rest, flat: Mg/4", P.now(S(), 0).hy, 9.81 / 4); })();
/* the race */
var ti = P.tie(1.5); console.log("both land together at", ti.toFixed(3), "deg; critical", P.critical(1.5).toFixed(3)); yes("tie above critical", ti > P.critical(1.5)); near("tie is a tie", P.plankTime(S({ a: ti })), P.ballTime(S({ a: ti })), 1e-9); yes("plank wins at 30", P.plankTime(S()) < P.ballTime(S())); yes("ball wins at 70", P.plankTime(S({ a: 70 })) > P.ballTime(S({ a: 70 }))); near("no tie for k=1", P.tie(1), 0);
(function () { var f = P.fall(S({ a: (ti + P.critical(1.5)) / 2 })); yes("between: ball leads first", P.gap(f, f.T * 0.2) < 0); yes("between: plank wins", P.gap(f, f.T * 0.999) > 0); f = P.fall(S({ a: 30 })); for (var i = 1; i < 100; i++) if (P.gap(f, f.T * i / 100) <= 0) return yes("30 leads all the way", false); yes("30 leads all the way", true); })();
/* where the downward acceleration is g */
near("rg", P.now(S({ l: 2 }), 0.3).rg, 2 / (1.5 * Math.pow(Math.cos(0.3), 2)), 1e-12); near("rg flat", P.now(S(), 0).rg, 2 / 3, 1e-12);
(function () { var p = S({ a: 60 }), f = P.fall(p), i = 420, n = P.now(p, f.pts[i].th, f.pts[i].w), y = function (j) { return n.rg * Math.sin(f.pts[j].th); }; near("rg while moving", -(y(i + 1) - 2 * y(i) + y(i - 1)) / f.h / f.h, 9.81, 5e-3); })();
/* coins: inside 2l/3 ride, outside are left behind at once */
(function () { var f = P.fall(S({ a: 25 })); yes("inner coin rides", P.coin(f, 0.6, f.T * 0.6).on); var c = P.coin(f, 0.9, f.T * 0.6), s = f.at(f.T * 0.6); yes("outer coin floats", !c.on && c.y > c.x * Math.tan(s.th)); near("coin free fall", c.y, 0.9 * Math.sin(25 * D) - 9.81 * Math.pow(f.T * 0.6, 2) / 2, 1e-12); })();
[10, 20, 30, 45, 60, 75].forEach(function (a) { var f = P.fall(S({ a: a })), back = 0; for (var i = 1; i < 200; i++) if (P.coin(f, 0.95, f.T * i / 200).on) back = i; console.log("coin 0.95l at", a, back ? "touches again until " + back / 2 + "%" : "stays free"); });
console.log(ok + " / " + all + " passed"); process.exit(ok === all ? 0 : 1);
