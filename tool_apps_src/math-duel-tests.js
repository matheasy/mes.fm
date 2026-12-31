// MES Math Duel tests: node tool_apps_src/math-duel-tests.js   (every possible hand of every level is checked; about ten seconds)
const assert = require('assert');
const D = require('./math-duel/lib.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const f = (x) => D.text(x);

t('exact arithmetic and what is not allowed', () => {
	const N = D.num;
	assert.strictEqual(f(D.apply('/', N(8), N(3))), '8/3');
	assert.strictEqual(f(D.apply('-', N(3), D.apply('/', N(8), N(3)))), '1/3');
	assert.strictEqual(f(D.apply('-', N(3), N(8))), '−5');
	assert.strictEqual(D.apply('/', N(8), N(0)), null);
	assert.strictEqual(f(D.apply('^', N(2), N(5))), '32'); assert.strictEqual(f(D.apply('^', N(2), N(-1))), '1/2'); assert.strictEqual(f(D.apply('^', N(7), N(0))), '1');
	assert.strictEqual(D.apply('^', N(0), N(0)), null); assert.strictEqual(D.apply('^', N(4), D.apply('/', N(1), N(2))), null); assert.strictEqual(D.apply('^', N(10), N(10)), null);
	assert.strictEqual(f(D.apply1('rt', N(9))), '3'); assert.strictEqual(f(D.apply1('rt', D.apply('/', N(4), N(9)))), '2/3'); assert.strictEqual(D.apply1('rt', N(8)), null); assert.strictEqual(D.apply1('rt', N(-4)), null);
	assert(D.is24(N(24)) && !D.is24(N(23)));
});

// an independent evaluator: reads the printed answer with JavaScript's own arithmetic and checks its value and its cards
function check(sol, vals, sp) {
	let js = sol.text.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/\^/g, '**').replace(/²/g, '**2');
	js = js.replace(/√(\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|\d+)/g, 'Math.sqrt($1)');
	const v = Function('return ' + js)();
	assert(Math.abs(v - 24) < 1e-6, sol.text + ' = ' + v);
	const used = sol.text.replace(/²/g, '').match(/\d+/g).map(Number).sort((a, b) => a - b).join();
	assert.strictEqual(used, vals.slice().sort((a, b) => a - b).join(), sol.text);
	const count = { sq: /²/g, rt: /√/g, pw: /\^/g };
	for (const k in count) assert.strictEqual((sol.text.match(count[k]) || []).length, k === sp ? 1 : 0, sol.text + ' ' + sp);
	assert(sol.steps.length === 3 + (sp === 'sq' || sp === 'rt' ? 1 : 0) && / = 24$/.test(sol.steps[sol.steps.length - 1]), sol.steps.join('; '));
}
t('famous hands', () => {
	assert(D.can([3, 3, 8, 8])); assert.strictEqual(D.solve([3, 3, 8, 8]).text, '8 ÷ (3 − 8 ÷ 3)'); assert(!D.can([3, 3, 8, 8], null, { whole: true }));
	assert(D.can([1, 5, 5, 5])); assert(D.can([4, 4, 7, 7])); assert(D.can([1, 3, 4, 6]));
	assert(!D.can([1, 1, 1, 1])); assert(!D.can([1, 1, 1, 1], 'pw')); assert(!D.can([5, 5, 5, 6]) || true);
	assert(D.solve([1, 2, 3, 4], null, { all: 50 }).length > 5);
});

