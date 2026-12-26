/* ---------- body: measurements by build, poses, skin ---------- */
var BUILD = { slim: [47, 47, 38, 58, .9], mid: [50, 50, 42, 63, 1], broad: [60, 58, 53, 64, 1.12], curvy: [51, 53, 42, 72, 1.08], round: [56, 60, 62, 74, 1.2], tall: [50, 49, 41, 61, .97], petite: [47, 48, 41, 60, .97], athlete: [57, 54, 44, 63, 1.1] };
var AGE = { kid: [.8, .66, 1.0], teen: [.93, .9, 1], adult: [1, 1, 1], old: [1.02, .95, 1], baby: [.64, .35, 1] };
function metrics(a) {
  var b = BUILD[a.body], m = a.g === "m", k = AGE[a.age], kid = small(a), M = {};
  M.sh = b[0] + (m ? 6 : 0); M.ch = b[1] + (m ? 4 : 0); M.wa = b[2] + (m ? 8 : 0); M.hp = b[3] - (m ? 5 : 0); M.lw = b[4] * (m ? 1.03 : 1);
  if (kid) { M.wa = Math.max(M.wa, M.ch - 3); M.hp = M.wa + 5 + (b[3] - 63) * .4; }
  if (a.age === "baby") { M.wa += 9; M.hp += 7; M.sh -= 2; M.lw *= 1.22; }
  if (a.age === "teen") M.wa += 1.5;
  M.kx = k[0]; M.ky = k[1] * (a.body === "tall" ? 1.06 : a.body === "petite" ? .92 : 1); M.kid = kid; M.m = m;
  M.lx = M.hp * .5; M.toe = 178 + (715 - 178) * M.ky;
  var S = [M.sh + 2, 223], p = a.pose, aw = [16.5 * M.lw, 12.2 * M.lw, 8.4 * M.lw];
  var down = [S, [M.sh + 23, 322], [M.sh + 34, 412]], bent = [S, [M.sh + 34, 312], [M.sh + 50, 236]], hip = [S, [M.sh + 50, 308], [M.hp + 14, 372]], up = [S, [M.sh + 52, 262], [M.sh + 70, 172]], wide = [S, [M.sh + 45, 300], [M.sh + 82, 372]], rel = [S, [M.sh + 28, 320], [M.sh + 28, 410]];
  // [arm at the viewer's right, arm at the viewer's left]
  var A = { stand: [down, down], wave: [up, down], hips: [hip, hip], hold: [bent, down], star: [up, up], relax: [rel, rel], walk: [down, wide], both: [bent, bent], left: [hip, down], fan: [wide, wide] }[p] || [down, down];
  M.arm = A; M.aw = aw; M.pose = p;
  var sp = p === "star" || p === "walk" || p === "fan" ? 9 : 0;
  M.leg = [[M.lx, 398], [M.lx + sp * .4, 545], [M.lx - 1 + sp, 664]]; M.legw = [M.lx - 1.5, 19.5 * M.lw, 11.2 * M.lw]; M.legw[0] = Math.min(M.legw[0], 34 * M.lw + 4); M.sp = sp;
  M.fx = M.lx - 1 + sp;                                                   // foot centre
  return M;
}
function torsoD(M, ex) { ex = ex || 0; return sym(0, 168, [[8, 168, 16, 170, 17, 176], [17, 190, 18, 196, 24, 200], [36, 206, M.sh - 4, 206, M.sh + 4, 214], [M.sh + 8, 226, M.ch + 1, 244, M.ch, 262], [M.ch, 284, M.wa + ex, 296, M.wa + ex, 322], [M.wa + ex, 350, M.hp + ex, 362, M.hp + ex, 396], [M.hp + ex, 412, M.hp - 10, 424, 12, 426], [8, 428, 3, 428, 0, 428]]); }
function hand(e, M, hold) {      // drawn in the wrist's own frame: x runs along the forearm
  var w = e.w; return hold ? "M-3 " + -w + "C4 " + (-w - 3) + " 14 -13 22 -11C31 -9 32 8 24 11C16 14 6 " + (w + 3) + " -3 " + w + "Z" :
    "M-3 " + -w + "C4 " + (-w - 1) + " 12 -11.5 22 -11C36 -10.5 50 -7 54 -2.5C57 1.5 50 5 38 7.5C28 10 14 11 -3 " + w + "Z";
}
function thumb(hold, side) { return hold ? "M6 -9C10 -16 20 -17 22 -12C22 -8 15 -7 12 -2Z" : "M4 " + 8 + "C10 14 18 20 27 21C31 21 31 16 27 14C21 11 18 8 16 4Z"; }
function skinBody(a, M) {
  var s = a.skin, gs = hg(-M.hp, M.hp, s, .13), ds = [torsoD(M)], gg = [gs], i;
  C.save(); C.lineJoin = "round";
  var lg = limb(M.leg, M.legw, 0, 1, 0, { cap0: 0 }), foot = "M" + (M.fx - 11) + " 652C" + (M.fx - 11) + " 676 " + (M.fx - 19) + " 690 " + (M.fx - 20) + " 703C" + (M.fx - 20) + " 712 " + (M.fx - 12) + " 715 " + (M.fx + 1) + " 715C" + (M.fx + 14) + " 715 " + (M.fx + 22) + " 712 " + (M.fx + 21) + " 702C" + (M.fx + 20) + " 690 " + (M.fx + 11) + " 676 " + (M.fx + 11) + " 652Z";
  [1, -1].forEach(function (d) { [lg.d, foot].forEach(function (q) { ds.push(d > 0 ? q : mir(q)); gg.push(hg(d > 0 ? 0 : -M.hp, d > 0 ? M.hp : 0, s, .13)); }); });
  uni(ds, s, { gs: gg });
  both(function () {
    line("M" + (M.lx - 9) + " 552Q" + M.lx + " 558 " + (M.lx + 8) + " 553", al(ln(s), .35), 1.8);
    for (i = -1; i < 3; i++) line("M" + (M.fx - 6 + i * 7.5) + " 714L" + (M.fx - 6 + i * 7.5) + " 706", al(ln(s), .75), 1.5);
    line("M20 211Q34 213 " + (M.sh - 14) + " 210", al(ln(s), .3), 1.6);                       // collar bone
  });
  C.restore(); neckShade(s);
}
function neckShade(s) { clip("M-17 160L17 160L19 197Q0 206 -19 197Z", function () { C.fillStyle = vg(170, 206, al(dk(s, .55), .72), al(dk(s, .5), 0)); C.fillRect(-30, 160, 60, 50); }); }
function eachArm(M, fn) { [1, -1].forEach(function (d, i) { C.save(); if (d < 0) C.scale(-1, 1); fn(M.arm[i], d, i); C.restore(); }); }
function holding(a, M, i) { return M.arm[i][2][1] < 260 && !(a.pose === "wave" || a.pose === "star") || M.grip && M.grip[i]; }
var noArms = false;
function skinArms(a, M) { if (noArms) return;
  var s = a.skin;
  eachArm(M, function (p, d, i) {
    var l = limb(p, M.aw, .02, 1, 0), h = holding(a, M, i), e = l.end, g = C.createLinearGradient(p[1][0] - 14, 0, p[1][0] + 16, 0); g.addColorStop(0, d > 0 ? s : dk(s, .13)); g.addColorStop(.5, lt(s, .05)); g.addColorStop(1, dk(s, .13));
    // hand + arm as one silhouette
    var hd = hand(e, M, h), th = thumb(h), up = p[2][1] < 200;
    line(l.d, edge(s), LW * 1.7); at(e.x, e.y, e.a, [1, up ? -1 : 1], function () { line(hd, edge(s), LW * 1.7); line(th, edge(s), LW * 1.7); });
    cast([l.d]); fill(l.d, g); puff(l.d, s, .85); at(e.x, e.y, e.a, [1, up ? -1 : 1], function () { fill(hd, s); puff(hd, s, .7); fill(th, s); puff(th, s, .6); if (!h) { line("M30 -4L50 -3", al(ln(s), .45), 1.4); line("M30 1.5L48 2", al(ln(s), .45), 1.4); } else line("M20 -5Q26 0 21 6", al(ln(s), .45), 1.4); });
  });
}
function wristAt(M, i) { return limb(M.arm[i], M.aw, 0, 1, 0).end; }
