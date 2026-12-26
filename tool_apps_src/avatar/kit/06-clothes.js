/* ---------- clothes. n = neckline, sl = sleeve end (0-1 along the arm), se = sleeve width, hem = lower edge, e = ease, fit = extra at the waist, d = details ---------- */
var TOP = {
  base: { n: "tank", sl: 0, hem: 372, e: 2 }, tee: { n: "crew", sl: .3, se: 5, hem: 398, e: 5, fit: 5, d: "rib" }, vneck: { n: "v", sl: .3, se: 4, hem: 396, e: 4, fit: 3, d: "rib" }, longtee: { n: "crew", sl: .97, se: 3, hem: 396, e: 4, fit: 3, d: "rib cuff" }, tank: { n: "tank", sl: 0, hem: 392, e: 3, fit: 3, d: "rib" }, crop: { n: "crew", sl: .3, se: 6, hem: 352, e: 6, fit: 8, d: "rib" },
  hoodie: { n: "crew", sl: .96, se: 7, hem: 402, e: 9, fit: 13, d: "hood pouch cuff band strings" }, sweat: { n: "crew", sl: .96, se: 6, hem: 400, e: 8, fit: 12, d: "rib cuff band" }, sweater: { n: "crew", sl: .97, se: 7, hem: 404, e: 8, fit: 11, d: "rib cuff band knit" }, turtle: { n: "crew", sl: .97, se: 3.5, hem: 396, e: 4, fit: 3, d: "turtle cuff" },
  shirt: { n: "crew", sl: .97, se: 4, hem: 402, e: 5, fit: 7, d: "collar buttons cuff pocket" }, polo: { n: "crew", sl: .32, se: 5, hem: 397, e: 5, fit: 5, d: "collar placket" }, blouse: { n: "v", sl: .92, se: 7, hem: 384, e: 5, fit: 6, d: "peter buttons cuff" }, puff: { n: "square", sl: .26, se: 11, hem: 366, e: 3, fit: 1, d: "rib" }, tie: { n: "crew", sl: .97, se: 4, hem: 380, e: 4, fit: 4, tuck: 1, d: "collar buttons cuff tie" }, bow: { n: "crew", sl: .97, se: 4, hem: 380, e: 4, fit: 4, tuck: 1, d: "collar buttons cuff bow" },
  flannel: { n: "crew", sl: .97, se: 5, hem: 406, e: 6, fit: 9, pat: "plaid", d: "collar buttons cuff pocket" }, raglan: { n: "crew", sl: .62, se: 5, hem: 398, e: 5, fit: 5, sc: 1, d: "rib raglan" }, ringer: { n: "crew", sl: .3, se: 5, hem: 397, e: 5, fit: 4, d: "rib cuff" }, henley: { n: "crew", sl: .97, se: 3.5, hem: 396, e: 4, fit: 4, d: "rib placket" }, peplum: { n: "scoop", sl: .28, se: 4, hem: 400, e: 3, flare: 20, d: "waist" },
  ruffle: { n: "scoop", sl: 0, hem: 390, e: 4, fit: 5, d: "ruffle" }, off: { n: "wide", sl: .62, se: 7, hem: 388, e: 4, fit: 5, d: "frill" }, square: { n: "square", sl: .3, se: 5, hem: 388, e: 3, fit: 1, d: "rib" }, waistcoat: { n: "v", sl: .97, se: 4, hem: 388, e: 4, fit: 2, sleeveC: "#ffffff", d: "vest" }, sailor: { n: "v", sl: .32, se: 6, hem: 380, e: 5, fit: 6, d: "sailor" }, sport: { n: "tank", sl: 0, hem: 378, e: 1, d: "rib sport" }, swim: { n: "crew", sl: .34, se: 2, hem: 384, e: 1, d: "side" },
  pyjama: { n: "v", sl: .95, se: 7, hem: 404, e: 7, fit: 10, d: "collar buttons cuff pocket" }, hawaii: { n: "v", sl: .34, se: 8, hem: 402, e: 7, fit: 11, pat: "flowers", d: "collar buttons" }, chef: { n: "crew", sl: .97, se: 5, hem: 404, e: 6, fit: 8, d: "mandarin double" }, scrub: { n: "v", sl: .32, se: 7, hem: 402, e: 7, fit: 10, d: "rib pocket" }, ninja: { n: "v", sl: .9, se: 9, hem: 408, e: 6, fit: 8, d: "wrap belt" }, hero: { n: "crew", sl: .97, se: 2, hem: 396, e: 2, d: "emblem belt" }, space: { n: "crew", sl: .97, se: 9, hem: 402, e: 10, fit: 14, d: "ring panel cuff" },
  tunic: { n: "v", sl: .8, se: 7, hem: 446, e: 6, fit: 9, flare: 8, d: "rib" }, kurta: { n: "crew", sl: .96, se: 5, hem: 500, e: 6, fit: 9, flare: 6, d: "mandarin placket trim" }, embroid: { n: "scoop", sl: .5, se: 9, hem: 388, e: 6, fit: 8, d: "embroid" }, vest2: { n: "crew", sl: 0, hem: 400, e: 8, fit: 11, d: "hood pouch band strings" }, stripeT: { n: "crew", sl: .3, se: 5, hem: 398, e: 5, fit: 5, d: "rib block" }
};
function topD(M, t) {
  var e = t.e || 0, w = M.wa + e + (t.fit || 0), h = M.hp + e + (t.flare || 0), hem = t.hem, s = [], y0, c = M.ch + e, sh = M.sh;
  if (t.n === "v") { y0 = 240; s.push([6, 232, 18, 214, 21, 198]); } else if (t.n === "scoop") { y0 = 231; s.push([19, 231, 30, 218, 32, 201]); } else if (t.n === "square") { y0 = 226; s.push([14, 226, 26, 226, 29, 226], [30, 218, 31, 210, 32, 201]); } else if (t.n === "wide") { y0 = 216; s.push([20, 216, 34, 212, 42, 203]); } else if (t.n === "tank") { y0 = 230; s.push([15, 230, 24, 218, 26, 201]); } else { y0 = 211; s.push([11, 211, 19, 206, 21, 197]); }
  var nx = s[s.length - 1][4], ny = s[s.length - 1][5];
  if (t.sl) s.push([nx + 8, ny + 6, sh - 6, 204, sh + 5, 211], [sh + 10, 226, c + 2, 246, c, 264]); else s.push([nx + 6, ny + 3, 38, 204, 43, 206], [42, 226, c - 6, 244, c, 262]);
  if (hem < 370 && !t.flare) s.push([c, 286, w, 300, Math.max(w, c - 4), hem]);
  else { s.push([c, 286, w, 298, w, 322]); if (t.flare) s.push([w, 340, h, hem - 30, h, hem]); else s.push([w, 352, h, 366, h, Math.min(hem, 402)]); if (hem > 402 && !t.flare) s.push([h, 420, h + 1, hem - 10, h + 1, hem]); }
  var hx = s[s.length - 1][4]; s.push([hx * .6, hem + 6, hx * .3, hem + 7, 0, hem + 7]);
  return sym(0, y0, s);
}
function sleeve(M, i, t, se) { return limb(M.arm[i], M.aw, .02, t, typeof se === "function" ? se : function (f) { return (se || 3) * (.55 + .45 * f); }, { cup: 5 }); }
function garment(a, M, t, c, c2, p, o) {
  o = o || {}; p = t.pat && p === "plain" ? t.pat : p; var body = topD(M, t), ds = [], gs = [], arms = [], y1 = t.hem + 10, sc = t.sleeveC || (t.sc ? c2 : c);
  if (t.sl) M.arm.forEach(function (z, i) { var l = sleeve(M, i, t.sl, t.se); arms[i] = l; });
  function sl(i) { return i ? mir(arms[i].d) : arms[i].d; }
  if (arms.length && sc === c) { ds = [sl(0), sl(1), body]; uni(ds, c, { seq: 1, gs: [hg(M.sh - 20, M.sh + 50, c, .17), hg(-M.sh - 50, -M.sh + 20, c, .17), hg(-M.hp - 8, M.hp + 8, c, .17)], in: function (k) { pat(p, c, c2, 180, y1); if (k === 2) folds(M, t, c); } }); }
  else { if (arms.length) uni([sl(0), sl(1)], sc, { in: function () { if (!t.sleeveC) pat("plain", sc, c); } }); sh(body, c, { g: hg(-M.hp - 8, M.hp + 8, c, .17), in: function () { pat(p, c, c2, 180, y1); folds(M, t, c); } }); }
  if (arms.length && sc === c) both(function (d) { line("M" + (M.ch + (t.e || 0)) + " 264Q" + (M.ch + (t.e || 0) - 1) + " 246 " + (M.sh + 1) + " 232", al(ln(c), .75), 2); });
  details(a, M, t, c, c2, arms, o); return arms;
}
function folds(M, t, c) { var w = M.wa + (t.e || 0) + (t.fit || 0), l = al(dk(c, .5), .3); both(function () { line("M" + (w - 1) + " 318Q" + (w - 14) + " 326 " + (w - 22) + " 324", l, 2.2); line("M" + (w + 1) + " 336Q" + (w - 10) + " 344 " + (w - 24) + " 346", l, 1.8); }); if (SOLID) return; C.fillStyle = al("#ffffff", .1); P("M-26 236C-34 270 -30 330 -20 380L-4 380C-14 330 -14 270 -8 236Z"); C.fill(); }
function details(a, M, t, c, c2, arms, o) {
  var d = " " + (t.d || "") + " ", l = ln(c), h = t.hem, w = M.wa + (t.e || 0) + (t.fit || 0), hp = M.hp + (t.e || 0), i; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  var neckL = { crew: "M-21 197C-19 206 -11 211 0 211C11 211 19 206 21 197", v: "M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198", scoop: "M-32 201C-30 218 -19 231 0 231C19 231 30 218 32 201", tank: "M-26 201C-24 218 -15 230 0 230C15 230 24 218 26 201", square: "M-32 201L-29 226L29 226L32 201", wide: "M-42 203C-34 212 -20 216 0 216C20 216 34 212 42 203" }[t.n];
  var acc = c2 === c ? dk(c, .2) : c2, rib = /ringer|raglan/.test(a.top) && !o.other ? c2 : dk(c, .12);
  if (has("rib")) { line(neckL, l, 7.4); line(neckL, rib, 3.6); }
  if (has("cuff") && arms.length) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); at(s.end.x, s.end.y, s.end.a, 1, function () { sh("R-6 " + (-s.end.w - 1.5) + " 9 " + (s.end.w * 2 + 3) + " 3.5", a.top === "ringer" && !o.other ? c2 : dk(c, .1), { w: 2 }); }); C.restore(); });
  if (has("band")) { sh("M" + -(hp + 1) + " " + (h - 8) + "Q0 " + (h - 1) + " " + (hp + 1) + " " + (h - 8) + "L" + (hp - 2) + " " + (h + 5) + "Q0 " + (h + 12) + " " + -(hp - 2) + " " + (h + 5) + "Z", dk(c, .1), { w: 2 }); }
  if (has("knit")) for (i = -3; i < 4; i++) { var kx = i * 15; line("M" + kx + " 222C" + [kx + 7, 240, kx - 7, 258, kx, 276].join(" ") + "C" + [kx + 7, 294, kx - 7, 312, kx, 330].join(" ") + "C" + [kx + 7, 348, kx - 7, 366, kx, 388].join(" "), al(dk(c, .4), .4), 2.2); line("M" + kx + " 222C" + [kx - 7, 240, kx + 7, 258, kx, 276].join(" ") + "C" + [kx - 7, 294, kx + 7, 312, kx, 330].join(" ") + "C" + [kx - 7, 348, kx + 7, 366, kx, 388].join(" "), al(dk(c, .4), .4), 2.2); }
  if (has("turtle")) sh("M-20 181C-10 186 10 186 20 181L23 203C12 213 -12 213 -23 203Z", c, { g: hg(-22, 22, c, .2) });
  if (has("hood")) { sh("M-24 196C-44 196 -52 214 -34 226C-20 236 -8 236 0 228C8 236 20 236 34 226C52 214 44 196 24 196C20 212 10 217 0 217C-10 217 -20 212 -24 196Z", c, { g: vg(196, 236, dk(c, .1), c) }); }
  if (has("strings")) both(function () { line("M10 226C12 240 9 254 11 266", acc === c ? "#fff" : acc, 2.6); fill("R8.6 264 5 9 1.5", dk(acc, .2)); });
  if (has("pouch")) sh("M-26 344L26 344L36 " + (h - 12) + "L-36 " + (h - 12) + "Z", dk(c, .05), { w: 2 });
  if (has("placket") || has("buttons")) { var pe = has("placket") ? 258 : h + 5, py = t.n === "v" ? 240 : 212; line("M0 " + py + "L0 " + pe, al(l, .8), 1.8); for (i = py + 12; i < pe - 4; i += has("placket") ? 15 : 27) { fill("E" + (has("placket") ? 0 : 0) + " " + i + " 2.8 2.8", lum(c) > .8 ? "#cfc6c0" : lt(c, .7)); line("E0 " + i + " 2.8 2.8", al(l, .6), 1); } }
  if (has("double")) both(function () { for (i = 232; i < 330; i += 26) { fill("E15 " + i + " 3.4 3.4", acc === "#ffffff" ? "#333" : acc); } });
  if (has("collar")) both(function () { sh("M2 " + (t.n === "v" ? 236 : 212) + "C8 206 16 200 20 192C28 194 33 202 32 210C28 218 20 226 14 230C10 224 6 " + (t.n === "v" ? 234 : 216) + " 2 " + (t.n === "v" ? 236 : 212) + "Z", /polo/.test(a.top) && !o.other ? c2 : lt(c, .08), { w: 2.2 }); });
  if (has("peter")) both(function () { sh("M2 226C10 214 18 204 20 194C34 196 40 208 36 220C30 234 12 236 2 226Z", acc, { w: 2 }); });
  if (has("mandarin")) sh("M-20 188C-10 196 10 196 20 188L22 200C12 211 -12 211 -22 200Z", c, { w: 2 });
  if (has("pocket")) sh("M12 256L36 256L36 278Q24 288 12 278Z", dk(c, .06), { w: 1.8 });
  if (has("tie")) { sh("M-6 211L6 211L4 222L-4 222Z", a.topC2, { w: 1.8 }); sh("M-4 222L4 222L10 318L0 334L-10 318Z", a.topC2, { w: 2, g: hg(-10, 10, a.topC2) }); clip("M-4 222L4 222L10 318L0 334L-10 318Z", function () { for (i = 226; i < 350; i += 15) line("M-14 " + (i + 8) + "L14 " + (i - 8), al("#ffffff", .35), 3.4); }); }
  if (has("bow")) bowT(0, 217, 14, a.topC2);
  if (has("raglan")) both(function () { line("M21 199Q34 232 " + (M.ch + 4) + " 262", l, 2); });
  if (has("block")) { clip(topD(M, t), function () { C.fillStyle = c2; C.fillRect(-120, 214, 240, 74); line("M-120 288L120 288M-120 214L120 214", al(l, .6), 1.8); }); line(topD(M, t), l, LW); line(neckL, l, 7.4); line(neckL, rib, 3.6); }
  if (has("waist")) line("M" + -w + " 322Q0 330 " + w + " 322", acc, 6);
  if (has("ruffle")) { for (var r = 0; r < 3; r++) { var z = "M" + -(M.ch + 3) + " " + (238 + r * 22); for (i = 0; i < 8; i++) { var x0 = -(M.ch + 3) + (i + 1) * (M.ch + 3) / 4; z += "Q" + (x0 - (M.ch + 3) / 8) + " " + (256 + r * 22) + " " + x0 + " " + (238 + r * 22); } line(z, al(l, .8), 2.2); } }
  if (has("frill")) sh("M-44 202C-66 208 -70 226 -62 238C-54 246 -46 236 -38 246C-28 252 -20 240 -10 248C-4 252 4 252 10 248C20 240 28 252 38 246C46 236 54 246 62 238C70 226 66 208 44 202C34 212 -34 212 -44 202Z", lt(c, .12), { w: 2.2 });
  if (has("vest")) { fill("M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198Z", "#ffffff"); line("M0 212L0 238", al(l, .5), 1.5); both(function () { sh("M2 212C8 206 16 200 20 192C28 194 33 202 32 210C28 218 20 226 14 230Z", "#ffffff", { w: 2 }); }); line("M0 240L0 " + (h + 5), l, 2); for (i = 258; i < h; i += 28) fill("E0 " + i + " 3 3", a.topC2); both(function () { line("M18 340L36 336", l, 2.4); }); }
  if (has("sailor")) { both(function () { sh("M0 242L20 196C40 196 " + (M.sh + 4) + " 206 " + (M.sh + 5) + " 214L40 246L16 238L0 252Z", a.topC2, { w: 2 }); line("M4 246L18 232L40 239L" + (M.sh - 3) + " 214", c, 1.8); }); bowT(0, 254, 15, a.topC2 === "#ffffff" ? "#e63950" : a.topC2); }
  if (has("sport")) both(function () { line("M" + (M.ch - 3) + " 262C" + (M.ch - 12) + " 300 " + (M.wa - 8) + " 330 " + (M.wa - 4) + " " + h, acc, 5); });
  if (has("side")) both(function () { clip(topD(M, t), function () { fill("M" + (M.ch + 8) + " 250C" + (M.ch - 22) + " 290 " + (M.wa - 14) + " 330 " + (M.hp - 8) + " " + (h + 10) + "L120 " + (h + 10) + "L120 250Z", a.topC2); }); line(topD(M, t), l, LW); });
  if (has("wrap")) { line("M21 198C10 230 -20 280 -" + (w - 2) + " 330M-21 198C-14 220 -4 238 4 246", l, 2.4); line("M21 198C10 230 -20 280 -" + (w - 2) + " 330M-21 198C-14 220 -4 238 4 246", a.topC2, 6); line("M24 200C12 232 -18 282 -" + (w - 4) + " 334", l, 1.6); }
  if (has("belt")) { sh("M" + -(w + 1) + " 326Q0 334 " + (w + 1) + " 326L" + (w + 2) + " 342Q0 350 " + -(w + 2) + " 342Z", a.topC2 === "#ffffff" && a.top === "ninja" ? "#2b2b33" : a.topC2, { w: 2 }); if (a.top === "ninja") { sh("M-4 340L-16 386L-6 388L2 344L10 384L20 380L6 340Z", a.topC2 === "#ffffff" ? "#2b2b33" : a.topC2, { w: 2 }); } else sh("E0 338 9 9", "#ffd43b", { w: 2 }); }
  if (has("emblem")) { sh("M0 292L-28 258L-18 236L18 236L28 258Z", a.topC2, { w: 2.2 }); txt((a.name || "M").charAt(0).toUpperCase(), 0, 258, 28, c); }
  if (has("ring")) { sh("M-26 190C-12 202 12 202 26 190L28 204C14 216 -14 216 -28 204Z", "#ced4da", { w: 2 }); }
  if (has("panel")) { sh("R-26 246 52 38 7", "#dfe5ec", { w: 2 }); [["#ff6b6b", -16], ["#ffd43b", -4], ["#51cf66", 8]].forEach(function (z) { fill("R" + z[1] + " 254 8 8 2", z[0]); }); fill("R-18 268 36 8 3", "#495057"); both(function () { line("M" + (M.sh - 2) + " 226L" + (M.sh + 14) + " 232", a.topC2, 7); }); }
  if (has("trim")) { line("M-" + (hp - 4) + " " + (h - 4) + "Q0 " + (h + 4) + " " + (hp - 4) + " " + (h - 4), a.topC2, 5); line("M0 260L0 " + h, al(l, .5), 1.6); }
  if (has("embroid")) { for (i = -3; i < 4; i++) flower(i * 13, 246 - i * i * .9, 6.5, RB[(i + 6) % 6], "#fff"); line("M-40 258Q0 270 40 258", "#2f9e44", 2); line("M-" + (hp - 6) + " " + (h - 8) + "Q0 " + h + " " + (hp - 6) + " " + (h - 8), a.topC2, 4); }
}
/* the motif on the chest */
function chest(a, M, c) {
  var t = a.print, k = a.topC2, y = 268, i; if (lum(k) - lum(c) < .12 && lum(c) - lum(k) < .12) k = lum(c) > .6 ? "#33272f" : "#ffffff"; if (t === "none") return;
  C.save(); C.translate(0, y); C.scale(1.12, 1.12);
  switch (t) {
    case "heart": sh(heartD(0, 0, 20), k, { w: 2 }); break; case "star": sh(starD(0, 0, 23), k, { w: 2 }); break; case "bolt": sh(boltD(0, 0, 25), k, { w: 2 }); break; case "flower": flower(0, 0, 25, k); break; case "moon": sh(moonD(3, 0, 20), k, { w: 2 }); break; case "butterfly": sh(flyD(0, 0, 23), k, { w: 2 }); line("M0 -8L0 13", dk(k, .6), 2.6); break;
    case "smiley": sh("E0 0 20 20", "#ffd43b", { w: 2 }); fill("E-7 -5 2.6 4E7 -5 2.6 4", "#4a3200"); line("M-10 5Q0 16 10 5", "#4a3200", 2.8); break;
    case "cat": sh("M-18 -8L-17 -24L-6 -15Q0 -17 6 -15L17 -24L18 -8C24 12 10 20 0 20C-10 20 -24 12 -18 -8Z", k, { w: 2 }); fill("E-7 0 2.6 3.6E7 0 2.6 3.6", dk(k, .8)); fill("M-3 7L3 7L0 10Z", "#ff7aa8"); line("M-6 13Q-3 16 0 11Q3 16 6 13", dk(k, .8), 1.6); break;
    case "rainbow": RB.forEach(function (z, j) { line("M" + (-25 + j * 3.6) + " 12C" + [-25 + j * 3.6, -22 + j * 4.6, 25 - j * 3.6, -22 + j * 4.6, 25 - j * 3.6, 12].join(" "), z, 3.8); }); both(function () { fill("E17 13 8 6E25 13 7 5.4", "#fff"); }); break;
    case "sun": for (i = 0; i < 8; i++) at(0, 0, i * .7854, 1, function () { fill("M-4 -16L0 -27L4 -16Z", "#ffa94d"); }); sh("E0 0 14 14", "#ffd43b", { w: 2 }); break;
    case "pear": fill(pearD(0, 2, 20), k); fill("E17 2 7 7", c); line("M0 -13Q2 -21 8 -24", k, 3); break;
    case "zoomi": fill("M-28 6C-16 10 4 4 30 -14C18 6 -2 20 -16 18C-26 16 -30 12 -28 6Z", k); txt("ZOOMI", 0, 27, 12, k); break; case "lumo": txt("LUMO", 0, 0, 24, k, { max: 66 }); break; case "nova": txt("NOVA", 0, 0, 24, k, { max: 66 }); fill("M-32 14L32 14L28 18L-28 18Z", k); break; case "love": txt("LOVE", 0, 0, 24, k, { max: 66 }); break; case "hi": txt("HI!", 0, 0, 32, k); break;
    case "math": txt("MES", 0, -3, 26, k, { max: 66 }); txt("x² + 1", 0, 17, 11, k); break; case "num": txt(String(a.num), 0, 0, 44, k); break;
    case "kiwi": sh("E0 -4 17 17", "#8d6e4a", { w: 1.6 }); fill("E0 -4 14 14", "#9ccc3c"); fill("E0 -4 5 5", "#f4f7dc"); for (i = 0; i < 10; i++) fill("E" + Math.cos(i * .628) * 8.4 + " " + (-4 + Math.sin(i * .628) * 8.4) + " 1.1 1.8", "#2b2b20"); txt("KIWI & CO", 0, 23, 10, k, { max: 62 }); break;
    case "trio": [-15, 0, 15].forEach(function (x, j) { fill("E" + x + " " + (j === 1 ? -8 : 4) + " 10 10", k); }); txt("trio", 0, 24, 13, k); break; case "champy": line("M12 -9C2 -22 -20 -14 -17 3C-15 18 6 18 13 7", k, 6); break;
    case "crown": sh("M-22 14L-25 -12L-11 0L0 -19L11 0L25 -12L22 14Z", "#ffd43b", { w: 2 }); fill("E0 6 3.4 3.4", "#e63950"); break; case "paw": fill("E0 8 12 10E-15 -5 5 7E-5.5 -14 5 7.4E5.5 -14 5 7.4E15 -5 5 7", k); break;
    case "ball": soccer(0, 0, 20); break; case "basket": hoopball(0, 0, 20); break;
    case "music": line("M-8 14L-8 -14L16 -19L16 9", k, 4); fill("E-13 14 7 5.4E11 9 7 5.4", k); break; case "pizza": slice(0, 0, 1); break; case "icecream": cone(0, 4, .8, "#ff9ec0"); break;
    case "rocket": sh("M0 -27C14 -14 12 6 8 14L-8 14C-12 6 -14 -14 0 -27Z", "#f1f3f5", { w: 2 }); fill("E0 -8 4.6 4.6", "#4dabf7"); both(function () { sh("M9 2L19 18L8 14Z", "#ff6b6b", { w: 1.8 }); }); fill("M-5 15L0 29L5 15Z", "#ffa94d"); break;
    case "dino": sh("M-26 14C-18 14 -16 4 -14 -2C-12 -14 -2 -14 0 -20C2 -30 24 -28 24 -18C24 -10 14 -10 12 -8C14 4 10 10 8 18L2 18L0 10L-4 10L-5 18L-12 18L-14 12C-18 18 -24 18 -26 14Z", k, { w: 2 }); fill("E14 -20 2 2", dk(k, .8)); break;
    case "peace": line("E0 0 20 20", k, 4); line("M0 -20L0 20M0 0L-14 14M0 0L14 14", k, 4); break; case "stripe": C.restore(); clip(topD(M, TOP[a.top] || TOP.tee), function () { C.fillStyle = k; C.fillRect(-120, 256, 240, 9); C.fillRect(-120, 270, 240, 18); C.fillRect(-120, 293, 240, 9); }); return;
    case "mount": sh("M-30 16L-10 -16L0 -2L10 -20L30 16Z", k, { w: 2 }); fill("M-10 -16L-15 -8L-5 -9Z M10 -20L3 -8L10 -11L16 -9Z", lum(k) > .8 ? "#74c0fc" : "#fff"); break; case "fish": sh("M-20 0C-10 -18 12 -16 18 0C12 16 -10 18 -20 0Z", k, { w: 2 }); sh("M15 0L28 -12L28 12Z", k, { w: 2 }); fill("E-9 -3 2.4 2.4", dk(k, .8)); break;
  }
  C.restore();
}
/* jerseys: colours only, no crests or club marks */
function jersey(a, M) {
  var j = JER[a.jersey], s = j.sport, c = j.c, c2 = j.c2, num = String(a.num), t, i, dkc = lum(c2) - lum(c), nc = Math.abs(dkc) > .14 ? c2 : lum(c) > .55 ? "#222222" : "#ffffff";
  t = { soc: { n: "v", sl: .33, se: 6, hem: 402, e: 6, fit: 8 }, nfl: { n: "v", sl: .3, se: 11, hem: 402, e: 10, fit: 12 }, nba: { n: "tank", sl: 0, hem: 406, e: 7, fit: 9 }, mlb: { n: "v", sl: .4, se: 7, hem: 406, e: 7, fit: 10 }, nhl: { n: "crew", sl: .96, se: 9, hem: 414, e: 10, fit: 15 }, cri: { n: "crew", sl: .36, se: 6, hem: 402, e: 6, fit: 8 }, rug: { n: "crew", sl: .34, se: 6, hem: 402, e: 7, fit: 8 }, vol: { n: "crew", sl: 0, hem: 392, e: 3, fit: 2 }, hbl: { n: "crew", sl: .32, se: 5, hem: 400, e: 5, fit: 6 }, ten: { n: "crew", sl: .32, se: 5, hem: 398, e: 5, fit: 5 }, cyc: { n: "crew", sl: .42, se: 2, hem: 396, e: 2 }, run: { n: "tank", sl: 0, hem: 394, e: 4, fit: 4 }, esp: { n: "crew", sl: .36, se: 7, hem: 404, e: 7, fit: 9 }, mot: { n: "crew", sl: .97, se: 6, hem: 402, e: 6, fit: 7 }, kar: { n: "v", sl: .86, se: 11, hem: 412, e: 7, fit: 10 } }[s];
  t = Object.assign({ d: { soc: "rib", nfl: "rib", nba: "rib", mlb: "rib", nhl: "rib", cri: "collar", rug: "collar placket", vol: "rib", hbl: "rib", ten: "collar placket", cyc: "mandarin", run: "rib", esp: "rib", mot: "mandarin", kar: "" }[s] }, t);
  var b = Object.assign({}, a, { top: "jersey", topC2: c2 }), arms = garment(b, M, t, c, c2, j.pat === "plain" ? "plain" : j.pat, { other: 1 }), nk = { v: "M-21 198C-18 214 -6 232 0 240C6 232 18 214 21 198", tank: "M-26 201C-24 218 -15 230 0 230C15 230 24 218 26 201", crew: "M-21 197C-19 206 -11 211 0 211C11 211 19 206 21 197" }[t.n];
  if (!/cri|rug|ten|cyc|mot|kar/.test(s)) { line(nk, ln(c), 7.4); line(nk, nc, 4); }
  arms.forEach(function (l, k) { C.save(); if (k) C.scale(-1, 1); at(l.end.x, l.end.y, l.end.a, 1, function () { var w = l.end.w; if (s === "nfl" || s === "nhl") { [-26, -16].forEach(function (x) { fill("R" + x + " " + -(w + (x < -20 ? 1 : 0)) + " 6 " + (w * 2) + " 1", nc); }); } else if (s !== "kar") fill("R-6 " + -w + " 5 " + w * 2 + " 1", nc); }); C.restore(); });
  var hp = M.hp + t.e; function band(y, h, col) { clip(topD(M, t), function () { C.fillStyle = col; C.fillRect(-120, y, 240, h); }); }
  if (s === "nhl") { band(374, 10, nc); band(388, 5, nc); line("M-6 214L6 224M6 214L-6 224", "#fff", 2.4); }
  if (s === "nba") both(function () { clip(topD(M, t), function () { fill("M" + (M.ch + 12) + " 240C" + (M.ch - 10) + " 290 " + (M.wa + 2) + " 330 " + (hp - 9) + " 420L130 420L130 240Z", nc); }); line(topD(M, t), ln(c), LW); });
  if (s === "mlb") { line("M0 240L0 " + (t.hem + 5), al(ln(c), .8), 1.8); for (i = 256; i < t.hem; i += 29) fill("E0 " + i + " 2.8 2.8", lum(c) > .7 ? "#c9c2bc" : "#ffffff"); line("M-7 238L-7 " + t.hem + "M7 238L7 " + t.hem, nc, 1.8); }
  if (s === "cyc") line("M0 206L0 " + t.hem, ln(c), 2.4);
  if (s === "kar") { line("M21 198C10 230 -20 280 -44 330M-21 198C-14 220 -4 238 4 246", ln(c), 9); line("M21 198C10 230 -20 280 -44 330M-21 198C-14 220 -4 238 4 246", lt(c, .3), 5.4); sh("M" + -(M.wa + 17) + " 328Q0 336 " + (M.wa + 17) + " 328L" + (M.wa + 18) + " 342Q0 350 " + -(M.wa + 18) + " 342Z", c2, { w: 2 }); sh("M-4 340L-16 386L-6 388L2 344L10 384L20 380L6 340Z", c2, { w: 2 }); return; }
  var ol = Math.abs(lum(nc) - lum(c)) < .35 ? (lum(nc) > .5 ? dk(c, .6) : "#ffffff") : null, short = j.name.split(" ")[0].toUpperCase(), full = j.country ? j.name.toUpperCase() : short;
  if (/vert|half|diag|stripe|checker|pin|dots/.test(j.pat) && s !== "mlb") { var lo = lum(c) < lum(c2) ? c : c2; nc = lum(lo) > .3 ? dk(lo, .62) : lo; ol = "#ffffff"; }
  if (s === "nba") { txt(full, 0, 256, 16, nc, { max: 62, o: ol }); txt(num, 0, 296, 50, nc, { o: ol, lw: 5 }); }
  else if (s === "nfl") txt(num, 0, 296, 70, nc, { o: ol || (lum(nc) > .5 ? dk(c, .5) : "#fff"), lw: 6, max: 74 }); else if (s === "nhl") { sh(starD(0, 290, 30, 5, .55), nc, { w: 2.4 }); txt(num, 0, 292, 24, c); }
  else if (s === "mlb") { txt(j.name.split(" ").pop(), 0, 266, 24, nc, { f: "'Brush Script MT','Segoe Script',cursive", max: 84, o: ol }); txt(num, 28, 300, 28, nc, { o: ol }); }
  else if (s === "run" || s === "cyc") { sh("R-24 262 48 36 3", "#ffffff", { w: 1.8 }); txt(num, 0, 281, 28, "#222"); } else if (s === "mot") { txt(num, 0, 300, 44, nc, { o: ol }); ["PEAR", "LUMO"].forEach(function (z, k) { txt(z, k ? 26 : -26, 248, 10, nc, { o: ol, lw: 3 }); }); }
  else { txt(full, 0, 264, 17, nc, { max: 76, o: ol, lw: 4 }); txt(num, 0, 298, 40, nc, { o: ol, lw: 5 }); }
}
/* trousers, shorts, skirts */
var BOT = {
  base: { t: .2, e: [3, 4] }, jeans: { t: .985, e: [3, 5, 6], d: "fly seam cuffs" }, skinny: { t: .97, e: [2, 2, 2.5], d: "fly" }, wide: { t: 1, e: [4, 10, 15], d: "fly" }, flare: { t: 1, e: [2, 2, 17], d: "fly" }, baggy: { t: 1, e: [5, 13, 12], d: "fly seam" }, ripped: { t: .98, e: [3, 5, 6], d: "fly rips" }, jogger: { t: .95, e: [5, 8, 7], d: "elastic pocket ankle" }, track: { t: .99, e: [4, 7, 8], d: "elastic stripe" }, cargo: { t: .97, e: [5, 9, 9], d: "fly cargo" }, chino: { t: .96, e: [3, 5, 5.5], d: "fly" }, suit: { t: 1, e: [3, 6, 7], d: "fly crease" }, legging: { t: .97, e: [1, 1, 1.2], d: "waistb" }, capri: { t: .74, e: [3, 4, 5], d: "fly" },
  shorts: { t: .3, e: [4, 8], d: "elastic" }, denimsh: { t: .24, e: [4, 7], d: "fly roll" }, sportsh: { t: .36, e: [5, 11], d: "elastic stripe" }, cycle: { t: .42, e: [1, 1.5], d: "waistb" }, berm: { t: .5, e: [4, 8], d: "fly" }, dung: { t: .97, e: [5, 8, 8], d: "bib cuffs" }, dungsh: { t: .27, e: [5, 9], d: "bib roll" },
  skirt: { s: 482, f: 24 }, pleat: { s: 476, f: 26, d: "pleats" }, midi: { s: 575, f: 22, d: "wavy" }, longsk: { s: 672, f: 26, d: "wavy" }, tutu: { s: 462, f: 52, d: "tulle" }, kilt: { s: 520, f: 16, pat: "plaid", d: "pleats pin" }, pencil: { s: 528, f: -3, d: "" }, sklegg: { s: 474, f: 24, leg: 1, d: "pleats" },
  harem: { t: .93, e: [8, 24, 12], d: "elastic ankle" }, pyjama: { t: 1, e: [5, 9, 11], d: "elastic strings" }, paint: { t: .985, e: [3, 5, 6], d: "fly splash" }, star: { t: .985, e: [3, 6, 8], d: "fly stars" }, cord: { t: .985, e: [3, 5, 7], d: "fly cord" }, leather: { t: .97, e: [2, 3, 3], d: "fly gloss" }, swim: { t: .36, e: [5, 9], d: "elastic strings" }, snow: { t: 1, e: [7, 13, 13], d: "bib knee" }, riding: { t: .97, e: [2, 3, 2], d: "fly gloss" }
};
function hipsD(M, e) { return sym(0, 350, [[14, 350, M.wa - 2, 350, M.wa + e + 1, 348], [M.wa + e + 5, 366, M.hp + e, 372, M.hp + e, 398], [M.hp + e, 414, M.hp + e - 2, 428, M.hp + e - 6, 436], [30, 442, 6, 440, 0, 430]]); }
function legD(M, b) { var e = b.e; return limb(M.leg, M.legw, 0, b.t, function (f) { var q = f * b.t * 2, i = Math.min(1, Math.floor(q)), x = e[i], y = e[i + 1] == null ? e[i] : e[i + 1]; if (e.length === 2) return e[0] + (e[1] - e[0]) * f; return x + (y - x) * Math.min(1, q - i); }, { cap0: 0, cup: 4 }); }
function skirtD(M, b, wy) { var w = M.wa + 4, h = M.hp + b.f, L = b.s, wv = / wavy | tulle /.test(" " + (b.d || "") + " "); wy = wy || 348; return sym(0, wy + 2, [[14, wy + 2, w - 4, wy + 1, w, wy], [w + 8, wy + 22, Math.max(M.hp + 4, h - 12), wy + 50, h, L - 6], wv ? [h - 8, L + 10, h * .72, L - 4, h * .56, L + 6] : [h * .9, L + 2, h * .72, L + 5, h * .56, L + 6], wv ? [h * .42, L + 14, h * .3, L - 2, h * .18, L + 6] : [h * .42, L + 7, h * .3, L + 8, h * .18, L + 8], [h * .1, L + 9, 3, L + 9, 0, L + 9]]); }
function bottoms(a, M, id, c, c2, p) {
  var b = BOT[id]; if (!b) return; var d = " " + (b.d || "") + " ", l = ln(c), i; p = b.pat && p === "plain" ? b.pat : p; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  if (b.s) {
    if (b.leg) bottoms(a, M, "legging", c2, c, "plain");
    if (has("tulle")) { [[1.16, 14, .75], [1.04, 6, .85]].forEach(function (z) { C.globalAlpha *= z[2]; C.save(); C.translate(0, 350); C.scale(z[0], 1); C.translate(0, -350); sh(skirtD(M, Object.assign({}, b, { s: b.s + z[1] })), lt(c, .3), { w: 2 }); C.restore(); C.globalAlpha /= z[2]; }); }
    skirt(M, b, c, c2, p); return;
  }
  var L = legD(M, b), hip = hipsD(M, b.e[0]), y1 = L.end.y + 10;
  uni([L.d, mir(L.d), hip], c, { gs: [hg(0, M.hp + 8, c, .16), hg(-M.hp - 8, 0, c, .16), hg(-M.hp - 8, M.hp + 8, c, .16)], in: function (k) { pat(p, c, c2, 340, y1); if (k < 2) { C.fillStyle = al(dk(c, .5), .13); P(k ? "M-16 420L-2 420L-2 700L-18 700Z" : "M2 420L16 420L18 700L2 700Z"); C.fill(); } if (has("cord")) for (i = -90; i < 90; i += 6) line("M" + i + " 340L" + i + " 700", al(dk(c, .4), .35), 1.6); } });
  line("M0 428Q1 444 2 " + Math.min(470, y1 - 8), l, 2.2);
  both(function (s) {
    if (has("fly") || has("seam")) line("M" + (M.wa - 4) + " 360Q" + (M.hp - 16) + " 380 " + (M.hp + 2) + " 380", al(l, .75), 1.8);
    if (b.t > .6 && !has("crease")) { line("M" + (M.lx - 14) + " 548Q" + M.lx + " 556 " + (M.lx + 12) + " 550", al(l, .35), 1.8); line("M" + (M.lx + 13) + " 430Q" + (M.lx + 2) + " 438 " + (M.lx - 12) + " 436", al(l, .28), 1.8); }
    if (has("crease")) line("M" + (M.lx + 2) + " 400L" + (M.fx + 1) + " " + (y1 - 14), al(l, .55), 1.8);
    if (has("stripe")) clip(L.d, function () { var r = L.l, z = "", q = ""; for (i = 0; i < r.length; i++) { z += (i ? "L" : "M") + (r[i][0] > L.r[i][0] ? r : L.r)[i][0] + " " + r[i][1]; } line(z, c2, 15); line(z, c, 9); line(z, c2, 5); });
    if (has("rips")) { [[M.lx, 536], [M.lx - 4, 470], [M.lx + 3, 600]].forEach(function (z) { sh("M" + (z[0] - 13) + " " + z[1] + "Q" + z[0] + " " + (z[1] - 7) + " " + (z[0] + 12) + " " + z[1] + "Q" + z[0] + " " + (z[1] + 9) + " " + (z[0] - 13) + " " + z[1] + "Z", a.skin, { w: 1.6 }); line("M" + (z[0] - 9) + " " + (z[1] + 1) + "L" + (z[0] + 9) + " " + z[1], "#ffffff", 1.6); }); }
    if (has("cargo")) sh("R" + (M.hp - 17) + " 492 24 34 4", dk(c, .06), { w: 2 }), line("M" + (M.hp - 17) + " 502L" + (M.hp + 7) + " 502", l, 1.8);
    if (has("cuffs") || has("ankle") || has("roll")) { var w = L.end.w + 1.5; at(L.end.x, L.end.y, L.end.a, 1, function () { sh("R-9 " + -w + " 12 " + w * 2 + " 3.5", has("ankle") ? dk(c, .12) : lt(c, .22), { w: 2 }); }); }
    if (has("splash")) { var r = rnd(4); clip(L.d, function () { for (i = 0; i < 16; i++) fill(blob(5 + r() * 60, 420 + r() * 240, 4 + r() * 6, 7, i + 2, .5), RB[i % 6]); }); }
    if (has("stars")) [[M.lx + 6, 460], [M.lx - 5, 505], [M.lx + 5, 560], [M.lx - 3, 610]].forEach(function (z, k) { fill(starD(z[0], z[1], 9 - k), c2); });
    if (has("gloss")) line("M" + (M.lx - 12) + " 430Q" + (M.lx - 8) + " 540 " + (M.fx - 4) + " 640", al("#ffffff", .4), 4);
    if (has("knee")) sh("R" + (M.lx - 17) + " 522 34 44 8", c2, { w: 2 }); if (has("patch")) sh("M4 440Q20 520 10 580L4 580Z", c2, { w: 1.8 });
  });
  if (has("fly")) { line("M0 362L0 396Q0 412 -9 408", al(l, .75), 1.8); line("M" + -(M.wa + b.e[0] + 2) + " 362Q0 366 " + (M.wa + b.e[0] + 2) + " 362", al(l, .7), 1.8); fill("E0 357 3 3", "#e9c46a"); }
  if (has("elastic") || has("waistb")) { sh("M" + -(M.wa + b.e[0] + 1) + " 348Q0 352 " + (M.wa + b.e[0] + 1) + " 348L" + (M.wa + b.e[0] + 3) + " 362Q0 367 " + -(M.wa + b.e[0] + 3) + " 362Z", dk(c, .1), { w: 2 }); if (has("elastic")) for (i = -5; i < 6; i++) line("M" + i * 8 + " 353L" + i * 8 + " 362", al(l, .4), 1.4); }
  if (has("strings")) both(function () { line("M3 360Q9 376 7 388", lt(c, .8), 2.4); });
  if (has("bib")) M.bib = { c: c, c2: c2, p: p, w: M.wa + b.e[0] };
}
function skirt(M, b, c, c2, p, wy) {
  var d = " " + (b.d || "") + " ", l = ln(c), i, w = M.wa + 4, h = M.hp + b.f, D = skirtD(M, b, wy), y0 = wy || 348;
  sh(D, c, { g: hg(-h, h, c, .2), in: function () { pat(p, c, c2, y0 - 6, b.s + 12); for (i = -4; i < 5; i++) { var x0 = i * w / 5, x1 = i * h / 4.6; if (/ pleats /.test(d)) { C.fillStyle = al(dk(c, .5), .16); P("M" + x0 + " " + y0 + "L" + x1 + " " + (b.s + 14) + "L" + (x1 + 9) + " " + (b.s + 14) + "Z"); C.fill(); line("M" + x0 + " " + y0 + "L" + x1 + " " + (b.s + 12), al(l, .55), 1.7); } else if (i % 2) line("M" + x0 * 1.1 + " " + (y0 + 50) + "Q" + x1 * .9 + " " + (y0 + b.s) / 2 + " " + x1 + " " + (b.s + 12), al(l, .32), 2); } } });
  if (!wy) { sh("M" + -w + " 347Q0 352 " + w + " 347L" + (w + 2) + " 361Q0 366 " + -(w + 2) + " 361Z", dk(c, .1), { w: 2 }); } if (/ pin /.test(d)) line("M" + h * .45 + " 470L" + h * .5 + " 500", "#f1c40f", 3);
}
function bib(a, M) {
  var b = M.bib; if (!b) return; var c = b.c; both(function () { line("M26 262Q34 226 32 203", ln(c), 13); line("M26 262Q34 226 32 203", c, 8.4); });
  sh("M-30 262Q0 266 30 262L36 330Q44 344 " + b.w + " 352L" + -b.w + " 352Q-44 344 -36 330Z", c, { in: function () { pat(b.p, c, b.c2, 250, 360); } }); sh("M-17 284L17 284L17 306Q0 318 -17 306Z", dk(c, .07), { w: 2 }); both(function () { fill("E26 268 3.6 3.6", "#ffd43b"); line("E26 268 3.6 3.6", ln(c), 1.4); });
}
/* socks and shoes */
function socksOn(a, M) {
  var t = a.socks, c = a.sockC, i; if (t === "none") return; var t0 = { ankle: .93, crew: .8, knee: .6, stripe: .6, long: .42, frill: .88, warm: .58, tights: 0, fish: 0, sport: .58, odd: .62, dots: .74, heart: .62 }[t];
  [1, -1].forEach(function (d, k) {
    var cc = t === "odd" ? [c, mix(c, "#ffd43b", .75)][k] : c, l = limb(M.leg, M.legw, t0, t === "warm" ? .97 : 1, t === "warm" ? 4 : 1.2, { cap0: 0 }); C.save(); if (d < 0) C.scale(-1, 1);
    var ft = "M" + (M.fx - 12) + " 650C" + (M.fx - 12) + " 676 " + (M.fx - 20) + " 690 " + (M.fx - 21) + " 703C" + (M.fx - 21) + " 713 " + (M.fx - 12) + " 716 " + (M.fx + 1) + " 716C" + (M.fx + 14) + " 716 " + (M.fx + 23) + " 713 " + (M.fx + 22) + " 702C" + (M.fx + 21) + " 690 " + (M.fx + 12) + " 676 " + (M.fx + 12) + " 650Z";
    uni(t === "warm" ? [l.d] : [l.d, ft], cc, { w: 2.2, in: function () { if (t === "stripe" || t === "odd" && k) for (i = 380; i < 720; i += 18) { C.fillStyle = "#ffffff"; C.fillRect(-10, i, 90, 8); } if (t === "sport") { C.fillStyle = "#ffffff"; C.fillRect(-10, 566, 90, 7); C.fillRect(-10, 578, 90, 7); } if (t === "dots") for (i = 0; i < 40; i++) fill("E" + (M.fx - 24 + (i % 4) * 14 + (i >> 2 & 1) * 7) + " " + (590 + (i >> 2) * 12) + " 2.6 2.6", "#fff"); if (t === "heart") for (i = 0; i < 8; i++) fill(heartD(M.fx - 9 + (i & 1) * 16, 560 + i * 15, 5), "#fff"); if (t === "fish") for (i = -30; i < 60; i += 9) line("M" + i * 2 + " 380L" + (i * 2 + 130) + " 720M" + (i * 2 + 130) + " 380L" + i * 2 + " 720", al(dk(cc, .5), .45), 1.2); if (t === "warm") for (i = 540; i < 670; i += 8) line("M-10 " + i + "L90 " + i, al(dk(cc, .4), .35), 2.4); } });
    if (/crew|knee|stripe|long|sport|odd|heart/.test(t)) line("M" + (l.st.x - l.st.w) + " " + (l.st.y + 6) + "Q" + l.st.x + " " + (l.st.y + 9) + " " + (l.st.x + l.st.w) + " " + (l.st.y + 6), al(ln(cc), .6), 1.8);
    if (t === "frill") { var z = "M" + (l.st.x - l.st.w - 3) + " " + l.st.y; for (i = 0; i < 5; i++) z += "Q" + (l.st.x - l.st.w + (i + .5) * l.st.w * .42) + " " + (l.st.y + 11) + " " + (l.st.x - l.st.w + (i + 1) * l.st.w * .42) + " " + l.st.y; line(z, "#fff", 5); line(z, ln(cc), 1.6); } C.restore();
  });
}
function shoesOn(a, M) {
  var t = a.shoes, c = a.shoeC, q = a.shoeC2, l = ln(c), i, W = "#ffffff"; if (t === "bare") return;
  [1, -1].forEach(function (d) {
    C.save(); if (d < 0) C.scale(-1, 1); C.translate(M.fx, 0);
    function shaft(y, w0, w1, col, o) { sh("M" + -w0 + " " + y + "Q0 " + (y + 5) + " " + w0 + " " + y + "L" + w1 + " 682L" + -w1 + " 682Z", col, Object.assign({ g: hg(-w0, w0, col, .22) }, o)); }
    function low(col, y, o) { sh("M-13 " + (y || 666) + "C-14 682 -23 688 -24 702C-24 712 -12 714 0 714C12 714 25 712 25 702C24 688 14 682 13 " + (y || 666) + "Q0 " + ((y || 666) + 7) + " -13 " + (y || 666) + "Z", col, Object.assign({ g: hg(-24, 25, col, .16) }, o)); }
    function sole(col, h, w) { h = h || 9; w = w || 26; sh("R" + -w + " " + (716 - h) + " " + (w * 2) + " " + h + " " + Math.min(5, h / 2), col, { w: 2.2 }); }
    function laces(y0, n, col) { for (i = 0; i < n; i++) line("M" + (-7 - i * .8) + " " + (y0 + i * 6) + "L" + (7 + i * .8) + " " + (y0 + 1 + i * 6), col || W, 2.6); }
    function tongue(y) { sh("M-8 " + y + "Q0 " + (y - 6) + " 8 " + y + "L10 690L-10 690Z", lt(c, .12), { w: 1.8 }); }
    function toe(col, h) { sh("M-22 706C-22 " + (h || 690) + " 22 " + (h || 690) + " 23 706C16 712 -16 712 -22 706Z", col, { w: 2 }); }
    switch (t) {
      case "sneak": low(c); tongue(666); toe(lt(c, .3)); laces(672, 3, q === c ? W : q); line("M-23 696L-12 682M23 696L12 682", q, 4); sole(lum(c) > .85 ? "#f1e9e4" : W); break;
      case "run": low(c); tongue(664); laces(670, 3, W); line("M-22 702C-16 690 -14 684 -12 676M23 702C16 690 14 684 12 676", q, 4.5); sole(W, 11, 27); line("M-26 712L26 712", q, 2.6); break;
      case "high": case "court": shaft(t === "court" ? 640 : 634, 16, 15, c); low(c, 676); tongue(t === "court" ? 638 : 632); toe(t === "high" ? W : q); laces(644, 6, t === "high" ? W : q); if (t === "high") { fill("E13 656 4.6 4.6", W); fill(starD(13, 656, 3.8), q); } else line("M-24 700L-13 682M24 700L13 682", q, 6); sole(W, t === "court" ? 12 : 9); break;
      case "skate": low(c, 670); toe(c, 688); tongue(668); laces(674, 3, W); line("M-24 694Q-14 700 -8 688M24 694Q14 700 8 688", q, 3); sole("#e9dcc9", 10, 27); break; case "plat": low(c); tongue(664); laces(670, 3, q); sole(W, 20, 27); line("M-26 706L26 706", q, 2.4); break;
      case "strap": low(c); toe(lt(c, .2)); [672, 683].forEach(function (y) { sh("R-13 " + y + " 27 7.4 3", q, { w: 1.8 }); }); sole(W); break; case "slip": low(c, 676); clip("M-24 690L24 690L24 712L-24 712Z", function () { pat("checker", c, q, 676, 716); }); low("#000000", 676, { g: "rgba(0,0,0,0)" }); sole(W, 8); break;
      case "boot": shaft(632, 17, 16, c); low(c, 674); line("M12 640L12 668", al(l, .7), 5); sole(dk(c, .55), 8); break; case "tallb": shaft(566, 21, 15, c); low(c, 674); line("M-19 574Q0 580 19 574", al(l, .6), 2); sole(dk(c, .55), 8); break;
      case "combat": shaft(606, 18, 16, c); low(c, 674); tongue(604); laces(612, 11, q === c ? W : q); sole(dk(c, .6), 13, 27); break;
      case "cowboy": sh("M-20 588Q-12 600 0 590Q12 600 20 588L16 682L-16 682Z", c, { g: hg(-20, 20, c, .22) }); low(c, 674); line("M-10 606C-2 622 -10 640 0 656C10 640 2 622 10 606", q, 2.6); line("M-14 696Q0 684 14 696", q, 2.4); sole(dk(c, .55), 7); break;
      case "welly": shaft(590, 21, 17, c); low(c, 674); fill("R-19 596 38 7 3", lt(c, .3)); C.fillStyle = al("#ffffff", .4); C.fillRect(-13, 608, 5, 60); sole(q, 10, 26); break;
      case "snow": shaft(612, 21, 18, c); low(c, 672); fluff(0, 612, 23, q); [636, 654].forEach(function (y) { line("M-15 " + y + "L15 " + y, q, 3); }); sole(dk(c, .5), 13, 28); break; case "fur": shaft(622, 21, 19, c); low(c, 668); fluff(0, 624, 23, lt(c, .45)); fluff(0, 646, 23, lt(c, .45)); fluff(0, 668, 23, lt(c, .45)); sole(lt(c, .2), 8, 26); break;
      case "heel": case "block": if (t === "block") line("M-13 674Q0 684 13 674", l, 8), line("M-13 674Q0 684 13 674", c, 5); sh("M-20 692C-25 706 -14 717 0 717C14 717 25 706 20 692C12 702 -12 702 -20 692Z", c, { w: 2.2, g: hg(-22, 22, c, .2) }); fill("E-8 707 4.4 2", al("#ffffff", .6)); if (t === "heel") bowT(0, 700, 5, q); break;
      case "flat": case "mary": sh("M-20 690C-25 706 -16 716 0 716C16 716 25 706 20 690C12 700 -12 700 -20 690Z", c, { w: 2.4 }); if (t === "mary") { sh("R-18 685 37 6.6 3", c, { w: 1.8 }); fill("E12 688 2.6 2.6", q); } else bowT(0, 702, 6, q); line("M-18 714L18 714", dk(c, .5), 3); break;
      case "sandal": sole(q === c ? "#c49a6c" : q, 7, 23); line("M-19 700Q0 690 20 700M-15 684Q0 678 15 684M0 680L0 698", l, 8.4); line("M-19 700Q0 690 20 700M-15 684Q0 678 15 684M0 680L0 698", c, 5); break; case "flip": sole(c, 7, 23); line("M0 704L-17 690M0 704L17 690", l, 6.4); line("M0 704L-17 690M0 704L17 690", q, 3.8); break;
      case "slide": sole(dk(c, .15), 8, 24); sh("M-22 706C-22 688 22 688 23 706Z", c, { w: 2.2 }); fill("E0 700 5 4", q); break; case "clog": low(c, 684); [[-10, 696], [0, 693], [10, 696], [-5, 703], [6, 703]].forEach(function (z) { fill("E" + z[0] + " " + z[1] + " 2.4 2.2", dk(c, .45)); }); line("M-13 684Q0 676 13 684", dk(c, .12), 5); fill(starD(12, 700, 5), q); sole(dk(c, .06), 9, 27); break;
      case "slipper": case "bunny": sh("M-24 704C-26 682 26 682 25 704C24 716 -24 716 -24 704Z", c, { g: rg(-4, 692, 30, lt(c, .2), dk(c, .12)) }); if (t === "bunny") { both(function () { sh("M4 688C2 666 12 656 15 662C18 670 14 684 10 690Z", c, { w: 2 }); line("M10 684Q12 674 12 668", "#ffb3cb", 3); fill("E8 698 2 2.4", "#2b1a20"); }); fill("E0 703 2.6 2", "#ff7aa8"); } else fluff(0, 686, 17, lt(c, .5)); break;
      case "loaf": case "oxford": low(c, 676); if (t === "loaf") sh("M-15 690Q0 684 15 690L13 697Q0 692 -13 697Z", dk(c, .12), { w: 1.8 }); else { laces(678, 3, dk(c, .5)); line("M-20 700Q0 688 20 700", al(l, .7), 2); } fill("E-9 706 5 2", al("#ffffff", .45)); sole(dk(c, .6), 6, 25); break;
      case "stud": low(c); tongue(666); laces(672, 3, q); line("M-22 700L-10 684M22 700L10 684", q, 4); sole(dk(c, .4), 5, 25); [-18, -6, 6, 18].forEach(function (x) { fill("R" + (x - 2.5) + " 713 5 6 1", "#444"); }); break;
      case "roller": case "ice": shaft(626, 17, 16, c); low(c, 672); tongue(624); laces(632, 7, W); if (t === "ice") { fill("R-3 712 6 8 1", "#adb5bd"); fill("M-22 710L22 710L20 714L-20 714Z", "#868e96"); } else { [-15, 15].forEach(function (x) { sh("E" + x + " 715 7 6", q, { w: 2 }); }); fill("R-20 706 40 5 2", "#868e96"); } break;
      case "light": low(c); tongue(666); laces(672, 3, W); sole(W, 12, 27); RB.forEach(function (z, k) { fill("R" + (-23 + k * 8) + " 707 6 6 2", z); }); C.fillStyle = rg(0, 714, 34, al(q, .5), al(q, 0)); C.fillRect(-34, 694, 68, 34); break;
      case "mocc": low(c, 678); line("M-13 690Q0 676 13 690", dk(c, .4), 2.4); [-8, 0, 8].forEach(function (x) { line("M" + x + " 680L" + x * 1.3 + " 690", q, 3); }); sole(dk(c, .2), 5, 24); break;
      case "gold": sole(c, 6, 23); line("M-19 702Q0 692 20 702M-14 660L14 674M14 660L-14 674M-14 684L14 684", l, 6.6); line("M-19 702Q0 692 20 702M-14 660L14 674M14 660L-14 674M-14 684L14 684", c, 3.8); sh("M14 664C26 646 36 648 40 640C40 656 34 672 16 676Z", W, { w: 2 }); break;
      default: low(c); sole(W);
    }
    C.restore();
  });
}
function fluff(x, y, w, c) { var ds = [], i; for (i = -3; i < 4; i++) ds.push("E" + (x + i * w / 3.4) + " " + (y + (i & 1 ? 2 : -1)) + " " + w * .27 + " " + w * .28); uni(ds, c, { w: 2 }); }
/* dresses and all-in-ones */
var DR = {
  summer: [{ n: "scoop", sl: 0, hem: 330, e: 3 }, { s: 500, f: 26, d: "wavy" }], skater: [{ n: "crew", sl: .3, se: 4, hem: 330, e: 3, d: "rib" }, { s: 480, f: 32, d: "" }], maxi: [{ n: "v", sl: 0, hem: 330, e: 3 }, { s: 676, f: 26, d: "wavy" }], princess: [{ n: "scoop", sl: .22, se: 12, hem: 330, e: 2 }, { s: 692, f: 78, d: "wavy" }], party: [{ n: "square", sl: .2, se: 9, hem: 330, e: 2 }, { s: 476, f: 40, d: "wavy" }], shirtd: [{ n: "crew", sl: .6, se: 5, hem: 330, e: 5, d: "collar buttons" }, { s: 508, f: 16, d: "" }],
  knit: [{ n: "crew", sl: .96, se: 6, hem: 330, e: 5, fit: 4, d: "turtle knit" }, { s: 512, f: 6, d: "" }], dungd: [null, { s: 486, f: 22, d: "" }], ballet: [{ n: "scoop", sl: 0, hem: 334, e: 1 }, { s: 430, f: 58, d: "tulle" }], evening: [{ n: "wide", sl: .97, se: 2, hem: 330, e: 2 }, { s: 688, f: 12, d: "" }], hanfu: [{ n: "v", sl: .92, se: 20, hem: 330, e: 5, d: "wrap" }, { s: 690, f: 26, d: "pleats" }], sari: [{ n: "scoop", sl: .3, se: 3, hem: 342, e: 2 }, { s: 688, f: 14, d: "pleats" }], kimono: [{ n: "v", sl: .8, se: 24, hem: 330, e: 7, d: "wrap" }, { s: 684, f: 4, d: "" }], kaftan: [{ n: "v", sl: .8, se: 18, hem: 330, e: 9, fit: 10, d: "rib" }, { s: 680, f: 18, d: "" }],
  tiered: [{ n: "square", sl: .24, se: 9, hem: 330, e: 3 }, { s: 560, f: 34, d: "wavy" }], polo: [{ n: "crew", sl: 0, hem: 330, e: 2, d: "collar placket" }, { s: 466, f: 26, d: "pleats" }], mermaid: [{ n: "wide", sl: .3, se: 3, hem: 330, e: 1 }, { s: 690, f: 34, d: "wavy" }], fairy: [{ n: "scoop", sl: 0, hem: 330, e: 2 }, { s: 480, f: 44, d: "tulle" }], wedding: [{ n: "wide", sl: .96, se: 2, hem: 330, e: 2 }, { s: 694, f: 64, d: "wavy" }], abaya: [{ n: "crew", sl: .98, se: 14, hem: 330, e: 9, fit: 12, d: "mandarin" }, { s: 700, f: 20, d: "" }], ank: [{ n: "v", sl: .4, se: 8, hem: 330, e: 4, d: "wrap" }, { s: 590, f: 24, d: "wavy" }]
};
function dressOn(a, M) {
  var t = a.dress, c = a.dressC, c2 = a.dressC2, p = a.dressP, d = DR[t], i, b = Object.assign({}, a, { top: "dress", topC: c, topC2: c2 });
  if (t === "jump" || t === "romper" || t === "onesie" || t === "space" || t === "super") {
    bottoms(b, M, { jump: "wide", romper: "shorts", onesie: "pyjama", space: "snow", super: "legging" }[t], c, c2, p); M.bib = null; var T = { jump: { n: "v", sl: .3, se: 5, hem: 352, e: 4, fit: 3, d: "collar" }, romper: { n: "scoop", sl: .24, se: 6, hem: 352, e: 4, fit: 4, d: "buttons" }, onesie: { n: "crew", sl: .97, se: 8, hem: 356, e: 9, fit: 15, d: "buttons cuff hood" }, space: { n: "crew", sl: .97, se: 10, hem: 356, e: 10, fit: 16, d: "ring panel cuff" }, super: { n: "crew", sl: .97, se: 2, hem: 352, e: 2, d: "emblem" } }[t];
    skinArms(a, M); garment(b, M, T, c, c2, p, { other: 1 }); if (t === "onesie") { sh("E0 316 26 34", c2, { w: 2 }); } if (t !== "romper" && t !== "onesie" && t !== "super") belt(M, c2, T); if (t === "super") belt(M, c2, T); return;
  }
  if (t === "dungd") { skinArms(a, M); garment(b, M, { n: "crew", sl: .3, se: 5, hem: 380, e: 3, fit: 2, d: "rib" }, c2, c, "stripe" === p ? "plain" : "stripe", { other: 1 }); M.bib = { c: c, c2: c2, p: p, w: M.wa + 4 }; skirt(M, d[1], c, c2, p); bib(a, M); return; }
  skinArms(a, M); if (d[1].d.indexOf("tulle") >= 0) bottoms(b, M, t === "ballet" ? "tutu" : "tutu", lt(c, .15), c2, "plain"); else skirt(M, d[1], c, c2, p, 326);
  var y = d[1].s, h = M.hp + d[1].f;
  if (t === "tiered") [404, 470, 530].forEach(function (z, k) { var w = M.hp + d[1].f * (k + 1.2) / 4 + 2, s = "M" + -w + " " + z; for (i = 0; i < 8; i++) s += "Q" + (-w + (i + .5) * w / 4) + " " + (z + 13) + " " + (-w + (i + 1) * w / 4) + " " + z; line(s, al(ln(c), .8), 2.2); });
  if (t === "mermaid") { line("M-" + (M.hp - 4) + " 560Q0 580 " + (M.hp - 4) + " 560", c2, 5); } if (t === "princess" || t === "wedding") { both(function () { line("M" + (M.wa + 4) + " 336C" + [M.hp + 10, 420, h * .5, 540, h * .45, y].join(" "), al(ln(c), .4), 2.4); }); clip(skirtD(M, d[1], 326), function () { fill("M0 330C-20 430 -44 560 -58 720L58 720C44 560 20 430 0 330Z", al(c2, .55)); }); }
  if (t === "kimono") { line("M-6 330L10 " + (y + 6), al(ln(c), .7), 2.4); } if (t === "abaya" || t === "kaftan") line("M0 240L0 " + (y + 8), c2, 5); if (t === "sari") clip(skirtD(M, d[1], 326), function () { C.fillStyle = c2; C.fillRect(-140, y - 16, 280, 12); });
  if (t === "hanfu") clip(skirtD(M, d[1], 326), function () { C.fillStyle = al(c2, .75); C.fillRect(-140, 440, 280, 300); });
  garment(b, M, d[0], c, c2, p, { other: 1 });
  if (t === "sari") sh("M" + (M.sh - 26) + " 203C10 250 -30 300 -" + (M.wa + 8) + " 340L-" + (M.wa - 6) + " 366C0 330 30 290 " + (M.sh + 6) + " 214Z", c, { in: function () { pat(p, c, c2); line("M" + (M.sh - 26) + " 203C10 250 -30 300 -" + (M.wa + 8) + " 340", c2, 9); } });
  if (t !== "abaya" && t !== "kaftan" && t !== "knit" && t !== "evening") belt(M, t === "kimono" ? c2 : c2 === "#ffffff" ? dk(c, .14) : c2, { e: 3 }, t === "kimono" || t === "hanfu" ? 26 : t === "ballet" ? 8 : 11); if (/party|princess/.test(t)) bowT(0, 330, 15, c2);
  if (t === "evening") for (i = 0; i < 26; i++) fill(starD(Math.sin(i * 7) * 50, 240 + i * 17, 3, 4, .3), al("#ffffff", .9));
}
function belt(M, c, T, h) { var w = M.wa + (T.e || 0) + (T.fit || 0) + 1; h = h || 11; sh("M" + -w + " " + (330 - h / 2) + "Q0 " + (336 - h / 2) + " " + w + " " + (330 - h / 2) + "L" + w + " " + (330 + h / 2) + "Q0 " + (336 + h / 2) + " " + -w + " " + (330 + h / 2) + "Z", c, { w: 2 }); }

