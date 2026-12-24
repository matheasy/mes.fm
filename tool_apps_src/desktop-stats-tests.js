// Tests for mes.fm/api/desktop-stats.js (GitHub download counts of the MES desktop apps). Run: node tool_apps_src/desktop-stats-tests.js
const assert = require('assert');
const X = require('../mes.fm/api/desktop-stats.js');
const rel = (tag, day, a, extra) => Object.assign({ tag_name: tag, published_at: day + 'T01:00:00Z', html_url: 'https://github.com/x/' + tag, assets: a.map(([name, download_count]) => ({ name, download_count })) }, extra);
const list = [
  rel('gallery-v1.0.0', '2026-12-22', [['MES-Gallery-1.0.0-mac-arm64.dmg', 2], ['MES-Gallery-Setup-1.0.0.exe', 3]]),
  rel('screenshot-v1.0.1', '2026-12-23', [['MES-Screenshot-1.0.1-mac-arm64.dmg', 1], ['MES-Screenshot-1.0.1-mac-x64.dmg', 1], ['MES-Screenshot-Setup-1.0.1.exe', 1], ['latest-mac.yml', 90], ['x.exe.blockmap', 50]]),
  rel('screenshot-v1.0.0', '2026-12-16', [['MES-Screenshot-1.0.0-mac-arm64.dmg', 12], ['MES-Screenshot-1.0.0-mac-x64.dmg', 13], ['MES-Screenshot-Setup-1.0.0.exe', 14]]),
  rel('screenshot-v2.0.0', '2026-12-24', [['a.exe', 9]], { draft: true }), rel('notes', '2026-12-01', [['a.exe', 9]]), rel('empty-v1.0', '2026-12-01', [['readme.txt', 9]]),
];
assert.deepStrictEqual(['a-mac-arm64.dmg', 'a-mac-x64.dmg', 'A-Setup.exe', 'a.dmg.blockmap', 'latest.yml'].map(X.platformOf), ['m', 'i', 'w', null, null]);
const p = X.parse(list);
assert.deepStrictEqual(p.map((a) => a.slug), ['screenshot', 'gallery']);
assert.deepStrictEqual([p[0].version, p[0].m, p[0].i, p[0].w, p[0].total, p[0].versions.length, p[0].first], ['1.0.1', 13, 14, 15, 42, 2, '2026-12-16']);
assert.deepStrictEqual(X.parse({ message: 'rate limited' }), []);
(async () => {
  const db = { 'desk:day:2026-12-16': JSON.stringify({ screenshot: { m: 4, i: 3, w: 3 } }) };
  const redis = async (cmds) => cmds.map(([op, ...a]) => { if (op === 'SET') { db[a[0]] = a[1]; return { result: 'OK' }; } if (op === 'HSETNX') { const h = db[a[0]] = db[a[0]] || {}; if (!(a[1] in h)) h[a[1]] = a[2]; return { result: 1 }; } if (op === 'HGETALL') return { result: Object.entries(db[a[0]] || {}).flat() }; return { result: a.map((k) => db[k] || null) }; });
  const ok = async () => ({ ok: true, json: async () => list });
  const d = await X.build(Date.parse('2026-12-24T12:00:00Z'), { fetch: ok, redis });
  assert.deepStrictEqual(d.apps[0].h, [['2026-12-16', 10], ['2026-12-24', 42]]);
  assert.strictEqual(d.apps[0].d7.n, 32); assert.strictEqual(d.apps[1].d7, null);
  assert.deepStrictEqual(JSON.parse(db['desk:day:2026-12-24']).gallery, { m: 2, i: 0, w: 3 });
  await assert.rejects(X.build(Date.now(), { fetch: async () => ({ ok: false, status: 403 }), redis }), /403/);
  // presses of our own buttons
  assert.deepStrictEqual([d.pressSince, d.apps[0].press.total, d.apps[0].press.h], ['2026-12-24', 0, [['2026-12-24', 0]]]);
  Object.assign(db['desk:press'], { '2026-12-24|screenshot-mac': '2', '2026-12-26|screenshot-mac-intel': '1', '2026-12-26|gallery-windows': '3', '2026-12-26|evil-windows': '9', junk: '5' });
  const e = await X.build(Date.parse('2026-12-27T12:00:00Z'), { fetch: ok, redis });
  assert.strictEqual(e.pressSince, '2026-12-24');
  assert.deepStrictEqual(e.apps[0].press, { m: 2, i: 1, w: 0, total: 3, h: [['2026-12-24', 2], ['2026-12-25', 2], ['2026-12-26', 3], ['2026-12-27', 3]] });
  assert.deepStrictEqual([e.apps[1].press.w, e.apps[1].press.total], [3, 3]);
  assert.deepStrictEqual(['pdf-mac', 'pdf-mac-intel', 'gallery-windows', 'pdf-linux', 'nope-mac', 'constructor-mac', '', null].map((v) => { const f = X.pressFile(v); return f && f.slug + f.p; }), ['pdfm', 'pdfi', 'galleryw', null, null, null, null, null]);
  // every /download/ short link of the site is a file the counter knows
  const rules = require('../mes.fm/vercel.json').redirects.map((r) => r.source).filter((s) => s.startsWith('/download/'));
  assert.ok(rules.length >= 9); rules.forEach((s) => assert.ok(X.pressFile(s.slice(10)), s + ' is not known to desktop-stats.js (add the app to NAMES)'));
  // api/track.js: a press is one counter, never a page view; unknown names and other sites are refused
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const track = require('../mes.fm/api/track.js'), realFetch = global.fetch; let sent = [];
  global.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; };
  const post = async (body, ua) => { sent = []; let code = 0; const res = { setHeader() {}, status(c) { code = c; return res; }, end() {}, json() {} }; await track({ method: 'POST', headers: { 'user-agent': ua || 'Mozilla/5.0 (Macintosh) Chrome/131' }, body: Object.assign({ site: 'mes.fm', path: '/desktop-apps' }, body) }, res); return [code, sent]; };
  let r = await post({ dl: 'pdf-mac-intel' });
  assert.strictEqual(r[0], 204); assert.deepStrictEqual(r[1], [[['HINCRBY', 'desk:press', new Date().toISOString().slice(0, 10) + '|pdf-mac-intel', '1']]]);
  assert.deepStrictEqual(await post({ dl: 'x-mac' }), [400, []]);
  assert.deepStrictEqual(await post({ dl: 'pdf-mac', site: 'www.alpinewestcreative.com' }), [400, []]);
  assert.deepStrictEqual(await post({ dl: 'pdf-mac' }, 'Googlebot'), [204, []]);
  r = await post({}); assert.ok(r[0] === 204 && r[1][0].length > 15 && !JSON.stringify(r[1]).includes('desk:press'), 'a page view is counted as before');
  global.fetch = realFetch;
  assert.ok(X.sample(Date.now()).sample);
  console.log('desktop-stats tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
