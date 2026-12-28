/* MESHF32: the pure maths of mes.fm/hf32-simulator (Pixa hardfork 32, PXS conversions). No DOM. Amounts: PIXA, PXS, PXP (1 PXP = 1 PIXA staked).
   feed = PIXA per PXS. Rules that exist today (3.5 days, 200% collateral, 5% fee, 30% haircut) follow pixacore; the HF32 rules follow the review PDF. */
(function (root, make) { var m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MESHF32 = m; })(this, function () {
  'use strict';
  var BIGMAC = 6.22, FEE = 0.05, COLLATERAL = 2, DELAY = 3.5;
  /* the PDF's snapshot, 28 December 2026 16:33 UTC */
  var SNAP = { supply: 115.4e6, pxs: 30115, dpf: 240500, feed: 1278, worst: 2029, pxp: 42e6 };
  var RULES = { out: 5, inn: 10, start: 10, stop: 15, cut: 30 };
  var WITNESS = [17, 17, 19.9, 26.7, 33, 33, 33.5, 33.9, 34.6, 35.7, 37.2, 37.2, 39.3, 39.3, 42, 42, 42];  // read off the PDF's dot chart (% ratio)

  function ratio(pxs, feed, supply) { var v = pxs * feed; return v <= 0 ? 0 : 100 * v / (supply + v); }
  function feedForRatio(r, pxs, supply) { return r / (100 - r) * supply / pxs; }
  /* the node never values the PXS at more than cut% of the total: this is the haircut */
  function effFeed(c, R) { if (c.pxs <= 0) return c.feed; return Math.min(c.feed, R.cut / (100 - R.cut) * c.supply / c.pxs); }
  function haircut(c, R) { return 100 * (1 - effFeed(c, R) / c.feed); }
  function printRate(r, R) { return r >= R.stop ? 0 : r <= R.start ? 100 : 100 * (R.stop - r) / (R.stop - R.start); }
  function status(c, R) {
    var r = ratio(c.pxs, c.feed, c.supply);
    return { ratio: r, withDpf: ratio(c.pxs + c.dpf, c.feed, c.supply), value: c.pxs * c.feed, eff: effFeed(c, R), haircut: haircut(c, R),
      print: printRate(r, R), open: r < R.stop, usd: BIGMAC / c.feed, zone: r >= R.cut ? 3 : r >= R.stop ? 2 : r > R.start ? 1 : 0 };
  }

  /* one account, out of PXS: week by week. a = {own, inn, outl, pxs, stake} */
  function planOut(a, c, R, max) {
    var f = effFeed(c, R), left = a.pxs, own = a.own, weeks = [], got = 0; max = max || 2600;
    while (left > 1e-6 && weeks.length < max) {
      var p = R.out / 100 * Math.max(0, own - a.outl + a.inn);
      if (p <= 0) return { weeks: weeks, n: Infinity, got: got, power: 0, eff: f };
      var x = Math.min(left, p / f); left -= x; got += x * f; if (a.stake) own += x * f;
      weeks.push({ pxs: x, pixa: x * f, left: Math.max(0, left), got: got, power: p });
    }
    return { weeks: weeks, n: left > 1e-6 ? Infinity : weeks.length, got: got, power: R.out / 100 * Math.max(0, a.own - a.outl + a.inn), eff: f };
  }
  /* one account, into PXS. want = PXS wanted; have = PXS already held. The cost counts at the lowest PIXA price of the last 3.5 days + 5% fee, twice that is locked */
  function planIn(a, c, R, want) {
    var worst = Math.max(c.worst || 0, c.feed), cost = worst * (1 + FEE), r0 = ratio(c.pxs, c.feed, c.supply), why = [], ok = want;
    var weekly = R.inn / 100 * Math.max(0, a.own - a.outl + a.inn) / cost, ceil = Math.max(0, a.own / c.feed - (a.pxs || 0)), funds = a.pixa === undefined ? Infinity : a.pixa / (cost * COLLATERAL);
    var room = Math.max(0, feedRoom(c, R));
    if (r0 >= R.stop) { why.push('closed'); ok = 0; }
    if (want > room && r0 < R.stop) { why.push('room'); ok = Math.min(ok, room); }
    if (want > ceil) { why.push('ceiling'); ok = Math.min(ok, ceil); }
    if (want > funds) { why.push('funds'); ok = Math.min(ok, funds); }
    if (want > weekly) { why.push('weekly'); }
    return { weekly: weekly, ceiling: ceil, room: room, total: ok, now: Math.min(ok, weekly), n: ok <= 0 ? 0 : weekly <= 0 ? Infinity : Math.ceil(ok / weekly - 1e-9),
      why: why, costEach: cost, lock: Math.min(ok, weekly) * cost * COLLATERAL, finalCost: Math.min(ok, weekly) * c.feed * (1 + FEE), after: ratio(c.pxs + Math.min(ok, weekly), c.feed, c.supply) };
  }
  /* how many PXS can be created before the ratio reaches the stop line (PIXA supply unchanged until the collateral is settled) */
  function feedRoom(c, R) { return R.stop / (100 - R.stop) * c.supply / c.feed - c.pxs; }

  /* Holders: an ILLUSTRATIVE split tuned to the PDF's exit table (two accounts = 84% of the PXS, 158 smaller ones). weeks = own exit time without leasing. */
  var HOLD = [
    { name: 'Largest holder', n: 1, share: 0.4935, weeks: 409.8 },
    { name: 'Second holder', n: 1, share: 0.3481, weeks: 93 },
    { name: 'Small, lots of PXP', n: 30, share: 0.0145, weeks: 1 },
    { name: 'Small, some PXP', n: 35, share: 0.0610, weeks: 40 },
    { name: 'Small, typical', n: 28, share: 0.0520, weeks: 325.8 },
    { name: 'Small, hardly any PXP', n: 65, share: 0.0309, weeks: 1500 }
  ];
  function holders(pxs) {
    var base = SNAP.pxs * SNAP.feed;
    return HOLD.map(function (h) { return { name: h.name, n: h.n, pxs: pxs * h.share, pxp: h.share * base / h.weeks / 0.05 }; });
  }
  /* everyone leaves as fast as allowed. o = {lease %, stake bool, join %, drift % price change a week, impact (price fall in % per 1% new supply), rule 'new'|'old', weeks} */
  function exodus(c, R, o) {
    var hs = holders(c.pxs), join = (o.join === undefined ? 100 : o.join) / 100, L = o.lease / 100, S = c.supply, D = c.pxs, F = c.feed, out = [], n = o.weeks || 104;
    hs.forEach(function (h) { h.left = h.pxs * join; });
    var ownSum = hs.reduce(function (s, h) { return s + h.pxp; }, 0), pool = Math.max(c.pxp || SNAP.pxp, ownSum);
    out.push({ w: 0, ratio: ratio(D, F, S), supply: S, pxs: D, issued: 0, feed: F, usd: BIGMAC / F, hair: haircut({ pxs: D, feed: F, supply: S }, R) });
    var res = { first: 0, under: null, done: hs.map(function () { return null; }) };
    for (var w = 1; w <= n; w++) {
      var ef = effFeed({ pxs: D, feed: F, supply: S }, R), tot = hs.reduce(function (s, h) { return s + h.left; }, 0), add = 0, burnt = 0;
      hs.forEach(function (h, i) {
        if (h.left <= 1e-9) return;
        var pw = o.rule === 'old' ? Infinity : R.out / 100 * ((1 - L) * h.pxp + L * pool * h.left / tot), x = Math.min(h.left, pw / ef);
        h.left -= x; burnt += x; add += x * ef; if (o.stake) { h.pxp += x * ef; }
        if (h.left <= 1e-9 && res.done[i] === null) res.done[i] = w;
      });
      if (o.stake) pool += add;
      var S0 = S; S += add; D = Math.max(0, D - burnt);
      F = F / Math.max(0.02, 1 + (o.drift || 0) / 100) / Math.max(0.02, 1 - (o.impact || 0) * add / S0);
      F = Math.min(F, 1e9);
      out.push({ w: w, ratio: ratio(D, F, S), supply: S, pxs: D, issued: add, feed: F, usd: BIGMAC / F, hair: haircut({ pxs: D, feed: F, supply: S }, R) });
      if (w === 1) res.first = add;
    }
    out.forEach(function (p) { if (res.under === null && p.ratio < R.stop) res.under = p.w; });
    res.weeks = out; res.peak = Math.max.apply(null, out.map(function (p) { return p.ratio; })); res.total = out[out.length - 1].supply - c.supply;
    return res;
  }

  /* the week of 26 November replayed. Known points: 10% a week and no lease = 6,154 PXS; 7.8M PXP leased = the whole week. Straight line between. */
  var REPLAY = { days: [['26 Nov', 919], ['27 Nov', 12491], ['28 Nov', 0], ['29 Nov', 0], ['30 Nov', 0], ['1 Dec', 2579], ['2 Dec', 4530]], total: 20523, at10: 6154, feed: BIGMAC / 0.12 };
  function replay(inPct, leased) {
    var cost = REPLAY.feed * (1 + FEE), t = Math.min(REPLAY.total, REPLAY.at10 * inPct / 10 + inPct / 100 * leased / cost), left = t;
    var sum = REPLAY.days.reduce(function (s, d) { return s + d[1]; }, 0);
    return { through: t, stopped: REPLAY.total - t, ratio: ratio(SNAP.pxs - (REPLAY.total - t), SNAP.feed, SNAP.supply), pixaLeft: left, sum: sum };
  }

  /* the official price = the median of the last 84 hourly feeds. The feed moves from a to b over ramp hours. */
  function lag(a, b, ramp, hours) {
    var win = [], out = [], i; for (i = 0; i < 84; i++) win.push(a);
    for (var h = 0; h <= hours; h++) {
      var t = ramp <= 0 ? (h > 0 ? 1 : 0) : Math.min(1, h / ramp), f = a * Math.pow(b / a, t);
      if (h > 0) { win.push(f); win.shift(); }
      var s = win.slice().sort(function (x, y) { return y - x; });  // the node sorts by PXS per PIXA, lowest first
      out.push({ h: h, feed: f, med: s[42], worst: s[0] });
    }
    return out;
  }
  function witnessFeeds(shift) { return WITNESS.map(function (r) { return feedForRatio(r, SNAP.pxs, SNAP.supply) * (1 + (shift || 0) / 100); }); }
  function witnessMedian(feeds) { if (!feeds.length) return null; var s = feeds.slice().sort(function (x, y) { return y - x; }); return s[Math.floor(s.length / 2)]; }
  /* a post's reward: half PXP; the other half is PXS as far as the print rate allows, the rest liquid PIXA. Values in PXS */
  function payout(v, r, R) { var p = printRate(r, R) / 100; return { pxp: v / 2, pxs: v / 2 * p, pixa: v / 2 * (1 - p) }; }

  /* ---- the sandbox: a few accounts on a small ledger ---- */
  function world(c, R) {
    var acc = function (name, role, pixa, pxs, pxp) { return { name: name, role: role, pixa: pixa, pxs: pxs, pxp: pxp, used: 0 }; };
    return { t: 0, c: { supply: c.supply, pxs: c.pxs, dpf: c.dpf, feed: c.feed, worst: Math.max(c.worst || 0, c.feed), pxp: c.pxp }, R: JSON.parse(JSON.stringify(R)), market: 0,
      acc: { ana: acc('Ana', 'pixel artist', 50000, 120, 400000), ben: acc('Ben', 'NFT collector', 3000000, 20, 2000000), cleo: acc('Cleo', 'long-term staker', 200000, 0, 5000000), dan: acc('Dan', 'newcomer', 5000, 60, 0), eve: acc('Eve', 'large PXS holder', 100000, 9000, 1000000) },
      leases: [], blocked: [], pend: [], log: [] };
  }
  function leased(w, k, f) { return w.leases.reduce(function (s, l) { return s + (l[f] === k ? l.amt : 0); }, 0); }
  function blocked(w, k) { return w.blocked.reduce(function (s, b) { return s + (b.k === k ? b.amt : 0); }, 0); }
  function eff(w, k) { return Math.max(0, w.acc[k].pxp - leased(w, k, 'from') - blocked(w, k) + leased(w, k, 'to')); }
  /* free power in PXP: one shared weekly power, so x PIXA out uses x / out%, x PIXA in uses x / in% */
  function free(w, k) { return Math.max(0, eff(w, k) - w.acc[k].used); }
  function maxOut(w, k) { return Math.min(w.acc[k].pxs, free(w, k) * w.R.out / 100 / effFeed(w.c, w.R)); }
  function maxIn(w, k) {
    var a = w.acc[k], cost = w.c.worst * (1 + FEE); if (ratio(w.c.pxs, w.c.feed, w.c.supply) >= w.R.stop) return 0;
    return Math.max(0, Math.min(free(w, k) * w.R.inn / 100 / cost, a.pxp / w.c.feed - a.pxs, a.pixa / cost / COLLATERAL, feedRoom(w.c, w.R)));
  }
  function n0(x) { return (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100).toLocaleString('en-US'); }
  var EPS = 1e-6;
  function act(w, op) {
    var a = w.acc[op.from], b = w.acc[op.to], x = +op.amt, no = function (m) { w.log.push({ t: w.t, ok: false, m: m }); return { ok: false, msg: m }; }, yes = function (m) { w.log.push({ t: w.t, ok: true, m: m }); return { ok: true, msg: m }; };
    if (op.type === 'wait') { step(w, x); return yes('⏩ ' + n0(x) + (x === 1 ? ' day passes.' : ' days pass.')); }
    if (!(x > 0)) return no('Enter an amount above zero.');
    if ((op.type === 'send-pixa' || op.type === 'send-pxs' || op.type === 'nft' || op.type === 'lease' || op.type === 'unlease') && (!b || a === b)) return no('Pick two different accounts.');
    if (op.type === 'send-pixa') { if (x > a.pixa + EPS) return no(a.name + ' has only ' + n0(a.pixa) + ' PIXA.'); a.pixa -= x; b.pixa += x; return yes(a.name + ' sends ' + n0(x) + ' PIXA to ' + b.name + '. Transfers need no PXP.'); }
    if (op.type === 'send-pxs' || op.type === 'nft') { if (x > a.pxs + EPS) return no(a.name + ' has only ' + n0(a.pxs) + ' PXS.'); a.pxs -= x; b.pxs += x; return yes(op.type === 'nft' ? a.name + ' buys an NFT from ' + b.name + ' for ' + n0(x) + ' PXS. No limit applies.' : a.name + ' sends ' + n0(x) + ' PXS to ' + b.name + '. Transfers need no PXP.'); }
    if (op.type === 'stake') { if (x > a.pixa + EPS) return no(a.name + ' has only ' + n0(a.pixa) + ' PIXA.'); a.pixa -= x; a.pxp += x; return yes(a.name + ' stakes ' + n0(x) + ' PIXA as PXP: more weekly power.'); }
    if (op.type === 'lease') {
      var can = Math.max(0, a.pxp - leased(w, op.from, 'from') - blocked(w, op.from) - a.used);
      if (x > can + EPS) return no(a.name + ' can lease out at most ' + n0(can) + ' PXP (own PXP, not already leased or used this week).');
      w.leases.push({ from: op.from, to: op.to, amt: x }); return yes(a.name + ' leases ' + n0(x) + ' PXP to ' + b.name + '. The weekly power moves with it.');
    }
    if (op.type === 'unlease') {
      var ls = w.leases.filter(function (l) { return l.from === op.from && l.to === op.to; }), tot = ls.reduce(function (s, l) { return s + l.amt; }, 0); if (!tot) return no(a.name + ' leases nothing to ' + b.name + '.');
      w.leases = w.leases.filter(function (l) { return ls.indexOf(l) < 0; }); w.blocked.push({ k: op.from, amt: tot, at: w.t + 7 }); return yes(a.name + ' calls back ' + n0(tot) + ' PXP from ' + b.name + '. It stays blocked for seven days.');
    }
    if (op.type === 'out') {
      if (x > a.pxs + EPS) return no(a.name + ' has only ' + n0(a.pxs) + ' PXS.');
      if (eff(w, op.from) <= 0) return no('Refused: ' + a.name + ' has no PXP, owned or leased. Lease some, or use the market.');
      var mo = maxOut(w, op.from); if (x > mo + EPS) return no('Refused: ' + a.name + ' can convert ' + n0(mo) + ' PXS right now. The rest has to wait for the weekly power to refill.');
      var ef = effFeed(w.c, w.R); a.pxs -= x; a.used += x * ef / (w.R.out / 100); w.pend.push({ kind: 'out', k: op.from, pxs: x, at: w.t + DELAY });
      return yes(a.name + ' converts ' + n0(x) + ' PXS. About ' + n0(x * ef) + ' PIXA arrive in 3.5 days.');
    }
    if (op.type === 'in') {
      if (ratio(w.c.pxs, w.c.feed, w.c.supply) >= w.R.stop) return no('Refused: creation is closed, the debt ratio is ' + ratio(w.c.pxs, w.c.feed, w.c.supply).toFixed(1) + '% (limit ' + w.R.stop + '%).');
      if (eff(w, op.from) <= 0) return no('Refused: ' + a.name + ' has no PXP, owned or leased.');
      var cost = w.c.worst * (1 + FEE), ceil = a.pxp / w.c.feed - a.pxs;
      if (x > ceil + EPS) return no('Refused: ' + a.name + ' may hold PXS worth at most the own PXP, that leaves ' + n0(Math.max(0, ceil)) + ' PXS.');
      if (x * cost * COLLATERAL > a.pixa + 1e-3) return no('Refused: this locks ' + n0(x * cost * COLLATERAL) + ' PIXA for 3.5 days, ' + a.name + ' has ' + n0(a.pixa) + '.');
      var mi = maxIn(w, op.from); if (x > mi + EPS) return no('Refused: ' + a.name + ' can create ' + n0(mi) + ' PXS right now.');
      a.pixa -= x * cost * COLLATERAL; a.pxs += x; a.used += x * cost / (w.R.inn / 100); w.c.pxs += x; w.pend.push({ kind: 'in', k: op.from, pxs: x, lock: x * cost * COLLATERAL, at: w.t + DELAY });
      return yes(a.name + ' creates ' + n0(x) + ' PXS at once. ' + n0(x * cost * COLLATERAL) + ' PIXA are locked; what is left over comes back in 3.5 days.');
    }
    if (op.type === 'sell' || op.type === 'buy') {
      var price = w.c.feed * (1 + w.market / 100);
      if (op.type === 'sell') { if (x > a.pxs + EPS) return no(a.name + ' has only ' + n0(a.pxs) + ' PXS.'); a.pxs -= x; a.pixa += x * price; return yes(a.name + ' sells ' + n0(x) + ' PXS on the market for ' + n0(x * price) + ' PIXA, at once and without PXP. Someone else now holds the PXS: no new PIXA.'); }
      if (x * price > a.pixa + EPS) return no(a.name + ' needs ' + n0(x * price) + ' PIXA and has ' + n0(a.pixa) + '.'); a.pixa -= x * price; a.pxs += x; return yes(a.name + ' buys ' + n0(x) + ' PXS on the market for ' + n0(x * price) + ' PIXA. No new PXS is created.');
    }
    return no('Unknown action.');
  }
  function step(w, days) {
    var end = w.t + days;
    while (w.t < end - 1e-9) {
      var d = Math.min(0.5, end - w.t); w.t += d;
      Object.keys(w.acc).forEach(function (k) { var a = w.acc[k]; a.used = Math.max(0, a.used - eff(w, k) * d / 7); });
      w.pend = w.pend.filter(function (p) {
        if (p.at > w.t + 1e-9) return true; var a = w.acc[p.k];
        if (p.kind === 'out') { var got = p.pxs * effFeed(w.c, w.R); a.pixa += got; w.c.supply += got; w.c.pxs -= p.pxs; w.log.push({ t: w.t, ok: true, m: a.name + ' receives ' + n0(got) + ' new PIXA for ' + n0(p.pxs) + ' PXS.' }); }
        else { var burn = Math.min(p.lock, p.pxs * w.c.feed * (1 + FEE)); a.pixa += p.lock - burn; w.c.supply -= burn; w.log.push({ t: w.t, ok: true, m: a.name + ' gets ' + n0(p.lock - burn) + ' PIXA of the lock back; ' + n0(burn) + ' PIXA are burnt.' }); }
        return false;
      });
      w.blocked = w.blocked.filter(function (b) { return b.at > w.t + 1e-9; });
    }
  }
  return { BIGMAC: BIGMAC, FEE: FEE, COLLATERAL: COLLATERAL, DELAY: DELAY, SNAP: SNAP, RULES: RULES, WITNESS: WITNESS, REPLAY: REPLAY, ratio: ratio, feedForRatio: feedForRatio, effFeed: effFeed, haircut: haircut, printRate: printRate,
    status: status, planOut: planOut, planIn: planIn, holders: holders, exodus: exodus, replay: replay, lag: lag, witnessFeeds: witnessFeeds, witnessMedian: witnessMedian, payout: payout, world: world, act: act, eff: eff, free: free, maxOut: maxOut, maxIn: maxIn, leased: leased, blocked: blocked };
});

