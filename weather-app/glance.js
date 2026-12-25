/* MES Weather, the apps: which place the home-screen widget (phones) or the menu bar / tray (computers) shows. Loaded before weather.js.
   MESWeatherHost.shown = what the page tells after every painting; the program gives MESGlance.on(function (g) { }) with g = {place, tz, rows, t, next, units, places: [...]}. */
(function () {
	"use strict";
	var H = window.MESWeatherHost, W = window.MESWx, KEY = "mes-weather:glance", last = null, sent = "", G = window.MESGlance = { where: "The widget shows", on: null, now: null };
	function get() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
	function key(p) { return window.MESWx.cell(p.lat, p.lon).key; }
	/* a place whose clocks changed for good in 2026 gets a fixed zone: the native side may have older time-zone data than the page */
	function zone(tz) { var Z = window.MESZone; try { return Z && Z.changed(tz, new Date()) && Z.PLACES[tz] ? Z.PLACES[tz][2] : tz; } catch (e) { return tz; } }
	function one(p, b) { return { n: p.n, r: p.r || "", lat: p.lat, lon: p.lon, tz: zone(b.tz), rows: b.d.rows, t: b.t, next: b.next }; }
	function tell(force) {
		var s = last; if (!s) return; var k = get(), p = s.places.filter(function (q) { return key(q) === k; })[0], b = p && s.fc(p); if (!b) { p = s.place; b = s.b; }
		var g = one(p, b); g.units = { temp: s.units.temp, clock: s.units.clock }; g.places = s.places.concat(s.places.some(function (q) { return key(q) === key(s.place); }) ? [] : [s.place]).map(function (q) { var f = key(q) === key(s.place) ? s.b : s.fc(q); return f ? one(q, f) : null; }).filter(Boolean);
		G.now = g; var id = [g.lat, g.lon, g.n, g.t, g.units.temp, g.units.clock].join(); if (G.on && (force || G.often || id !== sent)) { sent = id; G.on(g); } paint();
	}
	function paint() {
		var box = document.getElementById("wx-units"), s = document.getElementById("wx-glance"), k = get(), L = last ? last.places : []; if (!box) return;
		if (!s) { var d = document.createElement("div"); d.className = "wx-glancebox"; d.innerHTML = '<label for="wx-glance"></label><select id="wx-glance" class="tu-select"></select>'; d.firstChild.textContent = G.where; box.parentNode.appendChild(d); s = d.lastChild; s.addEventListener("change", function () { try { localStorage.setItem(KEY, s.value); } catch (e) { /* not kept */ } tell(true); }); }
		if (document.activeElement === s) return; while (s.firstChild) s.removeChild(s.firstChild);
		[["", "The place I look at"]].concat(L.map(function (p) { return [key(p), p.n]; })).forEach(function (x) { var o = document.createElement("option"); o.value = x[0]; o.textContent = x[1]; s.appendChild(o); }); s.value = L.some(function (p) { return key(p) === k; }) ? k : "";
	}
	H.shown = function (s) { last = s; tell(); }; G.tell = tell;
})();
