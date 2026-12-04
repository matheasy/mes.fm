/* MES Things I Use (mes.fm/things-i-use).
   THE DATA TABLE: edit PRODUCTS below. Each product:
     id    short name, used as #id link
     name  what it is
     cat   category (chips are made from these)
     ic    emoji shown until a picture exists
     img   optional picture path, e.g. "/things-i-use/img/socks.jpg"
     note  why I use it (my own words)
     q     words for the Amazon search link (used when ca / us are empty)
     ca    optional exact Amazon.ca product link (paste the SiteStripe link here)
     us    optional exact Amazon.com product link
     mes   optional [label, link] to a mes.fm page about it
   TAG.ca / TAG.us = the Associates tracking ids (e.g. "mesfm-20"). Once set, every link carries
   them, including the search links, so the page earns even before exact links are pasted. */
(function () {
	"use strict";
	var TAG = { ca: "mes01b-20", us: "" };
	var PRODUCTS = [
		{ id: "toe-socks", name: "Five-finger toe socks", cat: "Clothes", ic: "🧦",
		  note: "Each toe gets its own pocket, so the toes spread out and don't rub. I wear them every day.",
		  q: "five finger toe socks" },
		{ id: "chocolate", name: "Chocolate (cocoa) powder", cat: "Food", ic: "🍫",
		  note: "Goes in my drinks and smoothies. Pure cocoa, no sugar added, so I choose how sweet it gets.",
		  q: "unsweetened cocoa powder" },
		{ id: "gyroscope", name: "Precision gyroscopes", cat: "Science", ic: "🌀",
		  note: "The spinning tops in the MES Experiments and anti-gravity videos. Great for seeing precession and nutation with your own hands.",
		  q: "precision gyroscope", mes: ["MES Experiments", "/experiments"] },
		{ id: "curved-monitor", name: "Samsung curved monitor", cat: "Desk", ic: "🖥️",
		  note: "A big curved screen: room for the video editor, the browser and notes side by side. It is why every mes.fm tool has a Fill window button.",
		  q: "samsung curved monitor" },
		{ id: "standing-desk", name: "Standing desk", cat: "Desk", ic: "🧍",
		  note: "Electric sit-stand desk. I switch between sitting and standing during long editing and livestream days.",
		  q: "electric standing desk" },
		{ id: "shaver", name: "Electric shaver", cat: "Personal care", ic: "🪒",
		  note: "Quick and dry, no cuts. Easy to take on trips.",
		  q: "electric shaver" }
	];

	var root = document.getElementById("ti");
	if (!root) return;
	var grid = document.getElementById("ti-grid"), chipsEl = document.getElementById("ti-chips"),
		qEl = document.getElementById("ti-q"), noneEl = document.getElementById("ti-none");
	var KEY = "mes-things-i-use:v1", S = {};
	try { S = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { S = {}; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

	function guessStore() {
		var tz = "", lang = (navigator.language || "").toLowerCase();
		try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
		if (/-ca$/.test(lang) || /^America\/(Vancouver|Edmonton|Calgary|Regina|Winnipeg|Toronto|Montreal|Halifax|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit)/.test(tz)) return "ca";
		return "us";
	}
	var store = S.store === "ca" || S.store === "us" ? S.store : guessStore();
	var cat = "All";

	function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function withTag(url, st) {
		var t = TAG[st];
		if (!t) return url;
		try { var u = new URL(url); u.searchParams.set("tag", t); return u.toString(); } catch (e) { return url; }
	}
	function linkFor(p, st) {
		var host = st === "ca" ? "https://www.amazon.ca" : "https://www.amazon.com";
		var url = p[st] || (host + "/s?k=" + encodeURIComponent(p.q || p.name));
		return withTag(url, st);
	}
	function render() {
		var cats = ["All"];
		PRODUCTS.forEach(function (p) { if (cats.indexOf(p.cat) < 0) cats.push(p.cat); });
		chipsEl.innerHTML = cats.map(function (c) {
			return '<button type="button" class="ti-chip" aria-pressed="' + (c === cat) + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>";
		}).join("");
		var words = (qEl.value || "").toLowerCase().split(/\s+/).filter(Boolean);
		var list = PRODUCTS.filter(function (p) {
			if (cat !== "All" && p.cat !== cat) return false;
			var hay = (p.name + " " + p.note + " " + p.cat).toLowerCase();
			return words.every(function (w) { return hay.indexOf(w) >= 0; });
		});
		grid.innerHTML = list.map(function (p) {
			var pic = p.img ? '<img class="ti-img" src="' + esc(p.img) + '" alt="" loading="lazy">' : '<span class="ti-ic" aria-hidden="true">' + p.ic + "</span>";
			var exact = !!p[store];
			return '<article class="ti-card" id="' + esc(p.id) + '">' + pic +
				'<span class="ti-cat">' + esc(p.cat) + '</span><h2 class="ti-name">' + esc(p.name) + '</h2><p class="ti-note">' + esc(p.note) + "</p>" +
				(p.mes ? '<p class="ti-mes"><a href="' + esc(p.mes[1]) + '">' + esc(p.mes[0]) + " &rarr;</a></p>" : "") +
				'<a class="ti-buy" href="' + esc(linkFor(p, store)) + '" target="_blank" rel="sponsored nofollow noopener">' +
				(exact ? "See it on " : "Find it on ") + (store === "ca" ? "Amazon.ca" : "Amazon.com") + "</a></article>";
		}).join("");
		noneEl.hidden = list.length > 0;
		root.querySelectorAll("[data-store]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-store") === store)); });
	}
	chipsEl.addEventListener("click", function (e) { var b = e.target.closest("[data-cat]"); if (b) { cat = b.getAttribute("data-cat"); render(); } });
	root.querySelector(".ti-store").addEventListener("click", function (e) {
		var b = e.target.closest("[data-store]"); if (!b) return;
		store = b.getAttribute("data-store"); S.store = store; save(); render();
	});
	qEl.addEventListener("input", render);
	render();
	if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
	window.MESThingsIUse = { PRODUCTS: PRODUCTS, TAG: TAG, linkFor: linkFor };
})();
