// node tool_apps_src/hf32-simulator-tests.js -- the model against the figures printed in the HF32 review PDF, the sandbox rules, and the page's login in middleware.js
const H = require("./hf32-simulator/lib.js"), fs = require("fs"), path = require("path");
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("FAIL", m); } }, near = (a, b, t, m) => ok(Math.abs(a - b) <= t, m + ": " + a + " vs " + b);
const c = H.SNAP, R = H.RULES, s = H.status(c, R);
near(s.ratio, 25, 0.05, "debt ratio"); near(s.withDpf, 75, 0.1, "ratio with the DPF"); near(s.value, 38.5e6, 5e4, "38.5M PIXA"); near(100 * s.value / c.supply, 33, 0.5, "33% of supply");
ok(!s.open && s.print === 0 && s.haircut === 0, "closed, nothing printed, no haircut today");
near(H.ratio(c.pxs, 783, c.supply), 17, 0.1, "783 feed"); near(H.ratio(c.pxs, 2781, c.supply), 42, 0.1, "2,781 feed"); near(H.ratio(c.pxs, 2029, c.supply), 34.6, 0.05, "last hourly");
near(H.printRate(12.5, R), 50, 1e-9, "print rate half way");
{ const e = H.effFeed({ ...c, feed: 2781 }, R); near(H.ratio(c.pxs, e, c.supply), 30, 1e-6, "haircut holds the ratio at 30%"); }
near(c.pxp * 0.05, 2.1e6, 1, "2.1M a week"); near(100 * 2.1e6 / c.supply, 1.8, 0.05, "1.8% of supply");
const E = (lease, stake, more) => H.exodus(c, R, { lease, stake, weeks: 520, ...more });
const a = E(0, false), b = E(0, true), d = E(100, false);
near(H.holders(c.pxs).reduce((x, h) => x + h.pxs, 0), c.pxs, 1, "shares add up");
near(a.first / 1e6, 0.81, 0.01, "first week, no lease"); near(b.first / 1e6, 0.81, 0.01, "first week, staked"); near(d.first / 1e6, 2.1, 0.001, "first week, leased");
ok(a.under === 64, "64 weeks, got " + a.under); ok(Math.abs(b.under - 32) <= 2, "32 weeks (model within 2), got " + b.under); ok(d.under === 8, "8 weeks, got " + d.under);
ok(a.done[0] === 410 && b.done[0] === 63 && d.done[0] === 19, "largest holder 410/63/19, got " + [a.done[0], b.done[0], d.done[0]]);
ok(a.done[4] === 326 && b.done[4] === 59 && d.done[4] === 19, "median small 326/59/19, got " + [a.done[4], b.done[4], d.done[4]]);
near(E(0, false, { rule: "old" }).first, 38.5e6, 5e4, "old rule: all at once");
ok(E(100, false, { impact: 5 }).peak > d.peak, "price impact makes the ratio climb");
{ const r = H.replay(10, 0); near(r.through, 6154, 0.5, "replay"); near(r.ratio, 14.8, 0.05, "14.8% instead of 25.0%"); near(H.replay(10, 7.8e6).through, 20523, 60, "7.8M leased lets the week through"); near(r.sum, H.REPLAY.total, 5, "daily bars add up"); }
near(H.REPLAY.total * H.REPLAY.feed * (1 + H.FEE) * H.COLLATERAL / 1e6, 2.1, 0.15, "about 2.0M PIXA put in = the 200% lock");
near(H.ratio(c.pxs, H.witnessMedian(H.witnessFeeds(0)), c.supply), 34.6, 0.01, "median witness"); ok(H.WITNESS.length === 17, "17 witnesses");
{ const l = H.lag(1278, 2029, 0, 100); const x = l.find((p) => p.med > 2000); ok(x.h / 24 < 2 && x.h / 24 > 1.5, "haircut within two days: " + x.h); }
{ const p = H.planOut({ own: 1e6, inn: 0, outl: 0, pxs: 100, stake: false }, c, R); ok(p.n === 3 && Math.abs(p.got - 127800) < 1, "100 PXS, 1M PXP = 3 weeks"); ok(H.planOut({ own: 0, inn: 0, outl: 0, pxs: 1 }, c, R).n === Infinity, "no PXP = never"); }
{ const g = { ...c, feed: 500, worst: 500 }, q = H.planIn({ own: 1e6, inn: 0, outl: 0, pxs: 0 }, g, R, 100); near(q.weekly, 1e5 / 525, 1e-6, "weekly in"); ok(q.now === 100 && !q.why.length, "in goes through"); ok(H.planIn({ own: 1e6, inn: 0, outl: 0, pxs: 0 }, c, R, 100).why[0] === "closed", "closed today");
  ok(H.planIn({ own: 1e6, inn: 9e9, outl: 0, pxs: 0 }, g, R, 5000).why.includes("ceiling"), "leased PXP does not raise the ceiling"); }
