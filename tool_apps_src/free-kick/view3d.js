/* MES Free Kicks & Penalties: the 3D view (window.FK3D). Only drawing: positions come from lib.js / app.js exactly as in 2D.
   three.js 0.170.0 from jsDelivr (unpkg fallback), loaded the first time 3D is shown.
   Coordinates: three X = pitch x, three Y = height z, three Z = pitch y (out from the goal line toward the kicker).
   API: FK3D.create(el) -> Promise<view>; view.size(w, h); view.frame(info); view.pickGoal(clientX, clientY) -> {x, z} | null; view.hover(). */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var THREE = null, loading = null;
	var URLS = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "https://unpkg.com/three@0.170.0/build/three.module.min.js"];
	var ADD = null;      // GLTFLoader + SkeletonUtils + BufferGeometryUtils (through the page's import map; null = code-built players only)
	function load() {
		if (THREE) return Promise.resolve(THREE);
		if (loading) return loading;
		var imp = new Function("u", "return import(u)");
		loading = imp("three").catch(function () { return imp(URLS[0]); }).catch(function () { return imp(URLS[1]); }).then(function (m) { THREE = m; return m; }, function (e) { loading = null; throw e; });
		return loading;
	}
	/* the rigged player model (Quaternius "Man", CC0): loaded once, cloned per player. Its bones are driven from the code-built
	   rig (person() below), so every pose the game already has (run-up, strike, set, dives, wall jump) moves the real body. */
	var MODEL = null, modelP = null, MODEL_URL = "/free-kick/models/man.glb?v=1";
	function loadModel() {
		if (modelP) return modelP;
		var imp = new Function("u", "return import(u)");
		modelP = Promise.all([imp("three/addons/loaders/GLTFLoader.js"), imp("three/addons/utils/SkeletonUtils.js"), imp("three/addons/utils/BufferGeometryUtils.js")]).then(function (m) {
			ADD = { GLTFLoader: m[0].GLTFLoader, SU: m[1], BGU: m[2] };
			return new Promise(function (ok, bad) { new ADD.GLTFLoader().load(MODEL_URL, ok, undefined, bad); });
		}).then(function (g) { MODEL = prepModel(g.scene); return MODEL; }).catch(function (e) { try { console.warn("Free kick: player model not loaded, using the simple players", e); } catch (x) { /* ok */ } return null; });
		return modelP;
	}
	/* smooth the low-poly shading (merge the flat-shaded corners, then soft normals) and note which way is "up" in the mesh */
	function prepModel(scene) {
		scene.updateMatrixWorld(true);
		scene.traverse(function (o) {
			if (!o.isSkinnedMesh) return;
			var g = o.geometry; g.deleteAttribute("normal");
			var m = ADD.BGU.mergeVertices(g, 1e-4); m.computeVertexNormals(); o.geometry = m;
			o.castShadow = true; o.frustumCulled = false;
		});
		var bb = new THREE.Box3().setFromObject(scene);
		scene.userData.h = bb.max.y - bb.min.y; scene.userData.minY = bb.min.y;
		return scene;
	}
	var IMG = "/free-kick/img/";
	function canvasTex(w, h, draw) { var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

	function create(el) {
		return load().then(function () {
			var t = document.createElement("canvas");
			if (!(t.getContext("webgl2") || t.getContext("webgl"))) throw new Error("WebGL is switched off in this browser");
			return new View(el);
		});
	}
	function View(el) {
		var G = window.MESFreeKick.G, self = this;
		this.el = el; this.G = G;
		var R = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
		R.domElement.className = "fk-cv3";
		R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
		el.appendChild(R.domElement);
		var sc = this.scene = new THREE.Scene();
		sc.background = new THREE.Color("#8fc3ea");
		sc.fog = new THREE.Fog("#a9cfe9", 70, 170);
		this.cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 400);
		this.eye = new THREE.Vector3(0, 1.8, 25); this.look = new THREE.Vector3(0, 1.2, 0);
		this.hemi = new THREE.HemisphereLight("#eef6ff", "#2d5a2a", 1.1); sc.add(this.hemi);
		var sun = this.sun = new THREE.DirectionalLight("#fff4dc", 1.7); sun.position.set(-18, 34, 26); sun.target.position.set(0, 0, 12); sc.add(sun); sc.add(sun.target);
		sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
		var scam = sun.shadow.camera; scam.left = -26; scam.right = 26; scam.top = 30; scam.bottom = -22; scam.near = 5; scam.far = 90;
		this.ray = new THREE.Raycaster();
		// grass with the markings painted in (x -60..60, y -20..100 -> canvas)
		var gTex = canvasTex(2048, 2048, function (c, w, h) {
			var X = function (x) { return (x + 60) / 120 * w; }, Y = function (y) { return (y + 20) / 120 * h; }, px = w / 120;
			for (var y = -20; y < 100; y += 5) { c.fillStyle = Math.round((y + 20) / 5) % 2 ? "#3d9a49" : "#48a855"; c.fillRect(0, Y(y), w, 5 * px + 1); }
			var img = c.getImageData(0, 0, w, h), d = img.data;
			for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * 16; d[i] += n * 0.6; d[i + 1] += n; d[i + 2] += n * 0.5; }
			c.putImageData(img, 0, 0);
			c.strokeStyle = "rgba(255,255,255,0.92)"; c.lineWidth = 0.12 * px;
			c.beginPath(); c.moveTo(X(-34), Y(0)); c.lineTo(X(34), Y(0)); c.stroke();
			c.strokeRect(X(-G.boxX), Y(0), G.boxX * 2 * px, G.boxY * px);
			c.strokeRect(X(-G.sixX), Y(0), G.sixX * 2 * px, G.sixY * px);
			c.beginPath(); c.moveTo(X(-34), Y(0)); c.lineTo(X(-34), Y(100)); c.moveTo(X(34), Y(0)); c.lineTo(X(34), Y(100)); c.stroke();
			c.beginPath(); c.arc(X(0), Y(G.penY), G.arcR * px, 0.205 * Math.PI, 0.795 * Math.PI); c.stroke();
			c.fillStyle = "#fff"; c.beginPath(); c.arc(X(0), Y(G.penY), 0.13 * px, 0, 7); c.fill();
			c.beginPath(); c.arc(X(0), Y(52.5), 9.15 * px, 0, 7); c.stroke(); c.beginPath(); c.moveTo(X(-34), Y(52.5)); c.lineTo(X(34), Y(52.5)); c.stroke();
		});
		// real grass detail (Gemini picture, grey, tiled every 2.5 m) multiplied over the painted stripes and lines
		var det = { value: null }, rep = { value: 0 }, gMat = new THREE.MeshStandardMaterial({ map: gTex, roughness: 1 });
		[gMat].forEach(function (m) {
			m.onBeforeCompile = function (sh) {
				sh.uniforms.uDet = det; sh.uniforms.uRep = rep;
				sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uDet;\nuniform float uRep;")
					.replace("#include <map_fragment>", "#include <map_fragment>\n#ifdef USE_MAP\nif (uRep > 0.0) { vec3 dd = texture2D(uDet, vMapUv * uRep).rgb; diffuseColor.rgb *= mix(vec3(1.0), dd * 1.6, 0.85); }\n#endif");
			};
		});
		new THREE.TextureLoader().load(IMG + "grass.jpg?v=1", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; det.value = t; rep.value = 48; self.dirty = true; self.kick && self.kick(); });
		var grass = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), gMat);
		grass.rotation.x = -Math.PI / 2; grass.position.set(0, 0, 40); grass.receiveShadow = true; sc.add(grass);
		var outer = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: "#356f35", roughness: 1 }));
		outer.rotation.x = -Math.PI / 2; outer.position.set(0, -0.02, 40); sc.add(outer);
		// goal frame
		var white = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.4 });
		var pr = G.postR, px = G.postX, top = G.barZ + pr, ly = G.lineY;
		[-1, 1].forEach(function (s) { var p = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, top + pr, 16), white); p.position.set(s * px, (top + pr) / 2, ly); p.castShadow = true; sc.add(p); });
		var bar = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, px * 2 + pr * 2, 16), white); bar.rotation.z = Math.PI / 2; bar.position.set(0, top, ly); bar.castShadow = true; sc.add(bar);
		// the net: back, roof and sides as a grid of thin lines
		var back = -G.depth + ly, pts = [], step = 0.14, h2 = 1.6;
		function seg(a, b) { pts.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
		for (var x = -px; x <= px + 0.001; x += step) { seg([x, 0, back], [x, h2, back]); seg([x, h2, back], [x, top, ly]); }
		for (var z = 0; z <= h2 + 0.001; z += step) seg([-px, z, back], [px, z, back]);
		for (var u = 0; u <= 1.0001; u += step / 2.2) { var yy = h2 + (top - h2) * u, zz = back + (ly - back) * u; seg([-px, yy, zz], [px, yy, zz]); }
		[-1, 1].forEach(function (s) {
			for (var zz2 = back; zz2 <= ly + 0.001; zz2 += step) { var fz = (zz2 - back) / (ly - back); seg([s * px, 0, zz2], [s * px, h2 + (top - h2) * fz, zz2]); }
			for (var yy2 = 0; yy2 <= top; yy2 += step) { var zb = yy2 <= h2 ? back : back + (ly - back) * (yy2 - h2) / (top - h2); seg([s * px, yy2, zb], [s * px, yy2, ly]); }
		});
		var ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
		this.netMat = new THREE.LineBasicMaterial({ color: "#f1f3f5", transparent: true, opacity: 0.55 });
		this.netGeo = ng; this.netBase = new Float32Array(pts);
		var netLines = new THREE.LineSegments(ng, this.netMat); netLines.frustumCulled = false; sc.add(netLines);
		var supp = new THREE.MeshStandardMaterial({ color: "#d0d4d9", roughness: 0.5 });
		[-1, 1].forEach(function (s) { var r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h2, 8), supp); r.position.set(s * px, h2 / 2, back); sc.add(r); });
		// stands + crowd behind the goal and along both sides
		this.crowdMat = new THREE.MeshStandardMaterial({ map: canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = "#2b3442"; c.fillRect(0, 0, w, h);
			var cols = ["#d9480f", "#1c7ed6", "#f8f9fa", "#fab005", "#2f9e44", "#c92a2a", "#343a40", "#e6b98f"];
			for (var i = 0; i < 2600; i++) { c.fillStyle = cols[(Math.random() * cols.length) | 0]; c.fillRect(Math.random() * w, Math.random() * h, 3, 4); }
		}), roughness: 1, side: THREE.DoubleSide });
		this.crowdMat.map.wrapS = THREE.RepeatWrapping; this.crowdMat.map.repeat.set(6, 1);
		var stands = this.stands = new THREE.Group();
		// a stadium bowl: each stand = a sloping bank of seats (the crowd picture) above a concrete front wall, a back wall, a roof
		// on steel posts with a dark fascia; floodlight pylons in the four corners (they glow at night)
		var concrete = new THREE.MeshStandardMaterial({ color: "#9aa1a9", roughness: 0.9 }), steel = new THREE.MeshStandardMaterial({ color: "#5b636d", roughness: 0.5, metalness: 0.4 });
		var fascia = new THREE.MeshStandardMaterial({ color: "#1d2733", roughness: 0.6 }), roofMat = new THREE.MeshStandardMaterial({ color: "#c9ced4", roughness: 0.7, side: THREE.DoubleSide });
		function stand(len, cx, cz, rotY, depth) {
			var g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = rotY;
			var d = depth || 22, front = 1.4, rise = 16, slope = Math.sqrt(d * d + rise * rise), ang = Math.atan2(rise, d);
			var wall = new THREE.Mesh(new THREE.BoxGeometry(len, front, 0.4), concrete); wall.position.set(0, front / 2, 0); g.add(wall);
			var bank = new THREE.Mesh(new THREE.PlaneGeometry(len, slope), self.crowdMat); bank.rotation.x = -(Math.PI / 2 - ang); bank.position.set(0, front + rise / 2, -d / 2); g.add(bank);
			// seat rows: thin dark lines across the bank so it reads as steps
			var rows = new THREE.Mesh(new THREE.PlaneGeometry(len, slope), new THREE.MeshBasicMaterial({ map: self.rowTex, transparent: true, depthWrite: false }));
			rows.rotation.copy(bank.rotation); rows.position.copy(bank.position); rows.position.addScaledVector(new THREE.Vector3(0, Math.cos(ang), Math.sin(ang)), 0.02); g.add(rows);
			var back = new THREE.Mesh(new THREE.BoxGeometry(len, front + rise + 6, 0.6), concrete); back.position.set(0, (front + rise + 6) / 2, -d - 0.3); g.add(back);
			var roof = new THREE.Mesh(new THREE.PlaneGeometry(len, d + 4), roofMat); roof.rotation.x = -Math.PI / 2 + 0.06; roof.position.set(0, front + rise + 6, -d / 2 + 1); g.add(roof);
			var fa = new THREE.Mesh(new THREE.BoxGeometry(len, 1.2, 0.3), fascia); fa.position.set(0, front + rise + 5.6, 3); g.add(fa);
			for (var x = -len / 2 + 6; x <= len / 2 - 6; x += 18) { var post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, front + rise + 6, 8), steel); post.position.set(x, (front + rise + 6) / 2, -d + 1.5); g.add(post); }
			stands.add(g); return g;
		}
		this.rowTex = canvasTex(16, 256, function (c, w, h) { for (var i = 0; i < h; i += 8) { c.fillStyle = "rgba(10,14,20,0.55)"; c.fillRect(0, i, w, 2); } });
		this.rowTex.wrapT = THREE.RepeatWrapping; this.rowTex.repeat.set(1, 6);
		stand(150, 0, -10, 0, 20); stand(170, -46, 45, Math.PI / 2); stand(170, 46, 45, -Math.PI / 2); stand(120, 0, 114, Math.PI);
		// floodlights
		this.floods = [];
		var lampMat = this.lampMat = new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff6d5", emissiveIntensity: 0.4, roughness: 0.3 });
		[[-44, -9], [44, -9], [-44, 110], [44, 110]].forEach(function (q) {
			var t = new THREE.Group(); t.position.set(q[0], 0, q[1]);
			var mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 44, 10), steel); mast.position.y = 22; t.add(mast);
			var head = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 0.6), steel); head.position.set(0, 45, 0); t.add(head);
			var face = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4), lampMat); face.position.set(0, 45, 0.31); t.add(face);
			t.lookAt(0, 0, 40); t.rotation.x = 0; stands.add(t); self.floods.push(t);
		});
		var boardTex = canvasTex(1024, 64, function (c, w, h) {
			var grd = c.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, "#1c3d78"); grd.addColorStop(0.5, "#264d9b"); grd.addColorStop(1, "#1c3d78");
			c.fillStyle = grd; c.fillRect(0, 0, w, h); c.fillStyle = "#fff"; c.font = "bold 38px system-ui, sans-serif"; c.textAlign = "center";
			for (var i = 0; i < 4; i++) c.fillText(i % 2 ? "MES.FM" : "FREE KICKS", w * (i + 0.5) / 4, 46);
		});
		boardTex.wrapS = THREE.RepeatWrapping; boardTex.repeat.set(4, 1);
		var board = new THREE.Mesh(new THREE.PlaneGeometry(90, 0.9), new THREE.MeshBasicMaterial({ map: boardTex })); board.position.set(0, 0.45, -5); stands.add(board);
		sc.add(stands);
		new THREE.TextureLoader().load(IMG + "crowd.jpg?v=1", function (t) { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.set(3, 1); self.crowdMat.map = t; self.crowdMat.needsUpdate = true; self.draw(); });
		// ball
		var bTex = canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = "#f8f9fa"; c.fillRect(0, 0, w, h);
			c.fillStyle = "#1e2733";
			for (var i = 0; i < 12; i++) { var cx = (i % 6) * w / 6 + (i >= 6 ? w / 12 : 0), cy = i >= 6 ? h * 0.72 : h * 0.28; c.beginPath(); for (var k = 0; k < 5; k++) { var a = k / 5 * Math.PI * 2 - Math.PI / 2; c.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 30); } c.fill(); }
		});
		this.ball = new THREE.Mesh(new THREE.SphereGeometry(G.R, 32, 18), new THREE.MeshStandardMaterial({ map: bTex, roughness: 0.45 }));
		this.ball.castShadow = true; sc.add(this.ball);
		var shadowTex = canvasTex(64, 64, function (c, w) { var g = c.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); g.addColorStop(0, "rgba(0,0,0,0.55)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(0, 0, w, w); });
		this.shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
		this.ballShadow = this.blob(0.3); sc.add(this.ballShadow);
		this.prevBall = null;
		// players: low-poly 3D people built from simple shapes (they cast real shadows)
		this.kit = {
			wall: { shirt: "#1c4aa0", shorts: "#f8f9fa", socks: "#1c4aa0", trim: "#ffffff" },
			keeper: { shirt: "#a9e34b", shorts: "#212529", socks: "#a9e34b", trim: "#212529", gloves: "#f8f9fa" },
			kicker: { shirt: "#c92a2a", shorts: "#f8f9fa", socks: "#c92a2a", trim: "#ffffff" }
		};
		this.wallGroup = new THREE.Group(); sc.add(this.wallGroup); this.wallMen = [];
		this.keeperP = this.person(this.kit.keeper, 1, 1.0, "#3b2a20"); sc.add(this.keeperP.root);
		this.kickerP = this.person(this.kit.kicker, 10, 0.98, "#1f1611"); sc.add(this.kickerP.root);
		this.fallT = 0; this.free = null; this.t0 = performance.now();
		loadModel().then(function (mdl) { if (!mdl) return; (self.people || []).forEach(function (P) { self.attachSkin(P); }); self.kick(); });
		// marks
		this.aimMark = this.ringMesh("#ffd43b", 0.22, true); sc.add(this.aimMark);
		this.diveMark = this.ringMesh("#69db7c", 0.26, false); sc.add(this.diveMark);
		this.targetGroup = new THREE.Group(); sc.add(this.targetGroup);
		this.guide = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: "#ffffff", dashSize: 0.18, gapSize: 0.22, transparent: true, opacity: 0.95 }));
		this.guide.frustumCulled = false; sc.add(this.guide);
		this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: "#ffd43b", transparent: true, opacity: 0.6 }));
		this.trail.frustumCulled = false; sc.add(this.trail);
		this.trailPts = [];
		this.w = 300; this.h = 200; this.info = null; this.wallKey = "";
	}
	var PS = {};   // shared geometries (made once)
	function geo() {
		if (PS.cap) return PS;
		PS.cap = function (r, l) { var k = r + "|" + l; return PS[k] || (PS[k] = new THREE.CapsuleGeometry(r, l, 4, 10)); };
		PS.head = new THREE.SphereGeometry(0.112, 18, 14);
		PS.hair = new THREE.SphereGeometry(0.119, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
		PS.hand = new THREE.SphereGeometry(0.048, 10, 8);
		PS.glove = new THREE.BoxGeometry(0.12, 0.15, 0.06);
		PS.boot = new THREE.BoxGeometry(0.088, 0.062, 0.235);
		PS.shorts = new THREE.CylinderGeometry(0.165, 0.175, 0.24, 14);
		PS.neck = new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10);
		PS.eye = new THREE.SphereGeometry(0.014, 6, 5);
		PS.num = new THREE.PlaneGeometry(0.2, 0.2);
		return PS;
	}
	var MATC = {};
	function mat(col, rough) { var k = col + "|" + (rough || 0.75); return MATC[k] || (MATC[k] = new THREE.MeshStandardMaterial({ color: col, roughness: rough || 0.75 })); }
	var SKINS = ["#e6b98f", "#c68a5e", "#8d5a3b", "#f1c9a5", "#a8704a", "#5c3a24"], HAIRS = ["#1f1611", "#3b2a20", "#6b4a2b", "#111111", "#a0703c", "#2a1d14"];
	/** a person: root on the ground between the feet, facing +Z (three), about 1.85 m tall. Returns the joints. */
	View.prototype.person = function (kit, num, scale, hair, skinI) {
		var P = geo(), self = this, skin = mat(SKINS[(skinI || 0) % SKINS.length], 0.65);
		var root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.scale.setScalar(scale || 1);
		var parts = [], extras = [];
		function m(g, mt, x, y, z, parent) { var o = new THREE.Mesh(g, mt); o.position.set(x || 0, y || 0, z || 0); o.castShadow = true; (parent || body).add(o); parts.push(o); return o; }
		function grp(x, y, z, parent) { var o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; }
		var pelvis = grp(0, 0.97, 0, body);
		var sh = m(P.shorts, mat(kit.shorts), 0, -0.05, 0, pelvis); sh.scale.set(1, 1, 0.72);
		var torso = grp(0, 0.05, 0, pelvis);
		var chest = m(P.cap(0.16, 0.3), mat(kit.shirt, 0.6), 0, 0.29, 0, torso); chest.scale.set(1.22, 1, 0.74);
		m(P.neck, skin, 0, 0.56, 0, torso);
		var head = grp(0, 0.62, 0, torso);
		m(P.head, skin, 0, 0.1, 0, head);
		var hr = m(P.hair, mat(hair || HAIRS[0], 0.9), 0, 0.11, -0.012, head); hr.rotation.x = -0.25;
		var em = mat("#1b1b1b", 0.4); m(P.eye, em, 0.038, 0.115, 0.1, head); m(P.eye, em, -0.038, 0.115, 0.1, head);
		// number on the back, crest on the front
		var nt = canvasTex(128, 128, function (c, w, h) { c.font = "800 92px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 8; c.strokeStyle = "rgba(0,0,0,0.35)"; c.strokeText(String(num), w / 2, h / 2 + 4); c.fillStyle = kit.trim; c.fillText(String(num), w / 2, h / 2 + 4); });
		var nm = new THREE.Mesh(P.num, new THREE.MeshStandardMaterial({ map: nt, transparent: true, roughness: 0.7, depthWrite: false })); nm.position.set(0, 0.32, -0.123); nm.rotation.y = Math.PI; torso.add(nm); extras.push({ o: nm, bone: "Torso" });
		var cm = new THREE.Mesh(P.num, new THREE.MeshStandardMaterial({ map: nt, transparent: true, roughness: 0.7, depthWrite: false })); cm.scale.setScalar(0.45); cm.position.set(-0.07, 0.4, 0.122); torso.add(cm); extras.push({ o: cm, bone: "Torso" });
		function arm(sx) {
			var s = grp(sx * 0.215, 0.49, 0, torso);
			m(P.cap(0.066, 0.08), mat(kit.shirt, 0.6), 0, -0.07, 0, s);
			m(P.cap(0.052, 0.2), kit.gloves ? mat(kit.shirt, 0.6) : skin, 0, -0.15, 0, s);
			var e = grp(0, -0.29, 0, s);
			m(P.cap(0.045, 0.19), kit.gloves ? mat(kit.shirt, 0.6) : skin, 0, -0.12, 0, e);
			if (kit.gloves) { var gl = m(P.glove, mat(kit.gloves, 0.5), 0, -0.28, 0.005, e); gl.userData.glove = 1; parts.pop(); extras.push({ o: gl, bone: sx > 0 ? "PalmL" : "PalmR" }); } else m(P.hand, skin, 0, -0.26, 0, e);
			return { s: s, e: e };
		}
		function leg(sx) {
			var h = grp(sx * 0.095, -0.07, 0, pelvis);
			m(P.cap(0.072, 0.26), skin, 0, -0.2, 0, h);
			var k = grp(0, -0.43, 0, h);
			m(P.cap(0.058, 0.27), mat(kit.socks, 0.8), 0, -0.19, 0, k);
			boots.push(m(P.boot, mat("#151515", 0.45), 0, -0.42, 0.04, k));
			return { h: h, k: k };
		}
		var boots = [], L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1);
		var shadow = this.blob(0.42); shadow.material = this.shadowMat; this.scene.add(shadow);
		var Pp = { root: root, body: body, pelvis: pelvis, torso: torso, head: head, aL: L.s, eL: L.e, aR: R.s, eR: R.e, lL: LL.h, kL: LL.k, lR: RL.h, kR: RL.k, shadow: shadow, boots: boots,
			parts: parts, extras: extras, info: { kit: kit, hair: hair, skinI: skinI } };
		(this.people || (this.people = [])).push(Pp);
		if (MODEL) this.attachSkin(Pp);
		return Pp;
	};
	/* ---- the rigged model on top of a code-built person ----
	   Each bone follows one group of the code rig: its world rotation = the group's world rotation x a fixed offset worked out
	   once with both standing straight (bone direction lined up with the group's "down" = the limb). Hips follow the pelvis
	   position; the feet (separate IK bones in this model) are put at the end of the shins. */
	var BMAP = [["Body", "pelvis"], ["Hips", "pelvis"], ["Torso", "torso"], ["Head", "head"], ["UpperArmL", "aL"], ["LowerArmL", "eL"], ["UpperArmR", "aR"], ["LowerArmR", "eR"],
		["UpperLegL", "lL"], ["LowerLegL", "kL"], ["UpperLegR", "lR"], ["LowerLegR", "kR"], ["FootL", "kL"], ["FootR", "kR"]];
	var CHILD = { UpperArmL: "LowerArmL", LowerArmL: "PalmL", UpperArmR: "LowerArmR", LowerArmR: "PalmR", UpperLegL: "LowerLegL", UpperLegR: "LowerLegR" };
	function sockMat(base, kit, skinCol) {
		// the model's legs are bare from the shorts down: paint long socks (shin to ankle) in the kit colour by bind-pose height
		var m = base.clone(); m.color = new THREE.Color(skinCol); m.roughness = 0.65; m.flatShading = false;
		var glove = new THREE.Color(kit.gloves || skinCol), sock = new THREE.Color(kit.socks), lo = m.userData.lo, hi = m.userData.hi;
		m.onBeforeCompile = function (sh) {
			sh.uniforms.uSock = { value: sock }; sh.uniforms.uGlove = { value: glove };
			sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float bindH;\nvarying float vBH;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBH = bindH;");
			sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uSock;\nuniform vec3 uGlove;\nvarying float vBH;").replace("#include <color_fragment>", "#include <color_fragment>\nif (vBH < 0.5) diffuseColor.rgb = uSock; else if (vBH > 1.5) diffuseColor.rgb = uGlove;");
		};
		m.customProgramCacheKey = function () { return "sock"; };
		return m;
	}
	View.prototype.attachSkin = function (P) {
		if (!MODEL || P.skin) return;
		var I = P.info, kit = I.kit, model = ADD.SU.clone(MODEL), self = this;
		var H = MODEL.userData.h, sc = 1.83 / H;
		model.scale.setScalar(sc); model.position.set(0, -MODEL.userData.minY * sc, 0);
		var skinCol = SKINS[(I.skinI || 0) % SKINS.length], hairCol = I.hair || HAIRS[0];
		var bones = {}, meshes = [];
		model.traverse(function (o) {
			if (o.isBone) bones[o.name.replace(/[.]/g, "")] = o;
			if (o.isSkinnedMesh) {
				meshes.push(o); o.castShadow = true;
				// long socks: every vertex moved mostly by a shin bone gets the sock colour (the model's legs are bare)
				var g = o.geometry;
				if (!g.getAttribute("bindH")) {
					var shinJ = [], handJ = [], jn = o.skeleton.bones.map(function (b) { return b.name.replace(/[.]/g, ""); });
					jn.forEach(function (n, i) { if (n === "LowerLegL" || n === "LowerLegR") shinJ.push(i); if (/^(Palm|MiddleHand|Fingers|Thumb)/.test(n)) handJ.push(i); });
					var si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight"), arr = new Float32Array(si.count);
					for (var i = 0; i < si.count; i++) {
						var best = -1, bw = -1;
						for (var c = 0; c < 4; c++) { var wv = sw.getComponent(i, c); if (wv > bw) { bw = wv; best = si.getComponent(i, c); } }
						arr[i] = shinJ.indexOf(best) >= 0 ? 0 : handJ.indexOf(best) >= 0 ? 2 : 1;
					}
					g.setAttribute("bindH", new THREE.BufferAttribute(arr, 1));
				}
				var mats = Array.isArray(o.material) ? o.material : [o.material];
				var nm = mats.map(function (m0) {
					var n = (m0.name || "").toLowerCase(), m;
					if (n === "skin") return sockMat(m0, kit, skinCol);
					m = m0.clone(); m.flatShading = false;
					if (n === "shirt") { m.color = new THREE.Color(kit.shirt); m.roughness = 0.6; }
					else if (n === "pants") { m.color = new THREE.Color(kit.shorts); m.roughness = 0.7; }
					else if (n === "socks") { m.color = new THREE.Color(kit.boots || "#151515"); m.roughness = 0.45; }
					else if (n === "hair") { m.color = new THREE.Color(hairCol); m.roughness = 0.9; }
					return m;
				});
				o.material = Array.isArray(o.material) ? nm : nm[0];
			}
		});
		P.body.add(model);
		// offsets, with the code rig standing straight at the origin
		var keepPos = P.root.position.clone(), keepRot = P.root.rotation.y;
		P.root.position.set(0, 0, 0); P.root.rotation.y = 0; pose(P, {});
		P.root.updateMatrixWorld(true);
		var q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), off = {};
		BMAP.forEach(function (bm) {
			var b = bones[bm[0]], g = P[bm[1]]; if (!b || !g) return;
			var qb = b.getWorldQuaternion(new THREE.Quaternion()), qg = g.getWorldQuaternion(new THREE.Quaternion());
			var align = new THREE.Quaternion();
			if (CHILD[bm[0]] && bones[CHILD[bm[0]]]) {
				// line the bone up with the limb (straight down in the rig)
				b.getWorldPosition(v1); bones[CHILD[bm[0]]].getWorldPosition(v2);
				align.setFromUnitVectors(v2.sub(v1).normalize(), new THREE.Vector3(0, -1, 0).applyQuaternion(qg));
			}
			off[bm[0]] = qg.clone().invert().multiply(align).multiply(qb);
		});
		// the thighs (and part of the shorts) hang on the model's "Body" bone, not on its hips: without this they stayed upright when the
		// pelvis tilted, and a diving keeper was bent in two
		var thigh = {}; ["Body", "Hips", "UpperLegL", "UpperLegR"].forEach(function (n) { if (bones[n]) thigh[n] = P.pelvis.worldToLocal(bones[n].getWorldPosition(new THREE.Vector3())); });
		var shin = {};
		["L", "R"].forEach(function (k) { shin[k] = bones["LowerLeg" + k].getWorldPosition(new THREE.Vector3()).distanceTo(bones["Foot" + k].getWorldPosition(new THREE.Vector3())); });
		var ankle = Math.min(bones.FootL.getWorldPosition(new THREE.Vector3()).y, bones.FootR.getWorldPosition(new THREE.Vector3()).y);
		P.skin = { model: model, bones: bones, off: off, thigh: thigh, shin: shin, ankle: ankle, meshes: meshes };
		// gloves / numbers move to the model's bones
		P.extras.forEach(function (x) { var b = bones[x.bone]; if (!b) return; b.attach(x.o); if (x.o.userData.glove) x.o.visible = false; });
		if (kit.gloves) ["PalmL", "PalmR"].forEach(function (n) { if (bones[n]) bones[n].scale.multiplyScalar(1.3); });      // goalkeeper gloves are big
		// hide the code-built body (its groups still drive the bones)
		P.parts.forEach(function (o) { o.visible = false; o.userData.rig = 1; });
		P.root.position.copy(keepPos); P.root.rotation.y = keepRot;
		this.dirty = true;
	};
	var _qa = null, _qb = null, _va = null, _vb = null, _down = null;
	/** move the model's bones to the code rig's pose (call after the rig is posed and placed) */
	function syncSkin(P) {
		var S = P.skin; if (!S) return;
		if (!_qa) { _qa = new THREE.Quaternion(); _qb = new THREE.Quaternion(); _va = new THREE.Vector3(); _vb = new THREE.Vector3(); _down = new THREE.Vector3(); }
		P.root.updateMatrixWorld(true);
		var B = S.bones;
		for (var i = 0; i < BMAP.length; i++) {
			var bm = BMAP[i], b = B[bm[0]], g = P[bm[1]]; if (!b || !g) continue;
			b.updateWorldMatrix(true, false);
			if (S.thigh[bm[0]]) { _va.copy(S.thigh[bm[0]]); P.pelvis.localToWorld(_va); b.parent.worldToLocal(_va); b.position.copy(_va); }
			g.getWorldQuaternion(_qa).multiply(S.off[bm[0]]);              // wanted world rotation
			b.parent.getWorldQuaternion(_qb).invert();
			b.quaternion.copy(_qb.multiply(_qa));
			if (bm[0] === "FootL" || bm[0] === "FootR") {
				var k = bm[0].slice(-1), sh = B["LowerLeg" + k];
				sh.updateWorldMatrix(true, false); sh.getWorldPosition(_va);
				g.getWorldQuaternion(_qa); _down.set(0, -1, 0).applyQuaternion(_qa);
				_va.addScaledVector(_down, S.shin[k]); b.parent.worldToLocal(_va); b.position.copy(_va);
			}
			b.updateMatrixWorld(true);
		}
	}
	/* the model's lowest foot point (world y), for planting it on the grass */
	function skinLow(P) {
		var S = P.skin; if (!S) return null;
		S.bones.FootL.getWorldPosition(_va); S.bones.FootR.getWorldPosition(_vb);
		return Math.min(_va.y, _vb.y) - S.ankle * P.root.scale.y;
	}
	/** set a pose. p: pelvis offset (py), pelvis tilt (prx, prz), torso lean (tx, ty), head (hx), arms (aLx, aLz, eL, aRx, aRz, eR), legs (lLx, lLz, kL, lRx, lRz, kR) */
	function pose(P, p) {
		P.pelvis.position.set(p.px || 0, 0.97 + (p.py || 0), p.pz || 0);
		P.pelvis.rotation.set(p.prx || 0, p.pry || 0, p.prz || 0);
		P.torso.rotation.set(p.tx || 0, p.ty || 0, p.tz || 0);
		P.head.rotation.set(p.hx || 0, p.hy || 0, 0);
		P.aL.rotation.set(p.aLx || 0, 0, p.aLz || 0); P.eL.rotation.set(p.eL || 0, 0, 0);
		P.aR.rotation.set(p.aRx || 0, 0, p.aRz || 0); P.eR.rotation.set(p.eR || 0, 0, 0);
		P.lL.rotation.set(p.lLx || 0, 0, p.lLz || 0); P.kL.rotation.set(p.kL || 0, 0, 0);
		P.lR.rotation.set(p.lRx || 0, 0, p.lRz || 0); P.kR.rotation.set(p.kR || 0, 0, 0);
		if (P.skin) syncSkin(P);
	}
	function mix(a, b, u) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = (a[k] || 0) + ((b[k] || 0) - (a[k] || 0)) * u; for (k in a) if (!(k in b)) o[k] = a[k] * (1 - u); return o; }
	function alerp(a, b, u) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * u; }
	/* the same pose with left and right swapped (a left-footed kicker) */
	var SWAP = { aLx: "aRx", aRx: "aLx", aLz: "aRz", aRz: "aLz", eL: "eR", eR: "eL", lLx: "lRx", lRx: "lLx", lLz: "lRz", lRz: "lLz", kL: "kR", kR: "kL" }, NEG = { aLz: 1, aRz: 1, lLz: 1, lRz: 1, prz: 1, pry: 1, ty: 1, tz: 1, hy: 1, px: 1 };
	function mirrorPose(p) { var o = {}; for (var k in p) { var k2 = SWAP[k] || k; o[k2] = NEG[k2] ? -p[k] : p[k]; } return o; }
	function sm(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
	var POSE = {
		stand: { aLz: 0.13, aRz: -0.13, eL: -0.25, eR: -0.25, kL: 0.05, kR: 0.05 },
		ready: { py: -0.13, tx: 0.32, hx: -0.25, aLx: -0.75, aLz: 0.62, eL: -0.75, aRx: -0.75, aRz: -0.62, eR: -0.75, lLx: -0.42, lLz: 0.16, kL: 0.78, lRx: -0.42, lRz: -0.16, kR: 0.78 },
		wall: { aLx: -0.28, aLz: -0.32, eL: -0.95, aRx: -0.28, aRz: 0.32, eR: -0.95, kL: 0.08, kR: 0.08, hx: 0.1 },
		crouch: { py: -0.16, tx: 0.25, aLx: -0.4, aLz: -0.2, eL: -1.0, aRx: -0.4, aRz: 0.2, eR: -1.0, lLx: -0.6, kL: 1.1, lRx: -0.6, kR: 1.1 },
		tuck: { tx: 0.05, aLx: -0.1, aLz: -0.25, eL: -1.1, aRx: -0.1, aRz: 0.25, eR: -1.1, lLx: -0.35, kL: 0.95, lRx: -0.35, kR: 0.95, hx: -0.15 },
		cheer: { aLz: 2.55, aRz: -2.55, eL: -0.2, eR: -0.2, hx: -0.35, kL: 0.05, kR: 0.05 },
		sad: { tx: 0.35, hx: 0.5, aLz: 0.05, aRz: -0.05, eL: -0.1, eR: -0.1, kL: 0.1, kR: 0.1 }
	};
	/* the lowest point of a person in the world (the boots only, or every part): from each part's box corners */
	var BOX = null, VV = null;
	function lowY(P, bootsOnly) {
		if (!VV) VV = new THREE.Vector3();
		P.root.updateMatrixWorld(true);
		var lo = 99;
		function one(o) {
			if (!o.isMesh || o.material.transparent) return;
			if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
			var bb = o.geometry.boundingBox;
			for (var i = 0; i < 8; i++) { VV.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(o.matrixWorld); if (VV.y < lo) lo = VV.y; }
		}
		if (bootsOnly) P.boots.forEach(one); else P.root.traverse(one);
		return lo;
	}
	/* stand the person on the ground (feet planted, whatever the pose does to the legs), or at height "base" in the air */
	function plantP(P, base) {
		if (P.skin) { P.root.updateMatrixWorld(true); P.root.position.y += (base || 0) + 0.004 - skinLow(P); return; }
		P.root.position.y += (base || 0) + 0.003 - lowY(P, true);
	}
	/* the lowest point of the rig itself: every joint with the thickness of the body there. (The boxes of a skinned model are those of
	   the standing model, which is why a keeper who lay on the grass used to float half a metre above it.) */
	var THICK = [["pelvis", 0, 0, 0.15], ["torso", 0.12, 0, 0.14], ["torso", 0.42, 0.17, 0.09], ["torso", 0.42, -0.17, 0.09], ["head", 0.1, 0, 0.12], ["eL", 0, 0, 0.05], ["eR", 0, 0, 0.05], ["eL", -0.28, 0, 0.055], ["eR", -0.28, 0, 0.055], ["kL", 0, 0, 0.065], ["kR", 0, 0, 0.065], ["kL", -0.42, 0, 0.07], ["kR", -0.42, 0, 0.07]];
	function lowRig(P) { if (!VV) VV = new THREE.Vector3(); P.root.updateMatrixWorld(true); var lo = 99; THICK.forEach(function (q) { P[q[0]].localToWorld(VV.set(q[2], q[1], 0)); if (VV.y - q[3] < lo) lo = VV.y - q[3]; }); return lo; }
	/* two-bone reach: turns a limb (upper group g1, lower group g2, lengths a and b) so that its end is at the world point "to". The joint
	   between them bends toward the world direction "pole"; knee = 1 for legs, which fold the other way. */
	var RQ = null;
	function reach(g1, g2, a, b, to, pole, knee) {
		if (!RQ) RQ = { d: new THREE.Vector3(), h: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), x: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
		var R = RQ; g1.parent.updateWorldMatrix(true, false); g1.parent.getWorldQuaternion(R.q).invert(); g1.parent.getWorldScale(R.s);
		R.d.copy(to); g1.parent.worldToLocal(R.d).sub(g1.position); var D = R.d.length(); if (D < 1e-4) return; R.d.multiplyScalar(1 / D); D = Math.max(0.12, Math.min((a + b) * 0.998, D));
		R.h.copy(pole).applyQuaternion(R.q); R.h.addScaledVector(R.d, -R.h.dot(R.d)); if (R.h.lengthSq() < 1e-6) R.h.set(0, 0, 1).addScaledVector(R.d, -R.d.z); R.h.normalize();
		var ca = Math.max(-1, Math.min(1, (a * a + D * D - b * b) / (2 * a * D))), sa = Math.sqrt(1 - ca * ca), cb = Math.max(-1, Math.min(1, (a * a + b * b - D * D) / (2 * a * b))), bend = Math.PI - Math.acos(cb);
		R.y.copy(R.d).multiplyScalar(-ca).addScaledVector(R.h, -sa); R.z.copy(R.d).multiplyScalar(sa).addScaledVector(R.h, -ca).normalize(); if (knee) R.z.negate();
		R.x.crossVectors(R.y, R.z); R.m.makeBasis(R.x, R.y, R.z); g1.quaternion.setFromRotationMatrix(R.m); g2.rotation.set(knee ? bend : -bend, 0, 0);
	}
	/* ---- the goalkeeper's dive ----
	   The physics (lib.js) only knows where the gloves are and when; this makes a body do it the way a keeper does:
	   crouch and step (the near foot is planted and pushes off), fly with the body in one straight line and both arms going to the ball,
	   touch the ball, then gravity: fall, land on the side, slide a little, fold up, and after a save lift the head.
	   I.dv = {t0: the dive starts, t1: the gloves arrive, tc: the ball gets there, x, z: the target, kx}. If the ball comes later than the
	   gloves could, the drawn dive starts later or runs slower, so he never hangs in the air waiting for it. */
	View.prototype.diveBody = function (K, k, I, now, kface) {
		var d = I.dv; if (!d || !k.dive && !(I.settle && this.dk && this.dk.on)) { this.dk = null; return false; }
		var DK = this.dk; if (!DK || DK.key !== d.key) DK = this.dk = { key: d.key, tau: I.anim ? I.t : 9, now: now, on: 1, hip: null };
		var gap = Math.max(0, Math.min(0.1, (now - DK.now) / 1000)); if (I.anim) DK.tau = I.t; else DK.tau += gap; DK.now = now;
		var tau = DK.tau, late = d.tc > d.t1 + 0.02, dur = d.t1 - d.t0, ts = d.t0, te = d.t1; if (late) { dur = Math.min(d.tc - d.t0, Math.max(0.46, dur * 1.3)); te = d.tc; ts = te - dur; }
		var u = Math.max(0, Math.min(1, (tau - ts) / dur)), f = late ? u * u * (2 - u) : u * u * (3 - 2 * u), kx = d.kx, sd = d.x >= kx ? 1 : -1, sc = K.body.scale.x, R = 1.12 * sc, adx = Math.abs(d.x - kx);
		// where the hips and the line of the body are at the moment of the touch
		var hipZ = Math.max(0.24, Math.min(1.42, 0.2 + 0.52 * d.z)), cosA = Math.max(-0.12, Math.min(0.94, (d.z - hipZ) / R)), aF = Math.acos(cosA); if (Math.sin(aF) * R > adx + 0.15) aF = Math.min(aF, Math.asin(Math.min(1, (adx + 0.15) / R)) + (d.z < 0.6 ? 0.45 : 0)); hipZ = Math.max(0.22, d.z - Math.cos(aF) * R); if (d.z < 0.5) hipZ = Math.min(hipZ, 0.42);
		var hipX = d.x - sd * Math.sin(aF) * R, load = sm(Math.min(1, (tau - d.t0) / 0.13)), crouch = load * (1 - sm(u / 0.55)), air = Math.max(0, tau - te);
		var px = kx + (hipX - kx) * f + sd * 0.1 * load * (1 - u), pz = 0.84 * sc - 0.17 * crouch; pz += (hipZ - pz) * sm(Math.min(1, u * 1.08)); if (d.z > 1) pz += 0.1 * Math.sin(Math.PI * u) * (1 - u * 0.5);
		var ang = aF * sm(Math.min(1, u * 1.12)) + 0.16 * crouch;
		// after the touch: ballistic, then the grass
		var LIE = 0.165 * sc, vx = Math.min(3, Math.abs(hipX - kx) / dur * (late ? 0.9 : 0.35)), vz = d.z > 1.1 ? 0.5 : 0, fall = Math.max(0, hipZ - LIE), tl = (vz + Math.sqrt(vz * vz + 19.6 * fall)) / 9.8, g = Math.min(air, tl), down = Math.max(0, air - tl);
		if (air > 0) {
			pz = Math.max(LIE, hipZ + vz * g - 4.9 * g * g); if (down > 0) pz = LIE + 0.035 * Math.abs(Math.sin(Math.min(Math.PI, down * 16))) * Math.min(1, fall);
			var v2 = vx * 0.7, ds = Math.min(down, v2 / 6.5), raw = vx * g + v2 * ds - 3.25 * ds * ds, room = Math.max(0.05, 3.25 - Math.abs(hipX)); px = hipX + sd * room * (1 - Math.exp(-raw / room));
			ang = aF + (1.53 - aF) * sm(Math.min(1, air / Math.max(0.12, tl * 0.92)));
		}
		var land = sm(Math.min(1, air / Math.max(0.1, tl)) * 0.35 + Math.min(1, down / 0.5) * 0.65) * (air > 0 ? 1 : 0), rest = I.res === "goal" ? 0 : sm((down - 0.75) / 0.8), fly = sm((u - 0.3) / 0.5);
		// the trunk: chest open to the ball, a slight arch in the air, curled after the landing
		var p = mix(POSE.ready, { tx: -0.1, hx: -0.28, pry: 0 }, sm(u / 0.6)); p.py = 0; p.prz = -sd * ang; p.pry = sd * (0.22 * fly - 0.5 * land); p.tz = sd * (0.12 * crouch - 0.05 * fly + 0.34 * rest); p.tx = p.tx + (0.24 - p.tx) * land; p.hx = p.hx + (0.05 - p.hx) * land; p.hy = -sd * 0.15 * fly; p.ty = sd * 0.1 * fly;
		var sk = K.skin; K.skin = null; pose(K, p); K.root.position.set(px, 0, k.y); K.root.rotation.y = kface * (1 - sm(u / 0.5)); K.pelvis.position.set(0, pz / sc, 0); K.root.updateMatrixWorld(true);
		// legs: the near one is planted and pushes until it runs out of length, then trails straight; the far knee swings up and opens again
		var nr = sd > 0 ? "L" : "R", fr = sd > 0 ? "R" : "L", ca = Math.cos(ang), sa = Math.sin(ang), hipN = new THREE.Vector3(), hipF = new THREE.Vector3(), to = new THREE.Vector3(), pole = new THREE.Vector3(), LL = 0.85 * sc;
		K["l" + nr].getWorldPosition(hipN); K["l" + fr].getWorldPosition(hipF);
		function leg(side, hip, foot, blend, along, bend, fwd) {   // blend 0: foot on the ground at "foot"; 1: in line with the body, "along" of its length, swung "fwd" to the front
			to.set(hip.x - sd * sa * LL * along, hip.y - ca * LL * along, hip.z + fwd * LL); if (foot && blend < 1) to.lerp(foot, 1 - blend); if (to.y < 0.09) to.y = 0.09; pole.set(sd * 0.25, 0.15 + bend, 1); reach(K["l" + side], K["k" + side], 0.43, 0.42, to, pole, 1);
		}
		var plantN = new THREE.Vector3(kx + sd * (0.17 + 0.3 * load), 0.075 + 0.1 * Math.sin(Math.PI * Math.min(1, load)) * (load < 1 ? 1 : 0), k.y + 0.04), plantF = new THREE.Vector3(kx - sd * (0.2 - 0.06 * load), 0.075, k.y + 0.02);
		leg(nr, hipN, plantN, sm((u - 0.42) / 0.38), 0.97 - 0.2 * land, 0, 0.02 + 0.2 * land);
		var kn = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.12) / 0.88))); leg(fr, hipF, plantF, sm((u - 0.1) / 0.3), 0.95 - 0.42 * kn - 0.32 * land, 0.4, 0.1 + 0.34 * kn + 0.34 * land);
		// arms: from the ready hands to the ball, the lower one first; after the touch they stay out in front and come down with him
		var tx, ty = k.y + 0.12, tz, w = sm((late ? u : Math.max(u, f)) * 1.05), shN = new THREE.Vector3(), tgt = new THREE.Vector3(), H = I.caught ? 1 : 0;
		[nr, fr].forEach(function (side, j) {
			var s1 = side === "L" ? 1 : -1; K["a" + side].getWorldPosition(shN); var rx = shN.x + s1 * 0.24, rz = shN.y - 0.3 + 0.1 * crouch, ry = shN.z + 0.3;
			tx = d.x + (late ? 0 : k.hx - d.x) * (air > 0 ? 0 : 1); tz = late || air > 0 ? d.z : k.hz; var gx = tx + (j ? -sd * 0.09 * Math.cos(aF) : sd * 0.07 * Math.cos(aF)), gz = tz + (j ? 0.1 : -0.07);
			if (air > 0) {      // the arms keep their direction in the body, the top one folds over in front after the landing
				var l1 = j ? 0.56 - 0.2 * land : 0.56 - 0.05 * land; gx = shN.x + sd * Math.sin(Math.min(1.62, ang + (j ? 0.03 : 0.1))) * l1; gz = shN.y + Math.cos(Math.min(1.62, ang)) * l1 + (j ? 0.07 : -0.05); ty = shN.z + 0.1 + (j ? 0.2 : 0.1) * land;
				if (H) { var hq = sm(down / 0.4); K.torso.localToWorld(tgt.set(s1 * 0.1, 0.3, 0.34)); gx += (tgt.x - gx) * hq; gz += (tgt.y - gz) * hq; ty += (tgt.z - ty) * hq; }
			}
			to.set(rx + (gx - rx) * w, Math.max(0.07, rz + (gz - rz) * w), ry + (ty - ry) * w); pole.set(s1 * 0.6 * (1 - w) - (w > 0.5 ? sd * 0.1 : 0), -0.8 * (1 - w) + (j ? 0.35 : -0.35) * w, 0.45 * w - 0.2); reach(K["a" + side], K["e" + side], 0.29, 0.28, to, pole, 0);
		});
		var lo = lowRig(K); if (lo < 0.01) K.root.position.y += (0.01 - lo); K.skin = sk; if (sk) syncSkin(K); else K.root.updateMatrixWorld(true);
		K.shadow.position.set(px + sd * sa * 0.2, 0.013, k.y); var ks = Math.max(0.7, 1.35 - pz * 0.45); K.shadow.scale.set(ks * (1 + sa * 1.3), ks * 0.72, 1);
		return true;
	};
	View.prototype.place = function (P, x, y, z, face) { P.root.position.set(x, z, y); P.root.rotation.y = face; P.shadow.position.set(x, 0.013, y); };

	View.prototype.ringMesh = function (col, r, cross) {
		var g = new THREE.Group(), mt = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthTest: false });
		g.add(new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r, 40), mt));
		if (cross) { var a = new THREE.Mesh(new THREE.PlaneGeometry(r * 3, 0.03), mt), b = new THREE.Mesh(new THREE.PlaneGeometry(0.03, r * 3), mt); g.add(a); g.add(b); }
		g.renderOrder = 5; g.children.forEach(function (c) { c.renderOrder = 5; });
		return g;
	};
	View.prototype.blob = function (r) { var m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), this.shadowMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = 1; return m; };
	View.prototype.size = function (w, h) {
		w = Math.max(50, Math.round(w)); h = Math.max(50, Math.round(h));
		if (w === this.w && h === this.h) return;
		this.w = w; this.h = h;
		this.renderer.setSize(w, h, false);
		this.renderer.domElement.style.width = w + "px"; this.renderer.domElement.style.height = h + "px";
		this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
		this.dirty = true;
	};
	function setPts(line, pts) { line.geometry.dispose(); line.geometry = new THREE.BufferGeometry().setFromPoints(pts); }
	function V(x, y, z) { return new THREE.Vector3(x, z, y); }     // pitch (x, y, z) -> three
	/* the app hands over what to show; the view keeps its own animation loop (idle movement, camera easing) while it is on screen */
	View.prototype.frame = function (info) {
		this.info = info; this.dirty = true;
		var now = performance.now();
		if (!this.loopOn || now - (this.lastLoop || 0) > 120) this.draw(now);
		this.startLoop();
	};
	View.prototype.startLoop = function () {
		if (this.loopOn) return;
		var self = this; this.loopOn = true;
		if (!this.io && window.IntersectionObserver) { this.vis = true; this.io = new IntersectionObserver(function (es) { self.vis = es[0].isIntersecting; if (self.vis) self.startLoop(); }); this.io.observe(this.el); }
		(function lp(now) {
			if (document.hidden || self.vis === false || self.el.offsetParent === null && !document.fullscreenElement) { self.loopOn = false; return; }
			self.lastLoop = now; self.draw(now);
			requestAnimationFrame(lp);
		})(performance.now());
		document.addEventListener("visibilitychange", function () { if (!document.hidden) self.startLoop(); });
	};
	View.prototype.draw = function (now) {
		var I = this.info; if (!I) return;
		now = now || performance.now();
		var G = this.G, s = I.setup, sc = this.scene, self = this, clock = (now - this.t0) / 1000;
		var dk = !!I.dark;
		sc.background.set(dk ? "#162436" : "#8fc3ea"); sc.fog.color.set(dk ? "#162436" : "#a9cfe9");
		this.hemi.intensity = dk ? 0.75 : 1.1; this.sun.intensity = dk ? 1.15 : 1.7;
		this.netMat.opacity = dk ? 0.4 : 0.55;
		if (this.lampMat) this.lampMat.emissiveIntensity = dk ? 2.6 : 0.35;
		var b = I.ball;
		// ---- wall
		var wk = I.wall.length;
		while (this.wallMen.length < wk) { var wp = this.person(this.kit.wall, [4, 6, 8, 5, 3, 14][this.wallMen.length % 6], 0.97 + (this.wallMen.length % 3) * 0.02, HAIRS[(this.wallMen.length + 2) % HAIRS.length], this.wallMen.length + 1); this.wallGroup.add(wp.root); this.wallMen.push(wp); }
		this.wallMen.forEach(function (P, i) {
			var on = i < wk; P.root.visible = on; P.shadow.visible = on; if (!on) return;
			var p = I.wall[i], face = Math.atan2(s.bx - p.x, s.by - p.y);
			var tt = I.t, pr;
			if (s.j && tt > 0 && tt < 0.12) pr = mix(POSE.wall, POSE.crouch, sm(tt / 0.12));
			else if (I.lift > 0.01) pr = mix(POSE.wall, POSE.tuck, sm(I.lift * 4));
			else { pr = mix(POSE.wall, { hx: 0.1 }, 0); pr.py = Math.sin(clock * 2.1 + i * 1.7) * 0.006; pr.ty = Math.sin(clock * 0.9 + i) * 0.04; }
			pose(P, pr);
			self.place(P, p.x, p.y, I.lift, face); plantP(P, I.lift);
			var ss = Math.max(0.4, 1 - I.lift * 1.2); P.shadow.scale.set(ss, ss, 1);
		});
		// ---- keeper (3D body: hands go exactly where the physics puts them; the body keeps its size)
		var k = I.keeper, K = this.keeperP, kface = Math.atan2(s.bx - k.ax, Math.max(0.5, s.by - k.y)) * 0.85;
		K.pelvis.rotation.order = "ZYX";
		if (this.diveBody(K, k, I, now, kface)) {
			// drawn by diveBody
		} else if (k.mode === "step") {
			// the moving keeper's side step: shuffle across (feet apart, then together), both hands out to the ball; a small jump
			// for a high one; once he has it, he pulls it into his chest
			var se = k.s, bxk = k.bx, kf = kface * 0.6, held = I.caught;
			var sp2 = Math.sin(Math.PI * Math.min(1, se * 1.05)), lead = k.hx >= bxk ? 1 : -1;
			var sh = { py: -0.08 + 0.04 * se, tx: 0.12, hx: -0.15, lLx: -0.2, kL: 0.35, lRx: -0.2, kR: 0.35, lLz: 0.12, lRz: -0.12 };
			if (lead > 0) { sh.lLz += 0.38 * sp2; sh.lRz -= 0.1 * sp2; } else { sh.lRz -= 0.38 * sp2; sh.lLz += 0.1 * sp2; }
			if (k.jz > 0.01) { sh.lLx = -0.5; sh.kL = 0.9; sh.lRx = -0.15; sh.kR = 0.3; }
			// arms: each points from its shoulder to the ball (in his own frame: x his left, y up, z toward the kicker)
			var shY = 1.42 * K.body.scale.x + k.jz, cs = Math.cos(kf), sn = Math.sin(kf);
			[["L", 0.21], ["R", -0.21]].forEach(function (a) {
				var wx = k.hx - bxk, lx = wx * cs - 0.35 * sn - a[1], ly = k.hz - shY, lz = wx * sn + 0.35 * cs;
				var dl = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1; lx /= dl; ly /= dl; lz /= dl;
				var bz = Math.asin(Math.max(-1, Math.min(1, lx))), cb = Math.cos(bz) || 1e-6;
				sh["a" + a[0] + "z"] = bz; sh["a" + a[0] + "x"] = Math.atan2(-lz / cb, -ly / cb); sh["e" + a[0]] = -0.18;
			});
			if (held) {
				var hu = sm((now - (this.holdT || now)) / 350);
				sh = mix(sh, { py: -0.1, tx: 0.35, hx: 0.25, aLx: -1.1, aLz: -0.35, eL: -1.7, aRx: -1.1, aRz: 0.35, eR: -1.7, lLx: -0.3, kL: 0.5, lRx: -0.3, kR: 0.5, lLz: 0.15, lRz: -0.15 }, hu);
			}
			pose(K, sh);
			this.place(K, bxk, k.y, 0, kf); plantP(K, k.jz);
			K.shadow.scale.set(1, 1, 1);
		} else {
			var kHop = 0, bob = Math.sin(clock * 3.4) * 0.012, sway = Math.sin(clock * 1.3) * 0.05;
			var kp = I.res === "goal" && I.settle ? mix(POSE.ready, POSE.sad, sm((now - (this.resT || now)) / 400)) : mix(POSE.ready, {}, 0);
			kp.py = (kp.py || 0) + bob; kp.ty = sway * 0.4; kp.px = 0;
			if (I.flying) { kp.py -= 0.03; kp.aLx -= 0.15; kp.aRx -= 0.15; }
			// the "set" (split step) real keepers do just before the strike: a small hop, then low and balanced
			if (I.anim && I.t > -0.32 && I.t < 0.08) { var hop = Math.sin(Math.PI * (I.t + 0.32) / 0.4); kHop = 0.06 * Math.max(0, hop); kp.aLz += 0.2; kp.aRz -= 0.2; }
			// while the kicker runs in he shuffles a little across his line (small side steps), then sets
			var shuf = 0;
			if (I.anim && I.t < -0.3) {
				var fade = Math.min(1, (-0.3 - I.t) / 0.35), ph = (I.t + 3) * 6.2;
				shuf = 0.2 * Math.sin(ph) * fade;
				var stp = Math.abs(Math.cos(ph)) * fade;
				kp.lLz = (kp.lLz || 0) + 0.16 * stp; kp.lRz = (kp.lRz || 0) - 0.16 * stp; kp.py += -0.02 * stp;
			}
			if (I.caught) { var hu2 = sm((now - (this.holdT || now)) / 350); kp = mix(kp, { py: -0.1, tx: 0.35, hx: 0.25, aLx: -1.1, aLz: -0.35, eL: -1.7, aRx: -1.1, aRz: 0.35, eR: -1.7, lLx: -0.3, kL: 0.5, lRx: -0.3, kR: 0.5 }, hu2); }
			pose(K, kp);
			this.place(K, k.ax + shuf + Math.sin(clock * 0.8) * 0.04 * (I.flying || I.anim ? 0 : 1), k.y, 0, kface); plantP(K, kHop);
			K.shadow.scale.set(1, 1, 1);
		}
		if (I.settle && !this.resT) this.resT = now; if (!I.settle) this.resT = 0;
		if (I.caught && !this.holdT) this.holdT = now; if (!I.caught) this.holdT = 0;
		// ---- kicker: run-up from behind and to the side of the standing foot, plant, strike, follow through.
		// A left-footed kicker (I.foot "L") runs in from the other side and every pose is mirrored.
		var lf = I.foot === "L", fs = lf ? -1 : 1;
		var dxg = -s.bx, dyg = G.lineY - s.by, dl = Math.sqrt(dxg * dxg + dyg * dyg), ux = dxg / dl, uy = dyg / dl, lx = uy * fs, ly = -ux * fs;   // u: to goal, l: the side he runs in from
		var face = Math.atan2(ux, uy), C = this.kickerP;
		var start = { x: s.bx - ux * 3.3 + lx * 1.6, y: s.by - uy * 3.3 + ly * 1.6 }, plant = { x: s.bx - ux * 0.42 + lx * 0.2, y: s.by - uy * 0.42 + ly * 0.2 };
		var t = I.t, kxp, kyp, kp2, kface2 = face;
		if (!I.anim && !I.settle) {
			kxp = start.x; kyp = start.y; kface2 = Math.atan2(s.bx - start.x, s.by - start.y);
			kp2 = mix(POSE.stand, { tx: 0.12, hx: 0.1 }, 0.6); kp2.py = Math.sin(clock * 2.6) * 0.008; kp2.aLz += Math.sin(clock * 2.6) * 0.03;
			if (I.charge > 0) { var c2 = I.charge; kp2 = mix(kp2, { tx: 0.3, py: -0.08, lLx: -0.3, kL: 0.5, lRx: 0.25, kR: 0.4, aLz: 0.5, aRz: -0.5 }, Math.min(1, c2 * 1.4)); }
		} else if (I.anim && t < -0.12) {
			var pr = (t + I.run) / (I.run - 0.12); pr = Math.max(0, Math.min(1, pr));
			kxp = start.x + (plant.x - start.x) * pr; kyp = start.y + (plant.y - start.y) * pr;
			// angles blended the short way round (a plain blend spun him 360 degrees on a penalty, where the angle crosses +-180)
			kface2 = alerp(Math.atan2(plant.x - start.x, plant.y - start.y), face, pr * 0.6);
			var ph2 = pr * Math.PI * 5, sw = Math.sin(ph2);
			kp2 = { tx: 0.22, py: -0.03 + Math.abs(Math.cos(ph2)) * 0.05, lLx: -sw * 0.85, kL: 0.3 + Math.max(0, sw) * 1.1, lRx: sw * 0.85, kR: 0.3 + Math.max(0, -sw) * 1.1, aLx: sw * 0.8, aRx: -sw * 0.8, aLz: 0.15, aRz: -0.15, eL: -1.2, eR: -1.2 };
		} else {
			kxp = plant.x; kyp = plant.y;
			var q = Math.max(0, Math.min(1, (t + 0.12) / 0.5));     // 0: plant .. 0.24 ball struck .. 1 follow-through
			var back = { tx: 0.3, py: -0.06, lLx: -0.2, kL: 0.35, lRx: 1.05, kR: 1.75, aLz: 0.95, aLx: -0.3, aRz: -0.6, aRx: 0.4, eL: -0.3, eR: -0.5, ty: 0.35 };
			var strike = { tx: 0.05, py: -0.04, lLx: -0.15, kL: 0.25, lRx: -0.35, kR: 0.25, aLz: 1.15, aLx: 0.3, aRz: -0.5, aRx: -0.5, eL: -0.3, eR: -0.5, ty: -0.25 };
			var follow = { tx: -0.12, py: 0.02, lLx: 0, kL: 0.1, lRx: -1.45, kR: 0.15, aLz: 1.0, aLx: 0.5, aRz: -0.8, aRx: -0.8, eL: -0.2, eR: -0.3, ty: -0.4, hx: -0.1 };
			kp2 = q < 0.24 ? mix(back, strike, sm(q / 0.24)) : mix(strike, follow, sm((q - 0.24) / 0.5));
			if (I.settle && q >= 1) {
				var ru = sm((now - (this.resT || now)) / 450);
				kp2 = mix(follow, I.res === "goal" ? POSE.cheer : POSE.sad, ru);
				if (I.res === "goal") { kp2.py = Math.abs(Math.sin((now - this.resT) / 160)) * 0.12 * ru; kp2.aLz += Math.sin(now / 120) * 0.15; }
			}
		}
		pose(C, lf ? mirrorPose(kp2) : kp2);
		// turn smoothly from the frame before (never the long way round)
		if (this.kFace === undefined || !I.anim && !I.settle && this.kWasAnim) this.kFace = kface2;
		this.kFace = alerp(this.kFace, kface2, 0.35); this.kWasAnim = I.anim || I.settle;
		this.place(C, kxp, kyp, 0, this.kFace);
		plantP(C, I.res === "goal" && I.settle && kp2.py > 0.01 ? kp2.py : 0);
		// ---- ball (rolls / spins with its movement); a caught ball sits between his gloves
		if (I.caught) {
			if (!this._hv) { this._hv = new THREE.Vector3(); this._hw = new THREE.Vector3(); }
			K.root.updateMatrixWorld(true);
			K.eL.localToWorld(this._hv.set(0, -0.27, 0.06)); K.eR.localToWorld(this._hw.set(0, -0.27, 0.06));
			this._hv.add(this._hw).multiplyScalar(0.5);
			if (this._hv.y < G.R) this._hv.y = G.R;
			b = [this._hv.x, this._hv.z, this._hv.y];
		}
		this.ball.position.copy(V(b[0], b[1], b[2]));
		if (this.prevBall) { var mvx = b[0] - this.prevBall[0], mvy = b[1] - this.prevBall[1], d = Math.sqrt(mvx * mvx + mvy * mvy); if (d > 1e-4 && d < 2) { this.ball.rotateOnWorldAxis(new THREE.Vector3(mvy / d, 0, -mvx / d).normalize(), -d / G.R); } }
		this.prevBall = b.slice();
		this.ballShadow.position.set(b[0], 0.012, b[1]);
		var sz = Math.max(0.35, 1 - b[2] * 0.18); this.ballShadow.scale.set(sz, sz, 1);
		// ---- net bulges where the ball hits it
		this.netBulge(b, now);
		// ---- trail
		if (!I.flying) this.trailPts = [];
		else { var lp = this.trailPts[this.trailPts.length - 1]; if (!lp || Math.abs(lp.x - b[0]) + Math.abs(lp.z - b[1]) + Math.abs(lp.y - b[2]) > 0.15) this.trailPts.push(V(b[0], b[1], b[2])); }
		if (this.trailN !== this.trailPts.length) { this.trailN = this.trailPts.length; setPts(this.trail, this.trailPts.length > 1 ? this.trailPts : [V(0, 0, -5), V(0, 0, -5)]); }
		// ---- guide
		var gk2 = I.guide && I.guide.length > 1 ? I.guide.length + ":" + I.guide[I.guide.length - 1].join(",") : "";
		if (gk2) { this.guide.visible = true; if (gk2 !== this.guideKey) { setPts(this.guide, I.guide.map(function (p) { return V(p[0], p[1], p[2]); })); this.guide.computeLineDistances(); } }
		else this.guide.visible = false;
		this.guideKey = gk2;
		// ---- marks
		this.aimMark.visible = !!I.aim; if (I.aim) { this.aimMark.position.copy(V(I.aim.x, G.lineY + 0.02, I.aim.z)); var pulse = 1 + Math.sin(clock * 5) * 0.08; this.aimMark.scale.set(pulse, pulse, 1); }
		this.diveMark.visible = !!I.dive; if (I.dive) this.diveMark.position.copy(V(I.dive.x, G.lineY + 0.05, I.dive.z));
		var tk = I.targets ? I.targets.map(function (t) { return t.x + "," + t.z; }).join("|") : "";
		if (tk !== this.tgtKey) {
			this.tgtKey = tk;
			while (this.targetGroup.children.length) this.targetGroup.remove(this.targetGroup.children[0]);
			(I.targets || []).forEach(function (t) {
				var g = new THREE.Mesh(new THREE.RingGeometry(t.r * 0.86, t.r, 48), new THREE.MeshBasicMaterial({ color: "#ffd43b", transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
				var f = new THREE.Mesh(new THREE.CircleGeometry(t.r * 0.86, 48), new THREE.MeshBasicMaterial({ color: "#ffd43b", transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
				g.position.copy(V(t.x, G.lineY + 0.01, t.z)); f.position.copy(g.position); self.targetGroup.add(g); self.targetGroup.add(f);
			});
		}
		// ---- in the keeper's own view only his gloves show (the camera is where his head is, so his body used to fill the picture)
		var fp = I.cam === "keeper" && !this.free;
		if (this.fpOn !== fp) { this.fpOn = fp; this.keeperP.root.traverse(function (o) { if (o.isMesh) o.visible = o.userData.rig ? false : o.userData.glove && self.keeperP.skin ? fp : !fp || !!o.userData.glove; }); this.keeperP.shadow.visible = !fp; }
		// ---- camera
		var e3, l3, bk = { x: -ux, y: -uy };
		if (I.cam === "keeper") { e3 = V((s.kx || 0) * 0.8, I.keeper.y - 0.3, 1.72); l3 = V(b[0] * 0.5 + s.bx * 0.5, b[1] * 0.5 + s.by * 0.5, Math.max(0.6, b[2] * 0.6)); }
		else if (I.cam === "tv") { var sd = s.bx > 0 ? -1 : 1; e3 = V(sd * 30, s.by * 0.55 + 3, 13); l3 = V(b[0] * 0.4, Math.max(2, b[1] * 0.55), 1); }
		else if (I.cam === "high") { e3 = V(s.bx + bk.x * 13, s.by + bk.y * 13, 9); l3 = V(0, 0, 1); }
		else if (I.cam === "ball" && I.flying) { e3 = V(b[0] + bk.x * 3.2, b[1] + bk.y * 3.2, b[2] + 0.9); l3 = V(b[0] * 0.3, Math.min(b[1], 3), Math.max(1, b[2])); }
		else {
			// behind the ball: fit the ball (near the bottom) and the crossbar (near the top), and the goal's width
			var bkd = 7, hh = 2.4, gd = Math.sqrt(s.bx * s.bx + (s.by - G.lineY) * (s.by - G.lineY)) + bkd;
			var aB = Math.atan2(-(hh + 0.12), bkd), aT = Math.atan2(2.7 - hh, gd), asp = this.w / this.h;
			var lat = 1.7 * Math.min(1, asp / 1.3), vf = (aT - aB) * 1.2, needH = Math.atan((5.2 + lat) / gd);
			vf = Math.max(vf, 2 * Math.atan(Math.tan(needH) / asp));
			var mid = (aT + aB) / 2 - (vf - (aT - aB) * 1.2) * 0.1;
			e3 = V(s.bx + bk.x * bkd - uy * lat * fs, s.by + bk.y * bkd + ux * lat * fs, hh);     // on the other side from the run-up, so the kicker never fills the picture
			l3 = V(s.bx + bk.x * bkd - bk.x * 10 * Math.cos(mid), s.by + bk.y * bkd - bk.y * 10 * Math.cos(mid), hh + 10 * Math.sin(mid));
			this.behindFov = vf * 180 / Math.PI;
		}
		var fov = I.cam === "keeper" ? 62 : I.cam === "tv" || I.cam === "high" ? 38 : I.cam === "ball" && I.flying ? 60 : Math.min(75, this.behindFov || 40);
		if (this.free) {
			var F = this.free, cp = Math.cos(F.pitch);
			e3 = new THREE.Vector3(F.target.x + F.dist * cp * Math.sin(F.yaw), F.target.y + F.dist * Math.sin(F.pitch), F.target.z + F.dist * cp * Math.cos(F.yaw));
			l3 = F.target.clone(); fov = F.fov;
		}
		else if (this.lens && this.lens !== 1) fov = Math.min(110, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * this.lens) * 180 / Math.PI);
		// keep every camera inside the stadium: in front of the stands, under the roofs (it used to fly out behind the crowd)
		clampEye(e3);
		var lerp = this.camInit ? (this.free ? 0.45 : 0.14) : 1; this.camInit = true;
		if (this.holdCam) lerp = 0;      // while the ball is being dragged on the pitch the camera stays put
		var ck = I.cam + (this.free ? "f" : "");
		if (this.lastCam !== ck) lerp = 0.3; this.lastCam = ck;
		this.eye.lerp(e3, lerp); this.look.lerp(l3, lerp);
		this.cam.position.copy(this.eye); this.cam.lookAt(this.look);
		this.cam.fov += (fov - this.cam.fov) * Math.max(lerp, 0.2); this.cam.updateProjectionMatrix();
		this.renderer.render(sc, this.cam);
		this.dirty = false;
	};
	/* the stands: behind the goal (leaning back, front edge ~z -10), both sides (x +-44), the far end (z 112), roofs at 25 m */
	function clampEye(e) {
		if (e.y < 0.25) e.y = 0.25; if (e.y > 21) e.y = 21;
		var zmin = -8.5 + Math.max(0, e.y - 1) * 0.42;     // the stand behind the goal leans back
		if (e.z < zmin) e.z = zmin; if (e.z > 106) e.z = 106;
		if (e.x < -40) e.x = -40; if (e.x > 40) e.x = 40;
		return e;
	}
	View.prototype.netBulge = function (b, now) {
		var G = this.G, inGoal = b[1] < G.lineY - 0.25 && Math.abs(b[0]) < G.halfW && b[2] < G.barZ;
		if (inGoal) { this.bulge = { x: b[0], z: b[2], y: b[1], t: now }; }
		var B2 = this.bulge, pos = this.netGeo.attributes.position, base = this.netBase;
		if (!B2) return;
		var age = (now - B2.t) / 1000, amp = inGoal ? 0.32 : 0.32 * Math.exp(-age * 3.2) * Math.cos(age * 14);
		if (!inGoal && age > 1.6) { pos.array.set(base); pos.needsUpdate = true; this.bulge = null; return; }
		var a = pos.array;
		for (var i = 0; i < a.length; i += 3) {
			var bx = base[i], by = base[i + 1], bz = base[i + 2];
			if (bz > G.lineY - 0.15) { a[i] = bx; a[i + 1] = by; a[i + 2] = bz; continue; }
			var dx = bx - B2.x, dy = by - B2.z, f = Math.exp(-(dx * dx + dy * dy) / 0.45);
			a[i] = bx; a[i + 1] = by; a[i + 2] = bz - amp * f;
		}
		pos.needsUpdate = true;
	};
	/* free orbit camera */
	View.prototype.ensureFree = function () {
		if (this.free) return;
		// pivot around the point in the middle of the picture (where it meets the pitch at chest height), not far beyond it
		var dir = this.look.clone().sub(this.eye).normalize(), tgt = this.look.clone();
		if (dir.y < -0.02) { var k = (this.eye.y - 1.0) / -dir.y; if (k > 1 && k < 45) tgt = this.eye.clone().addScaledVector(dir, k); }
		var d = this.eye.clone().sub(tgt), dist = Math.max(2, d.length());
		this.free = { target: tgt, dist: dist, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(Math.max(-0.99, Math.min(0.99, d.y / dist))), fov: this.cam.fov }; this.lens = 1;   // the lens is in this fov now
		if (this.free.target.y < 0) this.free.target.y = 0;
	};
	View.prototype.orbit = function (dx, dy) {
		this.ensureFree(); var F = this.free;
		F.yaw -= dx * 0.0042; F.pitch = Math.max(0.02, Math.min(1.45, F.pitch + dy * 0.0035));
		this.kick();
	};
	View.prototype.pan = function (dx, dy) {
		this.ensureFree(); var F = this.free, k = F.dist * 0.0016;
		var right = new THREE.Vector3(Math.cos(F.yaw), 0, -Math.sin(F.yaw)), fwd = new THREE.Vector3(-Math.sin(F.yaw), 0, -Math.cos(F.yaw));
		F.target.addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k);
		F.target.x = Math.max(-34, Math.min(34, F.target.x)); F.target.z = Math.max(-3, Math.min(95, F.target.z));
		this.kick();
	};
	/** f > 1 = further away. While the camera follows the game it is a lens, so it keeps following; after a drag it moves the camera.
	    false = already at the end of the range */
	View.prototype.zoom = function (f) {
		var o = this.free ? this.free.dist : this.lens || 1, n = this.free ? Math.max(1.5, Math.min(70, o * f)) : Math.max(0.3, Math.min(1.7, o * f));
		if (this.free) this.free.dist = n; else this.lens = Math.abs(n - 1) < 0.004 ? 1 : n;
		this.kick(); return Math.abs(n / o - 1) > 1e-4;
	};
	View.prototype.resetView = function () { this.free = null; this.lens = 1; this.kick(); };
	View.prototype.isFree = function () { return !!this.free; };
	/** true when "Reset view" has something to do */
	View.prototype.moved = function () { return !!this.free || (this.lens || 1) !== 1; };
	View.prototype.kick = function () { this.dirty = true; if (!this.loopOn) this.draw(); this.startLoop(); };
	View.prototype.pickGoal = function (cx, cy) {
		var r = this.renderer.domElement.getBoundingClientRect(), G = this.G;
		var nd = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
		this.ray.setFromCamera(nd, this.cam);
		var pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -G.lineY), hit = new THREE.Vector3();
		if (this.cam.position.z < G.lineY + 0.3) return null;        // looking from behind the goal: no aiming through the net
		if (!this.ray.ray.intersectPlane(pl, hit)) return null;
		if (Math.abs(hit.x) > 6.5 || hit.y > 4.2 || hit.y < -0.4) return null;
		return { x: hit.x, z: hit.y };
	};
	/** where the pointer meets the grass, in pitch coordinates {x, y}, or null */
	View.prototype.pickGround = function (cx, cy) {
		var r = this.renderer.domElement.getBoundingClientRect();
		var nd = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
		this.ray.setFromCamera(nd, this.cam);
		var hit = new THREE.Vector3();
		if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null;
		return { x: hit.x, y: hit.z };
	};
	/** the ball's position on the screen (client pixels) */
	View.prototype.ballScreen = function () {
		var r = this.renderer.domElement.getBoundingClientRect(), v = this.ball.position.clone().project(this.cam);
		return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, front: v.z < 1 };
	};
	View.prototype.hover = function (cx, cy, overBall) { var g = this.pickGoal(cx, cy); this.renderer.domElement.style.cursor = overBall ? "move" : g ? "crosshair" : this.dragging ? "grabbing" : "grab"; };
	window.FK3D = { create: create, load: load };
})();
