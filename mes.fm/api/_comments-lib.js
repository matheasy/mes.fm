/* MES Comments rules (2026-12-06): mes.fm's own comment system, replacing FastComments.
   Used by the moderation page (mes.fm/comments), the site widget never needs it, and the server reads the
   byte-identical copy mes.fm/api/_comments-lib.js (cp after editing; tool_apps_src/comments-tests.js checks).

   A comment: {id, pg (page path), n (name), t (text), p (parent id or ""), d (ms), s (status), a (1 = by MES),
               e (edited ms, optional), r (reports), ih (salted IP hash), k (SHA-256 of the writer's browser key),
               h (Hive account, optional: the writer proved it with a Keychain signature of C.hiveMessage; the name is then "@" + h)}
   Status s: "ok" shown | "held" waiting for a look (links, many reports) | "spam" | "removed". Only "ok" is public. */
(function (root) {
  'use strict';
  var C = {};
  C.MAX_TEXT = 2000;
  C.MAX_NAME = 40;
  C.EDIT_MS = 15 * 60 * 1000;      // a writer can edit / delete their own comment for 15 minutes
  C.MIN_MS = 3000;                 // ms on the page before a comment is accepted
  C.REPORT_HOLD = 3;               // reports from this many networks put a comment on hold
  C.STATUSES = ['ok', 'held', 'spam', 'removed'];
  C.FILE_ONLY = /^[^\s\/\\]{1,80}\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|pdf|docx?|xlsx?|mp4|mov|mp3|m4a|wav|zip)$/i;
  C.PATH_RE = /^\/[A-Za-z0-9\-._~\/%]{0,180}$/;
  C.ID_RE = /^[a-z0-9]{10}$/;
  C.KEY_RE = /^[a-f0-9]{32}$/;
  C.PARENT_RE = /^[A-Za-z0-9_-]{6,20}$/;   // a live id, or an archived FastComments id
  C.SIG_RE = /^[0-9a-f]{130}$/i;

  /* Hive sign-in (2026-12-12): once a day the widget asks Keychain / HiveAuth to sign this text with the posting key; the server
     checks it against the account's posting keys (api/ai.js hiveVerify), caches the verdict, and the comment carries h = account.
     A signed-in writer can edit / delete their own comments at any time (a guest only for EDIT_MS). */
  C.day = function (ms) { return Math.floor(ms / 86400000); };
  C.validHive = function (a) { return typeof a === 'string' && /^[a-z][a-z0-9.-]{1,14}[a-z0-9]$/.test(a) && a.split('.').every(function (p) { return p.length >= 3 && /^[a-z]/.test(p); }); };
  C.hiveMessage = function (acct, day) { return 'mes.fm comments: I am @' + acct + ' (day ' + day + ')'; };
  /** {acct, day, sig} from a request, or null; day must be today or yesterday (UTC days) */
  C.cleanHive = function (h, now) {
    if (!h || typeof h !== 'object') return null;
    var acct = String(h.acct || '').toLowerCase().replace(/^@/, '');
    var day = Number(h.day), today = C.day(now);
    if (!C.validHive(acct) || !C.SIG_RE.test(String(h.sig || '')) || !(day === today || day === today - 1)) return null;
    return { acct: acct, day: day, sig: String(h.sig).toLowerCase() };
  };

  // slurs only (same list as api/poll.js): refused outright
  var BLOCK = /(^|[^a-z])(n+i+g+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)?s?|k+i+k+e+s?|s+p+i+c+k?s?|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|r+e+t+a+r+d+s?|g+o+o+k+s?)(?=$|[^a-z])/;
  var LEET = { '1': 'i', '!': 'i', '|': 'i', '3': 'e', '0': 'o', '@': 'a', '4': 'a', '$': 's', '5': 's', '7': 't' };
  function slurText(t) {
    var s = String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[1!|30@4$57]/g, function (c) { return LEET[c]; });
    s = s.replace(/[._*~+-]/g, ' ');
    return s.replace(/(?:^|\s)((?:[a-z] ){2,}[a-z])(?=\s|$)/g, function (m, run) { return m.replace(run, run.replace(/ /g, '')); });
  }
  C.hasSlur = function (t) { return BLOCK.test(slurText(t)); };

  // a link, an e-mail address or a phone-number-ish run: shown only after the owner looks (spam is nearly always one of these)
  var LINKISH = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|io|co|ru|xyz|info|biz|shop|site|online|top|app|me|tk|ly|gd)\b|[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?\d[\s().-]?){9,})/i;
  var SPAMWORD = /\b(whats\s?app|telegram|crypto|bitcoin|forex|loan|casino|betting|hacker|recovery expert|seo service|backlinks?|viagra|escort|onlyfans)\b/i;
  /* a link to this same page on mes.fm (the "Share your result" button puts the page's own share link in the box, 2026-12-13) is
     fine: it is taken out before the check, so only links to other pages or sites wait for a look */
  C.ownLinks = function (t, pg) {
    t = String(t == null ? '' : t);
    if (!pg || typeof pg !== 'string') return t;
    var esc = pg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var re = new RegExp('https://(?:www\\.)?mes\\.fm' + (pg === '/' ? '/?' : esc + '(?:/|\\.html)?') + '(?:\\?[A-Za-z0-9._~%=&+,;:!*\'()-]*)?(?:#[A-Za-z0-9._~%=&+-]*)?(?=[\\s)\\]]|$)', 'g');
    return t.replace(re, ' ');
  };
  C.needsLook = function (t, pg) { t = C.ownLinks(t, pg); return LINKISH.test(t) || SPAMWORD.test(t); };

  /** plain text: no control characters (new lines kept where allowed), spaces squeezed, trimmed; null if too long */
  C.text = function (v, max, lines) {
    if (typeof v !== 'string') return null;
    var s = v.replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ').replace(/[​-‏‪-‮⁦-⁩]/g, '');
    s = lines ? s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim() : s.replace(/\s+/g, ' ').trim();
    return s.length <= max ? s : null;
  };

  /** a page path as the site's stats write it: no index.html / .html / trailing slash */
  C.norm = function (p) {
    p = String(p || '/').split(/[?#]/)[0].replace(/\/index\.html$/, '').replace(/\.html$/, '').replace(/\/+$/, '');
    return p || '/';
  };
  C.validPath = function (p) { return typeof p === 'string' && C.PATH_RE.test(p) && p.indexOf('..') < 0 && p.indexOf('//') < 0; };

  /** check a new comment; returns {c: {pg, n, t, p}, look: bool} or {error} */
  C.cleanNew = function (b) {
    if (!b || typeof b !== 'object') return { error: 'bad request' };
    var pg = typeof b.page === 'string' ? C.norm(b.page) : '';
    if (!C.validPath(pg)) return { error: 'bad page' };
    var n = C.text(b.n == null ? '' : b.n, C.MAX_NAME, false);
    if (n === null) return { error: 'the name is too long (' + C.MAX_NAME + ' characters at most)' };
    if (!n) n = 'Anonymous';
    var t = C.text(b.t, C.MAX_TEXT, true);
    if (t === null) return { error: typeof b.t === 'string' ? 'the comment is too long (' + C.MAX_TEXT + ' characters at most)' : 'type a comment' };
    if (t.length < 2) return { error: 'type a comment' };
    /* only a file name ("1000041162.jpg"): someone trying to attach a picture, which the box can't take (2026-12-12) */
    if (C.FILE_ONLY.test(t)) return { error: "pictures and files can't be added here: please type your comment in words" };
    if (/^(mes|math easy solutions|matheasysolutions|admin|moderator)$/i.test(n)) return { error: 'please pick another name' };
    if (C.hasSlur(t) || C.hasSlur(n)) return { error: 'that comment has a word we do not allow' };
    var p = b.p == null || b.p === '' ? '' : String(b.p);
    if (p && !C.PARENT_RE.test(p)) return { error: 'bad reply' };
    return { c: { pg: pg, n: n, t: t, p: p }, look: C.needsLook(t, pg) || C.needsLook(n) };
  };

  /** the public view of a comment */
  C.pub = function (c) {
    var o = { id: c.id, p: c.p || '', n: c.n, t: c.t, d: c.d };
    if (c.a) o.a = 1;
    if (c.e) o.e = c.e;
    if (c.h) o.h = c.h;
    return o;
  };

  /** comments -> roots (newest first) with .kids (oldest first); replies whose parent is not in the list become roots */
  C.thread = function (list) {
    var by = {}, roots = [];
    list.forEach(function (c) { by[c.id] = { c: c, kids: [] }; });
    list.forEach(function (c) {
      var node = by[c.id];
      if (c.p && by[c.p] && c.p !== c.id) by[c.p].kids.push(node); else roots.push(node);
    });
    function sortKids(n) { n.kids.sort(function (a, b) { return a.c.d - b.c.d; }); n.kids.forEach(sortKids); }
    roots.sort(function (a, b) { return b.c.d - a.c.d; });
    roots.forEach(sortKids);
    return roots;
  };

  /** moderation page: filter + sort a list of comments (live and archived mixed) */
  C.filter = function (list, f) {
    f = f || {};
    var q = String(f.q || '').toLowerCase().trim();
    var words = q ? q.split(/\s+/) : [];
    return list.filter(function (c) {
      if (f.s && f.s !== 'all') {
        if (f.s === 'reported') { if (!(c.r > 0)) return false; }
        else if (f.s === 'archived') { if (!c.arch) return false; }
        else if (f.s === 'live') { if (c.arch) return false; }
        else if (f.s === 'hive') { if (!c.h) return false; }
        else if (c.s !== f.s) return false;
      }
      if (f.pg && c.pg !== f.pg) return false;
      if (words.length) {
        var hay = (c.n + ' ' + c.t + ' ' + c.pg + (c.h ? ' @' + c.h + ' hive' : '')).toLowerCase();
        for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return f.sort === 'old' ? a.d - b.d : b.d - a.d; });
  };

  /** counts for the tiles */
  C.tally = function (list, now) {
    var t = { live: 0, ok: 0, held: 0, spam: 0, removed: 0, reported: 0, d30: 0, arch: 0, archHidden: 0, pages: 0, hive: 0 };
    var pages = {};
    list.forEach(function (c) {
      if (c.arch) { t.arch++; if (c.s !== 'ok') t.archHidden++; }
      else {
        t.live++;
        t[c.s] = (t[c.s] || 0) + 1;
        if (c.r > 0) t.reported++;
        if (c.h) t.hive++;
        if (now - c.d < 30 * 86400000) t.d30++;
      }
      if (c.s === 'ok') pages[c.pg] = 1;
    });
    t.pages = Object.keys(pages).length;
    return t;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  else root.MESCmt = C;
})(this);
