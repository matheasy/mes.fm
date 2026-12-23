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

/* MESGas: pV = nRT, speeds of the molecules, and a small box of hard discs whose wall hits are counted. SI units (Pa, m³, K, mol, kg/mol). */
(function (g) {
	"use strict";
	var R = 8.314462618, kB = 1.380649e-23, NA = 6.02214076e23, M = { R: R, kB: kB, NA: NA };
	/* key: [name, molar mass g/mol, γ] */
	M.GAS = { he: ["Helium", 4.0026, 5 / 3], ne: ["Neon", 20.18, 5 / 3], ar: ["Argon", 39.95, 5 / 3], n2: ["Nitrogen", 28.014, 1.4], o2: ["Oxygen", 31.998, 1.4], co2: ["Carbon dioxide", 44.01, 1.3] };
	M.p = function (n, T, V) { return n * R * T / V; }; M.V = function (n, T, p) { return n * R * T / p; }; M.T = function (n, p, V) { return p * V / (n * R); };
	M.adiT = function (T, V1, V2, ga) { return T * Math.pow(V1 / V2, ga - 1); };   // no heat in or out
	M.rms = function (T, m) { return Math.sqrt(3 * R * T / m); }; M.mean = function (T, m) { return Math.sqrt(8 * R * T / (Math.PI * m)); }; M.top = function (T, m) { return Math.sqrt(2 * R * T / m); };
	M.mb = function (v, T, m) { var a = m / (2 * R * T); return 4 * Math.PI * Math.pow(a / Math.PI, 1.5) * v * v * Math.exp(-a * v * v); };   // Maxwell-Boltzmann, per (m/s)
	M.ke = function (T) { return 1.5 * kB * T; };
	/* work done BY the gas from V1 to V2 */
	M.work = function (how, n, T, V1, V2, ga) { if (how === "p") return n * R * T * (V2 / V1 - 1); if (how === "ad") return n * R * T * (1 - Math.pow(V1 / V2, ga - 1)) / (ga - 1); return n * R * T * Math.log(V2 / V1); };
	/* discs: {x, y, u, v} in a W x H box, radius r, mass 1. step returns the momentum given to the walls. */
	M.fill = function (N, W, H, r, sp, rnd) { rnd = rnd || Math.random; var a = [], i; for (i = 0; i < N; i++) { var t = rnd() * 2 * Math.PI, s = sp * Math.sqrt(-Math.log(1 - rnd())); a.push({ x: r + rnd() * (W - 2 * r), y: r + rnd() * (H - 2 * r), u: s * Math.cos(t), v: s * Math.sin(t) }); } return a; };   // 2D thermal speeds with rms = sp
	M.msq = function (a) { var s = 0; a.forEach(function (p) { s += p.u * p.u + p.v * p.v; }); return a.length ? s / a.length : 0; };
	M.scale = function (a, sp) { var m = Math.sqrt(M.msq(a)); if (m > 0) a.forEach(function (p) { p.u *= sp / m; p.v *= sp / m; }); };
	M.step = function (a, W, H, r, dt) {
		var J = 0, i, j, p, q; for (i = 0; i < a.length; i++) { p = a[i]; p.x += p.u * dt; p.y += p.v * dt; if (p.x < r) { p.x = Math.min(2 * r - p.x, W - r); if (p.u < 0) { J -= 2 * p.u; p.u = -p.u; } } else if (p.x > W - r) { p.x = Math.max(r, 2 * (W - r) - p.x); if (p.u > 0) { J += 2 * p.u; p.u = -p.u; } } if (p.y < r) { p.y = 2 * r - p.y; if (p.v < 0) { J -= 2 * p.v; p.v = -p.v; } } else if (p.y > H - r) { p.y = 2 * (H - r) - p.y; if (p.v > 0) { J += 2 * p.v; p.v = -p.v; } } }
		a.sort(function (b, c) { return b.x - c.x; }); var d2 = 4 * r * r;
		for (i = 0; i < a.length; i++) { p = a[i]; for (j = i + 1; j < a.length && a[j].x - p.x < 2 * r; j++) { q = a[j]; var dx = q.x - p.x, dy = q.y - p.y, s = dx * dx + dy * dy; if (s >= d2 || s === 0) continue; var k = ((q.u - p.u) * dx + (q.v - p.v) * dy) / s; if (k >= 0) continue; p.u += k * dx; p.v += k * dy; q.u -= k * dx; q.v -= k * dy; } }
		return J;
	};
	/* how much more often discs that fill a share e of the box hit the walls than points would (Henderson's hard-disc formula) */
	M.crowd = function (e) { return (1 + e * e / 8) / ((1 - e) * (1 - e)); };
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESGas = M;
})(typeof window !== "undefined" ? window : this);

