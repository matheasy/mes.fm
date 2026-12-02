// Tests for mes.fm/api/premium.js (ad-free status from the Hive chain) and the inline AdSense guard.
// Run: node tool_apps_src/premium-api-tests.js
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const P = require(path.join(__dirname, '..', 'mes.fm', 'api', 'premium.js'));

let pass = 0;
function t(name, fn) { return Promise.resolve().then(fn).then(() => { pass++; }, (e) => { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }); }
const DAY = 864e5, NOW = Date.parse('2026-10-30T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString().slice(0, 19);
const tr = (i, from, to, amount, at, name = 'transfer', memo = 'mes.fm ad-free') => [i, { op: [name, { from, to, amount, memo }], timestamp: iso(at) }];

(async () => {
  await t('amounts', () => {
    assert.deepStrictEqual(P.parseAmount('1.000 HBD'), { n: 1, sym: 'HBD' });
    assert.deepStrictEqual(P.parseAmount('2.5 SBD'), { n: 2.5, sym: 'HBD' });
    assert.deepStrictEqual(P.parseAmount({ amount: '1000', precision: 3, nai: '@@000000013' }), { n: 1, sym: 'HBD' });
    assert.strictEqual(P.parseAmount('5.000 HIVE').sym, 'HIVE');
    assert.strictEqual(P.parseAmount('junk').n, 0);
  });
  await t('names', () => {
    for (const n of ['mes', 'mestruth', 'mes.fm-x', 'a-b.cde']) assert.ok(P.validName(n), n);
    for (const n of ['me', 'Mes', '1abc', 'abc-', 'a..bc', 'toolongusername123', 'ab.c', '']) assert.ok(!P.validName(n), n);
  });
  await t('no payments = ads', () => {
    const r = P.computeAdFree({ user: 'bob', history: [], recurrents: [], now: NOW });
    assert.strictEqual(r.adFree, false); assert.strictEqual(r.until, null); assert.strictEqual(r.how, null);
  });
  await t('one 1 HBD payment = 31 days', () => {
    const at = NOW - 10 * DAY;
    const r = P.computeAdFree({ user: 'bob', history: [tr(1, 'bob', 'mes', '1.000 HBD', at)], recurrents: [], now: NOW });
    assert.ok(r.adFree); assert.strictEqual(r.how, 'payment'); assert.strictEqual(r.months, 1);
    assert.strictEqual(r.untilMs, Date.parse(iso(at) + 'Z') + 31 * DAY);
  });
  await t('expired payment', () => {
    const r = P.computeAdFree({ user: 'bob', history: [tr(1, 'bob', 'mes', '1.000 HBD', NOW - 40 * DAY)], recurrents: [], now: NOW });
    assert.strictEqual(r.adFree, false); assert.ok(r.untilMs > 0 && r.untilMs < NOW);
  });
  await t('ignored: HIVE, under 1 HBD, other target, other sender, future', () => {
    const h = [tr(1, 'bob', 'mes', '5.000 HIVE', NOW - DAY), tr(2, 'bob', 'mes', '0.999 HBD', NOW - DAY), tr(3, 'bob', 'peakd', '9.000 HBD', NOW - DAY),
      tr(4, 'eve', 'mes', '9.000 HBD', NOW - DAY), tr(5, 'bob', 'mes', '9.000 HBD', NOW + 30 * DAY)];
    assert.strictEqual(P.computeAdFree({ user: 'bob', history: h, recurrents: [], now: NOW }).adFree, false);
  });
  await t('stacking: 3 HBD = 3 months, a second payment extends', () => {
    const a = NOW - 50 * DAY, b = NOW - 40 * DAY;
    const r = P.computeAdFree({ user: 'bob', history: [tr(2, 'bob', 'mes', '1.000 HBD', b), tr(1, 'bob', 'mes', '3.000 HBD', a)], recurrents: [], now: NOW });
    assert.strictEqual(r.months, 4);
    assert.strictEqual(r.untilMs, Date.parse(iso(a) + 'Z') + 4 * 31 * DAY);
  });
  await t('recurrent fills count like payments', () => {
    const r = P.computeAdFree({ user: 'bob', history: [tr(1, 'bob', 'mes', '1.000 HBD', NOW - 5 * DAY, 'fill_recurrent_transfer')], recurrents: [], now: NOW });
    assert.ok(r.adFree); assert.strictEqual(r.how, 'subscription');
  });
  await t('active subscription covers its next execution + grace', () => {
    const rec = [{ from: 'bob', to: 'mes', amount: '1.000 HBD', recurrence: 720, remaining_executions: 10, consecutive_failures: 0, trigger_date: iso(NOW + 2 * DAY) }];
    const r = P.computeAdFree({ user: 'bob', history: [], recurrents: rec, now: NOW });
    assert.ok(r.adFree); assert.strictEqual(r.how, 'subscription'); assert.ok(r.subscription.counts);
    assert.strictEqual(r.untilMs, Date.parse(iso(NOW + 2 * DAY) + 'Z') + 3 * DAY);
  });
  await t('subscription that does not count: failing, too rare, too small, other target', () => {
    const base = { from: 'bob', to: 'mes', amount: '1.000 HBD', recurrence: 720, remaining_executions: 10, consecutive_failures: 0, trigger_date: iso(NOW + 2 * DAY) };
    for (const bad of [{ consecutive_failures: 2 }, { recurrence: 8760 }, { amount: '0.100 HBD' }, { to: 'peakd' }, { remaining_executions: 0 }, { amount: '1.000 HIVE' }]) {
      const r = P.computeAdFree({ user: 'bob', history: [], recurrents: [Object.assign({}, base, bad)], now: NOW });
      assert.strictEqual(r.adFree, false, JSON.stringify(bad));
    }
    const ok = P.computeAdFree({ user: 'bob', history: [], recurrents: [Object.assign({}, base, { amount: '2.000 HBD', recurrence: 1440 })], now: NOW });
    assert.ok(ok.adFree, '2 HBD every 60 days counts');
  });

  // the handler, with a fake fetch standing in for the Hive nodes
  const realFetch = global.fetch;
  function fakeNodes(answers, fail = 0) {
    let n = 0;
    const calls = [];
    global.fetch = async (url, opt) => {
      const body = JSON.parse(opt.body);
      calls.push({ url, method: body.method, params: body.params });
      if (n++ < fail) throw new Error('down');
      const res = answers[body.method];
      return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result: typeof res === 'function' ? res(body.params) : res }) };
    };
    return calls;
  }
  function run(q) {
    return new Promise((resolve) => {
      const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(j) { resolve({ code: this.code, body: j, headers: this.headers }); } };
      P({ query: q }, res);
    });
  }
  await t('handler: bad name -> 400 no-store, no fetch', async () => {
    const calls = fakeNodes({});
    const r = await run({ u: '<script>' });
    assert.strictEqual(r.code, 400); assert.strictEqual(r.headers['Cache-Control'], 'no-store'); assert.strictEqual(calls.length, 0);
  });
  await t('handler: paid user -> adFree, cached, filtered history query', async () => {
    const calls = fakeNodes({
      'condenser_api.get_account_history': [tr(7, 'bob', 'mes', '1.000 HBD', Date.now() - DAY)],
      'condenser_api.find_recurrent_transfers': [],
    });
    const r = await run({ u: '@Bob' });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.user, 'bob'); assert.ok(r.body.adFree);
    assert.ok(/s-maxage=60/.test(r.headers['Cache-Control']));
    const h = calls.find((c) => c.method === 'condenser_api.get_account_history');
    assert.deepStrictEqual(h.params, ['bob', -1, 1000, P.FILTER_LOW, P.FILTER_HIGH]);
    assert.strictEqual(P.FILTER_LOW, 2 ** 2 + 2 ** 49); assert.strictEqual(P.FILTER_HIGH, 2 ** 19);
  });
  await t('handler: first node down -> next node', async () => {
    const calls = fakeNodes({ 'condenser_api.get_account_history': [], 'condenser_api.find_recurrent_transfers': [] }, 1);
    const r = await run({ u: 'bob' });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.adFree, false);
    assert.ok(new Set(calls.map((c) => c.url)).size >= 2);
  });
  await t('handler: every node down -> 502 no-store', async () => {
    global.fetch = async () => { throw new Error('down'); };
    const r = await run({ u: 'bob' });
    assert.strictEqual(r.code, 502); assert.strictEqual(r.headers['Cache-Control'], 'no-store');
  });
  await t('history paging stops at 400 days and at short pages', async () => {
    const old = Date.now() - 500 * DAY;
    let pages = 0;
    fakeNodes({
      'condenser_api.get_account_history': (p) => { pages++; const s = p[1] === -1 ? 5000 : p[1]; return Array.from({ length: p[2] }, (_, i) => tr(s - p[2] + 1 + i, 'x', 'y', '1.000 HBD', old)); },
      'condenser_api.find_recurrent_transfers': [],
    });
    await P.status('bob');
    assert.strictEqual(pages, 1, 'old full page -> no second page');
  });

  // ---------- XRP ----------
  const RE = 946684800;
  const xtx = (tag, drops, at, extra = {}) => Object.assign({
    validated: true, hash: 'H' + tag + drops,
    tx: { TransactionType: 'Payment', Account: 'rPayer', Destination: P.XRP_ADDR, DestinationTag: tag, Amount: String(drops), date: Math.floor(at / 1000) - RE },
    meta: { TransactionResult: 'tesSUCCESS', delivered_amount: String(drops) },
  }, extra);
  const RATES = {}; for (let i = 0; i < 60; i++) RATES[new Date(NOW - i * DAY).toISOString().slice(0, 10)] = 0.5; // 1 XRP = 0.50 USD
  await t('xrp: tags', () => {
    for (const n of ['100000000', '123456789', '4294967295']) assert.ok(P.validTag(n), n);
    for (const n of ['99999999', '4294967296', '12a456789', '', '-123456789', '1e9']) assert.ok(!P.validTag(n), n);
  });
  await t('xrp: payments parsed, failures / tokens / other tags / outgoing left out', () => {
    const at = NOW - 2 * DAY;
    const list = [
      xtx(123456789, 2200000, at),
      xtx(123456789, 2200000, at, { meta: { TransactionResult: 'tecPATH_DRY', delivered_amount: '2200000' } }),
      xtx(123456789, 2200000, at, { meta: { TransactionResult: 'tesSUCCESS', delivered_amount: { currency: 'USD', value: '5', issuer: 'rX' } } }),
      xtx(123456789, 2200000, at, { validated: false }),
      xtx(55, 2200000, at),
      { validated: true, tx: { TransactionType: 'Payment', Account: P.XRP_ADDR, Destination: 'rOther', DestinationTag: 123456789, date: 1 }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '9' } },
      { validated: true, hash: 'V2', tx_json: { TransactionType: 'Payment', Account: 'rB', Destination: P.XRP_ADDR, DestinationTag: 222222222, date: Math.floor(at / 1000) - RE }, meta: { TransactionResult: 'tesSUCCESS', delivered_amount: '500000' } },
    ];
    const pays = P.xrpPayments(list);
    assert.strictEqual(pays.length, 2);
    assert.deepStrictEqual(pays.map((p) => [p.tag, p.xrp]).sort(), [[123456789, 2.2], [222222222, 0.5]]);
    assert.strictEqual(pays.find((p) => p.tag === 123456789).t, (Math.floor(at / 1000)) * 1000);
  });
  await t('xrp: months from the day rate, with slack, stacked', () => {
    assert.strictEqual(P.xrpMonths(0.89), 1); assert.strictEqual(P.xrpMonths(0.87), 0);
    assert.strictEqual(P.xrpMonths(1.0), 1); assert.strictEqual(P.xrpMonths(2.9), 3); assert.strictEqual(P.xrpMonths(2.85), 2);
    const a = NOW - 10 * DAY, b = NOW - 5 * DAY;
    const pays = P.xrpPayments([xtx(123456789, 2060000, a), xtx(123456789, 6200000, b), xtx(987654321, 9e6, a)]);
    const r = P.computeXrpAdFree({ tag: 123456789, pays, rates: RATES, now: NOW });
    assert.ok(r.adFree); assert.strictEqual(r.how, 'xrp'); assert.strictEqual(r.user, 'xrp:123456789');
    assert.strictEqual(r.months, 1 + 3);   // 2.06 XRP = 1.03 USD -> 1; 6.2 XRP = 3.10 USD -> 3
    assert.strictEqual(r.untilMs, Math.floor(a / 1000) * 1000 + 4 * 31 * DAY);
    assert.strictEqual(r.lastPayment.usd, 3.1);
    const none = P.computeXrpAdFree({ tag: 111111111, pays, rates: RATES, now: NOW });
    assert.strictEqual(none.adFree, false); assert.strictEqual(none.lastPayment, null);
    const small = P.computeXrpAdFree({ tag: 123456789, pays: P.xrpPayments([xtx(123456789, 1000000, a)]), rates: RATES, now: NOW });
    assert.strictEqual(small.adFree, false); assert.strictEqual(small.lastPayment.months, 0);
  });
  await t('xrp: rate lookup falls back to earlier days, quote rounds up', () => {
    assert.strictEqual(P.usdOn({ '2026-10-28': 0.6 }, Date.parse('2026-10-30T05:00:00Z')), 0.6);
    assert.strictEqual(P.usdOn({ '2026-10-30': 0.7 }, Date.parse('2026-10-30T23:59:00Z')), 0.7);
    assert.strictEqual(P.xrpQuote(1, 0.5), 2.06); assert.strictEqual(P.xrpQuote(12, 0.96), 12.88);
  });
  function fakeXrpl(txs, rateRows) {
    const calls = [];
    P._resetXrpCache();
    global.fetch = async (url, opt) => {
      calls.push(url);
      if (/kraken.*OHLC/.test(url)) return { ok: true, status: 200, json: async () => ({ error: [], result: { XXRPZUSD: rateRows, last: 1 } }) };
      if (/kraken.*Ticker/.test(url)) return { ok: true, status: 200, json: async () => ({ error: [], result: { XXRPZUSD: { c: ['0.96', '1'] } } }) };
      const body = JSON.parse(opt.body);
      if (body.method === 'account_info') return { ok: true, status: 200, json: async () => ({ result: { status: 'error', error: 'actNotFound' } }) };
      if (body.method === 'account_tx') { assert.strictEqual(body.params[0].account, P.XRP_ADDR); return { ok: true, status: 200, json: async () => ({ result: { status: 'success', transactions: txs } }) }; }
      throw new Error('unexpected');
    };
    return calls;
  }
  await t('xrp handler: ?xrp=<tag> and ?u=xrp:<tag> read the ledger', async () => {
    const at = Date.now() - DAY, day0 = Math.floor((at - (at % DAY)) / 1000);
    fakeXrpl([xtx(123456789, 4000000, at)], [[day0, '0.5', '0.5', '0.5', '0.5', '0.5', '1', 1]]);
    let r = await run({ xrp: '123456789' });
    assert.strictEqual(r.code, 200); assert.ok(r.body.adFree); assert.strictEqual(r.body.months, 2);
    r = await run({ u: 'xrp:123456789' });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.user, 'xrp:123456789');
    r = await run({ xrp: '42' });
    assert.strictEqual(r.code, 400); assert.strictEqual(r.headers['Cache-Control'], 'no-store');
  });
  await t('xrp handler: rate + not-activated address', async () => {
    fakeXrpl([], []);
    const r = await run({ xrprate: '1' });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.usd, 0.96); assert.strictEqual(r.body.active, false); assert.strictEqual(r.body.address, P.XRP_ADDR);
  });
  await t('xrp handler: ledger down -> 502', async () => {
    P._resetXrpCache();
    global.fetch = async () => { throw new Error('down'); };
    const r = await run({ xrp: '123456789' });
    assert.strictEqual(r.code, 502);
  });

  // ---------- Bitcoin ----------
  const BA = P.BTC_ADDR, OTHER = 'bc1qother000000000000000000000000000000000';
  function btx(id, sats, atMs, extra) {
    return Object.assign({ txid: id.padEnd(64, '0'), vin: [{ prevout: { scriptpubkey_address: OTHER } }],
      vout: [{ scriptpubkey_address: BA, value: sats }, { scriptpubkey_address: OTHER, value: 5000 }],
      status: atMs ? { confirmed: true, block_time: Math.floor(atMs / 1000) } : { confirmed: false } }, extra || {});
  }
  await t('btc: payments parsed, own sends and other addresses left out', () => {
    const at = NOW - 3 * DAY;
    const pays = P.btcPayments([btx('a1', 20005, at), btx('a2', 3000, null), btx('a3', 9000, at, { vin: [{ prevout: { scriptpubkey_address: BA } }] }),
      btx('a4', 1, at, { vout: [{ scriptpubkey_address: OTHER, value: 9 }] }), btx('a1', 20005, at)], BA, NOW);
    assert.deepStrictEqual(pays.map((p) => [p.txid.slice(0, 2), p.sats, p.confirmed]), [['a1', 20005, true], ['a2', 3000, false]]);
  });
  await t('btc: quote = 12 months + 3% up to 1,000 sats, plus the code', () => {
    assert.strictEqual(P.btcQuote(60000, 7), 21000 + 7);
    assert.strictEqual(P.btcQuote(100000, 999), 13000 + 999);
    assert.strictEqual(P.btcQuote(60000, 7) % 1000, 7);
  });
  await t('btc: matched by the last three digits after `since`, valued at the day rate', () => {
    const since = Math.floor((NOW - 5 * DAY) / 1000), at = NOW - 2 * DAY;
    const pays = P.btcPayments([btx('b1', 21007, at), btx('b2', 21007, NOW - 9 * DAY), btx('b3', 21008, at), btx('b4', 21007, null)], BA, NOW);
    const rates = {}; for (let i = 0; i < 12; i++) rates[new Date(NOW - i * DAY).toISOString().slice(0, 10)] = 60000;
    const r = P.computeBtcAdFree({ who: { code: 7, since }, pays, rates, now: NOW });
    assert.ok(r.adFree); assert.strictEqual(r.how, 'btc'); assert.strictEqual(r.user, 'btc:7-' + since);
    assert.strictEqual(r.months, 12);
    assert.strictEqual(r.untilMs, Math.floor(at / 1000) * 1000 + 12 * 31 * DAY);
    assert.strictEqual(r.pending.length, 1);
    const tx = P.computeBtcAdFree({ who: { txid: 'b3'.padEnd(64, '0') }, pays, rates, now: NOW });
    assert.ok(tx.adFree); assert.strictEqual(tx.user, 'btctx:' + 'b3'.padEnd(64, '0'));
    const none = P.computeBtcAdFree({ who: { code: 9, since }, pays, rates, now: NOW });
    assert.strictEqual(none.adFree, false); assert.strictEqual(none.lastPayment, null);
  });
  await t('btc: user strings parse and refuse junk', () => {
    assert.deepStrictEqual(P.parseBtcUser('btc:7-1796200000'), { code: 7, since: 1796200000 });
    assert.strictEqual(P.parseBtcUser('btc:0-1796200000'), null);
    assert.strictEqual(P.parseBtcUser('btc:7-1000000000'), null);
    assert.deepStrictEqual(P.parseBtcUser('btctx:' + 'ab'.repeat(32)), { txid: 'ab'.repeat(32) });
    assert.strictEqual(P.parseBtcUser('btctx:zz'), null);
  });
  function fakeBtc(txs, pages) {
    const calls = [];
    P._resetBtcCache();
    global.fetch = async (url) => {
      calls.push(url);
      const j = (v) => ({ ok: true, status: 200, json: async () => v });
      if (/kraken.*OHLC/.test(url)) { const d = Math.floor((Date.now() - DAY) / DAY) * 86400; return j({ error: [], result: { XXBTZUSD: [[d, '1', '1', '1', '1', '60000', '1', 1], [d + 86400, '1', '1', '1', '1', '60000', '1', 1]] } }); }
      if (/kraken.*Ticker/.test(url)) return j({ error: [], result: { XXBTZUSD: { c: ['60000', '1'] } } });
      if (/fees\/recommended/.test(url)) return j({ halfHourFee: 2 });
      const m = url.match(/\/txs\/chain\/(\w+)$/);
      if (m) return j((pages && pages[m[1]]) || []);
      if (/\/address\/.+\/txs$/.test(url)) return j(txs);
      throw new Error('unexpected ' + url);
    };
    return calls;
  }
  await t('btc handler: ?btc=&since=, ?u=btc:, ?btctx=, rate, bad input', async () => {
    const at = Date.now() - 3600e3, since = Math.floor((Date.now() - 5 * 3600e3) / 1000);
    fakeBtc([btx('c1', 21123, at)]);
    let r = await run({ btc: '123', since: String(since) });
    assert.strictEqual(r.code, 200); assert.ok(r.body.adFree); assert.strictEqual(r.body.months, 12);
    r = await run({ u: 'btc:123-' + since });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.user, 'btc:123-' + since);
    r = await run({ btctx: 'c1'.padEnd(64, '0') });
    assert.strictEqual(r.code, 200); assert.ok(r.body.adFree);
    r = await run({ btcrate: '1' });
    assert.strictEqual(r.code, 200); assert.strictEqual(r.body.usd, 60000); assert.strictEqual(r.body.address, BA); assert.strictEqual(r.body.feeUsd, 0.17);
    r = await run({ btc: '1000', since: String(since) });
    assert.strictEqual(r.code, 400);
    r = await run({ btctx: 'nothex' });
    assert.strictEqual(r.code, 400);
  });
  await t('btc: older pages are read until 400 days back', async () => {
    const first = []; for (let i = 0; i < 25; i++) first.push(btx('p' + i, 1000, Date.now() - (i + 1) * DAY));
    const lastId = first[24].txid;
    const calls = fakeBtc(first, { [lastId]: [btx('old', 21005, Date.now() - 30 * DAY)] });
    const txs = await P.fetchBtcTx(global.fetch, Date.now());
    assert.strictEqual(txs.length, 26); assert.ok(calls.some((u) => /txs\/chain\//.test(u)));
  });
  await t('btc handler: explorers down -> 502', async () => {
    P._resetBtcCache();
    global.fetch = async () => { throw new Error('down'); };
    const r = await run({ btc: '5', since: String(Math.floor(Date.now() / 1000) - 100) });
    assert.strictEqual(r.code, 502);
  });
  global.fetch = realFetch;

  // the inline guard that add_adfree_guard.py puts into every AdSense loader
  await t('inline guard skips AdSense only while paid and not switched off', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'tool_page_template.html'), 'utf8');
    const m = src.match(/<script>\s*(\(function \(\) \{\n\s*\/\* MES-ADFREE[\s\S]*?\}\)\(\);)\s*<\/script>/);
    assert.ok(m, 'guarded loader found in tool_page_template.html');
    function sim(stored) {
      const added = [], classes = [], timers = [];
      const ctx = {
        localStorage: { getItem: () => stored }, Date,
        document: { createElement: () => ({}), head: { appendChild: (s) => added.push(s) }, documentElement: { classList: { add: (c) => classes.push(c) } } },
        addEventListener() {}, removeEventListener() {}, setTimeout: (f) => timers.push(f),
      };
      new Function(...Object.keys(ctx), m[1])(...Object.values(ctx));
      timers.forEach((f) => f());
      return { loaded: added.length > 0, adfree: classes.includes('mes-adfree') };
    }
    assert.deepStrictEqual(sim(null), { loaded: true, adfree: false });
    assert.deepStrictEqual(sim(JSON.stringify({ user: 'bob', until: Date.now() + DAY })), { loaded: false, adfree: true });
    assert.deepStrictEqual(sim(JSON.stringify({ user: 'bob', until: Date.now() - DAY })), { loaded: true, adfree: false });
    assert.deepStrictEqual(sim(JSON.stringify({ user: 'bob', until: Date.now() + DAY, off: true })), { loaded: true, adfree: false });
    assert.deepStrictEqual(sim('{broken'), { loaded: true, adfree: false });
  });

  console.log(pass + ' premium tests passed' + (process.exitCode ? ' (with failures)' : ''));
})();
