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
		TILT: TILT, S0: S0, H0: H0, D2R: D2R, R2D: R2D, DAY: DAY, PLACES: PLACES,
		wrap360: wrap360, wrap180: wrap180, days: days, sun: sun, decl: decl, ra: ra, gmst: gmst, subsolar: subsolar, eqTime: eqTime,
		halfDay: halfDay, dayLength: dayLength, noonAlt: noonAlt, altAz: altAz, sunPath: sunPath, insolation: insolation,
		perSquareMetre: perSquareMetre, spread: spread, circles: circles, seasonAt: seasonAt, dayOfYear: dayOfYear, yearLen: yearLen,
		yearSeries: yearSeries, fmtHours: fmtHours, fmtClock: fmtClock, fmtLat: fmtLat, toQuery: toQuery, fromQuery: fromQuery
	};
	if (typeof module !== "undefined" && module.exports) module.exports = M;
	root.MESSeason = M;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Space Shuttle Simulator: the Earth picture (drawn from Natural Earth land shapes, mes.fm/maps/data/countries-110m.json)
   used as the 3D globe's texture and as the flat ground-track map. window.SXMap. */
(function () {
	"use strict";
	if (typeof document === "undefined") return;
	var M = window.SXMap = {};
	var W = 4096, H = 2048, land = null, borders = null, tex = null, ready = null;

	function decode(topo) {
		var sc = topo.transform.scale, tr = topo.transform.translate;
		var arcs = topo.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; }); });
		function ring(ids) {
			var out = [];
			ids.forEach(function (i, k) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; out = out.concat(k ? a.slice(1) : a); });
			return out;
		}
		function polys(g) {
			if (g.type === "Polygon") return [g.arcs.map(ring)];
			if (g.type === "MultiPolygon") return g.arcs.map(function (p) { return p.map(ring); });
			return [];
		}
		var L = [], B = [];
		(topo.objects.land.geometries || [topo.objects.land]).forEach(function (g) { L = L.concat(polys(g)); });
		topo.objects.countries.geometries.forEach(function (g) { B = B.concat(polys(g)); });
		return { land: L, borders: B };
	}
	/* unwrap a ring's longitudes so it is continuous; a ring that goes all the way round (Antarctica) is closed along the pole */
	function unwrapRing(r) {
		var out = [], off = 0;
		for (var i = 0; i < r.length; i++) {
			if (i) { var d = r[i][0] - r[i - 1][0]; if (d > 180) off -= 360; else if (d < -180) off += 360; }
			out.push([r[i][0] + off, r[i][1]]);
		}
		var span = out[out.length - 1][0] - out[0][0];
		if (Math.abs(span) > 300) { var pole = out[0][1] < 0 ? -90 : 90; out.push([out[out.length - 1][0], pole], [out[0][0], pole]); }
		return out;
	}
	function pathRings(ctx, rings, w, h) {
		ctx.beginPath();
		[-360, 0, 360].forEach(function (shift) {
			rings.forEach(function (r) {
				var u = unwrapRing(r);
				u.forEach(function (p, i) { var x = (p[0] + shift + 180) / 360 * w, y = (90 - p[1]) / 180 * h; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
				ctx.closePath();
			});
		});
	}
	function paint(opts) {
		opts = opts || {};
		var c = document.createElement("canvas"); c.width = W; c.height = H;
		var g = c.getContext("2d");
		var oc = g.createLinearGradient(0, 0, 0, H);
		oc.addColorStop(0, "#1b3a5c"); oc.addColorStop(0.18, "#13426e"); oc.addColorStop(0.5, "#0f4c80"); oc.addColorStop(0.82, "#13426e"); oc.addColorStop(1, "#1b3a5c");
		g.fillStyle = oc; g.fillRect(0, 0, W, H);
		var lg = g.createLinearGradient(0, 0, 0, H);
		[[0, "#eef3f6"], [0.15, "#e2e9ee"], [0.2, "#5d7a52"], [0.27, "#4f7444"], [0.33, "#8a8a5a"], [0.4, "#b9a273"], [0.46, "#5f8a45"], [0.54, "#4b7d3a"], [0.6, "#a8946a"], [0.67, "#7c8a55"], [0.74, "#55764a"], [0.81, "#dfe6ea"], [1, "#f4f7f9"]].forEach(function (s) { lg.addColorStop(s[0], s[1]); });
		g.fillStyle = lg;
		land.forEach(function (poly) { pathRings(g, poly, W, H); g.fill("evenodd"); });
		if (opts.borders !== false) { g.strokeStyle = "rgba(20,30,20,0.22)"; g.lineWidth = 1.2; borders.forEach(function (poly) { pathRings(g, poly, W, H); g.stroke(); }); }
		g.strokeStyle = "rgba(230,245,255,0.28)"; g.lineWidth = 1.6;
		land.forEach(function (poly) { pathRings(g, poly, W, H); g.stroke(); });
		return c;
	}
	M.load = function () {
		if (ready) return ready;
		ready = fetch("/maps/data/countries-110m.json").then(function (r) { if (!r.ok) throw new Error("map " + r.status); return r.json(); })
			.then(function (t) { var d = decode(t); land = d.land; borders = d.borders; tex = paint(M.opts); return tex; })
			.catch(function () { var c = document.createElement("canvas"); c.width = 512; c.height = 256; var g = c.getContext("2d"); g.fillStyle = "#0f4c80"; g.fillRect(0, 0, 512, 256); tex = c; return c; });
		return ready;
	};
	M.texture = function () { return tex; };
	M.repaint = function (opts) { if (land) tex = paint(opts); return tex; };

	/* night shading: a small picture recomputed when the sun has moved */
	var night = null, nightKey = "";
	function nightCanvas(sunLat, sunLon) {
		var key = Math.round(sunLat * 4) + ":" + Math.round(sunLon * 4);
		if (night && key === nightKey) return night;
		nightKey = key; night = night || document.createElement("canvas"); night.width = 360; night.height = 180;
		var g = night.getContext("2d"), img = g.createImageData(360, 180), sl = Math.sin(sunLat), cl = Math.cos(sunLat);
		for (var y = 0; y < 180; y++) {
			var lat = (89.5 - y) * Math.PI / 180, s = Math.sin(lat), c = Math.cos(lat);
			for (var x = 0; x < 360; x++) {
				var lon = (x - 179.5) * Math.PI / 180, el = s * sl + c * cl * Math.cos(lon - sunLon);
				var a = el > 0.05 ? 0 : el < -0.1 ? 150 : (0.05 - el) / 0.15 * 150, k = (y * 360 + x) * 4;
				img.data[k] = 2; img.data[k + 1] = 6; img.data[k + 2] = 20; img.data[k + 3] = a;
			}
		}
		g.putImageData(img, 0, 0);
		return night;
	}
	function xy(lat, lon, w, h) { return [(lon * 180 / Math.PI + 180) / 360 * w, (90 - lat * 180 / Math.PI) / 180 * h]; }
	M.xy = xy;
	/* polyline of {lat, lon} (rad), broken where it crosses the date line */
	M.track = function (ctx, pts, w, h) {
		ctx.beginPath(); var prev = null;
		for (var i = 0; i < pts.length; i++) {
			var p = xy(pts[i].lat, pts[i].lon, w, h);
			if (!prev || Math.abs(p[0] - prev[0]) > w / 2) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
			prev = p;
		}
		ctx.stroke();
	};
	M.base = function (ctx, w, h, sun, grid) {
		if (tex) { ctx.imageSmoothingEnabled = true; ctx.drawImage(tex, 0, 0, w, h); } else { ctx.fillStyle = "#0f4c80"; ctx.fillRect(0, 0, w, h); }
		if (sun) ctx.drawImage(nightCanvas(sun.lat, sun.lon), 0, 0, w, h);
		if (grid === false) return;
		ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1; ctx.beginPath();
		for (var lo = -150; lo <= 150; lo += 30) { var x = (lo + 180) / 360 * w; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
		for (var la = -60; la <= 60; la += 30) { var y = (90 - la) / 180 * h; ctx.moveTo(0, y); ctx.lineTo(w, y); }
		ctx.stroke();
		ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
	};
})();

/* MES Solstice & Seasons: page script. Needs MESSeason (lib.js), Astronomy Engine (pre_js), SXMap (space-shuttle map.js, js_parts)
 * and three.js 0.170.0 through the page's import map. Scene units: Sun at the origin, orbit radius ORB, Earth radius 1 (not to scale).
 * Ecliptic (x toward the March equinox, z = north ecliptic pole) maps to three's (x, z, -y). */
(function () {
	"use strict";
	var S = window.MESSeason, AE = window.Astronomy, root = document.getElementById("so");
	if (!S || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var D2R = S.D2R, ORB = 11, KEY = "mes-solstice:v1";
	var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

	/* ---------- state ---------- */
	var st = { lat: 49.28, lon: -123.12, place: "Vancouver", tilt: S.TILT, cam: "over", speed: 86400, yw: "day",
		show: { ghosts: true, circles: true, axis: true, months: true, labels: true, pin: true, hud: true } };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { for (var k in sv) if (k !== "show") st[k] = sv[k]; if (sv.show) for (var k2 in sv.show) st.show[k2] = sv.show[k2]; } } catch (e) {}
	st.tilt = S.TILT;                      // the what-if tilt is not kept between visits (only in share links)
	var t = Date.now(), tod = null, playing = false;
	var q = S.fromQuery(location.search);
	if (q.lat != null) { st.lat = q.lat; st.place = ""; }
	if (q.lon != null) st.lon = q.lon;
	if (q.tilt != null) st.tilt = q.tilt;
	if (q.d) { var p = q.d.split("-"); t = new Date(+p[0], +p[1] - 1, +p[2], 12).getTime(); }
	if (location.search) try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

	function localMid(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
	function todOf(ms) { return Math.round((ms - localMid(ms)) / 60000); }
	function fmtDate(ms, o) { return new Date(ms).toLocaleDateString(undefined, o || { year: "numeric", month: "short", day: "numeric" }); }
	function fmtTime(ms) { return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
	function tzName() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } }
	/* the moment that sets the Earth's spin: at fast speeds the time of day stays where the slider is */
	function rotT() { return tod == null ? t : localMid(t) + tod * 60000; }
	function sunNow() { return S.sun(t); }
	function declNow() { return S.decl(sunNow().lon, st.tilt); }

	/* ---------- events from Astronomy Engine ---------- */
	var evCache = {};
	function eventsOf(y) {
		if (evCache[y]) return evCache[y];
		var out = [];
		try {
			var s = AE.Seasons(y);
			out.push({ k: "mar", name: "March equinox", short: "Mar equinox", t: s.mar_equinox.date.getTime(), lam: 0 });
			out.push({ k: "jun", name: "June solstice", short: "Jun solstice", t: s.jun_solstice.date.getTime(), lam: 90 });
			out.push({ k: "sep", name: "September equinox", short: "Sep equinox", t: s.sep_equinox.date.getTime(), lam: 180 });
			out.push({ k: "dec", name: "December solstice", short: "Dec solstice", t: s.dec_solstice.date.getTime(), lam: 270 });
			var a = AE.SearchPlanetApsis(AE.Body.Earth, new Date(Date.UTC(y, 0, 1)));
			for (var i = 0; i < 3 && a; i++) {
				if (a.time.date.getUTCFullYear() === y) out.push({ k: a.kind === 0 ? "peri" : "aph", name: a.kind === 0 ? "Perihelion (closest to the Sun)" : "Aphelion (farthest from the Sun)", short: a.kind === 0 ? "Perihelion" : "Aphelion", t: a.time.date.getTime(), au: a.dist_au });
				a = AE.NextPlanetApsis(AE.Body.Earth, a);
			}
		} catch (e) {}
		out.sort(function (x, y2) { return x.t - y2.t; });
		return (evCache[y] = out);
	}
	var NOTE = {
		mar: "Sun overhead at the equator. Spring starts in the north, autumn in the south.",
		jun: "Sun overhead at the Tropic of Cancer. Longest day in the north, shortest in the south.",
		sep: "Sun overhead at the equator again. Autumn in the north, spring in the south.",
		dec: "Sun overhead at the Tropic of Capricorn. Shortest day in the north, longest in the south.",
		peri: "Closest to the Sun, in the northern winter: distance is not what makes seasons.",
		aph: "Farthest from the Sun, in the northern summer."
	};
	function untilText(ms) {
		var d = (ms - Date.now()) / 86400000;
		if (Math.abs(d) < 1) { var h = Math.round(Math.abs(d) * 24); return d > 0 ? "in " + h + " h" : h + " h ago"; }
		var n = Math.round(Math.abs(d)); return d > 0 ? "in " + n + " day" + (n === 1 ? "" : "s") : n + " day" + (n === 1 ? "" : "s") + " ago";
	}

	/* ---------- 3D ---------- */
	var THREE = null, V = null;
	function imp(u) { return new Function("u", "return import(u)")(u); }
	function makeView(T, OrbitControls) {
		var stage = $("so-3d"), v = {};
		var renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = T.SRGBColorSpace;
		var cv = renderer.domElement; cv.className = "so-canvas"; cv.tabIndex = 0;
		cv.setAttribute("aria-label", "3D view: the Sun in the middle and the Earth on its orbit, with its tilted axis. Drag to turn, wheel or pinch to zoom.");
		stage.insertBefore(cv, stage.firstChild);
		var scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 16 / 9, 0.05, 3000);
		var controls = new OrbitControls(camera, cv); controls.enableDamping = true; controls.dampingFactor = 0.1; controls.minDistance = 2; controls.maxDistance = 120;
		v.renderer = renderer; v.scene = scene; v.camera = camera; v.controls = controls; v.canvas = cv;
		/* stars */
		var sg = new T.BufferGeometry(), sp = [], seed = 3;
		function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
		for (var i = 0; i < 2200; i++) { var u = rnd() * 2 - 1, th = rnd() * 6.2832, rr = Math.sqrt(1 - u * u); sp.push(rr * Math.cos(th) * 900, u * 900, rr * Math.sin(th) * 900); }
		sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3));
		scene.add(new T.Points(sg, new T.PointsMaterial({ color: 0xc8d4ff, size: 1.5, sizeAttenuation: false })));
		/* sun */
		scene.add(new T.Mesh(new T.SphereGeometry(1.7, 48, 32), new T.MeshBasicMaterial({ color: 0xffd34d })));
		var gc = document.createElement("canvas"); gc.width = gc.height = 128; var gg = gc.getContext("2d"), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
		gr.addColorStop(0, "rgba(255,240,190,1)"); gr.addColorStop(0.25, "rgba(255,210,110,0.55)"); gr.addColorStop(1, "rgba(255,180,60,0)"); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128);
		var glow = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(gc), blending: T.AdditiveBlending, depthWrite: false })); glow.scale.set(9, 9, 1); scene.add(glow);
		scene.add(new T.PointLight(0xffffff, 3.2, 0, 0)); scene.add(new T.AmbientLight(0x6070a0, 0.22));
		/* orbit + arrows */
		var orbit = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x8fa6d8, transparent: true, opacity: 0.55 })); scene.add(orbit); v.orbit = orbit;
		v.arrows = new T.Group(); scene.add(v.arrows);
		var earthMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 12, specular: 0x222833 });
		var ghostMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 6 });
		v.earthMat = earthMat; v.ghostMat = ghostMat;
		/* an Earth = group(position) > tilt(rotation.x = -tilt) > spin(rotation.y = sidereal angle) > globe */
		function earthBody(r, mat, extras) {
			var g = new T.Group(), tilt = new T.Group(), spin = new T.Group();
			g.add(tilt); tilt.add(spin); spin.add(new T.Mesh(new T.SphereGeometry(r, extras ? 96 : 48, extras ? 64 : 32), mat));
			var axis = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, -1.75 * r, 0), new T.Vector3(0, 1.75 * r, 0)]), new T.LineBasicMaterial({ color: 0xffffff }));
			tilt.add(axis);
			var cap = new T.Mesh(new T.ConeGeometry(0.06 * r, 0.2 * r, 12), new T.MeshBasicMaterial({ color: 0xff5a4f })); cap.position.y = 1.85 * r; tilt.add(cap);
			return { g: g, tilt: tilt, spin: spin, axis: axis, cap: cap, r: r };
		}
		var E = earthBody(1, earthMat, true); scene.add(E.g); v.E = E;
		/* straight up out of the orbit + the angle arc, on the main Earth */
		v.upLine = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, -1.6, 0), new T.Vector3(0, 1.6, 0)]), new T.LineDashedMaterial({ color: 0xfff1a8, dashSize: 0.12, gapSize: 0.09 }));
		v.upLine.computeLineDistances(); E.g.add(v.upLine);
		v.arc = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xfff1a8 })); E.g.add(v.arc);
		v.circles = new T.Group(); E.tilt.add(v.circles);
		/* subsolar point + your place */
		v.sunDot = new T.Mesh(new T.SphereGeometry(0.05, 12, 8), new T.MeshBasicMaterial({ color: 0xfff08a })); scene.add(v.sunDot);
		v.pin = new T.Group(); E.spin.add(v.pin);
		var pinHead = new T.Mesh(new T.SphereGeometry(0.04, 12, 8), new T.MeshBasicMaterial({ color: 0xff3b30 })); pinHead.position.y = 0.14; v.pin.add(pinHead);
		v.pin.add(new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.14, 6).translate(0, 0.07, 0), new T.MeshBasicMaterial({ color: 0xff3b30 })));
		/* the four season Earths */
		v.ghosts = [0, 90, 180, 270].map(function (lam) { var b = earthBody(0.55, ghostMat, false); b.lam = lam; scene.add(b.g); return b; });
		/* month ticks */
		v.months = new T.Group(); scene.add(v.months);
		function onResize() {
			var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
			renderer.setSize(w, h, false); cv.style.width = w + "px"; cv.style.height = h + "px"; camera.aspect = w / h; camera.updateProjectionMatrix(); v.dirty = true;
		}
		v.onResize = onResize;
		if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage); else window.addEventListener("resize", onResize);
		controls.addEventListener("change", function () { v.dirty = true; });
		onResize();
		return v;
	}
	function three(x, y, z) { return new THREE.Vector3(x, z, -y); }       // ecliptic -> three
	function earthPosAt(lam, r) { var a = lam * D2R; return three(-ORB * r * Math.cos(a), -ORB * r * Math.sin(a), 0); }
	function buildYearThings(year) {
		var pts = [];
		for (var i = 0; i <= 366; i += 2) { var s = S.sun(Date.UTC(year, 0, 1 + i, 12)); pts.push(earthPosAt(s.lon, s.r)); }
		V.orbit.geometry.dispose(); V.orbit.geometry = new THREE.BufferGeometry().setFromPoints(pts);
		while (V.months.children.length) V.months.remove(V.months.children[0]);
		V.monthPos = [];
		for (var m = 0; m < 12; m++) {
			var s2 = S.sun(Date.UTC(year, m, 1, 12)), p0 = earthPosAt(s2.lon, s2.r);
			var tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p0.clone().multiplyScalar(0.985), p0.clone().multiplyScalar(1.03)]), new THREE.LineBasicMaterial({ color: 0x8fa6d8 }));
			V.months.add(tick); V.monthPos.push(p0.clone().multiplyScalar(1.09));
		}
		while (V.arrows.children.length) V.arrows.remove(V.arrows.children[0]);
		[45, 135, 225, 315].forEach(function (lam) {
			var p0 = earthPosAt(lam, 1), p1 = earthPosAt(lam + 1, 1), dir = p1.clone().sub(p0).normalize();
			var cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 16), new THREE.MeshBasicMaterial({ color: 0xd9363e }));
			cone.position.copy(p0); cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); V.arrows.add(cone);
		});
	}
	function buildTilt() {
		var e = st.tilt * D2R;
		[V.E].concat(V.ghosts).forEach(function (b) { b.tilt.rotation.x = -e; });
		while (V.circles.children.length) V.circles.remove(V.circles.children[0]);
		var c = S.circles(st.tilt);
		[[0, 0xffffff, false], [c.tropicN, 0xffa94d, true], [c.tropicS, 0xffa94d, true], [c.arctic, 0x74c0fc, true], [c.antarctic, 0x74c0fc, true]].forEach(function (L) {
			if (Math.abs(L[0]) > 89.9 && L[0] !== 0) return;
			var pts = [], y = Math.sin(L[0] * D2R) * 1.006, r = Math.cos(L[0] * D2R) * 1.006;
			for (var i = 0; i <= 96; i++) { var a = i / 96 * Math.PI * 2; pts.push(new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a))); }
			var g = new THREE.BufferGeometry().setFromPoints(pts);
			var ln = new THREE.Line(g, L[2] ? new THREE.LineDashedMaterial({ color: L[1], dashSize: 0.06, gapSize: 0.04 }) : new THREE.LineBasicMaterial({ color: L[1] }));
			if (L[2]) ln.computeLineDistances(); V.circles.add(ln);
		});
		var ap = [];
		for (var i = 0; i <= 24; i++) { var a = e * i / 24; ap.push(new THREE.Vector3(0, Math.cos(a) * 1.4, -Math.sin(a) * 1.4)); }
		V.arc.geometry.dispose(); V.arc.geometry = new THREE.BufferGeometry().setFromPoints(ap);
		V.dirty = true;
	}
	function placePin() {
		var la = st.lat * D2R, lo = st.lon * D2R;
		V.pin.position.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
		V.pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V.pin.position.clone().normalize());
		V.dirty = true;
	}
	var camAngleLast = null;
	function setCam(c, keep) {
		st.cam = c; save();
		[].forEach.call($("so-cam").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-c") === c ? "true" : "false"); });
		if (!V) return;
		var ep = V.E.g.position, cam = V.camera, ct = V.controls, k = Math.max(1, 1.5 / (cam.aspect || 1.6));
		if (c === "over") { ct.target.set(0, 0, 0); cam.position.set(4 * k, 13.5 * k, 28 * k); }
		else if (c === "top") { ct.target.set(0, 0, 0); cam.position.set(0, 34 * k, 0.01); }
		else if (c === "sun") { ct.target.copy(ep); cam.position.copy(ep).add(ep.clone().normalize().multiplyScalar(-4.6)).add(new THREE.Vector3(0, 0.9, 0)); }
		else { ct.target.copy(ep); var tan = new THREE.Vector3(-ep.z, 0, ep.x).normalize(); cam.position.copy(ep).add(tan.multiplyScalar(6)).add(ep.clone().normalize().multiplyScalar(-3)).add(new THREE.Vector3(0, 2.6, 0)); }
		camAngleLast = Math.atan2(ep.z, ep.x); ct.update(); V.dirty = true;
	}
	var lastFrame = { key: "" };
	function updateScene() {
		if (!V) return;
		var s = sunNow(), ep = earthPosAt(s.lon, s.r);
		V.E.g.position.copy(ep);
		V.E.spin.rotation.y = S.gmst(rotT()) * D2R;
		/* follow modes: carry the camera round with the Earth */
		var ang = Math.atan2(ep.z, ep.x);
		if (st.cam === "sun" || st.cam === "earth") {
			var off = V.camera.position.clone().sub(V.controls.target);
			if (camAngleLast != null) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -(ang - camAngleLast));
			V.controls.target.copy(ep); V.camera.position.copy(ep).add(off);
		}
		camAngleLast = ang;
		V.ghosts.forEach(function (b) { b.g.position.copy(earthPosAt(b.lam, 1)); b.near = Math.abs(S.wrap180(s.lon - b.lam)) < 9; b.g.visible = st.show.ghosts && !b.near; b.axis.visible = b.cap.visible = st.show.axis; });
		var toSun = ep.clone().negate().normalize();
		V.sunDot.position.copy(ep).add(toSun.multiplyScalar(1.03));
		V.circles.visible = st.show.circles; V.E.axis.visible = V.E.cap.visible = V.upLine.visible = V.arc.visible = st.show.axis;
		V.months.visible = st.show.months; V.pin.visible = st.show.pin;
		V.dirty = true;
	}
	/* HTML labels projected onto the canvas */
	var labs = {};
	function lab(id, html, cls) {
		var el = labs[id];
		if (!el) { el = labs[id] = document.createElement("div"); el.className = "so-lab " + (cls || ""); $("so-labs").appendChild(el); }
		if (el.__h !== html) { el.innerHTML = html; el.__h = html; }
		return el;
	}
	function placeLab(el, p3, dx, dy) {
		var p = p3.clone().project(V.camera), w = V.canvas.clientWidth, h = V.canvas.clientHeight;
		if (p.z > 1 || p.x < -1.2 || p.x > 1.2 || p.y < -1.2 || p.y > 1.2) { el.style.display = "none"; return; }
		el.style.display = ""; el.style.transform = "translate(" + Math.round((p.x + 1) / 2 * w + (dx || 0)) + "px," + Math.round((1 - p.y) / 2 * h + (dy || 0)) + "px)";
	}
	function updateLabels() {
		var on = st.show.labels;
		$("so-labs").style.display = on ? "" : "none";
		if (!on) return;
		var y = new Date(t).getFullYear(), ev = eventsOf(y), byK = {}; ev.forEach(function (e) { byK[e.k] = e; });
		var south = { 0: "N: spring · S: autumn", 90: "N: summer · S: winter", 180: "N: autumn · S: spring", 270: "N: winter · S: summer" };
		var names = { 0: "mar", 90: "jun", 180: "sep", 270: "dec" };
		V.ghosts.forEach(function (b) {
			var e = byK[names[b.lam]], el = lab("g" + b.lam, "<b>" + (e ? esc(e.short) : "") + "</b><span>" + (e ? esc(fmtDate(e.t, { month: "short", day: "numeric" })) : "") + "</span><span>" + south[b.lam] + "</span>", "so-lab--g");
			if (!st.show.ghosts) { el.style.display = "none"; return; }
			if (b.near) { placeLab(el, V.E.g.position.clone().add(new THREE.Vector3(0, -2.1, 0))); return; }
			placeLab(el, b.g.position.clone().add(new THREE.Vector3(0, -1.25, 0)), 0, 0);
		});
		placeLab(lab("sun", "Sun", "so-lab--sun"), new THREE.Vector3(0, -2.4, 0));
		placeLab(lab("earth", "Earth", "so-lab--e"), V.E.g.position.clone().add(new THREE.Vector3(0, 2.55, 0)), 0, -6);
		var tl = lab("tilt", st.tilt.toFixed(st.tilt % 1 ? 1 : 0) + "°", "so-lab--t");
		if (st.show.axis) { var e2 = st.tilt * D2R / 2, lp = new THREE.Vector3(0.25, Math.cos(e2) * 1.2, -Math.sin(e2) * 1.2); placeLab(tl, V.E.g.position.clone().add(lp), 22, 0); } else tl.style.display = "none";
		(V.monthPos || []).forEach(function (p, i) { var el = lab("m" + i, MONTHS[i], "so-lab--m"); if (st.show.months) placeLab(el, p); else el.style.display = "none"; });
	}

	/* ---------- the readouts ---------- */
	function hud() {
		var el = $("so-hud"); el.hidden = !st.show.hud; if (!st.show.hud) return;
		var s = sunNow(), d = declNow(), c = S.circles(st.tilt), north = S.seasonAt(s.lon), southS = S.seasonAt(s.lon, true);
		var where = Math.abs(d) < 0.3 ? "the equator" : S.fmtLat(d);
		if (Math.abs(Math.abs(d) - st.tilt) < 0.25 && st.tilt > 0.5) where += d > 0 ? " (Tropic of Cancer)" : " (Tropic of Capricorn)";
		var what = Math.abs(st.tilt - S.TILT) > 0.01 ? '<div class="so-hud-w">What if: tilt ' + st.tilt + "° (Earth's is 23.44°)</div>" : "";
		el.innerHTML = what + "<b>" + esc(fmtDate(t, { weekday: "short", year: "numeric", month: "short", day: "numeric" })) + " · " + esc(fmtTime(rotT())) + "</b>" +
			"<div>☀ Sun straight overhead at <b>" + where + "</b></div>" +
			"<div>North: <b>" + north + "</b> · South: <b>" + southS + "</b></div>" +
			"<div>Distance: " + s.r.toFixed(4) + " AU (" + (s.r * 149.598).toFixed(2) + " million km)</div>" +
			(st.tilt > 0.5 ? '<div class="so-hud-k"><i class="so-k so-k--t"></i>Tropics ±' + c.tropicN.toFixed(1) + "° <i class=\"so-k so-k--a\"></i>Polar circles ±" + c.arctic.toFixed(1) + "°</div>" : "");
	}
	function stat(l, v, s, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + s + "</div></div>"; }
	function here() {
		var s = sunNow(), d = declNow(), lat = st.lat;
		var dl = S.dayLength(lat, d), H = S.halfDay(lat, d), eq = S.eqTime(t), noonMin = 720 - eq;
		var na = S.noonAlt(lat, d), ins = S.insolation(lat, d, s.r);
		var dd = new Date(t), base = Date.UTC(dd.getFullYear(), dd.getMonth(), dd.getDate()), noonUTC = base + (720 - eq - st.lon * 4) * 60000;
		var ok = H > 0 && H < 180, rise = ok ? fmtTime(noonUTC - H * 240000) : "-", set = ok ? fmtTime(noonUTC + H * 240000) : "-";
		var srise = ok ? S.fmtClock(720 - H * 4) : "-", sset = ok ? S.fmtClock(720 + H * 4) : "-";
		var dJ = S.decl(90, st.tilt), dD = -dJ, longest = Math.max(S.dayLength(lat, dJ), S.dayLength(lat, dD)), shortest = Math.min(S.dayLength(lat, dJ), S.dayLength(lat, dD));
		$("so-tiles").className = "tu-stats so-tiles";
		$("so-tiles").innerHTML =
			stat("Day length", S.fmtHours(dl), "Longest " + S.fmtHours(longest).replace(/ \(.*/, "") + " · shortest " + S.fmtHours(shortest).replace(/ \(.*/, ""), "tu-stat--hero") +
			stat("Sunrise / sunset", ok ? rise + " – " + set : (H >= 180 ? "Up all day" : "Down all day"), ok ? "In your time zone (" + esc(tzName()) + "). Sun highest at " + esc(fmtTime(noonUTC)) + "; sundial time " + srise + " – " + sset : "No sunrise or sunset today") +
			stat("Noon sun height", (na > 0 ? na.toFixed(1) + "°" : "below the horizon"), na > 0 ? "A 1 m² beam spreads over " + S.spread(na).toFixed(2) + " m² of flat ground" : "Polar night: the sun stays down all day") +
			stat("Sunshine per m²", Math.round(ins) + " W/m²", "Daily average at the top of the air (" + (ins * 0.024).toFixed(1) + " kWh/m² a day)") +
			stat("Season here", S.seasonAt(s.lon, lat < 0), lat >= 0 ? "Northern half of the Earth" : "Southern half of the Earth");
		var note = "";
		if (Math.abs(lat) >= 90 - st.tilt - 0.83 && st.tilt > 0) note = "You are inside the polar circle: midnight sun around midsummer, polar night around midwinter.";
		else if (Math.abs(lat) <= st.tilt) note = "You are in the tropics: the sun is straight overhead at noon twice a year.";
		$("so-herenote").textContent = note;
	}

	/* ---------- SVG charts ---------- */
	function svg(w, h, body, label) { return '<svg viewBox="0 0 ' + w + " " + h + '" class="so-svg" role="img" aria-label="' + esc(label) + '">' + body + "</svg>"; }
	function sky() {
		var W = chartW("so-sky"), H = W < 600 ? 260 : 300, L = 44, R = 12, T = 14, B = 34, lat = st.lat, south = lat < 0;
		var centre = south ? 0 : 180;
		function X(az) { var a = ((az - centre + 180) % 360 + 360) % 360; return L + a / 360 * (W - L - R); }
		function Y(alt) { return T + (90 - alt) / 110 * (H - T - B); }
		var g = "";
		for (var a = -20; a <= 90; a += 10) g += '<line class="so-gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(a) + '" y2="' + Y(a) + '"/><text class="so-ax" x="' + (L - 6) + '" y="' + (Y(a) + 4) + '" text-anchor="end">' + a + "°</text>";
		g += '<rect class="so-ground" x="' + L + '" y="' + Y(0) + '" width="' + (W - L - R) + '" height="' + (Y(-20) - Y(0)) + '"/><line class="so-hor" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
		["N", "NE", "E", "SE", "S", "SW", "W", "NW"].forEach(function (n, i) { var x = X(i * 45); g += '<text class="so-ax" x="' + x + '" y="' + (H - 12) + '" text-anchor="middle">' + n + "</text>"; });
		function path(d, cls) {
			var pts = S.sunPath(lat, d, 5), out = "", prev = null;
			pts.forEach(function (p) { var x = X(p.az), y = Y(Math.max(p.alt, -22)); out += (prev == null || Math.abs(x - prev) > (W - L) / 2 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1); prev = x; });
			return '<path class="' + cls + '" d="' + out + '"/>';
		}
		var dJ = S.decl(90, st.tilt);
		g += path(dJ, "so-ref") + path(0, "so-ref so-ref--eq") + path(-dJ, "so-ref");
		var d = declNow(); g += path(d, "so-today");
		var p = S.altAz(lat, d, hourAngle());
		g += '<circle class="so-sundot" cx="' + X(p.az) + '" cy="' + Y(Math.max(p.alt, -20)) + '" r="7"/>';
		var na = S.noonAlt(lat, d);
		g += '<text class="so-lbl" x="' + (L + 8) + '" y="' + (T + 14) + '">Now: ' + (p.alt > 0 ? "sun " + p.alt.toFixed(1) + "° up, toward " + compass(p.az) : "sun below the horizon (" + p.alt.toFixed(1) + "°)") + "</text>";
		if (W >= 600) g += '<text class="so-lbl so-lbl--s" x="' + (W - R - 6) + '" y="' + (T + 14) + '" text-anchor="end">Dashed: solstices (top / bottom) and equinoxes · noon height today ' + (na > 0 ? na.toFixed(1) : "0") + "°</text>";
		$("so-sky").innerHTML = svg(W, H, g, "Chart of the sun's height through the day at your place");
	}
	/* sun's hour angle (deg) at your place now: apparent solar time minus noon */
	function hourAngle() { var r = rotT(), um = ((r % S.DAY) + S.DAY) % S.DAY / 60000; return S.wrap180((um + st.lon * 4 + S.eqTime(r) - 720) / 4); }
	function chartW(id) { var w = $(id).clientWidth || 720; return Math.max(340, Math.min(760, Math.round(w))); }
	function compass(az) { return ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(az / 45) % 8]; }
	function yearChart() {
		var W = chartW("so-year-ch"), H = W < 600 ? 230 : 260, L = 50, R = 14, T = 12, B = 30, y = new Date(t).getFullYear(), n = S.yearLen(y), lat = st.lat, w = st.yw;
		var series = S.yearSeries(y, function (dt) {
			var s = S.sun(dt), d = S.decl(s.lon, st.tilt);
			return w === "day" ? S.dayLength(lat, d) : w === "sun" ? S.insolation(lat, d, s.r) : w === "noon" ? S.noonAlt(lat, d) : s.r;
		}, 2);
		var lo, hi, unit, fmt;
		if (w === "day") { lo = 0; hi = 24; unit = "h"; fmt = function (v) { return v + " h"; }; }
		else if (w === "noon") { lo = Math.min(0, Math.floor(Math.min.apply(null, series) / 10) * 10); hi = 90; fmt = function (v) { return v + "°"; }; }
		else if (w === "sun") { lo = 0; hi = Math.max(600, Math.ceil(Math.max.apply(null, series) / 100) * 100); fmt = function (v) { return v; }; }
		else { lo = 0.98; hi = 1.02; fmt = function (v) { return v.toFixed(3); }; }
		function X(i) { return L + i / (n - 1) * (W - L - R); }
		function Y(v) { return T + (hi - v) / (hi - lo) * (H - T - B); }
		var g = "", step = w === "dist" ? 0.01 : w === "day" ? 4 : w === "noon" ? 15 : 100;
		for (var v = lo; v <= hi + 1e-9; v += step) g += '<line class="so-gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="so-ax" x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fmt(+v.toFixed(3)) + "</text>";
		for (var m = 0; m < 12; m++) { var dd = (Date.UTC(y, m, 1) - Date.UTC(y, 0, 1)) / 86400000; g += (W < 560 && m % 2 ? "" : '<text class="so-ax" x="' + (X(dd) + 12) + '" y="' + (H - 10) + '">' + MONTHS[m] + "</text>") + "<line class=\"so-gl so-gl--v\" x1=\"" + X(dd) + '" x2="' + X(dd) + '" y1="' + T + '" y2="' + (H - B) + '"/>'; }
		eventsOf(y).forEach(function (e) {
			var dd = (e.t - Date.UTC(y, 0, 1)) / 86400000;
			g += '<line class="so-evl so-evl--' + e.k + '" x1="' + X(dd) + '" x2="' + X(dd) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
		});
		if (w === "day") g += '<line class="so-ref so-ref--eq" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(12) + '" y2="' + Y(12) + '"/>';
		var d = "";
		series.forEach(function (v, i) { d += (i ? "L" : "M") + X(i * 2).toFixed(1) + " " + Y(Math.max(lo, Math.min(hi, v))).toFixed(1); });
		g += '<path class="so-today" d="' + d + '"/>';
		var di = (t - Date.UTC(y, 0, 1)) / 86400000, s = sunNow(), dc = declNow();
		var cur = w === "day" ? S.dayLength(lat, dc) : w === "sun" ? S.insolation(lat, dc, s.r) : w === "noon" ? S.noonAlt(lat, dc) : s.r;
		g += '<line class="so-cur" x1="' + X(di) + '" x2="' + X(di) + '" y1="' + T + '" y2="' + (H - B) + '"/><circle class="so-sundot" cx="' + X(di) + '" cy="' + Y(Math.max(lo, Math.min(hi, cur))) + '" r="6"/>';
		$("so-year-ch").innerHTML = svg(W, H, g, "Chart over the year at your place");
		$("so-year-ch").querySelector("svg").__map = { X0: L, X1: W - R, n: n, y: y, W: W };
		var notes = {
			day: "Day length at " + S.fmtLat(lat) + ". Coloured lines: solstices (orange), equinoxes (green), perihelion (red) and aphelion (blue). Dashed: 12 hours.",
			sun: "Daily average sunshine on 1 m² of flat ground at the top of the air. It already includes the changing distance to the Sun, yet it still peaks in your summer: the tilt wins.",
			noon: "How high the sun gets at noon. Between the tropics it passes straight overhead (90°) twice a year.",
			dist: "Earth's distance from the Sun in AU (1 AU = 149.6 million km). Closest in early January, farthest in early July: the same for both halves of the Earth, so it cannot be what makes the seasons."
		};
		$("so-yearnote").textContent = notes[w];
	}
	function beam() {
		var lat = st.lat, s = sunNow(), d = declNow(), alt = S.noonAlt(lat, d), dJ = S.decl(90, st.tilt);
		var W = 420, H = 230, gx = 60, gy = 190, g = "";
		g += '<rect class="so-ground" x="0" y="' + gy + '" width="' + W + '" height="' + (H - gy) + '"/><line class="so-hor" x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '"/>';
		if (alt > 0.5) {
			var a = alt * D2R, bw = 70, len = bw / Math.sin(a), cx = 200, x0 = cx - len / 2, x1 = cx + len / 2;
			var dx = Math.cos(a), dy = -Math.sin(a), far = 260;
			/* beam edges come down toward the sun's side (sun to the left, "up and to the left") */
			var ux = -dx, uy = dy;
			g += '<polygon class="so-beam" points="' + x0 + "," + gy + " " + x1 + "," + gy + " " + (x1 + ux * far) + "," + (gy + uy * far) + " " + (x0 + ux * far) + "," + (gy + uy * far) + '"/>';
			for (var i = 1; i < 4; i++) { var xx = x0 + (x1 - x0) * i / 4; g += '<line class="so-ray" x1="' + (xx + ux * far) + '" y1="' + (gy + uy * far) + '" x2="' + xx + '" y2="' + gy + '"/>'; }
			g += '<line class="so-spread" x1="' + x0 + '" x2="' + x1 + '" y1="' + (gy + 12) + '" y2="' + (gy + 12) + '"/><text class="so-lbl" x="' + cx + '" y="' + (gy + 30) + '" text-anchor="middle">' + S.spread(alt).toFixed(2) + " m of ground per 1 m of beam</text>";
			g += '<text class="so-lbl" x="10" y="20">Noon sun ' + alt.toFixed(1) + "° up</text>";
		} else g += '<text class="so-lbl" x="' + (W / 2) + '" y="' + (gy - 80) + '" text-anchor="middle">The sun stays below the horizon at noon today</text>';
		$("so-beam").innerHTML = svg(W, H, g, "A beam of sunlight hitting the ground at the noon angle");
		var aJ = S.noonAlt(Math.abs(lat), Math.abs(dJ)), aD = S.noonAlt(Math.abs(lat), -Math.abs(dJ));
		var rJ = lat >= 0 ? 1.0167 : 0.9833, rD = lat >= 0 ? 0.9833 : 1.0167;
		var iJ = S.insolation(Math.abs(lat), Math.abs(dJ), rJ), iD = S.insolation(Math.abs(lat), -Math.abs(dJ), rD);
		$("so-lightout").innerHTML = '<table class="so-tab"><thead><tr><th></th><th>Midsummer</th><th>Midwinter</th></tr></thead><tbody>' +
			"<tr><td>Noon sun height</td><td>" + (aJ > 0 ? aJ.toFixed(1) + "°" : "down") + "</td><td>" + (aD > 0 ? aD.toFixed(1) + "°" : "down") + "</td></tr>" +
			"<tr><td>Noon light on 1 m²</td><td>" + Math.round(S.perSquareMetre(aJ, rJ)) + " W</td><td>" + Math.round(S.perSquareMetre(aD, rD)) + " W</td></tr>" +
			"<tr><td>Day length</td><td>" + S.fmtHours(S.dayLength(Math.abs(lat), Math.abs(dJ))).replace(/ \(.*/, "") + "</td><td>" + S.fmtHours(S.dayLength(Math.abs(lat), -Math.abs(dJ))).replace(/ \(.*/, "") + "</td></tr>" +
			"<tr><td>Daily sunshine</td><td>" + Math.round(iJ) + " W/m²</td><td>" + Math.round(iD) + " W/m²</td></tr>" +
			"<tr><td>Distance to the Sun</td><td>" + rJ.toFixed(4) + " AU</td><td>" + rD.toFixed(4) + " AU</td></tr></tbody></table>" +
			'<p class="tu-note">At ' + S.fmtLat(lat) + ", midsummer gives " + (iD > 1 ? (iJ / iD).toFixed(1) + " times" : "far more than") + " the daily sunshine of midwinter. The changing distance alone would change it by only about 7%, and it works the wrong way round for the north (closest in January). Light top of the air, at the tilt chosen above.</p>";
	}
	function tiltOut() {
		var e = st.tilt, c = S.circles(e), lat = st.lat;
		$("so-tiltv").textContent = e.toFixed(e % 1 ? 2 : 0) + "°";
		$("so-tilt").value = e;
		var dJ = S.decl(90, e), L1 = S.dayLength(lat, dJ), L2 = S.dayLength(lat, -dJ);
		var txt = e < 0.5 ? "No tilt: the sun is always over the equator, every day is about 12 hours long everywhere, and there are no seasons. The poles always see the sun skimming the horizon." :
			e > 80 ? "The axis lies almost in the orbit (Uranus is tilted about 98°). Each pole gets months of sun straight overhead, then months of darkness: the whole planet is a polar region and the tropics cover it all." :
			e > 45 ? "The tropics and polar circles cross: most places get both a sun straight overhead and a polar night in the same year. Seasons would be fierce." :
			"Tropics at ±" + c.tropicN.toFixed(1) + "°, polar circles at ±" + c.arctic.toFixed(1) + "°.";
		$("so-tiltout").innerHTML = "<p>" + txt + "</p><p>At " + S.fmtLat(lat) + ": longest day " + S.fmtHours(Math.max(L1, L2)) + ", shortest " + S.fmtHours(Math.min(L1, L2)) + ".</p>" +
			(Math.abs(e - S.TILT) > 0.01 ? '<p class="tu-note">The 3D view, the sky path and the charts now use this tilt. Solstice times stay Earth\'s real ones.</p>' : "");
		[].forEach.call($("so-tchips").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", Math.abs(+b.getAttribute("data-t") - e) < 0.01 ? "true" : "false"); });
	}
	function eventsCard() {
		var y = +$("so-year").value, ev = eventsOf(y), now = Date.now(), next = null;
		ev.forEach(function (e) { if (!next && e.t > now) next = e; });
		$("so-events").innerHTML = ev.map(function (e) {
			return '<button type="button" class="so-ev so-ev--' + e.k + (e === next ? " is-next" : "") + '" data-t="' + e.t + '"><span class="so-evn">' + esc(e.name) + (e === next ? ' <i>next</i>' : "") + '</span><span class="so-evt">' + esc(fmtDate(e.t, { weekday: "short", month: "long", day: "numeric" })) + ", " + esc(fmtTime(e.t)) + '</span><span class="so-evu">' + untilText(e.t) + (e.au ? " · " + e.au.toFixed(4) + " AU" : "") + '</span><span class="so-evd">' + NOTE[e.k] + "</span></button>";
		}).join("") || '<p class="tu-note">Astronomy Engine did not load.</p>';
		var cy = new Date(t).getFullYear();
		$("so-jump").innerHTML = eventsOf(cy).filter(function (e) { return e.lam != null; }).map(function (e) { return '<button type="button" class="so-chip so-ev--' + e.k + '" data-t="' + e.t + '" title="' + esc(e.name + ", " + fmtDate(e.t)) + '">' + esc(e.short) + "</button>"; }).join("");
	}

	/* ---------- wiring ---------- */
	var lastCards = 0, lastCardKey = "";
	function syncInputs() {
		var y = new Date(t).getFullYear(), n = S.yearLen(y);
		var di = Math.floor((localMid(t) - new Date(y, 0, 1).getTime()) / 86400000 + 0.5);
		$("so-day").max = n - 1; $("so-day").value = di;
		$("so-dayv").textContent = fmtDate(t, { month: "short", day: "numeric" });
		var tm = todOf(rotT()); $("so-tod").value = tm; $("so-todv").textContent = fmtTime(rotT());
		var dv = new Date(t), ds = dv.getFullYear() + "-" + ("0" + (dv.getMonth() + 1)).slice(-2) + "-" + ("0" + dv.getDate()).slice(-2);
		if (document.activeElement !== $("so-date")) $("so-date").value = ds;
		if (+$("so-year").value !== y && document.activeElement !== $("so-year")) { ensureYearOpt(y); $("so-year").value = y; }
	}
	function ensureYearOpt(y) { if (!$("so-year").querySelector('option[value="' + y + '"]')) { var o = document.createElement("option"); o.value = o.textContent = y; $("so-year").appendChild(o); } }
	function refresh(force) {
		syncInputs(); updateScene(); hud();
		var now = performance.now(), key = Math.floor(t / 3600000) + "|" + st.lat + "|" + st.lon + "|" + st.tilt + "|" + st.yw + "|" + (todOf(rotT()) / 10 | 0);
		if (force || (key !== lastCardKey && now - lastCards > 180)) {
			lastCards = now; lastCardKey = key;
			here(); sky(); yearChart(); beam(); tiltOut();
			var y = new Date(t).getFullYear(); if (!V || V.year !== y) { if (V) { buildYearThings(y); V.year = y; } eventsCard(); }
		}
	}
	function setT(ms, keepTod) { t = ms; if (!keepTod) tod = null; refresh(true); }

	$("so-play").addEventListener("click", function () { playing = !playing; $("so-play").textContent = playing ? "❚❚" : "▶"; $("so-play").setAttribute("aria-label", playing ? "Pause" : "Play"); if (playing) { tod = st.speed >= 86400 ? todOf(t) : null; lastTick = 0; } });
	$("so-speed").value = String(st.speed);
	$("so-speed").addEventListener("change", function () { st.speed = +this.value; save(); tod = playing && st.speed >= 86400 ? todOf(rotT()) : null; });
	$("so-now").addEventListener("click", function () { setT(Date.now()); });
	$("so-date").addEventListener("change", function () { var p = this.value.split("-"); if (p.length === 3) { var tm = todOf(rotT()); setT(new Date(+p[0], +p[1] - 1, +p[2]).getTime() + tm * 60000); } });
	$("so-day").addEventListener("input", function () { var y = new Date(t).getFullYear(), tm = todOf(rotT()); t = new Date(y, 0, 1 + +this.value).getTime() + tm * 60000; if (tod != null) tod = tm; refresh(); });
	$("so-day").addEventListener("change", function () { refresh(true); });
	$("so-tod").addEventListener("input", function () { var m = +this.value; if (tod != null) tod = m; else t = localMid(t) + m * 60000; refresh(); });
	$("so-tod").addEventListener("change", function () { refresh(true); });
	function evClick(e) { var b = e.target.closest("[data-t]"); if (b) { if (playing) $("so-play").click(); setT(+b.getAttribute("data-t")); } }
	$("so-events").addEventListener("click", evClick); $("so-jump").addEventListener("click", evClick);
	for (var yy = new Date().getFullYear() - 5; yy <= new Date().getFullYear() + 10; yy++) ensureYearOpt(yy);
	$("so-year").addEventListener("change", function () { eventsCard(); });
	$("so-tz").textContent = "(" + tzName() + ")"; $("so-tzname").textContent = tzName() || "local";
	$("so-cam").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b) setCam(b.getAttribute("data-c")); });
	[].forEach.call(root.querySelectorAll("[data-s]"), function (cb) {
		var k = cb.getAttribute("data-s"); cb.checked = st.show[k] !== false;
		cb.addEventListener("change", function () { st.show[k] = cb.checked; save(); refresh(); updateLabels(); });
	});
	$("so-ywhat").addEventListener("click", function (e) {
		var b = e.target.closest("[data-w]"); if (!b) return; st.yw = b.getAttribute("data-w"); save();
		[].forEach.call(this.querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); yearChart();
	});
	[].forEach.call($("so-ywhat").querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-w") === st.yw ? "true" : "false"); });
	$("so-year-ch").addEventListener("click", function (e) {
		var svgE = this.querySelector("svg"); if (!svgE || !svgE.__map) return;
		var m = svgE.__map, r = svgE.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * m.W, f = (x - m.X0) / (m.X1 - m.X0);
		if (f < 0 || f > 1) return; var tm = todOf(rotT()); setT(new Date(m.y, 0, 1 + Math.round(f * (m.n - 1))).getTime() + tm * 60000);
	});
	function setTilt(v) { st.tilt = Math.max(0, Math.min(90, v)); save(); if (V) buildTilt(); refresh(true); }
	$("so-tilt").addEventListener("input", function () { setTilt(+this.value); });
	$("so-tchips").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) setTilt(+b.getAttribute("data-t")); });
	/* places */
	var ps = $("so-place");
	ps.innerHTML = '<option value="">Custom place</option>' + S.PLACES.map(function (p, i) { return '<option value="' + i + '">' + esc(p[0]) + " (" + S.fmtLat(p[1]) + ")</option>"; }).join("");
	function selPlace() { var i = -1; S.PLACES.forEach(function (p, k) { if (p[0] === st.place && Math.abs(p[1] - st.lat) < 0.01) i = k; }); ps.value = i >= 0 ? String(i) : ""; }
	function setPlace(lat, lon, name) {
		st.lat = Math.max(-90, Math.min(90, lat)); st.lon = Math.max(-180, Math.min(180, lon)); st.place = name || ""; save();
		$("so-lat").value = st.lat; $("so-lon").value = st.lon; selPlace(); if (V) placePin(); refresh(true);
	}
	ps.addEventListener("change", function () { var p = S.PLACES[+this.value]; if (p) setPlace(p[1], p[2], p[0]); });
	["so-lat", "so-lon"].forEach(function (id) {
		$(id).addEventListener("change", function () { var a = parseFloat($("so-lat").value.replace(",", ".")), b = parseFloat($("so-lon").value.replace(",", ".")); if (isFinite(a) && isFinite(b)) setPlace(a, b, ""); });
		$(id).addEventListener("input", function () { var a = parseFloat($("so-lat").value.replace(",", ".")), b = parseFloat($("so-lon").value.replace(",", ".")); if (isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) { st.lat = a; st.lon = b; st.place = ""; if (V) placePin(); refresh(); } });
	});
	$("so-geo").addEventListener("click", function () {
		if (!navigator.geolocation) return;
		var b = this; b.disabled = true; b.textContent = "📍 Finding you…";
		navigator.geolocation.getCurrentPosition(function (pos) { b.disabled = false; b.textContent = "📍 My location"; setPlace(Math.round(pos.coords.latitude * 100) / 100, Math.round(pos.coords.longitude * 100) / 100, ""); },
			function () { b.disabled = false; b.textContent = "📍 Not allowed"; setTimeout(function () { b.textContent = "📍 My location"; }, 2500); }, { timeout: 10000, maximumAge: 600000 });
	});
	$("so-lat").value = st.lat; $("so-lon").value = st.lon; selPlace();
	if (window.MESSelect) window.MESSelect.enhance(ps, { placeholder: "Find a place…", noun: "places" });
	else window.addEventListener("load", function () { if (window.MESSelect) window.MESSelect.enhance(ps, { placeholder: "Find a place…", noun: "places" }); });
	document.addEventListener("keydown", function (e) {
		if (e.target.closest("input,select,textarea,[contenteditable]") || e.ctrlKey || e.metaKey || e.altKey) return;
		if (!root.contains(document.activeElement) && document.activeElement !== document.body) return;
		if (e.key === " " && document.activeElement === document.body) { e.preventDefault(); $("so-play").click(); }
	});

	/* animation loop */
	var lastTick = 0, visible = true;
	if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe($("so-view"));
	function frame(now) {
		requestAnimationFrame(frame);
		if (document.hidden) { lastTick = 0; return; }
		if (playing) {
			var dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0; lastTick = now;
			if (dt) { t += dt * st.speed * 1000; if (st.speed < 86400 && tod != null) tod = null; refresh(); }
		}
		if (!V || !visible) return;
		V.controls.update();
		if (V.dirty || playing) { V.renderer.render(V.scene, V.camera); updateLabels(); V.dirty = false; }
	}

	var lastGW = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = $("so-sky").clientWidth; if (Math.abs(w - lastGW) > 20) { lastGW = w; sky(); yearChart(); } }).observe(root);
	refresh(true);
	requestAnimationFrame(frame);
	Promise.all([imp("three"), imp("three/addons/controls/OrbitControls.js"), window.SXMap ? window.SXMap.load() : Promise.resolve(null)]).then(function (m) {
		THREE = m[0]; V = makeView(THREE, m[1].OrbitControls);
		if (m[2]) { var tex = new THREE.CanvasTexture(m[2]); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; V.earthMat.map = tex; V.earthMat.needsUpdate = true; V.ghostMat.map = tex; V.ghostMat.needsUpdate = true; }
		$("so-load").hidden = true;
		var y = new Date(t).getFullYear(); buildYearThings(y); V.year = y; buildTilt(); placePin(); updateScene(); setCam(st.cam); refresh(true);
	}).catch(function (e) { $("so-load").textContent = "The 3D view could not load (" + (e && e.message || e) + "). Everything below still works."; });

	/* Fill window / Full screen */
	function panel() { if (window.MESPanel && !$("so-view").__mesPanel) window.MESPanel.add($("so-view"), { bar: $("so-bar"), stage: $("so-stage"), onChange: function () { setTimeout(function () { if (V) V.onResize(); }, 40); } }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	window.MESSolsticeDebug = { get t() { return t; }, setT: setT, setTilt: setTilt, setPlace: setPlace, setCam: setCam, render: function () { if (V) { V.controls.update(); V.renderer.render(V.scene, V.camera); updateLabels(); } }, view: function () { return V; } };
})();
