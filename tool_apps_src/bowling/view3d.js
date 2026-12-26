/* MES Bowling: the 3D alley (window.BW3D; three.js through main_js/sport3d.js). Only drawing; bodies come from pins.js.
   three x = right, y = up, z = -d (d = metres from the foul line; the player stands at +z). */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T = null, S3 = null, B = null, L = null, HEAD = 18.288;
	var BALLS = ["#c4232b", "#1f6fd6", "#1f9d55", "#8b3fd1", "#e8590c", "#0b7f8c"];
	var ROOMS = {
		classic: { name: "Classic", bg: "#1b130d", fog: [26, 60], hemi: ["#fff3df", "#6b4a2c", 0.95], sun: ["#ffe9c4", 1.25], wood: ["#d8a765", "#c9924e", "#e2b87c"], deck: "#e3bd86", wall: "#6d4427", carpet: ["#5b2430", "#7a3340", "#d9a441"], mask: ["#7c1f27", "#f4d58a"], neon: null, ceil: "#d9cbb4" },
		cosmic: { name: "Cosmic", bg: "#070414", fog: [26, 64], hemi: ["#8f86ff", "#2a0f4d", 0.75], sun: ["#cfd2ff", 0.65], wood: ["#4c3d86", "#40347a", "#584794"], deck: "#6a58ab", wall: "#160c33", carpet: ["#100726", "#26e0ff", "#ff3fb4"], mask: ["#12062e", "#ff4fc3"], neon: ["#ff3fb4", "#22e0ff"], ceil: "#0c0620" },
		retro: { name: "Retro 60s", bg: "#123236", fog: [26, 62], hemi: ["#f3fff9", "#4c7a74", 1.05], sun: ["#fff6de", 1.15], wood: ["#e0b174", "#d39c59", "#ebc490"], deck: "#ecca97", wall: "#1f8a86", carpet: ["#1c5d63", "#f08a24", "#f6e7c1"], mask: ["#f08a24", "#fff4d6"], neon: ["#7be3d6", "#ffd166"], ceil: "#f1e6cc" }
	};
	function create(el, o) { S3 = window.MESSport3D; B = window.MESBowl; L = B.LANE; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function std(c, r, o) { var p = { color: c, roughness: r === undefined ? 0.8 : r }; for (var k in o || {}) p[k] = o[k]; return new T.MeshStandardMaterial(p); }
	function View(el, o) {
		var self = this; this.o = o; this.info = null; this.pins = {}; this.q = null; this.drop = 0;
		this.st = S3.stage(el, { bg: "#1b130d", fog: [26, 60], fov: 32, ease: 4, canOrbit: o.canOrbit, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.update(dt, now); } });
		var sc = this.st.scene; this.hemi = new T.HemisphereLight("#fff", "#888", 1); sc.add(this.hemi);
		var s = this.sun = new T.DirectionalLight("#fff", 1.2); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.015; var c = s.shadow.camera; c.left = -2.4; c.right = 2.4; c.top = 3.4; c.bottom = -3.4; c.near = 0.5; c.far = 16; sc.add(s); sc.add(s.target);
		this.spot = new T.SpotLight("#ffffff", 34, 9, 0.62, 0.6, 1.6); this.spot.position.set(0, 2.7, -(HEAD - 2.6)); this.spot.target.position.set(0, 0, -(HEAD + 0.5)); sc.add(this.spot); sc.add(this.spot.target);
		this.mirror = new T.Group(); this.mirror.scale.y = -1; sc.add(this.mirror);
		this.setRoom(o.room); this.ballMesh();
	}
	View.prototype.setType = function (t) {
		var self = this; this.t = t; Object.keys(this.pins).forEach(function (k) { self.st.scene.remove(self.pins[k][0]); self.mirror.remove(self.pins[k][1]); }); this.pins = {};
		var prof = window.MESBowlPins.outline(t), fine = new T.CatmullRomCurve3(prof.map(function (p) { return new T.Vector3(p[1], p[0], 0); }), false, "centripetal").getPoints(60).map(function (p) { return new T.Vector2(Math.max(0, p.x), p.y); });
		if (this.pg) this.pg.dispose(); this.pg = new T.LatheGeometry(fine, 28);
		var h = B.TYPES[t].pin.h, bands = t === "candle" ? [[0.36, 0.4], [0.6, 0.64]] : t === "five" ? [[0.3, 0.47]] : [[0.635, 0.66], [0.69, 0.715]];
		var tex = S3.canvasTex(8, 256, function (c) { c.fillStyle = "#fbfaf4"; c.fillRect(0, 0, 8, 256); c.fillStyle = t === "five" ? "#1d1d1f" : "#c9202b"; bands.forEach(function (b) { c.fillRect(0, 256 * (1 - b[1]), 8, 256 * (b[1] - b[0])); }); });
		var pos = this.pg.attributes.position, uv = this.pg.attributes.uv; for (var i = 0; i < pos.count; i++) uv.setXY(i, 0.5, pos.getY(i) / h);
		if (this.pm) this.pm.dispose(); this.pm = new T.MeshStandardMaterial({ map: tex, roughness: 0.22, metalness: 0 }); this.glowPins(); this.ballMesh(); this.sides();
	};
	View.prototype.glowPins = function () { if (!this.pm) return; var g = this.roomId === "cosmic"; this.pm.emissive = new T.Color(g ? "#5a7dff" : "#000000"); this.pm.emissiveIntensity = g ? 0.5 : 0; this.pm.needsUpdate = true; };
	/* pins standing on the neighbour lanes */
	View.prototype.sides = function () {
		if (this.near) this.st.scene.remove(this.near); var A = B.TYPES[this.t].at, m = this.near = new T.InstancedMesh(this.pg, this.pm, A.length * 4), M = new T.Matrix4(), n = 0;
		[-2, -1, 1, 2].forEach(function (k) { A.forEach(function (q) { M.makeTranslation(k * PITCH + q[0], 0, -(HEAD + q[1])); m.setMatrixAt(n++, M); }); }); m.frustumCulled = false; this.st.scene.add(m);
	};
	var PITCH = 1.92;
	View.prototype.ballMesh = function (col) {
		col = col || this.bcol || BALLS[0]; if (this.ball && this.bcol === col && this.bt === this.t) return; this.bcol = col; this.bt = this.t;
		var r = this.t ? B.TYPES[this.t].ball.r : 0.1085, self = this, tex = S3.canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = col; c.fillRect(0, 0, w, h); for (var i = 0; i < 46; i++) { c.strokeStyle = i % 3 ? "rgba(255,255,255,.18)" : "rgba(0,0,0,.28)"; c.lineWidth = 3 + (i * 7) % 15; c.beginPath(); var x = (i * 97) % w, y = (i * 53) % h; c.moveTo(x, y); c.bezierCurveTo(x + 70, y - 60, x + 120, y + 70, x + 210, y + (i % 2 ? 30 : -30)); c.stroke(); }
			if (r > 0.09) { c.fillStyle = "#0a0a0c"; [[250, 96], [274, 96], [262, 128]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], 6.5, 7.5, 0, 0, 7); c.fill(); }); }
		});
		[this.st.scene, this.mirror].forEach(function (g, i) { var k = i ? "ballM" : "ball"; if (self[k]) g.remove(self[k]); var m = self[k] = new T.Mesh(new T.SphereGeometry(r, 40, 28), new T.MeshStandardMaterial({ map: tex, roughness: 0.12, metalness: 0.05 })); m.castShadow = !i; g.add(m); });
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.classic, sc = this.st.scene, g = new T.Group(), i, k; if (!ROOMS[id]) id = "classic";
		if (this.room) { sc.remove(this.room); this.room.traverse(function (m) { if (m.geometry) m.geometry.dispose(); }); } this.room = g; this.roomId = id; sc.add(g); this.glowPins();
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.color.set(R.hemi[0]); this.hemi.groundColor.set(R.hemi[1]); this.hemi.intensity = R.hemi[2]; this.sun.color.set(R.sun[0]); this.sun.intensity = R.sun[1];
		var len = HEAD + L.deck, W = L.half * 2;
		function box(w, h, d, m, x, y, z, sh) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), typeof m === "string" ? std(m) : m); b.position.set(x, y, z); b.receiveShadow = true; b.castShadow = !!sh; g.add(b); return b; }
		function plane(w, h, m, x, y, z, rx) { var p = new T.Mesh(new T.PlaneGeometry(w, h), m); p.position.set(x, y, z); if (rx !== undefined) p.rotation.x = rx; p.receiveShadow = true; g.add(p); return p; }
		function wood(rep) { var t = S3.canvasTex(1024, 1024, function (c, w, h) { var n = 39, bw = w / n; for (var i = 0; i < n; i++) { c.fillStyle = R.wood[(i * 7 + (i >> 1)) % 3]; c.fillRect(i * bw, 0, bw + 1, h); c.globalAlpha = 0.16; for (var q = 0; q < 9; q++) { c.strokeStyle = q % 2 ? "#5b3411" : "#fff4dc"; c.lineWidth = 0.8; c.beginPath(); var x = i * bw + (q * 13 + i * 5) % bw; c.moveTo(x, 0); c.bezierCurveTo(x + 2, h * 0.3, x - 2, h * 0.7, x, h); c.stroke(); } c.globalAlpha = 0.45; c.fillStyle = "rgba(40,20,5,.55)"; c.fillRect(i * bw, 0, 1.2, h); c.globalAlpha = 1; } }); t.wrapT = T.RepeatWrapping; t.repeat.set(1, rep); t.anisotropy = 8; return t; }
		var wt = wood(6), lane = new T.MeshStandardMaterial({ map: wt, roughness: 0.16, metalness: 0.02, transparent: true, opacity: 0.84 }), other = new T.MeshStandardMaterial({ map: wt, roughness: 0.25 });
		var ln = plane(W, len, lane, 0, 0, -len / 2, -Math.PI / 2); ln.renderOrder = 1; plane(W, len, new T.MeshBasicMaterial({ color: R.wood[1] }), 0, -0.75, -len / 2, -Math.PI / 2);
		var gm = std(id === "cosmic" ? "#1a1236" : "#2b2e35", 0.45, { metalness: 0.3 }), dv = std(id === "cosmic" ? "#1c1040" : id === "retro" ? "#e9dcc0" : "#4d2f1a", 0.6);
		for (k = -2; k <= 2; k++) {
			var x0 = k * PITCH; if (k) plane(W, len, other, x0, 0, -len / 2, -Math.PI / 2);
			[-1, 1].forEach(function (s) { box(L.gutter, 0.02, len, gm, x0 + s * (L.half + L.gutter / 2), -0.1, -len / 2); box(0.012, 0.1, len, gm, x0 + s * (L.half + 0.006), -0.052, -len / 2); });
		}
		for (k = -3; k <= 2; k++) { box(PITCH - W - 2 * L.gutter, 0.16, len, dv, (k + 0.5) * PITCH, -0.02, -len / 2); box(PITCH - W - 2 * L.gutter, 1.1, 1.7, dv, (k + 0.5) * PITCH, 0.5, -(HEAD + 0.75)); if (R.neon) { var nb = box(0.03, 0.03, len, new T.MeshBasicMaterial({ color: R.neon[k & 1] }), (k + 0.5) * PITCH, 0.075, -len / 2); nb.castShadow = false; } }
		// marks on the lane: foul line, dots, arrows
		function dec(geo, col, x, d, op) { var m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op || 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.001, -d); m.renderOrder = 2; g.add(m); }
		var bd = W / 39, ink = id === "cosmic" ? "#7df3ff" : "#3a1d08"; dec(new T.PlaneGeometry(PITCH * 5, 0.03), id === "cosmic" ? "#ff4fc3" : "#111111", 0, 0.0, 1);
		var ar = new T.Shape(); ar.moveTo(-0.017, 0); ar.lineTo(0.017, 0); ar.lineTo(0, 0.15); for (i = -3; i <= 3; i++) dec(new T.ShapeGeometry(ar), ink, i * 5 * bd, 4.75 - Math.abs(i) * 0.3); [-14, -11, -8, -5, -3, 3, 5, 8, 11, 14].forEach(function (b) { dec(new T.CircleGeometry(0.011, 14), ink, b * bd, 2.1); });
		// approach and floor
		var ap = new T.MeshStandardMaterial({ map: wood(1.4), roughness: 0.35 }); ap.map.repeat.set(5, 1.4); ap.map.wrapS = T.RepeatWrapping; plane(PITCH * 5, 4.8, ap, 0, -0.001, 2.4, -Math.PI / 2); for (i = -3; i <= 3; i++) dec(new T.CircleGeometry(0.013, 14), "#2b1505", i * 5 * bd, -0.15), dec(new T.CircleGeometry(0.013, 14), "#2b1505", i * 5 * bd, -3.6);
		var ct = S3.canvasTex(512, 512, function (c, w, h) { c.fillStyle = R.carpet[0]; c.fillRect(0, 0, w, h); for (var i = 0; i < 90; i++) { c.strokeStyle = c.fillStyle = R.carpet[1 + i % 2]; c.lineWidth = 5; var x = (i * 137) % w, y = (i * 211) % h; c.beginPath(); if (i % 3 === 0) { c.arc(x, y, 9 + i % 13, 0, 7); c.stroke(); } else if (i % 3 === 1) { c.moveTo(x, y); c.quadraticCurveTo(x + 25, y - 25, x + 45, y + 8); c.stroke(); } else { c.moveTo(x, y - 9); c.lineTo(x + 9, y + 8); c.lineTo(x - 9, y + 8); c.fill(); } } }); ct.wrapS = ct.wrapT = T.RepeatWrapping; ct.repeat.set(8, 5);
		plane(24, 12, new T.MeshStandardMaterial({ map: ct, roughness: 1, emissive: id === "cosmic" ? "#ffffff" : "#000000", emissiveMap: id === "cosmic" ? ct : null, emissiveIntensity: id === "cosmic" ? 0.4 : 0 }), 0, -0.02, 10.6, -Math.PI / 2);
		// walls, ceiling, lamps
		[-1, 1].forEach(function (s) { var x = s * PITCH * 2.55; box(0.2, 3.6, 34, R.wall, x, 1.7, -3); for (i = 0; i < 7; i++) { if (R.neon) box(0.05, 0.05, 2.3, new T.MeshBasicMaterial({ color: R.neon[i & 1] }), x - s * 0.13, 1.15 + (i & 1) * 0.5, 4 - i * 3.5); else { box(0.06, 1.2, 2.4, "#8a5a35", x - s * 0.12, 1.4, 4 - i * 3.5); } } });
		var ceil = plane(PITCH * 5.2, 34, std(R.ceil, 0.95), 0, 3.5, -3, Math.PI / 2); ceil.receiveShadow = false; for (i = 0; i < 6; i++) for (k = -1; k <= 1; k++) box(id === "cosmic" ? 0.1 : 1.1, 0.05, id === "cosmic" ? 2.6 : 0.3, new T.MeshBasicMaterial({ color: id === "cosmic" ? R.neon[(i + k + 2) & 1] : "#fff7e2" }), k * PITCH * 1.4, 3.45, 2 - i * 3.6);
		// pit and masking unit
		box(PITCH * 5, 1.7, 0.1, "#0b0b0e", 0, 0.5, -(HEAD + 1.95)); box(PITCH * 5, 0.05, 1.3, "#141417", 0, -0.32, -(HEAD + 1.4));
		var mk = S3.canvasTex(2048, 384, function (c, w, h) {
			var gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, R.mask[0]); gr.addColorStop(1, id === "cosmic" ? "#2a0b5e" : R.mask[0]); c.fillStyle = gr; c.fillRect(0, 0, w, h);
			for (var i = 0; i < 9; i++) { c.globalAlpha = 0.2; c.fillStyle = R.mask[1]; c.beginPath(); var cx = w / 2, cy = h * 1.4, a = Math.PI + i * Math.PI / 9; c.moveTo(cx, cy); c.arc(cx, cy, w, a, a + Math.PI / 18); c.fill(); } c.globalAlpha = 1;
			for (i = 0; i < 40; i++) { c.fillStyle = R.mask[1]; c.globalAlpha = 0.65; c.beginPath(); c.arc((i * 389) % w, (i * 151) % h, 2 + i % 4, 0, 7); c.fill(); } c.globalAlpha = 1; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = R.mask[1]; c.font = "italic 800 104px Georgia, serif"; c.fillText("MES Bowl", 440, h / 2 + 6, 420); c.fillText("MES Bowl", w - 440, h / 2 + 6, 420);
		});
		plane(PITCH * 5, 1.75, new T.MeshBasicMaterial({ map: mk }), 0, 1.56, -(HEAD - 0.62)); box(PITCH * 5, 0.06, 0.08, id === "cosmic" ? new T.MeshBasicMaterial({ color: "#22e0ff" }) : "#d9d9de", 0, 0.68, -(HEAD - 0.6));
		this.board = plane(3.3, 1.35, new T.MeshBasicMaterial({ color: "#ffffff" }), 0, 1.58, -(HEAD - 0.66)); this.boardKey = "";
		// ball return with balls
		var rx = PITCH / 2; box(0.42, 0.42, 1.7, dv, rx, 0.2, 1.7, true); box(0.36, 0.05, 1.5, "#202228", rx, 0.43, 1.7); [0, 1, 2, 3].forEach(function (i) { var b = new T.Mesh(new T.SphereGeometry(0.108, 26, 18), std(BALLS[(i + 1) % 6], 0.15)); b.position.set(rx + (i % 2 ? 0.07 : -0.07), 0.55, 1.15 + i * 0.27); b.castShadow = true; g.add(b); });
		// bumpers and the sweep bar
		this.bump = new T.Group(); g.add(this.bump); var self = this; [-1, 1].forEach(function (s) { var b = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, HEAD - 0.6, 14), std(id === "cosmic" ? "#22e0ff" : "#3a8fe0", 0.5)); b.rotation.x = Math.PI / 2; b.position.set(s * (L.half + 0.05), 0.06, -(HEAD - 0.6) / 2); self.bump.add(b); }); this.bump.visible = !!this.bumpOn;
		this.bar = new T.Group(); g.add(this.bar); var bm = std("#d8dbe0", 0.35, { metalness: 0.5 }), br = new T.Mesh(new T.BoxGeometry(W + 0.3, 0.2, 0.05), bm); br.position.y = 0.14; br.castShadow = true; this.bar.add(br); [-1, 1].forEach(function (s) { var a = new T.Mesh(new T.BoxGeometry(0.04, 0.6, 0.04), bm); a.position.set(s * (L.half + 0.14), 0.4, 0); self.bar.add(a); }); this.bar.visible = false;
		this.st.kick();
	};
	View.prototype.setBumpers = function (on) { this.bumpOn = on; this.bump.visible = on; };
	View.prototype.scoreboard = function (b) {
		if (!b || this.boardKey === b.key) return; this.boardKey = b.key; var m = this.board.material; if (m.map) m.map.dispose(); m.map = S3.canvasTex(1024, 418, function (c, w, h) {
			c.fillStyle = "#050a14"; c.fillRect(0, 0, w, h); c.strokeStyle = "#3d5b86"; c.lineWidth = 10; c.strokeRect(5, 5, w - 10, h - 10); c.textBaseline = "middle"; c.textAlign = "center";
			if (b.big) { c.fillStyle = "#ffd43b"; c.font = "800 150px system-ui"; c.fillText(b.big, w / 2, h / 2 - 26, w - 80); if (b.sub) { c.fillStyle = "#cfe0f7"; c.font = "600 54px system-ui"; c.fillText(b.sub, w / 2, h - 70, w - 80); } return; }
			var n = Math.max(2, b.rows.length), rh = Math.min(130, (h - 96) / n); b.rows.forEach(function (r, i) { var y = 30 + rh * (i + 0.5); c.fillStyle = r[2] ? "#fff" : "#9fb3cd"; if (r[2]) { c.fillStyle = "rgba(60,120,220,.35)"; c.fillRect(20, y - rh / 2 + 4, w - 40, rh - 8); c.fillStyle = "#fff"; } c.textAlign = "left"; c.font = "700 " + Math.round(rh * 0.5) + "px system-ui"; c.fillText(r[0], 50, y, w - 330); c.textAlign = "right"; c.font = "800 " + Math.round(rh * 0.7) + "px system-ui"; c.fillText(r[1], w - 50, y); });
			c.textAlign = "center"; c.fillStyle = "#8fc1ff"; c.font = "600 44px system-ui"; c.fillText(b.foot, w / 2, h - 42);
		}); m.needsUpdate = true;
	};
	function ribbon(old, pts, w, mat) {
		var pos = [], idx = []; for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = -(b[1] - a[1]), l = Math.hypot(dx, dz) || 1, k = w * (0.55 + pts[i][1] / 26); pos.push(pts[i][0] - dz / l * k, 0, -pts[i][1] + dx / l * k, pts[i][0] + dz / l * k, 0, -pts[i][1] - dx / l * k); if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1); }
		var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); if (old) { old.geometry.dispose(); old.geometry = g; return old; } var m = new T.Mesh(g, mat); m.position.y = 0.002; m.renderOrder = 4; m.frustumCulled = false; return m;
	}
	/* {deck, ball: {x, y, z, q: [x,y,z,w]}, color, path, trail, ph, cam, d (ball distance), bar: 0..1 | null, drop: 0..1 (the new rack comes down), board} */
	View.prototype.show = function (I) { this.info = I; };
	View.prototype.update = function (dt, now) {
		var I = this.info, self = this, sc = this.st.scene; if (!I || !I.deck || !this.pg) return; if (I.color) this.ballMesh(I.color);
		I.deck.pins.forEach(function (p) {
			var m = self.pins[p.i]; if (!m) { m = self.pins[p.i] = [new T.Mesh(self.pg, self.pm), new T.Mesh(self.pg, self.pm)]; m[0].castShadow = true; sc.add(m[0]); self.mirror.add(m[1]); }
			m[0].visible = m[1].visible = !!p.b; if (!p.b) return; var c = p.b.translation(), q = p.b.rotation(), y = c.y + (I.drop ? (1 - Math.pow(1 - I.drop, 2)) * 0.75 : 0); m[0].position.set(c.x, y, c.z); m[1].position.set(c.x, y, c.z); m[0].quaternion.set(q.x, q.y, q.z, q.w); m[1].quaternion.copy(m[0].quaternion); m[1].visible = y > -0.02 && -c.z < HEAD + L.deck;
		});
		var b = I.ball; this.ball.visible = this.ballM.visible = !!b; if (b) { [this.ball, this.ballM].forEach(function (m) { m.position.set(b.x, b.y, b.z); m.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]); }); this.ballM.visible = b.z < 0.1 && b.y > 0; }
		function rib(k, pts, w, col, op) { var r = self[k]; if (!pts || pts.length < 2) { if (r) r.visible = false; return; } var key = pts.length + "|" + pts[pts.length - 1].join() + pts[pts.length >> 1].join(); if (!r || r.key !== key) { r = ribbon(r, pts, w, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 })); r.key = key; if (!self[k]) { sc.add(r); self[k] = r; } } r.visible = true; }
		rib("rg", I.path, 0.03, "#12b886", 0.75); rib("rt", I.trail, 0.022, "#ffd43b", 0.7);
		this.bar.visible = I.bar !== null && I.bar !== undefined; if (this.bar.visible) { var k = I.bar, z = k < 0.15 ? HEAD - 0.5 : HEAD - 0.5 + (Math.sin(clamp((k - 0.15) / 0.85, 0, 1) * Math.PI)) * 1.5; this.bar.position.set(0, k < 0.15 ? 0.9 * (1 - k / 0.15) : k > 0.9 ? 0.9 * (k - 0.9) / 0.1 : 0, -z); }
		if (I.board) this.scoreboard(I.board);
		var fz = b && b.z > -HEAD + 1 && I.ph === "roll" ? b.z : I.ph === "aim" || I.ph === "swing" ? 0 : -(HEAD + 0.2); this.sun.position.set(-1.6, 5, fz + 2.4); this.sun.target.position.set(0, 0, fz - 0.4); this.camera(I, b);
	};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	View.prototype.camera = function (I, b) {
		var v = this.st, c = I.cam, x = b ? b.x : 0, z = b ? b.z : 0, tall = v.w < v.h;
		if (c === "auto") c = I.ph === "aim" || I.ph === "swing" ? "aim" : I.ph === "roll" && z > -(HEAD - 5.5) ? "follow" : "pins";
		if (c === "aim") return v.view([x * 0.55, 1.5, 4.5], [x * 0.15, 0.1, -9], tall ? 27 : 31);
		if (c === "player") return v.view([x * 0.5, 1.62, 3.6], [0, 0.3, -12], 30);
		if (c === "follow") return v.view([x * 0.7, 0.95, z + 2.7], [x * 0.6, -0.05, Math.max(z - 5, -HEAD - 0.3)], 42);
		if (c === "ball") return v.view([x, 0.42, z + 0.75], [x * 0.7, 0.2, z - 5], 58);
		if (c === "pins") return v.view([0.42, 0.98, -(HEAD - 2.75)], [0, 0.06, -(HEAD + 0.35)], tall ? 27 : 33);
		if (c === "top") return v.view([0, I.ph === "aim" || I.ph === "swing" || (I.ph === "roll" && z > -14) ? 3.2 : 2.9, I.ph === "roll" && z > -14 ? z + 0.4 : -(HEAD - 0.5)], [0, 0, I.ph === "roll" && z > -14 ? z - 1.2 : -(HEAD + 0.42)], 44);
		if (c === "side") return v.view([-2.3, 0.75, -(HEAD - 1.9)], [0.1, 0.12, -(HEAD + 0.4)], 34);
	};
	window.BW3D = { create: create, ROOMS: ROOMS, BALLS: BALLS };
})();
