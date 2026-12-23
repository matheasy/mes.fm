/* node tool_apps_src/time-dilation-tests.js */
const R = require("./time-dilation/lib.js");
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + " (got " + a + ", want " + b + " +-" + tol + ")"); }
function rel(a, b, tol, m) { ok(Math.abs(a - b) <= Math.abs(b) * tol, m + " (got " + a + ", want " + b + ", rel " + tol + ")"); }

/* gamma and beta */
near(R.gammaOf(0.6), 1.25, 1e-12, "gamma(0.6)"); near(R.gammaOf(0.8), 5 / 3, 1e-12, "gamma(0.8)");
near(R.gammaOf(0.99), 7.0888120, 1e-6, "gamma(0.99)"); near(R.gammaOf(0.9), 2.2941573, 1e-6, "gamma(0.9)");
near(R.betaOf(2), Math.sqrt(3) / 2, 1e-12, "beta(gamma 2)"); near(R.betaOf(R.gammaOf(0.123)), 0.123, 1e-12, "beta(gamma(b)) round trip");
ok(R.gammaOf(1) === Infinity, "gamma at c is infinite"); near(R.gammaOf(0), 1, 0, "gamma at rest");
/* slowdown 1 - 1/gamma, accurate for tiny speeds (ISS) */
near(R.slowdown(7660 / R.C), 0.5 * Math.pow(7660 / R.C, 2), 1e-14, "ISS slowdown ~ v^2/2c^2 = 3.26e-10");
near(R.slowdown(0.6), 0.2, 1e-12, "slowdown at 0.6c");
/* slider mapping is monotone and round-trips */
{ let prev = -1, good = true; for (let x = 0; x <= 1.0001; x += 0.05) { const b = R.fromSlider(x); if (!(b >= prev)) good = false; prev = b; } ok(good, "slider monotone");
  for (const b of [0, 0.1, 0.5, 0.9, 0.999]) near(R.fromSlider(R.toSlider(b)), b, 1e-9, "slider round trip " + b);
  near(R.gammaOf(R.fromSlider(1)), Math.cosh(R.MAXR), 1e-6 * Math.cosh(R.MAXR), "slider max gamma = cosh(MAXR)"); }
/* parsing */
near(R.parseSpeed("0.9c").beta, 0.9, 1e-12, "0.9c"); near(R.parseSpeed("90%").beta, 0.9, 1e-12, "90%"); near(R.parseSpeed(" 99.9 % ").beta, 0.999, 1e-12, "99.9 %");
near(R.parseSpeed("270000 km/s").beta, 270000000 / R.C, 1e-12, "270000 km/s"); near(R.parseSpeed("900 km/h").beta, 250 / R.C, 1e-12, "900 km/h");
near(R.parseSpeed("1,000 mph").beta, 1000 * 1609.344 / 3600 / R.C, 1e-12, "1,000 mph"); near(R.parseSpeed("gamma 10").beta, R.betaOf(10), 1e-12, "gamma 10"); near(R.parseSpeed("γ=7").gamma, 7, 1e-12, "γ=7");
near(R.parseSpeed("0.5").beta, 0.5, 1e-12, "bare 0.5 = fraction of c"); ok(R.parseSpeed("1c").error, "1c is refused"); ok(R.parseSpeed("300000 km/s").error, "above c refused"); ok(R.parseSpeed("5").error, "bare 5 needs a unit");
ok(R.parseSpeed("fast").error, "words refused"); ok(R.parseSpeed("").error, "empty"); ok(R.parseSpeed("gamma 0.5").error, "gamma below 1");
/* constant-speed round trip: 0.8c to a star 4 ly away: 10 years at home, 6 on the ship */
{ const t = R.tripConst(4, 0.8, true); near(t.tEarth, 10, 1e-12, "0.8c round trip, home years"); near(t.tShip, 6, 1e-12, "0.8c round trip, ship years"); const o = R.tripConst(4, 0.8, false); near(o.tEarth, 5, 1e-12, "one way home years"); near(o.tShip, 3, 1e-12, "one way ship years"); }
/* constant 1 g: well-known figures */
{ const p = R.trip1g(4.24, false); near(p.tShip, 3.54, 0.03, "1 g to Proxima: ship time ~3.5 yr"); near(p.tEarth, 5.87, 0.05, "1 g to Proxima: home time ~5.9 yr"); near(p.peakGamma, 1 + 0.5161 * 4.24, 0.01, "peak gamma");
  const a = R.trip1g(2.537e6, false); near(a.tShip, 28.5, 0.7, "1 g to Andromeda: ~28.5 yr on the ship"); rel(a.tEarth, 2.537e6 + 1, 1e-3, "and about 2.5 million years at home");
  const r = R.trip1g(4.24, true); near(r.tShip, 2 * p.tShip, 1e-9, "round trip doubles"); near(R.A1G, 1.0323, 1e-3, "1 g in ly/yr^2"); }
