/* MES Hive Security Check UI. Logic = MESHiveSec (lib.js, prepended). Reads public chain data through MESHive.call (main_js/hive.js);
   "Remove" builds an account_update (lib removeOp, from a fresh read of the account) and has Hive Keychain / HiveAuth sign it with the
   Active key. No key is ever typed into this page. ?a=<account> in the address bar (public names only). */
(function () {
	'use strict';
	var S = MESHiveSec, H = window.MESHive, $ = function (id) { return document.getElementById(id); };
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	var toastT; function toast(m) { var t = $('hs-toast'); t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 3200); }
	function copy(text) { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied'); }, function () { toast('Could not copy'); }); }
	function date(t) { return t ? new Date(t).toISOString().slice(0, 10) : 'never'; }
	function ago(t) { if (!t) return ''; var d = Math.round((Date.now() - t) / 864e5); return d < 1 ? 'today' : d < 60 ? d + ' days ago' : d < 730 ? Math.round(d / 30.4) + ' months ago' : Math.round(d / 365) + ' years ago'; }
	function call(m, p) { return H.call(m, p, { timeout: 9000 }); }
	function soft(p, dflt) { return p.then(null, function () { return dflt; }); }
	var LVL = { high: ['⛔', 'Act now'], med: ['⚠️', 'Check this'], low: ['❔', 'Do you know it?'], info: ['ℹ️', 'Good to know'], ok: ['✅', 'Fine'] };
	var STB = { ok: ['ok', 'Running'], closed: ['bad', 'Closed'], gone: ['bad', 'No longer used'], idle: ['warn', 'Inactive over a year'], active: ['ok', 'Active'], unknown: ['', 'Unknown'] };
	var cur = null;

	/* known services table */
	(function () {
		var rows = Object.keys(S.KNOWN).sort(function (a, b) { var o = { closed: 0, gone: 1, ok: 2 }; return o[S.KNOWN[a].st] - o[S.KNOWN[b].st] || (a < b ? -1 : 1); });
		$('hs-known').tBodies[0].innerHTML = rows.map(function (k) {
			var x = S.KNOWN[k], b = STB[x.st];
			return '<tr><td><a href="https://peakd.com/@' + esc(k) + '" target="_blank" rel="noopener">@' + esc(k) + '</a></td><td><b>' + esc(x.n) + '</b>' + (x.what ? ' <span class="hs-mut">· ' + esc(x.what) + '</span>' : '') +
				(x.note ? '<div class="hs-small">' + esc(x.note) + (x.src ? ' <a href="' + esc(x.src) + '" target="_blank" rel="noopener">Source</a>' : '') + '</div>' : '') + '</td><td><span class="hs-badge is-' + b[0] + '">' + b[1] + '</span></td></tr>';
		}).join('');
	})();
	var chips = ['mes', 'dlmmqb', 'peakd'];
	$('hs-chips').innerHTML = 'Try: ' + chips.map(function (c) { return '<button type="button" class="hs-chip" data-a="' + c + '">@' + c + '</button>'; }).join(' ');
	$('hs-chips').onclick = function (e) { var b = e.target.closest('[data-a]'); if (b) { $('hs-in').value = b.getAttribute('data-a'); run(); } };
	function meChip() {
		var u = H && H.user && H.user();
		if (u && chips.indexOf(u.name) < 0 && !$('hs-chips').querySelector('[data-me]')) $('hs-chips').insertAdjacentHTML('beforeend', ' <button type="button" class="hs-chip" data-me data-a="' + esc(u.name) + '">My account @' + esc(u.name) + '</button>');
	}
	meChip();

	function setRes(kind, html) { var r = $('hs-res'); r.hidden = false; r.className = 'hs-res is-' + kind; r.innerHTML = html; }

	$('hs-form').onsubmit = function (e) { e.preventDefault(); run(); };
	function run() {
		var name = S.parseInput($('hs-in').value);
		if (!name) { setRes('err', '<b>That is not a Hive username.</b> Type a name like <code>mes</code> or paste a profile link.'); return; }
		$('hs-in').value = name;
		try { var u = new URL(location.href); u.search = '?a=' + name; history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {}
		setRes('wait', '<span class="hs-spin"></span> Reading @' + esc(name) + ' from the Hive blockchain…');
		$('hs-go').disabled = true;
		load(name).then(function (d) { cur = d; draw(d); $('hs-res').hidden = true; },
			function (e) { setRes('err', '<b>' + esc(e.message || 'Could not read the account.') + '</b>'); $('hs-out').hidden = true; })
			.then(function () { $('hs-go').disabled = false; });
	}
	function load(name) {
		return call('condenser_api.get_accounts', [[name]]).then(function (r) {
			var acc = r && r[0];
			if (!acc) throw new Error('There is no Hive account called @' + name + '.');
			var f = S.opFilter(), keys = S.allKeys(acc);
			return Promise.all([
				soft(call('condenser_api.get_accounts', [S.namesToFetch(acc)]), []),
				keys.length ? soft(call('account_by_key_api.get_key_references', { keys: keys }), null) : Promise.resolve(null),
				soft(call('condenser_api.get_withdraw_routes', [name, 'outgoing']), []),
				soft(call('database_api.find_change_recovery_account_requests', { accounts: [name] }), { requests: [] }),
				soft(call('condenser_api.get_owner_history', [name]), []),
				soft(call('database_api.find_recurrent_transfers', { from: name }), { recurrent_transfers: [] }),
				soft(call('condenser_api.get_savings_withdraw_from', [name]), []),
				soft(call('condenser_api.get_account_history', [name, -1, 1000, f[0], f[1]]), null)
			]).then(function (x) {
				var svc = {}; (x[0] || []).forEach(function (a) { svc[a.name] = a; });
				var refs = {}; if (x[1] && x[1].accounts) keys.forEach(function (k, i) { refs[k] = x[1].accounts[i] || []; });
				var d = { name: name, acc: acc, now: Date.now(), svc: svc, refs: refs, routes: (x[2] || []).filter(function (r) { return r.percent > 0; }),
					recReq: (x[3] && x[3].requests) || [], ownerHist: x[4] || [], rec: (x[5] && x[5].recurrent_transfers) || [], savings: x[6] || [],
					history: x[7], histOk: !!x[7] };
				d.findings = S.analyze(d);
				return d;
			});
		});
	}

	function actBtn(act, name) {
		if (!act) return '';
		if (act.type === 'owner') return '<a class="tu-btn hs-btn" href="https://wallet.hive.blog/@' + esc(name) + '/permissions" target="_blank" rel="noopener">Change Owner in the Hive wallet ↗</a>';
		return '<button type="button" class="tu-btn hs-btn hs-rm" data-role="' + act.role + '" data-who="' + esc(act.who) + '">Remove @' + esc(act.who) + '</button>';
	}
	function draw(d) {
		var a = S.parseAccount(d.acc), sc = S.score(d.findings);
		$('hs-out').hidden = false;
		$('hs-name').textContent = '@' + d.name;
		var head = '<li class="hs-sum is-' + sc.lvl + '"><img src="' + esc(H.avatar(d.name, 'medium')) + '" alt="" width="48" height="48" loading="lazy"><div><div class="hs-big">' + sc.word + '</div>' +
			(sc.high ? sc.high + ' urgent ' + (sc.high > 1 ? 'problems' : 'problem') : '') + (sc.high && sc.med ? ', ' : '') + (sc.med ? sc.med + ' to check' : '') + (sc.high || sc.med ? '' : 'Nothing urgent for @' + esc(d.name)) +
			'. <span class="hs-mut">Checked ' + new Date(d.now).toLocaleString() + '</span></div><button type="button" class="tu-btn tu-btn--ghost hs-btn" id="hs-again">↻ Check again</button></li>';
		$('hs-finds').innerHTML = head + d.findings.map(function (f) {
			var l = LVL[f.lvl];
			return '<li class="hs-f is-' + f.lvl + '"><span class="hs-ico" title="' + l[1] + '">' + l[0] + '</span><div class="hs-ft"><b>' + esc(f.title) + '</b>' + (f.text ? '<div>' + esc(f.text) + '</div>' : '') + '</div>' + (f.lvl !== 'ok' ? actBtn(f.act, d.name) : '') + '</li>';
		}).join('');
		$('hs-again').onclick = run;

		$('hs-roles').innerHTML = S.ROLES.map(function (role) {
			var au = a.roles[role], rows = au.keys.map(function (k) {
				return '<li><span class="hs-k" title="' + esc(k[0]) + '">🔑 ' + esc(S.short(k[0])) + '</span><span class="hs-w">weight ' + k[1] + '</span><button type="button" class="hs-mini" data-copy="' + esc(k[0]) + '">Copy</button></li>';
			}).concat(au.accts.map(function (x) {
				var s = S.service(x[0], d.svc[x[0]], d.now), b = STB[s.st] || STB.unknown;
				return '<li><a class="hs-acct" href="https://peakd.com/@' + esc(x[0]) + '" target="_blank" rel="noopener">@' + esc(x[0]) + '</a>' + (s.known ? ' <span class="hs-mut">' + esc(s.label) + '</span>' : '') +
					' <span class="hs-badge is-' + b[0] + '">' + b[1] + '</span><span class="hs-w">weight ' + x[1] + (s.seen ? ' · last seen ' + ago(s.seen) : '') + '</span>' +
					(role === 'owner' ? '' : '<button type="button" class="hs-mini hs-rm" data-role="' + role + '" data-who="' + esc(x[0]) + '">Remove</button>') + '</li>';
			}));
			return '<div class="hs-role hs-role--' + role + '"><h3>' + role.charAt(0).toUpperCase() + role.slice(1) + ' <span class="hs-mut">threshold ' + au.t + '</span></h3><p class="hs-small">' + esc(S.ROLE_WHAT[role]) + '</p>' +
				'<ul class="hs-list">' + rows.join('') + '</ul>' + (au.accts.length ? '' : '<p class="hs-small hs-none">No apps or accounts. Only the key' + (au.keys.length > 1 ? 's' : '') + ' above.</p>') + '</div>';
		}).join('');

		var rs = a.recovery ? S.service(a.recovery, d.svc[a.recovery], d.now) : null;
		var facts = [
			['Created', date(a.created)],
			['Recovery account', a.recovery ? '<a href="https://peakd.com/@' + esc(a.recovery) + '" target="_blank" rel="noopener">@' + esc(a.recovery) + '</a>' + (rs && rs.seen ? ' <span class="hs-mut">(last seen ' + ago(rs.seen) + ')</span>' : '') : 'none'],
			['Owner key last changed', date(a.ownerUpd) + (a.ownerUpd ? ' <span class="hs-mut">(' + ago(a.ownerUpd) + ')</span>' : '')],
			['Account last updated', date(a.acctUpd)],
			['Memo key', '<span class="hs-k">' + esc(S.short(a.memo)) + '</span> <button type="button" class="hs-mini" data-copy="' + esc(a.memo) + '">Copy</button>'],
			['Witness proxy', a.proxy ? '@' + esc(a.proxy) : 'none'],
			['Power down', a.withdrawRate > 0 ? 'running, next ' + date(a.nextWithdraw) : 'none'],
			['See it elsewhere', '<a href="https://peakd.com/@' + esc(d.name) + '/permissions" target="_blank" rel="noopener">PeakD permissions</a> · <a href="https://hivehub.dev/@' + esc(d.name) + '" target="_blank" rel="noopener">HiveHub</a>']
		];
		$('hs-facts').innerHTML = facts.map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>'; }).join('');

		var all = (d.history || []).map(function (h) { return S.describe(h, d.name); }).reverse(), hist = all.filter(function (e) { return !e.noise; }), prof = all.length - hist.length;
		$('hs-hist').innerHTML = !d.histOk ? '<li class="hs-mut">The history could not be read right now. Try again in a minute.</li>' : !hist.length ? '<li class="hs-mut">Nothing security-related in this account\'s history.' + (prof ? ' (' + prof + ' profile-only updates.)' : '') + '</li>' :
			hist.slice(0, 60).map(function (e) {
				return '<li><span class="hs-d">' + date(e.t) + '</span> ' + esc(e.text) + (e.trx && !/^0+$/.test(e.trx) ? ' <a href="https://hivehub.dev/tx/' + esc(e.trx) + '" target="_blank" rel="noopener" class="hs-mut">tx</a>' : '') + '</li>';
			}).join('') + (hist.length > 60 ? '<li class="hs-mut">… and ' + (hist.length - 60) + ' older.</li>' : '') + (prof ? '<li class="hs-mut">' + prof + ' profile-only updates not shown.</li>' : '');
	}

	document.addEventListener('click', function (e) {
		var c = e.target.closest('#hs [data-copy]'); if (c) { copy(c.getAttribute('data-copy')); return; }
		var b = e.target.closest('#hs .hs-rm'); if (b && cur) remove(b.getAttribute('data-role'), b.getAttribute('data-who'), b);
	});

	/* ---------- removing an authority (signed in Keychain / HiveAuth with the Active key) ---------- */
	function signer(name) {
		return H.extension(1500).then(function (k) {
			if (k) return k;
			var u = H.user();
			return (u && u.name === name ? Promise.resolve() : H.login(name, { via: 'hiveauth' })).then(function () { return H.keychain(); }).then(function (k2) {
				if (!k2) throw new Error('Install Hive Keychain or use the Keychain phone app to sign.'); return k2;
			});
		});
	}
	function remove(role, who, btn) {
		var name = cur.name;
		if (!confirm('Remove @' + who + ' from the ' + role.toUpperCase() + ' authority of @' + name + '?\n\nHive Keychain will ask you to approve an account update with your Active key. Everything else stays the same.')) return;
		btn.disabled = true;
		call('condenser_api.get_accounts', [[name]]).then(function (r) {
			var acc = r && r[0], made = acc && S.removeOp(acc, role, who);
			if (!made || !made.ok) throw new Error(made ? made.why : 'Could not read the account.');
			return signer(name).then(function (k) {
				return new Promise(function (res, rej) {
					k.requestBroadcast(name, [made.op], 'Active', function (x) { if (x && x.success) res(x); else rej(H.kcError ? H.kcError(x) : new Error((x && x.message) || 'Cancelled')); });
				});
			});
		}).then(function () {
			toast('Done: @' + who + ' removed. Reading the account again…');
			setTimeout(run, 3500);
		}, function (e) {
			btn.disabled = false;
			toast(e.code === 'cancel' ? 'Cancelled' : (e.message || 'It did not work.'));
		});
	}

	if (H && H.onChange) H.onChange(meChip);
	var q = new URLSearchParams(location.search).get('a') || new URLSearchParams(location.search).get('u');
	if (q && S.parseInput(q)) { $('hs-in').value = S.parseInput(q); run(); }
	window.MESHiveSecDebug = { cur: function () { return cur; }, run: run };
})();