/* MES Ideal Gas Simulator (mes.fm/ideal-gas-simulator). Physics = MESGas (lib.js), page helpers = MESKit. State: V litres, T kelvin, n mol; p (kPa) always follows from pV = nRT (litre x kPa = joule). */
(function () {
	"use strict";
	var G = window.MESGas, K = window.MESKit, root = document.getElementById("ig"); if (!G || !root) return;
	var $ = K.$, sig = K.sig, DEF = { V: 5, T: 300, n: 0.2, gas: "n2", mode: "T", graph: "pV" }, st = K.store("mes-gas:v1", DEF, ["V", "T", "n", "gas", "mode"]), S = st.S, MODE = [["T", "Temperature"], ["p", "Pressure"], ["V", "Volume"], ["ad", "No heat in or out"]];
	var LM = { V: [0.2, 100], T: [1, 5000], n: [0.001, 20], p: [0.01, 1e6] }; for (var z in S) if (LM[z]) S[z] = K.clamp(S[z], LM[z][0], LM[z][1]); if (!G.GAS[S.gas]) S.gas = "n2"; if (!MODE.some(function (q) { return q[0] === S.mode; })) S.mode = "T";
	function P(s) { s = s || S; return s.n * G.R * s.T / s.V; } function ga() { return G.GAS[S.gas][2]; } function M() { return G.GAS[S.gas][1] / 1000; }
	var a = [], run = true, drag = null, view = null, geo = {}, ratio = 1, J = 0, Jt = 0, one = false, trail = [], me = null, start, path, note = "";

	/* ---------- one change, with what must stay the same ---------- */
	function put(k, v) {
		var o = { V: S.V, T: S.T, n: S.n }, p0 = P(), m = S.mode; note = ""; if (k === "V") { if (m === "V") { note = "The volume is locked. Choose something else to stay the same, then move the piston."; return false; } o.V = v; if (m === "p") o.T = S.T * v / S.V; else if (m === "ad") o.T = G.adiT(S.T, S.V, v, ga()); }
		else if (k === "T") { o.T = v; if (m === "p") o.V = S.V * v / S.T; else if (m === "ad") o.V = S.V * Math.pow(S.T / v, 1 / (ga() - 1)); }
		else if (k === "n") { o.n = v; if (m === "p") o.V = S.V * v / S.n; } else if (k === "p") { if (m === "V") o.T = S.T * v / p0; else if (m === "ad") { o.V = S.V * Math.pow(p0 / v, 1 / ga()); o.T = G.adiT(S.T, S.V, o.V, ga()); } else o.V = S.V * p0 / v; }
		if (o.V < LM.V[0] || o.V > LM.V[1] || o.T < LM.T[0] || o.T > LM.T[1]) { note = "That would go past what this cylinder can take."; return false; }
		if (m === "T" && k === "T") note = "You changed the temperature yourself, so this is a new temperature to keep."; if (o.n !== S.n) { S.n = o.n; S.V = o.V; S.T = o.T; begin(); } else { S.V = o.V; S.T = o.T; var l = path[path.length - 1], q = Math.abs(Math.log(S.V / l[0])) + Math.abs(Math.log(S.T / l[1])), j, c = Math.min(60, Math.ceil(q / 0.03));
			/* a power of V and T in equal steps is the exact path for all four kinds of change */
			if (q > 0.004) for (j = 1; j <= c; j++) path.push([l[0] * Math.pow(S.V / l[0], j / c), l[1] * Math.pow(S.T / l[1], j / c)]); while (path.length > 900) path.splice(1, 1); } return true;
	}
	function begin() { start = { V: S.V, T: S.T, n: S.n }; path = [[S.V, S.T]]; }

	/* ---------- picture ---------- */
	var cv = $("ig-c"), wrap = $("ig-wrap");
	function box(w, h) { var wide = w >= 600 || h < 390, top = wide ? 58 : 178, L = 62, R = w - (wide ? 188 : 46), b = h - 40; if (!view || !drag) view = { Vm: Math.max(10, S.V * 1.3), Tm: Math.max(600, S.T * 1.3) }; return { wide: wide, top: top, L: L, R: R, b: b, x: L + (R - L) * S.V / view.Vm }; }
	function dims() { var b = geo.b; return b ? [(b.x - b.L) / (b.b - b.top), 1] : [1, 1]; } function spd() { return K.clamp(0.42 * Math.sqrt(S.T / 300 * 28 / G.GAS[S.gas][1]), 0.02, 2.4); } function count() { return Math.round(K.clamp(400 * S.n, 4, 420)); }
	/* never let the dots fill more than a tenth of the box */
	function rad() { var d = dims(); return geo.b ? Math.min(Math.min(0.02, 3.6 / (geo.b.b - geo.b.top)) * (S.gas === "he" ? 0.8 : S.gas === "co2" ? 1.25 : 1), Math.sqrt(0.1 * d[0] * d[1] / (Math.PI * count()))) : 0.012; }
	function people() { var N = count(), d = dims(), i; if (a.length > N) a.length = N; while (a.length < N) a = a.concat(G.fill(N - a.length, d[0], d[1], rad(), spd())); a.forEach(function (p) { p.x = Math.min(p.x, d[0] - rad()); }); G.scale(a, spd()); if (!me || a.indexOf(me) < 0) { me = a[0]; trail = []; } }
	function draw(c, w, h, Q) {
		geo.b = box(w, h); var b = geo.b, H = b.b - b.top, i, p, s = H; c.fillStyle = Q.bg; c.fillRect(0, 0, w, h); people();
		/* cylinder */
		c.fillStyle = Q.dark ? "#172030" : "#e9f1fb"; c.fillRect(b.L, b.top, b.x - b.L, H); K.line(c, b.L, b.top - 3, b.R + 12, b.top - 3, Q.ink, 5); K.line(c, b.L, b.b + 3, b.R + 12, b.b + 3, Q.ink, 5); K.line(c, b.L - 3, b.top - 5, b.L - 3, b.b + 5, Q.ink, 5); K.ticks(0, view.Vm, 6).forEach(function (v) { var X = b.L + (b.R - b.L) * v / view.Vm; if (X > b.R) return; K.line(c, X, b.b + 6, X, b.b + 12, Q.axis, 1.5); K.text(c, sig(v) + (v ? "" : " L"), X, b.b + 22, 11.5, Q.mut, "center"); });
		if (one && trail.length > 1) { c.beginPath(); trail.forEach(function (t, k) { var X = b.L + Math.min(t[0] * s, b.x - b.L), Y = b.top + t[1] * s; if (k) c.lineTo(X, Y); else c.moveTo(X, Y); }); c.strokeStyle = Q.green; c.lineWidth = 1.6; c.stroke(); }
		var r = Math.max(2.2, rad() * s), vv = spd(); for (i = 0; i < a.length; i++) { p = a[i]; var f = K.clamp(Math.hypot(p.u, p.v) / vv, 0, 2) / 2, hot = K.clamp((S.T - 100) / 700, 0, 1); c.beginPath(); c.arc(b.L + p.x * s, b.top + p.y * s, one && p === me ? r + 3 : r, 0, 7); c.fillStyle = one && p === me ? Q.green : "hsl(" + Math.round(215 - 215 * K.clamp(0.25 * f + 0.85 * hot, 0, 1)) + "," + (Q.dark ? "90%,68%" : "75%,45%") + ")"; c.fill(); }
		/* piston */
		var g = c.createLinearGradient(b.x, 0, b.x + 20, 0); g.addColorStop(0, "#6b7889"); g.addColorStop(0.5, "#c9d2dd"); g.addColorStop(1, "#6b7889"); c.fillStyle = g; c.fillRect(b.x, b.top - 1, 20, H + 2); c.fillStyle = "#8f9bab"; c.fillRect(b.x + 20, b.top + H / 2 - 6, Math.max(14, b.R + 24 - b.x - 20), 12); if (S.mode === "V") { K.dot(c, b.x + 10, b.top + H / 2, 9, Q.red); K.text(c, "🔒", b.x + 10, b.top + H / 2, 11, "#fff", "center"); } else K.handle(c, b.x + 10, b.top + H / 2, Q.blue, Q, drag === "V");
		K.tag(c, sig(S.V) + " L", b.x + 10, b.top + H / 2 + 30, Q.blue, Q, "center", 13);
		/* thermometer */
		var tx = 24, t0 = b.b - 16, t1 = b.top + 6, TY = function (T) { return t0 - 12 - (t0 - 12 - t1) * T / view.Tm; }; c.lineCap = "round"; K.line(c, tx, t0, tx, t1, Q.dark ? "#39424f" : "#d5dde7", 13); K.line(c, tx, t0, tx, Math.max(t1, TY(S.T)), Q.red, 7); c.lineCap = "butt"; K.dot(c, tx, t0 + 2, 11, Q.red); K.ticks(0, view.Tm, 6).forEach(function (v) { if (v) K.line(c, tx + 8, TY(v), tx + 13, TY(v), Q.axis, 1.4); }); K.handle(c, tx, TY(S.T), Q.red, Q, drag === "T"); K.tag(c, sig(S.T) + " K", tx - 18, TY(S.T) - 21, Q.red, Q, "left", 12.5);
		/* gauge */
		var cx = b.wide ? w - 78 : w - 74, cy = b.wide ? Math.max(b.top + 56, Math.min(b.top + 70, h - 90)) : 96, cr = b.wide ? 56 : 44, pv = P(), pm = K.niceStep(Math.max(200, pv * 1.25), 1), an = function (v) { return Math.PI * (0.75 + 1.5 * K.clamp(v / pm, 0, 1.02)); }; if (pm < pv * 1.1) pm *= 2; c.beginPath(); c.arc(cx, cy, cr, 0, 7); c.fillStyle = Q.dark ? "#0b1018" : "#fff"; c.fill(); c.strokeStyle = Q.ink; c.lineWidth = 3; c.stroke(); c.beginPath(); c.arc(cx, cy, cr - 8, Math.PI * 0.75, an(pv)); c.strokeStyle = Q.purple; c.lineWidth = 5; c.stroke(); for (i = 0; i <= 10; i++) { var q = an(pm * i / 10); K.line(c, cx + (cr - 4) * Math.cos(q), cy + (cr - 4) * Math.sin(q), cx + (cr - (i % 5 ? 9 : 14)) * Math.cos(q), cy + (cr - (i % 5 ? 9 : 14)) * Math.sin(q), Q.mut, 1.5); }
		q = an(pv * ratio); K.line(c, cx, cy, cx + (cr - 13) * Math.cos(q), cy + (cr - 13) * Math.sin(q), Q.red, 3); K.dot(c, cx, cy, 4, Q.red); K.text(c, sig(pm), cx + cr * 0.55, cy + cr * 0.86 + 8, 10.5, Q.mut, "center"); K.text(c, "0", cx - cr * 0.6, cy + cr * 0.86 + 8, 10.5, Q.mut, "center"); K.tag(c, sig(pv) + " kPa", cx, cy + cr + 21, Q.purple, Q, "center", 14); if (b.wide && b.top + H / 2 > cy + cr + 60 && h > 420) K.text(c, "pressure", cx, cy + cr + 42, 12, Q.mut, "center");
		geo.V = { x: b.x + 10, y: b.top + H / 2 }; geo.T = { x: tx, y: TY(S.T), t0: t0, t1: t1 };
	}
	var stage = K.stage(cv, { aspect: 2.1, aspectS: 0.85, min: 330, draw: draw });
	K.pointer(cv, {
		hit: function (p) { if (!geo.V) return null; var b = geo.b, r = p.touch ? 24 : 12; if (p.x > b.x - r * 0.8 && p.x < b.x + 20 + r && p.y > b.top - 6 && p.y < b.b + 6) return { k: "V", cursor: "ew-resize", d: p.x - b.x }; return p.x < 46 && p.y > geo.T.t1 - 24 && p.y < geo.T.t0 + 16 ? { k: "T", cursor: "ns-resize" } : null; },
		down: function (h, p) { drag = h.k; if (h.k === "V" && S.mode === "V") { put("V", S.V); changed(); } else if (h.k === "T") mv(h, p); stage.ask(); }, move: mv, up: function () { drag = null; changed(); } });
	function mv(h, p) { var b = geo.b, s; if (h.k === "V") { s = K.niceStep(view.Vm, 200); put("V", Math.max(LM.V[0], +(Math.round((p.x - h.d - b.L) / (b.R - b.L) * view.Vm / s) * s).toPrecision(8))); } else { s = K.niceStep(view.Tm, 200); put("T", Math.max(1, +(Math.round((geo.T.t0 - 12 - p.y) / (geo.T.t0 - 12 - geo.T.t1) * view.Tm / s) * s).toPrecision(8))); } changed(); }
	cv.addEventListener("keydown", function (e) { if (e.ctrlKey || e.metaKey || e.altKey) return; var f = e.shiftKey ? 1.1 : 1.02; if (e.key === "ArrowRight") put("V", S.V * f); else if (e.key === "ArrowLeft") put("V", S.V / f); else if (e.key === "ArrowUp") put("T", S.T * f); else if (e.key === "ArrowDown") put("T", S.T / f); else if (e.key === " ") { $("ig-play").click(); e.preventDefault(); return; } else return; e.preventDefault(); changed(); });

	/* the discs: wall hits are counted for the needle, 1 = exactly what pV = nRT says for this flat gas */
	function tick(dt) { if (!run) { loop.stop(); return; } var d = dims(), r = rad(), k = Math.max(1, Math.min(16, Math.ceil(spd() * 2.5 * dt / (0.4 * r)))), i; for (i = 0; i < k; i++) J += G.step(a, d[0], d[1], r, dt / k); Jt += dt; if (Jt > 0.12 && a.length) { var W = d[0] - 2 * r, H = d[1] - 2 * r, q = J / Jt / (2 * (W + H)) / (a.length * G.msq(a) / 2 / (W * H)) / G.crowd(a.length * Math.PI * r * r / (W * H)); ratio += (K.clamp(q, 0.4, 1.6) - ratio) * 0.12; J = Jt = 0; } if (one && me) { trail.push([me.x, me.y]); if (trail.length > 420) trail.shift(); } stage.draw(); }
	var loop = K.loop(tick); $("ig-play").addEventListener("click", function () { run = !run; this.textContent = run ? "❚❚" : "▶"; this.setAttribute("aria-label", run ? "Pause" : "Play"); if (run) loop.start(); }); $("ig-trail").addEventListener("click", function () { one = !one; trail = []; this.setAttribute("aria-pressed", one); stage.ask(); });

	/* ---------- numbers ---------- */
	function cel(T) { return sig(T - 273.15) + " °C"; } function kpa(p) { return p >= 1000 ? sig(p / 1000) + " MPa" : sig(p) + " kPa"; }
	var SAY = { T: "Same temperature (Boyle's law): push slowly, so that heat can leave. Half the space, twice the pressure.", p: "Same pressure (Charles's law): the piston is free to move. Heat the gas and it needs more room.", V: "Same volume (pressure law): the piston is locked. Heat the gas and the pressure climbs.", ad: "No heat in or out: push fast. The work you do goes into the gas, so squeezing makes it hot." };
	function changed() {
		var p = P(), v = G.rms(S.T, M()); Fs.paint(); mS.paint(); gS.paint(); $("ig-cards").innerHTML = K.card("Pressure p", kpa(p), sig(p / 101.325) + " atmospheres", "purple") + K.card("Volume V", sig(S.V) + " L", sig(S.V / 1000) + " m³", "blue") + K.card("Temperature T", sig(S.T) + " K", cel(S.T), "red") + K.card("Molecules", sig(S.n * G.NA), sig(S.n) + " mol = " + sig(S.n * M() * 1000) + " g", "orange") + K.card("Typical speed", sig(v) + " m/s", "root mean square", "teal"); $("ig-say").textContent = note || SAY[S.mode]; work(p, v); ba(p); graph(); stage.ask(); st.save();
	}
	function work(p, v) { var s = K.step, V = S.V / 1000; $("ig-work").innerHTML = "<h3>Step by step</h3>" + s("Change the units", sig(S.V) + " L ÷ 1000, " + "T in kelvin", sig(V) + " m³") + s("Equation", "pV = nRT, so p = " + K.fr("nRT", "V")) + s("Put the numbers in", K.fr(sig(S.n) + " × 8.314 × " + sig(S.T), sig(V)), sig(p * 1000) + " Pa") + s("Mass of the gas", "n × M = " + sig(S.n) + " × " + sig(M() * 1000, 4) + " g/mol", sig(S.n * M() * 1000) + " g") + s("Density", K.fr("mass", "V"), sig(S.n * M() / V) + " kg/m³") + s("Energy of one molecule", K.fr("3", "2") + " kT = 1.5 × 1.381 × 10⁻²³ × " + sig(S.T), sig(G.ke(S.T)) + " J") + s("Typical speed", "√(3RT ÷ M) = " + K.rt("3 × 8.314 × " + sig(S.T) + " ÷ " + sig(M(), 4)), sig(v) + " m/s"); }
	function ba(p) {
		var q = P(start), w = 0, i, k = S.n * G.R; for (i = 1; i < path.length + 1; i++) { var A = path[i - 1], B = path[i] || [S.V, S.T], pa = k * A[1] / A[0], pb = k * B[1] / B[0]; w += Math.abs(B[0] / A[0] - 1) < 1e-9 ? 0 : (pa + pb) / 2 * (B[0] - A[0]); } var simple = Math.abs(S.T / start.T - 1) < 1e-9 ? "T" : Math.abs(p / q - 1) < 1e-9 ? "p" : ""; if (simple && path.every(function (z) { return simple === "T" ? Math.abs(z[1] / S.T - 1) < 1e-9 : Math.abs(k * z[1] / z[0] / p - 1) < 1e-9; })) w = G.work(simple, S.n, start.T, start.V, S.V);
		function r(n, x, y) { return "<tr><td>" + n + "</td><td>" + x + "</td><td>" + y + "</td></tr>"; } $("ig-ba").innerHTML = "<h3>Before and after</h3><table class='ph-table'><thead><tr><th></th><th>Start</th><th>Now</th></tr></thead><tbody>" + r("p", kpa(q), kpa(p)) + r("V", sig(start.V) + " L", sig(S.V) + " L") + r("T", sig(start.T) + " K", sig(S.T) + " K") + r(K.fr("pV", "T"), sig(q * start.V / start.T), sig(p * S.V / S.T)) + "</tbody></table>" + K.step("Work", w > 1e-9 ? "the gas pushed the piston out" : w < -1e-9 ? "you pushed the piston in" : "the piston has not moved overall", sig(Math.abs(w)) + " J") + "<p class='tu-note'>pV ÷ T stays the same for the same gas. The work is the area under the path on the first graph. Press “Start from here” to set a new start.</p>";
	}
	var GG = null; function graph() {
		var Q = K.pal(), p = P(), o, i, c = []; if (S.graph === "pV") {
			var Vm = Math.max(10, S.V * 1.3, start.V * 1.3), pm = Math.max(p, P(start)) * 1.7; function iso(T) { var l = []; for (i = 2; i <= 200; i++) { var V = Vm * i / 200, q = S.n * G.R * T / V; if (q < pm * 1.2) l.push([V, q]); } return l; }
			o = { xl: "volume (L)", yl: "pressure (kPa)", x0: 0, x1: Vm, y0: 0, y1: pm, series: [{ pts: iso(S.T * 0.5), col: Q.grid, w: 1.6 }, { pts: iso(S.T * 2), col: Q.grid, w: 1.6 }, { pts: iso(S.T), col: Q.mut, dash: [6, 5], w: 1.8, name: "all points at " + sig(S.T) + " K" }], marks: [{ x: S.V, y: p, col: Q.red, t: "now" }] }; if (path.length > 1) { c = path.concat([[S.V, S.T]]).map(function (z) { return [z[0], S.n * G.R * z[1] / z[0]]; }); o.series.push({ pts: c, col: Q.blue, w: 3, fill: true }); o.marks.unshift({ x: start.V, y: P(start), col: Q.green, r: 5 }); } $("ig-gn").textContent = "The blue line is the way you went from the green start. Each dashed or pale curve is one temperature. " + (S.mode === "V" ? "" : "Drag on the graph to move the piston."); }
		else if (S.graph === "pT" || S.graph === "VT") { var pt = S.graph === "pT", tm = Math.max(300, (S.T - 273.15) * 1.4), y = pt ? p : S.V, f = function (C) { return y * (C + 273.15) / S.T; }; o = { xl: "temperature (°C)", yl: pt ? "pressure (kPa), volume locked" : "volume (L), pressure kept", x0: -300, x1: tm, y0: 0, series: [{ pts: [[-273.15, 0], [Math.min(-100, S.T - 273.15), f(Math.min(-100, S.T - 273.15))]], col: Q.blue, dash: [6, 5] }, { pts: [[Math.min(-100, S.T - 273.15), f(Math.min(-100, S.T - 273.15))], [tm, f(tm)]], col: Q.blue }], marks: [{ x: -273.15, y: 0, col: Q.purple, t: "absolute zero" }, { x: S.T - 273.15, y: y, col: Q.red, t: "now" }] }; $("ig-gn").textContent = "A straight line. Follow it back and it reaches zero at −273 °C, whatever the gas. That is absolute zero. A real gas turns to liquid before it gets there."; }
		else { var vm = G.top(Math.max(S.T, 300), M()) * 3, mb = function (T) { var l = []; for (i = 0; i <= 200; i++) l.push([vm * i / 200, 1000 * G.mb(vm * i / 200, T, M())]); return l; }; o = { xl: "speed (m/s)", yl: "share of molecules", x0: 0, x1: vm, y0: 0, series: [{ pts: mb(S.T), col: Q.red, fill: true, w: 3, name: "at " + sig(S.T) + " K" }], cursor: G.rms(S.T, M()) }; if (Math.abs(S.T - 300) > 5) o.series.unshift({ pts: mb(300), col: Q.mut, dash: [6, 5], name: "at 300 K" }); $("ig-gn").textContent = G.GAS[S.gas][0] + ", Maxwell-Boltzmann curve (height = how many per thousand have a speed within 1 m/s). Dashed line: root mean square speed " + sig(G.rms(S.T, M())) + " m/s. Mean " + sig(G.mean(S.T, M())) + ", most likely " + sig(G.top(S.T, M())) + " m/s."; }
		o.aspect = 1.6; o.min = 240; o.max = 340; GG = K.chart($("ig-g"), o);
	}
	function gm(h, p) { if (put("V", +K.clamp(GG.ix(p.x), LM.V[0], LM.V[1]).toPrecision(3))) changed(); } K.pointer($("ig-g"), { hit: function (p) { return GG && S.graph === "pV" && S.mode !== "V" && p.x > GG.L + 4 && p.y < GG.B ? { cursor: "ew-resize" } : null; }, down: function () {}, move: gm, up: function (h, p, tap) { if (tap) gm(h, p); } }); window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	var Fs = K.fields($("ig-f"), [{ k: "V", label: "Volume", unit: "L", min: 0.5, max: 20, step: 0.1, hardMin: 0.2, hardMax: 100 }, { k: "T", label: "Temperature", unit: "K", min: 50, max: 1200, step: 5, hardMin: 1, hardMax: 5000 }, { k: "p", label: "Pressure", unit: "kPa", min: 10, max: 2000, log: true, hardMin: 0.01, hardMax: 1e6 }, { k: "n", label: "Amount of gas", unit: "mol", min: 0.01, max: 2, log: true, hardMin: 0.001, hardMax: 20 }], function (k) { return k === "p" ? P() : S[k]; }, function (k, v) { put(k, v); changed(); });
	var mS = K.choice($("ig-mode"), MODE, function () { return S.mode; }, function (m) { S.mode = m; note = ""; changed(); }), gS = K.choice($("ig-gas"), Object.keys(G.GAS).map(function (k) { return [k, G.GAS[k][0]]; }), function () { return S.gas; }, function (g) { S.gas = g; changed(); });
	var EX = [["b", "Boyle's law", { V: 8, T: 300, n: 0.2, gas: "n2", mode: "T", graph: "pV" }, "Now push the piston in"], ["c", "Charles's law", { V: 4, T: 250, n: 0.16, gas: "n2", mode: "p", graph: "VT" }, "Now drag the thermometer up"], ["g", "Pressure law", { V: 5, T: 280, n: 0.2, gas: "n2", mode: "V", graph: "pT" }, "Now drag the thermometer up"], ["d", "Bicycle pump", { V: 9, T: 293, n: 0.374, gas: "n2", mode: "ad", graph: "pV" }, "Push the piston in and watch the temperature"], ["m", "One mole", { V: 22.414, T: 273.15, n: 1, gas: "n2", mode: "p", graph: "pV" }, "One mole at 0 °C fills 22.4 litres"], ["he", "Fast helium", { V: 5, T: 300, n: 0.2, gas: "he", mode: "T", graph: "sp" }, "Compare it with carbon dioxide"]];
	K.choice($("ig-ex"), EX, function () { return ""; }, function (x) { var e = EX.filter(function (q) { return q[0] === x; })[0]; for (var k in e[2]) S[k] = e[2][k]; note = ""; a = []; begin(); gs.paint(); changed(); K.toast(e[3]); });
	var gs = K.choice($("ig-gsel"), [["pV", "Pressure and volume"], ["pT", "Pressure and temperature"], ["VT", "Volume and temperature"], ["sp", "Speeds"]], function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	$("ig-mark").addEventListener("click", function () { begin(); changed(); K.toast("This is the new start"); }); $("ig-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this gas"); }); $("ig-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; note = ""; a = []; begin(); gs.paint(); changed(); }); K.fullBtn($("ig-full"), wrap);

	function sh(m, o, n) { return function () { S.mode = m; for (var k in o) S[k] = o[k]; begin(); for (k in n) put(k, n[k]); changed(); }; }
	K.quiz($("ig-quiz"), [
		function () { var p = K.pick([100, 120, 150]), V = K.pick([6, 8, 10]), W = V / K.pick([2, 4]); return { q: "A gas at " + p + " kPa fills " + V + " L. It is squeezed slowly to " + W + " L at the same temperature. What is the pressure now?", a: p * V / W, unit: "kPa", work: "p₁V₁ = p₂V₂, so p₂ = " + p + " × " + V + " ÷ " + W + " = " + sig(p * V / W) + " kPa.", show: sh("T", { V: V, T: 300, n: p * V / (G.R * 300) }, { V: W }) }; },
		function () { var p = K.pick([100, 200]), t = K.pick([17, 27]), u = K.pick([77, 127, 227]), q = p * (u + 273) / (t + 273); return { q: "A sealed can holds gas at " + p + " kPa and " + t + " °C. It is heated to " + u + " °C. What is the pressure?", a: q, unit: "kPa", hint: "Did you change to kelvin?", work: t + " °C = " + (t + 273) + " K and " + u + " °C = " + (u + 273) + " K. p₂ = " + p + " × " + (u + 273) + "/" + (t + 273) + " = " + sig(q) + " kPa.", show: sh("V", { V: 4, T: t + 273, n: p * 4 / (G.R * (t + 273)) }, { T: u + 273 }) }; },
		function () { var n = K.pick([0.5, 1, 2]), V = K.pick([10, 20, 25]), p = n * G.R * 300 / V; return { q: n + " mol of gas is in a " + V + " L box at 300 K. What is the pressure, in kPa?", a: p, unit: "kPa", work: "p = nRT/V = " + n + " × 8.314 × 300 ÷ " + V / 1000 + " = " + sig(p * 1000) + " Pa = " + sig(p) + " kPa.", show: sh("T", { V: V, T: 300, n: n }, {}) }; },
		function () { var k = K.pick(["he", "n2", "co2"]), T = K.pick([300, 400, 600]), v = G.rms(T, G.GAS[k][1] / 1000); return { q: "What is the root mean square speed of " + G.GAS[k][0].toLowerCase() + " molecules at " + T + " K? One mole has a mass of " + sig(G.GAS[k][1]) + " g.", a: v, unit: "m/s", hint: "Use kilograms for the molar mass.", work: "√(3RT/M) = √(3 × 8.314 × " + T + " ÷ " + sig(G.GAS[k][1] / 1000) + ") = " + sig(v) + " m/s.", show: sh("T", { gas: k, T: T, V: 5, n: 0.2 }, {}) }; }]);
	begin(); changed(); stage.draw(); if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) $("ig-play").click(); else loop.start();
	window.MESGasDebug = { S: S, geo: function () { return geo; }, P: P, put: function (k, v) { var r = put(k, v); changed(); return r; }, step: function (t) { for (var i = 0; i < t / 0.016; i++) tick(0.016); return ratio; }, get a() { return a; } };
})();
