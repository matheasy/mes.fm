/* MESRG: the engine of MES Random Generators (tool_apps_src/random-generators). Pure logic, no page code; runs in the browser and in node
   (tests: node tool_apps_src/random-generators-tests.js). The random numbers come from MESRand (tool_apps_src/random/lib.js, shared with
   the Random Number Generator and Dice Roller): unbiased picks, seeded so that a link shows the same result again.
   A generator = {id, icon, name, group, about, opts: [option], ex: [[label, options]], use: [ideas], n: [default, max], make(r, o, i, ctx) -> item}
   An item     = {t: main text, s: small text, e: picture, k: kind of card, ...}; run() asks make() again while a text is already used.
   A result is described by its steps [{s: seed, k: [places kept from before]}], so "lock these and draw again" also fits in a link. */
(function (root) {
	"use strict";
	var isNode = typeof module !== "undefined" && module.exports;
	var R = root.MESRand || (isNode ? require("../random/lib.js") : null);
	function D() { return root.MESRGData || (isNode ? require("./data.js") : null); }
	function pick(r, a) { return a[R.below(r, a.length)]; }
	function chance(r, p) { return R.unit(r) < p; }
	function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
	function pad(n, w) { n = String(n); while (n.length < (w || 2)) n = "0" + n; return n; }
	function int(v, d, lo, hi) { v = Math.round(Number(v)); if (!isFinite(v)) v = d; return Math.max(lo, Math.min(hi, v)); }
	function fold(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
	function lines(t) { return String(t || "").split(/\n|,|;/).map(function (x) { return x.trim(); }).filter(Boolean); }
	function an(s) { return (/^[aeiou]/i.test(s) && !/^(uni|use|eu|one)/i.test(s) ? "an " : "a ") + s; }

	/* one-character pictures get the "show as a colour picture" mark, else ☀ ✂ ❄ come out as plain black signs */
	function emo(e) { return Array.from(e).length === 1 ? e + "\ufe0f" : e; }

	/* ---------- words ---------- */
	var picCache = null;
	function pics() {
		if (!picCache) picCache = D().pic.map(function (x) { var m = /^([^a-z]+)([a-z]+)$/i.exec(x); return { e: emo(m[1]), w: m[2] }; });
		return picCache;
	}
	var wordCache = {};
	function wordPool(type) {
		if (wordCache[type]) return wordCache[type];
		var d = D(), out = [];
		function add(a, k) { a.forEach(function (w) { out.push({ w: w, k: k }); }); }
		if (type === "pic") pics().forEach(function (p) { out.push({ w: p.w, k: "noun", e: p.e }); });
		if (type === "noun" || type === "any") { pics().forEach(function (p) { out.push({ w: p.w, k: "noun", e: p.e }); }); var have = {}; out.forEach(function (o) { have[o.w] = 1; }); add(d.noun.filter(function (w) { return !have[w]; }), "noun"); }
		if (type === "verb" || type === "any") add(d.verb, "verb");
		if (type === "adj" || type === "any") add(d.adj, "adjective");
		if (type === "adv" || type === "any") add(d.adv, "adverb");
		return (wordCache[type] = out);
	}
	function words(o) {
		var lo = o.min === "" || o.min == null ? 1 : int(o.min, 1, 1, 20), hi = o.max === "" || o.max == null ? 20 : int(o.max, 20, 1, 20), a = String(o.start || "").toLowerCase().trim(), z = String(o.end || "").toLowerCase().trim();
		if (lo > hi) { var t = lo; lo = hi; hi = t; }
		return wordPool(o.type || "any").filter(function (x) { return x.w.length >= lo && x.w.length <= hi && (!a || x.w.indexOf(a) === 0) && (!z || x.w.slice(-z.length) === z); });
	}
	function syllables(w) { /* a fair guess, for the made-up words and the username lengths */
		var m = w.toLowerCase().replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").match(/[aeiouy]{1,2}/g); return m ? m.length : 1;
	}
	var ON = "b bl br c ch cl cr d dr f fl fr g gl gr h j k l m n p pl pr qu r s sh sk sl sm sn sp st str t th tr v w z".split(" "), NU = "a e i o u ai ee oo ou".split(" "), CO = "b ck d ff g l ll m n nd ng nk nt p r rk rt s sh sk st t x zz".split(" ");
	function nonsense(r, syl) { var s = ""; for (var i = 0; i < syl; i++) s += (i && chance(r, 0.25) ? "" : pick(r, ON)) + pick(r, NU) + (i === syl - 1 || chance(r, 0.35) ? pick(r, CO) : ""); return s.replace(/(.)\1\1+/g, "$1$1"); }

	/* ---------- colours ---------- */
	function hsl2rgb(h, s, l) { s /= 100; l /= 100; var a = s * Math.min(l, 1 - l); function f(n) { var k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); } return [f(0), f(8), f(4)]; }
	function hex(rgb) { return "#" + rgb.map(function (v) { return pad(v.toString(16)); }).join(""); }
	function rgb2hsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [Math.round(h * 60) % 360, Math.round(s * 100), Math.round(l * 100)]; }
	function lum(c) { var a = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
	function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
	function inkOn(c) { return contrast(c, [255, 255, 255]) >= contrast(c, [17, 17, 17]) ? "#ffffff" : "#111111"; }
	function colourName(h, s, l) {
		if (l > 95) return "white"; if (l < 7) return "black"; if (s < 9) return (l > 70 ? "light " : l < 35 ? "dark " : "") + "grey";
		var N = [[12, "red"], [38, "orange"], [50, "amber"], [66, "yellow"], [90, "lime"], [150, "green"], [175, "teal"], [198, "cyan"], [222, "sky blue"], [252, "blue"], [280, "violet"], [310, "purple"], [340, "pink"], [361, "red"]], n = "red";
		for (var i = 0; i < N.length; i++) if (h < N[i][0]) { n = N[i][1]; break; }
		if (n === "orange" && l < 40) n = "brown";
		return (l > 78 ? "pale " : l < 28 ? "deep " : s < 35 ? "muted " : s > 85 && l > 40 && l < 65 ? "bright " : "") + n;
	}
	function colourItem(rgb) { var h = rgb2hsl(rgb), x = hex(rgb).toUpperCase(); return { hex: x, rgb: rgb, hsl: h, name: colourName(h[0], h[1], h[2]), ink: inkOn(rgb) }; }
	var MOODS = { any: null, pastel: [[35, 75], [78, 90]], bright: [[75, 100], [45, 60]], dark: [[25, 80], [12, 30]], muted: [[10, 35], [35, 65]] };
	function rndColour(r, mood, hue) {
		if (!MOODS[mood] && hue == null) return [R.below(r, 256), R.below(r, 256), R.below(r, 256)];
		var m = MOODS[mood] || [[40, 90], [30, 75]]; return hsl2rgb(hue == null ? R.below(r, 360) : (hue + 360) % 360, R.intIn(r, m[0][0], m[0][1]), R.intIn(r, m[1][0], m[1][1]));
	}
	var SCHEMES = { analogous: [0, 25, 50, 75, 100], complementary: [0, 8, 180, 188, 172], triadic: [0, 120, 240, 0, 120], split: [0, 150, 210, 0, 180], mono: [0, 0, 0, 0, 0] };

	/* ---------- pictures (SVG text) ---------- */
	function f1(n) { return Math.round(n * 10) / 10; }
	function pal5(r) { var h = R.below(r, 360), sc = pick(r, ["analogous", "complementary", "triadic", "split"]), off = SCHEMES[sc]; return off.map(function (d, i) { return hex(hsl2rgb((h + d) % 360, R.intIn(r, 45, 85), [28, 45, 60, 74, 90][i])); }); }
	var ART = {
		bauhaus: function (r, p) { var s = ""; for (var y = 0; y < 5; y++) for (var x = 0; x < 5; x++) { var X = x * 80, Y = y * 80, c = R.shuffle(r, p), k = R.below(r, 6), q = R.below(r, 4) * 90; s += '<rect x="' + X + '" y="' + Y + '" width="81" height="81" fill="' + c[0] + '"/><g transform="rotate(' + q + " " + (X + 40) + " " + (Y + 40) + ')">' + (k === 0 ? '<circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="30" fill="' + c[1] + '"/>' : k === 1 ? '<path d="M' + X + " " + Y + "h80a80 80 0 0 1-80 80z" + '" fill="' + c[1] + '"/>' : k === 2 ? '<path d="M' + X + " " + Y + "h80l-80 80z" + '" fill="' + c[1] + '"/>' : k === 3 ? '<path d="M' + X + " " + (Y + 40) + "a40 40 0 0 1 80 0z" + '" fill="' + c[1] + '"/><path d="M' + X + " " + (Y + 80) + "a40 40 0 0 1 80 0z" + '" fill="' + c[2] + '"/>' : k === 4 ? '<rect x="' + X + '" y="' + Y + '" width="40" height="80" fill="' + c[1] + '"/><circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="16" fill="' + c[2] + '"/>' : '<circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="34" fill="' + c[1] + '"/><circle cx="' + (X + 40) + '" cy="' + (Y + 40) + '" r="16" fill="' + c[2] + '"/>') + "</g>"; } return s; },
		tiles: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>', c = p[0]; for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) { var X = x * 50, Y = y * 50, a = R.below(r, 2); s += '<path d="' + (a ? "M" + (X + 25) + " " + Y + "A25 25 0 0 1 " + X + " " + (Y + 25) + "M" + (X + 50) + " " + (Y + 25) + "A25 25 0 0 0 " + (X + 25) + " " + (Y + 50) : "M" + (X + 25) + " " + Y + "A25 25 0 0 0 " + (X + 50) + " " + (Y + 25) + "M" + X + " " + (Y + 25) + "A25 25 0 0 1 " + (X + 25) + " " + (Y + 50)) + '" fill="none" stroke="' + c + '" stroke-width="13"/>'; } return s; },
		waves: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/><circle cx="' + R.intIn(r, 80, 320) + '" cy="' + R.intIn(r, 60, 130) + '" r="' + R.intIn(r, 28, 55) + '" fill="' + p[2] + '"/>'; for (var i = 0; i < 5; i++) { var base = 150 + i * 50, a = R.intIn(r, 14, 38), ph = R.unit(r) * 6.28, q = 0.6 + R.unit(r) * 1.3, d = "M0 400"; for (var x = 0; x <= 400; x += 20) d += "L" + x + " " + f1(base + a * Math.sin(ph + x / 400 * 6.28 * q)); s += '<path d="' + d + 'L400 400z" fill="' + p[(3 - i + 5) % 4] + '" opacity="0.88"/>'; } return s; },
		bubbles: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>', got = [], g = 0; while (got.length < 45 && g++ < 900) { var c = [R.intIn(r, 10, 390), R.intIn(r, 10, 390), R.intIn(r, 6, got.length < 8 ? 62 : 26)]; if (got.every(function (b) { return Math.hypot(b[0] - c[0], b[1] - c[1]) > b[2] + c[2] + 3; })) { got.push(c); s += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="' + p[R.below(r, 4)] + '"/>'; } } return s; },
		rays: function (r, p) { var n = R.intIn(r, 5, 12) * 4, cx = R.intIn(r, 120, 280), cy = R.intIn(r, 120, 280), s = '<rect width="400" height="400" fill="' + p[4] + '"/>'; for (var i = 0; i < n; i++) { var a = i / n * 6.2832, b = (i + 1) / n * 6.2832; s += '<path d="M' + cx + " " + cy + "L" + f1(cx + 600 * Math.cos(a)) + " " + f1(cy + 600 * Math.sin(a)) + "L" + f1(cx + 600 * Math.cos(b)) + " " + f1(cy + 600 * Math.sin(b)) + 'z" fill="' + p[i % 4] + '"/>'; } for (var k = 4; k > 0; k--) s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + k * 24 + '" fill="' + p[k % 5] + '"/>'; return s; },
		sprite: function (r, p) { var s = '<rect width="400" height="400" fill="' + p[4] + '"/>'; for (var y = 0; y < 8; y++) for (var x = 0; x < 4; x++) if (chance(r, 0.52)) { var c = p[R.below(r, 3)]; s += '<rect x="' + (40 + x * 40) + '" y="' + (40 + y * 40) + '" width="40.5" height="40.5" fill="' + c + '"/><rect x="' + (320 - x * 40) + '" y="' + (40 + y * 40) + '" width="40.5" height="40.5" fill="' + c + '"/>'; } return s; }
	};
	function monster(r) {
		var h = R.below(r, 360), body = hex(hsl2rgb(h, 65, 58)), dark = hex(hsl2rgb(h, 60, 38)), light = hex(hsl2rgb((h + 30) % 360, 80, 80)), bg = hex(hsl2rgb((h + 180) % 360, 55, 90)), s = '<rect width="400" height="400" fill="' + bg + '"/>', i;
		var top = R.below(r, 4), eyes = pick(r, [1, 2, 2, 3, 4]), rx = R.intIn(r, 95, 135), ry = R.intIn(r, 95, 130), cy = 225;
		[-1, 1].forEach(function (d) { s += '<path d="M' + (200 + d * (rx - 12)) + " " + cy + "q" + d * 55 + " " + R.intIn(r, -70, 40) + " " + d * 45 + " " + R.intIn(r, -50, 60) + '" stroke="' + dark + '" stroke-width="18" stroke-linecap="round" fill="none"/>'; });
		[-1, 1].forEach(function (d) { s += '<ellipse cx="' + (200 + d * 45) + '" cy="' + (cy + ry + 6) + '" rx="30" ry="16" fill="' + dark + '"/>'; });
		if (top === 0) [-1, 1].forEach(function (d) { s += '<path d="M' + (200 + d * 60) + " " + (cy - ry + 25) + "l" + d * 28 + " -70 l" + d * 12 + ' 85z" fill="' + light + '"/>'; });
		if (top === 1) [-1, 0, 1].forEach(function (d) { s += '<path d="M' + (200 + d * 40) + " " + (cy - ry + 12) + "q" + d * 10 + " -45 " + d * 25 + ' -55" stroke="' + dark + '" stroke-width="7" fill="none"/><circle cx="' + (200 + d * 65) + '" cy="' + (cy - ry - 45) + '" r="12" fill="' + light + '"/>'; });
		if (top === 2) for (i = -3; i <= 3; i++) s += '<path d="M' + (188 + i * 24) + " " + (cy - ry + 26 + Math.abs(i) * 5) + 'l12 -44 l12 44z" fill="' + dark + '"/>';
		if (top === 3) [-1, 1].forEach(function (d) { s += '<circle cx="' + (200 + d * rx * 0.75) + '" cy="' + (cy - ry * 0.75) + '" r="32" fill="' + body + '" stroke="' + dark + '" stroke-width="6"/>'; });
		s += '<ellipse cx="200" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + body + '"/><ellipse cx="200" cy="' + (cy + 45) + '" rx="' + (rx * 0.6) + '" ry="' + (ry * 0.5) + '" fill="' + light + '" opacity="0.55"/>';
		for (i = 0; i < 6; i++) s += '<circle cx="' + (200 + R.intIn(r, -70, 70)) + '" cy="' + (cy + R.intIn(r, 5, 80)) + '" r="' + R.intIn(r, 3, 9) + '" fill="' + dark + '" opacity="0.35"/>';
		var er = eyes === 1 ? 40 : eyes === 2 ? 28 : 20, look = R.intIn(r, -7, 7), ly = R.intIn(r, -5, 7);
		for (i = 0; i < eyes; i++) { var ex = 200 + (i - (eyes - 1) / 2) * (er * 2 + 8), ey = cy - 40 - (eyes > 2 && i % 2 ? 14 : 0); s += '<circle cx="' + ex + '" cy="' + ey + '" r="' + er + '" fill="#fff" stroke="' + dark + '" stroke-width="4"/><circle cx="' + (ex + look) + '" cy="' + (ey + ly) + '" r="' + f1(er * 0.45) + '" fill="#1b1b1b"/><circle cx="' + (ex + look + 4) + '" cy="' + (ey + ly - 4) + '" r="' + f1(er * 0.15) + '" fill="#fff"/>'; }
		var m = R.below(r, 4), my = cy + 30;
		s += m === 0 ? '<path d="M150 ' + my + "q50 55 100 0z" + '" fill="' + dark + '"/><path d="M170 ' + my + 'l9 16 l9 -16zM212 ' + my + 'l9 16 l9 -16z" fill="#fff"/>' : m === 1 ? '<ellipse cx="200" cy="' + (my + 14) + '" rx="22" ry="18" fill="' + dark + '"/>' : m === 2 ? '<path d="M155 ' + (my + 6) + 'q45 34 90 0" stroke="' + dark + '" stroke-width="8" fill="none" stroke-linecap="round"/>' : '<rect x="150" y="' + my + '" width="100" height="28" rx="12" fill="' + dark + '"/><path d="M160 ' + my + "h14v13h-14zM184 " + my + "h14v13h-14zM208 " + my + "h14v13h-14zM230 " + my + 'h12v13h-12z" fill="#fff"/>';
		return s;
	}
	function svg(inner) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' + inner + "</svg>"; }

	/* ---------- the world ---------- */
	var worldCache = null;
	function world() { if (!worldCache) worldCache = D().world.map(function (x) { var p = x.split(","); return { c: p[0], n: p[1], cap: p[2], k: p[3] }; }); return worldCache; }
	function flag(cc) { return String.fromCodePoint.apply(null, cc.split("").map(function (c) { return 127397 + c.charCodeAt(0); })); }
	function inRing(x, y, ring) { var c = false; for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) { var a = ring[i], b = ring[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
	/* geo = [{n: name, p: [[outer ring, hole, ...], ...]}] (app.js reads it from /maps/data/countries-110m.json) */
	function whereIs(geo, lon, lat) { if (lat < -84) return "Antarctica"; /* the shape is cut off near 84.7 S */ for (var i = 0; i < geo.length; i++) for (var j = 0; j < geo[i].p.length; j++) { var g = geo[i].p[j]; for (var s = -360; s <= 360; s += 360) if (inRing(lon + s, lat, g[0]) && !g.slice(1).some(function (h) { return inRing(lon + s, lat, h); })) return geo[i].n; } return ""; }
	/* TopoJSON -> geo. A shape that crosses the date line (Russia, Fiji) is unrolled past 180 degrees so its outline stays in one piece; the edge along the pole (Antarctica) is a real edge */
	function readGeo(t) {
		var sc = t.transform.scale, tr = t.transform.translate, arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; }); });
		function ring(ids) { var o = [], off = 0; ids.forEach(function (i, k) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; o = o.concat(k ? a.slice(1) : a); }); return o.map(function (p, i) { if (i) { var q = o[i - 1], d = p[0] - q[0]; if (Math.abs(d) > 180 && !(p[1] < -84 && q[1] < -84)) off += d > 0 ? -360 : 360; } return [p[0] + off, p[1]]; }); }
		return t.objects.countries.geometries.filter(function (x) { return x.arcs; }).map(function (x) { return { n: x.properties.name, p: (x.type === "Polygon" ? [x.arcs] : x.arcs).map(function (p) { return p.map(ring); }) }; });
	}
	function latlon(la, lo) { return Math.abs(la).toFixed(3) + "° " + (la < 0 ? "S" : "N") + ", " + Math.abs(lo).toFixed(3) + "° " + (lo < 0 ? "W" : "E"); }

	/* ---------- dates ---------- */
	function dayNo(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null; var t = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5, d = new Date(t * 864e5); return d.getUTCMonth() + 1 === +m[2] ? t : null; }
	var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	function iso(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }

	/* ---------- teams ---------- */
	/* people = [{n: name, w: skill}], k teams; even head counts (they differ by one at most). balance: strongest first, snake order with a random
	   start among equals, then swaps between teams while a swap brings the totals closer */
	function teams(r, people, k, balance) {
		k = Math.max(1, Math.min(k, people.length)); var T = [], i; for (i = 0; i < k; i++) T.push([]);
		var a = R.shuffle(r, people);
		if (!balance) { a.forEach(function (p, j) { T[j % k].push(p); }); return R.shuffle(r, T); }
		a.sort(function (x, y) { return y.w - x.w; });
		a.forEach(function (p, j) { var q = j % (2 * k); T[q < k ? q : 2 * k - 1 - q].push(p); });
		function sum(t) { return t.reduce(function (s, p) { return s + p.w; }, 0); }
		function bad() { var m = T.map(function (t) { return sum(t) / t.length; }), avg = m.reduce(function (s, v) { return s + v; }, 0) / k; return m.reduce(function (s, v) { return s + (v - avg) * (v - avg); }, 0); }
		var cur = bad(), moved = true, guard = 0;
		while (moved && guard++ < 60) { moved = false; for (var x = 0; x < k; x++) for (var y = x + 1; y < k; y++) for (var p = 0; p < T[x].length; p++) for (var q2 = 0; q2 < T[y].length; q2++) { var t = T[x][p]; T[x][p] = T[y][q2]; T[y][q2] = t; var b = bad(); if (b < cur - 1e-9) { cur = b; moved = true; } else { t = T[x][p]; T[x][p] = T[y][q2]; T[y][q2] = t; } } }
		return R.shuffle(r, T);
	}
	/* "Ann 4" / "Ann*4" / "Ann (4)" = name with a skill number */
	function parsePeople(text) { return lines(text).slice(0, 500).map(function (x) { var m = /^(.*?)[\s*:(]+(\d+(?:\.\d+)?)\)?$/.exec(x); return m && m[1].trim() ? { n: m[1].trim(), w: +m[2] } : { n: x, w: 1 }; }); }
	/* gift exchange: a random one-way ring, so nobody draws themselves and no two people simply swap (3 or more people). apart = pairs that must not draw each other */
	function gifts(r, names, apart) {
		if (names.length < 2) return null; var no = {}; (apart || []).forEach(function (p) { no[p[0] + "\n" + p[1]] = no[p[1] + "\n" + p[0]] = 1; });
		for (var t = 0; t < 4000; t++) { var a = R.shuffle(r, names), ok = true; for (var i = 0; i < a.length && ok; i++) if (no[a[i] + "\n" + a[(i + 1) % a.length]]) ok = false; if (ok) return a.map(function (n, j) { return [n, a[(j + 1) % a.length]]; }); }
		return null;
	}
	/* wheel: entries "Pizza" or "Pizza x3" (three slices' worth); returns the winner and where inside its slice the pointer stops */
	function parseWheel(text) { return lines(text).slice(0, 200).map(function (x) { var m = /^(.*\S)\s*[x×*]\s*(\d{1,3})$/i.exec(x); return m && +m[2] > 0 ? { n: m[1], w: +m[2] } : { n: x, w: 1 }; }); }
	function spin(r, items) { var tot = items.reduce(function (s, x) { return s + x.w; }, 0), v = R.below(r, tot), at = 0; for (var i = 0; i < items.length; i++) { if (v < at + items[i].w) return { i: i, frac: (at + items[i].w * (0.08 + 0.84 * R.unit(r))) / tot, share: items[i].w / tot }; at += items[i].w; } }

	/* ---------- generators ---------- */
	var S = function (k, label, choices, d, note) { return { k: k, label: label, type: "sel", c: choices, d: d, note: note }; }, T = function (k, label, d, ph, max) { return { k: k, label: label, type: "text", d: d, ph: ph || "", max: max || 40 }; }, N = function (k, label, d, lo, hi) { return { k: k, label: label, type: "num", d: d, lo: lo, hi: hi }; }, A = function (k, label, d, ph) { return { k: k, label: label, type: "area", d: d, ph: ph, priv: true }; }, B = function (k, label, d) { return { k: k, label: label, type: "check", d: !!d }; };
	function regionChoices() { var o = [["mix", "🌍 All together"]], n = D().names; Object.keys(n).forEach(function (k) { o.push([k, n[k][0]]); }); return o; }
	var PEOPLE = "Ann\nBen\nChloe\nDev\nElla\nFinn\nGrace\nHugo";
	var G = [
		/* words */
		{ id: "words", icon: "📖", name: "Random words", group: "Words", about: "Nouns, verbs, adjectives and adverbs, by length or first letter.", n: [6, 50],
			opts: [S("type", "Kind", [["any", "Any kind"], ["noun", "Nouns"], ["pic", "Things with a picture"], ["verb", "Verbs"], ["adj", "Adjectives"], ["adv", "Adverbs"]], "any"), T("start", "Starts with", "", "s", 6), T("end", "Ends with", "", "er", 6), N("min", "Shortest", "", 1, 20), N("max", "Longest", "", 1, 20)],
			ex: [["5 things to draw", { type: "pic", n: 5 }], ["3 adjectives for a poem", { type: "adj", n: 3 }], ["10 verbs for class", { type: "verb", n: 10 }], ["Words starting with S", { start: "s", n: 8 }], ["Short words, 3 or 4 letters", { min: 3, max: 4, n: 10 }], ["Long words, 9 letters or more", { min: 9, n: 6 }]],
			use: ["Write one sentence that uses every word on the screen.", "Pictionary: draw the first word, no letters allowed.", "Learning English? Say what each word means, then press it to check the dictionary."],
			size: function (o) { return words(o).length; }, make: function (r, o) { var p = words(o); if (!p.length) return null; var x = pick(r, p); return { k: "word", t: x.w, s: x.k, e: x.e, href: "/define/" + encodeURIComponent(x.w) }; } },
		{ id: "sentences", icon: "✍️", name: "Random sentences", group: "Words", about: "Complete, slightly silly sentences.", n: [4, 30],
			opts: [S("len", "Length", [["mix", "Mixed"], ["short", "Short"], ["long", "Long"]], "mix")], ex: [["3 short ones", { len: "short", n: 3 }], ["Typing practice", { len: "long", n: 6 }], ["One story starter", { len: "long", n: 1 }]], use: ["Use one as the first line of a story.", "Translate them into the language you are learning.", "Read them aloud with a serious face: whoever laughs loses."],
			make: function (r, o) { var d = D(), long = o.len === "long" || (o.len !== "short" && chance(r, 0.5)), who = pick(r, d.who), s; var ob = pics()[R.below(r, pics().length)].w, adj = pick(r, d.adj);
				var unc = /^(corn|ice|money|music|rice|water|art|bacon|bread|broccoli|butter|cheese|coffee|garlic|honey|juice|milk|pasta|popcorn|salt|soap|sushi|tea|thread|tissue|wine|yarn|yoga|garbage|fishing|surfing|tennis|chess|football|soccer|basketball|volleyball|snow|rain|wind|fog|fire|library|jeans|glasses|scissors|lips|headphones|fireworks|dice)$/;
				var obj = unc.test(ob) ? "the " + adj + " " + ob : chance(r, 0.4) ? "the " + adj + " " + ob : an(adj + " " + ob);
				s = chance(r, 0.65) ? who + (chance(r, 0.3) ? " " + pick(r, ["quietly", "suddenly", "carefully", "proudly", "secretly", "happily"]) : "") + " " + pick(r, d.vtd) + " " + obj : who + " " + pick(r, d.vid);
				if (long) s += " " + pick(r, d.where) + (chance(r, 0.6) ? " " + pick(r, d.why) : ""); return { k: "line", t: cap(s) + "." }; } },
		{ id: "letters", icon: "🔤", name: "Random letters", group: "Words", about: "Letters for word games, with a round of categories.", n: [1, 100],
			opts: [S("set", "Letters", [["all", "A to Z"], ["easy", "Without Q, X, Y and Z"], ["vow", "Vowels"], ["con", "Consonants"], ["scr", "As common as in English"], ["grk", "Greek letters"]], "easy"), B("low", "Small letters")], ex: [["Name-a-thing round", { set: "easy", n: 1 }], ["7 tiles for a word", { set: "scr", n: 7 }], ["Greek letter", { set: "grk", n: 1 }]], use: ["Name a country, an animal, a food and a job that start with the letter: fastest wins.", "Draw 7 tiles and make the longest word you can."], dup: true,
			make: function (r, o) { var a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), s = o.set, m; if (s === "easy") a = a.filter(function (c) { return "QXYZ".indexOf(c) < 0; }); if (s === "vow") a = "AEIOU".split(""); if (s === "con") a = a.filter(function (c) { return "AEIOU".indexOf(c) < 0; }); if (s === "grk") a = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ".split(""); if (s === "scr") a = "EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ".split(""); m = pick(r, a); if (s === "grk") return { k: "big", t: o.low ? m.toLowerCase() : m, s: "Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega".split(" ")["ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ".indexOf(m)] }; return { k: "big", t: o.low ? m.toLowerCase() : m }; } },
		{ id: "madeup", icon: "🪄", name: "Made-up words", group: "Words", about: "Words that do not exist, yet. With a meaning to defend.", n: [6, 50], opts: [S("syl", "Syllables", [["0", "Mixed"], ["1", "1"], ["2", "2"], ["3", "3"]], "0"), B("def", "Invent a meaning", true)], ex: [["Planet names", { syl: "3", def: false, n: 5 }], ["New dictionary entries", { syl: "2", def: true, n: 4 }]], use: ["Bluffing game: everybody writes a meaning, then vote for the best one.", "Name a planet, a spell, a product or a cat."],
			make: function (r, o) { var d = D(), s = +o.syl || R.intIn(r, 1, 3), w = nonsense(r, s), k = R.below(r, 3); return { k: "word", t: w, s: !o.def ? "" : k === 0 ? "noun: " + an(pick(r, d.adj) + " feeling you get " + pick(r, d.where)) : k === 1 ? "verb: to " + pick(r, d.verb) + " like " + pick(r, d.who) : "adjective: more " + pick(r, d.adj) + " than " + pick(r, d.adj) }; } },
		/* names */
		{ id: "names", icon: "🧑", name: "People names", group: "Names", about: "First names and surnames from 12 languages and regions.", n: [6, 100],
			opts: [S("reg", "From", regionChoices, "mix"), S("sex", "First names", [["any", "Girls and boys"], ["f", "Girls"], ["m", "Boys"]], "any"), S("form", "Show", [["full", "First name + surname"], ["first", "First name only"], ["last", "Surname only"]], "full")],
			ex: [["Characters for a novel", { reg: "mix", form: "full", n: 6 }], ["Girl names", { sex: "f", form: "first", n: 8 }], ["Boy names", { sex: "m", form: "first", n: 8 }], ["Japanese names", { reg: "ja", n: 5 }], ["Italian surnames", { reg: "it", form: "last", n: 8 }]], use: ["Name the people in your story, game or test data.", "Read the list aloud to find a name that fits.", "In China, Japan, Korea and Hungary the surname usually comes first; this list puts the first name first."],
			make: function (r, o) { var n = D().names, keys = Object.keys(n), k = o.reg && n[o.reg] ? o.reg : pick(r, keys), g = o.sex === "f" ? 0 : o.sex === "m" ? 1 : R.below(r, 2), f = pick(r, n[k][1 + g]), s = pick(r, n[k][3]); return { k: "name", t: o.form === "first" ? f : o.form === "last" ? s : f + " " + s, s: n[k][0] + (o.form === "last" ? "" : g ? ", boy" : ", girl"), hue: (f.length * 47 + f.charCodeAt(0) * 13 + s.charCodeAt(0) * 29) % 360, ini: o.form === "first" ? f[0] : o.form === "last" ? s[0] : f[0] + s[0] }; } },
		{ id: "fantasy", icon: "🧝", name: "Fantasy names", group: "Names", about: "Elves, heroes and villains, with or without a title.", n: [6, 60], opts: [B("title", "Add a title", true), S("len", "Length", [["0", "Mixed"], ["2", "Short"], ["3", "Long"]], "0")], ex: [["Party of 4 heroes", { title: true, n: 4 }], ["Short names", { title: false, len: "2", n: 8 }]], use: ["Tabletop games: name the whole tavern in one press.", "Lock the ones you like and draw the rest again."],
			make: function (r, o) { var d = D(), s = pick(r, d.fanA) + (o.len === "3" || (o.len !== "2" && chance(r, 0.45)) ? pick(r, d.fanB) : "") + pick(r, d.fanC); s = s.replace(/([a-z])\1\1+/g, "$1$1"); return { k: "name", t: s + (o.title ? " " + pick(r, d.fanT) : ""), hue: R.below(r, 360), ini: s[0] }; } },
		{ id: "groupnames", icon: "🏷️", name: "Team, band, business and pet names", group: "Names", about: "Names for a team, a quiz night, a band, a shop, a user name or a pet.", n: [6, 50],
			opts: [S("kind", "Name for", [["team", "🏆 A team"], ["band", "🎸 A band"], ["biz", "💼 A business"], ["user", "👤 A user name"], ["pet", "🐾 A pet"]], "team")], ex: [["Quiz team", { kind: "team", n: 5 }], ["Garage band", { kind: "band", n: 5 }], ["Start-up", { kind: "biz", n: 6 }], ["User name", { kind: "user", n: 6 }], ["Puppy", { kind: "pet", n: 8 }]], use: ["Vote: everybody locks one name, then draw again.", "Before you use a business name, check that nobody else owns it."],
			make: function (r, o) { var d = D(), k = o.kind, t, s = ""; if (k === "band") t = chance(r, 0.35) ? cap(pick(r, d.noun)) + " " + pick(r, d.bandB) : (chance(r, 0.5) ? "The " : "") + pick(r, d.bandA) + " " + pick(r, d.bandB); else if (k === "biz") { var a = pick(r, d.bizA), b = pick(r, d.bizB); t = chance(r, 0.4) ? a + b.toLowerCase() : a + " " + b; } else if (k === "user") t = cap(pick(r, d.adj)) + cap(pick(r, pics()).w) + (chance(r, 0.7) ? R.intIn(r, 2, 999) : ""); else if (k === "pet") t = pick(r, d.petN); else t = pick(r, d.teamA) + " " + pick(r, d.teamB); return { k: "word", t: t, s: s }; } },
		/* people */
		{ id: "teams", icon: "👥", name: "Team maker", group: "Groups", about: "Fair teams from a list, balanced by skill if you like.", special: "teams", n: [1, 1],
			opts: [A("list", "People, one per line (add a skill number: Ann 4)", PEOPLE, PEOPLE), S("by", "Split into", [["n", "This many teams"], ["s", "This many people per team"]], "n"), N("num", "Number", 2, 1, 100), B("bal", "Balance by skill number"), B("cap", "Pick a captain")],
			ex: [["2 teams", { by: "n", num: 2 }], ["Groups of 3", { by: "s", num: 3 }], ["Pairs", { by: "s", num: 2 }], ["4 teams with captains", { by: "n", num: 4, cap: true }], ["Balanced by skill", { list: "Ann 5\nBen 3\nChloe 4\nDev 2\nElla 5\nFinn 1\nGrace 3\nHugo 4", num: 2, bal: true }]], use: ["Classroom groups without the arguing.", "Give strong players a 5 and beginners a 1, then tick Balance."],
			one: function (r, o) { var p = parsePeople(o.list), d = D(); if (p.length < 2) return { err: "Type at least two names." }; var k = o.by === "s" ? Math.max(1, Math.ceil(p.length / int(o.num, 2, 1, 100))) : int(o.num, 2, 1, 100); var note = ""; if (k > p.length) { k = p.length; note = "There are only " + p.length + " people, so that is " + p.length + " teams of one."; } var tt = teams(r, p, k, !!o.bal), A2 = R.shuffle(r, d.teamA), B2 = R.shuffle(r, d.teamB); return { note: note, teams: tt.map(function (t, i) { return { name: k <= 30 ? A2[i] + " " + B2[i] : "Team " + (i + 1), hue: Math.round(i * 360 / k + 20) % 360, p: t.map(function (x) { return x.n; }), sum: t.reduce(function (s, x) { return s + x.w; }, 0), cap: o.cap ? R.below(r, t.length) : -1 }; }), skill: !!o.bal }; } },
		{ id: "wheel", icon: "🎡", name: "Spin the wheel", group: "Groups", about: "A wheel with your own choices. Give a choice a bigger slice with x2.", special: "wheel", n: [1, 1],
			opts: [A("list", "Choices, one per line (Pizza x3 = a slice three times as big)", "Pizza\nTacos\nSushi\nSalad\nBurgers\nLeftovers", "Pizza\nTacos"), B("rm", "Take the winner off the wheel")], ex: [["Dinner", { list: "Pizza\nTacos\nSushi\nSalad\nBurgers\nLeftovers" }], ["Yes or no", { list: "Yes\nNo\nYes\nNo\nYes\nNo" }], ["Who starts?", { list: PEOPLE }], ["Chores", { list: "Dishes\nVacuum\nTrash\nLaundry\nDay off", rm: true }], ["Raffle with extra tickets", { list: "Ann x3\nBen\nChloe x2\nDev\nElla" }]], use: ["Put it on the big screen with Fill window.", "The winner is drawn first, fairly; the wheel then turns to it."],
			one: function (r, o) { var a = parseWheel(o.list); if (a.length < 2) return { err: "Type at least two choices." }; var s = spin(r, a); return { items: a, i: s.i, frac: s.frac, share: s.share }; } },
		{ id: "gifts", icon: "🎁", name: "Gift exchange (Secret Santa)", group: "Groups", about: "Who gives to whom. Nobody draws themselves, partners can be kept apart.", special: "gifts", n: [1, 1],
			opts: [A("list", "People, one per line", PEOPLE, PEOPLE), A("apart", "Must not draw each other (optional, one pair per line: Ann + Ben)", "", "Ann + Ben")], ex: [["8 friends", { list: PEOPLE, apart: "" }], ["With a couple kept apart", { list: PEOPLE, apart: "Ann + Ben" }]], use: ["Press a card to see one name, press again to hide it, then pass the phone on.", "Everybody is in one big ring, so the unwrapping can go round the table."],
			one: function (r, o) { var a = lines(o.list), seen = {}, dup = a.filter(function (x) { var y = seen[x]; seen[x] = 1; return y; }); if (a.length < 3) return { err: "Type at least three names." }; if (dup.length) return { err: "Two people are called " + dup[0] + ": add an initial so they can be told apart." }; var ap = String(o.apart || "").split("\n").map(function (x) { return x.split("+").map(function (y) { return y.trim(); }); }).filter(function (p) { return p.length === 2 && p[0] && p[1]; }), miss = [].concat.apply([], ap).filter(function (x) { return a.indexOf(x) < 0; }); if (miss.length) return { err: "“" + miss[0] + "” is not in the list of people: spell it the same way." }; var g = gifts(r, a, ap); return g ? { pairs: g } : { err: "No draw keeps all of those people apart. Remove a pair and try again." }; } },
		{ id: "yesno", icon: "🎱", name: "Yes or no", group: "Groups", about: "A quick answer when you cannot decide.", n: [1, 1], opts: [T("q", "Your question (optional)", "", "Should I order pizza?", 120), S("mode", "Answers", [["yn", "Only yes or no"], ["ball", "With a maybe"]], "ball")], ex: [["Straight answer", { mode: "yn" }], ["Mysterious answer", { mode: "ball" }]], use: ["If the answer disappoints you, you already knew what you wanted."],
			make: function (r, o) { var b = D().ball, k = o.mode === "yn" ? pick(r, ["yes", "no"]) : pick(r, ["yes", "yes", "no", "no", "maybe"]); return { k: "ball", t: o.mode === "yn" ? cap(k) : pick(r, b[k]), tone: k }; } },
		/* ideas */
		{ id: "questions", icon: "💬", name: "Conversation questions", group: "Ideas", about: "Ice breakers, would you rather, truth or dare. All family-friendly.", n: [1, 20], opts: [S("kind", "Kind", [["ice", "Ice breakers"], ["wyr", "Would you rather"], ["truth", "Truth"], ["dare", "Dare"], ["td", "Truth or dare"]], "ice")], ex: [["Ice breaker for a meeting", { kind: "ice", n: 1 }], ["Would you rather", { kind: "wyr", n: 1 }], ["Truth or dare", { kind: "td", n: 1 }], ["10 questions for a date", { kind: "ice", n: 10 }]], use: ["One question, one minute each, no phones.", "Whoever asked has to answer too."],
			size: function (o) { var d = D(); return o.kind === "wyr" ? 200 : o.kind === "truth" ? d.truth.length : o.kind === "dare" ? d.dare.length : o.kind === "td" ? d.truth.length + d.dare.length : d.ice.length; },
			make: function (r, o) { var d = D(), k = o.kind; if (k === "td") k = pick(r, ["truth", "dare"]); if (k === "wyr") { var i = R.below(r, d.wyr.length / 2) * 2, a = d.wyr[i], b = d.wyr[i + 1]; if (chance(r, 0.5)) { var t = a; a = b; b = t; } return { k: "wyr", t: "Would you rather " + a + " or " + b + "?", a: a, b: b, key: "w" + i }; } return { k: "quote", t: pick(r, d[k]), s: k === "truth" ? "Truth" : k === "dare" ? "Dare" : "" }; } },
		{ id: "story", icon: "📚", name: "Writing prompts", group: "Ideas", about: "A hero, a place, a problem and a rule that makes it harder.", n: [1, 10], opts: [B("twist", "Add a rule", true), N("must", "Words that must appear", 3, 0, 10)], ex: [["Classic prompt", { twist: false, must: 0, n: 1 }], ["The full challenge", { twist: true, must: 5, n: 1 }], ["Choose from 3", { twist: true, must: 3, n: 3 }]], use: ["Set the timer to ten minutes and do not stop writing.", "Lock nothing and accept the first one: that is the exercise."], timer: 600,
			make: function (r, o) { var d = D(), w = R.shuffle(r, wordPool("noun")).slice(0, int(o.must, 3, 0, 10)).map(function (x) { return x.w; }), c = pick(r, d.stChar), p = pick(r, d.stPlace), q = pick(r, d.stProb), t = o.twist ? pick(r, d.stTwist) : ""; return { k: "story", t: cap(c) + ", in " + p + ", " + q + "." + (t ? " Rule: " + t : "") + (w.length ? " Must include: " + w.join(", ") + "." : ""), parts: [["🧑", "Who", cap(c)], ["📍", "Where", cap(p)], ["⚡", "What happens", cap(q)]].concat(t ? [["🎭", "Rule", t]] : [], w.length ? [["📝", "Must appear", w.join(", ")]] : []) }; } },
		{ id: "drawing", icon: "🖍️", name: "Drawing ideas", group: "Ideas", about: "Who, doing what, in which style.", n: [3, 20], opts: [B("style", "Add a challenge", true)], ex: [["Warm-up", { style: false, n: 3 }], ["One hard challenge", { style: true, n: 1 }]], use: ["One minute per drawing, then guess each other's.", "Draw it straight away in MES Draw (mes.fm/draw)."], timer: 60,
			make: function (r, o) { var d = D(), w = pick(r, d.drWho), a = pick(r, d.drAct); return { k: "quote", t: cap(w) + " " + a, s: o.style ? pick(r, d.drStyle) : "" }; } },
		{ id: "charades", icon: "🎭", name: "Charades and Pictionary", group: "Ideas", about: "Words to act or draw, from easy to hard, with a timer.", n: [1, 10], opts: [S("lvl", "Level", [["easy", "Easy (children)"], ["medium", "Medium"], ["hard", "Hard"]], "easy")], ex: [["Children", { lvl: "easy", n: 1 }], ["Family evening", { lvl: "medium", n: 1 }], ["Impossible", { lvl: "hard", n: 1 }]], use: ["No sounds, no letters, one minute per word.", "Fill window makes the word readable across the room."], timer: 60,
			size: function (o) { return D().char[o.lvl || "easy"].length; }, make: function (r, o) { return { k: "quote", t: cap(pick(r, D().char[o.lvl] || D().char.easy)) }; } },
		{ id: "todo", icon: "🧭", name: "Things to do when bored", group: "Ideas", about: "Small adventures, indoors, outdoors or with friends.", n: [3, 10], opts: [S("where", "Where", [["any", "Anywhere"], ["Indoors", "Indoors"], ["Outdoors", "Outdoors"], ["With friends", "With friends"]], "any")], ex: [["Rainy day", { where: "Indoors", n: 3 }], ["Free afternoon", { where: "Outdoors", n: 3 }], ["Friends are here", { where: "With friends", n: 3 }]], use: ["Do the first one you do not hate within five minutes."],
			size: function (o) { var t = D().todo; return t[o.where] ? t[o.where].length : 45; }, make: function (r, o) { var t = D().todo, k = t[o.where] ? o.where : pick(r, Object.keys(t)); return { k: "quote", t: pick(r, t[k]), s: k }; } },
		{ id: "food", icon: "🍽️", name: "What should I eat?", group: "Ideas", about: "Quick meals, dinners, dishes from around the world and sweets.", n: [3, 12], opts: [S("kind", "Kind", [["any", "Anything"], ["Quick", "Quick"], ["Dinner", "Dinner"], ["World", "Around the world"], ["Sweet", "Sweet"]], "any")], ex: [["Dinner tonight", { kind: "Dinner", n: 1 }], ["A week of dinners", { kind: "Dinner", n: 7 }], ["Something new", { kind: "World", n: 3 }], ["Dessert", { kind: "Sweet", n: 1 }]], use: ["Cook one country a week.", "Three choices, one veto each, eat what is left."],
			size: function (o) { var t = D().food; return t[o.kind] ? t[o.kind].length : 40; }, make: function (r, o) { var t = D().food, k = t[o.kind] ? o.kind : pick(r, Object.keys(t)), x = pick(r, t[k]), i = x.indexOf(" "); return { k: "pic", e: emo(x.slice(0, i)), t: x.slice(i + 1), s: k === "World" ? "Around the world" : k }; } },
		/* pictures */
		{ id: "colors", icon: "🎨", name: "Random colors", group: "Pictures", about: "Single colors with hex, RGB and HSL codes.", n: [5, 60], opts: [S("mood", "Mood", [["any", "Any of 16.7 million"], ["pastel", "Pastel"], ["bright", "Bright"], ["muted", "Muted"], ["dark", "Dark"]], "any")], ex: [["One color of the day", { mood: "any", n: 1 }], ["Pastels", { mood: "pastel", n: 6 }], ["Dark backgrounds", { mood: "dark", n: 6 }]], use: ["Press a color to copy its code.", "Paint something using only the first three."],
			make: function (r, o) { var c = colourItem(rndColour(r, o.mood)); c.k = "color"; c.t = c.hex; c.s = c.name; return c; } },
		{ id: "palettes", icon: "🌈", name: "Color palettes", group: "Pictures", about: "Five colors that go together, for a page, a room or a painting.", n: [4, 20], opts: [S("sch", "Rule", [["any", "Any rule"], ["analogous", "Neighbours"], ["complementary", "Opposites"], ["triadic", "Three-way"], ["split", "Split opposites"], ["mono", "One color"]], "any"), S("mood", "Mood", [["any", "Any"], ["pastel", "Pastel"], ["bright", "Bright"], ["muted", "Muted"], ["dark", "Dark"]], "any")], ex: [["Calm website", { sch: "analogous", mood: "muted", n: 3 }], ["Loud poster", { sch: "complementary", mood: "bright", n: 3 }], ["One color, five shades", { sch: "mono", mood: "any", n: 3 }]], use: ["Use the lightest for the background and the darkest for text.", "Lock a palette you like and keep drawing."],
			make: function (r, o) { var sc = SCHEMES[o.sch] ? o.sch : pick(r, Object.keys(SCHEMES)), h = R.below(r, 360), m = MOODS[o.mood], cols = SCHEMES[sc].map(function (d, i) { var l = m ? m[1][0] + (m[1][1] - m[1][0]) * i / 4 : 22 + i * 17, s = m ? R.intIn(r, m[0][0], m[0][1]) : R.intIn(r, 40, 85); return colourItem(hsl2rgb((h + d) % 360, s, l)); }); return { k: "pal", t: cols.map(function (c) { return c.hex; }).join(" "), s: { analogous: "Neighbours", complementary: "Opposites", triadic: "Three-way", split: "Split opposites", mono: "One color" }[sc], cols: cols }; } },
		{ id: "art", icon: "🖼️", name: "Random art", group: "Pictures", about: "A new picture every time, free to use, to save as a file.", n: [4, 12], opts: [S("style", "Style", [["any", "Any style"], ["bauhaus", "Shapes"], ["tiles", "Winding tiles"], ["waves", "Hills and sun"], ["bubbles", "Bubbles"], ["rays", "Rays"], ["sprite", "Space invader"]], "any")], ex: [["Wall of 9", { style: "any", n: 9 }], ["Pixel creature", { style: "sprite", n: 4 }], ["Landscape", { style: "waves", n: 1 }]], use: ["Use one as an avatar, a phone background or a book cover.", "Made by this page from scratch: do what you like with them."],
			make: function (r, o) { var k = ART[o.style] ? o.style : pick(r, Object.keys(ART)), p = pal5(r); return { k: "art", t: "Random art (" + k + ")", s: { bauhaus: "Shapes", tiles: "Winding tiles", waves: "Hills and sun", bubbles: "Bubbles", rays: "Rays", sprite: "Space invader" }[k], svg: svg(ART[k](r, p)), key: R.below(r, 4294967296) }; } },
		{ id: "monsters", icon: "👾", name: "Random monsters", group: "Pictures", about: "Friendly monsters, each with a name and a favourite food.", n: [3, 12], opts: [], ex: [["One monster", { n: 1 }], ["A class photo", { n: 12 }]], use: ["Tell its story: where does it live, what is it afraid of?", "Draw it a friend."],
			make: function (r) { var s = svg(monster(r)), n = cap(nonsense(r, 2)), f = pick(r, pics()).w; return { k: "art", t: n, s: "likes " + f, svg: s }; } },
		{ id: "emoji", icon: "😀", name: "Random emoji", group: "Pictures", about: "Pick a mood, or build a story from five pictures.", n: [5, 60], opts: [S("cat", "Kind", [["any", "All kinds"], ["Faces", "Faces"], ["Animals", "Animals"], ["Food", "Food"], ["Activities", "Activities"], ["Travel", "Travel and weather"], ["Objects", "Objects"]], "any")], ex: [["Story dice", { cat: "any", n: 5 }], ["Mood of the day", { cat: "Faces", n: 1 }], ["Guess the film", { cat: "any", n: 3 }]], use: ["Tell a story that uses all of them in order."],
			make: function (r, o) { var e = D().emoji, k = e[o.cat] ? o.cat : pick(r, Object.keys(e)); return { k: "big", t: emo(pick(r, Array.from(e[k]))) }; } },
		/* world */
		{ id: "countries", icon: "🌍", name: "Random countries", group: "World and time", about: "Flag, capital and continent of the 195 UN members and observers.", n: [4, 30], opts: [S("cont", "Continent", [["any", "The whole world"], ["AF", "Africa"], ["AS", "Asia"], ["EU", "Europe"], ["NA", "North America"], ["SA", "South America"], ["OC", "Oceania"]], "any"), B("hide", "Hide the capital (quiz)")], ex: [["Next holiday", { cont: "any", n: 1 }], ["Capital quiz", { cont: "any", hide: true, n: 6 }], ["Europe", { cont: "EU", n: 5 }]], use: ["Cook a dish from the country you draw.", "Quiz: hide the capitals and press a card to check."],
			size: function (o) { return world().filter(function (c) { return !D().cont[o.cont] || c.k === o.cont; }).length; }, make: function (r, o) { var c = pick(r, world().filter(function (x) { return !D().cont[o.cont] || x.k === o.cont; })); return { k: "pic", e: flag(c.c), t: c.n, s: "Capital: " + c.cap, s2: D().cont[c.k], quiz: !!o.hide }; } },
		{ id: "places", icon: "📍", name: "Random place on Earth", group: "World and time", about: "A fair point on the globe, shown on a map.", n: [1, 20], geo: true, opts: [B("land", "On land only", true)], ex: [["Drop a pin on land", { land: true, n: 1 }], ["Anywhere, sea included", { land: false, n: 5 }]], use: ["Look it up in the satellite view: who lives there?", "Without the tick, about 7 of 10 pins land in the sea, just as on the real globe."],
			make: function (r, o, i, ctx) { var g = ctx && ctx.geo, la, lo, c = "", t = 0; do { la = Math.asin(2 * R.unit(r) - 1) * 180 / Math.PI; lo = R.unit(r) * 360 - 180; c = g ? whereIs(g, lo, la) : ""; } while (o.land && g && !c && t++ < 400); la = Math.round(la * 1000) / 1000; lo = Math.round(lo * 1000) / 1000; return { k: "place", t: latlon(la, lo), s: c || (g ? "Sea" : ""), lat: la, lon: lo }; } },
		{ id: "animals", icon: "🦊", name: "Random animals", group: "World and time", about: "An animal and one thing worth knowing about it.", n: [3, 12], opts: [], ex: [["Animal of the day", { n: 1 }], ["Six for a drawing class", { n: 6 }]], use: ["Act it out without a sound.", "Make up a mix of the first two."], size: function () { return D().animals.length; },
			make: function (r) { var p = pick(r, D().animals).split(","); return { k: "pic", e: emo(p[0]), t: p[1], s: p.slice(2).join(",") }; } },
		{ id: "dates", icon: "📅", name: "Random dates", group: "World and time", about: "Days between two dates, weekdays only if you like.", n: [5, 100], opts: [{ k: "from", label: "From", type: "date", d: "2026-01-01" }, { k: "to", label: "To", type: "date", d: "2026-12-31" }, S("days", "Days", [["all", "Every day"], ["wk", "Monday to Friday"], ["we", "Saturday and Sunday"]], "all"), B("sort", "In order")], ex: [["A day in the 1990s", { from: "1990-01-01", to: "1999-12-31", days: "all", n: 1 }], ["Weekends", { days: "we", n: 4 }], ["A day in the last 200 years", { from: "1826-01-01", to: "2026-12-31", days: "all", n: 1 }]], use: ["Look up what happened on the day you draw.", "Spot checks: pick the days nobody can predict."],
			check: function (o) { var a = dayNo(o.from), b = dayNo(o.to); return a == null || b == null ? "Choose two dates." : ""; },
			size: function (o) { var a = dayNo(o.from), b = dayNo(o.to); if (a == null || b == null) return 0; if (a > b) { var t = a; a = b; b = t; } if (o.days !== "wk" && o.days !== "we") return b - a + 1; var c = 0; if (b - a > 800) return 500; for (var i = a; i <= b; i++) { var w = new Date(i * 864e5).getUTCDay(), we = w === 0 || w === 6; if (we === (o.days === "we")) c++; } return c; },
			make: function (r, o) { var a = dayNo(o.from), b = dayNo(o.to), d, w, t = 0; if (a > b) { d = a; a = b; b = d; } do { d = R.intIn(r, a, b); w = new Date(d * 864e5).getUTCDay(); } while (t++ < 500 && ((o.days === "wk" && (w === 0 || w === 6)) || (o.days === "we" && w > 0 && w < 6))); if ((o.days === "wk" && (w === 0 || w === 6)) || (o.days === "we" && w > 0 && w < 6)) return null; var x = new Date(d * 864e5); return { k: "date", t: DAYS[w] + ", " + x.getUTCDate() + " " + MON[x.getUTCMonth()] + " " + x.getUTCFullYear(), s: iso(d), dd: x.getUTCDate(), mm: MON[x.getUTCMonth()].slice(0, 3), yy: x.getUTCFullYear(), wd: DAYS[w], sort: d }; } },
		{ id: "times", icon: "⏰", name: "Random times", group: "World and time", about: "Times of day between two hours, on a clock face.", n: [4, 60], opts: [{ k: "from", label: "From", type: "time", d: "09:00" }, { k: "to", label: "To", type: "time", d: "17:00" }, S("step", "Every", [["1", "1 minute"], ["5", "5 minutes"], ["15", "15 minutes"], ["30", "30 minutes"]], "5"), B("sort", "In order")], ex: [["Learn the clock", { from: "00:00", to: "12:00", step: "5", n: 4 }], ["Breaks in a working day", { from: "09:00", to: "17:00", step: "15", sort: true, n: 3 }]], use: ["Children: read the clock, then check the digits.", "Set surprise reminders during the day."],
			size: function (o) { var x = tm(o); return x.n; }, make: function (r, o) { var x = tm(o), v = (x.a + R.below(r, x.n) * x.st) % 1440, h = Math.floor(v / 60), m = v % 60; return { k: "clock", t: pad(h) + ":" + pad(m), s: (h % 12 || 12) + ":" + pad(m) + (h < 12 ? " a.m." : " p.m."), h: h, m: m, sort: (v - x.a + 1440) % 1440 }; } },
		/* data */
		{ id: "codes", icon: "🔑", name: "Random codes and IDs", group: "Data", about: "Letters and digits of any length, UUIDs, PINs. Made on your device, never put in a link.", secret: true, n: [5, 200], opts: [S("kind", "Kind", [["alnum", "Letters and digits"], ["clear", "Easy to read (no 0 O 1 l I)"], ["hex", "Hexadecimal"], ["pin", "Digits only"], ["sym", "With symbols"], ["uuid", "UUID (version 4)"], ["bin", "Binary"]], "clear"), N("len", "Length", 10, 1, 128)], ex: [["Voucher codes", { kind: "clear", len: 8, n: 10 }], ["PIN", { kind: "pin", len: 6, n: 1 }], ["UUIDs", { kind: "uuid", n: 5 }], ["Long key", { kind: "sym", len: 32, n: 1 }]], use: ["For a password you have to remember, a passphrase is better: mes.fm/password-check makes them."],
			make: function (r, o) { var k = o.kind, s = "", i, n = int(o.len, 10, 1, 128); if (k === "uuid") { var h = ""; for (i = 0; i < 32; i++) h += R.below(r, 16).toString(16); h = h.slice(0, 12) + "4" + h.slice(13, 16) + "89ab"[parseInt(h[16], 16) & 3] + h.slice(17); return { k: "code", t: [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-"), bits: 122 }; } var C = { alnum: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", clear: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", hex: "0123456789abcdef", pin: "0123456789", sym: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&*+-=?@_~", bin: "01" }[k] || "0123456789"; for (i = 0; i < n; i++) s += pick(r, C.split("")); return { k: "code", t: s, bits: Math.round(n * Math.log2(C.length)) }; } },
		{ id: "testdata", icon: "🗃️", name: "Test people (CSV)", group: "Data", about: "Invented people for trying out a spreadsheet, an app or a form.", special: "table", n: [10, 500], opts: [S("reg", "Names from", regionChoices, "en")], ex: [["20 rows", { n: 20, reg: "en" }], ["100 rows, all regions", { n: 100, reg: "mix" }]], use: ["The e-mail addresses end in example.com and the phone numbers use 555-01xx: both are reserved, so nobody gets your test mail.", "Save as CSV and open it in Excel."],
			make: function (r, o, i) { var n = D().names, k = n[o.reg] ? o.reg : pick(r, Object.keys(n)), g = R.below(r, 2), f = pick(r, n[k][1 + g]), s = pick(r, n[k][3]), y = R.intIn(r, 1950, 2007), dn = R.intIn(r, dayNo(y + "-01-01"), dayNo(y + "-12-31")), em = (fold(f) + "." + fold(s)).replace(/[^a-z.]/g, "") + R.intIn(r, 1, 99) + "@example.com"; return { k: "row", t: f + " " + s, cells: [i + 1, f, s, em, "555-01" + pad(R.below(r, 100)), iso(dn), R.intIn(r, 1, 299) + " " + pick(r, D().streets) + " Street", pick(r, D().cities)], key: i }; }, head: ["Id", "First name", "Surname", "E-mail", "Phone", "Born", "Street", "City"] }
	];
	function tm(o) { function p(s, d) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : d; } var a = p(o.from, 540), b = p(o.to, 1020), st = int(o.step, 5, 1, 60), sp = (b - a + 1440) % 1440; return { a: a, st: st, n: Math.floor(sp / st) + 1 }; }
	/* the tools that already have their own page: shown as tiles too, so the whole suite is in one place */
	var LINKS = [["🔢", "Random numbers", "/random-number-generator", "Any range, no repeats, lottery picks", "Numbers and games"], ["🎲", "Dice roller", "/dice-roller", "d4 to d100, 2d6+3, with the odds", "Numbers and games"], ["🪙", "Coin flip", "/random-number-generator?tab=coin", "1 coin or 1,000", "Numbers and games"], ["🃏", "Playing cards", "/random-number-generator?tab=cards", "Shuffle, draw, deal hands", "Numbers and games"], ["📋", "Pick from a list", "/random-number-generator?tab=list", "Draw winners, shuffle", "Numbers and games"], ["🔐", "Passphrases", "/password-check", "Strong and easy to remember", "Numbers and games"], ["🧑‍🎤", "Avatars", "/avatar", "Design a face", "Numbers and games"]];
	function gen(id) { for (var i = 0; i < G.length; i++) if (G[i].id === id) return G[i]; return null; }
	function choices(op) { return typeof op.c === "function" ? op.c() : op.c; }
	function defaults(g) { var o = { n: g.n[0] }; g.opts.forEach(function (x) { o[x.k] = x.d; }); return o; }
	/* clean options: unknown values fall back to the default */
	function clean(g, o) {
		var d = defaults(g), out = { n: int(o && o.n, d.n, 1, g.n[1]) };
		g.opts.forEach(function (x) { var v = o ? o[x.k] : undefined; if (v === undefined || v === null) v = x.d; if (x.type === "sel" && !choices(x).some(function (c) { return c[0] === String(v); })) v = x.d; if (x.type === "check") v = v === true || v === 1 || v === "1"; if (x.type === "num" && v !== "") v = int(v, x.d === "" ? x.lo : x.d, x.lo, x.hi); if (x.type === "text") v = String(v).slice(0, x.max); if (x.type === "area") v = String(v).slice(0, 20000); out[x.k] = v; });
		return out;
	}
	function newSeed(rng) { var a = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; rng = rng || R.cryptoRng(); for (var i = 0; i < 12; i++) s += a[R.below(rng, 32)]; return s; }
	function keyOf(it) { return it.key != null ? "#" + it.key : it.t; }
	/* one drawing of g with one seed; keep = {place: item} stays. -> {items, short: true when the list is too small} or {one: ...} or {err} */
	function draw(g, o, rng, keep, ctx) {
		if (g.one) { var x = g.one(rng, o, ctx); return x.err ? { err: x.err } : { one: x }; }
		var bad = g.check && g.check(o); if (bad) return { err: bad };
		var size = g.size ? g.size(o) : 1e9; if (!size) return { err: "Nothing fits those options. Loosen them a little." };
		var n = g.dup ? o.n : Math.min(o.n, size), used = {}, out = [], i, it, t; keep = keep || {};
		Object.keys(keep).forEach(function (k) { if (+k < n) used[keyOf(keep[k])] = 1; });
		for (i = 0; i < n; i++) {
			if (keep[i]) { out.push(keep[i]); continue; }
			t = 0; do { it = g.make(rng, o, i, ctx); } while (it && !g.dup && used[keyOf(it)] && t++ < 3000);
			if (!it) return { err: "Nothing fits those options. Loosen them a little." };
			if (!g.dup && used[keyOf(it)]) break;
			used[keyOf(it)] = 1; out.push(it);
		}
		if (o.sort && !Object.keys(keep).length) out.sort(function (a, b) { return a.sort - b.sort; });
		return { items: out, short: out.length < o.n };
	}
	/* replay steps [{s, k}] -> the final result (what a link holds) */
	function run(id, opts, steps, ctx) {
		var g = gen(id); if (!g) return { err: "Unknown generator." };
		var o = clean(g, opts), prev = null, res = null;
		(steps || []).slice(0, 40).forEach(function (st) { var keep = {}; if (prev) (st.k || []).forEach(function (i) { if (prev[i]) keep[i] = prev[i]; }); res = draw(g, o, R.seeded(id + "|" + st.s), keep, ctx); prev = res.items || null; });
		return res || { err: "No draw yet." };
	}
	/* link text: options that differ from the defaults, then steps "seed.0.3~seed2"; the private lists stay out unless withList */
	function encode(id, opts, steps, withList) {
		var g = gen(id), o = clean(g, opts), d = defaults(g), p = ["g=" + id]; if (o.n !== d.n) p.push("n=" + o.n);
		g.opts.forEach(function (x) { if (o[x.k] === d[x.k] || x.priv || (x.k === "q")) return; p.push("o_" + x.k + "=" + encodeURIComponent(o[x.k] === true ? 1 : o[x.k] === false ? 0 : o[x.k])); });
		if (steps && steps.length && !g.secret) p.push("s=" + steps.map(function (s) { return [s.s].concat(s.k || []).join("."); }).join("~"));
		var h = ""; if (withList) { var pr = {}; g.opts.forEach(function (x) { if (x.priv && o[x.k] !== d[x.k]) pr[x.k] = o[x.k]; }); if (Object.keys(pr).length) h = "#l=" + encodeURIComponent(JSON.stringify(pr)); }
		return "?" + p.join("&") + h;
	}
	function decode(search, hash) {
		var q = new URLSearchParams(search || ""), g = gen(q.get("g") || ""); if (!g) return null;
		var o = {}; if (q.get("n")) o.n = q.get("n"); q.forEach(function (v, k) { if (/^o_/.test(k)) { var x = g.opts.filter(function (y) { return y.k === k.slice(2); })[0]; if (x && !x.priv) o[k.slice(2)] = v; } });
		var m = /[#&]l=([^&]+)/.exec(hash || ""); if (m) try { var pr = JSON.parse(decodeURIComponent(m[1])); g.opts.forEach(function (x) { if (x.priv && typeof pr[x.k] === "string") o[x.k] = pr[x.k]; }); } catch (e) { /* a broken link: use the page's own list */ }
		var steps = (q.get("s") || "").split("~").filter(function (s) { return /^[a-z0-9]{4,20}(\.\d{1,3})*$/.test(s); }).slice(0, 40).map(function (s) { var p = s.split("."); return { s: p[0], k: p.slice(1).map(Number) }; });
		return { id: g.id, o: clean(g, o), steps: g.secret ? [] : steps };
	}
	function csv(rows) { return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? "" : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(","); }).join("\r\n") + "\r\n"; }
	function textOf(id, res, o) {
		var g = gen(id), x = res && res.one; if (!res || res.err) return "";
		if (x && x.teams) return x.teams.map(function (t) { return t.name + ": " + t.p.map(function (n, i) { return i === t.cap ? n + " (captain)" : n; }).join(", "); }).join("\n");
		if (x && x.pairs) return x.pairs.map(function (p) { return p[0] + " gives to " + p[1]; }).join("\n");
		if (x && x.items) return x.items[x.i].n;
		if (g.special === "table") return csv([g.head].concat(res.items.map(function (i) { return i.cells; })));
		return res.items.map(function (i) { return i.k === "pic" ? i.e + " " + i.t : i.k === "word" && i.s && g.id === "madeup" ? i.t + " (" + i.s + ")" : i.k === "quote" && i.s && g.id === "drawing" ? i.t + ", " + i.s : i.t; }).join("\n");
	}
	var API = { G: G, LINKS: LINKS, gen: gen, defaults: defaults, clean: clean, choices: choices, run: run, draw: draw, encode: encode, decode: decode, newSeed: newSeed, textOf: textOf, csv: csv, teams: teams, gifts: gifts, spin: spin, parsePeople: parsePeople, parseWheel: parseWheel, words: words, wordPool: wordPool, pics: pics, nonsense: nonsense, syllables: syllables, contrast: contrast, inkOn: inkOn, hsl2rgb: hsl2rgb, rgb2hsl: rgb2hsl, hex: hex, colourItem: colourItem, whereIs: whereIs, readGeo: readGeo, world: world, flag: flag, dayNo: dayNo, tm: tm };
	root.MESRG = API;
	if (isNode) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
