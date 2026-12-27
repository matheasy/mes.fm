/* MES Files for the desktop: the menu's commands and what they need. The page itself (tool_apps_src/files/app.js) knows it runs in the program */
(function () {
	"use strict";
	var X = window.MESFilesApp, CMD = {}; ["new-folder", "new-file", "tab", "close-tab", "refresh", "undo", "find", "invert", "list", "grid", "two", "swap", "info", "hidden", "sizes", "bigger", "smaller", "back", "next", "up", "path", "pin", "trashcan", "open", "look", "show", "term", "copy-path", "rename", "duplicate", "to-other", "move-other", "trash"].forEach(function (k) { CMD[k] = function () { if (document.getElementById("fx-dlg").open || !X.P()) return; return X.CMD[k](); }; });
	MESDesk.app({
		doc: function () { return X.P(); }, nameOf: function () { var p = X.P(); return p && p.path ? X.L.base(p.path) : ""; }, dirty: function () { return false; }, empty: function () { return false; }, toast: X.toast,
		can: function () { var l = X.P() ? X.picked() : [], n = l.length > 0, o = X.other() && n; return { undo: X.undos.length > 0, open: l.length === 1, look: l.length === 1 && !l[0].d, rename: n, duplicate: n, "to-other": !!o, "move-other": !!o, swap: !!X.other(), trash: n, "close-tab": X.tabs().length > 1 }; },
		menuKeys: "\0", cmd: CMD
	});
})();