/* the interval: integrating sqrt(dt^2 - dx^2) along the worldline reproduces the ship's own time (the proper time IS the path length in spacetime) */
for (const model of [Object.assign({ kind: "const", beta: 0.9, d: 6, round: true }, R.tripConst(6, 0.9, true)), Object.assign({ kind: "g" }, R.trip1g(10, true)), Object.assign({ kind: "g" }, R.trip1g(25, false))]) {
	let sum = 0, p0 = R.tripState(model, 0); const N = 20000; for (let i = 1; i <= N; i++) { const p1 = R.tripState(model, i / N), dt = p1.t - p0.t, dx = p1.x - p0.x; sum += Math.sqrt(Math.max(0, dt * dt - dx * dx)); p0 = p1; }
	rel(sum, model.tShip, 2e-4, "interval along the worldline = ship time (" + model.kind + ", d=" + model.d + ")"); }
/* start and end of the trips */
{ const m = Object.assign({ kind: "g" }, R.trip1g(10, true)), s0 = R.tripState(m, 0), s1 = R.tripState(m, 1); near(s0.x, 0, 1e-9, "starts at home"); near(s1.x, 0, 1e-6, "back home (1 g round trip)"); near(s1.tau, m.tShip, 1e-9, "ends at the ship time");
  const mid = R.tripState(m, 0.5); near(mid.x, 10, 1e-6, "turn-around at the far end"); near(mid.beta, 0, 1e-6, "stopped there"); const fast = R.tripState(m, 0.25); near(fast.x, 5, 1e-6, "half-way out at a quarter of the trip"); near(R.gammaOf(fast.beta), m.peakGamma, 1e-6, "fastest at the half-way point of a leg"); }
{ const m = Object.assign({ kind: "const", beta: 0.8, d: 4, round: true }, R.tripConst(4, 0.8, true)), s = R.tripState(m, 0.5); near(s.x, 4, 1e-12, "const: far end half-way"); near(s.t, 5, 1e-12, "const: 5 years at home"); near(s.tau, 3, 1e-12, "const: 3 on the ship"); }
/* worldline is sorted in time and never faster than light */
{ const m = Object.assign({ kind: "g" }, R.trip1g(10, true)), w = R.worldline(m, 400); let good = true, sub = true; for (let i = 1; i < w.length; i++) { if (w[i].t < w[i - 1].t) good = false; const dt = w[i].t - w[i - 1].t, dx = Math.abs(w[i].x - w[i - 1].x); if (dx > dt + 1e-12) sub = false; } ok(good, "worldline time increases"); ok(sub, "worldline stays inside the light cone"); }
/* light clock: the zig-zag path is gamma times longer */
{ const L = R.lightClock(0.6); near(L.pathRatio, 1.25, 1e-12, "light clock path ratio"); near(L.tickRatio, 0.8, 1e-12, "light clock tick ratio"); near(Math.hypot(1, L.sideways), L.gamma, 1e-12, "Pythagoras: (c dt)^2 = (v dt)^2 + (c dtau)^2"); }
/* muons: the standard textbook numbers */
{ const m = R.muon(0.9994, 15); near(m.gamma, 28.87, 0.05, "muon gamma"); ok(m.survive > 0.4 && m.survive < 0.5, "about 45% of muons arrive with time dilation (" + m.survive + ")"); ok(m.surviveNoDilation < 0.001, "almost none without (" + m.surviveNoDilation + ")"); rel(m.lifetimeLab, 2.197e-6 * m.gamma, 1e-3, "muon lab lifetime"); }
/* kinetic energy */
rel(R.kineticEnergy(1, 0.8), (5 / 3 - 1) * R.C * R.C, 1e-12, "kinetic energy 0.8c"); ok(R.kineticEnergy(70, 0.999999) > 1e19, "energy grows without bound");
/* summary */
{ const s = R.summary(0.6, 10); near(s.shipYears, 8, 1e-12, "summary ship years"); near(s.distanceLy, 6, 1e-12, "summary distance"); near(s.slowPct, 20, 1e-9, "summary slowdown percent"); }
/* formatting */
ok(R.fmtYears(1) === "1 year", "1 year"); ok(R.fmtYears(2.5) === "2.5 years", "2.5 years"); ok(/million/.test(R.fmtYears(2.5e6)), "million"); ok(/days/.test(R.fmtYears(0.05)), "days"); ok(R.fmtYears(5e-9).indexOf("seconds") > 0, "seconds");
ok(R.fmtPct(0.9999) === "99.99%", "fmtPct " + R.fmtPct(0.9999)); ok(R.fmtPct(0.5) === "50%", "fmtPct 50"); ok(R.commas(1234567, 7) === "1,234,567", "commas " + R.commas(1234567, 7));
/* ================= spacetime ================= */
let seed = 7; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* the interval: sign convention and names */
near(R.interval2(4, Math.sqrt(23)), -7, 1e-12, "16 - 23 = -7 (timelike is negative)"); near(R.interval2(5, 2), 21, 0, "25 - 4 = 21 (spacelike is positive)"); near(R.interval2(3, 5, 4), 0, 1e-12, "3-4-5 in two directions is on the light cone");
ok(R.intervalKind(3, 5) === "timelike" && R.intervalKind(5, 3) === "spacelike" && R.intervalKind(-4, 4) === "lightlike" && R.intervalKind(0, 0) === "same", "names of the intervals");
ok(R.intervalKind(0.1 + 0.2, 0.3) === "lightlike", "rounding does not spoil a light line"); ok(R.intervalKind(1, 1.000001) === "timelike", "just inside the cone is timelike"); ok(R.intervalKind(3, 5, 4) === "lightlike", "lightlike in two space directions");
near(R.ownTime(3, 5), 4, 1e-12, "own time 3-4-5"); near(R.ownLength(5, 3), 4, 1e-12, "own length 3-4-5"); ok(R.ownTime(5, 3) === 0 && R.ownLength(3, 5) === 0, "own time / length only where they exist");
/* the transformation: textbook numbers, round trip, invariance, composition */
{ const e = R.lorentz({ x: 3, ct: 5 }, 0.6); near(e.x, 0, 1e-12, "the ship that flies from A to B stays at x' = 0"); near(e.ct, 4, 1e-12, "and its clock shows 4"); const f = R.lorentz({ x: 1, ct: 0 }, 0.6); near(f.x, 1.25, 1e-12, "x' = gamma x"); near(f.ct, -0.75, 1e-12, "ct' = -gamma beta x"); }
{ let inv = 0, back = 0, comp = 0, kinds = true, light = 0; for (let i = 0; i < 5000; i++) { const e = { x: rnd(-9, 9), y: rnd(-9, 9), ct: rnd(-9, 9) }, b = rnd(-0.99, 0.99), b2 = rnd(-0.99, 0.99), p = R.lorentz(e, b), q = R.lorentz(p, -b), g = R.gammaOf(b), sc = g * g * 200;
    inv = Math.max(inv, Math.abs(R.interval2(p.x, p.ct, p.y) - R.interval2(e.x, e.ct, e.y)) / sc); back = Math.max(back, Math.abs(q.x - e.x) + Math.abs(q.ct - e.ct) + Math.abs(q.y - e.y)); if (R.intervalKind(p.x, p.ct, p.y) !== R.intervalKind(e.x, e.ct, e.y)) kinds = false;
    const r = R.lorentz(p, b2), s = R.lorentz(e, R.addSpeeds(b, b2)); comp = Math.max(comp, (Math.abs(r.x - s.x) + Math.abs(r.ct - s.ct)) / (g * R.gammaOf(b2))); const l = R.lorentz({ x: e.x, ct: e.x }, b); light = Math.max(light, Math.abs(l.x - l.ct)); }
  ok(inv < 1e-14, "the interval is the same for every ship (" + inv + ")"); ok(back < 1e-10, "there and back again gives the same event (" + back + ")"); ok(kinds, "a boost never changes the kind of interval"); ok(comp < 1e-11, "two boosts = one boost at the added speed (" + comp + ")"); ok(light < 1e-11, "light stays on the 45 degree line for every ship"); }