/* jackets: open at the front */
var JAC = { denim: { hem: 380, e: 9, fit: 12, sl: .95, se: 7, o: 17, d: "collar pockets seam cuff buttons" }, leather: { hem: 384, e: 9, fit: 9, sl: .96, se: 7, o: 18, d: "lapel zipd cuff shine" }, bomber: { hem: 388, e: 11, fit: 18, sl: .95, se: 10, o: 17, d: "band ribn cuff zip" }, varsity: { hem: 390, e: 11, fit: 17, sl: .95, se: 9, o: 17, d: "band ribn cuff letter buttons", sc: 1 }, blazer: { hem: 408, e: 8, fit: 9, sl: .96, se: 6, o: 18, d: "lapel pockets button" }, suit: { hem: 410, e: 7, fit: 7, sl: .96, se: 5, o: 14, d: "lapel pockets button hanky" }, cardigan: { hem: 410, e: 9, fit: 13, sl: .96, se: 7, o: 19, d: "edge pockets cuff buttons" }, puffer: { hem: 398, e: 17, fit: 24, sl: .95, se: 14, o: 13, d: "quilt ribn zip" }, gilet: { hem: 398, e: 15, fit: 22, sl: 0, o: 13, d: "quilt ribn zip" },
  raincoat: { hem: 456, e: 13, fit: 21, sl: .95, se: 10, o: 8, d: "hood pockets buttons" }, coat: { hem: 548, e: 13, fit: 19, sl: .96, se: 9, o: 15, d: "lapel pockets buttons" }, trench: { hem: 520, e: 13, fit: 16, sl: .95, se: 9, o: 12, d: "lapel pockets buttons beltd" }, fur: { hem: 440, e: 18, fit: 26, sl: .93, se: 15, o: 15, d: "fur" }, track: { hem: 392, e: 9, fit: 13, sl: .95, se: 7, o: 11, d: "mand sstripe zip band cuff" }, zip: { hem: 398, e: 10, fit: 15, sl: .95, se: 8, o: 14, d: "hood pockets zip band cuff" }, wind: { hem: 396, e: 13, fit: 20, sl: .94, se: 11, o: 9, d: "mand chev zip band cuff" }, lab: { hem: 540, e: 12, fit: 17, sl: .95, se: 8, o: 17, d: "lapel pockets pen" }, sherpa: { hem: 400, e: 13, fit: 19, sl: .94, se: 11, o: 11, d: "mand furl pockets zip" }, shirtj: { hem: 408, e: 8, fit: 13, sl: .62, se: 8, o: 20, d: "collar pat" }, hiviz: { hem: 398, e: 10, fit: 15, sl: 0, o: 11, d: "refl zip" }, tux: { hem: 410, e: 6, fit: 5, sl: .96, se: 5, o: 14, d: "satin button hanky" }, kim: { hem: 500, e: 11, fit: 17, sl: .74, se: 22, o: 17, d: "edge pat" }, sequin: { hem: 388, e: 9, fit: 11, sl: .95, se: 7, o: 17, d: "lapel sparkle" } };
