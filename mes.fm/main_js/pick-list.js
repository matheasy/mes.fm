/* A choice list that always shows every choice, for any <input list="..."> (2026-12-04, /edits 43543812120b follow-up).
   Chrome's own <datalist> drop-down filters by the text already in the box, so a box holding "A-" (GPA grade) or "Tokyo" (time zones)
   showed a ▼ that opened nothing. This replaces it on every page that has one (site-search.js loads it): the box keeps its text,
   a ▾ sits at its right edge, a click on the ▾ (or Alt+↓ / ↓) shows ALL the choices with the current one marked, and typing something
   new filters them (every word must match, accents and capitals ignored). ↑ ↓ Enter pick, Esc closes. Picking sets the value and fires
   "input" + "change" (bubbling), so the page reacts as if typed. Inputs added later (rows drawn by a page) are picked up by a
   MutationObserver; data-native-list on an input keeps the browser's own list. */
(function () {
  'use strict';
  if (window.MESPickList) return;
  var css =
    '.mpl-in{background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1.5 1.5L6 6l4.5-4.5%27 fill=%27none%27 stroke=%27%23667085%27 stroke-width=%271.8%27 stroke-linecap=%27round%27/%3E%3C/svg%3E")!important;' +
      'background-repeat:no-repeat!important;background-position:right .6em center!important;background-size:.7em .5em!important;padding-right:1.9em!important}' +
    'body.dark-mode .mpl-in{background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1.5 1.5L6 6l4.5-4.5%27 fill=%27none%27 stroke=%27%23b8c0cc%27 stroke-width=%271.8%27 stroke-linecap=%27round%27/%3E%3C/svg%3E")!important}' +
    '.mpl-pop{position:fixed;z-index:2147483600;max-height:min(18em,60vh);overflow:auto;overscroll-behavior:contain;margin:0;padding:.25em 0;list-style:none;' +
      'background:#fff;color:#1f2933;border:1px solid #c5ccd5;border-radius:.55em;box-shadow:0 8px 28px rgba(0,0,0,.18);font:15px/1.3 system-ui,-apple-system,Segoe UI,Arial,sans-serif;min-width:8em}' +
    '.mpl-pop li{padding:.42em .8em;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;gap:.6em;justify-content:space-between}' +
    '.mpl-pop li,.mpl-pop li *{color:inherit!important}.mpl-pop li small{opacity:.65;font-size:.85em}' +
    '.mpl-pop li.is-cur{font-weight:700}.mpl-pop li.is-cur::before{content:"\\2713";margin-right:-.2em}' +
    '.mpl-pop li.is-hi,.mpl-pop li:hover{background:#e7f0fb}' +
    '.mpl-pop .mpl-none{cursor:default;opacity:.7;font-style:italic}.mpl-pop .mpl-none:hover{background:none}' +
    'body.dark-mode .mpl-pop{background:#24282e;color:#e6e9ed;border-color:#4a5058;box-shadow:0 8px 28px rgba(0,0,0,.5)}' +
    'body.dark-mode .mpl-pop li.is-hi,body.dark-mode .mpl-pop li:hover{background:#34414f}';
  var st = document.createElement('style'); st.id = 'mes-picklist-css'; st.textContent = css; document.head.appendChild(st);

  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  var pop = null, cur = null, items = [], hi = -1, typed = false;

  function opts(inp) {
    var dl = document.getElementById(inp.getAttribute('data-mpl'));
    if (!dl) return [];
    return Array.prototype.map.call(dl.querySelectorAll('option'), function (o) {
      var v = o.value || o.textContent, l = o.label && o.label !== v ? o.label : (o.textContent && o.textContent.trim() !== v ? o.textContent.trim() : '');
      return { v: v, l: l };
    });
  }
  function holder() { return document.fullscreenElement || document.querySelector('.mes-pfill') || document.body; }
  function place() {
    if (!pop || !cur) return;
    var r = cur.getBoundingClientRect(), vh = window.innerHeight;
    pop.style.minWidth = Math.max(r.width, 140) + 'px';
    pop.style.left = Math.max(4, Math.min(r.left, window.innerWidth - pop.offsetWidth - 4)) + 'px';
    var below = vh - r.bottom, h = pop.offsetHeight;
    if (below < h + 8 && r.top > below) pop.style.top = Math.max(4, r.top - h - 4) + 'px';
    else pop.style.top = (r.bottom + 4) + 'px';
  }
  function close() { if (pop) { pop.remove(); pop = null; } cur = null; items = []; hi = -1; }
  function draw() {
    var all = opts(cur), q = typed ? fold(cur.value).trim() : '', words = q ? q.split(/\s+/) : [];
    items = all.filter(function (o) { if (!words.length) return true; var t = fold(o.v + ' ' + o.l); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 400);
    pop.innerHTML = '';
    var now = fold(cur.value).trim();
    if (!items.length) { var n = document.createElement('li'); n.className = 'mpl-none'; n.textContent = 'No match: press Enter to keep what you typed'; pop.appendChild(n); }
    items.forEach(function (o, i) {
      var li = document.createElement('li'); li.setAttribute('role', 'option'); li.dataset.i = i;
      var a = document.createElement('span'); a.textContent = o.v; li.appendChild(a);
      if (o.l) { var b = document.createElement('small'); b.textContent = o.l; li.appendChild(b); }
      if (fold(o.v) === now) { li.classList.add('is-cur'); if (hi < 0 && !typed) hi = i; }
      pop.appendChild(li);
    });
    mark(); place();
  }
  function mark() {
    if (!pop) return;
    Array.prototype.forEach.call(pop.children, function (li, i) { li.classList.toggle('is-hi', i === hi); });
    var el = pop.children[hi]; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
  function open(inp, fromTyping) {
    if (cur !== inp) close();
    cur = inp; typed = !!fromTyping;
    if (!pop) {
      pop = document.createElement('ul'); pop.className = 'mpl-pop'; pop.setAttribute('role', 'listbox');
      pop.addEventListener('pointerdown', function (e) {
        e.preventDefault(); // keep the focus in the box
        var li = e.target.closest('li[data-i]'); if (li) pick(items[+li.dataset.i]);
      });
      holder().appendChild(pop);
    }
    hi = -1; draw();
  }
  function pick(o) {
    if (!o || !cur) return;
    var inp = cur; inp.value = o.v; close();
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function onArrow(e, inp) { var r = inp.getBoundingClientRect(); return e.clientX >= r.right - 30 && e.clientX <= r.right + 2; }

  function prep(inp) {
    if (inp.__mpl || inp.hasAttribute('data-native-list')) return;
    var id = inp.getAttribute('list'); if (!id || !document.getElementById(id)) return;
    inp.__mpl = true; inp.setAttribute('data-mpl', id); inp.removeAttribute('list'); inp.classList.add('mpl-in');
    inp.setAttribute('aria-autocomplete', 'list');
    inp.addEventListener('pointerdown', function (e) {
      if (!onArrow(e, inp)) return;
      e.preventDefault(); inp.focus();
      if (cur === inp && pop) close(); else open(inp, false);
    });
    inp.addEventListener('input', function (e) { if (e.isTrusted) open(inp, true); });
    inp.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === 'ArrowDown' || k === 'ArrowUp') {
        if (!pop || cur !== inp) { if (k === 'ArrowDown' && (e.altKey || !inp.classList.contains('ns-in'))) { e.preventDefault(); open(inp, false); } return; }
        e.preventDefault(); var n = items.length; if (!n) return;
        hi = k === 'ArrowDown' ? (hi + 1) % n : (hi - 1 + n) % n; mark();
      } else if (k === 'Enter' && pop && cur === inp && hi >= 0) { e.preventDefault(); pick(items[hi]); }
      else if (k === 'Escape' && pop && cur === inp) { e.preventDefault(); e.stopPropagation(); close(); }
      else if (k === 'Tab') close();
    });
    inp.addEventListener('blur', function () { setTimeout(function () { if (cur === inp && document.activeElement !== inp) close(); }, 120); });
  }
  function scan(root) { (root || document).querySelectorAll('input[list]').forEach(prep); }
  window.addEventListener('scroll', function () { if (pop) place(); }, true);
  window.addEventListener('resize', function () { if (pop) place(); });
  var t = 0;
  new MutationObserver(function () { if (!t) t = setTimeout(function () { t = 0; scan(); }, 60); }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
  window.MESPickList = { scan: scan, close: close };
})();
