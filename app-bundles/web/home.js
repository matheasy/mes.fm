/* The home page of a bundle app: search, groups, favourites, recently used. */
(function () {
	"use strict";
	var D = document, $ = function (i) { return D.getElementById(i); }, L = window.MESBUNDLE_LIST, q = $("ba-q"), out = $("ba-out"), chips = $("ba-chips"), T = {}, group = "";
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "").replace(/½/g, "half"); }
	L.groups.forEach(function (g) { g.tools.forEach(function (t) { t.g = g.name; t.x = norm(t.t + " " + t.d + " " + g.name + " " + t.s + " " + (t.k || "")); T[t.s] = t; }); });
	var STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/></svg>';
	function tiled(t) { return (window.MESBUNDLE.tiles || []).indexOf(t.s) >= 0; }   /* bundle.json "tiles": big pictures (games) */
	function card(t, favs) {
		var on = favs.indexOf(t.s) >= 0;
		if (tiled(t)) return '<div class="ba-card ba-tile"><a href="/' + t.s + '"><img src="/bundle/tiles/' + t.s + '.webp" alt="" width="320" height="240"><span class="ba-t"><b>' + esc(t.t) + "</b><span>" + esc(t.d) + '</span></span></a><button type="button" data-fav="' + t.s + '" aria-pressed="' + on + '" aria-label="' + esc(t.t) + ': favourite">' + STAR + "</button></div>";
		return '<div class="ba-card"><a href="/' + t.s + '"><img src="/bundle/icons/' + t.s + '.webp" alt="" width="64" height="64" loading="lazy"><span class="ba-t"><b>' + esc(t.t) + "</b><span>" + esc(t.d) + '</span></span></a><button type="button" data-fav="' + t.s + '" aria-pressed="' + on + '" aria-label="' + esc(t.t) + ': favourite">' + STAR + "</button></div>";
	}
	function sec(name, list, favs, extra) { return list.length ? '<section class="ba-sec"><h2>' + esc(name) + (extra || "") + '</h2><div class="ba-grid' + (list.some(tiled) ? " ba-tiles" : "") + '">' + list.map(function (t) { return card(t, favs); }).join("") + "</div></section>" : ""; }
	function paint() {
		$("ba-qx").hidden = !q.value;
		var S = window.MESBundleStore, favs = S.fav(), w = norm(q.value).split(/\s+/).filter(Boolean), h = "";
		if (w.length) {
			var hit = Object.keys(T).map(function (k) { return T[k]; }).filter(function (t) { return w.every(function (x) { return t.x.indexOf(x) >= 0; }); }).sort(function (a, b) { var A = norm(a.t).indexOf(w[0]), C = norm(b.t).indexOf(w[0]); return (A < 0 ? 99 : A) - (C < 0 ? 99 : C); });
			var ans = window.MESBundleAnswer ? window.MESBundleAnswer(q.value) : "";   /* a bundle's own answer to what was typed (home-extra.js) */
			h = ans && !hit.length ? ans : ans + (hit.length ? sec(hit.length + " found", hit, favs) + (window.MESBundleAfter ? window.MESBundleAfter(q.value) : "") : '<p class="ba-none">Nothing found for “' + esc(q.value) + '”. Try one word, like ' + esc(window.MESBUNDLE.hint) + '.</p>');
		} else {
			if (!group || group === "*") h += sec("Favourites", favs.map(function (s) { return T[s]; }), favs);
			if (group === "*" && !favs.length) h = '<p class="ba-none">No favourites yet. Tap the star of one you like.</p>';
			if (!group) { h += sec(window.MESBUNDLE.recent || "Recently used", S.recent().slice(0, 4).map(function (s) { return T[s]; }), favs, ' <button type="button" id="ba-clear">Clear</button>'); }
			if (group !== "*") L.groups.forEach(function (g) { if (!group || group === g.name) h += sec(g.name, g.tools, favs); });
			if (!group && L.others.length) h += '<section class="ba-sec"><h2>More from MES, in apps of their own</h2><div class="ba-grid">' + L.others.map(function (o) { return '<div class="ba-card ba-card--out"><a href="' + esc(o.u || "https://mes.fm/" + o.s) + '" target="_blank" rel="noopener"><img src="/bundle/icons/' + o.s + '.webp" alt="" width="64" height="64" loading="lazy"><span class="ba-t"><b>' + esc(o.a) + " ↗</b><span>" + esc(o.d) + "</span></span></a></div>"; }).join("") + '</div><p class="ba-more"><a href="https://mes.fm/all" target="_blank" rel="noopener">See all MES apps ↗</a></p></section>';
		}
		out.innerHTML = h;
		Array.prototype.forEach.call(chips.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.g === group && !w.length)); });
	}
	chips.innerHTML = [["", "All"], ["*", "★ Favourites"]].concat(L.groups.map(function (g) { return [g.name, g.name]; })).map(function (c) { return '<button type="button" data-g="' + esc(c[0]) + '">' + esc(c[1]) + "</button>"; }).join("");
	chips.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; group = b.dataset.g; q.value = ""; keep(); paint(); scrollTo(0, 0); });
	q.addEventListener("input", function () { keep(); paint(); }); q.addEventListener("search", function () { keep(); paint(); });
	$("ba-qx").addEventListener("click", function () { q.value = ""; keep(); paint(); q.focus(); });
	q.addEventListener("keydown", function (e) { if (e.key === "Enter") { var a = out.querySelector(".ba-card a"); q.blur(); if (q.value && a) a.click(); } });
	out.addEventListener("click", function (e) {
		var b = e.target.closest("[data-fav]"); if (b) { e.preventDefault(); window.MESBundleStore.toggle(b.dataset.fav); var y = scrollY; paint(); scrollTo(0, y); return; }
		if (e.target.id === "ba-clear") { window.MESBundleStore.clearRecent(); paint(); }
	});
	$("ba-dice").onclick = function () { var k = Object.keys(T); window.MESBundleStore.open(k[Math.floor(Math.random() * k.length)]); };
	/* coming back from a tool shows the list as it was left */
	function keep() { try { sessionStorage.setItem("ba:home", JSON.stringify({ q: q.value, g: group, y: scrollY })); } catch (e) { /* ignore */ } }
	addEventListener("pagehide", keep); out.addEventListener("click", keep, true);
	window.MESBundleHomeBack = function () { if (!q.value && !group) return false; q.value = ""; group = ""; keep(); paint(); scrollTo(0, 0); return true; };
	addEventListener("DOMContentLoaded", function () {
		var st = null; try { st = JSON.parse(sessionStorage.getItem("ba:home")); } catch (e) { /* ignore */ }
		if (st) { q.value = st.q || ""; group = st.g || ""; } paint(); if (st && st.y) scrollTo(0, st.y); if (location.hash === "#find") { q.focus(); q.select(); }
	});
})();
