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

/* MES Comments moderation page (mes.fm/comments, behind the middleware.js password).
   Live comments from /api/comments-admin + the earlier (old FastComments) comments from /main_js/comments-archive/.
   On 127.0.0.1 / localhost (no /api) it reads and writes the site widget's local stand-in (localStorage mes-comments:mock). */
(function () {
	"use strict";
	var C = window.MESCmt;
	var root = document.getElementById("cm");
	if (!root || !C) return;
	try { localStorage.setItem("mes-owner", "1"); } catch (e) {}
	var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var $ = function (id) { return document.getElementById(id); };
	var all = [], hide = {}, f = { s: "look", q: "", pg: "", sort: "new" }, shown = 50;
	var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	var CHIPS = [["look", "Needs a look"], ["all", "All"], ["live", "New comments"], ["ok", "Shown"], ["spam", "Spam"], ["removed", "Removed"], ["hive", "Hive accounts"], ["archived", "Earlier comments"]];

	function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; }
	function day(ms) { var d = new Date(ms); return MON[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear() + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
	function toast(msg) {
		var t = document.querySelector(".tu-toast") || document.body.appendChild(el("div", "tu-toast"));
		t.textContent = msg; t.classList.add("tu-toast--show");
		clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2600);
	}

	/* ---- data ---- */
	function mockDb() { try { return JSON.parse(localStorage.getItem("mes-comments:mock") || "{}"); } catch (e) { return {}; } }
	function mockSave(d) { try { localStorage.setItem("mes-comments:mock", JSON.stringify(d)); } catch (e) {} }
	function api(body) {
		if (MOCK) {
			var d = mockDb(), list = [];
			Object.keys(d).forEach(function (pg) { if (pg !== "__hide") (d[pg] || []).forEach(function (c) { c.pg = pg; list.push(c); }); });
			if (!body) return Promise.resolve({ comments: list, hide: d.__hide || [] });
			if (body.act === "arch") {
				var h = d.__hide || []; h = h.filter(function (x) { return x !== body.id; }); if (body.hide) h.push(body.id); d.__hide = h; mockSave(d); return Promise.resolve({ ok: true });
			}
			if (body.act === "reply") {
				var c = { id: Math.random().toString(36).slice(2, 12).padEnd(10, "x"), p: body.p || "", n: "MES", t: body.t, d: Date.now(), s: "ok", a: 1 };
				(d[body.page] = d[body.page] || []).push(c); mockSave(d); c.pg = body.page; return Promise.resolve({ comment: c });
			}
			var hit = null;
			Object.keys(d).forEach(function (pg) { if (pg !== "__hide") (d[pg] || []).forEach(function (x) { if (x.id === body.id) hit = [pg, x]; }); });
			if (!hit) return Promise.reject(new Error("not found"));
			if (body.act === "del") { d[hit[0]] = d[hit[0]].filter(function (x) { return x !== hit[1]; }); mockSave(d); return Promise.resolve({ ok: true }); }
			if (body.act === "set") { hit[1].s = body.s; if (body.s === "ok") hit[1].r = 0; mockSave(d); hit[1].pg = hit[0]; return Promise.resolve({ comment: hit[1] }); }
		}
		var opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" };
		return fetch("/api/comments-admin", opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Error " + r.status); return j; });
		});
	}
	function archive() {
		return fetch("/main_js/comments-archive/index.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (ix) {
			if (!ix || !ix.p) return [];
			var pages = Object.keys(ix.p);
			return Promise.all(pages.map(function (pg) {
				return fetch("/main_js/comments-archive/" + ix.p[pg][0]).then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
					return list.map(function (c) { return { id: c.id, p: c.p || "", n: c.n, t: c.t, d: Date.parse(c.d + "T12:00:00Z") || 0, a: c.a, pg: pg, arch: 1, s: "ok" }; });
				}).catch(function () { return []; });
			})).then(function (lists) { return [].concat.apply([], lists); });
		}).catch(function () { return []; });
	}
	function load() {
		$("cm-meta").textContent = "Loading…";
		Promise.all([api(null), archive()]).then(function (r) {
			hide = {};
			(r[0].hide || []).forEach(function (id) { hide[id] = 1; });
			all = (r[0].comments || []).concat(r[1].map(function (c) { if (hide[c.id]) c.s = "hidden"; return c; }));
			var pages = {};
			all.forEach(function (c) { pages[c.pg] = (pages[c.pg] || 0) + 1; });
			var sel = $("cm-pg"), cur = sel.value;
			sel.innerHTML = '<option value="">Every page</option>';
			Object.keys(pages).sort().forEach(function (p) { var o = el("option", "", p + " (" + pages[p] + ")"); o.value = p; sel.appendChild(o); });
			sel.value = cur;
			if (f.s === "look" && !all.some(needsLook)) f.s = "all";
			$("cm-meta").innerHTML = "";
			$("cm-meta").appendChild(document.createTextNode((MOCK ? "Test mode (comments made on this computer only). " : "") + "Updated " + day(Date.now()) + "."));
			draw();
		}).catch(function (e) { $("cm-meta").textContent = "Could not load the comments: " + e.message; });
	}
	function needsLook(c) { return !c.arch && (c.s === "held" || (c.r > 0 && c.s === "ok")); }

	/* ---- drawing ---- */
	function tiles() {
		var t = C.tally(all.filter(function (c) { return !c.arch || true; }), Date.now());
		var look = all.filter(needsLook).length;
		var box = $("cm-tiles"); box.innerHTML = "";
		[["look", "Needs a look", look, look ? "waiting for you" : "nothing waiting"],
		 ["live", "New comments", t.live, t.d30 + " in the last 30 days"],
		 ["spam", "Marked spam", t.spam || 0, (t.removed || 0) + " removed"],
		 ["archived", "Earlier comments", t.arch, t.archHidden + " hidden from the site"]].forEach(function (x) {
			var s = el("button", "tu-stat" + (x[0] === "look" && look ? " tu-stat--hero" : ""));
			s.type = "button";
			s.appendChild(el("span", "tu-stat__label", x[1]));
			s.appendChild(el("span", "tu-stat__value", Number(x[2]).toLocaleString()));
			s.appendChild(el("small", "", x[3]));
			s.onclick = function () { f.s = x[0]; shown = 50; draw(); };
			box.appendChild(s);
		});
	}
	function chips() {
		var box = $("cm-chips"); box.innerHTML = "";
		CHIPS.forEach(function (x) {
			var n = x[0] === "look" ? all.filter(needsLook).length : x[0] === "all" ? all.length : C.filter(all, { s: x[0] }).length;
			var b = el("button", "tu-chip", x[1] + " (" + n + ")");
			b.type = "button"; b.setAttribute("aria-pressed", f.s === x[0] ? "true" : "false");
			b.onclick = function () { f.s = x[0]; shown = 50; draw(); };
			box.appendChild(b);
		});
	}
	function act(c, body, msg) {
		return api(body).then(function (r) {
			if (body.act === "del") all = all.filter(function (x) { return x !== c; });
			else if (body.act === "arch") { c.s = body.hide ? "hidden" : "ok"; if (body.hide) hide[c.id] = 1; else delete hide[c.id]; }
			else if (body.act === "set") { c.s = body.s; if (body.s === "ok") c.r = 0; }
			else if (body.act === "reply" && r.comment) { r.comment.pg = r.comment.pg || body.page; all.unshift(r.comment); }
			toast(msg); draw();
		}).catch(function (e) { toast("Not done: " + e.message); });
	}
	function btn(label, cls, fn, title) { var b = el("button", "tu-btn" + (cls ? " " + cls : ""), label); b.type = "button"; b.onclick = fn; if (title) b.title = title; return b; }
	function row(c) {
		var r = el("div", "cm-row" + (c.arch ? " is-arch" : ""));
		var hd = el("div", "cm-hd");
		if (c.h) { var ha = el("a", "cm-n", "@" + c.h); ha.href = "https://peakd.com/@" + encodeURIComponent(c.h); ha.target = "_blank"; ha.rel = "noopener"; hd.appendChild(ha); hd.appendChild(el("span", "cm-b", "Hive")); }
		else hd.appendChild(el("span", "cm-n", c.n || "Someone"));
		if (c.a) hd.appendChild(el("span", "cm-b", "✓ MES"));
		var label = c.arch ? (c.s === "hidden" ? "hidden from site" : "earlier comment") : { ok: "shown", held: "needs a look", spam: "spam", removed: "removed" }[c.s] || c.s;
		hd.appendChild(el("span", "cm-pill s-" + c.s, label));
		if (c.r > 0) hd.appendChild(el("span", "cm-rep", "⚑ " + c.r + (c.r === 1 ? " report" : " reports")));
		hd.appendChild(el("span", "", c.arch ? day(c.d).replace(/ \d\d:\d\d$/, "") : day(c.d) + (c.e ? " · edited" : "")));
		var a = el("a", "", c.pg); a.href = c.pg + "#comment-" + c.id; a.target = "_blank"; a.rel = "noopener";
		hd.appendChild(a);
		r.appendChild(hd);
		if (c.p) {
			var par = all.filter(function (x) { return x.id === c.p; })[0];
			if (par) r.appendChild(el("div", "cm-par", "Reply to " + par.n + ": " + par.t.slice(0, 160) + (par.t.length > 160 ? "…" : "")));
		}
		r.appendChild(el("div", "cm-t", c.t));
		var acts = el("div", "cm-acts");
		if (c.arch) {
			if (c.s === "hidden") acts.appendChild(btn("Show on the site", "", function () { act(c, { act: "arch", id: c.id, hide: false }, "Shown on the page again"); }));
			else acts.appendChild(btn("Hide from the site", "cm-danger", function () { act(c, { act: "arch", id: c.id, hide: true }, "Hidden from the page"); }));
		} else {
			if (c.s !== "ok" || c.r > 0) acts.appendChild(btn(c.s === "ok" ? "Keep (clear reports)" : "Show", "tu-btn--primary", function () { act(c, { act: "set", id: c.id, s: "ok" }, "Shown on the page"); }));
			if (c.s !== "spam") acts.appendChild(btn("Spam", "cm-danger", function () { act(c, { act: "set", id: c.id, s: "spam" }, "Marked as spam"); }));
			if (c.s !== "removed") acts.appendChild(btn("Remove", "cm-danger", function () { act(c, { act: "set", id: c.id, s: "removed" }, "Removed from the page"); }, "Take it off the page but keep it here"));
			acts.appendChild(btn("Delete", "cm-danger", function () { if (confirm("Delete this comment for good?")) act(c, { act: "del", id: c.id }, "Deleted"); }, "Delete for good"));
		}
		acts.appendChild(btn("Reply as MES", "", function () {
			if (r.querySelector(".cm-reply")) return;
			var w = el("div", "cm-reply"), ta = el("textarea"); ta.maxLength = 2000; ta.placeholder = "Your reply (shows with an MES badge)";
			var go = btn("Post reply", "tu-btn--primary", function () {
				if (ta.value.trim().length < 2) return;
				go.disabled = true;
				act(c, { act: "reply", page: c.pg, p: c.id, t: ta.value }, "Reply posted");
			});
			var cx = btn("Cancel", "", function () { w.remove(); });
			var rr = el("div", "cm-acts"); rr.appendChild(go); rr.appendChild(cx);
			w.appendChild(ta); w.appendChild(rr); r.appendChild(w); ta.focus();
		}));
		r.appendChild(acts);
		return r;
	}
	function draw() {
		tiles(); chips();
		var list = f.s === "look" ? C.filter(all.filter(needsLook), { q: f.q, pg: f.pg, sort: f.sort }) : C.filter(all, f);
		var box = $("cm-list"); box.innerHTML = "";
		if (!list.length) box.appendChild(el("p", "cm-empty", f.s === "look" ? "Nothing needs a look right now." : "No comments here."));
		list.slice(0, shown).forEach(function (c) { box.appendChild(row(c)); });
		var more = $("cm-more");
		more.hidden = list.length <= shown;
		more.textContent = "Show more (" + (list.length - shown) + " more)";
	}

	$("cm-q").addEventListener("input", function () { f.q = this.value; shown = 50; draw(); });
	$("cm-pg").addEventListener("change", function () { f.pg = this.value; shown = 50; draw(); });
	$("cm-sort").addEventListener("change", function () { f.sort = this.value; draw(); });
	$("cm-more").addEventListener("click", function () { shown += 50; draw(); });
	$("cm-refresh").addEventListener("click", load);
	document.addEventListener("keydown", function (e) {
		if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) load();
	});
	if (window.MESSelect) window.MESSelect.auto(root, 10);
	load();
})();
