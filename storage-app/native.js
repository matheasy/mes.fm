/* MES Storage app: connects the page (mes.fm/upscale's upscaler) to the AppSave plugin.
 * window.MESAppSave(blob, name)   = a small sheet: Save to Photos (iPhone) / Save to gallery (Android), Share..., Cancel
 * window.MESAppSaveAll([{blob, name}]) = every result straight into Photos / the gallery, one after another */
(function () {
	var C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
	var P = (C.Plugins && C.Plugins.AppSave) || (C.registerPlugin && C.registerPlugin("AppSave")); if (!P) return;
	var android = C.getPlatform && C.getPlatform() === "android";
	/* iOS: the app's own files (capacitor://localhost/...) come back from fetch() with status 0 although the body is there,
	   so code that checks response.ok (the model loader) thinks they failed. Report them as 200. */
	if (!android && window.fetch) {
		var f0 = window.fetch.bind(window);
		window.fetch = function (input, init) {
			var url = typeof input === "string" ? input : (input && input.url) || "";
			var own = !/^[a-z]+:/i.test(url) || url.indexOf(location.origin) === 0;
			return f0(input, init).then(function (r) {
				if (!own || r.status !== 0 || r.type === "opaque") return r;
				return r.arrayBuffer().then(function (b) {
					if (!b.byteLength) return r;
					return new Response(b, { status: 200, statusText: "OK", headers: r.headers });
				});
			});
		};
	}
	function b64(u8) { var s = "", i, CH = 0x8000; for (i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
	function toast(msg) { var t = document.createElement("div"); t.className = "tu-toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3600); }
	function send(blob, name, mode) {
		return P.saveBegin({ name: name }).then(function () { return blob.arrayBuffer(); }).then(function (ab) {
			var u8 = new Uint8Array(ab), CH = 768 * 1024, p = Promise.resolve();
			for (var i = 0; i < u8.length; i += CH) (function (a) { p = p.then(function () { return P.saveChunk({ data: b64(u8.subarray(a, a + CH)) }); }); })(i);
			return p;
		}).then(function () { return P.saveEnd({ mode: mode, mime: blob.type || "image/png", folder: "MES Storage" }); });
	}
	function sheet(name, items) {
		var s = document.createElement("div"); s.id = "as-scrim";
		s.innerHTML = '<div id="as-box" role="dialog" aria-label="Save"><div class="t"></div></div>';
		s.querySelector(".t").textContent = name;
		var box = s.querySelector("#as-box");
		items.concat([["Cancel", null]]).forEach(function (x, i) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = x[0]; if (i === 0) b.className = "p";
			b.onclick = function () { s.remove(); if (x[1]) x[1](); }; box.appendChild(b);
		});
		s.addEventListener("click", function (e) { if (e.target === s) s.remove(); });
		document.body.appendChild(s);
	}
	function run(blob, name, mode) { return send(blob, name, mode).then(function (r) { if (r && r.msg) toast(r.msg); }).catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); }); }
	window.MESAppSave = function (blob, name) {
		sheet(name, [[android ? "Save to Downloads" : "Save to Files", function () { run(blob, name, android ? "download" : "files"); }],
			["Share…", function () { run(blob, name, "share"); }]]);
	};
	window.MESAppSaveAll = function (list) {
		var ok = 0, p = Promise.resolve();
		list.forEach(function (o) { p = p.then(function () { return send(o.blob, o.name, "save").then(function (r) { if (!r || r.saved !== false) ok++; }); }); });
		p.then(function () { toast("Saved " + ok + " of " + list.length + " pictures to " + (android ? "your gallery (Pictures / MES Storage)" : "Photos")); })
			.catch(function (e) { toast("Could not save: " + ((e && e.message) || e)); });
	};
})();

/* MES Storage app: the DiskScan plugin behind the page's window.MESStorageNative hook
 * pick(start) -> {id, name} | {cancelled}; scan([ids], onProgress) -> {rows: [[path, size, mtime, isDir]], errors, cancelled, limited};
 * thumb(row) -> data URL | ''; open(row); hash(row, quick) -> hex; remove(rows, forever); apps = {usage, allow, list, icon, info} (Android); settings() (Android's storage screen); photos = the id "photos" works (iPhone);
 * cancel(); list() -> [{id, name}]; forget(id); space() -> {free, total}; platform 'android' | 'ios' */
(function () {
	var C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
	var D = (C.Plugins && C.Plugins.DiskScan) || (C.registerPlugin && C.registerPlugin("DiskScan")); if (!D) return;
	/* an app already has the whole screen: Fill window is enough, and iPhone's web full screen puts a browser banner over the buttons */
	Element.prototype.requestFullscreen = Element.prototype.webkitRequestFullscreen = undefined;
	window.MESStorageNative = {
		platform: C.getPlatform && C.getPlatform() === "android" ? "android" : "ios",
		photos: C.getPlatform && C.getPlatform() === "ios",
		pick: function (start) { return D.pick(start ? { start: start } : {}); },
		places: C.getPlatform && C.getPlatform() === "android" ? function (names) { return D.places({ names: names }).then(function (r) { return r.names; }, function () { return null; }); } : null,
		thumb: function (i) { return D.thumb({ i: i, px: 160 }).then(function (r) { return (r && r.data) || ""; }, function () { return ""; }); },
		open: function (i) { return D.open({ i: i }); },
		hash: function (i, quick) { return D.hash({ i: i, quick: !!quick }).then(function (r) { return r.hash; }); },
		/* rows the person picked -> {done, noBin, failed: [[row, why]], cancelled}; forever = no bin */
		remove: function (rows, forever) { return D.remove({ rows: rows, forever: !!forever }); },
		/* Android: how much each app takes (needs Usage access) */
		apps: C.getPlatform && C.getPlatform() === "android" ? {
			usage: function () { return D.usage(); }, allow: function () { return D.usageSettings(); }, info: function (p) { return D.appInfo({ pkg: p }); },
			list: function () { return D.apps().then(function (r) { return r.apps || []; }); }, icon: function (p) { return D.appIcon({ pkg: p }).then(function (r) { return r.data || ""; }, function () { return ""; }); }
		} : null,
		settings: C.getPlatform && C.getPlatform() === "android" ? function () { return D.settings(); } : null,
		cancel: function () { return D.cancel(); },
		list: function () { return D.list().then(function (r) { return (r && r.folders) || []; }, function () { return []; }); },
		forget: function (id) { return D.forget({ id: id }); },
		space: function () { return D.space(); },
		scan: function (ids, onProgress) {
			var sub = null;
			return Promise.resolve(D.addListener("progress", function (p) { if (onProgress) onProgress(p); })).then(function (h) { sub = h; return D.scan({ ids: ids }); })
				.then(function (r) {
					var rows = [], from = 0;
					function more() {
						return D.chunk({ from: from, n: 5000 }).then(function (c) {
							var got = (c && c.rows) || [];
							for (var i = 0; i < got.length; i++) rows.push(got[i]);
							from += got.length;
							if (got.length && from < c.total) return more();
						});
					}
					return more().then(function () { if (sub) sub.remove(); return { rows: rows, errors: r.errors || [], cancelled: !!r.cancelled, limited: !!r.limited }; });
				}, function (e) { if (sub) sub.remove(); throw e; });
		}
	};
})();
