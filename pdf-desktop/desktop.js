/* MES PDF desktop app: joins the mes.fm/pdf editor (js/pdf.js, global PD) to the app (window.MESPdfDesk, src/preload.js).
   Copied into www/js by build-www.py and loaded after pdf.js. */
(function () {
	"use strict";
	var D = window.MESPdfDesk, PD = window.PD, $ = PD.$; if (!D) return;
	window.__mesCloudLeaving = true;   // the app asks about unsaved changes itself (src/main.js), not the page's "leave site?" box
	PD.noKeep = true;                  // PDFs live on the disk: no copies in the browser database
	function homeOf(path, name) {
		return { name: name || path.split(/[\\/]/).pop(), path: path, same: function (o) { return o.path ? D.same(path, o.path) : false; }, changed: function () { return D.changed(path); }, write: function (u8) { return D.write(path, u8); } };
	}
	function near() { return PD.doc && PD.doc.home ? PD.doc.home.path : ""; }
	PD.pickHome = async function (name) { var r = await D.saveAs(name, near()); return r ? homeOf(r.path, r.name) : null; };
	PD.saveCopy = function (bytes, name) { return D.saveCopy(name, near(), bytes); };
	PD.printBytes = function (bytes, name) { return D.print(bytes, name); };

	/* every way of opening (menu, drop, Open button, double-click in Finder / Explorer) ends in PD.openHome, so Save knows the file */
	var open0 = PD.open, openHome0 = PD.openHome;
	PD.open = async function (f) {
		if (f.mesDirect) return open0.call(PD, f);
		var p = await D.pathFor(f); return p ? PD.openHome(f, homeOf(p, f.name)) : open0.call(PD, f);
	};
	PD.openHome = function (f, home) { f.mesDirect = true; return openHome0(f, home); };
	/* a second window on the same PDF: it has no files of its own. Whatever is opened there opens in the main window; the main window saves (PD.saveOther). */
	if (D.second) {
		PD.pickHome = null; PD.open = async function (f) { if (!(await D.toMain(f))) PD.toast("Open it in the main window", 4000); };
		document.documentElement.classList.add("pd-second"); var css = document.createElement("style"); css.textContent = "#pd-open,#pd-recbtn,#pd-openin,#pd-doctabs,#pd-tabtog{display:none !important}.pd-second #pd-name{display:block !important}"; document.head.appendChild(css);
	}
	function saveKey(as) { if (PD.saveOther && PD.saveOther(as)) return; if (D.second) PD.exportDialog(); else PD.saveHome(as); }
	async function openPath(p) {
		try { var r = await D.read(p), f = new File([r.bytes], r.name, { type: "application/pdf" }); await PD.openHome(f, homeOf(p, r.name)); }
		catch (e) { PD.toast("Could not open it: " + e.message, 6000); }
	}
	var q = Promise.resolve();
	D.onOpen(function (list) { list.forEach(function (p) { q = q.then(function () { return openPath(p); }); }); });

	/* recent PDFs (js/pdf.js recent.js draws the lists): the app remembers where the files are and opens the files themselves */
	PD.recentHost = {
		list: function () { return D.recent().then(function (l) { return l.map(function (x) { return { key: x.path, name: x.name, note: x.dir, time: x.time }; }); }); },
		open: function (p) { return D.openRecent(p); }, forget: function (p) { return D.forgetRecent(p); }, on: function (v) { return D.keepRecent(v); }
	};
	D.onRecent(function () { PD.showRecent(); });

	/* tell the app what is open: window title, menu items, the question on closing */
	var last = "";
	function report() {
		var d = PD.doc, s = { name: d ? d.name : "", path: d && d.home ? d.home.path : "", dirty: !!(d && PD.dirty), unsaved: PD.dirtyDocs().map(function (x) { return x.name; }) }, k = JSON.stringify(s);
		if (k !== last && !D.second) { last = k; D.state(s); }
		$("pd-export").disabled = !d;
	}
	["open", "history", "saved"].forEach(function (n) { PD.on(n, function () { setTimeout(report, 0); }); });
	var st0 = PD.status; PD.status = function () { st0.apply(PD, arguments); clearTimeout(report.t); report.t = setTimeout(report, 30); };

	function click(id) { var b = $(id); if (b) b.click(); }
	function typing() { var a = document.activeElement; return a && /INPUT|TEXTAREA/.test(a.tagName); }
	async function saveAll() {
		var list = PD.dirtyDocs();
		for (var i = 0; i < list.length; i++) { await PD.showDoc(list[i]); if (!(await PD.saveHome())) return D.savedAll(false); }
		D.savedAll(true);
	}
	var CMD = {
		"new": function () { PD.newBlank(); }, "web": function () { PD.openOnWeb(); }, "save": function () { saveKey(false); }, "save-as": function () { saveKey(true); }, "save-all": saveAll, "export": function () { PD.exportDialog(); var f = $("pd-x-flat"); if (f && !f.checked) f.click(); }, "print": function () { PD.printPdf(); },
		"close-tab": function () { PD.closeTab(); }, "next-tab": function () { PD.stepTab(1); }, "prev-tab": function () { PD.stepTab(-1); }, "find": function () { click("pd-findbtn"); },
		"undo": function () { if (typing()) document.execCommand("undo"); else { PD.endEdit(); PD.undo(); } }, "redo": function () { if (typing()) document.execCommand("redo"); else { PD.endEdit(); PD.redo(); } },
		"zoom-in": function () { click("pd-zin"); }, "zoom-out": function () { click("pd-zout"); }, "fit": function () { var z = PD.fitWidth(); if (z) { PD.setZoom(z); PD.fitMode = true; } },
		"read": function () { click("pd-readbtn"); }, "dark": function () { click("pd-darkbtn"); }, "side": function () { PD.flipSide(); }, "split-1": function () { PD.setSplit("1"); }, "split-2h": function () { PD.setSplit("2h"); }, "split-2v": function () { PD.setSplit("2v"); }, "split-4": function () { PD.setSplit("4"); }, "dup-tab": function () { if (PD.doc) PD.dupTab(); else PD.toast("Open a PDF first"); }, "same": function () { PD.sameWindow(); }, "pages": function () { click("pd-thumbbtn"); }, "bookmarks": function () { click("pd-bmbtn"); }
	};
	D.onCommand(function (c) { if (CMD[c] && (c === "save-all" || $("pd-modal").hidden)) CMD[c](); });
	// the page's own Ctrl/Cmd+S, O and P would act a second time next to the menu's: stop them before pdf.js sees them (the menu still gets the key)
	window.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && (!e.altKey || e.code === "KeyS") && /^Key[SOPW]$/.test(e.code)) e.stopImmediatePropagation(); }, true);

	/* the buttons: Save instead of Download, native Open box */
	var ex = $("pd-export"); ex.onclick = function () { saveKey(false); }; ex.title = "Save into the same file (" + (D.mac ? "Cmd" : "Ctrl") + "+S). File menu: Save As, flattened copy";
	["pd-open", "pd-e-open"].forEach(function (id) { var b = $(id); b.addEventListener("click", function (e) { e.stopImmediatePropagation(); D.open(); }, true); });
	$("pd-doctabs").addEventListener("click", function (e) { if (e.target.closest("#pd-dt-add")) { e.stopImmediatePropagation(); D.open(); } }, true);
	var h = $("pd-defhelp");
	function def() { if (h) D.isDefault().then(function (y) { h.hidden = y === true; $("pd-defis").hidden = y !== true; }, function () {}); }
	if (h) { h.onclick = function () { D.help().then(def, function (e) { PD.toast(e.message, 5000); }); }; window.addEventListener("focus", def); def(); }
	PD.showRecent();
	report(); if (!D.second) D.ready();
})();
