/* MES 9/11 3D: the model list and the small maths the viewer needs (no three.js here, node-testable: tool_apps_src/911-3d-tests.js).
   Every web model sits in ONE frame: metres, y up, ground = 0, origin = midway between the Twin Towers, north = -z (grid north of the
   models, not true north). The models were lined up by build_911_3d.py (matching building footprints) and scaled from the Twin Towers'
   63.4 m width, so heights are good to a few percent. */
(function (root) {
	'use strict';
	var M = {};
	M.MODELS = [
		{ id: 'full-before', side: 'before', name: 'Before: WTC complex (2018 print file)', short: 'WTC complex', file: 'beforeclip.stl', year: 2018, tris: 20342,
			desc: 'The World Trade Center complex and the blocks around it as they stood before September 11, 2001: both towers and the buildings around them.', pr: { '3mf': 214615, stl: 1017184 }, scale: 3856 },
		{ id: 'munson-before', side: 'before', name: 'Before: Munson 3D original (2016)', short: 'Munson 3D before', file: 'Before Monochromatic.STL', year: 2016, tris: 39478,
			desc: 'The first "before" print model (Munson 3D, 2016), a wider square of Lower Manhattan with its own base plate.', pr: { '3mf': 369653, stl: 1973984 }, scale: 3682 },
		{ id: 'lidar-zoom', side: 'after', name: 'After: LiDAR of Oct 1, 2001, close-up (2024)', short: 'LiDAR close-up', file: 'WTCZoom.stl', year: 2024, tris: 450000,
			desc: 'Ground Zero from the LiDAR flight of October 1, 2001 (laser heights of everything left standing and the rubble), made into a 3D model in 2024.', pr: { '3mf': 10687266 }, scale: 2890 },
		{ id: 'full-after', side: 'after', name: 'After: rubble model with base (2017)', short: 'Rubble model', file: 'AfterBase.stl', year: 2017, tris: 495674,
			desc: 'The "after" print model with its base plate (2017): the same area as the WTC complex model, with the debris field.', pr: { '3mf': 7363424 }, scale: 3856 },
		{ id: 'munson-after', side: 'after', name: 'After: Munson 3D original (2016)', short: 'Munson 3D after', file: 'After Monochromatic.STL', year: 2016, tris: 124383,
			desc: 'The first "after" print model (Munson 3D, 2016), the same square as the Munson "before" model.', pr: { '3mf': 1299622 }, scale: 3682 },
		{ id: 'lidar-full', side: 'after', name: 'After: LiDAR of Oct 1, 2001, wide (2024)', short: 'LiDAR wide', file: 'FullCoverage.stl', year: 2024, tris: 600000,
			desc: 'The whole LiDAR strip of October 1, 2001 over Lower Manhattan, made into a 3D model in 2024.', pr: { '3mf': 11736878 }, scale: 6677 }
	];
	M.byId = function (id) { for (var i = 0; i < M.MODELS.length; i++) if (M.MODELS[i].id === id) return M.MODELS[i]; return null; };
	M.ofSide = function (s) { return M.MODELS.filter(function (m) { return m.side === s; }); };
	M.DEF = { before: 'full-before', after: 'lidar-zoom' };
	// Twin Towers in the viewer frame (x east, z south): WTC 1 (north tower) and WTC 2 (south tower), roof heights.
	M.LABELS = [
		{ id: 'wtc1', name: 'WTC 1', full: 'WTC 1 (North Tower)', x: -33.6, z: -49.3, h: 417, side: 'l' },
		{ id: 'wtc2', name: 'WTC 2', full: 'WTC 2 (South Tower)', x: 33.6, z: 49.3, h: 415, side: 'r' }
	];
	M.FT = 3.28084;
	M.MODES = ['wipe', 'side', 'before', 'after', 'ghost'];
	M.fmtLen = function (m, units) {
		if (!isFinite(m)) return '–';
		var a = Math.abs(m);
		if (units === 'ft') { var f = m * M.FT; return (Math.abs(f) >= 100 ? Math.round(f).toLocaleString('en-US') : f.toFixed(1)) + ' ft'; }
		if (units === 'both') return M.fmtLen(m, 'm') + ' (' + M.fmtLen(m, 'ft') + ')';
		return (a >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1)) + ' m';
	};
	M.floors = function (h) { return h > 2 ? Math.round(h / 3.7) : 0; };      // ~3.7 m a storey (WTC 1 had 110 floors in 417 m)
	M.fmtBytes = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };
	M.dist = function (a, b) { var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; return Math.sqrt(dx * dx + dy * dy + dz * dz); };
	// A plane through the camera and one vertical line of the screen: normal = cross of the two rays (top, bottom of that line).
	// Points p with dot(n, p) + d > 0 are on the right of the line. Returns [nx, ny, nz, d] (normal of unit length).
	M.wipePlane = function (eye, rayTop, rayBot) {
		var a = rayTop, b = rayBot, n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
		var l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
		return [n[0], n[1], n[2], -(n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2])];
	};
	M.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	// settings kept in localStorage / the link
	M.cleanState = function (s) {
		s = s && typeof s === 'object' ? s : {};
		var o = {};
		o.b = M.byId(s.b) && M.byId(s.b).side === 'before' ? s.b : M.DEF.before;
		o.a = M.byId(s.a) && M.byId(s.a).side === 'after' ? s.a : M.DEF.after;
		o.mode = M.MODES.indexOf(s.mode) >= 0 ? s.mode : 'wipe';
		o.w = isFinite(+s.w) ? M.clamp(+s.w, 0.02, 0.98) : 0.5;
		o.u = s.u === 'ft' ? 'ft' : 'm';
		o.lab = s.lab !== false; o.spin = !!s.spin; o.sh = s.sh !== false; o.ex = isFinite(+s.ex) ? M.clamp(+s.ex, 1, 3) : 1;
		return o;
	};
	M.toQuery = function (s) { return '?b=' + s.b + '&a=' + s.a + '&mode=' + s.mode; };
	M.fromQuery = function (q) {
		var o = {}; String(q || '').replace(/^\?/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
		var r = {}; if (o.b) r.b = o.b; if (o.a) r.a = o.a; if (o.mode) r.mode = o.mode; return r;
	};
	if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.MES911 = M;
})(this);

