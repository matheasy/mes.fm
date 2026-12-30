/* "Fill window" and "Full screen" buttons for a chart or table card (the private /search-console and /ads pages).
   MESPanel.add(section, { bar: element for the buttons (default: the section's first heading row), onChange: fn }).
   Fill window = the card covers the browser window (position: fixed), Esc or the button closes it; Full screen = the browser's own
   full screen on the card (hidden where the browser has none, e.g. iPhone Safari). Both add .mes-pfill to the card, so a page styles
   one state; onChange (and a window resize event) let charts redraw at the new size.
   Phone held sideways / wide window (the backgammon layout): pass opts.stage (the board / picture element, a direct child of the
   section) and, while open and landscape, everything else moves into a side column and the stage gets the whole height
   (.mes-pside; the page reads stage.clientHeight in onChange to size itself). "Hide panel" leaves only the stage plus a small
   floating strip (.mes-pmini), "⇄" moves the panel to the other side. Shared choice: localStorage mes-panel:side = {r, m}.
   Pages with their own Fill window can use the same layout: MESPanel.side(section, {stage, open: fn, onChange, close}).
   Stepping (2026-11-28): while a card is open and the page has 2+ cards on show, its bar also has "‹ Prev", a "3 / 9 · title" list
   and "Next ›" to go to the page's other cards without leaving Fill window / full screen (Alt+← / Alt+→; PageUp / PageDown once the
   card is scrolled to its top / bottom). Titles = opts.title, else the card's first heading. opts.step: false leaves a card out.
   opts.remember = a name: a refresh of the tab while the card fills the window opens it filled again (sessionStorage mes-panel:fill:<name>). */
