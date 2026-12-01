/* node tool_apps_src/how-a-car-works-tests.js : checks of MESHow (lib.js of mes.fm/how-a-car-works) against hand-worked answers. */
"use strict";
var H = require("./how-a-car-works/lib.js");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + " (" + a + " vs " + b + ")"); }

/* engine */
ok(H.stroke(0).name === "Intake" && H.stroke(200).name === "Compression" && H.stroke(400).name === "Power" && H.stroke(700).name === "Exhaust", "stroke names");
ok(H.stroke(720 + 10).name === "Intake" && H.stroke(-10).name === "Exhaust", "stroke wraps");
near(H.piston(0, 0.04, 0.14), 0.08, 1e-12, "piston at top = 2r");
near(H.piston(180, 0.04, 0.14), 0, 1e-12, "piston at bottom = 0");
ok(H.piston(90, 0.04, 0.14) < 0.04, "rod makes the piston lower than halfway at 90 deg");
ok(H.valveLift(90, "in") > 0.9 && H.valveLift(90, "ex") === 0, "intake open mid intake");
ok(H.valveLift(270, "in") === 0 && H.valveLift(270, "ex") === 0, "both shut in compression");
ok(H.valveLift(450, "in") === 0 && H.valveLift(450, "ex") === 0, "both shut in power");
ok(H.valveLift(630, "ex") > 0.9, "exhaust open mid exhaust");
ok(H.valveLift(0, "in") > 0 && H.valveLift(0, "ex") > 0, "overlap at top dead centre");
for (var th = 0; th < 720; th += 7) ok(H.powerCyl(th) > 0, "one cylinder on power at " + th);
var order = [], last = 0; for (var t2 = 0; t2 < 720; t2 += 1) { var pc = H.powerCyl(t2 + 360); if (pc !== last) { order.push(pc); last = pc; } }
ok(order.join("") === "1342", "firing order 1-3-4-2, got " + order.join(""));
ok(H.pressure(370, 10, 1) > H.pressure(300, 10, 1) && H.pressure(300, 10, 1) > H.pressure(200, 10, 1), "pressure rises in compression and peaks after the spark");
ok(H.pressure(100, 10, 1) < 1.1 && H.pressure(100, 10, 0) < 0.4, "intake at manifold pressure");
near(H.firesPerSecond(3000, 4), 100, 1e-9, "3000 rpm 4 cyl = 100 sparks/s");

/* ignition */
near(H.coilCurrent(1e9), 22.5, 1e-6, "coil current limit V/R");
near(H.coilCurrent(10) / 22.5, 1 - Math.exp(-1), 1e-9, "one time constant = 63%");
ok(H.dwellNeeded(1e9) === Infinity, "can't store more than the limit");
near(H.coilEnergyMJ(H.dwellNeeded(50)), 50, 1e-6, "dwell round trip");
ok(H.advance(5000, 0) > H.advance(1000, 0) && H.advance(3000, 1) < H.advance(3000, 0), "advance up with rpm, down with load");
near(H.degPerMs(6000), 36, 1e-9, "6000 rpm = 36 deg per ms");
ok(H.sparkKV(1, 10) > H.sparkKV(1, 1) && H.sparkKV(1.2, 10) > H.sparkKV(0.6, 10), "spark voltage up with pressure and gap");

/* fuel */
var air = H.airPerCycleMg(2.0, 4, 1.013, 1); near(air, 600, 1e-6, "0.5 L of air at 1.2 kg/m3 = 600 mg");
near(H.fuelMg(air, 1), 600 / 14.7, 1e-9, "stoich fuel");
ok(H.fuelMg(air, 0.9) > H.fuelMg(air, 1), "rich = more fuel");
near(H.pulseMs(10, 300, 0), 2, 1e-9, "10 mg at 300 g/min = 2 ms");
near(H.injDuty(6, 3000), 0.15, 1e-9, "6 ms every 40 ms = 15%");
ok(H.mapFromThrottle(0) < 0.35 && Math.abs(H.mapFromThrottle(1) - 1) < 1e-9, "manifold pressure idle..wide open");

/* cooling */
ok(H.thermostat(80) === 0 && H.thermostat(100) === 1 && Math.abs(H.thermostat(94) - 0.5) < 1e-9, "thermostat");
var eq = H.coolEquilibrium({ heatKW: 15, amb: 20, speedKmh: 60 }); ok(eq > 88 && eq < 100, "warm engine settles in the thermostat range: " + eq.toFixed(1));
var eqHot = H.coolEquilibrium({ heatKW: 15, amb: 20, speedKmh: 60, thermo: 0 }); ok(eqHot > 115, "stuck thermostat overheats: " + eqHot.toFixed(0));
var eqIdle = H.coolEquilibrium({ heatKW: 12, amb: 35, speedKmh: 0 }, 90); ok(eqIdle < 106, "fan keeps idle in check: " + eqIdle.toFixed(1));
var eqNoFan = H.coolEquilibrium({ heatKW: 12, amb: 35, speedKmh: 0, fanOn: false }, 90); ok(eqNoFan > eqIdle + 3, "no fan in traffic = hotter: " + eqNoFan.toFixed(1));

