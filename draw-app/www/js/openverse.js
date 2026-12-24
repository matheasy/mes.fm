/* MESOpenverse: search Openverse (api.openverse.org, WordPress.org's library of openly licensed pictures and sounds) from any MES page.
   Keyless and CORS-open. Anonymous limits (2026-11-28): 100 requests a minute and 1,000 a day per address, at most 20 results a page
   and 240 results per search; a 429 answer means "wait". Results carry the creator, licence and a ready attribution sentence.

   MESOpenverse.search(kind, q, opt) -> Promise<{items, page, pages, count}>
       kind: "image" | "audio" | "music" | "sound" (music = Jamendo music category, sound = Freesound)
       opt: {page, size (<= 20), lic: "edit" (default: ok with ads AND ok to change: CC0, PD, BY, BY-SA) | "commercial" | "all",
             len ("shortest"|"short"|"medium"|"long", audio), signal, fetch (for tests)}
   MESOpenverse.item(raw, kind)  -> a tidy result (null when it has no usable https file)
   MESOpenverse.attribution(it)  -> the "Credit:" sentence ("Title" by Creator (CC BY 4.0, licence link) source page)
   MESOpenverse.fetchFile(it, opt) -> Promise<File> (the file itself; pictures fall back to /api/image-fetch, then the Openverse thumbnail)
   MESOpenverse.panel(el, opt)   -> a ready search panel: opt {kinds: ["image"] | ["audio"] | ["music","sound"], onAdd(file, it) -> Promise,
       T (translate), key (localStorage key for the last search + credits), addLabel, accent}
   Works in node for search / item / attribution (pass opt.fetch). */
