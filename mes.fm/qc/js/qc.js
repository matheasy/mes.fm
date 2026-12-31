/* MES Edits: pure logic shared by the page (mes.fm/edits) and the server (mes.fm/api/edits.js requires a byte-identical copy,
   mes.fm/api/_edits-lib.js: cp after editing; the tests check). No DOM, no network.
   Item = { id, k: "fix"|"app"|"mirror"|"other"|<own list slug>, t, st: "todo"|"doing"|"done"|"wont", star, note, rs: [{ t, at, by }], c, u, d, src?, qo? } (c / u / d = ms).
   qo = place in the Queue (any positive number, smaller = sooner; absent = not queued). Finishing an item (done / won't) takes it off the queue.
   o = place in "My order" (any finite number, smaller = higher; absent = by date, newest first).
   rt = routine (a task done again and again): marking it done leaves it open (but takes it off the queue), adds 1 to rn (times done), sets rl (last done, ms)
   and logs a done copy { ..., st: "done", src: "routine", of: <routine id> } (id = body.cid when given, so the page's guess matches). */
(function (root, factory) {
    var E = factory();
    if (typeof module === "object" && module.exports) module.exports = E;
    else root.MESEdits = E;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";
    var MAX_ITEMS = 5000, MAX_T = 6000, MAX_NOTE = 3000, MAX_R = 3000, MAX_RS = 60, MAX_IMPORT = 2000;
    var KINDS = ["fix", "app", "mirror", "other"], STATES = ["todo", "doing", "done", "wont"], BYS = ["me", "claude"];
    /* qc = edits written on mes.fm/qc (page by page checks): a normal list here, named by its capitals */
    var KIND_NAME = { fix: "Fixes", app: "New apps", mirror: "Mirrors", other: "Other", qc: "QC" };
    var KIND_ONE = { fix: "Fix", app: "New app", mirror: "Mirror", other: "Other", qc: "QC" };
    /* pg = the page an item is about ("/draw"), pf = where the problem shows (website and / or apps); both optional, set on mes.fm/qc */
    var PLATS = ["web", "iphone", "android", "mac", "windows"];
    var PLAT_NAME = { web: "Website", iphone: "iPhone / iPad", android: "Android", mac: "Mac", windows: "Windows" };
    function cleanPage(p) {
        p = String(p == null ? "" : p).trim().replace(/^https?:\/\/(www\.)?mes\.fm(?=\/|$)/i, "").replace(/[?#].*$/, "").replace(/\/+$/, "") || "/";
        return p.length <= 200 && /^\/(?:[\w.~%+@()!',-]+(?:\/[\w.~%+@()!',-]+)*)?$/.test(p) ? p : "";
    }
    function cleanPlats(a) { a = Array.isArray(a) ? a : []; return PLATS.filter(function (x) { return a.indexOf(x) >= 0; }); }
    function setPage(it, x) {
        if (x.pg !== undefined) { var g = x.pg ? cleanPage(x.pg) : ""; if (g) it.pg = g; else delete it.pg; }
        if (x.pf !== undefined) { var f = cleanPlats(x.pf); if (f.length) it.pf = f; else delete it.pf; }
        return it;
    }
    /* Built-in lists, or one the user made: a short slug ("ai-ideas" = "Ai ideas"). */
    var KIND_RE = /^[a-z0-9][a-z0-9\/-]{1,23}$/;   /* digits and "/" are fine ("9/11"); "all" and "queue" are the page's own tabs */
    function okKind(k) { return KINDS.indexOf(k) >= 0 || (typeof k === "string" && KIND_RE.test(k) && !/--|-$|\/$|\/\/|^(all|queue)$/.test(k)); }
    function kindSlug(name) { return String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\/]+/g, "-").replace(/\/+/g, "/").replace(/^[^a-z0-9]+/, "").replace(/-*\/-*/g, "/").replace(/-+/g, "-").slice(0, 24).replace(/[-\/]+$/, ""); }
    /* names = the list names the user typed (meta.names: "ai" -> "AI"), so capitals they chose are kept. */
    function kindName(k, names) { if (names && typeof names[k] === "string" && names[k]) return names[k]; if (KIND_NAME[k]) return KIND_NAME[k]; var s = String(k).replace(/-/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); }
    function kindOne(k, names) { return (names && names[k]) || KIND_ONE[k] || kindName(k); }
    /* Tab settings kept on the server (edits:meta), so every device shows the same: names, pinned lists, order mode (custom = dragged, az = A-Z). */
    /* Built-in lists (fix, app, mirror, other) keep their slug but may show any name the user picks (2026-12-12). */
    function cleanName(name) { return String(name || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40); }
    function cleanMeta(m) {
        m = m && typeof m === "object" ? m : {};
        var names = {}, pins = [];
        if (m.names && typeof m.names === "object") Object.keys(m.names).slice(0, 300).forEach(function (k) { var n = cleanName(m.names[k]); if (okKind(k) && n && (kindSlug(n) === k || KINDS.indexOf(k) >= 0)) names[k] = n; });
        if (Array.isArray(m.pins)) m.pins.slice(0, 100).forEach(function (k) { if (typeof k === "string" && (okKind(k) || k === "all" || k === "queue") && pins.indexOf(k) < 0) pins.push(k); });
        var icons = {};
        if (m.icons && typeof m.icons === "object") Object.keys(m.icons).slice(0, 300).forEach(function (k) { var ic = cleanIcon(m.icons[k]); if ((okKind(k) || k === "all" || k === "queue") && ic) icons[k] = ic; });
        /* hidden = lists put away (archive / long-term research): no tab, left out of All, until "Show hidden" (2026-12-10) */
        var hidden = [];
        if (Array.isArray(m.hidden)) m.hidden.slice(0, 300).forEach(function (k) { if (typeof k === "string" && okKind(k) && hidden.indexOf(k) < 0) hidden.push(k); });
        return { names: names, pins: pins, icons: icons, hidden: hidden, mode: ORDER_MODES.indexOf(m.mode) >= 0 ? m.mode : "custom" };
    }
    /* A list's own icon (meta.icons): an emoji or a few characters the user picked; no markup, at most 8 UTF-16 units. */
    function cleanIcon(s) { s = String(s == null ? "" : s).replace(/[\u0000-\u001f<>&"'`]/g, "").replace(/\s+/g, "").trim(); return s && s.length <= 8 ? s : ""; }
    /* The tab order: pinned lists first (in pin order), then the rest dragged (custom) or A-Z by the name shown; All / Queue stay
       where they are in custom mode and come first (after pins) in A-Z mode. */
    /* custom = dragged, az / za = by name, most / least = by open items (2026-12-06; counts = E.counts(items), ties go A-Z) */
    var ORDER_MODES = ["custom", "az", "za", "most", "least", "routine", "done", "new"];
    function sortTabs(keys, meta, order, counts) {
        meta = cleanMeta(meta);
        var pinned = meta.pins.filter(function (k) { return keys.indexOf(k) >= 0; });
        var rest = keys.filter(function (k) { return pinned.indexOf(k) < 0; });
        if (meta.mode !== "custom") {
            var fixed = rest.filter(function (k) { return k === "all" || k === "queue"; }), c = counts || {}, md = meta.mode;
            var byName = function (a, b) { return kindName(a, meta.names).localeCompare(kindName(b, meta.names), undefined, { sensitivity: "base", numeric: true }); };
            rest = fixed.concat(rest.filter(function (k) { return k !== "all" && k !== "queue"; }).sort(function (a, b) {
                if (md === "za") return byName(b, a);
                if (md === "done" || md === "new") { var dt = (c[(md === "done" ? "ld:" : "lc:") + b] || 0) - (c[(md === "done" ? "ld:" : "lc:") + a] || 0); if (dt) return dt; }   // 2026-12-10: most recently finished / added first
                if (md === "routine") { var dr = (c["rt:" + b] || 0) - (c["rt:" + a] || 0); if (dr) return dr; }   // most routine items first, then most open
                if (md === "most" || md === "least" || md === "routine") { var d = (c[b] || 0) - (c[a] || 0); if (d) return md === "least" ? -d : d; }
                return byName(a, b);
            }));
        } else rest = orderTabs(rest, order);
        var out = pinned.concat(rest);
        /* 2026-12-13 (owner): All is always the first tab, before the pinned lists, and nothing can be moved in front of it */
        if (out.indexOf("all") > 0) { out.splice(out.indexOf("all"), 1); out.unshift("all"); }
        return out;
    }
    function okOrder(v) { return typeof v === "number" ? isFinite(v) && Math.abs(v) < 1e15 : false; }
    var STATE_NAME = { todo: "To do", doing: "Doing", done: "Done", wont: "Won't do" };

    function randId() {
        var s = "";
        var c = (typeof crypto !== "undefined" && crypto.getRandomValues) ? crypto : null;
        if (c) { var a = new Uint8Array(6); c.getRandomValues(a); for (var i = 0; i < 6; i++) s += (a[i] + 256).toString(16).slice(1); return s; }
        try { return require("crypto").randomBytes(6).toString("hex"); } catch (e) { /* fall through */ }
        for (var j = 0; j < 12; j++) s += Math.floor(Math.random() * 16).toString(16);
        return s;
    }

    /* Text keeps new lines, drops other control characters. */
    function cleanText(t, max) {
        return String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
            .replace(/[ \t]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, max);
    }
    function okId(id) { return typeof id === "string" && /^[a-z0-9]{6,24}$/.test(id); }
    function num(v, d) { return isFinite(+v) && +v > 0 ? Math.round(+v) : d; }
    function textKey(it) { return it.k + "|" + it.t.toLowerCase().replace(/\s+/g, " ").trim(); }
    function cleanReply(r, now) {
        if (!r || typeof r !== "object") return null;
        var t = cleanText(r.t, MAX_R);
        if (!t) return null;
        return { t: t, at: num(r.at, now), by: BYS.indexOf(r.by) >= 0 ? r.by : "me" };
    }
    /* Tidy a whole item coming from an import / restore. Returns null when it has no text. */
    function cleanItem(x, now) {
        if (!x || typeof x !== "object") return null;
        var t = cleanText(x.t, MAX_T);
        if (!t) return null;
        var c = num(x.c, now);
        var st = STATES.indexOf(x.st) >= 0 ? x.st : "todo";
        var it = {
            id: okId(x.id) ? x.id : randId(), k: okKind(x.k) ? x.k : "fix", t: t, st: st, star: !!x.star,
            note: cleanText(x.note, MAX_NOTE),
            rs: (Array.isArray(x.rs) ? x.rs : []).map(function (r) { return cleanReply(r, c); }).filter(Boolean).slice(-MAX_RS),
            c: c, u: num(x.u, c), d: st === "done" || st === "wont" ? num(x.d, num(x.u, c)) : 0
        };
        if (typeof x.src === "string" && /^[a-z0-9:_-]{1,40}$/i.test(x.src)) it.src = x.src;
        if (isFinite(+x.qo) && +x.qo > 0 && st !== "done" && st !== "wont") it.qo = +x.qo;
        if (okOrder(x.o)) it.o = x.o;
        if (x.rt) it.rt = true;
        if (num(x.rn, 0)) it.rn = num(x.rn, 0);
        if (num(x.rl, 0)) it.rl = num(x.rl, 0);
        if (okId(x.of)) it.of = x.of;
        return setPage(it, x);
    }

    /* Apply one change to the map of items (id -> item). Returns { status, body, put?: [items], del?: [ids] }.
       Same rules on the server and in the page's local stand-in. */
    function apply(items, body, now) {
        now = now || Date.now();
        var op = body && body.op, count = Object.keys(items).length, old, it;
        if (op === "add") {
            var t = cleanText(body.t, MAX_T);
            if (!t) return { status: 400, body: { error: "empty item" } };
            if (count >= MAX_ITEMS) return { status: 400, body: { error: "at most " + MAX_ITEMS + " items" } };
            it = { id: randId(), k: okKind(body.k) ? body.k : "fix", t: t, st: "todo", star: !!body.star, note: "", rs: [], c: now, u: now, d: 0 };
            setPage(it, body);
            return { status: 200, body: { item: it }, put: [it] };
        }
        if (op === "import") {
            var list = Array.isArray(body.items) ? body.items : null;
            if (!list) return { status: 400, body: { error: "items must be a list" } };
            if (list.length > MAX_IMPORT) return { status: 400, body: { error: "at most " + MAX_IMPORT + " items at once" } };
            var seen = {}, put = [], skipped = 0, replaced = 0, n = count;
            Object.keys(items).forEach(function (id) { seen[textKey(items[id])] = 1; });
            list.forEach(function (raw) {
                var x = cleanItem(raw, now);
                if (!x) { skipped++; return; }
                var o = items[x.id];
                if (o) { if (x.u > o.u) { put.push(x); replaced++; } else skipped++; return; }
                var tk = textKey(x);
                if (seen[tk] || n >= MAX_ITEMS) { skipped++; return; }
                seen[tk] = 1; put.push(x); n++;
            });
            return { status: 200, body: { added: put.length - replaced, replaced: replaced, skipped: skipped }, put: put };
        }
        if (op === "update" || op === "reply" || op === "redit" || op === "delete") {
            old = okId(body.id) && items[body.id];
            if (!old) return { status: 404, body: { error: "no such item" } };
            if (op === "delete") return { status: 200, body: { ok: true }, del: [body.id] };
            it = JSON.parse(JSON.stringify(old));
            if (op === "redit") {   /* change one reply's text (2026-12-10: a picture in a reply edited after it was posted) */
                var ri = -1; (it.rs || []).forEach(function (x, j) { if (x.at === +body.at && ri < 0) ri = j; });
                if (ri < 0) return { status: 404, body: { error: "no such reply" } };
                var rt2 = cleanText(body.t, MAX_R); if (!rt2) return { status: 400, body: { error: "empty reply" } };
                it.rs[ri].t = rt2;
            } else if (op === "reply") {
                var r = cleanReply({ t: body.t, at: now, by: body.by }, now);
                if (!r) return { status: 400, body: { error: "empty reply" } };
                it.rs = (it.rs || []).concat(r).slice(-MAX_RS);
            } else {
                if (body.t != null) { it.t = cleanText(body.t, MAX_T); if (!it.t) return { status: 400, body: { error: "empty item" } }; }
                if (body.k != null) { if (!okKind(body.k)) return { status: 400, body: { error: "bad kind" } }; it.k = body.k; }
                if (body.rt != null) { if (body.rt) it.rt = true; else delete it.rt; }
                setPage(it, body);
                if (body.rn != null) { var rn = +body.rn; if (!isFinite(rn) || rn < 0) return { status: 400, body: { error: "bad count" } }; if (rn > 0) it.rn = Math.round(rn); else delete it.rn; }
                if (body.rl != null) { var rl = +body.rl; if (!isFinite(rl) || rl < 0) return { status: 400, body: { error: "bad date" } }; if (rl > 0) it.rl = Math.round(rl); else delete it.rl; }
                if (body.st === "done" && it.rt && it.st !== "done" && it.st !== "wont") {
                    /* routine: log a done copy, keep the routine open */
                    if (count >= MAX_ITEMS) return { status: 400, body: { error: "at most " + MAX_ITEMS + " items" } };
                    var cid = okId(body.cid) && !items[body.cid] ? body.cid : randId();
                    var copy = { id: cid, k: it.k, t: it.t, st: "done", star: false, note: body.note != null ? cleanText(body.note, MAX_NOTE) : "", rs: [], c: now, u: now, d: now, src: "routine", of: it.id };
                    setPage(copy, it);
                    it.rn = (it.rn || 0) + 1; it.rl = now;
                    if (it.st === "doing") it.st = "todo";
                    delete it.qo;   /* owner 2026-12-04: a finished routine leaves the queue; they queue it again by hand */
                    it.u = now;
                    return { status: 200, body: { item: it, copy: copy }, put: [it, copy] };
                }
                if (body.st != null) {
                    if (STATES.indexOf(body.st) < 0) return { status: 400, body: { error: "bad status" } };
                    if (body.st !== it.st) it.d = body.st === "done" || body.st === "wont" ? now : 0;
                    it.st = body.st;
                }
                if (body.star != null) it.star = !!body.star;
                if (body.qo != null) { var q = +body.qo; if (!isFinite(q) || q < 0) return { status: 400, body: { error: "bad queue place" } }; if (q > 0) it.qo = q; else delete it.qo; }
                if (body.o !== undefined) { if (body.o === null || body.o === "") delete it.o; else if (okOrder(+body.o)) it.o = +body.o; else return { status: 400, body: { error: "bad order" } }; }
                if (it.st === "done" || it.st === "wont") delete it.qo;
                if (body.note != null) it.note = cleanText(body.note, MAX_NOTE);
            }
            it.u = now;
            return { status: 200, body: { item: it }, put: [it] };
        }
        return { status: 400, body: { error: "unknown op" } };
    }
    function sortNewest(list) { return list.sort(function (a, b) { return b.c - a.c || (a.id < b.id ? -1 : 1); }); }

    /* ---------- page helpers ---------- */
    var URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+|mes\.fm\/[^\s<>"']*)/gi;
    function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
    function trimUrl(u) { var m = u.match(/[.,;:!?)\]]+$/); var tail = ""; if (m && !(m[0].charAt(0) === ")" && u.indexOf("(") >= 0)) { tail = m[0]; u = u.slice(0, -tail.length); } return [u, tail]; }
    function hrefOf(u) { return /^https?:\/\//i.test(u) ? u : "https://" + u; }
    /* A link's picture: snipboard.io page links become their i.snipboard.io image; direct image links as they are. */
    function imageOf(u) {
        var h = hrefOf(u), m = h.match(/^https?:\/\/(?:i\.)?snipboard\.io\/([A-Za-z0-9]+)\.(jpg|jpeg|png|gif|webp)\b/i);
        if (m) return "https://i.snipboard.io/" + m[1] + "." + m[2];
        if (/^https:\/\/[^\s?#]+\.(png|jpe?g|gif|webp)(\?[^\s#]*)?$/i.test(h)) return h;
        if (/^https:\/\/(www\.)?mes\.fm\/api\/edits\?img=[a-f0-9]{16}\.jpg$/i.test(h)) return h.replace(/^https:\/\/(www\.)?mes\.fm/i, "");
        return "";
    }
    /* Link preview kind (pictures are shown as pictures instead, so they get none). */
    function previewOf(u) {
        if (!u || imageOf(u)) return null;
        var h = hrefOf(u), m;
        if ((m = h.match(/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i))) return { k: "yt", id: m[1], u: h };
        if ((m = h.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status\/(\d{5,25})/i))) return { k: "x", id: m[1], u: h };
        if ((m = h.match(/^https?:\/\/(?:www\.)?inleo\.io\/threads\/view\/([a-z0-9.-]{3,16})\/([a-z0-9-]{1,255})/i))) return { k: "hive", a: m[1].toLowerCase(), p: m[2].toLowerCase(), u: h };
        if ((m = h.match(/^https?:\/\/(?:www\.)?(?:peakd\.com|ecency\.com|hive\.blog|inleo\.io|3speak\.tv\/watch\?v=)(?:\/[a-z0-9-]+)?\/@([a-z0-9.-]{3,16})\/([a-z0-9-]{1,255})/i))) return { k: "hive", a: m[1].toLowerCase(), p: m[2].toLowerCase(), u: h };
        if ((m = h.match(/^https?:\/\/(?:www\.)?mes\.fm(\/[^?#\s]*)?/i))) { var path = m[1] || "/"; if (/^\/api\//i.test(path)) return null; return { k: "mes", path: path, u: h }; }
        if (/^https?:\/\/[^\/\s]+\.[a-z]{2,}/i.test(h)) return { k: "web", u: h };
        return null;
    }
    /* The links of a text that get a preview card (no repeats, at most n). */
    function previewLinks(t, n) {
        var seen = {}, out = [];
        links(t).forEach(function (u) { var p = previewOf(u); if (p && !seen[p.u] && out.length < (n || 3)) { seen[p.u] = 1; out.push(p); } });
        return out;
    }
    function siteName(u) { var m = hrefOf(u).match(/^https?:\/\/(?:www\.|m\.|mobile\.)?([^\/:?#]+)/i); return m ? m[1].toLowerCase() : ""; }
    function links(t) { var out = []; String(t).replace(URL_RE, function (u) { out.push(trimUrl(u)[0]); return u; }); return out; }
    /* Safe HTML: everything escaped, links made clickable (new tab). */
    function linkify(t) {
        var s = String(t), out = "", last = 0, m;
        URL_RE.lastIndex = 0;
        while ((m = URL_RE.exec(s))) {
            var pr = trimUrl(m[0]), u = pr[0];
            out += esc(s.slice(last, m.index)) + '<a href="' + esc(hrefOf(u)) + '" target="_blank" rel="noopener">' + esc(u.replace(/^https?:\/\//i, "").replace(/^www\./i, "")) + "</a>" + esc(pr[1]);
            last = m.index + m[0].length;
        }
        return out + esc(s.slice(last));
    }
    /* mes.fm pages an item talks about ("mes.fm/photo" -> "photo"). */
    var NOT_TOOLS = { api: 1, main_js: 1, img: 1, shared: 1, www: 1 };
    function tools(t) {
        var out = [], re = /\bmes\.fm\/([a-z0-9][a-z0-9-]{0,60})/gi, m;
        while ((m = re.exec(String(t)))) { var s = m[1].toLowerCase(); if (!NOT_TOOLS[s] && out.indexOf(s) < 0) out.push(s); }
        return out;
    }
    function itemTools(it) { var all = (it.pg && it.pg !== "/" ? "mes.fm" + it.pg + "\n" : "") + it.t + "\n" + (it.note || "") + "\n" + (it.rs || []).map(function (r) { return r.t; }).join("\n"); return tools(all); }
    function fold(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
    /* f = { k: "fix"|"app"|"all", st: "open"|"todo"|"doing"|"done"|"wont"|"all", q, star, tool, sort: "new"|"old"|"upd"|"star" } */
    function filter(items, f) {
        f = f || {};
        var words = fold(f.q || "").split(/\s+/).filter(Boolean);
        var out = items.filter(function (it) {
            if (f.k === "queue") { if (!it.qo) return false; }
            else if (f.k && f.k !== "all" && it.k !== f.k) return false;
            else if (f.k === "all" && f.hide && f.hide.indexOf(it.k) >= 0) return false;
            var st = f.st || "open";
            if (st === "open" ? !(it.st === "todo" || it.st === "doing") : st !== "all" && it.st !== st) return false;
            if (f.star && !it.star) return false;
            if (f.tool && itemTools(it).indexOf(f.tool) < 0) return false;
            if (words.length) {
                var hay = fold(it.t + " " + (it.note || "") + " " + (it.rs || []).map(function (r) { return r.t; }).join(" "));
                for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false;
            }
            return true;
        });
        var s = f.k === "queue" ? "queue" : f.sort || "new";
        out.sort(function (a, b) {
            if (s === "queue") return a.qo - b.qo;
            if (!!a.rt !== !!b.rt) return a.rt ? -1 : 1;   // routine items stay at the top of every list, whatever the sort (2026-12-22)
            if (s === "star" && a.star !== b.star) return a.star ? -1 : 1;
            if (s === "star" && (a.st === "doing") !== (b.st === "doing")) return a.st === "doing" ? -1 : 1;
            if (s === "old") return a.c - b.c;
            if (s === "upd") return b.u - a.u;
            if (s === "mine") return orderKey(a) - orderKey(b) || b.c - a.c;
            return b.c - a.c;
        });
        return out;
    }
    /* "My order": an item's own o, else its date (newest first, as negative numbers, so dragging one item never moves the rest). */
    function orderKey(it) { return okOrder(it.o) ? it.o : -it.c; }
    /* The number to give an item dropped between prev and next (either may be missing). */
    function between(prev, next, positive) {
        if (prev == null && next == null) return positive ? 1 : 0;
        if (prev == null) return positive ? next / 2 : next - 1000;
        if (next == null) return prev + 1;
        return (prev + next) / 2;
    }
    function counts(items, hide) {
        var c = { fix: 0, app: 0, mirror: 0, other: 0, all: 0, queue: 0, todo: 0, doing: 0, done: 0, wont: 0 };
        items.forEach(function (it) { var dd = it.d || ((it.st === "done" || it.st === "wont") ? it.u : 0), lk = it.of ? null : it.k;
            if (dd && (it.st === "done" || it.st === "wont") && dd > (c["ld:" + it.k] || 0)) c["ld:" + it.k] = dd;
            if (lk && (it.c || 0) > (c["lc:" + lk] || 0)) c["lc:" + lk] = it.c;
            c[it.st]++; if (it.rt) c["rt:" + it.k] = (c["rt:" + it.k] || 0) + 1; if (it.st === "todo" || it.st === "doing") { c[it.k] = (c[it.k] || 0) + 1; if (!hide || hide.indexOf(it.k) < 0) c.all++; if (it.qo) c.queue++; } });
        return c;
    }
    /* The tabs in the order the user dragged them into: keys found in `order` first (in that order), the rest after in their usual order. */
    function orderTabs(keys, order) {
        var pos = {}; (Array.isArray(order) ? order : []).forEach(function (k, i) { if (typeof k === "string" && !(k in pos)) pos[k] = i; });
        return keys.map(function (k, i) { return { k: k, a: k in pos ? 0 : 1, b: k in pos ? pos[k] : i }; })
            .sort(function (x, y) { return (x.a - y.a) || (x.b - y.b); }).map(function (x) { return x.k; });
    }
    /* Every list in use: the built-in ones first, then the user's own (A-Z), plus any extra slugs given. */
    function kindsOf(items, extra) {
        var own = {};
        items.forEach(function (it) { if (KINDS.indexOf(it.k) < 0 && okKind(it.k)) own[it.k] = 1; });
        (extra || []).forEach(function (k) { if (KINDS.indexOf(k) < 0 && okKind(k)) own[k] = 1; });
        return KINDS.concat(Object.keys(own).sort());
    }

    /* The lists used last, newest first, for the quick buttons where a list is picked: the lists of the newest items plus `log`
       ({slug: ms}, lists picked by hand in this browser, also by moving an item). `skip` = slugs to leave out; Claude's own advice
       list only counts when it was picked by hand. */
    function recentKinds(items, log, skip, n) {
        var at = {}; log = log && typeof log === "object" ? log : {};
        items.forEach(function (it) { if (it.k !== "claude-advice" && okKind(it.k) && it.c > (at[it.k] || 0)) at[it.k] = it.c; });
        Object.keys(log).forEach(function (k) { if (okKind(k) && +log[k] > (at[k] || 0)) at[k] = +log[k]; });
        return Object.keys(at).filter(function (k) { return (skip || []).indexOf(k) < 0; }).sort(function (a, b) { return at[b] - at[a] || (a < b ? -1 : 1); }).slice(0, n || 3);
    }

    /* ---------- Telegram Desktop export (result.json) ----------
       One chat ({name, id, messages}) or a full export ({chats: {list: [...]}}). Every top-level message = an item; replies
       (reply_to_message_id, followed up the chain) become replies on it. A message or reply starting with "DONE" marks the item done.
       Ids are made from the chat and message ids, so importing the same file twice adds nothing. */
    function tgText(t) {
        if (typeof t === "string") return t;
        if (!Array.isArray(t)) return "";
        return t.map(function (p) {
            if (typeof p === "string") return p;
            if (!p || typeof p !== "object") return "";
            var s = String(p.text || "");
            if (p.type === "text_link" && p.href && p.href !== s) return s + " (" + p.href + ")";
            return s;
        }).join("");
    }
    function tgChats(data) {
        if (!data || typeof data !== "object") return [];
        if (Array.isArray(data.messages)) return [data];
        if (data.chats && Array.isArray(data.chats.list)) return data.chats.list.filter(function (c) { return c && Array.isArray(c.messages); });
        return [];
    }
    function guessKind(name) { return /new ?apps?|ideas?/i.test(String(name || "")) ? "app" : /mirror/i.test(String(name || "")) ? "mirror" : "fix"; }
    function tgTime(m) { var u = +m.date_unixtime; if (u > 0) return u * 1000; var d = Date.parse(m.date || ""); return isNaN(d) ? 0 : d; }
    /* chat -> { name, kind, items: [...] } (items not yet cleaned by cleanItem). */
    function fromTelegramChat(chat, kind) {
        kind = okKind(kind) ? kind : guessKind(chat.name);
        var cid = Math.abs(+chat.id || 0).toString(36).slice(-6), byId = {}, roots = {}, order = [];
        chat.messages.forEach(function (m) { if (m && m.type === "message") byId[m.id] = m; });
        function textOf(m) {
            var t = tgText(m.text).trim();
            var media = m.photo ? "[Photo in Telegram]" : m.file ? "[File in Telegram" + (m.file_name ? ": " + m.file_name : "") + "]" : m.media_type ? "[" + m.media_type.replace(/_/g, " ") + " in Telegram]" : "";
            if (media) t = t ? t + "\n" + media : media;
            if (m.forwarded_from) t = "(Forwarded from " + m.forwarded_from + ")\n" + t;
            return t;
        }
        function rootOf(m) { var seen = 0; while (m.reply_to_message_id && byId[m.reply_to_message_id] && seen++ < 100) m = byId[m.reply_to_message_id]; return m; }
        chat.messages.forEach(function (m) {
            if (!m || m.type !== "message") return;
            var t = textOf(m); if (!t) return;
            var at = tgTime(m), r = m.reply_to_message_id && byId[m.reply_to_message_id] ? rootOf(m) : null;
            if (r && r.id !== m.id && roots[r.id]) {
                var it = roots[r.id];
                it.rs.push({ t: t, at: at, by: "me" });
                if (/^\s*done\b/i.test(t)) { it.st = "done"; it.d = at; }
                if (at > it.u) it.u = at;
                return;
            }
            var done = /^\s*done\b/i.test(t);
            var item = { id: "tg" + cid + (+m.id).toString(36), k: kind, t: t, st: done ? "done" : "todo", star: false, note: "", rs: [], c: at, u: at, d: done ? at : 0, src: "telegram" };
            roots[m.id] = item; order.push(item);
        });
        return { name: String(chat.name || "Telegram chat"), kind: kind, items: order };
    }
    function fromTelegram(data) { return tgChats(data).map(function (c) { return fromTelegramChat(c); }); }

    /* JSON backup file: { app: "mes-edits", v: 1, saved, items } (a bare list of items is read too). */
    function backupText(items, now) { return JSON.stringify({ app: "mes-edits", v: 1, saved: new Date(now || Date.now()).toISOString(), items: items }, null, 1); }
    function readBackup(data) {
        if (Array.isArray(data)) return data;
        if (data && Array.isArray(data.items)) return data.items;
        return null;
    }
    function ago(ms, now) {
        var s = Math.max(0, ((now || Date.now()) - ms) / 1000);
        if (s < 60) return "just now";
        if (s < 3600) return Math.floor(s / 60) + " min ago";
        if (s < 86400) return Math.floor(s / 3600) + " h ago";
        if (s < 86400 * 30) return Math.floor(s / 86400) + " d ago";
        var d = new Date(ms), o = { month: "short", day: "numeric" };
        if (d.getFullYear() !== new Date(now || Date.now()).getFullYear()) o.year = "numeric";
        return d.toLocaleDateString(undefined, o);
    }

    return {
        PLATS: PLATS, PLAT_NAME: PLAT_NAME, cleanPage: cleanPage, cleanPlats: cleanPlats,
        KINDS: KINDS, STATES: STATES, KIND_NAME: KIND_NAME, okKind: okKind, kindSlug: kindSlug, kindName: kindName, cleanMeta: cleanMeta, cleanName: cleanName, cleanIcon: cleanIcon, sortTabs: sortTabs, kindOne: kindOne, kindsOf: kindsOf, recentKinds: recentKinds, orderTabs: orderTabs,
        orderKey: orderKey, between: between, STATE_NAME: STATE_NAME, MAX_T: MAX_T, MAX_IMPORT: MAX_IMPORT,
        randId: randId, cleanText: cleanText, cleanItem: cleanItem, textKey: textKey, apply: apply, sortNewest: sortNewest,
        esc: esc, linkify: linkify, links: links, imageOf: imageOf, previewOf: previewOf, previewLinks: previewLinks, siteName: siteName, tools: tools, itemTools: itemTools, filter: filter, counts: counts,
        tgText: tgText, tgChats: tgChats, guessKind: guessKind, fromTelegramChat: fromTelegramChat, fromTelegram: fromTelegram,
        backupText: backupText, readBackup: readBackup, ago: ago
    };
});

/* MES Quality Control: pure logic shared by the page (mes.fm/qc) and the server (mes.fm/api/qc.js requires a byte-identical copy,
   mes.fm/api/_qc-lib.js: cp after editing; the tests check). No DOM, no network.
   What is kept per page = { ck, cc, ask, skip, note, u }: ck = the owner checked it (ms), cc = Claude checked it (ms),
   ask = Claude shall check it, skip = needs no check, note = a remark about the page, u = last change (ms). Absent = never touched.
   The edits themselves are normal items of mes.fm/edits (list "qc", with pg = the page and pf = where the problem shows). */
(function (root, factory) {
    var Q = factory();
    if (typeof module === "object" && module.exports) module.exports = Q;
    else root.MESQC = Q;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";
    var MAX_NOTE = 3000, MAX_BULK = 500;
    var PATH_RE = /^\/(?:[\w.~%+@()!',-]+(?:\/[\w.~%+@()!',-]+)*)?$/;
    function okPath(p) { return typeof p === "string" && p.length <= 200 && PATH_RE.test(p); }
    /* One address per page, the way views are counted: no query, no .html, no "index", no slash at the end. */
    function normPath(p) {
        p = String(p || "/").replace(/[?#].*$/, "").replace(/\/index(\.html)?$/i, "/").replace(/\.html$/i, "").replace(/\/+$/, "");
        return p || "/";
    }
    function cleanText(t) { return String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, MAX_NOTE); }
    function when(v, now) { return v === true ? now : isFinite(+v) && +v > 0 ? Math.min(Math.round(+v), now) : 0; }
    /* body = { op: "page", p: "/draw" (or a list), ck?, cc?, ask?, skip?, note? } -> { status, body, put: { path: rec } } */
    function apply(state, body, now) {
        now = now || Date.now();
        if (!body || body.op !== "page") return { status: 400, body: { error: "unknown op" } };
        var list = Array.isArray(body.p) ? body.p : [body.p];
        if (!list.length || list.length > MAX_BULK) return { status: 400, body: { error: "1 to " + MAX_BULK + " pages at once" } };
        if (!list.every(okPath)) return { status: 400, body: { error: "bad page address" } };
        if (list.length > 1 && body.note !== undefined) return { status: 400, body: { error: "a note belongs to one page" } };
        var put = {};
        list.forEach(function (p) {
            var r = Object.assign({}, state[p] || {});
            if (body.ck !== undefined) { r.ck = when(body.ck, now); }
            if (body.cc !== undefined) { r.cc = when(body.cc, now); if (r.cc) r.ask = false; }   // checked = the request is answered
            if (body.ask !== undefined) r.ask = !!body.ask;
            if (body.skip !== undefined) r.skip = !!body.skip;
            if (body.note !== undefined) r.note = cleanText(body.note);
            ["ck", "cc", "ask", "skip", "note"].forEach(function (k) { if (!r[k]) delete r[k]; });
            r.u = now;
            put[p] = r;
        });
        return { status: 200, body: { pages: put }, put: put };
    }
    /* Redis leaderboard answer [member, score, ...] -> { path: views } for one site; spellings of the same page are added up. */
    function viewsOf(flat, site) {
        var out = {}, pre = site + "|";
        for (var i = 0; i + 1 < (flat || []).length; i += 2) {
            var m = String(flat[i]);
            if (m.indexOf(pre) !== 0) continue;
            var p = normPath(m.slice(pre.length));
            out[p] = (out[p] || 0) + (Number(flat[i + 1]) || 0);
        }
        return out;
    }

    /* ---------- page helpers ---------- */
    function isOpen(it) { return it.st === "todo" || it.st === "doing"; }
    /* The pages an item belongs to: its own pg, else every mes.fm/... address in its text (older items of /edits). */
    var LINK = /(?:^|[^\w.\/-])(?:https?:\/\/(?:www\.)?)?mes\.fm(\/[\w.~%+@()!',\/-]*)/gi, BARE = /(?:^|[\s(,;])(\/[a-z0-9][a-z0-9-]{1,60}(?:\/[a-z0-9][\w-]*)*)(?=$|[\s),;:.!?])/g;
    function pagesOf(it, known) {
        if (it.pg) return [it.pg];
        var out = [], m;
        [LINK, BARE].forEach(function (re) {
            re.lastIndex = 0;
            while ((m = re.exec(it.t))) { var p = normPath(m[1].replace(/[.,;:!?)'\]]+$/, "")); if (p !== "/" && known[p] && out.indexOf(p) < 0) out.push(p); }
        });
        return out;
    }
    function byPage(items, known) {
        var out = {};
        items.forEach(function (it) { pagesOf(it, known).forEach(function (p) { (out[p] = out[p] || []).push(it); }); });
        Object.keys(out).forEach(function (p) { out[p].sort(function (a, b) { return (isOpen(b) - isOpen(a)) || b.c - a.c; }); });
        return out;
    }
    function dayMs(d) { return d ? Date.parse(d + "T00:00:00Z") : 0; }
    /* data = pages.json, st = { path: rec }, map = byPage(), views = { all, d30 } -> one object per page */
    function rows(data, st, map, views) {
        views = views || {};
        return data.p.map(function (r) {
            var s = st[r[0]] || {}, its = map[r[0]] || [], open = its.filter(isOpen);
            return {
                p: r[0], t: r[1], sec: data.sections[r[2]], added: r[3], updated: r[4], apps: r[5] || [],
                ck: s.ck || 0, cc: s.cc || 0, ask: !!s.ask, skip: !!s.skip, note: s.note || "",
                /* only a later day counts: the dates of pages.json have no time */
                changed: !!(s.ck && r[4] && dayMs(r[4]) >= dayMs(new Date(s.ck).toISOString().slice(0, 10)) + 864e5),
                items: its, open: open.length, closed: its.length - open.length, queued: open.filter(function (i) { return i.qo; }).length,
                v30: views.d30 ? views.d30[r[0]] || 0 : null, all: views.all ? views.all[r[0]] || 0 : null
            };
        });
    }
    var STATES = {
        todo: function (r) { return !r.ck && !r.skip; }, changed: function (r) { return r.changed && !r.skip; }, checked: function (r) { return !!r.ck; },
        edits: function (r) { return r.open > 0; }, queued: function (r) { return r.queued > 0; }, ask: function (r) { return r.ask; },
        claude: function (r) { return !!r.cc; }, skip: function (r) { return r.skip; }, all: function () { return true; }
    };
    function fold(s) { return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    function words(q) { return fold(q || "").split(/\s+/).filter(Boolean); }
    function hit(hay, w) { hay = fold(hay); return w.every(function (x) { return hay.indexOf(x) >= 0; }); }
    var SORTS = {
        v30: function (a, b) { return (b.v30 || 0) - (a.v30 || 0) || (b.all || 0) - (a.all || 0); }, all: function (a, b) { return (b.all || 0) - (a.all || 0); },
        added: function (a, b) { return a.added < b.added ? 1 : a.added > b.added ? -1 : 0; }, updated: function (a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0; },
        open: function (a, b) { return b.open - a.open || b.queued - a.queued; }, ck: function (a, b) { return b.ck - a.ck; }, cc: function (a, b) { return (b.cc || (b.ask ? 1 : 0)) - (a.cc || (a.ask ? 1 : 0)); },
        name: function (a, b) { return a.t.localeCompare(b.t, undefined, { sensitivity: "base", numeric: true }); }, sec: function (a, b) { return a.sec.localeCompare(b.sec); }
    };
    /* f = { st, q, sec, app, sort, rev } */
    function filter(list, f) {
        var w = words(f.q), st = STATES[f.st] || STATES.all, by = SORTS[f.sort] || SORTS.v30, dir = f.rev ? -1 : 1;
        return list.filter(function (r) { return st(r) && (!f.sec || r.sec === f.sec) && (!f.app || r.apps.indexOf(f.app) >= 0) && (!w.length || hit(r.p + " " + r.t + " " + r.sec + " " + r.note, w)); })
            .sort(function (a, b) { return dir * by(a, b) || (a.p < b.p ? -1 : 1); });
    }
    function counts(list) { var c = {}; Object.keys(STATES).forEach(function (k) { c[k] = list.filter(STATES[k]).length; }); return c; }
    /* The edits of all pages in one list. f = { st: open|queued|done|all, q, pf } ("web" also finds items with no place chosen) */
    function edits(items, f, known) {
        var w = words(f.q);
        return items.filter(function (it) {
            if (it.k !== "qc" && !it.pg) return false;
            if (f.st === "open" ? !isOpen(it) : f.st === "queued" ? !(isOpen(it) && it.qo) : f.st === "done" ? isOpen(it) : false) return false;
            if (f.pf && (it.pf || ["web"]).indexOf(f.pf) < 0) return false;
            return !w.length || hit(it.t + " " + (it.pg || "") + " " + (known[it.pg] || "") + " " + (it.note || "") + " " + (it.rs || []).map(function (r) { return r.t; }).join(" "), w);
        }).sort(function (a, b) { return f.st === "queued" ? a.qo - b.qo : b.c - a.c; });
    }
    /* The next page to look at after p, in the order shown. */
    function next(list, p) {
        var i = -1; list.forEach(function (r, j) { if (r.p === p) i = j; });
        for (var k = 1; k <= list.length; k++) { var r = list[(i + k) % list.length]; if (r.p !== p && !r.skip && (!r.ck || r.changed)) return r.p; }
        return "";
    }
    return { MAX_BULK: MAX_BULK, okPath: okPath, normPath: normPath, apply: apply, viewsOf: viewsOf, isOpen: isOpen, pagesOf: pagesOf, byPage: byPage, rows: rows, filter: filter, counts: counts, edits: edits, next: next, STATES: STATES, SORTS: SORTS };
});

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
