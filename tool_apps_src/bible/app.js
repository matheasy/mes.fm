/* MES Bible page (mes.fm/bible). Rules: lib.js (MESBible). Data: /bible/data (build_bible_data.py). AI on this device: ../ai/local.js
 * (window.AILocal + MESAI from the MES AI page's lib), MES AI = mes.fm/ai?q=. Settings / bookmarks / highlights / notes: localStorage
 * "mes-bible:v1". The app (bible-app/) sets window.MES_BIBLE_DATA to its bundled copy. Debug: window.MESBibleDebug. */
(function () {
  "use strict";
  var B = window.MESBible, root = document.getElementById("bb");
  if (!B || !root) return;
  var DATA = window.MES_BIBLE_DATA || "/bible/data/", DV = "1";
  var $ = function (id) { return document.getElementById(id); };
  var KEY = "mes-bible:v1";
  var S = { ver: "kjv", cmp: "", b: 42, c: 3, lines: false, hl: {}, bm: [], notes: {}, hist: [], ai: "", aim: "find", rate: 1, voice: "", gname: "", jname: "" };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || "null"); if (saved) for (var k in saved) S[k] = saved[k]; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  var isApp = !!window.Capacitor;
  var INDEX = null, BIBLES = {}, LOADING = {}, XR = {}, SEARCH = {};
  var sel = null;  // selected verses {b, c, v, v2}
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(msg) { var t = $("bb-toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 2600); }
  function getJSON(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status + " " + url); return r.json(); }); }
  function bible(v) {
    if (BIBLES[v]) return Promise.resolve(BIBLES[v]);
    if (!LOADING[v]) LOADING[v] = getJSON(DATA + v + ".json?v=" + DV).then(function (d) { BIBLES[v] = d; return d; }).catch(function (e) { LOADING[v] = null; throw e; });
    return LOADING[v];
  }
  function xrefBook(b) {
    if (XR[b]) return Promise.resolve(XR[b]);
    return getJSON(DATA + "x/" + b + ".json?v=" + DV).then(function (d) { XR[b] = d; return d; });
  }
  function vname(v) { var x = INDEX.versions.filter(function (y) { return y.id === v; })[0]; return x ? x.s : v.toUpperCase(); }
  function verseText(v, b, c, n) { var d = BIBLES[v]; return d && d[b] && d[b][c - 1] && d[b][c - 1][n - 1] || ""; }
  function html(text, stems, phrases, ver) {
    if (ver) {  // the name of God / Jesus: own span (small capitals, or the reader's chosen form with a tooltip)
      return B.nameParts(text, ver, S.gname, S.jname).map(function (p) { return p.k ? nameHtml(p, ver) : html(p.t, stems, phrases); }).join("");
    }
    return B.marks(text, stems || [], phrases || []).map(function (m) {
      var t = esc(m.t);
      if (m.hit) t = "<mark>" + t + "</mark>";
      return m.i ? "<i>" + t + "</i>" : t;
    }).join("");
  }
  function nameHtml(p, ver) {
    var on = p.k === "god" ? !!S.gname : !!S.jname, s = p.s, heb = /[\u0590-\u05ff]/.test(s), t;
    if (p.k === "god" && (!S.gname || S.gname === "lord") && /^[A-Z]{3,}$/.test(s)) t = esc(s[0]) + '<small>' + esc(s.slice(1)) + "</small>";
    else t = esc(s);
    var tip = p.k === "god" ? "The name of God, YHWH (the Tetragrammaton). " + vname(ver) + " prints it: " + p.w + (p.f === "s" ? " (the short form, Yah)" : "") :
      "Jesus = Yeshua, from Yehoshua: \u201cYHWH saves\u201d. " + vname(ver) + " prints: " + p.w;
    return '<span class="bb-nm' + (on ? " is-on" : "") + (p.k === "jesus" ? " bb-nm--j" : "") + '"' + (heb ? ' lang="he" dir="rtl"' : "") + ' title="' + esc(tip) + '">' + t + "</span>";
  }
  // a verse as shown (chosen names), without KJV's [ ] marks; say = the spoken form (for Listen)
  function vt(v, b, c, n, say) { return B.plain(B.nameText(verseText(v, b, c, n), v, S.gname, S.jname, say)); }
  function refOf(b, c, v, v2) { var r = { b: b, c: c, v: v }; if (v2 && v2 > v) r.v2 = v2; return r; }
  function rt(r) { return B.refText(r); }
  function esvUrl(r) { return "https://www.esv.org/" + encodeURIComponent(rt(r)).replace(/%20/g, "+") + "/"; }
  function bgUrl(r) { return "https://www.biblegateway.com/passage/?search=" + encodeURIComponent(rt(r)) + "&version=NIV"; }
  function shareUrl(params) {
    var base = isApp ? "https://mes.fm/bible" : location.origin + "/bible";
    var q = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]).replace(/%20/g, "+").replace(/%3A/g, ":"); }).join("&");
    return base + "?" + q;
  }
  function copy(text) {
    var done = function () { toast("Copied"); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) {} ta.remove(); }
  }
  function share(title, text, url) {
    if (window.MESAppShare) { MESAppShare({ title: title, text: text, url: url }).catch(function () {}); return; }
    if (navigator.share && (isApp || /Mobi|Android|iPhone|iPad/.test(navigator.userAgent))) { navigator.share({ title: title, text: text, url: url }).catch(function () {}); return; }
    copy(url); toast("Link copied");
  }

  // ---------- tabs ----------
  var TAB = "read";
  function showTab(t, focus) {
    TAB = t;
    root.querySelectorAll(".bb-tab").forEach(function (b) { var on = b.getAttribute("data-tab") === t; b.setAttribute("aria-selected", on ? "true" : "false"); b.classList.toggle("is-on", on); b.tabIndex = on ? 0 : -1; });
    ["read", "search", "topics", "ai", "saved"].forEach(function (x) { $("bb-p-" + x).hidden = x !== t; });
    if (t === "saved") renderSaved();
    if (t === "topics") renderTopics();
    if (focus) $("bb-t-" + t).focus();
  }
  root.querySelector(".bb-tabs").addEventListener("click", function (e) { var b = e.target.closest(".bb-tab"); if (b) { showTab(b.getAttribute("data-tab")); showPanelTop($("bb-p-" + TAB)); } });
  root.querySelector(".bb-tabs").addEventListener("keydown", function (e) {
    var tabs = ["read", "search", "topics", "ai", "saved"], i = tabs.indexOf(TAB);
    if (e.key === "ArrowRight") { e.preventDefault(); showTab(tabs[(i + 1) % tabs.length], true); }
    if (e.key === "ArrowLeft") { e.preventDefault(); showTab(tabs[(i + tabs.length - 1) % tabs.length], true); }
  });

  // ---------- selects ----------
  function fillVersions() {
    var vs = $("bb-ver"), cmp = $("bb-cmp");
    vs.innerHTML = INDEX.versions.map(function (v) { return '<option value="' + v.id + '">' + esc(v.s + " · " + v.n) + "</option>"; }).join("") +
      '<option value="esv">ESV · English Standard Version (opens esv.org)</option>';
    cmp.innerHTML = '<option value="">Off</option>' + INDEX.versions.map(function (v) { return '<option value="' + v.id + '">' + esc(v.s) + "</option>"; }).join("");
    if (!INDEX.versions.some(function (v) { return v.id === S.ver; })) S.ver = "kjv";
    vs.value = S.ver; cmp.value = S.cmp || "";
    verNote();
  }
  function verNote() { var v = INDEX.versions.filter(function (x) { return x.id === S.ver; })[0]; $("bb-vernote").textContent = v ? v.note : ""; }
  function opt(b, i) { return '<option value="' + i + '" data-search="' + esc(b.s + " " + (b.a || []).join(" ")) + '">' + esc(b.n) + "</option>"; }
  function fillBooks() {
    var bs = $("bb-book");
    bs.innerHTML = '<optgroup label="Old Testament">' + INDEX.books.slice(0, 39).map(function (b, i) { return opt(b, i); }).join("") +
      '</optgroup><optgroup label="New Testament">' + INDEX.books.slice(39).map(function (b, i) { return opt(b, i + 39); }).join("") + "</optgroup>";
    if (window.MESSelect) { try { MESSelect.enhance(bs, { placeholder: "Find a book…", noun: "books" }); } catch (e) {} }
  }
  function fillChapters() {
    var n = B.chapters(S.b), cs = $("bb-ch"), h = "";
    for (var i = 1; i <= n; i++) h += '<option value="' + i + '">' + (S.b === 18 ? "Psalm " : "Chapter ") + i + "</option>";
    cs.innerHTML = h; cs.value = S.c;
    if (window.MESSelect) { try { MESSelect.enhance(cs, { placeholder: "Chapter number…", noun: "chapters" }); } catch (e) {} }
  }
  $("bb-ver").addEventListener("change", function () {
    var v = this.value;
    if (v === "esv") { window.open(esvUrl(sel || { b: S.b, c: S.c }), "_blank", "noopener"); this.value = S.ver; return; }
    S.ver = v; save(); verNote(); if (!$("bb-names").hidden) nameNote();
    renderChapter();
    if (lastQuery) runSearch(lastQuery, true);
    if (sel) renderStudy();
  });
  $("bb-cmp").addEventListener("change", function () { S.cmp = this.value; save(); renderChapter(); });
  $("bb-book").addEventListener("change", function () { go(+this.value, 1); });
  $("bb-ch").addEventListener("change", function () { go(S.b, +this.value); });
  function step(d) {
    var b = S.b, c = S.c + d;
    if (c < 1) { if (b === 0) return; b--; c = B.chapters(b); }
    if (c > B.chapters(b)) { if (b === 65) return; b++; c = 1; }
    go(b, c);
  }
  ["bb-prev", "bb-prev2"].forEach(function (id) { $(id).addEventListener("click", function () { step(-1); }); });
  ["bb-next", "bb-next2"].forEach(function (id) { $(id).addEventListener("click", function () { step(1); }); });

  // ---------- reading ----------
  function go(b, c, v, v2, noScroll) {
    stopListen();
    S.b = b; S.c = c; save();
    $("bb-book").value = b;
    fillChapters();
    sel = v ? refOf(b, c, v, v2) : null;
    showTab("read");
    return renderChapter().then(function () {
      if (v) { renderStudy(); var el = root.querySelector('.bb-v[data-v="' + v + '"]'); if (el && !noScroll) el.scrollIntoView({ block: "center", behavior: "smooth" }); }
      else { $("bb-study").hidden = true; if (!noScroll) $("bb-p-read").scrollIntoView({ block: "start", behavior: "smooth" }); }
    });
  }
  function verseHtml(v, b, c, n) {
    var t = verseText(v, b, c, n);
    return t ? html(t, null, null, v) : '<span class="bb-missing">(not in this version)</span>';
  }
  function renderChapter() {
    var vers = [S.ver].concat(S.cmp && S.cmp !== S.ver ? [S.cmp] : []);
    $("bb-esvch").href = esvUrl({ b: S.b, c: S.c });
    return Promise.all(vers.map(bible)).then(function () {
      var bk = INDEX.books[S.b], nv = bk.v[S.c - 1], h = '<h2 class="bb-chhead">' + esc(bk.n === "Psalms" ? "Psalm " + S.c : bk.n + " " + S.c) +
        ' <span class="bb-chver">' + vers.map(vname).join(" · ") + "</span></h2>";
      var t = $("bb-text");
      t.classList.toggle("is-lines", !!S.lines); t.classList.toggle("is-cmp", vers.length > 1);
      if (vers.length > 1) {
        h += '<div class="bb-cmpgrid"><div class="bb-cmph">' + esc(vname(vers[0])) + '</div><div class="bb-cmph">' + esc(vname(vers[1])) + "</div>";
        for (var n = 1; n <= nv; n++) h += vspan(n, vers[0], true) + vspan(n, vers[1], true, true);
        h += "</div>";
      } else {
        h += '<p class="bb-para">';
        for (var m = 1; m <= nv; m++) h += vspan(m, vers[0]);
        h += "</p>";
      }
      t.innerHTML = h;
      paintMarks();
    }).catch(function (e) { $("bb-text").innerHTML = '<p class="bb-err">Could not load the Bible text (' + esc(e.message) + "). Check your connection and try again.</p>"; });
  }
  function vspan(n, v, cell, second) {
    var key = B.refKey(S.b, S.c, n);
    return '<span class="bb-v' + (cell ? " bb-cell" : "") + (second ? " bb-cell2" : "") + '" data-v="' + n + '" data-k="' + key + '" tabindex="0"><sup class="bb-vn">' + n + "</sup>" + verseHtml(v, S.b, S.c, n) +
      '<span class="bb-vmk" aria-hidden="true"></span></span> ';
  }
  function paintMarks() {
    root.querySelectorAll("#bb-text .bb-v").forEach(function (el) {
      var k = el.getAttribute("data-k"), n = +el.getAttribute("data-v");
      el.setAttribute("data-hl", S.hl[k] || "");
      el.classList.toggle("is-bm", S.bm.indexOf(k) >= 0);
      el.classList.toggle("has-note", !!S.notes[k]);
      el.classList.toggle("is-sel", !!(sel && sel.b === S.b && sel.c === S.c && n >= sel.v && n <= (sel.v2 || sel.v)));
      el.querySelector(".bb-vmk").textContent = (S.bm.indexOf(k) >= 0 ? "🔖︎" : "") + (S.notes[k] ? "✎" : "");
    });
  }
  $("bb-text").addEventListener("click", function (e) {
    var el = e.target.closest(".bb-v"); if (!el) return;
    var n = +el.getAttribute("data-v");
    if (e.shiftKey && sel && sel.b === S.b && sel.c === S.c) { var a = Math.min(sel.v, n), z = Math.max(sel.v2 || sel.v, n); sel = refOf(S.b, S.c, a, z); }
    else if (sel && sel.b === S.b && sel.c === S.c && sel.v === n && !sel.v2) { sel = null; $("bb-study").hidden = true; paintMarks(); return; }
    else sel = refOf(S.b, S.c, n);
    paintMarks(); renderStudy();
    if (window.matchMedia("(max-width: 999px)").matches) setTimeout(function () { $("bb-study").scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 30);
  });
  $("bb-text").addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("bb-v")) { e.preventDefault(); e.target.click(); } });
  $("bb-lines").addEventListener("click", function () { S.lines = !S.lines; save(); this.setAttribute("aria-pressed", S.lines); renderChapter(); });
  $("bb-copych").addEventListener("click", function () {
    var bk = INDEX.books[S.b], nv = bk.v[S.c - 1], out = [];
    for (var n = 1; n <= nv; n++) out.push(n + " " + vt(S.ver, S.b, S.c, n));
    copy(rt({ b: S.b, c: S.c }) + " (" + vname(S.ver) + ")\n" + out.join("\n"));
  });
  $("bb-print").addEventListener("click", function () { document.documentElement.classList.add("bb-printing"); setTimeout(function () { window.print(); }, 50); });
  window.addEventListener("afterprint", function () { document.documentElement.classList.remove("bb-printing"); });

  // ---------- verse study ----------
  var selSay = false;
  function selSay2(v) { selSay = true; try { return selText(v); } finally { selSay = false; } }
  function selText(v) {
    var out = [];
    for (var n = sel.v; n <= (sel.v2 || sel.v); n++) out.push(vt(v, sel.b, sel.c, n, selSay));
    return out.join(" ");
  }
  function renderStudy() {
    if (!sel) return;
    var st = $("bb-study"), r = sel, k = B.refKey(r.b, r.c, r.v), ref = rt(r);
    st.hidden = false;
    var hlc = S.hl[k] || "";
    st.innerHTML = '<div class="bb-sthead"><h3>' + esc(ref) + '</h3><button type="button" class="bb-x" id="bb-stx" aria-label="Close verse study" title="Close (Esc)">✕</button></div>' +
      '<blockquote class="bb-stq">' + esc(selText(S.ver)) + ' <cite>' + esc(vname(S.ver)) + "</cite></blockquote>" +
      '<div class="bb-stact">' +
      '<button type="button" class="bb-tb" data-a="copy">&#128203;&#65038; Copy</button>' +
      '<button type="button" class="bb-tb" data-a="share">&#128279;&#65038; Share</button>' +
      '<button type="button" class="bb-tb" data-a="bm" aria-pressed="' + (S.bm.indexOf(k) >= 0) + '">' + (S.bm.indexOf(k) >= 0 ? "&#9733;&#65038; Saved" : "&#9734;&#65038; Save") + "</button>" +
      '<button type="button" class="bb-tb" data-a="listen">&#128266;&#65038; Listen</button>' +
      '<button type="button" class="bb-tb" data-a="translate">&#127760;&#65038; Translate</button>' +
      "</div>" +
      '<div class="bb-hls" role="group" aria-label="Highlight">Highlight: ' + ["yellow", "green", "blue", "pink"].map(function (c) {
        return '<button type="button" class="bb-hl bb-hl--' + c + '" data-hl="' + c + '" aria-pressed="' + (hlc === c) + '" title="' + c + '"></button>';
      }).join("") + (hlc ? '<button type="button" class="bb-link" data-hl="">Remove</button>' : "") + "</div>" +
      '<label class="bb-notelab" for="bb-note">My note</label><textarea id="bb-note" class="tu-input bb-note" rows="2" placeholder="Write a note on this verse…">' + esc(S.notes[k] || "") + "</textarea>" +
      '<details class="bb-sec" open><summary>Plain English &amp; meaning</summary><div id="bb-plain"></div></details>' +
      '<details class="bb-sec" open><summary>In every version</summary><div id="bb-allv" class="bb-allv"></div></details>' +
      '<details class="bb-sec"><summary>Context (the verses around it)</summary><div id="bb-ctx"></div></details>' +
      '<details class="bb-sec" open><summary>Cross references <span class="bb-count" id="bb-xn"></span></summary><div id="bb-xr"><p class="bb-mini">Loading…</p></div></details>' +
      '<div class="bb-stlinks">Also read it in: <a href="' + esvUrl(r) + '" target="_blank" rel="noopener">ESV (esv.org) &#8599;</a> · <a href="' + bgUrl(r) + '" target="_blank" rel="noopener">NIV and more (Bible Gateway) &#8599;</a></div>';
    $("bb-stx").onclick = function () { sel = null; st.hidden = true; paintMarks(); };
    $("bb-note").addEventListener("input", function () { var t = this.value.trim(); if (t) S.notes[k] = t; else delete S.notes[k]; save(); paintMarks(); savedCount(); });
    st.querySelector(".bb-stact").addEventListener("click", studyAct);
    st.querySelector(".bb-hls").addEventListener("click", function (e) {
      var b = e.target.closest("[data-hl]"); if (!b) return;
      for (var n = r.v; n <= (r.v2 || r.v); n++) { var kk = B.refKey(r.b, r.c, n); if (b.getAttribute("data-hl")) S.hl[kk] = b.getAttribute("data-hl"); else delete S.hl[kk]; }
      save(); paintMarks(); renderStudy(); savedCount();
    });
    // plain English: BSB (modern) + WEB, then AI
    var plainV = ["bsb", "web"].filter(function (v) { return v !== S.ver; });
    Promise.all(plainV.map(bible)).then(function () {
      $("bb-plain").innerHTML = plainV.map(function (v) { return '<p class="bb-pv"><b>' + esc(vname(v)) + ":</b> " + esc(selText(v)) + "</p>"; }).join("") +
        '<div class="bb-airow"><button type="button" class="tu-btn tu-btn--primary" id="bb-explain">&#10024;&#65038; Explain in plain English (AI)</button><span class="bb-mini" id="bb-explst"></span></div><div class="bb-aiout" id="bb-explout" hidden></div>';
      $("bb-explain").onclick = function () { explain(); };
    });
    // all versions
    Promise.all(INDEX.versions.map(function (v) { return bible(v.id); })).then(function () {
      $("bb-allv").innerHTML = INDEX.versions.map(function (v) {
        var hs = []; for (var n = r.v; n <= (r.v2 || r.v); n++) hs.push(html(verseText(v.id, r.b, r.c, n), null, null, v.id));
        return '<p class="bb-pv' + (v.id === S.ver ? " is-cur" : "") + '"><b>' + esc(v.s) + ":</b> " + hs.join(" ") + "</p>";
      }).join("");
    });
    // context: 4 verses before and after
    var nv = INDEX.books[r.b].v[r.c - 1], a = Math.max(1, r.v - 4), z = Math.min(nv, (r.v2 || r.v) + 4), ch = "";
    for (var n = a; n <= z; n++) {
      var on = n >= r.v && n <= (r.v2 || r.v);
      ch += '<p class="bb-ctxv' + (on ? " is-on" : "") + '"><sup>' + n + "</sup> " + html(verseText(S.ver, r.b, r.c, n), null, null, S.ver) + "</p>";
    }
    $("bb-ctx").innerHTML = ch + '<p class="bb-mini">' + esc(rt({ b: r.b, c: r.c, v: a, v2: z })) + " · " + '<button type="button" class="bb-link" id="bb-readch">Read the whole chapter</button></p>';
    $("bb-readch").onclick = function () { $("bb-text").scrollIntoView({ behavior: "smooth" }); };
    // cross references
    xrefBook(r.b).then(function (x) {
      var list = [], seen = {};
      for (var n = r.v; n <= (r.v2 || r.v); n++) B.xrefs(x[r.c - 1] && x[r.c - 1][n - 1]).forEach(function (q) { var kk = rt(q); if (!seen[kk]) { seen[kk] = 1; list.push(q); } });
      $("bb-xn").textContent = list.length ? "(" + list.length + ")" : "";
      if (!list.length) { $("bb-xr").innerHTML = '<p class="bb-mini">No cross references for this verse.</p>'; return; }
      $("bb-xr").innerHTML = '<ul class="bb-xlist">' + list.map(function (q) {
        var vs = B.expand(q, 6), txt = vs.map(function (p) { return vt(S.ver, p[0], p[1], p[2]); }).join(" ");
        if (B.expand(q, 7).length > 6) txt += " …";
        return '<li><button type="button" class="bb-ref" data-go="' + q.b + "." + q.c + "." + q.v + "." + (q.v2 && !q.c2 ? q.v2 : 0) + '">' + esc(rt(q)) + "</button> " + esc(txt) + "</li>";
      }).join("") + '</ul><p class="bb-mini">Cross references: OpenBible.info (CC BY), most useful first.</p>';
    }).catch(function () { $("bb-xr").innerHTML = '<p class="bb-mini">Could not load cross references.</p>'; });
  }
  function studyAct(e) {
    var b = e.target.closest("[data-a]"); if (!b) return;
    var a = b.getAttribute("data-a"), r = sel, ref = rt(r), k = B.refKey(r.b, r.c, r.v), txt = selText(S.ver);
    if (a === "copy") copy("“" + txt + "” " + ref + " (" + vname(S.ver) + ")");
    if (a === "share") share(ref, "“" + txt + "” " + ref, shareUrl({ r: ref, v: S.ver }));
    if (a === "bm") { var i = S.bm.indexOf(k); if (i >= 0) S.bm.splice(i, 1); else S.bm.unshift(k); if (r.v2) S["bmr_" + k] = r.v2; save(); paintMarks(); renderStudy(); savedCount(); }
    if (a === "listen") speakList([{ k: k, t: ref + ". " + selSay2(S.ver) }]);
    if (a === "translate") window.open((isApp ? "https://mes.fm" : "") + "/translate?from=en&q=" + encodeURIComponent(txt + " (" + ref + ")"), "_blank", "noopener");
  }
  root.addEventListener("click", function (e) {
    var g = e.target.closest("[data-go]"); if (!g) return;
    e.preventDefault();
    var p = g.getAttribute("data-go").split(".").map(Number);
    go(p[0], p[1], p[2] || 0, p[3] || 0);
  });

  // ---------- the name of God / Jesus ----------
  var NCOUNT = {};
  function fillNames() {
    $("bb-gname").innerHTML = B.GOD_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
    $("bb-jname").innerHTML = B.JESUS_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
    $("bb-gname").value = S.gname || ""; $("bb-jname").value = S.jname || "";
    $("bb-namebtn").setAttribute("aria-pressed", !!(S.gname || S.jname));
  }
  function nameNote() {
    var v = S.ver, show = function () {
      var c = NCOUNT[v], w = c.byWord, how = Object.keys(w).filter(function (k) { return !/^jesus$/i.test(k); }).map(function (k) { return k + " " + w[k].toLocaleString("en"); }).join(", ");
      $("bb-namenote").innerHTML = "In the " + esc(vname(v)) + " the name YHWH is printed " + esc(how) + " (" + (c.god + c.godShort).toLocaleString("en") + " in all" +
        (c.godShort ? ", " + c.godShort + " of them the short form Yah" : "") + "); \u201cJesus\u201d " + c.jesus.toLocaleString("en") + " times. Only these words are changed, never \u201cLord\u201d (Hebrew Adonai) or \u201cGod\u201d (Elohim). " +
        '<a href="' + (isApp ? "https://mes.fm" : "") + '/tetragrammaton"' + (isApp ? ' target="_blank" rel="noopener"' : "") + '>About the name</a>';
    };
    if (NCOUNT[v]) show(); else bible(v).then(function (d) { NCOUNT[v] = B.nameCounts(d, v); if (v === S.ver) show(); });
  }
  fillNames();
  $("bb-namebtn").addEventListener("click", function () { var p = $("bb-names"); p.hidden = !p.hidden; if (!p.hidden) nameNote(); });
  ["bb-gname", "bb-jname"].forEach(function (id) {
    $(id).addEventListener("change", function () { S[id === "bb-gname" ? "gname" : "jname"] = this.value; save(); fillNames(); renderChapter(); if (sel) renderStudy(); });
  });

  // ---------- listening ----------
  var SPK = { on: false, list: [], i: 0 };
  function voices() { return (window.speechSynthesis && speechSynthesis.getVoices()) || []; }
  function fillVoices() {
    var s = $("bb-voicesel"), vs = voices().filter(function (v) { return /^en/i.test(v.lang); });
    if (!vs.length) vs = voices();
    s.innerHTML = '<option value="">Automatic</option>' + vs.map(function (v) { return '<option value="' + esc(v.voiceURI) + '">' + esc(v.name + " (" + v.lang + ")") + "</option>"; }).join("");
    s.value = S.voice || "";
    if (window.MESVoicePicker && !s.__vp && vs.length > 8) { try { s.__vp = 1; MESVoicePicker.enhance(s, { sample: "The Lord is my shepherd; I shall not want." }); } catch (e) {} }
  }
  var TTS = window.MESAppTTS || null;  // the app: the phone's own reader (Android's WebView has no speechSynthesis)
  if (TTS) { $("bb-voicebtn").textContent = "Speed"; $("bb-voicesel").hidden = true; $("bb-voicesel").previousElementSibling.hidden = true; }
  else if (window.speechSynthesis) { fillVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener("voiceschanged", fillVoices); }
  else { $("bb-listen").hidden = true; $("bb-voicebtn").hidden = true; }
  $("bb-voicebtn").addEventListener("click", function () { $("bb-voice").hidden = !$("bb-voice").hidden; });
  $("bb-voicesel").addEventListener("change", function () { S.voice = this.value; save(); });
  $("bb-rate").value = S.rate; $("bb-ratev").textContent = (+S.rate).toFixed(2) + "×";
  $("bb-rate").addEventListener("input", function () { S.rate = +this.value; $("bb-ratev").textContent = S.rate.toFixed(2) + "×"; save(); });
  function speakList(list) {
    if (!window.speechSynthesis && !TTS) return;
    stopListen(); SPK = { on: true, list: list, i: 0 };
    $("bb-listen").setAttribute("aria-pressed", "true"); $("bb-listen").innerHTML = "&#9632; Stop";
    next();
    function next() {
      if (!SPK.on || SPK.i >= SPK.list.length) { stopListen(); return; }
      var it = SPK.list[SPK.i];
      mark(it);
      if (TTS) {
        var run = SPK;
        TTS.speak(it.t.replace(/[\[\]]/g, ""), S.rate || 1).then(function () { if (run.on && run === SPK) { SPK.i++; next(); } }, function () { if (run === SPK) stopListen(); });
        return;
      }
      var u = new SpeechSynthesisUtterance(it.t.replace(/[\[\]]/g, ""));
      var v = voices().filter(function (x) { return x.voiceURI === S.voice; })[0]; if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
      u.rate = S.rate || 1;
      u.onend = function () { if (SPK.on) { SPK.i++; next(); } };
      u.onerror = function () { if (SPK.on) { SPK.i++; next(); } };
      speechSynthesis.speak(u);
    }
  }
  function mark(it) {
    root.querySelectorAll(".bb-v.is-reading").forEach(function (x) { x.classList.remove("is-reading"); });
    var el = it.k && root.querySelector('#bb-text .bb-v[data-k="' + it.k + '"]');
    if (el) { el.classList.add("is-reading"); var r = el.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 40) el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  }
  function stopListen() {
    SPK.on = false; if (window.speechSynthesis) speechSynthesis.cancel(); if (TTS) TTS.stop();
    root.querySelectorAll(".bb-v.is-reading").forEach(function (x) { x.classList.remove("is-reading"); });
    $("bb-listen").setAttribute("aria-pressed", "false"); $("bb-listen").innerHTML = '<span aria-hidden="true">&#9654;&#65038;</span> Listen';
  }
  $("bb-listen").addEventListener("click", function () {
    if (SPK.on) { stopListen(); return; }
    var bk = INDEX.books[S.b], nv = bk.v[S.c - 1], list = [{ k: "", t: (bk.n === "Psalms" ? "Psalm " : bk.n + ", chapter ") + S.c + "." }];
    var start = sel && sel.b === S.b && sel.c === S.c ? sel.v : 1;
    if (start > 1) list = [];
    for (var n = start; n <= nv; n++) list.push({ k: B.refKey(S.b, S.c, n), t: vt(S.ver, S.b, S.c, n, true) });
    speakList(list);
  });

  // ---------- search ----------
  var lastQuery = "", lastRes = null, shown = 0, bookFilter = -1, order = "best";
  $("bb-form").addEventListener("submit", function (e) { e.preventDefault(); var q = $("bb-q").value.trim(); if (q) runSearch(q); });
  root.querySelectorAll(".bb-ex").forEach(function (b) { b.addEventListener("click", function () { $("bb-q").value = b.textContent; runSearch(b.textContent); }); });
  function addHist(q) { S.hist = [q].concat(S.hist.filter(function (x) { return x !== q; })).slice(0, 20); save(); }
  function searcher(v) { return SEARCH[v] || (SEARCH[v] = new B.Searcher(BIBLES[v])); }
  // Bring a tab's panel to the top of the screen, just under the tab row (which is sticky in the app).
  function showPanelTop(p) {
    var tb = root.querySelector(".bb-tabs"), pr = p.getBoundingClientRect(), tr = tb.getBoundingClientRect();
    var stuck = getComputedStyle(tb).position === "sticky", under = stuck ? tb.offsetHeight + (parseFloat(getComputedStyle(tb).top) || 0) : 0;
    if (pr.top < under || pr.top > innerHeight * 0.45) {
      if (stuck) scrollTo({ top: Math.max(0, scrollY + pr.top - under - 6), behavior: "smooth" });
      else tb.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  function runSearch(q, keepTab) {
    var u = B.understand(q);
    if (u.kind === "empty") return;
    lastQuery = q; addHist(q);
    if (u.kind === "ref") {
      var r = u.refs[0];
      if (u.refs.length === 1 && !r.whole) return go(r.b, r.c, r.v, r.c2 ? 0 : (r.v2 || 0));
      if (r.whole) return go(r.b, 1);
      return showRefs(u.refs, q);
    }
    if (!keepTab) showTab("search");
    bookFilter = -1;
    $("bb-res").innerHTML = '<p class="bb-loading">Searching…</p>';
    bible(S.ver).then(function () {
      setTimeout(function () {
        var s = searcher(S.ver);
        var t0 = Date.now();
        lastRes = { u: u, res: s.search(u, { order: order === "bible" ? "bible" : "" }) };
        if (u.kind === "topic") {
          lastRes.more = s.search({ words: u.topic.w, scope: u.scope, not: u.not }, { any: true, order: order === "bible" ? "bible" : "" });
          lastRes.res = lastRes.more;
        } else if (!lastRes.res.total && u.words.length > 1) {
          lastRes.any = true; lastRes.res = s.search(u, { any: true });
        }
        lastRes.ms = Date.now() - t0;
        shown = 0; renderResults();
        if (!keepTab) showPanelTop($("bb-p-search"));
      }, 20);
    }).catch(function (e) { $("bb-res").innerHTML = '<p class="bb-err">' + esc(e.message) + "</p>"; });
  }
  function keyVerses(refs) {
    return '<ol class="bb-key">' + refs.map(function (r) {
      var vs = B.expand(r, 8), txt = vs.map(function (p, i) { return (vs.length > 1 ? "<sup>" + p[2] + "</sup>\u00a0" : "") + html(verseText(S.ver, p[0], p[1], p[2]), null, null, S.ver); }).join(" ");
      if (B.expand(r, 9).length > 8) txt += ' <button type="button" class="bb-link" data-go="' + r.b + "." + r.c + "." + (r.v || 1) + '.0">… read on</button>';
      return '<li><button type="button" class="bb-ref" data-go="' + r.b + "." + r.c + "." + (r.v || 0) + "." + (r.v2 && !r.c2 ? r.v2 : 0) + '">' + esc(rt(r)) + "</button> " + txt + "</li>";
    }).join("") + "</ol>";
  }
  function showRefs(refs, q) {
    showTab("search");
    Promise.all([bible(S.ver)]).then(function () {
      $("bb-res").innerHTML = '<h2 class="bb-rh">' + esc(q) + ' <span class="bb-chver">' + vname(S.ver) + "</span></h2>" + keyVerses(refs);
    });
  }
  function renderResults() {
    var L = lastRes, u = L.u, res = L.res, h = "", stems = res.stems, phr = u.phrases;
    if (u.kind === "topic") {
      h += '<div class="bb-topicbox"><h2 class="bb-rh">Verses about ' + esc(u.topic.n.toLowerCase()) + ' <span class="bb-chver">' + vname(S.ver) + "</span></h2>" +
        '<p class="bb-mini">Key passages picked by MES, then every verse with these words: ' + esc(u.topic.w.join(", ")) + ".</p>" +
        keyVerses(B.parseRefs(u.topic.r)) +
        '<div class="bb-airow"><button type="button" class="tu-btn" id="bb-askai">&#10024;&#65038; Ask AI for more verses on this</button> <button type="button" class="tu-btn" id="bb-sharesearch">&#128279;&#65038; Share this list</button></div></div>';
    }
    var hits = res.hits.filter(function (x) { return bookFilter < 0 || x.b === bookFilter; });
    h += '<div class="bb-reshead"><h3>' + (u.kind === "topic" ? "All verses with these words" : "Results") + ": " + hits.length.toLocaleString() + (bookFilter >= 0 ? " in " + esc(INDEX.books[bookFilter].n) : "") +
      (L.any ? ' <span class="bb-mini">(no verse has every word: showing verses with most of them)</span>' : "") + "</h3>" +
      '<label class="bb-mini">Sort <select id="bb-order" class="tu-input bb-sel"><option value="best">Best match</option><option value="bible">Bible order</option></select></label></div>';
    // book chart
    var counts = res.byBook, maxc = 0, bars = "";
    Object.keys(counts).forEach(function (b) { if (counts[b] > maxc) maxc = counts[b]; });
    if (res.total && Object.keys(counts).length > 1) {
      bars = '<div class="bb-chart" role="group" aria-label="Results by book: click a book to show only it">';
      for (var b = 0; b < 66; b++) {
        var c = counts[b] || 0;
        bars += '<button type="button" class="bb-bar' + (b >= 39 ? " is-nt" : "") + (bookFilter === b ? " is-on" : "") + '" data-book="' + b + '" title="' + esc(INDEX.books[b].n + ": " + c) + '"' + (c ? "" : " disabled") +
          ' style="--h:' + (c ? Math.max(6, Math.round(100 * Math.sqrt(c / maxc))) : 0) + '%"><span class="bb-barl">' + esc(INDEX.books[b].s) + "</span></button>";
      }
      bars += '</div><p class="bb-chartkey"><span class="bb-k-ot"></span> Old Testament <span class="bb-k-nt"></span> New Testament' + (bookFilter >= 0 ? ' · <button type="button" class="bb-link" id="bb-allbooks">Show all books</button>' : " · click a bar to see one book") + "</p>";
    }
    h += bars;
    if (!hits.length) h += '<p class="bb-empty">No verses found. Try fewer words, another form of the word, or another version (old versions use older words). Or <button type="button" class="bb-link" id="bb-askai2">ask AI</button>.</p>';
    h += '<ol class="bb-hits" id="bb-hits"></ol><div id="bb-morebox"></div>';
    $("bb-res").innerHTML = h;
    $("bb-order").value = order;
    $("bb-order").onchange = function () { order = this.value; runSearch(lastQuery, true); };
    var ask = function () { $("bb-aiq").value = u.kind === "topic" ? u.topic.n : lastQuery; setAim("find"); showTab("ai"); };
    if ($("bb-askai")) $("bb-askai").onclick = ask;
    if ($("bb-askai2")) $("bb-askai2").onclick = ask;
    if ($("bb-sharesearch")) $("bb-sharesearch").onclick = function () { share("Verses about " + u.topic.n, "", shareUrl({ q: lastQuery, v: S.ver })); };
    if ($("bb-allbooks")) $("bb-allbooks").onclick = function () { bookFilter = -1; shown = 0; renderResults(); };
    $("bb-res").querySelectorAll(".bb-bar").forEach(function (x) { x.onclick = function () { var b = +x.getAttribute("data-book"); bookFilter = bookFilter === b ? -1 : b; shown = 0; renderResults(); }; });
    more(hits, stems, phr);
  }
  function more(hits, stems, phr) {
    var list = $("bb-hits"), end = Math.min(hits.length, shown + 50), h = "";
    for (var i = shown; i < end; i++) {
      var x = hits[i];
      h += '<li><button type="button" class="bb-ref" data-go="' + x.b + "." + x.c + "." + x.v + '.0">' + esc(rt(x)) + "</button> " + html(verseText(S.ver, x.b, x.c, x.v), stems, phr, S.ver) + "</li>";
    }
    list.insertAdjacentHTML("beforeend", h); shown = end;
    var box = $("bb-morebox");
    box.innerHTML = shown < hits.length ? '<button type="button" class="tu-btn" id="bb-more">Show more (' + (hits.length - shown).toLocaleString() + " left)</button>" : "";
    if ($("bb-more")) $("bb-more").onclick = function () { more(hits, stems, phr); };
  }

  // ---------- topics ----------
  function renderTopics() {
    var f = B.words($("bb-tfind").value).map(B.stem), g = $("bb-topicgrid");
    var list = B.TOPICS.slice().sort(function (a, b) { return a.n.localeCompare(b.n); }).filter(function (t) {
      if (!f.length) return true;
      var hay = B.words([t.n, t.k.join(" "), t.id].join(" ")).map(B.stem);
      return f.every(function (w) { return hay.some(function (h) { return h.indexOf(w) === 0; }); });
    });
    g.innerHTML = list.length ? list.map(function (t) {
      return '<button type="button" class="bb-topic" data-topic="' + t.id + '"><b>' + esc(t.n) + "</b><span>" + esc(B.parseRefs(t.r).slice(0, 3).map(rt).join(" · ")) + "</span></button>";
    }).join("") : '<p class="bb-empty">No topic like that yet. Search for the words instead, or ask AI.</p>';
  }
  $("bb-tfind").addEventListener("input", renderTopics);
  $("bb-topicgrid").addEventListener("click", function (e) {
    var b = e.target.closest("[data-topic]"); if (!b) return;
    var t = B.TOPICS.filter(function (x) { return x.id === b.getAttribute("data-topic"); })[0];
    var q = "verses about " + t.n.toLowerCase(); $("bb-q").value = q; runSearch(q);
  });

  // ---------- AI ----------
  var AI = { busy: false, ctl: null };
  function setAim(m) {
    S.aim = m; save();
    root.querySelectorAll("[data-aim]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-aim") === m); });
    $("bb-aiq").placeholder = { find: "Verses for someone starting a new job", explain: "Romans 8:28, or paste a verse", ask: "Who wrote the book of Hebrews?" }[m];
  }
  root.querySelector(".bb-aimodes").addEventListener("click", function (e) { var b = e.target.closest("[data-aim]"); if (b) setAim(b.getAttribute("data-aim")); });
  setAim(S.aim || "find");
  var localOk = null;
  function localModel() {
    var A = window.MESAI, L = window.AILocal;
    if (!A || !L || isApp) return Promise.resolve(null);
    return L.detect().then(function (env) {
      var chk = A.localCheck("local1b", env);
      return chk.ok ? chk : null;
    });
  }
  localModel().then(function (m) {
    localOk = m;
    var radios = root.querySelectorAll('input[name="bb-aieng"]');
    if (!m) { radios[0].disabled = true; radios[0].parentNode.title = "Needs WebGPU (Chrome, Edge or Brave on a computer)"; radios[0].parentNode.classList.add("is-off"); if (S.ai === "local") S.ai = ""; }
    var want = S.ai || (m ? "local" : "mes");
    radios.forEach(function (r) { r.checked = r.value === want; });
  });
  root.querySelectorAll('input[name="bb-aieng"]').forEach(function (r) { r.addEventListener("change", function () { S.ai = this.value; save(); }); });
  function engine() { var r = root.querySelector('input[name="bb-aieng"]:checked'); return r ? r.value : "mes"; }
  function promptFor(mode, q) {
    if (mode === "find") return B.promptFind(q);
    if (mode === "explain") {
      var refs = B.parseRefs(q);
      if (refs && BIBLES[S.ver]) {
        var r = refs[0], vs = B.expand(r, 30), txt = vs.map(function (p) { return vt(S.ver, p[0], p[1], p[2]); }).join(" ");
        return B.promptExplain(rt(r), txt, vname(S.ver));
      }
      return "Explain this Bible passage in plain, simple modern English, with its context and one or two related verses (with references). Under 200 words:\n\n" + q;
    }
    return q + "\n\n(Answer briefly and give Bible references, Book chapter:verse, for what you say.)";
  }
  function openMesAi(prompt) {
    var url = "https://mes.fm/ai?q=" + encodeURIComponent(prompt);
    if (!isApp && location.hostname !== "mes.fm") url = "/ai?q=" + encodeURIComponent(prompt);
    window.open(url, "_blank", "noopener");
  }
  function runLocal(prompt, out, stat, onDone) {
    var A = window.MESAI, L = window.AILocal, m = localOk;
    if (!m) { stat.textContent = "AI on this device is not available here."; return; }
    var first = !localStorage.getItem("mes-bible:aidl");
    if (first && !confirm("The free on-device AI needs a one-time download of about " + A.MODELS.local1b.mb + " MB (then it works offline and nothing you ask leaves this computer). Download it now?")) return;
    AI.busy = true; $("bb-aistop").hidden = false; out.hidden = false; out.textContent = "";
    var t0 = Date.now();
    L.load(m.id, function (p) {
      if (p && p.progress != null) stat.textContent = (p.dl ? "Downloading the AI model… " : "Starting the AI… ") + Math.round(p.progress * 100) + "%";
    }).then(function () {
      try { localStorage.setItem("mes-bible:aidl", "1"); } catch (e) {}
      stat.textContent = "Thinking…";
      var txt = "";
      var msgs = [{ role: "system", content: B.AI_SYS }, { role: "user", content: prompt }];
      return L.chat(m.id, msgs, 700, function (piece) {
        if (piece.t === "text") { txt += piece.v; out.textContent = A.splitThink(txt).text; }
        if (piece.t === "done") { stat.textContent = "Done in " + Math.round((Date.now() - t0) / 1000) + " s. AI can be wrong: check the verses below."; }
      }).then(function () { onDone(A.splitThink(txt).text); });
    }).catch(function (e) { stat.textContent = "The on-device AI failed: " + e.message; })
      .then(function () { AI.busy = false; $("bb-aistop").hidden = true; });
  }
  $("bb-aistop").addEventListener("click", function () { if (window.AILocal) AILocal.stop(); });
  function showAiVerses(text, box) {
    var refs = B.aiRefs(text);
    if (!refs.length) { box.innerHTML = ""; return; }
    bible(S.ver).then(function () {
      box.innerHTML = '<h3>The verses it named, from the ' + esc(vname(S.ver)) + "</h3>" + keyVerses(refs.slice(0, 20));
    });
  }
  $("bb-aigo").addEventListener("click", function () {
    var q = $("bb-aiq").value.trim(); if (!q || AI.busy) return;
    var prompt = promptFor(S.aim, q), stat = $("bb-aistat");
    bible(S.ver).then(function () {
      prompt = promptFor(S.aim, q);
      if (engine() === "mes") { openMesAi(prompt); stat.textContent = "Opened MES AI in a new tab with your question."; return; }
      runLocal(prompt, $("bb-aiout"), stat, function (txt) { showAiVerses(txt, $("bb-aiverses")); });
    });
  });
  function explain() {
    var r = sel, out = $("bb-explout"), st = $("bb-explst");
    var nv = INDEX.books[r.b].v[r.c - 1], a = Math.max(1, r.v - 3), z = Math.min(nv, (r.v2 || r.v) + 3), ctx = [];
    for (var n = a; n <= z; n++) ctx.push(n + " " + vt(S.ver, r.b, r.c, n));
    var prompt = B.promptExplain(rt(r), selText(S.ver), vname(S.ver), ctx.join("\n"));
    if (engine() !== "local" || !localOk) { openMesAi(prompt); st.textContent = " Opened MES AI in a new tab."; return; }
    runLocal(prompt, out, st, function () {});
  }

  // ---------- saved ----------
  function savedCount() { var n = S.bm.length + Object.keys(S.hl).length + Object.keys(S.notes).length; $("bb-savedn").textContent = n ? "(" + n + ")" : ""; }
  function renderSaved() {
    var keys = {}, box = $("bb-savedlist");
    S.bm.forEach(function (k) { keys[k] = 1; }); Object.keys(S.hl).forEach(function (k) { keys[k] = 1; }); Object.keys(S.notes).forEach(function (k) { keys[k] = 1; });
    var list = Object.keys(keys).map(B.keyRef).sort(function (a, b) { return a.b - b.b || a.c - b.c || a.v - b.v; });
    if (!list.length) { box.innerHTML = '<p class="bb-empty">Nothing saved yet. Tap a verse while reading, then Save, highlight it or write a note.</p>' + histHtml(); bindHist(); return; }
    bible(S.ver).then(function () {
      box.innerHTML = '<ul class="bb-savedul">' + list.map(function (r) {
        var k = B.refKey(r.b, r.c, r.v);
        return '<li data-hl="' + (S.hl[k] || "") + '"><button type="button" class="bb-ref" data-go="' + r.b + "." + r.c + "." + r.v + '.0">' + esc(rt(r)) + "</button>" +
          (S.bm.indexOf(k) >= 0 ? ' <span title="Saved">&#9733;&#65038;</span>' : "") + " " + html(verseText(S.ver, r.b, r.c, r.v), null, null, S.ver) +
          (S.notes[k] ? '<p class="bb-savednote">✎ ' + esc(S.notes[k]) + "</p>" : "") + "</li>";
      }).join("") + "</ul>" + histHtml();
      bindHist();
    });
  }
  function histHtml() { return S.hist.length ? '<h3>Recent searches</h3><div class="tu-chips">' + S.hist.map(function (q) { return '<button type="button" class="tu-chip bb-hist">' + esc(q) + "</button>"; }).join("") + "</div>" : ""; }
  function bindHist() { root.querySelectorAll(".bb-hist").forEach(function (b) { b.onclick = function () { $("bb-q").value = b.textContent; runSearch(b.textContent); }; }); }
  $("bb-export").addEventListener("click", function () {
    var data = JSON.stringify({ app: "mes-bible", v: 1, saved: new Date().toISOString(), bm: S.bm, hl: S.hl, notes: S.notes }, null, 1);
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "application/json" })); a.download = "MES Bible notes.json"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });
  $("bb-import").addEventListener("change", function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t); if (d.app !== "mes-bible") throw new Error("not a MES Bible backup");
      (d.bm || []).forEach(function (k) { if (S.bm.indexOf(k) < 0) S.bm.push(k); });
      Object.assign(S.hl, d.hl || {}); Object.assign(S.notes, d.notes || {});
      save(); savedCount(); renderSaved(); paintMarks(); toast("Restored");
    }).catch(function (e) { toast("Could not restore: " + e.message); });
    this.value = "";
  });
  $("bb-copysaved").addEventListener("click", function () {
    bible(S.ver).then(function () {
      var keys = {}; S.bm.forEach(function (k) { keys[k] = 1; }); Object.keys(S.hl).forEach(function (k) { keys[k] = 1; }); Object.keys(S.notes).forEach(function (k) { keys[k] = 1; });
      copy(Object.keys(keys).map(B.keyRef).sort(function (a, b) { return a.b - b.b || a.c - b.c || a.v - b.v; }).map(function (r) {
        var k = B.refKey(r.b, r.c, r.v); return rt(r) + " " + vt(S.ver, r.b, r.c, r.v) + (S.notes[k] ? "\n  Note: " + S.notes[k] : "");
      }).join("\n\n"));
    });
  });

  // ---------- keys ----------
  document.addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "/") { e.preventDefault(); $("bb-q").focus(); }
    if (TAB === "read" && e.key === "ArrowLeft" && !t.closest(".bb-tabs")) step(-1);
    if (TAB === "read" && e.key === "ArrowRight" && !t.closest(".bb-tabs")) step(1);
    if (e.key === "Escape" && sel) { sel = null; $("bb-study").hidden = true; paintMarks(); }
  });

  // ---------- start ----------
  function votdShow() {
    var ref = B.votd(new Date()), r = B.parseRefs(ref)[0];
    bible(S.ver).then(function () {
      var vs = B.expand(r), txt = vs.map(function (p) { return vt(S.ver, p[0], p[1], p[2]); }).join(" ");
      $("bb-votdref").textContent = rt(r) + " (" + vname(S.ver) + ")";
      $("bb-votdref").setAttribute("data-go", r.b + "." + r.c + "." + r.v + "." + (r.v2 || 0));
      $("bb-votdtext").textContent = txt;
      $("bb-votd").hidden = false;
    });
  }
  getJSON(DATA + "index.json?v=" + DV).then(function (idx) {
    INDEX = idx; B.setIndex(idx);
    fillVersions(); fillBooks(); $("bb-book").value = S.b; fillChapters(); savedCount();
    if (window.MESPanel) try { MESPanel.add($("bb-p-read"), { bar: $("bb-nav") }); } catch (e) {}
    if (window.MESTextSize) try { MESTextSize.add({ key: "mes-bible:fz", into: $("bb-tsz"), label: "Text size of the Bible text", apply: function (s) { root.style.setProperty("--bb-fz", s); } }); } catch (e) {}
    var p = new URLSearchParams(location.search);
    if (p.get("v") && INDEX.versions.some(function (v) { return v.id === p.get("v"); })) { S.ver = p.get("v"); $("bb-ver").value = S.ver; verNote(); }
    if (p.has("name") && B.GOD_OPTS.some(function (o) { return o.id === p.get("name"); })) { S.gname = p.get("name"); save(); fillNames(); }
    if (p.has("jname") && B.JESUS_OPTS.some(function (o) { return o.id === p.get("jname"); })) { S.jname = p.get("jname"); save(); fillNames(); }
    var q = p.get("q") || p.get("r") || (p.get("t") ? "verses about " + p.get("t") : "");
    if (p.get("tab")) showTab(p.get("tab"));
    if (q) { $("bb-q").value = q; runSearch(q); }
    else { showTab(TAB); go(S.b, S.c, 0, 0, true); }
    votdShow();
    if (location.search && !isApp) try { history.replaceState(null, "", location.pathname); } catch (e) {}
  }).catch(function (e) { $("bb-text").innerHTML = '<p class="bb-err">Could not load the Bible (' + esc(e.message) + ").</p>"; });

  window.MESBibleDebug = { S: S, go: go, search: runSearch, bible: bible, sel: function () { return sel; }, explainPrompt: function () { return sel && B.promptExplain(rt(sel), selText(S.ver), vname(S.ver)); } };
})();
