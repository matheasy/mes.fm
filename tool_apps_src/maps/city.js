/* MES Maps, 3D city tab (2026-12-22): any place on Earth in 3D from open map tiles. three.js 0.170 (MIT) loaded on first use.
   Pure parts: city-lib.js (MESCity). Tile readers: buildings.js (MESBld). Started by app.js: window.MESMapCity(api).
   Data: OpenFreeMap tiles (streets, water, parks, spare buildings), Overture Maps (buildings with recorded heights, single trees),
   AWS Terrain Tiles (ground height), Photon by komoot (place search). All keyless and free to use on a page with ads. */
window.MESMapCity = function (api) {
  "use strict";
  var C = window.MESCity, B = window.MESBld, $ = api.$, esc = api.esc, box = $("mpc"), root = $("mp");
  var D2R = Math.PI / 180, KEY = "mes-maps:city", N8 = 8, GRID = 10;
  var T3 = null, renderer = null, scene, cam, sunL, hemi, sky, farPlane, bMat, tMat, treeGeo, cv = null;
  var coarse = !!(window.matchMedia && matchMedia("(pointer:coarse)").matches), small = coarse || Math.min(screen.width, screen.height) < 600;
  var Q = {   // R = metres loaded round you, dpr = sharpest pixels, tex = ground picture sizes (near, middle, far), sh = shadow map
    low: {R: 650, dpr: 1.25, tex: [512, 256, 128], sh: 1024, tiles: 8, ms: 7}, mid: {R: 1000, dpr: 1.6, tex: [1024, 512, 128], sh: 1536, tiles: 14, ms: 8},
    high: {R: 1800, dpr: 2, tex: [1024, 512, 256], sh: 2048, tiles: 30, ms: 10}, max: {R: 3000, dpr: 2, tex: [2048, 512, 256], sh: 4096, tiles: 60, ms: 12}};
  var O = {q: small ? "mid" : "high", col: "real", shadow: true, terrain: true, trees: !small, names: true, hour: 13.5, last: null, bare: false};
  try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); for (var k in sv) if (k in O) O[k] = sv[k]; if (!Q[O.q]) O.q = "mid"; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(O)); } catch (e) {} }
  // name, latitude, longitude of the point looked at, heading, distance
  var CITIES = [["New York", 40.7075, -74.0113, 28, 1100], ["Paris", 48.8584, 2.2945, 318, 620], ["London", 51.5138, -0.0817, 330, 900], ["Vancouver", 49.2855, -123.1175, 215, 900],
    ["Chicago", 41.8819, -87.6278, 250, 1100], ["Toronto", 43.6455, -79.3815, 330, 1000], ["Dubai", 25.1972, 55.2744, 330, 1100], ["Hong Kong", 22.2822, 114.1588, 195, 1000],
    ["Tokyo", 35.6897, 139.6922, 290, 900], ["Singapore", 1.2835, 103.8520, 280, 900], ["Sydney", -33.8640, 151.2090, 195, 1000], ["Rome", 41.8902, 12.4922, 120, 420],
    ["Barcelona", 41.4036, 2.1744, 315, 520], ["Berlin", 52.5208, 13.4094, 60, 600], ["Mexico City", 19.4339, -99.1406, 60, 700], ["Rio de Janeiro", -22.9068, -43.1780, 200, 900],
    ["São Paulo", -23.5614, -46.6559, 320, 900], ["Lagos", 6.4535, 3.3925, 20, 800], ["Cape Town", -33.9211, 18.4231, 200, 900], ["Sofia", 42.6977, 23.3219, 200, 800]];

  /* ---------------- state ---------------- */
  var F = null, on = false, ready = false, gen = 0;       // gen = which place the loaded pieces belong to
  var P = {x: 0, y: 200, z: 0, hd: 0, pitch: -20}, mode = "orbit", tgt = {x: 0, y: 0, z: 0, d: 600};
  var tiles = new Map(), elev = new Map(), trees = new Map(), pcs = new Map(), list = [], lastList = null, inflight = 0, seaClamp = true, e0 = 0;
  var hMemo = new Map(), dirty = true, raf = 0, lastT = 0, keys = {}, joy = [0, 0], lift = 0, fly = null, dayPlay = false, wantWalk = false;
  var date = new Date(), md = [date.getMonth() + 1, date.getDate()], place = "", W = 800, H = 500, dprCut = 1, slow = [], errBld = "", errBase = "", shadowAt = null, vel = [0, 0, 0];
  function q() { return Q[O.q]; }

  /* ---------------- small helpers ---------------- */
  function len(m) { return api.unit() === "km" ? (m < 10 ? m.toFixed(1) : m < 1000 ? Math.round(m) : (m / 1000).toFixed(1) + " k") + (m < 1000 ? " m" : "m") : Math.round(m * 3.28084).toLocaleString("en-US") + " ft"; }
  function fwd() { var h = P.hd * D2R, p = P.pitch * D2R; return [Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p)]; }
  function wake() { dirty = true; if (on && !raf) raf = requestAnimationFrame(tick); }
  function say(t) { var e = $("mpc-load"); if (e.textContent !== t) e.textContent = t; e.hidden = !t; }
  function lin(c) { return new T3.Color().setRGB(c[0], c[1], c[2], T3.SRGBColorSpace); }

  /* ---------------- three.js scene ---------------- */
  function loadThree() {
    if (T3) return Promise.resolve();
    say("Loading the 3D engine…");
    return import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js").catch(function () { return import("https://unpkg.com/three@0.170.0/build/three.module.min.js"); }).then(function (m) { T3 = m; initScene(); });
  }
  var uni = {uNight: {value: 0}, uWin: {value: 1}};
  function initScene() {
    cv = $("mpc-cv");
    renderer = new T3.WebGLRenderer({canvas: cv, antialias: true, powerPreference: "high-performance"});
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    scene = new T3.Scene(); scene.fog = new T3.Fog(0xffffff, 100, 2000);
    cam = new T3.PerspectiveCamera(60, 1.6, 0.5, 9000); cam.rotation.order = "YXZ";
    hemi = new T3.HemisphereLight(0xffffff, 0xb8b0a0, 1.6); scene.add(hemi);
    sunL = new T3.DirectionalLight(0xffffff, 3); scene.add(sunL); scene.add(sunL.target);
    sunL.shadow.bias = -0.0006; sunL.shadow.normalBias = 0.6;
    sky = new T3.Mesh(new T3.SphereGeometry(1, 32, 16), new T3.ShaderMaterial({side: T3.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {top: {value: new T3.Vector3()}, hor: {value: new T3.Vector3()}, sun: {value: new T3.Vector3()}, sc: {value: new T3.Vector3()}, day: {value: 1}},
      vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec3 d; uniform vec3 top, hor, sun, sc; uniform float day; void main(){ vec3 v = normalize(d); float h = max(v.y, 0.0); vec3 c = mix(hor, top, pow(smoothstep(0.0, 0.75, h), 0.6)); float s = max(dot(v, sun), 0.0); c += sc * (pow(s, 1200.0) * 1.2 + pow(s, 24.0) * 0.16) * day; gl_FragColor = vec4(c, 1.0); }"}));
    sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
    farPlane = new T3.Mesh(new T3.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new T3.MeshLambertMaterial({color: 0xcfcabd})); scene.add(farPlane);
    // walls: windows are drawn by the shader from (columns, floors) along each wall, so they cost no memory
    bMat = new T3.MeshLambertMaterial({vertexColors: true});
    bMat.onBeforeCompile = function (s) {
      s.uniforms.uNight = uni.uNight; s.uniforms.uWin = uni.uWin;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 win; varying vec3 vWin;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWin = win;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWin; uniform float uNight, uWin; float mesH(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n vec3 mesGlow = vec3(0.0); if (vWin.z > -0.5 && uWin > 0.5) { vec2 g = vWin.xy, c = fract(g), w = fwidth(g); float hi = step(1.9, vWin.z); vec2 lo2 = mix(vec2(0.24, 0.26), vec2(0.07, 0.14), hi), up2 = mix(vec2(0.76, 0.80), vec2(0.93, 0.92), hi);" +
          " vec2 e = max(w, vec2(0.015)); vec2 m2 = smoothstep(lo2 - e, lo2 + e, c) * (1.0 - smoothstep(up2 - e, up2 + e, c)); float near = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y)); float area = (up2.x - lo2.x) * (up2.y - lo2.y);" +
          " float on = step(0.0, g.y) * mix(area, m2.x * m2.y, near); vec3 glass = mix(vec3(0.06, 0.085, 0.11), vec3(0.10, 0.17, 0.24), hi); diffuseColor.rgb = mix(diffuseColor.rgb, glass, on * 0.8);" +
          " float lit = step(0.62, mesH(floor(g) + floor(vWin.z * 977.0))); mesGlow = vec3(1.0, 0.72, 0.38) * on * mix(0.38, lit, near) * uNight; }")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += mesGlow * 0.8;");
    };
    tMat = new T3.MeshLambertMaterial({vertexColors: true});
    treeGeo = (function () {
      var a = new T3.CylinderGeometry(0.028, 0.04, 0.4, 5, 1, true).translate(0, 0.2, 0).toNonIndexed(), b = new T3.IcosahedronGeometry(0.34, 1).scale(1, 1.1, 1).translate(0, 0.63, 0);
      var g = new T3.BufferGeometry(), n = a.attributes.position.count + b.attributes.position.count, col = new Float32Array(n * 3);
      ["position", "normal"].forEach(function (k) { var A = new Float32Array(n * 3); A.set(a.attributes[k].array); A.set(b.attributes[k].array, a.attributes.position.count * 3); g.setAttribute(k, new T3.BufferAttribute(A, 3)); });
      for (var i = 0; i < n; i++) { var t = i < a.attributes.position.count ? [0.12, 0.07, 0.04] : [1, 1, 1]; col.set(t, i * 3); }
      g.setAttribute("color", new T3.BufferAttribute(col, 3)); return g;
    })();
    cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); say("The graphics card was reset. Press a city or Go to load the place again."); });
    cv.addEventListener("webglcontextrestored", function () { say(""); drop(); relist(true); });
  }

  /* ---------------- light ---------------- */
  function light() {
    if (!T3 || !F) return;
    var s = C.sun(F.lat0, C.decl(md[0], md[1]), O.hour), L = C.light(s.alt), a = s.alt * D2R, z = s.az * D2R;
    var dir = [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)];
    light.dir = dir.slice(); if (dir[1] < 0.12) { dir[1] = 0.12 + Math.max(0, -dir[1]) * 0.6; }   // never lights from below
    var l = Math.hypot(dir[0], dir[1], dir[2]); light.v = dir.map(function (v) { return v / l; });
    sunL.color.copy(lin(L.sun)); sunL.intensity = L.sunI; hemi.intensity = L.amb;
    hemi.color.copy(lin([0.6 + L.top[0] * 0.4, 0.68 + L.top[1] * 0.32, 0.8 + L.top[2] * 0.2])); hemi.groundColor.copy(lin([0.62, 0.58, 0.52]));
    scene.fog.color.copy(lin(L.hor)); uni.uNight.value = L.night;
    var u = sky.material.uniforms; u.top.value.fromArray(L.top); u.hor.value.fromArray(L.hor); u.sun.value.fromArray(light.dir); u.sc.value.fromArray(L.sun); u.day.value = s.alt > -4 ? 1 : 0;
    sunL.castShadow = O.shadow && s.alt > 0.5; shadowAt = null;
    $("mpc-hour").value = O.hour; $("mpc-hourv").textContent = (s.alt > 0 ? "☀️ " : "🌙 ") + C.clock(O.hour); $("mpc-hour").setAttribute("aria-valuetext", C.clock(O.hour) + ", sun " + Math.round(s.alt) + "° high");
    wake();
  }
  function shadows() {
    if (!sunL.castShadow) { if (shadowAt !== "off") { shadowAt = "off"; renderer.shadowMap.needsUpdate = true; } return; }
    var up = P.y - ground(P.x, P.z), r = Math.max(130, Math.min(q().R * 0.6, mode === "orbit" ? tgt.d * 1.1 : up * 2.2 + 130)), f = fwd(), m = Math.hypot(f[0], f[2]) || 1;
    var ah = mode === "orbit" ? null : r * 0.55, x = ah == null ? tgt.x : P.x + f[0] / m * ah, z = ah == null ? tgt.z : P.z + f[2] / m * ah;
    if (shadowAt && shadowAt !== "off" && Math.hypot(shadowAt[0] - x, shadowAt[1] - z) < r * 0.14 && Math.abs(shadowAt[2] - r) < r * 0.2 && !shadowAt[3]) return;
    shadowAt = [x, z, r, 0];
    var y = ground(x, z), s = sunL.shadow, c = s.camera, sz = q().sh, d = 1400;
    if (s.mapSize.x !== sz) { s.mapSize.set(sz, sz); if (s.map) { s.map.dispose(); s.map = null; } }
    sunL.target.position.set(x, y, z); sunL.position.set(x + light.v[0] * d, y + light.v[1] * d, z + light.v[2] * d); sunL.target.updateMatrixWorld();
    c.left = c.bottom = -r; c.right = c.top = r; c.near = 10; c.far = d * 2; c.updateProjectionMatrix();
    s.normalBias = Math.max(0.15, r / sz * 1.6);
    renderer.shadowMap.needsUpdate = true;
  }

  /* ---------------- ground height ---------------- */
  function rawH(x, z) {
    var t = F.toTile(x, z, 12), n = 4096, fx = t[0] * 256 - 0.5, fy = t[1] * 256 - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
    function g(i, j) { var tx = ((Math.floor(i / 256) % n) + n) % n, ty = Math.floor(j / 256), e = elev.get(tx + "/" + ty); if (!e || !e.h) return e0; var v = e.h[(j - ty * 256) * 256 + (((i % 256) + 256) % 256)]; return seaClamp && v < 0 ? 0 : v; }
    return (g(ix, iy) * (1 - ax) + g(ix + 1, iy) * ax) * (1 - ay) + (g(ix, iy + 1) * (1 - ax) + g(ix + 1, iy + 1) * ax) * ay;
  }
  // height of one crossing of the ground net (the same net the ground picture is stretched over)
  function node(i, j) {
    var k = i * 2097152 + j, v = hMemo.get(k);
    if (v === undefined) { var T = F.tile(14, i / (N8 * GRID), j / (N8 * GRID)); v = C.smooth(rawH, T.x, T.z, 70) - e0; if (hMemo.size > 250000) hMemo.clear(); hMemo.set(k, v); }
    return v;
  }
  function ground(x, z) {
    if (!O.terrain || !F) return 0;
    var t = F.toTile(x, z, 14), n = N8 * GRID, a = t[0] * n, b = t[1] * n, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
    return (node(i, j) * (1 - u) + node(i + 1, j) * u) * (1 - v) + (node(i, j + 1) * (1 - u) + node(i + 1, j + 1) * u) * v;
  }
  function elevTile(tx, ty) {
    var n = 4096; tx = ((tx % n) + n) % n; var k = tx + "/" + ty, e = elev.get(k);
    if (e) return e;
    e = {st: "load"}; elev.set(k, e);
    e.p = fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/" + tx + "/" + ty + ".png").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }).then(function (b) {
      var o = C.pngParts(b);
      return new Response(new Blob(o.idat).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer().then(function (d) { e.h = C.pngMetres(o, new Uint8Array(d)); e.st = "ok"; });
    }).catch(function () { e.st = "err"; }).then(function () { wake(); });
    return e;
  }
  // true once every elevation tile under a square (plus a margin) has arrived or failed
  function elevReady(x, z, s) {
    if (!O.terrain) return true;
    var a = F.toTile(x - 110, z - 110, 12), b = F.toTile(x + s + 110, z + s + 110, 12), okk = true;
    for (var i = Math.floor(a[0]); i <= Math.floor(b[0]); i++) for (var j = Math.floor(a[1]); j <= Math.floor(b[1]); j++) if (elevTile(i, j).st === "load") okk = false;
    return okk;
  }

  /* ---------------- map tiles ---------------- */
  var ofmP = null, ovtB = null, ovtT = null;
  function ofm() { if (!ofmP) { ofmP = fetch(B.OFM).then(function (r) { return r.json(); }).then(function (t) { return t.tiles[0]; }); ofmP.catch(function () { ofmP = null; }); } return ofmP; }
  function ovt(which) {
    if (which === "b") { if (!ovtB) { ovtB = B.release().then(function (r) { return B.pmtiles(B.OVT_URL(r)); }); ovtB.catch(function () { ovtB = null; }); } return ovtB; }
    if (!ovtT) { ovtT = B.release().then(function (r) { return B.pmtiles(B.OVT_URL(r).replace("buildings.pmtiles", "base.pmtiles")); }); ovtT.catch(function () { ovtT = null; }); } return ovtT;
  }
  var WANT = {water: ["class"], waterway: ["class"], landcover: ["class", "subclass"], landuse: ["class"], park: ["class"], aeroway: ["class"], transportation: ["class", "subclass", "brunnel", "oneway"], transportation_name: ["name", "class"], building: ["render_height", "render_min_height", "hide_3d", "colour"]};
  var OWANT = {building: ["id", "height", "num_floors", "has_parts", "is_underground", "class", "subtype", "min_height", "roof_shape", "roof_height", "roof_color", "facade_color", "@name"],
    building_part: ["building_id", "height", "num_floors", "is_underground", "min_height", "min_floor", "roof_shape", "roof_height", "roof_color", "facade_color", "@name"]};
  function wrapX(x, n) { return ((x % n) + n) % n; }
  function tile(tx, ty) {
    var k = tx + "/" + ty, t = tiles.get(k);
    if (t) { tiles.delete(k); tiles.set(k, t); if ((t.base === "err") && Date.now() - t.at > 12000) startTile(t); return t; }
    if (inflight >= 4) return null;
    t = {tx: tx, ty: ty, T: F.tile(14, tx, ty), base: "load", bld: "load", at: 0};
    tiles.set(k, t); startTile(t); return t;
  }
  function startTile(t) {
    var g = gen, x = wrapX(t.tx, 16384); t.at = Date.now(); t.base = "load"; inflight++;
    var base = ofm().then(function (tpl) { return fetch(tpl.replace("{z}", 14).replace("{x}", x).replace("{y}", t.ty)); }).then(function (r) { if (r.status === 204 || r.status === 404) return null; if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }).then(function (b) { return b && b.byteLength ? B.gunzip(b) : null; })
      .then(function (b) { if (g !== gen) return; prepBase(t, b ? B.mvtLayers(b, WANT) : {}); t.base = "ok"; errBase = ""; }).catch(function (e) { t.base = "err"; setTimeout(wake, 12500); t.feats = t.feats || []; t.roads = t.roads || []; errBase = "Streets could not load (" + e.message + "), trying again."; });
    base.then(function () { if (g === gen) inflight--; wake(); });
    if (t.bld === "ok") return;
    inflight++;
    ovt("b").then(function (f) { return f.get(14, x, t.ty); }).then(function (b) {
      if (g !== gen) return; t.recs = b ? C.buildings(B.mvtLayers(b, OWANT), t.T) : []; errBld = "";
      // a hole in Overture's tiles: use OpenFreeMap's copy
      if (!t.recs.length) return base.then(function () { if (t.osm) { t.recs = C.buildings({building: t.osm}, t.T, true); } });
    }).catch(function (e) {
      errBld = "Overture's buildings could not load (" + e.message + "), so these come from OpenFreeMap: neighbouring houses are merged and a missing height is a plain 5 m.";
      return base.then(function () { t.recs = t.osm ? C.buildings({building: t.osm}, t.T, true) : []; });
    }).then(function () {
      if (g === gen) { t.cells = {}; (t.recs || []).forEach(function (r) { var i = Math.max(0, Math.min(N8 - 1, Math.floor((r.cx - t.T.x) / t.T.s * N8))), j = Math.max(0, Math.min(N8 - 1, Math.floor((r.cz - t.T.z) / t.T.s * N8))), k = i + "/" + j; (t.cells[k] = t.cells[k] || []).push(r); }); t.recs = null; t.osm = null; t.bld = "ok"; inflight--; }
      wake();
    });
  }
  var ORDER = {landuse: 0, landcover: 1, park: 2, water: 3, waterway: 4, aeroway: 5, transportation: 6};
  function prepBase(t, L) {
    t.osm = L.building; t.feats = []; t.roads = []; t.names = []; t.woods = [];
    Object.keys(ORDER).forEach(function (n) {
      var l = L[n]; if (!l) return; t.ext = l.extent; var sc = t.T.s / l.extent;
      l.feats.forEach(function (f) {
        if (f.type === 1 || (n === "park" && f.type !== 3) || f.p.brunnel === "tunnel") return;
        var b = [Infinity, Infinity, -Infinity, -Infinity]; f.rings.forEach(function (r) { var c = C.bbox(r); b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[2]); b[3] = Math.max(b[3], c[3]); });
        t.feats.push({n: n, o: ORDER[n], poly: f.type === 3, rings: f.rings, c: f.p.class || "", sub: f.p.subclass || "", br: f.p.brunnel === "bridge", ow: !!f.p.oneway, bb: b});
        if (n === "landcover" && f.p.class === "wood" && f.type === 3) t.woods.push({pg: C.polys(f.rings), bb: b});
        if (n === "transportation" && f.type === 2 && !/^(rail|transit|motorway|ferry|aerialway|cable_car|gondola)/.test(f.p.class) && !f.br) f.rings.forEach(function (r) { var l = world(r, t.T, sc); l.st = /^(primary|secondary|tertiary|minor|pedestrian)$/.test(f.p.class); t.roads.push(l); });
      });
    });
    t.feats.sort(function (a, b) { return a.o - b.o; });
    if (L.transportation_name) L.transportation_name.feats.forEach(function (f) { if (f.type === 2 && f.p.name && !/^(rail|transit|ferry)/.test(f.p.class)) f.rings.forEach(function (r) { t.names.push({n: f.p.name, r: r, bb: C.bbox(r), l: world(r, t.T, t.T.s / L.transportation_name.extent)}); }); });
    if (!t.ext) t.ext = 4096;
  }
  function world(r, T, sc) { var o = new Array(r.length); for (var i = 0; i < r.length; i += 2) { o[i] = T.x + r[i] * sc; o[i + 1] = T.z + r[i + 1] * sc; } return o; }
  function treeTile(tx, ty) {
    var k = (tx >> 1) + "/" + (ty >> 1), t = trees.get(k); if (t) return t;
    if (inflight >= 4) return null;
    t = {st: "load", cells: {}}; trees.set(k, t); inflight++; var g = gen, x = wrapX(tx, 16384) >> 1, y = ty >> 1, X0 = (tx >> 1) * 2 * N8, Y0 = y * 2 * N8;
    ovt("t").then(function (f) { return f.get(13, x, y); }).then(function (b) {
      if (g !== gen || !b) return; var L = B.mvtLayers(b, {land: ["class"]}).land; if (!L) return;
      var T = F.tile(13, tx >> 1, y), sc = T.s / L.extent, n = 2 * N8;
      L.feats.forEach(function (f) { if (f.type !== 1 || f.p.class !== "tree") return; f.rings.forEach(function (r) { var i = Math.floor(r[0] / L.extent * n), j = Math.floor(r[1] / L.extent * n); if (i < 0 || j < 0 || i >= n || j >= n) return; var c = (X0 + i) + "/" + (Y0 + j); (t.cells[c] = t.cells[c] || []).push(T.x + r[0] * sc, T.z + r[1] * sc); }); });
    }).catch(function () {}).then(function () { t.st = "ok"; if (g === gen) inflight--; wake(); });
    return t;
  }

  /* ---------------- the ground picture of one piece ---------------- */
  var FILL = {grass: "#a3bf82", wood: "#86a86c", farmland: "#d3cfa0", sand: "#e8dcb2", rock: "#bdb6a8", ice: "#eef4f8", wetland: "#a5bfa0",
    cemetery: "#a9c290", pitch: "#86b56a", playground: "#d8c79b", track: "#c98d6d", park: "#abc78c", industrial: "#cbc5bb", commercial: "#d6cfc3", retail: "#dad0c2", school: "#d9d3c0", university: "#d6d1bf", hospital: "#dcd2ca", stadium: "#cfc9ba", railway: "#bdb5a8", quarry: "#c4b9a5", military: "#cdc7b4", zoo: "#b3cb98", garages: "#c9c4bb"};
  var WID = {motorway: 11, trunk: 11, primary: 11, secondary: 9.5, tertiary: 8, minor: 6.5, busway: 7, service: 3.6, track: 3, path: 2.2, pedestrian: 5, raceway: 9};
  function paint(t, i, j, px, mPer) {
    var c = document.createElement("canvas"), e = t.ext / N8, s = px / e, x0 = i * e, y0 = j * e, u = t.ext / t.T.s, pad = 20 * u; c.width = c.height = px;
    var g = c.getContext("2d", {alpha: false}); g.fillStyle = "#cfc9bc"; g.fillRect(0, 0, px, px);
    var fs = t.feats.filter(function (f) { return f.bb[2] >= x0 - pad && f.bb[0] <= x0 + e + pad && f.bb[3] >= y0 - pad && f.bb[1] <= y0 + e + pad; });
    g.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); g.lineJoin = "round"; g.lineCap = "round";
    function path(f) { if (!f.path) { var p = f.path = new Path2D(); f.rings.forEach(function (r) { p.moveTo(r[0], r[1]); for (var k = 2; k < r.length; k += 2) p.lineTo(r[k], r[k + 1]); if (f.poly) p.closePath(); }); } return f.path; }
    fs.forEach(function (f) {
      if (f.n === "transportation") return;
      if (f.n === "water") { g.fillStyle = "#4f88b2"; g.fill(path(f)); g.strokeStyle = "#8f8a7e"; g.lineWidth = 1.2 * u; g.stroke(path(f)); }
      else if (f.n === "waterway") { g.strokeStyle = "#4f88b2"; g.lineWidth = (f.c === "river" ? 9 : f.c === "canal" ? 7 : 2.5) * u; g.stroke(path(f)); }
      else if (f.n === "aeroway") { if (f.poly) { g.fillStyle = "#b9b8b4"; g.fill(path(f)); } else { g.strokeStyle = "#8c8e92"; g.lineWidth = (f.c === "runway" ? 45 : 18) * u; g.stroke(path(f)); } }
      else if (f.poly) { var col = f.n === "park" ? null : FILL[f.c]; if (f.c === "wood" || f.sub === "wood" || f.sub === "forest") col = FILL.wood; if (col) { g.fillStyle = col; g.fill(path(f)); } }
    });
    var roads = fs.filter(function (f) { return f.n === "transportation"; });
    roads.forEach(function (f) { if (f.poly) { g.fillStyle = f.c === "pier" ? "#b8ab96" : f.br ? "#c2beb6" : "#ddd6c8"; g.fill(path(f)); } });
    var veh = roads.filter(function (f) { return !f.poly && WID[f.c]; });
    function w(f) { return WID[f.c] * (f.ow && !/path|pedestrian|service|track/.test(f.c) ? 0.8 : 1); }
    // pavements first, then the carriageway, then the lines
    veh.forEach(function (f) { if (/^(primary|secondary|tertiary|minor|busway)$/.test(f.c)) { g.strokeStyle = "#bcb8b0"; g.lineWidth = (w(f) + 5) * u; g.stroke(path(f)); } });
    veh.forEach(function (f) { var foot = /^(path|pedestrian)$/.test(f.c); g.strokeStyle = foot ? "#ddd4c2" : f.c === "track" ? "#c4b597" : f.c === "service" ? "#a3a29f" : "#84878c"; g.lineWidth = w(f) * u; g.stroke(path(f)); });
    if (mPer < 0.8) { g.lineCap = "butt"; veh.forEach(function (f) { if (/^(motorway|trunk|primary|secondary|tertiary)$/.test(f.c)) { g.strokeStyle = "rgba(245,243,232,.85)"; g.lineWidth = 0.18 * u; g.setLineDash([3 * u, 4.5 * u]); g.stroke(path(f)); } }); g.setLineDash([]); }
    roads.forEach(function (f) { if (!f.poly && /^(rail|transit)$/.test(f.c)) { g.strokeStyle = "#9b9184"; g.lineWidth = 3 * u; g.stroke(path(f)); g.strokeStyle = "#5e5a55"; g.lineWidth = 0.3 * u; [-0.75, 0.75].forEach(function (o) { g.save(); g.translate(o * u * 0.7, o * u * 0.7); g.stroke(path(f)); g.restore(); }); } });
    if (O.names && t.names && mPer < 1.3) names(g, t, x0, y0, e, u);
    return c;
  }
  // street names written along the longest straight bit inside this piece
  function names(g, t, x0, y0, e, u) {
    var fs = 4.2 * u; g.font = "600 " + fs + "px 'Open Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = fs * 0.2; g.lineJoin = "round";
    t.names.forEach(function (n) {
      if (n.bb[2] < x0 || n.bb[0] > x0 + e || n.bb[3] < y0 || n.bb[1] > y0 + e) return;
      var best = 0, b = null; for (var i = 0; i + 3 < n.r.length; i += 2) { var ax = n.r[i], ay = n.r[i + 1], bx = n.r[i + 2], by = n.r[i + 3], mx = (ax + bx) / 2, my = (ay + by) / 2; if (mx < x0 || my < y0 || mx > x0 + e || my > y0 + e) continue; var l = Math.hypot(bx - ax, by - ay); if (l > best) { best = l; b = [mx, my, Math.atan2(by - ay, bx - ax)]; } }
      if (!b || g.measureText(n.n).width > best * 1.05) return;
      var a = b[2]; if (a > Math.PI / 2) a -= Math.PI; else if (a <= -Math.PI / 2) a += Math.PI;
      g.save(); g.translate(b[0], b[1]); g.rotate(a); g.strokeStyle = "rgba(70,73,78,.75)"; g.strokeText(n.n, 0, 0); g.fillStyle = "#fdfcf6"; g.fillText(n.n, 0, 0); g.restore();
    });
  }

  /* ---------------- pieces ---------------- */
  function level(d) { if (mode === "walk" && d < 45 && !small && q().tex[0] < 2048) return -1; return d < q().R * 0.16 + 30 ? 0 : d < q().R * 0.5 ? 1 : 2; }
  function buildGround(p, o, t) {
    var lv = level(p.d), px = q().tex[lv] * (lv === -1 ? 0 : 1) || q().tex[0] * 2, n = GRID + 1;
    if (!o.g) {
      var pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [], X = p.tx * N8 * GRID + p.i * GRID, Y = p.ty * N8 * GRID + p.j * GRID;
      for (var j = 0; j < n; j++) for (var i = 0; i < n; i++) { var a = j * n + i; pos[a * 3] = p.x + p.s * i / GRID; pos[a * 3 + 1] = O.terrain ? node(X + i, Y + j) : 0; pos[a * 3 + 2] = p.z + p.s * j / GRID; uv[a * 2] = i / GRID; uv[a * 2 + 1] = 1 - j / GRID; if (i < GRID && j < GRID) idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
      var geo = new T3.BufferGeometry(); geo.setAttribute("position", new T3.BufferAttribute(pos, 3)); geo.setAttribute("uv", new T3.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      o.g = new T3.Mesh(geo, new T3.MeshLambertMaterial()); o.g.receiveShadow = true; o.g.matrixAutoUpdate = false; scene.add(o.g);
    }
    var c = paint(t, p.i, p.j, px, p.s / px), tex = new T3.CanvasTexture(c); tex.colorSpace = T3.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    tex.onUpdate = function () { tex.onUpdate = null; c.width = c.height = 1; };      // the graphics card has it now
    if (o.g.material.map) o.g.material.map.dispose(); else o.g.material.needsUpdate = true;
    o.g.material.map = tex; o.lv = lv; o.base = t.base;
  }
  function tri(poly) {
    var pt = function (r) { var a = []; for (var i = 0; i < r.length; i += 2) a.push(new T3.Vector2(r[i], r[i + 1])); return a; };
    return T3.ShapeUtils.triangulateShape(pt(poly[0]), poly.slice(1).map(pt));
  }
  function buildBld(p, o, t) {
    var recs = t.cells[p.i + "/" + p.j] || []; o.b = 1; if (!recs.length) return;
    recs.forEach(function (r) { var y = Infinity, a = r.poly[0]; if (!O.terrain) y = 0; else for (var i = 0; i < a.length; i += Math.max(2, 2 * Math.floor(a.length / 24))) y = Math.min(y, ground(a[i], a[i + 1])); r.y = y; });
    var m = C.mesh(recs, O.col, tri), geo = new T3.BufferGeometry();
    geo.setAttribute("position", new T3.BufferAttribute(m.pos, 3)); geo.setAttribute("normal", new T3.BufferAttribute(m.nor, 3, true)); geo.setAttribute("color", new T3.BufferAttribute(m.col, 3, true)); geo.setAttribute("win", new T3.BufferAttribute(m.win, 3)); geo.setIndex(new T3.BufferAttribute(m.idx, 1));
    o.m = new T3.Mesh(geo, bMat); o.m.castShadow = o.m.receiveShadow = true; o.m.matrixAutoUpdate = false; o.m.userData = {recs: recs, start: m.start}; scene.add(o.m);
    o.walls = m.walls; o.recs = recs; o.cnt = {rec: 0, floors: 0, guess: 0}; recs.forEach(function (r) { o.cnt[r.how]++; });
    if (shadowAt && shadowAt !== "off") shadowAt[3] = 1;
  }
  function buildTrees(p, o, t, tt) {
    o.t = 1; var pts = (tt && tt.cells[p.k] || []).slice(0, 1600), mapped = pts.length / 2, rnd = C.rng(C.hash(p.k)), u = t.ext / t.T.s;
    var x0 = p.i * t.ext / N8, y0 = p.j * t.ext / N8, e = t.ext / N8;
    (t.woods || []).forEach(function (w) {
      var a = Math.max(x0, w.bb[0]), b = Math.max(y0, w.bb[1]), c = Math.min(x0 + e, w.bb[2]), d = Math.min(y0 + e, w.bb[3]); if (c <= a || d <= b) return;
      var n = Math.min(260, Math.round((c - a) * (d - b) / u / u / 130)); for (var i = 0; i < n && pts.length < 3200; i++) { var x = a + rnd() * (c - a), y = b + rnd() * (d - b); if (w.pg.some(function (g) { return C.inside(g[0], x, y) && !g.slice(1).some(function (h) { return C.inside(h, x, y); }); })) pts.push(t.T.x + x / u, t.T.z + y / u); }
    });
    if (!pts.length) return;
    var im = new T3.InstancedMesh(treeGeo, tMat, pts.length / 2), M = new T3.Matrix4(), c3 = new T3.Color();
    for (var i = 0; i < pts.length; i += 2) { var h = 6.5 + rnd() * 6; M.makeRotationY(rnd() * 6.28).scale(new T3.Vector3(h * (0.85 + rnd() * 0.3), h, h * (0.85 + rnd() * 0.3))).setPosition(pts[i], ground(pts[i], pts[i + 1]) - 0.1, pts[i + 1]); im.setMatrixAt(i / 2, M); im.setColorAt(i / 2, c3.setHSL(0.24 + rnd() * 0.07, 0.36 + rnd() * 0.14, 0.24 + rnd() * 0.1)); }
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); o.tr = im; o.nt = [mapped, pts.length / 2 - mapped];
    if (shadowAt && shadowAt !== "off") shadowAt[3] = 1;
  }
  function kill(o, what) {
    if ((!what || what === "g") && o.g) { scene.remove(o.g); o.g.geometry.dispose(); if (o.g.material.map) o.g.material.map.dispose(); o.g.material.dispose(); o.g = null; }
    if (!what || what === "b") { if (o.m) { scene.remove(o.m); o.m.geometry.dispose(); o.m = null; } o.b = 0; o.walls = o.recs = o.cnt = null; }
    if ((!what || what === "t")) { if (o.tr) { scene.remove(o.tr); o.tr.dispose(); o.tr = null; } o.t = 0; o.nt = null; }
  }
  function drop(what) { pcs.forEach(function (o) { kill(o, what); }); if (!what) pcs.clear(); hMemo.clear(); shadowAt = null; wake(); }

  function focus() {
    if (mode === "orbit") return [tgt.x, tgt.z];
    var f = fwd(), m = Math.hypot(f[0], f[2]) || 1, a = mode === "walk" ? 60 : q().R * 0.45; return [P.x + f[0] / m * a, P.z + f[2] / m * a];
  }
  function relist(force) {
    if (!F || !ready) return;
    var f = focus(); if (!force && lastList && Math.hypot(lastList[0] - f[0], lastList[1] - f[1]) < 45) return;
    lastList = f; var R = q().R * (mode === "walk" ? 0.75 : 1); list = C.pieces(F, f[0], f[1], R, N8);
    var keep = {}; C.pieces(F, f[0], f[1], R * 1.2 + 100, N8).forEach(function (p) { keep[p.k] = 1; });
    pcs.forEach(function (o, k) { if (!keep[k]) { kill(o); pcs.delete(k); } });
    var used = {}; list.forEach(function (p) { used[p.tx + "/" + p.ty] = 1; });
    tiles.forEach(function (t, k) { if (tiles.size > q().tiles && !used[k] && t.base !== "load" && t.bld === "ok") tiles.delete(k); });
    if (trees.size > 12) trees.forEach(function (t, k) { if (trees.size > 12 && t.st === "ok") trees.delete(k); });
  }
  // build what is missing, nearest first, for a few milliseconds per frame; true = more to do now
  function work(ms) {
    if (!ready) return false;
    var t0 = performance.now(), waiting = 0, more = false, done = 0;
    for (var n = 0; n < list.length; n++) {
      var p = list[n], o = pcs.get(p.k), t = tile(p.tx, p.ty); if (!t) { waiting++; continue; }
      if (!o) pcs.set(p.k, o = {}); o.p = p;
      var el = elevReady(p.x, p.z, p.s); if (!el) { waiting++; continue; }
      if (t.base === "load") waiting++;
      else if (!o.g || (o.base === "err" && t.base === "ok") || level(p.d) < o.lv || (level(p.d) > o.lv + 1)) { buildGround(p, o, t); done++; }
      if (performance.now() - t0 > ms) { more = true; break; }
      if (t.bld !== "ok") waiting++; else if (!o.b) { buildBld(p, o, t); done++; }
      if (performance.now() - t0 > ms) { more = true; break; }
      if (O.trees && p.d < q().R * 0.62 && !o.t && t.base === "ok") { var tt = treeTile(p.tx, p.ty); if (tt && tt.st === "ok") { buildTrees(p, o, t, tt); done++; } }
      if (performance.now() - t0 > ms) { more = true; break; }
    }
    var tot = list.length; work.left = waiting; work.pct = tot ? Math.round(100 * list.filter(function (p) { var o = pcs.get(p.k); return o && o.g && o.b; }).length / tot) : 0;
    if (done) dirty = true;
    return more;
  }

  /* ---------------- moving ---------------- */
  function near(x, z, r) {   // walls close by: [x1, z1, x2, z2, foot, top] of the nine pieces round here
    var t = F.toTile(x, z, 14), X = Math.floor(t[0] * N8), Y = Math.floor(t[1] * N8), out = [];
    for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) { var o = pcs.get((X + i) + "/" + (Y + j)); if (!o || !o.walls) continue; var w = o.walls; for (var k = 0; k < w.length; k += 6) if (P.y < w[k + 5] && P.y + 0.3 > w[k + 4] && Math.min(w[k], w[k + 2]) - r < x && Math.max(w[k], w[k + 2]) + r > x && Math.min(w[k + 1], w[k + 3]) - r < z && Math.max(w[k + 1], w[k + 3]) + r > z) out.push(w[k], w[k + 1], w[k + 2], w[k + 3]); }
    return out;
  }
  function inBld(x, z) {
    var t = F.toTile(x, z, 14), X = Math.floor(t[0] * N8), Y = Math.floor(t[1] * N8), hit = null;
    for (var i = -1; i < 2; i++) for (var j = -1; j < 2; j++) { var o = pcs.get((X + i) + "/" + (Y + j)); if (o && o.recs) o.recs.forEach(function (r) { if (r.min < 2 && x > r.bb[0] && x < r.bb[2] && z > r.bb[1] && z < r.bb[3] && C.inside(r.poly[0], x, z) && !r.poly.slice(1).some(function (h) { return C.inside(h, x, z); })) hit = r; }); }
    return hit;
  }
  function step(dx, dz) {   // slide along walls
    var r = mode === "walk" ? 0.55 : 2.2, d = Math.hypot(dx, dz), n = Math.min(12, Math.max(1, Math.ceil(d / (r * 0.8))));
    for (var i = 0; i < n; i++) { var x = P.x + dx / n, z = P.z + dz / n, w = near(x, z, r), p = w.length ? C.push(x, z, r, w) : [x, z]; P.x = p[0]; P.z = p[1]; }
  }
  // nearest place to stand: a real street within 120 m, else any road or path
  function road(x, z, max) { return roadIn(x, z, 120, true) || roadIn(x, z, max, false); }
  function roadIn(x, z, max, st) {
    var b = null; tiles.forEach(function (t) { if (t.roads) t.roads.forEach(function (l) { if (st && !l.st) return; var c = C.nearest(l, x, z); if (c[0] < (b ? b[0] : max) && !inBld(c[1], c[2])) b = c; }); }); return b;
  }
  function orbitFrom() {   // look-at point of the present view: where the middle of the picture meets the ground
    var h = hitGround(fwd()); if (h && h[3] < 2500) { tgt = {x: h[0], y: h[1], z: h[2], d: Math.max(25, h[3])}; return; }
    var f = fwd(), m = Math.hypot(f[0], f[2]) || 1, d = 350; tgt = {x: P.x + f[0] / m * d, z: P.z + f[2] / m * d, y: 0, d: d}; tgt.y = ground(tgt.x, tgt.z);
    tgt.d = Math.hypot(d, P.y - tgt.y); P.pitch = Math.atan2(tgt.y - P.y, d) / D2R; orbitPlace();
  }
  function orbitPlace() {
    P.pitch = Math.max(-89, Math.min(-3, P.pitch)); tgt.d = Math.max(20, Math.min(3500, tgt.d)); tgt.y = ground(tgt.x, tgt.z);
    var f = fwd(); P.x = tgt.x - f[0] * tgt.d; P.y = tgt.y - f[1] * tgt.d; P.z = tgt.z - f[2] * tgt.d;
    var g = ground(P.x, P.z) + 2; if (P.y < g) P.y = g;
  }
  function hitGround(d) {
    var s = 2, x = P.x, y = P.y, z = P.z, t = 0;
    for (var i = 0; i < 700; i++) { s = Math.max(0.5, (y - ground(x, z)) * 0.5); s = Math.min(s, 40); t += s; x = P.x + d[0] * t; y = P.y + d[1] * t; z = P.z + d[2] * t; if (y <= ground(x, z) + 0.1) return [x, ground(x, z), z, t]; if (t > 6000) break; }
    return null;
  }
  function ray(px, py) { var v = new T3.Vector3(px / W * 2 - 1, 1 - py / H * 2, 0.5).unproject(cam).sub(cam.position).normalize(); return v; }
  function pick(px, py) {   // building or ground under a point of the picture
    cam.updateMatrixWorld(); var v = ray(px, py), rc = new T3.Raycaster(cam.position.clone(), v, 0.1, 5000), ms = []; pcs.forEach(function (o) { if (o.m) ms.push(o.m); });
    var h = rc.intersectObjects(ms, false)[0], g = hitGround([v.x, v.y, v.z]);
    if (h && (!g || h.distance < g[3] + 1)) { var u = h.object.userData, i = h.faceIndex * 3, a = 0; while (a + 1 < u.start.length && u.start[a + 1] <= i) a++; return {b: u.recs[a], x: h.point.x, z: h.point.z, d: h.distance}; }
    return g ? {x: g[0], z: g[2], d: g[3]} : null;
  }
  function glide(to, ms, then) { fly = {a: {x: P.x, y: P.y, z: P.z, hd: P.hd, pitch: P.pitch}, b: to, t: 0, ms: ms || 900, then: then}; wake(); }
  function setMode(m, quiet) {
    if (fly) { var fin = fly; fly = null; Object.assign(P, fin.b); }
    vel = [0, 0, 0]; wantWalk = false;
    if (m === "walk") {
      if (!F || !ready) { mode = m; wantWalk = true; paintMode(); return; }
      var s = mode === "orbit" ? [tgt.x, tgt.z] : [P.x, P.z], r = road(s[0], s[1], 500);
      if (!r && (work.left || inflight)) { tgt.x = s[0]; tgt.z = s[1]; mode = "walk"; wantWalk = true; paintMode(); say("Finding a street…"); wake(); return; }
      var x = r ? r[1] : s[0], z = r ? r[2] : s[1], hd = r ? r[3] : P.hd; if (r && Math.cos((hd - P.hd) * D2R) < 0) hd = (hd + 180) % 360;
      mode = "walk"; glide({x: x, z: z, y: ground(x, z) + 1.7, hd: hd, pitch: 2}, quiet ? 1 : 1200);
    } else if (m === "fly") { var was = mode; mode = "fly"; if (was === "walk") glide({x: P.x, z: P.z, y: Math.max(P.y, ground(P.x, P.z) + 60), hd: P.hd, pitch: -12}, 1100); }
    else { mode = "orbit"; if (P.y - ground(P.x, P.z) < 30) { var f = fwd(), c = Math.hypot(f[0], f[2]) || 1, tx = P.x, tz = P.z; glide({x: tx - f[0] / c * 160, z: tz - f[2] / c * 160, y: ground(tx, tz) + 130, hd: P.hd, pitch: -39}, 1000, orbitFrom); } else orbitFrom(); }
    paintMode(); relist(true); wake();
  }
  function paintMode() {
    api.qa("[data-m]", box).forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.m === mode ? "true" : "false"); });
    box.setAttribute("data-mode", mode);
    $("mpc-help").innerHTML = touchy ? {orbit: "One finger turns, two fingers zoom and move. Tap a building for its height.", fly: "Left stick flies, drag the picture to look, ▲ ▼ go up and down.", walk: "Left stick walks, drag the picture to look round."}[mode]
      : {orbit: "Drag to turn, right-drag to move, " + (filled() ? "scroll" : "Ctrl + scroll") + " to zoom. Click a building for its height, double-click to go there.", fly: "<b>W A S D</b> or arrows fly, <b>Space</b> up, <b>C</b> down, <b>Shift</b> fast, drag to look.", walk: "<b>W A S D</b> or arrows walk, <b>Shift</b> runs, drag to look round. <b>F</b> flies."}[mode];
    clearTimeout(paintMode.t); $("mpc-help").classList.add("on"); paintMode.t = setTimeout(function () { $("mpc-help").classList.remove("on"); }, 7000);
  }
  function filled() { return root.classList.contains("mp-filled") || !!document.fullscreenElement; }
  function moveBy(dt) {
    var k = keys, up = 0, moved = false, turn = 0, a = 0, b = 0;
    if (k.w || k.arrowup) a += 1; if (k.s || k.arrowdown) a -= 1; if (k.d) b += 1; if (k.a) b -= 1; if (k.arrowright) turn += 1; if (k.arrowleft) turn -= 1; if (k.e && mode === "orbit") turn += 1; if (k.q && mode === "orbit") turn -= 1;
    a -= joy[1]; b += joy[0]; if (k[" "] || k.e) up += 1; if (k.c || k.q) up -= 1; up += lift;
    var l = Math.hypot(a, b); if (l > 1) { a /= l; b /= l; }
    var fast = k.shift ? 2.6 : 1;
    if (turn) { P.hd = (P.hd + turn * 75 * dt + 360) % 360; moved = true; }
    var h = P.hd * D2R, vx = Math.sin(h) * a + Math.cos(h) * b, vz = -Math.cos(h) * a + Math.sin(h) * b;
    if (mode === "orbit") {
      var s = tgt.d * 0.7 * fast; if (vx || vz) { tgt.x += vx * s * dt; tgt.z += vz * s * dt; moved = true; } if (k["+"] || k["="]) { tgt.d *= Math.exp(-1.4 * dt); moved = true; } if (k["-"]) { tgt.d *= Math.exp(1.4 * dt); moved = true; }
      if (moved) orbitPlace(); return moved;
    }
    var g = ground(P.x, P.z), sp = mode === "walk" ? 4.2 * fast : Math.max(14, Math.min(220, (P.y - g) * 0.75)) * fast, e = Math.min(1, dt * 7);
    vel[0] += (vx * sp - vel[0]) * e; vel[2] += (vz * sp - vel[2]) * e; vel[1] += ((mode === "fly" ? up * sp * 0.6 : 0) - vel[1]) * e;
    if (Math.hypot(vel[0], vel[1], vel[2]) > 0.03) { step(vel[0] * dt, vel[2] * dt); if (mode === "fly") P.y = Math.min(2500, P.y + vel[1] * dt); moved = true; } else vel = [0, 0, 0];
    g = ground(P.x, P.z);
    if (mode === "walk") { var y = g + 1.7; if (Math.abs(P.y - y) > 0.004) { P.y += (y - P.y) * Math.min(1, dt * 10); moved = true; } } else if (P.y < g + 2) P.y = g + 2;
    return moved;
  }

  /* ---------------- frame ---------------- */
  function tick(t) {
    raf = 0; if (!on || !T3) return;
    var gap = lastT ? t - lastT : 0, dt = Math.min(0.1, gap / 1000 || 0.016); lastT = t;
    var busy = frame(dt, q().ms);
    // slow machine while moving: fewer pixels first
    if (busy && gap && gap < 400) { slow.push(gap); if (slow.length >= 50) { var m = C.median(slow); slow = []; if (m > 38 && dprCut > 0.5) { dprCut = Math.max(0.5, dprCut * 0.8); size(); } } }
    if (busy || dirty) raf = requestAnimationFrame(tick); else lastT = 0;
  }
  function frame(dt, ms) {
    var busy = false;
    if (fly) { fly.t += dt * 1000; var k = Math.min(1, fly.t / fly.ms), e = k * k * (3 - 2 * k), a = fly.a, b = fly.b, dh = ((b.hd - a.hd + 540) % 360) - 180; P.x = a.x + (b.x - a.x) * e; P.y = a.y + (b.y - a.y) * e; P.z = a.z + (b.z - a.z) * e; P.hd = (a.hd + dh * e + 360) % 360; P.pitch = a.pitch + (b.pitch - a.pitch) * e; busy = true; if (k >= 1) { var th = fly.then; fly = null; if (th) th(); keep(); } }
    else if (ready && !wantWalk && moveBy(dt)) { busy = true; clearTimeout(keep.t); keep.t = setTimeout(keep, 800); }
    if (dayPlay) { O.hour = (O.hour + dt * 0.7) % 24; light(); busy = true; }
    relist(); var more = work(ms); if (more || inflight || work.left) busy = true;
    if (wantWalk && ready) { var r = road(tgt.x, tgt.z, 500); if (r || (!inflight && !work.left)) { wantWalk = false; say(""); mode = "orbit"; setMode("walk"); } }
    if (mode === "walk" && !fly && !wantWalk && ready && !more && inBld(P.x, P.z)) { var rr = road(P.x, P.z, 400); if (rr) { P.x = rr[1]; P.z = rr[2]; } }
    if (ready) render();
    dirty = false; busy = busy || !!fly; hud(!busy);
    return busy;
  }
  function render() {
    var R = q().R * (mode === "walk" ? 0.75 : 1), f = focus(), up = P.y - ground(P.x, P.z);
    var reach = mode === "orbit" ? tgt.d + R : R * 1.4;
    cam.position.set(P.x, P.y, P.z); cam.rotation.set(P.pitch * D2R, -P.hd * D2R, 0); cam.near = mode === "walk" ? 0.15 : Math.max(0.6, Math.min(8, up * 0.03)); cam.far = Math.max(4000, reach * 2.5); cam.updateProjectionMatrix();
    scene.fog.near = reach * 0.45; scene.fog.far = reach * 1.02;
    sky.position.copy(cam.position); sky.scale.setScalar(cam.far * 0.5);
    farPlane.position.set(f[0], lowest() - 1.5, f[1]); farPlane.scale.setScalar(cam.far * 0.9);
    shadows(); renderer.render(scene, cam);
  }
  function lowest() { if (!O.terrain) return 0; var m = 0; if (list.length && lowest.k !== lastList) { list.forEach(function (p) { var o = pcs.get(p.k); if (o && o.g) { var a = o.g.geometry.attributes.position.array; for (var i = 1; i < a.length; i += 30) if (a[i] < m) m = a[i]; } }); lowest.v = m; if (!work.left) lowest.k = lastList; } return lowest.v || 0; }
  function size() {
    if (!renderer) return; var r = box.getBoundingClientRect(); W = Math.max(200, Math.round(r.width)); H = Math.max(150, Math.round(r.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q().dpr) * dprCut); renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.fov = W < H ? 72 : 58; cam.updateProjectionMatrix();
    box.classList.toggle("mpc-s", W < 620); box.classList.toggle("mpc-low", H < 430 && W > H * 1.2); wake();
  }

  /* ---------------- words on the picture ---------------- */
  var lastHud = 0, hudTxt = "";
  function hud(force) {
    var now = performance.now(); if (!force && now - lastHud < 250) return; lastHud = now;
    $("mpc-needle").style.transform = "rotate(" + (-P.hd) + "deg)";
    if (!F || !ready) return;
    var up = P.y - ground(P.x, P.z), f = mode === "orbit" ? [tgt.x, tgt.z] : [P.x, P.z], best = [mode === "walk" ? 16 : 45, ""];
    if (mode === "walk" || up < 250 || mode === "orbit") tiles.forEach(function (t) { if (t.names && f[0] > t.T.x - 50 && f[0] < t.T.x + t.T.s + 50 && f[1] > t.T.z - 50 && f[1] < t.T.z + t.T.s + 50) t.names.forEach(function (n) { var d = C.nearest(n.l, f[0], f[1])[0]; if (d < best[0]) best = [d, n.n]; }); });
    var a = [best[1], place && place !== best[1] ? place : ""].filter(Boolean), s = a.join(" · ") + (mode === "walk" ? "" : (a.length ? " · " : "") + len(Math.max(0, up)) + " up") + " · facing " + api.compass(P.hd);
    if (s !== hudTxt) $("mpc-hud").textContent = hudTxt = s;
    var c = {rec: 0, floors: 0, guess: 0}, tr = [0, 0]; pcs.forEach(function (o) { if (o.cnt) { c.rec += o.cnt.rec; c.floors += o.cnt.floors; c.guess += o.cnt.guess; } if (o.nt) { tr[0] += o.nt[0]; tr[1] += o.nt[1]; } });
    var n = c.rec + c.floors + c.guess, pc = function (v) { return v ? Math.max(1, Math.round(100 * v / n)) + "%" : "0%"; }, F2 = function (v) { return Math.round(v).toLocaleString("en-US"); };
    var st = n ? "<b>" + F2(n) + "</b> buildings in view range. Height: <i class='mpc-k' style='background:" + C.HOW_COL.rec + "'></i><b>" + pc(c.rec) + "</b> recorded, <i class='mpc-k' style='background:" + C.HOW_COL.floors + "'></i><b>" + pc(c.floors) + "</b> worked out from the number of floors, <i class='mpc-k' style='background:" + C.HOW_COL.guess + "'></i><b>" + pc(c.guess) + "</b> guessed." + (tr[0] + tr[1] ? " Trees: " + F2(tr[0]) + " mapped one by one, " + F2(tr[1]) + " filled in where the map says wood." : "") : work.left || inflight ? "Loading buildings…" : "No buildings are mapped here.";
    if (errBld || errBase) st += " " + esc(errBase || errBld);
    if (hud.st !== st) { hud.st = st; $("mpc-stat").innerHTML = st; $("mpc-stat2").innerHTML = st; }
    if (!wantWalk) say(!navigator.onLine ? "You are offline: the map tiles cannot load." : work.left && work.pct < 96 ? "Building the city… " + work.pct + "%" : "");
  }
  function info(p) {
    var e = $("mpc-info"), b = p && p.b; if (!b) { e.hidden = true; return; }
    var tall = b.h;
    e.innerHTML = (b.name ? "<b>" + esc(b.name) + "</b><br>" : "") + "<b>" + len(tall) + "</b> tall" + ({rec: ", recorded in the open data", floors: b.floors ? ", worked out from " + b.floors + " floor" + (b.floors > 1 ? "s" : "") + " × 3.2 m" : ", worked out from its floors", guess: ": a guess, nobody has recorded it"})[b.how] + (b.min > 0.5 ? "<br><small>This part starts " + len(b.min) + " above the ground.</small>" : "");
    e.hidden = false; clearTimeout(info.t); info.t = setTimeout(function () { e.hidden = true; }, 6000);
  }

  /* ---------------- going places ---------------- */
  // v = {lat, lon, name, full, up, hd, pitch, dist, mode, hour, md}
  function go(v) {
    place = v.name || ""; var g = ++gen; ready = false; fly = null; dayPlay = false; vel = [0, 0, 0]; paintPlay();
    if (v.hour != null) O.hour = v.hour; if (v.md) { var m = v.md.split("-"); md = [+m[0], +m[1]]; }
    $("mpc-res").hidden = true; info(null);
    return loadThree().then(function () {
      if (g !== gen) return;
      drop(); tiles.clear(); trees.clear(); elev.clear(); list = []; lastList = null; inflight = 0; work.left = 1; work.pct = 0;
      F = C.frame(v.lat, v.lon); e0 = 0; seaClamp = true; say("Loading " + (place || "this place") + "…"); size();
      var et = F.toTile(0, 0, 12), wait = O.terrain ? Promise.race([elevTile(Math.floor(et[0]), Math.floor(et[1])).p, new Promise(function (ok) { setTimeout(ok, 5000); })]) : Promise.resolve();
      return wait.then(function () {
        if (g !== gen) return;
        seaClamp = false; if (O.terrain) { var r = rawH(0, 0); seaClamp = r > -20; e0 = C.smooth(rawH, 0, 0, 70); } hMemo.clear();
        ready = true; mode = "orbit";
        if (v.full) { P = {x: 0, z: 0, y: ground(0, 0) + v.up, hd: v.hd, pitch: v.pitch}; mode = v.mode || "fly"; if (mode === "orbit") orbitFrom(); }
        else { P.hd = v.hd != null ? v.hd : 0; P.pitch = v.pitch != null ? v.pitch : -24; tgt = {x: 0, y: 0, z: 0, d: v.dist || 700}; orbitPlace(); if (v.mode === "walk") { wantWalk = true; mode = "walk"; } else if (v.mode === "fly") mode = "fly"; }
        light(); paintMode(); relist(true); keep(); wake();
      });
    }).catch(function (e) { say("Sorry, the 3D city could not start: " + e.message + ". It needs WebGL and a connection."); });
  }
  function view() { var l = F.toLL(P.x, P.z); return {lat: l[0], lon: l[1], up: P.y - ground(P.x, P.z), hd: P.hd, pitch: P.pitch, mode: mode, hour: O.hour, md: md[0] + "-" + md[1]}; }
  function keep() { if (!F || !ready || wantWalk) return; O.last = C.toLink(view()); O.last.name = place; save(); }
  function cityGo(c) { go({lat: c[1], lon: c[2], hd: c[3], dist: c[4], pitch: -22, name: c[0], mode: "orbit"}); }

  /* ---------------- search (Photon, OpenStreetMap data) ---------------- */
  var sN = 0, sel = -1, found = [];
  function results(list2, note) {
    var e = $("mpc-res"); found = list2; sel = -1;
    e.innerHTML = list2.map(function (r, i) { return "<button type='button' role='option' data-i='" + i + "'><b>" + esc(r.name) + "</b>" + (r.sub ? " <small>" + esc(r.sub) + "</small>" : "") + "</button>"; }).join("") + (note ? "<p>" + esc(note) + "</p>" : ""); e.hidden = !list2.length && !note;
    api.qa("button", e).forEach(function (b) { b.onclick = function () { choose(found[+b.dataset.i]); }; });
  }
  function mark(i) { sel = i; api.qa("button", $("mpc-res")).forEach(function (b, k) { b.classList.toggle("on", k === i); }); }
  function choose(r) { $("mpc-q").value = r.name; $("mpc-q").blur(); box.classList.remove("mpc-find"); if (r.c) cityGo(r.c); else go({lat: r.lat, lon: r.lon, name: r.name, hd: 0, dist: r.d || 650, mode: "orbit"}); cv && cv.focus({preventScroll: true}); }
  function local(t) { var n = api.norm(t); return CITIES.filter(function (c) { return !n || api.norm(c[0]).indexOf(n) >= 0; }).map(function (c) { return {name: c[0], sub: n ? "" : "", c: c}; }); }
  function search(t, now) {
    t = t.trim(); var id = ++sN, ll = C.parseLL(t); if (ll) { var r = {name: ll[0].toFixed(4) + ", " + ll[1].toFixed(4), sub: "this point", lat: ll[0], lon: ll[1]}; results([r]); if (now) choose(r); return; }
    var L = local(t), caps = t.length > 1 ? api.capitals(t).filter(function (c) { return !L.some(function (x) { return x.name === c.name; }); }) : [];
    results(L.concat(caps)); if (t.length < 3) return;
    clearTimeout(search.t); search.t = setTimeout(function () {
      var bias = F ? "&lat=" + F.lat0.toFixed(1) + "&lon=" + F.lon0.toFixed(1) : "";
      fetch("https://photon.komoot.io/api/?limit=8&lang=en&q=" + encodeURIComponent(t) + bias).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
        if (id !== sN) return; var seen = {}, out = (j.features || []).map(function (f) { var p = f.properties, c = f.geometry.coordinates, nm = p.name || [p.street, p.housenumber].filter(Boolean).join(" "); return {name: nm, sub: [p.name && p.street, p.city !== nm && p.city, p.state, p.country].filter(Boolean).join(", "), lat: c[1], lon: c[0], d: /^(house|street)$/.test(p.type) || p.osm_value === "attraction" ? 420 : 800}; }).filter(function (r) { var k = r.name + "|" + r.sub; if (!r.name || seen[k] || Math.abs(r.lat) > 84.5) return false; seen[k] = 1; return true; });
        var all = L.concat(out); results(all.length ? all : [], all.length ? "" : "Nothing found for “" + t + "”."); if (now && (all.length === 1 || L.length)) choose(all[0]); else if (now && all.length) mark(0);   // several places share the name: show them, Go again takes the first
      }).catch(function () { if (id === sN) { results(L.concat(caps), "The place search does not answer right now. The cities above and typed coordinates still work."); if (now && L.concat(caps).length) choose(L.concat(caps)[0]); } });
    }, now ? 0 : 450);
  }

  /* ---------------- picture + link ---------------- */
  var CREDIT = "© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles · Overture Maps Foundation";
  function credit() { return CREDIT + (O.terrain ? " · Terrain: Tilezen / AWS Terrain Tiles" : ""); }
  function png() {
    if (!ready) return; render(); var c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; var g = c.getContext("2d"); g.drawImage(cv, 0, 0);
    var s = Math.max(11, Math.round(c.width / 110)), t = credit() + " · mes.fm/3d-city"; g.font = s + "px Arial, sans-serif"; while (g.measureText(t).width > c.width - 20 && s > 6) { s--; g.font = s + "px Arial, sans-serif"; }
    var w = g.measureText(t).width; g.fillStyle = "rgba(12,18,28,.65)"; g.fillRect(c.width - w - 16, c.height - s * 1.9, w + 16, s * 1.9); g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(t, c.width - w - 8, c.height - s * 0.92);
    c.toBlob(function (b) { if (!b) return; var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "mes-3d-city" + (place ? "-" + place.toLowerCase().replace(/[^a-z0-9]+/g, "-") : "") + ".png"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); api.toast("Picture saved"); }, "image/png");
    return c;
  }
  function linkTo() { var v = C.toLink(view()), u = new URL(location.origin + "/maps"); u.searchParams.set("tab", "city"); u.searchParams.set("m", v.m); return u.toString() + "&at=" + v.at + "&sun=" + v.sun; }
  function copy() { if (!ready) return; var s = linkTo(); (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(function () { api.toast("Link to this exact view copied"); }, function () { prompt("Copy this link:", s); }); }

  /* ---------------- controls ---------------- */
  var touchy = coarse, ptr = {}, dg = null, inited = false;
  function paintPlay() { $("mpc-play").textContent = dayPlay ? "⏸" : "▶"; $("mpc-play").setAttribute("aria-label", dayPlay ? "Stop the day" : "Play a whole day"); }
  function paintBare() { box.classList.toggle("mpc-bare", O.bare); var b = $("mpc-hide"); b.setAttribute("aria-pressed", O.bare ? "true" : "false"); b.title = O.bare ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); }
  function init() {
    if (inited) return; inited = true; cv = $("mpc-cv");
    box.classList.toggle("mpc-touch", touchy);
    function look(dx, dy) { var k = 0.18 * (cam ? cam.fov / 58 : 1); P.hd = (P.hd - dx * k * (mode === "orbit" ? -1.4 : 1) + 360) % 360; P.pitch = Math.max(-89, Math.min(80, P.pitch + dy * k * (mode === "orbit" ? -1.2 : 1))); if (mode === "orbit") orbitPlace(); wake(); keepSoon(); }
    function pan(dx, dy) { var h = P.hd * D2R, s = tgt.d * 1.15 / H, a = dy * s / Math.max(0.3, Math.sin(-P.pitch * D2R)), b = -dx * s; tgt.x += Math.sin(h) * a + Math.cos(h) * b; tgt.z += -Math.cos(h) * a + Math.sin(h) * b; orbitPlace(); wake(); keepSoon(); }
    function keepSoon() { clearTimeout(keep.t); keep.t = setTimeout(keep, 800); }
    cv.addEventListener("pointerdown", function (e) {
      if (!ready || fly) return; cv.focus({preventScroll: true}); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      if (e.pointerType === "touch" && !touchy) { touchy = true; box.classList.add("mpc-touch"); paintMode(); }
      ptr[e.pointerId] = [e.clientX, e.clientY]; var ids = Object.keys(ptr); dg = {n: ids.length, sx: e.clientX, sy: e.clientY, moved: false, pan: e.button === 1 || e.button === 2 || e.shiftKey, two: null}; if (ids.length > 1) dg.moved = true;
    });
    cv.addEventListener("pointermove", function (e) {
      var o = ptr[e.pointerId]; if (!o || !dg) return; var dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr[e.pointerId] = [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - dg.sx, e.clientY - dg.sy) > 5) dg.moved = true; if (!dg.moved) return;
      var ids = Object.keys(ptr);
      if (ids.length >= 2) {
        var a = ptr[ids[0]], b = ptr[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (dg.two && mode === "orbit") { tgt.d *= dg.two[0] / Math.max(20, d); pan(m[0] - dg.two[1], m[1] - dg.two[2]); } dg.two = [d, m[0], m[1]]; return;
      }
      if (mode === "orbit" && dg.pan) pan(dx, dy); else look(dx, dy);
    });
    function end(e) { if (!ptr[e.pointerId]) return; delete ptr[e.pointerId]; if (dg && !dg.moved && e.type === "pointerup" && !e.button) { var r = cv.getBoundingClientRect(); closeAll(); info(pick(e.clientX - r.left, e.clientY - r.top)); } if (dg) dg.two = null; if (!Object.keys(ptr).length) dg = null; }
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
    cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    cv.addEventListener("dblclick", function (e) {
      if (!ready || fly) return; var r = cv.getBoundingClientRect(), p = pick(e.clientX - r.left, e.clientY - r.top); if (!p) return;
      if (mode === "orbit") { tgt.x = p.x; tgt.z = p.z; tgt.y = ground(p.x, p.z); var d = Math.max(60, tgt.d * 0.55), s = Object.assign({}, P); tgt.d = d; orbitPlace(); var b = Object.assign({}, P); P = s; glide(b, 700); }
      else if (mode === "walk") { var w = road(p.x, p.z, 200); if (w) glide({x: w[1], z: w[2], y: ground(w[1], w[2]) + 1.7, hd: P.hd, pitch: P.pitch}, 900); }
      else { var f = Math.max(0, 1 - 80 / Math.max(81, p.d)); glide({x: P.x + (p.x - P.x) * f, z: P.z + (p.z - P.z) * f, y: Math.max(ground(P.x + (p.x - P.x) * f, P.z + (p.z - P.z) * f) + 25, P.y * (1 - f * 0.6)), hd: P.hd, pitch: P.pitch}, 900); }
    });
    cv.addEventListener("wheel", function (e) {
      if (!filled() && !e.ctrlKey && !e.metaKey) { api.note("Hold Ctrl (or ⌘) and scroll to zoom"); return; } e.preventDefault(); if (!ready || fly) return; var s = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1)));
      if (mode === "orbit") { tgt.d *= Math.exp(s * 0.0016); orbitPlace(); } else if (mode === "fly") { var f = fwd(), up = P.y - ground(P.x, P.z), k = -s * 0.004 * Math.max(15, up); step(f[0] * k, f[2] * k); P.y = Math.max(ground(P.x, P.z) + 2, P.y + f[1] * k); } wake(); keepSoon();
    }, {passive: false});
    function typing(e) { return /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range" && e.target.type !== "checkbox"; }
    document.addEventListener("keydown", function (e) {
      if (!on || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; var a = document.activeElement; if (!(box.contains(a) || filled())) return;
      if (a && a !== cv && (e.key === " " || e.key === "Enter" || (a.type === "range" && /^Arrow/.test(e.key)))) return;
      var k = e.key.toLowerCase(); if (k === "1" || k === "2" || k === "3") { setMode(C.MODES[+k - 1]); return; } if (k === "f") { setMode(mode === "fly" ? "walk" : "fly"); return; } if (k === "h") { $("mpc-hide").click(); return; } if (k === "escape") { closeAll(); return; }
      if (/^(w|a|s|d|q|e|c| |shift|arrow(up|down|left|right)|\+|=|-)$/.test(k)) { keys[k] = 1; if (k !== "shift") e.preventDefault(); wake(); }
    });
    document.addEventListener("keyup", function (e) { delete keys[e.key.toLowerCase()]; if (e.key === "Shift") delete keys.shift; if (e.key === "_" || e.key === "+") { delete keys["-"]; delete keys["="]; } });
    window.addEventListener("blur", function () { keys = {}; });
    // thumb stick
    var jy = $("mpc-joy"), kn = $("mpc-knob"), jid = null;
    function jm(e) { var r = jy.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy = [Math.abs(x) < 0.12 ? 0 : x, Math.abs(y) < 0.12 ? 0 : y]; kn.style.transform = "translate(" + x * 34 + "px," + y * 34 + "px)"; wake(); }
    jy.addEventListener("pointerdown", function (e) { e.preventDefault(); jid = e.pointerId; try { jy.setPointerCapture(jid); } catch (x) {} jm(e); }); jy.addEventListener("pointermove", function (e) { if (e.pointerId === jid) jm(e); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { jy.addEventListener(n, function () { jid = null; joy = [0, 0]; kn.style.transform = ""; }); });
    [["mpc-up", 1], ["mpc-down", -1]].forEach(function (a) { var b = $(a[0]); b.addEventListener("pointerdown", function (e) { e.preventDefault(); lift = a[1]; wake(); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { lift = 0; }); }); b.addEventListener("contextmenu", function (e) { e.preventDefault(); }); });
    // buttons
    api.qa("[data-m]", box).forEach(function (b) { b.onclick = function () { setMode(b.dataset.m); cv.focus({preventScroll: true}); }; });
    function zoom(f) { if (!ready || fly) return; if (mode === "orbit") { var s = Object.assign({}, P); tgt.d *= f; orbitPlace(); var b = Object.assign({}, P); P = s; glide(b, 250); } else if (mode === "fly") { var v = fwd(), k = (f < 1 ? 1 : -1) * Math.max(15, (P.y - ground(P.x, P.z)) * 0.5); step(v[0] * k, v[2] * k); P.y = Math.max(ground(P.x, P.z) + 2, P.y + v[1] * k); wake(); } }
    $("mpc-in").onclick = function () { zoom(0.65); }; $("mpc-out").onclick = function () { zoom(1.55); };
    $("mpc-north").onclick = function () { if (!ready || fly) return; if (mode === "orbit") { var s = Object.assign({}, P); P.hd = 0; orbitPlace(); var b = Object.assign({}, P, {hd: 0}); P = s; glide(b, 600); } else glide(Object.assign({}, P, {hd: 0}), 500); };
    $("mpc-png").onclick = $("mpc-png2").onclick = png; $("mpc-link").onclick = copy; $("mpc-link2").onclick = copy;
    $("mpc-fill").onclick = function () { api.fill(); setTimeout(paintMode, 60); }; $("mpc-fs").onclick = function () { api.full(); };
    $("mpc-hide").onclick = function () { O.bare = !O.bare; if (O.bare) closeAll(); save(); paintBare(); }; paintBare();
    $("mpc-set").onclick = function (e) { var o = $("mpc-opt"); o.hidden = !o.hidden; this.setAttribute("aria-expanded", o.hidden ? "false" : "true"); $("mpc-res").hidden = true; e.stopPropagation(); };
    $("mpc-optx").onclick = closeAll;
    function closeAll() { $("mpc-opt").hidden = true; $("mpc-set").setAttribute("aria-expanded", "false"); $("mpc-res").hidden = true; box.classList.remove("mpc-find"); }
    $("mpc-hour").oninput = function () { O.hour = +this.value; dayPlay = false; paintPlay(); light(); }; $("mpc-hour").onchange = function () { keep(); save(); };
    $("mpc-play").onclick = function () { dayPlay = !dayPlay; paintPlay(); wake(); };
    $("mpc-now").onclick = function () { if (!F) return; var d = new Date(); md = [d.getMonth() + 1, d.getDate()]; O.hour = C.sunTime(d, F.lon0); dayPlay = false; paintPlay(); light(); keep(); api.toast("Light as it is there now"); };
    function opt(id, k, fn) { var e = $(id), c = e.type === "checkbox"; if (c) e.checked = !!O[k]; else e.value = O[k]; e.onchange = function () { O[k] = c ? e.checked : e.value; save(); if (T3 && F) fn(); }; }
    opt("mpc-q2", "q", function () { dprCut = 1; size(); drop("g"); relist(true); light(); }); opt("mpc-col", "col", function () { uni.uWin.value = O.col === "real" ? 1 : 0; drop("b"); key(); });
    opt("mpc-shadow", "shadow", light); opt("mpc-terrain", "terrain", function () { var v = view(); go(Object.assign(v, {full: true, name: place})); credits(); }); opt("mpc-trees", "trees", function () { if (!O.trees) drop("t"); wake(); }); opt("mpc-names", "names", function () { drop("g"); });
    function credits() { $("mpc-cr2").textContent = O.terrain ? " · Terrain: Tilezen / AWS" : ""; } credits();
    function key() { uni.uWin.value = O.col === "real" ? 1 : 0; $("mpc-key").innerHTML = O.col === "how" ? [["rec", "recorded height"], ["floors", "from the floors"], ["guess", "guessed"]].map(function (a) { return "<span><i class='mpc-k' style='background:" + C.HOW_COL[a[0]] + "'></i>" + a[1] + "</span>"; }).join("") : O.col === "height" ? B.H_LAB.map(function (l, i) { return "<span><i class='mpc-k' style='background:" + C.H_COL[i] + "'></i>" + l + "</span>"; }).join("") : ""; $("mpc-key").hidden = O.col === "real"; } key();
    // search
    var qi = $("mpc-q"); qi.addEventListener("focus", function () { $("mpc-opt").hidden = true; search(qi.value === place ? "" : qi.value); qi.select(); }); qi.addEventListener("input", function () { search(qi.value); });
    qi.addEventListener("keydown", function (e) { var bs = api.qa("button", $("mpc-res")); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!bs.length) return; sel = (sel + (e.key === "ArrowDown" ? 1 : bs.length - 1 + (sel < 0 ? 1 : 0))) % bs.length; bs.forEach(function (b, i) { b.classList.toggle("on", i === sel); }); bs[sel].scrollIntoView({block: "nearest"}); } else if (e.key === "Escape") { e.stopPropagation(); closeAll(); qi.blur(); } });
    $("mpc-form").onsubmit = function (e) { e.preventDefault(); if (sel >= 0 && found[sel]) choose(found[sel]); else if (qi.value.trim()) search(qi.value, true); };
    $("mpc-find").onclick = function () { box.classList.toggle("mpc-find"); if (box.classList.contains("mpc-find")) qi.focus(); else closeAll(); };
    document.addEventListener("pointerdown", function (e) { if (!e.target.closest || (!e.target.closest(".mpc-top") && !e.target.closest("#mpc-opt") && !e.target.closest("#mpc-set"))) closeAll(); });
    $("mpc-me").onclick = function () { if (!navigator.geolocation) { api.toast("This browser cannot share your place."); return; } api.toast("Asking the browser where you are…"); navigator.geolocation.getCurrentPosition(function (p) { go({lat: p.coords.latitude, lon: p.coords.longitude, name: "Where you are", dist: 420, mode: "orbit"}); }, function () { api.toast("Your place was not shared."); }, {timeout: 12000}); };
    var ch = $("mpc-cities"); ch.innerHTML = CITIES.map(function (c, i) { return "<button type='button' class='mp-chip' data-c='" + i + "'>" + esc(c[0]) + "</button>"; }).join(""); api.qa("[data-c]", ch).forEach(function (b) { b.onclick = function () { cityGo(CITIES[+b.dataset.c]); box.scrollIntoView({block: "nearest", behavior: "smooth"}); }; });
    document.addEventListener("visibilitychange", function () { lastT = 0; if (!document.hidden) wake(); });
  }

  return {
    enter: function (link) {
      init(); on = true; box.hidden = false; lastT = 0; keys = {}; paintMode();
      if (link) { go(link); return; }
      if (F) { size(); wake(); return; }
      var l = O.last, v = l && C.fromLink(l.at, l.m, l.sun); if (v) { v.name = l.name || ""; v.md = null; go(v); } else cityGo(CITIES[0]);
    },
    leave: function () { on = false; dayPlay = false; keys = {}; box.hidden = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } },
    resize: function () { if (on) size(); },
    show: function (lat, lon, name) { return {lat: lat, lon: lon, name: name || "", dist: 750, hd: 0, mode: "orbit"}; },
    parse: C.fromLink,
    // for checks in a hidden pane, where requestAnimationFrame does not run
    dbg: {step: function (dt) { return frame(dt || 0.016, 40); }, get P() { return P; }, get tgt() { return tgt; }, get mode() { return mode; }, setMode: setMode, go: go, city: cityGo, link: linkTo, png: png, pick: pick, info: info, ground: ground, near: near, inBld: inBld, O: O, light: light, size: size, keys: function (k) { keys = k; }, render: render,
      get st() { var tr = renderer ? renderer.info : null; return {ready: ready, left: work.left, pct: work.pct, inflight: inflight, pieces: pcs.size, tiles: tiles.size, calls: tr && tr.render.calls, tris: tr && tr.render.triangles, tex: tr && tr.memory.textures, dprCut: dprCut, errBld: errBld, errBase: errBase, e0: e0}; }}
  };
};
