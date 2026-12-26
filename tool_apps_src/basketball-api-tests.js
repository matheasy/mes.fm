// node tool_apps_src/basketball-api-tests.js  -- runs mes.fm/api/basketball.js with a fake Redis, a fake Hive node and a fake clock
"use strict";
process.env.UPSTASH_REDIS_REST_URL = "http://redis.test"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
const store = new Map(), zs = new Map();
const Z = (k) => { if (!zs.has(k)) zs.set(k, new Map()); return zs.get(k); };
const chain = {};   // account -> account-history entries (fake Hive node)
global.fetch = async (url, opts) => {
  if (!/redis\.test/.test(url)) {
    const q = JSON.parse(opts.body);
    return { json: async () => ({ result: chain[q.params[0]] || [] }) };
  }
  const out = JSON.parse(opts.body).map((c) => {
    const [op, k, v] = c;
    if (op === "SET") { if (c.includes("NX") && store.has(k)) return { result: null }; store.set(k, v); return { result: "OK" }; }
    if (op === "GET") return { result: store.has(k) ? store.get(k) : null };
    if (op === "MGET") return { result: c.slice(1).map((x) => (store.has(x) ? store.get(x) : null)) };
    if (op === "DEL") { store.delete(k); return { result: 1 }; }
    if (op === "INCR") { const n = (+store.get(k) || 0) + 1; store.set(k, String(n)); return { result: n }; }
    if (op === "ZADD") { if (v === "GT") { const o = Z(k).get(c[4]); if (o === undefined || +c[3] > o) Z(k).set(c[4], +c[3]); return { result: 1 }; } Z(k).set(c[3], +v); return { result: 1 }; }
    if (op === "ZREM") { c.slice(2).forEach((x) => Z(k).delete(x)); return { result: 1 }; }
    if (op === "ZREVRANGE") { const e = [...Z(k).entries()].sort((a, b) => b[1] - a[1]).slice(+c[2], +c[3] + 1); return { result: c[4] === "WITHSCORES" ? e.flatMap((x) => [x[0], String(x[1])]) : e.map((x) => x[0]) }; }
    return { result: 1 };
  });
  return { json: async () => out };
};
const h = require("../mes.fm/api/basketball.js");
let f = 0, n = 0;
function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
function mk(method, o) {
  const res = { code: 200, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  return { req: Object.assign({ method, query: {}, headers: { "x-forwarded-for": "1.1.1.1", "content-type": "application/json" }, body: null }, o), res };
}
async function call(method, o) { const { req, res } = mk(method, o); await h(req, res); return res; }
const post = (body, ip) => call("POST", { body, headers: { "x-forwarded-for": ip || "1.1.1.1", "content-type": "application/json" } });

const B = require("./basketball/lib.js"), T = h._test; let clock = 1e12; Date.now = () => clock;
const q = B.perfect(B.ROUNDS.B, 0), S = (t) => ({ t, p: q.p + 2, s: 0 }), wide = (t) => ({ t, p: q.p, s: 170 });
(async () => {
  let r = await post({ act: "new", name: "Alice<b>", pub: true }); eq(r.code, 200, "new"); const id = r.body.g.id, ka = r.body.key;
  eq([r.body.seat, r.body.g.names, r.body.g.tok, r.body.g.status], [0, ["Aliceb", null], undefined, "wait"], "new game, no secrets sent");
  r = await call("GET", { query: { lobby: "1" } }); eq(r.body.open.map((o) => [o.id, o.name]), [[id, "Aliceb"]], "listed");
  eq((await post({ act: "shots", id, key: ka, round: 0, r: "" })).code, 409, "nothing before somebody joined");
  clock += 50000; eq((await post({ act: "here", id, key: ka })).code, 200, "host still here"); clock += 50000; eq((await call("GET", { query: { lobby: "1" } })).body.open.length, 1, "still listed"); 
  r = await post({ act: "join", id, name: "Bob" }, "2.2.2.2"); eq([r.code, r.body.seat, r.body.g.status, r.body.g.start], [200, 1, "play", clock + T.START_MS], "join starts the clock"); const kb = r.body.key;
  eq((await post({ act: "join", id, name: "Eve" }, "3.3.3.3")).code, 409, "third player refused"); eq((await call("GET", { query: { lobby: "1" } })).body.open.length, 0, "gone from the lobby");
  eq((await post({ act: "cancel", id, key: ka })).code, 409, "no cancel after the start"); eq((await post({ act: "rematch", id, key: ka, round: 0 })).code, 409, "no rematch yet");
  const start = clock + T.START_MS; clock = start + 1500;
  eq((await post({ act: "shots", id, key: "x".repeat(24), round: 0, r: "" })).code, 403, "wrong key"); eq((await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(400)]) })).code, 400, "ahead of the clock"); eq((await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0), S(10)]) })).code, 400, "too quick"); eq((await post({ act: "shots", id, key: ka, round: 0, r: "zz" })).code, 400, "nonsense"); eq((await post({ act: "shots", id, key: ka, round: 1, r: "" })).code, 409, "wrong round");
  r = await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0), S(100)]) }); eq([r.code, r.body.g.pts, r.body.g.status], [200, [4, 0], "play"], "two baskets");
  r = await post({ act: "shots", id, key: kb, round: 0, r: B.enc([S(20), wide(120)]) }); eq([r.body.g.pts, r.body.g.runs[0]], [[4, 2], B.enc([S(0), S(100)])], "both runs kept");
  eq((await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0), S(120)]) })).code, 409, "no changing afterwards"); r = await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0)]) }); eq([r.code, r.body.g.pts[0]], [200, 4], "a late packet changes nothing");
  r = await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0), S(100)]), end: true }); eq(r.body.g.end, [false, false], "cannot end early");
  clock = start + T.DUR + 300; r = await post({ act: "shots", id, key: ka, round: 0, r: B.enc([S(0), S(100)]), end: true }); eq([r.body.g.end, r.body.g.status], [[true, false], "play"], "A done"); r = await post({ act: "shots", id, key: kb, round: 0, r: B.enc([S(20), wide(120)]), end: true }); eq([r.body.g.status, r.body.g.win, r.body.g.why], ["over", 0, "score"], "A wins");
  r = await post({ act: "rematch", id, key: kb, round: 0 }); eq([r.body.g.round, r.body.g.status, r.body.g.pts], [1, "play", [0, 0]], "rematch"); r = await post({ act: "rematch", id, key: ka, round: 0 }); eq([r.code, r.body.g.round], [200, 1], "second press does not skip a round");
  clock += T.START_MS + T.DUR + T.GRACE_MS + 1; r = await call("GET", { query: { id } }); eq([r.body.g.status, r.body.g.win], ["over", -1], "time out = draw at 0:0"); eq((await post({ act: "shots", id, key: ka, round: 1, r: "" })).code, 409, "too late");
  await post({ act: "rematch", id, key: ka, round: 1 }); r = await post({ act: "leave", id, key: ka }); eq([r.body.g.status, r.body.g.win, r.body.g.why], ["over", 1, "left"], "leaving loses"); eq((await post({ act: "rematch", id, key: kb, round: 2 })).code, 409, "no rematch with nobody");
  r = await post({ act: "new", name: "", pub: false }); eq(r.body.g.names[0], "Guest", "guest"); eq((await call("GET", { query: { lobby: "1" } })).body.open.length, 0, "private game not listed"); eq((await post({ act: "cancel", id: r.body.g.id, key: r.body.key })).body.ok, true, "cancel"); eq((await call("GET", { query: { id: r.body.g.id } })).code, 404, "gone");
  await post({ act: "new", name: "Zed" }); clock += 61000; eq((await call("GET", { query: { lobby: "1" } })).body.open.length, 0, "a host who went away drops out of the lobby");
  eq((await call("GET", { query: { id: "../x" } })).code, 400, "bad id"); eq((await post({ act: "zzz", id, key: ka })).code, 400, "unknown action"); eq((await call("POST", { body: {}, headers: { "content-type": "text/plain" } })).code, 415, "json only"); eq((await call("PUT", {})).code, 405, "method");
  process.env.VERCEL_ENV = "production"; eq((await post({ act: "new" })).code, 403, "other origins refused"); delete process.env.VERCEL_ENV;
  let last; for (let i = 0; i < 31; i++) last = await post({ act: "new" }, "9.9.9.9"); eq(last.code, 429, "limit");
  // Hive
  const put = (acct, j) => (chain[acct] = chain[acct] || []).push([chain[acct].length, { trx_id: "t" + acct + chain[acct].length, timestamp: new Date(clock).toISOString().slice(0, 19), op: ["custom_json", { id: "mes_bball", required_auths: [], required_posting_auths: [acct], json: JSON.stringify(j) }] }]);
  const run = (g, s, x) => Object.assign({ a: "run", g, v: "B", r: B.enc(s), p: B.run("B", s).pts }, x), ip = "5.5.5.5";
  eq((await post({ act: "hrun", acct: "alice", g: "aaaa2222" }, ip)).code, 404, "not on the chain yet"); put("alice", run("aaaa2222", [S(0), S(100), S(200)])); eq((await post({ act: "hrun", acct: "alice", g: "aaaa2222" }, ip)).body, { ok: true, pts: 7 }, "run listed"); eq((await post({ act: "hrun", acct: "alice", g: "aaaa2222" }, ip)).code, 200, "twice is fine");
  put("bob", run("bbbb2222", [S(0), S(100), S(200)])); eq((await post({ act: "hrun", acct: "bob", g: "bbbb2222" }, ip)).code, 409, "a copied run is refused"); put("bob", Object.assign(run("bbbb3333", [S(5)]), { p: 99 })); eq((await post({ act: "hrun", acct: "bob", g: "bbbb3333" }, ip)).code, 422, "false points refused");
  put("bob", run("bbbb4444", [S(3), S(103)], { h: "alice", c: "aaaa2222" })); eq((await post({ act: "hrun", acct: "bob", g: "bbbb4444" }, ip)).code, 200, "answer"); r = await call("GET", { query: { hc: "alice/aaaa2222" } }); eq([r.body.run.p, r.body.answers], [7, [{ acct: "bob", p: 4 }]], "challenge with its answer");
  put("bob", run("bbbb5555", [S(4)])); await post({ act: "hrun", acct: "bob", g: "bbbb5555" }, ip); r = await call("GET", { query: { htop: "1" } }); eq(r.body.top, [{ acct: "alice", p: 7 }, { acct: "bob", p: 4 }], "best runs only"); eq(r.body.recent.length, 3, "recent runs"); eq(r.body.recent[0].r, undefined, "lists stay small"); eq((await call("GET", { query: { hc: "x" } })).code, 400, "bad hc"); eq((await call("GET", { query: { hc: "nobody/aaaa2222" } })).code, 404, "unknown hc");
  console.log(n - f + " passed, " + f + " failed"); process.exit(f ? 1 : 0);
})();
