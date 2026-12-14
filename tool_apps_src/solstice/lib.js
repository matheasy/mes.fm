/* MES Solstice & Seasons: pure maths (no DOM; also require()-able in node). window.MESSeason.
 * Sun position: low-precision formulas (Astronomical Almanac / Meeus ch. 25 short form, good to ~0.01 degree in declination).
 * Exact solstice / equinox / perihelion times on the page come from Astronomy Engine; this file is for any date and any tilt. */
(function (root) {
	"use strict";
	var D2R = Math.PI / 180, R2D = 180 / Math.PI, DAY = 86400000, J2000 = Date.UTC(2000, 0, 1, 12);
	var TILT = 23.4393;                     // Earth's axial tilt today (obliquity of the ecliptic, J2000), degrees
	var S0 = 1361;                          // solar constant, W per square metre at 1 AU (TSI, Kopp & Lean 2011)
	var H0 = -0.833;                        // sun's centre at this altitude = sunrise / sunset (refraction + half the disc)

	function wrap360(d) { d %= 360; return d < 0 ? d + 360 : d; }
	function wrap180(d) { d = wrap360(d); return d > 180 ? d - 360 : d; }
	function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
	function days(date) { return ((date instanceof Date ? date.getTime() : date) - J2000) / DAY; }

	/* Sun as seen from Earth on a date: ecliptic longitude (deg), distance (AU), mean anomaly (deg) */
	function sun(date) {
		var n = days(date);
		var L = wrap360(280.460 + 0.9856474 * n), g = wrap360(357.528 + 0.9856003 * n) * D2R;
		var lam = wrap360(L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g));
		var R = 1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g);
		return { lon: lam, r: R, g: g * R2D, L: L, n: n };
	}
	/* Earth's orbit. ECC = eccentricity today; the sun's longitude of perigee (deg) drifts 1.7 deg a century.
	 * Seen from the Sun, Earth sits at the opposite longitude, so perihelion is where the sun's longitude = periLon (early January). */
	var ECC = 0.016709, GM_V = 29.7847;      // GM_V = speed (km/s) of a circular orbit at 1 AU
	function periLon(n) { return wrap360(282.9373 + 0.0000471 * (n || 0)); }
	/* distance (AU) for a sun longitude lon on day n, with the orbit's shape stretched k times (k = 1: the real orbit) */
	function orbitR(lon, n, k) {
		var e = Math.min(0.6, ECC * (k || 1)), nu = (lon - periLon(n)) * D2R;
		return (1 - e * e) / (1 + e * Math.cos(nu)) * (k > 1 ? 1 : 1.000001);
	}
	/* Earth's orbital speed (km/s) at distance r (AU): vis-viva, a = 1 AU */
	function orbitSpeed(r) { return GM_V * Math.sqrt(2 / r - 1); }
	/* J2000 equator (ra, dec in deg) -> ecliptic longitude / latitude (deg) */
	function eqToEcl(raD, decD) {
		var e = 23.4393 * D2R, a = raD * D2R, d = decD * D2R;
		var x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a) * Math.cos(e) + Math.sin(d) * Math.sin(e), z = -Math.cos(d) * Math.sin(a) * Math.sin(e) + Math.sin(d) * Math.cos(e);
		return { lon: wrap360(Math.atan2(y, x) * R2D), lat: Math.asin(clamp(z, -1, 1)) * R2D, x: x, y: y, z: z };
	}
	/* declination (deg) of the sun at ecliptic longitude lam for an axial tilt eps */
	function decl(lam, eps) { return Math.asin(Math.sin((eps == null ? TILT : eps) * D2R) * Math.sin(lam * D2R)) * R2D; }
	/* right ascension (deg) */
	function ra(lam, eps) { var e = (eps == null ? TILT : eps) * D2R, l = lam * D2R; return wrap360(Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) * R2D); }
	/* Greenwich mean sidereal time, degrees */
	function gmst(date) { return wrap360(280.46061837 + 360.98564736629 * days(date)); }
	/* where the sun is straight overhead: latitude, longitude (deg, east +) */
	function subsolar(date, eps) {
		var s = sun(date);
		return { lat: decl(s.lon, eps), lon: wrap180(ra(s.lon, eps) - gmst(date)) };
	}
	/* equation of time, minutes (sundial ahead of clock = +) */
	function eqTime(date) { var s = sun(date); return wrap180(s.L - ra(s.lon)) * 4; }

	/* half day length as an hour angle (deg) for latitude lat, declination d; 0 = polar night, 180 = midnight sun */
	function halfDay(lat, d, h0) {
		h0 = h0 == null ? H0 : h0;
		var c = (Math.sin(h0 * D2R) - Math.sin(lat * D2R) * Math.sin(d * D2R)) / (Math.cos(lat * D2R) * Math.cos(d * D2R));
		if (!isFinite(c)) c = (lat * d > 0) ? -2 : 2;
		if (c <= -1) return 180; if (c >= 1) return 0;
		return Math.acos(c) * R2D;
	}
	function dayLength(lat, d, h0) { return halfDay(lat, d, h0) / 7.5; }   // hours (2H/15)
	/* sun height at local solar noon (deg); can be negative (polar night) */
	function noonAlt(lat, d) { return 90 - Math.abs(lat - d); }
	/* altitude and azimuth (deg, azimuth from north through east) at hour angle H (deg, 0 = solar noon, + = afternoon) */
	function altAz(lat, d, H) {
		var p = lat * D2R, dd = d * D2R, h = H * D2R;
		var sa = Math.sin(p) * Math.sin(dd) + Math.cos(p) * Math.cos(dd) * Math.cos(h);
		var alt = Math.asin(clamp(sa, -1, 1));
		var az = Math.atan2(-Math.cos(dd) * Math.sin(h), Math.sin(dd) * Math.cos(p) - Math.cos(dd) * Math.sin(p) * Math.cos(h));
		return { alt: alt * R2D, az: wrap360(az * R2D) };
	}
	/* the sun's path over one day: points every `step` minutes of solar time */
	function sunPath(lat, d, step) {
		step = step || 10; var out = [];
		for (var m = 0; m <= 1440; m += step) { var p = altAz(lat, d, (m - 720) / 4); p.m = m; out.push(p); }
		return out;
	}
	/* daily mean sunshine on flat ground at the top of the atmosphere, W/m^2 (r = sun distance in AU) */
	function insolation(lat, d, r) {
		var H = halfDay(lat, d, 0) * D2R, p = lat * D2R, dd = d * D2R;
		var q = S0 / Math.PI / ((r || 1) * (r || 1)) * (H * Math.sin(p) * Math.sin(dd) + Math.cos(p) * Math.cos(dd) * Math.sin(H));
		return q < 0 ? 0 : q;
	}
	/* sunshine on 1 m^2 of flat ground with the sun at altitude alt (deg): a 1 m^2 beam spreads over 1/sin(alt) m^2 */
	function perSquareMetre(alt, r) { if (alt <= 0) return 0; return S0 / ((r || 1) * (r || 1)) * Math.sin(alt * D2R); }
	function spread(alt) { return alt <= 0 ? Infinity : 1 / Math.sin(alt * D2R); }

	/* the four marker latitudes for a tilt */
	function circles(eps) { eps = eps == null ? TILT : eps; return { tropicN: eps, tropicS: -eps, arctic: 90 - eps, antarctic: eps - 90 }; }

	/* season names for a sun longitude (astronomical seasons) */
	var SEASONS = [["spring", "autumn"], ["summer", "winter"], ["autumn", "spring"], ["winter", "summer"]];
	function seasonAt(lam, south) { return SEASONS[Math.floor(wrap360(lam) / 90)][south ? 1 : 0]; }

	/* day of year (0 = Jan 1) and back, UTC, for a year */
	function dayOfYear(date) { var y = date.getUTCFullYear(); return Math.floor((date.getTime() - Date.UTC(y, 0, 1)) / DAY); }
	function yearLen(y) { return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365; }

	/* one value per day of the year (noon UTC): f(dateOfThatDay) */
	function yearSeries(year, f, step) {
		step = step || 1; var n = yearLen(year), out = [];
		for (var i = 0; i < n; i += step) out.push(f(new Date(Date.UTC(year, 0, 1 + i, 12)), i));
		return out;
	}
	/* hours -> "14 h 32 min" */
	function fmtHours(h) {
		if (h >= 23.999) return "24 h (sun never sets)"; if (h <= 0.001) return "0 h (sun never rises)";
		var m = Math.round(h * 60); return Math.floor(m / 60) + " h " + (m % 60) + " min";
	}
	/* solar-time minutes -> "6:05" */
	function fmtClock(min) { min = ((Math.round(min) % 1440) + 1440) % 1440; var h = Math.floor(min / 60), m = min % 60; return h + ":" + (m < 10 ? "0" : "") + m; }
	function fmtLat(lat) { return Math.abs(lat).toFixed(1) + "° " + (lat >= 0 ? "N" : "S"); }

	/* share link query <-> settings */
	function toQuery(o) {
		var q = [];
		if (o.d) q.push("d=" + o.d);
		if (o.lat != null) q.push("lat=" + (+o.lat).toFixed(2));
		if (o.lon != null) q.push("lon=" + (+o.lon).toFixed(2));
		if (o.tilt != null && Math.abs(o.tilt - TILT) > 0.01) q.push("tilt=" + (+o.tilt).toFixed(1));
		return q.length ? "?" + q.join("&") : "";
	}
	function fromQuery(s) {
		var o = {}; (s || "").replace(/^\?/, "").split("&").forEach(function (kv) {
			var p = kv.split("="), k = p[0], v = decodeURIComponent(p[1] || "");
			if (k === "d" && /^\d{4}-\d{2}-\d{2}$/.test(v)) o.d = v;
			else if (k === "lat" && isFinite(+v) && v !== "") o.lat = clamp(+v, -90, 90);
			else if (k === "lon" && isFinite(+v) && v !== "") o.lon = clamp(+v, -180, 180);
			else if (k === "tilt" && isFinite(+v) && v !== "") o.tilt = clamp(+v, 0, 90);
		});
		return o;
	}

	/* places (lat, lon) for the "stand here" picker */
	var PLACES = [
		["Vancouver", 49.28, -123.12], ["New York", 40.71, -74.01], ["Los Angeles", 34.05, -118.24], ["Mexico City", 19.43, -99.13], ["Toronto", 43.65, -79.38],
		["Anchorage", 61.22, -149.9], ["Fairbanks", 64.84, -147.72], ["Utqiagvik (Barrow)", 71.29, -156.79], ["Reykjavik", 64.15, -21.94], ["Tromsø", 69.65, 18.96],
		["Longyearbyen (Svalbard)", 78.22, 15.65], ["London", 51.51, -0.13], ["Paris", 48.86, 2.35], ["Berlin", 52.52, 13.4], ["Moscow", 55.76, 37.62],
		["Cairo", 30.04, 31.24], ["Dubai", 25.2, 55.27], ["Mumbai", 19.08, 72.88], ["Ho Chi Minh City", 10.82, 106.63], ["Singapore", 1.35, 103.82],
		["Quito (equator)", -0.18, -78.47], ["Nairobi", -1.29, 36.82], ["Beijing", 39.9, 116.4], ["Tokyo", 35.68, 139.69], ["Manila", 14.6, 120.98],
		["Jakarta", -6.21, 106.85], ["Sydney", -33.87, 151.21], ["Melbourne", -37.81, 144.96], ["Auckland", -36.85, 174.76], ["Cape Town", -33.92, 18.42],
		["São Paulo", -23.55, -46.63], ["Buenos Aires", -34.6, -58.38], ["Ushuaia", -54.8, -68.3], ["Tropic of Cancer (Aswan)", 24.09, 32.9], ["South Pole", -90, 0], ["North Pole", 90, 0]
	];

	var M = {
		TILT: TILT, S0: S0, ECC: ECC, periLon: periLon, orbitR: orbitR, orbitSpeed: orbitSpeed, eqToEcl: eqToEcl, H0: H0, D2R: D2R, R2D: R2D, DAY: DAY, PLACES: PLACES,
		wrap360: wrap360, wrap180: wrap180, days: days, sun: sun, decl: decl, ra: ra, gmst: gmst, subsolar: subsolar, eqTime: eqTime,
		halfDay: halfDay, dayLength: dayLength, noonAlt: noonAlt, altAz: altAz, sunPath: sunPath, insolation: insolation,
		perSquareMetre: perSquareMetre, spread: spread, circles: circles, seasonAt: seasonAt, dayOfYear: dayOfYear, yearLen: yearLen,
		yearSeries: yearSeries, fmtHours: fmtHours, fmtClock: fmtClock, fmtLat: fmtLat, toQuery: toQuery, fromQuery: fromQuery
	};
	if (typeof module !== "undefined" && module.exports) module.exports = M;
	root.MESSeason = M;
})(typeof window !== "undefined" ? window : globalThis);
