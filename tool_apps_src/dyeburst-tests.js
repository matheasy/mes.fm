// node tool_apps_src/dyeburst-tests.js -- MES Bubble Burst: rules (lib.js), the 250 levels, saved games and the leaderboard API (fake Redis + Hive node)
const fs = require("fs"), path = require("path");
const D = require("./dyeburst/lib.js"), LV = require("./dyeburst/levels.js");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + "  got " + JSON.stringify(a) + " want " + JSON.stringify(b)); }
const A = D.A, C = D.COLS;
function board(map, load, next, coins) { const g = D.create("l", "t", { level: { map, shots: 50, nc: 5 }, coins: coins == null ? 200 : coins }); g.load = load; g.next = next || 1; return g; }
function to(g, r, c) { const t = D.reach(g, 4).find((x) => x.cell === r * C + c); return t && t.a; }

eq(fs.readFileSync(path.join(__dirname, "dyeburst/lib.js"), "utf8") === fs.readFileSync(path.join(__dirname, "../mes.fm/api/_dyeburst-lib.js"), "utf8"), true, "api/_dyeburst-lib.js is a byte-identical copy (cp)");

/* geometry */
[0, 300, 800, 1111, 1600].forEach((a) => { const d = D.dir(a), t = (a - 800) / 1800 * Math.PI; ok(Math.abs(d[0] - Math.sin(t)) < 1e-12 && Math.abs(d[1] - Math.cos(t)) < 1e-12, "direction " + a); });
for (const off of [0, 1]) for (let i = 0; i < D.N; i++) {
  const r = (i / C) | 0, c = i % C; if (c >= D.width(off, r)) continue;
  const nb = D.near(off, i, []);
  ok(nb.every((j) => { const r2 = (j / C) | 0, c2 = j % C, dx = D.cx(off, r, c) - D.cx(off, r2, c2), dy = D.cy(r) - D.cy(r2); return c2 < D.width(off, r2) && Math.abs(Math.sqrt(dx * dx + dy * dy) - 2) < 1e-9; }), "neighbours touch " + off + "/" + i);
  ok(nb.every((j) => D.near(off, j, []).includes(i)), "neighbours are mutual " + off + "/" + i);
}
{ const g = D.create("l", "t", { level: { map: "", shots: 9 } }); const t = D.trace(g, 800); eq(t.cell, 5, "straight up on an empty board sticks to the middle of the top row");
  const s = D.trace(g, 200); ok(s.pts.length > 3 && s.pts.slice(1, -1).every((p) => Math.abs(p[0] - 1) < 1e-9 || Math.abs(p[0] - 21) < 1e-9), "a flat shot bounces off the side walls"); 
  const m = D.trace(g, 1400); eq(m.pts.length, s.pts.length, "left and right shots mirror each other"); }

/* popping, falling, coins */
{ const g = board("11S....", 1); const a = to(g, 1, 0) != null ? to(g, 1, 0) : to(g, 1, 1); const e = D.act(g, a);
  eq([e.pop.length, e.coins >= 3, g.popped], [3, true, 3], "three of a colour pop and pay a coin each"); }
{ const g = board("1.2", 1); const e = D.act(g, to(g, 0, 1)); eq([e.pop.length, e.coins, g.streak], [0, 0, 0], "two of a colour do not pop"); }
{ const g = board("11/2/3P", 1); const e = D.act(g, to(g, 0, 2)); eq([e.pop.length, e.drop.length, e.purses], [3, 3, 1], "what hung on them falls"); eq(e.coins, 3 + 6 + 9 + 15, "coins: 1 a pop, 2 a fall, 10 for a purse, 15 for the level"); eq(g.over, "win", "clearing every colour wins"); }
{ const g = board("11.....S", 1); D.act(g, to(g, 0, 2)); eq(g.over, "win", "a stone left behind does not matter"); }
{ const g = board("11b", 1); const e = D.act(g, to(g, 1, 0) != null ? to(g, 1, 0) : to(g, 1, 1)); eq([e.ice, g.b[2]], [[2], 2], "a pop next to a frozen bubble melts it"); }
{ const g = board("1a1", 1); const e = D.act(g, to(g, 1, 0)); eq(e.pop.length, 0, "a frozen bubble does not count for a match"); }

