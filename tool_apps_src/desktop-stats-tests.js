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
  const redis = async (cmds) => cmds.map(([op, ...a]) => { if (op === 'SET') { db[a[0]] = a[1]; return { result: 'OK' }; } return { result: a.map((k) => db[k] || null) }; });
  const ok = async () => ({ ok: true, json: async () => list });
  const d = await X.build(Date.parse('2026-12-24T12:00:00Z'), { fetch: ok, redis });
  assert.deepStrictEqual(d.apps[0].h, [['2026-12-16', 10], ['2026-12-24', 42]]);
  assert.strictEqual(d.apps[0].d7.n, 32); assert.strictEqual(d.apps[1].d7, null);
  assert.deepStrictEqual(JSON.parse(db['desk:day:2026-12-24']).gallery, { m: 2, i: 0, w: 3 });
  await assert.rejects(X.build(Date.now(), { fetch: async () => ({ ok: false, status: 403 }), redis }), /403/);
  assert.ok(X.sample(Date.now()).sample);
  console.log('desktop-stats tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
