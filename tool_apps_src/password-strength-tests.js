// node tool_apps_src/password-strength-tests.js -- the estimator of mes.fm/password-strength (tool_apps_src/password-strength/lib.js)
var S = require('./password-strength/lib.js'), P = require('./password-check/lib.js'), fs = require('fs'), path = require('path');
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL ' + m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + ': ' + a + ' vs ' + b); }
function A(p, o) { return S.analyze(p, o); }
var L = Math.log10;

/* brute force = the real average, counted by hand for small cases */
near(S.bruteLg(1, 10), L(5), 1e-9, '1 digit: 5 on average');
near(S.bruteLg(4, 10), L(10 + 100 + 1000 + 5000), 1e-3, '4 digits: all shorter ones, then half');
near(S.bruteLg(8, 95), 8 * L(95) + L(0.5), 0.02, '8 of 95');
ok(isFinite(S.bruteLg(128, 95)) && S.bruteLg(128, 95) > 250, 'long passwords do not overflow');
near(A('kV9$mQ2z').smart, S.bruteLg(8, 95), 0.4, 'random characters are not marked down');
near(A('gT7vQ2mXp9Lw').smart, S.bruteLg(12, 62), 0.4, 'random letters and numbers');

/* weak ones */
['123456', 'password', 'iloveyou', 'qwerty123', 'P@ssw0rd', 'aaaaaaaaaaaa', 'abcabcabcabc', '1q2w3e4r', '14071989', 'charlie2015', 'Dr@g0n2024', 'Toronto1998', 'Summer2026!', 'correct horse battery staple', 'Tr0ub4dor&3', 'P@ssw0rd123!']
	.forEach(function (p) { ok(A(p).score === 0, p + ' is very weak: ' + A(p).smart); });
ok(A('P@ssw0rd').smart > A('password').smart, 'swaps cost a little more'); ok(A('P@ssw0rd').smart < 5, 'but not much');
ok(A('Bella&Max').score <= 1, 'two pet names'); ok(A('abcabcabcabc').kinds.repeat, 'seen as a repeat'); ok(A('charlie2015').kinds.year, 'year seen');

ok(A('Zebra7marker!Q').score === 1 && A('Zebra7marker!Q').seq.length > 3, 'a digit between two words is not a letter swap: ' + A('Zebra7marker!Q').smart);

/* word phrases: 1,296 per word, never more, whatever the mark or the capitals */
['-', ' ', '.', '_'].forEach(function (sp) { var w = ['royal', 'jelly', 'tulip', 'acorn', 'mango']; ok(w.every(function (x) { return P.WORDS.indexOf(x) >= 0; }), 'in the list'); near(A(w.join(sp)).smart, 5 * L(1296), 0.01, '5 words with "' + sp + '"'); });
near(A('Royal-Jelly-Tulip').smart, 3 * L(1296) + L(2), 0.01, 'capitals: twice as many');
S.EXAMPLES.forEach(function (e) { if (/^[a-z]+(-[a-z]+)+$/.test(e[1])) e[1].split('-').forEach(function (w) { ok(P.WORDS.indexOf(w) >= 0, 'example word from the list: ' + w); }); });
ok(A('oasis-mango-crisp-sixth-dwarf-lunar-royal').score === 3 && A('acorn-lunar-tulip').score === 1, 'seven words strong, three weak');

/* never negative, never above brute force, deterministic, in every example and in junk */
S.EXAMPLES.map(function (e) { return e[1]; }).concat(['a', ' ', '🔑🔑', 'pässwörd', '\\"<b>', 'x'.repeat(500)]).forEach(function (p) {
	var a = A(p), b = A(p); ok(a.smart >= 0 && a.smart <= a.brute + 1e-9 && a.smart === b.smart, 'range ' + p.slice(0, 20));
	ok(a.seq.map(function (s) { return s.token; }).join('') === p.slice(0, 128), 'the pieces make up the password: ' + p.slice(0, 20));
});
ok(A('').score === -1, 'empty'); var t0 = Date.now(); A('thequickbrown'.repeat(10)); A('aZ9'.repeat(43)); ok(Date.now() - t0 < 400, 'fast enough while typing: ' + (Date.now() - t0) + ' ms');

