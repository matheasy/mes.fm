/* ---------- drawing helpers. Doll units: x 0 = middle, y 0 = top of the head, 178 = chin, ~715 = soles (adult) ---------- */
var C = null, LW0 = 1.5, LW = LW0, SCALE = 1;      // the canvas context in use, outline width
function mix(a, b, t) { var p = rgb3(a), q = rgb3(b); return hex3(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); }
function dk(c, t) { return mix(c, "#3b1626", t == null ? .22 : t); }
function lt(c, t) { return mix(c, "#ffffff", t == null ? .25 : t); }
function al(c, a) { var p = rgb3(c); return "rgba(" + p[0] + "," + p[1] + "," + p[2] + "," + a + ")"; }
function lum(c) { var p = rgb3(c); return (p[0] * .299 + p[1] * .587 + p[2] * .114) / 255; }
function small(a) { return a.age === "kid" || a.age === "baby"; }
function ln(c) { return mix(mix(c, "#5a2a12", .3), "#2a0f1c", .3); }                       // outline colour that suits a fill
function edge(c) { return al(mix(ln(c), shd(c, .5), .55), SOLID ? .34 : .5); }      // the soft edge of a shape: a hint of shade, not an ink line (ink made people look like paper)
function rnd(seed) { var s = seed * 9301 + 49297; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
var PARSED = {}, PN = 0;
function parse(d) {
  var c = PARSED[d]; if (c) return c;
  var t = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [], o = [], i = 0, n = { M: 2, L: 2, C: 6, Q: 4, Z: 0, E: 4, R: 5 }, k;
  while (i < t.length) { k = t[i++]; if (n[k] == null) throw new Error("path " + d.slice(0, 60)); do { var a = [k]; for (var j = 0; j < n[k]; j++) a.push(+t[i++]); o.push(a); } while (n[k] && i < t.length && !/[A-Za-z]/.test(t[i])); }
  if (++PN > 4000) { PARSED = {}; PN = 0; }
  return (PARSED[d] = o);
}
// M L C Q Z as in SVG (absolute), E cx cy rx ry = ellipse, R x y w h r = rounded box
function tr(d) {
  parse(d).forEach(function (a) {
    switch (a[0]) {
      case "M": C.moveTo(a[1], a[2]); break; case "L": C.lineTo(a[1], a[2]); break; case "Z": C.closePath(); break;
      case "C": C.bezierCurveTo(a[1], a[2], a[3], a[4], a[5], a[6]); break; case "Q": C.quadraticCurveTo(a[1], a[2], a[3], a[4]); break;
      case "E": C.moveTo(a[1] + a[3], a[2]); C.ellipse(a[1], a[2], Math.max(.01, a[3]), Math.max(.01, a[4]), 0, 0, 6.2832); break;
      case "R": var x = a[1], y = a[2], w = a[3], h = a[4], r = Math.min(a[5], w / 2, h / 2); C.moveTo(x + r, y); C.lineTo(x + w - r, y); C.quadraticCurveTo(x + w, y, x + w, y + r); C.lineTo(x + w, y + h - r); C.quadraticCurveTo(x + w, y + h, x + w - r, y + h); C.lineTo(x + r, y + h); C.quadraticCurveTo(x, y + h, x, y + h - r); C.lineTo(x, y + r); C.quadraticCurveTo(x, y, x + r, y); C.closePath(); break;
    }
  });
}
function mir(d) {      // the same path on the other side
  return parse(d).map(function (a) { if (a[0] === "Z") return "Z"; if (a[0] === "E") return "E" + [-a[1], a[2], a[3], a[4]].join(" "); if (a[0] === "R") return "R" + [-a[1] - a[3], a[2], a[3], a[4], a[5]].join(" "); return a[0] + a.slice(1).map(function (v, i) { return i % 2 ? v : -v; }).join(" "); }).join("");
}
function P(d) { C.beginPath(); tr(d); }
function fill(d, c) { P(d); C.fillStyle = c; C.fill(); }
function line(d, c, w, cap) { P(d); C.strokeStyle = c; C.lineWidth = w || LW; C.lineCap = cap || "round"; C.lineJoin = "round"; C.stroke(); }
function clip(d, fn) { C.save(); P(d); C.clip(); fn(); C.restore(); }
function at(x, y, r, s, fn) { C.save(); C.translate(x, y); if (r) C.rotate(r); if (s != null && s !== 1) { if (s.length) C.scale(s[0], s[1]); else C.scale(s, s); } fn(); C.restore(); }
function both(fn) { fn(1); C.save(); C.scale(-1, 1); fn(-1); C.restore(); }
function hg(x0, x1, c, d) { var g = C.createLinearGradient(x0, 0, x1, 0); d = d || .2; g.addColorStop(0, shd(c, d * .8)); g.addColorStop(.16, c); g.addColorStop(.36, lt(c, .05 + .13 * (1 - lum(c)) + d * .3)); g.addColorStop(.6, c); g.addColorStop(1, shd(c, .1 + d * 1.35)); return g; }      // a round thing lit from the left
function vg(y0, y1, a, b) { var g = C.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
function rg(x, y, r, a, b, r0) { var g = C.createRadialGradient(x, y, r0 || 0, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); return g; }
/* The rounded, lit look (2026-12-24): every shape gets a band of light on its upper left and shade on its lower right, both soft, so it
   reads as a solid thing instead of a flat sticker. The light is the blurred shadow of the area AROUND the shape falling into it, so it
   follows any outline. The light always comes from the upper left, also in mirrored parts. Shapes smaller than a few pixels skip it. */
var BOX = {}, BN = 0;
function bounds(d) {
  var b = BOX[d]; if (b) return b; b = [1e9, 1e9, -1e9, -1e9]; function g(x, y) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  parse(d).forEach(function (a) { if (a[0] === "E") g(a[1] - a[3], a[2] - a[4]), g(a[1] + a[3], a[2] + a[4]); else if (a[0] === "R") g(a[1], a[2]), g(a[1] + a[3], a[2] + a[4]); else for (var i = 1; i < a.length; i += 2) g(a[i], a[i + 1]); });
  if (++BN > 4000) { BOX = {}; BN = 0; } return (BOX[d] = b);
}
function shd(c, t) { var p = rgb3(c), g = lum(c) * 255 * .12; t = 1 - t; return mix(hex3(Math.max(0, p[0] * 1.12 - g) * t, Math.max(0, p[1] * 1.12 - g) * t, Math.max(0, p[2] * 1.12 - g) * t), "#4a1a5c", .1); }      // a shade that keeps its colour (skin, pink and yellow do not go grey)
var SCR = [], RIMS = [[.5, .56, .8], [-.55, -.5, 1.9], [0, 0, .55]];
// kept in plain memory (willReadFrequently): on the graphics chip the Android emulator's WebView 149 did not wipe a used sheet, so a boy got the pigtails of the girl drawn before him
function scratch(i, w, h) { var c = SCR[i]; if (!c) { c = SCR[i] = document.createElement("canvas"); } if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } var x = c.getContext("2d", { willReadFrequently: true }); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, w + 1, h + 1); return x; }
// ds = one path, or several that count as one body
function puff(ds, c, k) {
  if (!C.getTransform || typeof document === "undefined") return; if (typeof ds === "string") ds = [ds]; k = (k || 1) * (SOLID ? .55 : 1); var T = C.getTransform(), S = T ? Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)) : 0, b = [1e9, 1e9, -1e9, -1e9], sm = 1e9, L = lum(c), i;
  ds.forEach(function (d) { var q = bounds(d); b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])]; sm = Math.min(sm, Math.max(q[2] - q[0], 0), Math.max(q[3] - q[1], 0)); }); if (ds.length > 1) sm = Math.max(sm, Math.min(b[2] - b[0], b[3] - b[1]) * .4);
  var q = Math.max(2, Math.min(24, sm * .3)) * S; if (!(q >= 1.6)) return;
  // the part of the canvas it covers, in device pixels
  var xs = [], ys = []; [[0, 1], [2, 1], [0, 3], [2, 3]].forEach(function (p) { xs.push(b[p[0]] * T.a + b[p[1]] * T.c + T.e); ys.push(b[p[0]] * T.b + b[p[1]] * T.d + T.f); });
  var cw = C.canvas ? C.canvas.width : 4096, ch = C.canvas ? C.canvas.height : 4096, x0 = Math.floor(Math.max(-q * 3, Math.min.apply(0, xs))) - 2, y0 = Math.floor(Math.max(-q * 3, Math.min.apply(0, ys))) - 2, w = Math.ceil(Math.min(cw + q * 3, Math.max.apply(0, xs))) + 3 - x0, h = Math.ceil(Math.min(ch + q * 3, Math.max.apply(0, ys))) + 3 - y0; if (w < 4 || h < 4 || w > 5000 || h > 5000) return;
  // big shapes: the soft light is worked out at half size (four times less work, no difference to see: the outline covers the edge)
  var z = q > 9 ? .5 : 1, w1 = w, h1 = h; if (z < 1) { q *= z; w = Math.ceil(w * z); h = Math.ceil(h * z); }
  var m = Math.ceil(q * 3) + 2, W = w + 2 * m, H = h + 2 * m, A0 = scratch(0, W, H), A1 = scratch(1, W, H), keep = C, col = [al(lt(c, .55), (L > .85 ? .8 : .3 + .3 * L) * k), al(shd(c, .46), (L > .8 ? .36 : .62) * k), al(shd(c, .55), .26 * k)];
  // A0 = everything that is not the shape; A1 = its three blurred shadows, cut to the shape
  A0.fillStyle = "#000"; A0.fillRect(0, 0, W, H); A0.globalCompositeOperation = "destination-out"; A0.setTransform(T.a * z, T.b * z, T.c * z, T.d * z, (T.e - x0) * z + m, (T.f - y0) * z + m); C = A0; for (i = 0; i < ds.length; i++) { P(ds[i]); C.fill(); } C = keep;
  A1.save(); for (i = 0; i < (q / z < 6 ? 2 : 3); i++) { A1.shadowColor = col[i]; A1.shadowOffsetX = RIMS[i][0] * q + 9000; A1.shadowOffsetY = RIMS[i][1] * q; A1.shadowBlur = RIMS[i][2] * q; A1.drawImage(A0.canvas, 0, 0, W, H, -9000, 0, W, H); } A1.restore();
  A1.globalCompositeOperation = "destination-out"; A1.drawImage(A0.canvas, 0, 0, W, H, 0, 0, W, H);
  C.save(); C.setTransform(1, 0, 0, 1, 0, 0); C.drawImage(A1.canvas, m, m, w1 * z, h1 * z, x0, y0, w1, h1); C.restore();
}
/* A whole figure is drawn on its own see-through sheet first. That is what lets one part throw a soft shadow on the parts under it without
   any shadow falling on the background (cast), and one light run over everything at the end. b = [left, top, right, bottom] in doll units. */
