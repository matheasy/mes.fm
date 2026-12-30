/* MES Clock -- pure helpers (no DOM). Browser global `CK`; node: require('./tool_apps_src/clock/lib.js'); tests: node tool_apps_src/clock-tests.js */
(function (root) {
	"use strict";
	if (!root.MESZone && typeof module !== "undefined" && module.exports) { try { require("../../mes.fm/main_js/zone-fix.js"); } catch (e) { /* the page loads it itself */ } }
	var FMT = {};
	function fmt(tz) {
		if (!FMT[tz]) FMT[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
		return FMT[tz];
	}
	function valid(tz) { try { fmt(tz); return true; } catch (e) { return false; } }
	var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
	// Places that stopped changing their clocks in 2026 (B.C., Alberta ...): the shared list in main_js/zone-fix.js (pre_js of every page that uses CK).
	// -> the IANA name to hand Intl for `tz` at `date` ("" = the browser's own zone)
	function zoneAt(tz, date) {
		if (root.MESZone) return root.MESZone.at(tz, date);
		return tz || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	}
	// wall-clock parts of `date` in time zone `tz` ("" / null = the browser's own zone)
	function partsIn(date, tz) {
		var o = {}, ms = ((date.getTime() % 1000) + 1000) % 1000;
		var f = fmt(zoneAt(tz, date));
		f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
		var h = +o.hour; if (h === 24) h = 0;
		return { y: +o.year, mo: +o.month, d: +o.day, h: h, m: +o.minute, s: +o.second, ms: ms, wd: WD[o.weekday] };
	}
	// UTC offset in minutes (east positive), from the wall clock vs the real instant
	function offsetMin(date, tz) {
		var p = partsIn(date, tz), asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.m, p.s);
		return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
	}
	function offsetLabel(min) { var sign = min < 0 ? "-" : "+", a = Math.abs(min), h = Math.floor(a / 60), m = a % 60; return "UTC" + sign + h + (m ? ":" + (m < 10 ? "0" : "") + m : ""); }
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	// "3:45:07 PM" / "15:45:07" / "3:45 PM"
	function timeText(p, h12, sec) {
		var h = p.h, suffix = "";
		if (h12) { suffix = h >= 12 ? " PM" : " AM"; h = h % 12; if (h === 0) h = 12; }
		return (h12 ? h : pad(h)) + ":" + pad(p.m) + (sec ? ":" + pad(p.s) : "") + suffix;
	}
	function angles(p, smooth) {
		var s = p.s + (smooth ? p.ms / 1000 : 0), m = p.m + s / 60, h = (p.h % 12) + m / 60;
		return { hour: h * 30, min: m * 6, sec: s * 6 };
	}
	function dayOfYear(y, mo, d) { return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 0)) / 86400000); }
	function isoWeek(y, mo, d) {
		var t = new Date(Date.UTC(y, mo - 1, d)), dow = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dow);
		return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
	}
	function city(tz) { return String(tz || "").split("/").pop().replace(/_/g, " "); }
	// "3 h ahead of", "5 h 30 min behind", "same time as"
	function diffText(minOther, minMain) {
		var d = minOther - minMain; if (d === 0) return "same time as";
		var a = Math.abs(d), h = Math.floor(a / 60), m = a % 60, s = (h ? h + " h" : "") + (h && m ? " " : "") + (m ? m + " min" : "");
		return s + (d > 0 ? " ahead of" : " behind");
	}
	function isDay(p) { return p.h >= 6 && p.h < 18; }
	var POPULAR = ["America/Vancouver", "America/Los_Angeles", "America/New_York", "America/Sao_Paulo", "Europe/London", "Europe/Paris", "Africa/Cairo", "Asia/Dubai", "Asia/Kolkata", "Asia/Bangkok", "Asia/Ho_Chi_Minh", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"];
	var CK = { zoneAt: zoneAt, valid: valid, partsIn: partsIn, offsetMin: offsetMin, offsetLabel: offsetLabel, timeText: timeText, angles: angles, dayOfYear: dayOfYear, isoWeek: isoWeek, city: city, diffText: diffText, isDay: isDay, pad: pad, POPULAR: POPULAR };
	if (typeof module !== "undefined" && module.exports) module.exports = CK; else root.CK = CK;
})(typeof window !== "undefined" ? window : globalThis);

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

/* MES Gallery: details read out of the files themselves, for the search (pure, node-tested in gallery-tests.js). Exposed as MESGalleryMeta.
   mp4 / mov: the moov box -> date, length, picture size, GPS (Apple's com.apple.quicktime.location.ISO6709 or the older (c)xyz), camera.
   heic: the EXIF block (wrapped as a small JPEG so MESExif can read it) and the picture size. xmp: keywords and stars saved by other photo programs.
   Places: nearest town of a GPS position from data/places.json (GeoNames, offline). */
