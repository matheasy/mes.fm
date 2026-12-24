/* "Get the app": one small line on a tool page for the app that holds this tool (its own app first, else its bundle: "one of 55 tools in MES Simulators").
   Facts: /apps/apps.json (made by build_app_registry.py). Loaded by site-search.js after the page is ready, so no page has to be rebuilt.
   Says nothing: inside our own apps, for a platform without a link, where the page already shows an app (android-testers.js, desktop-card.js, .mes-applink),
   and for 90 days after the x. */
(function () {
	"use strict";
	var slug = location.pathname.replace(/^\/|\/$|(\/index)?\.html$/g, "").toLowerCase(), D = document, ua = navigator.userAgent || "";
	if (window.MESAppLinks || !/^[a-z0-9-]+$/.test(slug) || window.MESDesktop || window.MESDeskBridge || window.MESBUNDLE || window.Capacitor) return;
	var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), and = !ios && /Android/.test(ua), win = /Windows/.test(ua), mac = !ios && /Macintosh/.test(ua);
	var X = window.MESAppLinks = {
		/* the app for a page: its own app before a bundle, then one that has a link for this device */
		pick: function (apps, s, os) {
			var l = Object.keys(apps).map(function (k) { return Object.assign({ key: k }, apps[k]); }).filter(function (a) { return a.pages.indexOf(s) >= 0; });
			l.sort(function (a, b) { return (a.kind === "bundle") - (b.kind === "bundle"); });
			for (var i = 0; i < l.length; i++) { var u = X.link(l[i], os); if (u) return { app: l[i], url: u }; }
			return null;
		},
		link: function (a, os) { var L = a.links; return os === "ios" ? L.ios : os === "android" ? L.android : os === "mac" ? L.macstore || L.mac : os === "win" ? L.msstore || L.win : ""; }
	};
	var os = ios ? "ios" : and ? "android" : mac ? "mac" : win ? "win" : "", KEY = "mes-applink:";
	if (!os) return;
	function shows(q) { return Array.prototype.some.call(D.querySelectorAll(q), function (e) { return e.getClientRects().length > 0; }); }
	function busy() { return !!D.getElementById("android-testers-banner") || shows(".mes-applink,.mes-apppill,.mes-deskcard,.atb,#mes-android-pill"); }
	function gone(k) { try { return Date.now() - (+localStorage.getItem(KEY + k) || 0) < 90 * 864e5; } catch (e) { return false; } }
	function show(a, url) {
		if (busy() || D.querySelector(".mes-getapp")) return;
		var st = D.createElement("style"), at = D.querySelector(".page-description") || D.querySelector("#main-content h1"), p = D.createElement("p");
		if (!at) return;
		st.textContent = ".mes-getapp{display:flex;align-items:center;justify-content:center;gap:.5em;margin:.5em auto;font-size:.95em;line-height:1.4;text-align:center}html body .mes-getapp a{color:#1a5fa8;font-weight:600;text-decoration:underline}html body.dark-mode .mes-getapp a{color:#8cc4ff}" +
			".mes-getapp button{font:inherit;line-height:1;min-width:36px;min-height:36px;border:0;border-radius:50%;background:none;color:#5a6472;cursor:pointer}.mes-getapp button:hover{background:rgba(128,128,128,.18)}body.dark-mode .mes-getapp button{color:#b4bcc8}@media print{.mes-getapp{display:none}}";
		D.head.appendChild(st); p.className = "mes-getapp";
		var l = D.createElement("a"); l.href = url; if (/^https/.test(url)) { l.target = "_blank"; l.rel = "noopener"; }
		l.textContent = a.kind === "bundle" ? "Get the app: one of " + a.pages.length + " tools in " + a.name + ", free" : "Get the free app: " + a.name;
		var x = D.createElement("button"); x.type = "button"; x.textContent = "✕"; x.title = "Don't show this"; x.setAttribute("aria-label", x.title);
		x.onclick = function () { p.remove(); try { localStorage.setItem(KEY + a.key, Date.now()); } catch (e) { /* ignore */ } };
		p.appendChild(l); p.appendChild(x); at.parentNode.insertBefore(p, at.nextSibling);
	}
	fetch("/apps/apps.json").then(function (r) { return r.json(); }).then(function (j) {
		var r = X.pick(j.apps, slug, os); if (r && !gone(r.app.key)) setTimeout(function () { show(r.app, r.url); }, 900);   /* the other notes come first */
	}).catch(function () { /* no list, no line */ });
})();