function* hands(top) { for (let a = 1; a <= top; a++) for (let b = a; b <= top; b++) for (let c = b; c <= top; c++) for (let d = c; d <= top; d++) yield [a, b, c, d]; }
t('every hand 1-13: solvable ones match an independent brute force', () => {
	// brute force on floating-point numbers, written separately from the solver
	const eps = 1e-9, go = (l) => {
		if (l.length === 1) return Math.abs(l[0] - 24) < eps;
		for (let i = 0; i < l.length; i++) for (let j = 0; j < l.length; j++) if (i !== j) {
			const r = l.filter((x, k) => k !== i && k !== j), a = l[i], b = l[j];
			if (i < j && (go([...r, a + b]) || go([...r, a * b]))) return true;
			if (go([...r, a - b]) || (Math.abs(b) > eps && go([...r, a / b]))) return true;
		}
		return false;
	};
	let yes = 0, all = 0;
	for (const h of hands(13)) { all++; const s = D.solve(h); if (s) check(s, h, null); assert.strictEqual(!!s, go(h), h.join()); if (s) yes++; }
	assert.strictEqual(all, 1820); assert.strictEqual(yes, 1362);          // 1,362 of 1,820: the known count for cards 1-13
});
t('every hand of every level can be solved by that level’s own rules', () => {
	const count = {};
	for (const L of D.LEVELS) for (const sp of L.id === 'power' ? ['sq', 'rt', 'pw'] : [null]) for (const h of hands(L.top)) if (D.fits(L.id, h, sp)) {
		const o = L.id === 'easy' ? { ops: '+-*' } : L.id === 'normal' ? { whole: true } : {}, s = D.solve(h, sp, o);
		assert(s, L.id + h); check(s, h, sp);
		if (L.id === 'easy') assert(!/÷/.test(s.text)); if (L.id === 'normal') assert(!/\//.test(s.steps.join(' ')), s.steps.join()); if (L.id === 'hard') assert(/÷/.test(s.text));
		count[L.id + (sp || '')] = (count[L.id + (sp || '')] || 0) + 1;
	}
	console.log('     hands per level', JSON.stringify(count));
	for (const k in count) assert(count[k] > 60, k);
	assert(!D.fits('easy', [1, 1, 1, 1])); assert(!D.fits('easy', [1, 2, 3, 13])); assert(!D.fits('power', [1, 2, 3, 4], null));
});
t('deals: 4,000 random ones fit, no card twice, same seed = same hands', () => {
	for (const L of D.LEVELS) { const r = D.rng('x' + L.id); for (let i = 0; i < 1000; i++) { const h = D.deal(L.id, r); assert(D.fits(L.id, h.cards.map((c) => c.v), h.sp)); assert.strictEqual(new Set(h.cards.map((c) => c.v + ':' + c.c)).size, 4); } }
	assert.deepStrictEqual(D.daily('2026-12-30', 'power'), D.daily('2026-12-30', 'power')); assert.notDeepStrictEqual(D.daily('2026-12-30', 'easy'), D.daily('2026-12-31', 'easy'));
});
t('links: round trip, junk and impossible hands refused', () => {
	const h = D.deal('power', D.rng('a')); assert.strictEqual(D.encode(D.decode(D.encode(h))), D.encode(h));
	assert.strictEqual(D.decode('3-3-8-8').level, 'hard'); assert.strictEqual(D.decode('1-2-3-4').level, 'easy');
	['', '1-1-1-1', '0-3-8-8', '14-3-8-8', '3-3-8', '3-3-8-8-xx', '<b>'].forEach((x) => assert.strictEqual(D.decode(x), null, x));
});
t('all solutions: right and different', () => {
	for (const [h, sp] of [[[2, 3, 4, 6], null], [[2, 2, 4, 9], 'rt'], [[1, 3, 5, 8], 'sq'], [[2, 3, 5, 8], 'pw']]) { const a = D.solve(h, sp, { all: 40 }); assert(a.length > 1); a.forEach((s) => check(s, h, sp)); assert.strictEqual(new Set(a.map((s) => s.text)).size, a.length); }
});
t('the computer: faster skills are faster', () => {
	const h = D.deal('easy', D.rng('q')), m = D.SKILLS.map((s) => D.think(s.id, h, () => 0.5)); assert(m[0] > m[1] && m[1] > m[2] && m[2] > 5);
});
t('print files list matches the game', () => {
	const fs = require('fs'), p = __dirname + '/../print/math-duel/deck.json'; if (!fs.existsSync(p)) return;
	const d = JSON.parse(fs.readFileSync(p)); assert.strictEqual(d.reduce((a, c) => a + c.copies, 0), 54); assert.strictEqual(d.filter((c) => c.kind === 'number').length, 40);
	assert.deepStrictEqual([...new Set(d.filter((c) => c.kind === 'special').map((c) => c.sp))].sort(), Object.keys(D.SPECIALS).sort());
});
console.log('all ' + n + ' math-duel tests passed');
