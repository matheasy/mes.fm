/* MES Password Breach Check UI. Logic = MESPw in lib.js (prepended above). The password is hashed in the browser; only the first
   5 hex characters of its SHA-1 go to api.pwnedpasswords.com/range/ (with Add-Padding). Nothing is stored: no localStorage of
   passwords or results, nothing in the address bar (only ?tab=), inputs are emptied when the page is left. */
(function () {
	'use strict';
	var P = MESPw, $ = function (id) { return document.getElementById(id); };
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	var toastT; function toast(m) { var t = $('pwc-toast'); t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2400); }
	function copy(text, msg) {
		(navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast(msg || 'Copied'); }, function () {
			var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg || 'Copied'); } catch (e) { toast('Could not copy'); } ta.remove();
		});
	}
	function num(n) { return Number(n).toLocaleString('en-US'); }
	function bigWords(x) {
		var u = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
		if (x < 1e6) return num(Math.max(1, Math.round(x)));
		if (x >= 1e21) return '10 to the power of ' + Math.floor(Math.log10(x));
		for (var i = 0; i < u.length; i++) if (x >= u[i][0]) { var v = x / u[i][0]; return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + u[i][1]; }
	}

	/* ---------- tabs (only ?tab= ever goes in the address bar) ---------- */
	var TABS = ['one', 'list', 'make'];
	function setTab(t, push) {
		if (TABS.indexOf(t) < 0) t = 'one';
		Array.prototype.forEach.call(document.querySelectorAll('#pwc-tabs [data-tab]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === t)); });
		TABS.forEach(function (k) { $('pwc-p-' + k).hidden = k !== t; });
		if (push) { try { var u = new URL(location.href); u.search = t === 'one' ? '' : '?tab=' + t; history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {} }
	}
	$('pwc-tabs').onclick = function (e) { var b = e.target.closest('[data-tab]'); if (b) setTab(b.getAttribute('data-tab'), true); };
	(function () {
		var t = 'one'; try { t = new URLSearchParams(location.search).get('tab') || 'one'; } catch (e) {}
		/* anything else in the query is dropped from the address bar at once (nothing secret should ever be there) */
		try { if (location.search && location.search !== '?tab=' + t) history.replaceState(null, '', location.pathname + (TABS.indexOf(t) > 0 ? '?tab=' + t : '') + location.hash); } catch (e) {}
		setTab(t);
	})();

	/* ---------- the lookup ---------- */
	var cache = {};   /* prefix -> range text, only for this page visit (helps the list check) */
	function lookup(prefix) {
		if (cache[prefix]) return Promise.resolve(cache[prefix]);
		return fetch(P.rangeUrl(prefix), { headers: { 'Add-Padding': 'true' }, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' }).then(function (r) {
			if (!r.ok) throw new Error('HTTP ' + r.status);
			return r.text();
		}).then(function (t) { cache[prefix] = t; return t; });
	}
	function check(pw) {
		return P.hash(pw).then(function (h) {
			var sp = P.split(h);
			return lookup(sp.prefix).then(function (txt) {
				var r = P.parseRange(txt);
				return { hash: h, prefix: sp.prefix, suffix: sp.suffix, count: r.map[sp.suffix] || 0, real: r.real, pad: r.pad };
			});
		});
	}

	/* ---------- one password ---------- */
	var inp = $('pwc-in'), gen = 0;
	$('pwc-show').onclick = function () {
		var show = inp.type === 'password'; inp.type = show ? 'text' : 'password';
		this.textContent = show ? 'Hide' : 'Show'; this.setAttribute('aria-pressed', String(show)); this.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password'); inp.focus();
	};
	var SETS = [['lower', 'a-z'], ['upper', 'A-Z'], ['digit', '0-9'], ['symbol', 'symbols'], ['other', 'other letters']];
	var COLORS = ['#c0262d', '#d9670b', '#b88a00', '#3f8f2a', '#167a3a'];
	function strength() {
		var pw = inp.value, a = P.analyze(pw);
		if (!pw) {
			$('pwc-bar').style.width = '0'; $('pwc-word').textContent = 'Type a password to see.'; $('pwc-word').style.color = '';
			$('pwc-sets').innerHTML = ''; $('pwc-times').hidden = true; $('pwc-tips').innerHTML = ''; $('pwc-guess').textContent = ''; return;
		}
		var pct = Math.max(6, Math.min(100, a.lg / 20 * 100));
		$('pwc-bar').style.width = pct + '%'; $('pwc-bar').style.background = COLORS[a.score];
		$('pwc-word').textContent = a.word; $('pwc-word').setAttribute('data-s', a.score);
		$('pwc-sets').innerHTML = '<span class="pwc-chip pwc-chip--len">' + a.length + ' character' + (a.length === 1 ? '' : 's') + '</span>' +
			SETS.filter(function (s) { return s[0] !== 'other' || a.sets.other; }).map(function (s) { return '<span class="pwc-chip' + (a.sets[s[0]] ? ' is-on' : '') + '">' + (a.sets[s[0]] ? '✓ ' : '') + s[1] + '</span>'; }).join('');
		$('pwc-times').hidden = false;
		$('pwc-t-slow').textContent = a.times.slow; $('pwc-t-fast').textContent = a.times.fast; $('pwc-t-online').textContent = a.times.online;
		var tips = a.tips.slice(); if (!tips.length && a.score >= 3) tips.push('No common patterns found. Use it for one site only.');
		$('pwc-tips').innerHTML = tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
		var g = bigWords(a.guesses);
		var found = a.seq.filter(function (s) { return s.kind !== 'brute'; }).map(function (s) { return s.kind; });
		$('pwc-guess').textContent = 'About ' + g + ' guesses (' + Math.round(a.bits) + ' bits)' + (found.length ? '. Patterns found: ' + found.filter(function (k, i) { return found.indexOf(k) === i; }).join(', ') + '.' : '.');
	}
	function resetPrivacy() {
		$('pwc-hash').textContent = 'type a password and press Check it'; $('pwc-sent').textContent = 'nothing yet';
		$('pwc-back').textContent = 'nothing yet'; $('pwc-cmp').textContent = 'nothing yet';
	}
	inp.addEventListener('input', function () { gen++; strength(); $('pwc-res').hidden = true; resetPrivacy(); });
	inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
	function go() {
		var pw = inp.value, my = ++gen, res = $('pwc-res');
		if (!pw) { toast('Type a password first'); inp.focus(); return; }
		res.hidden = false; res.className = 'pwc-res is-wait'; res.innerHTML = '<span class="pwc-spin" aria-hidden="true"></span> Checking…';
		$('pwc-go').disabled = true;
		check(pw).then(function (r) {
			if (my !== gen) return;
			$('pwc-hash').innerHTML = '<mark>' + r.prefix + '</mark>' + r.suffix;
			$('pwc-sent').textContent = P.rangeUrl(r.prefix) + '  (header Add-Padding: true)';
			$('pwc-back').textContent = num(r.real) + ' leaked fingerprints starting with ' + r.prefix + ', plus ' + num(r.pad) + ' fake ones for padding';
			$('pwc-cmp').innerHTML = r.count ? 'Found <b>' + r.suffix.slice(0, 8) + '…</b> in the list' : 'Your other 35 characters are not in the list';
			if (r.count) {
				res.className = 'pwc-res is-bad';
				res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">⚠</div><div><div class="pwc-res__big">Seen ' + num(r.count) + ' time' + (r.count === 1 ? '' : 's') + ' in data breaches</div>' +
					'<div>This password is in the lists criminals try first. <b>Change it everywhere you use it</b>, and don\'t use it again.</div></div>';
			} else {
				res.className = 'pwc-res is-ok';
				res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">✓</div><div><div class="pwc-res__big">Not found in known breaches</div>' +
					'<div>Good news, but that alone doesn\'t make it strong: see how hard it is to guess below. Use it on one site only.</div></div>';
			}
		}, function () {
			if (my !== gen) return;
			res.className = 'pwc-res is-err';
			res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">!</div><div><div class="pwc-res__big">Couldn\'t reach Have I Been Pwned</div><div>Check your connection (or an ad / tracker blocker) and try again. The strength estimate below still works offline.</div></div>';
		}).then(function () { $('pwc-go').disabled = false; });
	}
	$('pwc-go').onclick = go;
	$('pwc-clear').onclick = function () { inp.value = ''; gen++; strength(); $('pwc-res').hidden = true; resetPrivacy(); inp.focus(); };
	document.querySelector('.pwc-a[href="#pwc-priv"]').addEventListener('click', function (e) { e.preventDefault(); $('pwc-priv').scrollIntoView({ behavior: 'smooth', block: 'start' }); });

	/* ---------- list ---------- */
	var lrun = 0, lrows = [];
	function paintList() {
		var show = $('pwc-lshow').checked;
		$('pwc-lbody').innerHTML = lrows.map(function (r, i) {
			var c = r.count == null ? '<span class="pwc-dim">' + (r.err ? 'could not check' : '…') + '</span>' : r.count ? '<b class="pwc-bad">⚠ ' + num(r.count) + ' times</b>' : '<span class="pwc-good">✓ not found</span>';
			return '<tr class="' + (r.count ? 'is-bad' : '') + '"><td>' + (i + 1) + '</td><td class="pwc-mono">' + esc(show ? r.pw : P.mask(r.pw)) + '</td><td>' + c + '</td><td><span class="pwc-sw" data-s="' + r.a.score + '">' + r.a.word + '</span></td></tr>';
		}).join('');
		var done = lrows.filter(function (r) { return r.count != null; }), bad = done.filter(function (r) { return r.count; }).length;
		$('pwc-lsum').textContent = done.length < lrows.length ? 'Checking ' + done.length + ' of ' + lrows.length + '…' : bad ? bad + ' of ' + lrows.length + ' found in breaches: change those first' : 'None of the ' + lrows.length + ' found in known breaches';
	}
	$('pwc-lshow').onchange = paintList;
	$('pwc-lgo').onclick = function () {
		var list = P.parseList($('pwc-list').value, 100), my = ++lrun;
		if (!list.length) { toast('Paste at least one password'); return; }
		lrows = list.map(function (pw) { return { pw: pw, a: P.analyze(pw), count: null }; });
		$('pwc-lout').hidden = false; $('pwc-lprog').hidden = false; paintList();
		var i = 0;
		(function next() {
			if (my !== lrun) return;
			if (i >= lrows.length) { $('pwc-lprog').hidden = true; paintList(); return; }
			var row = lrows[i]; $('pwc-lbar').style.width = (i / lrows.length * 100) + '%'; $('pwc-ltxt').textContent = (i + 1) + ' / ' + lrows.length;
			check(row.pw).then(function (r) { row.count = r.count; }, function () { row.err = 1; }).then(function () { if (my !== lrun) return; i++; paintList(); setTimeout(next, 120); });
		})();
	};
	$('pwc-lclear').onclick = function () { lrun++; $('pwc-list').value = ''; lrows = []; $('pwc-lout').hidden = true; $('pwc-lprog').hidden = true; };

	/* ---------- passphrase ---------- */
	var lastPP = '';
	function ppOpts() { return { words: +$('pwc-n').value, sep: $('pwc-sep').value, caps: $('pwc-caps').checked, digit: $('pwc-dig').checked }; }
	function make() {
		var o = ppOpts(); lastPP = P.passphrase(o);
		$('pwc-pp').textContent = lastPP; $('pwc-pp').classList.add('is-on');
		$('pwc-ppcopy').disabled = false; $('pwc-ppcheck').disabled = false;
		var bits = P.passphraseBits(o), t = P.timeText(Math.pow(2, bits) / P.RATES.slow);
		$('pwc-ppbits').textContent = 'About ' + Math.round(bits) + ' bits of randomness: ' + t + ' to guess even from a well-stored leak. Write it down somewhere safe until you know it.';
	}
	$('pwc-make').onclick = make;
	['pwc-n', 'pwc-sep', 'pwc-caps', 'pwc-dig'].forEach(function (id) { $(id).onchange = function () { if (lastPP) make(); }; });
	$('pwc-ppcopy').onclick = function () { if (lastPP) copy(lastPP, 'Passphrase copied'); };
	$('pwc-ppcheck').onclick = function () { if (!lastPP) return; setTab('one', true); inp.value = lastPP; inp.type = 'text'; $('pwc-show').textContent = 'Hide'; strength(); go(); };

	/* nothing kept: empty the boxes when the page is left (so the back/forward cache holds no password) */
	window.addEventListener('pagehide', function () { inp.value = ''; $('pwc-list').value = ''; lastPP = ''; $('pwc-pp').textContent = 'Press "Make one"'; });
	strength();
	window.MESPwDebug = { check: check, analyze: P.analyze };
})();
