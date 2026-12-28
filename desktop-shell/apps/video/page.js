/* MES Video Editor for the desktop: joins mes.fm/video's own functions (window.MESVideoEditor) to the shell (desk.js). One window, one project at a
   time; it is kept in the program as you work, and Save writes a .mesvideo file (the edit; the videos stay where they are). */
(function () {
	"use strict";
	var E = window.MESVideoEditor, A = E && E.app, V = E && E.V, $ = function (id) { return document.getElementById(id); }; if (!window.MESDesk || !A) return;
	A.setWin(true); if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
	function off() { document.documentElement.classList.toggle("mes-app-off", !navigator.onLine); } off(); window.addEventListener("online", off); window.addEventListener("offline", off);
	/* unsaved changes of a project file survive a restart (or a crash) as unsaved, not as saved */
	var flag = false, restored = new Promise(function (r) { var done = false; function back() { if (done) return; done = true; E.idbGet("kv", "projdirty").then(function (d) { var n = 0; if (!d) return r(); (function w() { if (A.proj.h) { A.proj.savedRev = -1; r(); } else if (++n > 300) r(); else setTimeout(w, 50); })(); }, r); }
		if (A.proj.restored) back();   // on a slow start the project is back before this script runs
		E.on("change", function (l) { if (l === "restore") back(); else if (done && !flag && A.dirty()) { flag = true; E.idbPut("kv", "projdirty", true).catch(function () { }); } }); setTimeout(function () { if (!done) r(); }, 2500); });
	E.on("saved", function () { flag = A.dirty(); E.idbPut("kv", "projdirty", flag).catch(function () { }); });
	restored.then(function () { setInterval(function () { var d = A.dirty(); if (d !== flag) { flag = d; E.idbPut("kv", "projdirty", d).catch(function () { }); } }, 1000); });   // also after Save
	restored.then(function () { return Promise.all(E.bin.map(function (m) { return E.idbGet("blobs", "m:" + m.id); })); }).then(function (l) { return MESConvertApp.clean(l.map(function (v) { return v && v.opfs || ""; })); });
	function typing() { var a = document.activeElement; return !!a && (a.tagName === "TEXTAREA" || a.isContentEditable || (a.tagName === "INPUT" && !/range|checkbox|radio|button|color/.test(a.type))); }
	function either(c, own) { return function () { if (typing()) document.execCommand(c); else own(); }; }
	function ed(k) { return function () { A.edit(k); }; }
	function cat(k) { return function () { A.ui.cat = k; A.ui.noLeft = false; A.relayout(); }; }
	function click(id) { return function () { $(id).click(); }; }
	[["cut", "cut"], ["copy", "copy"]].forEach(function (x) { document.addEventListener(x[0], function (e) { if (typing() || String(window.getSelection()) || !E.sel.length) return; e.preventDefault(); A.edit(x[1]); }); });
	/* a dropped project opens as a file (so Save writes back into it); everything else is the page's own drop */
	window.addEventListener("drop", function (e) { var l = [].slice.call(e.dataTransfer && e.dataTransfer.files || []).filter(function (f) { return /\.mesvideo$/i.test(f.name); }); if (!l.length) return; e.preventDefault(); e.stopImmediatePropagation(); $("vd-app").classList.remove("is-over"); MESDesk.drop([l[0]]); }, true);
	function busyNow() { return A.exporting() || E.bin.some(function (m) { return m.state === "working" && /Convert/.test(m.status || ""); }); }
	var doc = { name: "" };
	MESDesk.app({
		start: function () { return restored; },
		doc: function () { doc.name = A.proj.h ? A.proj.name : E.root.name || ""; doc.deskPath = A.proj.h ? A.proj.h.deskPath : ""; return doc; }, nameOf: function (d) { return d.name.replace(/\.mesvideo$/i, ""); },
		empty: function () { return !E.root.clips.length && !E.bin.length; }, dirty: function () { return A.dirty(); }, show: function () { }, toast: A.toast,
		isOpen: function (p) { return A.proj.h && MESDesk.samePath(A.proj.h.deskPath, p) ? doc : null; },
		openPath: function (p, name) {
			if (/\.mesvideo$/i.test(name)) { var h = new MESDesk.Handle("file", p, name); MESVideoHost.opening = p; return MESDesk.call("opened", p).then(function () { return h.getFile(); }).then(function (f) { return A.askOpenProject(f, h); }); }
			var fresh = !E.root.clips.length;
			return MESDesk.bigFile(p).then(function (f) { return A.importFiles([f]); }).then(function (ms) { ms = (ms || []).filter(function (m) { return m.state === "ready"; }); if (fresh && ms.length) { E.tl.appendAll(ms); setTimeout(function () { E.tl.fit(); }, 200); } else if (ms.length) A.toast("Added " + name + " to Media."); });
		},
		/* "Don't Save": the changes since the last save go; next time the program starts with the project as the file has it */
		discard: function () { var h = A.proj.h; if (!h) return; return h.getFile().then(function (f) { MESVideoHost.opening = h.deskPath; return A.openProject(f, h); }).then(function () { return new Promise(function (r) { setTimeout(r, 1200); }); }); },
		beforeClose: function () {
			if (E.flushPending) E.flushPending();
			if (!busyNow()) return new Promise(function (r) { E.save(); var t = setTimeout(r, 2500); E.on("saved", function () { clearTimeout(t); r(true); }); });
			var ex = !!A.exporting();
			return MESDesk.call("ask", { type: "warning", message: ex ? "An export is running" : "A video is still being converted", detail: ex ? "Stop it? The unfinished MP4 is deleted." : "Stop it? The file has to be added again.", buttons: [ex ? "Stop the Export" : "Stop", "Go On"], def: 1, cancel: 1 }).then(function (n) {
				if (n) return false; if (ex) A.cancelExport(); return new Promise(function (r) { var t = 0; (function w() { if (!A.exporting() || ++t > 40) r(true); else setTimeout(w, 150); })(); });
			});
		},
		openButtons: [], menuKeys: "opwnse",
		cmd: {
			"new": function () { A.menu("new"); }, save: function () { return A.saveProject(); }, "save-as": function () { return A.saveProject(true); }, "export": function () { A.openExport(); }, frame: click("vd-snap"), "import": click("vd-import"), music: function () { E.freeMedia("music"); },
			undo: either("undo", E.undo), redo: either("redo", E.redo), "select-all": either("selectAll", ed("all")), find: function () { E.search.open(""); },
			dup: ed("dup"), del: ed("del"), ripple: ed("ripple"), split: ed("split"), splitall: ed("splitall"), cutrange: ed("cutrange"), markin: ed("markin"), markout: ed("markout"), "goto": ed("goto"), addlayer: ed("addlayer"), sep: ed("sep"), up: ed("up"), down: ed("down"), title: ed("title"),
			left: click("vd-tgl-left"), right: click("vd-tgl-right"), preview: click("vd-pvwin"), keys: function () { E.toggleKeys(); }, narrate: cat("narr"), caps: cat("caps"), shapes: cat("shapes"), bg: cat("bg"), trans: cat("trans"), anim: cat("anim"), vfx: cat("vfx"), afx: cat("afx"),
			"zoom-in": click("vd-zin"), "zoom-out": click("vd-zout"), "zoom-reset": click("vd-zfit")
		}
	});
})();
