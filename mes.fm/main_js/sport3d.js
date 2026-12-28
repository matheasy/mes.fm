/* MESSport3D: the shared 3D stage of the sports games (curling, bowling, basketball). Only drawing helpers, no rules.
   three.js 0.170.0 from jsDelivr (unpkg fallback), loaded on the first MESSport3D.load().

   MESSport3D.load() -> Promise<THREE>
   var st = MESSport3D.stage(el, {bg, fog: [near, far], fov, canOrbit: fn(e) -> bool, onFrame: fn(dt, now, stage), onFree: fn(moved), canPinch: fn() -> bool})   (after load)
     st.scene, st.cam, st.renderer, st.THREE
     st.view(eye, look, fov, snap)   where the camera should be (three coordinates [x, y, z]); it glides there. A drag / wheel by the
                                     person takes over (st.free) until st.resetView()
     st.zoom(k)                      closer (k < 1) or wider (k > 1); false = already at the limit. While the camera follows the game this is a
                                     lens (st.lens), so it keeps following; after a drag it moves the camera. st.moved() = turned or zoomed,
                                     st.resetView(true) stops a drag but keeps the lens
     Wheel: always in Fill window; in the page with Ctrl / Cmd, or for 5 s after a press on the picture, so the page itself still scrolls
     st.size()                       fit to the element (call on resize)
     st.pick(clientX, clientY, planeY) -> {x, z} | null    point on a level plane;  st.ray(x, y, objects) -> first hit
     st.kick()                       draw soon (starts the loop when the stage is on screen);  st.draw(now) draws one picture now
   MESSport3D.canvasTex(w, h, fn(ctx, w, h)), .person({shirt, pants, skin, hair, num}) -> {root, parts, pose(o)}, .crowd(n, place, colors)
   The loop stops by itself when the page is hidden or the stage is off screen. */
