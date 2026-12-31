/* MES colour panel (2026-12-31): ready colours, the ones used last and the browser's own picker, for <input type="color">.
 *   MESColors.attach(box, 'input.g3-color', {home: el, first: ['#c74440', ...]})
 * box = where the inputs live (they may be drawn anew), home = the element the panel is put in (what fills the window), first = the page's own colours.
 * A choice sets the input and sends "input" and "change", so the page needs nothing else. Used colours: localStorage "mes-colors-recent-v1", shared by all pages. */
window.MESColors = (function () {
	'use strict';
	var KEY = 'mes-colors-recent-v1', MOST = 8, pop = null, inp = null, native = false;
	var MORE = ['#e53935', '#ff9800', '#fdd835', '#43a047', '#26c6da', '#1e88e5', '#8e24aa', '#ec407a', '#ef9a9a', '#ffcc80', '#fff59d', '#a5d6a7', '#80deea', '#90caf9', '#ce93d8', '#bcaaa4', '#7f1d1d', '#795548', '#827717', '#1b5e20', '#0d3b66', '#4a148c', '#757575', '#ffffff'];
	var NAMES = { '#c74440': 'Red', '#2d70b3': 'Blue', '#388c46': 'Green', '#6042a6': 'Purple', '#fa7e19': 'Orange', '#1b1b1b': 'Black', '#e0409a': 'Pink', '#00968a': 'Teal', '#e53935': 'Bright red', '#ff9800': 'Amber', '#fdd835': 'Yellow', '#43a047': 'Bright green', '#26c6da': 'Cyan', '#1e88e5': 'Bright blue', '#8e24aa': 'Violet', '#ec407a': 'Rose', '#ef9a9a': 'Light red', '#ffcc80': 'Light orange', '#fff59d': 'Light yellow', '#a5d6a7': 'Light green', '#80deea': 'Light cyan', '#90caf9': 'Light blue', '#ce93d8': 'Light purple', '#bcaaa4': 'Light brown', '#7f1d1d': 'Dark red', '#795548': 'Brown', '#827717': 'Olive', '#1b5e20': 'Dark green', '#0d3b66': 'Navy', '#4a148c': 'Dark purple', '#757575': 'Grey', '#ffffff': 'White' };
	var CSS = '.mes-cp{position:fixed;z-index:60;box-sizing:border-box;width:17.2em;max-width:calc(100vw - 16px);padding:0.7em;border:1px solid #c5cbd5;border-radius:0.7em;background:#fff;box-shadow:0 8px 28px rgba(0,0,0,0.25);font-size:15px;line-height:1.3}' +
		'.mes-cp .mes-cp-h{margin:0 0 0.35em;font-size:0.87em;font-weight:700;color:#4a5160}.mes-cp .mes-cp-g{display:grid;grid-template-columns:repeat(8,1fr);gap:0.3em;margin:0 0 0.7em}' +
		'.mes-cp .mes-cp-g button{box-sizing:border-box;width:100%;min-width:0;min-height:0;aspect-ratio:1;margin:0;padding:0;border:1px solid rgba(0,0,0,0.28);border-radius:50%;cursor:pointer}.mes-cp .mes-cp-g button:hover{transform:scale(1.14)}' +
		'.mes-cp .mes-cp-g button[aria-pressed="true"]{box-shadow:0 0 0 2px #fff,0 0 0 4px #1b1b1b}.mes-cp button:focus-visible{outline:2px solid #2160d0;outline-offset:2px}' +
		'.mes-cp .mes-cp-more{display:block;box-sizing:border-box;width:100%;min-height:2.5em;margin:0;padding:0.4em;border:1px solid #b9c1cc;border-radius:0.45em;background:#f5f6f9;color:#1f2733;font:inherit;font-weight:600;cursor:pointer}.mes-cp .mes-cp-more:hover{background:#e6eaf1}' +
		'html body.dark-mode .mes-cp{background:#202126;border-color:#4a4d57}html body.dark-mode .mes-cp .mes-cp-h{color:#d5dae2}html body.dark-mode .mes-cp .mes-cp-g button{border-color:rgba(255,255,255,0.4)}html body.dark-mode .mes-cp .mes-cp-g button[aria-pressed="true"]{box-shadow:0 0 0 2px #202126,0 0 0 4px #fff}html body.dark-mode .mes-cp .mes-cp-more{background:#2b2d34;border-color:#555964;color:#eceff4}html body.dark-mode .mes-cp .mes-cp-more:hover{background:#383b44}' +
		'@media (pointer:coarse),(max-width:640px){.mes-cp{width:22em}.mes-cp .mes-cp-g{gap:0.25em}.mes-cp .mes-cp-more{min-height:44px}}';
	function hex(v) { return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : ''; }
	function recent() { try { var l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.map(hex).filter(Boolean).slice(0, MOST) : []; } catch (e) { return []; } }
	function used(v) { v = hex(v); if (!v) return; try { localStorage.setItem(KEY, JSON.stringify([v].concat(recent().filter(function (c) { return c !== v; })).slice(0, MOST))); } catch (e) {} }
	function close(back) { if (!pop) return; var p = pop, i = inp; pop = null; inp = null; p.remove(); if (i && i.isConnected) { i.removeAttribute('aria-expanded'); if (back) i.focus({ preventScroll: true }); } }
	function dots(list, now) { return '<div class="mes-cp-g">' + list.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:' + c + ' !important" title="' + (NAMES[c] || c) + '" aria-label="' + (NAMES[c] || c) + '" aria-pressed="' + (c === now) + '"></button>'; }).join('') + '</div>'; }
	function place() {
		var a = inp.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, x = Math.max(8, Math.min(innerWidth - w - 8, a.left)), y = a.bottom + 6; if (y + h > innerHeight - 8) y = a.top - h - 6 > 8 ? a.top - h - 6 : Math.max(8, innerHeight - h - 8);
		pop.style.left = x + 'px'; pop.style.top = y + 'px'; var r = pop.getBoundingClientRect(); if (Math.abs(r.left - x) > 1 || Math.abs(r.top - y) > 1) { pop.style.left = 2 * x - r.left + 'px'; pop.style.top = 2 * y - r.top + 'px'; }   // inside something that moves "fixed"
	}
	function open(i, o) {
		close(); if (!document.getElementById('mes-cp-css')) { var s = document.createElement('style'); s.id = 'mes-cp-css'; s.textContent = CSS; document.head.appendChild(s); }
		inp = i; var now = hex(i.value), first = (o.first || []).map(hex), R = recent(); pop = document.createElement('div'); pop.className = 'mes-cp'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a colour');
		pop.innerHTML = (R.length ? '<p class="mes-cp-h">Recent</p>' + dots(R, now) : '') + '<p class="mes-cp-h">Colours</p>' + dots(first.concat(MORE.filter(function (c) { return first.indexOf(c) < 0; })), now) + '<button type="button" class="mes-cp-more">More colours…</button>';
		(o.home || document.body).appendChild(pop); i.setAttribute('aria-expanded', 'true'); place(); (pop.querySelector('[aria-pressed="true"]') || pop.querySelector('button')).focus({ preventScroll: true });
		pop.addEventListener('click', function (e) {
			var b = e.target.closest('button'), t = inp; if (!b || !t) return;
			if (b.dataset.c) { close(true); if (!t.isConnected) return; t.value = b.dataset.c; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); return; }
			close(true); native = true; try { t.click(); } finally { native = false; }   // the browser's own picker opens at the input
		});
	}
	function attach(box, sel, o) {
		box.addEventListener('click', function (e) { var i = e.target.closest && e.target.closest(sel); if (!i || native) return; e.preventDefault(); if (inp === i) close(true); else open(i, o || {}); });
		box.addEventListener('change', function (e) { if (e.target.matches && e.target.matches(sel)) used(e.target.value); });   // also what the browser's picker gave
	}
	document.addEventListener('pointerdown', function (e) { if (pop && !pop.contains(e.target) && e.target !== inp) close(); }, true);
	document.addEventListener('scroll', function (e) { if (pop && !pop.contains(e.target)) { if (inp.isConnected) place(); else close(); } }, true);
	window.addEventListener('resize', function () { close(); }); document.addEventListener('fullscreenchange', function () { close(); });
	document.addEventListener('focusin', function (e) { if (pop && !pop.contains(e.target) && e.target !== inp) close(); });
	document.addEventListener('keydown', function (e) {
		if (!pop) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }   // before the page leaves its filled window
		var L = [].slice.call(pop.querySelectorAll('button')), n = L.indexOf(document.activeElement), k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key]; if (!k || n < 0) return; e.preventDefault(); e.stopPropagation(); L[Math.max(0, Math.min(L.length - 1, n + k))].focus();
	}, true);
	return { attach: attach, recent: recent, close: close };
})();
