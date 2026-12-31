/* MES Password Strength UI. Logic = MESPS (lib.js) on MESPw (password-check/lib.js), both put in front by the build.
   PROMISE OF THE PAGE: what is typed lives only in the box and in the variables below. No network, no storage, no address bar, no console,
   and it is written into the page with textContent only. tool_apps_src/password-strength-tests.js fails when that changes. */
(function () {
	'use strict';
	var S = MESPS, P = MESPw, $ = function (id) { return document.getElementById(id); };
	var st = { pw: '', known: [], hash: 'md5', cards: 1000, show: false, made: null, cat: 'All', mode: 'words' }, out = null, inp = $('pws-in');
	function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
	function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
	var tt; function toast(m) { var t = $('pws-toast'), host = document.querySelector('#pws .mes-pfill') || $('pws'); if (t.parentNode !== host) host.appendChild(t); t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }

	/* ---------- the tester ---------- */
	var KIND = { common: 'common password', word: 'word', leet: 'word with swaps', sequence: 'abc / 123 run', keyboard: 'keyboard path', repeat: 'repeat', year: 'year', date: 'date', name: 'name or place', brute: 'random part' };
	var TIP = {
		famous: 'This one is a famous example, so every guesser has it.',
		common: 'It uses one of the most common passwords. Those are tried first.',
		leet: 'Swapping letters for look-alikes (@ for a, 0 for o) hardly helps. Programs do it too.',
		name: 'Names, pets and places are easy to find out.', date: 'Dates are few: about 365 for every year.', year: 'Years are guessed very early.',
		keyboard: 'Paths over the keyboard are in every guessing list.', sequence: 'Runs like abc and 123 are guessed very early.', repeat: 'Repeating something adds almost nothing.',
		word: 'It is built from ordinary words. A few words picked by you are easy to guess, many words picked by chance are not.'
	};
	function setPw(v, made) { st.pw = String(v).slice(0, S.MAX); st.known = []; st.made = made || null; if (inp.value !== st.pw) inp.value = st.pw; draw(); }
	function setShow(v) { st.show = v; inp.type = v ? 'text' : 'password'; $('pws-show').textContent = v ? 'Hide' : 'Show'; $('pws-show').setAttribute('aria-pressed', String(v)); if (out) tiles(); }

	function verdict(a) {
		var v = $('pws-verdict'); v.setAttribute('data-s', a.score);
		$('pws-word').textContent = a.score < 0 ? 'Type something to see' : S.WORDS[a.score];
		var at = S.attackers(st.hash, st.cards), t = S.timeText(S.secLg(a.smart, at[2]));
		$('pws-say').textContent = a.score < 0 ? 'The colours below fill in while you type.' :
			'Stolen from a site that used ' + S.hash(st.hash).name + ', one graphics card finds it in about: ' + t.toLowerCase() + '.' + (a.exact ? ' You made this one here by chance, so this is exact.' : '');
	}
	function tiles() {
		var box = $('pws-tiles'), a = out, chars = st.pw.split(''), focus = document.activeElement && document.activeElement.getAttribute('data-i'); box.textContent = '';
		a.seq.forEach(function (m) {
			var g = el('div', 'pws-seg1 s-' + m.kind), row = el('div', 'pws-chs');
			for (var i = m.i; i < m.j; i++) { var b = el('button', 'pws-ch', st.show ? (chars[i] === ' ' ? '␣' : chars[i]) : '•'); b.type = 'button'; b.setAttribute('data-i', i); b.setAttribute('aria-pressed', String(!!st.known[i])); b.setAttribute('aria-label', 'Character ' + (i + 1) + (st.known[i] ? ', known' : ', not known')); row.appendChild(b); }
			g.appendChild(row); g.appendChild(el('span', 'pws-kn', KIND[m.kind])); box.appendChild(g);
		});
		if (focus != null && box.querySelector('[data-i="' + focus + '"]')) box.querySelector('[data-i="' + focus + '"]').focus();
		if (!a.n) box.appendChild(el('span', 'pws-none', 'Nothing typed yet.'));
	}
	function tips(a) {
		var ul = $('pws-tips'), t = []; ul.textContent = ''; if (!a.n) return;
		if (a.why === 'famous') t.push(TIP.famous);
		if (a.exact || (a.why === 'list' && a.score >= 3)) t.push('Picked by chance: there is no pattern to find. The only way in is to try them all.');
		else Object.keys(TIP).forEach(function (k) { if (a.kinds[k] && a.why !== 'famous') t.push(TIP[k]); });
		if (a.n < 12) t.push('It is short. Aim for 16 or more random characters, or 7 random words.');
		if (/^[A-Z][^A-Z]*\d+[!.?]?$/.test(st.pw)) t.push('A capital first and a number at the end is what most people do.');
		if (a.part && a.part.left) t.push('With ' + a.part.known + ' of ' + a.n + ' characters known, ' + a.part.left + ' are left to guess.');
		if (a.part && !a.part.left) t.push('They know all of it. Change it.');
		if (!t.length) t.push('No pattern found.');
		t.slice(0, 5).forEach(function (x) { ul.appendChild(el('li', '', x)); });
	}
	function bar(cls, l, label) {
		var r = el('div', 'pws-bar ' + cls + ' v' + S.sevOf(l)), tr = el('div', 'pws-track'), f = el('i'); f.style.width = (S.barPos(l) * 100).toFixed(1) + '%'; tr.appendChild(f);
		r.appendChild(tr); r.appendChild(el('span', 'pws-t', S.timeText(l))); r.setAttribute('aria-label', label + ': ' + S.timeText(l)); r.setAttribute('role', 'img'); return r;
	}
	function chart(a) {
		var c = $('pws-chart'); c.textContent = '';
		S.attackers(st.hash, st.cards).forEach(function (t) {
			var g = el('div', 'pws-att'), h = el('div', 'pws-ah'); h.appendChild(el('b', '', t.icon + ' ' + t.name)); h.appendChild(el('span', '', t.sub)); g.appendChild(h);
			if (a.n) {
				g.appendChild(bar('b-brute', S.secLg(a.brute, t), 'Tries everything')); g.appendChild(bar('b-smart', S.secLg(a.smart, t), 'Guesses smartly'));
				if (a.part) g.appendChild(bar('b-part', S.secLg(a.part.lg, t), 'Knows a part'));
			}
			c.appendChild(g);
		});
		var ax = el('div', 'pws-axis'); S.TICKS.forEach(function (t, i) { var s = el('span', i ? (i === S.TICKS.length - 1 ? 'is-last' : '') : 'is-first', t[1]); s.style.left = (S.barPos(t[0]) * 100) + '%'; ax.appendChild(s); });
		c.appendChild(ax); $('pws-leg-part').hidden = !a.part;
	}
	function math(a) {
		var m = $('pws-math'); m.textContent = '';
		if (!a.n) { m.appendChild(el('p', '', 'Type a password first.')); return; }
		[['Characters', a.n + ' long, from a set of ' + a.pool + ' (the kinds of characters it uses)'],
			['Tries everything', S.bigLg(a.brute) + ' guesses on average (' + Math.round(a.bruteBits) + ' bits in all)'],
			['Guesses smartly', S.bigLg(a.smart) + ' guesses (' + a.bits.toFixed(0) + ' bits)' + (a.exact ? ', exact: we know how it was picked' : ', our estimate')],
			a.part ? ['Knows a part', S.bigLg(a.part.lg) + ' guesses, when the places and the length are known too'] : null,
			['Time', 'guesses divided by guesses a second']].filter(Boolean).forEach(function (r) { var p = el('p'); p.appendChild(el('b', '', r[0] + ': ')); p.appendChild(document.createTextNode(r[1])); m.appendChild(p); });
	}
	function draw() {
		var a = out = S.analyze(st.pw, { known: st.known, exactLg: st.made && st.made.pw === st.pw ? st.made.lg : null });
		verdict(a); tiles(); tips(a); chart(a); math(a); quantum();
	}
	inp.oninput = function () { setPw(inp.value, st.made); };
	$('pws-show').onclick = function () { setShow(!st.show); };
	$('pws-tiles').onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; var i = +b.getAttribute('data-i'); st.known[i] = !st.known[i]; draw(); };
	each('[data-known]', function (b) { b.onclick = function () { var n = st.pw.length, k = b.getAttribute('data-known'), upto = k === 'half' ? Math.ceil(n / 2) : k === 'last' ? Math.max(0, n - 4) : 0; st.known = st.pw.split('').map(function (_, i) { return i < upto; }); draw(); }; });
	['password', 'P@ssw0rd123!', 'charlie2015', 'kV9$mQ2z', 'oasis-mango-crisp-sixth-dwarf-lunar-royal'].forEach(function (x) { var b = el('button', 'tu-chip', x); b.type = 'button'; b.onclick = function () { setShow(true); setPw(x); }; $('pws-quick').appendChild(b); });

	/* ---------- hash and number of cards: used by the chart, the examples and the table ---------- */
	S.HASHES.forEach(function (h) { var o = el('option', '', h.name + ' (' + (h.q === 'bad' ? 'fast, bad' : h.q === 'mid' ? 'in between' : 'slow, good') + ')'); o.value = h.id; $('pws-hash').appendChild(o); });
	function setHash(id) { st.hash = S.hash(id).id; $('pws-hash').value = st.hash; draw(); examples(); heat(); speeds(); }
	$('pws-hash').onchange = function () { setHash(this.value); };
	$('pws-cards').oninput = function () { st.cards = Math.pow(10, +this.value); $('pws-cards-t').textContent = S.num(st.cards); draw(); heat(); };

	/* ---------- examples ---------- */
	['All'].concat(S.EXAMPLES.map(function (e) { return e[0]; }).filter(function (c, i, a) { return a.indexOf(c) === i; })).forEach(function (c) { var b = el('button', 'tu-chip', c); b.type = 'button'; b.setAttribute('data-c', c); b.onclick = function () { st.cat = c; examples(); }; $('pws-excat').appendChild(b); });
	function examples() {
		var q = $('pws-exq').value.trim().toLowerCase(), box = $('pws-exs'), one = S.attackers(st.hash, 1)[2]; box.textContent = '';
		each('#pws-excat [data-c]', function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c') === st.cat)); });
		S.EXAMPLES.forEach(function (e) {
			if (st.cat !== 'All' && e[0] !== st.cat) return; if (q && e.join(' ').toLowerCase().indexOf(q) < 0) return;
			var a = S.analyze(e[1]), l = S.secLg(a.smart, one), b = el('button', 'pws-exb'); b.type = 'button'; b.setAttribute('data-s', a.score);
			b.appendChild(el('code', '', e[1])); b.appendChild(el('span', 'pws-ext', S.WORDS[a.score] + ' · ' + S.timeText(l))); b.appendChild(el('span', 'pws-exw', e[2]));
			b.onclick = function () { setShow(true); setPw(e[1]); toTest(); }; box.appendChild(b);
		});
		if (!box.firstChild) box.appendChild(el('p', 'pws-none', 'No example with that. Try "year" or "random".'));
		$('pws-ex-note').textContent = 'one graphics card and a list stored with ' + S.hash(st.hash).name;
	}
	$('pws-exq').oninput = examples;
	function toTest() { if (!document.querySelector('#pws .mes-pfill')) $('pws-test').scrollIntoView({ block: 'start' }); else toast('It is in the test box now'); }

	/* ---------- length table ---------- */
	function heat() {
		var t = $('pws-heat'), r = S.hash(st.hash).rate * st.cards, tr = el('tr'); t.textContent = ''; tr.appendChild(el('th', '', 'Length')); S.SETS.forEach(function (s) { tr.appendChild(el('th', '', s.name)); }); t.appendChild(tr);
		S.LENGTHS.forEach(function (n) { var row = el('tr'); row.appendChild(el('th', '', n)); S.SETS.forEach(function (s) { var l = S.cell(n, s.pool, r); row.appendChild(el('td', 'v' + S.sevOf(l), S.timeText(l))); }); t.appendChild(row); });
		$('pws-len-note').textContent = S.num(st.cards) + ' graphics cards and a list stored with ' + S.hash(st.hash).name + ' (change both in the test above)';
	}
	['under an hour', 'under a month', 'under 10 years', 'under 1,000 years', 'longer'].forEach(function (x, i) { var s = el('span', 'v' + i, x); $('pws-heatkey').appendChild(s); });

	/* ---------- quantum ---------- */
	function quantum() {
		var b = out && out.n ? out.bits : 0, steps = Math.pow(10, +$('pws-qs').value), g = S.grover(b, steps), box = $('pws-qbars'); box.textContent = '';
		[['Your password today', b], ['Against Grover', g.bits], ['Goal: 128 bits, against Grover', 64]].forEach(function (r, i) {
			var d = el('div', 'pws-qb q' + i), tr = el('div', 'pws-track'), f = el('i'); f.style.width = Math.max(0.5, Math.min(100, r[1] / 1.6)) + '%'; tr.appendChild(f);
			d.appendChild(el('span', 'pws-ql', r[0])); d.appendChild(tr); d.appendChild(el('b', '', Math.round(r[1]) + ' bits')); box.appendChild(d);
		});
		$('pws-qs-t').textContent = S.big(steps);
		$('pws-qsay').textContent = b ? 'Then the password in the box would take about: ' + S.timeText(g.secLg).toLowerCase() + '. A random one with 128 bits: ' + S.timeText(S.grover(128, steps).secLg).toLowerCase() + '.' : 'Type a password in the box at the top to see yours. A random one with 128 bits would take about: ' + S.timeText(S.grover(128, steps).secLg).toLowerCase() + '.';
	}
	$('pws-qs').oninput = quantum;

	/* ---------- speeds ---------- */
	function speeds() {
		var box = $('pws-speeds'), top = Math.log10(S.HASHES[0].rate); box.textContent = '';
		S.HASHES.forEach(function (h) {
			var b = el('button', 'pws-sp q-' + h.q); b.type = 'button'; b.setAttribute('aria-pressed', String(h.id === st.hash)); b.onclick = function () { setHash(h.id); toast(h.name + ' is used in the test now'); };
			var a = el('span', 'pws-spn'); a.appendChild(el('b', '', h.name)); a.appendChild(el('small', '', h.where)); b.appendChild(a);
			var tr = el('span', 'pws-track'), f = el('i'); f.style.width = (Math.log10(h.rate) / top * 100).toFixed(1) + '%'; tr.appendChild(f); b.appendChild(tr);
			var c = el('span', 'pws-spr'); c.appendChild(el('b', '', S.big(h.rate) + ' a second')); c.appendChild(el('small', '', h.how === 'm' ? 'measured' : 'calculated: ' + h.from)); b.appendChild(c); box.appendChild(b);
		});
	}
	(function () { var s = $('pws-src'), a = el('a', '', S.SOURCE.name); a.href = S.SOURCE.url; a.target = '_blank'; a.rel = 'noopener'; s.appendChild(document.createTextNode('Source: ')); s.appendChild(a); s.appendChild(document.createTextNode(', published ' + S.SOURCE.date + ' (Hashcat v6.2.6-851). Newer cards will be faster. The bars are not on an even scale: each step is ten times more.')); })();

	/* ---------- maker ---------- */
	var made = null;
	function make() {
		made = st.mode === 'words' ? S.passphrase({ words: +$('pws-nw').value, sep: $('pws-sep').value, caps: $('pws-cap').checked, digit: $('pws-dig').checked })
			: S.randomPw({ length: +$('pws-nc').value, l: $('pws-l').checked, u: $('pws-u').checked, d: $('pws-d').checked, s: $('pws-s').checked, clear: $('pws-clear').checked });
		$('pws-nw-t').textContent = $('pws-nw').value; $('pws-nc-t').textContent = $('pws-nc').value; $('pws-out').textContent = made.pw;
		var sc = S.score(made.lg + Math.log10(0.5)); $('pws-osay').setAttribute('data-s', sc);
		$('pws-osay').textContent = S.WORDS[sc] + ' · ' + Math.floor(made.bits) + ' bits' + (made.bits >= 128 ? ' · enough for the quantum goal too' : '') + ' · 1,000 graphics cards and a badly stored list (MD5): ' + S.timeText(made.lg + Math.log10(0.5) - Math.log10(S.hash('md5').rate * 1000)).toLowerCase();
	}
	$('pws-mode').onclick = function (e) { var b = e.target.closest('[data-m]'); if (!b) return; st.mode = b.getAttribute('data-m'); each('#pws-mode [data-m]', function (x) { x.setAttribute('aria-pressed', String(x === b)); }); each('.pws-mopts', function (x) { x.hidden = x.getAttribute('data-for') !== st.mode; }); make(); };
	each('.pws-mopts input, .pws-mopts select', function (x) { x.oninput = x.onchange = make; });
	$('pws-new').onclick = make;
	$('pws-use').onclick = function () { setShow(true); setPw(made.pw, made); toTest(); };
	$('pws-copy').onclick = function () {
		(navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(made.pw) : Promise.reject()).then(function () { toast('Copied. Paste it into your password manager.'); }, function () {
			try { var r = document.createRange(); r.selectNodeContents($('pws-out')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); toast(document.execCommand('copy') ? 'Copied. Paste it into your password manager.' : 'It is selected: press Copy on your keyboard'); } catch (e) { toast('It is selected: press Copy on your keyboard'); }
		});
	};

	/* ---------- leaving the page empties it (also when the browser keeps the page for the Back button) ---------- */
	function wipe() { setShow(false); setPw(''); inp.value = ''; made = null; $('pws-out').textContent = ''; }
	window.addEventListener('pagehide', wipe);
	window.addEventListener('pageshow', function (e) { if (e.persisted || inp.value) wipe();
		/* the browser may have put the menus and sliders back as they were: follow them */
		$('pws-cards').oninput(); setHash($('pws-hash').value); $('pws-exq').value = ''; examples(); make(); });

	if (window.MESPanel) [['pws-test', 'pws-vb', 'How strong is it?'], ['pws-make', 'pws-vb2', 'Make a good one'], ['pws-ex', 'pws-vb3', 'Examples'], ['pws-len', 'pws-vb4', 'Length table'], ['pws-q', 'pws-vb5', 'Quantum computers'], ['pws-sp', 'pws-vb6', 'Speeds']].forEach(function (x) { window.MESPanel.add($(x[0]), { bar: $(x[1]), title: x[2] }); });
	$('pws-cards-t').textContent = S.num(st.cards); setHash('md5'); make();
})();