(function () {
  'use strict';
  if (window.MESPanel) return;
  /* the card's padding is never less than the phone's camera cut-out / rounded corners (0 where there are none), so no button lies under them;
     with the panel hidden the picture alone uses the whole width */
  var css = '.mes-pbtns{display:inline-flex;gap:.35em;flex-wrap:wrap}' +
    '.mes-pbtn,.mes-ptb{font:inherit;font-size:.82em;line-height:1.2;padding:.3em .7em;border-radius:999px;border:1px solid #b9c2cc;background:transparent;color:inherit;cursor:pointer;white-space:nowrap}' +
    /* 2026-11-26: Fill window / Full screen stand out like /photo's: a solid pill in the page's accent (--accent on tool pages, else blue),
       white bold text; dark mode = the lightened accent with dark text. Pressed (= in that mode) adds a ring. */
    '.mes-pbtn{background:#1d6fd1;background:color-mix(in srgb,var(--accent,#1d6fd1) 88%,#000);border-color:transparent;color:#fff;font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.22)}' +
    '.mes-ptb:hover{background:rgba(128,128,128,.12)}.mes-pbtn:hover{filter:brightness(1.12)}' +
    '.mes-pbtn[aria-pressed="true"]{box-shadow:0 0 0 2px #fff inset,0 0 0 2px var(--accent,#1d6fd1)}' +
    '.mes-pbtn.mes-presume{animation:mesPres 1.4s ease-in-out infinite}@keyframes mesPres{50%{box-shadow:0 0 0 6px rgba(29,111,209,.35)}}' +
    'body.dark-mode .mes-ptb{border-color:#555;color:#e3e7ec}' +
    'body.dark-mode .mes-pbtn{background:#6ea8fe;background:color-mix(in srgb,var(--accent,#6ea8fe) 85%,#fff);border-color:transparent;color:#111}' +
    'body.dark-mode .mes-pbtn[aria-pressed="true"]{box-shadow:0 0 0 2px #1a1a1a inset,0 0 0 2px var(--accent,#6ea8fe)}' +
    '.mes-pfill{position:fixed!important;inset:0!important;z-index:2147483000!important;margin:0!important;max-width:none!important;width:auto!important;height:auto!important;' +
    'border-radius:0!important;overflow:auto!important;box-sizing:border-box!important;padding:max(12px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))!important;background:#fff!important;display:flex!important;flex-direction:column}' +
    'body.dark-mode .mes-pfill{background:#1a1a1a!important}' +
    '.mes-pfill:fullscreen{padding:max(16px,env(safe-area-inset-top,0px)) max(20px,env(safe-area-inset-right,0px)) max(16px,env(safe-area-inset-bottom,0px)) max(20px,env(safe-area-inset-left,0px))!important}' +
    'html.mes-pfill-on,html.mes-pfill-on body{overflow:hidden!important}' +
    'html.mes-pfill-on ins.adsbygoogle[data-anchor-status],html.mes-pfill-on ins.adsbygoogle[data-vignette-loaded],html.mes-pfill-on .google-auto-placed,:fullscreen ins.adsbygoogle[data-anchor-status]{display:none!important}' +
    '@media (max-width:600px){.mes-pbtn{font-size:.78em;padding:.3em .55em}}' +
    '@media (max-height:520px){.mes-pfill{padding:max(6px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(6px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))!important}.mes-pfill:fullscreen{padding:max(8px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px))!important}}' +
    '.mes-ptools{display:none}' +
    '.mes-pside{display:grid!important;grid-template-columns:var(--mes-pw,240px) minmax(0,1fr)!important;grid-template-rows:repeat(40,min-content) 1fr;row-gap:0;column-gap:12px;align-content:start}' +
    '.mes-pside>*{grid-column:1;min-width:0;max-width:100%;margin-left:0!important;margin-right:0!important;box-sizing:border-box}' +
    '.mes-pside>[data-mes-stage]{grid-column:2;grid-row:1/-1;align-self:start;position:sticky;top:0;max-height:none!important;overflow:auto;margin:0!important}' +
    '.mes-pside.mes-pright{grid-template-columns:minmax(0,1fr) var(--mes-pw,240px)!important}' +
    '.mes-pside.mes-pright>*{grid-column:2}.mes-pside.mes-pright>[data-mes-stage]{grid-column:1}' +
    '.mes-pside>.mes-ptools{display:flex;flex-wrap:wrap;gap:.35em;margin:0 0 .45em!important}' +
    /* hidden panel = the stage gets everything; only a small tab on the panel's edge (and its X) is left */
    '.mes-pside.mes-pmini{grid-template-columns:minmax(0,1fr)!important;padding:0!important}' +
    '.mes-pmini>*:not([data-mes-stage]):not(.mes-ptools){display:none!important}' +
    '.mes-pside.mes-pmini>[data-mes-stage]{grid-column:1!important}' +
    '.mes-pside.mes-pmini>.mes-ptools{position:absolute;left:env(safe-area-inset-left,0px);top:50%;transform:translateY(-50%);z-index:30;flex-direction:column;flex-wrap:nowrap;gap:4px;margin:0!important;opacity:.55;transition:opacity .2s}' +
    '.mes-pside.mes-pmini.mes-pright>.mes-ptools{left:auto;right:env(safe-area-inset-right,0px);align-items:flex-end}' +
    /* Android keeps a strip free beside a small camera hole: the tab may sit there, right at the edge. iPhones have the wide notch: keep clear of it */
    '@supports not (-webkit-touch-callout:none){.mes-pside.mes-pmini>.mes-ptools{left:0}.mes-pside.mes-pmini.mes-pright>.mes-ptools{left:auto;right:0}}' +
    '.mes-pside.mes-pmini>.mes-ptools:hover,.mes-pside.mes-pmini>.mes-ptools:focus-within{opacity:1}' +
    '.mes-pmini>.mes-ptools>.mes-pflip,.mes-pmini>.mes-ptools>.mes-pgo{display:none!important}' +
    '.mes-pmini>.mes-ptools .mes-ptb{min-height:0;padding:0;width:26px;font-size:15px;line-height:1;border-radius:0 9px 9px 0;border-left:0}' +
    '.mes-pmini>.mes-ptools .mes-phide{height:46px}.mes-pmini>.mes-ptools .mes-pclose{height:34px;font-size:15px}' +
    '.mes-pmini.mes-pright>.mes-ptools .mes-ptb{border-radius:9px 0 0 9px;border-left:1px solid #b9c2cc;border-right:0}' +
    '.mes-ptools>.mes-pgo{display:none}' +
    '.mes-pgone>.mes-ptools{display:none!important}' +
    '.mes-ptools .mes-ptb{background:rgba(255,255,255,.92);color:#1f2933;min-height:34px}' +
    'body.dark-mode .mes-ptools .mes-ptb{background:rgba(30,32,36,.92);color:#e3e7ec;border-color:#555}' +
    '.mes-pgrip{display:none}' +
    '.mes-pside:not(.mes-pmini)>.mes-pgrip{display:block;position:absolute;grid-column:auto!important;grid-row:auto!important;top:0;bottom:0;width:14px;margin:0!important;z-index:25;cursor:col-resize;touch-action:none;background:transparent;border:0;padding:0}' +
    '.mes-pgrip::after{content:"";position:absolute;left:5px;top:50%;width:4px;height:44px;margin-top:-22px;border-radius:3px;background:rgba(128,128,128,.45);transition:background .15s,height .15s,margin .15s}' +
    '.mes-pgrip:hover::after,.mes-pgrip:focus-visible::after,.mes-pdrag>.mes-pgrip::after{background:#1d6fd1;height:84px;margin-top:-42px}' +
    'body.dark-mode .mes-pgrip:hover::after,body.dark-mode .mes-pgrip:focus-visible::after,body.dark-mode .mes-pdrag>.mes-pgrip::after{background:#6ea8fe}' +
    '.mes-pgrip:focus{outline:none}.mes-pdrag,.mes-pdrag *{cursor:col-resize!important;user-select:none!important}.mes-pdrag iframe,.mes-pdrag video{pointer-events:none!important}';
  /* 2026-11-28: stepper shown while a card is in Fill window / full screen and the page has 2+ cards: ‹ Prev, "3 / 9" list, Next › */
  css += '.mes-pstep{display:inline-flex;align-items:center;gap:.3em;flex-wrap:nowrap}.mes-pstep[hidden]{display:none!important}' +
    '.mes-pstep .mes-ptb{font-weight:700}' +
    '.mes-pstep select{font:inherit;font-size:.82em;line-height:1.2;padding:.28em .5em;border-radius:999px;border:1px solid #b9c2cc;background:#fff;color:#1f2933;max-width:15em;cursor:pointer}' +
    'body.dark-mode .mes-pstep select{background:#26292e;color:#e3e7ec;border-color:#555}' +
    '@media (max-width:600px){.mes-pstep .mes-pw{display:none}.mes-pstep select{max-width:9em}}';
  var st = document.createElement('style'); st.id = 'mes-panel-css'; st.textContent = css; document.head.appendChild(st);
  var open = null; // the card in Fill window / full screen
  var fsEl = function () { return document.fullscreenElement || document.webkitFullscreenElement || null; };
  var canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  /* iPhone Safari (checked on iOS 26.5) has no Fullscreen API for pages at all, only for <video>. So there the Full screen button
     opens Fill window and says once how to get the real thing: turn sideways (Safari hides its bars), or Add to Home Screen and open
     the page from its icon (no Safari bars at all; navigator.standalone is then true and no tip is shown). */
  var iosPhone = !canFs && /iPhone|iPod/.test(navigator.userAgent || '');
  var standalone = !!(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches));
  var TIPKEY = 'mes-panel:iostip';
  st.textContent += '.mes-ptip{position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:60;width:min(92%,26em);box-sizing:border-box;padding:.75em .9em;border-radius:12px;' +
    'background:rgba(20,24,30,.94);color:#f1f3f5;font-size:15px;line-height:1.4;box-shadow:0 6px 24px rgba(0,0,0,.35)}' +
    '.mes-ptip b{color:#fff}.mes-ptip p{margin:0 0 .5em;color:inherit}.mes-ptip .mes-ptipb{display:flex;gap:.5em;justify-content:flex-end;flex-wrap:wrap}' +
    '.mes-ptip button{font:inherit;font-size:14px;padding:.35em .8em;border-radius:999px;border:1px solid #6b7480;background:transparent;color:#f1f3f5;cursor:pointer}' +
    '.mes-ptip button.mes-ptipok{background:#1d6fd1;border-color:#1d6fd1;color:#fff}';
  function iosTip(p) {
    if (standalone) return;
    try { if (localStorage.getItem(TIPKEY) === '1') return; } catch (e) {}
    if (p.tip) p.tip.remove();
    var t = document.createElement('div'); t.className = 'mes-ptip'; t.setAttribute('role', 'note');
    t.innerHTML = '<p><b>Full screen on iPhone:</b> Safari can\'t hide its own bars for a web page, so this fills the window instead.</p>' +
      '<p>Turn the phone <b>sideways</b> for the biggest picture. For real full screen, tap <b>Share</b> \u2192 <b>Add to Home Screen</b> and open it from the new icon.</p>' +
      '<div class="mes-ptipb"><button type="button" class="mes-ptipno">Don\'t show again</button><button type="button" class="mes-ptipok">OK</button></div>';
    function gone() { if (t.parentNode) t.remove(); if (p.tip === t) p.tip = null; clearTimeout(t.__to); }
    t.querySelector('.mes-ptipok').addEventListener('click', gone);
    t.querySelector('.mes-ptipno').addEventListener('click', function () { try { localStorage.setItem(TIPKEY, '1'); } catch (e) {} gone(); });
    t.__to = setTimeout(gone, 15000);
    p.tip = t; p.sec.appendChild(t);
  }
  /* ---- side panel layout ---- */
  var SKEY = 'mes-panel:side', SP = { r: false, m: false, w: 0 };
  try { var sp0 = JSON.parse(localStorage.getItem(SKEY) || 'null'); if (sp0) { SP.r = !!sp0.r; SP.m = !!sp0.m; SP.w = +sp0.w > 0 ? Math.round(+sp0.w) : 0; } } catch (e) {}
  var sides = [];
  function side(sec, o) {
    if (!sec || !o || !o.stage || sec.__mesSide) return sec && sec.__mesSide;
    var stage = o.stage; stage.setAttribute('data-mes-stage', '');
    var tools = document.createElement('div'); tools.className = 'mes-ptools';
    function mk(txt, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'mes-ptb'; b.textContent = txt; b.title = title; b.addEventListener('click', fn); tools.appendChild(b); return b; }
    var q = { sec: sec, o: o, on: false };
    q.hide = mk('‹ Hide panel', 'Hide the controls: only the board stays', function () { SP.m = !SP.m; save(); sides.forEach(apply); });
    q.hide.classList.add('mes-phide');
    q.flip = mk('⇄', 'Put the panel on the other side', function () { SP.r = !SP.r; save(); sides.forEach(apply); });
    q.flip.classList.add('mes-pflip');
    if (o.close) { q.close = mk('✕', 'Close: back to the page (Esc)', function () { o.close(); }); q.close.classList.add('mes-pclose'); }
    // the X on the small tab hides even the tab, until this full screen / Fill window is closed and opened again
    // (or the very edge of the picture is tapped, so a phone without Esc can always get back)
    q.go = mk('×', 'Hide this tab too (comes back next time, or tap the very edge)', function () { q.gone = true; q.apply(); });
    q.go.classList.add('mes-pgo');
    sec.addEventListener('pointerdown', function (e) {
      if (!q.gone || !sec.classList.contains('mes-pmini')) return;
      var r = sec.getBoundingClientRect(), d = SP.r ? r.right - e.clientX : e.clientX - r.left;
      if (d >= 0 && d < 36) { q.gone = false; q.apply(); }
    }, true);
    sec.insertBefore(tools, sec.firstChild === stage ? stage : sec.firstChild);
    // drag the line between the panel and the picture to make the panel wider / narrower (double-click = automatic width)
    var grip = document.createElement('button'); grip.type = 'button'; grip.className = 'mes-pgrip';
    grip.title = 'Drag to change the panel width (double-click: automatic, arrow keys work too)';
    grip.setAttribute('aria-label', 'Panel width'); grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical');
    sec.appendChild(grip);
    function geo() {
      var r = sec.getBoundingClientRect(), cs = getComputedStyle(sec);
      return { r: r, pl: parseFloat(cs.paddingLeft) || 0, pr: parseFloat(cs.paddingRight) || 0, gap: parseFloat(cs.columnGap) || 12 };
    }
    function maxW(w) { return Math.max(160, Math.min(w * 0.7, w - 200)); }
    function setW(px, done) {
      SP.w = Math.round(Math.max(160, Math.min(maxW(sec.clientWidth), px)));
      sides.forEach(apply);
      if (done) save();
      if (!q.raf) q.raf = requestAnimationFrame(function () { q.raf = 0; try { window.dispatchEvent(new Event('resize')); } catch (e) {} if (o.onChange) { try { o.onChange(true); } catch (e) {} } });
    }
    grip.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return; e.preventDefault();
      try { grip.setPointerCapture(e.pointerId); } catch (x) {}
      sec.classList.add('mes-pdrag');
      var g = geo();
      function mv(ev) { setW(SP.r ? g.r.right - g.pr - ev.clientX - g.gap / 2 : ev.clientX - g.r.left - g.pl - g.gap / 2); }
      function up(ev) {
        grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        sec.classList.remove('mes-pdrag'); save();
      }
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
    function autoAgain() { SP.w = 0; save(); sides.forEach(apply); try { window.dispatchEvent(new Event('resize')); } catch (e) {} if (o.onChange) { try { o.onChange(true); } catch (e) {} } }
    grip.addEventListener('dblclick', autoAgain);
    grip.addEventListener('keydown', function (e) {
      var k = e.key, cur = SP.w || autoW(sec.clientWidth), step = e.shiftKey ? 60 : 20, d = 0;
      if (k === 'ArrowLeft') d = SP.r ? step : -step; else if (k === 'ArrowRight') d = SP.r ? -step : step;
      else if (k === 'Home') { e.preventDefault(); setW(160, true); return; } else if (k === 'End') { e.preventDefault(); setW(maxW(sec.clientWidth), true); return; }
      else if (k === 'Enter') { e.preventDefault(); autoAgain(); return; }
      if (d) { e.preventDefault(); setW(cur + d, true); }
    });
    q.grip = grip;
    // the panel scrolls inside the card: keep the grip covering the visible height, not just the top screenful
    function gripY() { grip.style.top = sec.scrollTop + 'px'; grip.style.bottom = 'auto'; grip.style.height = sec.clientHeight + 'px'; }
    sec.addEventListener('scroll', function () { if (q.on) gripY(); }, { passive: true });
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(SP)); } catch (e) {} }
    q.apply = function () {
      var open = !!(o.open && o.open()), w = sec.clientWidth, h = sec.clientHeight;
      var want = open && w >= 480 && w >= h * 1.2;
      var was = q.on + '|' + sec.classList.contains('mes-pmini') + '|' + sec.classList.contains('mes-pright');
      sec.classList.toggle('mes-pside', want);
      sec.classList.toggle('mes-pmini', want && SP.m);
      sec.classList.toggle('mes-pright', want && SP.r);
      if (!open) q.gone = false;
      sec.classList.toggle('mes-pgone', want && SP.m && !!q.gone);
      q.hide.textContent = SP.m ? (SP.r ? '‹' : '›') : '‹ Hide panel';
      q.hide.title = SP.m ? 'Show the panel' : 'Hide the controls: only the board stays';
      q.hide.setAttribute('aria-pressed', SP.m ? 'true' : 'false');
      if (want) {
        var cs = getComputedStyle(sec), padV = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        var pw = SP.w ? Math.round(Math.max(160, Math.min(maxW(w), SP.w))) : autoW(w);
        sec.style.setProperty('--mes-pw', pw + 'px');
        if (getComputedStyle(sec).position === 'static') { sec.style.position = 'relative'; q.pos = true; }
        var gg = geo(), gx = (SP.r ? gg.r.width - gg.pr - pw - gg.gap / 2 : gg.pl + pw + gg.gap / 2) - 7;
        grip.style.left = Math.round(gx) + 'px';
        gripY();
        grip.setAttribute('aria-valuenow', pw); grip.setAttribute('aria-valuemin', 160); grip.setAttribute('aria-valuemax', Math.round(maxW(w)));
        stage.style.height = Math.max(120, h - padV) + 'px';
        sec.style.setProperty('--mes-sh', Math.max(120, h - padV) + 'px');
      } else { if (q.pos) { sec.style.position = ''; q.pos = false; } stage.style.height = ''; sec.style.removeProperty('--mes-pw'); sec.style.removeProperty('--mes-sh'); }
      q.on = want;
      var now = q.on + '|' + sec.classList.contains('mes-pmini') + '|' + sec.classList.contains('mes-pright');
      if (now !== was && o.onChange) { try { o.onChange(want); } catch (e) {} }
    };
    function apply2() { q.apply(); }
    sides.push(q);
    window.addEventListener('resize', apply2);
    document.addEventListener('fullscreenchange', function () { setTimeout(apply2, 60); setTimeout(apply2, 400); });
    if (window.ResizeObserver) new ResizeObserver(apply2).observe(sec);
    sec.__mesSide = q;
    q.apply();
    return q;
  }
  function apply(q) { q.apply(); }
  function autoW(w) { return Math.round(Math.max(190, Math.min(320, w * 0.3))); }
  function changed(p) {
    if (p.sec.__mesSide) p.sec.__mesSide.apply(); try { if (p.opts.onChange) p.opts.onChange(p.sec.classList.contains('mes-pfill')); } catch (e) {} try { window.dispatchEvent(new Event('resize')); } catch (e) {} }
  function L(p, s) { try { return p.opts.t ? p.opts.t(s) || s : s; } catch (e) { return s; } } // opts.t = the page's translate function
  function themeIco(p) {
    var d = document.body.classList.contains('dark-mode');
    p.th.textContent = d ? '\u2600\uFE0E' : '\u263E'; p.th.title = L(p, d ? 'Switch to light' : 'Switch to dark'); p.th.setAttribute('aria-label', p.th.title);
  }
  function paint(p) {
    var on = p.sec.classList.contains('mes-pfill'), fs = fsEl() === p.sec;
    p.fill.setAttribute('aria-pressed', on && !fs ? 'true' : 'false');
    p.fill.textContent = L(p, on && !fs ? '✕ Close' : '⤢ Fill window');
    p.fill.title = p.opts.noEsc ? L(p, on && !fs ? 'Back to the page' : 'Cover the browser window with this card') : L(p, on && !fs ? 'Back to the page (Esc)' : 'Cover the browser window with this card (Esc closes)');
    if (p.step) paintStep(p, on);
    if (p.th) { p.th.hidden = !(on || fs) || !!p.opts.noTheme; themeIco(p); }
    if (p.fs && p.ios) { p.fs.hidden = on; return; }
    if (p.fs) { p.fs.setAttribute('aria-pressed', fs ? 'true' : 'false'); p.fs.textContent = L(p, fs ? '✕ Exit full screen' : resumeP === p ? '⛶ Back to full screen' : '⛶ Full screen'); p.fs.classList.toggle('mes-presume', resumeP === p && !fs); }
  }
  /* ---- step through the page's other cards without leaving Fill window / full screen ---- */
  var all = [];
  function shown(q) { return q === open || (q.sec.isConnected && q.sec.getClientRects().length > 0); }
  function list() {
    return all.filter(function (q) { return q.opts.step !== false && shown(q); })
      .sort(function (a, b) { return a.sec.compareDocumentPosition(b.sec) & 4 ? -1 : 1; });
  }
  function titleOf(q, i) {
    if (q.opts.title) return q.opts.title;
    var h = q.sec.querySelector('h1,h2,h3,h4,legend,summary');
    var t = '';
    if (h) { var c = h.cloneNode(true); c.querySelectorAll('.mes-pbtns,button,select,input').forEach(function (x) { x.remove(); }); t = c.textContent; }
    if (!t.trim()) { // no heading: the picked tab of a tab row ("Table: Queries"), else the card's own label
      var tb = q.sec.querySelector('[role="tablist"] [aria-pressed="true"],[role="tablist"] [aria-selected="true"]');
      if (tb) { var tl = tb.closest('[role="tablist"]').getAttribute('aria-label'); t = (tl ? tl + ': ' : '') + tb.textContent; }
    }
    t = (t || q.sec.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
    return t.length > 60 ? t.slice(0, 58) + '…' : t || L(q, 'Card') + ' ' + (i + 1);
  }
  function paintStep(p, on) {
    var ls = on ? list() : [], i = ls.indexOf(p);
    p.step.hidden = !(on && ls.length > 1 && i >= 0);
    if (p.step.hidden) return;
    var sel = p.stepSel, key = ls.map(function (q, j) { return titleOf(q, j); }).join('\n');
    if (sel.__key !== key) {
      sel.innerHTML = ''; sel.__key = key;
      ls.forEach(function (q, j) { var o = document.createElement('option'); o.value = j; o.textContent = (j + 1) + ' / ' + ls.length + ' · ' + titleOf(q, j); sel.appendChild(o); });
    }
    sel.value = String(i);
    p.stepPrev.title = L(p, 'Previous card') + ': ' + titleOf(ls[(i - 1 + ls.length) % ls.length], 0) + ' (PageUp, Alt+←)';
    p.stepNext.title = L(p, 'Next card') + ': ' + titleOf(ls[(i + 1) % ls.length], 0) + ' (PageDown, Alt+→)';
  }
  function goTo(p, q) {
    if (!q || q === p) return;
    var fs = fsEl() === p.sec;
    q.stepped = true; p.stepped = false;
    if (fs && q.fs && !q.ios) {
      // leave full screen on this card, then ask for it on the next one (the click / key still counts as the user's gesture)
      fsP = null;
      var go = function () {
        try { var r = (q.sec.requestFullscreen || q.sec.webkitRequestFullscreen).call(q.sec); if (r && r.catch) r.catch(function () { setFill(q, true); }); }
        catch (e) { setFill(q, true); }
      };
      try { var x = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (x && x.then) x.then(go, go); else setTimeout(go, 80); } catch (e) { setFill(q, true); }
    } else setFill(q, true);
  }
  function step(p, d) {
    var ls = list(), i = ls.indexOf(p);
    if (ls.length < 2 || i < 0) return;
    goTo(p, ls[(i + d + ls.length) % ls.length]);
  }
  function setFill(p, on) {
    if (!on && resumeP === p) { resumeP = null; fsP = null; }
    if (!on && p.tip) { p.tip.remove(); p.tip = null; }
    if (on && open && open !== p) setFill(open, false);
    p.sec.classList.toggle('mes-pfill', on);
    document.documentElement.classList.toggle('mes-pfill-on', on);
    // opts.remember (a name): a refresh of this browser tab comes back in Fill window (sessionStorage, so a new visit starts on the page)
    if (p.opts.remember) { try { if (on) sessionStorage.setItem('mes-panel:fill:' + p.opts.remember, '1'); else sessionStorage.removeItem('mes-panel:fill:' + p.opts.remember); } catch (e) {} }
    open = on ? p : null;
    paint(p); changed(p);
    if (on) { try { p.sec.focus({ preventScroll: true }); } catch (e) {} }
    // closed a card that was reached with Prev / Next: show it on the page, not the card the visitor started from
    else if (p.stepped) { p.stepped = false; try { p.sec.scrollIntoView({ block: 'start' }); } catch (e) {} }
  }
  document.addEventListener('keydown', function (e) {
    if (open && open.step && !open.step.hidden && !e.ctrlKey && !e.metaKey) {
      var t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      var d = 0, k = e.key;
      if (e.altKey && !e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) d = k === 'ArrowLeft' ? -1 : 1;
      else if (!e.altKey && !e.shiftKey && !typing && (k === 'PageUp' || k === 'PageDown')) {
        // PageUp / PageDown scroll a long card first; at its top / bottom they go to the previous / next card
        var c = open.sec, up = k === 'PageUp';
        if (up ? c.scrollTop <= 1 : c.scrollTop + c.clientHeight >= c.scrollHeight - 2) d = up ? -1 : 1;
      }
      if (d && !(typing && e.altKey && t.tagName !== 'SELECT')) { e.preventDefault(); step(open, d); return; }
    }
    if (e.key === 'Escape' && open && !fsEl() && !open.opts.noEsc) { e.preventDefault(); var p = open; setFill(p, false); try { p.fill.focus({ preventScroll: true }); } catch (x) {} }
  });
  /* phones: locking the screen (or switching apps) ends full screen, and a page may only ask for it again after a tap. So the card
     stays covering the window, a "Back to full screen" pill shows, and the next tap anywhere puts it back on the whole screen. */
  var fsP = null, hidAt = 0, visAt = 0, resumeP = null;
  function armResume(p) {
    resumeP = p; p.sec.classList.add('mes-pfill'); document.documentElement.classList.add('mes-pfill-on'); open = p; paint(p); changed(p);
  }
  function tryResume() {
    var p = resumeP; if (!p || fsEl()) return; resumeP = null;
    if (!p.sec.classList.contains('mes-pfill')) { paint(p); return; }
    try { var r = (p.sec.requestFullscreen || p.sec.webkitRequestFullscreen).call(p.sec); if (r && r.catch) r.catch(function () { paint(p); }); } catch (e) {}
    paint(p);
  }
  // a tap on the card's own buttons (Close / Back to full screen / Hide panel) does what that button says: resuming here first made
  // Close ask for full screen again, so the card came straight back (a phone after the screen was turned off and on)
  document.addEventListener('pointerup', function (e) {
    if (!resumeP || document.hidden || document.documentElement.dataset.mesRec) return;   // not in the middle of a recording: it would change the size of what is filmed
    var t = e.target; if (t && t.closest && t.closest('.mes-pbtns, .mes-ptb')) return;
    tryResume();
  }, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hidAt = Date.now(); return; }
    visAt = Date.now(); var el = fsEl(); if (fsP && el !== fsP.sec && !resumeP) armResume(fsP);
  });
  /* the browser leaves full screen by itself to show its own window ("Choose what to share"): keepFull() just before keeps the card covering
     the window meanwhile, backFull() afterwards asks for full screen again. If the browser wants a click for that, the next one does it. */
  var keepTill = 0;
  function keepFull() { if (fsP) keepTill = Date.now() + 180000; }
  function backFull() {
    keepTill = 0; var p = resumeP; if (!p || fsEl()) return Promise.resolve(false);
    try { var r = (p.sec.requestFullscreen || p.sec.webkitRequestFullscreen).call(p.sec); return Promise.resolve(r).then(function () { return true; }, function () { return false; }); } catch (e) { return Promise.resolve(false); }
  }
  function onFs() {
    var el = fsEl();
    if (fsP && el !== fsP.sec && (Date.now() < keepTill || document.hidden || Date.now() - hidAt < 2500 || Date.now() - visAt < 2500)) { var lost = fsP; fsP = null; armResume(lost); fsP = lost; return; }
    fsP = el && el.__mesPanel ? el.__mesPanel : null;
    if (el) resumeP = null;
    if (open && el !== open.sec) { var p = open; open = null; p.sec.classList.remove('mes-pfill'); document.documentElement.classList.remove('mes-pfill-on'); paint(p); changed(p); }
    if (el && el.__mesPanel) { var q = el.__mesPanel; q.sec.classList.add('mes-pfill'); open = q; paint(q); changed(q); }
    // opts.noEsc (a page that uses Esc itself, e.g. a spreadsheet cancelling a cell edit): in real full screen ask the browser to give
    // Esc to the page (Keyboard Lock, Chrome / Edge / Opera / Brave); leaving full screen is then a long press of Esc or the button
    try { if (navigator.keyboard && navigator.keyboard.lock) { if (el && el.__mesPanel && el.__mesPanel.opts.noEsc) navigator.keyboard.lock(['Escape']).catch(function () {}); else if (!el) navigator.keyboard.unlock(); } } catch (x) {}
  }
  document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
  function add(sec, opts) {
    if (!sec || sec.__mesPanel) return;
    opts = opts || {};
    var bar = opts.bar || sec.querySelector('h2') && sec.querySelector('h2').parentNode || sec;
    var g = document.createElement('span'); g.className = 'mes-pbtns';
    var p = { sec: sec, opts: opts };
    p.fill = document.createElement('button'); p.fill.type = 'button'; p.fill.className = 'mes-pbtn';
    p.fill.addEventListener('click', function () {
      if (fsEl() === sec) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      setFill(p, !sec.classList.contains('mes-pfill'));
    });
    /* light / dark switch, shown only while the card covers the window or screen (the page's own header button is hidden then; 2026-12-01).
       It clicks the header's #themeToggleBtn so the saved choice and the page's own dark rules stay in step. opts.noTheme turns it off. */
    p.th = document.createElement('button'); p.th.type = 'button'; p.th.className = 'mes-ptb mes-ptheme'; p.th.hidden = true;
    p.th.addEventListener('click', function () {
      var b = document.getElementById('themeToggleBtn');
      if (b) b.click();
      else { var d = !document.body.classList.contains('dark-mode'); document.body.classList.toggle('dark-mode', d); try { localStorage.setItem('theme', d ? 'dark' : 'light'); } catch (e) {} }
      setTimeout(function () { themeIco(p); }, 0);
    });
    g.appendChild(p.th);
    g.appendChild(p.fill);
    if (canFs) {
      p.fs = document.createElement('button'); p.fs.type = 'button'; p.fs.className = 'mes-pbtn'; p.fs.title = L(p, 'Show this card on the whole screen');
      p.fs.addEventListener('click', function () {
        if (fsEl() === sec) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
        if (open === p) { sec.classList.remove('mes-pfill'); document.documentElement.classList.remove('mes-pfill-on'); open = null; }
        var r = (sec.requestFullscreen || sec.webkitRequestFullscreen).call(sec);
        if (r && r.catch) r.catch(function () { setFill(p, true); });
      });
      g.appendChild(p.fs);
    } else if (iosPhone) {
      p.ios = true;
      p.fs = document.createElement('button'); p.fs.type = 'button'; p.fs.className = 'mes-pbtn'; p.fs.textContent = L(p, '⛶ Full screen');
      p.fs.title = L(p, 'Fill the screen (iPhone: for real full screen, Add to Home Screen)');
      p.fs.addEventListener('click', function () { setFill(p, true); iosTip(p); });
      g.appendChild(p.fs);
    }
    if (opts.step !== false) {
      var sp = document.createElement('span'); sp.className = 'mes-pstep'; sp.hidden = true;
      var mkb = function (html, d) { var b = document.createElement('button'); b.type = 'button'; b.className = 'mes-ptb'; b.innerHTML = html; b.addEventListener('click', function () { step(p, d); }); sp.appendChild(b); return b; };
      p.stepPrev = mkb('‹<span class="mes-pw"> ' + L(p, 'Prev') + '</span>', -1);
      p.stepSel = document.createElement('select'); p.stepSel.setAttribute('aria-label', L(p, 'Go to another card'));
      p.stepSel.addEventListener('change', function () { var ls = list(); goTo(p, ls[+p.stepSel.value]); });
      sp.appendChild(p.stepSel);
      p.stepNext = mkb('<span class="mes-pw">' + L(p, 'Next') + ' </span>›', 1);
      p.step = sp; g.insertBefore(sp, g.firstChild);
    }
    if (!sec.hasAttribute('tabindex')) sec.setAttribute('tabindex', '-1');
    sec.__mesPanel = p; all.push(p);
    bar.appendChild(g);
    paint(p);
    if (opts.remember) { var was = null; try { was = sessionStorage.getItem('mes-panel:fill:' + opts.remember); } catch (e) {} if (was && !open) setTimeout(function () { if (!open) setFill(p, true); }, 0); }
    if (opts.stage) side(sec, { stage: opts.stage, open: function () { return sec.classList.contains('mes-pfill'); },
      onChange: function (on) { try { if (opts.onChange) opts.onChange(true, on); } catch (e) {} try { window.dispatchEvent(new Event('resize')); } catch (e) {} },
      close: function () { if (fsEl() === sec) (document.exitFullscreen || document.webkitExitFullscreen).call(document); else setFill(p, false); } });
    return p;
  }
  window.MESPanel = { add: add, side: side, keepFull: keepFull, backFull: backFull, close: function () { if (open) setFill(open, false); } };
})();
