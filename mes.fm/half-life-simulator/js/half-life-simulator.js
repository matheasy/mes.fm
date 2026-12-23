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

/* MESHalf: radioactive decay. Times in any one unit; UNIT turns a unit into seconds. Every nucleus gets its own random life, drawn once from the exponential law, so any moment can be shown exactly (forwards and backwards). */
(function (g) {
	"use strict";
	var LN2 = Math.LN2, NA = 6.02214076e23, UNIT = { us: 1e-6, s: 1, min: 60, h: 3600, d: 86400, y: 365.25 * 86400 }, UN = { us: "µs", s: "s", min: "min", h: "h", d: "days", y: "years" };
	/* key: [name, half-life, unit, molar mass, what comes out, what it is used for] */
	var ISO = {
		c14: ["Carbon-14", 5730, "y", 14.003, "beta", "dating wood, bone and cloth"], tc99m: ["Technetium-99m", 6.01, "h", 98.906, "gamma", "hospital scans"], i131: ["Iodine-131", 8.02, "d", 130.906, "beta, gamma", "treating the thyroid"], f18: ["Fluorine-18", 109.8, "min", 18.001, "beta plus", "PET scans"],
		pa234m: ["Protactinium-234m", 1.16, "min", 234.043, "beta", "school half-life experiment"], rn222: ["Radon-222", 3.82, "d", 222.018, "alpha", "gas that collects in cellars"], co60: ["Cobalt-60", 5.27, "y", 59.934, "beta, gamma", "treating cancer, sterilising tools"], cs137: ["Caesium-137", 30.1, "y", 136.907, "beta, gamma", "nuclear fallout, gauges"],
		sr90: ["Strontium-90", 28.8, "y", 89.908, "beta", "thickness gauges"], h3: ["Tritium (hydrogen-3)", 12.32, "y", 3.016, "beta", "glowing exit signs"], am241: ["Americium-241", 432.6, "y", 241.057, "alpha, gamma", "smoke alarms"], ra226: ["Radium-226", 1600, "y", 226.025, "alpha, gamma", "old glowing watch dials"],
		po210: ["Polonium-210", 138.4, "d", 209.983, "alpha", "removing static, very poisonous"], u235: ["Uranium-235", 7.04e8, "y", 235.044, "alpha, gamma", "nuclear fuel"], k40: ["Potassium-40", 1.25e9, "y", 39.964, "beta, gamma", "dating rocks, found in bananas"], u238: ["Uranium-238", 4.468e9, "y", 238.051, "alpha", "dating the oldest rocks"]
	};
	var M = { LN2: LN2, NA: NA, UNIT: UNIT, UN: UN, ISO: ISO };
	M.lambda = function (T) { return LN2 / T; };
	M.frac = function (t, T) { return Math.pow(2, -t / T); };
	M.age = function (f, T) { return f > 0 ? T * Math.log(1 / f) / LN2 : Infinity; };   // time until the fraction f is left
	M.halfFrom = function (N0, N, t) { return N > 0 && N < N0 ? t * LN2 / Math.log(N0 / N) : NaN; };
	M.lives = function (n, rnd) { rnd = rnd || Math.random; var a = new Float64Array(n); for (var i = 0; i < n; i++) a[i] = -Math.log(1 - rnd()) / LN2; return a; };   // in half-lives
	M.left = function (lives, x) { var n = 0; for (var i = 0; i < lives.length; i++) if (lives[i] > x) n++; return n; };   // x = time in half-lives
	M.spread = function (N0, x) { var p = Math.pow(2, -x); return Math.sqrt(N0 * p * (1 - p)); };   // standard deviation of the number left (binomial)
	M.perGram = function (key) { var i = ISO[key]; return LN2 / (i[1] * UNIT[i[2]]) * NA / i[3]; };   // becquerels in one gram
	M.nice = function (sec) { var y = sec / UNIT.y; if (y >= 1) return [y, "y"]; if (sec >= 86400) return [sec / 86400, "d"]; if (sec >= 3600) return [sec / 3600, "h"]; if (sec >= 60) return [sec / 60, "min"]; if (sec >= 1e-3) return [sec, "s"]; return [sec * 1e6, "us"]; };
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESHalf = M;
})(typeof window !== "undefined" ? window : this);

