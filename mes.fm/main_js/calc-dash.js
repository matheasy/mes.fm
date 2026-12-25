/* Dashboard view for the tool-shell calculators (grade, weighted average, GPA, CWA, BMI + kids, BMR / TDEE, body fat, macro, ideal weight).
   Put data-calc-dash on the tool root (<div class="tu" ...>) and load this script (it loads /main_js/panel-view.js itself when missing).
   A bar at the top of the tool: "▦ Dashboard" (lay the tool out side by side inside the page itself: Wide / Theatre, saved), "Columns ▾",
   "⇄" (inputs left / right), "◧ Inputs" (hide the input column) and MESPanel's "⤢ Fill window" / "⛶ Full screen" (always the dashboard).
   Dashboard = the inputs (#*-setup, #*-opts or [data-dash="in"]) in one sticky column, everything else (result tiles, charts, tables,
   saved history) flowing through newspaper columns beside it; notices and course / term tabs (role=tablist, [data-dash="top"]) run across
   the top; [data-dash="flow"] = use this wrapper's children instead; [data-dash="skip"] stays where it is. The explanation (.tu-seo)
   stays under the dashboard in the page and is hidden in Fill window. Nothing is cloned: the same elements move into the grid (comment
   placeholders mark where they were) and go back when the dashboard closes, so the calculators' own code is untouched.
   Settings (shared by every calculator): localStorage mes-calcdash = {on, cols (0 = auto), r, hi, w (input column width, px)}. */
