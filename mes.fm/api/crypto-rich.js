// The biggest holders for mes.fm/crypto-explorer's leaderboards. Informational only, not advice.
//
// GET /api/crypto-rich?b=hive:HIVE              -> { v:1, b, cur, at, src:{n,u}, supply, staked, total, rows:[[account, amount, label, locked]], note }
// GET /api/crypto-rich?b=xrp:RLUSD-HEX.rMxC...  -> the same for a token of the XRP Ledger (currency code + maker)
// GET /api/crypto-rich?tokens=1                 -> { v:1, at, tokens:[[id, code, maker's name, holders]] } = the tokens XRPSCAN lists
//
// Free public sources without a key, each checked with a live request on 2026-12-29:
//   xrp        XRPSCAN /balances (10,000 accounts, balance + escrow, names), /token/<id>/holders, /tokens; coins in existence from an XRP Ledger server
//   hive       Hive's own balance API (api.hive.blog/balance-api/top-holders)
//   steem      SteemWorld's data service (sds.steemworld.org), 200 balances compared with api.steemit.com: no difference
//   pixa       every account of the chain (800 on that day), read from a Pixa server
//   btc, ltc   the first 48 KB of Blockchair's daily address dump, which is sorted by balance. Free use is one download at a time (else HTTP 402)
//   blurt      none: see NOBOARD in the lib
// Nothing old or made up is ever sent: a source that fails gives an error. The edge cache keeps the number of questions low.
// _crypto-lib.js = a byte-identical copy of tool_apps_src/crypto-explorer/lib.js.
const zlib = require('zlib');
const X = require('./_crypto-lib.js');

const UA = 'mes.fm-explorer/1.0 (+https://mes.fm/crypto-explorer)';
const SCAN = 'https://api.xrpscan.com/api/v1';
const HOUR = 3600;

async function ask(url, opt) {
  opt = opt || {};
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), opt.ms || 12000);
  try {
    const r = await fetch(url, { method: opt.body ? 'POST' : 'GET', body: opt.body ? JSON.stringify(opt.body) : undefined, signal: ctl.signal,
      headers: Object.assign({ 'user-agent': UA, accept: '*/*' }, opt.body ? { 'content-type': 'application/json' } : {}, opt.headers || {}) });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return opt.raw ? { buf: Buffer.from(await r.arrayBuffer()), status: r.status, date: r.headers.get('last-modified') } : await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('timed out');
    throw e;
  } finally { clearTimeout(t); }
}
async function first(list, fn) { let err; for (const u of list) { try { return await fn(u); } catch (e) { err = e; } } throw err; }

const RPC = {
  hive: ['https://api.hive.blog', 'https://api.deathwing.me', 'https://hive-api.arcange.eu'],
  steem: ['https://api.steemit.com', 'https://api.justyy.com'],
  pixa: ['https://api.pixagram.com', 'https://merlion.surf', 'https://pixa-dubai.xyz', 'https://boitata.quest'],
};
const rpc = (c, method, params, list, ms) => first(list || RPC[c], async (u) => {
  const j = await ask(u, { ms, body: { jsonrpc: '2.0', id: 1, method, params } });
  if (j.error || j.result == null) throw new Error('server error');
  return j.result;
});
/* coins in existence and coins staked, from the chain itself */
async function supply(c) {
  const g = await rpc(c, 'condenser_api.get_dynamic_global_properties', []), n = (re) => { const k = Object.keys(g).find((x) => re.test(x)); return parseFloat(g[k]); };
  const staked = n(/^total_vesting_fund_/), vests = parseFloat(g.total_vesting_shares);
  return { coin: parseFloat(g.current_supply), dollar: n(/^current_(hbd|sbd|pxs)_supply$/), staked, hp: staked / vests };
}
const pick = (s, kind) => (kind === 'coin' ? { supply: s.coin, staked: s.staked } : kind === 'dollar' ? { supply: s.dollar, staked: 0 } : { supply: s.staked, staked: 0 });
const KIND = { HIVE: 'coin', STEEM: 'coin', PIXA: 'coin', HBD: 'dollar', SBD: 'dollar', PXS: 'dollar', HP: 'power', SP: 'power', PXP: 'power' };

