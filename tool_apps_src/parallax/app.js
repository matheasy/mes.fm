/* MES 3D Photo & Parallax (mes.fm/parallax): flat pictures as cards at different distances, a camera moving past them (parallax),
 * AI depth (Depth Anything V2 Small, Apache-2.0, through transformers.js 3.7.6, same model and browser cache as 3D Studio's Photo to 3D)
 * to split one photo into cards or bend it into 3D, and an MP4 made frame by frame with WebCodecs + mp4-muxer. three.js 0.170.0 draws.
 * Maths in lib.js (MESPar). Cards + settings stay in this browser (IndexedDB "mes-parallax", localStorage "mes-parallax:v1"). */
(function () {
	"use strict";
	var P = window.MESPar, root = document.getElementById("px");
	if (!P || !root) return;
	function $(id) { return document.getElementById(id); }
	var KEY = "mes-parallax:v1", S = P.cleanSettings(read(KEY)), custom = null; // custom = the user's own keyframes, or null (= the preset)
	try { var sv = read(KEY); if (sv && Array.isArray(sv.keys) && sv.keys.length > 1) custom = P.sortKeys(sv.keys.map(function (k) { var q = P.pose(k); q.t = +k.t || 0; q.ease = P.EASE[k.ease] ? k.ease : "smooth"; return q; })); } catch (e) { custom = null; }
	function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
	function saveS() { try { var o = Object.assign({}, S); if (custom) o.keys = custom; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* full */ } if (window.MESParallaxChanged) MESParallaxChanged(); }
	var imp; try { imp = new Function("u", "return import(u)"); } catch (e) { imp = null; }
	var THREE = null, R = null, scene, camA, camB, cardGroup, helpGroup, frustum, pathLine, grid, cards = [], selId = null, t = 0, playing = false, dirty = true, nextId = 1;
	var orb = { yaw: 58, pitch: 16, dist: 60, tx: 0, ty: 0, tz: -20 }, regions = { cam: null, scene: null, frame: null };
	var stage = $("px-stage"), cv = $("px-cv");

	function toast(m, ms) { var el = document.querySelector(".tu-toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "tu-toast" })); el.style.zIndex = 2147483647; el.textContent = m; el.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove("tu-toast--show"); }, ms || 3200); }
	function aspect() { return P.aspectOf(S.size); }
	function keys() { return custom || P.presetKeys(S.preset, { dur: S.dur, amt: S.amt, focus: S.focus, fov: S.fov, dir: S.dir, loop: S.loop, ease: S.ease }); }
	function dur() { return Math.max(0.1, P.duration(keys())); }
	function logV(d, lo, hi) { return Math.log(d / lo) / Math.log(hi / lo); }
	function logD(v, lo, hi) { return lo * Math.pow(hi / lo, v); }
	function fmtD(d) { return d < 10 ? d.toFixed(2) + " m" : d < 100 ? d.toFixed(1) + " m" : Math.round(d) + " m"; }

	/* ---------- three.js ---------- */
	function loadThree() {
		if (THREE) return Promise.resolve(THREE);
		if (!imp) return Promise.reject(new Error("This browser cannot load modules."));
		return imp("three").catch(function () { return imp("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"); }).then(function (m) { THREE = m; return m; });
	}
	function initGL() {
		R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
		R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); R.autoClear = false;
		scene = new THREE.Scene(); cardGroup = new THREE.Group(); helpGroup = new THREE.Group(); scene.add(cardGroup); scene.add(helpGroup);
		camA = new THREE.PerspectiveCamera(50, 16 / 9, 0.02, 1e5); camA.rotation.order = "YXZ"; camA.layers.set(0);
		camB = new THREE.PerspectiveCamera(45, 1, 0.05, 2e5); camB.layers.enable(1);
		var fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
		frustum = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: 0xf59e0b })); frustum.layers.set(1); helpGroup.add(frustum);
		var pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(121 * 3), 3));
		pathLine = new THREE.Line(pg, new THREE.LineBasicMaterial({ color: 0x22d3ee })); pathLine.layers.set(1); helpGroup.add(pathLine);
		new ResizeObserver(function () { dirty = true; }).observe(stage);
		loop();
	}
	function applyPose(cam, p) { cam.position.set(p.x, p.y, p.z); cam.rotation.set(p.pitch * Math.PI / 180, p.yaw * Math.PI / 180, p.roll * Math.PI / 180, "YXZ"); cam.fov = p.fov; cam.updateProjectionMatrix(); }

	function texOf(c) {
		if (c.tex) return c.tex;
		var tx = new THREE.CanvasTexture(c.canvas); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
		return (c.tex = tx);
	}
	function rebuild() { // (re)make every card's mesh from its settings
		if (!THREE) return;
		while (cardGroup.children.length) { var o = cardGroup.children.pop(); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }
		helpGroup.children.slice().forEach(function (o) { if (o.userData.outline) { helpGroup.remove(o); o.geometry.dispose(); o.material.dispose(); } });
		var A = aspect();
		cards.forEach(function (c) {
			if (!c.vis) return;
			var mat = new THREE.MeshBasicMaterial({ map: texOf(c), transparent: true, opacity: c.op, side: THREE.DoubleSide, depthWrite: c.kind === "bent", alphaTest: c.kind === "bent" ? 0.05 : 0 }), mesh, r;
			if (c.kind === "bent") {
				var b = c.bend, bm = P.bentMesh(b.v, b.gw, b.gh, c, b.near, b.far, S.fov, A, b.tear), mid = (b.near + b.far) / 2, pos = bm.pos;
				for (var i = 2; i < pos.length; i += 3) pos[i] += mid;
				var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(bm.uv, 2)); g.setIndex(bm.index);
				mesh = new THREE.Mesh(g, mat); mesh.position.set(0, 0, -mid);
				r = P.cardRect(Object.assign({}, c, { d: b.far, size: 100, dx: 0, dy: 0 }), S.fov, A);
			} else {
				r = P.cardRect(c, S.fov, A);
				mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.scale.set(r.w, r.h, 1); mesh.position.set(r.x, r.y, r.z);
			}
			mesh.userData.card = c; cardGroup.add(mesh);
			var og = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(r.x - r.w / 2, r.y - r.h / 2, r.z), new THREE.Vector3(r.x + r.w / 2, r.y - r.h / 2, r.z), new THREE.Vector3(r.x + r.w / 2, r.y + r.h / 2, r.z), new THREE.Vector3(r.x - r.w / 2, r.y + r.h / 2, r.z)]);
			var ol = new THREE.LineLoop(og, new THREE.LineBasicMaterial({ color: c.id === selId ? 0xfacc15 : 0x94a3b8, transparent: true, opacity: c.id === selId ? 1 : 0.55 }));
			ol.layers.set(1); ol.userData.outline = true; helpGroup.add(ol);
		});
		// the overview camera looks at the middle of the cards
		var ds = cards.filter(function (c) { return c.vis; }).map(function (c) { return c.kind === "bent" ? c.bend.far : c.d; }), far = ds.length ? Math.max.apply(null, ds) : 20;
		orb.tz = -far / 2; if (!orb.set) orb.dist = far * 1.25;
		if (grid) { helpGroup.remove(grid); grid.geometry.dispose(); grid.material.dispose(); }
		var gh = far * Math.tan(S.fov * Math.PI / 360) * 1.1;
		grid = new THREE.GridHelper(far * 2.4, 24, 0x334155, 0x1e293b); grid.position.set(0, -gh, -far / 2); grid.layers.set(1); helpGroup.add(grid);
		updatePath(); dirty = true;
	}
	function updatePath() {
		if (!pathLine) return;
		var k = keys(), T = P.duration(k), a = pathLine.geometry.attributes.position;
		for (var i = 0; i <= 120; i++) { var p = P.camAt(k, T * i / 120); a.setXYZ(i, p.x, p.y, p.z); }
		a.needsUpdate = true; pathLine.geometry.computeBoundingSphere();
	}
	function updateFrustum(p) { // pyramid from the camera to a rectangle at 1/4 of the focus distance
		var b = P.basis(p), th = Math.tan(p.fov * Math.PI / 360), A = aspect(), L = Math.max(0.6, S.focus * 0.22), c = [], a = frustum.geometry.attributes.position, i = 0;
		for (var cy = -1; cy <= 1; cy += 2) for (var cx = -1; cx <= 1; cx += 2) c.push([p.x + L * (b.f[0] + b.r[0] * cx * th * A + b.u[0] * cy * th), p.y + L * (b.f[1] + b.r[1] * cx * th * A + b.u[1] * cy * th), p.z + L * (b.f[2] + b.r[2] * cx * th * A + b.u[2] * cy * th)]);
		function seg(q, r) { a.setXYZ(i++, q[0], q[1], q[2]); a.setXYZ(i++, r[0], r[1], r[2]); }
		var o = [p.x, p.y, p.z]; seg(o, c[0]); seg(o, c[1]); seg(o, c[2]); seg(o, c[3]); seg(c[0], c[1]); seg(c[1], c[3]); seg(c[3], c[2]); seg(c[2], c[0]);
		a.needsUpdate = true; frustum.geometry.computeBoundingSphere();
	}

	function layout() {
		var W = stage.clientWidth, H = stage.clientHeight, cam = null, sc = null, v = S.view;
		if (v === "cam") cam = [0, 0, W, H]; else if (v === "scene") sc = [0, 0, W, H];
		else if (W >= H * 1.25) { var cw = Math.round(W * 0.58); cam = [0, 0, cw, H]; sc = [cw, 0, W - cw, H]; }
		else { var ch = Math.round(H * 0.56); cam = [0, 0, W, ch]; sc = [0, ch, W, H - ch]; }
		var fr = null;
		if (cam) { var A = aspect(), fw = cam[2], fh = fw / A; if (fh > cam[3]) { fh = cam[3]; fw = fh * A; } fr = [cam[0] + (cam[2] - fw) / 2, cam[1] + (cam[3] - fh) / 2, fw, fh]; }
		regions = { cam: cam, scene: sc, frame: fr, W: W, H: H };
		var lc = $("px-labcam"), ls = $("px-labscene");
		lc.hidden = !fr; ls.hidden = !sc;
		if (fr) { lc.style.left = (fr[0] + 6) + "px"; lc.style.top = (fr[1] + 6) + "px"; }
		if (sc) { ls.style.left = (sc[0] + 6) + "px"; ls.style.top = (sc[1] + 6) + "px"; }
	}
	function render() {
		if (!R) return;
		layout();
		var g = regions, W = g.W, H = g.H; if (!W || !H) return;
		R.setSize(W, H, false);
		var p = P.camAt(keys(), t);
		R.setScissorTest(true);
		if (g.cam) {
			R.setScissor(g.cam[0], H - g.cam[1] - g.cam[3], g.cam[2], g.cam[3]); R.setClearColor(0x05080f, 1); R.clear();
			var f = g.frame; R.setViewport(f[0], H - f[1] - f[3], f[2], f[3]); R.setScissor(f[0], H - f[1] - f[3], f[2], f[3]);
			R.setClearColor(S.bg, 1); R.clear();
			camA.aspect = aspect(); applyPose(camA, p); R.render(scene, camA);
		}
		if (g.scene) {
			var s = g.scene; R.setViewport(s[0], H - s[1] - s[3], s[2], s[3]); R.setScissor(s[0], H - s[1] - s[3], s[2], s[3]);
			R.setClearColor(0x0f172a, 1); R.clear();
			updateFrustum(p);
			var y = orb.yaw * Math.PI / 180, pt = orb.pitch * Math.PI / 180;
			camB.position.set(orb.tx + orb.dist * Math.sin(y) * Math.cos(pt), orb.ty + orb.dist * Math.sin(pt), orb.tz + orb.dist * Math.cos(y) * Math.cos(pt));
			camB.aspect = s[2] / s[3]; camB.near = Math.max(0.01, orb.dist / 2000); camB.far = orb.dist * 50; camB.updateProjectionMatrix(); camB.lookAt(orb.tx, orb.ty, orb.tz);
			R.render(scene, camB);
		}
		R.setScissorTest(false);
	}
	var last = 0;
	function loop(now) {
		requestAnimationFrame(loop);
		if (playing) { var dt = last ? Math.min(0.1, (now - last) / 1000) : 0; t += dt; var D = dur(); if (t > D) t = t % D; dirty = true; showTime(); }
		last = now || 0;
		if (dirty) { dirty = false; render(); }
	}

	/* ---------- time bar ---------- */
	function showTime() {
		var D = dur(); $("px-time").textContent = P.fmtTime(t); $("px-dur").textContent = P.fmtTime(D);
		$("px-t").value = Math.round(t / D * 1000);
		var at = curKeyIndex(); Array.prototype.forEach.call(document.querySelectorAll("#px-kbody tr"), function (tr, i) { tr.classList.toggle("is-cur", i === at); });
	}
	function drawTicks() {
		var box = $("px-ticks"), k = keys(), D = dur(); box.innerHTML = "";
		k.forEach(function (q, i) { var el = document.createElement("i"); el.style.left = (q.t / D * 100) + "%"; el.title = "Keyframe " + (i + 1) + " at " + P.fmtTime(q.t); el.onclick = function () { setT(q.t); }; box.appendChild(el); });
	}
	function setT(v) { t = Math.max(0, Math.min(dur(), v)); dirty = true; showTime(); }
	function play(on) { playing = on == null ? !playing : on; if (playing && t >= dur() - 1e-3) t = 0; last = 0; $("px-play").textContent = playing ? "❚❚" : "▶"; dirty = true; }
	$("px-play").onclick = function () { play(); };
	$("px-t").oninput = function () { play(false); setT(this.value / 1000 * dur()); };
	document.addEventListener("keydown", function (e) {
		if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== "range") return;
		if (e.code === "Space" && root.classList.contains("has-cards")) { e.preventDefault(); play(); }
	});

	/* ---------- camera move controls ---------- */
	var pre = $("px-pre");
	P.PRESETS.forEach(function (p) { var b = document.createElement("button"); b.type = "button"; b.dataset.p = p.id; b.title = p.desc; b.textContent = p.icon + " " + p.name; pre.appendChild(b); });
	pre.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.preset = b.dataset.p; custom = null; moveChanged(); };
	Object.keys(P.EASE_NAMES).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = P.EASE_NAMES[k]; $("px-ease").appendChild(o); });
	P.SIZES.forEach(function (z) { var o = document.createElement("option"); o.value = z[0]; o.textContent = z[1]; $("px-size").appendChild(o); });
	function bindRange(id, get, set, fmt) {
		var el = $(id), out = $(id + "-o");
		el.addEventListener("input", function () { set(+el.value); if (out) out.textContent = fmt(); });
		return function () { el.value = get(); if (out) out.textContent = fmt(); };
	}
	var syncMove = [
		bindRange("px-dur-r", function () { return S.dur; }, function (v) { var old = dur(); S.dur = v; if (custom) { var k = v / old; custom.forEach(function (q) { q.t *= k; }); } moveChanged(true); }, function () { return S.dur + " s"; }),
		bindRange("px-amt", function () { return S.amt; }, function (v) { S.amt = v; dropCustom(); moveChanged(true); }, function () { return Math.round(S.amt * 100) + "%"; }),
		bindRange("px-focus", function () { return logV(S.focus, 0.5, 500); }, function (v) { S.focus = +logD(v, 0.5, 500).toPrecision(3); dropCustom(); moveChanged(true); }, function () { return fmtD(S.focus); }),
		bindRange("px-fov", function () { return S.fov; }, function (v) { S.fov = v; dropCustom(); rebuild(); moveChanged(true); }, function () { return S.fov + "°"; })
	];
	function dropCustom() { if (custom) { custom = null; toast("Back to the preset move (your keyframes were replaced)."); } }
	$("px-ease").onchange = function () { S.ease = this.value; dropCustom(); moveChanged(); };
	$("px-loop").onchange = function () { S.loop = this.checked; dropCustom(); moveChanged(); };
	$("px-rev").onchange = function () { S.dir = this.checked ? -1 : 1; dropCustom(); moveChanged(); };
	function moveChanged(fromSlider) {
		if (t > dur()) t = 0;
		saveS(); updatePath(); drawTicks(); renderKeys(); showTime(); checkEdges(); dirty = true;
		if (!fromSlider) syncMoveUI();
		Array.prototype.forEach.call(pre.children, function (b) { b.setAttribute("aria-pressed", String(!custom && b.dataset.p === S.preset)); });
	}
	function syncMoveUI() {
		syncMove.forEach(function (f) { f(); });
		$("px-ease").value = S.ease; $("px-loop").checked = S.loop; $("px-rev").checked = S.dir < 0;
		$("px-size").value = S.size; $("px-fps").value = String(S.fps); $("px-bg").value = S.bg;
		Array.prototype.forEach.call($("px-vmode").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === S.view)); });
	}
	$("px-vmode").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; S.view = b.dataset.v; saveS(); syncMoveUI(); dirty = true; };
	$("px-size").onchange = function () {
		var oldA = aspect(); S.size = this.value; var A = aspect();
		cards.forEach(function (c) { if (c.fit === "cover") Object.assign(c, P.fitRect(c.w, c.h, A, true)); else { c.u0 *= oldA / A; c.u1 *= oldA / A; } });
		saveS(); rebuild(); checkEdges(); saveCards();
	};
	$("px-fps").onchange = function () { S.fps = +this.value; saveS(); };
	$("px-bg").oninput = function () { S.bg = this.value; saveS(); dirty = true; };

	/* ---------- keyframes ---------- */
	function ownKeys() { if (!custom) { custom = keys().map(function (q) { return Object.assign({}, q); }); $("px-keysbox").open = true; } return custom; }
	function curKeyIndex() { var k = keys(); for (var i = 0; i < k.length; i++) if (Math.abs(k[i].t - t) < 1e-3) return i; return -1; }
	var KF = [["x", 2], ["y", 2], ["z", 2], ["yaw", 1], ["pitch", 1], ["fov", 0]];
	function renderKeys() {
		var tb = $("px-kbody"), k = keys(); tb.innerHTML = "";
		$("px-keysnote").textContent = custom ? "(your own move)" : "(from the preset: change one to make it yours)";
		k.forEach(function (q, i) {
			var tr = document.createElement("tr"), h = '<td><input data-i="' + i + '" data-f="t" type="number" step="0.1" min="0" value="' + q.t.toFixed(2) + '"></td>';
			KF.forEach(function (f) { h += '<td><input data-i="' + i + '" data-f="' + f[0] + '" type="number" step="' + (f[1] ? Math.pow(10, -f[1]) : 1) + '" value="' + (+q[f[0]]).toFixed(f[1]) + '"></td>'; });
			h += '<td><select data-i="' + i + '" data-f="ease">' + Object.keys(P.EASE_NAMES).map(function (e) { return '<option value="' + e + '"' + (q.ease === e ? " selected" : "") + ">" + P.EASE_NAMES[e] + "</option>"; }).join("") + "</select></td>";
			tr.innerHTML = h; tr.onclick = function (e) { if (e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") setT(q.t); }; tb.appendChild(tr);
		});
	}
	$("px-kbody").addEventListener("change", function (e) {
		var el = e.target, i = +el.dataset.i, f = el.dataset.f; if (!f) return;
		var k = ownKeys(), q = k[i]; if (!q) return;
		if (f === "ease") q.ease = el.value; else { var v = +el.value; if (!isFinite(v)) return; q[f] = f === "t" ? Math.max(0, v) : f === "fov" ? Math.max(5, Math.min(140, v)) : v; }
		custom = P.sortKeys(k); moveChanged();
	});
	$("px-kprev").onclick = function () { var k = keys(), b = null; k.forEach(function (q) { if (q.t < t - 1e-3) b = q; }); setT(b ? b.t : 0); };
	$("px-knext").onclick = function () { var k = keys(); for (var i = 0; i < k.length; i++) if (k[i].t > t + 1e-3) { setT(k[i].t); return; } };
	$("px-kadd").onclick = function () { if (curKeyIndex() >= 0) { toast("There is already a keyframe here."); return; } var p = P.camAt(keys(), t), k = ownKeys(); p.t = t; p.ease = "smooth"; k.push(p); custom = P.sortKeys(k); moveChanged(); };
	$("px-kdel").onclick = function () { var i = curKeyIndex(); if (i < 0) { toast("Go to a keyframe first (◀ ▶)."); return; } var k = ownKeys(); if (k.length <= 2) { toast("A move needs at least two keyframes."); return; } k.splice(i, 1); moveChanged(); };
	$("px-kreset").onclick = function () { custom = null; moveChanged(); };

	/* ---------- cards ---------- */
	function selected() { return cards.filter(function (c) { return c.id === selId; })[0] || null; }
	function addCard(o) { var c = Object.assign({ id: nextId++, name: "Picture", u0: -1, v0: -1, u1: 1, v1: 1, d: 20, size: 100, dx: 0, dy: 0, op: 1, vis: true, kind: "pic", fit: "" }, o); cards.push(c); return c; }
	function sortCards() { cards.sort(function (a, b) { return (b.kind === "bent" ? b.bend.far : b.d) - (a.kind === "bent" ? a.bend.far : a.d); }); }
	function cardsChanged(keepSel) { sortCards(); if (!keepSel && !selected()) selId = cards.length ? cards[0].id : null; root.classList.toggle("has-cards", cards.length > 0); renderList(); renderSel(); rebuild(); checkEdges(); saveCards(); }
	function renderList() {
		var ul = $("px-clist"); ul.innerHTML = ""; $("px-ccount").textContent = cards.length ? "(" + cards.length + ", far to near)" : "";
		cards.forEach(function (c) {
			var li = document.createElement("li"); li.className = c.id === selId ? "is-sel" : ""; if (!c.thumb) c.thumb = thumbOf(c.canvas);
			li.innerHTML = '<img alt=""><span class="px-cn"></span><span class="px-cd"></span><button type="button" data-a="vis" title="Show / hide">' + (c.vis ? "👁" : "🚫") + '</button><button type="button" data-a="del" title="Remove">✕</button>';
			li.querySelector("img").src = c.thumb; li.querySelector(".px-cn").textContent = c.name + (c.kind === "bent" ? " (3D)" : "");
			li.querySelector(".px-cd").textContent = c.kind === "bent" ? fmtD(c.bend.near) + "–" + fmtD(c.bend.far) : fmtD(c.d);
			li.onclick = function (e) { var a = e.target.dataset && e.target.dataset.a; if (a === "vis") { c.vis = !c.vis; cardsChanged(true); return; } if (a === "del") { removeCard(c); return; } selId = c.id; renderList(); renderSel(); rebuild(); };
			ul.appendChild(li);
		});
	}
	function thumbOf(cvs) { var c = document.createElement("canvas"), s = Math.min(1, 112 / Math.max(cvs.width, cvs.height)); c.width = Math.max(1, Math.round(cvs.width * s)); c.height = Math.max(1, Math.round(cvs.height * s)); c.getContext("2d").drawImage(cvs, 0, 0, c.width, c.height); return c.toDataURL("image/png"); }
	function removeCard(c) {
		var i = cards.indexOf(c); if (i < 0) return; cards.splice(i, 1); if (c.tex) c.tex.dispose();
		if (selId === c.id) selId = null; cardsChanged();
		toast("Removed “" + c.name + "”.");
	}
	var syncSel = [
		bindRange("px-cd", function () { var c = selected(); return c ? logV(c.kind === "bent" ? c.bend.far : c.d, 0.5, 1000) : 0; }, function (v) { var c = selected(); if (!c) return; var d = +logD(v, 0.5, 1000).toPrecision(3); if (c.kind === "bent") { var r = c.bend.far / c.bend.near; c.bend.far = d; c.bend.near = d / r; } else c.d = d; selChanged(); }, function () { var c = selected(); return c ? fmtD(c.kind === "bent" ? c.bend.far : c.d) : ""; }),
		bindRange("px-cs", function () { var c = selected(); return c ? c.size : 100; }, function (v) { var c = selected(); if (c) { c.size = v; c.autoFill = false; selChanged(); } }, function () { var c = selected(); return c ? c.size + "%" : ""; }),
		bindRange("px-cx", function () { var c = selected(); return c ? c.dx : 0; }, function (v) { var c = selected(); if (c) { c.dx = v; selChanged(); } }, function () { var c = selected(); return c ? (c.dx * 100).toFixed(0) + "%" : ""; }),
		bindRange("px-cy", function () { var c = selected(); return c ? c.dy : 0; }, function (v) { var c = selected(); if (c) { c.dy = v; selChanged(); } }, function () { var c = selected(); return c ? (c.dy * 100).toFixed(0) + "%" : ""; }),
		bindRange("px-co", function () { var c = selected(); return c ? c.op : 1; }, function (v) { var c = selected(); if (c) { c.op = v; selChanged(); } }, function () { var c = selected(); return c ? Math.round(c.op * 100) + "%" : ""; })
	];
	var selT = 0;
	function selChanged() { rebuild(); checkEdges(); clearTimeout(selT); selT = setTimeout(function () { sortCards(); renderList(); saveCards(); }, 400); }
	function renderSel() {
		var c = selected(), box = $("px-sel"); box.hidden = !c; if (!c) return;
		$("px-selname").textContent = c.name + (c.kind === "bent" ? " (bent into 3D)" : "");
		syncSel.forEach(function (f) { f(); });
		var bent = c.kind === "bent"; $("px-cs").disabled = $("px-cx").disabled = $("px-cy").disabled = bent;
		$("px-ai").hidden = bent;
	}
	$("px-cfill").onclick = function () { var c = selected(); if (!c) return; Object.assign(c, P.fitRect(c.w, c.h, aspect(), true), { fit: "cover", size: 100, dx: 0, dy: 0 }); selChanged(); renderSel(); };
	$("px-cdup").onclick = function () { var c = selected(); if (!c) return; var n = addCard(Object.assign({}, c, { id: undefined, tex: null, name: c.name + " copy", d: c.kind === "bent" ? c.d : c.d * 0.8, bend: c.bend ? Object.assign({}, c.bend) : null })); n.id = nextId++; selId = n.id; cardsChanged(true); };
	$("px-cdel").onclick = function () { var c = selected(); if (c) removeCard(c); };
	$("px-cphoto").onclick = function () { var c = selected(); if (!c || !window.MESImg) return; c.canvas.toBlob(function (b) { MESImg.handoffSend("/photo", [new File([b], c.name.replace(/[^\w .-]+/g, "") + ".png", { type: "image/png" })]); }, "image/png"); };
	$("px-clear").onclick = function () { if (cards.length && !confirm("Start a new scene? The cards here will be removed.")) return; cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; custom = null; t = 0; play(false); unlinkCloud(); cardsChanged(); moveChanged(); $("px-result").hidden = true; };
	$("px-edges").onclick = function () { fillEdges(true); };

	/* the farthest flat card must cover the frame for the whole move */
	function edgeNeed() {
		var flat = cards.filter(function (c) { return c.vis && c.kind !== "bent"; }); if (!flat.length) return null;
		var far = flat[0]; flat.forEach(function (c) { if (c.d > far.d) far = c; });
		var need = P.overscan(keys(), far.d, S.fov, aspect()), s = far.size / 100;
		var have = Math.min(-far.u0 * s - far.dx, far.u1 * s + far.dx, -far.v0 * s - far.dy, far.v1 * s + far.dy);
		return { card: far, need: need, have: have };
	}
	function checkEdges() {
		var w = $("px-warn"), e = edgeNeed();
		if (!e || e.need <= e.have + 1e-3) { w.hidden = true; return; }
		if (e.need !== Infinity && e.card.autoFill !== false && !checkEdges.busy) { checkEdges.busy = true; fillEdges(false); checkEdges.busy = false; return; }
		w.hidden = false; w.innerHTML = "";
		var s = document.createElement("span"); s.textContent = e.need === Infinity ? "The camera looks past the cards." : "The edge of “" + e.card.name + "” shows during the move."; w.appendChild(s);
		if (e.need !== Infinity) { var b = document.createElement("button"); b.type = "button"; b.textContent = "Fill edges"; b.onclick = function () { fillEdges(true); }; w.appendChild(b); }
	}
	function fillEdges(say) {
		var e = edgeNeed(); if (!e) return;
		if (e.need === Infinity) { toast("The camera turns too far: lower the strength."); return; }
		if (e.need <= e.have + 1e-3) { if (say) toast("The edges already stay out of the picture."); return; }
		var s = e.card.size / 100, base = e.have / s; e.card.size = Math.ceil(e.need / base * 102); e.card.autoFill = true; selChanged(); renderSel();
		if (say) toast("“" + e.card.name + "” is now " + e.card.size + "%.");
	}

	/* ---------- adding pictures ---------- */
	function readPicture(file) {
		return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); }).then(function (bmp) {
			var s = Math.min(1, 2048 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
			c.width = Math.max(2, Math.round(bmp.width * s)); c.height = Math.max(2, Math.round(bmp.height * s));
			var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
			return c;
		});
	}
	function hasAlpha(c) { var w = Math.min(c.width, 200), h = Math.round(c.height * w / c.width), t2 = document.createElement("canvas"); t2.width = w; t2.height = Math.max(1, h); var x = t2.getContext("2d", { willReadFrequently: true }); x.drawImage(c, 0, 0, w, t2.height); var d = x.getImageData(0, 0, w, t2.height).data, n = 0; for (var i = 3; i < d.length; i += 4) if (d[i] < 240) n++; return n > d.length / 4 * 0.02; }
	function addFiles(files) {
		var sf = Array.prototype.filter.call(files || [], isScene)[0]; if (sf) return openFile(sf);
		files = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(f.name || ""); });
		if (!files.length) return Promise.resolve();
		return ensureGL().then(function () {
			return files.reduce(function (ch, f) {
				return ch.then(function () { return readPicture(f); }).then(function (cvs) {
					var first = cards.length === 0, A = aspect(), name = (f.name || "Picture").replace(/\.[a-z0-9]+$/i, "").slice(0, 40), alpha = hasAlpha(cvs), rect, ref = cards[0];
					if (!alpha && (first || !ref)) rect = Object.assign(P.fitRect(cvs.width, cvs.height, A, true), { fit: "cover" });
					else if (ref && Math.abs(cvs.width / cvs.height - ref.w / ref.h) < 0.03) rect = { u0: ref.u0, v0: ref.v0, u1: ref.u1, v1: ref.v1, fit: ref.fit };
					else { var fr = P.fitRect(cvs.width, cvs.height, A, false); rect = { u0: fr.u0 * 0.6, v0: fr.v0 * 0.6, u1: fr.u1 * 0.6, v1: fr.v1 * 0.6, fit: "" }; }
					var nearest = cards.reduce(function (m, c) { return Math.min(m, c.kind === "bent" ? c.bend.near : c.d); }, Infinity);
					var c = addCard(Object.assign({ name: name, canvas: cvs, w: cvs.width, h: cvs.height, d: first ? 20 : Math.max(1, +(nearest * 0.65).toPrecision(2)), file: f }, rect));
					selId = c.id;
					if (first) { S.focus = 12; syncMoveUI(); }
				});
			}, Promise.resolve()).then(function () {
				cardsChanged(true); moveChanged();
				var c = selected(); if (cards.length === 1 && c && !hasAlpha(c.canvas)) { toast("Tip: press 🪄 Make it 3D to split the photo into cards by depth.", 6000); $("px-ai").scrollIntoView({ block: "nearest", behavior: "smooth" }); }
			});
		}).catch(function (e) { toast("Could not open the picture: " + (e && e.message || e)); });
	}
	$("px-file").onchange = function () { addFiles(this.files); this.value = ""; };
	$("px-add").onclick = $("px-add2").onclick = function (e) { e.stopPropagation(); $("px-file").click(); };
	$("px-drop").onclick = function (e) { if (e.target.tagName !== "BUTTON") $("px-file").click(); };
	$("px-paste").onclick = function (e) {
		e.stopPropagation();
		if (!navigator.clipboard || !navigator.clipboard.read) { toast("Press Ctrl+V (Cmd+V) to paste a picture."); return; }
		navigator.clipboard.read().then(function (items) { var fs = []; return Promise.all(items.map(function (it) { var ty = it.types.filter(function (x) { return /^image\//.test(x); })[0]; return ty ? it.getType(ty).then(function (b) { fs.push(new File([b], "Pasted picture.png", { type: ty })); }) : null; })).then(function () { if (fs.length) addFiles(fs); else toast("There is no picture on the clipboard."); }); }).catch(function () { toast("Press Ctrl+V (Cmd+V) to paste a picture."); });
	};
	document.addEventListener("paste", function (e) { if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return; var fs = Array.prototype.filter.call(e.clipboardData && e.clipboardData.files || [], function (f) { return /^image\//.test(f.type); }); if (fs.length) { e.preventDefault(); addFiles(fs); } });
	["dragover", "dragenter"].forEach(function (ev) { root.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); $("px-drop").classList.add("is-over"); } }); });
	root.addEventListener("dragleave", function (e) { if (!root.contains(e.relatedTarget)) $("px-drop").classList.remove("is-over"); });
	root.addEventListener("drop", function (e) { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); $("px-drop").classList.remove("is-over"); addFiles(e.dataTransfer.files); });

	/* ---------- sample: clouds over the sea, as cards (like the MH370 cloud-card explainers) ---------- */
	function sampleCanvas(kind) {
		var W = 1600, H = 900, c = document.createElement("canvas"); c.width = W; c.height = H; var x = c.getContext("2d"), seed = { far: 3, band: 7, b: 11, a: 19 }[kind] || 1;
		function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
		function cloud(cx, cy, w, h, n, shade) {
			for (var i = 0; i < n; i++) {
				var px = cx + (rnd() - 0.5) * w, py = cy + (rnd() - 0.5) * h * 0.6 - Math.abs(px - cx) / w * h * 0.25, r = h * (0.25 + rnd() * 0.45);
				var g = x.createRadialGradient(px, py - r * 0.25, r * 0.1, px, py, r);
				g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(0.55, "rgba(" + shade + ",0.75)"); g.addColorStop(1, "rgba(" + shade + ",0)");
				x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
			}
		}
		if (kind === "far") {
			var g = x.createLinearGradient(0, 0, 0, H * 0.46); g.addColorStop(0, "#5b8fd1"); g.addColorStop(1, "#d7e6f4"); x.fillStyle = g; x.fillRect(0, 0, W, H * 0.46);
			var s = x.createLinearGradient(0, H * 0.46, 0, H); s.addColorStop(0, "#3d6f9a"); s.addColorStop(1, "#173a5c"); x.fillStyle = s; x.fillRect(0, H * 0.46, W, H);
			x.strokeStyle = "rgba(255,255,255,0.10)"; for (var i = 0; i < 140; i++) { var yy = H * 0.47 + Math.pow(rnd(), 1.6) * H * 0.53, ww = 10 + (yy - H * 0.46) * 0.25 * rnd(); x.lineWidth = 1 + (yy - H * 0.46) / 200; x.beginPath(); var xx = rnd() * W; x.moveTo(xx, yy); x.lineTo(xx + ww, yy); x.stroke(); }
		} else if (kind === "band") { for (var j = 0; j < 9; j++) cloud(80 + j * 180 + rnd() * 60, H * 0.43, 260, 70, 26, "214,226,238"); }
		else if (kind === "b") { cloud(W * 0.66, H * 0.56, 420, 170, 60, "200,212,226"); cloud(W * 0.86, H * 0.6, 260, 110, 34, "200,212,226"); }
		else { cloud(W * 0.3, H * 0.74, 640, 260, 90, "186,198,214"); cloud(W * 0.06, H * 0.84, 300, 150, 40, "186,198,214"); }
		return c;
	}
	$("px-sample").onclick = function (e) {
		e.stopPropagation();
		ensureGL().then(function () {
			cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = [];
			var A = aspect(), base = Object.assign(P.fitRect(1600, 900, A, true), { fit: "cover", w: 1600, h: 900 });
			[["far", "Sky and sea", 90], ["band", "Far cloud band", 45], ["b", "Cloud B", 18], ["a", "Cloud A", 11]].forEach(function (q) { addCard(Object.assign({ name: q[1], canvas: sampleCanvas(q[0]), d: q[2] }, base)); });
			S.preset = "orbit"; S.focus = 18; S.amt = 1; S.dur = 8; S.loop = true; custom = null; selId = cards[0].id;
			cardsChanged(true); moveChanged(); fillEdges(false); play(true);
		}).catch(function (er) { toast("3D drawing did not start: " + (er && er.message || er)); });
	};

	/* ---------- AI depth ---------- */
	var TFLIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", DEPTH_ID = "onnx-community/depth-anything-v2-small", TF = null, depthModel = null, cancelled = false;
	function gpuF16() { if (!navigator.gpu) return Promise.resolve(false); return navigator.gpu.requestAdapter().then(function (a) { return !!(a && a.features && a.features.has("shader-f16")); }).catch(function () { return false; }); }
	$("px-aimb").textContent = navigator.gpu ? "50" : "27";
	function getDepth(prog) {
		if (depthModel) return depthModel;
		return (depthModel = imp(TFLIB).then(function (m) { TF = m; return gpuF16(); }).then(function (gpu) {
			function load(o) { return TF.pipeline("depth-estimation", DEPTH_ID, o); }
			return load({ progress_callback: prog, dtype: gpu ? "fp16" : "q8", device: gpu ? "webgpu" : "wasm" }).catch(function (e) { if (!gpu) throw e; return load({ progress_callback: prog, dtype: "q8", device: "wasm" }); });
		}).catch(function (e) { depthModel = null; throw e; }));
	}
	function busy(on, text, frac) { $("px-busy").hidden = !on; if (text) $("px-busyt").textContent = text; $("px-busyp").style.width = Math.round((frac || 0) * 100) + "%"; }
	$("px-cancel").onclick = function () { cancelled = true; busy(false); };
	var aiMode = "split";
	$("px-aim").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; aiMode = b.dataset.v; Array.prototype.forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); $("px-ai").classList.toggle("is-bend", aiMode === "bend"); };
	var syncAi = [bindRange("px-ain", function () { return $("px-ain").value; }, function () { }, function () { return $("px-ain").value; }), bindRange("px-aid", function () { return $("px-aid").value; }, function () { }, function () { return "1 : " + $("px-aid").value; })];
	syncAi.forEach(function (f) { f(); });
	function workPixels(cvs, max) { var s = Math.min(1, max / Math.max(cvs.width, cvs.height)), c = document.createElement("canvas"); c.width = Math.max(2, Math.round(cvs.width * s)); c.height = Math.max(2, Math.round(cvs.height * s)); var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(cvs, 0, 0, c.width, c.height); return { c: c, w: c.width, h: c.height, rgba: x.getImageData(0, 0, c.width, c.height).data }; }
	function rgbaCanvas(rgba, w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0); return c; }
	// AI fill behind near things for split cards: card k's hidden part (everything nearer than its layer) painted in by LaMa from the whole picture
	function aiFillParts(parts, work, v, n) {
		var cuts = P.cutLevels(v, n), lay = new Uint8Array(v.length), i; for (i = 0; i < v.length; i++) lay[i] = P.layerOf(v[i], cuts);
		var chain = Promise.resolve();
		parts.forEach(function (pt, k) {
			if (k >= n - 1) return;
			chain = chain.then(function () {
				if (cancelled) throw new Error("cancel");
				var mask = new Uint8Array(v.length); for (i = 0; i < v.length; i++) mask[i] = lay[i] > k ? 1 : 0;
				return MESParallax.inpaint(work.c, P.grow(mask, work.w, work.h, 2), function (pg) { if (pg && pg.total) busy(true, "Downloading the AI fill model (" + Math.round(pg.total / 1e6) + " MB, only the first time)…", pg.loaded / pg.total * 0.5); else if (pg && pg.status === "fill") busy(true, "AI fill behind layer " + (k + 1) + " of " + (n - 1) + (pg.provider === "wasm" ? " (about 15 s each here)…" : "…"), 0.5 + 0.5 * k / (n - 1)); })
					.then(function (cv) { var d = cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, work.w, work.h).data; for (var j = 0; j < v.length; j++) if (lay[j] > k) { pt.rgba[j * 4] = d[j * 4]; pt.rgba[j * 4 + 1] = d[j * 4 + 1]; pt.rgba[j * 4 + 2] = d[j * 4 + 2]; } });
			});
		});
		return chain.catch(function (e) { if (e && e.message === "cancel") throw e; toast("AI fill did not work here (" + (e && e.message || e) + "): used the quick fill.", 6000); });
	}
	$("px-aigo").onclick = function () {
		var c = selected(); if (!c || c.kind === "bent") return;
		cancelled = false; busy(true, "Loading the AI depth model…", 0);
		var files = {}, prog = function (p) { if (p && p.file && p.total) { files[p.file] = [p.loaded || 0, p.total]; var a = 0, b = 0; Object.keys(files).forEach(function (k) { a += files[k][0]; b += files[k][1]; }); busy(true, "Downloading the AI model (" + Math.round(b / 1e6) + " MB, only the first time)…", a / b * 0.8); } };
		var work = workPixels(c.canvas, 1280);
		getDepth(prog).then(function (run) {
			if (cancelled) throw new Error("cancel"); busy(true, "Working out the depth…", 0.85);
			return run(TF.RawImage.fromCanvas(workPixels(c.canvas, 768).c));
		}).then(function (out) {
			if (cancelled) throw new Error("cancel");
			var tns = out.predicted_depth, dims = tns.dims, dh = dims[dims.length - 2], dw = dims[dims.length - 1];
			return Promise.resolve(tns.data).then(function (data) {
				busy(true, aiMode === "split" ? "Cutting the picture into cards…" : "Bending the picture…", 0.92);
				return new Promise(function (res) { setTimeout(res, 30); }).then(function () {
					var nd = P.normDepth(Float32Array.from(data)), R2 = +$("px-aid").value, far = c.d, near = far / R2, made = [];
					if (aiMode === "split") {
						var v = P.blur(P.resample(nd, dw, dh, work.w, work.h), work.w, work.h, 1), n = +$("px-ain").value, parts = P.splitDepth(work.rgba, work.w, work.h, v, n, { feather: 1.5, grow: 2 });
						if ($("px-aifill").value === "ai" && window.MESParallax) return aiFillParts(parts, work, v, n).then(function () { return finishSplit(parts); });
						return finishSplit(parts);
					}
					function finishSplit(parts) {
						var n = parts.length;
						parts.forEach(function (pt, k) {
							made.push(addCard({ name: c.name + " · " + (k === 0 ? "far" : k === n - 1 ? "near" : "layer " + (k + 1)), canvas: rgbaCanvas(pt.rgba, work.w, work.h), w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +P.depthToDist(pt.level, near, far).toPrecision(3) }));
						});
						made[0].d = far;
						return done();
					}
					{
						var gw = Math.max(16, Math.min(240, Math.round(work.w / 5))), gh = Math.max(9, Math.round(gw * work.h / work.w)), gv = P.blur(P.resample(nd, dw, dh, gw, gh), gw, gh, 1);
						var sm = workPixels(c.canvas, 640), bv = P.blur(P.resample(nd, dw, dh, sm.w, sm.h), sm.w, sm.h, 1), back = P.splitDepth(sm.rgba, sm.w, sm.h, bv, 3, { feather: 0, grow: 0 })[0];
						for (var i = 3; i < back.rgba.length; i += 4) back.rgba[i] = 255;
						made.push(addCard({ name: c.name + " · filled behind", canvas: rgbaCanvas(back.rgba, sm.w, sm.h), w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +(far * 1.03).toPrecision(3) }));
						var tear = +$("px-ait").value;
						made.push(addCard({ name: c.name, canvas: c.canvas, w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, kind: "bent", d: far, bend: { v: gv, gw: gw, gh: gh, near: near, far: far, tear: tear } }));
					}
					return done();
					function done() {
					var i0 = cards.indexOf(c); if (i0 >= 0) cards.splice(i0, 1);
					selId = made[made.length - 1].id; S.focus = +(near * 1.6).toPrecision(3); if (custom) custom = null;
					busy(false); cardsChanged(true); moveChanged(); fillEdges(false); play(true);
					toast(aiMode === "split" ? "Split into " + made.length + " cards. Change each card's distance in the list." : "Bent into 3D with a filled background behind it.");
					}
				});
			});
		}).catch(function (e) { busy(false); if (e && e.message === "cancel") return; toast("The AI depth did not work here: " + (e && e.message || e), 7000); });
	};

	/* ---------- ✂ cut-out editor: lasso / brush / eraser / pick by depth on one card, then a nearer card or a hole, with AI fill behind ---------- */
	var CUT = { c: null, mask: null, w: 0, h: 0, tool: "lasso", k: 1, ox: 0, oy: 0, path: null, last: null, ov: null, undo: [] };
	var cutCv = $("px-cut-cv"), cutStage = $("px-cut-stage");
	function cutOpen() {
		var c = selected(); if (!c) return; if (c.kind === "bent") { toast("Cut-outs work on flat cards. Split the picture into cards instead of bending it."); return; }
		play(false); CUT.c = c; CUT.w = c.canvas.width; CUT.h = c.canvas.height; CUT.mask = new Uint8Array(CUT.w * CUT.h); CUT.undo = []; CUT.dv = null; CUT.sv = null;
		$("px-cut-depth").value = 0; $("px-cut").hidden = false; document.body.classList.add("px-cutting"); $("px-cut-h").textContent = "✂ Cut out: " + c.name;
		cutFit(); cutInfo();
	}
	function cutClose() { $("px-cut").hidden = true; document.body.classList.remove("px-cutting"); CUT.c = null; CUT.mask = null; }
	function cutFit() {
		if (!CUT.c) return; var W = cutStage.clientWidth, H = cutStage.clientHeight, k = Math.min((W - 20) / CUT.w, (H - 20) / CUT.h);
		CUT.k = k; CUT.ox = Math.round((W - CUT.w * k) / 2); CUT.oy = Math.round((H - CUT.h * k) / 2);
		var dpr = Math.min(2, window.devicePixelRatio || 1); cutCv.width = Math.round(W * dpr); cutCv.height = Math.round(H * dpr); cutCv.style.width = W + "px"; cutCv.style.height = H + "px";
		CUT.ov = document.createElement("canvas"); CUT.ov.width = CUT.w; CUT.ov.height = CUT.h; cutMaskImg(); cutDraw();
	}
	function cutMaskImg() { // the red see-through overlay of the picked pixels
		var x = CUT.ov.getContext("2d"), id = x.createImageData(CUT.w, CUT.h), m = CUT.mask;
		for (var i = 0; i < m.length; i++) if (m[i]) { id.data[i * 4] = 239; id.data[i * 4 + 1] = 68; id.data[i * 4 + 2] = 68; id.data[i * 4 + 3] = 120; }
		x.putImageData(id, 0, 0);
	}
	function cutDraw() {
		var x = cutCv.getContext("2d"), dpr = cutCv.width / cutStage.clientWidth; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, cutCv.width, cutCv.height);
		x.imageSmoothingQuality = "high"; x.drawImage(CUT.c.canvas, CUT.ox, CUT.oy, CUT.w * CUT.k, CUT.h * CUT.k); x.drawImage(CUT.ov, CUT.ox, CUT.oy, CUT.w * CUT.k, CUT.h * CUT.k);
		if (CUT.path && CUT.path.length > 1) { x.strokeStyle = "#facc15"; x.lineWidth = 2; x.setLineDash([6, 4]); x.beginPath(); CUT.path.forEach(function (p, i) { var X = CUT.ox + p[0] * CUT.k, Y = CUT.oy + p[1] * CUT.k; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.stroke(); x.setLineDash([]); }
		if (CUT.hover && CUT.tool !== "lasso") { x.strokeStyle = "#fff"; x.lineWidth = 1; x.beginPath(); x.arc(CUT.hover[0], CUT.hover[1], +$("px-cut-size").value * CUT.k / 2, 0, Math.PI * 2); x.stroke(); }
	}
	function cutInfo() { var n = P.maskCount(CUT.mask), pct = n / CUT.mask.length * 100; $("px-cut-info").textContent = n ? "Picked " + (pct < 1 ? pct.toFixed(1) : Math.round(pct)) + "% of the picture. Ctrl+Z undoes." : "Draw round a part of the picture with the lasso, or paint over it. Pick by depth selects everything nearer than a point."; $("px-cut-new").disabled = $("px-cut-del").disabled = !n; }
	function cutPush() { CUT.undo.push(Uint8Array.from(CUT.mask)); if (CUT.undo.length > 30) CUT.undo.shift(); }
	function cutPt(e) { var b = cutStage.getBoundingClientRect(); return [(e.clientX - b.left - CUT.ox) / CUT.k, (e.clientY - b.top - CUT.oy) / CUT.k]; }
	$("px-cut-tool").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; CUT.tool = b.dataset.v; Array.prototype.forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); };
	cutStage.addEventListener("pointerdown", function (e) {
		if (!CUT.c || e.button > 0) return; cutStage.setPointerCapture(e.pointerId); cutPush(); var p = cutPt(e);
		if (CUT.tool === "lasso") CUT.path = [p]; else { var r = +$("px-cut-size").value / 2; P.stamp(CUT.mask, CUT.w, CUT.h, p[0], p[1], r, CUT.tool === "erase" || e.altKey ? 0 : 1); CUT.last = p; cutMaskImg(); }
		CUT.down = true; cutDraw();
	});
	cutStage.addEventListener("pointermove", function (e) {
		if (!CUT.c) return; var b = cutStage.getBoundingClientRect(); CUT.hover = [e.clientX - b.left, e.clientY - b.top];
		if (CUT.down) { var p = cutPt(e); if (CUT.tool === "lasso") CUT.path.push(p); else { P.stroke(CUT.mask, CUT.w, CUT.h, CUT.last, p, +$("px-cut-size").value / 2, CUT.tool === "erase" || e.altKey ? 0 : 1); CUT.last = p; cutMaskImg(); } }
		cutDraw();
	});
	cutStage.addEventListener("pointerup", function (e) {
		if (!CUT.down) return; CUT.down = false;
		if (CUT.tool === "lasso" && CUT.path) { if (CUT.path.length > 2) P.polyFill(CUT.mask, CUT.w, CUT.h, CUT.path, e.altKey ? 0 : 1); CUT.path = null; cutMaskImg(); }
		cutDraw(); cutInfo();
	});
	cutStage.addEventListener("pointerleave", function () { CUT.hover = null; if (CUT.c) cutDraw(); });
	$("px-cut-inv").onclick = function () { cutPush(); for (var i = 0; i < CUT.mask.length; i++) CUT.mask[i] = CUT.mask[i] ? 0 : 1; cutMaskImg(); cutDraw(); cutInfo(); };
	$("px-cut-clear").onclick = function () { cutPush(); CUT.mask.fill(0); cutMaskImg(); cutDraw(); cutInfo(); };
	$("px-cut-close").onclick = cutClose;
	$("px-ccut").onclick = cutOpen;
	window.addEventListener("resize", function () { if (CUT.c) cutFit(); });
	document.addEventListener("keydown", function (e) {
		if (!CUT.c) return;
		if (e.key === "Escape") { e.preventDefault(); cutClose(); return; }
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); var u = CUT.undo.pop(); if (u) { CUT.mask = u; cutMaskImg(); cutDraw(); cutInfo(); } return; }
		var k = { l: "lasso", b: "brush", e: "erase" }[e.key.toLowerCase()]; if (k && !/INPUT|SELECT/.test(e.target.tagName)) { var bt = document.querySelector('#px-cut-tool [data-v="' + k + '"]'); if (bt) bt.click(); }
	}, true);
	var depthT = 0;
	$("px-cut-depth").oninput = function () {
		var v = +this.value / 100, E = window.MESParallax; clearTimeout(depthT); if (!CUT.c || !E) return;
		depthT = setTimeout(function () {
			var go = function () { var g = CUT.dv; if (!v) return; cutPush(); var d = P.resample(g.d, g.w, g.h, CUT.w, CUT.h); CUT.mask = P.depthPick(d, 1 - v); cutMaskImg(); cutDraw(); cutInfo(); };
			if (CUT.dv) return go();
			$("px-cut-info").textContent = "Working out the depth (the first time downloads a small AI model)…";
			E.depthFor(null, CUT.c.canvas).then(function (g) { CUT.dv = g; go(); }).catch(function (er) { $("px-cut-info").textContent = "The AI depth did not work here: " + (er && er.message || er); });
		}, 200);
	};
	$("px-cut-subj").onclick = function () { // AI subject (IS-Net): picks the main thing in the picture
		var E = window.MESParallax, b = this; if (!CUT.c || !E || !E.subject) return;
		var go = function () { var g = CUT.sv; cutPush(); var m = new Uint8Array(g.d.length); for (var i = 0; i < m.length; i++) m[i] = g.d[i] > 0.5 ? 1 : 0; CUT.mask = m; cutMaskImg(); cutDraw(); cutInfo(); if (!P.maskCount(m)) $("px-cut-info").textContent = "The AI found no clear subject here. Use the lasso or the brush."; };
		if (CUT.sv && CUT.sv.w === CUT.w && CUT.sv.h === CUT.h) return go();
		var c = CUT.c; b.disabled = true; $("px-cut-info").textContent = "Finding the subject (the first time downloads an AI model, about " + E.isnetMB() + " MB)…";
		E.subject(c.canvas, function (pg) { if (pg && pg.status === "progress" && pg.total > 1e6) $("px-cut-info").textContent = "Downloading the AI model: " + Math.round(pg.loaded / 1e6) + " of " + Math.round(pg.total / 1e6) + " MB (only the first time)…"; else if (pg && pg.status === "subject") $("px-cut-info").textContent = "Finding the subject…"; })
			.then(function (g) { b.disabled = false; if (CUT.c !== c) return; CUT.sv = g; go(); })
			.catch(function (er) { b.disabled = false; $("px-cut-info").textContent = "The AI did not work here: " + (er && er.message || er); });
	};
	function cutAlpha(src, alpha, keep) { // copy of src with its alpha times alpha (keep) or times 1 - alpha (remove)
		var w = src.width, h = src.height, o = document.createElement("canvas"); o.width = w; o.height = h; var x = o.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0);
		var id = x.getImageData(0, 0, w, h); for (var i = 0; i < alpha.length; i++) id.data[i * 4 + 3] = Math.round(id.data[i * 4 + 3] * (keep ? alpha[i] : 1 - alpha[i])); x.putImageData(id, 0, 0); return o;
	}
	function fillBehind(src, mask, useAi, say) { // the card with the masked area painted in (AI, or the quick blur fill)
		var quick = function () { var w = src.width, h = src.height, x = src.getContext ? null : null, c2 = document.createElement("canvas"); c2.width = w; c2.height = h; var cx = c2.getContext("2d", { willReadFrequently: true }); cx.drawImage(src, 0, 0); var id = cx.getImageData(0, 0, w, h), known = new Uint8Array(w * h); for (var i = 0; i < known.length; i++) known[i] = mask[i] ? 0 : 1; P.fillHoles(id.data, w, h, known); cx.putImageData(id, 0, 0); return c2; };
		if (!useAi || !window.MESParallax) return Promise.resolve(quick());
		var files = 0;
		return MESParallax.inpaint(src, mask, function (pg) { if (pg && pg.total) { files = pg.loaded / pg.total; say("Downloading the AI fill model (" + Math.round(pg.total / 1e6) + " MB, only the first time)…", files * 0.8); } else if (pg && pg.status === "fill") say("AI is filling in the hole" + (pg.provider === "wasm" ? " (about 15 seconds on this device)…" : "…"), 0.85); })
			.catch(function (e) { toast("AI fill did not work here (" + (e && e.message || e) + "): used the quick fill.", 6000); return quick(); });
	}
	function cutApply(asCard) {
		var c = CUT.c; if (!c || !P.maskCount(CUT.mask)) return;
		var w = CUT.w, h = CUT.h, alpha = P.feather(CUT.mask, w, h, +$("px-cut-feather").value), mask = CUT.mask, useAi = $("px-cut-ai").checked;
		var hole = P.grow(mask, w, h, 3);
		busy(true, asCard ? "Making the new card…" : "Cutting…", 0.1); $("px-busy").style.zIndex = 2147483600; $("px-busy").style.position = "fixed"; cancelled = false;
		var piece = asCard ? cutAlpha(c.canvas, alpha, true) : null;
		var say = function (t, f) { busy(true, t, f); };
		(asCard ? fillBehind(c.canvas, hole, useAi, say) : Promise.resolve(cutAlpha(c.canvas, alpha, false))).then(function (rest) {
			if (cancelled) return;
			replaceCanvas(c, rest);
			if (asCard) { var n = addCard({ name: c.name.split(" · ")[0] + " · cut-out", canvas: piece, w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, fit: c.fit, size: c.size, dx: c.dx, dy: c.dy, d: +(c.d * 0.6).toPrecision(3) }); selId = n.id; }
			busy(false); $("px-busy").style.position = ""; $("px-busy").style.zIndex = ""; cutClose(); cardsChanged(true); moveChanged();
			toast(asCard ? "New card in front at " + fmtD(c.d * 0.6) + ". Change its distance in the list." : "Removed from “" + c.name + "”.");
		}).catch(function (e) { busy(false); $("px-busy").style.position = ""; $("px-busy").style.zIndex = ""; toast("Could not cut it out: " + (e && e.message || e)); });
	}
	function replaceCanvas(c, cv) { if (c.tex) c.tex.dispose(); c.tex = null; c.canvas = cv; c.thumb = null; c.blob = null; }
	$("px-cut-new").onclick = function () { cutApply(true); };
	$("px-cut-del").onclick = function () { cutApply(false); };

	/* ---------- pointer: drag the camera (camera view) or look round the scene (scene view), click = pick a card ---------- */
	function regionAt(x, y) {
		var g = regions; function inR(r) { return r && x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3]; }
		return inR(g.frame) ? "cam" : inR(g.scene) ? "scene" : null;
	}
	function pick(x, y, where) {
		if (!THREE) return;
		var r = where === "cam" ? regions.frame : regions.scene, cam = where === "cam" ? camA : camB;
		var nd = new THREE.Vector2(((x - r[0]) / r[2]) * 2 - 1, -((y - r[1]) / r[3]) * 2 + 1), rc = new THREE.Raycaster(); rc.setFromCamera(nd, cam);
		var hits = rc.intersectObjects(cardGroup.children, false).filter(function (h) { return (h.object.material.opacity || 0) > 0.05; });
		if (hits.length) { selId = hits[0].object.userData.card.id; renderList(); renderSel(); rebuild(); }
	}
	var drag = null;
	stage.addEventListener("pointerdown", function (e) {
		if (!cards.length || e.button > 2) return;
		var b = stage.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, where = regionAt(x, y); if (!where) return;
		drag = { x: x, y: y, x0: x, y0: y, where: where, moved: false, shift: e.shiftKey || e.button === 2, id: e.pointerId };
		stage.setPointerCapture(e.pointerId);
	});
	stage.addEventListener("contextmenu", function (e) { if (cards.length) e.preventDefault(); });
	stage.addEventListener("pointermove", function (e) {
		if (!drag || e.pointerId !== drag.id) return;
		var b = stage.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, dx = x - drag.x, dy = y - drag.y; drag.x = x; drag.y = y;
		if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > 4) drag.moved = true; if (!drag.moved) return;
		if (drag.where === "scene") { orb.yaw -= dx * 0.3; orb.pitch = Math.max(-85, Math.min(85, orb.pitch + dy * 0.3)); orb.set = true; dirty = true; return; }
		var i = curKeyIndex(); if (i < 0) { if (!drag.warned) { drag.warned = true; toast("Go to a keyframe (◀ ▶ or the diamonds on the time bar) or press ＋ Keyframe here, then drag to change the camera there.", 5000); } return; }
		play(false); var k = ownKeys(), q = k[i], fr = regions.frame, th = Math.tan(q.fov * Math.PI / 360), u = 2 * th * S.focus / fr[3];
		if (drag.shift) { q.yaw += dx * 0.12; q.pitch = Math.max(-80, Math.min(80, q.pitch + dy * 0.12)); }
		else { var bs = P.basis(q); q.x -= (bs.r[0] * dx - bs.u[0] * dy) * u; q.y -= (bs.r[1] * dx - bs.u[1] * dy) * u; q.z -= (bs.r[2] * dx - bs.u[2] * dy) * u; }
		keyEdited();
	});
	stage.addEventListener("pointerup", function (e) { if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null; if (!d.moved) pick(d.x, d.y, d.where); });
	stage.addEventListener("wheel", function (e) {
		if (!cards.length) return; var b = stage.getBoundingClientRect(), where = regionAt(e.clientX - b.left, e.clientY - b.top); if (!where) return;
		e.preventDefault();
		if (where === "scene") { orb.dist *= Math.pow(1.0015, e.deltaY); orb.set = true; dirty = true; return; }
		var i = curKeyIndex(); if (i < 0) { toast("Go to a keyframe first (◀ ▶), then the wheel moves the camera forward and back."); return; }
		var k = ownKeys(), q = k[i], f = P.lookDir(q.yaw, q.pitch), s = -e.deltaY * S.focus * 0.0006; q.x += f[0] * s; q.y += f[1] * s; q.z += f[2] * s; keyEdited();
	}, { passive: false });
	var keT = 0;
	function keyEdited() { updatePath(); dirty = true; checkEdges(); clearTimeout(keT); keT = setTimeout(function () { renderKeys(); showTime(); saveS(); Array.prototype.forEach.call(pre.children, function (b) { b.setAttribute("aria-pressed", "false"); }); }, 250); }

	/* ---------- saving the scene in this browser ---------- */
	var DB = "mes-parallax";
	function db() { return new Promise(function (res, rej) { var r = indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("kv"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function blobOf(c) { if (c.blob) return Promise.resolve(c.blob); return new Promise(function (res) { c.canvas.toBlob(function (b) { c.blob = b; res(b); }, "image/png"); }); }
	var saveT = 0;
	function saveCards() {
		clearTimeout(saveT); if (window.MESParallaxChanged) MESParallaxChanged();
		saveT = setTimeout(function () {
			Promise.all(cards.map(blobOf)).then(function (blobs) {
				var list = cards.map(function (c, i) { return { name: c.name, blob: blobs[i], w: c.w, h: c.h, u0: c.u0, v0: c.v0, u1: c.u1, v1: c.v1, d: c.d, size: c.size, dx: c.dx, dy: c.dy, op: c.op, vis: c.vis, kind: c.kind, fit: c.fit, autoFill: c.autoFill, bend: c.bend || null, sel: c.id === selId }; });
				return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(list, "scene"); tx.oncomplete = function () { d.close(); res(); }; tx.onerror = function () { d.close(); res(); }; }); });
			}).catch(function () { /* private mode */ });
		}, 900);
	}
	function restore() {
		return db().then(function (d) { return new Promise(function (res) { var tx = d.transaction("kv", "readonly"), g = tx.objectStore("kv").get("scene"); g.onsuccess = function () { res(g.result || null); }; tx.oncomplete = function () { d.close(); }; g.onerror = function () { res(null); }; }); })
			.then(function (list) {
				if (!list || !list.length) return false;
				return ensureGL().then(function () {
					return Promise.all(list.map(function (o) { return createImageBitmap(o.blob).then(function (bmp) { var c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); return c; }); })).then(function (cvs) {
						list.forEach(function (o, i) { var c = addCard(Object.assign({}, o, { canvas: cvs[i], blob: o.blob })); delete c.sel; if (o.sel) selId = c.id; });
						cardsChanged(true); moveChanged(); return true;
					});
				});
			}).catch(function () { return false; });
	}

	/* ---------- scene file (.mesparallax = stored ZIP of scene.json + cards/N.png, MESPar.sceneJson / readScene) + ☁ Cloud ---------- */
	var rev = 0, fileBusy = false;
	function sceneBytes() {
		if (!cards.length) return Promise.reject(new Error("Add a picture first."));
		if (!window.MESImg) return Promise.reject(new Error("The file tools did not load. Reload the page."));
		return Promise.all(cards.map(blobOf)).then(function (blobs) { return Promise.all(blobs.map(function (b) { return b.arrayBuffer(); })); }).then(function (bufs) {
			var si = -1; cards.forEach(function (c, i) { if (c.id === selId) si = i; });
			var j = P.sceneJson(S, custom, cards, si), files = [{ name: "scene.json", data: new TextEncoder().encode(JSON.stringify(j)) }];
			j.cards.forEach(function (c, i) { files.push({ name: c.file, data: new Uint8Array(bufs[i]) }); });
			return MESImg.zipStore(files);
		});
	}
	function isScene(f) { return /\.(mesparallax|zip)$/i.test(f && f.name || ""); }
	function openScene(u8, name) {
		var files = window.MESImg && MESImg.zipRead(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8)); if (!files) return Promise.reject(new Error("“" + (name || "This file") + "” is not a scene file."));
		var map = {}; files.forEach(function (f) { map[f.name] = f.data; });
		if (!map["scene.json"]) return Promise.reject(new Error("“" + (name || "This file") + "” has no scene in it."));
		var sc; try { sc = P.readScene(JSON.parse(new TextDecoder().decode(map["scene.json"]))); } catch (e) { return Promise.reject(e); }
		return ensureGL().then(function () {
			return Promise.all(sc.cards.map(function (o) {
				var d = map[o.file]; if (!d) throw new Error("A picture is missing from the file.");
				var blob = new Blob([d], { type: "image/png" });
				return createImageBitmap(blob).then(function (bmp) { var c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return { c: c, b: blob }; });
			}));
		}).then(function (cvs) {
			play(false); cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; selId = null;
			Object.keys(sc.settings).forEach(function (k) { S[k] = sc.settings[k]; }); custom = sc.keys; t = 0;
			sc.cards.forEach(function (o, i) { var c = addCard(Object.assign({}, o, { canvas: cvs[i].c, blob: cvs[i].b })); delete c.sel; delete c.file; if (o.sel) selId = c.id; });
			$("px-result").hidden = true; cardsChanged(true); syncMoveUI(); moveChanged(); play(true);
			toast("Opened “" + (name || "scene") + "”: " + cards.length + " card" + (cards.length === 1 ? "" : "s") + ".");
		});
	}
	$("px-fsave").onclick = function () {
		sceneBytes().then(function (u8) { download(new Blob([u8], { type: "application/zip" }), baseName().replace(/ 3D$/, "") + ".mesparallax"); toast("Saved. Open it here again with 📂 Open scene file, on any computer."); })
			.catch(function (e) { toast("Could not save the scene: " + (e && e.message || e)); });
	};
	$("px-fopen").onclick = function () { $("px-ffile").click(); };
	$("px-ffile").onchange = function () { var f = this.files && this.files[0]; this.value = ""; if (!f) return; openFile(f); };
	function openFile(f) {
		if (cards.length && !confirm("Open “" + f.name + "”? The cards here will be replaced (save them first if you want to keep them).")) return Promise.resolve();
		return f.arrayBuffer().then(function (b) { unlinkCloud(); return openScene(new Uint8Array(b), f.name); }).catch(function (e) { toast("Could not open it: " + (e && e.message || e), 6000); });
	}
	var CKEY = "mes-parallax:cloud", cdoc = { name: "" }, cloudRev = -1, cloudOpening = false;
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "parallax", folder: "MES Apps/Parallax", what: "scene", title: "MES 3D Photo & Parallax", defExt: "mesparallax", btnClass: "tu-btn", mount: $("px-cloudrow"), replaces: true,
		toast: function (m) { toast(m, 4000); },
		exts: [".mesparallax"], accept: [{ description: "3D Photo & Parallax scene", accept: { "application/zip": [".mesparallax"] } }],
		doc: function () { return cdoc; },
		name: function (d) { return d.name || baseName().replace(/ 3D$/, "") + ".mesparallax"; },
		bytes: function () { return sceneBytes(); },
		open: function (u8, name) {
			cdoc = { name: name }; cloudOpening = true;
			setTimeout(function () { openScene(u8, name).then(function () { cloudOpening = false; cloudRev = rev; keep(); }, function (e) { cloudOpening = false; toast("Could not open it: " + (e && e.message || e), 6000); }); }, 0);
			return cdoc;
		},
		dirty: function () { return cloudRev !== rev; },
		markDirty: function () { cloudRev = -1; },
		saved: function (d, name) { d.name = name; cloudRev = rev; keep(); }
	}) : null;
	function keep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: cdoc.__mclId, dir: l.dir })); } catch (e) { /* full */ } }
	function unlinkCloud() { if (!cloud || !cloud.linked(cdoc)) return; cdoc = { name: "" }; cloudRev = -1; try { localStorage.removeItem(CKEY); } catch (e) { /* ignore */ } cloud.refresh(); }
	function relinkCloud() {
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudRev = rev; cloud.refresh(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var rq = indexedDB.open("mes-cloud", 1); rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
		rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } };
	}
	var cT = 0;
	window.MESParallaxChanged = function () { rev++; if (!cloud || cloudOpening || !cloud.linked(cdoc)) return; clearTimeout(cT); cT = setTimeout(function () { if (!fileBusy && cards.length) cloud.changed(cdoc); }, 3000); };
	if (!window.MESCloud) $("px-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';

	/* ---------- making the video ---------- */
	var MUX = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js", outBlob = null, outName = "";
	function loadScript(src) { return new Promise(function (res, rej) { if (window.Mp4Muxer) return res(); var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function () { rej(new Error("Could not load " + src)); }; document.head.appendChild(s); }); }
	function offRenderer(W, H) {
		var c = document.createElement("canvas"); c.width = W; c.height = H;
		var r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false); r.setClearColor(S.bg, 1);
		var cam = new THREE.PerspectiveCamera(50, W / H, 0.02, 1e5); cam.rotation.order = "YXZ"; cam.layers.set(0);
		return { c: c, r: r, cam: cam, draw: function (time) { applyPose(cam, P.camAt(keys(), time)); r.clear(); r.render(scene, cam); }, done: function () { r.dispose(); try { r.forceContextLoss(); } catch (e) { /* ignore */ } } };
	}
	function baseName() { var c = cards[0]; return ((c ? c.name.split(" · ")[0] : "parallax") + " 3D").replace(/[^\w .-]+/g, "").trim() || "parallax"; }
	$("px-png").onclick = function () {
		if (!cards.length || !THREE) return; var z = P.parseSize(S.size), o = offRenderer(z.w, z.h); o.draw(t);
		o.c.toBlob(function (b) { o.done(); download(b, baseName() + " " + P.fmtTime(t).replace(/[:.]/g, "-") + ".png"); }, "image/png");
	};
	function download(b, name) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	$("px-rec").onclick = function () {
		if (!cards.length || !THREE) { toast("Add a picture first."); return; }
		play(false); cancelled = false;
		(window.VideoEncoder ? makeMp4() : makeWebm()).then(function (r) {
			if (!r) return; outBlob = r.blob; outName = baseName() + "." + r.ext;
			var v = $("px-vid"); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(outBlob); $("px-result").hidden = false;
			$("px-rinfo").textContent = r.w + " × " + r.h + ", " + P.fmtTime(r.dur) + ", " + (outBlob.size / 1e6).toFixed(1) + " MB";
			$("px-result").scrollIntoView({ block: "nearest", behavior: "smooth" });
		}).catch(function (e) { busy(false); if (e && e.message === "cancel") return; toast("The video could not be made: " + (e && e.message || e), 7000); });
	};
	async function makeMp4() {
		var z = P.parseSize(S.size), W = z.w, H = z.h, fps = S.fps, D = dur(), N = Math.max(1, Math.round(D * fps)), failed = null;
		busy(true, "Getting ready…", 0);
		await loadScript(MUX);
		var cfg = { codec: P.avcCodec(W, H, fps), width: W, height: H, bitrate: P.bitrate(W, H, fps), framerate: fps, avc: { format: "avc" } }, sup = null, hw = ["prefer-hardware", "no-preference", "prefer-software"];
		for (var q = 0; q < hw.length; q++) { cfg.hardwareAcceleration = hw[q]; try { sup = await VideoEncoder.isConfigSupported(cfg); } catch (e) { sup = null; } if (sup && sup.supported) break; }
		if (!sup || !sup.supported) throw new Error("this browser cannot make H.264 video at " + W + " × " + H + ". Pick a smaller size.");
		var muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: fps }, fastStart: "in-memory", firstTimestampBehavior: "offset" });
		var enc = new VideoEncoder({ output: function (ch, meta) { try { muxer.addVideoChunk(ch, meta); } catch (e) { failed = e; } }, error: function (e) { failed = e; } });
		enc.configure(sup.config || cfg);
		var o = offRenderer(W, H);
		try {
			for (var i = 0; i < N; i++) {
				if (failed) throw failed; if (cancelled) throw new Error("cancel");
				o.draw(i / fps);
				var fr = new VideoFrame(o.c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
				enc.encode(fr, { keyFrame: i % (fps * 2) === 0 }); fr.close();
				while (enc.encodeQueueSize > 6 && !failed) await new Promise(function (res) { enc.addEventListener("dequeue", res, { once: true }); setTimeout(res, 50); });
				if (i % 8 === 0) { busy(true, "Making the video: frame " + (i + 1) + " of " + N, i / N); await new Promise(function (res) { setTimeout(res, 0); }); }
			}
			await enc.flush(); if (failed) throw failed; muxer.finalize();
		} finally { o.done(); try { enc.close(); } catch (e) { /* closed */ } busy(false); }
		return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4", w: W, h: H, dur: N / fps };
	}
	function makeWebm() { // no WebCodecs: play it in real time into MediaRecorder
		var z = P.parseSize(S.size), W = Math.min(z.w, 1920), H = Math.round(W * z.h / z.w), D = dur(), o = offRenderer(W, H);
		if (!o.c.captureStream || !window.MediaRecorder) { o.done(); return Promise.reject(new Error("this browser cannot record video. Use Chrome, Edge, Brave or a recent Safari.")); }
		var st = o.c.captureStream(S.fps), type = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].filter(function (x) { return MediaRecorder.isTypeSupported(x); })[0], rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: P.bitrate(W, H, S.fps) }), parts = [];
		return new Promise(function (res, rej) {
			rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); };
			rec.onstop = function () { o.done(); busy(false); if (cancelled) return rej(new Error("cancel")); res({ blob: new Blob(parts, { type: type }), ext: /mp4/.test(type) ? "mp4" : "webm", w: W, h: H, dur: D }); };
			var t0 = performance.now(); rec.start(250);
			(function tick() { var tt = (performance.now() - t0) / 1000; if (tt >= D || cancelled) { o.draw(D); rec.stop(); return; } o.draw(tt); busy(true, "Recording in real time: " + P.fmtTime(tt) + " of " + P.fmtTime(D), tt / D); setTimeout(tick, 1000 / S.fps); })();
		});
	}
	$("px-dl").onclick = function () { if (outBlob) download(outBlob, outName); };
	$("px-tovideo").onclick = function () { if (!outBlob || !window.MESImg) return; MESImg.handoffSend("/video", [new File([outBlob], outName, { type: outBlob.type })]).catch(function (e) { toast("Could not hand the video over: " + (e && e.message || e)); }); };

	/* ---------- start ---------- */
	var glP = null;
	function ensureGL() { if (!glP) glP = loadThree().then(function () { initGL(); }); return glP; }
	function addPanel() { if (window.MESPanel && !addPanel.done) { addPanel.done = 1; MESPanel.add($("px-view"), { bar: $("px-vbtns"), onChange: function () { setTimeout(function () { dirty = true; }, 40); } }); } }
	addPanel(); if (!addPanel.done) window.addEventListener("load", addPanel);
	syncMoveUI(); moveChanged();
	ensureGL().then(function () {
		return restore().then(function (had) {
			if (had) relinkCloud();
			var hand = window.MESImg && MESImg.handoffReceive ? MESImg.handoffReceive() : Promise.resolve([]);
			return hand.then(function (files) { if (files && files.length) { if (had) { cards.forEach(function (c) { if (c.tex) c.tex.dispose(); }); cards = []; custom = null; } return addFiles(files); } });
		});
	}).catch(function (e) { toast("3D drawing could not start here: " + (e && e.message || e), 8000); });

	window.MESParallaxDebug = { render: function () { render(); }, setT: setT, state: function () { return { t: t, cards: cards.length, keys: keys(), S: S, regions: regions }; }, sample: function () { $("px-sample").click(); }, sceneBytes: function () { return sceneBytes(); }, openScene: openScene, cut: function () { cutOpen(); return CUT; } };
})();
