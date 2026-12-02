/* MES Hover Racer: the 3D view (window.HR3D). Only drawing: it reads the race from lib.js (window.MESHover).
   three.js 0.170.0 from jsDelivr (unpkg fallback). World units = metres, y up (the tracks are built that way).
   API: HR3D.create(box) -> Promise<view>; view.setTrack(tr); view.setShips(race); view.draw(race, o {cam, ghost, dt, lines, shake});
   view.size(w, h); view.dispose(). */
(function () {
	"use strict";
	if (typeof document === "undefined" || typeof window === "undefined") return;
	var THREE = null, loading = null, GLOW = null;
	var URLS = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "https://unpkg.com/three@0.170.0/build/three.module.min.js"];
	function load() {
		if (THREE) return Promise.resolve(THREE);
		if (loading) return loading;
		var imp = new Function("u", "return import(u)");
		loading = imp(URLS[0]).catch(function () { return imp(URLS[1]); }).then(function (m) { THREE = m; return m; }, function (e) { loading = null; throw e; });
		return loading;
	}
	var THEMES = {
		sunset: { sky: ["#1b1440", "#7a2d6b", "#f0784a", "#ffd39a"], fog: 0x6a3550, fogFar: 2600, edge: "#ff8a3d", edge2: "#ffd36b", surf: "#2a2230", floor: 0x3a2228, sun: 0xffc27a, amb: 0xffd7c2, ground: "desert" },
		space: { sky: ["#000004", "#03041a", "#0a0f33", "#101848"], fog: 0x05061a, fogFar: 5000, edge: "#47d7ff", edge2: "#b6f3ff", surf: "#161c2c", floor: null, sun: 0xdde8ff, amb: 0x9fb2ff, ground: "planet" },
		city: { sky: ["#05020f", "#140a2e", "#2a0f45", "#4a1757"], fog: 0x1a0b2c, fogFar: 2400, edge: "#ff3fb4", edge2: "#59f3ff", surf: "#1a1424", floor: 0x0d0a16, sun: 0xc9b6ff, amb: 0x8a7cff, ground: "city" },
		aurora: { sky: ["#01040c", "#06142a", "#0d2a3d", "#1f4a52"], fog: 0x0b2232, fogFar: 3000, edge: "#5dffb0", edge2: "#c4fff0", surf: "#18222c", floor: 0xcfe6f2, sun: 0xd8f6ff, amb: 0x9fd8ff, ground: "snow" }
	};
	var THEME_OF = { mesa: "sunset", orbit: "space", coil: "city", aurora: "aurora" };

	function canvasTex(w, h, draw) {
		var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
		var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
	}
	function hex(c) { return typeof c === "string" ? parseInt(c.slice(1), 16) : c; }

	function View(box) {
		this.box = box;
		var r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
		r.setPixelRatio(Math.min(window.devicePixelRatio || 1, (window.matchMedia && matchMedia("(pointer: coarse)").matches) ? 1.5 : 2));
		r.outputColorSpace = THREE.SRGBColorSpace;
		r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
		box.appendChild(r.domElement); r.domElement.style.display = "block"; r.domElement.style.width = "100%"; r.domElement.style.height = "100%";
		this.scene = new THREE.Scene();
		this.cam = new THREE.PerspectiveCamera(72, 1, 0.3, 9000);
		this.scene.add(this.cam);
		this.camPos = new THREE.Vector3(); this.camUp = new THREE.Vector3(0, 1, 0); this.camLook = new THREE.Vector3(); this.camInit = false;
		this.fov = 72;
		this.trackGroup = null; this.shipMeshes = []; this.t = 0;
		this._fr = { P: [0, 0, 0], T: [0, 0, 0], U: [0, 0, 0], R: [0, 0, 0] };
		this.lines = this.makeLines();
		this.cam.add(this.lines);
	}
	View.prototype.size = function (w, h) {
		if (!w || !h) return;
		this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
	};

	/* ---------- the track and its world ---------- */
	View.prototype.setTrack = function (tr) {
		var H = window.MESHover, self = this;
		if (this.trackGroup) { this.scene.remove(this.trackGroup); disposeTree(this.trackGroup); }
		var g = this.trackGroup = new THREE.Group(), th = this.theme = THEMES[THEME_OF[tr.id]] || THEMES.sunset;
		this.tr = tr; this.camInit = false;
		var s = this.scene;
		s.fog = new THREE.Fog(th.fog, 400, th.fogFar);
		// lights
		g.add(new THREE.HemisphereLight(th.amb, 0x202030, 1.4));
		var sun = new THREE.DirectionalLight(th.sun, 2.2); sun.position.set(-0.5, 1, 0.3); g.add(sun);
		var low = new THREE.DirectionalLight(hex(th.edge), 0.7); low.position.set(0.4, -1, -0.2); g.add(low);   // lights the underside of loops
		// sky
		var skyTex = canvasTex(16, 512, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); th.sky.forEach(function (col, i) { gr.addColorStop(i / (th.sky.length - 1), col); });
			c.fillStyle = gr; c.fillRect(0, 0, w, h);
		});
		var sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
		sky.renderOrder = -10; g.add(sky); this.sky = sky;
		// bounds
		var minY = 1e9, cx = 0, cz = 0, maxR = 0, i;
		for (i = 0; i < tr.N; i++) { minY = Math.min(minY, tr.P[i * 3 + 1] - 50); cx += tr.P[i * 3]; cz += tr.P[i * 3 + 2]; }
		cx /= tr.N; cz /= tr.N;
		for (i = 0; i < tr.N; i++) maxR = Math.max(maxR, Math.hypot(tr.P[i * 3] - cx, tr.P[i * 3 + 2] - cz));
		this.center = [cx, cz];
		if (th.ground !== "planet") {
			var groundTex = canvasTex(512, 512, function (c, w, h) {
				c.fillStyle = "#" + th.floor.toString(16).padStart(6, "0"); c.fillRect(0, 0, w, h);
				for (var k = 0; k < 2200; k++) { c.fillStyle = "rgba(255,255,255," + (Math.random() * 0.07) + ")"; var r2 = Math.random() * 3; c.fillRect(Math.random() * w, Math.random() * h, r2, r2); }
				if (th.ground === "desert") for (k = 0; k < 40; k++) { c.strokeStyle = "rgba(0,0,0,0.12)"; c.lineWidth = 3; c.beginPath(); var y = Math.random() * h; c.moveTo(0, y); c.bezierCurveTo(w / 3, y + 20, w * 2 / 3, y - 20, w, y); c.stroke(); }
				if (th.ground === "city") { c.strokeStyle = "rgba(255,80,190,0.25)"; c.lineWidth = 2; for (k = 0; k <= 8; k++) { c.beginPath(); c.moveTo(k * w / 8, 0); c.lineTo(k * w / 8, h); c.stroke(); c.beginPath(); c.moveTo(0, k * h / 8); c.lineTo(w, k * h / 8); c.stroke(); } }
			});
			groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.repeat.set(40, 40);
			var ground = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 }));
			ground.rotation.x = -Math.PI / 2; ground.position.set(cx, minY - (th.ground === "city" ? 120 : 40), cz); g.add(ground);
		}
		var rng = mulberry(tr.N * 7 + tr.L);
		if (th.ground === "desert") {          // mesas on the horizon
			var mm = new THREE.MeshStandardMaterial({ color: 0x8a3c2e, roughness: 1, flatShading: true });
			for (i = 0; i < 46; i++) {
				var a = rng() * Math.PI * 2, d = maxR + 400 + rng() * 2400, hh = 60 + rng() * 260, rr = 80 + rng() * 260;
				var m = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.8, rr, hh, 7), mm); m.position.set(cx + Math.cos(a) * d, minY - 40 + hh / 2, cz + Math.sin(a) * d); m.rotation.y = rng() * 3; g.add(m);
			}
			var sunDisc = new THREE.Mesh(new THREE.CircleGeometry(380, 40), new THREE.MeshBasicMaterial({ color: 0xffb36b, fog: false })); sunDisc.position.set(cx - 5200, minY + 500, cz + 2400); sunDisc.lookAt(cx, minY, cz); g.add(sunDisc);
		}
		if (th.ground === "planet" || th.ground === "aurora" || th.ground === "snow" || th.ground === "city") {     // stars
			var sp = [], n = th.ground === "planet" ? 5000 : 1800;
			for (i = 0; i < n; i++) { var u = rng() * 2 - 1, ph = rng() * Math.PI * 2, q = Math.sqrt(1 - u * u); if (th.ground !== "planet" && u < 0.05) continue; sp.push(q * Math.cos(ph) * 6500, u * 6500, q * Math.sin(ph) * 6500); }
			var sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
			var stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
			g.add(stars); this.stars = stars;
		} else this.stars = null;
		if (th.ground === "planet") {
			var pTex = canvasTex(1024, 512, function (c, w, h) {
				var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#1d4fa8"); gr.addColorStop(0.5, "#2f7fd8"); gr.addColorStop(1, "#163d86"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
				for (var k = 0; k < 90; k++) { c.fillStyle = "rgba(60,140,80," + (0.3 + Math.random() * 0.4) + ")"; c.beginPath(); c.ellipse(Math.random() * w, h * 0.2 + Math.random() * h * 0.6, 20 + Math.random() * 90, 10 + Math.random() * 40, Math.random() * 3, 0, 7); c.fill(); }
				for (k = 0; k < 160; k++) { c.fillStyle = "rgba(255,255,255," + (0.15 + Math.random() * 0.35) + ")"; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 30 + Math.random() * 140, 4 + Math.random() * 10, 0, 0, 7); c.fill(); }
			});
			var planet = new THREE.Mesh(new THREE.SphereGeometry(2600, 64, 32), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.8, fog: false }));
			planet.position.set(cx + 800, minY - 3400, cz - 1200); g.add(planet); this.planet = planet;
			var atm = new THREE.Mesh(new THREE.SphereGeometry(2700, 64, 32), new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.18, side: THREE.BackSide, fog: false, blending: THREE.AdditiveBlending }));
			atm.position.copy(planet.position); g.add(atm);
		} else this.planet = null;
		if (th.ground === "city") {           // towers with lit windows
			var winTex = canvasTex(64, 128, function (c, w, h) {
				c.fillStyle = "#07060d"; c.fillRect(0, 0, w, h);
				for (var y = 4; y < h; y += 8) for (var x = 4; x < w; x += 8) if (Math.random() < 0.45) { c.fillStyle = Math.random() < 0.5 ? "#ffcf7a" : (Math.random() < 0.5 ? "#7af0ff" : "#ff7ad2"); c.fillRect(x, y, 4, 4); }
			});
			winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
			var bm = new THREE.MeshStandardMaterial({ color: 0x18142a, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.9, map: winTex, roughness: 0.8 });
			var bg = new THREE.BoxGeometry(1, 1, 1), inst = new THREE.InstancedMesh(bg, bm, 420), mat = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
			var placed = 0;
			for (i = 0; i < 2000 && placed < 420; i++) {
				var bx = cx + (rng() - 0.5) * (maxR * 2 + 2400), bz = cz + (rng() - 0.5) * (maxR * 2 + 2400), near = false;
				for (var k2 = 0; k2 < tr.N; k2 += 6) if (Math.hypot(tr.P[k2 * 3] - bx, tr.P[k2 * 3 + 2] - bz) < 70) { near = true; break; }
				if (near) continue;
				var bh = 40 + rng() * rng() * 220, bw = 24 + rng() * 40;
				sc.set(bw, bh, bw); pos.set(bx, minY - 120 + bh / 2, bz); mat.compose(pos, q4, sc); inst.setMatrixAt(placed++, mat);
			}
			inst.count = placed; g.add(inst);
		}
		if (th.ground === "snow") {          // aurora curtains
			this.auroras = [];
			var aTex = canvasTex(256, 128, function (c, w, h) {
				var gr = c.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, "rgba(80,255,170,0.9)"); gr.addColorStop(0.5, "rgba(80,255,190,0.35)"); gr.addColorStop(1, "rgba(150,90,255,0)");
				c.fillStyle = gr; c.fillRect(0, 0, w, h);
				for (var x = 0; x < w; x += 3) { c.fillStyle = "rgba(0,0,0," + (Math.random() * 0.5) + ")"; c.fillRect(x, 0, 2, h); }
			});
			aTex.wrapS = THREE.RepeatWrapping;
			for (i = 0; i < 5; i++) {
				var pts = []; for (var k3 = 0; k3 <= 30; k3++) pts.push(new THREE.Vector3(cx - 4000 + k3 * 270, 0, cz - 2600 - i * 500 + Math.sin(k3 * 0.5 + i) * 400));
				var geo = ribbon(pts, 900), am = new THREE.MeshBasicMaterial({ map: aTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
				var mesh = new THREE.Mesh(geo, am); mesh.position.y = minY + 700; g.add(mesh); this.auroras.push(am);
			}
		} else this.auroras = null;

		// the track surface: one ribbon, double sided (you see it from below in loops)
		var N = tr.N, W = tr.width / 2, pos2 = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2), idx = [];
		for (i = 0; i <= N; i++) {
			var j = i % N, P = [tr.P[j * 3], tr.P[j * 3 + 1], tr.P[j * 3 + 2]], R = [tr.R[j * 3], tr.R[j * 3 + 1], tr.R[j * 3 + 2]];
			for (var sd = 0; sd < 2; sd++) { var k4 = sd ? W : -W; pos2.set([P[0] + R[0] * k4, P[1] + R[1] * k4, P[2] + R[2] * k4], (i * 2 + sd) * 3); uv.set([sd, i * tr.ds / 24], (i * 2 + sd) * 2); }
			if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
		}
		var tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(pos2, 3)); tg.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); tg.setIndex(idx); tg.computeVertexNormals();
		var surfTex = canvasTex(256, 256, function (c, w, h) {
			c.fillStyle = th.surf; c.fillRect(0, 0, w, h);
			c.strokeStyle = "rgba(255,255,255,0.05)"; c.lineWidth = 1;
			for (var y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
			for (var x = 0; x < w; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
			c.fillStyle = th.edge; c.fillRect(0, 0, 9, h); c.fillRect(w - 9, 0, 9, h);
			c.fillStyle = th.edge2; c.fillRect(13, 0, 3, h); c.fillRect(w - 16, 0, 3, h);
			c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(w / 2 - 2, 0, 4, h * 0.45);
			c.fillStyle = "rgba(255,255,255,0.09)"; c.fillRect(w / 3 - 1, 0, 2, h); c.fillRect(w * 2 / 3 - 1, 0, 2, h);
		});
		surfTex.wrapT = THREE.RepeatWrapping;
		var em = canvasTex(256, 16, function (c, w, h) { c.fillStyle = "#000"; c.fillRect(0, 0, w, h); c.fillStyle = th.edge; c.fillRect(0, 0, 9, h); c.fillRect(w - 9, 0, 9, h); c.fillStyle = th.edge2; c.fillRect(13, 0, 3, h); c.fillRect(w - 16, 0, 3, h); });
		var surf = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: surfTex, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 1.1, roughness: 0.75, metalness: 0.15, side: THREE.DoubleSide }));
		g.add(surf);
		// underside skin a little below, and the glowing side rails
		var under = this.offsetRibbon(tr, -W - 0.4, W + 0.4, -0.9, new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.8, metalness: 0.5, side: THREE.DoubleSide }));
		g.add(under);
		var railMat = new THREE.MeshBasicMaterial({ color: hex(th.edge), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		g.add(this.wallRibbon(tr, -W, 1.3, railMat)); g.add(this.wallRibbon(tr, W, 1.3, railMat));
		// tunnels: a glowing tube with rings
		var tunMat = new THREE.MeshBasicMaterial({ color: hex(th.edge2), transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		var ringMat = new THREE.MeshBasicMaterial({ color: hex(th.edge), fog: true });
		var fr = this._fr, a0 = -1;
		for (i = 0; i <= N; i++) {
			var on = i < N && tr.tunnel[i];
			if (on && a0 < 0) a0 = i;
			if ((!on || i === N) && a0 >= 0) { g.add(this.tube(tr, a0, i, 14, 5, tunMat)); a0 = -1; }
			if (on && i % 9 === 0) {
				H.frame(tr, i * tr.ds, fr);
				var ring = new THREE.Mesh(new THREE.TorusGeometry(14, 0.35, 6, 28), ringMat);
				ring.position.set(fr.P[0] + fr.U[0] * 5, fr.P[1] + fr.U[1] * 5, fr.P[2] + fr.U[2] * 5);
				ring.quaternion.copy(trackQ(fr));
				g.add(ring);
			}
		}
		// arches every ~320 m and a start gate
		var archMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.35, emissive: hex(th.edge), emissiveIntensity: 0.15 });
		for (var sa = 320; sa < tr.L - 100; sa += 320) {
			if (tr.tunnel[Math.floor(sa / tr.ds) % N]) continue;
			H.frame(tr, sa, fr);
			var arch = new THREE.Mesh(new THREE.TorusGeometry(W + 2.5, 0.7, 6, 24, Math.PI), archMat);
			arch.position.set(fr.P[0], fr.P[1], fr.P[2]);
			arch.quaternion.copy(trackQ(fr));
			g.add(arch);
		}
		H.frame(tr, 0, fr);
		// start / finish: checkered line on the track and a gantry over it (all in the track frame, right-handed:
		// x = R, y = U, z = -T, so the banner faces the oncoming ships)
		var gq = trackQ(fr), at = function (x, h, t) { return new THREE.Vector3(fr.P[0] + fr.R[0] * x + fr.U[0] * h + fr.T[0] * t, fr.P[1] + fr.R[1] * x + fr.U[1] * h + fr.T[1] * t, fr.P[2] + fr.R[2] * x + fr.U[2] * h + fr.T[2] * t); };
		var check = canvasTex(256, 32, function (c, w, h) { for (var x = 0; x < 16; x++) for (var y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? "#111" : "#f4f4f4"; c.fillRect(x * 16, y * 16, 16, 16); } });
		var lineM = new THREE.Mesh(new THREE.PlaneGeometry(tr.width, 4), new THREE.MeshBasicMaterial({ map: check, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
		lineM.position.copy(at(0, 0.06, 0));
		lineM.quaternion.copy(gq).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
		g.add(lineM);
		var gw = tr.width + 6, gh = 12, postX = W + 2.2;
		var gateTex = canvasTex(1024, 128, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#151a28"); gr.addColorStop(1, "#06080e"); c.fillStyle = gr; c.fillRect(0, 0, w, h);
			for (var x = 0; x < w; x += 16) { c.fillStyle = (x / 16) % 2 ? "#111" : "#f4f4f4"; c.fillRect(x, 0, 16, 10); c.fillStyle = (x / 16) % 2 ? "#f4f4f4" : "#111"; c.fillRect(x, h - 10, 16, 10); }
			c.fillStyle = th.edge2; c.font = "900 66px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
			c.shadowColor = th.edge; c.shadowBlur = 18; c.fillText("MES HOVER RACER", w / 2, h / 2 + 3);
		});
		var bannerMat = new THREE.MeshBasicMaterial({ map: gateTex, side: THREE.FrontSide, fog: false });
		[0.55, -0.55].forEach(function (off, k) {        // front face (seen on the way in) and back face (seen in the mirror of the far camera)
			var bn = new THREE.Mesh(new THREE.PlaneGeometry(gw - 1, 3.4), bannerMat);
			bn.position.copy(at(0, gh - 1.9, -off));
			bn.quaternion.copy(gq); if (k) bn.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
			g.add(bn);
		});
		var beam = new THREE.Mesh(new THREE.BoxGeometry(gw + 1.6, 4.2, 1), archMat); beam.position.copy(at(0, gh - 1.9, 0)); beam.quaternion.copy(gq); g.add(beam);
		var postTex = canvasTex(32, 256, function (c, w, h) { for (var y = 0; y < h; y += 32) { c.fillStyle = (y / 32) % 2 ? "#111" : "#f4f4f4"; c.fillRect(0, y, w, 32); } });
		postTex.wrapT = THREE.RepeatWrapping;
		var postMat = new THREE.MeshStandardMaterial({ map: postTex, roughness: 0.5, metalness: 0.2 });
		[-1, 1].forEach(function (sd2) {
			var post = new THREE.Mesh(new THREE.BoxGeometry(1.4, gh + 0.4, 1.4), postMat);
			post.position.copy(at(sd2 * postX, gh / 2 - 0.2, 0)); post.quaternion.copy(gq); g.add(post);
			var lamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 1.8), new THREE.MeshBasicMaterial({ color: hex(th.edge) }));
			lamp.position.copy(at(sd2 * postX, gh + 0.25, 0)); lamp.quaternion.copy(gq); g.add(lamp);
		});
		// boost pads
		var padTex = canvasTex(64, 128, function (c, w, h) {
			c.clearRect(0, 0, w, h); c.fillStyle = "rgba(255,240,120,0.25)"; c.fillRect(0, 0, w, h);
			c.fillStyle = "#ffe34a"; for (var y = 0; y < 2; y++) { c.beginPath(); var o = y * 64; c.moveTo(6, o + 50); c.lineTo(w / 2, o + 14); c.lineTo(w - 6, o + 50); c.lineTo(w - 6, o + 62); c.lineTo(w / 2, o + 28); c.lineTo(6, o + 62); c.closePath(); c.fill(); }
		});
		padTex.wrapT = THREE.RepeatWrapping; this.padTex = padTex;
		var padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
		tr.pads.forEach(function (pd) {
			var geo = self.padGeo(tr, pd);
			g.add(new THREE.Mesh(geo, padMat));
		});
		this.scene.add(g);
	};
	View.prototype.offsetRibbon = function (tr, x0, x1, h, mat) {
		var N = tr.N, pos = new Float32Array((N + 1) * 6), idx = [];
		for (var i = 0; i <= N; i++) {
			var j = i % N;
			for (var sd = 0; sd < 2; sd++) { var x = sd ? x1 : x0; for (var c = 0; c < 3; c++) pos[(i * 2 + sd) * 3 + c] = tr.P[j * 3 + c] + tr.R[j * 3 + c] * x + tr.U[j * 3 + c] * h; }
			if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
		return new THREE.Mesh(g, mat);
	};
	View.prototype.wallRibbon = function (tr, x, hgt, mat) {
		var N = tr.N, pos = new Float32Array((N + 1) * 6), idx = [];
		for (var i = 0; i <= N; i++) {
			var j = i % N;
			for (var sd = 0; sd < 2; sd++) { var h = sd ? hgt : 0; for (var c = 0; c < 3; c++) pos[(i * 2 + sd) * 3 + c] = tr.P[j * 3 + c] + tr.R[j * 3 + c] * x + tr.U[j * 3 + c] * h; }
			if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
		return new THREE.Mesh(g, mat);
	};
	View.prototype.tube = function (tr, a, b, rad, lift, mat) {
		var segs = 18, pos = [], idx = [], n = 0;
		for (var i = a; i <= b; i++) {
			var j = i % tr.N;
			for (var k = 0; k <= segs; k++) {
				var ang = k / segs * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
				for (var c = 0; c < 3; c++) pos.push(tr.P[j * 3 + c] + tr.U[j * 3 + c] * (lift + sn * rad) + tr.R[j * 3 + c] * cs * rad);
			}
			if (i < b) for (k = 0; k < segs; k++) { var p = n * (segs + 1) + k, q = p + segs + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
			n++;
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
		return new THREE.Mesh(g, mat);
	};
	View.prototype.padGeo = function (tr, pd) {
		var H = window.MESHover, fr = this._fr, pos = [], uv = [], idx = [], steps = 6;
		for (var k = 0; k <= steps; k++) {
			var s = pd.s + pd.len * k / steps; H.frame(tr, s, fr);
			[-1, 1].forEach(function (sd) { var x = pd.x + sd * pd.w / 2; for (var c = 0; c < 3; c++) pos.push(fr.P[c] + fr.R[c] * x + fr.U[c] * 0.06); uv.push(sd < 0 ? 0 : 1, k / steps); });
			if (k < steps) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
		}
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
		return g;
	};

	/* ---------- ships ---------- */
	function shipModel(spec, ghost) {
		var g = new THREE.Group();
		var shape = new THREE.Shape();      // top view, nose at +y (becomes +z)
		shape.moveTo(0, 2.9); shape.lineTo(0.55, 1.6); shape.lineTo(1.35, -0.6); shape.lineTo(1.3, -2.2); shape.lineTo(0.5, -2.0); shape.lineTo(0, -2.3); shape.lineTo(-0.5, -2.0); shape.lineTo(-1.3, -2.2); shape.lineTo(-1.35, -0.6); shape.lineTo(-0.55, 1.6); shape.closePath();
		var body = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 2 });
		body.rotateX(Math.PI / 2); body.translate(0, 0.45, 0);
		var mats = ghost ? { b: new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.28, depthWrite: false }) } : {
			b: new THREE.MeshStandardMaterial({ color: spec.body, metalness: 0.55, roughness: 0.32 }),
			t: new THREE.MeshStandardMaterial({ color: spec.trim, metalness: 0.4, roughness: 0.4 }),
			c: new THREE.MeshStandardMaterial({ color: 0x0a1626, metalness: 0.9, roughness: 0.08, emissive: spec.glow, emissiveIntensity: 0.12 })
		};
		var bm = new THREE.Mesh(body, mats.b); g.add(bm);
		g.userData.flashMats = ghost ? [] : [mats.b, mats.t];
		if (!ghost) {
			var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.06, 4.2), mats.t); stripe.position.set(0, 0.65, -0.1); g.add(stripe);
			var can = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), mats.c); can.scale.set(0.85, 0.55, 1.9); can.position.set(0, 0.72, 0.5); g.add(can);
			[-1, 1].forEach(function (sd) {
				var fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 1.1), mats.t); fin.position.set(sd * 1.05, 0.85, -1.5); fin.rotation.z = sd * 0.35; g.add(fin);
				var pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.6, 10), mats.b); pod.rotation.x = Math.PI / 2; pod.position.set(sd * 0.95, 0.42, -1.6); g.add(pod);
			});
		}
		// engine glow (scaled with thrust / boost)
		var glowTex = GLOW || (GLOW = canvasTex(64, 64, function (c, w, h) { var gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.6)"); gr.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); }));
		var glows = [];
		[-1, 1].forEach(function (sd) {
			var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: ghost ? 0x9fe8ff : spec.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: ghost ? 0.4 : 1 }));
			sp.position.set(sd * 0.95, 0.42, -2.5); sp.scale.set(1.4, 1.4, 1); sp.userData.col = ghost ? 0x9fe8ff : spec.glow; g.add(sp); glows.push(sp);
		});
		g.userData.glows = glows;
		// soft shadow-like glow under the ship
		if (!ghost) {
			var under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5), new THREE.MeshBasicMaterial({ map: glowTex, color: spec.glow, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
			under.rotation.x = -Math.PI / 2; under.position.y = -0.55; g.add(under);
		}
		return g;
	}
	View.prototype.setShips = function (race) {
		var self = this;
		this.shipMeshes.forEach(function (m) { self.scene.remove(m); disposeTree(m); });
		this.shipMeshes = race.ships.map(function (sh) { var m = shipModel(sh.spec, false); self.scene.add(m); return m; });
		if (!this.ghostMesh) { this.ghostMesh = shipModel(window.MESHover.SHIPS[0], true); this.scene.add(this.ghostMesh); }
		this.ghostMesh.visible = false;
		this.camInit = false;
	};
	var _m = null, _q = null, _q2 = null, _ax = null;
	View.prototype.poseShip = function (mesh, s, x, h, yaw, roll) {
		var H = window.MESHover, fr = H.frame(this.tr, s, this._fr);
		mesh.position.set(fr.P[0] + fr.R[0] * x + fr.U[0] * h, fr.P[1] + fr.R[1] * x + fr.U[1] * h, fr.P[2] + fr.R[2] * x + fr.U[2] * h);
		_m = _m || new THREE.Matrix4(); _q = _q || new THREE.Quaternion(); _q2 = _q2 || new THREE.Quaternion(); _ax = _ax || new THREE.Vector3();
		var left = [fr.U[1] * fr.T[2] - fr.U[2] * fr.T[1], fr.U[2] * fr.T[0] - fr.U[0] * fr.T[2], fr.U[0] * fr.T[1] - fr.U[1] * fr.T[0]];
		_m.makeBasis(_ax.set(left[0], left[1], left[2]).clone(), new THREE.Vector3(fr.U[0], fr.U[1], fr.U[2]), new THREE.Vector3(fr.T[0], fr.T[1], fr.T[2]));
		mesh.quaternion.setFromRotationMatrix(_m);
		_q.setFromAxisAngle(_ax.set(0, 1, 0), yaw); mesh.quaternion.multiply(_q);
		_q2.setFromAxisAngle(_ax.set(0, 0, 1), roll); mesh.quaternion.multiply(_q2);
		return fr;
	};

	/* ---------- hits: sparks, a red flash on the ship and a red glow on the rail where it was touched ---------- */
	View.prototype.hit = function (kind, ship, k) {
		var race = this.race, H = window.MESHover; if (!race || !this.tr) return;
		var i = race.ships.indexOf(ship); if (i < 0) return;
		k = Math.max(0.2, Math.min(1, k || 0.5));
		var mesh = this.shipMeshes[i]; if (mesh) mesh.userData.flash = Math.max(mesh.userData.flash || 0, 0.5 + k * 0.5);
		var W = this.tr.width / 2, side = ship.x >= 0 ? 1 : -1, fr = H.frame(this.tr, ship.s, {});
		var cx = kind === "wall" ? side * W : ship.x + side * 1.2;
		var p = [fr.P[0] + fr.R[0] * cx + fr.U[0] * 0.8, fr.P[1] + fr.R[1] * cx + fr.U[1] * 0.8, fr.P[2] + fr.R[2] * cx + fr.U[2] * 0.8];
		var again = this.t - (this.lastHit || -9) < 0.15; this.lastHit = this.t;     // scraping sends a hit every step: keep it to a trickle
		this.sparks(p, fr, ship.v, kind === "wall" ? -side : 0, again ? 3 : Math.round(18 + k * 40));
		if (kind === "wall") {
			var last = this.flashes && this.flashes[this.flashes.length - 1];
			if (again && last && Math.abs(last.s - ship.s) < 18 && last.x === side * W) last.t = 0;
			else this.railFlash(ship.s, side * W, k);
		}
		if (kind === "bump") {          // the other ship flashes too
			var best = null, bd = 1e9;
			race.ships.forEach(function (o) { if (o === ship) return; var d = Math.abs(o.s - ship.s) + Math.abs(o.x - ship.x); if (d < bd) { bd = d; best = o; } });
			if (best && bd < 12) { var m2 = this.shipMeshes[race.ships.indexOf(best)]; if (m2) m2.userData.flash = Math.max(m2.userData.flash || 0, 0.7); }
		}
	};
	View.prototype.sparks = function (p, fr, v, push, n) {
		if (!this.sparkPts) {
			var max = 400, geo = new THREE.BufferGeometry();
			geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
			geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
			var pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: GLOW, fog: false }));
			pts.frustumCulled = false; this.scene.add(pts);
			this.sparkPts = pts; this.spark = []; this.sparkMax = max;
		}
		for (var j = 0; j < n; j++) {
			if (this.spark.length >= this.sparkMax) this.spark.shift();
			var a = (Math.random() - 0.5) * 2, b = Math.random(), f = 0.55 + Math.random() * 0.4;     // carried along with the ship, thrown off the wall and up
			var vel = [0, 0, 0];
			for (var c = 0; c < 3; c++) vel[c] = fr.T[c] * v * f + fr.R[c] * (push * (4 + Math.random() * 10) + a * 5) + fr.U[c] * (2 + b * 9);
			this.spark.push({ p: p.slice(), v: vel, t: 0, life: 0.35 + Math.random() * 0.45, u: [fr.U[0], fr.U[1], fr.U[2]] });
		}
	};
	View.prototype.railFlash = function (s, x, k) {
		var tr = this.tr, H = window.MESHover, pos = [], idx = [], n = 0, fr = {}, L = 26;
		for (var d = -L; d <= L; d += 2) {
			H.frame(tr, ((s + d) % tr.L + tr.L) % tr.L, fr);
			for (var sd = 0; sd < 2; sd++) { var h = sd ? 1.6 : -0.05; for (var c = 0; c < 3; c++) pos.push(fr.P[c] + fr.R[c] * x + fr.U[c] * h); }
			if (d < L) idx.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
			n++;
		}
		var geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
		var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff1a10, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
		this.scene.add(m);
		(this.flashes = this.flashes || []).push({ m: m, t: 0, life: 0.5 + k * 0.4, s: s, x: x });
	};
	View.prototype.stepHits = function (dt) {
		var self = this;
		this.shipMeshes.forEach(function (mesh) {
			var f = mesh.userData.flash || 0;
			if (f <= 0 && !mesh.userData.flashOn) return;
			f = Math.max(0, f - dt * 2.2); mesh.userData.flash = f;
			var pulse = f > 0 ? f * (0.75 + 0.25 * Math.sin(self.t * 40)) : 0;
			mesh.userData.flashMats.forEach(function (m) { if (!m || !m.emissive) return; m.emissive.setRGB(1, 0.08, 0.05); m.emissiveIntensity = pulse * 1.6; });
			mesh.userData.glows.forEach(function (gl) { if (pulse > 0) gl.material.color.setRGB(1, 0.25, 0.2); else gl.material.color.set(gl.userData.col); });
			mesh.userData.flashOn = f > 0;
		});
		if (this.flashes) this.flashes = this.flashes.filter(function (fl) {
			fl.t += dt; var k = 1 - fl.t / fl.life;
			if (k <= 0) { self.scene.remove(fl.m); fl.m.geometry.dispose(); fl.m.material.dispose(); return false; }
			fl.m.material.opacity = 0.75 * k * (0.7 + 0.3 * Math.sin(fl.t * 50)); return true;
		});
		if (this.sparkPts) {
			var sp = this.spark, pos = this.sparkPts.geometry.attributes.position.array, col = this.sparkPts.geometry.attributes.color.array, n = 0;
			this.spark = sp = sp.filter(function (q) { return (q.t += dt) < q.life; });
			for (var i = 0; i < sp.length; i++) {
				var q = sp[i], k = 1 - q.t / q.life;
				for (var c = 0; c < 3; c++) { q.v[c] -= q.u[c] * 22 * dt; q.v[c] *= 1 - 1.8 * dt; q.p[c] += q.v[c] * dt; pos[n * 3 + c] = q.p[c]; }
				col[n * 3] = k * 1.0 + 0.2; col[n * 3 + 1] = k * k * 0.75; col[n * 3 + 2] = k * k * k * 0.3; n++;
			}
			for (i = n; i < this.sparkMax; i++) { pos[i * 3] = pos[i * 3 + 1] = pos[i * 3 + 2] = 0; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; }
			this.sparkPts.geometry.attributes.position.needsUpdate = true; this.sparkPts.geometry.attributes.color.needsUpdate = true;
			this.sparkPts.visible = n > 0;
		}
	};

	/* ---------- speed lines (in camera space) ---------- */
	View.prototype.makeLines = function () {
		var n = 160, pos = new Float32Array(n * 6), seeds = [];
		for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 9; seeds.push([Math.cos(a) * r, Math.sin(a) * r * 0.7, -Math.random() * 120]); }
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
		var l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
		l.userData.seeds = seeds; l.frustumCulled = false; l.renderOrder = 5;
		return l;
	};
	View.prototype.stepLines = function (v, dt, on, boost) {
		var l = this.lines, seeds = l.userData.seeds, pos = l.geometry.attributes.position.array;
		var k = on ? Math.max(0, Math.min(1, (v - 60) / 70)) : 0;
		l.material.opacity = k * (boost ? 0.55 : 0.32);
		l.visible = k > 0.01;
		if (!l.visible) return;
		var len = 2 + v * 0.06 * (boost ? 1.6 : 1);
		for (var i = 0; i < seeds.length; i++) {
			var s = seeds[i]; s[2] += v * dt * 1.3;
			if (s[2] > 2) { var a = Math.random() * Math.PI * 2, r = 3.5 + Math.random() * 9; s[0] = Math.cos(a) * r; s[1] = Math.sin(a) * r * 0.7; s[2] = -100 - Math.random() * 30; }
			pos[i * 6] = s[0]; pos[i * 6 + 1] = s[1]; pos[i * 6 + 2] = s[2]; pos[i * 6 + 3] = s[0]; pos[i * 6 + 4] = s[1]; pos[i * 6 + 5] = s[2] - len;
		}
		l.geometry.attributes.position.needsUpdate = true;
	};

	/* ---------- draw one frame ---------- */
	View.prototype.draw = function (race, o) {
		var H = window.MESHover, dt = Math.min(0.05, o.dt || 0.016), self = this;
		this.t += dt; this.race = race;
		this.stepHits(dt);
		if (this.padTex) this.padTex.offset.y -= dt * 1.6;
		if (this.auroras) this.auroras.forEach(function (m, i) { m.opacity = 0.35 + 0.25 * Math.sin(self.t * 0.4 + i * 1.3); m.map.offset.x += dt * 0.004 * (i + 1); });
		if (this.planet) this.planet.rotation.y += dt * 0.004;
		race.ships.forEach(function (sh, i) {
			var mesh = self.shipMeshes[i]; if (!mesh) return;
			// the ship sits flat on the track (its up = the track's up); steering only leans and turns it a little, and less
			// in loops and over crests, where the track itself curves up / down hard (a lean there looked like the ship was off the track)
			var ti = Math.floor(((sh.s % self.tr.L) + self.tr.L) % self.tr.L / self.tr.ds) % self.tr.N, ku = Math.abs(self.tr.kU[ti] || 0);
			var flat = Math.max(0.25, 1 - ku * 30);
			var bob = Math.sin(self.t * 3 + i) * 0.07 * flat, yawT = (Math.atan2(sh.vx, Math.max(8, sh.v)) * 0.6 + sh.steer * 0.05) * flat;
			var rollT = (sh.steer * 0.22 + (sh.inp.abR - sh.inp.abL) * 0.09) * flat, ud = mesh.userData, kk = 1 - Math.exp(-dt * 10);
			ud.yaw = ud.yaw == null ? yawT : ud.yaw + (yawT - ud.yaw) * kk; ud.roll = ud.roll == null ? rollT : ud.roll + (rollT - ud.roll) * kk;
			self.poseShip(mesh, sh.s, sh.x, 0.95 + bob, -ud.yaw, ud.roll);
			var thr = sh.inp.th ? 1 : 0.35, b = sh.boost > 0 ? 1.8 : 1;
			mesh.userData.glows.forEach(function (gl) { var k = (1 + thr * 0.7) * (b > 1 ? 1.45 : 1) * (0.9 + Math.random() * 0.2); gl.scale.set(0.85 * k, 0.85 * k, 1); });
			mesh.visible = !(sh === race.me && o.cam === "cockpit");
		});
		if (o.ghost && this.ghostMesh) { this.ghostMesh.visible = true; this.poseShip(this.ghostMesh, o.ghost.s, o.ghost.x, 0.95, 0, 0); }
		else if (this.ghostMesh) this.ghostMesh.visible = false;
		// camera
		var me = race.me, fr = H.frame(this.tr, me.s, this._fr), cam = this.cam;
		var base = new THREE.Vector3(fr.P[0] + fr.R[0] * me.x, fr.P[1] + fr.R[1] * me.x, fr.P[2] + fr.R[2] * me.x);
		var T = new THREE.Vector3(fr.T[0], fr.T[1], fr.T[2]), U = new THREE.Vector3(fr.U[0], fr.U[1], fr.U[2]), R = new THREE.Vector3(fr.R[0], fr.R[1], fr.R[2]);
		var spd = me.v / 118, want = new THREE.Vector3(), look = new THREE.Vector3(), mode = o.cam || "chase";
		if (mode === "cockpit") {
			want.copy(base).addScaledVector(U, 1.75).addScaledVector(T, 0.6);
			var f2 = H.frame(this.tr, me.s + 40, {});
			look.set(f2.P[0] + f2.R[0] * me.x + f2.U[0] * 1.5, f2.P[1] + f2.R[1] * me.x + f2.U[1] * 1.5, f2.P[2] + f2.R[2] * me.x + f2.U[2] * 1.5);
		} else {
			var back = mode === "far" ? 17 : 9 + spd * 1.5, up = mode === "far" ? 6.5 : 3.1;
			var fb = H.frame(this.tr, me.s - back, {});
			want.set(fb.P[0] + fb.R[0] * me.x * 0.85 + fb.U[0] * up, fb.P[1] + fb.R[1] * me.x * 0.85 + fb.U[1] * up, fb.P[2] + fb.R[2] * me.x * 0.85 + fb.U[2] * up);
			look.copy(base).addScaledVector(T, 14).addScaledVector(U, 1.4);
		}
		if (!this.camInit || o.snap) { this.camPos.copy(want); this.camUp.copy(U); this.camLook.copy(look); this.camX = me.x; this.camInit = true; }
		// position follows exactly (no lag at 500 km/h); only the sideways offset and the tilt are smoothed
		this.camX = this.camX == null ? me.x : this.camX + (me.x - this.camX) * (1 - Math.exp(-dt * 6));
		var ku = 1 - Math.exp(-dt * (mode === "cockpit" ? 20 : 12));
		this.camPos.copy(want); if (mode !== "cockpit") this.camPos.addScaledVector(R, (this.camX - me.x) * 0.85);
		this.camLook.copy(look);
		this.camUp.lerp(U, ku).normalize();
		cam.position.copy(this.camPos);
		if (o.shake) { var sk = o.shake; cam.position.addScaledVector(R, (Math.random() - 0.5) * sk).addScaledVector(U, (Math.random() - 0.5) * sk); }
		cam.up.copy(this.camUp);
		cam.lookAt(this.camLook);
		var fovT = 70 + Math.min(1.3, spd) * 14 + (me.boost > 0 ? 8 : 0);
		this.fov += (fovT - this.fov) * (1 - Math.exp(-dt * 4));
		cam.fov = this.fov; cam.updateProjectionMatrix();
		this.stepLines(me.v, dt, o.lines !== false, me.boost > 0);
		if (this.sky) this.sky.position.copy(cam.position);
		if (this.stars) this.stars.position.copy(cam.position);
		this.renderer.render(this.scene, cam);
	};
	View.prototype.dispose = function () { disposeTree(this.scene); this.renderer.dispose(); if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement); };

	function v3(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
	// rotation that puts an object's x along R, y along U, z along -T (R = T x U, so (R, U, T) itself is a mirror,
	// which three.js turns into a garbage rotation: that was the twisted start gate and the crooked arches)
	function trackQ(fr) { return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(fr.R), v3(fr.U), v3(fr.T).negate())); }
	function ribbon(pts, h) {
		var pos = [], uv = [], idx = [];
		pts.forEach(function (p, i) { pos.push(p.x, p.y, p.z, p.x, p.y + h, p.z); uv.push(i / (pts.length - 1) * 4, 0, i / (pts.length - 1) * 4, 1); if (i < pts.length - 1) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); });
		var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
	}
	function mulberry(a) { a = a >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
	function disposeTree(o) {
		o.traverse(function (n) {
			if (n.geometry) n.geometry.dispose();
			if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(function (m) { if (m.map && m.map !== GLOW) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); });
		});
	}
	window.HR3D = { load: load, create: function (box) { return load().then(function () { return new View(box); }); }, THEMES: THEMES };
})();
