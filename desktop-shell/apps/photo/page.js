/* MES Photo Editor for the desktop: joins mes.fm/photo's own functions (window.PE) to the shell (desk.js). Every tab is a document with one file:
   a project (.mesproj), a PSD, or a flat picture. The page's own three ways of keeping files (linked project, linked PSD, downloads) are led to the
   shell, so there is one Save for all of them. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, $ = function (id) { return document.getElementById(id); }, WRITES = ["mesproj", "png", "jpg", "jpeg", "webp", "psd"], FLAT = /^(png|jpe?g|webp)$/;
	if (!window.MESDesk || !PE || !window.__mesAttach) return;
	var T = window.__mesAttach, cfg = T.cfg, nextExt = "", quiet = false, toast0 = PE.toast;
	$("pe").classList.add("pe-win"); document.documentElement.classList.add("pe-win-on"); [].forEach.call(document.querySelectorAll(".pe-pk"), function (e) { if (MESDesk.mac) e.textContent = "⌘V"; });
	PE.toast = function (t, ms) { if (!quiet) toast0(t, ms); };
	function extOf(n) { return (/\.([a-z0-9]+)$/i.exec(n || "") || ["", ""])[1].toLowerCase(); }
	function tabOf(d) { return PE.tabs().find(function (t) { return (t === PE.tabCurrent() ? PE.doc : t.doc) === d; }); }
	function docs() { return PE.tabs().map(function (t) { return t === PE.tabCurrent() ? PE.doc : t.doc; }).filter(Boolean); }
	function dirty(d) { var t = tabOf(d); if (!t) return false; return t === PE.tabCurrent() ? !!PE.dirty && (PE.hist.stack.length > 1 || !!d.renamed) : !!t.dirty && (t.stack || []).length > 1; }
	function typing() { var a = document.activeElement; return !!a && (a.tagName === "TEXTAREA" || a.isContentEditable || (a.tagName === "INPUT" && !/range|checkbox|radio|button|color/.test(a.type))); }
	/* one layer that a PNG or JPEG can hold as it is */
	function isFlat(d) { var L = d.layers; return L.length === 1 && !PE.isGroup(L[0]) && L[0].type !== "text" && !L[0].mask && !PE.hasFx(L[0]); }

	/* ---------- one kind of saving ---------- */
	cfg.writeName = function (n) { return WRITES.indexOf(extOf(n)) >= 0 ? n : String(n || "image").replace(/\.[A-Za-z0-9]{1,8}$/, "") + ".mesproj"; };
	cfg.name = function (d) { var l = T.L(d), b = window.MESImg.cleanFileName(String(l ? l.name : d.name || "image").replace(/\.(mesproj|psd|xcf|png|jpe?g|webp|gif|bmp|avif|svg|ico)$/i, "")) || "image"; return b + "." + (nextExt || (l && extOf(l.name)) || "mesproj"); };
	cfg.dirty = dirty;
	var mark = null;
	cfg.bytes = function (d, name) {
		if (d !== PE.doc) return Promise.reject(new Error("That picture was closed.")); if (PE.flushPending) PE.flushPending();
		var e = extOf(name), H = PE.hist; mark = { d: d, at: H.stack[H.idx] };
		var p = e === "psd" ? PE.psdBlob().then(function (r) { return r.blob; }) : FLAT.test(e) ? PE.exportBlob(e === "jpeg" ? "jpg" : e, 0.95, {}) : PE.projectBlob();
		return p.then(function (b) { return b.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); });
	};
	cfg.saved = function (d, name) {
		var H = PE.hist; if (d === PE.doc && mark && mark.d === d && mark.at === H.stack[H.idx]) { PE.dirty = false; d.renamed = false; }
		var b = String(name).replace(/\.[^.]+$/, ""); if (b && d.name !== b) { d.name = b; PE.emit("docsize"); } if (PE.saveState) PE.saveState(); PE.drawTabs();
	};
	function nameAs(ext) { return function () { if (!PE.doc) return; nextExt = ext; return MESDesk.saveAs().then(function (r) { nextExt = ""; return r; }, function (e) { nextExt = ""; throw e; }); }; }
	PE.projectLink = PE.psdLink = function () { return null; }; PE.psdHome = function () { return false; };
	PE.unlinkProject = PE.setProjectLink = PE.setPsdLink = PE.linkPsd = function () { }; PE.setAutoFile = PE.kickAutoFile = function () { };
	PE.saveProject = function () { return MESDesk.save(); }; PE.saveProjectAs = nameAs("mesproj"); PE.savePsdNow = PE.savePsdAs = nameAs("psd");
	/* "Open recent": the page gives the file it remembers for a project */
	PE.linkProject = function (h, o) {
		var d = PE.doc; if (!d || !h) return; d.deskPath = h.deskPath; return h.getFile().then(function (f) { return T.rememberHandle(h).then(function (id) { T.setL(d, { p: "file", ref: h, hid: id, name: h.name, ver: f.lastModified + ":" + f.size, at: Date.now() }); PE.rememberProject({ fh: h, file: { name: h.name, dir: "" } }); MESDesk.report(); }); }).catch(function () { });
	};
	var recent0 = PE.openRecent;
	PE.openRecent = function (e) {
		if (e && e.fh && e.fh.deskPath) { e = Object.assign({}, e, { fh: Object.setPrototypeOf(Object.assign({}, e.fh), MESDesk.Handle.prototype) }); var there = docs().find(function (d) { return MESDesk.samePath(d.deskPath, e.fh.deskPath); }); if (there) return Promise.resolve(show(there)); }
		return recent0.call(PE, e);
	};
	/* pictures and other files the page makes: into a place the person picks. The page says "Saved" by itself at once, which is too early here */
	PE.download = function (blob, name) {
		quiet = true; setTimeout(function () { quiet = false; }, 0);
		return MESDesk.saveFile(blob, name).then(function (n) { if (n) toast0("Saved " + n); return n; }).catch(function (e) { toast0("Could not save: " + (e && e.message || e)); });
	};
	/* files dropped on an open picture become layers, a project or a PSD (or anything on the empty window) opens in its own tab */
	MESDesk.photoDrop = function (files) { var l = [].slice.call(files || []); if (PE.doc && !l.some(function (f) { return /\.(mesproj|psd|zip)$/i.test(f.name); })) return false; return MESDesk.drop(files); };
	var open0 = PE.openFiles; PE.openFiles = function (files, o) { if (!(o && o.place) && MESDesk.drop(files)) return; return open0(files, o); };
	PE.pickOpen = PE.openProjectPicker = MESDesk.openDialog;

	/* ---------- menus: every command of the page's own menus can be called from the program's (app.json); what only a browser needs goes ---------- */
	/* the ⋯ button of the compact header: no picture upload ("Get a link") and no cloud accounts in the program */
	var popMenu = PE.popMenu; PE.popMenu = function (items, x, y) { items = items.filter(function (it) { return it === "-" || !/Get a link|☁/.test(it.label); }); while (items[0] === "-") items.shift(); return popMenu(items, x, y); };
	var GONE = /^(Open project f|Open recent|Close this tab|.*Auto-save to|Where are my|Keep working on|Connect a folder|Share as a link|Open in the Watermark|Compress this|Convert this|Bulk convert|Develop this|Organise and|Save to |Save as PSD|Full window)/, KEYS = { "Export as PNG / JPEG / WebP…": "Shift+E", "Save as a new PSD…": "", "Save project as…": "Shift+S" }, M = MESDesk.mac ? "⌘" : "Ctrl+", cmd = {};
	function lab(it) { return String(typeof it.label === "function" ? it.label() : it.label).replace(/^✓ /, ""); }
	PE.menus.forEach(function (m) {
		m.items = m.items.filter(function (it) { return it === "-" || !GONE.test(lab(it)); });
		m.items.forEach(function (it) { if (it === "-") return; var l = lab(it); if (l in KEYS) it.key = KEYS[l] ? M + KEYS[l] : ""; if (/^Open image/.test(l)) it.act = MESDesk.openDialog; cmd[m.label.toLowerCase() + "." + l.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")] = it.act; });
	});
	PE.sendPicture = null; PE.rebuildMenus();
	["cut", "copy"].forEach(function (c) { document.addEventListener(c, function (e) { if (typing() || PE.modalOpen() || !PE.doc || String(window.getSelection())) return; e.preventDefault(); PE.copySel(c === "cut"); }); });
	function edit(c, own) { return function () { if (typing()) document.execCommand(c); else own(); }; }
	function show(d) { var t = tabOf(d); if (t) PE.switchTab(t); }

	/* ---------- opening ---------- */
	function open(bytes, name, h) {
		var e = extOf(name), buf = bytes.slice().buffer, meta = { how: "open", file: name, bytes: bytes.length }, was = PE.doc, p;
		if (e === "mesproj" || e === "zip") { if (!PE.isProjectZip(bytes)) throw new Error(e === "zip" ? "it is a ZIP without a MES project in it" : "it is not a MES project file"); p = PE.loadProject(buf, name, meta); }
		else if (e === "psd") p = PE.loadPsdBuffer(buf, name, meta);
		else if (e === "xcf") p = Promise.resolve(PE.loadXcf(buf, name, meta, false));
		else p = PE.decodeFile(new File([bytes], name, { type: e === "svg" ? "image/svg+xml" : "" })).then(function (im) { return PE.openImageSource(im, name, meta); }, function () { throw new Error("this picture can't be read"); });
		return Promise.resolve(p).then(function () { var d = PE.doc; if (!d || d === was) return null; PE.setTool("move"); if (e === "mesproj") PE.rememberProject({ fh: h, file: { name: name, dir: "" } }); return d; });
	}
	function paper() { var d = PE.doc; if (!d) return ""; return "<style>@page{margin:10mm}html,body{margin:0}img{display:block;margin:auto;max-width:100%;max-height:100vh}</style><img src=\"" + PE.flatten({ fill: "#ffffff" }).toDataURL("image/png") + "\">"; }

	MESDesk.app({
		doc: function () { return PE.doc; }, docs: docs, empty: function () { return !PE.doc; }, show: show, open: open, dirty: dirty, toast: toast0, paper: paper,
		nameOf: function (d) { var l = T.L(d); return l ? l.name : d.name || "Untitled"; },
		isOpen: function (p) { return docs().find(function (d) { return MESDesk.samePath(d.deskPath, p); }); },
		close: function (d) { var t = tabOf(d); if (!t) return; if (dirty(d)) PE.forgetRecent(d.pid); t.goAway = true; PE.closeTab(t); },
		discard: function (l) { return Promise.all(l.map(function (d) { return PE.forgetRecent(d.pid); })); },
		beforeSave: function (d) {
			var l = T.L(d); if (!l || !FLAT.test(extOf(l.name)) || isFlat(d)) return true;
			return MESDesk.call("ask", { type: "question", message: "Keep the layers of “" + l.name + "”?", detail: "A " + extOf(l.name).toUpperCase() + " file is one flat picture. A project file keeps every layer and text, so you can change them later. The picture itself is only changed if you save over it.", buttons: ["Save as a Project…", "Save Over the Picture", "Cancel"], def: 0, cancel: 2 }).then(function (n) { if (n === 2) return false; if (n === 1) return true; nextExt = "mesproj"; setTimeout(function () { nextExt = ""; }, 0); return "as"; });
		},
		saveAs: function () { return T.pickSave(); },
		linked: function (d, l) { if (extOf(l.name) === "mesproj") PE.rememberProject({ fh: l.ref, file: { name: l.name, dir: "" } }); },
		openButtons: ["#pe-e-open"], menuKeys: "sopwnf",
		cmd: Object.assign(cmd, {
			"new": function () { PE.dlgNew(); }, undo: edit("undo", function () { PE.undo(); }), redo: edit("redo", function () { PE.redo(); }), "select-all": edit("selectAll", function () { cmd["edit.select-all"](); }),
			find: function () { var i = $("pe-search"); i.focus(); i.select(); }, "zoom-in": cmd["view.zoom-in"], "zoom-out": cmd["view.zoom-out"], "zoom-reset": cmd["view.fit-on-screen"], recent: function () { PE.dlgRecent(); }, "save-psd": nameAs("psd"), paste: PE.pasteInternal
		})
	});
})();