near(R.addSpeeds(0.5, 0.5), 0.8, 1e-12, "0.5c + 0.5c = 0.8c"); near(R.addSpeeds(1, 0.7), 1, 1e-12, "light + anything = light");
/* matrix form: determinant 1, gamma from rapidity */
for (const b of [0.1, 0.6, -0.8, 0.99]) { const a = R.lorentz({ x: 1, ct: 0 }, b), c = R.lorentz({ x: 0, ct: 1 }, b); near(a.x * c.ct - a.ct * c.x, 1, 1e-10, "areas in spacetime are kept at " + b); rel(c.ct, Math.cosh(Math.atanh(b)), 1e-12, "gamma = cosh(rapidity) at " + b); }
/* order of events: flips only for spacelike pairs, exactly beyond the same-moment speed */
{ let bad = 0, flips = 0, sp = 0, simul = 0, place = 0; for (let i = 0; i < 4000; i++) { const dx = rnd(-6, 6), dct = rnd(0.01, 6), k = R.intervalKind(dx, dct); let fl = false; for (let b = -0.999; b <= 0.999; b += 0.0333) if (R.order(R.lorentz({ x: dx, ct: dct }, b).ct) !== 1) fl = true;
    const u = R.sameMomentSpeed(dx, dct), w = R.samePlaceSpeed(dx, dct);
    if (k === "spacelike") { sp++; if (fl) flips++; if (u === null || w !== null) bad++; else { simul = Math.max(simul, Math.abs(R.lorentz({ x: dx, ct: dct }, u).ct)); if (Math.abs(u) < 0.99) { const e = 1e-4 * Math.sign(u); if (R.order(R.lorentz({ x: dx, ct: dct }, u + e).ct) !== -1 || R.order(R.lorentz({ x: dx, ct: dct }, u - e).ct) !== 1) bad++; } } }
    else { if (fl) bad++; if (u !== null) bad++; if (k === "timelike") { place = Math.max(place, Math.abs(R.lorentz({ x: dx, ct: dct }, w).x)); } } }
  ok(bad === 0, "the order never flips for timelike pairs and flips exactly at the same-moment speed for spacelike ones (" + bad + " bad)"); ok(sp > 500 && flips > 0.9 * sp, "spacelike pairs do flip (" + flips + " of " + sp + ")"); ok(simul < 1e-9, "same-moment speed"); ok(place < 1e-9, "same-place speed"); }
