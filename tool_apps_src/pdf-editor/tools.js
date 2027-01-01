/* MES PDF Editor: tools, option bar, pointer handling, text editing, page list. Uses PD (core.js). */
(function () {
	"use strict";
	var PD = window.PD, M = PD.M, $ = PD.$, P = PD.S.prefs;
	var def = { text: { font: "sans", size: 14, bold: false, italic: false, color: "#111111", align: "left", bg: "" }, draw: { color: "#1a56db", width: 2 }, hl: { color: "#ffeb3b", mode: "box" }, shape: { kind: "rect", stroke: "#e53935", sw: 2, fill: "" }, cover: { mode: "paper" }, stamp: { kind: "check", color: "#1b8a3a", size: 24, fmt: "us" }, note: { color: "#ffd54f" }, field: { mode: "mine", kind: "sig", who: "", req: true, fmt: "us" }, when: { what: "date", fmt: "long", c24: false } };
	Object.keys(def).forEach(function (k) { P[k] = Object.assign({}, def[k], P[k] || {}); });
	var COLORS = ["#111111", "#e53935", "#1a56db", "#1b8a3a", "#f59e0b", "#8e24aa"], HL = ["#ffeb3b", "#76ff03", "#ff80ab", "#40c4ff", "#ffab40"];
	var TOOLS = [
		{ id: "select", name: "Select", icon: "↖", key: "v", hint: "Click an item to select it. Drag to move, drag a corner to resize, press Delete to remove. Drag over the page's own text (or double-click a word) to copy or highlight it." },
		{ id: "text", name: "Text", icon: "T", key: "t", hint: "Click the page where the text should start, then type." },
		{ id: "edittext", name: "Edit text", icon: "✎", key: "e", hint: "Click existing text to change its paragraph." },
		{ id: "draw", name: "Draw", icon: "✏", key: "p", hint: "Draw freehand with a mouse, finger or pen." },
		{ id: "highlight", name: "Highlight", icon: "▨", key: "h", hint: "Drag over the text to highlight." },
		{ id: "shapes", name: "Shapes", icon: "▭", key: "s", hint: "Drag to draw. Hold Shift for a square, circle or straight angle." },
		{ id: "cover", name: "Cover", icon: "▮", key: "w", hint: "Drag a box over what you want to hide. Use Black to redact." },
		{ id: "sign", name: "Sign", icon: "✍", key: "g", hint: "Pick your signature and click where it goes, or choose \"Boxes for others\" to place signature, initials, name and date boxes for someone else to fill." },
		{ id: "stamp", name: "Stamps", icon: "✔", key: "k", hint: "Click to place a check mark, cross, dot or today's date." },
		{ id: "form", name: "Fill form", icon: "\u2611", key: "r", hint: "Type into the fields of a fillable PDF form. Use the Text tool for forms with no fields." },
		{ id: "note", name: "Comment", icon: "≡", key: "n", hint: "Click to add a comment note." },
		{ id: "image", name: "Image", icon: "▣", key: "i", hint: "Choose a picture, then click where it goes." }
	];
	var byId = {}; TOOLS.forEach(function (t) { byId[t.id] = t; }); PD.TOOLS = TOOLS;
	function savePrefs() { PD.saveS(); }

	/* ---------- the tool column ---------- */
	function buildTools() {
		$("pd-tools").innerHTML = TOOLS.map(function (t) { return '<button type="button" class="pd-tool" data-t="' + t.id + '" aria-pressed="false" title="' + t.name + " (" + t.key.toUpperCase() + ")" + '"><span class="pd-ti">' + t.icon + "</span><span>" + t.name + "</span></button>"; }).join("");
		$("pd-tools").addEventListener("click", function (e) { var b = e.target.closest(".pd-tool"); if (b) PD.setTool(b.dataset.t); });
	}
	PD.setTool = function (id) {
		if (!byId[id]) return; endEdit(); PD.tool = id; PD.armed = null; [].forEach.call($("pd-tools").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.t === id)); });
		if (id !== "select" && PD.sel) { var p = PD.page(PD.sel.page); PD.sel = null; if (p) PD.repaint(p); }
		if (id === "edittext") preloadLines(); if (PD.formRefresh) PD.formRefresh(); PD.hint(byId[id].hint); $("pd-split").style.cursor = id === "select" ? "default" : id === "text" || id === "edittext" ? "text" : "crosshair"; buildOpts();
	};

	/* ---------- option bar: bound either to the tool's preferences or to the selected annotation ---------- */
	function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
	function swatches(label, colors, get, set, any) {
		var w = el('<label>' + label + ' <span class="pd-sw"></span></label>'), box = w.querySelector(".pd-sw");
		function draw() { box.innerHTML = ""; colors.forEach(function (c) { var b = el('<button type="button" aria-label="' + c + '" aria-pressed="' + (get() === c) + '" style="background:' + c + '"></button>'); b.onclick = function () { set(c, true); draw(); }; box.appendChild(b); });
			if (any) { var inp = el('<input type="color" value="' + (/^#[0-9a-f]{6}$/i.test(get()) ? get() : "#000000") + '" aria-label="Any colour">'); inp.addEventListener("input", function () { set(inp.value, false); }); inp.addEventListener("change", function () { set(inp.value, true); draw(); }); box.appendChild(inp); } }
		draw(); return w;
	}
	function range(label, min, max, step, get, set, unit) {
		var w = el('<label>' + label + ' <input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + get() + '"><span class="pd-dim">' + get() + (unit || "") + "</span></label>"), inp = w.querySelector("input"), out = w.querySelector("span");
		inp.addEventListener("input", function () { out.textContent = inp.value + (unit || ""); set(+inp.value, false); }); inp.addEventListener("change", function () { set(+inp.value, true); }); return w;
	}
	function select(label, opts, get, set) {
		var w = el("<label>" + label + " <select>" + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(get()) === String(o[0]) ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>"); w.querySelector("select").addEventListener("change", function () { set(this.value, true); }); return w;
	}
	function seg(label, opts, get, set) {
		var w = el((label ? "<label>" + label + " " : "<span>") + '<span class="pd-seg"></span>' + (label ? "</label>" : "</span>")), box = w.querySelector(".pd-seg");
		function draw() { box.innerHTML = ""; opts.forEach(function (o) { var b = el('<button type="button" aria-pressed="' + (String(get()) === String(o[0])) + '" title="' + (o[2] || "") + '">' + o[1] + "</button>"); b.onclick = function () { set(o[0], true); draw(); }; box.appendChild(b); }); } draw(); return w;
	}
	function toggle(label, get, set) { var w = el('<button type="button" class="pd-ib pd-ib--txt" aria-pressed="' + !!get() + '">' + label + "</button>"); w.onclick = function () { var v = !(w.getAttribute("aria-pressed") === "true"); w.setAttribute("aria-pressed", String(v)); set(v, true); }; return w; }
	function button(label, fn, primary) { var b = el('<button type="button" class="pd-btn' + (primary ? " pd-btn--primary" : "") + '">' + label + "</button>"); b.onclick = fn; return b; }
	// writes a value either to the selected annotation (live repaint + commit on change) or to the tool's prefs
	function binder(target, key, annot, afterSet) {
		return function (v, fin) { target[key] = v; if (annot) { var p = PD.page(PD.sel.page); if (annot.t === "text") PD.layoutText(annot); if (afterSet) afterSet(annot); PD.repaint(p); if (editing && editing.a === annot) { placeTa(editing.p, annot); if (editing.isNew && PD.tool === "text" && key in P.text) { P.text[key] = v; savePrefs(); } } if (fin) PD.commit(); } else savePrefs(); };
	}
	function textControls(t, annot) {
		var b = function (k) { return binder(t, k, annot); }, out = [];
		out.push(select("Font", [["sans", "Sans"], ["serif", "Serif"], ["mono", "Mono"]], function () { return t.font; }, b("font")));
		out.push(el('<label>Size <input type="number" min="4" max="200" step="1" value="' + t.size + '" style="width:4.2em"></label>')); out[out.length - 1].querySelector("input").addEventListener("input", function () { var v = Math.max(4, Math.min(200, +this.value || 12)); b("size")(v, false); }); out[out.length - 1].querySelector("input").addEventListener("change", function () { b("size")(Math.max(4, Math.min(200, +this.value || 12)), true); });
		out.push(toggle("<b>B</b>", function () { return t.bold; }, b("bold"))); out.push(toggle("<i>I</i>", function () { return t.italic; }, b("italic")));
		out.push(seg("", [["left", "≡L"], ["center", "≡C"], ["right", "≡R"]], function () { return t.align; }, b("align")));
		out.push(swatches("Colour", COLORS, function () { return t.color; }, b("color"), true));
		out.push(select("Background", [["", "None"], ["#ffffff", "White"], ["#fff59d", "Yellow"]], function () { return t.bg || ""; }, function (v, f) { b("bg")(v || null, f); }));
		return out;
	}
	// boxes for other people to sign / fill (become real PDF form fields on download)
	function fieldControls(f, annot) {
		var out = [], b = function (k) { return binder(f, k, annot); };
		out.push(seg("", M.FIELD_KINDS.map(function (k) { return [k[0], k[1]]; }), function () { return f.kind; }, function (v, fin) { f.kind = v; if (annot) { var d = M.fieldSize(v); if (annot.h < d[1] * 0.6 || annot.h > d[1] * 1.8) { var top = annot.y + annot.h; annot.w = d[0]; annot.h = d[1]; annot.y = top - d[1]; } } b("kind")(v, fin); buildOpts(); }));
		var w = el('<label>Signer <input type="text" maxlength="30" placeholder="e.g. Tenant" style="width:8em" value="' + M.esc(f.who || "") + '"></label>'), inp = w.querySelector("input");
		inp.addEventListener("input", function () { b("who")(inp.value.slice(0, 30), false); }); inp.addEventListener("change", function () { b("who")(inp.value.slice(0, 30), true); }); out.push(w);
		if (f.kind === "date") out.push(select("Format", M.DATE_FMTS.map(function (d) { return [d[0], d[1]]; }), function () { return f.fmt || "us"; }, b("fmt")));
		out.push(toggle("Required", function () { return f.req !== false; }, function (v) { b("req")(v, true); }));
		return out;
	}
	function fieldDown(c) {
		c.e.preventDefault(); var f = P.field, d = M.fieldSize(f.kind), W = Math.min(d[0], c.p.W * 0.9), a = { t: "field", kind: f.kind, who: f.who || "", req: f.req !== false, fmt: f.fmt || "us", x: c.x - W / 2, y: c.y - d[1] / 2, w: W, h: d[1] };
		a.x = Math.max(c.p.x0, Math.min(c.p.x0 + c.p.W - W, a.x)); a.y = Math.max(c.p.y0, Math.min(c.p.y0 + c.p.H - d[1] - 10, a.y)); PD.addAnnot(c.p, a, true); PD.commit();
		PD.toast(M.fieldLabel(a) + " box added. Click again for another, or use Select to move or resize it.", 3000);
	}
	// on a phone the options row only shows when it has options, so selecting something would push the pages down under the finger: scroll by the same amount
	function buildOpts() { var vs = PD.panes.map(function (v) { return [v.el, v.el.getBoundingClientRect().top]; }); buildOpts0(); if (!PD.doc) return; vs.forEach(function (v) { var d = v[0].getBoundingClientRect().top - v[1]; if (d) v[0].scrollTop += d; }); if (editing) replace(); }
	function buildOpts0() {
		var o = $("pd-opts"); o.innerHTML = ""; var add = function (x) { if (Array.isArray(x)) x.forEach(add); else if (x) o.appendChild(x); };
		var a = PD.tool === "select" || (editing && editing.kind === "text") ? PD.selAnnot() : null, t = PD.tool;
		if (a) {
			add(el('<span class="pd-note">Selected: ' + ({ text: "text", pen: "drawing", rect: "box", ellipse: "ellipse", line: "line", arrow: "arrow", img: "picture", stamp: "stamp", note: "comment", field: "box for others" }[a.t] || a.t) + "</span>"));
			if (a.t === "text") { add(textControls(a, a)); add(whenControls()); if (!editing) add(button("✎ Edit text", function () { editText(PD.page(PD.sel.page), a); }, true)); }
			else if (a.t === "pen") { add(swatches("Colour", a.alpha ? HL : COLORS, function () { return a.color; }, binder(a, "color", a), !a.alpha)); add(range("Width", 1, a.alpha ? 40 : 14, 1, function () { return a.width; }, binder(a, "width", a), " pt")); }
			else if (a.t === "rect" || a.t === "ellipse") { add(swatches("Line", COLORS, function () { return a.stroke || "#e53935"; }, binder(a, "stroke", a), true)); add(range("Width", 0, 12, 1, function () { return a.sw || 0; }, binder(a, "sw", a), " pt")); add(swatches("Fill", ["#ffffff", "#000000", "#ffeb3b"], function () { return a.fill || ""; }, binder(a, "fill", a), true)); add(button("No fill", function () { binder(a, "fill", a)(null, true); buildOpts(); })); }
			else if (a.t === "line" || a.t === "arrow") { add(swatches("Colour", COLORS, function () { return a.color; }, binder(a, "color", a), true)); add(range("Width", 1, 12, 1, function () { return a.sw; }, binder(a, "sw", a), " pt")); }
			else if (a.t === "stamp") { add(swatches("Colour", COLORS, function () { return a.color; }, binder(a, "color", a), true)); }
			else if (a.t === "note") { add(button("Edit comment", function () { editNote(PD.page(PD.sel.page), a); })); }
			else if (a.t === "field") { add(fieldControls(a, a)); }
			if (editing) return; add(button("Duplicate", function () { duplicateSel(); })); add(button("Copy", function () { PD.copySel(); })); add(button("To front", function () { PD.orderSel(true); })); add(button("Delete", function () { PD.removeSel(); })); return;
		}
		if (t === "select") { add(el('<span class="pd-note">' + (PD.touchUI ? "Tap an item to select it, drag it (or its round handle) to move it, tap a selected text to type in it." : "Click an item to select it. Its options appear here.") + '</span>')); return; }
		if (t === "text") { add(textControls(P.text, null)); add(whenControls()); if (PD.armed && PD.armed.kind === "when") add(el('<span class="pd-note pd-warn">Click on the page where the date should go.</span>')); }
		else if (t === "form") add(el('<span class="pd-note">Click a highlighted field and type. Check boxes and drop-downs work too. What you fill in is saved into the PDF when you download it.</span>'));
		else if (t === "edittext") add(el('<span class="pd-note">Click existing text. Its paragraph is covered with a patch in the paper colour and an editable box in the same colour and spacing takes its place, wrapping inside its column.</span>'));
		else if (t === "draw") { add(swatches("Colour", COLORS, function () { return P.draw.color; }, binder(P.draw, "color"), true)); add(range("Width", 1, 14, 1, function () { return P.draw.width; }, binder(P.draw, "width"), " pt")); }
		else if (t === "highlight") { add(seg("", [["box", "Box"], ["free", "Freehand"]], function () { return P.hl.mode; }, binder(P.hl, "mode"))); add(swatches("Colour", HL, function () { return P.hl.color; }, binder(P.hl, "color"), true)); }
		else if (t === "shapes") { add(seg("", [["rect", "Rectangle"], ["ellipse", "Ellipse"], ["line", "Line"], ["arrow", "Arrow"]], function () { return P.shape.kind; }, binder(P.shape, "kind"))); add(swatches("Line", COLORS, function () { return P.shape.stroke; }, binder(P.shape, "stroke"), true)); add(range("Width", 1, 12, 1, function () { return P.shape.sw; }, binder(P.shape, "sw"), " pt")); add(select("Fill", [["", "None"], ["#ffffff", "White"], ["#ffeb3b", "Yellow"], ["#000000", "Black"]], function () { return P.shape.fill || ""; }, function (v, f) { binder(P.shape, "fill")(v || "", f); })); }
		else if (t === "cover") { add(seg("", [["paper", "Match paper"], ["white", "White"], ["black", "Black (redact)"]], function () { return P.cover.mode; }, binder(P.cover, "mode"))); add(el('<span class="pd-note">A cover hides what is under it on screen. To remove the hidden text for good, turn on <b>Flatten pages</b> when you download.</span>')); }
		else if (t === "sign") { add(seg("", [["mine", "✍ My signature"], ["others", "▭ Boxes for others"]], function () { return P.field.mode; }, function (v) { P.field.mode = v; savePrefs(); PD.armed = null; buildOpts(); }));
			if (P.field.mode === "others") { add(fieldControls(P.field, null)); add(el('<span class="pd-note">Click the page to place the box. In the downloaded PDF it is a real fillable field: signers can sign it in Acrobat, Preview or here with Fill form.</span>')); }
			else { PD.signOptions(o, add, button); add(whenControls()); if (PD.armed && PD.armed.kind === "when") add(el('<span class="pd-note pd-warn">Click on the page where the date should go.</span>')); } }
		else if (t === "stamp") { add(seg("", [["check", "✔ Check"], ["cross", "✘ Cross"], ["dot", "● Dot"], ["date", "Date"]], function () { return P.stamp.kind; }, binder(P.stamp, "kind"))); add(swatches("Colour", COLORS, function () { return P.stamp.color; }, binder(P.stamp, "color"), true)); add(range("Size", 10, 80, 2, function () { return P.stamp.size; }, binder(P.stamp, "size"), " pt")); add(select("Date format", M.WHEN_FMTS.map(function (f) { return [f, dateText(f)]; }), function () { return P.stamp.fmt; }, binder(P.stamp, "fmt"))); }
		else if (t === "note") { add(swatches("Colour", ["#ffd54f", "#a5d6a7", "#90caf9", "#f48fb1"], function () { return P.note.color; }, binder(P.note, "color"), false)); add(el('<span class="pd-note">Comments are saved as real PDF comment notes, readable in other PDF viewers.</span>')); }
		else if (t === "image") { add(button("Choose a picture...", function () { $("pd-imgfile").click(); }, true)); add(PD.armed && PD.armed.kind === "img" ? el('<span class="pd-note">Now click where it should go.</span>') : null); }
	}
	PD.buildOpts = buildOpts; PD.on("sel", buildOpts);

	/* ---------- pointer interaction ---------- */
	var drag = null;
	function ctxOf(e) {
		var pe = e.target.closest && e.target.closest(".pd-page"); if (!pe) return null; var p = PD.page(pe.dataset.id); if (!p) return null; var vp = PD.vp(p), r = pe.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, pt = vp.toPdf(px, py);
		return { p: p, vp: vp, px: px, py: py, x: pt[0], y: pt[1], e: e, tol: (PD.touchUI ? 12 : 5) / PD.zoom, pe: pe };
	}
	function toPdfFrom(c, e) { var r = c.pe.getBoundingClientRect(), pt = c.vp.toPdf(e.clientX - r.left, e.clientY - r.top); return pt; }
	function setCur(p) { var i = PD.doc.pages.indexOf(p); if (i >= 0 && i !== PD.cur) { PD.cur = i; PD.curMoved(); } }
	/* Touch (2026-12-02): the page scrolls with a finger (.pd-o has touch-action pan-x pan-y, and in Select the text layer is on top), so
	   a drag that must not scroll (move, resize, draw, shapes) cancels the touch's scrolling in touchstart (blockTouch), and tap tools
	   (Text, Edit text, Comment, Stamps, Image, Sign) act when the finger lifts without having moved, so swiping still scrolls. */
	var tap = null, blockTouch = false, eatTouchEnd = false, TAP_TOOLS = { text: 1, edittext: 1, note: 1, stamp: 1, image: 1, sign: 1 };
	PD.touchUI = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	function runTap(tl, c) { if (tl === "text") return textDown(c); if (tl === "edittext") return editTextDown(c); if (tl === "note") return noteDown(c); if (tl === "stamp") return stampDown(c); if (tl === "image") return imageDown(c); if (tl === "sign") return signDown(c); }
	function onDown(e) {
		if (!PD.doc || drag || e.button > 0 || (e.pointerType === "mouse" && e.button !== 0)) return; var fing = e.pointerType !== "mouse";
		if (fing !== PD.touchUI) { PD.touchUI = fing; if (PD.sel && PD.page(PD.sel.page)) PD.repaint(PD.page(PD.sel.page)); }
		blockTouch = false; tap = null; var c = ctxOf(e); if (!c) { if (!$("pd-textedit").hidden) { endEdit(); return; } if (PD.tool === "select" && PD.sel && e.target.matches(".pd-view, .pd-pages")) PD.select(null, null); return; }
		var ended = false; if (!$("pd-textedit").hidden) { endEdit(); ended = true; }
		setCur(c.p); var tl = PD.tool;
		if (tl === "select") return selectDown(c);
		if (TAP_TOOLS[tl]) { if (fing) { if (!ended) tap = { c: c, id: e.pointerId, x: e.clientX, y: e.clientY, tl: tl }; return; } return runTap(tl, c); }
		if (tl === "draw" || (tl === "highlight" && P.hl.mode === "free")) { var hl = tl === "highlight"; drag = { kind: "pen", c: c, live: { t: "pen", pts: [[c.x, c.y]], color: hl ? P.hl.color : P.draw.color, width: hl ? 14 : P.draw.width, alpha: hl ? 0.38 : undefined } }; c.p._live = drag.live; PD.repaint(c.p); }
		else if (tl === "highlight" || tl === "cover" || tl === "shapes") { drag = { kind: "shape", c: c, x0: c.x, y0: c.y, live: null }; }
		else return;
		blockTouch = true; try { c.pe.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault();
	}
	function shapeFrom(d, x, y, shift) {
		var tl = PD.tool, x0 = d.x0, y0 = d.y0;
		if (tl === "shapes" && (P.shape.kind === "line" || P.shape.kind === "arrow")) { if (shift) { var ang = Math.round(Math.atan2(y - y0, x - x0) / (Math.PI / 4)) * Math.PI / 4, L = Math.hypot(x - x0, y - y0); x = x0 + Math.cos(ang) * L; y = y0 + Math.sin(ang) * L; } return { t: P.shape.kind, x1: x0, y1: y0, x2: x, y2: y, color: P.shape.stroke, sw: P.shape.sw }; }
		if (shift && tl === "shapes") { var s = Math.max(Math.abs(x - x0), Math.abs(y - y0)); x = x0 + (x >= x0 ? s : -s); y = y0 + (y >= y0 ? s : -s); }
		var a = { x: Math.min(x0, x), y: Math.min(y0, y), w: Math.abs(x - x0), h: Math.abs(y - y0) };
		if (tl === "highlight") return Object.assign({ t: "rect", fill: P.hl.color, stroke: null, sw: 0, alpha: 0.38 }, a);
		if (tl === "cover") return Object.assign({ t: "rect", fill: P.cover.mode === "black" ? "#000000" : P.cover.mode === "white" ? "#ffffff" : (d.paper || "#ffffff"), stroke: null, sw: 0 }, a);
		return Object.assign({ t: P.shape.kind, stroke: P.shape.stroke, sw: P.shape.sw, fill: P.shape.fill || null }, a);
	}
	function onMove(e) {
		if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
		if (!drag) return; var c = drag.c, pt = toPdfFrom(c, e);
		if (drag.kind === "pen") { var l = drag.live, last = l.pts[l.pts.length - 1]; if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.6 / PD.zoom) { l.pts.push(pt); PD.repaint(c.p); } }
		else if (drag.kind === "shape") { if (drag.paper == null && PD.tool === "cover") drag.paper = PD.sampleColor(c.p, Math.min(drag.x0, pt[0]), Math.min(drag.y0, pt[1]), Math.abs(pt[0] - drag.x0), Math.abs(pt[1] - drag.y0)); drag.live = shapeFrom(drag, pt[0], pt[1], e.shiftKey); if (drag.paper && P.cover.mode === "paper" && PD.tool === "cover") { drag.live.fill = PD.sampleColor(c.p, drag.live.x, drag.live.y, drag.live.w, drag.live.h); drag.live.pg = 1; } c.p._live = drag.live; PD.repaint(c.p); }
		else if (drag.kind === "move") { var dx = pt[0] - drag.last[0], dy = pt[1] - drag.last[1]; if (!drag.moved && Math.hypot(dx, dy) < 1.5 / PD.zoom) return; drag.moved = true; drag.last = pt; M.move(drag.a, dx, dy); keepOn(c.p, drag.a); PD.repaint(c.p); }
		else if (drag.kind === "resize") { resizeTo(drag, pt, e.shiftKey); PD.repaint(c.p); drag.moved = true; }
		e.preventDefault();
	}
	function onUp(e) {
		if (tap && e.pointerId === tap.id) { var tp = tap; tap = null; eatTouchEnd = true; runTap(tp.tl, tp.c); return; }
		if (!drag) return; var d = drag; drag = null; var c = d.c, p = c.p;
		if (d.kind === "pen") { p._live = null; var pts = M.smooth(M.simplify(d.live.pts, 0.25), 1); if (d.live.pts.length > 1 || true) { d.live.pts = d.live.pts.length < 3 ? d.live.pts : pts; PD.addAnnot(p, d.live, true); PD.commit(); } }
		else if (d.kind === "shape") { p._live = null; var a = d.live; if (a && ((a.w != null && a.w > 3 && a.h > 3) || (a.x2 != null && Math.hypot(a.x2 - a.x1, a.y2 - a.y1) > 4))) { PD.addAnnot(p, a, PD.tool !== "shapes"); if (PD.tool === "shapes") { PD.setTool("select"); PD.select(p, a); } PD.commit(); } else PD.repaint(p); }
		else if (d.moved) { PD.commit(); PD.repaint(p); buildOpts(); }
		else if (d.kind === "move" && d.wasSel && PD.tool === "select") { if (d.a.t === "text") { eatTouchEnd = true; editText(p, d.a); } else if (d.a.t === "note") { eatTouchEnd = true; editNote(p, d.a); } }
	}
	document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", onUp); document.addEventListener("pointercancel", function () { tap = null; if (drag) { var p = drag.c.p; p._live = null; drag = null; PD.repaint(p); } });
	function bindPointer() { var v = $("pd-split"); v.addEventListener("pointerdown", onDown);
		v.addEventListener("touchstart", function (e) { if (blockTouch) e.preventDefault(); }, { passive: false });
		v.addEventListener("touchmove", function (e) { if (drag) e.preventDefault(); }, { passive: false });
		v.addEventListener("touchend", function (e) { blockTouch = false; if (eatTouchEnd) { eatTouchEnd = false; e.preventDefault(); } }, { passive: false }); v.addEventListener("dblclick", function (e) { if (PD.tool !== "select") return; var c = ctxOf(e); if (!c) return; var a = M.pick(c.p.annots, c.x, c.y, c.tol); if (a && a.t === "text") { PD.select(c.p, a); editText(c.p, a); } else if (a && a.t === "note") { PD.select(c.p, a); editNote(c.p, a); } }); }

	// a dragged item can go past the page edge but never right off it (it could not be found again)
	function keepOn(p, a) { var b = M.bbox(a), m = Math.min(20, b.w / 2, b.h / 2 + 4), dx = 0, dy = 0; if (b.x + b.w < p.x0 + m) dx = p.x0 + m - b.x - b.w; else if (b.x > p.x0 + p.W - m) dx = p.x0 + p.W - m - b.x; if (b.y + b.h < p.y0 + m) dy = p.y0 + m - b.y - b.h; else if (b.y > p.y0 + p.H - m) dy = p.y0 + p.H - m - b.y; if (dx || dy) M.move(a, dx, dy); }
	/* ----- select / move / resize ----- */
	function selectDown(c) {
		var sel = PD.sel && PD.sel.page === c.p.id ? PD.selAnnot() : null;
		if (sel) { var hs = PD.handles(c.p, sel, c.vp), hr = PD.touchUI ? (hs && hs.se && M.hit(sel, c.x, c.y, 0.01) ? Math.min(10, 0.25 * Math.min(Math.abs(hs.se[0] - hs.nw[0]) || 99, Math.abs(hs.se[1] - hs.nw[1]) || 99)) : 24) : 11; /* a finger inside a small box moves it; the big handle zone is only outside the box */ if (hs) { var hit = null, hd = 1e9; Object.keys(hs).forEach(function (n) { var dd = Math.hypot(hs[n][0] - c.px, hs[n][1] - c.py); if (dd <= hr && dd < hd) { hd = dd; hit = n; } }); if (hit) { drag = { kind: "resize", c: c, a: sel, corner: hit, top: sel.y + (sel.h || 0) }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); return; } }
			var g = PD.gripPos(c.p, sel, c.vp); if (g && Math.hypot(g[0] - c.px, g[1] - c.py) <= 26) { drag = { kind: "move", c: c, a: sel, last: [c.x, c.y], moved: false }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); return; } }
		var a = M.pick(c.p.annots, c.x, c.y, c.tol);
		if (a) { var was = a === sel; PD.select(c.p, a); drag = { kind: "move", c: c, a: a, last: [c.x, c.y], moved: false, wasSel: was }; blockTouch = true; c.pe.setPointerCapture(c.e.pointerId); c.e.preventDefault(); }
		else PD.select(null, null);
	}
	function resizeTo(d, pt, shift) {
		var a = d.a;
		if (a.t === "line" || a.t === "arrow") { if (d.corner === "p1") { a.x1 = pt[0]; a.y1 = pt[1]; } else { a.x2 = pt[0]; a.y2 = pt[1]; } return; }
		if (a.t === "text") { var top = d.top, tmp = { x: a.x, y: a.y, w: a.w, h: a.h }; M.resizeBox(tmp, d.corner, pt[0], pt[1], false); a.x = tmp.x; a.w = Math.max(30, tmp.w); a.y = top - a.h; PD.layoutText(a); return; }
		M.resizeBox(a, d.corner, pt[0], pt[1], a.t === "img" || a.t === "stamp" || !!shift);
	}

	/* ----- text ----- */
	PD.makeText = function (p, x, top, props, text) {
		var a = Object.assign({ t: "text", x: x, w: 220, text: text || "", size: 14, font: "sans", bold: false, italic: false, color: "#111111", align: "left", bg: null }, props); a.h = M.textHeight(1, a.size, a.lh); a.y = top - a.h; var vb = p.W; if (a.x + a.w > p.x0 + p.W) a.x = Math.max(p.x0 + 4, p.x0 + p.W - a.w - 4); PD.layoutText(a); return a;
	};
	function textDown(c) { if (PD.armed && PD.armed.kind === "when") return whenDown(c); var hit = M.pick(c.p.annots, c.x, c.y, c.tol); if (hit && hit.t === "text") { c.e.preventDefault(); return editText(c.p, hit); } var t = P.text, a = PD.makeText(c.p, c.x, c.y, { size: t.size, font: t.font, bold: t.bold, italic: t.italic, color: t.color, align: t.align, bg: t.bg || null }); PD.addAnnot(c.p, a); c.e.preventDefault(); editText(c.p, a, true); }
	var editing = null, ta = null, tebar = null, tew = null;
	/* the box you type in sits over the text. Below 16px it is drawn at 16px and scaled down (iOS zooms the page when a smaller field gets focus). */
	function placeTa(p, a) {
		var pe = PD.pageEl(p); if (!pe) return; var r = pe.getBoundingClientRect(), vp = PD.vp(p), o = vp.toView(a.x, a.y + a.h), s = PD.zoom, fs = a.size * s, f = fs < 16 ? 16 / fs : 1;
		ta.style.left = (r.left + o[0]) + "px"; ta.style.top = (r.top + o[1]) + "px"; ta.style.width = (a.w * s * f) + "px"; ta.style.height = (a.h * s * f) + "px";
		ta.style.transformOrigin = "0 0"; ta.style.transform = "rotate(" + vp.rot + "deg)" + (f > 1 ? " scale(" + (1 / f) + ")" : ""); ta.style.font = PD.cssFont(a, fs * f); ta.style.lineHeight = ((a.lh || M.LINE_H) * fs * f) + "px"; ta.style.padding = (M.PAD * s * f) + "px"; ta.style.borderWidth = Math.max(1, Math.round(2 * f)) + "px"; ta.style.color = PD.showCol(a, a.color); ta.style.textAlign = a.align || "left"; ta.style.boxSizing = "border-box"; ta.style.background = PD.showCol(a, a.bg || a.pgBg) || "rgba(255,255,255,0.96)";
		placeBar();
	}
	// the little bar under the box: drag ✥ to move the text, ↔ on the right edge for the width, Done, delete
	function buildBar() {
		if (tebar) return; var host = ta.parentNode;
		tebar = el('<div class="pd-tebar" hidden><button type="button" class="pd-tegrip" data-a="move" title="Drag to move the text" aria-label="Drag to move the text">✥ Move</button><button type="button" data-a="done" title="Done (Ctrl+Enter)">✓ Done</button><button type="button" data-a="del" title="Delete this text" aria-label="Delete this text">🗑</button></div>');
		tew = el('<div class="pd-tewidth" hidden title="Drag to make the text box wider or narrower" aria-hidden="true"></div>'); host.appendChild(tebar); host.appendChild(tew);
		tebar.addEventListener("pointerdown", function (e) { e.preventDefault(); var b = e.target.closest("button"); if (b && b.dataset.a === "move") dragFrom(e, b, "move"); });   // preventDefault keeps the keyboard up
		tebar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || !editing) return; if (b.dataset.a === "done") endEdit(); else if (b.dataset.a === "del") { ta.value = ""; endEdit(); } });
		tew.addEventListener("pointerdown", function (e) { e.preventDefault(); dragFrom(e, tew, "width"); });
	}
	function dragFrom(e, elx, kind) {
		if (!editing) return; var ed = editing, p = ed.p, a = ed.a, pe = PD.pageEl(p), vp = PD.vp(p), r0 = pe.getBoundingClientRect(), last = vp.toPdf(e.clientX - r0.left, e.clientY - r0.top), x0 = e.clientX, w0 = a.w, moved = false;
		try { elx.setPointerCapture(e.pointerId); } catch (x) {}
		function mv(ev) {
			if (editing !== ed) return up(); var r = pe.getBoundingClientRect();
			if (kind === "move") { var pt = vp.toPdf(ev.clientX - r.left, ev.clientY - r.top); M.move(a, pt[0] - last[0], pt[1] - last[1]); last = pt; keepOn(p, a); }
			else { a.w = Math.max(30, Math.min(p.x0 + p.W - a.x, w0 + (ev.clientX - x0) / PD.zoom)); PD.layoutText(a); }
			moved = true; placeTa(p, a); PD.repaint(p); ev.preventDefault();
		}
		function up() { elx.removeEventListener("pointermove", mv); elx.removeEventListener("pointerup", up); elx.removeEventListener("pointercancel", up); if (moved && editing === ed && !ed.isNew) ed.moved = true; }
		elx.addEventListener("pointermove", mv); elx.addEventListener("pointerup", up); elx.addEventListener("pointercancel", up);
	}
	function placeBar() {
		if (!tebar || !editing) return; var isText = editing.kind === "text"; tebar.hidden = false; tebar.classList.toggle("is-note", !isText);
		var r = ta.getBoundingClientRect(), vv = window.visualViewport, vt = vv ? vv.offsetTop : 0, vh = vv ? vv.offsetTop + vv.height : window.innerHeight, vw = window.innerWidth, bh = tebar.offsetHeight || 40, bw = tebar.offsetWidth || 200;
		var hb = isText ? Math.max(r.bottom, r.top + r.height / 2 + 22) : r.bottom, ht = isText ? Math.min(r.top, r.top + r.height / 2 - 22) : r.top, x = r.left, y;   // clear of the width handle
		if (hb + 6 + bh <= vh - 4) y = hb + 6; else if (ht - bh - 6 >= vt + 4) y = ht - bh - 6;
		else { y = r.top + r.height / 2 - bh / 2; x = r.right + (isText ? 28 : 8); if (x + bw > vw - 4) x = r.left - bw - 8; if (x < 4) x = vw - bw - 4; }   // phone sideways with the keyboard up: beside the box
		tebar.style.left = Math.max(4, Math.min(vw - bw - 4, x)) + "px"; tebar.style.top = Math.max(vt + 4, Math.min(vh - bh - 4, y)) + "px";
		var rot = PD.vp(editing.p).rot; tew.hidden = !isText || rot % 360 !== 0; if (!tew.hidden) { tew.style.left = (r.right - 9) + "px"; tew.style.top = (r.top + r.height / 2 - 22) + "px"; }
	}
	function hideBar() { if (tebar) tebar.hidden = true; if (tew) tew.hidden = true; }
	function replace() { if (!editing) return; if (editing.kind === "text") placeTa(editing.p, editing.a); else placeNote(editing.p, editing.a); }
	// keep the box where the text is when the page scrolls or the phone keyboard opens, and scroll it above the keyboard
	function keepVisible() {
		if (!editing) return; var v = PD.view(), vr = v.getBoundingClientRect(), r = ta.getBoundingClientRect(), vv = window.visualViewport, bottom = Math.min(vr.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight) - ((tebar && tebar.offsetHeight) || 40) - 12, top = Math.max(vr.top, vv ? vv.offsetTop : 0) + 8;
		if (r.bottom > bottom && r.top - (r.bottom - bottom) >= top) v.scrollTop += r.bottom - bottom; else if (r.top < top) v.scrollTop -= top - r.top; replace();
	}
	PD.on("scroll", function () { if (editing && PD.pane() === PD.active()) replace(); });
	window.addEventListener("scroll", function () { if (editing) replace(); }, { passive: true }); window.addEventListener("resize", function () { if (editing) setTimeout(keepVisible, 60); });
	if (window.visualViewport) { visualViewport.addEventListener("resize", function () { if (editing) setTimeout(keepVisible, 60); }); visualViewport.addEventListener("scroll", function () { if (editing) replace(); }); }
	function editText(p, a, isNew) {
		endEdit(); ta = $("pd-textedit"); buildBar(); editing = { p: p, a: a, isNew: !!isNew, before: a.text, kind: "text" }; ta.hidden = false; ta.value = a.text; p._hideSel = true; ta.className = "pd-textedit"; PD.sel = { page: p.id, id: a.id }; placeTa(p, a); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
		ta.oninput = function () { a.text = ta.value; PD.layoutText(a); placeTa(p, a); PD.repaint(p); };
		ta.onkeydown = function (e) { if (e.key === "Escape") { e.preventDefault(); endEdit(); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); endEdit(); } e.stopPropagation(); };
		PD.repaint(p); PD.emit("sel"); setTimeout(keepVisible, 350);
	}
	function placeNote(p, a) { var pe = PD.pageEl(p), r = pe.getBoundingClientRect(), vp = PD.vp(p), o = vp.toView(a.x + 22, a.y); ta.style.left = Math.max(4, Math.min(window.innerWidth - 250, r.left + o[0])) + "px"; ta.style.top = Math.max(4, r.top + o[1] - 60) + "px"; placeBar(); }
	function editNote(p, a) {
		endEdit(); ta = $("pd-textedit"); buildBar(); editing = { p: p, a: a, isNew: !a.text, before: a.text || "", kind: "note" }; ta.hidden = false; ta.value = a.text || ""; ta.className = "pd-textedit";
		ta.style.width = "240px"; ta.style.height = "90px"; ta.style.transform = "none"; ta.style.font = "16px/1.3 sans-serif"; ta.style.lineHeight = ""; ta.style.borderWidth = ""; ta.style.padding = "6px"; ta.style.color = "#333"; ta.style.background = "#fff8d6"; ta.style.textAlign = "left"; placeNote(p, a);
		ta.focus({ preventScroll: true }); ta.oninput = function () { a.text = ta.value; }; ta.onkeydown = function (e) { if (e.key === "Escape") { e.preventDefault(); endEdit(); } e.stopPropagation(); }; setTimeout(keepVisible, 350);
	}
	function endEdit() {
		if (!editing) { if (ta) ta.hidden = true; hideBar(); return; } var e = editing, p = e.p, a = e.a; editing = null; ta.hidden = true; hideBar(); ta.oninput = ta.onkeydown = null; p._hideSel = false;
		if (e.kind === "text") { a.text = ta.value; if (!a.text.trim()) { p.annots = p.annots.filter(function (x) { return x !== a; }); if (PD.sel && PD.sel.id === a.id) PD.sel = null; if (!e.isNew) PD.commit(); else if (e.cover) { PD.commit(); } } else { PD.layoutText(a); if (e.isNew || a.text !== e.before || e.moved) PD.commit(); } }
		else { a.text = ta.value; if (!a.text.trim() && e.isNew) { p.annots = p.annots.filter(function (x) { return x !== a; }); PD.sel = null; } else if (a.text !== e.before) PD.commit(); }
		if (PD.tool !== "select") PD.sel = null;
		PD.repaint(p); PD.emit("sel");
	}
	PD.endEdit = endEdit; PD.isEditing = function () { return !!editing; };
	function noteDown(c) { var a = { t: "note", x: c.x, y: c.y, text: "", color: P.note.color }; PD.addAnnot(c.p, a); c.e.preventDefault(); editNote(c.p, a); }
	/* ----- edit existing text ----- */
	// read every page's text when the tool is picked, so a tap can open the box at once (a phone only brings up the keyboard for a box opened right in the tap)
	function preloadLines() { if (!PD.doc) return; PD.doc.pages.forEach(function (p) { if (p.blank || p._lines || p._linesP || !p.proxy) return; p._linesP = p.proxy.getTextContent().then(function (tc) { p._lines = M.readLines(tc.items, tc.styles); }).catch(function () { p._lines = []; }); }); }
	async function editTextDown(c) {
		c.e.preventDefault(); var p = c.p; if (p.blank) return PD.toast("This page has no existing text. Use the Text tool.");
		if (!p._lines) { try { PD.hint("Reading the page's text..."); var tc = await p.proxy.getTextContent(); p._lines = M.readLines(tc.items, tc.styles); } catch (e) { p._lines = []; } PD.hint(byId.edittext.hint); }
		// a click on text added here (an edited paragraph that grew over the lines below) edits that text, not the page's line under it
		var mine = M.pick(p.annots, c.x, c.y, c.tol); if (mine && mine.t === "text") { PD.select(p, mine); return editText(p, mine); }
		var l = M.lineAt(p._lines, c.x, c.y, PD.touchUI ? c.tol : 0); if (!l) return PD.toast(p._lines.length ? "No text there. Click on a line of text." : "No selectable text on this page (a scan?). Use Cover and Text instead.", 3500);
		// the whole paragraph the line is in becomes one box, so a longer text re-wraps inside its column; a patch in the paper's colour
		// covers the old lines, the new text keeps the line's own colour and line spacing (pg: they stand in for the page, so the Dark pages
		// view shows them flipped like the page; the file keeps the real colours)
		var para = M.paraOf(p._lines, l), top0 = para.lines[0], key = top0.text + "@" + Math.round(top0.x) + "," + Math.round(top0.y);
		var already = p.annots.filter(function (x) { return x.coverOf === key || x.coverOf === l.text + "@" + Math.round(l.x) + "," + Math.round(l.y); })[0]; if (already) { var t0 = p.annots.filter(function (x) { return x.id === already.textId; })[0]; if (t0) { PD.select(p, t0); return editText(p, t0); } }   // (no text left: its patch is reused below)
		var pad = 1.5, bx = para.x0 - pad, by = para.bot, bw = para.x1 - para.x0 + pad * 2, bh = para.top - para.bot, fill = PD.sampleColor(p, bx, by, bw, bh), ink = PD.sampleInk(p, l.x, l.y - 0.2 * l.size, l.w, l.size * 1.05, fill) || "#000000";
		var right = Math.min(Math.max(M.colRight(p._lines, l), para.x1), p.x0 + p.W - 12), boxW = Math.max(para.x1 - para.x0 + M.PAD * 2 + 4, right - para.x0 + M.PAD * 2 + 2), lh = para.gap ? Math.max(1, Math.min(2.2, para.gap / l.size)) : null;
		var props = { size: Math.round(l.size * 10) / 10, font: l.family, color: ink, w: boxW }; if (lh) props.lh = Math.round(lh * 100) / 100;
		var cover = { id: M.newId("a"), t: "rect", x: bx, y: by, w: bw, h: bh, fill: fill, stroke: null, sw: 0, pg: 1 }, text = PD.makeText(p, para.x0 - M.PAD, top0.y + M.ASCENT * l.size + M.PAD, props, para.text);
		text.pg = 1; text.pgBg = fill;   // the patch goes first in the list (under everything added), so it never hides text typed earlier
		text.id = M.newId("a"); if (already) { cover = already; } else { cover.coverOf = key; p.annots.unshift(cover); } cover.textId = text.id; PD.addAnnot(p, text); editing = null; editText(p, text, true); editing.cover = true;
	}

	/* ----- stamps, images, signatures ----- */
	function dateText(fmt) { return M.whenText(M.whenNow(), "date", fmt); }

	/* ----- date and time: into the text being typed, at the end of the selected text, or placed with a click (Text and Sign tools) ----- */
	function whenControls() {
		return [button("📅 Today", function () { var W = P.when; putWhen(M.whenText(M.whenNow(), W.what === "time" ? "date" : W.what, W.fmt, W.c24), whereNow()); }), button("Date / time…", function () { whenDialog(whereNow()); })].map(function (b, i) {
			b.classList.add("pd-when"); b.title = i ? "Pick a date, a time and how it is written" : "Put in today's date (" + dateText(P.when.fmt) + ")";
			b.addEventListener("pointerdown", function (e) { e.preventDefault(); }); return b;   // the text box being typed in keeps its caret
		});
	}
	function whereNow() {
		if (editing && editing.kind === "text" && ta) return { p: editing.p, a: editing.a, v: ta.value, s: ta.selectionStart, e: ta.selectionEnd };
		var a = PD.tool === "select" ? PD.selAnnot() : null; if (a && a.t === "text") { var v = a.text || ""; return { p: PD.page(PD.sel.page), a: a, v: v && !/\s$/.test(v) ? v + " " : v, end: true }; }
		return null;
	}
	function putWhen(txt, at) {
		if (!at) { PD.armed = { kind: "when", text: txt }; buildOpts(); PD.toast("Click on the page where “" + txt + "” should go"); return; }
		var s = at.end ? at.v.length : at.s, v = at.v.slice(0, s) + txt + at.v.slice(at.end ? s : at.e), a = at.a, p = at.p;
		if (editing && editing.a === a) endEdit();
		var there = p.annots.indexOf(a) >= 0; a.text = v; if (!there) a.w = Math.max(a.w || 0, PD.measure(a, v) + M.PAD * 2 + 6);
		PD.layoutText(a); if (there) PD.repaint(p); else PD.addAnnot(p, a); PD.commit();
		if (at.end) { PD.select(p, a); return; }
		editText(p, a); ta.setSelectionRange(s + txt.length, s + txt.length);
	}
	function whenDialog(at) {
		var W = P.when, now = M.whenNow(), p2 = function (n) { return (n < 10 ? "0" : "") + n; };
		PD.dialog('<h3>Date and time</h3><div class="pd-row"><label>Date <input type="date" id="pd-w-d"></label><label>Time <input type="time" id="pd-w-t" data-native-time></label><button type="button" class="pd-btn" id="pd-w-now">Now</button></div>'
			+ '<div class="pd-row"><span class="pd-seg" id="pd-w-what"><button type="button" data-v="date">Date</button><button type="button" data-v="time">Time</button><button type="button" data-v="both">Date and time</button></span><label><input type="checkbox" id="pd-w-24"' + (W.c24 ? " checked" : "") + '> 24-hour clock</label></div>'
			+ '<div class="pd-whens" id="pd-w-f" role="listbox" aria-label="How it is written"></div>'
			+ '<div class="pd-end"><button type="button" class="pd-btn" id="pd-w-no">Cancel</button><button type="button" class="pd-btn pd-btn--primary" id="pd-w-ok">' + (at ? "Put it in the text" : "Place on the page") + "</button></div>");
		var D = $("pd-w-d"), T = $("pd-w-t");
		function setNow() { now = M.whenNow(); D.value = String(now.y).padStart(4, "0") + "-" + p2(now.m) + "-" + p2(now.d); T.value = p2(now.h) + ":" + p2(now.i); }
		function read() { var d = D.value.split("-").map(Number), t = T.value.split(":").map(Number); return { y: d[0] || now.y, m: d[1] || now.m, d: d[2] || now.d, h: T.value ? t[0] : now.h, i: T.value ? t[1] : now.i }; }
		function draw() {
			[].forEach.call($("pd-w-what").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === W.what)); });
			var w = read(), fs = W.what === "time" ? [W.fmt] : M.WHEN_FMTS;
			$("pd-w-f").innerHTML = fs.map(function (f) { return '<button type="button" role="option" data-f="' + f + '" aria-selected="' + (f === W.fmt) + '">' + M.esc(M.whenText(w, W.what, f, W.c24)) + (f === "us" ? " <small>month first</small>" : f === "eu" ? " <small>day first</small>" : "") + "</button>"; }).join("");
		}
		$("pd-w-now").onclick = function () { setNow(); draw(); }; D.oninput = T.oninput = draw;
		$("pd-w-what").onclick = function (e) { var b = e.target.closest("button"); if (b) { W.what = b.dataset.v; savePrefs(); draw(); } };
		$("pd-w-24").onchange = function () { W.c24 = this.checked; savePrefs(); draw(); };
		$("pd-w-f").onclick = function (e) { var b = e.target.closest("button"); if (b) { W.fmt = b.dataset.f; savePrefs(); draw(); } };
		$("pd-w-f").ondblclick = function (e) { if (e.target.closest("button")) $("pd-w-ok").click(); };
		$("pd-w-no").onclick = PD.closeDialog;
		$("pd-w-ok").onclick = function () { var x = M.whenText(read(), W.what, W.fmt, W.c24); PD.closeDialog(); putWhen(x, at); };
		setNow(); draw(); $("pd-w-ok").focus();
	}
	// an armed date goes down as an ordinary text (its look = the Text tool's), selected so it can be moved
	function whenDown(c) {
		var t = P.text, txt = PD.armed.text, a = PD.makeText(c.p, c.x, c.y, { size: t.size, font: t.font, bold: t.bold, italic: t.italic, color: t.color, align: t.align, bg: t.bg || null, w: 160 }, txt); c.e.preventDefault();
		a.w = PD.measure(a, txt) + M.PAD * 2 + 6; PD.layoutText(a); PD.addAnnot(c.p, a); PD.commit(); PD.setTool("select"); PD.select(c.p, a);
	}
	function stampDown(c) {
		var s = P.stamp; c.e.preventDefault();
		if (s.kind === "date") { var a = PD.makeText(c.p, c.x, c.y, { size: Math.max(10, Math.min(30, s.size * 0.6)), color: s.color, w: 160 }, dateText(s.fmt)); a.w = Math.max(60, PD.measure(a, a.text) + M.PAD * 2 + 4); PD.layoutText(a); PD.addAnnot(c.p, a); PD.commit(); return; }
		var a2 = { t: "stamp", kind: s.kind, x: c.x - s.size / 2, y: c.y - s.size / 2, w: s.size, h: s.size, color: s.color }; PD.addAnnot(c.p, a2); PD.commit();
	}
	PD.placeImage = function (p, x, y, id, w0, h0, kind) {
		var W = Math.min(kind === "sig" ? M.SIZES.sigW : 220, p.W * 0.6), H = W * h0 / w0, a = { t: "img", img: id, kind: kind || "img", x: x - W / 2, y: y - H / 2, w: W, h: H }; a.x = Math.max(p.x0, Math.min(p.x0 + p.W - W, a.x)); a.y = Math.max(p.y0, Math.min(p.y0 + p.H - H, a.y)); PD.addAnnot(p, a); PD.commit(); PD.setTool("select"); PD.select(p, a); return a;
	};
	function imageDown(c) { if (!PD.armed || PD.armed.kind !== "img") { $("pd-imgfile").click(); return; } c.e.preventDefault(); var ar = PD.armed; PD.placeImage(c.p, c.x, c.y, ar.id, ar.w, ar.h, "img"); }
	function signDown(c) { if (P.field.mode === "others") return fieldDown(c); if (PD.armed && PD.armed.kind === "when") return whenDown(c); if (!PD.armed || PD.armed.kind !== "sig") { PD.toast("Pick or create a signature first"); return; } c.e.preventDefault(); var ar = PD.armed; PD.placeImage(c.p, c.x, c.y, ar.id, ar.w, ar.h, "sig"); }
	PD.loadImageFile = function (file) {
		return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { var im = new Image(); im.onload = function () { var id = M.newId("i"); PD.images[id] = { data: fr.result, w: im.naturalWidth, h: im.naturalHeight }; res({ id: id, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { PD.toast("That picture could not be read"); res(null); }; im.src = fr.result; }; fr.readAsDataURL(file); });
	};
	PD.addImageData = function (data, w, h) { var id = M.newId("i"); PD.images[id] = { data: data, w: w, h: h }; return id; };
	/* ---------- copy / cut / paste / duplicate (+ right-click menu) ----------
	   The clipboard keeps the item AND its picture data (pictures live in PD.images, which belongs to one tab), and is also kept in
	   localStorage, so an item copied in one PDF can be pasted into another tab, after a reload, or in another browser tab. */
	var CLIPKEY = "mes-pdf-editor:clip", pasteN = 0;
	function cleanCopy(a) { var c = JSON.parse(JSON.stringify(a)); c.id = M.newId("a"); delete c.coverOf; delete c.textId; return c; }
	function clipOf(a) { var c = { v: 1, a: JSON.parse(JSON.stringify(a)), img: null, t: Date.now() }; if (a.t === "img" && a.img && PD.images[a.img]) { var r = PD.images[a.img]; c.img = { data: r.data, w: r.w, h: r.h }; } return c; }
	function readClip() { var c = null; try { c = JSON.parse(localStorage.getItem(CLIPKEY) || "null"); } catch (e) {} var m = PD.clip ? JSON.parse(PD.clip) : null; if (m && (!c || (m.t || 0) >= (c.t || 0))) c = m; return c && c.a ? c : null; }
	function imgFor(c, a) { if (a.t !== "img") return; if (a.img && PD.images[a.img] && (!c.img || PD.images[a.img].data === c.img.data)) return; if (c.img) a.img = PD.addImageData(c.img.data, c.img.w, c.img.h); }
	function duplicateSel() { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page), c = cleanCopy(a); M.move(c, 12, -12); p.annots.push(c); PD.sel = { page: p.id, id: c.id }; PD.repaint(p); PD.commit(); buildOpts(); PD.emit("sel"); }
	PD.duplicateSel = duplicateSel;
	PD.hasClip = function () { return !!readClip(); };
	PD.copySel = function (quiet) { var a = PD.selAnnot(); if (!a) return false; var c = clipOf(a), s = JSON.stringify(c); PD.clip = s; pasteN = 0; try { localStorage.setItem(CLIPKEY, s); } catch (e) { try { localStorage.removeItem(CLIPKEY); } catch (e2) {} } if (!quiet) PD.toast("Copied. Paste with Ctrl+V, or right-click where it should go.", 2200); return true; };
	PD.cutSel = function () { if (!PD.copySel(true)) return false; PD.removeSel(); PD.toast("Cut. Paste with Ctrl+V, or right-click where it should go.", 2200); return true; };
	/* at = {page, x, y} (PDF points) puts the item's middle there; without it the copy lands a little down-right of the original, further each time */
	PD.pasteClip = function (at) {
		var c = readClip(); if (!c || !PD.doc) return false; var p = at ? at.page : PD.doc.pages[PD.cur], a = cleanCopy(c.a); imgFor(c, a);
		if (at) { var b = M.bbox(a); M.move(a, at.x - (b.x + b.w / 2), at.y - (b.y + b.h / 2)); pasteN = 0; }
		else { pasteN++; var b0 = M.bbox(a); if (b0.x > p.x0 + p.W || b0.x + b0.w < p.x0 || b0.y > p.y0 + p.H || b0.y + b0.h < p.y0) M.move(a, p.x0 + p.W / 2 - b0.x - b0.w / 2, p.y0 + p.H / 2 - b0.y - b0.h / 2); else M.move(a, 14 * pasteN, -14 * pasteN); }
		keepOn(p, a); p.annots.push(a); PD.sel = { page: p.id, id: a.id }; PD.setTool("select"); PD.repaint(p); PD.commit(); buildOpts(); PD.emit("sel"); return true;
	};
	PD.orderSel = function (front) { var a = PD.selAnnot(); if (!a) return; var p = PD.page(PD.sel.page), rest = p.annots.filter(function (x) { return x !== a; }); p.annots = front ? rest.concat([a]) : [a].concat(rest); PD.repaint(p); PD.commit(); };
	var ctxMenu = null;
	function closeCtx() { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; } }
	function openCtx(e, items) {
		closeCtx(); var root = $("pd"), r = root.getBoundingClientRect(), m = document.createElement("div"); m.className = "pd-ctx"; m.setAttribute("role", "menu");
		items.forEach(function (it) { if (it === "-") { m.appendChild(el('<div class="pd-ctx-sep"></div>')); return; } var b = el('<button type="button" role="menuitem"><span>' + it[0] + '</span>' + (it[2] ? '<kbd>' + it[2] + '</kbd>' : "") + '</button>'); b.disabled = !!it[3]; b.onclick = function () { closeCtx(); it[1](); }; m.appendChild(b); });
		root.appendChild(m); var w = m.offsetWidth, h = m.offsetHeight, x = Math.min(e.clientX - r.left, r.width - w - 4), y = e.clientY - r.top; if (y + h > r.height - 4) y = Math.max(4, y - h); m.style.left = Math.max(4, x) + "px"; m.style.top = y + "px"; ctxMenu = m;
		var f = m.querySelector("button:not(:disabled)"); if (f) f.focus({ preventScroll: true });
		m.addEventListener("keydown", function (k) { var bs = [].slice.call(m.querySelectorAll("button:not(:disabled)")), i = bs.indexOf(document.activeElement); if (k.key === "Escape") { k.preventDefault(); closeCtx(); } else if (k.key === "ArrowDown" || k.key === "ArrowUp") { k.preventDefault(); var n = bs[(i + (k.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]; if (n) n.focus(); } k.stopPropagation(); });
	}
	document.addEventListener("pointerdown", function (e) { if (ctxMenu && !ctxMenu.contains(e.target)) closeCtx(); }, true);
	window.addEventListener("blur", closeCtx); document.addEventListener("scroll", closeCtx, true);
	var MOD = "Ctrl+";   /* Ctrl works on a Mac too (keys check ctrlKey or metaKey) */
	function onCtx(e) {
		if (!PD.doc || editing) return; var c = ctxOf(e); if (!c) return; var a = M.pick(c.p.annots, c.x, c.y, c.tol);
		if (!a) { var s = window.getSelection && String(window.getSelection() || ""); if (s.trim()) return; }   // right-click on the page's own selected text: the browser's menu (Copy)
		e.preventDefault(); setCur(c.p); var here = { page: c.p, x: c.x, y: c.y }, has = PD.hasClip();
		if (a) {
			if (PD.tool !== "select") PD.setTool("select"); PD.select(c.p, a); buildOpts();
			openCtx(e, [["Copy", function () { PD.copySel(); }, MOD + "C"], ["Cut", function () { PD.cutSel(); }, MOD + "X"], ["Paste here", function () { PD.pasteClip(here); }, MOD + "V", !has], ["Duplicate", duplicateSel, MOD + "D"], "-",
				["Bring to front", function () { PD.orderSel(true); }], ["Send to back", function () { PD.orderSel(false); }], "-", ["Delete", function () { PD.removeSel(); }, "Del"]]);
		} else openCtx(e, [["Paste here", function () { PD.pasteClip(here); }, MOD + "V", !has]].concat(has ? [] : [["Copy an item first (select it, then " + MOD + "C)", function () {}, "", true]]));
	}
	$("pd-split").addEventListener("contextmenu", onCtx);

	/* ---------- page list (thumbnails): rotate, delete, duplicate, reorder, add ---------- */
	var thumbQueue = Promise.resolve();
	function thumbRender(p, canvas) {
		thumbQueue = thumbQueue.then(async function () {
			if (!canvas.isConnected) return; var vp = PD.vp(p, 1), sc = Math.max(120, Math.min(600, canvas.clientWidth || 0)) / vp.width, tv = PD.vp(p, sc), k = 1.5; canvas.width = Math.round(tv.width * k); canvas.height = Math.round(tv.height * k); var ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
			if (!p.blank) { try { await p.proxy.render({ canvasContext: ctx, viewport: p.proxy.getViewport({ scale: sc * k, rotation: (p.rot0 + p.rot) % 360 }) }).promise; } catch (e) {} }
			ctx.save(); ctx.scale(k, k); PD.paintAll(ctx, tv, p.annots); ctx.restore();
		}).catch(function () {});
	}
	function buildThumbs() {
		var box = $("pd-thumbs"); box.classList.toggle("is-off", !PD.thumbsOn() || !PD.doc); if (!PD.doc) { box.innerHTML = ""; thSig = ""; return; } if (!PD.thumbsOn()) { thSig = ""; return; }
		var sig = PD.doc.pages.map(function (p) { return p.id + ":" + p.rot; }).join(","); if (sig === thSig && box.querySelector(".pd-th")) return; thSig = sig;
		box.innerHTML = '<div class="pd-col-h"><b>Pages</b>' + PD.sideBtn() + '</div>' + PD.doc.pages.map(function (p, i) { return '<div class="pd-th' + (i === PD.cur ? " is-cur" : "") + '" draggable="true" data-i="' + i + '"><canvas></canvas><div class="pd-th-n">' + (i + 1) + '</div><div class="pd-th-act"><button type="button" data-a="rl" title="Rotate left" aria-label="Rotate page ' + (i + 1) + ' left">↶</button><button type="button" data-a="rr" title="Rotate right" aria-label="Rotate page ' + (i + 1) + ' right">↷</button><button type="button" data-a="dup" title="Duplicate page" aria-label="Duplicate page ' + (i + 1) + '">⧉</button><button type="button" data-a="blank" title="Add a blank page after this one" aria-label="Add a blank page after page ' + (i + 1) + '">+</button><button type="button" data-a="del" title="Delete page" aria-label="Delete page ' + (i + 1) + '">✕</button></div></div>'; }).join("") + '<div class="pd-thumbs-add"><button type="button" data-a="addblank">+ Blank page</button><button type="button" data-a="addpdf">+ Pages from a PDF</button></div>';
		// small pictures are drawn only when they scroll into the list (drawing all of a 1,000-page book first held up the pages themselves)
		if (thIO) thIO.disconnect(); thIO = new IntersectionObserver(function (es) { es.forEach(function (e) { var th = e.target, p = PD.doc && PD.doc.pages[+th.dataset.i]; th._vis = e.isIntersecting; if (e.isIntersecting && p && !th._done) { th._done = true; thumbRender(p, th.querySelector("canvas")); } }); }, { root: box, rootMargin: "400px 0px" });
		[].forEach.call(box.querySelectorAll(".pd-th"), function (th, i) { var vp = PD.vp(PD.doc.pages[i], 120 / PD.vp(PD.doc.pages[i], 1).width), c = th.querySelector("canvas"); c.style.aspectRatio = vp.width + " / " + vp.height; thIO.observe(th); });
	}
	var thIO, thSig = "";
	function pageOp(op, i) {
		var d = PD.doc, p = d.pages[i]; PD.endEdit();
		if (op === "rl" || op === "rr") { p.rot = (p.rot + (op === "rl" ? 270 : 90)) % 360; }
		else if (op === "del") { if (d.pages.length < 2) return PD.toast("A PDF needs at least one page"); d.pages.splice(i, 1); PD.sel = null; }
		else if (op === "dup") { var c = Object.assign({}, p, { id: M.newId("p"), annots: JSON.parse(JSON.stringify(p.annots)), _live: null }); c.annots.forEach(function (a) { a.id = M.newId("a"); delete a.coverOf; delete a.textId; }); d.pages.splice(i + 1, 0, c); }
		else if (op === "blank") { var q = PD.vp(p, 1); d.pages.splice(i + 1, 0, PD.blankPage(p.W, p.H)); }
		PD.commit(); PD.layout(); if (op === "blank" || op === "dup") PD.goPage(i + 1);
	}
	function bindThumbs() {
		var box = $("pd-thumbs"), from = null;
		box.addEventListener("click", function (e) { var b = e.target.closest("button"); var th = e.target.closest(".pd-th"); if (b && b.dataset.a === "addblank") { var cp = PD.doc.pages[PD.cur] || PD.doc.pages[PD.doc.pages.length - 1]; PD.doc.pages.push(PD.blankPage(cp.W, cp.H)); PD.commit(); PD.layout(); PD.goPage(PD.doc.pages.length - 1); return; } if (b && b.dataset.a === "addpdf") { $("pd-addfile").click(); return; } if (b && th) { pageOp(b.dataset.a, +th.dataset.i); return; } if (th) PD.goPage(+th.dataset.i); });
		box.addEventListener("dragstart", function (e) { var th = e.target.closest(".pd-th"); if (!th) return; from = +th.dataset.i; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", "page"); } catch (x) {} });
		box.addEventListener("dragover", function (e) { if (from == null) return; e.preventDefault(); var th = e.target.closest(".pd-th"); [].forEach.call(box.querySelectorAll(".is-over"), function (x) { x.classList.remove("is-over"); }); if (th) th.classList.add("is-over"); });
		box.addEventListener("drop", function (e) { if (from == null) return; e.preventDefault(); var th = e.target.closest(".pd-th"); if (th) { var to = +th.dataset.i; if (to !== from) { var pg = PD.doc.pages.splice(from, 1)[0]; PD.doc.pages.splice(to, 0, pg); PD.cur = to; PD.commit(); PD.layout(); } } from = null; });
		box.addEventListener("dragend", function () { from = null; [].forEach.call(box.querySelectorAll(".is-over"), function (x) { x.classList.remove("is-over"); }); });
	}
	var thumbT; PD.on("layout", function () { clearTimeout(thumbT); thumbT = setTimeout(buildThumbs, 120); }); PD.on("cur", function () { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (x, i) { x.classList.toggle("is-cur", i === PD.cur); }); var cur = $("pd-thumbs").querySelector(".is-cur"); if (cur && PD.thumbsOn()) { var box = $("pd-thumbs"); if (cur.offsetTop < box.scrollTop || cur.offsetTop + cur.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = cur.offsetTop - 20; } });
	PD.redrawThumbs = function () { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (th, i) { if (!PD.doc || !PD.doc.pages[i]) return; if (th._vis) thumbRender(PD.doc.pages[i], th.querySelector("canvas")); else th._done = false; }); };   // the list got wider or narrower
	PD.refreshThumb = function (p) { var i = PD.doc.pages.indexOf(p), th = $("pd-thumbs").querySelectorAll(".pd-th")[i]; if (th) thumbRender(p, th.querySelector("canvas")); };
	var tt; PD.on("history", function () { clearTimeout(tt); tt = setTimeout(function () { if (PD.doc && PD.thumbsOn()) { [].forEach.call($("pd-thumbs").querySelectorAll(".pd-th"), function (th, i) { if (!PD.doc.pages[i]) return; if (th._vis) thumbRender(PD.doc.pages[i], th.querySelector("canvas")); else th._done = false; }); } }, 600); });
	PD.init = { buildTools: buildTools, bindPointer: bindPointer, bindThumbs: bindThumbs };
})();
