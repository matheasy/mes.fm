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

/* MESSpring: Hooke's law, springs in series / parallel, an elastic limit, energy, and the exact motion of a mass on a (damped) spring. SI units. Pure; tests tool_apps_src/hookes-law-tests.js */
(function (root) {
	"use strict";
	function series(ks) { var s = 0; ks.forEach(function (k) { s += 1 / k; }); return 1 / s; }
	function parallel(ks) { var s = 0; ks.forEach(function (k) { s += k; }); return s; }
	function kEff(ks, arr) { return arr === "ser" ? series(ks) : arr === "par" ? parallel(ks) : ks[0]; }
	/* one spring past its elastic limit FL: extra stretch that stays, growing with the square of the overload (a simple model, not a material law). FL = Infinity: never. */
	function plastic(F, k, FL) { return F > FL ? 3 * (F - FL) * (F - FL) / (k * FL) : 0; }
	function extOne(F, k, FL, set) { return F / k + Math.max(set || 0, plastic(F, k, FL)); }
	function forceOne(x, k, FL, set) { var el = (x - (set || 0)) * k; if (x <= (set || 0)) return Math.min(0, el); if (el <= FL || plastic(el, k, FL) <= (set || 0)) return el; var lo = 0, hi = x * k; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (extOne(m, k, FL, set) < x) lo = m; else hi = m; } return (lo + hi) / 2; }
	/* the whole set: extension under force F, and force at extension x. sets = permanent stretch of each spring */
	function ext(F, ks, arr, FL, sets) {
		sets = sets || []; if (arr === "ser") { var s = 0; ks.forEach(function (k, i) { s += extOne(F, k, FL, sets[i]); }); return s; } if (arr !== "par") return extOne(F, ks[0], FL, sets[0]);
		var lo = -Math.abs(F) / Math.min.apply(0, ks) - 1e-9, hi = 1e-9; while (force(hi, ks, arr, FL, sets) < F) hi = hi * 2 + 1e-6; for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (force(m, ks, arr, FL, sets) < F) lo = m; else hi = m; } return (lo + hi) / 2;
	}
	function force(x, ks, arr, FL, sets) {
		sets = sets || []; if (arr === "par") { var s = 0; ks.forEach(function (k, i) { s += forceOne(x, k, FL, sets[i]); }); return s; } if (arr !== "ser") return forceOne(x, ks[0], FL, sets[0]);
		var lo = -1, hi = 1; while (ext(lo, ks, arr, FL, sets) > x) lo *= 2; while (ext(hi, ks, arr, FL, sets) < x) hi *= 2; for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (ext(m, ks, arr, FL, sets) < x) lo = m; else hi = m; } return (lo + hi) / 2;
	}
	/* force in each spring when the whole set carries F */
	function shares(F, ks, arr, FL, sets) { if (arr === "par") { var x = ext(F, ks, arr, FL, sets); return ks.map(function (k, i) { return forceOne(x, k, FL, (sets || [])[i]); }); } return ks.map(function () { return F; }); }
	/* permanent stretch left after the set has carried F */
	function wear(F, ks, arr, FL, sets) { return shares(F, ks, arr, FL, sets).map(function (f, i) { return Math.max((sets || [])[i] || 0, plastic(f, ks[i], FL)); }); }
	function period(m, k) { return 2 * Math.PI * Math.sqrt(m / k); }
	/* exact solution of m x" = -k x - c x' after a time t; x = displacement from rest position, v = speed */
	function osc(m, k, c, x0, v0, t) {
		var g = c / (2 * m), w2 = k / m, d = w2 - g * g, e = Math.exp(-g * t);
		if (d > 1e-12 * w2) { var w = Math.sqrt(d), C = Math.cos(w * t), S = Math.sin(w * t), B = (v0 + g * x0) / w; return [e * (x0 * C + B * S), e * (v0 * C - (g * B + w * x0) * S)]; }
		if (d < -1e-12 * w2) { var q = Math.sqrt(-d), r1 = -g + q, r2 = -g - q, a = (v0 - r2 * x0) / (r1 - r2), b = x0 - a, E1 = Math.exp(r1 * t), E2 = Math.exp(r2 * t); return [a * E1 + b * E2, a * r1 * E1 + b * r2 * E2]; }
		var z = v0 + g * x0; return [e * (x0 + z * t), e * (v0 - g * z * t)];
	}
	/* least-squares line y = a x + b */
	function fit(p) { var n = p.length, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0; if (n < 2) return null; p.forEach(function (q) { sx += q[0]; sy += q[1]; sxx += q[0] * q[0]; sxy += q[0] * q[1]; syy += q[1] * q[1]; }); var d = n * sxx - sx * sx; if (Math.abs(d) < 1e-18) return null; var a = (n * sxy - sx * sy) / d, b = (sy - a * sx) / n, u = n * syy - sy * sy; return { a: a, b: b, r2: u > 0 ? Math.pow(n * sxy - sx * sy, 2) / (d * u) : 1 }; }
	var H = { series: series, parallel: parallel, kEff: kEff, extOne: extOne, forceOne: forceOne, ext: ext, force: force, shares: shares, wear: wear, period: period, osc: osc, fit: fit, plastic: plastic };
	if (typeof module !== "undefined" && module.exports) module.exports = H; root.MESSpring = H;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Hooke's Law & Springs Simulator (mes.fm/hookes-law-simulator). Physics = MESSpring (lib.js), page helpers = MESKit. Inside: metres, kilograms, newtons. The page shows grams and centimetres. */
