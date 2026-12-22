/* The pictures: window.OIDraw[id](g, s) draws one illusion with the origin in the middle.
   s = {k: knobs, p: "Prove it" 0..1, t: seconds, W, H, hw, hh (picture size in units), px (CSS px per unit), h: dragged handles, q: quiz difference or null, thumb, cache}.
   Everything is painted on a canvas on purpose: the site's dark theme rewrites CSS colours, but it can never touch these. */
(function () {
  'use strict';
  var L = window.MESIllusion, PI = Math.PI, T = PI * 2, D = window.OIDraw = {}, H = window.OIHandles = {};
  var RED = '#e0142d', BLUE = '#1257d6';

  function bg(g, s, c) { g.fillStyle = typeof c === 'string' ? c : L.rgb(c); g.fillRect(-s.hw - 1, -s.hh - 1, s.W + 2, s.H + 2); }
  function rect(g, x, y, w, h, c) { g.fillStyle = typeof c === 'string' ? c : L.rgb(c); g.fillRect(x, y, w, h); }
  function disc(g, x, y, r, c) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, T); g.fillStyle = typeof c === 'string' ? c : L.rgb(c); g.fill(); }
  function ring(g, x, y, r, c, w) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, T); g.strokeStyle = c; g.lineWidth = w || 2; g.stroke(); }
  function line(g, x1, y1, x2, y2, c, w, dash) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.strokeStyle = typeof c === 'string' ? c : L.rgb(c); g.lineWidth = w || 2; if (dash) g.setLineDash(dash); g.stroke(); if (dash) g.setLineDash([]); }
  function poly(g, pts, c, stroke, w) { g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); if (c) { g.fillStyle = typeof c === 'string' ? c : L.rgb(c); g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 2; g.lineJoin = 'round'; g.stroke(); } }
  function al(g, a, f) { if (a <= 0.001) return; var o = g.globalAlpha; g.globalAlpha = o * Math.min(1, a); f(); g.globalAlpha = o; }
  function text(g, t, x, y, size, c, al_, w) { g.font = (w || 700) + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; g.textAlign = al_ || 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y); }
  function tag(g, t, x, y, o) { // a readable label on its own plate
    o = o || {}; var z = o.size || 17; g.font = '700 ' + z + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'; var w = g.measureText(t).width + z; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = o.bg || 'rgba(17,22,30,.92)'; g.beginPath(); if (g.roundRect) g.roundRect(x - w / 2, y - z * 0.85, w, z * 1.7, z * 0.4); else g.rect(x - w / 2, y - z * 0.85, w, z * 1.7); g.fill(); g.fillStyle = o.c || '#fff'; g.fillText(t, x, y + 1);
  }
  D._ = { bg: bg, rect: rect, disc: disc, ring: ring, line: line, poly: poly, al: al, text: text, tag: tag };
  function cv(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function memo(s, name, key, make) { var c = s.cache[name]; if (!c || c.key !== key) c = s.cache[name] = { key: key, v: make() }; return c.v; }
  function dots(g, pts, col) { pts.forEach(function (p) { disc(g, p[0], p[1], 5, col); }); }

  /* =====================================================  MOTION  ===================================================== */
  function shapePath(m, shape, t, word) { // the hidden thing, drawn white into a mask, middle = 0,0, about 460 x 360 units
    m.fillStyle = m.strokeStyle = '#fff'; m.lineCap = m.lineJoin = 'round';
    if (shape === 'word') {
      var z = 220; m.font = '900 ' + z + 'px system-ui, Arial, sans-serif'; var w = m.measureText(word).width; z = Math.min(230, z * 560 / Math.max(1, w)); m.font = '900 ' + z + 'px system-ui, Arial, sans-serif'; m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillText(word, 0, 6); return;
    }
    if (shape === 'heart') { var b = 1 + 0.06 * Math.sin(t * 5); m.save(); m.scale(b, b); m.beginPath(); m.moveTo(0, 165); m.bezierCurveTo(-260, -10, -190, -190, -80, -170); m.bezierCurveTo(-35, -162, -8, -130, 0, -100); m.bezierCurveTo(8, -130, 35, -162, 80, -170); m.bezierCurveTo(190, -190, 260, -10, 0, 165); m.fill(); m.restore(); return; }
    if (shape === 'fish') {
      var w1 = Math.sin(t * 4) * 34; m.save(); m.translate(0, Math.sin(t * 1.3) * 12); m.beginPath(); m.ellipse(-30, 0, 170, 92, 0, 0, T); m.fill();
      m.beginPath(); m.moveTo(110, 0); m.quadraticCurveTo(170, w1 * 0.4, 240, -95 + w1); m.quadraticCurveTo(205, w1, 240, 95 + w1); m.quadraticCurveTo(170, w1 * 0.4, 110, 0); m.fill();
      m.beginPath(); m.moveTo(-60, -80); m.quadraticCurveTo(-10, -170, 70, -140 + w1 * 0.3); m.lineTo(50, -70); m.fill(); m.beginPath(); m.moveTo(-30, 78); m.lineTo(20, 140 - w1 * 0.3); m.lineTo(50, 66); m.fill();
      m.globalCompositeOperation = 'destination-out'; m.beginPath(); m.arc(-130, -22, 15, 0, T); m.fill(); m.globalCompositeOperation = 'source-over'; m.restore(); return;
    }
    if (shape === 'cat') {
      var tl = Math.sin(t * 2) * 40; m.beginPath(); m.ellipse(10, 90, 105, 118, 0, 0, T); m.fill(); m.beginPath(); m.ellipse(-20, -70, 84, 72, 0, 0, T); m.fill();
      m.beginPath(); m.moveTo(-96, -92); m.lineTo(-88, -186); m.lineTo(-28, -134); m.fill(); m.beginPath(); m.moveTo(56, -92); m.lineTo(48, -186); m.lineTo(-12, -134); m.fill();
      m.lineWidth = 34; m.beginPath(); m.moveTo(90, 170); m.quadraticCurveTo(220, 190, 200, 70 + tl * 0.4); m.quadraticCurveTo(190, 10, 225 + tl * 0.5, -30); m.stroke(); return;
    }
    // a gull seen from below: both wings beat
    var f = Math.sin(t * 4.2), y = -f * 12; m.save(); m.translate(0, y + 16);
    [-1, 1].forEach(function (d) { m.beginPath(); m.moveTo(0, -46); m.quadraticCurveTo(d * 70, -96 - f * 60, d * 138, -84 - f * 66); m.quadraticCurveTo(d * 215, -66 - f * 86, d * 286, 34 - f * 150); m.quadraticCurveTo(d * 200, 14 - f * 74, d * 132, 6 - f * 36); m.quadraticCurveTo(d * 60, 0, 0, 34); m.closePath(); m.fill(); });
    m.beginPath(); m.ellipse(0, 4, 36, 96, 0, 0, T); m.fill(); m.beginPath(); m.arc(0, -98, 29, 0, T); m.fill(); m.beginPath(); m.moveTo(-15, -120); m.lineTo(0, -160); m.lineTo(15, -120); m.fill(); m.beginPath(); m.moveTo(-16, 76); m.lineTo(-62, 158); m.lineTo(0, 138); m.lineTo(62, 158); m.lineTo(16, 76); m.fill(); m.restore();
  }
  var CONF = [['#e2333f', '#2f6fe0', '#f2c230', '#2fae66', '#f4f4f0', '#7a4fd0'], ['#ffffff', '#ffffff'], ['#e2333f', '#f2a230', '#ffd23f', '#f4f4f0', '#ff7a59', '#b3202c']];
  D.vanish = function (g, s) {
    var k = s.k, tex = k.tex, stat = tex === 'dots', cols = CONF[stat ? 1 : 0], W = s.W, Hh = s.H, size = +k.size, per = stat ? size * size * 0.42 : size * size * 0.30, n = Math.min(16000, Math.round(W * Hh / per)), v = +k.speed, q = 3, mw = Math.ceil(W / q), mh = Math.ceil(Hh / q);
    if (s.thumb) n = Math.min(n, 5000);
    var A = memo(s, 'cA', [n, W, Hh].join(), function () { return L.confetti(n, W, Hh, 7, cols.length); }), B = memo(s, 'cB', [n, W, Hh].join(), function () { return L.confetti(n, W, Hh, 99, cols.length); });
    var mc = memo(s, 'mask', mw + 'x' + mh, function () { var c = cv(mw, mh); return { c: c, x: c.getContext('2d', { willReadFrequently: true }) }; }), m = mc.x, fit = Math.min(1.35, W / 640, Hh / 440);
    m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, mw, mh); m.setTransform(fit / q, 0, 0, fit / q, mw / 2, mh / 2); shapePath(m, k.shape, s.t, k.word || 'HELLO');
    var im = m.getImageData(0, 0, mw, mh).data;
    bg(g, s, '#08090c'); var len = size * (stat ? 0.5 : 0.52), hw = s.hw, hh = s.hh, tint = L.seg(s.p, 0, 1);
    g.lineCap = 'butt'; g.lineWidth = stat ? size * 0.5 : size * 0.26;
    [[A, 1], [B, -1]].forEach(function (pair) {
      var P = pair[0], dir = pair[1], ox = dir * v * s.t, oy = dir * v * 0.18 * s.t, fig = dir < 0;
      for (var c = 0; c < cols.length; c++) {
        g.beginPath();
        for (var i = 0; i < n; i++) {
          if (P.c[i] !== c) continue;
          var x = L.mod(P.x[i] + ox, W), y = L.mod(P.y[i] + oy, Hh), a = im[((y / q | 0) * mw + (x / q | 0)) * 4 + 3];
          if ((a > 127) !== fig) continue;
          var dx = stat ? len / 2 : Math.cos(P.a[i]) * len, dy = stat ? 0 : Math.sin(P.a[i]) * len;
          g.moveTo(x - hw - dx, y - hh - dy); g.lineTo(x - hw + dx, y - hh + dy);
        }
        g.strokeStyle = fig && tint > 0 ? L.rgb(L.mix(hex(cols[c]), [255, 222, 60], tint)) : !fig && tint > 0 ? L.rgb(L.mix(hex(cols[c]), [44, 52, 74], tint * 0.8)) : cols[c]; g.stroke();
      }
    });
  };
  function hex(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

  D.waterfall = function (g, s) {
    var ad = +s.k.secs, R = Math.hypot(s.hw, s.hh) * 0.72, dir = s.k.dir === 'in' ? 1 : -1;
    if (s.t < ad && !s.after || s.thumb) {
      bg(g, s, '#777'); var rev = +s.k.speed, a0 = -s.t * rev * T * dir, arms = 2, turns = 5;
      g.save(); g.beginPath(); g.arc(0, 0, Math.min(R, Math.min(s.hw, s.hh) * 1.02), 0, T); g.clip(); bg(g, s, '#c9c9c9');
      g.strokeStyle = '#2b2b2b'; var rm = Math.min(s.hw, s.hh) * 1.02, w = rm / (turns * arms) / 2;
      for (var a = 0; a < arms; a++) { g.beginPath(); for (var i = 0; i <= 400; i++) { var u = i / 400, r = u * rm * 1.06, th = u * turns * T + a * PI + a0; if (i) g.lineTo(r * Math.cos(th), r * Math.sin(th)); else g.moveTo(0, 0); } g.lineWidth = w; g.stroke(); }
      g.restore(); disc(g, 0, 0, 13, '#fff'); disc(g, 0, 0, 7, RED);
      if (!s.thumb) tag(g, 'Stare at the red dot: ' + Math.max(0, Math.ceil(ad - s.t)), 0, s.hh - 26);
    } else {
      var im = memo(s, 'cloud', Math.round(s.W) + 'x' + Math.round(s.H), function () { var w = 240, h = Math.round(240 * s.H / s.W), a = new Float32Array(w * h), r = L.rng(5), c = cv(w, h), x = c.getContext('2d'), d = x.createImageData(w, h); for (var i = 0; i < a.length; i++) a[i] = r(); L.boxBlur(a, w, h, 2, 2); var lo = 1, hi = 0; a.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }); for (i = 0; i < a.length; i++) { var v = (a[i] - lo) / (hi - lo); d.data[i * 4] = 70 + 150 * v; d.data[i * 4 + 1] = 90 + 130 * v; d.data[i * 4 + 2] = 110 + 120 * v; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); return c; });
      g.drawImage(im, -s.hw, -s.hh, s.W, s.H); disc(g, 0, 0, 13, '#fff'); disc(g, 0, 0, 7, RED);
      al(g, L.seg(s.p, 0, 1), function () { for (var i = -4; i <= 4; i++) { line(g, i * 70, -s.hh, i * 70, s.hh, 'rgba(255,255,255,.85)', 1.5); line(g, -s.hw, i * 60, s.hw, i * 60, 'rgba(255,255,255,.85)', 1.5); } });
      tag(g, s.p > 0.5 ? 'One still photo: it never leaves the grid' : 'This is a still picture. Is it growing or shrinking?', 0, s.hh - 26, { size: 16 });
    }
  };

  D.snakes = function (g, s) {
    bg(g, s, '#c9ccd1'); var turn = s.q != null ? (s.q ? s.t * 0.10 : 0) : 0, seq = [[12, 12, 16], [35, 74, 190], [250, 250, 250], [214, 208, 44]], alt = [seq[0], seq[3], seq[2], seq[1]], w = [1, 0.75, 1, 0.75], tot = 3.5, m = L.seg(s.p, 0.1, 0.9), rev = s.k.dir === 'left';
    var R = 104, nx = Math.max(3, Math.floor(s.W / 212)), ny = Math.max(2, Math.floor(s.H / 212));
    for (var iy = 0; iy < ny; iy++) for (var ix = 0; ix < nx; ix++) {
      var cx = (ix - (nx - 1) / 2) * 212, cy = (iy - (ny - 1) / 2) * 212, d = ((ix + iy) % 2 ? 1 : -1) * (rev ? -1 : 1), N = 20, r1 = R;
      for (var j = 0; j < 7; j++) { var r0 = r1 * 0.78; for (var i = 0; i < N; i++) { var a = T * i / N + (j % 2) * T / N / 2 * 0.9 + turn * d, off = 0; for (var q = 0; q < 4; q++) { var c = i % 2 ? L.mix(seq[q], alt[q], m) : seq[q], da = T / N * w[q] / tot; g.beginPath(); g.arc(cx, cy, r1, d * (a + off), d * (a + off + da + 0.004), d < 0); g.arc(cx, cy, r0, d * (a + off + da + 0.004), d * (a + off), d > 0); g.closePath(); g.fillStyle = L.rgb(c); g.fill(); off += da; } } r1 = r0; }
      disc(g, cx, cy, r1, '#111');
    }
  };

  D.feet = function (g, s) {
    var P = 40, sp = +s.k.speed, span = 360, u = L.pingpong(s.t, 2 * span / sp), x = -span / 2 - 80 + u * span, f = 1 - L.seg(s.p, 0, 1), a = L.mix([128, 128, 128], [18, 18, 18], f * s.k.con), b = L.mix([128, 128, 128], [248, 248, 248], f * s.k.con);
    bg(g, s, b); g.fillStyle = L.rgb(a); for (var i = Math.floor(-s.hw / P) * P; i < s.hw; i += P) g.fillRect(i, -s.hh, P / 2, s.H);
    rect(g, x, -85, 160, 46, [255, 238, 40]); rect(g, x, 39, 160, 46, [12, 18, 122]);
    if (s.p > 0.6) al(g, L.seg(s.p, 0.6, 1), function () { line(g, x, -130, x, 130, RED, 2, [6, 5]); line(g, x + 160, -130, x + 160, 130, RED, 2, [6, 5]); tag(g, 'Always side by side', x + 80, 160); });
  };

  D.barber = function (g, s) {
    var r = +s.k.ratio, w = r >= 1 ? 90 : 90 / r, h = r >= 1 ? 90 * r : 90, open = L.seg(s.p, 0, 0.8), sp = +s.k.speed, P = 60, off = L.mod(s.t * sp, P); w = L.lerp(w, s.W, open); h = L.lerp(h, s.H, open);
    bg(g, s, '#23303f'); g.save(); g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip(); bg(g, s, '#f7f3e8');
    var n = Math.ceil((s.W + s.H) / P) + 2; for (var i = -n; i <= n; i++) { var x = i * P + off; poly(g, [[x + s.hh, -s.hh], [x + s.hh + P / 2, -s.hh], [x - s.hh + P / 2, s.hh], [x - s.hh, s.hh]], i % 2 ? '#c8202f' : '#1d4fa8'); }
    if (open > 0.3) al(g, L.seg(s.p, 0.4, 0.8), function () { for (var i = -n; i <= n; i++) for (var j = -2; j <= 2; j++) { var x = i * P + off - j * 90 + P / 4; disc(g, x, j * 90, 8, '#fff'); ring(g, x, j * 90, 8, '#111', 2.5); } });
    g.restore(); g.strokeStyle = '#0c1118'; g.lineWidth = 5; g.strokeRect(-w / 2, -h / 2, w, h);
    if (s.p > 0.85) tag(g, 'The stripes only ever slide to the right \u2192', 0, s.hh - 30);
  };

  D.lilac = function (g, s) {
    var n = 12, step = +s.k.step, gone = Math.floor(s.t / step) % n, R = 160, col = { lilac: [226, 126, 222], blue: [120, 150, 250], yellow: [236, 220, 90] }[s.k.col], G = 184; bg(g, s, L.grey(G));
    for (var i = 0; i < n; i++) { if (i === gone && !(s.thumb)) continue; var a = T * i / n - PI / 2, x = R * Math.cos(a), y = R * Math.sin(a), gr = g.createRadialGradient(x, y, 0, x, y, 34); gr.addColorStop(0, L.rgb(col)); gr.addColorStop(0.45, L.rgb(col, 0.75)); gr.addColorStop(1, L.rgb(col, 0)); g.fillStyle = gr; g.fillRect(x - 34, y - 34, 68, 68); }
    line(g, -10, 0, 10, 0, '#111', 3); line(g, 0, -10, 0, 10, '#111', 3);
    if (s.p > 0.02) al(g, L.seg(s.p, 0, 0.5), function () { var b = T * gone / n - PI / 2; ring(g, R * Math.cos(b), R * Math.sin(b), 38, '#111', 2.5); tag(g, 'Empty: plain grey (' + G + ', ' + G + ', ' + G + ')', 0, s.hh - 28); });
  };

  D.tusi = function (g, s) {
    var n = Math.round(s.k.n), R = 205, sh = L.seg(s.p, 0, 0.7), t = s.t * s.k.speed; bg(g, s, '#10161f'); disc(g, 0, 0, R + 14, '#1d2836');
    al(g, sh, function () { for (var i = 0; i < n; i++) { var a = PI * i / n; line(g, -R * Math.cos(a), -R * Math.sin(a), R * Math.cos(a), R * Math.sin(a), 'rgba(255,255,255,.65)', 2); } });
    if (s.k.circ) { var c = L.tusiCircle(t, R); ring(g, c.x, c.y, c.r, 'rgba(255,210,63,.6)', 2.5); }
    for (var i = 0; i < n; i++) { var d = L.tusi(i, n, t, R); disc(g, d.x, d.y, 13, i === 0 && sh > 0.5 ? '#ff4d5e' : 'hsl(' + (360 * i / n) + ',85%,66%)'); }
  };

  D.mib = function (g, s) {
    bg(g, s, '#05060a'); var gap = 50, a = s.t * s.k.speed, n = 9, R = Math.min(s.hw, s.hh) * 0.98; g.save(); g.rotate(a); g.strokeStyle = '#2f5bff'; g.lineWidth = 3.5; g.beginPath();
    for (var i = -n; i <= n; i++) for (var j = -n; j <= n; j++) { var x = i * gap, y = j * gap; if (x * x + y * y > R * R) continue; g.moveTo(x - 10, y); g.lineTo(x + 10, y); g.moveTo(x, y - 10); g.lineTo(x, y + 10); } g.stroke(); g.restore();
    disc(g, 0, 0, 15, '#05060a'); disc(g, 0, 0, 6, '#38e07b'); var pts = [[0, -115], [-100, 78], [100, 78]]; pts.forEach(function (p) { disc(g, p[0], p[1], 15, '#05060a'); disc(g, p[0], p[1], +s.k.dot, '#ffe14a'); });
    al(g, L.seg(s.p, 0, 0.6), function () { pts.forEach(function (p) { ring(g, p[0], p[1], 24, '#fff', 3); }); tag(g, 'All three dots are drawn all the time', 0, s.hh - 26); });
  };

  D.breathing = function (g, s) {
    bg(g, s, '#e9e4d8'); var z = 262, q = 176, open = 1 - 0.75 * L.seg(s.p, 0, 1); g.save(); g.rotate(s.t * s.k.speed); rect(g, -z / 2, -z / 2, z, z, [24, 92, 178]); g.restore();
    al(g, open, function () { [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) { rect(g, c[0] > 0 ? 24 : -24 - q, c[1] > 0 ? 24 : -24 - q, q, q, [232, 146, 38]); }); });
    if (s.p > 0.5) al(g, L.seg(s.p, 0.5, 1), function () { ring(g, 0, 0, z / Math.SQRT2, RED, 2.5); tag(g, 'Same size at every moment: the corners stay on one circle', 0, s.hh - 24, { size: 15 }); });
  };

  D.pinna = function (g, s) {
    bg(g, s, L.grey(150)); var z = s.t > 0 || s.play ? 1 + 0.2 * Math.sin(s.t * 1.6) : 1; g.save(); g.scale(z, z);
    [[95, 22, 1], [140, 30, -1], [186, 38, 1]].forEach(function (r) { for (var i = 0; i < r[1]; i++) { var a = T * i / r[1]; g.save(); g.rotate(a); g.translate(r[0], 0); g.rotate(r[2] * s.k.tilt * PI / 180 * (1 - L.seg(s.p, 0.45, 1))); var h = 10; g.lineWidth = 3.2; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(-h, h); g.lineTo(-h, -h); g.lineTo(h, -h); g.stroke(); g.strokeStyle = '#0a0a0a'; g.beginPath(); g.moveTo(h, -h); g.lineTo(h, h); g.lineTo(-h, h); g.stroke(); g.restore(); } al(g, L.seg(s.p, 0, 0.4), function () { ring(g, 0, 0, r[0], RED, 2); }); });
    disc(g, 0, 0, 6, '#111'); g.restore();
  };

  /* =====================================================  BRIGHTNESS & COLOUR  ===================================================== */
  function checkerGeo() { return { tw: 46, th: 27, n: 7, x: function (i, j) { return (i - j) * 46; }, y: function (i, j) { return (i + j - 6) * 27 + 14; } }; }
  D.checkerAB = function () { var G = checkerGeo(); return { a: [G.x(0, 3), G.y(0, 3)], b: [G.x(3, 3), G.y(3, 3)] }; };
  D.checker = function (g, s) {
    var C = L.checker(s.q || 0), G = checkerGeo(), i, j; bg(g, s, '#dfe5ec'); var gr = g.createLinearGradient(0, -s.hh, 0, s.hh); gr.addColorStop(0, '#cfd8e3'); gr.addColorStop(1, '#eef1f5'); g.fillStyle = gr; g.fillRect(-s.hw, -s.hh, s.W, s.H);
    function tile(i, j) { var x = G.x(i, j), y = G.y(i, j); return [[x, y - G.th], [x + G.tw, y], [x, y + G.th], [x - G.tw, y]]; }
    function board(shaded) { for (i = 0; i < G.n; i++) for (j = 0; j < G.n; j++) { var li = L.boardLight(i, j); poly(g, tile(i, j), L.grey(shaded ? (li ? C.lightShade - (s.q || 0) : C.darkShade) : (li ? C.lightLit : C.darkLit)), null); } }
    var e0 = [G.x(0, 6) - G.tw, G.y(0, 6)], e1 = [G.x(6, 6), G.y(6, 6) + G.th], e2 = [G.x(6, 0) + G.tw, G.y(6, 0)];
    poly(g, [e0, e1, [e1[0], e1[1] + 24], [e0[0], e0[1] + 24]], '#5b6470'); poly(g, [e1, e2, [e2[0], e2[1] + 24], [e1[0], e1[1] + 24]], '#454d57'); board(false);
    // the shadow falls along the diagonal; a few steps make its edge soft, the middle is one flat shade
    var topL = [G.x(0, 6) - G.tw, G.y(0, 6)], steps = 6;
    g.save(); g.beginPath(); [[G.x(0, 0), G.y(0, 0) - G.th], e2, e1, e0].forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.clip();
    var sx = 150, sy = -80, dx = -300, dy = 176, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
    for (var q = 0; q <= steps; q++) {
      var w = 84 - q * 3, f = L.lerp(1, L.CHECKER.shade, (q + 1) / (steps + 1)); g.save(); g.beginPath(); g.moveTo(sx + nx * w, sy + ny * w); g.lineTo(sx + dx * 1.35 + nx * w, sy + dy * 1.35 + ny * w); g.lineTo(sx + dx * 1.35 - nx * w, sy + dy * 1.35 - ny * w); g.lineTo(sx - nx * w, sy - ny * w); g.closePath(); g.clip();
      if (q === steps) board(true); else for (i = 0; i < G.n; i++) for (j = 0; j < G.n; j++) poly(g, tile(i, j), L.grey((L.boardLight(i, j) ? C.lightLit : C.darkLit) * f)); g.restore();
    }
    g.restore();
    poly(g, tile(3, 3), L.grey(C.b)); poly(g, tile(0, 3), L.grey(C.a));
    // the green cylinder that throws it
    var X = 158, Y = -52, cw = 66, ch = 150, cg = g.createLinearGradient(X - cw, 0, X + cw, 0); cg.addColorStop(0, '#2c6b3f'); cg.addColorStop(0.55, '#4fa565'); cg.addColorStop(0.85, '#9bd8a6'); cg.addColorStop(1, '#6cbc7d');
    g.fillStyle = cg; g.beginPath(); g.moveTo(X - cw, Y - ch); g.lineTo(X - cw, Y); g.ellipse(X, Y, cw, 30, 0, PI, 0, true); g.lineTo(X + cw, Y - ch); g.closePath(); g.fill(); g.beginPath(); g.ellipse(X, Y - ch, cw, 30, 0, 0, T); g.fillStyle = '#a9dfb3'; g.fill();
    var P = D.checkerAB(), fade = L.seg(s.p, 0.62, 1), grow = L.seg(s.p, 0.05, 0.6);
    if (fade) { g.save(); g.globalAlpha = fade * 0.93; bg(g, s, '#ffffff'); g.restore(); poly(g, tile(3, 3), L.grey(C.b)); poly(g, tile(0, 3), L.grey(C.a)); }
    if (grow > 0) { g.save(); g.strokeStyle = L.rgb(L.grey(C.a)); g.lineWidth = 30; g.beginPath(); g.moveTo(P.a[0], P.a[1]); g.lineTo(L.lerp(P.a[0], P.b[0], grow), L.lerp(P.a[1], P.b[1], grow)); g.stroke(); g.restore(); }
    text(g, 'A', P.a[0] - (s.p > 0.03 ? 24 : 0), P.a[1], 24, '#101010'); text(g, 'B', P.b[0] + (s.p > 0.03 ? 24 : 0), P.b[1], 24, '#101010');
  };

  D.contrast = function (g, s) {
    var c = +s.k.con, a = L.mix([128, 128, 128], [16, 16, 18], c), b = L.mix([128, 128, 128], [250, 250, 250], c), col = s.k.hue === 'grey' ? null : 1, z = 58; if (col) { a = L.mix([128, 128, 128], [250, 214, 30], c); b = L.mix([128, 128, 128], [40, 70, 210], c); }
    var gr = g.createLinearGradient(-s.hw, 0, s.hw, 0); if (s.k.grad && s.q == null) { gr.addColorStop(0, L.rgb(a)); gr.addColorStop(1, L.rgb(b)); g.fillStyle = gr; g.fillRect(-s.hw, -s.hh, s.W, s.H); } else { rect(g, -s.hw, -s.hh, s.hw, s.H, a); rect(g, 0, -s.hh, s.hw, s.H, b); }
    var gv = L.CONTRAST, M = L.grey(gv), hy = s.q != null ? 0 : -70; rect(g, -210 - z / 2, hy - z / 2, z, z, M); rect(g, 210 - z / 2, hy - z / 2, z, z, L.grey(gv + (s.q || 0)));
    var w = L.seg(s.p, 0, 0.8); if (w) rect(g, -210, hy - z / 2, 420 * w, z, M);
    if (s.q == null) { var h = s.h.patch || [0, 90]; rect(g, h[0] - z / 2, h[1] - z / 2, z, z, M); if (!s.thumb && !s.clean) { text(g, '\u2194 drag me', h[0], h[1] + 48, 16, c > 0.4 && h[0] < 0 && !col ? '#fff' : '#111'); } }
  };
  H.contrast = function (s) { return s.q == null ? { patch: s.h.patch || [0, 90] } : {}; };

  D.white = function (g, s) {
    var n = 9, h = 30, y0 = -n * h / 2 * 1, f = 1 - L.seg(s.p, 0, 0.9), i, W = 560, full = -s.hw; bg(g, s, L.mix([255, 255, 255], [255, 255, 255], 1)); y0 = -s.hh; var rows = Math.ceil(s.H / h) + 1; y0 = -Math.floor(rows / 2) * h - h / 2;
    var wh = L.mix([196, 214, 232], [255, 255, 255], f), bl = L.mix([196, 214, 232], [0, 0, 0], f); for (i = 0; i < rows; i++) rect(g, full, y0 + i * h, s.W, h + 0.5, i % 2 ? wh : bl);
    var c = Math.round((rows - n) / 2); for (i = c; i < c + n; i++) { if (i % 2) rect(g, 60, y0 + i * h, 150, h, L.grey(L.WHITE + (s.q || 0))); else rect(g, -210, y0 + i * h, 150, h, L.grey(L.WHITE)); }
    if (s.p > 0.6) al(g, L.seg(s.p, 0.6, 1), function () { var j = c + 4 + ((c + 4) % 2 ? 1 : 0); rect(g, -140, y0 + j * h + 4, 290, h - 8, L.grey(L.WHITE)); });
  };
  D.whiteAt = function (s) { var h = 30, rows = Math.ceil(s.H / h) + 1, y0 = -Math.floor(rows / 2) * h - h / 2, c = Math.round((rows - 9) / 2), e = c % 2 ? c + 1 : c, o = c % 2 ? c : c + 1; return [[-180, y0 + (e + 2) * h + 15], [90, y0 + (o + 2) * h + 15]]; };

  D.cornsweet = function (g, s) {
    bg(g, s, '#5c6470'); var w = +s.k.width, a = +s.k.amp, X = 250, Y = 130; rect(g, -X, -Y, 2 * X, 2 * Y, L.grey(L.SPREAD.flat)); [[-w, 0], [0, w]].forEach(function (q) { var gr = g.createLinearGradient(q[0], 0, q[1], 0); for (var i = 0; i <= 40; i++) { var u = i / 40, x = L.lerp(q[0], q[1], u); if (x === 0) x = q[0] < 0 ? -1e-6 : 1e-6; gr.addColorStop(u, L.rgb(L.grey(L.cornsweet(x, a, w)))); } g.fillStyle = gr; g.fillRect(q[0], -Y, w, 2 * Y); });
    var c = L.seg(s.p, 0, 0.8); if (c) rect(g, -w * 1.02 * c - 2, -Y - 14, w * 2.04 * c + 4, 2 * Y + 28, '#e9b949'); if (s.p > 0.7) tag(g, 'Edge covered: both sides ' + L.SPREAD.flat, 0, Y + 42);
  };

  D.munker = function (g, s) {
    var f = 1 - L.seg(s.p, 0, 1), base = { sand: [246, 214, 160], grey: [180, 180, 180], aqua: [150, 220, 210] }[s.k.base], h = +s.k.stripe, C = [[224, 32, 52], [22, 160, 66], [32, 84, 222]], xs = [-196, 0, 196], R = 86, i; bg(g, s, '#fff');
    var n = Math.ceil(s.H / h / 3) * 3 + 3, y0 = -Math.floor(n / 2) * h; function stripes(only) { for (i = 0; i < n; i++) { if (only != null && i % 3 !== only) continue; g.fillStyle = L.rgb(C[i % 3]); g.fillRect(-s.hw, y0 + i * h, s.W, h + 0.3); } }
    al(g, f, function () { stripes(); });
    xs.forEach(function (x, j) { disc(g, x, 0, R, s.q && j === 1 ? [226, 180, 196] : base); al(g, f, function () { g.save(); g.beginPath(); g.arc(x, 0, R, 0, T); g.clip(); stripes(j); g.restore(); }); });
  };
  D.munkerAt = function (s) { var h = +s.k.stripe, n = Math.ceil(s.H / h / 3) * 3 + 3, y0 = -Math.floor(n / 2) * h, o = []; [-196, 0, 196].forEach(function (x, j) { for (var i = 0; i < n; i++) { var y = y0 + (i + 0.5) * h; if (i % 3 !== j && Math.abs(y) < 40) { o.push([x, y]); break; } } }); return o; };

  D.redless = function (g, s) {
    var A = L.APPLE, a = L.lerp(+s.k.film, 0, 0), v = function (c) { return L.rgb(L.veil(c, a)); }; bg(g, s, v(A.wall)); rect(g, -s.hw, 60, s.W, s.hh, v(A.cloth)); for (var i = -9; i < 10; i++) poly(g, [[i * 80, s.hh], [i * 80 + 34, s.hh], [i * 46 + 20, 60], [i * 46, 60]], v(A.cloth2));
    function berry(x, y, z, r) { g.save(); g.translate(x, y); g.rotate(r); g.scale(z, z); var gr = g.createRadialGradient(-16, -22, 4, 0, 0, 70); gr.addColorStop(0, v(A.redHi)); gr.addColorStop(0.35, v(A.red)); gr.addColorStop(1, v(A.redLo)); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 66); g.bezierCurveTo(-34, 50, -62, 0, -48, -30); g.bezierCurveTo(-36, -54, -10, -48, 0, -40); g.bezierCurveTo(10, -48, 36, -54, 48, -30); g.bezierCurveTo(62, 0, 34, 50, 0, 66); g.fill();
      g.fillStyle = v([250, 214, 150]); for (var q = 0; q < 13; q++) { var sx = [-26, 0, 26, -34, -12, 12, 34, -22, 0, 22, -10, 10, 0][q], sy = [-24, -20, -24, -4, 0, 0, -4, 18, 22, 18, 38, 38, 52][q]; g.beginPath(); g.ellipse(sx, sy, 2.2, 4, 0, 0, T); g.fill(); }
      for (q = 0; q < 6; q++) { g.save(); g.translate(0, -40); g.rotate(q * T / 6 + 0.3); g.fillStyle = v(q % 2 ? A.leaf : A.leafHi); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(14, 12, 0, 34); g.quadraticCurveTo(-14, 12, 0, 0); g.fill(); g.restore(); } g.restore(); }
    berry(-90, 10, 1.05, -0.3); berry(20, -30, 1.15, 0.1); berry(125, 14, 1, 0.35); berry(-28, 42, 1.12, -0.08); berry(80, 50, 1.02, 0.2);
    g.fillStyle = v(A.bowl); g.beginPath(); g.moveTo(-190, 70); g.quadraticCurveTo(-150, 200, -50, 200); g.lineTo(50, 200); g.quadraticCurveTo(150, 200, 190, 70); g.quadraticCurveTo(0, 120, -190, 70); g.fill(); g.fillStyle = v(A.bowlLo); g.beginPath(); g.moveTo(60, 200); g.quadraticCurveTo(150, 196, 190, 70); g.quadraticCurveTo(120, 170, 60, 200); g.fill();
    var c = L.seg(s.p, 0, 1); if (c) { [A.redHi, A.red, A.redLo].forEach(function (col, i) { var z = 92 * c, x = -170 + i * 170, y = -s.hh + 78; rect(g, x - z / 2 - 6, y - z / 2 - 6, z + 12, z + 12, '#ffffff'); rect(g, x - z / 2, y - z / 2, z, z, L.veil(col, a)); if (c > 0.9) tag(g, 'R ' + L.veil(col, a)[0] + '  G ' + L.veil(col, a)[1] + '  B ' + L.veil(col, a)[2], x, y + z / 2 + 22, { size: 13 }); }); }
  };

  D.hermann = function (g, s) {
    var gap = +s.k.gap, z = 74, P = z + gap, wv = (L.seg(s.p, 0, 1) || 0) * gap * 0.42, inv = s.k.inv; bg(g, s, inv ? '#000' : '#fff'); g.fillStyle = inv ? '#fff' : '#000'; var nx = Math.ceil(s.hw / P) + 1, ny = Math.ceil(s.hh / P) + 1;
    for (var i = -nx; i <= nx; i++) for (var j = -ny; j <= ny; j++) { var x = i * P - z / 2 + P / 2, y = j * P - z / 2 + P / 2; g.beginPath(); if (!wv) { g.rect(x, y, z, z); g.fill(); continue; } var N = 16, q, f = function (u) { return Math.sin(u / P * T) * wv; }, b = function (px, py) { g.lineTo(px + f(py), py + f(px)); }; for (q = 0; q < N; q++) b(x + z * q / N, y); for (q = 0; q < N; q++) b(x + z, y + z * q / N); for (q = N; q > 0; q--) b(x + z * q / N, y + z); for (q = N; q > 0; q--) b(x, y + z * q / N); g.fill(); }
  };
  D.scint = function (g, s) {
    var P = 64, w = +s.k.bar, c = L.mix([128, 128, 128], [0, 0, 0], L.seg(s.p, 0, 1)), nx = Math.ceil(s.hw / P) + 1, ny = Math.ceil(s.hh / P) + 1, i, j; bg(g, s, '#000'); g.fillStyle = L.rgb(c); for (i = -nx; i <= nx; i++) g.fillRect((i + 0.5) * P - w / 2, -s.hh, w, s.H); for (j = -ny; j <= ny; j++) g.fillRect(-s.hw, (j + 0.5) * P - w / 2, s.W, w);
    var n = 0; for (i = -nx; i <= nx; i++) for (j = -ny; j <= ny; j++) { disc(g, (i + 0.5) * P, (j + 0.5) * P, w * 0.68, '#fff'); if (Math.abs((i + 0.5) * P) < s.hw && Math.abs((j + 0.5) * P) < s.hh) n++; } s.count = n;
  };
  D.mach = function (g, s) {
    var n = Math.round(s.k.n), v = L.machSteps(n), W = 600, w = W / n, Y = 130; bg(g, s, '#2a2f38'); v.forEach(function (c, i) { rect(g, -W / 2 + i * w, -Y, w + 0.5, 2 * Y, L.grey(c)); });
    al(g, L.seg(s.p, 0, 0.5), function () { g.beginPath(); v.forEach(function (c, i) { var y = Y - 12 - (c - 50) / 190 * (2 * Y - 24); g.lineTo(-W / 2 + i * w, y); g.lineTo(-W / 2 + (i + 1) * w, y); }); g.strokeStyle = RED; g.lineWidth = 4; g.stroke(); tag(g, 'Red = the real brightness: flat steps, no glowing edges', 0, Y + 40, { size: 16 }); });
    al(g, L.seg(s.p, 0.6, 1), function () { var m = Math.floor(n / 2); rect(g, -W / 2 - 2, -Y - 2, m * w + 2, 2 * Y + 4, '#2a2f38'); rect(g, -W / 2 + (m + 1) * w, -Y - 2, W / 2, 2 * Y + 4, '#2a2f38'); });
  };
  D.neon = function (g, s) {
    bg(g, s, '#fff'); var P = 74, r = +s.k.size, c = { blue: [40, 170, 255], orange: [255, 140, 30], green: [40, 200, 90] }[s.k.col], n = Math.ceil(Math.max(s.hw, s.hh) / P), f = 1 - L.seg(s.p, 0, 1), i, j; al(g, f, function () { for (i = -n; i <= n; i++) { line(g, i * P, -s.hh, i * P, s.hh, '#000', 6); line(g, -s.hw, i * P, s.hw, i * P, '#000', 6); } });
    [['#fff', 8], [L.rgb(c), 6]].forEach(function (z) { for (i = -n; i <= n; i++) if (Math.abs(i * P) < r) { var q = Math.sqrt(r * r - i * i * P * P); line(g, i * P, -q, i * P, q, z[0], z[1]); line(g, -q, i * P, q, i * P, z[0], z[1]); } });
  };
  D.glare = function (g, s) {
    bg(g, s, '#fff'); var n = Math.round(s.k.n), c = { sun: [240, 120, 10], blue: [30, 90, 210], black: [10, 10, 10] }[s.k.col], fl = L.seg(s.p, 0, 1), r0 = 74, r1 = 205; for (var i = 0; i < n; i++) { g.save(); g.rotate(T * i / n); var gr = g.createLinearGradient(r0, 0, r1, 0); gr.addColorStop(0, L.rgb(L.mix([255, 255, 255], c, fl))); gr.addColorStop(1, L.rgb(c)); var w0 = Math.PI * r0 / n * 0.9, w1 = Math.PI * r1 / n * 0.9; g.fillStyle = gr; g.beginPath(); g.moveTo(r0, -w0); g.lineTo(r1, -w1); g.lineTo(r1, w1); g.lineTo(r0, w0); g.closePath(); g.fill(); g.restore(); }
    if (s.p > 0.8) tag(g, 'Middle and paper: both 255, 255, 255', 0, s.hh - 24, { size: 15 });
  };

  /* =====================================================  SIZE, LENGTH, ANGLE  ===================================================== */
  D.muller = function (g, s) {
    var m = L.muller(s.q != null ? s.q : +s.k.match), a = s.k.ang * PI / 180, f = +s.k.fin, on = 1 - L.seg(s.p, 0, 0.6); bg(g, s, '#f6f2e8'); function one(n, y, out, c) { line(g, -n / 2, y, n / 2, y, c, 6); al(g, on, function () { [-1, 1].forEach(function (e) { [-1, 1].forEach(function (u) { var d = out ? 1 : -1; line(g, e * n / 2, y, e * (n / 2 + d * f * Math.cos(a)), y + u * f * Math.sin(a), c, 6); }); }); }); }
    one(m.a, m.ya, false, '#14365e'); one(m.b, m.yb, true, '#a3281e');
    al(g, L.seg(s.p, 0.4, 1), function () { [-1, 1].forEach(function (e) { line(g, e * m.a / 2, -170, e * m.a / 2, 170, '#14365e', 2, [7, 6]); if (m.b !== m.a) line(g, e * m.b / 2, 40, e * m.b / 2, 170, '#a3281e', 2, [7, 6]); }); tag(g, m.a + ' long', 0, m.ya - 34); tag(g, m.b + ' long', 0, m.yb + 38); });
  };
  D.ebbinghaus = function (g, s) {
    var e = L.ebb(s.q), k = +s.k.str, on = 1 - L.seg(s.p, 0, 0.7), i; bg(g, s, '#eef3f8'); al(g, on, function () { var R = 36 + 22 * k, r = 36 - 22 * k; for (i = 0; i < 6; i++) { var a = T * i / 6 + PI / 6; disc(g, e.xa + (R + 58) * Math.cos(a), (R + 58) * Math.sin(a), R, '#5b7a9d'); } for (i = 0; i < 8; i++) { a = T * i / 8; disc(g, e.xb + (r + 44) * Math.cos(a), (r + 44) * Math.sin(a), r, '#5b7a9d'); } });
    disc(g, e.xa, 0, e.ra, '#ee7d1a'); disc(g, e.xb, 0, e.rb, '#ee7d1a'); al(g, L.seg(s.p, 0.5, 1), function () { line(g, -260, -e.ra, 270, -e.ra, '#222', 2, [7, 6]); line(g, -260, e.ra, 270, e.ra, '#222', 2, [7, 6]); tag(g, e.ra === e.rb ? 'Both ' + 2 * e.ra + ' across' : 'Left ' + 2 * e.ra + ', right ' + 2 * e.rb, 5, 80); });
  };
  D.dynebb = function (g, s) {
    bg(g, s, '#e9eef4'); var u = 0.5 - 0.5 * Math.cos(s.t * s.k.speed), r = 34, R = L.lerp(9, 52, u), d = L.lerp(62, 118, u), x = L.lerp(-130, 130, L.pingpong(s.t * s.k.speed, T * 1.0)) * 0.7, y = x * 0.35, on = 1 - L.seg(s.p, 0, 1) * 0.85; al(g, on, function () { for (var i = 0; i < 8; i++) { var a = T * i / 8; disc(g, x + d * Math.cos(a), y + d * Math.sin(a), Math.min(R, d * 0.36), '#34506e'); } }); disc(g, x, y, r, '#ee7d1a'); disc(g, 0, s.hh - 34, 6, RED);
    al(g, L.seg(s.p, 0, 0.5), function () { g.strokeStyle = '#111'; g.lineWidth = 2; g.strokeRect(x - r, y - r, 2 * r, 2 * r); tag(g, 'The frame is always ' + 2 * r + ' wide', 0, -s.hh + 28); });
  };
  D.ponzo = function (g, s) {
    var p = L.ponzo(s.q), on = 1 - L.seg(s.p, 0, 0.6), i; bg(g, s, '#e8edf0'); al(g, on, function () { rect(g, -s.hw, -s.hh, s.W, s.H, '#7fa66a'); rect(g, -s.hw, -s.hh, s.W, s.hh - 190, '#bfe0f5'); poly(g, [[-26, -190], [26, -190], [330, s.hh], [-330, s.hh]], '#a99a86');
      for (i = 0; i < 15; i++) { var u = Math.pow(0.80, i), y = -190 + (s.hh + 190) * u, w = 26 + 304 * u; rect(g, -w * 0.92, y - 15 * u, w * 1.84, 13 * u + 1, '#5a4632'); } poly(g, [[-17, -190], [-14, -190], [-206, s.hh], [-232, s.hh]], '#d5dbe2', '#6d757f', 1); poly(g, [[17, -190], [14, -190], [206, s.hh], [232, s.hh]], '#d5dbe2', '#6d757f', 1); });
    rect(g, -p.a / 2, p.ya - 11, p.a, 22, '#ffcf1a'); rect(g, -p.b / 2, p.yb - 11, p.b, 22, '#ffcf1a'); g.strokeStyle = '#1b1b1b'; g.lineWidth = 2; g.strokeRect(-p.a / 2, p.ya - 11, p.a, 22); g.strokeRect(-p.b / 2, p.yb - 11, p.b, 22);
    al(g, L.seg(s.p, 0.5, 1), function () { [-1, 1].forEach(function (e) { line(g, e * p.a / 2, -150, e * p.a / 2, 160, RED, 2.5, [7, 6]); }); tag(g, p.a === p.b ? 'Both ' + p.a + ' long' : 'Top ' + p.a + ', bottom ' + p.b, 0, 5); });
  };
  D.tee = function (g, s) { var n = L.tee(+s.k.match), y = 130, a = L.seg(s.p, 0, 0.8) * PI / 2; bg(g, s, '#f2efe9'); line(g, -n.h / 2, y, n.h / 2, y, '#14365e', 9); g.save(); g.translate(L.lerp(0, -n.h / 2, a / PI * 2), y - 6 * a); g.rotate(a); line(g, 0, 0, 0, -n.v, '#a3281e', 9); g.restore(); if (s.p > 0.7) al(g, L.seg(s.p, 0.7, 1), function () { tag(g, 'Flat ' + n.h + ', upright ' + n.v, 0, y + 44); }); };
  D.shepard = function (g, s) {
    bg(g, s, '#f3f0ea'); var A = L.shepard(0), B = L.shepard(1, s.q || 1), ca = [-150, -50], cb = [130, -20], leg = 92, u = L.seg(s.p, 0.1, 0.95), ang = L.SHEPARD.ang; function at(P, c) { return P.map(function (p) { return [p[0] + c[0], p[1] + c[1]]; }); }
    function table(P, col, side) { var low = P.slice().sort(function (a, b) { return b[1] - a[1]; }), xs = P.map(function (p) { return p; }); xs.forEach(function (p) { rect(g, p[0] - 7, p[1], 14, leg, side); }); poly(g, P.map(function (p) { return [p[0], p[1] + 12]; }), side); poly(g, P, col, '#22303d', 2); }
    al(g, 1 - 0.8 * L.seg(s.p, 0, 0.3), function () { table(at(A, ca), '#7fb4dc', '#3e6f96'); table(at(B, cb), '#f0b27a', '#a8683a'); });
    if (s.p > 0) { poly(g, at(A, ca), 'rgba(127,180,220,.9)', '#22303d', 2); var c = Math.cos(ang * u), q = Math.sin(ang * u), M = A.map(function (p) { return [p[0] * c - p[1] * q + L.lerp(ca[0], cb[0], u), p[0] * q + p[1] * c + L.lerp(ca[1], cb[1], u)]; }); poly(g, M, 'rgba(226,51,63,.45)', RED, 3); if (s.p > 0.9) tag(g, s.q && s.q !== 1 ? 'Not the same this time: orange is longer' : 'The blue top, only turned, fits exactly', 0, s.hh - 28); }
  };
  D.cafe = function (g, s) {
    var h = 42, w = 54, off = (s.q != null ? 27 : +s.k.shift) * (1 - L.seg(s.p, 0, 0.6)), m = +s.k.mortar, rows = Math.ceil(s.H / h) + 1, tilt = s.q ? s.q * PI / 180 : 0, y0 = -Math.floor(rows / 2) * h; bg(g, s, '#fff');
    for (var i = 0; i < rows; i++) { var sh = [0, 0.5, 1, 0.5][i % 4] * off, y = y0 + i * h; g.save(); if (tilt) { g.translate(0, y); g.rotate(i % 2 ? tilt : -tilt); g.translate(0, -y); } for (var x = -Math.ceil(s.hw / w / 2) * 2 * w - 2 * w; x < s.hw + w; x += 2 * w) rect(g, x + sh, y, w, h, '#0d0d0d'); g.restore(); }
    for (i = 0; i <= rows; i++) { g.save(); y = y0 + i * h; if (tilt) { g.translate(0, y); g.rotate(i % 2 ? tilt : -tilt); g.translate(0, -y); } rect(g, -s.hw - 20, y - m / 2, s.W + 40, m, L.grey(128)); g.restore(); }
    al(g, L.seg(s.p, 0.4, 1), function () { for (i = 0; i <= rows; i++) line(g, -s.hw, y0 + i * h, s.hw, y0 + i * h, RED, 3); if (s.q) tag(g, 'Red = level. This time the grey lines really slope', 0, s.hh - 26, { size: 15 }); });
  };
  D.zollner = function (g, s) {
    bg(g, s, '#fbf7ee'); var xs = L.zollner(7, 62), on = 1 - L.seg(s.p, 0, 0.8), a = s.k.ang * PI / 180, R = 340; g.save(); g.rotate(s.k.turn * PI / 180); xs.forEach(function (x, i) { g.save(); g.translate(x, 0); if (s.q) g.rotate((i % 2 ? 1 : -1) * s.q * PI / 180); line(g, 0, -R, 0, R, '#111', 5); al(g, on, function () { var d = i % 2 ? 1 : -1; for (var y = -R; y <= R; y += 24) line(g, -17, y - d * 17 / Math.tan(a), 17, y + d * 17 / Math.tan(a), '#111', 5); }); g.restore(); });
    al(g, L.seg(s.p, 0.6, 1), function () { [-110, 110].forEach(function (y) { for (var i = 0; i < 6; i++) { line(g, xs[i] + 4, y, xs[i + 1] - 4, y, RED, 3); } }); g.restore(); g.save(); tag(g, s.q ? 'This time they really lean, by ' + s.q + ' degrees' : 'Every gap is 62 wide, top and bottom', 0, s.hh - 26); }); g.restore();
  };
  D.hering = function (g, s) { bg(g, s, '#fff'); var n = Math.round(s.k.n), on = 1 - L.seg(s.p, 0, 0.8), R = 700, w = s.k.kind; al(g, on, function () { for (var i = 0; i < n; i++) { var a = PI * i / n; line(g, -R * Math.cos(a), -R * Math.sin(a), R * Math.cos(a), R * Math.sin(a), '#22467a', 2.2); } }); if (w === 'square') { g.strokeStyle = RED; g.lineWidth = 5; g.strokeRect(-150, -40, 190, 190); ring(g, 150, -110, 80, RED, 5); if (s.p > 0.8) tag(g, 'A true square and a true circle', 0, s.hh - 26); } else { line(g, -62, -s.hh, -62, s.hh, RED, 6); line(g, 62, -s.hh, 62, s.hh, RED, 6); if (s.p > 0.7) al(g, L.seg(s.p, 0.7, 1), function () { [-190, 0, 190].forEach(function (y) { line(g, -58, y, 58, y, '#111', 2); tag(g, '124', 0, y, { size: 14 }); }); }); } };
  D.poggendorff = function (g, s) {
    var w = +s.k.width, o = L.pogg(+s.k.ang, w), t = o.m, gap = 34, sgn = s.q || 1, solid = 1 - 0.8 * L.seg(s.p, 0, 0.6), X = 280; bg(g, s, '#eef2ee'); var ya = sgn > 0 ? 0 : -gap, yb = sgn > 0 ? gap : 0; function ln(x1, x2, dy, c, wd) { line(g, x1, t * x1 + dy, x2, t * x2 + dy, c, wd); }
    ln(-X, -w / 2, 0, '#111', 5); ln(w / 2, X, ya, '#c2261c', 5); ln(w / 2, X, yb, '#1257d6', 5); if (s.p > 0) al(g, L.seg(s.p, 0.3, 0.9), function () { ln(-X, X, 0, '#12a150', 3); }); al(g, solid, function () { rect(g, -w / 2, -s.hh, w, s.H, '#8a94a3'); }); line(g, -w / 2, -s.hh, -w / 2, s.hh, '#333', 2); line(g, w / 2, -s.hh, w / 2, s.hh, '#333', 2);
    text(g, 'A', X + 18, t * X + ya, 22, '#c2261c'); text(g, 'B', X + 18, t * X + yb, 22, '#1257d6');
  };
  D.fraser = function (g, s) {
    var rs = L.fraserRings(8), tilt = s.k.tilt * PI / 180 * (1 - L.seg(s.p, 0.55, 1)); bg(g, s, '#7d8796'); rs.forEach(function (r, i) { var n = 40, st = T / n, w = r * 0.13; for (var j = 0; j < n; j++) { var a = j * st + i * 0.06, d = r * st * Math.tan(PI / 5) * 0.9; g.fillStyle = j % 2 ? '#aab4c2' : '#596373'; g.beginPath(); g.arc(0, 0, r * 1.12, a, a + st); g.arc(0, 0, r * 0.88, a + st, a, true); g.fill(); } });
    rs.forEach(function (r, i) { var n = 40, st = T / n; g.lineWidth = r * 0.062; g.lineCap = 'round'; for (var q = 0; q < 2; q++) { g.strokeStyle = q ? '#fff' : '#0b0b0b'; for (var j = q; j < n; j += 2) { var c = L.fraserCord(r, (j + 0.5) * st, st, tilt); g.beginPath(); for (var u = 0; u <= 6; u++) { var rr = L.lerp(c.r0, c.r1, u / 6), th = L.lerp(c.a0, c.a1, u / 6); g.lineTo(rr * Math.cos(th), rr * Math.sin(th)); } g.stroke(); } } g.lineCap = 'butt'; });
    var tr = L.seg(s.p, 0, 0.5); if (tr) rs.forEach(function (r, i) { g.beginPath(); g.arc(0, 0, r, 0, T * tr); g.strokeStyle = i % 2 ? '#ffd23f' : '#ff3347'; g.lineWidth = 3.5; g.stroke(); });
  };
  D.jastrow = function (g, s) {
    var o = L.jastrow(); bg(g, s, '#f1ede4'); function arc(cx, cy, c, st) { g.beginPath(); g.arc(cx, cy + o.R, o.R, -PI / 2 - o.half, -PI / 2 + o.half); g.arc(cx, cy + o.R, o.r, -PI / 2 + o.half, -PI / 2 - o.half, true); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = st; g.lineWidth = 3; g.stroke(); } var u = L.seg(s.p, 0, 1), top = -170, h = s.h.b || [0, top + o.drop]; if (s.p > 0) h = [L.lerp(h[0], 0, u), L.lerp(h[1], top, u)]; arc(0, top, '#e9b44c', '#6a4a10'); g.globalAlpha = 1 - 0.35 * u; arc(h[0], h[1], '#4f8fc0', '#173a56'); g.globalAlpha = 1; if (u > 0.95) tag(g, 'A perfect fit: two copies of one shape', 0, 130); else if (!s.thumb && !s.clean) tag(g, 'Drag the blue one', 0, 170, { size: 15 });
  };
  H.jastrow = function (s) { return s.p > 0 ? {} : { b: s.h.b || [0, -170 + 118] }; }; H.jastrow.off = [0, 50];
  function tower(g, x, w, h) { // our own tower, seen from the street: it narrows and leans to the right
    g.save(); g.beginPath(); g.rect(x - w / 2, -h / 2, w, h); g.clip(); var gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, '#6fa9dc'); gr.addColorStop(1, '#dcebf5'); g.fillStyle = gr; g.fillRect(x - w / 2, -h / 2, w, h); g.translate(x, 0); rect(g, -w / 2, h / 2 - 46, w, 46, '#8a9a72');
    var bl = -78, br = 26, tl = 26, tr = 78, y0 = h / 2 - 34, y1 = -h / 2 + 26, n = 11; poly(g, [[bl, y0], [br, y0], [tr, y1], [tl, y1]], '#e6d8bd', '#6b5a3c', 2); for (var i = 0; i < n; i++) { var u = i / n, v = (i + 0.62) / n, e = function (q) { return 1 - Math.pow(1 - q, 1.35); }; u = e(u); v = e(v); var yu = L.lerp(y0, y1, u), yv = L.lerp(y0, y1, v), a = L.lerp(bl, tl, u), b = L.lerp(br, tr, u), c = L.lerp(bl, tl, v), d = L.lerp(br, tr, v); line(g, a, yu, b, yu, '#a08c66', 2.5); for (var j = 0; j < 5; j++) { var f = (j + 0.22) / 5, k = (j + 0.78) / 5; poly(g, [[L.lerp(a, b, f), yu - 3], [L.lerp(a, b, k), yu - 3], [L.lerp(c, d, k), yv], [L.lerp(c, d, f), yv]], '#5b6b7d'); } } poly(g, [[tl - 5, y1], [tr + 5, y1], [tr + 7, y1 - 13], [tl - 3, y1 - 13]], '#cdbb95', '#6b5a3c', 2); g.restore(); }
  D.leaning = function (g, s) { bg(g, s, '#1b222c'); var w = 210, h = 390, u = L.seg(s.p, 0, 0.9), off = w / 2 + (+s.k.gap) / 2; tower(g, -off, w, h); g.globalAlpha = u > 0 && u < 1 ? 0.75 : 1; tower(g, L.lerp(off, -off, u), w, h); g.globalAlpha = 1; if (u === 1) tag(g, 'The same photo twice', 130, 0); };

  /* =====================================================  IMPOSSIBLE & 3D  ===================================================== */
  function view3(s, z) { var u = L.seg(s.p, 0, 1), h = s.h.turn || [0, 0], yaw = L.ISO.yaw + u * 0.95 + h[0] / 160, pit = L.clamp(L.ISO.pitch - u * 0.12 + h[1] / 200, 0.12, 1.35), c = L.cam(yaw, pit); return { f: function (p) { var q = c(p); return [q.x * z, q.y * z]; }, d: function (p) { return c(p).d; }, yaw: yaw, pit: pit, magic: Math.abs(yaw - L.ISO.yaw) < 1e-6 && Math.abs(pit - L.ISO.pitch) < 1e-6 }; }
  function box(g, V, p, z0, cols, o, skip) { // unit square on the floor at p, from height z0 to p[2]; only the faces that point at you
    var x = p[0], y = p[1], z = p[2], e = 0.5, cy = Math.cos(V.yaw), sy = Math.sin(V.yaw), f = V.f, mv = function (q) { var r = f(q); return [r[0] + o[0], r[1] + o[1]]; };
    if (sy > 0 && skip !== 0) face([[x + e, y - e, z0], [x + e, y + e, z0], [x + e, y + e, z], [x + e, y - e, z]], cols[1]); if (sy < 0 && skip !== 0) face([[x - e, y - e, z0], [x - e, y + e, z0], [x - e, y + e, z], [x - e, y - e, z]], cols[1]);
    if (cy > 0 && skip !== 1) face([[x - e, y + e, z0], [x + e, y + e, z0], [x + e, y + e, z], [x - e, y + e, z]], cols[2]); if (cy < 0 && skip !== 1) face([[x - e, y - e, z0], [x + e, y - e, z0], [x + e, y - e, z], [x - e, y - e, z]], cols[2]);
    if (skip !== 2) face([[x - e, y - e, z], [x + e, y - e, z], [x + e, y + e, z], [x - e, y + e, z]], cols[0]);
    function face(q, c) { poly(g, q.map(mv), c, c, 0.9); }
  }
  D.penrose = function (g, s) {
    bg(g, s, '#f4f1ea'); var n = Math.round(s.k.n), z = 330 / (n + 0.6), V = view3(s, z), C = L.tribar(n), o = middle(V, C, 0.5), cols = ['#f2c14e', '#d1495b', '#2e5e8c'], open = Math.min(1, Math.hypot(V.yaw - L.ISO.yaw, V.pit - L.ISO.pitch) * 5);
    // the last cube has its side towards the first bar cut away: from the one right place the first bar shows through and seems to join it
    C.map(function (p, i) { return { p: p, i: i, d: V.d(p) }; }).sort(function (u, v) { return u.d - v.d; }).forEach(function (q) {
      var p = q.p, end = q.i === C.length - 1; if (end && Math.sin(V.yaw) > 0) al(g, open, function () { var e = 0.5, m = function (a) { var b = V.f(a); return [b[0] + o[0], b[1] + o[1]]; }; [[[-e, -e, -e], [-e, e, -e], [-e, e, e], [-e, -e, e]], [[-e, -e, -e], [e, -e, -e], [e, e, -e], [-e, e, -e]], [[-e, -e, -e], [e, -e, -e], [e, -e, e], [-e, -e, e]]].forEach(function (F, k) { poly(g, F.map(function (a) { return m([p[0] + a[0], p[1] + a[1], p[2] + a[2]]); }), ['#6d4b20', '#8a6330', '#5a3d18'][k]); }); });
      box(g, V, [p[0], p[1], p[2] + 0.5], p[2] - 0.5, cols, o, end ? 0 : -1);
    });
    if (!V.magic && s.p > 0.9) tag(g, 'The ends never meet', 0, s.hh - 24);
  };
  function middle(V, pts, e) { var a = 1e9, b = -1e9, c = 1e9, d = -1e9; pts.forEach(function (p) { var q = V.f(p); a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); }); return [-(a + b) / 2, -(c + d) / 2]; }
  H.penrose = H.stairs = function (s) { return { turn: s.h.turn || [0, 0] }; }; H.penrose.any = true; H.penrose.rel = true; H.stairs.any = true; H.stairs.rel = true;
  D.stairs = function (g, s) {
    bg(g, s, '#e9eef5'); var S = L.stairs(), z = 62, V = view3(s, z), base = 1.5, o = middle(V, S.steps.concat(S.steps.map(function (p) { return [p[0], p[1], -base]; }))), cols = ['#f7e3b5', '#c98d4b', '#8f5a2c'], t = s.t * s.k.speed, i = Math.floor(t) % S.n, u = t - Math.floor(t), P = S.steps[i], Q = i + 1 < S.n ? S.steps[i + 1] : S.steps[0], end = i === S.n - 1;
    var dn = s.k.dir === 'down'; if (dn) { i = S.n - 1 - i; P = S.steps[i]; Q = i > 0 ? S.steps[i - 1] : S.steps[S.n - 1]; end = i === 0; }
    var near = function (p) { return p[0] * Math.sin(V.yaw) + p[1] * Math.cos(V.yaw); }, list = S.steps.map(function (p) { return { p: p, d: near(p) }; }).sort(function (a, b) { return a.d - b.d; });
    var A = V.f([P[0], P[1], P[2]]), B = V.f([Q[0], Q[1], Q[2]]); if (end) B = dn ? V.f([P[0] + S.end[0] - S.end[0], P[1] + 1, P[2]]) : V.f(S.end); if (end && dn) { var last = S.steps[S.n - 1]; B = V.f([last[0] - S.end[0], last[1] - S.end[1], last[2] - S.end[2]]); }
    var hop = Math.abs(Math.sin(u * PI)) * 16, bx = L.lerp(A[0], B[0], u) + o[0], by = L.lerp(A[1], B[1], u) + o[1] - 13 - hop, bd = near(P) + 0.75, drawn = false;
    function ball() { drawn = true; al(g, 0.25, function () { g.beginPath(); g.ellipse(bx, by + 13 + hop, 11, 5, 0, 0, T); g.fillStyle = '#000'; g.fill(); }); var gr = g.createRadialGradient(bx - 4, by - 5, 1, bx, by, 14); gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, '#ff6b6b'); gr.addColorStop(1, '#b3122a'); disc(g, bx, by, 13, 'red'); g.fillStyle = gr; g.fill(); }
    list.forEach(function (q) { if (!drawn && q.d > bd) ball(); box(g, V, q.p, -base, cols, o, -1); }); if (!drawn) ball();
    if (!V.magic && s.p > 0.9) tag(g, 'Only a cliff: the top step ends high above the first', 0, s.hh - 26, { size: 15 });
  };
  D.blivet = function (g, s) {
    bg(g, s, '#f5f5f2'); g.save(); g.rotate(-0.12); var e = 44, y = [-110, -66, -22, 22, 66, 110], X = -230, R = 170, c = '#17202b', w = 4; g.lineJoin = 'round';
    line(g, X, y[0], R + 86, y[0], c, w); line(g, X, y[1], R + 60, y[1], c, w); line(g, X, y[2], R, y[2], c, w); line(g, X, y[3], R, y[3], c, w); line(g, X, y[4], R, y[4], c, w); line(g, X, y[5], R + 60, y[5], c, w); line(g, R, y[2], R, y[4], c, w); line(g, R + 60, y[1], R + 60, y[5], c, w); line(g, R + 60, y[1], R + 86, y[0], c, w); line(g, R + 86, y[0], R + 86, y[5] - e, c, w); line(g, R + 60, y[5], R + 86, y[5] - e, c, w);
    [0, 2, 4].forEach(function (i) { g.beginPath(); g.ellipse(X, (y[i] + y[i + 1]) / 2, 13, 22, 0, 0, T); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }); g.restore();
    if (s.p > 0) { // a curtain first covers the right end, then the left end: each half on its own makes sense
      var v = L.seg(s.p, 0.5, 1), l = s.p <= 0.5 ? L.lerp(s.hw, -30, s.p * 2) : L.lerp(-30, -s.hw, v), r = s.p <= 0.5 ? s.hw : L.lerp(s.hw, -30, v); rect(g, l, -s.hh, r - l, s.H, '#2c6e63');
      if (s.p > 0.4 && s.p <= 0.5) tag(g, 'This end: three round bars', -150, s.hh - 34); if (s.p > 0.92) tag(g, 'This end: two square bars', 150, s.hh - 34);
    }
  };
  D.bumps = function (g, s) {
    bg(g, s, L.grey(150)); g.save(); g.rotate(PI * L.seg(s.p, 0, 1)); var a = s.k.turn * PI / 180, P = 78, r = 30, nx = Math.ceil(s.hw / P) + 1, pat = { ring: function (i, j) { return Math.max(Math.abs(i), Math.abs(j)) === 1; }, cross: function (i, j) { return i === 0 || j === 0; }, one: function (i, j) { return i === 0 && j === 0; } }[s.k.pat]; for (var i = -nx; i <= nx; i++) for (var j = -4; j <= 4; j++) { var x = i * P, y = j * P, up = pat(i, j) ? -1 : 1, dx = Math.sin(a) * r * up, dy = -Math.cos(a) * r * up, gr = g.createLinearGradient(x + dx, y + dy, x - dx, y - dy); gr.addColorStop(0, '#f5f5f5'); gr.addColorStop(1, '#383838'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, T); g.fill(); } g.restore(); if (s.p > 0.95) tag(g, 'The same picture, upside down', 0, s.hh - 26);
  };
  D.necker = function (g, s) {
    bg(g, s, '#0f1a2a'); var z = 118, o = [58, -58], F = [[-z, -z], [z, -z], [z, z], [-z, z]], A = F.map(function (p) { return [p[0] - o[0] / 1, p[1] - o[1] / 1]; }), B = F.map(function (p) { return [p[0] + o[0], p[1] + o[1]]; }), p = s.p; function solid(fr, bk, a, cols) { al(g, a, function () { for (var i = 0; i < 4; i++) { var j = (i + 1) % 4, mx = (fr[i][0] + fr[j][0]) / 2, side = i === 0 || i === 1 || i === 2 || i === 3; } var up = bk[0][1] < fr[0][1], rt = bk[0][0] > fr[0][0]; poly(g, up ? [fr[0], fr[1], bk[1], bk[0]] : [fr[3], fr[2], bk[2], bk[3]], cols[1]); poly(g, rt ? [fr[1], fr[2], bk[2], bk[1]] : [fr[0], fr[3], bk[3], bk[0]], cols[2]); poly(g, fr, cols[0]); }); }
    var a1 = L.seg(p, 0, 0.4) * (1 - L.seg(p, 0.5, 0.6)), a2 = L.seg(p, 0.6, 1); solid(A, B, a1, ['#4aa3df', '#a6d5f5', '#246a9c']); solid(B, A, a2, ['#f0a04b', '#8a4a12', '#c9752a']); var w = '#fff'; poly(g, A, null, w, 5); poly(g, B, null, w, 5); A.forEach(function (q, i) { line(g, q[0], q[1], B[i][0], B[i][1], w, 5); }); if (s.k.dot) disc(g, A[0][0], A[0][1], 11, '#ff4d5e'); if (a1 > 0.9) tag(g, 'Seen from above', 0, s.hh - 26); if (a2 > 0.9) tag(g, 'Seen from below', 0, s.hh - 26);
  };

  /* =====================================================  HIDDEN & AMBIGUOUS  ===================================================== */
  D.kanizsa = function (g, s) {
    bg(g, s, '#fff'); var R = 175, r = +s.k.size, on = L.seg(s.p, 0, 0.9), V = [0, 1, 2].map(function (i) { var a = T * i / 3 - PI / 2; return [R * Math.cos(a), R * Math.sin(a) + 35, a]; }), U = [0, 1, 2].map(function (i) { var a = T * i / 3 + PI / 2; return [R * Math.cos(a), R * Math.sin(a) + 35, a]; }); if (s.k.lines) al(g, 1 - on, function () { U.forEach(function (p) { [-1, 1].forEach(function (e) { var d = p[2] + PI + e * PI / 6; line(g, p[0], p[1], p[0] + 104 * Math.cos(d), p[1] + 104 * Math.sin(d), '#111', 4); }); }); });
    V.forEach(function (p, i) { var d = p[2] + PI + on * (1.4 + i * 1.3); g.beginPath(); g.moveTo(p[0], p[1]); g.arc(p[0], p[1], r, d + PI / 6, d - PI / 6 + T); g.closePath(); g.fillStyle = '#0d0d0d'; g.fill(); });
  };
  function face(g, x, d) { // our own profile, nose towards the middle; x = edge offset, d = which side
    var P = [[52, -240], [52, -178], [44, -150], [30, -120], [26, -96], [34, -80], [22, -44], [2, -12], [12, 4], [30, 10], [26, 22], [14, 34], [22, 44], [16, 58], [30, 72], [36, 88], [28, 108], [46, 134], [92, 150], [112, 178], [118, 240]]; return P.map(function (p) { return [d * (p[0] + x), p[1] * 1.0]; });
  }
  function smooth(g, P) { g.lineTo(P[0][0], P[0][1]); for (var i = 1; i < P.length - 1; i++) { var mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2; g.quadraticCurveTo(P[i][0], P[i][1], mx, my); } var q = P[P.length - 1]; g.lineTo(q[0], q[1]); }
  D.rubin = function (g, s) {
    var inv = s.k.swap, a = inv ? '#f4efe4' : '#14181f', b = inv ? '#14181f' : '#f4efe4', sc = s.hh / 240; bg(g, s, a); g.save(); g.scale(sc, sc); var l = face(g, 12, -1), r = face(g, 12, 1).reverse(); g.beginPath(); smooth(g, l); smooth(g, r); g.closePath(); g.fillStyle = b; g.fill(); var u = L.seg(s.p, 0, 1); al(g, L.seg(s.p, 0, 0.45) * (1 - L.seg(s.p, 0.5, 0.65)), function () { [-1, 1].forEach(function (d) { g.beginPath(); g.ellipse(d * 78, -78, 17, 9, 0, 0, T); g.fillStyle = b; g.fill(); disc(g, d * 73, -78, 6, a); g.beginPath(); g.moveTo(d * 52, -104); g.quadraticCurveTo(d * 80, -118, d * 108, -102); g.strokeStyle = b; g.lineWidth = 6; g.stroke(); g.beginPath(); g.moveTo(d * 34, 36); g.quadraticCurveTo(d * 56, 38, d * 70, 28); g.lineWidth = 4; g.stroke(); g.beginPath(); g.arc(d * 170, -50, 20, 0, T); g.stroke(); }); });
    al(g, L.seg(s.p, 0.65, 1), function () { rect(g, -58, -214, 116, 12, '#c9962c'); rect(g, -40, 100, 80, 9, '#c9962c'); for (var i = -2; i <= 2; i++) disc(g, i * 22, -160 + Math.abs(i) * 4, 8, ['#c0392b', '#2e86c1'][(i + 2) % 2]); for (i = -3; i <= 3; i++) disc(g, i * 22, 168, 6, '#2e86c1'); }); g.restore(); if (s.p > 0.35 && s.p < 0.55) tag(g, 'Two faces', 0, s.hh - 26); if (s.p > 0.95) tag(g, 'One vase', 0, s.hh - 26);
  };
  D.duck = function (g, s) {
    bg(g, s, '#f7f2e6'); g.save(); g.rotate(L.seg(s.p, 0, 0.9) * PI / 2.6 * (s.k.see === 'rabbit' ? 1 : -0.45)); g.translate(20, 6); g.lineJoin = 'round'; g.beginPath(); g.moveTo(150, 168); g.bezierCurveTo(168, 80, 178, 10, 140, -52); g.bezierCurveTo(100, -112, 10, -122, -40, -78); g.bezierCurveTo(-90, -92, -190, -100, -226, -74); g.bezierCurveTo(-236, -58, -160, -44, -96, -42); g.bezierCurveTo(-150, -36, -226, -26, -232, -2); g.bezierCurveTo(-214, 22, -120, 10, -72, 4); g.bezierCurveTo(-50, 48, -14, 60, 8, 74); g.bezierCurveTo(30, 100, 34, 132, 26, 168); g.closePath(); g.fillStyle = '#d9b382'; g.fill(); g.strokeStyle = '#3d2a17'; g.lineWidth = 5; g.stroke();
    g.beginPath(); g.moveTo(146, -34); g.quadraticCurveTo(130, -26, 150, -16); g.stroke(); disc(g, 34, -40, 15, '#fff'); ring(g, 34, -40, 15, '#3d2a17', 4); disc(g, 34, -40, 7, '#1b1209'); g.lineWidth = 2; for (var i = 0; i < 16; i++) { var x = 60 + (i * 37) % 80, y = 0 + (i * 53) % 140; line(g, x, y, x + 8, y + 12, 'rgba(61,42,23,.45)', 2); } g.restore();
    if (s.p > 0.6) tag(g, s.k.see === 'rabbit' ? 'Rabbit: the two long parts are ears' : 'Duck: the two long parts are a beak', 0, s.hh - 26);
  };
  D.globe = function (g, s) {
    bg(g, s, '#0b0f16'); var N = Math.round(s.k.n), P = memo(s, 'gl', N, function () { return L.globe(N, 4); }), R = 185, a = s.t * s.k.speed, u = s.p, dir = s.k.see === 'left' ? -1 : 1; P.forEach(function (d) { var q = L.globeAt(d, a), z = q.z * dir, br = L.lerp(1, 0.15 + 0.85 * (z + 1) / 2, u); disc(g, q.x * R, q.y * R, L.lerp(4.2, 2.2 + 4.2 * (z + 1) / 2, u), u > 0 ? 'rgba(' + [L.lerp(255, 120 + 135 * (z + 1) / 2, u) | 0, L.lerp(255, 190 + 40 * (z + 1) / 2, u) | 0, 255].join(',') + ',' + br + ')' : '#fff'); }); if (u > 0.8) tag(g, 'Near dots big and bright: now it can only turn ' + (dir > 0 ? 'one way' : 'the other way'), 0, s.hh - 24, { size: 15 });
  };
  D.walker = function (g, s) {
    bg(g, s, '#0b0f16'); var J = L.walker(s.t * s.k.speed), up = s.k.flip ? -1 : 1, z = 1.18, oy = -18; g.save(); g.scale(z, z * up); g.translate(0, oy); al(g, L.seg(s.p, 0, 0.8), function () { g.lineCap = 'round'; L.BONES.forEach(function (b) { line(g, J[b[0]][0], J[b[0]][1], J[b[1]][0], J[b[1]][1], '#4aa3df', 9); }); ring(g, J.head[0], J.head[1] - 4, 24, '#4aa3df', 7); g.lineCap = 'butt'; }); L.JOINTS.forEach(function (n) { disc(g, J[n][0], J[n][1], 6.5, '#fff'); }); g.restore();
  };
  D.stereo = function (g, s) {
    var ps = +s.k.period, w = Math.min(900, Math.round(s.W * s.px)), h = Math.min(640, Math.round(s.H * s.px)), key = [w, h, ps, s.k.shape, s.k.word, s.k.cross].join(); if (s.thumb) { w = 220; h = 150; ps = 42; }
    var c = memo(s, 'st', key, function () { var m = cv(w, h), x = m.getContext('2d', { willReadFrequently: true }), k = Math.min(w / 640, h / 440) * 0.92; x.setTransform(k, 0, 0, k, w / 2, h / 2); shapePath(x, s.k.shape, 1.1, s.k.word || 'HELLO'); var im = x.getImageData(0, 0, w, h).data, dep = function (a, b) { return im[(b * w + a) * 4 + 3] > 127 ? 1 : 0; }, rl = Math.round(ps * 0.17) * (s.k.cross ? -1 : 1), col = L.stereo(w, h, ps, rl, dep, 11, 5), o = cv(w, h), ox = o.getContext('2d'), d = ox.createImageData(w, h), pal = [[20, 40, 74], [38, 110, 160], [240, 236, 220], [238, 150, 50], [150, 40, 60]]; for (var i = 0; i < col.length; i++) { var q = pal[col[i]]; d.data[i * 4] = q[0]; d.data[i * 4 + 1] = q[1]; d.data[i * 4 + 2] = q[2]; d.data[i * 4 + 3] = 255; } ox.putImageData(d, 0, 0); return { pic: o, mask: m }; });
    g.imageSmoothingEnabled = false; g.drawImage(c.pic, -s.hw, -s.hh, s.W, s.H); g.imageSmoothingEnabled = true; al(g, L.seg(s.p, 0, 1) * 0.8, function () { bg(g, s, '#0b1018'); }); al(g, L.seg(s.p, 0.1, 1), function () { g.drawImage(c.mask, -s.hw, -s.hh, s.W, s.H); }); if (!s.thumb && s.p === 0) { var d = ps / s.px / 2; [-1, 1].forEach(function (e) { disc(g, e * d, -s.hh + 24, 11, '#fff'); disc(g, e * d, -s.hh + 24, 7, '#111'); }); }
  };
  D.hybrid = function (g, s) {
    var w = 480, h = 300, far = (s.k.far || 'YES').toUpperCase(), near = (s.k.near || 'NO').toUpperCase(), c = memo(s, 'hy', far + '|' + near, function () { function word(t, z) { var m = cv(w, h), x = m.getContext('2d', { willReadFrequently: true }); x.font = '900 ' + z + 'px Arial, sans-serif'; var q = Math.min(1, 440 / x.measureText(t).width); x.font = '900 ' + z * q + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(t, w / 2, h / 2 + 6); var d = x.getImageData(0, 0, w, h).data, a = new Float32Array(w * h); for (var i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255; return a; } var A = L.boxBlur(word(far, 230), w, h, 10, 3), B = word(near, 210), Bl = L.boxBlur(Float32Array.from(B), w, h, 3, 3), o = cv(w, h), ox = o.getContext('2d'), im = ox.createImageData(w, h); for (var i = 0; i < A.length; i++) { var v = L.clamp(172 - 96 * A[i] - 150 * (B[i] - Bl[i]), 0, 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } ox.putImageData(im, 0, 0); return o; });
    bg(g, s, L.grey(172)); var z = L.lerp(1.3, 0.16, L.seg(s.p, 0, 1)); g.imageSmoothingQuality = 'high'; if (z < 0.6) { var m = memo(s, 'hs', far + near + Math.round(z * 60), function () { var a = c, W = w, Hh = h; while (W / 2 > w * z * s.px * 1.2 && W > 60) { W = Math.round(W / 2); Hh = Math.round(Hh / 2); var n = cv(W, Hh); n.getContext('2d').drawImage(a, 0, 0, W, Hh); a = n; } return a; }); g.drawImage(m, -w * z / 2, -h * z / 2, w * z, h * z); } else g.drawImage(c, -w * z / 2, -h * z / 2, w * z, h * z);
    if (s.p > 0.9) tag(g, 'Small, or seen from across the room: ' + far, 0, s.hh - 30);
  };

  /* =====================================================  AFTER-IMAGES  ===================================================== */
  function scene(g, s, f) { // a little landscape; f turns each colour into the one to paint
    var c = function (r, a, b) { return L.rgb(f([r, a, b])); }, W = s.hw, y = 40; rect(g, -W, -s.hh, s.W, s.H, c(96, 164, 226)); disc(g, 190, -140, 38, c(246, 214, 70)); [[-190, -150], [-20, -175]].forEach(function (p) { g.fillStyle = c(240, 242, 246); g.beginPath(); g.ellipse(p[0], p[1], 56, 20, 0, 0, T); g.ellipse(p[0] + 24, p[1] - 16, 32, 20, 0, 0, T); g.fill(); });
    poly(g, [[-W, y], [-W, -40], [-210, -110], [-90, -10], [20, -90], [150, 10], [W, -50], [W, 90], [-W, 90]], c(120, 110, 176)); g.fillStyle = c(84, 168, 66); g.beginPath(); g.moveTo(-W, 40); g.quadraticCurveTo(-100, 0, 60, 40); g.quadraticCurveTo(200, 66, W, 30); g.lineTo(W, s.hh); g.lineTo(-W, s.hh); g.fill(); poly(g, [[-20, s.hh], [80, s.hh], [24, 74], [8, 74]], c(222, 190, 130));
    rect(g, -40, -10, 120, 88, c(246, 226, 190)); poly(g, [[-58, -8], [98, -8], [60, -66], [-20, -66]], c(214, 50, 44)); rect(g, 6, 30, 28, 48, c(120, 66, 36)); rect(g, -28, 10, 24, 24, c(70, 130, 200)); rect(g, 46, 10, 24, 24, c(70, 130, 200)); [[-190, 70], [190, 84], [-250, 120]].forEach(function (p) { rect(g, p[0] - 8, p[1], 16, 54, c(118, 72, 40)); disc(g, p[0], p[1] - 22, 42, c(40, 128, 58)); disc(g, p[0] - 14, p[1] - 16, 6, c(222, 40, 44)); disc(g, p[0] + 12, p[1] - 34, 6, c(222, 40, 44)); disc(g, p[0] + 16, p[1] - 6, 6, c(222, 40, 44)); });
  }
  D.afterimage = function (g, s) {
    var ad = +s.k.secs, on = s.t < ad && !s.after; if (s.thumb) { scene(g, s, function (c) { return L.opposite(c); }); return; } if (on) scene(g, s, function (c) { return L.opposite(c); }); else { var u = L.seg(s.p, 0, 1); scene(g, s, function (c) { return u ? L.mix(L.greyOf(c), c, u) : L.greyOf(c); }); }
    disc(g, 20, -26, 9, '#fff'); disc(g, 20, -26, 5, '#000'); tag(g, on ? 'Stare at the dot, do not look away: ' + Math.ceil(ad - s.t) : s.p > 0.5 ? 'The colours you may have seen' : 'Keep looking at the dot! This picture is black and white', 0, s.hh - 26, { size: 16 });
  };
  D.troxler = function (g, s) { bg(g, s, L.grey(206)); var c = [[255, 170, 190], [160, 205, 255], [255, 226, 140], [170, 235, 180], [215, 180, 250], [255, 195, 150]], a = +s.k.str; for (var i = 0; i < 6; i++) { var t = T * i / 6, x = 185 * Math.cos(t), y = 150 * Math.sin(t), gr = g.createRadialGradient(x, y, 0, x, y, 92); gr.addColorStop(0, L.rgb(c[i], a)); gr.addColorStop(0.4, L.rgb(c[i], a * 0.6)); gr.addColorStop(1, L.rgb(c[i], 0)); g.fillStyle = gr; g.fillRect(x - 92, y - 92, 184, 184); al(g, L.seg(s.p, 0, 1), function () { ring(g, x, y, 60, '#222', 2.5); }); } disc(g, 0, 0, 7, '#111'); if (s.p > 0.8) tag(g, 'The blobs were there all the time', 0, s.hh - 24); };
  D.blind = function (g, s) {
    var L_ = s.k.eye === 'left', sep = Math.min(s.W - 90, +s.k.sep / s.px), x = sep / 2 * (L_ ? -1 : 1), pat = s.k.pat; bg(g, s, '#fbf6e6'); if (pat) for (var y = -s.hh; y < s.hh; y += 26) line(g, -s.hw, y + 13, s.hw, y + 13, '#6f9ed6', 5); line(g, -x - 13, 0, -x + 13, 0, '#111', 5); line(g, -x, -13, -x, 13, '#111', 5); var r = 17; al(g, 1, function () { disc(g, x, 0, r, '#d5202f'); }); al(g, L.seg(s.p, 0, 1), function () { ring(g, x, 0, r + 14, '#111', 3); line(g, x - (r + 14), 0, x - (r + 14) + 0.1, 0, '#111', 3); }); s.sepPx = sep * s.px;
    var cm = L.blindDistance(sep * s.px * 2.54 / 96); if (!s.thumb) tag(g, 'Close your ' + (L_ ? 'RIGHT' : 'LEFT') + ' eye, look at the +, about ' + Math.round(cm) + ' cm (' + Math.round(cm / 2.54) + ' in) away', 0, s.hh - 26, { size: 15 });
  };
  D.scene = scene;
})();
