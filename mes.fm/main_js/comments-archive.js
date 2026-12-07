/* Earlier comments, read-only (2026-12-06).
   The comments people left through FastComments before Dec 2026, cleaned of spam / junk and committed as JSON
   (build_comments_archive.py -> /main_js/comments-archive/index.json + <n>.json). Most were written on the old
   <slug>.mes.fm addresses, so the live FastComments widget no longer finds them on today's pages; this shows them
   inside the Comments box, under the widget. main.js / comments.js load this file and call:
     MESCommentsArchive.info()   -> Promise {fc: FastComments still on?, n: archived comments shown here, file}
     MESCommentsArchive.render(widgetEl)  -> inserts the list after the widget (once)
   index.json "fc": false (after FastComments is cancelled) = main.js / comments.js stop loading the widget and the
   archive shows on every page that has one, including pages whose address never changed. */
(function () {
    if (window.MESCommentsArchive) return;
    var BASE = "/main_js/comments-archive/";
    var idxP = null;

    function norm(p) {
        p = String(p || "/").replace(/\/index\.html$/, "").replace(/\.html$/, "").replace(/\/+$/, "");
        try { p = decodeURIComponent(p); } catch (e) {}
        return p || "/";
    }
    function index() {
        if (!idxP) idxP = fetch(BASE + "index.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
        return idxP;
    }
    function info() {
        return index().then(function (ix) {
            var fc = !ix || ix.fc !== false;
            var e = ix && ix.p && ix.p[norm(location.pathname)];
            var show = !!e && (!fc || !e[2]);
            return { fc: fc, n: show ? e[1] : 0, file: show ? e[0] : null };
        });
    }

    var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    function day(d) {
        var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || "");
        return m ? MON[+m[2] - 1] + " " + (+m[3]) + ", " + m[1] : "";
    }
    function el(tag, cls, text) {
        var x = document.createElement(tag);
        if (cls) x.className = cls;
        if (text != null) x.textContent = text;
        return x;
    }
    function css() {
        if (document.getElementById("mes-carc-css")) return;
        var s = document.createElement("style");
        s.id = "mes-carc-css";
        s.textContent =
            ".mes-carc{margin:1.2em 0 .6em;text-align:left;font-size:15px;line-height:1.5;color:#222}" +
            ".mes-carc h3{font-size:1.15em;margin:0 0 .2em;color:inherit}" +
            ".mes-carc-note{margin:0 0 .9em;font-size:.88em;color:#5b6470}" +
            ".mes-carc-c{border-left:3px solid #d5dbe3;padding:.15em 0 .15em .8em;margin:0 0 .85em}" +
            ".mes-carc-r{margin:.6em 0 0 .4em}" +
            ".mes-carc-h{font-size:.85em;color:#5b6470;margin-bottom:.1em}" +
            ".mes-carc-n{font-weight:700;color:#1f2937;margin-right:.45em}" +
            ".mes-carc-b{display:inline-block;background:#1d6fa5;color:#fff;border-radius:4px;font-size:.78em;padding:0 .4em;margin-right:.45em;font-weight:700}" +
            ".mes-carc-t{white-space:pre-line;overflow-wrap:anywhere;color:inherit}" +
            ".mes-carc-more{display:block;margin:.4em 0 0;padding:.45em 1em;border:1px solid #1d6fa5;border-radius:6px;background:transparent;color:#1d6fa5;font:inherit;font-weight:700;cursor:pointer}" +
            "body.dark .mes-carc,body.dark-mode .mes-carc{color:#e6e6e6}" +
            "body.dark .mes-carc-note,body.dark-mode .mes-carc-note,body.dark .mes-carc-h,body.dark-mode .mes-carc-h{color:#aab3bf}" +
            "body.dark .mes-carc-n,body.dark-mode .mes-carc-n{color:#f2f4f7}" +
            "body.dark .mes-carc-c,body.dark-mode .mes-carc-c{border-left-color:#3d4652}" +
            "html body.dark .mes-carc .mes-carc-b,html body.dark-mode .mes-carc .mes-carc-b{background:#6cb6f5;color:#0d1b2a!important}" +
            "body.dark .mes-carc-more,body.dark-mode .mes-carc-more{border-color:#6cb6f5;color:#6cb6f5}";
        document.head.appendChild(s);
    }
    function comment(c, kids, depth) {
        var box = el("div", depth ? "mes-carc-c mes-carc-r" : "mes-carc-c");
        var h = el("div", "mes-carc-h");
        h.appendChild(el("span", "mes-carc-n", c.n || "Someone"));
        if (c.a) { var bd = el("span", "mes-carc-b", "✓"); bd.title = "From MES, the site owner"; h.appendChild(bd); }
        h.appendChild(el("span", "", day(c.d)));
        box.appendChild(h);
        box.appendChild(el("div", "mes-carc-t", c.t));
        if (depth < 8) (kids[c.id] || []).forEach(function (k) { box.appendChild(comment(k, kids, depth + 1)); });
        return box;
    }
    function build(list) {
        var byId = {}, kids = {}, roots = [];
        list.forEach(function (c) { byId[c.id] = c; });
        list.forEach(function (c) {
            if (c.p && byId[c.p]) (kids[c.p] = kids[c.p] || []).push(c); else roots.push(c);
        });
        roots.reverse(); // newest first; replies stay oldest first
        var sec = el("section", "mes-carc");
        sec.id = "mes-carc";
        sec.appendChild(el("h3", "", "Earlier comments (" + list.length.toLocaleString() + ")"));
        sec.appendChild(el("p", "mes-carc-note", "Comments people left on this page before December 2026, kept read-only. Spam and junk were left out."));
        var wrap = el("div");
        sec.appendChild(wrap);
        var shown = 0, STEP = 15;
        function more() {
            roots.slice(shown, shown + STEP).forEach(function (c) { wrap.appendChild(comment(c, kids, 0)); });
            shown += STEP;
            if (shown >= roots.length && btn.parentNode) btn.parentNode.removeChild(btn);
            else btn.textContent = "Show more earlier comments (" + (roots.length - shown) + " more)";
        }
        var btn = el("button", "mes-carc-more");
        btn.type = "button";
        btn.addEventListener("click", more);
        sec.appendChild(btn);
        more();
        return sec;
    }
    function render(widget) {
        return info().then(function (i) {
            if (!i.file || document.getElementById("mes-carc") || !widget || !widget.parentNode) return;
            return fetch(BASE + i.file).then(function (r) { return r.ok ? r.json() : null; }).then(function (list) {
                if (!list || !list.length || document.getElementById("mes-carc")) return;
                css();
                widget.parentNode.insertBefore(build(list), widget.nextSibling);
            });
        }).catch(function () {});
    }
    /* the raw archived list for this page (for mes-comments.js once FastComments is off; [] when none) */
    function list() {
        return info().then(function (i) {
            if (!i.file) return [];
            return fetch(BASE + i.file).then(function (r) { return r.ok ? r.json() : []; });
        }).catch(function () { return []; });
    }
    window.MESCommentsArchive = { info: info, render: render, list: list, norm: norm };
})();
