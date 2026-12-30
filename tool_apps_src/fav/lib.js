/* MESBookmarks: the pure part of "My bookmarks" on mes.fm/fav (tests: node tool_apps_src/fav-bookmarks-tests.js).
   A bookmark = {u address (http / https only), t name, g folder path "A / B", c added (s), m changed (s), s 1 = starred, n note}, one per address.
   State = {items: [...] in the browser's own order, del: {address: when deleted (s)}}. The saved file (computer, cloud) is the bookmarks HTML every
   browser can import; the changed time and star are extra attributes and the deletions sit in one <META>, so two devices can be joined.
   Times are whole seconds on purpose: the file format has no more, and a finer time here would look "changed" after every save. */
(function (root) {
    "use strict";
    var B = {}, SEP = " / ", MAX = 20000, DEL_KEEP = 180 * 86400;
    function txt(s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }
    B.esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
    function un(s) {
        return String(s).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos|nbsp);/gi, function (m, e) {
            e = e.toLowerCase(); if (e.charAt(0) === "#") { var c = e.charAt(1) === "x" ? parseInt(e.slice(2), 16) : +e.slice(1); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ""; }
            return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[e];
        });
    }
    /** a safe web address or "" (javascript:, file:, brave:// ... are never kept: a page can't open them or shouldn't) */
    B.url = function (s) {
        s = String(s || "").trim(); if (!s || /\s/.test(s) && !/^https?:/i.test(s)) return "";
        if (!/^[a-z][a-z0-9+.-]*:/i.test(s) || /^[a-z0-9.-]+:\d+(\/|$)/i.test(s)) s = "https://" + s;
        try { var u = new URL(s); return /^https?:$/.test(u.protocol) && (u.hostname.indexOf(".") > 0 || u.hostname === "localhost" || u.hostname.charAt(0) === "[") && u.href.length <= 4000 ? u.href : ""; } catch (e) { return ""; }
    };
    B.host = function (u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };
    B.folder = function (s) { return String(s == null ? "" : s).split(/\s+\/\s+/).map(function (x) { return txt(x, 80); }).filter(Boolean).slice(0, 8).join(SEP); };
    B.hue = function (s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 360; };
    function sec(v) { v = Math.floor(+v || 0); return v > 0 && v < 1e11 ? v : 0; }
    function item(x) {
        var u = B.url(x && x.u); if (!u) return null;
        var c = sec(x.c), r = { u: u, t: txt(x.t, 300) || B.host(u), g: B.folder(x.g), c: c, m: Math.max(sec(x.m), c) }, n = txt(x.n, 1000);
        if (x.s) r.s = 1; if (n) r.n = n; return r;
    }
    B.clean = function (s) {
        var seen = {}, out = { items: [], del: {} };
        ((s && Array.isArray(s.items)) ? s.items : []).forEach(function (x) { x = item(x); if (x && !seen["$" + x.u] && out.items.length < MAX) { seen["$" + x.u] = 1; out.items.push(x); } });
        if (s && s.del && typeof s.del === "object") Object.keys(s.del).forEach(function (u) { var v = sec(s.del[u]); if (v && B.url(u) === u && !seen["$" + u]) out.del[u] = v; });
        return out;
    };

    /* ---------- the bookmarks file of browsers ---------- */
    function attrs(s) { var o = {}, re = /([a-z_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, m; while ((m = re.exec(s))) o[m[1].toUpperCase()] = un(m[2] != null ? m[2] : m[3] != null ? m[3] : m[4]); return o; }
    B.isFile = function (html) { return /NETSCAPE-Bookmark-file|<DT>\s*<(A|H3)\b/i.test(String(html).slice(0, 20000)); };
    /** -> {items, del, dup (same address again), left (addresses that are not web pages)} */
    B.parse = function (html) {
        var re = /<(\/?)(DL|H3|A|DD|META)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([^<]*)/gi, m, path = [], next = null, list = [], out = { dup: 0, left: 0 }, last = null, del = {}, seen = {};
        html = String(html).replace(/<\/?(b|i|em|strong|span|font)\b[^>]*>/gi, "");
        while ((m = re.exec(html))) {
            var tag = m[2].toUpperCase(), a;
            if (m[1]) { if (tag === "DL") { path.pop(); last = null; } continue; }
            if (tag === "META") { a = attrs(m[3]); if (a.NAME === "mes-deleted") try { del = JSON.parse(a.CONTENT) || {}; } catch (e) { del = {}; } }
            else if (tag === "H3") { next = txt(un(m[4]), 80).replace(/\s\/\s/g, " - ") || "Folder"; last = null; }
            else if (tag === "DL") { path.push(next == null ? "" : next); next = null; }
            else if (tag === "DD") { if (last) last.n = txt(un(m[4]), 1000); }
            else if (tag === "A") {
                a = attrs(m[3]); last = null; if (!a.HREF) continue;
                var it = item({ u: /^[a-z][a-z0-9+.-]*:/i.test(a.HREF.trim()) ? a.HREF : "", t: un(m[4]), g: path.filter(Boolean).join(SEP), c: a.ADD_DATE, m: a.LAST_MODIFIED, s: a["DATA-STAR"] === "1" });
                if (!it) { out.left++; continue; } if (seen["$" + it.u]) { out.dup++; continue; }
                seen["$" + it.u] = 1; list.push(it); last = it;
            }
        }
        var c = B.clean({ items: list, del: del }); out.items = c.items; out.del = c.del; return out;
    };
    B.write = function (s) {
        var e = B.esc, L = ["<!DOCTYPE NETSCAPE-Bookmark-file-1>", "<!-- Bookmarks saved by mes.fm/fav. Every browser can import this file. -->", '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">'];
        if (Object.keys(s.del || {}).length) L.push('<META NAME="mes-deleted" CONTENT="' + e(JSON.stringify(s.del)) + '">');
        L.push("<TITLE>Bookmarks</TITLE>", "<H1>Bookmarks</H1>", "<DL><p>");
        var tree = { k: [], d: {}, i: [] };
        s.items.forEach(function (x) { var t = tree; (x.g ? x.g.split(SEP) : []).forEach(function (p) { if (!t.d["$" + p]) { t.d["$" + p] = { k: [], d: {}, i: [] }; t.k.push(p); } t = t.d["$" + p]; }); t.i.push(x); });
        (function walk(t, pad) {
            t.i.forEach(function (x) { L.push(pad + '<DT><A HREF="' + e(x.u) + '"' + (x.c ? ' ADD_DATE="' + x.c + '"' : "") + (x.m && x.m !== x.c ? ' LAST_MODIFIED="' + x.m + '"' : "") + (x.s ? ' DATA-STAR="1"' : "") + ">" + e(x.t) + "</A>"); if (x.n) L.push(pad + "<DD>" + e(x.n)); });
            t.k.forEach(function (p) { L.push(pad + "<DT><H3>" + e(p) + "</H3>", pad + "<DL><p>"); walk(t.d["$" + p], pad + "    "); L.push(pad + "</DL><p>"); });
        })(tree, "    ");
        L.push("</DL><p>", ""); return L.join("\n");
    };
    /** same content? (order counts only inside the file, so both are written) */
    B.same = function (a, b) { return B.write(a) === B.write(b); };
    /** joins two lists: per address the later change wins, a deletion wins over anything not changed after it */
    B.merge = function (a, b, now) {
        var by = {}, order = [], del = Object.assign({}, a.del), out = { items: [], del: {} };
        Object.keys(b.del || {}).forEach(function (u) { del[u] = Math.max(del[u] || 0, b.del[u]); });
        [a, b].forEach(function (s) { s.items.forEach(function (x) { var k = "$" + x.u; if (!by[k]) { by[k] = x; order.push(k); } else if (x.m > by[k].m) by[k] = x; }); });
        order.forEach(function (k) { var x = by[k]; if (!(del[x.u] >= x.m && del[x.u])) { out.items.push(Object.assign({}, x)); delete del[x.u]; } });
        Object.keys(del).forEach(function (u) { if (!now || now - del[u] < DEL_KEEP) out.del[u] = del[u]; });
        return out;
    };
    B.remove = function (s, urls, now) { var k = {}; urls.forEach(function (u) { k["$" + u] = 1; }); s.items = s.items.filter(function (x) { if (!k["$" + x.u]) return true; s.del[x.u] = Math.max(now, x.m); return false; }); };
    /** adds or changes one; the old address is given when it is edited */
    B.put = function (s, x, now, old) {
        x = item(Object.assign({ c: now }, x)); if (!x) return null;
        x.m = Math.max(now, (s.del[x.u] || 0) + 1); delete s.del[x.u];
        var i = -1, j = -1; s.items.forEach(function (y, n) { if (y.u === (old || x.u)) i = n; if (y.u === x.u) j = n; });
        if (old && old !== x.u) { s.del[old] = now; if (j >= 0) { s.items.splice(j, 1); if (j < i) i--; } }
        if (i >= 0) s.items[i] = x; else s.items.unshift(x); return x;
    };
    /** [[path, how many in it and below, depth]] in the order of the file, parents before children */
    B.folders = function (items) {
        var c = {}, kids = { "": [] };
        items.forEach(function (x) { if (!x.g) return; var p = ""; x.g.split(SEP).forEach(function (n) { var q = p ? p + SEP + n : n; if (!("$" + q in c)) { c["$" + q] = 0; kids[q] = []; kids[p].push(q); } c["$" + q]++; p = q; }); });
        var out = []; (function walk(p, d) { kids[p].forEach(function (q) { out.push([q, c["$" + q], d]); walk(q, d + 1); }); })("", 0); return out;
    };
    B.inFolder = function (x, g) { return x.g === g || x.g.indexOf(g + SEP) === 0; };
    function fold(s) { return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    /** o = {q, g folder | "" all | "*star" | "*none", sort own|new|name|site} */
    B.view = function (items, o) {
        var w = fold(o.q || "").split(/\s+/).filter(Boolean), cmp = function (a, b) { return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }); };
        var L = items.filter(function (x) { if (o.g === "*star" ? !x.s : o.g === "*none" ? x.g : o.g && !B.inFolder(x, o.g)) return false; var h = w.length ? fold(x.t + " " + x.u + " " + x.g + " " + (x.n || "")) : ""; return w.every(function (y) { return h.indexOf(y) >= 0; }); });
        if (o.sort === "new") L.sort(function (a, b) { return b.c - a.c; }); else if (o.sort === "name") L.sort(function (a, b) { return cmp(a.t, b.t); }); else if (o.sort === "site") L.sort(function (a, b) { return cmp(B.host(a.u), B.host(b.u)) || cmp(a.t, b.t); });
        return L;
    };
    root.MESBookmarks = B;
    if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof self !== "undefined" ? self : this);
