/* MES Weather -- pure helpers (no DOM, no network). Browser global `MESWx`; node: require('./tool_apps_src/weather/lib.js').
   mes.fm/api/_weather-lib.js is a byte-identical copy (cp after editing; the tests check). Tests: node tool_apps_src/weather-tests.js
   Everything inside is metric: Celsius, m/s, mm, hPa; the F.* functions turn it into what the reader chose. */
(function (root) {
	"use strict";
	var HR = 36e5;

	/* ---- places on a coarse grid: 2 decimals (about 1 km), so an exact position never leaves the browser and neighbours share one cached forecast ---- */
	function r2(x) { var v = Math.round(x * 100) / 100; return v === 0 ? 0 : v; }
	function cell(lat, lon) {
		if (lat === "" || lon === "" || lat == null || lon == null) return null;
		lat = +lat; lon = +lon; if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
		lat = r2(lat); lon = r2(lon); return { lat: lat, lon: lon, key: lat.toFixed(2) + "," + lon.toFixed(2) };
	}
	// what the server accepts: a cell exactly as cell() makes it, nothing finer
	function validCell(lat, lon) {
		var ok = /^-?\d{1,3}(\.\d{1,2})?$/; if (!ok.test(String(lat)) || !ok.test(String(lon))) return null;
		return cell(lat, lon);
	}

	/* ---- MET Norway locationforecast/2.0/complete -> compact rows ---- */
	var COLS = ["t", "temp", "feel", "hum", "dew", "cloud", "fog", "uv", "wind", "dir", "gust", "pres", "s1", "r1", "p1", "s6", "r6", "hi6", "lo6", "p6"];
	function num(x) { return typeof x === "number" && isFinite(x) ? x : null; }
	function slim(raw) {
		var p = raw && raw.properties, ts = p && p.timeseries; if (!ts || !ts.length) throw new Error("no forecast");
		var rows = [];
		ts.forEach(function (x) {
			var t = Date.parse(x.time), D = x.data || {}, i = (D.instant && D.instant.details) || {}, a = D.next_1_hours, b = D.next_6_hours;
			if (!isFinite(t) || num(i.air_temperature) == null) return;
			var ad = (a && a.details) || {}, bd = (b && b.details) || {};
			rows.push([t / HR, num(i.air_temperature), num(i.apparent_air_temperature), num(i.relative_humidity), num(i.dew_point_temperature), num(i.cloud_area_fraction), num(i.fog_area_fraction),
				num(i.ultraviolet_index_clear_sky), num(i.wind_speed), num(i.wind_from_direction), num(i.wind_speed_of_gust), num(i.air_pressure_at_sea_level),
				(a && a.summary && a.summary.symbol_code) || null, a ? num(ad.precipitation_amount) : null, num(ad.probability_of_precipitation),
				(b && b.summary && b.summary.symbol_code) || null, b ? num(bd.precipitation_amount) : null, num(bd.air_temperature_max), num(bd.air_temperature_min), num(bd.probability_of_precipitation)]);
		});
		if (!rows.length) throw new Error("no forecast");
		var g = raw.geometry && raw.geometry.coordinates;
		return { up: (p.meta && p.meta.updated_at) || null, alt: g && num(g[2]), rows: rows };
	}

	/* ---- symbols ---- */
	var WORD = { clearsky: "Clear", fair: "Mostly clear", partlycloudy: "Partly cloudy", cloudy: "Cloudy", fog: "Fog" };
	function sym(code) {
		var c = String(code || ""), night = /_night$/.test(c); c = c.replace(/_(day|night|polartwilight)$/, "");
		var o = { code: c, night: night, kind: "cloudy", wet: false, force: 0, thunder: false, showers: false, text: "Cloudy" };
		if (WORD[c]) { o.kind = c; o.text = c === "clearsky" && !night ? "Sunny" : c === "fair" && !night ? "Mostly sunny" : WORD[c]; return o; }
		var m = /^(light|heavy)?s?(rain|sleet|snow)(showers)?(andthunder)?$/.exec(c);
		if (!m) return o;
		o.wet = true; o.kind = m[2]; o.force = m[1] === "light" ? 1 : m[1] === "heavy" ? 3 : 2; o.showers = !!m[3]; o.thunder = !!m[4];
		var w = m[2] + (o.showers ? " showers" : ""); w = o.force === 1 ? "Light " + w : o.force === 3 ? "Heavy " + w : w.charAt(0).toUpperCase() + w.slice(1);
		o.text = w + (o.thunder ? " and thunder" : ""); return o;
	}
	// our own small drawings, 64 x 64
	var CLOUD = '<path d="M18 46h29a10 10 0 0 0 1.6-19.9A14.5 14.5 0 0 0 20.9 24 11 11 0 0 0 18 46Z" fill="CC"/>';
	function sun(x, y, r) {
		var s = '<g stroke="#f5a524" stroke-width="3" stroke-linecap="round">', i, a;
		for (i = 0; i < 8; i++) { a = i * Math.PI / 4; s += '<path d="M' + (x + Math.cos(a) * (r + 4)).toFixed(1) + " " + (y + Math.sin(a) * (r + 4)).toFixed(1) + "L" + (x + Math.cos(a) * (r + 9)).toFixed(1) + " " + (y + Math.sin(a) * (r + 9)).toFixed(1) + '"/>'; }
		return s + '</g><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#fbbf24"/>';
	}
	function moon(x, y, k) { return '<path transform="translate(' + x + " " + y + ") scale(" + k + ')" d="M6-15A15 15 0 1 0 14 7 12.500 12.500 0 0 1 6-15Z" fill="#f3d98b" stroke="#c9a44a" stroke-width="1"/>'; }
	function icon(code, size) {
		var o = sym(code), s = "", lum = o.night ? moon : null, dark = o.force === 3 || o.thunder;
		var cl = CLOUD.replace("CC", o.kind === "cloudy" ? "#a9b6c6" : dark ? "#8493a6" : o.wet ? "#9fadbe" : "#bfcad7");
		if (o.kind === "clearsky") s = lum ? moon(30, 33, 1.45) : sun(32, 32, 13);
		else if (o.kind === "fair") s = (lum ? moon(28, 28, 1.25) : sun(29, 28, 12)) + '<g transform="translate(24 27) scale(.55)">' + cl + "</g>";
		else if (o.kind === "partlycloudy") s = (lum ? moon(22, 20, 0.95) : sun(22, 21, 9)) + '<g transform="translate(7 11) scale(.88)">' + cl + "</g>";
		else if (o.kind === "cloudy") s = '<g transform="translate(16 -4) scale(.7)">' + CLOUD.replace("CC", "#8d9bae") + '</g><g transform="translate(0 5)">' + cl + "</g>";
		else if (o.kind === "fog") s = '<g transform="translate(4 -6) scale(.85)">' + cl + '</g><g stroke="#93a1b3" stroke-width="3.500" stroke-linecap="round"><path d="M12 42h40M17 50h34M12 58h30"/></g>';
		else {
			s = (o.showers ? (lum ? moon(20, 16, 0.8) : sun(20, 17, 7)) : "") + '<g transform="translate(3 -6) scale(.92)">' + cl + "</g>";
			var xs = o.force === 1 ? [24, 38] : o.force === 3 ? [16, 26, 36, 46] : [20, 31, 42], drop = function (x, y) { return '<path d="M' + (x + 2) + " " + y + "l-4 " + (o.force === 3 ? 12 : 9) + '" stroke="#3b82f6" stroke-width="3.200" stroke-linecap="round"/>'; },
				flake = function (x, y) { return '<path d="M' + x + " " + y + "v8M" + (x - 3.5) + " " + (y + 2) + "l7 4M" + (x + 3.5) + " " + (y + 2) + 'l-7 4" stroke="#5fa8e8" stroke-width="2" stroke-linecap="round"/>'; };
			xs.forEach(function (x, i) { var y = 43 + (i % 2) * 5; s += o.kind === "rain" ? drop(x, y) : o.kind === "snow" ? flake(x, y) : i % 2 ? flake(x, y) : drop(x, y); });
			if (o.thunder) s += '<path d="M35 34l-9 13h7l-3 11 11-15h-7l4-9Z" fill="#fbbf24" stroke="#b7791f" stroke-width="1"/>';
		}
		return '<svg class="wx-ico" viewBox="0 0 64 64" width="' + (size || 40) + '" height="' + (size || 40) + '" role="img" aria-label="' + o.text + '">' + s + "</svg>";
	}

	/* ---- feels like (only when the source has none): wind chill (Environment Canada / NWS) when cold, NWS heat index when hot ---- */
	function feels(T, hum, wind) {
		if (T == null) return null; var v = (wind || 0) * 3.6;
		if (T <= 10 && v > 4.8) { var p = Math.pow(v, 0.16); return 13.12 + 0.6215 * T - 11.37 * p + 0.3965 * T * p; }
		if (T >= 27 && hum != null && hum >= 40) {
			var f = T * 9 / 5 + 32, h = hum;
			return ((-42.379 + 2.04901523 * f + 10.14333127 * h - 0.22475541 * f * h - 0.00683783 * f * f - 0.05481717 * h * h + 0.00122874 * f * f * h + 0.00085282 * f * h * h - 0.00000199 * f * f * h * h) - 32) * 5 / 9;
		}
		return T;
	}

	/* ---- steps (what holds from one moment to the next) and local days.  P(ms) = wall-clock parts {y, mo, d, h, m, wd} at the place ---- */
	// pop = chance-of-rain blocks from the country's own service, [[start hour, hours, %, 1 = "or more" | -1 = "or less"]], finest first (MET Norway has them for the Nordic countries only)
	function popAt(pop, h0, hrs) {
		var best = null; if (!pop) return null;
		for (var h = h0; h < h0 + Math.max(1, hrs); h++) for (var i = 0; i < pop.length; i++) { var b = pop[i]; if (h >= b[0] && h < b[0] + b[1]) { if (!best || b[2] > best[2]) best = b; break; } }
		return best;
	}
	function popText(v, q) { return v == null ? "" : q > 0 ? Math.round(v) + "%+" : q < 0 ? "≤" + Math.round(v) + "%" : Math.round(v) + "%"; }
	function r0(t) { return Math.floor(t / HR); }
	function steps(d, pop) {
		var o = d.rows.map(function (r) { var x = {}; COLS.forEach(function (k, i) { x[k] = r[i]; }); x.t = r[0] * HR; return x; });
		o.forEach(function (x, i) {
			var gap = i + 1 < o.length ? (o[i + 1].t - x.t) / HR : 0;
			x.hrs = gap || (x.r1 != null ? 1 : x.r6 != null ? 6 : 0);
			if (x.r1 != null && x.hrs <= 1) { x.mm = x.r1; x.sym = x.s1; x.pop = x.p1; }
			else if (x.r6 != null) { x.mm = x.r6 * Math.min(1, x.hrs / 6); x.sym = x.s6 || x.s1; x.pop = x.p6; }
			else { x.mm = x.r1; x.sym = x.s1 || x.s6; x.pop = x.p1; }
			if (x.pop == null) { var b = popAt(pop, r0(x.t), x.hrs); if (b) { x.pop = b[2]; x.popq = b[3] || 0; } }
			x.rate = x.mm == null || !x.hrs ? 0 : x.mm / x.hrs;
			if (x.feel == null) x.feel = feels(x.temp, x.hum, x.wind);
		});
		return o;
	}
	function dayKey(p) { return p.y + "-" + (p.mo < 10 ? "0" : "") + p.mo + "-" + (p.d < 10 ? "0" : "") + p.d; }
	function days(st, P) {
		var by = {}, out = [];
		function day(ms) { var p = P(ms), k = dayKey(p); if (!by[k]) { by[k] = { key: k, y: p.y, mo: p.mo, d: p.d, wd: p.wd, t0: ms, t1: ms, hi: null, lo: null, mm: 0, wind: null, dir: null, gust: null, uv: null, pop: null, popq: 0, syms: [], hrs: 0 }; out.push(by[k]); } return by[k]; }
		function hilo(D, v) { if (v == null) return; if (D.hi == null || v > D.hi) D.hi = v; if (D.lo == null || v < D.lo) D.lo = v; }
		st.forEach(function (x) {
			var D = day(x.t); D.t1 = Math.max(D.t1, x.t + x.hrs * HR); hilo(D, x.temp);
			if (x.wind != null && (D.wind == null || x.wind > D.wind)) { D.wind = x.wind; D.dir = x.dir; }
			if (x.gust != null && (D.gust == null || x.gust > D.gust)) D.gust = x.gust;
			if (x.uv != null && (D.uv == null || x.uv > D.uv)) D.uv = x.uv;
			if (x.pop != null && (D.pop == null || x.pop > D.pop)) { D.pop = x.pop; D.popq = x.popq || 0; }
			// rain and the picture, hour by hour, so a 6-hour block over midnight is shared between both days
			for (var h = 0; h < x.hrs; h++) {
				var ms = x.t + h * HR, E = day(ms), p = P(ms); E.hrs++; if (x.mm != null) E.mm += x.rate; if (x.sym) E.syms.push({ s: x.sym, h: p.h, mm: x.rate });
			}
			if (x.hrs > 1) { var M = day(x.t + 3 * HR); hilo(M, x.hi6); hilo(M, x.lo6); }
		});
		out.forEach(function (D) { D.mm = Math.round(D.mm * 10) / 10; D.sym = daySym(D); D.part = D.hrs < 18; });
		// a last day with only an hour or two says nothing about that day
		return out.filter(function (D, i) { return i === 0 || D.hrs >= 6; }).slice(0, 10);
	}
	function daySym(D) {
		var L = D.syms.filter(function (x) { return x.h >= 7 && x.h < 21; }), dark = !L.length; if (dark) L = D.syms; if (!L.length) return null;   // only the night is left of the day: a moon, not a sun
		var n = {}, wet = 0; L.forEach(function (x) { wet += x.mm; });
		L.forEach(function (x) { var c = dark ? x.s : x.s.replace(/_(night|polartwilight)$/, "_day"); if (wet >= 1 && !sym(c).wet) return; n[c] = (n[c] || 0) + 1 + (wet >= 1 ? x.mm * 2 : 0); });
		var best = null; Object.keys(n).forEach(function (c) { if (!best || n[c] > n[best]) best = c; });
		return best || (dark ? L[0].s : L[0].s.replace(/_night$/, "_day"));
	}
	// the step that holds at ms
	function at(st, ms) { var a = st[0]; for (var i = 0; i < st.length; i++) { if (st[i].t <= ms) a = st[i]; else break; } return a; }
	// values at ms, drawn straight between two steps
	function lerp(st, ms, k) {
		for (var i = 0; i + 1 < st.length; i++) if (ms >= st[i].t && ms <= st[i + 1].t) { var a = st[i][k], b = st[i + 1][k]; if (a == null || b == null) return a; return a + (b - a) * (ms - st[i].t) / (st[i + 1].t - st[i].t); }
		return at(st, ms)[k];
	}

	/* ---- units ---- */
	var UNITS = {
		temp: { c: "°C", f: "°F", b: "°C and °F" }, wind: { kmh: "km/h", mph: "mph", ms: "m/s", kn: "knots", bft: "Beaufort" }, rain: { mm: "mm", "in": "in" }, pres: { hpa: "hPa", inhg: "inHg", mmhg: "mmHg" }, clock: { "12": "12 h", "24": "24 h" }
	};
	/* Fahrenheit, inches and mph go by where the person's clock is, not by the browser's language: many browsers in Canada say "en-US".
	   tz = the device's own time zone (never the place looked at); without one the language decides. */
	var US_TZ = /^(US\/|America\/(New_York|Detroit|Chicago|Menominee|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Puerto_Rico|St_Thomas|Indiana(polis|\/)|Louisville|Kentucky\/|North_Dakota\/)|Pacific\/(Honolulu|Guam|Saipan|Pago_Pago))/;
	function defaults(lang, tz) {
		var l = String(lang || "").toLowerCase(), us = tz ? US_TZ.test(tz) : /^en-us|^es-us/.test(l), h12 = /^en($|-(us|ca|au|nz|in|ph))|^hi|^es-(us|mx|co)/.test(l);
		return { temp: us ? "f" : "c", wind: us || tz === "Europe/London" || (!tz && l === "en-gb") ? "mph" : /^(nb|nn|no|sv|da|fi|ru)/.test(l) ? "ms" : "kmh", rain: us ? "in" : "mm", pres: us ? "inhg" : "hpa", clock: h12 ? "12" : "24" };
	}
	function cleanUnits(u, lang, tz) { var d = defaults(lang, tz), o = {}; Object.keys(UNITS).forEach(function (k) { o[k] = u && Object.prototype.hasOwnProperty.call(UNITS[k], u[k]) ? u[k] : d[k]; }); return o; }
	var BFT = [0.5, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
	function bft(ms) { for (var i = 0; i < 12; i++) if (ms < BFT[i]) return i; return 12; }
	var BWORD = ["Calm", "Light air", "Light breeze", "Gentle breeze", "Moderate breeze", "Fresh breeze", "Strong breeze", "Near gale", "Gale", "Strong gale", "Storm", "Violent storm", "Hurricane force"];
	function zero(x) { return x === 0 ? 0 : x; }   // no "-0"
	var F = {
		temp: function (c, u) { return c == null ? null : zero(Math.round(u.temp === "f" ? c * 9 / 5 + 32 : c)); },
		deg: function (c, u) { var v = F.temp(c, u); if (v == null) return "–"; var t = String(v).replace("-", "−") + "°"; return u.temp === "b" ? t + "C (" + F.degF(c) + ")" : t; },
		degF: function (c) { return c == null ? "–" : String(F.temp(c, { temp: "f" })).replace("-", "−") + "°F"; },
		windN: function (v, u) { return v == null ? null : u.wind === "bft" ? bft(v) : v * ({ kmh: 3.6, mph: 2.236936, ms: 1, kn: 1.943844 })[u.wind]; },
		wind: function (v, u) { if (v == null) return "–"; return u.wind === "bft" ? "force " + bft(v) : Math.round(F.windN(v, u)) + " " + UNITS.wind[u.wind]; },
		rainN: function (v, u) { return v == null ? null : u.rain === "in" ? v / 25.4 : v; },
		rain: function (v, u) { if (v == null) return "–"; if (!v) return "0 " + u.rain; if (u.rain === "in") return v < 0.25 ? "<0.01 in" : (v / 25.4).toFixed(2) + " in"; return (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)) + " mm"; },
		presN: function (v, u) { return v == null ? null : u.pres === "inhg" ? v * 0.02953 : u.pres === "mmhg" ? v * 0.750062 : v; },
		pres: function (v, u) { return v == null ? "–" : (u.pres === "inhg" ? F.presN(v, u).toFixed(2) : Math.round(F.presN(v, u))) + " " + UNITS.pres[u.pres]; },
		hour: function (p, u) { if (u.clock === "24") return (p.h < 10 ? "0" : "") + p.h + ":" + (p.m < 10 ? "0" : "") + p.m; return (p.h % 12 || 12) + (p.m ? ":" + (p.m < 10 ? "0" : "") + p.m : "") + (p.h < 12 ? " am" : " pm"); }
	};
	var DIRS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
	function compass(d) { return d == null ? "" : DIRS[Math.round(d / 22.5) % 16]; }
	function uvWord(v) { return v < 3 ? "low" : v < 6 ? "moderate" : v < 8 ? "high" : v < 11 ? "very high" : "extreme"; }

	/* ---- the forecast in plain words: {lines: [...], tips: [[emoji, text], ...]} ---- */
	var WDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
	function when(ms, now, P, u, coarse) {
		var p = P(ms), n = P(now), d0 = Date.UTC(n.y, n.mo - 1, n.d), dd = Math.round((Date.UTC(p.y, p.mo - 1, p.d) - d0) / 864e5);
		var part = p.h < 5 ? "night" : p.h < 12 ? "morning" : p.h < 17 ? "afternoon" : "evening";
		if (coarse) return (dd === 0 ? (part === "night" ? "tonight" : "this " + part) : dd === 1 ? (part === "night" ? "tonight" : "tomorrow " + part) : WDAY[p.wd] + " " + part);
		var h = p.h === 0 ? "midnight" : p.h === 12 ? "noon" : F.hour({ h: p.h, m: 0 }, u);
		if (dd === 0 || (dd === 1 && p.h < 5 && n.h >= 5)) return "about " + h + (dd === 1 && p.h > 0 ? " tonight" : "");
		return "about " + h + (dd === 1 ? " tomorrow" : " on " + WDAY[p.wd]);
	}
	function summary(st, dl, now, P, u) {
		var L = [], tips = [], end = now + 24 * HR, F24 = st.filter(function (x) { return x.t + x.hrs * HR > now && x.t < end; });
		if (!F24.length) return { lines: ["This forecast has run out: refresh to get a new one."], tips: [] };
		var WET = 0.1, wet = function (x) { return x.rate >= WET; }, cur = F24[0], i, sum = 0, snow = 0, thunder = false;
		F24.forEach(function (x) { if (!wet(x)) return; sum += x.rate * Math.min(x.hrs, (end - Math.max(now, x.t)) / HR); var s = sym(x.sym); if (s.kind === "snow") snow += x.mm; if (s.thunder) thunder = true; });
		function noun(x) { var s = sym(x.sym); return s.wet ? s.kind : "rain"; }
		function dryAfter(k) { for (var j = k; j < F24.length; j++) if (!wet(F24[j]) && (F24[j].hrs > 1 || !F24[j + 1] || !wet(F24[j + 1]))) return F24[j]; return null; }
		var Cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); }, x, stop;
		if (wet(cur)) {
			stop = dryAfter(0);
			L.push(stop ? Cap(noun(cur)) + " now, easing off " + when(stop.t, now, P, u, stop.hrs > 1) + "." : Cap(noun(cur)) + " on and off for the next 24 hours.");
		} else {
			for (i = 0; i < F24.length && !wet(F24[i]); i++) { /* first wet step */ }
			if (i < F24.length) {
				x = F24[i]; stop = dryAfter(i);
				if (stop && stop.t - x.t <= HR && sum < 0.5) L.push("Mostly dry, with a little " + noun(x) + " possible " + when(x.t, now, P, u, x.hrs > 1) + ".");
				else L.push(Cap(noun(x)) + " starts " + when(x.t, now, P, u, x.hrs > 1) + (stop ? " and stops " + when(stop.t, now, P, u, stop.hrs > 1) : " and carries on after that") + ".");
			} else L.push(cur.sym && sym(cur.sym).kind === "fog" ? "Foggy now, and dry for the next 24 hours." : "Dry for the next 24 hours.");
		}
		// a later spell that matters (at least a quarter of it all) is named too: "stops about 10 am" alone would hide the snow of the afternoon
		if (stop) for (i = F24.indexOf(stop) + 1; i < F24.length; i++) if (wet(F24[i])) {
			var e2 = dryAfter(i), k2 = e2 ? F24.indexOf(e2) : F24.length, mm2 = 0, big = F24[i], j; for (j = i; j < k2; j++) { mm2 += wet(F24[j]) ? F24[j].rate * Math.min(F24[j].hrs, (end - F24[j].t) / HR) : 0; if (F24[j].rate > big.rate) big = F24[j]; }
			if (mm2 >= Math.max(0.5, sum / 4)) { L.push("More " + noun(big) + " from " + when(F24[i].t, now, P, u, F24[i].hrs > 1) + (e2 ? " until " + when(e2.t, now, P, u, e2.hrs > 1) : " on") + "."); break; }
			i = k2;
		}
		if (sum >= 0.5) L.push("About " + F.rain(Math.round(sum * 10) / 10, u) + " in all" + (snow > sum / 2 ? " (melted), falling mostly as snow" : "") + (thunder ? ", with a chance of thunder" : "") + ".");
		else if (thunder) L.push("There is a chance of thunder.");
		// temperature: how today goes and what tomorrow brings
		var hi = -99, lo = 99, tHi = 0, tLo = 0, fLo = 99, fHi = -99; F24.forEach(function (s) { var v = s.temp; if (v > hi) { hi = v; tHi = s.t; } if (v < lo) { lo = v; tLo = s.t; } if (s.feel != null) { fLo = Math.min(fLo, s.feel); fHi = Math.max(fHi, s.feel); } });
		tHi = Math.max(tHi, now); tLo = Math.max(tLo, now);
		var ends = [[tHi, "up to " + F.deg(hi, u) + " " + when(tHi, now, P, u, true)], [tLo, "down to " + F.deg(lo, u) + " " + when(tLo, now, P, u, true)]].sort(function (a, b) { return a[0] - b[0]; });
		if (hi - lo >= 2) L.push(Cap(ends[0][1]) + ", then " + ends[1][1] + "."); else L.push("The temperature stays near " + F.deg((hi + lo) / 2, u) + ".");
		if (lo <= 0 && hi > 0 && cur.temp > 0) { for (i = 0; i < F24.length; i++) if (F24[i].temp <= 0) { L.push("It drops below freezing " + when(F24[i].t, now, P, u, F24[i].hrs > 1) + ", so watch for ice."); break; } }
		var tk = dayKey(P(now)), ti = -1; dl.forEach(function (d, k) { if (d.key === tk) ti = k; });
		var A = dl[ti], B = dl[ti + 1];
		if (A && B && !A.part && !B.part && Math.abs(B.hi - A.hi) >= 3) L.push("Tomorrow is about " + Math.round(Math.abs(B.hi - A.hi) * (u.temp === "f" ? 1.8 : 1)) + " degrees " + (B.hi > A.hi ? "warmer" : "colder") + ".");
		// wind
		var w = null; F24.forEach(function (s) { if (s.wind != null && (!w || s.wind > w.wind)) w = s; });
		if (w && w.wind >= 10.8) L.push((w.wind >= 17.2 ? "Gale-force wind" : "Strong wind") + ", up to " + F.wind(w.wind, u) + (w.t > now ? " " + when(w.t, now, P, u, w.hrs > 1) : " now") + ".");
		// tips
		var uv = null; F24.forEach(function (s) { if (s.uv != null && (!uv || s.uv > uv.uv)) uv = s; });
		if (sum >= 0.5 && snow <= sum / 2) tips.push(["☔", w && w.wind >= 12 ? "Rain jacket: too windy for an umbrella" : "Take an umbrella"]);
		if (snow > 1) tips.push(["❄️", "Snow: allow extra time and wear boots"]);
		if (fLo <= -10) tips.push(["🧤", "Bitterly cold: hat, gloves and warm layers"]); else if (fHi < 8) tips.push(["🧥", "Warm coat"]); else if (fHi < 16) tips.push(["🧥", "Take a jacket"]);
		if (uv && uv.uv >= 6) tips.push(["🧴", "Sunscreen: UV up to " + Math.round(uv.uv) + " if the sky is clear"]);
		if (fHi >= 32) tips.push(["💧", "Hot: drink water and find shade"]);
		if (w && w.wind >= 17.2) tips.push(["💨", "Tie down loose things outside"]);
		return { lines: L, tips: tips };
	}

	/* ---- official warnings ---- */
	function inRing(R, x, y) { var c = false; for (var i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > y) !== (R[j][1] > y) && x < (R[j][0] - R[i][0]) * (y - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; }
	function inside(g, lat, lon) {
		if (!g) return false; if (g.type === "GeometryCollection") return (g.geometries || []).some(function (q) { return inside(q, lat, lon); });
		var polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
		return polys.some(function (p) { return inRing(p[0], lon, lat) && !p.slice(1).some(function (h) { return inRing(h, lon, lat); }); });
	}
	// rough boxes: who to ask. Border places ask both and get only what covers them.
	function box(b, lat, lon) { return lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3]; }
	function sources(lat, lon) {
		var o = [];
		if ([[24.3, 49.5, -125, -66.8], [51, 71.6, -180, -129.9], [51, 53.2, 172, 180], [18.8, 22.4, -160.6, -154.7], [17.6, 18.6, -67.4, -64.5], [13.2, 15.4, 144.5, 146], [-14.7, -13.9, -171.2, -169.3]].some(function (b) { return box(b, lat, lon); })) o.push("nws");
		if (box([41.6, 83.3, -141.1, -52.5], lat, lon)) o.push("eccc");
		if (box([57.7, 81, 4, 34], lat, lon)) o.push("met");
		return o;
	}
	function tx(s, n) { return String(s == null ? "" : s).replace(/\r/g, "").replace(/[<>]/g, "").replace(/([^\n.:])\n(?=[^\n*\s])/g, "$1 ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n || 1500); }
	function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
	var SEV = { Extreme: 3, Severe: 2, Moderate: 1, Minor: 0 };
	function parseNws(j) {
		return ((j && j.features) || []).map(function (f) {
			var p = f.properties || {}; if (p.status !== "Actual" || p.messageType === "Cancel") return null;
			return { id: String(p.id || f.id), ev: tx(p.event, 90), sev: SEV[p.severity] || 0, on: Date.parse(p.onset || p.effective) || null, off: Date.parse(p.ends || p.expires) || null, area: tx(p.areaDesc, 400), text: tx(p.description, 2500), tip: tx(p.instruction, 1200), src: "US National Weather Service", url: "https://www.weather.gov/alerts" };
		}).filter(Boolean);
	}
	/* ---- chance of rain: US National Weather Service grid (hours), Canada's city page (24 hours, then day and night in words) ---- */
	function popSource(lat, lon) { var s = sources(lat, lon); return ["nws", "eccc"].filter(function (k) { return s.indexOf(k) >= 0; }); }
	function parsePopNws(j) {
		var v = j && j.properties && j.properties.probabilityOfPrecipitation; v = (v && v.values) || [];
		return v.map(function (x) {
			var m = /^(.+)\/P(?:(\d+)D)?(?:T(\d+)H)?$/.exec(x.validTime || ""); if (!m || num(x.value) == null) return null;
			var t = Date.parse(m[1]), h = (+m[2] || 0) * 24 + (+m[3] || 0); return isFinite(t) && h ? [r0(t), h, x.value] : null;
		}).filter(Boolean);
	}
	// off = hours the place is ahead of UTC. Their words: 30 to 70 % is said, definite rain means 80 % or more, nothing said means 20 % or less
	function parsePopEccc(j, lat, lon, off) {
		var best = null, bd = 1; ((j && j.features) || []).forEach(function (f) {
			var c = f.geometry && f.geometry.coordinates; if (!c) return; var dy = c[1] - lat, dx = (c[0] - lon) * Math.cos(lat * Math.PI / 180), d = Math.sqrt(dx * dx + dy * dy); if (d < bd) { bd = d; best = f.properties; }
		});
		if (!best) return []; var out = [];
		((best.hourlyForecastGroup || {}).hourlyForecasts || []).forEach(function (h) { var t = Date.parse(h.timestamp), v = h.lop && h.lop.value && num(h.lop.value.en); if (isFinite(t) && v != null) out.push([r0(t), 1, v]); });
		if (out.length) { out[0][0] -= 2; out[0][1] += 2; }   // the hour we are in is not in their list
		var hourly = out.length;
		var g = best.forecastGroup || {}, at = Date.parse(g.timestamp && g.timestamp.en), DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]; if (!isFinite(at)) return out;
		var day = Math.floor((at / HR + off) / 24), first = true;   // local days since 1970 (day 0 was a Thursday)
		(g.forecasts || []).forEach(function (x) {
			var n = String((x.period && x.period.value && x.period.value.en) || "").toLowerCase(), night = /night/.test(n), wd = DAYS.indexOf(n.split(" ")[0]); if (wd < 0) return;
			var was = first; if (first) { first = false; if ((day + 3) % 7 === wd && wd !== (day + 4) % 7) day--; } while ((day + 4) % 7 !== wd) day++; if (was && hourly) return;   // the hours say it better
			var t = String((x.textSummary && x.textSummary.en) || ""), m = /(\d+) percent chance/i.exec(t), sure = t.replace(/(risk|chance) of [^.]*/gi, ""), wet = /rain|shower|snow|drizzle|flurr|pellet|thunder/i.test(sure.replace(/(low|high|temperature)[^.]*/gi, ""));
			out.push([day * 24 - off + (night ? 18 : 6), 12, m ? +m[1] : wet ? 80 : 20, m ? 0 : wet ? 1 : -1]);
		});
		return out;
	}
	function parseEccc(j, lat, lon) {
		var L = ((j && j.features) || []).map(function (f) {
			var p = f.properties || {}; if (/^(ended|cancelled)$/i.test(p.status_en || "") || !inside(f.geometry, lat, lon)) return null;
			var c = String(p.risk_colour_en || "").toLowerCase(), base = p.alert_type === "warning" ? 2 : p.alert_type === "watch" ? 1 : 0;
			return { id: "ec:" + p.alert_code + ":" + p.feature_id, ev: cap(tx(p.alert_name_en, 90)), sev: c === "red" ? 3 : c === "orange" ? 2 : c === "yellow" ? Math.min(base, 1) : base, on: Date.parse(p.validity_datetime) || null, off: Date.parse(p.event_end_datetime || p.expiration_datetime) || null, area: tx(p.feature_name_en, 300), text: tx(p.alert_text_en, 2500), tip: "", src: "Environment and Climate Change Canada", url: "https://weather.gc.ca/warnings/index_e.html" };
		}).filter(Boolean);
		return L;
	}
	function parseMet(j) {
		var C = { green: 0, yellow: 1, orange: 2, red: 3 };
		return ((j && j.features) || []).map(function (f) {
			var p = f.properties || {}, iv = (f.when && f.when.interval) || [], lv = String(p.awareness_level || ""), c = /green|yellow|orange|red/.exec(lv);
			return { id: String(p.id || ""), ev: tx(p.eventAwarenessName || p.event, 90), sev: c ? C[c[0]] : SEV[p.severity] || 0, on: Date.parse(iv[0]) || null, off: Date.parse(iv[1] || p.eventEndingTime) || null, area: tx(p.area, 300), text: tx(p.description, 2000), tip: tx(p.instruction, 1000), src: "MET Norway", url: "https://www.met.no/en" };
		});
	}
	function sortAlerts(L, now) { var seen = {}; return L.filter(function (a) { if (!a.ev || (a.off && a.off < now) || seen[a.id]) return false; seen[a.id] = 1; return true; }).sort(function (a, b) { return b.sev - a.sev || (a.on || 0) - (b.on || 0); }).slice(0, 12); }

	/* ---- place search in the GeoNames town list of mes.fm/gallery (places.json) ---- */
	/* letters that normalize() leaves alone: "Tromso" must find Tromsø, "Lodz" Łódź, "Diyarbakir" Diyarbakır */
	var PLAIN = { "ø": "o", "ł": "l", "đ": "d", "ð": "d", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe", "ə": "a", "ǝ": "a", "ħ": "h", "þ": "th" };
	function fold(s) { s = String(s || "").toLowerCase(); try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* old browser */ } s = s.replace(/[øłđðıßæœəǝħþ]/g, function (c) { return PLAIN[c]; }).replace(/–/g, " "); return s.replace(/[’‘ʻ'`.]/g, "").replace(/[-,/]+/g, " ").replace(/\s+/g, " ").trim(); }
	function Towns(raw) {
		this.raw = raw; this.names = raw.n.split("\n"); this.f = this.names.map(fold);
		this.reg = raw.a.map(function (a) { return fold(a[0] + " " + raw.c[a[1]][1] + " " + raw.c[a[1]][0]); });
	}
	var REGION = { usa: "united states", us: "united states", uk: "united kingdom", england: "england united kingdom", bc: "british columbia", ab: "alberta", on: "ontario", qc: "quebec", ca: "california", ny: "new york", tx: "texas", fl: "florida", wa: "washington" };
	Towns.prototype.row = function (i) { var q = i * 4, p = this.raw.p, a = this.raw.a[p[q + 2]], c = this.raw.c[a[1]]; return { n: this.names[i], r: [a[0] === this.names[i] ? "" : a[0], c[1]].filter(Boolean).join(", "), cc: c[0], lat: p[q] / 100, lon: p[q + 1] / 100 }; };
	// "vancouver", "paris texas", "london, ontario": the name first (whole, then start of name), the words after it in the region; big towns first
	Towns.prototype.find = function (q, max) {
		var f = fold(q), out = [], self = this; if (f.length < 2) return out; max = max || 8;
		var w = f.split(" "), i, k;
		function reg(ai, words) { var r = " " + self.reg[ai]; return words.every(function (x) { return r.indexOf(" " + x) >= 0 || (REGION[x] && r.indexOf(REGION[x]) >= 0); }); }
		var got = {}; function add(i, s) { if (got[i]) return; got[i] = 1; out.push([s, i]); }
		for (k = w.length; k >= 1; k--) {
			var name = w.slice(0, k).join(" "), rest = w.slice(k), full = 0, part = 0; if (name.length < 2) break;
			for (i = 0; i < this.f.length; i++) {
				var n = this.f[i]; if (n.indexOf(name) !== 0) continue;
				if (rest.length && !reg(this.raw.p[i * 4 + 2], rest)) continue;
				if (n === name) { if (full++ < max) add(i, 0); } else if (part++ < max && !(rest.length)) add(i, 1);
			}
			if (out.length) break;
		}
		out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
		return out.slice(0, max).map(function (x) { return self.row(x[1]); });
	};

	/* ---- links: /weather?lat=49.25&lon=-123.10&n=Vancouver ---- */
	function parseQuery(s) { var q = new URLSearchParams(s || ""), c = cell(q.get("lat"), q.get("lon")); if (!c) return null; return { lat: c.lat, lon: c.lon, n: cleanName(q.get("n")) || c.lat + ", " + c.lon, r: "" }; }
	function cleanName(s) { return String(s || "").replace(/[<>"\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 60); }
	function link(p) { return "https://mes.fm/weather?lat=" + p.lat + "&lon=" + p.lon + "&n=" + encodeURIComponent(p.n); }

	var api = { HR: HR, COLS: COLS, cell: cell, validCell: validCell, slim: slim, sym: sym, icon: icon, feels: feels, steps: steps, days: days, at: at, lerp: lerp, dayKey: dayKey, UNITS: UNITS, defaults: defaults, cleanUnits: cleanUnits, F: F, bft: bft, BWORD: BWORD, compass: compass, uvWord: uvWord,
		when: when, summary: summary, inside: inside, sources: sources, popSource: popSource, parsePopNws: parsePopNws, parsePopEccc: parsePopEccc, popText: popText, parseNws: parseNws, parseEccc: parseEccc, parseMet: parseMet, sortAlerts: sortAlerts, fold: fold, Towns: Towns, parseQuery: parseQuery, cleanName: cleanName, link: link };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESWx = api;
})(typeof window !== "undefined" ? window : globalThis);

/* The weather part of mes.fm/moon: turns an answer of mes.fm/api/weather (MET Norway, see api/weather.js) into the shape that page draws
   (Fahrenheit, mph, "YYYY-MM-DDTHH:00" wall-clock times at the place, WMO weather codes). Bundled with lib.js (MESWx) as /weather/js/moon-data.js
   (extra_js in build_tool_apps.py). window.MESMoonFc; pure except load() / air() / place(). Tests: node tool_apps_src/weather-tests.js */
(function (root) {
	"use strict";
	var W = root.MESWx || (typeof require !== "undefined" ? require("./lib.js") : null), HR = 36e5;
	// 68 / 69 / 83 / 84 = rain and snow mixed (WMO table 4677)
	var KIND = { clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45 }, WET = { rain: [61, 63, 65], sleet: [68, 69, 69], snow: [71, 73, 75] }, SHOWER = { rain: [80, 81, 82], sleet: [83, 84, 84], snow: [85, 85, 86] };
	function code(symbol) {
		if (!symbol) return null; var o = W.sym(symbol); if (!o.wet) return KIND[o.kind] == null ? 3 : KIND[o.kind];
		if (o.thunder) return 95; return (o.showers ? SHOWER : WET)[o.kind][o.force - 1];
	}
	function f(c) { return c == null ? null : c * 9 / 5 + 32; }
	function mph(v) { return v == null ? null : v * 2.236936; }
	/* b = the API's answer; now = ms; P(ms) = {y, mo, d, h, m, wd} at the place; up(ms) = is the Sun up there */
	function shape(b, now, P, up) {
		var past = b.past || [], st = W.steps({ rows: past.concat(b.d.rows) }, b.pop), key = function (ms) { return W.dayKey(P(ms)); }, today = key(now);
		var str = function (ms) { var p = P(ms); return W.dayKey(p) + "T" + (p.h < 10 ? "0" : "") + p.h + ":00"; };
		var cur = W.at(st, now), L = function (k) { return W.lerp(st, now, k); }, h = { time: [], tF: [], code: [], pop: [], mm: [], cloud: [], day: [], wind: [], windDir: [], feelsF: [] };
		// hour by hour for three days (six-hour steps are drawn straight between, their rain spread evenly)
		var end = Math.min(st[st.length - 1].t, now + 72 * HR), nine = null, t, x, k;
		function val(ms, name) { return W.lerp(st, ms, name); }
		for (t = st[0].t; t <= end; t += HR) {
			x = W.at(st, t); k = str(t);
			h.time.push(k); h.tF.push(f(val(t, "temp"))); h.code.push(code(x.sym)); h.pop.push(x.pop); h.mm.push(x.mm == null ? null : Math.round(x.rate * 10) / 10); h.cloud.push(val(t, "cloud"));
			h.day.push(up(t + HR / 2) ? 1 : 0); h.wind.push(mph(val(t, "wind"))); h.windDir.push(x.dir); h.feelsF.push(f(val(t, "feel")));
			// 9 am today when we know it, else (it is later in the day and nobody asked this morning) 9 am tomorrow
			if (k.slice(11, 13) === "09" && k.slice(0, 10) >= today && (!nine || nine.day > k.slice(0, 10))) nine = { day: k.slice(0, 10), x: x };
		}
		var days = W.days(st, P).filter(function (d) { return d.key >= today; }).slice(0, 7), pops = {};
		st.forEach(function (s) { if (s.pop != null) { var d = key(s.t); pops[d] = Math.max(pops[d] || 0, s.pop); } });
		function col(fn) { return days.map(fn); }
		var d0 = days[0] || {}, N = nine ? nine.x : {}, s0 = st.filter(function (s) { return key(s.t) === today; })[0], from = s0 ? P(s0.t).h : 0;   // the first hour of today we know about
		return {
			ok: true, tz: b.tz, alt: b.d.alt, stale: !!b.stale, at: b.t,
			nineDay: nine ? (nine.day === today ? 0 : 1) : null, temp9F: f(N.temp), feels9F: f(N.feel), hum9: N.hum == null ? null : N.hum, wind9: mph(N.wind), windDir9: N.dir == null ? null : N.dir,
			curTime: str(now), curTempF: f(L("temp")), feelsF: f(L("feel")), code: code(cur.sym), cloud: L("cloud"), presshPa: L("pres"), hum: L("hum"), wind: mph(L("wind")), windDir: cur.dir, gust: mph(cur.gust), isDay: up(now) ? 1 : 0, precip: cur.mm,
			hiF: f(d0.hi), loF: f(d0.lo), uvMax: d0.uv == null || from > 12 ? null : d0.uv, popMax: pops[d0.key] == null ? null : pops[d0.key], precipSum: d0.mm == null ? null : d0.mm, from: from,
			daily: { time: col(function (d) { return d.key; }), hiF: col(function (d) { return f(d.hi); }), loF: col(function (d) { return f(d.lo); }), code: col(function (d) { return code(d.sym); }), pop: col(function (d) { return pops[d.key] == null ? null : pops[d.key]; }), precip: col(function (d) { return d.mm; }), uv: col(function (d) { return d.uv; }), wind: col(function (d) { return mph(d.wind); }) },
			hourly: h
		};
	}

	/* ---- network: only mes.fm itself is asked, with the position rounded to about 1 km. The local preview has no /api: a recorded answer moved to today. ---- */
	function local() { return /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) && !/[?&]live=1/.test(location.search); }
	var rec = null;
	function sample() {
		return (rec = rec || fetch("/weather/data/sample.json").then(function (r) { return r.json(); })).then(function (j) {
			var b = JSON.parse(JSON.stringify(j)), d = Math.floor((Date.now() / HR - b.d.rows[0][0]) / 24) * 24; b.d.rows.forEach(function (r) { r[0] += d; }); (b.pop || []).forEach(function (r) { r[0] += d; }); b.t = Date.now(); return b;
		});
	}
	function get(loc, more, ms) {
		var c = W.cell(loc.lat, loc.lon); if (!c) return Promise.reject(new Error("no such place"));
		var ctl = root.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
		return fetch("/api/weather?lat=" + c.lat + "&lon=" + c.lon + more, ctl ? { signal: ctl.signal } : {}).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).finally(function () { clearTimeout(t); });
	}
	function load(loc) { return local() ? sample() : get(loc, "", 12000); }
	function air(loc) { return (local() ? sample() : get(loc, "&air=1", 20000)).then(function (b) { if (!b.air) throw new Error("no air data"); return Object.assign({ ok: true }, b.air); }); }
	var towns = null;
	// "Paris, France" -> {lat, lon, label}: the town list of mes.fm/gallery (GeoNames), searched in the browser, so what is typed stays here
	function place(q) {
		towns = towns || fetch("/gallery/data/places.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { return new W.Towns(j); }).catch(function (e) { towns = null; throw e; });
		return towns.then(function (T) { var r = T.find(q, 1)[0]; if (!r) throw new Error("not found"); return { lat: r.lat, lon: r.lon, elev: 0, tz: null, label: r.n + (r.r ? ", " + r.r : "") }; });
	}
	var api = { code: code, shape: shape, load: load, air: air, place: place };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESMoonFc = api;
})(typeof window !== "undefined" ? window : globalThis);
