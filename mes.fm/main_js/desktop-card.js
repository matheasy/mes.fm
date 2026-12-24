/* MESDeskCard: "Get the desktop app" card for a tool page (2026-12-23, /edits 002d014b034c).
   Markup: <div class="mes-deskcard" data-desktop-app="gallery" data-name="MES Gallery" hidden>one or two sentences (HTML)</div>
   Reads /<app>/desktop.json = {version, mac, macIntel, win, msstore, macstore}: only what is filled in gets a button, and with no
   link at all the card stays hidden. The build for this computer is marked (main_js/mac-chip.js). Not shown inside our own apps
   (window.MESDesktop / Capacitor). build_desktop_apps.py lists the same apps on /desktop-apps. */
(function () {
	if (window.MESDesktop || window.Capacitor) return;
	var KINDS = [["mac", "Mac (Apple chip)"], ["macIntel", "Mac (Intel)"], ["macstore", "Mac App Store"], ["msstore", "Microsoft Store"], ["win", "Windows (.exe)"]];
	var css = ".mes-deskcard{margin:1em 0;padding:0.9em 1.1em;border:1px solid #c9ced8;border-left:0.3em solid #2563eb;border-radius:0.5em;background:#f5f8ff;color:#1f2937;line-height:1.5;text-align:left;}" +
		".mes-deskcard[hidden]{display:none!important;}.mes-deskcard .mdc-h{font-weight:700;font-size:1.1em;color:inherit;margin:0 0 0.2em;}.mes-deskcard .mdc-t{color:inherit;margin:0 0 0.6em;}" +
		".mes-deskcard .mdc-row{display:flex;flex-wrap:wrap;gap:0.5em;margin:0;}.mes-deskcard a.mdc-b{display:inline-flex;align-items:center;min-height:2.75em;box-sizing:border-box;padding:0.4em 0.95em;border-radius:0.4em;border:2px solid #1d4ed8;background:#1d4ed8;color:#fff!important;font-weight:700;text-decoration:none!important;}" +
		".mes-deskcard a.mdc-b:hover{background:#1e3a8a;border-color:#1e3a8a;}.mes-deskcard a.mdc-mine{box-shadow:0 0 0 3px #f5b301;}.mes-deskcard .mdc-n{font-size:0.88em;color:inherit;opacity:0.9;margin:0.6em 0 0;}.mes-deskcard .mdc-n a{color:#1d4ed8;}" +
		"html body.dark-mode .mes-deskcard{background:#1a2233;border-color:#3a4a68;border-left-color:#5b8def;color:#e8ecf4;}html body.dark-mode .mes-deskcard .mdc-h,html body.dark-mode .mes-deskcard .mdc-t,html body.dark-mode .mes-deskcard .mdc-n{color:#e8ecf4;}html body.dark-mode .mes-deskcard .mdc-n a,html body.dark-mode .mes-deskcard .mdc-t a{color:#9cc0ff;}";
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function ok(u) { return /^(\/download\/|https:\/\/(apps\.microsoft\.com|apps\.apple\.com)\/)/.test(String(u || "")); }
	function links(j) { return j ? KINDS.filter(function (k) { return ok(j[k[0]]); }) : []; }
	function mark(box) {
		function go() { window.MESMacChip.detect().then(function (r) {
			var k = r.os === "win" ? (box.querySelector('[data-k="msstore"]') ? "msstore" : "win") : r.os === "mac" && r.chip ? (r.chip === "arm" ? "mac" : "macIntel") : "", b = k && box.querySelector('[data-k="' + k + '"]');
			if (b) { b.classList.add("mdc-mine"); b.title = "This one fits your computer"; }
		}); }
		if (window.MESMacChip) return go();
		var s = document.createElement("script"); s.src = "/main_js/mac-chip.js?v=1"; s.onload = go; document.head.appendChild(s);
	}
	function fill(box) {
		var app = box.getAttribute("data-desktop-app"); if (!/^[a-z0-9-]+$/.test(app || "")) return;
		fetch("/" + app + "/desktop.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
			var l = links(j); if (!l.length) return;
			var text = box.innerHTML, name = box.getAttribute("data-name") || "the app";
			box.innerHTML = '<div class="mdc-h">' + esc(name) + ' for Mac and Windows</div><div class="mdc-t">' + text + '</div><div class="mdc-row">' + l.map(function (k) {
				return '<a class="mdc-b" data-k="' + k[0] + '" href="' + esc(j[k[0]]) + '" rel="nofollow noopener"' + (/^https/.test(j[k[0]]) ? ' target="_blank"' : "") + ">" + k[1] + "</a>"; }).join("") +
				'</div><div class="mdc-n">Free, no account, no ads.' + (j.version ? " Version " + esc(j.version) + "." : "") + ' <a href="/desktop-apps#' + esc(app) + '">How to install</a></div>';
			box.hidden = false; mark(box);
		}).catch(function () {});
	}
	function run() {
		var all = document.querySelectorAll(".mes-deskcard[data-desktop-app]"); if (!all.length) return;
		var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
		Array.prototype.forEach.call(all, fill);
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
