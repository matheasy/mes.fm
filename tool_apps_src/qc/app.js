/* MES Quality Control (mes.fm/qc): every page of the site with its dates, views, checks and edits. Private (middleware.js password).
   Pages = /qc/pages.json (build_qc_pages.py), checks + views = /api/qc (rules in lib.js, MESQC), edits = /api/edits (MESEdits, list "qc").
   On 127.0.0.1 or ?mock=1 the edits and checks live in localStorage ("mes-qc:mock") and the views are made up. */
(function () {
    "use strict";
    var Q = window.MESQC, E = window.MESEdits, root = document.getElementById("qc");
    if (!Q || !E || !root) return;
    var $ = function (id) { return document.getElementById(id); }, esc = E.esc;
    var PREF = "mes-qc:v1", MOCK = "mes-qc:mock", DRAFT = "mes-qc:draft", STEP = 60;
    var LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname) || /[?&]mock=1\b/.test(location.search);
    function lsJson(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
    function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* full or blocked */ } }

    var pref = Object.assign({ tab: "pages", st: "all", q: "", sec: "", app: "", sort: "v30", rev: false, est: "open", epf: "", done: false, live: true, picEdit: (lsJson("mes-edits:v1", {}) || {}).picEdit !== false }, lsJson(PREF, {}));
    var drafts = lsJson(DRAFT, {});         // page -> { t, pf } not added yet
    var meta = E.cleanMeta({}), LAST = "mes-edits:lists";   // list names and the lists used last, both shared with mes.fm/edits
    var data = null, state = {}, views = null, items = [], loaded = false, failed = "";
    var all = [], known = {}, byP = {}, shown = [], order = null, limit = STEP, elimit = STEP, openP = "", edit = {}, full = {}, listQ = "";
    function save() { lsSet(PREF, pref); }

    var CHIPS = [["all", "All"], ["todo", "Not checked"], ["changed", "Changed since"], ["checked", "Checked"], ["edits", "Open edits"], ["queued", "In the queue"], ["ask", "Claude to check"], ["claude", "Checked by Claude"], ["skip", "Skipped"]];
    var SHORT = { web: "Website", iphone: "iPhone", android: "Android", mac: "Mac", windows: "Windows" };

    /* ---------- talking to the server ---------- */
    function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
    function mock(url, body) {
        var m = lsJson(MOCK, { items: {}, pages: {} }), out;
        if (url === "/api/qc?views=1") { var a = {}, d = {}; data.p.forEach(function (r) { var h = hash(r[0]) % 4000; d[r[0]] = h % 900; a[r[0]] = h + 900; }); return { all: a, d30: d }; }
        if (url === "/api/qc") { if (!body) return { pages: m.pages }; out = Q.apply(m.pages, body); Object.assign(m.pages, out.put || {}); }
        else { if (!body) return { items: Object.keys(m.items).map(function (k) { return m.items[k]; }) }; out = E.apply(m.items, body); (out.put || []).forEach(function (i) { m.items[i.id] = i; }); (out.del || []).forEach(function (id) { delete m.items[id]; }); }
        if (out.status !== 200) throw new Error(out.body.error);
        lsSet(MOCK, m);
        return out.body;
    }
    function call(url, body) {
        if (LOCAL) return new Promise(function (res) { setTimeout(res, 40); }).then(function () { return mock(url, body); });
        var o = { credentials: "same-origin", cache: "no-store" };
        if (body) { o.method = "POST"; o.headers = { "Content-Type": "application/json" }; o.body = JSON.stringify(body); }
        return fetch(url, o).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok) throw new Error(r.status === 401 ? "Not logged in: reload the page and type the password." : j.error || "Server answered " + r.status);
                return j;
            });
        });
    }
    var toastT = 0;
    function toast(msg, undo) {
        var t = $("qc-toast"); t.textContent = msg + " ";
        if (undo) { var b = document.createElement("button"); b.type = "button"; b.className = "tu-btn tu-btn--ghost"; b.textContent = "Undo"; b.onclick = function () { t.className = "tu-toast"; undo(); }; t.appendChild(b); }
        t.className = "tu-toast tu-toast--show"; clearTimeout(toastT); toastT = setTimeout(function () { t.className = "tu-toast"; }, undo ? 7000 : 2800);
    }
    function sync(t, warn) { $("qc-sync").textContent = t || ""; $("qc-sync").className = "qc-sync" + (warn ? " is-warn" : ""); }
    var busy = 0;
    function send(url, body) {
        busy++; sync("Saving…");
        return call(url, body).then(function (j) { busy--; if (!busy) sync("Saved"); return j; }, function (e) { busy--; sync("Not saved: " + e.message, true); toast("Not saved: " + e.message); throw e; });
    }
    /* pages: shown at once, put back when the server says no */
    function setPage(p, fields, undo) {
        var list = [].concat(p), before = {}, body = Object.assign({ op: "page", p: p }, fields), out = Q.apply(state, body);
        list.forEach(function (x) { before[x] = state[x]; });
        Object.assign(state, out.put || {}); refresh();
        return send("/api/qc", body).then(function (j) { Object.assign(state, j.pages); refresh(); if (undo) toast(undo[0], function () { setPage(p, undo[1]); }); },
            function () { list.forEach(function (x) { if (before[x]) state[x] = before[x]; else delete state[x]; }); refresh(); });
    }
    function putItem(it) { for (var i = 0; i < items.length; i++) if (items[i].id === it.id) { items[i] = it; return; } items.unshift(it); }
    function setItem(body) { return send("/api/edits", body).then(function (j) { if (j.item) putItem(j.item); if (j.copy) putItem(j.copy); if (body.op === "delete") items = items.filter(function (x) { return x.id !== body.id; }); refresh(); return j; }); }
    function byId(id) { return items.filter(function (x) { return x.id === id; })[0]; }
    function nextQo() { return items.reduce(function (m, x) { return Q.isOpen(x) && x.qo > m ? x.qo : m; }, 0) + 1; }

    /* ---------- numbers ---------- */
    function compute() { byP = Q.byPage(items, known); all = Q.rows(data, state, byP, views); }
    function num(n) { return n == null ? "…" : n.toLocaleString(); }
    function date(d) { if (!d) return "–"; var x = new Date(d + "T12:00:00"); return x.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
    function ago(ms) { return E.ago(ms); }

    /* ---------- painting ---------- */
    /* Ticking a page must not make it jump away while it is being worked on: the order is kept until a filter or sort changes. */
    function list() {
        if (!order) { order = Q.filter(all, pref).map(function (r) { return r.p; }); }
        var m = {}; all.forEach(function (r) { m[r.p] = r; });
        return order.map(function (p) { return m[p]; }).filter(Boolean);
    }
    function rowHtml(r) {
        var on = r.p === openP;
        var h = '<tr class="qc-row' + (on ? " is-open" : "") + (r.skip ? " is-skip" : "") + '" data-p="' + esc(r.p) + '">'
            + '<td class="c-ck"><input type="checkbox" class="qc-cb" data-a="ck" aria-label="I checked ' + esc(r.t) + '"' + (r.ck ? " checked" : "") + ' title="' + (r.ck ? "Checked " + esc(ago(r.ck)) : "Tick when you have checked it") + '"></td>'
            + '<td class="c-t"><span class="qc-name">' + esc(r.t) + '</span><a class="qc-path" href="' + esc(r.p) + '" target="_blank" rel="noopener" title="Open the page in a new tab">' + esc(r.p) + "</a> "
            + (r.changed ? '<span class="qc-tag is-warn">changed since</span>' : "") + (r.skip ? '<span class="qc-tag">skipped</span>' : "") + r.apps.map(function (a) { return '<span class="qc-tag" title="Also in an app">' + SHORT[a] + "</span>"; }).join("") + "</td>"
            + '<td class="c-sec">' + esc(r.sec) + '</td><td class="c-d c-add">' + date(r.added) + '</td><td class="c-d c-upd">' + date(r.updated) + "</td>"
            + '<td class="c-n c-v30">' + num(r.v30) + '</td><td class="c-n c-allv">' + num(r.all) + "</td>"
            + '<td class="c-n c-op">' + (r.open ? r.open + " open" : "") + (r.queued ? ' <span class="qc-tag is-q">' + r.queued + " queued</span>" : "") + "</td>"
            + '<td class="c-d c-cl">' + (r.ask ? '<span class="qc-tag is-q">to check</span>' : r.cc ? "✓ " + esc(ago(r.cc)) : "") + "</td>"
            + '<td class="c-x"><button type="button" class="qc-open" data-a="open" aria-expanded="' + on + '" aria-label="' + (on ? "Close " : "Open ") + esc(r.t) + '">' + (on ? "▴" : "▾") + "</button></td></tr>";
        return on ? h + '<tr class="qc-det" data-p="' + esc(r.p) + '"><td colspan="10">' + detail(r) + "</td></tr>" : h;
    }
    function draftOf(p) { return drafts[p] || { t: "", pf: ["web"] }; }
    /* List picker of a new edit or one being changed: E.recentKinds as buttons, everything else in the searchable list. */
    function KN(k) { return E.kindName(k, meta.names); }
    function kinds() { return E.kindsOf(items, ["qc"].concat(lsJson("mes-edits:kinds", []) || [])).sort(function (a, b) { return KN(a).localeCompare(KN(b), undefined, { sensitivity: "base", numeric: true }); }); }
    function recent(cur) { return E.recentKinds(items, lsJson(LAST, {}), [cur].concat(meta.hidden), 3); }
    function used(k) { var l = lsJson(LAST, {}) || {}; l[k] = Date.now(); lsSet(LAST, l); }
    function kindHtml(k) {
        return '<div class="qc-kind"><label>List <select class="tu-select" data-k-sel aria-label="List">' + kinds().map(function (x) { return '<option value="' + esc(x) + '"' + (x === k ? " selected" : "") + ">" + esc(KN(x)) + "</option>"; }).join("") + '</select></label><span class="qc-krec" role="group" aria-label="Lists you used last">' + recHtml(k) + "</span></div>";
    }
    function recHtml(k) { return recent(k).map(function (x) { return '<button type="button" data-krec="' + esc(x) + '" title="Put it in ' + esc(KN(x)) + '">' + esc(KN(x)) + "</button>"; }).join(""); }
    /* Pictures of the text while it is typed, each with an Edit button (the editor can be left out when a picture is added). */
    function liveHtml(t) {
        if (pref.live === false) return "";
        var seen = {};
        return E.links(t).map(function (u) { return E.imageOf(u); }).filter(function (u) { if (!u || seen[u]) return false; return seen[u] = 1; }).slice(0, 8).map(function (u) {
            return '<span class="qc-lp"><a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) + '" alt="Picture in this text" referrerpolicy="no-referrer"></a><span><button type="button" data-lp="edit" data-u="' + esc(u) + '" title="Crop, turn or mark up this picture">✂ Edit</button><button type="button" data-lp="off" data-u="' + esc(u) + '" title="Take this picture out of the text" aria-label="Take this picture out of the text">✕</button></span></span>';
        }).join("");
    }
    function live(ta) { var b = ta.closest(".qc-tbox"), h = liveHtml(ta.value); b = b && b.querySelector(".qc-live"); if (b && b.__h !== h) { b.innerHTML = h; b.__h = h; b.hidden = !h; } }
    var LIVE = '<div class="qc-live" aria-label="Pictures in this text" hidden></div>';
    function optHtml() { return '<div class="qc-opts"><label><input type="checkbox" data-o="picEdit"' + (pref.picEdit !== false ? " checked" : "") + '> Crop / edit pictures first</label><label><input type="checkbox" data-o="live"' + (pref.live !== false ? " checked" : "") + "> Previews while typing</label></div>"; }
    function pfHtml(sel, id) {
        return '<div class="qc-pf" role="group" aria-label="Where is it?"' + (id ? ' data-id="' + esc(id) + '"' : "") + "><span>Where:</span>" + E.PLATS.map(function (k) { return '<button type="button" data-a="pf" data-v="' + k + '" aria-pressed="' + (sel.indexOf(k) >= 0) + '">' + SHORT[k] + "</button>"; }).join("")
            + '<button type="button" data-a="pf" data-v="all" aria-pressed="' + (sel.length === E.PLATS.length) + '">All of them</button></div>';
    }
    function detail(r) {
        var d = draftOf(r.p), closed = r.closed;
        return '<div class="qc-detg"><div><h3 class="qc-h">What is wrong or could be better?</h3>'
            + '<div class="qc-tbox"><textarea class="tu-input qc-ta" data-f="new" data-mes-mic="text" rows="3" placeholder="Paste a screenshot here too" aria-label="New edit for ' + esc(r.t) + '">' + esc(d.t) + "</textarea>" + LIVE + "</div>" + pfHtml(d.pf) + kindHtml(d.k || "qc")
            + '<div class="qc-acts"><button type="button" class="tu-btn tu-btn--primary" data-a="add">Add</button><button type="button" class="tu-btn tu-btn--ghost" data-a="addq">Add + queue</button><button type="button" class="tu-btn tu-btn--ghost" data-a="pic">📷 Picture</button></div>' + optHtml() + "</div>"
            + '<div><h3 class="qc-h">This page</h3><div class="qc-acts" style="margin-top:0"><button type="button" class="tu-btn tu-btn--ghost" data-a="ckb" aria-pressed="' + !!r.ck + '">' + (r.ck ? "✓ Checked by me" : "Mark checked") + "</button>"
            + '<button type="button" class="tu-btn tu-btn--ghost" data-a="ask" aria-pressed="' + r.ask + '">' + (r.ask ? "✓ Claude will check it" : "Ask Claude to check") + "</button>"
            + '<button type="button" class="tu-btn tu-btn--ghost" data-a="skip" aria-pressed="' + r.skip + '">' + (r.skip ? "✓ Skipped" : "Skip this page") + "</button>"
            + '<a class="tu-btn tu-btn--ghost" href="' + esc(r.p) + '" target="_blank" rel="noopener">Open the page ↗</a><button type="button" class="tu-btn tu-btn--ghost" data-a="next">Next page →</button></div>'
            + '<p class="qc-info">' + esc(r.sec) + " · added " + date(r.added) + " · updated " + date(r.updated) + " · " + num(r.v30) + " views in 30 days, " + num(r.all) + " in all"
            + (r.ck ? " · you checked it " + esc(ago(r.ck)) : "") + (r.cc ? " · Claude checked it " + esc(ago(r.cc)) : "") + "</p>"
            + '<textarea class="tu-input qc-ta" data-f="note" rows="2" placeholder="Note about this page (saved when you leave the box)" aria-label="Note about this page">' + esc(r.note) + "</textarea></div></div>"
            + (r.items.length ? '<div class="qc-list"><div class="qc-lh"><h3 class="qc-h">Edits of this page</h3>' + (r.items.length > 5 ? '<span class="qc-clrw"><input type="search" class="tu-input" data-f="lq" placeholder="Search these" aria-label="Search the edits of this page" value="' + esc(listQ) + '"><button type="button" class="qc-clr" data-a="clr" title="Clear" aria-label="Clear the search">✕</button></span>' : "")
                + (r.open > r.queued ? '<button type="button" class="qc-lk" data-a="qall">Queue all open</button>' : "") + (closed ? '<button type="button" class="qc-lk" data-a="tdone">' + (pref.done ? "Hide" : "Show") + " " + closed + " finished</button>" : "") + '</div><div class="qc-items">' + itemsHtml(r) + "</div></div>" : "");
    }
    function itemsHtml(r) {
        var w = listQ.toLowerCase().trim();
        var L = r.items.filter(function (i) { return (Q.isOpen(i) || pref.done || w) && (!w || (i.t + " " + (i.note || "") + " " + (i.rs || []).map(function (x) { return x.t; }).join(" ")).toLowerCase().indexOf(w) >= 0); });
        return L.length ? L.map(function (i) { return itemHtml(i); }).join("") : '<p class="qc-info">' + (w ? "Nothing found." : "No open edits.") + "</p>";
    }
    function pics(t) {
        var h = E.links(t).map(function (u) { return E.imageOf(u); }).filter(Boolean).map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) + '" alt="Screenshot" loading="lazy" referrerpolicy="no-referrer"></a>'; }).join("");
        return h ? '<div class="qc-pics">' + h + "</div>" : "";
    }
    function itemHtml(it, withPage) {
        var open = Q.isOpen(it), mode = edit[it.id], long = it.t.length > 420 || it.t.split("\n").length > 6, rs = it.rs || [], more = rs.length > 1 && !full[it.id];
        var h = '<div class="qc-it st-' + it.st + '" data-id="' + esc(it.id) + '"><div class="qc-itop">' + (withPage && it.pg ? '<button type="button" class="qc-lk" data-a="goto" data-p="' + esc(it.pg) + '">' + esc(known[it.pg] || it.pg) + "</button>" : "")
            + '<span class="qc-tag">' + esc(E.STATE_NAME[it.st]) + "</span>" + (it.qo && open ? '<span class="qc-tag is-q">queued</span>' : "") + (it.k !== "qc" ? '<a class="qc-tag" href="/edits#' + esc(it.k) + '">from ' + esc(KN(it.k)) + "</a>" : "")
            + (it.pf || []).map(function (k) { return '<span class="qc-tag">' + SHORT[k] + "</span>"; }).join("") + '<span class="qc-ago" title="' + esc(new Date(it.c).toLocaleString()) + '">' + esc(ago(it.c)) + (it.d ? " · finished " + esc(ago(it.d)) : "") + "</span></div>";
        if (mode === "edit") return h + '<div class="qc-tbox"><textarea class="tu-input qc-ta" data-f="t" aria-label="Text">' + esc(it.t) + "</textarea>" + LIVE + "</div>" + pfHtml(it.pf || [], it.id) + kindHtml(it.k) + '<div class="qc-iacts"><button type="button" class="tu-btn tu-btn--primary" data-a="save">Save</button><button type="button" class="tu-btn tu-btn--ghost" data-a="ipic">📷 Picture</button><button type="button" class="tu-btn tu-btn--ghost" data-a="cancel">Cancel</button></div>' + optHtml() + "</div>";
        h += '<div class="qc-txt' + (long && !full[it.id] ? " is-cut" : "") + '">' + E.linkify(it.t) + "</div>" + pics(it.t);
        if (it.note) h += '<div class="qc-rep"><b>Note:</b> ' + E.linkify(it.note) + "</div>";
        h += (more ? rs.slice(-1) : rs).map(function (x) { return '<div class="qc-rep by-' + x.by + '"><b>' + (x.by === "claude" ? "Claude" : "Me") + "</b> · " + esc(ago(x.at)) + "\n" + E.linkify(x.t) + pics(x.t) + "</div>"; }).join("");
        if (long || rs.length > 1) h += '<button type="button" class="qc-lk" data-a="full">' + (full[it.id] ? "Show less" : "Show all" + (more ? " (" + rs.length + " replies)" : "")) + "</button>";
        if (mode === "reply") return h + '<div class="qc-tbox"><textarea class="tu-input qc-ta" data-f="r" data-mes-mic="text" rows="2" aria-label="Reply" placeholder="Reply"></textarea>' + LIVE + '</div><div class="qc-iacts"><button type="button" class="tu-btn tu-btn--primary" data-a="send">Add reply</button><button type="button" class="tu-btn tu-btn--ghost" data-a="ipic">📷 Picture</button><button type="button" class="tu-btn tu-btn--ghost" data-a="cancel">Cancel</button></div>' + optHtml() + "</div>";
        var b = function (a, t) { return '<button type="button" class="tu-btn tu-btn--ghost" data-a="' + a + '">' + t + "</button>"; };
        return h + '<div class="qc-iacts">' + (open ? b("done", "✓ Done") + b("wont", "✕ Won't do") + (it.qo ? b("qoff", "Take off the queue") : b("qon", "＋ Queue")) : b("reopen", "↺ Reopen")) + b("reply", "Reply") + b("edit", "Edit") + b("del", "Delete") + "</div></div>";
    }
    function paintHead() {
        var c = Q.counts(all), must = c.all - c.skip, done = all.filter(function (r) { return r.ck && !r.skip; }).length, own = Q.edits(items, { st: "open" }, known).length;
        $("qc-bar").firstElementChild.style.width = (must ? 100 * done / must : 0) + "%";
        $("qc-sum").textContent = done.toLocaleString() + " of " + must.toLocaleString() + " pages checked" + (c.changed ? " · " + c.changed + " changed since" : "") + (c.skip ? " · " + c.skip + " skipped" : "") + (c.ask ? " · " + c.ask + " for Claude to check" : "");
        $("qc-npages").textContent = c.all.toLocaleString(); $("qc-nedits").textContent = own || "";
        $("qc-chips").innerHTML = CHIPS.map(function (x) { return '<button type="button" class="qc-chip" data-st="' + x[0] + '" aria-pressed="' + (pref.st === x[0]) + '">' + x[1] + "<b>" + c[x[0]].toLocaleString() + "</b></button>"; }).join("");
        root.querySelectorAll(".qc-tab").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === pref.tab); });
        $("qc-vpages").hidden = pref.tab !== "pages"; $("qc-vedits").hidden = pref.tab !== "edits";
        root.querySelectorAll("#qc-table th[data-s]").forEach(function (th) { if (th.dataset.s === pref.sort) th.setAttribute("aria-sort", (/^(name|sec)$/.test(pref.sort) !== pref.rev) ? "ascending" : "descending"); else th.removeAttribute("aria-sort"); });
        $("qc-rev").setAttribute("aria-pressed", pref.rev);
    }
    function moreHtml(n, lim) { return n > lim ? '<button type="button" class="tu-btn tu-btn--ghost" data-m="step">Show ' + Math.min(STEP, n - lim) + ' more</button><button type="button" class="tu-btn tu-btn--ghost" data-m="all">Show all ' + n.toLocaleString() + "</button>" : lim > STEP && n > STEP ? '<button type="button" class="tu-btn tu-btn--ghost" data-m="less">Show less</button>' : ""; }
    /* A box being typed in keeps its text, cursor and focus through a repaint. */
    function keep(box, paint) {
        var a = document.activeElement, k = null;
        var key = function (t) { var i = t.closest("[data-id]"), r = t.closest("[data-p]"); return t.dataset.f + "|" + (i ? i.dataset.id : r ? r.dataset.p : ""); };
        var sels = {}; box.querySelectorAll("[data-k-sel]").forEach(function (s) { var i = s.closest(".qc-it"); if (i) sels[i.dataset.id] = s.value; });
        var vals = {}; box.querySelectorAll("[data-f]").forEach(function (t) { vals[key(t)] = t.value; });
        if (a && box.contains(a) && a.dataset.f) k = { k: key(a), s: a.selectionStart, e: a.selectionEnd };
        paint();
        box.querySelectorAll("[data-k-sel]").forEach(function (s) { var i = s.closest(".qc-it"), v = i && sels[i.dataset.id]; if (v && v !== s.value) { s.value = v; s.closest(".qc-kind").querySelector(".qc-krec").innerHTML = recHtml(v); } });
        box.querySelectorAll("[data-f]").forEach(function (t) {
            var q = key(t); if (q in vals && t.dataset.f !== "new") t.value = vals[q];
            live(t);
            if (k && k.k === q) { t.focus({ preventScroll: true }); try { t.setSelectionRange(k.s, k.e); } catch (e) { /* not a text box */ } }
        });
    }
    function paintPages() {
        shown = list();
        var i = shown.findIndex(function (r) { return r.p === openP; }); var lim = Math.max(limit, i + 11);   // the open page is always in view
        keep($("qc-body"), function () { $("qc-body").innerHTML = shown.slice(0, lim).map(rowHtml).join(""); });
        $("qc-count").textContent = failed || (shown.length ? shown.length.toLocaleString() + " page" + (shown.length === 1 ? "" : "s") + (shown.length > lim ? ", the first " + lim + " shown" : "") : "No page fits. Clear the search or choose All.");
        $("qc-more").innerHTML = moreHtml(shown.length, lim);
    }
    function paintEdits() {
        var L = Q.edits(items, { st: pref.est, q: $("qc-eq").value, pf: pref.epf }, known);
        keep($("qc-elist"), function () { $("qc-elist").innerHTML = L.slice(0, elimit).map(function (i) { return itemHtml(i, true); }).join(""); });
        $("qc-ecount").textContent = L.length ? L.length + (L.length === 1 ? " edit" : " edits") : "Nothing here yet. Open a page and write the first one.";
        $("qc-emore").innerHTML = moreHtml(L.length, elimit);
    }
    /* The open page stays where it is on the screen, whatever changes height above it. */
    function refresh() {
        if (!data) return;
        var old = openP && rowOf(openP), top = old ? old.getBoundingClientRect().top : null;
        compute(); paintHead(); if (pref.tab === "pages") paintPages(); else paintEdits();
        var now = top != null && rowOf(openP), d = now ? now.getBoundingClientRect().top - top : 0;
        if (Math.abs(d) > 1) (root.classList.contains("mes-pfill") ? root : window).scrollBy(0, d);
    }
    function reorder() { order = null; limit = STEP; save(); refresh(); }
    function show(p, scroll) {
        if (openP !== p) { listQ = ""; }
        openP = p; pref.tab = "pages"; save();
        if (p && order && order.indexOf(p) < 0) { pref.st = "all"; pref.q = pref.sec = pref.app = ""; $("qc-q").value = ""; setSel(); order = null; }
        refresh();
        try { history.replaceState(null, "", location.pathname + location.search + (p ? "#" + p : "")); } catch (e) { /* not allowed */ }
        if (scroll && p) { var tr = rowOf(p); if (tr) tr.scrollIntoView({ block: "start" }); }
    }
    function rowOf(p) { return [].filter.call($("qc-body").querySelectorAll(".qc-row"), function (t) { return t.dataset.p === p; })[0]; }
    function setSel() { ["sec", "app", "sort"].forEach(function (k) { $("qc-" + k).value = pref[k]; }); $("qc-est").value = pref.est; $("qc-epf").value = pref.epf; }
    function goNext() { var p = Q.next(shown.length ? shown : list(), openP); if (p) show(p, true); else toast("Every page in this view is checked"); }

    /* ---------- pictures (same store as /edits: a link in the text) ---------- */
    function shrink(file) {
        return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); }).then(function (b) {
            var tries = [[1800, 0.85], [1600, 0.78], [1280, 0.72], [1024, 0.65], [800, 0.6]];
            for (var i = 0; i < tries.length; i++) {
                var k = Math.min(1, tries[i][0] / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
                var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
                var d = c.toDataURL("image/jpeg", tries[i][1]).split(",")[1]; if (d.length <= 640000) return d;
            }
            throw new Error("that picture is too big");
        });
    }
    var prepP = null;
    function editor() {
        return prepP = prepP || new Promise(function (res) {
            if (window.MESPhotoPrep) return res(window.MESPhotoPrep);
            var s = document.createElement("script"); s.src = "/main_js/photo-prep.js?v=3"; s.onload = function () { res(window.MESPhotoPrep); }; s.onerror = function () { prepP = null; res(null); }; document.head.appendChild(s);
        });
    }
    function addPics(files, ta) {
        files = [].filter.call(files || [], function (f) { return /^image\//.test(f.type); });
        if (!files.length) return false;
        var where = { f: ta.dataset.f, id: (ta.closest("[data-id]") || { dataset: {} }).dataset.id, p: (ta.closest("[data-p]") || { dataset: {} }).dataset.p };
        files.reduce(function (pr, f) {
            return pr.then(function () { return pref.picEdit === false ? null : editor(); }).then(function (P) { return P ? P.open(f, { title: "Crop or mark up the picture", done: "Add this picture", mime: "image/jpeg", quality: 0.9, maxSide: 2400 }).then(function (r) { return r && r.blob; }) : f; })
                .then(function (b) { if (!b) return; if (LOCAL) { toast("Pictures are saved on mes.fm itself: try it on the live page"); return; } toast("Adding the picture…"); return shrink(b).then(function (d) { return send("/api/edits", { op: "img", data: d }); }).then(function (j) { putLink(where, j.url); }); });
        }, Promise.resolve()).catch(function (e) { toast("Could not add the picture: " + e.message); });
        return true;
    }
    function putLink(w, url) {      // the box may have been repainted while the picture went up
        var ta = [].filter.call(root.querySelectorAll('[data-f="' + w.f + '"]'), function (t) { var i = t.closest("[data-id]"), p = t.closest("[data-p]"); return w.id ? i && i.dataset.id === w.id : p && p.dataset.p === w.p; })[0];
        if (!ta) { if (w.f === "new") { var d = draftOf(w.p); d.t = (d.t + " " + url).trim(); drafts[w.p] = d; lsSet(DRAFT, drafts); } return; }
        ta.value = (ta.value.replace(/\s+$/, "") + " " + url).trim(); ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
    /* ✂ Edit under the box: the changed picture is saved as a new one and its link takes the place of the old. */
    function editPic(u, ta) {
        toast("Opening the picture…");
        Promise.all([editor(), fetch(u, { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw new Error("answered " + r.status); return r.blob(); })]).then(function (a) {
            if (!a[0]) throw new Error("the editor did not load");
            return a[0].open(a[1], { title: "Edit picture", done: "Save the picture", mime: "image/jpeg", quality: 0.9, maxSide: 2400 });
        }).then(function (r) {
            if (!r || !r.edited) return; if (LOCAL) { toast("Pictures are saved on mes.fm itself: try it on the live page"); return; }
            return shrink(r.blob).then(function (d) { return send("/api/edits", { op: "img", data: d }); }).then(function (j) { swap(ta, u, j.url); });
        }).catch(function (e) { toast("Could not open the picture (" + e.message + "). Pictures from other sites may not allow it."); });
    }
    function swap(ta, u, by) {      // u may stand in the text as a page link (snipboard) whose picture address differs
        var l = E.links(ta.value).filter(function (x) { return E.imageOf(x) === u; })[0]; if (!l) return;
        ta.value = ta.value.split(l).join(by).replace(by ? /$^/ : / {2,}/g, " ").replace(/[ \t]+$/, ""); ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
    var picker = document.createElement("input"); picker.type = "file"; picker.accept = "image/*"; picker.multiple = true; picker.hidden = true; root.appendChild(picker);
    var pickFor = null; picker.onchange = function () { if (pickFor) addPics(picker.files, pickFor); picker.value = ""; };

    /* ---------- actions ---------- */
    function add(p, queue) {
        var d = draftOf(p); if (!d.t.trim()) { toast("Write what is wrong first"); return; }
        var k = d.k || "qc"; used(k);
        send("/api/edits", { op: "add", k: k, t: d.t, pg: p, pf: d.pf }).then(function (j) {
            putItem(j.item); delete drafts[p]; lsSet(DRAFT, drafts); refresh();
            if (queue) return setItem({ op: "update", id: j.item.id, qo: nextQo() }).then(function () { toast("Added and queued"); });
            toast("Added");
        }).catch(function () { /* said already; the draft stays */ });
    }
    var quiet = function () { /* said already */ };
    function pageAction(a, p) {
        var r = all.filter(function (x) { return x.p === p; })[0]; if (!r) return;
        if (a === "ck" || a === "ckb") setPage(p, { ck: r.ck ? 0 : true }, r.ck ? ["No longer marked as checked", { ck: r.ck }] : null);
        else if (a === "ask") setPage(p, { ask: !r.ask });
        else if (a === "skip") setPage(p, { skip: !r.skip });
        else if (a === "add" || a === "addq") add(p, a === "addq");
        else if (a === "next") goNext();
        else if (a === "tdone") { pref.done = !pref.done; save(); refresh(); }
        else if (a === "qall") r.items.filter(function (i) { return Q.isOpen(i) && !i.qo; }).reverse().reduce(function (pr, i) { return pr.then(function () { return setItem({ op: "update", id: i.id, qo: nextQo() }); }); }, Promise.resolve()).then(function () { toast("All open edits of this page are in the queue"); }, quiet);
    }
    function itemAction(a, id, box) {
        var it = byId(id); if (!it) return;
        var up = function (f) { return setItem(Object.assign({ op: "update", id: id }, f)); };
        var val = function (f) { var t = box.querySelector('[data-f="' + f + '"]'); return t ? t.value : ""; };
        if (a === "done" || a === "wont") { var was = { st: it.st, qo: it.qo || 0 }; up({ st: a }).then(function () { toast(a === "done" ? "Done" : "Closed", it.rt ? null : function () { up(was).catch(quiet); }); }, quiet); }
        else if (a === "reopen") up({ st: "todo" }).catch(quiet);
        else if (a === "qon") up({ qo: nextQo() }).catch(quiet);
        else if (a === "qoff") up({ qo: 0 }).catch(quiet);
        else if (a === "full") { full[id] = !full[id]; refresh(); }
        else if (a === "edit" || a === "reply") { edit[id] = a; refresh(); var t = root.querySelector('.qc-it[data-id="' + id + '"] textarea'); if (t) t.focus(); }
        else if (a === "cancel") { delete edit[id]; refresh(); }
        else if (a === "save") { var ks = box.querySelector("[data-k-sel]"); if (ks.value !== it.k) used(ks.value); up({ t: val("t"), k: ks.value, pf: [].filter.call(box.querySelectorAll('.qc-pf [aria-pressed="true"]'), function (b) { return b.dataset.v !== "all"; }).map(function (b) { return b.dataset.v; }) }).then(function () { delete edit[id]; refresh(); }, quiet); }
        else if (a === "send") setItem({ op: "reply", id: id, t: val("r") }).then(function () { delete edit[id]; refresh(); }, quiet);
        else if (a === "del") setItem({ op: "delete", id: id }).then(function () { toast("Deleted", function () { send("/api/edits", { op: "import", items: [it] }).then(function () { putItem(it); refresh(); }, quiet); }); }, quiet);
    }
    root.addEventListener("click", function (e) {
        var b = e.target.closest("[data-a]"), it = e.target.closest(".qc-it"), tr = e.target.closest("tr[data-p]");
        if (b && b.dataset.a === "pf") {
            var box = b.parentNode, on = b.getAttribute("aria-pressed") !== "true";
            if (b.dataset.v === "all") box.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", on); }); else b.setAttribute("aria-pressed", on);
            var sel = [].filter.call(box.querySelectorAll("button"), function (x) { return x.dataset.v !== "all" && x.getAttribute("aria-pressed") === "true"; }).map(function (x) { return x.dataset.v; });
            box.querySelector('[data-v="all"]').setAttribute("aria-pressed", sel.length === E.PLATS.length);
            if (!box.dataset.id && tr) { var d = draftOf(tr.dataset.p); d.pf = sel; drafts[tr.dataset.p] = d; lsSet(DRAFT, drafts); }
            return;
        }
        var kr = e.target.closest("[data-krec]"), lp = e.target.closest("[data-lp]");
        if (kr) { var ks = kr.closest(".qc-kind").querySelector("select"); ks.value = kr.dataset.krec; ks.dispatchEvent(new Event("change", { bubbles: true })); return; }
        if (lp) { var ta = lp.closest(".qc-tbox").querySelector("textarea"); if (lp.dataset.lp === "edit") editPic(lp.dataset.u, ta); else swap(ta, lp.dataset.u, ""); return; }
        if (b && (b.dataset.a === "pic" || b.dataset.a === "ipic")) { pickFor = (it || tr).querySelector(it ? "textarea" : '[data-f="new"]'); picker.click(); return; }
        if (b && b.dataset.a === "goto") { show(b.dataset.p, true); return; }
        if (b && it) { itemAction(b.dataset.a, it.dataset.id, it); return; }
        if (b && b.dataset.a !== "open") { pageAction(b.dataset.a, tr.dataset.p); return; }
        if (tr && tr.classList.contains("qc-row") && !e.target.closest("a")) { show(tr.dataset.p === openP ? "" : tr.dataset.p); return; }
        var th = e.target.closest("th[data-s]");
        if (th) { if (pref.sort === th.dataset.s) pref.rev = !pref.rev; else { pref.sort = th.dataset.s; pref.rev = false; } setSel(); reorder(); return; }
        var chip = e.target.closest(".qc-chip"); if (chip) { pref.st = chip.dataset.st; reorder(); return; }
        var tab = e.target.closest(".qc-tab"); if (tab) { pref.tab = tab.dataset.tab; save(); refresh(); return; }
        var m = e.target.closest("[data-m]");
        if (m) { var n = m.dataset.m === "step" ? STEP : m.dataset.m === "all" ? 1e6 : 0; if (pref.tab === "pages") limit = n ? limit + n : STEP; else elimit = n ? elimit + n : STEP; refresh(); }
    });
    /* The full list gets its search box on the first press (the pickers are drawn again with every repaint). */
    root.addEventListener("pointerdown", function (e) {
        var s = e.target.closest("[data-k-sel]"); if (!s || s.__ss || s.options.length < 10 || !window.MESSelect) return;
        e.preventDefault(); window.MESSelect.enhance(s, { placeholder: "Find a list…", noun: "lists", recent: function () { return recent(s.value); } });
        var b = s.parentNode.querySelector(".ss-btn"); if (b) setTimeout(function () { b.click(); }, 0);
    });
    /* ✕ in a search box (shown by CSS while there is text) */
    root.addEventListener("click", function (e) {
        var b = e.target.closest(".qc-clr"), q = b && b.parentNode.querySelector("input"); if (!q) return;
        e.stopImmediatePropagation(); q.value = ""; q.dispatchEvent(new Event("input", { bubbles: true })); q.focus();
    }, true);
    root.addEventListener("input", function (e) {
        var f = e.target.dataset.f, tr = e.target.closest("tr[data-p]");
        if (f) live(e.target);
        if (f === "new" && tr) { var d = draftOf(tr.dataset.p); d.t = e.target.value; if (d.t.trim()) drafts[tr.dataset.p] = d; else delete drafts[tr.dataset.p]; lsSet(DRAFT, drafts); }
        else if (f === "lq" && tr) { listQ = e.target.value; var r = all.filter(function (x) { return x.p === tr.dataset.p; })[0]; tr.querySelector(".qc-items").innerHTML = itemsHtml(r); }
        else if (e.target.id === "qc-q") { pref.q = e.target.value; reorder(); }
        else if (e.target.id === "qc-eq") { elimit = STEP; paintEdits(); }
    });
    root.addEventListener("change", function (e) {
        var f = e.target.dataset.f, tr = e.target.closest("tr[data-p]"), id = e.target.id;
        if (e.target.dataset.o) { pref[e.target.dataset.o] = e.target.checked; save(); root.querySelectorAll('[data-o="' + e.target.dataset.o + '"]').forEach(function (x) { x.checked = e.target.checked; }); root.querySelectorAll(".qc-tbox textarea").forEach(live); return; }
        if ("kSel" in e.target.dataset) {
            e.target.closest(".qc-kind").querySelector(".qc-krec").innerHTML = recHtml(e.target.value);
            if (!e.target.closest(".qc-it")) { var d = draftOf(tr.dataset.p); d.k = e.target.value; drafts[tr.dataset.p] = d; lsSet(DRAFT, drafts); }
            return;
        }
        if (f === "note" && tr) setPage(tr.dataset.p, { note: e.target.value });
        else if (id === "qc-sec" || id === "qc-app" || id === "qc-sort") { pref[id.slice(3)] = e.target.value; reorder(); }
        else if (id === "qc-est" || id === "qc-epf") { pref[id.slice(3)] = e.target.value; elimit = STEP; save(); paintEdits(); }
    });
    root.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || !e.target.dataset.f) return;
        var it = e.target.closest(".qc-it"), tr = e.target.closest("tr[data-p]"), f = e.target.dataset.f; e.preventDefault();
        if (f === "new") add(tr.dataset.p); else if (f === "r") itemAction("send", it.dataset.id, it); else if (f === "t") itemAction("save", it.dataset.id, it);
    });
    root.addEventListener("paste", function (e) { var t = e.target; if (t.tagName === "TEXTAREA" && t.dataset.f !== "note" && e.clipboardData && addPics(e.clipboardData.files, t)) e.preventDefault(); });
    root.addEventListener("dragover", function (e) { if (e.target.tagName === "TEXTAREA") e.preventDefault(); });
    root.addEventListener("drop", function (e) { if (e.target.tagName === "TEXTAREA" && e.target.dataset.f !== "note" && addPics(e.dataTransfer.files, e.target)) e.preventDefault(); });
    $("qc-next").onclick = goNext;
    $("qc-rev").onclick = function () { pref.rev = !pref.rev; reorder(); };

    /* ---------- start ---------- */
    function load() {
        return Promise.all([call("/api/qc"), call("/api/edits")]).then(function (a) { state = a[0].pages || {}; items = a[1].items || []; meta = E.cleanMeta(a[1].meta); loaded = true; failed = ""; sync(LOCAL ? "Practice copy on this device" : "Up to date"); refresh(); },
            function (e) { failed = loaded ? "" : "Could not load your checks and edits: " + e.message; sync("Not up to date: " + e.message, true); refresh(); });
    }
    fetch("/qc/pages.json", { credentials: "same-origin", cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("the page list did not load (" + r.status + ")"); return r.json(); }).then(function (d) {
        data = d; d.p.forEach(function (r) { known[r[0]] = r[1]; });
        $("qc-sec").insertAdjacentHTML("beforeend", d.sections.slice().sort().map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join(""));
        $("qc-epf").insertAdjacentHTML("beforeend", E.PLATS.map(function (k) { return '<option value="' + k + '">' + esc(E.PLAT_NAME[k]) + "</option>"; }).join(""));
        if (pref.sec && d.sections.indexOf(pref.sec) < 0) pref.sec = "";
        $("qc-q").value = pref.q; setSel();
        if (window.MESSelect && window.MESSelect.enhance) window.MESSelect.enhance($("qc-sec"));
        var h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* bad address */ }
        refresh();
        if (known[h]) show(h, true);
        load().then(function () { if (known[h]) { var t = rowOf(h); if (t) t.scrollIntoView({ block: "start" }); } });
        call("/api/qc?views=1").then(function (v) { views = v; if (/^(v30|all)$/.test(pref.sort)) order = null; refresh(); }, function () { views = { all: {}, d30: {} }; refresh(); sync("Views could not be loaded", true); });
    }).catch(function (e) { $("qc-sum").textContent = "Could not start: " + e.message; });
    window.addEventListener("hashchange", function () { var h = location.hash.slice(1); if (known[h]) show(h, true); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && loaded && !busy && !Object.keys(edit).length) load(); });
    if (window.MESPanel) window.MESPanel.add(root, { bar: $("qc-fill"), step: false, title: "MES Quality Control" });
    window.MESQCDebug = { rows: function () { return all; }, items: function () { return items; }, pref: pref, show: show, load: load };
})();
