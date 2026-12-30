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

/* "My bookmarks" on mes.fm/fav: addresses of any site, kept in this browser (localStorage "mes-fav:bm"), saved to a file on the computer or the
   person's own cloud (MESCloud app "fav"; the file is the bookmarks HTML every browser imports, two devices are joined) and, encrypted only, to Hive
   (MESHiveStore app "fav", name "bookmarks"). They never go to mes.fm: not in the short link, the long link or the backup of the mes.fm pages. */
(function () {
    "use strict";
    var B = window.MESBookmarks, root = document.getElementById("fv"); if (!root || !B) return;
    var KEY = "mes-fav:bm", UI = "mes-fav:bmview", LINK = "mes-fav:bmlink", STEP = 120, esc = B.esc;
    function $(id) { return document.getElementById("bm-" + id); }
    function get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
    function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    function now() { return Math.floor(Date.now() / 1000); }
    function n(c, w) { return c.toLocaleString() + " " + w + (c === 1 ? "" : "s"); }
    var S = B.clean(get(KEY)), ui = Object.assign({ view: "tiles", sort: "own", g: "" }, get(UI) || {}), shown = STEP, editing = "", picking = false, picked = {}, cloud = null, linkReady = false, D = { name: "" }, synced = "";
    function keepUi() { put(UI, { view: ui.view, sort: ui.sort, g: ui.g }); }

    var tEl = null, tT = 0;
    function toast(m, undo) {
        if (tEl) tEl.remove(); clearTimeout(tT); tEl = document.createElement("div"); tEl.className = "fv-toast"; tEl.setAttribute("role", "status"); tEl.innerHTML = "<span>" + esc(m) + "</span>" + (undo ? "<button type='button'>Undo</button>" : "");
        if (undo) tEl.querySelector("button").onclick = function () { tEl.remove(); undo(); };
        document.body.appendChild(tEl); tT = setTimeout(function () { tEl.remove(); }, undo ? 7000 : 2600);
    }
    function text() { return B.write(S); }
    function dirty() { return text() !== synced; }
    function save(quiet) {
        if (!put(KEY, S)) toast("This browser has no room left for them. Save them to a file now, or they are lost when you close the page.");
        if (!quiet && cloud) cloud.changed(D); paint();
    }
    /* undo of a delete or a change: the old records come back as the newest change, so a synced copy does not remove them again */
    function restore(recs) { recs.slice().reverse().forEach(function (x) { B.put(S, x, now()); }); save(); }

    /* ---------- tabs: mes.fm pages | my bookmarks ---------- */
    function tab(on, quiet) {
        $("tabbm").setAttribute("aria-selected", String(on)); $("tabfav").setAttribute("aria-selected", String(!on));
        document.getElementById("fv-dash").hidden = on; document.getElementById("fv-sync").hidden = on; $("panel").hidden = !on; if (on) paint();
        if (!quiet) try { history.replaceState(null, "", location.pathname + location.search + (on ? "#bookmarks" : "")); } catch (e) { /* not allowed */ }
    }
    $("tabbm").onclick = function () { tab(true); }; $("tabfav").onclick = function () { tab(false); };
    root.querySelector(".bm-tabs").onkeydown = function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { var b = $("panel").hidden ? $("tabbm") : $("tabfav"); b.click(); b.focus(); } };

    /* ---------- painting ---------- */
    function icon(x) { var h = B.host(x.u); return '<span class="bm-ic" aria-hidden="true" style="--bh:' + B.hue(h) + '">' + esc((h.charAt(0) || "?").toUpperCase()) + "</span>"; }
    function editHtml(x) {
        return '<form class="bm-edit" data-u="' + esc(x.u) + '"><label>Name <input class="tu-input" name="t" maxlength="300" value="' + esc(x.t) + '"></label><label>Address <input class="tu-input" name="u" maxlength="4000" value="' + esc(x.u) + '"></label><label>Folder <input class="tu-input" name="g" list="bm-flist" value="' + esc(x.g) + '" placeholder="none"></label><label>Note <input class="tu-input" name="n" maxlength="1000" value="' + esc(x.n || "") + '"></label><div class="bm-ea"><button type="submit" class="tu-btn tu-btn--primary">Save</button><button type="button" class="tu-btn tu-btn--ghost" data-b="cancel">Cancel</button><button type="button" class="tu-btn tu-btn--ghost" data-b="del">Delete</button></div></form>';
    }
    function cardHtml(x) {
        if (editing === x.u) return '<li class="bm-card is-edit">' + editHtml(x) + "</li>";
        return '<li class="bm-card' + (x.s ? " is-star" : "") + (picked["$" + x.u] ? " is-on" : "") + '" data-u="' + esc(x.u) + '" draggable="true">'
            + '<a href="' + esc(x.u) + '" target="_blank" rel="noopener noreferrer" draggable="false" title="' + esc(x.t + "\n" + x.u) + '">' + icon(x) + '<span class="bm-tx"><b>' + esc(x.t) + "</b><small>" + esc(B.host(x.u)) + (x.g && ui.g !== x.g ? " · 📁 " + esc(x.g.split(" / ").pop()) : "") + "</small>" + (x.n ? '<em>' + esc(x.n) + "</em>" : "") + "</span></a>"
            + (picking ? '<input type="checkbox" class="bm-ck" aria-label="Choose ' + esc(x.t) + '"' + (picked["$" + x.u] ? " checked" : "") + ">" : '<span class="bm-ba"><button type="button" class="fv-ib" data-b="star" aria-pressed="' + !!x.s + '" aria-label="Star ' + esc(x.t) + '" title="Star">' + (x.s ? "★" : "☆") + '</button><button type="button" class="fv-ib" data-b="edit" aria-label="Change ' + esc(x.t) + '" title="Change name, folder, note, or delete">✎</button></span>') + "</li>";
    }
    function paint() {
        $("n").textContent = S.items.length ? S.items.length.toLocaleString() : "";
        if ($("panel").hidden) return;
        var fs = B.folders(S.items), stars = S.items.filter(function (x) { return x.s; }).length, none = S.items.filter(function (x) { return !x.g; }).length, L, h;
        if (ui.g && ui.g.charAt(0) !== "*" && !fs.some(function (f) { return f[0] === ui.g; }) || ui.g === "*star" && !stars || ui.g === "*none" && !none) ui.g = "";
        $("empty").hidden = !!S.items.length; $("body").hidden = !S.items.length;
        $("flist").innerHTML = fs.map(function (f) { return '<option value="' + esc(f[0]) + '">'; }).join("");
        var fq = $("fq").value.toLowerCase().trim(); $("fq").hidden = fs.length < 10;
        h = function (g, t, c, d) { return '<button type="button" data-g="' + esc(g) + '" aria-pressed="' + (ui.g === g) + '" style="--d:' + d + '"><span>' + t + "</span><b>" + c.toLocaleString() + "</b></button>"; };
        $("folders").innerHTML = h("", "All", S.items.length, 0) + (stars ? h("*star", "★ Starred", stars, 0) : "") + (none && fs.length ? h("*none", "Not in a folder", none, 0) : "") + fs.filter(function (f) { return !fq || f[0].toLowerCase().indexOf(fq) >= 0; }).map(function (f) { return h(f[0], "📁 " + esc(f[0].split(" / ").pop()), f[1], fq ? 0 : f[2]); }).join("");
        $("fsum").textContent = "Folders: " + (ui.g === "" ? "All" : ui.g === "*star" ? "Starred" : ui.g === "*none" ? "Not in a folder" : ui.g);
        L = B.view(S.items, { q: $("q").value, g: ui.g, sort: ui.sort }); $("sort").value = ui.sort;
        $("list").className = "bm-list is-" + ui.view; root.querySelectorAll("#bm-view button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === ui.view)); });
        $("list").innerHTML = L.slice(0, shown).map(cardHtml).join("");
        $("count").textContent = L.length ? n(L.length, "bookmark") + (L.length > shown ? ", the first " + shown + " shown" : "") : "Nothing matches.";
        $("more").hidden = L.length <= shown;
        $("pick").setAttribute("aria-pressed", String(picking)); $("pick").textContent = picking ? "Stop choosing" : "Choose several"; $("bulk").hidden = !picking;
        var pn = chosen().length; $("bulkn").textContent = pn ? pn + " chosen" : "Tick the ones you want"; root.querySelectorAll("#bm-bulk [data-p]").forEach(function (b) { b.disabled = b.dataset.p !== "all" && !pn; });
        paint.L = L;
    }
    function find(u) { for (var i = 0; i < S.items.length; i++) if (S.items[i].u === u) return S.items[i]; return null; }
    function chosen() { return S.items.filter(function (x) { return picked["$" + x.u]; }); }
    function del(list) { var old = list.map(function (x) { return Object.assign({}, x); }); B.remove(S, list.map(function (x) { return x.u; }), now()); editing = ""; save(); toast("Deleted " + (old.length === 1 ? old[0].t : n(old.length, "bookmark")), function () { restore(old); }); }
    function move(list, g) { g = B.folder(g); list.forEach(function (x) { B.put(S, Object.assign({}, x, { g: g }), now(), x.u); }); save(); toast(g ? "Moved to " + g : "Out of the folder"); }

    /* ---------- actions ---------- */
    $("add").onsubmit = function (e) {
        e.preventDefault(); var u = B.url($("u").value); if (!u) { toast("That is not a web address. It looks like example.com or https://example.com/page"); $("u").focus(); return; }
        var had = find(u), g = B.folder($("g").value) || (had ? had.g : ui.g && ui.g.charAt(0) !== "*" ? ui.g : ""), x = B.put(S, Object.assign({}, had || {}, { u: u, t: $("t").value || (had && had.t) || "", g: g }), now());
        $("u").value = $("t").value = ""; shown = Math.max(shown, STEP); save(); toast((had ? "Changed " : "Added ") + x.t); $("u").focus();
    };
    $("list").onclick = function (e) {
        var li = e.target.closest("li"), b = e.target.closest("[data-b]"), f = e.target.closest("form"), x = find(li && li.dataset.u || f && f.dataset.u); if (!li || !x) return;
        if (picking) { e.preventDefault(); if (picked["$" + x.u]) delete picked["$" + x.u]; else picked["$" + x.u] = 1; setTimeout(paint, 0); return; }
        if (!b) return; var a = b.dataset.b;
        if (a === "star") { B.put(S, Object.assign({}, x, { s: x.s ? 0 : 1 }), now(), x.u); save(); }
        else if (a === "edit") { editing = x.u; paint(); var i = $("list").querySelector(".bm-edit input"); if (i) i.focus(); }
        else if (a === "cancel") { editing = ""; paint(); }
        else if (a === "del") del([x]);
    };
    $("list").onsubmit = function (e) {
        e.preventDefault(); var f = e.target, x = find(f.dataset.u), u = B.url(f.u.value); if (!x) return; if (!u) { toast("That is not a web address."); f.u.focus(); return; }
        B.put(S, Object.assign({}, x, { u: u, t: f.t.value, g: f.g.value, n: f.n.value }), now(), x.u); editing = ""; save(); toast("Saved");
    };
    $("list").onkeydown = function (e) { if (e.key === "Escape" && editing) { editing = ""; paint(); } };
    $("folders").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { ui.g = b.dataset.g; shown = STEP; keepUi(); paint(); if (matchMedia("(max-width:760px)").matches) $("fbox").open = false; } };
    $("fq").oninput = paint; $("q").oninput = function () { shown = STEP; paint(); }; $("sort").onchange = function () { ui.sort = this.value; keepUi(); paint(); };
    $("view").onclick = function (e) { var b = e.target.closest("[data-v]"); if (b) { ui.view = b.dataset.v; keepUi(); paint(); } };
    $("more").onclick = function () { shown += STEP * 3; paint(); };
    $("pick").onclick = function () { picking = !picking; picked = {}; editing = ""; paint(); };
    $("bulk").onclick = function (e) {
        var b = e.target.closest("[data-p]"); if (!b) return; var a = b.dataset.p, L = chosen();
        if (a === "all") { paint.L.forEach(function (x) { picked["$" + x.u] = 1; }); paint(); }
        else if (a === "del") { picked = {}; del(L); }
        else if (a === "move") { var g = prompt("Move " + n(L.length, "bookmark") + " to which folder?\nType a name; “ / ” makes a folder inside another one. Empty = no folder.", ui.g && ui.g.charAt(0) !== "*" ? ui.g : ""); if (g != null) { picked = {}; move(L, g); } }
        else if (a === "file") download(B.write({ items: L, del: {} }), "bookmarks-some.html");
    };
    /* drag a bookmark onto a folder, or a link from anywhere / a bookmarks file onto the page */
    $("list").addEventListener("dragstart", function (e) { var li = e.target.closest && e.target.closest("li[data-u]"); if (li) { e.dataTransfer.setData("text/x-mes-bm", li.dataset.u); e.dataTransfer.setData("text/uri-list", li.dataset.u); } });
    $("panel").addEventListener("dragover", function (e) { e.preventDefault(); });
    $("panel").addEventListener("drop", function (e) {
        var dt = e.dataTransfer, own = dt.getData("text/x-mes-bm"), f = e.target.closest("[data-g]"), g = f && f.dataset.g.charAt(0) !== "*" ? f.dataset.g : null;
        if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !dt.files.length) return; e.preventDefault();
        if (own) { var x = find(own); if (x && g != null) move([x], g); return; }
        if (dt.files.length) { importFile(dt.files[0]); return; }
        var u = B.url((dt.getData("text/uri-list") || dt.getData("text/plain")).split("\n")[0]); if (u) { $("u").value = u; $("g").value = g || ""; $("t").focus(); }
    });

    /* ---------- the browser's bookmarks file ---------- */
    function download(s, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([s], { type: "text/html;charset=utf-8" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
    $("export").onclick = function () { if (!S.items.length) { toast("There are no bookmarks yet."); return; } download(B.write({ items: S.items, del: {} }), "bookmarks-" + new Date().toISOString().slice(0, 10) + ".html"); };
    function bringIn(p) {
        var before = S, had = {}, add = 0; S.items.forEach(function (x) { had["$" + x.u] = 1; });
        /* an import is a wish of now: what was deleted here earlier comes back */
        S = B.clean({ items: S.items, del: S.del }); p.items.forEach(function (x) { if (had["$" + x.u]) return; add++; delete S.del[x.u]; x.m = Math.max(x.m, before.del[x.u] ? now() : 0); S.items.push(x); });
        save(); tab(true); return add;
    }
    function importFile(f) {
        if (!f) return; if (f.size > 60e6) { toast("That file is too big for a bookmarks file."); return; }
        f.text().then(function (t) {
            if (!B.isFile(t)) { toast("That is not a bookmarks file. In your browser, use Export bookmarks: it makes a .html file."); return; }
            var p = B.parse(t), a = bringIn(p), rest = []; if (p.items.length - a) rest.push(n(p.items.length - a, "bookmark") + " you already had"); if (p.dup) rest.push(n(p.dup, "double") + " joined"); if (p.left) rest.push(p.left + " left out that are not web pages");
            $("msg").hidden = false; $("msg").textContent = "Brought in " + n(a, "bookmark") + (rest.length ? " (" + rest.join(", ") + ")" : "") + ".";
        }, function () { toast("That file could not be read."); });
    }
    root.querySelectorAll(".bm-imp").forEach(function (b) { b.onclick = function () { $("file").value = ""; $("file").click(); }; }); $("file").onchange = function () { importFile(this.files[0]); };

    /* ---------- the button for the bookmarks bar: opens this page with the page's address after the "#", which browsers never send ---------- */
    $("let").href = "javascript:(function(){window.open('https://mes.fm/fav#add='+encodeURIComponent(JSON.stringify([location.href,document.title])),'_blank')})()";
    $("let").onclick = function (e) { e.preventDefault(); toast("Drag this button up to your bookmarks bar, then press it there on any page."); };
    function fromHash() {
        var h = location.hash, m = /^#add=(.+)$/.exec(h); if (h === "#bookmarks") { tab(true, true); return; } if (!m) return;
        try { var a = JSON.parse(decodeURIComponent(m[1])), u = B.url(a[0]); if (u) { tab(true); $("u").value = u; $("t").value = String(a[1] || "").slice(0, 300); $("msg").hidden = false; $("msg").textContent = "Pick a folder if you like, then press Add."; $("add").querySelector("button").focus(); } } catch (e) { /* not ours */ }
    }
    window.addEventListener("hashchange", fromHash);

    /* ---------- a file on this computer / own cloud ---------- */
    if (window.MESCloud) cloud = MESCloud.attach({
        app: "fav", folder: "MES Apps/Favourites", what: "bookmarks file", title: "Bookmarks", defExt: "html", exts: [".html", ".htm"], accept: [{ description: "Bookmarks", accept: { "text/html": [".html", ".htm"] } }],
        btnClass: "tu-btn tu-btn--primary", before: $("cloudend"), toast: toast, doc: function () { return D; }, name: function () { return D.name || "My bookmarks.html"; },
        bytes: function () { var t = text(); D.sending = t; return Promise.resolve(new TextEncoder().encode(t)); },
        dirty: dirty, markDirty: function () { synced = ""; }, saved: function (d, name) { if (name) D.name = name; if (D.sending != null) synced = D.sending; setTimeout(keepLink, 0); },
        /* a file that is opened is joined with what is here: opening can't lose bookmarks */
        open: function (u8, name) { D.name = name; return joinFile(u8).then(function () { setTimeout(function () { keepLink(); if (dirty()) cloud.changed(D); }, 0); return D; }); }, merge: function (u8) { return joinFile(u8); }
    }); else $("cloudrow").hidden = true;
    /* the link to the file survives a reload; "s" says whether the last change had reached it */
    function sum(t) { for (var h = 7, i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; }
    function keepLink() { var l = cloud && cloud.link(D); if (!l) { try { localStorage.removeItem(LINK); } catch (e) { /* blocked */ } return; } put(LINK, { p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir, s: sum(synced) }); }
    (function () {
        var k = cloud && get(LINK); if (!k) { linkReady = true; return; }
        function on(ref) { D = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; synced = sum(text()) === k.s ? text() : ""; linkReady = true; cloud.refresh(); cloud.check(D); if (dirty()) cloud.changed(D); }
        if (k.p !== "file") { on(k.ref); return; } if (!k.hid || !window.indexedDB) return;
        var q = indexedDB.open("mes-cloud", 1); q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
        q.onsuccess = function () { try { var g = q.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; on(g.result); } else linkReady = true; }; } catch (e) { linkReady = true; } };
    })();
    window.addEventListener("pagehide", function () { if (linkReady) keepLink(); });
    function joinFile(u8) {
        var t = new TextDecoder().decode(u8); if (t.trim() && !B.isFile(t)) return Promise.reject(new Error("That is not a bookmarks file."));
        var p = B.parse(t), was = S.items.length; S = B.merge(S, { items: p.items, del: p.del }, now()); synced = t; save(true); if (S.items.length !== was) toast(n(S.items.length, "bookmark") + " now"); return Promise.resolve();
    }
    window.addEventListener("storage", function (e) { if (e.key === KEY) { S = B.clean(get(KEY)); paint(); } });

    /* ---------- Hive: always encrypted, because a list of bookmarks says a lot about a person and Hive never forgets ---------- */
    var H = window.MESHive, HS = window.MESHiveStore, hb = false, saves = [];
    function hs(m, c) { $("hvmsg").textContent = m || ""; $("hvmsg").className = "fv-linknote fv-hv-msg" + (c ? " is-" + c : ""); }
    function run(p) { hb = true; return p.catch(function (e) { hs(e && e.code === "cancel" ? "Cancelled." : e && e.message || "Something went wrong.", "err"); }).then(function () { hb = false; }); }
    function hvUser() {
        var u = H && H.user(); if (!H || !HS) { hs("The Hive part did not load. Reload the page to try again.", "err"); return; } $("hvmain").hidden = !u;
        $("hvuser").innerHTML = u ? "<span>Logged in as <b>@" + esc(u.name) + '</b></span> <button type="button" class="tu-btn tu-btn--ghost">Log out</button>' : '<form class="fv-hv-login"><input class="tu-input" placeholder="Your Hive username" aria-label="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"><button type="submit" class="tu-btn tu-btn--primary">Log in with Keychain</button></form>';
        if (u) { $("hvhelp").innerHTML = ""; $("hvuser").querySelector("button").onclick = function () { H.logout(); }; }
        else { $("hvuser").querySelector("form").onsubmit = function (e) { e.preventDefault(); hs("Confirm in Hive Keychain…"); H.login(this.querySelector("input").value.trim()).then(function () { hs(""); }, function (x) { hs(x.message, "err"); if (x.code === "nokeychain") $("hvhelp").innerHTML = H.helpHtml(); }); }; }
    }
    $("hive").addEventListener("toggle", function () { if (this.open) hvUser(); });
    if (H) H.onChange(function () { saves = []; $("hvlist").innerHTML = ""; if ($("hive").open) hvUser(); });
    if (HS && HS.encModeUI) HS.encModeUI($("hvenc"), function () { });
    $("hvsave").onclick = function () {
        if (hb) return; if (!S.items.length) { hs("There are no bookmarks yet.", "err"); return; }
        if (!HS.canEncrypt()) { hs("The Keychain phone app can't use your memo key. Pick Passphrase above to lock the save with a passphrase instead.", "err"); return; }
        run(HS.save("fav", "bookmarks", { v: 1, h: B.write({ items: S.items, del: {} }) }, { encrypt: true, onProgress: function (m) { hs(m); } }).then(function (r) { hs("Saved " + n(S.items.length, "bookmark") + " to Hive, encrypted (" + (r.bytes / 1024).toFixed(1) + " KB).", "ok"); }));
    };
    $("hvload").onclick = function () {
        if (hb) return; hs("Looking for your saves on Hive…");
        run(HS.list(H.user().name, { app: "fav" }).then(function (a) {
            saves = a.filter(function (s) { return s.name === "bookmarks" && s.complete; }).slice(0, 10); hs(saves.length ? "" : "No bookmarks saved on this account yet.");
            $("hvlist").innerHTML = saves.map(function (s, i) { return '<li><span class="fv-hb-when"><b>' + esc(new Date(/Z$/.test(s.time) ? s.time : s.time + "Z").toLocaleString()) + "</b><small>" + esc(HS.lockLabel(s)) + '</small></span><button type="button" class="tu-btn tu-btn--primary" data-i="' + i + '">Add to mine</button></li>'; }).join("");
        }));
    };
    $("hvlist").onclick = function (e) { var b = e.target.closest("[data-i]"); if (!b || hb) return; hs("Confirm in Keychain, or type your passphrase, to unlock it…"); run(HS.load(saves[+b.dataset.i]).then(function (d) { if (!d || typeof d.h !== "string") throw new Error("That save could not be read."); hs("Added " + n(bringIn(B.parse(d.h)), "bookmark") + " you didn't have.", "ok"); })); };

    if (matchMedia("(max-width:760px)").matches) $("fbox").open = false;
    paint(); fromHash();
    window.MESBookmarksDebug = { state: function () { return S; }, dirty: dirty, join: joinFile, bringIn: bringIn, cloud: function () { return cloud; } };
})();

