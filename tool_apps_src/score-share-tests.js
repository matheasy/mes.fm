// Tests for mes.fm/main_js/score-share.js (MESScoreShare: the "Share my score" window of the games). Nothing is sent anywhere:
// the container answers and the real snap are recorded in score-share-fixtures/hive.json, wallet + picture host are stand-ins.
// Run: node tool_apps_src/score-share-tests.js      (LIVE=1 also looks up today's containers on a Hive node, read only)
const assert = require('assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'mes.fm/main_js/score-share.js'));
const HIVE = require(path.join(ROOT, 'mes.fm/main_js/hive.js'));
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'score-share-fixtures/hive.json'), 'utf8'));
let pass = 0;
async function t(name, fn) { try { await fn(); pass++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } }
const O = { game: 'free-kick', name: 'MES Free Kicks', url: 'https://mes.fm/free-kick?mode=P', tag: 'freekick', text: 'I won 5–3!', title: '5–3' };
const IMG = 'https://images.hive.blog/DQmbZ9DXMgFEqUHeu2Uw6p6JeFhUeTW1RzCmM5QXfj66TT7/mes-free-kick-result.jpg';

(async () => {
  await t('permlink: legal on Hive, new every millisecond', () => {
    assert.strictEqual(S.permlink('free-kick', 1797898000000), 'mes-free-kick-' + (1797898000000).toString(36));
    assert.notStrictEqual(S.permlink('blocks', 1), S.permlink('blocks', 2));
    for (const g of ['blocks', 'Hover Racer!!', '', '---', 'x'.repeat(300)]) assert.ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(S.permlink(g)) && S.permlink(g).length <= 255, S.permlink(g));
  });
  await t('text, body and tags', () => {
    const txt = S.defaultText(O);
    assert.strictEqual(txt, 'I won 5–3! Can you do better?\nhttps://mes.fm/free-kick?mode=P');
    const b = S.bodyFor(O, '  ' + txt + ' \n', IMG);
    assert.strictEqual(b, '![MES Free Kicks result](' + IMG + ')\n\n' + txt + '\n\n#freekick #mesfm #hivegaming');
    assert.ok(!/!\[/.test(S.bodyFor(O, txt, '')), 'no picture markdown without a picture');
    assert.deepStrictEqual(S.tagsFor({ game: 'hover-racer' }), ['hoverracer', 'mesfm', 'hivegaming']);
    assert.ok(HIVE.render(b).includes('<img'), 'our own Hive renderer shows the picture');
  });
  await t('metadata: app, tags with the place first, image and links as lists like PeakD writes them', () => {
    const m = S.metaFor(O, 'snaps', S.defaultText(O), IMG);
    assert.deepStrictEqual(m, { app: 'mes.fm/1', format: 'markdown', tags: ['snaps', 'freekick', 'mesfm', 'hivegaming'], image: [IMG], links: ['https://mes.fm/free-kick?mode=P'], mesfm: { type: 'game_share', game: 'free-kick' } });
    assert.strictEqual(m.app, HIVE.APP);
    assert.strictEqual(S.metaFor(O, 'threads', '', '').tags[0], 'leofinance'); assert.strictEqual(S.metaFor(O, 'waves', '', '').tags[0], 'waves');
    assert.ok(!('image' in S.metaFor(O, 'snaps', 'x', '')) && !('links' in S.metaFor(O, 'snaps', 'x', '')));
    m.tags.forEach((x) => assert.ok(/^[a-z][a-z0-9-]{1,23}$/.test(x)));
  });
  await t('container lookup: the newest open one of each place, from recorded answers', async () => {
    for (const d of Object.keys(S.DEST)) {
      const list = FX.containers[d], want = list.slice().sort((a, b) => (a.created < b.created ? 1 : -1))[0];
      let asked = null;
      const c = await S.findContainer(d, (m, p) => { asked = [m, p]; return Promise.resolve(list.slice().reverse()); });
      assert.deepStrictEqual(asked, ['bridge.get_account_posts', { sort: 'posts', account: S.DEST[d].account, limit: 5 }]);
      assert.strictEqual(c.permlink, want.permlink); assert.strictEqual(c.author, S.DEST[d].account);
    }
  });
  await t('container lookup: skips paid-out posts, reblogs, replies and other posts of the account', async () => {
    const ok = { author: 'peak.snaps', permlink: 'snap-container-1797000000', created: '2026-12-11T00:00:00', depth: 0, is_paidout: false };
    const later = { created: '2026-12-25T00:00:00' };
    const bad = [{ ...ok, ...later, is_paidout: true }, { ...ok, ...later, author: 'someone' }, { ...ok, ...later, depth: 1, parent_author: 'x' }, { ...ok, ...later, permlink: 'our-news' }, null];
    assert.strictEqual(S.pickContainer('snaps', bad.concat(ok)).created, ok.created);
    assert.strictEqual(S.pickContainer('snaps', bad), null);
    await assert.rejects(S.findContainer('snaps', () => Promise.resolve([])), /No open Snaps container/);
    await assert.rejects(S.findContainer('snaps', () => Promise.reject(new Error('No Hive node answered'))), /No Hive node/);
  });
  await t('the operation has the same shape as a real snap on chain', () => {
    const c = S.pickContainer('snaps', FX.containers.snaps), txt = S.defaultText(O);
    const op = S.commentOp({ container: c, author: 'mes', permlink: S.permlink('free-kick'), body: S.bodyFor(O, txt, IMG), meta: S.metaFor(O, 'snaps', txt, IMG) });
    const real = FX.snapOp;
    assert.strictEqual(op[0], real[0]);
    assert.deepStrictEqual(Object.keys(op[1]).sort(), Object.keys(real[1]).sort());
    for (const k of Object.keys(real[1])) assert.strictEqual(typeof op[1][k], typeof real[1][k], k);
    assert.strictEqual(op[1].parent_author, real[1].parent_author); assert.strictEqual(op[1].title, real[1].title);
    assert.ok(S.DEST.snaps.re.test(real[1].parent_permlink) && S.DEST.snaps.re.test(op[1].parent_permlink));
    const m = JSON.parse(op[1].json_metadata), r = JSON.parse(real[1].json_metadata);
    assert.ok(typeof m.app === typeof r.app && Array.isArray(m.tags) && Array.isArray(r.tags));
    assert.ok(real[1].body.startsWith('![') && op[1].body.startsWith('!['));
    assert.ok(Buffer.byteLength(JSON.stringify(op)) < 8192, 'fits a custom Keychain request easily');
  });
  await t('HiveAuth builds the identical operation from the requestPost arguments', () => {
    const c = { author: 'peak.snaps', permlink: 'snap-container-1' }, op = S.commentOp({ container: c, author: 'mes', permlink: 'p', body: 'b', meta: { a: 1 } });
    const o = op[1], has = HIVE.hiveAuth.ops.post(o.author, o.title, o.body, o.parent_permlink, o.parent_author, o.json_metadata, o.permlink, '');
    assert.deepStrictEqual(has, [op]);
  });

  const seen = [];
  const kc = {
    requestSignBuffer(a, m, k, cb) { seen.push(['sign', a, m, k]); cb({ success: true, result: 'ab'.repeat(65) }); },
    requestPost(...a) { const cb = a.pop(); seen.push(['post', a]); cb({ success: true, result: { id: 'x' } }); }
  };
  const env = (k, fetch) => ({ hive: { keychain: () => Promise.resolve(k), kcError: HIVE.kcError }, fetch });
  await t('picture upload: signs ImageSigningChallenge + sha256 as Buffer JSON, posts the file to /cs/', async () => {
    const bytes = crypto.randomBytes(150000), blob = new Blob([bytes], { type: 'image/jpeg' }); let req = null;
    const url = await S.upload(env(kc, (u, o) => { req = [u, o]; return Promise.resolve({ json: () => Promise.resolve({ url: IMG }) }); }), 'mes', blob, 'r.jpg');
    assert.strictEqual(url, IMG);
    const [, acc, msg, key] = seen.pop(), o = JSON.parse(msg);
    assert.strictEqual(acc, 'mes'); assert.strictEqual(key, 'Posting'); assert.strictEqual(o.type, 'Buffer');
    assert.ok(Buffer.from(o.data).equals(Buffer.concat([Buffer.from('ImageSigningChallenge'), crypto.createHash('sha256').update(bytes).digest()])));
    assert.ok(msg.length < 1000, 'far below the 256 KB limit of Keychain 4');
    assert.strictEqual(req[0], 'https://images.hive.blog/cs/mes/' + 'ab'.repeat(65)); assert.strictEqual(req[1].method, 'POST');
    const f = req[1].body.get('file'); assert.strictEqual(f.name, 'r.jpg'); assert.strictEqual(f.size, bytes.length);
  });
  await t('picture upload: refusals and odd answers are errors, never a link', async () => {
    const blob = new Blob(['x']), ans = (j) => () => Promise.resolve({ json: () => Promise.resolve(j) });
    await assert.rejects(S.upload(env(kc, ans({ error: { name: 'qouta_exceeded' } })), 'mes', blob, 'r'), /too many pictures/);
    await assert.rejects(S.upload(env(kc, ans({ error: { name: 'deplorable' } })), 'mes', blob, 'r'), /reputation/);
    await assert.rejects(S.upload(env(kc, ans({ url: 'https://evil.example/x.jpg' })), 'mes', blob, 'r'), /picture host/);
    await assert.rejects(S.upload(env(kc, ans({ url: 'https://images.hive.blog/D1/a)b.jpg' })), 'mes', blob, 'r'), /picture host/);
    await assert.rejects(S.upload(env(kc, () => Promise.reject(new Error('offline'))), 'mes', blob, 'r'), /did not answer/);
    const no = { requestSignBuffer: (a, m, k, cb) => cb({ success: false, error: 'user_cancel', message: 'Request was canceled by the user.' }) };
    await assert.rejects(S.upload(env(no, () => { throw new Error('must not upload'); }), 'mes', blob, 'r'), /canceled/);
    await assert.rejects(S.upload(env(null), 'mes', blob, 'r'), /not installed/);
  });
  await t('post: one requestPost with the arguments in Keychain order; a refusal rejects', async () => {
    const a = { container: { author: 'peak.snaps', permlink: 'snap-container-5' }, author: 'mes', permlink: 'mes-x-1', body: 'hello', meta: { app: 'mes.fm/1' } };
    seen.length = 0;
    const op = await S.send(env(kc), a);
    assert.deepStrictEqual(seen, [['post', ['mes', '', 'hello', 'snap-container-5', 'peak.snaps', '{"app":"mes.fm/1"}', 'mes-x-1', '']]]);
    assert.strictEqual(op.permlink, 'mes-x-1');
    const no = { requestPost: (...x) => x.pop()({ success: false, error: 'user_cancel', message: 'Request was canceled by the user.' }) };
    await assert.rejects(S.send(env(no), a), /canceled/);
  });
  await t('links to the finished post', () => {
    assert.strictEqual(S.DEST.snaps.link('mes', 'p'), 'https://peakd.com/@mes/p');
    assert.strictEqual(S.DEST.threads.link('mes', 'p'), 'https://inleo.io/threads/view/mes/p');
    assert.strictEqual(S.DEST.waves.link('mes', 'p'), 'https://ecency.com/@mes/p');
  });
  await t('every game: button wired, script loaded before the game, no post without the window', () => {
    const G = { blocks: 0, solitaire: 0, 'spider-solitaire': 'solitaire', minesweeper: 0, 'free-kick': 0, 'hover-racer': 0, 'bubble-burst': 0, billiards: 0, '8-ball': 'billiards', '9-ball': 'billiards', snooker: 'billiards', chess: 0, 'connect-four': 0, droplet: 0, landsnip: 0 };
    for (const g of Object.keys(G)) {
      const src = G[g] || g, js = fs.readFileSync(path.join(ROOT, 'mes.fm', src, 'js', src + '.js'), 'utf8'), html = fs.readFileSync(path.join(ROOT, 'mes.fm', g, 'index.html'), 'utf8');
      assert.ok(js.includes('MESScoreShare.open({') || js.includes('MESScoreShare.open(o)'), g + ': no call');
      const a = html.indexOf('/main_js/hive.js'), b = html.indexOf('/main_js/score-share.js'), c = html.indexOf('/' + src + '/js/' + src + '.js');
      assert.ok(a > 0 && a < b && b < c, g + ': script order');
    }
  });
  await t('wrapLines', () => assert.deepStrictEqual(S.wrapLines((x) => x.length, 'aa bb cc dddddd', 5), ['aa bb', 'cc', 'dddddd']));
  if (process.env.LIVE) await t('LIVE: every place has an open container right now', async () => { for (const d of Object.keys(S.DEST)) console.log(' ', d, (await S.findContainer(d, HIVE.call)).permlink); });
  console.log(pass + ' tests passed' + (process.exitCode ? ', some FAILED' : ''));
  process.exit();
})();
