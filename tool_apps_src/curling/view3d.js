/* MES Curling Simulator: the 3D rink (window.CU3D; three.js through main_js/sport3d.js). Only drawing.
   three x = sheet x, three z = sheet y (the thrower stands at +z), three y = up. */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T = null, S3 = null, G = null;
	var TEAM = [{ main: "#d92f2f", dark: "#8f1414", name: "Red" }, { main: "#f2c40f", dark: "#a87f00", name: "Yellow" }];
	function create(el, o) { S3 = window.MESSport3D; G = window.MESCurl.G; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function View(el, o) {
		var self = this;
		this.info = null; this.stones = {}; this.o = o;
		this.st = S3.stage(el, { bg: "#0d1522", fog: [45, 120], fov: 30, ease: 3.4, canOrbit: o.canOrbit, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.update(dt, now); } });
		var sc = this.st.scene;
		this.hemi = new T.HemisphereLight("#f3f8ff", "#8ea4bd", 1.25); sc.add(this.hemi);
		var sun = this.sun = new T.DirectionalLight("#ffffff", 1.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
		var c = sun.shadow.camera; c.left = -7; c.right = 7; c.top = 9; c.bottom = -9; c.near = 1; c.far = 40; sc.add(sun); sc.add(sun.target);
		this.sheet(); this.people(); this.room = null; this.setRoom(o.room || "arena");
		this.line = {}; this.bad = 0;
	}
	/* flat paint on the ice: never fights with the ice surface because it writes no depth */
	function decal(geo, color, order, op) { var m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: color, roughness: 0.5, transparent: true, opacity: op || 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -order })); m.rotation.x = -Math.PI / 2; m.renderOrder = order; m.receiveShadow = true; m.position.y = 0.0015; return m; }
	View.prototype.sheet = function () {
		var sc = this.st.scene, len = 45.72, mid = (G.nearTee) / 2, g = new T.Group(); sc.add(g);
		var tex = S3.canvasTex(512, 512, function (c, w, h) { c.fillStyle = "#edf4fa"; c.fillRect(0, 0, w, h); for (var i = 0; i < 5200; i++) { var a = Math.random(); c.fillStyle = a < 0.5 ? "rgba(255,255,255,.55)" : "rgba(150,180,205,.22)"; c.beginPath(); c.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.6, 0, 7); c.fill(); } });
		tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(4, 36);
		this.ice = new T.Mesh(new T.PlaneGeometry(G.halfW * 2, len), new T.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.02, transparent: true, opacity: 0.86 }));
		this.ice.rotation.x = -Math.PI / 2; this.ice.position.set(0, 0, mid); this.ice.receiveShadow = true; this.ice.renderOrder = 0; g.add(this.ice);
		var under = new T.Mesh(new T.PlaneGeometry(G.halfW * 2, len), new T.MeshBasicMaterial({ color: "#cfe0ee" })); under.rotation.x = -Math.PI / 2; under.position.set(0, -0.5, mid); g.add(under);
		[0, G.nearTee].forEach(function (ty) {
			[["#1c5fb8", G.rings[0], G.rings[1]], ["#f7fafc", G.rings[1], G.rings[2]], ["#cf2f35", G.rings[2], G.rings[3]], ["#f7fafc", G.rings[3], 0]].forEach(function (q, i) { var d = decal(q[2] ? new T.RingGeometry(q[2], q[1], 96) : new T.CircleGeometry(q[1], 48), q[0], 1 + i, 0.93); d.position.z = ty; g.add(d); });
			var tl = decal(new T.PlaneGeometry(G.halfW * 2, 0.02), "#27364a", 6); tl.position.z = ty; g.add(tl);
			var bl = decal(new T.PlaneGeometry(G.halfW * 2, 0.02), "#27364a", 6); bl.position.z = ty + (ty ? 1.829 : -1.829); g.add(bl);
			var hg = decal(new T.PlaneGeometry(G.halfW * 2, 0.102), "#c22329", 6); hg.position.z = ty ? G.near : G.hog; g.add(hg);
			var hk = new T.Mesh(new T.BoxGeometry(0.42, 0.05, 0.2), new T.MeshStandardMaterial({ color: "#1b1f27", roughness: 0.9 })); hk.position.set(0, 0.025, ty ? G.hack : -3.658); g.add(hk);
		});
		var cl = decal(new T.PlaneGeometry(0.014, len - 4), "#27364a", 6); cl.position.z = mid; g.add(cl);
		var logo = decal(new T.PlaneGeometry(3.2, 0.9), "#ffffff", 3, 0.5); logo.material.map = S3.canvasTex(640, 180, function (c) { c.fillStyle = "#1c5fb8"; c.font = "800 150px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MES.FM", 320, 95); }); logo.position.z = mid; g.add(logo);
		// side boards
		var bm = new T.MeshStandardMaterial({ color: "#2256a5", roughness: 0.6 });
		[-1, 1].forEach(function (s) { var b = new T.Mesh(new T.BoxGeometry(0.07, 0.11, len), bm); b.position.set(s * (G.halfW + 0.035), 0.055, mid); b.castShadow = true; g.add(b); });
		[-5.49, G.nearTee + 5.49].forEach(function (z) { var b = new T.Mesh(new T.BoxGeometry(G.halfW * 2 + 0.14, 0.2, 0.07), bm); b.position.set(0, 0.1, z); g.add(b); });
	};
	/* one curling stone (R 14.5 cm, 11.4 cm high) with its mirror image under the ice */
	View.prototype.stone = function (team) {
		if (!this.sg) {
			var p = [[0, 0.003], [0.06, 0.0], [0.065, 0.003], [0.1, 0.012], [0.132, 0.032], [0.143, 0.05], [0.145, 0.057], [0.143, 0.064], [0.132, 0.082], [0.1, 0.103], [0.07, 0.111], [0, 0.114]].map(function (q) { return new T.Vector2(q[0], q[1]); });
			this.sg = new T.LatheGeometry(p, 48);
			var sp = S3.canvasTex(256, 256, function (c, w, h) { c.fillStyle = "#8b9096"; c.fillRect(0, 0, w, h); for (var i = 0; i < 5000; i++) { c.fillStyle = ["#5e6369", "#b9bdc2", "#777c83", "#a1a5ab", "#44484e"][i % 5]; c.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); } });
			sp.wrapS = sp.wrapT = T.RepeatWrapping; sp.repeat.set(4, 1);
			this.sm = new T.MeshStandardMaterial({ map: sp, roughness: 0.28, metalness: 0.05 });
			this.band = new T.MeshStandardMaterial({ color: "#6d7278", roughness: 0.75 });
			this.tm = TEAM.map(function (t) { return new T.MeshStandardMaterial({ color: t.main, roughness: 0.35 }); });
			this.bandG = new T.CylinderGeometry(0.1458, 0.1458, 0.026, 48, 1, true);
			this.capG = new T.CylinderGeometry(0.082, 0.092, 0.012, 36);
			var cv = new T.CatmullRomCurve3([new T.Vector3(-0.055, 0.118, 0), new T.Vector3(-0.055, 0.15, 0), new T.Vector3(-0.035, 0.168, 0), new T.Vector3(0.03, 0.172, 0), new T.Vector3(0.085, 0.178, 0)]);
			this.hanG = new T.TubeGeometry(cv, 20, 0.0125, 10); this.knobG = new T.SphereGeometry(0.0135, 10, 8);
		}
		var self = this, g = new T.Group();
		function one() {
			var a = new T.Group(), b = new T.Mesh(self.sg, self.sm), bd = new T.Mesh(self.bandG, self.band), cp = new T.Mesh(self.capG, self.tm[team]), hn = new T.Mesh(self.hanG, self.tm[team]), kn = new T.Mesh(self.knobG, self.tm[team]);
			bd.position.y = 0.057; cp.position.y = 0.116; kn.position.set(0.085, 0.178, 0); [b, bd, cp, hn, kn].forEach(function (m) { m.castShadow = true; a.add(m); }); return a;
		}
		var top = one(), mir = one(); mir.scale.y = -1; mir.traverse(function (m) { m.castShadow = false; }); g.add(top); g.add(mir); return g;
	};
	View.prototype.people = function () {
		var self = this, sc = this.st.scene; this.crew = [];
		[0, 1].forEach(function (t) {
			var set = { sw: [], thrower: null, skip: null };
			for (var i = 0; i < 2; i++) { var p = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: i ? "#6b3f1d" : "#20160f", skin: i ? "#f1c9a5" : "#c68863" }); p.brush = brush(TEAM[t].main); sc.add(p.root); sc.add(p.brush); set.sw.push(p); }
			set.thrower = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: "#3b2a20" }); sc.add(set.thrower.root);
			set.skip = S3.person({ shirt: TEAM[t].main, pants: "#161b24", hair: "#8a6b3d", skin: "#e0ac86" }); set.skip.brush = brush(TEAM[t].main); sc.add(set.skip.root); sc.add(set.skip.brush);
			self.crew.push(set);
		});
		function brush(col) {
			var g = new T.Group(), st = new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 1.25, 8), new T.MeshStandardMaterial({ color: "#15181d", roughness: 0.4 })); st.position.y = 0.66; g.add(st);
			var hd = new T.Mesh(new T.BoxGeometry(0.2, 0.035, 0.065), new T.MeshStandardMaterial({ color: col, roughness: 0.7 })); hd.position.y = 0.022; g.add(hd); g.traverse(function (m) { m.castShadow = true; }); return g;
		}
	};
	var ROOMS = {
		arena: { bg: "#0b1220", fog: [40, 110], hemi: 1.15, sun: 1.5, sunc: "#ffffff" },
		club: { bg: "#d8cdbb", fog: [60, 150], hemi: 1.3, sun: 1.2, sunc: "#fff1d6" },
		pond: { bg: "#a9d2ee", fog: [60, 230], hemi: 1.35, sun: 2.0, sunc: "#fff3d2" }
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.arena, sc = this.st.scene, g = new T.Group(), mid = G.nearTee / 2, self = this;
		if (this.room) { sc.remove(this.room); this.room.traverse(function (m) { if (m.geometry) m.geometry.dispose(); }); }
		this.room = g; this.roomId = id; sc.add(g); this.crowd = null; this.snow = null;
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.intensity = R.hemi; this.sun.intensity = R.sun; this.sun.color.set(R.sunc);
		function box(w, h, d, col, x, y, z, em) { var m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: col, roughness: 0.85, emissive: em ? col : "#000000", emissiveIntensity: em || 0 })); m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; }
		function floor(col, w, l) { var f = new T.Mesh(new T.PlaneGeometry(w, l), new T.MeshStandardMaterial({ color: col, roughness: 0.95 })); f.rotation.x = -Math.PI / 2; f.position.set(0, -0.03, mid); f.receiveShadow = true;
			// leave a hole for the see-through ice
			var s = new T.Shape(); s.moveTo(-w / 2, -l / 2); s.lineTo(w / 2, -l / 2); s.lineTo(w / 2, l / 2); s.lineTo(-w / 2, l / 2); var h = new T.Path(); h.moveTo(-G.halfW, -22.86); h.lineTo(-G.halfW, 22.86); h.lineTo(G.halfW, 22.86); h.lineTo(G.halfW, -22.86); s.holes.push(h); f.geometry = new T.ShapeGeometry(s); g.add(f); }
		if (id === "pond") {
			floor("#f4f8fc", 260, 260);
			var hill = new T.MeshStandardMaterial({ color: "#eef4fa", roughness: 1 }), rock = new T.MeshStandardMaterial({ color: "#8fa3b8", roughness: 1 });
			for (var i = 0; i < 16; i++) { var a = i / 16 * 6.283, r = 95 + (i * 37 % 30), h = 26 + (i * 53 % 30), m = new T.Mesh(new T.ConeGeometry(h * 1.1, h, 5 + i % 3), rock); m.position.set(Math.cos(a) * r, h / 2 - 4, mid + Math.sin(a) * r); m.rotation.y = i; g.add(m); var c = new T.Mesh(new T.ConeGeometry(h * 0.5, h * 0.455, 5 + i % 3), hill); c.position.set(m.position.x, h - h * 0.455 / 2 - 3.9, m.position.z); c.rotation.y = i; g.add(c); }
			var tr = new T.MeshStandardMaterial({ color: "#2e5a43", roughness: 1 }), sn = new T.MeshStandardMaterial({ color: "#f2f7fb", roughness: 1 }), cone = new T.ConeGeometry(1, 1, 8);
			for (i = 0; i < 90; i++) { var sd = i % 2 ? 1 : -1, x = sd * (7 + (i * 7919 % 260) / 10), z = -14 + (i * 104729 % 660) / 10, s = 1.6 + (i * 31 % 17) / 9; for (var k = 0; k < 3; k++) { var t = new T.Mesh(cone, k === 2 ? sn : tr); t.scale.set(s * (0.85 - k * 0.22), s * 1.3, s * (0.85 - k * 0.22)); t.position.set(x, s * (0.8 + k * 0.72), z); t.castShadow = k === 0 && Math.abs(x) < 9; g.add(t); } }
			box(3.4, 2.2, 3, "#7a4a2a", 9, 1.1, -6); var rf = new T.Mesh(new T.ConeGeometry(3.1, 1.6, 4), sn); rf.position.set(9, 3, -6); rf.rotation.y = 0.785; g.add(rf); box(0.7, 0.7, 0.05, "#ffd27a", 9, 1.3, -4.48, 0.9);
			var pg = new T.BufferGeometry(), n = 700, pa = new Float32Array(n * 3); for (i = 0; i < n; i++) { pa[i * 3] = (Math.random() - 0.5) * 34; pa[i * 3 + 1] = Math.random() * 12; pa[i * 3 + 2] = -10 + Math.random() * 54; } pg.setAttribute("position", new T.BufferAttribute(pa, 3)); this.snow = new T.Points(pg, new T.PointsMaterial({ color: "#ffffff", size: 0.07, transparent: true, opacity: 0.85 })); g.add(this.snow);
		} else if (id === "club") {
			floor("#7c6a55", 26, 60);
			[-1, 1].forEach(function (s) { box(0.3, 5, 60, "#e9e0d0", s * 13, 2.5, mid); for (var q = 0; q < 2; q++) { var ice = new T.Mesh(new T.PlaneGeometry(4.6, 45), new T.MeshStandardMaterial({ color: "#e4eef6", roughness: 0.3 })); ice.rotation.x = -Math.PI / 2; ice.position.set(s * (5.4 + q * 4.9), -0.01, mid); if (q === 0) g.add(ice); [0, G.nearTee].forEach(function (tz) { if (q) return; [["#1f7a4c", 1.829, 1.219], ["#cf2f35", 0.61, 0.15]].forEach(function (c) { var d = decal(new T.RingGeometry(c[2], c[1], 48), c[0], 1); d.position.set(s * 5.4, 0, tz); g.add(d); }); }); } });
			box(26, 5, 0.3, "#5a4634", 0, 2.5, -9); box(26, 5, 0.3, "#5a4634", 0, 2.5, 46);
			for (var w = -3; w <= 3; w++) { box(2.6, 1.5, 0.1, "#ffe6b0", w * 3.4, 2.5, -8.8, 0.55); }
			for (var b = 0; b < 9; b++) box(26, 0.25, 0.3, "#6b5138", 0, 4.9, -6 + b * 6);
			for (b = 0; b < 8; b++) [-3, 3].forEach(function (x) { box(0.25, 0.08, 3.4, "#fffbe8", x, 4.6, -3 + b * 6, 1); });
			var sg = new T.Mesh(new T.PlaneGeometry(6, 0.9), new T.MeshBasicMaterial({ map: S3.canvasTex(900, 135, function (c) { c.fillStyle = "#1e2d42"; c.fillRect(0, 0, 900, 135); c.fillStyle = "#f6d98a"; c.font = "800 84px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("MES CURLING CLUB", 450, 72); }) })); sg.position.set(0, 4.05, -8.75); g.add(sg);
		} else {
			floor("#18222f", 60, 90);
			[-1, 1].forEach(function (s) {
				var sd = new T.Mesh(new T.PlaneGeometry(45, 0.85), new T.MeshBasicMaterial({ map: S3.canvasTex(2048, 40, function (c, w, h) { c.fillStyle = "#12356b"; c.fillRect(0, 0, w, h); c.fillStyle = "#fff"; c.font = "700 27px system-ui"; c.textBaseline = "middle"; for (var i = 0; i < 6; i++) c.fillText(["MES.FM", "HURRY HARD!", "GOOD CURLING"][i % 3], 40 + i * 340, 21); }) })); sd.position.set(s * 4.4, 0.42, mid); sd.rotation.y = -s * Math.PI / 2; g.add(sd);
				for (var r = 0; r < 9; r++) box(1.0, 0.45, 52, r % 2 ? "#223043" : "#1d2939", s * (6.2 + r), 0.55 + r * 0.55, mid);
			});
			for (var e = 0; e < 8; e++) box(24, 0.45, 1, e % 2 ? "#223043" : "#1d2939", 0, 0.55 + e * 0.55, -9.5 - e);
			this.crowd = S3.crowd(1100, function (i) { if (i < 900) { var s = i % 2 ? 1 : -1, r = (i >> 1) % 9; return [s * (6.2 + r), 0.8 + r * 0.55, -7 + ((i >> 1) / 450 * 50 + (r * 0.37)) % 50]; } var q = i - 900, rr = q % 8; return [-11.5 + (q >> 3) * 0.93 + rr * 0.1, 0.8 + rr * 0.55, -9.5 - rr]; }); g.add(this.crowd);
			for (var l = 0; l < 7; l++) [-2.2, 2.2].forEach(function (x) { box(0.9, 0.1, 2.6, "#f4f9ff", x, 9.5, -3 + l * 7, 1.2); var mr = box(0.9, 0.02, 2.6, "#f4f9ff", x, -9.5, -3 + l * 7, 0.9); mr.receiveShadow = false; });
			for (l = 0; l < 14; l++) box(40, 0.18, 0.18, "#2b394c", 0, 10.4, -10 + l * 4);
			var sb = new T.Mesh(new T.PlaneGeometry(6.4, 1.9), new T.MeshBasicMaterial()); sb.position.set(0, 6.4, -13); g.add(sb); this.board = sb;
		}
		if (id !== "arena") this.board = null;
		this.boardKey = ""; this.st.kick();
	};
	View.prototype.scoreboard = function (txt) {
		if (!this.board || this.boardKey === txt.key) return; this.boardKey = txt.key;
		if (this.board.material.map) this.board.material.map.dispose();
		this.board.material.map = S3.canvasTex(1024, 304, function (c, w, h) {
			c.fillStyle = "#070b12"; c.fillRect(0, 0, w, h); c.strokeStyle = "#31415a"; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.textBaseline = "middle";
			txt.rows.forEach(function (r, i) { var y = 80 + i * 105; c.fillStyle = TEAM[i].main; c.fillRect(30, y - 38, 24, 76); c.fillStyle = "#fff"; c.font = "700 58px system-ui"; c.textAlign = "left"; c.fillText(r[0], 80, y); c.textAlign = "right"; c.font = "800 84px system-ui"; c.fillText(r[1], w - 50, y); });
			c.textAlign = "center"; c.fillStyle = "#9fb3cd"; c.font = "600 38px system-ui"; c.fillText(txt.foot, w / 2, 268);
		}); this.board.material.needsUpdate = true;
	};
	function ribbon(old, pts, w, mat) {
		var pos = [], idx = [];
		for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, k = w * (1 + Math.max(0, pts[i][1]) * 0.0); pos.push(pts[i][0] - dy / l * k, 0, pts[i][1] + dx / l * k, pts[i][0] + dy / l * k, 0, pts[i][1] - dx / l * k); if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
		var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
		if (old) { old.geometry.dispose(); old.geometry = g; return old; }
		var m = new T.Mesh(g, mat); m.position.y = 0.002; m.renderOrder = 8; m.frustumCulled = false; return m;
	}
	function flat(col, op) { return new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -9 }); }
	/* what to show: {stones, live, thrower, team, ph, slide (0..1), guide, guideS, ghosts, aim, sweep, tgt, count, cam, board} */
	View.prototype.show = function (I) { this.info = I; };
	View.prototype.update = function (dt, now) {
		var I = this.info; if (!I) return;
		var self = this, sc = this.st.scene, seen = {}, t = now / 1000;
		I.stones.forEach(function (s) {
			var k = s.id + "|" + s.team, m = self.stones[k]; if (!m) { m = self.stones[k] = self.stone(s.team); sc.add(m); }
			seen[k] = 1; m.visible = s.on; m.position.set(s.x, 0, s.y); m.rotation.y = -s.ang; if (s.ang === 0 && !s.hit) m.rotation.y = 0.6 + s.id;
		});
		Object.keys(this.stones).forEach(function (k) { if (!seen[k]) { sc.remove(self.stones[k]); delete self.stones[k]; } });
		// lines on the ice
		function rib(name, pts, w, col, op) { var L = self.line[name]; if (!pts || pts.length < 2) { if (L) L.visible = false; return; } var key = pts.length + "|" + pts[pts.length - 1].join() + "|" + pts[Math.floor(pts.length / 2)].join(); if (!L || L.key !== key) { L = ribbon(L, pts, w, flat(col, op)); L.key = key; if (!self.line[name]) { sc.add(L); self.line[name] = L; } } L.visible = true; }
		rib("g", I.guide, 0.035, "#0f9d58", 0.75); rib("s", I.guideS, 0.022, "#1c7ed6", 0.5);
		if (!this.rings) { this.rings = []; for (var i = 0; i < 18; i++) { var r = new T.Mesh(new T.RingGeometry(0.115, 0.145, 40), flat("#0f9d58", 0.8)); r.rotation.x = -Math.PI / 2; r.position.y = 0.002; r.renderOrder = 9; r.visible = false; sc.add(r); this.rings.push(r); } this.halo = []; for (i = 0; i < 8; i++) { var q = new T.Mesh(new T.RingGeometry(0.17, 0.215, 40), flat("#2f9e44", 0.95)); q.rotation.x = -Math.PI / 2; q.position.y = 0.003; q.renderOrder = 9; q.visible = false; sc.add(q); this.halo.push(q); } }
		this.rings.forEach(function (r, i) { var g = I.ghosts && I.ghosts[i]; r.visible = !!g; if (g) { r.position.x = g.x; r.position.z = g.y; r.material.color.set(g.me ? "#0f9d58" : TEAM[g.team].dark); } });
		this.halo.forEach(function (r, i) { var g = I.count && I.count[i]; r.visible = !!g; if (g) { r.position.x = g.x; r.position.z = g.y; } });
		// people
		var live = I.live && I.live.on ? I.live : null, sp = live ? Math.hypot(live.vx, live.vy) : 0;
		this.crew.forEach(function (c, tm) {
			var on = tm === I.team && I.ph !== "off";
			c.skip.root.visible = c.skip.brush.visible = on && I.showCrew;
			if (on) { var bx = I.aim, hide = I.ph === "run" || I.ph === "result"; c.skip.root.position.set(hide ? 2.0 : bx + 0.3, 0, hide ? -2.6 : -0.55); c.skip.root.rotation.y = hide ? -0.35 : 0; c.skip.pose({ crouch: hide ? 0 : 0.26, lean: hide ? 0.05 : 0.35, legL: hide ? 0 : -0.95, kneeL: hide ? 0 : 1.35, legR: hide ? 0 : -0.95, kneeR: hide ? 0 : 1.35, armR: -0.75, elbowR: -0.35, armL: hide ? -0.3 : -0.5, elbowL: -0.5 }); c.skip.brush.position.set(hide ? 1.7 : bx, 0, hide ? -2.3 : 0); c.skip.brush.rotation.set(hide ? 0 : -0.12, 0, hide ? 0 : -0.1); }
			// the thrower slides out of the hack with the stone
			var tv = on && (I.ph === "aim" || I.ph === "slide" || (I.ph === "run" && live && live.y > 17)); c.thrower.root.visible = !!tv && I.showCrew;
			if (tv) {
				var y = I.ph === "aim" ? G.hack - 0.05 : I.ph === "slide" ? I.slideY + 0.72 : Math.max(G.near - 2.2, G.near + 0.75 - 2.95 * (1 - Math.exp(-(G.near - live.y) / 5)));
				var low = I.ph !== "aim"; c.thrower.root.position.set(-0.05, 0, y); c.thrower.root.rotation.y = Math.PI;
				c.thrower.pose(low ? { crouch: 0.55, lean: 1.05, nod: -0.8, legL: -1.9, kneeL: 1.75, legR: 1.15, kneeR: 0.25, armR: I.ph === "slide" ? -1.9 : -2.1, outR: 0, armL: -1.2, outL: 0.5, elbowR: 0 } : { crouch: 0.42, lean: 0.75, nod: -0.55, legL: -1.6, kneeL: 1.9, legR: -1.3, kneeR: 2.0, armR: -1.25, armL: -1.1, outL: 0.35 });
			}
			// sweepers walk beside the running stone and brush in front of it
			c.sw.forEach(function (p, i) {
				var sd = i ? 1 : -1, vis = on && I.showCrew && (I.ph === "aim" || I.ph === "slide" || I.ph === "run"); p.root.visible = p.brush.visible = vis; if (!vis) return;
				var sy = I.ph === "run" && live ? Math.max(live.y, 0.3) : I.ph === "slide" ? I.slideY : G.near + 2.6, sx = I.ph === "run" && live ? live.x : 0, sw = I.ph === "run" && live && live.y > 0 ? I.sweep : 0, w = t * 5.5 + i * 3.1, walk = I.ph === "run" && sp > 0.15 ? Math.sin(w) * Math.min(0.5, sp * 0.25) : 0;
				var bx2 = sx + (sw ? Math.sin(t * 26 + i * 2) * 0.13 : sd * 0.42), bz = sy - (sw ? 0.3 + i * 0.13 : 0.35);
				p.root.position.set(sx + sd * 0.78, 0, sy - 0.45 + i * 0.3); p.root.rotation.y = -sd * 1.45 + (sw ? 0 : sd * -0.5);
				p.pose({ lean: sw ? 0.78 : 0.2, nod: sw ? -0.2 : 0.1, crouch: sw ? 0.1 : 0.02, legL: walk - (sw ? 0.35 : 0), legR: -walk + (sw ? 0.25 : 0), kneeL: sw ? 0.45 : Math.max(0, -walk), kneeR: Math.max(0, walk), armL: -0.95, armR: -0.7, elbowL: -0.35, elbowR: -0.6 });
				p.brush.position.set(bx2, 0, bz); var hx = sx + sd * 0.62, hz = p.root.position.z; p.brush.rotation.set(Math.atan2(hz - bz, 1.05), 0, -Math.atan2(hx - bx2, sw ? 0.95 : 1.1));
			});
		});
		if (this.crowd) { this.cheer = Math.max(0, (this.cheer || 0) - dt * 0.35); if (this.cheer > 0 || this.wasCheer) this.crowd.userData.cheer(Math.min(1, this.cheer * 1.6), t); this.wasCheer = this.cheer > 0; }
		if (this.snow) { var pa = this.snow.geometry.attributes.position; for (i = 0; i < pa.count; i++) { var yy = pa.getY(i) - dt * (0.5 + (i % 7) * 0.07); pa.setY(i, yy < 0 ? 12 : yy); } pa.needsUpdate = true; }
		if (I.board) this.scoreboard(I.board);
		// light follows the action so shadows stay sharp
		var f = live ? live.y : I.ph === "aim" || I.ph === "slide" ? (I.cam === "house" || I.cam === "skip" ? 1 : 26) : 1; this.sun.position.set(-5, 13, f + 6); this.sun.target.position.set(0, 0, f);
		this.camera(I, live);
	};
	View.prototype.camera = function (I, live) {
		var v = this.st, c = I.cam, narrow = v.w < v.h * 1.1;
		if (c === "auto") c = I.ph === "aim" ? "aim" : I.ph === "slide" ? "back" : I.ph === "run" && live ? (live.y > 7.5 ? "follow" : "near") : "near";
		if (c === "aim") return v.view([0.0, 2.7, 33.2], [0, 0.1, 9.5], 17);
		if (c === "back") return v.view([0.75, 1.5, (I.ph === "slide" ? I.slideY : 31) + 4.6], [0, 0.3, 20], 34);
		if (c === "follow") { var y = live ? live.y : I.ph === "slide" ? I.slideY : 30, x = live ? live.x : 0; return v.view([x * 0.6 + 0.35, 1.75, y + 4.4], [x * 0.75, 0.05, y - 3.5], 42); }
		if (c === "near") return v.view([0.3, 4.6, 6.6], [0, 0, 0.7], narrow ? 40 : 44);
		if (c === "skip") return v.view([-0.7, 1.55, -5.2], [0, 0.35, 9], 40);
		if (c === "house") return v.view([0, 9.8, 1.7], [0, 0, 1.69], 48);
		if (c === "tv") { var ty = live ? live.y : I.ph === "slide" ? I.slideY : I.ph === "aim" ? 28 : 1; return v.view([-5.6, 3.6, ty + 1.8], [0.4, 0, ty - 1.6], 40); }
	};
	window.CU3D = { create: create, TEAM: TEAM, ROOMS: ROOMS };
})();
