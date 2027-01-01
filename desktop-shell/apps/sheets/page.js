/* MES Sheets for the desktop: joins mes.fm/excel's own functions (window.MESExcelApp) to the shell (desk.js). */
(function () {
	"use strict";
	var X = window.MESExcelApp, $ = function (id) { return document.getElementById(id); }; if (!window.MESDesk || !X) return;
	function files() { return X.tabs.map(X.fileOf).filter(Boolean); }
	function inBox() { var a = document.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName); }
	function has(fn) { return function () { if (X.wb) return fn(); }; }
	function edit(native, fn) { return has(function () { if (inBox() && (X.editing || !/^xl-(fxin|ed)$/.test(document.activeElement.id))) document.execCommand(native); else return fn(); }); }
	function act(a) { return has(function () { X.act(a); }); }
	function rows(k) { return has(function () { X.rows(k); }); }
	function chart(k) { return has(function () { X.chart(k); }); }
	/* Recent (the button and the start screen): the list of File > Open Recent */
	window.MESXLRecent = {
		list: function () { return MESDesk.call("recent").then(function (l) { return l.map(function (x) { return { k: x.path, n: x.name, s: x.dir }; }); }, function () { return []; }); },
		open: function (p) { return MESDesk.call("openPath", p).catch(function () { X.toast("That file is no longer there."); }); },
		forget: function (p) { return MESDesk.call("forgetRecent", p || ""); }
	};
	setTimeout(X.showRecent, 0);
	var cmd = {
		"new": X.newBook, find: act("find"), "find-next": has(function () { X.find(1); }), "find-prev": has(function () { X.find(-1); }),
		undo: edit("undo", function () { X.undo(false); }), redo: edit("redo", function () { X.undo(true); }), "select-all": function () { if (inBox() || !X.wb) document.execCommand("selectAll"); else X.act("all"); },
		"paste-values": act("pastev"), clear: act("clear"), "fill-down": act("filld"), "fill-right": act("fillr"), "clear-formats": act("fclear"), "fit-rows": act("fitr"), "fit-cols": act("fitc"),
		"freeze-top": has(function () { X.freeze("top"); }), "freeze-cell": has(function () { X.freeze("sel"); }), "freeze-none": has(function () { X.freeze("none"); }),
		"format-chart": has(X.formatChart), borders: has(X.borders), "tools-all": function () { X.toolbar(2); }, "tools-one": function () { X.toolbar(1); }, "tools-none": function () { X.toolbar(0); },
		xlsx: has(function () { X.saveAs("xlsx"); }), ods: has(function () { X.saveAs("ods"); }), csv: has(function () { X.saveAs("csv"); }), tsv: has(function () { X.saveAs("tsv"); }), versions: has(X.versions), password: has(X.password),
		"time-add": has(function () { X.addTime(); }), table: has(X.table), "table-total": has(X.total), pivot: has(X.pivot), bold: has(function () { X.fmt("b", "Bold"); }), italic: has(function () { X.fmt("i", "Italic"); }), underline: has(function () { X.fmt("u", "Underline"); }), strike: has(function () { X.fmt("s", "Strikethrough"); }),
		"zoom-in": function () { X.zoom(1); }, "zoom-out": function () { X.zoom(-1); }, "zoom-reset": function () { X.setZoom(100); }
	};
	["row-above", "row-below", "col-left", "col-right", "sheet-add", "row-del", "col-del"].forEach(function (k) { cmd[k] = rows(k); });
	["column", "bar", "line", "pie", "scatter", "area"].forEach(function (k) { cmd["chart-" + k] = chart(k); });
	$("xl-save1").addEventListener("click", function () { if (X.wb) MESDesk.save(); });
	MESDesk.app({
		doc: function () { return X.wb ? X.file : null; }, docs: files, empty: function () { return !X.tabs.length; },
		show: function (f) { return X.show(X.tabOf(f)); }, closeStart: function () { if (X.atStart) return X.closeStart(); },
		open: function (bytes, name) { var was = X.file; return X.open(bytes, name, {}).then(function () { return X.wb && X.file && X.file !== was ? X.file : null; }); },
		isOpen: function (p) { return files().find(function (f) { return MESDesk.samePath(f.deskPath, p); }); },
		dirty: function (f) { return !!f.dirty; }, toast: X.toast, close: function (f) { f.goAway = true; return X.close(X.tabOf(f)); },
		discard: function (l) { l.forEach(function (f) { f.dirty = false; }); },
		beforeSave: function () { return X.commit() !== false; }, beforeClose: function () { X.commit(); },   // what is being typed in a cell counts
		saveAs: function () { return X.keep(); }, paper: function () { X.commit(); return X.wb ? X.paperHtml() : ""; },
		openButtons: ["#xl-open", "#xl-e-open", "#xl-drop"], menuKeys: "sopwngbiu", cmd: cmd
	});
})();
