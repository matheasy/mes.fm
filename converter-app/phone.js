/* MES Converter on phones and tablets: results stay in the app's own storage until they are saved or shared (native plugin AppSave, converter-app/native).
   Runs before app.js; native.js (shared: Back, light / dark, files from other apps, menu) before it. */
(function () {
	"use strict";
	var C = window.Capacitor, P = C && C.Plugins && C.Plugins.AppSave, android = /Android/i.test(navigator.userAgent), PART = 2 * 1024 * 1024, MEDIA = /^(image|video)\//, busy = false;
	function X() { return window.MESConvert; }
	function b64(u) { var s = "", i, n = 0x8000; for (i = 0; i < u.length; i += n) s += String.fromCharCode.apply(null, u.subarray(i, i + n)); return btoa(s); }
	function bytes(s) { var t = atob(s), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; }
	function awake(on) { if (P) P.awake({ on: on }).catch(function () { }); }
	/* the files go to the phone's side in pieces, all of them, then its own window opens */
	async function deliver(list, mode) {
		if (busy) return; busy = true; awake(true);
		try {
			var used = {}, total = list.reduce(function (n, r) { return n + r.size; }, 0) || 1, sent = 0, t0 = Date.now(); await P.outClear();
			for (var i = 0; i < list.length; i++) {
				var f = await list[i].file(), nm = mode === "files" || mode === "download" ? list[i].full || list[i].name : (list[i].full || list[i].name).split("/").pop(), cut = nm.lastIndexOf("/") + 1;
				await P.outBegin({ name: nm.slice(0, cut) + MESConvCore.unique(nm.slice(cut), used[nm.slice(0, cut)] = used[nm.slice(0, cut)] || {}) });
				for (var at = 0; at < f.size; at += PART) { await P.outChunk({ data: b64(new Uint8Array(await f.slice(at, at + PART).arrayBuffer())) }); sent += Math.min(PART, f.size - at); if (Date.now() - t0 > 700) X().toast("Getting ready: " + Math.round(sent / total * 100) + " %", 8000); }
			}
			document.getElementById("cv-toast").hidden = true; var r = await P.deliver({ mode: mode }); if (r && r.msg) X().toast(r.msg);
		} finally { busy = false; awake(false); }
	}
	/* "Save": where to? */
	function ask(list) {
		return new Promise(function (res) {
			var all = list.every(function (r) { return MEDIA.test(MESConvCore.mimeOf(r.name)) && !/\.(mkv|webm|ico|bmp)$/i.test(r.name); }), l = [];
			if (all) l.push(["photos", android ? "Save to the gallery" : "Save to Photos"]); if (android) l.push(["download", "Save to Downloads"], ["files", list.length === 1 ? "Save to another place…" : "Save to a folder…"]); else l.push(["files", "Save to Files"]);
			var s = document.createElement("div"), box = document.createElement("div"), t = document.createElement("div"); s.id = "as-scrim"; box.id = "as-box"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Save"); t.className = "t"; t.textContent = list.length === 1 ? list[0].name : list.length + " files"; box.append(t);
			l.concat([["", "Cancel"]]).forEach(function (x, i) { var b = document.createElement("button"); b.type = "button"; b.textContent = x[1]; if (!i) b.className = "p"; b.onclick = function () { s.remove(); res(x[0]); }; box.append(b); }); s.append(box); s.onclick = function (e) { if (e.target === s) { s.remove(); res(""); } }; document.body.append(s);
		});
	}
	window.MESConvHost = {
		device: "phone", one: [["save", "Save"], ["share", "Share"]], many: [["save", "Save"], ["share", "Share"]], begin: function () { awake(true); return Promise.resolve(true); }, finished: function () { awake(false); },
		out: async function (name, sub) { var w = await X().temp(name); if (!sub) return w; var c = w.close; w.close = async function () { var r = await c(); r.full = sub.name + "/" + name; return r; }; return w; }, folder: function (n) { return Promise.resolve({ name: n }); },
		give: async function (l, how) { if (!P) throw new Error("Only in the app."); if (how === "save") how = await ask(l); if (how) await deliver(l, how); },
		where: function () { var p = document.createElement("p"); p.className = "cv-note"; p.textContent = "Keep the app open while it works: phones and tablets stop apps in the background."; return p; }, progress: function () { }, changed: function () { },
		/* a file from another app: read in pieces into the app's own storage, so a long video never has to fit in memory */
		fromPath: async function (path, name, type) {
			var root = await navigator.storage.getDirectory(), n = "in-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), h = await root.getFileHandle(n, { create: true }), w = await h.createWritable(), at = 0, u;
			try { do { u = bytes((await P.readPart({ path: path, at: at, len: PART })).data || ""); if (u.length) await w.write(u); at += u.length; } while (u.length === PART); await w.close(); } catch (e) { await w.abort().catch(function () { }); throw e; } finally { P.dropFile({ path: path }).catch(function () { }); }
			return new File([await h.getFile()], name, { type: type });
		}
	};
	window.MESAPP.open = function (files) { X().add(files); }; window.MESAPP.back = function () { return X() ? X().back() : false; };
	/* Android's file window has no good way to the photos: its own picker for them, next to it */
	if (android && P) document.addEventListener("DOMContentLoaded", function () {
		document.querySelectorAll('[data-do="pick"]').forEach(function (b) { var g = b.cloneNode(true); g.removeAttribute("data-do"); g.classList.remove("cv-p", "cv-big"); g.textContent = b.classList.contains("cv-big") ? "Photos and videos" : "Photos"; g.onclick = function () { P.pick().then(function (r) { if (r.n) X().toast("Fetching " + (r.n === 1 ? "it" : r.n + " files") + "…", 3000); }).catch(function (e) { X().toast(String(e.message || e)); }); }; b.after(g); });
	});
})();
