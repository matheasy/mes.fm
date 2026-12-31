/* ---------- hair ---------- */
function f1(v) { return Math.round(v * 10) / 10; }
function smooth(p, open) {      // round curve through points (closed unless open)
  var n = p.length, d = "M" + f1(p[0][0]) + " " + f1(p[0][1]), i, g = function (k) { return open ? p[cl(k, 0, n - 1)] : p[(k + n) % n]; };
  for (i = 0; i < (open ? n - 1 : n); i++) { var a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2); d += "C" + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(f1).join(" "); }
  return d + (open ? "" : "Z");
}
/* f: hairline · v: extra volume · L: how far the side locks fall · w: wave · back: what hangs behind · over: drawn last, in front of the clothes */
var HAIR = {
  buzz: { f: "slick", buzz: 1 }, wisp: { f: "slick", buzz: 1, thin: 0, wisp: 1, top: "tuft" }, long: { f: "centre", v: 5, L: 330, back: ["fall", 345, 84, 0] }, wavy: { f: "side", v: 8, L: 325, w: 5, back: ["fall", 345, 92, 6] }, curly: { f: "side", v: 12, L: 290, curl: 1, back: ["cloud", 285, 92] },
  bob: { f: "straight", v: 7, L: 176, bob: 1, back: ["fall", 178, 82, 0] }, wavybob: { f: "side", v: 9, L: 186, w: 4, bob: 1, back: ["fall", 188, 88, 5] }, curlybob: { f: "curlyf", v: 10, L: 168, curl: 1, back: ["cloud", 172, 88] }, shoulder: { f: "centre", v: 6, L: 222, back: ["fall", 226, 82, 2] },
  pixie: { f: "side", v: 6, L: 112, bob: 1, tips: 1 }, pony: { f: "slick", v: 3, back: ["pony", 0] }, lowpony: { f: "centre", v: 4, L: 118, back: ["low", 0] }, sidepony: { f: "side", v: 4, L: 118, over: "sidepony" },
  pigtails: { f: "centre", v: 4, L: 112, back: ["pig", 0] }, curlypig: { f: "slick", v: 3, back: ["puffs", 0] }, bun: { f: "slick", v: 3, back: ["bun", 0] }, messybun: { f: "curtain", v: 5, L: 140, thin: 1, back: ["messy", 0] }, spacebuns: { f: "centre", v: 4, L: 116, back: ["space", 0] }, lowbun: { f: "centre", v: 4, L: 114, back: ["lowbun", 0] },
  braids: { f: "centre", v: 4, L: 116, over: "braids" }, sidebraid: { f: "side", v: 6, L: 122, over: "sidebraid" }, boxbraids: { f: "centre", v: 6, ropes: 9, back: ["ropes", 345, 84] }, cornrows: { f: "slick", v: 1, rows: 1, back: ["ropes", 215, 60] }, locs: { f: "side", v: 8, ropes: 7, loc: 1, back: ["ropes", 268, 86] },
  afro: { f: "cloudf", v: 0, back: ["afro", 1] }, bigafro: { f: "cloudf", v: 0, back: ["afro", 1.22] }, halfup: { f: "slick", v: 5, L: 318, back: ["fall", 335, 84, 3], tie: 1 }, halfbun: { f: "slick", v: 4, L: 312, back: ["fall", 330, 82, 3], bun2: 1 }, crown: { f: "slick", v: 3, plait: 1, L: 116 },
  short: { f: "sidem", v: 5, m: 1 }, crop: { f: "crop", v: 6, m: 1 }, quiff: { f: "quiff", v: 5, m: 1, top: "quiff" }, slick: { f: "slick", v: 5, m: 1, rowsb: 1 }, sidepart: { f: "part", v: 6, m: 1 }, spiky: { f: "spike", v: 2, m: 1, top: "spikes" }, curlytop: { f: "slick", v: 0, m: 1, fade: 1, top: "curls" }, mohawk: { f: "slick", fade: 1, v: 0, top: "mohawk" },
  undercut: { f: "quiff", v: 4, m: 1, fade: 1, top: "sweep" }, shaggy: { f: "shag", v: 11, m: 1, L: 128, bob: 1, tips: 1 }, bowl: { f: "bowl", v: 8, L: 98, bob: 1 }, manbun: { f: "slick", v: 3, m: 1, back: ["mbun", 0] }, mullet: { f: "crop", v: 7, m: 1, back: ["fall", 232, 60, 4] }, waves: { f: "slick", buzz: 1, wav: 1 }, flat: { f: "slick", v: 0, m: 1, fade: 1, top: "flat" }, thinning: { f: "thin", v: 2, thin: 2 },
  ringlets: { f: "centre", v: 6, L: 118, back: ["rings", 0] }, hime: { f: "straight", v: 5, L: 335, back: ["fall", 350, 84, 0] }, bubble: { f: "slick", v: 3, back: ["bubble", 0] }, fishtail: { f: "curtain", v: 5, L: 130, over: "fish" }, surfer: { f: "curtain", v: 9, L: 200, w: 5, back: ["fall", 205, 84, 5] }
};
// inner edge of the hair, from the right side (x, y) to the left side. Every entry starts at [63, 98] and ends at [-63, 98]
var LINE = {
  centre: "C66 66 40 46 0 18C-40 46 -66 66 -63 98", side: "C65 62 34 50 -22 17C-46 34 -64 62 -63 98", slick: "C63 58 50 26 0 25C-50 26 -63 58 -63 98", straight: "C61 82 60 74 56 68C40 73 20 74 0 74C-20 74 -40 73 -56 68C-60 74 -61 82 -63 98",
  curtain: "C64 78 50 74 36 62C20 50 8 34 0 20C-8 34 -20 50 -36 62C-50 74 -64 78 -63 98", wispy: "C62 84 58 74 52 66L44 72L38 60L30 70L20 58L10 70L0 60L-10 71L-20 59L-30 70L-38 60L-44 72L-52 66C-58 74 -62 84 -63 98", shortf: "C62 76 60 60 52 48C34 52 14 53 0 53C-14 53 -34 52 -52 48C-60 60 -62 76 -63 98",
  emo: "C62 92 50 96 40 102C10 92 -20 60 -34 20C-50 36 -64 62 -63 98", spike: "C60 70 58 60 52 50L42 62L34 44L24 60L14 42L4 58L-8 41L-18 57L-28 43L-38 59L-50 48C-58 60 -60 70 -63 98", sidem: "C62 74 60 60 52 48C30 50 -4 46 -34 30C-48 44 -61 66 -63 98", part: "C62 70 58 54 50 44C24 46 -14 40 -36 24C-50 40 -61 66 -63 98",
  crop: "C61 74 58 60 52 48L40 54L30 46L18 54L6 47L-6 54L-18 46L-30 54L-41 47L-52 50C-58 60 -61 74 -63 98", quiff: "C62 70 58 44 46 32C20 24 -20 24 -46 32C-58 44 -62 70 -63 98", shag: "C62 86 58 80 54 74L46 84L40 64L28 78L16 58L4 74L-10 56L-20 74L-32 58L-42 80L-50 66C-58 78 -61 86 -63 98", bowl: "C62 82 60 74 57 66C30 70 -30 70 -57 66C-60 74 -62 82 -63 98", thin: "C64 78 64 66 62 58C60 40 58 30 60 26C20 -20 -20 -20 -60 26C-58 30 -60 40 -62 58C-64 66 -64 78 -63 98", cloudf: "C62 70 50 34 0 32C-50 34 -62 70 -63 98", curlyf: "C62 84 60 74 56 66C46 78 36 72 32 64C24 76 12 72 8 62C0 74 -12 72 -16 62C-24 76 -36 72 -40 62C-46 74 -54 72 -57 66C-60 74 -62 84 -63 98"
};
var PARTX = { side: -22, emo: -34, sidem: -34, part: -36, straight: 0 };
function hairOf(a) { var s = HAIR[a.hair]; if (!s) return null; s = Object.assign({}, s); if (a.fringe !== "auto" && s.f !== "thin") s.f = a.fringe === "none" ? (s.L > 100 && !s.m ? "centre" : "slick") : a.fringe; return s; }
function hatHides(a) { return { hijab: 2, turban: 2, space: 1, dino: 1, beanie: 1, pom: 1, cap: 1, back: 1, bucket: 1, sun: 1, cowboy: 1, top: 1, fedora: 1, santa: 1, witch: 1, pirate: 1, hard: 1, helmet: 1, chef: 1, viking: 1, grad: 1, beret: 1, bandana: 1 }[a.hat] || 0; }
/* Where hair may show under a hat that covers it: [y of the rim at the sides, half the width of the hat there, how much lower the middle is]. Above that line and
   beside the hat there is no hair at all, whatever the style: from the side the hair behind the head used to stick out past the hat (/edits c18fe7b551a8). */
