// MES Grade Calculator class boards (mes.fm/gradecalculator?board=<id>). Same Upstash Redis as api/poll.js; no new environment variable
// (GRADE_BOARD_ADMIN_KEY, >= 32 characters, optional: opens the review queue of reported boards).
//
// GET  ?id=<id>                                   -> {board, entries, stats, now}   (names left out on a "hide names" board)
// POST {act:"new", n, d, names:"show"|"hide"}     -> {id, key}   (key = the maker's key; only its SHA-256 is stored)
// POST {act:"post", id, vid, nm, g, t, fw, nd, ms, hp, hive?:{acct, sig}} -> {ok, e}   (one line per browser: vid = random 32-hex id,
//        stored only as a hash; posting again updates the line and adds the course grade to its history = the running tally)
// POST {act:"leave", id, vid}                     -> {ok}   (removes your own line)
// POST {act:"manage", id, key, do:"kick"|"close"|"open"|"edit"|"del", e?, n?, d?, names?}
// POST {act:"report", id, vid, r}                 -> {ok, hidden}   (REPORT_HIDE networks hide the board until it is reviewed)
// POST {act:"reported", admin}  /  {act:"mod", admin, id, do:"hide"|"unhide"|"del"}
//
// Hive (optional): the page asks Keychain to sign GB.hiveMessage(id, acct) with the posting key; the signature is checked here against the
// account's posting keys (api/ai.js hiveVerify, accounts read with api/premium.js rpc) and the line shows @acct with a check mark.
// Limits per salted IP hash: 10 new boards and 120 posts an hour, 30 reports, 60 lines per network per board (a whole class on one school
// network), 150 lines per board, >= 1.5 s on the page, honeypot hp. Slurs refused in names / titles / notes. Everything expires 400 days
// after the board's last change.
const crypto = require('crypto');
const GB = require('./_grade-board-lib.js');

const KEEP = 400 * 86400;
const LIM = { n: 10, p: 120, r: 30, m: 60 };
const IP_BOARD = 60;
const ORIGINS = /^(https:\/\/(www\.)?mes\.fm|capacitor:\/\/localhost|https:\/\/localhost)$/;

function upstash(env, fetchImpl) {
  return async (commands) => {
    const r = await fetchImpl(`${env.UPSTASH_REDIS_REST_URL}/pipeline`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(commands),
    });
    if (!r.ok) throw new Error('redis ' + r.status);
    return (await r.json()).map((x) => (x ? x.result : null));
  };
}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function send(res, code, obj, cache) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(JSON.stringify(obj));
}
function hashPairs(r) {
  const o = {};
  if (Array.isArray(r)) for (let i = 0; i + 1 < r.length; i += 2) o[r[i]] = r[i + 1];
  else if (r && typeof r === 'object') Object.assign(o, r);
  return o;
}

