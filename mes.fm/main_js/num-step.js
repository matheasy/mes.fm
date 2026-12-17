/* ▲ ▼ buttons inside the number boxes of the tool-shell calculators (2026-12-04; the Percentage Calculator's own smart boxes are
   pc-kit.js, this is the general version). Applies to text / number inputs with inputmode="decimal" or "numeric" (or type=number)
   inside [data-num-step] (calc-dash.js sets it on every [data-calc-dash] root); data-no-step on an input or a wrapper skips it.
   Click = one step, hold = keeps going (faster after a while), ↑ / ↓ in the box do the same, Shift = 10 steps, Alt = a tenth.
   Step size: the input's own data-step / step attribute, else from the number itself: a tenth of the leading digit's place for 1,000 and up
   (450,000 -> 10,000; 2,500 -> 100), 0.1 when it has decimals, else 1. Never below the input's min (or 0 when it has no minus).
   Every change fires bubbling "input" and "change" events, so the page recalculates as if typed. Touch screens: wider buttons.
   Rows drawn later are picked up by a MutationObserver. Units shown inside the box (.tu-suffix) move left to make room. */
(function () {
  'use strict';
  if (window.MESNumStep) return;
  var UP = '<svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M1.5 6.5L6 2l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var DN = '<svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M1.5 1.5L6 6l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var css =
    '.ns-w{position:relative;display:inline-block;vertical-align:middle;max-width:100%}' +
    '.ns-w.ns-blk{display:block}' +
    '.ns-w>input.ns-in{padding-right:1.6em!important}' +
    '.tu-suffix>span.ns-st{top:1px!important;bottom:1px!important;right:1px!important;transform:none!important;pointer-events:auto!important;font-size:inherit!important;color:inherit}' +
    '.tu-suffix.ns-suf>input.ns-in{padding-right:4.3em!important}.tu-suffix.ns-suf>span:not(.ns-st){right:1.95em!important}' +
    '.ns-st{position:absolute;top:1px;bottom:1px;right:1px;width:1.3em;display:flex;flex-direction:column;border-left:1px solid rgba(127,140,155,.35);border-radius:0 .4em .4em 0;overflow:hidden;z-index:1}' +
    '.ns-b{font-size:inherit;flex:1 1 50%;display:flex;align-items:center;justify-content:center;min-height:0;margin:0;padding:0;border:0;background:transparent;color:#3d6f9e;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;user-select:none;-webkit-user-select:none}' +
    '.ns-b svg{width:.62em;height:.45em;display:block}' +
    '.ns-b:hover{background:rgba(20,121,199,.13);color:#0d5ea3}.ns-b:active,.ns-b.is-on{background:rgba(20,121,199,.26)}' +
    'body.dark-mode .ns-b{color:#9cc8f0}body.dark-mode .ns-b:hover{background:rgba(110,180,240,.18);color:#cfe6fb}body.dark-mode .ns-b:active,body.dark-mode .ns-b.is-on{background:rgba(110,180,240,.32)}body.dark-mode .ns-st{border-left-color:rgba(160,175,190,.3)}' +
    '@media (pointer:coarse){.ns-st{width:1.75em}.ns-w>input.ns-in{padding-right:2em!important}.tu-suffix.ns-suf>input.ns-in{padding-right:4.7em!important}.tu-suffix.ns-suf>span:not(.ns-st){right:2.35em!important}.ns-b svg{width:.75em;height:.55em}}' +
    '.tu-field--sm:has(.ns-suf){flex-basis:10.5em}.tu-field--sm:has(.ns-suf) input.ns-in{min-width:8.5em}' +   /* small fields lose ~2em to the arrows: keep room for the 'e.g. 82' hint */
    'input.ns-in[type=number]{-moz-appearance:textfield}input.ns-in[type=number]::-webkit-inner-spin-button,input.ns-in[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}';
  var st = document.createElement('style'); st.id = 'mes-numstep-css'; st.textContent = css; document.head.appendChild(st);

  function parse(t) {
    t = String(t || '').trim().replace(/[\s$€£¥%]/g, '');
    if (!t) return { v: 0, d: 0, dec: '.', empty: true };
    var dec = '.', g = '';
    if (/\d[.,]\d{3}(?!\d)/.test(t) && /^-?\d{1,3}([.,]\d{3})+/.test(t)) g = 'y';   // typed with thousands separators: keep them (2026-12-05)
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || (/,\d{1,2}$/.test(t) && t.indexOf('.') < 0)) { dec = ','; t = t.replace(/\./g, '').replace(',', '.'); }
    else t = t.replace(/,/g, '');
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
    var k = t.indexOf('.');
    var d = k < 0 ? 0 : t.length - k - 1;
    return { v: parseFloat(t), d: d, dec: dec, grp: g ? (dec === ',' ? '.' : ',') : '' };
  }
  function nice(x) { var p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
  function stepOf(inp, p) {
    var a = inp.getAttribute('data-step') || inp.getAttribute('step');
    if (a && a !== 'any' && +a > 0) return +a;
    var v = Math.abs(p.v);
    if (v >= 1000) return Math.pow(10, Math.floor(Math.log10(v)) - 1); // 450,000 -> 10,000; 2,500 -> 100
    if (p.d > 0) return Math.pow(10, -Math.min(p.d, 1));
    return 1;
  }
  function fmt(v, d, dec, grp) {
    var s = (Math.round(v * 1e9) / 1e9).toFixed(Math.max(0, Math.min(6, d)));
    if (grp) s = s.replace(/^(-?)(\d+)/, function (m, sg, i) { return sg + i.replace(/\B(?=(\d{3})+(?!\d))/g, '\u0001'); });
    if (dec === ',') s = s.replace('.', ',');
    return grp ? s.replace(/\u0001/g, grp) : s;
  }
  function bump(inp, dir, mult) {
    var p = parse(inp.value); if (!p) return false;
    var s = stepOf(inp, p) * (mult || 1), nv = p.v + dir * s;
    if (!p.empty && Math.abs(s) >= 1 && Math.abs(p.v) >= 1000) nv = Math.round(nv / s) * s; // 452,300 + 10,000 -> 460,000
    var min = inp.getAttribute('min'), max = inp.getAttribute('max');
    if (min !== null && min !== '' && nv < +min) nv = +min; else if ((min === null || min === '') && nv < 0 && p.v >= 0) nv = 0;
    if (max !== null && max !== '' && nv > +max) nv = +max;
    var d = Math.max(p.d, s < 1 ? Math.ceil(-Math.log10(s) - 1e-9) : 0);
    inp.value = fmt(nv, d, p.dec, inp.type === 'number' ? '' : p.grp);
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function want(inp) {
    if (inp.__ns || inp.readOnly || inp.disabled || inp.closest('[data-no-step]') || inp.closest('.pck-w')) return false;
    // a box that already has its own − / + buttons beside it (tip calculator's number of people) keeps just those
    var pb = inp.previousElementSibling, nb = inp.nextElementSibling;
    if ((pb && pb.tagName === 'BUTTON') || (nb && nb.tagName === 'BUTTON')) return false;
    if (inp.type === 'number') return true;
    if (inp.type !== 'text' && inp.type !== 'tel' && inp.type !== '') return false;
    var m = inp.getAttribute('inputmode');
    return (m === 'decimal' || m === 'numeric') && !inp.hasAttribute('data-mpl') && !inp.hasAttribute('list');
  }
  function prep(inp) {
    if (!want(inp)) return;
    inp.__ns = true; inp.classList.add('ns-in');
    var par = inp.parentNode, host;
    if (par.classList && par.classList.contains('tu-suffix') && par.children.length <= 3) { par.classList.add('ns-suf'); host = par; }
    else {
      host = document.createElement('span'); host.className = 'ns-w';
      var cs = getComputedStyle(inp);
      var pw = par.clientWidth - (parseFloat(getComputedStyle(par).paddingLeft) || 0) - (parseFloat(getComputedStyle(par).paddingRight) || 0);
      if (cs.display === 'block' || /%$/.test(inp.style.width || '') || Math.abs(inp.offsetWidth - pw) < 3) host.classList.add('ns-blk');
      if (inp.style.width && /%$/.test(inp.style.width)) host.style.width = inp.style.width;
      if (inp.style.flex) { host.style.flex = inp.style.flex; }
      par.insertBefore(host, inp); host.appendChild(inp);
    }
    var b = document.createElement('span'); b.className = 'ns-st';
    b.innerHTML = '<button type="button" class="ns-b ns-up" tabindex="-1" title="Up (hold to keep going; Shift = 10x)" aria-label="Up">' + UP + '</button>' +
      '<button type="button" class="ns-b ns-dn" tabindex="-1" title="Down (hold to keep going; Shift = 10x)" aria-label="Down">' + DN + '</button>';
    b.__inp = inp;
    host.appendChild(b);
  }
  var hold = null;
  function stop() { if (!hold) return; clearTimeout(hold.t); hold.b.classList.remove('is-on'); hold = null; }
  document.addEventListener('pointerdown', function (e) {
    var b = e.target.closest && e.target.closest('.ns-b'); if (!b) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    var inp = b.parentNode.__inp; if (!inp) return;
    stop();
    var dir = b.classList.contains('ns-up') ? 1 : -1, mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1, n = 0;
    if (!bump(inp, dir, mult)) return;
    b.classList.add('is-on');
    var my = hold = { b: b, t: 0 };
    (function rep() { my.t = setTimeout(function () { if (hold !== my) return; n++; bump(inp, dir, n > 30 ? mult * 10 : mult); rep(); }, n === 0 ? 420 : n < 6 ? 140 : n < 20 ? 75 : 45); })();
  }, true);
  ['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { window.addEventListener(ev, stop, true); });
  // tapping ▲ ▼ on a phone must not raise the keyboard (2026-12-05): cancel the tap's focus / click and blur the box if it got focus anyway
  var tapFocus = null;
  document.addEventListener('touchstart', function (e) { if (e.target.closest && e.target.closest('.ns-b')) tapFocus = document.activeElement; }, { capture: true, passive: true });
  document.addEventListener('touchend', function (e) {
    var b = e.target.closest && e.target.closest('.ns-b'); if (!b) return;
    if (e.cancelable) e.preventDefault();
    var inp = b.parentNode.__inp, before = tapFocus;
    setTimeout(function () { if (inp && document.activeElement === inp && before !== inp) inp.blur(); }, 0);
  }, { capture: true, passive: false });
  document.addEventListener('keydown', function (e) {
    var t = e.target; if (!t || !t.classList || !t.classList.contains('ns-in')) return;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.ctrlKey && !e.metaKey) {
      if (bump(t, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : e.altKey ? 0.1 : 1)) e.preventDefault();
    }
  }, true);
  function scan(root) { (root || document).querySelectorAll('[data-num-step] input').forEach(prep); }
  var tm = 0;
  new MutationObserver(function () { if (!tm) tm = setTimeout(function () { tm = 0; scan(); }, 60); }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); }); else scan();
  window.MESNumStep = { scan: scan, bump: bump, parse: parse, stepOf: stepOf };
  if (typeof module !== 'undefined') module.exports = window.MESNumStep;
})();
