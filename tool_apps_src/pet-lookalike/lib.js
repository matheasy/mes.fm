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
