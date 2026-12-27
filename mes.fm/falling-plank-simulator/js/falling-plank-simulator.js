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

/* MESPlank: the falling plank (hinged at one end, on the floor) beside a dropped ball. Pure functions, node tests = tool_apps_src/falling-plank-simulator-tests.js
 * Plank: length l, mass M, uniform; extra small mass m at distance s from the hinge; angle th above the floor (radians inside, degrees outside); no friction, no air.
 *   I = M l^2/3 + m s^2      C = M l/2 + m s      alpha = g cos(th) C/I      end point: a = l alpha, downward part = k g cos^2(th) with k = l C/I (3/2 for a bare plank)
 *   energy: w^2 = 2 g (C/I)(sin th0 - sin th) */
(function (root) {
	"use strict";
	var D = Math.PI / 180;
	function body(p) { var I = p.M * p.l * p.l / 3 + p.m * p.s * p.s, C = p.M * p.l / 2 + p.m * p.s; return { I: I, C: C, k: p.l * C / I, keep: I / C, cm: C / (p.M + p.m) }; }
	/* everything at one angle: alpha, end acceleration (along its path), its downward part, the distance from the hinge where the downward acceleration is exactly g.
	 * downAll adds the part from moving in a circle (w^2 r points at the hinge, so partly down); at rest it equals down */
	function now(p, th, w) {
		var b = body(p), c = Math.cos(th), s = Math.sin(th), al = p.g * c * b.C / b.I, q; w = w || 0; q = al * c + w * w * s;
		return { alpha: al, a: p.l * al, down: p.l * al * c, downAll: p.l * q, rg: q > 0 ? p.g / q : Infinity, torque: p.g * c * b.C, hx: b.C * (al * s - w * w * c), hy: (p.M + p.m) * p.g - b.C * (al * c + w * w * s) };
	}
	function critical(k) { return k <= 1 ? 0 : Math.acos(Math.sqrt(1 / k)) / D; }
	/* time to reach the floor from rest. th = th0 - u^2 takes away the endless 1/0 at the start; Simpson */
	function J(th0) { var U = Math.sqrt(th0), n = 400, h = U / n, sum = 0; for (var i = 0; i <= n; i++) { var u = i * h, q = u < 1e-7 ? 2 / Math.sqrt(Math.cos(th0)) : 2 * u / Math.sqrt(2 * Math.cos(th0 - u * u / 2) * Math.sin(u * u / 2)); sum += q * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); } return sum * h / 3; }
	function plankTime(p) { return Math.sqrt(p.l / (2 * p.g * body(p).k)) * J(p.a * D); }
	function ballTime(p) { return Math.sqrt(2 * p.l * Math.sin(p.a * D) / p.g); }
	/* release angle where both reach the floor together (depends only on k) */
	function tie(k) { if (k <= 1) return 0; var f = function (a) { return J(a * D) / Math.sqrt(2 * k) - Math.sqrt(2 * Math.sin(a * D)); }, a = 1, b = 89.99; if (f(b) < 0) return 90; if (f(a) > 0) return 0; for (var i = 0; i < 50; i++) { var m = (a + b) / 2; if (f(m) > 0) b = m; else a = m; } return (a + b) / 2; }
	/* the whole fall, step by step (RK4) */
	function fall(p, n) {
		n = n || 600; var b = body(p), T = plankTime(p), Tb = ballTime(p), h = T / n, th = p.a * D, w = 0, pts = [{ t: 0, th: th, w: 0 }], f = function (x) { return -p.g * Math.cos(x) * b.C / b.I; };
		for (var i = 1; i <= n; i++) { var k1 = w, l1 = f(th), k2 = w + h * l1 / 2, l2 = f(th + h * k1 / 2), k3 = w + h * l2 / 2, l3 = f(th + h * k2 / 2), k4 = w + h * l3, l4 = f(th + h * k3); th += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; w += h * (l1 + 2 * l2 + 2 * l3 + l4) / 6; pts.push({ t: i * h, th: th, w: w }); }
		function at(t) { if (t >= T) return { th: 0, w: 0, down: true }; var i = Math.min(n - 1, Math.max(0, Math.floor(t / h))), q = t / h - i, A = pts[i], B = pts[i + 1]; return { th: A.th + (B.th - A.th) * q, w: A.w + (B.w - A.w) * q, down: false }; }
		return { p: p, b: b, T: T, Tb: Tb, max: Math.max(T, Tb), h: h, pts: pts, at: at, H: p.l * Math.sin(p.a * D), wEnd: Math.sqrt(2 * p.g * b.C / b.I * Math.sin(p.a * D)) };
	}
	function ballY(f, t) { return Math.max(0, f.H - f.p.g * t * t / 2); }
	/* a coin at distance r lying on the plank: beyond I/C it is left behind at once and falls freely; otherwise it rides. Height of the plank under it is kept as the floor for it. */
	function coin(f, r, t) { var x = r * Math.cos(f.p.a * D), s = f.at(t), ride = r <= f.b.keep; if (ride) return { x: r * Math.cos(s.th), y: r * Math.sin(s.th), on: true, th: s.th }; var y = r * Math.sin(f.p.a * D) - f.p.g * t * t / 2, u = x * Math.tan(s.th); return { x: x, y: Math.max(y, u, 0), on: y <= u + 1e-9, th: s.th }; }
	/* who is in front at time t: > 0 = the plank's end is lower than the ball by this much */
	function gap(f, t) { return ballY(f, t) - f.p.l * Math.sin(f.at(t).th); }
	var API = { D: D, body: body, now: now, critical: critical, J: J, plankTime: plankTime, ballTime: ballTime, tie: tie, fall: fall, ballY: ballY, coin: coin, gap: gap };
	if (typeof module !== "undefined" && module.exports) module.exports = API; root.MESPlank = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Falling Plank Simulator (mes.fm/falling-plank-simulator). Maths = MESPlank (lib.js), page helpers = MESKit (school-physics-kit). */
(function () {
	"use strict";
	var P = window.MESPlank, K = window.MESKit, root = document.getElementById("fp"); if (!P || !root) return;
	var $ = K.$, sig = K.sig, D = P.D, DEF = { seen: false, a: 30, l: 1, M: 1, m: 0, s: 1, w: "earth", g: 9.81, vec: true, tr: true, coin: false, cup: false, graph: "y" };
	var st = K.store("mes-plank:v1", DEF, ["a", "l", "M", "m", "s", "w", "g", "coin", "cup"]), S = st.S, WORLDS = [["earth", "Earth", 9.81], ["moon", "Moon", 1.62], ["mars", "Mars", 3.71], ["jupiter", "Jupiter", 24.8], ["custom", "My own", 0]];
	S.a = K.clamp(S.a, 1, 89); S.l = K.clamp(S.l, 0.05, 1000); S.M = K.clamp(S.M, 0.001, 1e5); S.m = K.clamp(S.m, 0, 1e5); S.s = K.clamp(S.s, 0.05, 1); S.g = K.clamp(S.g, 0.01, 500);
	/* S.s is the place of the weight as a share of the length */
	function g() { for (var i = 0; i < 4; i++) if (WORLDS[i][0] === S.w) return WORLDS[i][2]; return S.g; }
	function par() { return { l: S.l, M: S.M, m: S.m, s: S.s * S.l, a: S.a, g: g() }; }
	var f, t = 0, playing = false, crit = 0, tie = 0;
	function solve() { f = P.fall(par()); crit = P.critical(f.b.k); tie = P.tie(f.b.k); }

	/* ---------- picture ---------- */
	var cv = $("fp-c"), wrap = $("fp-wrap"), geo = {}, view = null, drag = null;
	function fit(w, h) { var up = Math.max(0.42, Math.sin(Math.min(89, S.a + (drag ? 0 : 3)) * D)), L = Math.max(34, w * 0.07), s = Math.min((w - L - 74) / S.l, (h - 116) / (S.l * up)); return { s: s, L: Math.max(L, (w - S.l * s - 40) / 2), B: 44, w: w, h: h }; }
	function X(x) { return view.L + x * view.s; } function Y(y) { return view.h - view.B - y * view.s; }
	function plank(x, th, C, ghost, w) {
		var n = P.now(par(), th, w), l = S.l, c = Math.cos(th), s = Math.sin(th), tk = K.clamp(l * view.s * 0.03, 8, 16), ox = X(0), oy = Y(0); x.save(); x.translate(ox, oy); x.rotate(-th); var L = l * view.s;
		if (ghost) { x.globalAlpha = ghost; x.fillStyle = C.dark ? "#d9b27c" : "#a87b41"; x.fillRect(0, -tk, L, tk); x.restore(); return; }
		x.fillStyle = C.dark ? "#c99a5b" : "#c8975a"; x.fillRect(0, -tk, L, tk); if (n.rg < l) { x.fillStyle = C.dark ? "#e2574c" : "#d8453a"; x.fillRect(n.rg * view.s, -tk, L - n.rg * view.s, tk); }
		x.strokeStyle = "rgba(60,35,10,0.35)"; x.lineWidth = 1; for (var i = 1; i < 3; i++) { x.beginPath(); x.moveTo(4, -tk * i / 3); x.lineTo(L - 4, -tk * i / 3); x.stroke(); } x.strokeStyle = C.dark ? "#f3e3c8" : "#4a2f12"; x.lineWidth = 1.5; x.strokeRect(0, -tk, L, tk);
		if (S.m > 0) { var sz = K.clamp(9 + 6 * Math.pow(S.m / S.M, 0.4), 10, 24), q = S.s * L; x.fillStyle = C.dark ? "#8b97a8" : "#4c5a6b"; x.fillRect(q - sz / 2, 1, sz, sz); x.strokeStyle = C.dark ? "#fff" : "#1b222c"; x.strokeRect(q - sz / 2, 1, sz, sz); geo.m = { x: ox + q * c + (sz / 2) * s, y: oy - q * s + (sz / 2) * c }; } else geo.m = null;
		x.restore(); geo.tk = tk; geo.rg = n.rg < l ? { x: ox + n.rg * view.s * c, y: oy - n.rg * view.s * s } : null;
	}
	function cupDraw(x, th, C) { var L = S.l * view.s, r = Math.cos(S.a * D) * L, cw = geo.br + 7, ch = geo.br * 1.9, tk = geo.tk, col = C.dark ? "#7ddc97" : "#1b7f3b"; x.save(); x.translate(X(0), Y(0)); x.rotate(-th); x.beginPath(); x.moveTo(r - cw, -tk - ch); x.lineTo(r - cw * 0.75, -tk); x.lineTo(r + cw * 0.75, -tk); x.lineTo(r + cw, -tk - ch); x.fillStyle = col; x.globalAlpha = 0.35; x.fill(); x.globalAlpha = 1; x.strokeStyle = col; x.lineWidth = 3; x.stroke(); x.restore(); }
	function ballX() { return Math.cos(S.a * D) * S.l * view.s + (S.cup ? 0 : geo.br + 12); }
	function ball(x, y, C, ghost) { var r = geo.br, px = view.L + ballX(), py = Y(y) - r - (S.cup ? geo.tk : 0) * (y > 0 ? 1 : 0.4); x.globalAlpha = ghost || 1; x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = C.dark ? "#4f8ef0" : "#1d63c4"; x.fill(); if (!ghost) { x.strokeStyle = C.dark ? "#fff" : "#0d2f63"; x.lineWidth = 1.5; x.stroke(); x.beginPath(); x.arc(px - r * 0.3, py - r * 0.3, r * 0.28, 0, 7); x.fillStyle = "rgba(255,255,255,0.6)"; x.fill(); } x.globalAlpha = 1; return { x: px, y: py }; }
	function draw(x, w, h, C) {
		if (!view || !drag || view.w !== w || view.h !== h) view = fit(w, h); geo.br = K.clamp(S.l * view.s * 0.03, 8, 15);
		var gy = Y(0), q = f.at(t), th = q.th, now = P.now(par(), th, q.w), by = P.ballY(f, t), gr = x.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, C.dark ? "#141c28" : "#e8f1fb"); gr.addColorStop(1, C.dark ? "#1d2939" : "#fbfdff"); x.fillStyle = gr; x.fillRect(0, 0, w, gy + 1); x.fillStyle = C.dark ? "#39424f" : "#b9c1cb"; x.fillRect(0, gy, w, h - gy);
		/* height scale */
		var gx = C.dark ? "rgba(255,255,255,0.1)" : "rgba(30,50,80,0.1)"; K.ticks(0, (gy - 40) / view.s, 5).forEach(function (v) { if (v > 0) { K.line(x, 0, Y(v), w, Y(v), gx, 1); K.text(x, sig(v) + " m", w - 6, Y(v) - 8, 11.5, C.mut, "right"); } }); K.ticks(0, S.l, 5).forEach(function (v) { K.line(x, X(v), gy, X(v), gy + 5, C.dark ? "#fff" : "#26303c", 1); K.text(x, sig(v), X(v), gy + 15, 11.5, C.dark ? "#fff" : "#1b222c", "center"); });
		geo.tk = K.clamp(S.l * view.s * 0.03, 8, 16);
		if (S.tr && t > 0) { var step = f.max / 9; for (var i = 0; i * step < t - 1e-9; i++) { plank(x, f.at(i * step).th, C, 0.16); ball(x, P.ballY(f, i * step), C, 0.28); } }
		/* the path of the end */
		x.beginPath(); x.arc(X(0), gy, S.l * view.s, -S.a * D, 0); x.strokeStyle = C.mut; x.lineWidth = 1.2; x.setLineDash([4, 5]); x.stroke(); x.setLineDash([]);
		if (t === 0 && !playing) { var pr = 0.86 * S.l, sx = X(pr * Math.cos(th)), sy = Y(pr * Math.sin(th)); K.line(x, sx, sy, sx, gy, C.mut, 4); }
		plank(x, th, C, 0, q.w); var bp = ball(x, by, C), ex = X(S.l * Math.cos(th)), ey = Y(S.l * Math.sin(th)); if (S.cup) cupDraw(x, th, C);
		if (S.coin) for (i = 1; i <= 10; i++) { var co = P.coin(f, S.l * (i - 0.5) / 10, t), a2 = co.on ? th : 0, cx = X(co.x), cy = Y(co.y); x.save(); x.translate(cx, cy); x.rotate(-(co.on ? th : S.a * D)); x.fillStyle = "#f2c230"; x.strokeStyle = "#7a5600"; x.lineWidth = 1.2; x.beginPath(); x.ellipse(0, -geo.tk - 4, Math.min(11, S.l * view.s * 0.035), 3.6, 0, 0, 7); x.fill(); x.stroke(); x.restore(); }
		/* hinge */
		x.fillStyle = C.dark ? "#aeb8c6" : "#5c6675"; x.beginPath(); x.moveTo(X(0) - 13, gy + 11); x.lineTo(X(0), gy - 5); x.lineTo(X(0) + 13, gy + 11); x.closePath(); x.fill(); K.dot(x, X(0), gy - 3, 5, C.dark ? "#fff" : "#1b222c", C.dark ? "#1b222c" : "#fff");
		/* arrows */
		var GL = K.clamp(h * 0.14, 34, 66); if (S.vec) {
			var tot = S.M + S.m, cm = f.b.cm, mx = X(cm * Math.cos(th)), my = Y(cm * Math.sin(th)); K.dot(x, mx, my - geo.tk / 2, 4, C.green, "#fff"); if (!q.down) K.arrow(x, mx, my, mx, my + GL * 0.9, C.green, 3); if (!q.down) K.tag(x, "gravity", mx + 8, my + GL * 0.75, C.green, C, "left", 12);
			var Hk = GL * 0.9 / (tot * g()), hx = now.hx * Hk, hy = now.hy * Hk; if (!q.down) { K.arrow(x, X(0), gy, X(0) + hx, gy - hy, C.purple, 3); if (h > 330) K.tag(x, "hinge", X(0) + Math.min(hx, 0) - 6, gy - Math.max(hy, 14) - 6, C.purple, C, "right", 12); }
			if (!q.down) { var al = now.downAll / g(); K.arrow(x, ex, ey, ex, ey + GL * al, C.red, 3.5); K.tag(x, sig(al, 3) + " g", ex - 8, ey + GL * al - 2, C.red, C, "right", 13); } if (by > 0) { K.arrow(x, bp.x, bp.y, bp.x, bp.y + GL, C.blue, 3.5); K.tag(x, "1 g", bp.x + 10, bp.y + GL - 6, C.blue, C, "left", 13); }
			if (geo.rg && !q.down && h > 300) { K.tag(x, "red: faster than g", geo.rg.x - 6, geo.rg.y - geo.tk - 16, C.red, C, "right", 12); }
		}
		/* angle */
		if (th > 0.02) { var R = Math.min(64, S.l * view.s * 0.24); x.beginPath(); x.arc(X(0), gy, R, -th, 0); x.strokeStyle = C.orange; x.lineWidth = 2; x.stroke(); K.tag(x, sig(th / D, 3) + "°", X(0) + (R + 8) * Math.cos(th / 2), gy - (R + 8) * Math.sin(th / 2) - 3, C.orange, C, "left", 13); }
		if (!playing && t === 0) { K.handle(x, ex, ey, C.red, C, drag === "a"); geo.end = { x: ex, y: ey }; } else geo.end = null; if (geo.m && t === 0) K.handle(x, geo.m.x, geo.m.y, C.mut, C, drag === "m");
		/* the result, said in the picture */
		if (t > 0) { var ga = P.gap(f, t), done = t >= f.max - 1e-9, word = done ? result().short : Math.abs(ga) < S.l * 0.002 ? "side by side" : ga > 0 ? "plank ahead by " + K.si(ga, "m", 2) : "ball ahead by " + K.si(-ga, "m", 2); K.tag(x, word, w / 2, 62, done ? C.ink : ga > 0 ? C.red : C.blue, C, "center", done ? 18 : 14); }
	}
	function result() { var d = f.Tb - f.T, ms = K.si(Math.abs(d), "s", 2); if (Math.abs(d) < f.T * 5e-4) return { short: "A draw!", who: "nobody" }; return d > 0 ? { short: "The plank wins by " + ms, who: "plank" } : { short: "The ball wins by " + ms, who: "ball" }; }
	var stage = K.stage(cv, { aspect: 1.75, aspectS: 1.02, draw: draw });
	K.pointer(cv, {
		hit: function (p) { var R = p.touch ? 36 : 20, d = function (q) { return q ? Math.hypot(p.x - q.x, p.y - q.y) : 1e9; }; if (t === 0 && d(geo.m) < R && d(geo.m) <= d(geo.end)) return { k: "m" }; if (d(geo.end) < R) return { k: "a" }; if (t > 0 && !playing) { var th = f.at(t).th, e = { x: X(S.l * Math.cos(th)), y: Y(S.l * Math.sin(th)) }; if (d(e) < R) return { k: "back" }; } return null; },
		down: function (h) { if (h.k === "back") { t = 0; } playing = false; drag = h.k === "m" ? "m" : "a"; $("fp-hint").hidden = true; paintGo(); stage.ask(); },
		move: function (h, p) { var dx = p.x - X(0), dy = Y(0) - p.y; if (drag === "m") { var th = S.a * D; S.s = K.clamp(Math.round((dx * Math.cos(th) + dy * Math.sin(th)) / view.s / S.l * 100) / 100, 0.05, 1); } else S.a = K.clamp(Math.round(Math.atan2(Math.max(0, dy), Math.max(1, dx)) / D * 2) / 2, 1, 89); changed(true); },
		up: function () { drag = null; changed(); }
	});
	cv.addEventListener("keydown", function (e) { var s = e.shiftKey ? 5 : 1; if (e.key === "ArrowUp" || e.key === "ArrowLeft") S.a = Math.min(89, S.a + s); else if (e.key === "ArrowDown" || e.key === "ArrowRight") S.a = Math.max(1, S.a - s); else if (e.key === " ") { e.preventDefault(); go(); return; } else return; e.preventDefault(); t = 0; playing = false; changed(); });

	/* ---------- playing ---------- */
	var loop = K.loop(function (dt) { if (!playing) { loop.stop(); return; } step(dt); });
	function step(dt) { t = Math.min(f.max, t + dt * +$("fp-sp").value); if (t >= f.max) { playing = false; if (!S.seen) { S.seen = true; changed(); } paintGo(); say(); guess = ""; } paintT(); stage.draw(); }
	function go() { $("fp-hint").hidden = true; if (playing) { playing = false; paintGo(); return; } if (t >= f.max) t = 0; playing = true; loop.start(); paintGo(); }
	function paintGo() { $("fp-go").textContent = playing ? "❚❚ Pause" : t > 0 && t < f.max ? "▶ Go on" : t > 0 ? "↻ Again" : "▶ Let go"; $("fp-go2").textContent = playing ? "❚❚" : t >= f.max ? "↻" : "▶"; }
	function paintT() { $("fp-t").value = Math.round(1000 * t / f.max); $("fp-to").textContent = K.si(t, "s", 3); graph(); }
	$("fp-go").addEventListener("click", go); $("fp-go2").addEventListener("click", go); $("fp-t").addEventListener("input", function () { playing = false; t = f.max * this.value / 1000; paintGo(); paintT(); stage.ask(); });

	/* ---------- numbers ---------- */
	function changed(dragging) {
		if (S.m > 0 && !(S.s > 0)) S.s = 1; solve(); if (t > f.max) t = f.max; F1.paint(); F2.paint(); FG.paint(); wsel.paint(); [["vec", S.vec], ["tr", S.tr], ["coin", S.coin], ["cup", S.cup]].forEach(function (q) { $("fp-" + q[0]).setAttribute("aria-pressed", q[1]); });
		var n = P.now(par(), S.a * D), r = result(); $("fp-cards").innerHTML = !S.seen ? K.card("Plank lands after", "?", "press Let go", "orange") + K.card("Ball lands after", "?", "press Let go", "blue") : K.card("The end starts at", sig(n.down / g(), 3) + " g", sig(n.down) + " m/s² downward", n.down > g() ? "red" : "") + K.card("Plank lands after", K.si(f.T, "s"), "end hits at " + sig(f.wEnd * S.l) + " m/s", "orange") + K.card("Ball lands after", K.si(f.Tb, "s"), "at " + sig(Math.sqrt(2 * g() * f.H)) + " m/s", "blue") + K.card("Turning point", sig(crit) + "°", "below it the end starts faster than g", "purple") + K.card("A draw at", sig(tie) + "°", tie > 0 ? "below it the plank wins" : "the ball never loses", "teal");
		if (!dragging) { say(); work(); } paintT(); paintGo(); stage.ask(); st.save();
	}
	function say() {
		if (!S.seen) { $("fp-say").innerHTML = "Your guess: <button type='button' class='tu-btn' data-guess='ball'>The ball is first</button> <button type='button' class='tu-btn' data-guess='nobody'>Both together</button> <button type='button' class='tu-btn' data-guess='plank'>The plank is first</button>"; return; }
		var r = result(), o = [], n = P.now(par(), S.a * D), done = t >= f.max; if (done && guess) o.push(guess === r.who ? "<b style='color:var(--ph-green)'>Your guess was right!</b>" : "Not what you guessed, and most people get it wrong."); if (done) o.push("<b>" + r.short + ".</b>");
		if (S.a < crit - 0.05) o.push("The end starts down at " + sig(n.down / g()) + " g, faster than the ball, and is ahead all the way."); else if (S.a < tie - 0.05) o.push("The end starts slower than the ball, but speeds up as the plank gets flatter" + (done ? " and overtakes the ball." : ".")); else if (Math.abs(S.a - tie) <= 0.05) o.push("At this angle both land together."); else o.push("The plank starts so steep that it loses too much time at the beginning.");
		if (S.coin) o.push("Coins further out than " + K.si(f.b.keep, "m") + " (" + Math.round(100 * f.b.keep / S.l) + " % of the length) are left behind." + (S.a > 50 ? " At such a steep start they can touch the plank again; 20° to 45° shows it best." : "")); if (S.cup) o.push(f.T < f.Tb && P.ballY(f, f.T) > S.l * 0.05 ? "The cup is in place before the ball comes down: it is caught." : "The plank comes too late to catch the ball in the cup. Start lower."); if (S.m > 0) o.push(S.s > 0.672 ? "The weight slows the end down (without it: 1.5 g when flat, now " + sig(f.b.k) + " g)." : S.s < 0.661 ? "The weight makes the end fall faster (" + sig(f.b.k) + " g when flat, 1.5 g without it)." : "At two thirds of the length the weight changes nothing."); $("fp-say").innerHTML = o.join(" ");
	}
	var guess = ""; $("fp-say").addEventListener("click", function (e) { var b = e.target.closest("[data-guess]"); if (!b) return; guess = b.dataset.guess; $("fp-say").textContent = "Watch closely…"; t = 0; go(); });
	function work() {
		var s = K.step, r = K.fr, p = par(), b = f.b, n = P.now(p, S.a * D), a = sig(S.a) + "°", G = sig(g()), l = sig(S.l), M = sig(S.M), m = sig(S.m), q = sig(p.s), W = S.m > 0, o = "<h3>At the moment of letting go</h3>";
		o += s("Turning effect (torque)", "τ = " + r("l", "2") + " M g cos θ" + (W ? " + s m g cos θ" : "") + " = " + r(l, "2") + " × " + M + " × " + G + " × cos " + a + (W ? " + " + q + " × " + m + " × " + G + " × cos " + a : ""), sig(n.torque) + " N m");
		o += s("Moment of inertia", "I = " + r("1", "3") + " M l²" + (W ? " + m s²" : "") + " = " + r("1", "3") + " × " + M + " × " + l + "²" + (W ? " + " + m + " × " + q + "²" : ""), sig(b.I) + " kg m²"); o += s("Turning acceleration", "α = " + r("τ", "I") + " = " + r(sig(n.torque), sig(b.I)), sig(n.alpha) + " rad/s²"); o += s("The end, along its path", "a = l α = " + l + " × " + sig(n.alpha), sig(n.a) + " m/s²"); o += s("Its downward part", "a<sub>y</sub> = a cos θ = " + sig(n.a) + " × cos " + a, sig(n.down) + " m/s²"); o += s("Compared with the ball", r(sig(n.down), G) + (W ? "" : " = 1.5 cos² " + a), sig(n.down / g()) + " g");
		o += s("Turning point", "cos² θ = " + r("1", sig(b.k)), "θ = " + sig(crit) + "°"); o += s("Faster than g", n.rg < S.l ? "from " + K.si(n.rg, "m") + " to the end" : "no part of the plank at this angle", n.rg < S.l ? Math.round(100 * (1 - n.rg / S.l)) + " % of it" : ""); o += "<h3 style='margin-top:1em'>The race</h3>" + s("Height of the end", "h = l sin θ = " + l + " × sin " + a, K.si(f.H, "m")) + s("Ball", "t = " + K.rt("2h / g") + " = " + K.rt("2 × " + sig(f.H) + " / " + G), K.si(f.Tb, "s")) + s("Plank", "worked out in 600 small steps", K.si(f.T, "s")) + s("End speed of the plank", "v = l " + K.rt("2 × (τ<sub>flat</sub> / I) × sin θ") + ", from energy", sig(f.wEnd * S.l) + " m/s"); o += "<p><b>" + result().short + ".</b></p>"; $("fp-work").innerHTML = o;
	}

	/* ---------- graphs ---------- */
	var G = null, GR = [["y", "Height"], ["v", "Speed"], ["a", "Acceleration"], ["h", "Hinge force"], ["s", "Start angle"], ["d", "Who wins"]], raceKey = "", race = [];
	function graph() {
		var C = K.pal(), p = par(), o = { xl: "time (s)", x0: 0, x1: f.max, aspect: 1.7, cursor: t }, i, A = [], B = [], note, q = f.at(t), n = P.now(p, q.th, q.w), N = 120, gg = g();
		function run(F) { var a = []; for (i = 0; i <= N; i++) { var tt = f.T * i / N * 0.99999, z = f.at(tt); a.push([tt, F(z, tt)]); } return a; } var bt = [], land = t >= f.T, bl = t >= f.Tb;
		if (S.graph === "y") { for (i = 0; i <= N; i++) bt.push([f.Tb * i / N, P.ballY(f, f.Tb * i / N)]); o.yl = "height (m)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return S.l * Math.sin(z.th); }), col: C.red, name: "plank's end" }]; o.marks = [{ x: t, y: P.ballY(f, t), col: C.blue }, { x: t, y: S.l * Math.sin(q.th), col: C.red }]; note = "The lower curve is ahead."; }
		else if (S.graph === "v") { bt = [[0, 0], [f.Tb, gg * f.Tb]]; o.yl = "downward speed (m/s)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return -S.l * z.w * Math.cos(z.th); }), col: C.red, name: "plank's end" }]; o.marks = bl ? [] : [{ x: t, y: gg * t, col: C.blue }]; if (!land) o.marks.push({ x: t, y: -S.l * q.w * Math.cos(q.th), col: C.red }); note = "The ball's line is straight, because its acceleration never changes. The plank's line bends upward."; }
		else if (S.graph === "a") { bt = [[0, 1], [f.Tb, 1]]; o.yl = "downward acceleration (in g)"; o.y0 = 0; o.series = [{ pts: bt, col: C.blue, name: "ball", dash: [6, 4] }, { pts: run(function (z) { return P.now(p, z.th, z.w).downAll / gg; }), col: C.red, name: "plank's end" }]; o.marks = land ? [] : [{ x: t, y: n.downAll / gg, col: C.red }]; note = "Once the plank is moving, the end is also pulled toward the hinge (it moves in a circle), and part of that pull points down. So for a steep start it can pass 1 g before the turning point, and then end at " + sig(f.b.k) + " g."; }
		else if (S.graph === "h") { o.yl = "force of the hinge (N)"; o.series = [{ pts: run(function (z) { return P.now(p, z.th, z.w).hx; }), col: C.orange, name: "sideways", dash: [6, 4] }, { pts: run(function (z) { return P.now(p, z.th, z.w).hy; }), col: C.purple, name: "upward" }]; o.marks = land ? [] : [{ x: t, y: n.hx, col: C.orange }, { x: t, y: n.hy, col: C.purple }]; note = "The hinge carries less than the weight (" + sig((S.M + S.m) * gg) + " N) while the plank falls. Sideways it first pushes, then pulls back (below zero)."; }
		else if (S.graph === "s") { for (i = 0; i <= 90; i++) A.push([i, P.now(p, i * D).down / gg]); o.xl = "angle at the start (°)"; o.x1 = 90; o.y0 = 0; o.y1 = Math.max(1.6, f.b.k * 1.08); o.cursor = S.a; o.yl = "start acceleration (in g)"; o.series = [{ pts: [[0, 1], [90, 1]], col: C.blue, name: "ball", dash: [6, 4] }, { pts: A, col: C.red, name: "plank's end" }]; o.marks = [{ x: crit, y: 1, col: C.purple, t: sig(crit) + "°" }, { x: S.a, y: P.now(p, S.a * D).down / gg, col: C.red }]; note = "Left of the crossing the end starts faster than the ball. Drag in the graph to change the angle."; }
		else { var key = [f.b.k, S.l, gg].join(); if (key !== raceKey) { raceKey = key; race = []; for (i = 1; i <= 88; i++) { p.a = i; race.push([i, 1000 * (P.ballTime(p) - P.plankTime(p))]); } } var top = Math.max.apply(0, race.map(function (z) { return z[1]; })); o.xl = "angle at the start (°)"; o.x1 = 90; o.cursor = S.a; o.yl = "lead of the plank (thousandths of a second)"; o.y1 = Math.max(top * 1.4, 1); o.y0 = -Math.max(top * 4, 5); o.series = [{ pts: race, col: C.red }]; o.marks = [{ x: S.a, y: K.clamp(1000 * (f.Tb - f.T), o.y0, o.y1), col: C.red }]; if (tie > 0 && tie < 89) o.marks.unshift({ x: tie, y: 0, col: C.teal, t: "draw " + sig(tie) + "°" }); note = "Above the zero line the plank wins, below it the ball wins. Near 90° the plank hardly starts to fall at all."; }
		G = K.chart($("fp-g"), o); $("fp-gn").textContent = note;
	}
	var gsel = K.choice($("fp-gsel"), GR, function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); }), isA = function () { return S.graph === "s" || S.graph === "d"; };
	var gsc = function (p) { if (isA()) { S.a = K.clamp(Math.round(G.ix(p.x) * 2) / 2, 1, 89); t = 0; playing = false; changed(true); return; } t = K.clamp(G.ix(p.x), 0, f.max); playing = false; paintGo(); paintT(); stage.ask(); }; K.pointer($("fp-g"), { hit: function (p) { return G && p.x > G.L - 8 ? { cursor: "ew-resize" } : null; }, down: function (h, p) { gsc(p); }, move: function (h, p) { gsc(p); }, up: function () { if (isA()) changed(); } });
	window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { S[k] = v; t = 0; playing = false; changed(); }
	var F1 = K.fields($("fp-f1"), [{ k: "a", label: "Angle at the start", unit: "°", min: 1, max: 89, step: 0.5 }, { k: "l", label: "Length of the plank", unit: "m", min: 0.1, max: 30, log: true, hardMin: 0.05, hardMax: 1000 }, { k: "M", label: "Mass of the plank", unit: "kg", min: 0.05, max: 100, log: true, hardMin: 0.001, hardMax: 1e5 }], get, set);
	var F2 = K.fields($("fp-f2"), [{ k: "m", label: "Its mass", unit: "kg", min: 0, max: 5, step: 0.05, hardMax: 1e5, note: "0 = no weight" }, { k: "s", label: "Its place (0 = hinge, 1 = free end)", unit: "", min: 0.05, max: 1, step: 0.01, only: function () { return S.m > 0; } }], get, set);
	var FG = K.fields($("fp-fg"), [{ k: "g", label: "Gravity g", unit: "m/s²", min: 0.1, max: 30, step: 0.01, hardMin: 0.01, hardMax: 500, only: function () { return S.w === "custom"; } }], get, set);
	var wsel = K.choice($("fp-world"), WORLDS.map(function (w) { return [w[0], w[1], w[2] ? "g = " + w[2] + " m/s²" : "Set gravity yourself"]; }), function () { return S.w; }, function (v) { if (v === "custom" && S.w !== "custom") S.g = g(); S.w = v; t = 0; playing = false; changed(); });
	["vec", "tr", "coin", "cup"].forEach(function (k) { $("fp-" + k).addEventListener("click", function () { S[k] = !S[k]; changed(); }); });
	$("fp-crit").addEventListener("click", function () { S.a = K.clamp(+crit.toFixed(2), 1, 89); t = 0; playing = false; changed(); K.toast("At " + sig(crit) + "° the end starts at exactly 1 g"); }); $("fp-tie").addEventListener("click", function () { if (!(tie > 1 && tie < 89)) { K.toast("No draw is possible with this weight"); return; } S.a = +tie.toFixed(3); t = 0; changed(); go(); });
	$("fp-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this plank"); }); $("fp-reset").addEventListener("click", function () { for (var k in DEF) if (k !== "seen") S[k] = DEF[k]; t = 0; playing = false; changed(); gsel.paint(); }); K.fullBtn($("fp-full"), wrap);
	var EX = [["30", "The surprise (30°)", { a: 30, m: 0 }], ["42", "Behind, then ahead (42°)", { a: 42, m: 0 }], ["60", "Ball wins (60°)", { a: 60, m: 0 }], ["coin", "Floating coins", { a: 28, m: 0, coin: true }], ["cup", "Catch the ball", { a: 32, m: 0, cup: true }], ["end", "Weight at the end", { a: 30, m: 2, s: 1 }], ["mid", "Weight near the hinge", { a: 30, m: 2, s: 0.4 }], ["tree", "25 m tree", { a: 30, m: 0, l: 25, M: 1000 }], ["moon", "On the Moon", { a: 30, m: 0, w: "moon" }]];
	K.choice($("fp-ex"), EX, function () { return ""; }, function (v) { var e = EX.filter(function (q) { return q[0] === v; })[0][2]; ["l", "M", "m", "s", "w", "coin", "cup"].forEach(function (k) { S[k] = DEF[k]; }); for (var k in e) S[k] = e[k]; $("fp-sp").value = e.l > 5 || e.w ? "0.3" : "0.12"; t = 0; playing = false; changed(); go(); });

	/* ---------- questions ---------- */
	function ask(q, a, unit, w, o) { return { q: q, a: a, unit: unit, work: w, show: function () { ["l", "M", "m", "s", "w", "coin", "cup"].forEach(function (k) { S[k] = DEF[k]; }); for (var k in o) S[k] = o[k]; t = 0; playing = false; changed(); go(); } }; }
	K.quiz($("fp-quiz"), [
		function () { var a = K.pick([0, 15, 20, 25, 40, 45, 60]), v = 1.5 * 9.81 * Math.pow(Math.cos(a * D), 2); return ask("A uniform plank is let go at " + a + "° above the floor. What is the downward acceleration of its free end at the start? (g = 9.81 m/s²)", v, "m/s²", "a<sub>y</sub> = 1.5 g cos² θ = 1.5 × 9.81 × cos² " + a + "° = " + sig(v) + " m/s².", { a: Math.max(1, a) }); },
		function () { var l = K.pick([1.2, 2, 3]), M = K.pick([2, 3, 5]), v = M * l * l / 3; return ask("What is the moment of inertia of a uniform " + l + " m plank of " + M + " kg about a hinge at its end?", v, "kg m²", "I = M l² / 3 = " + M + " × " + l + "² / 3 = " + sig(v) + " kg m².", { l: l, M: M }); },
		function () { var l = K.pick([1.5, 2, 4]), M = K.pick([2, 6, 10]), a = K.pick([20, 30, 60]), v = l / 2 * M * 9.81 * Math.cos(a * D); return ask("A " + l + " m plank of " + M + " kg is held at " + a + "° above the floor. What is the torque of its weight about the hinge? (g = 9.81 m/s²)", v, "N m", "τ = (l/2) M g cos θ = " + l / 2 + " × " + M + " × 9.81 × cos " + a + "° = " + sig(v) + " N m.", { l: l, M: M, a: a }); },
		function () { var l = K.pick([0.9, 1.5, 3, 6]), v = 2 * l / 3; return ask("Coins lie all along a " + l + " m plank. From which distance from the hinge are they left behind when it falls?", v, "m", "A coin is left behind where r α is more than g cos θ. With α = 3 g cos θ / (2 l) this gives r = 2l/3 = " + sig(v) + " m.", { l: l, coin: true, a: 28 }); },
		function () { var l = K.pick([0.5, 1, 2]), a = K.pick([20, 30, 45]), v = Math.sqrt(3 * 9.81 * l * Math.sin(a * D)); return ask("How fast is the free end of a " + l + " m plank when it hits the floor after a start at " + a + "°? (g = 9.81 m/s²)", v, "m/s", "Energy: ½ I ω² = M g (l/2) sin θ, so v = l ω = √(3 g l sin θ) = " + sig(v) + " m/s.", { l: l, a: a }); }]);

	if (st.linked) { $("fp-hint").hidden = true; S.seen = true; } changed();
	window.MESPlankDebug = { S: S, step: step, get f() { return f; }, get t() { return t; }, set t(v) { t = v; paintT(); paintGo(); say(); stage.draw(); }, set: function (o) { for (var k in o) S[k] = o[k]; t = 0; changed(); }, go: go, geo: geo };
})();
