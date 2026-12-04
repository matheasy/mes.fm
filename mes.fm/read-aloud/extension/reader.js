/* MES Read Aloud: the reader. Injected into a page only when you ask (toolbar, shortcut or context menu): finds the text, speaks it a
   sentence at a time with the browser's own voices, highlights the word and sentence being read (CSS Custom Highlight API, so the page's
   own markup is never changed) and shows a small floating player. Nothing leaves the browser. */
(function () {
  'use strict';
  if (window.__mesraLoaded || typeof chrome === 'undefined' || !chrome.storage) return;
  window.__mesraLoaded = true;

  var SR = window.SRLib, RA = window.MESRA;
  var synth = window.speechSynthesis;
  var S = RA.merge(null), P = RA.resolveProfile(S, location.hostname).config, host = location.hostname;
  var st = { active: false, playing: false, words: null, text: '', starts: null, map: null, nodes: null, idx: 0, gen: 0, chunk: null, estimated: false, lang: '', mode: 'page' };
  var ui = null, voices = [], keep = [], timers = {}, userScrollAt = 0, lastScrollAt = 0, hlWord = null, hlSent = null, sentIdx = -1, styleEl = null, saveTimer = 0, keyN = 0, panelUserAt = 0;

  // ---- settings -------------------------------------------------------------------------------------------------------
  function loadSettings(cb) {
    try {
      chrome.storage.sync.get('mesra', function (a) { S = RA.merge(a && a.mesra); P = RA.resolveProfile(S, host).config; if (cb) cb(); });
    } catch (e) { if (cb) cb(); }
  }
  function saveSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { try { chrome.storage.sync.set({ mesra: S }); } catch (e) { /* extension reloaded */ } }, 300);
  }
  try {
    chrome.storage.onChanged.addListener(function (ch, area) {
      if (area !== 'sync' || !ch.mesra) return;
      var old = P;
      S = RA.merge(ch.mesra.newValue); P = RA.resolveProfile(S, host).config;
      applyStyle(); fillUi();
      if (st.active && st.playing && (old.rate !== P.rate || old.voice !== P.voice || old.pitch !== P.pitch || old.volume !== P.volume)) restartSoon();
      if (st.active && sentIdx >= 0) { sentIdx = -1; highlight(st.idx); }
    });
  } catch (e) { /* ignore */ }

  // ---- voices ---------------------------------------------------------------------------------------------------------
  function loadVoices() { try { voices = synth ? synth.getVoices() : []; } catch (e) { voices = []; } }
  if (synth) { loadVoices(); try { synth.addEventListener('voiceschanged', function () { loadVoices(); fillUi(); }); } catch (e) { /* ignore */ } }

  function chooseVoice() {
    var v = null;
    if (P.voice) for (var i = 0; i < voices.length; i++) if (voices[i].voiceURI === P.voice) { v = voices[i]; break; }
    return v || SR.pickVoice(voices, st.lang || '', navigator.language || '', badVoices);
  }
  // voices that did not speak here (Android lists voices whose data is not installed, or that cannot read the text, e.g. "Bodo India"
  // for English): skipped by the automatic choice and marked in the player's list for the rest of this page's life
  var badVoices = {}, voiceFails = 0, noStarts = [], clickFrom = -1;
  function speechHelp() { return RA.speechHelp ? RA.speechHelp(navigator.userAgent) : ''; }
  // Chrome and Brave let a page speak only after it has been clicked or typed in once: before that speak() does nothing at all (no error,
  // no events). Starting from the toolbar button, the shortcut or the menu does not count as a click in the page, so on a page you have
  // only scrolled (a Telegram chat, say) every voice "did not start" and each one used to be blamed in turn.
  function activated() { var a = navigator.userActivation; return !a || a.hasBeenActive !== false; }
  function waitForClick(from) {
    st.playing = false; stopSpeech(); clickFrom = from;
    setStatus('Click anywhere on the page (or press \u25b6) to start: the browser lets a page speak only after you have clicked in it.', true);
    fillUi();
  }
  window.addEventListener('pointerup', function (e) {
    if (clickFrom < 0 || !st.active || st.playing) return;
    if (ui && e.composedPath && e.composedPath().indexOf(ui.host) >= 0) return;   // the player's own buttons handle their click
    var from = clickFrom; clickFrom = -1;
    setTimeout(function () { if (st.active && !st.playing) speakFrom(from); }, 0);
  }, true);
  function voiceFailed(from, why) {
    var v = chooseVoice();
    if (why === 'nostart' && !activated()) return waitForClick(from);
    voiceFails++;
    if (why === 'nostart') {
      noStarts.push(v ? SR.voiceKey(v) : '');
      if (noStarts.length === 2) { try { synth.cancel(); synth.resume(); } catch (e) { /* ignore */ } }   // a stuck queue or a paused engine
      if (noStarts.length >= 3) {
        // three different voices did not even start: the tab's speech engine is stuck, not the voices; do not keep blaming them
        noStarts.forEach(function (k) { if (badVoices[k] && badVoices[k].why === 'nostart') delete badVoices[k]; });
        noStarts = []; voiceFails = 0;
        return fail('Speech did not start in this tab (three voices were tried). ' + speechHelp());
      }
    } else noStarts = [];
    if (!v || voiceFails > 6) return fail('Speech did not start on this device. ' + speechHelp());
    badVoices[SR.voiceKey(v)] = { t: Date.now(), lang: st.lang || '', why: why };
    P.voice = ''; saveSettings();                 // back to the automatic choice, which now skips this voice
    var nv = chooseVoice();
    if (!nv) return fail('The voice "' + v.name + '" did not speak on this device, and no other voice is left to try. ' + speechHelp());
    setStatus('The voice "' + v.name + '" did not speak on this device' + (why === 'error' ? '' : ' (its voice data is probably not installed, or it cannot read this language)') + ', so it was switched to "' + nv.name + '".');
    st.noticeUntil = Date.now() + 10000;
    speakFrom(from);
  }

  // ---- finding the text -----------------------------------------------------------------------------------------------
  var HARD = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, CANVAS: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, BUTTON: 1, VIDEO: 1, AUDIO: 1, HEAD: 1 };
  var SOFT = { NAV: 1, ASIDE: 1, FOOTER: 1, FORM: 1, DIALOG: 1 };
  var SOFTROLE = { navigation: 1, banner: 1, complementary: 1, contentinfo: 1, search: 1, dialog: 1, alert: 1, menu: 1, menubar: 1, toolbar: 1 };
  var BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,dd,dt,div,section,article,figcaption,tr,ul,ol,table,header,footer,aside,main,nav,form,details,summary,caption,body';
  var memo, vmemo, layerRoot = null;

  function skipped(el, soft) {
    if (!el) return true;
    var key = soft ? 1 : 0, m = memo[key];
    if (m.has(el)) return m.get(el);
    var r = false, tag = el.tagName;
    if (el === layerRoot) { m.set(el, false); return false; }   // a floating article (often aria-hidden / role=dialog itself): read it
    var inLayer = layerRoot && layerRoot.contains(el), role = el.getAttribute && el.getAttribute('role');
    if (inLayer && soft && (tag === 'DIALOG' || role === 'dialog' || role === 'alertdialog')) { r = el.parentElement ? skipped(el.parentElement, soft) : false; m.set(el, r); return r; }
    if (HARD[tag] || (el.getAttribute && el.getAttribute('aria-hidden') === 'true') || el.hasAttribute('hidden') || el.id === 'mesra-host') r = true;
    else if (soft && (SOFT[tag] || SOFTROLE[el.getAttribute('role')] || (P.skipCode && tag === 'PRE') || (P.skipTables && tag === 'TABLE'))) r = true;
    else if (el.parentElement) r = skipped(el.parentElement, soft);
    m.set(el, r);
    return r;
  }

  function visible(el) {
    if (vmemo.has(el)) return vmemo.get(el);
    var r = true;
    try {
      var cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.visibility === 'collapse') r = false;
      else if (cs.display === 'contents') r = el.parentElement ? visible(el.parentElement) : true;
      else {
        var rects = el.getClientRects();
        r = rects.length > 0 && (rects[0].width > 1 || rects[0].height > 1);
      }
    } catch (e) { r = true; }
    vmemo.set(el, r);
    return r;
  }

  var blockIds = new WeakMap(), nextBlock = 1;
  function blockOf(el) {
    var b = el.closest ? el.closest(BLOCK) : null;
    if (!b) return 0;
    var id = blockIds.get(b);
    if (!id) { id = nextBlock++; blockIds.set(b, id); }
    return id;
  }

  var ROOT_SELS = ['article', '[role=main]', 'main', '#content', '.post-content', '.entry-content', '.article-body', '.article', '.post', '#main'];
  function pickIn(scope, min) {
    var sels = (window.__mesraRoots || []).concat(ROOT_SELS), best = null, bestLen = min;
    for (var i = 0; i < sels.length; i++) {
      var list = scope.querySelectorAll(sels[i]);
      for (var j = 0; j < list.length; j++) {
        if (skipped(list[j], false)) continue;
        var len = (list[j].innerText || '').length;
        if (len > bestLen) { best = list[j]; bestLen = len; }
      }
    }
    return best;
  }

  // A floating article (a post opened in a pop-up over the feed, a modal reader view...): the outermost fixed-position element
  // under most of the middle of the window, if it covers a good part of it and holds real text. Sites often mark these
  // aria-hidden or role=dialog, which the normal search skips, so without this the reader read the page BEHIND the article.
  function floatingLayer() {
    var W = window.innerWidth, H = window.innerHeight;
    if (!W || !H || !document.elementFromPoint) return null;
    var pts = [[0.5, 0.4], [0.5, 0.55], [0.36, 0.5], [0.64, 0.5], [0.5, 0.7]], seen = [], counts = [];
    pts.forEach(function (pt) {
      var el = document.elementFromPoint(W * pt[0], H * pt[1]), top = null;
      if (!el || el.id === 'mesra-host' || (el.closest && el.closest('#mesra-host'))) return;
      for (var e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        var pos = ''; try { pos = getComputedStyle(e).position; } catch (x) { /* ignore */ }
        if (pos === 'fixed') top = e;
      }
      if (!top) return;
      var k = seen.indexOf(top);
      if (k < 0) { seen.push(top); counts.push(1); } else counts[k]++;
    });
    var best = null, n = 0;
    for (var i = 0; i < seen.length; i++) if (counts[i] > n) { n = counts[i]; best = seen[i]; }
    if (!best || n < 3) return null;
    var r = best.getBoundingClientRect();
    if (r.width < W * 0.4 || r.height < H * 0.5) return null;
    if ((best.innerText || '').replace(/\s+/g, ' ').length < 300) return null;
    return best;
  }

  function pickRoot() {
    layerRoot = null; st.layer = '';
    if (P.scope === 'page') return document.body;
    var normal = pickIn(document, 299), ov = null;
    try { ov = floatingLayer(); } catch (e) { ov = null; }
    // a fixed app shell that holds the article anyway is not a floating layer
    if (ov && (ov.contains(normal) || (normal && normal.contains(ov)))) ov = null;
    if (!ov) return normal || document.body;
    if (st.useBehind) { st.layer = 'behind'; return normal || document.body; }
    layerRoot = ov; memo = [new Map(), new Map()];   // the skip rules change inside the layer
    st.layer = 'over';
    return pickIn(ov, 199) || ov;
  }

  function textNodes(root, range, soft) {
    var out = [];
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      if (range && !range.intersectsNode(n)) continue;
      if (!n.data || !/\S/.test(n.data)) continue;
      var el = n.parentElement;
      if (!el || skipped(el, soft) || !visible(el)) continue;
      var s = 0, e = n.data.length;
      if (range) { if (n === range.startContainer) s = range.startOffset; if (n === range.endContainer) e = range.endOffset; }
      if (e <= s) continue;
      out.push({ node: n, t: n.data.slice(s, e), base: s, b: blockOf(el) });
    }
    return out;
  }

  // Text selected inside a form field. window.getSelection() is empty for <textarea> / <input>, and editors such as CodeMirror 5
  // (PeakD drafts) keep the selection in a hidden textarea whose value *is* the selected text, so read the focused field's own
  // selection. (A selection in a contenteditable, e.g. Gmail or CodeMirror 6, is a normal DOM selection and needs none of this.)
  function fieldText() {
    var el = document.activeElement, guard = 0;
    while (el && guard++ < 8) {
      if (el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
      else if (el.tagName === 'IFRAME') {
        var d = null; try { d = el.contentDocument; } catch (e) { /* cross-origin */ }
        if (d && d.activeElement && d.activeElement !== d.body) el = d.activeElement; else break;
      } else break;
    }
    if (!el || el.nodeType !== 1) return '';
    if (el.tagName !== 'TEXTAREA' && !(el.tagName === 'INPUT' && /^(text|search|url|email|tel)?$/i.test(el.type || ''))) return '';
    var v = el.value || '', a = null, b = null;
    try { a = el.selectionStart; b = el.selectionEnd; } catch (e) { /* ignore */ }
    return a != null && b > a ? v.slice(a, b) : '';
  }

  // mode: 'selection' | 'page' | 'auto' (selection if there is one, else page). Returns false if there is nothing to read.
  // ---- comments below the article ----
  // The article root rarely holds the comments, so in page mode the comment section that is open on screen is read after it:
  // mes.fm's Hive comments tab (drawn into the page) and FastComments widgets (an iframe from fastcomments.com: its text comes from the
  // same public endpoint the widget itself calls, fetched before reading starts, and a box is drawn over the widget while it is read).
  function fcFrames() {
    var out = [];
    document.querySelectorAll('iframe[src*="fastcomments.com/embed"]').forEach(function (f) {
      var c = RA.fcConfig(f.src);
      if (c && f.getClientRects().length && f.getBoundingClientRect().height > 40) out.push({ frame: f, cfg: c });
    });
    return out;
  }
  function fetchComments() {
    var fr = fcFrames();
    if (!fr.length) return Promise.resolve([]);
    return Promise.all(fr.map(function (x) {
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, tm = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
      return fetch(RA.fcApiUrl(x.cfg), { credentials: 'omit', signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { clearTimeout(tm); return { frame: x.frame, paras: RA.fcParas(j) }; })
        .catch(function () { clearTimeout(tm); return { frame: x.frame, paras: [] }; });
    }));
  }
  // mes.fm's "Hive comments" tab: only who wrote each reply and what it says (not the sort / log-in / vote / payout controls)
  function hiveItems(root) {
    var pane = document.getElementById('mes-hive-comments'), out = [];
    if (!pane || (root && root.contains(pane)) || skipped(pane, false) || !visible(pane)) return out;
    var list = pane.querySelector('.mhc-list');
    if (!list) return out;
    var cs = list.querySelectorAll('.mhc-c');
    if (!cs.length) { list.querySelectorAll('.mhc-empty').forEach(function (e) { out = out.concat(textNodes(e, null, false)); }); return out; }
    out.push({ node: null, t: cs.length === 1 ? '1 Hive comment.' : cs.length + ' Hive comments.', base: 0, b: 'hv' });
    cs.forEach(function (c) {
      var who = c.querySelector(':scope > .mhc-b > .mhc-h > a'), body = c.querySelector(':scope > .mhc-b > .mhc-body');
      if (who) out = out.concat(textNodes(who, null, false));
      if (body) out = out.concat(textNodes(body, null, true));
    });
    return out;
  }
  function commentItems(root, fc) {
    var out = hiveItems(root);
    (fc || []).forEach(function (x, k) {
      if (!x.frame.isConnected) return;
      x.paras.forEach(function (t, i) { out.push({ node: null, t: t, base: 0, b: 'fc' + k + ':' + i, box: x.frame }); });
    });
    return out;
  }

  function collect(mode, pre, fc) {
    memo = [new Map(), new Map()]; vmemo = new Map(); st.shadows = [];
    var sel = window.getSelection(), items, startPos = 0, caret = null;
    var hasSel = sel && sel.rangeCount && !sel.isCollapsed && /\S/.test(sel.toString());
    var ft = hasSel ? '' : fieldText();
    if (mode === 'auto') mode = (hasSel || /\S/.test(ft)) ? 'selection' : 'page';
    var hk = null;
    if (!pre && (mode === 'page' || (mode === 'selection' && !hasSel && !/\S/.test(ft)))) hk = hookItems();
    if (hk && hk.items.length) { pre = null; items = hk.items; mode = 'page'; caret = null; }
    else if (pre) { items = pre; mode = 'page'; }   // a Google Doc: the text came from its export
    else if (mode === 'selection') {
      if (hasSel) {
        var r = sel.getRangeAt(0), root = r.commonAncestorContainer;
        items = textNodes(root.nodeType === 1 ? root : root.parentNode, r, false);
      } else if (/\S/.test(ft)) items = [{ node: null, t: ft, base: 0, b: 0 }];   // field text has no DOM nodes to highlight, like the page title
      else return false;
    } else {
      if (sel && sel.rangeCount && sel.isCollapsed && sel.anchorNode && sel.anchorNode.nodeType === 3) caret = { node: sel.anchorNode, off: sel.anchorOffset };
      var root = pickRoot();
      items = textNodes(root, null, true);
      if (!items.length && P.scope !== 'page') { root = document.body; items = textNodes(root, null, true); }
      items = items.concat(commentItems(root, fc));
      if (P.readTitle && document.title) items.unshift({ node: null, t: document.title, base: 0, b: -1 });
    }
    if (!items.length) return false;
    var map = RA.buildText(items);
    if (!map.text) return false;
    var tk = SR.tokenize(map.text);
    if (tk.text !== map.text) {   // cleanText changed something (should not happen): keep the offsets honest by tokenizing the cleaned text only for speech
      return false;
    }
    st.map = map; st.nodes = items.map(function (i) { return i.node; }); st.boxes = items.map(function (i) { return i.box || null; }); st.key = ++keyN; st.panelOver = null;
    st.hook = !!(hk && hk.items.length && items === hk.items);
    st.selText = mode === 'selection' && hasSel ? sel.toString().trim() : ''; st.words = tk.words; st.starts = tk.sentStarts; st.text = tk.text; st.mode = mode; st.docs = !!pre;
    st.lang = SR.detectLang(tk.text) || (document.documentElement.lang || '').toLowerCase();
    st.idx = 0;
    if (hk && hk.start) {
      for (var hi = 0; hi < st.nodes.length; hi++) {
        var nd = st.nodes[hi], rel = 0;
        try { rel = hk.start === nd ? 16 : hk.start.compareDocumentPosition(nd); } catch (e) { rel = 0; }
        if (rel & 16 || (rel & 4 && !(rel & 1))) { var hp = map.first[hi]; if (hp >= 0) { var hw = SR.wordAtChar(st.words, hp), hs = SR.sentenceStartAt(st.starts, hw); st.idx = hs >= 0 ? st.starts[hs] : hw; } break; }
      }
    }
    if (caret) {
      for (var i = 0; i < st.nodes.length; i++) if (st.nodes[i] === caret.node) {
        var p = RA.posOf(map, i, caret.off);
        if (p >= 0) st.idx = SR.sentenceStartAt(st.starts, SR.wordAtChar(st.words, p)) >= 0 ? st.starts[SR.sentenceStartAt(st.starts, SR.wordAtChar(st.words, p))] : 0;
        break;
      }
    }
    return st.words.length > 0;
  }

  // ---- highlighting ---------------------------------------------------------------------------------------------------
  function applyStyle() {
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'mesra-style'; (document.head || document.documentElement).appendChild(styleEl); }
    styleEl.textContent =
      '::highlight(mesra-sentence){background-color:' + P.sentenceColor + ';color:' + RA.contrastText(P.sentenceColor) + '}' +
      '::highlight(mesra-word){background-color:' + P.wordColor + ';color:' + RA.contrastText(P.wordColor) + '}';
    // text inside a shadow root (mes.fm/docx) is styled only by that root's own sheets
    shadowStyles.forEach(function (x) { x.remove(); }); shadowStyles = [];
    (st.shadows || []).forEach(function (r) { try { var c = styleEl.cloneNode(true); c.removeAttribute('id'); r.appendChild(c); shadowStyles.push(c); } catch (e) { /* ignore */ } });
  }
  var shadowStyles = [];
  // node-less text with an element to point at (Google Docs' own text boxes): a box drawn over that element
  var boxEl = null;
  function boxShow(el) {
    if (!el || !el.isConnected || !P.highlightSentence && !P.highlightWord) { boxHide(); return; }
    var r = el.getBoundingClientRect();
    if (!r.width && !r.height) { boxHide(); return; }
    if (!boxEl) { boxEl = document.createElement('div'); boxEl.id = 'mesra-box'; document.documentElement.appendChild(boxEl); }
    boxEl.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483646;border-radius:3px;mix-blend-mode:multiply;background:' + P.wordColor + ';opacity:.55;left:' + (r.left - 2) + 'px;top:' + (r.top - 1) + 'px;width:' + (r.width + 4) + 'px;height:' + (r.height + 2) + 'px';
    var vh = window.innerHeight;
    if (P.autoScroll && (r.top < 70 || r.bottom > vh - 160) && Date.now() - userScrollAt > 4000 && el.scrollIntoView) { lastScrollAt = Date.now(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  function boxHide() { if (boxEl) { boxEl.remove(); boxEl = null; } }

  function rangeFor(a, b) {
    var m = st.map, s = RA.locate(m, a), e = RA.locate(m, b - 1);
    if (!s || !e) return null;
    var ns = st.nodes[s.item], ne = st.nodes[e.item];
    if (!ns || !ne || !ns.isConnected || !ne.isConnected) return null;
    var r = document.createRange();
    try { r.setStart(ns, Math.min(s.off, ns.data.length)); r.setEnd(ne, Math.min(e.off + 1, ne.data.length)); } catch (x) { return null; }
    return r;
  }

  function clearHighlight() {
    try { if (window.CSS && CSS.highlights) { CSS.highlights.delete('mesra-word'); CSS.highlights.delete('mesra-sentence'); } } catch (e) { /* ignore */ }
    sentIdx = -1; panelMark(-1);
  }

  function highlight(i) {
    if (!st.words || !st.words[i]) return;
    panelMark(i);
    if (st.boxes && st.boxes.some(Boolean)) { var lw = RA.locate(st.map, st.words[i].s); boxShow(lw ? st.boxes[lw.item] : null); }
    if (!(window.CSS && CSS.highlights && window.Highlight)) return;
    var w = st.words[i], k = SR.sentenceStartAt(st.starts, i);
    if (P.highlightSentence) {
      if (k !== sentIdx) {
        sentIdx = k;
        var a = st.words[st.starts[k]].s, endW = k + 1 < st.starts.length ? st.starts[k + 1] - 1 : st.words.length - 1;
        var sr = rangeFor(a, st.words[endW].e);
        if (sr) { var h = new Highlight(sr); h.priority = 1; CSS.highlights.set('mesra-sentence', h); } else CSS.highlights.delete('mesra-sentence');
      }
    } else CSS.highlights.delete('mesra-sentence');
    var wr = rangeFor(w.s, w.e);
    if (P.highlightWord && wr) { var hw = new Highlight(wr); hw.priority = 2; CSS.highlights.set('mesra-word', hw); } else CSS.highlights.delete('mesra-word');
    if (P.autoScroll && (wr || sentIdx >= 0)) follow(wr || rangeFor(w.s, w.e));
  }

  function follow(r) {
    if (!r) return;
    var now = Date.now();
    if (now - userScrollAt < 4000 || now - lastScrollAt < 350) return;
    var rect = r.getBoundingClientRect();
    var top = P.playerPosition === 'top' && !pipWin ? 140 : 70, bottom = window.innerHeight - (P.playerPosition === 'top' || pipWin ? 70 : 160);
    if (rect.height && (rect.top < top || rect.bottom > bottom)) {
      lastScrollAt = now;
      var el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
  ['wheel', 'touchmove'].forEach(function (t) { window.addEventListener(t, function () { if (st.active) userScrollAt = Date.now(); }, { passive: true, capture: true }); });

  // ---- speaking ---------------------------------------------------------------------------------------------------------
  function clearTimers() { for (var k in timers) { clearTimeout(timers[k]); } timers = {}; }

  function stopSpeech() { st.gen++; clearTimers(); keep = []; try { synth.cancel(); } catch (e) { /* ignore */ } }

  function speakFrom(i, retry) {
    if (!synth) return fail('This browser has no speech synthesis.');
    if (!activated()) return waitForClick(i);
    clickFrom = -1;
    try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }   // a paused engine queues new speech forever
    var gen = ++st.gen;
    clearTimers(); try { synth.cancel(); } catch (e) { /* ignore */ }
    keep = [];
    st.playing = true; st.idx = i; fillUi();
    queueChunk(i, gen, true, retry || 0);
  }

  function queueChunk(from, gen, first, retry) {
    var chunk = SR.speechChunk(st.words, st.text, from, 200);
    if (!chunk) return;
    var u = new SpeechSynthesisUtterance(chunk.text), v = chooseVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else if (st.lang) u.lang = st.lang;
    u.rate = P.rate; u.pitch = P.pitch; u.volume = P.volume;
    var heard = false, startedAt = 0;
    keep.push(u); if (keep.length > 4) keep.shift();

    u.onstart = function () {
      if (gen !== st.gen) return;
      heard = true; noStarts = []; startedAt = Date.now(); st.chunk = chunk; st.idx = chunk.a; st.estimated = false;
      clearTimeout(timers.watch);
      highlight(chunk.a); fillUi();
      if (chunk.b < st.words.length) queueChunk(chunk.b, gen, false, 0);   // the next sentence waits in the queue: no gap
      timers.est = setTimeout(function () { if (gen === st.gen && !st.gotBoundary) estimate(chunk, gen, startedAt); }, 900);
    };
    u.onboundary = function (e) {
      if (gen !== st.gen) return;
      if (e.name && e.name !== 'word') return;
      st.gotBoundary = true; chunk.gotB = true; st.estimated = false; clearTimeout(timers.est); clearTimeout(timers.estStep);
      var i = SR.wordAtChar(st.words, chunk.start + e.charIndex);
      if (i < chunk.a) i = chunk.a; if (i >= chunk.b) i = chunk.b - 1;
      st.idx = i; highlight(i); fillProgress();
    };
    u.onend = function () {
      if (gen !== st.gen) return;
      clearTimeout(timers.estStep); clearTimeout(timers.watch);
      var why = SR.speechFailure({ started: heard, ms: heard ? Date.now() - startedAt : 0, expectMs: SR.speechEstimateMs(st.words, chunk.a, chunk.b, P.rate), words: chunk.b - chunk.a, boundary: !!chunk.gotB });
      if (why) return voiceFailed(chunk.a, why);
      if (chunk.b - chunk.a >= 3) voiceFails = 0;
      if (chunk.b >= st.words.length) done();
    };
    u.onerror = function (e) {
      if (gen !== st.gen) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      if (e && e.error === 'not-allowed') return waitForClick(chunk.a);
      if (SR.speechFailure({ error: e && e.error, started: heard })) return voiceFailed(chunk.a, 'error');
      fail('The voice stopped (' + (e && e.error || 'error') + '). Try another voice in the player.');
    };
    try { synth.speak(u); } catch (x) { fail('Could not start speaking.'); return; }
    if (first) {
      timers.watch = setTimeout(function () {
        if (gen !== st.gen || heard) return;
        if (retry < 1) speakFrom(from, retry + 1);
        else voiceFailed(from, 'nostart');
      }, 3500);
    }
  }

  // voices that never send word events: step through the words on a timer so the highlight still follows
  function estimate(chunk, gen, t0) {
    st.estimated = true; fillUi();
    var i = chunk.a, t = 0;
    (function step() {
      if (gen !== st.gen || !st.playing || i >= chunk.b) return;
      st.idx = i; highlight(i); fillProgress();
      t = SR.speechDelay(st.words[i].w, P.rate); i++;
      timers.estStep = setTimeout(step, t);
    })();
  }

  var restartTimer = 0;
  function restartSoon() { clearTimeout(restartTimer); restartTimer = setTimeout(function () { if (st.active && st.playing) speakFrom(st.idx); }, 250); }

  // a page that hands over its text a part at a time (mes.fm/pdf: a few pages) is asked for the next part at the end of this one
  function moreFromHook() {
    var src = window.__mesraSource;
    if (!st.hook || !src || typeof src.more !== 'function') return false;
    var gen = st.gen, key = st.key;
    setStatus('Getting the next pages…');
    Promise.resolve().then(function () { return src.more(); }).then(function (ok) {
      if (!st.active || gen !== st.gen || key !== st.key) return;
      if (!ok || !collect('page')) { finish(); return; }
      setStatus(''); sentIdx = -1; applyText(); speakFrom(st.idx);
    }, function () { if (st.active && gen === st.gen) finish(); });
    return true;
  }
  function done() { if (!moreFromHook()) finish(); }
  function finish() {
    st.playing = false; st.idx = st.words ? st.words.length - 1 : 0; clearHighlight(); fillUi();
    if (P.closeWhenDone) stopAll();
  }
  function fail(msg) { st.playing = false; stopSpeech(); setStatus(msg, true); fillUi(); }

  function pause() { if (!st.playing) return; st.playing = false; stopSpeech(); fillUi(); }
  function resume() { if (!st.active || st.playing) return; speakFrom(st.idx); }
  function toggle() { if (!st.active) return; if (st.playing) pause(); else resume(); }
  function jumpSentence(dir) {
    if (!st.active || !st.words) return;
    var n = st.words.length, i = st.idx;
    i = dir < 0 ? SR.prevSentenceStart(st.starts, i) : SR.nextSentenceStart(st.starts, i, n);
    if (dir > 0 && i <= st.idx) return;
    st.idx = Math.max(0, Math.min(n - 1, i)); sentIdx = -1;
    if (st.playing) speakFrom(st.idx); else { highlight(st.idx); fillUi(); }
  }
  function setRate(r) {
    r = Math.round(Math.min(4, Math.max(0.5, r)) * 20) / 20;
    P.rate = r; saveSettings(); fillUi(); if (st.playing) restartSoon();
  }

  // ---- text size of the page being read: only the elements holding the text we read are scaled, and every original is put back --------
  var scaled = [];
  function restoreText() {
    scaled.forEach(function (o) { try { o.el.style.fontSize = o.fs; o.el.style.lineHeight = o.lh; } catch (e) { /* node gone */ } });
    scaled = [];
  }
  function applyText() {
    restoreText();
    var k = P.textScale || 1;
    if (Math.abs(k - 1) < 0.01 || !st.nodes) { paintText(); return; }
    var els = [], seen = new Set(), i, el;
    for (i = 0; i < st.nodes.length; i++) { el = st.nodes[i].parentElement; if (el && !seen.has(el)) { seen.add(el); els.push(el); } }
    var info = els.map(function (e) {   // read every size first, then write: scaling a parent must not change what its children report
      var cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight);
      return { el: e, fs: e.style.fontSize, lh: e.style.lineHeight, px: parseFloat(cs.fontSize), lpx: isNaN(lh) ? 0 : lh };
    });
    info.forEach(function (o) {
      if (!o.px) return;
      scaled.push({ el: o.el, fs: o.fs, lh: o.lh });
      o.el.style.setProperty('font-size', (o.px * k).toFixed(2) + 'px', 'important');
      if (o.lpx) o.el.style.setProperty('line-height', (o.lpx * k).toFixed(2) + 'px', 'important');
    });
    paintText();
  }
  function paintText() { if (ui) { var k = Math.round((P.textScale || 1) * 100); ui.sh.querySelector('.tsm').title = 'Smaller text on the page (now ' + k + '%)'; ui.sh.querySelector('.tsp').title = 'Larger text on the page (now ' + k + '%)'; } }
  function setTextScale(k) {
    k = Math.round(Math.min(2.5, Math.max(0.7, k)) * 10) / 10;
    P.textScale = k; saveSettings(); applyText();
    if (st.active && st.idx != null) { sentIdx = -1; highlight(st.idx); }
  }

  function go() {
    st.active = true; st.playing = false; st.gotBoundary = false; sentIdx = -1;
    applyStyle();
    loadUi(function () { buildUi(); fillUi(); applyText(); speakFrom(st.idx); });
  }
  // Google Docs: the page is a canvas, so there is no text in it for a page script. In order:
  //  1. the service worker reads the plain-text export (only if the person allowed docs.google.com + googleusercontent.com: the export
  //     redirects to *.googleusercontent.com, whose CORS answer a page fetch with cookies refuses; this was why 1.6-1.8 failed);
  //  2. the same-origin "mobilebasic" view of the document (HTML with every paragraph, sent with the person's own login);
  //  3. the export from the page itself (works if Google ever serves it without the redirect);
  //  4. the text Docs puts in its own page for screen readers / extensions (svg rect aria-labels, old DOM lines): only what is loaded.
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]); }
  function docsViaWorker(url) {
    return withTimeout(new Promise(function (res) {
      try { chrome.runtime.sendMessage({ mesra: 'docsFetch', url: url }, function (r) { void chrome.runtime.lastError; res(r && r.ok && r.text ? r.text : null); }); } catch (e) { res(null); }
    }), 20000);
  }
  function getText(url) {
    return withTimeout(fetch(url, { credentials: 'include' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).catch(function () { return null; }), 20000);
  }
  function docsDom() {
    var out = [], b = 0;
    var rects = document.querySelectorAll('.kix-canvas-tile-content rect[aria-label]');
    if (rects.length) {
      var lastG = null;
      Array.prototype.forEach.call(rects, function (r) {
        var t = r.getAttribute('aria-label'); if (!t || !/\S/.test(t)) return;
        var g = r.closest('g[role=paragraph]') || r.parentNode; if (g !== lastG) { b++; lastG = g; }
        out.push({ node: null, t: t, base: 0, b: b, box: r });
      });
      return out;
    }
    var lines = document.querySelectorAll('.kix-lineview-text-block, .kix-paragraphrenderer');
    if (lines.length) { memo = [new Map(), new Map()]; vmemo = new Map(); Array.prototype.forEach.call(document.querySelectorAll('.kix-paginateddocumentplugin, .kix-appview-editor'), function (r) { if (!out.length) out = textNodes(r, null, false); }); }
    return out;
  }
  async function fetchDoc(cb) {
    var u = RA.docsUrls(location.href), t;
    if (!u) return cb(null, 'none');
    t = await docsViaWorker(u.exportTxt);
    if (t) { var it = RA.docsItems(t); if (it.length) return cb(it, 'export'); }
    t = await getText(u.mobile);
    if (t) { var paras = RA.docsHtmlParas(t); if (paras.length) return cb(RA.parasToItems(paras), 'mobile'); }
    t = await getText(u.exportTxt);
    if (t && !/^\s*</.test(t)) { var it2 = RA.docsItems(t); if (it2.length) return cb(it2, 'export'); }
    var dom = docsDom();
    cb(dom.length ? dom : null, dom.length ? 'dom' : 'none');
  }
  // a page can hand the reader its own text (mes.fm/pdf, mes.fm/docx, the extension's file reader):
  // window.__mesraSource = { roots: function () -> [Element | ShadowRoot], start: function () -> Node or null (start reading here) }
  function hookItems() {
    var src = window.__mesraSource;
    if (!src || typeof src.roots !== 'function') return null;
    var roots = []; try { roots = src.roots() || []; } catch (e) { roots = []; }
    var items = [];
    st.shadows = [];
    roots.forEach(function (r) {
      if (!r) return;
      var rn = r.nodeType === 11 ? r : (r.getRootNode ? r.getRootNode() : null);
      if (rn && rn.nodeType === 11 && st.shadows.indexOf(rn) < 0) st.shadows.push(rn);
      items = items.concat(textNodes(r, null, false));
    });
    var start = null; try { start = src.start ? src.start() : null; } catch (e) { start = null; }
    return { items: items, start: start };
  }
  function begin(mode) {
    if (st.active) stopSpeech();
    loadSettings(function () {
      var hasSel = window.getSelection && !window.getSelection().isCollapsed && /\S/.test(String(window.getSelection()));
      var did = window.__mesraSite ? '' : RA.docsId(location.href);
      if (did && !hasSel) {
        showNote('MES Read Aloud: loading this Google Doc…', 1500);
        fetchDoc(function (items, how) {
          if (!items || !collect('page', items)) { showNothing('docs'); return; }
          st.docsHow = how;
          go();
          if (how === 'dom') setTimeout(function () { setStatus('Read from the part of the Doc that is loaded. For the whole Doc, allow Google Docs in the toolbar popup.'); st.noticeUntil = Date.now() + 8000; }, 50);
        });
        return;
      }
      var pageMode = mode === 'page' || (mode === 'auto' && !hasSel);
      if (pageMode && !window.__mesraSource && fcFrames().length) {
        fetchComments().then(function (fc) { if (!collect(mode, null, fc)) { showNothing(); return; } go(); });
        return;
      }
      if (!collect(mode)) { showNothing(); return; }
      go();
    });
  }
  window.__mesraBegin = begin;
  window.__mesraStop = function () { stopAll(); };

  // a new selection made while the player is open: offer to read it (no need for the right-click menu or the toolbar button)
  function selCheck() {
    if (!ui || !ui.rs) return;
    var sel = window.getSelection(), t = sel && !sel.isCollapsed ? String(sel).trim() : '';
    ui.rs.hidden = !(st.active && t && (st.mode !== 'selection' || t !== st.selText));
  }
  document.addEventListener('selectionchange', function () { clearTimeout(selCheck.t); selCheck.t = setTimeout(selCheck, 150); });

  function stopAll() {
    if (st.hook && window.__mesraSource && typeof window.__mesraSource.stop === 'function') { try { window.__mesraSource.stop(); } catch (e) { /* ignore */ } }
    st.hook = false;
    stopSpeech(); clearHighlight(); st.active = false; st.playing = false; st.words = null; st.map = null; restoreText(); st.nodes = null;
    closePip();
    if (ui) { ui.host.remove(); ui = null; }
    if (styleEl) { styleEl.remove(); styleEl = null; }
    shadowStyles.forEach(function (x) { x.remove(); }); shadowStyles = []; boxHide();
    if (darkOn) setDark(false, false);   // the dark page only lasts while the player is open (the site choice is kept for next time); left behind, it stacked with the Dark Mode extension's invert and the two cancelled out
  }

  // ---- the player -----------------------------------------------------------------------------------------------------
  var CSS_UI = '*{box-sizing:border-box}:host{all:initial}.p{position:fixed;left:50%;transform:translateX(-50%);z-index:2147483647;width:var(--pw,min(640px,calc(100vw - 20px)));max-width:calc(100vw / var(--z,1) - 10px);background:#1f2023;color:#f2f2f2;border:1px solid #3a3c41;border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.45);font:13px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:8px 10px 10px;zoom:var(--z,1)}' +
    '.p.bottom{bottom:12px}.p.top{top:12px}.bar{height:18px;cursor:pointer;margin:-2px 0 4px;position:relative;touch-action:none;outline:none}.bar::before{content:"";position:absolute;left:0;right:0;top:6px;height:6px;border-radius:3px;background:#3a3c41;transition:top .1s,height .1s}.bar:hover::before,.bar.drag::before,.bar:focus-visible::before{top:5px;height:8px}.fill{position:absolute;left:0;top:6px;height:6px;border-radius:3px;background:#4cc38a;width:0;pointer-events:none;transition:top .1s,height .1s}.bar:hover .fill,.bar.drag .fill,.bar:focus-visible .fill{top:5px;height:8px}.thumb{position:absolute;top:2px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:#f2f2f2;box-shadow:0 1px 4px rgba(0,0,0,.5);left:0;opacity:0;pointer-events:none;transition:opacity .1s}.bar:hover .thumb,.bar.drag .thumb,.bar:focus-visible .thumb{opacity:1}.bar:focus-visible::before{box-shadow:0 0 0 2px #4cc38a}.btip{position:absolute;bottom:20px;transform:translateX(-50%);max-width:320px;width:max-content;background:#0f1012;color:#f2f2f2;border:1px solid #3a3c41;border-radius:8px;padding:5px 8px;font-size:12px;line-height:1.35;pointer-events:none;white-space:normal;display:none;z-index:3}.btip b{color:#4cc38a;font-weight:600;display:block}.bar:hover .btip,.bar.drag .btip{display:block}.p.pip .btip{bottom:auto;top:20px}.lay{font-size:12px;padding:0 10px;background:#2b3a67;height:28px}.lay[hidden]{display:none}' +
    '.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}button{all:unset;cursor:pointer;min-width:34px;height:34px;border-radius:8px;display:flex;align-items:center;justify-content:center;font:600 16px/1 system-ui,sans-serif;color:#f2f2f2;background:#2c2e33;padding:0 8px;text-align:center}' +
    'button:hover,button:focus-visible{background:#3d4047;outline:none}button.pl{background:#15803d;min-width:44px}button.pl:hover{background:#1a9a49}select{font:inherit;background:#2c2e33;color:#f2f2f2;border:1px solid #3a3c41;border-radius:8px;height:34px;padding:0 6px;max-width:170px}' +
    '.rate{min-width:54px;font-size:13px}.st{margin-left:auto;color:#aab0b8;font-size:12px;text-align:right;min-width:90px}.st.err{color:#ff9b8f}.sp{flex:1}' +
    '.grip{cursor:grab;min-width:22px;padding:0 2px;color:#8a919a;letter-spacing:-2px}.p.dragging,.p.dragging .grip{cursor:grabbing}.p{touch-action:none}' +
    '.volr{width:74px;height:34px;margin:0 2px;accent-color:#4cc38a;cursor:pointer;background:transparent}.vol svg{display:block}.vol.muted{color:#ff9b8f}' +
    '.rs{background:#1f6f43;font-size:13px;padding:0 12px}.rs[hidden]{display:none}.dk.on{background:#2b3a67}.dml{margin-left:auto;display:flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:7px;color:#aab0b8;font:500 12px/1 system-ui,sans-serif;text-decoration:none;background:transparent;border:1px solid #3a3c41}.dml:hover,.dml:focus-visible{color:#f2f2f2;background:#2b3a67;border-color:#2b3a67;outline:none}.p.flip:not(.pip){filter:invert(1) hue-rotate(180deg)}.hl.on{background:#4a4220}.hl i{font-style:normal;padding:0 4px;border-radius:3px;font-size:13px}.hl.on i{background:#ffd54a;color:#000}.hl:not(.on) i{text-decoration:line-through;color:#9aa0a8}' +
    '.p.moved{left:var(--x);top:var(--y);bottom:auto;transform:none}' +
    '.rz{position:absolute;right:0;bottom:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none;border-radius:0 0 13px 0;color:#8a919a;background:linear-gradient(135deg,transparent 50%,currentColor 50%,currentColor 58%,transparent 58%,transparent 70%,currentColor 70%,currentColor 78%,transparent 78%);opacity:.7}.rz:hover{opacity:1}.p.pip .rz,.p.min .rz{display:none}' +
    '.p.pip,.p.pip.moved{zoom:1;position:static;left:auto;top:auto;bottom:auto;transform:none;width:100%;max-width:none;border:0;border-radius:0;box-shadow:none}.p.pip .grip,.p.pip .mini{display:none}.pip-b.on{background:#1a4d6b}' +
    '.tp{display:none;margin:0 0 8px;border:1px solid #3a3c41;border-radius:10px;background:#17181a;overflow:hidden}.tp.on{display:block}.p.min .tp,.p.pip.vert .tp{display:none}' +
    '.p.pip:not(.vert){display:flex;flex-direction:column;height:100vh;box-sizing:border-box}.p.pip:not(.vert)>*{flex:none}.p.pip:not(.vert) .tp.on{display:flex;flex-direction:column;flex:1 1 auto;min-height:60px}.p.pip:not(.vert) .tp.on .tb{flex:1;height:auto}.p.pip .tgr,.p.pip .tpe{display:none}' +
    '.th{display:flex;align-items:center;gap:4px;padding:3px 6px;background:#25272b;color:#aab0b8;font-size:12px}.th b{flex:1;font-weight:600}.th button{min-width:28px;height:24px;font-size:13px;border-radius:6px;padding:0 6px}.tpb.on{background:#1a4d6b}' +
    '.tb{position:relative;height:var(--tbh,150px);min-height:56px;overflow:auto;padding:8px 12px;font-size:calc(16px * var(--tf,1));line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;color:#e6e6e6;user-select:text}.tb .w{cursor:pointer;border-radius:3px}.tb .w:hover{text-decoration:underline}.tb .s.cur{background:var(--sc);color:var(--sct);border-radius:3px}.tb .w.cur{background:var(--wc);color:var(--wct)}' +
    '.tgr{height:14px;cursor:ns-resize;touch-action:none;display:flex;align-items:center;justify-content:center;background:#25272b;border-top:1px solid #3a3c41}.tgr::before{content:"";width:44px;height:4px;border-radius:2px;background:#6a7078}.tgr:hover::before,.tgr:focus-visible::before,.tgr.on::before{background:#cfd3d8}.tgr:focus-visible{outline:none;background:#2f3237}.tpe.on{background:#1a4d6b}.tp.on{display:flex;flex-direction:column}.p.tgu .tgr{order:-1;border-top:0;border-bottom:1px solid #3a3c41}' +
    '.rap{max-width:200px;min-width:120px}.p.min .rap{display:none}' + (window.MESRAPick ? MESRAPick.css : '') +
    '.p.min{width:auto;padding:6px 8px}.p.min .bar,.p.min .row>*:not(.grip):not(.pl):not(.mini):not(.x){display:none}.p.min .row{flex-wrap:nowrap}' +
    // vertical player: the controls in a column at the side of the page, the text box beside them (left of the controls when docked right)
    '.ori.on{background:#1a4d6b}' +
    // vertical inside the pop-out window: a column of controls filling the (tall, narrow) window, as many buttons a row as fit
    '.p.pip.vert.vert{position:static;transform:none;width:100%;height:100vh;max-height:none;box-sizing:border-box;padding:8px}.p.pip.vert .row{grid-template-columns:repeat(auto-fill,minmax(34px,1fr))}.p.pip.vert .row>button{width:100%}' +
    '.p.vert{max-width:none;display:grid;grid-template-columns:auto;grid-template-rows:auto minmax(0,1fr);column-gap:8px;width:auto;max-height:calc((100vh - 24px) / var(--z,1));padding:8px}' +
    '.p.vert:not(.moved){left:auto;right:12px;top:50%;bottom:auto;transform:translateY(-50%)}.p.vert.dl:not(.moved){right:auto;left:12px}' +
    '.p.vert .bar,.p.vert .row{grid-column:1}.p.vert .bar{grid-row:1;margin:0 0 4px}' +
    '.p.vert .row{grid-row:2;display:grid;grid-template-columns:repeat(3,34px);grid-auto-flow:row dense;gap:4px;align-content:start;overflow-y:auto;overflow-x:hidden;min-height:0;scrollbar-width:thin}' +
    '.p.vert .row>button{min-width:0;width:34px;padding:0}.p.vert .row>.grip,.p.vert .row>select,.p.vert .row>.rap,.p.vert .row>.st,.p.vert .row>.lay,.p.vert .row>.rs,.p.vert .row>.dml{grid-column:1 / -1;width:auto;max-width:none;min-width:0;margin:0}' +
    '.p.vert .row>.volr{grid-column:span 2;width:100%;margin:0}.p.vert .row>.st{text-align:center;font-size:11px;min-height:14px}.p.vert .row>.dml{justify-content:center}.p.vert .row>.rate{font-size:12px}.p.vert .row>.grip{height:22px;letter-spacing:0}.p.vert .row>.lay,.p.vert .row>.rs{font-size:11px;height:auto;min-height:28px;padding:3px 4px;white-space:normal}' +
    '.p.vert .tpe{display:none}.p.vert .btip{top:20px;bottom:auto;transform:none;left:0!important;max-width:240px}.p.vert:not(.vl) .btip{left:auto!important;right:0}' +
    '.p.vert.vt{grid-template-columns:auto auto;height:calc((100vh - 24px) / var(--z,1))}' +
    '.p.vert.vt .tp{grid-column:1;grid-row:1 / span 2;margin:0;width:var(--tbw,380px);min-height:0;position:relative}' +
    '.p.vert.vt .bar,.p.vert.vt .row{grid-column:2}.p.vert.vt.vl .tp{grid-column:2}.p.vert.vt.vl .bar,.p.vert.vt.vl .row{grid-column:1}' +
    '.p.vert .tb{flex:1;height:auto;padding-left:20px}.p.vert .th{padding-left:16px}.p.vert.vl .tb{padding-left:12px;padding-right:20px}.p.vert.vl .th{padding-left:6px;padding-right:16px}' +
    '.p.vert .tgr,.p.vert.tgu .tgr{position:absolute;left:0;top:0;bottom:0;width:12px;height:auto;cursor:ew-resize;border:0;background:transparent;z-index:2}.p.vert .tgr::before{width:4px;height:44px}.p.vert.vl .tgr{left:auto;right:0}.p.vert .tgr:hover,.p.vert .tgr.on,.p.vert .tgr:focus-visible{background:rgba(255,255,255,.07)}';

  function buildUi() {
    if (ui) { ui.host.remove(); ui = null; }
    var h = document.createElement('div'); h.id = 'mesra-host';
    h.style.cssText = 'all:initial';
    var sh = h.attachShadow({ mode: 'closed' });
    sh.innerHTML = '<style>' + CSS_UI + '</style><div class="p ' + (P.playerPosition === 'top' ? 'top' : 'bottom') + '" role="region" aria-label="MES Read Aloud">' +
      '<div class="tp" role="region" aria-label="Text being read"><div class="th"><b class="tl">Text being read</b><button class="tsm2" title="Smaller text in this box" aria-label="Smaller text in the box">A&minus;</button><button class="tsp2" title="Larger text in this box" aria-label="Larger text in the box">A+</button><button class="tpe" title="Taller box: see more of the text" aria-label="Make the text box taller" aria-pressed="false"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></button><button class="tpx" title="Hide this box" aria-label="Hide the text box">&times;</button></div><div class="tb" tabindex="0"></div><div class="tgr" role="separator" aria-orientation="horizontal" aria-label="Text box height: drag, or use the Up and Down arrow keys" title="Drag to make the text box taller or shorter (double-click: normal height)" tabindex="0"></div></div>' +
      '<div class="bar" role="slider" tabindex="0" aria-label="Position in the text: click or drag to jump" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="fill"></div><div class="thumb"></div><div class="btip"></div></div>' +
      '<div class="rz" title="Drag to resize the player (double-click for normal size)" aria-label="Resize the player"></div>' +
      '<div class="row"><button class="grip" title="Drag to move the player (double-click to put it back)">&#8942;&#8942;</button><button class="prev" title="Previous sentence (Left arrow)">&#9198;</button><button class="pl" title="Pause / resume (Space)">&#9654;</button><button class="next" title="Next sentence (Right arrow)">&#9197;</button>' +
      '<button class="slow" title="Slower (Down arrow)">&minus;</button><button class="rate" title="Speed">1.0&times;</button><button class="fast" title="Faster (Up arrow)">+</button>' +
      '<button class="tsm" title="Smaller text on the page" aria-label="Smaller text">A&minus;</button><button class="tsp" title="Larger text on the page" aria-label="Larger text">A+</button>' +
      '<button class="tpb" title="Show / hide the text being read in a box above the player" aria-label="Show or hide the text box"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 6h16M4 11h16M4 16h10" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg></button><button class="vol" title="Mute / unmute"></button><input class="volr" type="range" min="0" max="1" step="0.05" title="Volume" aria-label="Volume">' +
      '<select class="voice" title="Voice"></select><select class="setup" title="Setup"></select>' +
      '<span class="st" aria-live="polite"></span><button class="lay" hidden></button><button class="rs" hidden title="Stop and read the text you just highlighted on the page">Read selection</button><button class="ori" aria-pressed="false"></button><button class="hl" title="Turn highlighting on / off (H)"><i>ab</i></button><button class="dk" title="Dark / light page: inverts the page colours (pictures and video keep theirs). Remembered for this site." aria-label="Dark or light page">&#9680;</button><button class="pip-b" title="Pop out into a floating window you can move anywhere, even outside the browser" aria-label="Pop out"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M3 5h18v14H3z" fill="none" stroke="currentColor" stroke-width="2"/><rect x="11" y="11" width="8" height="6" fill="currentColor"/></svg></button><button class="gear" title="Settings">&#9881;</button><button class="mini" title="Minimise to a small bar (M)">&#9662;</button><button class="x" title="Close (Esc)">&times;</button><a class="dml" href="https://mes.fm/dark-mode" target="_blank" rel="noopener" title="Like the dark page? MES Dark Mode (free extension) keeps pages dark even after you close this player">Dark Mode<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div></div>';
    var q = function (c) { return sh.querySelector(c); };
    if (window.__mesraSite) { var gearBtn = sh.querySelector('.gear'); if (gearBtn) gearBtn.style.display = 'none'; }   // the site player has no options page
    ui = { host: h, sh: sh, p: q('.p'), fill: q('.fill'), bar: q('.bar'), thumb: q('.thumb'), btip: q('.btip'), lay: q('.lay'), pl: q('.pl'), rate: q('.rate'), voice: q('.voice'), setup: q('.setup'), st: q('.st'), hl: q('.hl'), rs: q('.rs'), dk: q('.dk'), mini: q('.mini'), grip: q('.grip'), vol: q('.vol'), volr: q('.volr'), pipb: q('.pip-b'), tp: q('.tp'), tb: q('.tb'), tl: q('.tl'), tpb: q('.tpb'), wEls: null, curW: null, curS: null, tkey: 0 };
    if (window.MESRAPick) ui.pick = MESRAPick.attach(q('.voice'), { up: function () { return pipWin ? null : P.playerPosition !== 'top'; }, sample: 'This is how MES Read Aloud sounds with this voice.',
      voice: function (id) { for (var i = 0; i < voices.length; i++) if (voices[i].voiceURI === id) return voices[i]; return null; }, onPreview: function () { if (st.playing) pause(); } });
    q('.prev').onclick = function () { jumpSentence(-1); };
    q('.next').onclick = function () { jumpSentence(1); };
    ui.pl.onclick = toggle;
    q('.slow').onclick = function () { setRate(P.rate - 0.1); };
    q('.fast').onclick = function () { setRate(P.rate + 0.1); };
    ui.rate.onclick = function () { setRate(1); };
    q('.tsm').onclick = function () { setTextScale(P.textScale - 0.1); };
    q('.tsp').onclick = function () { setTextScale(P.textScale + 0.1); };
    q('.x').onclick = stopAll;
    ui.tpb.onclick = function () { st.panelOver = !panelVisible(); panelApply(); };
    q('.tpx').onclick = function () { st.panelOver = false; panelApply(); };
    q('.tsm2').onclick = function () { setPanelScale(P.panelScale - 0.1); };
    q('.tsp2').onclick = function () { setPanelScale(P.panelScale + 0.1); };
    // the text box height: drag the grip under it (or Up / Down on the focused grip), or the expand button for a tall box
    ui.tpe = q('.tpe'); ui.tgr = q('.tgr');
    ui.tpe.onclick = function () { uiTbBig = !uiTbBig; tbApply(); saveUi(); };
    var tg0 = null;
    ui.tgr.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      tg0 = { y: e.clientY, h: ui.tb.getBoundingClientRect().height / uiZoom, up: tbUp() };
      if (vertOn()) tg0 = { vert: true, x: e.clientX, w: ui.tp.getBoundingClientRect().width / uiZoom, left: !ui.p.classList.contains('vl'), pos: uiPos ? { x: uiPos.x, y: uiPos.y } : null };
      ui.tgr.classList.add('on');
      try { ui.tgr.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    });
    ui.tgr.addEventListener('pointermove', function (e) {
      if (!tg0) return;
      if (!(e.buttons & 1)) { endTg(); return; }
      if (tg0.vert) { tbwDrag(tg0, (e.clientX - tg0.x) / uiZoom); return; }
      // a player docked at the bottom grows upward, so dragging the grip up makes the box taller there
      var d = (e.clientY - tg0.y) / uiZoom;
      uiTbH = tbClamp(tg0.h + (tg0.up ? -d : d)); uiTbBig = false; tbApply();
    });
    function endTg() { if (tg0) { tg0 = null; ui.tgr.classList.remove('on'); saveUi(); } }
    ui.tgr.addEventListener('pointerup', endTg);
    ui.tgr.addEventListener('pointercancel', endTg);
    ui.tgr.addEventListener('lostpointercapture', endTg);
    ui.tgr.ondblclick = function () { if (vertOn()) { uiTbW = null; vertApply(); if (uiPos) place(uiPos, true); saveUi(); return; } uiTbH = null; uiTbBig = false; tbApply(); saveUi(); };
    ui.tgr.addEventListener('keydown', function (e) {
      var k = e.key, cur = ui.tb.getBoundingClientRect().height / uiZoom, n = null;
      if (vertOn()) {
        var wl = !ui.p.classList.contains('vl'), cw = ui.tp.getBoundingClientRect().width / uiZoom, nw = null, st0 = e.shiftKey ? 80 : 24;
        if (k === 'ArrowLeft' || k === 'ArrowRight') nw = cw + ((k === 'ArrowLeft') === wl ? st0 : -st0);
        else if (k === 'Home') nw = TBW_MIN; else if (k === 'End') nw = tbwMax();
        if (nw == null) return;
        e.preventDefault(); e.stopPropagation(); tbwDrag({ w: cw, left: wl, pos: uiPos ? { x: uiPos.x, y: uiPos.y } : null }, wl ? cw - nw : nw - cw); saveUi(); return;
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') n = cur + ((k === 'ArrowDown') !== tbUp() ? 1 : -1) * (e.shiftKey ? 80 : 24);
      else if (k === 'Home') n = TB_MIN; else if (k === 'End') n = tbMax();
      else if (k === 'Enter') { uiTbBig = !uiTbBig; tbApply(); saveUi(); e.preventDefault(); e.stopPropagation(); return; }
      if (n == null) return;
      e.preventDefault(); e.stopPropagation(); uiTbH = tbClamp(n); uiTbBig = false; tbApply(); saveUi();
    });
    ['wheel', 'touchmove'].forEach(function (t) { ui.tb.addEventListener(t, function () { panelUserAt = Date.now(); }, { passive: true }); });
    ui.tb.onclick = function (e) {
      var w = e.target.closest && e.target.closest('.w');
      if (!w || !st.words) return;
      var i = Number(w.getAttribute('data-i'));
      st.idx = i; sentIdx = -1; if (st.playing) speakFrom(i); else { highlight(i); fillUi(); }
    };
    q('.gear').onclick = function () { try { chrome.runtime.sendMessage({ mesra: 'options' }); } catch (e) { /* ignore */ } };
    // the progress bar: click or drag to jump (snaps to the start of the sentence under the pointer), hover to preview
    function barWord(e) {
      var r = ui.bar.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)));
      var w = Math.min(st.words.length - 1, Math.floor(f * st.words.length));
      return { f: f, i: st.starts[SR.sentenceStartAt(st.starts, w)] || 0 };
    }
    function barTip(b) {
      if (!st.words) { ui.btip.textContent = ''; return; }
      var si = SR.sentenceStartAt(st.starts, b.i), end = si + 1 < st.starts.length ? st.starts[si + 1] : st.words.length;
      var snip = st.text.slice(st.words[b.i].s, st.words[Math.max(b.i, end - 1)].e).replace(/\s+/g, ' ').trim();
      if (snip.length > 110) snip = snip.slice(0, 107).replace(/\s+\S*$/, '') + '…';
      var at = SR.speechEstimateMs(st.words, 0, b.i, P.rate);
      ui.btip.innerHTML = '';
      var hd = document.createElement('b'); hd.textContent = 'Sentence ' + (si + 1) + ' / ' + st.starts.length + ' · ' + SR.formatDuration(at) + ' in';
      ui.btip.appendChild(hd); ui.btip.appendChild(document.createTextNode(snip));
      var bw = ui.bar.getBoundingClientRect().width || 1, x = Math.max(80, Math.min(bw - 80, b.f * bw));
      ui.btip.style.left = x + 'px';
    }
    function seekWord(i) { st.idx = i; sentIdx = -1; if (st.playing) speakFrom(i); else { highlight(i); fillUi(); } fillProgress(); }
    var scrub = null;
    ui.bar.addEventListener('pointermove', function (e) {
      if (!st.words) return;
      var b = barWord(e); barTip(b);
      if (scrub) { scrub.i = b.i; ui.fill.style.width = (100 * b.f) + '%'; ui.thumb.style.left = (100 * b.f) + '%'; }
    });
    ui.bar.addEventListener('pointerdown', function (e) {
      if (!st.words || e.button > 0) return;
      e.preventDefault();
      try { ui.bar.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      var b = barWord(e); scrub = { i: b.i }; ui.bar.classList.add('drag'); barTip(b);
      ui.fill.style.width = (100 * b.f) + '%'; ui.thumb.style.left = (100 * b.f) + '%';
    });
    function endScrub(go) {
      if (!scrub) return;
      var i = scrub.i; scrub = null; ui.bar.classList.remove('drag');
      if (go) seekWord(i); else fillProgress();
    }
    ui.bar.addEventListener('pointerup', function () { endScrub(true); });
    ui.bar.addEventListener('pointercancel', function () { endScrub(false); });
    ui.bar.addEventListener('lostpointercapture', function () { endScrub(true); });
    ui.bar.addEventListener('keydown', function (e) {
      if (!st.words) return;
      var si = SR.sentenceStartAt(st.starts, st.idx), n = st.starts.length, to = -1, step = Math.max(1, Math.round(n / 10));
      if (e.key === 'Home') to = 0; else if (e.key === 'End') to = n - 1;
      else if (e.key === 'PageDown') to = Math.min(n - 1, si + step); else if (e.key === 'PageUp') to = Math.max(0, si - step);
      if (to < 0) return;
      e.preventDefault(); e.stopPropagation(); seekWord(st.starts[to]);
    });
    ui.lay.onclick = function () { st.useBehind = st.layer === 'over'; begin('page'); };
    ui.voice.onchange = function () { P.voice = ui.voice.value; voiceFails = 0; st.noticeUntil = 0; saveSettings(); if (st.playing) restartSoon(); };
    ui.setup.onchange = function () { S.active = ui.setup.value; saveSettings(); P = RA.resolveProfile(S, host).config; applyStyle(); fillUi(); if (st.playing) restartSoon(); };
    ui.hl.onclick = toggleHighlight;
    ui.rs.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep the page selection alive until the click reads it
    ui.rs.onclick = function () { ui.rs.hidden = true; begin('selection'); };
    selCheck();
    ui.dk.onclick = function () { setDark(!darkOn, true); };
    if (window.__mesraSite) { ui.dk.style.display = 'none'; q('.dml').style.display = 'none'; }   // mes.fm has its own moon button
    ui.dk.classList.toggle('on', darkOn); ui.p.classList.toggle('flip', darkOn);
    ui.pipb.onclick = popOut;
    if (!window.documentPictureInPicture) ui.pipb.style.display = 'none';
    ui.volr.oninput = function () { P.volume = Number(ui.volr.value); if (P.volume > 0) lastVol = P.volume; paintVol(); saveSettings(); };
    ui.volr.onchange = function () { if (st.playing) restartSoon(); };   // the voice reads the new volume from the next sentence on, so restart the current one
    ui.vol.onclick = function () { if (P.volume > 0) { lastVol = P.volume; P.volume = 0; } else P.volume = lastVol || 1; paintVol(); saveSettings(); if (st.playing) restartSoon(); };
    ui.mini.onclick = toggleMini;
    ui.ori = q('.ori'); ui.ori.onclick = toggleVert;
    ui.grip.ondblclick = function () { place(null); };
    // drag the player anywhere by its grip or any empty part of it
    var drag = null;
    ui.p.addEventListener('pointerdown', function (e) {
      if (e.button > 0 || (e.target.closest && e.target.closest('button:not(.grip),select,input,a,.bar,.rz,.tb,.tgr'))) return;
      var r = ui.p.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
      try { ui.p.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    });
    ui.p.addEventListener('pointermove', function (e) {
      if (!drag) return;
      drag.moved = true; ui.p.classList.add('dragging');
      place({ x: e.clientX - drag.dx, y: e.clientY - drag.dy }, true);
    });
    function endDrag() { if (!drag) return; var m = drag.moved; drag = null; ui.p.classList.remove('dragging'); if (m) saveUi(); }
    ui.p.addEventListener('pointerup', endDrag);
    ui.p.addEventListener('pointercancel', endDrag);
    // resize by the bottom-right corner: everything in the player scales together (CSS zoom)
    var rz = q('.rz'), rs0 = null;
    rz.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      var r = ui.p.getBoundingClientRect();
      place({ x: r.left, y: r.top }, true);   // anchor the top-left corner so it grows toward the bottom-right
      rs0 = { x: e.clientX, y: e.clientY, w: r.width, z: uiZoom, text: rzTextMode(), h: tbHeight() };
      try { rz.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    });
    rz.addEventListener('pointermove', function (e) {
      if (!rs0) return;
      if (!(e.buttons & 1)) { endRz(); return; }   // the button was let go somewhere we did not hear about: stop following the pointer
      if (rs0.text) {   // text box shown: the player gets wider and the box taller, the buttons keep their size
        uiW = Math.round(Math.max(360, Math.min((window.innerWidth - 10) / uiZoom, (rs0.w + e.clientX - rs0.x) / uiZoom)));
        ui.p.style.setProperty('--pw', uiW + 'px');
        uiTbBig = false; uiTbH = tbClamp(rs0.h + (e.clientY - rs0.y) / uiZoom); tbApply();
        return;
      }
      setZoom(rs0.z * (rs0.w + e.clientX - rs0.x) / rs0.w);
    });
    function endRz() { if (rs0) { rs0 = null; saveUi(); } }
    function rzTextMode() { return !!ui && ui.tp.classList.contains('on') && !vertOn() && !uiMin && !pipWin; }
    rz.addEventListener('pointerenter', function () { rz.title = rzTextMode() ? 'Drag to make the player wider and the text box taller (the buttons keep their size). Double-click: normal size' : 'Drag to make the whole player bigger or smaller (double-click for normal size)'; });
    rz.addEventListener('pointerup', endRz);
    rz.addEventListener('pointercancel', endRz);
    rz.addEventListener('lostpointercapture', endRz);
    rz.ondblclick = function () { uiW = null; ui.p.style.removeProperty('--pw'); setZoom(1); saveUi(); };
    ['click', 'mousedown', 'mouseup', 'pointerdown', 'dblclick', 'keydown', 'keyup'].forEach(function (t) { h.addEventListener(t, function (e) { e.stopPropagation(); }); });
    (document.body || document.documentElement).appendChild(h);
    applyZoom(); if (uiW) ui.p.style.setProperty('--pw', uiW + 'px'); ui.p.classList.toggle('min', uiMin); tbApply(); place(uiPos, true); fillMini();
    if (pipWin) mountPip();
  }

  // ---- the text box: the words being read, shown inside the player ----
  // A page can only highlight text that sits in its own DOM. Text typed in a <textarea> / <input> has no DOM nodes, so there the box is the
  // only place to follow the reading ("auto" shows it exactly then); everywhere else it is off unless asked for.
  function hasDomText() { return !!(st.nodes && st.nodes.some(Boolean) && window.CSS && CSS.highlights && window.Highlight); }
  function panelVisible() {
    if (st.panelOver != null) return !!st.panelOver;
    return P.textPanel === 'on' || (P.textPanel === 'auto' && !hasDomText());
  }
  function panelBuild() {
    if (!ui || !st.words || ui.tkey === st.key) return;
    ui.tkey = st.key;
    var w = st.words, text = st.text, n = w.length, frag = document.createDocumentFragment(), prev = 0, k, i;
    ui.wEls = new Array(n); ui.curW = null; ui.curS = null; ui.sEls = [];
    for (k = 0; k < st.starts.length; k++) {
      var a = st.starts[k], b = k + 1 < st.starts.length ? st.starts[k + 1] : n, sp = document.createElement('span');
      sp.className = 's';
      for (i = a; i < b; i++) {
        var gap = text.slice(prev, w[i].s);
        if (gap) { if (i === a) frag.appendChild(document.createTextNode(gap)); else sp.appendChild(document.createTextNode(gap)); }
        var we = document.createElement('span'); we.className = 'w'; we.setAttribute('data-i', i); we.textContent = text.slice(w[i].s, w[i].e);
        sp.appendChild(we); ui.wEls[i] = we; prev = w[i].e;
      }
      ui.sEls.push(sp); frag.appendChild(sp);
    }
    ui.tb.textContent = ''; ui.tb.appendChild(frag); ui.tb.scrollTop = 0;
  }
  function panelMark(i) {
    if (!ui || !ui.wEls) return;
    if (ui.curW) { ui.curW.classList.remove('cur'); ui.curW = null; }
    if (ui.curS) { ui.curS.classList.remove('cur'); ui.curS = null; }
    var el = ui.wEls[i];
    if (!el) return;
    if (P.highlightWord) { el.classList.add('cur'); ui.curW = el; }
    if (P.highlightSentence) { var sp = ui.sEls[SR.sentenceStartAt(st.starts, i)]; if (sp) { sp.classList.add('cur'); ui.curS = sp; } }
    if (!ui.tp.classList.contains('on') || Date.now() - panelUserAt < 4000) return;
    var tb = ui.tb, top = el.offsetTop, h = el.offsetHeight;
    if (top < tb.scrollTop + 8 || top + h > tb.scrollTop + tb.clientHeight - 8) tb.scrollTop = Math.max(0, top - tb.clientHeight / 2);
  }
  function panelApply() {
    if (!ui) return;
    var on = panelVisible();
    ui.tp.classList.toggle('on', on); ui.tpb.classList.toggle('on', on);
    ui.tpb.title = on ? 'Hide the text box' : 'Show the text being read in a box ' + (vertOn() ? 'beside' : 'above') + ' the player';
    vertApply(); if (uiPos) place(uiPos, true);
    if (pipWin && !uiVert) setTimeout(pipFit, 0);
    if (!on) return;
    ui.tl.textContent = hasDomText() ? 'Text being read' : st.docs ? 'Text of this Google Doc (Google Docs draws its pages itself, so the words are followed here)' : 'Text being read (the page cannot highlight text inside a text box, so it is shown here)';
    var ps = ui.p.style;
    ps.setProperty('--tf', String(P.panelScale || 1));
    ps.setProperty('--wc', P.wordColor); ps.setProperty('--wct', RA.contrastText(P.wordColor));
    ps.setProperty('--sc', P.sentenceColor); ps.setProperty('--sct', RA.contrastText(P.sentenceColor));
    panelBuild();
    if (st.words && ui.wEls && !ui.curW && !ui.curS) panelMark(st.idx);
  }
  function setPanelScale(k) { P.panelScale = Math.round(Math.min(2.5, Math.max(0.7, k)) * 10) / 10; saveSettings(); panelApply(); }
  // text box height (px, before the player's own zoom): uiTbH = the height the reader dragged to (null = normal 150px),
  // uiTbBig = the expand button's tall box (about 60% of the window); both are kept with the player's position in mesraUi
  var TB_MIN = 56, TB_DEF = 150;
  function tbMax() { return Math.max(TB_DEF, Math.round(window.innerHeight * 0.85 / uiZoom) - 90); }
  function tbClamp(h) { return Math.round(Math.max(TB_MIN, Math.min(tbMax(), h))); }
  function tbHeight() { return uiTbBig ? tbClamp(Math.max(window.innerHeight * 0.6 / uiZoom, (uiTbH || TB_DEF) + 120)) : tbClamp(uiTbH || TB_DEF); }
  function tbUp() { return !!ui && !ui.p.classList.contains('moved') && !ui.p.classList.contains('top') && !ui.p.classList.contains('vert'); }
  function tbApply() {
    if (!ui || !ui.tpe) return;
    vertApply();
    var h = tbHeight();
    ui.p.style.setProperty('--tbh', h + 'px');
    ui.p.classList.toggle('tgu', tbUp());   // the grip sits on the edge that moves: the top one while the player is docked at the bottom
    ui.tpe.classList.toggle('on', uiTbBig); ui.tpe.setAttribute('aria-pressed', uiTbBig ? 'true' : 'false');
    ui.tpe.title = uiTbBig ? 'Back to the normal box height' : 'Taller box: see more of the text';
    ui.tgr.setAttribute('aria-valuenow', String(h)); ui.tgr.setAttribute('aria-valuemin', String(TB_MIN)); ui.tgr.setAttribute('aria-valuemax', String(tbMax()));
    if (uiPos) place(uiPos, true);   // a moved player keeps on screen as the box grows
  }

  // ---- pop out: Document Picture-in-Picture gives a real, always-on-top window that can be dragged anywhere on the screen ----
  var pipWin = null;
  async function popOut() {
    if (pipWin) { var old = pipWin; old.close(); onPipHide(); return; }
    var api = window.documentPictureInPicture;
    if (!api || !ui) return;
    var w;
    try { w = await api.requestWindow(uiVert ? { width: 170, height: 560 } : { width: 660, height: 150 }); } catch (e) { setStatus('The browser did not open the floating window.', true); return; }
    pipWin = w;
    var d = w.document;
    d.title = 'MES Read Aloud';
    d.documentElement.style.cssText = 'background:#1f2023';
    d.body.style.cssText = 'margin:0;background:#1f2023;overflow:hidden';
    mountPip();
    w.addEventListener('keydown', onKey, true);
    w.addEventListener('pagehide', onPipHide);
    if (!uiVert) pipFit();
  }
  // size the floating window to the player: a bar across (horizontal) or a tall, narrow column (vertical)
  function pipFit() {
    var w = pipWin; if (!w || !ui) return;
    try {
      var chromeH = w.outerHeight - w.innerHeight, chromeW = w.outerWidth - w.innerWidth;
      if (uiVert) w.resizeTo(170 + chromeW, Math.min(Math.max(420, (screen.availHeight || 800) - 120), 640) + chromeH);
      else {
        // the controls' own height (the text box, when shown, gets at least 260 px more; a taller window the person made is kept)
        var ctl = 0, cs = getComputedStyle(ui.p); Array.prototype.forEach.call(ui.p.children, function (c) { if (c !== ui.tp && c.offsetParent !== null) { var m = getComputedStyle(c); if (m.position === 'absolute') return; ctl += c.offsetHeight + (parseFloat(m.marginTop) || 0) + (parseFloat(m.marginBottom) || 0); } });
        ctl += (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        var tpOn = ui.tp.classList.contains('on'), want = Math.max(110, ctl + chromeH + 2) + (tpOn ? 260 : 0);
        if (w.outerWidth < 420) w.resizeTo(660 + chromeW, w.outerHeight);
        if (!tpOn || w.outerHeight < want) w.resizeTo(w.outerWidth, want);
      }
    } catch (e) { /* the window may not be resizable */ }
  }
  function mountPip() {
    if (!ui || !pipWin) return;
    ui.p.classList.add('pip'); vertApply();
    pipWin.document.body.appendChild(ui.host);
    fillUi();
  }
  // the floating window was closed (or the reading ended): the player goes back onto the page
  function onPipHide() {
    if (!pipWin) return;
    pipWin = null;
    if (ui) { ui.p.classList.remove('pip'); (document.body || document.documentElement).appendChild(ui.host); vertApply(); place(uiPos, true); fillUi(); }
  }
  function closePip() { if (!pipWin) return; var w = pipWin; pipWin = null; try { w.close(); } catch (e) { /* ignore */ } }

  var lastVol = 1;
  function volIcon(v) {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9.5v5h4l5 4v-13l-5 4z" fill="currentColor"/>' +
      (v <= 0 ? '<path d="M15 9.5l6 5M21 9.5l-6 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>'
        : '<path d="M15.5 9a4 4 0 0 1 0 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>' + (v > 0.5 ? '<path d="M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>' : '')) + '</svg>';
  }
  function paintVol() {
    if (!ui) return;
    ui.volr.value = P.volume; ui.vol.innerHTML = volIcon(P.volume); ui.vol.classList.toggle('muted', P.volume <= 0);
    ui.vol.title = P.volume <= 0 ? 'Unmute' : 'Mute'; ui.volr.title = 'Volume ' + Math.round(P.volume * 100) + '%';
  }

  // player position + minimised state, remembered per browser (not per site)
  var uiPos = null, uiZoom = 1, uiW = null, uiMin = false, hlPrev = null, uiDark = {}, uiTbH = null, uiTbBig = false, uiVert = false, uiSide = 'r', uiTbW = null;
  function loadUi(cb) {
    try { chrome.storage.local.get('mesraUi', function (a) { var u = a && a.mesraUi; if (u) { uiPos = u.pos || null; uiMin = !!u.min; uiZoom = Math.max(0.5, Math.min(2, Number(u.zoom) || 1)); uiW = Number(u.w) >= 360 ? Number(u.w) : null; uiDark = u.dark || {}; uiTbH = Number(u.tbh) > 0 ? Number(u.tbh) : null; uiTbBig = !!u.tbBig; uiVert = !!u.vert; uiSide = u.side === 'l' ? 'l' : 'r'; uiTbW = Number(u.tbw) > 0 ? Number(u.tbw) : null; } tbApply(); setDark(!!uiDark[location.hostname], false); if (cb) cb(); }); } catch (e) { if (cb) cb(); }
  }
  loadUi();
  function saveUi() { try { chrome.storage.local.set({ mesraUi: { pos: uiPos, zoom: uiZoom, w: uiW, min: uiMin, dark: uiDark, tbh: uiTbH, tbBig: uiTbBig, vert: uiVert, side: uiSide, tbw: uiTbW } }); } catch (e) { /* ignore */ } }
  function place(pt, keep) {
    if (!ui || pipWin) return;
    if (!pt) { uiPos = null; ui.p.classList.remove('moved'); ui.p.classList.toggle('tgu', tbUp()); vertApply(); if (!keep) saveUi(); return; }
    var br = ui.p.getBoundingClientRect(), w = br.width || 300, h2 = br.height || 60;
    var x = Math.max(8, Math.min(window.innerWidth - w - 8, pt.x)), y = Math.max(8, Math.min(window.innerHeight - h2 - 8, pt.y));
    uiPos = { x: x, y: y };
    ui.p.style.setProperty('--x', x / uiZoom + 'px'); ui.p.style.setProperty('--y', y / uiZoom + 'px'); ui.p.classList.add('moved'); ui.p.classList.remove('tgu');
    if (vertOn()) ui.p.classList.toggle('vl', x + w / 2 < window.innerWidth / 2);
  }
  function applyZoom() { if (ui) ui.p.style.setProperty('--z', String(uiZoom)); }
  function setZoom(z) {
    uiZoom = Math.max(0.5, Math.min(2, z));
    if (!ui) return;
    var oldPos = uiPos; applyZoom(); if (oldPos) place(oldPos, true);
  }
  window.addEventListener('resize', function () { if (ui) tbApply(); if (ui && uiPos) place(uiPos, true); });
  function fillMini() { if (ui) { ui.mini.innerHTML = uiMin ? '&#9652;' : '&#9662;'; ui.mini.title = uiMin ? 'Show the full player (M)' : 'Minimise to a small bar (M)'; } }
  function toggleMini() { uiMin = !uiMin; if (ui) { ui.p.classList.toggle('min', uiMin); fillMini(); vertApply(); if (uiPos) place(uiPos, true); } saveUi(); }
  // vertical / horizontal player. Vertical = the controls in a column docked at the side of the page (the side the player was nearer to),
  // the text box beside them at full height, its width set by the grip on its outer edge. Kept with the position in mesraUi.
  var TBW_MIN = 200, TBW_DEF = 380;
  function vertOn() { return !!ui && uiVert; }
  function tbwMax() { return Math.max(TBW_DEF, Math.round(window.innerWidth * 0.8 / uiZoom) - 150); }
  function tbwClamp(w) { return Math.round(Math.max(TBW_MIN, Math.min(tbwMax(), w))); }
  function tbwDrag(t, d) {
    var nw = tbwClamp(t.w + (t.left ? -d : d));
    uiTbW = nw; vertApply();
    // a moved player is pinned by its left edge: when the grip is on the left, move the player so the right side stays put
    if (t.pos) place(t.left ? { x: t.pos.x - (nw - t.w) * uiZoom, y: t.pos.y } : t.pos, true);
  }
  var ORI_V = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8h4M10 12h4M10 16h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ORI_H = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
  function vertApply() {
    if (!ui) return;
    var v = vertOn(), p = ui.p;
    p.classList.toggle('vert', v);
    p.classList.toggle('vt', v && !uiMin && ui.tp.classList.contains('on'));
    p.classList.toggle('dl', v && uiSide === 'l');
    if (!v || pipWin) { p.classList.remove('vl'); if (pipWin) { p.classList.remove('vt'); p.classList.remove('dl'); } }
    else if (!uiPos) p.classList.toggle('vl', uiSide === 'l');
    else { var r = p.getBoundingClientRect(); p.classList.toggle('vl', r.left + r.width / 2 < window.innerWidth / 2); }
    p.style.setProperty('--tbw', tbwClamp(uiTbW || TBW_DEF) + 'px');
    if (ui.tgr) {
      ui.tgr.setAttribute('aria-orientation', v ? 'vertical' : 'horizontal');
      ui.tgr.setAttribute('aria-label', v ? 'Text box width: drag, or use the Left and Right arrow keys' : 'Text box height: drag, or use the Up and Down arrow keys');
      ui.tgr.title = v ? 'Drag to make the text box wider or narrower (double-click: normal width)' : 'Drag to make the text box taller or shorter (double-click: normal height)';
    }
    if (ui.ori) {
      ui.ori.innerHTML = uiVert ? ORI_H : ORI_V; ui.ori.classList.toggle('on', uiVert); ui.ori.setAttribute('aria-pressed', uiVert ? 'true' : 'false');
      ui.ori.title = uiVert ? 'Horizontal player: back to a bar across the page (V)' : 'Vertical player: the controls in a column at the side of the page, the text box beside them (V)';
      ui.ori.setAttribute('aria-label', uiVert ? 'Horizontal player' : 'Vertical player');
    }
  }
  function toggleVert() {
    if (!ui) return;
    if (pipWin) { uiVert = !uiVert; vertApply(); saveUi(); pipFit(); setStatus(uiVert ? 'Vertical player (V switches back)' : 'Horizontal player'); return; }
    if (!uiVert) { var r = ui.p.getBoundingClientRect(); uiSide = r.left + r.width / 2 < window.innerWidth / 2 - 4 ? 'l' : 'r'; }
    uiVert = !uiVert;
    place(null, true); tbApply(); saveUi();
    setStatus(uiVert ? 'Vertical player (V switches back)' : 'Horizontal player');
  }
  // dark / light page: one stylesheet that inverts the page (hue kept) and flips pictures, video and our own player back, while the player is open.
  // It steps aside for the MES Dark Mode extension: two inverts cancel out, so it is never added while that one darkens the page, and that one
  // removes ours (and fires 'mesra-dark-yield') when it switches on.
  var darkOn = false, DK_TITLE = 'Dark / light page: inverts the page colours (pictures and video keep theirs). Remembered for this site.';
  function dmDark() { var l = document.querySelectorAll('style#mesdm-style'); for (var i = 0; i < l.length; i++) if (l[i].isConnected && /invert\(/.test(l[i].textContent)) return true; return false; }
  document.addEventListener('mesra-dark-yield', function () { if (darkOn) setDark(false, false); });
  function setDark(on, save) {
    if (window.__mesraSite) return;
    if (on && dmDark()) {
      if (ui && ui.dk) ui.dk.title = 'The MES Dark Mode extension is already darkening this page';
      if (save) setStatus('MES Dark Mode is already darkening this page');
      on = false; save = false;
    } else if (ui && ui.dk) ui.dk.title = DK_TITLE;
    darkOn = !!on;
    var el = document.getElementById('mesra-dark-style');
    if (darkOn && !el) {
      el = document.createElement('style'); el.id = 'mesra-dark-style';
      el.textContent = 'html{filter:invert(1) hue-rotate(180deg)!important;background:#fff!important}img,picture,video,canvas,iframe,embed,object,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}';   // the player flips itself back (.p.flip): a filter on its host element would make the host the containing block of the fixed player and push it off screen
      (document.head || document.documentElement).appendChild(el);
    } else if (!darkOn && el) el.remove();
    if (ui && ui.dk) ui.dk.classList.toggle('on', darkOn);
    if (ui && ui.p) ui.p.classList.toggle('flip', darkOn);
    if (save) { if (darkOn) uiDark[location.hostname] = true; else delete uiDark[location.hostname]; saveUi(); }
  }
  function toggleHighlight() {
    if (P.highlightWord || P.highlightSentence) { hlPrev = { w: P.highlightWord, s: P.highlightSentence }; P.highlightWord = false; P.highlightSentence = false; clearHighlight(); }
    else { P.highlightWord = hlPrev ? hlPrev.w : true; P.highlightSentence = hlPrev ? hlPrev.s : true; if (!P.highlightWord && !P.highlightSentence) { P.highlightWord = true; P.highlightSentence = true; } sentIdx = -1; if (st.words) highlight(st.idx); }
    saveSettings(); fillUi();
  }

  function setStatus(msg, err) { if (ui) { ui.st.textContent = msg; ui.st.className = 'st' + (err ? ' err' : ''); } }

  function fillProgress() {
    if (!ui || !st.words) return;
    var pct = 100 * (st.idx + 1) / st.words.length;
    if (!ui.bar.classList.contains('drag')) { ui.fill.style.width = pct + '%'; ui.thumb.style.left = pct + '%'; } ui.bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    var si0 = SR.sentenceStartAt(st.starts, st.idx);
    ui.bar.setAttribute('aria-valuetext', 'Sentence ' + (si0 + 1) + ' of ' + st.starts.length);
    ui.lay.hidden = !(st.layer && st.mode === 'page');
    ui.lay.textContent = st.layer === 'over' ? 'Read the page behind' : 'Read the article on top';
    ui.lay.title = st.layer === 'over' ? 'This page has an article floating on top, so that is what is being read. Read the page behind it instead.' : 'Read the article floating on top of this page instead of the page behind it.';
    if (!ui.st.classList.contains('err') && !(st.noticeUntil > Date.now())) {
      var left = SR.speechEstimateMs(st.words, st.idx, st.words.length, P.rate);
      var si = SR.sentenceStartAt(st.starts, st.idx) + 1;
      ui.st.textContent = si + ' / ' + st.starts.length + ' · ' + SR.formatDuration(left) + ' left' + (st.estimated ? ' (estimated)' : '');
    }
  }

  function fillUi() {
    if (!ui) return;
    ui.p.classList.toggle('top', P.playerPosition === 'top'); ui.p.classList.toggle('bottom', P.playerPosition !== 'top');
    ui.hl.classList.toggle('on', !!(P.highlightWord || P.highlightSentence));
    paintVol();
    if (ui.pipb) { ui.pipb.classList.toggle('on', !!pipWin); ui.pipb.title = pipWin ? 'Put the player back on the page' : 'Pop out into a floating window you can move anywhere, even outside the browser'; }
    ui.pl.innerHTML = st.playing ? '&#10074;&#10074;' : '&#9654;';
    ui.pl.title = st.playing ? 'Pause (Space)' : 'Resume (Space)';
    ui.rate.innerHTML = (Math.round(P.rate * 100) / 100).toFixed(P.rate * 100 % 10 ? 2 : 1).replace(/0$/, '') + '&times;';
    // voices: best matches for the page language first
    // (voices for another language than the page's go last, voices that did not speak here last of all, marked)
    function rk(v) { return (badVoices[SR.voiceKey(v)] ? 10 : 0) + SR.voiceLangRank(v.lang, st.lang, navigator.language); }
    var list = voices.slice().sort(function (a, b) { return rk(a) - rk(b) || SR.voiceScore(b, st.lang, navigator.language) - SR.voiceScore(a, st.lang, navigator.language); });
    var cur = chooseVoice(), curId = P.voice || (cur && cur.voiceURI) || '', sig = String(list.length) + '|' + curId + '|' + Object.keys(badVoices).length;
    if (ui.voice.getAttribute('data-n') !== sig) {
      if (window.MESRAPick) MESRAPick.fillVoices(ui.voice, list, { textLang: st.lang, value: curId, bad: function (v) { return !!badVoices[SR.voiceKey(v)]; } });
      else {
        ui.voice.innerHTML = '';
        list.forEach(function (v) { var o = document.createElement('option'); o.value = v.voiceURI; o.textContent = (badVoices[SR.voiceKey(v)] ? '\u26a0 ' : '') + v.name + ' (' + v.lang + ')' + (badVoices[SR.voiceKey(v)] ? ' - did not speak here' : ''); ui.voice.appendChild(o); });
        ui.voice.value = curId;
      }
      ui.voice.setAttribute('data-n', sig);
    }
    ui.setup.innerHTML = '';
    S.profiles.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.name; ui.setup.appendChild(o); });
    ui.setup.value = RA.resolveProfile(S, host).id;
    if (!ui.st.classList.contains('err') || st.playing) { ui.st.className = 'st'; fillProgress(); }
    panelApply();
  }

  function showNote(msg, ms) {
    var h = document.createElement('div');
    h.style.cssText = 'all:initial;position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;background:#1f2023;color:#f2f2f2;font:14px system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.4)';
    h.textContent = msg; document.documentElement.appendChild(h); setTimeout(function () { h.remove(); }, ms || 3000);
  }
  function showNothing(why) {
    if (why === 'docs') { showNote('MES Read Aloud could not read this Google Doc. Open it while signed in with access, and check that File > Download is not disabled for viewers.', 6000); return; }
    var h = document.createElement('div');
    h.style.cssText = 'all:initial;position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;background:#1f2023;color:#f2f2f2;font:14px system-ui,sans-serif;padding:10px 16px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.4)';
    h.textContent = 'MES Read Aloud: no readable text found here. Select some text and try again.';
    document.documentElement.appendChild(h);
    setTimeout(function () { h.remove(); }, 4000);
  }

  // ---- keys and clicks while the player is open -------------------------------------------------------------------------
  function typing(e) {
    var t = (e.composedPath && e.composedPath()[0]) || e.target;
    return !!t && t.nodeType === 1 && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }
  function onKey(e) {
    if (!st.active || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (ui && ui.sh.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(ui.sh.activeElement.tagName) && ui.sh.activeElement.type !== 'range') return;   // typing in the voice search box
    if (ui && ui.pick && ui.pick.isOpen()) return;
    var path = e.composedPath ? e.composedPath() : [];
    if (ui && path.indexOf(ui.host) >= 0 && (e.key === ' ' || e.key === 'Enter')) return;   // a focused player button handles its own press
    var k = e.key, used = true;
    if (k === ' ') toggle();
    else if (k === 'ArrowLeft') jumpSentence(-1);
    else if (k === 'ArrowRight') jumpSentence(1);
    else if (k === 'ArrowUp') setRate(P.rate + 0.1);
    else if (k === 'ArrowDown') setRate(P.rate - 0.1);
    else if (k === 'Escape') stopAll();
    else if (k === 'h' || k === 'H') toggleHighlight();
    else if (k === 'm' || k === 'M') toggleMini();
    else if (k === 'v' || k === 'V') toggleVert();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  window.addEventListener('keydown', onKey, true);

  document.addEventListener('dblclick', function (e) {
    if (!st.active || !P.doubleClickToJump || !st.words) return;
    var pos = null;
    if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(e.clientX, e.clientY); if (cp) pos = { node: cp.offsetNode, off: cp.offset }; }
    else if (document.caretRangeFromPoint) { var cr = document.caretRangeFromPoint(e.clientX, e.clientY); if (cr) pos = { node: cr.startContainer, off: cr.startOffset }; }
    if (!pos) return;
    for (var i = 0; i < st.nodes.length; i++) if (st.nodes[i] === pos.node) {
      var p = RA.posOf(st.map, i, pos.off);
      if (p < 0) return;
      var w = SR.wordAtChar(st.words, p);
      st.idx = w; sentIdx = -1; speakFrom(w);
      return;
    }
  }, true);

  window.addEventListener('pagehide', function () { try { synth.cancel(); } catch (e) { /* ignore */ } closePip(); });

  // ---- messages -----------------------------------------------------------------------------------------------------------
  try {
    chrome.runtime.onMessage.addListener(function (m, sender, send) {
      if (!m || !m.mesra) return;
      if (m.toTab && window.__mesraTabId !== m.toTab) return;   // the file reader page gets runtime messages meant for one tab
      if (m.mesra === 'ping') send({ ok: 1 });
      else if (m.mesra === 'read') { begin(m.mode || 'auto'); send({ ok: 1 }); }
      else if (m.mesra === 'toggle') { if (st.active) toggle(); else begin('auto'); send({ ok: 1 }); }
      else if (m.mesra === 'stop') { stopAll(); send({ ok: 1 }); }
      else if (m.mesra === 'get') {
        var sel = window.getSelection();
        send({ active: st.active, playing: st.playing, idx: st.idx, total: st.words ? st.words.length : 0, hasSelection: !!(sel && !sel.isCollapsed && /\S/.test(sel.toString())) || /\S/.test(fieldText()) });
      }
    });
  } catch (e) { /* ignore */ }

  loadSettings();
})();
