/* MES Weather in one glance: what the home-screen widgets and the menu bar / tray say. Pure, runs in node too. The widgets do the same sums natively
   (native/WxBrief.java, ios/App/Shared/WxBrief.swift): tests/brief.mjs compares all three on recorded forecasts, so change them together.
   rows = the rows of /api/weather (MESWx.COLS), now = ms, tz = the place's time zone, u = {temp: c|f|b, clock: "12"|"24"} */
(function (root) {
	"use strict";
	var HR = 36e5, WET = 0.1;
	function deg(c, u) { var v = Math.floor((u.temp === "f" ? c * 9 / 5 + 32 : c) + 0.5); return String(v === 0 ? 0 : v).replace("-", "\u2212") + "\u00b0"; }
	/* places whose clocks changed for good in 2026: main_js/zone-fix.js, for systems that do not know it yet */
	function zone(tz, ms) { var Z = root.MESZone; return Z ? Z.at(tz || "UTC", new Date(ms)) : tz || "UTC"; }
	function hourOf(ms, tz) { return +new Intl.DateTimeFormat("en-GB", { timeZone: zone(tz, ms), hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)); }
	function clock(ms, tz, u) { var h = hourOf(ms, tz); return u.clock === "24" ? (h < 10 ? "0" : "") + h + ":00" : (h % 12 || 12) + (h < 12 ? " am" : " pm"); }
	function kind(s) { return /snow/.test(s || "") ? "Snow" : /sleet/.test(s || "") ? "Sleet" : "Rain"; }
	function text(s) {
		var c = String(s || "").replace(/_(day|polartwilight)$/, ""), n = /_night$/.test(c); c = c.replace(/_night$/, "");
		var W = { clearsky: n ? "Clear" : "Sunny", fair: n ? "Mostly clear" : "Mostly sunny", partlycloudy: "Partly cloudy", cloudy: "Cloudy", fog: "Fog" }; if (W[c]) return W[c];
		var m = /^(light|heavy)?s?(rain|sleet|snow)(showers)?(andthunder)?$/.exec(c); if (!m) return "Cloudy";
		if (m[4]) return "Thunder"; var t = m[2] + (m[3] ? " showers" : ""); return m[1] ? (m[1] === "light" ? "Light " : "Heavy ") + t : t.charAt(0).toUpperCase() + t.slice(1);
	}
	function brief(rows, now, tz, u) {
		var st = rows.map(function (r, i) {
			var gap = i + 1 < rows.length ? rows[i + 1][0] - r[0] : 0, hrs = gap || (r[13] != null ? 1 : r[16] != null ? 6 : 0), one = r[13] != null && hrs <= 1, mm = one ? r[13] : r[16] != null ? r[16] * Math.min(1, hrs / 6) : r[13];
			return { t: r[0] * HR, hrs: hrs, temp: r[1], sym: one ? r[12] : r[16] != null ? r[15] || r[12] : r[12] || r[15], rate: mm == null || !hrs ? 0 : mm / hrs };
		});
		var i = -1; st.forEach(function (x, k) { if (x.t <= now) i = k; }); if (i < 0) i = 0; var a = st[i], b = st[i + 1]; if (!a || now >= a.t + Math.max(1, a.hrs) * HR) return null;   /* this forecast has run out */
		var temp = b && now >= a.t ? a.temp + (b.temp - a.temp) * (now - a.t) / (b.t - a.t) : a.temp, hi = temp, lo = temp, day = st.slice(i).filter(function (x) { return x.t < now + 24 * HR; });
		day.forEach(function (x) { if (x.t >= now) { hi = Math.max(hi, x.temp); lo = Math.min(lo, x.temp); } });
		var wet = function (x) { return x.rate >= WET; }, stop = function (k) { for (; k < day.length; k++) if (!wet(day[k]) && (day[k].hrs > 1 || !day[k + 1] || !wet(day[k + 1]))) return day[k]; return null; }, k = 0, e, rain;
		while (k < day.length && !wet(day[k])) k++;
		if (k === 0) { e = stop(0); rain = kind(day[0].sym) + (e ? " until " + clock(e.t, tz, u) : " on and off"); } else rain = k < day.length ? kind(day[k].sym) + " from " + clock(day[k].t, tz, u) : "Dry for 24 hours";
		return { temp: deg(temp, u), c: Math.round(temp * 100) / 100, sym: a.sym || "cloudy", text: text(a.sym), hi: deg(hi, u), lo: deg(lo, u), rain: rain, hours: st.slice(i + 1, i + 7).map(function (x) { return { t: clock(x.t, tz, u), sym: x.sym || "cloudy", temp: deg(x.temp, u) }; }) };
	}
	var api = { brief: brief, text: text, clock: clock, zone: zone }; if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESWxBrief = api;
})(typeof window !== "undefined" ? window : globalThis);
