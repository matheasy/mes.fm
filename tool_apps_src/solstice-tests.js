/* node tool_apps_src/solstice-tests.js : MESSeason maths, checked against known values and Astronomy Engine */
"use strict";
var S = require("./solstice/lib.js"), vm = require("vm"), fs = require("fs"), path = require("path");
vm.runInThisContext(fs.readFileSync(path.join(__dirname, "../mes.fm/moon/js/astronomy.browser.min.js"), "utf8"));
var A = globalThis.Astronomy, n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function near(a, b, t, m) { ok(Math.abs(a - b) <= t, m + ": " + a + " vs " + b); }

// declination at the exact solstices / equinoxes from Astronomy Engine
[2024, 2026, 2030, 2050].forEach(function (y) {
	var s = A.Seasons(y);
	near(S.decl(S.sun(s.jun_solstice.date).lon), S.TILT, 0.02, y + " June solstice decl");
	near(S.decl(S.sun(s.dec_solstice.date).lon), -S.TILT, 0.02, y + " Dec solstice decl");
	near(S.decl(S.sun(s.mar_equinox.date).lon), 0, 0.02, y + " March equinox decl");
	near(S.sun(s.sep_equinox.date).lon, 180, 0.02, y + " Sept equinox longitude");
});
// sun longitude vs Astronomy Engine on many days (geocentric apparent ecliptic longitude)
for (var i = 0; i < 365; i += 7) {
	var d = new Date(Date.UTC(2026, 0, 1 + i, 6));
	var e = A.Ecliptic(A.GeoVector(A.Body.Sun, d, true));
	near(S.wrap180(S.sun(d).lon - e.elon), 0, 0.02, "sun lon day " + i);
	near(S.sun(d).r, A.GeoVector(A.Body.Sun, d, true).Length(), 0.0003, "sun distance day " + i);
	// subsolar point vs Astronomy Engine's own equator-of-date sun position
	var eq = A.Equator(A.Body.Sun, d, new A.Observer(0, 0, 0), true, true), st = A.SiderealTime(d) * 15;
	var ss = S.subsolar(d);
	near(ss.lat, eq.dec, 0.05, "subsolar lat " + i);
	near(S.wrap180(ss.lon - (eq.ra * 15 - st)), 0, 0.1, "subsolar lon " + i);
}
// perihelion in early January, aphelion early July
var aps = A.SearchPlanetApsis(A.Body.Earth, new Date(Date.UTC(2026, 0, 1)));
ok(aps.time.date.getUTCMonth() === 0 && aps.kind === 0, "perihelion January");
near(S.sun(aps.time.date).r, 0.9833, 0.0005, "perihelion distance");
// day length
near(S.dayLength(0, 0), 12.12, 0.03, "equator equinox day length");
near(S.dayLength(0, 0, 0), 12, 1e-9, "equator geometric day");
near(S.dayLength(51.51, S.TILT), 16.63, 0.05, "London midsummer");
near(S.dayLength(51.51, -S.TILT), 7.83, 0.05, "London midwinter");
near(S.dayLength(66.6, S.TILT, 0), 24, 1e-9, "Arctic circle midnight sun");
near(S.dayLength(-66.6, S.TILT, 0), 0, 1e-9, "Antarctic circle polar night");
near(S.dayLength(80, 10), 24, 1e-9, "80N spring 24 h");
near(S.dayLength(90, -1), 0, 1e-9, "north pole winter");
near(S.dayLength(-90, -1), 24, 1e-9, "south pole summer");
// symmetry: north in June = south in December
[10, 30, 45, 60, 65].forEach(function (lat) { near(S.dayLength(lat, 20, 0) + S.dayLength(lat, -20, 0), 24, 1e-9, "symmetry " + lat); });
// noon altitude
near(S.noonAlt(S.TILT, S.TILT), 90, 1e-9, "tropic sun overhead");
near(S.noonAlt(51.5, 0), 38.5, 1e-9, "London equinox noon");
near(S.altAz(51.5, 0, 0).alt, 38.5, 1e-9, "altAz noon = noonAlt");
near(S.altAz(51.5, 0, 0).az, 180, 1e-6, "noon azimuth south");
near(S.altAz(-33.9, 0, 0).az, 0, 1e-6, "southern noon azimuth north");
near(S.altAz(40, 0, -90).az, 90, 0.5, "equinox sunrise due east");
near(S.altAz(40, 0, 90).az, 270, 0.5, "equinox sunset due west");
ok(S.altAz(40, 10, -30).az < 180 && S.altAz(40, 10, 30).az > 180, "morning east, afternoon west");
var p = S.sunPath(45, 20, 10); ok(p.length === 145 && Math.abs(Math.max.apply(null, p.map(function (q) { return q.alt; })) - 65) < 1e-6, "sun path peak");
// sunrise from the path matches halfDay
var H = S.halfDay(45, 20, 0); near(S.altAz(45, 20, H).alt, 0, 1e-6, "halfDay hits horizon");
// insolation
near(S.insolation(0, 0, 1), S.S0 / Math.PI, 0.01, "equator equinox insolation");
near(S.insolation(90, S.TILT, 1.0167), S.S0 * Math.sin(S.TILT * S.D2R) / (1.0167 * 1.0167), 0.01, "pole summer insolation");
ok(S.insolation(90, S.TILT, 1.0167) > S.insolation(0, S.TILT, 1.0167), "pole beats equator at midsummer (24 h of sun)");
near(S.insolation(80, -15, 1), 0, 1e-9, "polar night no sun");
ok(S.insolation(45, 23, 1.0167) > 2 * S.insolation(45, -23, 0.9833), "tilt beats distance: 45N summer >> winter despite aphelion");
// light per square metre
near(S.spread(30), 2, 1e-9, "30 degree sun spreads over 2 m2");
near(S.perSquareMetre(90, 1), S.S0, 1e-9, "overhead sun");
near(S.perSquareMetre(-5, 1), 0, 0, "below horizon");
// tilt what-ifs
near(S.decl(90, 0), 0, 1e-12, "no tilt, no declination");
near(S.dayLength(60, S.decl(90, 0), 0), 12, 1e-9, "no tilt: 12 h everywhere");
near(S.decl(90, 90), 90, 1e-9, "tilt 90: sun over the pole");
var c = S.circles(23.44); near(c.arctic, 66.56, 1e-9, "arctic circle"); near(c.tropicS, -23.44, 1e-9, "tropic");
// seasons
ok(S.seasonAt(100) === "summer" && S.seasonAt(100, true) === "winter", "season names");
ok(S.seasonAt(10) === "spring" && S.seasonAt(280) === "winter", "season names 2");
// formatting + links
ok(S.fmtHours(16.5) === "16 h 30 min", "fmtHours"); ok(/never sets/.test(S.fmtHours(24)), "fmtHours 24");
ok(S.fmtClock(365) === "6:05" && S.fmtClock(-10) === "23:50", "fmtClock");
var q = S.toQuery({ d: "2026-06-21", lat: 49.28, lon: -123.12, tilt: 45 }), back = S.fromQuery(q);
ok(back.d === "2026-06-21" && back.lat === 49.28 && back.tilt === 45, "query round trip " + q);
ok(S.toQuery({ tilt: S.TILT }) === "", "default tilt left out");
ok(S.fromQuery("?lat=999&tilt=-4&d=bad").lat === 90 && S.fromQuery("?tilt=-4").tilt === 0 && !S.fromQuery("?d=bad").d, "query clamps");
ok(S.yearSeries(2028, function (d, i) { return i; }).length === 366, "leap year series");
ok(S.dayOfYear(new Date(Date.UTC(2026, 11, 31, 23))) === 364, "day of year");
S.PLACES.forEach(function (p) { ok(p[1] >= -90 && p[1] <= 90 && p[2] >= -180 && p[2] <= 180, "place " + p[0]); });

