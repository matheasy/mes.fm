/* MES Converter: PDFs made smaller (as on mes.fm/compress, with its decisions in compress.js = MESCmp) and archives unpacked. Browser global MESDocs. */
(function () {
	"use strict";
	var C = window.MESConvCore, loaded = {};
	function script(u) { return loaded[u] || (loaded[u] = new Promise(function (a, b) { var s = document.createElement("script"); s.src = u; s.onload = a; s.onerror = function () { delete loaded[u]; b(new Error("A part of the app could not be loaded.")); }; document.head.appendChild(s); })); }
	function rest() { return new Promise(function (r) { setTimeout(r); }); }
	function jpeg(c, q) { return new Promise(function (r) { c.toBlob(function (b) { r(b); }, "image/jpeg", q); }).then(function (b) { return b.arrayBuffer(); }).then(function (b) { return new Uint8Array(b); }); }
	function ended() { return new DOMException("Stopped", "AbortError"); }
	/* PDF: job {blob, level, progress(f, text), signal} -> {bytes, note} */
	async function pdf(job) {
		await script("/vendor/pdf-lib.min.js"); var L = window.PDFLib, lv = MESCmp.pdfLevel(job.level), bytes = new Uint8Array(await job.blob.arrayBuffer()), doc;
		if (lv.raster) return { bytes: await flat(job, bytes, lv), note: "Every page is now a picture: its text can't be selected" };
		try { doc = await L.PDFDocument.load(bytes, { updateMetadata: false }); } catch (e) { throw new Error(/encrypt/i.test(e && e.message) ? "This PDF is locked with a password. Remove the password first." : "This PDF is damaged and can't be read."); }
		var ctx = doc.context, N = function (s) { return L.PDFName.of(s); }, num = function (v) { return v && v.asNumber ? v.asNumber() : 0; }, n = 0;
		var list = !lv.q ? [] : ctx.enumerateIndirectObjects().filter(function (p) { return p[1] instanceof L.PDFRawStream && String(p[1].dict.get(N("Subtype"))) === "/Image"; });
		function ok(d) {   /* only ordinary colour and grey JPEG pictures; everything else stays as it is */
			var f = d.get(N("Filter")); if (!f || String(f instanceof L.PDFArray ? f.size() === 1 && f.get(0) : f) !== "/DCTDecode" || d.get(N("ImageMask")) || d.get(N("Decode")) || d.get(N("Mask"))) return false;
			var cs = d.get(N("ColorSpace")); cs = cs && ctx.lookup(cs); if (cs instanceof L.PDFName) return /^\/Device(RGB|Gray)$/.test(String(cs)); if (cs instanceof L.PDFArray && String(cs.get(0)) === "/ICCBased") { var p = ctx.lookup(cs.get(1)), k = p && p.dict ? num(p.dict.get(N("N"))) : 0; return k === 1 || k === 3; } return false;
		}
		for (var i = 0; i < list.length; i++) {
			if (job.signal.aborted) throw ended(); job.progress(0.05 + i / list.length * 0.85); var ref = list[i][0], o = list[i][1], d = o.dict; if (!ok(d)) continue; var plan = MESCmp.recompressPlan(num(d.get(N("Width"))), num(d.get(N("Height"))), o.contents.length, lv); if (!plan.go) continue;
			try {
				var bm = await createImageBitmap(new Blob([o.contents], { type: "image/jpeg" }), { imageOrientation: "none" }), c = document.createElement("canvas"); c.width = plan.w; c.height = plan.h; var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(bm, 0, 0, plan.w, plan.h); bm.close(); var u = await jpeg(c, plan.q); c.width = c.height = 1;
				if (!MESCmp.keepIfSmaller(o.contents.length, u.length)) continue; var nd = ctx.obj({ Type: "XObject", Subtype: "Image", Width: plan.w, Height: plan.h, ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode", Length: u.length }), sm = d.get(N("SMask")); if (sm) nd.set(N("SMask"), sm); ctx.assign(ref, L.PDFRawStream.of(nd, u)); n++;
			} catch (e) { /* this picture stays as it is */ } await rest();
		}
		job.progress(0.93); return { bytes: await doc.save({ useObjectStreams: true }), note: n ? n + (n === 1 ? " picture" : " pictures") + " made smaller" : "" };
	}
	async function pages(bytes) { await script("/vendor/pdfjs/pdf.min.js"); window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js"; return window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise; }
	async function draw(p, scale) { var v = p.getViewport({ scale: scale }), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(v.width)); c.height = Math.max(1, Math.round(v.height)); var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); await p.render({ canvasContext: g, viewport: v, intent: "print" }).promise; return c; }
	async function flat(job, bytes, lv) {
		var L = window.PDFLib, src = await pages(bytes), out = await L.PDFDocument.create(); try {
			for (var i = 1; i <= src.numPages; i++) { if (job.signal.aborted) throw ended(); job.progress(i / src.numPages * 0.92); var p = await src.getPage(i), v = p.getViewport({ scale: 1 }), c = await draw(p, lv.raster / 72), im = await out.embedJpg(await jpeg(c, lv.q)); c.width = c.height = 1; out.addPage([v.width, v.height]).drawImage(im, { x: 0, y: 0, width: v.width, height: v.height }); p.cleanup(); await rest(); }
			return await out.save();
		} finally { src.destroy(); }
	}
	/* first page as a small picture, and how many pages: {n, canvas} */
	async function look(blob, side) { var d = await pages(new Uint8Array(await blob.arrayBuffer())); try { var p = await d.getPage(1), v = p.getViewport({ scale: 1 }); return { n: d.numPages, canvas: await draw(p, side / Math.max(v.width, v.height)) }; } finally { d.destroy(); } }

	function wanted(x) { return !/(^|\/)(__MACOSX\/|\.DS_Store$|\._[^\/]*$)/.test(x.name); }   /* what a Mac adds for itself */
	/* what is inside an archive: [{name, size, locked, can, time, open() -> ReadableStream}] */
	async function open(blob, name) {
		var ext = C.extOf(name), head = new Uint8Array(await blob.slice(0, 600).arrayBuffer()), k = C.sniff(head);
		if (k && k.ext === "zip") { var l = await C.zipRead(blob); if (l) { l = l.filter(wanted); l.forEach(function (x) { x.name = C.safePath(x.name); }); return l.filter(function (x) { return x.name; }); } }
		if (k && k.ext === "gz" && ext === "gz" && !/\.tar\.gz$/i.test(name)) return [{ name: C.safePath(C.baseOf(name)) || "file", size: -1, can: true, open: function () { return Promise.resolve(blob.stream().pipeThrough(new DecompressionStream("gzip"))); } }];
		if (blob.size > (navigator.maxTouchPoints > 1 ? 600e6 : 1900e6)) throw new Error("This archive is too large. ZIP files can be of any size, others up to " + (navigator.maxTouchPoints > 1 ? "600 MB." : "1.9 GB."));
		var A = (await import("/vendor/libarchive/libarchive.js")).Archive; A.init({ workerUrl: "/vendor/libarchive/worker-bundle.js" }); var a, list;
		try { a = await A.open(blob instanceof File ? blob : new File([blob], name)); if (await a.hasEncryptedData()) return [{ name: name, size: 0, locked: true }]; list = await a.getFilesArray(); } catch (e) { throw new Error("This archive can't be read. It may be damaged or of a kind this app doesn't know."); }
		if (!list.length) throw new Error("There is nothing in this archive, or it can't be read."); list.close = function () { return a.close(); };
		var out = list.filter(function (x) { return wanted({ name: (x.path || "") + x.file.name }); }).map(function (x) { return { name: C.safePath((x.path || "") + x.file.name), size: x.file.size, can: true, time: x.file.lastModified ? x.file.lastModified / 1e6 > 1e6 ? x.file.lastModified / 1e6 : x.file.lastModified : 0, open: function () { return x.file.extract().then(function (f) { return f.stream(); }); } }; }); out.close = list.close; return out;
	}
	window.MESDocs = { pdf: pdf, look: look, open: open };
})();