/* mes.fm/hf32-simulator: the page around lib.js (MESHF32) */
(function () {
  'use strict';
  var H = window.MESHF32, root = document.getElementById('hf'); if (!H || !root) return;
  var $ = function (id) { return document.getElementById('hf-' + id); }, KEY = 'mes-hf32:v1';
  var DEF = { supply: H.SNAP.supply, pxs: H.SNAP.pxs, dpf: H.SNAP.dpf, feed: H.SNAP.feed, worst: H.SNAP.worst, pxp: H.SNAP.pxp, tab: 'me', dir: 'out',
    out: 5, inn: 10, start: 10, stop: 15, cut: 30, own: 400000, lin: 0, lout: 0, have: 120, amt: 120, stake: 0, mkt: -20, fee: 5,
    lease: 0, xst: 0, join: 100, drift: 0, impact: 0, xw: 104, old: 0, win: 10, wle: 0, shift: 0, lagto: 2029, ramp: 0, post: 20 };
  var CHK = { stake: 1, xst: 1, old: 1 }, st = Object.assign({}, DEF);
  function load(o) { Object.keys(DEF).forEach(function (k) { if (o && o[k] !== undefined) { if (typeof DEF[k] === 'number') { var v = Number(o[k]); if (isFinite(v) && v >= (k === 'drift' || k === 'mkt' || k === 'shift' ? -99 : 0)) st[k] = v; } else if (/^[a-z]{2,5}$/.test(o[k])) st[k] = o[k]; } }); }
  try { load(JSON.parse(localStorage.getItem(KEY))); } catch (e) {}
  if (location.hash.length > 3) { var ho = {}; location.hash.slice(1).split('&').forEach(function (p) { var q = p.split('='); ho[q[0]] = q[1]; }); st = Object.assign({}, DEF); load(ho); }
  function C() { return { supply: Math.max(1, st.supply), pxs: st.pxs, dpf: st.dpf, feed: Math.max(0.01, st.feed), worst: Math.max(st.worst, st.feed), pxp: st.pxp }; }
  function R() { return { out: st.out, inn: st.inn, start: Math.min(st.start, st.stop), stop: st.stop, cut: st.cut }; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function f0(x) { return !isFinite(x) ? '∞' : (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100).toLocaleString('en-US'); }
  function big(x) { var a = Math.abs(x); return a >= 1e9 ? (x / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (x / 1e6).toFixed(a >= 1e8 ? 1 : 2) + 'M' : a >= 1e4 ? Math.round(x / 1e3) + 'k' : f0(x); }
  function pc(x) { return x.toFixed(1) + '%'; }
  function usd(x) { return '$' + (x >= 1 ? x.toFixed(2) : x >= 0.01 ? x.toFixed(3) : x > 0 ? String(+x.toPrecision(3)) : '0'); }
  function wk(n) { return !isFinite(n) ? 'never' : n === 1 ? '1 week' : f0(n) + ' weeks' + (n >= 104 ? ' (' + (n / 52).toFixed(1) + ' years)' : ''); }

  /* ---- sliders: a range and a box that take the same number ---- */
  var SL = {};
  function slider(box, o) {
    var d = document.createElement('div'); d.className = 'hf-sl'; d.dataset.k = o.k;
    d.innerHTML = '<div class="hf-sl__t"><label for="hf-r-' + o.k + '">' + o.label + '</label><input type="text" inputmode="decimal" data-no-step aria-label="' + esc(o.label.replace(/<[^>]+>/g, '')) + ', exact number"></div><input type="range" id="hf-r-' + o.k + '" min="0" max="1000" step="1"><div class="hf-sl__u"></div>';
    var t = d.querySelector('input[type=text]'), r = d.querySelector('input[type=range]'), u = d.querySelector('.hf-sl__u'); box.appendChild(d);
    var toPos = function (v) { v = Math.min(o.max, Math.max(o.min, v)); if (!o.log) return 1000 * (v - o.min) / (o.max - o.min); var lo = Math.max(o.min, o.log); return v <= lo && o.min < lo ? 0 : 1000 * Math.log(v / lo) / Math.log(o.max / lo); };
    var toVal = function (p) { var v; if (!o.log) v = o.min + (o.max - o.min) * p / 1000; else { var lo = Math.max(o.min, o.log); v = p <= 0 ? o.min : lo * Math.pow(o.max / lo, p / 1000); var m = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))) - 2); return Math.round(v / m) * m; } return Math.round(v / o.step) * o.step; };
    r.addEventListener('input', function () { st[o.k] = +toVal(+r.value).toFixed(4); if (o.on) o.on(); draw(); });
    t.addEventListener('input', function () { var s = t.value.replace(/[,\s%$]/g, ''), m = /^(-?[\d.]+)([kKmM]?)$/.exec(s); if (!m || !isFinite(+m[1])) return; var v = +m[1] * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1); st[o.k] = Math.max(o.min, o.hard ? Math.min(o.max, v) : v); if (o.on) o.on(); draw(); });
    t.addEventListener('blur', function () { paint(true); });
    function paint(force) { if (force || document.activeElement !== t) t.value = st[o.k].toLocaleString('en-US', { maximumFractionDigits: 2 }); if (document.activeElement !== r || force) r.value = toPos(st[o.k]); u.innerHTML = o.sub ? o.sub() : ''; r.setAttribute('aria-valuetext', t.value); }
    SL[o.k] = paint;
  }
  function check(box, k, label) { var l = document.createElement('label'); l.className = 'hf-chk'; l.innerHTML = '<input type="checkbox"><span>' + label + '</span>'; var i = l.firstChild; i.addEventListener('change', function () { st[k] = i.checked ? 1 : 0; draw(); }); box.appendChild(l); SL[k] = function () { i.checked = !!st[k]; }; }

  /* ---- charts (SVG, drawn at the box's real width) ---- */
  var W = function (el) { return Math.max(260, el.clientWidth || 600); };
  function ticks(lo, hi, n) { var s = (hi - lo) / (n || 4); if (!(s > 0)) return [lo]; var m = Math.pow(10, Math.floor(Math.log10(s))), q = s / m, k = (q > 5 ? 10 : q > 2 ? 5 : q > 1 ? 2 : 1) * m, o = []; for (var v = Math.ceil(lo / k) * k; v <= hi + k * 1e-6; v += k) o.push(v); return o; }
  function tip(el, svg, find) {
    var t = el.querySelector('.hf-tip'); if (!t) { t = document.createElement('div'); t.className = 'hf-tip'; t.hidden = true; el.appendChild(t); }
    var hide = function () { t.hidden = true; var x = svg.querySelector('.x'); if (x) x.setAttribute('visibility', 'hidden'); };
    var show = function (e) { var b = svg.getBoundingClientRect(), r = find(e.clientX - b.left, e.clientY - b.top); if (!r) return hide(); t.innerHTML = r.html; t.hidden = false; var x = svg.querySelector('.x'); if (x) { x.setAttribute('x1', r.x); x.setAttribute('x2', r.x); x.setAttribute('visibility', 'visible'); } var w = t.offsetWidth; t.style.left = Math.max(0, Math.min(el.clientWidth - w, r.x + 12 + w > el.clientWidth ? r.x - w - 12 : r.x + 12)) + 'px'; t.style.top = '8px'; };
    svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', hide);
  }
  /* o: {xs, series:[{name, ys, c, step, dots}], yf, xf, refs:[{y,t}], log, h, ymin, ymax, bars, xt:[ticks], alt} */
  function chart(el, o) {
    if (!el.clientWidth) return;
    var w = W(el), h = o.h || 230, L = 58, Rr = 14, T = 16, B = 26, n = o.xs.length, all = [];
    o.series.forEach(function (s) { s.ys.forEach(function (y) { if (y !== null && isFinite(y)) all.push(y); }); }); (o.refs || []).forEach(function (r) { all.push(r.y); });
    var lo = o.ymin !== undefined ? o.ymin : Math.min.apply(null, all), hi = o.ymax !== undefined ? o.ymax : Math.max.apply(null, all); if (hi <= lo) hi = lo + (Math.abs(lo) || 1); if (!o.log && o.ymax === undefined) hi += (hi - lo) * 0.08;
    var x0 = o.xs[0], x1 = o.xs[n - 1], bw = (w - L - Rr) / n, X = o.bars ? function (v, i) { return L + bw * (i + 0.5); } : function (v) { return L + (w - L - Rr) * (v - x0) / ((x1 - x0) || 1); };
    var Y = o.log ? function (v) { return T + (h - T - B) * (1 - Math.log(v / lo) / Math.log(hi / lo)); } : function (v) { return T + (h - T - B) * (1 - (v - lo) / (hi - lo)); };
    var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" height="' + h + '" role="img" aria-label="' + esc(o.alt) + '">';
    if (o.shade) s += '<rect x="' + X(o.shade[0]) + '" y="' + T + '" width="' + (X(o.shade[1]) - X(o.shade[0])) + '" height="' + (h - T - B) + '" fill="var(--track)"/>';
    (o.yt || ticks(lo, hi, 4)).forEach(function (v) { s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--grid)"/><text x="' + (L - 7) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + o.yf(v) + '</text>'; });
    var lastx = -99; (o.xt || ticks(x0, x1, w < 500 ? 4 : 8)).forEach(function (v) { var i = o.bars ? o.xs.indexOf(v) : 0; if (i < 0) return; var x = X(v, i); if (x - lastx < 46) return; lastx = x; s += '<text x="' + x + '" y="' + (h - 7) + '" text-anchor="' + (x > w - 40 && !o.bars ? 'end' : 'middle') + '">' + (o.xf ? o.xf(v) : v) + '</text>'; });
    o.series.forEach(function (q) {
      if (o.bars) { var g = Math.max(1, Math.min(34, bw - 2)); q.ys.forEach(function (y, i) { if (!(y > 0)) return; var t = Y(y), b = Y(lo), r = Math.min(4, g / 2, b - t); s += '<path fill="' + q.c + '" d="M' + (X(0, i) - g / 2) + ' ' + b + 'V' + (t + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (g - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + b + 'z"/>'; if (o.lab) s += '<text class="k" text-anchor="middle" x="' + X(0, i) + '" y="' + (t - 5) + '">' + o.yf(y) + '</text>'; }); return; }
      if (q.dots) { q.ys.forEach(function (y, i) { if (y !== null) s += (q.sq ? '<rect x="' + (X(o.xs[i]) - 5) + '" y="' + (Y(y) - 5) + '" width="10" height="10" rx="2"' : '<circle cx="' + X(o.xs[i]) + '" cy="' + Y(y) + '" r="5"') + ' fill="' + q.c + '" stroke="var(--card)" stroke-width="2"/>'; }); return; }
      var d = '', py; q.ys.forEach(function (y, i) { if (y === null) return; var a = X(o.xs[i]).toFixed(1), b = Y(y).toFixed(1); d += d ? (q.step ? 'L' + a + ' ' + py : '') + 'L' + a + ' ' + b : 'M' + a + ' ' + b; py = b; }); s += '<path d="' + d + '" fill="none" stroke="' + q.c + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    (o.refs || []).forEach(function (r) { s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + Y(r.y) + '" y2="' + Y(r.y) + '" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="' + (w - Rr) + '" y="' + (Y(r.y) - 5) + '" text-anchor="end">' + r.t + '</text>'; });
    s += '<line x1="' + L + '" x2="' + (w - Rr) + '" y1="' + (h - B) + '" y2="' + (h - B) + '" stroke="var(--axis)"/><line class="x" y1="' + T + '" y2="' + (h - B) + '" stroke="var(--axis)" visibility="hidden"/></svg>';
    el.innerHTML = (o.series.length > 1 ? '<div class="hf-key">' + o.series.map(function (q) { return '<span><i style="background:' + q.c + '"></i>' + q.name + '</span>'; }).join('') + '</div>' : '') + s;
    tip(el, el.querySelector('svg'), function (mx) {
      if (mx < L - 6 || mx > w) return null; var best = 0, bd = 1e9; o.xs.forEach(function (v, i) { var dd = Math.abs(X(v, i) - mx); if (dd < bd) { bd = dd; best = i; } });
      return { x: X(o.xs[best], best), html: '<b>' + (o.tt || o.xf || String)(o.xs[best]) + '</b><br>' + o.series.filter(function (q) { return q.ys[best] !== null; }).map(function (q) { return (o.series.length > 1 ? q.name + ': ' : '') + (o.tf || o.yf)(q.ys[best]); }).join('<br>') };
    });
  }
  function bars(rows, max) { return rows.map(function (r) { return '<div class="hf-bar"><span>' + r.n + '</span><div class="hf-bar__t"><div class="hf-bar__f" style="width:' + Math.max(0, Math.min(100, 100 * r.v / (max || 1))) + '%;background:' + (r.c || 'var(--c1)') + '"></div></div><span class="hf-bar__v">' + r.t + '</span></div>'; }).join(''); }
  function donut(el, parts, mid, sub) {
    var tot = parts.reduce(function (s, p) { return s + p.v; }, 0) || 1, a = 0, r = 40, c = 2 * Math.PI * r, s = '<svg viewBox="0 0 110 110" role="img" aria-label="' + esc(parts.map(function (p) { return p.n + ' ' + pc(100 * p.v / tot); }).join(', ')) + '">';
    var some = parts.filter(function (p) { return p.v > 0; }).length;
    parts.forEach(function (p) { var f = p.v / tot, gap = some > 1 ? 1.5 : 0; if (f > 0) s += '<circle cx="55" cy="55" r="40" fill="none" stroke="' + p.c + '" stroke-width="16" stroke-dasharray="' + Math.max(0.5, f * c - gap) + ' ' + c + '" stroke-dashoffset="' + -a * c + '" transform="rotate(-90 55 55)"><title>' + p.n + ' ' + p.t + '</title></circle>'; a += f; });
    s += '<text class="k" x="55" y="57" text-anchor="middle" style="font-size:15px">' + mid + '</text><text x="55" y="69" text-anchor="middle" style="font-size:8px">' + sub + '</text></svg>';
    el.innerHTML = s + '<div class="hf-leg">' + parts.map(function (p) { return '<span><i style="background:' + p.c + '"></i>' + p.n + '<br><b>' + p.t + '</b> (' + pc(100 * p.v / tot) + ')</span>'; }).join('') + '</div>';
  }

  /* ---- the chain ---- */
  var ratioLine = function () { return 'Debt ratio now <b>' + pc(H.status(C(), R()).ratio) + '</b>'; };
  slider($('chain'), { k: 'feed', label: 'Official price: PIXA per PXS', min: 1, max: 20000, log: 10, sub: function () { return '1 PIXA = <b>' + usd(H.BIGMAC / Math.max(0.01, st.feed)) + '</b> at a $6.22 Big Mac. Further right = cheaper PIXA. ' + ratioLine(); }, on: function () { st.worst = st.feed; } });
  slider($('chain2'), { k: 'pxs', label: 'PXS held outside the DPF', min: 0, max: 300000, log: 1000, sub: function () { return 'Worth ' + big(st.pxs * st.feed) + ' PIXA'; } });
  slider($('chain2'), { k: 'supply', label: 'All PIXA (supply)', min: 1e6, max: 1e9, log: 1e7, sub: function () { return big(st.supply) + ' PIXA'; } });
  slider($('chain2'), { k: 'pxp', label: 'PXP of all accounts, without the two treasuries', min: 1e6, max: 2e8, log: 1e6, sub: function () { var m = st.pxp * st.out / 100; return 'At most <b>' + big(m) + '</b> new PIXA a week, ' + pc(100 * m / st.supply) + ' of supply'; } });
  slider($('chain2'), { k: 'dpf', label: 'PXS in the DPF (does not count)', min: 0, max: 1e6, log: 1000, sub: function () { return 'With the DPF the ratio would read ' + pc(H.status(C(), R()).withDpf); } });
  slider($('chain2'), { k: 'worst', label: 'Cheapest PIXA in the last 3.5 days (PIXA per PXS)', min: 1, max: 20000, log: 10, sub: function () { return 'Only used for creating PXS: the chain takes the lowest price of the window'; } });
  [['out', 'Weekly power out of PXS (% of PXP)', 50], ['inn', 'Weekly power into PXS (% of PXP)', 100]].forEach(function (a) { slider($('rulesl'), { k: a[0], label: a[1], min: 0, max: a[2], step: 0.5, hard: 1 }); });
  [['start', 'PXS payouts start to shrink at (ratio %)'], ['stop', 'Creation and PXS payouts stop at (ratio %)'], ['cut', 'Haircut starts at (ratio %)']].forEach(function (a) { slider($('rulesl'), { k: a[0], label: a[1], min: 1, max: 90, step: 1, hard: 1 }); });

  var PRE = [
    { n: '📄 The review (28 Dec)', s: { feed: 1278, worst: 2029 }, t: 'The figures of the review PDF.' },
    { n: '🔴 Live chain now', live: 1 },
    { n: 'Last hourly feed', s: { feed: 2029, worst: 2029 }, t: 'If the last hourly feed of 28 December holds: over the haircut line.' },
    { n: 'PIXA at $0.12', s: { feed: 51.83, worst: 51.83 }, t: 'The official price of late November.' },
    { n: 'Healthy (8%)', s: { feed: 333, worst: 333 }, t: 'A dearer PIXA: creation open and payouts in full.' },
    { n: 'Between 10% and 15%', s: { feed: 547, worst: 547 }, t: 'Payouts shrink, creation is still open.' },
    { n: 'PIXA halves again', s: { feed: 2556, worst: 2556 }, t: 'Half the price of the review: haircut.' },
    { n: 'PIXA × 10', s: { feed: 127.8, worst: 127.8 }, t: 'Ten times the price of the review.' }];
  function chips(box, list, fn) { list.forEach(function (p) { var b = document.createElement('button'); b.type = 'button'; b.className = 'tu-chip'; b.textContent = p.n; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', function () { fn(p, b); }); box.appendChild(b); p.b = b; }); }
  function chainBase() { ['supply', 'pxs', 'dpf', 'pxp'].forEach(function (k) { st[k] = DEF[k]; }); }
  chips($('presets'), PRE, function (p) { if (p.live) return live(); chainBase(); Object.assign(st, p.s); $('pnote').textContent = p.t; newWorld(); draw(); });
  function rpc(m, a) { return fetch('https://api.pixagram.com', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: a }) }).then(function (r) { return r.json(); }).then(function (j) { if (!j.result) throw new Error('empty'); return j.result; }); }
  function live() {
    $('pnote').textContent = 'Asking the Pixa node…';
    Promise.all([rpc('condenser_api.get_dynamic_global_properties', []), rpc('database_api.get_feed_history', {}), rpc('condenser_api.get_accounts', [['pixa.omnibus']])]).then(function (a) {
      var g = a[0], fh = a[1], dpf = parseFloat(a[2][0].pxs_balance), pr = function (p) { return p.quote.amount / p.base.amount; }, v = { supply: parseFloat(g.current_supply), dpf: Math.round(dpf), pxs: Math.round(parseFloat(g.current_pxs_supply) - dpf), feed: +pr(fh.market_median_history).toFixed(2), worst: +pr(fh.current_min_history).toFixed(2) };
      if (!Object.keys(v).every(function (k) { return isFinite(v[k]) && v[k] >= 0; }) || !v.supply || !v.feed) throw new Error('bad');
      Object.assign(st, v); st.worst = Math.max(st.worst, st.feed); $('pnote').textContent = 'Live from the Pixa node, ' + g.time.replace('T', ' ') + ' UTC. The PXP total stays at the slider\'s number.'; newWorld(); draw();
    }).catch(function () { $('pnote').textContent = 'The Pixa node did not answer. The numbers are unchanged; try again in a minute.'; });
  }
  $('reset').addEventListener('click', function () { var t = st.tab; st = Object.assign({}, DEF); st.tab = t; off = {}; $('pnote').textContent = 'Everything is back at the review of 28 December.'; newWorld(); draw(); });
  $('rreset').addEventListener('click', function () { ['out', 'inn', 'start', 'stop', 'cut'].forEach(function (k) { st[k] = DEF[k]; }); draw(); });
  $('link').addEventListener('click', function () {
    var h = Object.keys(DEF).filter(function (k) { return st[k] !== DEF[k]; }).map(function (k) { return k + '=' + st[k]; }).join('&'), u = location.href.split('#')[0] + (h ? '#' + h : ''), b = $('link'), say = function (m) { b.textContent = m; setTimeout(function () { b.textContent = '🔗 Copy a link to this setup'; }, 2500); };
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { say('✓ Copied (the login is still needed)'); }, function () { prompt('Copy this link', u); }); else prompt('Copy this link', u);
  });

  function drawTop() {
    var c = C(), r = R(), s = H.status(c, r), el = $('gauge'), w = Math.max(260, el.clientWidth || 500), max = Math.max(60, Math.ceil(Math.max(s.ratio, r.cut) / 10) * 10 + (s.ratio > 55 ? 5 : 0)); max = Math.min(100, max);
    var X = function (v) { return 4 + (w - 8) * Math.min(max, v) / max; }, z = [[0, r.start, 0], [r.start, r.stop, 1], [r.stop, Math.max(r.stop, r.cut), 2], [Math.max(r.stop, r.cut), max, 3]];
    var g = '<div class="hf-big">' + pc(s.ratio) + '</div><svg viewBox="0 0 ' + w + ' 74" height="74" role="img" aria-label="Debt ratio ' + pc(s.ratio) + '">';
    z.forEach(function (q) { if (q[1] > q[0]) g += '<rect x="' + (X(q[0]) + 1) + '" y="22" width="' + Math.max(0, X(q[1]) - X(q[0]) - 2) + '" height="22" rx="3" fill="var(--z' + q[2] + ')"/>'; });
    var lx = -99; [r.start, r.stop, r.cut].forEach(function (v) { if (X(v) - lx < 25) return; lx = X(v); g += '<text x="' + X(v) + '" y="60" text-anchor="middle">' + v + '%</text>'; });
    var m = X(s.ratio); g += '<path d="M' + m + ' 46l-8 -28h16z" fill="var(--ink)" stroke="var(--card)" stroke-width="1.5"/><text class="k" x="' + Math.min(w - 24, Math.max(24, m)) + '" y="12" text-anchor="middle">' + pc(s.ratio) + '</text></svg>';
    el.innerHTML = g;
    var li = function (k, i, t, b) { return '<div class="hf-light hf-light--' + k + '"><b>' + i + ' ' + t + '</b>' + b + '</div>'; };
    $('lights').innerHTML = (s.open ? li('g', '✓', 'Creating PXS: open', 'Room for ' + f0(Math.max(0, r.stop / (100 - r.stop) * c.supply / c.feed - c.pxs)) + ' more PXS') : li('b', '✕', 'Creating PXS: closed', 'Opens again under ' + r.stop + '%')) +
      (s.print >= 100 ? li('g', '✓', 'PXS payouts: in full', 'Authors and the DPF') : s.print > 0 ? li('w', '▾', 'PXS payouts: ' + pc(s.print), 'Authors get the rest in PIXA') : li('b', '✕', 'PXS payouts: none', 'Authors get PIXA instead')) +
      (s.haircut > 0.05 ? li('b', '✂', 'Haircut: ' + pc(s.haircut), '1 PXS converts for ' + f0(s.eff) + ' instead of ' + f0(c.feed) + ' PIXA') : li('g', '✓', 'No haircut', '1 PXS converts for ' + f0(c.feed) + ' PIXA'));
    donut($('donut'), [{ n: 'PIXA', v: c.supply, t: big(c.supply), c: 'var(--c1)' }, { n: 'PXS, as PIXA', v: s.value, t: big(s.value), c: 'var(--c2)' }], pc(s.ratio), 'is PXS');
  }

  /* ---- one account ---- */
  var WHO = [
    { n: '🎨 Artist cashing out', d: 'out', s: { own: 400000, lin: 0, lout: 0, have: 120, amt: 120 } }, { n: '🖼️ Collector buying in', d: 'in', s: { own: 2000000, lin: 0, lout: 0, have: 20, amt: 500 }, c: { feed: 333, worst: 333 } },
    { n: '🌱 Newcomer, no PXP', d: 'out', s: { own: 0, lin: 0, lout: 0, have: 60, amt: 60 } }, { n: '🤝 Newcomer who leases', d: 'out', s: { own: 0, lin: 1600000, lout: 0, have: 60, amt: 60 } },
    { n: '🐋 Large holder', d: 'out', s: { own: 930000, lin: 0, lout: 0, have: 14860, amt: 14860 } }, { n: '🏦 Staker with little PXS', d: 'out', s: { own: 5000000, lin: 0, lout: 0, have: 150, amt: 150 } }, { n: '💸 Leases everything out', d: 'out', s: { own: 1000000, lin: 0, lout: 1000000, have: 100, amt: 100 } }];
  chips($('who'), WHO, function (p) { Object.assign(st, p.s, { dir: p.d }); if (p.c) { chainBase(); Object.assign(st, p.c); $('pnote').textContent = 'Chain set to a healthy 8% ratio, because creation is closed today.'; } draw(); });
  $('dir').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { st.dir = b.dataset.d; draw(); }); });
  slider($('mesl'), { k: 'amt', label: 'PXS to convert or create', min: 0, max: 20000, log: 1, sub: function () { return 'Worth ' + big(st.amt * st.feed) + ' PIXA, ' + usd(st.amt * H.BIGMAC); } });
  slider($('mesl'), { k: 'own', label: 'Own PXP', min: 0, max: 2e7, log: 1000 });
  slider($('mesl'), { k: 'lin', label: 'PXP leased in', min: 0, max: 2e7, log: 1000 });
  slider($('mesl'), { k: 'lout', label: 'PXP leased out', min: 0, max: 2e7, log: 1000, sub: function () { return 'PXP that counts: <b>' + big(Math.max(0, st.own - st.lout + st.lin)) + '</b>'; } });
  slider($('mesl'), { k: 'have', label: 'PXS already held (for the ceiling on creation)', min: 0, max: 20000, log: 1 });
  check($('mesl'), 'stake', 'Stake the PIXA received, for more power the next week');
  slider($('cmpsl'), { k: 'mkt', label: 'Market price against the official price (%)', min: -90, max: 50, step: 1, sub: function () { return '1 PXS sells for ' + f0(st.feed * (1 + st.mkt / 100)) + ' PIXA'; } });
  slider($('cmpsl'), { k: 'fee', label: 'Price of leasing, as % of the amount converted', min: 0, max: 50, step: 0.5, sub: function () { return 'The market sets it. It works like an exit fee, paid to PXP holders.'; } });
  function acct() { return { own: st.own, inn: st.lin, outl: Math.min(st.lout, st.own), pxs: st.amt, stake: !!st.stake }; }
  function row(a, b) { return '<li><span>' + a + '</span><b>' + b + '</b></li>'; }
  function drawMe() {
    var c = C(), r = R(), a = acct(), res;
    SLrow('stake', st.dir === 'out'); SLrow('have', st.dir === 'in');
    $('dir').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.d === st.dir); });
    if (st.dir === 'out') {
      var p = H.planOut(a, c, r), per = p.power / p.eff;
      res = st.amt <= 0 ? '<p class="hf-hero">Nothing to convert</p>' : p.n === Infinity && !p.power ? '<p class="hf-hero">Not possible: no PXP</p><div class="hf-why">Lease PXP from another account, stake some PIXA, or sell the PXS on the market.</div>' : '<p class="hf-hero">Done in ' + wk(p.n) + '</p>';
      res += '<ul class="hf-list">' + row('Weekly power', big(p.power) + ' PIXA') + row('That is', f0(per) + ' PXS a week') + row('First payment', f0(Math.min(per, st.amt) * p.eff) + ' PIXA, 3.5 days after converting') + row('In total', f0(p.power ? p.got : 0) + ' PIXA') + row('PXP to finish in one week', big(st.amt * p.eff / (r.out / 100 || 1e-9))) + (p.eff < c.feed - 0.01 ? row('Lost to the haircut', f0(st.amt * (c.feed - p.eff)) + ' PIXA') : '') + '</ul>';
      $('meres').innerHTML = res; $('meth').textContent = 'PXS left after each week';
      var ws = [{ left: st.amt }].concat(p.weeks), k = Math.max(1, Math.ceil(ws.length / 400)), q = ws.map(function (x, i) { return [i, x.left]; }).filter(function (x, i) { return i % k === 0 || i === ws.length - 1; }); if (q.length < 2) q = [[0, st.amt], [10, st.amt]];
      chart($('mech'), { xs: q.map(function (x) { return x[0]; }), series: [{ name: 'PXS left', ys: q.map(function (x) { return x[1]; }), c: 'var(--c1)', step: 1 }], ymin: 0, yf: big, tf: function (v) { return f0(v) + ' PXS'; }, tt: function (v) { return 'After week ' + v; }, xf: function (v) { return v ? 'wk ' + v : 'now'; }, alt: 'PXS left week by week' });
    } else {
      a.pxs = st.have; var g = H.planIn(a, c, r, st.amt), WHY = { closed: 'Creation is closed: the debt ratio is ' + pc(H.status(c, r).ratio) + ', the limit is ' + r.stop + '%. Until it falls, PXS can only be bought on the market.', room: 'Only ' + f0(g.room) + ' PXS fit before the whole chain reaches ' + r.stop + '%.', ceiling: 'Ceiling: this account may hold PXS worth at most its own PXP, so ' + f0(g.ceiling) + ' more. Leased PXP does not raise it.', weekly: 'More than one week of power: it takes several weeks.' };
      res = '<p class="hf-hero">' + (g.total <= 0 ? 'Not possible now' : g.n === Infinity ? 'Not possible: no weekly power' : f0(g.now) + ' PXS at once' + (g.n > 1 ? ', ' + f0(g.total) + ' in ' + wk(g.n) : '')) + '</p>' + g.why.map(function (y) { return '<div class="hf-why">' + WHY[y] + '</div>'; }).join('') +
        '<ul class="hf-list">' + row('Weekly power', f0(g.weekly) + ' PXS a week') + row('Locked for 3.5 days (200%)', f0(g.lock) + ' PIXA') + row('Cost in the end, with the 5% fee', f0(g.finalCost) + ' PIXA') + row('Debt ratio after this step', pc(g.after)) + row('Time to convert it back out', wk(H.planOut({ own: st.own, inn: st.lin, outl: Math.min(st.lout, st.own), pxs: Math.max(0, g.total), stake: false }, c, r).n)) + '</ul>';
      $('meres').innerHTML = res; $('meth').textContent = 'PXS created after each week';
      var n = Math.min(400, isFinite(g.n) ? Math.max(1, g.n) : 10), xs = [], ys = []; for (var i = 0; i <= n; i++) { xs.push(i); ys.push(Math.min(g.total, g.weekly * i)); }
      chart($('mech'), { xs: xs, series: [{ name: 'PXS created', ys: ys, c: 'var(--c1)', step: 1 }], ymin: 0, yf: big, tf: function (v) { return f0(v) + ' PXS'; }, tt: function (v) { return 'After week ' + v; }, xf: function (v) { return v ? 'wk ' + v : 'now'; }, alt: 'PXS created week by week' });
    }
    var b = acct(); b.stake = false; var p1 = H.planOut(b, c, r); b.stake = true; var p2 = H.planOut(b, c, r), ef = H.effFeed(c, r), need = Math.max(0, st.amt * ef / (r.out / 100 || 1e-9) - Math.max(0, st.own - Math.min(st.lout, st.own) + st.lin)), full = st.amt * ef;
    var rows = [['Old rule (today)', full, '3.5 days'], ['HF32, own power', p1.n === Infinity ? 0 : full, p1.n === Infinity ? 'never' : wk(p1.n)], ['HF32, staking payouts', p2.n === Infinity ? 0 : full, p2.n === Infinity ? 'never' : wk(p2.n) + ', paid as PXP'], ['HF32, leasing ' + big(need) + ' PXP', full * (need > 0 ? 1 - st.fee / 100 : 1), '1 week'], ['Market', st.amt * c.feed * (1 + st.mkt / 100), 'at once']];
    var mx = Math.max.apply(null, rows.map(function (x) { return x[1]; })); $('cmpb').innerHTML = bars(rows.map(function (x, i) { return { n: x[0] + '<br><span class="hf-sub">' + x[2] + '</span>', v: x[1], t: big(x[1]) + ' PIXA', c: i === 0 ? 'var(--axis)' : i === 4 ? 'var(--c2)' : 'var(--c1)' }; }), mx);
  }
  function SLrow(k, on) { var e = root.querySelector('.hf-sl[data-k="' + k + '"]'); if (!e && k === 'stake') e = $('mesl').querySelector('.hf-chk'); if (e) e.style.display = on ? '' : 'none'; }

  /* ---- sandbox ---- */
  var OPS = [['send-pixa', 'Send PIXA', 2, 'PIXA'], ['send-pxs', 'Send PXS', 2, 'PXS'], ['nft', 'Buy an NFT with PXS', 2, 'PXS'], ['out', 'Convert PXS → PIXA', 1, 'PXS'], ['in', 'Create PXS from PIXA', 1, 'PXS'], ['stake', 'Stake PIXA as PXP', 1, 'PIXA'], ['lease', 'Lease PXP to someone', 2, 'PXP'], ['unlease', 'Call leased PXP back', 2, ''], ['sell', 'Sell PXS on the market', 1, 'PXS'], ['buy', 'Buy PXS on the market', 1, 'PXS'], ['wait', 'Let days pass', 0, 'days']];
  var world, sc = null, si = 0, last = {};
  var SC = [
    { n: '🎨 Sell art, cash out', s: [['Ben buys a pixel art NFT from Ana for 20 PXS. Payments in PXS have no limit and need no PXP.', { type: 'nft', from: 'ben', to: 'ana', amt: 20 }], ['Ana converts part of her PXS. Her 400,000 PXP set how much she can do this week.', { type: 'out', from: 'ana', amt: 'max' }], ['She tries 50 more at once. The weekly power is used up, so the chain refuses.', { type: 'out', from: 'ana', amt: 50 }], ['Half a week later the PIXA arrives, and half of the power is back.', { type: 'wait', amt: 3.5 }]] },
    { n: '🌱 No PXP at all', s: [['Dan was paid 60 PXS but has no PXP. Converting is refused.', { type: 'out', from: 'dan', amt: 60 }], ['The market has no such rule. Dan sells 30 PXS there, at the market price.', { type: 'sell', from: 'dan', amt: 30 }], ['For the rest, Cleo leases him 1,000,000 PXP.', { type: 'lease', from: 'cleo', to: 'dan', amt: 1e6 }], ['Now Dan can convert with leased power.', { type: 'out', from: 'dan', amt: 'max' }], ['The payment comes after 3.5 days.', { type: 'wait', amt: 3.5 }], ['Cleo calls her PXP back. It is blocked for seven days, so nobody can use it twice in a week.', { type: 'unlease', from: 'cleo', to: 'dan', amt: 1 }]] },
    { n: '🖼️ Create PXS for an NFT', c: { feed: 333, worst: 333 }, s: [['On a healthy chain (8% ratio) Ben creates 200 PXS. Twice the cost is locked, and the PXS is there at once.', { type: 'in', from: 'ben', amt: 200 }], ['He spends 150 on a drop by Ana.', { type: 'nft', from: 'ben', to: 'ana', amt: 150 }], ['After 3.5 days the part of the lock that was not needed comes back.', { type: 'wait', amt: 3.5 }], ['He converts the PXS he has left back to PIXA. In and out share one weekly power, so this uses what remains of it.', { type: 'out', from: 'ben', amt: 'max' }]] },
    { n: '🚫 Creation closed', s: [['Today the debt ratio is over 15%, so Ben cannot create PXS.', { type: 'in', from: 'ben', amt: 50 }], ['He buys 50 PXS on the market instead. No new PXS comes into being.', { type: 'buy', from: 'ben', amt: 50 }], ['And he buys his NFT.', { type: 'nft', from: 'ben', to: 'ana', amt: 50 }]] },
    { n: '🐋 A whale runs for the exit', s: [['Eve tries to convert all of her 9,000 PXS at once, as she could today.', { type: 'out', from: 'eve', amt: 9000 }], ['She takes what the weekly power allows.', { type: 'out', from: 'eve', amt: 'max' }], ['Cleo leases her 4,000,000 PXP: the exit gets faster, and Cleo earns the fee.', { type: 'lease', from: 'cleo', to: 'eve', amt: 4e6 }], ['Eve converts again with the leased power.', { type: 'out', from: 'eve', amt: 'max' }], ['A week passes.', { type: 'wait', amt: 7 }], ['She stakes 100,000 PIXA for more power next week.', { type: 'stake', from: 'eve', amt: 1e5 }], ['And converts again.', { type: 'out', from: 'eve', amt: 'max' }]] },
    { n: '✂️ Split over two accounts', s: [['Eve sends half of her PXS to Dan, hoping for two weekly powers.', { type: 'send-pxs', from: 'eve', to: 'dan', amt: 4500 }], ['Dan has no PXP, so this gains nothing.', { type: 'out', from: 'dan', amt: 10 }], ['She leases him half of her PXP. Now each has half the power.', { type: 'lease', from: 'eve', to: 'dan', amt: 5e5 }], ['Eve converts with her half…', { type: 'out', from: 'eve', amt: 'max' }], ['…and Dan with his. Together it is exactly what Eve could do alone.', { type: 'out', from: 'dan', amt: 'max' }]] },
    { n: '👋 Just send a friend some', s: [['Ben sends Dan 1,000 PIXA. A normal transfer, nothing changes in HF32.', { type: 'send-pixa', from: 'ben', to: 'dan', amt: 1000 }], ['Ana sends him 5 PXS. Also free of any limit.', { type: 'send-pxs', from: 'ana', to: 'dan', amt: 5 }]] },
    { n: '📉 Over the haircut line', c: { feed: 2556, worst: 2556 }, s: [['PIXA has halved. The ratio is over 30%, so each PXS converts for less than the feed says.', { type: 'out', from: 'cleo', amt: 0 }], ['Cleo gets 50 PXS from Eve.', { type: 'send-pxs', from: 'eve', to: 'cleo', amt: 50 }], ['She converts them. Compare the PIXA with 50 × the official price.', { type: 'out', from: 'cleo', amt: 50 }], ['The payment comes.', { type: 'wait', amt: 3.5 }]].slice(1) }];
  function newWorld(c) { world = H.world(Object.assign(C(), c || {}), R()); if (!c) { sc = null; si = 0; } }
  chips($('sc'), SC, function (p) { newWorld(p.c || {}); sc = p; si = 0; say(null); last = {}; drawPlay(); });
  var form = $('form'), names = ['ana', 'ben', 'cleo', 'dan', 'eve'], opts = function (d) { return names.map(function (k) { return '<option value="' + k + '"' + (k === d ? ' selected' : '') + '>' + k[0].toUpperCase() + k.slice(1) + '</option>'; }).join(''); };
  form.innerHTML = '<label class="w">Action<select name="type" data-no-search>' + OPS.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></label><label>Account<select name="from">' + opts('ana') + '</select></label><label>To<select name="to">' + opts('ben') + '</select></label><label><span class="u">Amount</span><input name="amt" inputmode="decimal" value="10"></label><button type="button" class="tu-btn tu-btn--ghost" id="hf-max">Max</button><button type="submit" class="tu-btn tu-btn--primary">Do it</button><button type="button" class="tu-btn" id="hf-day">⏩ 1 day</button><button type="button" class="tu-btn" id="hf-wk">⏩ 1 week</button><button type="button" class="tu-btn tu-btn--ghost" id="hf-new">Start over</button>';
  function say(r) { var m = $('msg'); m.textContent = r ? r.msg : ''; m.className = 'hf-msg' + (r ? r.ok ? ' is-ok' : ' is-bad' : ''); }
  function formShape() { var o = OPS.filter(function (x) { return x[0] === form.type.value; })[0], n = o[2]; form.from.parentNode.hidden = n < 1; form.to.parentNode.hidden = n < 2; form.amt.parentNode.hidden = o[0] === 'unlease'; form.querySelector('.u').textContent = o[3] === 'days' ? 'Days' : 'Amount, ' + o[3]; $('max').hidden = n < 1 || o[0] === 'unlease'; }
  function maxOf(t, k) { var a = world.acc[k], v = t === 'out' ? H.maxOut(world, k) : t === 'in' ? H.maxIn(world, k) : t === 'send-pixa' || t === 'stake' ? a.pixa : t === 'lease' ? Math.max(0, a.pxp - H.leased(world, k, 'from') - H.blocked(world, k) - a.used) : t === 'buy' ? a.pixa / (world.c.feed * (1 + world.market / 100)) : a.pxs; return Math.floor(v * 1000 + 1e-6) / 1000; }
  form.type.addEventListener('change', formShape); $('max').addEventListener('click', function () { form.amt.value = maxOf(form.type.value, form.from.value); });
  function run(op) { if (op.amt === 'max') op = Object.assign({}, op, { amt: maxOf(op.type, op.from) }); world.R = R(); world.market = st.mkt; last = op; var r = H.act(world, op); say(r); drawPlay(); }
  form.addEventListener('submit', function (e) { e.preventDefault(); run({ type: form.type.value, from: form.from.value, to: form.to.value, amt: form.type.value === 'unlease' ? 1 : parseFloat(form.amt.value.replace(/,/g, '')) }); });
  $('day').addEventListener('click', function () { run({ type: 'wait', amt: 1 }); }); $('wk').addEventListener('click', function () { run({ type: 'wait', amt: 7 }); }); $('new').addEventListener('click', function () { newWorld(); say(null); last = {}; drawPlay(); });
  function drawPlay() {
    var s = $('story'); s.hidden = !sc;
    if (sc) { var fin = si >= sc.s.length; s.innerHTML = '<b>' + sc.n + '</b> <span class="hf-sub">' + (fin ? 'finished' : 'step ' + (si + 1) + ' of ' + sc.s.length) + '</span><p>' + (fin ? 'That is the whole example. Go on with the form, or pick another one.' : sc.s[si][0]) + '</p>' + (fin ? '' : '<button type="button" class="tu-btn tu-btn--primary">Next step ▸</button>') + '<button type="button" class="tu-btn tu-btn--ghost">Restart</button>'; var b = s.querySelectorAll('button'); if (!fin) b[0].addEventListener('click', function () { var op = sc.s[si][1]; si++; run(op); var nb = $('story').querySelector('button'); if (nb) nb.focus({ preventScroll: true }); }); b[b.length - 1].addEventListener('click', function () { newWorld(sc.c || {}); si = 0; say(null); last = {}; drawPlay(); }); }
    $('sc').querySelectorAll('button').forEach(function (b, i) { b.setAttribute('aria-pressed', SC[i] === sc); });
    $('accs').innerHTML = names.map(function (k) { var a = world.acc[k], e = H.eff(world, k), fr = H.free(world, k), li = H.leased(world, k, 'to'), lo = H.leased(world, k, 'from'), bl = H.blocked(world, k), pend = world.pend.filter(function (p) { return p.k === k; });
      return '<div class="hf-acc' + (last.from === k || last.to === k ? ' is-on' : '') + '"><h4>' + a.name + ' <span class="hf-sub">' + a.role + '</span></h4>' + [['PIXA', f0(a.pixa)], ['PXS', f0(a.pxs)], ['PXP', f0(a.pxp)]].map(function (r) { return '<div class="r"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + (li ? '<div class="hf-sub">+ ' + big(li) + ' leased in</div>' : '') + (lo ? '<div class="hf-sub">− ' + big(lo) + ' leased out</div>' : '') + (bl ? '<div class="hf-sub">− ' + big(bl) + ' blocked</div>' : '') +
        '<div class="hf-bar__t" role="img" aria-label="Weekly power left"><div class="hf-bar__f" style="width:' + (e ? 100 * fr / e : 0) + '%"></div></div><div class="hf-sub">' + (e ? 'Power left ' + Math.round(100 * fr / e) + '%: ' + f0(fr * world.R.out / 100 / H.effFeed(world.c, world.R)) + ' PXS out' : 'No weekly power') + '</div>' + pend.map(function (p) { return '<div class="hf-sub">⏳ ' + (p.kind === 'out' ? f0(p.pxs) + ' PXS on the way out' : f0(p.lock) + ' PIXA locked') + ', ' + (p.at - world.t).toFixed(1) + ' days</div>'; }).join('') + '</div>'; }).join('');
    $('log').innerHTML = world.log.slice().reverse().map(function (l) { return '<li' + (l.ok ? '' : ' class="no"') + '>Day ' + (Math.round(l.t * 10) / 10) + ': ' + esc(l.m) + '</li>'; }).join('') || '<li>Nothing yet.</li>';
    var s2 = H.status(world.c, world.R); $('wchain').innerHTML = '<ul class="hf-list">' + row('Day', Math.round(world.t * 10) / 10) + row('Debt ratio', s2.ratio.toFixed(2) + '%') + row('Creating PXS', s2.open ? 'open' : 'closed') + row('Haircut', pc(s2.haircut)) + row('1 PXS, official', f0(world.c.feed) + ' PIXA') + row('1 PXS, market', f0(world.c.feed * (1 + st.mkt / 100)) + ' PIXA') + row('All PIXA', f0(world.c.supply)) + row('PXS outside the DPF', f0(world.c.pxs)) + '</ul><p class="tu-note">It copies the chain sliders when you change them, and starts over. The market price is the slider in “One account”.</p>';
  }

  /* ---- everyone leaves ---- */
  var EX = [{ n: 'No leasing', s: { lease: 0, xst: 0, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'Payouts staked', s: { lease: 0, xst: 1, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'All PXP leased', s: { lease: 100, xst: 0, old: 0, drift: 0, impact: 0, join: 100 } }, { n: 'Old rule: a bank run', s: { lease: 0, xst: 0, old: 1, drift: 0, impact: 2, join: 100 } }, { n: 'Spiral with leasing', s: { lease: 100, xst: 0, old: 0, drift: 0, impact: 6, join: 100 } }, { n: 'PIXA falls 5% a week', s: { lease: 0, xst: 0, old: 0, drift: -5, impact: 0, join: 100 } }, { n: 'PIXA rises 5% a week', s: { lease: 0, xst: 0, old: 0, drift: 5, impact: 0, join: 100 } }];
  chips($('exp'), EX, function (p) { Object.assign(st, p.s); draw(); });
  slider($('exsl'), { k: 'lease', label: 'Share of all PXP that is leased to those who leave (%)', min: 0, max: 100, step: 1, hard: 1 });
  slider($('exsl'), { k: 'join', label: 'Share of PXS that wants to leave (%)', min: 0, max: 100, step: 1, hard: 1 });
  slider($('exsl'), { k: 'drift', label: 'PIXA price change per week, for other reasons (%)', min: -30, max: 30, step: 0.5, hard: 1 });
  slider($('exsl'), { k: 'impact', label: 'Price reaction: fall in % for each 1% of new PIXA', min: 0, max: 20, step: 0.5, hard: 1, sub: function () { return '0 = none, 1 = plain dilution, more = a spiral'; } });
  slider($('exsl'), { k: 'xw', label: 'Weeks to show', min: 4, max: 420, step: 1, hard: 1 });
  var exc = document.createElement('div'); $('exsl').appendChild(exc); check(exc, 'xst', 'Holders stake the PIXA they receive'); check(exc, 'old', 'Use today\'s rule instead (no weekly power)');
  function drawExit() {
    var c = C(), r = R(), o = { lease: st.lease, stake: !!st.xst, join: st.join, drift: st.drift, impact: st.impact, rule: st.old ? 'old' : 'new' }, all = H.exodus(c, r, Object.assign({ weeks: 520 }, o)), n = Math.max(4, Math.round(st.xw)), w = all.weeks.slice(0, n + 1), xs = w.map(function (p) { return p.w; });
    EX.forEach(function (p) { p.b.setAttribute('aria-pressed', Object.keys(p.s).every(function (k) { return st[k] === p.s[k]; })); });
    var tile = function (a, b, d) { return '<div class="tu-stat"><div class="tu-stat__label">' + a + '</div><div class="tu-stat__value">' + b + '</div><div class="tu-stat__sub">' + d + '</div></div>'; }, end = w[w.length - 1];
    $('exst').innerHTML = tile('First week', big(all.first), 'new PIXA, ' + pc(100 * all.first / c.supply) + ' of supply') + tile('Ratio under ' + r.stop + '%', all.under === null ? 'not in 10 years' : all.under === 0 ? 'already' : 'week ' + all.under, 'creation opens again') + tile('Highest ratio', pc(Math.max.apply(null, w.map(function (p) { return p.ratio; }))), 'in the weeks shown') + tile('Largest holder out', all.done[0] === null ? 'over 10 years' : wk(all.done[0]), 'about ' + f0(c.pxs * 0.4935) + ' PXS') + tile('New PIXA by week ' + n, big(end.supply - c.supply), '+' + pc(100 * (end.supply / c.supply - 1)) + ' supply');
    var wl = function (v) { return v ? 'wk ' + v : 'now'; }, tt = function (v) { return 'Week ' + v; };
    chart($('exr'), { xs: xs, series: [{ name: 'Debt ratio', ys: w.map(function (p) { return p.ratio; }), c: 'var(--c1)' }], refs: [{ y: r.stop, t: 'creation opens under ' + r.stop + '%' }, { y: r.cut, t: 'haircut from ' + r.cut + '%' }], ymin: 0, yf: function (v) { return Math.round(v) + '%'; }, tf: pc, xf: wl, tt: tt, alt: 'Debt ratio week by week' });
    var z = w.slice(1); chart($('exn'), { bars: 1, xs: z.map(function (p) { return p.w; }), series: [{ name: 'New PIXA', ys: z.map(function (p) { return p.issued; }), c: 'var(--c1)' }], ymin: 0, h: 190, yf: big, tf: function (v) { return f0(v) + ' new PIXA'; }, xf: wl, tt: tt, xt: ticks(1, n, 7).map(Math.round), alt: 'New PIXA per week' });
    chart($('exf'), { xs: xs, series: [{ name: 'Price', ys: w.map(function (p) { return p.usd; }), c: 'var(--c1)' }], ymin: 0, h: 170, yf: usd, xf: wl, tt: tt, alt: 'Dollar price of PIXA' });
    var hs = H.holders(c.pxs); $('exh').innerHTML = bars(hs.map(function (h, i) { return { n: h.name + (h.n > 1 ? ' (' + h.n + ')' : ''), v: h.pxs, t: f0(h.pxs) + ' PXS, out ' + (all.done[i] === null ? 'after 10+ years' : 'in ' + wk(all.done[i])), c: 'var(--c1)' }; }), c.pxs);
    var k = Math.max(1, Math.ceil(n / 26)); $('ext').innerHTML = '<table class="tu-table"><thead><tr><th>Week</th><th>Ratio</th><th>New PIXA</th><th>All PIXA</th><th>PXS left</th><th>PIXA per PXS</th><th>Haircut</th></tr></thead><tbody>' + w.filter(function (p, i) { return i % k === 0; }).map(function (p) { return '<tr><td>' + p.w + '</td><td>' + pc(p.ratio) + '</td><td>' + f0(p.issued) + '</td><td>' + big(p.supply) + '</td><td>' + f0(p.pxs) + '</td><td>' + f0(p.feed) + '</td><td>' + pc(p.hair) + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  /* ---- the week of 26 November ---- */
  slider($('wksl'), { k: 'win', label: 'Weekly power into PXS (% of PXP)', min: 0, max: 50, step: 0.5, hard: 1, sub: function () { return 'HF32: 10%'; } });
  slider($('wksl'), { k: 'wle', label: 'PXP leased by those accounts', min: 0, max: 1.2e7, step: 1e5, sub: function () { return big(st.wle) + ' PXP. The PDF: 7.8M would have let the whole week through'; } });
  var DAY = function (d) { return d <= 10 ? (20 + Math.floor(d)) + ' Nov' : (Math.floor(d) - 10) + ' Dec'; };
  function drawWeek() {
    var q = H.replay(st.win, st.wle), T = H.REPLAY.total; $('wkb').innerHTML = '<p class="hf-hero">' + f0(q.through) + ' of ' + f0(T) + ' PXS get through</p><p class="hf-res">The debt ratio of 28 December would be <b>' + pc(q.ratio) + '</b> instead of 25.0%, all else equal.</p>' + bars([{ n: 'As it happened', v: T, t: f0(T), c: 'var(--axis)' }, { n: 'Ceiling of own PXP alone', v: T, t: f0(T), c: 'var(--axis)' }, { n: 'With these sliders', v: q.through, t: f0(q.through) }], T);
    var P = [[0, .13], [5.3, .13], [5.4, .12], [12.8, .12], [12.9, .108], [14.1, .108], [14.2, .03], [14.4, .027], [15.8, .025], [16.6, .022], [16.8, .015], [17.2, .010], [17.6, .0077], [18.3, .0064], [18.5, .0056], [21, .0055]], he = { 1.5: .0457, 2.5: .0428, 4.5: .0331, 8.5: .0244, 9.5: .0256, 10.5: .0275, 12.5: .0235, 13.5: .0263, 14.5: .0097, 15.5: .0054, 20.5: .0021 }, cs = { 1.5: .2, 2.5: .119, 3.5: .117, 8.5: .0525, 9.5: .097, 10.5: .0904, 14.5: .0565 };
    var xs = []; P.forEach(function (p) { xs.push(p[0]); }); Object.keys(he).concat(Object.keys(cs)).forEach(function (k) { if (xs.indexOf(+k) < 0) xs.push(+k); }); xs.sort(function (a, b) { return a - b; });
    var off_ = function (x) { var v = P[0][1]; P.forEach(function (p) { if (p[0] <= x) v = p[1]; }); return v; };
    chart($('wkp'), { xs: xs, series: [{ name: 'Official price', ys: xs.map(off_), c: 'var(--c1)', step: 1 }, { name: 'Hive Engine, daily average', ys: xs.map(function (x) { return he[x] || null; }), c: 'var(--c2)', dots: 1 }, { name: 'Coinstore, daily average', ys: xs.map(function (x) { return cs[x] || null; }), c: 'var(--c3)', dots: 1, sq: 1 }], log: 1, ymin: .0015, ymax: .25, yt: [.002, .005, .01, .02, .05, .1, .2], yf: usd, shade: [6, 13], xt: [0, 3, 6, 9, 12, 15, 18, 21], xf: DAY, h: 270, alt: 'Official and traded prices, 20 November to 11 December' });
    chart($('wkd'), { bars: 1, lab: 1, xs: H.REPLAY.days.map(function (d) { return d[0]; }), xt: H.REPLAY.days.map(function (d) { return d[0]; }), series: [{ name: 'PXS created', ys: H.REPLAY.days.map(function (d) { return d[1]; }), c: 'var(--c1)' }], ymin: 0, h: 180, yf: f0, alt: 'PXS created per day' });
  }

  /* ---- the feed ---- */
  var off = {};
  slider($('fsl'), { k: 'shift', label: 'Move every feed by (%)', min: -60, max: 100, step: 1, sub: function () { return 'Plus = every witness sees a cheaper PIXA'; } });
  slider($('lagsl'), { k: 'lagto', label: 'The hourly feed goes to (PIXA per PXS)', min: 50, max: 20000, log: 50, sub: function () { return 'From ' + f0(st.feed) + ', the official price on the left'; } });
  slider($('lagsl'), { k: 'ramp', label: 'Over how many hours', min: 0, max: 240, step: 4, hard: 1, sub: function () { return st.ramp ? '' : '0 = a jump'; } });
  $('dotall').addEventListener('click', function () { off = {}; draw(); });
  function drawFeed() {
    var r = R(), c = C(), el = $('dots'), feeds = H.witnessFeeds(st.shift), on = feeds.filter(function (f, i) { return !off[i]; }), med = H.witnessMedian(on), rt = function (f) { return H.ratio(H.SNAP.pxs, f, H.SNAP.supply); };
    if (el.clientWidth) {
      var w = W(el), h = 190, lo = 0, hi = Math.max(50, Math.ceil(rt(Math.max.apply(null, feeds)) / 10) * 10), X = function (v) { return 14 + (w - 28) * (v - lo) / (hi - lo); }, s = '<svg viewBox="0 0 ' + w + ' ' + h + '" height="' + h + '" role="group" aria-label="Debt ratio by witness">', cols = [];
      [[r.stop, 'creation stops'], [r.cut, 'haircut']].forEach(function (l, i) { s += '<line x1="' + X(l[0]) + '" x2="' + X(l[0]) + '" y1="' + (i ? 16 : 16) + '" y2="140" stroke="var(--ink2)" stroke-dasharray="5 4"/><text x="' + (X(l[0]) + 5) + '" y="24">' + l[1] + ' ' + l[0] + '%</text>'; });
      ticks(lo, hi, 5).forEach(function (v) { s += '<text x="' + X(v) + '" y="157" text-anchor="middle">' + v + '%</text>'; });
      feeds.forEach(function (f, i) { var x = X(rt(f)), y = 0; while (cols.some(function (q) { return q[1] === y && Math.abs(q[0] - x) < 17; })) y++; cols.push([x, y]); s += '<circle class="hf-dot" tabindex="0" role="button" aria-pressed="' + !off[i] + '" data-i="' + i + '" cx="' + x + '" cy="' + (130 - y * 18) + '" r="8" fill="' + (off[i] ? 'var(--card)' : 'var(--c1)') + '" stroke="' + (off[i] ? 'var(--ink2)' : 'var(--card)') + '" stroke-width="1.5"><title>Witness ' + (i + 1) + ': ' + f0(f) + ' PIXA per PXS, ratio ' + pc(rt(f)) + '</title></circle>'; });
      s += '<line x1="14" x2="' + (w - 14) + '" y1="140" y2="140" stroke="var(--axis)"/>'; if (med) { var mx = X(rt(med)); s += '<path d="M' + mx + ' 161l-7 11h14z" fill="var(--c2)"/><text class="k" x="' + Math.min(w - 60, Math.max(60, mx)) + '" y="186" text-anchor="middle">median ' + pc(rt(med)) + '</text>'; }
      el.innerHTML = s + '</svg>';
      el.querySelectorAll('.hf-dot').forEach(function (d) { var t = function () { off[d.dataset.i] = !off[d.dataset.i]; drawFeed(); var n = el.querySelector('[data-i="' + d.dataset.i + '"]'); if (n) n.focus({ preventScroll: true }); }; d.addEventListener('click', t); d.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t(); } }); });
    }
    $('dotres').innerHTML = med ? on.length + ' witnesses: the median feed is <b>' + f0(med) + ' PIXA per PXS</b> (' + usd(H.BIGMAC / med) + '), a debt ratio of <b>' + pc(rt(med)) + '</b>. ' + (rt(med) >= r.cut ? 'Haircut.' : rt(med) >= r.stop ? 'Creation closed, no haircut.' : 'Creation open.') : 'No witness left: no price.';
    var L = H.lag(c.feed, st.lagto, st.ramp, Math.max(168, st.ramp + 96)), ra = function (f) { return H.ratio(c.pxs, f, c.supply); }, up = st.lagto > c.feed, line = up ? r.cut : r.stop, half = Math.sqrt(c.feed * st.lagto), hit = function (k) { var p = L.filter(function (p) { return up ? p[k] >= half : p[k] <= half; })[0]; return p && p.h; }, cross = L.filter(function (p) { return up ? ra(p.med) >= line : ra(p.med) < line; })[0];
    $('lagres').innerHTML = Math.abs(st.lagto - c.feed) < 0.01 ? 'Same price: nothing happens.' : 'The official price is half way there <b>' + ((hit('med') - hit('feed')) / 24).toFixed(1) + ' days</b> after the hourly feed. ' + (up ? ra(c.feed) >= line ? 'The haircut already applies.' : cross ? 'The haircut starts after <b>' + (cross.h / 24).toFixed(1) + ' days</b>.' : 'The ratio stays under the haircut line.' : ra(c.feed) < line ? 'Creation is already open.' : cross ? 'Creation opens after <b>' + (cross.h / 24).toFixed(1) + ' days</b>.' : 'The ratio stays over ' + line + '%, creation stays closed.');
    chart($('lag'), { xs: L.map(function (p) { return p.h / 24; }), series: [{ name: 'Hourly feed', ys: L.map(function (p) { return ra(p.feed); }), c: 'var(--c2)' }, { name: 'Official price', ys: L.map(function (p) { return ra(p.med); }), c: 'var(--c1)' }], refs: [{ y: r.stop, t: 'creation ' + r.stop + '%' }, { y: r.cut, t: 'haircut ' + r.cut + '%' }], ymin: 0, yf: function (v) { return Math.round(v) + '%'; }, tf: pc, xf: function (v) { return 'day ' + v; }, tt: function (v) { return 'Day ' + v.toFixed(1); }, alt: 'Debt ratio by the hourly feed and by the official price' });
  }

  /* ---- author payouts ---- */
  slider($('posl'), { k: 'post', label: 'Reward of the post, in PXS value', min: 0, max: 1000, log: 1, sub: ratioLine });
  function drawPost() {
    var c = C(), r = R(), s = H.status(c, r), p = H.payout(st.post, s.ratio, r), old = s.ratio >= 20 ? 0 : 100;
    donut($('pod'), [{ n: 'PXP', v: p.pxp, t: f0(p.pxp * c.feed) + ' PXP', c: 'var(--c1)' }, { n: 'PXS', v: p.pxs, t: f0(p.pxs) + ' PXS', c: 'var(--c2)' }, { n: 'PIXA', v: p.pixa, t: f0(p.pixa * c.feed) + ' PIXA', c: 'var(--c3)' }], f0(st.post), 'PXS value');
    $('por').innerHTML = '<ul class="hf-list">' + row('Debt ratio', pc(s.ratio)) + row('PXS part paid in PXS', pc(s.print)) + row('Under today\'s rule', pc(old)) + row('New PXS from this post', f0(p.pxs)) + '</ul><p class="hf-res">' + (s.print >= 100 ? 'The ratio is low: the author gets PXS in full.' : s.print > 0 ? 'The ratio is between the two lines: part PXS, part PIXA.' : 'The ratio is too high: the author gets PIXA instead of PXS.') + '</p>';
    var xs = [], y1 = [], y2 = []; for (var x = 0; x <= 40; x += 0.5) { xs.push(x); y1.push(H.printRate(x, r)); y2.push(x >= 20 ? 0 : 100); }
    chart($('poc'), { xs: xs, series: [{ name: 'Hardfork 32', ys: y1, c: 'var(--c1)' }, { name: 'Today', ys: y2, c: 'var(--c2)', step: 1 }], ymin: 0, ymax: 105, yt: [0, 25, 50, 75, 100], yf: function (v) { return Math.round(v) + '%'; }, xf: function (v) { return v + '%'; }, tt: function (v) { return 'Ratio ' + v + '%'; }, h: 200, alt: 'Share paid in PXS by debt ratio' });
  }

  /* ---- everything ---- */
  var DRAW = { me: drawMe, play: drawPlay, exit: drawExit, week: drawWeek, feed: drawFeed, post: drawPost, rules: function () {} }, tabs = [].slice.call($('tabs').children), sig = '';
  function draw() {
    if (!DRAW[st.tab]) st.tab = 'me';
    var g = [st.supply, st.pxs, st.dpf, st.feed, st.worst, st.pxp, st.out, st.inn, st.start, st.stop, st.cut].join(); if (g !== sig) { if (sig || !world) { if (!sc || sig) { newWorld(); say(null); } } sig = g; }
    Object.keys(SL).forEach(function (k) { SL[k](); }); drawTop();
    tabs.forEach(function (b) { var on = b.dataset.t === st.tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; root.querySelector('[data-p="' + b.dataset.t + '"]').hidden = !on; });
    DRAW[st.tab](); PRE.forEach(function (p) { p.b.setAttribute('aria-pressed', !!p.s && p.s.feed === st.feed && p.s.worst === st.worst && ['supply', 'pxs', 'dpf', 'pxp'].every(function (k) { return st[k] === DEF[k]; })); });
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
  }
  tabs.forEach(function (b, i) { b.addEventListener('click', function () { st.tab = b.dataset.t; draw(); }); b.addEventListener('keydown', function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click(); }); });
  if (window.MESPanel) root.querySelectorAll('.hf-main .hf-sec[id]').forEach(function (s) { window.MESPanel.add(s, { bar: s.querySelector('.hf-h'), onChange: function () { setTimeout(draw, 30); } }); });
  var rw = 0, rt; if (window.ResizeObserver) new ResizeObserver(function () { var w = root.querySelector('.hf-main').clientWidth; if (Math.abs(w - rw) < 2) return; rw = w; clearTimeout(rt); rt = setTimeout(draw, 60); }).observe(root); window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(draw, 80); });
  if (window.innerWidth < 1000) $('more').open = false;
  formShape(); draw(); window.__hf32 = { st: st, draw: draw, world: function () { return world; } };
})();
