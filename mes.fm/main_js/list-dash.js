/* Filters at the side + Fill window / Full screen for the Grid / List hub sections (2026-12-18; same idea as /x and /telegram).
   Any `.section-body` whose filter bar (`.ls-filter`: search box, topic chips, "Open in", sort) is a direct child and that lists 24+
   cards gets a small bar ("▦ Filters at the side", "⤢ Fill window", "⛶ Full screen" from panel-view.js). When the section is at least
   55em wide (Wide / Theatre, or Fill window) the filter bar moves into a sticky column on the left and the cards / list fill the rest.
   Nothing is cloned: the filter bar and the views are moved inside the same section, so the page's own scripts (which find things by id
   or inside the section) keep working. The switch is one shared choice: localStorage mes-listdash = {on: 0|1}.
   Other pages (2026-12-18, /go, /fav): put data-mes-listdash on a wrapper; its children with data-ld-side make the side column, the
   rest the main column (a tool page's own cards, no extra frame: .mld-side--plain).
   Loaded by site-search.js (listDashLoader) on any page with `.section-body > .ls-filter` or `[data-mes-listdash]`. */
(function () {
    "use strict";
    if (window.MESListDash) return;
    var KEY = "mes-listdash", pref = {};
    try { pref = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { pref = {}; }
    var css =
        ".mld-bar{display:flex;flex-wrap:wrap;gap:.4em;justify-content:flex-end;align-items:center;margin:.2em 0 .7em}" +
        ".mld-dbtn{font:inherit;font-size:.82em;line-height:1.2;padding:.3em .75em;border-radius:999px;border:1px solid #b9c2cc;background:transparent;color:inherit;cursor:pointer;white-space:nowrap}" +
        ".mld-dbtn[aria-pressed='true']{background:rgba(39,123,182,.12);border-color:#277bb6}" +
        ".mld-dbtn[hidden]{display:none}" +
        "body.dark-mode .mld-dbtn{border-color:#555;color:#e3e7ec}body.dark-mode .mld-dbtn[aria-pressed='true']{background:rgba(108,182,245,.16);border-color:#6cb6f5}" +
        ".mld-cols.is-dash{display:grid;grid-template-columns:var(--mld-sw,19em) minmax(0,1fr);gap:1.2em;align-items:start}" +
        ".mld-cols.is-dash.mld-nofilter{display:block}" +
        ".mld-cols.is-dash>.mld-side{position:sticky;top:var(--mld-st,68px);max-height:calc(100vh - var(--mld-st,68px) - 12px);overflow:auto;overscroll-behavior:contain;" +
        "padding:.8em .9em;border:1px solid rgba(128,128,128,.35);border-radius:.6em;box-sizing:border-box}" +
        ".mld-cols.is-dash .ls-filter{margin:0!important}" +
        ".mld-cols.is-dash .ls-filter input[type=search]{width:100%!important;box-sizing:border-box}" +
        ".mld-cols.is-dash .lp-row{display:block}" +
        ".mld-cols.is-dash .lp-row>.ls-chips{display:flex;flex-wrap:wrap}" +
        ".mld-cols.is-dash .ls-filter .lp{margin-top:.8em;flex-wrap:wrap}" +
        ".mld-cols.is-dash .ls-sort{display:block}.mld-cols.is-dash .ls-sort select{display:block;width:100%;margin:.3em 0 0!important;box-sizing:border-box}" +
        ".mld-cols.is-dash>.mld-main>.view-toggle:first-child,.mld-cols.is-dash>.mld-main>.ls-empty:first-child{margin-top:0}" +
        ".mld-cols.is-dash .card-grid{grid-template-columns:repeat(auto-fill,minmax(var(--mld-cw,15em),1fr))!important}" +
        ".mld-cols.is-dash>.mld-side--plain{padding:0;border:0;border-radius:0}" +
        ".mld-cols.is-dash>.mld-side>*+*{margin-top:.8em}" +
        ".mld-cols.is-dash>.mld-side .tu-row{flex-direction:column;align-items:stretch!important}" +
        ".mld-cols.is-dash>.mld-side .tu-row>.tu-field{flex:0 0 auto!important;width:100%}" +
        ".mld-cols.is-dash>.mld-main>:first-child{margin-top:0}" +
        ".mes-pfill.mld-sec{--mld-st:0px}" +
        ".mes-pfill.mld-sec>.mld-cols{flex:1 0 auto}" +
        ".mes-pfill.mld-sec>.mld-cols.is-dash>.mld-side{max-height:calc(100vh - 80px)}" +
        ".mes-pfill.mld-sec .card-grid{grid-template-columns:repeat(auto-fill,minmax(var(--mld-cw,15em),1fr))!important}";
    var all = [];

    function save() { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) {} }
    function apply(s) {
        var em = parseFloat(getComputedStyle(s.cols).fontSize) || 16, wide = s.sec.clientWidth >= 55 * em;
        var noFilter = s.filter.hidden || getComputedStyle(s.filter).display === "none";
        s.btn.hidden = !wide || noFilter;
        s.btn.setAttribute("aria-pressed", pref.on === 0 ? "false" : "true");
        s.cols.classList.toggle("is-dash", wide && pref.on !== 0);
        s.cols.classList.toggle("mld-nofilter", noFilter);
    }
    function applyAll() { all.forEach(apply); }
    // sides = elements for the side column; before = where the bar + columns go; rest = what follows them (moved into the main column)
    function build(sec, sides, before, rest, o) {
        sec.__mld = 1;
        var bar = document.createElement("div"); bar.className = "mld-bar";
        var btn = document.createElement("button"); btn.type = "button"; btn.className = "mld-dbtn"; btn.textContent = "▦ Filters at the side";
        btn.title = o.title || "Search and filters in a column at the side, the results beside them";
        bar.appendChild(btn);
        var cols = document.createElement("div"); cols.className = "mld-cols";
        var side = document.createElement("div"); side.className = "mld-side" + (o.plain ? " mld-side--plain" : "");
        var main = document.createElement("div"); main.className = "mld-main";
        sec.insertBefore(bar, before);
        sec.insertBefore(cols, before);
        cols.appendChild(side); cols.appendChild(main);
        sides.forEach(function (x) { side.appendChild(x); });
        rest.forEach(function (x) { if (sides.indexOf(x) < 0) main.appendChild(x); });
        sec.classList.add("mld-sec");
        var s = { sec: sec, filter: sides[0], cols: cols, btn: btn };
        all.push(s);
        btn.addEventListener("click", function () { pref.on = pref.on === 0 ? 1 : 0; save(); applyAll(); });
        if (window.ResizeObserver) new ResizeObserver(function () { apply(s); }).observe(sec);
        else window.addEventListener("resize", function () { apply(s); });
        if (window.MutationObserver) new MutationObserver(function () { apply(s); }).observe(s.filter, { attributes: true, attributeFilter: ["hidden", "style", "class"] });
        apply(s);
        var name = sec.id ? sec.id : "list";
        function panel() {
            if (!window.MESPanel) return false;
            MESPanel.add(sec, { bar: bar, remember: "listdash:" + location.pathname + ":" + name, step: false,
                onChange: function () { apply(s); try { window.dispatchEvent(new Event("resize")); } catch (e) {} } });
            return true;
        }
        if (!panel()) {
            if (!document.getElementById("mes-panel-js")) {
                var sc = document.createElement("script"); sc.id = "mes-panel-js"; sc.src = "/main_js/panel-view.js?v=2"; sc.async = true;
                document.head.appendChild(sc);
            }
            var tries = 0, t = setInterval(function () { if (panel() || ++tries > 100) clearInterval(t); }, 100);
        }
    }
    // Grid / List hub sections built by the build.mjs generators
    function setup(sec) {
        var filter = null;
        for (var i = 0; i < sec.children.length; i++) if (sec.children[i].classList.contains("ls-filter")) { filter = sec.children[i]; break; }
        if (!filter || sec.__mld) return;
        var n = sec.querySelectorAll(".card-grid > *, .list-view > .list-row").length;
        if (sec.querySelectorAll(".card-grid > *").length < 24 && n < 48) return;
        var rest = [], el = filter.nextSibling;
        while (el) { rest.push(el); el = el.nextSibling; }
        build(sec, [filter], filter, rest, { title: "Search and filters in a column at the side, the videos beside them" });
    }
    // Any other page: a root with data-mes-listdash; its children with data-ld-side go to the side column, the others to the main one
    function setupAttr(root) {
        if (root.__mld) return;
        var kids = Array.prototype.slice.call(root.children), sides = kids.filter(function (k) { return k.hasAttribute("data-ld-side"); });
        if (!sides.length) return;
        build(root, sides, kids[0], kids, { plain: true, title: root.getAttribute("data-mes-listdash") || "" });
    }
    function init() {
        var st = document.createElement("style"); st.id = "mes-listdash-css"; st.textContent = css; document.head.appendChild(st);
        Array.prototype.forEach.call(document.querySelectorAll(".section-body"), setup);
        Array.prototype.forEach.call(document.querySelectorAll("[data-mes-listdash]"), setupAttr);
    }
    window.MESListDash = { setup: setup, setupAttr: setupAttr, refresh: applyAll };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