/* MES Favourites (mes.fm/fav). Groups of page tiles you can drag, copy, rename and fold; everything is stored in this browser
   (localStorage "mes-fav:v1") and carried to another device by a link that contains the list (?s=1<base64url JSON>).
   The page index and search engine come from /main_js/site-search.js (window.MESSearch, pre_js). */
(function () {
    "use strict";
    var S = window.MESSearch, KEY = "mes-fav:v1";
    var root = document.getElementById("fv");
    if (!root || !S) return;
    function $(id) { return document.getElementById(id); }
    var qEl = $("fv-q"), toEl = $("fv-to"), statusEl = $("fv-status"), resEl = $("fv-res"), moreBtn = $("fv-more"),
        groupsEl = $("fv-groups"), noticeEl = $("fv-notice"), linkEl = $("fv-link"), linkNote = $("fv-linknote"), foldBtn = $("fv-fold"), starterBtn = $("fv-starter");
    var esc = S.esc, byPath = {}, indexReady = false;
    var STARTERS = ["/percentagecalculator", "/gradecalculator", "/gpacalculator", "/timer", "/speedreader", "/moon", "/emoji", "/calculator", "/clock", "/pdf"];
    var PER = 8, shown = PER, state = load(), query = "", lastRes = null;
    /* view options, per browser: mes-fav:view (tiles | list | compact | table), mes-fav:clean ("1" = hide the drag / copy / remove controls), mes-fav:sort (table) */
    function lsGet(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
    var VIEWS = ["tiles", "list", "compact", "table"], view = lsGet("mes-fav:view", "tiles"), cleanView = lsGet("mes-fav:clean", "0") === "1", sortBy = lsGet("mes-fav:sort", "");
    if (VIEWS.indexOf(view) < 0) view = "tiles";

    /* ---------- state ---------- */
    function uid() { return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    function fresh() { return { v: 1, groups: [{ id: uid(), name: "Favourites", open: true, items: [] }], to: "" }; }
    function clean(s) {
        if (!s || !Array.isArray(s.groups) || !s.groups.length) return fresh();
        s.groups = s.groups.filter(function (g) { return g && typeof g === "object"; }).map(function (g) {
            var seen = {};
            return { id: String(g.id || uid()), name: String(g.name || "Group").slice(0, 60), open: g.open !== false,
                items: (Array.isArray(g.items) ? g.items : []).filter(function (p) { p = String(p); if (!/^\/(?!\/)[^\s\\]*$/.test(p) || seen[p]) return false; seen[p] = 1; return true; }).map(String) };
        });
        if (!s.groups.length) return fresh();
        return s;
    }
    function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return fresh(); } }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } updateLink(); scheduleSync(); }
    function groupBy(id) { for (var i = 0; i < state.groups.length; i++) if (state.groups[i].id === id) return state.groups[i]; return null; }
    function total() { return state.groups.reduce(function (n, g) { return n + g.items.length; }, 0); }
    function inGroups(path) { return state.groups.filter(function (g) { return g.items.indexOf(path) !== -1; }); }

    /* ---------- sharing ---------- */
    function b64e(str) { return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
    function b64d(str) { str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "="; return decodeURIComponent(escape(atob(str))); }
    function pack(st) { return "1" + b64e(JSON.stringify(st.groups.map(function (g) { return [g.name, g.items]; }))); }
    function unpack(s) {
        if (!s || s.charAt(0) !== "1") return null;
        try {
            var arr = JSON.parse(b64d(s.slice(1)));
            return clean({ groups: arr.map(function (a) { return { name: a[0], items: a[1], open: true }; }) });
        } catch (e) { return null; }
    }
    function linkUrl() { return location.origin + "/fav?s=" + pack(state); }
    function updateLink() {
        var u = linkUrl(); linkEl.value = u;
        linkNote.textContent = u.length > 6000 ? "This link is long (" + u.length + " characters). It should still work in a browser, but some apps cut long links: use the backup file as well." :
            total() ? total() + " page" + (total() === 1 ? "" : "s") + " in " + state.groups.length + " group" + (state.groups.length === 1 ? "" : "s") + "." : "Add a few pages first.";
    }
    function copyText(t, msg) {
        function done() { toast(msg || "Copied"); }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
        function fallback() { linkEl.focus(); linkEl.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Press Ctrl/Cmd+C to copy"); } }
    }

    /* ---------- toast + menu ---------- */
    var toastEl = null, toastT;
    function toast(msg, undo) {
        if (toastEl) toastEl.remove(); clearTimeout(toastT);
        toastEl = document.createElement("div"); toastEl.className = "fv-toast"; toastEl.setAttribute("role", "status");
        toastEl.innerHTML = "<span>" + esc(msg) + "</span>" + (undo ? "<button type='button'>Undo</button>" : "");
        if (undo) toastEl.querySelector("button").onclick = function () { undo(); if (toastEl) toastEl.remove(); toastEl = null; };
        document.body.appendChild(toastEl);
        toastT = setTimeout(function () { if (toastEl) toastEl.remove(); toastEl = null; }, undo ? 7000 : 2200);
    }
    var menuEl = null;
    function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function openMenu(anchor, head, entries) {
        closeMenu();
        menuEl = document.createElement("div"); menuEl.className = "fv-menu"; menuEl.setAttribute("role", "menu");
        menuEl.innerHTML = '<div class="fv-mh">' + esc(head) + "</div>" + entries.map(function (e, i) {
            return '<button type="button" role="menuitem" data-i="' + i + '"' + (e.off ? " disabled" : "") + ">" + esc(e.label) + "</button>";
        }).join("");
        document.body.appendChild(menuEl);
        var r = anchor.getBoundingClientRect(), x = r.left + window.scrollX, y = r.bottom + window.scrollY + 4;
        menuEl.style.left = Math.max(6, Math.min(x, window.scrollX + document.documentElement.clientWidth - menuEl.offsetWidth - 6)) + "px"; menuEl.style.top = y + "px";
        menuEl.onclick = function (ev) { var b = ev.target.closest("button[data-i]"); if (!b || b.disabled) return; var f = entries[Number(b.getAttribute("data-i"))].run; closeMenu(); f(); };
        var first = menuEl.querySelector("button:not([disabled])"); if (first) first.focus();
        menuEl.onkeydown = function (ev) {
            if (ev.key === "Escape") { closeMenu(); anchor.focus(); }
            else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
                var bs = [].slice.call(menuEl.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement);
                bs[(i + (ev.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus(); ev.preventDefault();
            }
        };
    }
    document.addEventListener("mousedown", function (e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });

    /* ---------- model actions ---------- */
    function addTo(path, gid) {
        var g = groupBy(gid) || state.groups[0];
        if (g.items.indexOf(path) !== -1) { toast("Already in " + g.name); return false; }
        g.items.push(path); g.open = true; state.to = g.id; save(); render(); return true;
    }
    function removeFrom(path, gid) {
        var g = groupBy(gid), i = g ? g.items.indexOf(path) : -1; if (i < 0) return;
        g.items.splice(i, 1); save(); render();
        toast("Removed " + titleOf(path), function () { var g2 = groupBy(gid); if (g2 && g2.items.indexOf(path) === -1) { g2.items.splice(Math.min(i, g2.items.length), 0, path); save(); render(); } });
    }
    function newGroup(name) {
        var g = { id: uid(), name: name || "New group", open: true, items: [] };
        state.groups.push(g); state.to = g.id; save(); render(); return g;
    }
    function deleteGroup(gid) {
        var i = state.groups.findIndex(function (g) { return g.id === gid; }); if (i < 0) return;
        var g = state.groups[i];
        if (state.groups.length === 1) { toast("Keep at least one group"); return; }
        state.groups.splice(i, 1); save(); render();
        toast("Deleted group " + g.name, function () { state.groups.splice(Math.min(i, state.groups.length), 0, g); save(); render(); });
    }
    function titleOf(p) { var it = byPath[p]; return it ? it.title : p; }

    /* ---------- rendering ---------- */
    function thumb(it, p) {
        var t = it && it.thumb;
        return '<span class="fv-th" aria-hidden="true">' + (t ? '<img src="' + esc(t) + '" alt="" loading="lazy" width="96" height="96" onerror="this.remove()">' : "") + (t ? "" : esc((it ? it.title : p).charAt(0).toUpperCase())) + "</span>";
    }
    function tileHtml(p, g) {
        var it = byPath[p], title = it ? it.title : p.replace(/^\//, "") || "Home";
        return '<div class="fv-tile" data-p="' + esc(p) + '" data-g="' + esc(g.id) + '">' +
            '<button type="button" class="fv-grip" aria-label="Move ' + esc(title) + ': drag, or use the arrow keys" title="Drag to move (Alt: copy). Arrow keys also work.">&#8942;&#8942;</button>' +
            '<span class="fv-tools"><button type="button" class="fv-ib fv-cp" aria-label="Copy ' + esc(title) + ' to another group" title="Also put it in another group">&#10064;</button><button type="button" class="fv-ib fv-rm" aria-label="Remove ' + esc(title) + ' from this group" title="Remove">&times;</button></span>' +
            '<a href="' + esc(p) + '" draggable="false">' + thumb(it, p) + '<span class="fv-tt">' + esc(title) + "</span></a></div>";
    }
    function match(p, terms) {
        var it = byPath[p], hay = S.norm((it ? it.title + " " + it.where + " " + it.desc : "") + " " + p);
        return terms.every(function (t) { return hay.indexOf(t) !== -1; });
    }
    function tableHtml(terms) {
        var rows = [], n = 0;
        state.groups.forEach(function (g) { g.items.forEach(function (p) { if (!terms.length || match(p, terms)) rows.push({ p: p, g: g, n: n++ }); }); });
        if (!rows.length) return terms.length ? "" : '<p class="tu-card fv-empty-all">No pages yet. Search above and press Add.</p>';
        var key = sortBy.split(":")[0], dir = sortBy.split(":")[1] === "d" ? -1 : 1;
        function val(r) { var it = byPath[r.p]; return key === "title" ? (it ? it.title : r.p) : key === "sec" ? (it ? it.catLabel || "" : "") : key === "url" ? r.p : key === "group" ? r.g.name : ""; }
        if (key) rows.sort(function (a, b) { var x = val(a).toLowerCase(), y = val(b).toLowerCase(); return x < y ? -dir : x > y ? dir : a.n - b.n; });
        function th(k, label) {
            var on = key === k, sort = on ? (dir > 0 ? "ascending" : "descending") : "none";
            return '<th scope="col" aria-sort="' + sort + '"><button type="button" class="fv-sort" data-k="' + k + '" title="Sort by ' + label.toLowerCase() + ' (click again to reverse, a third time for your own order)">' + label + (on ? (dir > 0 ? " &#9650;" : " &#9660;") : "") + "</button></th>";
        }
        var canDrag = !cleanView, locked = !!key || terms.length > 0, SORTN = { title: "Page", sec: "Section", url: "URL", group: "Group" };
        var note = !canDrag ? "" : terms.length ? '<p class="fv-tnote">Clear the search to drag rows into a new order.</p>' :
            key ? '<p class="fv-tnote">Sorted by ' + SORTN[key] + '. Dragging uses your own order: <button type="button" class="fv-ownord">Use my own order</button> (or just grab a handle).</p>' :
            '<p class="fv-tnote fv-tnote--tip">Drag the &#8942;&#8942; handle to move a row (into another group too). Keyboard: focus a handle, then Up / Down, Home / End.</p>';
        return note + '<div class="fv-twrap"><table class="fv-table' + (locked ? " is-locked" : "") + '"><thead><tr>' + (canDrag ? '<th scope="col" class="fv-tgc"><span class="fv-sr">Move</span></th>' : "") + th("title", "Page") + th("sec", "Section") + th("url", "URL") + th("group", "Group") + (cleanView ? "" : '<th scope="col"><span class="fv-sr">Remove</span></th>') + "</tr></thead><tbody>" +
            rows.map(function (r) {
                var it = byPath[r.p], title = it ? it.title : r.p.replace(/^\//, "") || "Home";
                var gl = !canDrag ? "" : '<td class="fv-tgc"><button type="button" class="fv-grip fv-tgrip"' + (locked ? ' aria-disabled="true"' : "") + ' aria-label="Move ' + esc(title) + (locked ? (terms.length ? ": clear the search first" : ": switches to your own order") : ": drag, or use the up and down arrow keys") + '" title="' + (locked ? (terms.length ? "Clear the search to reorder" : "Sorted: press to switch to your own order, then drag") : "Drag to move (also into another group). Up / Down keys also work.") + '">&#8942;&#8942;</button></td>';
                return '<tr class="fv-trow" data-p="' + esc(r.p) + '" data-g="' + esc(r.g.id) + '">' + gl + '<td class="fv-tdt"><a href="' + esc(r.p) + '">' + thumb(it, r.p) + "<span>" + esc(title) + "</span></a></td><td>" + esc(it ? it.catLabel || "" : "") + '</td><td class="fv-tdu">' + esc(r.p) + "</td><td>" + esc(r.g.name) + "</td>" +
                    (cleanView ? "" : '<td><button type="button" class="fv-ib fv-trm" data-p="' + esc(r.p) + '" data-g="' + esc(r.g.id) + '" aria-label="Remove ' + esc(title) + " from " + esc(r.g.name) + '" title="Remove">&times;</button></td>') + "</tr>";
            }).join("") + "</tbody></table></div>";
    }
    function paintViewBar() {
        [].forEach.call(document.querySelectorAll("#fv-view [data-v]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === view)); });
        var c = $("fv-clean"); if (c) c.setAttribute("aria-pressed", String(cleanView));
        foldBtn.hidden = view === "table";
    }
    function render() {
        var terms = S.norm(query).split(" ").filter(Boolean), filtering = terms.length > 0, shownTiles = 0;
        groupsEl.className = "fv-groups fv-v-" + view + (cleanView ? " fv-clean" : "");
        paintViewBar();
        if (view === "table") groupsEl.innerHTML = tableHtml(terms) || '<p class="tu-card fv-empty-all">Nothing in your favourites matches &ldquo;' + esc(query) + "&rdquo;.</p>";
        else groupsEl.innerHTML = state.groups.map(function (g) {
            var items = filtering ? g.items.filter(function (p) { return match(p, terms); }) : g.items;
            if (filtering && !items.length) return "";
            shownTiles += items.length;
            var closed = !g.open && !filtering;
            return '<section class="fv-group' + (closed ? " is-closed" : "") + '" data-g="' + esc(g.id) + '" aria-label="' + esc(g.name) + '">' +
                '<div class="fv-ghead"><button type="button" class="fv-grip fv-ggrip" aria-label="Move group ' + esc(g.name) + ': drag, or use the up and down arrow keys" title="Drag to reorder groups">&#8942;&#8942;</button>' +
                '<button type="button" class="fv-gt" aria-expanded="' + (!closed) + '"><span class="fv-chev" aria-hidden="true">&#9662;</span><span class="fv-gname">' + esc(g.name) + '</span><span class="fv-gn">' + g.items.length + "</span></button>" +
                '<button type="button" class="fv-ib fv-ren" aria-label="Rename group ' + esc(g.name) + '" title="Rename">&#9998;</button><button type="button" class="fv-ib fv-del" aria-label="Delete group ' + esc(g.name) + '" title="Delete group">&#128465;</button></div>' +
                '<div class="fv-gbody">' + (items.length ? items.map(function (p) { return tileHtml(p, g); }).join("") : '<p class="fv-empty">Empty. Search above and press Add, or drag tiles here.</p>') + "</div></section>";
        }).join("") || '<p class="tu-card fv-empty-all">Nothing in your favourites matches &ldquo;' + esc(query) + "&rdquo;.</p>";
        toEl.innerHTML = state.groups.map(function (g) { return '<option value="' + esc(g.id) + '"' + (g.id === state.to ? " selected" : "") + ">" + esc(g.name) + "</option>"; }).join("");
        if (!groupBy(state.to)) state.to = state.groups[0].id;
        var anyOpen = state.groups.some(function (g) { return g.open; });
        foldBtn.textContent = anyOpen ? "Collapse all" : "Expand all";
        starterBtn.hidden = total() > 0 || !indexReady;
        if (lastRes) paintResults();
        if (filtering) statusNote(shownTiles);
    }
    function statusNote(n) { /* shown inside the results status line */ }

    /* ---------- search + results ---------- */
    function doSearch() {
        query = qEl.value;
        shown = PER;
        var q = query.trim();
        if (!q) { lastRes = null; resEl.innerHTML = ""; moreBtn.hidden = true; statusEl.textContent = indexReady ? "" : "Loading the page index…"; render(); return; }
        if (!indexReady) { statusEl.textContent = "Loading the page index…"; return; }
        lastRes = S.search(q, ""); paintResults(); render();
    }
    function paintResults() {
        var r = lastRes, items = r.items.filter(function (x) { return x.path !== "/fav"; }), show = items.slice(0, shown);
        statusEl.textContent = items.length ? (r.partial ? "No exact match; closest pages: " : "") + items.length + " page" + (items.length === 1 ? "" : "s") + " on mes.fm" + (state.groups.length ? ". Press Add to put one in the chosen group." : ".") : "No pages found. Try fewer or different words.";
        resEl.innerHTML = show.map(function (it) {
            var gs = inGroups(it.path), t = it.thumb ? '<img src="' + esc(it.thumb) + '" alt="" loading="lazy" width="96" height="96" onerror="this.remove()">' : esc(it.title.charAt(0).toUpperCase());
            return '<li class="fv-r"><span class="fv-th" aria-hidden="true">' + t + '</span><div class="fv-rb"><a class="fv-rt" href="' + esc(it.path) + '">' + S.highlight(it.title, r.terms) + '</a><span class="fv-rw">' + esc(it.catLabel + (it.where ? " · " + it.where : "")) + (gs.length ? " · in " + esc(gs.map(function (g) { return g.name; }).join(", ")) : "") + "</span></div>" +
                '<button type="button" class="tu-btn tu-btn--primary fv-add' + (gs.length ? " is-in" : "") + '" data-p="' + esc(it.path) + '" aria-label="Add ' + esc(it.title) + ' to favourites">' + (gs.length ? "+ Add again" : "+ Add") + "</button></li>";
        }).join("");
        moreBtn.hidden = items.length <= shown;
    }
    resEl.addEventListener("click", function (e) {
        var b = e.target.closest(".fv-add"); if (!b) return;
        var p = b.getAttribute("data-p"), g = groupBy(toEl.value) || state.groups[0];
        if (addTo(p, g.id)) toast("Added " + titleOf(p) + " to " + g.name);
    });
    moreBtn.onclick = function () { shown += PER * 2; paintResults(); };
    var st;
    qEl.addEventListener("input", function () { clearTimeout(st); st = setTimeout(doSearch, 120); });
    qEl.addEventListener("keydown", function (e) { if (e.key === "Escape") { qEl.value = ""; doSearch(); } });
    toEl.addEventListener("change", function () { state.to = toEl.value; save(); });

    /* ---------- group / tile controls ---------- */
    groupsEl.addEventListener("click", function (e) {
        var srt = e.target.closest(".fv-sort");
        if (srt) {
            var k = srt.getAttribute("data-k"), cur = sortBy.split(":");
            sortBy = cur[0] !== k ? k + ":a" : cur[1] === "a" ? k + ":d" : "";
            lsSet("mes-fav:sort", sortBy); render();
            var nb = groupsEl.querySelector('.fv-sort[data-k="' + k + '"]'); if (nb) nb.focus(); return;
        }
        var own = e.target.closest(".fv-ownord"), lg = e.target.closest('.fv-tgrip[aria-disabled="true"]');
        if (own || (lg && !query.trim())) { useOwnOrder(lg && lg.closest(".fv-trow")); return; }
        var trm = e.target.closest(".fv-trm");
        if (trm) { removeFrom(trm.getAttribute("data-p"), trm.getAttribute("data-g")); return; }
        var tile = e.target.closest(".fv-tile"), grp = e.target.closest(".fv-group");
        if (!grp) return;
        var gid = grp.getAttribute("data-g"), g = groupBy(gid);
        if (e.target.closest(".fv-rm") && tile) { removeFrom(tile.getAttribute("data-p"), gid); return; }
        if (e.target.closest(".fv-cp") && tile) {
            var p = tile.getAttribute("data-p"), btn = e.target.closest(".fv-cp");
            var ents = state.groups.filter(function (x) { return x.id !== gid; }).map(function (x) { return { label: (x.items.indexOf(p) !== -1 ? "✓ " : "") + x.name, off: x.items.indexOf(p) !== -1, run: function () { addTo(p, x.id); toast("Copied to " + x.name); } }; });
            ents.push({ label: "+ New group…", run: function () { var n = prompt("Name of the new group", ""); if (n === null) return; var ng = newGroup(n.trim() || "New group"); addTo(p, ng.id); } });
            openMenu(btn, "Also put it in…", ents); return;
        }
        if (e.target.closest(".fv-gt")) { g.open = !g.open; save(); render(); return; }
        if (e.target.closest(".fv-ren")) { rename(grp, g); return; }
        if (e.target.closest(".fv-del")) { deleteGroup(gid); return; }
    });
    function rename(grp, g) {
        var head = grp.querySelector(".fv-ghead"), gt = head.querySelector(".fv-gt");
        var inp = document.createElement("input"); inp.type = "text"; inp.className = "tu-input fv-gedit"; inp.value = g.name; inp.maxLength = 60; inp.setAttribute("aria-label", "Group name");
        gt.replaceWith(inp); inp.focus(); inp.select();
        var done = false;
        function fin(ok) { if (done) return; done = true; var v = inp.value.trim(); if (ok && v) { g.name = v.slice(0, 60); save(); } render(); }
        inp.onkeydown = function (e) { if (e.key === "Enter") fin(true); else if (e.key === "Escape") fin(false); };
        inp.onblur = function () { fin(true); };
    }
    $("fv-newg").onclick = function () { var g = newGroup("New group"); var el = groupsEl.querySelector('[data-g="' + g.id + '"]'); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); rename(el, g); } };
    $("fv-view").addEventListener("click", function (e) {
        var b = e.target.closest("[data-v]"); if (!b) return;
        view = b.getAttribute("data-v"); lsSet("mes-fav:view", view); render();
    });
    $("fv-clean").onclick = function () { cleanView = !cleanView; lsSet("mes-fav:clean", cleanView ? "1" : "0"); render(); };
    foldBtn.onclick = function () { var anyOpen = state.groups.some(function (g) { return g.open; }); state.groups.forEach(function (g) { g.open = !anyOpen; }); save(); render(); };
    starterBtn.onclick = function () {
        var g = state.groups[0], n = 0; STARTERS.forEach(function (p) { if (byPath[p] && g.items.indexOf(p) === -1) { g.items.push(p); n++; } });
        save(); render(); toast("Added " + n + " popular pages");
    };
    $("fv-copylink").onclick = $("fv-copy2").onclick = function () { if (!total()) { toast("Add a few pages first"); return; } copyText(linkUrl(), "Link copied: open it on another device to get your favourites"); };
    linkEl.addEventListener("focus", function () { linkEl.select(); });
    $("fv-export").onclick = function () {
        var blob = new Blob([JSON.stringify({ v: 1, groups: state.groups.map(function (g) { return { name: g.name, items: g.items }; }) }, null, 1)], { type: "application/json" });
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "mes-favourites.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    };
    $("fv-import").onclick = function () { $("fv-file").click(); };
    $("fv-file").onchange = function () {
        var f = this.files[0]; this.value = ""; if (!f) return;
        var rd = new FileReader();
        rd.onload = function () {
            try { var d = JSON.parse(rd.result), c = clean({ groups: d.groups.map(function (g) { return { name: g.name, items: g.items, open: true }; }) }); offerImport(c, "the backup file"); }
            catch (e) { toast("That file is not a MES favourites backup"); }
        };
        rd.readAsText(f);
    };


    /* ---------- short link (mes.fm/f/<id>, api/fav.js): the list is stored server-side under a random id; the edit key stays in this browser ---------- */
    var SKEY = "mes-fav:short", sEl = { row: $("fv-shortrow"), link: $("fv-slink"), note: $("fv-snote"), make: $("fv-smake"), stop: $("fv-sstop") }, syncT;
    function shortGet() { try { var s = JSON.parse(localStorage.getItem(SKEY)); return s && s.id && s.key ? s : null; } catch (e) { return null; } }
    function groupsPayload() { return state.groups.map(function (g) { return [g.name, g.items]; }); }
    function api(body) {
        return fetch("/api/fav", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) {
            return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || "error"); return j; });
        });
    }
    function paintShort(msg) {
        var s = shortGet(), has = total() > 0;
        sEl.row.hidden = !s; sEl.stop.hidden = !s; sEl.make.hidden = !!s; sEl.make.disabled = !has;
        if (s) sEl.link.value = location.origin + "/f/" + s.id;
        sEl.note.textContent = msg || (s ? "Kept up to date automatically while you use this browser." : has ? "" : "Add a few pages first.");
    }
    function scheduleSync() {
        if (!shortGet()) return; clearTimeout(syncT);
        syncT = setTimeout(function () {
            var s = shortGet(); if (!s) return;
            if (!total()) { paintShort("Add a page to update your short link."); return; }
            api({ id: s.id, key: s.key, g: groupsPayload() }).then(function () { paintShort("Short link updated just now."); }, function (e) { paintShort("Could not update the short link (" + e.message + "). It will retry on your next change."); });
        }, 1500);
    }
    sEl.make.onclick = function () {
        if (!total()) { toast("Add a few pages first"); return; }
        sEl.make.disabled = true; sEl.note.textContent = "Making your link…";
        api({ g: groupsPayload() }).then(function (j) {
            try { localStorage.setItem(SKEY, JSON.stringify({ id: j.id, key: j.key })); } catch (e) { /* ignore */ }
            paintShort("Short link ready. Copy it and open it on another device."); copyText(location.origin + "/f/" + j.id, "Short link copied");
        }, function (e) { sEl.make.disabled = false; sEl.note.textContent = e.message === "not set up" ? "Short links are not switched on yet. Use the long link below." : "Could not make a short link (" + e.message + "). Try again, or use the long link below."; });
    };
    sEl.link.addEventListener("focus", function () { sEl.link.select(); });
    $("fv-scopy").onclick = function () { copyText(sEl.link.value, "Short link copied"); };
    sEl.stop.onclick = function () {
        var s = shortGet(); if (!s || !confirm("Delete your short link? Anyone who has it will no longer be able to open your list. Your favourites in this browser stay.")) return;
        api({ id: s.id, key: s.key, del: true }).then(function () { try { localStorage.removeItem(SKEY); } catch (e) { /* ignore */ } paintShort("Your short link was deleted."); }, function (e) { paintShort("Could not delete it (" + e.message + ")."); });
    };

    /* ---------- importing (link or file) ---------- */
    function doReplace(c) { var old = state; state = c; save(); render(); toast("Replaced your favourites", function () { state = old; save(); render(); }); }
    function doMerge(c) {
        var old2 = JSON.parse(JSON.stringify(state)), added = 0;
        c.groups.forEach(function (cg) {
            var g = state.groups.filter(function (x) { return x.name.toLowerCase() === cg.name.toLowerCase(); })[0];
            if (!g) { g = { id: uid(), name: cg.name, open: true, items: [] }; state.groups.push(g); }
            cg.items.forEach(function (p) { if (g.items.indexOf(p) === -1) { g.items.push(p); added++; } });
        });
        save(); render(); toast(added ? "Merged: " + added + " new page" + (added === 1 ? "" : "s") : "Nothing new to add", function () { state = clean(old2); save(); render(); });
        return added;
    }
    function offerImport(c, from) {
        var n = c.groups.reduce(function (s, g) { return s + g.items.length; }, 0);
        if (!total() && state.groups.length === 1 && !state.groups[0].items.length) { state = c; save(); render(); toast("Loaded " + n + " pages from " + from); return; }
        noticeEl.hidden = false;
        noticeEl.innerHTML = "<b>" + n + " page" + (n === 1 ? "" : "s") + " in " + c.groups.length + " group" + (c.groups.length === 1 ? "" : "s") + "</b> found in " + esc(from) + ". You already have " + total() + ". What now?<br>" +
            '<button type="button" class="tu-btn tu-btn--primary" data-a="replace">Replace mine</button><button type="button" class="tu-btn tu-btn--ghost" data-a="merge">Merge with mine</button><button type="button" class="tu-btn tu-btn--ghost" data-a="cancel">Cancel</button>';
        noticeEl.onclick = function (e) {
            var b = e.target.closest("button[data-a]"); if (!b) return; var a = b.getAttribute("data-a");
            if (a === "replace") doReplace(c);
            else if (a === "merge") doMerge(c);
            noticeEl.hidden = true; noticeEl.innerHTML = "";
            if (location.search) history.replaceState(null, "", location.pathname);
        };
    }

    /* ---------- drag and drop (pointer events: mouse, touch and pen; FLIP animation for the tiles that make room) ---------- */
    var drag = null;
    function flip(container, change) {
        var els = [].slice.call(container.children).filter(function (c) { return c !== (drag && drag.el); }), before = new Map();
        els.forEach(function (c) { before.set(c, c.getBoundingClientRect()); });
        change();
        els.forEach(function (c) {
            var a = before.get(c), b = c.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
            if (!dx && !dy) return;
            c.style.transition = "none"; c.style.transform = "translate(" + dx + "px," + dy + "px)";
            requestAnimationFrame(function () { c.style.transition = "transform .18s ease"; c.style.transform = ""; setTimeout(function () { c.style.transition = ""; }, 220); });
        });
    }
    groupsEl.addEventListener("pointerdown", function (e) {
        if (e.button > 0 || query.trim() || cleanView || view === "table") return;
        var grip = e.target.closest(".fv-grip"), tile = e.target.closest(".fv-tile"), isG = grip && grip.classList.contains("fv-ggrip");
        if (!grip && !(tile && e.pointerType === "mouse" && !e.target.closest("button"))) return;
        var el = isG ? grip.closest(".fv-group") : tile;
        if (!el) return;
        drag = { kind: isG ? "group" : "tile", el: el, id: e.pointerId, sx: e.clientX, sy: e.clientY, on: false, from: isG ? null : el.getAttribute("data-g"), path: isG ? null : el.getAttribute("data-p"), ghost: null, raf: 0, x: e.clientX, y: e.clientY };
        window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp); window.addEventListener("pointercancel", onCancel); window.addEventListener("keydown", onDragKey, true);
    });
    function begin(e) {
        var r = drag.el.getBoundingClientRect(), gh = drag.el.cloneNode(true);
        gh.classList.add("fv-ghost"); gh.style.width = r.width + "px"; gh.style.height = r.height + "px"; gh.style.left = r.left + "px"; gh.style.top = r.top + "px";
        drag.ox = drag.sx - r.left; drag.oy = drag.sy - r.top; drag.ghost = gh; (root.closest("#fv") || root).appendChild(gh);
        drag.el.classList.add(drag.kind === "group" ? "is-dragging" : "is-drag"); drag.on = true; document.body.style.userSelect = "none"; document.body.style.cursor = "grabbing";
        suppressClick();
        (function loop() { if (!drag || !drag.on) return; var y = drag.y, vh = window.innerHeight; if (y < 70) window.scrollBy(0, -Math.ceil((70 - y) / 4)); else if (y > vh - 70) window.scrollBy(0, Math.ceil((y - (vh - 70)) / 4)); drag.raf = requestAnimationFrame(loop); })();
    }
    function suppressClick() { function stop(ev) { ev.stopPropagation(); ev.preventDefault(); } window.addEventListener("click", stop, true); setTimeout(function () { window.removeEventListener("click", stop, true); }, 400); }
    function onMove(e) {
        if (!drag || e.pointerId !== drag.id) return;
        drag.x = e.clientX; drag.y = e.clientY;
        if (!drag.on) { if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 6) return; begin(e); }
        e.preventDefault();
        drag.ghost.style.left = (e.clientX - drag.ox) + "px"; drag.ghost.style.top = (e.clientY - drag.oy) + "px"; drag.ghost.classList.toggle("is-copy", drag.kind === "tile" && e.altKey);
        var under = document.elementFromPoint(e.clientX, e.clientY); if (!under) return;
        [].forEach.call(groupsEl.querySelectorAll(".is-over"), function (n) { n.classList.remove("is-over"); });
        if (drag.kind === "group") {
            var og = under.closest(".fv-group"); if (!og || og === drag.el) return;
            var rr = og.getBoundingClientRect(), after = e.clientY > rr.top + rr.height / 2;
            flip(groupsEl, function () { groupsEl.insertBefore(drag.el, after ? og.nextSibling : og); });
        } else {
            var ot = under.closest(".fv-tile"), body = ot ? ot.parentNode : (under.closest(".fv-gbody") || (under.closest(".fv-group") && under.closest(".fv-group").querySelector(".fv-gbody")));
            if (!body) return;
            var grp = body.closest(".fv-group"); if (grp.classList.contains("is-closed")) { body.classList.add("is-over"); grp.querySelector(".fv-ghead").classList.add("is-over"); if (!drag.openT) drag.openT = setTimeout(function () { var g = groupBy(grp.getAttribute("data-g")); if (g && drag) { g.open = true; grp.classList.remove("is-closed"); } }, 500); return; }
            body.classList.add("is-over");
            var empty = body.querySelector(".fv-empty"); if (empty) empty.remove();
            if (ot && ot !== drag.el) {
                var tr = ot.getBoundingClientRect(), sameRow = view !== "list" && e.clientY > tr.top && e.clientY < tr.bottom, aft = sameRow ? e.clientX > tr.left + tr.width / 2 : e.clientY > tr.top + tr.height / 2;
                flip(body, function () { body.insertBefore(drag.el, aft ? ot.nextSibling : ot); });
                if (body !== drag.last && drag.last) flip(drag.last, function () {});
            } else if (!ot && drag.el.parentNode !== body) flip(body, function () { body.appendChild(drag.el); });
            drag.last = body;
        }
    }
    function finish(commit, alt) {
        var d = drag; drag = null; clearTimeout(d.openT); cancelAnimationFrame(d.raf);
        window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onCancel); window.removeEventListener("keydown", onDragKey, true);
        document.body.style.userSelect = ""; document.body.style.cursor = "";
        if (!d.on) return;
        if (d.ghost) d.ghost.remove();
        if (commit) {
            if (d.kind === "group") {
                var order = [].map.call(groupsEl.querySelectorAll(".fv-group"), function (n) { return n.getAttribute("data-g"); });
                state.groups.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });
            } else {
                var body = d.el.parentNode, dest = groupBy(body.closest(".fv-group").getAttribute("data-g")), src = groupBy(d.from);
                var idx = [].indexOf.call(body.querySelectorAll(".fv-tile"), d.el);
                if (dest && src) {
                    if (dest === src) { src.items.splice(src.items.indexOf(d.path), 1); src.items.splice(idx, 0, d.path); }
                    else if (dest.items.indexOf(d.path) !== -1) { if (!alt) src.items.splice(src.items.indexOf(d.path), 1); toast(alt ? "Already in " + dest.name : "Merged into the copy already in " + dest.name); }
                    else { if (!alt) src.items.splice(src.items.indexOf(d.path), 1); dest.items.splice(idx, 0, d.path); dest.open = true; }
                }
            }
            save();
        }
        render();
    }
    function onUp(e) { if (drag && e.pointerId === drag.id) finish(true, e.altKey); }
    function onCancel() { if (drag) finish(false); }
    function onDragKey(e) { if (e.key === "Escape" && drag) { e.stopPropagation(); finish(false); } }

    /* ---------- table view: drag rows by their handle (own order only; a sorted table switches back to it first) ---------- */
    function rowSel(p, g) { var e = window.CSS && CSS.escape ? CSS.escape : function (x) { return x; }; return '.fv-trow[data-p="' + e(p) + '"][data-g="' + e(g) + '"]'; }
    function useOwnOrder(row) {
        if (!sortBy) return; sortBy = ""; lsSet("mes-fav:sort", ""); render();
        toast("Back to your own order: now drag the handles to rearrange");
        if (row) { var n = groupsEl.querySelector(rowSel(row.getAttribute("data-p"), row.getAttribute("data-g")) + " .fv-tgrip"); if (n) n.focus(); }
    }
    var tdrag = null;
    groupsEl.addEventListener("pointerdown", function (e) {
        if (view !== "table" || e.button > 0 || cleanView || query.trim()) return;
        var grip = e.target.closest(".fv-tgrip"); if (!grip) return;
        var row = grip.closest(".fv-trow");
        if (grip.getAttribute("aria-disabled") === "true") { e.preventDefault(); useOwnOrder(row); return; }
        e.preventDefault();
        tdrag = { row: row, tbody: row.parentNode, id: e.pointerId, sy: e.clientY, y: e.clientY, on: false, p: row.getAttribute("data-p"), from: row.getAttribute("data-g"), raf: 0 };
        try { grip.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
        window.addEventListener("pointermove", tMove); window.addEventListener("pointerup", tUp); window.addEventListener("pointercancel", tCancel); window.addEventListener("keydown", tKey, true);
    });
    function tMove(e) {
        if (!tdrag || e.pointerId !== tdrag.id) return;
        tdrag.y = e.clientY;
        if (!tdrag.on) {
            if (Math.abs(e.clientY - tdrag.sy) < 5) return;
            tdrag.on = true; tdrag.row.classList.add("is-drag"); document.body.style.userSelect = "none"; document.body.style.cursor = "grabbing"; suppressClick();
            (function loop() { if (!tdrag || !tdrag.on) return; var y = tdrag.y, vh = window.innerHeight; if (y < 70) window.scrollBy(0, -Math.ceil((70 - y) / 4)); else if (y > vh - 70) window.scrollBy(0, Math.ceil((y - (vh - 70)) / 4)); tdrag.raf = requestAnimationFrame(loop); })();
        }
        e.preventDefault();
        var rows = [].slice.call(tdrag.tbody.children), ot = null;
        for (var i = 0; i < rows.length; i++) { var r = rows[i].getBoundingClientRect(); if (e.clientY >= r.top && e.clientY < r.bottom) { ot = rows[i]; break; } }
        if (!ot || ot === tdrag.row) return;
        var rr = ot.getBoundingClientRect(), after = e.clientY > rr.top + rr.height / 2;
        tdrag.over = ot;
        drag = { el: tdrag.row }; /* lets flip() skip the dragged row */
        flip(tdrag.tbody, function () { tdrag.tbody.insertBefore(tdrag.row, after ? ot.nextSibling : ot); });
        drag = null;
        tdrag.row.setAttribute("data-dest", ot.getAttribute("data-g"));
    }
    function tFinish(commit) {
        var d = tdrag; tdrag = null; cancelAnimationFrame(d.raf);
        window.removeEventListener("pointermove", tMove); window.removeEventListener("pointerup", tUp); window.removeEventListener("pointercancel", tCancel); window.removeEventListener("keydown", tKey, true);
        document.body.style.userSelect = ""; document.body.style.cursor = "";
        if (!d.on) return;
        if (commit) {
            var destId = d.row.getAttribute("data-dest") || d.from, src = groupBy(d.from), dest = groupBy(destId);
            if (src && dest) {
                var idx = 0, kids = [].slice.call(d.tbody.children);
                for (var i = 0; i < kids.length && kids[i] !== d.row; i++) if (kids[i].getAttribute("data-g") === destId) idx++;
                if (dest === src) { src.items.splice(src.items.indexOf(d.p), 1); src.items.splice(idx, 0, d.p); }
                else if (dest.items.indexOf(d.p) !== -1) { src.items.splice(src.items.indexOf(d.p), 1); toast("Merged into the copy already in " + dest.name); }
                else { src.items.splice(src.items.indexOf(d.p), 1); dest.items.splice(idx, 0, d.p); toast("Moved to " + dest.name); }
                save();
            }
        }
        render();
        var n = groupsEl.querySelector(rowSel(d.p, commit ? (d.row.getAttribute("data-dest") || d.from) : d.from) + " .fv-tgrip"); if (n) n.focus({ preventScroll: true });
    }
    function tUp(e) { if (tdrag && e.pointerId === tdrag.id) tFinish(true); }
    function tCancel() { if (tdrag) tFinish(false); }
    function tKey(e) { if (e.key === "Escape" && tdrag) { e.stopPropagation(); tFinish(false); } }
    /* keyboard for table rows: Up / Down move within the group, past its first / last row into the next group; Home / End = top / bottom of the group */
    function tableKey(e, grip) {
        var k = e.key; if (["ArrowUp", "ArrowDown", "Home", "End"].indexOf(k) < 0) return;
        e.preventDefault();
        var row = grip.closest(".fv-trow");
        if (grip.getAttribute("aria-disabled") === "true") { if (!query.trim()) useOwnOrder(row); return; }
        var p = row.getAttribute("data-p"), G = groupBy(row.getAttribute("data-g")), ti = G.items.indexOf(p), gi = state.groups.indexOf(G), dest = G;
        if (k === "Home" && ti > 0) { G.items.splice(ti, 1); G.items.unshift(p); }
        else if (k === "End" && ti < G.items.length - 1) { G.items.splice(ti, 1); G.items.push(p); }
        else if (k === "ArrowUp" && ti > 0) { G.items.splice(ti, 1); G.items.splice(ti - 1, 0, p); }
        else if (k === "ArrowDown" && ti < G.items.length - 1) { G.items.splice(ti, 1); G.items.splice(ti + 1, 0, p); }
        else if (k === "ArrowUp" || k === "ArrowDown") {
            var D = state.groups[gi + (k === "ArrowDown" ? 1 : -1)]; if (!D) return;
            G.items.splice(ti, 1);
            if (D.items.indexOf(p) === -1) { if (k === "ArrowDown") D.items.unshift(p); else D.items.push(p); dest = D; toast("Moved to " + D.name); }
            else { toast("Merged into the copy already in " + D.name); dest = D; }
        } else return;
        save(); render();
        var n = groupsEl.querySelector(rowSel(p, dest.id) + " .fv-tgrip"); if (n) n.focus();
    }

    /* keyboard: arrow keys on a focused grip move the tile / group */
    groupsEl.addEventListener("keydown", function (e) {
        var grip = e.target.closest && e.target.closest(".fv-grip"); if (!grip || query.trim()) return;
        if (grip.classList.contains("fv-tgrip")) { tableKey(e, grip); return; }
        var k = e.key; if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].indexOf(k) < 0) return;
        e.preventDefault();
        if (grip.classList.contains("fv-ggrip")) {
            var gid = grip.closest(".fv-group").getAttribute("data-g"), i = state.groups.findIndex(function (g) { return g.id === gid; }), j = k === "ArrowUp" || k === "Home" ? Math.max(0, i - 1) : Math.min(state.groups.length - 1, i + 1);
            if (k === "Home") j = 0; if (k === "End") j = state.groups.length - 1;
            if (j === i) return; var g = state.groups.splice(i, 1)[0]; state.groups.splice(j, 0, g); save(); render();
            var n = groupsEl.querySelector('[data-g="' + gid + '"] .fv-ggrip'); if (n) n.focus(); return;
        }
        var tile = grip.closest(".fv-tile"), p = tile.getAttribute("data-p"), sg = tile.getAttribute("data-g"), G = groupBy(sg), ti = G.items.indexOf(p), gi = state.groups.indexOf(G);
        if (view === "list") { /* one column: up / down move within the group, then on to the next group */
            if (k === "ArrowUp" && ti > 0) k = "ArrowLeft"; else if (k === "ArrowDown" && ti < G.items.length - 1) k = "ArrowRight";
        }
        if (k === "ArrowLeft" && ti > 0) { G.items.splice(ti, 1); G.items.splice(ti - 1, 0, p); }
        else if (k === "ArrowRight" && ti < G.items.length - 1) { G.items.splice(ti, 1); G.items.splice(ti + 1, 0, p); }
        else if (k === "ArrowDown" || k === "ArrowUp") {
            var D = state.groups[gi + (k === "ArrowDown" ? 1 : -1)]; if (!D) return;
            G.items.splice(ti, 1); if (D.items.indexOf(p) === -1) D.items.splice(Math.min(ti, D.items.length), 0, p); D.open = true;
            sg = D.id;
        } else return;
        save(); render();
        var f = groupsEl.querySelector('[data-g="' + sg + '"] .fv-tile[data-p="' + (window.CSS && CSS.escape ? CSS.escape(p) : p) + '"] .fv-grip'); if (f) f.focus();
    });

    window.addEventListener("storage", function (e) { if (e.key === KEY && !drag && !tdrag) { state = load(); render(); updateLink(); } });


    /* ---------- ☁ Save to Hive (MESHive + MESHiveStore, like Copy Text). custom_json "mes_store", app "fav", name "all" (every group) or
       "group" (one group: the group's own name is only inside the data, so an encrypted save doesn't show it). Data = {v:1, g:[[name,[paths]]...]}.
       Encrypt choice: localStorage "mes-fav:hiveenc" ("0" = off). ---------- */
    var HAPP = "fav", ENC_KEY = "mes-fav:hiveenc", hvList = null, hvBusy = false;
    function HV() { return window.MESHive; }
    function HS() { return window.MESHiveStore; }
    function hmsg(t, cls) { var m = $("fv-hv-msg"); m.textContent = t || ""; m.className = "fv-linknote fv-hv-msg" + (cls ? " is-" + cls : ""); }
    function hvErr(e) { return e && e.code === "cancel" ? "Cancelled." : (e && e.message) || "Something went wrong."; }
    function hvWhen(t) { var d = new Date(/Z$/.test(t) ? t : t + "Z"); if (isNaN(d)) return t; var o = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }; if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric"; return d.toLocaleString(undefined, o); }
    function hvKb(n) { return n < 1024 ? n + " bytes" : (n / 1024).toFixed(1) + " KB"; }
    function paintWhat() {
        var sel = $("fv-hv-what"), cur = sel.value;
        sel.innerHTML = '<option value="">All groups (' + total() + " pages)</option>" + state.groups.map(function (g) { return '<option value="' + esc(g.id) + '">Group: ' + esc(g.name) + " (" + g.items.length + ")</option>"; }).join("");
        if (cur && groupBy(cur)) sel.value = cur;
    }
    function paintWarn() {
        var w = $("fv-hv-warn"), enc = $("fv-hv-enc").checked;
        if (HS() && HS().canEncrypt && !HS().canEncrypt()) { w.className = "fv-hv-warn is-open"; w.innerHTML = "⚠ <b>Logged in with the Keychain phone app:</b> it can't use your memo key (pick <b>🛡 Passphrase</b> under the Encrypt tick to encrypt anyway), so a save made here is <b>public</b>: your group names and pages can be read by anyone on the Hive blockchain, forever. For encrypted saves use a computer with the Keychain extension."; return; }
        if (enc) { w.className = "fv-hv-warn"; w.innerHTML = (HS().lockMode && HS().lockMode() === "pass" ? "🛡 Locked with your passphrase (quantum-safe): only the passphrase opens it." : "🔒 Encrypted: only your memo key can open it.") + " Others can still see that a backup exists, when, and its size. Saved permanently."; }
        else { w.className = "fv-hv-warn is-open"; w.innerHTML = "⚠ <b>Public:</b> the group names and pages will be <b>readable by anyone on the Hive blockchain, forever</b>. Good for a list you want to share; it can't be deleted later."; }
    }
    function paintUser() {
        var box = $("fv-hv-user"), u = HV() && HV().user();
        if (!HV() || !HS()) { box.innerHTML = '<p class="fv-hv-warn is-open">The Hive scripts did not load (blocked or offline). Reload the page to try again.</p>'; $("fv-hv-main").hidden = true; return; }
        if (u) {
            box.innerHTML = '<span class="fv-hv-who"><img src="' + HV().avatar(u.name) + '" alt="" width="24" height="24" loading="lazy"> Logged in as <b>@' + esc(u.name) + '</b></span> <button type="button" class="tu-btn tu-btn--ghost" data-h="logout">Log out</button>';
            $("fv-hv-main").hidden = false; $("fv-hv-help").innerHTML = "";
            var ce = $("fv-hv-enc"), can = !HS().canEncrypt || HS().canEncrypt();
            if (!can) ce.checked = false; else ce.checked = lsGet(ENC_KEY, "1") !== "0";
            ce.disabled = !can; paintWhat(); paintWarn();
        } else {
            box.innerHTML = '<div class="fv-hv-login"><input class="tu-input" id="fv-hv-name" type="text" placeholder="Your Hive username" aria-label="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"> <button type="button" class="tu-btn tu-btn--primary" data-h="login">Log in with Keychain</button></div>';
            $("fv-hv-main").hidden = true;
            HV().keychain(1500).then(function (k) { if (!k && !HV().user()) $("fv-hv-help").innerHTML = HV().helpHtml(); });
        }
    }
    function hvBusySet(on) { hvBusy = on; $("fv-hv-save").disabled = on; $("fv-hv-load").disabled = on; }
    function hvSave() {
        if (hvBusy) return;
        var gid = $("fv-hv-what").value, gs = gid ? [groupBy(gid)].filter(Boolean) : state.groups;
        var n = gs.reduce(function (t, g) { return t + g.items.length; }, 0);
        if (!n) { hmsg(gid ? "That group is empty." : "Add a few pages first.", "err"); return; }
        var enc = $("fv-hv-enc").checked, what = gid ? "the group “" + gs[0].name + "”" : "all " + gs.length + " group" + (gs.length === 1 ? "" : "s");
        if (!enc && !confirm("Save WITHOUT encryption?\n\n" + what + " (" + n + " pages) will be public on the Hive blockchain, readable by anyone, and can never be deleted.")) return;
        var data = { v: 1, g: gs.map(function (g) { return [g.name, g.items.slice()]; }) }, u = HV().user();
        hvBusySet(true);
        HS().rcPercent(u.name).catch(function () { return null; }).then(function (rc) {
            if (rc != null && rc < 3) throw new Error("Your account's Resource Credits are at " + rc.toFixed(0) + "%. They refill over about five days; try again later.");
            return HS().save(HAPP, gid ? "group" : "all", data, { encrypt: enc, onProgress: function (m) { hmsg(m); } }).then(function (r) {
                hmsg("Saved " + what + " (" + n + " pages) to @" + u.name + " on Hive (" + hvKb(r.bytes) + (enc ? (r.header && r.header.e === 2 ? ", locked with your passphrase (quantum-safe)" : ", encrypted") : ", public") + "). It shows up in the list within a few seconds.", "ok");
                toast("Saved to Hive"); hvList = null; setTimeout(function () { hvLoad(true); }, 4000);
            });
        }).catch(function (e) { hmsg(hvErr(e), "err"); }).then(function () { hvBusySet(false); });
    }
    function hvLoad(quiet) {
        if (hvBusy && !quiet) return;
        var u = HV().user(); if (!u) return;
        hvBusySet(true); if (!quiet) hmsg("Looking for your saves on Hive…");
        HS().list(u.name, { app: HAPP, pages: 30, onProgress: function (i) { if (!quiet && i > 1) hmsg("Looking for your saves on Hive… (" + i + " pages of account history read)"); } }).then(function (saves) {
            hvList = saves.filter(function (e) { return e.name === "all" || e.name === "group"; }).slice(0, 15); paintHvList();
            if (!quiet) hmsg(hvList.length ? "Found " + hvList.length + " save" + (hvList.length === 1 ? "" : "s") + ". Pick one to load." : "No MES Favourites saves found on @" + u.name + " yet.", hvList.length ? "" : "err");
        }).catch(function (e) { hmsg("Could not read from Hive: " + hvErr(e), "err"); }).then(function () { hvBusySet(false); });
    }
    function paintHvList() {
        var box = $("fv-hv-list");
        if (!hvList || !hvList.length) { box.innerHTML = ""; return; }
        box.innerHTML = '<ul class="fv-hb">' + hvList.map(function (e, i) {
            var meta = (e.name === "group" ? "One group" : "All groups") + " · " + HS().lockLabel(e) + " · " + esc(hvKb(e.bytes)) + (e.complete ? "" : " · incomplete");
            return "<li><span class='fv-hb-when'><b>" + esc(hvWhen(e.time)) + (i === 0 ? ' <span class="fv-hb-new">newest</span>' : "") + "</b><small>" + meta +
                (e.trx ? ' · <a href="' + HS().explorer(e.trx) + '" target="_blank" rel="noopener">chain ↗</a>' : "") + "</small></span>" +
                (e.complete ? '<button type="button" class="tu-btn tu-btn--primary" data-h="merge" data-i="' + i + '" title="Add the pages you don\'t have yet; keeps yours">Add to mine</button><button type="button" class="tu-btn tu-btn--ghost" data-h="replace" data-i="' + i + '" title="' + (e.name === "group" ? "Replace your group of the same name with this one" : "Replace all your favourites with this save") + '">Replace</button>' : "") +
                '<button type="button" class="tu-btn tu-btn--ghost" data-h="forget" data-i="' + i + '" title="Hide this save from the list (the data stays on the blockchain)">Hide</button></li>';
        }).join("") + "</ul>";
    }
    function hvRestore(i, mode) {
        var e = hvList && hvList[i]; if (!e || hvBusy) return;
        hvBusySet(true); hmsg(e.lock === "pass" ? "Unlocking with your passphrase…" : e.encrypted ? "Confirm in Keychain: decrypt with your memo key…" : "Opening the save…");
        HS().load(e).then(function (d) {
            if (!d || !Array.isArray(d.g)) throw new Error("That save could not be read.");
            var c = clean({ groups: d.g.map(function (r) { return { name: r[0], items: r[1], open: true }; }) }), n = c.groups.reduce(function (t, g) { return t + g.items.length; }, 0);
            if (mode === "merge") { var a = doMerge(c); hmsg(a ? "Added " + a + " page" + (a === 1 ? "" : "s") + " you didn't have. Your own were kept." : "You already have every page in that save.", "ok"); }
            else if (e.name === "group") {
                var cg = c.groups[0], g = state.groups.filter(function (x) { return x.name.toLowerCase() === cg.name.toLowerCase(); })[0], old = JSON.parse(JSON.stringify(state));
                if (g) g.items = cg.items.slice(); else state.groups.push({ id: uid(), name: cg.name, open: true, items: cg.items.slice() });
                save(); render(); toast("Replaced the group " + cg.name, function () { state = clean(old); save(); render(); });
                hmsg("Loaded the group “" + cg.name + "” (" + n + " pages).", "ok");
            } else {
                if (!confirm("Replace all your favourites with this save (" + n + " pages in " + c.groups.length + " groups)?\nYou can undo right after.")) { hmsg(""); return; }
                doReplace(c); hmsg("Loaded " + n + " pages from the save.", "ok");
            }
            paintWhat();
        }).catch(function (x) { hmsg(hvErr(x), "err"); }).then(function () { hvBusySet(false); });
    }
    if ($("fv-hive")) {
        $("fv-hv-enc").onchange = function () { lsSet(ENC_KEY, this.checked ? "1" : "0"); paintWarn(); };
        if (HS() && HS().encModeUI) HS().encModeUI($("fv-hv-enc"), function () { paintUser(); });
        $("fv-hv-save").onclick = hvSave;
        $("fv-hv-load").onclick = function () { hvLoad(false); };
        $("fv-hv-what").addEventListener("focus", paintWhat);
        $("fv-hive").addEventListener("click", function (e) {
            var b = e.target.closest("[data-h]"); if (!b) return;
            var a = b.dataset.h;
            if (a === "login") {
                var name = ($("fv-hv-name").value || "").trim();
                if (!name) { $("fv-hv-name").focus(); hmsg("Type your Hive username first.", "err"); return; }
                hmsg("Confirm the login in Hive Keychain (the browser extension, or the phone app if this browser has no extension)…");
                HV().login(name).then(function () { hmsg(""); paintUser(); hvLoad(true); }).catch(function (x) {
                    hmsg(x.code === "nokeychain" ? "Hive Keychain is not installed in this browser (see below)." : hvErr(x), "err");
                    if (x.code === "nokeychain") $("fv-hv-help").innerHTML = HV().helpHtml();
                });
            } else if (a === "logout") { HV().logout(); hvList = null; paintHvList(); hmsg(""); paintUser(); }
            else if (a === "merge" || a === "replace") hvRestore(+b.dataset.i, a);
            else if (a === "forget") {
                var it = hvList[+b.dataset.i]; if (!it || hvBusy) return;
                if (!confirm("Hide this save from the list?\n\nThis only adds a 'hidden' note on Hive: the save itself stays in the blockchain's history forever" + (it.encrypted ? " (still encrypted)." : ", readable by anyone."))) return;
                hvBusySet(true); hmsg("Confirm in Keychain…");
                HS().forget(HAPP, it.name, it.s).then(function () { hvList.splice(+b.dataset.i, 1); paintHvList(); hmsg("Hidden from the list.", "ok"); })
                    .catch(function (x) { hmsg(hvErr(x), "err"); }).then(function () { hvBusySet(false); });
            }
        });
        $("fv-hive").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "fv-hv-name") { e.preventDefault(); $("fv-hive").querySelector('[data-h="login"]').click(); } });
        if (window.MESHive) MESHive.onChange(function () { hvList = null; paintHvList(); paintUser(); });
        paintUser();
        if (HV() && HV().user()) hvLoad(true);
    }

    /* ---------- start ---------- */
    render(); updateLink(); paintShort();
    var sp = new URLSearchParams(location.search).get("s");
    var imported = sp ? unpack(sp) : null;
    S.load().then(function () {
        S.search("", "").items.forEach(function (it) { byPath[it.path] = it; });
        indexReady = true; statusEl.textContent = ""; render();
        if (qEl.value) doSearch();
    }, function () { statusEl.textContent = "The page index could not be loaded, so search is unavailable. Your favourites still work."; });
    if (sp && !imported) { noticeEl.hidden = false; noticeEl.textContent = "That favourites link could not be read. It may have been cut when it was copied."; }
    else if (imported) offerImport(imported, "this link");
    var fp = new URLSearchParams(location.search).get("f") || ((location.pathname.match(/^\/f\/([A-Za-z0-9_-]+)\/?$/) || [])[1]);
    if (fp) {
        fetch("/api/fav?id=" + encodeURIComponent(fp)).then(function (r) { if (!r.ok) throw new Error("gone"); return r.json(); }).then(function (j) {
            offerImport(clean({ groups: j.g.map(function (r) { return { name: r[0], items: r[1], open: true }; }) }), "this short link");
        }, function () { noticeEl.hidden = false; noticeEl.textContent = "That short link was not found. It may have been deleted, or mistyped."; });
    }
    var qp = new URLSearchParams(location.search).get("q"); if (qp) { qEl.value = qp; }
})();
