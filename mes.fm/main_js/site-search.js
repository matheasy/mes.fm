/* MES site search: a magnifier button in the header controls (left of A-/A+/moon) that opens a quick-search
   overlay, plus the search engine the mes.fm/search page uses (window.MESSearch).

   The index is mes.fm/search/index.json (built by build_search_index.py from the sitemap). It is only
   downloaded when someone opens the search (click, "/" or Ctrl/Cmd+K), never on page load.

   Loaded on every page: display-controls.js appends this script after building its controls (~1,000 pages);
   the math-hub shell pages, whose controls are inline, carry the <script> tag themselves (add_site_search.py
   patches them and their generators/templates). Finds either #header-controls or .header-controls, copies its
   buttons' class so the magnifier matches, and widens the space those headers reserve for the controls
   (padding-right on the header / floating bar) by the new button's width. */
(function () {
    "use strict";
    if (window.MESSearch) return;

    var INDEX_URL = "/search/index.json";
    var data = null, loading = null, prepared = null;
    var HC_CSS = [
        ".hc-more{display:none}",
        ".hc-group .hc-more{order:0}.hc-group #siteReadBtn{order:1}.hc-group #textSizeDownBtn,.hc-group #textSizeDown{order:2}.hc-group #textSizeUpBtn,.hc-group #textSizeUp{order:3}.hc-group #siteFavBtn{order:4}.hc-group #siteSearchBtn{order:5}.hc-group #themeToggleBtn,.hc-group #themeToggle{order:6}",
        "#hdrMorePanel{display:none}",
        /* the hide-the-top-bar tab is a phone / touch feature: its styling lives in the media block below, so without this rule desktops showed it
           as an unstyled up-arrow button at the bottom of the page (2026-12-02) */
        "#hdrBarTab{display:none}",
        "@media (max-width:768px),(pointer:coarse){",
        ".hc-group{gap:var(--hc-g,8px) !important;flex-wrap:nowrap !important;justify-content:flex-end !important;max-width:calc(100vw - 76px) !important}",
        ".hc-group .hc-btn{width:var(--hc-s,44px) !important;height:var(--hc-s,44px) !important;font-size:1.05em !important;flex:0 0 auto}#hdrMorePanel .hc-btn{width:44px !important;height:44px !important;font-size:1.05em !important;flex:0 0 auto}",
        ".hc-group .hc-btn svg{width:calc(var(--hc-s,44px) * .5) !important;height:calc(var(--hc-s,44px) * .5) !important}#hdrMorePanel .hc-btn svg{width:22px !important;height:22px !important}",
        ".hc-group .hc-more{display:flex !important}.hc-group .hc-more.hc-none{display:none !important}",
        /* the More panel: buttons that do not fit the one-row bar live here (press and hold any button to move it between the bar and the panel) */
        "#hdrMorePanel.open{display:block;position:fixed;z-index:2147483000;background:#fff;color:#222;border:1px solid #c9ced6;border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.35);padding:10px}",
        "#hdrMorePanel .hc-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}#hdrMorePanel .hc-hint{font:12px/1.35 system-ui,sans-serif;color:#555;margin:8px 2px 0;text-align:right;max-width:236px;margin-left:auto}",
        "body.dark-mode #hdrMorePanel.open,body.dark #hdrMorePanel.open{background:#2a2a2a;color:#eee;border-color:#4a4a4a}body.dark-mode #hdrMorePanel .hc-hint,body.dark #hdrMorePanel .hc-hint{color:#b8b8b8}",
        "body.hc-dc #header{padding-top:3.7em !important}body.hc-dc #header-controls{top:.4em;right:56px}",
        "#compact-nav{height:60px !important}",
        "body.is-stuck .hc-group{top:7px !important;right:54px !important;bottom:auto !important;transform:none !important}",
        "body.is-stuck #navbar-button{top:7px !important}body.is-stuck #navbar.hide{top:64px !important}",
        /* a small tab under the floating bar hides / shows the whole bar (logo, buttons, hamburger) on phones, like the tab on Google's own anchor ads */
        "#hdrBarTab{display:none;position:fixed;top:60px;right:62px;z-index:16;width:44px;height:18px;opacity:.7;padding:0;align-items:center;justify-content:center;background:#fff;color:#444;border:1px solid #cfd4da;border-top:0;border-radius:0 0 11px 11px;cursor:pointer;box-shadow:0 2px 4px rgba(0,0,0,.15)}",
        "#hdrBarTab:hover,#hdrBarTab:focus-visible{opacity:1}#hdrBarTab svg{transition:transform .2s}body.is-stuck #hdrBarTab{display:flex}",
        "body.hc-barhide #compact-nav{transform:translateY(-120%) !important}body.hc-barhide.is-stuck .hc-group,body.hc-barhide.is-stuck #navbar-button{display:none !important}",
        "body.hc-barhide #hdrBarTab{top:0}body.hc-barhide #hdrBarTab svg{transform:rotate(180deg)}",
        "body.dark-mode #hdrBarTab,body.dark #hdrBarTab{background:#2a2a2a;color:#eee;border-color:#454545}",
        "}",
        "@media (max-width:380px){body.is-stuck .hc-group{top:9px !important}}",
        "@media (max-width:480px){",
        "body.hc-hub .header{padding-bottom:58px !important}body.hc-hub:not(.is-stuck) #header-controls{bottom:6px !important}",
        "body.hc-math .top-bar{padding-bottom:58px !important}body.hc-math:not(.is-stuck) .header-controls{bottom:6px !important}",
        "}"
    ].join("");
    var mobMQ = window.matchMedia ? window.matchMedia("(max-width:768px),(pointer:coarse)") : null;

    /* ---------- engine ---------- */
    function norm(s) {
        s = String(s || "").toLowerCase();
        if (s.normalize) s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
        return s.replace(/['’]/g, "")
            .replace(/(\d)\/(\d)/g, "$1$2 $1 $2")           /* "9/11" matches 911, 9/11 and "9 11" */
            .replace(/[^a-z0-9]+/g, " ").trim();
    }
    function load() {
        if (data) return Promise.resolve(data);
        if (!loading) {
            loading = fetch(INDEX_URL, { credentials: "omit" }).then(function (r) {
                if (!r.ok) throw new Error("search index " + r.status);
                return r.json();
            }).then(function (d) {
                data = d;
                prepared = d.p.map(function (r) {
                    return { r: r, t: " " + norm(r[1]) + " ", w: " " + norm(r[2] + " " + d.cats[r[4]][1]) + " ",
                        u: " " + norm(r[0]) + " ", d: " " + norm(r[3]) + " " };
                });
                return d;
            }, function (e) { loading = null; throw e; });
        }
        return loading;
    }
    /* points for one term in one field: whole word > word prefix > anywhere (3+ letters) */
    function hit(field, term, whole, prefix, sub) {
        if (field.indexOf(" " + term + " ") !== -1) return whole;
        if (field.indexOf(" " + term) !== -1) return prefix;
        if (term.length >= 3 && field.indexOf(term) !== -1) return sub;
        return 0;
    }
    var CAT_BOOST = { calculators: 6, tools: 6, math: 2, fun: -2 };
    function search(q, cat) {
        if (!prepared) return { items: [], partial: false, terms: [] };
        var nq = norm(q), terms = nq ? nq.split(" ").filter(function (t, i, a) { return a.indexOf(t) === i; }) : [];
        var ci = -1;
        if (cat) data.cats.forEach(function (c, i) { if (c[0] === cat) ci = i; });
        var all = [], partial = [];
        prepared.forEach(function (p) {
            if (ci !== -1 && p.r[4] !== ci) return;
            if (!terms.length) { all.push({ p: p, s: 0 }); return; }
            var score = 0, matched = 0;
            terms.forEach(function (t) {
                var s = Math.max(hit(p.t, t, 12, 8, 4), hit(p.w, t, 5, 3, 1), hit(p.u, t, 4, 3, 1), hit(p.d, t, 3, 2, 1));
                if (s) { matched++; score += s; }
            });
            if (!matched) return;
            if (terms.length > 1 && p.t.indexOf(" " + nq + " ") !== -1) score += 15;
            else if (terms.length > 1 && p.t.indexOf(" " + nq) !== -1) score += 10;
            if (p.t.indexOf(" " + nq) === 0) score += 8;
            // a page whose title (without a leading "MES") or address IS the search gets to the top: "calculator" finds /calculator before the 100 other calculators
            var tt = p.t.replace(/^ mes /, " ");
            if (tt === " " + nq + " ") score += 40; else if (p.u === " " + nq.replace(/ /g, " ") + " " || p.u.replace(/ /g, "") === " " + nq.replace(/ /g, "") + " ") score += 30;
            // "calc", "calcul", "calculato", "calculator": the MES Calculator itself comes first (people look for BMI, GPA ... by their own names)
            if (p.r[0].replace(/\/$/, "") === "/calculator" && nq.length >= 3 && ("calculator".indexOf(nq) === 0 || nq === "calculators")) score += 200;
            score += CAT_BOOST[data.cats[p.r[4]][0]] || 0;
            (matched === terms.length ? all : partial).push({ p: p, s: score, m: matched });
        });
        var usePartial = !all.length && partial.length;
        var list = usePartial ? partial : all;
        list.sort(function (a, b) {
            return (b.m || 0) - (a.m || 0) || b.s - a.s || a.p.r[1].length - b.p.r[1].length || (a.p.r[1] < b.p.r[1] ? -1 : 1);
        });
        if (!terms.length) list.sort(function (a, b) { return a.p.r[1].localeCompare(b.p.r[1]); });
        return {
            partial: !!usePartial, terms: terms,
            items: list.map(function (x) {
                var r = x.p.r;
                return { path: r[0], title: r[1], where: r[2], desc: r[3], cat: data.cats[r[4]][0], catLabel: data.cats[r[4]][1], thumb: r[5] };
            })
        };
    }
    function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
    /* escape + wrap word-start matches of the query terms in <mark> */
    function highlight(text, terms) {
        text = String(text || "");
        var ts = (terms || []).filter(function (t) { return t.length > 1 || /\d/.test(t); });
        if (!ts.length) return esc(text);
        var re = new RegExp("(^|[^A-Za-z0-9À-ɏ])(" + ts.map(function (t) {
            return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }).sort(function (a, b) { return b.length - a.length; }).join("|") + ")", "gi");
        var out = "", last = 0, m;
        while ((m = re.exec(text))) {
            var start = m.index + m[1].length;
            out += esc(text.slice(last, start)) + "<mark>" + esc(m[2]) + "</mark>";
            last = start + m[2].length;
            if (re.lastIndex === m.index) re.lastIndex++;
        }
        return out + esc(text.slice(last));
    }
    /* open: lets pages that draw their own search button (the Next.js dashboards at mes.fm/portfolio, /assets, ...) open the same overlay */
    window.MESSearch = { load: load, search: search, highlight: highlight, esc: esc, norm: norm, open: open, cats: function () { return data ? data.cats : []; } };

    /* ---------- header button + overlay ---------- */
    var group = null;
    var onSearchPage = /^\/search\/?$/.test(location.pathname);
    var ICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" style="display:block">' +
        '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
        '<line x1="15.5" y1="15.5" x2="21" y2="21" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
    var btn = null, rbtn = null, loadingRA = false;
    var RICON = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false" style="display:block">' +
        '<path d="M3 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/>' +
        '<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

    /* the speaker button (read this page aloud, with the word and sentence highlighted): the engine (main_js/site-read-aloud.js, built from the
       MES Read Aloud browser extension's reader by build_site_read_aloud.py) is only downloaded when it is clicked */
    function readAloud() {
        if (window.MESReadAloud) { window.MESReadAloud.toggle(); return; }
        if (loadingRA) return;
        loadingRA = true; rbtn.setAttribute("aria-busy", "true");
        var sc = document.createElement("script");
        sc.src = "/main_js/site-read-aloud.js?v=1";
        sc.onload = function () { loadingRA = false; rbtn.removeAttribute("aria-busy"); if (window.MESReadAloud) window.MESReadAloud.toggle(); };
        sc.onerror = function () { loadingRA = false; rbtn.removeAttribute("aria-busy"); };
        document.head.appendChild(sc);
    }


    /* ---- Favourites: a star that adds / removes this page in mes.fm/fav (list in localStorage "mes-fav:v1", same format the /fav page
       uses), plus a "Favourites" link in the side menu. Extra button on phones (hidden behind the chevron with read aloud / text size). */
    var fbtn = null, FKEY = "mes-fav:v1";
    var STAR = '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" focusable="false"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
    var STARON = STAR.replace('fill="none"', 'fill="#f5a623"').replace('stroke="currentColor"', 'stroke="#f5a623"');
    function favPath() {
        var p = location.pathname.replace(/\/index\.html$/, "/").replace(/\.html$/, "");
        if (p.length > 1) p = p.replace(/\/+$/, "");
        return p || "/";
    }
    function favLoad() {
        try { var s = JSON.parse(localStorage.getItem(FKEY)); if (s && Array.isArray(s.groups) && s.groups.length) return s; } catch (e) { /* ignore */ }
        return { v: 1, groups: [{ id: "g" + Date.now().toString(36), name: "Favourites", open: true, items: [] }], to: "" };
    }
    function favSave(s) { try { localStorage.setItem(FKEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
    function favIn(s, p) { return s.groups.filter(function (g) { return g.items && g.items.indexOf(p) !== -1; }); }
    function favPaint() { if (!fbtn) return; var on = favIn(favLoad(), favPath()).length > 0; fbtn.innerHTML = on ? STARON : STAR; fbtn.setAttribute("aria-pressed", on ? "true" : "false"); var t = on ? "In your favourites (click to remove)" : "Add this page to your favourites"; fbtn.title = t; fbtn.setAttribute("aria-label", t); }
    /* Toast: big, upper-middle of the window (bottom / anchor ads used to cover a small one at the bottom), above everything,
       light card in light mode / dark card in dark mode, hides itself after 6 s (paused while hovered or focused). */
    var favToastEl, favToastT;
    function favToast(msg, actions, kind) {
        if (favToastEl) favToastEl.remove(); clearTimeout(favToastT);
        var dark = document.body.classList.contains("dark-mode") || document.body.classList.contains("dark") || document.documentElement.classList.contains("dark-mode");
        var bg = dark ? "#1f2430" : "#ffffff", fg = dark ? "#f3f4f6" : "#1a1a1a", ac = dark ? "#ffc552" : "#9a5b00", bd = dark ? "#3a4252" : "#e3c48a";
        favToastEl = document.createElement("div"); favToastEl.id = "mesFavToast"; favToastEl.setAttribute("role", "status"); favToastEl.setAttribute("aria-live", "polite");
        favToastEl.style.cssText = "position:fixed;left:50%;top:22vh;transform:translate(-50%,-8px);opacity:0;transition:opacity .18s,transform .18s;z-index:2147483647;" +
            "background:" + bg + ";color:" + fg + ";border:2px solid " + bd + ";border-radius:14px;padding:16px 20px;box-shadow:0 18px 50px rgba(0,0,0,.35);" +
            "display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:center;width:max-content;max-width:min(92vw,520px);box-sizing:border-box;font:600 18px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center";
        if (kind) { var ic = document.createElement("span"); ic.innerHTML = kind === "off" ? STAR.replace('width="21" height="21"', 'width="30" height="30"') : STARON.replace('width="21" height="21"', 'width="30" height="30"');
        ic.style.cssText = "display:inline-flex;color:" + fg; favToastEl.appendChild(ic); }
        var sp = document.createElement("span"); sp.textContent = msg; sp.style.cssText = "color:" + fg + ";font:inherit"; favToastEl.appendChild(sp);
        (actions || []).forEach(function (a) {
            var e = document.createElement(a.href ? "a" : "button"); e.textContent = a.label; if (a.href) e.href = a.href; else e.type = "button";
            e.style.cssText = "color:" + ac + ";font:inherit;font-weight:700;text-decoration:underline;background:none;border:0;padding:4px 2px;cursor:pointer;white-space:nowrap";
            if (a.run) e.addEventListener("click", function () { a.run(); hide(); });
            favToastEl.appendChild(e);
        });
        var x = document.createElement("button"); x.type = "button"; x.textContent = "\u00d7"; x.setAttribute("aria-label", "Close");
        x.style.cssText = "position:absolute;top:2px;right:6px;background:none;border:0;color:" + fg + ";opacity:.6;font:400 22px/1 system-ui,sans-serif;cursor:pointer;padding:4px";
        x.addEventListener("click", hide); favToastEl.appendChild(x);
        var el = favToastEl;
        function hide() { clearTimeout(favToastT); el.style.opacity = "0"; setTimeout(function () { el.remove(); if (favToastEl === el) favToastEl = null; }, 200); }
        function arm() { clearTimeout(favToastT); favToastT = setTimeout(hide, 6000); }
        el.addEventListener("mouseenter", function () { clearTimeout(favToastT); }); el.addEventListener("mouseleave", arm);
        el.addEventListener("focusin", function () { clearTimeout(favToastT); }); el.addEventListener("focusout", arm);
        document.body.appendChild(el);
        el.getBoundingClientRect(); el.style.opacity = "1"; el.style.transform = "translate(-50%,0)";
        arm();
    }
    function favToggle() {
        var s = favLoad(), p = favPath(), had = favIn(s, p);
        if (had.length) {
            var snap = JSON.stringify(s);
            had.forEach(function (g) { g.items.splice(g.items.indexOf(p), 1); });
            if (favSave(s)) favToast("Removed from your favourites", [{ label: "Undo", run: function () { try { localStorage.setItem(FKEY, snap); } catch (e) { /* ignore */ } favPaint(); } }], "off");
        } else {
            var g = s.groups.filter(function (x) { return x.id === s.to; })[0] || s.groups[0];
            g.items = g.items || []; g.items.push(p); g.open = true; s.to = g.id;
            if (favSave(s)) favToast("Added to " + g.name, [{ label: "Open favourites", href: "/fav" }, { label: "Undo", run: function () { var t = favLoad(); t.groups.forEach(function (x) { var i = (x.items || []).indexOf(p); if (i !== -1) x.items.splice(i, 1); }); favSave(t); favPaint(); } }], "on"); else favToast("Your browser would not save the favourite (private mode?)");
        }
        favPaint();
    }
    function favButton() {
        if (fbtn || !group || favPath() === "/fav" || document.getElementById("siteFavBtn")) return;
        fbtn = document.createElement("button"); fbtn.type = "button"; fbtn.id = "siteFavBtn";
        fbtn.className = (btn ? btn.className : "header-control-btn") + " hc-x";
        favPaint();
        group.insertBefore(fbtn, btn || group.firstChild);
        fbtn.addEventListener("click", favToggle);
        window.addEventListener("storage", function (e) { if (e.key === FKEY) favPaint(); });
    }
    var MENU_ICON = {
        fav: '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z" fill="#f5a623"/></svg>',
        top: '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><path d="M7 3h10v2h3.5v2.2c0 2.6-1.9 4.6-4.3 4.9A5.1 5.1 0 0 1 13 15.1V18h3v3H8v-3h3v-2.9a5.1 5.1 0 0 1-3.2-3c-2.4-.3-4.3-2.3-4.3-4.9V5H7zM5.5 7v.2c0 1.3.8 2.4 1.9 2.8A9 9 0 0 1 7 7.6V7zm13 0H17v.6a9 9 0 0 1-.4 2.4c1.1-.4 1.9-1.5 1.9-2.8z" fill="#e0a800"/></svg>',
        prem: '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><circle cx="12" cy="12" r="10.2" fill="#1f9d55"/><path d="M12 5.2v13.6M15.4 8.4c-.6-1-1.9-1.6-3.4-1.6-1.9 0-3.3 1-3.3 2.5 0 3.4 6.8 1.9 6.8 5.3 0 1.5-1.5 2.6-3.5 2.6-1.6 0-3-.7-3.6-1.8" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg>'
    };
    function favMenu() {
        Array.prototype.forEach.call(document.querySelectorAll("a.navbar__link"), function (a) {
            if (!/^(https:\/\/mes\.fm)?\/browser\/?$/.test(a.getAttribute("href") || "")) return;
            var li = a.closest("li"); if (!li || li.previousElementSibling && li.previousElementSibling.getAttribute("data-prem")) return;
            /* "My Favourites" (/fav), "Top Rated Pages" (/ratings, gold trophy) and "Premium: No Ads" (/premium, dollar coin), just above
               Browser Extensions (an app / Mobile Apps link, if one is ever restored, goes above Browser Extensions too);
               main.js skips /fav, /ratings, /premium and /browser when it counts the active tab, so no highlight shifts */
            [["data-fav", "/fav", "fav", "My Favourites"], ["data-top", "/ratings", "top", "Top Rated Pages"], ["data-prem", "/premium", "prem", "Premium: No Ads"]].forEach(function (it) {
                if (li.parentNode.querySelector("li[" + it[0] + "]")) return;
                var n = li.cloneNode(true); n.setAttribute(it[0], "1");
                var l = n.querySelector("a.navbar__link"); l.setAttribute("href", it[1]); l.innerHTML = MENU_ICON[it[2]] + " "; l.appendChild(document.createTextNode(it[3]));
                l.removeAttribute("id"); l.classList.remove("active-tab");
                li.parentNode.insertBefore(n, li);
            });
        });
    }
    /* "Mobile Apps" (/mobile-apps, phone icon) in every burger / side menu, right after Tools (and after a page's own
       "iPhone App" item, if it has one), so app links rank above Browser Extensions. Pages whose menu already links
       /mobile-apps are left alone. The item carries data-mapps, which main.js skips when it counts the active tab. */
    MENU_ICON.apps = '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><rect x="6" y="2" width="12" height="20" rx="2.6" fill="#4dabf7"/><rect x="8" y="4.6" width="8" height="12.8" rx=".8" fill="#fff"/><circle cx="12" cy="19.6" r="1" fill="#fff"/></svg>';
    function appsMenu() {
        var seen = [];
        Array.prototype.forEach.call(document.querySelectorAll("li.navbar__item > a.navbar__link"), function (a) {
            var ul = a.closest("ul"); if (!ul || seen.indexOf(ul) >= 0) return; seen.push(ul);
            var links = ul.querySelectorAll("a.navbar__link"), tools = null, i;
            for (i = 0; i < links.length; i++) {
                var h = links[i].getAttribute("href") || "";
                if (/(^|mes\.fm)\/mobile-apps(\.html)?\/?$/.test(h)) return;
                if (!tools && /(^|mes\.fm)\/tools(\.html)?\/?$/.test(h)) tools = links[i].closest("li");
            }
            var ref = tools || ul.querySelector("li[data-fav]") || (ul.querySelector('a.navbar__link[href$="/browser"]') || {}).parentNode;
            if (!ref || ref.parentNode !== ul) return;
            var after = !!tools;
            while (after && ref.nextElementSibling && ref.nextElementSibling.matches(".mes-applink, .pc-applink, [data-mandroid]")) ref = ref.nextElementSibling;
            var n = ref.cloneNode(true); n.className = "navbar__item"; n.setAttribute("data-mapps", "1");
            ["data-fav", "data-top", "data-prem", "data-mandroid"].forEach(function (k) { n.removeAttribute(k); });
            var l = n.querySelector("a.navbar__link"); if (!l) return;
            l.className = "navbar__link"; l.setAttribute("href", "/mobile-apps"); l.removeAttribute("target"); l.removeAttribute("rel"); l.removeAttribute("id"); l.removeAttribute("title");
            l.innerHTML = MENU_ICON.apps + " "; l.appendChild(document.createTextNode("Mobile Apps"));
            if (/^\/mobile-apps(\.html)?\/?$/.test(location.pathname)) { l.setAttribute("aria-current", "page"); l.classList.add("active-tab"); }
            ul.insertBefore(n, after ? ref.nextSibling : ref);
        });
    }
    /* "Android App" next to a page's "iPhone App" item (burger / side menu and the info bar), on the page of any MES app that is ready on
       Android but still waiting for Google Play's 12 installs (2026-12-02): it links /mobile-apps#android-<key>, which opens that app's two
       steps. The app comes from the page's own tester note (data-mes-tester) or, failing that, its App Store link (ANDROID_BY_IOS). Pages of an
       app with no iPhone version get the item after Tools. data-mapps makes main.js skip it when it counts the active tab. When an app goes
       public on Google Play, delete it from android-testers.js APPS and from ANDROID_BY_IOS here. */
    var ANDROID_BY_IOS = { "6809222891": "pct", "6824009307": "bmi", "6824035179": "grade", "6824052607": "gpa", "6824113713": "fitness",
        "6833587418": "polls", "6833587925": "timer", "6836608312": "copytext", "6836920574": "dimvolume", "6837411404": "audio",
        "6840862916": "pdf", "6841189194": "car", "6845909584": "blocks", "6846637645": "storage", "6847478686": "gpscamera", "6847975052": "bible",
        "6841188586": "kids", "6835241493": "openlimits", "6850480337": "gallery", "6846637539": "scan", "6847472156": "freekick",
        "6851357290": "landsnip", "6851374973": "avatar", "6850784010": "dyeburst", "6851542052": "notes", "6851543192": "docx", "6851542766": "text", "6851872045": "calendar", "6851825191": "music", "6851840033": "video", "6851834817": "photo", "6851835165": "draw", "6851836183": "simulators", "6851895119": "calculators",
        "6851991569": "typing", "6851990039": "converter", "6851929877": "math", "6851984021": "weather", "6851990111": "sky", "6851988764": "tools" };
    function androidMenu() {
        if (/^\/mobile-apps(\.html)?\/?$/.test(location.pathname)) return;
        var key = (document.querySelector("#android-testers-banner[data-mes-tester]") || { getAttribute: function () { return ""; } }).getAttribute("data-mes-tester");
        var ios = document.querySelectorAll('li.mes-applink a[href*="apps.apple.com"], li.pc-applink a[href*="apps.apple.com"]');
        if (!key && ios.length) { var m = (ios[0].getAttribute("href") || "").match(/id(\d{6,})/); key = m && ANDROID_BY_IOS[m[1]]; }
        if (!key) {                                                     // Android-only apps (no iPhone item, no tester note on the page)
            var pth = location.pathname.replace(/(\/index)?\.html$/, "").replace(/\/$/, "");
            key = { "/upscale": "upscale", "/ai": "ai", "/youtube-audio": "loudness", "/kids": "kids", "/gallery": "gallery", "/scan": "scan", "/free-kick": "freekick", "/brick-builder": "brickbuilder", "/bubble-burst": "dyeburst", "/avatar": "avatar", "/landsnip": "landsnip", "/notes": "notes", "/excel": "sheets", "/docx": "docx", "/text": "text", "/video": "video", "/chords": "music", "/metronome": "music", "/tuner": "music", "/brick-crash-test": "brickbuilder", "/watch": "gallery", "/photo": "photo", "/draw": "draw", "/calendar": "calendar", "/reminder": "calendar", "/weather": "weather" }[pth] || (/^\/kids-/.test(pth) ? "kids" : "");
        }
        if (!key || document.querySelector("li[data-mandroid]")) return;
        var href = "/mobile-apps#android-" + key, tip = "Ready on Android: 2 taps to install (Google Play lists new apps after 12 installs)";
        function make(ref, cls) {
            var n = ref.cloneNode(true); n.setAttribute("data-mapps", "1"); n.setAttribute("data-mandroid", "1");
            ["data-fav", "data-top", "data-prem", "data-mai"].forEach(function (k) { n.removeAttribute(k); });
            n.classList.remove("pc-applink"); n.classList.remove("mes-applink");
            var l = n.querySelector("a"); if (!l) return null;
            l.className = cls; l.setAttribute("href", href); ["target", "rel", "id"].forEach(function (k) { l.removeAttribute(k); }); l.title = tip;
            var svg = l.querySelector("svg"); l.innerHTML = ""; if (svg) { l.appendChild(svg); l.appendChild(document.createTextNode(" ")); }
            l.appendChild(document.createTextNode("Android App"));
            return n;
        }
        Array.prototype.forEach.call(ios, function (a) {                 // right after each iPhone App item (menu and info bar)
            var li = a.closest("li"); if (!li || !li.parentNode) return;
            var n = make(li, a.className); if (n) li.parentNode.insertBefore(n, li.nextSibling);
        });
        if (ios.length) return;
        var seen = [];                                                  // no iPhone item: after Tools in each burger / side menu
        Array.prototype.forEach.call(document.querySelectorAll("li.navbar__item > a.navbar__link"), function (a) {
            var ul = a.closest("ul"); if (!ul || seen.indexOf(ul) >= 0) return; seen.push(ul);
            var tools = [].filter.call(ul.querySelectorAll("a.navbar__link"), function (x) { return /(^|mes\.fm)\/tools(\.html)?\/?$/.test(x.getAttribute("href") || ""); })[0];
            var ref = tools && tools.closest("li"); if (!ref || ref.parentNode !== ul) return;
            var n = make(ref, "navbar__link"); if (!n) return;
            var l = n.querySelector("a"); l.innerHTML = MENU_ICON.apps + " "; l.appendChild(document.createTextNode("Android App"));
            ul.insertBefore(n, ref.nextSibling);
        });
    }
    /* "🤖 AI" (-> /ai, MES AI) in every burger / side menu: right below "Premium: No Ads" (2026-11-23, was the second item); a menu
       without the Premium item gets it after its first item (Home, or a calculator mini-site's own home). Menus that already link /ai are left alone. data-mai makes main.js skip
       it when it counts the active tab; it is highlighted on /ai and its language pages (/ai-es ...). */
    function aiMenu() {
        var seen = [];
        Array.prototype.forEach.call(document.querySelectorAll("li.navbar__item > a.navbar__link"), function (a) {
            var ul = a.closest("ul"); if (!ul || seen.indexOf(ul) >= 0) return; seen.push(ul);
            if (ul.querySelector("li[data-mai]") || [].some.call(ul.querySelectorAll("a.navbar__link"), function (x) { return /^(https:\/\/mes\.fm)?\/ai\/?$/.test(x.getAttribute("href") || ""); })) return;
            var first = (ul.querySelector("a.navbar__link--first") || {}).parentNode;
            if (!first || first.parentNode !== ul) first = [].filter.call(ul.children, function (li) { return li.matches("li.navbar__item:not(.navbar__item--social)") && li.querySelector("a.navbar__link"); })[0];
            if (!first) return;
            var prem = ul.querySelector("li[data-prem]"), at = prem && prem.parentNode === ul ? prem : first;
            var n = first.cloneNode(true); n.className = "navbar__item"; n.setAttribute("data-mai", "1");
            ["data-fav", "data-top", "data-prem", "data-mapps"].forEach(function (k) { n.removeAttribute(k); });
            var l = n.querySelector("a.navbar__link"); if (!l) return;
            l.className = "navbar__link"; l.setAttribute("href", "/ai"); ["target", "rel", "id", "title"].forEach(function (k) { l.removeAttribute(k); });
            l.title = "MES AI: free chat on your device, 10 free messages a day, or Claude / ChatGPT / Grok per message";
            l.textContent = "\ud83e\udd16 AI";
            if (/^\/ai(-[a-z]{2})?\/?$/.test(location.pathname)) { l.setAttribute("aria-current", "page"); l.classList.add("active-tab"); }
            ul.insertBefore(n, at.nextSibling);
        });
    }
    /* "Desktop Apps" (/desktop-apps: MES Screenshot for Mac and Windows, 2026-12-15) right after the Mobile Apps item of every burger
       menu; data-mapps keeps main.js from counting it for the active-tab highlight. */
    MENU_ICON.desk = '<svg viewBox="0 0 24 24" width="1.05em" height="1.05em" aria-hidden="true" focusable="false" style="vertical-align:-.15em"><rect x="2" y="3" width="20" height="13" rx="2" fill="none" stroke="#2563eb" stroke-width="2"/><path d="M8 21h8M12 16v5" stroke="#2563eb" stroke-width="2" stroke-linecap="round"/></svg>';
    function deskMenu() {
        var seen = [];
        Array.prototype.forEach.call(document.querySelectorAll("li.navbar__item > a.navbar__link"), function (a) {
            var ul = a.closest("ul"); if (!ul || seen.indexOf(ul) >= 0) return; seen.push(ul);
            if (ul.querySelector('a.navbar__link[href$="/desktop-apps"]')) return;
            var mob = null; Array.prototype.forEach.call(ul.querySelectorAll("a.navbar__link"), function (x) { if (!mob && /(^|mes\.fm)\/mobile-apps(\.html)?\/?$/.test(x.getAttribute("href") || "")) mob = x.closest("li"); });
            if (!mob || mob.parentNode !== ul) return;
            var n = mob.cloneNode(true); n.className = "navbar__item"; n.setAttribute("data-mapps", "1");
            var l = n.querySelector("a.navbar__link"); if (!l) return;
            l.className = "navbar__link"; l.setAttribute("href", "/desktop-apps"); l.removeAttribute("aria-current"); l.removeAttribute("target"); l.removeAttribute("id");
            l.innerHTML = MENU_ICON.desk + " "; l.appendChild(document.createTextNode("Desktop Apps"));
            if (/^\/desktop-apps(\.html)?\/?$/.test(location.pathname)) { l.setAttribute("aria-current", "page"); l.classList.add("active-tab"); }
            ul.insertBefore(n, mob.nextSibling);
        });
    }
    function menuExtras() { favMenu(); androidMenu(); appsMenu(); deskMenu(); aiMenu(); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", menuExtras); else menuExtras();

    /* Page text size marker for the MES Text Size browser extension: on a page that has its own header A- / A+ (ids textSizeDown / textSizeUp,
       textSizeDownBtn / textSizeUpBtn), <html data-mes-text-scale="125"> is set while the page's own size ("articleFontScale") is not 100, and a
       "mes-text-scale" event fires on document whenever it changes. The extension (1.2.0+) stands down on that page while the attribute is there,
       so the two never multiply each other (the extension used to undo / override the page's own A- / A+). Removed again at 100. */
    function textScaleMark() {
        var root = document.documentElement;
        if (!document.querySelector('[id^="textSize"]')) { if (root.hasAttribute("data-mes-text-scale")) { root.removeAttribute("data-mes-text-scale"); fire(null); } return; }
        var v = null; try { v = parseFloat(localStorage.getItem("articleFontScale")); } catch (e) { /* ignore */ }
        var on = isFinite(v) && v > 0 && v !== 100, cur = root.getAttribute("data-mes-text-scale");
        if (on && cur !== String(v)) { root.setAttribute("data-mes-text-scale", String(v)); fire(v); }
        else if (!on && cur != null) { root.removeAttribute("data-mes-text-scale"); fire(null); }
        function fire(x) { try { document.dispatchEvent(new CustomEvent("mes-text-scale", { detail: { scale: x || 100 } })); } catch (e) { /* ignore */ } }
    }
    /* Something else overriding the page's own A- / A+: a text-size extension (an MES Text Size older than 1.2, or any other) writes px font
       sizes with !important into the style="" of every text element, so the em-based page scale never reaches them and A+ seems dead.
       The notice is shown only when that is really happening (2026-12-03: a count of inline !important sizes anywhere in the page fired on
       pages where A- / A+ worked fine, e.g. from ads or widgets that write such styles):
       - after an A- / A+ click: up to 12 text elements of the article are measured before the click and 400 ms after it; if ANY of them
         changed size, the buttons work and nothing is said. Only when none changed AND most of them carry an inline px !important size
         is the notice shown.
       - on load (saved size not 100): only when most of those same article text elements carry an inline px !important size.
       A 1.2+ MES Text Size steps aside on the marker above, so its sizes are gone by then. */
    var tsWarned = false;
    function tsProbes() {
        var root = document.querySelector("article, #main-content, .post-body, .container, main") || document.body, out = [];
        var list = root.querySelectorAll("p, li, td, dd, blockquote");
        for (var i = 0; i < list.length && out.length < 12; i++) {
            var e = list[i];
            if (!e.textContent || e.textContent.trim().length < 20) continue;
            if (e.closest("aside, nav, header, footer, ins, iframe, #mes-aside, .mes-aside, #compact-nav, [id^='comments'], .adsbygoogle")) continue;
            if (!e.getClientRects().length) continue;
            out.push(e);
        }
        return out;
    }
    function tsForced(e) {
        for (var n = e; n && n.nodeType === 1; n = n.parentElement) {
            var st = n.style;
            if (st && st.getPropertyPriority("font-size") === "important" && /px$/.test(st.getPropertyValue("font-size"))) return true;
            if (n.tagName === "ARTICLE" || n.id === "main-content") break;
        }
        return false;
    }
    function tsSizes(list) { return list.map(function (e) { return parseFloat(getComputedStyle(e).fontSize) || 0; }); }
    function textScaleBlocked(probes, before) {
        if (tsWarned || !document.querySelector('[id^="textSize"]')) return;
        try { if (sessionStorage.getItem("mes-ts-blocked") === "1") return; } catch (e) { /* ignore */ }
        if (!probes) {
            var v = null; try { v = parseFloat(localStorage.getItem("articleFontScale")); } catch (e) { /* ignore */ }
            if (!isFinite(v) || v === 100) return;
            probes = tsProbes();
        } else {
            var after = tsSizes(probes);
            for (var i = 0; i < probes.length; i++) if (!probes[i].isConnected || Math.abs(after[i] - before[i]) > 0.25) return;   // it worked
        }
        if (probes.length < 3) return;
        var forced = probes.filter(tsForced).length;
        if (forced * 2 < probes.length) return;
        tsWarned = true; try { sessionStorage.setItem("mes-ts-blocked", "1"); } catch (e) { /* ignore */ }
        favToast("A browser extension is setting the text size on this page, so A- / A+ can't change it. Set the extension to 100% here, or update MES Text Size (1.2+ steps aside by itself).",
            [{ label: "Get MES Text Size", href: "/text-size" }]);
    }
    document.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest('[id^="textSize"]'); if (!b) return;
        var probes = tsWarned ? [] : tsProbes(), before = tsSizes(probes);
        setTimeout(textScaleMark, 0);
        if (probes.length) setTimeout(function () { textScaleBlocked(probes, before); }, 400);
    }, true);
    window.addEventListener("load", function () { setTimeout(function () { textScaleBlocked(); }, 1500); });
    window.addEventListener("storage", function (e) { if (e.key === "articleFontScale") setTimeout(textScaleMark, 0); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", textScaleMark); else textScaleMark();

    /* burger / side menu: the wide "MES.fm ✓" wordmark under the Hive / Telegram icons (main_img/mes-logo-small.png, 126x29, which wrapped onto its
       own row and sat off-centre) becomes the small square MES mark + "MES.fm", on the same row as the icons and the same 2em height. One place for
       the ~1,000 classic pages that carry it (the markup stays as it is; the menu is closed while this runs, so nothing jumps). */
    function navLogo() {
        var links = document.querySelectorAll(".navbar__item--social a.info-bar__logo-container:not(.mes-navlogo)");
        if (!links.length) return;
        if (!document.getElementById("mes-navlogo-css")) {
            var st = document.createElement("style"); st.id = "mes-navlogo-css";
            st.textContent = ".navbar__item--social .social-container--navbar{align-items:center!important;column-gap:1em!important}" +
                ".navbar__item--social a.info-bar__logo-container.mes-navlogo{display:inline-flex!important;align-items:center;gap:.45em;height:2em;margin:0!important;padding:0;" +
                "color:#fff!important;text-decoration:none;font-weight:700;font-size:1em;line-height:1;white-space:nowrap;vertical-align:middle}" +
                ".navbar__item--social a.mes-navlogo:hover .mes-navlogo__t,.navbar__item--social a.mes-navlogo:focus-visible .mes-navlogo__t{text-decoration:underline}" +
                ".navbar__item--social .mes-navlogo img.mes-navlogo__mark{display:block;width:2em;height:2em;margin:0;border-radius:.3em;box-shadow:0 0 0 1px rgba(255,255,255,.55)}" +
                ".navbar__item--social .mes-navlogo .mes-navlogo__t{color:#fff!important;letter-spacing:.01em}";
            document.head.appendChild(st);
        }
        Array.prototype.forEach.call(links, function (a) {
            a.classList.add("mes-navlogo");
            a.setAttribute("aria-label", "MES.fm home");
            a.innerHTML = '<img class="mes-navlogo__mark" src="/img/logo-mark-64.png" width="32" height="32" alt=""><span class="mes-navlogo__t">MES.fm</span>';
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", navLogo); else navLogo();

    /* on pages where this script runs before display-controls.js has built the controls (e.g. /search, which loads
       it up front), try again once every deferred script has run */
    function attach() {
        group = document.getElementById("header-controls") || document.querySelector(".header-controls");
        if (!group || document.getElementById("siteSearchBtn")) return !!group;
        var sib = group.querySelector("button");
        btn = document.createElement("button");
        btn.type = "button";
        btn.id = "siteSearchBtn";
        btn.className = sib ? sib.className : "header-control-btn";
        btn.setAttribute("aria-label", "Search mes.fm");
        btn.title = "Search mes.fm (/)";
        btn.innerHTML = ICON;
        group.insertBefore(btn, group.firstChild);
        btn.addEventListener("click", open);
        if (window.speechSynthesis && !document.documentElement.hasAttribute("data-secure-page")) {   /* never on a page with secrets: some voices are made on a server */
            rbtn = document.createElement("button");
            rbtn.type = "button";
            rbtn.id = "siteReadBtn";
            rbtn.className = btn.className;
            rbtn.setAttribute("aria-label", "Read this page aloud");
            rbtn.title = "Read this page aloud, highlighting the words (or the text you selected)";
            rbtn.innerHTML = RICON;
            group.insertBefore(rbtn, btn);
            rbtn.addEventListener("click", readAloud);
        }
        favButton();
        headerMore();
        reserve();
        var rt;
        window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(reserve, 100); });
        return true;
    }
    if (!attach()) document.addEventListener("DOMContentLoaded", attach);

    /* ---- phones / touch: recommended 44px header buttons + a chevron that shows or hides the extras (read aloud, A-, A+).
       Search and the theme button stay visible. The choice is remembered (localStorage hdrMore). Desktop is unchanged. Works for the
       three header families: display-controls.js pages (body.hc-dc), the hub pages with #header-controls (hc-hub) and the math-hub
       shell with .header-controls (hc-math). */
    function headerMore() {
        if (!group || document.getElementById("hdrMoreBtn")) return;
        var st = document.createElement("style"); st.id = "mes-hdr-more-css"; st.textContent = HC_CSS; document.head.appendChild(st);
        group.classList.add("hc-group");
        document.body.classList.add(document.getElementById("mes-display-controls-css") ? "hc-dc" : group.id === "header-controls" ? "hc-hub" : "hc-math");
        Array.prototype.forEach.call(group.querySelectorAll("button"), function (b) { b.classList.add("hc-btn"); });
        var sib = group.querySelector("button"), more = document.createElement("button");
        more.type = "button"; more.id = "hdrMoreBtn"; more.className = (sib ? sib.className.replace(/\bhc-x\b/, "") : "header-control-btn") + " hc-more";
        more.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="2.3" fill="currentColor"/><circle cx="12" cy="12" r="2.3" fill="currentColor"/><circle cx="19" cy="12" r="2.3" fill="currentColor"/></svg>';
        group.insertBefore(more, group.firstChild);
        /* phones: the bar is ONE row. Buttons not pinned to it sit in the More panel; press and hold a button (about half a second) to move it either way. */
        var KEYS = [["read", ["siteReadBtn"], "Read aloud"], ["tsd", ["textSizeDownBtn", "textSizeDown"], "Smaller text"], ["tsu", ["textSizeUpBtn", "textSizeUp"], "Larger text"], ["fav", ["siteFavBtn"], "Favourites"], ["search", ["siteSearchBtn"], "Search"], ["theme", ["themeToggleBtn", "themeToggle"], "Dark / light"]];
        var items = [];
        KEYS.forEach(function (k) { for (var n = 0; n < k[1].length; n++) { var e = document.getElementById(k[1][n]); if (e) { items.push({ key: k[0], el: e, name: k[2] }); break; } } });
        var DEFAULT_PINS = ["fav", "search", "theme"], MAXPIN = 6, pins = DEFAULT_PINS.slice();
        try { var sv = JSON.parse(localStorage.getItem("hdrPins")); if (Array.isArray(sv)) pins = sv.filter(function (x) { return typeof x === "string"; }).slice(0, MAXPIN); } catch (e) { /* ignore */ }
        var panel = document.createElement("div"); panel.id = "hdrMorePanel"; panel.setAttribute("role", "group"); panel.setAttribute("aria-label", "More header buttons");
        var row = document.createElement("div"); row.className = "hc-row"; var hint = document.createElement("div"); hint.className = "hc-hint";
        panel.appendChild(row); panel.appendChild(hint); document.body.appendChild(panel);
        function phone() { return !!(mobMQ && mobMQ.matches); }
        function layout() {
            var ph = phone();
            items.forEach(function (it) {
                var inBar = !ph || pins.indexOf(it.key) >= 0;
                (inBar ? group : row).appendChild(it.el); it.el.classList.add("hc-btn");
                var t = ph ? it.name + (inBar ? ". Press and hold to move it to the More menu." : ". Press and hold to pin it to the bar.") : null;
                if (t) it.el.setAttribute("data-hc-tip", t); else it.el.removeAttribute("data-hc-tip");
            });
            var extras = ph && items.some(function (it) { return pins.indexOf(it.key) < 0; });
            more.classList.toggle("hc-none", !extras); if (!extras || !ph) closePanel();
            hint.textContent = "Press and hold a button to move it to the bar. The more you pin, the smaller they get.";
            fitSize(); reserve();
        }
        /* every button on the bar stays on ONE row: they start at the 44px touch size and shrink (down to 30px) only when you pin enough of them that 44px would not fit */
        function fitSize() {
            if (!phone()) { group.style.removeProperty("--hc-s"); group.style.removeProperty("--hc-g"); return; }
            var n = group.querySelectorAll("button:not(.hc-none)").length, avail = Math.max(120, innerWidth - 76 - 4), size = 44, gap = 8;
            if (n * 44 + (n - 1) * 8 > avail) { gap = 6; size = Math.max(30, Math.floor((avail - (n - 1) * gap) / n)); }
            group.style.setProperty("--hc-s", size + "px"); group.style.setProperty("--hc-g", gap + "px");
        }
        window.addEventListener("resize", function () { fitSize(); reserve(); });
        function openPanel() {
            if (!phone()) return; var r = more.getBoundingClientRect(), gr = group.getBoundingClientRect();
            panel.classList.add("open"); panel.style.top = Math.round(r.bottom + 8) + "px"; panel.style.right = Math.max(8, Math.round(innerWidth - gr.right)) + "px";
            more.setAttribute("aria-expanded", "true"); more.setAttribute("aria-label", "Hide the More menu"); more.title = "Hide the More menu";
        }
        function closePanel() { panel.classList.remove("open"); more.setAttribute("aria-expanded", "false"); more.setAttribute("aria-label", "More buttons"); more.title = "More: read aloud, text size ..."; }
        closePanel();
        more.addEventListener("click", function () { panel.classList.contains("open") ? closePanel() : openPanel(); });
        document.addEventListener("click", function (e) { if (panel.classList.contains("open") && !panel.contains(e.target) && !more.contains(e.target)) closePanel(); }, true);
        document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePanel(); });
        var sy = window.scrollY; window.addEventListener("scroll", function () { if (Math.abs(window.scrollY - sy) > 30) { closePanel(); } sy = window.scrollY; }, { passive: true });
        panel.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; var it = items.filter(function (x) { return x.el === b; })[0]; if (it && (it.key === "read" || it.key === "search")) closePanel(); });
        /* press and hold */
        var holdT = null, sx = 0, sy2 = 0, suppress = 0;
        function startHold(e) {
            if (!phone()) return; var b = e.target.closest ? e.target.closest("button") : null; if (!b) return; var it = items.filter(function (x) { return x.el === b; })[0]; if (!it) return;
            sx = e.clientX; sy2 = e.clientY; clearTimeout(holdT);
            holdT = setTimeout(function () {
                holdT = null; var at = pins.indexOf(it.key);
                if (at >= 0) { pins.splice(at, 1); favToast(it.name + " moved to the More menu"); }
                else if (pins.length >= MAXPIN) { return; }
                else { pins.push(it.key); favToast(it.name + " is now on the bar"); }
                pins.sort(function (a, b2) { return KEYS.map(function (k) { return k[0]; }).indexOf(a) - KEYS.map(function (k) { return k[0]; }).indexOf(b2); });
                try { localStorage.setItem("hdrPins", JSON.stringify(pins)); } catch (er) { /* ignore */ }
                suppress = Date.now(); if (navigator.vibrate) navigator.vibrate(15); layout(); if (!pins.length || panel.classList.contains("open")) { if (more.classList.contains("hc-none")) closePanel(); else openPanel(); }
            }, 550);
        }
        function endHold() { clearTimeout(holdT); holdT = null; }
        [group, panel].forEach(function (c) {
            c.addEventListener("pointerdown", startHold); c.addEventListener("pointerup", endHold); c.addEventListener("pointercancel", endHold); c.addEventListener("pointerleave", endHold);
            c.addEventListener("pointermove", function (e) { if (holdT && (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy2) > 12)) endHold(); });
            c.addEventListener("contextmenu", function (e) { if (phone() && e.target.closest && e.target.closest("button")) e.preventDefault(); });
        });
        document.addEventListener("click", function (e) { if (suppress && Date.now() - suppress < 700) { e.stopPropagation(); e.preventDefault(); suppress = 0; } }, true);
        layout();
        if (mobMQ && mobMQ.addEventListener) mobMQ.addEventListener("change", layout); else if (mobMQ && mobMQ.addListener) mobMQ.addListener(layout);
        /* the hide / show tab */
        var tab = document.createElement("button"); tab.type = "button"; tab.id = "hdrBarTab";
        tab.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M5 15l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        document.body.appendChild(tab);
        function bar(hide, save) {
            document.body.classList.toggle("hc-barhide", hide); if (hide) closePanel();
            var t = hide ? "Show the top bar" : "Hide the top bar"; tab.setAttribute("aria-label", t); tab.title = t; tab.setAttribute("aria-expanded", hide ? "false" : "true");
            if (save) try { localStorage.setItem("hdrBar", hide ? "0" : "1"); } catch (e) { /* ignore */ }
        }
        var hid = false; try { hid = localStorage.getItem("hdrBar") === "0"; } catch (e) { /* ignore */ }
        bar(hid, false);
        tab.addEventListener("click", function () { bar(!document.body.classList.contains("hc-barhide"), true); });
    }

    /* the headers reserve room on the right for the controls (padding-right 150-180px); add the button's share */
    function reserve() {
        if (!btn || !btn.offsetWidth && !(group.classList.contains("hc-group") && mobMQ && mobMQ.matches)) return;
        if (group.classList.contains("hc-group") && mobMQ && mobMQ.matches) {   /* phones: the stuck bar needs room for exactly the visible buttons + the hamburger */
            var bar = document.getElementById("compact-nav");
            if (bar) { bar.style.removeProperty("padding-right"); bar.style.setProperty("padding-right", (group.offsetWidth + 54 + 14) + "px", "important"); }
            var pe = group.parentElement, lt = document.querySelector("#header .logo-text-container");
            if (pe) pe.style.removeProperty("padding-right"); if (lt) lt.style.removeProperty("padding-right");
            return;
        }
        var gs = getComputedStyle(group);
        var gap = parseFloat(gs.columnGap) || parseFloat(gs.gap) || 6;
        var extra = btn.offsetWidth + gap + (rbtn && rbtn.offsetWidth ? rbtn.offsetWidth + gap : 0) + (fbtn && fbtn.offsetWidth ? fbtn.offsetWidth + gap : 0);
        var els = [document.getElementById("compact-nav"), group.parentElement,
            document.querySelector("#header .logo-text-container")];
        els.forEach(function (el, i) {
            if (!el || els.indexOf(el) !== i) return;
            el.style.removeProperty("padding-right");
            var base = parseFloat(getComputedStyle(el).paddingRight) || 0;
            if (base >= 100) el.style.setProperty("padding-right", (base + extra) + "px", "important");
        });
    }

    var box, input, list, foot, status, items = [], active = -1, lastFocus, timer;
    function css() {
        if (document.getElementById("mes-search-css")) return;
        var st = document.createElement("style");
        st.id = "mes-search-css";
        st.textContent = [
            "#mes-search{position:fixed;inset:0;z-index:1000;display:none;background:rgba(15,23,32,.55);padding:8vh 16px 16px;box-sizing:border-box;overflow-y:auto;",
            "font-family:inherit;--ss-bg:#fff;--ss-fg:#1e2733;--ss-sub:#667085;--ss-line:#e3e7ec;--ss-hover:#e6f4f2;--ss-accent:#0f766e;--ss-mark:#ccfbf1}",
            "#mes-search.is-open{display:block}",
            "#mes-search *{box-sizing:border-box}",
            "#mes-search .ss-panel{max-width:640px;margin:0 auto;background:var(--ss-bg);color:var(--ss-fg);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,.35);overflow:hidden;text-align:left}",
            "#mes-search .ss-bar{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--ss-line)}",
            "#mes-search .ss-bar svg{flex:0 0 auto;color:var(--ss-accent)}",
            "#mes-search input{flex:1 1 auto;min-width:0;border:0;outline:0;background:transparent;color:var(--ss-fg);font:inherit;font-size:18px;padding:4px 0;-webkit-appearance:none;appearance:none}",
            "#mes-search input::-webkit-search-cancel-button{display:none}",
            "#mes-search .ss-close{flex:0 0 auto;border:1px solid var(--ss-line);background:transparent;color:var(--ss-sub);border-radius:6px;font:inherit;font-size:12px;padding:3px 7px;cursor:pointer}",
            "#mes-search ul{list-style:none;margin:0;padding:6px;max-height:60vh;overflow-y:auto}",
            "#mes-search li{margin:0;padding:0}",
            "#mes-search li a{display:flex;align-items:center;gap:12px;padding:8px 10px;border-radius:8px;color:var(--ss-fg) !important;text-decoration:none !important}",
            "#mes-search li a.is-active,#mes-search li a:hover{background:var(--ss-hover)}",
            "#mes-search .ss-thumb{flex:0 0 auto;width:44px;height:44px;border-radius:6px;object-fit:cover;background:var(--ss-line)}",
            "#mes-search .ss-ph{display:flex;align-items:center;justify-content:center;font-weight:700;color:var(--ss-accent);font-size:18px}",
            "#mes-search .ss-text{min-width:0;flex:1 1 auto}",
            "#mes-search .ss-title{display:block;font-weight:700;font-size:15px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
            "#mes-search .ss-where{display:block;font-size:12.5px;color:var(--ss-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}",
            "#mes-search mark{background:var(--ss-mark);color:inherit;border-radius:2px;padding:0 1px}",
            "#mes-search .ss-status{padding:14px 16px;color:var(--ss-sub);font-size:14px;margin:0}",
            "#mes-search span,#mes-search kbd,#mes-search mark{color:inherit}",   /* the pages' CSS reset paints every span #333, which left result titles and the key hints unreadable in dark mode */
            "#mes-search .ss-status:empty{display:none}",
            "#mes-search .ss-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 16px;border-top:1px solid var(--ss-line);font-size:13px;color:var(--ss-sub)}",
            "#mes-search .ss-foot a{color:var(--ss-accent) !important;font-weight:700;text-decoration:none !important}",
            "#mes-search .ss-foot a:hover{text-decoration:underline !important}",
            "#mes-search kbd{font:inherit;font-size:11px;border:1px solid var(--ss-line);border-radius:4px;padding:0 4px}",
            "body.dark-mode #mes-search,body.dark #mes-search{--ss-bg:#232323;--ss-fg:#eee;--ss-sub:#a0a8b3;--ss-line:#3a3a3a;--ss-hover:#1d3532;--ss-accent:#5eead4;--ss-mark:#134e4a}",
            "body.ss-lock{overflow:hidden}",
            "@media (max-width:600px){#mes-search{padding:10px 8px}#mes-search .ss-hint{display:none}#mes-search ul{max-height:none}}"
        ].join("");
        document.head.appendChild(st);
    }
    function build() {
        if (box) return;
        css();
        box = document.createElement("div");
        box.id = "mes-search";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", "Search mes.fm");
        box.innerHTML =
            '<div class="ss-panel"><form class="ss-bar" role="search" action="/search" method="get">' + ICON.replace('width="15" height="15"', 'width="20" height="20"') +
            '<input type="search" name="q" data-mes-mic="fill" autocomplete="off" spellcheck="false" placeholder="Search mes.fm" aria-label="Search mes.fm" ' +
            'role="combobox" aria-expanded="true" aria-controls="mes-search-list" aria-autocomplete="list">' +
            '<button type="button" class="ss-close" aria-label="Close search">Esc</button></form>' +
            '<p class="ss-status" role="status"></p><ul id="mes-search-list" role="listbox"></ul>' +
            '<div class="ss-foot"><a class="ss-all" href="/search">Search page &rarr;</a>' +
            '<span class="ss-hint"><kbd>&uarr;</kbd> <kbd>&darr;</kbd> to move &middot; <kbd>Enter</kbd> to open &middot; <kbd>Esc</kbd> to close</span></div></div>';
        document.body.appendChild(box);
        micLoader();
        input = box.querySelector("input");
        list = box.querySelector("ul");
        status = box.querySelector(".ss-status");
        foot = box.querySelector(".ss-all");
        box.addEventListener("mousedown", function (e) { if (e.target === box) close(); });
        box.querySelector(".ss-close").addEventListener("click", close);
        box.querySelector("form").addEventListener("submit", function (e) {
            e.preventDefault();
            go(active >= 0 && items[active] ? items[active].path : allUrl());
        });
        input.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(run, 60); });
        input.addEventListener("keydown", function (e) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!items.length) return;
                var n = Math.min(items.length, 8);
                move(e.key === "ArrowDown" ? (active + 1) % n : (active <= 0 ? n - 1 : active - 1));
            }
        });
        box.addEventListener("keydown", function (e) {
            if (e.key === "Escape") { e.preventDefault(); close(); }
            if (e.key === "Tab") {       /* keep focus inside the dialog */
                var f = box.querySelectorAll("input, button, a[href]");
                var first = f[0], last = f[f.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        });
    }
    function allUrl() {
        var q = input.value.trim();
        return "/search" + (q ? "?q=" + encodeURIComponent(q) : "");
    }
    function go(url) { location.href = url; }
    function move(i) {
        var links = list.querySelectorAll("a");
        if (links[active]) { links[active].classList.remove("is-active"); links[active].setAttribute("aria-selected", "false"); }
        active = i;
        if (links[i]) {
            links[i].classList.add("is-active");
            links[i].setAttribute("aria-selected", "true");
            input.setAttribute("aria-activedescendant", links[i].id);
            links[i].scrollIntoView({ block: "nearest" });
        } else input.removeAttribute("aria-activedescendant");
    }
    function run() {
        var q = input.value.trim();
        foot.href = allUrl();
        active = -1;
        input.removeAttribute("aria-activedescendant");
        if (!q) {
            items = [];
            list.innerHTML = "";
            status.textContent = "Search calculators, tools, math tutorials, memes, 9/11 and Hutchison Effect posts, livestreams...";
            foot.innerHTML = "Search page &rarr;";
            return;
        }
        if (!data) {
            status.textContent = "Loading...";
            load().then(run, function () { status.textContent = "Search is unavailable right now. Try again in a moment."; });
            return;
        }
        var res = search(q);
        items = res.items;
        var shown = items.slice(0, 8);
        status.textContent = !items.length ? "No pages match “" + q + "”." : res.partial ? "No page has every word; closest matches:" : "";
        list.innerHTML = shown.map(function (it, i) {
            var th = it.thumb ? '<img class="ss-thumb" src="' + esc(it.thumb) + '" alt="" loading="lazy" width="44" height="44">'
                : '<span class="ss-thumb ss-ph" aria-hidden="true">' + esc(it.title.charAt(0).toUpperCase()) + "</span>";
            return '<li><a id="ss-opt-' + i + '" role="option" aria-selected="false" href="' + esc(it.path) + '">' + th +
                '<span class="ss-text"><span class="ss-title">' + highlight(it.title, res.terms) + '</span><span class="ss-where">' +
                esc(it.catLabel) + (it.where && it.where !== it.catLabel ? " &middot; " + esc(it.where) : "") + "</span></span></a></li>";
        }).join("");
        list.querySelectorAll("img").forEach(function (im) { im.addEventListener("error", function () { im.style.visibility = "hidden"; }); });   /* not an onerror="": strict pages refuse inline handlers */
        foot.textContent = items.length > shown.length ? "See all " + items.length + " results →" : "Open on the search page →";
    }
    function open() {
        if (onSearchPage) {
            var own = document.getElementById("ss-q");
            if (own) { own.focus(); own.select(); own.scrollIntoView({ block: "center" }); return; }
        }
        build();
        lastFocus = document.activeElement;
        box.classList.add("is-open");
        document.body.classList.add("ss-lock");
        input.focus();
        input.select();
        load().catch(function () {});
        run();
    }
    function close() {
        if (!box || !box.classList.contains("is-open")) return;
        box.classList.remove("is-open");
        document.body.classList.remove("ss-lock");
        if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    /* "/" or Ctrl/Cmd+K opens the search from anywhere except text fields */
    document.addEventListener("keydown", function (e) {
        var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey) { e.preventDefault(); open(); }
        else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); open(); }
    });
    /* the burger / side menu closes when you click or tap anywhere outside it (it used to close only from its own button) */
    function outsideClose(e) {
        var nav = document.getElementById("navbar"), btn = document.getElementById("navbar-button");
        /* in this site's markup the "hide" class is what SHOWS the menu (main.js toggles it from the burger) */
        if (!nav || !btn || !nav.classList.contains("hide")) return;
        if (nav.contains(e.target) || btn.contains(e.target)) return;
        if (e.target.closest && e.target.closest("#mes-search,#hdrMorePanel,.hc-group")) return;
        btn.click();
    }
    document.addEventListener("click", outsideClose, true);
    document.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        var nav = document.getElementById("navbar"), btn = document.getElementById("navbar-button");
        if (nav && btn && nav.classList.contains("hide")) btn.click();
    });
    window.MESSearch.open = open;

    /* pages for secrets (<html data-secure-page>, harden_page.py: /keys): search, offline copy and page layout only; no ratings, bug report, voice or app links */
    var SECURE = document.documentElement.hasAttribute("data-secure-page");
    /* "Rate this page" stars (main_js/rating.js, ~4 KB): fetched only when the Comments bar / footer nears the screen.
       rating.js decides itself which pages get it (private / utility pages, data-no-rating). */
    function ratingLoader() {
        var a = document.getElementById("comments-button") || document.querySelector(".mes-comments-toggle") || document.getElementById("footer");
        if (!a || SECURE || window.__mesRatingLoad) return;
        window.__mesRatingLoad = 1;
        var done = false, t = 0;
        function go() {
            if (done) return; done = true;
            window.removeEventListener("scroll", onScroll);
            var s = document.createElement("script"); s.src = "/main_js/rating.js?v=3"; s.defer = true; document.head.appendChild(s);
        }
        function near() { var r = a.getBoundingClientRect(); return (r.width || r.height) && r.top < (window.innerHeight || 800) + 600; }
        function onScroll() { if (!t) t = setTimeout(function () { t = 0; if (near()) go(); }, 200); }
        window.addEventListener("scroll", onScroll, { passive: true });
        if (near()) go();
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ratingLoader); else ratingLoader();

    /* "🐞 Report a bug" (main_js/bug-report.js, ~12 KB): pill (wide screens), burger-menu item and footer link that file a report
       into the "Bugs" list of /edits through /api/bug-report. Loaded when the page is idle; bug-report.js skips private pages itself. */
    function bugLoader() {
        if (SECURE || window.__mesBugLoad) return; window.__mesBugLoad = 1;
        var go = function () { var s = document.createElement("script"); s.src = "/main_js/bug-report.js?v=2"; s.defer = true; document.head.appendChild(s); };
        var idle = function () { if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500); };
        if (document.readyState === "complete") idle(); else window.addEventListener("load", idle);
    }
    bugLoader();

    /* Chrome Web Store buttons (main_js/ext-store.js): only on extension pages (a /<slug>/mes-*.zip download) and /browser. */
    function extStoreLoader() {
        if (window.__mesExtStoreLoad) return;
        if (!/^\/browser(\/(index\.html)?)?$/.test(location.pathname) && !document.querySelector('a[href*="/mes-"][href*=".zip"]')) return;
        window.__mesExtStoreLoad = 1;
        var s = document.createElement("script"); s.src = "/main_js/ext-store.js?v=1"; s.defer = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", extStoreLoader); else extStoreLoader();

    // height grip under viewer boxes: any element with data-mes-grip gets the drag bar (main_js/height-grip.js)
    function gripLoader() {
        if (window.MESGrip || !document.querySelector("[data-mes-grip]") || document.getElementById("mes-hgrip-js")) return;
        var s = document.createElement("script"); s.id = "mes-hgrip-js"; s.src = "/main_js/height-grip.js?v=2"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", gripLoader); else gripLoader();
    /* Grid / List hub sections with a search + filter bar (/youtube, /livestreams, /math-qa ...): filters in a side column + Fill window (2026-12-18) */
    function listDashLoader() {
        if (window.MESListDash || !document.querySelector(".section-body > .ls-filter, [data-mes-listdash]") || document.getElementById("mes-listdash-js")) return;
        var s = document.createElement("script"); s.id = "mes-listdash-js"; s.src = "/main_js/list-dash.js?v=2"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", listDashLoader); else listDashLoader();
    /* Masonry (2026-12-17): card grids with uneven heights pack upward with no holes (main_js/masonry.js). Keep this list in step with SEL there. */
    function masonryLoader() {
        var sel = "[data-masonry],.hx-cols,.hx-eqgrid,.sx-cols,.sx-tables,.gj-cols,.cr-cols,.md-cols,.bz-cols,.em-mgx,.em-tables,.pe-lab-grid,.pe-graphs,.gr-ugrid,#px .px-cols,.so-grid,#si .si-cols,#si .si-tgrid,#sg .sg-markets,#sg .sg-two,.bh-tables,.mt-tables,.or-tables,.or-calc,.mb-tables,.up-grid,.ftl-grid,#sx .sx-groups,.ps-grid,#hr .hr-rgrid,#wm .wm-out,.bs-guide,.iv-wcards,.aid-checks,.gm-games,#ms .ms-sgrid,.gn-gl";
        if (window.MESMasonry || !document.querySelector(sel) || document.getElementById("mes-masonry-js")) return;
        var s = document.createElement("script"); s.id = "mes-masonry-js"; s.src = "/main_js/masonry.js?v=1"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", masonryLoader); else masonryLoader();
    /* Fill window / Full screen for a whole tool that has no own fill mode (2026-12-12): data-mes-panel on the tool's root element
       puts a right-aligned bar at its top with main_js/panel-view.js's buttons (Esc closes, light / dark switch inside). */
    function panelLoader() {
        var els = document.querySelectorAll("[data-mes-panel]");
        if (!els.length) return;
        function go() {
            if (!window.MESPanel) return;
            if (!document.getElementById("mes-panelbar-css")) {
                var st = document.createElement("style"); st.id = "mes-panelbar-css";
                st.textContent = ".mes-panelbar{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:.4em;margin:0 0 .6em}.mes-pfill>.mes-panelbar{position:sticky;top:-12px;z-index:5;margin:-12px -16px .6em;padding:8px 16px;background:inherit}.mes-pfill[data-mes-panel] .tu-seo,.mes-pfill[data-mes-panel] .mes-sfbar{display:none!important}";
                document.head.appendChild(st);
            }
            for (var i = 0; i < els.length; i++) {
                var el = els[i]; if (el.__mesPanel || el.__mesPanelBar) continue;
                var bar = document.createElement("div"); bar.className = "mes-panelbar"; el.__mesPanelBar = bar;
                el.insertBefore(bar, el.firstChild);
                window.MESPanel.add(el, { bar: bar, step: false });
            }
        }
        if (window.MESPanel) return go();
        var s = document.getElementById("mes-panelview-js");
        if (!s) { s = document.createElement("script"); s.id = "mes-panelview-js"; s.src = "/main_js/panel-view.js"; s.async = true; document.head.appendChild(s); }
        s.addEventListener("load", go);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", panelLoader); else panelLoader();
    /* <input list=...> boxes: a choice list that always shows every choice (Chrome's own filters by the text already typed; main_js/pick-list.js). */
    function pickListLoader() {
        if (window.MESPickList || !document.querySelector("input[list]") || document.getElementById("mes-picklist-js")) return;
        var s = document.createElement("script"); s.id = "mes-picklist-js"; s.src = "/main_js/pick-list.js?v=1"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pickListLoader); else pickListLoader();
    window.addEventListener("load", function () { setTimeout(pickListLoader, 1500); });
    /* "read the result aloud" buttons + voice menu on calculator result boxes: any element with data-mes-speak="<key>" (main_js/speak-answer.js). */
    function sayAnswerLoader() {
        if (window.MESSpeak || !window.speechSynthesis || !document.querySelector("[data-mes-speak]") || document.getElementById("mes-speak-js")) return;
        var s = document.createElement("script"); s.id = "mes-speak-js"; s.src = "/main_js/speak-answer.js?v=1"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sayAnswerLoader); else sayAnswerLoader();
    /* "Speak instead of typing" buttons: any box with data-mes-mic="text | fill | enter" (main_js/voice-input.js). MESMic() = a script just
       added such a box to the page (the search overlay, the problem report, the rating form). */
    function micLoader() {
        if (SECURE || window.MESVoiceIn || window.Capacitor || document.getElementById("mes-mic-js") || !document.querySelector("[data-mes-mic]")) return;
        var s = document.createElement("script"); s.id = "mes-mic-js"; s.src = "/main_js/voice-input.js?v=2"; s.async = true; document.head.appendChild(s);
    }
    window.MESMic = micLoader;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", micLoader); else micLoader();
    /* A- / 100% / A+ pill for single text boxes: any element with data-mes-tsize="<localStorage key>" (main_js/text-size.js). */
    function tsizeLoader() {
        if (window.MESTextSize || !document.querySelector("[data-mes-tsize]") || document.getElementById("mes-tsize-js")) return;
        var s = document.createElement("script"); s.id = "mes-tsize-js"; s.src = "/main_js/text-size.js?v=2"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tsizeLoader); else tsizeLoader();
    /* Offline copies (2026-11-25): pages that need no server get a service worker (main_js/offline.js -> /offline-sw.js), so they open
       with no connection after the first visit. Add a page here when it works without /api (leaderboards / sharing may need it). */
    var OFFLINE_PAGES = ["weather", "plants", "optical-illusions", "minesweeper", "chess", "connect-four", "backgammon", "blocks", "droplet", "bubble-burst", "clicker", "rock-rumble", "avatar", "landsnip", "tic-tac-toe", "poker", "billiards", "free-kick", "click-test",
        "dice-roller", "random-number-generator", "timer", "countdown-timer", "stopwatch", "alarm-clock", "pomodoro-timer", "interval-timer", "countdown-to-date",
        "clock", "calendar", "calculator", "unit-conversion", "2d-graphing-calculator", "3d-graphing-calculator", "matrix-calculator", "primes", "shapes-calculator",
        "geometry", "trigonometry", "statistics-calculator", "percentagecalculator", "gradecalculator", "weighted-average-calculator", "gpacalculator",
        "bmicalculator", "bmi-calculator-kids", "bmr-calculator", "tdee-calculator", "body-fat-calculator", "macro-calculator", "ideal-weight-calculator",
        "water-intake-calculator", "heart-rate-zone-calculator", "protein-intake-calculator", "calories-burned-calculator", "one-rep-max-calculator",
        "sleep-calculator", "pace-calculator", "tip-calculator", "age-calculator", "time-calculator", "days-between-dates-calculator", "fuel-cost-calculator",
        "compound-interest-calculator", "loan-calculator", "mortgagecalculator", "vatcalculator", "expense-splitter", "gematria", "earth-curvature-calculator",
        "copy-text", "speedreader", "typing-test", "emoji", "symbols", "latex", "enigma", "cryptography", "workout-planner", "practice-tests",
        "fsa-grade-4-numeracy", "fsa-grade-4-literacy", "fsa-grade-7-numeracy", "fsa-grade-7-literacy",
        "kids", "kids-flashcards", "kids-animal-sounds", "kids-abc", "kids-shapes", "kids-numbers", "kids-math", "kids-bible",
        "draw", "photo", "image-converter", "pdf", "pdf-tools", "merge-pdf", "split-pdf", "organize-pdf", "jpg-to-pdf", "pdf-to-jpg",
        "mandelbrot", "julia-set-explorer", "double-pendulum", "orbit-simulator", "fluid-simulator", "light-in-a-medium", "time-dilation",
        "inflationcalculator", "redshift-simulator", "mic-test", "keys"];
    function offlineLoader() {
        var p = location.pathname.replace(/\/index\.html$/, "").replace(/\.html$/, "").replace(/^\/+|\/+$/g, "");
        if (OFFLINE_PAGES.indexOf(p) < 0 || document.getElementById("mes-offline-js") || !("serviceWorker" in navigator)) return;
        var s = document.createElement("script"); s.id = "mes-offline-js"; s.src = "/main_js/offline.js?v=1"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "complete") offlineLoader(); else window.addEventListener("load", offlineLoader);
    /* right key names on a Mac (2026-12-22, main_js/key-names.js): Cmd / Option instead of Ctrl / Alt, or a PC keyboard's Windows / Alt once
       that is ticked on any page. ui = buttons, tips, keys and notes; tips = pages that show people's own text: only tips and messages.
       /video, /photo, /audio and /draw load it themselves; /notes, /record and /excel have their own; /blocks and /storage mean Ctrl. */
    var KEY_PAGES = {
        ui: "screenshot 3d-studio app-screenshots archive ascii billiards brick-builder brick-crash-test bridge-builder browser car-sandbox flight-simulator chess dark-mode " +
            "darkroom exif-viewer fav font-finder fonts gallery grounding-rod-simulator gta gta-6-map gta-stunt-jump-simulator gyroscope-simulator hutchison-effect-simulator " +
            "image-converter maps moon parallax quantum-computing reverse-image-search search solitaire spider-solitaire speedreader spin-wave-field text-size tracking " +
            "typing-test-transcribe typing-test-voice upscale watch watermark-remover workout-planner youtube-audio",
        tips: "ai ai-ar ai-de ai-es ai-fa ai-fr ai-hi ai-id ai-pt ai-ru ai-tr ai-vi ai-zh ai-detector copy-text docx edits image-to-text latex notes-record paste pdf text translate"
    };
    function keyNamesLoader() {
        if (window.MESKeys || !/Mac|iPhone|iPad/.test(navigator.platform || "") || document.getElementById("mes-keynames-js")) return;
        var p = location.pathname.replace(/\/index\.html$/, "").replace(/\.html$/, "").replace(/^\/+|\/+$/g, ""), only = "";
        Object.keys(KEY_PAGES).forEach(function (k) { if (KEY_PAGES[k].split(" ").indexOf(p) >= 0) only = k; }); if (!only) return;
        var s = document.createElement("script"); s.id = "mes-keynames-js"; s.dataset.only = only; s.src = "/main_js/key-names.js?v=1"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "complete") keyNamesLoader(); else window.addEventListener("load", keyNamesLoader);
    /* "− 1.00× +" speed buttons under every .video-embed (3Speak / YouTube players on mirror pages), main_js/video-speed.js. */
    function vspeedLoader() {
        if (window.MESVideoSpeed || !document.querySelector(".video-embed") || document.getElementById("mes-vspeed-js")) return;
        var s = document.createElement("script"); s.id = "mes-vspeed-js"; s.src = "/main_js/video-speed.js?v=5"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", vspeedLoader); else vspeedLoader();
    /* 3Speak slow? Quick switch to YouTube + "Watch on YouTube instead" bar under 3Speak players, main_js/speak-fallback.js (2026-11-30). */
    function speakLoader() {
        if (window.MESSpeakFallback || !document.querySelector(".video-embed video") || document.getElementById("mes-spfb-js")) return;
        var s = document.createElement("script"); s.id = "mes-spfb-js"; s.src = "/main_js/speak-fallback.js?v=6"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", speakLoader); else speakLoader();
    /* Hide / show bar above the explanation text of tool pages (.tu-seo) + remembered classic Important Notes boxes, main_js/seo-fold.js. */
    function seoFoldLoader() {
        if (window.MESSeoFold || document.getElementById("mes-seofold-js")) return;
        if (!document.querySelector(".tu-seo") && !document.querySelector(".hide-div-button.button + .box-border")) return;
        var s = document.createElement("script"); s.id = "mes-seofold-js"; s.src = "/main_js/seo-fold.js?v=4"; s.async = true; document.head.appendChild(s);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", seoFoldLoader); else seoFoldLoader();

    /* Standard | Wide | Theatre (| Show sidebar) in the floating compact bar (2026-11-02). On big screens (>= 1400px), while #compact-nav is
       showing, a small copy of the page's own width switch (aside.js .mes-mode, toc-flip.js .toc-mode, hub-theatre.js .hub-mode) sits in the
       bar. Each copy button just clicks the matching button of the page's switch, so all the logic (pageMode / pageWide / asideForce ...) stays
       in those scripts; pressed state and "Show sidebar" visibility are mirrored from the page's buttons. Not shown while the page's own switch
       is hidden (narrow windows) or when the page has none. */
    (function barModes() {
        var MQ = window.matchMedia ? matchMedia("(min-width:1400px)") : null;
        var src, wrap, copies = [], tries = 0;
        function find() { return document.querySelector(".mes-mode, .toc-mode, .hub-mode"); }
        function shown(el) { return !!(el && el.getClientRects().length); }
        function sync() {
            var bar = document.getElementById("compact-nav");
            if (!wrap || !bar) return;
            if (wrap.parentNode !== bar) place(bar);
            var srcBtns = src.querySelectorAll("button"), any = false;
            copies.forEach(function (c, i) {
                var s = srcBtns[i], vis = shown(s) && c.className !== "mes-bm-skip";
                c.hidden = !vis;
                if (s) c.setAttribute("aria-pressed", s.getAttribute("aria-pressed") === "true" ? "true" : "false");
                if (vis) any = true;
            });
            var on = any && MQ && MQ.matches && shown(src) && shown(bar) && (document.body.classList.contains("is-stuck") || bar.classList.contains("is-visible")) && !(document.body.classList.contains("hc-barhide") && window.matchMedia && matchMedia("(max-width:768px),(pointer:coarse)").matches);
            wrap.classList.toggle("on", !!on);
        }
        function place(bar) {
            var links = bar.querySelector(".compact-nav-links");
            if (links && links.parentNode === bar) bar.insertBefore(wrap, links.nextSibling); else bar.appendChild(wrap);
        }
        function build() {
            src = find();
            var bar = document.getElementById("compact-nav");
            if (!src || !bar) return false;
            if (!document.getElementById("mes-barmode-css")) {
                var st = document.createElement("style"); st.id = "mes-barmode-css";
                st.textContent = "#mes-barmode{display:none;flex:0 0 auto;align-items:center;border:1px solid #b9c2cc;border-radius:999px;overflow:hidden;background:#fff;font:13px/1.2 Arial,Helvetica,sans-serif;margin:0 4px}" +
                    "#mes-barmode.on{display:inline-flex}#mes-barmode button{border:0;background:transparent;color:#1479c7;font:inherit;padding:5px 10px;cursor:pointer;white-space:nowrap}" +
                    "#mes-barmode button[hidden]{display:none}#mes-barmode button:not([hidden])~button{border-left:1px solid #d5dbe2}#mes-barmode button:hover{background:#e8f2fb}" +
                    "#mes-barmode button[aria-pressed=true]{background:#1479c7;color:#fff}" +
                    ":is(body.dark-mode,body.dark) #mes-barmode{background:#2e2e2e;border-color:#555}:is(body.dark-mode,body.dark) #mes-barmode button{color:#6cb6f5}" +
                    ":is(body.dark-mode,body.dark) #mes-barmode button:not([hidden])~button{border-left-color:#4a4a4a}:is(body.dark-mode,body.dark) #mes-barmode button:hover{background:#26323d}" +
                    ":is(body.dark-mode,body.dark) #mes-barmode button[aria-pressed=true]{background:#6cb6f5;color:#111}";
                document.head.appendChild(st);
            }
            wrap = document.createElement("div");
            wrap.id = "mes-barmode"; wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", "Page width");
            Array.prototype.forEach.call(src.querySelectorAll("button"), function (s) {
                var b = document.createElement("button");
                if (s.classList.contains("toc-reopen")) b.className = "mes-bm-skip";   /* "Jump to" reopen: jump-to.js has its own bar button */
                b.type = "button"; b.textContent = s.textContent; b.title = s.title || s.textContent;
                b.addEventListener("click", function () { s.click(); setTimeout(sync, 0); });
                copies.push(b); wrap.appendChild(b);
            });
            place(bar);
            if (window.MutationObserver) {
                var mo = new MutationObserver(function () { clearTimeout(mo.t); mo.t = setTimeout(sync, 30); });
                mo.observe(src, { attributes: true, subtree: true, attributeFilter: ["aria-pressed", "class", "style", "hidden"] });
                mo.observe(bar, { attributes: true, attributeFilter: ["class", "style"] });
                mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
                mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
            }
            window.addEventListener("resize", function () { clearTimeout(build.t); build.t = setTimeout(sync, 100); });
            sync();
            return true;
        }
        function retry() { if (wrap || build() || ++tries > 8) return; setTimeout(retry, 700 * tries); }   /* aside.js / toc-flip.js / hub-theatre.js / the bar may come later */
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(retry, 300); }); else setTimeout(retry, 300);
    })();

    /* "⤢ Fill window" everywhere (2026-11-24, after a subscriber could not find the Photo Editor's Full window button and the owner had the
       same trouble on other tools). When a page has its own Fill window / Full window button (stage-ctl.js View bar, panel-view.js cards,
       the Photo Editor, Darkroom, Draw, games ... found by data-mes-fill or by the button's words), a "⤢ Fill window" button is added to the
       end of the page's width switch (Standard | Wide | Theatre, and so to its copy in the floating bar); it just clicks the page's own
       button. A one-time tip (localStorage mes-fillhint) points at the page's button the first time such a page is opened. */
    (function fillShortcut() {
        var RX = /^[\s⤢⛶↗]*(fill (the )?(browser )?window|full window)\b/i;
        function vis(b) { return !!(b && b.getClientRects().length && getComputedStyle(b).visibility !== "hidden"); }
        function target() {
            var list = document.querySelectorAll("[data-mes-fill], button"), best = null;
            for (var i = 0; i < list.length; i++) {
                var b = list[i];
                if (b.classList.contains("mes-fillsc") || b.closest("#mes-barmode, #hdrMorePanel, .mes-fillhint")) continue;
                if (!b.hasAttribute("data-mes-fill") && !RX.test((b.textContent || "").trim()) && !RX.test(b.getAttribute("aria-label") || "")) continue;
                if (vis(b)) return b; if (!best) best = b;
            }
            return best;
        }
        function mk() {
            var b = document.createElement("button"); b.type = "button"; b.className = "mes-fillsc"; b.textContent = "⤢ Fill window";
            b.title = "Make the tool fill the browser window (the tool's own Fill window button). Esc goes back";
            b.addEventListener("click", function () {
                var t = target(); if (!t) return;
                try { t.scrollIntoView({ block: "nearest" }); } catch (e) { /* ignore */ }
                t.click();
            });
            return b;
        }
        function css() {
            if (document.getElementById("mes-fillsc-css")) return;
            var st = document.createElement("style"); st.id = "mes-fillsc-css";
            st.textContent = ":is(.mes-mode,.hub-mode,.toc-mode,#mes-barmode) button.mes-fillsc{font-weight:700;color:#fff;background:#6d28d9}" +
                ":is(.mes-mode,.hub-mode,.toc-mode,#mes-barmode) button.mes-fillsc:hover{background:#7c3aed}" +
                ":is(body.dark-mode,body.dark) :is(.mes-mode,.hub-mode,.toc-mode,#mes-barmode) button.mes-fillsc{color:#111;background:#b69cff}" +
                ".mes-fillhint{position:fixed;z-index:2147483600;max-width:270px;background:#1d6fd1;color:#fff;font:14px/1.4 Arial,Helvetica,sans-serif;padding:10px 32px 10px 12px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.3)}" +
                ".mes-fillhint b{color:#fff}.mes-fillhint::before{content:'';position:absolute;top:-7px;left:var(--ax,24px);border:7px solid transparent;border-top:0;border-bottom-color:#1d6fd1}" +
                ".mes-fillhint button{position:absolute;top:4px;right:6px;background:none;border:0;color:#fff;font:400 20px/1 system-ui,sans-serif;cursor:pointer;padding:2px 4px}";
            document.head.appendChild(st);
        }
        function add() {
            var t = target(); if (!t) return false;
            css();
            Array.prototype.forEach.call(document.querySelectorAll(".mes-mode, .hub-mode, .toc-mode, #mes-barmode"), function (g) {
                if (g.querySelector(".mes-fillsc")) return;
                if (g.id === "mes-barmode" && Array.prototype.some.call(g.querySelectorAll("button"), function (x) { return /Fill window/.test(x.textContent); })) return;
                g.appendChild(mk());
            });
            hint(t);
            return true;
        }
        function hint(t) {
            if (window.innerWidth < 700) return;                         // on a phone the bubble covered the first box of the tool
            try { if (localStorage.getItem("mes-fillhint") === "1") return; } catch (e) { return; }
            if (!vis(t)) return;
            var r = t.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight - 60) return;   /* only when the button is on screen */
            try { localStorage.setItem("mes-fillhint", "1"); } catch (e) { /* ignore */ }
            var h = document.createElement("div"); h.className = "mes-fillhint"; h.setAttribute("role", "status");
            var key = /Full window/i.test(t.textContent) ? " (key F)" : "";
            h.innerHTML = "Tip: <b>" + (t.textContent || "Fill window").trim().replace(/[<>&]/g, "") + "</b>" + key + " makes this tool fill your whole browser window. Press it again to go back.";
            var x = document.createElement("button"); x.type = "button"; x.setAttribute("aria-label", "Close tip"); x.textContent = "×"; h.appendChild(x);
            document.body.appendChild(h);
            var w = h.offsetWidth, left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
            h.style.left = left + "px"; h.style.top = (r.bottom + 10) + "px"; h.style.setProperty("--ax", Math.max(10, Math.min(w - 24, r.left + r.width / 2 - left - 7)) + "px");
            function close() { h.remove(); removeEventListener("scroll", close, true); t.removeEventListener("click", close); }
            x.addEventListener("click", close); t.addEventListener("click", close); addEventListener("scroll", close, true); setTimeout(close, 14000);
        }
        var n = 0;
        function retry() { add(); if (++n < 6) setTimeout(retry, 900 * n); }   /* pages build their buttons late; the width switch / floating bar copy also come later */
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(retry, 500); }); else setTimeout(retry, 500);
    })();

    /* 2026-11-26: every tool / simulator page's own "Fill window" / "Full window" / "Full width" / "Full screen" button stands out like /photo's:
       a solid pill in the page's accent (--accent on tool pages, else blue) with bold text in whichever of white / near-black reads
       better on it (the accent is darkened until white reaches 4.5:1 when neither does). Found by its words (or data-mes-fill);
       menu items, long labels, icon-only buttons, /photo's own and the width-switch shortcut are left alone; data-mes-nofill opts out. */
    (function fillButtons() {
        var RX = /^[\s⤢⛶↗⇱⛶︎️]*(fill (the )?(browser )?window|full window|full width|full ?screen|fullscreen)\b/i;
        var SKIP = "[role=menu],[role=menuitem],[role=listbox],[class*=menu],[class*=Menu],[class*=pop],[class*=drop],select,.mes-fillhint,#hdrMorePanel,#mes-barmode";
        var probe = null, sc = 0;
        function rgb(v) {
            if (!v) return null;
            if (!probe) { probe = document.createElement("i"); probe.style.display = "none"; document.body.appendChild(probe); }
            probe.style.color = ""; probe.style.color = v.trim(); if (!probe.style.color) return null;
            var m = getComputedStyle(probe).color.match(/[\d.]+/g); return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : null;
        }
        function lum(c) { return c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce(function (s, x, i) { return s + x * [0.2126, 0.7152, 0.0722][i]; }, 0); }
        function cr(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function hex(c) { return "#" + c.map(function (x) { return ("0" + Math.round(x).toString(16)).slice(-2); }).join(""); }
        function paint(b) {
            var dark = /(^|\s)dark(-mode)?(\s|$)/.test(document.body.className);
            var c = rgb(getComputedStyle(b).getPropertyValue("--accent")) || rgb(dark ? "#6ea8fe" : "#1d6fd1");
            var W = [255, 255, 255], K = [17, 17, 17], fg;
            if (cr(c, W) >= 4.5) fg = W; else if (cr(c, K) >= 6) fg = K;
            else { for (var i = 0; i < 12 && cr(c, W) < 4.5; i++) c = c.map(function (x) { return x * 0.9; }); fg = W; }
            b.style.setProperty("--mes-fb", hex(c)); b.style.setProperty("--mes-ft", hex(fg));
        }
        function css() {
            if (document.getElementById("mes-fillbtn-css")) return;
            var st = document.createElement("style"); st.id = "mes-fillbtn-css";
            st.textContent = "button.mes-fillbtn.mes-fillbtn{background:var(--mes-fb,#1d6fd1)!important;color:var(--mes-ft,#fff)!important;border-color:var(--mes-fb,#1d6fd1)!important;font-weight:700!important;box-shadow:0 1px 3px rgba(0,0,0,.25)!important;opacity:1!important}" +
                "button.mes-fillbtn.mes-fillbtn *{color:inherit!important}button.mes-fillbtn.mes-fillbtn:hover{filter:brightness(1.12)}" +
                "button.mes-fillbtn.mes-fillbtn:focus-visible{outline:2px solid var(--mes-fb,#1d6fd1)!important;outline-offset:2px}" +
                "button.mes-fillbtn.mes-fillbtn[aria-pressed=true],button.mes-fillbtn.mes-fillbtn.is-on,button.mes-fillbtn.mes-fillbtn.on,button.mes-fillbtn.mes-fillbtn.active{box-shadow:0 0 0 2px var(--mes-ft,#fff) inset,0 0 0 2px var(--mes-fb,#1d6fd1)!important}";
            document.head.appendChild(st);
        }
        function want(b) {
            if (b.classList.contains("mes-fillsc") || b.hasAttribute("data-mes-nofill") || /^pe-(winbtn|fsbtn)$/.test(b.id)) return false;
            var t = (b.textContent || "").replace(/\s+/g, " ").trim();
            if (!b.hasAttribute("data-mes-fill") && (t.length > 24 || !RX.test(t))) return false;
            return !b.closest(SKIP);
        }
        function scan() {
            sc = 0;
            var list = document.querySelectorAll("button:not(.mes-fillbtn):not([data-mes-fchk])");
            for (var i = 0; i < list.length; i++) {
                var b = list[i];
                if (!(b.textContent || "").trim()) continue;   // filled in later: look again next scan
                if (want(b)) { css(); b.classList.add("mes-fillbtn"); paint(b); } else if (RX.test(b.textContent.trim()) === false) b.setAttribute("data-mes-fchk", "");
            }
        }
        function repaint() { Array.prototype.forEach.call(document.querySelectorAll("button.mes-fillbtn"), paint); }
        function later() { if (!sc) sc = setTimeout(scan, 400); }
        function start() {
            scan(); setTimeout(scan, 1500); setTimeout(scan, 4000);
            try {
                new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
                new MutationObserver(function () { setTimeout(repaint, 60); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
            } catch (e) { /* ignore */ }
        }
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
    })();

    /* Typing on a phone held sideways (2026-11-07): with the keyboard open the visible strip is only ~100-200px tall, the
       floating compact bar takes 60px of it, and the browser's own autofill strip (key / card / pin) sits over the bottom
       without the browser counting it, so the field ended up hidden. While a text field has focus and the visible area
       (visualViewport) is under 330px tall, html.mes-kb hides the floating bar / pinned header controls / known sticky
       panels, and the field is scrolled to just under the top of the visible strip (room for its label above it).
       Portrait phones and computers are untouched. */
    (function keyboardFit() {
        var vv = window.visualViewport;
        if (!vv || !window.matchMedia || !matchMedia("(pointer: coarse)").matches) return;
        var st = document.createElement("style");
        st.textContent = "html.mes-kb #compact-nav,html.mes-kb #hdrBarTab,html.mes-kb #hdrMorePanel,html.mes-kb .mes-top{display:none !important}" +
            "html.mes-kb body.is-stuck .hc-group,html.mes-kb body.is-stuck #header-controls,html.mes-kb body.is-stuck .header-controls,html.mes-kb body.is-stuck #navbar-button{visibility:hidden !important}" +
            "html.mes-kb #mc-display,html.mes-kb .sg-strip{position:static !important}";
        (document.head || document.documentElement).appendChild(st);
        var NOTEXT = /^(checkbox|radio|range|button|submit|reset|color|file|image|hidden)$/i, t = 0, last = null;
        function field(e) {
            if (!e || e === document.body) return false;
            if (e.isContentEditable) return true;
            if (e.tagName === "TEXTAREA") return !e.readOnly;
            return e.tagName === "INPUT" && !NOTEXT.test(e.type) && !e.readOnly && e.inputMode !== "none";
        }
        function small() { return vv.height < 330 && vv.height < window.innerHeight * 0.8; }
        function off() { document.documentElement.classList.remove("mes-kb"); last = null; }
        function fit() {
            t = 0;
            var el = document.activeElement;
            if (!field(el) || !small()) { off(); return; }
            document.documentElement.classList.add("mes-kb");
            var r = el.getBoundingClientRect(), h = Math.min(r.height, vv.height - 8);
            var room = vv.height - h;                       /* space left in the visible strip */
            var want = Math.max(4, Math.min(30, room / 2)); /* label room above the field */
            var top = r.top - vv.offsetTop;                 /* field's top inside the visible strip */
            if (el !== last || top < 2 || top + h > vv.height - 2) {
                var d = top - want;
                if (Math.abs(d) > 3) window.scrollBy(0, d);
            }
            last = el;
        }
        function soon(ms) { if (t) clearTimeout(t); t = setTimeout(fit, ms); }
        vv.addEventListener("resize", function () { soon(60); });
        document.addEventListener("focusin", function () { last = null; soon(320); });
        document.addEventListener("focusout", function () { setTimeout(function () { if (!field(document.activeElement)) off(); }, 150); });
        window.addEventListener("orientationchange", function () { soon(500); });
    })();

    /* Keep <details> drop-down menus on screen (2026-11-08). Many tool menus hang a box off the right edge of their
       button (position:absolute; right:0). When the row wraps on a phone and the button lands at the left, the box ran
       off the left side of the screen (Copy Text's "More"). On open, and on resize while open, any absolutely / fixed
       positioned child of an open <details> is nudged sideways (CSS `translate`) so it stays 8px inside the window, and
       never wider than the window. Pages need no change. */
    (function keepMenusOnScreen() {
        var M = 8;
        function fit(d) {
            for (var i = 0; i < d.children.length; i++) {
                if (d.children[i].tagName !== "SUMMARY") fitEl(d.children[i]);
            }
        }
        function fitEl(el) {
            {
                var cs = getComputedStyle(el);
                if (cs.display === "none") return;
                if (cs.position !== "absolute" && cs.position !== "fixed") return;
                if (el.dataset.mesFit) { el.style.translate = ""; el.style.maxWidth = ""; }
                var vw = document.documentElement.clientWidth || innerWidth;
                if (el.offsetWidth > vw - 2 * M) { el.style.maxWidth = (vw - 2 * M) + "px"; el.dataset.mesFit = "1"; }
                var r = el.getBoundingClientRect(), dx = 0;
                if (r.left < M) dx = M - r.left;
                else if (r.right > vw - M) dx = Math.max(M - r.left, vw - M - r.right);
                if (dx) { el.style.translate = Math.round(dx) + "px 0"; el.dataset.mesFit = "1"; }
            }
        }
        document.addEventListener("toggle", function (e) {
            var d = e.target;
            if (d && d.tagName === "DETAILS" && d.open) fit(d);
        }, true);
        /* Menus opened by a button (hidden attribute, role="menu": Word viewer, Gallery ...) */
        function fitMenus() {
            var m = document.querySelectorAll('[role="menu"]:not([hidden])');
            for (var i = 0; i < m.length; i++) if (m[i].offsetParent || getComputedStyle(m[i]).position === "fixed") fitEl(m[i]);
        }
        document.addEventListener("click", function () { requestAnimationFrame(fitMenus); });
        var t;
        window.addEventListener("resize", function () {
            clearTimeout(t);
            t = setTimeout(function () {
                var open = document.querySelectorAll("details[open]");
                for (var i = 0; i < open.length; i++) fit(open[i]);
                fitMenus();
            }, 120);
        });
    })();

    /* Paid ad-free (mes.fm/premium): localStorage "mes-adfree" = {user, until, how, checked, off?}. The AdSense loaders,
       aside.js and bottom-ad.js skip ads while `until` is in the future. Re-check the payment on the chain once a day
       (/api/premium, edge-cached), so a cancelled subscription brings the ads back and a renewal extends `until`.
       Runs on idle, never on the premium page itself (it does its own check). */
    (function adFreeRecheck() {
        var rec;
        try { rec = JSON.parse(localStorage.getItem("mes-adfree") || "null"); } catch (e) { return; }
        if (!rec || !rec.user || !window.fetch || /^\/premium\/?$/.test(location.pathname)) return;
        if (Date.now() - (+rec.checked || 0) < 864e5) return;
        var run = function () {
            fetch("/api/premium?u=" + encodeURIComponent(rec.user)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
                if (!d || d.user !== rec.user) return;
                var now;
                try { now = JSON.parse(localStorage.getItem("mes-adfree") || "null"); } catch (e) { now = null; }
                if (!now || now.user !== rec.user) return;
                now.until = d.adFree ? +d.untilMs || 0 : 0;
                now.how = d.how || null;
                now.checked = Date.now();
                localStorage.setItem("mes-adfree", JSON.stringify(now));
            }).catch(function () {});
        };
        if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 8000 }); else setTimeout(run, 4000);
    })();
    /* Light / dark button in every Fill window / full screen (2026-12-12): when something covers the window (a tool's own window
       mode such as the 3D grapher's, a stage-ctl / MESPanel fill, real full screen) the header's #themeToggleBtn is out of reach.
       A small round button then sits in the bottom-right corner of whatever covers the window (inside it, so it also shows in real
       full screen) and clicks the header button, so the saved choice and the page's own dark rules stay in step. Skipped where the
       covering card already has its own theme button (MESPanel's .mes-ptheme). Also skipped for a workspace that is
       always dark, marked data-always-dark (/video): there it would change nothing you can see. Checked twice a second, only while the tab is visible. */
    (function fillThemeBtn() {
        var fb = null;
        function hdr() { return document.getElementById("themeToggleBtn") || document.getElementById("themeToggle"); }
        function cover() {
            var fs = document.fullscreenElement || document.webkitFullscreenElement;
            if (fs) return fs.tagName === "VIDEO" ? null : fs;
            var w = window.innerWidth, h = window.innerHeight, el = document.elementFromPoint(w / 2, h / 2);
            while (el && el !== document.body && el !== document.documentElement) {
                if (el !== fb) {
                    var cs = getComputedStyle(el);
                    if (cs.position === "fixed") { var r = el.getBoundingClientRect(); if (r.width >= w * 0.8 && r.height >= h * 0.7) return el; }
                }
                el = el.parentElement;
            }
            return null;
        }
        // the covering tool shows a light / dark button of its own (e.g. /excel's ☀ in its top bar): no second one (2026-12-13)
        function ownTheme(c) {
            var bs = c.querySelectorAll("button[title],button[aria-label]");
            for (var i = 0; i < bs.length; i++) { var x = bs[i]; if (x === fb || !x.offsetParent) continue; if (/\b(switch|toggle)\b.*\b(light|dark)\b|\bdark mode\b/i.test(x.title || x.getAttribute("aria-label") || "")) return true; }
            return false;
        }
        function paint() { if (fb) { var d = document.body.classList.contains("dark-mode") || document.body.classList.contains("dark"); fb.textContent = d ? "☀︎" : "☾︎"; fb.title = d ? "Switch to light" : "Switch to dark"; fb.setAttribute("aria-label", fb.title); } }
        function check() {
            if (document.hidden) return;
            var b = hdr(), c = b && cover();
            var need = !!(c && !c.contains(b) && !c.querySelector(".mes-ptheme:not([hidden])") && !ownTheme(c) && !c.closest("[data-always-dark]") && !c.querySelector("[data-always-dark]"));
            if (!need) { if (fb && fb.parentNode) fb.parentNode.removeChild(fb); return; }
            if (!fb) {
                fb = document.createElement("button"); fb.type = "button"; fb.id = "mes-fillthemebtn";
                fb.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;width:40px;height:40px;border-radius:50%;border:1px solid rgba(148,163,184,.55);background:rgba(15,23,42,.78);color:#f8fafc;font:20px/1 system-ui,sans-serif;cursor:pointer;opacity:.7;box-shadow:0 2px 8px rgba(0,0,0,.35);padding:0;display:flex;align-items:center;justify-content:center";
                fb.addEventListener("mouseenter", function () { fb.style.opacity = "1"; });
                fb.addEventListener("mouseleave", function () { fb.style.opacity = ".7"; });
                fb.addEventListener("click", function () { var t = hdr(); if (t) t.click(); setTimeout(paint, 30); });
            }
            if (fb.parentNode !== c) c.appendChild(fb);
            paint();
        }
        setInterval(check, 500);
        document.addEventListener("fullscreenchange", function () { setTimeout(check, 60); });
    })();
    /* "Get the app" on a page whose tool is in one of our apps: main_js/app-links.js (facts: /apps/apps.json) */
    (function () {
        if (SECURE || window.MESDesktop || window.Capacitor || !document.querySelector("#main-content .tu, #main-content canvas, #main-content button, .page-subtitle ~ .location-bar")) return;   /* the last one: /moon, a hand-made page */
        var go = function () { var s = document.createElement("script"); s.src = "/main_js/app-links.js?v=4"; s.async = true; document.head.appendChild(s); };
        if (document.readyState === "complete") go(); else window.addEventListener("load", go);
    })();
})();
