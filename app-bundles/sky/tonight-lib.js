/* MES Sky, tonight: what is up, when and where. Pure (no page, no storage), on Astronomy Engine. Tests: node app-bundles/sky/test-tonight.mjs
   TN.night(A, lat, lon, when)  -> the night that belongs to a moment: {set, rise, civil, nautical, astro: [from, to], darkAll, noNight, noDay, noon}  (Dates or null)
   TN.project(A, lat, lon, when) -> f(raHours, decDegrees J2000) -> [altitude, azimuth] ; TN.bodies(...) -> Sun, Moon and planets with place, brightness, constellation
   TN.planets(...) -> for the whole night: when each planet can be seen, best moment and direction ; TN.moon(...) ; TN.events(...) -> what comes next */
(function (root) {
	"use strict";
	var D = Math.PI / 180, MIN = 60000, HR = 3600000, DAY = 86400000;
	var P = [["Mercury", "Mercury"], ["Venus", "Venus"], ["Mars", "Mars"], ["Jupiter", "Jupiter"], ["Saturn", "Saturn"], ["Uranus", "Uranus"], ["Neptune", "Neptune"]];
	/* yearly showers: name, solar longitude of the peak (J2000), about how many an hour under a perfect sky (IMO working list), its radiant's declination */
	var SHOWERS = [["Quadrantids", 283.15, 80, 49], ["Lyrids", 32.32, 18, 34], ["Eta Aquariids", 45.5, 50, -1], ["Southern Delta Aquariids", 127, 25, -16], ["Perseids", 140, 100, 58], ["Orionids", 208, 20, 16], ["Leonids", 235.27, 10, 22], ["Geminids", 262.2, 150, 33], ["Ursids", 270.7, 10, 76]];
	var DIRS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
	function dir(az) { return DIRS[Math.round(((az % 360) + 360) % 360 / 45) % 8]; }
	function d(t) { return t ? t.date : null; }
	function hor(A, body, when, ob) { var e = A.Equator(body, when, ob, true, true); return A.Horizon(when, ob, e.ra, e.dec, "normal"); }
	function sunAlt(A, when, ob) { return hor(A, A.Body.Sun, when, ob).altitude; }
	/* the solar midnight nearest to the night we want: by day the coming night, at night this one */
	function night(A, lat, lon, when) {
		var ob = new A.Observer(lat, lon, 0), t = when.getTime(), up = sunAlt(A, when, ob) > -0.833;
		var noon = d(A.SearchHourAngle(A.Body.Sun, ob, 0, new Date(t - DAY), 1).time), next = noon; while (next.getTime() <= t) { noon = next; next = d(A.SearchHourAngle(A.Body.Sun, ob, 0, new Date(next.getTime() + HR), 1).time); }
		if (!up && next.getTime() - t < 12 * HR && !anyUp(A, ob, noon, when)) { /* polar night: the night around this moment */ }
		else if (up && t < next.getTime() && next.getTime() - t < 12 * HR && sunAlt(A, new Date((t + next.getTime()) / 2), ob) > -0.833) { noon = next; next = d(A.SearchHourAngle(A.Body.Sun, ob, 0, new Date(noon.getTime() + HR), 1).time); }
		var mid = new Date((noon.getTime() + next.getTime()) / 2);
		function cross(alt, dirn) { var from = dirn < 0 ? noon : mid, r = A.SearchAltitude(A.Body.Sun, ob, dirn, from, 0.55, alt); r = d(r); return r && r >= noon && r <= next ? r : null; }
		function rs(dirn) { var r = d(A.SearchRiseSet(A.Body.Sun, ob, dirn, dirn < 0 ? noon : mid, 0.55)); return r && r >= noon && r <= next ? r : null; }
		var set = rs(-1), rise = rs(1), midAlt = sunAlt(A, mid, ob);
		return { noon: noon, next: next, mid: mid, set: set, rise: rise, civil: [cross(-6, -1), cross(-6, 1)], nautical: [cross(-12, -1), cross(-12, 1)], astro: [cross(-18, -1), cross(-18, 1)],
			midAlt: midAlt, noNight: midAlt > -0.833, noDay: !set && midAlt < -0.833, dark: midAlt <= -18, from: set || noon, to: rise || next };
	}
	function anyUp(A, ob, noon, when) { return sunAlt(A, noon, ob) > -0.833 && noon < when; }
	/* fast enough for thousands of stars at every step of a slider: one rotation for all of them */
	function project(A, lat, lon, when) {
		var ob = new A.Observer(lat, lon, 0), t = A.MakeTime(when), R = A.Rotation_EQJ_HOR(t, ob).rot;   /* x north, y west, z up */
		return function (raH, dec) {
			var a = raH * 15 * D, c = Math.cos(dec * D), x = c * Math.cos(a), y = c * Math.sin(a), z = Math.sin(dec * D);
			var n = R[0][0] * x + R[1][0] * y + R[2][0] * z, w = R[0][1] * x + R[1][1] * y + R[2][1] * z, u = R[0][2] * x + R[1][2] * y + R[2][2] * z;
			var az = Math.atan2(-w, n) / D; return [Math.asin(Math.max(-1, Math.min(1, u))) / D, az < 0 ? az + 360 : az];
		};
	}
	function one(A, name, when, ob) {
		var b = A.Body[name], j = A.Equator(b, when, ob, false, true), h = hor(A, b, when, ob), il = A.Illumination(b, when);
		return { id: name, name: name, alt: h.altitude, az: h.azimuth, ra: j.ra, dec: j.dec, mag: il.mag, frac: il.phase_fraction, con: A.Constellation(j.ra, j.dec).name, au: j.dist };
	}
	function bodies(A, lat, lon, when) { var ob = new A.Observer(lat, lon, 0); return ["Sun", "Moon"].concat(P.map(function (p) { return p[0]; })).map(function (n) { return one(A, n, when, ob); }); }
	/* seen = above 8 degrees (Venus and Jupiter 4) while the sky is dark enough for its brightness; [from, to] is the longest such stretch */
	function planets(A, lat, lon, N) {
		var ob = new A.Observer(lat, lon, 0), a = N.from.getTime(), b = N.to.getTime(), step = 10 * MIN, sun = [], i, t; if (N.noNight) return P.map(function (p) { return { id: p[0], name: p[0], why: "The Sun does not set" }; });
		for (t = a; t <= b; t += step) sun.push([t, sunAlt(A, new Date(t), ob)]);
		return P.map(function (p) {
			var mag = A.Illumination(A.Body[p[0]], N.mid).mag, need = mag < -1.5 ? -3 : mag < 1 ? -6 : mag < 4 ? -9 : -15, low = mag < -1.5 ? 4 : 8, runs = [], cur = null, top = -90;
			for (i = 0; i < sun.length; i++) {
				var h = hor(A, A.Body[p[0]], new Date(sun[i][0]), ob); if (sun[i][1] <= need) top = Math.max(top, h.altitude);
				if (sun[i][1] <= need && h.altitude >= low) { if (!cur) runs.push(cur = { a: sun[i][0], b: 0, best: -90 }); cur.b = sun[i][0]; if (h.altitude > cur.best) { cur.best = h.altitude; cur.at = sun[i][0]; cur.az = h.azimuth; } } else cur = null;
			}
			var r = runs.sort(function (x, y) { return (y.b - y.a) - (x.b - x.a); })[0];
			var o = { id: p[0], name: p[0], mag: mag, eye: mag < 5.5, aid: mag < 5.5 ? "" : mag < 6.2 ? "binoculars" : "telescope" };
			if (!r || r.b - r.a < step) { o.why = top > 0 ? "Too low in the glow of the Sun" : "Below the horizon while it is dark"; return o; }
			o.from = new Date(r.a); o.to = new Date(r.b); o.at = new Date(r.at); o.alt = r.best; o.az = r.az; o.dir = dir(r.az); o.con = one(A, p[0], o.at, ob).con; o.whole = r.a - a < 80 * MIN && b - r.b < 80 * MIN; return o;
		});
	}
	var PH = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
	function phaseName(deg) { deg = ((deg % 360) + 360) % 360; var q = Math.round(deg / 90) % 4, off = Math.abs(((deg - q * 90 + 540) % 360) - 180); return off < 6 ? PH[q * 2] : PH[2 * Math.floor(deg / 90) + 1]; }
	function moon(A, lat, lon, when, N) {
		var ob = new A.Observer(lat, lon, 0), ph = A.MoonPhase(when), a = N.noon, up = function (x) { return x && x < N.next ? x : null; };
		return { deg: ph, name: phaseName(ph), frac: A.Illumination(A.Body.Moon, when).phase_fraction, rise: up(d(A.SearchRiseSet(A.Body.Moon, ob, 1, a, 1.1))), set: up(d(A.SearchRiseSet(A.Body.Moon, ob, -1, a, 1.1))), upNow: hor(A, A.Body.Moon, when, ob).altitude > 0 };
	}
	function events(A, lat, lon, when) {
		var ob = new A.Observer(lat, lon, 0), out = [], y = when.getUTCFullYear(), end = when.getTime() + 370 * DAY;
		function put(t, name, text, go) { t = t && (t.date || t); if (t && t > when && t.getTime() < end) out.push({ t: t, name: name, text: text, go: go }); }
		var q = A.SearchMoonQuarter(when), Q = ["New moon", "First quarter", "Full moon", "Last quarter"], i; for (i = 0; i < 4; i++) { put(q.time, Q[q.quarter], q.quarter === 0 ? "The darkest nights for stars" : q.quarter === 2 ? "Up all night" : "", "moon"); q = A.NextMoonQuarter(q); }
		[y, y + 1].forEach(function (yy) { var s = A.Seasons(yy), n = lat >= 0; put(s.mar_equinox, "March equinox", (n ? "Spring" : "Autumn") + " begins", "solstice"); put(s.jun_solstice, "June solstice", (n ? "Longest" : "Shortest") + " day of the year", "solstice"); put(s.sep_equinox, "September equinox", (n ? "Autumn" : "Spring") + " begins", "solstice"); put(s.dec_solstice, "December solstice", (n ? "Shortest" : "Longest") + " day of the year", "solstice"); });
		var l = A.SearchLunarEclipse(when); for (i = 0; i < 4; i++) {
			if (l.kind !== "penumbral") { var alt = hor(A, A.Body.Moon, l.peak.date, ob).altitude; put(l.peak, (l.kind === "total" ? "Total" : "Partial") + " lunar eclipse", alt > 0 ? "The Moon is up here at its middle" : "The Moon is down here at its middle", "moon"); }
			l = A.NextLunarEclipse(l.peak);
		}
		try { var s = A.SearchLocalSolarEclipse(when, ob); if (s.peak.altitude > 0) put(s.peak.time, (s.kind === "partial" ? "Partial" : s.kind === "annular" ? "Annular" : "Total") + " solar eclipse", "Seen from here, " + Math.round(s.obscuration * 100) + "% of the Sun covered. Never look without a solar filter", "moon"); } catch (e) { /* none found */ }
		SHOWERS.forEach(function (x) {
			var hi = 90 - Math.abs(lat - x[3]); if (hi < 15) return; var prec = 1.396971 * ((when.getTime() / DAY + 2440587.5 - 2451545) / 36525);
			for (var yy = y; yy <= y + 1; yy++) { var r = A.SearchSunLongitude((x[1] + prec) % 360, new Date(Date.UTC(yy, 0, 1)), 367); if (r && r.date > when) { put(r, x[0], "Shooting stars: up to about " + x[2] + " an hour under a perfect sky", ""); break; } }
		});
		return out.sort(function (a, b) { return a.t - b.t; });
	}
	var api = { night: night, project: project, bodies: bodies, planets: planets, moon: moon, events: events, dir: dir, phaseName: phaseName, SHOWERS: SHOWERS, P: P };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESTonight = api;
})(typeof window !== "undefined" ? window : globalThis);
