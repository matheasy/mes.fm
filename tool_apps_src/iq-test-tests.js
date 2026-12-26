/* node tool_apps_src/iq-test-tests.js */
const assert = require("assert"), fs = require("fs"), path = require("path"), L = require("./iq-test/lib.js"), B = require("./iq-test/bank.js"), T = L._t;
let n = 0; const ok = (c, m) => { n++; assert(c, m); };
for (const [a, b] of [["lib.js", "_iq-lib.js"], ["bank.js", "_iq-bank.js"]]) ok(fs.readFileSync(path.join(__dirname, "iq-test", a)).equals(fs.readFileSync(path.join(__dirname, "../mes.fm/api", b))), b + " is the same file: cp it");
// every kind and level used by a plan, many seeds: choices differ, the answer is one of them, the same seed gives the same question
const pairs = new Set(Object.values(L.MODES).flatMap((m) => L.parsePlan(m.plan).map((p) => p.k + p.d))), pos = {};
for (const p of pairs) { const k = p.slice(0, -1), d = +p.slice(-1);
  for (let i = 0; i < 150; i++) { const q = L.makeQ(k, d, "s" + i, {}), key = q.ch.map((c) => c.t || c.svg);
    ok(new Set(key).size === key.length && key.length >= 4 && key.length <= 6, p + " choices differ"); ok(q.a >= 0 && q.a < key.length && q.why && q.q, p); ok(!/undefined|NaN|null/.test(JSON.stringify(q)), p + " no holes " + JSON.stringify(q).slice(0, 300));
    if (!q.ch.every((c) => /^\$?\d+$/.test(c.t || ""))) pos[q.a] = (pos[q.a] || 0) + 1; } }
{ const tot = Object.values(pos).reduce((a, b) => a + b); ok([0, 1, 2, 3, 4].every((i) => pos[i] / tot > 0.14 && pos[i] / tot < 0.26), "right answers are spread out " + JSON.stringify(pos)); }
assert.deepStrictEqual(L.build("abc", "full"), L.build("abc", "full"));
// independent checks of the answers
for (let i = 0; i < 300; i++) {
  let q = L.makeQ("order", 4, "o" + i, {}); { const nm = q.ch.map((c) => c.t), all = perm([...nm.keys()]).filter((p) => q.say.every((s) => sat(s, p, nm))); ok(all.length === 1, "one order"); const at = /came (\w+)\?/.exec(q.q)[1], w = at === "last" ? nm.length - 1 : ["first", "second", "third", "fourth"].indexOf(at); ok(all[0][w] === q.a, "order answer"); }
  q = L.makeQ("code", 4, "c" + i, {}); ok(q.ch[q.a].t.length === 4, "code");
  q = L.makeQ("walk", 5, "w" + i, {}); { let x = 0, y = 0, f = ["north", "east", "south", "west"].indexOf(/facing (\w+)/.exec(q.say[0])[1]); for (const m of q.say[0].matchAll(/Walk (\d+)|Turn (\w+)/g)) { if (m[1]) { x += [0, 1, 0, -1][f] * m[1]; y += [1, 0, -1, 0][f] * m[1]; } else f = (f + { right: 1, left: 3, round: 2 }[m[2]]) % 4; } const t = q.ch[q.a].t, g = (w) => +((new RegExp("(\\d+) " + w).exec(t) || [0, 0])[1]); ok(g("north") - g("south") === y && g("east") - g("west") === x, "walk"); }
  q = L.makeQ("cubes", 5, "k" + i, {}); ok(+q.ch[q.a].t === (/: ([\d + ]+) =/.exec(q.why)[1].split("+").reduce((a, b) => a + +b, 0)), "cubes");
}
function perm(a) { return a.length < 2 ? [a] : a.flatMap((x, i) => perm(a.filter((_, j) => j !== i)).map((p) => [x, ...p])); }
function sat(s, p, nm) { const w = s.match(/[A-Z][a-z]+/g).filter((x) => nm.includes(x)).map((x) => p.indexOf(nm.indexOf(x))); return /finished before/.test(s) ? w[0] < w[1] : /straight after/.test(s) ? w[0] === w[1] + 1 : /neither/.test(s) ? w[0] > 0 && w[0] < p.length - 1 : /Exactly one/.test(s) ? Math.abs(w[0] - w[1]) === 2 : Math.abs(w[0] - w[1]) !== 1; }
// cube nets: every net folds, opposites are pairs, and squares in line two apart are opposite
for (const net of T.NETS) { const o = T.opposite(net); ok(o.every((j, i) => j >= 0 && j !== i && o[j] === i), "net pairs"); net.forEach((p, i) => net.forEach((q, j) => { if (p[1] === q[1] && q[0] === p[0] + 2 && net.some((z) => z[1] === p[1] && z[0] === p[0] + 1)) ok(o[i] === j, "two apart = opposite"); })); }
ok(new Set(T.NETS.map((c) => [T.canon(c), T.canon(T.flip(c))].sort()[0])).size === T.NETS.length, "nets are all different");
// logic: classic conclusions
ok(T.follows([["all", 0, 1], ["all", 1, 2]], ["all", 0, 2]) && T.follows([["all", 0, 1], ["all", 1, 2]], ["some", 2, 0]) && !T.follows([["all", 0, 1], ["some", 1, 2]], ["some", 0, 2]) && T.follows([["no", 0, 1], ["all", 2, 1]], ["no", 0, 2]) && !T.follows([["all", 0, 1], ["all", 2, 1]], ["some", 0, 2]), "syllogisms");
// folding: one hole, two folds = four holes
ok(T.unfold([[0, 0]], [{ ax: 0, at: 2 }, { ax: 1, at: 2 }]).length === 4 && T.unfold([[0, 0]], [{ ax: 0, at: 2 }, { ax: 1, at: 2 }, { ax: 0, at: 1 }]).length === 8, "unfold");
// word bank
for (const k of ["an", "odd", "syn"]) B[k].forEach((x) => { const c = k === "odd" ? x[1].concat(x[2]) : k === "an" ? x[5].concat(x[4]) : x[3].concat(x[2]); ok(c.length === 5 && new Set(c).size === 5, "five different: " + c); });
ok("listen silent enlist tinsel".split(" ").every((w) => [...w].sort().join("") === "eilnst"), "anagrams");
// the plans use each word question once, and a test never repeats one
for (let i = 0; i < 40; i++) for (const m of Object.keys(L.MODES)) { const t = L.build("t" + i, m), w = t.q.map((q) => q.q + (q.fig || "") + (q.big || "") + (q.say || []).join() + q.ch.map((c) => c.t || c.svg).sort().join("|")); ok(new Set(w).size === w.length, "no question twice in " + m); if (m === "pics") ok(!t.q.some((q) => q.dom === "Words"), "no word questions"); }
// score: more right is never lower, blank = wrong, ends of the scale
for (const m of Object.keys(L.MODES)) { const t = L.build("x", m), all = t.q.map((q) => q.a); let last = 0; for (let k = 0; k <= all.length; k++) { const s = L.score(t, all.map((a, i) => (i < k ? a : null))); ok(s.iq >= last && s.lo <= s.iq && s.iq <= s.hi && s.right === k && s.blank === all.length - k, m + " rises"); last = s.iq; } ok(last >= 122 && last <= 145, m + " top " + last); const wrong = L.score(t, all.map((a, i) => (a + 1) % t.q[i].ch.length)); ok(wrong.iq < 72, m + " bottom " + wrong.iq); }
ok(Math.abs(L.below(100) - 0.5) < 1e-6 && Math.abs(L.below(115) - 0.8413) < 1e-3, "bell curve");
{ const t = L.build("x", "full"), r = L.score(t, t.q.map((q, i) => (i % 2 ? q.a : null))); r.secs = 900; const d = L.decRes(L.encRes(r)); ok(d.iq === r.iq && d.right === r.right && d.total === 36 && d.secs === 900, "result in a link"); ok(L.decRes("full.999.1.1.1.1-1.1-1.1-1.1-1.1-1") === null && L.decRes("x") === null, "bad links refused"); assert.deepStrictEqual(L.decAns(L.encAns([1, null, 3], 3), 3), [1, null, 3]); ok(L.decAns("12", 3) === null && L.decAns("1x2", 3) === null, "bad answers refused"); }
// the server, with a small stand-in for Redis
(async () => {
  const db = {}, z = {}, h = {}; process.env.UPSTASH_REDIS_REST_URL = "http://redis"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
  const sorted = (k) => Object.entries(z[k] || {}).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const cmd = ([c, k, ...a]) => ({ SET: () => { db[k] = a[0]; return "OK"; }, GET: () => db[k] || null, GETDEL: () => { const v = db[k] || null; delete db[k]; return v; }, MGET: () => [k, ...a].map((x) => db[x] || null), INCR: () => (db[k] = (+db[k] || 0) + 1), EXPIRE: () => 1, HINCRBY: () => { h[k] = h[k] || {}; return (h[k][a[0]] = (h[k][a[0]] || 0) + a[1]); }, HGETALL: () => Object.entries(h[k] || {}).flat().map(String), ZADD: () => { (z[k] = z[k] || {})[a[1]] = +a[0]; return 1; }, ZREM: () => { delete (z[k] || {})[a[0]]; return 1; }, ZREVRANGE: () => sorted(k).slice(a[0], a[1] + 1), ZCARD: () => sorted(k).length, ZREMRANGEBYRANK: () => 0, ZREVRANK: () => { const i = sorted(k).indexOf(a[0]); return i < 0 ? null : i; } })[c]();
  global.fetch = async (u, o) => ({ json: async () => JSON.parse(o.body).map((x) => ({ result: cmd(x) })) });
  const api = require("../mes.fm/api/iq.js"), call = (method, x) => new Promise((done) => { const res = { setHeader() {}, status(c) { this.c = c; return this; }, json(o) { done(Object.assign({ code: this.c }, o)); } }; api({ method, headers: { "x-forwarded-for": "1.2.3.4" }, query: method === "GET" ? x : {}, body: x }, res); });
  const now = Date.now, real = now(); let t = real; Date.now = () => t;
  const s = await call("POST", { a: "start", mode: "quick" }), test = L.build(s.seed, "quick"), all = L.encAns(test.q.map((q) => q.a), 12); ok(s.code === 200 && s.secs === 600, "start");
  t += 300000; const f = await call("POST", { a: "finish", id: s.id, mode: "quick", ans: all }); ok(f.ranked && L.decRes(f.res).right === 12 && f.secs === 300, "finish " + JSON.stringify(f));
  ok((await call("POST", { a: "finish", id: s.id, mode: "quick", ans: all })).code === 409, "only once"); ok((await call("POST", { a: "name", rid: f.rid, key: "0".repeat(32), name: "X" })).code === 403, "wrong key");
  ok((await call("POST", { a: "name", rid: f.rid, key: f.key, name: "sh1t" })).code === 400, "rude name"); const nm = await call("POST", { a: "name", rid: f.rid, key: f.key, name: "Ann" }); ok(nm.rank.all === 1 && nm.rank.month === 1, "rank");
  const b = await call("GET", { board: "quick", p: "all" }); ok(b.rows.length === 1 && b.rows[0].n === "Ann" && b.count === 1 && b.rows[0].right === 12, "board"); ok((await call("GET", { r: f.rid })).res === f.res, "shared result");
  const s2 = await call("POST", { a: "start", mode: "quick" }); t += 5000; const f2 = await call("POST", { a: "finish", id: s2.id, mode: "quick", ans: all.replace(/./g, "0") }); ok(!f2.ranked && /quickly/.test(f2.why), "too fast is not ranked"); ok((await call("POST", { a: "name", rid: f2.rid, key: f2.key, name: "Bob" })).code === 409, "and gets no place");
  const s3 = await call("POST", { a: "start", mode: "quick" }); t += 800000; ok(/longer/.test((await call("POST", { a: "finish", id: s3.id, mode: "quick", ans: all })).why), "too slow is not ranked");
  await call("POST", { a: "remove", rid: f.rid, key: f.key }); ok((await call("GET", { board: "quick" })).rows.length === 0, "removed"); ok((await call("POST", { a: "finish", id: "zzz", mode: "quick", ans: "1" })).code === 400, "bad request");
  Date.now = now; console.log("iq-test: " + n + " checks passed");
})();