(function () {
	"use strict";
	var H = window.MESSpring, K = window.MESKit, root = document.getElementById("hk"); if (!H || !root) return;
	var $ = K.$, sig = K.sig, si = K.si, G = { earth: ["Earth", 9.81], moon: ["Moon", 1.62], mars: ["Mars", 3.71], jupiter: ["Jupiter", 24.79] };
	var DEF = { arr: "one", k1: 25, k2: 25, k3: 25, m: 200, L0: 10, w: "earth", lim: false, FL: 6, c: 0.02, vec: true, noise: false, graph: "x", rd: "" }, st = K.store("mes-hooke:v1", DEF, ["arr", "k1", "k2", "k3", "m", "L0", "w", "lim", "FL", "c"]), S = st.S;
	var LIM = { k1: [0.1, 1e6], k2: [0.1, 1e6], k3: [0.1, 1e6], m: [0, 1e6], L0: [1, 500], FL: [0.1, 1e5], c: [0, 1000] }; for (var q0 in LIM) S[q0] = K.clamp(S[q0], LIM[q0][0], LIM[q0][1]);
	var ARR = [["one", "One spring"], ["ser2", "2 in series"], ["ser3", "3 in series"], ["par2", "2 in parallel"], ["par3", "3 in parallel"]]; if (!ARR.some(function (a) { return a[0] === S.arr; })) S.arr = "one"; if (!G[S.w]) S.w = "earth";
	var d = 0, v = 0, A = 0, time = 0, running = true, sets = [0, 0, 0], trace = [], drag = false, view = null, geo = {}, reads = S.rd ? S.rd.split(";").map(function (r) { return r.split(",").map(Number); }).filter(function (r) { return r.length === 2 && isFinite(r[0]) && isFinite(r[1]); }) : [];
	function ks() { return S.arr === "one" ? [S.k1] : /2/.test(S.arr) ? [S.k1, S.k2] : [S.k1, S.k2, S.k3]; } function ar() { return S.arr.slice(0, 3); } function g() { return G[S.w][1]; } function mass() { return S.m / 1000; } function FL() { return S.lim ? S.FL : Infinity; }
	function kE() { return H.kEff(ks(), ar()); } function W() { return mass() * g(); } function rest() { return H.ext(W(), ks(), ar(), FL(), sets); } function stretched() { return rest() + d; } function pull() { return H.force(stretched(), ks(), ar(), FL(), sets); }
	function each(F) { return H.shares(F, ks(), ar(), FL(), sets).map(function (f, i) { return H.extOne(f, ks()[i], FL(), sets[i]); }); }
	function wear() { if (!S.lim) return; sets = H.wear(Math.max(W(), 0), ks(), ar(), FL(), sets).concat([0, 0]).slice(0, 3); }
	function settle() { d = 0; v = 0; A = 0; trace = []; time = 0; }

	/* ---------- picture ---------- */
	var cv = $("hk-c"), wrap = $("hk-wrap");
	function fit(w, h) { var rows = ar() === "ser" ? ks().length : 1, L = rows * S.L0 / 100, x = Math.max(rest() + Math.max(A, Math.abs(d)) * 1.05, L * 0.55), need = L + x, top = 74, s = (h - top - 74) / need, st2 = view && view.h === h && view.w === w ? view.s : 0; if (st2 && s <= st2 * 1.25 && s >= st2 * 0.999) s = st2; return { s: s, top: top, w: w, h: h, L: L }; }
	function coil(x, px, y1, y2, wd, col, k) { var n = 9, lead = Math.min(8, (y2 - y1) * 0.1), a = y1 + lead, b = y2 - lead, lw = K.clamp(1.6 + Math.log10(Math.max(k, 1)) * 0.8, 1.6, 5); x.beginPath(); x.moveTo(px, y1); x.lineTo(px, a); for (var i = 0; i <= n * 24; i++) { var t = i / (n * 24), an = t * n * 2 * Math.PI; x.lineTo(px + wd * Math.sin(an), a + (b - a) * t + (Math.cos(an) - 1) * -2.2 * (1 - Math.abs(2 * t - 1))); } x.lineTo(px, b); x.lineTo(px, y2); x.strokeStyle = col; x.lineWidth = lw; x.lineJoin = "round"; x.stroke(); }
	function draw(x, w, h, P) {
		if (!view || !drag) view = fit(w, h); var s = view.s, top = view.top, wide = w > 520, cx = wide ? Math.max(170, w * 0.27) : w * 0.42, X = stretched(), F = pull(), ex = each(F), kk = ks(), a = ar(), gap = Math.min(54, w * 0.12), y0 = top, i;
		x.fillStyle = P.bg; x.fillRect(0, 0, w, h);
		/* ceiling */
		var cw = 82; x.fillStyle = P.dark ? "#56616f" : "#8a95a5"; x.fillRect(cx - cw, top - 12, 2 * cw, 12); for (i = -cw; i < cw; i += 12) K.line(x, cx + i, top - 12, cx + i + 8, top - 20, P.mut, 1.5);
		/* ruler: zero = the unstretched end */
		var rx = cx - cw - 34, y00 = top + view.L * s, cm = 0.01 * s, big = K.niceStep(60 / cm, 1), sm = big / 5; x.fillStyle = P.dark ? "#4a4127" : "#f6e3a8"; x.fillRect(rx, top, 30, h - top - 12);
		for (var c = Math.ceil(-(view.L * 100) / sm) * sm; y00 + c * cm < h - 14; c += sm) { var isB = Math.abs(c / big - Math.round(c / big)) < 1e-6, yy = y00 + c * cm; if (yy < top + 2) continue; K.line(x, rx + 30, yy, rx + (isB ? 14 : 22), yy, P.dark ? "#f3e4b4" : "#4d3b06", 1.2); if (isB) K.text(x, sig(Math.round(c * 1000) / 1000), rx + 12, yy, 11, P.dark ? "#f3e4b4" : "#4d3b06", "right", 600); }
		K.text(x, "cm", rx + 15, top - 8, 11, P.mut, "center", 600);
		K.line(x, rx + 30, y00, cx + cw, y00, P.mut, 1.3, [5, 5]); K.tag(x, "no load", cx + cw - 6, y00 - 11, P.mut, P, "right", 11);
		/* springs */
		var col = P.dark ? "#b9c6d8" : "#5b6b80", yb;
		if (a === "par") { yb = y0 + S.L0 / 100 * s + X * s; kk.forEach(function (k, j) { var px = cx + (j - (kk.length - 1) / 2) * gap; coil(x, px, y0, yb, Math.min(15, gap * 0.34), S.lim && H.shares(F, kk, a, FL(), sets)[j] > S.FL ? P.red : col, k); }); x.fillStyle = P.dark ? "#8b97a7" : "#5a6675"; x.fillRect(cx - gap * kk.length / 2 - 4, yb - 2, gap * kk.length + 8, 6); yb += 4; }
		else { yb = y0; kk.forEach(function (k, j) { var L = S.L0 / 100 + ex[j]; coil(x, cx, yb, yb + L * s, 17, S.lim && F > S.FL ? P.red : col, k); yb += L * s; if (j < kk.length - 1) K.dot(x, cx, yb, 5, P.dark ? "#8b97a7" : "#5a6675"); }); }
		if (kk.length > 1 || w > 700) kk.forEach(function (k, j) { var px, py; if (a === "par") { px = cx + (j - (kk.length - 1) / 2) * gap; py = top + 12; K.tag(x, sig(k), px, py, P.teal, P, "center", 11); } else { py = y0; for (var z = 0; z < j; z++) py += (S.L0 / 100 + ex[z]) * s; K.tag(x, sig(k) + " N/m", cx + 26, py + (S.L0 / 100 + ex[j]) * s / 2, P.teal, P, "left", 12); } });
		/* pointer on the ruler, and the mass */
		var ye = y00 + X * s; K.line(x, rx + 30, ye, cx - 26, ye, P.red, 1.6); K.arrow(x, cx - 30, ye, rx + 31, ye, P.red, 1.6, 9);
		var bw = K.clamp(26 + 12 * Math.cbrt(mass() * 5), 26, 72), bh = bw * 0.8; K.line(x, cx, yb, cx, yb + 10, P.ink, 2.5); var by = yb + 10; if (S.m > 0) { var gr = x.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0); gr.addColorStop(0, "#8d6a2a"); gr.addColorStop(0.35, "#e2bd66"); gr.addColorStop(1, "#8d6a2a"); x.fillStyle = gr; x.beginPath(); if (x.roundRect) x.roundRect(cx - bw / 2, by, bw, bh, 4); else x.rect(cx - bw / 2, by, bw, bh); x.fill(); x.strokeStyle = "#4d3a14"; x.lineWidth = 1.5; x.stroke(); K.text(x, K.si(S.m, "g"), cx, by + bh / 2, K.clamp(bw * 0.27, 10, 15), "#1d1503", "center", 700); } else K.dot(x, cx, by + 3, 6, P.mut);
		geo.mass = { x: cx, y: by + bh / 2, r: Math.max(bw, 44) * 0.7 };
		if (S.vec && S.m > 0) { var fm = 62 / Math.max(W(), Math.abs(F), 1e-9), ox = cx + bw / 2 + 12, my = by + bh / 2; K.arrow(x, ox, my, ox, my + W() * fm, P.green, 3); K.arrow(x, ox + 14, my, ox + 14, my - F * fm, P.blue, 3); if (wide) { K.tag(x, "weight " + si(W(), "N"), ox + 24, my + Math.min(W() * fm, h - my - 12) - 8, P.green, P, "left", 11.5); K.tag(x, "spring " + si(F, "N"), ox + 24, my - F * fm + 8, P.blue, P, "left", 11.5); } }
		/* chart recorder: the height of the mass, moving off to the right */
		var tx = wide ? cx + 170 : cx + 78, tw = w - tx - (w > 700 ? 138 : 12), yr = y00 + rest() * s, span = wide ? 5 : 3; if (tw > 60 && trace.length > 1) { K.line(x, tx, yr, tx + tw, yr, P.mut, 1.2, [5, 5]); x.beginPath(); var on = false; for (i = trace.length - 1; i >= 0; i--) { var dt = time - trace[i][0]; if (dt > span) break; var qx = tx + tw * dt / span, qy = yr + trace[i][1] * s; if (on) x.lineTo(qx, qy); else { x.moveTo(qx, qy); on = true; } } x.strokeStyle = P.red; x.lineWidth = 2.2; x.lineJoin = "round"; x.stroke(); K.dot(x, tx, yr + d * s, 4, P.red); if (wide) K.tag(x, "rest position", tx + tw, yr - 11, P.mut, P, "right", 11); var T = H.period(mass(), kE()); if (A * s > 14 && T < span * 0.8 && S.c * S.c < 4 * mass() * kE()) { K.line(x, tx + 4, h - 20, tx + 4 + tw * T / span, h - 20, P.purple, 2); K.tag(x, "one bounce " + sig(T) + " s", tx + 4, h - 34, P.purple, P, "left", 11.5); } }
		/* energy bars */
		if (w > 700 && S.m > 0) { var e = energy(), tot = Math.max(e.k + e.s + e.g, e.max, 1e-12), bx = w - 122, bb = h - 34, hh = h - 170; [["move", e.k, P.orange], ["spring", e.s, P.blue], ["height", e.g, P.green]].forEach(function (r, j) { var X1 = bx + j * 39; x.fillStyle = P.grid; x.fillRect(X1 + 4, bb - hh, 20, hh); x.fillStyle = r[2]; x.fillRect(X1 + 4, bb - hh * r[1] / tot, 20, hh * r[1] / tot); K.text(x, r[0], X1 + 14, bb + 11, 10.5, P.ink, "center", 600); }); K.text(x, "energy", bx + 53, bb - hh - 12, 12, P.ink, "center", 700); }
	}
	/* height energy is measured from the lowest point of the bounce */
	function energy() { var set = H.ext(0, ks(), ar(), FL(), sets), xe = stretched() - set, low = A, k = kE(); return { k: mass() * v * v / 2, s: k * xe * xe / 2, g: W() * (low - d), max: A ? k * Math.pow(rest() - set + A, 2) / 2 : 0 }; }
	var stage = K.stage(cv, { aspect: 1.7, aspectS: 0.95, min: 340, draw: draw });
	K.pointer(cv, {
		hit: function (p) { return geo.mass && Math.hypot(p.x - geo.mass.x, p.y - geo.mass.y) < geo.mass.r + (p.touch ? 16 : 4) ? { cursor: "grab" } : null; },
		down: function (h, p) { drag = true; h.y = p.y; h.d = d; v = 0; $("hk-hint").hidden = true; trace = []; time = 0; },
		move: function (h, p) { var set = H.ext(0, ks(), ar(), FL(), sets), low = -(rest() - Math.min(0, set)) - view.L * 0.25, mx = S.lim ? H.ext(S.FL * 2.2 * (ar() === "par" ? ks().length : 1), ks(), ar(), FL(), sets) - rest() : Math.max(view.L * 1.2, (view.h - view.top - 74) / view.s - view.L - rest()); d = K.clamp(h.d + (p.y - h.y) / view.s, low, mx); if (S.lim) { var X = stretched(), F = pull(); if (F > 0) { var z = H.wear(F, ks(), ar(), FL(), sets).concat([0, 0]).slice(0, 3); if (z.some(function (q, i) { return q > sets[i] + 1e-9; })) { sets = z; d = X - rest(); h.d = d; h.y = p.y; } } } A = Math.abs(d); numbers(true); stage.ask(); },
		up: function () { drag = false; A = Math.abs(d); if (A * view.s < 2) settle(); else { running = true; loop.start(); } changed(true); }
	});
	cv.addEventListener("keydown", function (e) { if (e.key === "ArrowUp" || e.key === "ArrowDown") { S.m = Math.max(0, S.m + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 100 : 10)); settle(); changed(); } else if (e.key === " ") kick(); else if (e.key === "s" || e.key === "S") { settle(); changed(true); } else return; e.preventDefault(); });
	function kick(a) { if (S.m <= 0) return; var set = H.ext(0, ks(), ar(), FL(), sets); d = A = a || 0.6 * (rest() - set); v = 0; time = 0; trace = []; running = true; loop.start(); changed(true); }

	/* ---------- time ---------- */
	var lastN = 0; function step(dt) { if (drag || (!d && !v) || S.m <= 0) { return; } var n = Math.max(1, Math.ceil(dt / 0.01)), i; for (i = 0; i < n; i++) { var q = H.osc(mass(), kE(), S.c, d, v, dt / n); d = q[0]; v = q[1]; time += dt / n; trace.push([time, d, v]); } while (trace.length > 6000) trace.shift(); if (S.c > 0) A = Math.max(A * 0 + Math.sqrt(d * d + v * v * mass() / kE()), 0); if (A < 1e-5 * Math.max(rest(), 0.001) + 1e-7) settle(); if ((lastN += dt) > 0.12) { lastN = 0; numbers(true); bounce(); } }
	var loop = K.loop(function (dt) { if (!running) { loop.stop(); return; } step(dt); stage.draw(); });
	$("hk-play").addEventListener("click", function () { if (!d && !v) { kick(); pb(); return; } running = !running; if (running) loop.start(); pb(); }); function pb() { var go = running && (d || v); $("hk-play").textContent = go ? "❚❚" : "▶"; $("hk-play").setAttribute("aria-label", go ? "Pause" : "Let it bounce"); $("hk-stop").disabled = !d && !v; }
	$("hk-stop").addEventListener("click", function () { settle(); changed(true); });

	/* ---------- numbers ---------- */
	function changed(keep) { wear(); if (!keep) { F1.paint(); F2.paint(); arrS.paint(); wS.paint(); } $("hk-lim").checked = S.lim; $("hk-noise").checked = S.noise; $("hk-vec").setAttribute("aria-pressed", S.vec); $("hk-new").hidden = !sets.some(function (s) { return s > 1e-6; }); numbers(); graph(); bounce(); work(); st.save(); pb(); stage.ask(); }
	function cm(x) { return sig(x * 100) + " cm"; }
	function numbers() {
		var X = stretched(), F = pull(), k = kE(), set = H.ext(0, ks(), ar(), FL(), sets), T0 = H.period(mass(), k), over = S.c * S.c >= 4 * mass() * k, T = over ? T0 : T0 / Math.sqrt(1 - S.c * S.c / (4 * mass() * k || 1));
		$("hk-cards").innerHTML = K.card("Extension", cm(X), d || v ? "at rest " + cm(rest()) : "", "red") + K.card("Force on the springs", si(F, "N"), ks().length > 1 ? (ar() === "ser" ? "the same in each" : "shared between them") : "", "blue") + K.card("Spring constant" + (ks().length > 1 ? " of the set" : ""), sig(k) + " N/m", ks().length > 1 ? "from " + ks().map(function (q) { return sig(q); }).join(", ") : "", "teal") + K.card("Energy stored", si(k * Math.pow(X - set, 2) / 2, "J"), "½ k x²", "purple") + K.card("One bounce takes", S.m > 0 ? (over ? "no bounce" : sig(T) + " s") : "–", S.m > 0 ? (over ? "too much damping" : sig(1 / T) + " Hz" + (T > T0 * 1.005 ? ", " + sig(T0) + " s undamped" : "")) : "hang a mass on it", "orange");
		var w = []; if (S.lim && F > S.FL * (ar() === "par" ? 1 : 1) && H.shares(F, ks(), ar(), FL(), sets).some(function (f) { return f > S.FL; })) w.push("Past the elastic limit of " + sig(S.FL) + " N: this stretch will not all come back."); else if (set > 1e-5) w.push("The springs were pulled past their limit. With no load they now stay " + cm(set) + " longer."); if ((d || v) && A > rest() - set + 1e-6 && S.m > 0) w.push("At the top the springs are squeezed. A real close-coiled spring would go slack there, and the simple period formula would no longer hold."); $("hk-warn").hidden = !w.length; $("hk-warn").textContent = w.join(" ");
	}
	function work() {
		var s = K.step, f = K.fr, k = ks(), a = ar(), h = "<h3>Step by step</h3>", K1 = kE(), F = W(), X = F / K1, T = H.period(mass(), K1);
		if (a === "ser") h += s("In series", f("1", "k") + " = " + k.map(function (q) { return f("1", sig(q)); }).join(" + "), sig(K1) + " N/m"); if (a === "par") h += s("In parallel", "k = " + k.map(function (q) { return sig(q); }).join(" + "), sig(K1) + " N/m");
		h += s("Weight", "F = m g = " + sig(mass()) + " kg × " + g() + " N/kg", si(F, "N")) + s("Extension at rest", "x = " + f("F", "k") + " = " + f(sig(F), sig(K1)), sig(X) + " m = " + cm(X)) + s("Energy stored", "E = ½ k x² = ½ × " + sig(K1) + " × " + sig(X) + "²", si(K1 * X * X / 2, "J"));
		if (S.m > 0) { h += s("Period", "T = 2π" + K.rt(f("m", "k")) + " = 2π" + K.rt(f(sig(mass()), sig(K1))), sig(T) + " s"); if (A) h += s("Fastest (in the middle)", "v = A × 2π/T = " + sig(A) + " × " + sig(2 * Math.PI / T), sig(A * 2 * Math.PI / T) + " m/s"); }
		if (S.lim && rest() > X + 1e-6) h += "<p class='tu-note'>These steps use Hooke's law. Your springs are past the limit, so the real stretch is " + cm(rest()) + ".</p>"; $("hk-work").innerHTML = h;
	}
	var GG = null; function graph() {
		var C = K.pal(), kk = ks(), a = ar(), n = a === "par" ? kk.length : 1, Fm = Math.max(W() * 1.4, S.lim ? S.FL * n * 1.6 : 0, 0.5, reads.reduce(function (m, r) { return Math.max(m, r[0] * 1.1); }, 0)), p = [], i, fr = [0, 0, 0]; for (i = 0; i <= 120; i++) { var F = Fm * i / 120; p.push([H.ext(F, kk, a, FL(), fr) * 100, F]); }
		var X = rest(), ser = []; if (!sets.some(function (z) { return z > 1e-9; })) ser.push({ pts: p.filter(function (q) { return q[1] <= W(); }).concat([[X * 100, W()]]), col: C.purple, fill: true, w: 0.1 }); ser.push({ pts: p, col: C.blue, name: "your springs" }); if (sets.some(function (z) { return z > 1e-9; })) { var u = []; for (i = 0; i <= 40; i++) { F = W() * i / 40; u.push([H.ext(F, kk, a, FL(), sets) * 100, F]); } ser.push({ pts: u, col: C.red, dash: [6, 5], name: "after damage" }); } if (reads.length) ser.push({ pts: reads.map(function (r) { return [r[1] * 100, r[0]]; }), col: C.orange, dots: true, name: "readings" });
		GG = K.chart($("hk-g"), { aspect: 1.6, min: 230, max: 340, xl: "extension (cm)", yl: "force (N)", x0: 0, y0: 0, y1: Fm * 1.05, series: ser, marks: [{ x: X * 100, y: W(), col: C.red, t: "you are here" }] });
		$("hk-gn").textContent = (S.lim ? "Straight up to the limit, then it bends. " : "A straight line through zero: that is Hooke's law. ") + "The slope is the spring constant (" + sig(kE()) + " N/m)" + (sets.some(function (z) { return z > 1e-9; }) ? "." : ", and the shaded triangle is the energy stored. Drag on the graph to change the mass.");
	}
	var gd = function (p) { S.m = Math.max(0, Math.round(GG.iy(p.y) / g() * 1000 / 5) * 5); settle(); changed(); }; K.pointer($("hk-g"), { hit: function (p) { return GG && p.x > GG.L && p.y < GG.B ? { cursor: "ns-resize" } : null; }, down: function () {}, move: function (h, p) { gd(p); }, up: function (h, p, tap) { if (tap) gd(p); } });
	function bounce() {
		var C = K.pal(), k = kE(), m = mass(), t0 = trace.length ? trace[0][0] : 0, T = m > 0 ? H.period(m, k) : 1, show = Math.max(4 * T, 1), t1 = Math.max(time, show), a = Math.max(0, t1 - Math.max(show, 6 * T)), pts = trace.filter(function (q) { return q[0] >= a; }), o = { aspect: 1.7, min: 210, max: 320, xl: "time (s)", x0: a, x1: t1, series: [] }, n = "", amp = Math.max(A, 1e-6), step = Math.max(1, Math.floor(pts.length / 500)); pts = pts.filter(function (q, i) { return i % step === 0; });
		if (!pts.length) pts = [[0, 0, 0], [t1, 0, 0]]; var set = H.ext(0, ks(), ar(), FL(), sets), R = rest() - set;
		if (S.graph === "x") { o.yl = "distance below rest (cm)"; o.series = [{ pts: pts.map(function (q) { return [q[0], q[1] * 100]; }), col: C.red }]; n = "A cosine curve. Its height is the amplitude, and one full wave is one period."; }
		else if (S.graph === "v") { o.yl = "speed downward (m/s)"; o.series = [{ pts: pts.map(function (q) { return [q[0], q[2]]; }), col: C.orange }]; n = "Fastest as it passes the rest position, and zero for a moment at the top and bottom."; }
		else { o.yl = "energy (J)"; o.y0 = 0; var Lw = pts.reduce(function (z, q) { return Math.max(z, q[1]); }, 0); o.series = [["moving", function (q) { return m * q[2] * q[2] / 2; }, C.orange], ["spring", function (q) { return k * Math.pow(R + q[1], 2) / 2; }, C.blue], ["height", function (q) { return W() * (Lw - q[1]); }, C.green]].map(function (r) { return { pts: pts.map(function (q) { return [q[0], r[1](q)]; }), col: r[2], name: r[0] }; }); o.series.push({ pts: pts.map(function (q) { return [q[0], m * q[2] * q[2] / 2 + k * Math.pow(R + q[1], 2) / 2 + W() * (Lw - q[1])]; }), col: C.ink, dash: [6, 4], name: "total" }); n = "Energy moves between three stores. The total stays level" + (S.c ? ", apart from what damping takes away." : "."); }
		K.chart($("hk-o"), o); $("hk-on").textContent = d || v || trace.length ? n : "Pull the mass down and let go to fill this graph.";
	}
	window.addEventListener("resize", function () { graph(); bounce(); }); K.onTheme(function () { graph(); bounce(); });

	/* ---------- the experiment ---------- */
	function table() { S.rd = reads.map(function (r) { return +r[0].toPrecision(6) + "," + +r[1].toPrecision(6); }).join(";"); var f = H.fit(reads.map(function (r) { return [r[1], r[0]]; })); $("hk-tab").innerHTML = reads.length ? "<table class='ph-table'><thead><tr><th>Force (N)</th><th>Extension (cm)</th><th>F ÷ x (N/m)</th></tr></thead><tbody>" + reads.map(function (r) { return "<tr><td>" + sig(r[0]) + "</td><td>" + sig(r[1] * 100) + "</td><td>" + (r[1] > 1e-6 ? sig(r[0] / r[1]) : "–") + "</td></tr>"; }).join("") + "</tbody></table>" : "<p class='tu-note'>No readings yet.</p>"; $("hk-fit").innerHTML = f && f.a > 0 ? "Slope of the best straight line: <b>k = " + sig(f.a) + " N/m</b>. The springs were set to " + sig(kE()) + " N/m." : ""; st.save(); graph(); }
	function read() { return H.ext(W(), ks(), ar(), FL(), sets) + (S.noise ? 0.001 * (Math.random() + Math.random() + Math.random() - 1.5) / 0.75 : 0); }
	$("hk-read").addEventListener("click", function () { if (d || v) { settle(); changed(true); } var F = W(); reads = reads.filter(function (r) { return Math.abs(r[0] - F) > 1e-6; }); reads.push([F, Math.max(0, read())]); reads.sort(function (a, b) { return a[0] - b[0]; }); if (reads.length > 40) reads.shift(); table(); K.toast("Recorded " + si(F, "N")); });
	$("hk-auto").addEventListener("click", function () { var m0 = S.m, top = Math.max(S.m, 100) / 5; reads = []; settle(); for (var i = 0; i < 6; i++) { S.m = top * i; wear(); reads.push([W(), Math.max(0, read())]); } S.m = m0; table(); changed(); });
	$("hk-clr").addEventListener("click", function () { reads = []; table(); }); $("hk-noise").addEventListener("change", function () { S.noise = this.checked; st.save(); });

	/* ---------- controls ---------- */
	function fresh() { sets = [0, 0, 0]; settle(); } function get(k) { return S[k]; } function set(k, x) { S[k] = x; if (k === "c") { changed(true); F2.paint(); return; } if (k !== "m") sets = [0, 0, 0]; settle(); changed(); }
	var F1 = K.fields($("hk-f1"), [{ k: "m", label: "Mass hung on it", unit: "g", min: 0, max: 1000, step: 10, hardMax: 1e6 }, { k: "k1", label: "Spring constant", unit: "N/m", min: 5, max: 500, log: true, hardMin: 0.1, hardMax: 1e6 }, { k: "k2", label: "Second spring", unit: "N/m", min: 5, max: 500, log: true, hardMin: 0.1, hardMax: 1e6, only: function () { return ks().length > 1; } }, { k: "k3", label: "Third spring", unit: "N/m", min: 5, max: 500, log: true, hardMin: 0.1, hardMax: 1e6, only: function () { return ks().length > 2; } }, { k: "L0", label: "Length with no load", unit: "cm", min: 2, max: 40, step: 0.5, hardMin: 1, hardMax: 500 }], get, set);
	var F2 = K.fields($("hk-f2"), [{ k: "FL", label: "Elastic limit of each spring", unit: "N", min: 1, max: 30, step: 0.5, hardMin: 0.1, hardMax: 1e5, only: function () { return S.lim; } }, { k: "c", label: "Damping", unit: "N s/m", min: 0, max: 3, step: 0.01, hardMax: 1000, note: "0 = it bounces for ever" }], get, set);
	var arrS = K.choice($("hk-arr"), ARR, function () { return S.arr; }, function (x) { S.arr = x; fresh(); reads = []; table(); changed(); }), wS = K.choice($("hk-w"), Object.keys(G).map(function (k) { return [k, G[k][0], "g = " + G[k][1] + " N/kg"]; }), function () { return S.w; }, function (x) { S.w = x; settle(); changed(); });
	$("hk-lim").addEventListener("change", function () { S.lim = this.checked; fresh(); changed(); }); $("hk-new").addEventListener("click", function () { fresh(); if (W() > S.FL) S.m = Math.floor(S.FL / g() * 50) * 10; changed(); K.toast("New springs, not stretched yet"); }); $("hk-vec").addEventListener("click", function () { S.vec = !S.vec; changed(true); });
	$("hk-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens these springs"); }); $("hk-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; reads = []; fresh(); table(); changed(); }); K.fullBtn($("hk-full"), wrap);
	K.choice($("hk-gsel"), [["x", "Position"], ["v", "Speed"], ["e", "Energy"]], function () { return S.graph; }, function (x) { S.graph = x; st.save(); bounce(); });
	var B = { w: "earth", lim: false, c: 0.02, L0: 10, k1: 25, k2: 25, k3: 25, m: 200 }, EX = [["one", "One spring", { arr: "one" }], ["ser", "Two in series", { arr: "ser2" }], ["par", "Two in parallel", { arr: "par2" }], ["mix", "Soft and stiff in series", { arr: "ser2", k1: 20, k2: 80, m: 300 }], ["bounce", "Slow bounce", { arr: "one", k1: 10, m: 300, L0: 6, c: 0 }, 1], ["damp", "Damped, like a car", { arr: "one", k1: 40, m: 500, c: 2.5 }, 1], ["moon", "On the Moon", { arr: "one", w: "moon", m: 500 }], ["lim", "Past the elastic limit", { arr: "one", k1: 40, lim: true, FL: 5, m: 620 }]];
	K.choice($("hk-ex"), EX, function () { return ""; }, function (x) { var e = EX.filter(function (q) { return q[0] === x; })[0], k; for (k in B) S[k] = B[k]; for (k in e[2]) S[k] = e[2][k]; reads = []; fresh(); view = null; table(); changed(); if (e[3]) kick(); });

	/* ---------- questions ---------- */
	function sh(o) { return function () { for (var k in B) S[k] = B[k]; for (k in o) S[k] = o[k]; reads = []; fresh(); view = null; table(); changed(); }; }
	K.quiz($("hk-quiz"), [
		function () { var k = K.pick([20, 25, 40, 50]), F = K.pick([2, 3, 5]); return { q: "A spring has k = " + k + " N/m. How far does a force of " + F + " N stretch it, in centimetres?", a: 100 * F / k, unit: "cm", work: "x = F/k = " + F + "/" + k + " = " + sig(F / k) + " m = " + sig(100 * F / k) + " cm.", show: sh({ arr: "one", k1: k, m: +(F / 9.81 * 1000).toPrecision(5) }) }; },
		function () { var a = K.pick([10, 20, 30, 60]), b = K.pick([20, 30, 60]), k = a * b / (a + b); return { q: "Springs of " + a + " N/m and " + b + " N/m are joined end to end (in series). What is the spring constant of the pair?", a: k, unit: "N/m", work: "1/k = 1/" + a + " + 1/" + b + ", so k = " + sig(k) + " N/m: softer than either one.", show: sh({ arr: "ser2", k1: a, k2: b }) }; },
		function () { var k = K.pick([50, 100, 200]), x = K.pick([4, 6, 10]); return { q: "How much energy is stored in a spring of " + k + " N/m stretched by " + x + " cm?", a: 0.5 * k * x * x / 1e4, unit: "J", work: "E = ½ k x² = ½ × " + k + " × " + x / 100 + "² = " + sig(0.5 * k * x * x / 1e4) + " J. (Turn centimetres into metres first.)", show: sh({ arr: "one", k1: k, m: +(k * x / 100 / 9.81 * 1000).toPrecision(5) }) }; },
		function () { var k = K.pick([10, 20, 40]), m = K.pick([100, 200, 400]); return { q: "A " + m + " g mass hangs on a spring of " + k + " N/m and bounces. What is the period?", a: H.period(m / 1000, k), unit: "s", work: "T = 2π√(m/k) = 2π√(" + m / 1000 + "/" + k + ") = " + sig(H.period(m / 1000, k)) + " s.", show: function () { sh({ arr: "one", k1: k, m: m, c: 0 })(); kick(); } }; }]);

	if (st.linked) reads = []; table(); changed(); loop.start();
	window.MESHookeDebug = { S: S, step: function (t) { for (var i = 0; i < t / 0.02; i++) step(0.02); stage.draw(); }, get d() { return d; }, get A() { return A; }, get sets() { return sets; }, kick: kick, geo: geo, get view() { return view; }, rest: rest, energy: energy };
})();