ok(R.sameMomentSpeed(3, 3) === null && R.samePlaceSpeed(3, 3) === null, "no ship makes a light flash stand still or happen all at once");
/* light cone regions */
ok(R.coneRegion({ x: 1, y: 1, ct: 3 }) === "future" && R.coneRegion({ x: 1, y: 1, ct: -3 }) === "past" && R.coneRegion({ x: 3, y: 1, ct: 2 }) === "elsewhere" && R.coneRegion({ x: 3, y: 4, ct: 5 }) === "future-light" && R.coneRegion({ x: 3, y: 4, ct: -5 }) === "past-light" && R.coneRegion({ x: 0, y: 0, ct: 0 }) === "here", "future, past, elsewhere, on the cone");
/* own time of straight pieces */
{ const twin = R.polylineOwnTime([{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }]); near(twin.tau, 6, 1e-12, "twin trip at 0.8c: 6 years"); ok(twin.ok && twin.legs.length === 2, "both legs slower than light"); const m = Object.assign({ kind: "const", beta: 0.8 }, R.tripConst(4, 0.8, true)); near(twin.tau, m.tShip, 1e-12, "the same as the Twin trip tab");
  ok(!R.polylineOwnTime([{ x: 0, ct: 0 }, { x: 6, ct: 5 }, { x: 0, ct: 10 }]).ok, "faster than light is refused"); ok(!R.polylineOwnTime([{ x: 0, ct: 0 }, { x: 5, ct: 5 }]).ok, "exactly light speed is refused too (only light)"); }
{ let inv = 0, longest = true; for (let i = 0; i < 500; i++) { const n = [{ x: 0, ct: 0 }]; let x = 0, t = 0; for (let k = 0; k < 6; k++) { const d = rnd(0.3, 2), v = rnd(-0.95, 0.95); t += d; x += v * d; n.push({ x: x, ct: t }); }
    const a = R.polylineOwnTime(n), b = R.polylineOwnTime(n.map((e) => R.lorentz(e, 0.7))); inv = Math.max(inv, Math.abs(a.tau - b.tau)); if (a.tau > R.ownTime(x, t) + 1e-12) longest = false; const pm = R.pathModel(n, false); inv = Math.max(inv, Math.abs(pm.total - a.tau)); }
  ok(inv < 1e-10, "own time of a path is the same for every ship (" + inv + ")"); ok(longest, "no path beats the straight one"); }
