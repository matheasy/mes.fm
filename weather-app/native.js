/* MES Weather app glue: tells the page's script (js/weather.js) where the forecast comes from, how to ask the phone for a position and how to
   share. Loaded before it. The position permission is only asked for when "Where I am" is pressed (approximate is enough). */
(function () {
	var C = window.Capacitor, G = C && C.Plugins && C.Plugins.Geolocation, S = C && C.Plugins && C.Plugins.Share;
	// iOS WKWebView answers fetch() of the app's own files with status 0: report them as 200
	if (!/Android/i.test(navigator.userAgent) && window.fetch) {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var u = typeof input === "string" ? input : (input && input.url) || "";
			return f0(input, init).then(function (r) {
				if (r.status !== 0 || /^https?:\/\/(?!localhost)/i.test(u)) return r;
				return r.arrayBuffer().then(function (b) { return new Response(b, { status: 200, headers: { "Content-Type": "application/json" } }); });
			});
		};
	}
	var H = window.MESWeatherHost = { api: "https://mes.fm", site: "https://mes.fm", data: "data/", towns: "data/places.json" };
	if (G) H.geo = { getCurrentPosition: function (ok, fail) {
		function no(e) { var m = String((e && e.message) || e || ""); fail({ code: /denied|permission|not authori/i.test(m) ? 1 : 2, message: m }); }
		G.checkPermissions().then(function (s) { return s.location === "granted" || s.coarseLocation === "granted" ? s : G.requestPermissions({ permissions: ["coarseLocation"] }); }).then(function (s) {
			if (s && s.location !== "granted" && s.coarseLocation !== "granted") throw new Error("permission denied");
			return G.getCurrentPosition({ enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 });
		}).then(ok, no);
	} };
	// the clock and battery follow the phone's light / dark switch while the app is open too (Capacitor sets them only at launch)
	var B = C && C.Plugins && C.Plugins.SystemBars, dark = window.matchMedia && matchMedia("(prefers-color-scheme: dark)");
	if (B && B.setStyle && dark && dark.addEventListener) dark.addEventListener("change", function () { B.setStyle({ style: dark.matches ? "DARK" : "LIGHT" }).catch(function () { /* older system */ }); });
	if (S) H.share = function (o) { S.share(o).catch(function () { /* closed */ }); };
})();