function makeHandler(deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  const now = deps.now || Date.now;
  const redis = deps.redis || upstash(env, fetchImpl);
  const salt = env.RATING_SALT || sha('mes-grade-board|' + env.UPSTASH_REDIS_REST_TOKEN);
  const rpc = deps.rpc || ((m, p) => require('./premium').rpc(m, p, fetchImpl));
  const verify = deps.hiveVerify || ((msg, sig, key) => require('./ai').hiveVerify(msg, sig, key));
  const newId = deps.newId || (() => { const b = crypto.randomBytes(6); let s = ''; for (let i = 0; i < 6; i++) s += GB.ID_ABC[b[i] % GB.ID_ABC.length]; return s; });

  async function limited(kind, ipH) {
    const k = `gb:rl:${kind}:${ipH}:${Math.floor(now() / 3600000)}`;
    const [c] = await redis([['INCR', k], ['EXPIRE', k, 4000]]);
    return Number(c) > LIM[kind];
  }
  async function getBoard(id) {
    if (!GB.ID_RE.test(String(id || ''))) return null;
    const [row] = await redis([['GET', 'gb:' + id]]);
    return row ? JSON.parse(row) : null;
  }
  async function entries(id) {
    const [h] = await redis([['HGETALL', 'gb:' + id + ':e']]);
    const o = hashPairs(h), out = [];
    for (const k of Object.keys(o)) { try { out.push([k, JSON.parse(o[k])]); } catch (e) {} }
    return out;
  }
  function touch(id) { const K = 'gb:' + id; return [K, K + ':e', K + ':ip', K + ':r', K + ':rip'].map((k) => ['EXPIRE', k, KEEP]); }
  function entryId(id, vid) { return sha(salt + '|' + id + '|' + vid).slice(0, 16); }
  async function publicView(id, b) {
    const list = (await entries(id)).map(([k, e]) => GB.publicEntry(k, e, b.names, false));
    list.sort((x, y) => (y.g == null ? -1 : y.g) - (x.g == null ? -1 : x.g) || y.u - x.u);
    return { board: { id, n: b.n, d: b.d, names: b.names, c: b.c, x: !!b.x }, entries: list, stats: GB.stats(list), now: now() };
  }
  async function hiveOk(id, acct, sig) {
    if (!GB.validHive(acct) || !/^[0-9a-f]{130}$/i.test(String(sig || ''))) return false;
    const ck = 'gb:hv:' + sha(acct + '|' + id + '|' + sig).slice(0, 32);
    const [hit] = await redis([['GET', ck]]);
    if (hit === '1') return true;
    let accts;
    try { accts = await rpc('condenser_api.get_accounts', [[acct]]); } catch (e) { throw new Error('hive nodes'); }
    const a = Array.isArray(accts) && accts[0];
    if (!a || a.name !== acct || !a.posting) return false;
    const msg = GB.hiveMessage(id, acct);
    const ok = (a.posting.key_auths || []).some((ka) => verify(msg, sig, ka[0]));
    if (ok) await redis([['SET', ck, '1', 'EX', String(KEEP)]]);
    return ok;
  }

  return async function handler(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return send(res, 503, { error: 'not set up' });
    try {
      if (req.method === 'GET') {
        const id = String((req.query || {}).id || '');
        const b = await getBoard(id);
        if (!b) return send(res, 404, { error: 'board not found' }, 'public, max-age=0, s-maxage=10');
        if (b.hid) return send(res, 410, { error: 'this board was hidden after reports', hidden: true }, 'public, max-age=0, s-maxage=30');
        return send(res, 200, await publicView(id, b), 'public, max-age=0, s-maxage=3, stale-while-revalidate=10');
      }
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { error: 'json only' });
      if (env.VERCEL_ENV === 'production' && !ORIGINS.test(String(req.headers.origin || ''))) return send(res, 403, { error: 'not allowed' });
      let b = req.body;
      if (typeof b === 'string') { if (b.length > 4000) b = null; else { try { b = JSON.parse(b); } catch (e) { b = null; } } }
      if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 4000) return send(res, 400, { error: 'bad request' });
      const ipH = sha(salt + '|' + clientIp(req)).slice(0, 32);
      const t = now();

      if (b.act === 'new') {
        const c = GB.cleanBoard(b);
        if (c.error) return send(res, 400, { error: c.error });
        if (await limited('n', ipH)) return send(res, 429, { error: 'Too many new boards from your network this hour. Try again later.' });
        let id = '';
        for (let i = 0; i < 5; i++) { const x = newId(); const [ok] = await redis([['SET', 'gb:' + x, '{}', 'NX', 'EX', 60]]); if (ok) { id = x; break; } }
        if (!id) return send(res, 500, { error: 'try again' });
        const key = crypto.randomBytes(16).toString('hex');
        const board = Object.assign(c.board, { c: t, k: sha(key), x: 0 });
        await redis([['SET', 'gb:' + id, JSON.stringify(board), 'EX', KEEP]]);
        return send(res, 200, { id, key });
      }

      const isAdmin = () => !!env.GRADE_BOARD_ADMIN_KEY && env.GRADE_BOARD_ADMIN_KEY.length >= 32 && b.admin === env.GRADE_BOARD_ADMIN_KEY;
      if (b.act === 'reported') {
        if (!isAdmin()) return send(res, 403, { error: 'not allowed' });
        const [z] = await redis([['ZREVRANGE', 'gb:reported', 0, 99, 'WITHSCORES']]);
        const ids = []; for (let i = 0; z && i + 1 < z.length; i += 2) ids.push([z[i], Number(z[i + 1])]);
        const out = [];
        for (const [x, n] of ids) { const bd = await getBoard(x); if (bd) out.push({ id: x, n: bd.n, d: bd.d, hid: !!bd.hid, reports: n, lines: (await entries(x)).length }); }
        return send(res, 200, { boards: out });
      }

      const id = String(b.id || '');
      const board = await getBoard(id);
      if (!board) return send(res, 404, { error: 'board not found' });
      const K = 'gb:' + id;

      if (b.act === 'post') {
        if (board.hid) return send(res, 410, { error: 'this board was hidden after reports' });
        if (board.x) return send(res, 409, { error: 'The board\'s maker has closed it.' });
        if (b.hp) return send(res, 400, { error: 'bad request' });
        if (!GB.HEX_RE.test(String(b.vid || ''))) return send(res, 400, { error: 'bad browser id' });
        if (!(Number(b.ms) >= 1500)) return send(res, 400, { error: 'Please try again in a moment.' });
        const c = GB.cleanEntry(b);
        if (c.error) return send(res, 400, { error: c.error });
        if (await limited('p', ipH)) return send(res, 429, { error: 'Too many posts from your network this hour. Try again later.' });
        const e = entryId(id, b.vid);
        const [old, ipN, count] = await redis([['HGET', K + ':e', e], ['HGET', K + ':ip', ipH], ['HLEN', K + ':e']]);
        if (!old) {
          if (Number(count) >= GB.MAX_ENTRIES) return send(res, 409, { error: 'This board is full (' + GB.MAX_ENTRIES + ' lines).' });
          if (Number(ipN) >= IP_BOARD) return send(res, 429, { error: 'Too many lines from your network on this board.' });
        }
        if (b.hive) {
          const acct = String(b.hive.acct || '').toLowerCase().replace(/^@/, '');
          let ok = false;
          try { ok = await hiveOk(id, acct, b.hive.sig); } catch (er) { return send(res, 502, { error: 'Could not reach Hive to check the signature. Try again.' }); }
          if (!ok) return send(res, 400, { error: 'Hive could not confirm the signature for @' + acct + '.', resign: true });
          c.entry.h = acct;
        }
        const line = GB.mergeEntry(old ? JSON.parse(old) : null, c.entry, t);
        const cmds = [['HSET', K + ':e', e, JSON.stringify(line)]];
        if (!old) cmds.push(['HINCRBY', K + ':ip', ipH, 1]);
        board.u = t;
        cmds.push(['SET', K, JSON.stringify(board), 'EX', KEEP]);
        await redis(cmds.concat(touch(id)));
        return send(res, 200, { ok: true, e, line: GB.publicEntry(e, line, 'show', true) });
      }

      if (b.act === 'leave') {
        if (!GB.HEX_RE.test(String(b.vid || ''))) return send(res, 400, { error: 'bad browser id' });
        await redis([['HDEL', K + ':e', entryId(id, b.vid)]]);
        return send(res, 200, { ok: true });
      }

      if (b.act === 'manage') {
        if (typeof b.key !== 'string' || sha(b.key) !== board.k) return send(res, 403, { error: 'This browser does not have the board\'s maker key.' });
        if (await limited('m', ipH)) return send(res, 429, { error: 'Too many changes this hour.' });
        const what = b.do;
        if (what === 'del') { await redis([['DEL', K, K + ':e', K + ':ip', K + ':r', K + ':rip'], ['ZREM', 'gb:reported', id]]); return send(res, 200, { ok: true, deleted: true }); }
        if (what === 'kick') { await redis([['HDEL', K + ':e', String(b.e || '').slice(0, 16)]]); return send(res, 200, { ok: true }); }
        if (what === 'close' || what === 'open') board.x = what === 'close' ? t : 0;
        else if (what === 'edit') {
          const c = GB.cleanBoard({ n: b.n === undefined ? board.n : b.n, d: b.d === undefined ? board.d : b.d, names: b.names === undefined ? board.names : b.names });
          if (c.error) return send(res, 400, { error: c.error });
          Object.assign(board, c.board);
        } else return send(res, 400, { error: 'bad action' });
        await redis([['SET', K, JSON.stringify(board), 'EX', KEEP]].concat(touch(id)));
        return send(res, 200, Object.assign({ ok: true }, await publicView(id, board)));
      }

      if (b.act === 'report') {
        if (!GB.HEX_RE.test(String(b.vid || ''))) return send(res, 400, { error: 'bad browser id' });
        if (!GB.REASONS.includes(b.r)) return send(res, 400, { error: 'bad reason' });
        if (await limited('r', ipH)) return send(res, 429, { error: 'Too many reports this hour.' });
        const [first] = await redis([['HSETNX', K + ':r', sha(salt + '|' + b.vid).slice(0, 24), b.r]]);
        if (!first) return send(res, 200, { ok: true, already: true });
        const nets = (await redis([['HSETNX', K + ':rip', ipH, '1'], ['HLEN', K + ':rip']]))[1];
        await redis([['ZINCRBY', 'gb:reported', 1, id]].concat(touch(id)));
        let hidden = !!board.hid;
        if (!hidden && Number(nets) >= GB.REPORT_HIDE) { board.hid = t; hidden = true; await redis([['SET', K, JSON.stringify(board), 'EX', KEEP]]); }
        return send(res, 200, { ok: true, hidden });
      }

      if (b.act === 'mod') {
        if (!isAdmin()) return send(res, 403, { error: 'not allowed' });
        if (b.do === 'del') { await redis([['DEL', K, K + ':e', K + ':ip', K + ':r', K + ':rip'], ['ZREM', 'gb:reported', id]]); return send(res, 200, { ok: true }); }
        if (b.do === 'hide') board.hid = board.hid || t;
        else if (b.do === 'unhide') { delete board.hid; await redis([['DEL', K + ':r', K + ':rip'], ['ZREM', 'gb:reported', id]]); }
        else return send(res, 400, { error: 'bad action' });
        await redis([['SET', K, JSON.stringify(board), 'EX', KEEP]]);
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: 'unknown action' });
    } catch (e) {
      return send(res, 500, { error: 'server error' });
    }
  };
}

const main = makeHandler();
module.exports = (req, res) => main(req, res);
module.exports.makeHandler = makeHandler;
