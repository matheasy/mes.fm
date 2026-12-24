// Tests for mes.fm/api/ext-stats.js (Chrome Web Store numbers of the MES extensions). Run: node tool_apps_src/ext-stats-tests.js
const assert = require('assert');
const X = require('../mes.fm/api/ext-stats.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const ID = 'fpdnhbocnnbemelcpkehmggljainbjbh', ID2 = 'jieldgnjgpjaiamampdceoaifblkehhk';
// snippets copied from the real store pages (2026-11-28)
const page1 = '<a class="gqpEIe" href="./category/extensions/accessibility">Accessibility</a>30 users</div>' +
  '<div class="QDHp8e">Version</div><div class="nBZElf">1.12.0</div></li><li class="MqICNe uBIrad"><div class="QDHp8e">Updated</div><div>November 13, 2026</div></li>' +
  '["' + ID + '","https://lh3.googleusercontent.com/x","MES Read Aloud",5,1,"https://lh3.googleusercontent.com/y"]' +
  '<span aria-label="Average rating 4.5 out of 5 stars.">4.5</span>';
const page2 = '<span class="PmmSTd">No ratings</span>Tools</a>5 users</div><div class="QDHp8e">Version</div><div class="nBZElf">1.1.1</div>' +
  '<div class="QDHp8e">Updated</div><div>November 9, 2026</div>["' + ID2 + '","https://lh3/z","MES Site Rank",null,null]';
let p = X.parse(page1, ID);
ok(p.users === 30 && p.rating === 5 && p.ratings === 1 && p.version === '1.12.0' && p.updated === '2026-11-13' && p.name === 'MES Read Aloud', 'page 1');
p = X.parse(page2, ID2);
ok(p.users === 5 && p.rating === null && p.ratings === 0 && p.version === '1.1.1' && p.updated === '2026-11-09', 'page 2, no ratings');
ok(X.parse(page1.replace('30 users', '10,000+ users'), ID).users === 10000 && X.parse(page1.replace('30 users', '10,000+ users'), ID).usersPlus, 'thousands +');
// markup since about 2026-12-10: the number and the word in neighbouring spans
const page3 = page1.replace('30 users', '<span class="MH16jb">1,240</span><span class="OPaHCf">users</span>');
ok(X.parse(page3, ID).users === 1240 && !X.parse(page3, ID).usersPlus, 'number and "users" in two spans');
ok(X.parse(page1.replace('30 users', '<span class="a">1</span> <span>user</span>'), ID).users === 1, 'one user, two spans');
ok(X.parse(page1.replace('30 users', ''), ID).users === null, 'no user count on the page');
ok(X.parse(page1, ID2) === null, 'wrong page');
ok(X.parse('<html>' + ID + '</html>', ID) === null, 'nothing found');
const L = X.listed({ a: 'https://chromewebstore.google.com/detail/mes-a/' + ID, b: '', c: 'https://evil.example/detail/x/' + ID2, _note: 'x' });
ok(L.length === 1 && L[0].slug === 'a' && L[0].id === ID, 'listed');
const h = [['2026-11-10', 10], ['2026-11-15', 14], ['2026-11-20', 20], ['2026-11-28', 30]];
let c = X.change(h, '2026-11-28', 7);
ok(c.n === 10 && c.since === '2026-11-20' && c.full, '7 day change');
c = X.change(h, '2026-11-28', 30);
ok(c.n === 20 && c.since === '2026-11-10' && !c.full, 'not enough history');
ok(X.change([['2026-11-28', 3]], '2026-11-28', 7) === null, 'one day');
// build with a mocked store and no Redis
(async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  const store = { 'read-aloud': 'https://chromewebstore.google.com/detail/mes-read-aloud/' + ID, 'site-traffic': 'https://chromewebstore.google.com/detail/mes-site-rank/' + ID2 };
  const fetchFn = async (u) => u.indexOf(ID2) > 0 ? { ok: false, status: 500 } : { ok: true, text: async () => page1 };
  const d = await X.build(Date.parse('2026-11-28T12:00:00Z'), { store, fetch: fetchFn });
  ok(d.exts.length === 2 && d.exts[0].ok && d.exts[0].users === 30 && !d.exts[1].ok && /500/.test(d.exts[1].error), 'build: one failure only marks that one');
  ok(!d.history, 'no redis = no history');
  // the store page answers without a user count: the last known one is shown with its day, and the snapshot stays honest (null)
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const realFetch = global.fetch; let saved = null;
  global.fetch = async (u, o) => { const cmds = JSON.parse(o.body); return { ok: true, json: async () => cmds.map(([op, ...a]) => { if (op === 'SET') { saved = JSON.parse(a[1]); return { result: 'OK' }; } return { result: a.map((k) => k === 'ext:day:2026-12-09' ? JSON.stringify({ 'read-aloud': { u: 38, n: 1, r: 5 } }) : k === 'ext:day:2026-12-10' ? JSON.stringify({ 'read-aloud': { u: null, n: 1, r: 5 } }) : null) }; }) }; };
  const g = await X.build(Date.parse('2026-12-20T12:00:00Z'), { store: { 'read-aloud': store['read-aloud'] }, fetch: async () => ({ ok: true, text: async () => page1.replace('30 users', '') }) });
  global.fetch = realFetch; delete process.env.UPSTASH_REDIS_REST_URL;
  ok(g.exts[0].ok && g.exts[0].users === 38 && g.exts[0].usersDay === '2026-12-09' && saved['read-aloud'].u === null, 'last known users with their day');
  console.log('ext-stats tests passed:', n);
})().catch((e) => { console.error(e); process.exit(1); });
