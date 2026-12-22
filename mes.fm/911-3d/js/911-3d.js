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
	// a height chosen on a slider: whole numbers, no "60.0 m"
	M.fmtSet = function (m, units) { return units === 'ft' ? Math.round(m * M.FT).toLocaleString('en-US') + ' ft' : Math.round(m) + ' m'; };
	// ---------- how the models are shown (the Display panel) ----------
	// key: [default, choices] | [default, min, max] (whole numbers) | [default, 'hex'] | [default, 'on'].
	M.HI_OFF = 425;                                                             // "cut above" at its end = nothing is cut
	M.LOOK = {
		cb: ['9fb6d2', 'hex'], ca: ['c9a27a', 'hex'],                             // colour of the before / after model
		by: ['solid', ['solid', 'height']], ramp: ['rain', ['rain', 'viridis', 'heat', 'grey']], top: [420, 10, 420], ct: [0, [0, 2, 5, 10, 25, 50]],
		mat: ['matte', ['matte', 'shiny', 'flat']], mesh: ['off', ['off', 'over', 'only']], edge: [0, 0, 100], ec: ['dark', ['dark', 'light']],
		az: [220, 0, 360], al: [49, 8, 88], sun: [100, 0, 250], amb: [100, 0, 250],
		bri: [100, 50, 200], con: [100, 50, 200],
		bg: ['auto', ['auto', 'sky', 'white', 'grey', 'black', 'navy', 'own']], bgc: ['203040', 'hex'], gnd: [1, 'on'],
		gop: [35, 5, 90], gw: ['before', ['before', 'after']],
		hi: [M.HI_OFF, 2, M.HI_OFF], lo: [0, 0, 400], ex: [100, 100, 400]
	};
	M.lookDef = function () { var o = {}; for (var k in M.LOOK) o[k] = M.LOOK[k][0]; return o; };
	function lookVal(k, v) {
		var r = M.LOOK[k], d = r[0];
		if (v === undefined || v === null || v === '') return d;
		if (r[1] === 'hex') { v = String(v).replace(/^#/, '').toLowerCase(); return /^[0-9a-f]{6}$/.test(v) ? v : d; }
		if (r[1] === 'on') return v === true || +v === 1 ? 1 : 0;
		if (Array.isArray(r[1])) { for (var i = 0; i < r[1].length; i++) if (String(r[1][i]) === String(v)) return r[1][i]; return d; }
		return isFinite(+v) ? M.clamp(Math.round(+v), r[1], r[2]) : d;
	}
	M.cleanLook = function (k) {
		k = k && typeof k === 'object' ? k : {};
		var o = {}; for (var n in M.LOOK) o[n] = lookVal(n, Object.prototype.hasOwnProperty.call(k, n) ? k[n] : undefined);
		if (o.lo >= o.hi) o.lo = Math.max(0, o.hi - 2);
		return o;
	};
	// in a link: only what differs from the normal look, e.g. by.height~top.60
	M.encodeLook = function (k) { k = M.cleanLook(k); var a = []; for (var n in M.LOOK) if (k[n] !== M.LOOK[n][0]) a.push(n + '.' + k[n]); return a.join('~'); };
	M.decodeLook = function (t) { var o = {}; String(t || '').split('~').forEach(function (x) { var i = x.indexOf('.'); if (i > 0 && Object.prototype.hasOwnProperty.call(M.LOOK, x.slice(0, i))) o[x.slice(0, i)] = x.slice(i + 1); }); return M.cleanLook(o); };
	// Ready-made looks. They set colours, surface, light and background; the height cuts, stretch and ghost settings stay as they are.
	M.KEEP = ['gop', 'gw', 'hi', 'lo', 'ex'];
	M.PRESETS = [
		{ id: 'classic', name: 'Classic', k: {} },
		{ id: 'clay', name: 'Grey clay', k: { cb: 'c9ccd1', ca: 'c9ccd1', edge: 45, bg: 'grey' } },
		{ id: 'strong', name: 'Strong contrast', k: { cb: '2f7dff', ca: 'ff9416', edge: 60, con: 115, bg: 'white' } },
		{ id: 'height', name: 'By height', k: { by: 'height', edge: 40 } },
		{ id: 'rubble', name: 'Rubble heights', k: { by: 'height', top: 60, ct: 10, edge: 40, amb: 140 } },
		{ id: 'paper', name: 'Paper model', k: { cb: 'ffffff', ca: 'fff3df', amb: 140, edge: 70, bg: 'white' } },
		{ id: 'blueprint', name: 'Blueprint', k: { cb: '1d4f91', ca: '1d4f91', mat: 'flat', edge: 85, ec: 'light', bg: 'navy', gnd: 0 } },
		{ id: 'night', name: 'Night', k: { cb: '8fb4e8', ca: 'ffb86b', al: 24, amb: 45, sun: 120, edge: 30, bg: 'black' } }
	];
	M.usePreset = function (k, id) {
		var p = M.PRESETS.filter(function (x) { return x.id === id; })[0]; if (!p) return M.cleanLook(k);
		var o = {}; for (var n in p.k) o[n] = p.k[n]; M.KEEP.forEach(function (n) { o[n] = k[n]; }); return M.cleanLook(o);
	};
	M.presetOf = function (k) { var a = M.encodeLook(k), r = M.PRESETS.filter(function (p) { return M.encodeLook(M.usePreset(k, p.id)) === a; })[0]; return r ? r.id : ''; };
	// colour scales, low to high (six colours each)
	M.RAMPS = {
		rain: ['3b4cc0', '2f9be0', '35c98d', 'c9e04a', 'fca637', 'c5261d'],
		viridis: ['440154', '414487', '2a788e', '22a884', '7ad151', 'fde725'],
		heat: ['2a0a3c', '6d1a6e', 'b5365f', 'e8604c', 'fca55d', 'fcf3b0'],
		grey: ['2b2f36', '555b65', '7f8691', 'a7adb6', 'd0d4da', 'ffffff']
	};
	// Towards the sun: az = compass degrees clockwise from the top of the model, al = degrees above the horizon (x east, y up, z south)
	M.sunDir = function (az, al) { var a = az * Math.PI / 180, e = al * Math.PI / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; };
	M.compass = function (az) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((az % 360) + 360) % 360) / 45) % 8]; };
	// Screen pixels per CSS pixel: sharp, but never more than maxPx pixels in all (a huge high-DPI window can cost the graphics memory) nor maxSide a side
	M.pixelRatio = function (w, h, dpr, maxPx, maxSide) {
		var r = Math.min(dpr || 1, 2, Math.sqrt(maxPx / Math.max(1, w * h)), maxSide / Math.max(1, w), maxSide / Math.max(1, h));
		return Math.max(0.25, r);
	};
	// The brightness / contrast sliders for a saved picture: the same sums as the CSS filter brightness() contrast() on the page
	M.toneLut = function (bri, con) {
		var t = new Uint8ClampedArray(256); for (var i = 0; i < 256; i++) { var v = Math.min(1, i / 255 * bri / 100); t[i] = Math.round((((v - 0.5) * con / 100) + 0.5) * 255); } return t;
	};
	// settings kept in localStorage / the link
	M.cleanState = function (s) {
		s = s && typeof s === 'object' ? s : {};
		var o = {};
		o.b = M.byId(s.b) && M.byId(s.b).side === 'before' ? s.b : M.DEF.before;
		o.a = M.byId(s.a) && M.byId(s.a).side === 'after' ? s.a : M.DEF.after;
		o.mode = M.MODES.indexOf(s.mode) >= 0 ? s.mode : 'wipe';
		o.w = isFinite(+s.w) ? M.clamp(+s.w, 0.02, 0.98) : 0.5;
		o.u = s.u === 'ft' ? 'ft' : 'm';
		o.lab = s.lab !== false; o.spin = !!s.spin; o.sh = s.sh !== false; o.nomenu = !!s.nomenu; o.look = !!s.look; o.lside = s.lside === 'l' ? 'l' : 'r';
		o.k = M.cleanLook(s.k);
		return o;
	};
	M.toQuery = function (s) { var k = M.encodeLook(s.k); return '?b=' + s.b + '&a=' + s.a + '&mode=' + s.mode + (k ? '&look=' + k : ''); };
	M.fromQuery = function (q) {
		var o = {}; String(q || '').replace(/^\?/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) o[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
		var r = {}; if (o.b) r.b = o.b; if (o.a) r.a = o.a; if (o.mode) r.mode = o.mode; if (o.look) r.k = M.decodeLook(o.look); return r;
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
	var card = $('w3-card'), stage = $('w3-stage'), cv = $('w3-cv'), note = $('w3-note'), read = $('w3-read');
	var T, OC, GLTF, MOD = {}, three = {}, ready = false, dirty = true, lost = false;
	function say(t) { note.textContent = t || ''; note.hidden = !t; }

	// ---------- controls (HTML) ----------
	function fillSel(sel, side) { sel.innerHTML = L.ofSide(side).map(function (m) { return '<option value="' + m.id + '">' + esc(m.name) + '</option>'; }).join(''); }
	fillSel($('w3-b'), 'before'); fillSel($('w3-a'), 'after');
	function syncUi() {
		$('w3-b').value = S.b; $('w3-a').value = S.a;
		Array.prototype.forEach.call(root.querySelectorAll('[data-mode]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)); });
		Array.prototype.forEach.call(root.querySelectorAll('[data-u]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.u === S.u)); });
		$('w3-lab').checked = S.lab; $('w3-spin').checked = S.spin;
		$('w3-wipe').hidden = S.mode !== 'wipe';
		$('w3-sidelab').hidden = S.mode !== 'side';
		putWipe();
		var b = L.byId(S.b), a = L.byId(S.a);
		$('w3-about').innerHTML = '<p><b class="w3-kb">Before</b> ' + esc(b.desc) + '</p><p><b class="w3-ka">After</b> ' + esc(a.desc) + '</p>';
		$('w3-wl').textContent = b.short; $('w3-wr').textContent = a.short;
		$('w3-sl').innerHTML = '<b>Before: ' + esc(b.short) + '</b>'; $('w3-sr').innerHTML = '<b>After: ' + esc(a.short) + '</b>';
	}
	function putWipe() { var h = $('w3-wipe'); h.style.left = (S.w * 100) + '%'; h.setAttribute('aria-valuenow', Math.round(S.w * 100)); }
	$('w3-b').addEventListener('change', function () { S.b = this.value; save(); syncUi(); show(); });
	$('w3-a').addEventListener('change', function () { S.a = this.value; save(); syncUi(); show(); });
	root.addEventListener('click', function (e) {
		var m = e.target.closest('[data-mode]'), u = e.target.closest('[data-u]'), v = e.target.closest('[data-view]'), act = e.target.closest('[data-act]');
		if (m) { S.mode = m.dataset.mode; save(); syncUi(); show(); }
		if (u) { S.u = u.dataset.u; save(); syncUi(); legend(); lookUi(); drawMeasure(); }
		if (v && ready) view(v.dataset.view);
		if (act) {
			var w = act.dataset.act;
			if (w === 'measure') { measuring = !measuring; act.setAttribute('aria-pressed', String(measuring)); stage.classList.toggle('w3-meas', measuring); say(''); if (!measuring) clearMeasure(); else { say('Click two points on the models to measure between them.'); setTimeout(function () { if (note.textContent.indexOf('Click two') === 0) say(''); }, 2500); } }
			if (w === 'look') openLook(!S.look);
			if (w === 'fold') fold(!S.nomenu);
			if (w === 'close' && panel) panel.fill.click();
			if (w === 'clear') clearMeasure();
			if (w === 'png') png();
			if (w === 'link') copyLink();
		}
	});
	$('w3-lab').addEventListener('change', function () { S.lab = this.checked; save(); dirty = true; });
	$('w3-spin').addEventListener('change', function () { S.spin = this.checked; save(); if (three.ctl) three.ctl.autoRotate = S.spin; dirty = true; });
	document.addEventListener('keydown', function (e) {
		if (!ready || e.target.closest('input,select,textarea,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
		var r = root.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
		var k = e.key.toLowerCase();
		if (k === 'b') { S.mode = S.mode === 'before' ? 'after' : 'before'; save(); syncUi(); show(); e.preventDefault(); }
		if (k === 'w') { S.mode = 'wipe'; save(); syncUi(); show(); }
		if (k === 'g') { S.mode = 'ghost'; save(); syncUi(); show(); }
		if (k === 'm') root.querySelector('[data-act=measure]').click();
		if (k === 'r') view('home');
		if (k === 'l') openLook(!S.look);
		if (k === 'h' && filled()) fold(!S.nomenu);
	});

	// wipe handle
	(function () {
		var h = $('w3-wipe'), drag = false;
		function set(cx) { var r = stage.getBoundingClientRect(); S.w = L.clamp((cx - r.left) / r.width, 0.02, 0.98); putWipe(); dirty = true; }
		h.addEventListener('pointerdown', function (e) { drag = true; h.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); });
		h.addEventListener('pointermove', function (e) { if (drag) set(e.clientX); });
		['pointerup', 'pointercancel'].forEach(function (n) { h.addEventListener(n, function () { if (drag) { drag = false; save(); } }); });
		h.addEventListener('keydown', function (e) {
			var d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!d) return;
			S.w = L.clamp(S.w + d * (e.shiftKey ? 0.1 : 0.02), 0.02, 0.98); putWipe(); save(); dirty = true; e.preventDefault();
		});
	})();

	// ---------- three.js ----------
	function imp(u) { return (new Function('u', 'return import(u)'))(u); }
	function dark() { return document.body.classList.contains('dark-mode'); }
	function lin(hex) { var c = new T.Color('#' + hex); return new T.Vector3(c.r, c.g, c.b); }
	function start() {
		say('Loading the 3D engine…');
		Promise.all([imp('three'), imp('three/addons/controls/OrbitControls.js'), imp('three/addons/loaders/GLTFLoader.js'), imp('three/addons/libs/meshopt_decoder.module.js'), imp('three-mesh-bvh')]).then(function (a) {
			T = a[0]; OC = a[1].OrbitControls; GLTF = new a[2].GLTFLoader(); GLTF.setMeshoptDecoder(a[3].MeshoptDecoder);
			var bvh = a[4]; T.BufferGeometry.prototype.computeBoundsTree = bvh.computeBoundsTree; T.Mesh.prototype.raycast = bvh.acceleratedRaycast;
			init(); ready = true; applyLook(); syncUi(); show(); loop();
		}).catch(function (e) { console.warn(e); say('Could not load the 3D view (' + e.message + '). Check your connection and that WebGL is on in your browser, then reload.'); });
	}
	/* One material per side (and its see-through helpers). Height colours, contour lines and "flat colour" are small additions to three's own shader. */
	var U = {};
	function sideMat(side) {
		var m = new T.MeshStandardMaterial({ roughness: 0.85, metalness: 0.03, flatShading: true, clipShadows: true, shadowSide: T.BackSide });
		m.onBeforeCompile = function (sh) {
			for (var k in U) sh.uniforms[k] = U[k];
			sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHt; uniform float uEx;')
				.replace('#include <project_vertex>', '#include <project_vertex>\nvHt = (modelMatrix * vec4(transformed, 1.0)).y / uEx;');
			sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHt; uniform float uBy; uniform float uTop; uniform float uCt; uniform float uLit; uniform vec3 uRamp[6];')
				.replace('#include <color_fragment>', '#include <color_fragment>\n' +
					'if (uBy > 0.5) { float hh = clamp(vHt / uTop, 0.0, 1.0) * 5.0; vec3 hc = uRamp[0]; for (int i = 0; i < 5; i++) hc = mix(hc, uRamp[i + 1], clamp(hh - float(i), 0.0, 1.0)); diffuseColor.rgb = hc; }\n' +
					// lines at every uCt metres: thin on slopes, none on flat roofs, faded where they would run together
					'if (uCt > 0.5) { float q = vHt / uCt, fw = fwidth(q); if (vHt > uCt * 0.5) { float ln = 1.0 - clamp(abs(fract(q - 0.5) - 0.5) / max(fw, 1e-5) - 0.2, 0.0, 1.0); ln *= smoothstep(0.0, 0.004, fw) * (1.0 - smoothstep(0.35, 0.9, fw)); diffuseColor.rgb *= 1.0 - 0.75 * ln; } }')
				.replace('#include <opaque_fragment>', 'outgoingLight = mix(diffuseColor.rgb, outgoingLight, uLit);\n#include <opaque_fragment>');
		};
		return {
			main: m,
			pre: new T.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
			wire: new T.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.3, depthWrite: false })
		};
	}
	function maxPixels() { return matchMedia('(pointer: coarse)').matches ? 4.5e6 : 11e6; }
	/* The renderer, its mouse / touch controls and the outline pass. Runs again on a fresh canvas when a lost graphics context does not come back. */
	function makeRenderer() {
		var r = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
		r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
		three.r = r; three.maxSide = Math.min(r.capabilities.maxTextureSize, r.getContext().getParameter(r.getContext().MAX_RENDERBUFFER_SIZE) || 4096); three.rt = null;
		var old = three.ctl, ctl = new OC(three.cam, cv);
		ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.maxPolarAngle = Math.PI * 0.62; ctl.minDistance = 40; ctl.maxDistance = 4500; ctl.autoRotateSpeed = 0.6; ctl.autoRotate = S.spin;
		if (old) { ctl.target.copy(old.target); old.dispose(); }
		ctl.addEventListener('change', function () { dirty = true; }); ctl.addEventListener('start', function () { curView = ''; });
		three.ctl = ctl;
		cv.addEventListener('webglcontextlost', onLost); cv.addEventListener('webglcontextrestored', onRestored);
		pointer();
	}
	/* Graphics memory can be taken away at any time (sleep, a driver reset, many 3D tabs): say so, draw again when it comes back, else start a new canvas. */
	var lostT = 0;
	function onLost(e) {
		e.preventDefault(); if (e.target !== cv) return;
		lost = true; say('The browser paused the 3D picture. Bringing it back…');
		clearTimeout(lostT); lostT = setTimeout(rebuild, 2500);
	}
	function onRestored(e) {
		if (e.target !== cv) return;
		clearTimeout(lostT); lost = false; three.rt = null; say(''); three.r.shadowMap.needsUpdate = true; resize(true);
	}
	function rebuild() {
		if (!lost) return;
		if (document.hidden) { lostT = setTimeout(rebuild, 1500); return; }
		var o = cv, n = cv.cloneNode(false);
		o.removeEventListener('webglcontextlost', onLost); o.removeEventListener('webglcontextrestored', onRestored);
		try { three.r.dispose(); } catch (e) {}
		o.parentNode.replaceChild(n, o); cv = n;
		try { makeRenderer(); lost = false; say(''); three.r.shadowMap.needsUpdate = true; applyLook(); resize(true); }
		catch (e) { console.warn(e); say('The browser took the graphics memory away. Close other heavy tabs and reload this page.'); }
	}
	function init() {
		var sc = new T.Scene(); sc.background = new T.Color(0xdfe6ee); sc.fog = new T.Fog(0xdfe6ee, 1800, 4200);
		U.uEx = { value: 1 }; U.uBy = { value: 0 }; U.uTop = { value: 420 }; U.uCt = { value: 0 }; U.uLit = { value: 1 }; U.uRamp = { value: L.RAMPS.rain.map(lin) };
		var hemi = new T.HemisphereLight(0xffffff, 0x556070, 1.5); sc.add(hemi);
		var sun = new T.DirectionalLight(0xfff4e0, 2.2); sun.castShadow = S.sh;
		sun.shadow.mapSize.set(2048, 2048); var c = sun.shadow.camera; c.left = c.bottom = -650; c.right = c.top = 650; c.near = 50; c.far = 3600; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
		sc.add(sun);
		var gnd = new T.Mesh(new T.CircleGeometry(12000, 64), new T.MeshStandardMaterial({ color: 0x8b939c, roughness: 1 })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -0.6; gnd.receiveShadow = true; sc.add(gnd);
		var line = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xffd400, depthTest: false, transparent: true })); line.renderOrder = 10; line.frustumCulled = false; sc.add(line);
		var dots = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: 0xffd400, size: 9, sizeAttenuation: false, depthTest: false, transparent: true })); dots.renderOrder = 11; dots.frustumCulled = false; sc.add(dots);
		three = { sc: sc, cam: new T.PerspectiveCamera(40, 1, 5, 14000), hemi: hemi, sun: sun, gnd: gnd, mats: { before: sideMat('before'), after: sideMat('after') }, line: line, dots: dots,
			plane: new T.Plane(), plane2: new T.Plane(), hi: new T.Plane(new T.Vector3(0, -1, 0), 0), lo: new T.Plane(new T.Vector3(0, 1, 0), 0), ray: new T.Raycaster() };
		makeRenderer(); resize(true); view('home', true);
		new ResizeObserver(function () { resize(); }).observe(stage);
		window.addEventListener('resize', function () { resize(); });                 // also a move to a screen with another pixel density
		document.addEventListener('visibilitychange', function () { if (!document.hidden) { resize(); dirty = true; } });
		var was = dark(); new MutationObserver(function () { if (was !== dark()) { was = dark(); applyLook(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
	}
	/* Changing a canvas's size empties it, so the new picture is drawn in the same moment: no black flash while a window or panel is dragged. */
	function resize(force) {
		if (!three.r || lost) return; var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
		var pr = L.pixelRatio(w, h, devicePixelRatio, maxPixels(), three.maxSide), k = w + 'x' + h + '@' + pr;
		if (k === three.size && !force) return;
		three.size = k; three.r.setPixelRatio(pr); three.r.setSize(w, h, false); three.cam.aspect = w / h; three.cam.updateProjectionMatrix();
		if (curView && !S.spin) view(curView, true);
		dirty = true; if (ready) { dirty = false; render(); }
	}
	/* The camera may look up from low down, but never goes under the street */
	function above() { var c = three.cam; if (c.position.y < 6) { c.position.y = 6; c.lookAt(three.ctl.target); } }
	var curView = 'home', flyN = 0;
	function view(v, now) {
		var cam = three.cam, ctl = three.ctl, p, t = new T.Vector3(0, 110, 0), n = ++flyN;
		if (v === 'top') p = new T.Vector3(0, 1300, 1);
		else if (v === 'street') { p = new T.Vector3(-420, 25, 520); t.set(0, 140, 0); }
		else if (v === 'north') p = new T.Vector3(0, 520, -1150);
		else p = new T.Vector3(-820, 700, 980);
		// a narrow picture (a phone, or half of Side by side) needs more distance to fit the model's width
		var asp = stage.clientWidth / stage.clientHeight / (S.mode === 'side' ? 2 : 1), k = L.clamp(0.98 / asp, 1, v === 'street' ? 1.5 : 2.6);
		p.sub(t).multiplyScalar(k).add(t); if (v === 'street') p.y = 25;
		curView = v;
		if (now) { cam.position.copy(p); ctl.target.copy(t); ctl.update(); dirty = true; return; }
		var p0 = cam.position.clone(), t0 = ctl.target.clone(), t1 = performance.now();
		(function step() { if (n !== flyN || curView !== v) return; var k = Math.min(1, (performance.now() - t1) / 650), e = k * k * (3 - 2 * k); cam.position.lerpVectors(p0, p, e); ctl.target.lerpVectors(t0, t, e); ctl.update(); dirty = true; if (k < 1) requestAnimationFrame(step); })();
	}
	function turn(dx, dy, zoom) {
		var cam = three.cam, t = three.ctl.target, o = cam.position.clone().sub(t), s = new T.Spherical().setFromVector3(o);
		s.theta += dx; s.phi = L.clamp(s.phi + dy, 0.02, Math.PI * 0.62); s.radius = L.clamp(s.radius * (zoom || 1), 40, 4500);
		cam.position.setFromSpherical(s).add(t); curView = ''; three.ctl.update(); dirty = true;
	}

	// ---------- models ----------
	function load(id) {
		if (MOD[id]) return MOD[id].p;
		var rec = { obj: null }; MOD[id] = rec;
		rec.p = GLTF.loadAsync('/911-3d/models/' + id + '.glb?v=' + MV).then(function (g) {
			var grp = new T.Group(); grp.add(g.scene); rec.meshes = [];
			grp.traverse(function (c) { if (c.isMesh) rec.meshes.push(c); });
			var M = three.mats[L.byId(id).side];
			// helpers share the geometry: "pre" keeps a see-through model from showing its own back, "wire" draws the triangles over the surface
			rec.pre = []; rec.wire = [];
			rec.meshes.forEach(function (x) {
				x.geometry.computeBoundsTree(); x.receiveShadow = true; x.material = M.main;
				['pre', 'wire'].forEach(function (n) { var y = new T.Mesh(x.geometry, M[n]); y.position.copy(x.position); y.quaternion.copy(x.quaternion); y.scale.copy(x.scale); y.renderOrder = n === 'pre' ? 1 : 3; y.visible = false; x.parent.add(y); rec[n].push(y); });
			});
			grp.visible = false; three.sc.add(grp); rec.obj = grp;
			return rec;
		});
		rec.p.catch(function (e) { console.warn(e); delete MOD[id]; });
		return rec.p;
	}
	var showN = 0;
	function show() {
		if (!ready) return;
		var n = ++showN, need = [];
		if (S.mode !== 'after') need.push(S.b); if (S.mode !== 'before') need.push(S.a);
		if (curView && !S.spin) view(curView, true);
		sync();
		var waiting = need.filter(function (id) { return !MOD[id] || !MOD[id].obj; });
		if (!waiting.length) { say(''); return; }
		say('Loading ' + waiting.map(function (id) { return L.byId(id).short; }).join(' and ') + '…');
		Promise.all(need.map(load)).then(function () { if (n !== showN) return; say(''); sync(); }).catch(function (e) { if (n === showN) say('Could not load the model (' + (e && e.message || e) + '). Pick it again to retry.'); });
	}

	// ---------- the look ----------
	var cuts = [];
	/* Puts the state (mode, models, display settings) on the scene. Cheap: called on every change. */
	function sync() {
		if (!three.r) return;
		var K = S.k, ex = K.ex / 100, id;
		cuts = []; if (K.hi < L.HI_OFF) { three.hi.constant = K.hi * ex; cuts.push(three.hi); } if (K.lo > 0) { three.lo.constant = -K.lo * ex; cuts.push(three.lo); }
		['before', 'after'].forEach(function (sd) {
			var M = three.mats[sd], gh = S.mode === 'ghost' && K.gw === sd, m = M.main, c = cuts.concat(S.mode === 'wipe' ? [sd === 'before' ? three.plane2 : three.plane] : []);
			var side = cuts.length ? T.DoubleSide : T.FrontSide, over = K.mesh === 'over', only = K.mesh === 'only';
			if (m.transparent !== gh || m.side !== side || m.wireframe !== only) m.needsUpdate = true;
			m.clippingPlanes = M.pre.clippingPlanes = M.wire.clippingPlanes = c;
			m.side = M.pre.side = side; m.transparent = gh; m.opacity = gh ? K.gop / 100 : 1; m.depthWrite = !gh; m.wireframe = only;
			m.polygonOffset = over; m.polygonOffsetFactor = m.polygonOffsetUnits = over ? 1 : 0;
			m.color.set('#' + (sd === 'before' ? K.cb : K.ca)); m.roughness = K.mat === 'shiny' ? 0.32 : 0.85; m.metalness = K.mat === 'shiny' ? 0.35 : 0.03;
			var h = {}; new T.Color(m.color).getHSL(h, T.SRGBColorSpace); var lt = K.by === 'solid' ? h.l : 0.5;
			M.wire.color.set(lt < 0.42 ? 0xffffff : 0x0b1220); M.wire.opacity = (gh ? 0.12 : lt < 0.42 ? 0.45 : 0.3) * (L.byId(sd === 'before' ? S.b : S.a).tris > 1e5 ? 0.35 : 1);
			M.ghost = gh; M.over = over; M.only = only;
		});
		for (id in MOD) if (MOD[id].obj) {
			var sd = L.byId(id).side, M = three.mats[sd];
			MOD[id].obj.scale.y = ex; MOD[id].obj.visible = visible(id);
			MOD[id].meshes.forEach(function (x) { x.castShadow = !M.ghost; x.renderOrder = M.ghost ? 2 : 0; });
			MOD[id].pre.forEach(function (x) { x.visible = M.ghost && !M.only; }); MOD[id].wire.forEach(function (x) { x.visible = M.over; });
		}
		three.r.shadowMap.needsUpdate = true; dirty = true;
	}
	function visible(id) { return (id === S.b && S.mode !== 'after') || (id === S.a && S.mode !== 'before'); }
	var BGS = { sky: ['dfe6ee', '8b939c'], white: ['ffffff', 'e9ebee'], grey: ['8d949c', '7d848c'], black: ['000000', '15181c'], navy: ['0b2347', '0f2c58'] };
	function applyLook() {
		if (!three.r) return;
		var K = S.k, sun = three.sun, bg = K.bg === 'auto' ? (dark() ? ['10151c', '4a525c'] : BGS.sky) : K.bg === 'own' ? [K.bgc, ''] : BGS[K.bg];
		var c = new T.Color('#' + bg[0]); three.sc.background.copy(c); three.sc.fog.color.copy(c);
		three.gnd.material.color.copy(bg[1] ? new T.Color('#' + bg[1]) : c.clone().lerp(new T.Color(0x808890), 0.35)); three.gnd.visible = !!K.gnd;
		var ex = K.ex / 100, d = L.sunDir(K.az, K.al), R = 1200 * Math.max(1, ex * 0.7), e = Math.max(650, 480 * ex);
		sun.position.set(d[0] * R, d[1] * R, d[2] * R); sun.intensity = 2.2 * K.sun / 100; three.hemi.intensity = 1.5 * K.amb / 100; sun.castShadow = S.sh;
		var sh = sun.shadow.camera; if (sh.right !== e) { sh.left = sh.bottom = -e; sh.right = sh.top = e; sh.updateProjectionMatrix(); }
		U.uEx.value = ex; U.uBy.value = K.by === 'height' ? 1 : 0; U.uTop.value = K.top; U.uCt.value = K.ct; U.uLit.value = K.mat === 'flat' ? 0 : 1; U.uRamp.value = L.RAMPS[K.ramp].map(lin);
		var f = (K.bri !== 100 ? 'brightness(' + K.bri / 100 + ') ' : '') + (K.con !== 100 ? 'contrast(' + K.con / 100 + ')' : ''); cv.style.filter = f;
		sync(); legend(); drawMeasure();
	}
	function legend() {
		var el = $('w3-leg'), K = S.k, t = '';
		if (K.by === 'height') t += '<span class="w3-legb" style="background:linear-gradient(90deg,#' + L.RAMPS[K.ramp].join(',#') + ')"></span><span class="w3-legt"><i>0</i><i>' + L.fmtSet(K.top / 2, S.u) + '</i><i>' + L.fmtSet(K.top, S.u) + (K.top < 420 ? '+' : '') + '</i></span>';
		var b = []; if (K.ct) b.push('Lines every ' + L.fmtSet(K.ct, S.u)); if (K.hi < L.HI_OFF) b.push('cut above ' + L.fmtSet(K.hi, S.u)); if (K.lo) b.push('cut below ' + L.fmtSet(K.lo, S.u)); if (K.ex !== 100) b.push('heights stretched ×' + (K.ex / 100));
		if (b.length) t += '<span class="w3-legn">' + b.join(' · ') + '</span>';
		el.innerHTML = t; el.hidden = !t;
	}

	// ---------- drawing ----------
	function wipePlanes() {
		var cam = three.cam, x = S.w * 2 - 1; cam.updateMatrixWorld();
		var top = new T.Vector3(x, 1, 0.5).unproject(cam).sub(cam.position), bot = new T.Vector3(x, -1, 0.5).unproject(cam).sub(cam.position);
		var p = L.wipePlane(cam.position.toArray(), top.toArray(), bot.toArray());
		// right of the line = after; the sign is checked against the camera's right vector
		var right = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), n = new T.Vector3(p[0], p[1], p[2]), s = n.dot(right) >= 0 ? 1 : -1;
		three.plane.set(n.clone().multiplyScalar(s), p[3] * s);
		three.plane2.set(n.clone().multiplyScalar(-s), -p[3] * s);
	}
	/* Outlines: the picture is drawn into a buffer first, then every pixel that lies behind its neighbours is darkened ("eye-dome lighting",
	   the usual way to make LiDAR readable). Works for all models and modes at the same small cost; off = drawn straight to the screen. */
	function outline() {
		var sz = three.r.getDrawingBufferSize(new T.Vector2()), rt = three.rt;
		if (!rt || rt.width !== sz.x || rt.height !== sz.y) {
			if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
			rt = three.rt = new T.WebGLRenderTarget(sz.x, sz.y, { type: T.HalfFloatType, samples: sz.x * sz.y > 6e6 ? 2 : 4, depthTexture: new T.DepthTexture(sz.x, sz.y) });
		}
		if (!three.post) {
			var m = new T.ShaderMaterial({
				uniforms: { tC: { value: null }, tD: { value: null }, px: { value: new T.Vector2() }, k: { value: 0 }, wh: { value: 0 }, nf: { value: new T.Vector2() } }, depthTest: false, depthWrite: false,
				vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
				fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform highp sampler2D tD; uniform vec2 px; uniform float k; uniform float wh; uniform vec2 nf;\n' +
					'float ld(vec2 u) { float z = texture2D(tD, u).x; return log2(nf.x * nf.y / (nf.y - z * (nf.y - nf.x))); }\n' +
					'void main() { vec4 c = texture2D(tC, vUv); float d = ld(vUv), s = 0.0;\n' +
					'for (int i = 0; i < 8; i++) { float a = float(i) * 0.7853982; s += min(0.06, max(0.0, d - ld(vUv + vec2(cos(a), sin(a)) * px))); }\n' +
					'float e = exp(-s * k); gl_FragColor = vec4(mix(c.rgb * e, mix(vec3(0.62, 0.8, 1.0), c.rgb, e), wh), 1.0);\n#include <colorspace_fragment>\n}'
			});
			three.post = { m: m, sc: new T.Scene(), cam: new T.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
			var q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; three.post.sc.add(q);
		}
		var u = three.post.m.uniforms, w = 1.2 * three.r.getPixelRatio(); u.tC.value = rt.texture; u.tD.value = rt.depthTexture; u.px.value.set(w / sz.x, w / sz.y); u.k.value = S.k.edge / 100 * 22; u.wh.value = S.k.ec === 'light' ? 1 : 0; u.nf.value.set(three.cam.near, three.cam.far);
		return rt;
	}
	function render() {
		if (lost || !three.r) return;
		var r = three.r, cam = three.cam, w = stage.clientWidth, h = stage.clientHeight, rt = null;
		if (!w || !h) return; above();
		var far = cam.position.distanceTo(three.ctl.target); three.sc.fog.near = far + 900; three.sc.fog.far = far * 1.6 + 3200;
		if (S.k.edge > 0) rt = outline();
		r.setRenderTarget(rt);
		if (S.mode === 'side') {
			var vb = MOD[S.b] && MOD[S.b].obj, va = MOD[S.a] && MOD[S.a].obj;
			cam.aspect = (w / 2) / h; cam.updateProjectionMatrix();
			[0, 1].forEach(function (i) {
				if (vb) vb.visible = !i; if (va) va.visible = !!i;
				r.shadowMap.needsUpdate = true;                                            // each half has its own model, so its own shadows
				if (rt) { var X = Math.floor(rt.width / 2), W = i ? rt.width - X : X; rt.viewport.set(i ? X : 0, 0, W, rt.height); rt.scissor.set(i ? X : 0, 0, W, rt.height); rt.scissorTest = true; r.setRenderTarget(rt); }
				else { r.setScissorTest(true); r.setViewport(i ? w / 2 : 0, 0, w / 2, h); r.setScissor(i ? w / 2 : 0, 0, w / 2, h); }
				r.render(three.sc, cam);
			});
			if (vb) vb.visible = true; if (va) va.visible = true;
			if (rt) { rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height); rt.scissorTest = false; }
			r.setScissorTest(false); r.setViewport(0, 0, w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
		} else {
			if (S.mode === 'wipe') { wipePlanes(); if (S.sh) r.shadowMap.needsUpdate = true; }     // the line cuts the shadows too, and it moves with the camera
			r.render(three.sc, cam);
		}
		if (rt) { r.setRenderTarget(null); r.render(three.post.sc, three.post.cam); }
		pins(); measureLabel();
	}
	function loop() {
		requestAnimationFrame(loop);
		if (!three.ctl || lost) return;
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
			var pr = project(new T.Vector3(lb.x, (gone ? 40 : lb.h + 8) * S.k.ex / 100, lb.z));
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
			three.ray.intersectObject(it.m, false).sort(function (p, q) { return p.distance - q.distance; }).some(function (hh) {
				if (cuts.some(function (c) { return c.distanceToPoint(hh.point) < 0; })) return false;
				if (S.mode === 'wipe') { var pl = it.sd === 'after' ? three.plane : three.plane2; if (pl.distanceToPoint(hh.point) < 0) return false; }
				if (!best || hh.distance < best.distance) best = { distance: hh.distance, point: hh.point, sd: it.sd };
				return true;
			});
		});
		if (best) best.y = best.point.y / (S.k.ex / 100);                            // real height, also when heights are stretched
		return best;
	}
	var HINT = matchMedia('(pointer: coarse)').matches ? 'Tap a building for its height. One finger turns, two fingers move and zoom.' : 'Point at a building to see its height. Drag to turn, scroll to zoom, right-drag to move.';
	function hint() { read.textContent = HINT; read.classList.add('w3-hint'); }
	hint();
	function told(h) { if (h) { read.textContent = tell(h); read.classList.remove('w3-hint'); } else if (!read.classList.contains('w3-hint')) hint(); }
	function tell(h) { return (h.sd === 'before' ? 'Before' : 'After') + ': ' + L.fmtLen(h.y, 'both') + ' above the street' + (L.floors(h.y) ? ' · about ' + L.floors(h.y) + ' floors' : ''); }
	function pointer() {
		var down = null, last = 0;
		cv.addEventListener('pointerdown', function (e) { down = [e.clientX, e.clientY]; });
		cv.addEventListener('pointermove', function (e) {
			if (e.pointerType !== 'mouse' || e.buttons) return;
			var now = performance.now(); if (now - last < 70) return; last = now;
			var h = hitAt(e.clientX, e.clientY);
			told(h);
		});
		cv.addEventListener('pointerup', function (e) {
			if (!down || Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) > 5) { down = null; return; }
			down = null;
			var h = hitAt(e.clientX, e.clientY);
			if (!measuring) { if (h) told(h); return; }
			if (!h) return;
			if (mpts.length >= 2) mpts = [];
			var q = h.point.clone(); q.y = h.y; mpts.push(q); drawMeasure();
		});
		cv.addEventListener('keydown', function (e) {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			var k = e.key, st = e.shiftKey ? 0.3 : 0.08;
			if (k === 'ArrowLeft') turn(-st, 0); else if (k === 'ArrowRight') turn(st, 0); else if (k === 'ArrowUp') turn(0, -st); else if (k === 'ArrowDown') turn(0, st);
			else if (k === '+' || k === '=') turn(0, 0, 0.88); else if (k === '-' || k === '_') turn(0, 0, 1.14); else return;
			e.preventDefault();
		});
	}
	function drawMeasure() {
		if (!three.line) return;
		var a = mpts.map(function (p) { return [p.x, p.y, p.z]; }), ex = S.k.ex / 100, flat = [].concat.apply([], a.map(function (p) { return [p[0], p[1] * ex, p[2]]; }));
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
		var mid = mpts[0].clone().add(mpts[1]).multiplyScalar(0.5); mid.y *= S.k.ex / 100; var pr = project(mid);
		el.hidden = !pr.ok; el.textContent = L.fmtLen(mpts[0].distanceTo(mpts[1]), S.u);
		el.style.transform = 'translate(' + Math.round(pr.x) + 'px,' + Math.round(pr.y) + 'px)';
	}
	function clearMeasure() { mpts = []; drawMeasure(); }

	// ---------- picture + link ----------
	/* The saved picture = the 3D view with the brightness / contrast of the page, plus the labels and the wipe line that lie over it */
	function snap() {
		if (!ready || lost) return null; render();
		var W = cv.width, H = cv.height, c = document.createElement('canvas'), f = W / stage.clientWidth, x; c.width = W; c.height = H; x = c.getContext('2d'); x.drawImage(cv, 0, 0);
		if (S.k.bri !== 100 || S.k.con !== 100) { var d = x.getImageData(0, 0, W, H), a = d.data, t = L.toneLut(S.k.bri, S.k.con); for (var i = 0; i < a.length; i += 4) { a[i] = t[a[i]]; a[i + 1] = t[a[i + 1]]; a[i + 2] = t[a[i + 2]]; } x.putImageData(d, 0, 0); }
		var R0 = stage.getBoundingClientRect();
		if (S.mode === 'wipe') { x.fillStyle = '#ffd400'; x.fillRect(S.w * W - f, 0, 2 * f, H); }
		if (S.mode === 'side') { x.fillStyle = 'rgba(128,128,128,.7)'; x.fillRect(W / 2 - f / 2, 0, f, H); }
		Array.prototype.forEach.call(stage.querySelectorAll('.w3-pin,.w3-mlab,.w3-wl,.w3-wr,.w3-sidelab b,.w3-legn'), function (el) {
			var r = el.getBoundingClientRect(); if (!r.width || !el.textContent) return;
			var cs = getComputedStyle(el), bg = cs.backgroundColor, tx = el.textContent, X = (r.left - R0.left) * f, Y = (r.top - R0.top) * f, hh = r.height * f, ww = r.width * f;
			if (el.matches('.w3-wl,.w3-wr,.w3-sidelab b')) Y = 10 * f;
			x.font = '700 ' + parseFloat(cs.fontSize) * f + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
			if (el.matches('.w3-legn')) { bg = 'rgba(17,24,39,.82)'; ww = x.measureText(tx).width + 16 * f; X = W - ww - 10 * f; Y = H - hh * 1.4 - 10 * f; }
			x.fillStyle = bg; x.beginPath(); if (x.roundRect) x.roundRect(X, Y, ww, hh, 6 * f); else x.rect(X, Y, ww, hh); x.fill();
			x.fillStyle = el.matches('.w3-mlab') ? '#111' : '#fff'; x.fillText(tx, X + ww / 2, Y + hh / 2 + f);
		});
		return c;
	}
	function png() {
		var c = snap(); if (!c) return;
		c.toBlob(function (b) { if (!b) { say('The picture could not be made.'); return; } var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wtc-3d-' + S.mode + '.png'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }, 'image/png');
	}
	function copyLink() {
		var u = location.origin + location.pathname + L.toQuery(S);
		(navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { say('Link copied.'); setTimeout(function () { say(''); }, 1800); }, function () { prompt('Copy this link:', u); });
	}
	/* Fill window / Full screen: the picture takes the whole window and the menus lie over it (app.css, .w3-card.mes-pfill). The shared side column
	   (MESPanel's "stage" option) is not used: it needs the picture to be a direct child of the filled element. */
	var panel = window.MESPanel ? window.MESPanel.add(card, { bar: $('w3-vbtns'), remember: '911-3d', title: 'WTC 3D models', onChange: function () { menus(); resize(); setTimeout(resize, 60); } }) : null;
	panel = panel || card.__mesPanel;
	function filled() { return card.classList.contains('mes-pfill'); }
	function menus() { card.classList.toggle('w3-nomenu', !!S.nomenu); var h = filled() && !S.nomenu ? $('w3-menus').offsetHeight : 0; card.style.setProperty('--w3-mt', h + 'px'); }
	function fold(on) { S.nomenu = !!on; save(); menus(); }
	if (window.ResizeObserver) new ResizeObserver(menus).observe($('w3-menus'));

	// ---------- Display panel (over the picture) ----------
	var box = $('w3-look');
	function seg(k, name, list) { return '<div class="w3-lr"><span class="w3-ln">' + name + '</span><div class="w3-ls" role="group" aria-label="' + name + '">' + list.map(function (x) { return '<button type="button" data-k="' + k + '" data-v="' + x[0] + '"' + (x[2] ? ' title="' + x[2] + '"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div></div>'; }
	function rng(k, name, step, tip) { var r = L.LOOK[k]; return '<label class="w3-lr"' + (tip ? ' title="' + tip + '"' : '') + ' data-row="' + k + '"><span class="w3-ln">' + name + '</span><input type="range" data-k="' + k + '" min="' + r[1] + '" max="' + r[2] + '" step="' + step + '"><output data-o="' + k + '"></output></label>'; }
	function col(k, name) { return '<label class="w3-lc" data-row="' + k + '"><input type="color" data-k="' + k + '"> ' + name + '</label>'; }
	function chk(id, name) { return '<label class="w3-lc"><input type="checkbox" data-c="' + id + '"> ' + name + '</label>'; }
	function sec(id, name, h, open) { return '<details data-sec="' + id + '"' + (open ? ' open' : '') + '><summary>' + name + '</summary>' + h + '</details>'; }
	box.innerHTML = '<div class="w3-lh"><b>Display</b><button type="button" data-l="reset" title="Back to the normal look">↺ Reset</button><button type="button" data-l="side" title="Put this panel on the other side" aria-label="Put this panel on the other side">⇄</button><button type="button" data-act="look" title="Close (L)" aria-label="Close the display options">✕</button></div>' +
		'<div class="w3-lp" role="group" aria-label="Ready-made looks">' + L.PRESETS.map(function (p) { return '<button type="button" data-p="' + p.id + '">' + p.name + '</button>'; }).join('') + '</div>' +
		sec('col', 'Colours', '<div class="w3-lr">' + col('cb', 'Before') + col('ca', 'After') + '</div>' + seg('by', 'Colour by', [['solid', 'Model'], ['height', 'Height']]) +
			seg('ramp', 'Scale', [['rain', 'Rainbow'], ['viridis', 'Viridis'], ['heat', 'Heat'], ['grey', 'Grey']]) + rng('top', 'Scale top', 5, 'Lower it to spread the colours over the rubble') + seg('ct', 'Height lines', [[0, 'Off'], [2, '2 m'], [5, '5'], [10, '10'], [25, '25'], [50, '50 m']]), true) +
		sec('surf', 'Surface', seg('mat', 'Surface', [['matte', 'Matte'], ['shiny', 'Shiny'], ['flat', 'Flat colour', 'No light and shade']]) + rng('edge', 'Outlines', 1, 'Draws edges and steps in height') + seg('ec', 'Outline', [['dark', 'Dark'], ['light', 'Light']]) + seg('mesh', 'Mesh lines', [['off', 'Off'], ['over', 'On top'], ['only', 'Lines only']]), true) +
		sec('light', 'Light', rng('az', 'From', 5, 'Direction the light comes from') + rng('al', 'Height', 1, 'Low = long shadows') + rng('sun', 'Sunlight', 5) + rng('amb', 'Shade', 5, 'How bright the side away from the sun is') + '<div class="w3-lr">' + chk('sh', 'Shadows') + '</div>') +
		sec('pic', 'Picture and background', rng('bri', 'Brightness', 1) + rng('con', 'Contrast', 1) + seg('bg', 'Background', [['auto', 'Auto', 'Follows the light / dark page'], ['sky', 'Sky'], ['white', 'White'], ['grey', 'Grey'], ['black', 'Black'], ['navy', 'Navy'], ['own', 'Own']]) + '<div class="w3-lr">' + col('bgc', 'Own colour') + chk('gnd', 'Ground') + '</div>') +
		sec('cut', 'Cut and stretch', rng('hi', 'Hide above', 1, 'Cuts everything above this height') + rng('lo', 'Hide below', 1, 'Cuts everything below this height') + rng('ex', 'Stretch heights', 10, 'Makes small height differences easier to see; the heights you read stay the real ones'), true) +
		sec('gh', 'Ghost', seg('gw', 'See-through', [['before', 'Before'], ['after', 'After']]) + rng('gop', 'Solidness', 1) + '<p class="w3-lt">Used by the 👻 Ghost view.</p>');
	function outText(k, v) {
		if (k === 'az') return L.compass(v) + ' ' + v + '°'; if (k === 'al') return v + '°'; if (k === 'ex') return '×' + v / 100;
		if (k === 'hi') return v >= L.HI_OFF ? 'Off' : L.fmtSet(v, S.u); if (k === 'lo') return v ? L.fmtSet(v, S.u) : 'Off'; if (k === 'top') return L.fmtSet(v, S.u);
		return v + '%';
	}
	function lookUi() {
		var K = S.k, on = L.presetOf(K);
		Array.prototype.forEach.call(box.querySelectorAll('[data-k]'), function (e) { var k = e.dataset.k; if (e.tagName === 'BUTTON') e.setAttribute('aria-pressed', String(String(K[k]) === e.dataset.v)); else if (document.activeElement !== e || String(e.value).replace('#', '') !== String(K[k])) e.value = (e.type === 'color' ? '#' : '') + K[k]; });
		Array.prototype.forEach.call(box.querySelectorAll('[data-o]'), function (e) { e.textContent = outText(e.dataset.o, K[e.dataset.o]); });
		Array.prototype.forEach.call(box.querySelectorAll('[data-p]'), function (e) { e.setAttribute('aria-pressed', String(e.dataset.p === on)); });
		Array.prototype.forEach.call(box.querySelectorAll('[data-c]'), function (e) { e.checked = e.dataset.c === 'sh' ? S.sh : !!K[e.dataset.c]; });
		Array.prototype.forEach.call(box.querySelectorAll('[data-row=top],[data-row=cb],[data-row=ca]'), function (e) { e.classList.toggle('w3-dim', (K.by === 'height') !== (e.dataset.row === 'top')); });
	}
	function setLook(k) { S.k = L.cleanLook(k); save(); lookUi(); applyLook(); }
	function setOne(n, v) { var k = {}; for (var x in S.k) k[x] = S.k[x]; k[n] = v; if (n === 'hi' && +v <= k.lo) k.lo = Math.max(0, +v - 2); if (n === 'lo' && +v >= k.hi) k.hi = +v + 2; if (n === 'bgc') k.bg = 'own'; if ((n === 'cb' || n === 'ca')) k.by = 'solid'; if (n === 'ramp' || n === 'top') k.by = 'height'; setLook(k); }
	box.addEventListener('input', function (e) { var k = e.target.dataset.k; if (k) setOne(k, e.target.value); });
	box.addEventListener('change', function (e) { var c = e.target.dataset.c; if (c === 'sh') { S.sh = e.target.checked; save(); applyLook(); } else if (c) setOne(c, e.target.checked ? 1 : 0); });
	box.addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		if (b.dataset.k) setOne(b.dataset.k, b.dataset.v);
		if (b.dataset.p) { S.sh = true; setLook(L.usePreset(S.k, b.dataset.p)); }
		if (b.dataset.l === 'reset') { S.sh = true; setLook({}); }
		if (b.dataset.l === 'side') { S.lside = S.lside === 'l' ? 'r' : 'l'; save(); openLook(true); }
	});
	function openLook(on) {
		S.look = !!on; save(); box.hidden = !on; stage.classList.toggle('w3-lookon', !!on); stage.classList.toggle('w3-lookl', S.lside === 'l');
		Array.prototype.forEach.call(root.querySelectorAll('button[data-act=look][aria-pressed]'), function (b) { b.setAttribute('aria-pressed', String(!!on)); });
	}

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

	syncUi(); lookUi(); legend(); openLook(S.look && innerWidth > 700); menus();
	window.MES911Debug = { S: S, three: function () { return three; }, render: function () { if (ready) render(); }, show: show, hit: hitAt, models: MOD, setOne: setOne, preset: function (id) { setLook(L.usePreset(S.k, id)); }, snap: snap, view: view };
	if (/[?&](b|a|mode|look)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
	start();
})();
