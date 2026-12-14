/* MES Hive Security Check: pure logic (node-testable: require('./tool_apps_src/hive-security/lib.js')).
   Reads only public chain data (condenser_api.get_accounts and friends) and turns it into a plain-English list of risks.
   Never asks for, handles or stores a private key: removing an authority is an account_update signed in Hive Keychain / HiveAuth. */
(function (root) {
	'use strict';
	var DAY = 864e5;

	/* Known accounts that people give authority to. st: ok = a service still running, closed = shut down / replaced,
	   gone = a Steem-era or retired account with no reason to hold authority on Hive. Only what we are sure of is listed;
	   anything else is judged by the account's own last activity on chain. */
	var KNOWN = {
		'helios.trader': { n: 'hive.trading (Helios trader)', st: 'closed', what: 'automated trading service', note: 'hive.trading shut down in 2026; its last action on chain was 7 Sep 2026, and the shutdown was only announced in a Discord server that is now gone. 158 accounts still let it sign Active (wallet) transactions.', src: 'https://peakd.com/hive-153850/@dlmmqb/mportant-158-hive-accounts-still-let-a-closed-service-sign-for-their-wallets-check-your-active-authority-now' },
		'busy.app': { n: 'Busy', st: 'closed', what: 'old blogging app', note: 'Busy closed in 2020.' },
		'steempeak': { n: 'SteemPeak', st: 'gone', what: 'old name of PeakD', note: 'SteemPeak became PeakD in 2020; PeakD does not use this account.' },
		'steemconnect': { n: 'SteemConnect', st: 'gone', what: 'old Steem login', note: 'A Steem-era login, replaced on Hive by Hivesigner.' },
		'partiko': { n: 'Partiko', st: 'closed', what: 'old mobile app', note: 'Partiko closed in 2020.' },
		'smartsteem': { n: 'SmartSteem', st: 'closed', what: 'old vote-buying service', note: 'SmartSteem closed in 2021.' },
		'steemauto': { n: 'SteemAuto', st: 'gone', what: 'Steem auto-voter', note: 'A Steem auto-voting site; it is not a Hive service.' },
		'drugwars': { n: 'DrugWars', st: 'closed', what: 'old game', note: 'DrugWars closed in 2020.' },
		'peakd': { n: 'PeakD', st: 'ok', what: 'blogging front end' },
		'peakd.app': { n: 'PeakD (login app)', st: 'ok', what: 'PeakD posting through Hivesigner' },
		'ecency.app': { n: 'Ecency', st: 'ok', what: 'blogging app (scheduled posts)' },
		'esteem.app': { n: 'eSteem', st: 'gone', what: 'old name of Ecency', note: 'eSteem became Ecency in 2020; Ecency uses ecency.app.' },
		'threespeak': { n: '3Speak', st: 'ok', what: 'video uploads' },
		'leofinance': { n: 'InLeo', st: 'ok', what: 'blogging / threads' },
		'actifit': { n: 'Actifit', st: 'ok', what: 'fitness app' },
		'splinterlands': { n: 'Splinterlands', st: 'ok', what: 'card game' },
		'steemmonsters': { n: 'Splinterlands (old name)', st: 'ok', what: 'card game' },
		'hive-engine': { n: 'Hive-Engine', st: 'ok', what: 'token side chain' },
		'hivesigner': { n: 'Hivesigner', st: 'ok', what: 'login service' },
		'hive.vote': { n: 'hive.vote', st: 'ok', what: 'vote scheduling / curation trail' },
		'hive.autoclaim': { n: 'Auto-claim', st: 'ok', what: 'claims rewards for you' },
		'hive.engage': { n: 'hive.engage', st: 'ok', what: 'engagement tool' },
		'podping': { n: 'Podping', st: 'ok', what: 'podcast notifications' },
		'travelfeed': { n: 'TravelFeed', st: 'ok', what: 'travel blogging' }
	};

	var ROLES = ['owner', 'active', 'posting'];
	var ROLE_WHAT = {
		owner: 'Owner: can change every key and every authority, and take the whole account.',
		active: 'Active: can send, trade, power down, change Active / Posting authorities: everything with money.',
		posting: 'Posting: can post, comment, vote, follow and use most apps. It cannot move funds.'
	};

	function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }
	function day(iso) { if (!iso || /^1970/.test(iso)) return 0; var t = Date.parse(/Z$/.test(iso) ? iso : iso + 'Z'); return isFinite(t) ? t : 0; }
	function cleanName(n) { return String(n == null ? '' : n).trim().replace(/^@/, '').toLowerCase(); }
	var NAME_RE = /^[a-z][a-z0-9-]{1,14}[a-z0-9](\.[a-z][a-z0-9-]{1,14}[a-z0-9])*$/;
	function validName(n) { return typeof n === 'string' && n.length >= 3 && n.length <= 16 && NAME_RE.test(n); }
	/* accept "@name", "name", or a link like https://peakd.com/@name/wallet */
	function parseInput(s) {
		s = String(s || '').trim();
		var m = s.match(/@([a-z0-9.-]{3,16})/i);
		var n = cleanName(m ? m[1] : s.replace(/^https?:\/\/[^/]+\//i, '').split(/[/?#]/)[0]);
		return validName(n) ? n : '';
	}

	function auth(a) {
		a = a || {};
		return { t: num(a.weight_threshold), keys: (a.key_auths || []).map(function (k) { return [String(k[0]), num(k[1])]; }),
			accts: (a.account_auths || []).map(function (k) { return [String(k[0]), num(k[1])]; }) };
	}
	function total(au) { var s = 0; au.keys.concat(au.accts).forEach(function (x) { s += x[1]; }); return s; }
	function parseAccount(a) {
		var r = { name: a.name, memo: a.memo_key, recovery: a.recovery_account, created: day(a.created), ownerUpd: day(a.last_owner_update),
			acctUpd: day(a.last_account_update), proxy: a.proxy || '', json: a.json_metadata || '',
			withdrawRate: parseFloat(a.vesting_withdraw_rate) || 0, nextWithdraw: day(a.next_vesting_withdrawal), roles: {} };
		ROLES.forEach(function (k) { r.roles[k] = auth(a[k]); });
		return r;
	}
	/* when an account was last active by itself (posting, voting or changing its account) */
	function lastSeen(a) { if (!a) return 0; return Math.max(day(a.last_post), day(a.last_root_post), day(a.last_vote_time), day(a.last_account_update), day(a.created)); }

	/* status of an account that holds authority: known table first, then its own activity */
	function service(name, accObj, now) {
		var k = KNOWN[name], seen = lastSeen(accObj), idle = seen ? (now - seen) / DAY : null;
		if (k) return { name: name, label: k.n, what: k.what, st: k.st, note: k.note || '', src: k.src || '', seen: seen, known: true };
		var st = idle == null ? 'unknown' : idle > 365 ? 'idle' : 'active';
		return { name: name, label: '@' + name, what: '', st: st, note: '', src: '', seen: seen, known: false };
	}

	/* removing one account from an authority: refuse anything that would leave the role unable to sign */
	function removeFrom(au, who, isKey) {
		var list = isKey ? au.keys : au.accts, i = -1;
		list.forEach(function (x, j) { if (x[0] === who) i = j; });
		if (i < 0) return { ok: false, why: (isKey ? 'That key' : '@' + who) + ' is not in this authority any more.' };
		var keys = au.keys.slice(), accts = au.accts.slice();
		(isKey ? keys : accts).splice(i, 1);
		var left = 0; keys.concat(accts).forEach(function (x) { left += x[1]; });
		if (left < au.t) return { ok: false, why: 'Removing it would leave this authority with weight ' + left + ', below its threshold of ' + au.t + ', and the account could no longer sign with it.' };
		return { ok: true, auth: { weight_threshold: au.t, account_auths: accts.sort(byName), key_auths: keys.sort(byName) } };
	}
	function byName(a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }
	function chainAuth(a) { return { weight_threshold: num(a.weight_threshold), account_auths: (a.account_auths || []).map(function (x) { return [x[0], num(x[1])]; }), key_auths: (a.key_auths || []).map(function (x) { return [x[0], num(x[1])]; }) }; }
	/* the account_update op that drops @who from role (active / posting) of the raw chain account `acc`.
	   Needs the Active key. Owner can't be changed with the Active key, so it is refused here. */
	function removeOp(acc, role, who) {
		if (role !== 'active' && role !== 'posting') return { ok: false, why: 'Owner authority can only be changed with the Owner key. Do it in the Hive wallet (wallet.hive.blog > Permissions) or PeakD with your Owner key.' };
		var r = removeFrom(auth(acc[role]), who, false);
		if (!r.ok) return r;
		var op = { account: acc.name, memo_key: acc.memo_key, json_metadata: acc.json_metadata || '' };
		op[role] = r.auth;
		return { ok: true, op: ['account_update', op] };
	}

	/* account history filter (operation_filter_low / high) for the ops that matter for security */
	var OPS = { withdraw_vesting: 4, account_update: 10, account_witness_proxy: 13, set_withdraw_vesting_route: 20, request_account_recovery: 24,
		recover_account: 25, change_recovery_account: 26, transfer_from_savings: 33, decline_voting_rights: 36, account_update2: 43, recurrent_transfer: 49 };
	function opFilter(names) {
		var low = 0, high = 0;
		(names || Object.keys(OPS)).forEach(function (n) { var b = OPS[n]; if (b == null) return; if (b < 64) low += Math.pow(2, b); else high += Math.pow(2, b - 64); });
		return [low, high];
	}
	function short(k) { k = String(k || ''); return k.length > 16 ? k.slice(0, 9) + '…' + k.slice(-5) : k; }
	function authDiff(name, role, old, neu) {
		/* compares two authority objects; returns lines like "added @x", "removed key STM5..." */
		var out = [], o = auth(old), n = auth(neu);
		function names(l) { return l.map(function (x) { return x[0]; }); }
		var oa = names(o.accts), na = names(n.accts), ok = names(o.keys), nk = names(n.keys);
		na.forEach(function (x) { if (oa.indexOf(x) < 0) out.push('gave ' + role + ' authority to @' + x); });
		oa.forEach(function (x) { if (na.indexOf(x) < 0) out.push('removed @' + x + ' from ' + role); });
		if (nk.join() !== ok.join()) out.push('changed the ' + role + ' key' + (nk.length > 1 ? 's (now ' + nk.length + ' keys)' : ''));
		if (n.t !== o.t) out.push(role + ' threshold ' + o.t + ' → ' + n.t);
		return out;
	}
	/* plain-English line for one history entry [index, {op, timestamp, trx_id}] */
	function describe(h, account) {
		var e = h[1] || h, op = e.op || [], t = op[0], v = op[1] || {}, who = v.account || v.from || '';
		var s = '';
		if (t === 'account_update' || t === 'account_update2') {
			var parts = [];
			ROLES.forEach(function (r) { if (v[r]) parts.push(r); });
			if (v.memo_key) parts.push('memo key');
			s = parts.length ? 'Changed ' + parts.join(', ') : (t === 'account_update2' ? 'Updated profile' : 'Updated account');
			if (v.owner) s += ' (needs the Owner key)';
			ROLES.forEach(function (r) {
				if (!v[r]) return;
				var who = (v[r].account_auths || []).map(function (x) { return '@' + x[0]; });
				s += '. ' + r.charAt(0).toUpperCase() + r.slice(1) + ' apps now: ' + (who.length ? who.join(', ') : 'none');
			});
		} else if (t === 'change_recovery_account') s = 'Asked to change the recovery account to @' + v.new_recovery_account + ' (takes effect after 30 days)';
		else if (t === 'request_account_recovery') s = '@' + v.recovery_account + ' started a recovery of @' + v.account_to_recover;
		else if (t === 'recover_account') s = 'Account recovered: owner key replaced';
		else if (t === 'set_withdraw_vesting_route') s = 'Power-down route: ' + v.percent / 100 + '% to @' + v.to_account + (v.auto_vest ? ' (as HP)' : '');
		else if (t === 'withdraw_vesting') s = parseFloat(v.vesting_shares) > 0 ? 'Started a power down' : 'Stopped the power down';
		else if (t === 'account_witness_proxy') s = v.proxy ? 'Set witness proxy to @' + v.proxy : 'Removed witness proxy';
		else if (t === 'transfer_from_savings') s = 'Withdrew ' + v.amount + ' from savings to @' + v.to;
		else if (t === 'decline_voting_rights') s = v.decline ? 'Asked to give up voting rights forever' : 'Cancelled giving up voting rights';
		else if (t === 'recurrent_transfer') s = 'Recurring transfer ' + v.amount + ' to @' + v.to + ' every ' + v.recurrence + ' h';
		else s = t;
		return { t: day(e.timestamp), type: t, text: s, trx: e.trx_id || '', by: who, noise: s === 'Updated profile' };
	}

	/* the risk list. d = {acc (raw), now, svc: {name: raw account}, refs: {key: [accounts]}, history: [...], routes, recReq, ownerHist, rec: [...], savings: [...] } */
	function analyze(d) {
		var now = d.now || Date.now(), a = parseAccount(d.acc), out = [];
		function add(lvl, title, text, act) { out.push({ lvl: lvl, title: title, text: text, act: act || null }); }
		var svc = d.svc || {};

		/* 1. accounts that can sign for this one */
		ROLES.forEach(function (role) {
			var au = a.roles[role];
			au.accts.forEach(function (x) {
				var who = x[0], s = service(who, svc[who], now), full = x[1] >= au.t, can = full ? 'can sign' : 'can help sign (weight ' + x[1] + ' of ' + au.t + ')';
				var act = role === 'owner' ? { type: 'owner', role: role, who: who } : { type: 'remove', role: role, who: who };
				var seen = s.seen ? ' Last seen on chain: ' + new Date(s.seen).toISOString().slice(0, 10) + '.' : '';
				if (s.st === 'closed' || s.st === 'gone') {
					add(role === 'posting' ? 'med' : 'high', '@' + who + ' (' + s.label + ') ' + can + ' ' + role.toUpperCase() + ' transactions, but it is ' + (s.st === 'closed' ? 'closed' : 'no longer used') + '.',
						(s.note ? s.note + ' ' : '') + 'Whoever controls @' + who + ' (or steals its keys) ' + (role === 'posting' ? 'can still post and vote as you.' : 'can still move your funds.') + ' Remove it.', act);
				} else if (role !== 'posting') {
					add('high', '@' + who + (s.known ? ' (' + s.label + ')' : '') + ' ' + can + ' ' + role.toUpperCase() + ' transactions for you.',
						(role === 'owner' ? 'It can take over the whole account. ' : 'It can send and trade your funds. ') + (s.st === 'idle' ? 'This account has not been active for over a year.' + seen + ' ' : '') +
						'Remove it unless you still use this service and trust it with your wallet.', act);
				} else if (s.st === 'idle') {
					add('med', '@' + who + ' can post and vote as you, and has not been active for over a year.', 'If you no longer use it, remove it.' + seen, act);
				} else if (!s.known) {
					add('low', '@' + who + ' can post and vote as you.', 'Not a service we know. If you do not recognise it, remove it.' + seen, act);
				} else {
					add('ok', s.label + ' (@' + who + ') can post for you.', (s.what ? s.label + ': ' + s.what + '. ' : '') + 'Fine if you use it; remove it if you stopped.', act);
				}
			});
		});

		/* 2. keys */
		var o = a.roles.owner, ac = a.roles.active, p = a.roles.posting;
		ROLES.forEach(function (role) {
			var au = a.roles[role];
			if (total(au) < au.t) add('high', 'Your ' + role + ' authority cannot sign any more.', 'Its weights add up to ' + total(au) + ', below the threshold of ' + au.t + '.');
			if (au.keys.length > 1) add(role === 'posting' ? 'med' : 'high', 'Your ' + role.toUpperCase() + ' authority has ' + au.keys.length + ' keys.',
				'Most accounts have one key per role. An extra key could belong to someone else: if you did not add it on purpose, change your keys in the Hive wallet (wallet.hive.blog > Permissions) with your Owner key or master password.');
			if (au.t > 1 || (au.keys.length + au.accts.length > 1 && au.t > 1)) add('info', 'Your ' + role + ' authority is multi-signature (threshold ' + au.t + ').', 'Several keys / accounts must sign together.');
		});
		function sameKeys(x, y) { return x.keys.length && x.keys.some(function (k) { return y.keys.some(function (j) { return j[0] === k[0]; }); }); }
		if (sameKeys(o, ac) || sameKeys(o, p)) add('high', 'Your Owner key is also used as ' + (sameKeys(o, ac) ? 'Active' : 'Posting') + ' key.', 'The Owner key should be kept offline and only used to change keys. Any app you give that key to could take the account. Change your keys.');
		else if (sameKeys(ac, p)) add('med', 'Your Active and Posting keys are the same.', 'An app that only needed to post now also has your wallet. Change your keys so each role has its own.');
		if (a.memo && [o, ac, p].some(function (r) { return r.keys.some(function (k) { return k[0] === a.memo; }); }))
			add('high', 'Your memo key is the same as one of your signing keys.', 'Memo keys are often pasted into sites to read encrypted memos. Change your keys.');
		var refs = d.refs || {};
		Object.keys(refs).forEach(function (k) {
			var others = (refs[k] || []).filter(function (n) { return n !== a.name; });
			if (!others.length) return;
			var roles = ROLES.filter(function (r) { return a.roles[r].keys.some(function (x) { return x[0] === k; }); });
			add(roles.indexOf('posting') >= 0 && roles.length === 1 ? 'low' : 'med', 'Your ' + (roles.join(' / ') || 'memo') + ' key also controls ' + others.map(function (n) { return '@' + n; }).join(', ') + '.',
				'If these are your own accounts that is fine. If not, someone else has the same key, and you should change yours.');
		});

		/* 3. recovery */
		if (!a.recovery) add('med', 'No recovery account.', 'If your Owner key is stolen nobody can help you recover the account.');
		else {
			var rs = service(a.recovery, svc[a.recovery], now);
			if (rs.st === 'closed' || rs.st === 'gone' || rs.st === 'idle') add('med', 'Your recovery account @' + a.recovery + ' looks ' + (rs.st === 'idle' ? 'inactive' : 'closed') + '.',
				'If your account is stolen, it is the only account that can help you get it back within 30 days. Change it to someone you trust who is active (change_recovery_account takes 30 days to start).');
			else add('ok', 'Recovery account: @' + a.recovery + '.', 'Make sure they will answer if you need to recover your account.');
		}
		(d.recReq || []).forEach(function (r) {
			add('high', 'A change of your recovery account to @' + r.recovery_account + ' is waiting (from ' + String(r.effective_on).slice(0, 10) + ').',
				'Hackers do this so you cannot recover the account. If you did not ask for it, change the recovery account back to the old one now with your Owner key: that cancels it.');
		});
		(d.ownerHist || []).forEach(function (h) {
			add('high', 'Your Owner key was changed on ' + String(h.last_valid_time).slice(0, 10) + '.', 'If you did not do this, ask your recovery account @' + a.recovery + ' to recover the account now: it only works within 30 days of the change.');
		});
		if (a.ownerUpd && now - a.ownerUpd < 30 * DAY && !(d.ownerHist || []).length)
			add('med', 'Your Owner key was changed ' + Math.round((now - a.ownerUpd) / DAY) + ' days ago.', 'If that was not you, contact your recovery account now.');

		/* 4. money that is leaving */
		(d.routes || []).forEach(function (r) {
			add('high', 'Power-down route: ' + r.percent / 100 + '% of every power-down goes to @' + r.to_account + '.', 'Hackers set this up to drain an account slowly. If you did not, remove it (set the route to 0%) with your Active key.');
		});
		if (a.withdrawRate > 0) add('med', 'A power down is running (' + a.withdrawRate.toFixed(3) + ' VESTS a week).', 'If you did not start it, stop it with your Active key and change your keys.');
		(d.savings || []).forEach(function (s) { add('med', 'Savings withdrawal of ' + s.amount + ' to @' + s.to + ' completes ' + String(s.complete).slice(0, 10) + '.', 'Savings take 3 days to release. If it was not you, cancel it and change your keys.'); });
		(d.rec || []).forEach(function (r) {
			var amt = typeof r.amount === 'object' ? (num(r.amount.amount) / Math.pow(10, r.amount.precision || 3)).toFixed(3) + (r.amount.nai === '@@000000013' ? ' HBD' : ' HIVE') : r.amount;
			add('info', 'Recurring transfer: ' + amt + ' to @' + r.to + ' every ' + r.recurrence + ' hours (' + r.remaining_executions + ' left).', 'Fine if you set it up (for example a subscription). Cancel it if you did not.');
		});
		if (a.proxy) add('info', 'Witness votes proxied to @' + a.proxy + '.', 'They vote for witnesses for you.');

		if (!out.some(function (f) { return f.lvl === 'high' || f.lvl === 'med'; })) add('ok', 'No warning signs found.', 'No closed services, no strange keys, no waiting recovery changes, no power-down routes.');
		var ORDER = { high: 0, med: 1, low: 2, info: 3, ok: 4 };
		out.sort(function (x, y) { return ORDER[x.lvl] - ORDER[y.lvl]; });
		return out;
	}
	function score(findings) {
		var h = 0, m = 0; findings.forEach(function (f) { if (f.lvl === 'high') h++; else if (f.lvl === 'med') m++; });
		return { high: h, med: m, word: h ? 'Act now' : m ? 'Worth a look' : 'Looks good', lvl: h ? 'high' : m ? 'med' : 'ok' };
	}
	/* all accounts named anywhere in the account (to fetch their status in one call) */
	function namesToFetch(acc) {
		var s = {}; ROLES.forEach(function (r) { (acc[r] && acc[r].account_auths || []).forEach(function (x) { s[x[0]] = 1; }); });
		if (acc.recovery_account) s[acc.recovery_account] = 1;
		return Object.keys(s);
	}
	function allKeys(acc) {
		var s = {}; ROLES.forEach(function (r) { (acc[r] && acc[r].key_auths || []).forEach(function (x) { s[x[0]] = 1; }); });
		if (acc.memo_key) s[acc.memo_key] = 1;
		return Object.keys(s).filter(function (k) { return /^STM[1-9A-HJ-NP-Za-km-z]{45,55}$/.test(k); });
	}

	var api = { KNOWN: KNOWN, ROLES: ROLES, ROLE_WHAT: ROLE_WHAT, OPS: OPS, parseInput: parseInput, validName: validName, parseAccount: parseAccount,
		lastSeen: lastSeen, service: service, removeFrom: removeFrom, removeOp: removeOp, opFilter: opFilter, describe: describe, authDiff: authDiff,
		analyze: analyze, score: score, namesToFetch: namesToFetch, allKeys: allKeys, short: short, day: day, chainAuth: chainAuth };
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	root.MESHiveSec = api;
})(typeof window !== 'undefined' ? window : globalThis);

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
