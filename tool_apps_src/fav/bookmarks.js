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