/* MES Half-Life Simulator (mes.fm/half-life-simulator). Decay = MESHalf (lib.js), page helpers = MESKit. Time runs in half-lives (x); shown in the chosen unit. */
(function () {
	"use strict";
	var H = window.MESHalf, K = window.MESKit, root = document.getElementById("hl"); if (!H || !root) return;
	var $ = K.$, sig = K.sig, DEF = { iso: "c14", T: 5730, unit: "y", N: 400, sp: 0.25, left: 70, graph: "steps" }, st = K.store("mes-halflife:v1", DEF, ["iso", "T", "unit", "N", "left"]), S = st.S, XM = 6, NS = 240;
	var LM = { T: [1e-6, 1e12], N: [1, 3000], sp: [0.02, 2], left: [0.001, 99.99] }; for (var z in LM) S[z] = K.clamp(S[z], LM[z][0], LM[z][1]); S.N = Math.round(S.N); if (!H.UNIT[S.unit]) S.unit = "y"; if (S.iso && !H.ISO[S.iso]) S.iso = "";
	var x = 0, lives, counts, run = false, snd = false, drag = null, view = null, geo = {}, ac = null;
	function sample() { lives = H.lives(S.N); counts = []; var a = Array.prototype.slice.call(lives).sort(function (p, q) { return p - q; }), j = 0; for (var i = 0; i <= NS; i++) { while (j < a.length && a[j] <= i * XM / NS) j++; counts.push(a.length - j); } }
	function U() { return H.UN[S.unit]; } function tm(v, n) { return sig(v, n) + " " + U(); }

	/* ---------- picture ---------- */
	var cv = $("hl-c"), wrap = $("hl-wrap");
	function draw(c, w, h, P) {
		c.fillStyle = P.bg; c.fillRect(0, 0, w, h); var wide = w > h * 1.25, top = 54, gx = 12, gy = top + 4, gw = wide ? w * 0.42 - 16 : w - 24, gh = wide ? h - top - 34 : (h - top) * 0.46 - 22, N = S.N;
		/* nuclei */
		var cols = Math.max(1, Math.ceil(Math.sqrt(N * gw / gh))), rows = Math.ceil(N / cols), cs = Math.min(gw / cols, gh / rows, 34), ox = gx + (gw - cs * cols) / 2, oy = gy + (gh - cs * rows) / 2, r = cs * 0.38, i, px, py, l, fl = 0.05, off = P.dark ? "#39424f" : "#cfd8e3";
		for (i = 0; i < N; i++) { px = ox + (i % cols + 0.5) * cs; py = oy + (Math.floor(i / cols) + 0.5) * cs; l = lives[i]; c.beginPath(); c.arc(px, py, r, 0, 7); c.fillStyle = l > x ? P.orange : off; c.fill(); if (l <= x && x - l < fl) { var q = (x - l) / fl; c.globalAlpha = 1 - q; c.beginPath(); c.arc(px, py, r * (1 + 1.6 * q), 0, 7); c.strokeStyle = P.red; c.lineWidth = 2; c.stroke(); var an = i * 2.4, d = r + cs * 1.6 * q; K.line(c, px + d * Math.cos(an), py + d * Math.sin(an), px + (d + cs * 0.7) * Math.cos(an), py + (d + cs * 0.7) * Math.sin(an), P.red, 2); c.globalAlpha = 1; } }
		K.dot(c, gx + 6, gy + gh + 13, 5, P.orange); K.text(c, "not yet", gx + 15, gy + gh + 13, 12, P.ink); K.dot(c, gx + 74, gy + gh + 13, 5, off); K.text(c, "decayed", gx + 83, gy + gh + 13, 12, P.ink);
		/* curve */
		var L = (wide ? w * 0.42 : 0) + 48, R = w - 18, T = wide ? top + 14 : gy + gh + 42, B = h - 40; if (!view || !drag) view = { tm: XM * S.T }; var X = function (t) { return L + (R - L) * t / view.tm; }, Y = function (n) { return B - (B - T) * n / N; };
		K.ticks(0, N, 4).forEach(function (v) { K.line(c, L, Y(v), R, Y(v), P.grid, 1); K.text(c, sig(v, 4), L - 6, Y(v), 11.5, P.mut, "right"); }); K.ticks(0, view.tm, w < 480 ? 3 : 5).forEach(function (v) { K.text(c, sig(v), X(v), B + 13, 11.5, P.mut, "center"); }); K.line(c, L, T - 6, L, B, P.axis, 1.5); K.line(c, L, B, R, B, P.axis, 1.5); K.text(c, "time (" + U() + ")", (L + R) / 2, B + 29, 12.5, P.ink, "center"); K.text(c, "nuclei left", L + 4, T - 12, 12.5, P.ink);
		["½", "¼", "⅛"].forEach(function (f, k) { var tx = X((k + 1) * S.T), ty = Y(N * Math.pow(0.5, k + 1)); if (tx > R) return; K.line(c, tx, B, tx, ty, P.green, 1.2, [4, 4]); K.line(c, L, ty, tx, ty, P.green, 1.2, [4, 4]); K.text(c, f, tx + 12, ty - 10, 15, P.green, "center", 700); });
		c.beginPath(); for (i = 0; i <= 160; i++) { var t = view.tm * i / 160; if (i) c.lineTo(X(t), Y(N * H.frac(t, S.T))); else c.moveTo(X(t), Y(N)); } c.strokeStyle = P.mut; c.lineWidth = 2; c.setLineDash([6, 5]); c.stroke(); c.setLineDash([]);
		var now = H.left(lives, x), nx = X(x * S.T), ny = Y(now); c.save(); c.beginPath(); c.rect(L, 0, R - L + 4, h); c.clip(); c.beginPath(); c.moveTo(X(0), Y(N)); for (i = 1; i <= NS && i * XM / NS < x; i++) c.lineTo(X(i * XM / NS * S.T), Y(counts[i])); c.lineTo(nx, ny); c.strokeStyle = P.blue; c.lineWidth = 3; c.lineJoin = "round"; c.stroke(); c.restore();
		K.line(c, nx, T, nx, B, P.red, 1.2, [3, 4]); var hx = X(S.T); K.handle(c, hx, B, P.green, P, drag === "T"); K.tag(c, "half-life", hx, B - 20, P.green, P, "center", 12); K.handle(c, nx, ny, P.red, P, drag === "t"); K.tag(c, now + " left", nx + 14, ny - 14 < T ? T : ny - 14, P.red, P, nx > R - 90 ? "right" : "left", 13); geo = { t: { x: nx, y: ny }, T: { x: hx, y: B }, L: L, R: R, T0: T, B: B };
	}
	var stage = K.stage(cv, { aspect: 2, aspectS: 0.78, min: 300, draw: draw });
	K.pointer(cv, {
		hit: function (p) { if (!geo.t) return null; var r = p.touch ? 28 : 16; if (Math.hypot(p.x - geo.t.x, p.y - geo.t.y) < r) return { k: "t", cursor: "ew-resize" }; if (Math.hypot(p.x - geo.T.x, p.y - geo.T.y) < r) return { k: "T", cursor: "ew-resize" }; return p.x > geo.L - 6 && p.x < geo.R + 6 && p.y > geo.T0 - 6 && p.y < geo.B + 6 ? { k: "t", cursor: "ew-resize" } : null; },
		down: function (h, p) { drag = h.k; if (h.k === "t") { run = false; at(p); } stage.ask(); }, move: function (h, p) { at(p); }, up: function () { drag = null; changed(); } });
	function at(p) { var t = K.clamp((p.x - geo.L) / (geo.R - geo.L), 0, 1) * view.tm; if (drag === "t") { x = Math.min(XM, t / S.T); if (Math.abs(x - Math.round(x)) < 0.03) x = Math.round(x); live(); pb(); stage.ask(); } else { var s = K.niceStep(view.tm, 200); S.T = Math.max(s, +(Math.round(t / s) * s).toPrecision(8)); S.iso = ""; changed(); } }
	cv.addEventListener("keydown", function (e) { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === " ") $("hl-play").click(); else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { run = false; x = K.clamp(x + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : 0.1), 0, XM); live(); pb(); stage.ask(); } else if (e.key === "n" || e.key === "N") $("hl-new").click(); else return; e.preventDefault(); });

	/* ---------- running ---------- */
	function click(n) { if (!ac || n < 1) return; for (var i = 0; i < Math.min(n, 8); i++) { var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + Math.random() * 0.03; o.type = "square"; o.frequency.value = 1800; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.012); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.015); } }
	function tick(dt) { if (!run) { loop.stop(); return; } var a = H.left(lives, x); x = Math.min(XM, x + dt * S.sp); if (snd) click(a - H.left(lives, x)); if (x >= XM) { run = false; pb(); } live(); stage.draw(); } var loop = K.loop(tick);
	function pb() { $("hl-play").textContent = run ? "❚❚" : "▶"; $("hl-play").setAttribute("aria-label", run ? "Pause" : "Play"); }
	$("hl-play").addEventListener("click", function () { if (!run && x >= XM) x = 0; run = !run; if (run) loop.start(); pb(); }); $("hl-new").addEventListener("click", function () { sample(); x = 0; run = true; loop.start(); pb(); changed(); });
	$("hl-snd").addEventListener("click", function () { snd = !snd; if (snd) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { snd = false; K.toast("No sound in this browser"); } } this.setAttribute("aria-pressed", snd); });

	/* ---------- numbers ---------- */
	function live() {
		var now = H.left(lives, x), ex = S.N * H.frac(x, 1), sec = S.T * H.UNIT[S.unit], A = S.iso ? H.perGram(S.iso) * H.frac(x, 1) : 0;
		$("hl-cards").innerHTML = K.card("Time gone", tm(x * S.T), sig(x) + " half-lives", "red") + K.card("Not yet decayed", now + " of " + S.N, "the curve says " + sig(ex) + " ± " + sig(H.spread(S.N, x), 2), "orange") + K.card("Share left", sig(100 * H.frac(x, 1)) + " %", "expected", "blue") + (S.iso ? K.card("Activity of what was 1 gram", K.si(A, "Bq"), "decays each second", "purple") : K.card("Chance to decay", sig(100 * H.LN2 / S.T) + " %", "each " + { us: "µs", s: "second", min: "minute", h: "hour", d: "day", y: "year" }[S.unit] + (H.LN2 / S.T > 0.1 ? " (rate)" : ""), "purple"));
		var f = H.frac(x, 1), t = x * S.T; $("hl-work").innerHTML = "<h3>Step by step</h3>" + K.step("How many half-lives", "t ÷ T = " + K.fr(sig(t), sig(S.T)), sig(x)) + K.step("Share left", "(½)<sup>" + sig(x) + "</sup>", sig(f)) + K.step("Nuclei left", "N = " + S.N + " × " + sig(f), sig(S.N * f)) + K.step("Decay constant", "λ = " + K.fr("ln 2", "T") + " = " + K.fr("0.6931", sig(S.T)), sig(H.lambda(S.T)) + " per " + U().replace(/s$/, "")) + K.step("The same with e", "N₀ e<sup>−λt</sup> = " + S.N + " × e<sup>−" + sig(H.LN2 * x) + "</sup>", sig(S.N * f)) + K.step("λ in seconds", "T = " + sig(sec) + " s", sig(H.LN2 / sec) + " s⁻¹") + K.step("Activity of these nuclei", "A = λN", K.si(H.LN2 / sec * S.N * f, "Bq")); tab(); graph();
	}
	function tab() { var h = ""; for (var i = 0; i <= XM; i++) h += "<tr" + (Math.abs(x - i) < 0.02 ? " class='on'" : "") + "><td><button type='button' data-i='" + i + "'>" + i + "</button></td><td>" + tm(i * S.T) + "</td><td>" + (i ? "1/" + Math.pow(2, i) + " = " : "") + sig(100 / Math.pow(2, i)) + " %</td><td>" + sig(S.N / Math.pow(2, i)) + "</td><td>" + (x >= i - 1e-9 ? H.left(lives, i) : "") + "</td></tr>"; $("hl-tab").innerHTML = "<table class='ph-table'><thead><tr><th>Half-lives</th><th>Time</th><th>Left</th><th>Expected</th><th>Your sample</th></tr></thead><tbody>" + h + "</tbody></table>"; }
	$("hl-tab").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) { run = false; x = +b.dataset.i; live(); pb(); stage.ask(); } });
	function age() { var f = S.left / 100, a = H.age(f, S.T); $("hl-age").innerHTML = K.step("Half-lives gone", K.fr("ln(1 ÷ " + sig(f) + ")", "ln 2"), sig(a / S.T)) + K.step("Age", sig(a / S.T) + " × " + tm(S.T, 4), tm(a)); }
	function iso() { var q = $("hl-q").value.toLowerCase().trim(), l = Object.keys(H.ISO).filter(function (k) { return !q || (H.ISO[k][0] + " " + H.ISO[k][4] + " " + H.ISO[k][5]).toLowerCase().indexOf(q) >= 0; }); $("hl-iso").innerHTML = l.length ? "<table class='ph-table'><thead><tr><th>Isotope</th><th>Half-life</th><th>Gives out</th><th>Known for</th></tr></thead><tbody>" + l.map(function (k) { var i = H.ISO[k]; return "<tr" + (k === S.iso ? " class='on'" : "") + "><td><button type='button' data-k='" + k + "'>" + i[0] + "</button></td><td style='white-space:nowrap'>" + sig(i[1], 4) + " " + H.UN[i[2]] + "</td><td>" + i[4] + "</td><td>" + i[5] + "</td></tr>"; }).join("") + "</tbody></table>" : "<p>Nothing found.</p>"; }
	function use(k) { var i = H.ISO[k]; S.iso = k; S.T = i[1]; S.unit = i[2]; x = 0; run = true; loop.start(); pb(); changed(); } $("hl-iso").addEventListener("click", function (e) { var b = e.target.closest("[data-k]"); if (b) { use(b.dataset.k); wrap.scrollIntoView({ block: "center", behavior: "smooth" }); } }); $("hl-q").addEventListener("input", iso);
	function graph() {
		var P = K.pal(), a = [], b = [], i, o; if (S.graph === "ln") { for (i = 0; i <= 24; i++) { var n = counts[i * NS / 24]; if (n > 0 && i / 4 <= x + 1e-9) a.push([i / 4 * S.T, Math.log(n)]); } b = [[0, Math.log(S.N)], [XM * S.T, Math.log(S.N) - XM * H.LN2]]; o = { yl: "ln N", y0: Math.min(0, b[1][1]), series: [{ pts: b, col: P.mut, dash: [6, 5], name: "expected" }, { pts: a, col: P.blue, dots: true, name: "your sample" }] }; $("hl-gn").textContent = "ln N against time is a straight line. Its slope is −λ, so a line drawn through real readings gives the half-life."; }
		else { for (i = 0; i < 24; i++) { if ((i + 1) / 4 <= x + 1e-9) a.push([(i + 0.5) / 4 * S.T, counts[i * 10] - counts[(i + 1) * 10]]); b.push([(i + 0.5) / 4 * S.T, S.N * (Math.pow(0.5, i / 4) - Math.pow(0.5, (i + 1) / 4))]); } o = { yl: "decays in each quarter of a half-life", y0: 0, series: [{ pts: b, col: P.mut, dash: [6, 5], name: "expected" }, { pts: a, col: P.blue, dots: true, name: "your sample" }] }; $("hl-gn").textContent = "This is what a Geiger counter shows: the count rate halves too, but it jumps around because decay is random."; }
		o.xl = "time (" + U() + ")"; o.x0 = 0; o.x1 = XM * S.T; o.aspect = 1.7; o.min = 220; o.max = 320; K.chart($("hl-g"), o);
	}
	window.addEventListener("resize", graph); K.onTheme(graph);
	function changed() { F1.paint(); F2.paint(); uS.paint(); eS.paint(); F1.els.T.el.querySelector(".ph-nb span").textContent = U(); live(); age(); iso(); stage.ask(); st.save(); }

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { if (k === "N") { v = Math.round(v); if (v !== S.N) { S.N = v; sample(); } } else { S[k] = v; if (k === "T") S.iso = ""; } changed(); }
	var F1 = K.fields($("hl-f1"), [{ k: "T", label: "Half-life", unit: "", min: 0.01, max: 1e10, log: true, hardMin: 1e-6, hardMax: 1e12 }, { k: "N", label: "Nuclei at the start", unit: "", min: 10, max: 2500, log: true, hardMin: 1, hardMax: 3000 }, { k: "sp", label: "Speed", unit: "half-lives per second", min: 0.05, max: 1, step: 0.05, hardMin: 0.02, hardMax: 2 }], get, set), F2 = K.fields($("hl-f2"), [{ k: "left", label: "Share still left", unit: "%", min: 0.5, max: 99.5, step: 0.5, hardMin: 0.001, hardMax: 99.99 }], get, set);
	var uS = K.choice($("hl-unit"), Object.keys(H.UN).map(function (u) { return [u, u === "s" ? "seconds" : u === "min" ? "minutes" : u === "h" ? "hours" : H.UN[u]]; }), function () { return S.unit; }, function (u) { S.unit = u; S.iso = ""; changed(); });
	var eS = K.choice($("hl-ex"), [["c14", "Carbon dating"], ["pa234m", "School experiment"], ["tc99m", "Hospital scan"], ["am241", "Smoke alarm"], ["rn222", "Radon in the cellar"], ["i131", "Iodine-131"], ["u238", "Uranium-238"]], function () { return S.iso; }, use);
	K.choice($("hl-gsel"), [["steps", "Count rate"], ["ln", "ln N (straight line)"]], function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	$("hl-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this half-life"); }); $("hl-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; x = 0; run = false; pb(); sample(); changed(); }); K.fullBtn($("hl-full"), wrap);

	function sh(T, u, N, t) { return function () { S.iso = ""; S.T = T; S.unit = u; if (N) { S.N = N; sample(); } x = Math.min(XM, t / T); run = false; pb(); changed(); }; }
	K.quiz($("hl-quiz"), [
		function () { var T = K.pick([2, 5, 8, 12]), k = K.pick([2, 3, 4]), N = K.pick([800, 1600, 2400]); return { q: "A sample has " + N + " unstable nuclei and a half-life of " + T + " days. How many are left after " + k * T + " days?", a: N / Math.pow(2, k), unit: "nuclei", work: k * T + " days is " + k + " half-lives, so halve " + k + " times: " + N + " ÷ " + Math.pow(2, k) + " = " + N / Math.pow(2, k) + ".", show: sh(T, "d", N, k * T) }; },
		function () { var T = K.pick([3, 6, 10, 15]), k = K.pick([2, 3, 4]), A = K.pick([400, 640, 960]); return { q: "The activity of a source drops from " + A + " Bq to " + A / Math.pow(2, k) + " Bq in " + k * T + " minutes. What is its half-life?", a: T, unit: "min", work: "From " + A + " to " + A / Math.pow(2, k) + " is " + k + " halvings. " + k * T + " ÷ " + k + " = " + T + " min.", show: sh(T, "min", 0, k * T) }; },
		function () { var f = K.pick([80, 60, 40, 30]), a = H.age(f / 100, 5730); return { q: "A piece of old wood has " + f + " % of its carbon-14 left (half-life 5,730 years). About how old is it?", a: a, unit: "years", work: "t = 5,730 × ln(1/" + f / 100 + ") ÷ ln 2 = " + sig(a) + " years.", show: function () { sh(5730, "y", 0, a)(); S.iso = "c14"; S.left = f; changed(); } }; },
		function () { var T = K.pick([10, 20, 50, 100]); return { q: "A nucleus has a half-life of " + T + " s. What is its decay constant λ, per second?", a: H.LN2 / T, unit: "s⁻¹", work: "λ = ln 2 ÷ T = 0.693 ÷ " + T + " = " + sig(H.LN2 / T) + " s⁻¹.", show: sh(T, "s", 0, T) }; }]);
	sample(); changed(); if (!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) { run = true; loop.start(); } pb();
	window.MESHalfDebug = { S: S, geo: function () { return geo; }, get x() { return x; }, set x(v) { x = v; run = false; live(); stage.draw(); }, step: function (t) { run = true; for (var i = 0; i < t / 0.05; i++) tick(0.05); }, use: use };
})();
