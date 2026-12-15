// node tool_apps_src/earth-curvature-calculator-tests.js : checks the Earth curvature maths against known values
"use strict";
var M = require("./earth-curvature-calculator/lib.js");
var n = 0, bad = 0;
function ok(c, msg) { n++; if (!c) { bad++; console.log("FAIL", msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + " got " + a + " want " + b + " ±" + tol); }
var R = M.R_MEAN, DEG = M.DEG;

// 8 inches per mile squared
near(M.drop(1609.344, R) / 0.0254, 8.0, 0.02, "drop 1 mile in inches");
near(M.drop(3 * 1609.344, R) / 0.0254, 72.0, 0.1, "drop 3 miles in inches");
near(M.drop(1000, R), 0.07848, 0.0001, "drop 1 km");
near(M.drop(100000, R), 784.9, 0.2, "drop 100 km");
ok(M.drop(0, R) === 0, "drop 0");
ok(M.drop(R * 2, R) === Infinity, "drop past a quarter turn is infinite");
near(M.dropApprox(10000, R), M.drop(10000, R), 0.001, "parabola close at 10 km");

// horizon
near(M.horizon(1.7, R), 4654, 2, "horizon from 1.7 m");
near(M.horizonLine(1.7, R), 4654, 2, "line-of-sight horizon from 1.7 m");
near(M.horizon(2, M.effR(R, 0.13)), 5413, 3, "horizon from 2 m with k 0.13");
near(M.horizon(35000 * 0.3048, R) / 1000, 368.6, 0.3, "airliner horizon 35,000 ft");
near(M.dipAngle(1.7, R) * DEG, 0.04186, 0.00005, "horizon dip from 1.7 m");
near(M.dipAngle(100, R) * DEG, 0.3210, 0.0002, "horizon dip from 100 m");
ok(M.horizon(0, R) === 0, "no height, no horizon distance");

// hidden height
near(M.hidden(22000, 1.7, R), 23.61, 0.02, "hidden at 22 km from 1.7 m");
near(M.hidden(10000, 1.7, R), 2.243, 0.003, "hidden at 10 km from 1.7 m");
ok(M.hidden(3000, 1.7, R) === 0, "nothing hidden inside the horizon");
near(M.hidden(20000, 0, R), M.drop(20000, R), 1e-6, "from the ground hidden = drop");
var needH = M.heightToSee(30000, R);
near(M.hidden(30000, needH, R), 0, 1e-6, "height-to-see hides nothing");
ok(M.hidden(30000, needH * 0.9, R) > 0, "a bit lower hides something");
ok(M.hidden(50000, 2, M.effR(R, 0.13)) < M.hidden(50000, 2, R), "refraction hides less");
ok(M.hidden(50000, 2, M.effR(R, 0.999)) < 1, "k near 1 hides almost nothing");
ok(M.hidden(50000, 2, M.effR(R, -0.3)) > M.hidden(50000, 2, R), "negative k hides more");

// angles: the hidden point sits on the horizon line, the horizon point at minus the dip
var Re = M.effR(R, 0.13), h = 10, d = 40000;
near(M.elevGlobe(M.horizon(h, Re), 0, h, Re), -M.dipAngle(h, Re), 1e-9, "horizon point at minus the dip");
near(M.elevGlobe(d, M.hidden(d, h, Re), h, Re), -M.dipAngle(h, Re), 1e-9, "hidden line touches the horizon");
near(M.elevFlat(1000, 1.7, 1.7), 0, 1e-12, "flat: eye-height point at eye level");
near(M.elevFlat(1000, 0, 1.7) * DEG, -Math.atan(1.7 / 1000) * DEG, 1e-12, "flat: base angle");
ok(M.elevGlobe(0, 5, 1.7, R) > 0 && M.elevGlobe(0, 0, 1.7, R) < 0, "zero distance guarded");
near(M.sightDist(10000, 0, 0, R), 2 * R * Math.sin(10000 / R / 2), 1e-6, "sight distance = chord");

// solve: the Chicago skyline example (60 mi, 6 ft eye, 1,450 ft tower)
var s = M.solve({ d: 60 * 1609.344, h: 6 * 0.3048, t: 1450 * 0.3048, R: R, k: 0 });
near(s.hidden / 0.3048, 2167, 2, "Chicago: hidden ft");
ok(s.visible === 0 && s.visibleFrac === 0, "Chicago: tower hidden with no refraction");
var s2 = M.solve({ d: 22000, h: 1.7, t: 100, R: R, k: 0 });
near(s2.visible, 100 - 23.61, 0.02, "visible part");
near(s2.visibleFrac, (100 - 23.61) / 100, 0.001, "visible share");
ok(s2.g.top < s2.f.top, "globe top looks lower than on a flat plane");
ok(s2.g.visSize < s2.f.size, "globe shows less of the object");
near(s2.g.low, s2.g.horizon, 1e-9, "lowest visible point sits on the horizon");
near(s2.tilt * DEG, 22000 / R * DEG, 1e-12, "object leans back by the arc angle");
near(s2.lowered, s2.f.top - s2.g.top, 1e-15, "lowered");
var s3 = M.solve({ d: 2000, h: 10, t: 5, R: R, k: 0 });
ok(s3.hidden === 0 && s3.visible === 5, "object inside the horizon is all visible");
near(s3.g.visSize, s3.g.size, 1e-12, "visible size = full size inside the horizon");
var s4 = M.solve({ d: 0, h: 0, t: 0 });
ok(isFinite(s4.drop) && s4.hidden === 0, "all zeros");

// refraction from the weather: the standard atmosphere gives about 0.17
near(M.kFromWeather(1013.25, 15, -0.0065), 0.1706, 0.001, "k for the standard atmosphere");
near(M.kFromWeather(1013.25, 15, -0.0343), 0, 1e-9, "k zero at -0.0343 K/m");
ok(M.kFromWeather(1013.25, 15, 0.15) > 1, "a strong inversion bends light more than the Earth");

// log sliders
[0.1, 1, 22, 999, 1000].forEach(function (v) {
	var p = M.posFromLog(v, 0.1, 1000, 1000, false);
	near(M.logFromPos(p, 0.1, 1000, 1000, false) / v, 1, 0.01, "log slider round trip " + v);
});
ok(M.logFromPos(0, 0.1, 10000, 1000, true) === 0, "zero position = 0");
ok(M.posFromLog(0, 0.1, 10000, 1000, true) === 0, "0 -> position 0");
near(M.logFromPos(1, 0.1, 10000, 1000, true), 0.1, 1e-9, "position 1 = low end");
ok(M.niceRound(22.3456) === 22.3 && M.niceRound(1234.6) === 1235 && M.niceRound(0.012345) === 0.0123, "niceRound");

// formatting
ok(M.fmtLen(37.98, "metric") === "37.98 m (124.6 ft)", "fmtLen metric: " + M.fmtLen(37.98, "metric"));
ok(M.fmtLen(37.98, "imperial") === "124.6 ft (37.98 m)", "fmtLen imperial: " + M.fmtLen(37.98, "imperial"));
ok(M.fmtOne(0.0785, "metric") === "7.85 cm", "fmtOne cm");
ok(M.fmtOne(5000, "imperial") === "3.107 mi", "fmtOne mi");
ok(M.fmtAng(0.001) === "+0.0573°", "fmtAng " + M.fmtAng(0.001));
ok(M.fmtDms(1 / DEG) === "1°0′0.0″", "fmtDms " + M.fmtDms(1 / DEG));
var pl = M.parseLen("1,450 ft"); ok(pl && pl.v === 1450 && pl.u === "ft", "parseLen");

// links
var q = M.toQuery({ d: 22, du: "km", h: 1.7, hu: "m", t: 100, k: 0.13, adv: true, R: R });
var back = M.fromQuery(q);
ok(back.d === 22 && back.du === "km" && back.h === 1.7 && back.hu === "m" && back.t === 100 && back.k === 0.13 && back.adv === true, "query round trip " + q);
ok(M.fromQuery("?d=6mi&h=1m&r=1").k === 0.13, "old &r=1 link = standard refraction");
ok(M.fromQuery("?k=5").k === 0.95, "k clamped");
ok(M.fromQuery("?R=6378137").R === 6378137, "radius from link");

console.log(n + " checks, " + bad + " failed");
process.exit(bad ? 1 : 0);
