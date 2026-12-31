/* MES "?" window of a tool (2026-12-31): how to use it, what the mouse does, and keyboard shortcuts that can be changed (like /video).
 *   var help = MESHelp.make({ store: 'mes-graph3d:keys', name: '3D graphs', buttons: [el, ...], home: function () { return el that fills the screen; },
 *     how: ['<b>Type an equation</b> ...', ...], mouse: function () { return [['Drag', 'turns the graph'], ...]; }, swap: { text: function () {...}, run: fn },
 *     acts: [['home', 'Whole graph again', 'View', ['0', 'H'], fn], ...], fixed: [['Ctrl+Z', 'undo'], ...], onopen: fn })
 * Keys work anywhere on the page except while typing. Own keys: localStorage[store] = { act: [keys] }, only what differs from the defaults.
 * Pure parts (tests: tool_apps_src/graph-help-tests.js): keyName, keysOf, mapOf, give. */
(function (G) {
	'use strict';
	var P = {};
	/* a pressed key as a name: letters are upper case, with "Shift+" when Shift is held; = counts as + and _ as - */
	P.keyName = function (e) { var k = e.key; if (k === ' ' || k === 'Spacebar') return 'Space'; if (k === '=') return '+'; if (k === '_') return '-'; if (/^[a-z]$/i.test(k)) return (e.shiftKey ? 'Shift+' : '') + k.toUpperCase(); return k; };
	P.fixed = function (k) { return !k || k === '/' || (k.length > 1 && k !== 'Space' && !/^Shift\+[A-Z]$/.test(k) && !/^F([1-9]|1[0-2])$/.test(k)); };   // arrows, Esc, Tab, Enter ... and / (the site's search) keep their job
	function def(acts, id) { return acts.filter(function (a) { return a[0] === id; })[0]; }
	P.keysOf = function (acts, own, id) { return (own[id] || def(acts, id)[3]).slice(); };
	/* key -> action; a key the person chose wins over a default */
	P.mapOf = function (acts, own) { var m = {}; [false, true].forEach(function (mine) { acts.forEach(function (a) { if (!!own[a[0]] === mine) P.keysOf(acts, own, a[0]).forEach(function (k) { m[k] = a[0]; }); }); }); return m; };
	function put(acts, own, id, list) { if (list.join('|') === def(acts, id)[3].join('|')) delete own[id]; else own[id] = list; }
	/* give action id the key k in place i (i = -1: one more), or take the one in place i away (k = ''). A key does one thing, so it leaves the action that had it: that one's id comes back */
	P.give = function (acts, own, id, i, k) {
		var from = k ? P.mapOf(acts, own)[k] : null, list = P.keysOf(acts, own, id); if (from === id) from = null;
		if (from) put(acts, own, from, P.keysOf(acts, own, from).filter(function (q) { return q !== k; }));
		if (!k) list.splice(i, 1); else if (i < 0) list.push(k); else list[i] = k;
		put(acts, own, id, list.filter(function (q, n) { return list.indexOf(q) === n; })); return from;
	};
	if (typeof module === 'object' && module.exports) { module.exports = P; return; }

	var CSS = '.mes-gh{position:fixed;z-index:2147483647;left:50%;top:50%;transform:translate(-50%,-50%);box-sizing:border-box;width:min(43em,calc(100vw - 16px));max-height:min(46em,calc(100vh - 24px));max-height:min(46em,calc(100dvh - 24px));display:flex;flex-direction:column;border:1px solid #c5cbd5;border-radius:0.8em;background:#fff;color:#1f2733;box-shadow:0 14px 50px rgba(0,0,0,0.35);font-size:15px;line-height:1.45;text-align:left}' +
		'.mes-gh[hidden]{display:none}.mes-gh:focus{outline:none}.mes-gh .gh-top{display:flex;gap:0.4em;align-items:center;padding:0.6em 0.7em;border-bottom:1px solid #dde2e9}.mes-gh .gh-top span{flex:1}' +
		'.mes-gh button{box-sizing:border-box;margin:0;font:inherit;color:#1f2733;background:#f3f5f8;border:1px solid #c5cbd5;border-radius:0.45em;padding:0.35em 0.75em;min-height:36px;cursor:pointer}.mes-gh button:hover{border-color:var(--accent,#2160d0)}.mes-gh button:focus-visible{outline:2px solid var(--accent,#2160d0);outline-offset:2px}' +
		'.mes-gh .gh-top [role=tab]{font-weight:600}.mes-gh .gh-top [aria-selected=true]{background:var(--accent,#2160d0);border-color:var(--accent,#2160d0);color:#fff}.mes-gh .gh-x{min-width:36px;padding:0}' +
		'.mes-gh .gh-body{overflow-y:auto;overscroll-behavior:contain;padding:0.7em 1em 1em}.mes-gh h3{margin:1em 0 0.35em;font-size:1.06em;font-weight:700;color:#1f2733}.mes-gh h3:first-child{margin-top:0.1em}.mes-gh p,.mes-gh li,.mes-gh li b,.mes-gh p b,.mes-gh .gh-n{color:#1f2733;font-size:1em;line-height:1.45}.mes-gh p{margin:0.4em 0}.mes-gh ol{margin:0.2em 0;padding-left:1.6em;list-style:decimal outside}.mes-gh li{margin:0.35em 0;padding:0;list-style:decimal outside}' +
		'.mes-gh kbd{display:inline-block;padding:0.05em 0.45em;border:1px solid #b9c1cc;border-bottom-width:2px;border-radius:0.35em;background:#fff;color:#1f2733;font:600 0.92em ui-monospace,Menlo,Consolas,monospace;white-space:nowrap}' +
		'.mes-gh .gh-r{display:grid;grid-template-columns:1fr auto;gap:0.3em 0.8em;align-items:center;padding:0.3em 0;border-bottom:1px solid #eceff3}.mes-gh .gh-m{grid-template-columns:15.5em 1fr}.mes-gh .gh-ks{display:flex;flex-wrap:wrap;gap:0.3em;justify-content:flex-end;align-items:center}' +
		'.mes-gh .gh-c{display:inline-flex}.mes-gh .gh-c button{min-height:32px;padding:0.1em 0.5em}.mes-gh .gh-c .gh-set{border-radius:0.45em 0 0 0.45em;min-width:2.6em}.mes-gh .gh-c .gh-del{border-left:0;border-radius:0 0.45em 0.45em 0;padding:0 0.45em;color:#5b6472}.mes-gh .gh-c.is-wait .gh-set{border-radius:0.45em;background:#fff4d6;border-color:#d97706}.mes-gh .gh-add,.mes-gh .gh-rst{min-height:32px;padding:0.1em 0.5em;font-size:0.9em}' +
		'.mes-gh .gh-note{padding:0.45em 0.7em;border-radius:0.45em;background:#fff4d6;color:#5c3a00}.mes-gh .gh-acts{display:flex;justify-content:space-between;gap:0.5em;margin-top:0.9em}' +
		'html body.dark-mode .mes-gh{background:#202126;border-color:#4a4d57}html body.dark-mode .mes-gh,html body.dark-mode .mes-gh h3,html body.dark-mode .mes-gh p,html body.dark-mode .mes-gh li,html body.dark-mode .mes-gh li b,html body.dark-mode .mes-gh p b,html body.dark-mode .mes-gh label,html body.dark-mode .mes-gh .gh-n{color:#eceff4}html body.dark-mode .mes-gh .gh-top,html body.dark-mode .mes-gh .gh-r{border-color:#383b44}' +
		'html body.dark-mode .mes-gh button{background:#2b2d34;border-color:#555964;color:#eceff4}html body.dark-mode .mes-gh .gh-top [aria-selected=true]{background:var(--accent,#8ab4ff);color:#0b1416}html body.dark-mode .mes-gh kbd{background:#33363f;border-color:#666b78;color:#fff}html body.dark-mode .mes-gh .gh-c .gh-del{color:#c3c9d4}html body.dark-mode .mes-gh .gh-c.is-wait .gh-set,html body.dark-mode .mes-gh .gh-note{background:#4a3500;border-color:#d97706;color:#ffe9b8}' +
		'@media (max-width:640px){.mes-gh .gh-body{padding:0.6em 0.8em 4.2em}.mes-gh .gh-top button{min-height:42px;padding:0.3em 0.6em}.mes-gh .gh-top .gh-x{min-width:42px}.mes-gh .gh-m{grid-template-columns:9.5em 1fr}.mes-gh .gh-m kbd{white-space:normal}.mes-gh .gh-c button,.mes-gh .gh-add,.mes-gh .gh-rst{min-height:40px}}';
	function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
	function lab(k) { return k.replace('Shift+', 'Shift + '); }
	function typingIn(t) { return !!(t && t.closest && (t.isContentEditable || t.closest('textarea,select,[contenteditable=true],math-field') || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|button|color)$/.test(t.type)))); }
	P.make = function (o) {
		var own = {}, box = null, tab = 'how', wait = null, note = '', from = null;
		try { var j = JSON.parse(localStorage.getItem(o.store) || '{}') || {}; o.acts.forEach(function (a) { if (Array.isArray(j[a[0]])) own[a[0]] = j[a[0]].filter(function (k) { return typeof k === 'string' && !P.fixed(k); }); }); } catch (e) {}
		function save() { try { if (Object.keys(own).length) localStorage.setItem(o.store, JSON.stringify(own)); else localStorage.removeItem(o.store); } catch (e) {} }
		function isOpen() { return !!box && !box.hidden; }
		function chips(a) {
			var ks = P.keysOf(o.acts, own, a[0]), w = wait && wait.id === a[0];
			return ks.map(function (k, i) { return w && wait.i === i ? '<span class="gh-c is-wait"><button type="button" class="gh-set" data-i="' + i + '">Press a key…</button></span>' : '<span class="gh-c"><button type="button" class="gh-set" data-i="' + i + '" title="Click, then press the new key"><kbd>' + esc(lab(k)) + '</kbd></button><button type="button" class="gh-del" data-i="' + i + '" title="Remove this key" aria-label="Remove ' + esc(lab(k)) + '">&times;</button></span>'; }).join('') +
				(w && wait.i < 0 ? '<span class="gh-c is-wait"><button type="button" class="gh-set" data-i="-1">Press a key…</button></span>' : '<button type="button" class="gh-add" title="Give it ' + (ks.length ? 'another' : 'a') + ' key">+ key</button>') +
				(own[a[0]] ? '<button type="button" class="gh-rst" title="Back to ' + esc(a[3].map(lab).join(' or ') || 'no key') + '" aria-label="Back to the normal key">&#8634;</button>' : '');
		}
		function keysTab() {
			var g = ''; return '<p>Click a key, then press the new one. <b>+ key</b> adds a second one, &times; removes one. The keys work everywhere except while you type.</p>' + (window.MESKeys && MESKeys.tick ? MESKeys.tick() : '') + (note ? '<p class="gh-note" role="status">' + esc(note) + '</p>' : '') +
				o.acts.map(function (a) { var h = a[2] !== g ? '<h3>' + esc(a[2]) + '</h3>' : ''; g = a[2]; return h + '<div class="gh-r" data-a="' + a[0] + '"><span class="gh-n">' + esc(a[1]) + '</span><span class="gh-ks">' + chips(a) + '</span></div>'; }).join('') +
				'<h3>Always the same</h3>' + rows(o.fixed) + '<div class="gh-acts"><button type="button" class="gh-all"' + (Object.keys(own).length ? '' : ' disabled') + '>Reset all keys</button></div>';
		}
		function rows(L) { return L.map(function (r) { return '<div class="gh-r gh-m"><span><kbd>' + esc(r[0]) + '</kbd></span><span class="gh-n">' + esc(r[1]) + '</span></div>'; }).join(''); }
		function howTab() { return '<h3>In short</h3><ol>' + o.how.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ol><h3>Mouse and fingers</h3>' + rows(o.mouse()) + (o.swap ? '<p><button type="button" class="gh-swap">' + esc(o.swap.text()) + '</button></p>' : ''); }
		function paint() {
			var b = box.querySelector('.gh-body'), y = b.scrollTop; b.innerHTML = tab === 'how' ? howTab() : keysTab(); b.scrollTop = y;
			[].forEach.call(box.querySelectorAll('[role=tab]'), function (t) { t.setAttribute('aria-selected', String(t.dataset.t === tab)); });
		}
		function close() { if (!isOpen()) return false; box.hidden = true; wait = null; note = ''; o.buttons.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); }); if (from && from.isConnected) from.focus({ preventScroll: true }); return true; }
		function open(t) {
			if (!box) {
				var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); box = document.createElement('div'); box.className = 'mes-gh'; box.tabIndex = -1; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'How to use ' + o.name + ', and keyboard shortcuts');
				box.innerHTML = '<div class="gh-top" role="tablist"><button type="button" role="tab" data-t="how">How to use</button><button type="button" role="tab" data-t="keys">Keyboard shortcuts</button><span></span><button type="button" class="gh-x" aria-label="Close" title="Close (Esc)">&#10005;</button></div><div class="gh-body"></div>'; box.addEventListener('click', click);
			}
			if (o.onopen) o.onopen(); from = document.activeElement; (o.home() || document.body).appendChild(box); if (t) tab = t; wait = null; note = ''; box.hidden = false; paint(); box.querySelector('.gh-body').scrollTop = 0; box.focus({ preventScroll: true }); o.buttons.forEach(function (b) { b.setAttribute('aria-expanded', 'true'); });
		}
		function click(e) {
			var b = e.target.closest('button'); if (!b) return; if (b.classList.contains('gh-x')) { close(); return; }
			if (b.dataset.t) { tab = b.dataset.t; wait = null; note = ''; paint(); box.querySelector('.gh-body').scrollTop = 0; return; } if (b.classList.contains('gh-swap')) { o.swap.run(); paint(); return; }
			if (b.classList.contains('gh-all')) { own = {}; save(); note = 'All keys are back to normal.'; paint(); return; }
			var r = b.closest('[data-a]'), id = r && r.dataset.a; if (!id) return; note = '';
			if (b.classList.contains('gh-del')) { wait = null; P.give(o.acts, own, id, +b.dataset.i, ''); save(); }
			else if (b.classList.contains('gh-rst')) { wait = null; var put = def(o.acts, id)[3], had = []; delete own[id]; put.forEach(function (k) { o.acts.forEach(function (a) { if (a[0] !== id && own[a[0]] && own[a[0]].indexOf(k) >= 0) { own[a[0]] = own[a[0]].filter(function (q) { return q !== k; }); had.push(a[1]); } }); }); if (had.length) note = 'Taken back from: ' + had.join(', ') + '.'; save(); }
			else wait = { id: id, i: b.classList.contains('gh-add') ? -1 : +b.dataset.i };
			paint(); box.focus({ preventScroll: true });
		}
		window.addEventListener('keydown', function (e) {   // before everything else on the page
			if (!isOpen()) return;
			if (wait) {
				if (/^(Shift|Control|Alt|Meta|CapsLock|AltGraph)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { wait = null; note = ''; paint(); return; }
				var k = P.keyName(e); if (P.fixed(k) || e.ctrlKey || e.metaKey || e.altKey) { note = 'That key has its own job here. Press a letter, a number or a sign.'; paint(); return; }
				var id = wait.id, w = P.give(o.acts, own, id, wait.i, k); note = w ? lab(k) + ' was on “' + def(o.acts, w)[1] + '”. That one has ' + (P.keysOf(o.acts, own, w).map(lab).join(' or ') || 'no key') + ' now.' : ''; wait = null; save(); paint(); return;
			}
			if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
		}, true);
		document.addEventListener('keydown', function (e) {
			if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return; var k = P.keyName(e), m = P.mapOf(o.acts, own), id = m[k] || (/^Shift\+/.test(k) ? m[k.slice(6)] : null); if (!id) return;
			if (isOpen() && id !== 'help') return; var a = def(o.acts, id); e.preventDefault(); if (e.repeat && !a[5]) return; if (id === 'help') { if (isOpen()) close(); else open('keys'); } else a[4]();
		});
		document.addEventListener('pointerdown', function (e) { if (isOpen() && !box.contains(e.target) && o.buttons.every(function (b) { return !b.contains(e.target); })) close(); }, true);
		document.addEventListener('fullscreenchange', close);
		o.buttons.forEach(function (b) { b.setAttribute('aria-expanded', 'false'); b.addEventListener('click', function () { if (isOpen()) close(); else open('how'); }); });
		return { open: open, close: close, isOpen: isOpen };
	};
	G.MESHelp = P;
})(typeof window === 'undefined' ? this : window);
