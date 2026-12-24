// node tool_apps_src/landsnip-tests.js -- MES Landsnip: rules, maps, computer players, outlines (lib.js) and the shop (skins.js)
const L = require("./landsnip/lib.js"), S = require("./landsnip/skins.js");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + "  got " + JSON.stringify(a) + " want " + JSON.stringify(b)); }
const count = (g, l) => { let k = 0; for (const o of g.own) if (o === l) k++; return k; };
/* a quiet game: one person, one sleeping rival far away */
function quiet(o) { const g = L.create(Object.assign({ mode: "classic", map: "meadow", bots: 1, size: 80, seed: "q", level: 0 }, o)); g.p.forEach((p) => { if (!p.human) { p.alive = false; p.back = 0; for (let i = 0; i < g.own.length; i++) if (g.own[i] === p.land) L._.setOwn(g, i, 0); } }); g.items = []; const p = g.p[0]; for (let i = 0; i < g.own.length; i++) if (g.own[i] === 1) L._.setOwn(g, i, 0); p.x = p.y = 40; for (let y = 36; y < 45; y++) for (let x = 36; x < 45; x++) L._.setOwn(g, y * 80 + x, 1); p.born = -9999; p.a = p.ta = 0; g.M = Object.assign({}, g.M, { goal: 0, respawn: 1 }); g.goal = 0; return g; }
const go = (g, a, k, f) => { const ev = []; for (let i = 0; i < k; i++) { ev.push(...L.step(g, [a])); if (f && f()) break; } return ev; };

/* maps: playable, in one piece, room to start */
for (const mode in L.MODES) for (const map in L.MAPS) {
  const g = L.create({ mode, map, seed: mode + map }), W = g.W, seen = new Uint8Array(W * W), st = [g.solid.indexOf(0)]; let k = 0; seen[st[0]] = 1;
  while (st.length) { const c = st.pop(); k++; for (const d of [1, -1, W, -W]) if (!g.solid[c + d] && !seen[c + d]) { seen[c + d] = 1; st.push(c + d); } }
  eq(k, g.free, map + " is one piece (" + mode + ")"); ok(g.free > W * W * 0.35, map + " has room " + (g.free / W / W).toFixed(2));
  g.p.forEach((p) => { ok(!L.isSolid(g, p.x, p.y) && g.cnt[p.land] > 40, map + " " + mode + " start of " + p.id); g.p.forEach((e) => ok(e === p || e.land === p.land || Math.hypot(e.x - p.x, e.y - p.y) > 11, map + " " + mode + ": fair distance " + Math.hypot(e.x - p.x, e.y - p.y).toFixed(1))); });
  g.cnt.forEach((c, l) => { if (l) eq(c, count(g, l), "land count"); });
}

/* a square loop is captured whole, and its pocket too */
{ const g = quiet(), p = g.p[0], n0 = g.cnt[1]; go(g, 0, 90); ok(p.out && p.cells.length > 10, "leaving home lays a trail"); ok(p.tr.length > 20, "with points to draw"); go(g, Math.PI / 2, 60); const ev = go(g, Math.PI, 88).concat(go(g, -Math.PI / 2, 120, () => !p.out));
  ok(!p.out && p.alive, "back home"); ok(ev.some((e) => e.k === "cap" && e.cells.length > 60), "capture event"); ok(g.cnt[1] > n0 + 20, "land grew"); eq(g.cnt[1], count(g, 1), "count stays right"); ok(g.tg.every((x) => !x) || p.out, "the trail is gone from the map"); }
{ const g = quiet(), p = g.p[0]; const lay = []; for (let x = 45; x < 60; x++) lay.push([x, 38]); for (let y = 38; y < 60; y++) lay.push([60, y]); for (let x = 60; x >= 38; x--) lay.push([x, 60]); for (let y = 60; y > 44; y--) lay.push([38, y]);
  lay.forEach(([x, y]) => { const c = y * 80 + x; g.tg[c] = 1; p.cells.push(c); }); L._.setOwn(g, 50 * 80 + 50, 2); L._.capture(g, p); eq(g.own[50 * 80 + 50], 1, "enemy land inside the loop is taken"); eq(g.own[59 * 80 + 59], 1, "corner filled"); eq(g.own[61 * 80 + 50], 0, "outside is not"); eq(g.p[1].alive, false, "gone"); }
