/* MES Video Editor for the desktop, before the page's own scripts: media files stay where they are on the disk (the project keeps their place, not
   a copy), exports show on the program's icon, and what the page asks of the website's tab-progress.js. */
(function () {
	"use strict";
	if (!window.MESDesk) return;
	window.MESVideoHost = {
		refOf: function (f) {
			if (f.__opfs) return { opfs: f.__opfs }; var p = MESDesk.pathOf(f); if (!p) return null;
			return MESDesk.call("keep", p).then(function (ok) { return ok ? { path: p, size: f.size } : null; });
		},
		fileOf: function (ref) {
			if (ref.opfs) return MESConvertApp.file(ref.opfs).then(function (f) { return Object.assign(new File([f], "converted.mp4", { type: "video/mp4" }), { __opfs: ref.opfs }); });
			var V = window.MESVideoEditor, h = V && V.app && V.app.proj.h, pr = window.MESVideoHost.opening || (h && h.deskPath) || "";
			return MESDesk.call("find", ref, pr).then(function (p) { if (!p) return null; ref.path = p; return MESDesk.bigFile(p); });
		},
		exported: function (box, handle) {
			var b = document.createElement("button"); b.type = "button"; b.className = "vd-btn vd-sm"; b.id = "vd-x-show"; b.textContent = MESDesk.mac ? "Show in Finder" : "Show in Folder";
			b.onclick = function () { MESDesk.call("reveal", handle.deskPath); }; box.appendChild(document.createTextNode(" ")); box.appendChild(b);
		}
	};
	function show(f) { MESDesk.call("progress", f).catch(function () { }); }
	window.MESTabProgress = { enabled: function () { return true; }, task: function () { var t = 0; return { set: function (f) { var n = Date.now(); if (n - t > 400) { t = n; show(f); } }, label: function () { }, done: function () { show(-1); }, fail: function () { show(-1); }, stop: function () { show(-1); } }; } };
})();
