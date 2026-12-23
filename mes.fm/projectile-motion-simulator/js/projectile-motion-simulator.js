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

/* MESProj: projectile motion with and without air resistance (pure; node tests tool_apps_src/projectile-motion-tests.js). SI units, y up, ground at y = 0.
 * No air: exact formulas. Air: quadratic drag F = 1/2 rho Cd A v^2 against the motion, integrated with RK4 (small fixed steps), landing found by bisection inside the last step. */
(function (root) {
	"use strict";
	var DEG = Math.PI / 180;
	/* g = surface gravity (m/s^2), rho = air density at the surface (kg/m^3; Jupiter: at the 1 bar level). NASA planetary fact sheets, rounded. */
	var WORLDS = [
		{ id: "earth", name: "Earth", g: 9.81, rho: 1.225, sky: ["#bfe0ff", "#eaf5ff", "#0f2742", "#1b3a5c"], ground: ["#7fb069", "#35513a"] },
		{ id: "moon", name: "Moon", g: 1.62, rho: 0, sky: ["#dfe3ea", "#f3f5f8", "#05070c", "#0d1118"], ground: ["#b8bcc4", "#4a4e57"] },
		{ id: "mars", name: "Mars", g: 3.71, rho: 0.020, sky: ["#f2cfae", "#fbe9d8", "#2b1710", "#43261a"], ground: ["#c96f45", "#6e3a22"] },
		{ id: "venus", name: "Venus", g: 8.87, rho: 65, sky: ["#f6dc9a", "#fdf3d2", "#33270d", "#4b3a14"], ground: ["#b9853b", "#5e4119"] },
		{ id: "jupiter", name: "Jupiter (cloud tops)", g: 24.79, rho: 0.16, sky: ["#f1dcc4", "#fbf1e4", "#2c1f17", "#46331f"], ground: ["#d3a676", "#6d4d31"] },
		{ id: "titan", name: "Titan", g: 1.352, rho: 5.4, sky: ["#f5cf8b", "#fdeecb", "#2d2009", "#463410"], ground: ["#b98d4e", "#5d4420"] },
		{ id: "custom", name: "Your own", g: 9.81, rho: 1.225, sky: ["#d5dcf5", "#eef1fc", "#171b30", "#232947"], ground: ["#8f9bc4", "#3e4667"] }];
	/* mass kg, diameter m, drag coefficient (typical, at the speeds these are thrown) */
	var THINGS = [
		{ id: "football", name: "Football (soccer)", m: 0.43, d: 0.22, cd: 0.25, col: "#f4f4f4" }, { id: "tennis", name: "Tennis ball", m: 0.058, d: 0.067, cd: 0.55, col: "#cfe34a" },
		{ id: "baseball", name: "Baseball", m: 0.145, d: 0.0737, cd: 0.35, col: "#f1ede2" }, { id: "golf", name: "Golf ball", m: 0.0459, d: 0.0427, cd: 0.25, col: "#fafafa" },
		{ id: "pingpong", name: "Table tennis ball", m: 0.0027, d: 0.04, cd: 0.47, col: "#ffb067" }, { id: "basket", name: "Basketball", m: 0.62, d: 0.24, cd: 0.5, col: "#d9782d" },
		{ id: "shot", name: "Shot put (men)", m: 7.26, d: 0.125, cd: 0.47, col: "#8b94a1" }, { id: "cannon", name: "Cannonball (12 pounder)", m: 5.44, d: 0.117, cd: 0.47, col: "#59606b" },
		{ id: "shuttle", name: "Shuttlecock", m: 0.005, d: 0.065, cd: 0.6, col: "#ffffff" }, { id: "custom", name: "Your own", m: 1, d: 0.1, cd: 0.47, col: "#6fb0ff" }];
	function by(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

	/* ---- no air ---- */
	function flightTime(v, a, g, h) { var vy = v * Math.sin(a); return (vy + Math.sqrt(vy * vy + 2 * g * h)) / g; }
	function vacuum(v, deg, g, h) {
		var a = deg * DEG, vx = v * Math.cos(a), vy = v * Math.sin(a), T = flightTime(v, a, g, h), up = vy > 0 ? vy / g : 0;
		return { vx: vx, vy: vy, T: T, R: vx * T, H: h + (vy > 0 ? vy * vy / (2 * g) : 0), tH: up, vEnd: Math.sqrt(v * v + 2 * g * h), vyEnd: vy - g * T, angEnd: Math.atan2(g * T - vy, vx) / DEG,
			at: function (t) { return { t: t, x: vx * t, y: h + vy * t - g * t * t / 2, vx: vx, vy: vy - g * t, ax: 0, ay: -g }; } };
	}
	/* angle (degrees) that throws furthest: tan(a) = v / sqrt(v^2 + 2 g h) */
	function bestAngleVac(v, g, h) { return Math.atan(v / Math.sqrt(v * v + 2 * g * h)) / DEG; }
	/* the two angles that hit (X, Y) with launch height h; [] when out of reach. [low, high] */
	function hitVac(v, g, h, X, Y) {
		var y = Y - h; if (X <= 0) return []; var D = v * v * v * v - g * (g * X * X + 2 * y * v * v); if (D < 0) return D > -1e-9 * v * v * v * v ? [Math.atan(v * v / (g * X)) / DEG] : []; var s = Math.sqrt(D);
		return [Math.atan((v * v - s) / (g * X)) / DEG, Math.atan((v * v + s) / (g * X)) / DEG];
	}

	/* ---- with air ---- */
	function dragK(o) { return 0.5 * o.rho * o.cd * Math.PI * o.d * o.d / 4 / o.m; }        // a_drag = k v^2 (1/m)
	function terminal(g, k) { return k > 0 ? Math.sqrt(g / k) : Infinity; }
	function deriv(s, g, k) { var sp = Math.sqrt(s[2] * s[2] + s[3] * s[3]); return [s[2], s[3], -k * sp * s[2], -g - k * sp * s[3]]; }
	function rk4(s, dt, g, k) {
		var a = deriv(s, g, k), t = [0, 0, 0, 0], i, b, c, d;
		for (i = 0; i < 4; i++) t[i] = s[i] + dt / 2 * a[i]; b = deriv(t, g, k); for (i = 0; i < 4; i++) t[i] = s[i] + dt / 2 * b[i]; c = deriv(t, g, k); for (i = 0; i < 4; i++) t[i] = s[i] + dt * c[i]; d = deriv(t, g, k);
		return [0, 1, 2, 3].map(function (j) { return s[j] + dt / 6 * (a[j] + 2 * b[j] + 2 * c[j] + d[j]); });
	}
	/* whole flight; o = {v, deg, g, h, k}. pts = [{t, x, y, vx, vy}] */
	function fly(o) {
		var g = o.g, k = o.k || 0, a = o.deg * DEG, s = [0, o.h, o.v * Math.cos(a), o.v * Math.sin(a)], pts = [{ t: 0, x: 0, y: o.h, vx: s[2], vy: s[3] }], t = 0;
		if (!k) {
			var V = vacuum(o.v, o.deg, g, o.h), N = 240; for (var i = 1; i <= N; i++) { var q = V.at(V.T * i / N); pts.push({ t: q.t, x: q.x, y: i === N ? 0 : q.y, vx: q.vx, vy: q.vy }); }
			return finish(pts, { T: V.T, R: V.R, H: V.H, tH: V.tH, xH: V.vx * V.tH }, g, 0);
		}
		/* time step: a small part of the slowest-changing scale: the vacuum flight time, and the drag time 1/(k v) at the current speed */
		var T0 = Math.max(flightTime(o.v, a, g, o.h), 1e-6), vt = terminal(g, k), base = Math.min(T0 / 600, 0.02 * vt / g), n = 0, top = { y: o.h, t: 0, x: 0 }, sp, dt, nx;
		while (n++ < 60000) {
			sp = Math.sqrt(s[2] * s[2] + s[3] * s[3]); dt = Math.min(base, 0.02 / (k * Math.max(sp, 1e-9)));
			nx = rk4(s, dt, g, k);
			if (s[3] > 0 && nx[3] <= 0) { var lo = 0, hi = dt, m, z; for (var j = 0; j < 50; j++) { m = (lo + hi) / 2; z = rk4(s, m, g, k); if (z[3] > 0) lo = m; else hi = m; } z = rk4(s, hi, g, k); top = { y: z[1], t: t + hi, x: z[0] }; }
			if (nx[1] < 0) { var l = 0, r = dt, mm, zz; for (j = 0; j < 60; j++) { mm = (l + r) / 2; zz = rk4(s, mm, g, k); if (zz[1] > 0) l = mm; else r = mm; } zz = rk4(s, r, g, k); t += r; pts.push({ t: t, x: zz[0], y: 0, vx: zz[2], vy: zz[3] }); break; }
			s = nx; t += dt; pts.push({ t: t, x: s[0], y: s[1], vx: s[2], vy: s[3] });
		}
		var e = pts[pts.length - 1]; return finish(pts, { T: e.t, R: e.x, H: top.y, tH: top.t, xH: top.x }, g, k);
	}
	function finish(pts, r, g, k) {
		var e = pts[pts.length - 1]; r.pts = pts; r.k = k; r.g = g; r.vEnd = Math.hypot(e.vx, e.vy); r.angEnd = Math.atan2(-e.vy, e.vx) / DEG;
		r.at = function (t) {   // cubic Hermite between the stored points (exact for the parabola)
			if (t <= 0) t = 0; if (t >= r.T) t = r.T; var lo = 0, hi = pts.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (pts[m].t <= t) lo = m; else hi = m; }
			var A = pts[lo], B = pts[hi], h = B.t - A.t || 1, u = (t - A.t) / h, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2;
			var o = { t: t, x: h0 * A.x + h1 * h * A.vx + h2 * B.x + h3 * h * B.vx, y: h0 * A.y + h1 * h * A.vy + h2 * B.y + h3 * h * B.vy, vx: A.vx + (B.vx - A.vx) * u, vy: A.vy + (B.vy - A.vy) * u }, sp = Math.hypot(o.vx, o.vy); o.ax = -k * sp * o.vx; o.ay = -g - k * sp * o.vy; o.v = sp; return o;
		};
		return r;
	}
	function golden(f, a, b, n) { var G = (Math.sqrt(5) - 1) / 2, c = b - G * (b - a), d = a + G * (b - a), fc = f(c), fd = f(d); for (var i = 0; i < (n || 40); i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = f(d); } } return (a + b) / 2; }
	function withDeg(o, deg) { return { v: o.v, deg: deg, g: o.g, h: o.h, k: o.k }; }
	function bestAngle(o) { if (!o.k) return bestAngleVac(o.v, o.g, o.h); return golden(function (d) { return fly(withDeg(o, d)).R; }, 1, 75, 26); }
	/* height of the ball when it passes x = X (null = it lands before) */
	function heightAt(f, X) { if (X > f.R) return null; var p = f.pts, lo = 0, hi = p.length - 1; if (X <= 0) return p[0].y; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (p[m].x <= X) lo = m; else hi = m; } var A = p[lo], B = p[hi], a = A.t, b = B.t; for (var i = 0; i < 40; i++) { var c = (a + b) / 2; if (f.at(c).x < X) a = c; else b = c; } return f.at((a + b) / 2).y; }
	/* angles that hit a target at (X, Y) for the current throw, air or not: [low, high] (0, 1 or 2 of them) */
	function hit(o, X, Y) {
		if (!o.k) return hitVac(o.v, o.g, o.h, X, Y);
		function miss(d) { var f = fly(withDeg(o, d)), y = heightAt(f, X); return y === null ? -(Y + (X - f.R) + 0.001) : y - Y; }
		var out = [], N = 44, a = -60, pa = a, fa = miss(a); for (var i = 1; i <= N; i++) { var b = a + (89.5 - a) * i / N, fb = miss(b); if (fa < 0 !== fb < 0) { var l = pa, r = b, fl = fa; for (var j = 0; j < 30; j++) { var m = (l + r) / 2, fm = miss(m); if (fm < 0 === fl < 0) l = m; else r = m; } var res = (l + r) / 2; if (Math.abs(miss(res)) < 0.05 + X * 0.002) out.push(res); } pa = b; fa = fb; } return out;
	}
	var P = { WORLDS: WORLDS, THINGS: THINGS, by: by, vacuum: vacuum, flightTime: flightTime, bestAngleVac: bestAngleVac, hitVac: hitVac, dragK: dragK, terminal: terminal, fly: fly, bestAngle: bestAngle, heightAt: heightAt, hit: hit };
	if (typeof module !== "undefined" && module.exports) module.exports = P; root.MESProj = P;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Projectile Motion Simulator (mes.fm/projectile-motion-simulator). Maths = MESProj (lib.js), page helpers = MESKit (school-physics-kit). */
