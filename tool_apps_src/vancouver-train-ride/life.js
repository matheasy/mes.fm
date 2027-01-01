/* TrainLife: what moves around the line in MES Vancouver Train Ride: cars and trucks on the mapped roads, people on the pavements, and (when switched on) hover cars.
   Everything is instanced and only lives near the eye. Paths and lanes: lib.js (R.roadNet, R.travel, R.hoverLane).
   var L = TrainLife(T, K, R, W, {world, clip, top}); L.road(Q, L, w, bridge) for every road; L.ready(); L.update(dt, eye, s, {cars, folk, hover, show}) */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	window.TrainLife = function (T, K, R, W, o) {
		var M = K.M, roads = [], net = null, up = new T.Vector3(0, 1, 0), m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(0, 0, 0, "YXZ"), p3 = new T.Vector3(), s3 = new T.Vector3(), rnd = Math.random, lanes = null, A = {};
		/* the colour of the paint is picked in the shader from the number of the car */
		var PAINT = "float h=fract(sin(float(gl_InstanceID)*12.9+1.7)*4375.5);vec3 k=h<.26?vec3(.8):h<.42?vec3(.08,.09,.1):h<.56?vec3(.35,.37,.4):h<.72?vec3(.50,.05,.04):h<.87?vec3(.06,.16,.42):h<.94?vec3(.62,.36,.05):vec3(.16,.34,.22);";
		function inst(geo, mat, n) { var m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage); o.world.add(m); return m; }
		function paintMat(hover) {
			return K.mat({ side: T.DoubleSide,
				vs: "attribute vec4 tint;varying vec3 vW,vN,vC,vG;varying vec2 vU;void main(){vec4 w=instanceMatrix*vec4(position,1.);" + PAINT + (hover ? "w.y+=sin(uTime*1.7+h*40.)*.16;float g=fract(h*17.);vG=g<.4?vec3(.15,.95,1.):g<.7?vec3(.95,.3,1.):vec3(.35,1.,.55);" : "vG=tint.rgb;") + "vC=tint.r>.95&&tint.b>.95?k:tint.rgb;vU=uv;vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
				fs: "varying vec3 vW,vN,vC,vG;varying vec2 vU;void main(){vec3 n=normalize(vN);vec3 v=normalize(vW-uEye);if(dot(n,v)>0.)n=-n;vec3 c=lit(vC,n,cloudShade(vW.xz))+skyBase(reflect(v,n))*" + (hover ? ".16" : ".08") + ";" + (hover ? "if(vU.y>3.)c=vG*(.85+.9*uNight);else c+=vC*vU.y*(.5+uNight);" : "c+=vC*vU.y*uNight*1.6;") + "gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" });
		}
		function box(b, w, h, d, x, y, z, c, glow, sway) { b.add(new T.BoxGeometry(w, h, d), { m: M(x, y, z, 1), color: c, glow: glow || 0, sway: sway || 0 }); }
		function lamps(b, z0, z1, y) { [-0.6, 0.6].forEach(function (x) { box(b, 0.35, 0.18, 0.06, x, y, z1, "#fff6df", 1.6); box(b, 0.35, 0.14, 0.06, x, y + 0.05, z0, "#a81414", 0.25); }); }
		function wheels(b, w, zs, r) { zs.forEach(function (z) { b.add(new T.CylinderGeometry(r, r, w, 8), { m: M(0, r, z, 1, 1, 1, 0, 0, Math.PI / 2), color: "#15171a" }); }); }
		function carGeo() { var b = new K.Bag(); box(b, 1.8, 0.62, 4.4, 0, 0.68, 0, "#ffffff"); b.add(new T.CylinderGeometry(0.86, 1.28, 0.6, 4, 1), { flat: true, m: M(0, 1.27, -0.2, 1, 1, 1.5).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: "#1f272e" }); box(b, 1.15, 0.05, 1.7, 0, 1.58, -0.2, "#ffffff"); wheels(b, 1.84, [-1.35, 1.35], 0.33); lamps(b, -2.21, 2.21, 0.7); return b.done(); }
		function truckGeo() { var b = new K.Bag(); box(b, 2.3, 2.5, 5.4, 0, 2.05, -1.1, "#e6e4dc"); box(b, 2.32, 0.35, 5.42, 0, 1.0, -1.1, "#ffffff"); box(b, 2.1, 1.5, 1.7, 0, 1.45, 2.55, "#ffffff"); box(b, 1.95, 0.7, 0.05, 0, 1.75, 3.41, "#1f272e"); box(b, 2.14, 0.55, 0.9, 0, 1.8, 2.75, "#1f272e"); wheels(b, 2.2, [-2.6, 2.4], 0.46); lamps(b, -3.82, 3.43, 0.95); return b.done(); }
		function folkGeo() {      // sway: the legs and arms that swing, one to each side
			var b = new K.Bag(), g = new T.CylinderGeometry(0.075, 0.065, 0.84, 5, 1); [-1, 1].forEach(function (x) { b.add(g, { m: M(x * 0.09, 0.42, 0, 1), color: "#2a3340", sway: x }); b.add(new T.CylinderGeometry(0.05, 0.045, 0.6, 4, 1), { m: M(x * 0.25, 1.14, 0, 1), color: "#ffffff", sway: -x * 0.9 }); });
			b.add(new T.CylinderGeometry(0.2, 0.17, 0.62, 7), { m: M(0, 1.14, 0, 1, 1, 0.7), color: "#ffffff" }); b.add(new T.SphereGeometry(0.125, 7, 6), { m: M(0, 1.6, 0, 1, 1.12, 1), color: "#b98a68" }); b.add(new T.SphereGeometry(0.135, 7, 5), { m: M(0, 1.65, -0.025, 1), color: "#35271e" }); return b.done();
		}
		function folkMat() {
			return K.mat({ side: T.DoubleSide, vs: "attribute vec4 tint;varying vec3 vW,vN,vC;void main(){float id=float(gl_InstanceID);float h=fract(sin(id*7.13+.6)*915.3),g=fract(h*31.7);vec3 k=h<.15?vec3(.42,.05,.05):h<.3?vec3(.05,.13,.33):h<.42?vec3(.62,.58,.5):h<.55?vec3(.04,.045,.055):h<.68?vec3(.6,.33,.05):h<.8?vec3(.15,.07,.24):h<.9?vec3(.06,.25,.23):vec3(.12,.19,.09);vec3 q=position;float ph=sin(uTime*(6.2+g)+id*1.7);float y=q.y<.85?.85-q.y:max(0.,1.44-q.y);q.z+=ph*tint.a*y*.62;q.y+=abs(ph)*.03;vC=tint.r>.98?k:q.y<.9?tint.rgb*(.6+1.6*g):tint.rgb*(.55+.75*g);vec4 w=instanceMatrix*vec4(q,1.);vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW,vN,vC;void main(){vec3 n=normalize(vN);vec3 c=lit(vC,n,cloudShade(vW.xz))+vC*uNight*.3;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" });
		}
		/* our own hover car: a smooth hull, a glass roof, four glowing pods and a light strip at the back */
		function hoverGeo() {
			var b = new K.Bag(), G = 4; b.add(new T.SphereGeometry(1, 14, 8), { m: M(0, 0.95, 0, 1.05, 0.48, 2.6), color: "#ffffff" }); b.add(new T.SphereGeometry(1, 10, 6), { m: M(0, 1.3, -0.1, 0.72, 0.42, 1.25), color: "#16212b" });
			[[-1, -1.45], [1, -1.45], [-1, 1.35], [1, 1.35]].forEach(function (p) { b.add(new T.CylinderGeometry(0.5, 0.42, 0.24, 12), { m: M(p[0] * 1.08, 0.72, p[1], 1), color: "#39424b" }); b.add(new T.CylinderGeometry(0.36, 0.44, 0.08, 12), { m: M(p[0] * 1.08, 0.57, p[1], 1), color: "#9ff3ff", glow: G }); }); b.add(new T.SphereGeometry(1, 10, 5), { m: M(0, 0.58, 0, 0.5, 0.06, 1.8), color: "#9ff3ff", glow: G });
			box(b, 1.1, 0.09, 0.08, 0, 1.0, -2.42, "#ff4030", 2); [-0.45, 0.45].forEach(function (x) { box(b, 0.34, 0.1, 0.1, x, 0.95, 2.36, "#fff6df", 2); }); [-0.72, 0.72].forEach(function (x) { box(b, 0.06, 0.55, 0.7, x, 1.5, -1.95, "#ffffff"); }); box(b, 1.5, 0.06, 0.6, 0, 1.78, -2.0, "#ffffff"); return b.done();
		}
		A.road = function (Q, L, w, br) { roads.push({ Q: Q, L: L, w: w, br: br, lane: { "1": [], "-1": [] } }); };
		A.ready = function () {
			net = R.roadNet(roads); var mt = paintMat(false); A.car = inst(carGeo(), mt, 360); A.truck = inst(truckGeo(), mt, 48); A.folk = inst(folkGeo(), folkMat(), 360); A.hov = inst(hoverGeo(), paintMat(true), 200); A.car.userData.l = []; A.folk.userData.l = []; A.hov.userData.l = [];
			[A.car, A.truck, A.folk, A.hov].forEach(function (m) { if (o.clip) o.clip(m.material); });
		};
		A.far = 430; A.walk = 170;      // metres round the middle of things: how far cars and people are alive
		var near = [], nearF = [], nearT = 0;
		function list(x, z) { near = []; nearF = []; roads.forEach(function (r) { var d = 1e9; for (var i = 0; i < r.Q.length; i += 3) d = Math.min(d, Math.hypot(r.Q[i][0] - x, r.Q[i][2] - z)); if (d > A.far + 60) return; if (r.w >= 8 && r.L > 40) near.push(r); if (d < A.walk && !r.br && r.w >= 7 && r.L > 25) nearF.push(r); }); }
		function pick(l, q, x, z, far) {      // a new place: not right in front of the eye, unless everything is new
			var best = null, want = 2 + Math.floor(rnd() * 3); if (!l.length) return false;
			for (var i = 0; i < 10 && want > 0; i++) {      // of a few places the one closest to the line: that is where you look
				q.r = l[Math.floor(rnd() * l.length)]; q.d = rnd() < 0.5 ? 1 : -1; q.s = 1 + rnd() * (q.r.L - 2); R.onRoad(q); var d = Math.hypot(q.x - x, q.z - z); if (d > far || q.born && d < 110 && i < 8) continue; want--; var c = W.dist(q.x, q.z) * (0.6 + 0.8 * rnd()); if (!best || c < best.c) best = { c: c, r: q.r, d: q.d, s: q.s };
			} if (!best) { q.r = null; return false; } q.r = best.r; q.d = best.d; q.s = best.s; R.onRoad(q); q.born = true; q.k = 0; q.h = undefined; return true;
		}
		function turn(a, b, f) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }
		function traffic(n, dt, E) {
			var l = A.car.userData.l, c = 0, t = 0, i, q; if (n > l.length) while (l.length < n) l.push({ r: null, big: l.length % 9 === 4, want: 8 + rnd() * 6, v: 8 }); else if (n < l.length) l.length = n;
			near.forEach(function (r) { r.lane[1].length = r.lane[-1].length = 0; }); for (i = 0; i < n; i++) { q = l[i]; if (q.r) q.r.lane[q.d].push(q); }
			for (i = 0; i < n; i++) {
				q = l[i]; if (q.r) { var gap = 99, L = q.r.lane[q.d]; for (var j = 0; j < L.length; j++) { var g = (L[j].s - q.s) * q.d; if (L[j] !== q && g > 0 && g < gap) gap = g; } var want = gap < 9 ? 0 : gap < 30 ? Math.min(q.want, (gap - 9) * 0.6) : q.want; q.v += R.clamp(want - q.v, -5 * dt, 2.5 * dt); if (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.far + 120) q.r = null; }
				if (!q.r && !pick(near, q, E.x, E.z, A.far + 60)) continue; if (q.k < 1) q.k = Math.min(1, q.k + dt * 1.5);
				q.h = q.h === undefined ? q.psi : turn(q.h, q.psi, 1 - Math.exp(-dt * 5)); var off = q.r.w * 0.22; q4.setFromAxisAngle(up, q.h); m4.compose(p3.set(q.x - Math.cos(q.psi) * off, q.y + 0.1, q.z + Math.sin(q.psi) * off), q4, s3.setScalar(Math.max(0.01, q.k))); if (q.big && t < 48) A.truck.setMatrixAt(t++, m4); else if (c < 360) A.car.setMatrixAt(c++, m4);
			}
			A.car.count = c; A.truck.count = t; A.car.instanceMatrix.needsUpdate = A.truck.instanceMatrix.needsUpdate = true;
		}
		function walk(n, dt, E) {
			var l = A.folk.userData.l, c = 0, i, q; n = Math.min(n, 360); if (n < l.length) l.length = n; while (l.length < n) l.push({ r: null, v: 0.95 + rnd() * 0.6, side: rnd() < 0.5 ? -1 : 1 });
			for (i = 0; i < n; i++) { q = l[i]; if (q.r && (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.walk + 50)) q.r = null; if (!q.r && !pick(nearF, q, E.x, E.z, A.walk + 20)) continue; if (q.k < 1) q.k = Math.min(1, q.k + dt * 2); q.h = q.h === undefined ? q.psi : turn(q.h, q.psi, 1 - Math.exp(-dt * 5)); var off = (q.r.w / 2 - 0.5) * q.side; q4.setFromAxisAngle(up, q.h); m4.compose(p3.set(q.x - Math.cos(q.psi) * off, q.y, q.z + Math.sin(q.psi) * off), q4, s3.setScalar(Math.max(0.01, q.k * (0.92 + (i % 7) * 0.025)))); A.folk.setMatrixAt(c++, m4); }
			A.folk.count = c; A.folk.instanceMatrix.needsUpdate = true;
		}
		/* hover cars: two lanes on each side of the line, and some high over the streets */
		function fly(n, dt, E, s) {
			var l = A.hov.userData.l, c = 0, i, q; if (n && !lanes) lanes = [[-1, 5], [-1, 13], [1, 5], [1, 13]].map(function (a) { return R.hoverLane(W, a[0], a[1], o.top); }); if (n < l.length) l.length = n; while (l.length < n) { i = l.length; l.push(i % 5 < 3 ? { lane: i % 4, d: (i % 4) % 2 === (i % 4 < 2 ? 0 : 1) ? 1 : -1, v: 15 + rnd() * 13, s: null, dh: rnd() * 2.5 } : { r: null, v: 13 + rnd() * 9, dh: 15 + rnd() * 16 }); }
			for (i = 0; i < n; i++) {
				q = l[i]; var x, y, z, h; if (q.lane !== undefined) { if (q.s === null || Math.abs(q.s - s) > 820) { q.s = q.s === null ? s + (rnd() - 0.4) * 1500 : s + (q.s < s ? 1 : -1) * (700 + rnd() * 100); q.h = undefined; } q.s += q.v * q.d * dt; if (q.s < 20 || q.s > W.len - 40) { q.s = R.clamp(s + (rnd() - 0.5) * 1200, 30, W.len - 50); q.h = undefined; } var p = lanes[q.lane](q.s), f = lanes[q.lane](q.s + q.d * 9); x = p[0]; y = p[1] + q.dh; z = p[2]; h = Math.atan2(f[0] - x, f[2] - z); }
				else { if (q.r && (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.far + 150)) q.r = null; if (!q.r && !pick(near, q, E.x, E.z, A.far + 100)) continue; x = q.x; z = q.z; q.yy = q.h === undefined || q.yy === undefined ? q.y : q.yy + (q.y - q.yy) * (1 - Math.exp(-dt * 2)); y = q.yy + q.dh; h = q.psi; }
				var was = q.h; q.h = was === undefined ? h : turn(was, h, 1 - Math.exp(-dt * 3)); var lean = was === undefined || !dt ? 0 : R.clamp(-(q.h - was) / dt * 0.5, -0.5, 0.5); q.b = (q.b || 0) + (lean - (q.b || 0)) * (1 - Math.exp(-dt * 4)); e3.set(0, q.h, q.b); q4.setFromEuler(e3); A.hov.setMatrixAt(c++, m4.compose(p3.set(x, y, z), q4, s3.setScalar(1.15)));
			}
			A.hov.count = c; A.hov.instanceMatrix.needsUpdate = true;
		}
		A.update = function (dt, E, s, n) {
			var on = n.show; [A.car, A.truck, A.folk, A.hov].forEach(function (m) { m.visible = on && m.count > 0; }); if (!on) return; nearT -= dt; var c = n.mid || E; if (nearT <= 0) { nearT = 1; list(c.x, c.z); } dt = Math.min(dt, 0.25);
			traffic(Math.min(n.cars, 400), dt, c); walk(n.folk, dt, c); fly(Math.min(n.hover, 200), dt, c, s); [A.car, A.truck, A.folk, A.hov].forEach(function (m) { m.visible = m.count > 0; });
		};
		return A;
	};
})();
