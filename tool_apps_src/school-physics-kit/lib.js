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
