/* MESPS: pure logic of MES Password Strength (mes.fm/password-strength). Browser and node (tests: node tool_apps_src/password-strength-tests.js).
   Works on top of MESPw (tool_apps_src/password-check/lib.js: patterns, words, passphrase maker), which the build puts in front (lib_from).
   Every size is kept as log10, so a 100-character password does not overflow. */
(function (root) {
	'use strict';
	var P = root.MESPw || (typeof require !== 'undefined' ? require('../password-check/lib.js') : null), S = {};
	var L2 = Math.log(2) / Math.LN10;
	function lg(x) { return Math.log(x) / Math.LN10; }
	/* log10(10^a + 10^b) */
	function addLg(a, b) { var m = Math.max(a, b), d = Math.min(a, b) - m; return m + lg(1 + Math.pow(10, d)); }

	/* ---------- hashing speeds: one NVIDIA RTX 5090, Hashcat v6.2.6-851, list published 10 February 2025 by Chick3nman ----------
	   m = measured (the speed line of the list), c = calculated from a measured line (the work grows in step with the rounds). */
	S.SOURCE = { name: 'Hashcat benchmark on one NVIDIA RTX 5090, by Chick3nman', date: '10 February 2025', url: 'https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c' };
	S.HASHES = [
		{ id: 'ntlm', name: 'NTLM', rate: 340.1e9, how: 'm', q: 'bad', where: 'Windows account passwords' },
		{ id: 'md5', name: 'MD5', rate: 220.6e9, how: 'm', q: 'bad', where: 'Old websites and forums' },
		{ id: 'sha256', name: 'SHA-256, one round', rate: 28353.3e6, how: 'm', q: 'bad', where: 'Websites that picked a fast hash' },
		{ id: 'wpa', name: 'WPA2 (4,096 rounds)', rate: 3409.1e3, how: 'm', q: 'mid', where: 'Wi-Fi passwords' },
		{ id: 'bcrypt5', name: 'bcrypt, cost 5', rate: 304.8e3, how: 'm', q: 'mid', where: 'The low setting used in speed tests' },
		{ id: 'pbkdf2', name: 'PBKDF2-SHA-256, 600,000 rounds', rate: 11157.2e3 * 999 / 600000, how: 'c', q: 'good', where: 'Some password managers', from: 'measured 11,157,200 a second at 999 rounds' },
		{ id: 'scrypt', name: 'scrypt (N = 16,384)', rate: 7760, how: 'm', q: 'good', where: 'Websites that store passwords well' },
		{ id: 'bcrypt12', name: 'bcrypt, cost 12', rate: 304.8e3 / 128, how: 'c', q: 'good', where: 'Websites that store passwords well', from: 'measured 304,800 a second at cost 5; every step doubles the work' }
	];
	S.hash = function (id) { return S.HASHES.filter(function (h) { return h.id === id; })[0] || S.HASHES[1]; };

	/* ---------- attackers. online ones do not depend on the hash ---------- */
	S.ONLINE_LIMIT = 100;   /* NIST SP 800-63B: no more than 100 wrong tries in a row, then that login is switched off */
	S.attackers = function (hashId, cards) {
		var r = S.hash(hashId).rate; cards = Math.max(1, cards || 1000);
		return [
			{ id: 'locked', icon: '🔒', name: 'Guessing at a careful login page', sub: 'locked after 100 wrong guesses', limit: S.ONLINE_LIMIT, rate: 10 },
			{ id: 'online', icon: '🌐', name: 'Guessing at a careless login page', sub: '10 guesses a second, no limit', rate: 10 },
			{ id: 'gpu', icon: '🖥️', name: 'One graphics card with a stolen list', sub: S.big(r) + ' guesses a second', rate: r },
			{ id: 'cluster', icon: '🏭', name: S.num(cards) + ' graphics cards together', sub: S.big(r * cards) + ' guesses a second', rate: r * cards }
		];
	};

	/* ---------- how many guesses ---------- */
	/* famous examples from articles about passwords: in every list by now */
	var FAMOUS = ['correcthorsebatterystaple', 'tr0ub4dor&3', 'troub4dor&3', 'hunter2', 'monkey123', 'ncc1701', 'd0g.....................'];
	function flat(s) { return s.toLowerCase().replace(/[\s_.\-]+/g, ''); }
	/* n words of the maker's own list with the same mark between them: 1,296 per word, not more */
	function listWords(pw) {
		var m = /^([A-Za-z]+)(?:([\s\-_.,])[A-Za-z]+)+$/.exec(pw); if (!m) return 0;
		var a = pw.split(m[2]); if (a.length < 2) return 0;
		return a.every(function (w) { return P.WORDS.indexOf(w.toLowerCase()) >= 0; }) ? a.length : 0;
	}
	/* brute force, on average: every shorter length first, then half of this length */
	S.bruteLg = function (n, pool) {
		if (!(n > 0)) return 0; var full = n * lg(pool);
		var shorter = n > 1 ? (n - 1) * lg(pool) + lg(pool / Math.max(pool - 1, 1)) : -Infinity;
		return Math.max(0, addLg(full + lg(0.5), shorter));
	};
	S.MAX = 128;
	/* names, pets and places people build passwords from (a short own list on top of MESPw's words) */
	var NAMES = {}; ('max bella luna charlie lucy cooper bailey rocky buddy molly daisy sadie milo leo oscar simba nala coco rex toby ' +
		'alex anna ben emma jack jake james jane jess john kate kevin laura lily linda liam lisa lucas maria mark mary mia mike noah nina olivia paul peter ryan sam sara sarah sophie steve tim tom will zoe ' +
		'toronto london paris berlin madrid rome york boston chicago dallas texas canada mexico india china japan sydney vancouver dublin lagos cairo brazil spain france italy ' +
		'january february march april may june july august september october november december monday friday sunday arsenal liverpool chelsea lakers yankees barcelona').split(' ').forEach(function (w) { NAMES[w] = 1000; });
	function oddCase(t) { return !(t === t.toLowerCase() || t === t.toUpperCase() || /^[^a-z]?[A-Z][^A-Z]*$/.test(t)); }
	function matches(pw, depth) {
		var out = [], low = pw.toLowerCase(), n = pw.length, i, j;
		P.matches(pw).forEach(function (m) {
			var l = lg(Math.max(1, m.g)), len = m.j - m.i;
			/* "looks like a word" guesses (30,000) on what is really a random mix are left out */
			if ((m.kind === 'word' || m.kind === 'leet') && m.g >= 3e4 && (oddCase(m.token) || (m.kind === 'leet' && (len < 5 || len > 8)))) return;
			if ((m.kind === 'word' || m.kind === 'leet') && m.g >= 3e4 && len > 8) l += (len - 8) / 2;   /* long ones are often two words in one */
			if (m.kind === 'repeat') {
				var r = /^(.+?)\1+$/.exec(m.token); if (!r) return;
				l = (r[1].length > 1 && depth < 1 ? smartLg(r[1], depth + 1).lg : r[1].length * lg(P.poolOf(r[1]))) + lg(len / r[1].length);
			}
			out.push({ i: m.i, j: m.j, l: l, kind: m.kind, token: m.token });
		});
		for (i = 0; i < n; i++) for (j = i + 3; j <= n && j - i <= 9; j++) if (NAMES[low.slice(i, j)]) {
			var t = pw.slice(i, j); if (!oddCase(t)) out.push({ i: i, j: j, l: 3 + (t === t.toLowerCase() ? 0 : L2), kind: 'name', token: t });
		}
		return out;
	}
	/* The cheapest way to read the password: patterns, with random stretches in between. A random stretch of 3 or more costs the whole
	   character set per character, a single mark or digit beside a word only its own kind, and the same mark again next to nothing. */
	function smartLg(pw, depth) {
		var n = pw.length, ms = matches(pw, depth), pool = lg(P.poolOf(pw)), best = [{ l: 0, p: null, m: null }], j, i, ends = [], seps = {};
		if (!n) return { lg: 0, seq: [] };
		for (i = 0; i < n; i++) if (/[^A-Za-z0-9]/.test(pw[i])) seps[pw[i]] = (seps[pw[i]] || 0) + 1;
		ms.forEach(function (m) { (ends[m.j] = ends[m.j] || []).push(m); });
		function kindSize(c) { return /[0-9]/.test(c) ? 1 : /[A-Za-z]/.test(c) ? lg(26) : lg(33); }
		function brute(a, b) {
			var len = b - a, c = 0, k; if (len >= 3) return len * pool;
			for (k = a; k < b; k++) c += len === 1 && a > 0 && seps[pw[k]] > 1 && pw.indexOf(pw[k]) < k ? L2 : Math.min(pool, kindSize(pw[k]));
			return c;
		}
		for (j = 1; j <= n; j++) {
			var c = null;
			for (i = 0; i < j; i++) if (!best[i].m || best[i].m.kind !== 'brute') { var t = best[i].l + brute(i, j); if (!c || t < c.l - 1e-9) c = { l: t, p: i, m: { i: i, j: j, kind: 'brute', token: pw.slice(i, j) } }; }
			(ends[j] || []).forEach(function (m) { var t = best[m.i].l + m.l; if (!c || t < c.l + 1e-9) c = { l: t, p: m.i, m: m }; });
			best[j] = c;
		}
		var seq = [], at = n; while (at > 0) { seq.unshift(best[at].m); at = best[at].p; }
		return { lg: Math.max(0, best[n].l), seq: seq };
	}
	S.smart = function (pw) {
		var e = smartLg(pw, 0), l = e.lg, why = '', low = pw.toLowerCase();
		if (FAMOUS.indexOf(low) >= 0 || FAMOUS.indexOf(flat(pw)) >= 0) { l = Math.min(l, 4); why = 'famous'; }
		var n = listWords(pw); if (n) { var c = n * lg(1296) + L2 * (/[A-Z]/.test(pw) ? 1 : 0); if (c <= l + 1) why = 'list'; l = Math.min(l, c); }
		return { lg: l, seq: e.seq, why: why };
	};
	/* pw = the password, o.known = array of true / false per character (the attacker knows it and its place),
	   o.exactLg = log10 of the number of equally likely results when the page made it itself (exact, not an estimate) */
	S.analyze = function (pw, o) {
		o = o || {}; pw = String(pw).slice(0, S.MAX); var n = pw.length, pool = P.poolOf(pw);
		if (!n) return { n: 0, pool: 0, brute: 0, smart: 0, part: null, bits: 0, seq: [], kinds: {}, score: -1 };
		var brute = S.bruteLg(n, pool), sm = S.smart(pw), smart = Math.min(sm.lg, brute), exact = false;
		if (o.exactLg != null) { smart = Math.max(0, Math.min(o.exactLg + lg(0.5), brute)); exact = true; }
		var part = null, k = o.known || [], left = 0, i;
		for (i = 0; i < n; i++) if (!k[i]) left++;
		if (left < n) {
			/* the unknown runs, each on its own; never more than guessing the whole */
			var sum = 0, run = '';
			for (i = 0; i <= n; i++) { if (i < n && !k[i]) run += pw[i]; else if (run) { sum += Math.min(smartLg(run, 0).lg, run.length * lg(pool)); run = ''; } }
			var bl = left ? left * lg(pool) + lg(0.5) : 0;
			part = { left: left, known: n - left, lg: Math.max(0, Math.min(smart, sum, left ? Math.max(bl, 0) : 0)) };
		}
		var kinds = {}; sm.seq.forEach(function (s) { kinds[s.kind] = 1; });
		return { n: n, pool: pool, brute: brute, smart: smart, exact: exact, part: part, bits: smart / L2, bruteBits: n * lg(pool) / L2, seq: sm.seq, kinds: kinds, why: exact ? 'exact' : sm.why, score: S.score(smart) };
	};
	/* 13: gone in a minute from a careless site, one card; 18: weeks to months; 22: more than a year for 1,000 cards (all at MD5 speed, the worst case) */
	S.score = function (l) { return l < 8 ? 0 : l < 13 ? 1 : l < 18 ? 2 : l < 22 ? 3 : 4; };
	S.WORDS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

	/* ---------- time ---------- */
	/* log10 of the seconds; null = never (the login is locked first) */
	S.secLg = function (guessLg, a) { if (a.limit && guessLg > lg(a.limit)) return null; return guessLg - lg(a.rate); };
	var YEAR = 31557600, UNI = 13.8e9;
	S.num = function (n) { return Number(n).toLocaleString('en-US'); };
	S.big = function (x) {
		if (x < 1) return x.toFixed(1); if (x < 1e6) return S.num(Math.round(x));
		var u = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
		for (var i = 0; i < u.length; i++) if (x >= u[i][0]) { var v = x / u[i][0]; if (v >= 1000 && i === 0) break; return (v < 10 ? +v.toFixed(1) : Math.round(v)) + ' ' + u[i][1]; }
		return '10' + sup(Math.floor(lg(x)));
	};
	/* a number given as log10, in words */
	S.bigLg = function (l) { return l < 21 ? S.big(Math.pow(10, l)) : '10' + sup(Math.round(l)); };
	function sup(n) { return String(n).replace(/\d/g, function (d) { return '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]; }); }
	function pl(v, w) { v = Math.max(1, Math.round(v)); return S.num(v) + ' ' + w + (v === 1 ? '' : 's'); }
	S.timeText = function (l) {
		if (l === null) return 'Locked out first';
		if (l < 0) return 'Less than a second';
		var s = l < 300 ? Math.pow(10, l) : Infinity;
		if (s < 59.5) return pl(s, 'second'); if (s < 3570) return pl(s / 60, 'minute'); if (s < 84600) return pl(s / 3600, 'hour');
		if (s < 86400 * 30) return pl(s / 86400, 'day'); if (s < YEAR * 0.96) return pl(Math.min(11, s / (YEAR / 12)), 'month');
		var y = l - lg(YEAR);
		if (y < 3) return pl(Math.pow(10, y), 'year');
		if (y < 6) return S.num(+Math.pow(10, y).toPrecision(2)) + ' years';
		if (y < 18) return S.big(Math.pow(10, y)) + ' years';
		return '10' + sup(Math.round(y)) + ' years';
	};
	S.sevOf = function (l) { if (l === null) return 4; var y = l - lg(YEAR); return l < lg(3600) ? 0 : l < lg(86400 * 30) ? 1 : y < 1 ? 2 : y < 3 ? 3 : 4; };
	/* 0..1 on the chart: from 1 second to the age of the universe */
	S.LMAX = lg(UNI * YEAR);
	S.barPos = function (l) { return l === null ? 1 : Math.max(0.012, Math.min(1, l / S.LMAX)); };
	S.TICKS = [[0, '1 second'], [lg(YEAR), '1 year'], [lg(YEAR * 1000), '1,000 years'], [S.LMAX, 'age of the universe']];

	/* ---------- quantum: Grover needs about (pi / 4) * square root of N steps, one after another ---------- */
	S.grover = function (bits, stepsPerSec) { var steps = bits / 2 * L2 + lg(Math.PI / 4); return { bits: bits / 2, stepsLg: steps, secLg: steps - lg(stepsPerSec || 1e6) }; };

	/* ---------- length table ---------- */
	S.SETS = [{ id: 'd', name: 'Numbers', pool: 10 }, { id: 'l', name: 'Small letters', pool: 26 }, { id: 'lu', name: 'Small + capital', pool: 52 }, { id: 'lud', name: '+ numbers', pool: 62 }, { id: 'all', name: '+ symbols', pool: 95 }];
	S.LENGTHS = [4, 6, 8, 10, 12, 14, 16, 18, 20];
	S.cell = function (n, pool, rate) { return S.bruteLg(n, pool) - lg(rate); };

	/* ---------- maker of random characters: rnd(n) = a fair whole number 0..n-1 ---------- */
	S.CH = { l: 'abcdefghijklmnopqrstuvwxyz', u: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', d: '0123456789', s: '!#$%&*+-=?@^_~' };
	S.alphabet = function (o) {
		var a = (o.l ? S.CH.l : '') + (o.u ? S.CH.u : '') + (o.d ? S.CH.d : '') + (o.s ? S.CH.s : '');
		if (o.clear) a = a.replace(/[Il1O0o]/g, '');
		return a || S.CH.l;
	};
	S.randomPw = function (o, rnd) {
		rnd = rnd || P.cryptoRandom; var a = S.alphabet(o), n = Math.max(4, Math.min(64, o.length || 16)), s = '';
		for (var i = 0; i < n; i++) s += a[rnd(a.length)];
		return { pw: s, lg: n * lg(a.length), bits: n * Math.log2(a.length) };
	};
	S.passphrase = function (o, rnd) { var pw = P.passphrase(o, rnd), b = P.passphraseBits(o); return { pw: pw, bits: b, lg: b * L2 }; };

	/* ---------- examples (all made up or taken from public lists of common passwords; none is anyone's real one) ---------- */
	S.EXAMPLES = [
		['Common', '123456', 'At the top of almost every list of common passwords.'],
		['Common', 'password', 'A word everyone thinks of first.'],
		['Common', 'iloveyou', 'A short phrase that very many people use.'],
		['Common', 'qwerty123', 'A row of keys plus 123.'],
		['Common', '1q2w3e4r', 'Looks random, but it is a path over the keyboard.'],
		['Tricks', 'P@ssw0rd', '@ for a and 0 for o: guessing programs do those swaps by themselves.'],
		['Tricks', 'P@ssw0rd123!', 'Twelve characters of four kinds, and still a common word with a common ending.'],
		['Tricks', 'Dr@g0n2024', 'Word, swaps and a year.'],
		['Tricks', 'Summer2026!', 'Season, year, exclamation mark: what people pick when they must change it often.'],
		['Tricks', 'aaaaaaaaaaaa', 'Long, but one key held down.'],
		['Tricks', 'abcabcabcabc', 'A short piece repeated.'],
		['Personal', 'charlie2015', 'A name and a year of birth.'],
		['Personal', '14071989', 'A date of birth: about 50,000 dates to try.'],
		['Personal', 'Bella&Max', 'Two pet names. Often on social media.'],
		['Personal', 'Toronto1998', 'A home town and a year.'],
		['Short', '4829', 'A four-number PIN: 10,000 possible. Fine only where a phone locks after a few tries.'],
		['Short', 'x7#Kq', 'Truly random, but too short.'],
		['Short', 'kV9$mQ2z', 'Eight random characters: too few when the list is stolen from a careless site.'],
		['Good', 'gT7vQ2mXp9Lw', 'Twelve random letters and numbers.'],
		['Good', 'w#8Lr!pZ3vNq@5Yd', 'Sixteen random characters: made for a password manager.'],
		['Good', 'acorn-lunar-tulip', 'Three random words: easy to remember, too short for something important.'],
		['Good', 'royal-jelly-tulip-acorn-mango', 'Five random words: fine where the site stores it well.'],
		['Good', 'oasis-mango-crisp-sixth-dwarf-lunar-royal', 'Seven random words: strong, and you can still learn it.'],
		['Famous', 'correct horse battery staple', 'The well-known example from a comic. Good idea, but this one is in every list now.'],
		['Famous', 'Tr0ub4dor&3', 'The bad example from the same comic.']
	];

	if (typeof module !== 'undefined' && module.exports) module.exports = S;
	root.MESPS = S;
})(typeof self !== 'undefined' ? self : this);