var RIM = { cap: [36, 72], back: [31, 72], beanie: [44, 74], pom: [44, 74], bucket: [40, 74], sun: [31, 100], cowboy: [32, 84], beret: [22, 66], top: [26, 80], fedora: [27, 84], santa: [38, 74], witch: [27, 92], pirate: [22, 84], hard: [33, 78], helmet: [36, 76], chef: [30, 64], grad: [30, 64], viking: [38, 74], bandana: [40, 72] };
function underHat(a, fn) {
  if (hatHides(a) !== 1) return fn(); var r = RIM[a.hat], d;
  if (a.hat === "space") d = "E0 92 90 90"; else if (a.hat === "dino") d = "M-80 104C-90 10 -50 -30 0 -30C50 -30 90 10 80 104L84 190L400 200L400 900L-400 900L-400 200L-84 190Z";
  else if (r) d = "M" + -r[1] + " " + r[0] + "Q0 " + (r[0] - 16) + " " + r[1] + " " + r[0] + "Q" + (r[1] + 26) + " " + (r[0] + 12) + " " + (r[1] + 40) + " " + (r[0] + 52) + "L400 900L-400 900L" + (-r[1] - 40) + " " + (r[0] + 52) + "Q" + (-r[1] - 26) + " " + (r[0] + 12) + " " + -r[1] + " " + r[0] + "Z";
  if (d) clip(d, fn); else fn();
}
function hgrad(a, y1) { var c = a.hairC, e = a.hairC2 === a.hairC ? dk(c, .16) : a.hairC2, g = C.createLinearGradient(0, -10, 0, y1); g.addColorStop(0, lt(c, .05)); g.addColorStop(a.hairC2 === c ? .5 : .42, c); g.addColorStop(1, e); return g; }
function SCALE_() { var T = C.getTransform && C.getTransform(); return T ? Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)) : 0; }
function strands(c, list, w) {
  // fine hairs between two neighbouring lines, so that it reads as hair and not as a painted lid
  if (SCALE_() > .7) for (var i = 0; i < list.length - 1; i++) for (var q = 1; q < 3; q++) { var a = parse(list[i]), b = list[i + q] && parse(list[i + q]); if (!b || a.length !== b.length || !a.every(function (z, k) { return z[0] === b[k][0]; })) continue; var far = 0; a.forEach(function (z, k) { for (var n = 1; n < z.length; n++) far = Math.max(far, Math.abs(z[n] - b[k][n])); }); if (far > 46) continue;
    var m = Math.max(2, Math.round(far / 2.6)); for (var t = 1; t < m; t++) { var f = t / m, seed = (i * 31 + t * 17) % 7; C.beginPath(); a.forEach(function (z, k) { var y = b[k], v = z.map(function (n, h) { return h ? n + (y[h] - n) * f : n; }); if (v[0] === "M") C.moveTo(v[1], v[2]); else if (v[0] === "C") C.bezierCurveTo(v[1], v[2], v[3], v[4], v[5], v[6]); else if (v[0] === "Q") C.quadraticCurveTo(v[1], v[2], v[3], v[4]); else if (v[0] === "L") C.lineTo(v[1], v[2]); }); C.strokeStyle = al(seed % 2 ? shd(c, .4) : lt(c, .4), .16 + seed * .025); C.lineWidth = .8 + (seed % 3) * .35; C.lineCap = "round"; C.stroke(); }
    break; }
  if (SOLID) w = 1.2; list.forEach(function (d, i) { line(d, al(i % 3 ? dk(c, .42) : lt(c, .4), i % 3 ? .34 : .42), w || 2); }); }
