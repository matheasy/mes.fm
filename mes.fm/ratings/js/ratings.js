/* MES Ratings -- mes.fm/ratings
 * The results of the "Rate this page" stars (main_js/rating.js): Top rated (Bayesian average), Most rated, Recently rated,
 * filtered by section (the site search's categories) and words. Data: /api/rating?top=1 (CDN-cached 5 min); titles, sections
 * and thumbnails from /search/index.json. Without the API (local preview, or an error) it shows /ratings/data/sample.json,
 * clearly labelled. Plus a general feedback box that only ever sends by the visitor's own email or the contact form.
 * State in the URL: ?v=top|most|recent&c=<category>&q=<words>.
 */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("rt");
	if (!root) return;
	var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", '"': "&quot;", ">": "&gt;", "'": "&#39;" }[c]; }); };
	var fmt = function (n) { return Number(n).toLocaleString("en-US"); };
	var S = { v: "top", c: "", q: "" }, D = null, IDX = {}, CATS = [], SAMPLE = false, LIMIT = 100;

	(function readURL() {
		var qs = new URLSearchParams(location.search);
		if (/^(top|most|recent)$/.test(qs.get("v") || "")) S.v = qs.get("v");
		S.c = (qs.get("c") || "").slice(0, 30); S.q = (qs.get("q") || "").slice(0, 80);
	})();
	function writeURL() {
		var qs = new URLSearchParams();
		if (S.v !== "top") qs.set("v", S.v); if (S.c) qs.set("c", S.c); if (S.q) qs.set("q", S.q);
		var s = qs.toString();
		try { history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash); } catch (e) { /* ignore */ }
	}

	function getJSON(u) { return fetch(u, { credentials: "omit" }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
	var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]sample=1\b/.test(location.search);
	var ratingsP = (local ? Promise.reject(0) : getJSON("/api/rating?top=1"))
		.catch(function () { SAMPLE = true; return getJSON("/ratings/data/sample.json"); });
	var indexP = getJSON("/search/index.json").catch(function () { return { cats: [], p: [] }; });

	Promise.all([ratingsP, indexP]).then(function (r) {
		D = r[0] || { pages: [], recent: [], min: 5 };
		CATS = (r[1].cats || []).map(function (c) { return { id: c[0], label: c[1] }; });
		(r[1].p || []).forEach(function (p) { IDX[p[0]] = { t: p[1], w: p[2], c: CATS[p[4]] ? CATS[p[4]].id : "more", img: p[5] || "" }; });
		if (D.min) $("rt-min").textContent = D.min;
		tiles(); chips(); render();
		$("rt-src").innerHTML = SAMPLE ? "<b>Sample data:</b> the live ratings could not be loaded here, so this is a made-up example of how the page looks." :
			"Live ratings, refreshed every few minutes.";
	}).catch(function () { $("rt-src").textContent = "Could not load the ratings. Please try again later."; });

	/* owner view (2026-12-12): /api/rating-admin is behind the site password; shown only in a browser that has opened one of the
	   private pages (localStorage mes-owner = 1) or with ?owner=1. Every page's stars (also under 5 ratings) + each vote since the log began. */
	var OWN = null, O = { v: "pages", q: "" };
	(function ownerView() {
		var me = false; try { me = localStorage.getItem("mes-owner") === "1"; } catch (e) { /* ignore */ }
		if (/[?&]owner=1\b/.test(location.search)) { me = true; try { localStorage.setItem("mes-owner", "1"); } catch (e) { /* ignore */ } }
		if (!me) return;
		var p = local ? ratingsP.then(function (d) { /* local preview: made-up breakdowns from the sample */
			var pages = (d.pages || []).map(function (x, i) { var h = x.h || [0, 0, 0, x.n > 1 ? 1 : 0, Math.max(0, x.n - (x.n > 1 ? 1 : 0))]; return { p: x.p, n: x.n, h: h, avg: x.avg || 4.5, b: x.b, last: Date.now() - i * 3600e3 }; });
			return { min: d.min || 5, pages: pages, log: pages.slice(0, 6).map(function (x, i) { return { p: x.p, s: 5 - (i % 3), o: i === 2 ? 3 : 0, t: Date.now() - i * 5400e3 }; }), sample: true };
		}) : fetch("/api/rating-admin", { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
		Promise.all([p, indexP]).then(function (r) { OWN = r[0]; $("rt-own").hidden = false; if (OWN.sample) $("rt-ownnote").textContent = "Local preview: made-up numbers."; ownRender(); })
			.catch(function (e) { $("rt-own").hidden = false; $("rt-obody").innerHTML = '<p class="tu-note">' + (e === 401 ? 'Not signed in: open <a href="/ads">a private page</a> with the site password first, then reload this page.' : "Could not load the owner view right now.") + "</p>"; });
	})();
	function stars(n) { return '<span class="rt-ost" aria-label="' + n + ' stars">' + "★★★★★".slice(0, n) + '<span class="rt-ostoff">' + "★★★★★".slice(n) + "</span></span>"; }
	function ownMatch(p) { if (!O.q) return true; var inf = info(p), q = O.q.toLowerCase(); return (inf.t + " " + p).toLowerCase().indexOf(q) >= 0; }
	function ownRender() {
		if (!OWN) return;
		Array.prototype.forEach.call(document.querySelectorAll("#rt-otabs [role=tab]"), function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-o") === O.v)); });
		var box = $("rt-obody");
		if (O.v === "pages") {
			var list = OWN.pages.filter(function (x) { return ownMatch(x.p); });
			var key = OSORT[O.s] || OSORT.last, dir = O.d;
			list.sort(function (a, b) { var A = key(a), B = key(b), r = typeof A === "string" ? A.localeCompare(B) : (A - B); return (r * dir) || ((b.last || 0) - (a.last || 0)); });
			var th = function (k, label, cls) {
				var on = O.s === k, arrow = on ? (O.d > 0 ? " ▲" : " ▼") : "";
				return '<th class="' + (cls || "") + '" aria-sort="' + (on ? (O.d > 0 ? "ascending" : "descending") : "none") + '"><button type="button" class="rt-osort' + (on ? " is-on" : "") + '" data-s="' + k + '" title="Sort by ' + label + '">' + label + arrow + "</button></th>";
			};
			box.innerHTML = '<table class="rt-otable"><thead><tr>' + th("page", "Page") + th("n", "Ratings", "n") + th("five", "Stars (5 → 1)") + th("avg", "Average", "n") + th("b", "Fair score", "n") + th("last", "Last rated") + "</tr></thead><tbody>" +
				(list.map(function (x) {
					var inf = info(x.p), tot = x.n || 1;
					var bar = [4, 3, 2, 1, 0].map(function (i) { var c = x.h[i] || 0; return c ? '<span class="rt-oseg rt-oseg' + (i + 1) + '" style="flex-grow:' + c + '" title="' + c + " × " + (i + 1) + ' stars">' + c + "</span>" : ""; }).join("");
					var cnt = [4, 3, 2, 1, 0].map(function (i) { return (i + 1) + "★ " + (x.h[i] || 0); }).join(" · ");
					return '<tr><td><a href="' + esc(x.p) + '">' + esc(inf.t) + '</a><small>' + esc(x.p) + '</small></td><td class="n">' + fmt(x.n) + '</td><td><div class="rt-obar" title="' + esc(cnt) + '">' + bar + '</div>' + '<div class="rt-ocnt">' + [4, 3, 2, 1, 0].map(function (i) { var c = x.h[i] || 0; return '<span class="' + (c ? "rt-o" + (i + 1) : "is-0") + '" title="' + c + (c === 1 ? " person" : " people") + " gave " + (i + 1) + (i ? " stars" : " star") + '"><i>' + (i + 1) + "★</i><b>" + c + "</b></span>"; }).join("") + '</div></td><td class="n"><b>' + (x.avg != null ? x.avg.toFixed(2) : "–") + '</b></td><td class="n">' + (x.b != null ? x.b.toFixed(2) : "–") + "</td><td>" + (x.last ? esc(ago(x.last)) : "–") + "</td></tr>";
				}).join("") || '<tr><td colspan="6">No rated pages match.</td></tr>') + "</tbody></table>";
		} else {
			var lg = (OWN.log || []).filter(function (x) { return ownMatch(x.p); });
			var LS = { new: function (a, b) { return b.t - a.t; }, old: function (a, b) { return a.t - b.t; }, hi: function (a, b) { return b.s - a.s || b.t - a.t; }, lo: function (a, b) { return a.s - b.s || b.t - a.t; } };
			lg.sort(LS[O.ls] || LS.new);
			var lsb = function (k, l) { return '<button type="button" class="rt-chip" data-ls="' + k + '" aria-pressed="' + ((O.ls || "new") === k) + '">' + l + "</button>"; };
			box.innerHTML = '<div class="rt-chips rt-olsort">Sort: ' + lsb("new", "Newest") + lsb("old", "Oldest") + lsb("hi", "Most stars") + lsb("lo", "Fewest stars") + "</div>" + (lg.length ? '<ul class="rt-olog">' + lg.map(function (x) {
				var inf = info(x.p);
				return "<li>" + stars(x.s) + ' <a href="' + esc(x.p) + '">' + esc(inf.t) + '</a> <small>' + esc(ago(x.t)) + " · " + esc(new Date(x.t).toLocaleString()) + (x.o ? " · changed from " + x.o + "★" : "") + "</small></li>";
			}).join("") + "</ul>" : '<p class="tu-note">No votes logged yet.</p>') +
				'<p class="tu-note">Each vote is logged from Dec 12, 2026 (the newest 1,000 are kept). Earlier votes only show in the Pages tab as star counts.</p>';
		}
	}
	/* sortable owner table (2026-12-13): click a heading; again = other direction; kept in localStorage mes-ratings:osort */
	var OSORT = {
		page: function (x) { return (info(x.p).t || x.p).toLowerCase(); },
		n: function (x) { return x.n || 0; },
		five: function (x) { var h = x.h || []; return (h[4] || 0) * 1e6 + (h[3] || 0) * 1e3 - (h[0] || 0) - (h[1] || 0); },
		avg: function (x) { return x.avg != null ? x.avg : -1; },
		b: function (x) { return x.b != null ? x.b : -1; },
		last: function (x) { return x.last || 0; }
	};
	try { var os = JSON.parse(localStorage.getItem("mes-ratings:osort") || "null"); if (os && OSORT[os.s]) { O.s = os.s; O.d = os.d === 1 ? 1 : -1; } } catch (e) { /* ignore */ }
	if (!O.s) { O.s = "last"; O.d = -1; }
	$("rt-obody").addEventListener("click", function (e) {
		var ls = e.target.closest("[data-ls]"); if (ls) { O.ls = ls.getAttribute("data-ls"); ownRender(); return; }
		var b = e.target.closest("[data-s]"); if (!b) return;
		var k = b.getAttribute("data-s");
		if (O.s === k) O.d = -O.d; else { O.s = k; O.d = k === "page" ? 1 : -1; }
		try { localStorage.setItem("mes-ratings:osort", JSON.stringify({ s: O.s, d: O.d })); } catch (e2) { /* ignore */ }
		ownRender();
	});
	$("rt-otabs").addEventListener("click", function (e) { var b = e.target.closest("[data-o]"); if (!b) return; O.v = b.getAttribute("data-o"); ownRender(); });
	var oqt; $("rt-oq").addEventListener("input", function () { clearTimeout(oqt); var v = this.value; oqt = setTimeout(function () { O.q = v.trim().slice(0, 80); ownRender(); }, 150); });

	function info(p) { return IDX[p] || { t: p, w: "", c: "more", img: "" }; }
	function tiles() {
		var n = 0, s = 0, pages = D.pages.length;
		D.pages.forEach(function (x) { n += x.n; if (x.h) x.h.forEach(function (c, i) { s += c * (i + 1); }); });
		var shown = D.pages.filter(function (x) { return x.h; }), sn = shown.reduce(function (a, x) { return a + x.n; }, 0);
		var tile = function (v, l) { return '<div class="tu-stat"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + "</div></div>"; };
		$("rt-tiles").innerHTML = tile(fmt(n), "ratings") + tile(fmt(pages), "pages rated") +
			tile(sn ? (s / sn).toFixed(2) + " ★" : "–", "average (pages with " + (D.min || 5) + "+)");
	}
	function rows() {
		var list;
		if (S.v === "recent") {
			var by = {}; D.pages.forEach(function (x) { by[x.p] = x; });
			list = (D.recent || []).map(function (r) { return Object.assign({ t: r.t }, by[r.p] || { p: r.p, n: 0 }); });
		} else if (S.v === "most") list = D.pages.slice().sort(function (a, b) { return b.n - a.n || b.b - a.b; });
		else list = D.pages.filter(function (x) { return x.n >= (D.min || 5); });
		return list;
	}
	function matches(x) {
		var i = info(x.p);
		if (S.c && i.c !== S.c) return false;
		if (!S.q) return true;
		var hay = (i.t + " " + i.w + " " + x.p).toLowerCase();
		return S.q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) >= 0; });
	}
	function chips() {
		var counts = {}, all = rows(); all.forEach(function (x) { var c = info(x.p).c; counts[c] = (counts[c] || 0) + 1; });
		var h = '<button type="button" class="rt-chip" data-c="" aria-pressed="' + (!S.c) + '">All<small>' + all.length + "</small></button>";
		CATS.forEach(function (c) { if (counts[c.id]) h += '<button type="button" class="rt-chip" data-c="' + esc(c.id) + '" aria-pressed="' + (S.c === c.id) + '">' + esc(c.label) + "<small>" + counts[c.id] + "</small></button>"; });
		$("rt-chips").innerHTML = h;
	}
	function starBar(v) {
		var w = Math.max(0, Math.min(100, v / 5 * 100));
		return '<span class="rt-stars" aria-hidden="true">★★★★★<i style="width:' + w.toFixed(1) + '%">★★★★★</i></span>';
	}
	function hist(h) {
		var mx = Math.max.apply(null, h) || 1, out = '<span class="rt-hist" aria-hidden="true">';
		for (var k = 4; k >= 0; k--) out += "<span>" + (k + 1) + "★</span><span class=\"rt-hbar\"><i style=\"width:" + Math.round(h[k] / mx * 100) + '%"></i></span><b>' + (h[k] || 0) + "</b>";
		return out + "</span>";
	}
	function ago(t) {
		var m = Math.round((Date.now() - t) / 60000);
		if (m < 1) return "just now"; if (m < 60) return m + " min ago";
		var hh = Math.round(m / 60); if (hh < 48) return hh + " h ago";
		return Math.round(hh / 24) + " days ago";
	}
	function render() {
		var min = D.min || 5, list = rows().filter(matches), shown = list.slice(0, LIMIT);
		$("rt-list").innerHTML = shown.map(function (x, i) {
			var inf = info(x.p), th = inf.img ? '<img src="' + esc(inf.img) + '" alt="" loading="lazy" width="58" height="58">' : esc((inf.t || "?").charAt(0));
			var score;
			if (x.avg != null && x.h) score = starBar(x.avg) + '<span class="rt-num"><b>' + x.avg.toFixed(1) + "</b> <small>" + fmt(x.n) + " ratings</small></span>" + hist(x.h);
			else score = '<span class="rt-num"><b>' + fmt(x.n) + "</b> <small>" + (x.n === 1 ? "rating" : "ratings") + " (average after " + min + ")</small></span>";
			var label = x.avg != null ? x.avg.toFixed(1) + " out of 5 from " + x.n + " ratings" : x.n + " ratings";
			return '<li class="rt-row" aria-label="' + esc(inf.t + ": " + label) + '"><span class="rt-rank">' + (S.v === "recent" ? "" : (i + 1)) + '</span><span class="rt-th">' + th + "</span>" +
				'<span class="rt-main"><a class="rt-t" href="' + esc(x.p) + '">' + esc(inf.t) + '</a><span class="rt-w">' + esc(S.v === "recent" && x.t ? "Rated " + ago(x.t) + (inf.w ? " · " + inf.w : "") : (inf.w || x.p)) + "</span></span>" +
				'<span class="rt-score">' + score + "</span></li>";
		}).join("");
		var e = $("rt-empty");
		if (!list.length) {
			e.hidden = false;
			e.textContent = S.q || S.c ? "No rated pages match that filter." :
				S.v === "top" ? "No page has " + min + " ratings yet. Rate the pages you use: the stars are at the bottom of every page, just above the comments." : "No ratings yet.";
		} else if (list.length > LIMIT) { e.hidden = false; e.textContent = "Showing the first " + LIMIT + " of " + fmt(list.length) + ". Use the filter to narrow it down."; }
		else e.hidden = true;
		Array.prototype.forEach.call(document.querySelectorAll("#rt-tabs [role=tab]"), function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-v") === S.v)); });
	}

	$("rt-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (!b || !D) return; S.v = b.getAttribute("data-v"); chips(); render(); writeURL(); });
	$("rt-tabs").addEventListener("keydown", function (e) {
		if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
		var tabs = Array.prototype.slice.call(this.querySelectorAll("[role=tab]")), i = tabs.indexOf(document.activeElement);
		if (i < 0) return; var j = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length; tabs[j].focus(); tabs[j].click();
	});
	$("rt-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (!b || !D) return; S.c = b.getAttribute("data-c"); chips(); render(); writeURL(); });
	var qt; $("rt-q").value = S.q;
	$("rt-q").addEventListener("input", function () { clearTimeout(qt); var v = this.value; qt = setTimeout(function () { S.q = v.trim().slice(0, 80); if (D) render(); writeURL(); }, 150); });

	/* general feedback: the contact form, prefilled; nothing stored */
	var ta = $("rt-fbta");
	function fb() {
		var text = ta.value.trim().slice(0, 1500), subj = "Feedback on mes.fm";
		$("rt-form").href = "/contact?subject=" + encodeURIComponent(subj) + (text ? "&message=" + encodeURIComponent(text) : "");
	}
	ta.addEventListener("input", fb);
	try { var d = localStorage.getItem("mes-ratings:draft"); if (d) { ta.value = d; fb(); } ta.addEventListener("input", function () { try { localStorage.setItem("mes-ratings:draft", ta.value.slice(0, 1500)); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
})();
