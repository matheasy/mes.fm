/* MES Video Editor for phones, before the page's own scripts. Everything the person adds is copied once into the app's own storage (OPFS, files "in-*";
   converted ones "conv-*"), because the phone only lends a picked file. The project keeps the name of that copy. An export is made as a file "out-*". */
(function () {
	"use strict";
	var C = window.Capacitor, P = C && C.Plugins && C.Plugins.AppSave, android = /Android/i.test(navigator.userAgent), PART = 2 * 1024 * 1024;
	function dir() { return navigator.storage.getDirectory(); }
	function ext(n) { var m = /\.([a-z0-9]{1,5})$/i.exec(n || ""); return m ? "." + m[1].toLowerCase() : ""; }
	function newName(pre, n) { return pre + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + ext(n); }
	async function getFile(n) { return (await (await dir()).getFileHandle(n)).getFile(); }
	function stamp(f, n, name, type) { return Object.assign(new File([f], name, { type: type || f.type || "" }), { __opfs: n }); }
	// next(at) -> Promise<Uint8Array | Blob, empty at the end>
	async function fill(n, next) {
		var root = await dir(), w = await (await root.getFileHandle(n, { create: true })).createWritable(), at = 0, b;
		try { for (;;) { b = await next(at); var len = b ? b.size === undefined ? b.byteLength : b.size : 0; if (!len) break; await w.write(b); at += len; } await w.close(); }
		catch (e) { try { await w.abort(); } catch (x) { /* closed */ } root.removeEntry(n).catch(function () { }); throw e; }
		return at;
	}
	function bytes(s) { var t = atob(s), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
	var HEAD = Math.min(screen.width, screen.height) < 600 ? 88 : 150;   // the column with the names of the layers: the timeline counts from it and phone.css draws it (--ph-head)
	document.documentElement.style.setProperty("--ph-head", HEAD + "px");
	var goodCfg = {}, H = window.MESVideoHost = {
		android: android, head: HEAD, plugin: P, dir: dir, busyCopies: 0,
		refOf: async function (f) {
			if (f.__opfs) return { opfs: f.__opfs, type: f.type };
			var n = newName("in", f.name); H.busyCopies++;
			try { await fill(n, function (at) { return Promise.resolve(at < f.size ? f.slice(at, at + PART * 4) : null); }); }
			catch (e) { throw /quota/i.test(e.name + e.message) ? new Error("the phone has no room for a copy of " + f.name) : e; }
			finally { H.busyCopies--; }
			setTimeout(function () { if (window.MESVideoEditor) MESVideoEditor.save(); }, 50);   // the project remembers the copy
			return { opfs: n, type: f.type };
		},
		fileOf: async function (ref) { return ref.opfs ? stamp(await getFile(ref.opfs), ref.opfs, "media" + ext(ref.opfs), ref.type) : null; },
		// a file another app handed over: the native side has a copy, read it piece by piece
		fromPath: async function (path, name, type) {
			var n = newName("in", name);
			try { await fill(n, function (at) { return P.readPart({ path: path, at: at, len: PART }).then(function (r) { return bytes(r.data || ""); }); }); }
			finally { P.dropFile({ path: path }).catch(function () { }); }
			return stamp(await getFile(n), n, name, type);
		},
		exportHandle: async function (name) {
			var root = await dir(), old = []; for await (var k of root.keys()) if (/^out-/.test(k)) old.push(k);
			for (var i = 0; i < old.length; i++) await root.removeEntry(old[i]).catch(function () { });
			var n = newName("out", name), h = await root.getFileHandle(n, { create: true });
			return { kind: "file", name: name, opfs: n, getFile: function () { return h.getFile(); }, createWritable: function () { return h.createWritable(); }, remove: function () { return root.removeEntry(n); } };
		},
		/* a phone can say "supported" and then never give a picture back (the iPhone simulator does with its hardware encoder), so every way is
		   tried with a few pictures before the export starts; the first one that answers is used */
		encoder: async function (cfg) {
			var key = [cfg.codec, cfg.width, cfg.height, cfg.framerate].join(); if (goodCfg[key]) return Object.assign({}, cfg, goodCfg[key]);
			var base = String(cfg.codec).replace(/^avc1\.[0-9a-f]{4}/i, "avc1.4200"), ways = [["prefer-hardware", "quality"], ["no-preference", "quality"], ["no-preference", "realtime"], ["prefer-software", "quality"], ["prefer-software", "realtime"], ["prefer-software", "realtime", base], ["prefer-hardware", "realtime", base]];
			for (var i = 0; i < ways.length; i++) {
				var w = { hardwareAcceleration: ways[i][0], latencyMode: ways[i][1], codec: ways[i][2] || cfg.codec }, c = Object.assign({}, cfg, w);
				try { var s = await VideoEncoder.isConfigSupported(c); if (s && s.supported && await answers(c)) { goodCfg[key] = w; H.encoderUsed = ways[i].join(" "); return c; } } catch (e) { /* next */ }
			}
			return null;
		},
		// a small picture of the frame in the preview
		still: function (w) { var E = window.MESVideoEditor, r = E.preview.rect(), c = document.createElement("canvas"), k = Math.min(1, w / r.w, w / r.h); c.width = Math.max(2, Math.round(r.w * k)); c.height = Math.max(2, Math.round(r.h * k)); c.getContext("2d").drawImage(document.getElementById("vd-canvas"), r.x, r.y, r.w, r.h, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.65); },
		exported: function (box, handle, res, name) {
			var mk = function (label, mode, cls) {
				var b = document.createElement("button"); b.type = "button"; b.className = "vd-btn" + (cls || ""); b.textContent = label;
				b.onclick = async function () {
					b.disabled = true; var t = b.textContent; b.textContent = "Saving…";
					try { await window.MESAppSend(await handle.getFile().then(function (f) { return new File([f], name, { type: "video/mp4" }); }), name, mode); } finally { b.disabled = false; b.textContent = t; }
				}; return b;
			};
			var row = document.createElement("div"); row.className = "ph-xrow"; row.id = "ph-xrow";
			row.appendChild(mk(android ? "Save to gallery" : "Save to Photos", "save", " vd-primary")); row.appendChild(mk("Share…", "share")); row.appendChild(mk(android ? "Save to…" : "Save to Files", "files"));
			box.appendChild(row); var v = document.createElement("video"); v.controls = true; v.playsInline = true; v.className = "vd-xvid"; box.appendChild(v);
			// the picture before Play: a clean frame, not a copy of the preview (that has the handles of the chosen clip on it)
			window.VE.snapshot("image/jpeg", 0.65).then(function (b) { var r = new FileReader(); r.onload = function () { v.poster = r.result; }; r.readAsDataURL(b); }).catch(function () { /* no picture */ });
			handle.getFile().then(function (f) { var u = URL.createObjectURL(new File([f], name, { type: "video/mp4" })); v.src = u; var mo = new MutationObserver(function () { if (!v.isConnected) { mo.disconnect(); v.removeAttribute("src"); URL.revokeObjectURL(u); } }); mo.observe(document.getElementById("vd-dlg"), { childList: true, subtree: true }); });
		}
	};
	function answers(c) {
		return new Promise(function (done) {
			var n = 0, e = null, t = setTimeout(function () { end(false); }, 2500), cv = new OffscreenCanvas(c.width, c.height), g = cv.getContext("2d");
			function end(ok) { clearTimeout(t); t = 0; try { if (e && e.state !== "closed") e.close(); } catch (x) { /* gone */ } done(ok); }
			e = new VideoEncoder({ output: function () { n++; }, error: function () { if (t) end(false); } }); e.configure(c);
			for (var i = 0; i < 6; i++) { g.fillStyle = "hsl(" + i * 50 + ",80%,50%)"; g.fillRect(0, 0, c.width, c.height); var f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / c.framerate) }); e.encode(f, { keyFrame: !i }); f.close(); }
			e.flush().then(function () { if (t) end(n === 6); }, function () { if (t) end(false); });
		});
	}
	function awake(on) { if (P && P.awake) P.awake({ on: on }).catch(function () { }); }
	window.MESTabProgress = { enabled: function () { return true; }, task: function () { awake(true); var off = function () { awake(false); }; return { set: function () { }, label: function () { }, done: off, fail: off, stop: off }; } };
})();
