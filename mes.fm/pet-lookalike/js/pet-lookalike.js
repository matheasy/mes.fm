/* MES Pet & Owner Lookalike -- pure logic (global MESLook; node: require()).
 * Game rounds (seeded), chance maths, and the "compare your own" picture maths.
 * Pictures are plain objects {w, h, d: RGBA Uint8ClampedArray | Array}. Nothing here touches the DOM. */
(function (root) {
	"use strict";
	var L = {};

	/* ---------- the illustrated pairs (AI pictures, not real people) ---------- */
	// id, pet kind, what was asked to match (shown after the answer). Pictures: /pet-lookalike/img/pairs/<id>-o.jpg (owner), -p.jpg (pet).
	L.PAIRS = [
		{ id: "p01", pet: "dog", t: "Long wavy golden hair and a golden retriever", eo: [[0.40, 0.38], [0.59, 0.38]], ep: [[0.36, 0.35], [0.64, 0.35]] },
		{ id: "p02", pet: "dog", t: "Short black curls and a black curly poodle", eo: [[0.40, 0.38], [0.59, 0.38]], ep: [[0.37, 0.45], [0.61, 0.45]] },
		{ id: "p03", pet: "dog", t: "Fluffy white hair and beard and a white Westie", eo: [[0.40, 0.42], [0.60, 0.42]], ep: [[0.37, 0.43], [0.61, 0.43]] },
		{ id: "p04", pet: "cat", t: "A sleek black bob and a black-and-white tuxedo cat", eo: [[0.41, 0.40], [0.60, 0.40]], ep: [[0.38, 0.46], [0.63, 0.46]] },
		{ id: "p05", pet: "cat", t: "Messy ginger hair and an orange tabby", eo: [[0.40, 0.41], [0.59, 0.41]], ep: [[0.38, 0.46], [0.61, 0.46]] },
		{ id: "p06", pet: "dog", t: "Long straight brown hair and a long-eared dachshund", eo: [[0.40, 0.40], [0.59, 0.40]], ep: [[0.36, 0.35], [0.62, 0.35]] },
		{ id: "p07", pet: "dog", t: "A broad face and thick neck and a bulldog", eo: [[0.41, 0.40], [0.59, 0.40]], ep: [[0.36, 0.38], [0.64, 0.38]] },
		{ id: "p08", pet: "cat", t: "A big fluffy grey afro and a fluffy grey Persian", eo: [[0.40, 0.50], [0.58, 0.50]], ep: [[0.37, 0.47], [0.61, 0.47]] },
		{ id: "p09", pet: "dog", t: "A long narrow face, long light-brown hair and an Afghan hound", eo: [[0.41, 0.40], [0.59, 0.40]], ep: [[0.36, 0.37], [0.62, 0.37]] },
		{ id: "p10", pet: "dog", t: "Spiky silver hair and bushy brows and a schnauzer", eo: [[0.41, 0.42], [0.59, 0.42]], ep: [[0.37, 0.42], [0.62, 0.42]] },
		{ id: "p11", pet: "dog", t: "A long red beard and an Irish setter", eo: [[0.40, 0.43], [0.59, 0.43]], ep: [[0.37, 0.35], [0.62, 0.35]] },
		{ id: "p12", pet: "dog", t: "Tight chestnut curls and a curly labradoodle", eo: [[0.40, 0.43], [0.59, 0.43]], ep: [[0.39, 0.42], [0.62, 0.42]] },
		{ id: "p13", pet: "dog", t: "Fluffy platinum-white curls and a Samoyed", eo: [[0.40, 0.42], [0.59, 0.42]], ep: [[0.39, 0.42], [0.60, 0.42]] },
		{ id: "p14", pet: "cat", t: "Icy blue eyes, pale blonde hair and a blue-eyed Siamese", eo: [[0.40, 0.42], [0.58, 0.42]], ep: [[0.37, 0.47], [0.60, 0.47]] },
		{ id: "p15", pet: "dog", t: "Grey-and-white hair, pale blue eyes and a husky", eo: [[0.40, 0.42], [0.59, 0.42]], ep: [[0.39, 0.44], [0.61, 0.44]] },
		{ id: "p16", pet: "rabbit", t: "Low pigtails beside her face and a lop-eared rabbit", eo: [[0.41, 0.42], [0.60, 0.42]], ep: [[0.28, 0.42], [0.62, 0.42]] },
		{ id: "p17", pet: "bird", t: "Spiky yellow hair and a cockatoo with its crest up", eo: [[0.40, 0.42], [0.58, 0.42]], ep: [[0.38, 0.49], [0.61, 0.49]] },
		{ id: "p18", pet: "dog", t: "Droopy eyes and jowly cheeks and a basset hound", eo: [[0.40, 0.42], [0.59, 0.42]], ep: [[0.38, 0.37], [0.62, 0.37]] }
	];
	L.IMG = "/pet-lookalike/img/pairs/";

	/* ---------- random ---------- */
	L.hash = function (s) { var h = 2166136261 >>> 0; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
	L.rng = function (seed) { var a = (typeof seed === "number" ? seed : L.hash(seed)) >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
	L.shuffle = function (arr, rnd) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
	// a shuffle where nobody lands in their own slot (so the answer is never "just leave it")
	L.derange = function (arr, rnd) { if (arr.length < 2) return arr.slice(); for (var k = 0; k < 50; k++) { var s = L.shuffle(arr, rnd), ok = true; for (var i = 0; i < s.length; i++) if (s[i] === arr[i]) { ok = false; break; } if (ok) return s; } var r = arr.slice(1); r.push(arr[0]); return r; };

	/* ---------- rounds ----------
	 * mode "pick": one owner, two pets (theirs + a foil of the same kind when possible): the studies' set-up. Chance 50%.
	 * mode "match": n owners and their n pets shuffled. Chance per pair 1/n.
	 * mode "eyes": like pick, but only the eye strips are shown (Nakajima 2013). */
	L.round = function (pairs, mode, n, rnd, avoid) {
		var pool = pairs.filter(function (p) { return !avoid || avoid.indexOf(p.id) < 0; });
		if (pool.length < 2) pool = pairs.slice();
		if (mode === "match") {
			n = Math.max(2, Math.min(n || 3, pairs.length));
			var pick = L.shuffle(pool.length >= n ? pool : pairs, rnd).slice(0, n);
			var owners = pick.map(function (p) { return p.id; });
			return { mode: mode, owners: owners, pets: L.derange(owners, rnd) };
		}
		var owner = pool[Math.floor(rnd() * pool.length)];
		var same = pairs.filter(function (p) { return p.id !== owner.id && p.pet === owner.pet; });
		var others = same.length ? same : pairs.filter(function (p) { return p.id !== owner.id; });
		var foil = others[Math.floor(rnd() * others.length)];
		var pets = rnd() < 0.5 ? [owner.id, foil.id] : [foil.id, owner.id];
		return { mode: mode === "eyes" ? "eyes" : "pick", owners: [owner.id], pets: pets };
	};
	// answers: pick mode = chosen pet id; match mode = {ownerId: petId}
	L.check = function (r, ans) {
		if (r.mode === "match") { var ok = 0; r.owners.forEach(function (o) { if (ans && ans[o] === o) ok++; }); return { right: ok, of: r.owners.length }; }
		return { right: ans === r.owners[0] ? 1 : 0, of: 1 };
	};
	L.chance = function (mode, n) { return mode === "match" ? 1 / Math.max(2, n || 3) : 0.5; };

	/* chance of getting k or more right out of n tries by luck (each with probability p) */
	L.binomTail = function (k, n, p) {
		if (k <= 0) return 1; if (k > n) return 0;
		var lp = Math.log(p), lq = Math.log(1 - p), s = 0, lc = 0;
		for (var i = 0; i <= n; i++) { if (i > 0) lc += Math.log(n - i + 1) - Math.log(i); if (i >= k) s += Math.exp(lc + i * lp + (n - i) * lq); }
		return Math.min(1, s);
	};
	L.verdict = function (right, total, p) {
		if (total < 5) return { k: "few", text: "Play a few more rounds to see whether you beat luck." };
		var tail = L.binomTail(right, total, p), pct = right / total;
		if (tail < 0.05) return { k: "good", tail: tail, text: "Better than luck: guessing would score this well only " + (tail < 0.001 ? "less than 0.1%" : (tail * 100).toFixed(1) + "%") + " of the time." };
		if (pct > p) return { k: "near", tail: tail, text: "Above chance, but not by enough yet to rule out luck." };
		return { k: "low", tail: tail, text: "About what guessing would give. These pairs may be harder than they look." };
	};

	/* ---------- colour ---------- */
	function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
	L.lab = function (r, g, b) {
		var R = lin(r), G = lin(g), B = lin(b);
		var x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
		function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
		var fx = f(x), fy = f(y), fz = f(z);
		return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
	};
	L.dE = function (a, b) { var d0 = a[0] - b[0], d1 = a[1] - b[1], d2 = a[2] - b[2]; return Math.sqrt(d0 * d0 + d1 * d1 + d2 * d2); };
	L.hex = function (rgb) { return "#" + rgb.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }).join(""); };

	// sample up to ~6,000 pixels on a grid: [{rgb, lab, x, y, i}]
	function samples(img, max) {
		var step = Math.max(1, Math.round(Math.sqrt(img.w * img.h / (max || 6000)))), out = [];
		for (var y = Math.floor(step / 2); y < img.h; y += step) for (var x = Math.floor(step / 2); x < img.w; x += step) {
			var i = (y * img.w + x) * 4; if (img.d[i + 3] < 128) continue;
			var rgb = [img.d[i], img.d[i + 1], img.d[i + 2]];
			out.push({ rgb: rgb, lab: L.lab(rgb[0], rgb[1], rgb[2]), x: x / img.w, y: y / img.h });
		}
		return out;
	}
	L.samples = samples;

	// deterministic k-means in Lab: returns [{lab, rgb, w}] biggest first (w = share 0..1)
	L.kmeans = function (pts, k, iters) {
		if (!pts.length) return [];
		k = Math.min(k, pts.length);
		// farthest-point start from the average
		var c = [], mean = [0, 0, 0];
		pts.forEach(function (p) { mean[0] += p.lab[0]; mean[1] += p.lab[1]; mean[2] += p.lab[2]; });
		mean = mean.map(function (v) { return v / pts.length; });
		var best = 0, bd = -1; pts.forEach(function (p, i) { var d = L.dE(p.lab, mean); if (d > bd) { bd = d; best = i; } });
		c.push(pts[best].lab.slice());
		while (c.length < k) {
			bd = -1; best = 0;
			pts.forEach(function (p, i) { var m = Infinity; c.forEach(function (q) { m = Math.min(m, L.dE(p.lab, q)); }); if (m > bd) { bd = m; best = i; } });
			if (bd < 1) break; c.push(pts[best].lab.slice());
		}
		var asg = new Array(pts.length);
		for (var it = 0; it < (iters || 12); it++) {
			var sum = c.map(function () { return [0, 0, 0, 0, 0, 0, 0]; });
			pts.forEach(function (p, i) { var m = Infinity, j = 0; for (var q = 0; q < c.length; q++) { var d = L.dE(p.lab, c[q]); if (d < m) { m = d; j = q; } } asg[i] = j; var s = sum[j]; s[0] += p.lab[0]; s[1] += p.lab[1]; s[2] += p.lab[2]; s[3] += p.rgb[0]; s[4] += p.rgb[1]; s[5] += p.rgb[2]; s[6]++; });
			c = sum.map(function (s, j) { return s[6] ? [s[0] / s[6], s[1] / s[6], s[2] / s[6]] : c[j]; });
			if (it === (iters || 12) - 1) return sum.map(function (s, j) { return { lab: c[j], rgb: s[6] ? [s[3] / s[6], s[4] / s[6], s[5] / s[6]] : [0, 0, 0], w: s[6] / pts.length }; }).filter(function (s) { return s.w > 0; }).sort(function (a, b) { return b.w - a.w; });
		}
	};

	// background = colours along the picture's edge. Returns the samples that are NOT background.
	L.foreground = function (pts) {
		var edge = pts.filter(function (p) { return p.x < 0.06 || p.x > 0.94 || p.y < 0.05; });
		if (edge.length < 10) return pts;
		var bg = L.kmeans(edge, 3, 8).filter(function (b) { return b.w > 0.15; });
		var fg = pts.filter(function (p) { for (var i = 0; i < bg.length; i++) if (L.dE(p.lab, bg[i].lab) < 11) return false; return true; });
		return fg.length > pts.length * 0.12 ? fg : pts;
	};

	// similarity of two palettes 0..1: every colour looks for its closest partner, weighted by how much of the picture it covers
	L.paletteSim = function (a, b) {
		function one(p, q) { var s = 0; p.forEach(function (x) { var m = Infinity; q.forEach(function (y) { m = Math.min(m, L.dE(x.lab, y.lab)); }); s += x.w * Math.exp(-Math.pow(m / 28, 2)); }); return s; }
		if (!a.length || !b.length) return 0;
		return (one(a, b) + one(b, a)) / 2;
	};
	L.colourSim = function (a, b) { return Math.exp(-Math.pow(L.dE(a, b) / 32, 2)); };

	/* ---------- grey picture helpers ---------- */
	L.grey = function (img) { var g = new Float32Array(img.w * img.h); for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * img.d[j] + 0.587 * img.d[j + 1] + 0.114 * img.d[j + 2]; return { w: img.w, h: img.h, g: g }; };
	// bilinear sample of a grey picture
	function gs(G, x, y) { x = Math.max(0, Math.min(G.w - 1.001, x)); y = Math.max(0, Math.min(G.h - 1.001, y)); var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * G.w + x0; return G.g[i] * (1 - fx) * (1 - fy) + G.g[i + 1] * fx * (1 - fy) + G.g[i + G.w] * (1 - fx) * fy + G.g[i + G.w + 1] * fx * fy; }
	// a strip around the two eyes, turned level, at a fixed size (W x H). eyes = [[x,y],[x,y]] in 0..1.
	L.eyeStrip = function (G, eyes, W, H) {
		W = W || 48; H = H || 16;
		var ax = eyes[0][0] * G.w, ay = eyes[0][1] * G.h, bx = eyes[1][0] * G.w, by = eyes[1][1] * G.h;
		if (ax > bx) { var t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
		var dx = bx - ax, dy = by - ay, d = Math.max(4, Math.sqrt(dx * dx + dy * dy)), ux = dx / d, uy = dy / d;
		var cx = (ax + bx) / 2, cy = (ay + by) / 2, sw = d * 2.2, sh = d * 0.75, out = new Float32Array(W * H);
		for (var j = 0; j < H; j++) for (var i = 0; i < W; i++) { var u = (i + 0.5) / W - 0.5, v = (j + 0.5) / H - 0.5; out[j * W + i] = gs(G, cx + u * sw * ux - v * sh * uy, cy + u * sw * uy + v * sh * ux); }
		return { w: W, h: H, g: out };
	};
	// histogram of edge directions in cells (a tiny "HOG"), normalised
	L.hog = function (S, cx, cy, bins) {
		cx = cx || 6; cy = cy || 2; bins = bins || 8;
		var v = new Float32Array(cx * cy * bins);
		for (var y = 1; y < S.h - 1; y++) for (var x = 1; x < S.w - 1; x++) {
			var gx = S.g[y * S.w + x + 1] - S.g[y * S.w + x - 1], gy = S.g[(y + 1) * S.w + x] - S.g[(y - 1) * S.w + x], m = Math.sqrt(gx * gx + gy * gy);
			if (!m) continue;
			var a = Math.atan2(gy, gx); if (a < 0) a += Math.PI;
			var b = Math.min(bins - 1, Math.floor(a / Math.PI * bins)), c = Math.min(cy - 1, Math.floor(y / S.h * cy)) * cx + Math.min(cx - 1, Math.floor(x / S.w * cx));
			v[c * bins + b] += m;
		}
		var n = 0; for (var i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1;
		for (i = 0; i < v.length; i++) v[i] /= n;
		return v;
	};
	L.cos = function (a, b) { var s = 0, na = 0, nb = 0; for (var i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return na && nb ? s / Math.sqrt(na * nb) : 0; };
	// how dark the eyes are against the strip around them (eye contrast), and the strip's brightness spread
	L.eyeLook = function (S) {
		var mean = 0, n = S.g.length; for (var i = 0; i < n; i++) mean += S.g[i]; mean /= n;
		var dark = 0, k = 0;
		[[0.27, 0.5], [0.73, 0.5]].forEach(function (c) { for (var y = 0; y < S.h; y++) for (var x = 0; x < S.w; x++) { var dx = (x + 0.5) / S.w - c[0], dy = ((y + 0.5) / S.h - c[1]) * S.h / S.w; if (dx * dx + dy * dy < 0.0036) { dark += S.g[y * S.w + x]; k++; } } });
		dark = k ? dark / k : mean;
		return { contrast: Math.max(0, (mean - dark) / 255), mean: mean / 255 };
	};
	// edge strength = "texture" (smooth vs fluffy / curly), measured over the foreground area
	L.texture = function (G, box) {
		var x0 = Math.max(1, Math.floor(box[0] * G.w)), x1 = Math.min(G.w - 1, Math.ceil(box[2] * G.w)), y0 = Math.max(1, Math.floor(box[1] * G.h)), y1 = Math.min(G.h - 1, Math.ceil(box[3] * G.h));
		var s = 0, n = 0, step = Math.max(1, Math.round(Math.sqrt((x1 - x0) * (y1 - y0) / 40000)));
		for (var y = y0; y < y1; y += step) for (var x = x0; x < x1; x += step) { var gx = G.g[y * G.w + x + 1] - G.g[y * G.w + x - 1], gy = G.g[(y + 1) * G.w + x] - G.g[(y - 1) * G.w + x]; s += Math.sqrt(gx * gx + gy * gy); n++; }
		return n ? s / n / 255 : 0;
	};
	L.ratioSim = function (a, b) { if (a <= 0 && b <= 0) return 1; return Math.min(a, b) / Math.max(a, b); };
	// default eye guess: a portrait with the face in the middle has the eyes about 40% down
	L.DEFAULT_EYES = [[0.38, 0.42], [0.62, 0.42]];

	/* ---------- one picture -> its numbers ---------- */
	L.analyse = function (img, eyes) {
		eyes = eyes || L.DEFAULT_EYES;
		var pts = samples(img, 6000), fg = L.foreground(pts);
		var pal = L.kmeans(fg, 5, 12);
		var bx = [1, 1, 0, 0]; fg.forEach(function (p) { if (p.x < bx[0]) bx[0] = p.x; if (p.y < bx[1]) bx[1] = p.y; if (p.x > bx[2]) bx[2] = p.x; if (p.y > bx[3]) bx[3] = p.y; });
		var Lsum = 0, Lsq = 0; fg.forEach(function (p) { Lsum += p.lab[0]; Lsq += p.lab[0] * p.lab[0]; });
		var lm = fg.length ? Lsum / fg.length : 50, ls = fg.length ? Math.sqrt(Math.max(0, Lsq / fg.length - lm * lm)) : 0;
		// hair / fur: the biggest colour in the top part of the subject (above the eyes)
		var eyeY = (eyes[0][1] + eyes[1][1]) / 2, top = fg.filter(function (p) { return p.y < eyeY - 0.03; });
		var hair = L.kmeans(top.length > 30 ? top : fg, 3, 10)[0] || pal[0] || { lab: [50, 0, 0], rgb: [128, 128, 128], w: 0 };
		var G = L.grey(img), strip = L.eyeStrip(G, eyes);
		// face width at eye level, in eye spacings (wide face vs narrow face)
		var ed = Math.hypot((eyes[1][0] - eyes[0][0]) * img.w, (eyes[1][1] - eyes[0][1]) * img.h) / img.w || 0.2;
		var row = fg.filter(function (p) { return Math.abs(p.y - eyeY) < 0.04; }), xl = 1, xr = 0;
		row.forEach(function (p) { if (p.x < xl) xl = p.x; if (p.x > xr) xr = p.x; });
		var faceW = row.length > 3 ? (xr - xl) / ed : 2.6;
		return {
			palette: pal, hair: { lab: hair.lab, rgb: hair.rgb }, light: lm, spread: ls,
			texture: L.texture(G, bx), hog: L.hog(strip), eye: L.eyeLook(strip), faceW: faceW, strip: strip, fgShare: fg.length / Math.max(1, pts.length)
		};
	};

	/* ---------- two pictures -> scores ---------- */
	L.WEIGHTS = { palette: 0.25, hair: 0.25, light: 0.1, texture: 0.12, eyes: 0.2, face: 0.08 };
	L.compare = function (A, B) {
		var s = {};
		s.palette = L.paletteSim(A.palette, B.palette);
		s.hair = L.colourSim(A.hair.lab, B.hair.lab);
		s.light = Math.exp(-Math.pow((A.light - B.light) / 22, 2)) * 0.7 + Math.exp(-Math.pow((A.spread - B.spread) / 12, 2)) * 0.3;
		s.texture = L.ratioSim(A.texture + 0.004, B.texture + 0.004);
		var c = L.cos(A.hog, B.hog), ec = 1 - Math.min(1, Math.abs(A.eye.contrast - B.eye.contrast) * 4);
		s.eyes = Math.max(0, Math.min(1, (c - 0.55) / 0.4)) * 0.7 + ec * 0.3;
		s.face = L.ratioSim(A.faceW, B.faceW);
		var tot = 0, wt = 0; Object.keys(L.WEIGHTS).forEach(function (k) { tot += s[k] * L.WEIGHTS[k]; wt += L.WEIGHTS[k]; });
		s.total = tot / wt;
		return s;
	};
	L.LABELS = {
		palette: ["Colour palette", "The five main colours of each picture (background left out), and how close they are."],
		hair: ["Hair vs fur colour", "The main colour above the eyes: the owner's hair against the pet's fur."],
		light: ["Light or dark", "How bright the person and the pet are overall, and how much light-dark contrast they have."],
		texture: ["Smooth or fluffy", "How busy the edges are: sleek hair and a short coat look smooth, curls and long fur look busy."],
		eyes: ["Eye region", "The strip around the eyes, lined up and compared by the direction of its edges, plus how dark the eyes are against the face. The studies found the eyes matter most."],
		face: ["Face width", "How wide the face is at eye level, counted in eye spacings."]
	};
	L.band = function (t) {
		if (t >= 0.8) return "Twins";
		if (t >= 0.68) return "Strong lookalikes";
		if (t >= 0.55) return "A family likeness";
		if (t >= 0.42) return "A little alike";
		return "Opposites attract";
	};

	/* ---------- saved scores ---------- */
	L.addScore = function (st, mode, right, of) { st = st || {}; var m = st[mode] || (st[mode] = { r: 0, n: 0, rounds: 0 }); m.r += right; m.n += of; m.rounds++; return st; };

	if (typeof module === "object" && module.exports) module.exports = L; else root.MESLook = L;
})(typeof self !== "undefined" ? self : this);

/* MES Pet & Owner Lookalike -- mes.fm/pet-lookalike (UI). Maths in lib.js (global MESLook).
 * State: localStorage mes-pet-lookalike:v1 = {mode, n, score:{pick|match|eyes:{r,n,rounds}}, seen:[ids]}. Photos in "Compare your own" never leave the browser. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("pl"), L = window.MESLook;
	if (!root || !L || !L.PAIRS.length) return;
	var KEY = "mes-pet-lookalike:v1", BY = {};
	L.PAIRS.forEach(function (p) { BY[p.id] = p; });
	var S = { mode: "pick", n: 3, score: {}, seen: [] };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) { if (/^(pick|match|eyes)$/.test(sv.mode)) S.mode = sv.mode; if (sv.n >= 2 && sv.n <= 4) S.n = sv.n; if (sv.score) S.score = sv.score; if (Array.isArray(sv.seen)) S.seen = sv.seen.slice(-12); } } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function src(id, k) { return L.IMG + id + "-" + k + ".jpg"; }
	var rnd = L.rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
	var COLORS = ["#2563eb", "#c2410c", "#15803d", "#9333ea"];

	/* ---------- tabs ---------- */
	var tabs = root.querySelectorAll(".pl-tabs [role=tab]");
	function showTab(id) {
		tabs.forEach(function (t) { var on = t.getAttribute("aria-controls") === id; t.setAttribute("aria-selected", on); $(t.getAttribute("aria-controls")).hidden = !on; });
		if (id === "pl-all") allPairs();
		if (id === "pl-sci") studyBars();
	}
	tabs.forEach(function (t) { t.addEventListener("click", function () { showTab(t.getAttribute("aria-controls")); try { history.replaceState(null, "", "#" + t.id.slice(5)); } catch (e) {} }); });
	$("pl-goall").addEventListener("click", function (e) { e.preventDefault(); showTab("pl-all"); });

	/* ---------- picture helpers ---------- */
	var imgCache = {};
	function loadImg(url) { if (!imgCache[url]) imgCache[url] = new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = no; im.src = url; }); return imgCache[url]; }
	// eye strip of a picture as a canvas (3:1), lined up on the two eyes
	function eyeCanvas(id, k) {
		var c = document.createElement("canvas"); c.width = 360; c.height = 120;
		loadImg(src(id, k)).then(function (im) {
			var e = BY[id][k === "o" ? "eo" : "ep"] || L.DEFAULT_EYES, W = im.naturalWidth, H = im.naturalHeight;
			var ax = e[0][0] * W, ay = e[0][1] * H, bx = e[1][0] * W, by = e[1][1] * H, d = Math.hypot(bx - ax, by - ay), cx = (ax + bx) / 2, cy = (ay + by) / 2;
			var g = c.getContext("2d"), sw = d * 2.4, sh = sw / 3;
			g.save(); g.translate(180, 60); g.rotate(-Math.atan2(by - ay, bx - ax)); g.drawImage(im, cx - sw / 2, cy - sh / 2, sw, sh, -180, -60, 360, 120); g.restore();
		});
		return c;
	}
	function tile(id, k, cls, eyes) {
		var b = document.createElement("button"); b.type = "button"; b.className = "pl-tile " + (cls || "") + (eyes ? " is-eye" : "");
		b.dataset.id = id; b.dataset.k = k;
		if (eyes) { var c = eyeCanvas(id, k); c.setAttribute("role", "img"); c.setAttribute("aria-label", (k === "o" ? "An owner's eyes" : "A pet's eyes")); b.appendChild(c); }
		else { var im = document.createElement("img"); im.src = src(id, k); im.alt = k === "o" ? "An owner (illustration)" : "A " + BY[id].pet + " (illustration)"; im.width = 480; im.height = 480; im.loading = "lazy"; b.appendChild(im); }
		return b;
	}

	/* ---------- game ---------- */
	var R = null, picks = {}, selOwner = null, done = false;
	function setMode(m) {
		S.mode = m; save();
		root.querySelectorAll(".pl-modes button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === m); });
		$("pl-nrow").hidden = m !== "match";
		newRound(); scoreBars();
	}
	root.querySelectorAll(".pl-modes button").forEach(function (b) { b.addEventListener("click", function () { setMode(b.dataset.m); }); });
	root.querySelectorAll("#pl-n button").forEach(function (b) { b.addEventListener("click", function () { S.n = +b.dataset.n; root.querySelectorAll("#pl-n button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); }); save(); newRound(); scoreBars(); }); });
	function newRound() {
		R = L.round(L.PAIRS, S.mode, S.n, rnd, S.seen);
		R.owners.forEach(function (id) { S.seen.push(id); }); S.seen = S.seen.slice(-Math.min(12, L.PAIRS.length - 4));
		picks = {}; selOwner = null; done = false;
		$("pl-res").textContent = ""; $("pl-res").className = "pl-res"; $("pl-next").hidden = true;
		draw();
	}
	function row(label) { var r = document.createElement("div"); r.className = "pl-row"; if (label) { var l = document.createElement("div"); l.className = "pl-rowl"; l.textContent = label; r.appendChild(l); } return r; }
	function draw() {
		var B = $("pl-board"), eyes = R.mode === "eyes";
		B.innerHTML = ""; B.className = "pl-board is-" + (R.mode === "match" ? "match" : "pick") + (eyes ? " is-eyes" : "");
		if (R.mode === "match") {
			$("pl-ask").textContent = done ? "Here are the real pairs." : (selOwner ? "Now tap this person's pet." : "Tap an owner, then the pet you think is theirs.");
			var ro = row("Owners"), rp = row("Pets");
			R.owners.forEach(function (id, i) {
				var t = tile(id, "o", "pl-owner"), col = COLORS[i];
				t.appendChild(badge(i + 1, col)); t.setAttribute("aria-label", "Owner " + (i + 1));
				if (selOwner === id) t.classList.add("is-sel");
				if (done) t.classList.add(picks[id] === id ? "is-ok" : "is-bad");
				t.addEventListener("click", function () { if (done) return; selOwner = selOwner === id ? null : id; draw(); });
				ro.appendChild(t);
			});
			var order = done ? R.owners : R.pets;
			order.forEach(function (pid) {
				var t = tile(pid, "p", "pl-pet"), oi = -1;
				Object.keys(picks).forEach(function (o) { if (picks[o] === pid) oi = R.owners.indexOf(o); });
				if (done) oi = R.owners.indexOf(pid);
				if (oi >= 0) { t.appendChild(badge(oi + 1, COLORS[oi])); t.style.borderColor = COLORS[oi]; }
				if (done) { var ok = picks[pid] === pid; t.appendChild(mark(ok)); t.appendChild(cap(BY[pid])); }
				t.setAttribute("aria-label", "Pet" + (oi >= 0 ? ", matched to owner " + (oi + 1) : ""));
				t.addEventListener("click", function () {
					if (done) return;
					if (!selOwner) { var who = Object.keys(picks).filter(function (o) { return picks[o] === pid; })[0]; if (who) { delete picks[who]; draw(); } return; }
					Object.keys(picks).forEach(function (o) { if (picks[o] === pid) delete picks[o]; });
					picks[selOwner] = pid;
					var next = R.owners.filter(function (o) { return !picks[o]; })[0]; selOwner = next || null;
					draw();
				});
				rp.appendChild(t);
			});
			B.appendChild(ro); B.appendChild(rp);
			$("pl-check").hidden = done || Object.keys(picks).length < R.owners.length;
		} else {
			var o = R.owners[0];
			$("pl-ask").textContent = done ? "" : (eyes ? "These are someone's eyes. Which eyes belong to their pet?" : "Which of these two pets belongs to this person?");
			var r1 = row(), r2 = row(), ot = tile(o, "o", "pl-owner", eyes); ot.tabIndex = -1; ot.setAttribute("aria-label", "The owner");
			r1.appendChild(ot);
			R.pets.forEach(function (pid, i) {
				var t = tile(pid, "p", "pl-pet", eyes);
				t.setAttribute("aria-label", "Pet " + (i === 0 ? "A" : "B"));
				t.appendChild(badge(i === 0 ? "A" : "B", "#475569"));
				if (done) { var right = pid === o; if (right || picks.a === pid) { t.classList.add(right ? "is-ok" : "is-bad"); t.appendChild(mark(right)); } if (right) t.appendChild(cap(BY[pid])); }
				t.addEventListener("click", function () { if (done) return; picks.a = pid; finish(); });
				r2.appendChild(t);
			});
			B.appendChild(r1); B.appendChild(r2);
			if (done && eyes) { var r3 = row("The full pictures"); [tile(o, "o"), tile(o, "p")].forEach(function (t) { t.tabIndex = -1; r3.appendChild(t); }); B.appendChild(r3); }
			$("pl-check").hidden = true;
		}
	}
	function badge(t, col) { var s = document.createElement("span"); s.className = "pl-badge"; s.style.background = col; s.textContent = t; return s; }
	function mark(ok) { var s = document.createElement("span"); s.className = "pl-mark"; s.textContent = ok ? "✅" : "❌"; s.setAttribute("aria-label", ok ? "right" : "wrong"); return s; }
	function cap(p) { var s = document.createElement("span"); s.className = "pl-cap"; s.textContent = p.t; return s; }
	function finish() {
		var res = L.check(R, R.mode === "match" ? picks : picks.a);
		L.addScore(S.score, R.mode, res.right, res.of); save();
		done = true; draw();
		var el = $("pl-res");
		if (R.mode === "match") { el.textContent = res.right + " of " + res.of + " right" + (res.right === res.of ? " 🎉" : ""); el.className = "pl-res " + (res.right * 2 >= res.of ? "is-ok" : "is-bad"); }
		else { el.textContent = res.right ? "Right! 🎉" : "Not this time."; el.className = "pl-res " + (res.right ? "is-ok" : "is-bad"); }
		$("pl-next").hidden = false; $("pl-next").focus({ preventScroll: true });
		scoreBars();
	}
	$("pl-check").addEventListener("click", finish);
	$("pl-next").addEventListener("click", newRound);
	$("pl-reset").addEventListener("click", function () { if (!confirm("Reset your game score?")) return; S.score = {}; save(); scoreBars(); });

	function bar(label, v, col, txt) { return '<div class="pl-bar"><span>' + label + '</span><i><span style="width:' + Math.round(Math.max(0, Math.min(1, v)) * 100) + '%;background:' + col + '"></span></i><b>' + (txt != null ? txt : Math.round(v * 100) + "%") + "</b></div>"; }
	var MNAME = { pick: "Which pet is theirs?", match: "Match them up", eyes: "Eyes only" };
	function scoreBars() {
		var m = S.mode, sc = S.score[m], h = "";
		if (sc && sc.n) h += bar("You (" + MNAME[m] + ")", sc.r / sc.n, "var(--pl-you)", Math.round(sc.r / sc.n * 100) + "%");
		else h += bar("You (" + MNAME[m] + ")", 0, "var(--pl-you)", "–");
		var ch = m === "match" ? 1 / S.n : 0.5;
		h += bar("Guessing" + (m === "match" ? " (" + S.n + " pairs)" : ""), ch, "var(--pl-gs)");
		if (m !== "match") { h += bar("Study judges, purebred dogs (2004)", 0.64, "var(--pl-st)", "≈64%"); h += bar("Study judges in Japan (2009)", 0.8, "var(--pl-st)", "≈80%"); }
		$("pl-bars").innerHTML = h;
		var v = sc && sc.n ? L.verdict(sc.r, sc.n, m === "match" ? 1 / S.n : 0.5) : null;
		$("pl-verdict").textContent = sc && sc.n ? "You got " + sc.r + " of " + sc.n + " right. " + v.text : "Play a round to see your score.";
	}
	function studyBars() {
		$("pl-studybars").innerHTML = bar("Guessing", 0.5, "var(--pl-gs)") + bar("Roy & Christenfeld 2004, purebred dogs", 0.64, "var(--pl-st)", "≈64%") + bar("Roy & Christenfeld 2004, mixed breeds", 0.35, "var(--pl-st)", "≈35%") + bar("Nakajima et al. 2009 (Japan)", 0.8, "var(--pl-st)", "≈80%") + (S.score.pick && S.score.pick.n ? bar("You, on this page", S.score.pick.r / S.score.pick.n, "var(--pl-you)") : "");
	}

	/* ---------- all pairs + what the maths would say ---------- */
	var allBuilt = false, analysed = {};
	function imgData(im, max) { var s = Math.min(1, (max || 320) / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * s); c.height = Math.round(im.naturalHeight * s); var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, c.width, c.height); var d = g.getImageData(0, 0, c.width, c.height); return { w: d.width, h: d.height, d: d.data }; }
	function analysePair(id, k) {
		var key = id + k; if (analysed[key]) return analysed[key];
		return (analysed[key] = loadImg(src(id, k)).then(function (im) { return L.analyse(imgData(im), BY[id][k === "o" ? "eo" : "ep"]); }));
	}
	function allPairs() {
		if (allBuilt) return; allBuilt = true;
		var G = $("pl-grid");
		L.PAIRS.forEach(function (p) {
			var b = document.createElement("button"); b.type = "button"; b.className = "pl-pair";
			b.innerHTML = '<span class="pl-pp"><img src="' + src(p.id, "o") + '" alt="Owner (illustration)" width="480" height="480" loading="lazy"><img src="' + src(p.id, "p") + '" alt="' + esc(p.pet) + ' (illustration)" width="480" height="480" loading="lazy"></span><span class="pl-cap"><b>' + esc(p.t) + '</b><span class="pl-mscore" data-id="' + p.id + '">Tap to score it</span></span>';
			b.addEventListener("click", function () { useInCompare(p.id); });
			G.appendChild(b);
		});
		// the machine game: for each owner, would the maths pick their own pet over every other pet of the same kind?
		var ids = L.PAIRS.map(function (p) { return p.id; });
		Promise.all(ids.map(function (id) { return Promise.all([analysePair(id, "o"), analysePair(id, "p")]); })).then(function (all) {
			var A = {}; ids.forEach(function (id, i) { A[id] = all[i]; });
			var wins = 0, tries = 0;
			ids.forEach(function (id) {
				var own = L.compare(A[id][0], A[id][1]).total, el = root.querySelector('.pl-mscore[data-id="' + id + '"]');
				if (el) el.textContent = "Our maths: " + Math.round(own * 100) + "% alike (" + L.band(own) + ")";
				ids.forEach(function (j) { if (j === id) return; tries++; if (own > L.compare(A[id][0], A[j][1]).total) wins++; });
			});
			$("pl-machine").textContent = "Picture maths against people: shown each owner with their own pet and one other pet, the score picks the right one " + Math.round(wins / tries * 100) + "% of the time (" + wins + " of " + tries + " pairings; guessing gets 50%). Can you beat it?";
		}).catch(function () {});
	}

	/* ---------- compare your own ---------- */
	var P = { o: null, p: null };
	function setup(k) {
		var box = $("pl-d-" + k), dz = box.querySelector(".pl-dz"), inp = box.querySelector("input"), cv = dz.querySelector("canvas");
		dz.addEventListener("click", function (e) { if (P[k] && e.target !== dz.querySelector(".pl-change")) return; inp.click(); });
		dz.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !P[k]) { e.preventDefault(); inp.click(); } });
		inp.addEventListener("change", function () { if (inp.files[0]) loadFile(k, inp.files[0]); inp.value = ""; });
		dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("is-over"); });
		dz.addEventListener("dragleave", function () { dz.classList.remove("is-over"); });
		dz.addEventListener("drop", function (e) { e.preventDefault(); dz.classList.remove("is-over"); var f = e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) loadFile(k, f); });
		return { box: box, dz: dz, cv: cv };
	}
	var UI = { o: setup("o"), p: setup("p") };
	document.addEventListener("paste", function (e) {
		if ($("pl-mine").hidden) return;
		var f = Array.prototype.filter.call(e.clipboardData ? e.clipboardData.files : [], function (x) { return /^image\//.test(x.type); })[0];
		if (f) loadFile(!P.o ? "o" : !P.p ? "p" : "p", f);
	});
	function loadFile(k, f) {
		var url = URL.createObjectURL(f), im = new Image();
		im.onload = function () { usePicture(k, im, null); URL.revokeObjectURL(url); };
		im.onerror = function () { alert("That picture could not be opened in this browser."); };
		im.src = url;
	}
	function usePicture(k, im, eyes) {
		var u = UI[k], max = 640, s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
		u.cv.width = Math.round(im.naturalWidth * s); u.cv.height = Math.round(im.naturalHeight * s);
		u.cv.getContext("2d").drawImage(im, 0, 0, u.cv.width, u.cv.height); u.cv.hidden = false;
		u.dz.querySelector(".pl-dzt").hidden = true; u.dz.classList.add("has-img");
		P[k] = { eyes: (eyes || L.DEFAULT_EYES).map(function (e) { return e.slice(); }) };
		u.box.querySelector(".pl-eyehint").hidden = false;
		u.dz.querySelectorAll(".pl-dot,.pl-change").forEach(function (x) { x.remove(); });
		var ch = document.createElement("button"); ch.type = "button"; ch.className = "pl-change"; ch.textContent = "Change photo";
		ch.addEventListener("click", function (e) { e.stopPropagation(); u.box.querySelector("input").click(); }); u.dz.appendChild(ch);
		P[k].eyes.forEach(function (e, i) { u.dz.appendChild(dot(k, i)); });
		placeDots(k); compute();
	}
	function dot(k, i) {
		var d = document.createElement("span"); d.className = "pl-dot"; d.dataset.i = i; d.tabIndex = 0; d.setAttribute("role", "slider"); d.setAttribute("aria-label", (i ? "Right" : "Left") + " eye position (arrow keys move it)");
		d.addEventListener("pointerdown", function (e) {
			e.preventDefault(); e.stopPropagation(); d.setPointerCapture(e.pointerId);
			function mv(ev) { var r = UI[k].cv.getBoundingClientRect(); P[k].eyes[i] = [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))]; placeDots(k); }
			function up() { d.removeEventListener("pointermove", mv); d.removeEventListener("pointerup", up); d.removeEventListener("pointercancel", up); compute(); }
			d.addEventListener("pointermove", mv); d.addEventListener("pointerup", up); d.addEventListener("pointercancel", up);
		});
		d.addEventListener("keydown", function (e) { var st = e.shiftKey ? 0.04 : 0.01, m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key]; if (!m) return; e.preventDefault(); var p = P[k].eyes[i]; p[0] = Math.max(0, Math.min(1, p[0] + m[0])); p[1] = Math.max(0, Math.min(1, p[1] + m[1])); placeDots(k); clearTimeout(d._t); d._t = setTimeout(compute, 250); });
		return d;
	}
	function placeDots(k) {
		var u = UI[k], r = u.cv.getBoundingClientRect(), b = u.dz.getBoundingClientRect();
		u.dz.querySelectorAll(".pl-dot").forEach(function (d) { var e = P[k].eyes[+d.dataset.i]; d.style.left = (r.left - b.left + e[0] * r.width) + "px"; d.style.top = (r.top - b.top + e[1] * r.height) + "px"; });
	}
	window.addEventListener("resize", function () { if (P.o) placeDots("o"); if (P.p) placeDots("p"); });
	// measured at the same size as the "All pairs" scores (320 px), so the two always agree
	function canvasData(cv) { var s = Math.min(1, 320 / Math.max(cv.width, cv.height)), c = document.createElement("canvas"); c.width = Math.round(cv.width * s); c.height = Math.round(cv.height * s); var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(cv, 0, 0, c.width, c.height); var d = g.getImageData(0, 0, c.width, c.height); return { w: d.width, h: d.height, d: d.data }; }
	var lastA = null;
	function compute() {
		if (!P.o || !P.p) return;
		var A = L.analyse(canvasData(UI.o.cv), P.o.eyes), B = L.analyse(canvasData(UI.p.cv), P.p.eyes), s = L.compare(A, B);
		lastA = { A: A, B: B, s: s };
		$("pl-out").hidden = false;
		var pct = Math.round(s.total * 100);
		$("pl-pct").textContent = pct + "%"; $("pl-band").textContent = L.band(s.total);
		$("pl-rfg").style.strokeDashoffset = (326.7 * (1 - s.total)).toFixed(1);
		$("pl-parts").innerHTML = Object.keys(L.WEIGHTS).map(function (key) { return '<div class="pl-part">' + bar(L.LABELS[key][0], s[key], "var(--accent)") + "<small>" + L.LABELS[key][1] + "</small></div>"; }).join("");
		function pal(x, who) { return "<div><b style='min-width:4.2em'>" + who + "</b>" + x.palette.map(function (c) { return '<span title="' + L.hex(c.rgb) + '" style="width:' + Math.max(0.6, c.w * 9).toFixed(2) + 'em;background:' + L.hex(c.rgb) + '"></span>'; }).join("") + "</div>"; }
		$("pl-pal").innerHTML = pal(A, "Owner") + pal(B, "Pet");
		$("pl-hair").innerHTML = "<div><b style='min-width:4.2em'>Hair</b><span style='width:3em;background:" + L.hex(A.hair.rgb) + "'></span> " + L.hex(A.hair.rgb) + "</div><div><b style='min-width:4.2em'>Fur</b><span style='width:3em;background:" + L.hex(B.hair.rgb) + "'></span> " + L.hex(B.hair.rgb) + "</div>";
		var st = $("pl-strips"); st.innerHTML = "";
		[A.strip, B.strip].forEach(function (S2) { var c = document.createElement("canvas"); c.width = S2.w; c.height = S2.h; var g = c.getContext("2d"), id = g.createImageData(S2.w, S2.h); for (var i = 0; i < S2.g.length; i++) { var v = S2.g[i]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); st.appendChild(c); });
	}
	function useInCompare(id) {
		showTab("pl-mine");
		Promise.all([loadImg(src(id, "o")), loadImg(src(id, "p"))]).then(function (ims) { usePicture("o", ims[0], BY[id].eo); usePicture("p", ims[1], BY[id].ep); $("pl-out").scrollIntoView({ behavior: "smooth", block: "nearest" }); });
	}
	$("pl-try").addEventListener("click", function () { useInCompare(L.PAIRS[Math.floor(rnd() * L.PAIRS.length)].id); });
	$("pl-card").addEventListener("click", function () {
		if (!lastA) return;
		var c = document.createElement("canvas"); c.width = 1200; c.height = 700; var g = c.getContext("2d");
		g.fillStyle = "#fbf7ef"; g.fillRect(0, 0, 1200, 700);
		[UI.o.cv, UI.p.cv].forEach(function (cv, i) { var s = Math.max(480 / cv.width, 480 / cv.height), w = cv.width * s, h = cv.height * s, x = 60 + i * 600; g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, 60, 480, 480, 24) : g.rect(x, 60, 480, 480); g.clip(); g.drawImage(cv, x + (480 - w) / 2, 60 + (480 - h) / 2, w, h); g.restore(); });
		g.fillStyle = "#c2410c"; g.beginPath(); g.arc(600, 300, 92, 0, Math.PI * 2); g.fill();
		g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "800 56px system-ui, sans-serif"; g.fillText(Math.round(lastA.s.total * 100) + "%", 600, 318);
		g.fillStyle = "#3a2f22"; g.font = "800 46px system-ui, sans-serif"; g.fillText(L.band(lastA.s.total), 600, 610);
		g.font = "400 26px system-ui, sans-serif"; g.fillStyle = "#5b5560"; g.fillText("Pet & Owner Lookalike score, for fun · mes.fm/pet-lookalike", 600, 660);
		c.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "pet-lookalike.png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }, "image/png");
	});

	/* ---------- start ---------- */
	root.querySelectorAll(".pl-modes button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === S.mode); });
	root.querySelectorAll("#pl-n button").forEach(function (b) { b.setAttribute("aria-pressed", +b.dataset.n === S.n); });
	$("pl-nrow").hidden = S.mode !== "match";
	newRound(); scoreBars();
	var h = (location.hash || "").slice(1); if (/^(mine|all|sci)$/.test(h)) showTab("pl-" + h);
	window.MESLookDebug = { S: S, round: function () { return R; }, answer: function (a) { if (R.mode === "match") { picks = a; finish(); } else { picks.a = a; finish(); } }, compare: useInCompare };
})();
