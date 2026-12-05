// node tool_apps_src/hover-racer-api-tests.js : mes.fm/api/hover.js with a fake Redis and a fake Hive node (uses runs made by hover-racer-tests.js).
"use strict";
const H = require("./hover-racer/lib.js");
const { recs } = require("./hover-racer-tests.js");
let fails = 0, n = 0;
function ok(c, msg) { n++; if (!c) { fails++; console.log("FAIL:", msg); } }
process.env.UPSTASH_REDIS_REST_URL = "http://redis.test"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
const store = new Map(), zs = new Map(), hs = new Map(), chain = {};
global.fetch = async (url, opts) => {
  if (!/redis\.test/.test(url)) { const q = JSON.parse(opts.body); return { json: async () => ({ result: chain[q.params[0]] || [] }) }; }
  const out = JSON.parse(opts.body).map((c) => {
    const [op, k] = c;
    const z = zs.get(k) || new Map(), hh = hs.get(k) || new Map();
    const sorted = () => [...z.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);
    switch (op) {
      case "SET": if (c.includes("NX") && store.has(k)) return { result: null }; store.set(k, c[2]); return { result: "OK" };
      case "GET": return { result: store.has(k) ? store.get(k) : null };
      case "INCR": { const v = (+store.get(k) || 0) + 1; store.set(k, String(v)); return { result: v }; }
      case "EXPIRE": return { result: 1 };
      case "ZADD": z.set(c[3], +c[2]); zs.set(k, z); return { result: 1 };
      case "ZSCORE": return { result: z.has(c[2]) ? String(z.get(c[2])) : null };
      case "ZRANK": { const i = sorted().indexOf(c[2]); return { result: i < 0 ? null : i }; }
      case "ZCARD": return { result: z.size };
      case "ZRANGE": return { result: sorted().slice(+c[2], +c[3] + 1) };
      case "HSET": hh.set(c[2], c[3]); hs.set(k, hh); return { result: 1 };
      case "HMGET": return { result: c.slice(2).map((x) => (hh.has(x) ? hh.get(x) : null)) };
    }
    return { result: null };
  });
  return { json: async () => out };
};
const api = require("../mes.fm/api/hover.js");
async function call(method, o) {
  const res = { code: 200, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  const req = Object.assign({ method, query: {}, headers: { "x-forwarded-for": "1.1.1.1", "content-type": "application/json" }, body: null }, o);
  await api(req, res); return res;
}
const post = (body, ip) => call("POST", { body, headers: { "x-forwarded-for": ip || "1.1.1.1", "content-type": "application/json" } });
let trxN = 0;
function put(acct, rec, signer) {
  const trx = (++trxN).toString(16).padStart(40, "0");
  (chain[acct] = chain[acct] || []).push([chain[acct].length, { trx_id: trx, block: 100 + trxN, timestamp: new Date().toISOString().slice(0, 19), op: ["custom_json", { id: "mes_hover", required_auths: [], required_posting_auths: [signer || acct], json: typeof rec === "string" ? rec : H.json(rec) }] }]);
  return trx;
}
(async () => {
  const r = recs.mesa;
  let x = await post({ act: "submit", acct: "alice", trx: put("alice", r) });
  ok(x.code === 200 && x.body.board === "mesa" && x.body.rank === 1 && x.body.lapRank === 1, "a real run is ranked " + JSON.stringify(x.body));
  x = await call("GET", { query: { board: "mesa" } });
  ok(x.body.top.length === 1 && x.body.top[0].acct === "alice" && x.body.top[0].t === r.t && x.body.top[0].sh === r.sh, "board lists it");
  x = await call("GET", { query: { board: "mesa:lap" } });
  ok(x.body.top[0].bl === r.bl, "best-lap board lists it");
  x = await post({ act: "submit", acct: "bob", trx: put("bob", r) });
  ok(x.code === 409, "someone else's exact run is refused");
  const t2 = JSON.parse(H.json(r)); t2.t -= 50;
  x = await post({ act: "submit", acct: "carol", trx: put("carol", t2) });
  ok(x.code === 422, "a faked time is refused (" + (x.body && x.body.error) + ")");
  x = await post({ act: "submit", acct: "dave", trx: put("dave", r, "eve") });
  ok(x.code === 404, "an operation signed by another account is not found");
  x = await post({ act: "submit", acct: "alice", trx: "ab".repeat(20) });
  ok(x.code === 404, "unknown transaction: wait for the block");
  x = await post({ act: "submit", acct: "alice", trx: put("alice", r) });
  ok(x.code === 200 && x.body.best === false, "saving the same run again keeps the best, no duplicate");
  x = await call("GET", { query: { mine: "alice", track: "mesa" } });
  ok(x.code === 200 && x.body.mine.t && x.body.mine.t.rank === 1 && x.body.mine.t.t === r.t && x.body.mine.lap.rank === 1 && x.body.mine.lap.bl === r.bl, "own runs found " + JSON.stringify(x.body));
  x = await call("GET", { query: { mine: "nobody", track: "mesa" } });
  ok(x.code === 200 && x.body.mine.t === null && x.body.mine.lap === null, "no runs = null");
  x = await call("GET", { query: { mine: "alice", track: "mesa:lap" } }); ok(x.code === 400, "mine needs a plain track");
  x = await call("GET", { query: { board: "nowhere" } }); ok(x.code === 400, "bad board refused");
  x = await post({ act: "nope" }); ok(x.code === 400, "bad action refused");
  x = await call("POST", { body: { act: "submit" }, headers: { "content-type": "text/plain" } }); ok(x.code === 415, "JSON only");
  let limited = false; for (let i = 0; i < 70; i++) { const y = await post({ act: "submit", acct: "zed", trx: "ab".repeat(20) }, "9.9.9.9"); if (y.code === 429) limited = true; }
  ok(limited, "saves are rate limited per network");
  x = await post({ act: "submit", acct: "frank", trx: put("frank", recs.orbit) });
  ok(x.code === 200 && x.body.board === "orbit", "another track has its own board");
  console.log(fails ? fails + " of " + n + " API checks FAILED" : "all " + n + " API checks passed");
  process.exit(fails ? 1 : 0);
})();