/* water in the middle of a loop stays water; the shore does not close a loop */
{ const g = quiet({ map: "candy" }); const p = g.p[0]; for (let i = 0; i < g.own.length; i++) if (g.own[i]) L._.setOwn(g, i, 0); for (let y = 12; y < 68; y++) for (let x = 12; x < 68; x++) if ((x < 15 || y < 15 || x > 64 || y > 64) && !g.solid[y * 80 + x]) { g.tg[y * 80 + x] = 1; p.cells.push(y * 80 + x); } L._.capture(g, p); ok(g.solid[40 * 80 + 40] === 1 && g.own[40 * 80 + 40] === 0, "the hole of the ring stays water"); }
{ const g = quiet(), p = g.p[0]; for (let x = 2; x < 78; x++) if (!g.solid[40 * 80 + x]) { g.tg[40 * 80 + x] = 1; p.cells.push(40 * 80 + x); } L._.capture(g, p); eq([g.own[20 * 80 + 40], g.own[60 * 80 + 40]], [0, 0], "a line from shore to shore does not close anything"); }
/* cutting */
{ const g = quiet(), p = g.p[0], e = g.p[1]; go(g, 0, 90); e.alive = true; e.back = 0; e.born = -999; e.x = p.x - 8; e.y = p.y - 1.6; e.a = e.ta = Math.PI / 2; e.bot.next = 1e9; const ev = go(g, 0, 20); const k = ev.find((x) => x.k === "kill"); ok(k && k.p === 1 && k.by === 2 && k.why === "cut", "a crossed trail is cut"); eq([p.alive, count(g, 1), e.kills], [false, 0, 1], "land gone, kill counted"); ok(k.won > 40 && count(g, 2) === k.won && g.cnt[2] === k.won, "the winner keeps the land " + k.won); eq(e.cap, k.won, "and it counts as captured"); eq(g.over, "out", "classic ends"); ok(g.items.length > 0, "coins are dropped"); }
{ const g = quiet(), p = g.p[0], e = g.p[1]; go(g, 0, 90); p.sh = g.t + 500; e.alive = true; e.x = p.x - 8; e.y = p.y - 1.6; e.a = e.ta = Math.PI / 2; e.bot.next = 1e9; go(g, 0, 20); eq(p.alive, true, "a shield protects the trail"); }
{ const g = quiet(), p = g.p[0]; go(g, 0, 150); const ev = []; for (let i = 0; i < 90; i++) ev.push(...L.step(g, [p.a + 1])); ok(ev.some((x) => x.k === "kill" && x.why === "self"), "crossing my own trail ends it"); }
{ const g = quiet({ safeSelf: true }), p = g.p[0]; go(g, 0, 150); for (let i = 0; i < 90; i++) L.step(g, [p.a + 1]); eq(p.alive, true, "unless that is switched off"); }
{ const g = L.create({ mode: "teams", seed: 3 }), a = g.p[0], b = g.p.find((p) => p !== a && p.land === a.land); g.p.forEach((p) => { p.born = -999; p.bot.next = 1e9; }); const c = (a.y | 0) * g.W + (a.x | 0); g.tg[c] = b.id; b.cells.push(c); L.step(g, [0]); eq(b.alive, true, "team mates do not cut each other"); eq(L.ranking(g).length, 3, "three teams"); }
/* going straight never ends a game: every map, every direction, every speed, nobody else about; the edge is safe and so is turning back from it */
for (const map in L.MAPS) for (let sp = 0; sp < 4; sp++) { let dead = 0, wet = 0; for (let s = 0; s < 12; s++) { const g = L.create({ mode: "classic", map, bots: 0, seed: "e" + s, speed: sp }); g.M = Object.assign({}, g.M, { respawn: 1 }); for (let i = 0; i < 60 * 20; i++) L.step(g, [s * Math.PI / 6]); if (!g.p[0].alive) dead++; if (L.isSolid(g, g.p[0].x, g.p[0].y)) wet++; } eq([dead, wet], [0, 0], "straight on is safe: " + map + ", " + L.SPEEDS[sp].name); }
/* speed: distance follows it, for computer players too, and it can change during a game */
{ const far = [0, 1, 2, 3].map((sp) => { const g = quiet({ speed: sp }), p = g.p[0], x = p.x; go(g, 0, 60); return p.x - x; }); ok(far[0] < far[1] && far[1] < far[2] && far[2] < far[3] && far[3] / far[0] > 2, "speeds " + far.map((x) => x.toFixed(1))); const g = quiet(); eq(g.pace, 1, "normal unless chosen"); L.setSpeed(g, 3); eq(g.k, L.SPEEDS[3].k, "changed in a game"); L.setSpeed(g, 99); eq(g.pace, 1, "rubbish speed");
  for (const sp of [0, 3]) { let t = 0, self = 0, cut = 0; for (let s = 0; s < 12; s++) { const g = L.create({ mode: "party", level: 2, speed: sp, seed: "v" + s, auto: true, secs: 9e3 }); for (let i = 0; i < 60 * 60; i++) L.step(g).forEach((e) => { if (e.k === "kill") e.why === "self" ? self++ : cut++; }); g.cnt.forEach((c, l) => { if (l) eq(c, count(g, l), "count at speed " + sp); }); g.p.forEach((p) => { if (!p.alive && !g.M.teams) eq(g.cnt[p.land], 0, "a player who is out owns nothing"); }); } ok(cut > self, "computer players drive well at speed " + sp + ": " + self + " own trail, " + cut + " cut"); } }
