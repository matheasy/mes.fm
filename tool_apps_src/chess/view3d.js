/* MES Chess: the 3D view (window.CH3D). Only drawing: rules, moves and the position come from lib.js / app.js exactly as in 2D, so a game can
   switch between 2D and 3D at any moment (online and Hive games too). three.js 0.170.0 is loaded from jsDelivr (unpkg fallback) only when 3D is
   first chosen. Units: 1 = one square. The board is 8 x 8 centred at the origin with its top at Y = 0; X = file (a = -3.5 ... h = +3.5),
   Z = rank (rank 1 at Z = +3.5, rank 8 at Z = -3.5), so White sits on the +Z side.
   API: CH3D.create(container) -> Promise<view>; view.setPosition({b, flip, last, check, sel, targets, anim}), view.pick(clientX, clientY) -> square,
   view.setRoom(id), view.setSet(id), view.setCam(mode), view.orbit(dx, dy), view.zoom(f), view.resetView(), view.size(w, h), view.render(),
   view.png(), view.setCoords(on), view.dispose(). Pieces and rooms are drawn by code, except the AI-painted backdrops (img/bg-*.jpg) and the
   "Fantasy armies" figures (img/fantasy/*.png). */
(function () {
	"use strict";
	if (typeof document === "undefined" || typeof window === "undefined") return;     // the same file also runs as the computer's Web Worker
	var THREE = null, loading = null;
	var URLS = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "https://unpkg.com/three@0.170.0/build/three.module.min.js"];
	function load() {
		if (THREE) return Promise.resolve(THREE);
		if (loading) return loading;
		var imp = new Function("u", "return import(u)");
		loading = imp(URLS[0]).catch(function () { return imp(URLS[1]); }).then(function (m) { THREE = m; return m; }, function (e) { loading = null; throw e; });
		return loading;
	}
	var REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
	var M = 18;    // squares per metre (a 5.5 cm square): room furniture is sized in metres * M

	var ROOMS = [{ id: "club", name: "Chess club" }, { id: "tournament", name: "Tournament hall" }, { id: "park", name: "Park table" },
		{ id: "home", name: "Living room" }, { id: "space", name: "Space" }, { id: "runes", name: "Rune hall" }, { id: "arena", name: "Battle arena" }, { id: "splinterlands", name: "Splinterlands arena" }, { id: "screens", name: "Video call fans" }, { id: "dark", name: "Plain (fastest)" }];
	/* Pieces that already have a real 3D model in the "Fantasy armies 3D" set (one or two are added a day; see
	   tool_apps_src/chess/fantasy3d/README.md). The others use their picture figure until theirs is made. */
	var MODELS3D = ["wN", "wK", "wQ", "wB", "wR", "wP", "bK", "bQ", "bB", "bN", "bR", "bP"];
	var SETS = [{ id: "wood", name: "Wood" }, { id: "marble", name: "Marble" }, { id: "glass", name: "Glass" }, { id: "tournament", name: "Tournament" }, { id: "fantasy", name: "Fantasy armies" }, { id: "splinterlands", name: "Splinterlands" }, { id: "splinterlands3d", name: "Splinterlands 3D" }, { id: "fantasy3d", name: MODELS3D.length >= 12 ? "Fantasy armies 3D" : "Fantasy armies 3D (" + MODELS3D.length + " of 12 done)" }];

	function tex(w, h, draw) { var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
	function std(col, rough, extra) { var o = { color: col, roughness: rough === undefined ? 0.85 : rough, metalness: 0 }; if (extra) for (var k in extra) o[k] = extra[k]; return new THREE.MeshStandardMaterial(o); }
	function box(g, w, h, d, mat, x, y, z, shadow) { var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if (shadow) { m.castShadow = true; m.receiveShadow = true; } g.add(m); return m; }
	function cyl(g, rt, rb, h, mat, x, y, z, seg) { var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 24), mat); m.position.set(x, y, z); g.add(m); return m; }
	function disposeTree(o) { o.traverse(function (x) { if (x.geometry && !x.geometry.userData.keep) x.geometry.dispose(); if (x.material && !x.material.userData.keep) { (Array.isArray(x.material) ? x.material : [x.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); }); } }); }
	function rng(seed) { var a = seed || 12345; return function () { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; }; }
	function noiseTex(base, vary, lines, seed) {   // wood grain / marble veins on a small canvas
		var r = rng(seed);
		return tex(256, 256, function (c, w, h) {
			c.fillStyle = base; c.fillRect(0, 0, w, h);
			for (var i = 0; i < lines; i++) {
				c.strokeStyle = vary[(r() * vary.length) | 0]; c.globalAlpha = 0.18 + r() * 0.35; c.lineWidth = 0.6 + r() * 2.2;
				c.beginPath(); var y = r() * h, x = 0; c.moveTo(x, y);
				while (x < w) { x += 12 + r() * 20; y += (r() - 0.5) * 9; c.lineTo(x, y); }
				c.stroke();
			}
			c.globalAlpha = 1;
		});
	}

	/* ---------- piece sets ---------- */
	function setLook(id) {
		if (id === "marble") return { light: "#e9e4dc", dark: "#3f4a4f", lightV: ["#b9b3aa", "#d3cdc4"], darkV: ["#6f7b80", "#24292c"], frame: "#2c2622", frameV: ["#46392f"], coord: "#d9d3c7",
			w: { color: "#f3efe8", roughness: 0.25, metalness: 0.05 }, b: { color: "#202426", roughness: 0.25, metalness: 0.05 }, accW: "#bdb6aa", accB: "#55606a" };
		if (id === "glass") return { light: "#c9dcea", dark: "#3e5f7a", lightV: ["#e4eff8"], darkV: ["#2d4a62"], frame: "#20303e", frameV: ["#2f4558"], coord: "#cfe4f5",
			w: { color: "#eaf6ff", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.62 }, b: { color: "#1e3a5c", roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.7 }, accW: "#9fd2ff", accB: "#79b8ff" };
		if (id === "fantasy3d") return Object.assign(setLook("fantasy"), { models: true, rig: "fantasy3d-rig" });   // rigged copies: they walk and fight (fantasy3d/rig/)
		// Splinterlands 3D: real 3D figures made with Microsoft TRELLIS (MIT) from the Splinterlands card art (mes.fm/chess/img/splinterlands3d/<key>.glb)
		if (id === "splinterlands3d") return Object.assign(setLook("splinterlands"), { models: true, modelDir: "splinterlands3d" });
		// Splinterlands: the official card art (Life army vs Death army), used with permission from Splinterlands (@clayboyn, 2026-11)
		if (id === "splinterlands") return Object.assign(setLook("fantasy"), { light: "#d9c391", dark: "#6a557a", lightV: ["#cdb684", "#e3cfa0"], darkV: ["#5e4b6e", "#77628a"], frame: "#3a1f4a", frameV: ["#2a1438", "#d4a63a", "#4a2a5c"], coord: "#f2d27a",
			w: { color: "#f2e5b8", roughness: 0.35, metalness: 0.5 }, b: { color: "#4b1f5c", roughness: 0.35, metalness: 0.45 }, accW: "#f2d27a", accB: "#8a4fb0", sprites: true, sprDir: "splinterlands", sprAr: 1 });
		if (id === "fantasy") return { light: "#a89d89", dark: "#3f434b", lightV: ["#a69b88", "#cfc6b5", "#9b9080"], darkV: ["#3a3d44", "#5c606a", "#2e3036"], frame: "#3a2416", frameV: ["#24150b", "#5a3a22", "#2c1a0e"], coord: "#7fe3ff",
			w: { color: "#d8c690", roughness: 0.35, metalness: 0.55 }, b: { color: "#5b1e22", roughness: 0.35, metalness: 0.45 }, accW: "#e8d9a8", accB: "#7a2a2e", sprites: true };
		if (id === "tournament") return { light: "#eeeed2", dark: "#769656", lightV: [], darkV: [], frame: "#f5f3ea", frameV: [], coord: "#4b5d3a",
			w: { color: "#f5f1e6", roughness: 0.45, metalness: 0 }, b: { color: "#161616", roughness: 0.45, metalness: 0 }, accW: "#d8d2c0", accB: "#3a3a3a" };
		return { light: "#e6c79a", dark: "#8a5a34", lightV: ["#d4b07c", "#c79f6a"], darkV: ["#6e4424", "#a06a3e"], frame: "#5a3418", frameV: ["#3f230f", "#73441f"], coord: "#f1dcb8",
			w: { color: "#efe2c6", roughness: 0.5, metalness: 0 }, b: { color: "#2a1a10", roughness: 0.45, metalness: 0 }, accW: "#c9b48c", accB: "#5a3a22" };
	}

	/* ---------- piece geometry (built once, shared by every piece) ---------- */
	var GEO = null;
	function arc(pts, cy, r, a0, a1, n) { for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; pts.push([Math.max(0.0001, r * Math.cos(a)), cy + r * Math.sin(a)]); } }
	function lathe(pts) { var g = new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 40); g.computeVertexNormals(); g.userData.keep = true; return g; }
	function basePts(rb, top) {   // shared foot: a flat bottom, a rounded plinth and a collar
		return [[0.0001, 0], [rb, 0], [rb, 0.05], [rb - 0.02, 0.075], [rb * 0.92, 0.1], [rb * 0.78, 0.13], [rb * 0.7, top]];
	}
	function buildGeo() {
		var g = {}, p;
		p = basePts(0.3, 0.15).concat([[0.16, 0.2], [0.12, 0.3], [0.1, 0.38], [0.17, 0.4], [0.17, 0.425], [0.1, 0.44]]);
		arc(p, 0.53, 0.12, -Math.PI / 2 + 0.55, Math.PI / 2, 10); p.push([0.0001, 0.65]);
		g.P = lathe(p);
		p = basePts(0.33, 0.16).concat([[0.2, 0.22], [0.16, 0.42], [0.15, 0.56], [0.2, 0.58], [0.2, 0.61], [0.13, 0.63]]);
		arc(p, 0.74, 0.13, -Math.PI / 2 + 0.3, Math.PI / 2 - 0.5, 10); p.push([0.03, 0.87]); arc(p, 0.9, 0.035, -Math.PI / 2, Math.PI / 2, 5);
		g.B = lathe(p);
		p = basePts(0.34, 0.16).concat([[0.23, 0.22], [0.2, 0.5], [0.24, 0.55], [0.25, 0.62], [0.25, 0.7], [0.0001, 0.7]]);
		g.R = lathe(p);
		g.Rc = new THREE.BoxGeometry(0.11, 0.1, 0.1); g.Rc.userData.keep = true;
		p = basePts(0.36, 0.17).concat([[0.22, 0.24], [0.15, 0.55], [0.14, 0.72], [0.22, 0.75], [0.22, 0.78], [0.15, 0.8], [0.2, 0.92], [0.21, 0.95], [0.0001, 0.95]]);
		g.Q = lathe(p);
		g.Qb = new THREE.SphereGeometry(0.04, 12, 8); g.Qb.userData.keep = true;
		g.Qt = new THREE.SphereGeometry(0.06, 16, 10); g.Qt.userData.keep = true;
		p = basePts(0.37, 0.17).concat([[0.23, 0.24], [0.16, 0.58], [0.15, 0.76], [0.23, 0.79], [0.23, 0.82], [0.16, 0.84], [0.2, 0.98], [0.21, 1.0], [0.12, 1.03], [0.0001, 1.04]]);
		g.K = lathe(p);
		g.Kv = new THREE.BoxGeometry(0.06, 0.22, 0.06); g.Kv.userData.keep = true;
		g.Kh = new THREE.BoxGeometry(0.17, 0.06, 0.06); g.Kh.userData.keep = true;
		g.Bs = new THREE.BoxGeometry(0.2, 0.018, 0.06); g.Bs.userData.keep = true;
		g.Nb = lathe(basePts(0.33, 0.24).concat([[0.2, 0.26], [0.0001, 0.26]]));
		// the knight's head: a side silhouette (forward = +x) extruded and bevelled
		var s = new THREE.Shape(), H = [[-0.22, 0.24], [0.18, 0.24], [0.12, 0.36], [0.1, 0.47], [0.24, 0.56], [0.33, 0.64], [0.32, 0.7], [0.26, 0.74], [0.1, 0.86],
			[0.06, 0.95], [-0.01, 1.0], [-0.06, 0.92], [-0.18, 0.84], [-0.25, 0.68], [-0.27, 0.5], [-0.25, 0.36]];
		s.moveTo(H[0][0], H[0][1]); for (var i = 1; i < H.length; i++) s.lineTo(H[i][0], H[i][1]); s.closePath();
		var kn = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3, curveSegments: 6 });
		kn.translate(0, 0, -0.08); kn.computeVertexNormals(); kn.userData.keep = true;
		g.Nh = kn;
		g.Ne = new THREE.SphereGeometry(0.025, 8, 6); g.Ne.userData.keep = true;
		return g;
	}
	/* "Fantasy armies": each piece is an AI-painted figure (mes.fm/chess/img/fantasy/<w|b><K|Q|R|B|N|P>.png, 512 x 640, transparent,
	   feet at the bottom centre) on a plane that turns to face the camera (and leans back a little when the camera is high), standing on a
	   small metal base in the side's colour. The textures load once and are shared. */
	var SPR = {}, SPR_H = { K: 1.32, Q: 1.26, R: 1.12, B: 1.22, N: 1.18, P: 0.92 }, sprGeo = {};
	function sprMat(key, onload, dir) {
		dir = dir || "fantasy"; var ck = dir + "/" + key;
		if (SPR[ck]) return SPR[ck];
		var url = (window.MES_CHESS_IMG || "/chess/img/") + dir + "/" + key + ".png?v=1";
		var t = new THREE.TextureLoader().load(url, function () { onload && onload(); });
		t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
		var m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.42 });
		m.userData.keep = true;
		var d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t, alphaTest: 0.35 }); d.userData.keep = true;
		return (SPR[ck] = { m: m, d: d });
	}
	function makeSprite(type, mats) {
		var white = type === type.toUpperCase(), t = type.toUpperCase(), g = new THREE.Group(), h = SPR_H[t];
		var base = new THREE.Mesh(sprGeo.base || (sprGeo.base = (function () { var b = new THREE.CylinderGeometry(0.34, 0.37, 0.07, 32); b.translate(0, 0.035, 0); b.userData.keep = true; return b; })()), white ? mats.w : mats.b);
		base.castShadow = true; base.receiveShadow = true; g.add(base);
		var ar = mats.sprAr || 0.8, gk = t + ar; if (ar !== 0.8) h *= ({ K: 0.98, Q: 0.92, R: 0.86, B: 0.9, N: 0.9, P: 0.92 })[t];   // square card art (Splinterlands): kept inside its square so the rows are not crowded
		var geo = sprGeo[gk] || (sprGeo[gk] = (function () { var p = new THREE.PlaneGeometry(h * ar, h); p.translate(0, h / 2, 0); p.userData.keep = true; return p; })());
		var s = sprMat((white ? "w" : "b") + t, mats.redraw, mats.sprDir), pl = new THREE.Mesh(geo, s.m);
		pl.customDepthMaterial = s.d; pl.castShadow = true; pl.position.y = 0.05; pl.rotation.order = "YXZ"; pl.userData.bb = true;
		g.add(pl); g.userData.bb = pl; g.userData.type = type;
		return g;
	}
	/* "Fantasy armies 3D (in progress)": real 3D figures made with Microsoft TRELLIS (MIT) from the same pictures
	   (mes.fm/chess/img/fantasy3d/<key>.glb). They are added one or two at a time; a piece with no model yet uses its picture figure.
	   The files are plain GLBs (one mesh: positions, UVs, indices, one PNG texture), read by the small parser below. */
	var M3 = {};
	function parseGlb(buf) {
		var dv = new DataView(buf), jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
		var bin = 20 + jl + 8;
		function view(i) { var v = j.bufferViews[i]; return { off: bin + (v.byteOffset || 0), len: v.byteLength }; }
		function acc(i) {
			var a = j.accessors[i], v = view(a.bufferView), n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] * a.count, o = v.off + (a.byteOffset || 0);
			var T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
			return new T(buf.slice(o, o + n * T.BYTES_PER_ELEMENT));
		}
		var pr = j.meshes[0].primitives[0], img = null, rig = null;
		if (j.skins && pr.attributes.JOINTS_0 !== undefined) {   // a rigged figure (fantasy3d/rig/rig.py): bones = nodes listed by the skin
			var jn = j.skins[0].joints;
			rig = { names: jn.map(function (n) { return j.nodes[n].name; }), pos: jn.map(function (n) { return j.nodes[n].translation || [0, 0, 0]; }),
				parent: jn.map(function (n) { var p = -1; jn.forEach(function (m, k) { if ((j.nodes[m].children || []).indexOf(n) >= 0) p = k; }); return p; }),
				ex: (j.asset && j.asset.extras) || {}, ji: acc(pr.attributes.JOINTS_0), jw: acc(pr.attributes.WEIGHTS_0) };
		}
		var mt = j.materials && j.materials[pr.material], tx = mt && mt.pbrMetallicRoughness && mt.pbrMetallicRoughness.baseColorTexture;
		if (tx) { var im = j.images[j.textures[tx.index].source || 0], iv = view(im.bufferView); img = new Blob([new Uint8Array(buf, iv.off, iv.len)], { type: im.mimeType || "image/png" }); }
		return { pos: acc(pr.attributes.POSITION), uv: pr.attributes.TEXCOORD_0 !== undefined ? acc(pr.attributes.TEXCOORD_0) : null, idx: acc(pr.indices), img: img, rig: rig };
	}
	function model3d(key, dir) {
		dir = dir || "fantasy3d"; var mk = dir + "/" + key;
		if (M3[mk]) return M3[mk];
		var url = (window.MES_CHESS_IMG || "/chess/img/") + dir + "/" + key + ".glb?v=" + (dir === "fantasy3d-rig" ? RIG_V : 3);
		return (M3[mk] = fetch(url).then(function (r) { if (!r.ok) throw new Error("model " + r.status); return r.arrayBuffer(); }).then(function (buf) {
			var d = parseGlb(buf), g = new THREE.BufferGeometry();
			g.setAttribute("position", new THREE.BufferAttribute(d.pos, 3));
			if (d.uv) g.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
			g.setIndex(new THREE.BufferAttribute(d.idx, 1));
			g.computeVertexNormals(); g.computeBoundingBox();
			var bb = g.boundingBox, s = 1 / (bb.max.y - bb.min.y);       // height 1, feet at y = 0, centred
			if (d.rig) {   // already in that shape (the bones are placed for it)
				var n4 = d.rig.ji.length, si = new Uint16Array(n4), sw = new Float32Array(n4);
				for (var q = 0; q < n4; q++) { si[q] = d.rig.ji[q]; sw[q] = d.rig.jw[q] / 255; }
				g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
				g.userData.wide = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z); g.userData.rig = d.rig; delete d.rig.ji; delete d.rig.jw;
			} else { g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); g.scale(s, s, s); g.userData.wide = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * s; }
			g.userData.keep = true;
			var m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, color: "#ffffff" }); m.userData.keep = true;
			if (!d.img) return { g: g, m: m };
			return createImageBitmap(d.img).then(function (bmp) {
				var t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
				m.map = t; m.emissive = new THREE.Color("#ffffff"); m.emissiveMap = t; m.emissiveIntensity = 0.3; m.needsUpdate = true; return { g: g, m: m };
			});
		}).catch(function (e) { delete M3[mk]; throw e; }));
	}
	function makeModel(type, mats) {
		var white = type === type.toUpperCase(), t = type.toUpperCase(), key = (white ? "w" : "b") + t, g = new THREE.Group();
		g.userData.type = type;
		var stand = makeSprite(type, mats);            // the picture figure stands in until the model has loaded (and if it fails)
		g.add(stand);
		var dir = mats.modelDir;
		(mats.rig ? model3d(key, mats.rig).catch(function () { return model3d(key, dir); }) : model3d(key, dir)).then(function (md) {   // the still figure if the rigged one fails
			var o = md.g.userData.rig ? skinned(md, g) : new THREE.Mesh(md.g, md.m), h = SPR_H[t] * 1.02;
			if (mats.modelDir) h = Math.min(h * 0.92, 0.98 / Math.max(0.5, md.g.userData.wide || 1));   // Splinterlands models: wide figures (golems, horses) are kept inside their square
			o.scale.set(h, h, h); o.castShadow = true; o.receiveShadow = true;
			g.remove(stand); delete g.userData.bb; if (white) o.rotation.y = Math.PI;   // each army faces the other one (the models' front is +Z)
			g.userData.restYaw = white ? Math.PI : 0;
			g.add(o);
			mats.redraw && mats.redraw();
		}, function () { /* keep the picture figure */ });
		g.userData.bb = stand.userData.bb;
		return g;
	}
	/* Rigged figures (Fantasy armies 3D): a SkinnedMesh with its own bones per piece (geometry and texture shared). g.userData.rig
	   = { b: name -> bone, rest: name -> rest position, kind: "human" | "horse", fwd: which way the model looks (0 = +Z, pi/2 = +X) }. */
	var RIG_V = 1;
	function skinned(md, g) {
		var R = md.g.userData.rig, bones = R.names.map(function (n, i) { var b = new THREE.Bone(); b.name = n; b.position.fromArray(R.pos[i]); return b; });
		bones.forEach(function (b, i) { if (R.parent[i] >= 0) bones[R.parent[i]].add(b); });
		var o = new THREE.SkinnedMesh(md.g, md.m); o.add(bones[0]); o.bind(new THREE.Skeleton(bones)); o.frustumCulled = false;
		var bm = {}, rest = {}; bones.forEach(function (b) { bm[b.name] = b; rest[b.name] = b.position.clone(); });
		g.userData.rig = { b: bm, rest: rest, kind: R.ex.kind || "human", fwd: R.ex.fwd || 0, type: g.userData.type.toUpperCase() };
		return o;
	}
	/* Poses: bone -> [x, y, z] turns (radians, in the figure's own frame: +Z forward, so -x lifts a limb forward). The horse looks
	   along +X, so it pitches about z. Attacks are keyframes [time 0..1, pose], eased from one to the next. */
	var POSE = {
		swing1: { armR: [-2.4, 0, 0], foreR: [-0.4, 0, 0], handR: [-0.3, 0, 0], chest: [-0.12, 0, 0], spine: [-0.05, 0, 0], armL: [0.2, 0, 0] },
		swing2: { armR: [-1.1, 0, 0], handR: [1.0, 0, 0], chest: [0.25, 0, 0], spine: [0.12, 0, 0], legR: [-0.35, 0, 0], shinR: [0.3, 0, 0], armL: [-0.3, 0, 0], hipsZ: 0.05 },
		cast1: { armR: [-1.9, 0, 0.25], foreR: [-0.3, 0, 0], armL: [-1.9, 0, -0.25], foreL: [-0.3, 0, 0], chest: [-0.15, 0, 0], head: [-0.15, 0, 0] },
		cast2: { armR: [-1.35, 0, 0.1], handR: [0.7, 0, 0], armL: [-1.35, 0, -0.1], chest: [0.2, 0, 0], spine: [0.08, 0, 0], hipsZ: 0.03 },
		punch1: { armR: [0.7, 0, 0], foreR: [-0.9, 0, 0], chest: [0, 0.35, 0], spine: [0, 0.1, 0] },
		punch2: { armR: [-1.45, 0, 0], foreR: [-0.1, 0, 0], chest: [0.15, -0.35, 0], spine: [0.05, -0.1, 0], legR: [-0.3, 0, 0], shinR: [0.25, 0, 0], hipsZ: 0.06 },
		hatk1: { horse: [0, 0, 0.3], fleg: [0, 0, 0.6], fshin: [0, 0, -0.6], hneck: [0, 0, 0.25], rider: [0, 0, 0.15], rarm: [0, 0, -0.5], tail: [0, 0, -0.3] },
		hatk2: { horse: [0, 0, -0.08], fleg: [0, 0, -0.3], hneck: [0, 0, -0.2], hhead: [0, 0, -0.2], rider: [0, 0, -0.3], rarm: [0, 0, 1.1] },
		hit: { chest: [0.4, 0, 0], spine: [0.15, 0, 0], head: [0.35, 0, 0], armR: [-0.7, 0, 0.3], armL: [-0.7, 0, -0.3] },
		hhit: { horse: [0, 0, 0.4], hneck: [0, 0, 0.3], fleg: [0, 0, 0.5], rider: [0, 0, 0.25], rhead: [0, 0, 0.2] }
	};
	var ATTACK = { K: ["swing1", "swing2"], P: ["swing1", "swing2"], Q: ["cast1", "cast2"], B: ["cast1", "cast2"], R: ["punch1", "punch2"], N: ["hatk1", "hatk2"] };
	function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }
	function pace(k) { var a = 0.18, c = 2 * a * (1 - a); return k < a ? k * k / c : k > 1 - a ? 1 - (1 - k) * (1 - k) / c : (k - a / 2) / (1 - a); }   // steady walk, soft start and stop
	function addPose(acc, P, w) { if (!P || !w) return; for (var n in P) { var v = P[n]; if (typeof v === "number") acc[n] = (acc[n] || 0) + v * w; else { var a = acc[n] || (acc[n] = [0, 0, 0]); a[0] += v[0] * w; a[1] += v[1] * w; a[2] += v[2] * w; } } }
	/* keys = [[t, poseName or null], ...]: the pose at time k, eased between the keys */
	function keyed(acc, keys, k) {
		for (var i = 0; i < keys.length - 1; i++) if (k <= keys[i + 1][0] || i === keys.length - 2) {
			var a = keys[i], b = keys[i + 1], u = ease(Math.max(0, Math.min(1, (k - a[0]) / Math.max(1e-6, b[0] - a[0]))));
			addPose(acc, POSE[a[1]], 1 - u); addPose(acc, POSE[b[1]], u); return;
		}
	}
	function walkPose(acc, R, ph, amt) {
		if (!amt) return;
		var s = Math.sin(ph), c = Math.cos(ph);
		if (R.kind === "horse") addPose(acc, { horse: [0, 0, 0.1 * s], fleg: [0, 0, 0.35 * s], fshin: [0, 0, -0.4 * Math.max(0, s)], hleg: [0, 0, -0.2 * s], hneck: [0, 0, 0.12 * c], tail: [0.25 * s, 0, 0], rider: [0, 0, -0.06 * s], hipsY: 0 }, amt);
		else addPose(acc, { legR: [-0.45 * s, 0, 0], legL: [0.45 * s, 0, 0], shinR: [0.55 * Math.max(0, s), 0, 0], shinL: [0.55 * Math.max(0, -s), 0, 0],
			armR: [0.22 * s, 0, 0], armL: [-0.25 * s, 0, 0], spine: [0.04, 0, 0.04 * s], chest: [0, 0.07 * s, 0], hipsY: 0.014 * Math.abs(s) }, amt);
	}
	function applyPose(R, acc) {
		for (var n in R.b) { var b = R.b[n], a = acc[n]; b.position.copy(R.rest[n]); if (a) b.rotation.set(a[0], a[1], a[2]); else b.rotation.set(0, 0, 0); }
		var h = R.b.hips; if (h) { h.position.y += acc.hipsY || 0; h.position.z += acc.hipsZ || 0; }
	}
	function wrapA(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
	/* A rigged move: turn to face the way, walk there (a knight leaps), fight if it takes a piece, step in, turn back.
	   Returns the times (seconds) of each part; the victim falls at a.hit. */
	function rigPlan(a, cap) {
		var dx = sqX(a.to) - sqX(a.from), dz = sqZ(a.to) - sqZ(a.from), L = Math.hypot(dx, dz), knight = a.type === "N";
		a.dx = dx / (L || 1); a.dz = dz / (L || 1); a.L = L;
		a.stop = cap ? Math.max(0, L - 0.62) : L;
		var tt = 0.22, tw = knight ? 0.55 + 0.05 * L : Math.min(1.9, 0.4 + 0.26 * a.stop), ta = cap ? 0.85 : 0, ts = cap ? 0.32 : 0, tb = 0.3;
		a.T = [tt, tw, ta, ts, tb]; a.dur = (tt + tw + ta + ts + tb) * 1000;
		a.hit = a.t0 + (tt + tw + ta * 0.5) * 1000;
		var g = a.m, R = g.userData.rig, fwd = R ? R.fwd : (knight ? Math.PI / 2 : 0), rest = g.userData.restYaw || 0;
		a.yaw = wrapA(Math.atan2(a.dx, a.dz) - fwd - rest);
	}
	function rigStep(a, now) {
		var g = a.m, R = g.userData.rig, t = Math.max(0, (now - a.t0) / 1000), T = a.T, acc = {}, d = 0, yaw = 0, hop = 0, k;
		var e1 = T[0], e2 = e1 + T[1], e3 = e2 + T[2], e4 = e3 + T[3], e5 = e4 + T[4];
		if (t < e1) yaw = a.yaw * ease(t / e1);
		else if (t < e2) {
			k = (t - e1) / T[1]; var u = a.type === "N" ? ease(k) : pace(k); d = a.stop * u; yaw = a.yaw;
			if (a.type === "N") hop = 0.9 * Math.sin(Math.PI * u);
			if (R) walkPose(acc, R, d / 0.42 * Math.PI + (a.type === "N" ? k * 6 : 0), Math.min(1, k * 5, (1 - k) * 5));
		} else if (t < e3) { d = a.stop; yaw = a.yaw; if (R && ATTACK[R.type]) { var A = ATTACK[R.type]; keyed(acc, [[0, null], [0.4, A[0]], [0.56, A[1]], [0.74, A[1]], [1, null]], (t - e2) / T[2]); } }
		else if (t < e4) { k = (t - e3) / T[3]; d = a.stop + (a.L - a.stop) * ease(k); yaw = a.yaw; if (R) walkPose(acc, R, k * Math.PI * 2, Math.sin(Math.PI * k)); }
		else { d = a.L; yaw = a.yaw * (1 - ease(Math.min(1, (t - e4) / T[4]))); }
		g.position.set(sqX(a.from) + a.dx * d, hop, sqZ(a.from) + a.dz * d);
		g.rotation.y = yaw;
		if (R) applyPose(R, acc);
		return t < e5;
	}
	/* the taken piece: knocked back as the blow lands, then sinks into the board */
	function dieStep(v, now) {
		var g = v.m, R = g.userData.rig, t = (now - v.t0) / 1000;
		if (t < 0) return true;
		var acc = {}, k = Math.min(1, t / 0.25), sink = Math.max(0, t - 0.45) / 0.6;
		if (R) addPose(acc, POSE[R.kind === "horse" ? "hhit" : "hit"], ease(k)), applyPose(R, acc);
		g.position.set(sqX(v.s) + v.dx * 0.12 * ease(k), -1.25 * ease(Math.min(1, sink)), sqZ(v.s) + v.dz * 0.12 * ease(k));
		g.rotation.set(0, 0, 0); g.rotateOnWorldAxis(new THREE.Vector3(v.dz, 0, -v.dx), 0.45 * ease(k) + 0.6 * ease(Math.min(1, sink)));
		return t < 1.1;
	}
	function makePiece(type, mats) {
		if (mats.models && (mats.modelDir || MODELS3D.indexOf((type === type.toUpperCase() ? "w" : "b") + type.toUpperCase()) >= 0)) return makeModel(type, mats);
		if (mats.sprites) return makeSprite(type, mats);
		var white = type === type.toUpperCase(), t = type.toUpperCase(), mat = white ? mats.w : mats.b, acc = white ? mats.accW : mats.accB, g = new THREE.Group(), G = GEO;
		function add(geo, m, x, y, z) { var o = new THREE.Mesh(geo, m || mat); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; }
		if (t === "N") {
			add(G.Nb);
			var h = add(G.Nh, null, 0, 0.02, 0);
			h.rotation.y = Math.PI / 2;      // forward (+x of the shape) -> -z: toward Black's side
			add(G.Ne, acc, -0.105, 0.82, -0.18); add(G.Ne, acc, 0.105, 0.82, -0.18);
			if (!white) g.rotation.y = Math.PI;
		} else {
			add(G[t]);
			if (t === "R") for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3, c = add(G.Rc, null, Math.cos(a) * 0.19, 0.74, Math.sin(a) * 0.19); c.rotation.y = -a; }
			if (t === "Q") { for (var j = 0; j < 8; j++) { var b = j * Math.PI / 4; add(G.Qb, null, Math.cos(b) * 0.19, 0.97, Math.sin(b) * 0.19); } add(G.Qt, acc, 0, 1.01, 0); }
			if (t === "K") { add(G.Kv, acc, 0, 1.15, 0); add(G.Kh, acc, 0, 1.17, 0); }
			if (t === "B") { var sl = add(G.Bs, acc, 0, 0.79, 0); sl.rotation.z = 0.6; sl.rotation.y = white ? 0 : Math.PI; }
		}
		g.userData.type = type;
		return g;
	}

	/* ---------- the view ---------- */
	function create(container) {
		return load().then(function () {
			var t = document.createElement("canvas");
			if (!(t.getContext("webgl2") || t.getContext("webgl"))) throw new Error("WebGL is switched off in this browser");
			if (!GEO) GEO = buildGeo();
			return new View(container);
		});
	}
	function sqX(s) { return (s & 7) - 3.5; }
	function sqZ(s) { return 3.5 - (s >> 3); }

	function View(el) {
		this.el = el;
		var R = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
		R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
		R.domElement.className = "ch-cv3";
		R.domElement.style.width = "100%"; R.domElement.style.height = "100%"; R.domElement.style.display = "block";
		el.appendChild(R.domElement);
		this.scene = new THREE.Scene();
		this.cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 900);
		this.cur = { eye: new THREE.Vector3(0, 9, 11), look: new THREE.Vector3(0, 0, 0.3), up: new THREE.Vector3(0, 1, 0) };
		this.camMode = "auto"; this.zoomF = 1; this.free = { yaw: 0, pitch: 0 }; this.orb = { th: Math.PI / 2, ph: 0.75, d: 13 };
		this.flip = false; this.coords = true; this.setId = "wood"; this.roomName = "club";
		this.ray = new THREE.Raycaster();
		this.scene.add(new THREE.HemisphereLight("#fff6e8", "#2a2018", 0.75));
		var key = this.key = new THREE.DirectionalLight("#fff3dd", 1.7);
		key.position.set(-5, 14, 7); key.castShadow = true;
		key.shadow.mapSize.set(2048, 2048);
		var sc = key.shadow.camera; sc.left = -7; sc.right = 7; sc.top = 7; sc.bottom = -7; sc.near = 1; sc.far = 40; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
		this.scene.add(key); this.scene.add(key.target);
		this.boardG = new THREE.Group(); this.scene.add(this.boardG);
		this.markG = new THREE.Group(); this.scene.add(this.markG);
		this.pieceG = new THREE.Group(); this.scene.add(this.pieceG);
		this.pieces = new Array(64); this.moves = []; this.pos = null;
		this.w = 300; this.h = 300; this.raf = 0; this.anims = []; this.dying = [];
		this.buildMats(); this.buildBoard(); this.buildMarkers();
		this.setRoom("club");
	}
	View.prototype.buildMats = function () {
		var L = setLook(this.setId), keep = function (m) { m.userData.keep = true; return m; }, pc = this.pieceCols;
		if (pc) {   // the player's own piece colours (easier to see than ivory on a light board)
			L = Object.assign({}, L, { w: Object.assign({}, L.w, { color: pc[0] }), b: Object.assign({}, L.b, { color: pc[1] }) });
			if (L.w.map) delete L.w.map; if (L.b.map) delete L.b.map;
		}
		if (this.mats) ["w", "b", "accW", "accB"].forEach(function (k) { this.mats[k].dispose(); }, this);
		this.look = L;
		this.mats = { w: keep(new THREE.MeshStandardMaterial(L.w)), b: keep(new THREE.MeshStandardMaterial(L.b)), accW: keep(std(L.accW, 0.4)), accB: keep(std(L.accB, 0.4)) };
		var self = this; this.mats.sprites = !!L.sprites; this.mats.models = !!L.models; this.mats.sprDir = L.sprDir || ""; this.mats.sprAr = L.sprAr || 0; this.mats.modelDir = L.modelDir || ""; this.mats.rig = L.rig || ""; this.mats.redraw = function () { self.render(); };
	};
	View.prototype.buildBoard = function () {
		var L = this.look, g = this.boardG, coords = this.coords;
		this.roomAnims = this.roomAnims || [];
		while (g.children.length) { var c0 = g.children.pop(); disposeTree(c0); }
		var B = 0.6, N = 8 + 2 * B, px = 1024, sq = px / N, bp = B * sq;
		var light = L.lightV.length ? noiseTex(L.light, L.lightV, 60, 3) : null, dark = L.darkV.length ? noiseTex(L.dark, L.darkV, 60, 7) : null;
		var frameT = L.frameV.length ? noiseTex(L.frame, L.frameV, 80, 11) : null;
		var t = tex(px, px, function (c, w) {
			if (frameT) { c.drawImage(frameT.image, 0, 0, w, w); c.fillStyle = "rgba(0,0,0,0.12)"; c.fillRect(0, 0, w, w); } else { c.fillStyle = L.frame; c.fillRect(0, 0, w, w); }
			for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) {
				var isLight = (r + f) % 2 === 1, x = bp + f * sq, y = bp + (7 - r) * sq, src = isLight ? light : dark;
				if (src) c.drawImage(src.image, (f * 37) % 128, (r * 53) % 128, 128, 128, x, y, sq + 0.5, sq + 0.5);
				else { c.fillStyle = isLight ? L.light : L.dark; c.fillRect(x, y, sq + 0.5, sq + 0.5); }
			}
			c.strokeStyle = "rgba(0,0,0,0.45)"; c.lineWidth = 3; c.strokeRect(bp, bp, 8 * sq, 8 * sq);
			if (coords) {
				c.fillStyle = L.coord; c.font = "700 " + Math.round(bp * 0.5) + "px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
				var F = "abcdefgh";
				for (var i = 0; i < 8; i++) {
					var cx = bp + (i + 0.5) * sq, cy = bp + (7 - i + 0.5) * sq;
					c.fillText(F[i], cx, w - bp / 2);
					c.fillText(String(i + 1), bp / 2, cy);
					c.save(); c.translate(cx, bp / 2); c.rotate(Math.PI); c.fillText(F[i], 0, 0); c.restore();
					c.save(); c.translate(w - bp / 2, cy); c.rotate(Math.PI); c.fillText(String(i + 1), 0, 0); c.restore();
				}
			}
		});
		[light, dark, frameT].forEach(function (x) { if (x) x.dispose(); });
		var top = new THREE.Mesh(new THREE.PlaneGeometry(N, N), std("#ffffff", this.setId === "marble" || this.setId === "glass" ? 0.3 : 0.6, { map: t }));
		top.rotation.x = -Math.PI / 2; top.receiveShadow = true; g.add(top);
		var side = std(L.frame, 0.6);
		box(g, N, 0.32, N, side, 0, -0.165, 0, true);
	};
	View.prototype.buildMarkers = function () {
		var mk = function (col, op) { var m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false }); m.userData.keep = true; return m; };
		var sqG = new THREE.PlaneGeometry(1, 1); sqG.userData.keep = true;
		this.mk = {
			sq: sqG, dot: (function () { var d = new THREE.CircleGeometry(0.15, 24); d.userData.keep = true; return d; })(),
			ring: (function () { var d = new THREE.RingGeometry(0.4, 0.48, 32); d.userData.keep = true; return d; })(),
			last: mk("#f6d743", 0.42), sel: mk("#3cb371", 0.55), tgt: mk("#103a20", 0.45),
			chk: (function () {
				var t = tex(128, 128, function (c, w, h) { var gr = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(255,40,40,0.95)"); gr.addColorStop(0.6, "rgba(255,0,0,0.45)"); gr.addColorStop(1, "rgba(255,0,0,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
				var m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }); m.userData.keep = true; return m;
			})()
		};
	};
	View.prototype.markers = function (p) {
		var g = this.markG, K = this.mk;
		while (g.children.length) g.remove(g.children[g.children.length - 1]);
		function put(geo, mat, s, y) { var m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(sqX(s), y || 0.004, sqZ(s)); m.renderOrder = 2; g.add(m); return m; }
		if (p.last) { if (p.last.f >= 0) put(K.sq, K.last, p.last.f); if (p.last.t >= 0) put(K.sq, K.last, p.last.t); }
		if (p.sel >= 0) put(K.sq, K.sel, p.sel, 0.006);
		if (p.check >= 0) { var c = put(K.sq, K.chk, p.check, 0.008); c.scale.set(1.25, 1.25, 1); }
		(p.targets || []).forEach(function (s) { put(p.b[s] ? K.ring : K.dot, K.tgt, s, 0.01); });
	};

	/* position: keep the meshes that did not move, slide the one that moved */
	View.prototype.setPosition = function (p) {
		p = p || {}; var b = p.b || [], old = this.pieces, next = new Array(64), used = [], self = this, i;
		var flipChanged = !!p.flip !== this.flip; this.flip = !!p.flip;
		function take(s) { var m = old[s]; if (m && used.indexOf(m) < 0) { used.push(m); return m; } return null; }
		function placeAt(m, s) { m.position.set(sqX(s), 0, sqZ(s)); m.rotation.set(0, 0, 0); if (m.userData.rig) applyPose(m.userData.rig, {}); }
		var rigged = !!this.mats.rig, now = performance.now(), start = now, A = p.anim && !REDUCED ? [[p.anim.f, p.anim.t]].concat(p.anim.rf >= 0 && p.anim.rt >= 0 && p.anim.rf !== undefined ? [[p.anim.rf, p.anim.rt]] : []) : [];
		/* Rigged figures take a few seconds to walk and fight, so a move that comes in meanwhile (the computer's reply) waits
		   for the one playing; the other sets just finish what is still sliding. */
		if (!rigged || flipChanged) this.anims = this.anims.filter(function (a) { placeAt(a.m, a.to); return false; });
		this.anims.forEach(function (a) { start = Math.max(start, a.t0 + a.dur + 80); });
		var victim = rigged && A.length && old[A[0][1]] && old[A[0][0]] !== old[A[0][1]] ? old[A[0][1]] : null;
		A.forEach(function (mv) {
			var f = mv[0], t = mv[1];
			if (f < 0 || t < 0 || !b[t]) return;
			var m = old[f] && old[f].userData.type === b[t] ? take(f) : null;
			if (m) self.anims = self.anims.filter(function (a) { if (a.m !== m) return true; placeAt(m, a.to); return false; });
			if (!m) { m = makePiece(b[t], self.mats); self.pieceG.add(m); }
			next[t] = m; placeAt(m, f);
			var knight = b[t].toUpperCase() === "N", a = { m: m, from: f, to: t, type: b[t].toUpperCase(), t0: (rigged ? start : now) + (mv === A[1] ? 60 : 0), dur: knight ? 300 : 230 + 12 * Math.hypot(sqX(t) - sqX(f), sqZ(t) - sqZ(f)), hop: knight ? 0.9 : 0 };
			if (rigged) { a.rig = true; rigPlan(a, mv === A[0] && !!victim); if (mv === A[0] && victim) self.dying.push({ m: victim, s: t, t0: a.hit, dx: a.dx, dz: a.dz }); }
			self.anims.push(a);
		});
		var moving = this.anims.map(function (a) { return a.m; });
		for (i = 0; i < 64; i++) {
			if (next[i] || !b[i]) continue;
			var m = old[i] && old[i].userData.type === b[i] ? take(i) : null;
			if (!m) { m = makePiece(b[i], this.mats); this.pieceG.add(m); }
			if (moving.indexOf(m) < 0) placeAt(m, i);
			next[i] = m;
		}
		// a walk still playing whose piece is gone or elsewhere now (undo, a new game) is dropped
		this.anims = this.anims.filter(function (a) { if (next[a.to] === a.m || a.m === victim) return true; if (next.indexOf(a.m) >= 0) placeAt(a.m, next.indexOf(a.m)); return false; });
		var dyingM = this.dying.map(function (v) { return v.m; });
		old.forEach(function (m) { if (m && used.indexOf(m) < 0 && next.indexOf(m) < 0 && dyingM.indexOf(m) < 0) self.pieceG.remove(m); });
		this.pieces = next; this.pos = p;
		if (this.look3 && next.indexOf(this.look3.obj) < 0) this.endLook();   // the piece looked at was taken
		this.markers(p);
		if (flipChanged && this.camMode !== "orbit") this.free = { yaw: 0, pitch: 0 };
		this.render();
	};
	View.prototype.rebuildPieces = function () {
		var b = this.pos ? this.pos.b : null;
		this.pieces.forEach(function (m) { if (m) this.pieceG.remove(m); }, this);
		this.dying.forEach(function (v) { this.pieceG.remove(v.m); }, this); this.dying = []; this.anims = [];
		this.pieces = new Array(64);
		if (this.pos) this.setPosition({ b: b, flip: this.flip, last: this.pos.last, check: this.pos.check, sel: this.pos.sel, targets: this.pos.targets });
	};
	View.prototype.setSet = function (id) {
		if (!SETS.some(function (s) { return s.id === id; })) id = "wood";
		this.setId = id; this.buildMats(); this.buildBoard(); this.rebuildPieces(); this.render();
	};
	/** cols = [white colour, black colour] or null for the set's own */
	View.prototype.setPieceColors = function (cols) { this.pieceCols = cols || null; this.buildMats(); this.rebuildPieces(); this.render(); };
	View.prototype.setCoords = function (on) { this.coords = on !== false; this.buildBoard(); this.render(); };

	/* ---------- camera ---------- */
	View.prototype.setCam = function (m) { this.endLook(); this.camMode = m; this.free = { yaw: 0, pitch: 0 }; this.render(); };
	/* Free camera everywhere (owner, 2026-11-21: "freely orbit and zoom, never blocked"): the first drag or zoom in any preset camera turns
	   it into the free orbit camera starting from exactly where the preset was looking, and tells the page (onCamMode) so the menu follows. */
	View.prototype.toOrbit = function () {
		if (this.camMode === "orbit" || this.look3) return;
		var e = this.camTarget().eye, d = Math.max(0.5, e.length());
		this.orb = { th: Math.atan2(e.z, e.x), ph: Math.acos(Math.max(-1, Math.min(1, e.y / d))), d: d, tx: 0, tz: 0, ty: 0 };
		this.camMode = "orbit"; this.free = { yaw: 0, pitch: 0 }; this.zoomF = 1;
		if (this.onCamMode) this.onCamMode("orbit");
	};
	View.prototype.zoom = function (f) {
		if (this.look3) { this.look3.d = Math.max(0.25, Math.min(60, this.look3.d * f)); this.render(); return; }
		this.toOrbit(); this.orbZoom(f); this.render(); };
	/* Orbit zoom: the camera closes in on the point it circles down to ORB_MIN, then keeps going by gliding forward the way it looks
	   (through the whole room, up to ORB_REACH from the centre); zooming out brings that point back to the centre first, then moves away. */
	var ORB_MIN = 1.2, ORB_REACH = 70, ORB_MAX = 260;
	View.prototype.orbZoom = function (f) {
		var o = this.orb; o.tx = o.tx || 0; o.tz = o.tz || 0;
		var fx = -Math.cos(o.th), fz = -Math.sin(o.th), along = o.tx * fx + o.tz * fz;   // how far the point has moved forward
		if (f < 1 && o.d * f < ORB_MIN) {
			var nd = Math.max(ORB_MIN, o.d * f), step = Math.max(0.15, o.d * (1 - f) - (o.d - nd)) * 2;   // the part closing in could not use
			o.d = nd;
			var na = Math.min(ORB_REACH, along + step) - along;
			o.tx += fx * na; o.tz += fz * na;
		} else if (f > 1 && (o.tx || o.tz)) {
			var back = Math.max(0.3, o.d * (f - 1) * 2), len = Math.hypot(o.tx, o.tz);
			if (back >= len) { o.tx = 0; o.tz = 0; } else { o.tx -= o.tx / len * back; o.tz -= o.tz / len * back; }
		} else o.d = Math.max(ORB_MIN, Math.min(ORB_MAX, o.d * f));
		var r = Math.hypot(o.tx, o.tz); if (r > ORB_REACH) { o.tx *= ORB_REACH / r; o.tz *= ORB_REACH / r; }
	};
	View.prototype.orbit = function (dx, dy) {
		// "grab the board": the board turns the way the pointer moves; dragging down tips the far side towards you (camera rises).
		// No limits on turning; up / down goes from straight above to a little below the board edge.
		if (this.look3) { var L3 = this.look3; L3.th += dx * 0.01; L3.ph = Math.max(0.02, Math.min(2.2, L3.ph - dy * 0.006)); this.render(); return; }
		this.toOrbit();
		this.orb.th += dx * 0.008; this.orb.ph = Math.max(0.01, Math.min(1.75, this.orb.ph - dy * 0.006));
		this.render();
	};
	/* Pan: slide the camera sideways / up and down in the picture (right-drag, middle-drag, Shift + drag, two fingers, or the arrow keys).
	   The point the camera circles moves with it, so you can line up on any piece and then orbit / zoom from there. */
	View.prototype.pan = function (dx, dy) {
		if (this.look3) return;
		this.toOrbit();
		var o = this.orb, k = 0.004 + o.d * 0.0016, sn = Math.sin(o.th), cs = Math.cos(o.th);
		o.tx = (o.tx || 0) - sn * dx * k; o.tz = (o.tz || 0) + cs * dx * k; o.ty = Math.max(-12, Math.min(40, (o.ty || 0) + dy * k));
		var r = Math.hypot(o.tx, o.tz); if (r > ORB_REACH) { o.tx *= ORB_REACH / r; o.tz *= ORB_REACH / r; }
		this.render();
	};
	/* Look closer: the camera walks up to one piece, starting in front of its face (each army faces the other), and drags /
	   zoom then circle round it. inspect(square) -> true when there was a piece; step(+1/-1) = the next piece of the same army;
	   endLook() / resetView() = the normal camera again. onLook(info|null) tells the page what is being looked at. */
	var LOOK_ORDER = "KQRBNP";
	View.prototype.inspect = function (s) {
		var obj = this.pieces[s]; if (!obj) return false;
		var type = obj.userData.type, white = type === type.toUpperCase(), h = SPR_H[type.toUpperCase()];
		this.look3 = { obj: obj, s: s, type: type, th: white ? -Math.PI / 2 : Math.PI / 2, ph: 1.15, d: h * 2.1 + 0.7, h: h };
		if (this.onLook) this.onLook({ s: s, type: type });
		this.render(); return true;
	};
	View.prototype.step = function (dir) {
		var L3 = this.look3; if (!L3) return;
		var white = L3.type === L3.type.toUpperCase(), list = [];
		this.pieces.forEach(function (m, i) { if (m && (m.userData.type === m.userData.type.toUpperCase()) === white) list.push(i); });
		list.sort(function (a, b) { var ta = LOOK_ORDER.indexOf(this.pieces[a].userData.type.toUpperCase()), tb = LOOK_ORDER.indexOf(this.pieces[b].userData.type.toUpperCase()); return ta - tb || (a % 8) - (b % 8) || a - b; }.bind(this));
		var k = list.indexOf(this.pieces.indexOf(L3.obj)); if (!list.length) return;
		var th = L3.th, ph = L3.ph, d = L3.d;
		this.inspect(list[((k < 0 ? 0 : k + dir) % list.length + list.length) % list.length]);
		this.look3.th = th; this.look3.ph = ph; this.look3.d = Math.max(this.look3.h * 1.2, d * this.look3.h / (SPR_H[this.look3.type.toUpperCase()] || 1));
	};
	View.prototype.endLook = function () { if (!this.look3) return; this.look3 = null; if (this.onLook) this.onLook(null); this.render(); };
	View.prototype.resetView = function () { this.endLook(); this.free = { yaw: 0, pitch: 0 }; this.zoomF = 1; this.orb = { th: this.flip ? -Math.PI / 2 : Math.PI / 2, ph: 0.75, d: 13, tx: 0, tz: 0, ty: 0 }; this.render(); };
	View.prototype.camTarget = function () {
		var mode = this.camMode, z = this.zoomF, out = { eye: new THREE.Vector3(), look: new THREE.Vector3(0, 0, 0), up: new THREE.Vector3(0, 1, 0) };
		var fov = this.cam.fov * Math.PI / 180, asp = Math.max(0.3, this.w / this.h);
		var fit = 5.4 / Math.tan(fov / 2) / Math.min(1, asp);        // distance at which the board (with frame) fits the narrow side
		if (this.look3) {
			var L3 = this.look3, c = L3.obj.position;
			out.look.set(c.x, L3.h * 0.55, c.z);
			out.eye.set(c.x + L3.d * Math.sin(L3.ph) * Math.cos(L3.th), L3.h * 0.55 + L3.d * Math.cos(L3.ph), c.z + L3.d * Math.sin(L3.ph) * Math.sin(L3.th));
			return out;
		}
		if (mode === "orbit") {
			var o = this.orb;
			var tx = o.tx || 0, tz = o.tz || 0, ty = (o.ty || 0) + 0.65 * Math.max(0, Math.min(1, (8 - o.d) / 6.8));   // close up, aim at the figures' chests, not the squares
			out.look.set(tx, ty, tz);
			out.eye.set(tx + o.d * Math.sin(o.ph) * Math.cos(o.th), ty + o.d * Math.cos(o.ph), tz + o.d * Math.sin(o.ph) * Math.sin(o.th));
			if (out.eye.y < 0.3) out.eye.y = 0.3;   // never sink into the board / floor
			return out;
		}
		var th, ph, d = fit * z;
		if (mode === "top") { th = this.flip ? -Math.PI / 2 : Math.PI / 2; ph = 0.001; d = fit * 0.98 * z; }
		else if (mode === "side") { th = 0; ph = 0.95; d = fit * 1.05 * z; }
		else if (mode === "eye") { th = this.flip ? -Math.PI / 2 : Math.PI / 2; ph = 1.13; d = fit * 0.78 * z; }   // low, like sitting at the board: shows the venue
		else { var black = mode === "black" || (mode === "auto" && this.flip); th = black ? -Math.PI / 2 : Math.PI / 2; ph = 0.86; d = fit * 0.92 * z; }
		th += this.free.yaw; ph = Math.max(0.001, Math.min(1.45, ph + this.free.pitch));
		out.eye.set(d * Math.sin(ph) * Math.cos(th), d * Math.cos(ph), d * Math.sin(ph) * Math.sin(th));
		out.look.set(0, 0, 0);
		if (ph < 0.02) out.up.set(-Math.cos(th), 0, -Math.sin(th));   // straight down: keep "up" pointing away from the player
		return out;
	};
	View.prototype.size = function (w, h) {
		this.w = Math.max(1, w); this.h = Math.max(1, h);
		this.renderer.setSize(this.w, this.h, false);
		this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix();
		this.render();
	};
	View.prototype.pick = function (cx, cy) {
		var r = this.renderer.domElement.getBoundingClientRect();
		if (!r.width || !r.height) return -1;
		var v = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
		this.ray.setFromCamera(v, this.cam);
		var o = this.ray.ray.origin, d = this.ray.ray.direction;
		// first try the pieces (a tall piece covers the square behind it), then the board plane
		var hits = this.ray.intersectObjects(this.pieceG.children, true);
		if (hits.length) { var ob = hits[0].object; while (ob.parent && ob.parent !== this.pieceG) ob = ob.parent; var s0 = this.pieces.indexOf(ob); if (s0 >= 0) return s0; }
		if (Math.abs(d.y) < 1e-6) return -1;
		var t = -o.y / d.y; if (t < 0) return -1;
		var x = o.x + d.x * t, zz = o.z + d.z * t, f = Math.floor(x + 4), rk = Math.floor(4 - zz);
		return f >= 0 && f < 8 && rk >= 0 && rk < 8 ? rk * 8 + f : -1;
	};
	View.prototype.png = function () { this._draw(true); return this.renderer.domElement.toDataURL("image/png"); };
	View.prototype.render = function () {
		var self = this;
		if (this.raf || this.dead) return;
		this.raf = requestAnimationFrame(function () { self.raf = 0; self._draw(false); });
	};
	View.prototype._draw = function (instant) {
		if (this.dead) return;
		var now = performance.now(), busy = false;
		this.anims = this.anims.filter(function (a) {
			if (a.rig) return rigStep(a, instant ? a.t0 + a.dur + 1 : now);
			var k = Math.max(0, Math.min(1, (now - a.t0) / a.dur)), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
			if (instant) e = k = 1;
			a.m.position.set(sqX(a.from) + (sqX(a.to) - sqX(a.from)) * e, a.hop * Math.sin(Math.PI * e), sqZ(a.from) + (sqZ(a.to) - sqZ(a.from)) * e);
			return k < 1;
		});
		var pg = this.pieceG;
		this.dying = this.dying.filter(function (v) { if (dieStep(v, instant ? v.t0 + 2000 : now)) return true; pg.remove(v.m); return false; });
		if (this.anims.length || this.dying.length) busy = true;
		var tg = this.camTarget(), cur = this.cur, k = instant || REDUCED ? 1 : 0.16, moving = false;
		[["eye", tg.eye], ["look", tg.look], ["up", tg.up]].forEach(function (a) { var v = cur[a[0]]; if (v.distanceTo(a[1]) > 0.002) { v.lerp(a[1], k); moving = true; } else v.copy(a[1]); });
		this.cam.position.copy(cur.eye); this.cam.up.copy(cur.up).normalize(); this.cam.lookAt(cur.look);
		var ce = cur.eye;
		this.pieceG.children.forEach(function (g) {   // figures of the Fantasy set turn to face the camera
			var pl = g.userData.bb; if (!pl) return;
			var dx = ce.x - g.position.x, dz = ce.z - g.position.z, el = Math.atan2(ce.y - 0.6, Math.hypot(dx, dz));
			pl.rotation.y = Math.atan2(dx, dz); pl.rotation.x = -Math.max(0, el - 0.35) * 0.55;
		});
		if (this.roomAnims.length && !REDUCED) { var tt = now / 1000; this.roomAnims.forEach(function (f) { f(tt); }); busy = true; }
		this.renderer.render(this.scene, this.cam);
		if ((moving || busy) && !instant && !document.hidden) this.render();
	};
	View.prototype.dispose = function () {
		this.dead = true; if (this.raf) cancelAnimationFrame(this.raf);
		disposeTree(this.scene);
		this.renderer.dispose();
		if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
	};

	/* ---------- rooms ---------- */
	function signTex(text, fg, bg, w, h, font) {
		return tex(w, h, function (c) { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.font = font || ("800 " + Math.round(h * 0.42) + "px system-ui,sans-serif"); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(text, w / 2, h / 2 + 2); });
	}
	function miniBoard(g, x, y, z, s, ry) {   // a far table's board (one textured plane)
		var t = tex(64, 64, function (c) { for (var r = 0; r < 8; r++) for (var f = 0; f < 8; f++) { c.fillStyle = (r + f) % 2 ? "#e8d1a8" : "#7c5232"; c.fillRect(f * 8, r * 8, 8, 8); } });
		var m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), std("#ffffff", 0.7, { map: t })); m.rotation.x = -Math.PI / 2; m.rotation.z = ry || 0; m.position.set(x, y, z); g.add(m);
	}
	function table(g, top, legMat, w, d, H, round) {   // the table under the main board; its top is 0.06 below Y = 0
		var y = -0.33 - 0.06;
		if (round) { var t = cyl(g, w / 2, w / 2, 0.5, top, 0, y - 0.25, 0, 48); t.receiveShadow = true; cyl(g, 0.9, 1.6, H - 0.5, legMat, 0, y - 0.5 - (H - 0.5) / 2, 0, 24); return y - H; }
		var tt = box(g, w, 0.5, d, top, 0, y - 0.25, 0, true); tt.receiveShadow = true;
		[[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { box(g, 0.6, H - 0.5, 0.6, legMat, s[0] * (w / 2 - 0.8), y - 0.5 - (H - 0.5) / 2, s[1] * (d / 2 - 0.8)); });
		return y - H;
	}
	function chair(g, mat, x, F, z, ry) {
		var c = new THREE.Group(); c.position.set(x, F, z); c.rotation.y = ry;
		box(c, 8, 0.8, 8, mat, 0, 8, 0); box(c, 8, 9, 0.8, mat, 0, 12.5, -3.6);
		[[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]].forEach(function (s) { box(c, 0.7, 8, 0.7, mat, s[0], 4, s[1]); });
		g.add(c);
	}
	function walls(g, X, Z, H, F, mat, floorMat) {
		var fl = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, 2 * Z), floorMat); fl.rotation.x = -Math.PI / 2; fl.position.y = F; fl.receiveShadow = true; g.add(fl);
		[[0, -Z, 0, 2 * X], [0, Z, Math.PI, 2 * X], [-X, 0, Math.PI / 2, 2 * Z], [X, 0, -Math.PI / 2, 2 * Z]].forEach(function (w) {
			var m = new THREE.Mesh(new THREE.PlaneGeometry(w[3], H), mat); m.position.set(w[0], F + H / 2, w[1]); m.rotation.y = w[2]; g.add(m);
		});
	}
	function bookshelf(g, x, F, z, ry, seed) {
		var s = new THREE.Group(), r = rng(seed), wood = std("#5b3a22", 0.8); s.position.set(x, F, z); s.rotation.y = ry;
		box(s, 30, 40, 6, wood, 0, 20, 0);
		var cols = ["#7b2d26", "#2f4f6f", "#3d6b3d", "#c49a3a", "#4a3a6a", "#8a8a7a", "#a0522d"];
		for (var sh = 0; sh < 4; sh++) {
			box(s, 28, 0.6, 5.6, wood, 0, 3 + sh * 9.5, 3.2);
			for (var x0 = -13; x0 < 13;) { var bw = 1 + r() * 1.6, bh = 6 + r() * 2.5; box(s, bw, bh, 4.5, std(cols[(r() * cols.length) | 0], 0.9), x0 + bw / 2, 3.3 + sh * 9.5 + bh / 2, 3.4); x0 += bw + 0.15; }
		}
		g.add(s);
	}
	function plant(g, x, F, z) {
		cyl(g, 2.4, 1.8, 4.5, std("#b5683d", 0.9), x, F + 2.25, z);
		var leaf = std("#2f7d3a", 0.8);
		for (var i = 0; i < 9; i++) { var l = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8), leaf); l.scale.set(0.5, 1.6, 0.5); var a = i * 0.7; l.position.set(x + Math.cos(a) * 1.6, F + 7 + (i % 3) * 1.5, z + Math.sin(a) * 1.6); l.rotation.z = Math.cos(a) * 0.5; l.rotation.x = Math.sin(a) * 0.5; g.add(l); }
	}
	function lamp(g, x, F, z, H, glow) {
		var metal = std("#2b2b2b", 0.5, { metalness: 0.6 });
		cyl(g, 1.6, 2, 0.6, metal, x, F + 0.3, z); cyl(g, 0.25, 0.25, H, metal, x, F + H / 2, z);
		var sh = cyl(g, 1.5, 3, 3, std("#f3e5c0", 0.9, { emissive: glow ? "#ffcf80" : "#000000", emissiveIntensity: 0.6, side: THREE.DoubleSide }), x, F + H, z, 24); sh.material.side = THREE.DoubleSide;
	}

	/* AI-painted backdrops (mes.fm/chess/img/bg-<room>.jpg): two big pictures, one behind each player's side, so the far view is a real scene.
	   v0..v1 = the vertical slice of the picture to use (0 = bottom). Loaded once and kept; nothing breaks if a file is missing. */
	var bgCache = {};
	/** a copy of the picture (the v0..v1 slice) whose left / right (and top) edges fade out, so it blends into the sky behind it */
	function faded(t, o) {
		var img = t.image, W = img.width, Hh = img.height, y0 = Math.round(Hh * (1 - (o.v1 || 1))), h = Math.round(Hh * ((o.v1 || 1) - (o.v0 || 0)));
		var c = document.createElement("canvas"); c.width = W; c.height = h;
		var x = c.getContext("2d"); x.drawImage(img, 0, y0, W, h, 0, 0, W, h);
		x.globalCompositeOperation = "destination-in";
		var gx = x.createLinearGradient(0, 0, W, 0); gx.addColorStop(0, "rgba(0,0,0,0)"); gx.addColorStop(0.18, "#000"); gx.addColorStop(0.82, "#000"); gx.addColorStop(1, "rgba(0,0,0,0)");
		x.fillStyle = gx; x.fillRect(0, 0, W, h);
		if (o.fadeTop) { var gy = x.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, "rgba(0,0,0,0)"); gy.addColorStop(0.2, "#000"); gy.addColorStop(1, "#000"); x.fillStyle = gy; x.fillRect(0, 0, W, h); }
		var ct = new THREE.CanvasTexture(c); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4;
		return ct;
	}
	function backdrop(view, g, file, o) {
		var url = (window.MES_CHESS_IMG || "/chess/img/") + file;
		function make(t) {
			if (view.room !== g) return;
			[-1, 1].forEach(function (side) {
				var tt = o.fade ? faded(t, o) : t.clone(); tt.needsUpdate = true;
				if (!o.fade) { tt.offset.set(0, o.v0 || 0); tt.repeat.set(1, (o.v1 || 1) - (o.v0 || 0)); }
				var m = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), new THREE.MeshBasicMaterial({ map: tt, fog: false, color: o.tint || "#ffffff", transparent: !!o.fade, depthWrite: !o.fade }));
				m.position.set(0, o.y, side * o.d); m.rotation.y = side < 0 ? 0 : Math.PI;
				g.add(m);
			});
			view.render();
		}
		if (bgCache[url]) return make(bgCache[url]);
		new THREE.TextureLoader().load(url, function (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; bgCache[url] = t; make(t); }, undefined, function () {});
	}

	View.prototype.setRoom = function (name) {
		if (!ROOMS.some(function (r) { return r.id === name; })) name = "club";
		this.roomName = name;
		if (this.room) { this.scene.remove(this.room); disposeTree(this.room); }
		(this.roomLights || []).forEach(function (l) { this.scene.remove(l); }, this);
		var g = this.room = new THREE.Group(), lights = this.roomLights = [], anims = this.roomAnims = [], scene = this.scene, r = rng(777), self = this;
		this.scene.add(g);
		function light(l) { scene.add(l); lights.push(l); return l; }
		this.key.intensity = 1.7; this.key.color.set("#fff3dd");
		var F;
		if (name === "dark") {
			scene.background = new THREE.Color("#15171a"); scene.fog = null;
			F = table(g, std("#2d2f33", 0.8), std("#1e1f22", 0.8), 16, 16, 13.5);
		} else if (name === "club") {
			scene.background = new THREE.Color("#1d140d"); scene.fog = new THREE.Fog("#1d140d", 60, 150);
			var panel = std("#ffffff", 0.85, { map: (function () { var t = tex(256, 256, function (c, w, h) { c.fillStyle = "#4a2c17"; c.fillRect(0, 0, w, h); for (var x = 0; x < w; x += 64) { c.fillStyle = "#3a2111"; c.fillRect(x, 0, 6, h); c.strokeStyle = "rgba(255,220,170,0.08)"; c.strokeRect(x + 14, 20, 36, h - 40); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 1); return t; })() });
			var floor = std("#ffffff", 0.8, { map: (function () { var t = tex(256, 256, function (c, w, h) { for (var y = 0; y < h; y += 32) for (var x = (y / 32 % 2) * 64; x < w + 128; x += 128) { var v = 90 + Math.random() * 30; c.fillStyle = "rgb(" + v + "," + (v * 0.62) + "," + (v * 0.38) + ")"; c.fillRect(x, y, 126, 31); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); return t; })() });
			F = table(g, std("#3b2414", 0.6), std("#2a190d", 0.7), 18, 16, 13.5);
			walls(g, 90, 80, 60, F, panel, floor);
			var wood = std("#3b2414", 0.6);
			[[-35, -18], [35, -18], [-35, 26], [35, 26], [0, -45]].forEach(function (p, i) {
				var tg = new THREE.Group(); tg.position.set(p[0], 0, p[1]);
				box(tg, 16, 0.6, 16, wood, 0, F + 13.2, 0, true); cyl(tg, 0.8, 1.4, 13, wood, 0, F + 6.5, 0);
				miniBoard(tg, 0, F + 13.55, 0, 9, i * 0.3); g.add(tg);
				chair(g, std("#5a3a22", 0.8), p[0], F, p[1] + 13, Math.PI); chair(g, std("#5a3a22", 0.8), p[0], F, p[1] - 13, 0);
			});
			chair(g, std("#5a3a22", 0.8), 0, F, 15, Math.PI); chair(g, std("#5a3a22", 0.8), 0, F, -15, 0);
			[-60, -20, 20, 60].forEach(function (x, i) { bookshelf(g, x, F, -77, 0, 31 + i); });
			bookshelf(g, -87, F, 10, Math.PI / 2, 9); bookshelf(g, 87, F, -20, -Math.PI / 2, 13);
			lamp(g, -22, F, 6, 30, true); lamp(g, 24, F, -5, 30, true);
			var pend = std("#1b5e3b", 0.5, { metalness: 0.3, side: THREE.DoubleSide });
			var shade = new THREE.Mesh(new THREE.ConeGeometry(4, 3, 24, 1, true), pend); shade.position.set(0, 26, 0); g.add(shade);
			var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), new THREE.MeshBasicMaterial({ color: "#fff2c8" })); bulb.position.set(0, 24.8, 0); g.add(bulb);
			cyl(g, 0.12, 0.12, 30, std("#222", 0.6), 0, 42, 0);
			var pl = light(new THREE.PointLight("#ffd9a0", 160, 70, 1.6)); pl.position.set(0, 24, 0);
			this.key.intensity = 1.3;
		} else if (name === "tournament") {
			scene.background = new THREE.Color("#0d0f14"); scene.fog = new THREE.Fog("#0d0f14", 90, 260);
			var carpet = std("#ffffff", 1, { map: (function () { var t = tex(64, 64, function (c, w, h) { c.fillStyle = "#283246"; c.fillRect(0, 0, w, h); for (var i = 0; i < 300; i++) { c.fillStyle = "rgba(255,255,255," + Math.random() * 0.06 + ")"; c.fillRect(Math.random() * w, Math.random() * h, 1, 1); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); return t; })() });
			F = table(g, std("#f2f2f2", 0.5), std("#9aa3ad", 0.4, { metalness: 0.5 }), 26, 16, 13.5);
			walls(g, 160, 140, 90, F, std("#1a1e27", 0.95), carpet);
			var cloth = std("#f4f4f4", 0.7), steel = std("#9aa3ad", 0.4, { metalness: 0.5 });
			for (var row = 0; row < 3; row++) for (var col = -3; col <= 3; col++) {
				if (row === 0 && col === 0) continue;
				var tx = col * 34, tz = -row * 30 - (row ? 0 : 0);
				if (row === 0) tz = 0;
				box(g, 26, 0.6, 16, cloth, tx, F + 13.2, tz, true);
				[[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { box(g, 0.5, 13, 0.5, steel, tx + s[0] * 12, F + 6.5, tz + s[1] * 7); });
				miniBoard(g, tx, F + 13.55, tz, 9, 0);
				var clk = box(g, 4, 2, 1.6, std("#202020", 0.5), tx + 9, F + 14.5, tz); clk.rotation.y = Math.PI / 2;
			}
			var clock = box(g, 1.6, 2.2, 4.2, std("#202020", 0.5), 9.5, F + 14.6, 0, true);
			var ct = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.4), new THREE.MeshBasicMaterial({ map: signTex("05:00  04:58", "#7CFF8A", "#0a0a0a", 256, 80, "700 34px ui-monospace,monospace") })); ct.position.set(10.35, F + 14.8, 0); ct.rotation.y = Math.PI / 2; g.add(ct);
			var scr = new THREE.Mesh(new THREE.PlaneGeometry(80, 24), new THREE.MeshBasicMaterial({ map: signTex("MES CHESS OPEN · ROUND 5", "#ffffff", "#1d3557", 1024, 300) }));
			scr.position.set(0, F + 104, -137); scr.scale.set(0.6, 0.6, 1); g.add(scr);
			backdrop(this, g, "bg-tournament.jpg", { w: 280, h: 157, d: 139.5, y: F + 78.5, tint: "#d8d8d8" });
			// spectators behind a rope (instanced, they sway a little)
			var n = 140, bodyG = new THREE.CylinderGeometry(1.6, 2.2, 9, 8), headG = new THREE.SphereGeometry(1.6, 10, 8);
			var bodies = new THREE.InstancedMesh(bodyG, std("#ffffff", 0.9), n), heads = new THREE.InstancedMesh(headG, std("#ffffff", 0.8), n), spots = [], mt = new THREE.Matrix4(), cc = new THREE.Color();
			var shirt = ["#c0392b", "#2c3e50", "#27ae60", "#8e44ad", "#f39c12", "#7f8c8d", "#16a085", "#d35400"], skin = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
			for (var k = 0; k < n; k++) {
				var side = k % 2 ? 1 : -1, ring = (k / 2) | 0, x0 = side * (120 + (ring % 5) * 7), z0 = -110 + Math.floor(ring / 5) * 14 + r() * 3;
				spots.push([x0, z0, r() * 6]);
				bodies.setColorAt(k, cc.set(shirt[(r() * shirt.length) | 0])); heads.setColorAt(k, cc.set(skin[(r() * skin.length) | 0]));
			}
			g.add(bodies); g.add(heads);
			function place(t) { spots.forEach(function (s, k) { var sw = Math.sin(t * 0.8 + s[2]) * 0.6; mt.makeTranslation(s[0] + sw, F + 4.5, s[1]); bodies.setMatrixAt(k, mt); mt.makeTranslation(s[0] + sw * 1.3, F + 10.6, s[1]); heads.setMatrixAt(k, mt); }); bodies.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true; }
			place(0); anims.push(place);
			var rope = std("#b71c1c", 0.6);
			[-1, 1].forEach(function (s) { box(g, 0.6, 0.6, 240, rope, s * 112, F + 8, 0); });
			[[-50, 40], [50, 40], [0, 70]].forEach(function (p) { var sp = light(new THREE.SpotLight("#ffffff", 900, 220, 0.5, 0.6, 1.2)); sp.position.set(p[0], 80, p[1]); sp.target.position.set(0, F, 0); scene.add(sp.target); lights.push(sp.target); });
			this.key.intensity = 1.5; this.key.color.set("#ffffff");
		} else if (name === "park") {
			scene.background = tex(16, 256, function (c, w, h) { var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#5aa0e6"); gr.addColorStop(0.6, "#bfe0ff"); gr.addColorStop(1, "#e8f4ff"); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
			scene.fog = new THREE.Fog("#cfe6fb", 140, 420);
			var stone = std("#ffffff", 0.9, { map: noiseTex("#9a9690", ["#7d7a75", "#b5b1aa"], 120, 5) });
			F = table(g, stone, stone, 22, 22, 13.5, true);
			var grass = new THREE.Mesh(new THREE.CircleGeometry(420, 48), std("#ffffff", 1, { map: (function () { var t = tex(128, 128, function (c, w, h) { c.fillStyle = "#4f8f3a"; c.fillRect(0, 0, w, h); for (var i = 0; i < 1500; i++) { c.fillStyle = Math.random() < 0.5 ? "#5fa046" : "#43802f"; c.fillRect(Math.random() * w, Math.random() * h, 1, 2); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60); return t; })() }));
			grass.rotation.x = -Math.PI / 2; grass.position.y = F; grass.receiveShadow = true; g.add(grass);
			var path = new THREE.Mesh(new THREE.RingGeometry(18, 30, 48), std("#cdb98f", 1)); path.rotation.x = -Math.PI / 2; path.position.y = F + 0.05; g.add(path);
			[[0, 1], [0, -1]].forEach(function (s) { var st = cyl(g, 3.5, 3.5, 8, stone, 0, F + 4, s[1] * 16); st.castShadow = true; });
			var bark = std("#5b4030", 0.95), leaves = [std("#2f6f2a", 0.9), std("#3d8a33", 0.9), std("#28602a", 0.9)];
			for (var i2 = 0; i2 < 16; i2++) {
				var a = i2 / 16 * Math.PI * 2 + r() * 0.3, d = 70 + r() * 120, tx2 = Math.cos(a) * d, tz2 = Math.sin(a) * d, th2 = 30 + r() * 20;
				cyl(g, 1.6, 2.4, th2, bark, tx2, F + th2 / 2, tz2, 10);
				for (var b2 = 0; b2 < 3; b2++) { var cr = new THREE.Mesh(new THREE.SphereGeometry(10 + r() * 6, 12, 10), leaves[b2]); cr.position.set(tx2 + (r() - 0.5) * 8, F + th2 + (r() - 0.3) * 8, tz2 + (r() - 0.5) * 8); cr.castShadow = true; g.add(cr); }
			}
			var benchW = std("#7a4f2a", 0.8), iron = std("#2a2a2a", 0.6, { metalness: 0.5 });
			[[-45, 20, 0.6], [45, -25, -2.4], [10, 55, 3.4]].forEach(function (p) {
				var bg = new THREE.Group(); bg.position.set(p[0], F, p[1]); bg.rotation.y = p[2];
				for (var s2 = 0; s2 < 4; s2++) box(bg, 30, 0.6, 1.6, benchW, 0, 8, -2.4 + s2 * 1.7);
				for (s2 = 0; s2 < 3; s2++) box(bg, 30, 1.6, 0.6, benchW, 0, 11 + s2 * 2.2, -3.6);
				[-12, 12].forEach(function (x) { box(bg, 0.8, 8, 6, iron, x, 4, -1); }); g.add(bg);
			});
			var post = std("#1f2a22", 0.5, { metalness: 0.4 });
			cyl(g, 0.5, 0.8, 55, post, -26, F + 27.5, -24, 10);
			var lampHead = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 10), new THREE.MeshBasicMaterial({ color: "#fff6d8" })); lampHead.position.set(-26, F + 57, -24); g.add(lampHead);
			backdrop(this, g, "bg-park.jpg", { w: 900, h: 503, d: 400, y: 10 - 503 / 3 + 503 / 2, fade: true });
			this.key.intensity = 2.3; this.key.color.set("#fff8ea"); this.key.position.set(-9, 18, 4);
		} else if (name === "home") {
			scene.background = new THREE.Color("#2b2620"); scene.fog = null;
			var parquet = std("#ffffff", 0.8, { map: (function () { var t = tex(256, 256, function (c, w, h) { for (var y = 0; y < h; y += 16) for (var x = (y / 16 % 2) * 32; x < w + 64; x += 64) { var v = 150 + Math.random() * 40; c.fillStyle = "rgb(" + v + "," + (v * 0.72) + "," + (v * 0.45) + ")"; c.fillRect(x, y, 63, 15); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t; })() });
			F = table(g, std("#6b4423", 0.55), std("#4a2f18", 0.7), 18, 18, 8);   // a low coffee table
			walls(g, 70, 60, 50, F, std("#d9cbb4", 0.95), parquet);
			var rug = new THREE.Mesh(new THREE.PlaneGeometry(60, 44), std("#ffffff", 1, { map: tex(256, 190, function (c, w, h) { c.fillStyle = "#6e2b2b"; c.fillRect(0, 0, w, h); c.strokeStyle = "#e2c08d"; c.lineWidth = 8; c.strokeRect(12, 12, w - 24, h - 24); c.lineWidth = 3; c.strokeRect(30, 30, w - 60, h - 60); c.beginPath(); c.ellipse(w / 2, h / 2, 40, 28, 0, 0, 7); c.stroke(); }) }));
			rug.rotation.x = -Math.PI / 2; rug.position.y = F + 0.05; rug.receiveShadow = true; g.add(rug);
			var fabric = std("#47607a", 0.95), sofa = new THREE.Group(); sofa.position.set(0, F, -30);
			box(sofa, 44, 7, 14, fabric, 0, 5, 0, true); box(sofa, 44, 12, 4, fabric, 0, 12, -6, true); box(sofa, 4, 10, 14, fabric, -22, 9, 0, true); box(sofa, 4, 10, 14, fabric, 22, 9, 0, true);
			[-11, 11].forEach(function (x) { box(sofa, 20, 3, 12, std("#557090", 0.95), x, 10, 0.5, true); }); g.add(sofa);
			var win = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.MeshBasicMaterial({ map: tex(256, 170, function (c, w, h) {
				var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#7fb7ea"); gr.addColorStop(1, "#d8ecfb"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
				c.fillStyle = "rgba(255,255,255,0.9)"; [[60, 50, 18], [78, 46, 22], [96, 52, 16], [190, 80, 15], [204, 76, 19]].forEach(function (p) { c.beginPath(); c.arc(p[0], p[1], p[2], 0, 7); c.fill(); });
				c.fillStyle = "#4b7a3a"; c.fillRect(0, h - 30, w, 30); c.strokeStyle = "#f4efe6"; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
			}) }));
			win.position.set(69.5, F + 28, 0); win.rotation.y = -Math.PI / 2; g.add(win);
			// the painted garden view (AI art) replaces the drawn sky once it has loaded; a real frame goes over it
			new THREE.TextureLoader().load((window.MES_CHESS_IMG || "/chess/img/") + "bg-home.jpg", function (t) {
				if (self.room !== g) return;
				t.colorSpace = THREE.SRGBColorSpace; t.offset.set(0, 0.06); t.repeat.set(1, 0.88);
				win.material.map = t; win.material.needsUpdate = true; self.render();
			}, undefined, function () {});
			var wf = std("#f4efe6", 0.6);
			box(g, 0.8, 1.2, 31, wf, 69.2, F + 38, 0); box(g, 0.8, 1.2, 31, wf, 69.2, F + 18, 0); box(g, 0.8, 21, 1.2, wf, 69.2, F + 28, -15); box(g, 0.8, 21, 1.2, wf, 69.2, F + 28, 15);
			box(g, 0.6, 20, 0.7, wf, 69.2, F + 28, 0); box(g, 0.6, 0.7, 30, wf, 69.2, F + 28, 0);
			bookshelf(g, -69, F, 10, Math.PI / 2, 21); plant(g, 55, F, -48); lamp(g, -50, F, -45, 32, true);
			var pl2 = light(new THREE.PointLight("#ffe0b0", 120, 90, 1.5)); pl2.position.set(-50, F + 34, -42);
			this.key.position.set(12, 16, 3); this.key.intensity = 1.6;
		} else if (name === "screens") {
			// walls of video-call screens with fans watching, like the 2020 "virtual crowd" broadcasts; now and then a few of them cheer
			scene.background = new THREE.Color("#05070d"); scene.fog = new THREE.Fog("#05070d", 120, 260);
			F = table(g, std("#1c1f26", 0.6), std("#111318", 0.7), 18, 16, 13.5);
			var X5 = 72, Z5 = 62, H5 = 54;
			walls(g, X5, Z5, H5, F, std("#0a0d16", 0.9), std("#121212", 0.5));
			var skins = ["#f1c27d", "#c68642", "#8d5524", "#ffdbac", "#e0ac69", "#5c3a21"], hairs = ["#2b1b10", "#000000", "#7a4b1c", "#d9b25a", "#b3471e", "#888888"];
			var bgs = ["#3f51b5", "#00897b", "#6d4c41", "#455a64", "#8e24aa", "#c0ca33", "#1e88e5", "#5d4037", "#37474f", "#ad1457", "#2e7d32", "#ef6c00"];
			var shirts = ["#e53935", "#1e88e5", "#fdd835", "#43a047", "#ffffff", "#8e24aa", "#212121", "#fb8c00", "#00acc1"];
			var names = ["Sam", "Alex", "Jo", "Kim", "Lee", "Pat", "Max", "Ana", "Tom", "Mia", "Raj", "Zoe", "Ben", "Ivy", "Leo", "Ava"];
			var face = function (k, cheer) {
				var rr = rng(k * 7919 + 17), bg = bgs[k % bgs.length], skin = skins[(rr() * skins.length) | 0], hair = hairs[(rr() * hairs.length) | 0], shirt = shirts[(rr() * shirts.length) | 0], nm = names[k % names.length];
				var t2 = tex(256, 160, function (c, w, h) {
					var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, bg); gr.addColorStop(1, "#111"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
					c.fillStyle = "rgba(255,255,255,0.12)"; c.fillRect(20, 20, 60, 40); c.fillRect(180, 30, 50, 70);
					c.fillStyle = shirt; c.beginPath(); c.ellipse(128, 168, 70, 50, 0, 0, 7); c.fill();
					if (cheer) { c.strokeStyle = skin; c.lineWidth = 16; c.lineCap = "round"; c.beginPath(); c.moveTo(70, 130); c.lineTo(45, 40); c.moveTo(186, 130); c.lineTo(211, 40); c.stroke(); }
					c.fillStyle = skin; c.beginPath(); c.arc(128, 82, 36, 0, 7); c.fill();
					c.fillStyle = hair; c.beginPath(); c.arc(128, 72, 37, Math.PI, 0); c.fill();
					c.fillStyle = "#111"; c.beginPath(); c.arc(116, 82, 4, 0, 7); c.arc(140, 82, 4, 0, 7); c.fill();
					c.strokeStyle = "#5a1a1a"; c.lineWidth = 3; c.beginPath();
					if (cheer) { c.fillStyle = "#5a1a1a"; c.ellipse(128, 100, 9, 8, 0, 0, 7); c.fill(); } else { c.arc(128, 94, 10, 0.2, Math.PI - 0.2); c.stroke(); }
					c.fillStyle = "rgba(0,0,0,0.55)"; c.fillRect(6, h - 26, 70, 20); c.fillStyle = "#fff"; c.font = "600 14px system-ui,sans-serif"; c.textBaseline = "middle"; c.fillText(nm, 12, h - 16);
					c.strokeStyle = cheer ? "#4caf50" : "rgba(0,0,0,0)"; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
				});
				t2.userData.keep = false; return t2;
			};
			var NF = 16, calm = [], loud = [], scr = [], sw = 11, sh = 7, gap = 1.1, i5;
			for (i5 = 0; i5 < NF; i5++) { calm.push(face(i5, false)); loud.push(face(i5, true)); }
			var wallOf = function (len, place) {
				var cols = Math.floor((len - 6) / (sw + gap)), rows = 6;
				for (var r2 = 0; r2 < rows; r2++) for (var c2 = 0; c2 < cols; c2++) {
					var u = (c2 - (cols - 1) / 2) * (sw + gap), y = F + 8 + r2 * (sh + gap), k = (r() * NF) | 0;
					var m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: calm[k] }));
					place(m, u, y); g.add(m); scr.push({ m: m, k: k, t: 0 });
				}
			};
			wallOf(2 * X5, function (m, u, y) { m.position.set(u, y, -Z5 + 0.3); });
			wallOf(2 * X5, function (m, u, y) { m.position.set(u, y, Z5 - 0.3); m.rotation.y = Math.PI; });
			wallOf(2 * Z5, function (m, u, y) { m.position.set(-X5 + 0.3, y, u); m.rotation.y = Math.PI / 2; });
			wallOf(2 * Z5, function (m, u, y) { m.position.set(X5 - 0.3, y, u); m.rotation.y = -Math.PI / 2; });
			var lastT = 0;
			anims.push(function (t) {
				if (t - lastT < 0.6) return; lastT = t;
				scr.forEach(function (o) {
					if (o.t && t > o.t) { o.m.material.map = calm[o.k]; o.t = 0; }
					else if (!o.t && Math.random() < 0.035) { o.m.material.map = loud[o.k]; o.t = t + 1 + Math.random() * 2; }
				});
			});
			var pl5 = light(new THREE.PointLight("#c9d8ff", 140, 120, 1.4)); pl5.position.set(0, F + 40, 0);
			this.key.intensity = 1.4; this.key.color.set("#eef3ff");
		} else if (name === "runes") {
			// a candle-lit stone hall of glowing runes (original scene; the far view is the AI-painted bg-runes.jpg)
			scene.background = new THREE.Color("#0b0e14"); scene.fog = new THREE.Fog("#0b0e14", 70, 210);
			var stoneT = function (base, seed, rep) { var rr = rng(seed); var t = tex(256, 256, function (c, w, h) { c.fillStyle = base; c.fillRect(0, 0, w, h); for (var y = 0; y < h; y += 64) for (var x = ((y / 64) % 2) * 32; x < w + 64; x += 64) { var v = rr() * 26 - 13; c.fillStyle = "rgba(" + (60 + v) + "," + (62 + v) + "," + (70 + v) + ",0.9)"; c.fillRect(x + 2, y + 2, 60, 60); for (var k = 0; k < 14; k++) { c.fillStyle = "rgba(0,0,0," + rr() * 0.25 + ")"; c.fillRect(x + rr() * 60, y + rr() * 60, 2 + rr() * 6, 2 + rr() * 6); } } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t; };
			var floorR = std("#ffffff", 0.95, { map: stoneT("#22252b", 41, 14) });
			var wallR = std("#ffffff", 0.95, { map: stoneT("#1c1f25", 43, 6) });
			F = table(g, std("#ffffff", 0.9, { map: stoneT("#3a3d44", 47, 2) }), std("#2a2c31", 0.9), 18, 18, 13.5);
			walls(g, 100, 100, 70, F, wallR, floorR);
			backdrop(this, g, "bg-runes.jpg", { w: 200, h: 112.5, d: 99.4, y: F + 56 });
			// the glowing rune circle on the floor around the table
			var runeT = tex(1024, 1024, function (c, w, h) {
				var rr = rng(91); c.translate(w / 2, h / 2); c.strokeStyle = "#5fe1ff"; c.shadowColor = "#5fe1ff"; c.shadowBlur = 18; c.lineCap = "round";
				[0.47, 0.41, 0.3].forEach(function (rad, i) { c.lineWidth = i === 1 ? 3 : 6; c.beginPath(); c.arc(0, 0, rad * w, 0, Math.PI * 2); c.stroke(); });
				c.lineWidth = 5;
				for (var i = 0; i < 36; i++) {   // made-up rune marks between the two outer rings
					c.save(); c.rotate(i * Math.PI * 2 / 36); c.translate(0, -0.44 * w);
					var n = 2 + ((rr() * 3) | 0); c.beginPath(); c.moveTo(0, -14); c.lineTo(0, 14);
					for (var j = 0; j < n; j++) { var y0 = -14 + rr() * 22, sx = rr() < 0.5 ? -1 : 1; c.moveTo(0, y0); c.lineTo(sx * (6 + rr() * 6), y0 + (rr() - 0.5) * 16); }
					c.stroke(); c.restore();
				}
				for (var k = 0; k < 6; k++) { var a = k * Math.PI / 3, b = a + Math.PI * 2 / 3; c.beginPath(); c.moveTo(Math.cos(a) * 0.3 * w, Math.sin(a) * 0.3 * w); c.lineTo(Math.cos(b) * 0.3 * w, Math.sin(b) * 0.3 * w); c.stroke(); }
			});
			var circle = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({ map: runeT, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
			circle.rotation.x = -Math.PI / 2; circle.position.y = F + 0.05; g.add(circle);
			// candles and pillars
			var wax = std("#efe4c8", 0.8), flameM = new THREE.MeshBasicMaterial({ color: "#ffcf6b" }), stoneP = std("#2b2e35", 0.9), flames = [];
			[[-14, -12], [15, -10], [-13, 13], [14, 12]].forEach(function (p, i) {
				var hh = 1.6 + (i % 2) * 0.8;
				cyl(g, 0.2, 0.22, hh, wax, p[0] * 0.55, F + 13.5 + hh / 2 - 0.2, p[1] * 0.55, 12);
				var fl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), flameM); fl.scale.set(0.7, 1.5, 0.7); fl.position.set(p[0] * 0.55, F + 13.5 + hh + 0.05, p[1] * 0.55); g.add(fl); flames.push(fl);
			});
			[[-45, -45], [45, -45], [-45, 45], [45, 45], [-70, 0], [70, 0]].forEach(function (p) {
				cyl(g, 3.5, 4, 70, stoneP, p[0], F + 35, p[1], 16);
				var rb = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.3, 8, 32), new THREE.MeshBasicMaterial({ color: "#3fd0ff" })); rb.rotation.x = Math.PI / 2; rb.position.set(p[0], F + 20, p[1]); g.add(rb);
			});
			var cand = light(new THREE.PointLight("#ffb257", 70, 60, 1.6)); cand.position.set(0, 9, 0);
			var rune = light(new THREE.PointLight("#5fd8ff", 40, 90, 1.4)); rune.position.set(0, 8, -6);
			anims.push(function (t) { cand.intensity = 65 + 12 * Math.sin(t * 7.3) + 10 * Math.sin(t * 13.1); flames.forEach(function (f, i) { f.scale.y = 1.4 + 0.25 * Math.sin(t * 9 + i * 2); }); circle.material.opacity = 0.7 + 0.18 * Math.sin(t * 1.3); circle.rotation.z = t * 0.03; });
			this.key.intensity = 0.9; this.key.color.set("#c9d6ff");
		} else if (name === "arena" || name === "splinterlands") {
			var SL = name === "splinterlands", IMG = window.MES_CHESS_IMG || "/chess/img/";
			// an original fantasy battle arena (card-battle look): the board sits on a stone dais in the middle of a sand floor, the
			// round arena wall shows the AI-painted crowd (bg-arena.jpg, original art), with braziers and coloured banners
			scene.background = new THREE.Color("#2a1a2e"); scene.fog = new THREE.Fog("#3a2433", 120, 300);
			var sandT = (function () { var rr = rng(57); var t = tex(256, 256, function (c, w, h) { c.fillStyle = "#c9a36a"; c.fillRect(0, 0, w, h); for (var k = 0; k < 2600; k++) { var v = rr(); c.fillStyle = v < 0.5 ? "rgba(120,84,40," + (0.12 + rr() * 0.2) + ")" : "rgba(250,225,170," + (0.1 + rr() * 0.2) + ")"; c.fillRect(rr() * w, rr() * h, 1 + rr() * 3, 1 + rr() * 3); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 16); return t; })();
			var daisT = (function () { var rr = rng(61); var t = tex(256, 256, function (c, w, h) { c.fillStyle = "#4d4650"; c.fillRect(0, 0, w, h); for (var y = 0; y < h; y += 64) for (var x = ((y / 64) % 2) * 32; x < w + 64; x += 64) { var v = rr() * 24 - 12; c.fillStyle = "rgb(" + (92 + v) + "," + (84 + v) + "," + (96 + v) + ")"; c.fillRect(x + 2, y + 2, 60, 60); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t; })();
			F = table(g, std("#ffffff", 0.85, { map: daisT }), std("#3b3440", 0.9), 19, 19, 13.5, true);
			var fl = new THREE.Mesh(new THREE.CircleGeometry(90, 64), std("#ffffff", 1, { map: sandT })); fl.rotation.x = -Math.PI / 2; fl.position.y = F; fl.receiveShadow = true; g.add(fl);
			// gold-trimmed steps round the dais, like the frame of a playing card
			var gold = std("#d4a63a", 0.35, { metalness: 0.7 }), purple = std("#3a1f4a", 0.7);
			cyl(g, 22, 24, 2, purple, 0, F + 1, 0, 48); cyl(g, 24.4, 24.4, 0.4, gold, 0, F + 2.05, 0, 48);
			cyl(g, 30, 32, 1, std("#5a5260", 0.9), 0, F + 0.5, 0, 48);
			// the arena wall: a cylinder seen from inside, the crowd picture repeated round it (mirrored so the joins match)
			var wallM = new THREE.MeshBasicMaterial({ color: "#5a4a58", side: THREE.BackSide, fog: false });
			var wall = new THREE.Mesh(new THREE.CylinderGeometry(84, 84, 70, 64, 1, true), wallM); wall.position.y = F + 35; g.add(wall);
			var aurl = (window.MES_CHESS_IMG || "/chess/img/") + "bg-arena.jpg?v=1", self2 = this;
			new THREE.TextureLoader().load(aurl, function (t) {
				if (self2.room !== g) return;
				t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.set(3, 0.62); t.offset.set(0, 0.38);
				wallM.map = t; wallM.color.set("#ffffff"); wallM.needsUpdate = true; self2.render();
			}, undefined, function () {});
			var sky = new THREE.Mesh(new THREE.CircleGeometry(84, 48), new THREE.MeshBasicMaterial({ color: "#e89a5a", fog: false })); sky.rotation.x = Math.PI / 2; sky.position.y = F + 70; g.add(sky);
			// braziers round the dais
			var iron = std("#2b2622", 0.6, { metalness: 0.5 }), fireM = new THREE.MeshBasicMaterial({ color: "#ffb347" }), fires = [];
			for (var bi = 0; bi < 6; bi++) {
				var ba = bi * Math.PI / 3 + Math.PI / 6, bx = Math.cos(ba) * 46, bz = Math.sin(ba) * 46;
				cyl(g, 0.7, 1.1, 9, iron, bx, F + 4.5, bz, 12); cyl(g, 3, 1.6, 2.2, iron, bx, F + 10, bz, 16);
				var fire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5, 10), fireM); fire.position.set(bx, F + 13.5, bz); g.add(fire); fires.push(fire);
			}
			// banners in five colours (fire, water, earth, light, shadow) on poles
			var banCols = ["#c0392b", "#2e6fd1", "#2e8b3e", "#e0b23a", "#7d3fb8", "#c0392b", "#2e6fd1", "#2e8b3e", "#e0b23a", "#7d3fb8"];
			// Splinterlands arena: the six splinters (fire, water, earth, life, death, dragon) with their official icons, used with permission
			var SPL = ["fire", "water", "earth", "life", "death", "dragon"], SPLC = { fire: "#c8352c", water: "#2a7fd0", earth: "#3a8f3c", life: "#e6d49a", death: "#6e3592", dragon: "#c99a10" };
			if (SL) banCols = SPL.concat(SPL).slice(0, 12).map(function (k) { return SPLC[k]; });
			banCols.forEach(function (col, i) {
				var a = (i + 0.5) * Math.PI * 2 / banCols.length, x = Math.cos(a) * 80, z = Math.sin(a) * 80, pg = new THREE.Group(); pg.position.set(x, F, z); pg.rotation.y = -a - Math.PI / 2;
				box(pg, 0.8, 40, 0.8, iron, 0, 20, 0); box(pg, 12, 0.6, 0.6, gold, 0, 38, 0);
				var bt = tex(64, 160, function (c, w, h) { c.fillStyle = col; c.fillRect(0, 0, w, h - 20); c.beginPath(); c.moveTo(0, h - 20); c.lineTo(w / 2, h); c.lineTo(w, h - 20); c.fill(); c.strokeStyle = "#f2d27a"; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 30); c.fillStyle = "#f2d27a"; c.beginPath(); c.arc(w / 2, 60, 14, 0, Math.PI * 2); c.fill(); });
				var ban = new THREE.Mesh(new THREE.PlaneGeometry(11, 26), new THREE.MeshStandardMaterial({ map: bt, side: THREE.DoubleSide, roughness: 0.9 })); ban.position.set(0, 24.5, 0.5); pg.add(ban);
				if (SL) {   // draw the splinter's icon over the gold disc once the SVG has loaded
					var ic = new Image(); ic.onload = function () { var c = bt.image.getContext("2d"); c.fillStyle = "#2a1438"; c.beginPath(); c.arc(32, 60, 20, 0, Math.PI * 2); c.fill(); c.drawImage(ic, 14, 42, 36, 36); bt.needsUpdate = true; self.render(); };
					ic.src = IMG + "splinterlands/el-" + SPL[i % 6] + ".svg";
				}
				g.add(pg);
			});
			if (SL) new THREE.TextureLoader().load(IMG + "splinterlands/logo.png?v=1", function (t) {
				if (self.room !== g) return;
				t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
				[0, Math.PI].forEach(function (ry) { var lm = new THREE.Mesh(new THREE.PlaneGeometry(46, 32), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false, depthWrite: false }));
					lm.position.set(Math.sin(ry) * 80, F + 40, -Math.cos(ry) * 80); lm.rotation.y = -ry; g.add(lm); });
				self.render();
			}, undefined, function () {});
			var fireL = light(new THREE.PointLight("#ff9d4a", 120, 120, 1.5)); fireL.position.set(0, 14, 0);
			var magic = light(new THREE.PointLight("#9b6bff", 50, 100, 1.4)); magic.position.set(-10, 20, -14);
			anims.push(function (t) { fireL.intensity = 110 + 15 * Math.sin(t * 6.1) + 10 * Math.sin(t * 11.7); fires.forEach(function (f, i) { f.scale.set(1, 1 + 0.18 * Math.sin(t * 8 + i * 1.7), 1); }); });
			this.key.intensity = 1.5; this.key.color.set("#ffe2b8");
		} else if (name === "space") {
			scene.background = new THREE.Color("#02030a"); scene.fog = null;
			var starG = new THREE.BufferGeometry(), pts = [];
			for (var s3 = 0; s3 < 2500; s3++) { var u = r() * 2 - 1, th3 = r() * Math.PI * 2, R3 = 300 + r() * 200, q = Math.sqrt(1 - u * u); pts.push(R3 * q * Math.cos(th3), R3 * u, R3 * q * Math.sin(th3)); }
			starG.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
			var stars = new THREE.Points(starG, new THREE.PointsMaterial({ color: "#ffffff", size: 1.4, sizeAttenuation: false })); g.add(stars);
			var planet = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), std("#ffffff", 0.9, { map: tex(512, 256, function (c, w, h) { for (var y = 0; y < h; y += 4) { var v = Math.sin(y * 0.09) * 30 + Math.random() * 15; c.fillStyle = "rgb(" + (170 + v) + "," + (110 + v * 0.6) + "," + (70 + v * 0.3) + ")"; c.fillRect(0, y, w, 4); } }) }));
			planet.position.set(-140, -40, -220);
			backdrop(this, g, "bg-space.jpg", { w: 1100, h: 461, d: 430, y: 60, v0: 0.25, v1: 1, fade: true, fadeTop: true });
			var ringM = new THREE.Mesh(new THREE.RingGeometry(80, 120, 64), new THREE.MeshBasicMaterial({ color: "#d9c39a", transparent: true, opacity: 0.35, side: THREE.DoubleSide })); ringM.position.copy(planet.position); ringM.rotation.x = 1.2; ringM.rotation.y = 0.3;
			var edge = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.06, 9.5), new THREE.MeshBasicMaterial({ color: "#3fa9ff", transparent: true, opacity: 0.7 })); edge.position.y = -0.36; g.add(edge);
			var glow = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: tex(128, 128, function (c, w, h) { var gr = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(63,169,255,0.5)"); gr.addColorStop(1, "rgba(63,169,255,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false }));
			glow.rotation.x = -Math.PI / 2; glow.position.y = -0.5; g.add(glow);
			anims.push(function (t) { stars.rotation.y = t * 0.004; planet.rotation.y = t * 0.03; edge.material.opacity = 0.5 + 0.25 * Math.sin(t * 1.5); });
			var rim = light(new THREE.PointLight("#5ab0ff", 60, 40, 1.2)); rim.position.set(6, 3, -8);
			this.key.color.set("#f0f4ff"); this.key.intensity = 2;
		}
		if (name !== "park") this.key.position.set(-5, 14, 7);
		this.render();
	};

	window.CH3D = { ROOMS: ROOMS, SETS: SETS, create: create };
})();
