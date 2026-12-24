/* The apps' own engine for "Remove background" (MES Photo Editor for phones and computers; not on the web page, where ai.js uses transformers.js).
   The same two models run directly in onnxruntime-web (aiort.js), so no program code is ever downloaded. MODNet (people, 6.6 MB, Apache-2.0) and
   Real-ESRGAN (upscaling, 4.9 MB, BSD-3) are packed in; IS-Net (any object, 46 MB, Apache-2.0) and LaMa (magic eraser, 93 MB, Apache-2.0) are
   downloaded once, when the person first uses them. window.MESPhotoAI = { local: {address: packed file} } comes from the app's build. */
(function () {
	"use strict";
	var PE = window.PE; if (!PE || !PE.aiRt) return;
	var HF = "https://huggingface.co/";
	var M = {
		people: { url: HF + "Xenova/modnet/resolve/main/onnx/model_uint8.onnx", mb: 6.6, std: 0.5 },
		object: { url: HF + "Ko033/isnet-general-use-onnx/resolve/main/onnx/model_quantized.onnx", mb: 46, std: 1, size: 1024 }
	};
	var ready = {};   // models that are loaded: a second picture starts at once
	PE.localModels = Object.assign({}, PE.localModels, (window.MESPhotoAI || {}).local);
	/* the size a model reads: IS-Net always 1024 x 1024; MODNet the short side 512, both sides a multiple of 32 */
	function inputSize(m, w, h) {
		if (m.size) return [m.size, m.size]; var s = 512 / Math.min(w, h), r = function (v) { return Math.max(32, Math.min(1536, Math.floor(v * s / 32 + 1e-6) * 32)); }; return [r(w), r(h)];
	}
	PE.aiEngine = {
		inputSize: function (kind, w, h) { return inputSize(M[kind], w, h); },
		note: function (kind) { return (M[kind].mb < 10 ? "This AI model is part of the app and works without internet." : "First use downloads the AI model (" + M[kind].mb + " MB) and keeps it, so later it works without internet. “People and portraits” is part of the app already.") + " Your picture never leaves this device."; },
		get: function (kind, onProgress) {
			var m = M[kind]; if (ready[kind]) return Promise.resolve(ready[kind]); return PE.aiRt.session("bg-" + kind, m.url, m.mb, function (got, total) { onProgress({ status: "progress", file: "model", loaded: got, total: total }); }, true).then(function (s) { return (ready[kind] = { s: s, m: m }); });
		},
		infer: function (o, canvas) {
			var z = inputSize(o.m, canvas.width, canvas.height), w = z[0], h = z[1], c = PE.resample ? PE.resample(canvas, w, h) : canvas, d = c.getContext("2d").getImageData(0, 0, w, h).data, n = w * h, f = new Float32Array(3 * n), feed = {};
			for (var i = 0; i < n; i++) { f[i] = (d[i * 4] / 255 - 0.5) / o.m.std; f[n + i] = (d[i * 4 + 1] / 255 - 0.5) / o.m.std; f[2 * n + i] = (d[i * 4 + 2] / 255 - 0.5) / o.m.std; }
			feed[o.s.sess.inputNames[0]] = new o.s.ort.Tensor("float32", f, [1, 3, h, w]);
			return PE.aiRt.run(o.s, feed).then(function (r) { var t = r.out[o.s.sess.outputNames[0]], q = t.dims; return { d: t.data, w: q[q.length - 1], h: q[q.length - 2] }; });
		}
	};
})();