/* MES 9/11 3D: before / after viewer of the World Trade Center print models (three.js 0.170.0 via the page's import map).
   Models: /911-3d/models/<id>.glb (meshopt-packed by build_911_3d.py, metres, y up, all in one frame). Print files: /911-3d/print/. */
(function () {
	'use strict';
	var L = window.MES911, root = document.getElementById('w3');
	if (!L || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
	var KEY = 'mes-911-3d:v1', MV = '1';
	var S = (function () { var s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {} var q = L.fromQuery(location.search); for (var k in q) s[k] = q[k]; return L.cleanState(s); })();
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var stage = $('w3-stage'), cv = $('w3-cv'), note = $('w3-note'), read = $('w3-read');
	var T, OC, GLTF, MOD = {}, three = {}, ready = false, dirty = true;
	function say(t) { note.textContent = t || ''; note.hidden = !t; }

	// ---------- controls (HTML) ----------
	function fillSel(sel, side) { sel.innerHTML = L.ofSide(side).map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '</option>'; }).join(''); }
	fillSel($('w3-b'), 'before'); fillSel($('w3-a'), 'after');
	function syncUi() {
		$('w3-b').value = S.b; $('w3-a').value = S.a;
		Array.prototype.forEach.call(root.querySelectorAll('[data-mode]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)); });
		Array.prototype.forEach.call(root.querySelectorAll('[data-u]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.u === S.u)); });
		$('w3-lab').checked = S.lab; $('w3-spin').checked = S.spin; $('w3-sh').checked = S.sh;
		$('w3-wipe').hidden = S.mode !== 'wipe';
		$('w3-sidelab').hidden = S.mode !== 'side';
		$('w3-wipe').style.left = (S.w * 100) + '%';
		var b = L.byId(S.b), a = L.byId(S.a);
		$('w3-about').innerHTML = '<p><b class="w3-kb">Before</b> ' + esc(b.desc) + '</p><p><b class="w3-ka">After</b> ' + esc(a.desc) + '</p>';
		$('w3-wl').textContent = b.short; $('w3-wr').textContent = a.short;
		$('w3-sl').textContent = 'Before: ' + b.short; $('w3-sr').textContent = 'After: ' + a.short;
	}
	$('w3-b').addEventListener('change', function () { S.b = this.value; save(); syncUi(); show(); });
	$('w3-a').addEventListener('change', function () { S.a = this.value; save(); syncUi(); show(); });
	root.addEventListener('click', function (e) {
		var m = e.target.closest('[data-mode]'), u = e.target.closest('[data-u]'), v = e.target.closest('[data-view]'), act = e.target.closest('[data-act]');
		if (m) { S.mode = m.dataset.mode; save(); syncUi(); show(); }
		if (u) { S.u = u.dataset.u; save(); syncUi(); drawMeasure(); }
		if (v && ready) view(v.dataset.view);
		if (act) {
			var w = act.dataset.act;
			if (w === 'measure') { measuring = !measuring; act.setAttribute('aria-pressed', String(measuring)); stage.classList.toggle('w3-meas', measuring); if (!measuring) clearMeasure(); else { say('Click two points on the models to measure between them.'); setTimeout(function () { if (note.textContent.indexOf('Click two') === 0) say(''); }, 2500); } }
			if (w === 'clear') clearMeasure();
			if (w === 'png') png();
			if (w === 'link') copyLink();
		}
	});
	$('w3-lab').addEventListener('change', function () { S.lab = this.checked; save(); dirty = true; });
	$('w3-spin').addEventListener('change', function () { S.spin = this.checked; save(); if (three.ctl) three.ctl.autoRotate = S.spin; dirty = true; });
	$('w3-sh').addEventListener('change', function () { S.sh = this.checked; save(); if (three.sun) { three.sun.castShadow = S.sh; three.r.shadowMap.needsUpdate = true; } dirty = true; });
	document.addEventListener('keydown', function (e) {
		if (!ready || e.target.closest('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
		var r = root.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
		var k = e.key.toLowerCase();
		if (k === 'b') { S.mode = S.mode === 'before' ? 'after' : 'before'; save(); syncUi(); show(); e.preventDefault(); }
		if (k === 'w') { S.mode = 'wipe'; save(); syncUi(); show(); }
		if (k === 'g') { S.mode = 'ghost'; save(); syncUi(); show(); }
		if (k === 'm') root.querySelector('[data-act=measure]').click();
		if (k === 'r') view('home');
	});

	// wipe handle
	(function () {
		var h = $('w3-wipe'), drag = false;
		function set(cx) { var r = stage.getBoundingClientRect(); S.w = L.clamp((cx - r.left) / r.width, 0.02, 0.98); h.style.left = (S.w * 100) + '%'; dirty = true; }
		h.addEventListener('pointerdown', function (e) { drag = true; h.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); });
		h.addEventListener('pointermove', function (e) { if (drag) set(e.clientX); });
		h.addEventListener('pointerup', function () { if (drag) { drag = false; save(); } });
		h.addEventListener('keydown', function (e) {
			var d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!d) return;
			S.w = L.clamp(S.w + d * (e.shiftKey ? 0.1 : 0.02), 0.02, 0.98); h.style.left = (S.w * 100) + '%'; save(); dirty = true; e.preventDefault();
		});
	})();

	// ---------- three.js ----------
	function imp(u) { return (new Function('u', 'return import(u)'))(u); }
	function bgColor() { return document.body.classList.contains('dark-mode') ? 0x10151c : 0xdfe6ee; }
	function start() {
		say('Loading the 3D engine…');
		Promise.all([imp('three'), imp('three/addons/controls/OrbitControls.js'), imp('three/addons/loaders/GLTFLoader.js'), imp('three/addons/libs/meshopt_decoder.module.js'), imp('three-mesh-bvh')]).then(function (a) {
			T = a[0]; OC = a[1].OrbitControls; GLTF = new a[2].GLTFLoader(); GLTF.setMeshoptDecoder(a[3].MeshoptDecoder);
			var bvh = a[4]; T.BufferGeometry.prototype.computeBoundsTree = bvh.computeBoundsTree; T.Mesh.prototype.raycast = bvh.acceleratedRaycast;
			init(); ready = true; syncUi(); show(); loop();
		}).catch(function (e) { console.warn(e); say('Could not load the 3D engine (' + e.message + '). Check your connection and reload.'); });
	}
	function init() {
		var r = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: false });
		r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
		var sc = new T.Scene(); sc.background = new T.Color(bgColor()); sc.fog = new T.Fog(bgColor(), 1800, 4200);
		var cam = new T.PerspectiveCamera(40, 1, 5, 9000);
		var ctl = new OC(cam, cv); ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = Math.PI * 0.495; ctl.minDistance = 40; ctl.maxDistance = 3500; ctl.autoRotateSpeed = 0.6; ctl.autoRotate = S.spin;
		ctl.addEventListener('change', function () { dirty = true; });
		sc.add(new T.HemisphereLight(0xffffff, 0x556070, 1.5));
		var sun = new T.DirectionalLight(0xfff4e0, 2.2); sun.position.set(-500, 900, 600); sun.castShadow = S.sh;
		sun.shadow.mapSize.set(2048, 2048); var sc2 = sun.shadow.camera; sc2.left = -650; sc2.right = 650; sc2.top = 650; sc2.bottom = -650; sc2.near = 100; sc2.far = 2600; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
		sc.add(sun);
		var gnd = new T.Mesh(new T.CircleGeometry(4000, 64), new T.MeshStandardMaterial({ color: 0x8b939c, roughness: 1 })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -0.6; gnd.receiveShadow = true; sc.add(gnd);
		var mats = {
			before: new T.MeshStandardMaterial({ color: 0x9fb6d2, roughness: 0.82, metalness: 0.05, flatShading: true, clipShadows: true }),
			after: new T.MeshStandardMaterial({ color: 0xc9a27a, roughness: 0.88, metalness: 0.02, flatShading: true, clipShadows: true }),
			ghost: new T.MeshStandardMaterial({ color: 0x4aa3ff, roughness: 0.6, flatShading: true, transparent: true, opacity: 0.22, depthWrite: false })
		};
		var line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xffd400, depthTest: false })); line.renderOrder = 10; line.frustumCulled = false; sc.add(line);
		var dots = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: 0xffd400, size: 9, sizeAttenuation: false, depthTest: false })); dots.renderOrder = 11; dots.frustumCulled = false; sc.add(dots);
		three = { r: r, sc: sc, cam: cam, ctl: ctl, sun: sun, mats: mats, line: line, dots: dots, plane: new T.Plane(), plane2: new T.Plane(), ray: new T.Raycaster() };
		view('home', true);
		new ResizeObserver(function () { resize(); }).observe(stage); resize();
		new MutationObserver(function () { sc.background.set(bgColor()); sc.fog.color.set(bgColor()); dirty = true; }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
		pointer();
	}
	function resize() { if (!three.r) return; var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; three.r.setSize(w, h, false); three.cam.aspect = w / h; three.cam.updateProjectionMatrix(); dirty = true; }
	function view(v, now) {
		var cam = three.cam, ctl = three.ctl, p, t = new T.Vector3(0, 110, 0);
		if (v === 'top') p = new T.Vector3(0.01, 1300, 0.01);
		else if (v === 'street') { p = new T.Vector3(-420, 25, 520); t.set(0, 140, 0); }
		else if (v === 'north') p = new T.Vector3(0, 520, -1150);
		else p = new T.Vector3(-820, 700, 980);
		if (now) { cam.position.copy(p); ctl.target.copy(t); ctl.update(); dirty = true; return; }
		var p0 = cam.position.clone(), t0 = ctl.target.clone(), t1 = performance.now();
		(function step() { var k = Math.min(1, (performance.now() - t1) / 650), e = k * k * (3 - 2 * k); cam.position.lerpVectors(p0, p, e); ctl.target.lerpVectors(t0, t, e); ctl.update(); dirty = true; if (k < 1) requestAnimationFrame(step); })();
	}

	// ---------- models ----------
	function load(id) {
		if (MOD[id]) return MOD[id].p;
		var rec = { obj: null }; MOD[id] = rec;
		rec.p = GLTF.loadAsync('/911-3d/models/' + id + '.glb?v=' + MV).then(function (g) {
			var grp = new T.Group();
			g.scene.traverse(function (c) { if (c.isMesh) { c.geometry.computeBoundsTree(); c.castShadow = true; c.receiveShadow = true; } });
			grp.add(g.scene); grp.visible = false; three.sc.add(grp); rec.obj = grp; rec.meshes = []; grp.traverse(function (c) { if (c.isMesh) rec.meshes.push(c); });
			return rec;
		});
		rec.p.catch(function (e) { console.warn(e); delete MOD[id]; });
		return rec.p;
	}
	function setMat(rec, m) { rec.meshes.forEach(function (x) { x.material = m; }); }
	var showN = 0;
	function show() {
		if (!ready) return;
		var n = ++showN, b = S.b, a = S.a, need = [];
		if (S.mode !== 'after') need.push(b); if (S.mode !== 'before') need.push(a);
		var waiting = need.filter(function (id) { return !MOD[id] || !MOD[id].obj; });
		if (waiting.length) say('Loading ' + waiting.map(function (id) { return L.byId(id).short; }).join(' and ') + '…');
		Promise.all(need.map(load)).then(function () {
			if (n !== showN) return;
			for (var id in MOD) if (MOD[id].obj) MOD[id].obj.visible = false;
			var mb = MOD[b], ma = MOD[a], M = three.mats;
			M.before.clippingPlanes = S.mode === 'wipe' ? [three.plane2] : [];
			M.after.clippingPlanes = S.mode === 'wipe' ? [three.plane] : [];
			M.before.needsUpdate = M.after.needsUpdate = true;
			if (mb && S.mode !== 'after') { mb.obj.visible = true; setMat(mb, S.mode === 'ghost' ? M.ghost : M.before); mb.obj.traverse(function (c) { if (c.isMesh) c.castShadow = S.mode !== 'ghost'; }); }
			if (ma && S.mode !== 'before') { ma.obj.visible = true; setMat(ma, M.after); }
			three.r.shadowMap.needsUpdate = true; say(''); dirty = true;
		}).catch(function (e) { if (n === showN) say('Could not load the model (' + (e && e.message || e) + ').'); });
	}

	// ---------- drawing ----------
	var tmp = {};
	function wipePlanes() {
		var cam = three.cam, x = S.w * 2 - 1;
		var top = new T.Vector3(x, 1, 0.5).unproject(cam).sub(cam.position), bot = new T.Vector3(x, -1, 0.5).unproject(cam).sub(cam.position);
		var p = L.wipePlane(cam.position.toArray(), top.toArray(), bot.toArray());
		// right of the line = after; the sign is checked against the camera's right vector
		var right = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), n = new T.Vector3(p[0], p[1], p[2]), s = n.dot(right) >= 0 ? 1 : -1;
		three.plane.set(n.clone().multiplyScalar(s), p[3] * s);
		three.plane2.set(n.clone().multiplyScalar(-s), -p[3] * s);
	}
	function render() {
		var r = three.r, cam = three.cam, w = stage.clientWidth, h = stage.clientHeight;
		if (S.mode === 'side') {
			var vb = MOD[S.b] && MOD[S.b].obj, va = MOD[S.a] && MOD[S.a].obj;
			if (vb) vb.visible = true; if (va) va.visible = true;
			setMat(MOD[S.b] || { meshes: [] }, three.mats.before); setMat(MOD[S.a] || { meshes: [] }, three.mats.after);
			three.mats.before.clippingPlanes = []; three.mats.after.clippingPlanes = [];
			cam.aspect = (w / 2) / h; cam.updateProjectionMatrix();
			r.setScissorTest(true);
			if (va) va.visible = false; r.setViewport(0, 0, w / 2, h); r.setScissor(0, 0, w / 2, h); r.render(three.sc, cam);
			if (va) va.visible = true; if (vb) vb.visible = false; r.setViewport(w / 2, 0, w / 2, h); r.setScissor(w / 2, 0, w / 2, h); r.render(three.sc, cam);
			if (vb) vb.visible = true;
			r.setScissorTest(false); r.setViewport(0, 0, w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
		} else {
			if (S.mode === 'wipe') wipePlanes();
			r.render(three.sc, cam);
		}
		pins(); measureLabel();
	}
	function loop() {
		requestAnimationFrame(loop);
		if (!three.ctl) return;
		if (S.spin) three.ctl.update(); else if (three.ctl.update()) dirty = true;
		if (!dirty && !S.spin) return;
		dirty = false; render();
	}
	function project(v) {
		var cam = three.cam, w = stage.clientWidth, h = stage.clientHeight, side = S.mode === 'side', p = v.clone();
		if (side) { cam.aspect = (w / 2) / h; cam.updateProjectionMatrix(); }
		p.project(cam);
		if (side) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
		var vw = side ? w / 2 : w;
		return { x: (p.x + 1) / 2 * vw, y: (1 - p.y) / 2 * h, ok: p.z < 1 && p.z > -1 };
	}
	var pinEls = {};
	function pins() {
		var box = $('w3-pins');
		L.LABELS.forEach(function (lb) {
			var el = pinEls[lb.id];
			if (!el) { el = pinEls[lb.id] = document.createElement('div'); el.className = 'w3-pin w3-pin--' + lb.side; el.title = lb.full; box.appendChild(el); }
			var gone = S.mode === 'after';
			el.textContent = lb.name + (gone ? ' stood here' : ' · ' + L.fmtLen(lb.h, S.u));
			var pr = project(new T.Vector3(lb.x, gone ? 40 : lb.h + 8, lb.z));
			el.hidden = !S.lab || !pr.ok || S.mode === 'side';
			el.style.transform = 'translate(' + Math.round(pr.x) + 'px,' + Math.round(pr.y) + 'px)' + (lb.side === 'l' ? ' translateX(calc(-100% + 2em))' : '');
		});
	}

	// ---------- hover height + measuring ----------
	var measuring = false, mpts = [];
	function hitAt(cx, cy) {
		var rc = stage.getBoundingClientRect(), w = rc.width, h = rc.height, x = cx - rc.left, y = cy - rc.top, cam = three.cam, side = S.mode === 'side';
		var half = side ? (x > w / 2 ? 'after' : 'before') : null, vw = side ? w / 2 : w, lx = side && x > w / 2 ? x - w / 2 : x;
		var ndc = new T.Vector2(lx / vw * 2 - 1, -(y / h) * 2 + 1);
		if (side) { cam.aspect = vw / h; cam.updateProjectionMatrix(); }
		three.ray.setFromCamera(ndc, cam);
		if (side) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
		var list = [];
		function add(id, sd) { var m = MOD[id]; if (m && m.obj && m.obj.visible) m.meshes.forEach(function (x) { list.push({ m: x, sd: sd }); }); }
		if (S.mode !== 'after' && (!half || half === 'before')) add(S.b, 'before');
		if (S.mode !== 'before' && (!half || half === 'after')) add(S.a, 'after');
		var best = null;
		list.forEach(function (it) {
			three.ray.intersectObject(it.m, false).some(function (hh) {
				if (S.mode === 'wipe') { var pl = it.sd === 'after' ? three.plane : three.plane2; if (pl.distanceToPoint(hh.point) < 0) return false; }
				if (!best || hh.distance < best.distance) best = { distance: hh.distance, point: hh.point, sd: it.sd };
				return true;
			});
		});
		return best;
	}
	function pointer() {
		var down = null, last = 0;
		cv.addEventListener('pointerdown', function (e) { down = [e.clientX, e.clientY]; });
		cv.addEventListener('pointermove', function (e) {
			if (e.pointerType !== 'mouse' || e.buttons) return;
			var now = performance.now(); if (now - last < 70) return; last = now;
			var h = hitAt(e.clientX, e.clientY);
			read.textContent = h ? (h.sd === 'before' ? 'Before' : 'After') + ': ' + L.fmtLen(h.point.y, 'both') + ' above the street' + (L.floors(h.point.y) ? ' · about ' + L.floors(h.point.y) + ' floors' : '') : 'Point at a building to see its height.';
		});
		cv.addEventListener('pointerup', function (e) {
			if (!down || Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 5) { down = null; return; }
			down = null;
			var h = hitAt(e.clientX, e.clientY);
			if (!measuring) { if (h) read.textContent = (h.sd === 'before' ? 'Before' : 'After') + ': ' + L.fmtLen(h.point.y, 'both') + ' above the street' + (L.floors(h.point.y) ? ' · about ' + L.floors(h.point.y) + ' floors' : ''); return; }
			if (!h) return;
			if (mpts.length >= 2) mpts = [];
			mpts.push(h.point.clone()); drawMeasure();
		});
	}
	function drawMeasure() {
		if (!three.line) return;
		var a = mpts.map(function (p) { return [p.x, p.y, p.z]; }), flat = [].concat.apply([], a);
		three.dots.geometry.setAttribute('position', new T.Float32BufferAttribute(flat, 3));
		three.line.geometry.setAttribute('position', new T.Float32BufferAttribute(a.length === 2 ? flat : [], 3));
		var o = $('w3-mres');
		if (mpts.length === 2) {
			var d = L.dist(a[0], a[1]), dh = Math.abs(a[0][1] - a[1][1]), dx = Math.sqrt(Math.pow(a[0][0] - a[1][0], 2) + Math.pow(a[0][2] - a[1][2], 2));
			o.innerHTML = '<b>' + L.fmtLen(d, S.u) + '</b> between the points · across ' + L.fmtLen(dx, S.u) + ' · up / down ' + L.fmtLen(dh, S.u);
		} else o.textContent = mpts.length ? 'Now click the second point.' : '';
		dirty = true;
	}
	function measureLabel() {
		var el = $('w3-mlab');
		if (mpts.length !== 2 || S.mode === 'side') { el.hidden = true; return; }
		var mid = mpts[0].clone().add(mpts[1]).multiplyScalar(0.5), pr = project(mid);
		el.hidden = !pr.ok; el.textContent = L.fmtLen(mpts[0].distanceTo(mpts[1]), S.u);
		el.style.transform = 'translate(' + Math.round(pr.x) + 'px,' + Math.round(pr.y) + 'px)';
	}
	function clearMeasure() { mpts = []; drawMeasure(); }

	// ---------- picture + link ----------
	function png() {
		if (!ready) return; render();
		three.r.domElement.toBlob(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wtc-3d-' + S.mode + '.png'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000); });
	}
	function copyLink() {
		var u = location.origin + location.pathname + L.toQuery(S);
		(navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { say('Link copied.'); setTimeout(function () { say(''); }, 1800); }, function () { prompt('Copy this link:', u); });
	}
	if (window.MESPanel) window.MESPanel.add(root, { bar: $('w3-vbtns'), stage: stage, remember: '911-3d', onChange: function () { setTimeout(resize, 30); } });

	// ---------- downloads ----------
	(function () {
		var box = $('w3-dl'); if (!box) return;
		box.innerHTML = L.MODELS.map(function (m) {
			var f = [];
			if (m.pr['3mf']) f.push('<a class="w3-dlb" href="/911-3d/print/wtc-' + m.id + '.3mf" download>⬇ 3MF <small>' + L.fmtBytes(m.pr['3mf']) + '</small></a>');
			if (m.pr.stl) f.push('<a class="w3-dlb" href="/911-3d/print/wtc-' + m.id + '.stl" download>⬇ STL <small>' + L.fmtBytes(m.pr.stl) + '</small></a>');
			f.push('<a class="w3-dlb w3-dlb--g" href="/911-3d/models/' + m.id + '.glb?v=' + MV + '" download="wtc-' + m.id + '.glb">⬇ GLB <small>web, metres</small></a>');
			if (m.pr['3mf']) f.push('<a class="w3-dlb w3-dlb--s" href="/3d-studio?open=/911-3d/print/wtc-' + m.id + '.3mf">Open in 3D Studio</a>');
			return '<div class="w3-dlc"><h4><span class="w3-tag w3-tag--' + m.side + '">' + (m.side === 'before' ? 'Before' : 'After') + '</span> ' + esc(m.name.replace(/^(Before|After): /, '')) + '</h4><p>' + esc(m.desc) + '</p>' +
				'<p class="w3-meta">' + m.tris.toLocaleString('en-US') + ' triangles on this page' + (m.scale ? ' · print file 200 mm across at about 1:' + m.scale.toLocaleString('en-US') : '') + '</p><div class="w3-dlr">' + f.join('') + '</div></div>';
		}).join('');
	})();

	// ---------- photos ----------
	(function () {
		var g = $('w3-photos'); if (!g) return;
		var N = +g.dataset.n || 0, list = [];
		for (var i = 1; i <= N; i++) list.push(('0' + i).slice(-2));
		g.innerHTML = list.map(function (n, i) { return '<button type="button" class="w3-ph" data-i="' + i + '" aria-label="Open photo ' + (i + 1) + '"><img src="/911-3d/photos/p' + n + '-t.jpg" alt="3D printed model of the World Trade Center, photo ' + (i + 1) + '" loading="lazy" decoding="async"></button>'; }).join('');
		var lb = document.createElement('div'); lb.className = 'w3-lb'; lb.hidden = true; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', 'Photo viewer');
		lb.innerHTML = '<img alt=""><button type="button" class="w3-lbx" aria-label="Close">✕</button><button type="button" class="w3-lbp" aria-label="Previous photo">‹</button><button type="button" class="w3-lbn" aria-label="Next photo">›</button><div class="w3-lbc"></div>';
		document.body.appendChild(lb);
		var cur = 0, img = lb.querySelector('img'), cap = lb.querySelector('.w3-lbc');
		function open(i) { cur = (i + N) % N; img.src = '/911-3d/photos/p' + list[cur] + '.jpg'; img.alt = 'Photo ' + (cur + 1) + ' of the 3D printed WTC models'; cap.textContent = (cur + 1) + ' / ' + N; lb.hidden = false; document.documentElement.classList.add('w3-lbon'); }
		function close() { lb.hidden = true; img.removeAttribute('src'); document.documentElement.classList.remove('w3-lbon'); }
		g.addEventListener('click', function (e) { var b = e.target.closest('.w3-ph'); if (b) open(+b.dataset.i); });
		lb.querySelector('.w3-lbx').onclick = close; lb.querySelector('.w3-lbp').onclick = function () { open(cur - 1); }; lb.querySelector('.w3-lbn').onclick = function () { open(cur + 1); };
		lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
		document.addEventListener('keydown', function (e) { if (lb.hidden) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') open(cur - 1); if (e.key === 'ArrowRight') open(cur + 1); });
		var sx = null; lb.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
		lb.addEventListener('touchend', function (e) { if (sx === null) return; var d = e.changedTouches[0].clientX - sx; if (Math.abs(d) > 50) open(cur + (d < 0 ? 1 : -1)); sx = null; });
	})();

	syncUi();
	window.MES911Debug = { S: S, three: function () { return three; }, render: function () { if (ready) render(); }, show: show, hit: hitAt, models: MOD };
	if (/[?&](b|a|mode)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
	start();
})();
