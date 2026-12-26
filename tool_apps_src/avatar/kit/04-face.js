/* ---------- head and face ---------- */
//            width, jaw, chin half-width, length
var FACE = { oval: [67, 55, 25, 177], round: [70, 64, 33, 173], heart: [70, 50, 18, 178], square: [67, 63, 36, 176], long: [64, 54, 26, 184], diamond: [68, 52, 20, 179], soft: [68, 60, 29, 176], pointed: [67, 50, 14, 181] };
function headD(a) {
  var f = FACE[a.face].slice(), m = a.g === "m"; if (m && !small(a)) { f[1] += 4; f[2] += 5; } if (small(a)) { f[0] += 1; f[1] += 6; f[2] += 5; f[3] -= 5; } if (a.age === "baby") { f[0] += 3; f[1] += 6; f[2] += 8; f[3] += 1; }
  return sym(0, 0, [[42, 0, f[0], 32, f[0], 86], [f[0], 116, f[1] + 4, 136, f[2] + 14, 158], [f[2] + 4, 170, f[2] * .6, f[3], 0, f[3]]]);
}
var EY = 104, EX = 31;
// [half-width, upper lid height, lower lid depth, outer corner lift, iris radius]
var EYE = { almond: [22, 18.5, 12, 3, 13], round: [20, 19, 14, 0, 12.6], big: [23, 22, 15, 2, 14.6], cat: [22.5, 16, 10, 8, 11.6], sleepy: [21, 10, 11, 0, 11.4], mono: [21, 13, 10, 3, 11.4], soft: [22, 17.5, 12.5, 0, 12.8], down: [21, 16, 12, -5, 11.8], sparkle: [22.5, 20, 14, 3, 14], narrow: [20, 10, 8, 2, 9.6], wide: [21, 22, 17, 0, 10.6], hooded: [21, 13, 11, 1, 11.4], anime: [21, 26, 17, 2, 16.5], side: [21, 17, 12, 2, 11.6], up: [21, 18, 12, 2, 11.6], kitten: [22, 18, 12, 6, 13], spiral: [21, 20, 15, 0, 13], old: [20.5, 14.5, 11, -1.5, 11.4], wink: [21, 17, 11, 3, 11.8] };
function eyeD(e) { var w = e[0], u = e[1], l = e[2], k = e[3]; return "M" + -w + " 4C" + [-w * .72, -u * .78, -w * .05, -u * 1.16, w * .42, -u * .94].join(" ") + "C" + [w * .74, -u * .76, w * .92, -k * .6 - 2, w, 1 - k].join(" ") + "C" + [w * .78, l * .82, w * .3, l * 1.12, -w * .15, l * .98].join(" ") + "C" + [-w * .55, l * .82, -w * .85, 7, -w, 4].join(" ") + "Z"; }
function lidD(e) { var w = e[0], u = e[1], k = e[3]; return "M" + -w + " 4C" + [-w * .72, -u * .78, -w * .05, -u * 1.16, w * .42, -u * .94].join(" ") + "C" + [w * .74, -u * .76, w * .92, -k * .6 - 2, w, 1 - k].join(" "); }
function drawEye(a, side) {
  var st = a.eyes, sk = a.skin, dark = mix(a.browC, "#1c0f14", .72), kid = small(a);
  if (st === "wink" && side < 0) st = "happy";
  if (st === "happy") { line("M-20 4C-13 -11 11 -12 20 3", dark, 4.4); lashes(a, EYE.soft, dark, 1); return; }
  if (st === "closed") { line("M-20 -1C-11 9 10 9 20 -2", dark, 4.2); [-10, 0, 10].forEach(function (x) { line("M" + x + " " + (7 - Math.abs(x) * .2) + "L" + x * 1.25 + " " + 12, dark, 2.2); }); return; }
  if (st === "dot") { fill("E0 0 6.5 8.5", dark); fill("E-2 -3 2.2 2.6", "#fff"); return; }
  if (st === "heart" || st === "star") { var hd = st === "heart" ? heartD(0, 0, 17) : starD(0, -1, 20); sh(hd, st === "heart" ? "#f0315f" : "#ffc83d", { w: 2.4 }); fill("E-6 -5 4 3", al("#ffffff", .8)); lashes(a, EYE.round, dark, 1); return; }
  var e = (EYE[st] || EYE.almond).slice(); if (kid) { e[1] += 1.5; e[2] += 1.5; e[4] += 1; } if (a.age === "baby") { e[0] -= .5; e[1] += 1; e[2] += 1.5; e[4] += 1.6; } if (a.g === "m" && !kid) { e[1] *= .9; }
  var d = eyeD(e), ix = st === "side" ? side * 7 : 0, iy = st === "up" ? -6 : st === "sleepy" || st === "hooded" ? 0 : -1.5, r = e[4], c = a.eyeC;
  // soft socket shade
  C.fillStyle = rg(0, -2, 34, al(dk(sk, .5), .13), al(sk, 0), 8); C.beginPath(); C.ellipse(0, -2, 34, 26, 0, 0, 6.3); C.fill();
  fill(d, "#fffdfb");
  clip(d, function () { C.fillStyle = rg(-4, 2, e[0] * 1.15, "rgba(120,96,140,0)", "rgba(112,84,130,.42)", e[0] * .35); C.fillRect(-40, -40, 80, 80);
    if (st === "spiral") { var z = "M0 0", t; for (t = .3; t < 14; t += .3) z += "L" + (Math.cos(t) * t).toFixed(1) + " " + (Math.sin(t) * t).toFixed(1); line(z, dark, 2); }
    else {
      var g = C.createRadialGradient(ix, iy + r * .5, 1, ix, iy, r); g.addColorStop(0, lt(c, .42)); g.addColorStop(.55, c); g.addColorStop(.86, dk(c, .45)); g.addColorStop(1, dk(c, .8));
      C.fillStyle = g; C.beginPath(); C.ellipse(ix, iy, r, r, 0, 0, 6.3); C.fill();
      if (st === "kitten") fill("E" + ix + " " + iy + " " + r * .2 + " " + r * .82, "#120a10"); else fill("E" + ix + " " + iy + " " + r * .48 + " " + r * .48, "#170c12");
      fill("E" + (ix - r * .34) + " " + (iy - r * .4) + " " + r * .3 + " " + r * .33, "#fff"); fill("E" + (ix + r * .36) + " " + (iy + r * .38) + " " + r * .15 + " " + r * .15, al("#ffffff", .85));
      if (st === "sparkle" || st === "anime") { fill(starD(ix + r * .32, iy - r * .3, r * .34, 4, .3), "#fff"); fill("E" + (ix - r * .3) + " " + (iy + r * .5) + " " + r * .16 + " " + r * .16, "#fff"); }
    }
    C.fillStyle = vg(-e[1], -e[1] * .05, al("#3b1626", .5), al("#3b1626", 0)); C.fillRect(-30, -30, 60, 30);
  });
  line("M" + -e[0] * .8 + " 8C" + [-e[0] * .4, e[2] * .98, e[0] * .4, e[2] * 1.12, e[0] * .92, 2 - e[3] * .7].join(" "), al(dark, .5), 1.5);
  // upper lid: thicker towards the outer corner
  var w = e[0], u = e[1], k = e[3], th = a.g === "m" ? 1.6 : 2.9; if (st === "narrow") th -= .6;
  fill("M" + -w + " 4.6C" + [-w * .74, -u * .8 - 1, -w * .05, -u * 1.16 - th, w * .44, -u * .94 - th].join(" ") + "C" + [w * .8, -u * .74 - th, w * .98, -k - 3, w + 2.5, -k - 1].join(" ") + "C" + [w * .9, -k * .5 + 1, w * .74, -u * .6, w * .42, -u * .78].join(" ") + "C" + [-w * .05, -u * .98, -w * .66, -u * .62, -w, 4.6].join(" ") + "Z", dark);
  if (st !== "mono") line("M" + -w * .8 + " " + -u * .72 + "C" + [-w * .4, -u * 1.42 - 3, w * .4, -u * 1.5 - 3, w * .96, -u * .55 - k * .5 - 3].join(" "), al(ln(sk), st === "hooded" || a.age === "old" ? .7 : .34), 1.5);
  lashes(a, e, dark);
}
function lashes(a, e, c, shut) {
  var t = a.lash, w = e[0], u = e[1], k = e[3], i, n; if (t === "auto") t = a.g === "m" ? "none" : small(a) ? "short" : "long"; if (t === "none") return;
  var L = { short: [2, 5], long: [3, 8], wing: [1, 13], full: [6, 7], doll: [5, 9], lower: [3, 7], spiky: [5, 7], glam: [6, 11] }[t] || [3, 8]; n = L[0];
  if (shut) { u *= .55; }
  for (i = 0; i < n; i++) { var f = n < 4 ? .62 + .38 * (i + 1) / n : -.55 + 1.55 * (i + 1) / n, x = w * Math.min(1, f), y = -u * (1 - Math.pow(Math.abs(f - .15), 2.2)) * .95 - (f > .9 ? k : 0); if (f > .9) y = -k; var len = L[1] * (f < .3 ? .7 : 1), ax = .25 + f * .75; line("M" + (x - 1) + " " + y + "Q" + (x + len * ax * .7) + " " + (y - len * .2) + " " + (x + len * ax) + " " + (y - len * .85), c, t === "spiky" ? 2.4 : 1.7); }
  if (t === "lower" || t === "doll" || t === "glam") for (i = 0; i < 4; i++) { var lx = -w * .1 + i * w * .28; line("M" + lx + " " + (e[2] * .98 - i * 1.2) + "L" + (lx + 1.5 + i) + " " + (e[2] + 4.2 - i * .8), c, 1.5); }
}
var BROW = { soft: [24, 5.4, 6, 0], straight: [24, 5.4, 1.5, 0], thick: [25, 7.6, 5, 0], thin: [23, 2.8, 7, 0], arched: [24, 5, 10, 0], round: [23, 5, 9, 0], bushy: [26, 9.4, 4, 0], flat: [23, 6, 0, 0], angled: [25, 6, 8, -3], raised: [24, 5.4, 6, 0], worried: [22, 5.2, 4, 8], angry: [24, 6.6, 4, -9], slit: [24, 5.6, 6, 0], short: [16, 5.6, 4, 0], feather: [25, 6.4, 6, 0], uni: [27, 6.6, 4, 0], bold: [25, 8.6, 4, 0], spark: [24, 5.6, 6, 0], long: [28, 5, 7, 0] };
function brow(a, side) {
  var b = BROW[a.brows]; if (!b) return; var w = b[0], t = b[1] * (a.g === "m" ? 1.05 : .84) * (a.age === "baby" ? .5 : small(a) ? .82 : 1), h = b[2], k = b[3], c = a.browC, y = a.brows === "raised" && side > 0 ? -8 : 0;
  // inner end (-w*.85) to tail (w)
  var d = "M" + -w * .86 + " " + (3 - k + y) + "C" + [-w * .8, -t * .7 - k + y, -w * .1, -h - t * .75 + y, w * .36, -h * .9 - t * .55 + y].join(" ") + "C" + [w * .66, -h * .7 - t * .3 + y, w * .92, 0 + y, w + 2, 5 + y - k * .2].join(" ") + "C" + [w * .8, 1.5 + y, w * .6, -h * .5 + t * .28 + y, w * .32, -h * .7 + t * .42 + y].join(" ") + "C" + [-w * .1, -h * .55 + t * .5 + y, -w * .7, t * .62 - k + y, -w * .86, 3 - k + y].join(" ") + "Z";
  fill(d, c);
  if (a.brows === "slit") line("M" + w * .42 + " -14L" + w * .5 + " 4", a.skin, 3);
  if (a.brows === "feather" || a.brows === "bushy") for (var i = 0; i < 7; i++) line("M" + (-w * .75 + i * w * .22) + " " + (1 - i * .4 - h * .3) + "L" + (-w * .7 + i * w * .24 + 2) + " " + (-h - t * .75 + Math.abs(i - 3)), dk(c, .3), 1.3);
  if (a.brows === "spark") for (i = 0; i < 6; i++) fill("E" + (-w * .6 + i * w * .26) + " " + (-h * .55 + Math.abs(i - 3)) + " 1.5 1.5", "#fff");
  if (a.brows === "uni") fill("M" + -w * .9 + " " + 3 + "L" + -w * 1.32 + " 5L" + -w * 1.32 + " 1L" + -w * .7 + " -4Z", c);
}
function nose(a) {
  var s = a.skin, l = mix(ln(s), s, .25), n = a.nose, y = 132, w = { small: 8, button: 9.5, soft: 9, long: 9, wide: 14, snub: 9, straight: 9.5, round: 13, bridge: 11 }[n] || 8, m = a.g === "m" && !small(a); if (m) w += 1.5; if (n === "long") y = 137; if (small(a)) { y -= 2; w *= .88; } if (a.age === "baby") { y += 3; w *= .85; }
  if (n === "dot") { fill("E-3.2 " + y + " 1.8 1.6E3.2 " + y + " 1.8 1.6", al(l, .7)); return; }
  var nd = shd(mix(s, "#ff6a4a", .15), .45), nl = mix(lt(s, .85), "#fff0dc", .4), na = .3 + .32 * lum(s);
  glow(w * .55, y - 16, w * .85, 24, nd, .24); glow(1, y + 7, w * 1.55, 7, nd, .5); glow(0, y - 3, w * 1.5, 12, nd, .22);      // side of the bridge, shade under the tip
  glow(0, y - 3, w * 1.02, 8.5, lt(s, .16), .95); both(function () { glow(w * .82, y, w * .5, 5, lt(s, .1), .8); }); glow(-w * .12, y - 20, w * .3, 17, nl, na * .75); glow(-w * .22, y - 6, w * .5, 4.4, nl, na * 1.5);
  line("M" + -w * .5 + " " + (y + 1.5) + "Q0 " + (y + (n === "snub" || n === "button" ? 4 : 6.5)) + " " + w * .5 + " " + (y + 1.5), al(l, .75), 2);
  both(function () { line("M" + w * .92 + " " + (y - 4.5) + "C" + [w * 1.25, y - 1, w * 1.05, y + 3.4, w * .62, y + 2.4].join(" "), al(l, .7), 1.9); });
  if (n === "bridge" || n === "straight" || n === "long" || m) line("M" + w * .62 + " " + (y - 28) + "Q" + w * .3 + " " + (y - 18) + " " + w * .5 + " " + (y - 10), al(l, .28), 2.2);
}
/* lips: half-width, corner lift (smile), upper height, lower height, open */
var LIP = { natural: [17.5, 4, 5.6, 7.6, 0], smile: [22, 7.5, 4.6, 6.6, 0], big: [25, 6.5, 4, 6, 12], full: [18.5, 3.4, 7.6, 10.6, 0], pout: [15, 1.5, 7.5, 10, 0], kiss: [10, 0, 7, 8, 0], smirk: [20, 5, 4.6, 7, 0], open: [23, 6, 4, 5.5, 19], thin: [19, 4, 3, 4, 0], heart: [15.5, 3, 8.5, 9.5, 0], wide: [25, 5, 5.2, 7.5, 0], sad: [18, -5, 5, 7.5, 0], surprise: [10, 0, 4.4, 5.5, 14], tongue: [22, 5.5, 4, 5, 10], braces: [24, 6, 4, 6, 12], gap: [24, 6, 4, 6, 12], neutral: [19, 0, 4.4, 6.5, 0], bite: [20, 3.5, 4.6, 5.5, 5], gum: [10, 0, 6, 7, 0], whistle: [7.5, 0, 5, 6, 5], vamp: [23, 5.5, 4, 6, 9] };
function mouth(a) {
  var t = a.lips, y = a.age === "baby" ? 150 : small(a) ? 151 : 154, s = a.skin, q = a.lipst, base = mix(mix(s, "#c8404f", a.g === "m" ? .3 : .42), "#7a2430", lum(s) < .5 ? .1 : .04), c = q === "none" ? base : q === "tint" ? mix(base, a.lipC, .45) : q === "stain" ? mix(a.lipC, "#5a1030", .35) : a.lipC;
  if (FACE[a.face][3] > 180) y += 3;
  if (t === "dummy") { sh("E0 " + (y + 1) + " 21 14", mix(a.topC, "#ffffff", .35), { w: 1.8 }); sh("E0 " + (y + 2) + " 9 8", "#ffffff", { w: 1.6 }); line("E0 " + (y + 11) + " 8 8", dk(a.topC, .1), 3.4); return; }
  if (t === "cat") { line("M-13 " + (y - 3) + "C-12 " + (y + 5) + " -2 " + (y + 5) + " 0 " + (y - 2) + "C2 " + (y + 5) + " 12 " + (y + 5) + " 13 " + (y - 3), ln(c), 2.8); return; }
  var L = LIP[t] || LIP.natural, w = L[0], k = L[1], u = L[2], b = L[3], o = L[4]; if (a.g === "m" && q === "none") { u *= .62; b *= .72; w += 1.5; } if (small(a)) { w *= .86; u *= .8; b *= .82; o *= .85; } if (a.age === "baby") w *= .82; if (a.age === "old") { u *= .82; b *= .82; }
  var kl = t === "smirk" ? -1 : k, lc = ln(c);
  // outer outline: cupid's bow on top, full lower lip
  var up = "M" + -w + " " + (y - kl) + "C" + [-w * .6, y - u * .9 - kl * .2, -w * .3, y - u * 1.25, -w * .17, y - u * 1.15].join(" ") + "Q0 " + (y - u * .62) + " " + w * .17 + " " + (y - u * 1.15) + "C" + [w * .3, y - u * 1.25, w * .6, y - u * .9 - k * .2, w, y - k].join(" ");
  var lo = "C" + [w * .62, y + o + b * 1.12 + k * .4, -w * .62, y + o + b * 1.12 + kl * .4, -w, y - kl].join(" ") + "Z", all = up + lo;
  var inU = "M" + -w * .92 + " " + (y - kl * .9) + "C" + [-w * .5, y + 1 - kl * .1, -w * .2, y + 2.4, 0, y + 1.4].join(" ") + "C" + [w * .2, y + 2.4, w * .5, y + 1 - k * .1, w * .92, y - k * .9].join(" ");
  sh(all, c, { g: vg(y - u, y + o + b, dk(c, .16), lt(c, .1)), o: al(lc, q === "liner" || q === "black" ? 1 : .55), w: q === "liner" || q === "black" ? 2.6 : 1.5, in: function () {
    if (q === "ombre" || q === "black") { C.fillStyle = rg(0, y + o * .5 + 2, w * 1.05, al("#ffffff", q === "black" ? 0 : .45), al(q === "black" ? "#1a0a12" : dk(c, .6), .75), 3); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "two") { C.fillStyle = al(mix(c, "#ffffff", .5), .9); C.fillRect(-40, y + 1, 80, 40); }
    if (q === "centre") { C.fillStyle = rg(0, y + 3, w * .7, al("#ffffff", .5), al("#ffffff", 0)); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "rainbow" || q === "holo") { var g = C.createLinearGradient(-w, 0, w, 0); RB.forEach(function (z, i) { g.addColorStop(i / 5, al(z, q === "holo" ? .5 : .95)); }); C.fillStyle = g; C.fillRect(-40, y - 20, 80, 60); }
    if (q === "stripe") for (var i = -4; i < 5; i++) line("M" + i * 6 + " " + (y - 14) + "L" + (i * 6 + 4) + " " + (y + 24), al("#ffffff", .75), 2.2);
    if (q === "galaxy") { C.fillStyle = vg(y - 8, y + 12, "#4c1d95", "#1e3a8a"); C.fillRect(-40, y - 20, 80, 50); }
    if (q === "glitter" || q === "galaxy" || q === "ice") { var r = rnd(4); for (i = 0; i < 40; i++) fill("E" + (r() * 50 - 25) + " " + (y - 8 + r() * 24) + " .9 .9", al("#ffffff", .5 + r() * .5)); }
  } });
  if (o) {
    var md = inU + "C" + [w * .55, y + o * 1.12 + k * .3, -w * .55, y + o * 1.12 + kl * .3, -w * .92, y - kl * .9].join(" ") + "Z";
    fill(md, "#6d1526");
    clip(md, function () {
      if (t !== "surprise" && t !== "whistle") { fill("M" + -w + " " + (y - 14) + "L" + w + " " + (y - 14) + "L" + w * .9 + " " + (y + k * .2 + o * .2) + "Q0 " + (y + o * (t === "open" ? .42 : .78)) + " " + -w * .9 + " " + (y + k * .2 + o * .2) + "Z", "#fffdf8"); }
      if (t === "open" || t === "tongue") fill("E0 " + (y + o * 1.02) + " " + w * .5 + " " + o * .34, "#f0808c");
      if (t === "big" || t === "gap" || t === "vamp") { [-9, -4.5, 4.5, 9].forEach(function (x) { line("M" + x + " " + (y - 2) + "L" + x + " " + (y + o), al("#a08a88", .35), .9); }); if (t !== "gap") line("M0 " + (y - 2) + "L0 " + (y + o), al("#a08a88", .35), .9); }
      if (t === "gap") fill("R-1.8 " + (y - 3) + " 3.6 " + (o * .8 + 3) + " 1", "#6d1526");
      if (t === "braces") { line("M" + -w + " " + (y + 1) + "Q0 " + (y + 9) + " " + w + " " + (y + 1), "#8d99ae", 1.3); [-14, -8.5, -3, 3, 8.5, 14].forEach(function (x) { fill("R" + (x - 1.7) + " " + (y + 5.4 - x * x * .02 - 2) + " 3.4 3.6 .8", ["#4dabf7", "#ff8fb1"][Math.abs(Math.round(x)) % 2]); }); }
      if (t === "vamp") fill("M-10 " + y + "L-5 " + y + "L-7.5 " + (y + 9) + "ZM10 " + y + "L5 " + y + "L7.5 " + (y + 9) + "Z", "#fff");
    });
    line(md, al(lc, .85), 1.5);
    if (t === "tongue") sh("M-7 " + (y + 6) + "C-9 " + (y + 24) + " 9 " + (y + 24) + " 7 " + (y + 6) + "Z", "#f0808c", { w: 1.6 });
  } else line(inU, al(lc, .8), 1.7);
  if (t !== "kiss" && t !== "gum" && t !== "whistle") { fill("E" + -w * .98 + " " + (y - kl) + " 1.6 1.6E" + w * .98 + " " + (y - k) + " 1.6 1.6", al(lc, .8)); }
  var hi = { gloss: .62, shine: .85, ice: .7, metal: .75, pearl: .55, holo: .7, glitter: .4, none: .22, tint: .3 }[q]; if (hi && b > 4) { fill("E" + -w * .16 + " " + (y + o + b * .42) + " " + w * .3 + " " + Math.max(1, b * .17), al("#ffffff", hi)); if (hi > .5) fill("E" + -w * .2 + " " + (y - u * .55) + " " + w * .12 + " 1.1", al("#ffffff", hi)); }
  if (q === "gem") gem("diamond", 0, y + o + b * .5, 3.4, "#dff6ff");
  if (t === "gum") { sh("E0 " + (y + 9) + " 15 15", "#ff8fc7", { g: rg(-5, y + 3, 17, "#ffd6ec", "#ff7dbd"), w: 1.8 }); fill("E-5 " + (y + 3) + " 3.5 4.5", al("#ffffff", .8)); }
  if (b > 6 && !o) line("M-6 " + (y + b + 5.5) + "Q0 " + (y + b + 7.5) + " 6 " + (y + b + 5.5), al(ln(s), .22), 1.8);
}
function makeup(a, side) {      // eye shadow etc., drawn before the eye, in the eye's frame
  var t = a.shadow, c = a.shadowC, e = EYE[a.eyes] || EYE.almond, w = e[0], u = e[1], k = e[3], i, r = rnd(8); if (t === "none") return;
  var lid = "M" + (-w - 1) + " 4C" + [-w * .9, -u * 1.5 - 5, w * .2, -u * 1.75 - 6, w * .9, -u - k * .6 - 6].join(" ") + "C" + [w * 1.2, -k - 7, w * 1.18, -k - 2, w + 1, 1 - k].join(" ") + "C" + [w * .6, -u * .5, -w * .5, -u * .5, -w - 1, 4].join(" ") + "Z";
  function soft(col, al1) { C.fillStyle = rg(2, -u * .7, w * 1.25, al(col, al1), al(col, 0), 4); C.beginPath(); C.ellipse(2, -u * .75, w * 1.3, u * 1.15 + 3, 0, 0, 6.3); C.fill(); }
  function lidf(col, o) { fill(lid, al(col, o)); }
  var gl = function (n) { clip(lid, function () { for (i = 0; i < n; i++) fill("E" + (r() * 60 - 30) + " " + (-r() * 40) + " .95 .95", al("#ffffff", .5 + r() * .5)); }); };
  switch (t) {
    case "soft": soft(c, .75); break; case "smoky": soft(mix(c, "#2a2030", .55), .95); lidf(mix(c, "#2a2030", .4), .55); break; case "cut": lidf(lt(c, .6), .95); line("M" + -w + " " + -u * .7 + "C" + [-w * .5, -u * 1.6 - 5, w * .4, -u * 1.7 - 5, w + 4, -u * .7 - k - 4].join(" "), c, 3); break;
    case "glitter": lidf(c, .85); gl(70); break; case "two": lidf(c, .8); clip(lid, function () { C.fillStyle = al(lt(c, .6), .95); C.fillRect(-40, -50, 38, 60); }); break;
    case "rainbow": case "sunset": case "ocean": case "pastel": case "galaxy": var cs = { rainbow: RB, sunset: ["#ffd166", "#ff7b54", "#d4457f"], ocean: ["#a8edea", "#2ec4b6", "#1d4e89"], pastel: ["#ffc8dd", "#cdb4ff", "#a2d2ff"], galaxy: ["#3a0ca3", "#b5179e", "#4cc9f0"] }[t], g = C.createLinearGradient(-w, 0, w, 0); cs.forEach(function (z, j) { g.addColorStop(j / (cs.length - 1), z); }); C.globalAlpha *= .88; fill(lid, g); C.globalAlpha /= .88; if (t === "galaxy") gl(50); break;
    case "shimmer": lidf(lt(c, .3), .75); C.fillStyle = rg(0, -u, 14, al("#ffffff", .7), al("#ffffff", 0)); C.fillRect(-20, -u - 14, 40, 26); break;
    case "under": C.fillStyle = al(c, .8); P("M" + -w * .8 + " 8C-8 " + (e[2] + 8) + " 12 " + (e[2] + 8) + " " + (w + 2) + " 0C10 " + e[2] + " -8 " + e[2] + " " + -w * .8 + " 8Z"); C.fill(); break;
    case "halo": lidf(dk(c, .35), .75); C.fillStyle = rg(0, -u - 2, 13, lt(c, .65), al(c, 0)); C.fillRect(-14, -u - 16, 28, 26); break;
    case "butterfly": at(w + 4, -8, .3, 1, function () { fill(flyD(0, 0, 14), al(c, .9)); fill(flyD(0, 0, 7), al(lt(c, .7), .9)); }); soft(c, .6); break;
    case "fairy": soft(c, .7); for (i = 0; i < 5; i++) fill(starD(w + 1 - i * 5, -u - 8 - Math.sin(i) * 5, 3, 4, .25), "#fff"); break;
    case "stars": soft(c, .45); for (i = 0; i < 4; i++) fill(starD(w * 1.05 - i * 2 + (i % 2) * 6, 2 + i * 6, 3.4 - i * .3), c); break;
    case "wingc": case "liner": case "wing": case "graphic": case "neon": break;
  }
}
function makeup2(a, side) {     // on top of the eye
  var t = a.shadow, c = a.shadowC, e = EYE[a.eyes] || EYE.almond, w = e[0], u = e[1], k = e[3], i, dkc = "#1d1218";
  function wing(col, len, th) { fill("M" + -w * .6 + " " + -u * .72 + "C" + [-w * .1, -u * 1.2 - th, w * .5, -u - th, w * .9, -k - 4].join(" ") + "L" + (w + len) + " " + (-k - len * .62 - 2) + "L" + (w + 1) + " " + (2 - k) + "C" + [w * .7, -u * .62, 0, -u * 1.02, -w * .6, -u * .72].join(" ") + "Z", col); }
  if (t === "wing" || t === "glitter") wing(dkc, 11, 3); if (t === "liner") wing(dkc, 3, 2.4); if (t === "wingc") wing(c, 13, 4); if (t === "neon") { line("M" + -w * .9 + " " + -u * .8 + "C" + [-w * .4, -u * 1.7, w * .4, -u * 1.7, w + 9, -u * .5 - k - 6].join(" "), c, 3); }
  if (t === "graphic") { wing(c, 10, 2); line("M" + -w * .8 + " " + (-u - 5) + "Q" + w * .2 + " " + (-u - 14) + " " + (w + 8) + " " + (-u * .4 - 8), c, 2.4); }
  if (t === "dots") for (i = 0; i < 6; i++) fill("E" + (-w * .7 + i * w * .32) + " " + (-u - 5 + Math.pow(i - 2.5, 2) * .8) + " 1.7 1.7", c);
  if (t === "gems") for (i = 0; i < 4; i++) gem("round", w * .6 + i * 4.5, 12 + (i % 2) * 5 - i * 3.5, 2.5, c);
}
function cheeks(a) {
  var t = a.blush, c = a.blushC, kid = small(a), y = 131, x = 41, i; if (t === "none") return;
  if (t === "auto") { c = mix(a.skin, "#f0566a", .55); C.globalAlpha *= a.g === "m" ? (kid ? .55 : .25) : kid ? .75 : .5; soft(15, 11); C.globalAlpha /= a.g === "m" ? (kid ? .55 : .25) : kid ? .75 : .5; return; }
  function soft(rx, ry, dy, o) { both(function () { C.save(); C.translate(x, y + (dy || 0)); C.scale(1, ry / rx); C.fillStyle = rg(0, 0, rx, al(c, o || .7), al(c, 0)); C.beginPath(); C.arc(0, 0, rx, 0, 6.3); C.fill(); C.restore(); }); }
  if (t === "soft") soft(17, 12); if (t === "round") soft(14, 14, 0, .95); if (t === "high") { x = 47; soft(17, 9, -8, .85); } if (t === "sun") { soft(18, 10); C.fillStyle = rg(0, 126, 20, al(c, .6), al(c, 0)); C.fillRect(-22, 106, 44, 40); } if (t === "bold") soft(20, 15, 0, 1);
  if (t === "shine") { soft(17, 12, 2); both(function () { C.fillStyle = rg(47, 119, 10, al("#ffffff", .75), al("#ffffff", 0)); C.fillRect(36, 108, 22, 22); }); }
  if (t === "heart") both(function () { fill(heartD(x, y, 7.5), al(c, .85)); }); if (t === "star") both(function () { fill(starD(x, y, 8), al(c, .85)); });
  if (t === "stripe") { soft(16, 11, 0, .6); both(function () { [-6, 0, 6].forEach(function (d) { line("M" + (x + d - 1.5) + " " + (y + 4) + "L" + (x + d + 1.5) + " " + (y - 4), al(dk(c, .2), .8), 1.9); }); }); }
  if (t === "glit") { soft(17, 12); var r = rnd(3); both(function () { for (i = 0; i < 14; i++) fill("E" + (x - 13 + r() * 26) + " " + (y - 7 + r() * 14) + " 1 1", al("#ffffff", .9)); }); }
}
function marks(a) {
  var t = a.mark, s = a.skin, l = ln(s), i, r = rnd(11), fr = mix(s, "#8a4220", .5);
  function paint(col) { return al(col, .88); }
  switch (t) {
    case "freckles": case "light": both(function (z) { for (i = 0; i < (t === "light" ? 6 : 12); i++) fill("E" + (18 + r() * 34) + " " + (121 + r() * 15) + " " + (1 + r() * .7) + " " + (1 + r() * .6), al(fr, .75)); }); if (t === "freckles") for (i = 0; i < 5; i++) fill("E" + (r() * 16 - 8) + " " + (118 + r() * 8) + " 1.1 1", al(fr, .7)); break;
    case "mole": fill("E26 145 2 2", "#4a2418"); break;
    case "dimples": both(function () { line("M33 147Q38 152 34 158", al(l, .55), 2); }); break;
    case "plaster": at(38, 128, -.35, 1, function () { sh("R-14 -5 28 10 5", "#f3c9a0", { w: 1.5 }); fill("R-5 -5 10 10 1", "#e8b387"); [-9, 9].forEach(function (x) { fill("E" + x + " -1.6 .8 .8E" + x + " 2 .8 .8", "#c78d60"); }); }); break;
    case "tiger": fill("M-16 40Q0 52 16 40L10 62Q0 68 -10 62Z", paint("#ffffff")); both(function () { [[62, 92], [64, 112], [56, 132]].forEach(function (p) { fill("M" + p[0] + " " + p[1] + "L" + (p[0] - 24) + " " + (p[1] + 7) + "L" + (p[0] - 3) + " " + (p[1] + 8) + "Z", "#2b1a16"); }); fill("M8 26L22 50L16 52Z", "#2b1a16"); C.fillStyle = rg(40, 130, 30, al("#ff922b", .7), al("#ff922b", 0)); C.fillRect(10, 100, 58, 60); }); fill("M-7 126Q0 122 7 126L0 135Z", "#2b1a16"); break;
    case "cat": fill("M-6 126Q0 122 6 126L0 133Z", "#ff7aa8"); both(function () { [124, 132, 140].forEach(function (y, j) { line("M24 " + (y + 2) + "L58 " + (y - 5 + j * 5), "#3a2a35", 1.9); }); }); break;
    case "butterfly": both(function () { fill("M10 108C24 58 74 56 64 96C62 110 48 116 42 118C60 122 58 146 40 144C24 142 14 126 10 108Z", paint("#7c5cff")); line("M12 108C28 70 62 66 60 94", "#ff8ad8", 3); [[56, 84], [50, 76], [54, 134]].forEach(function (p) { fill("E" + p[0] + " " + p[1] + " 2.6 2.6", "#fff"); }); }); break;
    case "stars": both(function (z) { fill(starD(44, 128, 9), "#ffd43b"); fill(starD(54, 114, 5), "#4dabf7"); fill(starD(35, 140, 4.5), "#ff6b9d"); }); break;
    case "hearts": both(function () { fill(heartD(43, 126, 5), "#ff4d7d"); fill(heartD(52, 133, 3.4), "#ff9ec0"); }); break;
    case "stripes": both(function () { at(42, 128, -.12, 1, function () { fill("R-13 -6 26 5 1", a.topC); fill("R-13 0 26 5 1", a.topC2); }); }); break;
    case "clown": sh("E0 128 13 12", "#f03e3e", { g: rg(-4, 123, 16, "#ff9b9b", "#e03131"), w: 2 }); break;
    case "dog": fill("M-9 124Q0 119 9 124Q7 134 0 136Q-7 134 -9 124Z", "#2b1a16"); line("M0 136L0 146", "#2b1a16", 2); both(function () { fill("E22 140 1.4 1.4E28 144 1.4 1.4E30 138 1.4 1.4", "#2b1a16"); }); break;
    case "bunny": fill("M-6 125Q0 121 6 125L0 132Z", "#ff8fb1"); both(function () { fill("E14 141 15 11", paint("#ffffff")); fill("E12 139 1.2 1.2E18 143 1.2 1.2E20 137 1.2 1.2", "#8a6a70"); }); break;
    case "rainbow": both(function () { RB.forEach(function (c, j) { line("M" + (22 + j * 1) + " " + (142 - j * 3.2) + "Q" + (42) + " " + (112 - j * 3.2) + " " + (64 - j) + " " + (128 - j * 3.2), c, 3.4); }); }); break;
    case "vitiligo": fill(blob(38, 92, 26, 8, 4, .4), al(lt(s, .65), .8)); fill(blob(12, 152, 20, 8, 6, .4), al(lt(s, .65), .8)); fill(blob(-46, 134, 13, 7, 9, .4), al(lt(s, .65), .8)); fill(blob(-22, 40, 14, 7, 12, .4), al(lt(s, .65), .75)); break;
    case "birth": fill(blob(44, 60, 12, 8, 4, .4), al(mix(s, "#8a3b2a", .55), .7)); break;
    case "scar": line("M40 120L52 134", al(lt(s, .5), .95), 3); line("M41 128L47 122M46 134L52 128", al(l, .35), 1.4); break;
    case "flower": flower(42, 126, 12, "#ff8ad8", "#ffe066"); flower(54, 112, 7, "#8ce99a", "#fff"); line("M34 136Q26 146 34 152", "#40a356", 2); break;
    case "bolt": fill("M36 46L10 92L30 92L16 140L58 84L38 84L52 46Z", paint("#e03131")); line("M36 46L10 92L30 92L16 140L58 84L38 84L52 46Z", "#1c7ed6", 2.4); break;
    case "snow": [[42, 126, 9], [-44, 124, 7], [0, 40, 8]].forEach(function (p) { for (i = 0; i < 3; i++) { var g = i * 1.047; line("M" + (p[0] - Math.cos(g) * p[2]) + " " + (p[1] - Math.sin(g) * p[2]) + "L" + (p[0] + Math.cos(g) * p[2]) + " " + (p[1] + Math.sin(g) * p[2]), "#d8f3ff", 2.2); } }); break;
    case "mask": clip(headD(a), function () { C.fillStyle = al("#8ed6b0", .92); C.beginPath(); C.rect(-80, -10, 160, 200); C.ellipse(31, 104, 26, 20, 0, 0, 6.3, true); C.ellipse(-31, 104, 26, 20, 0, 0, 6.3, true); C.ellipse(0, 155, 25, 12, 0, 0, 6.3, true); C.fill("evenodd"); }); break;
    case "patch": both(function () { sh("M12 116Q30 138 52 112Q46 134 30 134Q14 132 12 116Z", "#ffd700", { g: vg(112, 134, "#ffe98a", "#f0c419"), w: 1.4 }); }); break;
  }
  if (a.age === "old" || t === "wrinkles") { both(function () { line("M20 141C27 146 30 152 29 160", al(l, .42), 1.9); line("M55 103L62 99M56 108L63 109", al(l, .42), 1.6); line("M16 122Q30 130 44 122", al(l, .28), 1.6); }); line("M-26 48Q0 42 26 48", al(l, .32), 1.7); line("M-20 57Q0 52 20 57", al(l, .26), 1.6); }
}
function beard(a) {
  var t = a.beard, c = a.beardC, l = ln(c), i, m = { n: 1 }; if (t === "none") return;
  var y = 154, H = headD(a);
  var mous = "M0 141C-7 137 -16 139 -24 149C-16 151 -7 149 0 147C7 149 16 151 24 149C16 139 7 137 0 141Z";
  function jaw(top, inn, drop, w) {   // beard along the jaw: top = height at the ears, inn = inner edge, drop = below the chin
    var f = FACE[a.face], W = f[0] + 1, ch = f[3] + drop; return "M" + W + " " + top + "C" + [W + 1, 122, f[1] + 11, 142, (w || f[2]) + 18, 162].join(" ") + "C" + [(w || f[2]) + 8, ch - 2, (w || f[2]) * .6, ch, 0, ch].join(" ") + "C" + [-(w || f[2]) * .6, ch, -(w || f[2]) - 8, ch - 2, -(w || f[2]) - 18, 162].join(" ") + "C" + [-f[1] - 11, 142, -W - 1, 122, -W, top].join(" ") + "C" + [-W + 7, 124, -44, 132, -inn, 142].join(" ") + "C" + [-inn + 6, 139, -10, 136, 0, 139].join(" ") + "C" + [10, 136, inn - 6, 139, inn, 142].join(" ") + "C" + [44, 132, W - 7, 124, W, top].join(" ") + "Z";
  }
  function hairy(d, n) { sh(d, c, { g: vg(110, 200, c, dk(c, .22)), w: 2.2, in: function () { var r = rnd(6); for (i = 0; i < (n || 34); i++) { var x = r() * 150 - 75, yy = 112 + r() * 130; line("M" + x + " " + yy + "q".replace("q", "Q") + (x * 1.02) + " " + (yy + 7) + " " + (x * .97) + " " + (yy + 13), al(i % 2 ? dk(c, .4) : lt(c, .25), .5), 1.6); } } }); }
  function mouthHole() { fill("E0 " + (y + 2) + " 23 11", a.skin); mouth(a); }
  function gp(bot, w) { return "M" + -w + " 146C" + [-w - 2, 160, -w * .8, bot - 4, 0, bot].join(" ") + "C" + [w * .8, bot - 4, w + 2, 160, w, 146].join(" ") + "C" + [w - 6, 168, -w + 6, 168, -w, 146].join(" ") + "Z"; }
  switch (t) {
    case "stubble": clip(H, function () { C.fillStyle = al(c, .22); P(jaw(104, 26, 2)); C.fill(); var r = rnd(2); for (i = 0; i < 260; i++) { var x = r() * 140 - 70, yy = 122 + r() * 60; if (Math.abs(x) < 26 && yy < 139) continue; fill("E" + x + " " + yy + " .8 .8", al(c, .5)); } }); mouthHole2(); break;
    case "short": hairy(jaw(100, 27, 4)); mouthHole(); break; case "boxed": hairy(jaw(96, 26, 3, 30)); mouthHole(); break;
    case "full": hairy(jaw(96, 28, 20), 60); mouthHole(); break; case "curly": curls(function (x) { return 1; }); break;
    case "long": hairy(jaw(96, 28, 92, 28), 90); mouthHole(); break; case "point": hairy(jaw(98, 27, 46, 10), 60); mouthHole(); break;
    case "forked": hairy("M66 98C68 128 62 150 48 164C44 200 30 226 18 228C10 220 6 200 0 196C-6 200 -10 220 -18 228C-30 226 -44 200 -48 164C-62 150 -68 128 -66 98C-60 124 -44 134 -28 142C-18 137 18 137 28 142C44 134 60 124 66 98Z", 70); mouthHole(); break;
    case "braided": hairy(jaw(96, 28, 12), 50); mouthHole(); for (i = 0; i < 4; i++) sh("E0 " + (196 + i * 13) + " " + (12 - i * 1.6) + " 8.5", c, { w: 2 }); sh("R-7 246 14 6 3", "#f2c14e", { w: 1.6 }); break;
    case "goatee": sh(gp(188, 20), c, { w: 2 }); break; case "chin": sh(gp(186, 15).replace(/146/g, "160").replace(/168/g, "170"), c, { w: 2 }); break;
    case "vandyke": sh(gp(192, 17), c, { w: 2 }); sh(mous, c, { w: 1.8 }); break; case "circle": hairy("M0 139C-12 135 -24 140 -29 150C-33 172 -20 187 0 188C20 187 33 172 29 150C24 140 12 135 0 139Z", 16); mouthHole(); break;
    case "mous": sh(mous, c, { w: 1.8 }); break; case "chevron": sh("M0 138C-10 135 -22 140 -27 152C-16 153 -8 151 0 150C8 151 16 153 27 152C22 140 10 135 0 138Z", c, { w: 1.8 }); break;
    case "walrus": sh("M0 137C-14 133 -28 142 -31 160C-20 163 -8 156 0 155C8 156 20 163 31 160C28 142 14 133 0 137Z", c, { w: 1.8 }); break;
    case "handle": sh("M0 141C-8 136 -18 140 -26 148C-34 152 -42 146 -38 138C-48 144 -42 160 -28 156C-16 153 -8 149 0 148C8 149 16 153 28 156C42 160 48 144 38 138C42 146 34 152 26 148C18 140 8 136 0 141Z", c, { w: 1.8 }); break;
    case "pencil": line("M-20 148Q-8 141 0 143Q8 141 20 148", c, 3); break;
    case "fu": sh("M0 142C-10 137 -22 142 -28 152C-32 172 -30 196 -28 214C-22 200 -22 172 -20 156C-14 150 -6 148 0 147C6 148 14 150 20 156C22 172 22 200 28 214C30 196 32 172 28 152C22 142 10 137 0 142Z", c, { w: 1.8 }); break;
    case "soul": sh("M-5 166Q0 163 5 166L2 175Q0 177 -2 175Z", c, { w: 1.2 }); break;
    case "strap": case "sides": case "chops": clip(H, function () { var f = FACE[a.face]; both(function () { var d = t === "strap" ? "M70 92C70 126 56 150 " + (f[2] + 14) + " 164C" + (f[2]) + " 178 0 184 -4 184L-4 170C14 170 26 164 " + (f[2] + 6) + " 154C46 140 57 122 59 92Z" : t === "sides" ? "M72 78L72 136L58 134L56 78Z" : "M72 80L72 140Q56 164 34 158Q44 140 54 132L56 80Z"; sh(d, c, { w: 1.6 }); }); }); break;
  }
  function mouthHole2() { fill("E0 " + (y + 1) + " 20 8", al(a.skin, .55)); mouth(a); }
  function curls() { var ps = []; for (i = 0; i <= 16; i++) { var g = Math.PI * i / 16; ps.push([Math.cos(g) * 60, 122 + Math.sin(g) * 58]); ps.push([Math.cos(g) * 44, 134 + Math.sin(g) * 52]); } uni(ps.map(function (p) { return "E" + p[0].toFixed(1) + " " + p[1].toFixed(1) + " 11 11"; }), c); ps.forEach(function (p) { line("M" + (p[0] - 4) + " " + (p[1] + 1) + "Q" + p[0] + " " + (p[1] - 6) + " " + (p[0] + 4) + " " + p[1], al(dk(c, .5), .6), 1.6); }); fill("E0 146 31 20", a.skin); nose(a); sh("M0 141C-7 137 -16 139 -26 150C-16 153 -7 149 0 147C7 149 16 153 26 150C16 139 7 137 0 141Z", c, { w: 1.6 }); mouth(a); }
}
function ears(a) { var s = a.skin; both(function () { sh("M64 92C70 82 83 84 82 102C81 118 74 130 65 126Z", s, { g: rg(66, 104, 22, dk(s, .16), s) }); line("M70 97C76 95 77 106 72 116", al(ln(s), .55), 1.9); }); }
function face(a) {
  var s = a.skin, H = headD(a);
  sh(H, s, { g: SOLID ? rg(0, 96, 118, mix(s, "#ff7a5a", .05), mix(s, "#d2553f", .12), 30) : rg(-16, 70, 122, lt(s, .13), dk(s, .16), 14), in: function () {
    var w = shd(mix(s, "#ff6a4a", .12), .42), l = mix(lt(s, .8), "#fff0dc", .5), b = .14 + .2 * lum(s);
    if (!SOLID) { glow(62, 118, 40, 74, w, .34); glow(-70, 124, 26, 60, w, .2); glow(4, 184, 62, 32, w, .42); glow(-14, 44, 46, 34, l, b * 1.5); } else b *= .5; glow(-37, 121, 21, 15, l, b); glow(35, 121, 19, 14, l, b * .8); glow(-2, 168, 15, 8, l, b);
    both(function () { glow(EX, EY - 6, 30, 21, w, .2); });                                    // the eyes sit a little deeper
  } });
}
function features(a) {
  cheeks(a); if (a.mark !== "cat" && a.mark !== "bunny" && a.mark !== "tiger" && a.mark !== "clown" && a.mark !== "dog") marks(a);
  if (a.mark === "dog") { C.fillStyle = al(mix(a.skin, "#7a4a26", .8), .9); C.beginPath(); C.ellipse(32, 100, 28, 27, 0, 0, 6.3); C.fill(); }
  [1, -1].forEach(function (d) { C.save(); C.translate(d * EX, EY + (a.age === "baby" ? 8 : small(a) ? 3 : 0)); if (d < 0) C.scale(-1, 1); makeup(a, d); drawEye(a, d); makeup2(a, d); C.restore(); C.save(); C.translate(d * (EX + 1), 70 + (a.age === "baby" ? 6 : small(a) ? 2 : 0)); if (d < 0) C.scale(-1, 1); brow(a, d); C.restore(); });
  nose(a); mouth(a); beard(a);
  if (a.mark === "cat" || a.mark === "bunny" || a.mark === "tiger" || a.mark === "clown" || a.mark === "dog") { marks(a); if (a.mark === "bunny") mouth(a); }
}
/* ---------- rhinestones ---------- */
function gem(t, x, y, r, c) {
  var d, l = al(dk(c, .55), .85), w = Math.max(.6, r * .14); C.save();
  switch (t) {
    case "heart": d = heartD(x, y, r); break; case "star": d = starD(x, y, r * 1.12); break; case "drop": d = dropD(x, y, r); break; case "square": d = "R" + (x - r * .82) + " " + (y - r * .82) + " " + r * 1.64 + " " + r * 1.64 + " " + r * .25; break;
    case "diamond": d = "M" + (x - r) + " " + (y - r * .25) + "L" + (x - r * .5) + " " + (y - r * .8) + "L" + (x + r * .5) + " " + (y - r * .8) + "L" + (x + r) + " " + (y - r * .25) + "L" + x + " " + (y + r) + "Z"; break;
    case "moon": d = moonD(x + r * .3, y, r); break; case "butterfly": d = flyD(x, y, r); break;
    case "flower": flower(x, y, r * 1.15, c, lt(c, .75)); C.restore(); return; case "bow": bowT(x, y, r, c); C.restore(); return;
    case "smile": d = "E" + x + " " + y + " " + r + " " + r; sh(d, "#ffd43b", { w: w }); fill("E" + (x - r * .35) + " " + (y - r * .2) + " " + r * .14 + " " + r * .2 + "E" + (x + r * .35) + " " + (y - r * .2) + " " + r * .14 + " " + r * .2, "#4a3200"); line("M" + (x - r * .45) + " " + (y + r * .25) + "Q" + x + " " + (y + r * .75) + " " + (x + r * .45) + " " + (y + r * .25), "#4a3200", r * .16); C.restore(); return;
    default: d = "E" + x + " " + y + " " + r + " " + r;
  }
  P(d); C.fillStyle = rg(x - r * .3, y - r * .35, r * 1.7, lt(c, .75), dk(c, t === "pearl" ? .1 : .3)); C.fill();
  if (t !== "pearl") clip(d, function () { C.fillStyle = al("#ffffff", .38); P("M" + (x - r * 1.2) + " " + (y - r * 1.2) + "L" + (x + r * .5) + " " + (y - r * 1.2) + "L" + (x - r * .3) + " " + y + "L" + (x - r * 1.2) + " " + (y + r * .3) + "Z"); C.fill(); C.fillStyle = al(dk(c, .5), .25); P("M" + x + " " + y + "L" + (x + r * 1.3) + " " + (y - r * .2) + "L" + (x + r * .4) + " " + (y + r * 1.3) + "Z"); C.fill(); });
  line(d, l, w); fill("E" + (x - r * .32) + " " + (y - r * .36) + " " + r * .2 + " " + r * .2, "#fff"); C.restore();
}
