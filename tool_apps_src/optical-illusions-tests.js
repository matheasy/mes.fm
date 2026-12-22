/* node tool_apps_src/optical-illusions-tests.js : proves the claims made on mes.fm/optical-illusions (equal greys, equal lengths, safe flash rates ...) */
'use strict';
var fs = require('fs'), path = require('path'), dir = path.join(__dirname, 'optical-illusions'), L = require(dir + '/lib.js'), D = require(dir + '/data.js'), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL ' + m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= e, m + ' (' + a + ' vs ' + b + ')'); }
var PI = Math.PI, draw = fs.readFileSync(dir + '/draw.js', 'utf8');
var maxK = function (id, k) { return D.byId(id).knobs.filter(function (x) { return x.k === k; })[0].max; }, minK = function (id, k) { return D.byId(id).knobs.filter(function (x) { return x.k === k; })[0].min; };

// catalogue
ok(D.list.length >= 25, '25+ illusions'); var ids = {}; D.list.forEach(function (it) {
  ok(!ids[it.id], 'unique ' + it.id); ids[it.id] = 1; ok(D.cats.some(function (c) { return c[0] === it.cat; }), 'category ' + it.id); ok(new RegExp('D\\.' + it.id + ' = function').test(draw), 'drawing for ' + it.id);
  ['t', 'look', 'truth', 'proof', 'why', 'debate', 'who'].forEach(function (f) { ok(typeof it[f] === 'string' && it[f].length > 5, it.id + '.' + f); }); ok(it.steps.length >= 4, it.id + ' steps'); ok(it.src.length && it.src.every(function (s) { return /^https?:\/\//.test(s[1]); }), it.id + ' sources');
  it.knobs.forEach(function (k) { if (k.opts) ok(k.opts.some(function (o) { return o[0] === k.def; }), it.id + '.' + k.k + ' default'); else if (!k.text) ok(k.def >= k.min && k.def <= k.max, it.id + '.' + k.k + ' range'); });
  var q = L.query(it.id, it.knobs, L.readKnobs(it.knobs, function () { return null; })); ok(q === '?i=' + it.id, it.id + ' plain link');
  var other = {}; it.knobs.forEach(function (k) { other[k.k] = k.opts ? k.opts[k.opts.length - 1][0] : k.text ? 'A&B é' : k.max; }); var P = new URLSearchParams(L.query(it.id, it.knobs, other)); ok(JSON.stringify(L.readKnobs(it.knobs, function (x) { return P.get(x); })) === JSON.stringify(other), it.id + ' link round trip');
});
ok(D.tour.every(function (t) { return ids[t[0]]; }), 'tour stops exist'); ok(L.QUIZ.every(function (q) { return ids[q.id]; }), 'quiz pictures exist');
ok(L.readKnobs(D.byId('vanish').knobs, function (k) { return { shape: 'evil', word: '<script>aaaaaaaaaaaaaaa', speed: '9999', size: 'x' }[k]; }).shape === 'bird', 'bad option refused');
ok(L.cleanWord('<b>hello there my friend') === 'bhello there', 'word cleaned to 12'); ok(L.readKnobs(D.byId('vanish').knobs, function (k) { return k === 'speed' ? '9999' : null; }).speed === 90, 'number clamped');

// equal greys and colours
var c = L.checker(); ok(c.a === c.b && c.b === 120, 'checker A = B = 120'); ok(c.lightShade === c.b, 'B is an ordinary light tile in the shadow'); ok(L.boardLight(3, 3) && !L.boardLight(0, 3), 'A dark tile, B light tile');
ok(L.cornsweet(-240, 34, 90) === 148 && L.cornsweet(240, 34, 90) === 148, 'Cornsweet halves equal'); ok(L.cornsweet(-0.5, 34, 90) > L.cornsweet(0.5, 34, 90) + 60, 'Cornsweet edge differs');
var ms = L.machSteps(8), df = ms.slice(1).map(function (v, i) { return v - ms[i]; }); ok(Math.max.apply(0, df) - Math.min.apply(0, df) <= 1, 'Mach steps even');
for (var a = minK('redless', 'film'); a <= maxK('redless', 'film') + 1e-9; a += 0.02) Object.keys(L.APPLE).forEach(function (k) { var v = L.veil(L.APPLE[k], a); if (/^red/.test(k)) ok(v[0] < v[1] && v[0] < v[2], 'no red in ' + k + ' at film ' + a.toFixed(2) + ' ' + v); ok(v[0] <= Math.max(v[1], v[2]), 'red is never the strongest: ' + k + ' ' + a.toFixed(2)); });
[[96, 164, 226], [214, 50, 44], [84, 168, 66]].forEach(function (x) { var o = L.opposite(x); near(L.luma(o), L.luma(x), 6, 'opposite colour keeps its brightness ' + x); ok((o[0] - o[2]) * (x[0] - x[2]) <= 0, 'opposite hue'); var y = L.greyOf(x); ok(y[0] === y[1] && y[1] === y[2], 'grey picture has no colour'); });

// equal lengths, sizes, shapes
var m = L.muller(0); ok(m.a === m.b, 'Müller-Lyer equal'); var e = L.ebb(0); ok(e.ra === e.rb && 2 * e.ra === 72, 'Ebbinghaus equal, 72'); var p = L.ponzo(0); ok(p.a === p.b && p.a === 150, 'Ponzo equal'); var t = L.tee(0); ok(t.h === t.v, 'upright = flat');
var A = L.shepard(0), B = L.shepard(1), sa = L.polySides(A), sb = L.polySides(B); sa.forEach(function (x, i) { near(x, sb[i], 1e-9, 'table side ' + i); }); near(L.polyArea(A), L.polyArea(B), 1e-6, 'table area'); near(L.dist(A[0], A[2]), L.dist(B[0], B[2]), 1e-9, 'table diagonal');
var cs = Math.cos(L.SHEPARD.ang), sn = Math.sin(L.SHEPARD.ang); A.forEach(function (q, i) { near(q[0] * cs - q[1] * sn, B[i][0], 1e-9, 'turned table x'); near(q[0] * sn + q[1] * cs, B[i][1], 1e-9, 'turned table y'); });
var z = L.zollner(7, 62); for (var i = 1; i < z.length; i++) near(z[i] - z[i - 1], 62, 1e-9, 'Zöllner gap'); var g = L.pogg(38, 150); near((g.yr - g.yl) / g.w, g.m, 1e-12, 'Poggendorff line is one line');
L.fraserRings(8).forEach(function (r) { var k = L.fraserCord(r, 1, 0.157, 26 * PI / 180); near((k.r0 + k.r1) / 2, r, 1e-9, 'Fraser cord sits on its circle'); });

// motion
for (var u = 0; u < 7; u += 0.37) for (i = 0; i < 8; i++) { var d = L.tusi(i, 8, u, 205), k = L.tusiCircle(u, 205); near(Math.hypot(d.x - k.x, d.y - k.y), 102.5, 1e-9, 'Tusi dot on the small circle'); near(d.x * Math.sin(d.a) - d.y * Math.cos(d.a), 0, 1e-9, 'Tusi dot on its straight line'); }
var hz = { spiral: L.HZ.spiral(2, maxK('waterfall', 'speed')), feet: L.HZ.stripes(maxK('feet', 'speed'), 40), barber: L.HZ.stripes(maxK('barber', 'speed'), 60), lilac: L.HZ.lilac(12, minK('lilac', 'step')), swirl: L.HZ.swirl(maxK('mib', 'speed'), 230, 50) }; Object.keys(hz).forEach(function (x) { ok(hz[x] <= L.MAX_HZ, x + ' flashes at most 3 a second: ' + hz[x].toFixed(2)); });
var W = 640, H = 480, N = 6000, C1 = L.confetti(N, W, H, 7, 6), C2 = L.confetti(N, W, H, 99, 6); // one frame: same density inside and outside of the hidden shape
var inn = 0, out = 0; for (i = 0; i < N; i++) { if (Math.hypot(C2.x[i] - 320, C2.y[i] - 240) < 150) inn++; if (Math.hypot(C1.x[i] - 320, C1.y[i] - 240) >= 150) out++; } var ai = PI * 150 * 150, ao = W * H - ai; near(inn / ai / (out / ao), 1, 0.12, 'confetti equally dense inside and outside');
[C1, C2].forEach(function (C) { var h = [0, 0, 0, 0, 0, 0]; C.c.forEach(function (x) { h[x]++; }); h.forEach(function (x) { near(x / N, 1 / 6, 0.02, 'confetti colours even'); }); });
for (u = 0; u < 1; u += 0.05) { var J = L.walker(u), M = L.LIMB; near(L.dist(J.hipR, J.knR), M.thigh, 1e-9, 'thigh length'); near(L.dist(J.knL, J.anL), M.shin, 1e-9, 'shin length'); near(L.dist(J.shR, J.elR), M.upper, 1e-9, 'arm length'); ok(J.anR[1] > J.knR[1], 'foot below knee'); } ok(L.JOINTS.length === 13, '13 dots');
L.globe(50, 4).forEach(function (q) { var f = L.globeAt(q, 0.7), b = L.globeAt([q[0], PI - q[1], q[2]], -0.7); near(f.x, b.x, 1e-9, 'mirror globe turning the other way looks the same'); near(f.y, b.y, 1e-9, 'same height'); });
near(L.blindDistance(8), 28.8, 0.3, 'blind spot: 8 cm apart = about 29 cm away');

// impossible objects are real objects seen from one place
var cam = L.cam(L.ISO.yaw, L.ISO.pitch); [3, 4, 9].forEach(function (nn) { var T = L.tribar(nn), a = cam(T[0]), b = cam(T[T.length - 1]); near(a.x, b.x, 1e-9, 'triangle closes x'); near(a.y, b.y, 1e-9, 'triangle closes y'); ok(b.d - a.d > nn, 'but the ends are far apart'); for (var i = 1; i < T.length; i++) near(Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1], T[i][2] - T[i - 1][2]), 1, 1e-9, 'cubes touch'); });
var S = L.stairs(), s0 = cam(S.steps[0]), s1 = cam(S.end); near(s0.x, s1.x, 1e-9, 'stairs close x'); near(s0.y, s1.y, 1e-9, 'stairs close y'); ok(S.n === 16 && Math.abs(S.rise - 3 / 16) < 1e-12, '16 steps of 3/16'); for (i = 1; i < S.n; i++) ok(S.steps[i][2] > S.steps[i - 1][2], 'always up'); near(S.end[2], 3, 1e-9, 'ends 3 blocks higher');
var c2 = L.cam(L.ISO.yaw + 0.5, L.ISO.pitch), q0 = c2(S.steps[0]), q1 = c2(S.end); ok(Math.hypot(q0.x - q1.x, q0.y - q1.y) > 1, 'from elsewhere the gap shows');

// stereogram: pixels linked at the right distance
var w = 400, per = 100, rel = 17, st = L.stereo(w, 4, per, rel, function (x) { return x > 150 && x < 250 ? 1 : 0; }, 11, 5), same = 0, tot = 0; for (var y = 0; y < 4; y++) for (var x = 160; x < 240; x++) { var l = x - Math.round(per - rel) / 2 | 0, l2 = x - (Math.round(per - rel) >> 1); tot++; if (st[y * w + l2] === st[y * w + l2 + per - rel]) same++; } ok(same / tot > 0.97, 'near part repeats closer: ' + same + '/' + tot);
same = tot = 0; for (x = 50; x < 100; x++) { tot++; if (st[x - 50] === st[x + 50]) same++; } ok(same === tot, 'background repeats at the full width');

// quiz
var ans = {}; for (var sd = 1; sd <= 400; sd++) { var Z = L.quiz(sd, 10); ok(Z.length === 10 && new Set(Z.map(function (q) { return q.id; })).size === 10, 'ten different questions'); Z.forEach(function (q) { ok(q.ans >= 0 && q.ans < q.opts.length, 'answer offered'); (ans[q.id] = ans[q.id] || {})[q.ans] = 1; }); } ok(JSON.stringify(L.quiz(7, 10)) === JSON.stringify(L.quiz(7, 10)), 'same seed, same quiz'); Object.keys(ans).forEach(function (k) { ok(Object.keys(ans[k]).length >= 2, k + ': the answer is not always the same'); });
L.QUIZ.forEach(function (q) { if (q.id !== 'poggendorff') { var i = q.ans(0); ok(/same|Yes|Level|One|No/i.test(q.opts[i]), q.id + ': no difference -> ' + q.opts[i]); } }); [0, 4, 7, 10].forEach(function (r) { ok(L.verdict(r, 10).length === 2, 'verdict'); });
console.log((n - bad) + ' / ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