(function (root) {
  "use strict";
  var API = "https://api.openverse.org/v1/";
  var LICS = { edit: "cc0,pdm,by,by-sa", commercial: "", all: "" };
  var OK_EDIT = ["cc0", "pdm", "by", "by-sa"];
  var STRINGS = ["Search", "Searching…", "Nothing found. Try another word.", "Show more", "Add", "Adding…", "Added", "Listen", "Stop",
    "Licence", "Free to use and change, also on sites with ads", "Free to use on sites with ads (some do not allow changes)", "Any open licence (some do not allow ads or changes)",
    "Credit:", "Copy", "Copied", "Credits for what you added", "Copy all credits", "No credit needed", "Give credit",
    "Too many searches for now (Openverse allows about 100 a minute). Try again in a minute.", "Openverse did not answer. Try again in a moment.",
    "Could not download it. Open the source page instead.", "Pictures", "Music", "Sound effects", "Sounds", "Source page",
    "Free pictures and sounds from Openverse (WordPress.org). Check the licence before you publish."];

  function clean(s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n || 200); }
  function licName(lic, ver) {
    lic = String(lic || "").toLowerCase();
    if (lic === "cc0") return "CC0";
    if (lic === "pdm") return "Public domain";
    return "CC " + lic.toUpperCase() + (ver ? " " + ver : "");
  }
  function url(kind, q, opt) {
    opt = opt || {};
    var size = Math.max(1, Math.min(20, opt.size || 20)), p = Math.max(1, Math.min(12, opt.page || 1));
    var a = ["q=" + encodeURIComponent(clean(q, 200) || (kind === "image" ? "nature" : "background")), "page_size=" + size, "page=" + p, "mature=false"];
    var lic = opt.lic || "edit";
    if (lic === "edit") a.push("license=" + LICS.edit);
    else if (lic === "commercial") a.push("license_type=commercial");
    if (kind === "music") a.push("category=music");
    if (kind === "sound") a.push("source=freesound");
    if (kind !== "image" && opt.len) a.push("length=" + encodeURIComponent(opt.len));
    return API + (kind === "image" ? "images/" : "audio/") + "?" + a.join("&");
  }
  function item(r, kind) {
    if (!r || !r.url || !/^https:\/\//.test(r.url)) return null;
    var lic = String(r.license || "").toLowerCase(); if (!lic) return null;
    var it = {
      id: clean(r.id, 80), kind: kind === "image" ? "image" : "audio", title: clean(r.title || "Untitled", 120), creator: clean(r.creator, 120),
      creatorUrl: /^https?:\/\//.test(r.creator_url || "") ? r.creator_url : "", url: r.url, thumb: /^https:\/\//.test(r.thumbnail || "") ? r.thumbnail : "",
      license: lic, licenseVersion: clean(r.license_version, 10), licenseUrl: /^https?:\/\//.test(r.license_url || "") ? r.license_url : "",
      landing: /^https?:\/\//.test(r.foreign_landing_url || "") ? r.foreign_landing_url : "", source: clean(r.source || r.provider, 40),
      w: +r.width || 0, h: +r.height || 0, dur: r.duration ? r.duration / 1000 : 0, filetype: clean(r.filetype, 10).toLowerCase(),
      text: clean(r.attribution, 600)
    };
    it.licName = licName(lic, it.licenseVersion);
    it.needsCredit = lic !== "cc0" && lic !== "pdm";
    it.canEdit = OK_EDIT.indexOf(lic) >= 0;
    it.credit = attribution(it);
    return it;
  }
  function attribution(it) {
    if (!it) return "";
    return "“" + it.title + "”" + (it.creator ? " by " + it.creator : "") + " (" + (it.licName || licName(it.license, it.licenseVersion)) +
      (it.licenseUrl ? ", " + it.licenseUrl : "") + ")" + (it.landing ? " " + it.landing : "") + ", via Openverse";
  }
  function search(kind, q, opt) {
    opt = opt || {};
    var f = opt.fetch || (typeof fetch !== "undefined" ? fetch.bind(root) : null);
    if (!f) return Promise.reject(new Error("No fetch"));
    var u = url(kind, q, opt);
    return f(u, { signal: opt.signal, headers: { Accept: "application/json" } }).then(function (r) {
      if (r.status === 429) { var e = new Error("rate"); e.code = 429; throw e; }
      if (!r.ok) { var e2 = new Error("http " + r.status); e2.code = r.status; throw e2; }
      return r.json();
    }).then(function (j) {
      var items = (j.results || []).map(function (r) { return item(r, kind); }).filter(Boolean);
      return { items: items, page: j.page || opt.page || 1, pages: Math.min(j.page_count || 1, 12), count: j.result_count || items.length, url: u };
    });
  }
  function fileName(it, type) {
    var ext = /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : /gif/.test(type) ? "gif" : /svg/.test(type) ? "svg" : /jpe?g/.test(type) ? "jpg" :
      /ogg/.test(type) ? "ogg" : /wav/.test(type) ? "wav" : /flac/.test(type) ? "flac" : /mpeg|mp3/.test(type) ? "mp3" : (it.filetype || (it.kind === "image" ? "jpg" : "mp3"));
    return (it.title + (it.creator ? " - " + it.creator : "")).replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").slice(0, 90) + "." + ext;
  }
  function fetchFile(it, opt) {
    opt = opt || {};
    var f = opt.fetch || fetch.bind(root), tries = [it.url];
    if (it.kind === "image") { tries.push("https://mes.fm/api/image-fetch?url=" + encodeURIComponent(it.url)); if (it.thumb) tries.push(it.thumb); }
    var i = 0;
    function next(err) {
      if (i >= tries.length) return Promise.reject(err || new Error("download"));
      var u = tries[i++];
      return f(u, { signal: opt.signal }).then(function (r) {
        if (!r.ok) throw new Error("http " + r.status);
        return r.blob();
      }).then(function (b) {
        var type = b.type || "";
        if (it.kind === "image" ? !/^image\//.test(type) : !/^(audio|video)\/|octet-stream|ogg/.test(type || "audio/")) throw new Error("type " + type);
        return new File([b], fileName(it, type), { type: type || (it.kind === "image" ? "image/jpeg" : "audio/mpeg") });
      }).catch(function (e) { if (opt.signal && opt.signal.aborted) throw e; return next(e); });
    }
    return next();
  }

  /* ---------- the ready-made panel ---------- */
  var CSS = ".mov{display:flex;flex-direction:column;gap:8px;min-width:0}.mov *{box-sizing:border-box}" +
    ".mov-kinds,.mov-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.mov-form{display:flex;gap:6px}.mov-form input{flex:1;min-width:0}" +
    ".mov input,.mov select{font:inherit;color:inherit;background:rgba(127,127,127,.12);border:1px solid rgba(127,127,127,.4);border-radius:6px;padding:6px 8px}" +
    ".mov select option{color:#111;background:#fff}.mov .mov-lic-s{flex:1 1 12em;min-width:0;max-width:100%;text-overflow:ellipsis}" +
    ".mov-b{font:inherit;font-size:.92em;color:inherit;background:rgba(127,127,127,.16);border:1px solid rgba(127,127,127,.4);border-radius:6px;padding:5px 10px;cursor:pointer;line-height:1.2}" +
    ".mov-b:hover{background:rgba(127,127,127,.28)}.mov-b[aria-pressed=true],.mov-b.is-p{background:var(--mov-acc,#2563eb);border-color:var(--mov-acc,#2563eb);color:#fff}" +
    ".mov-b:disabled{opacity:.6;cursor:default}.mov-sub{font-size:.85em;opacity:.8;margin:0}.mov-sub a{color:inherit}" +
    ".mov-list{display:flex;flex-direction:column;gap:6px}.mov-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}" +
    ".mov-r{display:flex;gap:8px;align-items:center;border:1px solid rgba(127,127,127,.3);border-radius:8px;padding:6px}" +
    ".mov-rt{flex:1;min-width:0;display:flex;flex-direction:column}.mov-rt b,.mov-c b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.92em}" +
    ".mov-rt small,.mov-c small{opacity:.78;font-size:.8em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".mov-c{display:flex;flex-direction:column;gap:3px;border:1px solid rgba(127,127,127,.3);border-radius:8px;padding:5px;min-width:0}" +
    ".mov-c img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:5px;background:rgba(127,127,127,.2);display:block;cursor:grab}" +
    ".mov-lic{font-size:.75em;border:1px solid rgba(127,127,127,.5);border-radius:10px;padding:1px 6px;white-space:nowrap}" +
    ".mov-cred{border:1px solid rgba(127,127,127,.35);border-radius:8px;padding:6px 8px;font-size:.85em}.mov-cred textarea{width:100%;font:inherit;font-size:.92em;color:inherit;background:rgba(127,127,127,.1);border:1px solid rgba(127,127,127,.35);border-radius:6px;resize:vertical}";
  function injectCss() {
    if (typeof document === "undefined" || document.getElementById("mov-css")) return;
    var s = document.createElement("style"); s.id = "mov-css"; s.textContent = CSS; document.head.appendChild(s);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function panel(el, opt) {
    opt = opt || {}; injectCss();
    var T = opt.T || function (s) { return s; }, kinds = opt.kinds || ["image"], key = opt.key || "mes-openverse";
    var S = { kind: kinds[0], q: "", lic: "edit", credits: [] };
    try { var sv = JSON.parse(localStorage.getItem(key) || "{}"); if (kinds.indexOf(sv.kind) >= 0) S.kind = sv.kind; if (sv.q) S.q = sv.q; if (LICS.hasOwnProperty(sv.lic)) S.lic = sv.lic; if (Array.isArray(sv.credits)) S.credits = sv.credits.slice(-200); } catch (x) { /* ignore */ }
    function keep() { try { localStorage.setItem(key, JSON.stringify(S)); } catch (x) { /* ignore */ } }
    var KN = { image: T("Pictures"), audio: T("Sounds"), music: T("Music"), sound: T("Sound effects") };
    el.classList.add("mov"); if (opt.accent) el.style.setProperty("--mov-acc", opt.accent);
    el.innerHTML = (kinds.length > 1 ? '<div class="mov-kinds" role="group">' + kinds.map(function (k) { return '<button type="button" class="mov-b" data-k="' + k + '">' + esc(KN[k] || k) + "</button>"; }).join("") + "</div>" : "") +
      '<form class="mov-form"><input type="search" class="mov-q" autocomplete="off" aria-label="' + esc(T("Search")) + '" placeholder="' + esc(T("Search")) + '…"><button type="submit" class="mov-b is-p">' + esc(T("Search")) + "</button></form>" +
      '<label class="mov-row"><span class="mov-sub">' + esc(T("Licence")) + '</span><select class="mov-lic-s"><option value="edit">' + esc(T("Free to use and change, also on sites with ads")) + '</option><option value="commercial">' + esc(T("Free to use on sites with ads (some do not allow changes)")) + '</option><option value="all">' + esc(T("Any open licence (some do not allow ads or changes)")) + "</option></select></label>" +
      '<div class="mov-res" aria-live="polite"></div><button type="button" class="mov-b mov-more" hidden>' + esc(T("Show more")) + "</button>" +
      '<details class="mov-cred"' + (S.credits.length ? "" : " hidden") + '><summary>' + esc(T("Credits for what you added")) + ' <span class="mov-cn"></span></summary><textarea rows="4" readonly></textarea><button type="button" class="mov-b mov-ccopy">' + esc(T("Copy all credits")) + "</button></details>" +
      '<p class="mov-sub">' + esc(T("Free pictures and sounds from Openverse (WordPress.org). Check the licence before you publish.")).replace("Openverse", '<a href="https://openverse.org" target="_blank" rel="noopener">Openverse</a>') + "</p>";
    var $ = function (s) { return el.querySelector(s); }, res = $(".mov-res"), more = $(".mov-more"), q = $(".mov-q"), licS = $(".mov-lic-s");
    q.value = S.q; licS.value = S.lic;
    var page = 1, tok = 0, items = {}, audio = null;
    function syncKinds() { el.querySelectorAll("[data-k]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-k") === S.kind)); }); }
    function credits() {
      var d = $(".mov-cred"); d.hidden = !S.credits.length; $(".mov-cn").textContent = S.credits.length ? "(" + S.credits.length + ")" : "";
      d.querySelector("textarea").value = S.credits.map(function (c) { return c.text; }).join("\n");
    }
    function stop() { if (audio) { audio.pause(); audio = null; } el.querySelectorAll(".mov-play").forEach(function (b) { b.innerHTML = "&#9654;"; b.setAttribute("aria-label", T("Listen")); }); }
    function dur(s) { s = Math.round(s || 0); return s ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : ""; }
    function licPill(it) { return '<span class="mov-lic" title="' + esc(it.needsCredit ? T("Give credit") : T("No credit needed")) + '">' + esc(it.licName) + "</span>"; }
    function row(it) {
      if (it.kind === "image") return '<div class="mov-c" data-id="' + esc(it.id) + '"><img loading="lazy" draggable="true" alt="' + esc(it.title) + '" src="' + esc(it.thumb || it.url) + '"><b title="' + esc(it.title) + '">' + esc(it.title) + '</b><small title="' + esc(it.creator) + '">' + esc([it.creator, it.source].filter(Boolean).join(" · ")) + '</small><div class="mov-row">' + licPill(it) + '<button type="button" class="mov-b is-p mov-add">+ ' + esc(opt.addLabel || T("Add")) + '</button></div><small><a class="mov-src" href="' + esc(it.landing || it.url) + '" target="_blank" rel="noopener">' + esc(T("Source page")) + "</a></small></div>";
      return '<div class="mov-r" data-id="' + esc(it.id) + '"><button type="button" class="mov-b mov-play" aria-label="' + esc(T("Listen")) + '">&#9654;</button><span class="mov-rt"><b title="' + esc(it.title) + '">' + esc(it.title) + "</b><small>" + esc([it.creator, dur(it.dur), it.source].filter(Boolean).join(" · ")) + "</small></span>" + licPill(it) + '<button type="button" class="mov-b is-p mov-add">+ ' + esc(opt.addLabel || T("Add")) + "</button></div>";
    }
    function go(isMore) {
      var t = ++tok; page = isMore ? page + 1 : 1; more.hidden = true;
      if (!isMore) { stop(); items = {}; res.innerHTML = '<p class="mov-sub">' + esc(T("Searching…")) + "</p>"; }
      search(S.kind, S.q, { page: page, lic: S.lic }).then(function (r) {
        if (t !== tok) return;
        r.items.forEach(function (it) { items[it.id] = it; });
        var html = r.items.map(row).join("");
        if (!isMore) res.innerHTML = r.items.length ? '<div class="' + (S.kind === "image" ? "mov-grid" : "mov-list") + '"></div>' : '<p class="mov-sub">' + esc(T("Nothing found. Try another word.")) + "</p>";
        var box = res.firstElementChild; if (box && r.items.length) box.insertAdjacentHTML("beforeend", html);
        more.hidden = !(r.pages > page);
      }).catch(function (e) {
        if (t !== tok) return;
        if (!isMore) res.innerHTML = "";
        res.insertAdjacentHTML("beforeend", '<p class="mov-sub">' + esc(e && e.code === 429 ? T("Too many searches for now (Openverse allows about 100 a minute). Try again in a minute.") : T("Openverse did not answer. Try again in a moment.")) + "</p>");
      });
    }
    function add(it, btn) {
      btn.disabled = true; btn.textContent = T("Adding…");
      fetchFile(it).then(function (file) { return Promise.resolve(opt.onAdd && opt.onAdd(file, it)); }).then(function (ok) {
        if (ok === false) { btn.disabled = false; btn.textContent = "+ " + (opt.addLabel || T("Add")); return; }
        btn.textContent = "✓ " + T("Added"); setTimeout(function () { btn.disabled = false; btn.textContent = "+ " + (opt.addLabel || T("Add")); }, 2500);
        if (it.needsCredit && !S.credits.some(function (c) { return c.id === it.id; })) { S.credits.push({ id: it.id, text: it.credit }); keep(); credits(); }
      }).catch(function () { btn.disabled = false; btn.textContent = "+ " + (opt.addLabel || T("Add")); if (opt.toast) opt.toast(T("Could not download it. Open the source page instead.")); });
    }
    el.addEventListener("click", function (e) {
      var kb = e.target.closest("[data-k]"); if (kb) { if (kb.getAttribute("data-k") !== S.kind) { S.kind = kb.getAttribute("data-k"); keep(); syncKinds(); go(); } return; }
      var card = e.target.closest("[data-id]"), it = card && items[card.getAttribute("data-id")];
      if (it && e.target.closest(".mov-add") && !e.target.closest(".mov-add").disabled) { add(it, e.target.closest(".mov-add")); return; }
      var pb = it && e.target.closest(".mov-play");
      if (pb) {
        if (audio && audio.__id === it.id) { stop(); return; }
        stop(); audio = new Audio(it.url); audio.__id = it.id; audio.volume = 0.8; audio.onended = stop;
        audio.play().catch(stop); pb.innerHTML = "&#10074;&#10074;"; pb.setAttribute("aria-label", T("Stop"));
      }
    });
    el.addEventListener("dragstart", function (e) {
      var card = e.target.closest && e.target.closest("[data-id]"), it = card && items[card.getAttribute("data-id")]; if (!it) return;
      try { e.dataTransfer.setData("application/x-mes-openverse", JSON.stringify(it)); e.dataTransfer.setData("text/uri-list", it.url); e.dataTransfer.effectAllowed = "copy"; } catch (x) { /* ignore */ }
    });
    $(".mov-form").addEventListener("submit", function (e) { e.preventDefault(); S.q = q.value.trim(); keep(); go(); });
    licS.onchange = function () { S.lic = licS.value; keep(); go(); };
    more.onclick = function () { go(true); };
    $(".mov-ccopy").onclick = function () {
      var t = $(".mov-cred textarea").value; if (!t) return;
      navigator.clipboard.writeText(t).then(function () { if (opt.toast) opt.toast(T("Copied")); }, function () { $(".mov-cred textarea").select(); });
    };
    syncKinds(); credits();
    var started = false;
    return {
      start: function () { if (!started) { started = true; go(); } },
      search: function (text) { started = true; S.q = text; q.value = text; keep(); go(); },
      items: function () { return items; }, stop: stop,
      credits: function () { return S.credits.slice(); }
    };
  }
  var api = { API: API, LICS: LICS, STRINGS: STRINGS, url: url, item: item, licName: licName, attribution: attribution, search: search, fetchFile: fetchFile, fileName: fileName, panel: panel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MESOpenverse = api;
})(typeof self !== "undefined" ? self : this);
