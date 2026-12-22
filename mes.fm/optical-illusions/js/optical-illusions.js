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

/* The catalogue: every word shown about an illusion (facts checked against the linked sources, 21 December 2026). Used by the page and by the tests. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.OIData = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var R = function (k, l, a, b, st, d, u) { return { k: k, l: l, min: a, max: b, step: st, def: d, u: u || '' }; }, O = function (k, l, o, d) { return { k: k, l: l, opts: o, def: d }; }, W = function (k, l, d) { return { k: k, l: l, text: 1, def: d }; }, B = function (k, l, d) { return { k: k, l: l, min: 0, max: 1, step: 1, def: d, bool: 1 }; };
  var SHAPES = [['bird', 'Bird'], ['cat', 'Cat'], ['fish', 'Fish'], ['heart', 'Heart'], ['word', 'My own word']];
  var wp = function (p) { return 'https://en.wikipedia.org/wiki/' + p; }, mb = function (p) { return 'https://michaelbach.de/ot/' + p + '/'; };
  var CATS = [['motion', 'Motion'], ['light', 'Brightness & colour'], ['size', 'Size, length & angle'], ['solid', 'Impossible & 3D'], ['hidden', 'Hidden & two-way'], ['after', 'After-images & your own eye']];
  var I = [
    { id: 'vanish', cat: 'motion', t: 'Pause and it vanishes', motion: 1, look: 'What is hiding in the confetti? Now press Pause.', truth: 'Every single frame is only random confetti. The shape is made of nothing but movement.',
      proof: 'The pieces that move with the hidden shape are painted yellow.', why: 'The confetti inside the shape drifts one way and the confetti around it drifts the other way. Your brain groups things that move together, so an outline appears where the two movements meet. Freeze it and there is no movement left to group: the pieces inside and outside have the same colours, sizes and spacing, so there is no edge to find.',
      debate: 'That movement alone can show a shape is well agreed. How the brain joins the many small motion signals into one object is still being worked out.', who: 'Max Wertheimer described grouping by "common fate" in 1923. Moving random-dot pictures like this one were studied by Oliver Braddick (1974) and by David Regan and Kenneth Beverley (1984), among others.', src: [['Motion-defined form', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3482144']],
      steps: ['Cover a sheet of clear plastic with random short pen strokes. Do the same on a sheet of paper.', 'Cut a bird out of the plastic sheet and lay it on the paper: it is almost impossible to see.', 'Slide the plastic bird slowly. It jumps out at once.', 'Stop moving it. It is gone again.'],
      knobs: [O('shape', 'Hidden shape', SHAPES, 'bird'), W('word', 'Your word (12 letters at most)', 'HELLO'), O('tex', 'Made of', [['confetti', 'Confetti'], ['dots', 'TV static']], 'confetti'), R('speed', 'Drift speed', 10, 90, 5, 45), R('size', 'Piece size', 8, 22, 1, 13)] },
    { id: 'waterfall', cat: 'motion', t: 'The waterfall effect', motion: 1, strong: 1, timed: 'secs', look: 'Stare at the red dot until the countdown ends. Then a still photo appears. Is it still?', truth: 'The second picture is one still image. The movement is in your brain.',
      proof: 'A fixed grid is laid over the still picture: nothing in it crosses a line.', why: 'Some brain cells answer to things moving inwards, others to things moving outwards, and normally they balance. After watching one direction for a while, that team gets tired. When the movement stops, the rested team wins for a few seconds, and a still picture seems to move the other way.',
      debate: 'Adaptation of motion-sensitive cells is widely accepted. The details, such as which brain areas do what, are complicated.', who: 'Aristotle and Lucretius mention something like it. Robert Addams described it in 1834 after watching a waterfall in Scotland.', src: [['Motion after-effect', wp('Motion_aftereffect')]],
      steps: ['Draw a thick spiral on a round piece of card.', 'Push a pencil through the middle, or put it on a slow turntable.', 'Turn it slowly and stare at the middle for 30 seconds.', 'Look at the back of your hand.'],
      knobs: [O('dir', 'The spiral moves', [['in', 'Inwards'], ['out', 'Outwards']], 'in'), R('secs', 'Stare for', 10, 40, 5, 20, ' s'), R('speed', 'Turns per second', 0.2, 1.4, 0.1, 0.7)] },
    { id: 'snakes', cat: 'motion', t: 'Wheels that turn by themselves', look: 'Let your eyes wander over the wheels. Which ones turn?', truth: 'None. This is a still picture; not one pixel changes.', note: 'If it makes you feel queasy, look away: a still picture can do that.',
      proof: 'The order of the four colours is swapped in every second piece. The same colours are there, but the turning stops.', why: 'Each ring repeats black, blue, white, yellow. The strongest contrasts (black and white) seem to reach the brain at a slightly different time from the weaker ones (blue and yellow). Out of the corner of your eye that tiny delay looks just like real movement, always in the direction set by the order of the colours.',
      debate: 'What sets it off is argued about: slow drifts of the eye, or blinks and tiny eye jumps (Otero-Millan and others, 2012). Some people hardly see it.', who: 'Akiyoshi Kitaoka made the famous "Rotating Snakes" in 2003. It builds on work by Alex Fraser and Kimerly Wilcox (1979) and Jocelyn Faubert and Andrew Herbert (1999).', src: [['How snakes move (study)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6703624']],
      steps: ['Draw a circle and split it into rings, each about a quarter thinner than the last.', 'Cut every ring into equal slices.', 'Colour the slices in the order black, dark blue, white, yellow, again and again.', 'Shift every second ring by half a pattern. Look a little to one side of it.'],
      knobs: [O('dir', 'Direction of the colours', [['right', 'As drawn'], ['left', 'Reversed']], 'right')] },
    { id: 'feet', cat: 'motion', t: 'Stepping feet', motion: 1, look: 'Do the two blocks take steps, one after the other, like feet?', truth: 'Both blocks glide smoothly at exactly the same speed, side by side.',
      proof: 'The stripes fade away and the "steps" disappear.', why: 'When the front and back edges of the yellow block lie on white stripes there is almost no contrast, so its movement is hard to see and it seems to slow down. At that moment the dark block is on white too, where it stands out and looks fast. A moment later they swap.',
      debate: 'The usual explanation is that low contrast looks slower. That account has been challenged (Howe and others, 2006), and other cues probably help.', who: 'Stuart Anstis; the paper usually cited is from 2001.', src: [['Michael Bach\'s page', mb('mot-feetLin')], ['Kitaoka and Anstis review', 'https://psy.ritsumei.ac.jp/akitaoka/footsteps_illusion-JOI2021-5612-Article.pdf']],
      steps: ['Print or draw black and white stripes of equal width.', 'Cut a yellow and a dark blue strip, each as long as an exact even number of stripes.', 'Pull both across the stripes together with one ruler.', 'Watch from an arm\'s length.'],
      knobs: [R('con', 'Stripe contrast', 0, 1, 0.05, 1), R('speed', 'Speed', 15, 90, 5, 40)] },
    { id: 'barber', cat: 'motion', t: 'The barber pole', motion: 1, look: 'Which way are the stripes moving: up, or to the right?', truth: 'The stripes only ever slide to the right. The shape of the window decides what you see.',
      proof: 'The window opens up and white dots ride on the stripes, showing the real direction.', why: 'Seen through a small window, a sliding stripe looks exactly the same whether it goes right, up, or both. The brain uses the clearest clue it has: the ends of the stripes where they meet the window. In a tall window most ends slide up the long sides, so everything seems to climb.',
      debate: 'That stripe ends steer what you see is agreed; exactly how the brain weighs them is still studied. It is called the aperture problem.', who: 'J. P. Guilford wrote about the barber pole in 1929; Hans Wallach explained windows and stripes in 1935.', src: [['Barber pole illusion', wp('Barberpole_illusion')]],
      steps: ['Draw thick slanted stripes on a long strip of paper.', 'Cut a tall narrow window in a piece of card.', 'Pull the stripes sideways behind it: they seem to climb.', 'Turn the window on its side and try again.'],
      knobs: [R('ratio', 'Window: wide to tall', 0.25, 4, 0.05, 3.4), R('speed', 'Speed', 10, 90, 5, 40)] },
    { id: 'lilac', cat: 'motion', t: 'The green dot that is not there', motion: 1, look: 'Look only at the cross in the middle for 20 seconds. What colour is the dot that goes round?', truth: 'There is no green dot. There is only a gap where one lilac dot is missing.',
      proof: 'The gap is ringed: it is plain background grey. You can check it with the colour picker.', why: 'Three effects work together. The missing dot jumps round the ring, and the brain sees one moving thing. Where a lilac dot has just gone, tired eye cells leave its opposite colour, green. And if you hold your eyes still, the soft lilac dots fade out completely, leaving only the green one.',
      debate: 'The three-part recipe is agreed in outline.', who: 'Jeremy Hinton, by 2005.', src: [['Michael Bach\'s page', mb('col-lilacChaser')], ['Lilac chaser', wp('Lilac_chaser')]],
      steps: ['In any slide program, put 12 blurry lilac dots in a ring on a grey page, with a cross in the middle.', 'Copy the slide 12 times and delete one dot on each, going round the ring.', 'Play the slides at about ten a second, in a loop.', 'Stare at the cross.'],
      knobs: [O('col', 'Dot colour', [['lilac', 'Lilac'], ['blue', 'Blue'], ['yellow', 'Yellow']], 'lilac'), R('step', 'Seconds per jump', 0.08, 0.25, 0.01, 0.11, ' s')] },
    { id: 'tusi', cat: 'motion', t: 'The wheel made of straight lines', motion: 1, look: 'You see a wheel rolling inside a big circle. What path does each ball take?', truth: 'Every ball only goes back and forth on its own straight line. Nothing rolls.',
      proof: 'The straight tracks are drawn in. Follow just the red ball.', why: 'Your brain looks for the simplest story that covers all the balls at once, and "a wheel is rolling" beats "eight balls each slide on their own line". Both are true: the balls really do lie on a smaller circle at every moment, half the size of the big one.',
      debate: 'This one is geometry as much as an illusion. The seeing part is the same "moves together, belongs together" rule as in the confetti.', who: 'The astronomer Nasir al-Din al-Tusi used the geometry in 1247 to make straight motion from two circles.', src: [['Tusi couple', wp('Tusi_couple')]],
      steps: ['Draw a big circle and lines through its middle, evenly spread.', 'Put a coin on each line.', 'Move every coin along its line like a swing, each a little later than its neighbour.', 'Take a photo at each step and flip through them.'],
      knobs: [R('n', 'Balls', 2, 16, 1, 8), R('speed', 'Speed', 0.3, 2.5, 0.1, 1.3), B('circ', 'Show the small circle', 0)] },
    { id: 'mib', cat: 'motion', t: 'Dots that disappear while you look', motion: 1, strong: 1, look: 'Stare at the green dot in the middle. Do the yellow dots stay?', truth: 'The three yellow dots are drawn in every frame. Your brain deletes them.',
      proof: 'White rings mark the dots, which never stopped being there.', why: 'The turning blue pattern keeps the brain busy, while the yellow dots never change. After a few seconds the brain drops one, two or all three of them from what you are aware of, although the light still lands on your eye.',
      debate: 'Not settled. Competition for attention, filling-in after adaptation and clearing away motion smears have all been proposed.', who: 'Yoram Bonneh, Alexander Cooperman and Dov Sagi, 2001; an earlier report is by Grindley and Townsend, 1965.', src: [['The 2001 paper', 'https://doi.org/10.1038/35081073'], ['Motion-induced blindness', wp('Motion-induced_blindness')]],
      steps: ['Draw a grid of blue crosses on black card.', 'Lay clear plastic over it with three yellow dots and one green dot in the middle.', 'Turn the card slowly under the plastic.', 'Keep your eyes on the green dot.'],
      knobs: [R('speed', 'Turning speed', 0.1, 0.65, 0.05, 0.45), R('dot', 'Yellow dot size', 4, 13, 1, 7)] },
    { id: 'breathing', cat: 'motion', t: 'The breathing square', motion: 1, look: 'Does the blue square grow and shrink?', truth: 'The square turns at a steady speed and never changes its size.',
      proof: 'The orange covers become see-through, and the corners are seen to run along one circle.', why: 'Most of the time the covers hide the corners, the parts that would best tell you a stiff square is turning. What is left are pieces of the edges that slide in and out in the gaps, and the brain reads that as growing and shrinking.',
      debate: 'It shows that the brain does not simply work out the hidden shape by geometry. Why it prefers a rubbery square is still discussed.', who: 'Studied by Gerald Meyer and Thomas Dougherty and by Maggie Shiffrar and Misha Pavel in the early 1990s. We could not confirm who saw it first.', src: [['Michael Bach\'s page', mb('mot-breathingSquare')]],
      steps: ['Cut a square from blue card and pin it through the middle so it can turn.', 'Fix four smaller squares over it so that only a cross-shaped gap is left.', 'Turn the blue one slowly and steadily.', 'Now lift the covers away.'],
      knobs: [R('speed', 'Turning speed', 0.2, 1.5, 0.1, 0.8)] },
    { id: 'pinna', cat: 'motion', t: 'Rings that turn when you lean in', motion: 1, startStill: 1, look: 'Look at the dot in the middle and move your head towards the screen and back. Or press Play.', truth: 'The rings only get bigger and smaller. They never turn.',
      proof: 'Red circles show three plain rings, then the little squares are straightened and the turning stops.', why: 'Each small square is drawn with slanted light and dark edges. Cells that see only a small patch can measure movement only across an edge, so a slanted edge moving outwards looks as if it also slides sideways. Added up round the ring, that becomes turning.',
      debate: 'The mismatch between small edges and the true movement is the usual explanation; the details in the brain are open.', who: 'Baingio Pinna and Gavin Brelstaff, 2000.', src: [['Michael Bach\'s page', mb('mot-PinnaBrelstaff')]],
      steps: ['On grey paper draw two or three circles, one inside the other.', 'Place small squares along them, all tilted a little the same way; tilt the next ring the other way.', 'Make two sides of each square white and two black.', 'Look at the middle and lean in and out.'],
      knobs: [R('tilt', 'Tilt of the small squares', 0, 40, 1, 22, '°')] },

    { id: 'checker', cat: 'light', t: 'The checker shadow', look: 'Which square is darker, A or B?', truth: 'A and B are exactly the same grey.',
      proof: 'A strip of that one grey joins A to B, then everything around them fades away.', why: 'Your brain is not a light meter. It wants to know what things are made of, so it takes the shadow into account: a square that looks this grey in a shadow must really be a light one. It also compares B with its darker neighbours. Both push B towards "white".',
      debate: 'Scientists agree that surroundings decide it. How much is a clever guess about the scene, and how much is simple local contrast, is still debated.', who: 'Edward Adelson, 1995.', src: [['Adelson\'s page', 'https://persci.mit.edu/gallery/checkershadow/description']],
      steps: ['Draw a slanted chessboard with two greys, for example 200 and 120 out of 255.', 'Lay a soft shadow across it that makes everything 60% as bright: 200 becomes 120.', 'Draw something that could throw the shadow.', 'Mark a dark square in the light A, and a light square in the shadow B.'],
      knobs: [] },
    { id: 'contrast', cat: 'light', t: 'One grey, many greys', look: 'Drag the lower square slowly from side to side. Does it change?', truth: 'All three small squares are the same colour, wherever you put them: 128, 128, 128.',
      proof: 'A bar of the same grey joins the two upper squares.', why: 'Brightness is judged against what is next to it. Next to dark, a grey looks lighter; next to light, darker. Cells in the eye already compare neighbours, which sharpens edges but makes them poor at measuring.',
      debate: 'The comparing in the eye is only part of it. How you understand the scene matters as well, and theories compete.', who: 'Known to Ibn al-Haytham (11th century), Leonardo and Goethe. Michel Eugène Chevreul studied it carefully in 1839, for a dye works.', src: [['Contrast effect', wp('Contrast_effect')]],
      steps: ['Print a page that goes smoothly from black to white.', 'Cut a small square from plain grey paper.', 'Slide it across the page.', 'Then cover the page with two white sheets, leaving only the square: it is always the same.'],
      knobs: [R('con', 'Background strength', 0, 1, 0.05, 1), O('hue', 'Background', [['grey', 'Black to white'], ['colour', 'Yellow to blue']], 'grey'), B('grad', 'Smooth change', 1)] },
    { id: 'white', cat: 'light', t: 'White\'s illusion', look: 'Which grey pieces are darker, left or right?', truth: 'All the grey pieces are the same: 128, 128, 128.',
      proof: 'The stripes fade to one colour and a grey bar joins the two sides.', why: 'This one breaks the simple rule. The left pieces lie on black stripes but touch mostly white, so "contrast with the neighbours" should make them darker. They look lighter instead. The brain seems to ask which stripe a piece belongs to, and compares it with that.',
      debate: 'Unsettled. One camp explains it with filters in early vision, another with how the brain groups pieces and layers.', who: 'Michael White, 1979.', src: [['Study', 'https://journals.sagepub.com/doi/10.1068/p5414']],
      steps: ['Draw black and white stripes.', 'On the left, replace part of some black stripes with grey.', 'On the right, replace part of some white stripes with the same grey.', 'Step back and compare.'],
      knobs: [] },
    { id: 'cornsweet', cat: 'light', t: 'The edge that lies', look: 'Is the left half lighter than the right half?', truth: 'Both halves are the same grey, 148. Only a thin zone at the edge is different.',
      proof: 'A strip covers the edge, and both halves match at once.', why: 'The brain cares about edges and mostly ignores very gentle changes. It sees a sharp step in the middle, light on one side and dark on the other, misses the slow fade back, and fills in each side with the brightness found at the edge.',
      debate: 'Filling-in from the edge is one explanation. Others say the brain picks the most likely real scene, such as two surfaces under different light.', who: 'Kenneth Craik (1940), Vivian O\'Brien (1958) and Tom Cornsweet (1970).', src: [['Cornsweet illusion', wp('Cornsweet_illusion')]],
      steps: ['Fill a box with one middle grey.', 'Add a line down the middle.', 'On its left, fade from a little lighter back to the grey. On its right, from a little darker back to the grey.', 'Lay a pencil over the line.'],
      knobs: [R('amp', 'Strength at the edge', 0, 60, 2, 34), R('width', 'Width of the fade', 10, 160, 5, 90)] },
    { id: 'munker', cat: 'light', t: 'Three balls, one colour', look: 'What colours are the three balls?', truth: 'All three balls have exactly the same colour.',
      proof: 'The stripes fade away and three equal balls remain.', why: 'Thin stripes in front of a ball seem to leak into it: the ball with red stripes turns reddish, the one with green stripes greenish. Fine colour detail is seen less sharply than fine light and dark, so neighbouring colours blend.',
      debate: 'It is called colour assimilation, the opposite of contrast. The mechanism is not settled.', who: 'Hans Munker, 1970. David Novick\'s "confetti" balls made it famous again in 2018.', src: [['Novick\'s explanation', 'https://www.utep.edu/engineering/novick/colors/explanation/explanation1.html']],
      steps: ['Draw three circles in one pale colour.', 'Cover the page with thin red, green and blue stripes, in turn.', 'Let only the red stripes run over the first circle, green over the second, blue over the third.', 'Make the picture smaller: it gets stronger.'],
      knobs: [R('stripe', 'Stripe thickness', 5, 26, 1, 9), O('base', 'Real colour', [['sand', 'Sand'], ['grey', 'Grey'], ['aqua', 'Aqua']], 'sand')] },
    { id: 'redless', cat: 'light', t: 'Strawberries without red', look: 'What colour are the strawberries?', truth: 'No pixel here is red. In every one, red is the weakest of the three colours.',
      proof: 'Three pieces of strawberry are lifted out on to white, with their numbers.', why: 'The whole picture is covered with a blue-green film. The brain notices that everything is tinted, takes the tint away, and works out what the fruit must look like in normal light. That skill, colour constancy, keeps a shirt the same colour indoors and out.',
      debate: 'Colour constancy is at least part of it; knowing that strawberries are red may help. Kitaoka reports that about 8 in 10 people see red.', who: 'Akiyoshi Kitaoka\'s strawberry pictures went round the world in 2017. This drawing is our own.', src: [['Kitaoka\'s page', 'https://www.psy.ritsumei.ac.jp/akitaoka/colorconstancy6e.html']],
      steps: ['Draw something everybody knows is red.', 'Put a blue-green layer (0, 190, 200) over everything at half strength.', 'Use a colour picker on the "red" parts: they are grey-green.', 'Cut one piece out and put it on white.'],
      knobs: [R('film', 'Strength of the film', 0.5, 0.8, 0.02, 0.5)] },
    { id: 'hermann', cat: 'light', t: 'Ghosts at the crossings', look: 'Do you see grey smudges where the white streets cross? Look straight at one.', truth: 'The streets are the same pure white everywhere.',
      proof: 'The streets are bent into waves. The colours stay the same, but the ghosts go.', why: 'School books say that cells in the eye react less at a crossing, because there is more white around it. But when the streets are wavy that sum hardly changes, and yet the smudges vanish. So something further on, that likes long straight edges, must be part of it.',
      debate: 'The classic explanation (Günter Baumgartner, 1960) was refuted by János Geier\'s wavy grids (2008). What replaces it is open.', who: 'Named after Ludimar Hermann (1870). David Brewster had reported it in 1844, crediting the Rev. W. Selwyn.', src: [['Illusions Index', 'https://www.illusionsindex.org/i/hermann-grid']],
      steps: ['Draw black squares in rows, with white gaps about a sixth as wide.', 'Look at the whole picture, not at one crossing.', 'Now draw it again with wavy gaps.', 'Compare.'],
      knobs: [R('gap', 'Street width', 6, 30, 1, 15), B('inv', 'White squares', 0)] },
    { id: 'scint', cat: 'light', t: 'Count the black dots', look: 'How many black dots are there? Try to catch one.', truth: 'There are no black dots. All of them are white.',
      proof: 'The grey bars fade out and the sparkling stops.', why: 'The dots flash black only away from where you look, and jump when your eyes jump. It needs the grey bars: with white discs on bare black nothing happens.',
      debate: 'Nobody has a full explanation yet. The simple idea used for the Hermann grid does not work here either.', who: 'Elke and Bernd Lingelbach with Michael Schrauf, 1994; the paper came in 1997.', src: [['Michael Bach\'s page', mb('lum-scGrid')]],
      steps: ['Take a black page.', 'Draw a net of middle-grey bars.', 'Put a white disc on every crossing, a little wider than the bars.', 'Let your eyes wander.'],
      knobs: [R('bar', 'Bar width', 6, 26, 1, 13)] },
    { id: 'mach', cat: 'light', t: 'Mach bands', look: 'Look at one step. Is it lighter on one side and darker on the other?', truth: 'Each step is one flat grey from edge to edge.',
      proof: 'A red line shows the true brightness. Then all but one step is covered.', why: 'At every edge the brain makes the light side a little lighter and the dark side a little darker. That helps you find outlines, but it paints bands that are not there.',
      debate: 'Neighbouring eye cells holding each other back is the textbook answer, but it does not explain everything about where bands appear.', who: 'Ernst Mach, 1865.', src: [['Review', 'https://doi.org/10.3389/fnhum.2014.00843']],
      steps: ['Pick five or more greys, evenly spaced.', 'Paint them side by side with no gaps and no outlines.', 'Look at the borders.', 'Cover the neighbours with paper and the bands go.'],
      knobs: [R('n', 'Steps', 3, 16, 1, 8)] },
    { id: 'neon', cat: 'light', t: 'Neon glow', look: 'Is there a faint glowing disc in the middle?', truth: 'The white between the lines is pure white everywhere. Only the lines are coloured.',
      proof: 'The black lines fade away, and the glow goes with them.', why: 'The brain sees black lines that turn blue for a stretch and finds it more likely that a see-through blue disc lies on top. So it tints the empty paper to match.',
      debate: 'Unresolved. The glowing colour and the edge of the disc can be seen separately, so two processes may be at work.', who: 'Dario Varin, 1971; found again and named by Harrie van Tuijl, 1975.', src: [['Neon color spreading', wp('Neon_color_spreading')]],
      steps: ['Draw a net of black lines on white.', 'Draw a circle lightly in pencil.', 'Inside the circle go over the lines in light blue instead of black.', 'Rub out the pencil and hold it at arm\'s length.'],
      knobs: [O('col', 'Colour', [['blue', 'Blue'], ['orange', 'Orange'], ['green', 'Green']], 'blue'), R('size', 'Disc size', 60, 200, 5, 125)] },
    { id: 'glare', cat: 'light', t: 'Brighter than white', look: 'Is the middle brighter than the paper around it?', truth: 'The middle and the paper are the same white, 255, 255, 255. A screen cannot go higher.',
      proof: 'The petals lose their fade, and the sun goes out.', why: 'In nature, light that fades away from a spot usually means a glowing source, such as the sun in mist. The brain sees the fade and adds the glow.',
      debate: 'Your body believes it too: in a study by Bruno Laeng and Tor Endestad (2012) pupils became smaller, as if the picture were really brighter.', who: 'Daniele Zavagno, 1999. Akiyoshi Kitaoka\'s "Asahi" is the best-known version.', src: [['Pupil study', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3277565']],
      steps: ['Draw a ring of petals round an empty middle.', 'Fade every petal: strong colour outside, pure white inside.', 'Leave the middle as bare paper.', 'Look at it in a dim room.'],
      knobs: [R('n', 'Petals', 4, 24, 1, 12), O('col', 'Colour', [['sun', 'Sun'], ['blue', 'Blue'], ['black', 'Black']], 'sun')] },

    { id: 'muller', cat: 'size', t: 'Müller-Lyer arrows', look: 'Which line is longer? Move "Your match" until they look equal.', truth: 'With "Your match" at 0 both lines are 300 long.',
      proof: 'The arrow heads go and dashed lines join the ends.', why: 'Outward fins make a line look longer, inward fins shorter. One idea is that the brain reads them as corners of rooms and buildings, near and far. Another is that it cannot help mixing the fins into its estimate of where the line ends.',
      debate: 'No explanation is generally accepted. The popular claim that people without square buildings do not see it was challenged by Dorsa Amir and Chaz Firestone in 2025.', who: 'Franz Carl Müller-Lyer, 1889.', src: [['Michael Bach\'s page', mb('sze-muelue')], ['Amir & Firestone 2025', 'https://perception.jhu.edu/files/PDFs/25_MullerLyer/AmirFirestone_MullerLyer_2025_PsychReview.pdf']],
      steps: ['Draw two lines of the same length with a ruler.', 'Give one arrow heads that point outwards, like ↔.', 'Give the other fins that open outwards, like >–<.', 'Ask a friend, then hand over the ruler.'],
      knobs: [R('match', 'Your match (lower line)', -80, 40, 1, 0), R('ang', 'Fin angle', 10, 80, 1, 40, '°'), R('fin', 'Fin length', 0, 70, 1, 46)], measure: { base: 300, word: 'line' } },
    { id: 'ebbinghaus', cat: 'size', t: 'Ebbinghaus circles', look: 'Which orange circle is bigger?', truth: 'Both orange circles are 72 across.',
      proof: 'The grey circles fade and two lines run along the tops and bottoms.', why: 'Size is judged against the company something keeps. Among giants a circle looks small, among dwarfs it looks big.',
      debate: 'Size contrast is only part of it: how near the outer circles sit matters as well. Whether your hand is fooled as much as your eye has been argued about for decades.', who: 'Named after Hermann Ebbinghaus, who seems never to have published it. The oldest print found is by Armand Thiéry, 1896; Edward Titchener made it famous in 1901.', src: [['History (PDF)', 'https://www.gestalttheory.net/uploads/pdf/GTH-Archive/Vicario2008Optical-GeometricalIllusions.pdf']],
      steps: ['Draw round the same coin twice.', 'Put six big circles round the first one.', 'Put eight small circles close round the second.', 'Compare.'],
      knobs: [R('str', 'Difference of the outer circles', 0, 1, 0.05, 0.85)] },
    { id: 'dynebb', cat: 'size', t: 'The circle that grows (but does not)', motion: 1, look: 'Keep your eyes on the red dot at the bottom. Does the orange circle change size?', truth: 'The orange circle is 68 across in every frame.',
      proof: 'A frame of fixed size travels with it.', why: 'It is the Ebbinghaus trick on the move. While everything slides and the outer circles swell, the brain is unsure of the true size of the middle one and leans much more on its surroundings.',
      debate: 'That movement strengthens it is clear; why is still being studied.', who: 'Christopher Blair, Gideon Caplovitz and Ryan Mruczek; winner of the Best Illusion of the Year contest, 2014.', src: [['The paper', 'https://www.frontiersin.org/articles/10.3389/fnhum.2015.00077']],
      steps: ['In a slide program make an orange circle with eight grey ones round it.', 'On the next slide move the group and make only the grey ones bigger and further out.', 'Use a smooth "morph" between the slides.', 'Look beside it while it plays.'],
      knobs: [R('speed', 'Speed', 0.5, 2.5, 0.1, 1.4)] },
    { id: 'ponzo', cat: 'size', t: 'The railway (Ponzo)', look: 'Which yellow bar is longer?', truth: 'Both bars are 150 long.',
      proof: 'The railway fades and red lines join the ends.', why: 'The rails say "far away" at the top. Something far away that fills as much of your eye as something near must be bigger, so the brain enlarges the upper bar.',
      debate: 'Depth is the favourite explanation, but the effect also appears with two plain slanted lines, where the gap to the lines may matter more.', who: 'Named after Mario Ponzo (1912), but Armand Thiéry and Edmund Sanford had shown such figures in the 1890s.', src: [['History (PDF)', 'https://www.research.unipd.it/bitstream/11577/3495721/4/PonzoV9noTrackChanges.pdf']],
      steps: ['Draw two lines that lean together, like rails.', 'Add sleepers that get closer together towards the top.', 'Lay two equal strips of paper across, one high and one low.', 'Swap the strips.'], knobs: [] },
    { id: 'tee', cat: 'size', t: 'Up looks longer', look: 'Move "Your match" until both lines look equally long.', truth: 'At 0 both lines are 280 long, but the upright one looks longer.',
      proof: 'The upright line tips over and lies on the flat one.', why: 'Most people see upright lines as a little longer than flat ones, and a line that is cut in two as shorter. Here both help the upright line.',
      debate: 'Not well understood. The wide shape of our field of view, perspective and the eye\'s optics have all been suggested.', who: 'Adolf Fick, 1851.', src: [['Study of several illusions', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5484433']],
      steps: ['Draw a flat line.', 'From its middle draw an upright line that looks just as long.', 'Measure both.', 'Most people draw the upright one too short.'],
      knobs: [R('match', 'Your match (upright line)', -100, 40, 1, 0)], measure: { base: 280, word: 'upright line' } },
    { id: 'shepard', cat: 'size', t: 'Shepard\'s tables', look: 'Would the blue table top fit on the orange one?', truth: 'Exactly. They are the same shape; one is only turned.',
      proof: 'The blue top is turned and laid on the orange one.', why: 'You see two tables in a room, not two flat shapes. The long side of the blue table runs away from you, so the brain stretches it, and it widens the orange one. You cannot switch this off, even when you know.',
      debate: 'The brain\'s 3D reading is the usual reason, but a 2026 study says depth alone cannot explain all of it.', who: 'Roger Shepard; an early form in 1981, the tables in his book "Mind Sights", 1990.', src: [['Michael Bach\'s page', mb('sze-ShepardTables')]],
      steps: ['Cut two equal slanted shapes (parallelograms) out of card.', 'Stick one down so that its long side points away from you.', 'Turn the other so that its long side is level.', 'Draw legs under both.'], knobs: [] },
    { id: 'cafe', cat: 'size', t: 'The café wall', look: 'Do the grey lines slope?', truth: 'All the grey lines are level and parallel.',
      proof: 'The bricks slide into line and red rulers are laid on top.', why: 'Where a black and a white brick meet with a thin grey line between them, small cells in the eye pick up a tiny slanted piece. The pieces line up like the strands of a rope, and the brain follows the slant. It needs the shifted bricks and a grey line that is not too thick.',
      debate: 'Richard Gregory explained it by edges "locking" across the mortar; others by simple filters in the eye. The second idea now has strong support.', who: 'Richard Gregory and Priscilla Heard, 1979, after a tiled café in Bristol. Hugo Münsterberg drew a relative of it in 1897.', src: [['Gregory\'s paper', 'http://www.richardgregory.org/papers/cafe_wall/cafe-wall_all.htm']],
      steps: ['Draw level grey lines, evenly spaced.', 'Fill each row with black and white bricks.', 'Shift the second row by half a brick, the third by a whole one, the fourth by half again.', 'Make the lines thicker or black and watch the slope vanish.'],
      knobs: [R('shift', 'Brick shift', 0, 54, 1, 27), R('mortar', 'Line thickness', 0, 10, 0.5, 2.5)] },
    { id: 'zollner', cat: 'size', t: 'Zöllner\'s lines', look: 'Are the long lines parallel?', truth: 'They are exactly parallel, 62 apart from top to bottom.',
      proof: 'The short strokes fade and the gaps are measured.', why: 'The brain makes sharp angles look a little wider than they are. Each short stroke pushes the long line a bit away from it, and since neighbours have strokes the other way, the lines seem to lean in turn. It is strongest when the whole picture is tilted.',
      debate: 'Unsettled: cells for different slants holding each other back is one idea, a wrong sense of depth another.', who: 'Johann Karl Friedrich Zöllner, 1860, who noticed it on a cloth pattern.', src: [['Zöllner illusion', wp('Z%C3%B6llner_illusion')]],
      steps: ['Draw parallel lines with a ruler.', 'Cross the first with many short slanted strokes.', 'Cross the next with strokes slanted the other way, and so on.', 'Turn the page to 45 degrees.'],
      knobs: [R('ang', 'Angle of the strokes', 15, 85, 1, 35, '°'), R('turn', 'Tilt the picture', 0, 90, 1, 45, '°')] },
    { id: 'hering', cat: 'size', t: 'Bent by rays (Hering)', look: 'Do the red lines bulge in the middle?', truth: 'Both red lines are perfectly straight, 124 apart everywhere.',
      proof: 'The rays fade and the gap is measured in three places.', why: 'The rays meet the red lines at many different angles, and sharp angles look wider than they are. Each crossing bends the line a little, and together they make a bow. Choose the square to see how a background can warp any shape.',
      debate: 'Hering himself blamed the angles. Others think the rays look like rushing forward, and the brain draws what it expects a moment later.', who: 'Ewald Hering, 1861. The square and circle version follows William Orbison, 1939.', src: [['Orbison illusion', wp('Orbison_illusion')], ['Study of several illusions', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5484433']],
      steps: ['Draw many rays through one point.', 'With a ruler draw two straight lines, left and right of the point.', 'Look at the middle.', 'Lay the ruler on again.'],
      knobs: [O('kind', 'Shape on top', [['lines', 'Two lines'], ['square', 'Square and circle']], 'lines'), R('n', 'Rays', 4, 60, 2, 34)] },
    { id: 'poggendorff', cat: 'size', t: 'The broken line', look: 'The black line passes behind the bar. Does it come out as A or as B?', truth: 'It comes out as A, the red one.',
      proof: 'The bar turns to glass and a green line runs straight through.', why: 'Most people pick the lower line. The brain seems to misjudge the angle at the bar, and a wide gap makes the small error big.',
      debate: 'Wrong angles, wrong depth and blur have all been proposed. None explains every version.', who: 'Johann Poggendorff, 1860, who spotted it in the figure Zöllner had sent him.', src: [['Poggendorff illusion', wp('Poggendorff_illusion')]],
      steps: ['Draw a slanted line with a ruler.', 'Lay a wide strip of paper across its middle.', 'Draw a second line on one side, a little lower.', 'Ask which one goes on. Lift the strip.'],
      knobs: [R('width', 'Width of the bar', 40, 260, 5, 150), R('ang', 'Slant of the line', 10, 60, 1, 38, '°')] },
    { id: 'fraser', cat: 'size', t: 'The spiral that is not one', look: 'Follow the spiral with your finger. Where does it end?', truth: 'There is no spiral. These are separate circles, one inside the other.',
      proof: 'Each circle is traced in colour and closes on itself. Then the cords are straightened.', why: 'Every circle is a "twisted cord": short pieces that all tilt inwards a little. Cells that see only a small patch report the tilt, and adding them up gives a spiral. No cell sees the whole circle close.',
      debate: 'The tilted pieces are agreed to be the cause.', who: 'James Fraser, 1908.', src: [['Fraser spiral', wp('Fraser_spiral_illusion')]],
      steps: ['Draw circles, one inside the other.', 'Along each circle draw short thick strokes, all tilted a little inwards, black and white in turn.', 'Add a chequered background with the same twist.', 'Hide the pencil circles.'],
      knobs: [R('tilt', 'Tilt of the cords', 0, 40, 1, 26, '°')] },
    { id: 'jastrow', cat: 'size', t: 'Jastrow\'s tracks', look: 'Which piece is longer? Drag the blue one on to the yellow one.', truth: 'They are two copies of one shape.',
      proof: 'The blue piece slides up and fits.', why: 'You compare the edges that lie next to each other: the short inner edge of the upper piece with the long outer edge of the lower one. So the lower piece looks longer, and it swaps when you swap them.',
      debate: 'There is no complete explanation.', who: 'Joseph Jastrow, 1892; Müller-Lyer had published it in 1889. Toy railway tracks do it too.', src: [['Michael Bach\'s page', mb('geom-Jastrow')]],
      steps: ['Cut a piece of a ring out of card.', 'Draw round it and cut out a second one.', 'Lay one above the other, curved the same way.', 'Swap them and watch the longer one change.'], knobs: [] },
    { id: 'leaning', cat: 'size', t: 'The leaning twin towers', look: 'Which tower leans more?', truth: 'It is the same picture twice.',
      proof: 'One picture slides over the other.', why: 'Two real towers side by side, seen from below, seem to come together at the top. These two do not come together, so the brain decides that the right one must be leaning away.',
      debate: 'That explanation has been disputed (Lydia Maniatis, 2008, blames the way the slanted lines contrast).', who: 'Frederick Kingdom, Ali Yoonessi and Elena Gheorghiu, 2007, with two copies of a photo of the Leaning Tower of Pisa. Our tower is drawn by code.', src: [['The paper (PDF)', 'http://mvr.mcgill.ca/Fred/Papers/KingdomYoonessiGheorghiu_2007.pdf']],
      steps: ['Take a photo of a tall building from close by, looking up, a little from the side.', 'Copy it.', 'Put both copies side by side with no gap.', 'Ask which one leans more.'], knobs: [R('gap', 'Gap between the photos', 0, 120, 5, 0)] },

    { id: 'penrose', cat: 'solid', t: 'The impossible triangle', look: 'Could you build this out of wood? Drag the picture to walk round it.', truth: 'Yes! But it only works from one spot. It is three straight arms with a big gap.',
      proof: 'You walk round the object until the gap shows.', why: 'Each corner on its own is perfectly normal. The brain checks corners one at a time, trusts that touching lines really touch, and never notices that the three do not add up. Here you see a real 3D object, drawn with real geometry; from exactly the right place its far ends line up.',
      debate: 'That the parts make sense and the whole does not is agreed.', who: 'Oscar Reutersvärd drew it in 1934; Lionel and Roger Penrose published it in 1958. M. C. Escher used it in "Waterfall".', src: [['Penrose triangle', wp('Penrose_triangle')]],
      steps: ['Glue cubes into a straight arm. At its end add a second arm at a right angle.', 'At the end of that one add a third arm, pointing straight up.', 'Close one eye and move until the two loose ends line up.', 'Cut a notch in the last cube so that the first arm seems to pass in front. Take a photo.'],
      knobs: [R('n', 'Cubes along each side', 3, 9, 1, 4)] },
    { id: 'stairs', cat: 'solid', t: 'The endless stairs', motion: 1, look: 'The ball climbs a step at every hop. How does it get back to where it began?', truth: 'It cannot. The last step ends 16 steps above the first.',
      proof: 'You walk round the stairs and see the gap. Now the ball has to jump.', why: 'From this one direction, a point that is higher looks the same as a point that is further back. The top of the stairs lands exactly on the bottom in the picture, and the brain joins them. Every single step is honest.',
      debate: 'It works for the same reason as the impossible triangle.', who: 'Oscar Reutersvärd drew such stairs in 1937. Lionel and Roger Penrose published them in 1958, and Escher drew "Ascending and Descending" in 1960.', src: [['Penrose stairs', wp('Penrose_stairs')]],
      steps: ['On dotted triangle paper draw a flight of 6 blocks going down to the right, each a bit higher.', 'Turn and draw 5 more, then 3, then 2.', 'The heights must add up to the shift: here 16 steps of 3/16 make 3 blocks up, hidden by 3 blocks forward.', 'Shade all tops light and all sides dark.'],
      knobs: [R('speed', 'Hops per second', 0.4, 3, 0.2, 1.4), O('dir', 'Direction', [['up', 'Up for ever'], ['down', 'Down for ever']], 'up')] },
    { id: 'blivet', cat: 'solid', t: 'Two bars or three?', look: 'Count the bars at the left end. Now count them at the right end.', truth: 'Three round bars on the left, two square ones on the right.',
      proof: 'A curtain covers one end, then the other. Each end alone is fine.', why: 'Every line does two jobs. On the left it is the edge of a round bar, on the right the edge of a square one. The brain is happy with each end and only trips over the middle, where empty space turns into wood.',
      debate: 'It shows that we do not check a drawing as a whole. Nobody knows who invented it.', who: 'Origin unknown. D. H. Schuster wrote about it in 1964 after seeing it in an advertisement.', src: [['Impossible trident', wp('Impossible_trident')]],
      steps: ['Draw six level lines, evenly spaced.', 'On the left close them in pairs with three ovals.', 'On the right join the 3rd to the 5th and the 2nd to the 6th with upright lines.', 'Add three short slanted lines to finish the square bars.'], knobs: [] },
    { id: 'bumps', cat: 'solid', t: 'Bumps or holes?', look: 'Which circles stick out and which are holes?', truth: 'The picture is flat, and the holes are bumps turned upside down.',
      proof: 'The picture turns half way round. Every hole becomes a bump and every bump a hole.', why: 'Shading alone cannot tell a bump lit from above from a hole lit from below. For millions of years light has come from the sky, so the brain assumes it comes from above. Craters on the Moon flip in the same way when a photo is upside down.',
      debate: 'The "light from above" habit is well supported. Many people expect it a little from the left; why is not clear.', who: 'David Brewster wrote about such flips in the 19th century. V. S. Ramachandran made the circles well known in 1988.', src: [['The crater illusion', 'https://earthsky.org/space/the-crater-dome-illusion/']],
      steps: ['Draw a row of circles.', 'Shade most of them from light at the top to dark at the bottom.', 'Shade a few the other way round.', 'Turn the page upside down.'],
      knobs: [O('pat', 'Pattern', [['ring', 'Ring'], ['cross', 'Cross'], ['one', 'One']], 'ring'), R('turn', 'Turn the light', 0, 180, 5, 0, '°')] },
    { id: 'necker', cat: 'solid', t: 'The cube that flips', look: 'Is the red corner at the front or at the back? Keep looking.', truth: 'Neither. Twelve lines on flat paper fit both cubes equally well.',
      proof: 'The faces are filled in: first one cube, then the other.', why: 'The drawing leaves out which face is in front. The brain hates "maybe", so it picks one cube, gets tired of it, and jumps to the other. You never see both at once.',
      debate: 'Tiring and competition between brain cells explain much of it. How far you can steer it with your will is debated.', who: 'Louis Albert Necker, a Swiss crystal researcher, 1832.', src: [['Necker cube', wp('Necker_cube')]],
      steps: ['Draw a square.', 'Draw a second one of the same size, a bit up and to the right.', 'Join the matching corners.', 'Do not rub out any lines.'], knobs: [B('dot', 'Mark a corner', 1)] },

    { id: 'kanizsa', cat: 'hidden', t: 'The triangle nobody drew', look: 'Do you see a white triangle, brighter than the paper?', truth: 'There is no triangle. There are three black shapes and three corners on plain white.',
      proof: 'The black shapes turn, and the triangle is gone.', why: 'Three discs each missing a slice, lined up perfectly by chance? The brain finds it far more likely that a white triangle lies on top, and draws in its edges for you.',
      debate: 'Cells in early vision answer to these unreal edges. Whether they work it out there or are told by higher areas is debated.', who: 'Gaetano Kanizsa, 1955. Friedrich Schumann had shown edges like these in 1900.', src: [['Illusory contours', wp('Illusory_contours')]],
      steps: ['Lightly draw a triangle in pencil.', 'Draw a black disc round each corner and leave out the part inside the triangle.', 'Rub out the triangle.', 'It is still there.'],
      knobs: [R('size', 'Disc size', 20, 78, 1, 54), B('lines', 'Show the thin corners', 1)] },
    { id: 'rubin', cat: 'hidden', t: 'Faces or a vase?', look: 'What do you see first? Can you see both at the same time?', truth: 'One outline, two pictures. The edge belongs to the faces or to the vase, never to both.',
      proof: 'Eyes are added for the faces, then flowers for the vase.', why: 'When you see a thing, its edge belongs to it, and everything behind goes on without a shape. Here both sides have a good claim to the edge, so the brain keeps changing its mind.',
      debate: 'How the brain decides who owns an edge is still being studied.', who: 'Edgar Rubin, around 1915. Older vase-and-face pictures exist.', src: [['Rubin vase', wp('Rubin_vase')]],
      steps: ['Fold a sheet in half.', 'Draw the side view of a face against the fold, nose towards it.', 'Cut along the line and unfold.', 'Lay it on dark paper.'], knobs: [B('swap', 'Swap black and white', 0)] },
    { id: 'duck', cat: 'hidden', t: 'Duck or rabbit?', look: 'Which animal is it?', truth: 'Both. Not one line changes, only your mind.',
      proof: 'The picture is tipped to help one animal. Choose which one below.', why: 'The two long parts can be a beak or ears. Once you decide, everything else falls into place: the little notch becomes a mouth or the back of a head. It shows how much of seeing is deciding.',
      debate: 'Like the cube, the two views take turns. Why some people switch faster is not fully known.', who: 'An unknown artist in the German magazine "Fliegende Blätter", 1892; Joseph Jastrow used it in 1899 and the philosopher Ludwig Wittgenstein made it famous. This one is our own drawing.', src: [['Rabbit–duck illusion', wp('Rabbit%E2%80%93duck_illusion')]],
      steps: ['Draw an egg-shaped head with an eye in the middle.', 'On the left add two long rounded shapes.', 'On the right add a small notch.', 'Show it to someone and say only "duck" or only "rabbit".'], knobs: [O('see', 'Help me see the', [['rabbit', 'Rabbit'], ['duck', 'Duck']], 'rabbit')] },
    { id: 'globe', cat: 'hidden', t: 'Which way does it turn?', motion: 1, look: 'A globe of dots. Is it turning left or right? Can you make it change?', truth: 'Both are right. From this far away, front and back look exactly the same.',
      proof: 'Near dots become big and bright, and only one direction is left.', why: 'Each dot only slides from side to side. From that the brain builds a whole ball, but nothing tells it which dots are in front. So it picks a direction and may flip without warning. Pause it and the ball collapses into flat dots.',
      debate: 'Building 3D from movement is well established; what makes it flip is still studied.', who: 'Hans Wallach and D. N. O\'Connell, 1953 (the kinetic depth effect). Nobuyuki Kayahara\'s spinning dancer (2003) uses the same trick.', src: [['Kinetic depth effect', wp('Kinetic_depth_effect')], ['Spinning dancer', wp('Spinning_dancer')]],
      steps: ['Stick small paper balls on a clear plastic ball or bottle.', 'Hang it on a string in front of a lamp and let it turn.', 'Look at the shadow on the wall.', 'Try to make the shadow turn the other way.'],
      knobs: [R('n', 'Dots', 20, 400, 10, 170), R('speed', 'Speed', 0.2, 2, 0.1, 0.8), O('see', 'Proof shows', [['right', 'One way'], ['left', 'The other way']], 'right')] },
    { id: 'walker', cat: 'hidden', t: 'A person made of 13 dots', motion: 1, look: 'Pause it: only dots. Press Play: who is there?', truth: 'There are only 13 dots. The person is in your head.',
      proof: 'The dots are joined up.', why: 'We are experts in how bodies move. From the way the dots swing together the brain finds knees, elbows and a walk in a fraction of a second. Turn it upside down and it becomes much harder: we have seldom seen people walk on the ceiling.',
      debate: 'Whether the brain uses the paths of the dots or the changing body shape is still argued.', who: 'Gunnar Johansson, 1973, who filmed people with lights on their joints in the dark.', src: [['Johansson\'s paper', 'https://link.springer.com/article/10.3758/BF03212378']],
      steps: ['Stick reflecting tape on the head, shoulders, elbows, wrists, hips, knees and ankles of a friend.', 'In a dark room point a torch from next to your phone camera.', 'Film your friend walking.', 'Pause the film: just dots.'],
      knobs: [R('speed', 'Steps speed', 0.3, 1.5, 0.05, 0.75), B('flip', 'Upside down', 0)] },
    { id: 'stereo', cat: 'hidden', t: 'Magic picture (stereogram)', look: 'Look through the screen, as if at something far behind it, until the two dots at the top become three.', truth: 'A shape floats in the pattern. The picture is flat, but each eye gets a slightly different part.',
      proof: 'The hidden depth map is shown: white is near.', why: 'The pattern repeats across the page. When your eyes aim behind it, each eye lands on a different copy, and the brain fuses them. Where the copies are a little closer together, the fused picture seems nearer.',
      debate: 'How it works is agreed. Some people cannot see it, for example if one eye does most of the work, and that is no fault.', who: 'Béla Julesz made random-dot pairs around 1960; Christopher Tyler and Maureen Clarke put both into one picture in 1979. "Magic Eye" books followed in the 1990s.', src: [['Autostereogram', wp('Autostereogram')]],
      steps: ['Fill a narrow strip with random dots.', 'Repeat the strip across the page, side by side.', 'Where something should stand out, make the repeats a little narrower.', 'Fill the small gaps with new dots.'],
      knobs: [O('shape', 'Hidden shape', SHAPES, 'heart'), W('word', 'Your word (12 letters at most)', 'HELLO'), R('period', 'Width of the repeat', 60, 160, 5, 100, ' px'), B('cross', 'For crossed eyes', 0)] },
    { id: 'hybrid', cat: 'hidden', t: 'Says NO up close, YES from afar', look: 'Read the word. Now walk away from the screen, or squint. Read it again.', truth: 'Both words are in the picture all the time: one in fine lines, one in soft shadows.',
      proof: 'The picture shrinks, which is the same as walking away.', why: 'Close up your eyes see fine lines, and fine lines win. From far away they are too small to see, and only the soft shading is left, which spells another word.',
      debate: 'Agreed: vision handles coarse and fine detail in separate channels.', who: 'Philippe Schyns and Aude Oliva, 1994; Oliva, Antonio Torralba and Schyns, 2006.', src: [['Hybrid image', wp('Hybrid_image')]],
      steps: ['Take one picture and blur it strongly.', 'Take another and keep only its fine edges ("high pass").', 'Lay the second on the first at half strength.', 'Look from near and from far.'],
      knobs: [W('near', 'Word up close', 'NO'), W('far', 'Word from afar', 'YES')] },

    { id: 'afterimage', cat: 'after', t: 'Colour a black and white picture with your eyes', timed: 'secs', motion: 1, startStill: 1, look: 'Press Play and stare at the dot until the picture changes. Keep staring!', truth: 'The second picture has no colour at all. Your eyes add it.',
      proof: 'The grey picture fades to the colours your eyes were adding.', why: 'Stare at one colour and the cells that see it tire. When you then look at grey, the cells for the opposite colour answer more strongly. The first picture has every colour turned into its opposite, so what is left over is just right for the second one.',
      debate: 'Tired cells in the eye do most of it. Whether the brain itself adds to it is still argued: there are studies on both sides.', who: 'After-images have been known since ancient times, and Ewald Hering built his theory of opposite colours on them. John Sadowski\'s castle photo made this version famous on the internet. The landscape is our own.', src: [['Eye study, 2012', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3562597'], ['Brain study, 2017', 'https://www.nature.com/articles/srep41101']],
      steps: ['Take a colourful photo.', 'Copy it, invert the colours and turn the contrast between light and dark down.', 'Make a second copy in black and white.', 'Stare at the first for 20 to 30 seconds, then switch.'],
      knobs: [R('secs', 'Stare for', 10, 40, 5, 25, ' s')] },
    { id: 'troxler', cat: 'after', t: 'Make the picture disappear', look: 'Stare at the dot and do not move your eyes. Wait 20 seconds.', truth: 'Nothing on the screen changes. The colours fade only in your mind.',
      proof: 'Rings show where the blobs were all the time.', why: 'The eye reports changes. If a soft shape stays on the same cells, they stop answering and the brain fills the place with the background. Normally tiny eye movements prevent this, and one glance to the side brings it all back.',
      debate: 'The tiring is agreed; how the brain fills in the hole is open.', who: 'Ignaz Paul Vital Troxler, a Swiss doctor, 1804.', src: [['Review', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3629042']],
      steps: ['On a pale page draw soft pastel clouds with no hard edges.', 'Leave the middle empty and put a dot there.', 'Stare at the dot from close by.', 'Blink and it all comes back.'],
      knobs: [R('str', 'Colour strength', 0.2, 1, 0.05, 0.6)] },
    { id: 'blind', cat: 'after', t: 'Find the hole in your eye', look: 'Close one eye, look at the cross with the other, and move slowly closer or further away. The red dot vanishes!', truth: 'Each eye has a real hole in its view, bigger than the full Moon looks. You never notice.',
      proof: 'A ring marks the dot that you could not see.', why: 'Where the optic nerve leaves the eye there are no light cells. It lies about 15 degrees to the outer side of where you look. The brain fills the hole with whatever is around it: switch the lines on and they run straight through the missing dot.',
      debate: 'The hole is plain anatomy. How active the filling-in is has been debated for a long time.', who: 'Edme Mariotte, a French priest and scientist, in the 1660s. Until then people thought that spot saw best of all.', src: [['Blind spot', wp('Blind_spot_(vision)')]],
      steps: ['On a card draw a cross, and a dot about 8 cm (3 in) to its right.', 'Close your left eye and look at the cross.', 'Start at arm\'s length and come closer slowly.', 'At about 30 cm (12 in) the dot is gone.'],
      knobs: [O('eye', 'Open eye', [['right', 'Right eye'], ['left', 'Left eye']], 'right'), R('sep', 'Distance cross to dot', 180, 700, 10, 300, ' px'), B('pat', 'Lines behind the dot', 0)] }
  ];
  // the guided walk: one idea per stop
  var TOUR = [['vanish', 'Seeing is grouping: things that move together belong together.'], ['checker', 'Seeing is correcting: the brain removes the shadow.'], ['munker', 'Colour is never seen alone.'], ['shepard', 'Flat drawings turn into solid things, whether you want it or not.'], ['cafe', 'Small slants add up to a big mistake.'], ['snakes', 'A still picture can feel alive.'], ['penrose', 'The brain checks the parts, not the whole.'], ['kanizsa', 'Missing pieces are filled in.'], ['lilac', 'What you stare at fades, and leaves its opposite behind.'], ['blind', 'There is a hole in your view, and you never knew.']];
  return { cats: CATS, list: I, tour: TOUR, byId: function (id) { return I.filter(function (x) { return x.id === id; })[0]; } };
});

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

/* MES Optical Illusions: the page. lib.js = maths, data.js = words, draw.js = pictures. */
(function () {
  'use strict';
  var L = window.MESIllusion, DATA = window.OIData, D = window.OIDraw, HD = window.OIHandles, $ = function (i) { return document.getElementById('oi-' + i); };
  if (!$('cv')) return;
  var cv = $('cv'), g = cv.getContext('2d', { willReadFrequently: false }), ov = $('ov'), og = ov.getContext('2d'), stage = $('stage'), view = $('view');
  // colours of the controls on the picture are set here, so the dark theme's colour step cannot touch them
  [['play', 'rgba(17,22,30,.86)', '#fff'], ['cover', 'rgba(17,22,30,.93)', '#fff'], ['go', '#ffd23f', '#111']].forEach(function (x) { $(x[0]).style.background = x[1]; $(x[0]).style.color = x[2]; });
  $('cover').querySelectorAll('div,p,strong').forEach(function (e) { e.style.color = '#fff'; });
  var calm = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var KEY = 'mes-optical-illusions:v1', SV = {}; try { SV = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(SV)); } catch (e) {} }
  var cur, S, playing = false, last = 0, raf = 0, seen = true, dirty = true, mode = 'look', tool = 'hand', anim = 0, Q = null, TR = null, pins = [], rule = null, okStrong = {};

  function defaults(it) { var o = {}; it.knobs.forEach(function (k) { o[k.k] = k.def; }); return o; }
  function state(it, k) { return { k: k || defaults(it), p: 0, t: 0, h: {}, q: null, cache: {}, W: 640, H: 480, hw: 320, hh: 240, px: 1 }; }
  function fit(s, w, h) { var z = Math.min(w / 640, h / 480); s.px = z; s.W = w / z; s.H = h / z; s.hw = s.W / 2; s.hh = s.H / 2; }
  function paint(c, ctx, s, id, w, h, dpr) {
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    fit(s, w, h); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.setTransform(s.px * dpr, 0, 0, s.px * dpr, c.width / 2, c.height / 2); ctx.save(); D[id](ctx, s); ctx.restore();
  }
  function draw() { dirty = false; var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; S.play = playing; paint(cv, g, S, cur.id, w, h, Math.min(2, window.devicePixelRatio || 1)); overlay(); }
  function kick() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    if (playing && seen && !document.hidden) { S.t += dt; if (cur.timed && S.t >= S.k[cur.timed] && !S.done) { S.done = true; playing = false; playBtn(); } dirty = true; }
    if (dirty) draw(); if (playing && seen) raf = requestAnimationFrame(tick); else last = 0;
  }
  function animP(to, ms) { cancelAnimationFrame(anim); var from = S.p, t0 = 0, s = S; if (calm.matches || document.hidden) { setP(to); return; } anim = requestAnimationFrame(function f(n) { if (s !== S) return; t0 = t0 || n; var u = Math.min(1, (n - t0) / (ms || 1700)); setP(from + (to - from) * u); if (u < 1) anim = requestAnimationFrame(f); }); }
  function setP(v) {
    S.p = L.clamp(v, 0, 1); $('p').value = Math.round(S.p * 1000); if (cur.timed && S.p > 0 && !S.after) { S.after = true; S.done = true; setPlay(false); }
    var on = S.p > 0.5; $('prove').textContent = on ? '↩ Show the illusion again' : '🔍 Prove it'; $('truth').hidden = !on || !!Q; if (on) truth(); kick();
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function truth() {
    var t = '<b>' + esc(cur.truth) + '</b> <span>' + esc(cur.proof) + '</span>', m = cur.measure; if (cur.id === 'scint' && S.count) t += ' <span>White dots on screen now: ' + S.count + '. Black: 0.</span>';
    if (m && S.k.match) t += ' <span>Your match made the ' + m.word + ' ' + Math.abs(S.k.match) + ' ' + (S.k.match < 0 ? 'shorter' : 'longer') + ' than the other one: that is ' + (Math.abs(S.k.match) / m.base * 100).toFixed(0) + '% of illusion' + (S.k.match > 0 ? ', and in the unusual direction' : '') + '.</span>'; if ($('truth').innerHTML !== t) $('truth').innerHTML = t;
  }
  function playBtn() { var b = $('play'); b.hidden = !cur.motion || !$('cover').hidden || (Q && cur.id !== 'snakes' && !cur.motion); b.textContent = playing ? '❚❚ Pause' : S.done ? '↺ Again' : '▶ Play'; }
  function setPlay(on) { if (on && S.done) { S.t = 0; S.done = false; S.after = false; if (S.p) { cancelAnimationFrame(anim); S.p = 0; $('p').value = 0; setP(0); } } playing = on; last = 0; playBtn(); kick(); }

  /* ---------- show one illusion ---------- */
  function show(id, o) {
    o = o || {}; cancelAnimationFrame(anim); cur = DATA.byId(id) || DATA.list[0]; S = state(cur, o.k); if (o.q != null) S.q = o.q; pins = []; rule = null; read();
    $('title').textContent = cur.t; $('look').textContent = cur.look; $('note').hidden = !cur.note; $('note').textContent = cur.note || ''; $('why').textContent = cur.why; $('deb').textContent = cur.debate; $('who').textContent = cur.who;
    $('src').innerHTML = 'Read more: ' + cur.src.map(function (s) { return '<a href="' + esc(s[1]) + '" target="_blank" rel="noopener">' + esc(s[0]) + '</a>'; }).join(' · ');
    $('steps').innerHTML = cur.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join(''); cv.setAttribute('aria-label', cur.t + '. ' + cur.look); $('vid').hidden = !(cur.motion && window.MediaRecorder && cv.captureStream);
    knobs(); var cover = cur.strong && !okStrong[cur.id]; $('cover').hidden = !cover; playing = !!(o.q ? cur.id === 'snakes' : cur.motion && !cover && !cur.startStill && !calm.matches); if (o.q != null && !(cur.id === 'snakes' && o.q)) playing = false; setP(0); playBtn();
    document.querySelectorAll('.oi-t').forEach(function (b) { b.setAttribute('aria-current', b.dataset.id === cur.id ? 'true' : 'false'); }); $('info').hidden = !!Q; $('knobs').hidden = !!Q; $('ask').hidden = !!Q; $('tools').hidden = !!Q; if (Q) $('title').textContent = 'Can your eyes be trusted?'; $('prev').hidden = $('next').hidden = mode !== 'look'; if (!Q && o.url !== false) url(); kick();
  }
  function url() { try { history.replaceState(null, '', location.pathname + (cur.id === DATA.list[0].id && L.query(cur.id, cur.knobs, S.k).indexOf('&') < 0 ? '' : L.query(cur.id, cur.knobs, S.k))); } catch (e) {} }
  function step(d) { var i = DATA.list.indexOf(cur); show(DATA.list[L.mod(i + d, DATA.list.length)].id); }
  function knobs() {
    var box = $('knobs'); box.innerHTML = ''; cur.knobs.forEach(function (k) {
      var d = document.createElement('div'), id = 'oi-k-' + k.k; d.className = 'oi-k'; d.dataset.k = k.k;
      if (k.opts) { d.innerHTML = '<span class="oi-kl">' + esc(k.l) + '</span><div class="tu-seg" role="group" aria-label="' + esc(k.l) + '">' + k.opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (S.k[k.k] === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>'; d.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; S.k[k.k] = b.dataset.v; d.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); words(); changed(k); }); }
      else if (k.text) { d.innerHTML = '<label for="' + id + '">' + esc(k.l) + '</label><input class="tu-input" type="text" maxlength="12" id="' + id + '" autocomplete="off">'; var t = d.querySelector('input'); t.value = S.k[k.k]; t.addEventListener('input', function () { S.k[k.k] = L.cleanWord(t.value) || k.def; if (S.k.shape && S.k.shape !== 'word') { S.k.shape = 'word'; box.querySelectorAll('[data-k=shape] button').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.v === 'word'); }); } changed(k); }); }
      else if (k.bool) { d.innerHTML = '<label class="oi-ck"><input type="checkbox"' + (S.k[k.k] ? ' checked' : '') + '> ' + esc(k.l) + '</label>'; d.querySelector('input').addEventListener('change', function (e) { S.k[k.k] = e.target.checked ? 1 : 0; changed(k); }); }
      else { d.innerHTML = '<label for="' + id + '"><span>' + esc(k.l) + '</span><output></output></label><input type="range" id="' + id + '" min="' + k.min + '" max="' + k.max + '" step="' + k.step + '">'; var r = d.querySelector('input'), out = d.querySelector('output'), f = function () { out.textContent = (+r.value) + k.u; }; r.value = S.k[k.k]; f(); r.addEventListener('input', function () { S.k[k.k] = +r.value; f(); changed(k); }); r.addEventListener('dblclick', function () { r.value = k.def; S.k[k.k] = k.def; f(); changed(k); }); }
      box.appendChild(d);
    }); words();
  }
  function words() { var w = $('knobs').querySelector('[data-k=word]'); if (w) w.hidden = S.k.shape !== 'word'; }
  var ut; function changed(k) { if (k.k === cur.timed) S.done = S.done && S.t >= S.k[k.k]; if (S.p > 0.5) truth(); if (cur.id === 'duck') $('look').textContent = cur.look; clearTimeout(ut); ut = setTimeout(url, 400); kick(); }

  /* ---------- picture tools: drag, colour picker, ruler ---------- */
  function at(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / S.px, (e.clientY - r.top - r.height / 2) / S.px]; }
  function handle(p) { var f = HD[cur.id]; if (!f || tool !== 'hand') return null; var o = f(S), best = null, bd = f.any ? 1e9 : 60; Object.keys(o).forEach(function (n) { var q = o[n], oy = f.off || [0, 0], d = f.any ? 0 : Math.hypot((q[0] + oy[0] - p[0]) / (cur.id === 'jastrow' ? 2.4 : 1), q[1] + oy[1] - p[1]); if (d < bd) { bd = d; best = { n: n, q: q, rel: true }; } }); return best; }
  function pixel(p) { var d = cv.width / stage.clientWidth, x = Math.round((p[0] * S.px + stage.clientWidth / 2) * d), y = Math.round((p[1] * S.px + stage.clientHeight / 2) * d); var c = g.getImageData(L.clamp(x, 0, cv.width - 1), L.clamp(y, 0, cv.height - 1), 1, 1).data; return [c[0], c[1], c[2]]; }
  var drag = null;
  stage.addEventListener('touchstart', function (e) { if (e.target !== cv || !e.touches[0]) return; if (tool !== 'hand' || (handle(at(e.touches[0])) && !HD[cur.id].any)) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', function (e) {
    var p = at(e); if (tool === 'pick') { if (pins.length === 2) pins = []; pins.push({ p: p, c: pixel(p) }); read(); overlay(); drag = { pick: 1 }; }
    else if (tool === 'rule') { rule = { a: p, b: p, old: rule && !rule.old ? rule : null }; if (rule.old) rule.old = { a: rule.old.a, b: rule.old.b }; drag = { rule: 1 }; }
    else { var h = handle(p); if (h) drag = { h: h, p: p, q: h.q.slice() }; } if (drag) { try { cv.setPointerCapture(e.pointerId); } catch (x) {} }
  });
  cv.addEventListener('pointermove', function (e) {
    var p = at(e); if (!drag) { cv.style.cursor = tool !== 'hand' ? 'crosshair' : handle(p) ? 'grab' : ''; return; }
    if (drag.pick) { pins[pins.length - 1] = { p: p, c: pixel(p) }; read(); overlay(); } else if (drag.rule) { rule.b = e.shiftKey ? (Math.abs(p[0] - rule.a[0]) > Math.abs(p[1] - rule.a[1]) ? [p[0], rule.a[1]] : [rule.a[0], p[1]]) : p; read(); overlay(); }
    else { S.h[drag.h.n] = [L.clamp(drag.q[0] + p[0] - drag.p[0], HD[cur.id].any ? -900 : -s0(), HD[cur.id].any ? 900 : s0()), L.clamp(drag.q[1] + p[1] - drag.p[1], HD[cur.id].any ? -200 : -S.hh, HD[cur.id].any ? 200 : S.hh)]; kick(); }
  });
  function s0() { return S.hw - 30; }
  ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, function () { drag = null; }); });
  function overlay() {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = stage.clientWidth, h = stage.clientHeight; if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) { ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); }
    og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, ov.width, ov.height); if (!pins.length && !rule) return; og.setTransform(S.px * dpr, 0, 0, S.px * dpr, ov.width / 2, ov.height / 2); var z = 1 / Math.max(0.5, S.px);
    pins.forEach(function (q, i) { D._.ring(og, q.p[0], q.p[1], 13 * z, '#fff', 5 * z); D._.ring(og, q.p[0], q.p[1], 13 * z, '#e0142d', 2.5 * z); D._.tag(og, '' + (i + 1), q.p[0] + 24 * z, q.p[1] - 20 * z, { size: 14 * z }); });
    [rule && rule.old, rule].forEach(function (r, i) { if (!r) return; D._.line(og, r.a[0], r.a[1], r.b[0], r.b[1], '#fff', 6 * z); D._.line(og, r.a[0], r.a[1], r.b[0], r.b[1], i ? '#e0142d' : '#1257d6', 3 * z); [r.a, r.b].forEach(function (p) { D._.disc(og, p[0], p[1], 5 * z, i ? '#e0142d' : '#1257d6'); }); var n = L.dist(r.a, r.b); if (n > 8) D._.tag(og, n.toFixed(0), (r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2 - 18 * z, { size: 15 * z, bg: i ? '#a50f22' : '#0d3f9c' }); });
  }
  function sw(q, i) { return '<span class="oi-sw"><canvas width="4" height="4" data-c="' + q.c.join() + '"></canvas>' + (i + 1) + ': ' + q.c.join(', ') + '</span>'; }
  function read() {
    var r = $('read'); if (tool === 'pick') { var t = pins.map(sw).join(''); if (pins.length === 2) { var a = pins[0].c, b = pins[1].c, m = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])); t += '<b>' + (m === 0 ? '= Exactly the same colour' : m <= 2 ? '≈ The same to within ' + m + ' of 255' : '≠ Different: up to ' + m + ' of 255 apart') + '</b>'; } else t += pins.length ? '<span>Now click a second spot.</span>' : '<span>Click two spots in the picture to compare their real colours.</span>'; r.innerHTML = t; r.querySelectorAll('canvas').forEach(function (c) { var x = c.getContext('2d'); x.fillStyle = 'rgb(' + c.dataset.c + ')'; x.fillRect(0, 0, 4, 4); }); }
    else if (tool === 'rule') { if (!rule) r.innerHTML = '<span>Drag across the picture to measure. The last two lengths stay, so you can compare them. Hold Shift for a level or upright line.</span>'; else { var n = L.dist(rule.a, rule.b), o = rule.old && L.dist(rule.old.a, rule.old.b); r.innerHTML = '<b>Red: ' + n.toFixed(0) + '</b>' + (o ? '<span>Blue: ' + o.toFixed(0) + '</span><span>' + (Math.abs(n - o) <= Math.max(3, o * 0.015) ? 'Equal, as well as a hand can measure.' : 'Difference: ' + Math.abs(n - o).toFixed(0)) + '</span>' : ''); } } r.hidden = tool === 'hand';
  }
  function setTool(t) { tool = t; document.querySelectorAll('#oi-tool button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.t === t); }); pins = []; rule = null; if (t === 'pick' && playing) setPlay(false); read(); overlay(); }
  $('tool').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setTool(b.dataset.t); });

  /* ---------- save & share ---------- */
  function toast(t) { var e = document.createElement('div'); e.className = 'tu-toast tu-toast--show'; e.textContent = t; (document.fullscreenElement || document.body).appendChild(e); setTimeout(function () { e.remove(); }, 2600); }
  function down(blob, name) { if (window.MESAppSave) return window.MESAppSave(blob, name); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
  function still() { var c = document.createElement('canvas'), w = 1600, h = Math.round(1600 * L.clamp(stage.clientHeight / stage.clientWidth, 0.5, 1.2)), s = Object.assign({}, S, { clean: true, cache: {} }), x; c.width = w; c.height = h + 54; var t = document.createElement('canvas'); paint(t, t.getContext('2d'), s, cur.id, 800, h / 2, 2); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h + 54); x.drawImage(t, 0, 0); D._.text(x, cur.t, 20, h + 28, 26, '#222', 'left'); D._.text(x, 'mes.fm/optical-illusions', w - 20, h + 28, 24, '#444', 'right', 400); return c; }
  $('png').addEventListener('click', function () { still().toBlob(function (b) { down(b, 'mes-illusion-' + cur.id + '.png'); toast('Picture saved'); }); });
  var rec = null; $('vid').addEventListener('click', function () {
    if (rec) { rec.stop(); return; } var secs = 8, type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0]; if (!type) { toast('This browser cannot record the picture'); return; }
    if (cur.strong) okStrong[cur.id] = 1; $('cover').hidden = true; setPlay(true); var st = cv.captureStream(30), parts = [], id = cur.id, t0 = Date.now(); rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 14e6 }); rec.ondataavailable = function (e) { if (e.data.size) parts.push(e.data); }; var iv = setInterval(function () { var l = Math.ceil(secs - (Date.now() - t0) / 1000); $('vid').textContent = '⏹ ' + Math.max(0, l) + ' s'; if (l <= 0 || cur.id !== id) { clearInterval(iv); if (rec && rec.state !== 'inactive') rec.stop(); } }, 200);
    rec.onstop = function () { clearInterval(iv); rec = null; $('vid').textContent = '⏺ Video'; st.getTracks().forEach(function (t) { t.stop(); }); if (parts.length) { down(new Blob(parts, { type: type.split(';')[0] }), 'mes-illusion-' + id + (/mp4/.test(type) ? '.mp4' : '.webm')); toast('Video saved. Try pausing it!'); } }; rec.start(500);
  });
  function share(link, text) { if (navigator.share && matchMedia('(pointer:coarse)').matches) { navigator.share({ title: 'Optical illusion', text: text, url: link }).catch(function () {}); return; } var ok = function () { toast('Link copied'); }; if (navigator.clipboard) navigator.clipboard.writeText(link).then(ok, function () { prompt('Copy this link:', link); }); else prompt('Copy this link:', link); }
  var BASE = 'https://mes.fm/optical-illusions'; $('link').addEventListener('click', function () { share(BASE + L.query(cur.id, cur.knobs, S.k), cur.look); });
  $('reset').addEventListener('click', function () { show(cur.id); });

  /* ---------- guided walk ---------- */
  function setMode(m, o) {
    mode = m; Q = null; TR = null; document.querySelectorAll('#oi-mode button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.m === m); }); $('run').hidden = m === 'look'; $('gal').hidden = m === 'quiz'; setTool('hand');
    if (m === 'tour') { TR = { i: 0, b: 0 }; tour(); } else if (m === 'quiz') { Q = { seed: (o && o.seed) || Math.floor(Math.random() * 1e6), i: 0, right: 0, log: [] }; Q.list = L.quiz(Q.seed, 10); ask(); } else show(o && o.id || cur.id);
  }
  function dots(n, i) { var t = ''; for (var j = 0; j < n; j++) t += '<i' + (j <= i ? ' class="on"' : '') + '></i>'; return '<div class="oi-dots" aria-hidden="true">' + t + '</div>'; }
  function tour() {
    var T = DATA.tour, x = T[TR.i], r = $('run'), it; if (TR.b === 0) show(x[0], { url: false }); it = cur; $('info').hidden = TR.b < 2; $('ask').hidden = true; $('tools').hidden = $('knobs').hidden = TR.b < 1;
    r.innerHTML = dots(T.length, TR.i) + '<h3>Stop ' + (TR.i + 1) + ' of ' + T.length + ': ' + esc(x[1]) + '</h3><p>' + esc([it.look, it.truth + ' ' + it.proof, it.why][TR.b]) + '</p><div class="tu-row"><button type="button" class="tu-btn tu-btn--ghost" data-a="back">‹ Back</button><button type="button" class="tu-btn tu-btn--primary" data-a="next">' + ['🔍 Show me the truth', '🧠 Why?', TR.i === T.length - 1 ? 'Now test me ›' : 'Next stop ›'][TR.b] + '</button>' + (TR.b ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="again">↺ See it again</button>' : '') + '</div>'; r.querySelector('[data-a=back]').disabled = !TR.i && !TR.b;
  }
  /* ---------- quiz ---------- */
  function ask() {
    var q = Q.list[Q.i], r = $('run'); show(q.id, { q: q.d, url: false }); if (q.id === 'poggendorff') S.k.width = 170; kick();
    r.innerHTML = dots(Q.list.length, Q.i) + '<h3>' + (Q.i + 1) + ' of ' + Q.list.length + ': ' + esc(q.ask) + '</h3><p>Only look. No ruler! Sometimes there really is a difference.</p><div class="tu-row" id="oi-ans">' + q.opts.map(function (o, i) { return '<button type="button" class="tu-btn" data-n="' + i + '">' + esc(o) + '</button>'; }).join('') + '</div>';
  }
  function answer(n) {
    var q = Q.list[Q.i]; if (q.done) return; q.done = 1; var ok = n === q.ans; if (ok) Q.right++; Q.log.push(ok ? 1 : 0); document.querySelectorAll('#oi-ans button').forEach(function (b, i) { b.disabled = true; if (i === q.ans) b.classList.add('is-right'); else if (i === n) b.classList.add('is-wrong'); });
    animP(1, 1500); var d = document.createElement('div'); d.innerHTML = '<p><b>' + (ok ? 'Right!' : n === q.trap ? 'Fooled, like most people.' : 'Not this time.') + '</b> The answer is: ' + esc(q.opts[q.ans]) + '.</p><button type="button" class="tu-btn tu-btn--primary" data-a="q">' + (Q.i + 1 < Q.list.length ? 'Next question ›' : 'See my result ›') + '</button>'; $('run').appendChild(d); d.querySelector('button').focus({ preventScroll: true });
  }
  function result() {
    var n = Q.list.length, v = L.verdict(Q.right, n), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 1200; c.height = 630; card(x, Q.right, n, v); if (!SV.best || Q.right > SV.best) { SV.best = Q.right; save(); }
    var r = $('run'); r.innerHTML = '<h3>' + Q.right + ' of ' + n + ': ' + esc(v[0]) + '</h3><p>' + esc(v[1]) + ' Your best so far: ' + SV.best + '.</p>'; c.className = 'oi-res'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Result: ' + Q.right + ' of ' + n); r.appendChild(c); var d = document.createElement('div'); d.className = 'tu-row'; d.innerHTML = '<button type="button" class="tu-btn tu-btn--primary" data-a="same">🔗 Challenge a friend (same questions)</button><button type="button" class="tu-btn" data-a="card">⬇ Save the card</button><button type="button" class="tu-btn tu-btn--ghost" data-a="new">↺ New questions</button><button type="button" class="tu-btn tu-btn--ghost" data-a="out">Explore the illusions</button>'; r.appendChild(d); Q.card = c;
  }
  function card(x, a, n, v) {
    x.fillStyle = '#141b26'; x.fillRect(0, 0, 1200, 630); x.save(); x.translate(900, 315); for (var r = 420; r > 20; r *= 0.84) { for (var i = 0; i < 24; i++) { x.beginPath(); x.arc(0, 0, r, i * Math.PI / 12, (i + 1) * Math.PI / 12); x.arc(0, 0, r * 0.84, (i + 1) * Math.PI / 12, i * Math.PI / 12, true); x.fillStyle = (i + Math.round(Math.log(r) / Math.log(0.84))) % 2 ? '#2b5fc7' : '#ffd23f'; x.fill(); } } x.restore(); var gr = x.createLinearGradient(380, 0, 900, 0); gr.addColorStop(0, '#141b26'); gr.addColorStop(1, 'rgba(20,27,38,0)'); x.fillStyle = gr; x.fillRect(0, 0, 900, 630);
    D._.text(x, 'Can your eyes be trusted?', 60, 90, 40, '#c9d6ea', 'left'); D._.text(x, a + ' / ' + n, 56, 260, 190, '#fff', 'left', 900); D._.text(x, v[0], 60, 410, 56, '#ffd23f', 'left', 800); D._.text(x, 'Try the same questions:', 60, 510, 30, '#c9d6ea', 'left', 500); D._.text(x, 'mes.fm/optical-illusions', 60, 556, 34, '#fff', 'left');
  }
  $('run').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; if (b.dataset.n != null) return answer(+b.dataset.n); var a = b.dataset.a, T = DATA.tour;
    if (a === 'q') { Q.i++; if (Q.i < Q.list.length) ask(); else result(); } else if (a === 'new') setMode('quiz'); else if (a === 'out') setMode('look'); else if (a === 'card') Q.card.toBlob(function (x) { down(x, 'mes-illusion-quiz.png'); }); else if (a === 'same') share(BASE + '?quiz=' + Q.seed, 'I got ' + Q.right + ' of ' + Q.list.length + '. Can your eyes be trusted?');
    else if (a === 'again') { if (TR.b === 1) { TR.b = 0; tour(); } else { S.p = 0; setP(0); setTimeout(function () { animP(1); }, 900); } }
    else if (a === 'back') { if (TR.b > 0) { TR.b--; if (TR.b === 0) tour(); else tour(); } else { TR.i--; TR.b = 0; tour(); } }
    else if (a === 'next') { TR.b++; if (TR.b === 1) { if (cur.strong) $('cover').hidden = true; animP(1); tour(); } else if (TR.b === 2) tour(); else { TR.b = 0; TR.i++; if (TR.i >= T.length) setMode('quiz'); else tour(); } }
  });

  /* ---------- gallery ---------- */
  var cat = ''; function gallery() {
    var gr = $('grid'); gr.innerHTML = ''; DATA.list.forEach(function (it) { var b = document.createElement('button'); b.type = 'button'; b.className = 'oi-t'; b.dataset.id = it.id; b.innerHTML = '<canvas width="320" height="200" aria-hidden="true"></canvas><span></span>'; b.querySelector('span').textContent = it.t; b.addEventListener('click', function () { if (mode !== 'look') setMode('look', { id: it.id }); else show(it.id); view.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' }); }); gr.appendChild(b); });
    var ch = $('chips'); ch.innerHTML = [['', 'All']].concat(DATA.cats).map(function (c) { var n = c[0] ? DATA.list.filter(function (x) { return x.cat === c[0]; }).length : DATA.list.length; return '<button type="button" class="tu-chip" data-c="' + c[0] + '" aria-pressed="' + (c[0] === '') + '">' + esc(c[1]) + ' (' + n + ')</button>'; }).join(''); ch.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; cat = b.dataset.c; ch.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); filter(); }); $('q').addEventListener('input', filter);
    var i = 0; (function next() { var it = DATA.list[i++]; if (!it) return; try { var s = state(it); s.thumb = true; s.t = { tusi: 0.5, feet: 3, dynebb: 2.2, stairs: 3.4, walker: 0.34, breathing: 0.4, barber: 0, globe: 1 }[it.id] || 0; s.p = it.id === 'vanish' ? 0.8 : it.id === 'stereo' ? 0.55 : 0; var c = gr.children[i - 1].querySelector('canvas'); paint(c, c.getContext('2d'), s, it.id, 320, 200, 1); } catch (e) { if (window.console) console.error('thumb ' + it.id, e); } setTimeout(next, 12); })();
  }
  function filter() { var w = $('q').value.toLowerCase().split(/\s+/).filter(Boolean), n = 0; DATA.list.forEach(function (it, i) { var h = (it.t + ' ' + it.look + ' ' + it.who + ' ' + it.why + ' ' + DATA.cats.filter(function (c) { return c[0] === it.cat; })[0][1]).toLowerCase().replace(/colour/g, 'colour color'), ok = (!cat || it.cat === cat) && w.every(function (x) { return h.indexOf(x) >= 0; }); $('grid').children[i].hidden = !ok; if (ok) n++; }); $('none').hidden = n > 0; }

  /* ---------- wiring ---------- */
  $('prev').addEventListener('click', function () { step(-1); }); $('next').addEventListener('click', function () { step(1); }); $('rand').addEventListener('click', function () { var o = DATA.list.filter(function (x) { return x !== cur; }), id = o[Math.floor(Math.random() * o.length)].id; if (mode !== 'look') setMode('look', { id: id }); else show(id); });
  $('mode').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
  $('prove').addEventListener('click', function () { if (cur.strong && !okStrong[cur.id]) { $('cover').hidden = true; } animP(S.p > 0.5 ? 0 : 1, S.p > 0.5 ? 700 : 1700); playBtn(); }); $('p').addEventListener('input', function () { cancelAnimationFrame(anim); $('cover').hidden = true; setP(this.value / 1000); playBtn(); });
  $('play').addEventListener('click', function () { setPlay(!playing); }); $('go').addEventListener('click', function () { okStrong[cur.id] = 1; $('cover').hidden = true; setPlay(true); });
  stage.addEventListener('keydown', function (e) { if (e.target !== stage || e.ctrlKey || e.metaKey || e.altKey) return; var k = e.key; if (k === ' ' && cur.motion && $('cover').hidden) { e.preventDefault(); setPlay(!playing); } else if (mode === 'look' && k === 'ArrowRight') { e.preventDefault(); step(1); } else if (mode === 'look' && k === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (k === 'p' || k === 'P') { if (!Q) $('prove').click(); } });
  if (window.ResizeObserver) new ResizeObserver(kick).observe(stage); window.addEventListener('resize', kick); document.addEventListener('visibilitychange', kick);
  if (window.IntersectionObserver) new IntersectionObserver(function (x) { seen = x[x.length - 1].isIntersecting; kick(); }).observe(stage);
  if (window.MESPanel) MESPanel.add(view, { bar: $('bar'), stage: stage, title: 'Illusion', onChange: kick }); else window.addEventListener('load', function () { if (window.MESPanel) MESPanel.add(view, { bar: $('bar'), stage: stage, title: 'Illusion', onChange: kick }); });

  gallery(); var P = new URLSearchParams(location.search), first = DATA.byId(P.get('i')) || DATA.list[0]; show(first.id, { k: L.readKnobs(first.knobs, function (n) { return P.get(n); }), url: false }); if (P.get('quiz')) setMode('quiz', { seed: Math.abs(parseInt(P.get('quiz'), 10)) || 1 }); else if (P.get('walk')) setMode('tour');
  // for testing (animation frames do not run in a hidden window)
  window.MESIllusionDebug = { show: show, mode: setMode, state: function () { return S; }, cur: function () { return cur; }, setP: setP, draw: draw, at: function (t) { S.t = t; draw(); }, pixel: pixel, playing: function () { return playing; }, thumbs: gallery, quiz: function () { return Q; }, answer: answer };
})();