/* what coins buy */
{ const g = board("22.........", 1, 3, 10); eq(D.act(g, A.dye + 2).dye, 2, "dye the loaded bubble"); eq(g.coins, 0, "dye costs 10"); eq(D.act(g, A.dye + 3), null, "no coins, no dye"); eq(D.act(g, to(g, 0, 2)).pop.length, 3, "the dyed bubble matches"); }
{ const g = board("1233", 3, 3); const e = D.act(g, D.paintCode(1, 3)); eq([e.paint, g.b[1], g.coins], [[1], 3, 188], "brush: one bubble on the board for 12"); }
{ const g = board("12221", 1, 1); D.act(g, A.bucket); const e = D.act(g, D.paintCode(2, 1)); eq([e.paint.length, g.coins, D.group(g, 0).length], [3, 170, 5], "bucket: the whole group for 30"); }
{ const g = board("1S", 1); eq(D.act(g, D.paintCode(1, 1)), null, "a stone cannot be painted"); eq(g.coins, 200, "and costs nothing"); eq(D.act(g, D.paintCode(0, 1)), null, "the same colour cannot be painted"); }
{ const g = board("22.33", 1); D.act(g, A.rainbow); const e = D.act(g, to(g, 0, 2)); eq(e.pop.length, 5, "rainbow pops both groups it touches"); eq(g.load === 1 || g.over === "win", true, "the loaded bubble stays for the next shot"); }
{ const g = board("12345S", 1); D.act(g, A.bomb); const e = D.act(g, 800); ok(e.pop.length >= 3 && e.pop.some((x) => x[1] === D.STONE), "a bomb clears two bubbles around it, stones too"); }
{ const g = board("12345S12345/1234512345/12345S12345", 1); D.act(g, A.fire); const e = D.act(g, 800); ok(e.pop.length >= 3 && e.cell === -1, "a fireball burns a line to the top"); }
{ const g = board("12", 1); D.act(g, A.bomb); eq([D.act(g, A.cancel).cancel, g.coins, g.sp], [1, 200, 0], "a power-up can be handed back before the shot"); eq(D.act(g, A.cancel), null, "only once"); }
{ const g = board("1.2", 1, 2), b0 = D.writeMap(g.b), rs = g.rs; D.act(g, 800); D.act(g, A.undo); eq([D.writeMap(g.b), g.rs, g.n, g.coins, g.load, g.next], [b0, rs, 0, 180, 1, 2], "undo gives the shot back for 20 coins"); eq(D.act(g, A.undo), null, "nothing left to undo"); }
{ const g = board("1.2", 1, 2); D.act(g, A.swap); eq([g.load, g.next], [2, 1], "swap"); D.act(g, A.aim); eq(g.aim, D.AIM_SHOTS, "long aim lasts six shots"); eq(D.act(g, A.aim), null, "and is not sold twice"); }
{ const g = D.create("l", "t", { level: { map: "1234512345", shots: 1 }, coins: 100 }); D.act(g, 800); eq(g.over, "shots", "out of shots"); eq(D.act(g, 800), null, "no shot after the end"); D.act(g, A.more); eq([g.over, g.lim, g.coins], ["", 6, 80], "five more for 20 coins"); }
{ const g = D.create("l", "t", { level: { map: "1234512345", shots: 1 }, coins: 60 }); eq(D.act(g, A.more10), null, "not before the bubbles are gone"); D.act(g, 800); D.act(g, A.more10); eq([g.over, g.lim, g.coins, g.spent], ["", 11, 20, 40], "ten more for 40 coins"); }
{ const g = D.create("l", "t", { level: { map: "1234512345", shots: 1 }, coins: 39 }); D.act(g, 800); g.coins = 39; eq(D.act(g, A.more10), null, "ten cost 40"); g.coins = 19; eq(D.act(g, A.more), null, "five cost 20"); }
{ const g = D.create("d", D.dailySeed("2026-12-30"), {}); while (!g.over) D.act(g, 800); g.coins = 99; eq([D.act(g, A.more), D.act(g, A.more10)], [null, null], "no extra bubbles on the ranked boards"); }
{ const g = D.create("l", "t", { level: { map: "12/21", shots: 9, press: 1 }, coins: 0 }); const e = D.act(g, 1500); eq([e.steel, g.b[0], g.b[C], g.off], [1, D.STEEL, 1, 1], "the ceiling comes down"); }
[NaN, -1, 1650, 4095, 1.5, "800", null].forEach((x) => eq(D.act(board("1", 1), x), null, "refused: " + x));

{ let flat = 0; for (let a = D.LOW; a <= D.HIGH; a += 10) flat = Math.max(flat, D.trace(D.create("l", "t", { level: { map: "", shots: 9 } }), a).pts.length - 2); ok(flat <= 4, "no shot a player can aim bounces more than four times: " + flat); }
for (const md of ["e", "d", "z"]) { const g = D.create(md, "x"); eq(D.lowest(g), 7, md + " starts with eight full rows"); ok(Array.from({ length: D.N }, (_, i) => i).every((i) => ((i / C) | 0) > 7 || i % C >= D.width(g.off, (i / C) | 0) || g.b[i]), md + ": no gaps"); }

