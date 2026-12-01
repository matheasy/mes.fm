// node tool_apps_src/password-check-tests.js -- MES Password Breach Check logic (tool_apps_src/password-check/lib.js)
// The range fixture is a real padded answer from api.pwnedpasswords.com/range/CBFDA (recorded 2026-11-30).
var P = require('./password-check/lib.js'), crypto = require('crypto'), fs = require('fs'), path = require('path');
var n = 0, fails = 0;
function ok(c, m) { n++; if (!c) { fails++; console.log('FAIL ' + m); } }
function eq(a, b, m) { n++; if (a !== b) { fails++; console.log('FAIL ' + m + ': ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b)); } }

/* SHA-1 against node's crypto, incl. unicode and multi-block lengths */
['', 'a', 'abc', 'password123', 'pässwörd 🔑', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(1000)].forEach(function (s) {
	eq(P.sha1Hex(s), crypto.createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase(), 'sha1 ' + JSON.stringify(s.slice(0, 12)));
});
eq(P.sha1Hex('password123'), 'CBFDAC6008F9CAB4083784CBD1874F76618D2A97', 'known hash');
var sp = P.split('cbfdac6008f9cab4083784cbd1874f76618d2a97');
eq(sp.prefix, 'CBFDA', 'prefix'); eq(sp.suffix.length, 35, 'suffix length'); eq(sp.suffix, 'C6008F9CAB4083784CBD1874F76618D2A97', 'suffix');
eq(P.rangeUrl('CBFDA'), 'https://api.pwnedpasswords.com/range/CBFDA', 'url');
var threw = false; try { P.rangeUrl('cbfdac'); } catch (e) { threw = true; } ok(threw, 'rangeUrl refuses anything but 5 hex');

/* range parsing on the recorded answer */
var txt = fs.readFileSync(path.join(__dirname, 'password-check/fixtures/range-CBFDA.txt'), 'utf8');
var r = P.parseRange(txt);
ok(r.real > 500, 'real lines ' + r.real); ok(r.pad > 0, 'padding lines ' + r.pad);
ok(P.countIn(txt, sp.suffix) > 1000000, 'password123 seen over a million times: ' + P.countIn(txt, sp.suffix));
eq(P.countIn(txt, sp.suffix.toLowerCase()), P.countIn(txt, sp.suffix), 'case-insensitive');
eq(P.countIn(txt, '0'.repeat(35)), 0, 'missing suffix = 0');
var padLine = txt.split(/\r?\n/).filter(function (l) { return /:0$/.test(l); })[0];
eq(P.countIn(txt, padLine.split(':')[0]), 0, 'padding entry counts as not found');
eq(P.countIn('ABC:12\nnonsense\r\n', 'ABC'), 0, 'malformed lines ignored');

/* strength */
function A(p) { return P.analyze(p); }
eq(A('password123').score, 0, 'password123 very weak');
eq(A('qwerty').score, 0, 'qwerty very weak'); ok(A('qwerty').tips.length > 0, 'qwerty has tips');
eq(A('p@ssw0rd').score, 0, 'p@ssw0rd very weak');
ok(A('p@ssw0rd').seq.some(function (s) { return s.kind === 'leet'; }), 'leet found');
ok(A('aaaaaaaaaaaa').score <= 1, 'repeats weak');
ok(A('abcdefgh').score <= 1, 'sequence weak');
ok(A('Jennifer1985').score <= 1, 'name + year weak');
ok(A('Jennifer1985').seq.some(function (s) { return s.kind === 'year'; }), 'year found');
ok(A('13071990').seq.some(function (s) { return s.kind === 'date'; }), 'date found');
ok(A('x7#Kp9!vQ2mZ').score >= 3, 'random 12 chars strong');
ok(A('dust-lid-spray-grant-tux-wasp').score === 4, 'six-word passphrase very strong');
ok(A('dust-lid-spray-grant-tux-wasp').tips.every(function (t) { return !/ordinary words/.test(t); }), 'no word tip for a passphrase');
ok(A('Sunflower2024!').tips.some(function (t) { return /capital first letter/.test(t); }), 'capital + numbers pattern tip');
ok(A('abc').tips[0].indexOf('short') >= 0, 'short tip first');
ok(A('Password1').lg < A('Password1').length * Math.log10(62), 'pattern estimate below brute force');
ok(A('a').lg <= Math.log10(26) + 0.01, 'one char');
eq(A('').length, 0, 'empty');
eq(A('héllo wörld 🔑').sets.other, true, 'unicode set'); ok(isFinite(A('héllo wörld 🔑').lg), 'unicode finite');
eq(A('Ab1!').sets.upper && A('Ab1!').sets.lower && A('Ab1!').sets.digit && A('Ab1!').sets.symbol, true, 'four sets');
for (var L = 1; L <= 40; L += 3) { var s = 'kq' + 'zx'.repeat(L); ok(A(s + 'a').lg >= A(s).lg - 1e-9, 'longer never weaker ' + L); }
eq(P.timeText(0.2), 'instantly', 'time instant'); eq(P.timeText(90), '2 minutes', 'time minutes');
eq(P.timeText(3 * 86400), '3 days', 'time days'); eq(P.timeText(5 * 31557600), '5 years', 'time years');
eq(P.timeText(500 * 31557600), 'centuries', 'time centuries'); eq(P.timeText(1e30), 'longer than the age of the universe', 'time universe');
eq(P.score(5), 0, 's0'); eq(P.score(10), 1, 's1'); eq(P.score(13), 2, 's2'); eq(P.score(16), 3, 's3'); eq(P.score(20), 4, 's4');

/* passphrase */
eq(P.WORDS.length, 1296, 'EFF short list size');
eq(new Set(P.WORDS).size, 1296, 'words unique'); ok(P.WORDS.every(function (w) { return /^[a-z]{3,5}$/.test(w); }), 'words plain a-z');
var seq = [5, 0, 1295, 7, 3, 9, 2], k = 0; function rnd(m) { return seq[k++ % seq.length] % m; }
var pp = P.passphrase({ words: 6, sep: '-' }, rnd); eq(pp.split('-').length, 6, '6 words');
eq(pp.split('-')[1], P.WORDS[0], 'index 0'); eq(pp.split('-')[2], P.WORDS[1295], 'last index');
k = 0; ok(/^[A-Z]/.test(P.passphrase({ words: 4, caps: true, sep: ' ' }, rnd)), 'caps');
k = 0; ok(/\d/.test(P.passphrase({ words: 4, digit: true }, rnd)), 'digit');
ok(Math.abs(P.passphraseBits({ words: 6 }) - 6 * Math.log2(1296)) < 1e-9, 'bits');
global.crypto = global.crypto || require('crypto').webcrypto;
var counts = new Array(10).fill(0); for (var i = 0; i < 20000; i++) counts[P.cryptoRandom(10)]++;
ok(counts.every(function (c) { return c > 1700 && c < 2300; }), 'cryptoRandom roughly uniform ' + counts);
var real = P.passphrase({ words: 5 }); eq(real.split('-').length, 5, 'real random passphrase');

/* list helpers */
eq(P.mask('Pass1234'), 'P••••••4', 'mask'); eq(P.mask('ab'), '••', 'mask short'); eq(P.mask('🔑abc🔑'), '🔑•••🔑', 'mask unicode');
var lst = P.parseList('one\ntwo\r\none\n\nthree'); eq(lst.join('|'), 'one|two|three', 'list dedup');
eq(P.parseList(Array.from({ length: 150 }, function (_, i) { return 'p' + i; }).join('\n')).length, 100, 'list capped at 100');
ok(P.parseList(' spaced ')[0] === ' spaced ', 'spaces kept (they are part of a password)');

P.hash('password123').then(function (h) {
	eq(h, 'CBFDAC6008F9CAB4083784CBD1874F76618D2A97', 'hash() via Web Crypto');
	console.log((fails ? fails + ' FAILED of ' : 'all ') + n + ' checks' + (fails ? '' : ' passed'));
	process.exit(fails ? 1 : 0);
});
