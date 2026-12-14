/* MES Comments widget (2026-12-06), replaces the FastComments embed.
   main.js / comments.js load it when /main_js/comments-archive/index.json says "fc": false and call
   MESComments.mount(el) on the old #fastcomments-widget element. It shows one thread for the page:
   new comments from /api/comments plus the earlier (old FastComments) comments from comments-archive,
   minus the ones the owner hid on mes.fm/comments. No accounts: a name (optional) and the comment.
   This browser keeps a random key (localStorage mes-comments:v1) so its writer can edit / delete a comment
   for 15 minutes. On 127.0.0.1 / localhost (no /api) a stand-in in localStorage answers instead.
   Optional "Sign in with Hive" (2026-12-12): /main_js/hive.js is loaded on the first click; Keychain (or the Keychain phone app via
   HiveAuth) signs "mes.fm comments: I am @acct (day N)" once a day, the signature travels with each comment (the server checks it),
   and the comment shows the Hive avatar, @name (linked to PeakD) and a Hive badge. Signed-in writers can edit / delete their own
   comments at any time. The signature is kept in S.hv = {acct, day, sig}.
   "Share your result" (2026-12-13): a calculator page sets window.MESShareLink = () => ({url, text}) or null (nothing worked out yet);
   the button in the comment box puts that line + the page's own share link into the comment (the server lets a link to the same page through).
   "Also post this on Hive" (2026-12-13): on a page that mirrors a Hive post (<meta name="mes:hive" content="author/permlink">), a signed-in
   Hive writer can tick it: after the mes.fm comment is saved, Keychain / the Keychain app is asked once more (posting key) to post the
   same text as a reply to that post. The choice is kept in S.hpost ("0" = off). */
