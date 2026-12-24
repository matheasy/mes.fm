/* MES Solstice & Seasons: page script. Needs MESSeason (lib.js), Astronomy Engine (pre_js), SXMap (space-shuttle map.js, js_parts)
 * and three.js 0.170.0 through the page's import map. Scene units: Sun at the origin, orbit radius ORB, Earth radius 1 (not to scale).
 * Ecliptic (x toward the March equinox, z = north ecliptic pole) maps to three's (x, z, -y). */
(function () {
	"use strict";
	var S = window.MESSeason, AE = window.Astronomy, root = document.getElementById("so");
	if (!S || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	var D2R = S.D2R, ORB = 11, NEAR = 2.6 /* a season Earth this close to the main one (radius 1 + 0.55 and the axes) is left out, so there are never two in one place */, KEY = "mes-solstice:v1";
	var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

	/* ---------- state ---------- */
	var st = { lat: 49.28, lon: -123.12, place: "Vancouver", tilt: S.TILT, cam: "over", speed: 86400, yw: "day",
		ex: 10, show: { ghosts: true, circles: true, axis: true, months: true, labels: true, pin: true, hud: true, stars: true, const: true, apsides: true } };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { for (var k in sv) if (k !== "show") st[k] = sv[k]; if (sv.show) for (var k2 in sv.show) st.show[k2] = sv.show[k2]; } } catch (e) {}
	st.tilt = S.TILT;                      // the what-if tilt is not kept between visits (only in share links)
	var t = Date.now(), tod = null, playing = false;
	var q = S.fromQuery(location.search);
	if (q.lat != null) { st.lat = q.lat; st.place = ""; }
	if (q.lon != null) st.lon = q.lon;
	if (q.tilt != null) st.tilt = q.tilt;
	if (q.d) { var p = q.d.split("-"); t = new Date(+p[0], +p[1] - 1, +p[2], 12).getTime(); }
	if (location.search) try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

	function localMid(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
	function todOf(ms) { return Math.round((ms - localMid(ms)) / 60000); }
	function fmtDate(ms, o) { return new Date(ms).toLocaleDateString(undefined, o || { year: "numeric", month: "short", day: "numeric" }); }
	function fmtTime(ms) { return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
	function tzName() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } }
	/* the moment that sets the Earth's spin: at fast speeds the time of day stays where the slider is */
	function rotT() { return tod == null ? t : localMid(t) + tod * 60000; }
	function sunNow() { return S.sun(t); }
	function declNow() { return S.decl(sunNow().lon, st.tilt); }

	/* ---------- events from Astronomy Engine ---------- */
	var evCache = {};
	function eventsOf(y) {
		if (evCache[y]) return evCache[y];
		var out = [];
		try {
			var s = AE.Seasons(y);
			out.push({ k: "mar", name: "March equinox", short: "Mar equinox", t: s.mar_equinox.date.getTime(), lam: 0 });
			out.push({ k: "jun", name: "June solstice", short: "Jun solstice", t: s.jun_solstice.date.getTime(), lam: 90 });
			out.push({ k: "sep", name: "September equinox", short: "Sep equinox", t: s.sep_equinox.date.getTime(), lam: 180 });
			out.push({ k: "dec", name: "December solstice", short: "Dec solstice", t: s.dec_solstice.date.getTime(), lam: 270 });
			var a = AE.SearchPlanetApsis(AE.Body.Earth, new Date(Date.UTC(y, 0, 1)));
			for (var i = 0; i < 3 && a; i++) {
				if (a.time.date.getUTCFullYear() === y) out.push({ k: a.kind === 0 ? "peri" : "aph", name: a.kind === 0 ? "Perihelion (closest to the Sun)" : "Aphelion (farthest from the Sun)", short: a.kind === 0 ? "Perihelion" : "Aphelion", t: a.time.date.getTime(), au: a.dist_au });
				a = AE.NextPlanetApsis(AE.Body.Earth, a);
			}
		} catch (e) {}
		out.sort(function (x, y2) { return x.t - y2.t; });
		return (evCache[y] = out);
	}
	var NOTE = {
		mar: "Sun overhead at the equator. Spring starts in the north, autumn in the south.",
		jun: "Sun overhead at the Tropic of Cancer. Longest day in the north, shortest in the south.",
		sep: "Sun overhead at the equator again. Autumn in the north, spring in the south.",
		dec: "Sun overhead at the Tropic of Capricorn. Shortest day in the north, longest in the south.",
		peri: "Closest to the Sun, in the northern winter: distance is not what makes seasons.",
		aph: "Farthest from the Sun, in the northern summer."
	};
	function untilText(ms) {
		var d = (ms - Date.now()) / 86400000;
		if (Math.abs(d) < 1) { var h = Math.round(Math.abs(d) * 24); return d > 0 ? "in " + h + " h" : h + " h ago"; }
		var n = Math.round(Math.abs(d)); return d > 0 ? "in " + n + " day" + (n === 1 ? "" : "s") : n + " day" + (n === 1 ? "" : "s") + " ago";
	}

	/* ---------- 3D ---------- */
	var THREE = null, V = null;
	function imp(u) { return new Function("u", "return import(u)")(u); }
	function makeView(T, OrbitControls) {
		var stage = $("so-3d"), v = {};
		var renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = T.SRGBColorSpace;
		var cv = renderer.domElement; cv.className = "so-canvas"; cv.tabIndex = 0;
		cv.setAttribute("aria-label", "3D view: the Sun in the middle and the Earth on its orbit, with its tilted axis. Drag to turn, wheel or pinch to zoom.");
		stage.insertBefore(cv, stage.firstChild);
		var scene = new T.Scene(), camera = new T.PerspectiveCamera(42, 16 / 9, 0.05, 3000);
		var controls = new OrbitControls(camera, cv); controls.enableDamping = true; controls.dampingFactor = 0.1; controls.minDistance = 2; controls.maxDistance = 120;
		v.renderer = renderer; v.scene = scene; v.camera = camera; v.controls = controls; v.canvas = cv;
		/* stars: the real ones (sky.json) are added by loadSky(); this group follows the camera so they stay infinitely far away */
		v.sky = new T.Group(); scene.add(v.sky);
		/* sun: limb darkening (edges darker and redder, like the real Sun) and faint granulation */
		v.sunU = { uT: { value: 0 } };
		var sunMat = new T.ShaderMaterial({ uniforms: v.sunU,
			vertexShader: "varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
			fragmentShader: "uniform float uT; varying vec3 vN; varying vec3 vP;" +
				"float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }" +
				"float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);" +
				" return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }" +
				"void main(){ float mu = clamp(vN.z, 0.0, 1.0); float limb = 1.0 - 0.34 * (1.0 - pow(mu, 0.5));" +
				" vec3 p = normalize(vP) * 9.0 + vec3(uT); float g = n3(p) * 0.6 + n3(p * 2.3) * 0.4;" +
				" vec3 core = vec3(1.0, 0.95, 0.78), edge = vec3(1.0, 0.6, 0.18);" +
				" vec3 c = min(vec3(1.0), mix(edge, core, pow(mu, 0.8)) * limb * (0.95 + 0.1 * g) * 1.04); gl_FragColor = vec4(c, 1.0); }" });
		scene.add(new T.Mesh(new T.SphereGeometry(1.7, 64, 48), sunMat));
		var gc = document.createElement("canvas"); gc.width = gc.height = 256; var gg = gc.getContext("2d"), gr = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
		gr.addColorStop(0, "rgba(255,222,160,0.65)"); gr.addColorStop(0.3, "rgba(255,196,110,0.26)"); gr.addColorStop(0.55, "rgba(255,160,80,0.07)"); gr.addColorStop(1, "rgba(255,140,60,0)"); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256);
		var glow = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(gc), blending: T.AdditiveBlending, depthWrite: false })); glow.scale.set(7.5, 7.5, 1); scene.add(glow);
		scene.add(new T.PointLight(0xffffff, 3.2, 0, 0)); scene.add(new T.AmbientLight(0x6070a0, 0.22));
		/* orbit + arrows */
		var orbit = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x9fb4e6, transparent: true, opacity: 0.7 })); scene.add(orbit); v.orbit = orbit;
		/* the real orbit (almost a circle) for comparison when the shape is stretched, and the line through perihelion and aphelion */
		v.trueOrbit = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0x9fb4e6, transparent: true, opacity: 0.3, dashSize: 0.35, gapSize: 0.3 })); scene.add(v.trueOrbit);
		v.apsLine = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xc9d3ea, transparent: true, opacity: 0.35, dashSize: 0.25, gapSize: 0.25 })); scene.add(v.apsLine);
		v.apsides = new T.Group(); scene.add(v.apsides);
		v.arrows = new T.Group(); scene.add(v.arrows);
		var earthMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 12, specular: 0x222833 });
		var ghostMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 6 });
		v.earthMat = earthMat; v.ghostMat = ghostMat;
		/* an Earth = group(position) > tilt(rotation.x = -tilt) > spin(rotation.y = sidereal angle) > globe */
		function earthBody(r, mat, extras) {
			var g = new T.Group(), tilt = new T.Group(), spin = new T.Group();
			g.add(tilt); tilt.add(spin); spin.add(new T.Mesh(new T.SphereGeometry(r, extras ? 96 : 48, extras ? 64 : 32), mat));
			var axis = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, -1.75 * r, 0), new T.Vector3(0, 1.75 * r, 0)]), new T.LineBasicMaterial({ color: 0xffffff }));
			tilt.add(axis);
			var cap = new T.Mesh(new T.ConeGeometry(0.06 * r, 0.2 * r, 12), new T.MeshBasicMaterial({ color: 0xff5a4f })); cap.position.y = 1.85 * r; tilt.add(cap);
			return { g: g, tilt: tilt, spin: spin, axis: axis, cap: cap, r: r };
		}
		var E = earthBody(1, earthMat, true); scene.add(E.g); v.E = E;
		/* straight up out of the orbit + the angle arc, on the main Earth */
		v.upLine = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(0, -1.6, 0), new T.Vector3(0, 1.6, 0)]), new T.LineDashedMaterial({ color: 0xfff1a8, dashSize: 0.12, gapSize: 0.09 }));
		v.upLine.computeLineDistances(); E.g.add(v.upLine);
		v.arc = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xfff1a8 })); E.g.add(v.arc);
		v.circles = new T.Group(); E.tilt.add(v.circles);
		/* subsolar point + your place */
		v.sunDot = new T.Mesh(new T.SphereGeometry(0.05, 12, 8), new T.MeshBasicMaterial({ color: 0xfff08a })); scene.add(v.sunDot);
		v.pin = new T.Group(); E.spin.add(v.pin);
		var pinHead = new T.Mesh(new T.SphereGeometry(0.04, 12, 8), new T.MeshBasicMaterial({ color: 0xff3b30 })); pinHead.position.y = 0.14; v.pin.add(pinHead);
		v.pin.add(new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.14, 6).translate(0, 0.07, 0), new T.MeshBasicMaterial({ color: 0xff3b30 })));
		/* the four season Earths */
		v.ghosts = [0, 90, 180, 270].map(function (lam) { var b = earthBody(0.55, ghostMat, false); b.lam = lam; scene.add(b.g); return b; });
		/* month ticks */
		v.months = new T.Group(); scene.add(v.months);
		function onResize() {
			var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
			renderer.setSize(w, h, false); cv.style.width = w + "px"; cv.style.height = h + "px"; camera.aspect = w / h; camera.updateProjectionMatrix(); v.dirty = true;
		}
		v.onResize = onResize;
		if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage); else window.addEventListener("resize", onResize);
		controls.addEventListener("change", function () { v.dirty = true; });
		onResize();
		return v;
	}
	function three(x, y, z) { return new THREE.Vector3(x, z, -y); }       // ecliptic -> three
	function earthPosAt(lam, r) { var a = lam * D2R; return three(-ORB * r * Math.cos(a), -ORB * r * Math.sin(a), 0); }
	/* where the Earth is drawn for a sun longitude on day n: the real angle (so the timing and Kepler's speed-up are real), the distance on an orbit stretched st.ex times */
	function posFor(lam, n, k) { return earthPosAt(lam, S.orbitR(lam, n, k || st.ex)); }
	function buildYearThings(year) {
		var nMid = S.days(Date.UTC(year, 6, 1)), pts = [], tp = [];
		for (var i = 0; i <= 360; i++) { pts.push(posFor(i, nMid)); tp.push(posFor(i, nMid, 1)); }
		V.orbit.geometry.dispose(); V.orbit.geometry = new THREE.BufferGeometry().setFromPoints(pts);
		V.trueOrbit.geometry.dispose(); V.trueOrbit.geometry = new THREE.BufferGeometry().setFromPoints(tp); V.trueOrbit.computeLineDistances();
		V.trueOrbit.visible = st.ex > 1;
		while (V.months.children.length) V.months.remove(V.months.children[0]);
		V.monthPos = [];
		for (var m = 0; m < 12; m++) {
			var s2 = S.sun(Date.UTC(year, m, 1, 12)), p0 = posFor(s2.lon, s2.n);
			var tick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p0.clone().multiplyScalar(0.985), p0.clone().multiplyScalar(1.03)]), new THREE.LineBasicMaterial({ color: 0x8fa6d8 }));
			V.months.add(tick); V.monthPos.push(p0.clone().multiplyScalar(1.09));
		}
		/* direction arrows: a glowing streak along the orbit that fades out behind, with a cone head */
		while (V.arrows.children.length) V.arrows.remove(V.arrows.children[0]);
		[30, 120, 210, 300].forEach(function (lam) {
			var cp = [], span = 16;
			for (var j = 0; j <= 16; j++) cp.push(posFor(lam + span * j / 16, nMid).add(new THREE.Vector3(0, 0.12, 0)));
			var curve = new THREE.CatmullRomCurve3(cp), seg = 48, rad = 7, geo = new THREE.TubeGeometry(curve, seg, 0.075, rad, false);
			var pos = geo.attributes.position, col = new Float32Array(pos.count * 4);
			for (var k = 0; k < pos.count; k++) {
				var f = Math.floor(k / (rad + 1)) / seg, w = Math.pow(f, 1.6);
				col[k * 4] = 0.55 + 0.45 * f; col[k * 4 + 1] = 0.82 + 0.18 * f; col[k * 4 + 2] = 1; col[k * 4 + 3] = w * 0.95;
			}
			geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
			var tail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
			var end = curve.getPoint(1), dir = curve.getTangent(1);
			var head = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 24), new THREE.MeshBasicMaterial({ color: 0xbfe3ff }));
			head.position.copy(end).add(dir.clone().multiplyScalar(0.26)); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
			var halo = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.86, 24), new THREE.MeshBasicMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.28, depthWrite: false }));
			halo.position.copy(head.position); halo.quaternion.copy(head.quaternion);
			V.arrows.add(tail, head, halo);
		});
		/* perihelion (early January) and aphelion (early July), and the line through them */
		while (V.apsides.children.length) V.apsides.remove(V.apsides.children[0]);
		V.apsPos = [];
		var ap = [];
		eventsOf(year).forEach(function (e) {
			if (e.k !== "peri" && e.k !== "aph") return;
			var se = S.sun(e.t), p = posFor(se.lon, se.n); ap.push(p);
			var dot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshBasicMaterial({ color: e.k === "peri" ? 0xff6b6b : 0x5aa9ff }));
			dot.position.copy(p); V.apsides.add(dot);
			V.apsPos.push({ k: e.k, p: p, e: e });
		});
		if (ap.length === 2) { V.apsLine.geometry.dispose(); V.apsLine.geometry = new THREE.BufferGeometry().setFromPoints(ap); V.apsLine.computeLineDistances(); }
		V.dirty = true;
	}
	/* the real sky: ~2,300 stars to magnitude 5.3 and the constellation lines (J2000; d3-celestial, Yale Bright Star catalogue) */
	var ZOD = { Ari: 1, Tau: 1, Gem: 1, Cnc: 1, Leo: 1, Vir: 1, Lib: 1, Sco: 1, Oph: 1, Sgr: 1, Cap: 1, Aqr: 1, Psc: 1 };
	function skyDir(raC, decC) { var e = S.eqToEcl(raC / 100, decC / 100); return three(e.x, e.y, e.z); }
	function loadSky() {
		fetch("/solstice/data/sky.json").then(function (r) { return r.json(); }).then(function (d) {
			var T = THREE, R = 500, s = d.s, nS = s.length / 4, pos = new Float32Array(nS * 3), col = new Float32Array(nS * 3), size = new Float32Array(nS);
			for (var i = 0; i < nS; i++) {
				var p = skyDir(s[i * 4], s[i * 4 + 1]).multiplyScalar(R), m = s[i * 4 + 2] / 100, bv = s[i * 4 + 3] / 100;
				pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
				var f = Math.max(0, Math.min(1, (bv + 0.3) / 1.9)), br = Math.max(0.35, Math.min(1, 1.15 - m * 0.13));
				col[i * 3] = (0.7 + 0.3 * Math.min(1, f * 2)) * br; col[i * 3 + 1] = (0.8 + 0.12 * Math.min(1, f * 2) - 0.25 * Math.max(0, f - 0.5)) * br; col[i * 3 + 2] = (1 - 0.55 * f) * br;
				size[i] = Math.max(1.3, 5.6 - 0.85 * m);
			}
			var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("scol", new T.BufferAttribute(col, 3)); g.setAttribute("size", new T.BufferAttribute(size, 1));
			var pr = Math.min(window.devicePixelRatio || 1, 2);
			var mat = new T.ShaderMaterial({ transparent: true, depthWrite: false,
				vertexShader: "attribute float size; attribute vec3 scol; varying vec3 vC; void main(){ vC = scol; gl_PointSize = size * " + pr.toFixed(2) + "; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
				fragmentShader: "varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, d); gl_FragColor = vec4(vC, a); }" });
			V.stars = new T.Points(g, mat); V.stars.frustumCulled = false; V.sky.add(V.stars);
			var lp = [];
			d.l.forEach(function (line) { for (var j = 2; j < line.length; j += 2) lp.push(skyDir(line[j - 2], line[j - 1]).multiplyScalar(R), skyDir(line[j], line[j + 1]).multiplyScalar(R)); });
			V.constLines = new T.LineSegments(new T.BufferGeometry().setFromPoints(lp), new T.LineBasicMaterial({ color: 0x6f86c9, transparent: true, opacity: 0.17, depthWrite: false }));
			V.constLines.frustumCulled = false; V.sky.add(V.constLines);
			V.zodiac = d.n.filter(function (x) { return ZOD[x[3]]; }).map(function (x) { return { name: x[0], id: x[3], dir: skyDir(x[1], x[2]).multiplyScalar(R) }; });
			updateScene(); V.dirty = true;
		}).catch(function () {});
	}
	function buildTilt() {
		var e = st.tilt * D2R;
		[V.E].concat(V.ghosts).forEach(function (b) { b.tilt.rotation.x = -e; });
		while (V.circles.children.length) V.circles.remove(V.circles.children[0]);
		var c = S.circles(st.tilt);
		[[0, 0xffffff, false], [c.tropicN, 0xffa94d, true], [c.tropicS, 0xffa94d, true], [c.arctic, 0x74c0fc, true], [c.antarctic, 0x74c0fc, true]].forEach(function (L) {
			if (Math.abs(L[0]) > 89.9 && L[0] !== 0) return;
			var pts = [], y = Math.sin(L[0] * D2R) * 1.006, r = Math.cos(L[0] * D2R) * 1.006;
			for (var i = 0; i <= 96; i++) { var a = i / 96 * Math.PI * 2; pts.push(new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a))); }
			var g = new THREE.BufferGeometry().setFromPoints(pts);
			var ln = new THREE.Line(g, L[2] ? new THREE.LineDashedMaterial({ color: L[1], dashSize: 0.06, gapSize: 0.04 }) : new THREE.LineBasicMaterial({ color: L[1] }));
			if (L[2]) ln.computeLineDistances(); V.circles.add(ln);
		});
		var ap = [];
		for (var i = 0; i <= 24; i++) { var a = e * i / 24; ap.push(new THREE.Vector3(0, Math.cos(a) * 1.4, -Math.sin(a) * 1.4)); }
		V.arc.geometry.dispose(); V.arc.geometry = new THREE.BufferGeometry().setFromPoints(ap);
		V.dirty = true;
	}
	function placePin() {
		var la = st.lat * D2R, lo = st.lon * D2R;
		V.pin.position.set(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
		V.pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V.pin.position.clone().normalize());
		V.dirty = true;
	}
	var camAngleLast = null;
	function setCam(c, keep) {
		st.cam = c; save();
		[].forEach.call($("so-cam").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-c") === c ? "true" : "false"); });
		if (!V) return;
		var ep = V.E.g.position, cam = V.camera, ct = V.controls, k = Math.max(1, 1.5 / (cam.aspect || 1.6));
		if (c === "over") { ct.target.set(0, 0, 0); cam.position.set(4 * k, 13.5 * k, 28 * k); }
		else if (c === "top") { ct.target.set(0, 0, 0); cam.position.set(0, 40 * k, 0.01); }
		else if (c === "sun") { ct.target.copy(ep); cam.position.copy(ep).add(ep.clone().normalize().multiplyScalar(-4.6)).add(new THREE.Vector3(0, 0.9, 0)); }
		else { ct.target.copy(ep); var tan = new THREE.Vector3(-ep.z, 0, ep.x).normalize(); cam.position.copy(ep).add(tan.multiplyScalar(6)).add(ep.clone().normalize().multiplyScalar(-3)).add(new THREE.Vector3(0, 2.6, 0)); }
		camAngleLast = Math.atan2(ep.z, ep.x); ct.update(); V.dirty = true;
	}
	var lastFrame = { key: "" };
	function updateScene() {
		if (!V) return;
		var s = sunNow(), ep = posFor(s.lon, s.n);
		V.E.g.position.copy(ep);
		V.E.spin.rotation.y = S.gmst(rotT()) * D2R;
		/* follow modes: carry the camera round with the Earth */
		var ang = Math.atan2(ep.z, ep.x);
		if (st.cam === "sun" || st.cam === "earth") {
			var off = V.camera.position.clone().sub(V.controls.target);
			if (camAngleLast != null) off.applyAxisAngle(new THREE.Vector3(0, 1, 0), -(ang - camAngleLast));
			V.controls.target.copy(ep); V.camera.position.copy(ep).add(off);
		}
		camAngleLast = ang;
		V.ghosts.forEach(function (b) { b.g.position.copy(posFor(b.lam, s.n)); b.near = Math.abs(S.wrap180(s.lon - b.lam)) < 90 && b.g.position.distanceTo(V.E.g.position) < NEAR; b.g.visible = st.show.ghosts && !b.near; b.axis.visible = b.cap.visible = st.show.axis; });
		var toSun = ep.clone().negate().normalize();
		V.sunDot.position.copy(ep).add(toSun.multiplyScalar(1.03));
		V.circles.visible = st.show.circles; V.E.axis.visible = V.E.cap.visible = V.upLine.visible = V.arc.visible = st.show.axis;
		V.months.visible = st.show.months; V.pin.visible = st.show.pin;
		V.sky.visible = st.show.stars !== false; if (V.constLines) V.constLines.visible = st.show.const !== false;
		V.apsides.visible = V.apsLine.visible = st.show.apsides !== false && !!(V.apsPos && V.apsPos.length === 2);
		V.dirty = true;
	}
	/* HTML labels projected onto the canvas */
	var labs = {};
	function lab(id, html, cls) {
		var el = labs[id];
		if (!el) { el = labs[id] = document.createElement("div"); el.className = "so-lab " + (cls || ""); $("so-labs").appendChild(el); }
		if (el.__h !== html) { el.innerHTML = html; el.__h = html; }
		return el;
	}
	function placeLab(el, p3, dx, dy) {
		var p = p3.clone().project(V.camera), w = V.canvas.clientWidth, h = V.canvas.clientHeight;
		if (p.z > 1 || p.x < -1.2 || p.x > 1.2 || p.y < -1.2 || p.y > 1.2) { el.style.display = "none"; return; }
		el.style.display = ""; el.style.transform = "translate(" + Math.round((p.x + 1) / 2 * w + (dx || 0)) + "px," + Math.round((1 - p.y) / 2 * h + (dy || 0)) + "px)";
	}
	function updateLabels() {
		var on = st.show.labels;
		$("so-labs").style.display = on ? "" : "none";
		if (!on) return;
		var y = new Date(t).getFullYear(), ev = eventsOf(y), byK = {}; ev.forEach(function (e) { byK[e.k] = e; });
		var south = { 0: "N: spring · S: autumn", 90: "N: summer · S: winter", 180: "N: autumn · S: spring", 270: "N: winter · S: summer" };
		var names = { 0: "mar", 90: "jun", 180: "sep", 270: "dec" };
		V.ghosts.forEach(function (b) {
			var e = byK[names[b.lam]], el = lab("g" + b.lam, "<b>" + (e ? esc(e.short) : "") + "</b><span>" + (e ? esc(fmtDate(e.t, { month: "short", day: "numeric" })) : "") + "</span><span>" + south[b.lam] + "</span>", "so-lab--g");
			if (!st.show.ghosts) { el.style.display = "none"; return; }
			if (b.near) { placeLab(el, V.E.g.position.clone().add(new THREE.Vector3(0, -2.1, 0))); return; }
			placeLab(el, b.g.position.clone().add(new THREE.Vector3(0, -1.25, 0)), 0, 0);
		});
		var down = new THREE.Vector3(0, -1, 0).applyQuaternion(V.camera.quaternion);
		placeLab(lab("sun", "Sun", "so-lab--sun"), down.clone().multiplyScalar(2.15), 0, 8);
		(V.apsPos || []).forEach(function (a) {
			var el = lab("ap" + a.k, "<b>" + (a.k === "peri" ? "Perihelion" : "Aphelion") + "</b><span>" + esc(fmtDate(a.e.t, { month: "short", day: "numeric" })) + " · " + (a.k === "peri" ? "closest" : "farthest") + "</span><span>" + (a.e.au * 149.598).toFixed(1) + " million km · " + S.orbitSpeed(a.e.au).toFixed(2) + " km/s</span>", "so-lab--ap so-lab--" + a.k);
			if (st.show.apsides === false || a.p.distanceTo(V.E.g.position) < 3.6) { el.style.display = "none"; return; }
			placeLab(el, a.p.clone().multiplyScalar(1.2), 0, 0);
		});
		(V.zodiac || []).forEach(function (z) {
			var el = lab("z" + z.id, esc(z.name), "so-lab--z");
			if (st.show.stars === false || st.show.const === false) { el.style.display = "none"; return; }
			placeLab(el, V.camera.position.clone().add(z.dir));
		});
		placeLab(lab("earth", "Earth", "so-lab--e"), V.E.g.position.clone().add(new THREE.Vector3(0, 2.55, 0)), 0, -6);
		var tl = lab("tilt", st.tilt.toFixed(st.tilt % 1 ? 1 : 0) + "°", "so-lab--t");
		if (st.show.axis) { var e2 = st.tilt * D2R / 2, lp = new THREE.Vector3(0.25, Math.cos(e2) * 1.2, -Math.sin(e2) * 1.2); placeLab(tl, V.E.g.position.clone().add(lp), 22, 0); } else tl.style.display = "none";
		(V.monthPos || []).forEach(function (p, i) { var el = lab("m" + i, MONTHS[i], "so-lab--m"); if (st.show.months) placeLab(el, p); else el.style.display = "none"; });
		tidyLabs();
	}
	/* labels never lie on top of each other: the important ones first, a crowded one shrinks to its name, then goes */
	var ORDER = ["earth", "g270", "g90", "g0", "g180", "sun", "apperi", "apaph", "tilt"];
	function tidyLabs() {
		var ids = ORDER.concat(Object.keys(labs).filter(function (k) { return ORDER.indexOf(k) < 0; })), took = [], on = [];
		ids.forEach(function (k) { var el = labs[k]; if (!el) return; el.classList.remove("is-short"); el.style.visibility = ""; if (el.style.display !== "none") on.push(el); });
		var free = function (r) { return took.every(function (q) { return r.right < q.left + 2 || r.left > q.right - 2 || r.bottom < q.top + 2 || r.top > q.bottom - 2; }); };
		var box = on.map(function (el) { return el.getBoundingClientRect(); });
		on.forEach(function (el, i) {
			var r = box[i];
			if (!free(r) && el.children.length > 1) { el.classList.add("is-short"); r = el.getBoundingClientRect(); }
			if (free(r)) took.push(r); else el.style.visibility = "hidden";
			el.classList.toggle("is-sun", el !== labs.sun && overSun(el.getBoundingClientRect()));
		});
	}
	/* a label in front of the bright Sun gets a dark plate, or its light text cannot be read */
	function overSun(r) {
		var c = V.canvas.getBoundingClientRect(), pt = function (v) { v.project(V.camera); return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height, v.z]; };
		var o = pt(new THREE.Vector3()), e = pt(new THREE.Vector3(0, 2, 0).applyQuaternion(V.camera.quaternion)), R = Math.hypot(e[0] - o[0], e[1] - o[1]);
		var dx = Math.max(r.left - o[0], 0, o[0] - r.right), dy = Math.max(r.top - o[1], 0, o[1] - r.bottom); return o[2] < 1 && dx * dx + dy * dy < R * R;
	}

	/* ---------- the readouts ---------- */
	function hud() {
		var el = $("so-hud"); $("so-hudw").hidden = !st.show.hud; $("so-hudon").hidden = !!st.show.hud; if (!st.show.hud) return;
		var s = sunNow(), d = declNow(), c = S.circles(st.tilt), north = S.seasonAt(s.lon), southS = S.seasonAt(s.lon, true);
		var where = Math.abs(d) < 0.3 ? "the equator" : S.fmtLat(d);
		if (Math.abs(Math.abs(d) - st.tilt) < 0.25 && st.tilt > 0.5) where += d > 0 ? " (Tropic of Cancer)" : " (Tropic of Capricorn)";
		var what = Math.abs(st.tilt - S.TILT) > 0.01 ? '<div class="so-hud-w">What if: tilt ' + st.tilt + "° (Earth's is 23.44°)</div>" : "";
		el.innerHTML = what + "<b>" + esc(fmtDate(t, { weekday: "short", year: "numeric", month: "short", day: "numeric" })) + " · " + esc(fmtTime(rotT())) + "</b>" +
			"<div>☀ Sun straight overhead at <b>" + where + "</b></div>" +
			"<div>North: <b>" + north + "</b> · South: <b>" + southS + "</b></div>" +
			"<div>Distance: " + s.r.toFixed(4) + " AU (" + (s.r * 149.598).toFixed(2) + " million km)</div>" +
			"<div>Speed: <b>" + S.orbitSpeed(s.r).toFixed(2) + " km/s</b> " + (s.r < 0.995 ? "(faster: near perihelion)" : s.r > 1.005 ? "(slower: near aphelion)" : "") + "</div>" +
			(sunConst() ? "<div>From Earth, the Sun is in front of <b>" + esc(sunConst()) + "</b></div>" : "") +
			(st.tilt > 0.5 ? '<div class="so-hud-k"><i class="so-k so-k--t"></i>Tropics ±' + c.tropicN.toFixed(1) + "° <i class=\"so-k so-k--a\"></i>Polar circles ±" + c.arctic.toFixed(1) + "°</div>" : "");
	}
	var constCache = { k: "", v: "" };
	function sunConst() {
		var k = Math.floor(t / 3600000); if (constCache.k === k) return constCache.v;
		var v = ""; try { var e = AE.Equator(AE.Body.Sun, new Date(t), new AE.Observer(0, 0, 0), false, true); v = AE.Constellation(e.ra, e.dec).name; } catch (x) {}
		constCache = { k: k, v: v }; return v;
	}
	function noteText() {
		var el = $("so-note"); if (!el) return;
		el.textContent = (st.ex > 1 ? "Orbit shape stretched ×" + st.ex + " so you can see it (dashed = the real, almost round orbit); dates and speeds are real. " : "") + "Sizes not to scale: the real Earth would be a speck 23,000 Earth-widths from the Sun.";
	}
	function stat(l, v, s, c) { return '<div class="tu-stat' + (c ? " " + c : "") + '"><div class="tu-stat__label">' + l + '</div><div class="tu-stat__value">' + v + '</div><div class="tu-stat__sub">' + s + "</div></div>"; }
	function here() {
		var s = sunNow(), d = declNow(), lat = st.lat;
		var dl = S.dayLength(lat, d), H = S.halfDay(lat, d), eq = S.eqTime(t), noonMin = 720 - eq;
		var na = S.noonAlt(lat, d), ins = S.insolation(lat, d, s.r);
		var dd = new Date(t), base = Date.UTC(dd.getFullYear(), dd.getMonth(), dd.getDate()), noonUTC = base + (720 - eq - st.lon * 4) * 60000;
		var ok = H > 0 && H < 180, rise = ok ? fmtTime(noonUTC - H * 240000) : "-", set = ok ? fmtTime(noonUTC + H * 240000) : "-";
		var srise = ok ? S.fmtClock(720 - H * 4) : "-", sset = ok ? S.fmtClock(720 + H * 4) : "-";
		var dJ = S.decl(90, st.tilt), dD = -dJ, longest = Math.max(S.dayLength(lat, dJ), S.dayLength(lat, dD)), shortest = Math.min(S.dayLength(lat, dJ), S.dayLength(lat, dD));
		$("so-tiles").className = "tu-stats so-tiles";
		$("so-tiles").innerHTML =
			stat("Day length", S.fmtHours(dl), "Longest " + S.fmtHours(longest).replace(/ \(.*/, "") + " · shortest " + S.fmtHours(shortest).replace(/ \(.*/, ""), "tu-stat--hero") +
			stat("Sunrise / sunset", ok ? rise + " – " + set : (H >= 180 ? "Up all day" : "Down all day"), ok ? "In your time zone (" + esc(tzName()) + "). Sun highest at " + esc(fmtTime(noonUTC)) + "; sundial time " + srise + " – " + sset : "No sunrise or sunset today") +
			stat("Noon sun height", (na > 0 ? na.toFixed(1) + "°" : "below the horizon"), na > 0 ? "A 1 m² beam spreads over " + S.spread(na).toFixed(2) + " m² of flat ground" : "Polar night: the sun stays down all day") +
			stat("Sunshine per m²", Math.round(ins) + " W/m²", "Daily average at the top of the air (" + (ins * 0.024).toFixed(1) + " kWh/m² a day)") +
			stat("Season here", S.seasonAt(s.lon, lat < 0), lat >= 0 ? "Northern half of the Earth" : "Southern half of the Earth");
		var note = "";
		if (Math.abs(lat) >= 90 - st.tilt - 0.83 && st.tilt > 0) note = "You are inside the polar circle: midnight sun around midsummer, polar night around midwinter.";
		else if (Math.abs(lat) <= st.tilt) note = "You are in the tropics: the sun is straight overhead at noon twice a year.";
		$("so-herenote").textContent = note;
	}

	/* ---------- SVG charts ---------- */
	function svg(w, h, body, label) { return '<svg viewBox="0 0 ' + w + " " + h + '" class="so-svg" role="img" aria-label="' + esc(label) + '">' + body + "</svg>"; }
	function sky() {
		var W = chartW("so-sky"), H = W < 600 ? 260 : 300, L = 44, R = 12, T = 14, B = 34, lat = st.lat, south = lat < 0;
		var centre = south ? 0 : 180;
		function X(az) { var a = ((az - centre + 180) % 360 + 360) % 360; return L + a / 360 * (W - L - R); }
		function Y(alt) { return T + (90 - alt) / 110 * (H - T - B); }
		var g = "";
		for (var a = -20; a <= 90; a += 10) g += '<line class="so-gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(a) + '" y2="' + Y(a) + '"/><text class="so-ax" x="' + (L - 6) + '" y="' + (Y(a) + 4) + '" text-anchor="end">' + a + "°</text>";
		g += '<rect class="so-ground" x="' + L + '" y="' + Y(0) + '" width="' + (W - L - R) + '" height="' + (Y(-20) - Y(0)) + '"/><line class="so-hor" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
		["N", "NE", "E", "SE", "S", "SW", "W", "NW"].forEach(function (n, i) { var x = X(i * 45); g += '<text class="so-ax" x="' + x + '" y="' + (H - 12) + '" text-anchor="middle">' + n + "</text>"; });
		function path(d, cls) {
			var pts = S.sunPath(lat, d, 5), out = "", prev = null;
			pts.forEach(function (p) { var x = X(p.az), y = Y(Math.max(p.alt, -22)); out += (prev == null || Math.abs(x - prev) > (W - L) / 2 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1); prev = x; });
			return '<path class="' + cls + '" d="' + out + '"/>';
		}
		var dJ = S.decl(90, st.tilt);
		g += path(dJ, "so-ref") + path(0, "so-ref so-ref--eq") + path(-dJ, "so-ref");
		var d = declNow(); g += path(d, "so-today");
		var p = S.altAz(lat, d, hourAngle());
		g += '<circle class="so-sundot" cx="' + X(p.az) + '" cy="' + Y(Math.max(p.alt, -20)) + '" r="7"/>';
		var na = S.noonAlt(lat, d);
		g += '<text class="so-lbl" x="' + (L + 8) + '" y="' + (T + 14) + '">Now: ' + (p.alt > 0 ? "sun " + p.alt.toFixed(1) + "° up, toward " + compass(p.az) : "sun below the horizon (" + p.alt.toFixed(1) + "°)") + "</text>";
		if (W >= 600) g += '<text class="so-lbl so-lbl--s" x="' + (W - R - 6) + '" y="' + (T + 14) + '" text-anchor="end">Dashed: solstices (top / bottom) and equinoxes · noon height today ' + (na > 0 ? na.toFixed(1) : "0") + "°</text>";
		$("so-sky").innerHTML = svg(W, H, g, "Chart of the sun's height through the day at your place");
	}
	/* sun's hour angle (deg) at your place now: apparent solar time minus noon */
	function hourAngle() { var r = rotT(), um = ((r % S.DAY) + S.DAY) % S.DAY / 60000; return S.wrap180((um + st.lon * 4 + S.eqTime(r) - 720) / 4); }
	function chartW(id) { var w = $(id).clientWidth || 720; return Math.max(340, Math.min(760, Math.round(w))); }
	function compass(az) { return ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(az / 45) % 8]; }
	function yearChart() {
		var W = chartW("so-year-ch"), H = W < 600 ? 230 : 260, L = 50, R = 14, T = 12, B = 30, y = new Date(t).getFullYear(), n = S.yearLen(y), lat = st.lat, w = st.yw;
		var series = S.yearSeries(y, function (dt) {
			var s = S.sun(dt), d = S.decl(s.lon, st.tilt);
			return w === "day" ? S.dayLength(lat, d) : w === "sun" ? S.insolation(lat, d, s.r) : w === "noon" ? S.noonAlt(lat, d) : s.r;
		}, 2);
		var lo, hi, unit, fmt;
		if (w === "day") { lo = 0; hi = 24; unit = "h"; fmt = function (v) { return v + " h"; }; }
		else if (w === "noon") { lo = Math.min(0, Math.floor(Math.min.apply(null, series) / 10) * 10); hi = 90; fmt = function (v) { return v + "°"; }; }
		else if (w === "sun") { lo = 0; hi = Math.max(600, Math.ceil(Math.max.apply(null, series) / 100) * 100); fmt = function (v) { return v; }; }
		else { lo = 0.98; hi = 1.02; fmt = function (v) { return v.toFixed(3); }; }
		function X(i) { return L + i / (n - 1) * (W - L - R); }
		function Y(v) { return T + (hi - v) / (hi - lo) * (H - T - B); }
		var g = "", step = w === "dist" ? 0.01 : w === "day" ? 4 : w === "noon" ? 15 : 100;
		for (var v = lo; v <= hi + 1e-9; v += step) g += '<line class="so-gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="so-ax" x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + fmt(+v.toFixed(3)) + "</text>";
		for (var m = 0; m < 12; m++) { var dd = (Date.UTC(y, m, 1) - Date.UTC(y, 0, 1)) / 86400000; g += (W < 560 && m % 2 ? "" : '<text class="so-ax" x="' + (X(dd) + 12) + '" y="' + (H - 10) + '">' + MONTHS[m] + "</text>") + "<line class=\"so-gl so-gl--v\" x1=\"" + X(dd) + '" x2="' + X(dd) + '" y1="' + T + '" y2="' + (H - B) + '"/>'; }
		eventsOf(y).forEach(function (e) {
			var dd = (e.t - Date.UTC(y, 0, 1)) / 86400000;
			g += '<line class="so-evl so-evl--' + e.k + '" x1="' + X(dd) + '" x2="' + X(dd) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
		});
		if (w === "day") g += '<line class="so-ref so-ref--eq" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(12) + '" y2="' + Y(12) + '"/>';
		var d = "";
		series.forEach(function (v, i) { d += (i ? "L" : "M") + X(i * 2).toFixed(1) + " " + Y(Math.max(lo, Math.min(hi, v))).toFixed(1); });
		g += '<path class="so-today" d="' + d + '"/>';
		var di = (t - Date.UTC(y, 0, 1)) / 86400000, s = sunNow(), dc = declNow();
		var cur = w === "day" ? S.dayLength(lat, dc) : w === "sun" ? S.insolation(lat, dc, s.r) : w === "noon" ? S.noonAlt(lat, dc) : s.r;
		g += '<line class="so-cur" x1="' + X(di) + '" x2="' + X(di) + '" y1="' + T + '" y2="' + (H - B) + '"/><circle class="so-sundot" cx="' + X(di) + '" cy="' + Y(Math.max(lo, Math.min(hi, cur))) + '" r="6"/>';
		$("so-year-ch").innerHTML = svg(W, H, g, "Chart over the year at your place");
		$("so-year-ch").querySelector("svg").__map = { X0: L, X1: W - R, n: n, y: y, W: W };
		var notes = {
			day: "Day length at " + S.fmtLat(lat) + ". Coloured lines: solstices (orange), equinoxes (green), perihelion (red) and aphelion (blue). Dashed: 12 hours.",
			sun: "Daily average sunshine on 1 m² of flat ground at the top of the air. It already includes the changing distance to the Sun, yet it still peaks in your summer: the tilt wins.",
			noon: "How high the sun gets at noon. Between the tropics it passes straight overhead (90°) twice a year.",
			dist: "Earth's distance from the Sun in AU (1 AU = 149.6 million km). Closest in early January, farthest in early July: the same for both halves of the Earth, so it cannot be what makes the seasons."
		};
		$("so-yearnote").textContent = notes[w];
	}
	function beam() {
		var lat = st.lat, s = sunNow(), d = declNow(), alt = S.noonAlt(lat, d), dJ = S.decl(90, st.tilt);
		var W = 420, H = 230, gx = 60, gy = 190, g = "";
		g += '<rect class="so-ground" x="0" y="' + gy + '" width="' + W + '" height="' + (H - gy) + '"/><line class="so-hor" x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '"/>';
		if (alt > 0.5) {
			var a = alt * D2R, bw = 70, len = bw / Math.sin(a), cx = 200, x0 = cx - len / 2, x1 = cx + len / 2;
			var dx = Math.cos(a), dy = -Math.sin(a), far = 260;
			/* beam edges come down toward the sun's side (sun to the left, "up and to the left") */
			var ux = -dx, uy = dy;
			g += '<polygon class="so-beam" points="' + x0 + "," + gy + " " + x1 + "," + gy + " " + (x1 + ux * far) + "," + (gy + uy * far) + " " + (x0 + ux * far) + "," + (gy + uy * far) + '"/>';
			for (var i = 1; i < 4; i++) { var xx = x0 + (x1 - x0) * i / 4; g += '<line class="so-ray" x1="' + (xx + ux * far) + '" y1="' + (gy + uy * far) + '" x2="' + xx + '" y2="' + gy + '"/>'; }
			g += '<line class="so-spread" x1="' + x0 + '" x2="' + x1 + '" y1="' + (gy + 12) + '" y2="' + (gy + 12) + '"/><text class="so-lbl" x="' + cx + '" y="' + (gy + 30) + '" text-anchor="middle">' + S.spread(alt).toFixed(2) + " m of ground per 1 m of beam</text>";
			g += '<text class="so-lbl" x="10" y="20">Noon sun ' + alt.toFixed(1) + "° up</text>";
		} else g += '<text class="so-lbl" x="' + (W / 2) + '" y="' + (gy - 80) + '" text-anchor="middle">The sun stays below the horizon at noon today</text>';
		$("so-beam").innerHTML = svg(W, H, g, "A beam of sunlight hitting the ground at the noon angle");
		var aJ = S.noonAlt(Math.abs(lat), Math.abs(dJ)), aD = S.noonAlt(Math.abs(lat), -Math.abs(dJ));
		var rJ = lat >= 0 ? 1.0167 : 0.9833, rD = lat >= 0 ? 0.9833 : 1.0167;
		var iJ = S.insolation(Math.abs(lat), Math.abs(dJ), rJ), iD = S.insolation(Math.abs(lat), -Math.abs(dJ), rD);
		$("so-lightout").innerHTML = '<table class="so-tab"><thead><tr><th></th><th>Midsummer</th><th>Midwinter</th></tr></thead><tbody>' +
			"<tr><td>Noon sun height</td><td>" + (aJ > 0 ? aJ.toFixed(1) + "°" : "down") + "</td><td>" + (aD > 0 ? aD.toFixed(1) + "°" : "down") + "</td></tr>" +
			"<tr><td>Noon light on 1 m²</td><td>" + Math.round(S.perSquareMetre(aJ, rJ)) + " W</td><td>" + Math.round(S.perSquareMetre(aD, rD)) + " W</td></tr>" +
			"<tr><td>Day length</td><td>" + S.fmtHours(S.dayLength(Math.abs(lat), Math.abs(dJ))).replace(/ \(.*/, "") + "</td><td>" + S.fmtHours(S.dayLength(Math.abs(lat), -Math.abs(dJ))).replace(/ \(.*/, "") + "</td></tr>" +
			"<tr><td>Daily sunshine</td><td>" + Math.round(iJ) + " W/m²</td><td>" + Math.round(iD) + " W/m²</td></tr>" +
			"<tr><td>Distance to the Sun</td><td>" + rJ.toFixed(4) + " AU</td><td>" + rD.toFixed(4) + " AU</td></tr></tbody></table>" +
			'<p class="tu-note">At ' + S.fmtLat(lat) + ", midsummer gives " + (iD > 1 ? (iJ / iD).toFixed(1) + " times" : "far more than") + " the daily sunshine of midwinter. The changing distance alone would change it by only about 7%, and it works the wrong way round for the north (closest in January). Light top of the air, at the tilt chosen above.</p>";
	}
	function tiltOut() {
		var e = st.tilt, c = S.circles(e), lat = st.lat;
		$("so-tiltv").textContent = e.toFixed(e % 1 ? 2 : 0) + "°";
		$("so-tilt").value = e;
		var dJ = S.decl(90, e), L1 = S.dayLength(lat, dJ), L2 = S.dayLength(lat, -dJ);
		var txt = e < 0.5 ? "No tilt: the sun is always over the equator, every day is about 12 hours long everywhere, and there are no seasons. The poles always see the sun skimming the horizon." :
			e > 80 ? "The axis lies almost in the orbit (Uranus is tilted about 98°). Each pole gets months of sun straight overhead, then months of darkness: the whole planet is a polar region and the tropics cover it all." :
			e > 45 ? "The tropics and polar circles cross: most places get both a sun straight overhead and a polar night in the same year. Seasons would be fierce." :
			"Tropics at ±" + c.tropicN.toFixed(1) + "°, polar circles at ±" + c.arctic.toFixed(1) + "°.";
		$("so-tiltout").innerHTML = "<p>" + txt + "</p><p>At " + S.fmtLat(lat) + ": longest day " + S.fmtHours(Math.max(L1, L2)) + ", shortest " + S.fmtHours(Math.min(L1, L2)) + ".</p>" +
			(Math.abs(e - S.TILT) > 0.01 ? '<p class="tu-note">The 3D view, the sky path and the charts now use this tilt. Solstice times stay Earth\'s real ones.</p>' : "");
		[].forEach.call($("so-tchips").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", Math.abs(+b.getAttribute("data-t") - e) < 0.01 ? "true" : "false"); });
	}
	function eventsCard() {
		var y = +$("so-year").value, ev = eventsOf(y), now = Date.now(), next = null;
		ev.forEach(function (e) { if (!next && e.t > now) next = e; });
		$("so-events").innerHTML = ev.map(function (e) {
			return '<button type="button" class="so-ev so-ev--' + e.k + (e === next ? " is-next" : "") + '" data-t="' + e.t + '"><span class="so-evn">' + esc(e.name) + (e === next ? ' <i>next</i>' : "") + '</span><span class="so-evt">' + esc(fmtDate(e.t, { weekday: "short", month: "long", day: "numeric" })) + ", " + esc(fmtTime(e.t)) + '</span><span class="so-evu">' + untilText(e.t) + (e.au ? " · " + e.au.toFixed(4) + " AU" : "") + '</span><span class="so-evd">' + NOTE[e.k] + "</span></button>";
		}).join("") || '<p class="tu-note">Astronomy Engine did not load.</p>';
		var cy = new Date(t).getFullYear();
		$("so-jump").innerHTML = eventsOf(cy).filter(function (e) { return e.lam != null; }).map(function (e) { return '<button type="button" class="so-chip so-ev--' + e.k + '" data-t="' + e.t + '" title="' + esc(e.name + ", " + fmtDate(e.t)) + '">' + esc(e.short) + "</button>"; }).join("");
	}

	/* ---------- wiring ---------- */
	var lastCards = 0, lastCardKey = "";
	function syncInputs() {
		var y = new Date(t).getFullYear(), n = S.yearLen(y);
		var di = Math.floor((localMid(t) - new Date(y, 0, 1).getTime()) / 86400000 + 0.5);
		$("so-day").max = n - 1; $("so-day").value = di;
		$("so-dayv").textContent = fmtDate(t, { month: "short", day: "numeric" });
		var tm = todOf(rotT()); $("so-tod").value = tm; $("so-todv").textContent = fmtTime(rotT());
		var dv = new Date(t), ds = dv.getFullYear() + "-" + ("0" + (dv.getMonth() + 1)).slice(-2) + "-" + ("0" + dv.getDate()).slice(-2);
		if (document.activeElement !== $("so-date")) $("so-date").value = ds;
		if (+$("so-year").value !== y && document.activeElement !== $("so-year")) { ensureYearOpt(y); $("so-year").value = y; }
	}
	function ensureYearOpt(y) { if (!$("so-year").querySelector('option[value="' + y + '"]')) { var o = document.createElement("option"); o.value = o.textContent = y; $("so-year").appendChild(o); } }
	function refresh(force) {
		syncInputs(); updateScene(); hud();
		var now = performance.now(), key = Math.floor(t / 3600000) + "|" + st.lat + "|" + st.lon + "|" + st.tilt + "|" + st.yw + "|" + (todOf(rotT()) / 10 | 0);
		if (force || (key !== lastCardKey && now - lastCards > 180)) {
			lastCards = now; lastCardKey = key;
			here(); sky(); yearChart(); beam(); tiltOut();
			var y = new Date(t).getFullYear(); if (!V || V.year !== y) { if (V) { buildYearThings(y); V.year = y; } eventsCard(); }
		}
	}
	function setT(ms, keepTod) { t = ms; if (!keepTod) tod = null; refresh(true); }

	$("so-play").addEventListener("click", function () { playing = !playing; $("so-play").textContent = playing ? "❚❚" : "▶"; $("so-play").setAttribute("aria-label", playing ? "Pause" : "Play"); if (playing) { tod = st.speed >= 86400 ? todOf(t) : null; lastTick = 0; } });
	$("so-speed").value = String(st.speed);
	$("so-speed").addEventListener("change", function () { st.speed = +this.value; save(); tod = playing && st.speed >= 86400 ? todOf(rotT()) : null; });
	$("so-now").addEventListener("click", function () { setT(Date.now()); });
	$("so-date").addEventListener("change", function () { var p = this.value.split("-"); if (p.length === 3) { var tm = todOf(rotT()); setT(new Date(+p[0], +p[1] - 1, +p[2]).getTime() + tm * 60000); } });
	$("so-day").addEventListener("input", function () { var y = new Date(t).getFullYear(), tm = todOf(rotT()); t = new Date(y, 0, 1 + +this.value).getTime() + tm * 60000; if (tod != null) tod = tm; refresh(); });
	$("so-day").addEventListener("change", function () { refresh(true); });
	$("so-tod").addEventListener("input", function () { var m = +this.value; if (tod != null) tod = m; else t = localMid(t) + m * 60000; refresh(); });
	$("so-tod").addEventListener("change", function () { refresh(true); });
	function evClick(e) { var b = e.target.closest("[data-t]"); if (b) { if (playing) $("so-play").click(); setT(+b.getAttribute("data-t")); } }
	$("so-events").addEventListener("click", evClick); $("so-jump").addEventListener("click", evClick);
	for (var yy = new Date().getFullYear() - 5; yy <= new Date().getFullYear() + 10; yy++) ensureYearOpt(yy);
	$("so-year").addEventListener("change", function () { eventsCard(); });
	$("so-tz").textContent = "(" + tzName() + ")"; $("so-tzname").textContent = tzName() || "local";
	$("so-shape").value = String(st.ex);
	$("so-shape").addEventListener("change", function () { st.ex = +this.value || 1; save(); noteText(); if (V) { buildYearThings(new Date(t).getFullYear()); updateScene(); } refresh(); });
	noteText();
	$("so-cam").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b) setCam(b.getAttribute("data-c")); });
	// the box's own ✕ and the small button that brings it back both use the "Info box" tick of the Show menu
	["so-hudx", "so-hudon"].forEach(function (id, i) { $(id).onclick = function () { var cb = root.querySelector('[data-s="hud"]'); cb.checked = !!i; cb.dispatchEvent(new Event("change", { bubbles: true })); $(i ? "so-hudx" : "so-hudon").focus({ preventScroll: true }); }; });
	[].forEach.call(root.querySelectorAll("[data-s]"), function (cb) {
		var k = cb.getAttribute("data-s"); cb.checked = st.show[k] !== false;
		cb.addEventListener("change", function () { st.show[k] = cb.checked; save(); refresh(); updateLabels(); });
	});
	$("so-ywhat").addEventListener("click", function (e) {
		var b = e.target.closest("[data-w]"); if (!b) return; st.yw = b.getAttribute("data-w"); save();
		[].forEach.call(this.querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); }); yearChart();
	});
	[].forEach.call($("so-ywhat").querySelectorAll("button"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-w") === st.yw ? "true" : "false"); });
	$("so-year-ch").addEventListener("click", function (e) {
		var svgE = this.querySelector("svg"); if (!svgE || !svgE.__map) return;
		var m = svgE.__map, r = svgE.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * m.W, f = (x - m.X0) / (m.X1 - m.X0);
		if (f < 0 || f > 1) return; var tm = todOf(rotT()); setT(new Date(m.y, 0, 1 + Math.round(f * (m.n - 1))).getTime() + tm * 60000);
	});
	function setTilt(v) { st.tilt = Math.max(0, Math.min(90, v)); save(); if (V) buildTilt(); refresh(true); }
	$("so-tilt").addEventListener("input", function () { setTilt(+this.value); });
	$("so-tchips").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) setTilt(+b.getAttribute("data-t")); });
	/* places */
	var ps = $("so-place");
	ps.innerHTML = '<option value="">Custom place</option>' + S.PLACES.map(function (p, i) { return '<option value="' + i + '">' + esc(p[0]) + " (" + S.fmtLat(p[1]) + ")</option>"; }).join("");
	function selPlace() { var i = -1; S.PLACES.forEach(function (p, k) { if (p[0] === st.place && Math.abs(p[1] - st.lat) < 0.01) i = k; }); ps.value = i >= 0 ? String(i) : ""; }
	function setPlace(lat, lon, name) {
		st.lat = Math.max(-90, Math.min(90, lat)); st.lon = Math.max(-180, Math.min(180, lon)); st.place = name || ""; save();
		$("so-lat").value = st.lat; $("so-lon").value = st.lon; selPlace(); if (V) placePin(); refresh(true);
	}
	ps.addEventListener("change", function () { var p = S.PLACES[+this.value]; if (p) setPlace(p[1], p[2], p[0]); });
	["so-lat", "so-lon"].forEach(function (id) {
		$(id).addEventListener("change", function () { var a = parseFloat($("so-lat").value.replace(",", ".")), b = parseFloat($("so-lon").value.replace(",", ".")); if (isFinite(a) && isFinite(b)) setPlace(a, b, ""); });
		$(id).addEventListener("input", function () { var a = parseFloat($("so-lat").value.replace(",", ".")), b = parseFloat($("so-lon").value.replace(",", ".")); if (isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) { st.lat = a; st.lon = b; st.place = ""; if (V) placePin(); refresh(); } });
	});
	$("so-geo").addEventListener("click", function () {
		if (!navigator.geolocation) return;
		var b = this; b.disabled = true; b.textContent = "📍 Finding you…";
		navigator.geolocation.getCurrentPosition(function (pos) { b.disabled = false; b.textContent = "📍 My location"; setPlace(Math.round(pos.coords.latitude * 100) / 100, Math.round(pos.coords.longitude * 100) / 100, ""); },
			function () { b.disabled = false; b.textContent = "📍 Not allowed"; setTimeout(function () { b.textContent = "📍 My location"; }, 2500); }, { timeout: 10000, maximumAge: 600000 });
	});
	$("so-lat").value = st.lat; $("so-lon").value = st.lon; selPlace();
	if (window.MESSelect) window.MESSelect.enhance(ps, { placeholder: "Find a place…", noun: "places" });
	else window.addEventListener("load", function () { if (window.MESSelect) window.MESSelect.enhance(ps, { placeholder: "Find a place…", noun: "places" }); });
	document.addEventListener("keydown", function (e) {
		if (e.target.closest("input,select,textarea,[contenteditable]") || e.ctrlKey || e.metaKey || e.altKey) return;
		if (!root.contains(document.activeElement) && document.activeElement !== document.body) return;
		if (e.key === " " && document.activeElement === document.body) { e.preventDefault(); $("so-play").click(); }
	});

	/* animation loop */
	var lastTick = 0, visible = true;
	if (window.IntersectionObserver) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }).observe($("so-view"));
	function frame(now) {
		requestAnimationFrame(frame);
		if (document.hidden) { lastTick = 0; return; }
		if (playing) {
			var dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0; lastTick = now;
			if (dt) { t += dt * st.speed * 1000; if (st.speed < 86400 && tod != null) tod = null; refresh(); }
		}
		if (!V || !visible) return;
		V.controls.update(); V.sky.position.copy(V.camera.position);
		if (V.dirty || playing) { V.renderer.render(V.scene, V.camera); updateLabels(); V.dirty = false; }
	}

	var lastGW = 0; if (window.ResizeObserver) new ResizeObserver(function () { var w = $("so-sky").clientWidth; if (Math.abs(w - lastGW) > 20) { lastGW = w; sky(); yearChart(); } }).observe(root);
	refresh(true);
	requestAnimationFrame(frame);
	Promise.all([imp("three"), imp("three/addons/controls/OrbitControls.js"), window.SXMap ? window.SXMap.load() : Promise.resolve(null)]).then(function (m) {
		THREE = m[0]; V = makeView(THREE, m[1].OrbitControls);
		if (m[2]) { var tex = new THREE.CanvasTexture(m[2]); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; V.earthMat.map = tex; V.earthMat.needsUpdate = true; V.ghostMat.map = tex; V.ghostMat.needsUpdate = true; }
		$("so-load").hidden = true;
		var y = new Date(t).getFullYear(); buildYearThings(y); V.year = y; buildTilt(); loadSky(); placePin(); updateScene(); setCam(st.cam); refresh(true);
	}).catch(function (e) { $("so-load").textContent = "The 3D view could not load (" + (e && e.message || e) + "). Everything below still works."; });

	/* Fill window / Full screen */
	function panel() { if (window.MESPanel && !$("so-view").__mesPanel) window.MESPanel.add($("so-view"), { bar: $("so-bar"), stage: $("so-stage"), onChange: function () { setTimeout(function () { if (V) V.onResize(); }, 40); } }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	window.MESSolsticeDebug = { get t() { return t; }, setT: setT, setTilt: setTilt, setPlace: setPlace, setCam: setCam, render: function () { if (V) { V.controls.update(); V.sky.position.copy(V.camera.position); V.renderer.render(V.scene, V.camera); updateLabels(); } }, view: function () { return V; } };
})();
