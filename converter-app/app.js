/* MES Converter, the app itself: the list of files, what to make of them, the work, the results. What differs per device is in window.MESConvHost
 * (desktop: desktop-shell/apps/converter/page.js, phones: phone.js): where results go and how they are handed on. */
(function () {
	"use strict";
	var C = window.MESConvCore, $ = function (id) { return document.getElementById(id); }, KEY = "mes-converter", items = [], seq = 0, running = false, stopAll = false, tab = "", t0 = 0, extra = [];
	var S = load(), can = {}, phone = navigator.maxTouchPoints > 1 && !window.MESDesk, KINDS = [["picture", "Pictures"], ["video", "Videos"], ["sound", "Sound"], ["pdf", "PDFs"], ["archive", "Archives"], ["other", "Other files"]], ONE = { picture: "picture", video: "video", sound: "sound", pdf: "PDF", archive: "archive", other: "file" };
	function load() { var d = JSON.parse(JSON.stringify(C.DEF)); try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); Object.keys(d).forEach(function (k) { if (typeof d[k] === "object" && o[k]) Object.keys(d[k]).forEach(function (x) { if (typeof o[k][x] === typeof d[k][x]) d[k][x] = o[k][x]; }); }); } catch (e) { /* first start */ } d.zip = false; d.picture.kb = 0; d.video.mb = 0; return d; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private */ } }
	function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
	function many(n, w) { return n.toLocaleString("en-US") + " " + w + (n === 1 ? "" : "s"); }
	function toast(m, ms) { var t = $("cv-toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, ms || 4500); }

	/* ---------- results in the app's own storage (phones, and work files on computers) ---------- */
	function dir() { return navigator.storage.getDirectory(); }
	async function temp(name) {
		var root = await dir(), n = "out-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), h = await root.getFileHandle(n, { create: true }), w = await h.createWritable(), max = 0, x = { size: 0, name: name,
			write: async function (u, pos) { if (u.buffer && u.byteLength !== u.buffer.byteLength) u = u.slice(); await w.write({ type: "write", position: pos === undefined ? max : pos, data: u }); max = Math.max(max, (pos === undefined ? max : pos) + u.byteLength); x.size = max; },
			restart: async function () { await w.abort().catch(function () { }); w = await h.createWritable(); max = x.size = 0; },
			close: async function () { await w.close(); return { name: name, size: max, opfs: n, file: async function () { return new File([await h.getFile()], name, { type: C.mimeOf(name) }); }, remove: function () { return root.removeEntry(n).catch(function () { }); } }; },
			abort: async function () { await w.abort().catch(function () { }); await root.removeEntry(n).catch(function () { }); } }; return x;
	}
	async function sweep() { try { var root = await dir(), l = []; for await (var k of root.keys()) if (/^(out|in)-/.test(k)) l.push(k); for (var i = 0; i < l.length; i++) await root.removeEntry(l[i]).catch(function () { }); } catch (e) { /* nothing there */ } }
	var web = { device: "computer", out: temp, begin: function () { return Promise.resolve(true); }, one: [["save", "Download"]], many: [["save", "Download all"]], give: async function (l) { for (var i = 0; i < l.length; i++) { var a = el("a"); a.href = URL.createObjectURL(await l[i].file()); a.download = l[i].name; a.click(); } } };
	function H() { return window.MESConvHost || web; }

	/* ---------- adding files ---------- */
	function add(files) {
		var l = [].slice.call(files || []); if (!l.length) return; if (running && !items.length) return; l.forEach(function (f) { var it = { id: ++seq, file: f, name: f.name || "file", size: f.size, kind: "", ext: C.extOf(f.name), status: "look", prog: 0, outs: [], own: "" }; if (window.MESConvHost && MESConvHost.take && !MESConvHost.take(it)) return; items.push(it); });
		paint(); look(); [].forEach.call($("cv-list").children, function (e, i, a) { if (i === a.length - l.length) e.scrollIntoView({ block: "nearest" }); });
	}
	var looking = 0;
	function look() { var x; while (looking < (phone ? 1 : 3) && (x = items.find(function (y) { return y.status === "look" && !y.busy; }))) lookNow(x); }
	async function lookNow(it) { looking++; it.busy = true; try { await lookAt(it); } catch (e) { it.status = "err"; it.err = plain(e); } it.busy = false; looking--; if (items.indexOf(it) >= 0) { draw(it); if (items.every(function (y) { return y.kind; })) tabs(); sum(); } look(); }
	async function lookAt(it) {
		var f = it.file; if (!f.size) { it.kind = "other"; throw new Error("This file is empty."); }
		var head; try { head = new Uint8Array(await f.slice(0, 2097152).arrayBuffer()); } catch (e) { it.kind = "other"; throw new Error("This file can't be read. It may have been moved or is still in the cloud."); }
		var k = C.kindOf(it.name, head, f.type); it.kind = k.kind; it.ext = k.ext || it.ext; if (it.kind === "picture" && C.gifMoves(head)) it.kind = "video"; if (!tab || !items.some(function (x) { return x !== it && x.kind === tab && x.status !== "done"; })) tab = it.kind;   /* the choices follow the files that still wait */
		 it.info = {};
		try {
			if (it.kind === "picture") { var p = await picture(it); it.info = { w: p.w, h: p.h }; it.thumb = small(p.src, p.sw, p.sh, p.rot, 128); p.src.close && p.src.close(); }
			else if (it.kind === "video" || it.kind === "sound") { await media(); it.info = await MESMedia.probe({ blob: f, name: it.name, kind: it.kind }); if (it.kind === "video" && !it.info.video) it.kind = "sound"; if (it.info.video && it.kind === "video") it.thumb = await MESMedia.thumb({ blob: f, name: it.name }, it.info, 128).catch(function () { return null; }); }
			else if (it.kind === "pdf") { if (f.size < 300e6) { var d = await MESDocs.look(f, 128).catch(function (e) { if (/password/i.test(e && (e.name + e.message))) throw new Error("This PDF is locked with a password. Remove the password first."); return null; }); if (d) { it.info = { pages: d.n }; it.thumb = d.canvas; } } }
			else if (it.kind === "archive") { it.info.list = await MESDocs.open(f, it.name); if (it.info.list.some(function (x) { return x.locked; })) throw new Error("This archive is locked with a password. This app can't open locked ones."); }
		} catch (e) { if (it.kind === "sound" || it.kind === "video" || it.kind === "picture" || it.kind === "pdf" || it.kind === "archive") throw e; }
		if (it.thumb) { var c = it.thumb; it.thumb = c.toDataURL ? c.toDataURL("image/jpeg", 0.8) : null; } it.status = "wait";
	}
	function media() { return window.MESMedia ? Promise.resolve() : new Promise(function (r) { window.addEventListener("mes-media", function () { r(); }, { once: true }); }); }
	function small(src, sw, sh, rot, side) { var t = rot % 180 !== 0, w = t ? sh : sw, h = t ? sw : sh, k = Math.min(1, side / Math.max(w, h)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate(rot * Math.PI / 180); var a = t ? c.height : c.width, b = t ? c.width : c.height; g.drawImage(src, -a / 2, -b / 2, a, b); return c; }
	/* {src, sw, sh (as stored), rot, w, h (upright)}: the browser first, then our own reader */
	async function picture(it) {
		var f = it.file, x; if (it.ext !== "svg") try { x = await createImageBitmap(f, { imageOrientation: "from-image" }); return { src: x, sw: x.width, sh: x.height, rot: 0, w: x.width, h: x.height }; } catch (e) { /* not one the browser reads */ }
		if (/^(svg|heic|heif|hif|jp2|j2k|ico)$/.test(it.ext)) { var u = URL.createObjectURL(it.ext === "svg" ? new Blob([f], { type: "image/svg+xml" }) : f), im = new Image(); try { im.src = u; await im.decode(); var w = im.naturalWidth || 1024, h = im.naturalHeight || 1024; if (it.ext === "svg") { var k = Math.max(1, 2048 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k); } var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(im, 0, 0, w, h); x = await createImageBitmap(c); c.width = c.height = 1; return { src: x, sw: w, sh: h, rot: 0, w: w, h: h }; } catch (e) { if (it.ext === "svg") throw new Error("This SVG can't be read."); } finally { URL.revokeObjectURL(u); } }
		await media(); var s; try { s = await MESMedia.still(f, it.name); } catch (e) { throw new Error("This picture can't be read. It may be damaged or of a kind this app doesn't know."); } var t = s.rot % 180 !== 0; return { src: s.frame, sw: s.w, sh: s.h, rot: s.rot, w: t ? s.h : s.w, h: t ? s.w : s.h };
	}

	/* ---------- options of one file: the shared ones, or its own choice in the list ---------- */
	function optOf(it) { var o = Object.assign({}, S[it.kind]); if (it.own === "small") o.act = "shrink"; else if (it.own) { o.act = "convert"; o.to = it.own; } var r = {}; r[it.kind] = o; return r; }
	function planOf(it) { var p = C.plan(it.kind, it.ext, optOf(it)); return p; }
	function sig(it) { return JSON.stringify([it.own, optOf(it)[it.kind], S.zip, it.kind === "picture" && S.picture.one]); }
	function ready() { return items.filter(function (x) { return x.status === "wait" && (x.kind !== "other" || S.zip) && !(x.kind === "archive" && S.zip); }); }
	function todo() { var l = ready(); if (l.length) return l; return items.filter(function (x) { return (x.status === "done" || x.status === "same") && x.sig !== sig(x) && (x.kind !== "other" || S.zip); }); }
	function plain(e) { var m = String(e && e.message || e); if (/quota|no space|ENOSPC/i.test((e && e.name) + m)) return "There is not enough free space on this device."; if (/out of memory|allocation failed|Array buffer allocation/i.test(m)) return "This file needs more memory than there is."; if (/NotReadable|could not be read/i.test((e && e.name) + m)) return "The file can't be read any more. It may have been moved."; return m.replace(/^\w*Error: /, ""); }

	/* ---------- the work ---------- */
	var pool = [], idle = [];
	function worker() { if (idle.length) return Promise.resolve(idle.pop()); var w = new Worker("/pic-worker.js", { type: "module" }); pool.push(w); return new Promise(function (r, j) { w.onmessage = function () { r(w); }; w.onerror = function (e) { j(new Error("The picture part of the app could not start. " + (e.message || ""))); }; }); }
	async function pictureJob(it, o, ext, raw) {
		var p = await picture(it), side = o.side, lv = C.PIC[o.level], sm = o.act === "shrink"; if (sm && !side && !(o.kb > 0)) side = lv.side; var d = C.fit(p.w, p.h, side), c = C.cap(d.w, d.h, phone ? 60 : 250, ext === "webp" || ext === "avif" ? 16383 : 16384), exif = null;
		if (o.info !== "none" && /^(jpg|png|webp)$/.test(ext) && /^(jpe?g|jfif|png|webp|heic|heif|hif|avif)$/.test(it.ext)) { exif = C.fixExif(C.readExif(new Uint8Array(await it.file.slice(0, 4194304).arrayBuffer())), o.info === "noplace"); }
		var w = await worker(), m = { id: it.id, src: p.src, sw: p.sw, sh: p.sh, rot: p.rot, w: c.w, h: c.h, ext: ext, raw: raw, exif: exif, o: { q: sm ? lv.q : o.q, col: sm ? lv.col : 0, fine: sm, kb: sm ? o.kb : 0, bg: o.bg } }, gone = false;
		var r = await new Promise(function (a, b) { it.kill = function () { gone = true; w.terminate(); b(new DOMException("Stopped", "AbortError")); }; w.onmessage = function (e) { e.data.error ? b(new Error(e.data.error)) : a(e.data.r); }; w.onerror = function (e) { gone = true; w.terminate(); b(new Error(e.message || "This picture could not be made.")); }; try { w.postMessage(m, [p.src]); } catch (x) { var cv = new OffscreenCanvas(p.sw, p.sh); cv.getContext("2d").drawImage(p.src, 0, 0); p.src.close(); m.src = cv.transferToImageBitmap(); w.postMessage(m, [m.src]); } }).finally(function () { it.kill = null; if (!gone) idle.push(w); });
		if (c.cut && !r.note) r.note = "Too many pixels for this device: made " + r.w + " × " + r.h; return r;
	}
	async function pour(out, u) { for (var i = 0; i < u.length; i += 8388608) await out.write(u.subarray(i, i + 8388608), i); }
	async function one(it, used, hold) {
		var o = optOf(it)[it.kind], p = planOf(it), mk = hold ? temp : H().out, name = p.copy ? it.name : C.outName(it.name, p, used), out = null, ab = new AbortController(), note = "", prog = function (f, t) { it.prog = Math.max(0, Math.min(1, f)); if (t !== undefined) it.say = t; tick(it); }; it.stop = function () { ab.abort(); if (it.kill) it.kill(); };
		try {
			if (p.copy) { it.outs = [{ name: it.name, size: it.size, file: function () { return Promise.resolve(it.file); }, copy: true }]; return; }
			if (it.kind === "archive") return await unpack(it, ab, prog);
			var bytes = null;
			if (it.kind === "picture") { prog(0.15); var r = await pictureJob(it, o, p.ext, false); bytes = r.bytes; note = r.note; it.dim = [r.w, r.h]; }
			else if (it.kind === "pdf") { var d = await MESDocs.pdf({ blob: it.file, level: o.level, progress: prog, signal: ab.signal }); bytes = d.bytes; note = d.note; }
			if (ab.signal.aborted) throw new DOMException("Stopped", "AbortError");
			if (bytes) { if (p.small && bytes.length >= it.size && !(it.kind === "picture" && o.keepf !== "keep" && p.ext !== norm(it.ext))) return same(it); out = await mk(name); await pour(out, bytes); }
			else { out = await mk(name); var job = { file: { blob: it.file, name: it.name }, info: it.info, ext: p.ext, o: o, kind: it.kind, out: out, progress: prog, signal: ab.signal }; await MESMedia.make(job); note = job.note || ""; it.copied = job.copied; if (p.small && out.size >= it.size && !(o.mute && it.info.audio)) { await out.abort(); return same(it); } }
			var res = await out.close(); out = null; it.outs = [res]; it.note = note;
		} catch (e) { if (out) await out.abort().catch(function () { }); throw e; } finally { it.stop = null; }
	}
	function norm(e) { return e === "jpeg" || e === "jfif" ? "jpg" : e === "m4v" ? "mp4" : e; }
	function same(it) { it.same = true; it.outs = []; it.note = ""; }
	async function unpack(it, ab, prog) {
		var l = it.info.list.filter(function (x) { return x.can; }), sub = H().folder ? await H().folder(C.clean(C.baseOf(it.name).replace(/\.tar$/i, ""))) : "", used = {}, outs = [], total = l.reduce(function (a, x) { return a + Math.max(0, x.size); }, 0), seen = 0, bad = it.info.list.length - l.length; it.outs = outs;
		if (l.length > 20000) throw new Error("There are too many files in this archive (more than 20,000).");
		for (var i = 0; i < l.length; i++) {
			var parts = l[i].name.split("/"), leaf = parts.pop(), pre = parts.length ? parts.join("/") + "/" : "", nm = pre + C.unique(leaf, used[pre] = used[pre] || {}), out = await H().out(nm, sub), rd;
			try { rd = (await l[i].open()).getReader(); var r; while (!(r = await rd.read()).done) { if (ab.signal.aborted) throw new DOMException("Stopped", "AbortError"); await out.write(r.value, out.size); seen += r.value.length; prog(total ? seen / total : (i + 1) / l.length); } outs.push(await out.close()); }
			catch (e) { if (rd) rd.cancel().catch(function () { }); await out.abort().catch(function () { }); throw e; }
		}
		it.note = bad ? many(bad, "file") + " could not be unpacked" : ""; it.folder = sub;
	}
	async function run() {
		if (running) return; var l = todo(); if (!l.length) return; var go; try { go = await H().begin(l); } catch (e) { toast(plain(e)); return; } if (!go) return; l = todo(); if (!l.length) return;
		running = true; stopAll = false; t0 = Date.now(); var zip = S.zip, used = {}, lock = null; try { lock = navigator.wakeLock && !window.MESDesk ? await navigator.wakeLock.request("screen").catch(function () { }) : null; } catch (e) { /* fine */ } extra = [];
		if (H().names) { try { (await H().names()).forEach(function (n) { used[n.toLowerCase()] = 1; }); } catch (e) { /* asked again when written */ } }
		l.forEach(function (it) { drop(it); it.status = "queue"; it.prog = 0; it.say = ""; it.note = ""; it.err = ""; it.same = false; it.dim = null; it.copied = false; }); run.list = l; paint(); document.body.classList.add("is-working");
		var together = !zip && S.picture.one ? l.filter(function (x) { return x.kind === "picture" && planOf(x).ext === "pdf"; }) : []; if (together.length < 2) together = [];
		var pics = l.filter(function (x) { return x.kind === "picture" && together.indexOf(x) < 0; }), rest = l.filter(function (x) { return x.kind !== "picture"; }), lanes = phone ? 1 : Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1)), names = zip ? {} : used;
		async function lane(q) { while (q.length && !stopAll) await work(q.shift(), function (it) { return one(it, names, zip); }); }
		async function work(it, f) { it.status = "work"; it.sig = sig(it); draw(it); sum(); try { await f(it); it.status = it.same ? "same" : "done"; } catch (e) { if (e && e.name === "AbortError") { it.status = "wait"; it.sig = ""; } else { it.status = "err"; it.err = plain(e); window.console && console.warn(it.name, e); } } it.prog = it.status === "done" || it.status === "same" ? 1 : 0; draw(it); sum(); }
		var jobs = []; for (var i = 0; i < lanes; i++) jobs.push(lane(pics)); if (phone) await Promise.all(jobs); await Promise.all(jobs.concat(lane(rest)));
		if (together.length && !stopAll) await onePdf(together, used, work).catch(function (e) { if (!e || e.name !== "AbortError") toast(plain(e)); });
		if (zip && !stopAll) await oneZip(l, used).catch(function (e) { if (!e || e.name !== "AbortError") toast(plain(e)); });
		l.forEach(function (it) { if (it.status === "queue") it.status = "wait"; }); running = false; idle.splice(0).forEach(function (w) { w.terminate(); }); pool = []; document.body.classList.remove("is-working"); if (lock && lock.release) lock.release(); paint(); if (H().finished) H().finished(!stopAll);
	}
	async function onePdf(l, used, work) {
		var pages = []; for (var i = 0; i < l.length && !stopAll; i++) await work(l[i], async function (it) { it.stop = function () { if (it.kill) it.kill(); }; var o = optOf(it).picture, r; if (!o.side && Math.max(it.info.w, it.info.h) > 3500) { o = Object.assign({}, o, { side: 3500 }); } r = await pictureJob(it, o, "pdf", true); pages.push({ w: r.w, h: r.h, jpg: new Blob([r.bytes]) }); it.inOne = true; it.outs = []; it.stop = null; });
		if (stopAll || !pages.length) return; var out = await H().out(C.unique(C.clean(C.baseOf(l[0].name) + " and " + many(l.length - 1, "more") .replace("mores", "more") + ".pdf"), used)), b = new Blob(C.pdf(pages, true)); try { for (var p = 0; p < b.size; p += 8388608) await out.write(new Uint8Array(await b.slice(p, p + 8388608).arrayBuffer()), p); var r = await out.close(); r.label = "One PDF with " + many(pages.length, "page"); r.kind = "pdf"; extra.push(r); } catch (e) { await out.abort(); throw e; }
	}
	async function oneZip(l, used) {
		var files = [], names = {}; for (var i = 0; i < l.length; i++) { var it = l[i]; if (it.status === "same") files.push({ name: C.unique(C.clean(it.name), names), blob: it.file, time: it.file.lastModified }); else if (it.status === "done") for (var k = 0; k < it.outs.length; k++) files.push({ name: C.unique(it.outs[k].copy ? C.clean(it.outs[k].name) : it.outs[k].name, names), blob: await it.outs[k].file(), time: it.file.lastModified }); }
		if (!files.length) return; var out = await H().out(C.unique((files.length === 1 ? C.baseOf(files[0].name) : "Files " + new Date().toLocaleDateString("en-CA")) + ".zip", used)); run.say = "Making the ZIP"; run.part = 0; sum();
		try { await C.zipWrite(files, function (u, p) { return out.write(u, p); }, function (f) { run.part = f; tick(); }, function () { return stopAll; }); var r = await out.close(); r.label = "One ZIP with " + many(files.length, "file"); r.kind = "archive"; extra.push(r); l.forEach(function (it) { it.outs.forEach(function (o) { if (o.remove) o.remove(); }); if (it.status === "done" || it.status === "same") { it.zipSize = it.outs[0] ? it.outs[0].size : it.size; it.outs = []; it.inOne = true; } }); } catch (e) { await out.abort(); throw e; } finally { run.say = ""; }
	}
	function stop() { stopAll = true; items.forEach(function (it) { if (it.stop) it.stop(); }); }
	function drop(it) { it.outs.forEach(function (o) { if (o.remove && !o.path) o.remove(); }); it.outs = []; it.inOne = false; it.folder = null; }

	/* ---------- the list ---------- */
	function details(it) { var i = it.info || {}, a = []; if (i.w) a.push(i.w.toLocaleString("en-US") + " × " + i.h.toLocaleString("en-US")); if (i.video && it.kind === "video") a.push(i.video.w + " × " + i.video.h); if (i.dur) a.push(C.time(i.dur)); if (i.pages) a.push(many(i.pages, "page")); if (i.list) a.push(many(i.list.length, "file")); return a.join(" · "); }
	function button(a, t, c) { var b = el("button", "cv-b" + (c ? " " + c : ""), t); b.type = "button"; b.dataset.a = a; return b; }
	function draw(it) {
		var li = it.li; if (!li) { li = it.li = el("li", "cv-it"); li.dataset.id = it.id; } li.className = "cv-it is-" + it.status + " k-" + it.kind; li.textContent = "";
		var th = el("div", "cv-th", it.thumb ? "" : (it.ext || "?").toUpperCase().slice(0, 5)), m = el("div", "cv-m"), x = el("div", "cv-x"), rm = button("rm", "✕", "cv-rm"); if (it.thumb) th.style.backgroundImage = "url(" + it.thumb + ")"; rm.title = "Remove from the list"; rm.setAttribute("aria-label", "Remove " + it.name + " from the list"); li.append(th, el("div", "cv-n", it.name), m, x);
		var b = function (t) { return el("b", "", t); }, d = details(it), res = it.outs[0], kindWord = it.ext.toUpperCase();
		if (it.status === "look") m.textContent = "Looking at it…";
		else if (it.status === "wait") { m.append(b(C.bytes(it.size)), (kindWord ? " · " + kindWord : "") + (d ? " · " + d : "")); if (it.kind === "other") m.append(S.zip ? " · goes into the ZIP" : " · can't be converted, but can go into a ZIP"); if (!running && C.TO[it.kind]) x.append(choice(it)); if (it.kind === "archive" && !running) x.append(button("inside", it.open ? "Hide files" : "Show files"), button("addin", "Convert the files in it")); }
		else if (it.status === "queue") m.append(b(C.bytes(it.size)), " · waiting");
		else if (it.status === "work") { it.pt = el("span", "", ""); m.append(it.pt); var pg = el("i", "cv-pg"); li.append(pg); it.pg = pg; tick(it); }
		else if (it.status === "err") { var r = el("span", "r", it.err); m.append(r); if (it.info && it.kind && !running) x.append(button("again", "Try again")); }
		else if (it.status === "same") m.append(b(C.bytes(it.size)), " · already as small as it gets here. The original stays as it is.");
		else if (it.inOne && !it.outs.length) { m.append(b(C.bytes(it.size)), it.zipSize ? " → " : "", it.zipSize ? b(C.bytes(it.zipSize)) : "", " · in the " + (it.zipSize ? "ZIP" : "PDF")); }
		else if (it.kind === "archive") { m.append(b(many(it.outs.length, "file")), " unpacked" + (it.folder && it.folder.name ? " into “" + it.folder.name + "”" : "") + (it.note ? " · " + it.note : "")); acts(x, it); x.append(button("inside", it.open ? "Hide files" : "Show files")); }
		else if (res) { var ch = C.change(it.size, res.size), g = el("span", res.size < it.size ? "g" : "", ch); m.append(b(C.bytes(it.size)), " → ", b(C.bytes(res.size)), " ", g, " · " + C.extOf(res.name).toUpperCase() + (it.dim && it.info.w && it.dim[0] !== it.info.w ? " · " + it.dim[0] + " × " + it.dim[1] : "") + (it.copied ? " · picture copied without any loss" : "") + (it.note ? " · " + it.note : "")); acts(x, it); if (it.kind === "picture" && C.extOf(res.name) !== "pdf") x.prepend(button("cmp", "Compare")); else if (/^(mp4|mov|webm|mkv|mp3|m4a|wav|flac|ogg|gif)$/.test(C.extOf(res.name))) x.prepend(button("play", /gif/.test(C.extOf(res.name)) ? "Look" : "Play")); }
		if (!running) x.append(rm); else if (it.status === "work") { rm.title = "Stop this one"; rm.dataset.a = "halt"; rm.setAttribute("aria-label", "Stop " + it.name); x.append(rm); } if (it.open && it.info && it.info.list) li.append(inside(it));
	}
	function acts(x, o) { H().one.forEach(function (a) { x.append(button("give:" + a[0], a[1])); }); }
	function choice(it) {
		var s = el("select", "cv-b"), p = C.plan(it.kind, it.ext, S), names = {}; C.TO[it.kind].forEach(function (t) { names[t[0]] = t[1]; }); s.setAttribute("aria-label", "What to make of " + it.name); var o = function (v, t) { var e = el("option", "", t); e.value = v; if (it.own === v) e.selected = true; s.append(e); };
		o("", "→ " + (p.small ? "Smaller " + (names[p.ext] || p.ext.toUpperCase()) : names[p.ext])); C.TO[it.kind].forEach(function (t) { if (able(it.kind, t[0], it) && (p.small || t[0] !== p.ext || it.own === t[0])) o(t[0], "→ " + t[1]); }); o("small", "→ Smaller"); s.onchange = function () { it.own = s.value; draw(it); sum(); }; return s;
	}
	function able(kind, ext, it) { if (kind === "picture") return true; if (it && it.info && !it.info.audio && C.SOUNDS.test(ext)) return false; return !window.MESMedia || can[ext] !== false; }
	function inside(it) { var d = el("div", "cv-sub"), l = it.status === "done" ? it.outs : it.info.list; l.slice(0, 500).forEach(function (x, i) { var r = el("div"); r.append(el("i", "", x.name), el("span", "", x.size >= 0 ? C.bytes(x.size) : "")); if (it.status === "done") H().one.slice(0, 1).forEach(function (a) { var b = button("sub:" + a[0] + ":" + i, a[1], "cv-q"); r.append(b); }); d.append(r); }); if (l.length > 500) d.append(el("div", "", "and " + many(l.length - 500, "more file") + "…")); return d; }
	function tick(it) { if (it && it.pt && it.status === "work") { it.pt.textContent = (it.say || (planOf(it).unpack ? "Unpacking" : planOf(it).small ? "Making it smaller" : "Converting")) + "… " + Math.round(it.prog * 100) + " %"; it.pg.style.width = it.prog * 100 + "%"; } var n = Date.now(); if (n - (tick.t || 0) > 250) { tick.t = n; sum(); } }
	function paint() {
		var on = items.length > 0; $("cv-start").hidden = on; $("cv-work").hidden = $("cv-foot").hidden = !on; $("cv-opt").hidden = !on; $("cv").classList.toggle("no-files", !on); if (!on) $("cv").classList.remove("opt-open"); $("cv-count").textContent = on ? many(items.length, "file") + " · " + C.bytes(items.reduce(function (a, x) { return a + x.size; }, 0)) : "";
		var l = $("cv-list"); l.textContent = ""; extra.forEach(function (r, i) { var li = el("li", "cv-it is-done"), x = el("div", "cv-x"), m = el("div", "cv-m"); m.append(el("b", "", C.bytes(r.size)), " · " + r.label); H().one.forEach(function (a) { x.append(button("xtra:" + a[0] + ":" + i, a[1])); }); li.append(el("div", "cv-th", C.extOf(r.name).toUpperCase()), el("div", "cv-n", r.name), m, x); l.append(li); }); items.forEach(function (it) { draw(it); l.append(it.li); }); tabs(); sum(); [].forEach.call(document.querySelectorAll('.cv-top [data-do]'), function (b) { b.disabled = running; });
	}
	/* the line at the bottom */
	function results() { return extra.concat.apply(extra, items.map(function (x) { return x.outs.filter(function (o) { return !o.copy; }); })); }
	function sum() {
		var s = $("cv-sum"), a = $("cv-acts"), l = todo(), fin = items.filter(function (x) { return x.status === "done" || x.status === "same"; }), res = results(), key, big, sub = "", btn = [];
		if (running) {
			var q = run.list || [], f = q.reduce(function (n, x) { return n + (x.status === "err" ? 1 : x.prog || 0); }, 0) / Math.max(1, q.length); if (run.say) f = run.part || 0; var sec = (Date.now() - t0) / 1000, left = f > 0.03 && sec > 4 && !run.say ? sec / f - sec : 0; big = (run.say || "Working") + ": " + Math.round(f * 100) + " %"; sub = left > 1 ? "About " + (left > 90 ? many(Math.round(left / 60), "minute") : Math.max(5, Math.round(left / 5) * 5) + " seconds") + " left" + (phone ? ". Keep the app open." : "") : phone ? "Keep the app open." : ""; btn = [["stop", stopAll ? "Stopping…" : "Stop"]]; if (H().progress) H().progress(f);
		} else if (items.some(function (x) { return x.status === "look"; })) { big = "Looking at the files…"; btn = [["opt", "Options"]]; }
		else if (l.length) { var sm = l.filter(function (x) { return planOf(x).small; }).length, un = l.filter(function (x) { return planOf(x).unpack; }).length, again = l[0].status !== "wait", cp = l.filter(function (x) { return planOf(x).copy; }).length; big = many(l.length, "file") + (again ? " with new settings" : " ready"); sub = S.zip ? "The results go into one ZIP." : ""; btn = [["opt", "Options"], ["go", (cp === l.length ? "Make a ZIP of " : sm === l.length ? "Shrink " : un === l.length ? "Unpack " : un || sm ? "Start with " : "Convert ") + (sm && sm === l.length || true ? many(l.length, "file") : "") + (again ? " again" : ""), 1]]; }
		else if (fin.length && (res.length || fin.length)) { var had = fin.filter(function (x) { return x.kind !== "archive" && !x.outs.some(function (o) { return o.copy; }); }), b0 = had.reduce(function (n, x) { return n + x.size; }, 0), pdfs = extra.length ? extra.reduce(function (n, x) { return n + x.size; }, 0) : had.reduce(function (n, x) { return n + (x.outs[0] ? x.outs[0].size : x.size); }, 0); big = many(fin.length, "file") + " done"; sub = b0 ? C.bytes(b0) + " → " + C.bytes(pdfs) + " " : ""; key = b0 ? C.change(b0, pdfs) : ""; btn = [["opt", "Options"]].concat(res.length ? H().many.map(function (x, i) { return ["all:" + x[0], x[1], i === 0]; }) : [], [["clear", "Start over"]]); }
		else { big = many(items.length, "file"); sub = items.every(function (x) { return x.kind === "other" || x.status === "err"; }) ? "Turn on “One ZIP” to pack them." : ""; btn = [["opt", "Options"]]; }
		s.textContent = ""; s.append(el("b", "", big)); var sp = el("span", "", sub); if (key) sp.append(el("span", pdfs < b0 ? "g" : "", key)); s.append(sp); var k2 = JSON.stringify(btn); if (a.dataset.k !== k2) { a.dataset.k = k2; a.textContent = ""; btn.forEach(function (b) { var e = el("button", "cv-b" + (b[2] ? " cv-p" : ""), b[1]); e.type = "button"; e.dataset.do = b[0]; if (b[0] === "opt") e.classList.add("cv-optb"); if (b[0] === "stop") e.disabled = stopAll; a.append(e); }); } if (!running && H().progress) H().progress(-1); if (H().changed) H().changed();
	}

	/* ---------- the options ---------- */
	function seg(label, list, cur, set) { var d = el("div", "cv-seg"); d.setAttribute("role", "group"); d.setAttribute("aria-label", label); list.forEach(function (x) { var b = el("button", "", x[1]); b.type = "button"; b.setAttribute("aria-pressed", cur === x[0]); b.onclick = function () { set(x[0]); changed(); }; d.append(b); }); return d; }
	function field(t) { var f = el("div", "cv-f"); f.append(el("b", "", t)); [].slice.call(arguments, 1).forEach(function (x) { if (x) f.append(x); }); return f; }
	var rowN = 0;
	function row(t, e) { var r = el("div", "cv-row"), l = el("label", "", t); e.id = "cv-r" + ++rowN; l.htmlFor = e.id; r.append(l, e); return r; }
	function sel(list, cur, set) { var s = el("select"); list.forEach(function (x) { var o = el("option", "", x[1]); o.value = x[0]; if (String(x[0]) === String(cur)) o.selected = true; s.append(o); }); s.onchange = function () { set(typeof cur === "number" ? +s.value : s.value); changed(); }; return s; }
	function check(cur, set) { var c = el("input"); c.type = "checkbox"; c.checked = !!cur; c.onchange = function () { set(c.checked); changed(); }; return c; }
	function number(cur, set, unit) { var i = el("input"); i.type = "number"; i.min = 0; i.inputMode = "decimal"; i.placeholder = "any"; i.value = cur || ""; i.setAttribute("aria-description", unit); i.oninput = function () { set(Math.max(0, +i.value || 0)); save(); redraw(); }; return i; }
	function levels(list, cur, set) { var d = el("div", "cv-lv"); d.setAttribute("role", "group"); list.forEach(function (x) { var b = el("button"); b.type = "button"; b.setAttribute("aria-pressed", cur === x[0]); b.append(el("b", "", x[1]), el("small", "", x[2])); b.onclick = function () { set(x[0]); changed(); }; d.append(b); }); return d; }
	function targets(kind, o) { var d = el("div", "cv-to"); d.setAttribute("role", "group"); d.setAttribute("aria-label", "Change into"); C.TO[kind].forEach(function (t) { var b = el("button"), ok = able(kind, t[0]); b.type = "button"; b.setAttribute("aria-pressed", o.to === t[0]); b.disabled = !ok; b.append(el("b", "", t[1]), el("small", "", ok ? t[2] : "Not on this device")); b.onclick = function () { o.to = t[0]; changed(); }; d.append(b); }); return d; }
	function more() { var d = el("details"), s = el("summary", "", "More options"); d.open = !!more.open; d.append(s); d.ontoggle = function () { more.open = d.open; }; [].slice.call(arguments).forEach(function (x) { if (x) d.append(x); }); return d; }
	var SIDE = [[0, "As it is"], [4096, "4096 px"], [2560, "2560 px"], [1920, "1920 px"], [1280, "1280 px"], [800, "800 px"], [400, "400 px"]], HEIGHT = [[0, "As it is"], [2160, "4K"], [1080, "1080p"], [720, "720p"], [480, "480p"], [360, "360p"]], FPS = [[0, "As it is"], [30, "30"], [25, "25"], [15, "15"]];
	function qualityBox(o) { var r = el("input"), v = el("b", "", o.q + " %"), h = el("div", "cv-row"); h.append(el("span", "", "Quality"), v); r.type = "range"; r.min = 30; r.max = 100; r.value = o.q; r.setAttribute("aria-label", "Quality"); r.oninput = function () { o.q = +r.value; v.textContent = o.q + " %"; }; r.onchange = changed; var f = el("div", "cv-f"); f.append(h, r); return f; }
	function options() {
		var b = $("cv-obody"), o = S[tab], add = function () { [].slice.call(arguments).forEach(function (x) { if (x) b.append(x); }); }, set = function (k) { return function (v) { o[k] = v; }; }, top = b.scrollTop; b.textContent = ""; if (!o) return;
		var how = seg("What to do", [["convert", "Change the format"], ["shrink", "Make smaller"]], o.act, set("act")), shrink = o.act === "shrink";
		if (tab === "picture") {
			var info = row("Photo details", sel([["noplace", "Keep, without the place"], ["all", "Keep all"], ["none", "Remove all"]], o.info, set("info")));
			if (!shrink) { add(how, targets(tab, o)); if (/^(jpg|webp|avif|pdf)$/.test(o.to)) add(qualityBox(o)); if (o.to === "pdf") add(row("All pictures in one PDF", check(o.one, set("one")))); add(more(row("Longest side at most", sel(SIDE, o.side, set("side"))), /^(jpg|png|webp)$/.test(o.to) ? info : null, /^(jpg|bmp|pdf)$/.test(o.to) ? row("Colour behind see-through parts", (function () { var c = el("input"); c.type = "color"; c.value = o.bg; c.onchange = function () { o.bg = c.value; changed(); }; return c; })()) : null)); }
			else add(how, levels([["light", "A little smaller", "Looks the same"], ["balanced", "Much smaller", "Hardly any difference"], ["strong", "As small as possible", "For messages: at most 2000 px"]], o.level, set("level")), row("At most … KB each", number(o.kb, set("kb"), "kilobytes")), more(row("Make them", sel([["keep", "The same kind"], ["jpg", "JPG"], ["webp", "WebP"], ["avif", "AVIF"]], o.keepf, set("keepf"))), row("Longest side at most", sel(SIDE, o.side, set("side"))), info));
		} else if (tab === "video") {
			if (!shrink) { add(how, targets(tab, o)); if (o.to === "gif") add(row("Width", sel([[320, "320 px"], [480, "480 px"], [640, "640 px"], [800, "800 px"]], o.gifw, set("gifw"))), row("Pictures a second", sel([[8, "8"], [12, "12"], [15, "15"], [24, "24"]], o.giffps, set("giffps"))), el("p", "cv-note", "A GIF is much larger than a video of the same length. A few seconds are best.")); else if (/^(mp3|m4a)$/.test(o.to)) add(row("Sound quality", sel([[128, "128 kbit/s"], [192, "192 kbit/s"], [256, "256 kbit/s"], [320, "320 kbit/s"]], o.kbps, set("kbps")))); else if (o.to !== "wav") add(field("Quality", seg("Quality", [["best", "Best"], ["high", "High"], ["normal", "Normal"]], o.quality, set("quality"))), el("p", "cv-note", "When only the kind of file changes, picture and sound are copied without any loss."), more(row("Size", sel(HEIGHT, o.height, set("height"))), row("Pictures a second at most", sel(FPS, o.fps, set("fps"))), o.to !== "webm" ? row("Picture format", sel([["avc", "H.264, plays everywhere"]].concat(can.hevc ? [["hevc", "HEVC, smaller"]] : []), can[o.codec] ? o.codec : "avc", set("codec"))) : null, row("Without sound", check(o.mute, set("mute"))))); }
			else add(how, levels([["light", "A little smaller", "Looks the same"], ["balanced", "Much smaller", "At most 1080p, good for sending"], ["strong", "As small as possible", "At most 720p"]], o.level, set("level")), row("At most … MB each", number(o.mb, set("mb"), "megabytes")), more(row("Size", sel([[0, "As the level says"]].concat(HEIGHT.slice(1)), o.height, set("height"))), row("Pictures a second at most", sel(FPS, o.fps, set("fps"))), row("Without sound", check(o.mute, set("mute")))));
		} else if (tab === "sound") {
			if (!shrink) { add(how, targets(tab, o)); if (/^(mp3|m4a|ogg)$/.test(o.to)) add(row("Quality", sel([[96, "96 kbit/s"], [128, "128 kbit/s"], [192, "192 kbit/s"], [256, "256 kbit/s"], [320, "320 kbit/s"]], o.kbps, set("kbps"))), row("One channel (mono)", check(o.mono, set("mono")))); }
			else add(how, levels([["light", "A little smaller", "Music still sounds full: 128 kbit/s"], ["balanced", "Much smaller", "Good for most things: 96 kbit/s"], ["strong", "As small as possible", "For speech: mono, 56 kbit/s"]], o.level, set("level")));
		} else if (tab === "pdf") add(levels([["light", "Tidy up only", "Nothing changes in how it looks"], ["balanced", "Smaller", "Photos and scans up to 2000 px, text stays text"], ["strong", "Much smaller", "Photos and scans up to 1400 px, text stays text"], ["extreme", "Pages as pictures", "For stubborn files. Text can't be selected any more"]], o.level, set("level")), el("p", "cv-note", "To edit, split or join PDFs there is MES PDF."));
		else if (tab === "archive") add(el("p", "", "ZIP, 7z, RAR, TAR, GZ, ISO, CAB and others are unpacked" + (window.MESDesk ? " into a folder of their own." : ".")), el("p", "cv-note", "“Convert the files in it” puts the pictures, videos and other files of an archive into the list, to change them too. Archives locked with a password can't be opened."));
		else add(el("p", "", "These files can't be converted, but they can go into a ZIP together with the others."));
		var z = el("div", "cv-f"); z.append(row("Put all results into one ZIP", check(S.zip, function (v) { S.zip = v; }))); add(z); if (H().where) add(H().where()); var m = el("div", "cv-more"), tools = { picture: [["https://mes.fm/image-converter", "Image Converter on mes.fm"], ["https://mes.fm/upscale", "MES Upscale: bigger and sharper pictures"], ["https://mes.fm/photo", "MES Photo Editor"]], video: [["https://mes.fm/convert-video", "Video Converter on mes.fm"], ["https://mes.fm/compress-video", "Video Compressor on mes.fm"], ["https://mes.fm/video", "MES Video Editor: cut and join"]], sound: [["https://mes.fm/audio", "MES Audio Editor: cut and clean up"]], pdf: [["https://mes.fm/compress", "File Compressor on mes.fm"], ["https://mes.fm/pdf", "MES PDF: edit, split, join, sign"]], archive: [], other: [] }[tab]; tools.concat([["https://mes.fm/all", "More MES apps"]]).forEach(function (l) { var a = el("a", "", l[1]); a.href = l[0]; a.target = "_blank"; a.rel = "noopener"; m.append(a); }); add(m); b.scrollTop = top;
	}
	function tabs() { var t = $("cv-tabs"), have = KINDS.filter(function (k) { return items.some(function (x) { return x.kind === k[0]; }); }); if (have.length && !have.some(function (k) { return k[0] === tab; })) tab = have[0][0]; t.textContent = ""; t.hidden = have.length < 2 && tab !== "other"; have.forEach(function (k) { var b = el("button", "", k[1]); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", tab === k[0]); b.onclick = function () { tab = k[0]; tabs(); }; t.append(b); }); options(); }
	function redraw() { items.forEach(function (it) { if (it.status === "wait" || it.status === "err") draw(it); }); sum(); }
	function changed() { save(); options(); redraw(); }

	/* ---------- windows over the app ---------- */
	function dialog(title, node) { $("cv-dt").textContent = title; var b = $("cv-db"); b.textContent = ""; b.append(node); $("cv-dlg").hidden = false; dialog.from = document.activeElement; $("cv-dlg").querySelector("[data-do]").focus(); }
	function closeDialog() { if ($("cv-dlg").hidden) return false; $("cv-dlg").hidden = true; $("cv-db").textContent = ""; if (dialog.url) { URL.revokeObjectURL(dialog.url); dialog.url = ""; } if (dialog.from && dialog.from.isConnected) dialog.from.focus(); return true; }
	async function compare(it) {
		var f = await it.outs[0].file(), a = await picture(it), b = await picture({ file: f, name: it.outs[0].name, ext: C.extOf(it.outs[0].name) }), mw = Math.min(1160, innerWidth - 60), mh = innerHeight - 170, k = Math.min(mw / a.w, mh / a.h, 1), w = Math.max(40, Math.round(a.w * k)), h = Math.max(40, Math.round(a.h * k)), r = Math.min(2, window.devicePixelRatio || 1), box = el("div", "cv-cmp"), wrap = el("div"), bar = el("i");
		[a, b].forEach(function (p) { var c = small2(p, Math.round(w * r), Math.round(h * r)); box.append(c); p.src.close && p.src.close(); }); box.append(bar); box.style.width = w + "px"; box.style.height = h + "px"; box.tabIndex = 0; box.setAttribute("role", "slider"); box.setAttribute("aria-label", "Before and after"); var at = 50, put = function (v) { at = Math.max(0, Math.min(100, v)); bar.style.left = at + "%"; box.children[1].style.clipPath = "inset(0 0 0 " + at + "%)"; box.setAttribute("aria-valuenow", Math.round(at)); }; put(50);
		var mv = function (e) { var q = box.getBoundingClientRect(); put((e.clientX - q.left) / q.width * 100); }; box.onpointerdown = function (e) { box.setPointerCapture(e.pointerId); mv(e); box.onpointermove = mv; }; box.onpointerup = box.onpointercancel = function () { box.onpointermove = null; }; box.onkeydown = function (e) { if (e.key === "ArrowLeft") put(at - 5); else if (e.key === "ArrowRight") put(at + 5); }; var t = el("div", "cv-cmpt"); t.append(el("span", "", "Before: " + C.bytes(it.size) + ", " + a.w + " × " + a.h), el("span", "", "After: " + C.bytes(f.size) + ", " + b.w + " × " + b.h)); wrap.append(box, t); dialog(it.name, wrap);
	}
	function small2(p, w, h) { var c = small(p.src, p.sw, p.sh, p.rot, 1e9); if (c.width <= w) return c; var d = document.createElement("canvas"); d.width = w; d.height = h; var g = d.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, w, h); return d; }
	async function play(it) { var f = await it.outs[0].file(), e = C.extOf(f.name), v = el(e === "gif" ? "img" : C.SOUNDS.test(e) ? "audio" : "video"); dialog.url = URL.createObjectURL(f); v.src = dialog.url; if (e === "gif") { v.style.maxWidth = "100%"; } else { v.controls = true; v.playsInline = true; v.autoplay = true; v.onerror = function () { closeDialog(); toast("This device has no player for ." + e + " files. The file itself is fine."); }; } dialog(f.name, v); }
	async function licences() { var p = el("pre"); p.textContent = await (await fetch("/licenses/index.txt")).text(); dialog("Licences", p); }
	async function addInside(it) { var l = it.info.list.filter(function (x) { return x.can; }).slice(0, 500), got = []; toast("Taking the files out…", 60000); try { for (var i = 0; i < l.length; i++) { var o = await temp(l[i].name.split("/").pop()), rd = (await l[i].open()).getReader(), r; while (!(r = await rd.read()).done) await o.write(r.value, o.size); got.push(await (await o.close()).file()); } items.splice(items.indexOf(it), 1); $("cv-toast").hidden = true; add(got); } catch (e) { toast(plain(e)); } }

	/* ---------- presses ---------- */
	async function give(list, how) { try { await H().give(list, how); } catch (e) { if (e && e.name !== "AbortError") toast(plain(e)); } }
	function clear() { if (running) return; items.forEach(drop); extra.forEach(function (o) { if (o.remove && !o.path) o.remove(); }); items = []; extra = []; tab = ""; paint(); }
	var DO = {
		pick: function () { $("cv-file").click(); }, clear: clear, go: function () { $("cv").classList.remove("opt-open"); run(); }, stop: function () { stop(); sum(); }, opt: function () { $("cv").classList.add("opt-open"); }, optclose: function () { $("cv").classList.remove("opt-open"); }, dlgclose: closeDialog, licences: licences
	};
	document.addEventListener("click", function (e) {
		var b = e.target.closest && e.target.closest("[data-do],[data-a]"); if (!b || b.disabled) { if (e.target.id === "cv-dlg") closeDialog(); return; } if (b.dataset.do) { var d = b.dataset.do; if (/^all:/.test(d)) return void give(results(), d.slice(4)); return void (DO[d] && DO[d](b)); }
		var a = b.dataset.a, li = b.closest("li"), it = items.find(function (x) { return li && String(x.id) === li.dataset.id; }), p = a.split(":"); if (p[0] === "xtra") return void give([extra[+p[2]]], p[1]); if (!it) return;
		if (a === "rm") { drop(it); items.splice(items.indexOf(it), 1); paint(); } else if (a === "halt") { if (it.stop) it.stop(); } else if (a === "again") { it.status = it.info && (it.info.w || it.info.dur || it.info.list || it.info.pages) ? "wait" : "look"; draw(it); sum(); look(); } else if (a === "inside") { it.open = !it.open; draw(it); } else if (a === "addin") addInside(it); else if (a === "cmp") compare(it).catch(function (x) { toast(plain(x)); }); else if (a === "play") play(it).catch(function (x) { toast(plain(x)); }); else if (p[0] === "give") give(it.outs, p[1]); else if (p[0] === "sub") give([it.outs[+p[2]]], p[1]);
	});
	$("cv-file").addEventListener("change", function () { add(this.files); if (!window.MESDesk) this.value = ""; });
	/* folders may be dropped too: every file in them */
	function dropped(dt) {
		var l = [].map.call(dt.items || [], function (x) { return x.webkitGetAsEntry && x.webkitGetAsEntry(); }).filter(Boolean), plainFiles = [].slice.call(dt.files); if (!l.some(function (x) { return x.isDirectory; })) return add(plainFiles); var got = [];
		async function walk(d) { if (d.isFile) { if (!/^\./.test(d.name)) got.push(await new Promise(function (a, b) { d.file(a, b); })); return; } var r = d.createReader(), part; do { part = await new Promise(function (a, b) { r.readEntries(a, b); }); for (var i = 0; i < part.length && got.length < 3000; i++) await walk(part[i]); } while (part.length && got.length < 3000); }
		(async function () { for (var i = 0; i < l.length; i++) await walk(l[i]); add(got); })().catch(function (e) { toast(plain(e)); });
	}
	var depth = 0; ["dragenter", "dragover", "dragleave", "drop"].forEach(function (t) { document.addEventListener(t, function (e) { if (!e.dataTransfer || [].indexOf.call(e.dataTransfer.types || [], "Files") < 0) return; e.preventDefault(); if (t === "dragenter") depth++; if (t === "dragleave") depth--; if (t === "drop") { depth = 0; dropped(e.dataTransfer); } $("cv").classList.toggle("is-over", depth > 0); }); });
	document.addEventListener("paste", function (e) { var f = e.clipboardData && e.clipboardData.files; if (f && f.length) { e.preventDefault(); add(f); } });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (!closeDialog()) $("cv").classList.remove("opt-open"); } });
	/* start */
	sweep(); media().then(function () { return MESMedia.abilities(); }).then(function (a) { can = a; if (items.length) { options(); redraw(); } });
	window.MESConvert = { S: S, items: function () { return items; }, extra: function () { return extra; }, add: add, run: run, stop: stop, clear: clear, running: function () { return running; }, results: results, todo: todo, toast: toast, give: give, options: changed, picture: picture, temp: temp, sweep: sweep, sum: sum, paint: paint, dialog: dialog, closeDialog: closeDialog, licences: licences, tab: function (t) { tab = t; tabs(); }, back: function () { if (closeDialog()) return true; if ($("cv").classList.contains("opt-open")) { $("cv").classList.remove("opt-open"); return true; } return false; }, busy: function () { return running || items.some(function (x) { return x.status === "look"; }); } };
	paint();
})();
