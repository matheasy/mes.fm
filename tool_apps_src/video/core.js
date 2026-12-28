/* MES Video Editor core: state, storage (IndexedDB), importing media (anything the converter reads), MP4 sample tables (mp4box.js),
 * thumbnails, waveforms, sound access by time range (WebCodecs AudioDecoder, cached in 10 s windows) and the compositor that draws a frame
 * (used by the preview and by the export). Shares window.VE with preview.js / timeline.js / export.js / app.js. */
(function () {
	"use strict";
	var V = window.MESVed, C = window.MESConv, E = window.MESConvEngine; if (!V || !document.getElementById("vd")) return;
	var VE = window.VE = { V: V };
	VE.LIB = { box: "https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js", mp4: "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js" };
	VE.loadScript = E.loadScript;
	/* ---------- the project and the group being edited ----------
	   VE.root = the whole project (saved, undone, exported). VE.path = ids of the groups opened (Camtasia's group tabs), outermost first.
	   VE.P = what the timeline shows and edits: the root, or a view of the open group whose tracks / clips / marks are the group's own
	   (writing VE.P.clips writes the group's), with the size, frame rate and background of the root. */
	var root = V.newProject(), gpath = [], viewC = null;
	function groupAt(ids) { var cur = root, g = null, par = null; for (var j = 0; j < ids.length; j++) { var x = V.clip(cur, ids[j]); if (!V.isGroup(x)) return null; par = cur; g = x; cur = x.sub; } return g ? { g: g, par: par } : null; }
	function makeView(g) {
		var o = {};
		["v", "name", "w", "h", "fps", "bg", "credits"].forEach(function (k) { Object.defineProperty(o, k, { get: function () { return root[k]; }, set: function (v) { root[k] = v; }, enumerable: false }); });
		["tracks", "clips", "marks"].forEach(function (k) { Object.defineProperty(o, k, { get: function () { return g.sub[k]; }, set: function (v) { g.sub[k] = v; }, enumerable: true }); });
		Object.defineProperty(o, "_group", { value: g });
		return o;
	}
	function view() {
		if (!gpath.length) return root;
		if (viewC && viewC.root === root && viewC.par.clips.indexOf(viewC.g) >= 0) return viewC.v;
		var f = groupAt(gpath); if (!f) { gpath = []; viewC = null; return root; }
		viewC = { root: root, g: f.g, par: f.par, v: makeView(f.g) }; return viewC.v;
	}
	Object.defineProperty(VE, "root", { get: function () { return root; }, set: function (v) { root = v; viewC = null; if (gpath.length && !groupAt(gpath)) gpath = []; }, configurable: true });
	Object.defineProperty(VE, "P", { get: view, set: function (v) {
		var cur = view(); if (cur === root) { root = v; viewC = null; return; }
		cur.tracks = v.tracks; cur.clips = v.clips; cur.marks = v.marks || { in: null, out: null };
	}, configurable: true });
	VE.path = function () { return gpath.slice(); };
	VE.openGroup = function () { return gpath.length ? view()._group : null; };
	// the groups on the way in: [{ g, name }] outermost first (for the tabs over the timeline)
	VE.groupTrail = function () { var out = [], cur = root; for (var j = 0; j < gpath.length; j++) { var g = V.clip(cur, gpath[j]); if (!g) break; out.push(g); cur = g.sub; } return out; };
	// timeline time inside the open group <-> one level up
	function upTime(g, t) { return V.clamp(g.start + t - g.in, g.start, V.end(g)); }
	VE.enterGroup = function (id) {
		var g = V.clip(view(), id); if (!V.isGroup(g)) return false;
		if (VE.preview && VE.preview.pause) VE.preview.pause();
		VE.t = V.clamp(V.srcAt(g, VE.t), 0, Math.max(0, V.groupLen(g)));
		gpath.push(id); viewC = null; VE.sel = []; VE.animSel = null;
		VE.emit("scope"); VE.emit("change", "scope"); return true;
	};
	// level = how many groups stay open (0 = back to the main timeline)
	VE.leaveGroup = function (level) {
		level = level == null ? gpath.length - 1 : Math.max(0, level); if (level >= gpath.length) return;
		if (VE.preview && VE.preview.pause) VE.preview.pause();
		var trail = VE.groupTrail(), t = VE.t;
		for (var j = trail.length - 1; j >= level; j--) t = upTime(trail[j], t);
		var last = gpath[level]; gpath = gpath.slice(0, level); viewC = null;
		VE.t = t; VE.sel = last ? [last] : []; VE.animSel = null;
		VE.emit("scope"); VE.emit("change", "scope");
	};
	VE.flat = function (p) { return V.flat(p || VE.P); };
	// after an edit inside a group: a group that showed its contents to the end grows / shrinks with them (it never runs over the next
	// clip on its layer); groups one level up likewise
	function fitGroups() {
		var trail = VE.groupTrail(), pars = [root]; for (var j = 0; j < trail.length; j++) pars.push(trail[j].sub);
		for (var i = trail.length - 1; i >= 0; i--) {
			var g = trail[i], len = V.groupLen(g), par = pars[i];
			if (g.cl != null && Math.abs(g.out - g.cl) < 1e-3 && Math.abs(len - g.cl) > 1e-6 && len > g.in + 1e-3) {
				var nx = V.onTrack(par, g.track).filter(function (c) { return c !== g && c.start >= g.start + 1e-4; })[0];
				g.out = nx ? Math.min(len, g.in + (nx.start - g.start)) : len;
			}
			g.cl = len;
		}
	}
	VE.P = V.newProject(); VE.bin = []; VE.sel = []; VE.t = 0; VE.pps = 60; VE.PPS_MIN = 0.01; VE.hist = new V.History(200);
	VE.esc = function (s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
	VE.media = function (id) { for (var j = 0; j < VE.bin.length; j++) if (VE.bin[j].id === id) return VE.bin[j]; return null; };
	VE.signal = function () { var w = []; return { wait: function (ms) { return new Promise(function (r) { var t = setTimeout(done, ms || 250); function done() { clearTimeout(t); r(); } w.push(done); }); }, wake: function () { var a = w; w = []; for (var j = 0; j < a.length; j++) a[j](); } }; };
	var listeners = {};
	VE.on = function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); };
	VE.emit = function (ev, a) { (listeners[ev] || []).forEach(function (fn) { try { fn(a); } catch (e) { if (window.console) console.error(e); } }); };

	/* sections changed by hand (root.sc, see V.cleanSecMap) are put on the media (m.sc / m.s1, what everything reads); the ones the file came
	   with stay in m.sc0 / m.s10 and come back when the change is undone. First listener on purpose: the others already see the result */
	VE.syncSections = function () {
		VE.bin.forEach(function (m) {
			var o = root.sc && root.sc[m.id];
			if (o) { if (!m.scOv) { m.sc0 = m.sc || null; m.s10 = m.s1 || ""; m.scOv = true; } m.sc = o.sc && o.sc.length ? o.sc : null; m.s1 = o.s1 || ""; }
			else if (m.scOv) { m.sc = m.sc0; m.s1 = m.s10; m.scOv = false; }
		});
	};
	["change", "bin", "recmarks"].forEach(function (k) { VE.on(k, VE.syncSections); });

	/* ---------- edits + undo ---------- */
	// every change to the project goes through commit(): it records an undo step, saves (debounced) and redraws
	VE.commit = function (label) {
		V.applyMagnets(VE.P); if (gpath.length) { fitGroups(); V.applyMagnets(root); }
		VE.hist.push(JSON.stringify(root), label); VE.dirty = true; VE.lastLabel = label || "";
		VE.save(); VE.emit("change", label);
	};
	VE.undo = function () { if (VE.flushPending) VE.flushPending(); var lab = VE.hist.undoLabel(), s = VE.hist.undo(); if (s && lab) VE.emit("notice", "Undid: " + lab); if (s) { var n0 = gpath.length; VE.root = JSON.parse(s); if (gpath.length !== n0) VE.emit("scope"); VE.sel = VE.sel.filter(function (id) { return V.clip(VE.P, id); }); VE.save(); VE.emit("change", "undo"); } };
	VE.redo = function () { var lab = VE.hist.redoLabel(), s = VE.hist.redo(); if (s && lab) VE.emit("notice", "Redid: " + lab); if (s) { var n0 = gpath.length; VE.root = JSON.parse(s); if (gpath.length !== n0) VE.emit("scope"); VE.sel = VE.sel.filter(function (id) { return V.clip(VE.P, id); }); VE.save(); VE.emit("change", "redo"); } };
	VE.selected = function () { return VE.sel.map(function (id) { return V.clip(VE.P, id); }).filter(Boolean); };

	/* ---------- IndexedDB ---------- */
	var dbp = null;
	function db() {
		if (!dbp) dbp = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var r = indexedDB.open("mes-video-editor", 1);
			r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs"); };
			r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
		});
		return dbp;
	}
	function tx(store, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(store, mode), s = t.objectStore(store), out = fn(s); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
	VE.idbGet = function (store, k) { return db().then(function (d) { return new Promise(function (res, rej) { var r = d.transaction(store).objectStore(store).get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }); };
	VE.idbPut = function (store, k, v) { return tx(store, "readwrite", function (s) { s.put(v, k); }); };
	VE.idbDel = function (store, k) { return tx(store, "readwrite", function (s) { s.delete(k); }); };
	/* The apps (desktop-shell/apps/video, video-app) can keep a reference to a file on the disk instead of a second copy of it:
	   window.MESVideoHost = { refOf(file) -> something small to store, or null (then the file itself is stored); fileOf(ref, media) -> Promise<File> } */
	function host() { return window.MESVideoHost || null; }
	VE.mediaKeep = function (m) { return Promise.resolve(host() && host().refOf ? host().refOf(m.file) : null).catch(function () { return null; }).then(function (ref) { m.ref = ref || null; return VE.idbPut("blobs", "m:" + m.id, ref || m.file); }); };
	// the stored file of a media item, or null; ref0 = where a project file says it is, tried when nothing is stored
	VE.mediaStored = async function (id, ref0) {
		var v = await VE.idbGet("blobs", "m:" + id).catch(function () { return null; });
		if (v instanceof Blob) return { file: v, ref: null };
		if (!host() || !host().fileOf) return null;
		for (var i = 0, l = [v, ref0]; i < 2; i++) if (l[i]) { try { var f = await host().fileOf(l[i]); if (f) { if (!v || i) VE.idbPut("blobs", "m:" + id, l[i]).catch(function () { }); return { file: f, ref: l[i] }; } } catch (e) { /* not there any more */ } }
		return null;
	};
	function binMeta() {
		return VE.bin.filter(function (m) { return m.state === "ready" || m.state === "working" || m.state === "missing"; }).map(function (m) {   // missing ones too: their names are what relinks them after a reload
			return { id: m.id, name: m.name, origName: m.origName || "", size: m.size, kind: m.kind, dur: m.dur, w: m.w, h: m.h, fps: m.fps, rot: m.rot || 0, hasAudio: !!m.hasAudio, converted: !!m.converted, note: m.note || "", peaks: m.peaks || null, wave: m.wave || null, thumbTimes: m.thumbTimes || null, thumbW: m.thumbW || 0, thumbH: m.thumbH || 0, origName: m.origName || "", only: !!m.only, use: m.use || null, cur: m.cur || null, pz: m.pz || null, sc: (m.scOv ? m.sc0 : m.sc) || null, s1: (m.scOv ? m.s10 : m.s1) || "" };
		});
	}
	var saveTimer = null;
	VE.save = function () {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(function () {
			VE.idbPut("kv", "project", JSON.stringify(root)).then(function () { return VE.idbPut("kv", "bin", binMeta()); }).then(function () { VE.savedAt = Date.now(); VE.emit("saved"); }).catch(function (e) { VE.emit("saveError", e); });
		}, 900);
	};

	/* ---------- importing ---------- */
	var uidN = 0;
	VE.addFiles = function (files) {
		var out = [];
		files.forEach(function (f) {
			var kind = /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(f.name) ? "image" : C.isAudio(f.name, f.type) && !/\.(mp4|m4v|webm|mov)$/i.test(f.name) ? "audio" : C.isVideo(f.name, f.type) ? "video" : null;
			if (!kind) { VE.emit("notice", f.name + " was skipped: not a video, sound or picture."); return; }
			var m = { id: V.uid("m"), name: f.name, size: f.size, kind: kind, state: "working", pct: 0, status: "Reading...", file: f };
			VE.bin.push(m); out.push(m);
		});
		VE.emit("bin");
		var chain = Promise.resolve();
		out.forEach(function (m) { chain = chain.then(function () { return VE.prepare(m, true); }); });
		return chain.then(function () { return out; });
	};
	function status(m, s, pct) { m.status = s; if (pct != null) m.pct = pct; VE.emit("binItem", m); }
	// make a media item usable: decode / analyse / convert. fresh = it came from the user just now (store its file)
	VE.prepare = async function (m, fresh) {
		var file0 = m.file, size0 = m.file && m.file.size;   // before a conversion: the recorder kept the cursor data under the size of the file it made
		try {
			if (m.kind === "image") {
				var bmp = await createImageBitmap(m.file); m.bitmap = bmp; m.w = bmp.width; m.h = bmp.height; m.dur = Infinity;
			} else if (m.kind === "audio") {
				status(m, "Decoding the sound...");
				var buf = await m.file.arrayBuffer(), ctx = new OfflineAudioContext(2, 1, 48000), ab = await ctx.decodeAudioData(buf);
				m.pcm = { start: 0, rate: ab.sampleRate, ch: [] }; for (var c = 0; c < Math.min(2, ab.numberOfChannels); c++) m.pcm.ch.push(ab.getChannelData(c));
				m.dur = ab.duration; m.hasAudio = true; m.peaks = V.peaks(m.pcm.ch, m.pcm.rate, 50); m.wave = V.wave(m.pcm.ch, m.pcm.rate, V.WAVE_RATE);
			} else {
				await VE.loadScript(VE.LIB.box);
				var info = /\.(mp4|m4v|mov|3gp)$/i.test(m.file.name) || /mp4|quicktime/.test(m.file.type) || m.converted ? await VE.analyzeMp4(m.file).catch(function () { return null; }) : null;
				if (!info || !info.ok) {
					var why = info && info.why ? info.why : "";
					var trec = C.isTrec(m.file.name);
					if (trec) why = "Camtasia recording, this can take a few minutes";
					status(m, "Converting to MP4" + (why ? " (" + why + ")" : "") + "...", 0);
					var res = await E.convert(m.file, { onProgress: function (x) { status(m, "Converting to MP4... " + Math.round(x * 100) + "%", x); }, onStatus: function (s, x) { status(m, s, x); } });
					m.origName = m.file.name; m.file = new File([res.blob], C.outName(m.file.name), { type: "video/mp4" }); m.converted = true; m.note = res.note || "";
					if (trec) VE.emit("notice", m.origName + ": " + C.TREC_NOTE);
					info = await VE.analyzeMp4(m.file);
					if (!info.ok) throw new Error(info.why || "The converted file could not be read.");
				}
				Object.assign(m, { dur: info.dur, w: info.w, h: info.h, fps: info.fps, rot: info.rot, hasAudio: !!info.at, vt: info.vt, at: info.at });
			}
			if (fresh) { m.size = m.file.size; VE.mediaKeep(m).catch(function (e) { VE.emit("notice", "This browser could not keep " + m.name + " for next time (" + (e && e.message || e) + "). It works until you close the tab."); }); }
			m.url = m.url || URL.createObjectURL(m.file);
			m.state = "ready"; m.status = ""; delete m.err;
			VE.emit("binItem", m); VE.emit("mediaReady", m); VE.save();
			if ((m.kind === "video" || m.kind === "audio") && !m.pz && !m.sc && size0) VE.marksIn(file0).then(function (d) { return d || VE.marksFor(size0); }).then(function (d) {
				if (!d) { var tw = VE.bin.filter(function (x) { return x !== m && x.size === size0 && x.kind === m.kind && x.name === m.name && (x.sc || x.pz); })[0]; if (tw) d = { pz: tw.pz, sc: tw.sc, s1: tw.s1 || "" }; }   // the same file added again: what the project knows about it
				if (!d || m.pz || m.sc) return; var same = d.z ? VE.bin.filter(function (x) { return x !== m && !x.sc && x.size === d.z; }) : [];   // the same recording, brought in before its file carried the sections
				same.forEach(function (x) { x.pz = x.pz || d.pz; x.sc = d.sc; x.s1 = d.s1; x.scOv = false; }); m.pz = d.pz; m.sc = d.sc; m.s1 = d.s1; m.scOv = false; VE.syncSections(); VE.emit("binItem", m); VE.emit("recmarks", m); VE.save(); try { VE.tl.render(); } catch (e) { /* not ready */ }
				VE.emit("notice", (m.origName || m.name) + ": " + (m.sc ? (m.sc.length + 1) + " sections. The violet flags on its clips are where they start: ↑ / ↓ jump to them, right-click a clip > Split at the sections." + (m.pz ? " Its pauses are hidden (❚❚ Pauses above the timeline shows them)." : "")
					: "no sections marked, only " + m.pz.length + (m.pz.length === 1 ? " pause" : " pauses") + ". ❚❚ Pauses above the timeline shows them, and right-click a clip > Split at the pauses still works."));
			});
			if (m.kind === "video" && !m.cur && size0) VE.marksIn(file0).then(function (d) { return VE.cursorFor(d && d.z || size0); }).then(function (d) { if (!d || m.cur) return; m.cur = d; VE.emit("binItem", m); VE.emit("cursor", m); VE.save(); try { VE.preview.draw(); } catch (e) { /* not ready */ } });
			if (m.kind === "video" && !m.thumbTimes) VE.makeThumbs(m).catch(function () { /* thumbnails are optional */ });
			else if (m.kind === "video" && m.thumbTimes) VE.loadThumbs(m);
			if (m.kind === "video" && m.hasAudio && (!m.peaks || !m.wave || m.wave.r !== V.WAVE_RATE)) VE.makePeaks(m).catch(function () { /* optional */ });
		} catch (e) {
			m.state = "error"; m.status = (e && e.message) || "This file could not be used."; if (window.console) console.error("[video editor]", e);
			VE.emit("binItem", m);
		}
	};
	// cursor data a MES recorder kept for a file of this many bytes (IndexedDB "mes-cursor", written by MES Notes' recorder) -> cleaned data or null
	// what a MES recorder (/notes, /record) kept for a file of this many bytes (IndexedDB "mes-recinfo"): section marks and pauses, in seconds, or null
	function marksOf(v) { var pz = V.cleanPauses((v.pz || []).map(function (x) { return x / 1000; })), sc = V.cleanSections((v.sc || []).map(function (x) { return { t: x.t / 1000, n: x.n }; })); return pz || sc ? { pz: pz, sc: sc, s1: String(v.s1 || ""), z: v.z || 0 } : null; }
	// the same, out of the file itself (recs.js markBox): this works on any computer and in every program
	VE.marksIn = function (f) { return window.MESNotesRecs && f ? window.MESNotesRecs.readMarks(f).then(function (d) { return d && marksOf(d); }) : Promise.resolve(null); };
	VE.marksFor = function (size) {
		return new Promise(function (res) {
			if (!window.indexedDB) return res(null);
			var r = indexedDB.open("mes-recinfo", 1); r.onupgradeneeded = function () { r.result.createObjectStore("r"); };
			r.onerror = function () { res(null); };
			r.onsuccess = function () { var db = r.result; try { var g = db.transaction("r").objectStore("r").get(String(size)); g.onsuccess = function () { db.close(); res(marksOf(g.result || {})); }; g.onerror = function () { db.close(); res(null); }; } catch (e) { db.close(); res(null); } };
		});
	};
	VE.cursorFor = function (size) {
		return new Promise(function (res) {
			if (!window.indexedDB) return res(null);
			var r = indexedDB.open("mes-cursor", 1); r.onupgradeneeded = function () { r.result.createObjectStore("c"); };
			r.onerror = function () { res(null); };
			r.onsuccess = function () { var db = r.result; try { var g = db.transaction("c").objectStore("c").get(String(size)); g.onsuccess = function () { db.close(); res(V.cursorClean(g.result)); }; g.onerror = function () { db.close(); res(null); }; } catch (e) { db.close(); res(null); } };
		});
	};
	/* mp4box adds up the lengths of the pictures and reads only the first piece's own start time. Chrome gives the last picture of each piece a
	   length of 1/30 s, however long it stayed on the screen, so on a still screen the picture ran ahead of the sound, more with every piece. Put
	   every piece where the file says it starts (tfdt). */
	VE.pieceTimes = function (mp4, trak) {
		var ss = trak.samples || [], ts = (ss[0] && ss[0].timescale) || 1, id = trak.tkhd && trak.tkhd.track_id, off = 0;
		var at = [], all = 0;   // [first sample, start time] of every piece (mp4box's own first_sample_index is really the last one)
		(mp4.moofs || []).forEach(function (m) { (m.trafs || []).forEach(function (t) { if (!t.tfhd || t.tfhd.track_id !== id || !t.sample_number) return; if (t.tfdt) at.push([all, t.tfdt.baseMediaDecodeTime]); all += t.sample_number; }); });
		at.forEach(function (x) { x[0] += ss.length - all; });
		at.forEach(function (x, n) {
			var i = x[0], s0 = ss[i]; if (!s0) return;
			var add = x[1] - s0.dts; if (Math.abs(add - off) > ts / 200) off = add;   // less than 5 ms = rounding: leave it
			var end = n + 1 < at.length ? at[n + 1][0] : ss.length;
			if (off) for (var k = i; k < end; k++) { ss[k].dts += off; ss[k].cts += off; }
			if (i > 0 && ss[i].dts > ss[i - 1].dts) ss[i - 1].duration = ss[i].dts - ss[i - 1].dts;
		});
	};
	// mp4box: sample tables of the first video and audio tracks -> { ok, dur, w, h, fps, rot, vt, at } (vt / at hold codec, description, and per-sample arrays in decode order)
	VE.analyzeMp4 = function (file) {
		return new Promise(function (resolve, reject) {
			var mp4 = MP4Box.createFile(), off = 0, CH = 4194304, done = false;
			mp4.onError = function (e) { if (!done) { done = true; resolve({ ok: false, why: "not an MP4" }); } };
			var frag = null, readAll = false;
			mp4.onReady = function (i) {
				if (done || frag) return;
				// fragmented MP4 (MediaRecorder, the screen recorder, OBS fragmented output): the header has no length and the
				// samples live in moof boxes after it, so read the whole file before building the tables
				if (i.isFragmented || !((i.videoTracks[0] || {}).nb_samples > 0)) { frag = i; mp4.discardMdatData = true; if (readAll) build(i); return; }
				build(i);
			};
			async function build(i) {
				if (done) return; done = true;
				try {
					var vt = i.videoTracks[0], at = i.audioTracks[0]; if (!vt) return resolve({ ok: false, why: "no picture" });
					// a sound track of a kind mp4box does not know (PCM in a .mov): convert, or the video would come in silent without a word
					if (!at && (mp4.moov.traks || []).some(function (t) { return t.mdia && t.mdia.hdlr && t.mdia.hdlr.handler === "soun"; })) return resolve({ ok: false, why: "the sound format cannot be decoded here" });
					var vtr = mp4.getTrackById(vt.id), desc = descOf(vtr), sup = null;
					try { sup = await VideoDecoder.isConfigSupported({ codec: vt.codec, codedWidth: vt.video.width, codedHeight: vt.video.height, description: desc }); } catch (e) { /* ignore */ }
					if (!sup || !sup.supported) return resolve({ ok: false, why: "the picture format cannot be decoded here" });
					var dur = (i.duration || vt.movie_duration) / (i.timescale || vt.movie_timescale || 1);
					if (frag) VE.pieceTimes(mp4, vtr);
					var V1 = tableOf(vtr.samples || []);
					var send = 0, aend = 0; for (var q = 0; q < V1.n; q++) send = Math.max(send, V1.cts[q] + V1.dur[q]);
					V1.codec = vt.codec; V1.desc = desc; V1.cw = vt.video.width; V1.ch = vt.video.height;
					var ds = Array.prototype.slice.call(V1.dur, 0, Math.min(V1.n, 600)).filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; }), md = ds.length ? ds[ds.length >> 1] : 1 / 30;
					if (md > 0.15) md = 1 / 30;   // a still screen, a picture now and then: not a film of 1 picture a second
					var fps = Math.round(1000 / md) / 1000; if (Math.abs(fps - Math.round(fps)) < 0.02) fps = Math.round(fps);
					var A = null;
					if (at && window.AudioDecoder) {
						var atr = mp4.getTrackById(at.id); if (frag) VE.pieceTimes(mp4, atr); var ad = audioDescOf(atr), as = null;
						if (!ad && /^mp4a/.test(at.codec)) { // .mov: the AAC settings hide in a QuickTime "wave" box mp4box skips
							var ent = atr.mdia.minf.stbl.stsd.entries[0], qa = null;
							try { if (ent && ent.start >= 0 && ent.size > 0 && ent.size < 65536) qa = V.esdsAac(new Uint8Array(await file.slice(ent.start, ent.start + ent.size).arrayBuffer())); } catch (e) { /* ignore */ }
							qa = qa || V.aacConfig(at.audio.sample_rate, at.audio.channel_count);
							if (qa) { ad = qa.desc; at.codec = qa.codec; }
						}
						try { as = await AudioDecoder.isConfigSupported({ codec: at.codec, sampleRate: at.audio.sample_rate, numberOfChannels: at.audio.channel_count, description: ad }); } catch (e) { /* ignore */ }
						if (as && as.supported) { A = tableOf(atr.samples || []); A.codec = at.codec; A.desc = ad; A.rate = at.audio.sample_rate; A.chs = at.audio.channel_count; }
					}
					if (at && !A) return resolve({ ok: false, why: "the sound format cannot be decoded here" });
					// the samples are the truth when the header has no (or a wrong) length. The sound counts too: a recording of a still screen has a
					// picture only about once a second, and its last words come after the last one (they were cut off before 2026-12-28)
					if (A) for (var q2 = Math.max(0, A.n - 3); q2 < A.n; q2++) aend = Math.max(aend, A.cts[q2] + A.dur[q2]);
					if (frag || !(dur > 0) || send > dur + 0.5) dur = Math.max(send, aend) || dur;
					var rot = rotOf(vt.matrix), w = vt.video.width, h = vt.video.height;
					if (rot === 90 || rot === 270) { var tmp = w; w = h; h = tmp; }
					resolve({ ok: true, dur: dur, w: Math.round(w), h: Math.round(h), fps: Math.min(120, Math.max(1, fps)), rot: rot, vt: V1, at: A });
				} catch (e) { resolve({ ok: false, why: e.message }); }
			}
			(async function () {
				try {
					while (!done && off < file.size) {
						var end = Math.min(file.size, off + CH), buf = await file.slice(off, end).arrayBuffer(); buf.fileStart = off;
						var next = mp4.appendBuffer(buf, end >= file.size); off = typeof next === "number" && next > off ? next : end;
					}
					readAll = true;
					if (frag && !done) { mp4.flush(); return build(frag); }
					if (!done) { mp4.flush(); setTimeout(function () { if (!done) { done = true; resolve({ ok: false, why: "not an MP4" }); } }, 600); }
				} catch (e) { if (!done) { done = true; reject(e); } }
			})();
		});
	};
	function rotOf(m) { if (!m) return 0; var a = m[0] / 65536, b = m[1] / 65536; var deg = Math.round(Math.atan2(b, a) * 180 / Math.PI); return ((deg % 360) + 360) % 360; }
	function tableOf(ss) {
		var n = ss.length, t = { n: n, cts: new Float64Array(n), dts: new Float64Array(n), dur: new Float64Array(n), off: new Float64Array(n), size: new Uint32Array(n), key: new Uint8Array(n) };
		for (var j = 0; j < n; j++) { var s = ss[j], ts = s.timescale; t.cts[j] = s.cts / ts; t.dts[j] = s.dts / ts; t.dur[j] = s.duration / ts; t.off[j] = s.offset; t.size[j] = s.size; t.key[j] = s.is_sync ? 1 : 0; }
		return t;
	}
	function descOf(trak) {
		var es = trak.mdia.minf.stbl.stsd.entries;
		for (var j = 0; j < es.length; j++) { var b = es[j].avcC || es[j].hvcC || es[j].vpcC || es[j].av1C; if (b) { var ds = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); b.write(ds); return new Uint8Array(ds.buffer, 8); } }
		return undefined;
	}
	function audioDescOf(trak) { var e = trak.mdia.minf.stbl.stsd.entries[0]; try { return new Uint8Array(e.esds.esd.descs[0].descs[0].data); } catch (x) { return undefined; } }
	// index of the last key frame (decode order) whose presentation time is <= t
	VE.keyBefore = function (vt, t) { var best = 0; for (var j = 0; j < vt.n; j++) { if (vt.key[j] && vt.cts[j] <= t + 1e-4) best = j; else if (vt.key[j] && vt.cts[j] > t + 1e-4) break; } return best; };
	// read sample bytes [i, j) with as few file reads as possible
	VE.readSamples = async function (file, tb, i, j) {
		var lo = Infinity, hi = 0, k; for (k = i; k < j; k++) { lo = Math.min(lo, tb.off[k]); hi = Math.max(hi, tb.off[k] + tb.size[k]); }
		var out = [];
		if (hi - lo < 64 * 1048576) { var big = new Uint8Array(await file.slice(lo, hi).arrayBuffer()); for (k = i; k < j; k++) out.push(big.subarray(tb.off[k] - lo, tb.off[k] - lo + tb.size[k])); }
		else for (k = i; k < j; k++) out.push(new Uint8Array(await file.slice(tb.off[k], tb.off[k] + tb.size[k]).arrayBuffer()));
		return out;
	};

	/* ---------- thumbnails ---------- */
	VE.THUMB_H = 72;
	VE.makeThumbs = async function (m) {
		var vt = m.vt, count = Math.max(2, Math.min(80, Math.ceil(m.dur / 2))), want = [], seen = {}, j;
		for (j = 0; j < count; j++) { var k = VE.keyBefore(vt, (j + 0.5) * m.dur / count); if (!seen[k]) { seen[k] = 1; want.push(k); } }
		var th = VE.THUMB_H, tw = Math.max(16, Math.round(th * m.w / m.h)), sprite = document.createElement("canvas"); sprite.width = tw * want.length; sprite.height = th;
		var sx = sprite.getContext("2d"), times = [], got = 0, err = null;
		var dec = new VideoDecoder({ output: function (fr) { try { drawFrame(sx, fr, m.rot || 0, got * tw, 0, tw, th); times.push(fr.timestamp / 1e6); got++; } finally { fr.close(); } }, error: function (e) { err = e; } });
		dec.configure({ codec: vt.codec, codedWidth: vt.cw, codedHeight: vt.ch, description: vt.desc, optimizeForLatency: true });
		for (j = 0; j < want.length && !err; j++) {
			var data = (await VE.readSamples(m.file, vt, want[j], want[j] + 1))[0];
			dec.decode(new EncodedVideoChunk({ type: "key", timestamp: Math.round(vt.cts[want[j]] * 1e6), data: data }));
			if (dec.decodeQueueSize > 4) await dec.flush();
		}
		await dec.flush(); dec.close();
		if (!got) return;
		var c2 = document.createElement("canvas"); c2.width = tw * got; c2.height = th; c2.getContext("2d").drawImage(sprite, 0, 0);
		var blob = await new Promise(function (r) { c2.toBlob(r, "image/jpeg", 0.72); });
		m.thumbTimes = times; m.thumbW = tw; m.thumbH = th; m.thumbImg = await createImageBitmap(blob);
		VE.idbPut("blobs", "t:" + m.id, blob).catch(function () { /* fine */ }); VE.save();
		VE.emit("thumbs", m);
	};
	VE.loadThumbs = function (m) { VE.idbGet("blobs", "t:" + m.id).then(function (b) { if (b) return createImageBitmap(b).then(function (bmp) { m.thumbImg = bmp; VE.emit("thumbs", m); }); }).catch(function () { }); };
	// draw a decoded frame (unrotated) into a box, turned by rot degrees
	function drawFrame(ctx, fr, rot, x, y, w, h) {
		if (!rot) { ctx.drawImage(fr, x, y, w, h); return; }
		ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot * Math.PI / 180);
		var sw = rot % 180 ? h : w, sh = rot % 180 ? w : h; ctx.drawImage(fr, -sw / 2, -sh / 2, sw, sh); ctx.restore();
	}
	VE.drawFrame = drawFrame;

	/* ---------- sound by time range ---------- */
	var WIN = 10;
	// -> { start, rate, ch } covering at least [s0, s1] of the media's sound (source seconds); null when it has none
	VE.pcm = async function (m, s0, s1) {
		if (m.pcm) return m.pcm;
		if (!m.at) return null;
		var w0 = Math.floor(Math.max(0, s0) / WIN), w1 = Math.floor(Math.max(0, s1) / WIN);
		if (w0 === w1) return win(m, w0);
		var parts = []; for (var w = w0; w <= w1; w++) parts.push(await win(m, w));
		var rate = parts[0].rate, step = Math.round(WIN * rate), out = { start: w0 * WIN, rate: rate, ch: [] };
		for (var c = 0; c < parts[0].ch.length; c++) { var a = new Float32Array(step * parts.length); parts.forEach(function (p, k) { a.set(p.ch[c].subarray(0, step), k * step); }); out.ch.push(a); }
		return out;
	};
	// one 10 s window of decoded sound, cached (a few per media)
	function win(m, w) {
		m.wins = m.wins || {}; m.winOrder = m.winOrder || [];
		if (m.wins[w]) { m.winOrder = m.winOrder.filter(function (x) { return x !== w; }).concat([w]); return m.wins[w]; }
		var p = decodeWin(m, w); m.wins[w] = p; m.winOrder.push(w); m.winData = m.winData || {};
		while (m.winOrder.length > 8) { var old = m.winOrder.shift(); delete m.wins[old]; delete m.winData[old]; }
		p.then(function (d) { if (m.wins[w] === p) m.winData[w] = d; }, function () { delete m.wins[w]; });
		return p;
	}
	// decoded sound around source time s right now (no waiting), or null and it starts decoding (then fires "pcmReady" with the media)
	VE.pcmNow = function (m, s) {
		if (m.pcm) return m.pcm;
		if (!m.at || s < 0 || s > m.dur + 0.05) return null;
		var w = Math.floor(s / WIN); if (m.winData && m.winData[w]) return m.winData[w];
		if (!m.wins || !m.wins[w]) win(m, w).then(function () { VE.emit("pcmReady", m); }, function (e) { if (!m.pcmErr && window.console) console.warn("[video editor] sound of " + m.name + " could not be decoded for the zoomed waveform", e); m.pcmErr = 1; });
		return null;
	};
	async function decodeWin(m, w) {
		var at = m.at, t0 = w * WIN, t1 = t0 + WIN, i = 0, j = at.n;
		while (i < at.n && at.cts[i] + at.dur[i] < t0 - 0.05) i++;
		j = i; while (j < at.n && at.cts[j] < t1 + 0.05) j++;
		var rate = at.rate, nch = Math.min(2, at.chs || 2), len = Math.round(WIN * rate), out = { start: t0, rate: rate, ch: [] };
		for (var c = 0; c < nch; c++) out.ch.push(new Float32Array(len));
		if (j <= i) return out;
		var data = await VE.readSamples(m.file, at, i, j), err = null, tmp = null;
		var dec = new AudioDecoder({ output: function (ad) {
			try {
				var n = ad.numberOfFrames, pos = Math.round((ad.timestamp / 1e6 - t0) * rate);
				if (!tmp || tmp.length < n) tmp = new Float32Array(n);
				for (var c = 0; c < nch; c++) {
					ad.copyTo(tmp, { planeIndex: Math.min(c, ad.numberOfChannels - 1), format: "f32-planar" });
					var a = Math.max(0, -pos), b = Math.min(n, len - pos); if (b > a) out.ch[c].set(tmp.subarray(a, b), pos + a);
				}
			} catch (e) { err = e; } finally { ad.close(); }
		}, error: function (e) { err = e; } });
		dec.configure({ codec: at.codec, sampleRate: at.rate, numberOfChannels: at.chs, description: at.desc });
		for (var k = 0; k < data.length; k++) dec.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round(at.cts[i + k] * 1e6), duration: Math.round(at.dur[i + k] * 1e6), data: data[k] }));
		await dec.flush(); dec.close();
		if (err) throw err;
		return out;
	}
	// a whole source range at 48 kHz (for noise removal / loudness): -> [Float32Array per channel]
	VE.pcmRange = async function (m, s0, s1, onProgress) {
		var rate = 48000, n = Math.max(1, Math.round((s1 - s0) * rate)), nch = m.pcm ? m.pcm.ch.length : Math.min(2, (m.at && m.at.chs) || 2), out = [];
		for (var c = 0; c < nch; c++) out.push(new Float32Array(n));
		for (var s = s0; s < s1; s += WIN) {
			var e = Math.min(s1, s + WIN), buf = await VE.pcm(m, s, e), i0 = Math.round((s - s0) * rate), cnt = Math.min(n - i0, Math.round((e - s) * rate));
			if (buf && cnt > 0) V.mixInto(out, i0, cnt, buf, s, 1 / rate, null);
			if (onProgress) onProgress((e - s0) / (s1 - s0));
		}
		return out;
	};
	VE.makePeaks = async function (m) {
		var parts = [], wp = [], total = 0, wt = 0;
		for (var w = 0; w * WIN < m.dur; w++) { var p = await win(m, w); var pk = V.peaks(p.ch, p.rate, 50); parts.push(pk); wp.push(V.wave(p.ch, p.rate, V.WAVE_RATE)); total += pk.length; wt += wp[wp.length - 1].pk.length; }
		var out = new Uint8Array(total), wpk = new Uint8Array(wt), wrm = new Uint8Array(wt), o = 0, o2 = 0;
		parts.forEach(function (p, k) { out.set(p, o); o += p.length; wpk.set(wp[k].pk, o2); wrm.set(wp[k].rms, o2); o2 += wp[k].pk.length; });
		m.peaks = out; m.wave = { pk: wpk, rms: wrm, r: V.WAVE_RATE }; VE.save(); VE.emit("thumbs", m);
	};

	/* ---------- noise-removed sound ---------- */
	VE.cleanCache = {};
	// Stored in pieces: "c:<key>" = {a, rate, n, nch, same, parts, part} and "c:<key>:<i>" = {ch: [Int16 buffer per stored channel]}.
	// One IndexedDB value may be at most ~133 MB in Chrome / Brave, so a 59-minute sound (1.4 GB as floats) can never be one record.
	// same = the channels are identical (most voice recordings): one channel is kept and both play it. Old projects: {a, rate, ch: [Float32]}.
	VE.CLEAN_PART = 300;   // seconds per stored piece (5 min x 48 kHz x 2 bytes = 29 MB per channel)
	var cleanLoads = {};
	VE.cleanPcm = function (key) {
		if (VE.cleanCache[key]) return Promise.resolve(VE.cleanCache[key]);
		if (cleanLoads[key]) return cleanLoads[key];
		var job = cleanLoads[key] = (async function () {
			var v = await VE.idbGet("blobs", "c:" + key).catch(function () { return null; }); if (!v) return null;
			var r;
			if (v.ch) r = { start: v.a, rate: v.rate, ch: v.ch.map(function (b) { return new Float32Array(b); }) };
			else {
				var k0 = v.same ? 1 : v.nch, arr = [], k, i;
				for (k = 0; k < k0; k++) arr.push(new Float32Array(v.n));
				for (i = 0; i < v.parts; i++) {
					var p = await VE.idbGet("blobs", "c:" + key + ":" + i); if (!p) return null;   // a piece is missing: play the original sound
					for (k = 0; k < k0; k++) V.fromI16(new Int16Array(p.ch[k]), arr[k], i * v.part);
				}
				var ch = []; for (k = 0; k < v.nch; k++) ch.push(arr[v.same ? 0 : k]);
				r = { start: v.a, rate: v.rate, ch: ch };
			}
			VE.cleanCache[key] = r; return r;
		})();
		job.then(function () { delete cleanLoads[key]; }, function () { delete cleanLoads[key]; });
		return job;
	};
	// keep a noise-removed sound for next time; throws (after removing what it wrote) when the browser refuses (private window, disk full)
	VE.cleanStore = async function (key, start, rate, ch) {
		var n = ch[0].length, same = ch.length > 1 && ch.every(function (x) { return x === ch[0]; }), keep = same ? [ch[0]] : ch, part = VE.CLEAN_PART * rate, parts = Math.max(1, Math.ceil(n / part)), i;
		try {
			for (i = 0; i < parts; i++) await VE.idbPut("blobs", "c:" + key + ":" + i, { ch: keep.map(function (x) { return V.toI16(x.subarray(i * part, Math.min(n, (i + 1) * part))).buffer; }) });
			await VE.idbPut("blobs", "c:" + key, { a: start, rate: rate, n: n, nch: ch.length, same: same, parts: parts, part: part });
		} catch (e) {
			for (i = 0; i < parts; i++) await VE.idbDel("blobs", "c:" + key + ":" + i).catch(function () { });
			throw e;
		}
	};
	// the sound buffer a clip plays at source time s: noise-removed when it has one covering s
	VE.clipPcm = async function (c, s0, s1) {
		var m = VE.media(c.media); if (!m) return null;
		if (c.clean && c.clean.key) { var cp = await VE.cleanPcm(c.clean.key); if (cp && s0 >= cp.start - 0.01 && s1 <= cp.start + cp.ch[0].length / cp.rate + 0.35) return c.ch ? V.chanFix(cp, c.ch) : cp; }   // a little past the end = silence (the decoded sound can be a few frames shorter than the clip)
		var pb = await VE.pcm(m, s0, s1); return c.ch ? V.chanFix(pb, c.ch) : pb;
	};


	/* ---------- audio effects: sound levels (10 ms blocks) per media / noise-removed version, and the gain envelopes made from them ---------- */
	VE.levelCache = {}; var levelJobs = {}, envCache = {}, preCache = {};
	function lkey(c) { return c.media + "|" + (c.clean && c.clean.key ? c.clean.key : "o"); }
	VE.levelsFor = function (c) { return VE.levelCache[lkey(c)] || null; };
	// work out (once, then from IndexedDB) the levels of the sound a clip plays; resolves to them (null when there is no sound)
	VE.ensureLevels = function (c, onProgress) {
		var k = lkey(c); if (VE.levelCache[k]) return Promise.resolve(VE.levelCache[k]);
		if (levelJobs[k]) return levelJobs[k];
		var job = levelJobs[k] = (async function () {
			var saved = await VE.idbGet("blobs", "l:" + k).catch(function () { return null; });
			var lev = null;
			if (saved && saved.rms) lev = { start: saved.start, hop: saved.hop, rms: new Float32Array(saved.rms), peak: new Float32Array(saved.peak) };
			else {
				var m = VE.media(c.media); if (!m || !m.hasAudio) return null;
				var meter = new V.LevelMeter(48000, 0.01), start = 0, cp = c.clean && c.clean.key ? await VE.cleanPcm(c.clean.key) : null;
				if (cp) {
					start = cp.start; var n = cp.ch[0].length, step = 480000;
					for (var i = 0; i < n; i += step) { meter.push(cp.ch.map(function (x) { return x.subarray(i, Math.min(n, i + step)); })); if (onProgress) onProgress(i / n); await new Promise(function (r) { setTimeout(r, 0); }); }
				} else {
					for (var s = 0; s < m.dur; s += 10) { meter.push(await VE.pcmRange(m, s, Math.min(m.dur, s + 10))); if (onProgress) onProgress(s / m.dur); }
				}
				lev = meter.result(start);
				VE.idbPut("blobs", "l:" + k, { start: lev.start, hop: lev.hop, rms: lev.rms.buffer, peak: lev.peak.buffer }).catch(function () { /* kept in memory only */ });
			}
			VE.levelCache[k] = lev; VE.emit("levels", k);
			return lev;
		})();
		job.then(function () { delete levelJobs[k]; }, function () { delete levelJobs[k]; });
		return job;
	};
	// make sure every clip that needs levels has them (clips with effects on, and the clips a ducked clip listens to)
	VE.ensureAllFx = async function (onProgress) {
		var p = VE.flat(VE.root), need = [], duck = p.clips.some(function (c) { return VE.hasSound(c) && c.afx && c.afx.duck && c.afx.duck.on; });
		p.clips.forEach(function (c) { if (VE.hasSound(c) && (V.afxOn(c) || duck)) need.push(c); });
		for (var j = 0; j < need.length; j++) { try { await VE.ensureLevels(need[j], onProgress ? function (x) { onProgress((j + x) / need.length); } : null); } catch (e) { if (window.console) console.warn("[video editor] levels", e); } }
	};
	VE.fxBusy = function () { return Object.keys(levelJobs).length > 0; };
	VE.fxEnv = function (c) {
		var lev = VE.levelsFor(c); if (!lev) return null;
		var A = V.afxOf(c), key = lkey(c) + JSON.stringify([A.level.on ? A.level : 0, A.comp.on ? A.comp : 0]);
		if (envCache[key]) return envCache[key];
		var ks = Object.keys(envCache); if (ks.length > 60) envCache = {};
		return (envCache[key] = V.fxEnvelope(lev, A));
	};
	function prefixFor(o, lev, gate) { var k = lkey(o) + "@" + gate; return preCache[k] || (preCache[k] = V.activePrefix(lev, gate)); }
	// the effects' gain for clip c at timeline time t (1 when it has none, or its levels are not ready yet)
	// p = the (flat) project c plays in (default: the open timeline)
	VE.fxGainAt = function (c, t, p) {
		if (!V.afxOn(c)) return 1;
		var A = V.afxOf(c), g = 1; p = p || VE.flat(VE.P);
		if (A.level.on || A.comp.on) { var env = VE.fxEnv(c); if (env) g *= V.envAt(env, V.srcAt(c, t)); }
		if (A.duck.on) {
			var pres = 0;
			for (var j = 0; j < p.clips.length; j++) {
				var o = p.clips[j]; if (o === c || o.id === c.id || !VE.hasSound(o) || (o.afx && o.afx.duck && o.afx.duck.on) || !V.active(o, t)) continue;
				var lv = VE.levelsFor(o); if (!lv || V.gainAt(p, o, t) <= 0) continue;
				pres = Math.max(pres, V.presenceAt(lv, prefixFor(o, lv, A.duck.gate), V.srcAt(o, t), 0.25));
			}
			if (pres > 0) g *= V.fromDb(-A.duck.amt * pres);
		}
		return g;
	};
	VE.fxFn = function (c, p) { return V.afxOn(c) ? function (t) { return VE.fxGainAt(c, t, p); } : null; };

	/* ---------- the compositor ---------- */
	// draw the frame at t onto ctx (W x H). src(clip) -> { img, w, h, rot } for video / image clips (rot only for raw decoded frames)
	VE.draw = function (ctx, W, H, t, src, opt) {
		opt = opt || {};
		var P = opt.project || VE.P;
		ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = P.bg || "#000"; ctx.fillRect(0, 0, W, H);
		if (opt.clip) { ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); }
		var L = drawLayers(ctx, P, W, H, t, src, opt, "", 0);
		ctx.restore();
		return L;
	};
	// the layers of p at t (bottom first); a group is drawn as its own frame (transparent, W x H) first, then placed like a picture.
	// pre = the ids of the groups we are in ("g1/"): video clips inside groups ask src() for their frame under that id
	function drawLayers(ctx, p, W, H, t, src, opt, pre, depth) {
		var L = V.layersAt(p, t);
		for (var j = 0; j < L.length; j++) {
			var c = L[j].clip, pos = L[j].pos || V.posAt(c, t); ctx.globalAlpha = L[j].alpha;
			if (c.type === "text") { if ((VE.editingTextId !== c.id || pre) || opt.export) drawText(ctx, c, W, H, pos, t); continue; }
			if (c.type === "shape") { drawShape(ctx, c, W, H, pos, t, opt); continue; }
			var s;
			if (V.isGroup(c)) {
				if (depth > 7) continue;
				var gc = VE.tmpCanvas("grp" + depth, W, H); gc.ctx.setTransform(1, 0, 0, 1, 0, 0); gc.ctx.globalAlpha = 1; gc.ctx.clearRect(0, 0, W, H);
				drawLayers(gc.ctx, c.sub, W, H, V.srcAt(c, t), src, opt, pre + c.id + "/", depth + 1);
				s = { img: gc.canvas, w: W, h: H };
			} else s = src(pre ? Object.assign({}, c, { id: pre + c.id }) : c, L[j].src);
			if (!s || !s.img) continue;
			if (!s.rot && c.type === "video") {   // a file whose real pixels have another shape than its picture (old films squeezed to 368 x 480): stretch it first
				var nw = s.img.videoWidth || s.img.displayWidth || s.img.width, nh = s.img.videoHeight || s.img.displayHeight || s.img.height;
				if (nw && nh && Math.abs(nw / nh / (s.w / s.h) - 1) > 0.03) { var wd = VE.tmpCanvas("wide", s.w, s.h); wd.ctx.setTransform(1, 0, 0, 1, 0, 0); wd.ctx.globalAlpha = 1; wd.ctx.clearRect(0, 0, s.w, s.h); wd.ctx.drawImage(s.img, 0, 0, s.w, s.h); s = { img: wd.canvas, w: s.w, h: s.h }; }
			}
			if (c.px && c.px.on) s = pxSrc(c, s, t, opt);
			if (c.ascii && c.ascii.on) s = asciiSrc(c, s, pre + c.id);
			var r = V.place(s.w, s.h, pos, W, H), turned = !!pos.rot;
			if (turned) { ctx.save(); ctx.translate(r.dx + r.dw / 2, r.dy + r.dh / 2); ctx.rotate(pos.rot * Math.PI / 180); ctx.translate(-(r.dx + r.dw / 2), -(r.dy + r.dh / 2)); }
			try {
				if (s.rot) {   // a raw decoded frame of a turned phone video: crop in the turned picture, then draw
					var tmp = VE.tmpCanvas("rot", s.w, s.h); tmp.ctx.setTransform(1, 0, 0, 1, 0, 0); tmp.ctx.clearRect(0, 0, s.w, s.h); drawFrame(tmp.ctx, s.img, s.rot, 0, 0, s.w, s.h);
					ctx.drawImage(tmp.canvas, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
				} else ctx.drawImage(s.img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
			} catch (e) { /* a frame that is not ready yet */ }
			if (!V.isGroup(c) && (c.mk || (VE.media(c.media) || {}).cur)) drawCfx(ctx, c, r, s, L[j].src);
			if (turned) ctx.restore();
		}
		return L;
	}
	/* cursor effects of a screen recording (V.cfxFrame): a soft highlight where the cursor is, rings where it clicked, optionally our own
	   bigger cursor (for recordings that hid the real one). Drawn over the clip's picture, inside its box, scaled with it (so a zoom makes them
	   bigger too, like the cursor in the video) */
	function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")"; }
	var ARROW = [[0, 0], [0, 17], [4.2, 13.2], [7, 19.6], [9.8, 18.4], [7.2, 12.2], [12.4, 12.2]];
	function drawCfx(ctx, c, r, s, src) {
		var m = VE.media(c.media), d = V.curData(m && m.cur, c.mk); if (!d) return;
		var o = V.cfxOf(c, d); if (!o.on) return;
		var f = V.cfxFrame(d, src * 1000, o); if (!f || (!f.pos && !f.ripples.length)) return;
		var ga = ctx.globalAlpha, base = 0.018 * s.w * o.size;
		ctx.save(); ctx.beginPath(); ctx.rect(r.dx, r.dy, r.dw, r.dh); ctx.clip();
		f.ripples.forEach(function (q) {
			var p = V.mediaToFrame(r, q.x, q.y, s.w, s.h), e = 1 - Math.pow(1 - q.u, 3), rad = base * p.k * (0.5 + 1.9 * e), a = Math.pow(1 - q.u, 1.4);
			ctx.globalAlpha = ga * a; ctx.fillStyle = rgba(o.color, 0.22); ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
			ctx.lineWidth = Math.max(1, base * p.k * 0.2 * (1 - 0.5 * q.u)); ctx.strokeStyle = o.color; ctx.stroke();
		});
		if (f.pos) {
			var p = V.mediaToFrame(r, f.pos.x, f.pos.y, s.w, s.h), rad2 = base * p.k * 1.35;
			if (o.hl) {
				ctx.globalAlpha = ga * f.a; var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad2);
				g.addColorStop(0, rgba(o.color, 0.5)); g.addColorStop(0.65, rgba(o.color, 0.32)); g.addColorStop(1, rgba(o.color, 0));
				ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, rad2, 0, Math.PI * 2); ctx.fill();
			}
			if (o.cursor) {
				var u = base * p.k / 9;
				ctx.globalAlpha = ga * f.a; ctx.beginPath(); ARROW.forEach(function (q, i) { var x = p.x + q[0] * u, y = p.y + q[1] * u; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath();
				ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 3 * u; ctx.shadowOffsetY = u;
				ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.shadowColor = "transparent"; ctx.lineWidth = Math.max(1, 1.1 * u); ctx.lineJoin = "round"; ctx.strokeStyle = "#111111"; ctx.stroke();
			}
		}
		ctx.restore(); ctx.globalAlpha = ga;
	}
	// a picture clip with the 3D parallax look: its depth cards seen by a camera moving over the clip's length (window.MESParallax,
	// /parallax/js/parallax-engine.js). Until the picture is prepared (AI depth, first time ~27-50 MB model) the flat picture shows.
	function pxSrc(c, s, t, opt) {
		var E = window.MESParallax, a = V.pxOf(c), m = VE.media(c.media); if (!a || !m || m.kind !== "image" || s.rot) return s;
		if (!E) { if (VE.loadPx) VE.loadPx(); return s; }
		var key = V.pxKey(m.id, a), pr = E.get(key);
		if (!pr) { VE.pxPrepare(c); return s; }
		var len = Math.max(1e-3, V.end(c) - c.start), u = (t - c.start) / len, cap = opt && opt.export ? 2048 : 1280, k = Math.min(1, cap / Math.max(s.w, s.h));
		try { return { img: E.frame(pr, a, u, s.w * k, s.h * k), w: s.w, h: s.h }; } catch (e) { return s; }
	}
	var pxNote = {};
	// prepare clip c's picture for its parallax look (once per picture + settings); the preview redraws when it is ready
	VE.pxPrepare = function (c, onProgress) {
		var E = window.MESParallax, a = V.pxOf(c), m = VE.media(c.media); if (!E || !a || !m || m.kind !== "image" || !m.bitmap) return Promise.resolve(null);
		var key = V.pxKey(m.id, a), st = E.status(key);
		if (st === "error" && !onProgress) return Promise.resolve(null);
		var job = E.prepare(key, m.bitmap, { mode: a.mode, n: a.n, ratio: a.ratio, depthKey: m.id }, function (pg) {
			var txt = pg && pg.status === "depth" ? "Working out the depth of " + m.name + "…" : pg && pg.file && pg.total ? "Downloading the AI depth model (only the first time)…" : null;
			if (txt && pxNote[key] !== txt) { pxNote[key] = txt; VE.emit("pxstatus", { key: key, text: txt }); }
			if (onProgress && pg && pg.total) onProgress(pg.loaded / pg.total);
		});
		if (st !== "busy") job.then(function () { delete pxNote[key]; VE.emit("pxstatus", { key: key, text: "" }); try { VE.preview.draw(); } catch (e) { /* not ready */ } },
			function (e) { VE.emit("pxstatus", { key: key, text: "", error: (e && e.message) || String(e) }); VE.emit("notice", "The 3D parallax look could not be made for " + m.name + ": " + ((e && e.message) || e)); });
		return job;
	};
	// before an export: every picture with the look prepared
	VE.pxAll = async function (onProgress) {
		var cl = VE.flat(VE.root).clips.filter(function (c) { return c.px && c.px.on; }); if (!cl.length) return;
		if (VE.loadPx) await VE.loadPx();
		for (var j = 0; j < cl.length; j++) { try { await VE.pxPrepare(cl[j], onProgress ? function (x) { onProgress((j + x) / cl.length); } : null); } catch (e) { /* the flat picture is used */ } }
	};
	// a clip with the ASCII look: its frame turned into letters on a canvas of the same size (window.MESAscii, loaded by the page)
	function asciiSrc(c, s, key) {
		var A = window.MESAscii, a = V.asciiOf(c); if (!A || !a) return s;
		var w = Math.max(2, Math.round(s.w)), h = Math.max(2, Math.round(s.h)), img = s.img;
		try {
			if (s.rot) { var tr = VE.tmpCanvas("arot", w, h); tr.ctx.setTransform(1, 0, 0, 1, 0, 0); tr.ctx.clearRect(0, 0, w, h); drawFrame(tr.ctx, s.img, s.rot, 0, 0, w, h); img = tr.canvas; }
			var t = VE.tmpCanvas("ascii:" + key, w, h); t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.globalAlpha = 1;
			A.render(img, t.ctx, V.asciiOpt(a, w, h));
			return { img: t.canvas, w: s.w, h: s.h };
		} catch (e) { return s; }
	}
	var tmps = {};
	VE.tmpCanvas = function (k, w, h) {
		var t = tmps[k]; if (!t) { var cv = document.createElement("canvas"); t = tmps[k] = { canvas: cv, ctx: cv.getContext("2d") }; }
		if (t.canvas.width !== w || t.canvas.height !== h) { t.canvas.width = w; t.canvas.height = h; }
		return t;
	};
	// a title: lines of text in a rounded box, centred at (x, y); returns its rectangle on the frame.
	// Long lines wrap at the box width (T.wrap x frame width x size); T.ls = letter spacing (em), T.lh = line height (x the text size)
	VE.textFont = function (T, px) { return (T.italic ? "italic " : "") + (T.bold ? "700 " : "400 ") + px + "px " + (T.font || "Arial, sans-serif"); };
	function setFont(ctx, T, px) { ctx.font = VE.textFont(T, px); if ("letterSpacing" in ctx) ctx.letterSpacing = ((T.ls || 0) * px).toFixed(2) + "px"; }
	function unsetFont(ctx) { if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; }
	function textBox(ctx, c, W, H, pos, str) {
		pos = pos || c;
		var T = c.text || V.TEXT_DEFAULT, sc = pos.scale || 1, px = Math.max(4, T.size * H * sc);
		setFont(ctx, T, px);
		var pad = px * 0.4, wrapW = T.wrap > 0 ? T.wrap * W * sc : 0, inner = wrapW ? Math.max(px, wrapW - pad * 2) : 0;
		var meas = function (l) { return ctx.measureText(l).width; }, lines = V.wrapText(meas, str != null ? str : T.s, inner);
		var wmax = 0; lines.forEach(function (l) { wmax = Math.max(wmax, meas(l)); });
		unsetFont(ctx);
		// T.boxH (a share of the frame height, 0 = fit the text) makes the box taller than the text; T.valign places the lines in it
		var lh = px * (T.lh > 0 ? T.lh : 1.22), bw = Math.max(wmax, px * 0.6) + pad * 2, th = lines.length * lh + pad * 1.2, bh = Math.max(th, T.boxH > 0 ? T.boxH * H * sc : 0);
		var ty = T.valign === "top" ? 0 : T.valign === "bottom" ? bh - th : (bh - th) / 2;
		return { px: px, lines: lines, lh: lh, pad: pad, wrapW: wrapW, dx: pos.x * W - bw / 2, dy: pos.y * H - bh / 2, dw: bw, dh: bh, th: th, ty: ty, T: T };
	}
	function drawText(ctx, c, W, H, pos, t) {
		var str = V.titleStr(c, t == null ? VE.t : t); if (str === "" && c.text && c.text.cap) return null;   // a word-by-word caption before its first word
		var b = textBox(ctx, c, W, H, pos, str), T = b.T, rot = pos && pos.rot;
		if (rot) { ctx.save(); ctx.translate(b.dx + b.dw / 2, b.dy + b.dh / 2); ctx.rotate(rot * Math.PI / 180); ctx.translate(-(b.dx + b.dw / 2), -(b.dy + b.dh / 2)); }
		if (T.bgOn) { ctx.save(); ctx.globalAlpha *= T.bgOp == null ? 0.55 : T.bgOp; ctx.fillStyle = T.bg || "#000"; roundRect(ctx, b.dx, b.dy, b.dw, b.dh, b.px * 0.25); ctx.fill(); ctx.restore(); }
		setFont(ctx, T, b.px); ctx.textBaseline = "middle"; ctx.textAlign = T.align || "center";
		// letter spacing adds space after the last letter too: shift so centred / right-aligned lines stay put
		var lsx = "letterSpacing" in ctx ? (T.ls || 0) * b.px : 0;
		var x = T.align === "left" ? b.dx + b.pad : T.align === "right" ? b.dx + b.dw - b.pad + lsx : b.dx + b.dw / 2 + lsx / 2;
		// captions: the word being spoken in its own colour (hl) or with a box behind it (box)
		var cap = T.cap, act = -1, wi = 0, mark = null;
		if (cap && cap.w && cap.w.length && (cap.style === "hl" || cap.style === "box")) {
			act = V.capActive(cap.w, (t == null ? VE.t : t) - c.start);
			var nw = 0; b.lines.forEach(function (l) { nw += l.split(/ +/).filter(Boolean).length; }); if (nw !== cap.w.length) act = -1;
		}
		function lineMark(l, x, y) {   // where the active word of this line sits, or null
			var ws = l.split(/ +/).filter(Boolean), at = act - wi; wi += ws.length;
			if (act < 0 || at < 0 || at >= ws.length) return null;
			var lw = ctx.measureText(l).width, x0 = T.align === "left" ? x : T.align === "right" ? x - lw : x - lw / 2, before = ws.slice(0, at).join(" ");
			return { x: x0 + (before ? ctx.measureText(before + " ").width : 0), w: ctx.measureText(ws[at]).width, y: y, word: ws[at] };
		}
		b.lines.forEach(function (l, k) {
			var y = b.dy + (b.ty || 0) + b.pad * 0.6 + b.lh * (k + 0.5);
			mark = lineMark(l, x, y);
			if (mark && cap.style === "box") { ctx.save(); ctx.fillStyle = cap.hl || "#facc15"; roundRect(ctx, mark.x - b.px * 0.12, y - b.px * 0.62, mark.w + b.px * 0.24, b.px * 1.22, b.px * 0.18); ctx.fill(); ctx.restore(); }
			if (T.shadow) { ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = b.px * 0.12; ctx.shadowOffsetY = b.px * 0.05; ctx.fillStyle = T.color; ctx.fillText(l, x, y); ctx.restore(); }
			if (T.outline > 0) { ctx.lineWidth = T.outline * b.px * 0.08; ctx.strokeStyle = T.ocolor || "#000"; ctx.lineJoin = "round"; ctx.strokeText(l, x, y); }
			ctx.fillStyle = T.color || "#fff"; ctx.fillText(l, x, y);
			if (mark) { ctx.save(); ctx.textAlign = "left"; ctx.fillStyle = cap.style === "box" ? V.capInk(cap.hl) : (cap.hl || "#facc15"); ctx.fillText(mark.word, mark.x, y); ctx.restore(); }
		});
		unsetFont(ctx);
		if (rot) ctx.restore();
		return b;
	}
	VE.editingTextId = null;
	/* ---------- shapes / annotations ---------- */
	VE.shapeBox = function (c, W, H, pos) {
		pos = pos || c;
		var S = c.shape || V.SHAPE_DEFAULT, sc = pos.scale || 1, lw = Math.max(1, S.lw * H * sc), bw, bh;
		if (S.k === "arrow" || S.k === "line") { bw = Math.max(8, S.w * W * sc); bh = Math.max(lw * (S.k === "arrow" ? 4.2 * (S.head || 1) : 1) + lw, 14); }
		else if (S.k === "badge") { bw = bh = Math.max(12, S.h * H * sc); }
		else { bw = Math.max(4, S.w * W * sc); bh = Math.max(4, S.h * H * sc); }
		return { dx: pos.x * W - bw / 2, dy: pos.y * H - bh / 2, dw: bw, dh: bh, lw: lw, S: S, px: lw };
	};
	function shapePath(ctx, S, b) {
		ctx.beginPath();
		if (S.k === "ellipse" || S.k === "badge" || ((S.k === "spotlight" || S.k === "pixelate" || S.k === "highlight") && S.oval)) ctx.ellipse(b.dx + b.dw / 2, b.dy + b.dh / 2, b.dw / 2, b.dh / 2, 0, 0, Math.PI * 2);
		else { var r = Math.min(b.dw, b.dh) / 2 * Math.max(0, Math.min(1, S.round || 0)); if (r > 0.5) roundRect(ctx, b.dx, b.dy, b.dw, b.dh, r); else ctx.rect(b.dx, b.dy, b.dw, b.dh); }
	}
	function arrowHead(ctx, x, y, dir, len, wid) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dir * len, y - wid / 2); ctx.lineTo(x - dir * len * 0.82, y); ctx.lineTo(x - dir * len, y + wid / 2); ctx.closePath(); ctx.fill(); }
	/* an animated background (window.MESShaders): drawn by the graphics chip at the size it is seen, then copied into its box. Until its little
	   program is ready the preview shows its colours and draws again; an export has everything ready first (VE.bgAll) and stops with a message
	   when the graphics chip cannot do it, so a film never has a wrong background */
	var bgWait = {};
	function drawBg(ctx, c, b, t, opt) {
		var A = window.MESShaders, look = c.shape.look, R = A && look && A.shared(), ex = !!(opt && opt.export), img = null;
		if (R && R.ok() && (ex || R.ready(look.id))) {
			var m = ctx.getTransform ? ctx.getTransform() : { a: 1, b: 0 }, k = ex ? 1 : Math.hypot(m.a, m.b), hv = A.get(look.id).heavy;
			var z = A.capSize(b.dw * k, b.dh * k, ex ? (hv ? 1920 : 3840) : (hv > 1 ? 800 : hv ? 1100 : 1400));
			img = R.draw(look, V.bgTime(c, t), z.w, z.h);
		} else if (R && R.ok() && !bgWait[look.id]) { bgWait[look.id] = 1; R.prepare(look.id).then(function () { delete bgWait[look.id]; try { VE.preview.draw(); } catch (e) { /* not ready */ } }); }
		if (img) { ctx.drawImage(img, b.dx, b.dy, b.dw, b.dh); return; }
		if (ex) throw new Error("The animated background \u201c" + V.shapeName(c) + "\u201d could not be drawn: this browser's graphics (WebGL 2) are off or stopped. Reload the page and try again, or delete that clip.");
		var g = ctx.createLinearGradient(b.dx, b.dy, b.dx + b.dw, b.dy + b.dh), cs = look && look.c || ["#111827", "#334155"];
		cs.forEach(function (q, i) { g.addColorStop(cs.length > 1 ? i / (cs.length - 1) : 0, q); }); ctx.fillStyle = g; ctx.fillRect(b.dx, b.dy, b.dw, b.dh);
	}
	// before an export: every animated background compiled
	VE.bgAll = async function () {
		var A = window.MESShaders, done = {}, cl = VE.flat(VE.root).clips.filter(V.isBg); if (!cl.length) return;
		if (!A) throw new Error("The animated backgrounds could not load: reload the page.");
		A.shared().onrestore = function () { try { VE.preview.draw(); } catch (e) { /* not ready */ } };
		for (var j = 0; j < cl.length; j++) { var id = cl[j].shape.look.id; if (!done[id]) { done[id] = 1; await A.shared().prepare(id); } }
	};
	function drawShape(ctx, c, W, H, pos, t, opt) {
		var b = VE.shapeBox(c, W, H, pos), S = b.S, rot = pos && pos.rot, cx = b.dx + b.dw / 2, cy = b.dy + b.dh / 2;
		ctx.save();
		if (S.k === "bg") { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } drawBg(ctx, c, b, t == null ? c.start : t, opt); ctx.restore(); return b; }
		if (S.k === "fx") {   // an effect clip: drawn by MESVfx inside its box, animated by the time since the clip started
			if (window.MESVfx) { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } ctx.translate(b.dx, b.dy); window.MESVfx.draw(ctx, S.fx, S.p, b.dw, b.dh, Math.max(0, (t || 0) - c.start + (c.in || 0)), S.seed || 1); }
			ctx.restore(); return b;
		}
		function turn() { if (rot) { ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 180); ctx.translate(-cx, -cy); } }
		if (S.k === "spotlight") {   // darken the whole frame except the shape
			ctx.beginPath(); ctx.rect(-W, -H, W * 3, H * 3); turn(); shapePath2();
			ctx.fillStyle = "rgba(0,0,0," + Math.max(0, Math.min(1, S.dark)) + ")"; ctx.fill("evenodd");
			if (S.lw > 0 && S.color) { ctx.beginPath(); shapePath2(); ctx.lineWidth = b.lw; ctx.strokeStyle = S.color; if (S.dash) ctx.setLineDash([b.lw * 3, b.lw * 2]); ctx.stroke(); }
			ctx.restore(); return b;
		}
		function shapePath2() { if (S.oval) ctx.ellipse(cx, cy, b.dw / 2, b.dh / 2, 0, 0, Math.PI * 2); else { var r = Math.min(b.dw, b.dh) / 2 * Math.max(0, Math.min(1, S.round || 0)); if (r > 0.5) { ctx.moveTo(b.dx + r, b.dy); ctx.arcTo(b.dx + b.dw, b.dy, b.dx + b.dw, b.dy + b.dh, r); ctx.arcTo(b.dx + b.dw, b.dy + b.dh, b.dx, b.dy + b.dh, r); ctx.arcTo(b.dx, b.dy + b.dh, b.dx, b.dy, r); ctx.arcTo(b.dx, b.dy, b.dx + b.dw, b.dy, r); ctx.closePath(); } else ctx.rect(b.dx, b.dy, b.dw, b.dh); } }
		if (S.k === "pixelate") {   // read back what is already drawn under the box (device pixels), shrink it, draw it back blocky
			try {
				var m = ctx.getTransform(), pts = [[b.dx, b.dy], [b.dx + b.dw, b.dy], [b.dx, b.dy + b.dh], [b.dx + b.dw, b.dy + b.dh]].map(function (q) { var p = rot ? V.rotPt(q[0], q[1], cx, cy, rot) : { x: q[0], y: q[1] }; return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }; });
				var cw = ctx.canvas.width, chh = ctx.canvas.height, x0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map(function (p) { return p.x; })))), y0 = Math.max(0, Math.floor(Math.min.apply(null, pts.map(function (p) { return p.y; }))));
				var x1 = Math.min(cw, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.x; })))), y1 = Math.min(chh, Math.ceil(Math.max.apply(null, pts.map(function (p) { return p.y; }))));
				var block = Math.max(2, S.px * H * Math.hypot(m.a, m.b)), ww = x1 - x0, hh = y1 - y0;
				if (ww > 1 && hh > 1) {
					var sw = Math.max(1, Math.round(ww / block)), sh = Math.max(1, Math.round(hh / block)), t = VE.tmpCanvas("pix", sw, sh);
					t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.imageSmoothingEnabled = true; t.ctx.clearRect(0, 0, sw, sh); t.ctx.drawImage(ctx.canvas, x0, y0, ww, hh, 0, 0, sw, sh);
					turn(); ctx.beginPath(); shapePath2(); ctx.clip();
					ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(t.canvas, 0, 0, sw, sh, x0, y0, ww, hh);
				}
			} catch (e) { /* the canvas could not be read */ }
			ctx.restore(); return b;
		}
		turn();
		if (S.shadow && S.k !== "highlight") { ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = b.lw * 1.6; ctx.shadowOffsetY = b.lw * 0.5; }
		ctx.strokeStyle = S.color || "#e11d48"; ctx.fillStyle = S.color || "#e11d48"; ctx.lineWidth = b.lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
		if (S.dash) ctx.setLineDash([b.lw * 3, b.lw * 2]);
		if (S.k === "arrow" || S.k === "line") {
			var hl = S.k === "arrow" ? b.lw * 4.2 * (S.head || 1) : 0, hw = hl * 0.95, xa = b.dx, xb = b.dx + b.dw, two = S.heads === "both";
			ctx.beginPath(); ctx.moveTo(xa + (two ? hl * 0.7 : 0), cy); ctx.lineTo(xb - hl * 0.7, cy); ctx.stroke(); ctx.setLineDash([]);
			if (hl) { arrowHead(ctx, xb, cy, 1, hl, hw); if (two) arrowHead(ctx, xa, cy, -1, hl, hw); }
		} else if (S.k === "highlight") {
			ctx.globalAlpha *= Math.max(0, Math.min(1, S.fillOp)); ctx.fillStyle = S.fill || "#fde047"; shapePath(ctx, S, b); ctx.fill();
		} else if (S.k === "badge") {
			ctx.fillStyle = S.fill || S.color; shapePath(ctx, S, b); ctx.fill(); ctx.shadowColor = "transparent";
			if (S.lw > 0) { ctx.lineWidth = Math.max(1, b.lw * 0.6); ctx.strokeStyle = S.ncolor || "#fff"; ctx.stroke(); }
			var txt = String(S.n == null ? "1" : S.n).slice(0, 4), fpx = b.dh * (txt.length > 2 ? 0.42 : txt.length > 1 ? 0.52 : 0.62);
			ctx.fillStyle = S.ncolor || "#fff"; ctx.font = "700 " + fpx + "px Arial, Helvetica, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(txt, cx, cy + fpx * 0.04);
		} else {
			if (S.fillOn) { ctx.save(); ctx.globalAlpha *= Math.max(0, Math.min(1, S.fillOp)); ctx.fillStyle = S.fill || S.color; shapePath(ctx, S, b); ctx.fill(); ctx.restore(); }
			if (S.lw > 0) { shapePath(ctx, S, b); ctx.stroke(); }
		}
		ctx.restore();
		return b;
	}
	/* ---------- fonts for titles: ones every computer has, plus Google Fonts (loaded when picked; the export waits for them) ---------- */
	VE.FONTS = [
		["Arial", "Arial, Helvetica, sans-serif", null, "Sans-serif"], ["Helvetica", "Helvetica, Arial, sans-serif", null, "Sans-serif"], ["Verdana", "Verdana, sans-serif", null, "Sans-serif"],
		["Tahoma", "Tahoma, Verdana, sans-serif", null, "Sans-serif"], ["Trebuchet", "'Trebuchet MS', sans-serif", null, "Sans-serif"], ["System", "system-ui, sans-serif", null, "Sans-serif"],
		["Roboto", "'Roboto', sans-serif", "Roboto", "Sans-serif"], ["Open Sans", "'Open Sans', sans-serif", "Open Sans", "Sans-serif"], ["Montserrat", "'Montserrat', sans-serif", "Montserrat", "Sans-serif"],
		["Lato", "'Lato', sans-serif", "Lato", "Sans-serif"], ["Poppins", "'Poppins', sans-serif", "Poppins", "Sans-serif"], ["Inter", "'Inter', sans-serif", "Inter", "Sans-serif"],
		["Nunito", "'Nunito', sans-serif", "Nunito", "Sans-serif"], ["Raleway", "'Raleway', sans-serif", "Raleway", "Sans-serif"], ["Source Sans 3", "'Source Sans 3', sans-serif", "Source Sans 3", "Sans-serif"],
		["Georgia", "Georgia, serif", null, "Serif"], ["Times", "'Times New Roman', Times, serif", null, "Serif"], ["Palatino", "Palatino, 'Palatino Linotype', 'Book Antiqua', serif", null, "Serif"],
		["Merriweather", "'Merriweather', serif", "Merriweather", "Serif"], ["Playfair Display", "'Playfair Display', serif", "Playfair Display", "Serif"], ["Lora", "'Lora', serif", "Lora", "Serif"], ["Roboto Slab", "'Roboto Slab', serif", "Roboto Slab", "Serif"],
		["Impact", "Impact, 'Arial Black', sans-serif", null, "Bold display"], ["Oswald", "'Oswald', sans-serif", "Oswald", "Bold display"], ["Bebas Neue", "'Bebas Neue', sans-serif", "Bebas Neue", "Bold display"],
		["Anton", "'Anton', sans-serif", "Anton", "Bold display"], ["Archivo Black", "'Archivo Black', sans-serif", "Archivo Black", "Bold display"], ["Bangers", "'Bangers', cursive", "Bangers", "Bold display"],
		["Comic Sans", "'Comic Sans MS', 'Comic Sans', cursive", null, "Handwriting"], ["Caveat", "'Caveat', cursive", "Caveat", "Handwriting"], ["Kalam", "'Kalam', cursive", "Kalam", "Handwriting"],
		["Permanent Marker", "'Permanent Marker', cursive", "Permanent Marker", "Handwriting"], ["Dancing Script", "'Dancing Script', cursive", "Dancing Script", "Handwriting"], ["Pacifico", "'Pacifico', cursive", "Pacifico", "Handwriting"], ["Lobster", "'Lobster', cursive", "Lobster", "Handwriting"],
		["Courier", "'Courier New', Courier, monospace", null, "Monospace"], ["Source Code Pro", "'Source Code Pro', monospace", "Source Code Pro", "Monospace"], ["JetBrains Mono", "'JetBrains Mono', monospace", "JetBrains Mono", "Monospace"]
	];
	VE.fontInfo = function (stack) { stack = String(stack || ""); for (var i = 0; i < VE.FONTS.length; i++) if (VE.FONTS[i][1] === stack) return VE.FONTS[i]; var g = /^'([^']+)'/.exec(stack); return [g ? g[1] : stack.split(",")[0].replace(/['"]/g, ""), stack, null, ""]; };
	var gLinked = {};
	function googleLink(fam) {
		if (gLinked[fam]) return; gLinked[fam] = true;
		var l = document.createElement("link"); l.rel = "stylesheet";
		l.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(fam).replace(/%20/g, "+") + ":ital,wght@0,400;0,700;1,400;1,700&display=swap";
		l.onerror = function () { l.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(fam).replace(/%20/g, "+") + "&display=swap"; l.onerror = null; };
		document.head.appendChild(l);
	}
	VE.linkFont = function (stack) { var f = VE.fontInfo(stack); if (f[2]) googleLink(f[2]); return f; };
	// load the faces a title uses (bold / italic as set); resolves when ready or after 5 s
	VE.ensureFont = function (T) {
		var f = VE.linkFont(T.font); if (!f[2] || !document.fonts || !document.fonts.load) return Promise.resolve();
		var spec = (T.italic ? "italic " : "") + (T.bold ? "700 " : "400 ") + "40px '" + f[2] + "'";
		return Promise.race([document.fonts.load(spec, (T.s || "Aa").slice(0, 200)).catch(function () {}), new Promise(function (r) { setTimeout(r, 5000); })]);
	};
	VE.ensureFonts = function () { return Promise.all(V.allClips(root).filter(function (c) { return c.type === "text" && c.text; }).map(function (c) { return VE.ensureFont(c.text); })); };
	if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { if (VE.preview && VE.preview.draw) VE.preview.draw(); if (VE.tl && VE.tl.render) { /* timeline text uses page fonts */ } });
   // the title being typed in the preview: drawn by the text box instead
	function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
	// rectangle of a clip on a W x H frame (for selecting / dragging in the preview)
	// pos = the animated position to use (default: the one at the playhead); the result carries .rot (degrees, about its centre)
	VE.rectOf = function (ctx, c, W, H, pos) {
		pos = pos || V.posAt(c, VE.t);
		var r;
		if (c.type === "text") r = textBox(ctx, c, W, H, pos, V.titleStr(c, VE.t));
		else if (c.type === "shape") r = VE.shapeBox(c, W, H, pos);
		else if (V.isGroup(c)) r = V.place(W, H, pos, W, H);
		else { var m = VE.media(c.media); if (!m || !m.w) return null; r = V.place(m.w, m.h, pos, W, H); }
		r.rot = pos.rot || 0; r.pos = pos;
		return r;
	};
	VE.mediaDur = function (c) { if (V.isGroup(c)) return Math.max(V.groupLen(c), c.out); if (V.isGfx(c)) return Infinity; var m = VE.media(c.media); return !m ? Infinity : m.kind === "image" ? Infinity : m.dur; };
	VE.hasSound = function (c) { if ((c.type !== "video" && c.type !== "audio") || c.noAudio) return false; var m = VE.media(c.media); return !!(m && m.hasAudio); };

	/* ---------- restore the last session ---------- */
	VE.restore = async function () {
		try {
			var pj = await VE.idbGet("kv", "project"), meta = await VE.idbGet("kv", "bin");
			if (!pj) return false;
			gpath = []; VE.root = V.normalize(JSON.parse(pj));
			VE.bin = (meta || []).map(function (x) { return Object.assign({}, x, { state: "working", status: "Opening..." }); });
			VE.hist = new V.History(200); VE.hist.push(JSON.stringify(root));
			VE.emit("scope"); VE.emit("change", "restore"); VE.emit("bin");
			for (var j = 0; j < VE.bin.length; j++) {
				var m = VE.bin[j], st = await VE.mediaStored(m.id), f = st && st.file; m.ref = st && st.ref || null;
				if (!f) { m.state = "missing"; m.status = "Missing: add " + (m.origName || m.name) + " again to relink it."; VE.emit("binItem", m); continue; }
				m.file = f instanceof File ? f : new File([f], m.name, { type: f.type });
				VE.prepare(m, false);
			}
			return true;
		} catch (e) { if (window.console) console.warn("[video editor] restore", e); return false; }
	};
	// a dropped file that matches a missing media item (same name + size) fills it in
	VE.relink = function (file) {
		var m = VE.bin.filter(function (x) { return x.state === "missing" && (x.name === file.name || x.origName === file.name); })[0];
		if (!m) return false;
		m.file = file; m.state = "working"; m.status = "Opening..."; m.size = file.size; if (m.origName === file.name) { m.converted = false; m.thumbTimes = null; }
		VE.prepare(m, true); return true;
	};
	// point every clip that uses media `from` at media `to` (a missing file replaced by one already in the bin)
	VE.repoint = function (from, to) {
		var n = 0;
		V.allClips(root).forEach(function (c) { if (c.media === from) { c.media = to; n++; } });
		var old = VE.media(from); if (old && old.state === "missing") { VE.bin = VE.bin.filter(function (x) { return x !== old; }); VE.idbDel("blobs", "m:" + from).catch(function () { }); }
		if (n) VE.commit("Connect media"); VE.emit("bin");
		return n;
	};
	VE.clearAll = async function () {
		VE.bin.forEach(function (m) { if (m.url) try { URL.revokeObjectURL(m.url); } catch (e) { /* ignore */ } });
		VE.bin = []; gpath = []; VE.root = V.newProject(); VE.sel = []; VE.t = 0; VE.hist = new V.History(200); VE.hist.push(JSON.stringify(root)); VE.cleanCache = {}; VE.levelCache = {}; envCache = {}; preCache = {};
		try { await tx("blobs", "readwrite", function (s) { s.clear(); }); await tx("kv", "readwrite", function (s) { s.clear(); }); } catch (e) { /* ignore */ }
		VE.emit("bin"); VE.emit("scope"); VE.emit("change", "new");
	};
})();