async function hive(B) {
  const k = KIND[B.cur], q = k === 'power' ? 'coin-type=VESTS' : 'coin-type=' + B.cur + '&balance-type=total';
  const get = (p) => ask('https://api.hive.blog/balance-api/top-holders?' + q + '&page-size=500&page=' + p);
  const [s, a, b] = await Promise.all([supply('hive'), get(1), get(2)]);
  return Object.assign(pick(s, k), { rows: X.richHive({ holders_result: a.holders_result.concat(b.holders_result) }, 'hive', k === 'power' ? s.hp / 1e6 : 1 / 1e3), total: a.total_accounts,
    at: new Date().toISOString(), src: { n: "Hive's balance API", u: 'https://api.hive.blog/balance-api/' }, note: k === 'power' ? 'Own Hive Power. Power that is lent to others stays with its owner.' : 'Savings are counted too.', ttl: HOUR });
}
async function steem(B) {
  const k = KIND[B.cur], f = { coin: 'balance_steem', dollar: 'balance_sbd', power: 'vests_own' }[k];
  const [s, j] = await Promise.all([supply('steem'), ask('https://sds.steemworld.org/accounts_api/getAccountsSortedBy/' + f + '/DESC/null/name,' + f + '/1000')]);
  return Object.assign(pick(s, k), { rows: X.richSds(j, k === 'power' ? s.hp : 1), at: new Date().toISOString(), src: { n: 'SteemWorld data service', u: 'https://sds.steemworld.org/' },
    note: k === 'power' ? 'Own Steem Power. Power that is lent to others stays with its owner.' : 'Savings are not counted: this source sorts by the normal balance only.', ttl: HOUR });
}
/* The answer is about 7 MB for 800 accounts (profile texts and pictures come with it) and takes 7 to 12 seconds, so one reading serves all three
   Pixa boards for ten minutes, and vercel.json gives this function 60 seconds. */
