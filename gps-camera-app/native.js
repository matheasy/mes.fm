/* MES GPS Camera app glue (Capacitor plugin AppSave):
 * window.MESAppSave(blob, name)   = a small sheet: Save to Files / Downloads, Share..., Print (PDFs), Save to Photos (pictures)
 * window.MESAppPrint(blob, name)  = straight to the phone's print dialog
 * window.MESAppSavePhoto(blob, name) = straight into the photo library (Photos / Pictures/MES GPS Camera), no sheet
 * navigator.geolocation is answered by @capacitor/geolocation (one system prompt, no second WebView prompt).
 * Pictures shared with / opened in the app become photos to stamp (window.MESGeoCamAdd). */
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
	// GPS through the native plugin
	var GEO = C && C.Plugins && C.Plugins.Geolocation;
	if (GEO && navigator.geolocation) {
		var ids = {}, n = 0;
		function pos(p) { return { coords: p.coords, timestamp: p.timestamp || Date.now() }; }
		function err(e, fail) { if (!fail) return; var m = String((e && e.message) || e || ""), code = /denied|permission|not authori/i.test(m) ? 1 : /time/i.test(m) ? 3 : 2; fail({ code: code, message: m, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); }
		function ask() { return GEO.checkPermissions().then(function (s) { return s.location === "granted" || s.coarseLocation === "granted" ? s : GEO.requestPermissions(); }).catch(function () { return null; }); }
		navigator.geolocation.getCurrentPosition = function (ok, fail, o) { ask().then(function () { return GEO.getCurrentPosition({ enableHighAccuracy: true, timeout: (o && o.timeout) || 30000 }); }).then(function (p) { ok(pos(p)); }).catch(function (e) { err(e, fail); }); };
		navigator.geolocation.watchPosition = function (ok, fail, o) {
			var id = ++n;
			ask().then(function () { return GEO.watchPosition({ enableHighAccuracy: true, timeout: (o && o.timeout) || 30000, maximumAge: 2000 }, function (p, e) { if (!(id in ids)) return; if (e) err(e, fail); else if (p) ok(pos(p)); }); })
				.then(function (cb) { if (id in ids) ids[id] = cb; else if (cb) GEO.clearWatch({ id: cb }); }).catch(function (e) { err(e, fail); });
			ids[id] = null; return id;
		};
		navigator.geolocation.clearWatch = function (id) { var cb = ids[id]; delete ids[id]; if (cb) GEO.clearWatch({ id: cb }).catch(function () {}); };
	}
	if (!P) return;
	function b64(u8) { var s = "", i, CH = 0x8000; for (i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
	function toast(msg) { var t = document.createElement("div"); t.className = "tu-toast app-toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3600); }
	function send(blob, name, mode) {
		return P.saveBegin({ name: name }).then(function () { return blob.arrayBuffer(); }).then(function (ab) {
			var u8 = new Uint8Array(ab), CH = 3 * 1024 * 1024, p = Promise.resolve();
			for (var i = 0; i < u8.length; i += CH) (function (a) { p = p.then(function () { return P.saveChunk({ data: b64(u8.subarray(a, a + CH)) }); }); })(i);
			return p;
		}).then(function () { return P.saveEnd({ mode: mode, mime: blob.type || mimeOf(name), folder: "MES GPS Camera" }); });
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
		p.then(function () { toast("Saved " + ok + " of " + list.length + " pictures to " + (android ? "your gallery (Pictures / MES GPS Camera)" : "Photos")); })
			.catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); });
	};
	window.MESAppSavePhoto = function (blob, name) { return send(blob, name, "save").then(function (r) { if (r && r.saved === false && r.msg) toast(r.msg); }).catch(function (e) { toast("Could not save to the photo library: " + ((e && e.message) || e)); }); };
	window.MESAppPrint = function (blob, name) { return run(blob, name, "print"); };

	// ---- pictures other apps shared with / opened in MES GPS Camera: they become pages ----
	function takeOpened() {
		if (!P.takeOpened) return;
		P.takeOpened().then(function (r) {
			var list = (r && r.files) || []; if (!list.length) return;
			return Promise.all(list.map(function (x) {
				return fetch(C.convertFileSrc(x.path)).then(function (res) { return res.blob(); }).then(function (b) {
					var t = b.type && /^image\//.test(b.type) ? b.type : "image/jpeg", f; try { f = new File([b], x.name || "photo.jpg", { type: t }); } catch (e) { f = b; f.name = x.name; } return f;
				});
			})).then(function (files) { if (window.MESGeoCamAdd) window.MESGeoCamAdd(files); });
		}).catch(function (e) { toast("Could not open the picture: " + ((e && e.message) || e)); });
	}
	document.addEventListener("DOMContentLoaded", function () { setTimeout(takeOpened, 300); });
	if (P.addListener) P.addListener("opened", takeOpened);
})();
