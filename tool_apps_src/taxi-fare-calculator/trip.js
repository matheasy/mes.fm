/* MES Taxi Fare Calculator: the trip box (pickup, destination, map, route). window.TXTrip(api), started by app.js; the pure parts are in lib.js.
 * Services (keyless, volunteers and free tiers: be gentle): Photon (search and "what is here"), OpenFreeMap + MapLibre (map, loaded on first use), OSRM on FOSSGIS servers (route).
 * FOSSGIS rules: requests started by a person, one at a time, at most one a second, about 10 a minute over ALL visitors, credit + "fix the map" link. So: a route is asked only when both places are set, never while a pin is
 * being dragged, answers are kept for the visit, and there is no retry. When it fails the distance is the straight line + 30% and says so.
 * Privacy: the places live in memory only: not in the address, not in localStorage. They go in a copied link only when the box under the result is ticked, and then behind the # (never sent to a server). */
(function () {
	"use strict";
	var PHOTON = "https://photon.komoot.io/", ROUTER = "https://routing.openstreetmap.de/routed-car/route/v1/driving/", ML = ["https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/", "https://unpkg.com/maplibre-gl@5.24.1/dist/"];
	window.TXTrip = function (api) {
		var $ = function (id) { return document.getElementById(id); }, esc = api.esc, P = [null, null], IN = [$("tx-from"), $("tx-to")], LI = [$("tx-from-l"), $("tx-to-l")], shut = [], R = null, city = null, hand = false, busy = "", active = 0, map = null, pins = [null, null], mapP = null;
		if (!IN[0]) return null;

		/* ---------- asking the services ---------- */
		var seen = {}, found = {};
		function get(url, ms, sig) { var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms); if (sig) sig.addEventListener("abort", function () { c.abort(); }); return fetch(url, { signal: c.signal, referrerPolicy: "strict-origin-when-cross-origin" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).finally(function () { clearTimeout(t); }); }
		function bias() { var o = P[0] || P[1], g = TX.GEO[api.S.c]; return o ? "&lat=" + o.lat.toFixed(1) + "&lon=" + o.lon.toFixed(1) : g ? "&lat=" + g[0].toFixed(1) + "&lon=" + g[1].toFixed(1) : ""; }
		function clean(j) { var k = {}; return (j.features || []).map(TX.place).filter(function (p) { if (!p || k[p.name + "|" + p.sub]) return false; return k[p.name + "|" + p.sub] = 1; }); }
		function search(t, sig) { var u = PHOTON + "api/?limit=8&lang=en&q=" + encodeURIComponent(TX.ask(t)) + bias(); return found[u] ? Promise.resolve(found[u]) : get(u, 9000, sig).then(function (j) { return found[u] = TX.airFirst(clean(j), t); }); }
		function whatIs(p) { return get(PHOTON + "reverse?lang=en&limit=1&lat=" + p.lat.toFixed(5) + "&lon=" + p.lon.toFixed(5), 8000).then(function (j) { return clean(j)[0] || null; }); }

		/* ---------- the two search boxes ---------- */
		IN.forEach(function (inp, e) {
			var list = LI[e], hits = [], sel = -1, timer = 0, n = 0, ctl = null;
			function close() { list.hidden = true; sel = -1; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); }
			shut[e] = function () { n++; clearTimeout(timer); if (ctl) ctl.abort(); close(); };
			function show(L, note) { hits = L; sel = -1; list.innerHTML = L.map(function (p, i) { return '<div role="option" id="' + list.id + i + '" data-i="' + i + '"><b>' + esc(p.name) + "</b>" + (p.sub ? " <small>" + esc(p.sub) + "</small>" : "") + "</div>"; }).join("") + (note ? "<p>" + esc(note) + "</p>" : ""); list.hidden = !L.length && !note; inp.setAttribute("aria-expanded", String(!list.hidden)); inp.removeAttribute("aria-activedescendant"); }
			function mark(i) { sel = i; [].forEach.call(list.querySelectorAll("[data-i]"), function (d, k) { d.classList.toggle("on", k === i); d.setAttribute("aria-selected", String(k === i)); if (k === i) d.scrollIntoView({ block: "nearest" }); }); if (i >= 0) inp.setAttribute("aria-activedescendant", list.id + i); }
			function choose(p) { set(e, p); }
			function ask(now) {
				var t = inp.value.trim(), id = ++n, ll = TX.fromLink(t); clearTimeout(timer); if (ctl) ctl.abort(); if (ll) { ll.sub = "this point"; show([ll]); if (now) choose(ll); return; } if (t.length < 3) { close(); return; }
				timer = setTimeout(function () { ctl = new AbortController(); search(t, ctl.signal).then(function (L) { if (id !== n) return; show(L, L.length ? "" : "Nothing found. Try the street with the city, or pick the place on the map."); if (now && L.length === 1) choose(L[0]); else if (now && L.length) mark(0); }).catch(function () { if (id === n) show([], "The place search does not answer right now. Pick the place on the map, or slide the distance below."); }); }, now ? 0 : 450);
			}
			inp.addEventListener("input", function () { if (P[e]) { P[e] = null; R = null; city = e ? city : null; changed(); } ask(false); });
			inp.addEventListener("focus", function () { active = e; seg(); if (P[e]) inp.select(); });
			inp.addEventListener("keydown", function (v) {
				if (v.key === "ArrowDown" || v.key === "ArrowUp") { if (list.hidden || !hits.length) return; v.preventDefault(); mark((sel + (v.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length); }
				else if (v.key === "Enter") { v.preventDefault(); if (!list.hidden && hits.length) choose(hits[Math.max(0, sel)]); else if (!P[e]) ask(true); }
				else if (v.key === "Escape" && !list.hidden) { v.stopPropagation(); close(); }
			});
			inp.addEventListener("blur", function () { setTimeout(close, 180); });
			list.addEventListener("pointerdown", function (v) { v.preventDefault(); });   // keep the focus, so the list is not closed before the click
			list.addEventListener("click", function (v) { var d = v.target.closest("[data-i]"); if (d) choose(hits[+d.dataset.i]); });
		});

		/* ---------- places ---------- */
		function set(e, p, quiet) {
			shut[e](); P[e] = p; R = null; hand = false; IN[e].value = p.name + (p.sub && p.sub !== "this point" ? ", " + p.sub : ""); if (e === 0) { city = null; whose(); }
			active = P[0] ? 1 : 0; if (P[1] && !P[0]) active = 0; openMap(); changed(); if (!quiet) go();
		}
		// a point of the map: show it at once, then ask what is there
		function point(e, lat, lon) { var p = { name: lat.toFixed(4) + ", " + lon.toFixed(4), sub: "", lat: lat, lon: lon, cc: "", city: "", in: [] }; set(e, p); named(e, p); }
		function named(e, p) { whatIs(p).then(function (w) { if (!w || P[e] !== p) return; p.name = w.name; p.sub = w.sub; p.cc = w.cc; p.city = w.city; p.in = w.in; p.air = w.air; IN[e].value = p.name + (p.sub ? ", " + p.sub : ""); if (!e) whose(); paint(); }).catch(function () {}); }
		// the pickup decides the rates
		function whose() { if (!P[0]) return; city = TX.rates(P[0]); if (city && city.sure && api.S.c !== city.id) { api.pick(city.id); if (R && !hand) api.set(R.km, R.min); } }
		function changed() { pinsNow(); line(); paint(); $("tx-clear").hidden = !P[0] && !P[1]; $("tx-sharew").hidden = !(P[0] && P[1]); }

		/* ---------- the route ---------- */
		var last = 0, turn = 0;
		function go() {
			if (!P[0] || !P[1]) return; var a = P[0], b = P[1], id = ++turn, k = [a.lon, a.lat].map(f5).join() + ";" + [b.lon, b.lat].map(f5).join();
			if (TX.crow(a, b) > 400) { R = null; busy = "far"; paint(); fit(); return; }
			if (seen[k]) { done(seen[k]); return; } busy = "ask"; paint(); fit();
			setTimeout(function () {
				if (id !== turn) return; last = Date.now();
				get(ROUTER + k + "?overview=full&geometries=geojson&steps=false", 12000).then(function (j) { var r = TX.route(j); if (r) seen[k] = r; return r || Object.assign(TX.guess(a, b), { why: "No road was found between the two places." }); }, function () { return Object.assign(TX.guess(a, b), { why: "The route service does not answer right now." }); }).then(function (r) { if (id === turn) done(r); });
			}, Math.max(150, last + 1100 - Date.now()));
		}
		function f5(v) { return (+v).toFixed(5); }
		function done(r) { R = r; busy = ""; hand = false; line(); fit(); api.set(r.km, r.min); paint(); }

		/* ---------- the line under the map ---------- */
		var shown = "";
		function paint() {
			var h = "", c = api.C(), own = api.S.c === "own";
			if (city && !own) {
				var nm = esc(TX.city(city.id).n), here = P[0] && P[0].city ? esc(P[0].city) : "the pickup";
				if (city.sure) h += api.S.c === city.id ? "<p>✓ Rates of <b>" + nm + "</b>, because the ride starts there.</p>" : '<p>The ride starts in the area of <b>' + nm + '</b>, but the rates shown are those of ' + esc(c.n) + '. <button type="button" class="tu-chip" data-do="city">Use ' + nm + "</button></p>";
				else h += '<p class="warn">' + (P[0] && P[0].in.length ? "We have no official rates for " + here + ". " : "We could not check which city the pickup is in. ") + (api.S.c === city.id ? "These are the rates of <b>" + nm + "</b>, " + Math.round(api.U(city.km)) + " " + word() + " away, so take the fare as a rough guide." : '<button type="button" class="tu-chip" data-do="city">Use ' + nm + " (" + Math.round(api.U(city.km)) + " " + word() + " away)</button>") + ' <button type="button" class="tu-chip" data-do="own">Type my own rates</button></p>';
			} else if (P[0] && !own && !city) h += '<p class="warn">We have no official rates near the pickup. The fare uses the rates of ' + esc(c.n) + '. <button type="button" class="tu-chip" data-do="own">Type my own rates</button></p>';
			if (busy === "ask") h += "<p>Looking for the route…</p>";
			else if (busy === "far" && P[0] && P[1]) h += '<p class="warn">These places are more than 400 km apart, too far for a taxi meter. The distance below was not changed.</p>';
			else if (R) {
				if (R.rough) h += '<p class="warn">' + esc(R.why) + " The distance is a guess: the straight line plus 30%.</p>";
				h += "<p><b>" + (R.rough ? "About " : "") + api.n1(api.U(R.km)) + " " + word() + ", " + mins(R.min) + "</b> " + (R.rough ? "of driving." : "on a clear road.") + (R.km > 300 ? " The calculator stops at 300 km." : "") + (hand ? ' You changed the distance by hand. <button type="button" class="tu-chip" data-do="back">Use the route again</button>' : "") + "</p>";
				if (!hand) { var w = TX.JAM.map(function (x, k) { return TX.jam(R.min, k); }); h += '<div class="jam" role="group" aria-label="Traffic">' + TX.JAM.map(function (x, k) { return '<button type="button" class="tu-chip" data-jam="' + w[k] + '" aria-pressed="' + (api.S.w === w[k] && w.indexOf(w[k]) === k) + '">' + x[0] + ": " + api.money(api.total(w[k])) + "</button>"; }).join("") + "</div>"; }
				if (c.f && city && city.sure && city.id === api.S.c && (P[0] && P[0].air || P[1] && P[1].air)) h += "<p>This city has fixed fares for some airport trips. If yours is one of them, press it under “Fixed fares in this city”.</p>";
				h += "<small>An estimate, with the tip and extras chosen below. The route service knows no live traffic: the traffic buttons add 0%, 15% or 40% of the drive as waiting time. Tolls and ferries are not included, and the driver may take another way.</small>";
			} else if ((P[0] || P[1]) && busy !== "far") h += "<p>Now choose the " + (P[0] ? "destination" : "pickup") + ".</p>";
			if (h === shown) return; shown = h; $("tx-res").innerHTML = h; $("tx-res").hidden = !h;
		}
		function word() { return api.unit() === "mi" ? "miles" : "km"; }
		function mins(m) { m = Math.max(1, Math.round(m)); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + m % 60 + " min"; }
		$("tx-res").addEventListener("click", function (v) {
			var j = v.target.closest("[data-jam]"), d = v.target.closest("[data-do]"); if (j) api.wait(+j.dataset.jam); if (!d) return;
			if (d.dataset.do === "own") $("tx-mine").click(); else if (d.dataset.do === "city") { api.pick(city.id); if (R && !hand) api.set(R.km, R.min); } else { hand = false; api.set(R.km, R.min); } paint();
		});

		/* ---------- the map ---------- */
		function dark() { return document.body.classList.contains("dark-mode"); }
		function load() {
			if (window.maplibregl) return Promise.resolve();
			return ML.reduce(function (p, b) { return p.catch(function () { return new Promise(function (ok, no) { var l = document.createElement("link"), s = document.createElement("script"); l.rel = "stylesheet"; l.href = b + "maplibre-gl.css"; document.head.appendChild(l); s.src = b + "maplibre-gl.js"; s.onload = function () { if (window.maplibregl) ok(); else no(); }; s.onerror = no; document.head.appendChild(s); }); }); }, Promise.reject());
		}
		function openMap() {
			$("tx-mapw").hidden = false; $("tx-mapb").hidden = true; seg(); if (mapP) return mapP;
			var box = $("tx-map"); box.innerHTML = '<p class="msg">Loading the map…</p>';
			return mapP = load().then(function () {
				var g = TX.GEO[api.S.c] || TX.GEO.vancouver, o = P[0] || P[1]; box.innerHTML = "";
				map = new maplibregl.Map({ container: box, style: "https://tiles.openfreemap.org/styles/" + (dark() ? "dark" : "liberty"), center: o ? [o.lon, o.lat] : [g[1], g[0]], zoom: o ? 12 : 10, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true }, cooperativeGestures: true });
				map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right"); map.getCanvas().setAttribute("aria-label", "Map. Tap it to set the pickup or the destination.");
				map.on("click", function (v) { var l = v.lngLat.wrap(); point(active, l.lat, l.lng); }); map.on("style.load", function () { line.ok = true; line(); });
				pinsNow(); fit(true);
			}).catch(function () { mapP = null; box.innerHTML = '<p class="msg">The map could not load. The search boxes and the distance slider still work.</p>'; });
		}
		function pinsNow() {
			if (!map) return; P.forEach(function (p, e) {
				if (!p) { if (pins[e]) { pins[e].remove(); pins[e] = null; } return; }
				if (!pins[e]) { var d = document.createElement("div"); d.className = "tx-pin " + (e ? "pb" : "pa"); d.innerHTML = "<span><em>" + (e ? "B" : "A") + "</em></span>"; d.title = (e ? "Destination" : "Pickup") + ": drag to move"; pins[e] = new maplibregl.Marker({ element: d, draggable: true, anchor: "bottom" }).setLngLat([p.lon, p.lat]).addTo(map); pins[e].on("dragend", function () { var l = pins[e].getLngLat().wrap(); point(e, l.lat, l.lng); }); d.addEventListener("click", function (v) { v.stopPropagation(); }); }
				pins[e].setLngLat([p.lon, p.lat]);
			});
		}
		function line() {
			if (!map || !line.ok) return;   // drawn by style.load when the style is there
			var d = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: R && R.line || [] } }, s = map.getSource("trip");
			if (s) s.setData(d); else { map.addSource("trip", { type: "geojson", data: d }); map.addLayer({ id: "trip-b", type: "line", source: "trip", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#1a1400", "line-width": 8 } }); map.addLayer({ id: "trip", type: "line", source: "trip", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffc928", "line-width": 5 } }); }
			map.setPaintProperty("trip", "line-dasharray", R && R.rough ? [1, 2] : null);
		}
		function fit(now) {
			if (!map || !P[0] && !P[1]) return; var b = new maplibregl.LngLatBounds(); P.forEach(function (p) { if (p) b.extend([p.lon, p.lat]); }); if (P[0] && P[1] && R && R.line) R.line.forEach(function (c) { b.extend(c); });
			map.fitBounds(b, { padding: { top: 60, bottom: 30, left: 40, right: 50 }, maxZoom: 14, duration: now || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600 });
		}
		function seg() { [].forEach.call($("tx-tap").children, function (b, k) { b.setAttribute("aria-pressed", String(k === active)); }); }
		$("tx-tap").onclick = function (v) { var b = v.target.closest("[data-e]"); if (b) { active = +b.dataset.e; seg(); } };
		$("tx-mapb").onclick = openMap;
		new MutationObserver(function () { var s = dark() ? "dark" : "liberty"; if (map && s !== openMap.s) { openMap.s = s; line.ok = false; map.setStyle("https://tiles.openfreemap.org/styles/" + s); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); openMap.s = dark() ? "dark" : "liberty";
		if (window.ResizeObserver) new ResizeObserver(function () { if (map) { map.resize(); clearTimeout(fit.t); fit.t = setTimeout(function () { fit(true); }, 120); } }).observe($("tx-map"));

		/* ---------- buttons ---------- */
		$("tx-swap").onclick = function () { var a = P[0], v = IN[0].value; P = [P[1], a]; IN[0].value = IN[1].value; IN[1].value = v; R = null; hand = false; city = null; whose(); changed(); go(); };
		$("tx-clear").onclick = function () { P = [null, null]; IN[0].value = IN[1].value = ""; R = city = null; hand = false; busy = ""; turn++; active = 0; seg(); changed(); IN[0].focus(); };
		if (!navigator.geolocation) $("tx-here").hidden = true;
		$("tx-here").onclick = function () { api.toast("Asking your device where you are…"); navigator.geolocation.getCurrentPosition(function (g) { point(0, g.coords.latitude, g.coords.longitude); }, function (x) { api.toast(x.code === 1 ? "Location is switched off for this page. Type the address." : "Your place was not found. Type the address."); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); };

		/* ---------- a shared trip: #from=lat,lon,name&to=lat,lon,name ---------- */
		(function () {
			if (!/(^#|&)(from|to)=/.test(location.hash)) return; var q = new URLSearchParams(location.hash.slice(1)), a = TX.fromLink(q.get("from")), b = TX.fromLink(q.get("to")), keep = [api.S.c, api.S.t, api.S.w, api.S.f, api.S.x];
			try { history.replaceState(history.state, "", location.pathname + location.search); } catch (e) {}
			if (a) { P[0] = a; IN[0].value = a.name; } if (b) { P[1] = b; IN[1].value = b.name; } if (!a && !b) return; active = a ? 1 : 0; if (a) city = TX.rates(a); openMap(); changed();
			// the link already names the city and the choices, so the pickup only confirms them
			if (a) whatIs(a).then(function (w) { if (P[0] !== a) return; if (w) { a.cc = w.cc; a.city = w.city; a.in = w.in; a.air = w.air; } city = TX.rates(a); paint(); }).catch(function () {}); if (a && b) { var flat = keep[3]; go(); if (flat != null) { var d0 = done; done = function (r) { done = d0; d0(r); api.S.f = flat; api.wait(api.S.w); }; } }
		})();
		return { paint: paint, hand: function () { if (R) hand = true; }, link: function () { return $("tx-share").checked && P[0] && P[1] ? "#from=" + encodeURIComponent(TX.toLink(P[0])) + "&to=" + encodeURIComponent(TX.toLink(P[1])) : ""; }, set: set, point: point, st: function () { return { P: P, R: R, city: city, hand: hand, busy: busy, map: map }; } };
	};
})();
