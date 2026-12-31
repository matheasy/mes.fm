/* MES video speed bar (2026-11-17): "− 1.00× +" buttons under every .video-embed on the mirror / Q/A / cubic-formula pages, like
   the speed buttons of mes.fm/watch. A click steps 0.05 (snapped to the 0.05 grid), press and hold repeats, a click on the speed
   goes back to 1×. Works for our own <video> players (3Speak via hls.js, files) and YouTube embeds (postMessage to the player, so
   the iframe gets enablejsapi=1; YouTube's own player stops at 2×). The speed is remembered site-wide (localStorage mes-vspeed) and
   put back on every video, also after the 3Speak player swaps itself for the YouTube embed. Other sites' iframes (Odysee, Rumble ...)
   can't be controlled from the page, so they get no bar. Loaded by site-search.js on pages that have a .video-embed. */
(function () {
    "use strict";
    if (window.MESVideoSpeed) return;
    var KEY = "mes-vspeed", MAX = 16, YTMAX = 2, rate = 1;
    try { rate = parseFloat(localStorage.getItem(KEY)) || 1; } catch (e) {}
    rate = clamp(rate);
    var bars = [];

    function clamp(r) { return Math.round(Math.max(0.25, Math.min(MAX, r)) * 100) / 100; }
    function isYT(f) { return f && f.tagName === "IFRAME" && /^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//.test(f.src || f.getAttribute("src") || ""); }
    function player(box) {
        var v = box.querySelector("video"); if (v) return { kind: "video", el: v };
        var f = [].filter.call(box.querySelectorAll("iframe"), isYT)[0]; if (f) return { kind: "yt", el: f };
        return null;
    }
    function ytPrep(f) {
        var s = f.getAttribute("src") || "";
        if (/[?&]enablejsapi=1/.test(s)) return;
        s += (s.indexOf("?") < 0 ? "?" : "&") + "enablejsapi=1&origin=" + encodeURIComponent(location.origin);
        f.setAttribute("src", s);
        f.addEventListener("load", function () { ytListen(f); ytRate(f); });
    }
    function ytPost(f, msg) { try { f.contentWindow.postMessage(JSON.stringify(msg), "*"); } catch (e) {} }
    function ytListen(f) { ytPost(f, { event: "listening", id: f.id || "mesvs", channel: "widget" }); }
    function ytRate(f) { ytPost(f, { event: "command", func: "setPlaybackRate", args: [Math.min(YTMAX, rate)] }); }
    function shown(p) { return p && p.kind === "yt" ? Math.min(YTMAX, rate) : rate; }

    function apply(b) {
        var p = player(b.box); b.p = p;
        link(b);
        // a player we can't control (Odysee, Rumble ...) keeps the size buttons and the link, without the speed part
        b.bar.hidden = !p && !b.box.querySelector("iframe");
        b.bar.classList.toggle("no-speed", !p);
        ctl(b);
        if (!p) return;
        if (p.kind === "video") {
            try { p.el.defaultPlaybackRate = rate; p.el.playbackRate = rate; } catch (e) {}
            if (!p.el.__mesvs) {
                p.el.__mesvs = 1;
                // a new source (hls.js load, swap) resets the speed on some browsers: put it back
                ["loadedmetadata", "play"].forEach(function (ev) { p.el.addEventListener(ev, function () { if (Math.abs(p.el.playbackRate - rate) > 0.001) try { p.el.playbackRate = rate; } catch (e) {} }); });
                p.el.addEventListener("ratechange", function () { var r = clamp(p.el.playbackRate); if (Math.abs(r - rate) > 0.001 && r > 0) { rate = r; save(); paintAll(); } });
            }
        } else {
            ytPrep(p.el); ytRate(p.el);
        }
        paint(b);
    }
    function paint(b) {
        var r = shown(b.p);
        b.val.textContent = r.toFixed(2) + "×";
        b.val.title = "Back to normal speed (1×)";
        b.bar.title = b.p && b.p.kind === "yt" ? "Speed (YouTube's embedded player goes up to 2×)" : "Speed";
        b.faster.disabled = b.p && b.p.kind === "yt" ? rate >= YTMAX : rate >= MAX;
        b.slower.disabled = rate <= 0.25;
    }
    function paintAll() { bars.forEach(paint); }
    function save() { try { if (rate === 1) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(rate)); } catch (e) {} }
    function setRate(r) { rate = clamp(r); save(); bars.forEach(apply); }
    function step(b, dir) {
        var base = shown(b.p), q = base / 0.05, n = dir > 0 ? Math.floor(q + 1e-6) + 1 : Math.ceil(q - 1e-6) - 1;
        setRate(n * 0.05);
    }

    // press and hold = repeat (after 380 ms, then every 90 ms, faster after 1.5 s); the click after a press is swallowed so it
    // doesn't step twice, but a keyboard Enter / Space (click with detail 0) still steps once
    function holdRepeat(btn, fn) {
        var tmr = 0, t0 = 0, eat = false;
        function stop() { clearTimeout(tmr); tmr = 0; }
        function tick() { fn(); tmr = setTimeout(tick, Date.now() - t0 > 1500 ? 45 : 90); }
        btn.addEventListener("pointerdown", function (e) {
            if (btn.disabled || (e.button && e.button !== 0)) return;
            stop(); eat = true; t0 = Date.now(); fn(); tmr = setTimeout(tick, 380);
            try { btn.setPointerCapture(e.pointerId); } catch (x) {}
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) { btn.addEventListener(ev, stop); });
        btn.addEventListener("click", function (e) { if (eat && e.detail !== 0) { eat = false; return; } fn(); });
        btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    /* View switch (2026-12-12, one row for every player since 2026-12-30): Standard | Wide | Theatre + Fill window + the "View on ..." link,
       all in the bar UNDER the .video-embed, so nothing of ours lies on YouTube's own buttons (settings gear, captions, title). The page's
       own Wide / Theater pills and badge on the picture are hidden once this bar is there (they stay as the fallback if this file fails).
       Wide / Theatre set body.video-wide / body.video-theater (aside.css then drops the sidebar below the content); Theatre also makes the
       player as wide as the window. Fill window = the player covers the browser window (Esc or Close leaves); a YouTube player then keeps
       this bar as a strip under the picture. */
    var views = [];
    function bodyModes() {
        var w = false, t = false;
        views.forEach(function (v) { if (v.mode === "wide") w = true; if (v.mode === "theater") t = true; });
        document.body.classList.toggle("video-wide", w);
        document.body.classList.toggle("video-theater", t);
        setTimeout(function () { try { window.dispatchEvent(new Event("resize")); } catch (e) {} }, 300);
    }
    function paintView(v) {
        if (v.seg) [].forEach.call(v.seg.querySelectorAll("[data-m]"), function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-m") === v.mode ? "true" : "false"); });
        v.box.classList.toggle("mes-vtheatre", v.mode === "theater");
        v.box.classList.toggle("theater-mode", v.mode === "theater");   // video-chapters.js reads this one
    }
    function setView(v, m) {
        views.forEach(function (o) { if (o !== v && o.mode !== "default") { o.mode = "default"; paintView(o); } });
        v.mode = m; paintView(v); bodyModes();
        if (m !== "default") try { v.box.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
    }
    var filled = null;
    function setFill(v, on) {
        if (on && filled && filled !== v) setFill(filled, false);
        v.box.classList.toggle("mes-vfill", on);
        var cb = v.box.__mesvsBar && v.box.__mesvsBar.c, own = !!(cb && !cb.bar.hidden);
        var vb = v.box.__mesvsBar, yt = !own && !!(vb && vb.p && vb.p.kind === "yt");
        v.box.classList.toggle("mes-vfill-own", on && (own || yt));
        v.box.classList.toggle("mes-vfill-yt", on && yt);
        if (vb) vb.bar.classList.toggle("mes-vspeed--fill", on && yt);
        if (cb) { cb.bar.classList.toggle("mes-vctl--fill", on && own); if (cb.z) { resetZoom(cb); } }
        document.documentElement.classList.toggle("mes-vfill-on", on);
        v.fill.textContent = on ? "✕ Close" : "⤢ Fill window";
        v.fill.setAttribute("aria-pressed", on ? "true" : "false");
        filled = on ? v : null;
        try { window.dispatchEvent(new Event("resize")); } catch (e) {}
        if (!on) try { v.box.scrollIntoView({ block: "center" }); } catch (e) {}
    }
    document.addEventListener("keydown", function (e) { 
        if (e.key !== "Escape" || document.fullscreenElement) return;
        if (filled) { e.preventDefault(); setFill(filled, false); return; }
        views.forEach(function (v) { if (v.mode !== "default") setView(v, "default"); });
    });
    function viewCtl(box, bar) {
        var wrap = document.createElement("span"); wrap.className = "mes-vview"; wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", "Player size");
        var v = { box: box, mode: "default", seg: null, fill: null };
        var seg = document.createElement("span"); seg.className = "mes-vspeed__g";
        seg.innerHTML = '<button type="button" data-m="default" title="Normal size">Standard</button><button type="button" data-m="wide" title="The page\'s full width (the sidebar moves below)">Wide</button><button type="button" data-m="theater" title="As wide as the window">Theatre</button>';
        seg.addEventListener("click", function (e) { var x = e.target.closest("[data-m]"); if (x) setView(v, x.getAttribute("data-m") === v.mode ? "default" : x.getAttribute("data-m")); });
        v.seg = seg; wrap.appendChild(seg);
        box.classList.add("mes-vbarred");
        var fb = document.createElement("button"); fb.type = "button"; fb.className = "mes-vfill-b"; fb.setAttribute("data-mes-fill", ""); fb.textContent = "⤢ Fill window";
        fb.title = "Cover the browser window with the video (Esc closes)";
        fb.addEventListener("click", function () { setFill(v, !box.classList.contains("mes-vfill")); });
        v.fill = fb; wrap.appendChild(fb);
        var x = document.createElement("button"); x.type = "button"; x.className = "mes-vfill-x"; x.textContent = "✕ Close (Esc)";
        x.addEventListener("click", function () { setFill(v, false); });
        box.appendChild(x);
        bar.insertBefore(wrap, bar.firstChild);
        views.push(v); paintView(v);
    }
    /* the page's "View on 3Speak / YouTube" badge, as a link in the bar (the page's script may change the badge later) */
    function link(b) {
        var a = b.box.querySelector("a.video-badge");
        if (!a) { if (b.src) b.src.hidden = true; return; }
        if (!b.src) { b.src = document.createElement("a"); b.src.className = "mes-vsrc"; b.src.target = "_blank"; b.src.rel = "noopener"; b.bar.appendChild(b.src); }
        b.src.hidden = false;
        if (b.src.href !== a.href) b.src.href = a.href;
        if (b.src.textContent !== a.textContent) b.src.textContent = a.textContent;
    }

    /* Controls under the picture + zoom (2026-12-12): our own <video> players (3Speak, files) get a control bar BELOW the video
       (play, time, seek, volume, captions, zoom, full screen) instead of the browser's bar on top of the picture, so a paused
       frame can be read. Zoom: + / − buttons, Ctrl+wheel or trackpad pinch, plain wheel once zoomed, double-click (2.5x at that
       spot / back), drag to move, two-finger pinch on touch; 0 or the % button resets. "Browser controls" in the bar switches back
       (localStorage mes-vctl = "0"). YouTube embeds keep YouTube's own controls (a page can't move them). */
    var CK = "mes-vctl", useOwn = true;
    try { useOwn = localStorage.getItem(CK) !== "0"; } catch (e) {}
    function fmt(t) { t = isFinite(t) && t > 0 ? Math.floor(t) : 0; var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }
    function ctl(b) {
        var p = b.p, v = p && p.kind === "video" ? p.el : null;
        if (b.c && b.c.v !== v) { unhook(b); }
        if (!v) { if (b.c) b.c.bar.hidden = true; return; }
        if (!b.c) build(b);
        var c = b.c; c.v = v;
        c.bar.hidden = !useOwn;
        c.native.textContent = useOwn ? "Browser controls" : "Controls below";
        c.native.title = useOwn ? "Use the browser's own controls on the picture" : "Put the controls under the picture so they never cover it";
        if (useOwn) { v.controls = false; hook(b); } else { v.controls = true; resetZoom(c); }
        paintC(c);
    }
    function unhook(b) { var c = b.c; if (c.v && c.off) { c.off(); c.off = null; } if (c.v) c.v.style.transform = ""; c.z = { k: 1, x: 0, y: 0 }; }
    function build(b) {
        var box = b.box, bar = document.createElement("div");
        bar.className = "mes-vctl";
        bar.innerHTML = '<button type="button" class="mes-vctl__pp" aria-label="Play">▶</button>' +
            '<span class="mes-vctl__t">0:00 / 0:00</span>' +
            '<input type="range" class="mes-vctl__seek" min="0" max="1000" value="0" step="1" aria-label="Seek">' +
            '<button type="button" class="mes-vctl__mute" aria-label="Mute">🔊</button>' +
            '<input type="range" class="mes-vctl__vol" min="0" max="100" value="100" aria-label="Volume">' +
            '<button type="button" class="mes-vctl__cc" aria-label="Captions" hidden>CC</button>' +
            '<span class="mes-vctl__z" role="group" aria-label="Zoom"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="0" class="mes-vctl__zv" title="Zoom: click for 100% (or press 0). Ctrl+wheel / pinch zooms at the pointer, double-click zooms in, drag moves.">🔍 100%</button><button type="button" data-z="1" aria-label="Zoom in">+</button></span>' +
            '<button type="button" class="mes-vctl__fs" aria-label="Full screen" title="Full screen">⛶</button>' +
            '<button type="button" class="mes-vctl__nat">Browser controls</button>';
        box.parentNode.insertBefore(bar, box.nextSibling);
        var q = function (s) { return bar.querySelector(s); };
        var c = b.c = { bar: bar, pp: q(".mes-vctl__pp"), t: q(".mes-vctl__t"), seek: q(".mes-vctl__seek"), mute: q(".mes-vctl__mute"), vol: q(".mes-vctl__vol"), cc: q(".mes-vctl__cc"), zv: q(".mes-vctl__zv"), fs: q(".mes-vctl__fs"), native: q(".mes-vctl__nat"), z: { k: 1, x: 0, y: 0 }, v: null, seeking: false, box: box };
        c.pp.onclick = function () { if (!c.v) return; if (c.v.paused || c.v.ended) c.v.play().catch(function () {}); else c.v.pause(); };
        c.seek.addEventListener("input", function () { if (!c.v || !isFinite(c.v.duration)) return; c.seeking = true; c.v.currentTime = c.seek.value / 1000 * c.v.duration; paintC(c); });
        c.seek.addEventListener("change", function () { c.seeking = false; });
        c.mute.onclick = function () { if (c.v) { c.v.muted = !c.v.muted; if (!c.v.muted && c.v.volume === 0) c.v.volume = 0.5; } };
        c.vol.addEventListener("input", function () { if (c.v) { c.v.volume = c.vol.value / 100; c.v.muted = c.v.volume === 0; } });
        c.cc.onclick = function () { var tr = c.v && c.v.textTracks; if (!tr || !tr.length) return; var on = tr[0].mode === "showing"; for (var i = 0; i < tr.length; i++) tr[i].mode = !on && i === 0 ? "showing" : "disabled"; paintC(c); };
        bar.querySelector(".mes-vctl__z").addEventListener("click", function (e) { var x = e.target.closest("[data-z]"); if (!x) return; var d = +x.getAttribute("data-z"); if (!d) resetZoom(c); else { var r = box.getBoundingClientRect(); zoomAt(c, c.z.k * (d > 0 ? 1.5 : 1 / 1.5), r.width / 2, r.height / 2); } });
        c.fs.onclick = function () {
            if (document.fullscreenElement) { (document.exitFullscreen || function () {}).call(document); return; }
            var v = c.v; if (!v) return; resetZoom(c); v.controls = true;
            var r = (v.requestFullscreen || v.webkitRequestFullscreen || v.webkitEnterFullscreen); if (r) { var pr = r.call(v); if (pr && pr.catch) pr.catch(function () {}); }
        };
        document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && c.v && useOwn) c.v.controls = false; });
        c.native.onclick = function () { useOwn = !useOwn; try { if (useOwn) localStorage.removeItem(CK); else localStorage.setItem(CK, "0"); } catch (e) {} bars.forEach(ctl); };
        /* zoom + pan + click on the picture */
        box.setAttribute("tabindex", box.getAttribute("tabindex") || "0");
        var pts = {}, drag = null, pinch = null, moved = false;
        box.addEventListener("wheel", function (e) {
            if (!useOwn || !c.v || !isVid(e.target)) return;
            if (!(e.ctrlKey || e.metaKey || c.z.k > 1.001)) return;
            e.preventDefault();
            var r = box.getBoundingClientRect(), f = Math.exp(-(e.deltaMode ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey ? 0.01 : 0.0025));
            zoomAt(c, c.z.k * f, e.clientX - r.left, e.clientY - r.top);
        }, { passive: false });
        box.addEventListener("pointerdown", function (e) {
            if (!useOwn || !c.v || !isVid(e.target) || (e.button && e.button !== 0)) return;
            pts[e.pointerId] = { x: e.clientX, y: e.clientY }; moved = false;
            try { box.setPointerCapture(e.pointerId); } catch (x) {}
            var ids = Object.keys(pts);
            if (ids.length === 2) { var a = pts[ids[0]], bb = pts[ids[1]]; pinch = { d: Math.hypot(a.x - bb.x, a.y - bb.y), k: c.z.k }; drag = null; }
            else drag = { x: e.clientX, y: e.clientY, tx: c.z.x, ty: c.z.y };
        });
        box.addEventListener("pointermove", function (e) {
            if (!pts[e.pointerId]) return;
            pts[e.pointerId] = { x: e.clientX, y: e.clientY };
            var ids = Object.keys(pts), r = box.getBoundingClientRect();
            if (pinch && ids.length >= 2) { var a = pts[ids[0]], bb = pts[ids[1]], d = Math.hypot(a.x - bb.x, a.y - bb.y); zoomAt(c, pinch.k * d / (pinch.d || 1), (a.x + bb.x) / 2 - r.left, (a.y + bb.y) / 2 - r.top); moved = true; return; }
            if (drag && (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4)) { moved = true; if (c.z.k > 1.001) { c.z.x = drag.tx + e.clientX - drag.x; c.z.y = drag.ty + e.clientY - drag.y; clampZ(c); paintZ(c); } }
        });
        function up(e) {
            if (!pts[e.pointerId]) return;
            delete pts[e.pointerId];
            if (Object.keys(pts).length < 2) pinch = null;
            if (e.type === "pointerup" && !moved && !Object.keys(pts).length && e.pointerType === "mouse") { clearTimeout(c.clk); c.clk = setTimeout(function () { c.pp.click(); }, 230); }
            if (!Object.keys(pts).length) drag = null;
        }
        box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
        box.addEventListener("dblclick", function (e) {
            if (!useOwn || !c.v || !isVid(e.target)) return;
            clearTimeout(c.clk); e.preventDefault();
            var r = box.getBoundingClientRect();
            if (c.z.k > 1.05) resetZoom(c); else zoomAt(c, 2.5, e.clientX - r.left, e.clientY - r.top);
        });
        box.addEventListener("keydown", function (e) {
            if (!useOwn || !c.v || e.target !== box) return;
            var k = e.key;
            if (k === " " || k === "k") { e.preventDefault(); c.pp.click(); }
            else if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); c.v.currentTime = Math.max(0, c.v.currentTime + (k === "ArrowLeft" ? -5 : 5)); }
            else if (k === "+" || k === "=") { var r = box.getBoundingClientRect(); zoomAt(c, c.z.k * 1.5, r.width / 2, r.height / 2); }
            else if (k === "-") { var r2 = box.getBoundingClientRect(); zoomAt(c, c.z.k / 1.5, r2.width / 2, r2.height / 2); }
            else if (k === "0") resetZoom(c);
            else if (k === "m") c.mute.click();
        });
    }
    function isVid(t) { return t && t.tagName === "VIDEO"; }
    function zoomAt(c, k, px, py) {
        k = Math.max(1, Math.min(12, k));
        var o = c.z; // screen point (px, py) stays on the same spot of the picture
        o.x = px - (px - o.x) * k / o.k; o.y = py - (py - o.y) * k / o.k; o.k = k;
        if (k <= 1.001) { o.k = 1; o.x = 0; o.y = 0; }
        clampZ(c); paintZ(c);
    }
    function clampZ(c) { var o = c.z, w = c.box.clientWidth, h = c.box.clientHeight; o.x = Math.min(0, Math.max(w - w * o.k, o.x)); o.y = Math.min(0, Math.max(h - h * o.k, o.y)); }
    function resetZoom(c) { c.z = { k: 1, x: 0, y: 0 }; paintZ(c); }
    function paintZ(c) {
        if (c.v) { c.v.style.transformOrigin = "0 0"; c.v.style.transform = c.z.k > 1 ? "translate(" + c.z.x + "px," + c.z.y + "px) scale(" + c.z.k + ")" : ""; }
        c.box.classList.toggle("mes-vzoomed", c.z.k > 1);
        c.zv.textContent = "🔍 " + Math.round(c.z.k * 100) + "%";
    }
    function paintC(c) {
        var v = c.v; if (!v) return;
        var d = v.duration, t = v.currentTime;
        c.pp.textContent = v.paused || v.ended ? "▶" : "❚❚"; c.pp.setAttribute("aria-label", v.paused ? "Play" : "Pause");
        c.t.textContent = fmt(t) + " / " + fmt(d);
        if (!c.seeking && isFinite(d) && d > 0) c.seek.value = Math.round(t / d * 1000);
        var pct = isFinite(d) && d > 0 ? t / d * 100 : 0, buf = 0;
        try { if (v.buffered.length && isFinite(d)) buf = v.buffered.end(v.buffered.length - 1) / d * 100; } catch (e) {}
        c.seek.style.setProperty("--p", pct + "%"); c.seek.style.setProperty("--b", buf + "%");
        c.mute.textContent = v.muted || v.volume === 0 ? "🔇" : "🔊"; c.vol.value = v.muted ? 0 : Math.round(v.volume * 100);
        var tr = v.textTracks; c.cc.hidden = !(tr && tr.length); if (tr && tr.length) c.cc.setAttribute("aria-pressed", tr[0].mode === "showing" ? "true" : "false");
    }
    function hook(b) {
        var c = b.c, v = c.v;
        if (c.off) return;
        var f = function () { paintC(c); };
        var evs = ["play", "pause", "timeupdate", "durationchange", "loadedmetadata", "volumechange", "progress", "ended", "seeked"];
        evs.forEach(function (e) { v.addEventListener(e, f); });
        c.off = function () { evs.forEach(function (e) { v.removeEventListener(e, f); }); };
    }

    function css() {
        if (document.getElementById("mes-vspeed-css")) return;
        var s = document.createElement("style"); s.id = "mes-vspeed-css";
        s.textContent =
            ".mes-vspeed{display:flex;justify-content:flex-end;align-items:center;gap:.4em;margin:-.7em 0 1.1em;font:14px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#555}" +
            ".mes-vspeed[hidden]{display:none}" +
            ".mes-vspeed__lab{font-size:.9em;opacity:.85}" +
            ".mes-vspeed__g{display:inline-flex;border:1px solid #c9ced6;border-radius:999px;overflow:hidden;background:#fff}" +
            ".mes-vspeed button{all:unset;box-sizing:border-box;cursor:pointer;min-width:2.4em;height:2.1em;padding:0 .6em;text-align:center;font:inherit;font-weight:600;color:#1f2937;user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent}" +
            ".mes-vspeed button:hover{background:#eef2f7}" +
            ".mes-vspeed button:focus-visible{outline:2px solid #2563eb;outline-offset:-2px}" +
            ".mes-vspeed button:disabled{opacity:.35;cursor:default;background:none}" +
            ".mes-vspeed .mes-vspeed__v{min-width:4.2em;font-variant-numeric:tabular-nums;border-left:1px solid #c9ced6;border-right:1px solid #c9ced6;font-weight:700}" +
            "@media (pointer:coarse){.mes-vspeed button{min-width:2.9em;height:2.6em}}" +
            "body.dark .mes-vspeed,body.dark-mode .mes-vspeed{color:#b8c0cc}" +
            "body.dark .mes-vspeed__g,body.dark-mode .mes-vspeed__g{background:#1f2430;border-color:#3a4252}" +
            "body.dark .mes-vspeed button,body.dark-mode .mes-vspeed button{color:#e6e9ef}" +
            "body.dark .mes-vspeed button:hover,body.dark-mode .mes-vspeed button:hover{background:#2b3241}" +
            "body.dark .mes-vspeed .mes-vspeed__v,body.dark-mode .mes-vspeed .mes-vspeed__v{border-color:#3a4252}" +
            ".mes-vspeed{flex-wrap:wrap;row-gap:.45em}" +
            ".mes-vview{display:inline-flex;align-items:center;gap:.4em;margin-right:auto}" +
            ".mes-vspeed.has-spfb .mes-spfb{flex:1 1 100%;order:-1;margin:0}body.video-theater{overflow-x:clip}" +
            ".mes-vview .mes-vspeed__g button{min-width:0;font-weight:600}" +
            ".mes-vview .mes-vspeed__g button+button{border-left:1px solid #c9ced6}" +
            ".mes-vview .mes-vspeed__g button[aria-pressed=true]{background:#2563eb;color:#fff}" +
            ".video-embed.mes-vbarred .theater-toggle-btn,.video-embed.mes-vbarred .video-badge{display:none!important}" +
            ".mes-vspeed .mes-vsrc{order:9;font-size:.92em;font-weight:600;color:#1d4ed8;text-decoration:none;white-space:nowrap}.mes-vspeed .mes-vsrc:hover{text-decoration:underline}.mes-vspeed .mes-vsrc[hidden]{display:none}" +
            "body.dark .mes-vspeed .mes-vsrc,body.dark-mode .mes-vspeed .mes-vsrc{color:#93c5fd}" +
            ".mes-vspeed.no-speed .mes-vspeed__lab,.mes-vspeed.no-speed>.mes-vspeed__g{display:none}" +
            ".mes-vspeed.mes-vspeed--fill{position:fixed;left:0;right:0;bottom:0;min-height:48px;margin:0;padding:4px 10px;box-sizing:border-box;flex-wrap:nowrap;overflow-x:auto;background:#0f141b;color:#e6e9ef;z-index:2147483001}" +
            ".mes-vspeed.mes-vspeed--fill .mes-spfb,.mes-vspeed.mes-vspeed--fill .mes-vsrc,.mes-vspeed.mes-vspeed--fill .mes-vview .mes-vspeed__g{display:none}" +
            ".mes-vspeed.mes-vspeed--fill .mes-vview .mes-vfill-b{border-color:#60a5fa;color:#93c5fd}" +
            ".video-embed.mes-vfill-yt .mes-vfill-x{display:none!important}" +
            ".mes-vview button{white-space:nowrap;flex:0 0 auto}" +
            ".mes-vview .mes-vfill-b{border:1px solid #2563eb;border-radius:999px;color:#1d4ed8;padding:0 .85em;height:2.1em;font-weight:700}" +
            "body.dark .mes-vview .mes-vspeed__g button+button,body.dark-mode .mes-vview .mes-vspeed__g button+button{border-color:#3a4252}" +
            "body.dark .mes-vview .mes-vfill-b,body.dark-mode .mes-vview .mes-vfill-b{border-color:#60a5fa;color:#93c5fd}" +
            ".video-embed.mes-vtheatre{left:0;width:100vw;max-width:100vw;margin-left:calc(50% - 50vw);margin-right:calc(50% - 50vw);padding-top:0;height:min(85vh,56.25vw);border-radius:0;background:#000}" +
            ".video-embed.mes-vtheatre video{object-fit:contain}" +
            ".video-embed.mes-vfill{position:fixed!important;inset:0!important;z-index:2147483000!important;width:100vw!important;max-width:none!important;height:100vh!important;height:100dvh!important;padding:0!important;margin:0!important;border-radius:0!important;background:#000!important;transition:none!important;left:0!important}" +
            ".video-embed.mes-vfill video,.video-embed.mes-vfill iframe{object-fit:contain}" +
            ".mes-vfill-x{display:none}" +
            ".video-embed.mes-vfill .mes-vfill-x{display:inline-flex;align-items:center;position:absolute;top:10px;left:10px;z-index:5;all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:.35em;cursor:pointer;padding:.45em .9em;border-radius:999px;background:rgba(15,23,42,.82);color:#fff;font:600 14px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;position:absolute;top:10px;left:10px;z-index:5}" +
            "html.mes-vfill-on,html.mes-vfill-on body{overflow:hidden!important}" +
            ".mes-vctl{display:flex;flex-wrap:wrap;align-items:center;gap:.35em .55em;margin:-.9em 0 1em;padding:.4em .6em;background:#0f141b;color:#e6e9ef;border-radius:0 0 6px 6px;font:14px/1.2 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
            ".mes-vctl[hidden]{display:none}" +
            ".mes-vctl button{all:unset;box-sizing:border-box;cursor:pointer;min-width:2.1em;height:2.1em;padding:0 .45em;border-radius:6px;text-align:center;color:#e6e9ef;font:inherit;font-weight:600;white-space:nowrap;line-height:2.1em;-webkit-tap-highlight-color:transparent}" +
            ".mes-vctl button:hover{background:#273042}.mes-vctl button:focus-visible{outline:2px solid #60a5fa}" +
            ".mes-vctl button[hidden]{display:none}.mes-vctl button[aria-pressed=true]{background:#2563eb}" +
            ".mes-vctl__t{font-variant-numeric:tabular-nums;font-size:.92em;opacity:.9;white-space:nowrap}" +
            ".mes-vctl input[type=range]{accent-color:#3b82f6;cursor:pointer;height:1.6em;margin:0}" +
            ".mes-vctl__seek{flex:1 1 12em;min-width:8em}" +
            ".mes-vctl__vol{width:5.5em}" +
            ".mes-vctl__z{display:inline-flex;align-items:center;border:1px solid #334155;border-radius:999px;overflow:hidden}" +
            ".mes-vctl__z button{border-radius:0}.mes-vctl__zv{font-variant-numeric:tabular-nums;font-size:.9em}" +
            ".mes-vctl__nat{font-weight:500!important;opacity:.75;font-size:.85em}" +
            ".video-embed.mes-vzoomed video{cursor:grab}.video-embed.mes-vzoomed:active video{cursor:grabbing}" +
            ".video-embed:focus{outline:none}.video-embed:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}" +
            "@media (max-width:560px){.mes-vctl__vol,.mes-vctl__nat{display:none}}" +
            ".video-embed.mes-vfill.mes-vfill-own{height:calc(100vh - 48px)!important;height:calc(100dvh - 48px)!important}" +
            ".mes-vctl.mes-vctl--fill{position:fixed;left:0;right:0;bottom:0;margin:0;border-radius:0;z-index:2147483001;min-height:48px}" +
            "html.mes-vfill-on ins.adsbygoogle[data-anchor-status],html.mes-vfill-on .google-auto-placed,html.mes-vfill-on #compact-nav{display:none!important}";
        document.head.appendChild(s);
    }

    /* One row under the player: the 3Speak/YouTube bar (speak-fallback.js) on the left, Speed on the right. Both scripts call it, so the load order doesn't matter. */
    function joinRow(box) {
        var s = box.__mesvsBar && box.__mesvsBar.bar, f = box.__mesSpfbBar;
        if (s && f && f.parentNode !== s) { s.insertBefore(f, s.firstChild); s.classList.add("has-spfb"); }
    }
    function attach(box) {
        if (box.__mesvsBar) return;
        var bar = document.createElement("div");
        bar.className = "mes-vspeed"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Video speed");
        bar.innerHTML = '<span class="mes-vspeed__lab">Speed</span><span class="mes-vspeed__g">' +
            '<button type="button" aria-label="Slower">−</button>' +
            '<button type="button" class="mes-vspeed__v" aria-label="Normal speed">1.00×</button>' +
            '<button type="button" aria-label="Faster">+</button></span>';
        var bs = bar.querySelectorAll("button");
        var b = { box: box, bar: bar, slower: bs[0], val: bs[1], faster: bs[2], p: null };
        box.__mesvsBar = b;
        viewCtl(box, bar);
        box.parentNode.insertBefore(bar, box.nextSibling);
        joinRow(box);
        holdRepeat(b.slower, function () { step(b, -1); });
        holdRepeat(b.faster, function () { step(b, 1); });
        b.val.addEventListener("click", function () { setRate(1); });
        bars.push(b);
        apply(b);
        // the 3Speak player swaps itself for the YouTube embed when it fails: re-bind
        new MutationObserver(function () { var p = player(box); if ((p && p.el) !== (b.p && b.p.el)) apply(b); else link(b); }).observe(box, { childList: true, subtree: true });
    }

    // YouTube answers with infoDelivery: put our speed back when it plays at another one (it starts at 1× after a fresh load)
    window.addEventListener("message", function (e) {
        if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(e.origin)) return;
        var d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch (x) { return; }
        if (!d || !d.info) return;
        bars.forEach(function (b) {
            if (!b.p || b.p.kind !== "yt" || b.p.el.contentWindow !== e.source) return;
            var want = Math.min(YTMAX, rate);
            if (d.info.playerState === 1 && typeof d.info.playbackRate === "number" && Math.abs(d.info.playbackRate - want) > 0.001) ytRate(b.p.el);
        });
    });

    function scan() {
        css();
        [].forEach.call(document.querySelectorAll(".video-embed"), attach);
    }
    window.MESVideoSpeed = { scan: scan, set: setRate, get: function () { return rate; } };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
