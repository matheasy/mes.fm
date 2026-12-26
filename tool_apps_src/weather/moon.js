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
