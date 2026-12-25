/* "Get the app" near the top of a tool page, for the app that holds this tool (its own app first, else its bundle: "one of 55 tools in MES Simulators").
   Facts: /apps/apps.json (made by build_app_registry.py). Loaded by site-search.js after the page is ready, so no page has to be rebuilt.
   On a Mac or Windows PC (2026-12-24): one closable row, "MES Draw: Get it for Mac", or the same link put first in the "Free app: Download on iPhone ..." row
   that a page already has, plus a "Mac App" / "Windows App" item in the menus. The link goes to the page's own download card (.mes-deskcard, all versions + how
   to install), else to that app on /desktop-apps: never straight to a file, because Safari does not tell which chip a Mac has.
   On a phone: one line, not beside another app note. Says nothing: inside our own apps, for a platform without a link, for 90 days after the x. */
(function () {
	"use strict";
	var slug = location.pathname.replace(/^\/|\/$|(\/index)?\.html$/g, "").toLowerCase(), D = document, ua = navigator.userAgent || "";
	if (window.MESAppLinks || !/^[a-z0-9-]+$/.test(slug) || window.MESDesktop || window.MESDeskBridge || window.MESBUNDLE || window.Capacitor) return;
	var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), and = !ios && /Android/.test(ua), win = /Windows/.test(ua), mac = !ios && /Macintosh/.test(ua);
	var X = window.MESAppLinks = {
		/* the apps for a page that have a link for this device: its own app, then a bundle marked "first" (MES Math), then any other bundle.
		   "quiet" = pages for which a bundle says nothing, although it holds them (percentagecalculator in MES Math) */
		all: function (apps, s, os) {
			var l = Object.keys(apps).map(function (k) { return Object.assign({ key: k }, apps[k]); }).filter(function (a) { return a.pages.indexOf(s) >= 0 && (a.quiet || []).indexOf(s) < 0 && X.link(a, os); });
			var rank = function (a) { return a.kind !== "bundle" ? 0 : a.first ? 1 : 2; };
			return l.sort(function (a, b) { return rank(a) - rank(b); }).map(function (a) { return { app: a, url: X.link(a, os) }; });
		},
		pick: function (apps, s, os) { return X.all(apps, s, os)[0] || null; },
		/* the second app of a page: only behind a bundle that goes first ("also in MES Calculators") */
		second: function (apps, s, os) { var l = X.all(apps, s, os); return l[0] && l[0].app.first && l[1] || null; },
		link: function (a, os) { var L = a.links; return os === "ios" ? L.ios : os === "android" ? L.android : os === "mac" ? L.macstore || L.mac : os === "win" ? L.msstore || L.win : ""; },
		/* the words of the computer row: [before the link, the link]; own = the row already names this very app ("Free app:") */
		words: function (a, os, own) {
			var on = os === "mac" ? "Mac" : "Windows";
			return own ? ["", "Get for " + on] : a.kind === "bundle" ? ["One of " + a.pages.length + " tools in " + a.name + ":", "Get it for " + on] : [a.name + ":", "Get it for " + on];
		}
	};
	var os = ios ? "ios" : and ? "android" : mac ? "mac" : win ? "win" : "", desk = os === "mac" || os === "win", KEY = "mes-applink:";
	if (!os) return;
	var SCREEN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" style="width:1.1em;height:1.1em;vertical-align:-.15em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="13" rx="2"></rect><path d="M8 21h8M12 16v5"></path></svg>';
	function shows(q) { return Array.prototype.some.call(D.querySelectorAll(q), function (e) { return e.getClientRects().length > 0; }); }
	function busy() { return !!D.getElementById("android-testers-banner") || shows(".mes-applink,.mes-apppill,.mes-deskcard,.atb,#mes-android-pill"); }
	function gone(k) { try { return Date.now() - (+localStorage.getItem(KEY + k) || 0) < 90 * 864e5; } catch (e) { return false; } }
	function css(t) { var st = D.createElement("style"); st.textContent = t; D.head.appendChild(st); }
	function spot() { return D.querySelector(".page-description") || D.querySelector("#main-content h1") || D.querySelector(".page-subtitle"); }
	function closer(p, k) {
		var x = D.createElement("button"); x.type = "button"; x.textContent = "✕"; x.title = "Don't show this"; x.setAttribute("aria-label", x.title);
		x.onclick = function () { p.remove(); try { localStorage.setItem(KEY + k, Date.now()); } catch (e) { /* ignore */ } };
		p.appendChild(x);
	}
	var CSS = ".mes-getapp{display:flex;align-items:center;justify-content:center;gap:.5em;margin:.5em auto;font-size:.95em;line-height:1.4;text-align:center}html body .mes-getapp a{color:#1a5fa8;font-weight:600;text-decoration:underline}html body:is(.dark-mode,.dark) .mes-getapp a{color:#8cc4ff}" +
		".mes-getapp button{font:inherit;line-height:1;min-width:36px;min-height:36px;border:0;border-radius:50%;background:none;color:#5a6472;cursor:pointer}.mes-getapp button:hover{background:rgba(128,128,128,.18)}body:is(.dark-mode,.dark) .mes-getapp button{color:#b4bcc8}@media print{.mes-getapp{display:none}}" +
		".mes-getapp--desk{flex-wrap:wrap;gap:.2em .7em;width:fit-content;max-width:100%;box-sizing:border-box;margin:.5em 0 .3em;padding:0 .1em 0 .85em;border:1px solid #333;border-radius:1.4em;text-align:left}html body .mes-getapp--desk a{color:#1560b0;font-weight:700;text-decoration:none;white-space:nowrap}html body .mes-getapp--desk a:hover{text-decoration:underline}" +
		"html body .mes-getapp--desk span{display:flex;align-items:center;gap:.4em;color:#333}html body:is(.dark-mode,.dark) .mes-getapp--desk{border-color:#e6edf3}html body:is(.dark-mode,.dark) .mes-getapp--desk span{color:#e6edf3}.mes-getapp--desk svg{flex:none;margin:0}" +
		".mes-deskcard--here{outline:3px solid #f5b301;outline-offset:3px}";

	/* phone: one centred line */
	function show(a, url, also) {
		if (busy() || D.querySelector(".mes-getapp")) return;
		var at = spot(), p = D.createElement("p"); if (!at) return;
		css(CSS); p.className = "mes-getapp";
		var l = D.createElement("a"); l.href = url; if (/^https/.test(url)) { l.target = "_blank"; l.rel = "noopener"; }
		l.textContent = a.kind === "bundle" ? "Get the app: one of " + a.pages.length + " tools in " + a.name + ", free" : "Get the free app: " + a.name;
		p.appendChild(l);
		if (also) { var m = l.cloneNode(false), t = D.createElement("span"); m.href = also.url; if (/^https/.test(also.url)) { m.target = "_blank"; m.rel = "noopener"; } else { m.removeAttribute("target"); m.removeAttribute("rel"); } m.textContent = also.app.name; t.textContent = "also in "; t.appendChild(m); p.style.flexWrap = "wrap"; p.appendChild(t); }
		closer(p, a.key); at.parentNode.insertBefore(p, at.nextSibling);
	}

	/* computer */
	function card() { return Array.prototype.filter.call(D.querySelectorAll(".mes-deskcard,#pd-desk"), function (c) { return c.getClientRects().length > 0; })[0]; }
	function deskLink(a, text) {
		var l = D.createElement("a"); l.href = "/desktop-apps#" + a.key; l.title = a.name + " for Mac and Windows: free, no account, no ads"; if (text) l.textContent = text;
		l.addEventListener("click", function (e) {
			var c = card(); if (!c || e.ctrlKey || e.metaKey || e.shiftKey) return;
			e.preventDefault(); c.classList.add("mes-deskcard--here"); setTimeout(function () { c.classList.remove("mes-deskcard--here"); }, 2500);
			var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; c.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
			var b = c.querySelector(".mdc-mine") || c.querySelector("a.mdc-b"); if (b) b.focus({ preventScroll: true });
		});
		return l;
	}
	function deskRow(a, also) {
		var pill = D.getElementById("mes-apppill") || D.querySelector("#android-testers-banner.mes-apppill"), w;
		if (pill) {                                                            /* closed by the visitor: leave it closed */
			if (pill.hidden || !pill.getClientRects().length) return;
			var t = pill.querySelector(".mes-apppill__t"); if (!t) return;
			w = X.words(a, os, a.kind !== "bundle"); pill.insertBefore(deskLink(a, a.kind === "bundle" ? a.name + " for " + (os === "mac" ? "Mac" : "Windows") : w[1]), t.nextSibling); return;
		}
		var at = spot(); if (!at || gone(a.key) || slug === "screenshot") return;   /* /screenshot opens with its own download buttons */
		var p = D.createElement("p"), s = D.createElement("span"); w = X.words(a, os, false);
		p.className = "mes-getapp mes-getapp--desk"; s.innerHTML = SCREEN; s.appendChild(D.createTextNode(w[0])); p.appendChild(s); p.appendChild(deskLink(a, w[1])); if (also) { var o = D.createElement("span"); o.appendChild(D.createTextNode("also in ")); o.appendChild(deskLink(also.app, also.app.name)); p.appendChild(o); } closer(p, a.key);
		at.parentNode.insertBefore(p, at.nextSibling);
	}
	/* "Mac App" / "Windows App": after the page's iPhone / Android App item (menus and the header row), else above Mobile Apps in every menu */
	function deskItems(a) {
		var done = [], label = " " + (os === "mac" ? "Mac App" : "Windows App");
		function add(ref, cls, before) {
			var ul = ref.parentNode; if (!ul || done.indexOf(ul) >= 0) return; done.push(ul);
			var n = ref.cloneNode(false), l = deskLink(a); n.removeAttribute("id"); n.classList.remove("mes-applink", "pc-applink"); n.removeAttribute("data-mandroid"); n.setAttribute("data-mapps", "1"); n.setAttribute("data-mdesk", "1");
			l.className = cls; l.innerHTML = SCREEN; l.appendChild(D.createTextNode(label)); n.appendChild(l); ul.insertBefore(n, before ? ref : ref.nextSibling);
		}
		var have = Array.prototype.slice.call(D.querySelectorAll("li[data-mandroid],li.mes-applink,li.pc-applink"));
		have.sort(function (x, y) { return y.hasAttribute("data-mandroid") - x.hasAttribute("data-mandroid"); }).forEach(function (li) { var l = li.querySelector("a"); if (l) add(li, l.className.replace(/\bactive-tab\b/, "")); });
		Array.prototype.forEach.call(D.querySelectorAll("li.navbar__item > a.navbar__link"), function (l) { if (/(^|mes\.fm)\/mobile-apps(\.html)?\/?$/.test(l.getAttribute("href") || "")) add(l.parentNode, "navbar__link", true); });
	}
	X.desk = function (a, also) { css(CSS); deskRow(a, also); deskItems(a); };

	fetch("/apps/apps.json").then(function (r) { return r.json(); }).then(function (j) {
		var r = X.pick(j.apps, slug, os), also = X.second(j.apps, slug, os); if (!r) return;
		if (desk) X.desk(r.app, also); else if (!gone(r.app.key)) setTimeout(function () { show(r.app, r.url, also); }, 900);   /* the other notes come first */
	}).catch(function () { /* no list, no line */ });
})();
