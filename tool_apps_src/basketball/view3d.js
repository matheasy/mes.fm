/* MES Basketball: the arcade hoop machines in 3D (window.BK3D; three.js through main_js/sport3d.js). Only drawing.
   three x = machine x + lib x, y = up, z = -lib z (the players stand at +z). */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T, S3, B, W = 0.56, GAP = 0.7;
	var ROOMS = {
		arcade: { bg: "#0d0a18", fog: [7, 22], hemi: ["#cfd0ff", "#3a2a5a", 1.15], sun: ["#fff4e2", 1.7], floor: ["#191430", "#ff4fa3", "#33d6ff", "#ffd23f"], wall: "#1a1430", neon: ["#ff3fa4", "#2fd8ff", "#ffd23f"] },
		gym: { bg: "#cfd9e2", fog: [12, 40], hemi: ["#ffffff", "#b58a55", 1.45], sun: ["#fff7e6", 2], floor: null, wall: "#e9e4d8", neon: ["#e8590c", "#1c5fb8", "#e8590c"] },
		street: { bg: "#101a33", fog: [9, 34], hemi: ["#a9c0ff", "#2b2a35", 0.95], sun: ["#ffe2b0", 1.9], floor: ["#2b2f38", "#3a3f4a", "#444a56", "#d9dde5"], wall: null, neon: ["#ffb347", "#7be3d6", "#ff7ab8"] }
	};
	function std(c, r, o) { var p = { color: c, roughness: r === undefined ? 0.7 : r }; for (var k in o || {}) p[k] = o[k]; return new T.MeshStandardMaterial(p); }
	function create(el, o) { S3 = window.MESSport3D; B = window.MESBball; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function View(el, o) {
		var self = this; this.o = o; this.list = []; this.cam = "auto";
		this.st = S3.stage(el, { bg: "#0d0a18", fov: 52, ease: 4, canOrbit: o.canOrbit, canPinch: o.canPinch, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.leds(now); } });
		var sc = this.st.scene; this.hemi = new T.HemisphereLight("#fff", "#888", 1); sc.add(this.hemi);
		var s = this.sun = new T.DirectionalLight("#fff", 1.6); s.position.set(1.6, 5.2, 3.6); s.target.position.set(0, 1.2, -1.2); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.02;
		var c = s.shadow.camera; c.left = -2.4; c.right = 2.4; c.top = 2.4; c.bottom = -2.4; c.near = 0.5; c.far = 12; sc.add(s); sc.add(s.target);
		this.tex(); this.setRoom(o.room);
	}
	View.prototype.tex = function () {
		this.tBall = S3.canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = "#d9601a"; c.fillRect(0, 0, w, h); for (var i = 0; i < 2600; i++) { c.fillStyle = i % 2 ? "rgba(90,30,0,.16)" : "rgba(255,190,130,.16)"; c.fillRect((i * 97.3) % w, (i * 53.7) % h, 2, 2); }
			c.strokeStyle = "#1a0d06"; c.lineWidth = 6; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); [0, 128, 256, 384, 512].forEach(function (x) { c.moveTo(x, 0); c.lineTo(x, h); }); c.stroke();
			[64, 320].forEach(function (x) { c.beginPath(); c.ellipse(x + 64, h / 2, 40, 86, 0, 0, 7); c.stroke(); });
		});
		this.tGrid = S3.canvasTex(256, 256, function (c, w, h) { c.clearRect(0, 0, w, h); c.strokeStyle = "#f4f6fb"; c.lineWidth = 15; for (var i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); } }); this.tGrid.wrapS = this.tGrid.wrapT = T.RepeatWrapping;
		this.tDood = S3.canvasTex(1024, 768, function (c, w, h) {
			c.fillStyle = "#f3f1fa"; c.fillRect(0, 0, w, h); var words = ["SWISH", "NICE!", "MES", "3 PTS", "GO GO GO", "ON FIRE", "BANK!", "HOOPS"]; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 5;
			for (var i = 0; i < 46; i++) { var x = (i % 7) * 158 + ((i / 7 | 0) % 2 ? 78 : 10), y = (i / 7 | 0) * 118 + 58; c.save(); c.translate(x, y); c.rotate(((i * 37) % 40 - 20) / 60); c.strokeStyle = c.fillStyle = i % 3 ? "#2a2440" : "#6b5fa0";
				if (i % 4 === 1) { c.beginPath(); c.arc(0, 0, 34, 0, 7); c.moveTo(-34, 0); c.lineTo(34, 0); c.moveTo(0, -34); c.lineTo(0, 34); c.stroke(); } else if (i % 4 === 3) { c.beginPath(); for (var k = 0; k < 11; k++) { var a = k * Math.PI / 5 - 1.57, q = k % 2 ? 15 : 36; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.stroke(); } else { c.font = "italic 900 40px Arial Black, Arial, sans-serif"; if (i % 5) c.fillText(words[(i * 5) % 8], 0, 0); else c.strokeText(words[(i * 5) % 8], 0, 0); } c.restore(); }
		});
		this.tLogo = S3.canvasTex(512, 512, function (c, w, h) {
			c.fillStyle = "#1769c4"; c.fillRect(0, 0, w, h); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(256, 256, 226, 0, 7); c.fill(); c.fillStyle = "#e8742a"; c.beginPath(); c.arc(256, 256, 204, 0, 7); c.fill(); c.strokeStyle = "#26120a"; c.lineWidth = 9; c.beginPath(); c.arc(256, 256, 204, 0, 7); c.moveTo(256, 52); c.lineTo(256, 460); c.moveTo(52, 256); c.lineTo(460, 256); c.stroke(); c.beginPath(); c.arc(40, 256, 190, -0.85, 0.85); c.stroke(); c.beginPath(); c.arc(472, 256, 190, 2.3, 3.98); c.stroke();
			c.save(); c.translate(256, 262); c.rotate(-0.09); c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; [["MES", -52, 128], ["HOOPS", 64, 112]].forEach(function (q) { c.font = "italic 900 " + q[2] + "px Arial Black, Arial, sans-serif"; c.lineWidth = 26; c.strokeStyle = "#ffffff"; c.strokeText(q[0], 0, q[1]); c.lineWidth = 10; c.strokeStyle = "#17223c"; c.strokeText(q[0], 0, q[1]); c.fillStyle = q[1] < 0 ? "#17223c" : "#e5252f"; c.fillText(q[0], 0, q[1]); }); c.restore();
		});
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.arcade, g = new T.Group(), sc = this.st.scene, i; if (!ROOMS[id]) id = "arcade"; if (this.room) sc.remove(this.room); this.room = g; sc.add(g); this.roomId = id;
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.color.set(R.hemi[0]); this.hemi.groundColor.set(R.hemi[1]); this.hemi.intensity = R.hemi[2]; this.sun.color.set(R.sun[0]); this.sun.intensity = R.sun[1];
		var ft = S3.canvasTex(1024, 1024, function (c, w, h) {
			if (id === "gym") { for (var i = 0; i < 32; i++) { c.fillStyle = ["#d9a566", "#cf9857", "#e0b077"][(i * 7) % 3]; c.fillRect(i * 32, 0, 33, h); c.fillStyle = "rgba(90,50,10,.35)"; c.fillRect(i * 32, 0, 1.5, h); c.fillRect(i * 32, (i * 211) % h, 32, 2); } return; }
			c.fillStyle = R.floor[0]; c.fillRect(0, 0, w, h); for (var k = 0; k < (id === "street" ? 5000 : 150); k++) { var x = (k * 397.3) % w, y = (k * 251.9) % h; c.fillStyle = c.strokeStyle = R.floor[1 + k % 3]; if (id === "street") { c.globalAlpha = 0.25; c.fillRect(x, y, 3, 3); continue; } c.globalAlpha = 0.6; c.lineWidth = 5; c.beginPath(); if (k % 3 === 0) { c.arc(x, y, 13, 0, 7); c.stroke(); } else if (k % 3 === 1) { c.moveTo(x, y); c.lineTo(x + 24, y + 12); c.lineTo(x + 6, y + 30); c.closePath(); c.fill(); } else { c.moveTo(x, y); c.bezierCurveTo(x + 14, y - 22, x + 26, y + 22, x + 42, y); c.stroke(); } }
		}); ft.wrapS = ft.wrapT = T.RepeatWrapping; ft.repeat.set(6, 6);
		var fl = new T.Mesh(new T.PlaneGeometry(26, 26), std("#fff", id === "gym" ? 0.35 : 0.85, { map: ft })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; g.add(fl);
		if (R.wall) { var w = new T.Mesh(new T.PlaneGeometry(26, 7), std(R.wall, 0.95)); w.position.set(0, 3.5, -5); g.add(w); }
		else { var sky = S3.canvasTex(1024, 512, function (c, w, h) { var q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "#0b1230"); q.addColorStop(0.7, "#3a2f66"); q.addColorStop(1, "#d8785a"); c.fillStyle = q; c.fillRect(0, 0, w, h); for (var i = 0; i < 26; i++) { var bh = 120 + (i * 97) % 230; c.fillStyle = i % 2 ? "#141b33" : "#1b2442"; c.fillRect(i * 40, h - bh, 38, bh); c.fillStyle = "#ffd98a"; for (var k = 0; k < bh / 22 - 1; k++) for (var j = 0; j < 3; j++) if ((i * 5 + k * 3 + j * 7) % 4 === 0) c.fillRect(i * 40 + 6 + j * 10, h - bh + 8 + k * 22, 5, 9); } }); var s = new T.Mesh(new T.PlaneGeometry(34, 13), new T.MeshBasicMaterial({ map: sky, fog: false })); s.position.set(0, 5, -10); g.add(s); }
		/* light tubes behind the machines */
		if (id !== "street") for (i = 0; i < 3; i++) { var tb = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 20, 8), new T.MeshBasicMaterial({ color: R.neon[i] })); tb.rotation.z = Math.PI / 2; tb.position.set(0, 1.3 + i * 0.95, -4.9); g.add(tb); }
		if (id === "arcade") for (i = 0; i < 8; i++) { var x = (i < 4 ? -1 : 1) * (2.6 + (i % 4) * 1.25), b = new T.Mesh(new T.BoxGeometry(0.85, 1.9, 0.8), std(["#3b1d66", "#123b66", "#5e1a3c", "#1c4a3a"][i % 4])); b.position.set(x, 0.95, -3.6); g.add(b); var sr = new T.Mesh(new T.PlaneGeometry(0.62, 0.46), new T.MeshBasicMaterial({ color: ["#33d6ff", "#ff5fb0", "#ffe066", "#7dff9a"][(i * 3) % 4] })); sr.position.set(x, 1.38, -3.19); g.add(sr); }
		this.st.kick();
	};
	/* n machines: 1 in the middle or 2 side by side */
	View.prototype.setMachines = function (n, solo) {
		var self = this; if (this.n === n && this.solo === solo) return; this.n = n; this.solo = solo; this.list.forEach(function (m) { self.st.scene.remove(m.g); }); this.list = [];
		for (var i = 0; i < n; i++) this.list.push(this.machine(n === 1 ? 0 : (i ? GAP : -GAP), i));
	};
	View.prototype.machine = function (x0, idx) {
		var g = new T.Group(), m = { g: g, x: x0, balls: [], led: [], key: "", sw: 9, idx: idx }, self = this, i; g.position.x = x0; this.st.scene.add(g);
		var white = std("#f3f5fa", 0.35), blue = std("#2563c9", 0.45), dark = std("#141a28", 0.6), red = std("#e0242c", 0.4, { metalness: 0.3 });
		function box(w, h, d, mt, x, y, z, sh) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); b.castShadow = sh !== false; b.receiveShadow = true; g.add(b); return b; }
		function bar(a, b, r, mt) { var p = new T.Vector3(a[0], a[1], a[2]), q = new T.Vector3(b[0], b[1], b[2]), l = p.distanceTo(q), c = new T.Mesh(new T.CylinderGeometry(r, r, l, 8), mt); c.position.copy(p).add(q).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize()); c.castShadow = true; g.add(c); return c; }
		/* cabinet, tray, ramp */
		box(W * 2, 0.7, 0.5, white, 0, 0.42, 0.02); var logo = new T.Mesh(new T.PlaneGeometry(0.62, 0.62), std("#fff", 0.5, { map: this.tLogo })); logo.position.set(-0.17, 0.42, 0.275); g.add(logo); box(0.26, 0.5, 0.012, white, 0.36, 0.44, 0.275); [0, 1].forEach(function (k) { var b = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.03, 16), new T.MeshBasicMaterial({ color: k ? "#ff4d4d" : "#ffd23f" })); b.rotation.x = 1.57; b.position.set(0.3 + k * 0.12, 0.62, 0.285); g.add(b); }); box(0.12, 0.16, 0.012, dark, 0.36, 0.42, 0.285);
		var ln = Math.sqrt(1 + B.RAMP.k * B.RAMP.k), rl = 2.42 * ln, rp = box(W * 2 - 0.04, 0.03, rl, blue, 0, B.RAMP.y + B.RAMP.k * 1.21 - 0.016, -1.21); rp.rotation.x = Math.atan(B.RAMP.k); box(W * 2, 0.14, 0.05, white, 0, 0.8, 0.2); bar([-0.5, 0.94, 0.2], [0.5, 0.94, 0.2], 0.022, std("#1b3f9c", 0.3, { metalness: 0.4 })); box(W * 2, 0.75, 2.2, dark, 0, 0.375, -1.3, false);
		/* sides: a solid lower part and a grid above, front edge curved like a quarter of a circle */
		var lo = new T.Shape(); lo.moveTo(-0.25, 0.05); lo.lineTo(2.44, 0.05); lo.lineTo(2.44, 1.5); lo.lineTo(0.95, 1.38); lo.quadraticCurveTo(0.55, 1.0, -0.05, 0.98); lo.lineTo(-0.25, 0.86); var up = new T.Shape(); up.moveTo(0.95, 1.38); up.quadraticCurveTo(0.95, 2.35, 1.55, 2.66); up.lineTo(2.44, 2.78); up.lineTo(2.44, 1.5);
		var gm = new T.MeshStandardMaterial({ map: this.tGrid, transparent: true, alphaTest: 0.4, side: T.DoubleSide, roughness: 0.4 }), dm = std("#fff", 0.6, { map: this.tDood, side: T.DoubleSide });
		var ug = new T.ShapeGeometry(up, 16), lg = new T.ExtrudeGeometry(lo, { depth: 0.03, bevelEnabled: false, curveSegments: 10 }), uv = ug.attributes.uv; for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.6, uv.getY(i) * 2.6); var lv = lg.attributes.uv; for (i = 0; i < lv.count; i++) lv.setXY(i, lv.getX(i) * 0.42, lv.getY(i) * 0.55);
		[-1, 1].forEach(function (s) { var a = new T.Mesh(lg, [dm, white]); a.rotation.y = Math.PI / 2; a.position.x = s * W - (s < 0 ? 0.03 : 0); a.castShadow = true; g.add(a); var b = new T.Mesh(ug, gm); b.rotation.y = Math.PI / 2; b.position.x = s * W; g.add(b); var pt = up.getPoints(12); for (var k = 1; k < pt.length - 1; k++) bar([s * W, pt[k - 1].y, -pt[k - 1].x], [s * W, pt[k].y, -pt[k].x], 0.018, white); bar([s * W, 1.38, -0.95], [s * W, 1.5, -2.44], 0.016, white); box(0.035, 0.42, 0.05, new T.MeshBasicMaterial({ color: "#eaf4ff" }), s * (W - 0.03), 1.72, -2.36, false); });
		/* back with the screen, ring lamps, canopy with light strips */
		box(W * 2, 2.1, 0.04, std("#d9dfee", 0.6), 0, 1.8, -2.47); box(W * 2 - 0.06, 0.9, 0.02, std("#1b4fae", 0.5), 0, 1.5, -2.44); [-0.3, 0.3].forEach(function (x) { var r = new T.Mesh(new T.TorusGeometry(0.085, 0.022, 10, 28), new T.MeshBasicMaterial({ color: "#e8f6ff" })); r.position.set(x, 1.62, -2.42); g.add(r); m.led.push([r, "ring"]); });
		m.cv = document.createElement("canvas"); m.cv.width = 512; m.cv.height = 224; m.st = new T.CanvasTexture(m.cv); m.st.colorSpace = T.SRGBColorSpace; box(0.92, 0.42, 0.04, dark, 0, 2.77, -2.3); var sm = new T.Mesh(new T.PlaneGeometry(0.88, 0.385), new T.MeshBasicMaterial({ map: m.st, toneMapped: false })); sm.position.set(0, 2.77, -2.278); g.add(sm);
		var cn = new T.Mesh(new T.PlaneGeometry(W * 2 + 0.1, 1.75), new T.MeshBasicMaterial({ map: this.tDood, side: T.DoubleSide, color: "#cfc6e6" })); cn.rotation.x = Math.PI / 2 + 0.17; cn.position.set(0, 3.16, -1.6); g.add(cn); var y0 = 3.3, y1 = 3.0, z0 = -0.74, z1 = -2.46, hw = W + 0.05;
		[[[-hw, y1, z1], [-hw, y0, z0]], [[-hw, y0, z0], [hw, y0, z0]], [[hw, y0, z0], [hw, y1, z1]]].forEach(function (e, q) { for (var k = 0; k < 9; k++) { var a = e[0].map(function (v, j) { return v + (e[1][j] - v) * k / 9; }), b = e[0].map(function (v, j) { return v + (e[1][j] - v) * (k + 1) / 9; }); var t = bar(a, b, 0.021, new T.MeshBasicMaterial({ color: "#fff", toneMapped: false })); t.castShadow = false; m.led.push([t, q * 9 + k]); } });
		[-1, 1].forEach(function (s) { bar([s * W, 2.7, -1.62], [s * hw, 3.17, -1.5], 0.014, white); bar([s * W, 2.78, -2.42], [s * hw, 3.0, -2.44], 0.014, white); });
		/* the hoop (moves): board, rim, net */
		var h = m.hoop = new T.Group(); g.add(h); var bt = S3.canvasTex(256, 212, function (c, w, h) { c.fillStyle = "#f8fafd"; c.fillRect(0, 0, w, h); c.strokeStyle = "#d8232c"; c.lineWidth = 13; c.strokeRect(7, 7, w - 14, h - 14); c.lineWidth = 9; c.strokeRect(80, 74, 96, 84); });
		var bd = new T.Mesh(new T.BoxGeometry(B.BOARD.w, B.BOARD.y1 - B.BOARD.y0, B.BOARD.d), [white, white, white, white, std("#fff", 0.35, { map: bt }), white]); bd.position.set(0, (B.BOARD.y0 + B.BOARD.y1) / 2, -(B.BOARD.z + B.BOARD.d / 2)); bd.castShadow = bd.receiveShadow = true; h.add(bd);
		var rim = new T.Mesh(new T.TorusGeometry(B.RIM.r, B.RIM.tube, 10, 40), red); rim.rotation.x = Math.PI / 2; rim.position.set(0, B.RIM.y, -B.RIM.z); rim.castShadow = true; h.add(rim); var ar = new T.Mesh(new T.BoxGeometry(0.1, 0.03, 0.08), red); ar.position.set(0, B.RIM.y - 0.005, -(B.RIM.z + B.RIM.r + 0.04)); h.add(ar);
		var net = m.net = new T.Group(); net.position.set(0, B.RIM.y, -B.RIM.z); h.add(net); var nm = std("#ffffff", 0.8), N = 10, rows = [[0, 0.168], [0.11, 0.142], [0.22, 0.115], [0.33, 0.1]], strands = [];
		for (var r = 0; r < 3; r++) for (i = 0; i < N; i++) for (var d = -1; d <= 1; d += 2) { var a1 = (i + r * 0.5) / N * 6.2832, a2 = a1 + d * 0.5 / N * 6.2832; strands.push([[Math.cos(a1) * rows[r][1], -rows[r][0], Math.sin(a1) * rows[r][1]], [Math.cos(a2) * rows[r + 1][1], -rows[r + 1][0], Math.sin(a2) * rows[r + 1][1]]]); }
		var im = new T.InstancedMesh(new T.CylinderGeometry(0.0032, 0.0032, 1, 5), nm, strands.length), M = new T.Matrix4(), Q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0); strands.forEach(function (s, k) { var p = new T.Vector3().fromArray(s[0]), q = new T.Vector3().fromArray(s[1]), l = p.distanceTo(q); Q.setFromUnitVectors(Y, q.clone().sub(p).normalize()); M.compose(p.clone().add(q).multiplyScalar(0.5), Q, new T.Vector3(1, l, 1)); im.setMatrixAt(k, M); }); im.castShadow = true; im.frustumCulled = false; net.add(im);
		/* balls */
		for (i = 0; i < B.BALLS; i++) { var bl = new T.Mesh(new T.SphereGeometry(B.BALL_R, 32, 22), new T.MeshStandardMaterial({ map: this.tBall, roughness: 0.6, emissive: "#ff3b00", emissiveIntensity: 0 })); bl.castShadow = true; bl.position.set((i - 2) * 0.19, 0.89, -0.1); g.add(bl); m.balls.push(bl); }
		m.dot = new T.Mesh(new T.RingGeometry(0.03, 0.045, 24), new T.MeshBasicMaterial({ color: "#7dff9a", depthTest: false, transparent: true, toneMapped: false })); m.dot.renderOrder = 9; m.dot.visible = false; g.add(m.dot);
		m.man = S3.person({ shirt: idx ? "#e9e7e2" : "#2fb344", pants: idx ? "#5b7289" : "#b3626f", hair: idx ? "#1d1512" : "#6b4a2f" }); m.man.root.position.set(0, 0, 0.62); m.man.root.rotation.y = Math.PI; m.man.root.visible = false; g.add(m.man.root); self.st.kick(); return m;
	};
	View.prototype.leds = function (now) { var c = this._c || (this._c = new T.Color()); this.list.forEach(function (m) { m.led.forEach(function (l) { if (l[1] === "ring") { l[0].material.color.setHSL(0.56, 0.9, m.sw < 0.8 ? 0.55 + 0.4 * Math.abs(Math.sin(now / 60)) : 0.88); return; } if (m.sw < 0.8) c.setHSL((Math.floor(now / 70) + l[1]) % 2 ? 0.13 : 0, 1, 0.6); else c.setHSL(((l[1] / 27 + now / 5200 + m.idx * 0.4) % 1), 1, 0.6); l[0].material.color.copy(c); }); }); };
	/* the small screen: rows of [label, value] */
	View.prototype.screen = function (i, v) {
		var m = this.list[i]; if (!m) return; var k = JSON.stringify(v); if (k === m.key) return; m.key = k; var c = m.cv.getContext("2d"), w = 512, h = 224; c.fillStyle = "#05070c"; c.fillRect(0, 0, w, h); c.strokeStyle = "#e9eef7"; c.lineWidth = 4; c.strokeRect(3, 3, w - 6, h - 6); c.beginPath(); c.moveTo(190, 0); c.lineTo(190, h); c.moveTo(0, 112); c.lineTo(w, 112); c.stroke(); c.textAlign = "center";
		[["ROUND", v.round, 95, 0], ["RECORD", v.rec, 350, 0], ["TIME", v.time, 95, 112], ["SCORE", v.score, 350, 112]].forEach(function (q, j) { c.fillStyle = "#ffffff"; c.font = "800 28px Arial, sans-serif"; c.fillText(q[0], q[2], q[3] + 32); c.fillStyle = j === 2 && v.hot ? "#ff5a4d" : j === 3 ? "#ffe066" : "#ffffff"; c.font = "800 72px Arial, sans-serif"; c.fillText(String(q[1]), q[2], q[3] + 100); }); m.st.needsUpdate = true;
	};
	/* one machine at its own time t (s): c = round, shots + sims, fire = glowing balls, aim = side of the aiming ring or null, live = a ball in the hand */
	View.prototype.play = function (i, o, dt) {
		var m = this.list[i]; if (!m) return; var hx = B.hoopX(o.c, o.t), n = o.shots.length; m.hoop.position.x = hx; m.sw += dt;
		var a = m.sw < 0.7 ? Math.sin(m.sw * 13) * Math.exp(-m.sw * 5) : 0; m.net.scale.set(1 + a * 0.18, 1 - a * 0.3, 1 + a * 0.18);
		for (var b = 0; b < B.BALLS; b++) {
			var ms = m.balls[b], k = n - 1 - (((n - 1 - b) % B.BALLS) + B.BALLS) % B.BALLS, u = k >= 0 && k < n ? o.t - o.shots[k].t / 100 : 9, px = ms.position.x, pz = ms.position.z;
			if (u >= 0 && u < B.RETURN / 100) { var p = o.sims[k].path, f = u * 240, j = Math.min(p.length / 3 - 2, Math.floor(f)); f -= j; j *= 3; ms.position.set(p[j] + (p[j + 3] - p[j]) * f, p[j + 1] + (p[j + 4] - p[j + 1]) * f, -(p[j + 2] + (p[j + 5] - p[j + 2]) * f)); if (u < 0.6) ms.rotation.x += dt * 9; else { ms.rotation.x += (ms.position.z - pz) / B.BALL_R; ms.rotation.z -= (ms.position.x - px) / B.BALL_R; } }
			else { var hand = o.live && b === n % B.BALLS, q = 1 - Math.exp(-dt * (hand ? 14 : 9)), s = ((b - n - 1) % 5 + 5) % 5; ms.position.x += ((hand ? 0 : (s - 1.5) * 0.25) - px) * q; ms.position.y += ((hand ? B.REL.y - 0.1 + (o.pull || 0) * -0.08 : 0.895) - ms.position.y) * q; ms.position.z += ((hand ? 0.05 + (o.pull || 0) * 0.06 : -0.1) - pz) * q; }
			ms.material.emissiveIntensity += ((o.fire ? 0.55 : 0) - ms.material.emissiveIntensity) * 0.15;
		}
		m.dot.visible = o.aim !== null && o.aim !== undefined; if (m.dot.visible) { m.dot.position.set(B.clamp(o.aim * 0.005 * 0.826, -0.5, 0.5), B.RIM.y + 0.02, -B.RIM.z); m.dot.quaternion.copy(this.st.cam.quaternion); m.dot.material.color.set(Math.abs(m.dot.position.x - hx) < 0.08 ? "#7dff9a" : "#ffe066"); }
		if (m.man.root.visible) { var sh = n ? o.t - o.shots[n - 1].t / 100 : 9, e = sh < 0.35 ? 1 - sh / 0.35 : 0; m.man.pose({ armL: -1.5 - e * 1.2, armR: -1.5 - e * 1.2, elbowL: -1 + e * 0.9, elbowR: -1 + e * 0.9, crouch: 0.05 * (1 - e), kneeL: 0.2, kneeR: 0.2, legL: -0.1, legR: -0.1 }); }
	};
	View.prototype.swish = function (i) { if (this.list[i]) this.list[i].sw = 0; };
	/* me = which machine the person plays (-1 = both) */
	View.prototype.camera = function (mode, me, snap) {
		var two = this.n === 2, tall = this.st.w / this.st.h < 0.95, x = two ? (me < 0 ? 0 : (me ? GAP : -GAP) * (tall ? 1 : 0.35)) : 0, mx = two ? (me === 1 ? GAP : me === 0 ? -GAP : 0) : 0, wide = mode === "wide"; this.list.forEach(function (m, i) { m.man.root.visible = wide || (two && me >= 0 && i !== me && !tall); });
		if (wide) this.st.view([2.3, 2.1, 4.1], [0, 1.55, -0.9], 50, snap); else if (mode === "side") this.st.view([mx + 2.7, 2.2, 0.3], [mx, 1.8, -1.15], 48, snap); else if (mode === "hoop") this.st.view([mx + 0.42, 2.92, -1.05], [mx, 1.9, -2.05], 62, snap);
		else if (two && !(tall && me >= 0)) this.st.view([x * 0.6, 1.8, 2.45], [x * 0.75, 1.93, -1.9], tall ? 58 : 48, snap); else this.st.view([x, 1.74, 1.75], [x, tall ? 1.8 : 1.94, -1.9], tall ? 41 : 52, snap);
	};
	window.BK3D = { create: create };
})();
