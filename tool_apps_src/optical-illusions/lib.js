/* MES Optical Illusions: the exact geometry and colours behind every picture (pure, no DOM; tests: node tool_apps_src/optical-illusions-tests.js).
   The drawing code takes its lengths and greys from here, so what the tests prove is what is on the screen.
   Coordinates are "picture units": the origin is the middle of the picture and at least 640 x 480 units are always visible. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.MESIllusion = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var L = {}, PI = Math.PI;
  L.MAX_HZ = 3;                       // nothing on the page may flash faster than this at any one spot
  L.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  L.lerp = function (a, b, t) { return a + (b - a) * t; };
  L.ease = function (t) { t = L.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  L.seg = function (p, a, b) { return L.ease((p - a) / (b - a)); };   // the part of the "Prove it" slider between a and b
  L.mod = function (a, n) { return ((a % n) + n) % n; };
  L.rng = function (seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  L.dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };

  /* ---------- colours ---------- */
  L.rgb = function (c, a) { return a == null ? 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')' : 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
  L.grey = function (v) { v = Math.round(v); return [v, v, v]; };
  L.mix = function (a, b, t) { return [0, 1, 2].map(function (i) { return Math.round(L.lerp(a[i], b[i], t)); }); };
  L.luma = function (c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; };
  // checker shadow: a light tile in shadow has exactly the grey of a dark tile in the light
  L.CHECKER = { light: 200, dark: 120, shade: 0.6 };
  L.checker = function (diff) {
    var c = L.CHECKER, b = Math.round(c.light * c.shade) + (diff || 0);
    return { lightLit: c.light, darkLit: c.dark, lightShade: b, darkShade: Math.round(c.dark * c.shade), a: c.dark, b: b };
  };
  // the board: which tiles are light, and which of them lie wholly in the shadow (a diagonal band)
  L.boardLight = function (i, j) { return (i + j) % 2 === 0; };
  L.CONTRAST = 128;                   // the one grey of every patch in "simultaneous contrast"
  L.WHITE = 128;                      // the one grey of White's illusion
  L.SPREAD = { flat: 148 };           // Cornsweet: both halves
  // Cornsweet brightness at distance x from the edge: only the ramps differ from the flat grey
  L.cornsweet = function (x, amp, width) { var d = Math.abs(x); if (d >= width) return L.SPREAD.flat; var u = 1 - d / width; return L.SPREAD.flat + (x < 0 ? 1 : -1) * amp * u * u; };
  L.machSteps = function (n) { var o = []; for (var i = 0; i < n; i++) o.push(Math.round(60 + 170 * i / (n - 1))); return o; };
  // the "red" picture: laying a blue-green film (0, 190, 200) over a colour leaves red no stronger than green or blue
  L.veil = function (c, a) { a = a == null ? 0.5 : a; var f = [0, 190, 200]; return c.map(function (v, i) { return Math.round(v * (1 - a) + f[i] * a); }); };
  L.APPLE = { red: [204, 32, 38], redHi: [238, 96, 92], redLo: [150, 18, 28], leaf: [62, 140, 52], leafHi: [120, 178, 80], stem: [96, 66, 40], cloth: [240, 232, 214], cloth2: [206, 196, 176], bowl: [250, 246, 238], bowlLo: [176, 168, 156], wall: [208, 200, 186] };
  // after-image pictures: opposite colours of the same brightness, and the plain grey version
  L.opposite = function (c, k) { var y = L.luma(c); k = k == null ? 1 : k; var o = c.map(function (v) { return y - (v - y) * k; }); return o.map(function (v) { return Math.round(L.clamp(v, 0, 255)); }); };
  L.greyOf = function (c) { return L.grey(L.luma(c)); };

  /* ---------- lengths, sizes, angles ---------- */
  L.muller = function (diff) { var n = 300; return { a: n, b: n + (diff || 0), ya: -80, yb: 80 }; };
  L.ebb = function (diff) { return { xa: -146, xb: 180, ra: 36, rb: 36 + (diff || 0) }; };
  L.ponzo = function (diff) { return { ya: -110, yb: 120, a: 150, b: 150 + (diff || 0) }; };
  L.tee = function (diff) { return { h: 280, v: 280 + (diff || 0) }; };
  // Shepard's tables: ONE parallelogram, drawn twice; the second is only turned
  L.SHEPARD = { s: 124, l: 222, ang: 62 * PI / 180 };
  L.shepard = function (which, q) {
    var o = L.SHEPARD, ll = o.l * (which === 1 && q ? q : 1), u = [o.s, 0], v = [ll * Math.cos(o.ang), -ll * Math.sin(o.ang)];
    if (which === 1) { var c = Math.cos(o.ang), s = Math.sin(o.ang), rot = function (p) { return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }; u = rot(u); v = rot(v); }
    var mx = (u[0] + v[0]) / 2, my = (u[1] + v[1]) / 2;
    return [[0, 0], u, [u[0] + v[0], u[1] + v[1]], v].map(function (p) { return [p[0] - mx, p[1] - my]; });
  };
  L.polySides = function (p) { return p.map(function (a, i) { return L.dist(a, p[(i + 1) % p.length]); }); };
  L.polyArea = function (p) { var s = 0; p.forEach(function (a, i) { var b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; }); return Math.abs(s) / 2; };
  L.jastrow = function () { return { R: 330, r: 230, half: 26 * PI / 180, drop: 118 }; };
  // Poggendorff: the slanted line enters at the left edge of the bar and must leave where it really goes
  L.pogg = function (ang, w) { var t = Math.tan(ang * PI / 180); return { m: -t, w: w, yl: t * w / 2, yr: -t * w / 2 }; };
  L.zollner = function (n, gap) { var o = []; for (var i = 0; i < n; i++) o.push((i - (n - 1) / 2) * gap); return o; };
  L.fraserRings = function (n) { var o = []; for (var i = 0; i < n; i++) o.push(222 * Math.pow(0.76, i)); return o; };
  // one tilted piece of cord on a ring: it starts inside the circle and ends outside, and its middle is on the circle
  L.fraserCord = function (r, th, step, tilt) { var d = r * step * Math.tan(tilt); return { r0: r - d / 2, r1: r + d / 2, a0: th - step * 0.62, a1: th + step * 0.62 }; };

  /* ---------- motion ---------- */
  // Tusi: every dot goes to and fro on its own straight line; together they lie on one rolling circle
  L.tusi = function (i, n, t, R) { var a = PI * i / n, d = R * Math.cos(t - a); return { x: d * Math.cos(a), y: d * Math.sin(a), a: a }; };
  L.tusiCircle = function (t, R) { return { x: R / 2 * Math.cos(t), y: R / 2 * Math.sin(t), r: R / 2 }; };
  L.pingpong = function (t, period) { var u = L.mod(t / period, 1); return u < 0.5 ? u * 2 : 2 - u * 2; };
  L.HZ = {                            // flashes per second at one spot, worst case of each moving picture's sliders
    spiral: function (arms, rev) { return arms * Math.abs(rev); },
    stripes: function (speed, period) { return Math.abs(speed) / period; },
    lilac: function (n, step) { return 1 / (n * step); },
    swirl: function (rad, rmax, gap) { return Math.abs(rad) * rmax / gap; }
  };
  // confetti: two sets of random pieces, spread the same way; which set shows at a spot depends on the hidden shape
  L.confetti = function (n, W, H, seed, colours) {
    var r = L.rng(seed), o = { n: n, x: new Float32Array(n), y: new Float32Array(n), a: new Float32Array(n), c: new Uint8Array(n) };
    for (var i = 0; i < n; i++) { o.x[i] = r() * W; o.y[i] = r() * H; o.a[i] = r() * PI; o.c[i] = Math.floor(r() * colours); }
    return o;
  };
  // point-light walker: 13 joints of a figure walking on the spot, side view, metres-ish units (up = negative y)
  L.JOINTS = ['head', 'shR', 'elR', 'waR', 'shL', 'elL', 'waL', 'hipR', 'knR', 'anR', 'hipL', 'knL', 'anL'];
  L.BONES = [['head', 'shR'], ['head', 'shL'], ['shR', 'elR'], ['elR', 'waR'], ['shL', 'elL'], ['elL', 'waL'], ['shR', 'hipR'], ['shL', 'hipL'], ['hipR', 'knR'], ['knR', 'anR'], ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'hipL']];
  L.LIMB = { thigh: 92, shin: 90, upper: 62, fore: 58, trunk: 112 };
  L.walker = function (t) {
    var J = {}, m = L.LIMB, bob = -5 * Math.cos(2 * t * 2 * PI);
    function leg(ph, s, dx) {
      var th = 0.06 + 0.42 * Math.sin(ph), kn = 0.12 + 0.95 * Math.pow(Math.max(0, Math.sin(ph + 2.05 - PI / 2 + 0.55)), 2) * 1;
      var hx = dx, hy = bob, kx = hx + m.thigh * Math.sin(th), ky = hy + m.thigh * Math.cos(th), sh = th - kn;
      J['hip' + s] = [hx, hy]; J['kn' + s] = [kx, ky]; J['an' + s] = [kx + m.shin * Math.sin(sh), ky + m.shin * Math.cos(sh)];
    }
    function arm(ph, s, dx) {
      var a = 0.02 + 0.42 * Math.sin(ph), e = a + 0.35 + 0.18 * Math.sin(ph), x = dx + 6, y = bob - m.trunk;
      J['sh' + s] = [x, y]; J['el' + s] = [x + m.upper * Math.sin(a), y + m.upper * Math.cos(a)]; J['wa' + s] = [J['el' + s][0] + m.fore * Math.sin(e), J['el' + s][1] + m.fore * Math.cos(e)];
    }
    var ph = 2 * PI * t;
    leg(ph, 'R', -5); leg(ph + PI, 'L', 5); arm(ph + PI, 'R', -7); arm(ph, 'L', 7);
    J.head = [12, bob - m.trunk - 46];
    return J;
  };
  // dots on a turning globe, seen from far away: the picture is the same whether it turns left or right
  L.globe = function (n, seed) { var r = L.rng(seed), o = []; for (var i = 0; i < n; i++) { var z = r() * 2 - 1, a = r() * 2 * PI, s = Math.sqrt(1 - z * z); o.push([s, a, z]); } return o; };
  L.globeAt = function (d, ang) { return { x: d[0] * Math.sin(d[1] + ang), y: d[2], z: d[0] * Math.cos(d[1] + ang) }; };
  // blind spot: the optic disc sits about 15.5 degrees to the side of where you look
  L.BLIND = 15.5;
  L.blindDistance = function (sepCm) { return sepCm / Math.tan(L.BLIND * PI / 180); };

  /* ---------- impossible things in real 3D ---------- */
  L.ISO = { yaw: PI / 4, pitch: Math.atan(Math.SQRT1_2) };           // the one direction from which they work
  // flat (parallel) camera: x, y on the floor, z up. d grows towards the viewer
  L.cam = function (yaw, pitch) {
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return function (p) { var a = p[0] * cy - p[1] * sy, b = p[0] * sy + p[1] * cy; return { x: a, y: b * sp - p[2] * cp, d: b * cp + p[2] * sp }; };
  };
  // Penrose triangle as a real object: three straight arms of n cubes, x then y then z, that never meet
  L.tribar = function (n) {
    var c = [], i;
    for (i = 0; i <= n; i++) c.push([i, 0, 0]);
    for (i = 1; i <= n; i++) c.push([n, i, 0]);
    for (i = 1; i <= n; i++) c.push([n, n, i]);
    return c;                        // the first and the last cube are n*(1,1,1) apart = straight along the line of sight
  };
  // Penrose stairs: steps along +x, +y, -x, -y, every one higher than the last; ends d*(1,1) nearer and d higher
  L.STAIR = { sides: [6, 5, 3, 2] };
  L.stairs = function () {
    var s = L.STAIR.sides, N = s[0] + s[1] + s[2] + s[3], d = s[0] - s[2], rise = d / N, o = [], x = 0, y = 0, dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]], i = 0;
    dirs.forEach(function (v, k) { for (var j = 0; j < s[k]; j++) { o.push([x, y, i * rise]); x += v[0]; y += v[1]; i++; } });
    return { steps: o, end: [x, y, i * rise], rise: rise, n: N };
  };

  /* ---------- hidden pictures ---------- */
  // single-image stereogram (Thimbleby, Inglis & Witten style linking): out[y*w+x] = colour index; depth(x, y) 0..1
  L.stereo = function (w, h, period, relief, depth, seed, colours) {
    var out = new Uint8Array(w * h), r = L.rng(seed), same = new Int32Array(w), x, y;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) same[x] = x;
      for (x = 0; x < w; x++) {
        var s = Math.round(period - relief * depth(x, y)), l = x - (s >> 1), rr = l + s;
        if (l >= 0 && rr < w) { var k = same[l]; while (k !== l && k !== rr) { if (k < rr) { l = k; k = same[l]; } else { same[l] = rr; l = rr; rr = k; k = same[l]; } } same[l] = rr; }
      }
      for (x = w - 1; x >= 0; x--) out[y * w + x] = same[x] === x ? Math.floor(r() * colours) : out[y * w + same[x]];
    }
    return out;
  };
  L.boxBlur = function (a, w, h, r, times) {
    var b = new Float32Array(a.length), x, y, i, s; r = Math.round(r); if (r < 1) return a;
    for (var n = 0; n < (times || 3); n++) {
      for (y = 0; y < h; y++) { s = 0; for (i = -r; i <= r; i++) s += a[y * w + L.clamp(i, 0, w - 1)]; for (x = 0; x < w; x++) { b[y * w + x] = s / (2 * r + 1); s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
      for (x = 0; x < w; x++) { s = 0; for (i = -r; i <= r; i++) s += b[L.clamp(i, 0, h - 1) * w + x]; for (y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    }
    return a;
  };

  /* ---------- quiz: sometimes there IS a difference, so "the same" is not always right ---------- */
  // kind = illusion id; opts = the answers offered; the answer is worked out from the same numbers the picture uses
  L.QUIZ = [
    { id: 'muller', ask: 'Which line is longer, not counting the arrow heads?', opts: ['Top', 'Bottom', 'The same'], diffs: [0, 0, 26, -26], ans: function (d) { var g = L.muller(d); return g.a > g.b ? 0 : g.a < g.b ? 1 : 2; }, trap: 1 },
    { id: 'checker', ask: 'Which square is darker?', opts: ['A', 'B', 'The same'], diffs: [0, 0, 0, -30, 30], ans: function (d) { var g = L.checker(d); return g.a < g.b ? 0 : g.b < g.a ? 1 : 2; }, trap: 0 },
    { id: 'ebbinghaus', ask: 'Which orange circle is bigger?', opts: ['Left', 'Right', 'The same'], diffs: [0, 0, -5, 5], ans: function (d) { var g = L.ebb(d); return g.ra > g.rb ? 0 : g.rb > g.ra ? 1 : 2; }, trap: 1 },
    { id: 'contrast', ask: 'Which small square is lighter?', opts: ['Left', 'Right', 'The same'], diffs: [0, 0, 26, -26], ans: function (d) { return d < 0 ? 0 : d > 0 ? 1 : 2; }, trap: 0 },
    { id: 'zollner', ask: 'Are the long lines parallel?', opts: ['Yes', 'No'], diffs: [0, 0, 4], ans: function (d) { return d ? 1 : 0; }, trap: 1 },
    { id: 'shepard', ask: 'Which table top is longer?', opts: ['Blue (left)', 'Orange (right)', 'The same'], diffs: [0, 0, 1.18], ans: function (d) { var a = L.polySides(L.shepard(0)), b = L.polySides(L.shepard(1, d || 1)), m = Math.max.apply(null, a) - Math.max.apply(null, b); return Math.abs(m) < 0.01 ? 2 : m > 0 ? 0 : 1; }, trap: 0 },
    { id: 'cafe', ask: 'Are the grey lines level, or do they slope?', opts: ['Level', 'They slope'], diffs: [0, 0, 2.6], ans: function (d) { return d ? 1 : 0; }, trap: 1 },
    { id: 'munker', ask: 'How many different colours are the three balls?', opts: ['One', 'Two', 'Three'], diffs: [0, 0, 1], ans: function (d) { return d ? 1 : 0; }, trap: 2 },
    { id: 'snakes', ask: 'Is anything in this picture really moving?', opts: ['Yes', 'No'], diffs: [0, 0, 1], ans: function (d) { return d ? 0 : 1; }, trap: 0 },
    { id: 'ponzo', ask: 'Which yellow bar is longer?', opts: ['Top', 'Bottom', 'The same'], diffs: [0, 0, 18, -18], ans: function (d) { var g = L.ponzo(d); return g.a > g.b ? 0 : g.b > g.a ? 1 : 2; }, trap: 0 },
    { id: 'poggendorff', ask: 'Which line on the right carries on from the line on the left?', opts: ['Upper (A)', 'Lower (B)'], diffs: [1, 1, -1], ans: function (d) { return d > 0 ? 0 : 1; }, trap: 1 },
    { id: 'white', ask: 'Which grey pieces are darker?', opts: ['Left', 'Right', 'The same'], diffs: [0, 0, 24, -24], ans: function (d) { return d > 0 ? 0 : d < 0 ? 1 : 2; }, trap: 1 }
  ];
  L.quiz = function (seed, n) {
    var r = L.rng(seed), pool = L.QUIZ.slice(), o = [];
    while (o.length < n && pool.length) { var q = pool.splice(Math.floor(r() * pool.length), 1)[0], d = q.diffs[Math.floor(r() * q.diffs.length)]; o.push({ id: q.id, ask: q.ask, opts: q.opts, d: d, ans: q.ans(d), trap: q.trap }); }
    return o;
  };
  L.verdict = function (right, n) {
    var f = right / n;
    return f >= 0.9 ? ['Eagle eyes', 'You either know the tricks or you measured. Most people miss several.'] : f >= 0.7 ? ['Hard to fool', 'Your eyes were tricked now and then, like everybody\'s.'] :
      f >= 0.4 ? ['Pleasantly fooled', 'This is what a normal, healthy brain does: it guesses, and here the guesses were wrong.'] : ['Completely fooled', 'Nothing is wrong with your eyes. Your brain is just very good at filling in the real world.'];
  };
  // share link: only known settings, as short text
  L.query = function (id, knobs, vals) {
    var q = ['i=' + id]; knobs.forEach(function (k) { var v = vals[k.k]; if (v != null && v !== k.def) q.push(k.k + '=' + encodeURIComponent(v)); }); return '?' + q.join('&');
  };
  L.readKnobs = function (knobs, get) {
    var o = {}; knobs.forEach(function (k) {
      var v = get(k.k); o[k.k] = k.def; if (v == null) return;
      if (k.opts) { if (k.opts.some(function (x) { return x[0] === v; })) o[k.k] = v; }
      else if (k.text) { v = L.cleanWord(v); if (v) o[k.k] = v; }
      else if (v !== '' && isFinite(+v)) o[k.k] = L.clamp(+v, k.min, k.max);
    }); return o;
  };
  L.cleanWord = function (s) { return Array.from(String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 12).join(''); };
  return L;
});
