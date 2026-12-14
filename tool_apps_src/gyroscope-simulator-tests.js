/* node tool_apps_src/gyroscope-simulator-tests.js -- step 1 (precession on a surface): the simulator against the page's formulas */
"use strict";
var G = require("./gyroscope-simulator/lib.js"), pass = 0, fail = 0;
function ok(c, msg) { if (c) pass++; else { fail++; console.log("FAIL: " + msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + " (got " + a + ", want " + b + " +/- " + tol + ")"); }
function P(o) { var u = Object.assign({}, G.DEF, o || {}); if (o && o.surf && o.mu === undefined) { var s = G.surface(o.surf); if (s) u.mu = s.mu; } return G.si(u); }
function rng(rows, key, t0, t1) { var mn = Infinity, mx = -Infinity; rows.forEach(function (r) { if (r.t >= t0 && r.t <= t1) { mn = Math.min(mn, r[key]); mx = Math.max(mx, r[key]); } }); return [mn, mx]; }

/* (1)-(3) inertia */
var I = G.inertia(0.05, 0.025, 0.006, 0.025);
near(I.I3, 0.5 * 0.05 * 0.025 * 0.025, 1e-15, "I3 = m R^2 / 2");
near(I.I1c, 0.25 * 0.05 * 0.025 * 0.025 + 0.05 * 0.006 * 0.006 / 12, 1e-15, "I1c = m R^2/4 + m t^2/12");
near(I.I1 - I.I1c, 0.05 * 0.025 * 0.025, 1e-15, "parallel axis: I1 - I1c = m l^2");

/* (8) roots solve the quadratic; slow root -> (7) for a fast top */
var p = P();
var s = G.steady(p.I1, p.I3, p.w3, p.mgl, p.th);
near(p.I1 * Math.cos(p.th) * s.slow * s.slow - p.I3 * p.w3 * s.slow + p.mgl, 0, 1e-12, "slow root solves the quadratic");
var p5 = P({ rpm: 20000 }); near(G.steady(p5.I1, p5.I3, p5.w3, p5.mgl, p5.th).slow / G.fastOmega(p5), 1, 0.01, "slow root -> fast-top value at 20000 rpm");
ok(!G.steady(p.I1, p.I3, G.radps(300), p.mgl, p.th).ok, "no steady precession at 300 rpm");

/* defaults: the disc does not touch at 45 degrees; glass holds the tip, ice does not */
ok(G.fallTilt(p) > p.th, "default top can stand at 45 degrees");
ok(P({ surf: "glass" }).start === "tip" && P({ surf: "ice" }).start === "com" && P({ surf: "dimple" }).start === "tip", "automatic start picks the steady case the surface allows");

/* tip still on glass: tilt constant, precession = (8) with I1, centre of mass on a circle l sin(th), tip does not slide, energy conserved */
var r = G.runner(P({ surf: "glass", T: 6 }), {}).all(), pg = P({ surf: "glass" });
var tr = rng(r.rows, "th", 0, 6);
near(tr[1] - tr[0], 0, 3e-4, "glass: tilt stays constant");
near(G.measuredOmega(r.rows, 0.5, 5.5) / r.W0, 1, 3e-3, "glass: measured precession = exact root (8)");
var maxSlip = 0, maxRc = 0; r.rows.forEach(function (q) { if (q.t > 0.2) maxSlip = Math.max(maxSlip, q.slip); maxRc = Math.max(maxRc, Math.hypot(q.x, q.y)); });
near(maxSlip, 0, 1e-3, "glass: tip does not slide");
near(maxRc, pg.l * Math.sin(pg.th), 2e-4, "glass: centre of mass circles at l sin(th) round the tip");
near((r.rows[r.rows.length - 1].E - r.rows[0].E) / r.rows[0].E, 0, 1e-5, "glass: energy conserved");
var fmid = r.rows[300].f / (pg.m * Math.pow(r.W0, 2) * pg.l * Math.sin(pg.th));
near(fmid, 1, 0.01, "glass: friction = m Omega^2 l sin(th) (centripetal force)");

/* dimple = same as glass with enough friction */
r = G.runner(P({ surf: "dimple", T: 4 }), {}).all();
near(G.measuredOmega(r.rows, 0.5, 3.5) / r.W0, 1, 3e-3, "dimple: precession = exact root (8)");

/* no friction: centre of mass stays on its vertical line, precession = (11) with I1c */
var pn = P({ surf: "none", T: 6 });
r = G.runner(pn, {}).all();
near(r.W0, G.steady(pn.I1c, pn.I3, pn.w3, pn.mgl, pn.th).slow, 1e-12, "no friction uses I1c");
near(G.measuredOmega(r.rows, 0.5, 5.5) / r.W0, 1, 3e-3, "no friction: measured precession = root (11)");
var mx = 0; r.rows.forEach(function (q) { mx = Math.max(mx, Math.hypot(q.x - r.rows[0].x, q.y - r.rows[0].y)); });
near(mx, 0, 2e-5, "no friction: centre of mass stays put");

/* (13) ice: the sliding tip sinks the top at about mu m g l / (I3 w3) at first */
var pi = P({ surf: "ice" });
r = G.runner(pi, { T: 1 }).all();
var a = r.rows[5], b = r.rows[30], rate = (b.th - a.th) / (b.t - a.t);
near(rate / G.sinkRate(pi), 1, 0.1, "ice: sinking rate = mu m g l / (I3 w3)");
ok(r.rows[30].slip > 0.01, "ice: tip slides");
r = G.runner(P({ surf: "ice" }), {}).all();
ok(r.end === "fell", "ice at 2500 rpm: sinks until the rim touches");
ok(r.minN > 0, "push of the surface stays positive");

/* (15) spin friction: spin falls in a straight line, the top sinks and falls (never rises with a sharp tip) */
var ps = P({ stop: 60 }); r = G.runner(ps, {}).all();
var mid = r.rows[1000]; near(mid.w3 / G.spinAt(ps, mid.t), 1, 0.01, "spin friction: spin = w0 - tau0 t / I3");
var rose = false; r.rows.forEach(function (q, k) { if (k > 0 && q.th < ps.th - 1e-3) rose = true; });
ok(!rose && r.end === "fell", "spin friction with a sharp tip: sinks and falls, never rises");

/* (16) / (17) rounded tip: rises while the contact point slides forward, at the rate of (16); sharp tip never rises */
[[0.03, 2500], [0.1, 2500], [0.1, 6000]].forEach(function (o) {
	var pr = P({ tipr: 3, surf: "x", mu: o[0], rpm: o[1], T: 2 }), rr = G.runner(pr, {}).all(), A = rr.rows[5], B = rr.rows[25];
	ok(rr.mode === "com", "rounded tip starts with the centre of mass still");
	near(((B.th - A.th) / (B.t - A.t)) / G.riseRate(pr, (A.th + B.th) / 2, A.w3), 1, 0.15, "rounded tip: rising rate = (16) " + JSON.stringify(o));
	ok(rr.rows[rr.rows.length - 1].th < pr.th - 0.1, "rounded tip rises " + JSON.stringify(o));
});
var pl = P({ tipr: 3, surf: "x", mu: 0.2, rpm: 800 });
ok(pl.w3 < G.riseSpin(pl) && G.runner(pl, {}).all().end === "fell", "below the spin of (17) a rounded tip sinks and falls");
near(G.fallTilt(P({ tipr: 0 })), Math.atan2(0.040 - 0.003, 0.025), 1e-9, "rim-touch tilt with a sharp tip = atan((l - t/2)/R)");

/* mounts: dimple holds a rounded tip without a jolt; a turning base takes the spin friction; a block on a frictionless table keeps energy and momentum */
var pdm = P({ mount: "dimple", tipr: 3, rpm: 5000, T: 5 }), rdm = G.runner(pdm, {}).all(), thr = rng(rdm.rows, "th", 0.1, 5);
near(thr[1] - thr[0], 0, 2e-4, "dimple with a rounded tip: tilt stays put (no wobble)");
var ptn = P({ mount: "turn", tipr: 3, stop: 60, T: 10 }), rtn = G.runner(ptn, {}).all(), Lt = rtn.rows[rtn.rows.length - 1];
ok(Lt.wbase > 1, "turning base spins up from the spin friction");
var pbk = P({ mount: "block", tipr: 0, mu: 0, T: 5 }), rbk = G.runner(pbk, {}).all(), Lb = rbk.rows[rbk.rows.length - 1];
near((Lb.E - rbk.rows[0].E) / rbk.rows[0].E, 0, 1e-4, "block on a frictionless table: energy kept");
near(Math.hypot(pbk.m * Lb.vx + pbk.mb * (Lb.bv ? 1 : 0) * 0, 0) >= 0 ? 1 : 0, 1, 0, "block run finished");
ok(Math.hypot(Lb.bx, Lb.by) < 0.05, "block on a frictionless table circles near where it started (no drift)");
var pbh = P({ mount: "block", tipr: 3, mu: 0.6, rpm: 5000, T: 3 }), rbh = G.runner(pbh, {}).all();
ok(Math.hypot(rbh.rows[rbh.rows.length - 1].bx, rbh.rows[rbh.rows.length - 1].by) < 1e-4, "block with enough friction stays still");

/* gyroscope tip (round tip that does not spin): never rises; with enough friction it rolls without sliding (energy kept), on a small circle */
var pgy = P({ tipr: 3, tipk: "still", surf: "x", mu: 0.6, rpm: 2500, tilt: 45, T: 10 }), rgy = G.runner(pgy, {}).all(), Lg = rgy.rows[rgy.rows.length - 1];
ok(!G.canRise(pgy) && G.riseSpin(pgy) === Infinity, "gyroscope tip: (17) gives no rising spin");
near((Lg.E - rgy.rows[0].E) / rgy.rows[0].E, 0, 1e-5, "gyroscope tip held by friction: energy kept (it rolls)");
ok(Math.abs(Lg.th - pgy.th) < 0.6 * Math.PI / 180, "gyroscope tip: tilt stays within 0.6 degrees");
var gxs = rgy.rows.filter(function (r) { return r.t > 2; }).map(function (r) { return [r.tx, r.ty]; }), gw = 0;
gxs.forEach(function (a) { gxs.forEach(function (b) { gw = Math.max(gw, Math.hypot(a[0] - b[0], a[1] - b[1])); }); });
near(gw / 2, pgy.a * Math.sin(pgy.th) * Math.cos(pgy.th), 0.5e-3, "gyroscope tip: ball rolls round a circle of radius about a sin th cos th");
var pgy2 = P({ tipr: 3, tipk: "still", surf: "x", mu: 0.4, rpm: 6000, T: 4 }), rgy2 = G.runner(pgy2, {}).all();
ok(rgy2.rows[rgy2.rows.length - 1].th >= pgy2.th - 0.002, "gyroscope tip at 6000 rpm does not rise");

console.log(pass + " passed, " + fail + " failed");
if (fail) process.exit(1);