/* nothing ever floats, nothing overlaps, coins never go below zero: random play with random spending */
{ let R = 7; const rnd = (k) => (R = (R * 48271) % 2147483647) % k;
  for (const md of ["e", "d", "z"]) for (let s = 0; s < 12; s++) {
    const g = D.create(md, "r" + s), list = [];
    for (let k = 0; k < 160 && !g.over; k++) {
      const pick = rnd(9), code = pick < 6 ? rnd(1601) : [A.swap, A.undo, A.aim, A.dye + 1 + rnd(7), A.rainbow, A.bomb, A.fire, A.cancel, D.paintCode(rnd(D.N), 1 + rnd(7))][rnd(9)];
      if (D.act(g, code)) list.push(code);
      if (g.coins < 0 || (!g.over && D.loose(g).length)) { ok(false, md + s + " broke at " + k); break; }
      for (let r = 0; r < D.ROWS; r++) if (D.width(g.off, r) === 10 && g.b[r * C + 10]) ok(false, "bubble outside a short row");
    }
    ok(true, ""); const back = D.replay(md, "r" + s, D.decode(D.encode(list)));
    eq([back.g.sc, back.g.n, back.g.coins, D.writeMap(back.g.b)], [g.sc, g.n, g.coins, D.writeMap(g.b)], "replay gives the same game " + md + s);
  } }

/* every level: its own solution wins without coins, within three stars; the map hangs together; the bot also finds a way in the page */
eq(LV.length, 250, "250 levels"); eq(new Set(LV.map((L) => L.map)).size, 250, "no level twice");
eq(D.hash(LV.slice(0, 100).map((L) => L.map + L.sol + L.shots).join()), 3292181638, "levels 1-100 never change: people have stars on them");
LV.forEach((L, i) => {
  const x = D.replay("l", "level-" + (i + 1), D.decode(L.sol), { level: L, coins: 0 });
  ok(!x.err && x.g.over === "win" && x.g.n <= L.s3 && L.s3 < L.s2 && L.s2 < L.shots, "level " + (i + 1) + " is won by its solution: " + (x.err || x.g.over + " " + x.g.n));
  const g = D.create("l", "level-" + (i + 1), { level: L }); eq(D.loose(g).length, 0, "level " + (i + 1) + ": nothing floats at the start"); eq(D.writeMap(g.b), L.map, "map round trip " + (i + 1));
  ok(L.shots <= 90, "level " + (i + 1) + " is not endless");
  { const rows = L.map.split("/"); ok(rows.length >= 5 && rows.every((q, r) => q.length === D.width(0, r) && !q.includes(".")), "level " + (i + 1) + " is full from wall to wall"); }
  ok(D.decode(L.sol).every((c) => c > D.AMAX || (c >= D.LOW && c <= D.HIGH)), "level " + (i + 1) + ": its solution only uses angles a player can aim at");
});

/* saved games */
function bot(md, seed, max) { const g = D.create(md, seed), l = []; while (!g.over && g.n < (max || 900)) for (const c of D.moves(g, 40)[0].codes) { D.act(g, c); l.push(c); } return { g, l }; }
const E = bot("e", "abc123"), DAY = "2026-12-21", T = bot("d", D.dailySeed(DAY));
ok(E.g.over === "line", "endless ends"); ok(T.g.over && T.g.n <= 50, "the daily board has 50 shots");
const re = D.record(E.g, E.l), rd = D.record(T.g, T.l, DAY);
eq(D.verify(re), { ok: true, board: "e", sc: E.g.sc, n: E.g.n }, "endless game verifies"); eq(D.verify(rd).board, "d:" + DAY, "daily game verifies");
ok(JSON.stringify({ id: D.ID, j: re }).length < 8000, "fits in one Hive operation: " + JSON.stringify(re).length);
const cheat = (o, m) => ok(!D.verify(Object.assign({}, re, o)).ok, "refused: " + m);
cheat({ sc: re.sc + 10 }, "another score"); cheat({ n: re.n - 1 }, "another number of shots"); cheat({ s: "zzz" }, "another seed"); cheat({ a: re.a.slice(0, -2) }, "unfinished"); cheat({ a: re.a + "AA" }, "a shot after the end"); cheat({ md: "l" }, "a level"); cheat({ v: 3 }, "version"); ok(/update/.test(D.verify(Object.assign({}, re, { v: 1 })).err), "a game with the first rules is told to update"); cheat({ a: "A" }, "odd length"); cheat({ a: "!!" }, "bad letters"); cheat({ a: null }, "no shots"); cheat({ s: "<b>" }, "bad seed");
ok(!D.verify(Object.assign({}, rd, { d: "2026-12-20" })).ok, "refused: another day's board"); ok(!D.verify(null).ok && !D.verify([]).ok, "refused: nothing");