function outer(v, y) { return "C" + [-68 - v, y - 40, -70 - v, 40, -52 - v * .7, 14 - v * .5].join(" ") + "C" + [-38 - v * .4, -8 - v, -18, -12 - v, 0, -12 - v].join(" ") + "C" + [18, -12 - v, 38 + v * .4, -8 - v, 52 + v * .7, 14 - v * .5].join(" ") + "C" + [70 + v, 40, 68 + v, y - 40, 63, 98].join(" "); }
function shine(v, c) { if (SOLID) return;      // gloss: a broad soft light on the upper left and a curved band of light, broken into locks
  var l = lt(c, .6), k = .34 + .26 * lum(c), i; glow(-24, 10 - v * .5, 46, 30, l, k); glow(64 + v, 74, 24, 74, shd(c, .5), .45); glow(-74 - v, 96, 16, 60, shd(c, .5), .3);
  for (i = -8; i < 9; i++) { var x = i * 6.4 - 4, y = 16 - v * .5 + i * i * .42, h = 7 + ((i * 7 + 70) % 5) * 1.5; at(x, y, i * .085, 1, function () { glow(0, 0, 3.7, h, l, k * (i < 3 ? 1.05 : .6)); }); }
}
function bunAt(x, y, r, a, seed) {
  var c = a.hairC; sh(blob(x, y, r * 1.06, 11, seed || 3, .1), c, { g: rg(x - r * .3, y - r * .4, r * 1.6, lt(c, .16), dk(c, .25)), in: function () { strands(c, ["M" + (x - r * .8) + " " + (y + r * .3) + "Q" + x + " " + (y - r * 1.1) + " " + (x + r * .8) + " " + (y + r * .2), "M" + (x - r * .6) + " " + (y + r * .6) + "Q" + (x - r * .1) + " " + (y - r * .5) + " " + (x + r * .6) + " " + (y + r * .5), "M" + (x - r * .3) + " " + (y + r * .8) + "Q" + x + " " + y + " " + (x + r * .5) + " " + (y + r * .8)]); } });
}
function cloud(pts, r, a, y1) { var c = a.hairC, g = hgrad(a, y1 || 200); uni(pts.map(function (p, i) { var q = r * (.86 + (i * 7 % 5) * .07); return "E" + f1(p[0]) + " " + f1(p[1]) + " " + f1(q) + " " + f1(q); }), c, { g: g }); pts.forEach(function (p, i) { line("M" + f1(p[0] - r * .45) + " " + f1(p[1] + r * .1) + "Q" + f1(p[0]) + " " + f1(p[1] - r * .7) + " " + f1(p[0] + r * .4) + " " + f1(p[1]) + "Q" + f1(p[0] + r * .3) + " " + f1(p[1] + r * .4) + " " + f1(p[0]) + " " + f1(p[1] + r * .2), al(i % 3 ? dk(c, .45) : lt(c, .35), .5), 1.7); }); }
function braid(pts, w, a, tie) {      // plait along points
  var c = a.hairC, n = pts.length, i; for (i = 0; i < n; i++) { var p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)], an = Math.atan2(q[1] - o[1], q[0] - o[0]), k = w * (1 - i / n * .42), cc = a.hairC2 === c ? c : mix(c, a.hairC2, i / n);
    at(p[0], p[1], an - Math.PI / 2, 1, function () { sh("M0 " + -k * .55 + "C" + [k * .5, -k * .95, k * 1.25, -k * .3, k * .98, k * .35].join(" ") + "C" + [k * .7, k * .85, k * .2, k * .75, 0, k * .9].join(" ") + "C" + [-k * .2, k * .75, -k * .7, k * .85, -k * .98, k * .35].join(" ") + "C" + [-k * 1.25, -k * .3, -k * .5, -k * .95, 0, -k * .55].join(" ") + "Z", cc, { w: 2, g: rg(-k * .3, -k * .3, k * 1.6, lt(cc, .14), dk(cc, .2)) }); line("M0 " + -k * .4 + "L0 " + k * .7, al(dk(c, .5), .7), 1.6); line("M" + k * .35 + " " + -k * .35 + "Q" + k * .62 + " 0 " + k * .4 + " " + k * .45 + "M" + -k * .35 + " " + -k * .35 + "Q" + -k * .62 + " 0 " + -k * .4 + " " + k * .45, al(dk(c, .4), .5), 1.3); }); }
  var e = pts[n - 1]; sh("M" + (e[0] - 5) + " " + (e[1] + 6) + "Q" + (e[0] - 10) + " " + (e[1] + 24) + " " + e[0] + " " + (e[1] + 32) + "Q" + (e[0] + 10) + " " + (e[1] + 24) + " " + (e[0] + 5) + " " + (e[1] + 6) + "Z", a.hairC2, { w: 2 }); sh("R" + (e[0] - 7) + " " + (e[1] + 3) + " 14 8 3.5", tie || a.hatC, { w: 1.8 });
}
function tail(pts, ws, a, y1) { var l = limb(pts, ws, 0, 1, 0, { cap: 1.8 }), c = a.hairC; sh(l.d, c, { g: hgrad(a, y1 || 260), in: function () { var i, k, s = []; for (k = -2; k < 3; k++) { var d = ""; for (i = 0; i < l.l.length; i += 3) { var t = .5 + k * .19; d += (i ? "L" : "M") + f1(l.l[i][0] * t + l.r[i][0] * (1 - t)) + " " + f1(l.l[i][1] * t + l.r[i][1] * (1 - t)); } s.push(d); } strands(c, s); } }); }
function ropes(L, W, a, loc, front) {
  var c = a.hairC, n = front ? 3 : 9, i, j; for (i = 0; i < n; i++) both(function (s) { var x0 = front ? 58 + i * 7 : 8 + i * 8.4, x1 = front ? 62 + i * 9.5 : 6 + i * (W / 8.6), y0 = front ? 70 - i * 8 : 60, y1 = L - (i * 37 % 26) - (front ? 10 : 0), w = loc ? 6.4 : 4.6; line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), ln(c), w * 2 + 3.4); var cc = i % 4 === 2 && a.hairC2 !== c ? a.hairC2 : c; line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), cc, w * 2 - 1); C.save(); C.setLineDash(loc ? [2, 9] : [1.5, 6]); line("M" + x0 + " " + y0 + "C" + [x0 + 5, 130, x1 + 3, 180, x1, y1].join(" "), al(dk(cc, .5), .6), w * 1.5, "butt"); C.restore(); if (!loc && i % 2) sh("R" + (x1 - 5.5) + " " + (y1 - 14) + " 11 9 2", a.neckC, { w: 1.4 }); });
}
function hairBack(a) { underHat(a, function () { hairBack1(a); }); }
function hairBack1(a) {
  var s = hairOf(a), c = a.hairC, i, hid = hatHides(a); if (!s || hid > 1) return; var b = s.back; if (!b) return; var L = b[1], W = b[2], w = b[3] || 0, p;
  switch (b[0]) {
    case "fall":
      p = [[0, -14], [44, -8], [70, 34], [78, 100]]; var n = Math.round((L - 100) / 34), r = []; for (i = 1; i <= n; i++) p.push([W + (i % 2 ? w : -w) + (w ? 0 : Math.sin(i / n * 3) * 4) - (i === n ? 10 : 0), 100 + (L - 100) * i / n]);
      for (i = 5; i > -6; i--) p.push([i * W / 7, L + 10 + (i & 1 ? 6 : 0) + (w ? 4 : 0)]); for (i = 3 + n; i > 0; i--) p.push([-p[i][0], p[i][1]]);
      sh(smooth(p), c, { g: hgrad(a, L), in: function () { var z = []; for (i = -8; i < 9; i++) z.push(smooth([[i * 8, 20], [i * W / 8.4 + 3, 120], [i * W / 9 + (w ? (i & 1 ? 5 : -5) : 0), (120 + L) / 2], [i * W / 8.6, L + 10]], 1)); strands(c, z); C.fillStyle = al(dk(c, .6), .22); C.fillRect(-60, 100, 120, 110); } }); break;
    case "cloud": p = []; for (i = 0; i < 9; i++) { var y = 12 + i * (L - 12) / 8; both1(p, 62 + Math.sin(i / 8 * 3.1) * (W - 62) + (i & 1 ? 5 : 0), y); both1(p, 34, y); } p.push([0, L], [0, L - 30], [0, 0]); cloud(p, 22, a, L); break;
    case "afro": i = b[1]; p = []; var k; for (k = 0; k < 20; k++) { var g = k / 20 * 6.283; p.push([Math.cos(g) * 84 * i, 52 + Math.sin(g) * 78 * i - (i - 1) * 40]); } for (k = 0; k < 12; k++) { g = k / 12 * 6.283; p.push([Math.cos(g) * 52 * i, 50 + Math.sin(g) * 48 * i - (i - 1) * 40]); } cloud(p, 23 * i, a, 180); break;
    case "pony": if (hid) { tail([[46, 52], [84, 54], [104, 100], [94, 170], [100, 232]], [11, 19, 23, 19, 6], a, 240); sh("E78 54 8 13", a.hatC, { w: 2 }); break; } tail([[6, -8], [58, -28], [96, 40], [88, 130], [98, 210]], [12, 21, 25, 21, 7], a, 220); sh("R-15 -24 30 13 6", a.hatC, { w: 2 }); break;
    case "low": tail([[0, 150], [40, 190], [66, 260], [58, 340]], [14, 19, 18, 6], a, 340); break;
    case "pig": both(function () { tail([[64, 62], [98, 78], [108, 160], [96, 236]], [9, 21, 21, 6], a, 240); sh("E70 62 8 11", a.hatC, { w: 2 }); }); break;
    case "puffs": if (hid) { [1, -1].forEach(function (d) { p = []; for (var k = 0; k < 9; k++) { var g = k / 9 * 6.283; p.push([d * 88 + Math.cos(g) * 22, 84 + Math.sin(g) * 22]); } p.push([d * 88, 84]); cloud(p, 14, a, 120); }); break; } [1, -1].forEach(function (d) { p = []; for (var k = 0; k < 9; k++) { var g = k / 9 * 6.283; p.push([d * 62 + Math.cos(g) * 24, -4 + Math.sin(g) * 24]); } p.push([d * 62, -4]); cloud(p, 15, a, 60); }); break;
    case "bun": if (!hid) { bunAt(0, -30, 29, a, 5); sh("R-19 -13 38 9 4", a.hatC, { w: 1.8 }); } break;
    case "messy": if (!hid) { bunAt(4, -29, 32, a, 9); [[-26, -48, -40, -58], [32, -52, 46, -60], [4, -58, 10, -72], [36, -24, 52, -24], [-28, -24, -42, -20]].forEach(function (q) { line("M" + q[0] + " " + q[1] + "Q" + (q[0] + q[2]) / 2 + " " + (q[1] - 10) + " " + q[2] + " " + q[3], c, 4); }); } break;
    case "space": if (!hid) { bunAt(47, -13, 25, a, 5); bunAt(-47, -13, 25, a, 7); } break;
    case "lowbun": bunAt(0, 176, 34, a, 4); break; case "mbun": if (!hid) bunAt(0, -20, 19, a, 6); break;
    case "ropes": ropes(L, W, a, s.loc); break;
    case "rings": [30, 50, 70, 86].forEach(function (x, j) { both(function () { for (i = 0; i < 9 - (j === 3 ? 1 : 0); i++) sh("E" + (x + (i & 1 ? 3 : -2)) + " " + (104 + i * 19 - j * 4) + " " + (12 - i * .45) + " 10", mix(c, a.hairC2, i / 9), { w: 2 }); }); }); break;
    case "bubble": if (hid) { [[96, 74, 22], [104, 122, 22], [102, 170, 19], [100, 210, 14]].reverse().forEach(function (q, i) { bunAt(q[0], q[1], q[2], a, i + 2); }); [[78, 58], [101, 98], [104, 147], [101, 191]].forEach(function (z) { sh("R" + (z[0] - 9) + " " + (z[1] - 4) + " 18 8 4", a.hatC, { w: 1.7 }); }); break; } for (i = 4; i >= 0; i--) { var q = [[70, -16, 22], [96, 28, 24], [104, 80, 23], [102, 130, 20], [100, 172, 15]][i]; bunAt(q[0], q[1], q[2], a, i + 2); } [[84, 4], [101, 54], [104, 106], [101, 153]].forEach(function (z) { sh("R" + (z[0] - 9) + " " + (z[1] - 4) + " 18 8 4", a.hatC, { w: 1.7 }); }); sh("M10 -14Q40 -34 62 -24L58 -8Q34 -12 14 4Z", c, { w: 2 }); break;
  }
}
function both1(p, x, y) { p.push([x, y], [-x, y]); }
function hairFront(a, only) { underHat(a, function () { hairFront1(a, only); }); }
function hairFront1(a, only) {      // only 1 = just the shaved hair painted on the skin, 2 = everything but that (10-solid.js)
  var s = hairOf(a), c = a.hairC, i, hid = hatHides(a); if (!s || hid > 1) return; var v = hid ? Math.min(2, s.v || 0) : s.v || 0, f = LINE[s.f] || LINE.slick, px = PARTX[s.f] || 0;
  if (only === 1 && !(s.buzz || s.fade)) return;
  if (only === 2 && s.buzz && !s.wisp) return;
  if ((s.buzz || s.fade) && only !== 2) { clip(headD(a), function () { P("M63 98" + LINE.slick + "L-90 98L-90 -20L90 -20L90 98Z"); C.fillStyle = al(c, s.wisp ? .3 : s.fade ? .5 : .72); C.fill(); if (s.wav) for (i = 0; i < 5; i++) line("M-60 " + (12 + i * 11) + "Q-45 " + (4 + i * 11) + " -30 " + (10 + i * 7) + "T".replace("T", "Q") + "-15 " + (14 + i * 5) + " 0 " + (6 + i * 5) + "Q15 " + (14 + i * 5) + " 30 " + (10 + i * 7) + "Q45 " + (4 + i * 11) + " 60 " + (12 + i * 11), al(dk(c, .5), .6), 2); }); line("M63 98" + LINE.slick, al(dk(c, .3), .35), 1.6); if (!s.top || hid || only === 1) return; }
  if (s.fade || s.wisp) return tops(a, s, hid);
  if (s.f === "thin") { both(function () { sh("M61 100C62 82 62 66 57 46C70 44 80 62 77 88C76 98 70 108 66 106Q62 104 61 100Z", c, { w: 2, g: hgrad(a, 110) }); }); for (i = -4; i < 5; i++) line("M" + i * 9 + " " + (3 + i * i * .7) + "Q" + (i * 9 + 6) + " " + (-9 + i * i * .5) + " " + (i * 9 + 13) + " " + (1 + i * i * .8), al(c, .75), 1.8); return; }
  if (s.top && !hid) tops(a, s, 0, 1);
  if (s.f === "cloudf") { var cc = []; for (i = 0; i <= 10; i++) { var g = Math.PI + Math.PI * i / 10; cc.push([Math.cos(g) * 62, 76 + Math.sin(g) * 56]); } for (i = 0; i <= 8; i++) { g = Math.PI + Math.PI * i / 8; cc.unshift([Math.cos(g) * 58, 48 + Math.sin(g) * 52]); } cloud(cc, 16, a, 180); return; }
  if (s.ropes) ropes(HAIR[a.hair].back[1] - 24, 0, a, s.loc, 1);
  if (s.curl) { var cp = []; for (i = 0; i < 7; i++) both1(cp, 70 + (i & 1 ? 6 : 0) + Math.min(16, i * 4), 70 + i * (s.L - 80) / 6.4); cloud(cp, 16, a, s.L); }
  // the cap: outer edge, then the hairline
  var L = s.L || 100, lock = L > 100 ? L : 0, ds;
  if (!lock || s.curl) ds = "M-63 98" + outer(v, 98) + f + "Z";
  else {
    var x = s.thin ? 4 : 0, w = s.w || 0, o = [], q = [], n = Math.max(2, Math.round((L - 98) / 32)), b = s.bob, wb = b ? 74 + v : 78 + v;
    for (i = 1; i <= n; i++) { var t = i / n, yy = 98 + (L - 98) * t; o.push([(s.thin ? 72 : wb) - (b && !s.tips ? t * t * 9 : t * t * (L > 250 ? 16 : 8)) + (i % 2 ? w : -w), yy]); q.push([(s.thin ? 68 : (b ? 62 - t * 10 : 65 - Math.min(1, t * 1.5) * (L > 200 ? 17 : 6))) + (i % 2 ? w * .7 : -w * .7), yy + (b ? -4 : -8) - (i === n ? 6 : 0)]); }
    var R = smooth([[52 + v * .7, 14 - v * .5], [68 + v, 56]].concat(o), 1).replace(/^M[-\d.]+ [-\d.]+/, ""), tip = o[n - 1], back = smooth([tip].concat(q.reverse()).concat([[63, 98]]), 1).replace(/^M[-\d.]+ [-\d.]+/, "");
    var half = "M0 " + (-12 - v) + "C" + [18, -12 - v, 38 + v * .4, -8 - v, 52 + v * .7, 14 - v * .5].join(" ") + R + back;
    ds = half; // right half + hairline + mirrored left half
    var lp = [[-63, 98]].concat(q.slice().reverse().map(function (z) { return [-z[0], z[1]]; })).concat([[-tip[0], tip[1]]]), up = o.slice().reverse().map(function (z) { return [-z[0], z[1]]; }).concat([[-68 - v, 56], [-52 - v * .7, 14 - v * .5]]);
    ds += f + smooth(lp, 1).replace(/^M[-\d.]+ [-\d.]+/, "") + smooth(up, 1).replace(/^M[-\d.]+ [-\d.]+/, "") + "C" + [-38 - v * .4, -8 - v, -18, -12 - v, 0, -12 - v].join(" ") + "Z";
  }
  // a little shadow on the forehead
  clip(headD(a), function () { [[9, .1], [6.5, .13], [4, .17]].forEach(function (q) { C.save(); C.translate(q[0] * .35, q[0]); fill(ds, al(dk(a.skin, .6), q[1])); C.restore(); }); });
  sh(ds, c, { p: .62, g: hgrad(a, Math.max(150, L)), in: function () {
    var z = [], e = Math.max(L, 100), bang = /straight|shortf|bowl|wispy|crop|spike|shag/.test(s.f);
    if (s.rows) for (i = -5; i < 6; i++) line("M" + i * 6 + " 30Q" + i * 10 + " 0 " + i * 13 + " -16", dk(c, .5), 3);
    else if (bang) for (i = -6; i < 7; i++) z.push("M" + i * 2 + " " + (-8 - v) + "Q" + i * 9 + " 20 " + i * 9.2 + " 76");
    else if (s.f === "slick" || s.f === "quiff" || s.f === "cloudf") for (i = -6; i < 7; i++) z.push("M" + i * 9.6 + " " + (28 + i * i * 1.5) + "Q" + i * 9 + " " + (6 + i * i * .5) + " " + i * 5 + " " + (-12 - v));
    else for (i = 0; i < 6; i++) { z.push("M" + px + " " + (10 - i * 3) + "C" + [px + 20 + i * 4, 18 - i * 3, 60 + i * 2, 50 - i * 6, 64 + i * 2.6, 104].join(" ")); z.push("M" + px + " " + (10 - i * 3) + "C" + [px - 18 - i * 4, 18 - i * 3, -60 - i * 2, 50 - i * 6, -64 - i * 2.6, 104].join(" ")); }
    if (lock && !s.curl) for (i = 0; i < 5; i++) { var h = function (d) { return smooth([[d * (65 + i * 2.6), 100], [d * (60 + i * 4.6 + (s.w ? 4 : 0)), 100 + (e - 100) * .33], [d * (54 + i * 6 - (s.w ? 4 : 0)), 100 + (e - 100) * .66], [d * (50 + i * 6), e]], 1); }; z.push(h(1), h(-1)); }
    strands(c, z); if (!s.rows) shine(v, c);
  } });
  if (/centre|side|part|emo/.test(s.f) && !hid) line("M" + px + " 18Q" + px * .9 + " 4 " + px * .7 + " " + (-10 - v * .9), al(dk(c, .55), .75), 2);
  if (s.f === "curlyf") cloud([[-48, 40], [-28, 44], [-8, 46], [12, 46], [32, 44], [50, 40], [-38, 22], [-14, 24], [12, 24], [38, 22]], 14, a, 120);
  if (s.plait && !hid) { var bp = []; for (i = 0; i <= 10; i++) { g = Math.PI * 1.06 + Math.PI * .88 * i / 10; bp.push([Math.cos(g) * 66, 62 + Math.sin(g) * 62]); } bp.forEach(function (q, j) { var an = Math.PI * 1.06 + Math.PI * .88 * j / 10; at(q[0], q[1], an + Math.PI, 1, function () { sh("M-10 -8C-4 -14 10 -10 11 0C12 8 2 12 -6 9C-14 6 -14 -3 -10 -8Z", c, { w: 2 }); line("M-6 -4Q2 0 7 5", al(dk(c, .5), .6), 1.6); }); }); }
  if (s.tie && !hid) { sh("E0 -14 11 7", a.hatC, { w: 2 }); } if (s.bun2 && !hid) bunAt(0, -24, 22, a, 5);
}
function tops(a, s, hid, under) {
  var c = a.hairC, i, p; if (hid) return;
  switch (s.top) {
    case "tuft": [[0, 0], [-9, 3], [8, 3]].forEach(function (q, i) { sh("M" + (-7 + q[0]) + " " + (10 + q[1]) + "C" + (-10 + q[0]) + " -10 " + (2 + q[0]) + " " + (-26 + q[1]) + " " + (15 + q[0]) + " " + (-20 + i * 3) + "C" + (22 + q[0]) + " -14 " + (15 + q[0]) + " -6 " + (9 + q[0]) + " -10C" + (3 + q[0]) + " -10 " + (3 + q[0]) + " 2 " + (6 + q[0]) + " " + (10 + q[1]) + "Z", c, { g: vg(-26, 12, lt(c, .12), c) }); }); break;
    case "quiff": sh("M-50 34C-64 8 -44 -18 -14 -24C16 -36 52 -26 56 4C58 18 54 28 48 34C30 22 -20 20 -50 34Z", c, { g: hgrad(a, 60), in: function () { strands(c, [0, 1, 2, 3, 4, 5].map(function (i) { return "M" + (-42 + i * 15) + " 30C" + (-50 + i * 17) + " 0 " + (-20 + i * 14) + " -20 " + (4 + i * 11) + " -30"; })); } }); break;
    case "sweep": sh("M-56 40C-66 10 -42 -14 -10 -18C30 -24 66 -10 64 30C62 44 58 48 54 52C40 34 0 26 -56 40Z", c, { g: hgrad(a, 60), in: function () { strands(c, [0, 1, 2, 3, 4, 5, 6].map(function (i) { return "M-52 " + (36 - i * 7) + "C-20 " + (6 - i * 5) + " 30 " + (4 - i * 4) + " 62 " + (44 - i * 9); })); shine(0, c); } }); break;
    case "spikes": p = "M-66 60"; [[-84, 22], [-56, 22], [-66, -14], [-38, 0], [-36, -34], [-14, -10], [2, -42], [14, -12], [38, -34], [40, -1], [68, -14], [57, 22], [84, 24], [66, 60]].forEach(function (q) { p += "L" + q[0] + " " + q[1]; }); sh(p + "Q0 10 -66 60Z", c, { g: hgrad(a, 60) }); break;
    case "curls": p = []; for (i = 0; i < 7; i++) p.push([-48 + i * 16, 18 - Math.sin(i / 6 * 3.14) * 6]); for (i = 0; i < 6; i++) p.push([-40 + i * 16, 0 - Math.sin(i / 5 * 3.14) * 7]); for (i = 0; i < 4; i++) p.push([-24 + i * 16, -16]); cloud(p, 12.5, a, 60); break;
    case "mohawk": p = "M-15 34"; [[-20, 6], [-24, -22], [-14, -18], [-14, -44], [-3, -30], [0, -56], [5, -30], [16, -44], [14, -18], [25, -22], [20, 6], [15, 34]].forEach(function (q) { p += "L" + q[0] + " " + q[1]; }); sh(p + "Q0 40 -15 34Z", c, { g: vg(-56, 34, a.hairC2, c) }); break;
    case "flat": sh("M-66 60C-72 20 -68 -14 -62 -34Q0 -46 62 -34C68 -14 72 20 66 60C40 20 -40 20 -66 60Z", c, { g: hgrad(a, 60) }); break;
  }
}
function hairOver(a) { underHat(a, function () { hairOver1(a); }); }
function hairOver1(a) {     // plaits that lie over the clothes
  var s = hairOf(a), i, p; if (!s || !s.over || hatHides(a) > 1) return; function run(x0, y0, x1, y1, n, bend) { var r = []; for (var i = 0; i < n; i++) { var t = i / (n - 1); r.push([x0 + (x1 - x0) * t + Math.sin(t * 3.14) * bend, y0 + (y1 - y0) * t]); } return r; }
  if (s.over === "braids") { braid(run(66, 128, 52, 300, 10, 8), 13, a); braid(run(-66, 128, -52, 300, 10, -8), 13, a); }
  if (s.over === "sidebraid") braid(run(60, 138, 40, 320, 10, 12), 17, a); if (s.over === "fish") { braid(run(58, 140, 30, 372, 14, 16), 17, a); }
  if (s.over === "sidepony") { tail([[62, 112], [76, 160], [60, 230], [66, 300]], [10, 20, 20, 5], a, 300); sh("E64 118 9 8", a.hatC, { w: 2 }); }
}
