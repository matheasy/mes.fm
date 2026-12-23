/* speak-fallback.js (2026-11-30): faster 3Speak -> YouTube fallback on every mirror page with a 3Speak player.
   Loaded by site-search.js on pages with a <video> inside .video-embed. Each page still runs its own player script
   (3Speak manifest via hls.js, its own YouTube swap on hard errors); this only adds:
   - a slim bar under the player: "3Speak slow or not loading? Watch on YouTube instead" + "Always use YouTube";
   - automatic switch when 3Speak is slow: nothing loaded 6 s after page load, play pressed but no picture after 5 s,
     a stall over 7 s while playing, or a media error. A pressed play keeps playing on YouTube from the same second;
   - a remembered choice (localStorage mes-vidpref = "yt"): later pages show YouTube at once, with "Back to 3Speak".
   The YouTube id comes from the page itself: its script's YT_ID, else the nearest YouTube link after the player, else the page script's embed URL. */
(function () {
    "use strict";
    if (window.MESSpeakFallback) return;
    var KEY = "mes-vidpref", LOAD_MS = 6000, PLAY_MS = 5000, STALL_MS = 7000;
    var ID_RE = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?(?:[^"'\s<>]*&)?v=|shorts\/|live\/))([\w-]{11})/;
    function pref() { try { return localStorage.getItem(KEY) === "yt"; } catch (e) { return false; } }
    function setPref(on) { try { if (on) localStorage.setItem(KEY, "yt"); else localStorage.removeItem(KEY); } catch (e) {} }

    function scriptText() {
        return [].map.call(document.querySelectorAll("script:not([src])"), function (s) { return s.textContent; }).join("\n");
    }
    function is3Speak(box, scripts) {
        if (box.querySelector('a[href*="3speak.tv"]')) return true;
        var v = box.querySelector("video");
        if (v && /3speak/i.test((v.getAttribute("poster") || "") + (v.getAttribute("src") || ""))) return true;
        return /3speak/i.test(scripts);
    }
    /* YouTube id for one player: links between this embed and the next one, else the page script (one-player pages), else the article. */
    function ytIdFor(box, boxes, scripts) {
        var vv = box.querySelector("video"), d = box.getAttribute("data-yt") || (vv && vv.getAttribute("data-yt"));
        if (d && /^[\w-]{11}$/.test(d)) return d;
        /* one-player mirrors name their own video (YT_ID = '...'): it wins over links, whose first one can be a source clip */
        if (boxes.length === 1) { var own = /\bYT_ID\s*=\s*['"]([\w-]{11})['"]/.exec(scripts); if (own) return own[1]; }
        var next = boxes[boxes.indexOf(box) + 1] || null;
        var links = document.querySelectorAll("a[href]");
        for (var i = 0; i < links.length; i++) {
            var a = links[i];
            if (!(box.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (next && (next.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
            var m = ID_RE.exec(a.getAttribute("href")); if (m) return m[1];
        }
        if (boxes.length === 1) { var s = ID_RE.exec(scripts); if (s) return s[1]; }
        var art = box.closest("article") || document;
        var all = art.querySelectorAll("a[href]");
        for (var j = 0; j < all.length; j++) { var n = ID_RE.exec(all[j].getAttribute("href")); if (n) return n[1]; }
        return "";
    }

    function css() {
        if (document.getElementById("mes-spfb-css")) return;
        var st = document.createElement("style"); st.id = "mes-spfb-css";
        st.textContent = ".mes-spfb{display:flex;flex-wrap:wrap;align-items:center;gap:.35em .8em;margin:.45em 0 .2em;font-size:.88em;line-height:1.4;color:#555}" +
            ".mes-spfb button{font:inherit;cursor:pointer;border:1px solid #c4302b;background:transparent;color:#b3261e;border-radius:999px;padding:.25em .9em;font-weight:600}" +
            ".mes-spfb button:hover,.mes-spfb button:focus-visible{background:#c4302b;color:#fff}" +
            ".mes-spfb .mes-spfb-alt{border:0;padding:.25em .2em;font-weight:400;color:#1a5fb4;text-decoration:underline;background:none}" +
            ".mes-spfb .mes-spfb-alt:hover,.mes-spfb .mes-spfb-alt:focus-visible{background:none;color:#0b3d7a}" +
            ".mes-spfb.is-hot{color:#8a1c14;font-weight:600}.mes-spfb.is-hot button:not(.mes-spfb-alt){background:#c4302b;color:#fff}" +
            "body.dark-mode .mes-spfb,body.dark .mes-spfb{color:#bbb}" +
            "body.dark-mode .mes-spfb button,body.dark .mes-spfb button{border-color:#ff6b61;color:#ff8a80}" +
            "body.dark-mode .mes-spfb button:hover,body.dark .mes-spfb button:hover{background:#c4302b;color:#fff}" +
            "body.dark-mode .mes-spfb .mes-spfb-alt,body.dark .mes-spfb .mes-spfb-alt{color:#8ab4f8}" +
            "body.dark-mode .mes-spfb.is-hot,body.dark .mes-spfb.is-hot{color:#ffb4ab}" +
            ".mes-vspeed.has-spfb{flex-wrap:nowrap}.mes-vspeed .mes-spfb{margin:0 auto 0 0;font-size:1em;flex:0 1 auto;min-width:0}.mes-vspeed.has-spfb .mes-vspeed__g,.mes-vspeed.has-spfb .mes-vspeed__lab{flex:none;white-space:nowrap}@media (max-width:560px){.mes-vspeed.has-spfb{flex-wrap:wrap;row-gap:.45em}.mes-vspeed.has-spfb .mes-spfb{flex:1 1 100%}}";
        document.head.appendChild(st);
    }

    /* One row under the player: the 3Speak/YouTube bar (speak-fallback.js) on the left, Speed on the right. Both scripts call it, so the load order doesn't matter. */
    function joinRow(box) {
        var s = box.__mesvsBar && box.__mesvsBar.bar, f = box.__mesSpfbBar;
        if (s && f && f.parentNode !== s) { s.insertBefore(f, s.firstChild); s.classList.add("has-spfb"); }
    }
    function attach(box, id) {
        var video = box.querySelector("video");
        if (!video || box.__mesSpfb) return;
        box.__mesSpfb = true;
        var bar = document.createElement("div"); bar.className = "mes-spfb"; bar.setAttribute("role", "status");
        var msg = document.createElement("span");
        var go = document.createElement("button"); go.type = "button";
        var alt = document.createElement("button"); alt.type = "button"; alt.className = "mes-spfb-alt";
        bar.appendChild(msg); bar.appendChild(go); bar.appendChild(alt);
        box.parentNode.insertBefore(bar, box.nextSibling);
        box.__mesSpfbBar = bar; joinRow(box);
        var done = false, wantPlay = false, timers = {};
        function clear(k) { if (timers[k]) { clearTimeout(timers[k]); timers[k] = 0; } }
        function later(k, ms, fn) { clear(k); timers[k] = setTimeout(fn, ms); }

        function idle() {
            bar.classList.remove("is-hot");
            msg.textContent = "3Speak slow or not loading?";
            go.textContent = "▶ Watch on YouTube instead";
            alt.textContent = "Always use YouTube"; alt.hidden = false;
        }
        function onYouTube(why) {
            bar.classList.toggle("is-hot", !!why);
            msg.textContent = why || "Playing the YouTube copy.";
            go.textContent = "Try 3Speak again";
            alt.textContent = pref() ? "Stop always using YouTube" : "Always use YouTube";
        }
        function swap(why, autoplay) {
            if (done) return;
            var v = box.querySelector("video");
            if (!v || !v.isConnected) return; /* the page's own script already switched */
            done = true; Object.keys(timers).forEach(clear);
            var start = Math.floor(v.currentTime || 0);
            try { v.pause(); } catch (e) {}
            var f = document.createElement("iframe");
            f.src = "https://www.youtube-nocookie.com/embed/" + id + "?rel=0" + (autoplay ? "&autoplay=1" : "") + (start > 2 ? "&start=" + start : "");
            f.title = "YouTube video player";
            f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
            f.allowFullscreen = true;
            f.style.cssText = "width:100%;aspect-ratio:16/9;border:0;display:block";
            box.__mesSpfbVideo = v;
            v.replaceWith(f);
            try { if (box.__mesSpfbHls) box.__mesSpfbHls.destroy(); v.removeAttribute("src"); v.load(); } catch (e) {}
            onYouTube(why);
        }
        /* The page's hls.js instance was cut off when the video left the page, so reload for a clean 3Speak start. */
        function back() { setPref(false); location.reload(); }

        go.addEventListener("click", function () { if (done) back(); else swap("", true); });
        alt.addEventListener("click", function () {
            if (pref()) { setPref(false); alt.textContent = "Always use YouTube"; return; }
            setPref(true);
            if (!done) swap("", wantPlay); else alt.textContent = "Stop always using YouTube";
        });

        if (pref()) { swap("Showing YouTube because you chose “Always use YouTube”.", false); return; }
        idle();

        function hot(t) { if (!done) { bar.classList.add("is-hot"); msg.textContent = t; } }
        /* 1. Nothing loaded a while after page load: 3Speak did not answer. */
        later("load", LOAD_MS, function () {
            if (video.readyState === 0 && !wantPlay && !document.hidden) swap("3Speak didn’t load, so this is the YouTube copy.", false);
            else if (video.readyState === 0) hot("3Speak is still loading…");
        });
        /* 2. Play pressed but no picture. */
        video.addEventListener("play", function () {
            wantPlay = true; clear("load");
            later("play", PLAY_MS, function () { if (video.readyState < 3 || video.paused) swap("3Speak was slow to start, so it switched to YouTube.", true); });
            hot("Starting 3Speak…");
        });
        video.addEventListener("playing", function () { clear("play"); clear("stall"); if (!done) idle(); });
        /* 3. Stalls while playing. */
        video.addEventListener("waiting", function () {
            if (!wantPlay || done) return;
            hot("3Speak is buffering…");
            later("stall", STALL_MS, function () { if (video.readyState < 3) swap("3Speak kept buffering, so it switched to YouTube (same spot).", true); });
        });
        video.addEventListener("canplay", function () { clear("stall"); if (!done && !wantPlay) idle(); });
        video.addEventListener("loadedmetadata", function () { clear("load"); });
        /* 4. Media error. New Chrome answers "maybe" to native HLS, so the page scripts set video.src to the 3Speak manifest
           directly; where the browser then fails, retry once with hls.js (already on the page) before going to YouTube. */
        var triedHls = false;
        function isHlsSrc(u) { return /m3u8|3speak\.tv\/hls/i.test(u || ""); }
        function useHls(src) {
            if (triedHls || done || !(window.Hls && Hls.isSupported())) return false;
            triedHls = true;
            try {
                video.removeAttribute("src"); video.load();
                var h = new Hls(); box.__mesSpfbHls = h;
                h.on(Hls.Events.ERROR, function (ev, d) { if (d && d.fatal) swap("3Speak couldn\u2019t play this, so it switched to YouTube.", wantPlay); });
                h.loadSource(src); h.attachMedia(video);
                if (wantPlay) video.play().catch(function () {});
                return true;
            } catch (e) { return false; }
        }
        /* The page set the manifest as a plain src (native HLS, because new Chrome answers "maybe"). Where MediaSource exists,
           hls.js is the reliable way (native HLS hangs or errors in some Chromium builds), so move it over at once. */
        function checkNative() {
            var src = video.getAttribute("src") || "";
            if (isHlsSrc(src) && window.MediaSource) useHls(src);
        }
        video.addEventListener("loadstart", checkNative);
        checkNative();
        function onErr() {
            if (done) return;
            var src = video.getAttribute("src") || video.currentSrc || "";
            if (isHlsSrc(src) && useHls(src)) return;
            swap("3Speak couldn\u2019t play this, so it switched to YouTube.", wantPlay);
        }
        video.addEventListener("error", onErr);
        if (video.error) onErr();
        /* The page's own fallback may replace the video first: then just show the YouTube state. */
        new MutationObserver(function () {
            if (!done && !box.querySelector("video") && box.querySelector("iframe")) { done = true; Object.keys(timers).forEach(clear); onYouTube("Playing the YouTube copy."); }
        }).observe(box, { childList: true, subtree: true });
    }

    /* No YouTube copy known for this player: still move a native-HLS src over to hls.js (new Chrome answers "maybe"
       to native HLS, then never loads it), so the 3Speak video at least plays. */
    function hlsOnly(box) {
        var video = box.querySelector("video");
        if (!video || box.__mesSpfb) return;
        box.__mesSpfb = true;
        var tried = false;
        function go() {
            var src = video.getAttribute("src") || "";
            if (tried || !/m3u8|3speak\.tv\/hls/i.test(src) || !window.MediaSource || !(window.Hls && Hls.isSupported())) return;
            tried = true;
            try { video.removeAttribute("src"); video.load(); var h = new Hls(); h.loadSource(src); h.attachMedia(video); } catch (e) {}
        }
        video.addEventListener("loadstart", go);
        go();
    }

    function scan() {
        var boxes = [].slice.call(document.querySelectorAll(".video-embed")).filter(function (b) { return b.querySelector("video"); });
        if (!boxes.length) return;
        var scripts = scriptText();
        css();
        boxes.forEach(function (box) {
            if (!is3Speak(box, scripts)) return;
            var id = ytIdFor(box, boxes, scripts);
            if (id) attach(box, id); else hlsOnly(box);
        });
    }
    window.MESSpeakFallback = { scan: scan };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
