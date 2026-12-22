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

/* "Where we are in the seasons" on mes.fm/moon (host: #seasonEmbed). Bundled with solstice/lib.js (MESSeason) as /solstice/js/season-embed.js
   through extra_js in build_tool_apps.py; the full 3D view is mes.fm/solstice. Exact times: Astronomy Engine, already on the page.
   The picture: the orbit seen from the north side, a little above it. The axis always leans the same way (to the right), so the
   north half leans toward the Sun at the left (June) and away from it at the right (December). */
(function () {
	"use strict";
	var host = document.getElementById("seasonEmbed"), S = window.MESSeason, A = window.Astronomy; if (!host || !S) return;
	var DAY = 864e5, R = Math.PI / 180, now = new Date(), date = new Date(), follow = true, playing = false, last = 0;
	var lat = 49.17, tz, place = "";
	var ALT = 19 * R, SA = Math.sin(ALT), CA = Math.cos(ALT), EPS = S.TILT * R;
	host.innerHTML = '<div class="se-pic"></div><div class="se-ctl"><button type="button" class="loc-btn se-play" aria-pressed="false">▶ Play the year</button><button type="button" class="loc-btn se-now">Now</button><label>Day <input type="range" class="se-r" min="0" max="365" step="1" aria-label="Day of the year"></label><b class="se-d"></b></div><div class="se-facts"></div>';
	var pic = host.querySelector(".se-pic"), facts = host.querySelector(".se-facts"), rng = host.querySelector(".se-r"), dl = host.querySelector(".se-d");
	var css = document.createElement("style"); css.textContent =
		"#seasonEmbed{margin:0 0 1em}#seasonEmbed .se-pic{border-radius:14px;background:radial-gradient(ellipse at 50% 45%,#1b2448,#070b18 75%);overflow:hidden}#seasonEmbed svg{display:block;width:100%}" +
		"#seasonEmbed svg text{font-family:inherit;fill:#dfe6f5}#seasonEmbed svg .se-g{cursor:pointer}#seasonEmbed svg .se-g:hover text,#seasonEmbed svg .se-g:focus text{fill:#ffd166}#seasonEmbed svg .se-g:focus{outline:none}" +
		"#seasonEmbed .se-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:.5em .8em;margin:.6em 0}#seasonEmbed .se-ctl label{flex:1 1 11em;display:flex;align-items:center;gap:.5em}#seasonEmbed .se-r{flex:1;min-width:0;height:2em}" +
		"#seasonEmbed .se-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(13.5em,1fr));gap:.6em}#seasonEmbed .se-f{border:1px solid var(--dh-line,#8885);background:var(--dh-card,transparent);border-radius:12px;padding:.6em .8em}" +
		"#seasonEmbed .se-f small{display:block;color:var(--dh-mut,inherit)}#seasonEmbed .se-f b{font-size:1.08em}#seasonEmbed .se-bar{position:relative;height:10px;border-radius:5px;margin:.5em 0 .2em;background:linear-gradient(90deg,#3b5b9a,#f0b44c)}" +
		"#seasonEmbed .se-bar i{position:absolute;top:-4px;width:4px;height:18px;margin-left:-2px;border-radius:2px;background:var(--dh-moontxt,#111);outline:2px solid var(--dh-card,#fff)}body.dark #seasonEmbed .se-bar i{background:#fff}#seasonEmbed .se-ends{display:flex;justify-content:space-between;font-size:.82em;color:var(--dh-mut,inherit)}";
	document.head.appendChild(css);

	var NAMES = [["mar_equinox", "March equinox", 0, "spring starts", "autumn starts"], ["jun_solstice", "June solstice", 90, "longest day", "shortest day"], ["sep_equinox", "September equinox", 180, "autumn starts", "spring starts"], ["dec_solstice", "December solstice", 270, "shortest day", "longest day"]], cache = {};
	function events(y) {
		if (cache[y]) return cache[y]; var q = null; try { q = A && A.Seasons(y); } catch (e) { q = null; }
		return (cache[y] = NAMES.map(function (n) { var d = q ? q[n[0]].date : null; if (!d) { var t = Date.UTC(y, n[2] / 30 + 2, 20); for (var i = 0; i < 6; i++) t -= S.wrap180(S.sun(t).lon - n[2]) / 0.9856 * DAY; d = new Date(t); } return { n: n, t: +d }; }));
	}
	function f(d, o) { try { return new Date(d).toLocaleString("en-CA", Object.assign({ timeZone: tz }, o)); } catch (e) { return new Date(d).toLocaleString("en-CA", o); } }
	function dm(d) { return f(d, { month: "short", day: "numeric" }); }

	/* one Earth: centre x, y, radius r, orbit angle phi (0 = right = December) */
	function earth(x, y, r, phi, full) {
		var s = [-Math.cos(phi), -Math.sin(phi)], sx = s[0], sy = s[1] * SA, sz = -s[1] * CA, psi = Math.atan2(-sy, sx) / R;   // toward the Sun, as seen
		var k = Math.abs(sz) * r, o = '<g transform="translate(' + x.toFixed(1) + " " + y.toFixed(1) + ')"><circle r="' + r + '" fill="#3f8fe0"/>';
		// the night half: the far side from the Sun, its edge an ellipse that bulges toward or away from us
		o += '<path transform="rotate(' + psi.toFixed(1) + ')" d="M0 ' + -r + "A" + r + " " + r + " 0 0 0 0 " + r + "A" + k.toFixed(2) + " " + r + " 0 0 " + (sz > 0 ? 1 : 0) + " 0 " + -r + 'Z" fill="#0a1634" fill-opacity=".86"/>';
		function pt(la, t) { var a = Math.sin(la), c = Math.cos(la), u = c * Math.cos(t), v = c * Math.sin(t), X = a * Math.sin(EPS) + u * Math.cos(EPS), Z = a * Math.cos(EPS) - u * Math.sin(EPS); return [X * r, -(v * SA + Z * CA) * r, -v * CA + Z * SA]; }
		function ring(la, st) { var d = "", on = false; for (var t = 0; t <= 360; t += 6) { var p = pt(la, t * R); if (p[2] > 0) { d += (on ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); on = true; } else on = false; } return '<path d="' + d + '" fill="none" ' + st + "/>"; }
		o += ring(0, 'stroke="#cfe4ff" stroke-opacity=".55" stroke-width="1"'); if (full) o += ring(lat * R, 'stroke="#ff8a5c" stroke-width="2.200"');
		var px = Math.sin(EPS) * r, py = -Math.cos(EPS) * CA * r;
		o += '<path d="M' + (px * 1).toFixed(1) + " " + (py * 1).toFixed(1) + "L" + (px * 1.550).toFixed(1) + " " + (py * 1.550).toFixed(1) + "M" + (-px * 1.080).toFixed(1) + " " + (-py * 1.080).toFixed(1) + "L" + (-px * 1.550).toFixed(1) + " " + (-py * 1.550).toFixed(1) + '" stroke="#ffd9a0" stroke-width="' + (full ? 2.4 : 1.4) + '"/>';
		if (full) o += '<text x="' + (px * 1.7 + 2).toFixed(1) + '" y="' + (py * 1.7 + 2).toFixed(1) + '" font-size="12" font-weight="700" style="fill:#ffd9a0">N</text>';
		return o + "</g>";
	}
	function draw() {
		var w = Math.round(pic.clientWidth); if (w < 60) return;
		var sm = w < 520, h = Math.round(Math.max(270, Math.min(430, w * 0.5))), cx = w / 2, cy = h / 2 + 4, rx = w / 2 - (sm ? 44 : 92), ry = Math.min(rx * 0.42, h / 2 - (sm ? 74 : 78)), fs = sm ? 11 : 13, rg = sm ? 11 : 15, re = sm ? 21 : 29;
		var at = function (lon) { var p = (lon + 90) * R; return [cx + rx * Math.cos(p), cy - ry * Math.sin(p), p]; };
		var o = '<svg viewBox="0 0 ' + w + " " + h + '" height="' + h + '" role="img" aria-label="Earth on its orbit on ' + dm(date) + '">', i, seed = 7;
		for (i = 0; i < 70; i++) { seed = (seed * 16807) % 2147483647; var a = seed % w; seed = (seed * 16807) % 2147483647; o += '<circle cx="' + a + '" cy="' + (seed % h) + '" r="' + (i % 9 ? 0.6 : 1.1) + '" fill="#fff" opacity=".55"/>'; }
		o += '<defs><radialGradient id="seSun"><stop offset="0" stop-color="#fff6c9"/><stop offset=".35" stop-color="#ffc83d"/><stop offset="1" stop-color="#ff9a1f" stop-opacity="0"/></radialGradient></defs>';
		o += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="#7f8fbd" stroke-width="1.300" stroke-dasharray="3 5"/>';
		// the way done since the last solstice or equinox
		var ev = around(date), a0 = at(ev.last.n[2]), e = at(S.sun(date).lon);
		o += '<path d="M' + a0[0].toFixed(1) + " " + a0[1].toFixed(1) + "A" + rx + " " + ry + " 0 0 0 " + e[0].toFixed(1) + " " + e[1].toFixed(1) + '" fill="none" stroke="#ffb347" stroke-width="3"/>';
		var y = +f(date, { year: "numeric" }) || date.getFullYear(), items = [];
		events(y).forEach(function (v, j) {
			var p = at(v.n[2]), top = j === 0, bot = j === 2, side = j === 1 ? "start" : j === 3 ? "end" : "middle", tx = j === 1 ? (sm ? 6 : 14) : j === 3 ? w - (sm ? 6 : 14) : p[0], ty = top ? p[1] - rg - 32 : bot ? p[1] + rg + 22 : p[1] + (sm ? 48 : 58), nm = v.n[1].split(" ");
			var line = nm[0] + " " + nm[1];
			items.push([p[1], '<g class="se-g" tabindex="0" role="button" data-t="' + v.t + '" aria-label="Go to the ' + v.n[1] + '">' + earth(p[0], p[1], rg, p[2]) + '<text x="' + tx + '" y="' + ty + '" text-anchor="' + side + '" font-size="' + fs + '" font-weight="700">' + (sm && !top && !bot ? nm[0].slice(0, 3) + " " + nm[1] : line) + '</text><text x="' + tx + '" y="' + (ty + fs + 3) + '" text-anchor="' + side + '" font-size="' + (fs - 1) + '">' + dm(v.t) + (sm ? "" : " · " + v.n[lat < 0 ? 4 : 3]) + "</text></g>"]);
		});
		items.push([cy, '<circle cx="' + cx + '" cy="' + cy + '" r="' + (sm ? 34 : 48) + '" fill="url(#seSun)"/>']);
		items.push([e[1] + 0.5, '<g class="se-me">' + earth(e[0], e[1], re, e[2], true) + "</g>"]);
		items.sort(function (p, q) { return p[0] - q[0]; }); items.forEach(function (q) { o += q[1]; });
		pic.innerHTML = o + "</svg>";
	}
	function around(d) {
		var t = +d, y = new Date(d).getUTCFullYear(), all = events(y - 1).concat(events(y), events(y + 1)), i = 0; while (i + 1 < all.length && all[i + 1].t <= t) i++;
		return { last: all[i], next: all[i + 1] };
	}
	function dur(ms) { var d = ms / DAY; return d < 1 ? Math.max(1, Math.round(d * 24)) + " hours" : Math.round(d) === 1 ? "1 day" : Math.round(d) + " days"; }
	function sh(h) { return S.fmtHours(h).replace(/ \(.*/, "").replace(" h ", " h\u00a0").replace(" min", "\u00a0m"); }
	function words() {
		var s = S.sun(date), dec = S.decl(s.lon), len = S.dayLength(lat, dec), a = S.dayLength(lat, S.TILT), b = S.dayLength(lat, -S.TILT), lo = Math.min(a, b), hi = Math.max(a, b), ev = around(date), sea = S.seasonAt(s.lon, lat < 0);
		var tm = S.dayLength(lat, S.decl(S.sun(+date + DAY).lon)), ch = Math.round((tm - len) * 3600), who = follow ? "Today" : f(date, { month: "long", day: "numeric" });
		var lean = Math.abs(dec) < 1 ? "Neither half leans toward the Sun" : "The " + (dec > 0 ? "northern" : "southern") + " half leans toward the Sun";
		function box(k, v, m) { return '<div class="se-f"><small>' + k + "</small><b>" + v + "</b>" + (m ? "<small>" + m + "</small>" : "") + "</div>"; }
		facts.innerHTML = box(who, sea.charAt(0).toUpperCase() + sea.slice(1) + ", " + dur(+date - ev.last.t) + " since the " + ev.last.n[1], lean + ": it is straight overhead at " + (Math.abs(dec) < 0.05 ? "the equator" : S.fmtLat(dec)) + ".") +
			box("Next", ev.next.n[1] + " in " + dur(ev.next.t - +date), f(ev.next.t, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })) +
			'<div class="se-f"><small>Daylight ' + (place ? "in " + place.replace(/[&<>"]/g, "") : "at your latitude") + "</small><b>" + S.fmtHours(len) + "</b>" + (hi - lo > 0.05 ? '<div class="se-bar"><i style="left:' + ((len - lo) / (hi - lo) * 100).toFixed(1) + '%"></i></div><div class="se-ends"><span>shortest ' + sh(lo) + "</span><span>longest " + sh(hi) + "</span></div>" : "") + "<small>" + (Math.abs(ch) < 5 ? "Hardly changing: the solstice is near" : "Tomorrow is " + (Math.abs(ch) >= 60 ? Math.floor(Math.abs(ch) / 60) + " min " : "") + Math.abs(ch) % 60 + " s " + (ch > 0 ? "longer" : "shorter")) + "</small></div>";
	}
	function paint() { var y0 = Date.UTC(date.getFullYear(), 0, 1); rng.value = Math.floor((+date - y0) / DAY); dl.textContent = f(date, { month: "short", day: "numeric", year: "numeric" }); draw(); words(); }
	function go(d, live) { date = new Date(d); follow = !!live; paint(); }
	function play(on) { playing = on; last = 0; var b = host.querySelector(".se-play"); b.textContent = on ? "❚❚ Pause" : "▶ Play the year"; b.setAttribute("aria-pressed", String(on)); if (on) requestAnimationFrame(tick); }
	function tick(ts) { if (!playing) return; if (last) go(+date + Math.min(100, ts - last) / 1000 * 24 * DAY); last = ts; requestAnimationFrame(tick); }
	host.querySelector(".se-play").onclick = function () { play(!playing); };
	host.querySelector(".se-now").onclick = function () { play(false); go(new Date(), true); };
	rng.oninput = function () { play(false); go(Date.UTC(date.getFullYear(), 0, 1 + +rng.value, 12)); };
	function hit(e) { var g = e.target.closest && e.target.closest(".se-g"); if (!g) return false; play(false); go(+g.dataset.t); return true; }
	pic.addEventListener("click", hit); pic.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && hit(e)) e.preventDefault(); });
	function ctx() { var c = window.MES_MOON_CTX; if (!c || !c.loc) return; var l = c.loc.lat != null ? c.loc.lat : c.loc.latitude; if (isFinite(+l)) lat = +l; tz = c.tz || tz; place = c.loc.name || c.loc.label || ""; }
	document.addEventListener("moon-data", function () { ctx(); if (follow) date = new Date(); paint(); });
	var w0 = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = pic.clientWidth; if (w && w !== w0) { w0 = w; draw(); } }).observe(pic); else window.addEventListener("resize", draw);
	ctx(); paint();
	window.MESSeasonEmbed = { go: go, set: function (la) { lat = la; paint(); } };
})();