(function () {
	"use strict";
	var P = window.MESProj, K = window.MESKit, root = document.getElementById("pj"); if (!P || !root) return;
	var $ = K.$, sig = K.sig, DEG = Math.PI / 180;
	var DEF = { v: 20, a: 45, h: 1.5, w: "earth", air: true, th: "football", g: 9.81, rho: 1.225, m: 1, d: 0.1, cd: 0.47, vec: true, tgt: false, tx: 25, ty: 0, graph: "y" };
	var st = K.store("mes-projectile:v1", DEF, ["v", "a", "h", "w", "air", "th", "g", "rho", "m", "d", "cd", "tgt", "tx", "ty"]), S = st.S;
	S.v = K.clamp(S.v, 0.1, 2000); S.a = K.clamp(S.a, -90, 90); S.h = K.clamp(S.h, 0, 10000); S.g = K.clamp(S.g, 0.01, 500); S.rho = K.clamp(S.rho, 0, 1000); S.m = K.clamp(S.m, 1e-4, 1e5); S.d = K.clamp(S.d, 0.001, 20); S.cd = K.clamp(S.cd, 0, 5); S.tx = K.clamp(S.tx, 0.5, 1e6); S.ty = K.clamp(S.ty, 0, 1e5);
	var old = [], t = 0, playing = false, fly, vac, view = null, frozen = false, best = null, hits = [];
	function world() { var w = P.by(P.WORLDS, S.w); return w.id === "custom" ? { id: "custom", name: "your planet", g: S.g, rho: S.rho, sky: w.sky, ground: w.ground } : w; }
	function thing() { var o = P.by(P.THINGS, S.th); return o.id === "custom" ? { id: "custom", name: "your ball", m: S.m, d: S.d, cd: S.cd, col: o.col } : o; }
	function kNow() { var w = world(), o = thing(); return S.air ? P.dragK({ rho: w.rho, cd: o.cd, d: o.d, m: o.m }) : 0; }
	function setup() { return { v: S.v, deg: S.a, g: world().g, h: S.h, k: kNow() }; }
	function solve() { fly = P.fly(setup()); vac = kNow() ? P.fly({ v: S.v, deg: S.a, g: world().g, h: S.h, k: 0 }) : fly; }

	/* ---------- picture ---------- */
	var cv = $("pj-c"), wrap = $("pj-wrap"), geo = {};
	function fit(w, h) {
		var x1 = Math.max(fly.R, S.tgt ? S.tx : 0, vac.R < fly.R * 3 ? vac.R : fly.R * 1.6, 0.5), y1 = Math.max(fly.H, vac.H < fly.H * 2.2 ? vac.H : fly.H * 1.4, S.tgt ? S.ty : 0, 0.5);
		old.forEach(function (o) { x1 = Math.max(x1, o.R); y1 = Math.max(y1, o.H); });
		var L = Math.max(46, w * 0.08), R = 26, T = 58, B = 46, s = Math.min((w - L - R) / x1, (h - T - B) / y1), up = arrowPx(w, h) * Math.min(S.v / vScale(), 1.25) * Math.sin(Math.max(0, S.a) * DEG) + 64;
		if (S.h > 0) s = Math.min(s, Math.max((h - B - up) / S.h, (h - B) * 0.25 / S.h));   // room for the aiming arrow above a high platform
		return { s: s, L: L, B: B, w: w, h: h };
	}
	function X(x) { return view.L + x * view.s; } function Y(y) { return view.h - view.B - y * view.s; }
	function vScale() { var m = K.niceStep(S.v, 1); if (m < S.v) m *= m < S.v / 2 ? 5 : 2; return Math.max(m, 1); }
	var arrowMax = 0;
	function arrowPx(w, h) { return Math.min(w, h) * 0.42; }
	function draw(x, w, h, C) {
		if (!view || !frozen || view.w !== w || view.h !== h) view = fit(w, h);
		if (!frozen) arrowMax = vScale();
		var W = world(), dk = C.dark ? 2 : 0, gy = Y(0), gr = x.createLinearGradient(0, 0, 0, gy); gr.addColorStop(0, W.sky[dk]); gr.addColorStop(1, W.sky[dk + 1]); x.fillStyle = gr; x.fillRect(0, 0, w, h);
		if (C.dark) { x.fillStyle = "rgba(255,255,255,0.5)"; for (var q = 0; q < 40; q++) x.fillRect((q * 197.3) % w, (q * 89.7) % (gy * 0.8 || 1), 1.4, 1.4); }
		x.fillStyle = W.ground[C.dark ? 1 : 0]; x.fillRect(0, gy, w, h - gy);
		/* scale: ground and height marks */
		var gx = C.dark ? "rgba(255,255,255,0.13)" : "rgba(30,50,80,0.13)", ink = C.dark ? "#f2f5fa" : "#17202b";
		K.ticks(0, (w - view.L) / view.s, w < 520 ? 5 : 9).forEach(function (v) { K.line(x, X(v), gy, X(v), 0, gx, 1); K.text(x, sig(v) + (v ? "" : " m"), X(v), gy + 14, 12, C.dark ? "#fff" : "#10161d", "center", 600); });
		K.ticks(0, gy / view.s, h < 380 ? 4 : 6).forEach(function (v) { if (v <= 0) return; K.line(x, X(0), Y(v), w, Y(v), gx, 1); K.text(x, sig(v), X(0) - 24, Y(v), 12, ink, "right", 600); });
		/* platform */
		var px = X(0), py = Y(S.h); if (S.h > 0) { x.fillStyle = C.dark ? "#5b6675" : "#8a94a3"; x.fillRect(px - 20, py + 5, 26, Math.max(0, gy - py - 5)); x.fillStyle = C.dark ? "#8d99a9" : "#5c6675"; x.fillRect(px - 23, py + 4, 32, 5); }
		geo.plat = { x: px - 8, y: py + 14 };
		/* older paths */
		old.forEach(function (o, i) { path(x, o.pts, C.mut, 1.5, [2, 5]); });
		var kk = kNow(); if (kk > 0) { path(x, vac.pts, C.dark ? "#cfd8e6" : "#4c5a6b", 1.8, [7, 6]); if (X(vac.R) < w - 60 && X(vac.R) - X(fly.R) > 70) K.tag(x, "no air", X(vac.R), Y(0) - 14, C.dark ? "#cfd8e6" : "#4c5a6b", C, "center", 12); }
		/* target */
		if (S.tgt) { var tx = X(S.tx), ty = Y(S.ty); if (S.ty > 0) K.line(x, tx, ty, tx, gy, C.red, 2, [4, 4]); K.dot(x, tx, ty, 11, C.red, "#fff"); K.dot(x, tx, ty, 6, "#fff"); K.dot(x, tx, ty, 2.8, C.red); K.tag(x, "target " + sig(S.tx) + " m" + (S.ty > 0 ? ", " + sig(S.ty) + " m up" : ""), tx, ty - 26, C.red, C, "center", 12); geo.tgt = { x: tx, y: ty }; } else geo.tgt = null;
		path(x, fly.pts, C.blue, 3);
		/* top and landing marks */
		if (fly.tH > 0 && fly.H - S.h > 12 / view.s) { K.line(x, X(fly.xH), Y(fly.H), X(fly.xH), gy, C.purple, 1.3, [3, 4]); K.tag(x, "top " + sig(fly.H) + " m", X(fly.xH), Y(fly.H) - 15, C.purple, C, "center", 12); }
		K.dot(x, X(fly.R), gy, 4.5, C.blue, "#fff"); K.tag(x, sig(fly.R) + " m", X(fly.R), gy - 15 - (kk > 0 && Math.abs(X(vac.R) - X(fly.R)) < 60 ? 18 : 0), C.blue, C, "center", 12.5);
		/* the ball now */
		var p = fly.at(t), bx = X(p.x), by = Y(p.y), o = thing(), r = K.clamp(o.d * view.s / 2, 6, 40), show = t > 0;
		if (show) {
			if (S.vec) { var ks = arrowPx(w, h) * 0.55 / Math.max(arrowMax, 1), ax = p.vx * ks, ay = -p.vy * ks; K.arrow(x, bx, by, bx + ax, by, C.orange, 2, 8); K.arrow(x, bx, by, bx, by + ay, C.orange, 2, 8); K.arrow(x, bx, by, bx + ax, by + ay, C.red, 3);
				if (Math.abs(ax) > 26) K.tag(x, "vₓ " + sig(p.vx, 3), bx + ax + 6, by, C.orange, C, "left", 11.5); if (Math.abs(ay) > 22) K.tag(x, "vᵧ " + sig(p.vy, 3), bx, by + ay + (ay > 0 ? 12 : -12), C.orange, C, "center", 11.5);
				if (kk > 0) { var ad = Math.hypot(p.ax, p.ay + W.g), gk = 46 / W.g; K.arrow(x, bx, by, bx, by + 46, C.green, 2.4, 8); if (ad * gk > 4) { var q2 = Math.min(1, 90 / (ad * gk)); K.arrow(x, bx, by, bx + p.ax * gk * q2, by - (p.ay + W.g) * gk * q2, C.purple, 2.4, 8); } } }
			ball(x, bx, by, r, o);
		} else ball(x, px, py - 2, Math.min(r, 14), o);
		/* aiming arrow */
		var len = arrowPx(w, h) * Math.min(S.v / arrowMax, 1.25), tx2 = px + len * Math.cos(S.a * DEG), ty2 = py - len * Math.sin(S.a * DEG);
		x.globalAlpha = show && playing ? 0.35 : 1; K.line(x, px, py, px + 60, py, C.dark ? "#cfd8e6" : "#4c5a6b", 1, [3, 3]); x.beginPath(); x.arc(px, py, 34, -Math.max(0, S.a) * DEG, -Math.min(0, S.a) * DEG); x.strokeStyle = C.red; x.lineWidth = 1.5; x.stroke();
		K.arrow(x, px, py, tx2, ty2, C.red, 4, 15); K.handle(x, tx2, ty2, C.red, C, drag === "aim"); K.tag(x, sig(S.v) + " m/s at " + sig(S.a) + "°", tx2 + 16, ty2 - 4, C.red, C, "left", 13); x.globalAlpha = 1; geo.aim = { x: tx2, y: ty2 }; geo.org = { x: px, y: py };
		if (S.vec && show && kk > 0 && w > 560) { K.tag(x, "■ gravity", w - 12, 58, C.green, C, "right", 12); K.tag(x, "■ drag", w - 12, 78, C.purple, C, "right", 12); K.tag(x, "■ velocity", w - 12, 98, C.red, C, "right", 12); }
	}
	function path(x, pts, col, wd, dash) { x.beginPath(); var st2 = Math.max(1, Math.floor(pts.length / 700)); for (var i = 0; i < pts.length; i += st2) { if (i) x.lineTo(X(pts[i].x), Y(pts[i].y)); else x.moveTo(X(pts[i].x), Y(pts[i].y)); } var e = pts[pts.length - 1]; x.lineTo(X(e.x), Y(e.y)); x.strokeStyle = col; x.lineWidth = wd; x.setLineDash(dash || []); x.lineJoin = "round"; x.stroke(); x.setLineDash([]); }
	function ball(x, a, b, r, o) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = o.col; x.fill(); x.strokeStyle = "#1b222c"; x.lineWidth = 1.5; x.stroke(); x.beginPath(); x.arc(a - r * 0.3, b - r * 0.3, r * 0.3, 0, 7); x.fillStyle = "rgba(255,255,255,0.55)"; x.fill(); }
	var stage = K.stage(cv, { aspect: 1.9, aspectS: 1.05, draw: draw }), drag = null;

	K.pointer(cv, {
		hit: function (p) { if (!geo.aim) return null; var R = p.touch ? 34 : 18, D = function (q) { return q ? Math.hypot(p.x - q.x, p.y - q.y) : 1e9; };
			var a = D(geo.aim), b = D(geo.tgt), c = D(geo.plat); if (a < R && a <= b) return { k: "aim" }; if (b < R + 4) return { k: "tgt" }; if (c < R) return { k: "plat", cursor: "ns-resize" };
			if (view && Math.abs(p.y - Y(fly.at(t).y)) < R && t > 0 && Math.abs(p.x - X(fly.at(t).x)) < R) return { k: "ball" }; return null; },
		down: function (h) { drag = h.k; frozen = true; playing = false; paintGo(); $("pj-hint").hidden = true; stage.ask(); },
		move: function (h, p) {
			if (h.k === "aim") { var dx = p.x - geo.org.x, dy = geo.org.y - p.y, L = Math.hypot(dx, dy); if (L < 6) return; var a = Math.atan2(dy, dx) / DEG; a = K.clamp(a > 90 ? 90 : a < -90 ? -90 : a, S.h > 0 ? -90 : 0, 90); S.a = Math.round(a * 2) / 2; var sv = arrowMax / arrowPx(stage.w, stage.h) * L, q = K.niceStep(arrowMax, 100); S.v = K.clamp(+(Math.round(sv / q) * q).toPrecision(6), q, arrowMax * 1.25); }
			else if (h.k === "tgt") { var q2 = K.niceStep(40 / view.s, 40) || 0.1; S.tx = Math.max(q2, +(Math.round((p.x - view.L) / view.s / q2) * q2).toPrecision(6)); S.ty = Math.max(0, +(Math.round((view.h - view.B - p.y) / view.s / q2) * q2).toPrecision(6)); if (S.ty * view.s < 10) S.ty = 0; }
			else if (h.k === "plat") { var q3 = K.niceStep(40 / view.s, 40) || 0.1; S.h = Math.max(0, +(Math.round((view.h - view.B - p.y + 12) / view.s / q3) * q3).toPrecision(6)); }
			else if (h.k === "ball") { var bi = 0, bd = 1e9; fly.pts.forEach(function (o) { var d = Math.hypot(X(o.x) - p.x, Y(o.y) - p.y); if (d < bd) { bd = d; bi = o.t; } }); t = bi; paintT(); stage.ask(); return; }
			changed(true);
		},
		up: function (h) { drag = null; frozen = false; if (h.k !== "ball") changed(); else stage.ask(); }
	});
	cv.addEventListener("keydown", function (e) { var s = e.shiftKey ? 5 : 1; if (e.key === "ArrowLeft") S.a = Math.min(90, S.a + s); else if (e.key === "ArrowRight") S.a = Math.max(S.h > 0 ? -90 : 0, S.a - s); else if (e.key === "ArrowUp") S.v = Math.min(2000, S.v + s); else if (e.key === "ArrowDown") S.v = Math.max(1, S.v - s); else if (e.key === " ") { e.preventDefault(); go(); return; } else return; e.preventDefault(); changed(); });

	/* ---------- playing ---------- */
	var loop = K.loop(function (dt) { if (!playing) { loop.stop(); return; } step(dt); });
	function step(dt) { t = Math.min(fly.T, t + dt * +$("pj-sp").value); if (t >= fly.T) { playing = false; paintGo(); } paintT(); stage.draw(); }
	function go() { if (playing) { playing = false; paintGo(); return; } if (t >= fly.T || t === 0) { t = 0; } playing = true; loop.start(); paintGo(); }
	function paintGo() { $("pj-go").textContent = playing ? "❚❚ Pause" : t > 0 && t < fly.T ? "▶ Go on" : "▶ Throw"; }
	function paintT() { $("pj-t").value = Math.round(1000 * t / fly.T); $("pj-to").textContent = sig(t, 3) + " s"; graph(); }
	$("pj-go").addEventListener("click", function () { $("pj-hint").hidden = true; if (!playing && (t >= fly.T || t === 0)) remember(); go(); });
	$("pj-t").addEventListener("input", function () { playing = false; t = fly.T * this.value / 1000; paintGo(); paintT(); stage.ask(); });
	$("pj-clr").addEventListener("click", function () { old = []; stage.ask(); K.toast("Old paths cleared"); });
	var lastKey = ""; function remember() { var key = JSON.stringify(setup()); if (key === lastKey) return; lastKey = key; old.push({ pts: fly.pts, R: fly.R, H: fly.H, key: key }); if (old.length > 6) old.shift(); }

	/* ---------- numbers ---------- */
	function changed(dragging) {
		var part = fly ? t / fly.T : 0; solve(); if (t > 0 && !playing) t = part * fly.T; else if (t > fly.T) t = fly.T;
		if (S.h === 0 && S.a < 0) { S.a = 0; solve(); }
		F.paint(); wsel.paint(); $("pj-air").checked = S.air; $("pj-thing").value = S.th; $("pj-vec").setAttribute("aria-pressed", S.vec); $("pj-tgt").setAttribute("aria-pressed", S.tgt);
		F2.paint(); F3.paint();
		var W = world(), k = kNow(), o = thing(), vt = P.terminal(W.g, k);
		$("pj-airl").textContent = W.rho ? "Air resistance (air " + sig(W.rho) + " kg/m³ on " + W.name + ")" : "Air resistance (there is no air on the " + W.name + ")";
		$("pj-cards").innerHTML = K.card("Range", sig(fly.R) + " m", k ? "without air " + sig(vac.R) + " m" : "distance along the ground", "blue") + K.card("Greatest height", sig(fly.H) + " m", "after " + sig(fly.tH) + " s", "purple") + K.card("Time in the air", sig(fly.T) + " s", k ? "without air " + sig(vac.T) + " s" : "") + K.card("Speed on landing", sig(fly.vEnd) + " m/s", sig(fly.angEnd) + "° below level", "red") + (k ? K.card("Terminal speed", sig(vt) + " m/s", "drag = weight at this speed", "teal") : "");
		if (!dragging) { if (S.tgt) hits = P.hit(setup(), S.tx, S.ty); say(); work(); }
		paintT(); paintGo(); stage.ask(); st.save();
	}
	function say() {
		var W = world(), o = thing(), k = kNow(), txt = [], vol = Math.PI * Math.pow(o.d, 3) / 6, bu = W.rho * vol / o.m;
		if (S.tgt) { var y = P.heightAt(fly, S.tx), miss = y === null ? null : y - S.ty; txt.push(hits.length ? "To hit the target at " + sig(S.v) + " m/s: " + hits.map(function (a, i) { return "<button type='button' class='tu-btn' data-hit='" + a + "'>" + (hits.length > 1 ? (i ? "high throw " : "low throw ") : "") + sig(a) + "°</button>"; }).join(" or ") : "The target is out of reach at " + sig(S.v) + " m/s. Throw faster or move it closer."); if (miss !== null && Math.abs(miss) < 0.3 + o.d) txt.push("<b style='color:var(--ph-green)'>This throw hits it.</b>"); }
		if (k && bu > 0.1) txt.push("Careful: on " + W.name + " the air is so thick that buoyancy would carry " + (bu >= 1 ? "all" : Math.round(bu * 100) + " %") + " of this ball's weight. This page leaves buoyancy out.");
		if (!txt.length) txt.push(k ? "Dashed line: the same throw without air. The air takes " + Math.round(100 * (1 - fly.R / Math.max(vac.R, 1e-9))) + " % off the range." : "No air here: the path is a perfect parabola and the ball's mass makes no difference.");
		$("pj-say").innerHTML = txt.join(" ");
	}
	$("pj-say").addEventListener("click", function (e) { var b = e.target.closest("[data-hit]"); if (!b) return; S.a = +(+b.dataset.hit).toPrecision(6); t = 0; changed(); remember(); go(); });
	function work() {
		var W = world(), k = kNow(), V = P.vacuum(S.v, S.a, W.g, S.h), g = sig(W.g), a = sig(S.a) + "°", h = sig(S.h), s = K.step, f = K.fr, out = "<h3>" + (k ? "First without air (exact)" : "Step by step") + "</h3>";
		out += s("Sideways speed", "vₓ = v cos θ = " + sig(S.v) + " × cos " + a, sig(V.vx) + " m/s") + s("Upward speed", "vᵧ = v sin θ = " + sig(S.v) + " × sin " + a, sig(V.vy) + " m/s");
		out += s("Time to the top", "t = " + f("vᵧ", "g") + " = " + f(sig(V.vy), g), V.vy > 0 ? sig(V.tH) + " s" : "it starts at the top") + s("Greatest height", (S.h ? "H = h + " : "H = ") + f("vᵧ²", "2g") + " = " + (S.h ? h + " + " : "") + f(sig(V.vy) + "²", "2 × " + g), sig(V.H) + " m");
		out += S.h ? s("Time in the air", "T = " + f("vᵧ + " + K.rt("vᵧ² + 2gh"), "g") + " = " + f(sig(V.vy) + " + " + K.rt(sig(V.vy) + "² + 2 × " + g + " × " + h), g), sig(V.T) + " s") : s("Time in the air", "T = " + f("2vᵧ", "g") + " = " + f("2 × " + sig(V.vy), g), sig(V.T) + " s");
		out += s("Range", "R = vₓ T = " + sig(V.vx) + " × " + sig(V.T), sig(V.R) + " m") + s("Speed on landing", "v = " + K.rt("v² + 2gh") + " = " + K.rt(sig(S.v) + "² + 2 × " + g + " × " + h), sig(V.vEnd) + " m/s");
		if (k) { var o = thing(), A = Math.PI * o.d * o.d / 4, F0 = 0.5 * W.rho * o.cd * A * S.v * S.v; out += "<h3 style='margin-top:1em'>Now with air</h3>" + s("Front area", "A = π(d/2)² with d = " + K.si(o.d, "m"), sig(A * 1e4) + " cm²") + s("Drag at the start", "F = ½ρC<sub>d</sub>Av² = ½ × " + sig(W.rho) + " × " + sig(o.cd) + " × " + sig(A) + " × " + sig(S.v) + "²", K.si(F0, "N")) + s("Compared with its weight", "mg = " + sig(o.m) + " × " + g + " = " + K.si(o.m * W.g, "N"), sig(F0 / (o.m * W.g), 2) + " × the weight") + s("Terminal speed", K.rt(f("2mg", "ρC<sub>d</sub>A")), sig(P.terminal(W.g, k)) + " m/s") + s("The flight", "worked out in " + (fly.pts.length - 1).toLocaleString("en-US") + " small steps", "R = " + sig(fly.R) + " m"); }
		$("pj-work").innerHTML = out;
	}

	/* ---------- graphs ---------- */
	var G = null, GR = [["y", "Height"], ["x", "Distance"], ["v", "Speeds"], ["e", "Energy"]];
	function graph() {
		var C = K.pal(), p = fly.pts, step = Math.max(1, Math.floor(p.length / 400)), q = p.filter(function (o, i) { return i % step === 0 || i === p.length - 1; }), W = world(), m = thing().m, o = { xl: "time (s)", cursor: t, x0: 0, aspect: 1.7, min: 220, max: 340 }, at = fly.at(t), ser = function (f, col, name, dash) { return { pts: q.map(function (z) { return [z.t, f(z)]; }), col: col, name: name, dash: dash }; }, note = "";
		if (S.graph === "y") { o.yl = "height (m)"; o.series = [ser(function (z) { return z.y; }, C.blue)]; o.marks = [{ x: t, y: at.y, col: C.blue }]; note = "At " + sig(t) + " s the ball is " + sig(at.y) + " m up. The slope of this graph is the vertical speed: flat at the top."; }
		else if (S.graph === "x") { o.yl = "distance (m)"; o.series = [ser(function (z) { return z.x; }, C.blue)]; o.marks = [{ x: t, y: at.x, col: C.blue }]; note = fly.k ? "The line bends over: the air slows the sideways motion." : "A straight line: the sideways speed never changes."; }
		else if (S.graph === "v") { o.yl = "speed (m/s)"; o.series = [ser(function (z) { return z.vx; }, C.orange, "sideways", [6, 4]), ser(function (z) { return z.vy; }, C.green, "upward"), ser(function (z) { return Math.hypot(z.vx, z.vy); }, C.red, "total")]; o.marks = [{ x: t, y: at.v, col: C.red }]; note = fly.k ? "Gravity still pulls the upward speed down, but the air now changes both parts." : "The upward speed falls in a straight line with slope −g = −" + sig(W.g) + " m/s²."; }
		else { o.yl = "energy (J)"; o.y0 = 0; o.series = [ser(function (z) { return m * W.g * z.y; }, C.green, "height"), ser(function (z) { return m * (z.vx * z.vx + z.vy * z.vy) / 2; }, C.orange, "motion", [6, 4]), ser(function (z) { return m * W.g * z.y + m * (z.vx * z.vx + z.vy * z.vy) / 2; }, C.blue, "total")]; o.marks = [{ x: t, y: m * W.g * at.y + m * at.v * at.v / 2, col: C.blue }]; note = fly.k ? "The total drops: the ball gives energy to the air as heat and moving air." : "Height energy mgh and motion energy ½mv² swap; the total stays the same."; }
		G = K.chart($("pj-g"), o); $("pj-gn").textContent = note;
	}
	K.choice($("pj-gsel"), GR, function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	var gsc = function (p) { t = K.clamp(G.ix(p.x), 0, fly.T); playing = false; paintGo(); paintT(); stage.ask(); }; K.pointer($("pj-g"), { hit: function (p) { return G && p.x > G.L - 8 ? { cursor: "ew-resize" } : null; }, down: function (h, p) { gsc(p); }, move: function (h, p) { gsc(p); } });
	window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	function get(k) { return S[k]; } function set(k, v) { S[k] = v; changed(); }
	var F = K.fields($("pj-f1"), [{ k: "v", label: "Speed", unit: "m/s", min: 1, max: 100, step: 0.5, hardMin: 0.1, hardMax: 2000 }, { k: "a", label: "Angle", unit: "°", min: 0, max: 90, step: 0.5, hardMin: -90, hardMax: 90 }, { k: "h", label: "Starting height", unit: "m", min: 0, max: 50, step: 0.1, hardMax: 10000 },
		{ k: "g", label: "Gravity g", unit: "m/s²", min: 0.1, max: 30, step: 0.01, hardMin: 0.01, hardMax: 500, only: function () { return S.w === "custom"; } }, { k: "rho", label: "Air density", unit: "kg/m³", min: 0, max: 10, step: 0.005, hardMax: 1000, only: function () { return S.w === "custom"; } }], get, set);
	var F2 = K.fields($("pj-f2"), [{ k: "m", label: "Mass", unit: "kg", min: 0.001, max: 100, log: true, hardMin: 0.0001, hardMax: 1e5, only: cus }, { k: "d", label: "Diameter", unit: "m", min: 0.005, max: 2, log: true, hardMin: 0.001, hardMax: 20, only: cus }, { k: "cd", label: "Drag coefficient", unit: "", min: 0, max: 1.5, step: 0.01, hardMax: 5, only: cus }], get, set);
	var F3 = K.fields($("pj-f3"), [{ k: "tx", label: "Target distance", unit: "m", min: 1, max: 200, step: 0.5, hardMin: 0.1, hardMax: 1e6, only: function () { return S.tgt; } }, { k: "ty", label: "Target height", unit: "m", min: 0, max: 50, step: 0.1, hardMax: 1e5, only: function () { return S.tgt; } }], get, set);
	function cus() { return S.th === "custom"; }
	var wsel = K.choice($("pj-world"), P.WORLDS.map(function (w) { return [w.id, w.name.replace(" (cloud tops)", ""), w.id === "custom" ? "Set gravity and air yourself" : "g = " + w.g + " m/s², air " + w.rho + " kg/m³"]; }), function () { return S.w; }, function (v) { if (v === "custom" && S.w !== "custom") { var w = world(); S.g = w.g; S.rho = w.rho; } S.w = v; changed(); });
	$("pj-thing").innerHTML = P.THINGS.map(function (o) { return "<option value='" + o.id + "'>" + o.name + (o.id === "custom" ? "" : " · " + K.si(o.m * 1000, "g").replace(" kg", " kg")) + "</option>"; }).join("");
	$("pj-thing").addEventListener("change", function () { if (this.value === "custom") { var o = thing(); S.m = o.m; S.d = o.d; S.cd = o.cd; } S.th = this.value; changed(); });
	$("pj-air").addEventListener("change", function () { S.air = this.checked; changed(); });
	$("pj-vec").addEventListener("click", function () { S.vec = !S.vec; if (S.vec && !t) t = fly.T * 0.35; changed(); });
	$("pj-tgt").addEventListener("click", function () { S.tgt = !S.tgt; if (S.tgt && (S.tx > fly.R * 2 || S.tx < fly.R * 0.2)) { S.tx = +(fly.R * 0.8).toPrecision(2) || 1; S.ty = 0; } changed(); });
	$("pj-best").addEventListener("click", function () { best = P.bestAngle(setup()); S.a = Math.round(best * 10) / 10; t = 0; changed(); K.toast("Furthest at " + sig(best) + "°: " + sig(fly.R) + " m"); remember(); go(); });
	$("pj-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this throw"); });
	$("pj-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; old = []; t = 0; changed(); });
	K.fullBtn($("pj-full"), wrap);
	var EX = [["goal", "Goal kick", { v: 28, a: 40, h: 0, w: "earth", air: true, th: "football", tgt: false }], ["cliff", "Off a cliff", { v: 15, a: 0, h: 45, w: "earth", air: false, th: "shot", tgt: false }], ["shot", "Shot put", { v: 14, a: 38, h: 2.1, w: "earth", air: true, th: "shot", tgt: false }], ["moon", "Golf on the Moon", { v: 45, a: 30, h: 0, w: "moon", air: true, th: "golf", tgt: false }], ["pp", "Table tennis ball", { v: 20, a: 40, h: 1, w: "earth", air: true, th: "pingpong", tgt: false }], ["hoop", "Free throw", { v: 9.2, a: 52, h: 2.1, w: "earth", air: false, th: "basket", tgt: true, tx: 4.19, ty: 3.05 }], ["up", "Straight up", { v: 20, a: 90, h: 0, w: "earth", air: false, th: "tennis", tgt: false }]];
	K.choice($("pj-ex"), EX, function () { return ""; }, function (v) { var e = EX.filter(function (q) { return q[0] === v; })[0]; for (var k in e[2]) S[k] = e[2][k]; old = []; lastKey = ""; t = 0; playing = false; changed(); remember(); go(); });

	/* ---------- questions ---------- */
	function ask(q, a, unit, work, set2) { return { q: q, a: a, unit: unit, work: work, show: function () { S.w = "earth"; S.air = false; S.th = "shot"; S.tgt = false; for (var k in set2) S[k] = set2[k]; old = []; t = 0; changed(); go(); } }; }
	K.quiz($("pj-quiz"), [
		function () { var h = K.pick([5, 10, 20, 45, 80]), v = K.pick([4, 8, 12, 15]), T = Math.sqrt(2 * h / 9.81); return ask("A ball rolls off a " + h + " m high cliff at " + v + " m/s, going level. How long does it take to reach the ground? (g = 9.81 m/s², no air)", T, "s", "t = √(2h/g) = √(2 × " + h + " / 9.81) = " + sig(T) + " s. The sideways speed plays no part.", { v: v, a: 0, h: h }); },
		function () { var h = K.pick([5, 20, 45]), v = K.pick([6, 10, 14]), T = Math.sqrt(2 * h / 9.81); return ask("A stone is thrown level at " + v + " m/s from a " + h + " m tower. How far from the foot of the tower does it land? (no air)", v * T, "m", "Time to fall t = √(2h/g) = " + sig(T) + " s, then x = v t = " + v + " × " + sig(T) + " = " + sig(v * T) + " m.", { v: v, a: 0, h: h }); },
		function () { var v = K.pick([10, 20, 25, 30]), a = K.pick([30, 45, 60]), V = P.vacuum(v, a, 9.81, 0); return ask("A ball is kicked from level ground at " + v + " m/s, " + a + "° above the ground. How far away does it land? (no air)", V.R, "m", "R = v² sin 2θ / g = " + v + "² × sin " + 2 * a + "° / 9.81 = " + sig(V.R) + " m.", { v: v, a: a, h: 0 }); },
		function () { var v = K.pick([12, 18, 24]), a = K.pick([30, 45, 60, 90]), V = P.vacuum(v, a, 9.81, 0); return ask("A ball leaves the ground at " + v + " m/s, " + a + "° up. What is its greatest height? (no air)", V.H, "m", "vᵧ = " + v + " × sin " + a + "° = " + sig(V.vy) + " m/s, H = vᵧ²/(2g) = " + sig(V.H) + " m.", { v: v, a: a, h: 0 }); }]);

	if (/[?&]/.test(location.search) && st.linked) $("pj-hint").hidden = true;
	solve(); if (S.vec) t = fly.T * 0.35; changed();
	window.MESProjDebug = { S: S, step: step, get fly() { return fly; }, get t() { return t; }, set: function (o) { for (var k in o) S[k] = o[k]; changed(); }, go: go, geo: geo };
})();
