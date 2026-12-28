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
