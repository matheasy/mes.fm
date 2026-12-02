/* MES Maps: engraved paper look + Stories player (animated map explainers) + WebM export.
   window.MESMapStory(api) is started by app.js; story data and pure helpers live in stories.js (window.MESMapStories).
   Style after a Vox-style map prompt (@treyscalez): ONE engraved paper map, palette board #EFEBE3, ink #1D1C20,
   yellow #EDBD2E, beige #F1EDE4; coast-parallel sea lines, hatched land, dashed borders, dotted graticule, compass rose,
   collage pieces that slap in and "boil", everything on twos. All drawn in code, no photos, no likenesses. */
(function () {
  "use strict";
  var ST = window.MESMapStories;
  var BOARD = "#EFEBE3", INK = "#1D1C20", YEL = "#EDBD2E", BEIGE = "#F1EDE4", LAND = "#F4F0E8";
  var F = {cas: "'Libre Caslon Text', Georgia, 'Times New Roman', serif", mark: "'Permanent Marker', 'Comic Sans MS', cursive",
    elite: "'Special Elite', 'Courier New', monospace", anton: "Anton, Impact, 'Arial Narrow', sans-serif"};
  var FONT_CSS = "https://fonts.googleapis.com/css2?family=Anton&family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Permanent+Marker&family=Special+Elite&display=swap";
  var fontsP = null;
  function loadFonts() {
    if (fontsP) return fontsP;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = FONT_CSS; document.head.appendChild(l);
    fontsP = new Promise(function (ok) {
      l.onload = function () {
        if (!document.fonts || !document.fonts.load) return ok();
        Promise.all(["400 20px 'Libre Caslon Text'", "italic 400 20px 'Libre Caslon Text'", "700 20px 'Libre Caslon Text'", "20px 'Permanent Marker'", "20px 'Special Elite'", "20px Anton"].map(function (f) { return document.fonts.load(f).catch(function () {}); })).then(function () { ok(); });
      };
      l.onerror = function () { ok(); };
      setTimeout(ok, 6000);
    });
    return fontsP;
  }
  function spacing(g, v) { if ("letterSpacing" in g) g.letterSpacing = v; }
  function mk(w, h) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

  /* ---------- patterns and paper (cached) ---------- */
  var patCache = {};
  function hatch(g, sp, dpr, cross, alpha) {
    var key = sp.toFixed(2) + "|" + dpr + "|" + (cross ? 1 : 0) + "|" + alpha;
    var p = patCache[key];
    if (!p) {
      var n = Math.max(2, Math.round(sp * dpr)), c = mk(n, n), x = c.getContext("2d");
      x.strokeStyle = "rgba(29,28,32," + alpha + ")"; x.lineWidth = Math.max(0.8, dpr * 0.9);
      x.beginPath(); [-n, 0, n].forEach(function (o) { x.moveTo(o, n); x.lineTo(o + n, 0); if (cross) { x.moveTo(o, 0); x.lineTo(o + n, n); } }); x.stroke();
      p = patCache[key] = {c: c};
    }
    var pat = g.createPattern(p.c, "repeat");
    return pat;
  }
  function placePat(pat, ax, ay, dpr) { if (pat && pat.setTransform && window.DOMMatrix) pat.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, ax, ay])); return pat; }
  var halftone = null;
  function halftonePat(g, k) {
    var n = Math.max(4, Math.round(5 * k * 2)), key = n;
    if (!halftone || halftone.n !== key) {
      var c = mk(n, n), x = c.getContext("2d");
      x.fillStyle = INK; x.beginPath(); x.arc(n / 2, n / 2, n * 0.28, 0, 7); x.arc(0, 0, n * 0.28, 0, 7); x.arc(n, 0, n * 0.28, 0, 7); x.arc(0, n, n * 0.28, 0, 7); x.arc(n, n, n * 0.28, 0, 7); x.fill();
      halftone = {n: key, c: c};
    }
    return g.createPattern(halftone.c, "repeat");
  }
  var paper = null;
  function paperTex(w, h) {
    if (paper && paper.w === w && paper.h === h) return paper.c;
    var c = mk(w, h), x = c.getContext("2d"), r = rng(7);
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
    [[40, 24, 0.55], [140, 80, 0.3]].forEach(function (o) {
      var s = mk(o[0], o[1]), sx = s.getContext("2d"), id = sx.createImageData(o[0], o[1]);
      for (var i = 0; i < id.data.length; i += 4) { var v = 222 + Math.floor(r() * 33); id.data[i] = v; id.data[i + 1] = v - 3; id.data[i + 2] = v - 9; id.data[i + 3] = 255; }
      sx.putImageData(id, 0, 0); x.globalAlpha = o[2]; x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, w, h);
    });
    x.globalAlpha = 1;
    var sc = Math.min(w, h) / 1080;
    x.lineWidth = Math.max(0.6, sc);
    for (var f = 0; f < 340; f++) { var fx = r() * w, fy = r() * h, a = r() * 6.28, L = (8 + r() * 30) * sc; x.strokeStyle = "rgba(120,96,60," + (0.04 + r() * 0.06) + ")"; x.beginPath(); x.moveTo(fx, fy); x.quadraticCurveTo(fx + Math.cos(a + 0.5) * L / 2, fy + Math.sin(a + 0.5) * L / 2, fx + Math.cos(a) * L, fy + Math.sin(a) * L); x.stroke(); }
    for (var cr = 0; cr < 2; cr++) { var y0 = r() * h, y1 = r() * h; x.strokeStyle = "rgba(110,90,60,.07)"; x.lineWidth = 2 * sc; x.beginPath(); x.moveTo(0, y0); x.lineTo(w, y1); x.stroke(); x.strokeStyle = "rgba(255,255,255,.5)"; x.beginPath(); x.moveTo(0, y0 + 2 * sc); x.lineTo(w, y1 + 2 * sc); x.stroke(); }
    var gn = mk(128, 128), gx = gn.getContext("2d"), gd = gx.createImageData(128, 128);
    for (var j = 0; j < gd.data.length; j += 4) { var gv = Math.floor(r() * 255); gd.data[j] = gd.data[j + 1] = gd.data[j + 2] = gv; gd.data[j + 3] = 16; }
    gx.putImageData(gd, 0, 0); x.fillStyle = x.createPattern(gn, "repeat"); x.fillRect(0, 0, w, h);
    var vg = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    vg.addColorStop(0, "rgba(255,255,255,0)"); vg.addColorStop(1, "rgba(120,96,64,.22)"); x.fillStyle = vg; x.fillRect(0, 0, w, h);
    paper = {w: w, h: h, c: c};
    return c;
  }

  window.MESMapStory = function (api) {
    var d3 = api.d3, $ = api.$;
    var SPHERE = {type: "Sphere"};
    var grat10 = null;

    /* ======================= engraved base map ======================= */
    /* o: {g, W, H, DPR, k, path, proj, lite, grat, featured, states} */
    function engrave(o) {
      var g = o.g, W = o.W, H = o.H, k = o.k, path = o.path, proj = o.proj, data = api.data();
      var feats = o.lite ? data.feats110 : data.feats50, coast = o.lite ? data.coast110 : data.coast50, mesh = o.lite ? data.mesh110 : data.mesh50;
      var anc = proj([0, 0]) || proj.translate();
      var rk = o.fine ? k * 0.42 : k, lk = o.fine ? 0.6 : 1;   // world maps: tighter sea lines, thinner ink
      g.fillStyle = BOARD; g.fillRect(0, 0, W, H);
      g.save(); g.beginPath(); path(SPHERE); g.clip();
      // sea: wavy horizontal lines every 22 px
      var sp = 22 * k, wl = 64 * k;
      g.beginPath();
      for (var y = ((anc[1] % sp) + sp) % sp - sp; y < H + sp; y += sp) {
        for (var x = -10; x <= W + 10; x += Math.max(3, 7 * k)) { var yy = y + Math.sin((x - anc[0]) / wl * 6.283) * 2.4 * k; if (x === -10) g.moveTo(x, yy); else g.lineTo(x, yy); }
      }
      g.strokeStyle = "rgba(29,28,32,.32)"; g.lineWidth = Math.max(0.6, 1.2 * k); g.stroke();
      // a clear band round every coast, then 4 coast-parallel lines at 8 / 19 / 32 / 48 px
      g.lineJoin = "round"; g.lineCap = "round";
      g.beginPath(); path(coast);
      g.strokeStyle = BOARD; g.lineWidth = 2 * 60 * rk; g.stroke();
      var rw = Math.max(0.6, 1.4 * k * lk);
      (o.fine ? [48, 27, 10] : [48, 32, 19, 8]).forEach(function (dd, i) {
        g.strokeStyle = "rgba(29,28,32," + (0.3 + i * 0.08) + ")"; g.lineWidth = 2 * dd * rk + rw; g.stroke();
        g.strokeStyle = BOARD; g.lineWidth = Math.max(0.5, 2 * dd * rk - rw); g.stroke();
      });
      // land: paper with a diagonal hatch every 22 px
      g.beginPath(); feats.forEach(function (f) { path(f); });
      g.fillStyle = LAND; g.fill();
      g.fillStyle = placePat(hatch(g, 22 * k, o.DPR, false, 0.3), anc[0], anc[1], o.DPR); g.fill();
      // featured regions: yellow, multiplied at 90 %, cross-hatched every 13 px, revealed south -> north
      (o.featured || []).forEach(function (fe) {
        if (!fe.f || fe.p <= 0) return;
        var b = path.bounds(fe.f); if (!isFinite(b[0][0])) return;
        g.save();
        var top = b[1][1] - (b[1][1] - b[0][1]) * fe.p;
        g.beginPath(); g.rect(b[0][0] - 2, top, b[1][0] - b[0][0] + 4, b[1][1] - top + 2); g.clip();
        g.beginPath(); path(fe.f);
        g.globalCompositeOperation = "multiply"; g.globalAlpha = 0.9; g.fillStyle = YEL; g.fill();
        g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
        g.fillStyle = placePat(hatch(g, 13 * k, o.DPR, true, 0.32), anc[0], anc[1], o.DPR); g.fill();
        g.restore();
      });
      if (o.states && o.states.length) {
        g.beginPath(); o.states.forEach(function (f) { path(f); });
        g.setLineDash([2 * k + 1, 6 * k + 2]); g.strokeStyle = "rgba(29,28,32,.45)"; g.lineWidth = Math.max(0.6, 1.4 * k); g.stroke(); g.setLineDash([]);
      }
      // borders: dashed 22 on / 18 off
      g.beginPath(); path(mesh);
      g.setLineDash([22 * k * lk, 18 * k * lk]); g.strokeStyle = "rgba(29,28,32,.8)"; g.lineWidth = Math.max(0.8, 3 * k * lk); g.lineCap = "butt"; g.stroke(); g.setLineDash([]);
      // coastline
      g.beginPath(); path(coast); g.lineCap = "round"; g.strokeStyle = INK; g.lineWidth = Math.max(o.fine ? 0.9 : 1.3, 4.6 * k * lk); g.stroke();
      g.restore();
      // dotted graticule every 10 degrees
      if (o.grat !== false) {
        grat10 = grat10 || d3.geoGraticule().step([10, 10])();
        g.beginPath(); path(grat10);
        g.setLineDash([0.01, Math.max(4, 9 * k)]); g.lineCap = "round"; g.strokeStyle = "rgba(29,28,32,.6)"; g.lineWidth = Math.max(1.4, 2.6 * k); g.stroke(); g.setLineDash([]);
      }
      if (o.rim) { g.beginPath(); path(SPHERE); g.strokeStyle = INK; g.lineWidth = Math.max(1.5, 3 * k); g.stroke(); }
    }
    function rose(g, x, y, r, k) {
      g.save(); g.translate(x, y);
      g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = Math.max(0.8, 1.6 * k);
      g.beginPath(); g.arc(0, 0, r * 0.62, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.7, 0, 7); g.stroke();
      for (var i = 0; i < 8; i++) {
        var a = i * Math.PI / 4, L = i % 2 ? r * 0.55 : r, w = i % 2 ? r * 0.1 : r * 0.16;
        g.save(); g.rotate(a);
        g.beginPath(); g.moveTo(0, -L); g.lineTo(w, 0); g.lineTo(0, 0); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(0, -L); g.lineTo(-w, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = BEIGE; g.fill(); g.stroke(); g.fillStyle = INK;
        g.restore();
      }
      g.font = "700 " + Math.round(r * 0.34) + "px " + F.cas; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("N", 0, -r - r * 0.24);
      g.restore();
    }

    /* ======================= story player ======================= */
    var KEY = "mes-maps:story";
    var st = {id: "911", T: 0, playing: false, speed: 1, sound: true};
    try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); if (sv.id && ST.byId(sv.id)) st.id = sv.id; if (sv.sound === false) st.sound = false; if (sv.speed) st.speed = sv.speed; } catch (e) {}
    var q0 = new URLSearchParams(location.search).get("story"); if (q0 && ST.byId(q0)) st.id = q0;
    function saveSt() { try { localStorage.setItem(KEY, JSON.stringify({id: st.id, sound: st.sound, speed: st.speed})); } catch (e) {} }
    function story() { return ST.byId(st.id); }
    function comp() { return ST.compile(story()); }
    var lastWall = 0, lastT = 0, rec = null, baseCache = null;
    var exporting = false;

    function kOf(W, H) { return Math.max(0.3, Math.min(W, H) / 1080); }   // floor: words stay readable on a phone (recordings are >= 1080 tall, so unchanged)
    function storyProj(cam, W, H) {
      var w = Math.min(W, H * 16 / 9);
      return d3.geoMercator().rotate([-cam.c[0], 0]).center([0, cam.c[1]]).scale(w / (cam.s * Math.PI / 180)).translate([W / 2, H * 0.44]).precision(0.3);
    }

    /* ---------- marks ---------- */
    function pinXY(proj, m, k, b) {
      var p = proj(m.at || [0, 0]); if (!p) return null;
      return [p[0] + (m.dx || 0) * k + (b ? b[0] * k : 0), p[1] + (m.dy || 0) * k + (b ? b[1] * k : 0)];
    }
    function geoPts(m) {
      if (m._g) return m._g;
      var dense = [];
      for (var i = 0; i < m.pts.length - 1; i++) {
        var a = m.pts[i], b = m.pts[i + 1], km = ST.dist(a, b), n = Math.max(1, Math.ceil(km / 150));
        var seg = ST.greatArc(a, b, n); if (i) seg.shift(); dense = dense.concat(seg);
      }
      return (m._g = ST.chaikin(dense, m.pts.length > 3 ? 2 : 0));
    }
    function screenPts(proj, gp) { var out = []; gp.forEach(function (p) { var q = proj(p); if (q) out.push(q); }); return out; }
    function polyPart(g, pts, f) {
      if (pts.length < 2) return null;
      var L = ST.lengths(pts), want = L[L.length - 1] * f, tip = null;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) {
        if (L[i] <= want) { g.lineTo(pts[i][0], pts[i][1]); tip = [pts[i][0], pts[i][1], Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; continue; }
        var u = (want - L[i - 1]) / ((L[i] - L[i - 1]) || 1), x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u;
        g.lineTo(x, y); tip = [x, y, Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])]; break;
      }
      return tip;
    }
    /* felt marker: an ink stroke plus a thinner dry crayon pass (max-merged by drawing the crayon only where ink is) */
    function marker(g, k, col, w, dash) {
      g.lineJoin = "round"; g.lineCap = "round";
      if (dash) g.setLineDash([27 * k, 19 * k]);
      if (col === "yellow") { g.strokeStyle = INK; g.lineWidth = (w || 5.5) * k + 2.4 * k; g.stroke(); g.strokeStyle = YEL; g.lineWidth = (w || 5.5) * k; g.stroke(); }
      else { g.strokeStyle = INK; g.lineWidth = Math.max(1.6, (w || 5.5) * k); g.stroke(); g.strokeStyle = "rgba(60,58,64,.55)"; g.lineWidth = Math.max(0.6, (w || 5.5) * k * 0.32); g.stroke(); }
      g.setLineDash([]);
    }
    function arrowHead(g, tip, k, col) {
      var L = 26 * k, a = 0.48;
      g.beginPath(); g.moveTo(tip[0] - Math.cos(tip[2] - a) * L, tip[1] - Math.sin(tip[2] - a) * L); g.lineTo(tip[0], tip[1]); g.lineTo(tip[0] - Math.cos(tip[2] + a) * L, tip[1] - Math.sin(tip[2] + a) * L);
      g.strokeStyle = INK; g.lineWidth = Math.max(1.6, 5.5 * k); g.lineCap = "round"; g.lineJoin = "round"; g.stroke();
    }
    function withPiece(g, xy, m, t, k, fn) { // slap + boil around a centre
      var s = ST.slap(ST.twos(t), m.t); if (!s) return;
      var b = ST.boil(m.seed || 1, t);
      g.save(); g.translate(xy[0] + b[0] * k, xy[1] + b[1] * k); g.rotate(((m.rot || 0) + b[2]) * Math.PI / 180); g.scale(s, s);
      fn(); g.restore();
    }
    function shadowed(g, k, fn) {
      g.save(); g.shadowColor = "rgba(29,28,32,.32)"; g.shadowOffsetX = 5 * k; g.shadowOffsetY = 7 * k; g.shadowBlur = 6 * k; fn(); g.restore();
    }
    function strip(g, text, k, fontPx, bg, fg) { // a paper strip with a typewriter label, centred at 0,0 left edge
      g.font = Math.round(fontPx * k) + "px " + F.elite; spacing(g, Math.round(2.4 * k) + "px");
      var w = g.measureText(text).width + 22 * k, h = fontPx * k * 1.55;
      shadowed(g, k, function () { g.fillStyle = bg; g.fillRect(0, -h / 2, w, h); });
      g.fillStyle = fg; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(text, 11 * k, 1 * k);
      spacing(g, "0px");
      return [w, h];
    }
    function cutout(g, k, drawShape, ghost) {
      shadowed(g, k, function () { drawShape(); g.fillStyle = "#fff"; g.fill(); });
      drawShape(); g.strokeStyle = "#fff"; g.lineWidth = 7 * k; g.lineJoin = "round"; g.stroke();
      drawShape();
      if (ghost) { g.fillStyle = "rgba(241,237,228,.9)"; g.fill(); g.setLineDash([5 * k, 4 * k]); g.strokeStyle = INK; g.lineWidth = Math.max(1, 2 * k); g.stroke(); g.setLineDash([]); return; }
      g.fillStyle = "#8d8a86"; g.fill(); g.save(); g.clip(); g.globalAlpha = 0.34; g.fillStyle = halftonePat(g, k); g.rotate(Math.PI / 4); g.fillRect(-400 * k, -400 * k, 800 * k, 800 * k); g.restore();
      drawShape(); g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.4 * k); g.stroke();
    }
    function planeShape(g, s) { // pointing +x
      return function () {
        g.beginPath();
        g.moveTo(s * 1.0, 0); g.quadraticCurveTo(s * 0.9, -s * 0.09, s * 0.7, -s * 0.1); g.lineTo(s * 0.18, -s * 0.12); g.lineTo(-s * 0.18, -s * 0.78); g.lineTo(-s * 0.34, -s * 0.78); g.lineTo(-s * 0.12, -s * 0.12);
        g.lineTo(-s * 0.7, -s * 0.1); g.lineTo(-s * 0.86, -s * 0.36); g.lineTo(-s * 0.98, -s * 0.36); g.lineTo(-s * 0.9, 0);
        g.lineTo(-s * 0.98, s * 0.36); g.lineTo(-s * 0.86, s * 0.36); g.lineTo(-s * 0.7, s * 0.1); g.lineTo(-s * 0.12, s * 0.12); g.lineTo(-s * 0.34, s * 0.78); g.lineTo(-s * 0.18, s * 0.78); g.lineTo(s * 0.18, s * 0.12);
        g.lineTo(s * 0.7, s * 0.1); g.quadraticCurveTo(s * 0.9, s * 0.09, s * 1.0, 0); g.closePath();
      };
    }
    function drawIcon(g, kind, k, t, seed) {
      var s = 42 * k;
      if (kind === "hurricane") {
        g.save(); g.rotate(-t * 0.9);
        for (var arm = 0; arm < 2; arm++) { g.beginPath(); for (var i = 0; i <= 40; i++) { var a = i / 40 * 4.2 + arm * Math.PI, r = s * 0.15 + i / 40 * s * 1.3; var x = Math.cos(a) * r, y = Math.sin(a) * r; if (!i) g.moveTo(x, y); else g.lineTo(x, y); } g.strokeStyle = INK; g.lineWidth = Math.max(1.5, 5 * k); g.lineCap = "round"; g.stroke(); }
        g.beginPath(); g.arc(0, 0, s * 0.22, 0, 7); g.fillStyle = YEL; g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(1, 2.5 * k); g.stroke();
        g.restore(); return;
      }
      if (kind === "sat") {
        cutout(g, k, function () { g.beginPath(); g.rect(-s * 0.25, -s * 0.25, s * 0.5, s * 0.5); g.rect(-s * 1.1, -s * 0.18, s * 0.7, s * 0.36); g.rect(s * 0.4, -s * 0.18, s * 0.7, s * 0.36); });
        g.beginPath(); for (var c = -2; c <= 2; c++) { g.moveTo(-s * 1.1 + (c + 2.5) * s * 0.14, -s * 0.18); g.lineTo(-s * 1.1 + (c + 2.5) * s * 0.14, s * 0.18); g.moveTo(s * 0.4 + (c + 2.5) * s * 0.14, -s * 0.18); g.lineTo(s * 0.4 + (c + 2.5) * s * 0.14, s * 0.18); }
        g.strokeStyle = INK; g.lineWidth = Math.max(0.6, k); g.stroke(); return;
      }
      if (kind === "doc") {
        var w = s * 1.0, h = s * 1.3;
        shadowed(g, k, function () { g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = BEIGE; g.fill(); });
        g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.6 * k); g.strokeRect(-w / 2, -h / 2, w, h);
        g.beginPath(); for (var l = 0; l < 6; l++) { var ly = -h / 2 + h * (0.2 + l * 0.12); g.moveTo(-w * 0.36, ly); g.lineTo(w * (l === 5 ? 0.05 : 0.36), ly); } g.lineWidth = Math.max(0.6, 1.2 * k); g.stroke();
        return;
      }
      if (kind === "coil") {
        cutout(g, k, function () { g.beginPath(); g.rect(-s * 0.22, -s * 0.5, s * 0.44, s * 1.2); g.moveTo(s * 0.5, -s * 0.5); g.arc(0, -s * 0.62, s * 0.5, 0, Math.PI * 2); g.rect(-s * 0.6, s * 0.7, s * 1.2, s * 0.22); });
        g.beginPath(); for (var w2 = 0; w2 < 7; w2++) { var wy = -s * 0.4 + w2 * s * 0.15; g.moveTo(-s * 0.22, wy); g.lineTo(s * 0.22, wy + s * 0.05); } g.strokeStyle = INK; g.lineWidth = Math.max(0.6, k); g.stroke();
        var r2 = rng((seed || 3) + Math.floor(t * 15)); g.beginPath(); g.moveTo(0, -s * 1.1); for (var z = 0; z < 5; z++) g.lineTo((r2() - 0.5) * s * 0.9, -s * 1.15 - z * s * 0.16); g.strokeStyle = YEL; g.lineWidth = Math.max(1.4, 3.4 * k); g.stroke();
        return;
      }
      if (kind === "balloon") {
        g.beginPath(); g.moveTo(0, s * 0.55); g.quadraticCurveTo(s * 0.2, s * 0.9, 0, s * 1.3); g.strokeStyle = INK; g.lineWidth = Math.max(0.8, 1.4 * k); g.stroke();
        cutout(g, k, function () { g.beginPath(); g.ellipse(0, 0, s * 0.42, s * 0.55, 0, 0, 7); });
        g.beginPath(); g.ellipse(-s * 0.12, -s * 0.18, s * 0.1, s * 0.16, -0.4, 0, 7); g.fillStyle = "rgba(255,255,255,.75)"; g.fill();
        return;
      }
    }
    function wrap(g, text, maxW) {
      var words = text.split(" "), lines = [], cur = "";
      words.forEach(function (w) { var tryL = cur ? cur + " " + w : w; if (g.measureText(tryL).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tryL; });
      if (cur) lines.push(cur);
      return lines;
    }
    var RANSOM = [["700", F.cas], ["400", F.anton], ["400", F.elite]];
    function ransom(g, text, t, t0, k, size, seed) {
      var px = size * k, n = 0, chars = text.split(""), r = rng(seed * 97 + 11);
      var shown = Math.floor(Math.max(0, ST.twos(t) - t0) * ST.FPS / 3.5) + 1;
      var tiles = [], x = 0;
      chars.forEach(function (ch, i) {
        if (ch === " ") { x += px * 0.45; return; }
        var f = RANSOM[i % 3], bgi = Math.floor(r() * 3);
        g.font = f[0] + " " + Math.round(px * (0.82 + r() * 0.3)) + "px " + f[1];
        var w = Math.max(px * 0.62, g.measureText(ch).width + px * 0.24);
        tiles.push({ch: ch, x: x, w: w, font: g.font, bg: [INK, BEIGE, YEL][bgi], fg: bgi === 0 ? BEIGE : INK, rot: (r() - 0.5) * 0.22, dy: (r() - 0.5) * px * 0.14, idx: n++});
        x += w + px * 0.08;
      });
      var off = -x / 2;
      tiles.forEach(function (tl) {
        if (tl.idx >= shown) return;
        var age = Math.floor((ST.twos(t) - t0) * ST.FPS) - tl.idx * 3.5, s = age < 2 ? 1.1 : age < 4 ? 0.98 : 1;
        g.save(); g.translate(off + tl.x + tl.w / 2, tl.dy); g.rotate(tl.rot); g.scale(s, s);
        shadowed(g, k, function () { g.fillStyle = tl.bg; g.fillRect(-tl.w / 2, -px * 0.62, tl.w, px * 1.24); });
        g.font = tl.font; g.fillStyle = tl.fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(tl.ch, 0, px * 0.04);
        g.restore();
      });
      return tiles.length;
    }

    function drawMarks(g, c, t, proj, path, W, H, k) {
      var data = api.data(), marks = c.marks, byRoute = {};
      marks.forEach(function (m) { if (m.k === "route") byRoute[m.id] = m; });
      var on = marks.filter(function (m) { return ST.active(m, t); });
      var order = {route: 1, arc: 1, x: 2, circle: 2, place: 3, icon: 4, mover: 5, tag: 6, note: 7, ransom: 8, title: 9};
      on.sort(function (a, b) { return (order[a.k] || 5) - (order[b.k] || 5); });
      on.forEach(function (m) {
        var tw = ST.twos(t);
        if (m.k === "route" || m.k === "arc") {
          var gp = m.k === "route" ? geoPts(m) : (m._g = m._g || ST.greatArc(m.a, m.b, 48));
          var pts = screenPts(proj, gp), f = ST.reveal(tw, m.t, m.d || 1.2);
          var tip = polyPart(g, pts, f); if (!tip) return;
          if (m.k === "arc") {
            marker(g, k, "ink", 3.6, true);
            if (f >= 1) { var mid = ST.along(pts, 0.5), km = ST.dist(m.a, m.b); withPiece(g, [mid.x, mid.y - 24 * k], {t: m.t + (m.d || 1.2), seed: m.seed}, t, k, function () { var sz = strip(g, "≈ " + ST.fmtKm(km).toLocaleString("en-US") + " KM", k, 22, YEL, INK); }); }
            return;
          }
          marker(g, k, m.col || "ink", m.w ? m.w * 2.2 : 5.5, m.dash);
          if (m.col !== "yellow") arrowHead(g, tip, k);
          if (m.label && f >= 1 && pts.length > 2) {
            var lp = ST.along(pts, m.lp || 0.5);
            withPiece(g, [lp.x + 10 * k, lp.y - 18 * k], {t: m.t + (m.d || 1.2), seed: m.seed + 5}, t, k, function () { strip(g, m.label, k, 20, BEIGE, INK); });
          }
          return;
        }
        if (m.k === "mover") {
          var rt = byRoute[m.route]; if (!rt) return;
          var pp = screenPts(proj, geoPts(rt)), fm = ST.reveal(tw, m.t, m.d || 1.2);
          if (pp.length < 2) return;
          var at = ST.along(pp, fm), bo = ST.boil(m.seed, t);
          g.save(); g.translate(at.x, at.y); g.rotate(at.a + bo[2] * 0.17); // +-4 deg wobble
          cutout(g, k, planeShape(g, Math.max(15, 44 * k)), m.icon === "ghost");
          if (m.icon === "ghost") { g.rotate(-at.a); g.font = "700 " + Math.round(24 * k) + "px " + F.cas; g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", 0, 1 * k); }
          g.restore();
          return;
        }
        if (m.k === "x") {
          var p = proj(m.at); if (!p) return;
          var fx = Math.min(1, Math.max(0, (tw - m.t) * ST.FPS / 6)), L = 20 * k;
          g.beginPath(); g.moveTo(p[0] - L, p[1] - L); g.lineTo(p[0] - L + 2 * L * Math.min(1, fx * 2), p[1] - L + 2 * L * Math.min(1, fx * 2));
          if (fx > 0.5) { var f2 = (fx - 0.5) * 2; g.moveTo(p[0] + L, p[1] - L); g.lineTo(p[0] + L - 2 * L * f2, p[1] - L + 2 * L * f2); }
          g.strokeStyle = INK; g.lineWidth = Math.max(2, 6 * k); g.lineCap = "round"; g.stroke();
          return;
        }
        if (m.k === "circle") {
          var pc = proj(m.at); if (!pc) return;
          var fc = Math.min(1, Math.max(0, (tw - m.t) * ST.FPS / 12)), r = (m.r || 30) * k, bc = ST.boil(m.seed, t);
          g.beginPath(); for (var i = 0; i <= 48 * fc; i++) { var a = -1.2 + i / 48 * 6.6, rr = r * (1 + 0.06 * Math.sin(a * 3 + m.seed)); var x = pc[0] + bc[0] * k + Math.cos(a) * rr * 1.15, y = pc[1] + bc[1] * k + Math.sin(a) * rr; if (!i) g.moveTo(x, y); else g.lineTo(x, y); }
          marker(g, k, "ink", 5);
          return;
        }
        if (m.k === "place") {
          var pl = proj(m.at); if (!pl || pl[0] < -50 || pl[0] > W + 50 || pl[1] < -50 || pl[1] > H + 50) return;
          var s0 = ST.slap(tw, m.t); if (!s0) return;
          g.beginPath(); g.arc(pl[0], pl[1], Math.max(2.5, 6 * k), 0, 7); g.fillStyle = INK; g.fill(); g.strokeStyle = BOARD; g.lineWidth = Math.max(1, 2 * k); g.stroke();
          var fs = Math.round((m.small ? 26 : 32) * k);
          g.font = "400 " + fs + "px " + F.cas; spacing(g, Math.round(fs * 0.18) + "px"); g.textAlign = "center"; g.textBaseline = "middle";
          var ly = pl[1] + ((m.dy || -1) < 0 ? -fs * 0.95 : fs * 1.1), lx = pl[0];
          if (m.dx) { lx = pl[0] + (m.dx > 0 ? 12 * k : -12 * k); ly = pl[1]; g.textAlign = m.dx > 0 ? "left" : "right"; }
          g.lineJoin = "round"; g.strokeStyle = BOARD; g.lineWidth = Math.max(2, 7 * k); g.strokeText(m.name.toUpperCase(), lx, ly); g.fillStyle = INK; g.fillText(m.name.toUpperCase(), lx, ly);
          spacing(g, "0px");
          return;
        }
        if (m.k === "icon") {
          var pi = pinXY(proj, m, k); if (!pi) return;
          withPiece(g, pi, m, t, k, function () { drawIcon(g, m.icon, k, t, m.seed); });
          return;
        }
        if (m.k === "tag") {
          var pt = proj(m.at); if (!pt) return;
          var tx = pt[0] + (m.dx || 0) * k, ty = pt[1] + (m.dy || 0) * k;
          if (ST.slap(tw, m.t)) { g.beginPath(); g.moveTo(pt[0], pt[1]); g.lineTo(tx + 6 * k, ty); g.strokeStyle = "rgba(29,28,32,.7)"; g.lineWidth = Math.max(0.8, 1.6 * k); g.stroke(); }
          withPiece(g, [tx, ty], m, t, k, function () { strip(g, m.text, k, 24, YEL, INK); });
          return;
        }
        if (m.k === "note") {
          var pn = pinXY(proj, m, k); if (!pn) return;
          var txt = ST.typed(m.text.toLowerCase(), tw, m.t, 1.3 * ST.FPS); if (!txt) return;
          var b = ST.boil(m.seed, t);
          g.save(); g.translate(pn[0] + b[0] * k, pn[1] + b[1] * k); g.rotate(((m.rot || 0) + b[2]) * Math.PI / 180);
          g.font = Math.round(60 * k) + "px " + F.mark; g.textAlign = "left"; g.textBaseline = "middle";
          g.lineJoin = "round"; g.strokeStyle = BOARD; g.lineWidth = Math.max(2, 8 * k); g.strokeText(txt, 0, 0); g.fillStyle = INK; g.fillText(txt, 0, 0);
          g.restore();
          return;
        }
        if (m.k === "ransom") {
          var pr = pinXY(proj, m, k); if (!pr) return;
          var bb = ST.boil(m.seed, t);
          g.save(); g.translate(Math.max(60 * k, Math.min(W - 60 * k, pr[0])) + bb[0] * k, Math.max(70 * k, Math.min(H - 150 * k, pr[1])) + bb[1] * k);
          var maxW = W * 0.86, guess = (m.size || 56) * k * 0.78 * m.text.length;
          var sz = guess > maxW ? (m.size || 56) * maxW / guess : (m.size || 56);
          ransom(g, m.text, t, m.t, k, sz, m.seed);
          g.restore();
          return;
        }
        if (m.k === "title") titleCard(g, m, t, k, W);
      });
      // featured regions are drawn by the base, see featuredAt()
    }
    function titleCard(g, m, t, k, W) {
      var s0 = ST.slap(ST.twos(t), m.t); if (!s0) return;
      var fs = 58 * k, w = Math.min(560 * k, W * 0.6), lines = m.lines, h = (lines.length * fs * 1.22) + 64 * k;
      var b = ST.boil(m.seed, t);
      g.save(); g.translate(30 * k + b[0] * k, 44 * k + b[1] * k); g.rotate((-1.2 + b[2]) * Math.PI / 180); g.scale(s0, s0);
      shadowed(g, k, function () { g.fillStyle = BEIGE; g.fillRect(0, 0, w, h); });
      g.strokeStyle = "rgba(29,28,32,.5)"; g.lineWidth = Math.max(0.8, 1.4 * k); g.strokeRect(8 * k, 8 * k, w - 16 * k, h - 16 * k);
      var typed = Math.max(0, ST.twos(t) - m.t) * ST.FPS, used = 0;
      g.fillStyle = INK; g.textAlign = "left"; g.textBaseline = "alphabetic";
      lines.forEach(function (ln, i) {
        var size = i ? fs : fs * 0.62;
        g.font = (i ? "700 " : "italic 400 ") + Math.round(size) + "px " + F.cas;
        var maxw = w - 44 * k, sc = Math.min(1, maxw / Math.max(1, g.measureText(ln).width));
        g.font = (i ? "700 " : "italic 400 ") + Math.round(size * sc) + "px " + F.cas;
        var part = ln.slice(0, Math.max(0, Math.min(ln.length, Math.floor(typed - used)))); used += ln.length;
        g.fillText(part, 22 * k, 30 * k + (i ? fs * 0.62 * 1.2 + fs * 1.1 * i : fs * 0.62));
      });
      g.translate(w - 118 * k, 2 * k); g.rotate(2 * Math.PI / 180);
      strip(g, story().fig, k, 22, YEL, INK);
      g.restore();
    }
    function sheet(g, sh, t, k, W, H) {
      var s0 = ST.slap(ST.twos(t), sh.t); if (!s0) return;
      var fs = 40 * k, maxW = Math.min(W * 0.82, 1300 * k);
      g.font = "700 " + Math.round(fs) + "px " + F.cas;
      var lines = wrap(g, sh.text, maxW - 50 * k), w = 0;
      lines.forEach(function (l) { w = Math.max(w, g.measureText(l).width); });
      w += 56 * k; var h = lines.length * fs * 1.28 + 34 * k;
      var b = ST.boil(sh.beat * 5 + 2, t);
      g.save(); g.translate(W / 2 + b[0] * k, H - h / 2 - 26 * k + b[1] * k); g.rotate((0.5 * (sh.beat % 2 ? -1 : 1) + b[2]) * Math.PI / 180); g.scale(s0, s0);
      shadowed(g, k, function () { g.fillStyle = BEIGE; g.fillRect(-w / 2, -h / 2, w, h); });
      g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = INK;
      lines.forEach(function (l, i) {
        var y = -h / 2 + 17 * k + fs * 1.28 * (i + 0.5), x0 = -w / 2 + 28 * k;
        if (sh.hl) {
          var idx = l.toLowerCase().indexOf(sh.hl.toLowerCase());
          if (idx >= 0) { var a = g.measureText(l.slice(0, idx)).width, ww = g.measureText(l.slice(idx, idx + sh.hl.length)).width; g.save(); g.globalCompositeOperation = "multiply"; g.fillStyle = YEL; g.fillRect(x0 + a - 4 * k, y - fs * 0.42, ww + 8 * k, fs * 0.84); g.restore(); g.fillStyle = INK; }
        }
        g.fillText(l, x0, y);
      });
      g.restore();
    }
    function featuredAt(c, t) {
      var out = [], data = api.data();
      c.marks.forEach(function (m) {
        if (m.k !== "region" || !ST.active(m, t)) return;
        var p = Math.min(1, Math.max(0, (ST.twos(t) - m.t) * ST.FPS / 16));
        m.ids.forEach(function (a3) { var f = api.byA3(a3); if (f) out.push({f: f, p: p}); });
      });
      return out;
    }

    /* ---------- one frame ---------- */
    function drawStory(g, W, H, DPR, t) {
      var data = api.data(); if (!data) return;
      var c = comp(), k = kOf(W, H), cam = ST.camAt(c, ST.twos(t)), proj = storyProj(cam, W, H), path = d3.geoPath(proj, g);
      var feat = featuredAt(c, t), moving = ST.moving(c, ST.twos(t));
      var key = [cam.c[0].toFixed(4), cam.c[1].toFixed(4), cam.s.toFixed(4), W, H, DPR].join("|"), featKey = feat.map(function (f) { return f.f.id + ":" + f.p.toFixed(2); }).join(",");
      if (!baseCache || baseCache.key !== key || baseCache.feat !== featKey) {
        var bc = baseCache && baseCache.c.width === Math.round(W * DPR) && baseCache.c.height === Math.round(H * DPR) ? baseCache.c : mk(W * DPR, H * DPR);
        var bg = bc.getContext("2d"); bg.setTransform(DPR, 0, 0, DPR, 0, 0);
        var bpath = d3.geoPath(proj, bg);
        engrave({g: bg, W: W, H: H, DPR: DPR, k: k, path: bpath, proj: proj, lite: cam.s > 26 || (moving && cam.s > 6), featured: feat});
        var s = story();
        if (s.rose) { var rp = proj(s.rose); if (rp && rp[0] > 60 * k && rp[0] < W - 60 * k && rp[1] > 60 * k && rp[1] < H - 60 * k) rose(bg, rp[0], rp[1], Math.max(26, 64 * k), k); }
        (s.oceans || []).forEach(function (o) {
          var op = proj([o[1], o[2]]); if (!op || op[0] < 0 || op[0] > W || op[1] < 0 || op[1] > H) return;
          var fs = Math.round(34 * k); bg.font = "italic 400 " + fs + "px " + F.cas; spacing(bg, Math.round(fs * 0.3) + "px"); bg.textAlign = "center"; bg.textBaseline = "middle";
          bg.strokeStyle = BOARD; bg.lineWidth = Math.max(2, 8 * k); bg.lineJoin = "round"; bg.strokeText(o[0].toUpperCase(), op[0], op[1]); bg.fillStyle = INK; bg.fillText(o[0].toUpperCase(), op[0], op[1]); spacing(bg, "0px");
        });
        baseCache = {key: key, feat: featKey, c: bc};
      }
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(baseCache.c, 0, 0);
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      drawMarks(g, c, t, proj, path, W, H, k);
      c.sheets.forEach(function (sh) { if (t >= sh.t && t < sh.t1) sheet(g, sh, t, k, W, H); });
      // paper texture multiplied over every frame, plus dust swapped every 8 frames
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "multiply"; g.drawImage(paperTex(Math.round(W * DPR), Math.round(H * DPR)), 0, 0); g.globalCompositeOperation = "source-over";
      var dr = rng(1 + Math.floor(t * ST.FPS / 8)); g.fillStyle = "rgba(29,28,32,.35)";
      for (var i = 0; i < 14; i++) { g.beginPath(); g.arc(dr() * W * DPR, dr() * H * DPR, (0.4 + dr() * 1.2) * DPR * Math.max(0.6, k * 1.5), 0, 7); g.fill(); }
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    /* ---------- sound (synthesised: slap, marker scratch, typewriter ticks, scribble, whoosh) ---------- */
    var AC = null, master = null, noise = null, recDest = null;
    function audio() {
      if (AC) return AC;
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      AC = new C(); master = AC.createGain(); master.gain.value = 0.32; master.connect(AC.destination);
      try { var keep = AC.createConstantSource(); keep.offset.value = 0; keep.connect(master); keep.start(); } catch (e) {} // keeps the recorded sound track ticking during silences
      noise = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return AC;
    }
    function burst(kind, when) {
      if (!st.sound || !AC) return;
      var t0 = AC.currentTime + (when || 0), src = AC.createBufferSource(), f = AC.createBiquadFilter(), gn = AC.createGain();
      src.buffer = noise; src.loop = true; src.connect(f); f.connect(gn); gn.connect(master);
      var dur = 0.08;
      if (kind === "slap") { f.type = "lowpass"; f.frequency.value = 1400; gn.gain.setValueAtTime(0.9, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09); dur = 0.1; }
      else if (kind === "tick") { f.type = "bandpass"; f.frequency.value = 3200; f.Q.value = 3; gn.gain.setValueAtTime(0.35, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.025); dur = 0.03; }
      else if (kind === "scratch") { f.type = "bandpass"; f.frequency.value = 2400; f.Q.value = 1.2; gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(0.28, t0 + 0.04); gn.gain.linearRampToValueAtTime(0.22, t0 + 0.32); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42); dur = 0.45; }
      else if (kind === "whoosh") { f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(300, t0); f.frequency.exponentialRampToValueAtTime(1800, t0 + 0.5); gn.gain.setValueAtTime(0.0001, t0); gn.gain.linearRampToValueAtTime(0.4, t0 + 0.25); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6); dur = 0.65; }
      src.start(t0); src.stop(t0 + dur + 0.02);
    }
    var lastHit = {};
    function sounds(c, a, b) {
      if (!st.sound || !AC || b <= a || b - a > 0.5) return;
      function hit(kind) { if (lastHit[kind] != null && Math.abs(b - lastHit[kind]) < 0.1) return; lastHit[kind] = b; burst(kind); }   // abs: after a story switch / seek back the clock is below the last hit (that silenced every sound)
      c.cams.forEach(function (cm, i) { if (i && cm.t > a && cm.t <= b) hit("whoosh"); });
      c.sheets.forEach(function (sh) { if (sh.t > a && sh.t <= b) hit("slap"); });
      c.marks.forEach(function (m) {
        if (m.t > a && m.t <= b) hit({route: "scratch", arc: "scratch", x: "scratch", circle: "scratch", region: "scratch", note: "scratch"}[m.k] || "slap");
        if (m.k === "title" && b > m.t && b < m.t + 1.6 && Math.floor(b * 15) !== Math.floor(a * 15)) hit("tick");
        if (m.k === "ransom") { var n = m.text.replace(/ /g, "").length, i0 = Math.floor((a - m.t) * ST.FPS / 3.5), i1 = Math.floor((b - m.t) * ST.FPS / 3.5); if (i1 > i0 && i1 >= 0 && i1 < n) hit("slap"); }
      });
    }

    /* ---------- player ---------- */
    function fmt(s) { s = Math.max(0, s); return Math.floor(s / 60) + ":" + ("0" + Math.floor(s % 60)).slice(-2); }
    function sync() {
      var c = comp(), sc = $("mp-sscrub"), tm = $("mp-stime");
      if (sc && document.activeElement !== sc) sc.value = Math.round(st.T / c.dur * 1000);
      if (tm) tm.textContent = fmt(st.T) + " / " + fmt(c.dur);
      if (rec && !rec.cancelled) $("mp-srecst").textContent = "Recording " + fmt(st.T) + " / " + fmt(c.dur) + "…";
      var lab = st.playing ? "❚❚" : "▶";
      if ($("mp-splay")) { $("mp-splay").textContent = lab; $("mp-splay").setAttribute("aria-label", st.playing ? "Pause" : "Play"); }
      if ($("mp-splay2")) $("mp-splay2").textContent = st.playing ? "❚❚ Pause" : (st.T >= c.dur - 0.01 ? "↺ Play again" : "▶ Play");
      var cur = -1; c.sheets.forEach(function (sh, i) { if (st.T >= sh.t - 0.25) cur = i; });
      api.qa("#mp-sbeats li").forEach(function (li, i) { li.classList.toggle("on", i === cur); });
    }
    function play() {
      var c = comp();
      if (st.T >= c.dur - 0.01) st.T = 0;
      st.playing = true; lastWall = 0; lastT = st.T;
      if (audio() && AC.state === "suspended") AC.resume();
      loadFonts().then(api.redraw);
      sync(); api.redraw();
    }
    function pause() { st.playing = false; sync(); api.redraw(); }
    function toggle() { if (st.playing) pause(); else play(); }
    function seek(T) { lastHit = {}; st.T = Math.max(0, Math.min(comp().dur, T)); lastT = st.T; sync(); api.redraw(); }
    function tick(now) {
      if (!st.playing) return false;
      if (lastWall) {
        var dt = Math.min(0.25, (now - lastWall) / 1000), sp = rec ? 1 : st.speed;
        var prev = st.T; st.T = Math.min(comp().dur, st.T + dt * sp);
        sounds(comp(), prev, st.T);
      }
      lastWall = now;
      if (st.T >= comp().dur) { st.playing = false; if (rec) finishRec(); }
      if (Math.floor(st.T * 4) !== Math.floor(lastT * 4) || !st.playing) sync();
      lastT = st.T;
      return true;
    }

    /* ---------- export WebM (canvas captureStream + MediaRecorder) ---------- */
    var SIZES = {"720": [1280, 720], "1080": [1920, 1080], "sq": [1080, 1080], "vert": [1080, 1920]};
    function pickType() {
      if (!window.MediaRecorder) return null;
      var c = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1,mp4a", "video/mp4"];
      for (var i = 0; i < c.length; i++) if (!MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(c[i])) return c[i];
      return "";
    }
    function startRec() {
      var cv = api.canvas();
      if (!cv.captureStream || pickType() === null) { api.toast("This browser can't record the map. Try Chrome, Edge, Brave or Firefox on a computer."); return; }
      var size = SIZES[$("mp-ssize").value] || SIZES["1080"];
      $("mp-srec").disabled = true; $("mp-srecst").textContent = "Loading fonts…";
      var ready = st.sound && audio() ? AC.resume().catch(function () {}) : Promise.resolve();
      Promise.all([loadFonts(), ready]).then(function () {
        exporting = true; baseCache = null;
        api.setSize(size[0], size[1]);
        var type = pickType(), stream = cv.captureStream(30);
        if (st.sound && audio() && AC.state === "running") { recDest = AC.createMediaStreamDestination(); master.connect(recDest); recDest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); }); }
        var chunks = [], mr;
        try { mr = new MediaRecorder(stream, type ? {mimeType: type, videoBitsPerSecond: size[0] * size[1] > 1.5e6 ? 10e6 : 6e6} : {}); }
        catch (e) { exporting = false; api.resize(); $("mp-srec").disabled = false; $("mp-srecst").textContent = ""; api.toast("Recording could not start: " + e.message); return; }
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          if (recDest) { try { master.disconnect(recDest); } catch (e) {} recDest = null; }
          stream.getTracks().forEach(function (tr) { tr.stop(); });
          var cancelled = rec && rec.cancelled; rec = null; exporting = false; baseCache = null; api.resize();
          $("mp-srec").disabled = false; $("mp-srec").textContent = "⏺ Record video"; $("mp-scancel").hidden = true;
          if (cancelled) { $("mp-srecst").textContent = "Recording cancelled."; return; }
          var mime = (type || "video/webm").split(";")[0], ext = mime.indexOf("mp4") >= 0 ? "mp4" : "webm";
          var blob = new Blob(chunks, {type: mime}), a = document.createElement("a");
          a.href = URL.createObjectURL(blob); a.download = "mes-map-story-" + st.id + "-" + size[0] + "x" + size[1] + "." + ext;
          document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
          $("mp-srecst").textContent = "Saved " + a.download + " (" + (blob.size / 1048576).toFixed(1) + " MB).";
        };
        rec = {mr: mr, cancelled: false};
        st.T = 0; lastT = 0; mr.start(1000);
        $("mp-srec").textContent = "⏺ Recording…"; $("mp-scancel").hidden = false;
        setTimeout(play, 250);
      });
    }
    function finishRec() { if (!rec) return; var r = rec; setTimeout(function () { if (r.mr.state !== "inactive") r.mr.stop(); }, 600); }
    function cancelRec() { if (!rec) return; rec.cancelled = true; st.playing = false; rec.mr.stop(); }

    /* ---------- UI ---------- */
    function renderCards() {
      var box = $("mp-scards"); if (!box) return;
      box.innerHTML = ST.STORIES.map(function (s) {
        var c = ST.compile(s);
        return "<button type='button' class='mp-scard' data-s='" + s.id + "' aria-pressed='" + (s.id === st.id) + "'><span class='mp-sfig'>" + api.esc(s.fig) + "</span><b>" + api.esc(s.title) + "</b><small>" + api.esc(s.sub) + " · " + fmt(c.dur) + "</small></button>";
      }).join("");
      api.qa("[data-s]", box).forEach(function (b) { b.onclick = function () { choose(b.dataset.s); }; });
    }
    function renderBeats() {
      var ol = $("mp-sbeats"); if (!ol) return;
      var c = comp();
      ol.innerHTML = c.sheets.map(function (sh, i) { return "<li><button type='button' data-t='" + sh.t.toFixed(2) + "'><span>" + fmt(sh.t) + "</span>" + api.esc(sh.text) + "</button></li>"; }).join("");
      api.qa("[data-t]", ol).forEach(function (b) { b.onclick = function () { seek(+b.dataset.t - 0.15); if (!st.playing) play(); }; });
    }
    function choose(id) {
      if (rec) return;
      st.id = id; st.T = 0; st.playing = false; baseCache = null; lastHit = {}; saveSt();
      renderCards(); renderBeats(); sync(); api.redraw();
    }
    function initUI() {
      renderCards(); renderBeats();
      $("mp-splay").onclick = toggle; $("mp-splay2").onclick = toggle;
      $("mp-srestart").onclick = function () { seek(0); play(); };
      var sc = $("mp-sscrub");
      sc.oninput = function () { seek(+sc.value / 1000 * comp().dur); };
      var ss = $("mp-ssound"); ss.checked = st.sound; ss.onchange = function () { st.sound = ss.checked; saveSt(); };
      /* speed: one select under the map and one in the on-map player bar (also in Fill window), kept in step */
      var sps = [$("mp-sspeed"), $("mp-sspeed2")].filter(Boolean);
      sps.forEach(function (sp) { sp.value = String(st.speed); sp.onchange = function () { st.speed = +sp.value; sps.forEach(function (o) { o.value = sp.value; }); saveSt(); }; });
      $("mp-srec").onclick = startRec; $("mp-scancel").onclick = cancelRec;
      if (!HTMLCanvasElement.prototype.captureStream || !window.MediaRecorder) { $("mp-srec").disabled = true; $("mp-srecst").textContent = "Video recording needs Chrome, Edge, Brave or Firefox on a computer."; }
      document.addEventListener("keydown", function (e) {
        if (api.tab() !== "stories" || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target || {}).tagName || "")) return;
        if (e.key === " " || e.key === "k") { e.preventDefault(); toggle(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); seek(st.T - 5); } else if (e.key === "ArrowRight") { e.preventDefault(); seek(st.T + 5); }
        else if (e.key === "Home") seek(0);
      });
      sync();
    }

    return {
      engrave: engrave, rose: rose, fonts: loadFonts, F: F, INK: INK, BOARD: BOARD, YEL: YEL,
      draw: function (g, W, H, DPR) { drawStory(g, W, H, DPR, st.T); },
      tick: tick, toggle: toggle, play: play, pause: pause, seek: seek, init: initUI, choose: choose,
      enter: function () { loadFonts().then(function () { baseCache = null; api.redraw(); }); sync(); },
      leave: function () { if (rec) cancelRec(); pause(); },
      get exporting() { return exporting; }, get state() { return st; }, get rec() { return rec; }, comp: comp
    };
  };
})();
