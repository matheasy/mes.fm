/* MES Weather on phones: tells the page's script (js/weather.js) where the forecast comes from, how to ask the phone for a position, how to share, and hands the home-screen
   widget its place. Loaded after native.js (office-apps) and before weather.js. The position is only asked for when "Where I am" is pressed; approximate is enough. */
(function () {
	"use strict";
	var C = window.Capacitor, X = (C && C.Plugins) || {}, G = X.Geolocation, S = X.Share, WG = X.MESWidget;
	var H = window.MESWeatherHost = { api: "https://mes.fm", site: "https://mes.fm", data: "data/", towns: "data/places.json", warm: true };
	if (G) H.geo = { getCurrentPosition: function (ok, fail) {
		function no(e) { var m = String((e && e.message) || e || ""); fail({ code: /denied|permission|not authori/i.test(m) ? 1 : 2, message: m }); }
		G.checkPermissions().then(function (s) { return s.location === "granted" || s.coarseLocation === "granted" ? s : G.requestPermissions({ permissions: ["coarseLocation"] }); }).then(function (s) {
			if (s && s.location !== "granted" && s.coarseLocation !== "granted") throw new Error("permission denied");
			return G.getCurrentPosition({ enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
		}).then(ok, no);
	} };
	if (S) H.share = function (o) { S.share(o).catch(function () { /* closed */ }); };
	/* the widget asks mes.fm/api/weather by itself afterwards; it gets the forecast on the screen so that it is right at once */
	document.addEventListener("DOMContentLoaded", function () {
		if (WG && window.MESGlance) window.MESGlance.on = function (g) { WG.set({ json: JSON.stringify({ n: g.n, lat: g.lat, lon: g.lon, tz: g.tz, temp: g.units.temp, h24: g.units.clock === "24", t: g.t, next: g.next, rows: g.rows.slice(0, 64) }) }).catch(function () { /* no widget */ }); };
	});
	/* Android's Back button (native.js asks this after its own menu) */
	window.MESWeatherBack = function () {
		var $ = function (id) { return document.getElementById(id); }, f = document.querySelector("#wx .mes-pfill .mes-pbtn[aria-pressed=true]"), l = $("wx-list"), d = document.querySelector('#wx-ranges [data-r="day"]');
		if (l && !l.hidden) { l.hidden = true; $("wx-q").blur(); return true; } if (f) { f.click(); return true; } if (!$("wx-set").hidden) { $("wx-ub").click(); return true; } if (d) { d.click(); return true; }
		if ($("app-main").querySelector("#wx").scrollTop > 40) { $("wx").scrollTo({ top: 0, behavior: "smooth" }); return true; } return false;
	};
})();
