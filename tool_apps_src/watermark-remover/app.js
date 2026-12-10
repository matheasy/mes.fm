/* MES Watermark Remover (mes.fm/watermark-remover): paint over a watermark (or drag a box / press a Quick box), and LaMa inpainting fills each marked
 * area from its surroundings; optional Real-ESRGAN 2x / 4x upscale; download, copy, or hand the picture to the Photo Editor / MES Upscale (MESImg.handoffSend).
 * Same models as the Photo Editor: LaMa = OpenCV's ONNX build from Hugging Face, kept in the Cache API under the Photo Editor's cache name, so a model
 * downloaded on one page is reused on the other; Real-ESRGAN general x4v3 = /upscale's self-hosted copy (and its cache). onnxruntime-web 1.22.0
 * (WebGPU first, wasm when a session cannot be made or run). Each marked area (MESWm.regions) gets its own window of at least 512 px resampled to the
 * model's 512 x 512, and only the marked pixels (grown 2 px, feathered 3 px) are copied back: the rest of the picture keeps its exact pixels. */
(function () {
	"use strict";
	var W = window.MESWm, I = window.MESImg, $ = function (id) { return document.getElementById(id); };
	var ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js";
	var LAMA = { url: "https://huggingface.co/opencv/inpainting_lama/resolve/main/inpainting_lama_2025jan.onnx", mb: 92.6, cache: "mes-photo-editor-models", key: "lama" };
	var ESR = { url: "/upscale/models/realesr-general-x4v3.onnx?v=1", mb: 4.9, cache: "mes-upscale-models", key: "esr" };
	var MAXPX = 16384, MAXAREA = 120e6, KEY = "mes-watermark-remover:v1";
	var S = { img: null, orig: null, marks: null, hist: [], name: "picture", tool: "brush", size: 30, up: "2", zoom: 0, busy: false, showOrig: false };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); if (sv.size) S.size = sv.size; if (sv.up) S.up = sv.up; if (sv.tool) S.tool = sv.tool; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ size: S.size, up: S.up, tool: S.tool })); } catch (e) {} }
	function mk(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
	function clone(c) { var d = mk(c.width, c.height); d.getContext("2d").drawImage(c, 0, 0); return d; }
	function toast(t) { var e = $("wm-toast"); if (!e) { e = document.createElement("div"); e.id = "wm-toast"; e.className = "wm-toast"; e.setAttribute("role", "status"); document.body.appendChild(e); } e.textContent = t; e.classList.add("is-on"); clearTimeout(e._t); e._t = setTimeout(function () { e.classList.remove("is-on"); }, 3600); }
	function seg(id, val, fn) { var g = $(id); function paint(v) { Array.prototype.forEach.call(g.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.dataset.v === v ? "true" : "false"); }); } paint(val); g.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; paint(b.dataset.v); fn(b.dataset.v); }); return paint; }

	/* ---------- onnxruntime + models ---------- */
	var ortP = null, sess = {};
	function getOrt() { if (window.ort) return Promise.resolve(window.ort); return ortP = ortP || new Promise(function (res, rej) { var s = document.createElement("script"); s.src = ORT; s.onload = function () { try { window.ort.env.wasm.numThreads = 1; } catch (e) {} res(window.ort); }; s.onerror = function () { ortP = null; rej(new Error("Could not load the AI engine (offline?)")); }; document.head.appendChild(s); }); }
	function fetchModel(m, onProg) {
		var c = window.caches ? caches.open(m.cache).catch(function () { return null; }) : Promise.resolve(null);
		return c.then(function (cache) {
			return (cache ? cache.match(m.url).catch(function () { return null; }) : Promise.resolve(null)).then(function (hit) {
				if (hit) return hit.arrayBuffer();
				return fetch(m.url).then(function (r) {
					if (!r.ok) throw new Error("Model download failed (" + r.status + ")"); var total = +r.headers.get("content-length") || m.mb * 1e6, rd = r.body.getReader(), got = 0, parts = [];
					function pump() { return rd.read().then(function (x) { if (x.done) return; parts.push(x.value); got += x.value.length; onProg(got, total); return pump(); }); }
					return pump().then(function () { var buf = new Uint8Array(got), p = 0; parts.forEach(function (a) { buf.set(a, p); p += a.length; }); if (cache) cache.put(m.url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch(function () {}); return buf.buffer; });
				});
			});
		});
	}
	function session(m, onProg, forceWasm) {
		var s = sess[m.key]; if (s && !forceWasm) return Promise.resolve(s);
		return Promise.all([getOrt(), s ? Promise.resolve(s.bytes) : fetchModel(m, onProg)]).then(function (r) {
			var ort = r[0], bytes = r[1], tries = forceWasm || !navigator.gpu ? ["wasm"] : ["webgpu", "wasm"];
			function next(i) { return ort.InferenceSession.create(bytes, { executionProviders: [tries[i]] }).then(function (x) { var o = { sess: x, provider: tries[i], ort: ort, bytes: bytes, m: m }; sess[m.key] = o; return o; }, function (e) { if (i + 1 < tries.length) return next(i + 1); throw e; }); }
			return next(0);
		});
	}
	function run(o, feeds) { return o.sess.run(feeds).then(function (out) { return { out: out, o: o }; }, function (e) { if (o.provider !== "webgpu") throw e; return session(o.m, function () {}, true).then(function (o2) { return o2.sess.run(feeds).then(function (out) { return { out: out, o: o2 }; }); }); }); }

	/* ---------- progress ---------- */
	function prog(on, frac, text) { $("wm-prog").hidden = !on; if (frac != null) $("wm-progfill").style.width = Math.round(frac * 100) + "%"; if (text != null) $("wm-progt").textContent = text; }
	function busy(on) { S.busy = on; ["wm-go", "wm-upgo", "wm-undo", "wm-new", "wm-png", "wm-jpg", "wm-copy", "wm-edit"].forEach(function (id) { $(id).disabled = on || (id === "wm-undo" && !S.hist.length); }); }
	function dl(m) { return function (g, t) { prog(true, g / t * 0.4, "Downloading the AI model (once; it stays in your browser)… " + (g / 1e6).toFixed(1) + " of " + (t / 1e6).toFixed(1) + " MB"); }; }

	/* ---------- the picture ---------- */
	function loadFile(f) {
		if (!f || !/^image\//.test(f.type || "image/")) { toast("That is not a picture"); return; }
		var url = URL.createObjectURL(f), im = new Image();
		im.onload = function () { URL.revokeObjectURL(url); var w = im.naturalWidth, h = im.naturalHeight; if (w * h > MAXAREA || w > MAXPX || h > MAXPX) { toast("That picture is too large for a browser (" + w + " × " + h + ")"); return; }
			var c = mk(w, h); c.getContext("2d").drawImage(im, 0, 0); start(c, f.name || "picture"); };
		im.onerror = function () { URL.revokeObjectURL(url); toast("Could not open that picture (HEIC opens only in Safari: convert it first)"); };
		im.src = url;
	}
	function start(c, name) {
		S.img = c; S.orig = clone(c); S.hist = []; S.name = name; S.marks = mk(c.width, c.height); S.zoom = 0;
		$("wm-drop").hidden = true; $("wm-work").hidden = false; busy(false); info(); draw();
		$("wm-work").scrollIntoView({ block: "start", behavior: "smooth" });
	}
	function info() { if (!S.img) return; $("wm-info").textContent = S.img.width + " × " + S.img.height + " px"; $("wm-undo").disabled = S.busy || !S.hist.length; }
	function push() { S.hist.push(clone(S.img)); if (S.hist.length > 12) S.hist.shift(); info(); }
	function undo() { if (S.busy || !S.hist.length) return; var c = S.hist.pop(); if (c.width !== S.img.width) { S.marks = mk(c.width, c.height); S.zoom = 0; } S.img = c; info(); draw(); toast("Undone"); }
	function sample() {
		var w = 1200, h = 800, c = mk(w, h), x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, h * 0.7); g.addColorStop(0, "#5aa7e8"); g.addColorStop(1, "#cfe6f7"); x.fillStyle = g; x.fillRect(0, 0, w, h);
		x.fillStyle = "#fff6d5"; x.beginPath(); x.arc(930, 170, 70, 0, 7); x.fill();
		[[0.55, "#5b8f4e"], [0.66, "#467a3c"], [0.78, "#386530"]].forEach(function (L, i) { x.fillStyle = L[1]; x.beginPath(); x.moveTo(0, h); for (var X = 0; X <= w; X += 20) x.lineTo(X, h * L[0] + Math.sin(X / (160 + i * 60) + i) * 40 + Math.sin(X / 47) * 6); x.lineTo(w, h); x.fill(); });
		for (var i = 0; i < 3000; i++) { x.fillStyle = "rgba(0,0,0," + (Math.random() * 0.08) + ")"; x.fillRect(Math.random() * w, h * 0.6 + Math.random() * h * 0.4, 2, 2); }
		x.font = "bold 34px Arial, sans-serif"; x.fillStyle = "rgba(255,255,255,0.85)"; x.textAlign = "right"; x.fillText("© My Sample Photo", w - 30, h - 30);
		x.font = "bold 90px Arial, sans-serif"; x.textAlign = "center"; x.fillStyle = "rgba(255,255,255,0.35)"; x.fillText("SAMPLE", w / 2, h * 0.545);
		start(c, "sample.png"); toast("Paint over the two watermarks (or press the ↘ and Middle quick boxes), then Remove watermark");
	}

	/* ---------- drawing ---------- */
	var cv = $("wm-cv"), stage = $("wm-stage"), ptr = null, boxDrag = null;
	function fitZoom() { var sw = stage.clientWidth - 2, sh = Math.max(260, Math.min(window.innerHeight * 0.72, 900)); return Math.min(sw / S.img.width, sh / S.img.height, 4); }
	function scale() { return S.zoom || fitZoom(); }
	function draw() {
		if (!S.img) return; var k = scale(), w = Math.max(1, Math.round(S.img.width * k)), h = Math.max(1, Math.round(S.img.height * k)), dpr = Math.min(2, window.devicePixelRatio || 1);
		if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + "px"; cv.style.height = h + "px"; }
		var x = cv.getContext("2d"); x.setTransform(cv.width / S.img.width, 0, 0, cv.height / S.img.height, 0, 0); x.imageSmoothingQuality = "high";
		x.clearRect(0, 0, S.img.width, S.img.height); x.drawImage(S.showOrig ? S.orig : S.img, 0, 0, S.img.width, S.img.height);
		if (!S.showOrig) { x.globalAlpha = 0.5; x.drawImage(S.marks, 0, 0); x.globalAlpha = 1; }
		var ik = 1 / k;
		if (boxDrag) { x.strokeStyle = "#ff2d2d"; x.lineWidth = 2 * ik; x.setLineDash([6 * ik, 4 * ik]); x.strokeRect(Math.min(boxDrag.a.x, boxDrag.b.x), Math.min(boxDrag.a.y, boxDrag.b.y), Math.abs(boxDrag.b.x - boxDrag.a.x), Math.abs(boxDrag.b.y - boxDrag.a.y)); x.setLineDash([]); }
		if (ptr && S.tool !== "box" && !S.showOrig) { x.strokeStyle = "#fff"; x.lineWidth = 1.5 * ik; x.beginPath(); x.arc(ptr.x, ptr.y, S.size * ik / 2, 0, 7); x.stroke(); x.strokeStyle = "#000"; x.lineWidth = 0.75 * ik; x.stroke(); }
	}
	function pt(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * S.img.width, y: (e.clientY - r.top) / r.height * S.img.height }; }
	function seg2(a, b) { var x = S.marks.getContext("2d"); x.lineCap = "round"; x.lineJoin = "round"; x.lineWidth = S.size / scale(); x.globalCompositeOperation = S.tool === "unpaint" ? "destination-out" : "source-over"; x.strokeStyle = "#ff2d2d"; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x + 0.01, b.y); x.stroke(); x.globalCompositeOperation = "source-over"; }
	var stroke = null;
	cv.addEventListener("pointerdown", function (e) { if (!S.img || S.busy || e.button) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} var p = pt(e); ptr = p;
		if (S.tool === "box") boxDrag = { a: p, b: p }; else { stroke = p; seg2(p, p); } draw(); });
	cv.addEventListener("pointermove", function (e) { if (!S.img) return; var p = pt(e); ptr = p; if (boxDrag) boxDrag.b = p; else if (stroke) { seg2(stroke, p); stroke = p; } draw(); });
	function up() { if (boxDrag) { var a = boxDrag.a, b = boxDrag.b, x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), bw = Math.abs(b.x - a.x), bh = Math.abs(b.y - a.y); if (bw > 2 && bh > 2) { var x = S.marks.getContext("2d"); x.fillStyle = "#ff2d2d"; x.fillRect(x0, y0, bw, bh); } boxDrag = null; } stroke = null; draw(); }
	cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
	cv.addEventListener("pointerleave", function () { if (!stroke && !boxDrag) { ptr = null; draw(); } });
	function quick(kind) { if (!S.img) return; var b = W.presetBox(kind, S.img.width, S.img.height), x = S.marks.getContext("2d"); x.fillStyle = "#ff2d2d"; x.fillRect(b.x, b.y, b.w, b.h); draw(); toast("Box marked. Paint more, un-mark what should stay, or press Remove watermark"); }
	function clearMarks() { if (S.marks) S.marks.getContext("2d").clearRect(0, 0, S.marks.width, S.marks.height); draw(); }
	function marksMask() { var w = S.marks.width, h = S.marks.height, d = S.marks.getContext("2d").getImageData(0, 0, w, h).data, m = new Uint8Array(w * h), any = false; for (var i = 0; i < m.length; i++) if (d[i * 4 + 3] > 100) { m[i] = 1; any = true; } return any ? m : null; }

	/* grow a 0/255 mask by r px (square) and feather it (box blur, r px) */
	function grow(m, w, h, r) { var o = new Uint8Array(m.length), t = new Uint8Array(m.length), x, y, k; for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var v = 0; for (k = -r; k <= r && !v; k++) { var xx = x + k; if (xx >= 0 && xx < w && m[y * w + xx]) v = 255; } t[y * w + x] = v; }
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var v2 = 0; for (k = -r; k <= r && !v2; k++) { var yy = y + k; if (yy >= 0 && yy < h && t[yy * w + x]) v2 = 255; } o[y * w + x] = v2; } return o; }
	function blur(m, w, h, r) { var t = new Float32Array(m.length), o = new Uint8Array(m.length), x, y, k, s, n; for (y = 0; y < h; y++) for (x = 0; x < w; x++) { s = 0; n = 0; for (k = -r; k <= r; k++) { var xx = x + k; if (xx >= 0 && xx < w) { s += m[y * w + xx]; n++; } } t[y * w + x] = s / n; }
		for (y = 0; y < h; y++) for (x = 0; x < w; x++) { s = 0; n = 0; for (k = -r; k <= r; k++) { var yy = y + k; if (yy >= 0 && yy < h) { s += t[yy * w + x]; n++; } } o[y * w + x] = Math.max(m[y * w + x], s / n); } return o; }

	/* ---------- remove ---------- */
	function inpaintRegion(o, box) {
		var w = S.img.width, h = S.img.height, win = W.windowFor(box, w, h), ww = win.w, wh = win.h, mask = S.mask;
		var src = mk(ww, wh); src.getContext("2d").drawImage(S.img, win.x, win.y, ww, wh, 0, 0, ww, wh);
		var wm = new Uint8Array(ww * wh), y, x, i; for (y = 0; y < wh; y++) for (x = 0; x < ww; x++) { var X = x + win.x, Y = y + win.y; if (X >= box.x0 - 2 && X <= box.x1 + 2 && Y >= box.y0 - 2 && Y <= box.y1 + 2 && mask[Y * w + X]) wm[y * ww + x] = 255; }
		var mc = mk(ww, wh), mid = mc.getContext("2d").createImageData(ww, wh); for (i = 0; i < wm.length; i++) mid.data[i * 4 + 3] = wm[i]; mc.getContext("2d").putImageData(mid, 0, 0);
		var a512 = mk(512, 512), ax = a512.getContext("2d"); ax.imageSmoothingQuality = "high"; ax.drawImage(src, 0, 0, 512, 512); var m512 = mk(512, 512); m512.getContext("2d").drawImage(mc, 0, 0, 512, 512);
		var ad = ax.getImageData(0, 0, 512, 512).data, md = m512.getContext("2d").getImageData(0, 0, 512, 512).data, n = 512 * 512, img = new Float32Array(3 * n), mu = new Uint8Array(n), msk = new Float32Array(n);
		for (i = 0; i < n; i++) { img[i] = ad[i * 4] / 255; img[n + i] = ad[i * 4 + 1] / 255; img[2 * n + i] = ad[i * 4 + 2] / 255; mu[i] = md[i * 4 + 3] > 40 ? 255 : 0; }
		mu = grow(mu, 512, 512, 2); for (i = 0; i < n; i++) msk[i] = mu[i] ? 1 : 0;
		var ort = o.ort;
		return run(o, { image: new ort.Tensor("float32", img, [1, 3, 512, 512]), mask: new ort.Tensor("float32", msk, [1, 1, 512, 512]) }).then(function (r) {
			var out = r.out.output.data, rc = mk(512, 512), rid = rc.getContext("2d").createImageData(512, 512);
			for (var k = 0; k < n; k++) { rid.data[k * 4] = out[k]; rid.data[k * 4 + 1] = out[n + k]; rid.data[k * 4 + 2] = out[2 * n + k]; rid.data[k * 4 + 3] = 255; } rc.getContext("2d").putImageData(rid, 0, 0);
			var res = mk(ww, wh), rx = res.getContext("2d"); rx.imageSmoothingQuality = "high"; rx.drawImage(rc, 0, 0, ww, wh);
			var soft = blur(grow(wm, ww, wh, 2), ww, wh, 3), sc = mk(ww, wh), sid = sc.getContext("2d").createImageData(ww, wh); for (var j = 0; j < soft.length; j++) sid.data[j * 4 + 3] = soft[j]; sc.getContext("2d").putImageData(sid, 0, 0);
			rx.globalCompositeOperation = "destination-in"; rx.drawImage(sc, 0, 0); S.img.getContext("2d").drawImage(res, win.x, win.y); return r.o;
		});
	}
	function remove() {
		if (!S.img || S.busy) return; var m = marksMask(); if (!m) { toast("Paint over the watermark first (or drag a box, or press a Quick box button)"); return; }
		var regs = W.regions(m, S.img.width, S.img.height, Math.round(Math.min(S.img.width, S.img.height) * 0.02)); S.mask = m;
		busy(true); prog(true, 0, "Loading the AI engine…"); push();
		session(LAMA, dl(LAMA)).then(function (o) {
			var i = 0, t0 = Date.now();
			function next() { if (i >= regs.length) return Promise.resolve(); prog(true, 0.4 + 0.6 * i / regs.length, "Removing… area " + (i + 1) + " of " + regs.length + (o.provider === "wasm" ? " (no GPU found: about 15 seconds an area)" : "")); return inpaintRegion(o, regs[i++]).then(function (o2) { o = o2; draw(); return new Promise(function (r) { setTimeout(r, 0); }); }).then(next); }
			return next().then(function () { return (Date.now() - t0) / 1000; });
		}).then(function (secs) { clearMarks(); busy(false); prog(false); info(); toast("Done in " + secs.toFixed(1) + " s. Hold Compare to see the before picture; Undo if a fill looks wrong."); })
		.catch(function (e) { busy(false); prog(true, 0, "Could not remove it: " + (e && e.message ? e.message : e)); if (S.hist.length) { S.img = S.hist.pop(); draw(); info(); } });
	}

	/* ---------- upscale ---------- */
	function upscale() {
		if (!S.img || S.busy) return; var s = +S.up, w = S.img.width, h = S.img.height, W2 = w * s, H2 = h * s;
		if (W2 > MAXPX || H2 > MAXPX || W2 * H2 > MAXAREA) { toast("That would be " + W2 + " × " + H2 + ": too large for a browser. Try 2× or a smaller picture"); return; }
		busy(true); prog(true, 0, "Loading the AI engine…");
		session(ESR, dl(ESR)).then(function (o) {
			var gpu = o.provider === "webgpu", ts = W.tiles(w, h, gpu ? 256 : 128, 16), out = mk(W2, H2), ox = out.getContext("2d"), sx = S.img.getContext("2d"), i = 0, ort = o.ort, t0 = Date.now(); ox.imageSmoothingQuality = "high";
			function next() {
				if (i >= ts.length) return Promise.resolve(); var q = ts[i++], rw = q.x1 - q.x0, rh = q.y1 - q.y0, id = sx.getImageData(q.x0, q.y0, rw, rh).data, n = rw * rh, f = new Float32Array(3 * n);
				for (var k = 0; k < n; k++) { f[k] = id[k * 4] / 255; f[n + k] = id[k * 4 + 1] / 255; f[2 * n + k] = id[k * 4 + 2] / 255; }
				var el = (Date.now() - t0) / 1000, eta = i > 1 ? el / (i - 1) * (ts.length - i + 1) : 0; prog(true, 0.4 + 0.6 * (i - 1) / ts.length, "Upscaling… part " + i + " of " + ts.length + (eta > 3 ? " (about " + Math.round(eta) + " s left)" : ""));
				return run(o, { input: new ort.Tensor("float32", f, [1, 3, rh, rw]) }).then(function (r) {
					o = r.o; var d = r.out.output.data, W4 = rw * 4, H4 = rh * 4, mm = W4 * H4, tc = mk(W4, H4), tid = tc.getContext("2d").createImageData(W4, H4), a = tid.data;
					for (var k2 = 0; k2 < mm; k2++) { var v0 = d[k2], v1 = d[mm + k2], v2 = d[2 * mm + k2]; a[k2 * 4] = v0 < 0 ? 0 : v0 > 1 ? 255 : v0 * 255 + 0.5; a[k2 * 4 + 1] = v1 < 0 ? 0 : v1 > 1 ? 255 : v1 * 255 + 0.5; a[k2 * 4 + 2] = v2 < 0 ? 0 : v2 > 1 ? 255 : v2 * 255 + 0.5; a[k2 * 4 + 3] = 255; }
					tc.getContext("2d").putImageData(tid, 0, 0); ox.drawImage(tc, (q.tx - q.x0) * 4, (q.ty - q.y0) * 4, q.tw * 4, q.th * 4, q.tx * s, q.ty * s, q.tw * s, q.th * s);
					return new Promise(function (res) { setTimeout(res, 0); }).then(next);
				});
			}
			return next().then(function () {
				var d = sx.getImageData(0, 0, w, h).data, alpha = false; for (var k = 3; k < d.length; k += 4) if (d[k] < 255) { alpha = true; break; }
				if (alpha) { var a2 = mk(w, h), a2x = a2.getContext("2d"); a2x.drawImage(S.img, 0, 0); a2x.globalCompositeOperation = "source-in"; a2x.fillStyle = "#fff"; a2x.fillRect(0, 0, w, h); var big = mk(W2, H2), bx = big.getContext("2d"); bx.imageSmoothingQuality = "high"; bx.drawImage(a2, 0, 0, W2, H2); ox.globalCompositeOperation = "destination-in"; ox.drawImage(big, 0, 0); ox.globalCompositeOperation = "source-over"; }
				return out;
			});
		}).then(function (out) { push(); S.img = out; S.marks = mk(out.width, out.height); S.zoom = 0; busy(false); prog(false); info(); draw(); toast("Now " + out.width + " × " + out.height + " px"); })
		.catch(function (e) { busy(false); prog(true, 0, "Could not upscale: " + (e && e.message ? e.message : e)); });
	}

	/* ---------- save / hand over ---------- */
	function blob(type) { return new Promise(function (res) { var c = S.img; if (type === "image/jpeg") { c = mk(S.img.width, S.img.height); var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(S.img, 0, 0); } c.toBlob(res, type, 0.92); }); }
	function download(type, ext) { if (!S.img) return; blob(type).then(function (b) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = W.outName(S.name, "clean", ext); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }); }
	function copy() { if (!S.img) return; if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures: download it instead"); return; }
		navigator.clipboard.write([new ClipboardItem({ "image/png": blob("image/png") })]).then(function () { toast("Copied: paste it anywhere with Ctrl+V"); }, function () { toast("The browser did not allow copying: download it instead"); }); }
	function handTo(to, what) { if (!S.img) return; if (!I || !I.handoffSend) { window.open(to, "_blank"); return; }
		var name = W.outName(S.name, "clean", "png"), w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		blob("image/png").then(function (b) { return I.handoffPut([{ blob: b, name: name, type: "image/png" }]); }).then(function (id) { var url = to + "?handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; toast("Opened " + what + " with your picture in a new tab"); } else location.href = url; })
			.catch(function () { if (w) w.close(); toast("Could not hand the picture over (private window?): download it and open it there"); }); }

	/* ---------- wiring ---------- */
	var drop = $("wm-drop"), file = $("wm-file");
	$("wm-pick").addEventListener("click", function (e) { e.stopPropagation(); file.click(); });
	$("wm-sample").addEventListener("click", function (e) { e.stopPropagation(); sample(); });
	drop.addEventListener("click", function () { file.click(); }); drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
	file.addEventListener("change", function () { if (file.files[0]) loadFile(file.files[0]); file.value = ""; });
	["dragover", "dragenter"].forEach(function (t) { document.addEventListener(t, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0) { e.preventDefault(); drop.classList.add("is-over"); } }); });
	document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) drop.classList.remove("is-over"); });
	document.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); drop.classList.remove("is-over"); if (S.busy) return; loadFile(e.dataTransfer.files[0]); });
	document.addEventListener("paste", function (e) { if (S.busy || (e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) return; var it = Array.prototype.find.call((e.clipboardData && e.clipboardData.items) || [], function (x) { return x.kind === "file" && /^image\//.test(x.type); }); if (it) { e.preventDefault(); loadFile(it.getAsFile()); } });
	var paintTool = seg("wm-tool", S.tool, function (v) { S.tool = v; save(); cv.style.cursor = v === "box" ? "crosshair" : "none"; });
	cv.style.cursor = S.tool === "box" ? "crosshair" : "none";
	var sz = $("wm-size"); sz.value = S.size; $("wm-size-v").textContent = S.size; sz.addEventListener("input", function () { S.size = +sz.value; $("wm-size-v").textContent = S.size; save(); draw(); });
	seg("wm-up", S.up, function (v) { S.up = v; save(); });
	document.querySelector(".wm-quick").addEventListener("click", function (e) { var b = e.target.closest("button[data-q]"); if (b) quick(b.dataset.q); });
	$("wm-clear").addEventListener("click", clearMarks); $("wm-go").addEventListener("click", remove); $("wm-upgo").addEventListener("click", upscale); $("wm-undo").addEventListener("click", undo);
	$("wm-new").addEventListener("click", function () { S.img = null; $("wm-work").hidden = true; $("wm-drop").hidden = false; prog(false); file.click(); });
	$("wm-png").addEventListener("click", function () { download("image/png", "png"); }); $("wm-jpg").addEventListener("click", function () { download("image/jpeg", "jpg"); });
	$("wm-copy").addEventListener("click", copy); $("wm-edit").addEventListener("click", function () { handTo("/photo", "the Photo Editor"); });
	$("wm-toup").addEventListener("click", function (e) { e.preventDefault(); if (!S.img) { location.href = "/upscale"; return; } handTo("/upscale", "MES Upscale"); });
	var bf = $("wm-before"); function showO(on) { if (!S.img) return; S.showOrig = on; bf.setAttribute("aria-pressed", on ? "true" : "false"); draw(); }
	bf.addEventListener("pointerdown", function (e) { e.preventDefault(); showO(true); }); ["pointerup", "pointerleave", "pointercancel"].forEach(function (t) { bf.addEventListener(t, function () { showO(false); }); });
	bf.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); showO(true); } }); bf.addEventListener("keyup", function () { showO(false); });
	function zoomBy(f) { if (!S.img) return; S.zoom = Math.max(0.05, Math.min(8, scale() * f)); draw(); }
	$("wm-zin").addEventListener("click", function () { zoomBy(1.4); }); $("wm-zout").addEventListener("click", function () { zoomBy(1 / 1.4); }); $("wm-zfit").addEventListener("click", function () { S.zoom = 0; draw(); });
	document.addEventListener("keydown", function (e) { if (!S.img || $("wm-work").hidden || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } else if (e.key === "Enter" && e.target === cv) { e.preventDefault(); remove(); } });
	var rt = 0; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(draw, 80); });
	if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rt); rt = setTimeout(draw, 80); }).observe(stage);
	if (I && I.handoffReceive) I.handoffReceive().then(function (fs) { if (fs.length) loadFile(fs[0]); });
	window.MESWatermarkDebug = { S: S, sample: sample, quick: quick, remove: remove, upscale: upscale, draw: draw };
})();
