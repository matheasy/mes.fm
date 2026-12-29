/* MES Quality Control: pure logic shared by the page (mes.fm/qc) and the server (mes.fm/api/qc.js requires a byte-identical copy,
   mes.fm/api/_qc-lib.js: cp after editing; the tests check). No DOM, no network.
   What is kept per page = { ck, cc, ask, skip, note, u }: ck = the owner checked it (ms), cc = Claude checked it (ms),
   ask = Claude shall check it, skip = needs no check, note = a remark about the page, u = last change (ms). Absent = never touched.
   The edits themselves are normal items of mes.fm/edits (list "qc", with pg = the page and pf = where the problem shows). */
(function (root, factory) {
    var Q = factory();
    if (typeof module === "object" && module.exports) module.exports = Q;
    else root.MESQC = Q;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";
    var MAX_NOTE = 3000, MAX_BULK = 500;
    var PATH_RE = /^\/(?:[\w.~%+@()!',-]+(?:\/[\w.~%+@()!',-]+)*)?$/;
    function okPath(p) { return typeof p === "string" && p.length <= 200 && PATH_RE.test(p); }
    /* One address per page, the way views are counted: no query, no .html, no "index", no slash at the end. */
    function normPath(p) {
        p = String(p || "/").replace(/[?#].*$/, "").replace(/\/index(\.html)?$/i, "/").replace(/\.html$/i, "").replace(/\/+$/, "");
        return p || "/";
    }
    function cleanText(t) { return String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, MAX_NOTE); }
    function when(v, now) { return v === true ? now : isFinite(+v) && +v > 0 ? Math.min(Math.round(+v), now) : 0; }
    /* body = { op: "page", p: "/draw" (or a list), ck?, cc?, ask?, skip?, note? } -> { status, body, put: { path: rec } } */
    function apply(state, body, now) {
        now = now || Date.now();
        if (!body || body.op !== "page") return { status: 400, body: { error: "unknown op" } };
        var list = Array.isArray(body.p) ? body.p : [body.p];
        if (!list.length || list.length > MAX_BULK) return { status: 400, body: { error: "1 to " + MAX_BULK + " pages at once" } };
        if (!list.every(okPath)) return { status: 400, body: { error: "bad page address" } };
        if (list.length > 1 && body.note !== undefined) return { status: 400, body: { error: "a note belongs to one page" } };
        var put = {};
        list.forEach(function (p) {
            var r = Object.assign({}, state[p] || {});
            if (body.ck !== undefined) { r.ck = when(body.ck, now); }
            if (body.cc !== undefined) { r.cc = when(body.cc, now); if (r.cc) r.ask = false; }   // checked = the request is answered
            if (body.ask !== undefined) r.ask = !!body.ask;
            if (body.skip !== undefined) r.skip = !!body.skip;
            if (body.note !== undefined) r.note = cleanText(body.note);
            ["ck", "cc", "ask", "skip", "note"].forEach(function (k) { if (!r[k]) delete r[k]; });
            r.u = now;
            put[p] = r;
        });
        return { status: 200, body: { pages: put }, put: put };
    }
    /* Redis leaderboard answer [member, score, ...] -> { path: views } for one site; spellings of the same page are added up. */
    function viewsOf(flat, site) {
        var out = {}, pre = site + "|";
        for (var i = 0; i + 1 < (flat || []).length; i += 2) {
            var m = String(flat[i]);
            if (m.indexOf(pre) !== 0) continue;
            var p = normPath(m.slice(pre.length));
            out[p] = (out[p] || 0) + (Number(flat[i + 1]) || 0);
        }
        return out;
    }

    /* ---------- page helpers ---------- */
    function isOpen(it) { return it.st === "todo" || it.st === "doing"; }
    /* The pages an item belongs to: its own pg, else every mes.fm/... address in its text (older items of /edits). */
    var LINK = /(?:^|[^\w.\/-])(?:https?:\/\/(?:www\.)?)?mes\.fm(\/[\w.~%+@()!',\/-]*)/gi, BARE = /(?:^|[\s(,;])(\/[a-z0-9][a-z0-9-]{1,60}(?:\/[a-z0-9][\w-]*)*)(?=$|[\s),;:.!?])/g;
    function pagesOf(it, known) {
        if (it.pg) return [it.pg];
        var out = [], m;
        [LINK, BARE].forEach(function (re) {
            re.lastIndex = 0;
            while ((m = re.exec(it.t))) { var p = normPath(m[1].replace(/[.,;:!?)'\]]+$/, "")); if (p !== "/" && known[p] && out.indexOf(p) < 0) out.push(p); }
        });
        return out;
    }
    function byPage(items, known) {
        var out = {};
        items.forEach(function (it) { pagesOf(it, known).forEach(function (p) { (out[p] = out[p] || []).push(it); }); });
        Object.keys(out).forEach(function (p) { out[p].sort(function (a, b) { return (isOpen(b) - isOpen(a)) || b.c - a.c; }); });
        return out;
    }
    function dayMs(d) { return d ? Date.parse(d + "T00:00:00Z") : 0; }
    /* data = pages.json, st = { path: rec }, map = byPage(), views = { all, d30 } -> one object per page */
    function rows(data, st, map, views) {
        views = views || {};
        return data.p.map(function (r) {
            var s = st[r[0]] || {}, its = map[r[0]] || [], open = its.filter(isOpen);
            return {
                p: r[0], t: r[1], sec: data.sections[r[2]], added: r[3], updated: r[4], apps: r[5] || [],
                ck: s.ck || 0, cc: s.cc || 0, ask: !!s.ask, skip: !!s.skip, note: s.note || "",
                /* only a later day counts: the dates of pages.json have no time */
                changed: !!(s.ck && r[4] && dayMs(r[4]) >= dayMs(new Date(s.ck).toISOString().slice(0, 10)) + 864e5),
                items: its, open: open.length, closed: its.length - open.length, queued: open.filter(function (i) { return i.qo; }).length,
                v30: views.d30 ? views.d30[r[0]] || 0 : null, all: views.all ? views.all[r[0]] || 0 : null
            };
        });
    }
    var STATES = {
        todo: function (r) { return !r.ck && !r.skip; }, changed: function (r) { return r.changed && !r.skip; }, checked: function (r) { return !!r.ck; },
        edits: function (r) { return r.open > 0; }, queued: function (r) { return r.queued > 0; }, ask: function (r) { return r.ask; },
        claude: function (r) { return !!r.cc; }, skip: function (r) { return r.skip; }, all: function () { return true; }
    };
    function fold(s) { return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    function words(q) { return fold(q || "").split(/\s+/).filter(Boolean); }
    function hit(hay, w) { hay = fold(hay); return w.every(function (x) { return hay.indexOf(x) >= 0; }); }
    var SORTS = {
        v30: function (a, b) { return (b.v30 || 0) - (a.v30 || 0) || (b.all || 0) - (a.all || 0); }, all: function (a, b) { return (b.all || 0) - (a.all || 0); },
        added: function (a, b) { return a.added < b.added ? 1 : a.added > b.added ? -1 : 0; }, updated: function (a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0; },
        open: function (a, b) { return b.open - a.open || b.queued - a.queued; }, ck: function (a, b) { return b.ck - a.ck; }, cc: function (a, b) { return (b.cc || (b.ask ? 1 : 0)) - (a.cc || (a.ask ? 1 : 0)); },
        name: function (a, b) { return a.t.localeCompare(b.t, undefined, { sensitivity: "base", numeric: true }); }, sec: function (a, b) { return a.sec.localeCompare(b.sec); }
    };
    /* f = { st, q, sec, app, sort, rev } */
    function filter(list, f) {
        var w = words(f.q), st = STATES[f.st] || STATES.all, by = SORTS[f.sort] || SORTS.v30, dir = f.rev ? -1 : 1;
        return list.filter(function (r) { return st(r) && (!f.sec || r.sec === f.sec) && (!f.app || r.apps.indexOf(f.app) >= 0) && (!w.length || hit(r.p + " " + r.t + " " + r.sec + " " + r.note, w)); })
            .sort(function (a, b) { return dir * by(a, b) || (a.p < b.p ? -1 : 1); });
    }
    function counts(list) { var c = {}; Object.keys(STATES).forEach(function (k) { c[k] = list.filter(STATES[k]).length; }); return c; }
    /* The edits of all pages in one list. f = { st: open|queued|done|all, q, pf } ("web" also finds items with no place chosen) */
    function edits(items, f, known) {
        var w = words(f.q);
        return items.filter(function (it) {
            if (it.k !== "qc" && !it.pg) return false;
            if (f.st === "open" ? !isOpen(it) : f.st === "queued" ? !(isOpen(it) && it.qo) : f.st === "done" ? isOpen(it) : false) return false;
            if (f.pf && (it.pf || ["web"]).indexOf(f.pf) < 0) return false;
            return !w.length || hit(it.t + " " + (it.pg || "") + " " + (known[it.pg] || "") + " " + (it.note || "") + " " + (it.rs || []).map(function (r) { return r.t; }).join(" "), w);
        }).sort(function (a, b) { return f.st === "queued" ? a.qo - b.qo : b.c - a.c; });
    }
    /* The next page to look at after p, in the order shown. */
    function next(list, p) {
        var i = -1; list.forEach(function (r, j) { if (r.p === p) i = j; });
        for (var k = 1; k <= list.length; k++) { var r = list[(i + k) % list.length]; if (r.p !== p && !r.skip && (!r.ck || r.changed)) return r.p; }
        return "";
    }
    return { MAX_BULK: MAX_BULK, okPath: okPath, normPath: normPath, apply: apply, viewsOf: viewsOf, isOpen: isOpen, pagesOf: pagesOf, byPage: byPage, rows: rows, filter: filter, counts: counts, edits: edits, next: next, STATES: STATES, SORTS: SORTS };
});
