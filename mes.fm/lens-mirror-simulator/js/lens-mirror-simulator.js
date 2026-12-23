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

/* MESLens: thin lenses and curved mirrors (real-is-positive: 1/f = 1/u + 1/v), principal rays, and exact ray tracing through real spherical surfaces (aberration).
 * Any length unit. Light comes from the left, the lens / mirror pole is at x = 0. Pure; tests tool_apps_src/lens-mirror-tests.js */
(function (root) {
	"use strict";
	var KINDS = { conv: { lens: true, s: 1, n: "Converging lens" }, div: { lens: true, s: -1, n: "Diverging lens" }, concave: { lens: false, s: 1, n: "Concave mirror" }, convex: { lens: false, s: -1, n: "Convex mirror" }, plane: { lens: false, s: 0, n: "Plane mirror" } };
	/* signed focal length: + converging lens / concave mirror, - diverging lens / convex mirror, Infinity for a flat mirror */
	function focal(kind, f) { var k = KINDS[kind]; return k.s ? k.s * Math.abs(f) : Infinity; }
	/* image of an object at distance u, height h. v > 0 real, v < 0 virtual; x = where it is on the axis; hi = signed height; m = signed magnification */
	function image(kind, f, u, h) {
		var F = focal(kind, f), k = KINDS[kind], p = 1 / u - (isFinite(F) ? 1 / F : 0), v = Math.abs(p) < 1e-9 / Math.max(1e-9, u) ? Infinity : -1 / p; v = isFinite(F) ? (Math.abs(u - F) < 1e-9 * Math.abs(F) ? Infinity : u * F / (u - F)) : -u;
		var m = -v / u; return { F: F, v: v, m: m, hi: isFinite(v) ? m * h : Infinity * -1, x: k.lens ? v : -v, real: v > 0 && isFinite(v), upright: m > 0, inf: !isFinite(v) };
	}
	/* the three (or four) rays you draw by hand: each = {name, y: height where it meets the lens plane, s: slope dy/ds after it, s = distance travelled away from the lens} */
	function principal(kind, f, u, h) {
		var im = image(kind, f, u, h), F = im.F, k = KINDS[kind], out = []; if (!isFinite(F)) return [{ n: "straight", y: h, s: 0 }, { n: "pole", y: 0, s: -h / u }, { n: "mid", y: h / 2, s: -h / 2 / u }];
		out.push({ n: "parallel", y: h, s: -h / F }); out.push({ n: k.lens ? "centre" : "pole", y: 0, s: -h / u }); if (Math.abs(u - F) > 1e-6 * Math.abs(F)) { var y3 = -h * F / (u - F); out.push({ n: "focus", y: y3, s: 0 }); }
		return out;
	}
	/* radius of a symmetric glass lens with this focal length (thick-lens formula), half aperture a, refractive index n -> {R, t, d}: radius, centre thickness, and the distance of the principal planes from the middle */
	function lensShape(F, a, n) {
		var t = F > 0 ? 0.02 * a : 0.08 * a, R = 2 * (n - 1) * Math.abs(F); for (var i = 0; i < 60; i++) { if (F > 0) { var sR = Math.max(R, a * 1.0001); t = 2 * (sR - Math.sqrt(sR * sR - a * a)) + 0.02 * a; } var s = F > 0 ? 1 : -1, P = 1 / Math.abs(F), A = P, B = -2 * (n - 1), C = s * (n - 1) * (n - 1) * t / n; R = (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A); }
		var bfd = F * (1 - (n - 1) * t / (n * R * (F > 0 ? 1 : -1))); return { R: R, t: t, d: t / 2 - (F - bfd), ok: R > a * 1.0001 };
	}
	/* ray (x, y, dx, dy) on to the circle with centre cx on the axis, radius R; near = pick the crossing nearest x = xv */
	function meet(r, cx, R, xv) { var ox = r.x - cx, b = ox * r.dx + r.y * r.dy, c = ox * ox + r.y * r.y - R * R, D = b * b - c; if (D < 0) return null; var q = Math.sqrt(D), t1 = -b - q, t2 = -b + q, x1 = r.x + t1 * r.dx, x2 = r.x + t2 * r.dx, t = Math.abs(x1 - xv) < Math.abs(x2 - xv) ? t1 : t2; return { x: r.x + t * r.dx, y: r.y + t * r.dy, t: t }; }
	function refract(d, nrm, n1, n2) { var c = d[0] * nrm[0] + d[1] * nrm[1]; if (c > 0) { nrm = [-nrm[0], -nrm[1]]; c = -c; } c = -c; var q = n1 / n2, k = 1 - q * q * (1 - c * c); if (k < 0) return null; var z = q * c - Math.sqrt(k); return [q * d[0] + z * nrm[0], q * d[1] + z * nrm[1]]; }
	/* exact path of a ray from (x0, y0) aimed at height y on the lens / mirror plane. -> list of points ending with the outgoing direction {pts: [[x,y]..], dir: [dx,dy]} or null when it misses */
	function trace(kind, f, a, n, x0, y0, y) {
		var K = KINDS[kind], F = focal(kind, f), L = Math.hypot(-x0, y - y0), r = { x: x0, y: y0, dx: -x0 / L, dy: (y - y0) / L }, p;
		if (!K.lens) { if (!isFinite(F)) return { pts: [[x0, y0], [0, y]], dir: [-r.dx, r.dy] }; var R = 2 * Math.abs(F), cx = F > 0 ? -R : R; p = meet(r, cx, R, 0); if (!p || Math.abs(p.y) > a) return null; var N = [(p.x - cx) / R, p.y / R], c = r.dx * N[0] + r.dy * N[1]; return { pts: [[x0, y0], [p.x, p.y]], dir: [r.dx - 2 * c * N[0], r.dy - 2 * c * N[1]] }; }
		var s = lensShape(F, a, n), sg = F > 0 ? 1 : -1, c1 = -s.t / 2 + sg * s.R, c2 = s.t / 2 - sg * s.R; p = meet(r, c1, s.R, -s.t / 2); if (!p || Math.abs(p.y) > a * 1.001) return null; var d = refract([r.dx, r.dy], [(p.x - c1) / s.R, p.y / s.R], 1, n); if (!d) return null;
		var q = meet({ x: p.x, y: p.y, dx: d[0], dy: d[1] }, c2, s.R, s.t / 2); if (!q || Math.abs(q.y) > a * 1.1) return null; var e = refract(d, [(q.x - c2) / s.R, q.y / s.R], n, 1); if (!e) return null; return { pts: [[x0, y0], [p.x, p.y], [q.x, q.y]], dir: e };
	}
	/* where an outgoing ray crosses the axis */
	function crossing(t) { var p = t.pts[t.pts.length - 1]; return Math.abs(t.dir[1]) < 1e-15 ? Infinity : p[0] - p[1] * t.dir[0] / t.dir[1]; }
	/* in words */
	function describe(kind, f, u, h) {
		var i = image(kind, f, u, h); if (i.inf) return { size: "–", way: "–", type: "none", text: "The object is exactly at the focal point. The rays leave parallel to each other and never meet: there is no image (it is \"at infinity\")." }; var a = Math.abs(i.m), size = Math.abs(a - 1) < 0.005 ? "same size" : a > 1 ? "magnified" : "diminished"; return { size: size, way: i.upright ? "upright" : "inverted", type: i.real ? "real" : "virtual" };
	}
	var L = { KINDS: KINDS, focal: focal, image: image, principal: principal, lensShape: lensShape, trace: trace, crossing: crossing, describe: describe };
	if (typeof module !== "undefined" && module.exports) module.exports = L; root.MESLens = L;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Lens & Mirror Simulator (mes.fm/lens-mirror-simulator). Optics = MESLens (lib.js), page helpers = MESKit. All lengths in centimetres. */
(function () {
	"use strict";
	var O = window.MESLens, K = window.MESKit, root = document.getElementById("ln"); if (!O || !root) return;
	var $ = K.$, sig = K.sig, DEF = { kind: "conv", f: 10, u: 25, h: 4, a: 5, n: 1.52, real: false, scr: false, s: 20, graph: "v", cart: false };
	var st = K.store("mes-lens:v1", DEF, ["kind", "f", "u", "h", "a", "n", "real", "scr", "s"]), S = st.S; if (!O.KINDS[S.kind]) S.kind = "conv";
	var LM = { f: [0.5, 10000], u: [0.1, 100000], h: [0.05, 1000], a: [0.1, 1000], n: [1.1, 4], s: [0.2, 100000] }; for (var q in LM) S[q] = K.clamp(S[q], LM[q][0], LM[q][1]);
	var im, view = null, geo = {}, drag = null;
	function kd() { return O.KINDS[S.kind]; } function F() { return O.focal(S.kind, S.f); } function flat() { return S.kind === "plane"; }
	function amax() { return flat() ? 1000 : Math.min(kd().lens ? S.f * 0.95 : S.f * 1.7, 1000); } function ap() { return Math.min(S.a, amax()); }
	function solve() { im = O.image(S.kind, S.f, S.u, S.h); }

	/* ---------- picture ---------- */
	var cv = $("ln-c"), wrap = $("ln-wrap");
	function fit(w, h) {
		var k = kd(), f = flat() ? S.u * 0.6 : S.f, v = im.inf ? Infinity : Math.abs(im.v), base = Math.max(S.u, 2.15 * f), cap = 3.2 * base, l = Math.max(S.u, 1.25 * f), r = k.lens ? 1.6 * f : F() < 0 ? 1.12 * f : 0.5 * f;
		if (!im.inf) { var x = im.x, d = Math.min(v, cap); if (x < 0) l = Math.max(l, d); else r = Math.max(r, d); } else if (k.lens) r = 2.4 * f; if (S.scr) { if (k.lens) r = Math.max(r, Math.min(S.s, cap)); else l = Math.max(l, Math.min(S.s, cap)); } if (k.lens) r = Math.max(r, 2.1 * f * (w > 560 ? 1 : 0.7));
		l *= 1.1; r *= 1.12; var sx = (w - 34) / (l + r), hi = im.inf ? 0 : Math.abs(im.hi), y3 = 0; O.principal(S.kind, S.f, S.u, S.h).forEach(function (p) { y3 = Math.max(y3, Math.abs(p.y)); });
		var half = Math.max(S.h, Math.min(hi, S.h * 4.5), S.real || S.scr ? ap() * 1.08 : 0, Math.min(y3, S.h * 4.5) * 1.05), sy = (h / 2 - 62) / half; return { sx: sx, sy: sy, x0: 17 + l * sx, y0: h / 2 + 8, w: w, h: h };
	}
	function X(x) { return view.x0 + x * view.sx; } function Y(y) { return view.y0 - y * view.sy; }
	var RC = ["red", "blue", "green", "purple"];
	function draw(x, w, h, P) {
		if (!view || !drag || view.w !== w || view.h !== h) view = fit(w, h); var k = kd(), f = F(), ax = view.y0, dir = k.lens ? 1 : -1, i, half = (h / 2 - 50) / view.sy, end = k.lens ? w : 0;
		x.fillStyle = P.bg; x.fillRect(0, 0, w, h); var rg = K.niceStep(80 / view.sx, 1); for (i = Math.ceil(-view.x0 / view.sx / rg); X(i * rg) < w; i++) { K.line(x, X(i * rg), 0, X(i * rg), h, P.grid, 1); if (i && Math.abs(X(i * rg) - view.x0) > 20) K.text(x, sig(Math.abs(i * rg)) + (Math.abs(i) === 1 ? " cm" : ""), X(i * rg), h - 9, 11, P.mut, "center", 600); }
		K.line(x, 0, ax, w, ax, P.axis, 1.6);
		/* the lens or mirror */
		var A = S.real || S.scr ? ap() : half * 0.94, glass = P.dark ? "rgba(120,180,255,0.28)" : "rgba(60,130,220,0.2)", edge = P.dark ? "#9cc6ff" : "#2c66b0", top = Y(A), bot = Y(-A), xl = view.x0;
		if (k.lens && S.real) { var sh = O.lensShape(f, A, S.n), sg = f > 0 ? 1 : -1, pts = [], N = 40, sag = function (y) { return sh.R - Math.sqrt(Math.max(0, sh.R * sh.R - y * y)); }; for (i = -N; i <= N; i++) { var y = A * i / N; pts.push([-sh.t / 2 + sg * sag(y), y]); } for (i = N; i >= -N; i--) { y = A * i / N; pts.push([sh.t / 2 - sg * sag(y), y]); } x.beginPath(); pts.forEach(function (p, j) { if (j) x.lineTo(X(p[0]), Y(p[1])); else x.moveTo(X(p[0]), Y(p[1])); }); x.closePath(); x.fillStyle = glass; x.fill(); x.strokeStyle = edge; x.lineWidth = 2; x.stroke(); }
		else if (k.lens) { var b = Math.min(20, w * 0.03); x.beginPath(); if (f > 0) { x.moveTo(xl, top); x.quadraticCurveTo(xl + b * 1.6, ax, xl, bot); x.quadraticCurveTo(xl - b * 1.6, ax, xl, top); } else { x.moveTo(xl - b * 0.7, top); x.lineTo(xl + b * 0.7, top); x.quadraticCurveTo(xl - b * 0.4, ax, xl + b * 0.7, bot); x.lineTo(xl - b * 0.7, bot); x.quadraticCurveTo(xl + b * 0.4, ax, xl - b * 0.7, top); } x.closePath(); x.fillStyle = glass; x.fill(); x.strokeStyle = edge; x.lineWidth = 2; x.stroke(); K.line(x, xl, top, xl, bot, edge, 1, [4, 4]); }
		else { var R = flat() ? Infinity : 2 * Math.abs(f), pp = []; for (i = -40; i <= 40; i++) { y = A * i / 40; var sgx = isFinite(R) ? (S.real || S.scr ? R - Math.sqrt(Math.max(0, R * R - y * y)) : 14 / view.sx * Math.pow(y / A, 2)) : 0; pp.push([(f > 0 ? -1 : 1) * sgx, y]); } x.beginPath(); pp.forEach(function (p, j) { if (j) x.lineTo(X(p[0]), Y(p[1])); else x.moveTo(X(p[0]), Y(p[1])); }); x.strokeStyle = edge; x.lineWidth = 4; x.stroke(); pp.forEach(function (p, j) { if (j % 5 === 0) K.line(x, X(p[0]) + 2, Y(p[1]), X(p[0]) + 10, Y(p[1]) + 6, P.mut, 1.2); }); }
		/* focal points */
		geo.F = []; if (!flat()) { var fx = k.lens ? [-S.f, S.f] : [dir * f]; fx.forEach(function (z) { K.handle(x, X(z), ax, P.teal, P, drag === "f"); K.tag(x, "F", X(z), ax + 21, P.teal, P, "center", 13); geo.F.push({ x: X(z), y: ax, s: z < 0 ? -1 : 1 }); }); (k.lens ? [-2 * S.f, 2 * S.f] : [dir * 2 * f]).forEach(function (z) { if (X(z) < 4 || X(z) > w - 4) return; K.dot(x, X(z), ax, 4, P.teal); K.tag(x, k.lens ? "2F" : "C", X(z), ax + 21, P.teal, P, "center", 12); }); }
		var ox = X(-S.u), oy = Y(S.h);
		/* rays */
		function after(px, py, slope, col, wd) { var L = Math.abs(end - xl) / view.sx + 1; K.line(x, X(px), Y(py), X(px + dir * L), Y(py + slope * L), col, wd); return L; }
		if (!S.real) O.principal(S.kind, S.f, S.u, S.h).forEach(function (r, j) {
			var c = P[RC[j]], my = Y(r.y); K.line(x, ox, oy, xl, my, c, 2); mid(x, ox, oy, xl, my, c); after(0, r.y, r.s, c, 2); var q2 = Math.min(Math.abs(end - xl), 90); mid(x, xl, my, xl + dir * q2, Y(r.y + r.s * q2 / view.sx), c);
			if (r.n === "focus" && f < 0) K.line(x, xl, my, X(k.lens ? -f : -f), ax, c, 1.3, [5, 5]); if (r.n === "focus" && f > 0 && S.u < f) K.line(x, ox, oy, X(-f), ax, c, 1.3, [5, 5]);
			if (!im.real && !im.inf) K.line(x, xl, my, X(im.x), Y(im.hi), c, 1.4, [6, 5]); });
		else { var n = 13; for (i = 0; i < n; i++) { var yy = A * 0.97 * (2 * i / (n - 1) - 1), t = O.trace(S.kind, S.f, A, S.n, -S.u, S.h, yy); if (!t) continue; var c2 = Math.abs(yy) > A * 0.6 ? P.red : P.orange; x.globalAlpha = 0.85; x.beginPath(); t.pts.forEach(function (p, j) { if (j) x.lineTo(X(p[0]), Y(p[1])); else x.moveTo(X(p[0]), Y(p[1])); }); var e = t.pts[t.pts.length - 1], L2 = t.dir[0] ? Math.max(0, ((t.dir[0] > 0 ? w : 0) - X(e[0])) / view.sx / t.dir[0]) : 0; x.lineTo(X(e[0] + t.dir[0] * L2), Y(e[1] + t.dir[1] * L2)); x.strokeStyle = c2; x.lineWidth = 1.3; x.stroke(); if (!im.real && !im.inf && t.dir[0]) { var L3 = (im.x - e[0]) / t.dir[0]; K.line(x, X(e[0]), Y(e[1]), X(im.x), Y(e[1] + t.dir[1] * L3), c2, 0.9, [4, 5]); } x.globalAlpha = 1; } }
		/* object and image */
		K.arrow(x, ox, ax, ox, oy, P.orange, 5, 16); K.handle(x, ox, oy, P.orange, P, drag === "obj"); K.tag(x, "object", ox, S.h > 0 ? ax + 21 + (geo.F.some(function (q3) { return Math.abs(q3.x - ox) < 34; }) ? 20 : 0) : oy - 16, P.orange, P, "center", 12); geo.obj = { x: ox, y: oy }; geo.foot = { x: ox, y: ax };
		if (!im.inf) { var ix = X(im.x), iy = Y(im.hi), inn = ix > 2 && ix < w - 2, nm = (im.real ? "real" : "virtual") + " image"; if (inn) { x.globalAlpha = im.real ? 1 : 0.75; if (im.real) K.arrow(x, ix, ax, ix, iy, P.purple, 5, 16); else { K.line(x, ix, ax, ix, iy, P.purple, 4, [7, 5]); K.arrow(x, ix, Y(im.hi * 0.96), ix, iy, P.purple, 4, 15); } x.globalAlpha = 1; K.tag(x, nm, ix, iy < 30 ? 66 : iy > h - 30 ? h - 28 : iy + (im.hi > 0 ? -16 : 16), P.purple, P, "center", 12); } else K.tag(x, nm + " " + sig(Math.abs(im.v)) + " cm away " + (ix > w ? "→" : "←"), ix > w ? w - 8 : 8, ax + (im.hi > 0 ? -70 : 70), P.purple, P, ix > w ? "right" : "left", 12.5); }
		/* the screen */
		geo.scr = null; if (S.scr) { var sx2 = X(dir * S.s); K.line(x, sx2, 40, sx2, h - 24, P.ink, 5); K.tag(x, "screen", sx2, 54, P.ink, P, "center", 12); K.handle(x, sx2, h - 40, P.ink, P, drag === "scr"); geo.scr = { x: sx2, y: h - 40 }; shown(x, w, h, P); }
	}
	function mid(x, a, b, c, d, col) { var L = Math.hypot(c - a, d - b); if (L < 40) return; var t = 0.55; K.arrow(x, a + (c - a) * (t - 0.02), b + (d - b) * (t - 0.02), a + (c - a) * t + (c - a) / L * 6, b + (d - b) * t + (d - b) / L * 6, col, 2, 9); }
	/* what a viewer sees on the screen: every point of the object becomes a disc of diameter 2a |s/v - 1| (thin lens) */
	function blur() { return 2 * ap() * Math.abs(im.inf ? 1 : S.s / im.v - 1); }
	function shown(x, w, h, P) {
		var B = Math.min(118, w * 0.3), bx = kd().lens ? 10 : w - B - 10, by = h - B - 26, H = S.h * S.s / S.u, b = blur() / 2, sc = Math.min(60, B * 0.62) / Math.max(S.h, H, 0.001); x.save(); x.beginPath(); x.rect(bx, by, B, B); x.fillStyle = "#f6f8fb"; x.fill(); x.strokeStyle = P.ink; x.lineWidth = 2; x.stroke(); x.clip(); x.translate(bx + B / 2, by + B / 2 + 6); x.rotate(Math.PI); var r = b * sc, n = r < 1 ? 1 : 40; x.fillStyle = "#b4400e"; x.font = "800 " + Math.max(4, H * sc * 1.35) + "px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.globalAlpha = n === 1 ? 1 : Math.max(0.03, 1.6 / n); for (var i = 0; i < n; i++) { var q2 = Math.sqrt((i + 0.5) / n) * r, an = i * 2.39996; x.fillText("F", n === 1 ? 0 : q2 * Math.cos(an), n === 1 ? 0 : q2 * Math.sin(an)); } x.restore(); K.tag(x, "on the screen", bx + B / 2, by - 2, P.ink, P, "center", 11);
	}
	var stage = K.stage(cv, { aspect: 1.95, aspectS: 1.05, min: 300, draw: draw });
	K.pointer(cv, {
		hit: function (p) { if (!geo.obj) return null; var R = p.touch ? 30 : 17, D = function (a) { return a ? Math.hypot(p.x - a.x, p.y - a.y) : 1e9; }, o = D(geo.obj), c = D(geo.scr), b = null, bd = R; geo.F.forEach(function (f) { var d = D(f); if (d < bd) { bd = d; b = f; } }); if (o < R && o <= bd) return { k: "obj" }; if (geo.scr && (c < R || (Math.abs(p.x - geo.scr.x) < R * 0.6 && p.y > 40))) return { k: "scr", cursor: "ew-resize" }; if (b) return { k: "f", s: b.s, cursor: "ew-resize" }; if (Math.abs(p.x - geo.obj.x) < R * 0.8 && p.y > Math.min(geo.obj.y, geo.foot.y) - 8 && p.y < Math.max(geo.obj.y, geo.foot.y) + R) return { k: "foot", cursor: "ew-resize" }; return null; },
		down: function (h) { drag = h.k; $("ln-hint").hidden = true; stage.ask(); },
		move: function (h, p) { var st2 = K.niceStep(50 / view.sx, 50), rd = function (v) { return +(Math.round(v / st2) * st2).toPrecision(8); }, d = (view.x0 - p.x) / view.sx; if (h.k === "obj" || h.k === "foot") { S.u = Math.max(st2, rd(d)); if (!flat() && Math.abs(S.u - S.f) * view.sx < 5) S.u = S.f; else if (!flat() && Math.abs(S.u - 2 * S.f) * view.sx < 5) S.u = 2 * S.f; if (h.k === "obj") { var hs = K.niceStep(50 / view.sy, 50); S.h = Math.max(hs, +(Math.round((view.y0 - p.y) / view.sy / hs) * hs).toPrecision(8)); } } else if (h.k === "f") S.f = Math.max(0.5, rd(Math.abs(d))); else S.s = Math.max(st2, rd(Math.abs(d))); changed(); },
		up: function () { drag = null; changed(); }
	});
	cv.addEventListener("keydown", function (e) { if (e.ctrlKey || e.metaKey || e.altKey) return; var s = e.shiftKey ? 5 : 1; if (e.key === "ArrowLeft") S.u += s; else if (e.key === "ArrowRight") S.u = Math.max(0.5, S.u - s); else if (e.key === "ArrowUp") S.h += 0.5 * s; else if (e.key === "ArrowDown") S.h = Math.max(0.5, S.h - 0.5 * s); else if (e.key === "f") S.f += 1; else if (e.key === "F") S.f = Math.max(0.5, S.f - 1); else return; e.preventDefault(); changed(); });

	/* ---------- numbers ---------- */
	function cm(v) { return isFinite(v) ? sig(v) + " cm" : "no image"; }
	function changed() { solve(); kS.paint(); F1.paint(); F2.paint(); $("ln-real").setAttribute("aria-pressed", S.real); $("ln-scr").setAttribute("aria-pressed", S.scr); $("ln-cart").checked = S.cart; $("ln-more").querySelector(".ph-grid").hidden = !S.real && !S.scr; cards(); work(); cases(); rays(); graph(); stage.ask(); st.save(); }
	function cards() {
		var d = O.describe(S.kind, S.f, S.u, S.h), f = F(); $("ln-cards").innerHTML = K.card("Image distance", im.inf ? "infinity" : cm(Math.abs(im.v)), im.inf ? "parallel rays" : kd().lens ? (im.x > 0 ? "on the far side" : "on the object's side") : (im.x > 0 ? "behind the mirror" : "in front of the mirror"), "purple") + K.card("Magnification", im.inf ? "–" : sig(Math.abs(im.m)) + "×", im.inf ? "" : "image " + cm(Math.abs(im.hi)) + " tall") + K.card("Kind", im.inf ? "no image" : d.type + ", " + d.way, d.size === "–" ? "" : d.size, "blue") + (flat() ? "" : kd().lens ? K.card("Power of the lens", sig(100 / f) + " D", "f = " + sig(f) + " cm", "teal") : K.card("Radius of the mirror", cm(2 * S.f), "f = " + sig(f) + " cm", "teal"));
		var t = im.inf ? d.text : im.real ? "The light really meets at the image, so a screen placed there shows it." : flat() ? "The image looks as far behind the mirror as the object is in front of it." : "The rays spread out and never meet. Your eye traces them back (dashed) to where they seem to come from.";
		if (S.scr) { var b = blur(); t = im.real ? (b < S.h * Math.abs(im.m) * 0.03 ? "The picture on the screen is sharp." : "Out of focus: each point becomes a spot " + cm(b) + " wide. The sharp place is " + cm(im.v) + " from the " + (kd().lens ? "lens" : "mirror") + ".") : "There is no real image to catch, so the screen shows only a blur."; }
		if (S.real && !flat()) { var A = ap(), t1 = O.trace(S.kind, S.f, A, S.n, -S.u, 0, A * 0.05), t2 = O.trace(S.kind, S.f, A, S.n, -S.u, 0, A * 0.95); if (t1 && t2) { var x1 = Math.abs(O.crossing(t1)), x2 = Math.abs(O.crossing(t2)); t = "Real curved shape: rays near the middle cross the axis at " + cm(x1) + ", rays at the edge at " + cm(x2) + ". The difference is spherical aberration. Make the opening smaller to reduce it."; } } $("ln-say").textContent = t;
	}
	function work() {
		var f = F(), s = K.step, fr = K.fr, h = "<h3>Step by step</h3>"; if (flat()) { $("ln-work").innerHTML = h + s("Flat mirror", "angle in = angle out, so v = −u", "v = −" + sig(S.u) + " cm") + s("Magnification", "the same size, upright, left and right swapped", "1×"); return; }
		function neg(v) { return v < 0 ? "(" + sig(v) + ")" : sig(v); }
		if (S.cart) { var u = -S.u, L = kd().lens, fc = L ? f : -f, vc = im.inf ? Infinity : im.x; h += "<p class='tu-note'>Measure from the " + (L ? "lens" : "mirror") + ". Along the light (to the right) is positive, against it is negative.</p>" + s("Your numbers", "u = " + sig(u) + " cm, f = " + sig(fc) + " cm") + s("Equation", L ? fr("1", "v") + " − " + fr("1", "u") + " = " + fr("1", "f") : fr("1", "v") + " + " + fr("1", "u") + " = " + fr("1", "f")) + s("Put them in", fr("1", "v") + " = " + fr("1", neg(fc)) + (L ? " + " : " − ") + fr("1", neg(u)) + " = " + sig(1 / fc + (L ? 1 : -1) / u), im.inf ? "v = ∞" : "v = " + sig(vc) + " cm") + (im.inf ? "" : s("Magnification", L ? "m = " + fr("v", "u") + " = " + fr(sig(vc), sig(u)) : "m = −" + fr("v", "u") + " = −" + fr(sig(vc), sig(u)), sig(im.m)) + s("Image height", "m × " + sig(S.h) + " cm", sig(im.hi) + " cm")); }
		else h += s("Equation", fr("1", "f") + " = " + fr("1", "u") + " + " + fr("1", "v") + " so " + fr("1", "v") + " = " + fr("1", "f") + " − " + fr("1", "u")) + s("Put the numbers in", fr("1", "v") + " = " + fr("1", sig(f)) + " − " + fr("1", sig(S.u)) + " = " + sig(1 / f - 1 / S.u), im.inf ? "v = ∞" : "v = " + sig(im.v) + " cm") + (im.inf ? "" : s("What the sign means", im.v > 0 ? "v is positive: a real image" : "v is negative: a virtual image") + s("Magnification", "m = " + fr("v", "u") + " = " + fr(sig(Math.abs(im.v)), sig(S.u)), sig(Math.abs(im.m)) + "×") + s("Image height", sig(Math.abs(im.m)) + " × " + sig(S.h) + " cm", cm(Math.abs(im.hi))));
		if (kd().lens) h += s("Power", "P = " + fr("1", "f in metres") + " = " + fr("1", sig(f / 100)), sig(100 / f) + " D") + s("How curved is the glass", "both faces alike, n = " + sig(S.n) + ": R = 2(n − 1)|f|", cm(2 * (S.n - 1) * S.f)); else h += s("Radius of curvature", "R = 2|f|", cm(2 * S.f)); $("ln-work").innerHTML = h;
	}
	var CS = { conv: [["Beyond 2F", 3, "real, inverted, smaller", "camera, eye"], ["At 2F", 2, "real, inverted, same size", "copier"], ["Between F and 2F", 1.5, "real, inverted, larger", "projector"], ["At F", 1, "none: parallel light", "searchlight"], ["Inside F", 0.5, "virtual, upright, larger", "magnifying glass"]], div: [["Anywhere", 2, "virtual, upright, smaller", "glasses for short sight, door viewer"]], concave: [["Beyond C", 3, "real, inverted, smaller", "telescope mirror"], ["At C", 2, "real, inverted, same size", "testing mirrors"], ["Between F and C", 1.5, "real, inverted, larger", "projector lamp"], ["At F", 1, "none: parallel light", "headlight, dish"], ["Inside F", 0.5, "virtual, upright, larger", "shaving and make-up mirror"]], convex: [["Anywhere", 2, "virtual, upright, smaller", "wing mirror, shop mirror"]], plane: [["Anywhere", 0, "virtual, upright, same size", "bathroom mirror, periscope"]] };
	function now() { var r = S.u / S.f, l = CS[S.kind]; if (l.length === 1) return 0; return Math.abs(r - 1) < 1e-6 ? 3 : Math.abs(r - 2) < 1e-6 ? 1 : r > 2 ? 0 : r > 1 ? 2 : 4; }
	function cases() { var n = now(); $("ln-cases").innerHTML = "<table class='ph-table'><thead><tr><th>Object</th><th>Image</th><th>Used in</th></tr></thead><tbody>" + CS[S.kind].map(function (c, i) { return "<tr" + (i === n ? " class='on'" : "") + "><td>" + (c[1] ? "<button type='button' data-r='" + c[1] + "'>" + c[0] + "</button>" : c[0]) + "</td><td>" + c[2] + "</td><td>" + c[3] + "</td></tr>"; }).join("") + "</tbody></table>"; }
	$("ln-cases").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (b) { S.u = S.f * b.dataset.r; changed(); } });
	function rays() { var k = kd(), c = S.kind === "conv" || S.kind === "concave", t = flat() ? [["red", "Straight at the mirror: comes straight back."], ["blue", "To the foot of the mirror: bounces off at the same angle."], ["green", "Any other ray does the same. Extend them back: they meet behind the mirror."]] : k.lens ? [["red", c ? "Parallel to the axis: bends to go through the far F." : "Parallel to the axis: bends away, as if it came from the near F."], ["blue", "Through the centre of the lens: goes straight on."], ["green", c ? "Through the near F (or as if from it): leaves parallel to the axis." : "Aimed at the far F: leaves parallel to the axis."]] : [["red", c ? "Parallel to the axis: comes back through F." : "Parallel to the axis: comes back as if from F behind the mirror."], ["blue", "To the middle of the mirror: comes back at the same angle below the axis."], ["green", c ? "Through F (or as if from it): comes back parallel to the axis." : "Aimed at F behind the mirror: comes back parallel to the axis."]]; $("ln-rays").innerHTML = t.map(function (r) { return "<p style='margin:0.35em 0;display:flex;gap:0.6em;align-items:baseline'><b style='flex:none;width:1.6em;height:0.3em;align-self:center;border-radius:3px;background:var(--ph-" + r[0] + ")'></b><span>" + r[1] + "</span></p>"; }).join("") + "<p class='tu-note'>Two of them are enough. The third is a check.</p>"; }
	var GG = null; function graph() {
		var P = K.pal(), f = flat() ? S.u : S.f, um = Math.max(4 * f, S.u * 1.15), a = [], b = [], i, o, n = ""; if (S.graph === "r" && flat()) S.graph = "v";
		if (S.graph === "r") { var x1 = Math.max(1.6 / f, 1.2 / S.u), g2 = []; [0, x1].forEach(function (z) { g2.push([z, 1 / F() - z]); }); o = { xl: "1/u (per cm)", yl: "1/v (per cm)", x0: 0, x1: x1, series: [{ pts: g2, col: P.blue }], marks: [{ x: 1 / S.u, y: 1 / F() - 1 / S.u, col: P.red, t: "now" }] }; n = "A straight line with slope −1. It meets both axes at 1/f, so measuring u and v a few times and drawing this graph gives the focal length."; }
		else { var mg = S.graph === "m", cap = mg ? 5 : 5 * f; for (i = 1; i <= 400; i++) { var u = um * i / 400, q2 = O.image(S.kind, S.f, u, 1), y = q2.inf ? Infinity : mg ? Math.abs(q2.m) : q2.v; if (Math.abs(y) > cap * 1.5) continue; (!flat() && F() > 0 && u > F() ? b : a).push([u, y]); } o = { xl: "object distance u (cm)", yl: mg ? "magnification" : "image distance v (cm), negative = virtual", x0: 0, x1: um, y0: mg ? 0 : F() > 0 && !flat() ? -cap * 0.6 : -Math.max.apply(0, a.map(function (z) { return -z[1]; })) * 1.2, y1: mg ? (F() > 0 && !flat() ? cap : 1.2) : F() > 0 && !flat() ? cap : f * 0.4, series: [{ pts: a, col: P.purple, name: "virtual" }], marks: [] }; if (b.length) o.series.push({ pts: b, col: P.blue, name: "real" }); var yn = im.inf ? NaN : mg ? Math.abs(im.m) : im.v; if (isFinite(yn) && yn < o.y1 && yn > o.y0) o.marks.push({ x: S.u, y: yn, col: P.red, t: "now" }); if (F() > 0 && !flat()) { o.series.push({ pts: [[F(), o.y0], [F(), o.y1]], col: P.teal, dash: [5, 5], w: 1.4 }); } n = F() > 0 && !flat() ? "At u = f (dashed) the image runs off to infinity. Drag on the graph to move the object." : "Always virtual: the curve stays on one side. Drag on the graph to move the object."; }
		o.aspect = 1.6; o.min = 230; o.max = 340; GG = K.chart($("ln-g"), o); $("ln-gn").textContent = n;
	}
	var gd = function (p) { var v = GG.ix(p.x); S.u = +K.clamp(S.graph === "r" ? 1 / Math.max(v, 1e-6) : v, 0.5, 1e5).toPrecision(3); changed(); }; K.pointer($("ln-g"), { hit: function (p) { return GG && p.x > GG.L - 4 && p.y < GG.B + 4 ? { cursor: "ew-resize" } : null; }, down: function () {}, move: function (h, p) { gd(p); }, up: function (h, p, tap) { if (tap) gd(p); } });
	window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { S[k] = v; changed(); }
	var F1 = K.fields($("ln-f1"), [{ k: "u", label: "Object distance u", unit: "cm", min: 1, max: 100, step: 0.5, hardMin: 0.1, hardMax: 1e5 }, { k: "f", label: "Focal length f", unit: "cm", min: 2, max: 50, step: 0.5, hardMin: 0.5, hardMax: 1e4, only: function () { return !flat(); } }, { k: "h", label: "Object height", unit: "cm", min: 0.5, max: 20, step: 0.5, hardMin: 0.05, hardMax: 1000 }], get, set);
	var F2 = K.fields($("ln-f2"), [{ k: "a", label: "Half width of the opening", unit: "cm", min: 0.2, max: 20, step: 0.1, hardMin: 0.1, hardMax: 1000 }, { k: "s", label: "Screen distance", unit: "cm", min: 1, max: 150, step: 0.5, hardMin: 0.2, hardMax: 1e5, only: function () { return S.scr; } }, { k: "n", label: "Refractive index of the glass", unit: "", min: 1.3, max: 2.5, step: 0.01, hardMin: 1.1, hardMax: 4, only: function () { return S.real && kd().lens; } }], get, set);
	var kS = K.choice($("ln-kind"), Object.keys(O.KINDS).map(function (k) { return [k, O.KINDS[k].n]; }), function () { return S.kind; }, function (v) { S.kind = v; changed(); });
	K.choice($("ln-gsel"), [["v", "Image distance"], ["m", "Magnification"], ["r", "1/u and 1/v"]], function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	$("ln-real").addEventListener("click", function () { S.real = !S.real; changed(); }); $("ln-scr").addEventListener("click", function () { S.scr = !S.scr; if (S.scr) S.s = +(im.real ? Math.min(im.v * 1.25, 1e4) : 2 * S.f).toPrecision(3); changed(); }); $("ln-cart").addEventListener("change", function () { S.cart = this.checked; changed(); });
	$("ln-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this diagram"); }); $("ln-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; changed(); }); K.fullBtn($("ln-full"), wrap);

	/* ---------- questions ---------- */
	function sh(o) { return function () { S.real = false; S.scr = false; for (var k in o) S[k] = o[k]; changed(); }; }
	K.quiz($("ln-quiz"), [
		function () { var f = K.pick([10, 15, 20]), u = f * K.pick([1.5, 2, 3, 4]), v = u * f / (u - f); return { q: "An object is " + u + " cm from a converging lens with f = " + f + " cm. How far from the lens is the image?", a: v, unit: "cm", work: "1/v = 1/" + f + " − 1/" + u + ", so v = " + sig(v) + " cm. It is positive, so the image is real.", show: sh({ kind: "conv", f: f, u: u }) }; },
		function () { var f = K.pick([5, 10, 12]), u = f * K.pick([0.4, 0.5, 0.75]), v = u * f / (u - f); return { q: "A magnifying glass has f = " + f + " cm and is held " + sig(u) + " cm from a stamp. How many times larger does the stamp look?", a: Math.abs(v / u), unit: "×", work: "1/v = 1/" + f + " − 1/" + sig(u) + " gives v = " + sig(v) + " cm (virtual), and m = " + sig(Math.abs(v)) + "/" + sig(u) + " = " + sig(Math.abs(v / u)) + ".", show: sh({ kind: "conv", f: f, u: u }) }; },
		function () { var P = K.pick([2, 2.5, 4, 5, 8]); return { q: "A lens has a power of +" + P + " dioptres. What is its focal length in centimetres?", a: 100 / P, unit: "cm", work: "f = 1/P = 1/" + P + " = " + sig(1 / P) + " m = " + sig(100 / P) + " cm.", show: sh({ kind: "conv", f: 100 / P, u: 250 / P }) }; },
		function () { var f = K.pick([10, 15, 20]), u = K.pick([20, 30, 60]), v = f * u / (u + f); return { q: "An object is " + u + " cm in front of a convex mirror with f = −" + f + " cm. How far behind the mirror is the image?", a: v, unit: "cm", work: "1/v = 1/(−" + f + ") − 1/" + u + " gives v = −" + sig(v) + " cm: " + sig(v) + " cm behind the mirror, virtual.", show: sh({ kind: "convex", f: f, u: u }) }; }]);
	if (st.linked) $("ln-hint").hidden = true; changed();
	window.MESLensDebug = { S: S, set: function (o) { for (var k in o) S[k] = o[k]; changed(); }, get im() { return im; }, geo: geo };
})();