/* two who cut each other at the same moment: no land is left with somebody who is out; teams keep their land */
{ const g = L.create({ mode: "party", seed: 5 }), a = g.p[0], b = g.p[1]; L._.kill(g, a, b, "cut"); L._.kill(g, b, a, "cut"); eq([g.cnt[a.land], g.cnt[b.land]], [0, 0], "both out, land free again"); const t = L.create({ mode: "teams", seed: 5 }), x = t.p[0], y = t.p.find((p) => p.land !== x.land), n0 = t.cnt[x.land]; L._.kill(t, x, y, "cut"); eq(t.cnt[x.land], n0, "a team keeps its land"); }
/* controls: no sudden turns, rubbish input ignored */
{ const g = quiet(), p = g.p[0]; L.step(g, [Math.PI]); ok(Math.abs(p.a) < 0.2, "turning takes time"); [NaN, undefined, "x", Infinity].forEach((v) => L.step(g, [v])); ok(isFinite(p.x) && isFinite(p.a), "rubbish input"); }

/* whole games with everybody played by the computer: same seed = same game, counts right, nobody in the water */
for (const mode in L.MODES) for (const level of [0, 3]) {
  const run = () => { const g = L.create({ mode, level, seed: "z" + mode, map: Object.keys(L.MAPS)[(level + mode.length) % 8], auto: true }); let wet = 0; while (!g.over && g.t < 60 * 90) { L.step(g); if (g.t % 50 === 0) g.p.forEach((p) => { if (p.alive && (L.isSolid(g, p.x, p.y) || !isFinite(p.x))) wet++; }); } return [g, wet]; };
  const [g, wet] = run(), [h] = run(); eq(wet, 0, "nobody in the water " + mode); eq([g.t, g.over, Array.from(g.cnt)], [h.t, h.over, Array.from(h.cnt)], "same seed, same game " + mode + level);
  g.cnt.forEach((c, l) => { if (l) eq(c, count(g, l), "count after a game"); }); const pay = L.pay(g, g.p[0]); ok(pay.sum >= 0 && pay.sum <= 400, "pay " + pay.sum);
}
/* fair start: over many games a person who only stands about is safe for the first seconds, and easy is easier than expert */
{ const die = [0, 0]; [0, 3].forEach((level, k) => { for (let s = 0; s < 24; s++) { const g = L.create({ mode: "classic", level, seed: "f" + s, auto: true }); while (!g.over && g.t < 60 * 120) L.step(g); die[k] += g.t / 60 / 24; } }); ok(die[0] > die[1], "easy lasts longer than expert " + die.map((x) => x.toFixed(0)));
  let early = 0; for (let s = 0; s < 40; s++) { const g = L.create({ mode: "classic", level: 3, seed: "i" + s }), p = g.p[0]; while (!g.over && g.t < 60 * 4) L.step(g, [p.a + 1]); if (g.over) early++; } eq(early, 0, "no instant deaths"); }