/* part known */
function known(p, a, b) { return p.split('').map(function (_, i) { return i >= a && i < b; }); }
var rp = 'w#8Lr!pZ3vNq@5Yd', half = A(rp, { known: known(rp, 0, 8) });
ok(half.part.left === 8 && half.part.known === 8, 'counts'); near(half.part.lg, S.bruteLg(8, 95), 0.6, 'half of 16 random = 8 random');
ok(A(rp, { known: known(rp, 0, 16) }).part.lg === 0, 'all known'); ok(A(rp, { known: [] }).part === null, 'none known');
S.EXAMPLES.forEach(function (e) { for (var k = 1; k <= e[1].length; k++) { var r = A(e[1], { known: known(e[1], 0, k) }); ok(r.part.lg <= r.smart + 1e-9, 'knowing more never makes it harder: ' + e[1] + ' ' + k); } });

/* attackers and speeds */
near(S.hash('pbkdf2').rate, 18576.7, 0.1, 'PBKDF2 scaled to 600,000 rounds'); near(S.hash('bcrypt12').rate, 2381.25, 0.01, 'bcrypt 12 = cost 5 / 128');
var at = S.attackers('md5', 1000); ok(at[3].rate === 1000 * at[2].rate, 'cluster = cards x one card');
ok(S.secLg(3, at[0]) === null && S.secLg(1, at[0]) === 0, 'lock after 100'); near(S.secLg(L(220.6e9), at[2]), 0, 1e-9, 'one second of MD5');
ok(S.HASHES.every(function (h) { return h.how === 'm' || h.from; }), 'every calculated speed says from what');
for (var i = 1; i < S.HASHES.length; i++) ok(S.HASHES[i].rate <= S.HASHES[i - 1].rate || S.HASHES[i].id === 'bcrypt12' || S.HASHES[i].id === 'scrypt', 'fastest first');

/* words for times */
[[null, 'Locked out first'], [-2, 'Less than a second'], [0, '1 second'], [L(120), '2 minutes'], [L(7200), '2 hours'], [L(86400 * 3), '3 days'], [L(31557600), '1 year'], [L(31557600 * 5e6), '5 million years'], [L(31557600) + 23, '10²³ years'], [400, '10³⁹³ years']]
	.forEach(function (c) { ok(S.timeText(c[0]) === c[1], 'time ' + c[0] + ': ' + S.timeText(c[0])); });
for (i = -1; i < 40; i += 0.01) if (/undefined|NaN|Infinity|e\+/.test(S.timeText(i) + S.bigLg(i))) { ok(false, 'text at ' + i); break; }
ok(S.barPos(null) === 1 && S.barPos(-5) > 0 && S.barPos(99) === 1, 'bars stay on the chart');

/* quantum */
ok(S.grover(128, 1e6).bits === 64, 'half the bits'); near(S.grover(40, 1e6).stepsLg, L(Math.PI / 4 * Math.pow(2, 20)), 1e-9, 'pi/4 square root');

/* the maker: fair, right length, right characters, exact sizes */
var c = 0; function seqRnd(m) { c = (c * 1103515245 + 12345) % 2147483648; return Math.floor(c / 2147483648 * m); }
var g = S.randomPw({ l: 1, u: 1, d: 1, s: 1, length: 20 }, seqRnd); ok(g.pw.length === 20, 'length'); near(g.lg, 20 * L(76), 1e-9, '76 characters');
ok(!/[Il1O0o]/.test(S.alphabet({ l: 1, u: 1, d: 1, clear: 1 })), 'no look-alikes'); ok(S.alphabet({}).length === 26, 'never empty');
var seen = {}; for (i = 0; i < 3000; i++) S.randomPw({ d: 1, length: 4 }).pw.split('').forEach(function (d) { seen[d] = (seen[d] || 0) + 1; });
ok(Object.keys(seen).length === 10 && Object.keys(seen).every(function (d) { return seen[d] > 1000 && seen[d] < 1400; }), 'real random digits are even: ' + JSON.stringify(seen));
var pp = S.passphrase({ words: 7, sep: '-' }); ok(pp.pw.split('-').length === 7, 'seven words'); near(pp.bits, 7 * Math.log2(1296), 1e-9, 'bits');
near(A(pp.pw, { exactLg: pp.lg }).smart, pp.lg - L(2), 1e-9, 'made here: exact, half on average');

/* the page promises that nothing typed is stored or sent: the source must have no way to do it */
var src = fs.readFileSync(path.join(__dirname, 'password-strength/app.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'cookie', 'console.', 'pushState', 'replaceState', 'location.hash', 'Math.random'].forEach(function (w) { ok(src.indexOf(w) < 0, 'app.js does not use ' + w); });

console.log((n - bad) + '/' + n + ' passed'); process.exit(bad ? 1 : 0);