/* own time of curves against exact results */
near(R.ownTimeOf((t) => Math.sin(t), 0, Math.PI / 2), 1, 1e-6, "v = sin t: own time = 1"); near(R.ownTimeOf(() => 0.6, 0, 10), 8, 1e-12, "steady 0.6c: 8 of 10");
near(R.ownTimeOf((t) => t / Math.sqrt(1 + t * t), 0, 3), Math.asinh(3), 1e-10, "constant acceleration: tau = asinh(t)");
{ const m = Object.assign({ kind: "g" }, R.trip1g(10, true)), a = m.a; near(4 * R.ownTimeOf((t) => a * t / Math.sqrt(1 + a * a * t * t), 0, m.tEarth / 4), m.tShip, 1e-9, "1 g round trip = the Twin trip tab"); }
/* the drawn path: spline through the nodes, tau, inverse, faster-than-light pieces */
{ const n = [{ x: 0, ct: 0 }, { x: 2.5, ct: 5 }, { x: 0, ct: 10 }], p = R.pathModel(n, true); near(p.x(5), 2.5, 1e-12, "the curve goes through its nodes"); near(p.v(0), 0.75, 1e-12, "natural spline: end speed 1.5 x the chord"); near(p.v(5), 0, 1e-12, "standing still at the turn"); near(p.v(10), -0.75, 1e-12, "and back"); near(p.top, 0.75, 1e-12, "top speed"); ok(p.ok, "slower than light");
  /* on this piece v(t) = 0.75 (1 - (t/5)^2): integrate finely as a check */ let s = 0; const N = 200000; for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, v = 0.75 * (1 - u * u); s += Math.sqrt(1 - v * v) * 5 / N; } near(p.total, 2 * s, 1e-8, "own time of the smooth curve"); near(p.tau(5), s, 1e-8, "half-way: half the own time"); near(p.tau(p.atTau(3)), 3, 1e-9, "atTau inverts tau"); ok(p.total < 10, "shorter than the straight path"); 
  let num = 0; for (let t = 0.1; t < 10; t += 0.37) num = Math.max(num, Math.abs((p.x(t + 1e-5) - p.x(t - 1e-5)) / 2e-5 - p.v(t))); ok(num < 1e-7, "speed is the slope of the path"); }
{ const f = R.pathModel([{ x: 0, ct: 0 }, { x: 4, ct: 5 }, { x: 0, ct: 10 }], true); ok(!f.ok && f.fast.length === 2, "a smooth 0.8c-average twin has two pieces faster than light"); const t = 5 * Math.sqrt(1 - 1 / 1.2); near(f.fast[0][0], 0, 1e-9, "from the start"); near(f.fast[0][1], t, 1e-9, "until the exact moment it drops below c"); near(f.top, 1.2, 1e-12, "top speed 1.2c");
  const g = R.pathModel([{ x: 0, ct: 0 }, { x: 3, ct: 2 }, { x: 3, ct: 6 }, { x: 0, ct: 10 }], false); ok(!g.ok && g.fast.length === 1 && g.fast[0][0] === 0 && g.fast[0][1] === 2, "straight pieces: only the fast one is marked"); const l = R.pathModel([{ x: 0, ct: 0 }, { x: 5, ct: 5 }, { x: 0, ct: 10 }], false); ok(!l.ok && l.fast.length === 1, "a path of light is marked (one joined piece)"); }
{ const pts = []; for (let i = 0; i <= 200; i++) { const t = i / 20; pts.push({ x: t < 4 ? 0.5 * t : 2 - (t - 4) / 3, ct: t }); } const s = R.simplify(pts, 0.02); ok(s.length === 3 && Math.abs(s[1].ct - 4) < 1e-9, "a hand-drawn line becomes its corners"); ok(R.simplify(pts.slice(0, 2), 0.1).length === 2, "two points stay two"); }
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