// the orbit: real shape matches the sun distance, speed at perihelion / aphelion, stretched orbit keeps perihelion in January
for (var j = 0; j < 365; j += 5) { var dj = new Date(Date.UTC(2026, 0, 1 + j)), sj = S.sun(dj); near(S.orbitR(sj.lon, sj.n, 1), sj.r, 0.0004, "orbitR real day " + j); }
near(S.orbitSpeed(0.98329), 30.29, 0.02, "perihelion speed");
near(S.orbitSpeed(1.01671), 29.29, 0.02, "aphelion speed");
var sp = S.sun(aps.time.date);
ok(S.orbitR(sp.lon, sp.n, 10) < S.orbitR(sp.lon + 180, sp.n, 10) - 0.3, "stretched orbit: closest at perihelion");
near(S.orbitR(sp.lon, sp.n, 10), 1 - 0.16709, 0.002, "stretched perihelion distance");
// star positions: Regulus is almost on the ecliptic at ~150 deg; Spica ~204 deg, 2 deg south; Polaris near the north ecliptic pole side
var reg = S.eqToEcl(152.0929, 11.9672); near(reg.lon, 149.83, 0.05, "Regulus longitude"); near(reg.lat, 0.46, 0.05, "Regulus latitude");
var spi = S.eqToEcl(201.2983, -11.1613); near(spi.lon, 203.84, 0.05, "Spica longitude"); near(spi.lat, -2.05, 0.05, "Spica latitude");
// the sky data file: right size, Sirius brightest
var sky = JSON.parse(fs.readFileSync(path.join(__dirname, "../mes.fm/solstice/data/sky.json"), "utf8"));
ok(sky.s.length / 4 > 1500 && sky.l.length > 80 && sky.n.length >= 88, "sky data present");
var bi = 0; for (var q = 4; q < sky.s.length; q += 4) if (sky.s[q + 2] < sky.s[bi + 2]) bi = q;
near(sky.s[bi] / 100, 101.29, 0.1, "brightest star is Sirius (RA)"); near(sky.s[bi + 1] / 100, -16.72, 0.1, "Sirius dec");
// the picture on mes.fm/moon (orbit-layout.js): on every day of the year and at every width there is never a second Earth under the big one, and every
// name + date is inside the picture and clear of the globes, the big Earth's axis and "N", the Sun and the other names
var O = require("./solstice/orbit-layout.js"), TX = function (sm) { return [["March equinox", sm ? "Mar 20" : "Mar 20 · autumn starts"], [sm ? "Jun solstice" : "June solstice", sm ? "Jun 21" : "Jun 21 · longest day"], ["September equinox", sm ? "Sep 22" : "Sep 22 · autumn starts"], [sm ? "Dec solstice" : "December solstice", sm ? "Dec 21" : "Dec 21 · shortest day"]]; };
var hiddenDays = {}, away = 0;
[300, 335, 375, 430, 519, 520, 600, 760, 900, 965, 1200, 1600].forEach(function (w) {
	var probs = []; hiddenDays[w] = [0, 0, 0, 0];
	for (var i = 0; i < 366; i++) {
		var sl = S.sun(new Date(Date.UTC(2028, 0, 1 + i, 12))).lon, L = O.layout(w, sl, TX(w < 520)), g = L.g;
		L.marks.forEach(function (q, k) {
			var tag = w + "px day " + i + " label " + k;
			if (q.show && O.globesTouch(L.big, q.small, 3.9)) probs.push(tag + ": two Earths");
			if (!q.show) hiddenDays[w][k]++;
			if (Math.abs(S.wrap180(sl - k * 90)) < 1 && q.show) probs.push(tag + ": small Earth still there on its own day");
			if (O.globeBox(L.big, q.box, 3)) probs.push(tag + ": text on the big Earth");
			if (q.box[0] < 0 || q.box[2] > w || q.box[1] < 0 || q.box[3] > g.h) probs.push(tag + ": text outside");
			if (Math.hypot(g.cx - Math.max(q.box[0], Math.min(q.box[2], g.cx)), g.cy - Math.max(q.box[1], Math.min(q.box[3], g.cy))) < g.sun * 0.6) probs.push(tag + ": text on the Sun");
			L.marks.forEach(function (o, m) { if (o.show && O.globeBox(o.small, q.box, 1)) probs.push(tag + ": text on small Earth " + m); if (m > k && O.hitBox(q.box, o.box, 1)) probs.push(tag + ": on label " + m); });
			away = Math.max(away, Math.hypot((q.box[0] + q.box[2]) / 2 - q.x, (q.box[1] + q.box[3]) / 2 - q.y));
		});
	}
	ok(!probs.length, "season picture at " + w + " px: " + probs.length + " problems, first: " + probs.slice(0, 4).join("; "));
	ok(hiddenDays[w].every(function (d) { return d >= 2 && d < 95; }), "small Earths hidden only near their day at " + w + " px: " + hiddenDays[w]);
});
ok(away < 190, "names stay near their place (farthest " + Math.round(away) + " px)");

console.log(n + " checks, " + bad + " failed");
process.exit(bad ? 1 : 0);