/* the API */
(async () => {
  process.env.UPSTASH_REDIS_REST_URL = "http://redis"; process.env.UPSTASH_REDIS_REST_TOKEN = "t"; process.env.VERCEL_ENV = "production";
  const kv = {}, z = {}, hs = {}; let hist = [];
  const run = (c) => { const [op, k, ...a] = c; switch (op) {
    case "INCR": return (kv[k] = (+kv[k] || 0) + 1); case "EXPIRE": return 1; case "GET": return kv[k] == null ? null : kv[k];
    case "SET": if (a.includes("NX") && kv[k] != null) return null; kv[k] = a[0]; return "OK";
    case "ZADD": (z[k] = z[k] || {})[a[1]] = +a[0]; return 1; case "ZSCORE": return z[k] && z[k][a[0]] != null ? String(z[k][a[0]]) : null; case "ZCARD": return Object.keys(z[k] || {}).length;
    case "ZREVRANGE": return Object.keys(z[k] || {}).sort((p, q) => z[k][q] - z[k][p]).slice(a[0], a[1] + 1); case "ZREVRANK": return Object.keys(z[k] || {}).sort((p, q) => z[k][q] - z[k][p]).indexOf(a[0]);
    case "HSET": (hs[k] = hs[k] || {})[a[0]] = a[1]; return 1; case "HMGET": return a.map((f) => (hs[k] || {})[f] || null); default: throw new Error("redis " + op); } };
  global.fetch = async (url, o) => ({ json: async () => (String(url).startsWith("http://redis") ? JSON.parse(o.body).map((c) => ({ result: run(c) })) : { result: hist }) });
  const h = require("../mes.fm/api/dyeburst.js");
  const call = async (method, x, hd) => { let code, body; const res = { setHeader() {}, status(c) { code = c; return res; }, json(j) { body = j; }, end() {} };
    await h({ method, query: method === "GET" ? x : {}, body: method === "POST" ? x : undefined, headers: Object.assign({ origin: "https://mes.fm", "content-type": "application/json", "x-forwarded-for": "1.2.3.4" }, hd || {}) }, res); return [code, body]; };
  const op = (acct, trx, rec, ts) => [1, { trx_id: trx, timestamp: new Date(ts || Date.now()).toISOString().slice(0, 19), op: ["custom_json", { id: D.ID, required_auths: [], required_posting_auths: [acct], json: JSON.stringify(rec) }] }];
  const tx = (c) => c.repeat(40), today = D.utcDate(Date.now()), Y = bot("d", D.dailySeed(today)), ry = D.record(Y.g, Y.l, today);
  hist = [op("alice", tx("a"), re), op("alice", tx("b"), Object.assign({}, re, { sc: 99999 })), op("bob", tx("c"), re), op("bob", tx("d"), ry), op("bob", tx("e"), Object.assign({}, rd))];
  let r = await call("POST", { act: "submit", acct: "alice", trx: tx("a") }); eq([r[0], r[1].rank, r[1].board, r[1].sc], [200, 1, "e", re.sc], "a saved endless game is ranked");
  eq((await call("POST", { act: "submit", acct: "alice", trx: tx("b") }))[0], 422, "a changed score is refused");
  eq((await call("POST", { act: "submit", acct: "bob", trx: tx("c") }))[0], 409, "a copy of someone else's game is refused");
  eq((await call("POST", { act: "submit", acct: "alice", trx: tx("c") }))[0], 404, "someone else's operation is not mine");
  r = await call("POST", { act: "submit", acct: "bob", trx: tx("d") }); eq([r[0], r[1].board], [200, "d:" + today], "today's board is ranked");
  if (today !== DAY && D.utcDate(Date.now() - 864e5) !== DAY) eq((await call("POST", { act: "submit", acct: "bob", trx: tx("e") }))[0], 422, "an old daily board is refused");
  r = await call("GET", { board: "e" }); eq([r[0], r[1].count, r[1].top[0].acct, r[1].top[0].n], [200, 1, "alice", re.n], "top list"); eq((await call("GET", { daily: today }))[1].count, 1, "daily count");
  eq((await call("GET", { board: "x" }))[0], 400, "bad board"); eq((await call("POST", { act: "submit" }, { origin: "https://evil.example" }))[0], 403, "other origins refused"); eq((await call("POST", { act: "x" }))[0], 400, "unknown action");
  eq((await call("POST", { act: "submit", acct: "../x", trx: tx("a") }))[0], 400, "bad account"); eq((await call("POST", {}, { "content-type": "text/plain" }))[0], 415, "JSON only"); eq((await call("PUT", {}))[0], 405, "other methods");
  eq((await call("OPTIONS", {}, { origin: "capacitor://localhost" }))[0], 204, "the app may ask");
  kv[Object.keys(kv).find((k) => k.startsWith("dye:rl:s:"))] = 999; eq((await call("POST", { act: "submit", acct: "alice", trx: tx("a") }))[0], 429, "too many saves");
  console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
})();