/* oil */
ok(H.oilPressure(800, 100) < 1 && H.oilPressure(3000, 100) > H.oilPressure(800, 100), "oil pressure with rpm");
ok(H.oilPressure(2000, 20) > H.oilPressure(2000, 100), "cold oil = higher pressure");
ok(H.oilPressure(6000, 0) === 5.2 && H.reliefOpen(6000, 0), "relief valve caps");
ok(H.oilPressure(2000, 100, 1) < H.oilPressure(2000, 100, 0), "worn bearings = lower pressure");
near(H.viscosity(82), 2, 1e-9, "viscosity doubles every 18 C down");

/* electrics */
near(H.batteryOCV(1), 12.7, 1e-9, "full 12.7"); near(H.batteryOCV(0), 11.9, 1e-9, "flat 11.9");
var c1 = H.crank(1, 20, 0), c2 = H.crank(0.3, -20, 6); ok(c1.ok && c1.V > 10.5, "good battery cranks: " + c1.V); ok(!c2.ok && c2.V < c1.V, "old cold low battery fails: " + c2.V);
ok(H.altAmps(600) === 0 && H.altAmps(3000, 120) > 115 && H.altAmps(800) > 20 && H.altAmps(800) < 50, "alternator output vs rpm");
var ch = H.charging(2500, 40, 0.5); ok(ch.batt > 0 && ch.V > 14, "charging at speed");
var ch2 = H.charging(800, 70, 0.8); ok(ch2.batt < 0, "idle with big load drains the battery");

/* gearbox */
var d = H.tyreDiameter(205, 55, 16); near(d, 0.6319, 1e-4, "205/55R16 diameter");
ok(H.parseTyre("205/55R16").d === d && H.parseTyre("225/45 ZR17").rim === 17 && H.parseTyre("x") === null, "parse tyre size");
var v = H.speedKmh(3000, 1.0, 4.06, d); near(v, 3000 / 4.06 * Math.PI * d * 0.06, 1e-9, "speed formula");
near(H.rpmAt(v, 1.0, 4.06, d), 3000, 1e-6, "rpm round trip");
ok(H.speedKmh(3000, H.GEARS[0], H.FINAL, d) < 25 && H.speedKmh(3000, H.GEARS[5], H.FINAL, d) > 120, "1st slow, 6th fast");
near(H.wheelTorque(200, 3.58, 4.06, 1), 200 * 3.58 * 4.06, 1e-9, "wheel torque");
near(H.powerKW(200, 4775), 100, 0.05, "200 Nm at 4775 rpm = 100 kW");
ok(H.clutchCapacity(0) > 400 && H.clutchCapacity(1) === 0, "clutch engaged / disengaged");

/* planetary / CVT / converter */
var pl = H.planet(30, 72, { s: null, r: 0, c: 1 }); near(pl.s, 102 / 30, 1e-9, "ring held: sun = (Zs+Zr)/Zs x carrier");
var pl2 = H.planet(30, 72, { s: 0, r: null, c: 1 }); near(pl2.r, 102 / 72, 1e-9, "sun held: ring overdrive");
var pl3 = H.planet(30, 72, { s: 1, r: 1, c: null }); near(pl3.c, 1, 1e-12, "two members locked = 1:1");
var pl4 = H.planet(30, 72, { s: 1, r: null, c: 0 }); near(pl4.r, -30 / 72, 1e-12, "carrier held = reverse");
near(H.tcTorqueRatio(0), 2.2, 1e-12, "stall torque ratio"); ok(H.tcTorqueRatio(0.9) === 1, "coupling");
var cv = H.cvtRadii(0), cv2 = H.cvtRadii(1); ok(cv.ratio > 2 && cv2.ratio < 0.5, "CVT range " + cv.ratio.toFixed(2) + " to " + cv2.ratio.toFixed(2));
near(cv.rIn + cv.rOut, cv2.rIn + cv2.rOut, 1e-12, "belt radii sum kept");

/* diff */
var df = H.diffSpeeds(30, 10, 1.6); near(df.inner, 27.6, 1e-9, "inner"); near(df.outer, 32.4, 1e-9, "outer"); near(df.ring, 30, 1e-9, "ring = average");
ok(H.diffSpeeds(50, Infinity, 1.6).inner === 50, "straight");
var od = H.openDiffForce(0.9, 0.1, 4000), ld = H.lockedDiffForce(0.9, 0.1, 4000); ok(od.total === 800 && ld.total === 4000, "open vs locked on split grip");

