/* MES Gallery: AI search, on this device. window.MGAI. "dog on the beach" finds pictures that show it, although no file is called that.
   Model = TinyCLIP ViT-40M/32 Text-19M (Microsoft, MIT licence), the 8-bit ONNX build from onnx-community (86 MB, once, kept in the browser's cache),
   run by transformers.js 3.7.6 (Apache-2.0) in a Web Worker. Pictures never leave the computer: the worker only downloads the model.
   Each picture becomes 512 small numbers (kept in IndexedDB by app.js); the words become 512 numbers too, and the two are compared. */
(function () {
	'use strict';
	if (typeof window === 'undefined') return;
	var ID = 'onnx-community/TinyCLIP-ViT-40M-32-Text-19M-LAION400M-ONNX', REV = '737108a175dc6c043d9e64cf738baa91a272f7cb', DIM = 512;
	var LIB = window.MES_AI_LIB || 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js', WASM = window.MES_AI_WASM || '';
	var worker = null, waits = {}, seq = 0, onProg = null, ready = null;

	/* runs inside the worker: must not use anything from outside */
	function workerMain() {
		var T, model, tok, dummyText, dummyImg, S = 224, seen = {};
		function norm(d) { var n = 0, i; for (i = 0; i < d.length; i++) n += d[i] * d[i]; n = Math.sqrt(n) || 1; var o = new Float32Array(d.length); for (i = 0; i < d.length; i++) o[i] = d[i] / n; return o; }
		function pixels(bm) {
			var c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true }), w = bm.width, h = bm.height, sw = Math.min(w, h * 1.8), sh = Math.min(h, w * 1.8);
			x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.imageSmoothingQuality = 'high'; x.drawImage(bm, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, S, S);
			var d = x.getImageData(0, 0, S, S).data, o = new Float32Array(3 * S * S), n = S * S, M = [0.48145466, 0.4578275, 0.40821073], D = [0.26862954, 0.26130258, 0.27577711];
			for (var i = 0; i < n; i++) for (var k = 0; k < 3; k++) o[k * n + i] = (d[i * 4 + k] / 255 - M[k]) / D[k];
			return o;
		}
		self.onmessage = async function (e) {
			var m = e.data;
			try {
				if (m.op === 'load') {
					T = await import(m.lib); T.env.allowLocalModels = false; if (m.wasm) T.env.backends.onnx.wasm.wasmPaths = m.wasm;
					try { T.env.useBrowserCache = typeof caches !== 'undefined'; } catch (x) { T.env.useBrowserCache = false; }
					var pc = function (p) { if (p.status === 'progress' && p.total > 1e6) { seen[p.file] = [p.loaded, p.total]; var a = 0, b = 0; for (var k in seen) { a += seen[k][0]; b += seen[k][1]; } self.postMessage({ prog: a / b, mb: b / 1e6 }); } };
					var r = await Promise.all([T.AutoTokenizer.from_pretrained(m.id, { revision: m.rev, progress_callback: pc }), T.CLIPModel.from_pretrained(m.id, { revision: m.rev, dtype: 'q8', device: 'wasm', progress_callback: pc })]);
					tok = r[0]; model = r[1]; dummyText = tok(['a'], { padding: true, truncation: true }); dummyImg = new T.Tensor('float32', new Float32Array(3 * S * S), [1, 3, S, S]);
					self.postMessage({ id: m.n, ok: true });
				} else if (m.op === 'text') {
					var t = tok(m.texts, { padding: true, truncation: true }), out = await model(Object.assign({}, t, { pixel_values: dummyImg })), te = out.text_embeds, d = te.dims[1], list = [];
					for (var i = 0; i < m.texts.length; i++) list.push(norm(te.data.slice(i * d, (i + 1) * d)));
					self.postMessage({ id: m.n, ok: true, v: list });
				} else if (m.op === 'image') {
					var bm = m.bitmap || await createImageBitmap(m.blob), px = pixels(bm); if (bm.close) bm.close();
					var o2 = await model(Object.assign({}, dummyText, { pixel_values: new T.Tensor('float32', px, [1, 3, S, S]) }));
					self.postMessage({ id: m.n, ok: true, v: norm(o2.image_embeds.data) });
				}
			} catch (err) { self.postMessage({ id: m.n, ok: false, err: String((err && err.message) || err) }); }
		};
	}
	function call(op, data, tr) { return new Promise(function (res, rej) { var n = ++seq; waits[n] = [res, rej]; worker.postMessage(Object.assign({ op: op, n: n }, data), tr || []); }); }
	function load(progress) {
		onProg = progress || onProg;
		if (ready) return ready;
		var url = URL.createObjectURL(new Blob(['(' + workerMain.toString() + ')();'], { type: 'text/javascript' }));
		ready = new Promise(function (res, rej) {
			try { worker = new Worker(url, { type: 'module' }); } catch (e) { return rej(e); }
			worker.onmessage = function (e) { var d = e.data; if (d.prog != null) { if (onProg) onProg(d.prog, d.mb); return; } var w = waits[d.id]; delete waits[d.id]; if (w) d.ok ? w[0](d.v) : w[1](new Error(d.err)); };
			worker.onerror = function (e) { var er = new Error(e.message || 'The AI part could not start.'); Object.keys(waits).forEach(function (k) { waits[k][1](er); delete waits[k]; }); rej(er); };
			call('load', { id: ID, rev: REV, lib: new URL(LIB, location.href).href, wasm: WASM ? new URL(WASM, location.href).href : '' }).then(res, rej);
		});
		ready.catch(function () { if (worker) worker.terminate(); worker = null; ready = null; });
		return ready;
	}
	/* 512 numbers -> 512 signed bytes: 0.5 KB a picture instead of 2 */
	function pack(f) { var o = new Int8Array(f.length), m = 1e-9, i; for (i = 0; i < f.length; i++) m = Math.max(m, Math.abs(f[i])); for (i = 0; i < f.length; i++) o[i] = Math.round(f[i] / m * 127); return o; }
	function dot(a, b) { var s = 0, na = 0, nb = 0; for (var i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return s / (Math.sqrt(na * nb) || 1); }
	/* the words said a few ways, averaged; and the same for "nothing in particular", to compare against */
	function avg(list) { var o = new Float32Array(DIM); list.forEach(function (v) { for (var i = 0; i < DIM; i++) o[i] += v[i] / list.length; }); return o; }
	var neutral = null;
	function text(phrase) {
		return load().then(function () { return neutral || call('text', { texts: ['a photo', 'a picture', 'an image of something', 'a photo of a thing'] }).then(function (l) { return (neutral = avg(l)); }); })
			.then(function (nt) { return call('text', { texts: ['a photo of ' + phrase, phrase, 'a picture showing ' + phrase] }).then(function (l) { return { t: avg(l), n: nt }; }); });
	}
	window.MGAI = {
		MB: 86, DIM: DIM, KEY: 'tc40', supported: function () { return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function'; },
		load: load, image: function (blob) { return load().then(function () { return call('image', { blob: blob }); }).then(pack); }, text: text,
		score: function (vec, q) { return dot(vec, q.t) - dot(vec, q.n); }, like: dot,
		stop: function () { if (worker) worker.terminate(); worker = null; ready = null; waits = {}; neutral = null; }
	};
})();
