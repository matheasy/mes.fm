/* MES Gallery app: the shell around the two pages (gallery.html and watch.html, each in its own frame).
   It talks to the device (Electron: window.MESDesktop from preload.js; phones: the Capacitor plugin MesMedia) and gives the pages one simple
   host: MESShell.gallery (what app.js calls window.MESGalleryHost) and MESShell.watch (window.MESWatchHost). */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, D = window.MESDesktop || null, C = window.Capacitor, M = C && C.Plugins && C.Plugins.MesMedia;
	var android = !D && /Android/i.test(navigator.userAgent), phone = !D, S = { ov: "gallery", theme: "" };
	try { Object.assign(S, JSON.parse(localStorage.getItem("mes-galapp:v1") || "{}")); } catch (e) {}
	function save() { try { localStorage.setItem("mes-galapp:v1", JSON.stringify(S)); } catch (e) {} }
	if (D && /Mac/.test(navigator.platform)) {
		document.documentElement.classList.add("mac");
		var fullLook = function () { document.documentElement.classList.toggle("macfull", window.innerHeight >= screen.height - 1); }; fullLook(); window.addEventListener("resize", fullLook);   /* full screen: no buttons, no strip */
	}

	/* ---- look ---- */
	var mq = matchMedia("(prefers-color-scheme: dark)");
	function dark() { return S.theme ? S.theme === "dark" : mq.matches; }
	function paint() { var d = dark(); document.body.classList.toggle("dark-mode", d); $("b-theme").textContent = d ? "☀️" : "🌙"; ["f-gallery", "f-watch"].forEach(function (f) { try { $(f).contentDocument.body.classList.toggle("dark-mode", d); } catch (e) {} }); }
	mq.addEventListener("change", paint); $("b-theme").onclick = function () { S.theme = dark() ? "light" : "dark"; save(); paint(); };

	/* ---- the two pages ---- */
	var tab = "gallery", gal = null, wat = null, watQ = [], full = {};
	/* a picture that fills a phone held sideways: the clock and Android's own buttons go away (they lay over our speed buttons); a swipe from the edge
	   shows them for a moment. Upright they stay, so Back keeps working with one swipe. */
	var barsOff = false;
	function bars() {
		var B = phone && C && C.Plugins && C.Plugins.SystemBars, off = document.body.classList.contains("immersive") && window.innerWidth > window.innerHeight; if (!B || off === barsOff) return;
		barsOff = off; (off ? B.hide({}) : B.show({})).catch(function () {});
	}
	window.addEventListener("resize", bars);
	function show(t) {
		tab = t; var w = $("f-watch"); if (t === "watch" && !w.src) w.src = w.dataset.src;
		$("f-gallery").hidden = t !== "gallery"; w.hidden = t !== "watch"; $("t-gallery").setAttribute("aria-selected", String(t === "gallery")); $("t-watch").setAttribute("aria-selected", String(t === "watch"));
		if (t !== "gallery" && gal) try { $("f-gallery").contentWindow.document.querySelectorAll("#mgv video").forEach(function (v) { v.pause(); }); } catch (e) {}
		if (t !== "watch" && wat) wat.pause();
		document.body.classList.toggle("immersive", !!full[t]); bars(); $("b-lib").hidden = !(opened && t === "gallery");
	}
	$("t-gallery").onclick = function () { show("gallery"); }; $("t-watch").onclick = function () { show("watch"); };

	/* ---- the library ---- */
	var opened = false, loading = 0, libName = phone ? "My photos" : "My library";
	function say(t) { if (gal) gal.toast(t, 5000); }
	function start(html, label, fn) { var d = $("f-gallery").contentDocument; d.getElementById("mg-how").innerHTML = html; var b = d.getElementById("mg-folder"); b.textContent = label; b.onclick = fn; }
	function library() {
		var n = ++loading; opened = false; $("b-lib").hidden = true; show("gallery");
		if (D) return D.library().then(function (r) {
			if (n !== loading) return;
			if (!r.folders.length) { gal.hide(); start("Pick a folder with photos or videos, for example Pictures. It is remembered, and everything in it (subfolders too) shows up here each time.", "📁 Add a folder", addFolder); return; }
			gal.open(r.items, r.folders.length === 1 ? r.folders[0].name : libName, -1);
		});
		return M.access({ ask: false }).then(function (a) {
			if (n !== loading) return;
			if (a.state !== "all" && a.state !== "some") {
				gal.hide(); start(a.state === "denied" ? "MES Gallery is not allowed to see your photos. Turn it on in the phone's settings, then come back." : "MES Gallery shows the photos and videos on this phone. They stay on the phone: nothing is uploaded.", a.state === "denied" ? "Open settings" : "Show my photos and videos", function () { (a.state === "denied" ? M.settings() : M.access({ ask: true })).then(function () { if (a.state !== "denied") library(); }); });
				return;
			}
			return page(0, [], n);
		});
	}
	/* the phone's library comes in parts of 2,000, newest first: the first part shows at once */
	function page(from, all, n) {
		return M.list({ from: from, count: 2000 }).then(function (r) {
			if (n !== loading) return;
			var l = r.items.map(phoneItem); gal.open(l, libName, -1, from > 0);
			if (r.items.length && from + r.items.length < r.total) return page(from + r.items.length, null, n);
			if (!r.total) say("No photos or videos on this phone yet.");
		});
	}
	function phoneItem(o) {
		var x = { id: o.id, name: o.name || nameless(o), folder: o.folder || "", kind: o.kind, mime: o.mime || "", size: o.size || 0, mtime: o.mtime || 0, taken: o.taken || 0, w: o.w, h: o.h, dur: o.dur || 0, fav: o.fav, rkey: o.rkey || "", shot: o.shot, front: o.front, gps: o.lat || o.lon ? [o.lat, o.lon] : null };
		if (!o.name) x.path = "id/" + o.id;
		if (o.uri && !(o.kind === "image" && /hei[cf]|tiff?|dng|raw/i.test(o.mime + " " + o.name.slice(-5)))) x.url = C.convertFileSrc(o.uri); else if (o.path) x.url = C.convertFileSrc(o.path);
		return x;
	}
	function nameless(o) { var d = new Date(o.taken || o.mtime || Date.now()), p = function (v) { return ("0" + v).slice(-2); }; return (o.kind === "video" ? "Video " : "Photo ") + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + "." + p(d.getSeconds()) + (o.kind === "video" ? ".mov" : ".jpg"); }
	function addFolder() { D.pickFolder().then(function (r) { if (r) library(); }); }
	$("b-lib").onclick = function () { library(); };

	/* ---- a file opened from Finder / Explorer / another app ---- */
	function takeOpened() {
		(D ? D.takeOpened() : M.takeOpened()).then(function (r) {
			var l = (r && r.items) || []; if (!l.length || !gal) return;
			loading++; opened = true;
			var items = D ? l : l.map(phoneItem), at = r.at || 0, first = items[at];
			if (first.kind === "video" && S.ov === "watch") { gal.open(items, r.name || "Opened", -1); show("gallery"); return sendWatch(items.slice(at).filter(function (x) { return x.kind !== "image"; }), 0); }
			show("gallery"); gal.open(items, r.name || "Opened", at); $("b-lib").hidden = false;
		}).catch(function (e) { say("Could not open the file: " + ((e && e.message) || e)); });
	}

	/* ---- what the gallery page asks for ---- */
	var metaQ = [], metaT = 0;
	function flushMeta() {
		metaT = 0; var q = metaQ.splice(0, 40); if (!q.length) return; if (metaQ.length) metaT = setTimeout(flushMeta, 0);
		M.meta({ ids: q.map(function (x) { return x[0].hid; }) }).then(function (r) { q.forEach(function (x) { var m = r.items[x[0].hid] || {}; if (m.lat || m.lon) m.gps = [m.lat, m.lon]; x[1](m); }); }, function () { q.forEach(function (x) { x[1]({}); }); });
	}
	function b64blob(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], { type: "image/jpeg" }); }
	function urlOf(it) { if (it.url) return Promise.resolve(it.url); return M.file({ id: it.hid }).then(function (r) { return C.convertFileSrc(r.path); }); }
	function range(it, a, b) { return urlOf(it).then(function (u) { return fetch(u, { headers: { Range: "bytes=" + a + "-" + (b - 1) } }); }).then(function (r) { return r.arrayBuffer().then(function (x) { return r.status === 206 || x.byteLength <= b - a ? x : x.slice(a, b); }); }); }
	var gallery = {
		binName: D ? (/Mac/.test(navigator.platform) ? "Trash" : "Recycle Bin") : android ? "bin for 30 days" : "Recently Deleted album",
		revealName: D ? (/Mac/.test(navigator.platform) ? "Show in Finder" : "Show in the folder") : "↗ Open with another app",
		ready: function (api) { gal = api; paint(); library().then(takeOpened, function (e) { say("Could not read the library: " + ((e && e.message) || e)); takeOpened(); }); },
		pick: function () { if (D) addFolder(); else library(); }, rescan: function () { library(); },
		url: urlOf, read: range,
		thumb: function (it, px) {
			if (D) return /^(heic|heif|tif|tiff|avi|wmv|mkv|mpg|mpeg|flv)$/.test(it.ext) || (it.bad && it.kind === "video") ? D.thumb(it.hid, px).then(function (r) { return r ? { blob: new Blob([r.data], { type: "image/jpeg" }), w: r.w, h: r.h } : null; }) : Promise.resolve(null);
			if (it.kind === "audio") return Promise.resolve(null);
			return M.thumb({ id: it.hid, px: px }).then(function (r) { return r.data ? { blob: b64blob(r.data), w: it.w || r.w, h: it.h || r.h, dur: it.dur || 0 } : null; });
		},
		trash: function (list) { return (D ? D.trash(list.map(function (x) { return x.hid; })) : M.trash({ ids: list.map(function (x) { return x.hid; }) })).then(function (r) { var s = {}; r.gone.forEach(function (i) { s[i] = 1; }); return list.filter(function (x) { return s[x.hid]; }); }); },
		reveal: function (it) { if (D) D.reveal(it.hid); else M.openWith({ id: it.hid }).catch(function (e) { say(e.message); }); },
		watch: function (list, at) { sendWatch(list, at); }
	};
	if (!D) { gallery.share = function (list) { M.share({ ids: list.map(function (x) { return x.hid; }) }).catch(function (e) { say("Could not share: " + e.message); }); }; gallery.meta = function (it) { return new Promise(function (res) { metaQ.push([it, res]); if (!metaT) metaT = setTimeout(flushMeta, 8); }); }; }

	/* ---- files for the Watch page: remembered (by id, not the file itself) so Up next still works after a restart ---- */
	var WF = {}; try { WF = JSON.parse(localStorage.getItem("mes-galapp:watch") || "{}"); } catch (e) {}
	function wfile(it) { return { name: it.name, size: it.size || 0, lastModified: it.mtime || 0, type: "", src: function () { return urlOf(it.hid ? it : { url: it.url, hid: it.id }); } }; }
	function sendWatch(list, at) {
		var fs = list.map(function (it) { var id = it.hid || it.id; WF[it.name + "|" + (it.size || 0) + "|" + (it.mtime || 0)] = { id: id, u: it.url || "", t: Date.now() }; return { f: wfile(it), h: null }; });
		var ks = Object.keys(WF); if (ks.length > 600) ks.sort(function (a, b) { return WF[a].t - WF[b].t; }).slice(0, ks.length - 500).forEach(function (k) { delete WF[k]; });
		try { localStorage.setItem("mes-galapp:watch", JSON.stringify(WF)); } catch (e) {}
		show("watch"); if (wat) wat.addFiles(fs, "play", { t: at }); else watQ = [fs, at];
	}
	var watch = {
		outside: function (mode) { return phone && !android && mode === "yt"; }, open: function (u) { window.MESShell.open(u); },
		ready: function (api) { wat = api; paint(); if (watQ.length) { var q = watQ; watQ = []; setTimeout(function () { api.addFiles(q[0], "play", { t: q[1] }); }, 150); } },
		file: function (it) { var r = WF[it.id]; if (!r) return null; var p = it.id.split("|"); return (D ? D.allow(r.id) : Promise.resolve({ ok: true })).then(function (a) { return a && a.ok ? { name: p[0], size: +p[1], lastModified: +p[2], type: "", src: function () { return urlOf({ url: r.u, hid: r.id }); } } : null; }); }
	};

	/* ---- settings ---- */
	function li(f) { var l = document.createElement("li"), s = document.createElement("span"), b = document.createElement("button"); s.textContent = f.path; b.type = "button"; b.textContent = "Remove"; b.title = "Takes it out of the library. The files are not touched."; b.onclick = function () { D.removeFolder(f.path).then(function () { settings(); library(); }); }; l.append(s, b); return l; }
	function settings() {
		document.querySelectorAll("[name=ov]").forEach(function (r) { r.checked = r.value === S.ov; r.onchange = function () { S.ov = r.value; save(); }; });
		if (D) D.info().then(function (i) {
			$("s-folders").replaceChildren.apply($("s-folders"), i.folders.map(li));
			$("s-defnote").textContent = i.platform === "darwin" ? "So a double-click in Finder opens the file here. You can change it back any time: Get Info on a file, Open with, Change All." : "Windows lets only you pick this: the button opens its settings page, where you choose MES Gallery for each type.";
			$("s-defv").textContent = i.platform === "darwin" ? "Use it for videos" : "Choose in Windows settings"; $("s-defi").hidden = i.platform !== "darwin";
		});
		else {
			M.access({ ask: false }).then(function (a) { $("s-access").textContent = a.state === "all" ? "MES Gallery can see all photos and videos." : a.state === "some" ? "MES Gallery can only see the photos you picked." : "MES Gallery can't see your photos yet."; $("s-perm").onclick = function () { (a.state === "some" ? M.pickMore() : M.settings()).then(function () { $("set").close(); library(); }); }; });
			$("s-phonedef").textContent = android ? "Open a photo or video in another app (Files, Messages, a browser), pick MES Gallery and tap Always. To change it later: the phone's Settings, Apps, MES Gallery, Open by default." : "On an iPhone the Photos app can't be replaced. In Files, Mail and other apps, use Share and pick MES Gallery, or hold a file, Open with.";
		}
	}
	$("b-set").onclick = function () { settings(); $("s-defmsg").textContent = ""; $("set").showModal(); };
	$("s-add").onclick = function () { D.pickFolder().then(function (r) { if (r) { settings(); library(); } }); };
	function def(kind) { D.makeDefault(kind).then(function (r) { $("s-defmsg").textContent = r.msg; }); }
	$("s-defv").onclick = function () { def("video"); }; $("s-defi").onclick = function () { def("image"); };

	window.MESShell = {
		gallery: gallery, watch: watch, dark: dark, phone: phone, desktop: !!D,
		full: function (page, on) { full[page] = on; if (page === tab) { document.body.classList.toggle("immersive", on); bars(); } if (!on && page === "gallery" && opened && phone && gal && gal.count() === 1) library(); },
		paint: paint, open: function (u) { if (D) D.openExternal(u); else if (M) M.browse({ url: u }); }
	};
	paint(); $("f-gallery").src = "gallery.html";   // only now: the page looks for MESShell while it loads
	if (D) { D.onOpened(takeOpened); D.onCommand(function (c) { if (c === "settings") $("b-set").click(); else if (c === "add") addFolder(); else if (c === "library") library(); else if (c === "gallery" || c === "watch") show(c); }); }
	else if (M && M.addListener) { M.addListener("opened", takeOpened); M.addListener("changed", function () { if (gal && !opened && !document.body.classList.contains("immersive")) library(); }); }
})();
