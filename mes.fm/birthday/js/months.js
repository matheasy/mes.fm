/* Famous birthdays by month (mes.fm/famous-birthdays-<month>). The lists are in the page already (build_birthday_pages.py); this adds: today's day marked,
 * portraits when a day comes near the screen, the field buttons and the search (over everyone of the month, from /birthday/data/MM.json). */
(function () {
	"use strict";
	var root = document.getElementById("bm"); if (!root) return;
	var $ = function (id) { return document.getElementById(id); }, M = +root.getAttribute("data-m"), now = new Date();
	var secs = [].slice.call(root.querySelectorAll(".bm-day")), bars = [].slice.call(root.querySelectorAll(".bm-bars button")), q = $("bm-q"), none = $("bm-none"), field = "", data = null, job = 0;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	secs.forEach(function (s) { s._ul = s.querySelector("ul"); s._html = s._ul.innerHTML; });
	if (window.MESPanel) MESPanel.add(root, { bar: root.querySelector(".bm-head"), remember: "birthday-month" });
	if (now.getMonth() + 1 === M) { var t = $("d" + now.getDate()), c = root.querySelector('.bm-cal a[data-d="' + now.getDate() + '"]'); if (t) { t.classList.add("bm-today"); t.querySelector("h3").insertAdjacentHTML("beforeend", ' <span class="bm-now">today</span>'); } if (c) c.classList.add("bm-today"); }

	/* portraits: same choice as on /birthday (Pictures off = nothing is loaded from Wikimedia) */
	var pics = true; try { pics = (JSON.parse(localStorage.getItem("mes-birthday:v1") || "{}") || {}).pics !== false; } catch (e) { /* no storage */ }
	function thumb(img) { var dir = img.slice(0, 2), f = encodeURIComponent(img.slice(3)); return "https://upload.wikimedia.org/wikipedia/commons/thumb/" + dir[0] + "/" + dir + "/" + f + "/120px-" + f + (/\.svg$/i.test(img) ? ".png" : /\.tiff?$/i.test(img) ? ".jpg" : ""); }
	function show(s) {
		var p = s.querySelector(".bm-pic"), img = p && p.getAttribute("data-img"); if (!img || p.firstChild) return;
		p.innerHTML = '<a href="https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(img.slice(3)) + '" target="_blank" rel="noopener" title="' + esc(p.getAttribute("data-n")) + ': photo from Wikimedia Commons"><img width="72" height="72" decoding="async" referrerpolicy="no-referrer" alt="' + esc(p.getAttribute("data-n")) + '" src="' + esc(thumb(img)) + '"></a>';
		p.querySelector("img").addEventListener("error", function () { p.innerHTML = ""; p.removeAttribute("data-img"); });
	}
	if (pics && "IntersectionObserver" in window) { var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); show(x.target); } }); }, { rootMargin: "300px" }); secs.forEach(function (s) { io.observe(s); }); }

	function load() {
		if (!data) data = fetch("/birthday/data/" + ("0" + M).slice(-2) + ".json?v=" + root.getAttribute("data-v")).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
			return j.rows.map(function (r) { var p = {}; j.cols.forEach(function (c, i) { p[c] = r[i]; }); p.d = +p.dob.slice(8, 10); p.n = norm(p.name + " " + p.desc + " " + p.country); return p; }).sort(function (a, b) { return a.rank - b.rank; });
		}).catch(function (e) { data = null; throw e; });
		return data;
	}
	function li(p) {
		var a = p.desc.replace(/\s*\((?:born |b\. |c\. )?[^()]*\d{3,4}[^()]*\)\s*$/, "").trim();
		return '<li><a href="' + esc(p.link || (p.wiki ? "https://en.wikipedia.org/wiki/" + encodeURIComponent(p.wiki) : "https://www.wikidata.org/wiki/" + p.id)) + '" target="_blank" rel="noopener">' + esc(p.name) + '</a> <span class="bm-l">' + (p.dod ? p.dob.slice(0, 4) + "–" + p.dod.slice(0, 4) : "born " + p.dob.slice(0, 4)) + "</span>" + (a ? '<span class="bm-a">' + esc(a) + "</span>" : "") + "</li>";
	}
	function apply() {
		var w = norm(q.value).split(/\s+/).filter(Boolean), my = ++job, on = field || w.length;
		bars.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-f") === field)); });
		root.classList.toggle("bm-filtered", !!on);
		if (!on) { secs.forEach(function (s) { s._ul.innerHTML = s._html; s.hidden = false; }); none.hidden = true; return; }
		none.hidden = false; none.textContent = "Looking…";
		load().then(function (all) {
			if (my !== job) return; var n = 0, by = {};
			all.forEach(function (p) { if (field && p.field !== field) return; for (var i = 0; i < w.length; i++) if (p.n.indexOf(w[i]) < 0) return; (by[p.d] = by[p.d] || []).push(p); n++; });
			secs.forEach(function (s) { var l = by[s.getAttribute("data-d")]; s.hidden = !l; if (l) s._ul.innerHTML = l.map(li).join(""); });
			none.innerHTML = (n ? "<strong>" + n.toLocaleString("en-US") + (n === 1 ? " person" : " people") + "</strong> found. " : "Nobody found. ") + '<button type="button" class="tu-btn" id="bm-clear">Show everyone</button>';
		}).catch(function () { if (my === job) none.textContent = "The full list could not be loaded. Check your connection and try again."; });
	}
	bars.forEach(function (b) { b.addEventListener("click", function () { var f = b.getAttribute("data-f"); field = field === f ? "" : f; apply(); if (field) { var y = q.closest(".tu-card"); y.scrollIntoView({ behavior: "smooth", block: "start" }); } }); });
	var tm; q.addEventListener("input", function () { clearTimeout(tm); tm = setTimeout(apply, 160); });
	root.addEventListener("click", function (e) {
		if (e.target.id === "bm-clear") { q.value = ""; field = ""; apply(); }
		var a = e.target.closest(".bm-cal a"); if (a) { var s = $("d" + a.getAttribute("data-d")); if (s && s.hidden) { q.value = ""; field = ""; apply(); } }
	});
})();
