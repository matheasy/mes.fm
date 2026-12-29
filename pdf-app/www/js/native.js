/* MES PDF app glue (Capacitor plugin AppSave):
 * window.MESAppSave(blob, name)   = a small sheet: Save to Files / Downloads, Share..., Print (PDFs), Save to Photos (pictures)
 * window.MESAppPrint(blob, name)  = straight to the phone's print dialog
 * PDFs opened in MES PDF from another app (Open in / Share / Files) are handed to the editor (edit.html?handoff=...). */
(function () {
	var C = window.Capacitor, P = C && C.Plugins && C.Plugins.AppSave;
	var android = /Android/i.test(navigator.userAgent);
	// iOS WKWebView answers fetch() of the app's own files with status 0: report them as 200
	if (!android && window.fetch) {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var u = typeof input === "string" ? input : (input && input.url) || "";
			return f0(input, init).then(function (r) {
				if (r.status !== 0 || /^https?:\/\/(?!localhost)/i.test(u)) return r;
				return r.arrayBuffer().then(function (b) {
					return new Response(b, { status: 200, headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" } });
				});
			});
		};
	}
	if (!P) return;
	function b64(u8) { var s = "", i, CH = 0x8000; for (i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
	function toast(msg) { var t = document.createElement("div"); t.className = "tu-toast app-toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3600); }
	function send(blob, name, mode) {
		return P.saveBegin({ name: name }).then(function () { return blob.arrayBuffer(); }).then(function (ab) {
			var u8 = new Uint8Array(ab), CH = 3 * 1024 * 1024, p = Promise.resolve();
			for (var i = 0; i < u8.length; i += CH) (function (a) { p = p.then(function () { return P.saveChunk({ data: b64(u8.subarray(a, a + CH)) }); }); })(i);
			return p;
		}).then(function () { return P.saveEnd({ mode: mode, mime: blob.type || mimeOf(name), folder: "MES PDF" }); });
	}
	function mimeOf(n) { n = String(n).toLowerCase(); return /\.pdf$/.test(n) ? "application/pdf" : /\.zip$/.test(n) ? "application/zip" : /\.png$/.test(n) ? "image/png" : /\.jpe?g$/.test(n) ? "image/jpeg" : "application/octet-stream"; }
	function sheet(name, items) {
		var s = document.createElement("div"); s.id = "as-scrim";
		var box = document.createElement("div"); box.id = "as-box"; s.appendChild(box);
		var t = document.createElement("div"); t.className = "t"; t.textContent = name; box.appendChild(t);
		items.concat([["Cancel", null]]).forEach(function (x, i) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = x[0]; if (i === 0) b.className = "p";
			b.onclick = function () { s.remove(); if (x[1]) x[1](); }; box.appendChild(b);
		});
		s.addEventListener("click", function (e) { if (e.target === s) s.remove(); });
		document.body.appendChild(s);
	}
	function run(blob, name, mode) { return send(blob, name, mode).then(function (r) { if (r && r.msg) toast(r.msg); }).catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); }); }
	window.MESAppSave = function (blob, name) {
		var type = blob.type || mimeOf(name), items = [];
		if (/^image\//.test(type)) items.push([android ? "Save to gallery" : "Save to Photos", function () { run(blob, name, "save"); }]);
		items.push([android ? "Save to Downloads" : "Save to Files", function () { run(blob, name, android ? "download" : "files"); }]);
		items.push(["Share…", function () { run(blob, name, "share"); }]);
		if (type === "application/pdf") items.push(["Print…", function () { run(blob, name, "print"); }]);
		sheet(name, items);
	};
	window.MESAppSaveAll = function (list) {
		var ok = 0, p = Promise.resolve();
		list.forEach(function (o) { p = p.then(function () { return send(o.blob, o.name, "save").then(function (r) { if (!r || r.saved !== false) ok++; }); }); });
		p.then(function () { toast("Saved " + ok + " of " + list.length + " pictures to " + (android ? "your gallery (Pictures / MES PDF)" : "Photos")); })
			.catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); });
	};
	window.MESAppPrint = function (blob, name) { return run(blob, name, "print"); };

	// ---- PDFs other apps opened in MES PDF ----
	function takeOpened() {
		if (!P.takeOpened) return;
		P.takeOpened().then(function (r) {
			var list = (r && r.files) || []; if (!list.length) return;
			var x = list[0];
			return fetch(C.convertFileSrc(x.path)).then(function (res) { return res.blob(); }).then(function (b) {
				var f; try { f = new File([b], x.name || "document.pdf", { type: "application/pdf" }); } catch (e) { f = b; f.name = x.name; }
				var LO = window.MESLinkOpen;
				if (list.length > 1) toast("Opened " + (x.name || "the first PDF") + ". To join several PDFs, use Merge.");
				if (window.PD && window.PD.open) return window.PD.open(f);   // with a PDF open it gets a tab of its own; never sendTo's "busy": its new window is about:blank in the phone's browser
				if (LO) return LO.sendTo("pdf", f);
			});
		}).catch(function (e) { toast("Could not open the file: " + ((e && e.message) || e)); });
	}
	document.addEventListener("DOMContentLoaded", function () { setTimeout(takeOpened, 300); });
	if (P.addListener) P.addListener("opened", takeOpened);
})();
