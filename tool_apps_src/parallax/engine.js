/* MESParallax: the 3D Photo & Parallax look as an engine other pages can use (the MES Video Editor draws its "3D parallax look" with it).
 * Served as /parallax/js/parallax-engine.js = lib.js (MESPar) + this file (build_tool_apps.py extra_js). three.js 0.170.0 and the AI depth
 * model (Depth Anything V2 Small through transformers.js 3.7.6, same browser cache as /parallax and 3D Studio) load on first use.
 *   MESParallax.prepare(key, image, {mode: "split"|"bend", n, ratio, depthKey}, onProgress) -> Promise<prep> (same key = same promise)
 *   MESParallax.get(key) -> prep or null;  MESParallax.status(key) -> "ready" | "busy" | "error" | ""
 *   MESParallax.frame(prep, look {preset, amt, dir, loop, ease, fov}, u (0..1 through the move), w, h) -> canvas (drawImage it right away)
 * Depth grids are kept in IndexedDB "mes-parallax" / "kv" under "depth:<depthKey>", so a reload does not run the AI again. */
(function () {
	"use strict";
	var P = window.MESPar; if (!P || window.MESParallax) return;
	var THREE = null, R = null, canvas = null, preps = {}, jobs = {}, errs = {}, imp;
	try { imp = new Function("u", "return import(u)"); } catch (e) { imp = null; }
	var THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", TFLIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", DEPTH_ID = "onnx-community/depth-anything-v2-small";
	var TF = null, depthModel = null, FAR = 20;
	function loadThree() { if (THREE) return Promise.resolve(THREE); if (!imp) return Promise.reject(new Error("modules not supported")); return imp(THREE_URL).catch(function () { return imp("https://unpkg.com/three@0.170.0/build/three.module.min.js"); }).then(function (m) { THREE = m; return m; }); }
	function gpuF16() { if (!navigator.gpu) return Promise.resolve(false); return navigator.gpu.requestAdapter().then(function (a) { return !!(a && a.features && a.features.has("shader-f16")); }).catch(function () { return false; }); }
	function getDepth(prog) {
		if (depthModel) return depthModel;
		return (depthModel = imp(TFLIB).then(function (m) { TF = m; return gpuF16(); }).then(function (gpu) {
			function load(o) { return TF.pipeline("depth-estimation", DEPTH_ID, o); }
			return load({ progress_callback: prog, dtype: gpu ? "fp16" : "q8", device: gpu ? "webgpu" : "wasm" }).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: prog, dtype: "q8", device: "wasm" }); });
		}).catch(function (e) { depthModel = null; throw e; }));
	}
	/* ---------- depth cache ---------- */
	function db() { return new Promise(function (res, rej) { var r = indexedDB.open("mes-parallax", 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function dget(k) { return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readonly"), g = tx.objectStore("kv").get(k); g.onsuccess = function () { res(g.result || null); }; g.onerror = function () { res(null); }; tx.oncomplete = function () { d.close(); }; }); }).catch(function () { return null; }); }
	function dput(k, v) { return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = function () { d.close(); res(); }; tx.onerror = function () { d.close(); res(); }; }); }).catch(function () { }); }
	function toCanvas(img, max) {
		var w = img.width || img.naturalWidth || img.videoWidth, h = img.height || img.naturalHeight || img.videoHeight, s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
		c.width = Math.max(2, Math.round(w * s)); c.height = Math.max(2, Math.round(h * s)); var x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, c.width, c.height);
		return { c: c, w: c.width, h: c.height, rgba: x.getImageData(0, 0, c.width, c.height).data };
	}
	function rgbaCanvas(rgba, w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0); return c; }
	// nearness 0..1 for the picture (w x h): from the cache or the AI
	function depthFor(dk, src, prog) {
		return (dk ? dget("depth:" + dk) : Promise.resolve(null)).then(function (hit) {
			if (hit && hit.d && hit.w) return hit;
			if (!imp) throw new Error("this browser cannot load the AI model");
			return getDepth(prog).then(function (run) { if (prog) prog({ status: "depth" }); return run(TF.RawImage.fromCanvas(toCanvas(src, 768).c)); }).then(function (out) {
				var t = out.predicted_depth, dims = t.dims, h = dims[dims.length - 2], w = dims[dims.length - 1];
				return Promise.resolve(t.data).then(function (data) {
					var nd = P.normDepth(Float32Array.from(data)), W = Math.min(w, 384), H = Math.max(2, Math.round(W * h / w)), g = { d: P.resample(nd, w, h, W, H), w: W, h: H };
					if (dk) dput("depth:" + dk, g); return g;
				});
			});
		});
	}
	/* ---------- preparing a picture: its cards (or bent mesh) as a three.js group ---------- */
	function texOf(c) { var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
	function build(img, g, o) {
		var work = toCanvas(img, 1280), A = work.w / work.h, near = FAR / o.ratio, group = new THREE.Group(), rect = { u0: -1, v0: -1, u1: 1, v1: 1 }, far = null, fov = 50;
		var v = P.blur(P.resample(g.d, g.w, g.h, work.w, work.h), work.w, work.h, 1);
		if (o.mode === "bend") {
			var sm = toCanvas(img, 640), bv = P.blur(P.resample(g.d, g.w, g.h, sm.w, sm.h), sm.w, sm.h, 1), back = P.splitDepth(sm.rgba, sm.w, sm.h, bv, 3, { feather: 0, grow: 0 })[0];
			for (var i = 3; i < back.rgba.length; i += 4) back.rgba[i] = 255;
			far = plane(rgbaCanvas(back.rgba, sm.w, sm.h), FAR * 1.03);
			var gw = Math.max(16, Math.min(240, Math.round(work.w / 5))), gh = Math.max(9, Math.round(gw * work.h / work.w)), gv = P.blur(P.resample(g.d, g.w, g.h, gw, gh), gw, gh, 1);
			var bm = P.bentMesh(gv, gw, gh, rect, near, FAR, fov, A, 1.12), mid = (near + FAR) / 2;
			for (var k = 2; k < bm.pos.length; k += 3) bm.pos[k] += mid;
			var geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(bm.pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(bm.uv, 2)); geo.setIndex(bm.index);
			var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texOf(work.c), transparent: true, depthWrite: true, alphaTest: 0.05, side: THREE.DoubleSide })); mesh.position.z = -mid; group.add(mesh);
		} else {
			var parts = P.splitDepth(work.rgba, work.w, work.h, v, o.n, { feather: 1.5, grow: 2 });
			parts.forEach(function (pt, k2) { var m = plane(rgbaCanvas(pt.rgba, work.w, work.h), k2 === 0 ? FAR : +P.depthToDist(pt.level, near, FAR).toPrecision(3)); if (k2 === 0) far = m; });
		}
		function plane(cv, d) {
			var r = P.cardRect({ u0: -1, v0: -1, u1: 1, v1: 1, d: d }, fov, A), m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texOf(cv), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
			m.scale.set(r.w, r.h, 1); m.position.set(r.x, r.y, r.z); m.userData.base = [r.w, r.h]; m.userData.d = d; group.add(m); return m;
		}
		return { group: group, aspect: A, near: near, far: far, fov: fov, scene: null, lookKey: "" };
	}
	function prepare(key, img, o, prog) {
		if (preps[key]) return Promise.resolve(preps[key]);
		if (jobs[key]) return jobs[key];
		o = Object.assign({ mode: "split", n: 4, ratio: 5 }, o || {}); o.n = P.clamp(o.n | 0 || 4, 2, 6); o.ratio = P.clamp(+o.ratio || 5, 1.5, 20);
		delete errs[key];
		jobs[key] = loadThree().then(function () { return depthFor(o.depthKey, img, prog); }).then(function (g) {
			var pr = build(img, g, o), sc = new THREE.Scene(); sc.add(pr.group); pr.scene = sc; preps[key] = pr; delete jobs[key]; return pr;
		}).catch(function (e) { delete jobs[key]; errs[key] = (e && e.message) || String(e); throw e; });
		return jobs[key];
	}
	var cam = null;
	function frame(pr, look, u, w, h) {
		if (!R) { canvas = document.createElement("canvas"); R = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(1); R.setClearColor(0x000000, 0); cam = new THREE.PerspectiveCamera(50, 1, 0.02, 1e5); cam.rotation.order = "YXZ"; }
		look = look || {};
		var focus = pr.near * 1.6, keys = P.presetKeys(look.preset || "push", { dur: 1, amt: look.amt == null ? 1 : look.amt, focus: focus, fov: pr.fov, dir: look.dir, loop: !!look.loop, ease: look.ease || "smooth" });
		var lk = JSON.stringify([look.preset, look.amt, look.dir, !!look.loop]);
		if (pr.lookKey !== lk && pr.far && pr.far.userData.base) { // grow the farthest card so the move never shows past it
			var need = P.overscan(keys, pr.far.userData.d, pr.fov, pr.aspect), s = isFinite(need) ? Math.max(1, need * 1.02) : 1.5;
			pr.far.scale.set(pr.far.userData.base[0] * s, pr.far.userData.base[1] * s, 1); pr.lookKey = lk;
		}
		w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
		if (canvas.width !== w || canvas.height !== h) R.setSize(w, h, false);
		var p = P.camAt(keys, P.clamp(u, 0, 1));
		cam.aspect = w / h; cam.position.set(p.x, p.y, p.z); cam.rotation.set(p.pitch * Math.PI / 180, p.yaw * Math.PI / 180, p.roll * Math.PI / 180, "YXZ"); cam.fov = p.fov; cam.updateProjectionMatrix();
		R.clear(); R.render(pr.scene, cam);
		return canvas;
	}
	window.MESParallax = {
		prepare: prepare, frame: frame, loadThree: loadThree,
		get: function (k) { return preps[k] || null; },
		status: function (k) { return preps[k] ? "ready" : jobs[k] ? "busy" : errs[k] ? "error" : ""; },
		error: function (k) { return errs[k] || ""; },
		drop: function (k) { var p = preps[k]; if (!p) return; p.group.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); delete preps[k]; }
	};
})();
