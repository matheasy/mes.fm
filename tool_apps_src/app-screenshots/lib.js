/* MES App Store Screenshot Maker: pure layout, colour and project maths (no DOM). node: tool_apps_src/app-screenshots-tests.js */
(function (root) {
	"use strict";

	/* ---------- output sizes (px), checked 2026-12-18 against Apple's and Google's help pages ---------- */
	var SIZES = [
		{ id: "ios69", label: "iPhone 6.9\"", w: 1320, h: 2868, store: "App Store", note: "Required for iPhone apps (also covers 6.7\" and 6.5\")." },
		{ id: "ios65", label: "iPhone 6.5\"", w: 1284, h: 2778, store: "App Store", note: "Older required size; still accepted." },
		{ id: "ipad13", label: "iPad 13\"", w: 2064, h: 2752, store: "App Store", note: "Required when the app runs on iPad." },
		{ id: "play", label: "Google Play phone", w: 1080, h: 1920, store: "Google Play", note: "9:16, 1080 px wide. Play wants 2 to 8 phone screenshots." },
		{ id: "play7", label: "Google Play 7\" tablet", w: 1200, h: 1920, store: "Google Play", note: "Optional tablet screenshots." },
		{ id: "feature", label: "Google Play feature graphic", w: 1024, h: 500, store: "Google Play", note: "One picture, made from the first slide." }
	];
	function sizeById(id) { for (var i = 0; i < SIZES.length; i++) if (SIZES[i].id === id) return SIZES[i]; return SIZES[0]; }

	var LAYOUTS = [
		["top", "Caption on top"],
		["bottom", "Caption at the bottom"],
		["tilt", "Tilted phone"],
		["two", "Two phones"],
		["pano", "Phone across two slides"],
		["big", "Big phone, small caption"]
	];
	var FRAMES = [["iphone", "iPhone"], ["android", "Android phone"], ["tablet", "Tablet"], ["none", "No frame"]];
	var BGS = [["grad", "Gradient"], ["blobs", "Soft blobs"], ["solid", "Solid colour"]];
	var FONTS = [
		["system", "Clean (system)", "-apple-system, 'SF Pro Display', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"],
		["rounded", "Rounded", "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', 'Segoe UI', sans-serif"],
		["serif", "Serif", "Georgia, 'Times New Roman', serif"],
		["condensed", "Condensed", "'Avenir Next Condensed', 'Arial Narrow', 'Roboto Condensed', sans-serif"],
		["mono", "Monospace", "ui-monospace, Menlo, Consolas, monospace"]
	];
	function fontStack(id) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i][0] === id) return FONTS[i][2]; return FONTS[0][2]; }

	/* ---------- colour ---------- */
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function hexToRgb(h) {
		h = String(h || "").trim().replace(/^#/, "");
		if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, function (c) { return c + c; });
		if (!/^[0-9a-f]{6}$/i.test(h)) return null;
		return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
	}
	function rgbToHex(c) { return "#" + c.map(function (v) { v = clamp(Math.round(v), 0, 255); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
	function rgbToHsl(c) {
		var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0, d = mx - mn;
		if (d > 1e-9) {
			s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
			h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4);
			h *= 60;
		}
		return [h, s, l];
	}
	function hslToRgb(h, s, l) {
		h = ((h % 360) + 360) % 360 / 360;
		if (s <= 0) return [l * 255, l * 255, l * 255];
		var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
		function t(x) { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 0.5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; }
		return [t(h + 1 / 3) * 255, t(h) * 255, t(h - 1 / 3) * 255];
	}
	function mix(a, b, t) { var A = hexToRgb(a), B = hexToRgb(b); return rgbToHex([0, 1, 2].map(function (i) { return A[i] + (B[i] - A[i]) * t; })); }
	function lum(hex) {
		var c = hexToRgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
		return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	}
	function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
	function readableOn(bg) { return contrast(bg, "#ffffff") >= contrast(bg, "#111827") ? "#ffffff" : "#111827"; }
	function withL(hex, l, sMin, sMax) { var h = rgbToHsl(hexToRgb(hex)); return rgbToHex(hslToRgb(h[0], clamp(h[1], sMin == null ? 0 : sMin, sMax == null ? 1 : sMax), l)); }
	/* darken (or lighten) until the text has at least `ratio` contrast on bg */
	function ensureContrast(fg, bg, ratio) {
		var h = rgbToHsl(hexToRgb(fg)), dark = lum(bg) > 0.35, l = h[2], out = fg;
		for (var i = 0; i < 40 && contrast(out, bg) < ratio; i++) { l = clamp(l + (dark ? -0.025 : 0.025), 0, 1); out = rgbToHex(hslToRgb(h[0], h[1], l)); }
		return out;
	}

	/* most common strong colour of a picture (RGBA bytes); used to pick the brand colour */
	function pickBrand(px, fallback) {
		var bins = new Float64Array(24), sum = [], n = 0, tot = 0, i, b;
		for (i = 0; i < 24; i++) sum.push([0, 0, 0, 0]);
		for (i = 0; i + 3 < px.length; i += 4) {
			if (px[i + 3] < 128) continue;
			tot++;
			var hsl = rgbToHsl([px[i], px[i + 1], px[i + 2]]);
			if (hsl[1] < 0.35 || hsl[2] < 0.2 || hsl[2] > 0.8) continue;
			var w = hsl[1] * (1 - Math.abs(hsl[2] - 0.5) * 1.6);
			b = Math.floor(hsl[0] / 15) % 24;
			bins[b] += w; sum[b][0] += px[i] * w; sum[b][1] += px[i + 1] * w; sum[b][2] += px[i + 2] * w; sum[b][3] += w; n++;
		}
		if (!tot || n < tot * 0.004) return fallback || "#3b6fd8";
		var best = 0;
		for (i = 1; i < 24; i++) if (bins[i] + bins[(i + 23) % 24] * 0.5 + bins[(i + 1) % 24] * 0.5 > bins[best] + bins[(best + 23) % 24] * 0.5 + bins[(best + 1) % 24] * 0.5) best = i;
		var s = sum[best], c = [s[0] / s[3], s[1] / s[3], s[2] / s[3]], h = rgbToHsl(c);
		return rgbToHex(hslToRgb(h[0], clamp(h[1], 0.45, 0.85), clamp(h[2], 0.4, 0.55)));
	}

	/* background + text colours for one slide */
	function palette(brand, dark) {
		brand = hexToRgb(brand) ? brand : "#3b6fd8";
		var P = {};
		if (dark) {
			P.bg1 = mix(withL(brand, 0.16, 0.2, 0.7), "#0b0f19", 0.35);
			P.bg2 = mix(withL(brand, 0.28, 0.25, 0.8), "#0b0f19", 0.25);
			P.blob = [withL(brand, 0.45, 0.4, 0.9), withL(rgbToHex(hslToRgb(rgbToHsl(hexToRgb(brand))[0] + 40, 0.6, 0.45)), 0.42), withL(brand, 0.3)];
			P.head = "#ffffff";
			P.pill = withL(brand, 0.62, 0.45, 0.9);
		} else {
			P.bg1 = mix(brand, "#ffffff", 0.9);
			P.bg2 = mix(brand, "#ffffff", 0.72);
			P.blob = [mix(brand, "#ffffff", 0.55), mix(rgbToHex(hslToRgb(rgbToHsl(hexToRgb(brand))[0] + 40, 0.65, 0.6)), "#ffffff", 0.55), mix(brand, "#ffffff", 0.75)];
			P.head = ensureContrast(withL(brand, 0.2, 0.3, 0.8), P.bg1, 7);
			P.pill = withL(brand, 0.45, 0.45, 0.85);
		}
		P.pillText = readableOn(P.pill);
		if (contrast(P.pill, P.pillText) < 4.5) P.pill = ensureContrast(P.pill, P.pillText, 4.5);
		P.solid = P.bg1;
		return P;
	}

	/* soft blobs: seeded so a slide always looks the same */
	function rng(seed) { var a = (seed >>> 0) || 1; return function () { a = (a + 0x6d2b79f5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	function blobs(seed, W, H) {
		var r = rng(seed * 7919 + 13), out = [];
		for (var i = 0; i < 3; i++) out.push({ x: W * (0.1 + r() * 0.8), y: H * (i === 0 ? 0.05 + r() * 0.25 : 0.35 + r() * 0.6), r: Math.max(W, H) * (0.28 + r() * 0.2), c: i });
		return out;
	}

	/* ---------- text ---------- */
	/* greedy word wrap; measure(text) -> width in px at the size used */
	function wrap(text, maxW, measure) {
		var lines = [];
		String(text || "").split(/\n/).forEach(function (para) {
			var words = para.split(/\s+/).filter(Boolean), line = "";
			if (!words.length) { lines.push(""); return; }
			words.forEach(function (w) {
				var t = line ? line + " " + w : w;
				if (!line || measure(t) <= maxW) line = t; else { lines.push(line); line = w; }
			});
			lines.push(line);
		});
		while (lines.length && lines[lines.length - 1] === "") lines.pop();
		return lines;
	}
	/* biggest size from `size` down to 55% that fits in maxLines lines and maxW;
	   measureAt(text, px) -> width */
	function fitText(text, maxW, size, maxLines, measureAt) {
		var s = size, lines;
		for (var i = 0; i < 30; i++) {
			lines = wrap(text, maxW, function (t) { return measureAt(t, s); });
			var widest = 0; lines.forEach(function (l) { widest = Math.max(widest, measureAt(l, s)); });
			if (lines.length <= maxLines && widest <= maxW + 0.5) break;
			if (s <= size * 0.55) break;
			s = Math.max(size * 0.55, s * 0.94);
		}
		return { size: s, lines: lines };
	}

	/* ---------- phone frames ---------- */
	var FRAME = {
		iphone: { bez: 0.042, r: 0.16, island: true },
		android: { bez: 0.03, r: 0.09, hole: true },
		tablet: { bez: 0.035, r: 0.055 },
		none: { bez: 0, r: 0.06 }
	};
	/* frame of width fw around a screenshot of h/w = aspect */
	function frameGeom(kind, fw, aspect) {
		var F = FRAME[kind] || FRAME.iphone, bez = fw * F.bez, sw = fw - 2 * bez, sh = sw * aspect;
		return { kind: kind in FRAME ? kind : "iphone", w: fw, h: sh + 2 * bez, bez: bez, r: fw * F.r, sr: Math.max(fw * F.r - bez, fw * 0.03), sw: sw, sh: sh, island: !!F.island, hole: !!F.hole };
	}
	/* frame width so the whole frame fits in maxW x maxH */
	function fitFrame(kind, aspect, maxW, maxH) {
		var F = FRAME[kind] || FRAME.iphone, k = (1 - 2 * F.bez) * aspect + 2 * F.bez; /* frame h per frame w */
		return Math.max(1, Math.min(maxW, maxH / k));
	}

	/* ---------- slide layout ----------
	   s = slide {head, sub, layout, aspect, aspect2}, size = {w, h}, opts = {frame, headScale, subScale, measureAt(text, px, bold) -> width}
	   region = {x0, x1} part of the slide this slide's own content may use (narrower when a neighbour's phone spills in).
	   Returns {cap: {x, y, w, align, head: {size, lines, lh, y}, sub: {size, lines?, x, y, w, h, padX} | null, bottom}, phones: [{x, y, w, h, rot, g, img}] } */
	function captionBlock(s, x, y, w, align, base, opts) {
		var m = opts.measureAt, hs = base * 0.095 * (opts.headScale || 1), ss = base * 0.044 * (opts.subScale || 1);
		var head = s.head ? fitText(s.head, w, hs, 3, function (t, px) { return m(t, px, true); }) : { size: hs, lines: [] };
		var lh = head.size * 1.12, cap = { x: x, y: y, w: w, align: align, head: { size: head.size, lines: head.lines, lh: lh, y: y }, sub: null };
		var yy = y + head.lines.length * lh;
		if (s.sub) {
			var padX = ss * 0.95, sub = fitText(s.sub, w - 2 * padX, ss, 2, function (t, px) { return m(t, px, false); });
			var tw = 0; sub.lines.forEach(function (l) { tw = Math.max(tw, m(l, sub.size, false)); });
			var ph = sub.lines.length * sub.size * 1.25 + sub.size * 0.85, pw = tw + 2 * padX;
			var py = yy + (head.lines.length ? base * 0.03 : 0), px0 = align === "left" ? x : align === "right" ? x + w - pw : x + (w - pw) / 2;
			cap.sub = { size: sub.size, lines: sub.lines, x: px0, y: py, w: pw, h: ph, padX: padX, lh: sub.size * 1.25 };
			yy = py + ph;
		}
		cap.bottom = yy;
		cap.height = yy - y;
		return cap;
	}

	function layout(s, size, opts, region) {
		var W = size.w, H = size.h, x0 = region ? region.x0 : 0, x1 = region ? region.x1 : W, RW = x1 - x0;
		var base = Math.min(W, H * 0.62), pad = base * 0.07, kind = s.layout || "top", frame = s.frame || opts.frame || "iphone";
		var a1 = s.aspect || 2.17, a2 = s.aspect2 || a1, out = { phones: [], cap: null, kind: kind };
		if (size.id === "feature" || W > H) return layoutWide(s, size, opts);
		var capW = RW - 2 * pad, cap, fw, g, top;
		if (kind === "bottom") {
			cap = captionBlock(s, x0 + pad, 0, capW, "center", base, opts);
			var capTop = H - pad * 1.1 - cap.height;
			cap = captionBlock(s, x0 + pad, capTop, capW, "center", base, opts);
			top = pad * 0.9;
			fw = fitFrame(frame, a1, RW * 0.8, capTop - top - pad * 0.6);
			g = frameGeom(frame, fw, a1);
			out.phones.push({ x: x0 + (RW - g.w) / 2, y: top, w: g.w, h: g.h, rot: 0, g: g, img: 0 });
		} else if (kind === "pano") {
			cap = captionBlock(s, x0 + pad, pad * 1.25, Math.min(capW, W * 0.78), "left", base, opts);
			top = cap.bottom + pad * 0.8;
			fw = Math.max(W * 0.62, fitFrame(frame, a1, W * 0.82, H - top - pad * 0.5));
			g = frameGeom(frame, fw, a1);
			out.phones.push({ x: W - g.w * 0.5, y: top, w: g.w, h: g.h, rot: 0, g: g, img: 0, spill: true });
		} else {
			cap = captionBlock(s, x0 + pad, pad * 1.25, capW, "center", base, opts);
			top = cap.bottom + pad * (kind === "big" ? 0.6 : 0.85);
			var room = H - top - pad * 0.6;
			if (kind === "two") {
				fw = Math.max(RW * 0.5, fitFrame(frame, a1, RW * 0.6, room));
				var g1 = frameGeom(frame, fw * 0.92, a2), g2 = frameGeom(frame, fw, a1);
				out.phones.push({ x: x0 + RW * 0.06, y: top + room * 0.08, w: g1.w, h: g1.h, rot: -4, g: g1, img: 1 });
				out.phones.push({ x: x1 - RW * 0.06 - g2.w, y: top, w: g2.w, h: g2.h, rot: 3, g: g2, img: 0 });
			} else {
				var wMax = kind === "big" ? 0.92 : kind === "tilt" ? 0.86 : 0.8, wMin = kind === "big" ? 0.82 : 0.62;
				if (region && region.x0 > 0) { wMax = 0.96; wMin = 0.86; } /* a neighbour's phone spills in: use the space that is left */
				fw = fitFrame(frame, a1, RW * wMax, room);
				if (fw < RW * wMin) fw = RW * wMin; /* too tall to fit: let it run off the bottom */
				g = frameGeom(frame, fw, a1);
				out.phones.push({ x: x0 + (RW - g.w) / 2 + (kind === "tilt" ? RW * 0.03 : 0), y: top + (kind === "tilt" ? pad * 0.3 : 0), w: g.w, h: g.h, rot: kind === "tilt" ? -7 : 0, g: g, img: 0 });
			}
		}
		out.cap = cap;
		return out;
	}
	/* landscape (feature graphic 1024x500): caption left, phone right running off the bottom */
	function layoutWide(s, size, opts) {
		var W = size.w, H = size.h, base = H * 1.2, pad = H * 0.09, frame = s.frame || opts.frame || "iphone", a1 = s.aspect || 2.17;
		var capW = W * 0.52, cap = captionBlock(s, pad * 1.2, 0, capW, "left", base, opts);
		cap = captionBlock(s, pad * 1.2, Math.max(pad, (H - cap.height) / 2), capW, "left", base, opts);
		var fw = Math.min(W * 0.26, (H * 1.15) / ((1 - 2 * (FRAME[frame] || FRAME.iphone).bez) * a1 + 0.08)), g = frameGeom(frame, fw, a1);
		return { kind: "wide", cap: cap, phones: [{ x: W * 0.66, y: H * 0.12, w: g.w, h: g.h, rot: -6, g: g, img: 0 }] };
	}

	/* the slide plus any phone spilling in from the slide before it */
	function slideLayout(slides, i, size, opts) {
		var prev = i > 0 ? slides[i - 1] : null, W = size.w;
		var spillIn = !!(prev && prev.layout === "pano" && W <= size.h);
		var P = spillIn ? layout(prev, size, opts, null) : null, edge = 0;
		if (P) P.phones.forEach(function (p) { if (p.spill) edge = Math.max(edge, p.x + p.w - W); });
		var L = layout(slides[i], size, opts, spillIn ? { x0: Math.min(W * 0.45, edge + W * 0.02), x1: W } : null);
		if (P) P.phones.forEach(function (p) { if (p.spill) L.phones.unshift({ x: p.x - W, y: p.y, w: p.w, h: p.h, rot: p.rot, g: p.g, img: p.img, from: i - 1 }); });
		/* the last slide has no neighbour to spill into: pull a pano phone back in */
		if (slides[i].layout === "pano" && i === slides.length - 1) L.phones.forEach(function (p) { if (p.spill) { p.x = Math.min(p.x, W - p.w - W * 0.05); p.spill = false; } });
		return L;
	}

	/* a drawn status bar (for screenshots taken without one) sits on top of the screenshot: SB = its height / screen width */
	var SB = 0.115;
	function screenAspect(imgAspect, statusBar) { return (imgAspect || 2.17) + (statusBar ? SB : 0); }

	/* rotated box -> axis-aligned bounds (used by tests and for shadows) */
	function rotBounds(p) {
		var a = (p.rot || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), cx = p.x + p.w / 2, cy = p.y + p.h / 2;
		var w = p.w * c + p.h * s, h = p.w * s + p.h * c;
		return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
	}

	/* ---------- project ---------- */
	function slug(t, max) { return String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max || 40); }
	function fileName(i, slide, size) { var n = String(i + 1); while (n.length < 2) n = "0" + n; var t = slug(slide && slide.head); return n + (t ? "-" + t : "") + "-" + size.w + "x" + size.h + ".png"; }
	function folderName(size) { var l = size.label.indexOf(size.store.split(" ")[0]) === 0 ? size.label : size.store + " " + size.label; return slug(l + " " + size.w + "x" + size.h, 80); }

	var DEF_STYLE = { brand: "", autoBrand: true, frame: "iphone", bg: "grad", font: "system", headScale: 1, subScale: 1, headColor: "", pillColor: "", bold: 800, statusBar: false };
	function newSlide(id) { return { id: id || "s" + Math.random().toString(36).slice(2, 9), img: "", img2: "", aspect: 0, aspect2: 0, head: "", sub: "", layout: "top", dark: false, frame: "" }; }
	function normalize(p) {
		p = p && typeof p === "object" ? p : {};
		var out = { v: 1, name: String(p.name || "My app").slice(0, 80), style: {}, slides: [], sizes: Array.isArray(p.sizes) ? p.sizes.filter(function (id) { return SIZES.some(function (s) { return s.id === id; }); }) : ["ios69", "play"] };
		Object.keys(DEF_STYLE).forEach(function (k) { out.style[k] = p.style && p.style[k] != null ? p.style[k] : DEF_STYLE[k]; });
		out.style.headScale = clamp(Number(out.style.headScale) || 1, 0.5, 1.6);
		out.style.subScale = clamp(Number(out.style.subScale) || 1, 0.5, 1.6);
		out.style.statusBar = !!out.style.statusBar;
		out.style.bold = [400, 600, 700, 800, 900].indexOf(Number(out.style.bold)) >= 0 ? Number(out.style.bold) : 800;
		if (!FRAME[out.style.frame]) out.style.frame = "iphone";
		if (!BGS.some(function (b) { return b[0] === out.style.bg; })) out.style.bg = "grad";
		(Array.isArray(p.slides) ? p.slides : []).slice(0, 20).forEach(function (s) {
			var n = newSlide(String(s.id || "") || null);
			["img", "img2", "head", "sub"].forEach(function (k) { n[k] = String(s[k] || "").slice(0, k === "head" || k === "sub" ? 160 : 80); });
			n.aspect = clamp(Number(s.aspect) || 0, 0, 5); n.aspect2 = clamp(Number(s.aspect2) || 0, 0, 5);
			n.layout = LAYOUTS.some(function (l) { return l[0] === s.layout; }) ? s.layout : "top";
			n.dark = !!s.dark; n.frame = FRAME[s.frame] ? s.frame : "";
			n.color = hexToRgb(s.color) ? s.color : "";
			out.slides.push(n);
		});
		if (!out.sizes.length) out.sizes = ["ios69"];
		return out;
	}

	/* captions people can start from, by slide number */
	var STARTERS = [
		["Your app, clear and simple", "Free, no sign-up"],
		["Everything at a glance", "One tap away"],
		["Read it your way", "Bigger text, dark mode"],
		["Keep what matters", "Saved on your phone"],
		["Share in a tap", "Links, copies, exports"],
		["Made to be easy", "Nothing to learn"]
	];

	var api = {
		SIZES: SIZES, LAYOUTS: LAYOUTS, FRAMES: FRAMES, BGS: BGS, FONTS: FONTS, FRAME: FRAME, STARTERS: STARTERS, DEF_STYLE: DEF_STYLE,
		sizeById: sizeById, fontStack: fontStack, hexToRgb: hexToRgb, rgbToHex: rgbToHex, rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, mix: mix, lum: lum, contrast: contrast,
		readableOn: readableOn, ensureContrast: ensureContrast, pickBrand: pickBrand, palette: palette, blobs: blobs, rng: rng,
		wrap: wrap, fitText: fitText, frameGeom: frameGeom, fitFrame: fitFrame, captionBlock: captionBlock, layout: layout, slideLayout: slideLayout, rotBounds: rotBounds,
		SB: SB, screenAspect: screenAspect, slug: slug, fileName: fileName, folderName: folderName, newSlide: newSlide, normalize: normalize
	};
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESShots = api;
})(this);
