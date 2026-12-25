/* MES Sky: one place and one moment for all tools. Runs before each page's own scripts and hands them over in the way that page remembers them;
   a place chosen inside a tool comes back to the rest of the app. sky:place = {lat, lon, n, tz}; sky:t = the chosen moment (ms), gone = now. */
(function () {
	"use strict";
	var B = window.MESBUNDLE, D = document;
	function get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
	function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
	function zone(lat, lon) { try { return window.tzlookup(lat, lon); } catch (e) { return ""; } }
	function round(x) { return Math.round(x * 100) / 100; }
	var S = window.MESSkyPlace = {
		get: function () { var p = get("sky:place"); return p && isFinite(p.lat) && isFinite(p.lon) ? p : null; },
		set: function (lat, lon, n) {
			lat = round(Math.max(-90, Math.min(90, lat))); lon = round(((lon + 540) % 360) - 180); var p = { lat: lat, lon: lon, n: n || lat + ", " + lon, tz: zone(lat, lon) }; put("sky:place", p);
			var l = (get("sky:last") || []).filter(function (x) { return Math.abs(x.lat - lat) + Math.abs(x.lon - lon) > 0.05; }); l.unshift(p); put("sky:last", l.slice(0, 6)); return p;
		},
		last: function () { return get("sky:last") || []; }, time: function () { var t = get("sky:t"); return typeof t === "number" ? t : null; }, setTime: function (t) { put("sky:t", t); },
		text: function (when, opt, tz) { return window.MESZone ? MESZone.text(new Date(when), tz || "", opt) : new Date(when).toLocaleString(undefined, opt); }
	};
	if (B.kind !== "tool") return;
	/* mes.fm/moon names its looks "light" and "dark" */
	if (B.slug === "moon") { var look = function () { var b = D.body, d = b.classList.contains("dark-mode"); if (b.classList.contains("dark") === d && b.classList.contains("light") !== d) return; b.classList.toggle("dark", d); b.classList.toggle("light", !d); if (window.__moonRedraw) window.__moonRedraw(); }; look(); new MutationObserver(look).observe(D.body, { attributes: true, attributeFilter: ["class"] }); }
	var p = S.get(), t = S.time(), s = B.slug, q = location.search, went = get("sky:gave") || {}; if (!p) return;
	var here = p.lat + "," + p.lon, fresh = went[s] !== here; went[s] = here; put("sky:gave", went);   /* a map keeps the view it was left with until the place changes */
	function param(o) { if (!q) history.replaceState(history.state, "", location.pathname + "?" + Object.keys(o).map(function (k) { return k + "=" + encodeURIComponent(o[k]); }).join("&") + location.hash); }
	if (s === "moon") put("moon-loc", { lat: p.lat, lon: p.lon, elev: 0, tz: p.tz || null, label: p.n });
	if (s === "solstice") { var o = get("mes-solstice:v1") || {}; o.lat = p.lat; o.lon = p.lon; o.place = p.n; put("mes-solstice:v1", o); if (t) param({ d: S.text(t, { year: "numeric", month: "2-digit", day: "2-digit" }, p.tz).replace(/^(\d+)\D(\d+)\D(\d{4}).*$/, "$3-$1-$2") }); if (t && !/d=\d{4}-\d\d-\d\d$/.test(location.search)) param({ d: new Date(t).toISOString().slice(0, 10) }); }
	if (s === "solar-system-today" && t) param({ d: new Date(t).toISOString() });
	if (s === "flights" && fresh) { var f = get("mes-flights:v1") || {}; f.view = { lat: p.lat, lon: p.lon, z: 8 }; put("mes-flights:v1", f); }
	if (s === "maps" && fresh) { var c = get("mes-maps:city") || {}; c.last = { at: p.lat + "," + p.lon, m: "orbit", sun: "", name: p.n }; put("mes-maps:city", c); }
	/* the strip above the tool: whose sky this is */
	addEventListener("DOMContentLoaded", function () {
		if (s === "maps" || s === "zodiac") return; var d = D.createElement("p"); d.className = "tn-strip", d.innerHTML = '<a href="/index.html#place"></a>';
		var a = d.firstChild, w = (s === "solstice" || s === "solar-system-today") && t ? " · " + S.text(t, { year: "numeric", month: "short", day: "numeric" }, p.tz) : ""; a.textContent = (s === "solar-system-today" ? "🕐" + (w ? w.slice(2) : " Now") : "📍 " + p.n + w) + " · Change";
		a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); try { sessionStorage.setItem("sky:from", s); } catch (x) { /* ignore */ } location.href = "/index.html#place"; }; var m = D.getElementById("ba-main"); m.insertBefore(d, m.firstChild);
	});
	function back() {
		var n = S.get(); if (!n) return; var v = s === "moon" ? get("moon-loc") : s === "solstice" ? get("mes-solstice:v1") : null; if (!v || !isFinite(v.lat) || !isFinite(v.lon)) return;
		if (Math.abs(v.lat - n.lat) + Math.abs(v.lon - n.lon) > 0.02) { S.set(v.lat, v.lon, v.label || v.place); went[s] = S.get().lat + "," + S.get().lon; put("sky:gave", went); }
	}
	addEventListener("pagehide", back); D.addEventListener("visibilitychange", back);
})();