var MESGalleryMeta = (function () {
	'use strict';
	function asc(u8, a, b) { var s = ''; for (var i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }
	function u32(u8, p) { return ((u8[p] << 24) >>> 0) + (u8[p + 1] << 16) + (u8[p + 2] << 8) + u8[p + 3]; }
	function u16(u8, p) { return (u8[p] << 8) + u8[p + 1]; }
	/* one box header at p: {type, size, head} (size 0 = to the end of the file) */
	function box(u8, p) {
		if (p + 8 > u8.length) return null;
		var size = u32(u8, p), head = 8;
		if (size === 1) { if (p + 16 > u8.length) return null; size = u32(u8, p + 8) * 4294967296 + u32(u8, p + 12); head = 16; }
		return { type: asc(u8, p + 4, p + 8), size: size, head: head };
	}
	/* find the moov box by reading only the box headers: read(from, to) -> Promise<Uint8Array>. Resolves to its bytes (at most max) or null. */
	function findMoov(read, fileSize, max) {
		var p = 0, n = 0;
		function next() {
			if (p + 8 > fileSize || n++ > 60) return null;
			return read(p, Math.min(fileSize, p + 16)).then(function (u) {
				var b = box(u, 0); if (!b || !/^[\x20-\x7e\xa9]{4}$/.test(b.type)) return null;
				if (b.type === 'moov') return read(p, Math.min(fileSize, p + (b.size || fileSize - p), p + (max || 12e6)));
				if (!b.size || b.size < b.head) return null;
				p += b.size; return next();
			});
		}
		return Promise.resolve(next());
	}
	function parse6709(s) { var m = /([+-]\d{1,3}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)/.exec(s || ''); if (!m) return null; var la = +m[1], lo = +m[2]; return Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0) ? [la, lo] : null; }
	/* moov bytes -> {taken (ms, 0 = unknown), dur (s), w, h, gps: [lat, lon] | null, cam} */
	function mp4Meta(u8) {
		var out = { taken: 0, dur: 0, w: 0, h: 0, gps: null, cam: '' }, keys = [], CONT = { moov: 1, trak: 1, mdia: 1, udta: 1 };
		function walk(p, end) {
			var guard = 0;
			while (p + 8 <= end && guard++ < 4000) {
				var b = box(u8, p); if (!b) return;
				var size = b.size || end - p, q = p + b.head, e = Math.min(end, p + size); if (size < b.head) return;
				if (b.type === 'mvhd') {
					var v = u8[q], ct = v === 1 ? u32(u8, q + 4) * 4294967296 + u32(u8, q + 8) : u32(u8, q + 4), ts = v === 1 ? u32(u8, q + 20) : u32(u8, q + 12), d = v === 1 ? u32(u8, q + 24) * 4294967296 + u32(u8, q + 28) : u32(u8, q + 16);
					if (ct > 2082844800) { var t = (ct - 2082844800) * 1000; if (t > 0 && t < 4102444800000) out.taken = t; }
					if (ts) out.dur = d / ts;
				} else if (b.type === 'tkhd') {
					var o = q + (u8[q] === 1 ? 88 : 76), w = u32(u8, o) / 65536, h = u32(u8, o + 4) / 65536, mx = q + (u8[q] === 1 ? 52 : 40), rot = u32(u8, mx) === 0 && u32(u8, mx + 4) !== 0;
					if (w > 0 && h > 0 && w * h > out.w * out.h) { out.w = Math.round(rot ? h : w); out.h = Math.round(rot ? w : h); }
				} else if (b.type === '\xa9xyz') { if (!out.gps) out.gps = parse6709(asc(u8, q + 4, q + 4 + u16(u8, q))); }
				else if (b.type === 'loci') { var z = q + 6; while (z < e && u8[z]) z++; z += 2; if (z + 8 <= e) { var sg = function (n) { return n > 2147483647 ? (n - 4294967296) / 65536 : n / 65536; }, lo2 = sg(u32(u8, z)), la2 = sg(u32(u8, z + 4)); if (!out.gps && Math.abs(la2) <= 90 && Math.abs(lo2) <= 180 && (la2 || lo2)) out.gps = [la2, lo2]; } }
				else if (b.type === 'meta') { var full = asc(u8, q + 4, q + 8) === 'hdlr' ? 0 : 4; walk(q + full, e); }
				else if (b.type === 'keys') { var n = u32(u8, q + 4), k = q + 8; keys = [null]; for (var i = 0; i < n && k + 8 <= e; i++) { var ks = u32(u8, k); if (ks < 8) break; keys.push(asc(u8, k + 8, k + ks)); k += ks; } }
				else if (b.type === 'ilst') {
					var x = q; while (x + 8 <= e) {
						var is = u32(u8, x), id = u32(u8, x + 4); if (is < 8) break;
						var name = keys[id] || '', db = box(u8, x + 8);
						if (db && db.type === 'data') {
							var val = asc(u8, x + 24, Math.min(x + is, x + 24 + 300));
							if (/location\.ISO6709$/.test(name)) out.gps = parse6709(val) || out.gps;
							else if (/creationdate$/.test(name)) { var iso = Date.parse(val.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')); if (iso) out.taken = iso; }
							else if (/\.model$/.test(name)) out.cam = (out.cam.replace(/ .*/, '') + ' ' + val).trim();
							else if (/\.make$/.test(name)) out.cam = (val + ' ' + out.cam).trim();
						}
						x += is;
					}
				} else if (CONT[b.type]) walk(q, e);
				p += size;
			}
		}
		walk(0, u8.length);
		return out;
	}
	/* HEIC / HEIF: EXIF TIFF block found by its header, returned as a tiny JPEG (ArrayBuffer) that MESExif.parse understands; null when there is none */
	function heicExif(u8) {
		for (var i = 0; i + 20 < u8.length; i++) {
			if (u8[i] !== 0x45 || u8[i + 1] !== 0x78 || u8[i + 2] !== 0x69 || u8[i + 3] !== 0x66 || u8[i + 4] || u8[i + 5]) continue;   // "Exif\0\0"
			var t = i + 6, le = u8[t] === 0x49 && u8[t + 1] === 0x49 && u8[t + 2] === 0x2A, be = u8[t] === 0x4D && u8[t + 1] === 0x4D && u8[t + 3] === 0x2A;
			if (!le && !be) continue;
			var body = u8.subarray(i, Math.min(u8.length, i + 65500)), out = new Uint8Array(body.length + 8), len = body.length + 2;
			out[0] = 0xFF; out[1] = 0xD8; out[2] = 0xFF; out[3] = 0xE1; out[4] = len >> 8; out[5] = len & 255; out.set(body, 6); out[body.length + 6] = 0xFF; out[body.length + 7] = 0xD9;
			return out.buffer;
		}
		return null;
	}
	/* the biggest ispe box = the whole picture (the others are its tiles and the thumbnail); irot turns it */
	function heicSize(u8) {
		var w = 0, h = 0, turn = false, lim = Math.min(u8.length, 200000);
		for (var i = 4; i + 16 < lim; i++) {
			if (u8[i] === 0x69 && u8[i + 1] === 0x73 && u8[i + 2] === 0x70 && u8[i + 3] === 0x65) { var a = u32(u8, i + 8), b = u32(u8, i + 12); if (a < 100000 && b < 100000 && a * b > w * h) { w = a; h = b; } }
			else if (u8[i] === 0x69 && u8[i + 1] === 0x72 && u8[i + 2] === 0x6F && u8[i + 3] === 0x74 && u32(u8, i - 4) === 9) turn = !!(u8[i + 4] & 1);
		}
		return w ? { w: turn ? h : w, h: turn ? w : h, o: 1 } : null;
	}
	function unx(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim(); }
	function utf8(u8, a, b) { try { return new TextDecoder('utf-8').decode(u8.subarray(a, b)); } catch (e) { return asc(u8, a, b); } }
	/* keywords (dc:subject, digiKam / Lightroom hierarchies' last part) and stars (xmp:Rating) that other programs saved in the file */
	function xmpInfo(u8) {
		var a = -1, i;
		for (i = 0; i + 10 < u8.length; i++) if (u8[i] === 0x3C && u8[i + 1] === 0x78 && u8[i + 2] === 0x3A && u8[i + 3] === 0x78 && u8[i + 4] === 0x6D && u8[i + 5] === 0x70) { a = i; break; }   // <x:xmp
		if (a < 0) return null;
		var s = utf8(u8, a, Math.min(u8.length, a + 262144)), end = s.indexOf('</x:xmpmeta>'), tags = [], m; if (end > 0) s = s.slice(0, end);
		var sub = /<dc:subject>([\s\S]*?)<\/dc:subject>/.exec(s); if (sub) { var re = /<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/g; while ((m = re.exec(sub[1])) && tags.length < 60) { var t = unx(m[1]); if (t && tags.indexOf(t) < 0) tags.push(t); } }
		var r = /xmp:Rating(?:="|>)(-?\d)/.exec(s), rating = r ? Math.max(0, Math.min(5, +r[1])) : 0;
		return tags.length || rating ? { tags: tags, r: rating } : null;
	}

	/* ---- places ---- */
	/* raw = data/places.json. Towns are put in 1-degree cells so a lookup looks at a handful, not 32,000. */
	function Places(raw) {
		this.raw = raw; this.names = raw.n.split('\n'); this.cells = {};
		for (var i = 0; i < this.names.length; i++) { var k = cell(raw.p[i * 4] / 100, raw.p[i * 4 + 1] / 100); (this.cells[k] = this.cells[k] || []).push(i); }
	}
	function cell(la, lo) { return Math.floor(la) + ',' + ((Math.floor(lo) + 540) % 360 - 180); }
	function km(a, b, c, d) { var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2), h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
	/* {city, admin, country, cc, km}: the town within 60 km that pulls hardest (near and big: the Eiffel Tower is Paris, not its 16th district); farther out (up to about 300 km) only the region and country; null in the open sea */
	Places.prototype.at = function (la, lo) {
		var best = -1, bd = 1e9, bw = 1e9, near = 1e9, ring, x, y, R = Math.cos(la * Math.PI / 180) < 0.35 ? 6 : 3;
		for (ring = 0; ring <= R; ring++) {
			for (y = -ring; y <= ring; y++) for (x = -ring; x <= ring; x++) {
				if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
				var c = this.cells[cell(la + y, lo + x)] || [];
				for (var j = 0; j < c.length; j++) { var q = c[j] * 4, d = km(la, lo, this.raw.p[q] / 100, this.raw.p[q + 1] / 100), w = d / Math.sqrt(this.raw.p[q + 3]); if (d < near) near = d; if (w < bw && d <= 60 || best < 0 || (bd > 60 && d < bd)) { if (!(bd <= 60 && d > 60)) { bw = w; bd = d; best = c[j]; } } }
			}
			if (best >= 0 && ring >= 1 && near < ring * 60) break;
		}
		if (best < 0 || bd > 330) return null;
		var ad = this.raw.a[this.raw.p[best * 4 + 2]], co = this.raw.c[ad[1]];
		return { city: bd <= 60 ? this.names[best] : '', admin: ad[0], country: co[1], cc: co[0], km: Math.round(bd) };
	};
	/* a town by name (for "near Paris"): the biggest one, because the list is sorted by size */
	Places.prototype.find = function (name) {
		var f = fold(name); if (!this.idx) { this.idx = {}; for (var i = this.names.length - 1; i >= 0; i--) this.idx[fold(this.names[i])] = i; }
		var k = this.idx[f]; if (k == null) return null;
		var ad = this.raw.a[this.raw.p[k * 4 + 2]]; return { name: this.names[k], lat: this.raw.p[k * 4] / 100, lon: this.raw.p[k * 4 + 1] / 100, country: this.raw.c[ad[1]][1] };
	};
	function fold(s) { s = String(s || '').toLowerCase(); try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {} return s; }

	return { box: box, findMoov: findMoov, mp4Meta: mp4Meta, parse6709: parse6709, heicExif: heicExif, heicSize: heicSize, xmpInfo: xmpInfo, Places: Places, km: km };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESGalleryMeta;

/* MES Weather page (mes.fm/weather and the app). Maths and words: lib.js (MESWx); clock maths: clock/lib.js (CK); nearest town: gallery/meta.js
   (MESGalleryMeta.Places); Moon: /moon/js/astronomy.browser.min.js + /moon/js/moon-phase.js, shared with mes.fm/moon.
   The browser keeps places, units and the last forecasts in localStorage mes-weather:v1 / :fc. Positions are rounded to about 1 km before anything
   leaves the browser, and the address bar is cleaned at once, so no position reaches the visit counter (main_js/track.js drops the query too). */
(function () {
	"use strict";
	var root = document.getElementById("wx"); if (!root) return;
	var W = window.MESWx, F = W.F, HR = W.HR, $ = function (id) { return document.getElementById(id); };
	var KEY = "mes-weather:v1", FKEY = KEY + ":fc", HOST = window.MESWeatherHost || {}, DATA = HOST.data || "/weather/data/", TOWNS = HOST.towns || "/gallery/data/places.json";
	var LOCAL = !HOST.api && (/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) && !/[?&]live=1/.test(location.search) || /[?&]mock=1/.test(location.search));
	function rd(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
	function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function place(p) { var c = p && W.cell(p.lat, p.lon); return c ? { lat: c.lat, lon: c.lon, n: W.cleanName(p.n) || c.lat + ", " + c.lon, r: W.cleanName(p.r) } : null; }

	var TZ = ""; try { TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* the language decides */ }
	// S.up = the units the person picked themselves; until then they follow where the device's clock is (before 2026-12-22 a guess was saved as if picked)
	var S = rd(KEY, {}); S.up = S.up && typeof S.up === "object" ? S.up : {}; if (S.u) Object.keys(S.u).forEach(function (k) { if (!S.up[k]) delete S.u[k]; });
	var U = W.cleanUnits(S.u, navigator.language, TZ), FC = rd(FKEY, {});
	S.places = (Array.isArray(S.places) ? S.places : []).map(place).filter(Boolean).slice(0, 20);
	S.cur = place(S.cur); S.metric = S.metric || "temp"; S.range = S.range || "48"; S.lay = Object.assign({ days: "", tbl: "down" }, S.lay);
	function save() { S.u = U; wr(KEY, S); }
	function key(p) { return W.cell(p.lat, p.lon).key; }

	var cur = null, M = null, day = null, cursor = null, busy = 0, guess = false;   // M = the model of the shown forecast

	/* ---- small helpers ---- */
	function toast(t) { var e = document.createElement("div"); e.className = "tu-toast"; e.textContent = t; (document.fullscreenElement || document.body).appendChild(e); requestAnimationFrame(function () { e.classList.add("tu-toast--show"); }); setTimeout(function () { e.remove(); }, 2600); }
	/* a temperature on a tile: in "both" the °F goes small under (or beside) the °C */
	function dg(c, cls) { if (U.temp !== "b") return F.deg(c, U); return F.deg(c, { temp: "c" }) + '<small class="wx-f2' + (cls ? " " + cls : "") + '">' + F.degF(c) + "</small>"; }
	function say(t) { var m = $("wx-msg"); m.hidden = !t; m.textContent = t || ""; }
	function P(ms) { return window.CK.partsIn(new Date(ms), M ? M.tz : ""); }
	function clock(ms) { return ms == null ? "–" : F.hour(P(ms), U); }
	var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	function dayName(d) { var k = W.dayKey(P(Date.now())); if (d.key === k) return "Today"; if (d.key === W.dayKey(P(Date.now() + 864e5)) && d.key !== k) return "Tomorrow"; return WD[d.wd]; }
	function arrow(dir) { return dir == null ? "" : '<svg class="wx-arrow" viewBox="0 0 20 20" aria-hidden="true"><path transform="rotate(' + Math.round(dir + 180) + ' 10 10)" d="M10 2l5.500 15-5.500-3.500L4.500 17Z" fill="currentColor"/></svg>'; }

	/* ---- loading ---- */
	function url(c) { return (HOST.api || "") + "/api/weather?lat=" + c.lat + "&lon=" + c.lon; }
	function sample(p) {   // the local preview has no /api: a recorded forecast, moved to today
		return fetch(DATA + "sample.json").then(function (r) { return r.json(); }).then(function (b) {
			var d = Math.floor((Date.now() / HR - b.d.rows[0][0]) / 24) * 24; b.d.rows.forEach(function (r) { r[0] += d; }); (b.pop || []).forEach(function (r) { r[0] += d; });
			b.t = Date.now(); b.next = b.t + 30 * 60e3; b.sample = true; b.lat = p.lat; b.lon = p.lon; b.al.forEach(function (a) { a.on = a.on && a.on + d * HR; a.off = a.off && a.off + d * HR; }); return b;
		});
	}
	function ask(p) {
		if (LOCAL) return sample(p);
		var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 20000);
		return fetch(url(W.cell(p.lat, p.lon)), ctl ? { signal: ctl.signal, referrerPolicy: "no-referrer" } : {}).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; }); }).finally(function () { clearTimeout(t); });
	}
	function keep(p, b) {
		FC[key(p)] = b; var ks = Object.keys(FC).sort(function (a, b) { return FC[b].t - FC[a].t; }), mine = {}; S.places.concat([p]).forEach(function (q) { mine[key(q)] = 1; });
		ks.forEach(function (k, i) { if (i >= 21 || (!mine[k] && i >= 4)) delete FC[k]; });
		if (!wr(FKEY, FC)) { FC = {}; FC[key(p)] = b; wr(FKEY, FC); }
	}
	function open(p, opt) {
		p = place(p); if (!p) return; opt = opt || {};
		var moved = !cur || key(cur) !== key(p); cur = p; guess = !!opt.guess; if (!opt.guess) { S.cur = p; save(); }
		$("wx-name").textContent = p.n; $("wx-region").textContent = p.r;
		if (moved) { day = null; cursor = null; say(opt.guess ? "Showing " + p.n + ", a guess from your time zone. Search your town above, or press the pin (Where I am)." : ""); }
		var old = FC[key(p)]; paintSaved();
		if (old) show(old); else { M = null; $("wx-cols").classList.add("is-old"); $("wx-cols").setAttribute("aria-busy", "true"); $("wx-ago").textContent = "Getting the forecast…"; }
		if (!old || Date.now() >= old.next || opt.force) load(p, opt.force);
	}
	function load(p, byHand) {
		var my = ++busy; $("wx-refresh").disabled = true;
		ask(p).then(function (b) {
			if (!b || !b.d || !b.d.rows) throw new Error("The answer was not a forecast.");
			keep(p, b); if (my !== busy) return; $("wx-refresh").disabled = false; show(b); if (byHand) toast("Up to date");
		}).catch(function (e) {
			if (my !== busy) return; $("wx-refresh").disabled = false;
			var old = FC[key(p)], off = navigator.onLine === false, why = off ? "You are offline." : e && e.message && !/fetch|abort|load failed|network|json|token/i.test(e.message) ? e.message : "The forecast could not be loaded.";
			if (old) { say(why + " This is the forecast saved " + ago(old.t) + "."); paintAgo(); }
			else { say(why + " Try again in a minute."); $("wx-ago").textContent = ""; $("wx-now").innerHTML = '<p class="wx-wait">No forecast to show yet.</p>'; ["wx-words", "wx-sky", "wx-chartcard", "wx-days"].forEach(function (i) { $(i).hidden = true; }); $("wx-alerts").innerHTML = ""; $("wx-cols").classList.remove("is-old"); $("wx-cols").setAttribute("aria-busy", "false"); }
		});
	}
	function ago(t) { var m = Math.max(0, Math.round((Date.now() - t) / 60e3)); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; }

	/* ---- the model ---- */
	function show(b) {
		var fresh = !M || M.b !== b; M = { b: b, tz: window.CK.valid(b.tz) ? b.tz : "UTC" };
		M.st = W.steps(b.d, b.pop); M.hasPop = M.st.some(function (x) { return x.pop != null; }); M.days = W.days(M.st, P); M.end = M.st[M.st.length - 1].t; M.sun = sunTimes();
		if (day && !M.days.some(function (d) { return d.key === day; })) day = null;
		if (Date.now() - b.t < 45 * 60e3 && !b.stale && !guess && fresh) say(b.sample ? "Local preview: a recorded forecast, not today's weather." : "");
		if (b.stale) say("The forecast service is slow to answer right now, so this is the last forecast we have.");
		$("wx-cols").classList.remove("is-old"); $("wx-cols").setAttribute("aria-busy", "false"); paint();
	}
	function sunTimes() {   // rise and set for each day shown, and the nights in between
		var A = window.Astronomy, out = { days: {}, nights: [] }; if (!A || !cur) return out;
		var ob = new A.Observer(cur.lat, cur.lon, 0), t0 = Math.min(M.st[0].t, Date.now()) - 864e5, ev = [];
		function run(body, dir) { var a = [], t = new Date(t0), i; for (i = 0; i < 13; i++) { var r = null; try { r = A.SearchRiseSet(body, ob, dir, t, 1.6); } catch (e) { /* polar day or night */ } if (r) { a.push(+r.date); t = new Date(+r.date + 60e3); } else t = new Date(+t + 1.500 * 864e5); if (+t > M.end + 864e5) break; } return a; }
		out.rise = run(A.Body.Sun, 1); out.set = run(A.Body.Sun, -1); out.mrise = run(A.Body.Moon, 1); out.mset = run(A.Body.Moon, -1);
		out.set.forEach(function (s) { var r = out.rise.filter(function (x) { return x > s; })[0]; if (r && r - s < 864e5) out.nights.push([s, r]); });
		if (out.rise.length && (!out.set.length || out.rise[0] < out.set[0])) out.nights.unshift([out.rise[0] - 12 * HR, out.rise[0]]);
		if (!out.rise.length && !out.set.length) { var e = A.Equator(A.Body.Sun, new Date(), ob, true, true); out.polar = A.Horizon(new Date(), ob, e.ra, e.dec, "normal").altitude > 0 ? "day" : "night"; if (out.polar === "night") out.nights.push([t0, M.end + 864e5]); }
		return out;
	}
	function isNight(ms) { return M.sun.nights.some(function (n) { return ms >= n[0] && ms < n[1]; }); }
	function on(list, ms) { var k = W.dayKey(P(ms)); return (list || []).filter(function (t) { return W.dayKey(P(t)) === k; })[0]; }

	/* ---- painting ---- */
	function paint() { paintSaved(); paintAlerts(); paintNow(); paintWords(); paintSky(); paintTabs(); paintDays(); paintHours(); draw(); paintTable(); paintAgo(); paintUnits(); tell(); }
	/* the apps: the menu bar, the tray and the home-screen widget show the same place (weather-app/, desktop-shell/apps/weather/) */
	function tell() { if (HOST.shown && M && cur) try { HOST.shown({ place: cur, places: S.places, guess: guess, units: U, b: M.b, st: M.st, tz: M.tz, night: isNight, words: M.words, fc: function (p) { return FC[key(p)]; } }); } catch (e) { /* the page goes on without */ } }
	function paintSaved() {
		var on_ = cur && S.places.some(function (p) { return key(p) === key(cur); }), st = $("wx-star");
		st.setAttribute("aria-pressed", String(!!on_)); st.textContent = on_ ? "★ Saved" : "☆ Save place";
		$("wx-saved").innerHTML = S.places.map(function (p, i) {
			var b = FC[key(p)], t = "";
			if (b && Date.now() - b.t < 6 * HR) { var s = W.steps(b.d); t = " <b>" + F.deg(W.lerp(s, Date.now(), "temp"), U.temp === "b" ? { temp: "c" } : U) + "</b>"; }
			return '<span class="wx-pl' + (cur && key(p) === key(cur) ? " is-on" : "") + '"><button type="button" data-go="' + i + '">' + esc(p.n) + t + '</button><button type="button" data-rm="' + i + '" aria-label="Remove ' + esc(p.n) + '">✕</button></span>';
		}).join("");
	}
	function paintAlerts() {
		var now = Date.now(), C = ["Notice", "Take care", "Serious", "Extreme"];
		var had = {}; $("wx-alerts").querySelectorAll("details[open]").forEach(function (d) { had[d.dataset.id] = 1; });
		var bad = Object.keys(M.b.as || {}).filter(function (k) { return M.b.as[k] === "error"; });
		$("wx-alerts").innerHTML = (M.b.al || []).filter(function (a) { return !a.off || a.off > now; }).map(function (a) {
			var t = (a.on && a.on > now ? "from " + stamp(a.on) + " " : "") + (a.off ? "until " + stamp(a.off) : "");
			return '<details class="wx-al" style="--wx-sev:var(--wx-sev' + a.sev + ')" data-id="' + esc(a.id) + '"' + (had[a.id] ? " open" : "") + "><summary><i>⚠︎ " + C[a.sev] + ":</i> " + esc(a.ev) + "<small>" + esc(t) + " · " + esc(a.src) + '</small></summary><div>' + esc(a.text) + (a.tip ? "\n\n" + esc(a.tip) : "") + (a.area ? "\n\nArea: " + esc(a.area) : "") + '\n<a href="' + esc(a.url) + '" target="_blank" rel="noopener">Official warnings page</a></div></details>';
		}).join("") + (bad.length ? '<p class="wx-msg">Official warnings could not be checked just now. Look at your national weather service if the weather looks bad.</p>' : "");
	}
	function stamp(ms) { var p = P(ms), n = P(Date.now()); return (p.d === n.d && p.mo === n.mo ? "" : WD[p.wd] + " ") + F.hour({ h: p.h, m: p.m }, U); }
	var SKY = { day: ["#17609f", "#2b74b8"], night: ["#131b33", "#2a3763"], grey: ["#46566a", "#586a80"], wet: ["#2f4358", "#46607a"], snow: ["#456079", "#56728e"], fog: ["#55616f", "#66727f"] };
	function paintNow() {
		var now = Date.now(), x = W.at(M.st, now), t = W.lerp(M.st, now, "temp"), fl = W.lerp(M.st, now, "feel"), s = W.sym(x.sym), n = isNight(now), pr = W.lerp(M.st, now, "pres"), p3 = W.lerp(M.st, now + 3 * HR, "pres");
		var bg = s.wet ? (s.kind === "snow" ? SKY.snow : SKY.wet) : s.kind === "fog" ? SKY.fog : n ? SKY.night : s.kind === "cloudy" ? SKY.grey : SKY.day;
		var el = $("wx-now"); el.style.setProperty("--wx-h1", bg[0]); el.style.setProperty("--wx-h2", bg[1]);
		var d = M.days.filter(function (q) { return q.key === W.dayKey(P(now)); })[0];
		if (!d || d.part) { d = { hi: -99, lo: 99 }; M.st.forEach(function (q) { if (q.t + q.hrs * HR > now && q.t < now + 24 * HR) { d.hi = Math.max(d.hi, q.temp); d.lo = Math.min(d.lo, q.temp); } }); d.next = true; }
		function f(l, v) { return "<div><span>" + l + "</span><b>" + v + "</b></div>"; }
		el.innerHTML = '<div class="wx-big">' + W.icon(x.sym, 92) + '<span class="wx-t">' + dg(t) + '</span><span class="wx-bigr"><b>' + s.text + "</b>Feels like " + F.deg(fl, U) + (d.hi < -90 ? "" : "<br>" + (d.next ? "Next 24 h: " + F.deg(d.lo, U) + " to " + F.deg(d.hi, U) : "High " + F.deg(d.hi, U) + ", low " + F.deg(d.lo, U))) + "</span></div>" +
			'<div class="wx-facts">' + f("Wind", arrow(x.dir) + " " + F.wind(x.wind, U)) + f(W.BWORD[W.bft(x.wind)], "from " + W.compass(x.dir)) + f("Humidity", Math.round(x.hum) + "%") + f("Pressure", F.pres(pr, U) + (p3 - pr > 1 ? " ↑" : p3 - pr < -1 ? " ↓" : "")) +
			f("Cloud", Math.round(x.cloud) + "%") + f("Dew point", F.deg(x.dew, U)) + (x.uv != null ? f("UV now", (Math.round(x.uv * 10) / 10) + ", " + W.uvWord(x.uv)) : "") + f("Local time", clock(now)) + "</div>";
	}
	function paintWords() {
		var s = W.summary(M.st, M.days, Date.now(), P, U), e = $("wx-words"); e.hidden = false; M.words = s;
		e.innerHTML = "<ul>" + s.lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" + (s.tips.length ? '<div class="wx-tips">' + s.tips.map(function (t) { return "<span>" + t[0] + " " + esc(t[1]) + "</span>"; }).join("") + "</div>" : "");
	}
	function paintSky() {
		var A = window.Astronomy, MP = window.MESMoonPhase, e = $("wx-sky"), now = Date.now(); if (!A || !MP) { e.hidden = true; return; }
		e.hidden = false; var r = on(M.sun.rise, now), s = on(M.sun.set, now), m = MP.now(A, new Date(now)), len = r && s && s > r ? s - r : null;
		function b(l, v) { return "<div><span>" + l + "</span><b>" + v + "</b></div>"; }
		var hm = function (ms) { return Math.floor(ms / HR) + " h " + Math.round((ms % HR) / 60e3) + " min"; }, dt = function (d) { if (!d) return ""; var p = P(+d); return WD[p.wd] + " " + p.d + " " + MO[p.mo - 1]; };
		var next = m.full && m["new"] ? (m.full < m["new"] ? "Full Moon " + dt(m.full) : "New Moon " + dt(m["new"])) : "";
		e.innerHTML = (M.sun.polar ? "<p>The Sun " + (M.sun.polar === "day" ? "does not set" : "does not rise") + " here at the moment.</p>" : "") + '<div class="wx-sun">' + b("Sunrise", clock(r)) + b("Sunset", clock(s)) + b("Daylight", len ? hm(len) : "–") + "</div>" +
			'<div class="wx-moon">' + MP.svg(m.lit, m.wax, 46) + "<div><b>" + m.name + "</b>, " + Math.round(m.lit * 100) + "% lit<br>Up " + clock(on(M.sun.mrise, now)) + ", down " + clock(on(M.sun.mset, now)) + (next ? "<br>" + next : "") + ' · <a href="' + (HOST.site || "") + '/moon"' + (HOST.site ? ' target="_blank" rel="noopener"' : "") + ">tonight's sky</a></div></div>";
	}

	/* ---- chart ---- */
	var MET = {
		temp: { t: "Temperature", c: "temp", k: "temp", v: function (x) { return U.temp === "f" ? x * 1.8 + 32 : x; }, f: function (x) { return F.deg(x, U); }, k2: "feel", c2: "feel", n2: "feels like" },
		rain: { t: "Rain", c: "rain", k: "rate", bars: true, v: function (x) { return F.rainN(x, U); }, f: function (x) { return F.rain(x, U); }, unit: function () { return U.rain + " per hour"; }, min: 0, top: function () { return U.rain === "in" ? 0.08 : 2; } },
		pop: { t: "Chance of rain", c: "rain", k: "pop", bars: true, pct: true, v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100, unit: function () { return "% chance of rain or snow"; } },
		wind: { t: "Wind", c: "wind", k: "wind", v: function (x) { return F.windN(x, U); }, f: function (x, s) { return F.wind(x, U) + (s ? " from " + W.compass(s.dir) : ""); }, unit: function () { return W.UNITS.wind[U.wind]; }, min: 0, top: function () { return F.windN(6, U); }, k2: "gust", c2: "feel", n2: "gusts" },
		pres: { t: "Pressure", c: "pres", k: "pres", v: function (x) { return F.presN(x, U); }, f: function (x) { return F.pres(x, U); }, unit: function () { return W.UNITS.pres[U.pres]; }, span: function () { return U.pres === "inhg" ? 0.3 : 10; } },
		uv: { t: "UV", c: "uv", k: "uv", v: function (x) { return x; }, f: function (x) { return (Math.round(x * 10) / 10) + " (" + W.uvWord(x) + ", clear sky)"; }, min: 0, top: function () { return 4; }, area: true },
		hum: { t: "Humidity", c: "hum", k: "hum", v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100 },
		cloud: { t: "Cloud", c: "cloud", k: "cloud", v: function (x) { return x; }, f: function (x) { return Math.round(x) + "%"; }, min: 0, max: 100, area: true }
	};
	if (!MET[S.metric]) S.metric = "temp";
	function paintTabs() {
		$("wx-chartcard").hidden = false;
		$("wx-metrics").innerHTML = Object.keys(MET).filter(function (k) { return k !== "pop" || M.hasPop; }).map(function (k) { return '<button type="button" data-m="' + k + '" aria-pressed="' + (k === S.metric) + '">' + MET[k].t + "</button>"; }).join("");
		var D = day && M.days.filter(function (d) { return d.key === day; })[0];
		$("wx-ranges").innerHTML = [["24", "24 hours"], ["48", "2 days"], ["all", "All days"]].map(function (r) { return '<button type="button" data-r="' + r[0] + '" aria-pressed="' + (!day && S.range === r[0]) + '">' + r[1] + "</button>"; }).join("") + (D ? '<button type="button" data-r="day" aria-pressed="true">' + dayName(D) + " ✕</button>" : "");
	}
	function span() {
		var now = Date.now(), a = Math.max(M.st[0].t, Math.floor(now / HR) * HR), D = day && M.days.filter(function (d) { return d.key === day; })[0];
		if (D) return [Math.max(M.st[0].t, D.t0), Math.min(M.end, Math.max(D.t1, D.t0 + 6 * HR))];
		return [a, Math.min(M.end, S.range === "24" ? a + 24 * HR : S.range === "48" ? a + 48 * HR : M.end)];
	}
	function nice(lo, hi, n) { var r = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log(r) / Math.LN10)), m = r / p, s = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; return s; }
	var G = null;
	/* the filled chart gets all the height the buttons and the hours leave */
	function room() { var c = $("wx-chartcard"), st = getComputedStyle(c), n = c.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom); [].forEach.call(c.children, function (e) { if (e === ch || !e.offsetHeight) return; var m = getComputedStyle(e); n -= e.offsetHeight + parseFloat(m.marginTop) + parseFloat(m.marginBottom); }); return n - 6; }
	function draw() {
		if (!M) return; var box = $("wx-chart"), w = Math.round(box.clientWidth); if (w < 50) return;
		var fill = $("wx-view").classList.contains("mes-pfill"), big = $("wx-chartcard").classList.contains("mes-pfill"), h = Math.round(big ? Math.max(150, room()) : fill ? Math.max(170, Math.min(window.innerHeight * 0.4, 420)) : w < 460 ? 190 : 230);
		if (S.metric === "pop" && !M.hasPop) S.metric = "rain";
		var m = MET[S.metric], R = span(), L = 44, T = 14, B = 34, both = S.metric === "temp" && U.temp === "b", x0 = L, x1 = w - (both ? 40 : 8), y0 = h - B, X = function (t) { return x0 + (t - R[0]) / (R[1] - R[0]) * (x1 - x0); };
		var pts = M.st.filter(function (s) { return s.t >= R[0] - 6 * HR && s.t <= R[1] + 6 * HR && s[m.k] != null; }), inn = pts.filter(function (s) { return s.t >= R[0] && s.t <= R[1]; });
		var vals = []; inn.forEach(function (s) { vals.push(m.v(s[m.k])); if (m.k2 && s[m.k2] != null) vals.push(m.v(s[m.k2])); });
		if (!vals.length) { box.innerHTML = '<p class="wx-wait">' + (S.metric === "uv" ? "The source gives UV for the next two to three days only. Pick an earlier day." : "No numbers for this stretch.") + "</p>"; $("wx-read").innerHTML = ""; G = null; return; }
		var lo = m.min != null ? m.min : Math.min.apply(0, vals), hi = m.max != null ? m.max : Math.max.apply(0, vals);
		if (m.top) hi = Math.max(hi, m.top()); if (m.span && hi - lo < m.span()) { var mid = (hi + lo) / 2; lo = mid - m.span() / 2; hi = mid + m.span() / 2; }
		if (S.metric === "temp" && hi - lo < 6) { hi += 3; lo -= 3; }
		var st = nice(lo, hi, 4); if (m.min == null) lo = Math.floor(lo / st) * st; hi = m.max != null ? m.max : Math.ceil(hi / st - 1e-9) * st;
		var Y = function (v) { return y0 - (v - lo) / (hi - lo) * (y0 - T); }, s = "", v, dec = st < 0.1 ? 2 : st < 1 ? 1 : 0;
		M.sun.nights.forEach(function (n) { var a = Math.max(n[0], R[0]), b = Math.min(n[1], R[1]); if (b > a) s += '<rect x="' + X(a).toFixed(1) + '" y="' + T + '" width="' + (X(b) - X(a)).toFixed(1) + '" height="' + (y0 - T) + '" style="fill:var(--wx-dark)"/>'; });
		for (v = lo; v <= hi + st / 100; v += st) s += '<path d="M' + x0 + " " + Y(v).toFixed(1) + "H" + x1 + '" style="stroke:var(--wx-line)" stroke-width="1"/><text x="' + (x0 - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + (Math.abs(v) < 1e-9 ? 0 : v).toFixed(dec).replace("-", "−") + (S.metric === "temp" ? "°" : "") + "</text>" + (both ? '<text x="' + (x1 + 6) + '" y="' + (Y(v) + 4).toFixed(1) + '">' + F.degF(v) + "</text>" : "");
		if (S.metric === "temp") { var z = m.v(0); if (z > lo && z < hi) s += '<path d="M' + x0 + " " + Y(z).toFixed(1) + "H" + x1 + '" style="stroke:var(--wx-rain)" stroke-width="1" stroke-dasharray="2 4"/>'; }
		if (m.unit) s += '<text x="' + (x0 + 6) + '" y="' + (T + 12) + '">' + m.unit() + "</text>";
		// time axis: hours, and day names under them
		var hrs = (R[1] - R[0]) / HR, px = (x1 - x0) / hrs, every = [1, 2, 3, 6, 12, 24].filter(function (q) { return q * px >= (U.clock === "12" ? 46 : 42); })[0] || 48, lastD = "", dayX = [];
		for (var t = Math.ceil(R[0] / HR) * HR; t <= R[1]; t += HR) {
			var p = P(t), k = W.dayKey(p);
			if (k !== lastD) { dayX.push([X(t), WD[p.wd] + (hrs > 60 ? "" : " " + p.d)]); if (lastD) s += '<path d="M' + X(t).toFixed(1) + " " + T + "V" + (y0 + 4) + '" style="stroke:var(--wx-mut)" stroke-width="1" opacity=".55"/>'; lastD = k; }
			if (every < 24 && p.h % every === 0 && p.m === 0 && X(t) < x1 - 12) s += '<text x="' + X(t).toFixed(1) + '" y="' + (y0 + 15) + '" text-anchor="middle">' + (U.clock === "24" ? (p.h < 10 ? "0" : "") + p.h : (p.h % 12 || 12) + (p.h < 12 ? "am" : "pm")) + "</text>";
		}
		dayX.forEach(function (d, i) { var nx = i + 1 < dayX.length ? dayX[i + 1][0] : x1; if (nx - d[0] > 26) s += '<text class="wx-dn" x="' + ((d[0] + nx) / 2).toFixed(1) + '" y="' + (h - 4) + '" text-anchor="middle">' + d[1] + "</text>"; });
		var col = "var(--wx-" + m.c + ")", clip = "wxclip"; s += '<clipPath id="' + clip + '"><rect x="' + x0 + '" y="0" width="' + (x1 - x0) + '" height="' + (h - B + 2) + '"/></clipPath><g clip-path="url(#' + clip + ')">';
		function path(k) { var d = ""; pts.forEach(function (q) { if (q[k] == null) return; d += (d ? "L" : "M") + X(q.t).toFixed(1) + " " + Y(m.v(q[k])).toFixed(1); }); return d; }
		if (m.bars) pts.forEach(function (q) { var bv = q[m.k]; if (!bv) return; var a = X(q.t) + 1, b = X(q.t + q.hrs * HR) - 1, y = Math.min(Y(m.v(bv)), y0 - 2); s += '<path d="M' + a.toFixed(1) + " " + y0 + "V" + (y + 3).toFixed(1) + "q0-3 3-3H" + Math.max(a + 3, b - 3).toFixed(1) + "q3 0 3 3V" + y0 + 'Z" style="fill:' + col + '"/>'; });
		else {
			var d1 = path(m.k); if (m.area) s += '<path d="' + d1 + "L" + X(pts[pts.length - 1].t).toFixed(1) + " " + y0 + "L" + X(pts[0].t).toFixed(1) + " " + y0 + 'Z" style="fill:' + col + '" opacity=".16"/>';
			if (m.k2) s += '<path d="' + path(m.k2) + '" style="stroke:var(--wx-' + m.c2 + ')" fill="none" stroke-width="1.800" stroke-dasharray="5 4"/>';
			s += '<path d="' + d1 + '" style="stroke:' + col + '" fill="none" stroke-width="2.500" stroke-linejoin="round"/>';
		}
		s += '</g><g id="wx-cur"></g>';
		box.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" height="' + h + '">' + s + "</svg>";
		G = { X: X, Y: Y, R: R, x0: x0, x1: x1, y0: y0, T: T, m: m, w: w, col: col }; read();
	}
	function read() {
		if (!G) return; var m = G.m, now = Date.now(), t = cursor == null ? Math.max(G.R[0], Math.min(G.R[1], now)) : Math.max(G.R[0], Math.min(G.R[1], cursor)), q = W.at(M.st, t), v = m.bars ? q[m.k] : W.lerp(M.st, t, m.k), p = P(t), c = document.getElementById("wx-cur");
		var h = "<b>" + (cursor == null && !day ? "Now" : WD[p.wd] + " " + clock(t)) + "</b>";
		if (m.bars) h += "<i>" + (q.mm ? esc(F.rain(q.mm, U)) + (q.hrs > 1 ? " in " + q.hrs + " hours" : " in the hour") : "no rain") + (q.pop != null ? ", " + W.popText(q.pop, q.popq) + " chance" : "") + "</i>";
		else { h += '<i><span class="wx-key" style="border-color:' + G.col + '"></span>' + (v == null ? "–" : m.f(v, q)) + "</i>"; if (m.k2) { var v2 = W.lerp(M.st, t, m.k2); if (v2 != null) h += '<i><span class="wx-key wx-key--d" style="border-color:var(--wx-' + m.c2 + ')"></span>' + m.n2 + " " + m.f(v2) + "</i>"; } }
		h += "<i>" + W.sym(q.sym).text + "</i>"; $("wx-read").innerHTML = h;
		var x = G.X(t).toFixed(1); c.innerHTML = '<path d="M' + x + " " + G.T + "V" + G.y0 + '" style="stroke:var(--wx-fg)" stroke-width="1"/>' + (v == null || m.bars ? "" : '<circle cx="' + x + '" cy="' + G.Y(m.v(v)).toFixed(1) + '" r="5" style="fill:' + G.col + ';stroke:var(--wx-bg)" stroke-width="2"/>');
		var hs = $("wx-hours").querySelectorAll(".wx-h"), i; for (i = 0; i < hs.length; i++) hs[i].classList.toggle("is-on", cursor != null && +hs[i].dataset.t === q.t);
	}
	function paintHours() {
		var R = span(), k0 = "", now = Date.now(), L = M.st.filter(function (x) { return x.t + x.hrs * HR > R[0] && x.t < R[1] && x.hrs; });
		$("wx-hours").innerHTML = L.map(function (x) {
			var p = P(x.t), k = W.dayKey(p), sep = k !== k0 && k0 ? '<span class="wx-hd">' + WD[p.wd] + "</span>" : ""; k0 = k;
			return sep + '<button type="button" class="wx-h" data-t="' + x.t + '"><small>' + (x.t <= now && x.t + x.hrs * HR > now ? "Now" : clock(x.t)) + "</small>" + W.icon(x.sym, 34) + "<b>" + dg(x.temp) + "</b><em>" + (x.mm >= 0.05 ? esc(F.rain(x.mm, U)) : "") + "</em>" + (M.hasPop ? '<em class="wx-pc" title="Chance of rain or snow">' + (x.pop >= 5 ? W.popText(x.pop, x.popq) : "") + "</em>" : "") + "<small>" + arrow(x.dir) + " " + (U.wind === "bft" ? W.bft(x.wind) : Math.round(F.windN(x.wind, U))) + "</small></button>";
		}).join(""); $("wx-hours").scrollLeft = 0;
	}
	function paintDays() {
		var e = $("wx-days"), D = M.days, lo = Math.min.apply(0, D.map(function (d) { return d.lo; })), hi = Math.max.apply(0, D.map(function (d) { return d.hi; })), W_ = Math.max(1, hi - lo); e.hidden = false; paintLays();
		var across = lay("days") === "across", B = $("wx-dlist"), keepX = B.scrollLeft; B.classList.toggle("is-across", across);
		if (across) {
			B.innerHTML = D.map(function (d) {
				var a = (d.lo - lo) / W_ * 100, b = (d.hi - lo) / W_ * 100;
				return '<button type="button" class="wx-dc" data-d="' + d.key + '" aria-pressed="' + (day === d.key) + '"><b>' + dayName(d) + "</b><small>" + d.d + " " + MO[d.mo - 1] + "</small>" + W.icon(d.sym, 40) + '<span class="wx-hi">' + dg(d.hi) + '</span><span class="wx-vbar"><i style="bottom:' + a.toFixed(1) + "%;height:max(8px," + (b - a).toFixed(1) + '%)"></i></span><span class="wx-lo">' + dg(d.lo) + '</span><span class="wx-dr">' + (d.mm >= 0.1 ? "<b>" + esc(F.rain(d.mm, U)) + "</b>" : "dry") + (d.pop != null && (d.mm >= 0.1 || d.pop >= 5) ? ' <b class="wx-pc" title="Chance of rain or snow">' + W.popText(d.pop, d.popq) + "</b>" : "") + "<br>" + F.wind(d.wind, U) + "</span></button>";
			}).join(""); B.scrollLeft = keepX; return;
		}
		B.innerHTML = D.map(function (d) {
			var a = (d.lo - lo) / W_ * 100, b = (d.hi - lo) / W_ * 100;
			return '<button type="button" class="wx-d" data-d="' + d.key + '" aria-pressed="' + (day === d.key) + '"><span>' + dayName(d) + "<small>" + d.d + " " + MO[d.mo - 1] + "</small></span>" + W.icon(d.sym, 40) + '<span class="wx-lo">' + dg(d.lo) + '</span><span class="wx-bar"><i style="left:' + a.toFixed(1) + "%;width:max(8px," + (b - a).toFixed(1) + '%)"></i></span><span class="wx-hi">' + dg(d.hi) + '</span><span class="wx-dr">' + (d.mm >= 0.1 ? "<b>" + esc(F.rain(d.mm, U)) + "</b>" : "dry") + (d.pop != null && (d.mm >= 0.1 || d.pop >= 5) ? ' <b class="wx-pc" title="Chance of rain or snow">' + W.popText(d.pop, d.popq) + "</b>" : "") + "<br>" + F.wind(d.wind, U) + "</span></button>";
		}).join("");
	}
	function paintTable() {
		if (!$("wx-tbl").open || !M) return; var now = Date.now(); paintLays();
		if (lay("tbl") === "across") {
			var H = M.st.filter(function (x) { return x.t + x.hrs * HR > now; }), k0 = "", rows = [
				["Weather", function (x) { return W.icon(x.sym, 30) + "<small>" + W.sym(x.sym).text + "</small>"; }], ["Temp.", function (x) { return "<b>" + dg(x.temp) + "</b>"; }], ["Feels", function (x) { return dg(x.feel); }],
				["Rain", function (x) { return x.mm == null ? "–" : esc(F.rain(x.mm, U)) + (x.hrs > 1 ? "<small>in " + x.hrs + " h</small>" : ""); }]].concat(M.hasPop ? [["Chance", function (x) { return W.popText(x.pop, x.popq) || "–"; }]] : [], [ ["Wind", function (x) { return F.wind(x.wind, U) + "<small>" + W.compass(x.dir) + "</small>"; }], ["Humidity", function (x) { return Math.round(x.hum) + "%"; }],
				["Cloud", function (x) { return Math.round(x.cloud) + "%"; }], ["Pressure", function (x) { return F.pres(x.pres, U); }], ["UV", function (x) { return x.uv == null ? "–" : Math.round(x.uv); }]]);
			$("wx-tblbox").innerHTML = '<table class="tu-table wx-ta"><thead><tr><th scope="col">Time</th>' + H.map(function (x) { var p = P(x.t), k = W.dayKey(p), nw = k !== k0; k0 = k; return '<th scope="col"' + (nw ? ' class="is-new"' : "") + ">" + WD[p.wd] + "<br>" + clock(x.t) + "</th>"; }).join("") + "</tr></thead><tbody>" +
				rows.map(function (r) { var q = ""; return '<tr><th scope="row">' + r[0] + "</th>" + H.map(function (x) { var k = W.dayKey(P(x.t)), nw = k !== q; q = k; return "<td" + (nw ? ' class="is-new"' : "") + ">" + r[1](x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>"; return;
		}
		$("wx-tblbox").innerHTML = '<table class="tu-table"><thead><tr><th scope="col">Time</th><th scope="col">Weather</th><th scope="col">Temp.</th><th scope="col">Feels</th><th scope="col">Rain</th>' + (M.hasPop ? '<th scope="col">Chance</th>' : "") + '<th scope="col">Wind</th><th scope="col">Humidity</th><th scope="col">Cloud</th><th scope="col">Pressure</th><th scope="col">UV</th></tr></thead><tbody>' +
			M.st.filter(function (x) { return x.t + x.hrs * HR > now; }).map(function (x) { var p = P(x.t); return "<tr><td>" + WD[p.wd] + " " + clock(x.t) + "</td><td>" + W.sym(x.sym).text + "</td><td>" + F.deg(x.temp, U) + "</td><td>" + F.deg(x.feel, U) + "</td><td>" + (x.mm == null ? "–" : esc(F.rain(x.mm, U))) + (x.hrs > 1 ? " in " + x.hrs + " h" : "") + "</td>" + (M.hasPop ? "<td>" + (W.popText(x.pop, x.popq) || "–") + "</td>" : "") + "<td>" + F.wind(x.wind, U) + " " + W.compass(x.dir) + "</td><td>" + Math.round(x.hum) + "%</td><td>" + Math.round(x.cloud) + "%</td><td>" + F.pres(x.pres, U) + "</td><td>" + (x.uv == null ? "–" : Math.round(x.uv)) + "</td></tr>"; }).join("") + "</tbody></table>";
	}
	/* rows or across: the days (until picked: across when there is room) and the hourly table */
	var LAYS = { down: "☰ Down", across: "▥ Across" };
	function lay(k) { return S.lay[k] || (k === "days" && $("wx-days").clientWidth >= 640 ? "across" : "down"); }
	function paintLays() { root.querySelectorAll("[data-lay]").forEach(function (g) { var k = g.dataset.lay, on_ = lay(k); g.innerHTML = Object.keys(LAYS).map(function (v) { return '<button type="button" data-l="' + v + '" aria-pressed="' + (v === on_) + '">' + LAYS[v] + "</button>"; }).join(""); }); }
	function paintAgo() { if (M) $("wx-ago").textContent = "Forecast checked " + ago(M.b.t) + (M.b.d.up ? ", made " + clock(Date.parse(M.b.d.up)) + (M.tz !== (Intl.DateTimeFormat().resolvedOptions().timeZone) ? " (all times are local to " + cur.n + ")" : "") : "") + "."; }
	var UL = { temp: "Temperature", wind: "Wind", rain: "Rain", pres: "Pressure", clock: "Clock" };
	function paintUnits() {
		$("wx-ut").innerHTML = [["c", "°C"], ["f", "°F"], ["b", "Both"]].map(function (v) { return '<button type="button" data-u="temp" data-v="' + v[0] + '" aria-pressed="' + (U.temp === v[0]) + '">' + v[1] + "</button>"; }).join("");
		$("wx-units").innerHTML = Object.keys(UL).map(function (k) { return "<div><span>" + UL[k] + '</span><div class="wx-tabs" role="group" aria-label="' + UL[k] + '">' + Object.keys(W.UNITS[k]).map(function (v) { return '<button type="button" data-u="' + k + '" data-v="' + v + '" aria-pressed="' + (U[k] === v) + '">' + W.UNITS[k][v] + "</button>"; }).join("") + "</div></div>"; }).join("");
	}

	/* ---- search ---- */
	var towns = null, near = null, hits = [], sel = -1, tp = null;
	function getTowns() { if (!tp) tp = fetch(TOWNS).then(function (r) { if (!r.ok) throw new Error("x"); return r.json(); }).then(function (j) { towns = new W.Towns(j); near = new window.MESGalleryMeta.Places(j); return towns; }).catch(function (e) { tp = null; throw e; }); return tp; }
	function list(open_) { var l = $("wx-list"); l.hidden = !open_; $("wx-q").setAttribute("aria-expanded", String(!!open_)); if (!open_) $("wx-q").removeAttribute("aria-activedescendant"); }
	function search() {
		var q = $("wx-q").value; if (W.fold(q).length < 2) { hits = []; list(false); return; }
		if (!towns) { $("wx-list").innerHTML = '<div class="wx-opt wx-opt--none">Loading the list of towns…</div>'; list(true); getTowns().then(search, function () { $("wx-list").innerHTML = '<div class="wx-opt wx-opt--none">The list of towns could not be loaded. Check your connection and try again.</div>'; }); return; }
		hits = towns.find(q, 8); sel = hits.length ? 0 : -1; paintHits();
	}
	function paintHits() {
		$("wx-list").innerHTML = hits.length ? hits.map(function (h, i) { return '<div class="wx-opt" role="option" id="wx-o' + i + '" data-i="' + i + '" aria-selected="' + (i === sel) + '">' + esc(h.n) + " <small>" + esc(h.r) + "</small></div>"; }).join("") : '<div class="wx-opt wx-opt--none">No town of that name with 15,000 people or more. Try the nearest bigger town, or press the pin (Where I am).</div>';
		list(true); if (sel >= 0) { $("wx-q").setAttribute("aria-activedescendant", "wx-o" + sel); var o = $("wx-o" + sel); if (o.scrollIntoView) o.scrollIntoView({ block: "nearest" }); }
	}
	function pick(i) { var h = hits[i]; if (!h) return; list(false); $("wx-q").value = ""; $("wx-q").blur(); open(h); }
	$("wx-q").addEventListener("focus", function () { getTowns().catch(function () { /* said when typing */ }); });
	$("wx-q").addEventListener("input", search);
	$("wx-q").addEventListener("keydown", function (e) {
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (hits.length) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; paintHits(); } }
		else if (e.key === "Escape") { list(false); }
	});
	$("wx-sform").addEventListener("submit", function (e) { e.preventDefault(); if (hits.length) pick(Math.max(0, sel)); else search(); });
	$("wx-list").addEventListener("pointerdown", function (e) { e.preventDefault(); });
	$("wx-list").addEventListener("click", function (e) { var o = e.target.closest("[data-i]"); if (o) pick(+o.dataset.i); });
	document.addEventListener("pointerdown", function (e) { if (!e.target.closest(".wx-sbox")) list(false); });

	/* ---- where I am: only on a click ---- */
	$("wx-here").addEventListener("click", function () {
		var G_ = HOST.geo || navigator.geolocation, b = this; if (!G_) { say("This browser cannot tell a page where it is. Search your town instead."); return; }
		b.disabled = true; say("Asking for your position…");
		G_.getCurrentPosition(function (g) {
			var c = W.cell(g.coords.latitude, g.coords.longitude); b.disabled = false; say(""); if (!c) return;
			var go = function () { var n = near && near.at(c.lat, c.lon); open({ lat: c.lat, lon: c.lon, n: n ? n.city || n.admin || n.country : "Where I am", r: n ? [n.city && n.admin !== n.city ? n.admin : "", n.country].filter(Boolean).join(", ") : "" }); };
			getTowns().then(go, go);
		}, function (e) { b.disabled = false; say(e && e.code === 1 ? "The position was not allowed. Search your town instead, or allow location for this " + (HOST.api ? "app in the phone's settings." : "site in the browser's settings.") : "Your position could not be found just now. Search your town instead."); }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60e3 });
	});

	/* ---- clicks ---- */
	$("wx-saved").addEventListener("click", function (e) {
		var g = e.target.closest("[data-go]"), r = e.target.closest("[data-rm]");
		if (g) open(S.places[+g.dataset.go]); else if (r) { S.places.splice(+r.dataset.rm, 1); save(); paintSaved(); }
	});
	$("wx-star").addEventListener("click", function () {
		if (!cur) return; var i = S.places.findIndex(function (p) { return key(p) === key(cur); });
		if (i >= 0) S.places.splice(i, 1); else if (S.places.length >= 20) { toast("20 places is the most: remove one first"); return; } else S.places.push(cur);
		if (guess) { guess = false; S.cur = cur; say(""); } save(); paintSaved();
	});
	$("wx-metrics").addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; S.metric = b.dataset.m; save(); var sl = this.scrollLeft; paintTabs(); this.scrollLeft = sl; draw(); });
	function range() { cursor = null; paintTabs(); paintDays(); paintHours(); draw(); }
	$("wx-ranges").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (!b) return; day = null; if (b.dataset.r !== "day") { S.range = b.dataset.r; save(); } range(); });
	$("wx-days").addEventListener("click", function (e) { var b = e.target.closest("[data-d]"); if (!b) return; day = day === b.dataset.d ? null : b.dataset.d; range(); var f = $("wx-days").querySelector('[data-d="' + b.dataset.d + '"]'); if (f) f.focus({ preventScroll: true }); var r = $("wx-chart").getBoundingClientRect(); if (r.top < 60 || r.top > window.innerHeight - 120) $("wx-chartcard").scrollIntoView({ block: "center", behavior: "smooth" }); });
	$("wx-hours").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) { cursor = +b.dataset.t; read(); } });
	var ch = $("wx-chart");
	function move(e) { if (!G) return; var r = ch.getBoundingClientRect(), x = (e.clientX - r.left) * G.w / r.width; cursor = G.R[0] + Math.max(0, Math.min(1, (x - G.x0) / (G.x1 - G.x0))) * (G.R[1] - G.R[0]); read(); }
	ch.addEventListener("pointermove", move); ch.addEventListener("pointerdown", move);
	ch.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { cursor = null; read(); } });
	ch.addEventListener("keydown", function (e) { if (!G || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return; e.preventDefault(); var t = cursor == null ? Math.max(G.R[0], Date.now()) : cursor; cursor = Math.max(G.R[0], Math.min(G.R[1], Math.round(t / HR) * HR + (e.key === "ArrowLeft" ? -HR : HR) * (e.shiftKey ? 6 : 1))); read(); });
	$("wx-ub").addEventListener("click", function () { var s = $("wx-set"); s.hidden = !s.hidden; this.setAttribute("aria-expanded", String(!s.hidden)); });
	root.addEventListener("click", function (e) { var b = e.target.closest("[data-lay] [data-l]"); if (!b) return; var g = b.closest("[data-lay]"), k = g.dataset.lay, v = b.dataset.l; S.lay[k] = v; save(); if (k === "days") paintDays(); else paintTable(); paintLays(); var f = g.querySelector('[data-l="' + v + '"]'); if (f) f.focus({ preventScroll: true }); });
	["wx-units", "wx-ut"].forEach(function (id) { $(id).addEventListener("click", function (e) { var b = e.target.closest("[data-u]"); if (!b) return; U[b.dataset.u] = b.dataset.v; S.up[b.dataset.u] = 1; save(); if (M) paint(); else paintUnits(); var f = $(id).querySelector('[data-u="' + b.dataset.u + '"][data-v="' + b.dataset.v + '"]'); if (f) f.focus({ preventScroll: true }); }); });
	$("wx-tbl").addEventListener("toggle", paintTable);
	$("wx-refresh").addEventListener("click", function () { if (!cur) return; var b = FC[key(cur)]; if (b && Date.now() < b.next && Date.now() - b.t < 5 * 60e3) toast("This is the newest forecast. The next one is due about " + clock(b.next) + "."); else load(cur, true); });
	$("wx-share").addEventListener("click", function () {
		if (!cur) return; var l = W.link(cur), words = M && M.words ? cur.n + ": " + M.words.lines[0] : cur.n;
		if (HOST.share) { HOST.share({ title: "Weather in " + cur.n, text: words, url: l }); return; }
		(navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(function () { toast("Link copied"); }, function () { window.prompt("Copy this link:", l); });
	});

	/* ---- keeping up to date: only while someone is looking ---- */
	setInterval(function () { if (document.hidden || !cur || !M) return; paintAgo(); if (Date.now() >= M.b.next && navigator.onLine !== false) load(cur); else if (cursor == null && Date.now() % (5 * 60e3) < 60e3) { paintNow(); draw(); tell(); } if (HOST.warm) warm(); }, 60e3);
	/* in the apps every saved place is kept fresh while the app is open, so it can be read later with no connection: one at a time, never before a new forecast is due */
	var warming = 0;
	function warm() {
		if (warming || document.hidden || navigator.onLine === false) return; var now = Date.now(), p = S.places.filter(function (q) { var o = FC[key(q)]; return (!cur || key(q) !== key(cur)) && (!o || now >= o.next) && now - (warm.at[key(q)] || 0) > 10 * 60e3; })[0]; if (!p) return;
		warming = 1; warm.at[key(p)] = now; ask(p).then(function (b) { if (b && b.d && b.d.rows) { keep(p, b); paintSaved(); tell(); } }).catch(function () { /* later */ }).then(function () { setTimeout(function () { warming = 0; warm(); }, 1200); });
	}
	warm.at = {}; if (HOST.warm) setTimeout(warm, 4000);
	function back() { if (document.hidden || !cur) return; if (M) paint(); if (!M || Date.now() >= M.b.next) load(cur); }
	document.addEventListener("visibilitychange", back); window.addEventListener("online", function () { if (cur && (!M || Date.now() >= M.b.next)) load(cur); });
	var raf = 0, lw = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = ch.clientWidth; if (w === lw) return; lw = w; cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }).observe(ch); else window.addEventListener("resize", draw);
	var dw = -1; if (window.ResizeObserver) new ResizeObserver(function () { var w = $("wx-days").clientWidth >= 640; if (w === dw || !M) { dw = w; return; } dw = w; if (!S.lay.days) requestAnimationFrame(paintDays); }).observe($("wx-days"));
	if (window.MESPanel) [["wx-chartcard", "wx-cb", "Chart"], ["wx-days", "wx-db", "Day by day"], ["wx-tbl", "wx-tb", "Every hour"]].forEach(function (q) { window.MESPanel.add($(q[0]), { bar: $(q[1]), title: q[2], onChange: function () { lw = 0; setTimeout(draw, 30); } }); });
	if (window.MESPanel) window.MESPanel.add($("wx-view"), { bar: $("wx-vb"), title: "Weather", remember: "weather", onChange: function () { lw = 0; setTimeout(draw, 30); } });

	/* ---- start: a link, the last place, a saved place, else a guess from the time zone ---- */
	paintUnits(); paintSaved();
	var asked = W.parseQuery(location.search);
	if (asked && history.replaceState) history.replaceState(null, "", location.pathname + (/[?&]live=1/.test(location.search) ? "?live=1" : "") + location.hash);
	if (asked) open(asked); else if (S.cur || S.places[0]) open(S.cur || S.places[0]);
	else {
		var z = ""; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* none */ }
		fetch(DATA + "zones.json").then(function (r) { return r.json(); }).then(function (j) { if (cur) return; var c = j[z]; if (c) open({ lat: c[0], lon: c[1], n: window.CK.city(z), r: "" }, { guess: true }); else throw new Error("x"); })
			.catch(function () { if (cur) return; $("wx-name").textContent = "Choose a place"; $("wx-now").innerHTML = '<p class="wx-wait">Search your town above, or press the pin (Where I am).</p>'; $("wx-cols").setAttribute("aria-busy", "false"); });
	}
	window.MESWeatherDebug = { refresh: function () { $("wx-refresh").click(); }, cur: function () { return cur; }, units: function () { return U; }, tell: tell, repaint: function () { if (M) paint(); }, open: open, model: function () { return M; }, draw: draw, state: S, words: function () { return M && M.words; }, set: function (b) { show(b); } };
})();
