// node tool_apps_src/golf-api-tests.js  -- runs mes.fm/api/golf.js with a fake Redis, a fake Hive node and a fake clock
"use strict";
process.env.UPSTASH_REDIS_REST_URL = "http://redis.test"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
const store = new Map(), zs = new Map(), hs = new Map(), chain = {};
const Z = (k) => { if (!zs.has(k)) zs.set(k, new Map()); return zs.get(k); }, H = (k) => { if (!hs.has(k)) hs.set(k, new Map()); return hs.get(k); };
global.fetch = async (url, opts) => {
  if (!/redis\.test/.test(url)) { const q = JSON.parse(opts.body); return { json: async () => ({ result: chain[q.params[0]] || [] }) }; }
  const out = JSON.parse(opts.body).map((c) => {
    const [op, k, v] = c, zr = (sgn) => { const e = [...Z(k).entries()].sort((a, b) => sgn * (a[1] - b[1])).slice(+c[2], +c[3] + 1); return { result: c[4] === "WITHSCORES" ? e.flatMap((x) => [x[0], String(x[1])]) : e.map((x) => x[0]) }; };
    if (op === "SET") { if (c.includes("NX") && store.has(k)) return { result: null }; store.set(k, v); return { result: "OK" }; }
    if (op === "GET") return { result: store.has(k) ? store.get(k) : null };
    if (op === "MGET") return { result: c.slice(1).map((x) => (store.has(x) ? store.get(x) : null)) };
    if (op === "DEL") { c.slice(1).forEach((x) => { store.delete(x); hs.delete(x); }); return { result: 1 }; }
    if (op === "INCR") { const n = (+store.get(k) || 0) + 1; store.set(k, String(n)); return { result: n }; }
    if (op === "HSET") { H(k).set(v, c[3]); return { result: 1 }; }
    if (op === "HSETNX") { if (H(k).has(v)) return { result: 0 }; H(k).set(v, c[3]); return { result: 1 }; }
    if (op === "HDEL") { H(k).delete(v); return { result: 1 }; }
    if (op === "HLEN") return { result: H(k).size };
    if (op === "HGETALL") return { result: [...H(k).entries()].flat() };
    if (op === "ZADD") { if (v === "LT") { const o = Z(k).get(c[4]); if (o === undefined || +c[3] < o) Z(k).set(c[4], +c[3]); } else Z(k).set(c[3], +v); return { result: 1 }; }
    if (op === "ZSCORE") return { result: Z(k).has(v) ? String(Z(k).get(v)) : null };
    if (op === "ZREM") { c.slice(2).forEach((x) => Z(k).delete(x)); return { result: 1 }; }
    if (op === "ZRANGE") return zr(1); if (op === "ZREVRANGE") return zr(-1);
    return { result: 1 };
  });
  return { json: async () => out };
};
const h = require("../mes.fm/api/golf.js"), G = require("./golf/lib.js"), T = h._test;
let f = 0, n = 0, clock = 1.8e12; Date.now = () => clock;
function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
async function call(method, req) { let code = 0, body = null; const res = { setHeader() {}, status(c) { code = c; return this; }, json(o) { body = o; } }; await h(Object.assign({ method, headers: { "content-type": "application/json" }, query: {}, socket: {} }, req), res); return { code, body }; }
const post = (body, ip) => call("POST", { body, headers: { "content-type": "application/json", "x-forwarded-for": ip || "1.1.1.1" } }), get = (query) => call("GET", { query });
/* a finished run for these options (the computer plays it) */
function play(code, seed) { const o = G.optParse(code), st = G.start(o), r = G.rng(seed); let k = 0; while (!st.done) G.play(st, G.cpu(st, "hard", k++ * 97 % 1200, r)); return { r: G.enc(st.shots), n: G.total(st.cards).n, to: G.total(st.cards).to }; }
(async () => {
  const O = "Mm03021123";
  eq((await post({ act: "new", o: "Fa09100000" })).code, 400, "bad options"); let r = await post({ act: "new", name: "Al<i>ce", o: "Mm03001123", pub: true }); const id = r.body.g.id, ka = r.body.key;
  eq([r.code, r.body.seat, r.body.g.status, r.body.g.players.map((p) => p.name), r.body.g.o], [200, 0, "wait", ["Alice"], "Mm03001000"], "new; the wished seed is dropped"); eq(/"k"/.test(JSON.stringify(r.body.g)), false, "no key hashes sent");
  eq((await get({ lobby: "1" })).body.open.map((o) => [o.id, o.name, o.players]), [[id, "Alice", 1]], "lobby"); eq((await post({ act: "start", id, key: ka })).code, 409, "not alone");
  const j = await Promise.all([post({ act: "join", id, name: "Bob" }, "2"), post({ act: "join", id, name: "Cem" }, "3")]); eq(j.map((x) => x.body.seat).sort(), [1, 2], "two joins at once get two seats"); const kb = j.find((x) => x.body.seat === 1).body.key, kc = j.find((x) => x.body.seat === 2).body.key;
  await post({ act: "join", id, name: "Dan" }, "4"); eq((await post({ act: "join", id, name: "Eve" }, "5")).code, 409, "full"); eq((await post({ act: "shots", id, key: ka, round: 1, r: "" })).code, 409, "not before the start"); eq((await post({ act: "start", id, key: kb })).code, 403, "only the host starts");
  r = await post({ act: "start", id, key: ka }); eq([r.code, r.body.g.status, r.body.g.round], [200, "play", 1], "start"); const o = r.body.g.o; eq((await post({ act: "start", id, key: ka })).body.g.o, o, "a second start changes nothing"); eq((await get({ lobby: "1" })).body.open.length, 0, "gone from the lobby"); eq((await post({ act: "join", id, name: "Late" }, "6")).code, 409, "too late");
  const A = play(o, 3), B = play(o, 8); r = await post({ act: "shots", id, key: ka, round: 1, r: A.r.slice(0, 11) }); eq([r.code, r.body.g.players[0].r.length], [200, 11], "first shot");
  eq((await post({ act: "shots", id, key: ka, round: 1, r: A.r.slice(0, 9) + "zz" + A.r.slice(11) })).code, 400, "impossible shot"); const ch = G.dec(A.r); ch[0].p = ch[0].p === 900 ? 800 : 900; eq((await post({ act: "shots", id, key: ka, round: 1, r: G.enc(ch) })).code, 409, "no changing afterwards"); eq((await post({ act: "shots", id, key: ka, round: 1, r: "" })).code, 200, "a late packet changes nothing"); eq((await post({ act: "shots", id, key: "x".repeat(24), round: 1, r: "" })).code, 403, "wrong key"); eq((await post({ act: "shots", id, key: ka, round: 2, r: "" })).code, 409, "wrong round");
  r = (await Promise.all([post({ act: "shots", id, key: ka, round: 1, r: A.r }), post({ act: "shots", id, key: kb, round: 1, r: B.r })]))[1]; r = await get({ id }); eq(r.body.g.players.slice(0, 2).map((p) => [p.n, p.to, p.done]), [[A.n, A.to, true], [B.n, B.to, true]], "both runs kept"); eq(r.body.g.status, "play", "others still play"); eq((await post({ act: "rematch", id, key: ka, round: 1 })).code, 409, "no rematch yet");
  await post({ act: "leave", id, key: kc }); eq((await get({ id })).body.g.status, "play", "Dan is still there"); clock += T.IDLE_MS + 1000; r = await get({ id }); const best = Math.min(A.n, B.n); eq([r.body.g.status, r.body.g.win], ["over", [A.n, B.n].map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0)], "an idle player does not hold the others up");
  r = await post({ act: "rematch", id, key: kb, round: 1 }); eq([r.body.g.round, r.body.g.status, r.body.g.players[0].r], [2, "play", ""], "rematch"); r = await post({ act: "rematch", id, key: ka, round: 1 }); eq(r.body.g.round, 2, "a second press does not skip a round");
  r = await post({ act: "new", name: "", o: O, pub: false }); eq([r.body.g.players[0].name, (await get({ lobby: "1" })).body.open.length], ["Guest", 0], "private guest game"); const p2 = r.body, q2 = await post({ act: "join", id: p2.g.id, name: "Z" }, "7"); await post({ act: "start", id: p2.g.id, key: p2.key }); r = await post({ act: "leave", id: p2.g.id, key: q2.body.key }); eq([r.body.g.status, r.body.g.win], ["over", [0]], "leaving a game of two ends it"); eq((await post({ act: "rematch", id: p2.g.id, key: p2.key, round: 1 })).code, 409, "nobody left");
  r = await post({ act: "new", o: O }); eq((await post({ act: "cancel", id: r.body.g.id, key: r.body.key })).body.ok, true, "cancel"); eq((await get({ id: r.body.g.id })).code, 404, "gone");
  eq((await get({ id: "../x" })).code, 400, "bad id"); eq((await post({ act: "zzz", id, key: ka })).code, 400, "unknown action"); eq((await call("POST", { body: {}, headers: { "content-type": "text/plain" } })).code, 415, "json only"); eq((await call("PUT", {})).code, 405, "method"); process.env.VERCEL_ENV = "production"; eq((await post({ act: "new", o: O })).code, 403, "other origins refused"); delete process.env.VERCEL_ENV;
  /* Hive */
  const put = (acct, obj, au) => { (chain[acct] = chain[acct] || []).push([chain[acct].length, { trx_id: "t" + Math.random(), timestamp: "2027-01-01T00:00:00", op: ["custom_json", { id: "mes_golf", required_auths: [], required_posting_auths: [au || acct], json: JSON.stringify(obj) }] }]); }, C = "Mm03000007", R1 = play(C, 4), R2 = play(C, 21);
  put("alice", { a: "round", g: "aaaaaaaa", o: C, r: R1.r, n: R1.n }); put("alice", { a: "round", g: "bbbbbbbb", o: C, r: R1.r, n: 3 }); put("bobby", { a: "round", g: "cccccccc", o: C, r: R1.r, n: R1.n }); put("bobby", { a: "round", g: "dddddddd", o: C, r: R2.r, n: R2.n, h: "alice", c: "aaaaaaaa" });
  eq((await post({ act: "hrun", acct: "alice", g: "aaaaaaaa" })).body, { ok: true, n: R1.n }, "round listed"); eq((await post({ act: "hrun", acct: "alice", g: "bbbbbbbb" })).code, 422, "false strokes"); eq((await post({ act: "hrun", acct: "bobby", g: "cccccccc" })).code, 409, "copied round"); eq((await post({ act: "hrun", acct: "bobby", g: "dddddddd" })).code, 200, "answer"); eq((await post({ act: "hrun", acct: "alice", g: "eeeeeeee" })).code, 404, "not there");
  r = await get({ htop: "M3" }); eq(r.body.top.map((t) => [t.acct, t.to]).sort(), [["alice", R1.to], ["bobby", R2.to]], "leaderboard"); eq(r.body.top[0].to <= r.body.top[1].to, true, "lowest first"); eq(r.body.recent.length, 2, "recent"); eq((await get({ htop: "constructor" })).code, 400, "unknown list"); r = await get({ hc: "alice/aaaaaaaa" }); eq([r.body.run.r, r.body.answers], [R1.r, [{ acct: "bobby", n: R2.n }]], "challenge with answers");
  console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(f ? 1 : 0);
})();
