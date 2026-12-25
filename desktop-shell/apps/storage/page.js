/* MES Storage for the desktop: two columns, menus, keys and dropped folders. What reaches into the page's script is in native.js */
(function () {
	"use strict";
	var X = window.MESStorageApp, $ = function (i) { return document.getElementById(i); }, res = $("st-res"), a = document.createElement("div"), b = document.createElement("div");
	a.className = "sd-a"; b.className = "sd-b"; a.append($("st-chartsec")); b.append($("st-listsec"), $("st-tablesec"), $("st-brsec"), document.querySelector("#st .st-export")); $("st-sum").after($("st-clean"), a, b);
	function at() { return X.sel() >= 0 ? X.sel() : X.zoom() > 0 ? X.zoom() : -1; }
	function view(v) { document.querySelector('#st [data-view="' + v + '"]').click(); }
	var CMD = {
		pick: X.pick, home: function () { X.home(); }, refresh: function () { X.refresh(); }, stop: X.stop, up: X.up, find: function () { $("st-tablesec").scrollIntoView({ block: "nearest" }); $("st-q").focus(); $("st-q").select(); },
		open: function () { var i = at(); if (i >= 0 && !X.M().isDir[i]) X.act("open", i); else if (i >= 0) X.zoomTo(i); }, show: function () { X.act("show", Math.max(0, at())); }, look: function () { if (at() >= 0) X.act("look", at()); }, bin: function () { var p = X.picked(); if (p.length) X.toBin(p); else if (at() > 0) X.act("bin", at()); },
		"copy-path": function () { X.copy(Math.max(0, at())); }, sun: function () { view("sun"); }, tree: function () { view("tree"); }, csv: function () { $("st-csv").click(); }, folders: function () { $("st-csvd").click(); }, json: function () { $("st-json").click(); }, trash: function () { MESDesk.call("disk", "bin"); },
		big: function () { X.tab("big"); }, types: function () { X.tab("types"); }, old: function () { X.tab("old"); }, dup: function () { X.tab("dup"); }, empty: function () { X.tab("empty"); }
	};
	document.addEventListener("dragover", function (e) { if ([].indexOf.call(e.dataTransfer && e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); document.body.classList.add("is-drag"); } }, true);
	document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("is-drag"); }, true);
	document.addEventListener("drop", function (e) {
		var t = e.dataTransfer; document.body.classList.remove("is-drag"); if (!t || !t.items.length) return; e.preventDefault(); e.stopImmediatePropagation(); var l = [];
		[].forEach.call(t.items, function (i) { if (i.kind !== "file") return; var en = i.webkitGetAsEntry && i.webkitGetAsEntry(), f = i.getAsFile(); if (f && en && en.isDirectory) l.push(MESDesk.pathOf(f)); }); drop(l);
	}, true);
	function drop(l) { l = l.filter(Boolean); if (!l.length) return X.toast("Drop a folder or a disk to see what is inside it."); if (X.busy()) return X.toast("A look is already running."); return Promise.all(l.map(function (p) { return MESDesk.call("grantDir", p); })).then(function (g) { g = g.filter(Boolean); if (g.length) return X.scan(g.map(function (x) { return x.path; })); }); }
	document.addEventListener("keydown", function (e) { if (e.key === " " && !MESDesk.typing() && !(e.target.closest && e.target.closest("button,a,summary,dialog")) && at() >= 0 && !X.M().isDir[at()]) { e.preventDefault(); CMD.look(); } });
	MESDesk.app({
		doc: function () { return X.M(); }, nameOf: function () { return X.M() ? X.M().names[0] : ""; }, dirty: function () { return false; }, empty: function () { return !X.M(); }, toast: X.toast,
		can: function () { var m = X.M(), i = at(), n = !!m && X.can(0); return { refresh: n, show: n, "copy-path": n, open: n && i >= 0, look: n && i >= 0 && !m.isDir[i], bin: n && (X.picked().length > 0 || i > 0), up: X.zoom() > 0 }; },
		menuKeys: "orfwey", cmd: CMD
	});
	X.drop = drop;
})();