(function () {
    if (window.MESComments) return;
    var API = "/api/comments";
    var LS = "mes-comments:v1";
    var MOCK = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]cmock=1/.test(location.search);
    var EDIT_MS = 15 * 60 * 1000, STEP = 20;
    var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var t0 = Date.now();

    function store() {
        var s = null;
        try { s = JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) {}
        if (!s || typeof s !== "object") s = {};
        if (!/^[a-f0-9]{32}$/.test(s.k || "")) {
            var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a);
            s.k = Array.prototype.map.call(a, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
        }
        s.mine = s.mine || {}; s.rep = s.rep || {}; s.held = s.held || {};
        return s;
    }
    var S = store();
    function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
    function today() { return Math.floor(Date.now() / 86400000); }
    function hiveMsg(acct, day) { return "mes.fm comments: I am @" + acct + " (day " + day + ")"; }
    function hiveNow() { return S.hv && S.hv.acct && S.hv.day >= today() - 1 ? S.hv : null; }
    function avatar(a) { return "https://images.hive.blog/u/" + encodeURIComponent(a) + "/avatar/small"; }
    var hiveP = null;
    function loadHive() {
        if (window.MESHive) return Promise.resolve(window.MESHive);
        if (hiveP) return hiveP;
        hiveP = new Promise(function (res, rej) {
            var sc = document.createElement("script"); sc.src = "/main_js/hive.js"; sc.async = true;
            sc.onload = function () { window.MESHive ? res(window.MESHive) : rej(new Error("Hive login could not load")); };
            sc.onerror = function () { hiveP = null; rej(new Error("Hive login could not load (check your connection)")); };
            document.head.appendChild(sc);
        });
        return hiveP;
    }
    /* sign today's message; asks for the username when no Hive account is logged in on mes.fm yet */
    function hiveSign(name) {
        return loadHive().then(function (H) {
            var u = H.user();
            name = H.cleanName(name || (u && u.name) || (S.hv && S.hv.acct) || (window.prompt && prompt("Your Hive username:")) || "");
            if (!name) throw new Error("cancel");
            if (!H.validName(name)) throw new Error("That is not a valid Hive username.");
            var day = today(), msg = hiveMsg(name, day);
            function withKc(k) {
                return new Promise(function (res, rej) {
                    k.requestSignBuffer(name, msg, "Posting", function (r) {
                        if (r && r.success && r.result) res(r); else rej(H.kcError ? H.kcError(r) : new Error((r && r.message) || "Not signed"));
                    }, null, "Sign in to comment on mes.fm");
                });
            }
            return H.extension().then(function (k) {
                if (k) return withKc(k);
                /* no extension: the Keychain phone app (HiveAuth), logging in first when needed */
                var cur = H.user();
                var ready = cur && cur.name === name && H.via() === "hiveauth" ? Promise.resolve() : H.login(name, { via: "hiveauth" });
                return ready.then(function () { return H.keychain(); }).then(function (k2) { if (!k2) throw new Error("Hive Keychain is not available."); return withKc(k2); });
            }).then(function (r) {
                var acct = H.cleanName((r.data && r.data.username) || name);
                S.hv = { acct: acct, day: day, sig: String(r.result).toLowerCase() };
                save(); paintIds();
                return S.hv;
            });
        });
    }
    function hiveOut() { delete S.hv; save(); paintIds(); }
    /* the Hive post this page mirrors: {a: author, p: permlink} or null */
    function hivePost() {
        var m = document.querySelector('meta[name="mes:hive"]');
        var v = m && /^@?([a-z][a-z0-9.-]{1,14}[a-z0-9])\/([a-z0-9][a-z0-9-]{0,254})$/.exec((m.getAttribute("content") || "").trim());
        return v ? { a: v[1], p: v[2] } : null;
    }
    /* the comment text as a Hive reply body: the comment + where it was written */
    function hiveBody(t) {
        var url = "https://mes.fm" + (page() === "/" ? "" : page());
        return t + "\n\n<sub>Posted from the comments on [" + url.replace(/^https:\/\//, "") + "](" + url + ")</sub>";
    }
    /* post t as a reply to the mirrored Hive post with the signed-in account (a second approval in Keychain / the Keychain app) */
    function hiveReply(acct, t) {
        var hp = hivePost();
        if (!hp) return Promise.reject(new Error("This page has no Hive post."));
        return loadHive().then(function (H) {
            var perm = H.replyPermlink(hp.a);
            var meta = JSON.stringify({ app: "mes.fm/comments", format: "markdown", tags: [] });
            function withKc(k) {
                return new Promise(function (res, rej) {
                    k.requestPost(acct, "", hiveBody(t), hp.p, hp.a, meta, perm, "", function (r) {
                        if (r && r.success) res({ author: acct, permlink: perm, url: "https://peakd.com/@" + hp.a + "/" + hp.p + "#@" + acct + "/" + perm });
                        else rej(H.kcError ? H.kcError(r) : new Error((r && r.message) || "Not posted"));
                    });
                });
            }
            return H.extension().then(function (k) {
                if (k) return withKc(k);
                var cur = H.user();
                var ready = cur && cur.name === acct && H.via() === "hiveauth" ? Promise.resolve() : H.login(acct, { via: "hiveauth" });
                return ready.then(function () { return H.keychain(); }).then(function (k2) { if (!k2) throw new Error("Hive Keychain is not available."); return withKc(k2); });
            });
        });
    }
    /* the page's own share link (calculators), or null */
    function shareLink() {
        if (typeof window.MESShareLink !== "function") return null;
        try { var r = window.MESShareLink(); return r && r.url && /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(r.url) ? r : r === null ? false : null; } catch (e) { return null; }
    }
    /* comment text with links to mes.fm pages made clickable (other links stay plain text) */
    function linked(box, t) {
        var re = /https:\/\/(?:www\.)?mes\.fm\/[^\s<>"]*[^\s<>".,!?;:)\]]/g, i = 0, m;
        while ((m = re.exec(t))) {
            if (m.index > i) box.appendChild(document.createTextNode(t.slice(i, m.index)));
            var a = document.createElement("a"); a.href = m[0]; a.textContent = m[0].length > 70 ? m[0].slice(0, 60) + "…" : m[0]; a.title = m[0];
            box.appendChild(a); i = m.index + m[0].length;
        }
        if (i < t.length) box.appendChild(document.createTextNode(t.slice(i)));
    }
    var idPainters = [];
    function paintIds() { idPainters = idPainters.filter(function (f) { return f(); }); }
    function page() { return window.MESCommentsArchive ? window.MESCommentsArchive.norm(location.pathname) : (location.pathname.replace(/\/index\.html$/, "").replace(/\.html$/, "").replace(/\/+$/, "") || "/"); }

    /* ---- talking to the server (or the local stand-in) ---- */
    function ownLinks(t) {
        var pg = page().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return String(t).replace(new RegExp("https?://(?:www\\.)?(?:mes\\.fm|127\\.0\\.0\\.1(?::\\d+)?|localhost(?::\\d+)?)" + pg + "(?:/|\\.html)?(?:\\?[A-Za-z0-9._~%=&+,;:!*'()-]*)?(?:#[A-Za-z0-9._~%=&+-]*)?(?=[\\s)\\]]|$)", "g"), " ");
    }
    function mockDb() { try { return JSON.parse(localStorage.getItem("mes-comments:mock") || "{}"); } catch (e) { return {}; } }
    function mockSave(d) { try { localStorage.setItem("mes-comments:mock", JSON.stringify(d)); } catch (e) {} }
    function mockCall(body) {
        var d = mockDb(), pg = page(), now = Date.now();
        d[pg] = d[pg] || [];
        if (!body) return Promise.resolve({ comments: d[pg].filter(function (c) { return c.s === "ok"; }), hide: d.__hide || [] });
        if (body.act === "new") {
            var held = /https?:\/\/|www\.|@/.test(ownLinks(body.t));
            var c = { id: Math.random().toString(36).slice(2, 12).padEnd(10, "x"), p: body.p || "", n: body.n || "Anonymous", t: body.t, d: now, s: held ? "held" : "ok", k: body.k };
            if (body.hive) { c.h = body.hive.acct; c.n = "@" + c.h; }
            d[pg].push(c); mockSave(d);
            return Promise.resolve({ comment: c, held: held });
        }
        var c2 = d[pg].filter(function (x) { return x.id === body.id; })[0];
        if (!c2) return Promise.reject(new Error("not found"));
        if (body.act === "report") return Promise.resolve({ ok: true });
        if (body.act === "del") { d[pg] = d[pg].filter(function (x) { return x !== c2; }); mockSave(d); return Promise.resolve({ ok: true }); }
        if (body.act === "edit") { c2.t = body.t; c2.e = now; mockSave(d); return Promise.resolve({ comment: c2, held: false }); }
        return Promise.reject(new Error("unknown"));
    }
    function call(body) {
        if (MOCK) return mockCall(body);
        var opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
        var url = body ? API : API + "?page=" + encodeURIComponent(page());
        return fetch(url, opt).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok) { var e = new Error(j.error || "Something went wrong (" + r.status + ")"); if (j.resign) e.resign = 1; throw e; }
                return j;
            });
        });
    }

    /* ---- drawing ---- */
    function el(tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; }
    function when(ms) {
        var d = new Date(ms), now = Date.now(), s = (now - ms) / 1000;
        if (s < 60) return "just now";
        if (s < 3600) return Math.floor(s / 60) + " min ago";
        if (s < 86400) return Math.floor(s / 3600) + " h ago";
        if (s < 7 * 86400) return Math.floor(s / 86400) + " days ago";
        return MON[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
    }
    function css() {
        if (document.getElementById("mes-cmt-css")) return;
        var s = document.createElement("style");
        s.id = "mes-cmt-css";
        s.textContent =
            ".mes-cmt{text-align:left;font-size:15px;line-height:1.5;color:#222;margin:.4em 0 1em}" +
            ".mes-cmt *{box-sizing:border-box}" +
            ".mes-cmt-form{display:grid;gap:.5em;margin:0 0 1em}" +
            ".mes-cmt input[type=text],.mes-cmt textarea{width:100%;font:inherit;color:#222;background:#fff;border:1px solid #c7ced8;border-radius:8px;padding:.55em .7em}" +
            ".mes-cmt textarea{min-height:5.5em;resize:vertical}" +
            ".mes-cmt input:focus,.mes-cmt textarea:focus{outline:2px solid #1d6fa5;outline-offset:0;border-color:#1d6fa5}" +
            ".mes-cmt-row{display:flex;flex-wrap:wrap;gap:.6em;align-items:center}" +
            ".mes-cmt-row input[type=text]{flex:1 1 12em;width:auto}" +
            ".mes-cmt-btn{font:inherit;font-weight:700;border:1px solid #1d6fa5;background:#1d6fa5;color:#fff;border-radius:8px;padding:.5em 1.1em;cursor:pointer}" +
            ".mes-cmt-btn[disabled]{opacity:.6;cursor:default}" +
            ".mes-cmt-lnk{font:inherit;font-size:.85em;background:none;border:0;padding:0;margin-right:1em;color:#1d6fa5;cursor:pointer}" +
            ".mes-cmt-lnk:hover{text-decoration:underline}" +
            ".mes-cmt-rules{font-size:.82em;color:#5b6470;margin:0}" +
            ".mes-cmt-msg{font-size:.88em;margin:0;color:#1d6a2f}.mes-cmt-msg.err{color:#b42318}" +
            ".mes-cmt-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;opacity:0}" +
            ".mes-cmt-h2{font-size:1.05em;margin:.3em 0 .6em;color:inherit}" +
            ".mes-cmt-c{border-left:3px solid #d5dbe3;padding:.15em 0 .15em .8em;margin:0 0 .9em}" +
            ".mes-cmt-c .mes-cmt-c{margin:.6em 0 0 .3em}" +
            ".mes-cmt-hd{font-size:.85em;color:#5b6470;margin-bottom:.1em}" +
            ".mes-cmt-n{font-weight:700;color:#1f2937;margin-right:.45em}" +
            ".mes-cmt-b{display:inline-block;background:#1d6fa5;color:#fff;border-radius:4px;font-size:.78em;padding:0 .4em;margin-right:.45em;font-weight:700}" +
            ".mes-cmt-w{display:inline-block;background:#fff4d6;color:#7a5200;border-radius:4px;font-size:.78em;padding:0 .4em;margin-left:.45em}" +
            ".mes-cmt-t{white-space:pre-line;overflow-wrap:anywhere}" +
            ".mes-cmt-av{width:22px;height:22px;border-radius:50%;vertical-align:-6px;margin-right:.4em;background:#e3e7ee;object-fit:cover}" +
            "a.mes-cmt-n{text-decoration:none}a.mes-cmt-n:hover{text-decoration:underline}" +
            ".mes-cmt-hb{display:inline-block;background:#e31337;color:#fff;border-radius:4px;font-size:.72em;padding:0 .38em;margin-right:.45em;font-weight:700;vertical-align:1px}" +
            ".mes-cmt-me{display:inline-flex;align-items:center;gap:.35em;flex:1 1 12em;font-weight:700}" +
            ".mes-cmt-me img{width:26px;height:26px;border-radius:50%;background:#e3e7ee}" +
            ".mes-cmt-hive{font:inherit;font-size:.85em;display:inline-flex;align-items:center;gap:.35em;border:1px solid #e31337;color:#b0102b;background:transparent;border-radius:8px;padding:.42em .75em;cursor:pointer;font-weight:700}" +
            ".mes-cmt-hive:hover{background:#fdecef}.mes-cmt-hive[disabled]{opacity:.6;cursor:default}" +
            ".mes-cmt-hive svg{width:1.05em;height:1.05em}" +
            ".mes-cmt-acts{margin-top:.15em}" +
            ".mes-cmt-share{font:inherit;font-size:.85em;display:inline-flex;align-items:center;gap:.35em;border:1px solid #1d6fa5;color:#1d6fa5;background:transparent;border-radius:8px;padding:.42em .75em;cursor:pointer;font-weight:700}" +
            ".mes-cmt-share:hover{background:#e8f2fa}.mes-cmt-share svg{width:1.05em;height:1.05em}" +
            ".mes-cmt-tick{font-size:.88em;color:#3b4350;display:flex;gap:.4em;align-items:baseline;margin:0}.mes-cmt-tick input{margin:0;flex:0 0 auto;accent-color:#e31337}" +
            ".mes-cmt-t a{color:#1d6fa5;overflow-wrap:anywhere}" +
            ".mes-cmt-more[hidden],.mes-cmt [hidden]{display:none!important}" +
            ".mes-cmt-more{display:block;margin:.4em 0 0;padding:.45em 1em;border:1px solid #1d6fa5;border-radius:6px;background:transparent;color:#1d6fa5;font:inherit;font-weight:700;cursor:pointer}" +
            ".mes-cmt-reply{margin:.5em 0 .3em}" +
            "body.dark .mes-cmt,body.dark-mode .mes-cmt{color:#e6e6e6}" +
            "body.dark .mes-cmt input[type=text],body.dark-mode .mes-cmt input[type=text],body.dark .mes-cmt textarea,body.dark-mode .mes-cmt textarea{background:#1f242c;color:#eef1f5;border-color:#3d4652}" +
            "body.dark .mes-cmt-rules,body.dark-mode .mes-cmt-rules,body.dark .mes-cmt-hd,body.dark-mode .mes-cmt-hd{color:#aab3bf}" +
            "body.dark .mes-cmt-n,body.dark-mode .mes-cmt-n{color:#f2f4f7}" +
            "body.dark .mes-cmt-c,body.dark-mode .mes-cmt-c{border-left-color:#3d4652}" +
            "html body.dark .mes-cmt .mes-cmt-b,html body.dark-mode .mes-cmt .mes-cmt-b,html body.dark .mes-cmt .mes-cmt-btn,html body.dark-mode .mes-cmt .mes-cmt-btn{background:#6cb6f5;border-color:#6cb6f5;color:#0d1b2a!important}" +
            "body.dark .mes-cmt-lnk,body.dark-mode .mes-cmt-lnk,body.dark .mes-cmt-more,body.dark-mode .mes-cmt-more{color:#6cb6f5;border-color:#6cb6f5}" +
            "body.dark .mes-cmt-msg,body.dark-mode .mes-cmt-msg{color:#7fd492}body.dark .mes-cmt-msg.err,body.dark-mode .mes-cmt-msg.err{color:#ff9b8f}" +
            "body.dark .mes-cmt-w,body.dark-mode .mes-cmt-w{background:#4a3a10;color:#ffd98a}" +
            "body.dark .mes-cmt-hive,body.dark-mode .mes-cmt-hive{color:#ff8fa0;border-color:#ff6b81}body.dark .mes-cmt-hive:hover,body.dark-mode .mes-cmt-hive:hover{background:#3a1a20}" +
            "body.dark a.mes-cmt-n,body.dark-mode a.mes-cmt-n{color:#f2f4f7}" +
            "body.dark .mes-cmt-share,body.dark-mode .mes-cmt-share{color:#6cb6f5;border-color:#6cb6f5}body.dark .mes-cmt-share:hover,body.dark-mode .mes-cmt-share:hover{background:#1a2a3a}" +
            "body.dark .mes-cmt-tick,body.dark-mode .mes-cmt-tick{color:#cfd6df}body.dark .mes-cmt-tick a,body.dark-mode .mes-cmt-tick a,body.dark .mes-cmt-t a,body.dark-mode .mes-cmt-t a{color:#6cb6f5}";
        document.head.appendChild(s);
    }

    function form(opts) {
        var f = el("form", "mes-cmt-form");
        var ta = el("textarea"); ta.maxLength = 2000; ta.required = true;
        ta.placeholder = opts.reply ? "Write a reply…" : "Write a comment…";
        ta.setAttribute("aria-label", opts.reply ? "Your reply" : "Your comment");
        var name = el("input"); name.type = "text"; name.maxLength = 40; name.placeholder = "Your name (optional)";
        name.setAttribute("aria-label", "Your name (optional)"); name.value = S.name || ""; name.autocomplete = "nickname";
        var hp = el("input", "mes-cmt-hp"); hp.type = "text"; hp.tabIndex = -1; hp.autocomplete = "off"; hp.setAttribute("aria-hidden", "true"); hp.name = "website";
        var btn = el("button", "mes-cmt-btn", opts.reply ? "Reply" : "Post comment"); btn.type = "submit";
        var row = el("div", "mes-cmt-row");
        var me = el("span", "mes-cmt-me"); me.hidden = true;
        var hb = el("button", "mes-cmt-hive"); hb.type = "button";
        row.appendChild(name); row.appendChild(me); row.appendChild(btn); row.appendChild(hb);
        /* "Share your result": the page's own share link (calculators that set window.MESShareLink) */
        var sh = null;
        if (!opts.reply && typeof window.MESShareLink === "function") {
            sh = el("button", "mes-cmt-share"); sh.type = "button";
            sh.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>';
            sh.appendChild(document.createTextNode("Share your result"));
            sh.title = "Put a link to your calculation in the comment, so others can open it";
            row.insertBefore(sh, btn);
        }
        /* "Also post this on Hive": only on pages that mirror a Hive post, only when signed in with Hive */
        var hpost = !opts.reply && hivePost();
        var hl = null, hk = null;
        if (hpost) {
            hl = el("label", "mes-cmt-tick"); hk = el("input"); hk.type = "checkbox"; hk.checked = S.hpost !== "0";
            hl.appendChild(hk); hl.appendChild(document.createTextNode(" Also post this comment on Hive as a reply to "));
            var pl = el("a", "", "the Hive post"); pl.href = "https://peakd.com/@" + hpost.a + "/" + hpost.p; pl.target = "_blank"; pl.rel = "noopener"; hl.appendChild(pl);
            hl.appendChild(document.createTextNode(" (Keychain asks once more)"));
            hk.onchange = function () { S.hpost = hk.checked ? "1" : "0"; save(); };
        }
        function paintId() {
            if (!f.isConnected && f.__drawn) return false;
            f.__drawn = 1;
            var h = hiveNow();
            name.hidden = !!h; me.hidden = !h; me.textContent = "";
            if (hl) hl.hidden = !h;
            if (h) {
                var im = el("img"); im.alt = ""; im.src = avatar(h.acct); im.loading = "lazy"; me.appendChild(im);
                me.appendChild(document.createTextNode("@" + h.acct));
                var hbd = el("span", "mes-cmt-hb", "Hive"); me.appendChild(hbd);
                hb.textContent = "Sign out"; hb.title = "Stop commenting as @" + h.acct + " on this browser";
            } else {
                hb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#e31337" d="M8.4 2 3 12l5.4 10h2.3L5.3 12l5.4-10zm4.8 0L7.8 12l5.4 10h2.3L10.1 12l5.4-10zm2.5 4.3 3.1 5.7-3.1 5.7 1.2 2.1L21 12l-4.1-7.8z"/></svg>';
                hb.appendChild(document.createTextNode("Sign in with Hive"));
                hb.title = "Comment with your Hive account: your Hive name and picture show next to it (Keychain or the Keychain app)";
            }
            return true;
        }
        idPainters.push(paintId); paintId();
        hb.onclick = function () {
            if (hiveNow()) { hiveOut(); return; }
            hb.disabled = true; msg.className = "mes-cmt-msg"; msg.textContent = "Approve the sign-in in Hive Keychain…";
            hiveSign().then(function () { hb.disabled = false; msg.textContent = "Signed in. Your comments show your Hive name and picture."; },
                function (err) { hb.disabled = false; if (err && err.message === "cancel") { msg.textContent = ""; return; } msg.className = "mes-cmt-msg err"; msg.textContent = (err && err.message) || "Not signed in"; });
        };
        if (opts.reply) { var cx = el("button", "mes-cmt-lnk", "Cancel"); cx.type = "button"; cx.onclick = opts.cancel; row.appendChild(cx); }
        var msg = el("p", "mes-cmt-msg"); msg.setAttribute("role", "status");
        if (sh) sh.onclick = function () {
            var r = shareLink();
            msg.className = "mes-cmt-msg err";
            if (r === false) { msg.textContent = "Work something out in the calculator first, then press Share your result."; return; }
            if (!r) { msg.textContent = "This page has no link to share yet."; return; }
            var line = (r.text ? r.text + " " : "") + r.url;
            var cur = ta.value.replace(/\s+$/, "");
            var next = cur ? cur + "\n" + line : line + "\n";
            if (next.length > ta.maxLength) { msg.textContent = "That link is too long for a comment. Use the calculator's own Copy link button instead."; return; }
            ta.value = next; ta.focus();
            try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
            msg.className = "mes-cmt-msg"; msg.textContent = "Link added. Write a few words about it and post.";
        };
        f.appendChild(ta); f.appendChild(row); if (hl) f.appendChild(hl); f.appendChild(hp); f.appendChild(msg);
        if (!opts.reply) {
            var rules = el("p", "mes-cmt-rules");
            rules.appendChild(document.createTextNode("No account needed (Hive accounts optional). Be kind. Comments with links wait until we look at them. "));
            var a = el("a", "", "Privacy"); a.href = "/privacy-policy#comments"; rules.appendChild(a);
            f.appendChild(rules);
        }
        f.addEventListener("submit", function (e) {
            e.preventDefault();
            var t = ta.value.trim();
            if (t.length < 2) { msg.className = "mes-cmt-msg err"; msg.textContent = "Type a comment first."; return; }
            S.name = name.value.trim().slice(0, 40); save();
            btn.disabled = true; msg.className = "mes-cmt-msg"; msg.textContent = "Posting…";
            withHive(function (hv) { return call({ act: "new", page: page(), n: hv ? "" : S.name, t: t, p: opts.parent || "", k: S.k, ms: Date.now() - t0, hp: hp.value, hive: hv || undefined }); })
                .then(function (r) {
                    btn.disabled = false;
                    if (!r.comment) { msg.textContent = "Thanks!"; return; }
                    S.mine[r.comment.id] = r.comment.d;
                    if (r.held) S.held[r.comment.id] = { pg: page(), c: r.comment };
                    save();
                    ta.value = "";
                    msg.textContent = r.held ? "Thanks! Your comment will show once we have looked at it." : "Posted.";
                    opts.done(r.comment, r.held);
                    var hv2 = hiveNow();
                    if (hk && hk.checked && hv2) {
                        msg.textContent += " Now approve the Hive reply in Keychain…";
                        hiveReply(hv2.acct, t).then(function (x) {
                            msg.className = "mes-cmt-msg"; msg.textContent = (r.held ? "Saved here (shown once we have looked at it)" : "Posted here") + " and on Hive. ";
                            var a = el("a", "", "See it on Hive"); a.href = x.url; a.target = "_blank"; a.rel = "noopener"; msg.appendChild(a);
                        }, function (err) {
                            msg.className = "mes-cmt-msg err";
                            msg.textContent = "Saved here, but not posted on Hive: " + String((err && err.message) || "not approved").replace(/\.+$/, "") + ".";
                        });
                    }
                })
                .catch(function (err) { btn.disabled = false; msg.className = "mes-cmt-msg err"; msg.textContent = err.message; });
        });
        return { f: f, ta: ta };
    }

    /* run fn(signature or null); when the server says the Hive sign-in is stale, sign once more and retry */
    function withHive(fn) {
        var hv = hiveNow();
        return fn(hv).catch(function (err) {
            if (!hv || !err || !err.resign) throw err;
            return hiveSign(hv.acct).then(function (h2) { return fn(h2); });
        });
    }
    function mount(target) {
        if (!target || target.__mesCmt) return;
        target.__mesCmt = true;
        css();
        var box = el("div", "mes-cmt");
        target.innerHTML = "";
        target.appendChild(box);
        var live = [], arch = [], shown = STEP, ready = false;
        idPainters.push(function () { if (!box.isConnected) return false; 
            /* show / hide Edit on Hive comments, but never wipe a reply that is being typed */
            var typing = [].some.call(list.querySelectorAll("textarea"), function (x) { return x.value.trim(); });
            if (ready && !typing) draw(); return true;
        });
        function added(c, held) { if (!held) live.push(c); draw(); }
        var top = form({ done: added });
        box.appendChild(top.f);
        var head = el("h3", "mes-cmt-h2");
        var list = el("div", "mes-cmt-list");
        var more = el("button", "mes-cmt-more"); more.type = "button";
        more.onclick = function () { shown += STEP; draw(); };
        box.appendChild(head); box.appendChild(list); box.appendChild(more);
        list.textContent = "Loading comments…";

        function all() {
            var mineHeld = Object.keys(S.held).map(function (id) { return S.held[id]; })
                .filter(function (h) { return h && h.pg === page(); })
                .map(function (h) { var c = Object.assign({}, h.c); c.wait = 1; return c; });
            var ids = {};
            live.forEach(function (c) { ids[c.id] = 1; });
            mineHeld.forEach(function (c) { if (ids[c.id]) delete S.held[c.id]; });
            return live.concat(arch, mineHeld.filter(function (c) { return !ids[c.id]; }));
        }
        function node(n, depth) {
            var c = n.c;
            var d = el("div", "mes-cmt-c");
            d.id = "comment-" + c.id;
            var hd = el("div", "mes-cmt-hd");
            if (c.h) {
                var av = el("img", "mes-cmt-av"); av.alt = ""; av.loading = "lazy"; av.src = avatar(c.h); hd.appendChild(av);
                var an = el("a", "mes-cmt-n", "@" + c.h); an.href = "https://peakd.com/@" + encodeURIComponent(c.h); an.target = "_blank"; an.rel = "nofollow noopener";
                an.title = "@" + c.h + " on Hive (signed in with Hive)"; hd.appendChild(an);
                var hbg = el("span", "mes-cmt-hb", "Hive"); hbg.title = "Signed in with a Hive account"; hd.appendChild(hbg);
            } else hd.appendChild(el("span", "mes-cmt-n", c.n || "Someone"));
            if (c.a) { var bd = el("span", "mes-cmt-b", "✓"); bd.title = "From MES, the site owner"; hd.appendChild(bd); }
            hd.appendChild(el("span", "", when(c.d) + (c.e ? " · edited" : "")));
            if (c.wait) hd.appendChild(el("span", "mes-cmt-w", "Only you can see this until we look at it"));
            d.appendChild(hd);
            var tx = el("div", "mes-cmt-t"); linked(tx, c.t || "");
            d.appendChild(tx);
            var acts = el("div", "mes-cmt-acts");
            if (!c.wait && depth < 6) {
                var rb = el("button", "mes-cmt-lnk", "Reply"); rb.type = "button";
                rb.onclick = function () {
                    if (d.querySelector(":scope > .mes-cmt-reply")) return;
                    var wrap = el("div", "mes-cmt-reply");
                    var rf = form({ reply: true, parent: c.id, cancel: function () { wrap.remove(); }, done: function (c2, held) { wrap.remove(); added(c2, held); } });
                    wrap.appendChild(rf.f);
                    d.insertBefore(wrap, acts.nextSibling);
                    rf.ta.focus();
                };
                acts.appendChild(rb);
            }
            var hvMine = !!(c.h && S.hv && S.hv.acct === c.h);
            var mine = !c.arch && (hvMine || (S.mine[c.id] && Date.now() - c.d < EDIT_MS));
            function ch(body) {
                if (!hvMine) return call(body);
                return (hiveNow() ? Promise.resolve() : hiveSign(c.h)).then(function () { return withHive(function (h) { body.hive = h || undefined; return call(body); }); });
            }
            if (mine) {
                var eb = el("button", "mes-cmt-lnk", "Edit"); eb.type = "button";
                eb.onclick = function () {
                    var ta = el("textarea"); ta.value = c.t; ta.maxLength = 2000; ta.setAttribute("aria-label", "Edit your comment");
                    var ok = el("button", "mes-cmt-btn", "Save"); ok.type = "button";
                    var cx = el("button", "mes-cmt-lnk", "Cancel"); cx.type = "button";
                    var ed = el("div", "mes-cmt-form"); var row = el("div", "mes-cmt-row");
                    row.appendChild(ok); row.appendChild(cx); ed.appendChild(ta); ed.appendChild(row);
                    tx.replaceWith(ed); acts.hidden = true; ta.focus();
                    cx.onclick = function () { ed.replaceWith(tx); acts.hidden = false; };
                    ok.onclick = function () {
                        ok.disabled = true;
                        ch({ act: "edit", id: c.id, k: S.k, t: ta.value }).then(function (r) {
                            if (r.held) { S.held[c.id] = { pg: page(), c: r.comment }; save(); }
                            live = live.map(function (x) { return x.id === c.id ? r.comment : x; }).filter(function (x) { return !r.held || x.id !== c.id; });
                            draw();
                        }).catch(function (err) { ok.disabled = false; alert(err.message); });
                    };
                };
                var db = el("button", "mes-cmt-lnk", "Delete"); db.type = "button";
                db.onclick = function () {
                    if (!confirm("Delete your comment?")) return;
                    ch({ act: "del", id: c.id, k: S.k }).then(function () {
                        delete S.mine[c.id]; delete S.held[c.id]; save();
                        live = live.filter(function (x) { return x.id !== c.id; }); draw();
                    }).catch(function (err) { alert(err.message); });
                };
                acts.appendChild(eb); acts.appendChild(db);
            } else if (!c.wait && !c.arch && !c.a && !S.mine[c.id] && !hvMine) {
                var fb = el("button", "mes-cmt-lnk", S.rep[c.id] ? "Reported" : "⚑ Report"); fb.type = "button";
                fb.disabled = !!S.rep[c.id];
                fb.title = "Tell us this comment is spam or rude";
                fb.onclick = function () {
                    if (!confirm("Report this comment as spam or rude? We will look at it.")) return;
                    call({ act: "report", id: c.id, k: S.k }).then(function () { S.rep[c.id] = 1; save(); fb.textContent = "Reported"; fb.disabled = true; })
                        .catch(function (err) { alert(err.message); });
                };
                acts.appendChild(fb);
            }
            d.appendChild(acts);
            n.kids.forEach(function (k) { d.appendChild(node(k, depth + 1)); });
            return d;
        }
        function thread(listC) {
            var by = {}, roots = [];
            listC.forEach(function (c) { by[c.id] = { c: c, kids: [] }; });
            listC.forEach(function (c) { if (c.p && by[c.p] && c.p !== c.id) by[c.p].kids.push(by[c.id]); else roots.push(by[c.id]); });
            function sk(n) { n.kids.sort(function (a, b) { return a.c.d - b.c.d; }); n.kids.forEach(sk); }
            roots.sort(function (a, b) { return b.c.d - a.c.d; }); roots.forEach(sk);
            return roots;
        }
        function draw() {
            var cs = all();
            var roots = thread(cs);
            var n = cs.filter(function (c) { return !c.wait; }).length;
            head.textContent = n ? n.toLocaleString() + (n === 1 ? " comment" : " comments") : "No comments yet. Be the first!";
            list.innerHTML = "";
            roots.slice(0, shown).forEach(function (r) { list.appendChild(node(r, 0)); });
            more.hidden = roots.length <= shown;
            more.textContent = "Show more comments (" + Math.max(0, roots.length - shown) + " more)";
            save();
        }
        var archP = window.MESCommentsArchive ? window.MESCommentsArchive.list() : Promise.resolve([]);
        Promise.all([call(null).catch(function () { return { comments: [], hide: [], failed: 1 }; }), archP]).then(function (r) {
            live = r[0].comments || [];
            var hide = {};
            (r[0].hide || []).forEach(function (id) { hide[id] = 1; });
            arch = (r[1] || []).filter(function (c) { return !hide[c.id]; }).map(function (c) {
                var t = Date.parse(c.d + "T12:00:00Z") || 0;
                return { id: c.id, p: c.p || "", n: c.n, t: c.t, d: t, a: c.a, arch: 1 };
            });
            ready = true; draw();
            if (r[0].failed) { var m = el("p", "mes-cmt-msg err", "New comments could not be loaded right now."); box.insertBefore(m, head); }
            var h = /^#comment-([A-Za-z0-9_-]+)$/.exec(location.hash);
            if (h) { var t = document.getElementById("comment-" + h[1]); if (t) t.scrollIntoView({ block: "center" }); }
        });
    }
    window.MESComments = { mount: mount };
})();
