/* MES masonry for card grids (2026-12-17). A CSS grid of cards with different heights leaves holes: every grid row is as tall as its
   tallest card. MESMasonry.add(grid) keeps the grid (its columns, gaps and DOM order) but gives it 2px rows and lets every card span as
   many rows as it is tall, so grid auto-placement drops each next card into the column that ends highest: no empty spaces.
   Only while the grid really shows 2+ columns; one column = untouched. Cards are watched (ResizeObserver) so charts, folds, text size
   and new cards (MutationObserver) re-pack. Loaded by site-search.js on any page with [data-masonry] or one of the grids in SEL below. */
(function () {
    "use strict";
    if (window.MESMasonry) return;
    var ROW = 2;
    // grids of panels / cards known to have uneven heights (simulator control cards, tables, lists of boxes)
    var SEL = [
        "[data-masonry]",
        ".hx-cols", ".hx-eqgrid", ".sx-cols", ".sx-tables", ".gj-cols", ".cr-cols", ".md-cols", ".bz-cols", ".em-mgx", ".em-tables",
        ".pe-lab-grid", ".pe-graphs", ".gr-ugrid", "#px .px-cols", ".so-grid", "#si .si-cols", "#si .si-tgrid", "#sg .sg-markets", "#sg .sg-two",
        ".bh-tables", ".mt-tables", ".or-tables", ".or-calc", ".mb-tables", ".up-grid", ".ftl-grid", "#sx .sx-groups", ".ps-grid",
        "#hr .hr-rgrid", "#wm .wm-out", ".bs-guide", ".iv-wcards", ".aid-checks", ".gm-games", "#ms .ms-sgrid", ".gn-gl"
    ].join(",");
    var list = [];

    function cols(g) { return getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean).length; }
    function kids(g) {
        var out = [];
        Array.prototype.forEach.call(g.children, function (c) {
            var d = getComputedStyle(c).display;
            if (d === "contents") Array.prototype.forEach.call(c.children, function (k) { out.push(k); });
            else if (d !== "none" && !/^(absolute|fixed)$/.test(getComputedStyle(c).position)) out.push(c);   // a card being dragged (fixed) takes no slot
        });
        return out;
    }
    function add(g) {
        if (!g || g.__mesMas || getComputedStyle(g).display.indexOf("grid") < 0) return;
        var cs = getComputedStyle(g);
        if (cs.gridTemplateRows !== "none" && !/^[\d.]+px( [\d.]+px)*$/.test(cs.gridTemplateRows)) return;   // explicit row template: leave it
        var st = { g: g, gap: 0, on: false, items: [] };
        g.__mesMas = st; list.push(st);
        st.ro = window.ResizeObserver ? new ResizeObserver(function (es) {
            var redo = false;
            es.forEach(function (e) { if (e.target === g) redo = true; else span(st, e.target); });
            if (redo) pack(st);
        }) : null;
        if (st.ro) st.ro.observe(g); else window.addEventListener("resize", function () { pack(st); });
        if (window.MutationObserver) new MutationObserver(function (ms) {
            if (ms.some(function (m) { return m.target === g || m.target.parentNode === g; })) pack(st);
        }).observe(g, { childList: true, subtree: true });
        pack(st);
    }
    function span(st, c) {
        if (!st.on) { c.style.gridRowEnd = ""; return; }
        var h = c.offsetHeight;
        if (!h) { c.style.gridRowEnd = ""; return; }
        var cs = getComputedStyle(c), m = (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
        c.style.gridRowEnd = "span " + Math.max(1, Math.ceil((h + m + st.gap) / ROW));
    }
    function pack(st) {
        var g = st.g;
        // measure with masonry off: the real column count and row gap
        if (st.on) { g.style.gridAutoRows = ""; g.style.rowGap = ""; }
        var want = cols(g) > 1;
        if (want) { var gp = parseFloat(getComputedStyle(g).rowGap); st.gap = isNaN(gp) ? 0 : gp; }
        st.on = want;
        if (want) { g.style.gridAutoRows = ROW + "px"; g.style.rowGap = "0px"; g.classList.add("mes-masonry"); }
        else g.classList.remove("mes-masonry");
        var its = kids(g);
        st.items.forEach(function (c) { if (its.indexOf(c) < 0) { if (st.ro) st.ro.unobserve(c); c.style.gridRowEnd = ""; } });
        its.forEach(function (c) { if (st.ro && st.items.indexOf(c) < 0) st.ro.observe(c); span(st, c); });
        st.items = its;
    }
    function scan(root) { Array.prototype.forEach.call((root || document).querySelectorAll(SEL), add); }
    window.MESMasonry = { add: add, scan: scan, repack: function () { list.forEach(pack); } };
    function start() {
        // cards keep their own height (a stretched card would grow into its spanned rows, and the ResizeObserver would grow it again)
        var css = document.createElement("style"); css.id = "mes-masonry-css";
        css.textContent = ".mes-masonry>*,.mes-masonry>*>*{align-self:start}";
        document.head.appendChild(css);
        scan();
        // grids made later by the page's script
        if (window.MutationObserver) {
            var t = 0;
            new MutationObserver(function () { clearTimeout(t); t = setTimeout(scan, 200); }).observe(document.body, { childList: true, subtree: true });
        }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
