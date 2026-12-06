/* node tool_apps_src/gyroscope-simulator-tests.js -- step 1 (spinning top on glass): the simulator against the page's formulas */
"use strict";
var G = require("./gyroscope-simulator/lib.js"), pass = 0, fail = 0;
function ok(c, msg) { if (c) pass++; else { fail++; console.log("FAIL: " + msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + " (got " + a + ", want " + b + " +/- " + tol + ")"); }
function P(o) { var u = Object.assign({}, G.DEF, o || {}); return G.si(u); }
function rng(rows, key, t0, t1) { var mn = Infinity, mx = -Infinity; rows.forEach(function (r) { if (r.t >= t0 && r.t <= t1) { mn = Math.min(mn, r[key]); mx = Math.max(mx, r[key]); } }); return [mn, mx]; }

/* inertia */
var I = G.inertia(0.05, 0.025, 0.006, 0.025);
near(I.I3, 0.5 * 0.05 * 0.025 * 0.025, 1e-15, "I3 = m R^2 / 2");
near(I.I1 - I.I1c, 0.05 * 0.025 * 0.025, 1e-15, "parallel axis: I1 - I1c = m l^2");

/* steady roots solve the quadratic, slow root -> fast-top value */
var p = P({ ts: 0, air: 0, kp: 0 });
var s = G.steady(p.I1, p.I3, p.w3, p.mgl, p.th);
near(p.I1 * Math.cos(p.th) * s.slow * s.slow - p.I3 * p.w3 * s.slow + p.mgl, 0, 1e-12, "slow root solves the quadratic");
near(p.I1 * Math.cos(p.th) * s.fast * s.fast - p.I3 * p.w3 * s.fast + p.mgl, 0, 1e-8, "fast root solves the quadratic");
near(s.slow / G.fastOmega(p), 1, 0.1, "slow root within 10% of m g l / (I3 w3) at 1500 rpm");
var p5 = P({ rpm: 6000 }); near(G.steady(p5.I1, p5.I3, p5.w3, p5.mgl, p5.th).slow / G.fastOmega(p5), 1, 0.01, "slow root within 1% at 6000 rpm");
ok(!G.steady(p.I1, p.I3, G.radps(100), p.mgl, p.th).ok, "no steady precession at 100 rpm");
near(G.steady(p.I1, p.I3, G.minSpinSteady(p.I1, p.I3, p.mgl, p.th) * 1.000001, p.mgl, p.th).disc / Math.pow(p.I3 * G.minSpinSteady(p.I1, p.I3, p.mgl, p.th), 2), 0, 1e-4, "min spin = zero discriminant");

/* 1. tip held, steady start: tilt stays put, precession = slow root, energy conserved */
var r = G.runner(P({ tip: "fixed", ts: 0, air: 0, kp: 0, T: 4 }), { dt: 2e-4 }).all();
var tr = rng(r.rows, "th", 0, 4);
near(tr[1] - tr[0], 0, 2e-4, "fixed tip, steady start: tilt stays constant");
near(G.measuredOmega(r.rows, 0.5, 3.5) / r.W0, 1, 2e-3, "fixed tip: measured precession = exact slow root");
near((r.rows[r.rows.length - 1].E - r.rows[0].E) / r.rows[0].E, 0, 1e-5, "fixed tip: energy conserved");
var pf = P({ tip: "fixed", ts: 0, air: 0, kp: 0 });
near(r.rows[r.rows.length - 1].w3, pf.w3, 1e-3 * pf.w3, "fixed tip, no friction: spin w3 conserved");

/* 2. frictionless glass, steady start (I1c root): tilt constant, centre of mass does not move sideways, tip circles */
var pg = P({ tip: "glass", mu: 0, ts: 0, air: 0, kp: 0, T: 4 });
r = G.runner(pg, { dt: 2e-4 }).all();
tr = rng(r.rows, "th", 0, 4);
near(tr[1] - tr[0], 0, 5e-4, "frictionless glass, steady start: tilt stays constant");
near(r.W0, G.steady(pg.I1c, pg.I3, pg.w3, pg.mgl, pg.th).slow, 1e-12, "frictionless glass uses I1c");
near(G.measuredOmega(r.rows, 0.5, 3.5) / r.W0, 1, 3e-3, "frictionless glass: measured precession = I1c slow root");
var mx = 0; r.rows.forEach(function (q) { mx = Math.max(mx, Math.hypot(q.x - r.rows[0].x, q.y - r.rows[0].y)); });
near(mx, 0, 2e-5, "frictionless glass: centre of mass stays on its vertical line");
near((r.rows[r.rows.length - 1].E - r.rows[0].E) / r.rows[0].E, 0, 1e-5, "frictionless glass: energy conserved");

/* 3. glass with friction mu = 0.15, steady start: tip does not slide (mu > mu needed), behaves like the held tip */
var pm = P({ tip: "glass", mu: 0.15, ts: 0, air: 0, kp: 0, T: 4 });
r = G.runner(pm, { dt: 2e-4 }).all();
ok(G.muHold(r.W0, pm.l, pm.th, pm.g) < 0.15, "default precession needs less friction than 0.15");
near(G.measuredOmega(r.rows, 0.5, 3.5) / r.W0, 1, 3e-3, "glass with friction: precession = I1 slow root");
var slipLate = 0; r.rows.forEach(function (q) { if (q.t > 0.5) slipLate = Math.max(slipLate, q.slip); });
near(slipLate, 0, 1e-3, "glass with friction: tip barely slides");

/* 4. let go from rest (tip held): nutation dip and rate match the fast-top formulas */
var pn = P({ tip: "fixed", start: "rest", ts: 0, air: 0, kp: 0, rpm: 3000, T: 2 });
r = G.runner(pn, { dt: 1e-4, rec: 0.0005 }).all();
var nu = G.nutation(pn.I1, pn.I3, pn.w3, pn.mgl, pn.th);
tr = rng(r.rows, "th", 0, 2);
near(tr[0], pn.th, 1e-4, "let go from rest: never rises above the starting tilt");
near(tr[1] - pn.th, nu.dip, 0.1 * nu.dip, "nutation dip = 2 I1 m g l sin(th) / (I3 w3)^2");
var mins = 0; for (var i = 1; i < r.rows.length - 1; i++) if (r.rows[i].th < r.rows[i - 1].th && r.rows[i].th <= r.rows[i + 1].th) mins++;
near(mins / 2 * 2 * Math.PI, nu.rate, 0.06 * nu.rate, "nutation rate = I3 w3 / I1");
near(G.measuredOmega(r.rows, 0, 2) / nu.avgOmega, 1, 0.06, "average precession after release = m g l / (I3 w3)");

/* 5. spin decay follows the closed form */
var pd = P({ tip: "fixed", ts: 0.03, air: 0.1, kp: 0, T: 20 });
r = G.runner(pd, { dt: 2e-4 }).all();
near(r.rows[r.rows.length - 1].w3 / G.spinAt(pd.w3, pd.tau0, pd.b, pd.I3, r.rows[r.rows.length - 1].t), 1, 0.01, "spin at 20 s = closed form");

/* 6. precession friction makes the tilt grow as the fast-top formula says */
var pk = P({ tip: "fixed", ts: 0, air: 0, kp: 200, rpm: 6000, T: 10 });
r = G.runner(pk, { dt: 2e-4 }).all();
var last = r.rows[r.rows.length - 1], f = pk.kp * pk.mgl / Math.pow(pk.I3 * pk.w3, 2);
var thPred = 2 * Math.atan(Math.tan(pk.th / 2) * Math.exp(f * last.t));
near((last.th - pk.th) / (thPred - pk.th), 1, 0.08, "precession friction: tilt growth matches tan(th/2) e^(kp m g l t/(I3 w3)^2)");

/* 6b. without the fast-top shortcut: tilt equation from Lz matches the simulator's fall time */
[{ tip: "fixed" }, { tip: "fixed", kp: 20 }, { tip: "fixed", kp: 0 }, { tip: "fixed", rpm: 3000 }].forEach(function (o) {
	var pp = P(o), rr = G.runner(pp, {}).all(), cc = G.decayCurves(pp, 180, pp.I1);
	near(cc.fallE / rr.rows[rr.rows.length - 1].t, 1, 0.02, "exact tilt equation: fall time matches simulator " + JSON.stringify(o));
});

/* 7. full default run: the top falls in the end, tip never lifts off */
r = G.runner(P(), {}).all();
ok(r.end === "fell", "default run ends with the top falling (" + r.end + " at " + r.rows[r.rows.length - 1].t.toFixed(1) + " s)");
ok(r.minN > 0, "normal force stays positive (min " + r.minN + ")");

console.log(pass + " passed, " + fail + " failed");
if (fail) process.exit(1);