var LAYER = 0;
function layer(b, fn) {
  if (LAYER || typeof document === "undefined" || !C.getTransform) return fn(); var T = C.getTransform(); if (!T || T.b || T.c) return fn();
  var cw = C.canvas ? C.canvas.width : 4096, ch = C.canvas ? C.canvas.height : 4096, xa = Math.min(b[0] * T.a, b[2] * T.a) + T.e, xb = Math.max(b[0] * T.a, b[2] * T.a) + T.e, x0 = Math.floor(Math.max(0, xa)), y0 = Math.floor(Math.max(0, b[1] * T.d + T.f)), w = Math.ceil(Math.min(cw, xb)) - x0, h = Math.ceil(Math.min(ch, b[3] * T.d + T.f)) - y0, keep = C; if (w < 1 || h < 1) return;
  var X = scratch(2, w, h); X.save(); X.setTransform(T.a, 0, 0, T.d, T.e - x0, T.f - y0); C = X; LAYER = 1;
  try { fn(); C.globalCompositeOperation = "source-atop"; var g = C.createLinearGradient(b[0] * .35, b[1] * .4, b[2] * .5, b[3]); g.addColorStop(0, "rgba(255,248,230,.05)"); g.addColorStop(.42, "rgba(255,248,230,0)"); g.addColorStop(.62, "rgba(48,18,80,0)"); g.addColorStop(1, "rgba(48,18,80,.17)"); C.fillStyle = g; C.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); }
  finally { X.restore(); C = keep; LAYER = 0; }
  C.save(); C.setTransform(1, 0, 0, 1, 0, 0); C.drawImage(X.canvas, 0, 0, w, h, x0, y0, w, h); C.restore();
}
function cast(ds) {
  if (!LAYER) return; var T = C.getTransform(), S = Math.sqrt(Math.abs(T.a * T.d - T.b * T.c)); if (S < .22) return; var i, b, z = 0; for (i = 0; i < ds.length; i++) { b = bounds(ds[i]); z = Math.max(z, Math.min(b[2] - b[0], b[3] - b[1])); } if (z < 14) return; z = Math.min(1, z / 40);
  C.save(); C.globalCompositeOperation = "source-atop"; C.shadowColor = "rgba(44,14,58,.5)"; C.shadowOffsetX = 2.4 * z * S; C.shadowOffsetY = 5.5 * z * S; C.shadowBlur = 11 * z * S; C.fillStyle = "#2c0e3a"; for (i = 0; i < ds.length; i++) { P(ds[i]); C.fill(); } C.restore();
}
// a soft pool of light or shade; and the shade one thing casts on the thing below it (call inside a clip of the lower thing)
function glow(x, y, rx, ry, col, a) { C.save(); C.translate(x, y); C.scale(rx, ry); C.fillStyle = rg(0, 0, 1, al(col, a), al(col, 0)); C.beginPath(); C.arc(0, 0, 1, 0, 6.3); C.fill(); C.restore(); }
// one shape: fill, soft shading inside, outline
function sh(d, c, o) {
  o = o || {}; if (o.p !== 0) cast([d]); P(d); C.fillStyle = o.g || c; C.fill();
  if (o.in) clip(d, o.in);
  if (o.p !== 0) puff(d, c, o.p);
  if (o.o !== 0) line(d, o.o || edge(c), (o.w || LW) * (o.o ? 1 : .72));
}
// several shapes that become one silhouette (no lines where they overlap)
function uni(ds, c, o) {
  o = o || {}; var i; if (o.p !== 0) cast(ds);
  if (o.o !== 0) for (i = 0; i < ds.length; i++) line(ds[i], o.o || edge(c), (o.w || LW) * 1.7);
  for (i = 0; i < ds.length; i++) { P(ds[i]); C.fillStyle = o.gs && o.gs[i] || o.g || c; C.fill(); if (o.seq) { if (o.in) clip(ds[i], one); puff(ds[i], c, o.p); } }
  if (o.in && !o.seq) for (i = 0; i < ds.length; i++) clip(ds[i], one);
  if (o.p !== 0 && !o.seq) puff(ds, c, o.p);
  function one() { o.in(i); }
}
/* a limb: smooth tube through points with a half-width at each, from t0 to t1 (0-1). Returns {d, end:{x,y,a,w}} */
function limb(ps, ws, t0, t1, ex, o) {
  o = o || {}; var n = ps.length - 1, N = 18, l = [], r = [], i, k, e, q;
  function cr(a, b, c, d, t) { return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }
  function pt(t) { t = cl(t, 0, 1) * n; var j = Math.min(n - 1, Math.floor(t)), f = t - j, g = function (m) { return ps[cl(m, 0, n)]; }, w = function (m) { return ws[cl(m, 0, n)]; }; return [cr(g(j - 1)[0], g(j)[0], g(j + 1)[0], g(j + 2)[0], f), cr(g(j - 1)[1], g(j)[1], g(j + 1)[1], g(j + 2)[1], f), cr(w(j - 1), w(j), w(j + 1), w(j + 2), f)]; }
  for (i = 0; i <= N; i++) {
    k = t0 + (t1 - t0) * i / N; q = pt(k); e = typeof ex === "function" ? ex(i / N) : ex || 0;
    var a = pt(Math.max(0, k - .01)), b = pt(Math.min(1, k + .01)), dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1, w = q[2] + e;
    l.push([q[0] - dy / m * w, q[1] + dx / m * w]); r.push([q[0] + dy / m * w, q[1] - dx / m * w]);
    if (i === N) var end = { x: q[0], y: q[1], a: Math.atan2(dy, dx), w: w };
    if (!i) var st = { x: q[0], y: q[1], a: Math.atan2(dy, dx), w: w };
  }
  var f2 = function (v) { return Math.round(v * 10) / 10; }, pth = function (z) { return z.slice(1).map(function (v) { return "L" + f2(v[0]) + " " + f2(v[1]); }).join(""); };
  var R2 = r.slice().reverse(), cap = "", cap0 = "";
  if (o.cap0 !== 0) cap0 = "Q" + f2(st.x - Math.cos(st.a) * st.w * 1.5) + " " + f2(st.y - Math.sin(st.a) * st.w * 1.5) + " " + f2(l[0][0]) + " " + f2(l[0][1]);
  if (o.cap) cap = "Q" + f2(end.x + Math.cos(end.a) * end.w * o.cap) + " " + f2(end.y + Math.sin(end.a) * end.w * o.cap) + " " + f2(R2[0][0]) + " " + f2(R2[0][1]);
  else if (o.cup) cap = "Q" + f2(end.x + Math.cos(end.a) * o.cup) + " " + f2(end.y + Math.sin(end.a) * o.cup) + " " + f2(R2[0][0]) + " " + f2(R2[0][1]);
  return { d: "M" + f2(l[0][0]) + " " + f2(l[0][1]) + pth(l) + (cap || "L" + f2(R2[0][0]) + " " + f2(R2[0][1])) + pth(R2) + cap0 + "Z", end: end, st: st, l: l, r: r };
}
// right half given as [x0, y0, [c1x,c1y,c2x,c2y,x,y], ...] from the top middle to the bottom middle -> the whole outline
function sym(x0, y0, s) {
  var d = "M" + x0 + " " + y0, p = [[x0, y0]], i;
  s.forEach(function (q) { d += "C" + q.join(" "); p.push([q[4], q[5]]); });
  if (Math.abs(p[p.length - 1][0]) > .1) d += "L" + -p[p.length - 1][0] + " " + p[p.length - 1][1];
  for (i = s.length - 1; i >= 0; i--) d += "C" + [-s[i][2], s[i][3], -s[i][0], s[i][1], -p[i][0], p[i][1]].join(" ");
  return d + "Z";
}
function starD(x, y, r, n, k) { var d = "", i, a, q; n = n || 5; for (i = 0; i < n * 2; i++) { a = -Math.PI / 2 + i * Math.PI / n; q = i % 2 ? r * (k || .46) : r; d += (i ? "L" : "M") + (x + Math.cos(a) * q).toFixed(2) + " " + (y + Math.sin(a) * q).toFixed(2); } return d + "Z"; }
function heartD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } return "M" + f(0, .95) + "C" + f(-1.5, -.1) + " " + f(-.85, -1.15) + " " + f(0, -.4) + "C" + f(.85, -1.15) + " " + f(1.5, -.1) + " " + f(0, .95) + "Z"; }
function flower(x, y, r, c, m) { for (var i = 0; i < 5; i++) { var a = i * 1.2566 - 1.57; fill("E" + (x + Math.cos(a) * r * .55).toFixed(2) + " " + (y + Math.sin(a) * r * .55).toFixed(2) + " " + (r * .48).toFixed(2) + " " + (r * .48).toFixed(2), c); } fill("E" + x + " " + y + " " + r * .33 + " " + r * .33, m || "#ffd75e"); }
function boltD(x, y, r) { return [[.2, -1], [-.6, .15], [-.05, .15], [-.25, 1], [.6, -.25], [.05, -.25]].map(function (p, i) { return (i ? "L" : "M") + (x + p[0] * r).toFixed(2) + " " + (y + p[1] * r).toFixed(2); }).join("") + "Z"; }
function moonD(x, y, r) { return "M" + (x + r * .35) + " " + (y - r * .95) + "C" + [x - r * 1.35, y - r * .9, x - r * 1.35, y + r * .9, x + r * .35, y + r * .95].join(" ") + "C" + [x - r * .45, y + r * .45, x - r * .45, y - r * .45, x + r * .35, y - r * .95].join(" ") + "Z"; }
function dropD(x, y, r) { return "M" + x + " " + (y - r) + "C" + [x + r * .3, y - r * .4, x + r * .75, y, x + r * .7, y + r * .35].join(" ") + "C" + [x + r * .6, y + r * 1.15, x - r * .6, y + r * 1.15, x - r * .7, y + r * .35].join(" ") + "C" + [x - r * .75, y, x - r * .3, y - r * .4, x, y - r].join(" ") + "Z"; }
function pearD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } return "M" + f(0, -.75) + "C" + f(.45, -.8) + " " + f(.38, -.25) + " " + f(.6, .05) + "C" + f(1, .6) + " " + f(.5, 1.05) + " " + f(0, 1) + "C" + f(-.5, 1.05) + " " + f(-1, .6) + " " + f(-.6, .05) + "C" + f(-.38, -.25) + " " + f(-.45, -.8) + " " + f(0, -.75) + "Z"; }
function flyD(x, y, r) { function f(a, b) { return (x + a * r).toFixed(2) + " " + (y + b * r).toFixed(2); } var h = "M" + f(0, .1) + "C" + f(.3, -1) + " " + f(1.2, -.95) + " " + f(1, -.2) + "C" + f(.95, .1) + " " + f(.6, .15) + " " + f(.45, .15) + "C" + f(.95, .3) + " " + f(.75, 1) + " " + f(.4, .85) + "C" + f(.15, .75) + " " + f(.05, .4) + " " + f(0, .1) + "Z"; return h + "M" + f(0, .1) + "C" + f(-.3, -1) + " " + f(-1.2, -.95) + " " + f(-1, -.2) + "C" + f(-.95, .1) + " " + f(-.6, .15) + " " + f(-.45, .15) + "C" + f(-.95, .3) + " " + f(-.75, 1) + " " + f(-.4, .85) + "C" + f(-.15, .75) + " " + f(-.05, .4) + " " + f(0, .1) + "Z"; }
function txt(s, x, y, px, c, o) { o = o || {}; C.save(); C.font = (o.w || "900") + " " + px + "px " + (o.f || "'Arial Rounded MT Bold','Baloo 2',Nunito,Arial,sans-serif"); C.textAlign = "center"; C.textBaseline = "middle"; if (o.max) { var m = C.measureText(s).width; if (m > o.max) { C.translate(x, y); C.scale(o.max / m, 1); C.translate(-x, -y); } } if (o.o) { C.strokeStyle = o.o; C.lineWidth = o.lw || px * .16; C.lineJoin = "round"; C.strokeText(s, x, y); } C.fillStyle = c; C.fillText(s, x, y); C.restore(); }
function blob(x, y, r, n, seed, k) { var q = rnd(seed), d = "", p = [], i; for (i = 0; i < n; i++) { var a = i / n * 6.2832, z = r * (1 - (k || .35) * q()); p.push([x + Math.cos(a) * z, y + Math.sin(a) * z]); } for (i = 0; i < n; i++) { var b = p[(i + 1) % n], mx = (p[i][0] + b[0]) / 2, my = (p[i][1] + b[1]) / 2; if (!i) { var z0 = p[n - 1]; d = "M" + ((z0[0] + p[0][0]) / 2).toFixed(1) + " " + ((z0[1] + p[0][1]) / 2).toFixed(1); } d += "Q" + p[i][0].toFixed(1) + " " + p[i][1].toFixed(1) + " " + mx.toFixed(1) + " " + my.toFixed(1); } return d + "Z"; }

