/* MES size control (tool_apps_src/size-control/size.js): one "how big?" control for the drawing tools: quick presets, a slider, a number you
   can type, and a preview at real size on the picture while you change it. Bundled into the page scripts of Screenshot, Draw, Notes and the
   Photo Editor (js_parts), and copied into mes.fm/main_js/photo-prep.js by `node tool_apps_src/size-control/sync.js` (the tests check the copy).

   The slider is not linear: every step is about 1% bigger, so 0.5 -> 1 px gets as much room as 250 -> 500 px.
   MESSize.create({lo, hi, value, presets: [[label, value], ...], unit: "px", label: "Size", nowrap: bool,
                   onInput(v, src), onChange(v, src)}) -> {el, get(), set(v), setup({lo, hi, value, presets, label, unit}), step(dir)}
     onInput = while dragging / typing, onChange = when it is settled (one undo step). src = "slider" | "type" | "preset" | "step".
   MESSize.ghost(stage, cssPx, {kind: "dot" | "ring" | "text" | "blocks", color, alpha, label}) shows the real size over the stage for a moment.
   Pure parts (node): toPos, fromPos, round, fmt, parse, step. */
(function (G) {
	"use strict";
	var STEPS = 1000, Z = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	/* sizes people would type: 0.05 steps under 1, 0.1 under 10, 0.5 under 50, whole numbers above */
	Z.round = function (v) { var q = v < 1 ? 20 : v < 10 ? 10 : v < 50 ? 2 : 1; return Math.round(v * q) / q; };
	/* slider position 0..1000 <-> size. lo may be 0 ("no line"): then the first 2% of the slider is 0 */
	Z.toPos = function (v, lo, hi) {
		if (lo <= 0) { if (v <= 0) return 0; return Math.round(20 + (STEPS - 20) * Math.log(clamp(v, 0.25, hi) / 0.25) / Math.log(hi / 0.25)); }
		return Math.round(STEPS * Math.log(clamp(v, lo, hi) / lo) / Math.log(hi / lo));
	};
	Z.fromPos = function (p, lo, hi) {
		p = clamp(p, 0, STEPS);
		if (lo <= 0) return p < 10 ? 0 : clamp(Z.round(0.25 * Math.pow(hi / 0.25, Math.max(0, p - 20) / (STEPS - 20))), 0.25, hi);
		return p >= STEPS ? hi : p <= 0 ? lo : clamp(Z.round(lo * Math.pow(hi / lo, p / STEPS)), lo, hi);
	};
	Z.fmt = function (v) { return String(Math.round(v * 100) / 100); };
	/* "2,5", "12 px", ".5" -> number, or null */
	Z.parse = function (s, lo, hi) {
		var m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*[a-z%]*\s*$/i.exec(String(s)); if (!m) return null;
		var v = parseFloat(m[1].replace(",", ".")); return isFinite(v) ? clamp(v, lo, hi) : null;
	};
	/* one arrow-key step: about 5% (10 = bigger steps), always enough to change the number */
	Z.step = function (v, dir, lo, hi, big) {
		var u = v + (dir > 0 ? 1e-9 : -1e-9), g = u < 1 ? 0.1 : u < 10 ? 0.5 : u < 50 ? 1 : u < 200 ? 5 : 10;
		var n = (dir > 0 ? Math.floor(v / g + 1e-6) + (big ? 10 : 1) : Math.ceil(v / g - 1e-6) - (big ? 10 : 1)) * g;
		return clamp(Math.round(n * 100) / 100, lo, hi);
	};

	var CSS =
		".mes-size{display:inline-flex;flex-wrap:wrap;align-items:center;gap:.35em .5em;max-width:100%;color:inherit;font-size:1em}" +
		".mes-size.is-nowrap{flex-wrap:nowrap}" +
		"html body .mes-size.mes-size.mes-size :is(span,button,input,i){color:inherit}" +
		".mes-size[hidden]{display:none!important}" +
		".mes-size .mz-l{font-weight:600;font-size:.88em;white-space:nowrap}" +
		".mes-size .mz-main{display:inline-flex;align-items:center;gap:.45em;flex:1 1 13em;min-width:0}" +
		".mes-size.is-nowrap .mz-main{flex:0 0 auto}" +
		".mes-size .mz-dot{flex:none;width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:6px;border:1px solid rgba(128,140,155,.55)}" +
		".mes-size .mz-dot i{display:block;border-radius:50%;background:currentColor;flex:none}" +
		"html body .mes-size.mes-size.mes-size input.mz-r{flex:1 1 8em;width:9em;min-width:5em;max-width:16em;height:32px;margin:0;padding:0;accent-color:var(--accent,#2563eb);cursor:pointer;background:none;border:0;touch-action:pan-y}" +
		"html body .mes-size.mes-size.mes-size input.mz-n{flex:none;width:4.4em;min-width:0;height:32px;margin:0;padding:0 .35em;box-sizing:border-box;font:inherit;font-size:.92em;text-align:right;border:1px solid rgba(128,140,155,.75);border-radius:6px;background:transparent;font-variant-numeric:tabular-nums}" +
		".mes-size .mz-n:focus-visible,.mes-size .mz-p button:focus-visible{outline:3px solid var(--accent,#2563eb);outline-offset:1px}" +
		".mes-size .mz-u{font-size:.82em;opacity:.85}" +
		".mes-size .mz-p{display:inline-flex;flex-wrap:wrap;gap:3px}" +
		".mes-size.is-nowrap .mz-p{flex-wrap:nowrap}" +
		"html body .mes-size.mes-size.mes-size .mz-p button{font:inherit;font-size:.82em;font-weight:600;line-height:1;min-width:32px;min-height:32px;width:auto;height:auto;padding:0 .5em;margin:0;border:1px solid rgba(128,140,155,.55);border-radius:6px;background:transparent;cursor:pointer;box-shadow:none}" +
		"html body .mes-size.mes-size.mes-size .mz-p button:hover{background:rgba(128,140,155,.22)}" +
		"html body .mes-size.mes-size.mes-size .mz-p button[aria-pressed=true]{background:rgba(128,140,155,.32);border-color:currentColor;box-shadow:inset 0 0 0 1px currentColor}" +
		"@media (pointer:coarse){html body .mes-size.mes-size.mes-size .mz-p button{min-width:38px;min-height:38px}html body .mes-size.mes-size.mes-size input.mz-n{height:38px;font-size:16px}html body .mes-size.mes-size.mes-size input.mz-r{height:38px}}" +
		".mz-ghost{position:absolute;inset:0;z-index:40;pointer-events:none;overflow:hidden;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .25s}" +
		".mz-ghost.is-on{opacity:1;transition:none}" +
		".mz-ghost>i{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-sizing:border-box;font-style:normal;white-space:nowrap;line-height:1}" +
		".mz-ghost>b{position:absolute;left:50%;top:10px;transform:translateX(-50%);padding:.25em .7em;border-radius:999px;background:rgba(17,24,39,.88);color:#fff!important;font:700 14px/1.3 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;white-space:nowrap}";
	function css() { if (document.getElementById("mes-size-css")) return; var s = document.createElement("style"); s.id = "mes-size-css"; s.textContent = CSS; document.head.appendChild(s); }
	function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

	Z.create = function (o) {
		css();
		var lo = 0.5, hi = 500, val = 1, pre = [], unit = "px", timer = 0, pend = null, api = {};
		var root = mk("span", "mes-size" + (o.nowrap ? " is-nowrap" : "")), lab = mk("span", "mz-l"), main = mk("span", "mz-main"), dot = mk("span", "mz-dot"), pip = mk("i"), r = mk("input", "mz-r"), n = mk("input", "mz-n"), u = mk("span", "mz-u"), p = mk("span", "mz-p");
		root.setAttribute("role", "group"); dot.setAttribute("aria-hidden", "true"); dot.appendChild(pip);
		r.type = "range"; r.min = 0; r.max = STEPS; r.step = 1; n.type = "text"; n.inputMode = "decimal"; n.autocomplete = "off"; n.spellcheck = false; n.setAttribute("data-no-step", ""); p.setAttribute("role", "group");
		main.appendChild(dot); main.appendChild(r); main.appendChild(n); main.appendChild(u); root.appendChild(lab); root.appendChild(main); root.appendChild(p);
		function paint(skip) {
			if (skip !== "n") n.value = Z.fmt(val);
			if (skip !== "r") r.value = Z.toPos(val, lo, hi);
			r.setAttribute("aria-valuetext", Z.fmt(val) + " " + unit); var d = Math.min(26, val); pip.style.width = pip.style.height = d + "px";
			Array.prototype.forEach.call(p.children, function (b) { b.setAttribute("aria-pressed", Math.abs(+b.getAttribute("data-v") - val) < 0.005 ? "true" : "false"); });
		}
		function live(v, src, skip) { val = v; paint(skip); pend = src; if (o.onInput) o.onInput(v, src); }
		function settle() { clearTimeout(timer); if (pend == null) return; var s = pend; pend = null; if (o.onChange) o.onChange(val, s); }
		function soon() { clearTimeout(timer); timer = setTimeout(settle, 500); }
		r.addEventListener("input", function (e) { e.stopPropagation(); live(Z.fromPos(+r.value, lo, hi), "slider", "r"); });
		r.addEventListener("change", function (e) { e.stopPropagation(); settle(); });
		r.addEventListener("keydown", function (e) {
			var d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 2 : e.key === "PageDown" ? -2 : 0;
			if (!d || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); live(Z.step(val, d, lo, hi, Math.abs(d) > 1 || e.shiftKey), "step"); soon();
		});
		n.addEventListener("focus", function () { setTimeout(function () { if (document.activeElement === n) n.select(); }, 0); });
		n.addEventListener("input", function (e) { e.stopPropagation(); var raw = parseFloat(String(n.value).replace(",", ".")), v = Z.parse(n.value, lo, hi); if (v == null || raw < lo) return; live(v, "type", "n"); });
		function typed() { var v = Z.parse(n.value, lo, hi); if (v != null && v !== val) live(v, "type"); else paint(); settle(); }
		n.addEventListener("change", function (e) { e.stopPropagation(); typed(); });
		n.addEventListener("blur", typed);
		n.addEventListener("keydown", function (e) {
			if (e.key === "Enter") { e.preventDefault(); typed(); n.select(); }
			else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); live(Z.step(val, e.key === "ArrowUp" ? 1 : -1, lo, hi, e.shiftKey), "step"); soon(); }
			if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
		});
		p.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; e.stopPropagation(); live(+b.getAttribute("data-v"), "preset"); settle(); });
		api.el = root; api.input = n;
		api.get = function () { return val; };
		api.set = function (v) { clearTimeout(timer); pend = null; val = clamp(+v || 0, lo, hi); paint(document.activeElement === n ? "n" : ""); };
		api.step = function (dir) { live(Z.step(val, dir, lo, hi), "step"); soon(); return val; };
		api.setup = function (c) {
			settle();
			if (c.lo != null) lo = c.lo; if (c.hi != null) hi = c.hi; if (c.unit != null) unit = c.unit;
			if (c.label != null) { lab.textContent = c.label; r.setAttribute("aria-label", c.label); n.setAttribute("aria-label", c.label + ": type a number"); p.setAttribute("aria-label", c.label + ": quick sizes"); }
			u.textContent = unit; n.title = "Type any size from " + Z.fmt(lo) + " to " + Z.fmt(hi) + " (↑ ↓ change it, Shift = bigger steps)";
			if (c.presets) { pre = c.presets; p.innerHTML = ""; pre.forEach(function (x) { var b = mk("button", "", x[0]); b.type = "button"; b.setAttribute("data-v", x[1]); b.title = Z.fmt(x[1]) + " " + unit; b.setAttribute("aria-label", (String(x[0]) === Z.fmt(x[1]) ? "" : x[0] + ", ") + Z.fmt(x[1]) + " " + unit); p.appendChild(b); }); }
			api.set(c.value != null ? c.value : val); return api;
		};
		return api.setup({ lo: o.lo, hi: o.hi, unit: o.unit, label: o.label || "Size", presets: o.presets || [], value: o.value });
	};

	/* the size as it will look on the picture, over the middle of the stage, gone after a moment */
	Z.ghost = function (stage, px, o) {
		if (!stage) return; css(); o = o || {};
		var g = stage.querySelector(":scope > .mz-ghost"); if (!g) { g = mk("div", "mz-ghost"); g.setAttribute("aria-hidden", "true"); g.appendChild(mk("i")); g.appendChild(mk("b")); stage.appendChild(g); stage.addEventListener("pointerdown", function () { Z.hideGhost(stage); }, true); }
		var i = g.firstChild, c = o.color || "#2563eb", k = o.kind || "dot", s = i.style; i.textContent = ""; s.cssText = "";
		if (k === "text") { i.textContent = "Aa"; s.font = "700 " + Math.max(1, px) + "px system-ui,-apple-system,'Segoe UI',Arial,sans-serif"; s.setProperty("color", c, "important"); s.textShadow = "0 0 2px #fff,0 0 2px #fff,0 0 3px rgba(0,0,0,.6)"; }
		else {
			s.width = s.height = Math.max(0.5, px) + "px"; s.borderRadius = k === "blocks" ? "0" : "50%"; s.boxShadow = "0 0 0 1px #fff,0 0 0 2px rgba(0,0,0,.65)";
			if (k === "dot") { s.background = c; s.opacity = String(o.alpha || 0.85); } else s.background = "rgba(128,140,155,.35)";
		}
		g.lastChild.textContent = o.label || ""; g.lastChild.hidden = !o.label; g.classList.add("is-on"); clearTimeout(g._t); g._t = setTimeout(function () { g.classList.remove("is-on"); }, o.ms || 900);
	};
	Z.hideGhost = function (stage) { var g = stage && stage.querySelector(":scope > .mz-ghost"); if (g) { clearTimeout(g._t); g.classList.remove("is-on"); } };

	if (typeof module !== "undefined" && module.exports) module.exports = Z;
	if (G && !G.MESSize) G.MESSize = Z;
})(typeof window !== "undefined" ? window : null);
