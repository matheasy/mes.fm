/* MES Docx for the desktop: joins mes.fm/docx's own functions (window.MESDocxApp) to the shell (desk.js). */
(function () {
	"use strict";
	var X = window.MESDocxApp, $ = function (id) { return document.getElementById(id); }, LO = window.MESLinkOpen; if (!window.MESDesk || !X) return;
	var app = $("dx-app"); app.classList.add("is-fill"); document.body.classList.add("dx-filled"); X.S.remember = false;
	if (LO) LO.sendTo = function (kind, f) { X.toast(((f && f.name) || "That file") + (kind === "pdf" ? " is a PDF. MES PDF opens it." : " is a text file. MES Text opens it.")); };
	function has(fn) { return function () { if (X.current()) return fn(X.current()); }; }
	function click(q) { return has(function () { var b = document.querySelector(q); if (b) b.click(); }); }
	function exp(k) { return click('#dx-menu [data-dl="' + k + '"]'); }
	function fmt(c) { return has(function (d) { if (d.mode === "edit") X.cmd(c); else X.toast("Switch to Edit first (" + (MESDesk.mac ? "⌘E" : "Ctrl+E") + ")."); }); }
	MESDesk.app({
		doc: X.current, docs: function () { return X.docs.slice(); }, empty: function () { return !X.docs.length; }, show: X.show,
		open: function (bytes, name) { return X.open(bytes, name, {}).then(function (d) { if (d) { d.key = null; X.status(); } return d || null; }); },
		isOpen: function (p) { return X.docs.find(function (d) { return MESDesk.samePath(d.deskPath, p); }); },
		dirty: function (d) { return !!d.dirty; }, toast: X.toast, close: function (d) { d.goAway = true; X.close(d); },
		discard: function (l) { l.forEach(function (d) { d.dirty = false; }); },
		/* editing gives a simplified copy: never written over somebody's original without a word */
		beforeSave: function (d) {
			if (!d.dirty && !d.blank && !d.everEdited) return !!d.deskPath || "as";
			if (!d.deskPath || d.copyOk || X.ownMade(d)) return true;
			return MESDesk.call("ask", { type: "warning", message: "Save over the original “" + d.name + "”?", detail: "Your edited version keeps the words, headings, lists, links, tables and pictures. The page design of the original (fonts, colours, headers and footers, comments, tracked changes) is simplified and would be gone from the file.\n\nA copy under another name keeps both.", buttons: ["Save a Copy…", "Save Over It", "Cancel"], def: 0, cancel: 2 }).then(function (n) { if (n === 2) return false; if (n === 1) { d.copyOk = true; return true; } return "as"; });
		},
		linked: function (d) { if (d.everEdited || d.blank) d.copyOk = d.dirty === false; }, paper: function () { var d = X.current(); return d ? X.paperHtml(d) : ""; },
		openButtons: ["#dx-open", "#dx-e-open", "#dx-drop"], menuKeys: "sopwnfgekbiu90=+-",
		cmd: {
			"new": X.newDoc, find: X.find, "find-next": has(function () { var b = $("dx-findbar").querySelector(".mf-next"); if (b) b.click(); }), "find-prev": has(function () { var b = $("dx-findbar").querySelector(".mf-prev"); if (b) b.click(); }),
			undo: function () { document.execCommand("undo"); }, edit: has(function (d) { return X.setMode(d, d.mode === "edit" ? "view" : "edit"); }), "copy-all": exp("copy"), html: exp("html"), md: exp("md"), txt: exp("txt"), orig: exp("orig"),
			fit: click("#dx-fit"), panel: click("#dx-side"), paper: click("#dx-paper"), aloud: click("#dx-read"), "zoom-in": function () { X.zoom(1); }, "zoom-out": function () { X.zoom(-1); }, "zoom-reset": function () { X.setZoom(1); },
			bold: fmt("bold"), italic: fmt("italic"), underline: fmt("underline"), strike: fmt("strikeThrough"), bullets: fmt("insertUnorderedList"), numbers: fmt("insertOrderedList"), link: fmt("link"), image: fmt("image"), table: fmt("table"), equation: fmt("equation")
		}
	});
})();
