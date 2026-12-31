// Aggregator for mes.fm/world-war-odds (MES World War Odds). Neutral and informational: the markets' own prices, no forecast of ours.
//
// GET /api/world-war -> { v:1, generated, ms, sources: { poly: { ok, data | error, ms } } }
// Keyless public source only; the client sends no input (the query string is ignored). Edge-cached: s-maxage=600, stale-while-revalidate=3600.
//
//   poly   gamma-api.polymarket.com /events for a few tags + /public-search for "world war" / "nuclear" / "military clash" / "invade",
//          parsed by _signals-lib.js (MESSig.parsePolymarket, dated answers kept in date order) and kept by _ww-lib.js (MESWW.pick).
// Kalshi is not asked: its whole series list had no world-war, nuclear-use, NATO-Russia or Taiwan question (checked 2026-12-11, MESWW.KALSHI_CHECKED).
// _signals-lib.js and _ww-lib.js are byte-identical copies of tool_apps_src/signals/lib.js and tool_apps_src/world-war-odds/lib.js.
const L = require('./_signals-lib.js');
const W = require('./_ww-lib.js');

const UA = 'mes.fm-world-war/1.0 (+https://mes.fm/world-war-odds)';
async function json(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'timed out' : String(e.message || e).slice(0, 120));
  } finally { clearTimeout(t); }
}

const TAGS = ['geopolitics', 'world-war-3', 'nuclear', 'russia', 'nato', 'china', 'taiwan', 'north-korea', 'middle-east', 'cuba'];
const SEARCH = ['world war', 'nuclear weapon', 'military clash', 'invade', 'cuba'];

const JOBS = {
  poly: async () => {
    const reqs = TAGS.map((t) => json('https://gamma-api.polymarket.com/events?closed=false&active=true&tag_slug=' + t + '&order=volume24hr&ascending=false&limit=40'))
      .concat(SEARCH.map((q) => json('https://gamma-api.polymarket.com/public-search?q=' + encodeURIComponent(q) + '&events_status=active&limit_per_type=30').then((j) => (j && j.events) || [])));
    const got = await Promise.allSettled(reqs);
    const lists = got.filter((g) => g.status === 'fulfilled').map((g) => L.parsePolymarket(g.value, 'World war', { dated: true, keepLow: true }));
    if (!lists.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).slice(0, 3).join('; ') || 'no answer');
    return W.pick(lists).slice(0, 60);
  },
};

async function collect() {
  const t0 = Date.now(), sources = {};
  await Promise.all(Object.keys(JOBS).map(async (n) => {
    const t = Date.now();
    try { sources[n] = { ok: true, data: await JOBS[n](), ms: Date.now() - t }; }
    catch (e) { sources[n] = { ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t }; }
  }));
  return { v: 1, generated: new Date().toISOString(), ms: Date.now() - t0, sources };
}

module.exports = async (req, res) => {
  try {
    const out = await collect(), ok = Object.values(out.sources).some((s) => s.ok);
    res.setHeader('Cache-Control', ok ? 'public, s-maxage=600, stale-while-revalidate=3600' : 'no-store');
    res.status(ok ? 200 : 502).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'world-war failed' });
  }
};
module.exports.collect = collect;
module.exports.JOBS = JOBS;

// node mes.fm/api/world-war.js --write -> refreshes mes.fm/world-war-odds/data/sample.json (local previews and ?mock=1); --live prints what came back
if (require.main === module && (process.argv.includes('--write') || process.argv.includes('--live'))) {
  collect().then((o) => {
    if (process.argv.includes('--write')) { const p = require('path'), fs = require('fs'), d = p.join(__dirname, '..', 'world-war-odds', 'data'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(p.join(d, 'sample.json'), JSON.stringify(o)); }
    Object.entries(o.sources).forEach(([k, s]) => {
      console.log(k, s.ok ? 'ok ' + s.data.length + ' markets' : 'FAIL ' + s.error, s.ms + 'ms');
      if (s.ok) s.data.forEach((m) => { const h = W.headline(m); console.log('  ', m.grp.padEnd(8), (h ? h.p + '%' : '-').padStart(6), m.title.slice(0, 80), h && !m.binary ? '[' + h.label + ']' : ''); });
    });
  });
}
