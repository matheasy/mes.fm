/* Runs first on every page of a bundle app (before the page's own scripts): address, look, text size, full screen, links to share. */
(function () {
	"use strict";
	var B = window.MESBUNDLE, D = document, R = D.documentElement, desk = !!window.MESDeskBridge, C = window.Capacitor, native = !!(C && C.isNativePlatform && C.isNativePlatform());
	var touch = native || (!desk && matchMedia("(pointer:coarse)").matches);
	R.classList.add(desk ? "ba-desk" : "ba-touch"); if (native && C.getPlatform && C.getPlatform() === "ios") R.classList.add("ba-ios");
	/* speaking to a page needs a service on the internet and the microphone, which the apps do not use: without these the pages hide their microphone buttons (the keyboard of a phone has its own) */
	["SpeechRecognition", "webkitSpeechRecognition"].forEach(function (k) { try { delete window[k]; if (window[k]) Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch (e) { } });
	window.__baErr = []; addEventListener("error", function (e) { if (e.message) window.__baErr.push(e.message + " " + (e.filename || "") + ":" + (e.lineno || "")); }); addEventListener("unhandledrejection", function (e) { window.__baErr.push("promise: " + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)); });
	function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

	/* ---------- the page keeps the address it has on the web (/orbit-simulator), so its own links and settings work ---------- */
	var real = location.pathname;
	if (B.kind === "tool" && /\/index\.html$/.test(real)) history.replaceState(history.state, "", "/" + B.slug + location.search + location.hash);
	/* an app that opens on a tool (bundle.json "start"): the first page of a window is that tool, later the list is the list */
	if (B.start) { try { var up = sessionStorage.getItem("ba:up"); sessionStorage.setItem("ba:up", "1"); if (!up && B.kind === "home" && !location.hash && /^\/(index\.html)?$/.test(location.pathname)) { R.style.visibility = "hidden"; location.replace("/" + B.start + "/index.html"); return; } } catch (e) { /* the list, then */ } }
	/* the app's web part was restarted on such an address: the start page came instead of the tool */
	if (B.kind === "home") { var s = location.pathname.replace(/^\/|\/$/g, ""); if (B.tools.concat(B.subs || []).indexOf(s) >= 0) { location.replace("/" + s + "/index.html" + location.search + location.hash); return; } }
	/* addresses of the app are never given to other people: they get the page on mes.fm */
	function web(t) { return typeof t === "string" ? t.split(location.protocol + "//" + location.host + "/").join("https://mes.fm/").replace(/(https:\/\/mes\.fm\/[a-z0-9-]+)\/index\.html/g, "$1") : t; }
	window.MESBundleWeb = web;
	if (navigator.clipboard && navigator.clipboard.writeText) { try { var wt = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = function (t) { return wt(web(t)).then(function (r) { if (window.MESBundleCopied) window.MESBundleCopied(web(t)); return r; }); }; } catch (e) { /* ignore */ } }
	/* Android's web view cannot share: links and text go to the app's own share sheet (native/MesShellPlugin.java) */
	if (!navigator.share && /Android/.test(navigator.userAgent) && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) navigator.share = function (d) { return d && d.files && d.files.length ? Promise.reject(new TypeError("files")) : window.Capacitor.Plugins.MesShell.share({ title: String(d.title || ""), text: String(d.text || ""), url: String(d.url || "") }); };
	if (navigator.share) { try { var sh = navigator.share.bind(navigator); navigator.share = function (d) { d = Object.assign({}, d); if (d.url) d.url = web(new URL(d.url, location.href).href); if (d.text) d.text = web(d.text); return sh(d); }; } catch (e) { /* ignore */ } }

	/* ---------- light / dark and text size, before anything is painted ---------- */
	var mq = matchMedia("(prefers-color-scheme: dark)");
	window.MESBundleLook = function () {
		var l = desk ? "auto" : lget("mes-app:look") || "auto", d = l === "dark" || (l === "auto" && mq.matches);
		R.classList.toggle("dark", d); R.style.colorScheme = d ? "dark" : "light"; if (D.body) D.body.classList.toggle("dark-mode", d);
	};
	window.MESBundleSize = function (v) {
		v = v || parseFloat(lget("ba:size")) || 100; R.style.setProperty("--ba-size", v / 100);
		if (v === 100) R.removeAttribute("data-mes-text-scale"); else R.setAttribute("data-mes-text-scale", v);
		D.dispatchEvent(new CustomEvent("mes-text-scale", { detail: { scale: v } })); return v;
	};
	window.MESBundleLook(); window.MESBundleSize();
	if (mq.addEventListener) mq.addEventListener("change", window.MESBundleLook);
	try { localStorage.removeItem("pageMode"); } catch (e) { /* ignore */ }

	/* ---------- "full screen" inside a phone app: the web view has none (iPhone) or a broken one (Android), so the box fills the app itself.
	   The pages' own code runs as with the real thing: document.fullscreenElement, the event, and :fullscreen in their styles (.ba-fs) ---------- */
	if (touch) {
		var fs = null, EP = Element.prototype;
		var fire = function (el) { (el || D).dispatchEvent(new Event("fullscreenchange", { bubbles: true })); dispatchEvent(new Event("resize")); setTimeout(function () { dispatchEvent(new Event("resize")); }, 120); };
		EP.requestFullscreen = EP.webkitRequestFullscreen = function () { if (fs) fs.classList.remove("ba-fs"); fs = this; fs.classList.add("ba-fs"); R.classList.add("ba-fs-on"); fire(fs); return Promise.resolve(); };
		D.exitFullscreen = D.webkitExitFullscreen = function () { var o = fs; if (o) { fs = null; o.classList.remove("ba-fs"); R.classList.remove("ba-fs-on"); fire(o); } return Promise.resolve(); };
		["fullscreenElement", "webkitFullscreenElement"].forEach(function (k) { Object.defineProperty(D, k, { configurable: true, get: function () { return fs; } }); });
		["fullscreenEnabled", "webkitFullscreenEnabled"].forEach(function (k) { Object.defineProperty(D, k, { configurable: true, get: function () { return true; } }); });
		var M = EP.matches; EP.matches = function (q) { return M.call(this, typeof q === "string" && q.indexOf(":fullscreen") >= 0 ? q.replace(/:fullscreen/g, ".ba-fs") : q); };
		var qs = D.querySelector; D.querySelector = function (q) { return qs.call(D, typeof q === "string" && q.indexOf(":fullscreen") >= 0 ? q.replace(/:fullscreen/g, ".ba-fs") : q); };
		/* styles the scripts add later */
		new MutationObserver(function (l) { l.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeName === "STYLE" && /:fullscreen/.test(n.textContent)) n.textContent = n.textContent.replace(/:(?:-webkit-full-screen|fullscreen)/g, ".ba-fs"); }); }); }).observe(R, { childList: true, subtree: true });
	}
	window.MESAPP = { name: B.name, folder: B.folder, noHold: true, noBars: true, back: function () { return window.MESBundleBack ? window.MESBundleBack() : false; } };
})();
