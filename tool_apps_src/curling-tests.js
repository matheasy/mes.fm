/* Tests for the MES Curling Simulator: node tool_apps_src/curling-tests.js (ice physics, curl, sweeping, hits, scoring, free guard zone, ends, the computer) */
"use strict";
const B = require("./curling/lib.js"), G = B.G;
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + " (" + a + " vs " + b + ")"); }
const st = (id, team, x, y) => B.newStone(id, team, x, y);

// closed forms against the simulation
const v0 = B.speedFor(G.near); near(v0, 1.886, 0.01, "draw speed"); near(B.timeFor(v0), 24.9, 0.3, "25-second ice");
let r = B.play([], 1, 0, { v: v0, a: 0, turn: 1, rot: 3 }, {});
near(r.stone.y, 0, 0.12, "draw weight stops at the tee"); near(r.t, 24.9, 0.5, "time");
ok(r.stone.x > 0.9 && r.stone.x < 1.5, "a clockwise stone curls about 1.2 m to the right (" + r.stone.x + ")");
near(r.stone.x, 0.4 * B.C.C * G.near, 0.12, "curl = 0.4 C s");
let l = B.play([], 1, 0, { v: v0, a: 0, turn: -1, rot: 3 }, {}); near(l.stone.x, -r.stone.x, 1e-9, "mirror image for the other turn");
ok(Math.abs(B.play([], 1, 0, { v: 3.2, a: 0, turn: 1, rot: 3 }, { path: true }).path.filter((p) => p[1] < 0.2)[0][0]) < 0.6, "a hit curls less by the tee");
near(B.play([], 1, 0, { v: v0, a: 0, turn: 1, rot: 0.01 }, {}).stone.x, 0, 0.05, "no turns, no curl");
// sweeping
let s = B.play([], 1, 0, { v: B.speedFor(G.near - 3), a: 0, turn: 1, rot: 3 }, { sweep: 1 }), ns = B.play([], 1, 0, { v: B.speedFor(G.near - 3), a: 0, turn: 1, rot: 3 }, {});
ok(ns.stone.y - s.stone.y > 3 && ns.stone.y - s.stone.y < 8, "sweeping all the way adds metres (" + (ns.stone.y - s.stone.y) + ")");
ok(Math.abs(s.stone.x) < Math.abs(ns.stone.x), "and keeps it straighter");
// aiming helpers
[[0, 0], [-1, 1], [1.2, -0.8], [0.4, 3.5]].forEach(([x, y]) => [1, -1].forEach((t) => { const q = B.play([], 1, 0, B.drawTo(x, y, t), {}).stone; near(q.x, x, 0.12, "drawTo x"); near(q.y, y, 0.15, "drawTo y"); }));
// hits
let S = [st(1, 1, 0, 0)]; r = B.play(S, 2, 0, B.through(0, 0.29, 3.2, 1), {});
ok(!r.S.find((q) => q.id === 1).on, "a full takeout removes the stone"); ok(r.S.find((q) => q.id === 2).on, "and the shooter stays (hit and stick)");
ok(r.ev.some((e) => e.t === "hit"), "hit event");
// momentum in one collision
let A = st(1, 0, 0, 1), C = st(2, 1, 0.1, 0.72); A.vy = -2; const p0 = A.vx + C.vx, q0 = A.vy + C.vy; B.step([A, C], 1e-6, 0, 1, []); near(A.vx + C.vx, p0, 1e-5, "momentum x"); near(A.vy + C.vy, q0, 1e-4, "momentum y");
ok(A.vx * A.vx + A.vy * A.vy + C.vx * C.vx + C.vy * C.vy <= 4.0001, "no energy gained");
// lines
ok(!B.play([], 1, 0, { v: B.speedFor(G.near - 7), a: 0, turn: 1 }, {}).stone.on, "hogged"); ok(!B.play([], 1, 0, { v: 2.6, a: 0, turn: 1 }, {}).stone.on, "through the house");
ok(!B.play([], 1, 0, { v: 1.9, a: 2.6, turn: 1 }, {}).stone.on, "side line");
// scoring
let e = B.scoreEnd([st(1, 0, 0.1, 0), st(2, 0, 0.5, 0), st(3, 1, 0.8, 0), st(4, 0, 1, 0)]); ok(e.team === 0 && e.points === 2, "two points");
ok(B.scoreEnd([]).team === -1, "blank end"); ok(B.scoreEnd([st(1, 1, 1.95, 0)]).points === 1, "a biter counts"); ok(B.scoreEnd([st(1, 1, 2.0, 0)]).points === 0, "just out does not");
// free guard zone
let g = B.create({ stones: 8, hammer: 1 }); g.S = [st(1, 0, 0, 3.4)]; g.n = 1; r = B.play(g.S, 2, 1, B.through(0, 3.69, 3.4, 1), {}); let f = B.finishThrow(g, r.S, 1);
ok(f.fgz && g.S.length === 1 && g.S[0].y === 3.4, "guard put back, the thrown stone is gone"); g.n = 5; r = B.play(g.S, 9, 1, B.through(0, 3.69, 3.4, 1), {}); f = B.finishThrow(g, r.S, 1); ok(!f.fgz && !g.S.some((q) => q.id === 1), "legal from the sixth stone");
ok(B.isGuard(st(1, 0, 0, 3)) && !B.isGuard(st(1, 0, 0, 1)) && !B.isGuard(st(1, 0, 2.1, -0.5)), "guard zone");
// ends, hammer
g = B.create({ ends: 2, stones: 1, hammer: 1 }); ok(B.turnOf(g) === 0, "no hammer throws first"); g.S = [st(1, 1, 0, 0)]; B.nextEnd(g); ok(g.hammer === 0 && g.total[1] === 1 && g.end === 2, "the scoring team gives up the hammer");
g.S = []; B.nextEnd(g); ok(g.win && g.win.p === 1, "game over"); g = B.create({ ends: 1, hammer: 0 }); B.nextEnd(g); ok(!g.win && g.end === 2 && g.hammer === 0, "level: extra end, a blank keeps the hammer");
g.S = [st(1, 0, 0, 0)]; B.nextEnd(g); ok(g.win.why === "extra", "won in an extra end");
g = B.create({ ends: 4, stones: 4 }); g.total = [0, 9]; g.end = 2; g.S = []; B.nextEnd(g); ok(g.win && g.win.why === "early", "out of reach ends early");
// the computer
g = B.create({ ends: 4, stones: 4, hammer: 0 }); let t0 = Date.now(), a1 = B.ai(g, 1, "hard", "s1"); ok(a1.thr.v > 1 && a1.thr.v < 4.5, "ai throws"); ok(JSON.stringify(a1) === JSON.stringify(B.ai(g, 1, "hard", "s1")), "repeatable");
g.S = [st(1, 1, 0.1, 0.1)]; g.n = 7; g.hammer = 0; const a2 = B.ai(g, 0, "expert", "z"); r = B.play(g.S, 50, 0, a2.thr, {}); ok(B.scoreEnd(r.S).team === 0, "expert takes the last-stone win (" + a2.why + ")");
function duel(L0, L1, n) { const w = [0, 0]; for (let i = 0; i < n; i++) { const q = B.create({ ends: 2, stones: 4, hammer: i % 2 }); let id = 1, c = 0; while (!q.win && q.end < 8) { while (q.n < q.per * 2) { const t = B.turnOf(q), a = B.ai(q, t, t ? L1 : L0, i + "|" + id), rr = B.play(q.S, id++, t, a.thr, { sweep: (tt, z) => B.aiSweep(null, z, a.tgt, 1) }); B.finishThrow(q, rr.S, t); } B.nextEnd(q); if (++c > 9) break; } if (q.win) w[q.win.p]++; } return w; }
const d = duel("easy", "expert", 8); ok(d[1] >= 6, "expert beats easy " + d); 
let t1 = Date.now(); B.ai(Object.assign(B.create({ stones: 8 }), { S: Array.from({ length: 10 }, (_, i) => st(i, i % 2, (i % 5) * 0.4 - 0.8, (i % 3) * 0.7 - 0.5)), n: 11 }), 0, "expert", "t"); const ms = Date.now() - t1; ok(ms < 3000, "expert thinks " + ms + " ms with 10 stones");
// every puzzle can be solved with some throw
const src = require("fs").readFileSync(__dirname + "/curling/app.js", "utf8"), i0 = src.indexOf("window.MESCurlPuzzles = ["), PZ = new Function("B", "G", "function on(S, i) { const q = S.find((s) => s.id === i); return !!(q && q.on); } return " + src.slice(src.indexOf("[", i0), src.indexOf("\n\t];", i0) + 3))(B, G);
PZ.forEach((P, k) => { const S = P.st.map((p, j) => B.newStone(101 + j, ...p)); let n = 0; for (const turn of [1, -1]) for (let a = -2; a <= 2 && n < 3; a += 0.04) for (let y = 3; y > -90 && n < 3; y -= y > -3 ? 0.3 : 6) { const q = B.play(S, 1, 0, { v: Math.min(4, B.speedFor(G.near - y)), a, turn, rot: 3 }, {}); if (P.ok(q.S, q.S.find((z) => z.id === 1))) n++; } ok(n >= 3, "puzzle " + (k + 1) + " " + P.name + " can be solved"); });
console.log("ai full board " + ms + " ms, duel " + d); console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
