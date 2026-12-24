/* Shared by the picture apps for phones and tablets (photo-app, draw-app): small helpers for their bars and sheets. The look is bars.css. */
(function () {
	"use strict";
	function mk(t, c, h) { var e = document.createElement(t); if (t === "button") e.type = "button"; if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function ic(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	/* the phone's own window for photos, the camera or files */
	function pick(o, cb) {
		var i = mk("input"); i.type = "file"; i.accept = o.accept; i.multiple = !!o.multiple; if (o.camera) i.setAttribute("capture", "environment"); i.style.display = "none"; document.body.appendChild(i);
		i.addEventListener("change", function () { var f = [].slice.call(i.files); i.remove(); if (f.length) cb(f); }); i.addEventListener("cancel", function () { i.remove(); }); i.click();
	}
	/* a list of choices at the bottom of the screen: [["Name", function], ...] */
	function sheet(title, items) {
		var s = mk("div"), b = mk("div"); s.id = "as-scrim"; b.id = "as-box"; b.appendChild(mk("div", "t", esc(title))); s.appendChild(b);
		items.concat([["Cancel"]]).forEach(function (x) { var e = mk("button", "", esc(x[0])); e.onclick = function () { s.remove(); if (x[1]) x[1](); }; b.appendChild(e); });
		s.onclick = function (e) { if (e.target === s) s.remove(); }; document.body.appendChild(s);
	}
	var I = {
		undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
		layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', add: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
		adj: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', fil: '<circle cx="9" cy="9" r="6"/><circle cx="15" cy="15" r="6"/>', fx: '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>', cut: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7" stroke-dasharray="3 3"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>'
	};
	window.MESBars = { mk: mk, ic: ic, esc: esc, pick: pick, sheet: sheet, I: I };
})();
