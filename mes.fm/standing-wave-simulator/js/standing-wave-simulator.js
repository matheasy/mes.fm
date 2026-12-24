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

/* MESWave: standing waves on a string (fixed ends) and in air pipes (open-open, closed-open). SI units.
   Driven picture = the exact steady state of a slightly damped wave shaken at the left end: K = k - iα, string and open pipe (pressure) sin K(L-x) / sin KL, pipe closed at the right (pressure) cos K(L-x) / cos KL. */
(function (g) {
	"use strict";
	var M = {}; M.KIND = { string: "String", open: "Pipe, both ends open", closed: "Pipe, one end closed" };
	M.vString = function (F, mu) { return Math.sqrt(F / mu); };
	M.vAir = function (C) { return 331.3 * Math.sqrt(1 + C / 273.15); };
	M.leff = function (kind, L, r) { return kind === "string" ? L : L + 0.6 * (r || 0) * (kind === "open" ? 2 : 1); };   // end correction 0.6 r for each open end
	M.harm = function (kind, i) { return kind === "closed" ? 2 * i - 1 : i; };   // the i-th possible one is harmonic number ...
	M.freq = function (kind, i, v, L) { return kind === "closed" ? (2 * i - 1) * v / (4 * L) : i * v / (2 * L); };
	M.near = function (kind, f, v, L) { var i = kind === "closed" ? Math.round((f * 4 * L / v + 1) / 2) : Math.round(f * 2 * L / v); return Math.max(1, i); };
	/* where it stands still / moves most, as fractions of the length. what = "move" (string or air movement) or "press" (air pressure) */
	M.nodes = function (kind, i, what) { var a = [], b = [], j, q; if (kind === "closed") { q = 2 * i - 1; for (j = 0; j <= q; j++) (((q - j) % 2 === 0) ? a : b).push(j / q); }   // from the closed right end (movement node) back to the open left end
		else { for (j = 0; j <= 2 * i; j++) ((j % 2 === 0) ? a : b).push(j / (2 * i)); if (kind === "open") { q = a; a = b; b = q; } }
		return what === "press" ? { n: b, a: a } : { n: a, a: b }; };
	function sinc(a, b) { return [Math.sin(a) * Math.cosh(b), Math.cos(a) * Math.sinh(b)]; } function cosc(a, b) { return [Math.cos(a) * Math.cosh(b), -Math.sin(a) * Math.sinh(b)]; } function div(p, q) { var d = q[0] * q[0] + q[1] * q[1]; return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]; }
	/* complex amplitude at fraction u of the length; ph = kL, al = αL; what as above. The movement in a pipe follows the slope of the pressure. */
	M.amp = function (kind, what, ph, al, u) { var a = ph * (1 - u), b = -al * (1 - u), slope = kind !== "string" && what !== "press"; if (kind === "closed") return div(slope ? sinc(a, b) : cosc(a, b), cosc(ph, -al)); return div(slope ? cosc(a, b) : sinc(a, b), sinc(ph, -al)); };
	/* the biggest swing along the length: 1 / |sin KL| or 1 / |cos KL| */
	M.gain = function (kind, ph, al) { var d = kind === "closed" ? cosc(ph, -al) : sinc(ph, -al); return 1 / Math.hypot(d[0], d[1]); };
	var NN = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
	M.note = function (f) { if (!(f > 15 && f < 20000)) return null; var m = 69 + 12 * Math.log2(f / 440), r = Math.round(m); return { name: NN[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1), cents: Math.round((m - r) * 100) }; };
	M.pluck = function (p, n) { return 2 * Math.sin(n * Math.PI * p) / (n * n * Math.PI * Math.PI * p * (1 - p)); };   // harmonics of a string pulled to height 1 at fraction p
	if (typeof module !== "undefined" && module.exports) module.exports = M; else g.MESWave = M;
})(typeof window !== "undefined" ? window : this);

