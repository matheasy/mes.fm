/* MES Photo Editor tools, part 1: pointer dispatch (pan / pinch / tools), overlay, move + transform, selection tools, crop, painting (brush, eraser,
 * clone stamp, retouch), bucket, gradient, eyedropper, hand, zoom. Each tool = {id, name, key, icon, opts, ui, down, move, up, overlay, ...}. */
(function () {
	"use strict";
	var PE = window.PE, P = window.MESPixel, mk = PE.mk;
	PE.tools = {}; PE.toolOrder = []; PE.toolId = "move"; PE.opt = {}; PE.ptr = { x: 0, y: 0, inside: false };
	PE.defTool = function (t) { PE.tools[t.id] = t; PE.toolOrder.push(t.id); PE.opt[t.id] = JSON.parse(JSON.stringify(t.opts || {})); };
	PE.tool = function () { return PE.tools[PE.toolId]; };
	PE.setTool = function (id) { if (!PE.tools[id]) return; var old = PE.tool(); if (old && old.cancel) old.cancel(); PE.toolId = id; PE.emit("tool"); PE.invalidateOverlay(); };
	function rgba(hex, a) { var c = P.hexToRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
	PE.rgba = rgba;
	function ev2(e) { var p = PE.toDoc(e.clientX, e.clientY); return { x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, pressure: e.pointerType === "pen" ? (e.pressure || 0.5) : 1, pen: e.pointerType === "pen", e: e }; }

	/* ---------- pointer dispatch ---------- */
	/* a pen (Apple Pencil, S Pen, tablet) draws; once one was used, a finger moves the page instead of painting, and the hand that rests on the screen does nothing */
	var PAINT = /^(brush|eraser|smudge|clone|retouch|objerase|lasso)$/, penSeen = false;
	function penDown() { return Object.keys(down).some(function (k) { return down[k].pen; }); }
	var down = {}, gesture = null, panning = null, spaceDown = false, current = null;
	PE.setSpace = function (v) { spaceDown = v; };
	PE.pointerBusy = function () { return Object.keys(down).length > 0 || !!current; };   // a stroke / drag is going on (auto-save to the project file waits)
	PE.initPointer = function () {
		var el = PE.els.over;
		el.addEventListener("pointerdown", function (e) {
			if (!PE.doc) return; var pen = e.pointerType === "pen", palm = e.pointerType === "touch" && penSeen && PAINT.test(PE.toolId);
			if (pen) { penSeen = true; if (Object.keys(down).length) { if (current && current.abort) current.abort(); current = gesture = panning = null; down = {}; } } else if (penDown()) return;
			el.setPointerCapture(e.pointerId); down[e.pointerId] = { x: e.clientX, y: e.clientY, pen: pen };
			var n = Object.keys(down).length;
			if (n === 2) { if (current && current.abort) current.abort(); current = null; startGesture(); return; }
			if (n > 2) return;
			if (e.button === 1 || e.button === 2 && false || spaceDown || palm || PE.toolId === "hand") { panning = { x: e.clientX, y: e.clientY }; el.style.cursor = "grabbing"; return; }
			if (e.button !== 0) return;
			var t = PE.tool(); if (t.down) { current = t; t.down(ev2(e)); }
		});
		el.addEventListener("pointermove", function (e) {
			var r = el.getBoundingClientRect(); PE.ptr.x = e.clientX - r.left; PE.ptr.y = e.clientY - r.top; PE.ptr.inside = true;
			if (down[e.pointerId]) down[e.pointerId] = { x: e.clientX, y: e.clientY, pen: down[e.pointerId].pen }; else if (e.pointerType === "touch") return;
			if (gesture) { moveGesture(); return; }
			if (panning) { PE.panBy(e.clientX - panning.x, e.clientY - panning.y); panning = { x: e.clientX, y: e.clientY }; return; }
			var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e]; if (!evs.length) evs = [e];
			if (current && current.move && down[e.pointerId]) evs.forEach(function (c) { current.move(ev2(c)); });
			else { var t = PE.tool(); if (t.hover) t.hover(ev2(e)); }
			PE.emit("pointer", PE.toDoc(e.clientX, e.clientY)); PE.invalidateOverlay();
		});
		function end(e) {
			if (!down[e.pointerId]) return; delete down[e.pointerId];
			if (gesture) { if (Object.keys(down).length < 2) gesture = null; return; }
			if (panning) { panning = null; el.style.cursor = ""; return; }
			if (current) { var t = current; current = null; if (t.up) t.up(ev2(e)); }
			if (PE.focusText) setTimeout(PE.focusText, 0);
			PE.invalidateOverlay();
		}
		el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
		el.addEventListener("mousedown", function (e) { if (PE.textEditing && PE.textEditing()) e.preventDefault(); });   // keep the keyboard on the text being edited (no blur, no end of the edit)
		el.addEventListener("pointerleave", function () { PE.ptr.inside = false; PE.invalidateOverlay(); });
		el.addEventListener("dblclick", function (e) { var t = PE.tool(); if (t.dbl && PE.doc) t.dbl(ev2(e)); });
		el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
		el.addEventListener("wheel", function (e) {
			if (!PE.doc) return; e.preventDefault(); var r = el.getBoundingClientRect();
			if (e.ctrlKey || e.metaKey) PE.setZoom(PE.view.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX - r.left, e.clientY - r.top);
			else if (e.altKey) PE.setZoom(PE.view.zoom * Math.exp(-e.deltaY * 0.004), e.clientX - r.left, e.clientY - r.top);
			else PE.panBy(-(e.shiftKey ? e.deltaY : e.deltaX), -(e.shiftKey ? 0 : e.deltaY));
		}, { passive: false });
	};
	function startGesture() { var k = Object.keys(down), a = down[k[0]], b = down[k[1]]; gesture = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, z: PE.view.zoom }; }
	function moveGesture() {
		var k = Object.keys(down); if (k.length < 2) return; var a = down[k[0]], b = down[k[1]], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, r = PE.els.over.getBoundingClientRect();
		PE.panBy(cx - gesture.cx, cy - gesture.cy); PE.setZoom(gesture.z * d / gesture.d, cx - r.left, cy - r.top); gesture.cx = cx; gesture.cy = cy;
	}

	/* ---------- overlay: selection ants, tool overlays, brush cursor ---------- */
	var ants = { key: "", a: null, b: null }, phase = 0;
	function buildAnts() {
		var v = PE.view, s = PE.sel; if (!s) return null; var key = [s.ver, v.zoom, v.px, v.py, v.w, v.h, v.dpr].join(","); if (ants.key === key) return ants;
		var W = Math.round(v.w * v.dpr), Hh = Math.round(v.h * v.dpr), t = PE.tmp("ants", W, Hh), x = t.getContext("2d"), z = v.zoom * v.dpr;
		x.setTransform(z, 0, 0, z, v.px * v.dpr, v.py * v.dpr); x.imageSmoothingEnabled = z < 2; x.drawImage(s.c, 0, 0);
		var src = x.getImageData(0, 0, W, Hh).data, ia = new ImageData(W, Hh), ib = new ImageData(W, Hh), da = ia.data, db = ib.data, T = v.dpr >= 1.5 ? 2 : 1, dl = Math.round(4 * T);   // round 9: ants 2 device px wide on hi-dpi screens (1 px was hard to see)
		var out = function (xx, y) { return xx < 0 || y < 0 || xx >= W || y >= Hh || src[(y * W + xx) * 4 + 3] <= 127; };
		for (var y = 0; y < Hh; y++) for (var xx = 0; xx < W; xx++) {
			var i = (y * W + xx) * 4; if (src[i + 3] <= 127) continue;
			var edge = false; for (var k = 1; k <= T && !edge; k++) edge = out(xx - k, y) || out(xx + k, y) || out(xx, y - k) || out(xx, y + k); if (!edge) continue;
			var on = (Math.floor((xx + y) / dl)) & 1, o = on ? 255 : 0, o2 = on ? 0 : 255;
			da[i] = da[i + 1] = da[i + 2] = o; da[i + 3] = 255; db[i] = db[i + 1] = db[i + 2] = o2; db[i + 3] = 255;
		}
		var ca = mk(W, Hh), cb = mk(W, Hh), ct = mk(W, Hh), tx = ct.getContext("2d"); ca.getContext("2d").putImageData(ia, 0, 0); cb.getContext("2d").putImageData(ib, 0, 0);
		tx.drawImage(t, 0, 0); tx.globalCompositeOperation = "source-in"; tx.fillStyle = "rgba(40,120,255,0.34)"; tx.fillRect(0, 0, W, Hh);   // a light blue wash over what is selected (shown while a selection tool is in hand)
		ants = { key: key, a: ca, b: cb, tint: ct }; return ants;
	}
	setInterval(function () { if (PE.sel && !document.hidden) { phase ^= 1; PE.invalidateOverlay(); } }, 450);
	PE.drawOverlay = function () {
		var c = PE.els.over, v = PE.view; if (!c || !v.w) return; var W = Math.round(v.w * v.dpr), Hh = Math.round(v.h * v.dpr);
		if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; }
		var x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, Hh); if (!PE.doc) return;
		if (PE.sel && !PE.selHidden) { var a = buildAnts(); if (a) { var to = PE.opt[PE.toolId]; if ((/^(marquee|lasso|wand)$/.test(PE.toolId) || PE.selTint) && !(to && to.tint === false) && !(PE.modalOpen && PE.modalOpen()) && !PE.quickAdjOpen) x.drawImage(a.tint, 0, 0); x.drawImage(phase ? a.b : a.a, 0, 0); } }   // 2026-12-03: the blue wash hid the real colours (subscriber): never while an adjustment window is open, and "Blue tint" turns it off
		x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
		var t = PE.tool(); if (t && t.overlay) t.overlay(x, v);
		if (PE.guides && PE.guides.length) {   // snap guides: magenta = the canvas (edges, centre), cyan = another layer
			x.lineWidth = 1; ["c", "l"].forEach(function (kind) { x.strokeStyle = kind === "c" ? "#ff3df0" : "#22d3ee"; x.beginPath(); PE.guides.forEach(function (g) { if ((g.k || "c") !== kind) return; if (g.v != null) { var sx = Math.round(g.v * v.zoom + v.px) + 0.5; x.moveTo(sx, 0); x.lineTo(sx, v.h); } else { var sy = Math.round(g.h * v.zoom + v.py) + 0.5; x.moveTo(0, sy); x.lineTo(v.w, sy); } }); x.stroke(); });
		}
		if (PE.ptr.inside && t && t.cursorSize && !PE.spaceHeld) {
			var r = t.cursorSize() * v.zoom / 2; if (r > 1) { x.lineWidth = 1; x.strokeStyle = "rgba(0,0,0,0.85)"; x.beginPath(); x.arc(PE.ptr.x, PE.ptr.y, r, 0, 6.2832); x.stroke(); x.strokeStyle = "rgba(255,255,255,0.9)"; x.beginPath(); x.arc(PE.ptr.x, PE.ptr.y, r + 1, 0, 6.2832); x.stroke(); }
		}
	};
	/* round 9: the outline of a selected layer: a dark line under a bright blue one, so it shows on light and dark pictures alike */
	PE.selOutline = function (x, pts, faint) {
		x.save(); x.lineJoin = "round"; x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath();
		x.strokeStyle = "rgba(0,0,0,0.55)"; x.lineWidth = faint ? 2.5 : 3.5; x.stroke(); x.strokeStyle = faint ? "rgba(77,163,255,0.8)" : "#3b9bff"; x.lineWidth = faint ? 1 : 1.75; x.stroke(); x.restore();
	};
	/* a small name tag above a box (screen points), e.g. "Title text" or "3 layers" */
	PE.selTag = function (x, pts, label, col) {
		var minY = Infinity, lx = 0; pts.forEach(function (p) { if (p.y < minY - 0.5 || (Math.abs(p.y - minY) < 0.5 && p.x < lx)) { minY = p.y; lx = p.x; } });
		x.save(); x.font = "600 11px system-ui,sans-serif"; var t = label.length > 40 ? label.slice(0, 39) + "…" : label, w = x.measureText(t).width + 12, y = Math.max(2, minY - 20);
		x.fillStyle = col || "rgba(26,115,232,0.95)"; x.beginPath(); if (x.roundRect) x.roundRect(lx, y, w, 17, 4); else x.rect(lx, y, w, 17); x.fill(); x.fillStyle = "#fff"; x.fillText(t, lx + 6, y + 12.5); x.restore();
	};
	PE.handleBox = function (x, cx, cy, s) { x.fillStyle = "#fff"; x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.rect(cx - s, cy - s, s * 2, s * 2); x.fill(); x.stroke(); };

	/* ---------- small helpers ---------- */
	function saveOpt(id) { PE.emit("opts", id); }
	PE.sample = function (x, y, n, merged) {
		var h = Math.floor(n / 2), c = mk(n, n), cx = c.getContext("2d"), L = PE.active();
		if (merged || !L) PE.doc.layers.forEach(function (l) { PE.drawLayer(cx, l, [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h], "smp", n, n); });
		else PE.drawLayer(cx, L, [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h], "smp", n, n);
		var d = cx.getImageData(0, 0, n, n).data, r = 0, g = 0, b = 0, a = 0, k = n * n; for (var i = 0; i < d.length; i += 4) { var al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; }
		if (!a) return null; return { r: r / a, g: g / a, b: b / a, a: a / k / 255 };
	};
	/* composite a document-space canvas onto the active layer (or its mask), restricted to the selection */
	PE.paintInto = function (L, src, dx, dy, o) {
		o = o || {}; var cv = (o.target === "mask" && L.mask) ? L.mask : L.canvas, og = PE.origin(L), x = cv.getContext("2d"), w = src.width, h = src.height, s = src;
		if (PE.sel) { s = PE.tmp("pi", w, h); s.getContext("2d").drawImage(src, 0, 0); PE.restrictToSel(s.getContext("2d"), Math.round(dx), Math.round(dy), w, h); }
		x.save(); x.globalAlpha = o.alpha == null ? 1 : o.alpha; x.globalCompositeOperation = o.erase ? "destination-out" : "source-over"; x.drawImage(s, Math.round(dx) - og.x, Math.round(dy) - og.y); x.restore(); L.rev++;
	};

	/* ---------- Move + free transform: one layer, a group, or several layers at once ----------
	 * The Move tool acts on PE.moveSet(): the layers picked in the Layers panel (Ctrl / Shift-click) or with a rubber band on the canvas, else the active layer.
	 * Snapping (MESPixel.snapBox / snapAxis): the canvas edges + centre lines and, with "Snap to other layers", every other visible layer's visible box
	 * (its non-transparent pixels, so a text snaps by its letters, not by the padding around them). 6 screen px; Ctrl (or Alt while moving) = no snapping. */
	var HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
	/* round 12: a layer cropped with Crop Layer gets its box, handles and rotate handle on the part that shows (the crop box), not the whole hidden canvas.
	 * frameOf = that box in layer pixels measured from the layer's centre; fpt = a point of it in picture coordinates (u, v = -1..1 across it) */
	function frameOf(L) { var W = L.canvas.width, H = L.canvas.height, cr = !isTxt(L) && L.crop; return cr ? { x0: cr.x - W / 2, y0: cr.y - H / 2, w: cr.w, h: cr.h } : { x0: -W / 2, y0: -H / 2, w: W, h: H }; }
	function fpt(L, u, v, f) { f = f || frameOf(L); var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (f.x0 + (u + 1) / 2 * f.w) * L.sx, ly = (f.y0 + (v + 1) / 2 * f.h) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	function cropped(L) { return !!(L && L.crop && !isTxt(L) && !PE.isGroup(L)); }
	function handleScreen(L, hd) { var p = fpt(L, hd[0], hd[1]); return PE.toScreen(p.x, p.y); }
	/* round 10: a text layer's box is the frame round its words (PE.textFramePt), not the padded layer canvas: one box, no second bigger one */
	function isTxt(L) { return !!(L && L.type === "text" && L.text && PE.textFramePt); }
	function hScreen(L, hd) { if (isTxt(L)) { var d = PE.textFramePt(L, hd[0], hd[1]); return PE.toScreen(d.x, d.y); } return handleScreen(L, hd); }
	PE.rotHandlePt = function (L) { var h = rotHandle(L); return { x: h.x, y: h.y }; };
	function boxCorners(L) { if (isTxt(L)) return PE.textFrameCorners(L); if (cropped(L)) { var f = frameOf(L); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { var p = fpt(L, q[0], q[1], f); return [p.x, p.y]; }); } return PE.corners(L); }
	function boxHandle(b, hd) { return PE.toScreen(b.x + (hd[0] + 1) / 2 * b.w, b.y + (hd[1] + 1) / 2 * b.h); }
	function scr(e) { var r = PE.els.over.getBoundingClientRect(); return { x: e.sx - r.left, y: e.sy - r.top }; }
	/* round 9: the round rotate handle on a stem above the layer's top edge (it turns with the layer) */
	var angleBox = {};
	/* round 11: for a text layer the handle stands on the middle of its box (the box is not always centred on the layer: a shadow to one side) */
	function rotHandle(L) { var T = hScreen(L, [0, -1]), C = isTxt(L) || cropped(L) ? hScreen(L, [0, 0]) : PE.toScreen(L.cx, L.cy), dx = T.x - C.x, dy = T.y - C.y, l = Math.hypot(dx, dy); if (l < 1) { dx = Math.sin(L.rot); dy = -Math.cos(L.rot); l = 1; } return { x: T.x + dx / l * 28, y: T.y + dy / l * 28, tx: T.x, ty: T.y }; }
	function drawRotHandle(x, L, rot) {
		var h = rotHandle(L); x.save(); x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(h.tx, h.ty); x.lineTo(h.x, h.y); x.stroke();
		x.fillStyle = rot ? "#1a73e8" : "#fff"; x.beginPath(); x.arc(h.x, h.y, 7, 0, Math.PI * 2); x.fill(); x.stroke();
		x.strokeStyle = rot ? "#fff" : "#1a73e8"; x.lineWidth = 1.4; x.beginPath(); x.arc(h.x, h.y, 3.6, -Math.PI * 0.9, Math.PI * 0.55); x.stroke();   // a little turning arrow
		var ax = h.x + 3.6 * Math.cos(Math.PI * 0.55), ay = h.y + 3.6 * Math.sin(Math.PI * 0.55); x.beginPath(); x.moveTo(ax - 2.6, ay + 0.4); x.lineTo(ax + 0.6, ay - 2.4); x.lineTo(ax + 1.2, ay + 1.6); x.closePath(); x.fillStyle = rot ? "#fff" : "#1a73e8"; x.fill();
		if (rot && rot.at) { var lbl = P.angleDeg(L.rot) + "°", sp = PE.toScreen(rot.at.x, rot.at.y); x.font = "600 12px system-ui,sans-serif"; var w = x.measureText(lbl).width + 12; x.fillStyle = "rgba(20,20,28,0.88)"; x.fillRect(sp.x + 14, sp.y + 10, w, 20); x.fillStyle = "#fff"; x.fillText(lbl, sp.x + 20, sp.y + 24); }
		x.restore();
	}
	var ROT_CUR = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M12 4a8 8 0 1 1-7.4 5' fill='none' stroke='white' stroke-width='4'/><path d='M12 4a8 8 0 1 1-7.4 5' fill='none' stroke='black' stroke-width='2'/><path d='M1 6l4.5 4.5L8 5z' fill='black' stroke='white'/></svg>\") 12 12, crosshair";
	function handleCursor(A, e) {
		var o = PE.opt.move; if (!A || !o.handles || PE.moveSet().length !== 1 || PE.isGroup(A) || A.locked || !A.visible) return "default"; var sp = scr(e), i;
		var rh = rotHandle(A); if (Math.hypot(rh.x - sp.x, rh.y - sp.y) < 11) return ROT_CUR;
		var isText = A.type === "text" && A.text;
		if (isText) { for (i = 0; i < 8; i += 2) { if (A.text.fit) break; var st = hScreen(A, HANDLES[i]); if (Math.hypot(st.x - sp.x, st.y - sp.y) < 10) { var C0 = hScreen(A, [0, 0]), q0 = ((Math.round(Math.atan2(st.y - C0.y, st.x - C0.x) * 180 / Math.PI / 45) % 4) + 4) % 4; return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][q0]; } } }
		else for (i = 0; i < 8; i++) { var s = handleScreen(A, HANDLES[i]); if (Math.hypot(s.x - sp.x, s.y - sp.y) < 9) { var ang = Math.atan2(s.y - PE.toScreen(A.cx, A.cy).y, s.x - PE.toScreen(A.cx, A.cy).x) * 180 / Math.PI, q = ((Math.round(ang / 45) % 4) + 4) % 4; return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][q]; } }
		for (i = 0; i < 4; i++) { var c = hScreen(A, HANDLES[i * 2]), dd = Math.hypot(c.x - sp.x, c.y - sp.y); if (dd >= 10 && dd < 30 && !PE.layerAtPoint(A, e.x, e.y)) return ROT_CUR; }
		return PE.layerAtPoint(A, e.x, e.y) ? "move" : "default";
	}
	PE.rotateLayerBy = function (deg) { var L = PE.active(); if (!L) return; if (PE.isGroup(L)) { PE.toast("Groups can't be turned yet: select a layer inside it"); return; } if (L.locked) { PE.toast("This layer is locked"); return; } L.rot = P.degToRot(P.angleDeg(L.rot) + deg); PE.invalidate(); PE.commit("Rotate layer " + (deg > 0 ? "right" : "left") + " 90°"); PE.emit("opts", "move"); };
	var mv = null, hoverTM = null, hoverPick = null;
	function pickTarget(hit, L, groupsOn) {
		if (!groupsOn) return hit; var anc = PE.ancestorsOf(hit); if (!anc.length) return hit; if (L === hit) return hit; if (L && anc.indexOf(L) >= 0) return L;
		if (L && PE.topGroupOf(L) === PE.topGroupOf(hit)) return hit; return PE.topGroupOf(hit);
	}
	/* the layers the Move tool works on (a group in the list stands for its members, so a member listed as well is dropped) */
	PE.moveSet = function () {
		if (!PE.doc) return []; var m = PE.multi ? PE.multi() : [], A = PE.active(), list = m.length > 1 ? m : (A ? [A] : []);
		return list.filter(function (L) { return !PE.ancestorsOf(L).some(function (g) { return list.indexOf(g) >= 0; }); });
	};
	function leaves(set) { var out = []; set.forEach(function (L) { (PE.isGroup(L) ? PE.descendants(L) : [L]).forEach(function (k) { if (!PE.isGroup(k) && out.indexOf(k) < 0) out.push(k); }); }); return out; }
	/* visible box: the non-transparent part of a layer, in document coordinates (cached per pixel revision); null = nothing visible */
	function visLocal(L) {
		var c = L.canvas, v = L._vb, ck = L.crop ? [L.crop.x, L.crop.y, L.crop.w, L.crop.h].join(",") : ""; if (v && v.rev === L.rev && v.c === c && v.ck === ck) return v.r;
		var r = { x: 0, y: 0, w: c.width, h: c.height };
		if (c.width * c.height <= 16e6) { try { r = P.opaqueBounds(c.getContext("2d").getImageData(0, 0, c.width, c.height).data, c.width, c.height, 8); } catch (x) { } }
		if (r && L.crop) { var cr = L.crop, x0 = Math.max(r.x, cr.x), y0 = Math.max(r.y, cr.y), x1 = Math.min(r.x + r.w, cr.x + cr.w), y1 = Math.min(r.y + r.h, cr.y + cr.h); r = x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; }   // only what the crop box shows
		L._vb = { rev: L.rev, c: c, r: r, ck: ck }; return r;
	}
	function locToDoc(L, u, v) { var c = Math.cos(L.rot), s = Math.sin(L.rot), lx = (u - L.canvas.width / 2) * L.sx, ly = (v - L.canvas.height / 2) * L.sy; return { x: L.cx + c * lx - s * ly, y: L.cy + s * lx + c * ly }; }
	PE.visBox = function (L) {
		if (PE.isGroup(L)) return P.unionBox(PE.descendants(L).filter(function (k) { return !PE.isGroup(k) && PE.effVisible(k); }).map(PE.visBox));
		var r = visLocal(L); if (!r) return null; var pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(function (q) { return locToDoc(L, q[0], q[1]); });
		var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; }), x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys); return { x: x0, y: y0, w: Math.max.apply(null, xs) - x0, h: Math.max.apply(null, ys) - y0 };
	};
	function setBox(set) { return P.unionBox(set.map(function (L) { return PE.bounds(L); })); }
	function targetsFor(moving) {
		var o = PE.opt.move, d = PE.doc, boxes = [];
		if (o.snapLayers) d.layers.forEach(function (L) { if (PE.isGroup(L) || moving.indexOf(L) >= 0 || !PE.effVisible(L) || L.opacity <= 0) return; var b = PE.visBox(L); if (b && b.w > 0 && b.h > 0) boxes.push(b); });
		return P.snapTargets(o.snap ? d.w : null, o.snap ? d.h : null, boxes);
	}
	function snapOn(e) { var o = PE.opt.move; return (o.snap || o.snapLayers) && !e.ctrl; }
	function guidesFrom(gx, gy) { PE.guides = gx.map(function (g) { return { v: g.p, k: g.k }; }).concat(gy.map(function (g) { return { h: g.p, k: g.k }; })); }
	function th() { return 6 / PE.view.zoom; }
	function startMove(set, e) {
		set = set.filter(function (L) { return !L.locked; }); if (!set.length) { PE.toast("This layer is locked"); mv = null; return; }
		var items = leaves(set).filter(function (k) { return !k.locked; });
		mv = { kind: "move", set: set, items: items.map(function (k) { return [k, k.cx, k.cy]; }), p0: e, moved: false, box0: P.unionBox(items.filter(PE.effVisible).map(PE.visBox)), tg: targetsFor(items) };
	}
	function rotStart(A, e) { var pin = cropped(A), p = pin ? fpt(A, 0, 0) : { x: A.cx, y: A.cy }; return { kind: "rot", L: A, px: p.x, py: p.y, pin: pin, cx0: A.cx, cy0: A.cy, a0: Math.atan2(e.y - p.y, e.x - p.x), rot0: A.rot }; }
	/* round 12: resize a cropped layer by its crop box: the opposite side (Alt: the middle) of the box stays put; corners keep the shape unless Shift */
	function cropScale(m, e) {
		var L = m.L, f = frameOf(L), hd = m.h, c = Math.cos(m.rot), s = Math.sin(m.rot), sx0 = m.sx0, sy0 = m.sy0;
		var qx = e.alt || !hd[0] ? f.x0 + f.w / 2 : f.x0 + (1 - hd[0]) / 2 * f.w, qy = e.alt || !hd[1] ? f.y0 + f.h / 2 : f.y0 + (1 - hd[1]) / 2 * f.h;
		var Ax = m.cx0 + c * qx * sx0 - s * qy * sy0, Ay = m.cy0 + s * qx * sx0 + c * qy * sy0, dx = e.x - Ax, dy = e.y - Ay, lx = c * dx + s * dy, ly = -s * dx + c * dy;
		var W0 = f.w * Math.abs(sx0), H0 = f.h * Math.abs(sy0), k = e.alt ? 2 : 1;
		var nw = hd[0] ? Math.max(2, lx * Math.sign(hd[0] * sx0 || 1) * k) : W0, nh = hd[1] ? Math.max(2, ly * Math.sign(hd[1] * sy0 || 1) * k) : H0;
		var uniform = (hd[0] && hd[1]) ? !e.shift : e.shift;
		if (uniform && hd[0] && hd[1]) { var g = Math.max(nw / W0, nh / H0); nw = W0 * g; nh = H0 * g; } else if (uniform) { var g2 = hd[0] ? nw / W0 : nh / H0; nw = W0 * g2; nh = H0 * g2; }
		var sx = Math.sign(sx0 || 1) * nw / f.w, sy = Math.sign(sy0 || 1) * nh / f.h;
		L.sx = sx; L.sy = sy; L.cx = Ax - (c * qx * sx - s * qy * sy); L.cy = Ay - (s * qx * sx + c * qy * sy);
	}
	/* one layer's resize, as before: from the dragged handle (Shift = the other proportion rule, Alt = from the centre) */
	function scaleDims(m, e) {
		var L = m.L, c = Math.cos(m.rot), s = Math.sin(m.rot), dx2 = e.x - m.cx0, dy2 = e.y - m.cy0, lx = c * dx2 + s * dy2, ly = -s * dx2 + c * dy2, hd = m.h, W0 = L.canvas.width * Math.abs(m.sx0), H0 = L.canvas.height * Math.abs(m.sy0);
		var ax = e.alt ? 0 : -hd[0] * W0 / 2, ay = e.alt ? 0 : -hd[1] * H0 / 2, nw = hd[0] ? Math.max(2, (lx - ax) * hd[0] * (e.alt ? 2 : 1)) : W0, nh = hd[1] ? Math.max(2, (ly - ay) * hd[1] * (e.alt ? 2 : 1)) : H0;
		var uniform = (hd[0] && hd[1]) ? !e.shift : e.shift;
		if (uniform && hd[0] && hd[1]) { var f = Math.max(nw / W0, nh / H0); nw = W0 * f; nh = H0 * f; } else if (uniform) { var f2 = hd[0] ? nw / W0 : nh / H0; nw = W0 * f2; nh = H0 * f2; }
		return { nw: nw, nh: nh, uniform: uniform, W0: W0, H0: H0, ax: ax, ay: ay };
	}
	function applyDims(m, d, nw, nh, alt) {
		var L = m.L, c = Math.cos(m.rot), s = Math.sin(m.rot), hd = m.h, ncx = alt ? 0 : d.ax + hd[0] * nw / 2, ncy = alt ? 0 : d.ay + hd[1] * nh / 2;
		L.sx = Math.sign(m.sx0 || 1) * nw / L.canvas.width; L.sy = Math.sign(m.sy0 || 1) * nh / L.canvas.height; L.cx = m.cx0 + c * ncx - s * ncy; L.cy = m.cy0 + s * ncx + c * ncy;
	}
	function uprightish(r) { var q = ((r % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return q < 1e-6 || Math.abs(q - 2 * Math.PI) < 1e-6; }
	/* snap the moving edges of a box that depends linearly on one size parameter per axis. edgesAt(p, axis) -> [positions]; returns the snapped parameters */
	function snapSizes(e, m, px, py, edgesAt, uniform) {
		var t = m.tg, T = th(), best = { x: null, y: null };
		[["x", px], ["y", py]].forEach(function (q) {
			var ax = q[0], p = q[1]; if (p == null) return; var e0 = edgesAt(p, ax), e1 = edgesAt(p + 1, ax);
			e0.forEach(function (v, i) { var s = P.snapAxis([v], ax === "x" ? t.x : t.y, T); if (!s) return; var np = P.linSolve(p, v, p + 1, e1[i], s.p); if (np == null || !(np > 0)) return; if (!best[ax] || Math.abs(s.d) < Math.abs(best[ax].d)) best[ax] = { d: s.d, p: np, t: s }; });
		});
		if (uniform && best.x && best.y) { if (Math.abs(best.x.d) <= Math.abs(best.y.d)) best.y = null; else best.x = null; }
		return best;
	}
	PE.defTool({ id: "move", name: "Move / Transform", key: "v", icon: "✥", opts: { auto: true, handles: true, snap: true, snapLayers: true, groups: true },
		ui: [{ k: "angle", label: "Angle", type: "number", step: 1, unit: "°", help: "Turn the selected layer to an exact angle (0 = straight). You can also drag the round handle above the layer, or just outside a corner. Hold Shift while dragging to turn in 15° steps." },
			{ type: "button", label: "⟲ 90°", title: "Turn the layer 90° to the left", act: function () { PE.rotateLayerBy(-90); } }, { type: "button", label: "⟳ 90°", title: "Turn the layer 90° to the right", act: function () { PE.rotateLayerBy(90); } }, { type: "button", label: "⇋ Flip H", title: "Flip the layer left to right", act: function () { PE.flipLayer(true); } }, { type: "button", label: "⇵ Flip V", title: "Flip the layer upside down", act: function () { PE.flipLayer(false); } }, { type: "button", label: "1:1 Original size", title: "Set the layer back to 100%: its pixels at their real size (also in the layer's right-click menu)", act: function () { PE.originalSize(); } },
			{ k: "auto", label: "Pick layer on click", type: "check" }, { k: "groups", label: "Pick the whole group", type: "check" }, { k: "handles", label: "Transform handles", type: "check" }, { k: "snap", label: "Snap to canvas edges", type: "check" }, { k: "snapLayers", label: "Snap to other layers", type: "check" }, { type: "button", label: "✎ Edit text / equation / shape", act: function () { var L = PE.active(); if (L && L.type === "text") PE.editActiveText(); else if (L && L.eq) PE.dlgEquation(L); else if (L && L.shape) PE.setTool("shape"); else PE.toast("Select a text, equation or shape layer first (click it on the picture)"); } }, { type: "button", label: "✂ Remove background (AI)", act: function () { PE.aiRemoveBackground(); } }],
		optsTarget: function () { var L = PE.active(); return L && !PE.isGroup(L) ? angleBox : null; },
		optGet: function (k) { if (k !== "angle") return undefined; var L = PE.active(); return L && !PE.isGroup(L) ? P.angleDeg(L.rot) : 0; },
		onopt: function (k, v) { if (k !== "angle") return; var L = PE.active(); if (!L || PE.isGroup(L) || L.locked) return; L.rot = P.degToRot(v); PE.invalidate(); PE.later("angle", function () { PE.commit("Rotate layer"); }, 500); },
		hint: "Drag to move. Drag the round handle above the layer to rotate it (Shift = 15° steps), or type an Angle. Shift / Ctrl-click adds or removes layers; drag on empty canvas to box-select several. Handles resize (Shift = other proportions), just outside a corner rotates. On a text: the corners make the text bigger or smaller (it stays sharp), the side pills change the box width so the words re-wrap. Hold Ctrl (or Alt) while dragging = no snapping. Arrows nudge.",
		down: function (e) {
			var o = PE.opt.move, A = PE.active(), set = PE.moveSet(), multi = set.length > 1, sp = scr(e), i;
			mv = null; PE.guides = [];
			if (o.handles && !e.shift && !e.ctrl) {
				if (multi) {
					var b = setBox(set); if (b) for (i = 0; i < 8; i++) { var hs = boxHandle(b, HANDLES[i]); if (Math.hypot(hs.x - sp.x, hs.y - sp.y) < 9) {
						var its = leaves(set).filter(function (k) { return !k.locked; }); if (its.length !== leaves(set).length) { PE.toast("A locked layer is in the selection"); return; }
						mv = { kind: "mscale", set: set, b0: b, vb0: P.unionBox(its.filter(PE.effVisible).map(PE.visBox)) || b, h: HANDLES[i], items: its.map(function (k) { return [k, k.cx, k.cy, k.sx, k.sy, k.rot]; }), tg: targetsFor(its) }; return; } }
				} else if (A && A.visible && !PE.isGroup(A) && !A.locked) {
					var rh = rotHandle(A); if (Math.hypot(rh.x - sp.x, rh.y - sp.y) < 11) { mv = rotStart(A, e); return; }
					var isText = A.type === "text" && A.text && PE.textBoxHit;
					if (isText) {   // a text layer: the purple handles on its box change the wrap width (and, with Auto-fit text, the box height); Alt on a box corner = scale
						var tbh = PE.textBoxHit(A, e);
						if (tbh) { if (e.alt && tbh.hx !== 0.5 && tbh.hy !== 0.5) { mv = { kind: "tscale", tb: PE.textScaleStart(A, tbh.hx * 2 - 1, tbh.hy * 2 - 1, e, false) }; return; } mv = { kind: "tbox", tb: PE.textBoxStart(A, tbh) }; return; }
						// round 10: the corners of the one text box make the whole text bigger / smaller (font size, so it stays sharp); Alt = about the centre
						if (!A.text.fit) for (i = 0; i < 8; i += 2) { var tc = hScreen(A, HANDLES[i]); if (Math.hypot(tc.x - sp.x, tc.y - sp.y) < 10) { mv = { kind: "tscale", tb: PE.textScaleStart(A, HANDLES[i][0], HANDLES[i][1], e, e.alt) }; return; } }
					}
					if (!isText) for (i = 0; i < 8; i++) { var s = handleScreen(A, HANDLES[i]); if (Math.hypot(s.x - sp.x, s.y - sp.y) < 9) { mv = { kind: "scale", L: A, h: HANDLES[i], sx0: A.sx, sy0: A.sy, cx0: A.cx, cy0: A.cy, rot: A.rot, p0: e, tg: targetsFor([A]) }; return; } }
					var corners = [0, 2, 4, 6].map(function (k) { return hScreen(A, HANDLES[k]); });
					for (i = 0; i < 4; i++) { var dd = Math.hypot(corners[i].x - sp.x, corners[i].y - sp.y); if (dd >= 10 && dd < 30 && !PE.layerAtPoint(A, e.x, e.y)) { mv = rotStart(A, e); return; } }
				}
			}
			var raw = o.auto ? PE.layerAt(e.x, e.y, { unlocked: true }) : null; if (raw && raw !== A && PE.isBackdrop(raw)) raw = null;
			var hit = raw ? pickTarget(raw, multi ? null : A, o.groups) : null;
			if (e.shift || e.ctrl) {   // add to / take out of the selection; on empty canvas a rubber band adds
				if (hit) { var now = PE.toggleMove(hit); if (now) startMove(PE.moveSet(), e); return; }
				mv = { kind: "band", a: e, b: e, add: true }; return;
			}
			if (hit && multi && set.indexOf(hit) >= 0) { startMove(set, e); return; }   // dragging one of the selected layers moves them all
			if (multi && hit && PE.ancestorsOf(hit).some(function (g) { return set.indexOf(g) >= 0; })) { startMove(set, e); return; }
			if (hit) { if (hit !== A || multi) { if (PE.setMulti) PE.setMulti([]); PE.setActive(hit.id); } startMove([hit], e); return; }
			if (!o.auto) { if (set.length) startMove(set, e); return; }
			if (multi) { var mb = setBox(set); if (mb && e.x >= mb.x && e.y >= mb.y && e.x <= mb.x + mb.w && e.y <= mb.y + mb.h) { startMove(set, e); return; } }
			else if (A && !PE.isLockedDeep(A) && PE.layerAtPoint(A, e.x, e.y) && PE.effVisible(A)) { startMove([A], e); return; }   // e.g. dragging the active background picture
			mv = { kind: "band", a: e, b: e, add: false };   // empty canvas (or outside the picture): rubber-band select
		},
		move: function (e) {
			if (!mv) return; var L = mv.L, T = th();
			if (mv.kind === "band") { mv.b = e; PE.invalidateOverlay(); return; }
			if (mv.kind === "tbox") { PE.textBoxMove(mv.tb, e); mv.moved = mv.tb.moved; return; }
			if (mv.kind === "tscale") { PE.textScaleMove(mv.tb, e); mv.moved = mv.tb.moved; return; }
			if (mv.kind === "move") {
				var dx = Math.round(e.x - mv.p0.x), dy = Math.round(e.y - mv.p0.y); if (e.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
				PE.guides = [];
				if (snapOn(e) && !e.alt && mv.box0) {
					var lockX = e.shift && dx === 0, lockY = e.shift && dy === 0, r = P.snapBox({ x: mv.box0.x + dx, y: mv.box0.y + dy, w: mv.box0.w, h: mv.box0.h }, mv.tg, T);   // Shift keeps the drag on one axis: only that axis snaps
					if (!lockX) dx += r.dx; else r.gx = []; if (!lockY) dy += r.dy; else r.gy = []; guidesFrom(r.gx, r.gy);
				}
				mv.items.forEach(function (g) { g[0].cx = g[1] + dx; g[0].cy = g[2] + dy; }); mv.moved = mv.moved || dx !== 0 || dy !== 0; PE.invalidate(); return;
			}
			if (mv.kind === "rot") { var a = Math.atan2(e.y - mv.py, e.x - mv.px), rr = mv.rot0 + (a - mv.a0); rr = P.snapAngle(rr, e.shift ? 15 : 0, e.ctrl ? 0 : 2); L.rot = rr; if (mv.pin) { var pq = fpt(L, 0, 0); L.cx += mv.px - pq.x; L.cy += mv.py - pq.y; } mv.moved = true; mv.at = e; PE.invalidate(); PE.invalidateOverlay(); return; }
			if (mv.kind === "scale") {
				if (cropped(L)) { cropScale(mv, e); mv.moved = true; PE.invalidate(); return; }
				var d = scaleDims(mv, e), nw = d.nw, nh = d.nh; applyDims(mv, d, nw, nh, e.alt); PE.guides = [];
				var vr = visLocal(L);
				if (snapOn(e) && vr && uprightish(mv.rot) && mv.sx0 > 0 && mv.sy0 > 0) {
					var hd = mv.h, W = L.canvas.width, H = L.canvas.height;
					var edgesAt = function (p, ax) { var keep = [L.sx, L.sy, L.cx, L.cy]; if (ax === "x") applyDims(mv, d, p, nh, e.alt); else applyDims(mv, d, nw, p, e.alt); var out = ax === "x" ? [L.cx + (vr.x - W / 2) * L.sx, L.cx + (vr.x + vr.w - W / 2) * L.sx] : [L.cy + (vr.y - H / 2) * L.sy, L.cy + (vr.y + vr.h - H / 2) * L.sy]; L.sx = keep[0]; L.sy = keep[1]; L.cx = keep[2]; L.cy = keep[3]; var side = ax === "x" ? hd[0] : hd[1]; return e.alt ? out : side < 0 ? [out[0], NaN] : [NaN, out[1]]; };
					var bs = snapSizes(e, mv, hd[0] ? nw : null, hd[1] ? nh : null, edgesAt, d.uniform);
					if (bs.x || bs.y) {
						if (d.uniform) { var f = bs.x ? bs.x.p / nw : bs.y.p / nh; nw *= f; nh *= f; } else { if (bs.x) nw = bs.x.p; if (bs.y) nh = bs.y.p; }
						applyDims(mv, d, Math.max(2, nw), Math.max(2, nh), e.alt); guidesFrom(bs.x ? [bs.x.t] : [], bs.y ? [bs.y.t] : []);
					}
				}
				mv.moved = true; PE.invalidate(); return;
			}
			if (mv.kind === "mscale") {
				var b0 = mv.b0, h2 = mv.h, ux = e.alt ? b0.x + b0.w / 2 : h2[0] < 0 ? b0.x + b0.w : b0.x, uy = e.alt ? b0.y + b0.h / 2 : h2[1] < 0 ? b0.y + b0.h : b0.y;
				var ex = h2[0] > 0 ? b0.x + b0.w : b0.x, ey = h2[1] > 0 ? b0.y + b0.h : b0.y, fx = h2[0] ? Math.max(0.02, (e.x - ux) / ((ex - ux) || 1)) : 1, fy = h2[1] ? Math.max(0.02, (e.y - uy) / ((ey - uy) || 1)) : 1;
				var uni = (h2[0] && h2[1]) ? !e.shift : e.shift;
				if (uni && h2[0] && h2[1]) fx = fy = Math.max(fx, fy); else if (uni) { if (h2[0]) fy = fx; else fx = fy; }
				PE.guides = [];
				if (snapOn(e)) {
					var vb = mv.vb0, edgesAt2 = function (f, ax) { var o0 = ax === "x" ? [vb.x, vb.x + vb.w] : [vb.y, vb.y + vb.h], a0 = ax === "x" ? ux : uy, side = ax === "x" ? h2[0] : h2[1], out = o0.map(function (v) { return P.scaleAbout(v, a0, f); }); return e.alt ? out : side < 0 ? [out[0], NaN] : [NaN, out[1]]; };
					var bs2 = snapSizes(e, mv, h2[0] ? fx : null, h2[1] ? fy : null, edgesAt2, uni);
					if (bs2.x || bs2.y) { if (uni) { var g2 = bs2.x ? bs2.x.p : bs2.y.p; if (h2[0] && h2[1]) fx = fy = g2; else fx = fy = g2; } else { if (bs2.x) fx = bs2.x.p; if (bs2.y) fy = bs2.y.p; } guidesFrom(bs2.x ? [bs2.x.t] : [], bs2.y ? [bs2.y.t] : []); }
				}
				mv.items.forEach(function (it) {
					var k = it[0]; k.cx = P.scaleAbout(it[1], ux, fx); k.cy = P.scaleAbout(it[2], uy, fy);
					var q = ((it[5] % Math.PI) + Math.PI) % Math.PI, sxF, syF;
					if (Math.abs(fx - fy) < 1e-9 || q < 1e-6 || Math.PI - q < 1e-6) { sxF = fx; syF = fy; } else if (Math.abs(q - Math.PI / 2) < 1e-6) { sxF = fy; syF = fx; } else { sxF = syF = Math.sqrt(fx * fy); }   // a layer at an odd angle cannot be stretched without skewing: it scales evenly
					k.sx = it[3] * sxF; k.sy = it[4] * syF;
				});
				mv.moved = true; PE.invalidate();
			}
		},
		up: function (e) {
			var m = mv; mv = null; PE.guides = [];
			if (m && m.kind === "band") { bandSelect(m, e); PE.invalidateOverlay(); return; }
			if (m && m.moved) {
				var n = m.set ? m.set.length : 1, grp = m.set && n === 1 && PE.isGroup(m.set[0]);
				if (m.kind === "rot") PE.emit("opts", "move");
				PE.commit(m.kind === "tbox" ? "Text box" : m.kind === "tscale" ? "Text size" : m.kind === "move" ? (n > 1 ? "Move " + n + " layers" : grp ? "Move group" : "Move layer") : m.kind === "rot" ? "Rotate layer" : m.kind === "mscale" ? "Resize " + n + " layers" : "Resize layer");
			}
			PE.invalidateOverlay();
		},
		abort: function () {
			var m = mv; mv = null; PE.guides = []; if (!m) return;
			if (m.kind === "move") m.items.forEach(function (g) { g[0].cx = g[1]; g[0].cy = g[2]; });
			else if (m.kind === "mscale") m.items.forEach(function (it) { var k = it[0]; k.cx = it[1]; k.cy = it[2]; k.sx = it[3]; k.sy = it[4]; });
			else if (m.kind === "tbox" || m.kind === "tscale") PE.textBoxAbort(m.tb);
			else if (m.kind === "scale") { m.L.cx = m.cx0; m.L.cy = m.cy0; m.L.sx = m.sx0; m.L.sy = m.sy0; } else if (m.kind === "rot") { m.L.rot = m.rot0; if (m.cx0 != null) { m.L.cx = m.cx0; m.L.cy = m.cy0; } }
			PE.invalidate();
		},
		cancel: function () { if (mv && mv.kind !== "band") this.abort(); mv = null; hoverTM = null; hoverPick = null; },
		hover: function (e) {   // a text layer under the pointer shows its box; the cursor tells when a box edge can be dragged
			if (!PE.doc) return; var A = PE.active(), h = null; if (PE.opt.move.handles && PE.moveSet().length === 1 && A && A.type === "text" && A.text) h = PE.textBoxHit(A, e);
			var cur = h ? PE.textBoxCursor(h, A) : handleCursor(A, e); PE.els.over.style.cursor = cur;
			// round 10: say what a text box handle does (a tooltip on the canvas)
			var tip = ""; if (isTxt(A)) { if (h) tip = h.hx !== 0.5 && h.hy !== 0.5 ? "Drag to resize the text box (Auto-fit text: the size follows)" : h.hy === 0.5 ? "Drag to change the box width: the words re-wrap, the size stays" : "Drag to change the box height (Auto-fit text)"; else if (/resize/.test(cur)) tip = "Drag the corner to make the text bigger or smaller (Alt: from the centre)"; else if (cur === ROT_CUR) tip = "Drag to rotate"; }
			if (PE.els.over.title !== tip) PE.els.over.title = tip;
			var raw = PE.opt.move.auto ? PE.layerAt(e.x, e.y, { unlocked: true }) : null; if (raw && PE.isBackdrop(raw)) raw = null; var hp2 = raw ? pickTarget(raw, PE.moveSet().length > 1 ? null : A, PE.opt.move.groups) : null; if (hp2 !== hoverPick) { hoverPick = hp2; PE.invalidateOverlay(); } var ht = PE.textAt ? PE.textAt(e) : null; if (ht === A) ht = null; if (ht !== hoverTM) { hoverTM = ht; PE.invalidateOverlay(); }
		},
		overlay: function (x, v) {
			if (hoverTM && PE.doc.layers.indexOf(hoverTM) >= 0 && PE.drawTextFrame) PE.drawTextFrame(x, hoverTM, false);
			if (!mv && hoverPick && PE.ptr.inside && PE.doc.layers.indexOf(hoverPick) >= 0 && PE.moveSet().indexOf(hoverPick) < 0) {   // round 9: the layer a click would pick, outlined thinly while you hover
				var hb = PE.isGroup(hoverPick) ? PE.groupBounds(hoverPick) : null, hp = hb ? [[hb.x, hb.y], [hb.x + hb.w, hb.y], [hb.x + hb.w, hb.y + hb.h], [hb.x, hb.y + hb.h]] : PE.corners(hoverPick);
				x.save(); x.setLineDash([3, 3]); x.beginPath(); hp.map(function (p) { return PE.toScreen(p[0], p[1]); }).forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.strokeStyle = "rgba(0,0,0,0.5)"; x.lineWidth = 2.5; x.stroke(); x.strokeStyle = "rgba(120,190,255,0.95)"; x.lineWidth = 1; x.stroke(); x.restore();
			}
			if (mv && mv.kind === "band") { var a = PE.toScreen(mv.a.x, mv.a.y), b = PE.toScreen(mv.b.x, mv.b.y), r = P.rectFrom(a.x, a.y, b.x, b.y); x.fillStyle = "rgba(26,115,232,0.12)"; x.fillRect(r.x, r.y, r.w, r.h); x.lineWidth = 1; [["#000", 0], ["#fff", 4]].forEach(function (p) { x.setLineDash([4, 4]); x.lineDashOffset = p[1]; x.strokeStyle = p[0]; x.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h); }); x.setLineDash([]); x.lineDashOffset = 0; }
			var set = PE.moveSet(), o = PE.opt.move; if (!set.length) return;
			if (set.length > 1) {
				set.forEach(function (L) { if (PE.isGroup(L)) { var g = PE.groupBounds(L); if (!g) return; var q = [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]].map(function (p) { return PE.toScreen(p[0], p[1]); }); PE.selOutline(x, q); return; } PE.selOutline(x, PE.corners(L).map(function (p) { return PE.toScreen(p[0], p[1]); })); });
				var bb = setBox(set); if (!bb) return; var s0 = PE.toScreen(bb.x, bb.y), s1 = PE.toScreen(bb.x + bb.w, bb.y + bb.h); x.strokeStyle = "#1a73e8"; x.lineWidth = 1.5; x.setLineDash([6, 4]); x.strokeRect(s0.x, s0.y, s1.x - s0.x, s1.y - s0.y); x.setLineDash([]);
				if (o.handles) for (var k = 0; k < 8; k++) { var hs = boxHandle(bb, HANDLES[k]); PE.handleBox(x, hs.x, hs.y, 4.5); }
				x.font = "11px system-ui,sans-serif"; var lbl = set.length + " layers"; x.fillStyle = "rgba(26,115,232,0.9)"; x.fillRect(s0.x, s0.y - 18, x.measureText(lbl).width + 10, 16); x.fillStyle = "#fff"; x.fillText(lbl, s0.x + 5, s0.y - 6);
				return;
			}
			var L = set[0]; if (!o.handles || !L.visible) return;
			if (PE.isGroup(L)) { var gb = PE.groupBounds(L); if (!gb) return; var g0 = PE.toScreen(gb.x, gb.y), g1 = PE.toScreen(gb.x + gb.w, gb.y + gb.h);
				PE.descendants(L).forEach(function (k) { if (!PE.isGroup(k) && PE.effVisible(k)) PE.selOutline(x, PE.corners(k).map(function (p) { return PE.toScreen(p[0], p[1]); }), true); });   // round 9: every layer in the group, faint
				x.save(); x.setLineDash([6, 4]); x.strokeStyle = "rgba(0,0,0,0.55)"; x.lineWidth = 3.5; x.strokeRect(g0.x, g0.y, g1.x - g0.x, g1.y - g0.y); x.strokeStyle = "#3b9bff"; x.lineWidth = 1.75; x.strokeRect(g0.x, g0.y, g1.x - g0.x, g1.y - g0.y); x.restore();
				PE.selTag(x, [g0, { x: g1.x, y: g0.y }], "▸ " + L.name + " (group)"); return; }
			var pts = boxCorners(L).map(function (p) { return PE.toScreen(p[0], p[1]); }); PE.selOutline(x, pts);
			if (!L.locked) drawRotHandle(x, L, mv && mv.kind === "rot" ? mv : null);
			if (!mv && PE.opt.move.tags !== false) PE.selTag(x, pts, L.name + (L.locked ? " 🔒" : ""));
			if (isTxt(L) && L.text.pathOn && PE.drawTextPathGuide) PE.drawTextPathGuide(x, L);   // text on a curve: its ellipse as a dashed line + the orange dot
			if (isTxt(L) && PE.drawTextBoxHandles) {   // round 10: one box. Corners = text size (not with Auto-fit text: there the corners resize the box), side pills = box width
				if (!L.text.fit && !L.locked) for (var j = 0; j < 8; j += 2) { var sj = hScreen(L, HANDLES[j]); PE.handleBox(x, sj.x, sj.y, 4.5); }
				if (!L.locked) PE.drawTextBoxHandles(x, L); return;
			}
			for (var i = 0; i < 8; i++) { var s = handleScreen(L, HANDLES[i]); PE.handleBox(x, s.x, s.y, 4.5); }
		} });
	/* rubber band: every visible, unlocked layer whose visible box the band touches (not the full-canvas background picture); "Pick the whole group" picks groups */
	function bandSelect(m, e) {
		var a = PE.toScreen(m.a.x, m.a.y), b = PE.toScreen(e.x, e.y), o = PE.opt.move, cur = m.add ? PE.moveSet() : [];
		if (Math.hypot(a.x - b.x, a.y - b.y) < 4) { if (!m.add && PE.setMulti) { PE.setMulti([]); } return; }   // a plain click on empty canvas: back to one layer
		var r = P.rectFrom(m.a.x, m.a.y, e.x, e.y), picked = cur.slice();
		PE.doc.layers.forEach(function (L) {
			if (PE.isGroup(L) || !PE.effVisible(L) || L.locked || PE.isBackdrop(L)) return; var vb = PE.visBox(L); if (!P.boxesTouch(vb, r)) return;
			var tgt = o.groups ? PE.topGroupOf(L) : L; if (tgt.locked) return; if (picked.indexOf(tgt) < 0) picked.push(tgt);
		});
		picked = picked.filter(function (L) { return !PE.ancestorsOf(L).some(function (g) { return picked.indexOf(g) >= 0; }); });
		if (!picked.length) { if (!m.add && PE.setMulti) PE.setMulti([]); PE.toast("No layer in that box"); return; }
		var top = picked.slice().sort(function (p, q) { return PE.indexOf(p) - PE.indexOf(q); }).pop();
		if (picked.length === 1) { PE.setMulti([]); PE.setActive(picked[0].id); } else { PE.setActive(top.id); PE.setMulti(picked.map(function (L) { return L.id; })); PE.toast(picked.length + " layers selected: drag one to move them all"); }
	}
	PE.isBackdrop = function (L) { var d = PE.doc, b = PE.bounds(L); return PE.indexOf(L) === 0 && PE.isIdentity(L) && b.x <= 1 && b.y <= 1 && b.x + b.w >= d.w - 1 && b.y + b.h >= d.h - 1; };
	PE.layerAtPoint = function (L, x, y) { if (PE.isGroup(L)) { var gb = PE.groupBounds(L); return x >= gb.x && y >= gb.y && x <= gb.x + gb.w && y <= gb.y + gb.h; } var p = PE.toLayerPt(L, x, y); return p.x >= 0 && p.y >= 0 && p.x < L.canvas.width && p.y < L.canvas.height; };
	/* arrow keys: the whole selection moves (Shift = 10 px); the keys pressed within 0.35 s make one undo step */
	PE.nudge = function (dx, dy) {
		var set = PE.moveSet().filter(function (L) { return !L.locked; }); if (!set.length) { if (PE.active() && PE.active().locked) PE.toast("This layer is locked"); return; }
		set.forEach(function (L) { PE.translate(L, dx, dy); }); PE.invalidate(); var n = set.length;
		PE.later("nudge", function () { PE.commit(n > 1 ? "Move " + n + " layers" : "Move layer"); }, 350);
	};

	/* ---------- selection tools ---------- */
	function selMode(e) { var o = PE.opt[PE.toolId].mode || "new"; return e.shift && e.alt ? "int" : e.shift ? "add" : e.alt ? "sub" : o; }
	var selDrag = null;
	function rectOf(a, b, e, square) { var x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y; if (square) { var d = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * d; y1 = y0 + Math.sign(y1 - y0 || 1) * d; } if (e && e.alt && false) { x0 = 2 * a.x - x1; y0 = 2 * a.y - y1; } return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; }
	PE.defTool({ id: "marquee", name: "Rectangular / Elliptical Select", key: "m", icon: "⬚", opts: { shape: "rect", mode: "new", feather: 0, tint: true },
		ui: [{ k: "shape", label: "Shape", type: "seg", options: [["rect", "Rectangle"], ["ellipse", "Ellipse"]] }, { k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]] }, { k: "feather", label: "Feather", type: "range", min: 0, max: 100, step: 1, unit: "px" }, { k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." }],
		hint: "Drag to select. Shift = square / add, Alt = subtract. Drag inside an existing selection to move it. Click to deselect.",
		down: function (e) {
			var inside = PE.sel && PE.opt.marquee.mode === "new" && !e.shift && !e.alt && PE.selMask()[Math.max(0, Math.min(PE.doc.h - 1, Math.floor(e.y))) * PE.doc.w + Math.max(0, Math.min(PE.doc.w - 1, Math.floor(e.x)))] > 127;
			selDrag = inside ? { move: true, p0: e, base: PE.clone(PE.sel.c) } : { a: e, b: e, mode: selMode(e), e: e };
		},
		move: function (e) { if (!selDrag) return; if (selDrag.move) { var dx = Math.round(e.x - selDrag.p0.x), dy = Math.round(e.y - selDrag.p0.y), x = PE.sel.c.getContext("2d"); x.clearRect(0, 0, PE.doc.w, PE.doc.h); x.drawImage(selDrag.base, dx, dy); PE.selChanged(); } else { selDrag.b = e; selDrag.sq = e.shift && selDrag.mode === "new"; PE.invalidateOverlay(); } },
		up: function (e) {
			var d = selDrag; selDrag = null; if (!d) return;
			if (d.move) { PE.commit("Move selection"); return; }
			var o = PE.opt.marquee, r = rectOf(d.a, d.b, e, d.sq); if (r.w < 2 && r.h < 2) { if (PE.sel) { PE.selClear(); PE.commit("Deselect"); } return; }
			PE.selShape(function (x) { if (o.shape === "ellipse") { x.beginPath(); x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 6.2832); x.fill(); } else x.fillRect(r.x, r.y, r.w, r.h); }, d.mode);
			if (PE.sel) PE.sel.ell = o.shape === "ellipse" && d.mode === "new" && !(o.feather > 0) ? { cx: r.x + r.w / 2, cy: r.y + r.h / 2, rx: r.w / 2, ry: r.h / 2 } : null;   // an elliptical selection: the Text tool can type along it
			if (o.feather > 0) PE.selFeather(o.feather); PE.commit("Select");
		},
		overlay: function (x) { if (!selDrag || selDrag.move) return; var r = rectOf(selDrag.a, selDrag.b, null, selDrag.sq), s0 = PE.toScreen(r.x, r.y), z = PE.view.zoom; x.lineWidth = 1; [["#000", 0], ["#fff", 5]].forEach(function (p) { x.setLineDash([5, 5]); x.lineDashOffset = p[1]; x.strokeStyle = p[0]; if (PE.opt.marquee.shape === "ellipse") { x.beginPath(); x.ellipse(s0.x + r.w * z / 2, s0.y + r.h * z / 2, r.w * z / 2, r.h * z / 2, 0, 0, 6.2832); x.stroke(); } else x.strokeRect(s0.x, s0.y, r.w * z, r.h * z); }); x.setLineDash([]); x.lineDashOffset = 0; },
		cancel: function () { selDrag = null; } });
	var lasso = null;
	function lassoDone(mode) { var pts = lasso.pts; lasso = null; if (pts.length < 3) { PE.invalidateOverlay(); return; } PE.selShape(function (x) { x.beginPath(); pts.forEach(function (p, i) { i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); }); x.closePath(); x.fill(); }, mode); if (PE.opt.lasso.feather > 0) PE.selFeather(PE.opt.lasso.feather); PE.commit("Lasso select"); PE.invalidateOverlay(); }
	PE.defTool({ id: "lasso", name: "Lasso / Polygon Select", key: "l", icon: "➰", opts: { style: "free", mode: "new", feather: 0, tint: true },
		ui: [{ k: "style", label: "Style", type: "seg", options: [["free", "Freehand"], ["poly", "Polygon"]] }, { k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]] }, { k: "feather", label: "Feather", type: "range", min: 0, max: 100, step: 1, unit: "px" }, { k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." }],
		hint: "Freehand: drag around the area. Polygon: click each corner, double-click or press Enter to close.",
		down: function (e) {
			var o = PE.opt.lasso;
			if (o.style === "poly") { if (!lasso) lasso = { pts: [], mode: selMode(e), poly: true }; var f = lasso.pts[0]; if (f && Math.hypot((f.x - e.x) * PE.view.zoom, (f.y - e.y) * PE.view.zoom) < 8 && lasso.pts.length > 2) { lassoDone(lasso.mode); return; } lasso.pts.push({ x: e.x, y: e.y }); lasso.cur = e; PE.invalidateOverlay(); }
			else lasso = { pts: [{ x: e.x, y: e.y }], mode: selMode(e), free: true };
		},
		move: function (e) { if (lasso && lasso.free) { lasso.pts.push({ x: e.x, y: e.y }); PE.invalidateOverlay(); } },
		hover: function (e) { if (lasso && lasso.poly) { lasso.cur = e; PE.invalidateOverlay(); } },
		up: function () { if (lasso && lasso.free) lassoDone(lasso.mode); },
		dbl: function () { if (lasso && lasso.poly) { lasso.pts.pop(); lassoDone(lasso.mode); } },
		enter: function () { if (lasso && lasso.poly) lassoDone(lasso.mode); }, cancel: function () { lasso = null; },
		overlay: function (x) { if (!lasso) return; x.lineWidth = 1; [["#000", 0], ["#fff", 5]].forEach(function (p) { x.strokeStyle = p[0]; x.setLineDash([5, 5]); x.lineDashOffset = p[1]; x.beginPath(); lasso.pts.forEach(function (q, i) { var s = PE.toScreen(q.x, q.y); i ? x.lineTo(s.x, s.y) : x.moveTo(s.x, s.y); }); if (lasso.poly && lasso.cur) { var c = PE.toScreen(lasso.cur.x, lasso.cur.y); x.lineTo(c.x, c.y); } x.stroke(); }); x.setLineDash([]); x.lineDashOffset = 0; } });
	/* 2026-11-14: simple by default. Without "More options" the wand always does the plain thing: select the colour you click, joined to
	   the spot, on the layer you see there (so Delete hits that layer), new selection each click (Shift adds, Alt subtracts), and Delete also
	   cleans a green / blue / red screen's tint off the edges. The pro settings only apply while "More options" is on. */
	function wandEff() { var o = PE.opt.wand; return o.pro ? o : { tol: o.tol, contiguous: true, merged: false, mode: "new", smooth: true, pick: "top", what: "color", clean: true }; }
	PE.wandEff = wandEff;
	function wandPro(u) { u.show = "pro"; return u; }
	PE.defTool({ id: "wand", name: "Magic Wand (select by colour)", key: "w", icon: "✨", opts: { tol: 32, contiguous: true, merged: false, mode: "new", smooth: true, pick: true, what: "color", clean: true, pro: false, tint: true },
		ui: [{ k: "tol", label: "Tolerance", type: "range", min: 0, max: 255, step: 1, help: "How close a colour has to be to the one you click to be selected too. Low: only that exact colour. Higher: shades of it as well (a green screen with uneven light needs about 40-80). If the selection leaks into your picture, lower it." },
			{ type: "button", label: "⌫ Delete selected", when: function () { return !!PE.sel; }, title: "Remove the selected pixels from the layer (Delete key)", act: function () { PE.clearSelection(); } },
			{ type: "button", label: "⇄ Invert", when: function () { return !!PE.sel; }, title: "Select the opposite part (Ctrl+Shift+I)", act: function () { PE.selInvert(); PE.commit("Invert selection"); PE.emit("opts", "wand"); } },
			{ type: "button", label: "🎨 Remove a colour…", title: "Like Camtasia's Remove a Color: make one colour see-through everywhere on the layer (inside shapes too), with a soft edge, and see it live", act: function () { PE.removeColorDialog(PE.wandColor); } },
			{ k: "tint", label: "Blue tint", type: "check", help: "A light blue wash over what is selected, so you can see the selection. Turn it off to see the real colours (it is always hidden while an Adjust or Filter window is open). The dotted edge stays." },
			{ k: "pro", label: "More options", type: "check", help: "Off (simple): click a colour and it is selected, only the part joined to where you clicked, on the layer you see there. Delete removes it and cleans a green-screen tint off the edges. Shift-click adds more, Alt-click takes some away. On: every setting (select everything else, all layers, add / subtract mode ...) for experts." },
			wandPro({ k: "what", label: "Select", type: "seg", options: [["color", "The colour I click"], ["rest", "Everything else"]], help: "The colour I click (like GIMP and Photoshop): clicking the white background selects the white, and Delete removes it. Everything else: clicking the white selects everything that is NOT white (the drawing), ready to copy (Ctrl+C) and paste as a new layer." }),
			wandPro({ k: "contiguous", label: "Contiguous", type: "check", help: "On: only the area joined to where you click (the background outside a logo, not the same colour inside its letters). Off: that colour everywhere on the layer." }),
			wandPro({ k: "merged", label: "Use what I see (all layers)", type: "check", help: "On: the wand looks at the picture as you see it, all layers together, but Delete still removes from the layer selected in the Layers panel. Off: it looks at one layer only." }),
			wandPro({ k: "pick", label: "Pick the layer under the click", type: "check", help: "On: the wand works on the layer you see where you click (it becomes the selected layer). Off: always the layer selected in the Layers panel." }),
			wandPro({ k: "smooth", label: "Smooth edges", type: "check" }),
			wandPro({ k: "clean", label: "Clean coloured edges on Delete", type: "check", help: "After Delete, takes the tint of a green, blue or red background out of the pixels along the cut, so no coloured rim is left round the outline. White, black and mixed colours are left alone." }),
			wandPro({ k: "mode", label: "Mode", type: "seg", options: [["new", "New"], ["add", "Add"], ["sub", "Subtract"], ["int", "Intersect"]], help: "What a click does with the selection you already have. Shift-click always adds, Alt-click always subtracts." })],
		hint: "Click the background (or any colour) to select it, then press Delete. Only the part joined to your click is selected, so the same colour inside your picture stays. Shift-click adds more, Alt-click takes some away.",
		down: function (e) {
			var o = wandEff(), d = PE.doc, L = PE.active(), mask, w, h, rgb = null;
			if (o.pick === "top") {   // simple: the topmost visible layer that really has a pixel under the click
				for (var ti = d.layers.length - 1; ti >= 0; ti--) {
					var T = d.layers[ti]; if (PE.isGroup(T) || !PE.effVisible(T) || T.locked) continue; var tq = PE.toLayerPt(T, e.x, e.y);
					if (tq.x < 0 || tq.y < 0 || tq.x >= T.canvas.width || tq.y >= T.canvas.height) continue; if (T.canvas.getContext("2d").getImageData(Math.floor(tq.x), Math.floor(tq.y), 1, 1).data[3] < 24) continue;
					if (T !== L) { PE.setActive(T.id); L = T; } break;
				}
			} else if (o.pick && !o.merged && L) {   // the layer that is really visible under the click (a letter on its own layer, a pasted picture ...)
				for (var li = d.layers.length - 1; li >= 0; li--) {
					var C = d.layers[li]; if (C === L) break; if (PE.isGroup(C) || !PE.effVisible(C)) continue; var q = PE.toLayerPt(C, e.x, e.y), cw = C.canvas.width, ch = C.canvas.height;
					if (q.x < 0 || q.y < 0 || q.x >= cw || q.y >= ch) continue; if (C.canvas.getContext("2d").getImageData(Math.floor(q.x), Math.floor(q.y), 1, 1).data[3] < 24) continue;
					if (C !== L && !C.locked) { PE.setActive(C.id); L = C; PE.toast("Picked layer “" + C.name + "”"); } break;
				}
			}
			var px = Math.max(0, Math.min(d.w - 1, Math.floor(e.x))), py = Math.max(0, Math.min(d.h - 1, Math.floor(e.y)));
			if (o.merged || !L) { var c = PE.flatten(), id = c.getContext("2d").getImageData(0, 0, c.width, c.height); mask = P.floodMask(id.data, c.width, c.height, e.x, e.y, o.tol, o.contiguous); w = c.width; h = c.height; var mi0 = (py * w + px) * 4; rgb = [id.data[mi0], id.data[mi0 + 1], id.data[mi0 + 2]]; }
			else { var og = PE.origin(L), lp = PE.toLayerPt(L, e.x, e.y); if (!PE.isIdentity(L)) { PE.bake(L); og = PE.origin(L); lp = { x: e.x - og.x, y: e.y - og.y }; } var data = PE.layerData(L), buf = new Uint8ClampedArray(d.w * d.h * 4);   // the layer on a canvas-size sheet: everything outside the layer is transparent, so clicking empty space selects ALL of it (like Photoshop), not just the layer's own box
				var x0 = Math.max(0, og.x), x1 = Math.min(d.w, og.x + data.width); if (x1 > x0) for (var y = 0; y < data.height; y++) { var dy = y + og.y; if (dy < 0 || dy >= d.h) continue; buf.set(data.data.subarray(((y * data.width) + x0 - og.x) * 4, ((y * data.width) + x1 - og.x) * 4), (dy * d.w + x0) * 4); }
				mask = P.floodMask(buf, d.w, d.h, e.x, e.y, o.tol, o.contiguous); w = d.w; h = d.h; var bi = (py * w + px) * 4; if (buf[bi + 3]) rgb = [buf[bi], buf[bi + 1], buf[bi + 2]]; }
			if (rgb) PE.wandColor = P.rgbToHex ? P.rgbToHex(rgb[0], rgb[1], rgb[2]) : "#" + rgb.map(function (v) { return (v < 16 ? "0" : "") + v.toString(16); }).join("");
			if (o.what === "rest") mask = P.invertMask(mask);
			if (o.smooth) mask = P.featherMask(P.growShrinkMask(mask, w, h, 0, true), w, h, 1.5);
			var n = 0; for (var mi = 0; mi < mask.length; mi++) if (mask[mi] > 127) n++; var pc = n * 100 / mask.length;
			var mode = e.shift && e.alt ? "int" : e.shift ? "add" : e.alt ? "sub" : o.mode;
			PE.selFromMask(mask, mode); PE.wandLast = { sel: PE.sel, layer: L ? L.id : 0, rgb: o.what === "color" && o.clean ? rgb : null };
			PE.commit("Magic wand"); PE.emit("opts", "wand");
			PE.toast((o.what === "rest" ? "Selected everything except that colour" : "Selected that colour") + " (" + (n && pc < 1 ? "under 1" : Math.round(pc)) + "% of the picture, shown in blue). " + (o.what === "rest" ? "Ctrl+C copies it." : "Press Delete to remove it from “" + (L ? L.name : "the layer") + "”."));
		} });

	/* ---------- crop ---------- */
	var crop = null, cdrag = null;
	function cropRatio() { var r = PE.opt.crop.ratio; if (r === "free") return 0; if (r === "orig") return PE.doc.w / PE.doc.h; var p = r.split(":"); return p[0] / p[1]; }
	PE.cropReset = function () { var d = PE.doc; crop = d ? { x: 0, y: 0, w: d.w, h: d.h } : null; PE.invalidateOverlay(); };
	PE.cropApply = function () { if (crop && (crop.w < d().w || crop.h < d().h || crop.x || crop.y)) PE.cropTo(crop.x, crop.y, crop.w, crop.h); crop = null; PE.setTool("move"); };
	function d() { return PE.doc; }
	PE.defTool({ id: "crop", name: "Crop", key: "c", icon: "⛶", opts: { ratio: "free" },
		ui: [{ k: "ratio", label: "Shape", type: "select", options: [["free", "Free"], ["orig", "Original ratio"], ["1:1", "1:1 Square"], ["4:3", "4:3"], ["3:2", "3:2"], ["16:9", "16:9"], ["9:16", "9:16"], ["4:5", "4:5"], ["2:1", "2:1"]] }, { type: "button", label: "✓ Apply crop (Enter)", act: function () { PE.cropApply(); } }, { type: "button", label: "Reset", act: function () { PE.cropReset(); } }],
		hint: "Drag the box or its handles, then press Enter (or Apply). Everything outside is removed.",
		enter: function () { PE.cropApply(); }, cancel: function () { crop = null; cdrag = null; }, activate: function () { PE.cropReset(); },
		down: function (e) {
			if (!crop) PE.cropReset(); var z = PE.view.zoom, r = PE.els.over.getBoundingClientRect(), px = e.sx - r.left, py = e.sy - r.top, s0 = PE.toScreen(crop.x, crop.y), s1 = PE.toScreen(crop.x + crop.w, crop.y + crop.h), t = 9;
			var hx = Math.abs(px - s0.x) < t ? -1 : Math.abs(px - s1.x) < t ? 1 : (Math.abs(px - (s0.x + s1.x) / 2) < t ? 0 : null), hy = Math.abs(py - s0.y) < t ? -1 : Math.abs(py - s1.y) < t ? 1 : (Math.abs(py - (s0.y + s1.y) / 2) < t ? 0 : null);
			var inX = px > s0.x - t && px < s1.x + t, inY = py > s0.y - t && py < s1.y + t;
			if (hx !== null && hy !== null && inX && inY && !(hx === 0 && hy === 0)) cdrag = { kind: "h", hx: hx, hy: hy, c0: Object.assign({}, crop), p0: e };
			else if (px > s0.x && px < s1.x && py > s0.y && py < s1.y && !(crop.x === 0 && crop.y === 0 && crop.w === PE.doc.w && crop.h === PE.doc.h)) cdrag = { kind: "move", c0: Object.assign({}, crop), p0: e };   // round 10: while the box is still the whole picture, a drag inside draws a new box (moving it did nothing)
			else { crop = { x: e.x, y: e.y, w: 1, h: 1 }; cdrag = { kind: "new", p0: e }; }
		},
		move: function (e) {
			if (!cdrag) return; var dd = PE.doc, ratio = cropRatio(), c0 = cdrag.c0;
			if (cdrag.kind === "move") { crop.x = Math.round(Math.max(0, Math.min(dd.w - c0.w, c0.x + e.x - cdrag.p0.x))); crop.y = Math.round(Math.max(0, Math.min(dd.h - c0.h, c0.y + e.y - cdrag.p0.y))); }
			else {
				var x0, y0, x1, y1;
				if (cdrag.kind === "new") { x0 = cdrag.p0.x; y0 = cdrag.p0.y; x1 = e.x; y1 = e.y; }
				else { x0 = c0.x; y0 = c0.y; x1 = c0.x + c0.w; y1 = c0.y + c0.h; if (cdrag.hx === -1) x0 = e.x; if (cdrag.hx === 1) x1 = e.x; if (cdrag.hy === -1) y0 = e.y; if (cdrag.hy === 1) y1 = e.y; }
				x0 = Math.max(0, Math.min(dd.w, x0)); x1 = Math.max(0, Math.min(dd.w, x1)); y0 = Math.max(0, Math.min(dd.h, y0)); y1 = Math.max(0, Math.min(dd.h, y1));
				var w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), sx = x1 >= x0 ? 1 : -1, sy = y1 >= y0 ? 1 : -1;
				if (ratio) { if (w / (h || 1) > ratio) w = h * ratio; else h = w / ratio; }
				var nx = sx > 0 ? x0 : x0 - w, ny = sy > 0 ? y0 : y0 - h; if (cdrag.kind === "h" && ratio) { if (cdrag.hx === -1) nx = x1 - w; if (cdrag.hy === -1) ny = y1 - h; if (cdrag.hx === 0) nx = c0.x + (c0.w - w) / 2; if (cdrag.hy === 0) ny = c0.y + (c0.h - h) / 2; }
				crop = { x: Math.round(Math.max(0, nx)), y: Math.round(Math.max(0, ny)), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
			}
			PE.emit("cropinfo", crop); PE.invalidateOverlay();
		},
		up: function () { cdrag = null; },
		overlay: function (x, v) {
			if (!crop) return; var a = PE.toScreen(crop.x, crop.y), b = PE.toScreen(crop.x + crop.w, crop.y + crop.h), d0 = PE.toScreen(0, 0), d1 = PE.toScreen(PE.doc.w, PE.doc.h);
			x.fillStyle = "rgba(0,0,0,0.55)"; x.fillRect(d0.x, d0.y, d1.x - d0.x, a.y - d0.y); x.fillRect(d0.x, b.y, d1.x - d0.x, d1.y - b.y); x.fillRect(d0.x, a.y, a.x - d0.x, b.y - a.y); x.fillRect(b.x, a.y, d1.x - b.x, b.y - a.y);
			x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); x.strokeStyle = "rgba(255,255,255,0.4)"; x.lineWidth = 1; x.beginPath();
			for (var i = 1; i < 3; i++) { x.moveTo(a.x + (b.x - a.x) * i / 3, a.y); x.lineTo(a.x + (b.x - a.x) * i / 3, b.y); x.moveTo(a.x, a.y + (b.y - a.y) * i / 3); x.lineTo(b.x, a.y + (b.y - a.y) * i / 3); } x.stroke();
			[[a.x, a.y], [b.x, a.y], [a.x, b.y], [b.x, b.y], [(a.x + b.x) / 2, a.y], [(a.x + b.x) / 2, b.y], [a.x, (a.y + b.y) / 2], [b.x, (a.y + b.y) / 2]].forEach(function (p) { PE.handleBox(x, p[0], p[1], 4); });
			x.fillStyle = "rgba(0,0,0,0.7)"; x.font = "12px system-ui,sans-serif"; var tx = crop.w + " × " + crop.h; x.fillRect(a.x, a.y - 22, x.measureText(tx).width + 12, 20); x.fillStyle = "#fff"; x.fillText(tx, a.x + 6, a.y - 8);
		} });

	/* ---------- painting engine: brush, eraser, clone stamp, retouch ---------- */
	var stroke = null;
	function softDab(x, r, hard, col, cx, cy) {
		if (hard >= 0.98) { x.fillStyle = col.solid; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill(); return; }
		var g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col.solid); g.addColorStop(Math.max(0.01, hard), col.solid); g.addColorStop(1, col.clear); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fill();
	}
	function beginStroke(kind, e) {
		var L = PE.active(); var mask = L && L.editMask && L.mask; if (!PE.prepare(L, false, true)) return false;
		var pre = (function () { var q = PE.origin(L); return { x: q.x, y: q.y, w: L.canvas.width, h: L.canvas.height }; })();   // the layer as it was: after the stroke it only grows as far as the paint reached
		PE.growLayer(L, { x: 0, y: 0, w: PE.doc.w, h: PE.doc.h });
		var o = PE.opt[kind === "eraser" ? "eraser" : kind === "clone" ? "clone" : kind === "retouch" ? "retouch" : "brush"], cv = mask ? L.mask : L.canvas, og = PE.origin(L), erase = kind === "eraser";
		if (mask && kind === "brush") erase = P.lightness(PE.fg) < 0.5;   // on a layer mask the Brush follows the colour: dark hides, light shows (like other editors)
		var hex = mask ? "#000000" : (erase ? "#000000" : PE.fg);
		stroke = { kind: kind, L: L, o: o, og: og, target: mask ? "mask" : "pixel", buf: mk(cv.width, cv.height), erase: erase, alpha: (o.opacity == null ? 100 : o.opacity) / 100, col: { solid: rgba(hex, 1), clear: rgba(hex, 0) }, last: null, rem: 0, sm: { x: e.x, y: e.y }, n: 0, pre: pre, bb: null };
		L.live = { buf: stroke.buf, erase: erase, alpha: stroke.alpha, target: stroke.target };
		if (kind === "clone") { if (!PE.cloneSrc) { PE.toast("Alt-click first to set the source point"); L.live = null; stroke = null; return false; } stroke.snap = PE.clone(cv); stroke.off = stroke.aligned ? null : null; stroke.off = { x: PE.cloneSrc.x - e.x, y: PE.cloneSrc.y - e.y }; if (!o.aligned) stroke.start = { x: PE.cloneSrc.x, y: PE.cloneSrc.y, px: e.x, py: e.y }; }
		if (kind === "retouch") { stroke.proc = retouchCopy(cv, o); stroke.alpha = Math.max(0.05, o.strength / 100); L.live.alpha = stroke.alpha; }
		return true;
	}
	function retouchCopy(cv, o) {
		var c = PE.clone(cv), x = c.getContext("2d"), id = x.getImageData(0, 0, c.width, c.height);
		if (o.mode === "blur") P.gaussianBlur(id.data, id.width, id.height, 2 + o.size / 12); else if (o.mode === "sharpen") P.unsharp(id.data, id.width, id.height, 220, 1.2, 0); else if (o.mode === "dodge") P.exposure(id.data, 0.5, 0, 1); else if (o.mode === "burn") P.exposure(id.data, -0.5, 0, 1); else if (o.mode === "saturate") P.vibrance(id.data, 60); else if (o.mode === "desaturate") P.hueSat(id.data, 0, -70, 0);
		x.putImageData(id, 0, 0); return c;
	}
	function dab(px, py, size) {
		if (stroke) { var rr0 = Math.max(0.5, size / 2) + 2, q = stroke.bb; stroke.bb = q ? { x0: Math.min(q.x0, px - rr0), y0: Math.min(q.y0, py - rr0), x1: Math.max(q.x1, px + rr0), y1: Math.max(q.y1, py + rr0) } : { x0: px - rr0, y0: py - rr0, x1: px + rr0, y1: py + rr0 }; }
		var s = stroke, L = s.L, r = Math.max(0.25, size / 2), lx = px - s.og.x, ly = py - s.og.y, bx = s.buf.getContext("2d"), hard = (s.o.hardness == null ? 100 : s.o.hardness) / 100;
		if (!PE.sel && s.kind !== "clone" && s.kind !== "retouch") { softDab(bx, r, hard, s.col, lx, ly); return; }
		var D = Math.ceil(r * 2) + 2, t = PE.tmp("dab", D, D), tx = t.getContext("2d"), c = D / 2;
		if (s.kind === "clone" || s.kind === "retouch") {
			var src = s.kind === "clone" ? s.snap : s.proc, sx, sy; if (s.kind === "clone") { var ox = s.o.aligned ? s.off.x : s.start.x - s.start.px, oy = s.o.aligned ? s.off.y : s.start.y - s.start.py; sx = px + ox - s.og.x; sy = py + oy - s.og.y; } else { sx = lx; sy = ly; }
			tx.drawImage(src, sx - c, sy - c, D, D, 0, 0, D, D); tx.globalCompositeOperation = "destination-in"; softDab(tx, r, Math.min(hard, 0.9), { solid: "#000", clear: "rgba(0,0,0,0)" }, c, c); tx.globalCompositeOperation = "source-over";
		} else softDab(tx, r, hard, s.col, c, c);
		if (PE.sel) PE.restrictToSel(tx, Math.round(px - c), Math.round(py - c), D, D);
		bx.drawImage(t, Math.round(lx - c), Math.round(ly - c));
	}
	function strokeTo(e, first) {
		var s = stroke, o = s.o, sm = (o.smooth || 0) / 100;
		var tx = e.x, ty = e.y; if (sm > 0 && !first) { s.sm.x += (e.x - s.sm.x) * (1 - sm * 0.9); s.sm.y += (e.y - s.sm.y) * (1 - sm * 0.9); tx = s.sm.x; ty = s.sm.y; }
		var size = o.size * (o.pressure && e.pen ? Math.max(0.15, e.pressure) : 1), sp = Math.max(1, o.size * (s.kind === "brush" || s.kind === "eraser" ? 0.1 : 0.2));
		if (first || !s.last) { dab(tx, ty, size); s.last = { x: tx, y: ty }; PE.invalidate(); return; }
		var dx = tx - s.last.x, dy = ty - s.last.y, len = Math.hypot(dx, dy), pos = sp - s.rem;
		while (pos <= len) { dab(s.last.x + dx * pos / len, s.last.y + dy * pos / len, size); pos += sp; }
		s.rem = len - (pos - sp); s.last = { x: tx, y: ty }; PE.invalidate();
	}
	function endStroke(label) {
		var s = stroke; if (!s) return; stroke = null; var L = s.L, cv = s.target === "mask" ? L.mask : L.canvas, x = cv.getContext("2d");
		x.save(); x.globalAlpha = s.alpha; x.globalCompositeOperation = s.erase ? "destination-out" : "source-over"; x.drawImage(s.buf, 0, 0); x.restore(); L.live = null; L.rev++;
		if (s.target === "pixel" && s.pre && s.bb && !L.mask) { var b = s.bb, p0 = s.pre; PE.cropLayerTo(L, { x: Math.min(p0.x, b.x0), y: Math.min(p0.y, b.y0), w: Math.max(p0.x + p0.w, b.x1) - Math.min(p0.x, b.x0), h: Math.max(p0.y + p0.h, b.y1) - Math.min(p0.y, b.y0) }); }
		PE.commit(label);
	}
	/* The end point of each paint stroke, tied to its history step, so Shift-click keeps drawing straight lines after Undo / Redo:
	   history restores make new layer objects (same ids), so match by layer id, and after Undo the line starts from the end of the stroke before. */
	var paintPts = [];   // {snap: the history step the stroke made, lid, x, y}: positions are looked up in the stack, so trimming old steps can't shift them
	function ptAt(p) { var H = PE.hist; return H.stack.indexOf(p.snap); }
	function notePaint(lid, x, y) { var H = PE.hist, k = H.idx; paintPts = paintPts.filter(function (p) { var i = ptAt(p); return i >= 0 && i < k; }); paintPts.push({ snap: H.stack[k], lid: lid, x: x, y: y }); PE.lastPaint = { x: x, y: y }; }
	function paintPt() { var L = PE.active(), k = PE.hist.idx; if (!L) return null; for (var i = paintPts.length - 1; i >= 0; i--) { var j = ptAt(paintPts[i]); if (j >= 0 && j <= k) return paintPts[i].lid === L.id ? paintPts[i] : null; } return null; }
	function paintTool(id, name, key, icon, kind, opts, ui, extra) {
		var t = { id: id, name: name, key: key, icon: icon, opts: opts, ui: ui, hint: "Drag to paint. [ and ] change the size, Shift-click draws a straight line from the last point.",
			cursorSize: function () { return PE.opt[id].size; },
			down: function (e) {
				var o = PE.opt[id]; if (kind === "clone" && e.alt) { PE.cloneSrc = { x: e.x, y: e.y }; PE.toast("Clone source set"); PE.invalidateOverlay(); return; }
				if (!beginStroke(kind, e)) return;
				var lp = paintPt(); if (e.shift && lp && kind !== "clone") { stroke.last = { x: lp.x, y: lp.y }; strokeTo(e, false); } else strokeTo(e, true);
			},
			move: function (e) { if (stroke) strokeTo(e, false); },
			up: function (e) { if (stroke) { var lid = stroke.L.id, lx = stroke.last ? stroke.last.x : e.x, ly = stroke.last ? stroke.last.y : e.y; endStroke(name.split(" ")[0]); notePaint(lid, lx, ly); } },
			abort: function () { if (stroke) { stroke.L.live = null; stroke = null; PE.invalidate(); } }, cancel: function () { if (stroke) { endStroke(name); } } };
		if (extra) for (var k in extra) t[k] = extra[k]; PE.defTool(t);
	}
	var BRUSHUI = [{ k: "size", label: "Size", type: "range", log: true, min: 0.5, max: 2000, step: 1, unit: "px" }, { k: "hardness", label: "Hardness", type: "range", min: 0, max: 100, step: 1, unit: "%" }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }, { k: "smooth", label: "Smoothing", type: "range", min: 0, max: 100, step: 1, unit: "%" }, { k: "pressure", label: "Pen pressure", type: "check" }];
	paintTool("brush", "Brush", "b", "🖌", "brush", { size: 24, hardness: 80, opacity: 100, smooth: 0, pressure: true }, BRUSHUI);
	paintTool("eraser", "Eraser", "e", "◌", "eraser", { size: 40, hardness: 90, opacity: 100, smooth: 0, pressure: true }, BRUSHUI);
	paintTool("clone", "Clone Stamp", "s", "⧉", "clone", { size: 40, hardness: 60, opacity: 100, aligned: true }, [BRUSHUI[0], BRUSHUI[1], BRUSHUI[2], { k: "aligned", label: "Aligned", type: "check" }],
		{ hint: "Alt-click to pick the source area, then paint to copy it. Great for removing blemishes and objects.", overlay: function (x) { if (!PE.cloneSrc) return; var s = PE.toScreen(PE.cloneSrc.x, PE.cloneSrc.y); x.strokeStyle = "#ff3d3d"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(s.x - 8, s.y); x.lineTo(s.x + 8, s.y); x.moveTo(s.x, s.y - 8); x.lineTo(s.x, s.y + 8); x.stroke(); } });
	paintTool("retouch", "Retouch (blur / sharpen / dodge / burn)", "r", "💧", "retouch", { size: 40, hardness: 50, strength: 50, mode: "blur" }, [{ k: "mode", label: "Effect", type: "select", options: [["blur", "Blur"], ["sharpen", "Sharpen"], ["dodge", "Lighten (dodge)"], ["burn", "Darken (burn)"], ["saturate", "Saturate"], ["desaturate", "Desaturate"]] }, BRUSHUI[0], BRUSHUI[1], { k: "strength", label: "Strength", type: "range", min: 5, max: 100, step: 1, unit: "%" }],
		{ hint: "Paint to blur, sharpen, lighten, darken or change saturation just where you drag." });

	/* ---------- smudge: picks up the colours under the pointer and drags them along ---------- */
	(function () {
		var sm = null;
		function region(L, x, y, D) { var c = PE.tmp("smr", D, D), g = c.getContext("2d"); g.clearRect(0, 0, D, D); g.drawImage(L.canvas, Math.round(x), Math.round(y), D, D, 0, 0, D, D); return c; }
		function smudgeDab(px, py) {
			var L = sm.L, o = sm.o, r = Math.max(1, o.size / 2), D = Math.ceil(r * 2) + 2, c = D / 2, lx = px - sm.og.x, ly = py - sm.og.y, rx = lx - c, ry = ly - c;
			var rr = r + 2, q = sm.bb; sm.bb = q ? { x0: Math.min(q.x0, px - rr), y0: Math.min(q.y0, py - rr), x1: Math.max(q.x1, px + rr), y1: Math.max(q.y1, py + rr) } : { x0: px - rr, y0: py - rr, x1: px + rr, y1: py + rr };
			var under = PE.mk(D, D); under.getContext("2d").drawImage(region(L, rx, ry, D), 0, 0);
			if (!sm.carry) { sm.carry = PE.mk(D, D); sm.carry.getContext("2d").drawImage(under, 0, 0); return; }
			var s = Math.max(0.05, o.strength / 100), t = PE.tmp("smt", D, D), tx = t.getContext("2d");
			tx.globalCompositeOperation = "source-over"; tx.clearRect(0, 0, D, D); tx.drawImage(sm.carry, 0, 0); tx.globalCompositeOperation = "destination-in"; softDab(tx, r, Math.min(o.hardness / 100, 0.9), { solid: "#000", clear: "rgba(0,0,0,0)" }, c, c); tx.globalCompositeOperation = "source-over";
			if (PE.sel) PE.restrictToSel(tx, Math.round(px - c), Math.round(py - c), D, D);
			var lg = L.canvas.getContext("2d"); lg.save(); lg.globalAlpha = Math.min(1, s * 0.9 + 0.1); lg.drawImage(t, Math.round(rx), Math.round(ry)); lg.restore();
			var cg = sm.carry.getContext("2d"); cg.save(); cg.globalAlpha = 1 - Math.min(0.95, s * 0.8); cg.drawImage(under, 0, 0); cg.restore();
			L.rev++;
		}
		function moveTo(e, first) {
			var o = sm.o; if (first || !sm.last) { smudgeDab(e.x, e.y); sm.last = { x: e.x, y: e.y }; return; }
			var dx = e.x - sm.last.x, dy = e.y - sm.last.y, len = Math.hypot(dx, dy), sp = Math.max(1, o.size * 0.12), pos = sp - sm.rem;
			while (pos <= len) { smudgeDab(sm.last.x + dx * pos / len, sm.last.y + dy * pos / len); pos += sp; }
			sm.rem = len - (pos - sp); sm.last = { x: e.x, y: e.y }; PE.invalidate();
		}
		function end() {
			if (!sm) return; var s = sm, L = s.L; sm = null;
			if (s.pre && s.bb && !L.mask) { var b = s.bb, p0 = s.pre; PE.cropLayerTo(L, { x: Math.min(p0.x, b.x0), y: Math.min(p0.y, b.y0), w: Math.max(p0.x + p0.w, b.x1) - Math.min(p0.x, b.x0), h: Math.max(p0.y + p0.h, b.y1) - Math.min(p0.y, b.y0) }); }
			L.rev++; PE.commit("Smudge");
		}
		PE.defTool({ id: "smudge", name: "Smudge", key: "n", icon: "👆", opts: { size: 40, hardness: 50, strength: 60 },
			ui: [BRUSHUI[0], BRUSHUI[1], { k: "strength", label: "Strength", type: "range", min: 5, max: 100, step: 1, unit: "%" }],
			hint: "Drag across the picture to smear the colours along, like dragging a finger through wet paint.",
			cursorSize: function () { return PE.opt.smudge.size; },
			down: function (e) {
				var L = PE.active(); if (!L || L.type === "group") return; if (L.editMask && L.mask) { PE.toast("Smudge works on the picture, not on the layer mask"); return; }
				if (!PE.prepare(L, false, true)) return;
				var pre = (function () { var q = PE.origin(L); return { x: q.x, y: q.y, w: L.canvas.width, h: L.canvas.height }; })();
				PE.growLayer(L, { x: 0, y: 0, w: PE.doc.w, h: PE.doc.h });
				sm = { L: L, o: PE.opt.smudge, og: PE.origin(L), pre: pre, bb: null, carry: null, last: null, rem: 0 };
				moveTo(e, true);
			},
			move: function (e) { if (sm) moveTo(e, false); },
			up: function () { end(); }, abort: function () { end(); }, cancel: function () { end(); } });
	})();

	/* ---------- bucket + gradient ---------- */
	PE.defTool({ id: "bucket", name: "Paint Bucket", key: "k", icon: "🪣", opts: { tol: 24, contiguous: true, merged: false, opacity: 100 },
		ui: [{ k: "tol", label: "Tolerance", type: "range", min: 0, max: 255, step: 1 }, { k: "contiguous", label: "Contiguous", type: "check" }, { k: "merged", label: "Sample all layers", type: "check" }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }],
		hint: "Click an area to fill it with the foreground colour. With a selection active, only the selection is filled.",
		down: function (e) {
			var L = PE.active(), o = PE.opt.bucket, d = PE.doc, mask = L && L.editMask && L.mask; if (!PE.prepare(L)) return; var og = PE.origin(L), w = L.canvas.width, h = L.canvas.height, m;
			if (o.merged) { var c = PE.flatten(), id = c.getContext("2d").getImageData(0, 0, c.width, c.height), dm = P.floodMask(id.data, c.width, c.height, e.x, e.y, o.tol, o.contiguous); m = new Uint8Array(w * h); for (var y = 0; y < h; y++) { var dy = y + og.y; if (dy < 0 || dy >= d.h) continue; for (var x = 0; x < w; x++) { var dx = x + og.x; if (dx >= 0 && dx < d.w) m[y * w + x] = dm[dy * d.w + dx]; } } }
			else { var cv = mask ? L.mask : L.canvas, data = cv.getContext("2d").getImageData(0, 0, w, h); m = P.floodMask(data.data, w, h, e.x - og.x, e.y - og.y, o.tol, o.contiguous); }
			var t = mk(w, h), tx = t.getContext("2d"), id2 = tx.createImageData(w, h), col = P.hexToRgb(mask ? "#000000" : PE.fg), a = id2.data; for (var i = 0; i < m.length; i++) { a[i * 4] = col[0]; a[i * 4 + 1] = col[1]; a[i * 4 + 2] = col[2]; a[i * 4 + 3] = m[i]; } tx.putImageData(id2, 0, 0);
			PE.paintInto(L, t, og.x, og.y, { alpha: o.opacity / 100, target: mask ? "mask" : "pixel" }); PE.commit("Bucket fill");
		} });
	var grad = null;
	PE.defTool({ id: "gradient", name: "Gradient", key: "g", icon: "◐", opts: { type: "linear", mode: "fgbg", opacity: 100 },
		ui: [{ k: "type", label: "Type", type: "seg", options: [["linear", "Linear"], ["radial", "Radial"]] }, { k: "mode", label: "Colours", type: "select", options: [["fgbg", "Foreground → Background"], ["fgt", "Foreground → Transparent"], ["fgbgr", "Background → Foreground"]] }, { k: "opacity", label: "Opacity", type: "range", min: 1, max: 100, step: 1, unit: "%" }],
		hint: "Drag from the start to the end of the gradient. Respects the selection.",
		down: function (e) { grad = { a: e, b: e }; }, move: function (e) { if (grad) { grad.b = e.shift ? { x: e.x, y: grad.a.y + (Math.abs(e.x - grad.a.x) > Math.abs(e.y - grad.a.y) ? 0 : e.y - grad.a.y) } : e; if (e.shift && Math.abs(e.x - grad.a.x) < Math.abs(e.y - grad.a.y)) grad.b = { x: grad.a.x, y: e.y }; PE.invalidateOverlay(); } },
		up: function () {
			var g = grad; grad = null; if (!g || Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) < 2) return; var L = PE.active(), o = PE.opt.gradient, mask = L && L.editMask && L.mask; if (!PE.prepare(L)) return;
			var og = PE.origin(L), w = L.canvas.width, h = L.canvas.height, t = mk(w, h), x = t.getContext("2d"), a = { x: g.a.x - og.x, y: g.a.y - og.y }, b = { x: g.b.x - og.x, y: g.b.y - og.y };
			var gr = o.type === "radial" ? x.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y)) : x.createLinearGradient(a.x, a.y, b.x, b.y), c1 = mask ? "#000" : (o.mode === "fgbgr" ? PE.bg : PE.fg), c2 = o.mode === "fgt" ? rgba(PE.fg, 0) : (o.mode === "fgbgr" ? PE.fg : PE.bg);
			if (mask) { gr.addColorStop(0, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); } else { gr.addColorStop(0, c1); gr.addColorStop(1, c2); } x.fillStyle = gr; x.fillRect(0, 0, w, h);
			PE.paintInto(L, t, og.x, og.y, { alpha: o.opacity / 100, target: mask ? "mask" : "pixel" }); PE.commit("Gradient");
		},
		overlay: function (x) { if (!grad) return; var a = PE.toScreen(grad.a.x, grad.a.y), b = PE.toScreen(grad.b.x, grad.b.y); x.strokeStyle = "#000"; x.lineWidth = 3; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.stroke(); x.fillStyle = "#fff"; x.beginPath(); x.arc(a.x, a.y, 4, 0, 6.2832); x.fill(); } });

	/* ---------- eyedropper: press and drag over the picture with a magnifier; the colour is used on release (or, with "Confirm with a button",
	 * from a floating Use / Cancel bar, so the sample point can be dragged around first). PE.pickColorFromImage(req) borrows the tool for one pick
	 * (the 💉 buttons next to the colour wells and the option bar's colour boxes) and goes back to the tool you had. ---------- */
	var pk = null, pickReq = null, pickBar = null, LOUPE_N = 11, LOUPE_Z = 9;
	function sampleHex(x, y) { var o = PE.opt.eyedropper, c = PE.sample(x, y, o.size, o.merged); return c ? { hex: P.rgbToHex(c.r, c.g, c.b), a: c.a } : null; }
	function loupePixels(x, y) {   // the 11 x 11 pixels around the point, drawn like the picture (all layers, or the current layer)
		var n = LOUPE_N, h = Math.floor(n / 2), c = PE.tmp("loupe", n, n), cx = c.getContext("2d"), o = PE.opt.eyedropper, L = PE.active(), base = [1, 0, 0, 1, -Math.floor(x) + h, -Math.floor(y) + h];
		cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, n, n);
		if (o.merged || !L) { PE.relink(); PE.doc.layers.forEach(function (l) { PE.drawLayer(cx, l, base, "lpx", n, n); }); } else PE.drawLayer(cx, L, base, "lpx", n, n);
		return c;
	}
	function drawLoupe(x, v, docPt, scrPt, info, note) {
		var n = LOUPE_N, z = LOUPE_Z, S = n * z, pad = 6, W = S + pad * 2, H = S + pad * 2 + 40, off = 26, bx = scrPt.x + off, by = scrPt.y + off;
		if (bx + W > v.w - 4) bx = scrPt.x - off - W; if (by + H > v.h - 4) by = scrPt.y - off - H; bx = Math.max(4, bx); by = Math.max(4, by);
		x.save(); x.shadowColor = "rgba(0,0,0,0.5)"; x.shadowBlur = 10; x.fillStyle = "#1d1d24"; x.beginPath(); if (x.roundRect) x.roundRect(bx, by, W, H, 8); else x.rect(bx, by, W, H); x.fill(); x.restore();
		var gx = bx + pad, gy = by + pad; x.fillStyle = "#6a6a76"; x.fillRect(gx, gy, S, S); x.fillStyle = "#9a9aa6"; for (var i = 0; i < n * 2; i++) for (var j = 0; j < n * 2; j++) if ((i + j) % 2 === 0) x.fillRect(gx + i * z / 2, gy + j * z / 2, z / 2, z / 2);
		x.imageSmoothingEnabled = false; x.drawImage(loupePixels(docPt.x, docPt.y), gx, gy, S, S); x.imageSmoothingEnabled = true;
		x.strokeStyle = "rgba(255,255,255,0.12)"; x.lineWidth = 1; x.beginPath(); for (var k = 1; k < n; k++) { x.moveTo(gx + k * z + 0.5, gy); x.lineTo(gx + k * z + 0.5, gy + S); x.moveTo(gx, gy + k * z + 0.5); x.lineTo(gx + S, gy + k * z + 0.5); } x.stroke();
		var sz = Math.min(n, PE.opt.eyedropper.size), h = Math.floor(n / 2), q = Math.floor(sz / 2), rx = gx + (h - q) * z, ry = gy + (h - q) * z;
		x.lineWidth = 2; x.strokeStyle = "#000"; x.strokeRect(rx - 1, ry - 1, sz * z + 2, sz * z + 2); x.lineWidth = 1; x.strokeStyle = "#fff"; x.strokeRect(rx - 0.5, ry - 0.5, sz * z + 1, sz * z + 1);
		var ty = gy + S + 8; x.fillStyle = info ? info.hex : "#000"; x.fillRect(gx, ty, 26, 26); x.strokeStyle = "#fff"; x.strokeRect(gx + 0.5, ty + 0.5, 25, 25);
		x.fillStyle = "#f2f2f5"; x.font = "bold 13px ui-monospace,Menlo,Consolas,monospace"; x.textBaseline = "middle"; x.fillText(info ? info.hex.toUpperCase() + (info.a < 0.99 ? " " + Math.round(info.a * 100) + "%" : "") : "transparent", gx + 34, ty + 8);
		x.font = "11px system-ui,sans-serif"; x.fillStyle = "#b9b9c6"; x.fillText(note, gx + 34, ty + 21); x.textBaseline = "alphabetic";
	}
	function marker(x, p) { var s = PE.toScreen(p.x, p.y); x.lineWidth = 3; x.strokeStyle = "#000"; x.beginPath(); x.arc(s.x, s.y, 7, 0, 6.2832); x.stroke(); x.lineWidth = 1.5; x.strokeStyle = "#fff"; x.stroke(); x.beginPath(); x.moveTo(s.x - 11, s.y); x.lineTo(s.x - 4, s.y); x.moveTo(s.x + 4, s.y); x.lineTo(s.x + 11, s.y); x.moveTo(s.x, s.y - 11); x.lineTo(s.x, s.y - 4); x.moveTo(s.x, s.y + 4); x.lineTo(s.x, s.y + 11); x.stroke(); }
	function hideBar() { if (pickBar) { pickBar.remove(); pickBar = null; } }
	function placeBar() {
		if (!pickBar || !pk) return; var s = PE.toScreen(pk.x, pk.y), v = PE.view, w = pickBar.offsetWidth || 260, h = pickBar.offsetHeight || 40, l = Math.max(6, Math.min(v.w - w - 6, s.x - w / 2)), t = s.y + 18; if (t + h > v.h - 6) t = s.y - 18 - h;
		pickBar.style.left = l + "px"; pickBar.style.top = Math.max(6, t) + "px";
	}
	function showBar() {
		hideBar(); if (!pk || !pk.info) return; var b = PE.el("div", "pe-pickbar"); b.setAttribute("role", "group"); b.setAttribute("aria-label", "Use the picked colour?");
		b.innerHTML = '<span class="pe-pickbar-sw" style="background:' + pk.info.hex + '"></span><code>' + pk.info.hex.toUpperCase() + '</code><button type="button" class="pe-btn pe-btn--sm pe-btn--primary" data-a="use">Use this colour</button><button type="button" class="pe-btn pe-btn--sm" data-a="no">Cancel</button>';
		b.addEventListener("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); });
		b.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("[data-a]"); if (!a) return; if (a.dataset.a === "use") applyPick(); else PE.tools.eyedropper.cancel(); });
		PE.els.stage.appendChild(b); pickBar = b; placeBar(); var u = b.querySelector("[data-a=use]"); if (u) u.focus({ preventScroll: true });
	}
	PE.on("view", placeBar);
	function applyPick() {
		var p = pk, r = pickReq; pk = null; hideBar(); PE.invalidateOverlay(); if (!p || !p.info) return;
		// go back to the tool you had BEFORE handing over the colour: its option bar (and the colour well the pick was for) only exists again then (round 8: picking
		// from the colour window of a Text / Shape colour did nothing, because the well was looked up while the Eyedropper's option bar was showing)
		if (r) { pickReq = null; if (r.prev && PE.toolId === "eyedropper") PE.setTool(r.prev); r.apply(p.info.hex, p.alt); PE.toast("Picked " + p.info.hex.toUpperCase() + (r.label ? " for the " + r.label : "")); }
		else if (p.alt) PE.setBg(p.info.hex); else PE.setFg(p.info.hex);
	}
	PE.pickPending = function () { return !!pickReq && PE.toolId === "eyedropper"; };
	PE.pickColorFromImage = function (req) {
		if (!PE.doc) return; var prev = PE.toolId === "eyedropper" ? (pickReq && pickReq.prev) || null : PE.toolId;
		PE.setTool("eyedropper"); pickReq = Object.assign({}, req, { prev: prev }); PE.toast("Press and drag over the picture, let go to use the colour" + (req.label ? " (" + req.label + ")" : "") + ". Esc cancels.");
		PE.els.over.focus({ preventScroll: true });
	};
	PE.defTool({ id: "eyedropper", name: "Eyedropper (pick colour)", key: "i", icon: "💉", opts: { size: 1, merged: true, confirm: false },
		ui: [{ k: "size", label: "Sample", type: "select", options: [[1, "1 pixel"], [3, "3 × 3 average"], [5, "5 × 5 average"], [11, "11 × 11 average"]], num: true }, { k: "merged", label: "All layers", type: "check", help: "On: the colour you see (all layers together). Off: only the selected layer's own pixels." }, { k: "confirm", label: "Confirm with a button", type: "check", help: "Off: the colour is used as soon as you let go. On: letting go leaves a Use this colour / Cancel bar, and you can drag again to move the sample point before you choose." }],
		hint: "Press and drag over the picture: the magnifier shows the pixels and the colour, let go to use it (Alt = background colour). Esc cancels.",
		down: function (e) { hideBar(); pk = { x: e.x, y: e.y, alt: e.alt || (pk && pk.alt), live: true, info: sampleHex(e.x, e.y) }; PE.invalidateOverlay(); },
		move: function (e) { if (!pk || !pk.live) return; pk.x = e.x; pk.y = e.y; pk.info = sampleHex(e.x, e.y); PE.invalidateOverlay(); },
		hover: function () { if (!pk) PE.invalidateOverlay(); },
		up: function () { if (!pk) return; pk.live = false; if (!pk.info) { PE.toast("Nothing there to pick (transparent)"); pk = null; PE.invalidateOverlay(); return; } if (PE.opt.eyedropper.confirm) { showBar(); PE.invalidateOverlay(); } else applyPick(); },
		enter: function () { if (pk && !pk.live) applyPick(); },
		cancel: function () { var r = pickReq; pk = null; pickReq = null; hideBar(); PE.invalidateOverlay(); if (r && r.prev) setTimeout(function () { if (PE.toolId === "eyedropper") PE.setTool(r.prev); }, 0); },
		overlay: function (x, v) {
			if (pk) { marker(x, pk); if (pk.live) drawLoupe(x, v, pk, PE.toScreen(pk.x, pk.y), pk.info, PE.opt.eyedropper.confirm ? "let go, then Use" : "let go to use"); return; }
			if (PE.ptr.inside && !PE.spaceHeld) { var d = { x: (PE.ptr.x - v.px) / v.zoom, y: (PE.ptr.y - v.py) / v.zoom }; drawLoupe(x, v, d, PE.ptr, sampleHex(d.x, d.y), pickReq ? "press to pick" + (pickReq.label ? ": " + pickReq.label : "") : "press and drag"); }
		} });
	/* ---------- hand, zoom ---------- */
	PE.defTool({ id: "hand", name: "Hand (pan)", key: "h", icon: "✋", opts: {}, ui: [], hint: "Drag to pan. You can also hold Space with any tool, or use the middle mouse button." });
	PE.defTool({ id: "zoom", name: "Zoom", key: "z", icon: "🔍", opts: {}, ui: [{ type: "button", label: "Fit (Ctrl+0)", act: function () { PE.fit(); } }, { type: "button", label: "100% (Ctrl+1)", act: function () { PE.setZoom(1); } }], hint: "Click to zoom in, Alt-click to zoom out. Ctrl + wheel also zooms.",
		down: function (e) { var r = PE.els.over.getBoundingClientRect(); PE.setZoom(PE.view.zoom * (e.alt ? 0.5 : 2), e.sx - r.left, e.sy - r.top); } });
	PE.stepBrushSize = function (dir) { var o = PE.opt[PE.toolId]; if (o && o.size != null) { var s = o.size, ns = dir > 0 ? Math.round(s * 1.15 + 1) : Math.max(1, Math.round(s / 1.15 - 1)); o.size = Math.min(2000, Math.max(0.5, s < 6 ? window.MESSize.step(s, dir, 0.5, 2000) : ns)); saveOpt(PE.toolId); PE.invalidateOverlay(); } };
})();