// sandbox
{ const w = H.world(c, R), sum = () => Object.values(w.acc).reduce((x, a) => x + a.pxs, 0) + w.pend.filter((p) => p.kind === "out").reduce((x, p) => x + p.pxs, 0), s0 = sum();
  ok(!H.act(w, { type: "out", from: "dan", amt: 10 }).ok, "no PXP refused"); ok(H.act(w, { type: "lease", from: "cleo", to: "dan", amt: 2e6 }).ok, "lease"); near(H.eff(w, "cleo"), 3e6, 1, "lender loses it");
  ok(H.act(w, { type: "out", from: "dan", amt: 60 }).ok, "leased PXP works"); near(sum(), s0, 1e-9, "PXS conserved"); const p0 = w.acc.dan.pixa, S0 = w.c.supply; H.act(w, { type: "wait", amt: 3 }); ok(w.acc.dan.pixa === p0, "not yet"); H.act(w, { type: "wait", amt: 0.5 }); near(w.acc.dan.pixa - p0, 60 * 1278, 2, "paid after 3.5 days"); near(w.c.supply - S0, 60 * 1278, 2, "new PIXA");
  ok(H.act(w, { type: "unlease", from: "cleo", to: "dan", amt: 1 }).ok && H.eff(w, "cleo") === 3e6 && H.eff(w, "dan") === 0, "blocked"); H.act(w, { type: "wait", amt: 7 }); near(H.eff(w, "cleo"), 5e6, 1, "back after 7 days"); }
{ const w = H.world(c, R), m = H.maxOut(w, "eve"); near(m, 5e4 / 1278, 1e-6, "eve's weekly"); H.act(w, { type: "out", from: "eve", amt: m }); near(H.maxOut(w, "eve"), 0, 1e-6, "used up"); H.act(w, { type: "wait", amt: 3.5 }); near(H.maxOut(w, "eve"), m / 2, 0.05, "half back"); H.act(w, { type: "wait", amt: 30 }); near(H.maxOut(w, "eve"), m, 0.2, "does not add up"); }
{ const w = H.world({ ...c, feed: 500, worst: 500 }, R), p = w.acc.ben.pixa, S0 = w.c.supply; ok(H.act(w, { type: "in", from: "ben", amt: 100 }).ok, "create"); near(p - w.acc.ben.pixa, 105000, 1, "200% lock"); H.act(w, { type: "wait", amt: 4 }); near(p - w.acc.ben.pixa, 52500, 1, "cost + 5%"); near(S0 - w.c.supply, 52500, 1, "burnt"); }
// login
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "../mes.fm/middleware.js"), "utf8"), f = path.join(require("os").tmpdir(), "mw-" + process.pid + ".mjs"); fs.writeFileSync(f, src);
  const { default: mw, config } = await import("file://" + f); fs.unlinkSync(f);
  const go = async (p, u) => { const r = await mw(new Request("https://mes.fm" + p, u ? { headers: { authorization: "Basic " + Buffer.from(u).toString("base64") } } : {})); return r ? r.status : 200; };
  ok(config.matcher.includes("/hf32-simulator") && config.matcher.includes("/hf32-simulator/:path*"), "matcher covers the page and its script");
  ok(await go("/hf32-simulator") === 401 && await go("/hf32-simulator/js/hf32-simulator.js") === 401, "no login = 401"); ok(await go("/hf32-simulator", "pixa:wrong") === 401, "wrong password"); ok(await go("/hf32-simulator", "mes:911") === 200, "owner's login works too");
  ok(await go("/edits", "mes:911") === 200 && await go("/edits", "karo:rome") === 401 && await go("/awc/stats", "karo:rome") === 200, "other logins unchanged");
  if (process.env.HF32_LOGIN) { ok(await go("/hf32-simulator", process.env.HF32_LOGIN) === 200, "the page's login"); ok(await go("/edits", process.env.HF32_LOGIN) === 401, "the page's login opens nothing else"); }
  console.log((n - bad) + " / " + n + " passed"); process.exit(bad ? 1 : 0);
})();