(function () {
  'use strict';
  if (window.MESCalcDash) return;
  var KEY = 'mes-calcdash', S = { on: false, cols: 0, r: false, hi: false, w: 0 };
  try { var s0 = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s0) for (var k in S) if (k in s0) S[k] = s0[k]; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  var MIN_PAGE = 860; // the in-page dashboard needs at least this much width (Wide / Theatre); below it the page stays as it was

  var css =
    '.mcd-bar{display:flex;flex-wrap:wrap;align-items:center;gap:.4em .5em;margin:0 0 .8em;font-size:.95em}' +
    '.mcd-bar .mcd-lab{font-size:.82em;font-weight:700;opacity:.75;margin-right:.1em}' +
    '.mcd-b{font:inherit;font-size:.82em;line-height:1.2;padding:.3em .75em;border-radius:999px;border:1px solid #b9c2cc;background:transparent;color:inherit;cursor:pointer;white-space:nowrap}' +
    '.mcd-b:hover{background:rgba(128,128,128,.12)}.mcd-b[aria-pressed="true"]{background:#1d6fd1;border-color:#1d6fd1;color:#fff}' +
    '.mcd-b[hidden],.mcd-sel[hidden],.mcd-lab[hidden]{display:none!important}' +
    '.mcd-sel{font:inherit;font-size:.82em;line-height:1.2;padding:.28em .5em;border-radius:999px;border:1px solid #b9c2cc;background:#fff;color:#1f2933;cursor:pointer}' +
    'body.dark-mode .mcd-b{border-color:#555;color:#e3e7ec}body.dark-mode .mcd-b[aria-pressed="true"]{background:#6ea8fe;border-color:#6ea8fe;color:#111}' +
    'body.dark-mode .mcd-sel{background:#26292e;color:#e3e7ec;border-color:#555}' +
    '.mcd-bar .mes-pbtns{margin-left:0}.mcd-bar>.mcd-langin{margin:0 0 0 auto!important;float:none!important;position:relative;font-size:.9em}.mcd-bar>.mcd-langin~.mes-pbtns{margin-left:0}.mcd-bar:not(:has(.mcd-langin))>.mes-pbtns{margin-left:auto}' +
    /* the grid */
    '.mcd-grid{display:grid;grid-template-columns:var(--mcd-iw,23em) minmax(0,1fr);gap:1.2em;align-items:start;position:relative}' +
    '.mcd-grid.mcd-r{grid-template-columns:minmax(0,1fr) var(--mcd-iw,23em)}.mcd-grid.mcd-r>.mcd-in{order:2}' +
    '.mcd-grid.mcd-hi{grid-template-columns:minmax(0,1fr)!important}.mcd-grid.mcd-hi>.mcd-in,.mcd-grid.mcd-hi>.mcd-grip{display:none}' +
    '.mcd-top{grid-column:1/-1;min-width:0}.mcd-top>*{margin-top:0}' +
    '.mcd-wide{grid-column:1/-1;min-width:0}.mcd-wide:empty,.mcd-top:empty{display:none}' +
    '.mcd-grid.mcd-noin{grid-template-columns:minmax(0,1fr)!important}.mcd-noin>.mcd-in,.mcd-noin>.mcd-grip{display:none!important}' +
    '.mcd-split.mcd-sp2:not([hidden]){display:grid;grid-template-columns:var(--mcd-iw,23em) minmax(0,1fr);gap:1.2em;align-items:start}' +
    '.mcd-split.mcd-sp2>:first-child{grid-column:1;grid-row:1/span 30;position:sticky;top:var(--mcd-top,70px);max-height:calc(100vh - var(--mcd-top,70px) - 12px);overflow:auto;overscroll-behavior:contain;margin:0!important;scrollbar-width:thin}' +
    '.mcd-split.mcd-sp2>:not(:first-child){grid-column:2;min-width:0}' +
    '.mcd-r .mcd-split.mcd-sp2:not([hidden]){grid-template-columns:minmax(0,1fr) var(--mcd-iw,23em)}.mcd-r .mcd-split.mcd-sp2>:first-child{grid-column:2}.mcd-r .mcd-split.mcd-sp2>:not(:first-child){grid-column:1}' +
    '.mcd-hi .mcd-split.mcd-sp2:not([hidden]){grid-template-columns:minmax(0,1fr)!important}.mcd-hi .mcd-split.mcd-sp2>:first-child{display:none}.mcd-hi .mcd-split.mcd-sp2>:not(:first-child){grid-column:1}' +
    /* tools with tab panels: in Fill window the whole card scrolls (each panel has its own inputs) */
    '.mes-pfill.mcd-on.mcd-scroll{overflow:auto!important;--mcd-top:52px}.mes-pfill.mcd-on.mcd-scroll>.mcd-grid{flex:none;grid-template-rows:none;align-items:start}' +
    '.mes-pfill.mcd-on.mcd-scroll>.mcd-grid>.mcd-outs{overflow:visible;height:auto}.mes-pfill.mcd-on.mcd-scroll>.mcd-grid>.mcd-in{position:sticky;height:auto;max-height:calc(100vh - 64px)}' +
    '.mcd-in{min-width:0;position:sticky;top:var(--mcd-top,70px);max-height:calc(100vh - var(--mcd-top,70px) - 12px);overflow:auto;overscroll-behavior:contain;padding:2px;scrollbar-width:thin}' +
    '.mcd-in>*{margin-top:0!important;margin-bottom:1em!important}.mcd-in>*:last-child{margin-bottom:0!important}' +
    '.mcd-in .tu-row{flex-wrap:wrap}.mcd-in .tu-field{min-width:0}' +
    '.mcd-outs{min-width:0}' +
    '.mcd-out{column-width:var(--mcd-cw,22em);column-gap:1.2em;column-fill:balance}' +
    '.mcd-out[data-cols]{column-width:auto;column-count:var(--mcd-cc)}' +
    '.mcd-out>*,.mcd-out>*>*{min-width:0}' +
    '.mcd-out .tu-card,.mcd-out .tu-stats,.mcd-out .tu-table-wrap,.mcd-out details,.mcd-out figure,.mcd-out svg,.mcd-out canvas,.mcd-out [class*="-card"],.mcd-out [class*="-chart"]{break-inside:avoid;page-break-inside:avoid}' +
    '.mcd-out>:first-child,.mcd-out>:first-child>:first-child:not([hidden]){margin-top:0}' +
    '.mcd-out h2,.mcd-out h3{break-after:avoid;page-break-after:avoid;margin-top:.4em}' +
    '.mcd-out .tu-stats:not([hidden]){display:grid!important;grid-template-columns:repeat(auto-fill,minmax(9.5em,1fr));gap:.6em}' +
    '.mcd-out .tu-card,.mcd-out .tu-stats{margin-top:0;margin-bottom:1em}' +
    '.mcd-out .tu-table-wrap{overflow-x:auto}' +
    '.mcd-out .tu-stat__v,.mcd-out .tu-stat b{overflow-wrap:break-word}' +
    /* grip between the columns: drag to change the input column width */
    '.mcd-grip{position:absolute;top:0;bottom:0;width:14px;margin-left:-7px;cursor:col-resize;touch-action:none;background:transparent;border:0;padding:0;z-index:5}' +
    '.mcd-grip::after{content:"";position:sticky;display:block;top:45%;margin:0 auto;width:4px;height:48px;border-radius:3px;background:rgba(128,128,128,.4)}' +
    '.mcd-grip:hover::after,.mcd-grip:focus-visible::after,.mcd-drag .mcd-grip::after{background:#1d6fd1}body.dark-mode .mcd-grip:hover::after{background:#6ea8fe}' +
    '.mcd-grip:focus{outline:none}.mcd-drag,.mcd-drag *{cursor:col-resize!important;user-select:none!important}' +
    /* in-page dashboard: the explanation stays under it; Fill window / full screen: inputs and results scroll on their own */
    '.mes-pfill.mcd-on>.tu-seo,.mes-pfill.mcd-on>[class*="mes-sf"],.mes-pfill.mcd-on .mcd-out .tu-seo{display:none!important}' +
    '.mes-pfill.mcd-on{--mcd-top:0px}' +
    '.mes-pfill.mcd-on>.mcd-grid{flex:1 1 auto;min-height:0;grid-template-rows:auto minmax(0,1fr);align-items:stretch}' +
    '.mes-pfill.mcd-on>.mcd-grid>.mcd-in{position:static;max-height:none;height:100%;box-sizing:border-box}' +
    '.mes-pfill.mcd-on>.mcd-grid>.mcd-outs{overflow:auto;overscroll-behavior:contain;height:100%;padding-right:4px;scrollbar-width:thin}' +
    '.mes-pfill.mcd-on>.mcd-grid>.mcd-grip{top:0;bottom:0}' +
    '.mes-pfill.mcd-on>.mcd-bar{position:sticky;top:0;z-index:6;margin-bottom:.6em}' +
    '.mes-pfill.mcd-on{overflow:hidden!important}' +
    /* narrow windows (a phone held upright): one column, the page simply scrolls */
    '@media (max-width:700px){.mcd-split.mcd-sp2:not([hidden]){display:block}.mcd-split.mcd-sp2>:first-child{position:static;max-height:none;overflow:visible;margin-bottom:1em!important}.mcd-grid,.mcd-grid.mcd-r{grid-template-columns:minmax(0,1fr)!important}.mcd-grid.mcd-r>.mcd-in{order:0}.mcd-grip{display:none!important}' +
      '.mcd-in{position:static;max-height:none;overflow:visible}.mes-pfill.mcd-on{overflow:auto!important}.mes-pfill.mcd-on>.mcd-grid{display:block}' +
      '.mes-pfill.mcd-on>.mcd-grid>.mcd-outs{overflow:visible;height:auto}.mes-pfill.mcd-on>.mcd-grid>.mcd-in{height:auto}.mes-pfill.mcd-on>.mcd-grid>.mcd-in{margin-bottom:1em}' +
      '.mcd-bar .mes-pbtns{margin-left:0}.mcd-bar .mcd-lab,.mcd-bar .mcd-cols,.mcd-bar .mcd-flip,.mcd-bar .mcd-hi{display:none!important}}' +
    /* a phone held sideways: smaller input column */
    '@media (max-height:520px) and (min-width:701px){.mcd-grid{--mcd-iw:min(var(--mcd-iw0,23em),42vw)}.mcd-bar{margin-bottom:.4em}.mcd-bar .mcd-lab{display:none}.mcd-out[data-cols]{column-count:1}}' +
    '@media print{.mcd-bar,.mcd-grip{display:none!important}.mcd-grid{display:block}.mcd-in{position:static;max-height:none;overflow:visible}.mcd-out{column-width:auto;column-count:1}}';
  var st = document.createElement('style'); st.id = 'mes-calcdash-css'; st.textContent = css; document.head.appendChild(st);

  var all = [];
  function role(el) {
    var d = el.getAttribute('data-dash');
    if (d) return d;
    var id = el.id || '';
    if (el.classList.contains('tu-seo') || /(^| )mes-sf/.test(el.className) || el.querySelector(':scope > .tu-seo') || el.classList.contains('tu-toast') || el.classList.contains('mcd-bar') || /^(SCRIPT|STYLE|TEMPLATE|LINK)$/.test(el.tagName)) return 'skip';
    if (/-lang$/.test(id) || /(^| )[a-z]+-lang( |$)/.test(el.className)) return 'lang';
    if (/-notice$/.test(id) || el.getAttribute('role') === 'tablist') return 'top';
    if (el.getAttribute('role') === 'tabpanel' || /(^| )[a-z]{2}-(pane|panel)( |$)/.test(el.className)) return 'split';
    if (/-(setup|opts|options|inputs)$/.test(id) || /(^| )[a-z]{2}-in( |$)/.test(el.className)) return 'in';
    return 'out';
  }
  function items(root) {
    var out = [];
    (function walk(par) {
      Array.prototype.slice.call(par.children).forEach(function (el) {
        var r = role(el);
        if (r === 'flow') { out.push({ el: el, r: 'flowbox' }); walk(el); return; }
        if (r !== 'skip') out.push({ el: el, r: r });
      });
    })(root);
    return out;
  }

  function add(root) {
    if (!root || root.__mcd) return;
    var q = { root: root, moved: [], active: false };
    root.__mcd = q; all.push(q);
    // ▲ ▼ buttons in the number boxes (main_js/num-step.js)
    if (!root.hasAttribute('data-no-step')) { root.setAttribute('data-num-step', ''); if (!window.MESNumStep && !document.getElementById('mes-numstep-js')) { var ns = document.createElement('script'); ns.id = 'mes-numstep-js'; ns.src = '/main_js/num-step.js?v=1'; ns.async = true; document.head.appendChild(ns); } }
    var bar = document.createElement('div'); bar.className = 'mcd-bar';
    bar.innerHTML = '<span class="mcd-lab">View:</span>' +
      '<button type="button" class="mcd-b mcd-on" title="Inputs beside the results, like a dashboard (needs a wide page: Wide or Theatre)">▦ Dashboard</button>' +
      '<select class="mcd-sel mcd-cols" aria-label="Result columns" title="How many columns of results"><option value="0">Columns: Auto</option><option value="1">1 column</option><option value="2">2 columns</option><option value="3">3 columns</option><option value="4">4 columns</option></select>' +
      '<button type="button" class="mcd-b mcd-flip" title="Put the inputs on the other side">⇄</button>' +
      '<button type="button" class="mcd-b mcd-hi" title="Hide the inputs: the results get the whole width">◧ Inputs</button>';
    root.insertBefore(bar, root.firstChild);
    q.bar = bar;
    // the language menu sits on the bar's line, just before the panel buttons (saves a row; never moved back)
    q.bOn = bar.querySelector('.mcd-on'); q.bCols = bar.querySelector('.mcd-cols'); q.bFlip = bar.querySelector('.mcd-flip'); q.bHi = bar.querySelector('.mcd-hi');
    q.bOn.addEventListener('click', function () { S.on = !S.on; save(); all.forEach(update); });
    q.bCols.addEventListener('change', function () { S.cols = +q.bCols.value || 0; save(); all.forEach(update); });
    q.bFlip.addEventListener('click', function () { S.r = !S.r; save(); all.forEach(update); });
    q.bHi.addEventListener('click', function () { S.hi = !S.hi; save(); all.forEach(update); });
    // grid parts (made once, filled on demand)
    q.grid = document.createElement('div'); q.grid.className = 'mcd-grid';
    q.top = document.createElement('div'); q.top.className = 'mcd-top';
    q.wide = document.createElement('div'); q.wide.className = 'mcd-wide';
    q.inp = document.createElement('div'); q.inp.className = 'mcd-in'; q.inp.setAttribute('aria-label', 'Inputs');
    q.outs = document.createElement('div'); q.outs.className = 'mcd-outs';
    q.out = document.createElement('div'); q.out.className = 'mcd-out';
    q.outs.appendChild(q.out);
    q.grip = document.createElement('button'); q.grip.type = 'button'; q.grip.className = 'mcd-grip';
    q.grip.title = 'Drag to make the inputs wider or narrower (double-click: standard width, arrow keys work too)';
    q.grip.setAttribute('role', 'separator'); q.grip.setAttribute('aria-orientation', 'vertical'); q.grip.setAttribute('aria-label', 'Input column width');
    q.grid.appendChild(q.top); q.grid.appendChild(q.wide); q.grid.appendChild(q.inp); q.grid.appendChild(q.grip); q.grid.appendChild(q.outs);
    wireGrip(q);
    function go() {
      q.panel = window.MESPanel.add(root, { bar: bar, title: (document.querySelector('h1') || {}).textContent || 'Calculator',
        onChange: function () { update(q); } });
      update(q);
    }
    if (window.MESPanel) go(); else need(go);
    if (window.ResizeObserver) new ResizeObserver(function () { if (!q.busy) update(q); }).observe(root.parentNode || root);
    window.addEventListener('resize', function () { update(q); });
    update(q);
  }
  var waiting = [];
  function need(fn) {
    waiting.push(fn);
    if (waiting.length > 1) return;
    var s = document.createElement('script'); s.src = '/main_js/panel-view.js'; s.defer = true;
    s.onload = function () { var w = waiting; waiting = []; w.forEach(function (f) { try { f(); } catch (e) {} }); };
    document.head.appendChild(s);
  }

  function filled(q) { return q.root.classList.contains('mes-pfill'); }
  function langIn(q) {
    items(q.root).forEach(function (it) { if (it.r === 'lang') { it.el.classList.add('mcd-langin'); q.bar.insertBefore(it.el, q.bar.querySelector('.mes-pbtns')); } });
  }
  function update(q) {
    langIn(q);
    var fill = filled(q), wide = (q.root.clientWidth || 0) >= MIN_PAGE;
    var want = fill || (S.on && wide);
    q.bOn.setAttribute('aria-pressed', want ? 'true' : 'false');
    q.bOn.hidden = fill || !wide;           // the in-page switch only where the page is wide enough
    q.bCols.hidden = q.bFlip.hidden = q.bHi.hidden = !want;
    q.bar.querySelector('.mcd-lab').hidden = q.bOn.hidden && !want;
    q.bCols.value = String(S.cols || 0);
    q.bFlip.setAttribute('aria-pressed', S.r ? 'true' : 'false');
    q.bHi.setAttribute('aria-pressed', S.hi ? 'true' : 'false');
    q.bHi.textContent = S.hi ? '◨ Show inputs' : '◧ Hide inputs';
    if (want !== q.active) { q.busy = true; if (want) on(q); else off(q); q.busy = false; }
    if (!want) return;
    q.grid.classList.toggle('mcd-r', !!S.r);
    q.grid.classList.toggle('mcd-hi', !!S.hi);
    var cc = S.cols || +q.root.getAttribute('data-dash-cols') || 0; // a page can ask for its own default (data-dash-cols)
    if (cc) { q.out.setAttribute('data-cols', cc); q.out.style.setProperty('--mcd-cc', cc); }
    else { q.out.removeAttribute('data-cols'); q.out.style.removeProperty('--mcd-cc'); }
    var gw = q.grid.clientWidth || q.root.clientWidth;
    if (S.w) { var w = Math.round(Math.max(240, Math.min(gw * 0.6, S.w))); q.grid.style.setProperty('--mcd-iw', w + 'px'); q.grid.style.setProperty('--mcd-iw0', w + 'px'); }
    else { var dw = q.root.getAttribute('data-dash-iw'); if (dw) { q.grid.style.setProperty('--mcd-iw', 'min(' + dw + ', 50%)'); q.grid.style.setProperty('--mcd-iw0', dw); } else { q.grid.style.removeProperty('--mcd-iw'); q.grid.style.removeProperty('--mcd-iw0'); } }
    // the floating bar covers the top of the page: stick the inputs just under it
    if (!fill) { var nav = document.getElementById('compact-nav'), t = 12; if (nav && getComputedStyle(nav).position === 'fixed') t += nav.getBoundingClientRect().height; q.grid.style.setProperty('--mcd-top', Math.round(Math.max(t, 64)) + 'px'); }
    placeGrip(q);
  }
  function placeGrip(q) {
    var inp = q.inp, g = q.grid;
    if (S.hi || getComputedStyle(q.grip).display === 'none') return;
    var gap = parseFloat(getComputedStyle(g).columnGap) || 18;
    var x = S.r ? inp.offsetLeft - gap / 2 : inp.offsetLeft + inp.offsetWidth + gap / 2;
    q.grip.style.left = Math.round(x) + 'px';
  }
  function wireGrip(q) {
    var g = q.grip;
    function setW(px, done) { S.w = Math.round(px); if (done) save(); all.forEach(update); try { window.dispatchEvent(new Event('resize')); } catch (e) {} }
    g.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return; e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch (x) {}
      q.root.classList.add('mcd-drag');
      var r = q.grid.getBoundingClientRect();
      function mv(ev) { setW(S.r ? r.right - ev.clientX - 9 : ev.clientX - r.left - 9); }
      function up() { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); q.root.classList.remove('mcd-drag'); save(); }
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    g.addEventListener('dblclick', function () { S.w = 0; save(); all.forEach(update); });
    g.addEventListener('keydown', function (e) {
      var cur = S.w || q.inp.offsetWidth, d = e.shiftKey ? 60 : 20;
      if (e.key === 'ArrowLeft') d = S.r ? d : -d; else if (e.key === 'ArrowRight') d = S.r ? -d : d;
      else if (e.key === 'Enter') { e.preventDefault(); S.w = 0; save(); all.forEach(update); return; } else return;
      e.preventDefault(); setW(cur + d, true);
    });
  }
  function on(q) {
    var list = items(q.root), first = null; q.hasIn = false; q.split = false;
    // tab panels are only split when the tool has no input column of its own (compound interest keeps its inputs on the left)
    var anyIn = list.some(function (it) { return it.r === 'in'; });
    list.forEach(function (it) { if (it.r === 'split' && anyIn) it.r = 'out'; });
    list.forEach(function (it) {
      if (it.r === 'flowbox' || it.r === 'lang') return;
      var ph = document.createComment('mcd');
      it.el.parentNode.insertBefore(ph, it.el);
      if (!first && it.el.parentNode === q.root) first = ph;
      q.moved.push({ el: it.el, ph: ph });
      if (it.r === 'split') {
        // a tab panel: its first card = the inputs, the rest = results in columns beside it (only when it has both)
        it.el.classList.add('mcd-split'); q.split = true;
        var kids = Array.prototype.filter.call(it.el.children, function (c) { return !/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName); });
        if (kids.length > 1) { it.el.classList.add('mcd-sp2'); kids.slice(1).forEach(function (c) { if (!c.classList.contains('mcd-out')) { c.classList.add('mcd-out', 'mcd-tmp'); } }); }
        q.wide.appendChild(it.el); return;
      }
      if (it.r === 'in') q.hasIn = true;
      (it.r === 'in' ? q.inp : it.r === 'top' ? q.top : q.out).appendChild(it.el);
    });
    q.grid.classList.toggle('mcd-noin', !q.hasIn);
    q.root.classList.toggle('mcd-scroll', !!q.split);
    // the grid goes where the first moved part was (a flow wrapper's children: where that wrapper is)
    list.forEach(function (it) { if (it.r === 'flowbox') it.el.setAttribute('data-mcd-empty', ''); });
    var at = first || q.bar.nextSibling;
    q.root.insertBefore(q.grid, at);
    q.root.classList.add('mcd-on'); q.active = true;
    q.root.querySelectorAll('[data-mcd-empty]').forEach(function (el) { el.hidden = true; });
    kick(q);
  }
  function off(q) {
    for (var i = q.moved.length - 1; i >= 0; i--) { var m = q.moved[i]; if (m.ph.parentNode) { m.ph.parentNode.insertBefore(m.el, m.ph); m.ph.remove(); } }
    q.moved = [];
    q.root.querySelectorAll('.mcd-tmp').forEach(function (c) { c.classList.remove('mcd-out', 'mcd-tmp'); });
    q.root.querySelectorAll('.mcd-split').forEach(function (c) { c.classList.remove('mcd-split', 'mcd-sp2'); });
    q.root.classList.remove('mcd-scroll');
    q.root.querySelectorAll('[data-mcd-empty]').forEach(function (el) { el.hidden = false; el.removeAttribute('data-mcd-empty'); });
    if (q.grid.parentNode) q.grid.remove();
    q.root.classList.remove('mcd-on'); q.active = false;
    kick(q);
  }
  // charts drawn at their box's width: tell them the boxes changed
  function kick(q) { setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} placeGrip(q); }, 30); }

  function init() { document.querySelectorAll('[data-calc-dash]').forEach(add); }
  window.MESCalcDash = { add: add, update: function () { all.forEach(update); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