/* a normal game pays enough for a first skin within two games */
{ let sum = 0; for (let s = 0; s < 20; s++) { const g = L.create({ mode: "classic", level: 1, seed: "p" + s, auto: true }); while (!g.over && g.t < 60 * 300) L.step(g); sum += L.pay(g, g.p[0]).sum / 20; } const first = Math.min(...S.SKINS.filter((x) => x.p).map((x) => x.p)); ok(sum * 2 + S.START >= 45, "two games pay " + (sum * 2).toFixed(0)); ok(first <= 25, "cheapest skin " + first); ok(S.SKINS.every((x) => x.p <= 60), "nothing costs more than 60"); }

/* outlines: closed, inside the map, area about right, neighbours share their border */
{ const W = 40, own = new Uint8Array(W * W); for (let y = 5; y < 25; y++) for (let x = 5; x < 35; x++) own[y * W + x] = x < 20 ? 1 : 2; own[10 * W + 10] = 0;
  const a = L.outline((c) => own[c] === 1, W), b = L.outline((c) => own[c] === 2, W); eq([a.length, b.length], [2, 1], "one border and one hole");
  const area = (p) => { let s = 0; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; s += p[i] * p[j + 1] - p[j] * p[i + 1]; } return s / 2; };
  ok(Math.abs(Math.abs(area(a.sort((p, q) => q.length - p.length)[0])) - 300) < 12, "area kept"); ok(area(a[0]) * area(a[1]) < 0, "holes run the other way");
  const mid = (l) => l.filter((v, i) => i % 2 === 0 && l[i + 1] > 12 && l[i + 1] < 18); ok(mid(a[0]).some((x) => x === 20) && mid(b[0]).some((x) => x === 20), "shared border"); }
{ const W = 12, t = new Set([13, 26, 27, 38]); const l = L.outline((c) => t.has(c), W); ok(l.length >= 1 && l.every((p) => p.length >= 8), "cells that touch at a corner"); }

/* the shop */
{ const ids = S.SKINS.map((x) => x.id); eq(new Set(ids).size, ids.length, "ids are unique"); ok(ids.length >= 60, ids.length + " skins"); ok(S.SKINS.filter((x) => !x.p).length >= 8, "free colours for everybody"); ok(S.SKINS.every((x) => /^#[0-9a-f]{6}$/.test(x.c) && x.n && x.g), "every skin is complete");
  ok(S.TRAILS.length >= 10 && S.FX.length >= 8, "trails and effects"); ok(S.TRAILS[0].p === 0 && S.FX[0].p === 0, "one of each is free");
  for (let d = 0; d < 60; d++) { const g = S.goals("2027-01-" + d); eq([g.length, new Set(g.map((x) => x.k)).size], [3, 3], "three different goals"); } eq(S.goals("2027-01-05"), S.goals("2027-01-05"), "same for everybody"); }

console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
