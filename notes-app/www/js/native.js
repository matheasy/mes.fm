/* Shared glue of the MES document apps (Notes, Sheets, Docs, Text) between the web tool and the phone (Capacitor plugin AppSave).
 * window.MESAPP = {name, folder, input, open, noHold, noBars} is set by each app's page before this file.
 *  - every "download" the tool makes opens a small sheet: Save to Files / Downloads, Share, (pictures) Save to Photos;
 *  - printing goes to the phone's print window (printer or PDF): window.print, and MESAppPrintDoc(document, title) for the tool's own frame;
 *  - files other apps open in or share with the app are given to the tool as if they had been picked;
 *  - the page keeps clear of the keyboard, follows light / dark, and Android's Back closes what is open.
 * In a normal browser (testing) saving falls back to a download. */
(function () {
	"use strict";
	var A = window.MESAPP || { name: "MES", folder: "MES" }, C = window.Capacitor, P = C && C.Plugins && C.Plugins.AppSave;
	var android = /Android/i.test(navigator.userAgent), doc = document.documentElement;
	doc.classList.add(android ? "is-android" : "is-ios");

	// newer Android WebViews offer the computer's file windows but never show them: the tools must take their other way (a download, which lands in the sheet below)
	if (P) ["showSaveFilePicker", "showOpenFilePicker", "showDirectoryPicker"].forEach(function (k) { if (k in window) { try { delete window[k]; delete Window.prototype[k]; } catch (e) { /* below */ } if (window[k]) try { Object.defineProperty(window, k, { value: undefined, configurable: true }); } catch (e) { /* ignore */ } } });

	// iOS answers fetch() of the app's own files with status 0: report them as 200
	if (!android && window.fetch) {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var u = typeof input === "string" ? input : (input && input.url) || "";
			return f0(input, init).then(function (r) {
				if (r.status !== 0 || /^https?:\/\/(?!localhost)/i.test(u)) return r;
				return r.arrayBuffer().then(function (b) { return new Response(b, { status: 200, headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" } }); });
			});
		};
	}

	// ---- size: the page always fills what the keyboard leaves free ----
	// iOS sometimes shrinks innerHeight together with the visible part, and only for a moment: compare with the page's own height, and look again a little later
	var vv = window.visualViewport, fitT = 0;
	function fit(e) {
		var h = vv ? vv.height : innerHeight, kb = Math.max(window.innerHeight, android ? 0 : doc.clientHeight) - h > 90;
		if (e) { clearTimeout(fitT); fitT = setTimeout(fit, 350); }
		doc.style.setProperty("--app-h", Math.round(h) + "px"); doc.style.setProperty("--app-t", Math.round(vv ? vv.offsetTop : 0) + "px");
		if (kb !== doc.classList.contains("kb")) { doc.classList.toggle("kb", kb); }
	}
	fit(); addEventListener("resize", fit); if (vv) { vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
	document.addEventListener("focusin", fit); document.addEventListener("focusout", fit);
	function nudge() { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60); }
	if (vv) { var lastH = 0; vv.addEventListener("resize", function () { if (Math.abs(vv.height - lastH) > 60) { lastH = vv.height; nudge(); } }); }

	// ---- light / dark: follows the phone unless chosen in the menu ----
	var mq = window.matchMedia && matchMedia("(prefers-color-scheme: dark)"), LOOK = "mes-app:look";
	function look() { try { return localStorage.getItem(LOOK) || "auto"; } catch (e) { return "auto"; } }
	var barsNow = "";
	function paintLook() { var l = look(), d = l === "dark" || (l === "auto" && !!(mq && mq.matches)); if (document.body.classList.contains("dark-mode") !== d) { document.body.classList.toggle("dark-mode", d); nudge(); } if (P && P.bars && !A.noBars && barsNow !== l + d) { barsNow = l + d; P.bars({ look: l, dark: d || !!A.dark, bg: getComputedStyle(document.body).getPropertyValue("--app-bar").trim() }).catch(function () { }); } var s = document.getElementById("app-look"); if (s) s.value = l; }
	// the system puts its own colours back when the phone turns or changes between light and dark: say it again afterwards
	function again() { setTimeout(function () { barsNow = ""; paintLook(); }, 700); }
	if (mq && mq.addEventListener) mq.addEventListener("change", function () { paintLook(); again(); });
	if (android) { addEventListener("orientationchange", again); document.addEventListener("visibilitychange", again); }

	// ---- saving ----
	function toast(msg) { var t = document.createElement("div"); t.className = "app-toast"; t.setAttribute("role", "status"); t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3600); }
	function b64(u8) { var s = "", i, CH = 0x8000; for (i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
	var MIME = { mesdraw: "application/octet-stream", mesproj: "application/octet-stream", psd: "image/vnd.adobe.photoshop", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12", ods: "application/vnd.oasis.opendocument.spreadsheet", csv: "text/csv", tsv: "text/tab-separated-values", txt: "text/plain", md: "text/markdown", rtf: "application/rtf", json: "application/json", html: "text/html", zip: "application/zip", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", pdf: "application/pdf" };
	function mimeOf(name, type) { var m = /\.([a-z0-9]+)$/i.exec(name || ""), t = m && MIME[m[1].toLowerCase()]; return t || String(type || "").split(";")[0] || "application/octet-stream"; }
	var busy = Promise.resolve();
	function send(blob, name, mode) {
		// one file at a time: the phone side has one file open
		var job = busy.then(function () { return P.saveBegin({ name: name }); }).then(function () {
			var CH = 3 * 1024 * 1024, at = 0;
			return (function next() { if (at >= blob.size) return; var part = blob.slice(at, at + CH); at += CH; return part.arrayBuffer().then(function (ab) { return P.saveChunk({ data: b64(new Uint8Array(ab)) }); }).then(next); })();
		}).then(function () { return P.saveEnd({ mode: mode, mime: mimeOf(name, blob.type), folder: A.folder }); });
		busy = job.catch(function () { });
		return job;
	}
	// A.saved: set by a tool right after its "download"; called once the file really is somewhere, not on Cancel (the edits then stay "unsaved")
	// A.shareCounts: Android can't say whether a share was finished; go on anyway
	function run(blob, name, mode, ok) { return send(blob, name, mode).then(function (r) { if (r && r.msg) toast(r.msg); if (ok && r && (r.saved === true || A.shareCounts && mode === "share" && r.saved !== false)) ok(); return r; }).catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); }); }
	function sheet(name, items) {
		var old = document.getElementById("as-scrim"); if (old) old.remove();
		var s = document.createElement("div"); s.id = "as-scrim"; s.innerHTML = '<div id="as-box" role="dialog" aria-label="Save"><div class="t"></div></div>';
		var box = s.firstChild; box.firstChild.textContent = name;
		items.concat([["Cancel", null]]).forEach(function (x, i) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = x[0]; if (i === 0) b.className = "p";
			b.onclick = function (e) { e.stopPropagation(); s.remove(); if (x[1]) x[1](); }; box.appendChild(b);
		});
		s.addEventListener("click", function (e) { e.stopPropagation(); if (e.target === s) s.remove(); });
		document.body.appendChild(s);
	}
	window.MESAppSave = function (blob, name) {
		if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
		var ok = A.saved; A.saved = null;
		var items = [], pic = /^image\/(png|jpe?g|gif|webp)/.test(mimeOf(name, blob.type));
		if (pic) items.push([android ? "Save to gallery" : "Save to Photos", function () { run(blob, name, "save", ok); }]);
		if (android) items.push(["Save to Downloads", function () { run(blob, name, "download", ok); }], ["Save to…", function () { run(blob, name, "files", ok); }]);
		else items.push(["Save to Files", function () { run(blob, name, "files", ok); }]);
		items.push(["Share…", function () { run(blob, name, "share", ok); }]);
		sheet(name, items);
	};
	window.MESAppKeep = P ? function (data, name) { return send(data instanceof Blob ? data : new Blob([data]), name, "keep"); } : null;
	// a click on a made-up <a download href="blob:..."> is how every tool saves
	var click0 = HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click = function () {
		var a = this, href = a.href || "";
		if (P && a.hasAttribute("download") && /^(blob|data):/.test(href)) { var nm = a.download || "file"; f1(href).then(function (r) { return r.blob(); }).then(function (b) { window.MESAppSave(b, nm); }).catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); }); return; }
		return click0.call(a);
	};
	var f1 = window.fetch.bind(window);

	// ---- printing ----
	function dataUrl(b) { return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { res(""); }; fr.readAsDataURL(b); }); }
	window.MESAppPrintDoc = function (d, title) {
		var root = d.documentElement.cloneNode(true), jobs = [];
		root.querySelectorAll("script,#as-scrim,.app-toast,#menu,#menu-scrim").forEach(function (x) { x.remove(); });
		root.querySelectorAll("[src^='blob:'],[srcset]").forEach(function (el) { el.removeAttribute("srcset"); var s = el.getAttribute("src"); if (/^blob:/.test(s || "")) jobs.push(f1(s).then(function (r) { return r.blob(); }).then(dataUrl).then(function (u) { el.setAttribute("src", u); }).catch(function () { })); });
		root.classList.add("is-print");
		// paper is always light: in dark mode the letters came out pale grey
		var bd = root.querySelector("body"), cs = root.querySelector("meta[name='color-scheme']"); if (bd) bd.classList.remove("dark-mode"); if (cs) cs.setAttribute("content", "light");
		return Promise.all(jobs).then(function () {
			var html = "<!doctype html>" + root.outerHTML, name = String(title || d.title || A.name).replace(/[\\/:*?"<>|]+/g, "-").replace(/\.(docx|xlsx|txt|md|html?)$/i, "").slice(0, 80) + ".html";
			return send(new Blob([html], { type: "text/html" }), name, "print");
		}).catch(function (e) { toast("Could not print: " + ((e && e.message) || e)); });
	};
	// the tools get ready for paper on beforeprint (light colours, every line of long code) and go back on afterprint; the copy is taken in between
	if (P) window.print = function () { window.dispatchEvent(new Event("beforeprint")); try { window.MESAppPrintDoc(document, A.title ? A.title() : ""); } finally { window.dispatchEvent(new Event("afterprint")); } };

	// ---- the clipboard on Android can only be read by the app, not by the page ----
	if (P && android && navigator.clipboard) { try { navigator.clipboard.readText = function () { return P.clipText().then(function (r) { return r.text || ""; }); }; } catch (e) { /* ignore */ } }

	// ---- files from other apps ----
	window.MESAppOpen = function (files) {
		if (A.open) return A.open(files);
		var inp = document.getElementById(A.input); if (!inp) return;
		var dt = new DataTransfer(); files.forEach(function (f) { dt.items.add(f); }); inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true }));
	};
	function takeOpened() {
		if (!P) return;
		P.takeOpened().then(function (r) {
			var list = (r && r.files) || []; if (!list.length) return;
			return Promise.all(list.map(function (x) { return fetch(C.convertFileSrc(x.path)).then(function (res) { return res.blob(); }).then(function (b) { return new File([b], x.name || "file", { type: mimeOf(x.name, b.type) }); }); })).then(window.MESAppOpen);
		}).catch(function (e) { toast("Could not open the file: " + ((e && e.message) || e)); });
	}

	// ---- iPhone / iPad: press and hold = the tools' right-click menus (Android sends "contextmenu" by itself) ----
	if (!android && !A.noHold) {
		var hold = 0, hx = 0, hy = 0, held = false;
		document.addEventListener("touchstart", function (e) {
			clearTimeout(hold); held = false; if (e.touches.length !== 1) return;
			var t = e.touches[0], el = e.target; if (t.touchType === "stylus" || !el.closest || el.closest("input,textarea,select,[contenteditable=true]")) return;
			hx = t.clientX; hy = t.clientY;
			hold = setTimeout(function () { held = !el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, view: window, clientX: hx, clientY: hy, button: 2 })); }, 550);
		}, { passive: true, capture: true });
		document.addEventListener("touchmove", function (e) { var t = e.touches[0]; if (Math.abs(t.clientX - hx) + Math.abs(t.clientY - hy) > 10) clearTimeout(hold); }, { passive: true, capture: true });
		document.addEventListener("touchend", function (e) { clearTimeout(hold); if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, { passive: false, capture: true });
		document.addEventListener("touchcancel", function () { clearTimeout(hold); }, true);
	}

	// ---- menu, links, Back ----
	function start() {
		paintLook();
		var menu = document.getElementById("menu"), scrim = document.getElementById("menu-scrim"), btn = document.getElementById("menu-btn"), sel = document.getElementById("app-look");
		function toggle(on) { menu.classList.toggle("open", on); scrim.classList.toggle("open", on); btn.setAttribute("aria-expanded", String(on)); }
		btn.addEventListener("click", function (e) { e.stopPropagation(); toggle(!menu.classList.contains("open")); });
		scrim.addEventListener("click", function () { toggle(false); });
		menu.addEventListener("click", function (e) { if (e.target.closest("a,button")) toggle(false); });
		if (sel) sel.addEventListener("change", function () { try { localStorage.setItem(LOOK, sel.value); } catch (e) { /* ignore */ } paintLook(); toggle(false); });
		paintLook();
		// Android's file window does not know every file ending and would grey those files out: show all files there
		if (android) document.querySelectorAll("input[type=file][accept]").forEach(function (i) { if (/\.[a-z]/i.test(i.accept)) i.accept = "*/*"; });
		window.MESAppBack = function () {
			var s = document.getElementById("as-scrim"); if (s) { s.remove(); return true; }
			if (menu.classList.contains("open")) { toggle(false); return true; }
			if (A.back && A.back()) return true;
			return false;
		};
		if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
		setTimeout(takeOpened, 350);
		if (P && P.addListener) { P.addListener("opened", takeOpened); if (A.pencil) P.addListener("pencil", A.pencil); }
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
	window.MESAppToast = toast;
})();