/* MES Standing Wave Simulator (mes.fm/standing-wave-simulator). Waves = MESWave (lib.js), page helpers = MESKit. State: metres, newtons, grams per metre, °C, centimetres (pipe radius), hertz. */
(function () {
	"use strict";
	var W = window.MESWave, K = window.MESKit, root = document.getElementById("sw"); if (!W || !root) return;
	var $ = K.$, sig = K.sig, AL = 0.04, DEF = { kind: "string", L: 0.648, F: 73.2, mu: 0.401, C: 20, r: 1, f: 659.3, lock: "n", what: "move", two: false, graph: "L" }, st = K.store("mes-swave:v1", DEF, ["kind", "L", "F", "mu", "C", "r", "f", "what", "two"]), S = st.S;
	var LM = { L: [0.005, 100], F: [0.01, 1e5], mu: [0.001, 1e5], C: [-100, 1000], r: [0, 50], f: [0.01, 1e6] }; for (var z in LM) S[z] = K.clamp(S[z], LM[z][0], LM[z][1]); if (!W.KIND[S.kind]) S.kind = "string"; if (S.what !== "press") S.what = "move";
	var th = 0, run = true, drag = null, view = null, geo = {}, ac = null, osc = null, vol = null;
	function str() { return S.kind === "string"; } function wh() { return str() ? "move" : S.what; } function V() { return str() ? W.vString(S.F, S.mu / 1000) : W.vAir(S.C); } function Le() { return W.leff(S.kind, S.L, S.r / 100); } function fi(i) { return W.freq(S.kind, i, V(), Le()); } function idx() { return W.near(S.kind, S.f, V(), Le()); } function on() { return Math.abs(S.f / fi(idx()) - 1) < 0.004; } function ph(f) { return 2 * Math.PI * (f || S.f) / V() * Le(); } function nh(i) { return W.harm(S.kind, i); }

	/* ---------- picture ---------- */
	var cv = $("sw-c"), wrap = $("sw-wrap");
	function draw(c, w, h, P) {
		c.fillStyle = P.bg; c.fillRect(0, 0, w, h); if (!view || !drag) view = { L: S.L, fm: Math.max(fi(S.kind === "closed" ? 5 : 8) * 1.06, S.f * 1.1) };
		var small = w < 560, top = 58, sh = h < 330 ? 76 : 104, by = h - sh, x0 = 46, pw = w - x0 - (small ? 40 : 90), s = pw / view.L, x1 = x0 + Math.min(S.L * s, w - x0 - 14), cy = (top + by) / 2 + 2, A = Math.min((by - top) / 2 - 18, str() ? 150 : 84), n = 220, i, u, p = ph(), g = W.gain(S.kind, p, AL), gm = 1 / Math.sinh(AL), sc = A * Math.pow(Math.min(1, g / gm), 0.6) / g, co = Math.cos(th), si = Math.sin(th), q, X = function (u) { return x0 + (x1 - x0) * u; };
		function val(a) { return a[0] * co - a[1] * si; } var tot = []; for (i = 0; i <= n; i++) tot.push(W.amp(S.kind, wh(), p, AL, i / n));
		/* pipe with its air */
		if (!str()) {
			var R = Math.min(A + 12, (by - top) / 2 - 4); c.fillStyle = P.dark ? "#182233" : "#eaf1f9"; c.fillRect(x0, cy - R, x1 - x0, 2 * R); K.line(c, x0, cy - R, x1, cy - R, P.ink, 4); K.line(c, x0, cy + R, x1, cy + R, P.ink, 4); if (S.kind === "closed") K.line(c, x1, cy - R - 2, x1, cy + R + 2, P.ink, 8);
			var step = small ? 13 : 15, cols = Math.floor((x1 - x0) / step), rows = Math.floor(2 * R / 14), mv = step * 1.5 * Math.pow(Math.min(1, g / gm), 0.6) / g; for (i = 0; i < cols; i++) { u = (i + 0.5) / cols; q = val(W.amp(S.kind, "move", p, AL, u)) * mv; for (var j = 0; j < rows; j++) { var jx = ((i * 73 + j * 151) % 17 - 8) * 0.35, dx = X(u) + jx + q; if (dx > x0 + 2 && (S.kind === "open" || dx < x1 - 4)) K.dot(c, dx, cy - R + (j + 0.5) * 2 * R / rows, 2.1, P.dark ? "#5f7ea6" : "#8aa6c6"); } }
			var sp = 4 * co; c.fillStyle = P.orange; c.beginPath(); c.moveTo(x0 - 30, cy - 10); c.lineTo(x0 - 22, cy - 10); c.lineTo(x0 - 10 + sp, cy - 24); c.lineTo(x0 - 10 + sp, cy + 24); c.lineTo(x0 - 22, cy + 10); c.lineTo(x0 - 30, cy + 10); c.closePath(); c.fill();
		} else { K.line(c, x1, cy - 26, x1, cy + 26, P.ink, 7); var b = val(tot[0]) * sc; c.fillStyle = P.orange; c.fillRect(x0 - 16, cy + b - 13, 14, 26); K.line(c, x0 - 9, cy - 32, x0 - 9, cy + 32, P.mut, 1.5, [3, 4]); }
		K.line(c, x0, cy, x1, cy, P.axis, 1, [4, 5]);
		/* envelope */
		c.beginPath(); for (i = 0; i <= n; i++) c.lineTo(X(i / n), cy - Math.hypot(tot[i][0], tot[i][1]) * sc); for (i = n; i >= 0; i--) c.lineTo(X(i / n), cy + Math.hypot(tot[i][0], tot[i][1]) * sc); c.closePath(); c.globalAlpha = 0.14; c.fillStyle = P.blue; c.fill(); c.globalAlpha = 1;
		function curve(f, col, wd, dash) { c.beginPath(); for (var k = 0; k <= n; k++) c.lineTo(X(k / n), cy - f(k) * sc); c.strokeStyle = col; c.lineWidth = wd; c.lineJoin = "round"; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); }
		/* the wave going right: e^(-iKx) / (1 ∓ e^(-2iKL)), the one going left is the rest */
		if (S.two) { var sg = S.kind === "closed" ? 1 : -1, e2 = Math.exp(-2 * AL), dr = 1 + sg * e2 * Math.cos(2 * p), di = -sg * e2 * Math.sin(2 * p), dd = dr * dr + di * di, rt = []; for (i = 0; i <= n; i++) { u = i / n; var e1 = Math.exp(-AL * u), a = e1 * Math.cos(p * u), d = -e1 * Math.sin(p * u), re = (a * dr + d * di) / dd, ig = (d * dr - a * di) / dd; if (!str() && wh() === "move") { var t0 = re, m = S.kind === "closed" ? -1 : 1; re = -ig * m; ig = t0 * m; } rt.push([re, ig]); } curve(function (k) { return val(rt[k]); }, P.red, 2, [7, 5]); curve(function (k) { return val(tot[k]) - val(rt[k]); }, P.green, 2, [7, 5]); K.tag(c, "going right →", x0 + 4, by - 12, P.red, P, "left", 12); K.tag(c, "← going left", x1 - 4, by - 12, P.green, P, "right", 12); }
		curve(function (k) { return val(tot[k]); }, P.blue, str() ? 4.5 : 3);
		if (on() && !S.two) { var N = W.nodes(S.kind, idx(), wh()), few = N.n.length + N.a.length < (small ? 9 : 16); N.n.forEach(function (u2) { K.dot(c, X(u2), cy, 4.5, P.purple); if (few) K.tag(c, "N", X(u2), cy + 19, P.purple, P, "center", 12); }); if (few) N.a.forEach(function (u2) { K.tag(c, "A", X(u2), cy - A - 9 < top ? top : cy - A - 9, P.orange, P, "center", 12); }); }
		K.handle(c, x1, cy, P.green, P, drag === "L"); K.tag(c, sig(S.L >= 1 ? S.L : S.L * 100) + (S.L >= 1 ? " m" : " cm"), x1, cy + (str() ? 40 : Math.min(R - 12, 40)), P.green, P, "center", 12); geo = { L: { x: x1, y: cy } };
		/* frequency line with the answer of the string / air */
		var fx0 = 16, fx1 = w - 16, FX = function (f) { return fx0 + (fx1 - fx0) * f / view.fm; }, yb = h - 24, yt = by + 16, FY = function (f) { return yb - (yb - yt) * Math.pow(W.gain(S.kind, ph(f), AL) / gm, 0.7); }; c.fillStyle = P.dark ? "#0b1018" : "#eef2f7"; c.fillRect(0, by, w, sh); K.line(c, fx0, yb, fx1, yb, P.axis, 1.4); K.ticks(0, view.fm, small ? 4 : 8).forEach(function (f) { if (FX(f) > fx1 - 30) return; K.text(c, sig(f, 4) + (f ? "" : " Hz"), FX(f), yb + 12, 11, P.mut, f ? "center" : "left"); });
		c.beginPath(); c.moveTo(fx0, yb); var M = Math.min(900, Math.round(w * 1.5)); for (i = 1; i <= M; i++) c.lineTo(FX(view.fm * i / M), FY(view.fm * i / M)); c.lineTo(fx1, yb); c.closePath(); c.globalAlpha = 0.2; c.fillStyle = P.teal; c.fill(); c.globalAlpha = 1; c.strokeStyle = P.teal; c.lineWidth = 1.8; c.stroke();
		for (i = 1; fi(i) < view.fm; i++) if (i < 13) K.text(c, String(nh(i)), FX(fi(i)), by + 9, 12, P.teal, "center", 700); var hx = FX(S.f), hy = FY(S.f); K.line(c, hx, by + 14, hx, yb, P.red, 1.3, [3, 4]); K.handle(c, hx, hy, P.red, P, drag === "f"); K.tag(c, sig(S.f, 4) + " Hz", hx + (hx > w - 110 ? -14 : 14), Math.max(by + 24, hy), P.red, P, hx > w - 110 ? "right" : "left", 12.5); geo.f = { x: hx, y: hy }; geo.by = by; geo.fx = [fx0, fx1]; geo.x0 = x0; geo.s = s;
	}
	var stage = K.stage(cv, { aspect: 1.9, aspectS: 0.95, min: 320, draw: draw });
	K.pointer(cv, {
		hit: function (p) { if (!geo.f) return null; if (p.y > geo.by) return { k: "f", cursor: "ew-resize" }; return Math.hypot(p.x - geo.L.x, p.y - geo.L.y) < (p.touch ? 30 : 17) ? { k: "L", cursor: "ew-resize" } : null; },
		down: function (h, p) { drag = h.k; if (h.k === "f") at(h, p); stage.ask(); }, move: at, up: function () { drag = null; changed(); } });
	function at(h, p) { if (h.k === "f") { var f = K.clamp((p.x - geo.fx[0]) / (geo.fx[1] - geo.fx[0]) * view.fm, view.fm * 0.004, view.fm), px = view.fm / (geo.fx[1] - geo.fx[0]), g = fi(W.near(S.kind, f, V(), Le())), q = K.niceStep(view.fm, 400); S.f = Math.abs(f - g) < 7 * px ? g : Math.max(q, +(Math.round(f / q) * q).toPrecision(8)); changed(); } else { var d = K.niceStep(view.L, 200); setL(Math.max(d, +(Math.round((p.x - geo.x0) / geo.s / d) * d).toPrecision(8))); } }
	function keep(fn) { var i = idx(), o = on(); fn(); if (S.lock === "n" && o) S.f = fi(i); changed(); } function setL(L) { keep(function () { S.L = K.clamp(L, 0.005, 100); }); }
	cv.addEventListener("keydown", function (e) { if (e.ctrlKey || e.metaKey || e.altKey) return; var i = idx(); if (e.key === "ArrowRight" || e.key === "ArrowLeft") S.f = Math.max(0.01, S.f * (1 + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 0.05 : 0.005))); else if (e.key === "ArrowUp") S.f = fi(on() || S.f > fi(i) ? i + 1 : i); else if (e.key === "ArrowDown") S.f = fi(Math.max(1, i - 1)); else if (e.key === " ") { $("sw-play").click(); e.preventDefault(); return; } else return; e.preventDefault(); changed(); });

	/* ---------- motion and sound ---------- */
	var loop = K.loop(function (dt) { if (!run) { loop.stop(); return; } th += dt * 2 * Math.PI * 0.7; stage.draw(); });
	$("sw-play").addEventListener("click", function () { run = !run; this.textContent = run ? "❚❚" : "▶"; this.setAttribute("aria-label", run ? "Pause" : "Play"); if (run) loop.start(); });
	function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); return true; } catch (e) { K.toast("No sound in this browser"); return false; } } function can(f) { if (f >= 20 && f <= 18000) return true; K.toast(f < 20 ? "Too low to hear: people hear from about 20 Hz" : "Too high to hear: people hear up to about 20,000 Hz"); return false; }
	/* ears are less sensitive to low notes: a little more level there, never above 0.2 */
	function lev(f) { return K.clamp(0.1 * Math.pow(440 / f, 0.35), 0.03, 0.2); }
	function hush() { if (!osc) return; var o = osc, v = vol; osc = null; v.gain.setTargetAtTime(0, ac.currentTime, 0.02); o.stop(ac.currentTime + 0.15); $("sw-hear").setAttribute("aria-pressed", "false"); }
	$("sw-hear").addEventListener("click", function () { if (osc) { hush(); return; } if (!can(S.f) || !audio()) return; osc = ac.createOscillator(); vol = ac.createGain(); osc.frequency.value = S.f; vol.gain.value = 0; vol.gain.setTargetAtTime(lev(S.f), ac.currentTime, 0.03); osc.connect(vol).connect(ac.destination); osc.start(); this.setAttribute("aria-pressed", "true"); }); document.addEventListener("visibilitychange", function () { if (document.hidden) hush(); }); window.addEventListener("pagehide", hush);
	$("sw-pluck").addEventListener("click", function () { var f1 = fi(1); if (!can(f1) || !audio()) return; hush(); var t = ac.currentTime, long = str() ? 2.6 : 1.4; for (var i = 1; i <= 12; i++) { var f = fi(i), h = nh(i), a = str() ? Math.abs(W.pluck(0.18, i)) : 0.7 / Math.pow(h, 1.5); if (f > 16000 || a < 0.002) continue; var o = ac.createOscillator(), g = ac.createGain(), d = str() ? long / Math.sqrt(i) : long; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * lev(f1) * 1.2, t + (str() ? 0.004 : 0.06)); if (str()) g.gain.exponentialRampToValueAtTime(0.0002, t + d); else { g.gain.setValueAtTime(a * lev(f1) * 1.2, t + long - 0.25); g.gain.linearRampToValueAtTime(0, t + long); } o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.05); } });

	/* ---------- numbers ---------- */
	function m(v) { return v >= 1 ? sig(v) + " m" : v >= 0.01 ? sig(v * 100) + " cm" : sig(v * 1000) + " mm"; } function note(f) { var n = W.note(f); return n ? n.name + (n.cents ? " " + (n.cents > 0 ? "+" : "−") + Math.abs(n.cents) + " cents" : "") : f < 20 ? "too low to hear" : "very high"; } function nm(i) { return nh(i) === 1 ? "Fundamental" : "Harmonic " + nh(i); }
	function changed() {
		if (osc) { if (S.f >= 20 && S.f <= 18000) { osc.frequency.setTargetAtTime(S.f, ac.currentTime, 0.02); vol.gain.setTargetAtTime(lev(S.f), ac.currentTime, 0.03); } else hush(); } var i = idx(), o = on(), v = V(), l = v / S.f; Fs.paint(); kS.paint(); wS.paint(); lS.paint(); eS.paint(); $("sw-wbox").hidden = str(); $("sw-two").setAttribute("aria-pressed", S.two); $("sw-pluck").textContent = str() ? "Pluck" : "Blow";
		$("sw-cards").innerHTML = K.card("Frequency", sig(S.f, 4) + " Hz", note(S.f), "red") + K.card("Wavelength", m(l), "half of it: " + m(l / 2), "blue") + K.card("Wave speed", sig(v) + " m/s", str() ? "along the string" : "sound in air", "teal") + K.card("Pattern", o ? nm(i) : "does not fit", o ? "time for one swing " + K.si(1 / S.f, "s") : "nearest: " + sig(fi(i), 4) + " Hz", "purple");
		var N = W.nodes(S.kind, i, wh()), q = ph() / (Math.PI / 2); $("sw-say").textContent = o ? (str() ? "It fits: " + i + (i > 1 ? " loops" : " loop") + ", " + N.n.length + " nodes (N) and " + N.a.length + " antinode" + (N.a.length > 1 ? "s" : "") + " (A)." : "It fits: " + nh(i) + (S.kind === "closed" ? " quarter" : " half") + (nh(i) > 1 ? " wavelengths" : S.kind === "closed" ? " of a wavelength" : " a wavelength") + " in the pipe.") : (str() ? "The string" : "The pipe") + " holds " + sig(q / 4) + " wavelengths. The waves that bounce back do not line up, so the swing stays small.";
		work(i, v); tab(i, o); graph(); stage.ask(); st.save();
	}
	function work(i, v) {
		var fr = K.fr, s = K.step, c = S.kind === "closed", L = Le(), n = nh(i); $("sw-work").innerHTML = "<h3>Step by step</h3>" + (str() ? s("Wave speed", "v = √(T ÷ μ) = " + K.rt(sig(S.F) + " ÷ " + sig(S.mu / 1000)), sig(v) + " m/s") : s("Speed of sound", "331.3 × " + K.rt("1 + " + sig(S.C) + " ÷ 273.15"), sig(v) + " m/s") + (S.r > 0 ? s("End correction", sig(S.L) + " + " + (c ? "" : "2 × ") + "0.6 × " + sig(S.r / 100), "L = " + sig(L, 4) + " m") : "")) + s("Longest wave that fits", c ? "λ₁ = 4L = 4 × " + sig(L, 4) : "λ₁ = 2L = 2 × " + sig(L, 4), m((c ? 4 : 2) * L)) + s("Fundamental", "f₁ = v ÷ λ₁ = " + fr(sig(v), sig((c ? 4 : 2) * L)), sig(fi(1), 4) + " Hz") + (n > 1 ? s("Harmonic " + n, n + " × " + sig(fi(1), 4), sig(fi(i), 4) + " Hz") : "") + s("Your wavelength", "λ = v ÷ f = " + fr(sig(v), sig(S.f, 4)), m(v / S.f)) + s("Node to node", "λ ÷ 2", m(v / S.f / 2));
	}
	function tab(i, o) { var h = ""; for (var j = 1; j <= 6; j++) h += "<tr" + (o && j === i ? " class='on'" : "") + "><td><button type='button' data-i='" + j + "'>" + nh(j) + "</button></td><td>" + sig(fi(j), 4) + " Hz</td><td>" + m(V() / fi(j)) + "</td><td>" + note(fi(j)) + "</td></tr>"; $("sw-tab").innerHTML = "<table class='ph-table'><thead><tr><th>Harmonic</th><th>Frequency</th><th>Wavelength</th><th>Note</th></tr></thead><tbody>" + h + "</tbody></table>"; $("sw-tn").textContent = S.kind === "closed" ? "Only odd harmonics fit when one end is closed." : "Every whole number fits. 100 cents is one key on a piano."; }
	$("sw-tab").addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) { S.f = fi(+b.dataset.i); changed(); } });
	var GG = null; function graph() {
		var P = K.pal(), i = idx(), n = nh(i), c = S.kind === "closed" ? 4 : 2, v = V(), ec = Le() - S.L, a = [], k, xm, o; if (S.graph === "L") { xm = Math.max(S.L * 2, 0.02); for (k = 4; k <= 200; k++) { var L = xm * k / 200; a.push([L, n * v / (c * (L + ec))]); } o = { xl: "length L (m)", x0: 0, x1: xm, y0: 0, y1: Math.max(4 * fi(i), S.f * 1.2), series: [{ pts: a, col: P.blue }], marks: [{ x: S.L, y: S.f, col: P.red, t: "now" }] }; $("sw-gn").textContent = "Half the length gives " + (ec > 0.01 * S.L ? "about " : "") + "twice the frequency. Drag on the graph to change the length."; }
		else { xm = 2 / Le(); o = { xl: "1 ÷ L (per metre" + (ec ? ", end correction included)" : ")"), x0: 0, x1: xm, y0: 0, series: [{ pts: [[0, 0], [xm, n * v / c * xm]], col: P.blue }], marks: [{ x: 1 / Le(), y: S.f, col: P.red, t: "now" }] }; $("sw-gn").textContent = "A straight line through zero. Its slope is " + (n === 1 ? "" : n + " × ") + "v ÷ " + c + " = " + sig(n * v / c) + " m/s, so this graph is how you measure the wave speed."; }
		o.yl = "frequency (Hz), " + nm(i).toLowerCase(); o.aspect = 1.6; o.min = 220; o.max = 320; GG = K.chart($("sw-g"), o);
	}
	K.pointer($("sw-g"), { hit: function (p) { return GG && S.graph === "L" && p.x > GG.L + 4 && p.y < GG.B ? { cursor: "ew-resize" } : null; }, down: function () {}, move: function (h, p) { setL(+K.clamp(GG.ix(p.x), 0.005, 100).toPrecision(3)); }, up: function (h, p, tap) { if (tap) setL(+K.clamp(GG.ix(p.x), 0.005, 100).toPrecision(3)); } }); window.addEventListener("resize", graph); K.onTheme(graph);

	/* ---------- controls ---------- */
	var Fs = K.fields($("sw-f"), [{ k: "f", label: "Frequency", unit: "Hz", min: 1, max: 10000, log: true, hardMin: 0.01, hardMax: 1e6 }, { k: "L", label: "Length", unit: "m", min: 0.02, max: 5, log: true, hardMin: 0.005, hardMax: 100 }, { k: "F", label: "Tension", unit: "N", min: 0.5, max: 500, log: true, hardMin: 0.01, hardMax: 1e5, only: str }, { k: "mu", label: "Mass of 1 metre", unit: "g", min: 0.1, max: 100, log: true, hardMin: 0.001, hardMax: 1e5, only: str }, { k: "C", label: "Air temperature", unit: "°C", min: -20, max: 50, step: 1, hardMin: -100, hardMax: 1000, only: function () { return !str(); } }, { k: "r", label: "Pipe radius", unit: "cm", min: 0, max: 5, step: 0.1, hardMin: 0, hardMax: 50, only: function () { return !str(); }, note: "0 = no end correction" }], function (k) { return S[k]; }, function (k, v) { if (k === "f") { S.f = v; changed(); } else keep(function () { S[k] = v; }); });
	var kS = K.choice($("sw-kind"), Object.keys(W.KIND).map(function (k) { return [k, W.KIND[k]]; }), function () { return S.kind; }, function (k) { var i = idx(); S.kind = k; S.f = fi(Math.min(i, 5)); changed(); }), wS = K.choice($("sw-what"), [["move", "How the air moves"], ["press", "Air pressure"]], function () { return S.what; }, function (v) { S.what = v; changed(); }), lS = K.choice($("sw-lock"), [["n", "The same pattern"], ["f", "The same frequency"]], function () { return S.lock; }, function (v) { S.lock = v; changed(); });
	var EX = [["e1", "Guitar, top E", { kind: "string", L: 0.648, F: 73.2, mu: 0.401 }, 1], ["e6", "Guitar, low E", { kind: "string", L: 0.648, F: 77.8, mu: 6.82 }, 1], ["lab", "Lab string, 3 loops", { kind: "string", L: 1.5, F: 5, mu: 1.5 }, 3], ["fl", "Flute", { kind: "open", L: 0.645, C: 20, r: 0.95 }, 1], ["cl", "Clarinet", { kind: "closed", L: 0.579, C: 20, r: 0.75 }, 1], ["fork", "Tuning fork over a tube", { kind: "closed", L: 0.12, C: 20, r: 1.5, f: 512, lock: "f" }, 0], ["ear", "Your ear canal", { kind: "closed", L: 0.025, C: 37, r: 0.35 }, 1]], cur = "";
	var eS = K.choice($("sw-ex"), EX, function () { return cur; }, function (x) { var e = EX.filter(function (q) { return q[0] === x; })[0]; S.lock = "n"; for (var k in e[2]) S[k] = e[2][k]; if (e[3]) S.f = fi(e[3]); view = null; changed(); if (x === "fork") K.toast("Drag the green dot until the air rings"); });
	K.choice($("sw-gsel"), [["L", "Length"], ["inv", "1 ÷ length"]], function () { return S.graph; }, function (v) { S.graph = v; graph(); st.save(); });
	$("sw-two").addEventListener("click", function () { S.two = !S.two; changed(); }); $("sw-link").addEventListener("click", function () { K.copy(st.link(), "Link copied: it opens this wave"); }); $("sw-reset").addEventListener("click", function () { for (var k in DEF) S[k] = DEF[k]; S.f = fi(2); changed(); }); K.fullBtn($("sw-full"), wrap);

	function sh(o, i) { return function () { for (var k in o) S[k] = o[k]; S.f = fi(i); changed(); }; }
	K.quiz($("sw-quiz"), [
		function () { var L = K.pick([0.5, 0.6, 0.8, 1.2]), v = K.pick([120, 180, 240, 300]), n = K.pick([1, 2, 3]); return { q: "A " + L + " m string carries waves at " + v + " m/s. What is the frequency when it swings in " + n + (n > 1 ? " loops?" : " loop?"), a: n * v / 2 / L, unit: "Hz", work: "λ = 2L/n = " + sig(2 * L / n) + " m, f = v/λ = " + sig(n * v / 2 / L) + " Hz.", show: sh({ kind: "string", L: L, mu: 1, F: v * v / 1000 }, n) }; },
		function () { var L = K.pick([0.17, 0.25, 0.425, 0.85]); return { q: "A pipe " + L * 100 + " cm long is closed at one end. The speed of sound is 340 m/s. What is its lowest frequency? (No end correction.)", a: 340 / 4 / L, unit: "Hz", work: "A quarter of a wavelength fits: λ = 4L = " + sig(4 * L) + " m, f = 340/" + sig(4 * L) + " = " + sig(340 / 4 / L) + " Hz.", show: sh({ kind: "closed", L: L, r: 0, C: +((Math.pow(340 / 331.3, 2) - 1) * 273.15).toFixed(2) }, 1) }; },
		function () { var F = K.pick([40, 60, 80]), mu = K.pick([0.5, 1, 2, 5]), v = W.vString(F, mu / 1000); return { q: "One metre of a string has a mass of " + mu + " g. It is pulled tight with " + F + " N. How fast do waves run along it?", a: v, unit: "m/s", work: "v = √(T/μ) = √(" + F + "/" + mu / 1000 + ") = " + sig(v) + " m/s.", show: sh({ kind: "string", F: F, mu: mu }, 1) }; },
		function () { var d = K.pick([15, 20, 25, 30]), f = K.pick([200, 400, 600]); return { q: "On a string shaken at " + f + " Hz, the nodes are " + d + " cm apart. What is the wave speed?", a: f * 2 * d / 100, unit: "m/s", work: "Node to node is half a wavelength, so λ = " + 2 * d / 100 + " m and v = fλ = " + sig(f * 2 * d / 100) + " m/s.", show: function () { var v = f * 2 * d / 100; sh({ kind: "string", L: 3 * d / 100, mu: 1, F: v * v / 1000 }, 3)(); } }; }]);
	if (!st.linked && !localStorage.getItem("mes-swave:v1")) S.f = fi(2); changed(); if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) $("sw-play").click(); else loop.start();
	window.MESWaveDebug = { S: S, geo: function () { return geo; }, set: function (o) { for (var k in o) S[k] = o[k]; changed(); }, phase: function (t) { th = t; stage.draw(); }, fi: fi };
})();
