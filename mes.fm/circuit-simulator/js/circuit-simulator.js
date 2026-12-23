/* MESKit: the small shared kit of the School Physics simulators (projectile, circuit, spring, lens ...). Prepended to each page's script by build_tool_apps.py
 * (lib_from=["school-physics-kit"]); CSS = tool_apps_src/_phys.css. Pure helpers (sig, si, num, ticks, enc / dec) work in node; the rest needs a page.
 * Pages: <div class="ph-wrap" data-mes-free="1"><div class="ph-stage"><canvas></canvas></div> ...readouts... </div> followed by control cards. */
(function (root) {
	"use strict";
	var SUP = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
	function sup(n) { return String(n).split("").map(function (c) { return SUP[c] || c; }).join(""); }
	/* a number with n significant figures, a real minus sign and ×10ⁿ only when it helps */
	function sig(v, n) {
		n = n || 3; if (v == null || isNaN(v)) return "–"; if (!isFinite(v)) return v > 0 ? "∞" : "−∞"; if (v === 0) return "0";
		var a = Math.abs(v), s;
		if (a >= 1e6 || a < 1e-3) { var e = Math.floor(Math.log10(a)), m = a / Math.pow(10, e); s = String(+m.toPrecision(n)); if (s === "10") { s = "1"; e++; } s += " × 10" + sup(e); }
		else { s = +a.toPrecision(n) >= Math.pow(10, n) ? String(Math.round(a)) : String(+a.toPrecision(n)); if (a >= 1e4) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
		return (v < 0 ? "−" : "") + s;
	}
	/* with an SI prefix: si(0.0021, "A") = "2.1 mA" */
	function si(v, u, n) {
		if (v == null || isNaN(v)) return "–"; if (!isFinite(v)) return (v > 0 ? "∞ " : "−∞ ") + u; var a = Math.abs(v); if (a < 1e-15) return "0 " + u;
		var P = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
		for (var i = 0; i < P.length; i++) if (a >= P[i][0] * 0.9995) return sig(v / P[i][0], n || 3) + " " + P[i][1] + u;
		return sig(v, n || 3) + " " + u;
	}
	function num(s) { s = String(s == null ? "" : s).trim().replace(/−/g, "-").replace(/\s|_/g, ""); if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); else s = s.replace(",", "."); return s === "" ? NaN : Number(s); }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function niceStep(span, n) { var r = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(r))), q = r / p; return (q < 1.5 ? 1 : q < 3.5 ? 2 : q < 7.5 ? 5 : 10) * p; }
	function ticks(a, b, n) { if (!(b > a)) return [a]; var s = niceStep(b - a, n), o = [], i0 = Math.ceil(a / s - 1e-9), i1 = Math.floor(b / s + 1e-9); for (var i = i0; i <= i1; i++) o.push(+(i * s).toPrecision(12)); return o; }
	function fr(a, b) { return "<span class='ph-fr'><span>" + a + "</span><span>" + b + "</span></span>"; }
	function rt(a) { return "√<span class='ph-rt'>" + a + "</span>"; }
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	var K = { sig: sig, si: si, num: num, clamp: clamp, niceStep: niceStep, ticks: ticks, fr: fr, rt: rt, esc: esc, sup: sup };

	if (typeof document !== "undefined") {
		var $ = K.$ = function (id) { return document.getElementById(id); };
		var LIGHT = { dark: false, bg: "#f7f9fc", ink: "#1e2733", mut: "#566273", grid: "#e2e8f0", axis: "#8793a3", blue: "#1d63c4", red: "#c62828", green: "#1b7f3b", orange: "#b45309", purple: "#7b3fc4", teal: "#0b7285", chip: "rgba(255,255,255,0.88)" };
		var DARK = { dark: true, bg: "#10151d", ink: "#e8edf5", mut: "#a7b3c4", grid: "#242e3c", axis: "#7f8ca0", blue: "#6fb0ff", red: "#ff8a80", green: "#7ddc97", orange: "#ffb454", purple: "#c9a2ff", teal: "#66d9e8", chip: "rgba(16,21,29,0.86)" };
		K.isDark = function () { return document.body.classList.contains("dark-mode"); };
		K.pal = function () { return K.isDark() ? DARK : LIGHT; };
		K.onTheme = function (f) { new MutationObserver(f).observe(document.body, { attributes: true, attributeFilter: ["class"] }); };

		/* saved state: K.store("mes-x:v1", defaults, ["keys", "for", "links"]) -> {S, save, link, reset}. ?key=value in the address wins over the saved state. */
		K.store = function (key, def, linkKeys) {
			var S = JSON.parse(JSON.stringify(def)), t = 0;
			function put(k, v) { if (!(k in def)) return; if (typeof def[k] === "number") { v = +v; if (!isFinite(v)) return; } else if (typeof def[k] === "boolean") v = v === true || v === "1" || v === "true"; else if (typeof def[k] === "string") v = String(v); else if (Array.isArray(def[k]) !== Array.isArray(v)) return; S[k] = v; }
			try { var o = JSON.parse(localStorage.getItem(key)); if (o) for (var k in def) if (o[k] !== undefined && o[k] !== null) put(k, o[k]); } catch (e) { /* ignore */ }
			var q = new URLSearchParams(location.search), linked = false; (linkKeys || []).forEach(function (k) { if (q.has(k)) { put(k, q.get(k)); linked = true; } });
			return { S: S, linked: linked, save: function () { clearTimeout(t); t = setTimeout(function () { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) { /* ignore */ } }, 150); },
				link: function () { var p = new URLSearchParams(); (linkKeys || []).forEach(function (k) { if (String(S[k]) !== String(def[k])) p.set(k, typeof S[k] === "boolean" ? (S[k] ? "1" : "0") : typeof S[k] === "number" ? String(+S[k].toPrecision(6)) : S[k]); }); var s = p.toString(); return location.origin + location.pathname + (s ? "?" + s : ""); } };
		};
		K.toast = function (msg) { var t = K.__t; if (!t) { t = K.__t = document.createElement("div"); t.className = "tu-toast"; t.setAttribute("role", "status"); } var host = document.fullscreenElement || document.querySelector(".ph-wrap.mes-fill") || document.querySelector(".tu"); if (t.parentNode !== host) host.appendChild(t); t.textContent = msg; void t.offsetWidth; t.classList.add("tu-toast--show"); clearTimeout(K.__tt); K.__tt = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); };
		K.copy = function (txt, msg) { function ok() { K.toast(msg || "Copied"); } function old() { var a = document.createElement("textarea"); a.value = txt; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); ok(); } catch (e) { K.toast("Could not copy"); } a.remove(); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, old); else old(); };

		/* the main picture: K.stage(canvas, {aspect, draw(x, w, h, pal)}) lays it out for any box shape (Fill window, full screen, phone) and redraws on resize / theme change */
		K.stage = function (c, o) {
			var st = c.parentNode, wrap = st.parentNode, api = { w: 0, h: 0 }, req = 0;
			function size() {
				var w = Math.max(240, wrap.clientWidth || 600), full = document.fullscreenElement === wrap || wrap.classList.contains("mes-fill"), asp = w < 560 ? (o.aspectS || 1) : (o.aspect || 1.8), h = Math.round(w / asp), M = window.MESStage;
				h = Math.max(o.min || 260, Math.min(h, Math.round(window.innerHeight * 0.8)));
				if (full) h = M && M.fillH ? M.fillH(wrap) : window.innerHeight - 90; else if (M && M.sh) h = M.sh(st, h);
				var d = Math.min(3, window.devicePixelRatio || 1); st.style.height = h + "px"; w = st.clientWidth || w;
				if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = w + "px"; c.style.height = h + "px"; }
				api.w = w; api.h = h; api.d = d;
			}
			api.draw = function () { req = 0; size(); if (!st.offsetParent && !document.fullscreenElement && getComputedStyle(wrap).position !== "fixed") return; var x = c.getContext("2d"); x.setTransform(api.d, 0, 0, api.d, 0, 0); x.clearRect(0, 0, api.w, api.h); o.draw(x, api.w, api.h, K.pal()); };
			api.ask = function () { if (document.hidden) { api.draw(); return; } if (!req) { req = requestAnimationFrame(api.draw); setTimeout(function () { if (req) { cancelAnimationFrame(req); api.draw(); } }, 120); } };
			window.addEventListener("resize", api.ask); document.addEventListener("fullscreenchange", api.ask); K.onTheme(api.ask);
			if (window.ResizeObserver) { var lw = 0; new ResizeObserver(function () { if (Math.abs(wrap.clientWidth - lw) > 1) { lw = wrap.clientWidth; api.ask(); } }).observe(wrap); }
			return api;
		};
		/* a smaller chart canvas that fills its parent's width */
		K.plotSize = function (c, asp, min, max) { var w = Math.max(220, c.parentNode.clientWidth), h = Math.round(clamp(w / (asp || 2), min || 190, max || 420)), d = Math.min(3, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = "100%"; c.style.height = h + "px"; } var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return { x: x, w: w, h: h }; };
		/* chart: o = {xl, yl, x0, x1, y0, y1, series:[{pts:[[x,y]..], col, dash, w, fill, dots, name}], cursor:x, marks:[{x,y,col,t}]} -> {X, Y, ix, iy} (pixel <-> value) */
		K.chart = function (c, o) {
			var P = K.pal(), f = K.plotSize(c, o.aspect, o.min, o.max), x = f.x, w = f.w, h = f.h, xs = [], ys = [];
			o.series.forEach(function (s) { s.pts.forEach(function (p) { if (isFinite(p[0]) && isFinite(p[1])) { xs.push(p[0]); ys.push(p[1]); } }); });
			var x0 = o.x0 != null ? o.x0 : Math.min.apply(0, xs), x1 = o.x1 != null ? o.x1 : Math.max.apply(0, xs), y0 = o.y0 != null ? o.y0 : Math.min.apply(0, ys.concat(0)), y1 = o.y1 != null ? o.y1 : Math.max.apply(0, ys.concat(0));
			if (!(x1 > x0)) x1 = x0 + 1; if (!(y1 > y0)) y1 = y0 + 1; if (o.y1 == null) y1 += (y1 - y0) * 0.06; if (o.y0 == null && y0 < 0) y0 -= (y1 - y0) * 0.06;
			x.fillStyle = P.bg; x.fillRect(0, 0, w, h);
			var yt = ticks(y0, y1, h < 230 ? 4 : 6), F = 12, L = 14; x.font = F + "px system-ui,sans-serif"; yt.forEach(function (v) { L = Math.max(L, x.measureText(sig(v)).width + 12); });
			var R = 14, T = 24, B = 38, X = function (v) { return L + (w - L - R) * (v - x0) / (x1 - x0); }, Y = function (v) { return T + (h - T - B) * (1 - (v - y0) / (y1 - y0)); };
			yt.forEach(function (v) { K.line(x, L, Y(v), w - R, Y(v), P.grid, 1); K.text(x, sig(v), L - 6, Y(v), F, P.mut, "right"); });
			ticks(x0, x1, w < 420 ? 5 : 8).forEach(function (v) { K.line(x, X(v), T, X(v), h - B, P.grid, 1); K.text(x, sig(v), X(v), h - B + 12, F, P.mut, "center"); });
			if (y0 <= 0 && y1 >= 0) K.line(x, L, Y(0), w - R, Y(0), P.axis, 1.4); if (x0 <= 0 && x1 >= 0) K.line(x, X(0), T, X(0), h - B, P.axis, 1.4);
			K.text(x, o.xl || "", (L + w - R) / 2, h - 10, 12.5, P.ink, "center"); K.text(x, o.yl || "", 8, 11, 12.5, P.ink, "left");
			x.save(); x.beginPath(); x.rect(L, T - 6, w - L - R + 6, h - T - B + 12); x.clip();
			o.series.forEach(function (s) {
				if (!s.pts.length) return;
				if (s.fill) { x.beginPath(); x.moveTo(X(s.pts[0][0]), Y(0)); s.pts.forEach(function (p) { x.lineTo(X(p[0]), Y(p[1])); }); x.lineTo(X(s.pts[s.pts.length - 1][0]), Y(0)); x.closePath(); x.globalAlpha = 0.18; x.fillStyle = s.col; x.fill(); x.globalAlpha = 1; }
				if (s.dots) s.pts.forEach(function (p) { x.beginPath(); x.arc(X(p[0]), Y(p[1]), 4.5, 0, 7); x.fillStyle = s.col; x.fill(); });
				else { x.beginPath(); s.pts.forEach(function (p, i) { if (i) x.lineTo(X(p[0]), Y(p[1])); else x.moveTo(X(p[0]), Y(p[1])); }); x.strokeStyle = s.col; x.lineWidth = s.w || 2.2; x.setLineDash(s.dash || []); x.lineJoin = "round"; x.stroke(); x.setLineDash([]); }
			});
			if (o.cursor != null) K.line(x, X(o.cursor), T, X(o.cursor), h - B, P.mut, 1.2, [4, 4]);
			(o.marks || []).forEach(function (m) { x.beginPath(); x.arc(X(m.x), Y(m.y), m.r || 6, 0, 7); x.fillStyle = m.col; x.fill(); x.strokeStyle = P.bg; x.lineWidth = 2; x.stroke(); });
			x.restore();
			(o.marks || []).forEach(function (m) { if (m.t) K.tag(x, m.t, clamp(X(m.x), L + 30, w - 50), clamp(Y(m.y) - 18, 12, h - B - 8), m.col, P, "center"); });
			var ly = 11, lx = w - R; o.series.slice().reverse().forEach(function (s) { if (!s.name) return; x.font = "12px system-ui,sans-serif"; var tw = x.measureText(s.name).width; if (lx - tw - 24 < 130) return; K.text(x, s.name, lx, ly, 12, P.ink, "right"); K.line(x, lx - tw - 20, ly, lx - tw - 5, ly, s.col, 3, s.dash); lx -= tw + 34; });
			return { X: X, Y: Y, L: L, R: w - R, T: T, B: h - B, ix: function (px) { return x0 + (px - L) / (w - L - R) * (x1 - x0); }, iy: function (py) { return y0 + (1 - (py - T) / (h - T - B)) * (y1 - y0); } };
		};
		K.text = function (x, t, px, py, s, col, al, w) { x.font = (w || 500) + " " + (s || 13) + "px system-ui,Helvetica,Arial,sans-serif"; x.fillStyle = col; x.textAlign = al || "left"; x.textBaseline = "middle"; x.fillText(t, px, py); };
		/* text on a soft plate so it stays readable over the picture; kept inside the canvas width */
		K.tag = function (x, t, px, py, col, P, al, s) { s = s || 13; x.font = "600 " + s + "px system-ui,Helvetica,Arial,sans-serif"; var w = x.measureText(t).width + 10, W = x.canvas.width / (x.getTransform().a || 1), H = x.canvas.height / (x.getTransform().a || 1), l = al === "center" ? px - w / 2 : al === "right" ? px - w : px; l = clamp(l, 2, Math.max(2, W - w - 2)); py = clamp(py, s / 2 + 4, H - s / 2 - 4); x.fillStyle = P.chip; x.beginPath(); if (x.roundRect) x.roundRect(l, py - s / 2 - 3, w, s + 6, 4); else x.rect(l, py - s / 2 - 3, w, s + 6); x.fill(); x.fillStyle = col; x.textAlign = "left"; x.textBaseline = "middle"; x.fillText(t, l + 5, py + 0.5); return { x: l, y: py - s / 2 - 3, w: w, h: s + 6 }; };
		K.line = function (x, a, b, c, d, col, w, dash) { x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.strokeStyle = col; x.lineWidth = w || 1.5; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]); };
		K.arrow = function (x, a, b, c, d, col, w, head) { var L = Math.hypot(c - a, d - b); if (L < 1) return; var t = Math.atan2(d - b, c - a), s = Math.min(head || 11, L * 0.7); K.line(x, a, b, c - s * 0.7 * Math.cos(t), d - s * 0.7 * Math.sin(t), col, w || 2.5); x.beginPath(); x.moveTo(c, d); x.lineTo(c - s * Math.cos(t - 0.42), d - s * Math.sin(t - 0.42)); x.lineTo(c - s * Math.cos(t + 0.42), d - s * Math.sin(t + 0.42)); x.closePath(); x.fillStyle = col; x.fill(); };
		K.dot = function (x, a, b, r, col, edge) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = col; x.fill(); if (edge) { x.strokeStyle = edge; x.lineWidth = 2; x.stroke(); } };
		/* a round handle that says "drag me" */
		K.handle = function (x, a, b, col, P, on) { x.beginPath(); x.arc(a, b, on ? 13 : 11, 0, 7); x.globalAlpha = 0.25; x.fillStyle = col; x.fill(); x.globalAlpha = 1; K.dot(x, a, b, 6.5, col, P.dark ? "#10151d" : "#fff"); };

		/* pointer: hit(p, e) says what is under the finger (falsy = nothing: on a touch screen the page then scrolls as usual); down / move / up get what was hit */
		K.pointer = function (c, o) {
			var cur = null, id = null, p0 = null, moved = false;
			function pos(e) { var r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * (c.offsetWidth / (r.width || 1)), y: (e.clientY - r.top) * (c.offsetHeight / (r.height || 1)), touch: e.pointerType === "touch" }; }
			c.style.touchAction = "manipulation";
			c.addEventListener("touchstart", function (e) { if (e.touches.length > 1) return; var t = e.touches[0], p = pos(t); p.touch = true; if (o.hit(p, e)) e.preventDefault(); }, { passive: false });
			c.addEventListener("touchmove", function (e) { if (cur) e.preventDefault(); }, { passive: false });
			c.addEventListener("pointerdown", function (e) { if (e.button > 0 || cur) return; var p = pos(e), h = o.hit(p, e); if (!h) { if (o.miss) o.miss(p, e); return; } cur = h; id = e.pointerId; p0 = p; moved = false; try { c.setPointerCapture(id); } catch (x) { /* ignore */ } c.focus({ preventScroll: true }); if (o.down) o.down(h, p, e); });
			c.addEventListener("pointermove", function (e) { var p = pos(e); if (!cur) { if (e.pointerType !== "touch") { var h = o.hit(p, e); c.style.cursor = h ? (h.cursor || "grab") : ""; if (o.hover) o.hover(h, p); } return; } if (e.pointerId !== id) return; if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < (p.touch ? 7 : 3)) return; moved = true; c.style.cursor = "grabbing"; if (o.move) o.move(cur, p, e, p0); });
			function end(e) { if (!cur || e.pointerId !== id) return; var h = cur; cur = null; c.style.cursor = ""; if (o.up) o.up(h, pos(e), !moved, e); }
			c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
			return { busy: function () { return !!cur; } };
		};
		/* number box + slider for one value. specs: {k, label, unit, min, max, step, log, hardMin, hardMax, note, only()} ; get(k) / set(k, v) */
		K.fields = function (host, specs, get, set) {
			var els = {};
			specs.forEach(function (s) {
				var d = document.createElement("div"); d.className = "tu-field ph-f"; d.dataset.k = s.k; var id = "ph-" + s.k + "-" + Math.random().toString(36).slice(2, 6);
				d.innerHTML = "<div class='ph-fl'><label class='tu-label' for='" + id + "'>" + s.label + "</label><span class='ph-nb'><input id='" + id + "' class='tu-input' type='text' inputmode='decimal' autocomplete='off'><span>" + (s.unit || "") + "</span></span></div><input type='range' min='0' max='1000' step='1' aria-label='" + esc(s.label.replace(/<[^>]+>/g, "")) + " slider'>" + (s.note ? "<span class='tu-note'>" + s.note + "</span>" : "");
				var n = d.querySelector(".tu-input"), r = d.querySelector("[type=range]"), hm = s.hardMin != null ? s.hardMin : s.min, hx = s.hardMax != null ? s.hardMax : s.max;
				function toR(v) { return s.log ? 1000 * Math.log(Math.max(v, s.min) / s.min) / Math.log(s.max / s.min) : 1000 * (v - s.min) / (s.max - s.min); }
				function fromR(t) { var v = s.log ? s.min * Math.pow(s.max / s.min, t / 1000) : s.min + (s.max - s.min) * t / 1000; if (s.log) return +v.toPrecision(2); return +(Math.round(v / s.step) * s.step).toPrecision(10); }
				r.addEventListener("input", function () { set(s.k, clamp(fromR(+r.value), s.min, s.max), "range"); });
				r.addEventListener("keydown", function (e) { var dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0; if (!dir) return; e.preventDefault(); var v = get(s.k), st = s.log ? niceStep(v, 20) : s.step; set(s.k, clamp(+(v + dir * st * (e.shiftKey ? 10 : 1)).toPrecision(10), s.min, s.max), "range"); });
				n.addEventListener("input", function () { var v = num(n.value), bad = !isFinite(v) || v < hm || v > hx; n.classList.toggle("ph-bad", bad); n.title = bad ? "From " + sig(hm) + " to " + sig(hx) : ""; if (!bad) set(s.k, v, "text"); });
				n.addEventListener("blur", function () { var v = num(n.value); if (isFinite(v) && (v < hm || v > hx)) set(s.k, clamp(v, hm, hx), "blur"); n.classList.remove("ph-bad"); paint(true); });
				function paint(force) { var v = get(s.k); if (force || document.activeElement !== n) n.value = String(+(+v).toPrecision(5)); r.value = clamp(toR(v), 0, 1000); r.setAttribute("aria-valuetext", sig(v) + " " + (s.unit || "").replace(/<[^>]+>/g, "")); if (s.only) d.hidden = !s.only(); }
				els[s.k] = { el: d, paint: paint }; host.appendChild(d); paint();
			});
			return { paint: function () { for (var k in els) els[k].paint(); }, els: els };
		};
		/* a row of choice buttons: list = [[value, label, title]] */
		K.choice = function (host, list, get, set) { host.innerHTML = list.map(function (l) { return "<button type='button' data-v='" + esc(l[0]) + "'" + (typeof l[2] === "string" ? " title='" + esc(l[2]).replace(/'/g, "&#39;") + "'" : "") + ">" + l[1] + "</button>"; }).join(""); function paint() { [].forEach.call(host.children, function (b) { b.setAttribute("aria-pressed", String(get()) === b.dataset.v ? "true" : "false"); }); } host.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || !host.contains(b)) return; set(b.dataset.v); paint(); }); paint(); return { paint: paint }; };
		K.card = function (h, big, small, col) { return "<div class='ph-card'><span class='ph-ch'>" + h + "</span><b class='ph-big'" + (col ? " style='color:var(--ph-" + col + ")'" : "") + ">" + big + "</b>" + (small ? "<small>" + small + "</small>" : "") + "</div>"; };
		K.step = function (name, body, out) { return "<div class='ph-step'><span class='ph-sn'>" + name + "</span><span class='ph-sf'>" + body + "</span>" + (out ? "<b class='ph-so'>" + out + "</b>" : "") + "</div>"; };
		/* real full screen of the simulation box (falls back to Fill window where the browser has none, e.g. an iPhone) */
		K.fullBtn = function (btn, wrap) { btn.addEventListener("click", function () { if (document.fullscreenElement) document.exitFullscreen(); else if (wrap.requestFullscreen) wrap.requestFullscreen(); else { var b = wrap.previousElementSibling && wrap.previousElementSibling.querySelector("[data-fill]"); if (b) b.click(); } }); };
		/* "Try one yourself": gens = [() => {q (html), a, unit, work (html), show()}]; an answer within 2 % (or o.tol) counts */
		K.quiz = function (host, gens) {
			var cur = null, last = -1, ok = 0, all = 0, tried = false;
			host.innerHTML = "<h3>Try one yourself</h3><p class='ph-q'></p><div class='ph-qr'><input class='tu-input' type='text' inputmode='text' autocomplete='off' aria-label='Your answer'><span class='ph-qu'></span><button type='button' class='tu-btn tu-btn--primary' data-a='check'>Check</button><button type='button' class='tu-btn' data-a='show'>Show me how</button><button type='button' class='tu-btn' data-a='next'>Another question</button></div><p class='ph-qa' role='status'></p><p class='tu-note ph-qs'></p>";
			var q = host.querySelector(".ph-q"), inp = host.querySelector("input"), a = host.querySelector(".ph-qa"), s = host.querySelector(".ph-qs"), u = host.querySelector(".ph-qu");
			function next() { var i; do { i = Math.floor(Math.random() * gens.length); } while (gens.length > 1 && i === last); last = i; cur = gens[i](); q.innerHTML = cur.q; u.textContent = cur.unit; inp.value = ""; a.innerHTML = ""; tried = false; }
			function check() { var v = num(inp.value); if (!isFinite(v)) { a.innerHTML = "Type a number first."; return; } var good = Math.abs(v - cur.a) <= Math.max(Math.abs(cur.a) * (cur.tol || 0.02), 1e-9); if (!tried) { all++; if (good) ok++; tried = true; } a.innerHTML = good ? "<b class='ph-good'>Correct.</b> " + cur.work : "<b class='ph-no'>Not yet.</b> " + (cur.hint || "Check the units, then try again or press “Show me how”."); s.textContent = "Right first time: " + ok + " of " + all; }
			host.addEventListener("click", function (e) { var b = e.target.closest("[data-a]"); if (!b) return; if (b.dataset.a === "next") next(); else if (b.dataset.a === "check") check(); else { tried = true; a.innerHTML = cur.work + " So the answer is <b>" + sig(cur.a) + " " + cur.unit + "</b>." + (cur.show ? " The simulation above now shows it." : ""); if (cur.show) cur.show(); } });
			inp.addEventListener("keydown", function (e) { if (e.key === "Enter") check(); }); next();
		};
		K.pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
		/* animation loop: tick(dt seconds) while run() is true; works in a hidden pane through K.advance(seconds) */
		K.loop = function (tick) { var last = 0, on = false; function f(t) { if (!on) return; var dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; tick(dt); requestAnimationFrame(f); } return { start: function () { if (on) return; on = true; last = performance.now(); requestAnimationFrame(f); }, stop: function () { on = false; }, on: function () { return on; } }; };
	}
	if (typeof module !== "undefined" && module.exports) module.exports = K; root.MESKit = K;
})(typeof window !== "undefined" ? window : globalThis);

/* MESCirc: DC circuits on a square grid, solved by (modified) nodal analysis. Pure; node tests tool_apps_src/circuit-tests.js.
 * A part = {id, t, x1, y1, x2, y2, ...values}. Terminals are grid points; every wire is one or more grid steps long and connects at every grid point it passes.
 *   wire · batt {V, r} (terminal 2 = +) · res {R} · bulb {V0, P0, hot} · sw {on} · amm · volt · fuse {Imax, blown} · diode · led · ldr {lux} · therm {T} · motor {R}
 * Wires, closed switches and ammeters have no resistance: the grid points they join become one node. The current in each of them is then found from Kirchhoff's current law inside
 * that node (sharing between parallel wires as if they had equal tiny resistances, the physical limit of thin wire), so ammeters and moving charges are right everywhere.
 * Voltmeters are ideal (no current). Bulb with hot = 1: I = I0 (V/V0)^0.55, the usual fit for tungsten lamps. Diode: Shockley, n Vt and Is chosen for 0.7 V (LED 2.0 V) at 10 mA. */
(function (root) {
	"use strict";
	var ZERO = { wire: 1, amm: 1 }, DI = { diode: { Is: 1e-2 / (Math.exp(0.7 / 0.045) - 1), nv: 0.045 }, led: { Is: 1e-2 / (Math.exp(2.0 / 0.075) - 1), nv: 0.075 } };
	function isZero(p) { return p.t === "wire" || p.t === "amm" || (p.t === "sw" && p.on) || (p.t === "fuse" && !p.blown); }
	function isOpen(p) { return p.t === "volt" || (p.t === "sw" && !p.on) || (p.t === "fuse" && p.blown); }
	function ldrR(lux) { return 500000 / Math.pow(Math.max(lux, 0.1) + 1, 0.9) + 100; }                 // about 0.27 MΩ at 1 lx, 8 kΩ at 100 lx, 1.1 kΩ at 1000 lx: a common CdS cell
	function thermR(T) { return 10000 * Math.exp(3950 * (1 / (T + 273.15) - 1 / 298.15)); }             // NTC: 10 kΩ at 25 °C, B = 3950 K
	function bulbHot(p, v) { var a = Math.abs(v), I0 = p.P0 / p.V0, x = a / p.V0, lo = 0.02; if (x < lo) return a * (I0 * Math.pow(lo, 0.55) / (lo * p.V0)); return I0 * Math.pow(x, 0.55); }
	/* resistance of a plain resistor-like part, null for the others */
	function ohms(p) { switch (p.t) { case "res": case "motor": return Math.max(p.R, 1e-6); case "bulb": return p.hot ? null : p.V0 * p.V0 / p.P0; case "ldr": return ldrR(p.lux); case "therm": return thermR(p.T); } return null; }
	/* current through a bent (non-ohmic) part from terminal 1 to 2 at voltage v = V1 - V2, and its slope dI/dV */
	function ivBent(p, v) {
		if (p.t === "bulb") { var a = Math.abs(v), i = bulbHot(p, v), x = a / p.V0, g = x < 0.02 ? (p.P0 / p.V0) * Math.pow(0.02, 0.55) / (0.02 * p.V0) : 0.55 * i / a; return [v < 0 ? -i : i, g]; }
		var d = DI[p.t], e = Math.exp(Math.min(v / d.nv, 200)); return [d.Is * (e - 1) + 1e-9 * v, d.Is * e / d.nv + 1e-9];
	}
	function iv(p, v) { var R = ohms(p); return R ? v / R : ivBent(p, v)[0]; }
	function key(x, y) { return x + "," + y; }
	function UF() { var m = {}; function f(a) { if (!(a in m)) m[a] = a; while (m[a] !== a) { m[a] = m[m[a]]; a = m[a]; } return a; } return { f: f, u: function (a, b) { m[f(a)] = f(b); }, has: function (a) { return a in m; }, keys: function () { return Object.keys(m); } }; }
	/* Gaussian elimination with partial pivoting; null = singular */
	function gauss(A, b) {
		var n = b.length, i, j, k; for (i = 0; i < n; i++) { var s = 0; for (j = 0; j < n; j++) s = Math.max(s, Math.abs(A[i][j])); if (!s) return null; for (j = 0; j < n; j++) A[i][j] /= s; b[i] /= s; }
		for (i = 0; i < n; i++) { var p = i; for (k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; if (Math.abs(A[p][i]) < 1e-13) return null; var t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t;
			for (k = i + 1; k < n; k++) { var f = A[k][i] / A[i][i]; if (!f) continue; for (j = i; j < n; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; } }
		var x = new Array(n); for (i = n - 1; i >= 0; i--) { var q = b[i]; for (j = i + 1; j < n; j++) q -= A[i][j] * x[j]; x[i] = q / A[i][i]; } return x;
	}
	function solve(parts, opt) {
		opt = opt || {}; var uf = UF(), i;
		parts.forEach(function (p) { uf.f(key(p.x1, p.y1)); uf.f(key(p.x2, p.y2)); if (isZero(p)) uf.u(key(p.x1, p.y1), key(p.x2, p.y2)); });
		var node = {}, cnt = 0; uf.keys().forEach(function (k) { var r = uf.f(k); if (!(r in node)) node[r] = cnt++; }); function N(x, y) { return node[uf.f(key(x, y))]; }
		var act = [], shorted = []; parts.forEach(function (p) { if (isZero(p) || isOpen(p)) return; var a = N(p.x1, p.y1), b = N(p.x2, p.y2); if (a === b) { if (p.t === "batt") shorted.push(p.id); return; } act.push({ p: p, a: a, b: b }); });
		/* islands of parts that carry current; one grounded node (0 V) in each: the - side of its first battery */
		var isl = UF(); for (i = 0; i < cnt; i++) isl.f(String(i)); act.forEach(function (e) { isl.u(String(e.a), String(e.b)); });
		var gnd = {}; act.forEach(function (e) { var r = isl.f(String(e.a)); if (!(r in gnd) && e.p.t === "batt") gnd[r] = e.a; }); for (i = 0; i < cnt; i++) { var r0 = isl.f(String(i)); if (!(r0 in gnd)) gnd[r0] = i; }
		var isG = {}; Object.keys(gnd).forEach(function (k) { isG[gnd[k]] = true; });
		var idx = [], m = 0; for (i = 0; i < cnt; i++) idx[i] = isG[i] ? -1 : m++; 
		function run(rMin) {
			var bat = act.filter(function (e) { return e.p.t === "batt"; }), ideal = bat.filter(function (e) { return Math.max(e.p.r || 0, rMin) <= 0; }), n = m + ideal.length, V = new Array(cnt).fill(0), bent = act.filter(function (e) { return e.p.t !== "batt" && ohms(e.p) === null; }), vb = bent.map(function (e) { return e.p.t === "bulb" ? 0.3 * e.p.V0 : 0; }), x = null, it, conv = !bent.length;
			for (it = 0; it < 400; it++) {
				var A = [], B = new Array(n).fill(0); for (i = 0; i < n; i++) A.push(new Array(n).fill(0));
				var G = function (a, b, g) { a = idx[a]; b = idx[b]; if (a >= 0) A[a][a] += g; if (b >= 0) A[b][b] += g; if (a >= 0 && b >= 0) { A[a][b] -= g; A[b][a] -= g; } }, J = function (a, b, cur) { a = idx[a]; b = idx[b]; if (a >= 0) B[a] -= cur; if (b >= 0) B[b] += cur; };
				act.forEach(function (e) { if (e.p.t === "batt") { var r = Math.max(e.p.r || 0, rMin); if (r > 0) { G(e.a, e.b, 1 / r); J(e.a, e.b, e.p.V / r); } return; } var R = ohms(e.p); if (R) G(e.a, e.b, 1 / R); });
				bent.forEach(function (e, q) { var c = ivBent(e.p, vb[q]); G(e.a, e.b, c[1]); J(e.a, e.b, c[0] - c[1] * vb[q]); });
				ideal.forEach(function (e, q) { var k = m + q, a = idx[e.a], b = idx[e.b]; if (a >= 0) { A[a][k] += 1; A[k][a] -= 1; } if (b >= 0) { A[b][k] -= 1; A[k][b] += 1; } B[k] = e.p.V; });
				x = n ? gauss(A, B) : []; if (!x) return null; for (i = 0; i < cnt; i++) V[i] = idx[i] >= 0 ? x[idx[i]] : 0;
				if (!bent.length) break; var worst = 0;
				bent.forEach(function (e, q) { var nv = V[e.a] - V[e.b], ov = vb[q]; if (e.p.t !== "bulb") { var d = DI[e.p.t], vc = d.nv * Math.log(d.nv / (1.414 * d.Is)); if (nv > vc && Math.abs(nv - ov) > 2 * d.nv) nv = ov > 0 ? (nv > ov ? ov + d.nv * Math.log(1 + (nv - ov) / d.nv) : Math.max(vc, nv)) : vc; } else if (Math.abs(nv - ov) > e.p.V0) nv = ov + (nv > ov ? 1 : -1) * e.p.V0; worst = Math.max(worst, Math.abs(nv - ov)); vb[q] = nv; });
				if (worst < 1e-10) { conv = true; break; }
			}
			return { V: V, ideal: ideal, x: x, conv: conv };
		}
		var forced = false, S = run(0); if (!S) { forced = true; S = run(0.01); } if (!S) S = { V: new Array(cnt).fill(0), ideal: [], x: [], conv: false };
		/* results per part: v = V1 - V2 (battery: V2 - V1 = terminal voltage), i = current from terminal 1 to 2 (battery: out of its + end), p = power */
		var out = {}, inj = {}; function add(k, c) { inj[k] = (inj[k] || 0) + c; }
		act.forEach(function (e) {
			var p = e.p, v = S.V[e.a] - S.V[e.b], cur; if (p.t === "batt") { var r = Math.max(p.r || 0, forced ? 0.01 : 0), q = S.ideal.indexOf(e); cur = q >= 0 ? S.x[m + q] : (p.V + v) / r; out[p.id] = { v: -v, i: cur, p: -v * cur, r: r }; } else { cur = iv(p, v); out[p.id] = { v: v, i: cur, p: v * cur, R: ohms(p) || (Math.abs(cur) > 1e-12 ? v / cur : Infinity) }; }
			add(key(p.x1, p.y1), -cur); add(key(p.x2, p.y2), cur);   // current leaves the grid point at terminal 1 and arrives at terminal 2
		});
		parts.forEach(function (p) { if (out[p.id]) return; if (p.t === "batt") { var rr = Math.max(p.r || 0, 0.02); out[p.id] = { v: 0, i: p.V / rr, p: 0, r: rr, short: true, ideal: !(p.r > 0) }; add(key(p.x1, p.y1), -p.V / rr); add(key(p.x2, p.y2), p.V / rr); } else if (!isZero(p)) { var a = N(p.x1, p.y1), b = N(p.x2, p.y2), same = isl.f(String(a)) === isl.f(String(b)); out[p.id] = { v: same ? S.V[a] - S.V[b] : p.t === "volt" ? 0 : NaN, i: 0, p: 0, open: isOpen(p), floating: !same, R: ohms(p), bypass: a === b && !isOpen(p) }; } });
		/* currents inside each zero-resistance node: Laplacian of its wires (unit conductances) with the injected currents */
		var groups = {}; parts.forEach(function (p) { if (isZero(p)) { var g = uf.f(key(p.x1, p.y1)); (groups[g] = groups[g] || []).push(p); } });
		Object.keys(groups).forEach(function (g) {
			var E = groups[g], pi = {}, c = 0; E.forEach(function (p) { [key(p.x1, p.y1), key(p.x2, p.y2)].forEach(function (k) { if (!(k in pi)) pi[k] = c++; }); });
			var names = Object.keys(pi), n = c - 1, any = names.some(function (k) { return Math.abs(inj[k] || 0) > 1e-15; }), u = null;
			if (any && n > 0) { var A = [], B = new Array(n).fill(0); for (var q = 0; q < n; q++) A.push(new Array(n).fill(0)); E.forEach(function (p) { var a = pi[key(p.x1, p.y1)], b = pi[key(p.x2, p.y2)], G = 1 / Math.max(1, Math.abs(p.x1 - p.x2) + Math.abs(p.y1 - p.y2)); if (a === b) return; if (a < n) A[a][a] += G; if (b < n) A[b][b] += G; if (a < n && b < n) { A[a][b] -= G; A[b][a] -= G; } }); names.forEach(function (k) { if (pi[k] < n) B[pi[k]] = inj[k] || 0; }); u = gauss(A, B); }
			E.forEach(function (p) { var a = pi[key(p.x1, p.y1)], b = pi[key(p.x2, p.y2)], G = 1 / Math.max(1, Math.abs(p.x1 - p.x2) + Math.abs(p.y1 - p.y2)), cur = u ? ((a < n ? u[a] : 0) - (b < n ? u[b] : 0)) * G : 0; if (Math.abs(cur) < 1e-13) cur = 0; out[p.id] = { v: 0, i: cur, p: 0 }; });
		});
		var volts = {}; uf.keys().forEach(function (k) { var i = node[uf.f(k)], r = isl.f(String(i)); volts[k] = { V: S.V[i], node: i, live: act.some(function (e) { return isl.f(String(e.a)) === r && e.p.t === "batt"; }) }; });
		return { parts: out, volts: volts, shorted: shorted, forced: forced, conv: S.conv, nodes: cnt, N: N, act: act };
	}
	/* total resistance seen by the only battery, reduced step by step: series = same current, parallel = same two nodes.
	 * -> {R, steps: [{kind, names, R, name}]} or {bridge: true} when plain series / parallel rules are not enough, or null (no battery, several batteries, bent parts, open circuit) */
	function reduce(parts, sol) {
		var bats = sol.act.filter(function (e) { return e.p.t === "batt"; }); if (bats.length !== 1) return null; var a = bats[0].a, b = bats[0].b, E = [], bad = false;
		sol.act.forEach(function (e) { if (e.p.t === "batt") return; var R = ohms(e.p); if (!R) { if (Math.abs(sol.parts[e.p.id].i) > 1e-9) bad = true; return; } E.push({ a: e.a, b: e.b, R: R, n: e.p.name || e.p.id, one: true }); }); if (bad) return null;
		/* throw away dead ends and loops that hang on one point: no current goes there */
		function prune() { for (;;) { var deg = {}; E = E.filter(function (e) { return e.a !== e.b; }); E.forEach(function (e) { deg[e.a] = (deg[e.a] || 0) + 1; deg[e.b] = (deg[e.b] || 0) + 1; }); var k = E.filter(function (e) { return !((deg[e.a] === 1 && e.a !== a && e.a !== b) || (deg[e.b] === 1 && e.b !== a && e.b !== b)); }); if (k.length === E.length) return; E = k; } }
		var con = UF(); E.forEach(function (e) { con.u(String(e.a), String(e.b)); }); if (con.f(String(a)) !== con.f(String(b))) return null; prune(); if (!E.length) return null;
		var steps = [], c = 0; function nm() { return "R" + String.fromCharCode(65 + c++); }
		for (var guard = 0; guard < 200 && E.length > 1; guard++) {
			var done = false, i, j; prune(); if (E.length <= 1) break;
			for (i = 0; i < E.length && !done; i++) { var gr = E.filter(function (e) { return (e.a === E[i].a && e.b === E[i].b) || (e.a === E[i].b && e.b === E[i].a); }); if (gr.length > 1) { var g = 0; gr.forEach(function (e) { g += 1 / e.R; }); var q = { a: E[i].a, b: E[i].b, R: 1 / g, n: nm() }; steps.push({ kind: "parallel", names: gr.map(function (e) { return e.n; }), Rs: gr.map(function (e) { return e.R; }), R: q.R, name: q.n }); E = E.filter(function (e) { return gr.indexOf(e) < 0; }); E.push(q); done = true; } }
			if (done) continue;
			var at = {}; E.forEach(function (e) { (at[e.a] = at[e.a] || []).push(e); (at[e.b] = at[e.b] || []).push(e); });
			for (var n in at) { if (+n === a || +n === b || at[n].length !== 2) continue; /* walk the whole chain through nodes with exactly two parts */ var chain = [at[n][0], at[n][1]], endA = chain[0].a === +n ? chain[0].b : chain[0].a, endB = chain[1].a === +n ? chain[1].b : chain[1].a;
				while (endA !== a && endA !== b && at[endA].length === 2) { var o = at[endA][0] === chain[0] ? at[endA][1] : at[endA][0]; if (chain.indexOf(o) >= 0) break; chain.unshift(o); endA = o.a === endA ? o.b : o.a; }
				while (endB !== a && endB !== b && at[endB].length === 2) { o = at[endB][0] === chain[chain.length - 1] ? at[endB][1] : at[endB][0]; if (chain.indexOf(o) >= 0) break; chain.push(o); endB = o.a === endB ? o.b : o.a; }
				var s = 0; chain.forEach(function (e) { s += e.R; }); var z = { a: endA, b: endB, R: s, n: nm() }; steps.push({ kind: "series", names: chain.map(function (e) { return e.n; }), Rs: chain.map(function (e) { return e.R; }), R: s, name: z.n }); E = E.filter(function (e) { return chain.indexOf(e) < 0; }); E.push(z); done = true; break; }
			if (!done) return { bridge: true, steps: steps };
		}
		prune(); if (E.length !== 1) return { bridge: true, steps: steps }; return { R: E[0].R, steps: steps, only: E[0].n };
	}
	var C = { solve: solve, reduce: reduce, iv: iv, ohms: ohms, ldrR: ldrR, thermR: thermR, isZero: isZero, isOpen: isOpen, gauss: gauss, key: key };
	if (typeof module !== "undefined" && module.exports) module.exports = C; root.MESCirc = C;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Circuit Simulator (mes.fm/circuit-simulator). Solver = MESCirc (lib.js), page helpers = MESKit. A circuit is saved / shared as one string: "b_0_3_0_1_9_0~w_0_1_0_0~..." */
(function () {
	"use strict";
	var M = window.MESCirc, K = window.MESKit, root = document.getElementById("cs"); if (!M || !root) return;
	var $ = K.$, sig = K.sig, si = K.si;
	/* code, name, label letter, values [key, label, unit, min, max, log/step, default, hardMin, hardMax] */
	var T = {
		wire: { c: "w", n: "Wire", v: [] }, batt: { c: "b", n: "Battery", l: "B", v: [["V", "Voltage (emf)", "V", 0.5, 24, 0.5, 9, 0.001, 1e5], ["r", "Internal resistance", "Ω", 0, 5, 0.05, 0, 0, 1e5]] }, res: { c: "r", n: "Resistor", l: "R", v: [["R", "Resistance", "Ω", 1, 10000, "log", 100, 0.001, 1e9]] },
		bulb: { c: "l", n: "Bulb", l: "L", v: [["V0", "Made for", "V", 1, 24, 0.5, 6, 0.1, 1000], ["P0", "Power at that voltage", "W", 0.1, 60, "log", 3, 0.001, 1e4], ["hot", "", "", 0, 1, 1, 0]] }, sw: { c: "s", n: "Switch", l: "S", v: [["on", "", "", 0, 1, 1, 0]] },
		amm: { c: "a", n: "Ammeter", l: "A", v: [] }, volt: { c: "v", n: "Voltmeter", l: "V", v: [] }, fuse: { c: "f", n: "Fuse", l: "F", v: [["Imax", "Melts above", "A", 0.1, 13, "log", 3, 0.001, 1000], ["blown", "", "", 0, 1, 1, 0]] },
		diode: { c: "d", n: "Diode", l: "D", v: [] }, led: { c: "e", n: "LED", l: "LED", v: [] }, ldr: { c: "p", n: "LDR (light)", l: "LDR", v: [["lux", "Light on it", "lux", 1, 10000, "log", 300, 0.1, 1e5]] }, therm: { c: "t", n: "Thermistor", l: "T", v: [["T", "Temperature", "°C", 0, 100, 1, 25, -50, 200]] }, motor: { c: "m", n: "Motor (stalled)", l: "M", v: [["R", "Coil resistance", "Ω", 0.5, 100, "log", 10, 0.01, 1e5]] } };
	delete T.motor; var CODE = {}; for (var k0 in T) CODE[T[k0].c] = k0;
	var ORDER = ["wire", "batt", "res", "bulb", "sw", "amm", "volt", "led", "diode", "fuse", "ldr", "therm"];
	function enc(ps) { return ps.map(function (p) { return [T[p.t].c, p.x1, p.y1, p.x2, p.y2].concat(T[p.t].v.map(function (v) { var x = p[v[0]]; return typeof x === "boolean" ? (x ? 1 : 0) : +(+x).toPrecision(5); })).join("_"); }).join("~"); }
	var uid = 0; function make(t, x1, y1, x2, y2, vals) { var p = { id: "p" + ++uid, t: t, x1: x1, y1: y1, x2: x2, y2: y2 }; T[t].v.forEach(function (v, i) { var x = vals && vals[i] != null && isFinite(+vals[i]) ? +vals[i] : v[6]; p[v[0]] = v[2] === "" ? !!+x : K.clamp(x, v[7], v[8]); }); return p; }
	function dec(s) { var out = [], used = {}; String(s || "").split("~").slice(0, 600).forEach(function (q) { var a = q.split("_"), t = CODE[a[0]], n = a.slice(1, 5).map(Number); if (!t || n.length < 4 || n.some(function (v) { return !isFinite(v) || v !== Math.round(v) || Math.abs(v) > 200; })) return; var dx = n[2] - n[0], dy = n[3] - n[1]; if ((dx && dy) || (!dx && !dy)) return; var k = [Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])].join(); if (used[k]) return; used[k] = 1; if (t === "wire") steps(n[0], n[1], n[2], n[3]).forEach(function (w) { out.push(make("wire", w[0], w[1], w[2], w[3])); }); else out.push(make(t, n[0], n[1], n[2], n[3], a.slice(5))); }); return out; }
	function steps(x1, y1, x2, y2) { var o = [], sx = Math.sign(x2 - x1), sy = Math.sign(y2 - y1); while (x1 !== x2 || y1 !== y2) { o.push([x1, y1, x1 + sx, y1 + sy]); x1 += sx; y1 += sy; } return o; }

	/* ---------- examples (x right, y down; a battery's second end is +) ---------- */
	var FR = "~w_0_1_0_0~w_0_4_0_3";   // the battery's own two leads at the left edge
	var EX = [
		["one", "One bulb", "b_0_3_0_1_6_0" + FR + "~w_0_0_1_0~s_1_0_3_0_1~w_3_0_5_0~w_5_0_5_1~l_5_1_5_3_6_3_0~w_5_3_5_4~w_5_4_0_4"],
		["ser", "Two bulbs in series", "b_0_3_0_1_6_0" + FR + "~w_0_0_1_0~s_1_0_3_0_1~w_3_0_6_0~w_6_0_6_1~l_6_1_6_3_6_3_0~w_6_3_6_4~w_6_4_4_4~l_4_4_2_4_6_3_0~w_2_4_0_4"],
		["par", "Two bulbs in parallel", "b_0_3_0_1_6_0" + FR + "~w_0_0_3_0~w_3_0_7_0~s_3_0_3_2_1~l_3_2_3_4_6_3_0~s_7_0_7_2_1~l_7_2_7_4_6_3_0~w_7_4_3_4~w_3_4_0_4"],
		["ohm", "Ohm's law with meters", "b_0_3_0_1_9_0" + FR + "~w_0_0_1_0~a_1_0_3_0~w_3_0_5_0~w_5_0_5_1~r_5_1_5_3_150~w_5_3_5_4~w_5_4_0_4~w_5_1_8_1~v_8_1_8_3~w_8_3_5_3"],
		["mix", "Series and parallel together", "b_0_3_0_1_12_0" + FR + "~w_0_0_1_0~r_1_0_3_0_100~w_3_0_4_0~w_4_0_4_1~r_4_1_4_3_300~w_4_3_4_4~w_4_0_7_0~w_7_0_7_1~r_7_1_7_3_600~w_7_3_7_4~w_7_4_0_4"],
		["int", "Internal resistance", "b_0_3_0_1_9_1.5" + FR + "~w_0_0_3_0~v_3_1_3_3~w_3_0_3_1~w_3_3_3_4~w_3_0_4_0~s_4_0_6_0_1~w_6_0_8_0~w_8_0_8_1~r_8_1_8_3_4.5~w_8_3_8_4~w_8_4_0_4"],
		["ldr", "Light sensor", "b_0_4_0_2_9_0~w_0_2_0_0~w_0_0_4_0~r_4_0_4_2_10000~w_4_2_4_3~p_4_3_4_5_300~w_4_5_4_6~w_4_6_0_6~w_0_6_0_4~w_4_3_7_3~v_7_3_7_5~w_7_5_4_5"],
		["led", "LED with its resistor", "b_0_3_0_1_9_0" + FR + "~w_0_0_1_0~r_1_0_3_0_330~w_3_0_5_0~w_5_0_5_1~e_5_1_5_3~w_5_3_5_4~a_5_4_3_4~w_3_4_0_4"],
		["fus", "Short circuit and fuse", "b_0_3_0_1_12_0.05" + FR + "~w_0_0_1_0~f_1_0_3_0_5_0~w_3_0_4_0~w_4_0_8_0~w_8_0_8_1~l_8_1_8_3_12_24_0~w_8_3_8_4~w_8_4_4_4~w_4_4_0_4~w_4_0_4_1~s_4_1_4_3_0~w_4_3_4_4"],
		["whe", "Bridge", "b_0_4_0_2_10_0~w_0_2_0_0~w_0_0_3_0~w_3_0_7_0~r_3_0_3_2_100~r_3_4_3_6_200~w_3_2_3_4~r_7_0_7_2_150~r_7_4_7_6_100~w_7_2_7_4~w_3_3_4_3~a_4_3_6_3~w_6_3_7_3~w_7_6_3_6~w_3_6_0_6~w_0_6_0_4"],
		["new", "Empty board", ""]];
	var SAY = { one: "A complete loop. Tap the switch to break it.", ser: "One path: the same current goes through both bulbs, and they share the battery's voltage.", par: "Two paths: each bulb gets the full voltage. Each switch controls its own bulb.", ohm: "The ammeter is in the loop, the voltmeter is across the resistor. V ÷ I gives the resistance.", mix: "R2 and R3 are in parallel, and R1 is in series with the pair.", "int": "The battery has 1.5 Ω inside it. Open the switch: the voltmeter rises to the full 9 V.", ldr: "Tap the LDR and change the light. In the dark its share of the voltage goes up.", led: "The resistor keeps the current near 20 mA. Without it the LED would burn out.", fus: "Tap the switch S1: it shorts the battery, the fuse melts and saves the wires.", whe: "The bridge is out of balance, so the ammeter shows a current. Make R4 300 Ω to bring it to zero." };

	var st = K.store("mes-circuit:v1", { c: EX[3][2], elec: false, volt: false, sym: "uk", run: true }, ["c", "elec", "volt", "sym"]), S = st.S;
	var parts = dec(S.c), sel = null, armed = null, sol = null, undo = [], redo = [], view = null, temp = null, erased = null, note = "";
	function names() { var n = {}; parts.forEach(function (p) { var l = T[p.t].l; if (!l) return; n[l] = (n[l] || 0) + 1; p.name = l + n[l]; }); }
	function byId(id) { return parts.filter(function (p) { return p.id === id; })[0] || null; }

	/* ---------- editing ---------- */
	function snap() { undo.push(enc(parts)); if (undo.length > 100) undo.shift(); redo = []; }
	function load(str) { parts = dec(str); sel = null; refit(); }
	function solveAll() {
		names(); sol = M.solve(parts); var guard = 0, blew = [];
		while (guard++ < 12) { var b = parts.filter(function (p) { return p.t === "fuse" && !p.blown && Math.abs(sol.parts[p.id].i) > p.Imax; }); if (!b.length) break; b.sort(function (a, c) { return Math.abs(sol.parts[c.id].i) / c.Imax - Math.abs(sol.parts[a.id].i) / a.Imax; }); b[0].blown = true; blew.push(b[0].name); sol = M.solve(parts); }
		if (blew.length) K.toast("Fuse " + blew.join(", ") + " melted. Tap it to put in a new one.");
	}
	function changed(quiet) { solveAll(); S.c = enc(parts); st.save(); paint(quiet); }
	function mids(skip) { var o = {}; parts.forEach(function (p) { if (p.t === "wire" || p === skip) return; steps(p.x1, p.y1, p.x2, p.y2).slice(1).forEach(function (s) { o[s[0] + "," + s[1]] = p; }); }); return o; }
	function ends(skip) { var o = {}; parts.forEach(function (p) { if (p === skip) return; [[p.x1, p.y1], [p.x2, p.y2]].forEach(function (q) { var k = q.join(); (o[k] = o[k] || []).push(p); }); }); return o; }
	function segKey(a, b, c, d) { return Math.min(a, c) + "," + Math.min(b, d) + "," + Math.max(a, c) + "," + Math.max(b, d); }
	/* can a part of 2+ steps sit here? wires under it are taken away; returns null or {cut: [wires]} */
	function room(x1, y1, x2, y2, skip) {
		var need = {}, cut = [], ok = true; steps(x1, y1, x2, y2).forEach(function (s) { need[segKey.apply(0, s)] = 1; });
		parts.forEach(function (p) { if (p === skip) return; steps(p.x1, p.y1, p.x2, p.y2).forEach(function (s) { if (need[segKey.apply(0, s)]) { if (p.t === "wire") cut.push(p); else ok = false; } }); });
		var e = ends(skip), m = mids(skip), inner = steps(x1, y1, x2, y2).slice(1); inner.forEach(function (s) { var k = s[0] + "," + s[1]; if (m[k] || (e[k] || []).some(function (p) { return cut.indexOf(p) < 0; })) ok = false; });
		if (m[x1 + "," + y1] || m[x2 + "," + y2]) ok = false; return ok ? { cut: cut } : null;
	}
	function place(t, x1, y1, x2, y2, vals) { var r = room(x1, y1, x2, y2); if (!r) { K.toast("No room there: a part needs two free steps"); return null; } parts = parts.filter(function (p) { return r.cut.indexOf(p) < 0; }); var p = make(t, x1, y1, x2, y2, vals); if (t === "sw") p.on = true; parts.push(p); return p; }
	function addWire(path) { var m = mids(), have = {}; parts.forEach(function (p) { steps(p.x1, p.y1, p.x2, p.y2).forEach(function (s) { have[segKey.apply(0, s)] = 1; }); }); var n = 0; for (var i = 1; i < path.length; i++) steps(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]).forEach(function (s) { if (have[segKey.apply(0, s)] || m[s[0] + "," + s[1]] || m[s[2] + "," + s[3]]) return; parts.push(make("wire", s[0], s[1], s[2], s[3])); have[segKey.apply(0, s)] = 1; n++; }); return n; }
	/* an L-shaped way from a to b that does not run through a part */
	function route(a, b) { var m = mids(), A = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]]], B = [[a[0], a[1]], [a[0], b[1]], [b[0], b[1]]]; function bad(P) { var c = 0; for (var i = 1; i < P.length; i++) steps(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]).forEach(function (s) { if (m[s[0] + "," + s[1]] || m[s[2] + "," + s[3]]) c++; }); return c; } var first = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? [A, B] : [B, A]; return bad(first[0]) <= bad(first[1]) ? first[0] : first[1]; }
	/* a wire is tapped: the whole straight or bent run up to the next junction or part is selected */
	function run(w) { var e = ends(), out = [w], q = [[w.x1, w.y1], [w.x2, w.y2]]; while (q.length) { var pt = q.pop(), l = e[pt.join()] || []; if (l.length !== 2) continue; l.forEach(function (p) { if (p.t === "wire" && out.indexOf(p) < 0) { out.push(p); q.push(p.x1 === pt[0] && p.y1 === pt[1] ? [p.x2, p.y2] : [p.x1, p.y1]); } }); } return out; }
	function selParts() { var p = byId(sel); return !p ? [] : p.t === "wire" ? run(p) : [p]; }
	function del() { var d = selParts(); if (!d.length) return; snap(); parts = parts.filter(function (p) { return d.indexOf(p) < 0; }); sel = null; changed(); }
	function turn(p) { var L = Math.abs(p.x2 - p.x1) + Math.abs(p.y2 - p.y1), cx = (p.x1 + p.x2) / 2, cy = (p.y1 + p.y2) / 2, dx = Math.sign(p.x2 - p.x1), dy = Math.sign(p.y2 - p.y1), c = p.t; for (var i = 0; i < 2; i++) { var nx = -dy, ny = dx, x1 = cx - nx * L / 2, y1 = cy - ny * L / 2, x2 = cx + nx * L / 2, y2 = cy + ny * L / 2; if (L % 2) { x1 = p.x1; y1 = p.y1; x2 = x1 + nx * L; y2 = y1 + ny * L; } var r = room(x1, y1, x2, y2, p); if (r) { snap(); parts = parts.filter(function (q) { return r.cut.indexOf(q) < 0; }); p.x1 = x1; p.y1 = y1; p.x2 = x2; p.y2 = y2; changed(); return; } dx = nx; dy = ny; } K.toast("No room to turn it here"); }
	function flip(p) { snap(); var a = p.x1, b = p.y1; p.x1 = p.x2; p.y1 = p.y2; p.x2 = a; p.y2 = b; changed(); }
	function move(p, dx, dy) { var r = room(p.x1 + dx, p.y1 + dy, p.x2 + dx, p.y2 + dy, p); if (!r) return false; parts = parts.filter(function (q) { return r.cut.indexOf(q) < 0; }); p.x1 += dx; p.x2 += dx; p.y1 += dy; p.y2 += dy; return true; }
	function tapPart(p) { if (p.t === "sw") { snap(); p.on = !p.on; sel = p.id; changed(); return; } if (p.t === "fuse" && p.blown) { snap(); p.blown = false; sel = p.id; changed(); return; } sel = sel === p.id && p.t === "wire" ? null : p.id; paint(); }

	/* ---------- picture ---------- */
	var cv = $("cs-c"), wrap = $("cs-wrap"), bar = $("cs-bar");
	function bounds() { if (!parts.length) return [0, 0, 8, 4]; var b = [1e9, 1e9, -1e9, -1e9]; parts.forEach(function (p) { b[0] = Math.min(b[0], p.x1, p.x2); b[1] = Math.min(b[1], p.y1, p.y2); b[2] = Math.max(b[2], p.x1, p.x2); b[3] = Math.max(b[3], p.y1, p.y2); }); return b; }
	function fit(w, h) { var b = bounds(), top = 52, bot = (bar.offsetHeight || 60) + 4, lab = parts.some(function (p) { return p.t !== "wire" && p.x1 === p.x2 && p.x1 === b[2]; }) ? 52 : 0, bw = Math.max(b[2] - b[0], 5) + (lab ? 1.4 : 2.2), bh = Math.max(b[3] - b[1], 3) + 1.7, c = K.clamp(Math.min((w - lab) / bw, (h - top - bot) / bh), 14, 78); return { c: c, x: (w - lab) / 2 - c * (b[0] + b[2]) / 2, y: top + (h - top - bot) / 2 - c * (b[1] + b[3]) / 2, w: w, h: h }; }
	function refit() { view = stage && stage.w ? fit(stage.w, stage.h) : null; }
	function X(x) { return view.x + x * view.c; } function Y(y) { return view.y + y * view.c; }
	function g(p) { return [(p.x - view.x) / view.c, (p.y - view.y) / view.c]; }
	function near(p) { var q = g(p); return [Math.round(q[0]), Math.round(q[1])]; }
	/* a symbol drawn from (-L/2,0) to (L/2,0) in cell units u, terminal 1 on the left */
	function symbol(x, t, p, L, u, col, o) {
		o = o || {}; var P = K.pal(), h = 0.32 * u, lw = Math.max(1.8, u * 0.055), a = 0.5 * u; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = lw; x.lineCap = "round"; x.lineJoin = "round";
		function ln(q) { x.beginPath(); q.forEach(function (r, i) { if (i) x.lineTo(r[0], r[1]); else x.moveTo(r[0], r[1]); }); x.stroke(); } function leads(q) { ln([[-L / 2, 0], [-q, 0]]); ln([[q, 0], [L / 2, 0]]); } function box(w, hh) { x.beginPath(); x.rect(-w, -hh, 2 * w, 2 * hh); x.fillStyle = P.bg; x.fill(); x.stroke(); }
		if (t === "wire") ln([[-L / 2, 0], [L / 2, 0]]);
		else if (t === "batt") { var two = (p.V || 9) > 1.6, z = two ? [-0.26, -0.1, 0.1, 0.26] : [-0.08, 0.08]; ln([[-L / 2, 0], [z[0] * u, 0]]); ln([[z[z.length - 1] * u, 0], [L / 2, 0]]); z.forEach(function (q, i) { var lg = i % 2; x.lineWidth = lg ? lw : lw * 2; ln([[q * u, -(lg ? 0.42 : 0.22) * u], [q * u, (lg ? 0.42 : 0.22) * u]]); }); x.lineWidth = lw; if (two) { x.setLineDash([2, 4]); ln([[-0.1 * u, 0], [0.1 * u, 0]]); x.setLineDash([]); } }
		else if (t === "res" || t === "ldr" || t === "therm") {
			leads(a); if (S.sym === "us") { var q = [[-a, 0]]; for (var i = 0; i < 6; i++) q.push([-a + a * 2 * (i + 0.5) / 6, (i % 2 ? 1 : -1) * 0.2 * u]); q.push([a, 0]); ln(q); } else box(a, 0.18 * u);
			if (t === "therm") ln([[-0.5 * u, 0.36 * u], [-0.32 * u, 0.36 * u], [0.32 * u, -0.36 * u]]); if (t === "ldr") { [-0.12, 0.12].forEach(function (d) { K.arrow(x, (d - 0.3) * u, -0.62 * u, (d - 0.08) * u, -0.27 * u, P.orange, lw * 0.8, 0.16 * u); }); } }
		else if (t === "bulb") { leads(h * 1.05); if (o.glow > 0) { var gl = Math.min(1.2, o.glow), rr = u * (0.45 + 0.75 * Math.sqrt(gl)), gr = x.createRadialGradient(0, 0, 0, 0, 0, rr); gr.addColorStop(0, "rgba(255,214,70," + Math.min(0.95, 0.25 + 0.7 * gl) + ")"); gr.addColorStop(1, "rgba(255,190,40,0)"); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, rr, 0, 7); x.fill(); } x.beginPath(); x.arc(0, 0, h * 1.05, 0, 7); x.fillStyle = o.glow > 0.02 ? "rgba(255,226,110," + Math.min(1, 0.3 + o.glow) + ")" : P.bg; x.fill(); x.stroke(); var d = h * 0.74; if (o.glow > 0.25) x.strokeStyle = "#7a4b00"; ln([[-d, -d], [d, d]]); ln([[-d, d], [d, -d]]); }
		else if (t === "sw") { var on = p.on; ln([[-L / 2, 0], [-0.42 * u, 0]]); ln([[0.42 * u, 0], [L / 2, 0]]); ln([[-0.42 * u, 0], on ? [0.42 * u, 0] : [0.34 * u, -0.46 * u]]); K.dot(x, -0.42 * u, 0, lw * 1.5, col); K.dot(x, 0.42 * u, 0, lw * 1.5, col); }
		else if (t === "amm" || t === "volt") { leads(h * 1.15); x.beginPath(); x.arc(0, 0, h * 1.15, 0, 7); x.fillStyle = P.bg; x.fill(); x.stroke(); x.save(); x.rotate(-(o.rot || 0)); K.text(x, t === "amm" ? "A" : "V", 0, 1, u * 0.42, col, "center", 700); x.restore(); }
		else if (t === "fuse") { leads(a); x.beginPath(); x.rect(-a, -0.16 * u, 2 * a, 0.32 * u); x.fillStyle = P.bg; x.fill(); x.stroke(); if (p.blown) { ln([[-a, 0], [-0.16 * u, 0]]); ln([[0.16 * u, 0], [a, 0]]); x.strokeStyle = P.red; ln([[-0.12 * u, -0.1 * u], [0.02 * u, 0.02 * u]]); ln([[0.12 * u, 0.1 * u], [0, 0]]); } else ln([[-a, 0], [a, 0]]); }
		else if (t === "diode" || t === "led") { leads(0.26 * u); if (o.glow > 0) { var g2 = x.createRadialGradient(0, 0, 0, 0, 0, u * 0.9); g2.addColorStop(0, "rgba(255,70,60," + Math.min(0.9, 0.3 + 0.6 * o.glow) + ")"); g2.addColorStop(1, "rgba(255,70,60,0)"); x.fillStyle = g2; x.beginPath(); x.arc(0, 0, u * 0.9, 0, 7); x.fill(); } x.beginPath(); x.moveTo(-0.26 * u, -0.28 * u); x.lineTo(-0.26 * u, 0.28 * u); x.lineTo(0.26 * u, 0); x.closePath(); x.fillStyle = o.glow > 0.02 ? "#ff6a5e" : P.bg; x.fill(); x.stroke(); ln([[0.26 * u, -0.28 * u], [0.26 * u, 0.28 * u]]); if (t === "led") [-0.02, 0.2].forEach(function (d) { K.arrow(x, d * u, -0.34 * u, (d + 0.2) * u, -0.64 * u, P.red, lw * 0.8, 0.15 * u); }); }
	}
	function glow(p) { var r = sol.parts[p.id]; if (p.t === "bulb") return Math.max(0, r.p / p.P0); if (p.t === "led") return Math.max(0, r.i / 0.02); return 0; }
	function value(p) { switch (p.t) { case "batt": return sig(p.V) + " V"; case "res": return si(p.R, "Ω"); case "bulb": return sig(p.V0) + " V " + si(p.P0, "W"); case "amm": return si(Math.abs(sol.parts[p.id].i), "A"); case "volt": return si(Math.abs(sol.parts[p.id].v), "V"); case "fuse": return p.blown ? "melted" : si(p.Imax, "A"); case "ldr": return si(M.ldrR(p.lux), "Ω"); case "therm": return sig(p.T) + " °C"; case "sw": return p.on ? "closed" : "open"; } return ""; }
	function vcol(v, vmax, P) { var t = vmax > 0 ? K.clamp(v / vmax, 0, 1) : 0, a = P.dark ? [90, 140, 255] : [30, 80, 210], b = P.dark ? [255, 110, 100] : [205, 30, 30]; return "rgb(" + a.map(function (c, i) { return Math.round(c + (b[i] - c) * t); }).join() + ")"; }
	var phase = 0, scaleC = 1, dotQ = 0.05;
	function draw(x, w, h, P) {
		if (!view || ((view.w !== w || view.h !== h) && !ptr.busy())) view = fit(w, h); var c = view.c, i, j, x0 = Math.ceil(-view.x / c), y0 = Math.ceil(-view.y / c), hb = h - (bar.offsetHeight || 60);
		x.fillStyle = P.bg; x.fillRect(0, 0, w, h); x.fillStyle = P.dark ? "#3b4758" : "#c3ccd8"; for (i = x0; X(i) < w; i++) for (j = y0; Y(j) < hb; j++) { x.beginPath(); x.arc(X(i), Y(j), 1.7, 0, 7); x.fill(); }
		var vs = Object.keys(sol.volts).map(function (k) { return sol.volts[k].live ? sol.volts[k].V : 0; }), vmin = Math.min.apply(0, vs.concat(0)), vmax = Math.max.apply(0, vs.concat(0)) - vmin, hot = selParts().map(function (p) { return p.id; });
		var wireCol = P.ink; parts.forEach(function (p) {
			if (temp && temp.hide === p.id) return; var on = hot.indexOf(p.id) >= 0, L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1) * c, rot = Math.atan2(p.y2 - p.y1, p.x2 - p.x1), mx = X((p.x1 + p.x2) / 2), my = Y((p.y1 + p.y2) / 2), col = p.t === "wire" ? wireCol : P.ink, a = sol.volts[M.key(p.x1, p.y1)];
			if (S.volt && p.t === "wire" && a && a.live) col = vcol(a.V - vmin, vmax, P);
			if (on) { x.globalAlpha = 0.25; K.line(x, X(p.x1), Y(p.y1), X(p.x2), Y(p.y2), P.blue, p.t === "wire" ? 13 : c * 0.95); x.globalAlpha = 1; }
			x.save(); x.translate(mx, my); x.rotate(rot); symbol(x, p.t, p, L, c, col, { rot: rot, glow: glow(p) }); x.restore();
		});
		/* joints and loose ends */
		var e = ends(); Object.keys(e).forEach(function (k) { var q = k.split(","), l = e[k]; if (l.length > 2) K.dot(x, X(+q[0]), Y(+q[1]), Math.max(3.2, c * 0.085), P.ink); else if (l.length === 1) { x.beginPath(); x.arc(X(+q[0]), Y(+q[1]), Math.max(4, c * 0.11), 0, 7); x.fillStyle = P.bg; x.fill(); x.strokeStyle = P.red; x.lineWidth = 2; x.stroke(); } });
		/* moving charges */
		parts.forEach(function (p) { if (temp && temp.hide === p.id) return; var cur = sol.parts[p.id].i; if (Math.abs(cur) < 1e-9 || !isFinite(cur)) return; var L = Math.abs(p.x2 - p.x1) + Math.abs(p.y2 - p.y1), dir = (S.elec ? -1 : 1), v = K.clamp(cur * scaleC, -6, 6) * dir, ph = ((phase * v) % 0.5 + 0.5) % 0.5; for (var s = ph; s < L - 1e-9; s += 0.5) { var t = s / L; if (p.t === "batt" && Math.abs(s - L / 2) < 0.34) continue; K.dot(x, X(p.x1 + (p.x2 - p.x1) * t), Y(p.y1 + (p.y2 - p.y1) * t), Math.max(3, c * 0.085), S.elec ? P.blue : P.orange); } });
		/* names and values */
		var fs = K.clamp(c * 0.27, 10.5, 14); parts.forEach(function (p) { if (p.t === "wire" || (temp && temp.hide === p.id)) return; var hz = p.y1 === p.y2, mx = X((p.x1 + p.x2) / 2), my = Y((p.y1 + p.y2) / 2), meter = p.t === "amm" || p.t === "volt", col = meter ? P.blue : P.ink, v = value(p), up = p.t === "ldr" || p.t === "led" ? 0.86 : 0.62; if (hz) K.tag(x, (p.name || "") + (v ? " · " + v : ""), mx, my + (p.t === "ldr" || p.t === "led" || p.t === "sw" ? 0.48 : -up) * c, col, P, "center", fs); else { K.tag(x, p.name || "", mx + 0.5 * c, my - (v ? fs * 0.75 : 0), col, P, "left", fs); if (v) K.tag(x, v, mx + 0.5 * c, my + fs * 0.75, col, P, "left", fs); } if (p.t === "batt") { K.text(x, "+", hz ? X(p.x2 + (p.x1 < p.x2 ? -0.42 : 0.42)) : mx - 0.36 * c, hz ? my - 0.34 * c : Y(p.y2 + (p.y1 < p.y2 ? -0.42 : 0.42)), fs + 5, P.red, "center", 700); } });
		var s1 = byId(sel); if (s1 && s1.t !== "wire" && !temp) { K.handle(x, X(s1.x1), Y(s1.y1), P.blue, P); K.handle(x, X(s1.x2), Y(s1.y2), P.blue, P); }
		if (temp) { x.globalAlpha = 0.75; if (temp.path) for (i = 1; i < temp.path.length; i++) K.line(x, X(temp.path[i - 1][0]), Y(temp.path[i - 1][1]), X(temp.path[i][0]), Y(temp.path[i][1]), P.blue, 4, [6, 5]); if (temp.part) { var q = temp.part, ok = room(q.x1, q.y1, q.x2, q.y2, byId(temp.hide)); x.save(); x.translate(X((q.x1 + q.x2) / 2), Y((q.y1 + q.y2) / 2)); x.rotate(Math.atan2(q.y2 - q.y1, q.x2 - q.x1)); symbol(x, q.t, q, Math.hypot(q.x2 - q.x1, q.y2 - q.y1) * c, c, ok ? P.blue : P.red, {}); x.restore(); } x.globalAlpha = 1; }
		if (!parts.length && !temp) K.text(x, "Drag a battery up here to begin", w / 2, (h - 40) / 2, 16, P.mut, "center", 600);
		if (S.volt && vmax > 0) { K.tag(x, sig(vmin) + " V", w - 60, hb - 14, vcol(0, 1, P), P, "right", 12); K.tag(x, sig(vmin + vmax) + " V", w - 10, hb - 14, vcol(1, 1, P), P, "right", 12); }
	}
	var ptr = { busy: function () { return false; } }, stage = K.stage(cv, { aspect: 1.75, aspectS: 0.92, min: 330, draw: draw });

	/* ---------- mouse and touch ---------- */
	function full() { return wrap.classList.contains("mes-fill") || document.fullscreenElement === wrap; }
	function partAt(p) { var q = g(p), best = null, bd = 0.42 + (p.touch ? 0.12 : 0); parts.forEach(function (o) { var L2 = Math.pow(o.x2 - o.x1, 2) + Math.pow(o.y2 - o.y1, 2), t = K.clamp(((q[0] - o.x1) * (o.x2 - o.x1) + (q[1] - o.y1) * (o.y2 - o.y1)) / L2, 0, 1), d = Math.hypot(o.x1 + t * (o.x2 - o.x1) - q[0], o.y1 + t * (o.y2 - o.y1) - q[1]) + (o.t === "wire" ? 0.12 : 0); if (d < bd) { bd = d; best = o; } }); return best; }
	ptr = K.pointer(cv, {
		hit: function (p) {
			if (!view) return null; if (armed) return { k: armed === "erase" ? "erase" : armed === "wire" ? "wire" : "new", t: armed, cursor: "crosshair" };
			var s = byId(sel), R = p.touch ? 24 : 14; if (s && s.t !== "wire") { if (Math.hypot(p.x - X(s.x1), p.y - Y(s.y1)) < R) return { k: "end", p: s, e: 1 }; if (Math.hypot(p.x - X(s.x2), p.y - Y(s.y2)) < R) return { k: "end", p: s, e: 2 }; }
			var o = partAt(p), q = g(p), n = near(p), dn = Math.hypot(q[0] - n[0], q[1] - n[1]), e = ends()[n.join()];
			if (e && dn < 0.36 && !(o && o.t !== "wire" && mids()[n.join()] === o)) return { k: "wire", o: o, cursor: "crosshair" }; if (o && o.t === "wire") return { k: "wire", o: o, cursor: "pointer" }; if (o) return { k: "part", p: o };
			if (p.touch && !full()) return null; return { k: "wire", cursor: "crosshair" };
		},
		miss: function () { if (sel) { sel = null; paint(); } },
		down: function (h, p) { h.a = near(p); h.q = g(p); if (h.k === "erase") { snap(); wipe(p); } },
		move: function (h, p) {
			var n = near(p);
			if (h.k === "wire") { temp = { path: route(h.a, n) }; }
			else if (h.k === "erase") wipe(p);
			else if (h.k === "part" || h.k === "end") {
				var o = h.p; if (h.k === "end") { var fx = h.e === 1 ? [o.x2, o.y2] : [o.x1, o.y1], q = g(p), dx = q[0] - fx[0], dy = q[1] - fx[1], z = Math.abs(dx) >= Math.abs(dy) ? [fx[0] + Math.sign(dx || 1) * Math.max(2, Math.round(Math.abs(dx))), fx[1]] : [fx[0], fx[1] + Math.sign(dy || 1) * Math.max(2, Math.round(Math.abs(dy)))]; temp = { hide: o.id, part: Object.assign({}, o, h.e === 1 ? { x1: z[0], y1: z[1] } : { x2: z[0], y2: z[1] }) }; }
				else { var q2 = g(p), ddx = Math.round(q2[0] - h.q[0]), ddy = Math.round(q2[1] - h.q[1]); temp = { hide: o.id, part: Object.assign({}, o, { x1: o.x1 + ddx, x2: o.x2 + ddx, y1: o.y1 + ddy, y2: o.y2 + ddy }) }; }
			} else if (h.k === "new") { var q3 = g(p), ex = q3[0] - h.a[0], ey = q3[1] - h.a[1], e2 = Math.abs(ex) >= Math.abs(ey) ? [h.a[0] + Math.sign(ex || 1) * Math.max(2, Math.round(Math.abs(ex))), h.a[1]] : [h.a[0], h.a[1] + Math.sign(ey || 1) * Math.max(2, Math.round(Math.abs(ey)))]; temp = { part: make(h.t, h.a[0], h.a[1], e2[0], e2[1]) }; }
			stage.ask();
		},
		up: function (h, p, tap) {
			var tm = temp; temp = null;
			if (h.k === "erase") { changed(); return; }
			if (tap) {
				if (h.k === "new") { var c = spot(p, h.t); snap(); var np = place(h.t, c[0], c[1], c[2], c[3]); if (np) sel = np.id; arm(null); changed(); return; }
				var o = h.p || h.o || partAt(p); if (o) tapPart(o); else { sel = null; paint(); } return;
			}
			if (h.k === "wire" && tm) { var before = enc(parts); if (addWire(tm.path)) { undo.push(before); redo = []; sel = null; } changed(); return; }
			if (tm && tm.part) {
				var q = tm.part, old = byId(tm.hide), r = room(q.x1, q.y1, q.x2, q.y2, old); if (!r) { K.toast("No room there: a part needs two free steps"); paint(); return; }
				if (old && old.x1 === q.x1 && old.y1 === q.y1 && old.x2 === q.x2 && old.y2 === q.y2) { paint(); return; }
				snap(); if (old) { parts = parts.filter(function (w) { return r.cut.indexOf(w) < 0; }); old.x1 = q.x1; old.y1 = q.y1; old.x2 = q.x2; old.y2 = q.y2; sel = old.id; } else { var n2 = place(q.t, q.x1, q.y1, q.x2, q.y2); if (n2) sel = n2.id; arm(null); } changed();
			}
		}
	});
	function wipe(p) { var o = partAt(p); if (o) { parts = parts.filter(function (q) { return q !== o; }); if (sel === o.id) sel = null; solveAll(); stage.ask(); } }
	/* where a dropped or tapped part goes: along the wire it lands on, else level, around the nearest grid point */
	function spot(p, t) { var q = g(p), w = partAt(p), vert = w && w.t === "wire" && w.x1 === w.x2, c; if (vert) { c = [w.x1, Math.round(q[1])]; return t === "batt" ? [c[0], c[1] + 1, c[0], c[1] - 1] : [c[0], c[1] - 1, c[0], c[1] + 1]; } c = [Math.round(q[0]), Math.round(q[1])]; return [c[0] - 1, c[1], c[0] + 1, c[1]]; }

	/* ---------- the part bar ---------- */
	function arm(t) { armed = t; [].forEach.call(bar.children, function (b) { b.setAttribute("aria-pressed", b.dataset.t === t ? "true" : "false"); }); }
	bar.innerHTML = ORDER.concat("erase").map(function (t) { return "<button type='button' data-t='" + t + "' aria-pressed='false' title='" + (t === "erase" ? "Tap or sweep over parts to remove them" : t === "wire" ? "Draw wires (you can also just drag from any end)" : "Drag onto the board, or tap here and then on the board") + "'><canvas width='138' height='84'></canvas>" + (t === "erase" ? "Eraser" : T[t].n) + "</button>"; }).join("");
	function icons() { [].forEach.call(bar.children, function (b) { var c = b.firstChild, x = c.getContext("2d"), t = b.dataset.t, P = K.pal(); x.setTransform(3, 0, 0, 3, 0, 0); x.clearRect(0, 0, 46, 28); if (t === "erase") { x.save(); x.translate(23, 14); x.rotate(-0.5); x.fillStyle = P.dark ? "#ff9db0" : "#f08aa0"; x.fillRect(-13, -6, 26, 12); x.fillStyle = P.dark ? "#dfe5ee" : "#5a6675"; x.fillRect(3, -6, 10, 12); x.restore(); return; } x.save(); x.translate(23, t === "ldr" || t === "led" ? 18 : 14); symbol(x, t, { V: 9, on: false }, 42, 25, P.ink, { glow: t === "bulb" ? 0.35 : t === "led" ? 0.3 : 0 }); x.restore(); }); }
	(function () {
		var d = null; function ghost(e) { if (!d.g) { d.g = document.createElement("div"); d.g.className = "cs-ghost"; var c = document.createElement("canvas"); c.width = 138; c.height = 84; c.style.cssText = "width:69px;height:42px;display:block"; c.getContext("2d").drawImage(d.b.firstChild, 0, 0); d.g.appendChild(c); (document.fullscreenElement || document.body).appendChild(d.g); } d.g.style.left = e.clientX + "px"; d.g.style.top = e.clientY + "px"; }
		bar.addEventListener("pointerdown", function (e) { var b = e.target.closest("button"); if (!b || e.button > 0) return; d = { b: b, t: b.dataset.t, x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; });
		window.addEventListener("pointermove", function (e) { if (!d || e.pointerId !== d.id || d.t === "wire" || d.t === "erase") return; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return; if (!d.on && e.pointerType === "touch" && Math.abs(e.clientY - d.y) < Math.abs(e.clientX - d.x)) return; d.on = true; e.preventDefault(); ghost(e); var r = cv.getBoundingClientRect(), p = { x: e.clientX - r.left, y: e.clientY - r.top - (e.pointerType === "touch" ? 34 : 0), touch: true }; if (p.y < bar.offsetTop && p.y > 0 && p.x > 0 && p.x < r.width) { var c = spot(p, d.t); temp = { part: make(d.t, c[0], c[1], c[2], c[3]) }; } else temp = null; stage.ask(); }, { passive: false });
		function end(e) { if (!d || e.pointerId !== d.id) return; var o = d; d = null; if (o.g) o.g.remove(); if (o.on) { block = Date.now(); var tm = temp; temp = null; if (tm && e.type === "pointerup") { var q = tm.part; if (room(q.x1, q.y1, q.x2, q.y2)) snap(); var n = place(q.t, q.x1, q.y1, q.x2, q.y2); if (n) sel = n.id; arm(null); changed(); } else stage.ask(); } }
		window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end); var block = 0;
		bar.addEventListener("dragstart", function (e) { e.preventDefault(); });
		bar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b || Date.now() - block < 250) return; var t = b.dataset.t;
			if (e.detail === 0 && t !== "wire" && t !== "erase") { var bb = bounds(), y = parts.length ? bb[3] + 2 : 0, x = parts.length ? bb[0] : 2; snap(); var n = place(t, x, y, x + 2, y); if (n) sel = n.id; refit(); changed(); K.toast(T[t].n + " added below the circuit: move it with the arrow keys"); return; }   // keyboard: put it on the board
			arm(armed === t ? null : t); if (armed) K.toast(t === "wire" ? "Drag on the board to draw a wire. Tap Wire again when done." : t === "erase" ? "Tap or sweep over parts to remove them. Tap Eraser again when done." : "Now tap the board where it should go, or drag to turn it"); });
	})();
	cv.addEventListener("keydown", function (e) {
		var s = byId(sel), k = e.key; if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; } if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "y") { e.preventDefault(); doRedo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (k === "n" || k === "N") { var l = parts.filter(function (p) { return p.t !== "wire"; }), i = l.indexOf(s); if (l.length) { sel = l[(i + 1) % l.length].id; paint(); } } else if (k === "Escape" && (armed || sel)) { arm(null); sel = null; paint(); } else if (!s) return; else if (k === "Delete" || k === "Backspace") del(); else if (s.t === "wire") return; else if (k === "r" || k === "R") turn(s); else if (k === "f" || k === "F") flip(s); else if (k === "Enter" || k === " ") tapPart(s);
		else if (/^Arrow/.test(k)) { snap(); if (!move(s, k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0, k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : 0)) { undo.pop(); K.toast("No room there"); } changed(); } else return; e.preventDefault(); });
	function doUndo() { if (!undo.length) return; redo.push(enc(parts)); parts = dec(undo.pop()); sel = null; changed(); } function doRedo() { if (!redo.length) return; undo.push(enc(parts)); parts = dec(redo.pop()); sel = null; changed(); }
	$("cs-undo").addEventListener("click", doUndo); $("cs-redo").addEventListener("click", doRedo); $("cs-fit").addEventListener("click", function () { refit(); stage.ask(); });

	/* ---------- numbers ---------- */
	function paint(quiet) { if (!quiet) panel(); else live(); cards(); warn(); work(); table(); ivChart(); $("cs-undo").disabled = !undo.length; $("cs-redo").disabled = !redo.length; $("cs-elec").setAttribute("aria-pressed", S.elec); $("cs-volt").setAttribute("aria-pressed", S.volt); $("cs-sym").textContent = "Resistor symbol: " + (S.sym === "us" ? "zigzag (US)" : "box (UK / world)"); scaleDots(); stage.ask(); }
	function scaleDots() { var m = 0; parts.forEach(function (p) { var i = Math.abs(sol.parts[p.id].i); if (isFinite(i)) m = Math.max(m, i); }); if (m < 1e-9) { $("cs-dot").textContent = parts.length ? "No current flows, so the charges stand still." : ""; return; } var d = Math.pow(10, Math.floor(Math.log10(m) + 1e-9)); scaleC = 0.45 / d; dotQ = 0.5 / scaleC; $("cs-dot").textContent = "Each dot stands for " + si(dotQ, "C") + " of charge, " + (S.elec ? "drawn as electrons going from − to +" : "drawn as positive charge going from + to −") + ". Twice the current means twice the speed."; }
	function mv(p) { var r = sol.parts[p.id], bt = p.t === "batt"; return p.t === "volt" ? "reads <b>" + si(Math.abs(r.v), "V") + "</b>" + (r.floating ? " (not connected on both sides)" : "") : p.t === "amm" ? "reads <b>" + si(Math.abs(r.i), "A") + "</b>" : p.t === "wire" ? "carries <b>" + si(Math.abs(r.i), "A") + "</b>" : (isNaN(r.v) ? "" : "voltage <b>" + si(Math.abs(r.v), "V") + "</b> · ") + "current <b>" + si(Math.abs(r.i), "A") + "</b>" + (p.t === "sw" ? "" : " · power <b>" + si(Math.abs(r.p), "W") + "</b>") + (bt && r.i < -1e-9 ? " (being charged)" : ""); }
	function live() { var p = byId(sel), e = $("cs-live"); if (p && e) e.innerHTML = mv(p); }
	function panel() {
		var p = byId(sel), h = $("cs-sel"); if (!p) { h.innerHTML = "<span class='tu-note'>" + (note || "Tap a part to see its numbers and change its value. Drag from any end to draw a wire.") + "</span>"; return; }
		h.innerHTML = "<div class='cs-sh'><b>" + (p.t === "wire" ? "Wire" : T[p.t].n + " " + p.name) + "</b><span id='cs-live'></span>" + (p.t === "sw" ? "<button type='button' class='tu-btn tu-btn--primary' data-a='tog'>" + (p.on ? "Open it" : "Close it") + "</button>" : "") + (p.t === "fuse" && p.blown ? "<button type='button' class='tu-btn tu-btn--primary' data-a='tog'>New fuse</button>" : "") + (p.t !== "wire" ? "<button type='button' class='tu-btn' data-a='turn'>⟳ Turn</button>" + (/batt|diode|led/.test(p.t) ? "<button type='button' class='tu-btn' data-a='flip'>⇄ Swap ends</button>" : "") : "") + "<button type='button' class='tu-btn' data-a='del'>✕ Remove</button></div><div class='ph-grid' id='cs-vals'></div>" + (p.t === "bulb" ? "<label class='ph-check'><input type='checkbox' id='cs-hot'" + (p.hot ? " checked" : "") + "> <span>Real filament (its resistance rises as it gets hot)</span></label>" : "") + (p.t === "ldr" || p.t === "therm" ? "<p class='tu-note' id='cs-rn'></p>" : ""); live();
		var F = K.fields($("cs-vals"), T[p.t].v.filter(function (v) { return v[2] !== ""; }).map(function (v) { return { k: v[0], label: v[1], unit: v[2], min: v[3], max: v[4], log: v[5] === "log", step: v[5] === "log" ? 0 : v[5], hardMin: v[7], hardMax: v[8] }; }), function (k) { return p[k]; }, function (k, v) { if (panel.key !== p.id + k) { snap(); panel.key = p.id + k; } p[k] = v; F.paint(); rn(); changed(true); });
		function rn() { var e = $("cs-rn"); if (e) e.textContent = "Its resistance is now " + si(M.ohms(p), "Ω") + "."; } rn(); panel.key = "";
		var hb = $("cs-hot"); if (hb) hb.addEventListener("change", function () { snap(); p.hot = hb.checked; changed(true); });
	}
	$("cs-sel").addEventListener("click", function (e) { var b = e.target.closest("[data-a]"), p = byId(sel); if (!b || !p) return; var a = b.dataset.a; if (a === "del") del(); else if (a === "turn") turn(p); else if (a === "flip") flip(p); else if (a === "tog") tapPart(p); });
	function bats() { return parts.filter(function (p) { return p.t === "batt"; }); }
	function cards() { var b = bats(), tot = 0, h = "", rd = sol && !sol.shorted.length ? M.reduce(parts, sol) : null; b.forEach(function (p) { tot += sol.parts[p.id].p; }); if (b.length === 1) { var r = sol.parts[b[0].id]; h += K.card("Battery voltage", si(r.v, "V"), b[0].r > 0 ? "emf " + sig(b[0].V) + " V minus what is lost inside" : "", "red") + K.card("Current from the battery", r.short && r.ideal ? "huge" : si(r.i, "A"), "", "orange") + K.card("Total resistance", r.short ? "about 0 Ω" : rd && rd.R ? si(rd.R, "Ω") : Math.abs(r.i) > 1e-9 ? si(r.v / r.i, "Ω") : "open loop", r.short ? "" : "seen by the battery", "blue"); } else h += K.card("Batteries", b.length || "none", b.length ? "" : "add one to push the charge"); h += K.card("Power given out", sol.shorted.length ? "–" : si(tot, "W"), "energy each second", "green"); $("cs-cards").innerHTML = h; }
	function warn() {
		var w = []; if (sol.shorted.length) { var s = byId(sol.shorted[0]), r = sol.parts[s.id]; w.push("⚠ Short circuit: a path with no resistance joins both ends of " + s.name + ". " + (s.r > 0 ? "It gives " + si(s.V / s.r, "A") + ", limited only by its own " + sig(s.r) + " Ω." : "The current would be enormous.") + " In real life the wires and battery get dangerously hot."); }
		else if (sol.forced) w.push("⚠ Batteries with different voltages are joined directly. Very large currents flow between them.");
		parts.forEach(function (p) { var r = sol.parts[p.id]; if (p.t === "bulb" && r.p > p.P0 * 2.2) w.push(p.name + " gets " + sig(r.p / p.P0, 2) + " times its rated power. A real one would soon burn out."); if (p.t === "led" && r.i > 0.03) w.push(p.name + " carries " + si(r.i, "A") + ". Most LEDs burn out above about 30 mA: put a resistor in series."); if (p.t === "fuse" && p.blown) w.push(p.name + " has melted and broken the circuit. Tap it for a new one."); });
		var e = $("cs-warn"); e.hidden = !w.length; e.textContent = w.slice(0, 3).join(" ");
	}
	function work() {
		var b = bats(), rd = M.reduce(parts, sol), h = "<h3>Step by step</h3>", s = K.step, f = K.fr;
		if (!parts.length) h += "<p>Build a circuit, and the working appears here.</p>"; else if (!b.length) h += "<p>There is no battery, so nothing pushes the charge.</p>"; else if (sol.shorted.length) h += "<p>With a short circuit, I = V ÷ R with R close to zero, so the current is limited only by the battery itself. Remove the wire that joins its two ends.</p>";
		else if (rd && rd.R) {
			rd.steps.slice(0, 14).forEach(function (q) { h += q.kind === "series" ? s("In series: add", q.name.replace(/^R(.)$/, "R<sub>$1</sub>") + " = " + q.names.map(sb).join(" + ") + " = " + q.Rs.map(function (r) { return sig(r); }).join(" + "), si(q.R, "Ω")) : s("In parallel", f("1", sb(q.name)) + " = " + q.names.map(function (n) { return f("1", sb(n)); }).join(" + ") + " = " + q.Rs.map(function (r) { return f("1", sig(r)); }).join(" + "), si(q.R, "Ω")); });
			if (!rd.steps.length) h += s("Resistance", "only " + sb(rd.only) + " in the loop", si(rd.R, "Ω"));
			var B = b[0], I = sol.parts[B.id].i; h += s("Current from the battery", "I = " + f(B.r > 0 ? "ε" : "V", B.r > 0 ? "R + r" : "R") + " = " + f(sig(B.V), sig(rd.R) + (B.r > 0 ? " + " + sig(B.r) : "")), si(I, "A")); if (B.r > 0) h += s("Voltage left for the circuit", "V = ε − I r = " + sig(B.V) + " − " + sig(I) + " × " + sig(B.r), si(sol.parts[B.id].v, "V"));
			h += s("Power", "P = I V = " + sig(I) + " × " + sig(sol.parts[B.id].v), si(sol.parts[B.id].p, "W"));
		} else if (rd && rd.bridge) h += "<p>These parts are neither simply in series nor in parallel (a bridge). The page solves Kirchhoff's laws for all " + sol.nodes + " joined-up points together. The results are in the table.</p>";
		else if (b.length === 1 && Math.abs(sol.parts[b[0].id].i) < 1e-9) h += "<p>The loop is open, so no current flows. Across the gap you would still measure the full battery voltage.</p>";
		else h += "<p>" + (b.length > 1 ? "With more than one battery" : "With a part that does not follow Ohm's law") + ", simple series and parallel rules are not enough. The page solves Kirchhoff's laws for the whole circuit. The results are in the table.</p>";
		$("cs-work").innerHTML = h;
	}
	function sb(n) { return String(n).replace(/^([A-Z]+)(\d+|[A-Z])$/, function (a, l, d) { return l.length > 1 && !/\d/.test(d) ? l.slice(0, 1) + "<sub>" + l.slice(1) + d + "</sub>" : l + "<sub>" + d + "</sub>"; }); }
	function table() {
		var l = parts.filter(function (p) { return p.t !== "wire"; }); $("cs-table").innerHTML = l.length ? "<table class='ph-table cs-table'><thead><tr><th>Part</th><th>Voltage</th><th>Current</th><th>Resistance</th><th>Power</th></tr></thead><tbody>" + l.map(function (p) { var r = sol.parts[p.id], z = p.t === "amm" || p.t === "volt" || p.t === "sw" || p.t === "fuse", R = p.t === "batt" ? (p.r > 0 ? sig(p.r) + " Ω inside" : "–") : z ? "–" : si(r.R, "Ω"); return "<tr data-id='" + p.id + "'" + (p.id === sel ? " class='on'" : "") + "><td><button type='button'>" + p.name + "</button></td><td>" + (isNaN(r.v) ? "–" : si(Math.abs(r.v), "V")) + "</td><td>" + (r.short && r.ideal ? "huge" : si(Math.abs(r.i), "A")) + "</td><td>" + R + "</td><td>" + (z ? "–" : si(Math.abs(r.p), "W")) + "</td></tr>"; }).join("") + "</tbody></table>" : "<p class='tu-note'>No parts yet.</p>";
		/* Kirchhoff's current law at the real junctions */
		var at = {}, out = []; if (!sol.shorted.length) sol.act.forEach(function (e) { var i = sol.parts[e.p.id].i; if (Math.abs(i) < 1e-9) return; (at[e.a] = at[e.a] || []).push([e.p.name, -i]); (at[e.b] = at[e.b] || []).push([e.p.name, i]); }); Object.keys(at).forEach(function (k) { if (at[k].length < 3 || out.length > 2) return; var a = at[k].filter(function (q) { return q[1] > 0; }), b = at[k].filter(function (q) { return q[1] < 0; }), w = function (z) { return z.map(function (q) { return si(Math.abs(q[1]), "A") + " (" + q[0] + ")"; }).join(" + "); }; out.push("<li>" + w(a) + " = " + w(b) + "</li>"); });
		$("cs-kcl").innerHTML = out.length ? "<p style='margin:0.7em 0 0.2em'><b>Current in = current out</b> at each junction:</p><ul style='margin:0 0 0 1.2em;list-style:disc;line-height:1.6'>" + out.join("") + "</ul>" : "";
	}
	$("cs-table").addEventListener("click", function (e) { var r = e.target.closest("[data-id]"); if (r) { sel = r.dataset.id; paint(); } });
	function ivChart() {
		var ok = function (p) { return p && /res|bulb|diode|led|ldr|therm/.test(p.t); }, p = byId(sel); if (!ok(p)) p = parts.filter(ok)[0]; var C = K.pal(); if (!p) { $("cs-ivt").textContent = "Current against voltage"; $("cs-ivn").textContent = "Add a resistor, bulb or LED to see its graph."; K.plotSize($("cs-iv"), 1.7, 200, 300); return; }
		var r = sol.parts[p.id], v0 = isFinite(r.v) ? r.v : 0, vm = p.t === "bulb" ? Math.max(p.V0 * 1.2, Math.abs(v0) * 1.15) : p.t === "diode" ? Math.max(0.85, Math.min(v0 * 1.03, 5)) : p.t === "led" ? Math.max(2.25, Math.min(v0 * 1.03, 8)) : Math.max(Math.abs(v0) * 1.3, 1), a = [], lo = -vm; for (var i = 0; i <= 200; i++) { var v = lo + (vm - lo) * i / 200; a.push([v, M.iv(p, v)]); } var mx = Math.max.apply(0, a.map(function (q) { return Math.abs(q[1]); })), mA = mx < 0.5 ? 1000 : 1;
		$("cs-ivt").textContent = "Current against voltage: " + p.name; K.chart($("cs-iv"), { aspect: 1.7, min: 220, max: 330, xl: "voltage across it (V)", yl: mA > 1 ? "current (mA)" : "current (A)", x0: lo, x1: vm, series: [{ pts: a.map(function (q) { return [q[0], q[1] * mA]; }), col: C.blue }], marks: [{ x: K.clamp(v0, lo, vm), y: r.i * mA, col: C.red, t: "now" }] });
		$("cs-ivn").textContent = p.t === "bulb" && p.hot ? "The line bends: a hot filament resists more. At " + sig(p.V0) + " V it is " + si(p.V0 * p.V0 / p.P0, "Ω") + "." : p.t === "diode" || p.t === "led" ? "A diode lets current through one way only, and only above about " + (p.t === "led" ? "2 V" : "0.7 V") + "." : "A straight line through zero: Ohm's law. The steeper the line, the smaller the resistance (slope = 1/R).";
	}
	window.addEventListener("resize", ivChart); K.onTheme(function () { icons(); ivChart(); });

	/* ---------- buttons ---------- */
	$("cs-elec").addEventListener("click", function () { S.elec = !S.elec; st.save(); paint(true); }); $("cs-volt").addEventListener("click", function () { S.volt = !S.volt; st.save(); paint(true); }); $("cs-sym").addEventListener("click", function () { S.sym = S.sym === "us" ? "uk" : "us"; st.save(); icons(); paint(true); });
	function pbtn() { $("cs-play").textContent = S.run ? "❚❚" : "▶"; $("cs-play").setAttribute("aria-label", S.run ? "Pause the moving charges" : "Let the charges move"); } $("cs-play").addEventListener("click", function () { S.run = !S.run; st.save(); pbtn(); if (S.run) loop.start(); });
	$("cs-clear").addEventListener("click", function () { if (!parts.length) return; snap(); parts = []; sel = null; refit(); note = ""; changed(); K.toast("Cleared. Press Undo to bring it back."); }); $("cs-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this circuit"); }); K.fullBtn($("cs-full"), wrap);
	K.choice($("cs-ex"), EX, function () { return ""; }, function (v) { var e = EX.filter(function (q) { return q[0] === v; })[0]; snap(); load(e[2]); note = SAY[v] || ""; changed(); }); [].forEach.call($("cs-ex").children, function (b) { b.removeAttribute("title"); });
	var loop = K.loop(function (dt) { if (!S.run) { loop.stop(); return; } tick(dt); }); function tick(dt) { phase += dt; if (phase > 1e5) phase = 0; if (!ptr.busy()) stage.draw(); }

	/* ---------- questions ---------- */
	function qz(str) { return function () { snap(); load(str); note = ""; changed(); }; }
	K.quiz($("cs-quiz"), [
		function () { var V = K.pick([6, 9, 12]), a = K.pick([10, 20, 30]), b = K.pick([20, 30, 60]); return { q: "A " + V + " V battery drives a " + a + " Ω and a " + b + " Ω resistor in series. What current flows?", a: V / (a + b), unit: "A", work: "R = " + a + " + " + b + " = " + (a + b) + " Ω, I = V/R = " + V + "/" + (a + b) + " = " + sig(V / (a + b)) + " A.", show: qz("b_0_3_0_1_" + V + "_0" + FR + "~a_0_0_2_0~r_2_0_4_0_" + a + "~w_4_0_5_0~w_5_0_5_1~r_5_1_5_3_" + b + "~w_5_3_5_4~w_5_4_0_4") }; },
		function () { var a = K.pick([10, 20, 40, 60]), b = K.pick([10, 30, 60, 120]), R = a * b / (a + b); return { q: "What is the total resistance of " + a + " Ω and " + b + " Ω in parallel?", a: R, unit: "Ω", work: "1/R = 1/" + a + " + 1/" + b + ", so R = " + a + " × " + b + " / (" + a + " + " + b + ") = " + sig(R) + " Ω. It is less than either one.", show: qz("b_0_3_0_1_6_0" + FR + "~w_0_0_3_0~w_3_0_3_1~r_3_1_3_3_" + a + "~w_3_3_3_4~w_3_0_6_0~w_6_0_6_1~r_6_1_6_3_" + b + "~w_6_3_6_4~w_6_4_0_4") }; },
		function () { var V = K.pick([6, 9, 12]), a = K.pick([100, 200, 300]), b = K.pick([100, 300, 600]), U = V * b / (a + b); return { q: "A " + V + " V battery is connected to R1 = " + a + " Ω and R2 = " + b + " Ω in series. What does a voltmeter across R2 read?", a: U, unit: "V", work: "The voltage is shared in proportion to resistance: V₂ = " + V + " × " + b + "/(" + a + " + " + b + ") = " + sig(U) + " V.", show: qz("b_0_3_0_1_" + V + "_0" + FR + "~w_0_0_1_0~r_1_0_3_0_" + a + "~w_3_0_5_0~w_5_0_5_1~r_5_1_5_3_" + b + "~w_5_3_5_4~w_5_4_0_4~w_5_1_8_1~v_8_1_8_3~w_8_3_5_3") }; },
		function () { var V = K.pick([6, 12, 230]), P = K.pick([3, 24, 60, 100]); return { q: "A lamp takes " + P + " W from a " + V + " V supply. What current flows through it?", a: P / V, unit: "A", work: "P = I V, so I = P/V = " + P + "/" + V + " = " + sig(P / V) + " A.", show: qz("b_0_3_0_1_" + V + "_0" + FR + "~a_0_0_2_0~w_2_0_5_0~w_5_0_5_1~l_5_1_5_3_" + V + "_" + P + "_0~w_5_3_5_4~w_5_4_0_4") }; },
		function () { var E = K.pick([1.5, 6, 9]), r = K.pick([0.5, 1, 2]), R = K.pick([4, 7, 10]), I = E / (R + r); return { q: "A battery with emf " + E + " V and internal resistance " + r + " Ω is connected to a " + R + " Ω resistor. What is the voltage across the battery now?", a: E - I * r, unit: "V", work: "I = ε/(R + r) = " + E + "/" + (R + r) + " = " + sig(I) + " A, then V = ε − I r = " + E + " − " + sig(I) + " × " + r + " = " + sig(E - I * r) + " V.", show: qz("b_0_3_0_1_" + E + "_" + r + FR + "~w_0_0_3_0~w_3_0_3_1~v_3_1_3_3~w_3_3_3_4~w_3_0_6_0~w_6_0_6_1~r_6_1_6_3_" + R + "~w_6_3_6_4~w_6_4_0_4") }; }]);

	note = st.linked ? "" : SAY.ohm; icons(); pbtn(); changed(); if (S.run) loop.start();
	window.MESCircDebug = { S: S, get parts() { return parts; }, get sol() { return sol; }, get sel() { return sel; }, set sel(v) { sel = v; paint(); }, load: function (s) { load(s); changed(); }, ex: EX, dec: dec, enc: enc, px: function (x, y) { return [X(x), Y(y)]; }, tick: tick, room: room };
})();
