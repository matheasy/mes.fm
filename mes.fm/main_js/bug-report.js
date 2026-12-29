/* MES "🐞 Found a bug? Report it": a small dismissible pill at the bottom left (wide screens only, so it never sits on phone
   controls or bottom anchor ads), a "Report a bug" item right below the AI item of the burger / side menu and a link in the footer row.
   All three open one short form (what is wrong, optional email, optional screenshot link; the page address is filled in) that
   files the report as a task in the "Bugs" list of the owner's private mes.fm/edits (via /api/bug-report).
   Loaded by site-search.js when the page is idle. Skipped on private / utility pages, in the apps and on data-no-rating pages.
   Open it from anywhere with window.MESBug.open() or a #report-bug link. Pill hidden for good: localStorage mes-bug:hide = "1". */
(function () {
    "use strict";
    if (window.MESBug) return;
    var EXCLUDE = /^\/(ads|search-console|earnings|edits|qc|stream-prep|dashboard|polls-stats|installs-admin|portfolio|taxes|sov|lp|assets|random-wallets|finance|mfa|cash|tokens|strategy|summary|awc|galleries-studio|404|f|r|ri|pb|paste-view)(\/|$)|_https?_/;
    var API = "/api/bug-report", HIDE = "mes-bug:hide", MOCK = "mes-bug:mock", MIN_MS = 4000;
    var path = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
    if (EXCLUDE.test(path) || window.Capacitor || document.documentElement.hasAttribute("data-no-rating") ||
        (document.body && document.body.hasAttribute("data-no-rating")) || /^(404|page not found)/i.test(document.title)) return;
    var t0 = Date.now(), LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
    var BUG = '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><ellipse cx="12" cy="14" rx="5.6" ry="6.6" fill="#e03131"/><path d="M12 7.4v13.2" stroke="#1d1d1f" stroke-width="1.4"/><circle cx="12" cy="6.2" r="2.6" fill="#1d1d1f"/><circle cx="9.6" cy="12" r="1.1" fill="#1d1d1f"/><circle cx="14.4" cy="12" r="1.1" fill="#1d1d1f"/><circle cx="9.6" cy="16.4" r="1.1" fill="#1d1d1f"/><circle cx="14.4" cy="16.4" r="1.1" fill="#1d1d1f"/><path d="M6.5 11.5 3.6 10M6.4 15.4H3.4M7 18.6l-2.4 1.8M17.5 11.5l2.9-1.5M17.6 15.4h3M17 18.6l2.4 1.8M10.6 4.2 9.4 2.4M13.4 4.2l1.2-1.8" stroke="#1d1d1f" stroke-width="1.3" stroke-linecap="round"/></svg>';
    function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* ignore */ } return null; }

    var CSS =
        ".mes-bugpill{position:fixed;left:12px;bottom:12px;z-index:9;display:none;align-items:center;gap:0;font:600 13px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;border-radius:999px;background:#fff;border:1px solid #c9ced6;box-shadow:0 2px 8px rgba(0,0,0,.12);opacity:.82;transition:opacity .15s}" +
        ".mes-bugpill:hover,.mes-bugpill:focus-within{opacity:1}" +
        "@media (min-width:900px) and (min-height:560px){.mes-bugpill{display:inline-flex}}" +
        ".mes-bugpill.is-off{display:none!important}" +
        ".mes-bugpill button{appearance:none;-webkit-appearance:none;border:0;background:transparent;margin:0;font:inherit;color:#333;cursor:pointer}" +
        ".mes-bugpill .mes-bugpill__go{padding:6px 4px 6px 10px}" +
        ".mes-bugpill .mes-bugpill__x{padding:6px 9px 6px 6px;color:#777;font-size:15px;line-height:1}" +
        ".mes-bugpill button:hover{text-decoration:underline}" +
        ".mes-bugpill button:focus-visible{outline:2px solid #1a5fb4;outline-offset:1px;border-radius:999px}" +
        "body.dark-mode .mes-bugpill,body.dark .mes-bugpill{background:#262a30;border-color:#4a505a;box-shadow:0 2px 8px rgba(0,0,0,.5)}" +
        "body.dark-mode .mes-bugpill button,body.dark .mes-bugpill button{color:#e6e6e6}" +
        "body.dark-mode .mes-bugpill .mes-bugpill__x,body.dark .mes-bugpill .mes-bugpill__x{color:#b0b6bf}" +
        ".mes-bug{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,12,16,.55);box-sizing:border-box}" +
        ".mes-bug[hidden]{display:none}" +
        ".mes-bug__card{width:100%;max-width:470px;max-height:calc(100vh - 32px);overflow:auto;background:#fff;border-radius:12px;padding:18px 18px 14px;box-shadow:0 10px 40px rgba(0,0,0,.35);box-sizing:border-box;font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:left}" +
        ".mes-bug__card,.mes-bug__card *{color:#222;box-sizing:border-box}" +
        ".mes-bug__h{display:flex;align-items:center;gap:.4em;margin:0 0 .6em;font-size:1.15em;font-weight:700}" +
        ".mes-bug__h span{flex:1}" +
        ".mes-bug .mes-bug__close{appearance:none;border:0;background:transparent;font-size:22px;line-height:1;padding:2px 6px;cursor:pointer;color:#666;border-radius:6px}" +
        ".mes-bug label{display:block;font-weight:600;font-size:.92em;margin:.7em 0 .25em}" +
        ".mes-bug label small{font-weight:400;color:#666}" +
        ".mes-bug textarea,.mes-bug input[type=text],.mes-bug input[type=email],.mes-bug input[type=url]{display:block;width:100%;padding:.5em .6em;font:inherit;font-size:16px;color:#222;background:#fff;border:1px solid #b9bec6;border-radius:8px}" +
        ".mes-bug textarea{min-height:6.5em;resize:vertical}" +
        ".mes-bug textarea:focus,.mes-bug input:focus{outline:2px solid #1a5fb4;outline-offset:0;border-color:#1a5fb4}" +
        ".mes-bug .mes-bug__page{font-size:.85em;color:#555;word-break:break-all;margin:.6em 0 0}" +
        ".mes-bug .mes-bug__hint{font-size:.82em;color:#666;margin:.25em 0 0}" +
        ".mes-bug .mes-bug__hint a{color:#1a5fb4}" +
        ".mes-bug__acts{display:flex;flex-wrap:wrap;align-items:center;gap:.6em;margin-top:1em}" +
        ".mes-bug .mes-bug__send{min-height:42px;padding:.4em 1.1em;border-radius:8px;border:1px solid #1a5fb4;background:#1a5fb4;color:#fff!important;font:inherit;font-weight:700;cursor:pointer}" +
        ".mes-bug .mes-bug__send:disabled{opacity:.6;cursor:progress}" +
        ".mes-bug .mes-bug__ghost{min-height:42px;padding:.4em .9em;border-radius:8px;border:1px solid #b9bec6;background:transparent;font:inherit;cursor:pointer}" +
        ".mes-bug .mes-bug__msg{font-size:.92em;flex:1 1 100%}" +
        ".mes-bug .mes-bug__msg.is-err{color:#a3261c}" +
        ".mes-bug .mes-bug__msg.is-ok{color:#1b6e37;font-weight:600}" +
        ".mes-bug .mes-bug__note{font-size:.8em;color:#666;margin:.9em 0 0}" +
        ".mes-bug .mes-bug__note a{color:#1a5fb4}" +
        ".mes-bug__hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;overflow:hidden}" +
        "body.dark-mode .mes-bug__card,body.dark .mes-bug__card{background:#1f2227}" +
        "body.dark-mode .mes-bug__card,body.dark-mode .mes-bug__card *,body.dark .mes-bug__card,body.dark .mes-bug__card *{color:#e8e8e8}" +
        "body.dark-mode .mes-bug label small,body.dark-mode .mes-bug .mes-bug__hint,body.dark-mode .mes-bug .mes-bug__note,body.dark-mode .mes-bug .mes-bug__page,body.dark .mes-bug label small,body.dark .mes-bug .mes-bug__hint,body.dark .mes-bug .mes-bug__note,body.dark .mes-bug .mes-bug__page{color:#b8bec7}" +
        "body.dark-mode .mes-bug textarea,body.dark-mode .mes-bug input,body.dark .mes-bug textarea,body.dark .mes-bug input{background:#15171a;color:#eee;border-color:#555}" +
        "body.dark-mode .mes-bug .mes-bug__hint a,body.dark-mode .mes-bug .mes-bug__note a,body.dark .mes-bug .mes-bug__hint a,body.dark .mes-bug .mes-bug__note a{color:#8ab4f8}" +
        "body.dark-mode .mes-bug .mes-bug__send,body.dark .mes-bug .mes-bug__send{background:#2f6fd0;border-color:#2f6fd0;color:#fff!important}" +
        "body.dark-mode .mes-bug .mes-bug__ghost,body.dark .mes-bug .mes-bug__ghost{border-color:#666}" +
        "body.dark-mode .mes-bug .mes-bug__msg.is-err,body.dark .mes-bug .mes-bug__msg.is-err{color:#ff9b8f}" +
        "body.dark-mode .mes-bug .mes-bug__msg.is-ok,body.dark .mes-bug .mes-bug__msg.is-ok{color:#7fd69a}" +
        "body.dark-mode .mes-bug .mes-bug__close,body.dark .mes-bug .mes-bug__close{color:#bbb}";
    var st = document.createElement("style"); st.id = "mes-bug-css"; st.textContent = CSS; document.head.appendChild(st);

    function pageUrl() { return "https://mes.fm" + (location.pathname || "/"); }   // no query: share links can hold private data

    /* ---------- the form ---------- */
    var dlg = null, lastFocus = null;
    function build() {
        dlg = document.createElement("div");
        dlg.className = "mes-bug"; dlg.hidden = true;
        dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true"); dlg.setAttribute("aria-labelledby", "mes-bug-h");
        dlg.innerHTML = '<form class="mes-bug__card" novalidate>' +
            '<div class="mes-bug__h">' + BUG + '<span id="mes-bug-h">Found a bug? Report it</span><button type="button" class="mes-bug__close" aria-label="Close">×</button></div>' +
            '<label for="mes-bug-what">What is wrong?</label>' +
            '<textarea id="mes-bug-what" data-mes-mic="text" maxlength="2000" required placeholder="What did you do, what did you expect, and what happened instead?"></textarea>' +
            '<label for="mes-bug-shot">Screenshot link <small>(optional)</small></label>' +
            '<input id="mes-bug-shot" type="url" maxlength="500" autocomplete="off" placeholder="https://snipboard.io/...">' +
            '<p class="mes-bug__hint">Paste a screenshot at <a href="https://snipboard.io" target="_blank" rel="noopener">snipboard.io</a> (or any picture host) and copy its link here.</p>' +
            '<label for="mes-bug-email">Your email <small>(optional, only if you would like a reply)</small></label>' +
            '<input id="mes-bug-email" type="email" maxlength="254" autocomplete="email" placeholder="you@example.com">' +
            '<p class="mes-bug__page">Page: <span class="mes-bug__url"></span></p>' +
            '<input class="mes-bug__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
            '<div class="mes-bug__acts"><button type="submit" class="mes-bug__send">Send report</button><button type="button" class="mes-bug__ghost mes-bug__cancel">Cancel</button>' +
            '<div class="mes-bug__msg" aria-live="polite"></div></div>' +
            '<p class="mes-bug__note">The report goes to MES only (not posted anywhere). We also keep the page address and your browser name to find the bug. ' +
            '<a href="/privacy-policy#bug-reports" target="_blank" rel="noopener">Privacy</a></p></form>';
        document.body.appendChild(dlg);
        var form = dlg.querySelector("form");
        dlg.addEventListener("mousedown", function (e) { if (e.target === dlg) close(); });
        dlg.querySelector(".mes-bug__close").addEventListener("click", close);
        dlg.querySelector(".mes-bug__cancel").addEventListener("click", close);
        dlg.addEventListener("keydown", function (e) {
            if (e.key === "Escape") { e.stopPropagation(); close(); return; }
            if (e.key === "Tab") {   // keep focus inside the form
                var f = [].filter.call(form.querySelectorAll("button,textarea,input:not(.mes-bug__hp),a[href]"), function (x) { return !x.disabled && x.offsetParent !== null; });
                if (!f.length) return;
                if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
                else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
            }
        });
        form.addEventListener("submit", function (e) { e.preventDefault(); send(); });
    }
    function msg(text, kind) { var m = dlg.querySelector(".mes-bug__msg"); m.textContent = text; m.className = "mes-bug__msg" + (kind ? " is-" + kind : ""); }
    function open() {
        if (!dlg) build();
        lastFocus = document.activeElement;
        dlg.querySelector(".mes-bug__url").textContent = pageUrl();
        dlg.querySelector(".mes-bug__send").disabled = false;
        dlg.querySelector(".mes-bug__send").hidden = false;
        dlg.querySelector(".mes-bug__cancel").textContent = "Cancel";
        msg("");
        dlg.hidden = false;
        if (window.MESMic) window.MESMic();
        setTimeout(function () { dlg.querySelector("#mes-bug-what").focus(); }, 30);
    }
    function close() {
        if (!dlg || dlg.hidden) return;
        dlg.hidden = true;
        if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) { /* ignore */ }
    }
    var busy = false;
    function done(id, test) {
        msg(test ? "Thank you! (Test mode: saved in this browser only.)" : "Thank you! Your report is on our list" + (id ? " (#" + id + ")" : "") + ".", "ok");
        dlg.querySelector("#mes-bug-what").value = "";
        dlg.querySelector("#mes-bug-shot").value = "";
        dlg.querySelector(".mes-bug__send").hidden = true;
        dlg.querySelector(".mes-bug__cancel").textContent = "Close";
    }
    function send() {
        if (busy) return;
        var what = dlg.querySelector("#mes-bug-what").value.trim();
        var shot = dlg.querySelector("#mes-bug-shot").value.trim();
        var email = dlg.querySelector("#mes-bug-email").value.trim();
        if (what.replace(/\s+/g, "").length < 8) { msg("Please say a little more about what is wrong.", "err"); dlg.querySelector("#mes-bug-what").focus(); return; }
        if (shot && !/^https?:\/\/\S{3,}$/i.test(shot)) { msg("The screenshot link must start with http:// or https://.", "err"); return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) { msg("That email address does not look right (or leave it empty).", "err"); return; }
        var body = { what: what, email: email, shot: shot, url: pageUrl(), t: Math.max(Date.now() - t0, 0), hp: dlg.querySelector(".mes-bug__hp").value };
        if (body.t < MIN_MS) body.t = MIN_MS;   // the page has been open long enough by the time someone has typed a report
        busy = true; dlg.querySelector(".mes-bug__send").disabled = true; msg("Sending…");
        function mock() {   // local preview: no /api here, keep it in this browser
            var list = []; try { list = JSON.parse(ls(MOCK) || "[]"); } catch (e) { list = []; }
            list.unshift({ at: Date.now(), what: what, email: email, shot: shot, url: body.url }); ls(MOCK, JSON.stringify(list.slice(0, 50)));
            done("", true);
        }
        fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
            .then(function (r) {
                if (LOCAL && (r.status === 404 || r.status === 405 || r.status === 501 || r.status === 503)) { mock(); return; }
                return r.json().catch(function () { return {}; }).then(function (j) {
                    if (r.ok && j.ok) done(j.id || "");
                    else msg((j && j.error ? j.error.charAt(0).toUpperCase() + j.error.slice(1) + "." : "Could not send it.") + " You can also use the contact form.", "err");
                });
            })
            .catch(function () { if (LOCAL) mock(); else msg("Could not reach the server. Please try again, or use the contact form.", "err"); })
            .then(function () { busy = false; var b = dlg.querySelector(".mes-bug__send"); if (b) b.disabled = false; });
    }
    function wire(a) { a.addEventListener("click", function (e) { e.preventDefault(); open(); }); }

    /* ---------- the floating pill (wide screens only) ---------- */
    var pill = null;
    function addPill() {
        if (ls(HIDE) === "1" || document.querySelector(".mes-bugpill")) return;
        pill = document.createElement("div");
        pill.className = "mes-bugpill"; pill.setAttribute("role", "group"); pill.setAttribute("aria-label", "Report a bug");
        pill.innerHTML = '<button type="button" class="mes-bugpill__go" title="Found a bug? Report it">' + BUG + ' Report a bug</button>' +
            '<button type="button" class="mes-bugpill__x" title="Hide this button (Report a bug stays in the menu and the footer)" aria-label="Hide the Report a bug button">×</button>';
        pill.querySelector(".mes-bugpill__go").addEventListener("click", open);
        pill.querySelector(".mes-bugpill__x").addEventListener("click", function () { ls(HIDE, "1"); pill.remove(); pill = null; });
        document.body.appendChild(pill);
        // out of the way while a tool fills the window / screen, or the page is locked behind an overlay
        var FILL = ".mes-pfill,.mes-fill,.is-fill,.mes-fs,.tm-win,body.mg-viewing,body.mg-filling,body.gj-filling,.mes-pside";
        setInterval(function () {
            if (!pill) return;
            var off = !!(document.fullscreenElement || document.webkitFullscreenElement || document.querySelector(FILL));
            pill.classList.toggle("is-off", off);
        }, 1200);
    }

    /* ---------- burger / side menu: last item before the social row ---------- */
    function addMenu() {
        var seen = [];
        Array.prototype.forEach.call(document.querySelectorAll("li.navbar__item > a.navbar__link"), function (a) {
            var ul = a.closest("ul"); if (!ul || seen.indexOf(ul) >= 0) return; seen.push(ul);
            if (ul.querySelector("li[data-bug]")) return;
            var src = a.closest("li");
            var n = src.cloneNode(false); n.className = "navbar__item"; n.setAttribute("data-bug", "1");
            var l = document.createElement("a"); l.className = "navbar__link"; l.href = "/contact?subject=" + encodeURIComponent("Bug report");
            l.innerHTML = BUG + " "; l.appendChild(document.createTextNode("Report a bug")); n.appendChild(l);
            /* right below the "AI" item (owner, 2026-12-02); else before a social row at the END of the menu (some shells put the
               social icons first: inserting before them put the bug item at the very top) */
            var ai = [].filter.call(ul.children, function (li) { var x = li.querySelector("a.navbar__link"); return x && /^(https:\/\/mes\.fm)?\/ai\/?$/.test(x.getAttribute("href") || ""); })[0];
            var social = ul.querySelector("li.navbar__item--social");
            if (ai) ul.insertBefore(n, ai.nextSibling);
            else ul.insertBefore(n, social && social.parentNode === ul && !social.nextElementSibling ? social : null);
            wire(l);
        });
    }

    /* ---------- footer: right after "Contact Us" ---------- */
    function addFooter() {
        var f = document.getElementById("footer"); if (!f || f.querySelector("[data-bug]")) return;
        var c = [].filter.call(f.querySelectorAll("a.footer__text"), function (x) { return /\/contact(\.html)?\/?(\?|$)/.test(x.getAttribute("href") || ""); })[0];
        var a = document.createElement("a"); a.className = "footer__text"; a.setAttribute("data-bug", "1");
        a.href = "/contact?subject=" + encodeURIComponent("Bug report"); a.textContent = "Report a bug";
        var sep = document.createElement("span"); sep.className = "footer__separator"; sep.textContent = " | ";
        if (!c) return;
        var after = c.nextElementSibling && c.nextElementSibling.classList.contains("footer__separator") ? c.nextElementSibling : null;
        if (after) { after.parentNode.insertBefore(sep, after.nextSibling); after.parentNode.insertBefore(a, sep); }   // Contact | Report a bug | ...
        else { c.parentNode.insertBefore(sep, c.nextSibling); c.parentNode.insertBefore(a, sep.nextSibling); }
        wire(a);
    }

    addPill(); addMenu(); addFooter();
    document.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest('a[href="#report-bug"]');
        if (a) { e.preventDefault(); open(); }
    });
    if (location.hash === "#report-bug") open();
    window.MESBug = { open: open, close: close, showPill: function () { ls(HIDE, null); addPill(); } };
})();