let scan = null;
async function pixaAll() {
  const all = []; let start = '';
  for (let i = 0; i < 20; i++) {
    const L = (await rpc('pixa', 'database_api.list_accounts', { start, limit: 1000, order: 'by_name' }, ['https://boitata.quest', 'https://merlion.surf', 'https://api.pixagram.com'], 25000)).accounts;
    (start ? L.slice(1) : L).forEach((a) => all.push({ name: a.name, balance: a.balance, savings_balance: a.savings_balance, pxs_balance: a.pxs_balance, savings_pxs_balance: a.savings_pxs_balance, vesting_shares: a.vesting_shares }));
    if (L.length < 1000) return { all, t: Date.now() };
    start = L[L.length - 1].name;
  }
  throw new Error('too many accounts to read'); // half a list would give a wrong ranking
}
async function pixa(B) {
  if (!scan || Date.now() - scan.t > 6e5) { scan = { p: pixaAll(), t: Date.now() }; scan.p.catch(() => { scan = null; }); }
  const [s, { all, t }] = await Promise.all([supply('pixa'), scan.p]);
  const k = KIND[B.cur], rows = X.richPixa(all, B.cur, s.hp);
  return Object.assign(pick(s, k), { rows, total: all.length, at: new Date(t).toISOString(), src: { n: 'all accounts of the Pixa chain', u: 'https://api.pixagram.com' }, note: k === 'power' ? 'Own Pixa Power.' : 'Savings are counted too.', ttl: HOUR });
}
async function xrp(B) {
  if (B.token) {
    const [t, h, names] = await Promise.all([ask(SCAN + '/token/' + encodeURIComponent(B.token)), ask(SCAN + '/token/' + encodeURIComponent(B.token) + '/holders'), ask(SCAN + '/names/well-known').catch(() => [])]);
    if (!Array.isArray(h) || !(t.supply > 0)) throw new Error('unexpected answer');
    const by = Object.create(null); names.forEach((n) => { by[n.account] = n; });
    return { rows: X.richTok(h, by), supply: +t.supply, staked: 0, total: t.holders, maker: (t.IssuingAccount && t.IssuingAccount.name) || (t.meta && t.meta.issuer && t.meta.issuer.name) || '', at: new Date().toISOString(),
      src: { n: 'XRPSCAN', u: 'https://xrpscan.com/token/' + B.token }, note: 'Anybody can make a token with any name: compare the address of its maker.', ttl: HOUR };
  }
  const [L, led] = await Promise.all([ask(SCAN + '/balances', { ms: 20000 }), first(['https://xrplcluster.com/', 'https://s2.ripple.com:51234/'], (u) => ask(u, { body: { method: 'ledger', params: [{ ledger_index: 'validated' }] } }))]);
  return { rows: X.richXrp(L), supply: led.result.ledger.total_coins / 1e6, staked: 0, at: new Date().toISOString(), src: { n: 'XRPSCAN', u: 'https://xrpscan.com/balances' }, note: 'XRP locked in escrow is counted for the account that put it there.', ttl: HOUR };
}
async function coins(B) {
  const n = B.c === 'btc' ? 'bitcoin' : 'litecoin', url = 'https://gz.blockchair.com/' + n + '/addresses/blockchair_' + n + '_addresses_latest.tsv.gz';
  const get = () => ask(url, { raw: true, ms: 20000, headers: { range: 'bytes=0-49151' } });
  const tip = first(B.c === 'btc' ? ['https://mempool.space/api', 'https://blockstream.info/api'] : ['https://litecoinspace.org/api'], (u) => ask(u + '/blocks/tip/height'));
  tip.catch(() => {});
  const r = await get().catch(async (e) => { if (e.status !== 402) throw e; await new Promise((ok) => setTimeout(ok, 2500)); return get(); });
  if (r.status !== 206 || !r.date) throw new Error('unexpected answer');
  const text = zlib.gunzipSync(r.buf, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1');
  return { rows: X.richTsv(text, B.c), supply: X.mined(B.c, await tip), staked: 0, at: new Date(r.date).toISOString(), src: { n: "Blockchair's daily list of addresses", u: 'https://gz.blockchair.com/' + n + '/addresses/' },
    note: 'One owner can have many addresses, and an exchange keeps the coins of many people. The supply counts every coin made so far, lost ones too.', ttl: 6 * HOUR };
}
const READ = { hive, steem, pixa, xrp, btc: coins, ltc: coins };

async function collect(id) {
  const B = X.board(id); if (!B) return null;
  const d = await READ[B.c](B);
  if (!d.rows.length || !(d.supply > 0)) throw new Error('empty answer');
  return Object.assign({ v: 1, b: id, cur: B.cur }, d);
}
async function tokens() {
  const L = await ask(SCAN + '/tokens');
  return { v: 1, at: new Date().toISOString(), tokens: L.filter((t) => X.board('xrp:' + t.id)).map((t) => [t.id, X.curName(t.currency), String((t.IssuingAccount && t.IssuingAccount.name) || (t.meta && t.meta.issuer && t.meta.issuer.name) || '').slice(0, 60), t.holders || 0]).sort((a, b) => b[3] - a[3]) };
}

module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    const d = q.tokens ? await tokens() : await collect(String(q.b || ''));
    if (!d) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ error: 'There is no such leaderboard.' }); }
    const ttl = d.ttl || 6 * HOUR; delete d.ttl;
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=' + ttl + ', stale-while-revalidate=' + 6 * HOUR);
    return res.status(200).json(d);
  } catch (e) {
    console.error('crypto-rich', String(q.b || 'tokens').slice(0, 90), e && e.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'The source did not answer.' });
  }
};
module.exports.collect = collect;
module.exports.tokens = tokens;

// node mes.fm/api/crypto-rich.js            -> asks every source once and prints what came back
if (require.main === module) {
  const T = 'xrp:524C555344000000000000000000000000000000.rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De';
  (async () => {
    const all = Object.keys(X.BOARDS).concat(T), one = async (id) => {
      const t = Date.now();
      try { const d = await collect(id), s = d.rows.reduce((a, r) => a + r[1], 0) + d.staked; console.log(id.slice(0, 14).padEnd(15), d.rows.length, 'rows  supply', Math.round(d.supply), ' listed+staked', (100 * s / d.supply).toFixed(1) + '%', d.at, d.rows[0].join(' '), Date.now() - t + 'ms'); }
      catch (e) { console.log(id, 'FAIL', e.message); process.exitCode = 1; }
    };
    await Promise.all([...new Set(all.map((x) => x.split(':')[0].replace('ltc', 'btc')))].map(async (c) => { for (const id of all.filter((x) => x.split(':')[0].replace('ltc', 'btc') === c)) await one(id); }));
    console.log('tokens', (await tokens()).tokens.length);
  })();
}