(function () {
	"use strict";
	if (window.MESSport3D) return;
	var THREE = null, loading = null;
	var URLS = ["https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js", "https://unpkg.com/three@0.170.0/build/three.module.min.js"];
	function load() {
		if (THREE) return Promise.resolve(THREE);
		if (loading) return loading;
		var imp = new Function("u", "return import(u)");
		loading = imp(URLS[0]).catch(function () { return imp(URLS[1]); }).then(function (m) {
			var t = document.createElement("canvas");
			if (!(t.getContext("webgl2") || t.getContext("webgl"))) throw new Error("WebGL is switched off in this browser");
			THREE = m; S3.THREE = m; return m;
		}, function (e) { loading = null; throw e; });
		return loading;
	}
	function canvasTex(w, h, draw) {
		var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
		var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
	}
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

	function Stage(el, o) {
		var self = this; o = o || {};
		this.el = el; this.o = o; this.THREE = THREE; this.t0 = performance.now(); this.lastT = 0; this.on = false; this.vis = true;
		var R = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = o.exposure || 1.05;
		R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
		R.domElement.style.cssText = "position:absolute;left:0;top:0;display:block;touch-action:none";
		el.appendChild(R.domElement);
		this.scene = new THREE.Scene();
		if (o.bg) this.scene.background = new THREE.Color(o.bg);
		if (o.fog) this.scene.fog = new THREE.Fog(o.bg, o.fog[0], o.fog[1]);
		this.cam = new THREE.PerspectiveCamera(o.fov || 45, 16 / 9, 0.05, 400);
		this.eye = new THREE.Vector3(0, 2, 6); this.look = new THREE.Vector3(); this.want = { eye: this.eye.clone(), look: this.look.clone(), fov: o.fov || 45 };
		this.free = null; this.lens = this.lensNow = 1; this.armed = 0; this.raycaster = new THREE.Raycaster();
		this.size(); this._bind();
		if (window.IntersectionObserver) new IntersectionObserver(function (es) { self.vis = es[0].isIntersecting; if (self.vis) self.kick(); }).observe(el);
		if (window.ResizeObserver) new ResizeObserver(function () { self.size(); self.kick(); }).observe(el);
		document.addEventListener("visibilitychange", function () { if (!document.hidden) self.kick(); });
	}
	Stage.prototype.size = function () {
		var w = Math.max(50, this.el.clientWidth), h = Math.max(50, this.el.clientHeight);
		if (w === this.w && h === this.h) return false;
		this.w = w; this.h = h;
		this.renderer.setSize(w, h, false);
		this.renderer.domElement.style.width = w + "px"; this.renderer.domElement.style.height = h + "px";
		this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
		return true;
	};
	Stage.prototype.view = function (eye, look, fov, snap) {
		this.want.eye.set(eye[0], eye[1], eye[2]); this.want.look.set(look[0], look[1], look[2]); if (fov) this.want.fov = fov;
		if (snap || !this.placed) { this.eye.copy(this.want.eye); this.look.copy(this.want.look); this.cam.fov = this.want.fov; this.placed = true; }
	};
	Stage.prototype._ensureFree = function () {
		if (this.free) return this.free;
		var d = this.eye.clone().sub(this.look), dist = Math.max(0.5, d.length());
		this.free = { target: this.look.clone(), dist: dist, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(clamp(d.y / dist, -1, 1)) };
		if (this.o.onFree) this.o.onFree(true);
		return this.free;
	};
	Stage.prototype.orbit = function (dx, dy) { var f = this._ensureFree(); f.yaw -= dx * 0.006; f.pitch = clamp(f.pitch + dy * 0.005, 0.03, 1.5); this.kick(); };
	Stage.prototype.pan = function (dx, dy) {
		var f = this._ensureFree(), k = f.dist * 0.0016, s = Math.sin(f.yaw), c = Math.cos(f.yaw);
		f.target.x += (-dx * c - dy * s) * k; f.target.z += (dx * s - dy * c) * k; this.kick();
	};
	Stage.prototype.moved = function () { return !!this.free || this.lens !== 1; };
	Stage.prototype.zoom = function (k) {
		var f = this.free, was = f ? f.dist : this.lens, m = this.moved(), v = was * k;
		if (f) f.dist = v = clamp(v, 0.6, 90); else { v = clamp(v, 0.2, 1.7); if (Math.abs(v - 1) < 0.02) v = 1; this.lens = v; }
		if (this.moved() !== m && this.o.onFree) this.o.onFree(!m);
		this.kick(); return Math.abs(v - was) > 1e-6;
	};
	Stage.prototype.resetView = function (keepZoom) {
		if (!this.moved() || (keepZoom && !this.free)) return;
		this.free = null; if (!keepZoom) this.lens = 1; if (this.o.onFree) this.o.onFree(this.moved()); this.kick();
	};
	/* a short line on the picture, once per page: how the wheel zooms */
	Stage.prototype._wheelHint = function () {
		if (this.hinted) return; this.hinted = true;
		var d = document.createElement("div"); d.textContent = "To zoom with the wheel, click the picture first (or hold Ctrl)";
		d.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:5;pointer-events:none;background:rgba(8,12,20,.82);color:#fff;font-weight:600;font-size:15px;line-height:1.35;padding:.55em 1em;border-radius:12px;text-align:center;max-width:80%";
		(this.el.parentNode || this.el).appendChild(d); setTimeout(function () { d.remove(); }, 2200);
	};
	Stage.prototype._bind = function () {
		var self = this, el = this.renderer.domElement, pts = {}, last = null, pinch = 0;
		function n() { return Object.keys(pts).length; }
		el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		el.addEventListener("pointerdown", function (e) {
			pts[e.pointerId] = [e.clientX, e.clientY]; self.armed = performance.now();
			var alt = e.button === 2 || e.button === 1 || e.shiftKey;
			if (n() === 2 && self.o.canPinch && !self.o.canPinch(e)) { last = null; return; }
			if (n() === 2) { var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); last = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, two: true, moved: 0 }; return; }
			if (alt || !self.o.canOrbit || self.o.canOrbit(e)) { last = { x: e.clientX, y: e.clientY, pan: alt, id: e.pointerId, moved: 0 }; try { el.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } }
		});
		el.addEventListener("pointermove", function (e) {
			if (!pts[e.pointerId]) return;
			pts[e.pointerId] = [e.clientX, e.clientY];
			if (!last) return;
			if (last.two) {
				if (n() < 2) return;
				var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
				if (pinch && d) self.zoom(clamp(pinch / d, 0.8, 1.25)); pinch = d;
				if (!self.free && Math.hypot(x - last.x, y - last.y) < 30) return;   // a plain pinch keeps following the game
				self.pan(x - last.x, y - last.y); last.x = x; last.y = y; return;
			}
			var dx = e.clientX - last.x, dy = e.clientY - last.y; last.moved += Math.abs(dx) + Math.abs(dy);
			if (last.moved < 5) return;
			if (last.pan) self.pan(dx, dy); else self.orbit(dx, dy);
			last.x = e.clientX; last.y = e.clientY;
		});
		function up(e) { delete pts[e.pointerId]; if (!n() || (last && last.two)) last = null; }
		el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
		el.addEventListener("pointerleave", function (e) { if (!e.buttons) self.armed = 0; });
		el.addEventListener("wheel", function (e) {
			var key = e.ctrlKey || e.metaKey, full = !!self.el.closest(".mes-pfill"), now = performance.now(), armed = self.armed && now - self.armed < 5000;
			if (!key && !full && !armed) { self._wheelHint(); return; }   // in the page a plain wheel scrolls the page
			if (!e.deltaY) return;
			var d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, did = self.zoom(Math.exp(clamp(d * (e.ctrlKey && Math.abs(d) < 40 ? 0.01 : 0.0015), -0.25, 0.25)));
			if (key || full || did) e.preventDefault();   // at the end of the zoom the page scrolls on
			if (armed && did) self.armed = now;
		}, { passive: false });
	};
	Stage.prototype.pick = function (cx, cy, planeY) {
		var r = this.renderer.domElement.getBoundingClientRect();
		this.raycaster.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.cam);
		var o = this.raycaster.ray.origin, d = this.raycaster.ray.direction, t = ((planeY || 0) - o.y) / d.y;
		return t > 0 && isFinite(t) ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
	};
	Stage.prototype.ray = function (cx, cy, objs) {
		var r = this.renderer.domElement.getBoundingClientRect();
		this.raycaster.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), this.cam);
		return this.raycaster.intersectObjects(objs, true)[0] || null;
	};
	Stage.prototype.toScreen = function (x, y, z) { var v = new THREE.Vector3(x, y, z).project(this.cam); return { x: (v.x + 1) / 2 * this.w, y: (1 - v.y) / 2 * this.h, front: v.z < 1 }; };
	Stage.prototype.draw = function (now, dtForce) {
		now = now || performance.now();
		var dt = dtForce !== undefined ? dtForce : Math.min(0.1, Math.max(0, (now - (this.lastT || now)) / 1000)); this.lastT = now;
		if (this.o.onFrame) this.o.onFrame(dt, now, this);
		if (this.free) {
			var f = this.free, c = Math.cos(f.pitch);
			this.eye.set(f.target.x + f.dist * c * Math.sin(f.yaw), Math.max(0.05, f.target.y + f.dist * Math.sin(f.pitch)), f.target.z + f.dist * c * Math.cos(f.yaw)); this.look.copy(f.target);
		} else {
			var k = 1 - Math.exp(-dt * (this.o.ease || 5));
			this.eye.lerp(this.want.eye, k); this.look.lerp(this.want.look, k); this.cam.fov += (this.want.fov - this.cam.fov) * k;
		}
		// a tall narrow picture (phone) needs a wider angle to keep the same width in view
		var a = this.w / this.h, fov = this.cam.fov, keep = fov;
		if (a < 1.25 && this.o.fitWidth !== false) fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.9, 1.25 / a)) * 180 / Math.PI;
		this.lensNow += (this.lens - this.lensNow) * (1 - Math.exp(-dt * 12)); if (Math.abs(this.lens - this.lensNow) < 0.002) this.lensNow = this.lens;
		if (this.lensNow !== 1) fov = Math.min(115, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * this.lensNow) * 180 / Math.PI);
		this.cam.fov = fov; this.cam.position.copy(this.eye); this.cam.lookAt(this.look); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
		this.renderer.render(this.scene, this.cam);
		this.cam.fov = keep;
	};
	Stage.prototype.kick = function () {
		if (this.on) return;
		var self = this; this.on = true; this.lastT = 0;
		requestAnimationFrame(function lp(now) {
			if (document.hidden || !self.vis || (self.el.offsetParent === null && !document.fullscreenElement)) { self.on = false; return; }
			self.draw(now); requestAnimationFrame(lp);
		});
	};

	/* a simple low-poly person, 1.75 m tall, feet at y = 0, facing +z. pose({lean, twist, armL, armR, elbowL, elbowR, legL, legR, kneeL, kneeR, crouch}) in radians */
	function person(o) {
		o = o || {};
		var m = function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }); };
		var shirt = m(o.shirt || "#c92a2a"), pants = m(o.pants || "#1f2937"), skin = m(o.skin || "#e0ac86"), hair = m(o.hair || "#3b2a20"), shoe = m("#111111");
		var root = new THREE.Group(), pelvis = new THREE.Group(); pelvis.position.y = 0.92; root.add(pelvis);
		function cap(r, l, mat, y) { var k = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 5, 12), mat); k.position.y = y; k.castShadow = true; return k; }
		var torso = new THREE.Group(); pelvis.add(torso);
		var chest = cap(0.165, 0.3, shirt, 0.28); chest.scale.set(1.15, 1, 0.72); torso.add(chest);
		var hips = cap(0.15, 0.06, pants, 0.0); hips.scale.set(1.1, 1, 0.78); pelvis.add(hips);
		var head = new THREE.Group(); head.position.y = 0.62; torso.add(head);
		var sk = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), skin); sk.position.y = 0.09; sk.scale.set(0.9, 1.1, 1); sk.castShadow = true; head.add(sk);
		var hr = new THREE.Mesh(new THREE.SphereGeometry(0.121, 18, 12, 0, 7, 0, 1.55), hair); hr.position.set(0, 0.105, -0.012); hr.scale.set(0.92, 1.1, 1.02); head.add(hr);
		head.add(cap(0.05, 0.06, skin, -0.04));
		function limb(par, x, y, r, l1, l2, m1, m2, end) {
			var a = new THREE.Group(); a.position.set(x, y, 0); par.add(a); a.add(cap(r, l1 - r, m1, -l1 / 2));
			var b = new THREE.Group(); b.position.y = -l1; a.add(b); b.add(cap(r * 0.85, l2 - r, m2, -l2 / 2)); if (end) b.add(end); return [a, b];
		}
		var hand = function () { var h = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skin); h.position.y = -0.27; h.castShadow = true; return h; };
		var foot = function () { var f = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.25), shoe); f.position.set(0, -0.42, 0.06); f.castShadow = true; return f; };
		var aL = limb(torso, 0.225, 0.47, 0.05, 0.28, 0.25, shirt, skin, hand()), aR = limb(torso, -0.225, 0.47, 0.05, 0.28, 0.25, shirt, skin, hand());
		var lL = limb(pelvis, 0.09, -0.04, 0.075, 0.43, 0.41, pants, pants, foot()), lR = limb(pelvis, -0.09, -0.04, 0.075, 0.43, 0.41, pants, pants, foot());
		var P = { root: root, pelvis: pelvis, torso: torso, head: head, aL: aL, aR: aR, lL: lL, lR: lR };
		P.pose = function (p) {
			p = p || {};
			pelvis.position.y = 0.92 - (p.crouch || 0); pelvis.rotation.set(p.tilt || 0, 0, 0);
			torso.rotation.set(p.lean || 0, p.twist || 0, p.side || 0); head.rotation.x = p.nod || 0;
			aL[0].rotation.set(p.armL || 0, 0, p.outL === undefined ? 0.1 : p.outL); aR[0].rotation.set(p.armR || 0, 0, -(p.outR === undefined ? 0.1 : p.outR));
			aL[1].rotation.x = p.elbowL || 0; aR[1].rotation.x = p.elbowR || 0;
			lL[0].rotation.x = p.legL || 0; lR[0].rotation.x = p.legR || 0; lL[1].rotation.x = p.kneeL || 0; lR[1].rotation.x = p.kneeR || 0;
		};
		P.pose({}); return P;
	}
	/* a crowd as two instanced meshes (body + head): place(i) -> [x, y, z, facing] */
	function crowd(n, place, colors) {
		var g = new THREE.Group(), body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.34, 2, 7), new THREE.MeshLambertMaterial(), n), head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshLambertMaterial(), n);
		var M = new THREE.Matrix4(), c = new THREE.Color(), cols = colors || ["#c92a2a", "#1c7ed6", "#f8f9fa", "#fab005", "#2f9e44", "#495057", "#7048e8"], sk = ["#e0ac86", "#f1c9a5", "#8d5a3b", "#c68863"];
		var P = [];
		for (var i = 0; i < n; i++) { var p = place(i); P.push(p); M.makeTranslation(p[0], p[1] + 0.35, p[2]); body.setMatrixAt(i, M); M.makeTranslation(p[0], p[1] + 0.82, p[2]); head.setMatrixAt(i, M); body.setColorAt(i, c.set(cols[(i * 7 + (i >> 2)) % cols.length])); head.setColorAt(i, c.set(sk[(i * 5) % 4])); }
		g.add(body); g.add(head);
		/* jump for joy: amount 0..1, t seconds */
		g.userData.cheer = function (amt, t) { for (var i = 0; i < n; i++) { var p = P[i], y = amt * 0.28 * Math.abs(Math.sin(t * 7 + i * 1.7)); M.makeTranslation(p[0], p[1] + 0.35 + y, p[2]); body.setMatrixAt(i, M); M.makeTranslation(p[0], p[1] + 0.82 + y, p[2]); head.setMatrixAt(i, M); } body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true; };
		return g;
	}
	var S3 = window.MESSport3D = { THREE: null, load: load, stage: function (el, o) { return new Stage(el, o); }, canvasTex: canvasTex, person: person, crowd: crowd };
})();