/* brakes */
var b = H.brakes(300); ok(b.bar > 50 && b.bar < 150, "line pressure plausible: " + b.bar.toFixed(0));
ok(b.decel > 7 && b.decel < 20, "decel plausible " + b.decel.toFixed(1));
near(H.brakes(600).force, 2 * b.force, 1e-6, "linear in pedal force");
var sd = H.stopDistance(100, 8, 1.5); near(sd.brake, (100 / 3.6) * (100 / 3.6) / 16, 1e-9, "braking distance v^2/2a"); near(sd.react, 100 / 3.6 * 1.5, 1e-9, "reaction distance");
var peakS = 0, peakV = 0; for (var s = 0; s <= 1; s += 0.005) { var g = H.slipGrip(s, 1); if (g > peakV) { peakV = g; peakS = s; } }
ok(peakS > 0.06 && peakS < 0.2 && peakV > 0.99, "grip peak near 12% slip: " + peakS.toFixed(3));
ok(H.slipGrip(1, 1) < 0.9 && H.slipGrip(1, 1) > 0.6, "locked wheel grips less: " + H.slipGrip(1, 1).toFixed(2));
ok(H.slipGrip(0, 1) === 0, "no slip no force");

/* steering */
var rk = H.rack(360, 0.0075, 0.13); near(rk.travel, 2 * Math.PI * 0.0075, 1e-12, "one turn = pinion circumference");
ok(rk.ratio > 12 && rk.ratio < 20, "steering ratio ~15: " + rk.ratio.toFixed(1));
var ak = H.ackermann(2.6, 1.55, 6); ok(ak.inner > ak.outer, "inner wheel turns more");
near(H.turnRadius(2.6, 1.55, ak.inner), 6, 1e-9, "turn radius round trip");

/* suspension */
var Q = { m: 350, k: 25000, c: 2000 };
near(H.naturalHz(Q.k, Q.m), 1.345, 0.001, "ride frequency"); near(H.dampingRatio(Q.c, Q.k, Q.m), 0.338, 0.001, "damping ratio");
var st = { x: 0, v: 0 }; for (var i = 0; i < 20000; i++) st = H.quarterStep(st, Q, 0.05, 0, 0.001); near(st.x, 0.05, 1e-4, "settles on a step");
var soft = H.bumpResponse({ m: 350, k: 25000, c: 600 }, 8, 0.05, 0.6, "bump", 6), firm = H.bumpResponse({ m: 350, k: 25000, c: 4000 }, 8, 0.05, 0.6, "bump", 6);
ok(soft.settle > firm.settle, "little damping bounces longer: " + soft.settle.toFixed(2) + " vs " + firm.settle.toFixed(2));
ok(H.bump(0.05, 8, 0.05, 0.6, "pothole").y < 0, "pothole goes down");

/* tyres */
near(H.cornerSpeed(0.9, 50), Math.sqrt(0.9 * 9.81 * 50) * 3.6, 1e-9, "corner speed"); ok(H.cornerSpeed(0.08, 50) < 25, "ice corner slow");
ok(H.frictionCircle(0.6, 0.6, 0.9).slide === false && H.frictionCircle(0.7, 0.7, 0.9).slide === true, "friction circle");
near(H.contactPatchCm2(4000, 230), 173.9, 0.1, "contact patch");

/* EV */
var p0 = H.roadPowerKW(100, 0, 0); ok(p0 > 10 && p0 < 22, "100 km/h road power " + p0.toFixed(1));
ok(H.roadPowerKW(50, 0, 6) > H.roadPowerKW(50, 0, 0), "hill takes power");
ok(H.batteryKW(-20) < 0 && H.batteryKW(-20) > -20, "regen returns part");
ok(H.regenShare(-120) === 0.5 && H.regenShare(-30) === 1, "regen limit");
var rg = H.rangeKm(100); ok(rg > 200 && rg < 500, "range plausible " + rg.toFixed(0));

/* cat */
ok(H.catEff(100, 1, "co") < 0.05 && H.catEff(500, 1, "co") > 0.95, "light-off");
ok(H.catEff(500, 1.05, "nox") < 0.1 && H.catEff(500, 0.95, "nox") > 0.95, "NOx needs lambda <= 1");
ok(H.catEff(500, 0.9, "co") < 0.2, "CO needs oxygen");
ok(H.tailpipe(500, 1, "co") < H.rawGas(1, "co") * 0.05, "warm cat cleans");
ok(H.rawGas(0.85, "co") > H.rawGas(1.05, "co") && H.rawGas(1.05, "nox") > H.rawGas(0.9, "nox"), "raw gas trends");

/* lessons + progress */
ok(H.LESSONS.length >= 12 && H.lessonIndex("engine") === 1 && H.lessonIndex("nope") === -1, "lesson list");
var ids = {}; H.LESSONS.forEach(function (l) { ok(!ids[l[0]], "unique id " + l[0]); ids[l[0]] = 1; });
var pg = H.cleanProgress({ cur: "brakes", done: { engine: 5, fake: 3, oil: "x" } }); ok(pg.cur === "brakes" && pg.done.engine === 5 && !pg.done.fake && !pg.done.oil, "clean progress");
ok(H.cleanProgress(null).cur === "overview" && H.progressCount({ done: { engine: 1, diff: 2 } }) === 2, "progress defaults / count");

console.log(bad ? bad + " of " + n + " checks FAILED" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
