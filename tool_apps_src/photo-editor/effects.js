/* MES Photo Editor -- Effects menu: lightning, rain, snow, light rays, lens flare, sparkles and fire glow, drawn by /main_js/vfx.js (MESVfx) onto a
 * NEW layer the size of the image. The window shows the effect live on the picture; the small picture in it has dots to drag (where the bolt starts
 * and ends, where the light comes from); "New shape" draws another random bolt / pattern. Add = one undo step; Cancel / ✕ removes the layer again.
 * The settings are remembered per effect (PE.savedParams["fx:<kind>"]). */
(function () {
	"use strict";
	var PE = window.PE, X = window.MESVfx; if (!PE) return;
	var el = PE.el, esc = PE.esc;
	PE.EFFECTS = X ? X.KINDS.filter(function (K) { return !K.video; }) : [];
	var SCREEN = { lightning: 1, rays: 1, flare: 1, sparkles: 1, fire: 1 };
	PE.dlgEffect = function (kind) {
		if (!X) { PE.toast("The effects could not load: reload the page"); return; }
		var d = PE.doc; if (!d) { PE.toast("Open or create an image first"); return; }
		var K = X.kind(kind) || PE.EFFECTS[0], prevActive = d.activeId, L = null, st = {}, seed = Math.floor(Math.random() * 1e6), p, f, timer = 0;
		var wrap = el("div", "pe-fxdlg"), kinds = el("div", "pe-fx-kinds"), formBox = el("div"), pv = el("canvas", "pe-fx-pv"), tools = el("div", "pe-cs-chips");
		PE.EFFECTS.forEach(function (Q) { var b = el("button", "pe-btn pe-btn--sm", "<span aria-hidden=\"true\">" + Q.ico + "</span> " + esc(Q.name)); b.type = "button"; b.dataset.k = Q.k; b.title = Q.desc; b.addEventListener("click", function () { setKind(Q.k); }); kinds.appendChild(b); });
		var nb = el("button", "pe-btn pe-btn--sm", "🎲 New shape"); nb.type = "button"; nb.title = "Draw another random bolt / pattern with the same settings"; nb.addEventListener("click", function () { seed = Math.floor(Math.random() * 1e6); redraw(); });
		var rb = el("button", "pe-btn pe-btn--sm", "Reset settings"); rb.type = "button"; rb.addEventListener("click", function () { p = X.norm(K.k); build(); redraw(); });
		tools.appendChild(nb); tools.appendChild(rb);
		var hint = el("p", "pe-hint2", "");
		wrap.appendChild(kinds); wrap.appendChild(pv); wrap.appendChild(hint); wrap.appendChild(formBox); wrap.appendChild(tools);
		wrap.appendChild(el("p", "pe-hint2", "It goes on a new layer of its own: move it, scale it, lower its opacity, mask parts of it or delete it like any layer."));
		// the small picture with the draggable points
		var base = null, pw = 0, ph = 0;
		function snapBase() { var full = PE.flatten(), s = Math.min(1, 420 / Math.max(full.width, full.height)); pw = Math.max(1, Math.round(full.width * s)); ph = Math.max(1, Math.round(full.height * s)); base = PE.mk(pw, ph); base.getContext("2d").drawImage(full, 0, 0, pw, ph); }
		function drawPv() {
			if (!base) return; pv.width = pw; pv.height = ph; var x = pv.getContext("2d"); x.drawImage(base, 0, 0);
			X.draw(x, K.k, p, pw, ph, 0, seed, { anim: false });
			(K.pts || []).forEach(function (q) { var px = p[q[0]] * pw, py = p[q[1]] * ph; x.beginPath(); x.arc(px, py, 7, 0, Math.PI * 2); x.fillStyle = "#ffffff"; x.fill(); x.lineWidth = 2.5; x.strokeStyle = "#7c3aed"; x.stroke(); x.font = "600 11px Arial,sans-serif"; x.fillStyle = "#fff"; x.strokeStyle = "rgba(0,0,0,.7)"; x.lineWidth = 3; x.strokeText(q[2], px + 10, py + 4); x.fillText(q[2], px + 10, py + 4); });
		}
		var drag = null;
		function at(e) { var r = pv.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; }
		pv.addEventListener("pointerdown", function (e) {
			if (!K.pts) return; var q = at(e), best = null, bd = 1e9, r = pv.getBoundingClientRect();
			K.pts.forEach(function (P2) { var dd = Math.hypot((p[P2[0]] - q.x) * r.width, (p[P2[1]] - q.y) * r.height); if (dd < bd) { bd = dd; best = P2; } });
			if (!best) return; drag = best; e.preventDefault(); try { pv.setPointerCapture(e.pointerId); } catch (er) {} p[drag[0]] = q.x; p[drag[1]] = q.y; redraw();
		});
		pv.addEventListener("pointermove", function (e) { if (!drag) return; var q = at(e); p[drag[0]] = q.x; p[drag[1]] = q.y; redraw(); });
		pv.addEventListener("pointerup", function () { drag = null; }); pv.addEventListener("pointercancel", function () { drag = null; });
		function build() {
			var defs = (X.PARAMS[K.k] || []).map(function (q) { return q[2] === "color" ? { k: q[0], label: q[1], type: "color", val: p[q[0]] } : q[2] === "check" ? { k: q[0], label: q[1], type: "check", val: !!p[q[0]] } : { k: q[0], label: q[1], type: "range", min: q[3], max: q[4], step: q[5], val: p[q[0]] }; }).filter(function (q) { return !/\(video\)/.test(q.label); });
			f = PE.form(defs, function () { Object.assign(p, f.get()); redraw(); }); formBox.innerHTML = ""; formBox.appendChild(f.el);
			Array.prototype.forEach.call(kinds.children, function (b) { b.setAttribute("aria-pressed", b.dataset.k === K.k ? "true" : "false"); });
			hint.textContent = K.pts ? "Drag the " + (K.pts.length > 1 ? "dots" : "dot") + " on the small picture: " + K.pts.map(function (q) { return q[2].toLowerCase(); }).join(" and ") + "." : "";
		}
		function paintLayer() {
			timer = 0; if (!L) return; var x = L.canvas.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, L.canvas.width, L.canvas.height);
			X.draw(x, K.k, p, L.canvas.width, L.canvas.height, 0, seed, { anim: false }); PE.touch(L);
		}
		function redraw() { drawPv(); if (!timer) timer = setTimeout(paintLayer, 40); }
		function setKind(k) {
			K = X.kind(k) || K; p = X.norm(K.k, PE.savedParams["fx:" + K.k]);
			if (L) { L.name = K.name; L.blend = SCREEN[K.k] ? "screen" : "source-over"; PE.emit("layers"); }
			build(); redraw();
		}
		function removeLayer() { if (!L) return; d.layers = d.layers.filter(function (x) { return x !== L; }); L = null; d.activeId = prevActive; PE.relink(); PE.emit("layers"); PE.invalidate(); }
		snapBase(); p = X.norm(K.k, PE.savedParams["fx:" + K.k]);
		L = PE.makeLayer({ name: K.name }); L.blend = SCREEN[K.k] ? "screen" : "source-over"; L.src = PE.mkSrc({ how: "made" }, d.w, d.h);
		PE.addLayer(L); build(); drawPv(); paintLayer();
		PE.modal({ title: "Add an effect", body: wrap, noFocus: true, clear: true, cls: "pe-fx-modal", onClose: function () { if (!st.done) removeLayer(); }, buttons: [
			{ label: "Cancel", act: function (m) { m.close(); } },
			{ label: "Add layer", primary: true, act: function (m) { clearTimeout(timer); paintLayer(); st.done = true; PE.savedParams["fx:" + K.k] = Object.assign({}, p); m.close(); PE.setActive(L.id); PE.commit("Add " + K.name.toLowerCase()); PE.toast(K.name + " added as a new layer"); } }] });
	};
})();