function jacketOn(a, M) {
  var t = a.jacket, c = a.jackC, c2 = a.jackC2, j = JAC[t], l = ln(c), i; if (t === "none" || t === "cape") return;
  if (t === "poncho") { sh("M0 206C22 204 36 200 40 204C70 220 104 290 112 350L0 432L-112 350C-104 290 -70 220 -40 204C-36 200 -22 204 0 206Z", c, { g: hg(-110, 110, c, .18), in: function () { [[0, 12], [22, 6], [40, 14]].forEach(function (z) { line("M-130 " + (300 + z[0]) + "L0 " + (392 + z[0]) + "L130 " + (300 + z[0]), c2, z[1]); }); } }); sh("M-26 198Q0 216 26 198L30 208Q0 226 -30 208Z", dk(c, .1), { w: 2 }); for (i = -9; i < 10; i++) line("M" + i * 11.6 + " " + (430 - Math.abs(i) * 8.4) + "l".replace("l", "L") + i * 11.6 + " " + (442 - Math.abs(i) * 8.4), c, 3); return; }
  if (t === "chefj") { both(function () { line("M22 250Q28 226 26 200", c, 6); }); sh("M-26 250Q0 254 26 250L34 330Q50 338 " + (M.wa + 6) + " 344L" + (M.hp + 2) + " 480Q0 492 " + -(M.hp + 2) + " 480L" + -(M.wa + 6) + " 344Q-50 338 -34 330Z", c, { in: function () { pat(a.topP === "plain" ? "plain" : "plain", c, c2); } }); sh("M-30 384L30 384L28 424Q0 434 -28 424Z", c2, { w: 2 }); line("M-" + (M.wa + 6) + " 344Q0 356 " + (M.wa + 6) + " 344", c2, 5); return; }
  var d = " " + j.d + " ", e = j.e, w = M.wa + e + j.fit, h = Math.max(M.hp + e, w - 2), hem = j.hem, o = j.o, S = M.sh, sc = j.sc ? c2 : c; function has(k) { return d.indexOf(" " + k + " ") >= 0; }
  var pan = "M22 196C34 202 " + (S - 4) + " 201 " + (S + 9) + " 210C" + [S + 14, 228, M.ch + e + 2, 246, M.ch + e, 266].join(" ") + "C" + [M.ch + e, 288, w, 300, w, 324].join(" ") + "C" + [w, 356, h, 372, h, Math.min(hem, 404)].join(" ") + (hem > 404 ? "C" + [h + 2, 430, h + 6, hem - 20, h + 8, hem].join(" ") : "") + "Q" + (h * .55) + " " + (hem + 7) + " " + o + " " + (hem + 6) + "C" + [o, 340, o - 2, 280, o - 2, 256].join(" ") + "C" + [o, 232, 17, 212, 22, 196].join(" ") + "Z";
  var arms = [], ds = [], gs = []; if (j.sl) M.arm.forEach(function (z, k) { arms[k] = sleeve(M, k, j.sl, j.se); });
  function inn(k) { if (has("quilt")) for (i = 190; i < 420; i += 20) { line("M-160 " + i + "Q0 " + (i + 6) + " 160 " + i, al(l, .55), 2.2); line("M-160 " + (i + 6) + "Q0 " + (i + 12) + " 160 " + (i + 6), al("#ffffff", .22), 3.4); } if (has("pat")) pat(t === "kim" ? "flowers" : a.topP === "plain" ? "plaid" : a.topP, c, c2, 180, hem + 10); if (has("sparkle")) pat("sparkle", c, c2, 180, hem + 10); if (has("chev")) { C.fillStyle = c2; C.beginPath(); C.moveTo(-160, 240); C.lineTo(0, 290); C.lineTo(160, 240); C.lineTo(160, 150); C.lineTo(-160, 150); C.fill(); } if (has("fur")) { var r = rnd(7); for (i = 0; i < 260; i++) { var x = r() * 280 - 140, y = 190 + r() * 260; line("M" + x + " " + y + "Q" + (x + 3) + " " + (y + 4) + " " + x + " " + (y + 9), al(i % 2 ? dk(c, .35) : lt(c, .5), .6), 2); } } if (has("refl")) { C.fillStyle = "#e9ecef"; C.fillRect(-120, 296, 240, 11); C.fillRect(-120, 336, 240, 11); } if (has("shine")) line("M" + (S - 6) + " 236Q" + (S - 14) + " 290 " + (S - 16) + " 340", al("#ffffff", .3), 5); }
  if (arms.length && sc !== c) uni([arms[0].d, mir(arms[1].d)], sc, {});
  ds = sc === c && arms.length ? [arms[0].d, mir(arms[1].d), pan, mir(pan)] : [pan, mir(pan)]; gs = sc === c && arms.length ? [hg(S - 20, S + 56, c, .2), hg(-S - 56, -S + 20, c, .2), hg(-10, h + 6, c, .16), hg(-h - 6, 10, c, .16)] : [hg(-10, h, c, .16), hg(-h, 10, c, .16)];
  uni(ds, c, { gs: gs, in: inn });
  if (arms.length && sc === c) both(function () { line("M" + (M.ch + e) + " 268Q" + (M.ch + e) + " 246 " + (S + 5) + " 232", al(l, .8), 2); });
  if (has("cuff")) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); at(s.end.x, s.end.y, s.end.a, 1, function () { sh("R-8 " + (-s.end.w) + " 11 " + (s.end.w * 2) + " 4", j.sc ? c : dk(c, .12), { w: 2 }); }); C.restore(); });
  if (has("sstripe")) arms.forEach(function (s, k) { C.save(); if (k) C.scale(-1, 1); clip(s.d, function () { var z = ""; s.r.forEach(function (q, n) { z += (n ? "L" : "M") + q[0] + " " + q[1]; }); line(z, c2, 17); line(z, c, 10); line(z, c2, 4); }); C.restore(); });
  both(function (s) {
    if (has("band")) sh("M" + o + " " + (hem - 6) + "Q" + h * .55 + " " + (hem - 5) + " " + (h + 1) + " " + (hem - 13) + "L" + (h - 3) + " " + (hem + 3) + "Q" + h * .55 + " " + (hem + 10) + " " + o + " " + (hem + 9) + "Z", j.sc ? c2 : dk(c, .12), { w: 2 });
    if (has("ribn")) sh("M" + (o - 2) + " 236C" + [o + 2, 218, 18, 208, 20, 190].join(" ") + "C" + [30, 192, 33, 200, 31, 212].join(" ") + "C" + [28, 226, o + 8, 236, o + 6, 250].join(" ") + "Z", j.sc ? c2 : dk(c, .12), { w: 2 });
    if (has("mand")) sh("M" + (o - 2) + " 226C" + [o, 212, 18, 204, 19, 184].join(" ") + "C" + [28, 184, 32, 192, 31, 206].join(" ") + "L" + (o + 4) + " 234Z", has("furl") ? lt(c, .55) : c2, { w: 2 });
    if (has("collar")) sh("M" + (o - 3) + " 236C" + [o, 218, 16, 206, 19, 190].join(" ") + "C" + [34, 190, 42, 204, 38, 216].join(" ") + "L" + (o + 10) + " 244Z", lt(c, .08), { w: 2.2 });
    if (has("lapel") || has("satin")) sh("M" + (o - 1) + " 292C" + [o - 2, 250, 14, 216, 20, 190].join(" ") + "C" + [32, 192, 42, 206, 42, 222].join(" ") + "L30 230L42 240Z", has("satin") ? "#1b1b22" : lt(c, .1), { w: 2.2 });
    if (has("edge")) line("M" + (o + 2) + " " + (hem + 4) + "L" + o + " 258C" + [o + 2, 234, 19, 212, 23, 198].join(" "), c2, 6);
    if (has("hood")) sh("M" + (o - 4) + " 236C" + [o, 218, 18, 208, 22, 192].join(" ") + "C" + [50, 192, 58, 214, 38, 230].join(" ") + "C" + [28, 238, o + 8, 242, o - 4, 236].join(" ") + "Z", dk(c, .06), { w: 2.2 });
    if (has("fur")) fluffy(o, 292, c); if (has("pockets")) sh("M" + (w - 27) + " " + (hem > 440 ? 392 : 346) + "L" + (w - 5) + " " + (hem > 440 ? 388 : 342) + "L" + (w - 5) + " " + (hem > 440 ? 398 : 352) + "L" + (w - 27) + " " + (hem > 440 ? 402 : 356) + "Z", dk(c, .08), { w: 1.8 });
    if (has("seam")) { line("M" + (o + 1) + " 268L" + (M.ch + e - 2) + " 262", al(lt(c, .5), .8), 1.6); sh("R" + (o + 9) + " 272 19 17 3", dk(c, .05), { w: 1.8 }); }
    if (has("zip")) { line("M" + (o + 1) + " 250L" + (o + 1) + " " + (hem + 3), "#ced4da", 3); C.save(); C.setLineDash([2, 2.4]); line("M" + (o + 1) + " 250L" + (o + 1) + " " + (hem + 3), "#495057", 3, "butt"); C.restore(); }
    if (has("zipd")) line("M" + (o + 4) + " 298L" + (w - 8) + " " + (hem - 34), "#ced4da", 3);
    if (has("buttons") && s > 0) for (i = 276; i < hem - 4; i += 28) { fill("E" + (o + 6) + " " + i + " 3.2 3.2", c2); line("E" + (o + 6) + " " + i + " 3.2 3.2", al(l, .7), 1.2); }
  });
  if (has("button")) { fill("E" + (o + 5) + " 322 3.6 3.6", dk(c, .5)); } if (has("hanky")) fill("M-44 252L-38 240L-33 248L-28 240L-26 254Z", c2); if (has("letter")) txt((a.name || "M").charAt(0).toUpperCase(), -36, 274, 28, c2, { o: ln(c), lw: 3 }); if (has("pen")) { line("M-40 246L-40 262", "#1c7ed6", 3); line("M-34 246L-34 262", "#e03131", 3); sh("R-46 254 20 20 3", dk(c, .05), { w: 1.8 }); } if (has("beltd")) { sh("M" + -(w + 1) + " 326Q0 336 " + (w + 1) + " 326L" + (w + 1) + " 340Q0 350 " + -(w + 1) + " 340Z", dk(c, .16), { w: 2 }); sh("R-9 328 18 17 3", "#c9a227", { w: 1.8 }); }
}
function fluffy(o, y, c) { for (var i = 0; i < 7; i++) sh("E" + (o + 3 + Math.pow(1 - i / 6, 1.6) * 0 + (i > 3 ? 0 : (3 - i) * 5)) + " " + (202 + i * 15) + " 11 10", lt(c, .22), { w: 2 }); }
/* everything on the body, in order */
function dress(a, M) {
  var d = a.dress !== "none", over = a.dress === "none"; M.bib = null; socksOn(a, M);
  var longLeg = !d && BOT[a.bottom] && BOT[a.bottom].t > .9 && !/skinny|legging|riding|leather/.test(a.bottom), boots = /tallb|cowboy|welly|snow|combat|fur|boot$/.test(a.shoes);
  if (!boots || longLeg) shoesOn(a, M);
  if (d) dressOn(a, M);
  else {
    var jer = a.jersey !== "none", t = TOP[a.top] || TOP.tee, tuck = !jer && t.tuck; function up() { if (jer) jersey(a, M); else { garment(a, M, t, a.topC, a.topC2, a.topP, {}); if (!/hero|space|ninja|sailor|waistcoat/.test(a.top)) chest(a, M, a.topC); } }
    if (tuck) { skinArms(a, M); up(); } bottoms(a, M, a.bottom, a.botC, a.botC2, a.botP); if (!tuck) { skinArms(a, M); up(); } if (M.bib) bib(a, M);
  }
  if (boots && !longLeg) shoesOn(a, M);
  jacketOn(a, M);
  M.arm.forEach(function (p, i) { if (p[2][1] === 372 && p[1][1] === 308) { C.save(); if (i) C.scale(-1, 1); var e = wristAt(M, i); at(e.x, e.y, e.a, 1, function () { var hd = hand(e, M, 1); line(hd, ln(a.skin), LW * 2); fill(hd, a.skin); }); C.restore(); } });
}
