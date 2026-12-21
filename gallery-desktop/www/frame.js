/* runs first inside gallery.html and watch.html: hands the page its host from the shell, keeps the look in step, and tells the shell when the page
   wants the whole window (the viewer, Fill window) */
(function () {
	"use strict";
	var H = null; try { H = window.parent !== window && window.parent.MESShell; } catch (e) {}
	var page = document.documentElement.dataset.page;
	window.MES_GALLERY_DATA = "data/"; window.MES_AI_LIB = "vendor/transformers.min.js"; window.MES_AI_WASM = "vendor/";
	/* iPhone: the app's own files come back from fetch() with status 0 although the body is there: report them as 200 */
	if (location.protocol === "capacitor:") {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var u = typeof input === "string" ? input : (input && input.url) || String(input);
			return f0(input, init).then(function (r) { if (r.status !== 0 || /^https?:/i.test(u)) return r; return r.arrayBuffer().then(function (b) { return new Response(b, { status: 200, headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" } }); }); });
		};
	}
	if (!H) return;
	if (page === "gallery") window.MESGalleryHost = H.gallery; else window.MESWatchHost = H.watch;
	document.documentElement.classList.add(H.phone ? "app-phone" : "app-desktop");
	/* links to mes.fm pages and other sites open in the normal browser */
	window.open = function (u) { if (u) H.open(new URL(u, "https://mes.fm/").href); return { closed: false, close: function () {} }; };
	document.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("a[href]"); if (!a || a.getAttribute("href")[0] === "#" || a.hasAttribute("download")) return; e.preventDefault(); H.open(a.href.replace(/^(mesapp:\/\/app|capacitor:\/\/localhost|https:\/\/localhost)\//, "https://mes.fm/")); });
	document.addEventListener("DOMContentLoaded", function () {
		document.body.classList.toggle("dark-mode", H.dark());
		var was = false; function look() { var c = document.body.classList, on = c.contains("mg-viewing") || c.contains("mg-filling") || !!document.querySelector(".mes-pfill"); if (on !== was) { was = on; H.full(page, on); } }
		new MutationObserver(look).observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: page === "watch" });
	});
})();
