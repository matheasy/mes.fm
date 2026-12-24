/* MES Text for the desktop: joins mes.fm/text's own functions (window.MESTextDebug) to the shell (desk.js). */
(function () {
	"use strict";
	var T = window.MESTextDebug, $ = function (id) { return document.getElementById(id); }, LO = window.MESLinkOpen; if (!window.MESDesk || !T) return;
	function toast(m) { var t = document.querySelector(".tx-toast"); if (T.toast) T.toast(m, 4500); else if (t) t.textContent = m; }
	document.getElementById("tx").classList.add("tx-fill"); document.body.classList.add("tx-filling");
	/* a PDF or a Word file dropped here: this app does not show it */
	if (LO) LO.sendTo = function (kind, f) { toast(((f && f.name) || "That file") + (kind === "pdf" ? " is a PDF. MES PDF opens it." : " is a Word file. MES Docx opens it.")); };
	function has(fn) { return function () { if (T.doc) return fn(); }; }
	$("tx-new").addEventListener("click", function (e) { if (!T.doc) return; e.stopImmediatePropagation(); MESDesk.call("window", true); }, true);
	$("tx-close").addEventListener("click", function (e) { e.stopImmediatePropagation(); window.close(); }, true);
	MESDesk.app({
		doc: function () { return T.doc; }, empty: function () { return !T.doc; },
		open: function (bytes, name) {
			var k = LO ? LO.kindOf(name, "", bytes.buffer) : "text";
			if (k === "other" || k === "doc") { toast(name + " is not a text file, so it can't be shown here."); return null; }
			if (k === "pdf" || k === "docx") { LO.sendTo(k, { name: name }); return null; }
			T.open(bytes, name); return T.doc;
		},
		isOpen: function (p) { return T.doc && MESDesk.samePath(T.doc.deskPath, p) ? T.doc : null; }, show: function () { },
		dirty: function (d) { if (d === T.doc) T.syncEdit(); return !!d.dirty; },
		nameOf: function (d) { return d.name; }, toast: toast,
		discard: function () { if (T.doc) T.doc.dirty = false; },
		openButtons: ["#tx-open", "#tx-e-open", "#tx-drop"], menuKeys: "sopwnfgl",
		cmd: {
			"new": T.newFile, find: T.openFind, "find-next": has(function () { var b = T.find(); if (b.isOpen()) b.next(); else T.openFind(); }), "find-prev": has(function () { var b = T.find(); if (b.isOpen()) b.prev(); else T.openFind(); }),
			line: has(function () { var i = document.querySelector("#tx-linebox input"); if (i) { if (T.doc.editing) T.finishEdit(); i.focus(); i.select(); } }),
			edit: has(function () { if (T.doc.editing) T.finishEdit(); else T.startEdit(); }), "copy-all": has(function () { T.syncEdit(); $("tx-copy").click(); }),
			read: has(function () { T.setView("read"); }), code: has(function () { T.setView("code"); }), options: function () { $("tx-more").click(); },
			plain: has(function () { $("tx-dltxt").click(); }), aloud: has(function () { $("tx-read").click(); }), print: has(function () { $("tx-print").click(); }),
			"zoom-in": function () { T.setFs(T.S.fs + 0.1); }, "zoom-out": function () { T.setFs(T.S.fs - 0.1); }, "zoom-reset": function () { T.setFs(1); }
		}
	});
})();