/* ---------- cloth patterns: painted inside the current clip, over x -130..130, y y0..y1 ---------- */
var RB = ["#ff5d5d", "#ffa94d", "#ffe066", "#69db7c", "#4dabf7", "#b197fc"];
function pat(id, c, c2, y0, y1) {
  var x, y, i, r = rnd(5); y0 = y0 == null ? 180 : y0; y1 = y1 == null ? 700 : y1;
  function grid(st, fn, off) { var n = 0; for (y = y0 - st; y < y1 + st; y += st * .86) { n++; for (x = -132 + (n % 2 ? st / 2 : 0); x < 134; x += st) fn(x, y, n); } }
  function bars(st, w, a, col) { C.save(); C.strokeStyle = col || c2; C.lineWidth = w; C.lineCap = "butt"; C.beginPath(); for (x = -500; x < 500; x += st) { if (a === "h") { C.moveTo(-160, x + 400); C.lineTo(160, x + 400); } else if (a === "v") { C.moveTo(x + 3, y0 - 10); C.lineTo(x + 3, y1 + 10); } else { C.moveTo(x - 300, y0 - 10); C.lineTo(x - 300 + (y1 - y0 + 20), y1 + 10); } } C.stroke(); C.restore(); }
  switch (id) {
    case "stripe": bars(22, 10, "h"); break; case "pin": bars(9, 1.6, "v"); break; case "vert": bars(24, 12, "v"); break; case "diag": bars(34, 13, "d"); break;
    case "dots": grid(15, function (a, b) { fill("E" + a + " " + b + " 3 3", c2); }); break; case "bigdots": grid(30, function (a, b) { fill("E" + a + " " + b + " 8.5 8.5", c2); }); break;
    case "plaid": C.globalAlpha *= .55; bars(30, 11, "v"); bars(30, 11, "h"); C.globalAlpha /= .55; bars(30, 1.6, "v", dk(c, .5)); bars(30, 1.6, "h", dk(c, .5)); break;
    case "gingham": C.globalAlpha *= .5; bars(16, 8, "v"); bars(16, 8, "h"); C.globalAlpha /= .5; break;
    case "hearts": grid(24, function (a, b) { fill(heartD(a, b, 6), c2); }); break; case "stars": grid(24, function (a, b) { fill(starD(a, b, 7), c2); }); break;
    case "flowers": grid(28, function (a, b) { flower(a, b, 8, c2, lum(c2) > .8 ? "#ffcf4a" : "#fff"); }); break;
    case "camo": for (i = 0; i < 90; i++) fill(blob(r() * 270 - 135, y0 + r() * (y1 - y0), 16 + r() * 12, 7, i + 3, .5), [c2, dk(c, .3), dk(c, .55)][i % 3]); break;
    case "tiedye": C.save(); for (i = 13; i > 0; i--) { C.fillStyle = al(RB[i % 6], .85); C.beginPath(); C.ellipse(0, (y0 + y1) / 2 - 20, i * 17, i * 17, 0, 0, 6.3); C.fill(); } C.restore(); break;
    case "fade": C.fillStyle = vg(y0 + 10, y1 - 10, c, c2); C.fillRect(-200, y0 - 20, 400, y1 - y0 + 40); break;
    case "leopard": for (i = 0; i < 110; i++) { x = r() * 270 - 135; y = y0 + r() * (y1 - y0); line("M" + (x - 4) + " " + y + "Q" + (x - 3) + " " + (y - 6) + " " + (x + 3) + " " + (y - 4), dk(c, .75), 2.6); line("M" + (x + 4) + " " + (y + 1) + "Q" + (x + 2) + " " + (y + 5) + " " + (x - 2) + " " + (y + 4), dk(c, .75), 2.6); fill("E" + x + " " + y + " 2.6 2.4", dk(c, .28)); } break;
    case "zebra": for (y = y0 - 10, i = 0; y < y1 + 20; y += 15, i++) both(function (s) { var k = (i % 3) * 4; fill("M140 " + (y - 10) + "C90 " + (y + 4) + " 60 " + (y - 8) + " " + (8 + k) + " " + (y + 6) + "C60 " + y + " 90 " + (y + 12) + " 140 " + (y - 2) + "Z", c2 === "#ffffff" && lum(c) > .7 ? "#222" : c2); }); break;
    case "cow": for (i = 0; i < 34; i++) fill(blob(r() * 260 - 130, y0 + r() * (y1 - y0), 11 + r() * 13, 7, i + 9, .55), c2 === "#ffffff" && lum(c) > .7 ? "#2b2b33" : c2); break;
    case "checker": for (y = y0 - 8, i = 0; y < y1 + 16; y += 14, i++) for (x = -140 + (i % 2 ? 14 : 0); x < 140; x += 28) { C.fillStyle = c2; C.fillRect(x, y, 14.2, 14.2); } break;
    case "argyle": grid(38, function (a, b) { fill("M" + a + " " + (b - 22) + "L" + (a + 15) + " " + b + "L" + a + " " + (b + 22) + "L" + (a - 15) + " " + b + "Z", al(c2, .75)); }); bars(27, 1.2, "d", dk(c, .35)); break;
    case "zigzag": for (y = y0 - 10; y < y1 + 20; y += 22) { var z = "M-140 " + y; for (x = -130, i = 1; x < 145; x += 10, i++) z += "L" + x + " " + (y + (i % 2 ? 8 : 0)); line(z, c2, 5); } break;
    case "rainbow": for (y = y0, i = 0; y < y1 + 20; y += 13, i++) { C.fillStyle = RB[i % 6]; C.fillRect(-160, y, 320, 13.4); } break;
    case "sparkle": for (i = 0; i < 260; i++) { x = r() * 270 - 135; y = y0 + r() * (y1 - y0); fill("E" + x + " " + y + " 1.7 1.7", al(i % 3 ? "#ffffff" : c2, .35 + r() * .6)); } for (i = 0; i < 26; i++) fill(starD(r() * 260 - 130, y0 + r() * (y1 - y0), 5, 4, .22), "#fff"); break;
    case "cherry": grid(30, function (a, b) { line("M" + (a - 4) + " " + (b + 4) + "Q" + (a - 2) + " " + (b - 5) + " " + (a + 3) + " " + (b - 8) + "Q" + (a + 4) + " " + (b - 2) + " " + (a + 5) + " " + (b + 4), "#3c8d40", 1.6); fill("E" + (a - 4) + " " + (b + 6) + " 4 4E" + (a + 5) + " " + (b + 6) + " 4 4", "#e63950"); }); break;
    case "clouds": grid(40, function (a, b) { fill("E" + (a - 8) + " " + (b + 2) + " 7 5.5E" + a + " " + (b - 2) + " 8 7.5E" + (a + 8) + " " + (b + 2) + " 7 5.5", c2); }); break;
    case "bolts": grid(27, function (a, b) { fill(boltD(a, b, 8.5), c2); }); break;
    case "smile": grid(32, function (a, b) { fill("E" + a + " " + b + " 8.5 8.5", "#ffd43b"); fill("E" + (a - 3) + " " + (b - 2) + " 1.2 1.8E" + (a + 3) + " " + (b - 2) + " 1.2 1.8", "#4a3200"); line("M" + (a - 4) + " " + (b + 2) + "Q" + a + " " + (b + 6) + " " + (a + 4) + " " + (b + 2), "#4a3200", 1.3); }); break;
    case "galaxy": C.fillStyle = vg(y0, y1, "#2b1a6b", "#0c1a4d"); C.fillRect(-200, y0 - 20, 400, y1 - y0 + 40); for (i = 0; i < 9; i++) { x = r() * 220 - 110; y = y0 + r() * (y1 - y0); C.fillStyle = rg(x, y, 50, al(i % 2 ? "#ff5fc4" : "#4cc9f0", .6), "rgba(0,0,0,0)"); C.fillRect(x - 50, y - 50, 100, 100); } for (i = 0; i < 150; i++) fill("E" + (r() * 270 - 135) + " " + (y0 + r() * (y1 - y0)) + " 1.1 1.1", "#fff"); break;
    case "half": C.fillStyle = c2; C.fillRect(0, y0 - 20, 200, y1 - y0 + 40); break;
    case "bow": grid(30, function (a, b) { bowT(a, b, 8, c2); }); break;
  }
}
function bowT(x, y, r, c) { sh("M" + x + " " + y + "C" + [x - r * .5, y - r, x - r * 1.3, y - r * .8, x - r * 1.2, y].join(" ") + "C" + [x - r * 1.3, y + r * .8, x - r * .5, y + r, x, y].join(" ") + "C" + [x + r * .5, y - r, x + r * 1.3, y - r * .8, x + r * 1.2, y].join(" ") + "C" + [x + r * 1.3, y + r * .8, x + r * .5, y + r, x, y].join(" ") + "Z", c, { w: Math.max(.8, r * .13) }); fill("E" + x + " " + y + " " + r * .28 + " " + r * .3, dk(c, .3)); }
