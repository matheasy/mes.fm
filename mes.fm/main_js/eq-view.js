/* MES equation view (2026-12-28): the typed expressions of the graphing calculators as typeset math.
 *   MESEq.tex("sqrt(9-x^2-y^2)", {fns: {f: true}}) -> {one: "\\sqrt{9-x^{2}-y^{2}}", many: the same on several lines}, null when it cannot be read.
 *                                                     Half-typed text works too (an empty box where something is missing).
 *   MESEq.show(textarea, text, {fns, err})          -> the textarea shows typeset math; while it is being edited the typed text, with the math under it
 *   MESEq.image(text, {fns, color})                 -> Promise of {img, w, h} (w, h in em) for pictures; MESEq.imageOf(...) = the same at once, if it was made before
 * Reads the same grammar as lib.js of /2d and /3d (what a / or a ^ takes in is the point of it), never executes anything, and writes only its own LaTeX.
 * MathJax 3 (SVG) comes after the page has loaded; until then, or offline without it, the typed text simply stays.
 * Tests: node tool_apps_src/eq-view-tests.js */
(function (root) {
	'use strict';
	var FN = { sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot', asin: 'arcsin', arcsin: 'arcsin', acos: 'arccos', arccos: 'arccos', atan: 'arctan', arctan: 'arctan', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', ln: 'ln', log: 'log', min: 'min', max: 'max',
		atan2: '*atan2', round: '*round', trunc: '*trunc', sign: '*sgn', sgn: '*sgn', mod: '*mod', log2: 0, log10: 0, sqrt: 0, cbrt: 0, abs: 0, exp: 0, floor: 0, ceil: 0, ceiling: 0, root: 0, nthroot: 0, fact: 0, ylm: 0, legendre: 0 };
	var SYM = { theta: '\\theta ', 'θ': '\\theta ', tau: '\\tau ', phi: '\\varphi ', pi: '\\pi ', 'π': '\\pi ' };
	var NAMES = Object.keys(FN).concat(Object.keys(SYM)).sort(function (a, b) { return b.length - a.length; });
	var REL = { '<=': '\\le ', '>=': '\\ge ', '≤': '\\le ', '≥': '\\ge ', '<': '<', '>': '>', '=': '=' };

	function tokens(str, fns) {
		var s = String(str).replace(/[×·⋅]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-').replace(/√/g, 'sqrt').replace(/²/g, '^2').replace(/³/g, '^3'), out = [], i = 0, m;
		while (i < s.length) {
			var r = s.slice(i), c = s[i];
			if (/\s/.test(c)) { i++; continue; }
			if ((m = /^(\d+\.?\d*|\.\d+)(?:[eE]([+-]?\d+))?/.exec(r))) { out.push({ k: 'num', t: m[2] ? m[1] + '\\cdot 10^{' + m[2].replace('+', '') + '}' : m[1], sci: !!m[2] }); i += m[0].length; continue; }
			if ((m = /^[A-Za-zπθ]+/.exec(r))) {
				var w = m[0], after = s[i + w.length], j = 0, run = 0, lm;
				if (w === 'log' && (lm = /^(10|2)(?=\()/.exec(r.slice(3)))) { out.push({ k: 'fn', v: 'log' + lm[1] }); i += 3 + lm[1].length; continue; }
				while (j < w.length) {
					var hit = null; for (var k = 0; k < NAMES.length; k++) if (w.substr(j, NAMES[k].length) === NAMES[k]) { hit = NAMES[k]; break; }
					if (hit) { out.push(SYM[hit] ? { k: 'sym', t: SYM[hit] } : { k: 'fn', v: hit }); j += hit.length; run = 0; continue; }
					if (fns && fns[w[j]] && j === w.length - 1 && after === '(') { out.push({ k: 'ufn', v: w[j] }); j++; run = 0; continue; }
					out.push({ k: 'sym', t: w[j] }); j++; if (++run >= 4) return null;
				}
				i += w.length; continue;
			}
			if (REL[s.substr(i, 2)]) { out.push({ k: 'rel', t: REL[s.substr(i, 2)] }); i += 2; continue; }
			if (REL[c]) { out.push({ k: 'rel', t: REL[c] }); i++; continue; }
			if ('+-*/^(),|⌊⌋⌈⌉!{}'.indexOf(c) >= 0) { out.push({ k: 'op', v: c }); i++; continue; }
			return null;
		}
		return out;
	}

	/* a node = {t: LaTeX, g: what is inside when it is nothing but a pair of round brackets, d: begins with a digit, n: begins with a minus, p: needs brackets before a ^} */
	function tex(str, o) {
		var t = tokens(str, o && o.fns); if (!t || !t.length) return null;
		var i = 0, abs = 0;
		function is(v) { return t[i] && t[i].k === 'op' && t[i].v === v; }
		function eat(v) { if (is(v)) { i++; return true; } return false; }
		function shut(v) { if (!eat(v) && i < t.length) throw 0; }
		function strip(n) { return n.g != null ? n.g : n.t; }
		function par(s) { return '\\left(' + s + '\\right)'; }
		function guard(n) { return n.n ? par(n.t) : n.t; }
		function expr() {
			var l = term(), out = l.t;
			for (;;) { if (eat('+')) { out += '+' + guard(term()); l = null; } else if (eat('-')) { out += '-' + guard(term()); l = null; } else break; }
			return l || { t: out, n: out[0] === '-' };
		}
		function starts() { var x = t[i]; return !!x && (x.k !== 'op' && x.k !== 'rel' || x.k === 'op' && (x.v === '(' || x.v === '⌊' || x.v === '⌈' || x.v === '|' && !abs)); }
		function term() {
			var l = unary(), dot;
			for (;;) {
				if ((dot = eat('*')) || starts()) { var r = unary(); l = { t: l.t + (r.d || r.miss || l.big && dot ? '\\cdot ' : r.fn || l.fn ? '\\,' : '') + guard(r), d: l.d, n: l.n, fn: r.fn, p: true }; }
				else if (eat('/')) { var b = unary(), neg = l.n && l.neg; l = { t: (neg ? '-' : '') + '\\frac{' + (neg ? l.neg : strip(l)) + '}{' + strip(b) + '}', n: neg, p: true }; }
				else return l;
			}
		}
		function unary() { if (eat('-')) { var u = unary(); return { t: '-' + guard(u), n: true, neg: strip(u), p: true }; } if (eat('+')) return unary(); return power(); }
		function sup(b, e) { return b.head ? { t: b.head + '^{' + e + '}' + b.rest, fn: true } : { t: '{' + (b.p ? par(b.t) : b.t) + '}^{' + e + '}', d: b.d }; }
		function power() { var b = postfix(); return eat('^') ? sup(b, strip(unary())) : b; }
		function postfix() { var v = primary(); while (eat('!')) v = { t: (v.p || v.head ? par(v.t) : v.t) + '!', d: v.d, p: true }; return v; }
		function args() {
			var a = [];
			if (eat('(')) { if (!is(')')) do { a.push(expr().t); } while (eat(',')); shut(')'); if (!a.length) a.push('\\square '); } else a.push(strip(unary()));
			return a;
		}
		function call(v) {
			var e = eat('^') ? strip(primary()) : null, a = args(), x = a[0], r;   // sin^2(x)
			if (v === 'sqrt') r = { t: '\\sqrt{' + x + '}' }; else if (v === 'cbrt') r = { t: '\\sqrt[3]{' + x + '}' };
			else if (v === 'root' || v === 'nthroot') r = { t: '\\sqrt[' + x + ']{' + (a[1] || '\\square ') + '}' };
			else if (v === 'abs') r = { t: '\\left|' + x + '\\right|' }; else if (v === 'floor') r = { t: '\\left\\lfloor ' + x + '\\right\\rfloor ' }; else if (v === 'ceil' || v === 'ceiling') r = { t: '\\left\\lceil ' + x + '\\right\\rceil ' };
			else if (v === 'exp') r = { t: 'e^{' + x + '}', p: true }; else if (v === 'fact') r = { t: par(x) + '!', p: true };
			else {
				var h = v === 'log2' ? '\\log_{2}' : v === 'log10' ? '\\log_{10}' : v === 'log' && a.length > 1 ? '\\log_{' + a.pop() + '}' : v === 'ylm' ? 'Y_{' + a.splice(0, 2).join(',') + '}' : v === 'legendre' ? 'P_{' + a.splice(0, 2).join(',') + '}' : FN[v][0] === '*' ? '\\operatorname{' + FN[v].slice(1) + '}' : '\\' + FN[v];
				r = { head: h, rest: par(a.join(',')), fn: true }; r.t = h + r.rest;
			}
			return e == null ? r : sup(r, e);
		}
		function primary() {
			var x = t[i]; if (!x) return { t: '\\square ', miss: true };
			if (x.k === 'num') { i++; return { t: x.t, d: true, p: x.sci }; }
			if (x.k === 'sym') { i++; return { t: x.t }; }
			if (x.k === 'fn') { i++; return call(x.v); }
			if (x.k === 'ufn') { i++; var a = par(args().join(',')); return { t: x.v + a, p: true }; }
			if (x.v === '(') { i++; if (is(')')) { i++; return { t: par('\\square ') }; } var l = []; do l.push(expr().t); while (eat(',')); shut(')'); return { t: par(l.join(',')), g: l.length > 1 ? null : l[0], list: l }; }
			if (x.v === '|') { i++; abs++; var b = expr().t; abs--; shut('|'); return { t: '\\left|' + b + '\\right|' }; }
			if (x.v === '⌊') { i++; var f = expr().t; shut('⌋'); return { t: '\\left\\lfloor ' + f + '\\right\\rfloor ' }; }
			if (x.v === '⌈') { i++; var c = expr().t; shut('⌉'); return { t: '\\left\\lceil ' + c + '\\right\\rceil ' }; }
			return { t: '\\square ', miss: true };   // "x + ) ...": the caller notices what is left
		}
		function chain() { var n = expr(), p = [n.t]; while (t[i] && t[i].k === 'rel') { var r = t[i++].t; p.push(r + expr().t); } return { p: p, n: n }; }
		try {
			var c = chain(), cond = [];
			if (eat('{')) { if (!is('}')) do cond.push(chain().p.join('')); while (eat(',')); shut('}'); if (!cond.length) cond.push('\\square '); }
			if (i < t.length) return null;
			var set = cond.length ? '\\left\\{' + cond.join(',\\;') + '\\right\\}' : '', one = c.p.join('') + (set ? '\\quad ' + set : ''), lines;
			if (c.p.length === 1 && c.n.list && c.n.list.length > 1) lines = c.n.list.map(function (q, k, L) { return (k ? '&\\;\\;' : '&(\\,') + q + (k < L.length - 1 ? ',' : '\\,)'); });
			else lines = c.p.map(function (q, k) { return (k ? '&\\quad ' : '&') + q; });
			if (set) lines.push('&' + set);
			return { one: one, many: lines.length > 1 ? '\\begin{aligned}' + lines.join('\\\\') + '\\end{aligned}' : one };
		} catch (e) { if (e !== 0) throw e; return null; }
	}

	var E = { tex: tex }; root.MESEq = E;
	if (typeof module !== 'undefined' && module.exports) module.exports = E;
	if (typeof document === 'undefined') return;

	/* ---------- MathJax, once, when the page has settled ---------- */
	var MJ = null, wait = null, boxes = [];
	function load() {
		return wait || (wait = new Promise(function (ok, no) {
			window.MathJax = { svg: { fontCache: 'none' }, options: { enableMenu: false }, startup: { typeset: false, ready: function () { window.MathJax.startup.defaultReady(); MJ = window.MathJax; ok(MJ); } } };
			var s = document.createElement('script'); s.async = true; s.src = 'https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js'; s.onerror = function () { wait = null; no(new Error('MathJax')); }; document.head.appendChild(s);
		}));
	}
	E.ready = load;
	var cache = {}, count = 0;
	function svg(t) {
		if (!cache[t]) { if (++count > 400) { cache = {}; count = 1; } cache[t] = MJ.tex2svg(t, { display: true }).querySelector('svg'); }
		return cache[t].cloneNode(true);
	}

	/* ---------- the field ---------- */
	var css = '.mes-eq{position:relative;min-width:0}.mes-eq__v{box-sizing:border-box;max-width:100%;overflow:hidden;line-height:0;color:#1b2330 !important}html body.dark-mode .mes-eq__v{color:#eef1f6 !important}.mes-eq__v[hidden]{display:none !important}.mes-eq__v svg{display:block;overflow:visible;flex:0 0 auto}' +
		'.mes-eq__v:not(.is-over){padding:.55em .6em .35em;overflow-x:auto}.mes-eq__v.is-over{position:absolute;inset:0;display:flex;align-items:center;padding:0 .6em;pointer-events:none}' +
		'.mes-eq.is-set textarea{height:var(--eq-h) !important;min-height:0 !important;color:transparent !important;-webkit-text-fill-color:transparent;cursor:pointer}.mes-eq.is-set textarea::selection{background:transparent}';
	function field(ta) {
		if (ta._eq) return ta._eq;
		if (!document.getElementById('mes-eq-css')) { var st = document.createElement('style'); st.id = 'mes-eq-css'; st.textContent = css; document.head.appendChild(st); }
		var w = document.createElement('div'), v = document.createElement('div'), f = ta._eq = { ta: ta, w: w, v: v, tex: null, err: false, key: '' };
		w.className = 'mes-eq'; v.className = 'mes-eq__v'; v.hidden = true; v.setAttribute('aria-hidden', 'true'); ta.parentNode.insertBefore(w, ta); w.appendChild(ta); w.appendChild(v);
		var click = false;
		ta.addEventListener('pointerdown', function () { click = w.classList.contains('is-set'); });
		ta.addEventListener('focus', function () { paint(f); });
		ta.addEventListener('blur', function () { paint(f); });
		ta.addEventListener('click', function () { if (click) { click = false; ta.setSelectionRange(ta.value.length, ta.value.length); } });   // the press landed on the math, not on a letter
		boxes = boxes.filter(function (b) { return b.ta.isConnected; }); boxes.push(f); if (ro) ro.observe(w);
		return f;
	}
	function put(f, t, size) { var s = svg(t); f.v.textContent = ''; f.v.style.fontSize = size + 'px'; f.v.appendChild(s); return s.getBoundingClientRect(); }
	function paint(f) {
		var on = document.activeElement === f.ta, x = f.tex, wide = f.w.clientWidth, want = MJ && x && wide > 0 && !(f.err && !on) && !(on && !/[\\^]/.test(x.one)), key = [want, on, wide, want && x.one].join('|');
		if (key === f.key) return; f.key = key;
		if (want) {
			try {
				var base = Math.max(18, parseFloat(getComputedStyle(f.ta).fontSize) * 1.15), room = wide - 24, r, k;
				f.v.hidden = false; f.v.classList.toggle('is-over', !on);
				r = put(f, x.one, base); k = room / r.width;
				if (k < 1) { if (k > 0.8) r = put(f, x.one, base * k); else { r = put(f, x.many, base); k = room / r.width; if (k < 1) r = put(f, x.many, base * Math.max(0.62, k)); } }
				if (on || r.width <= room + 1) { f.w.style.setProperty('--eq-h', Math.ceil(Math.max(44, r.height + 18)) + 'px'); f.w.classList.toggle('is-set', !on); return; }
			} catch (e) { /* as typed, then */ }
		}
		f.v.hidden = true; f.v.textContent = ''; f.w.classList.remove('is-set');
	}
	var ro = window.ResizeObserver ? new ResizeObserver(function (L) { L.forEach(function (e) { var t = e.target.querySelector('textarea'); if (t && t._eq) paint(t._eq); }); }) : null;
	E.show = function (ta, text, o) { var f = field(ta); f.tex = tex(text, o); f.err = !!(o && o.err); paint(f); };
	E.isMath = function (ta) { return !!(ta._eq && ta._eq.w.classList.contains('is-set')); };

	/* ---------- for pictures ---------- */
	var imgs = {};
	E.imageOf = function (text, o) { return imgs[text + '|' + o.color] || null; };
	E.image = function (text, o) {
		var key = text + '|' + o.color, x = tex(text, o); if (imgs[key]) return Promise.resolve(imgs[key]); if (!x) return Promise.resolve(null);
		return load().then(function () {
			var s = svg(x.one), b = s.getAttribute('viewBox').split(/\s+/).map(Number), im = new Image(); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', b[2] / 1000 * 64); s.setAttribute('height', b[3] / 1000 * 64);
			var src = new XMLSerializer().serializeToString(s).replace(/currentColor/g, o.color);
			return new Promise(function (ok) { im.onload = function () { ok(imgs[key] = { img: im, w: b[2] / 1000, h: b[3] / 1000 }); }; im.onerror = function () { ok(null); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src); });
		}).catch(function () { return null; });
	};

	function start() { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(function () { load().then(function () { boxes.forEach(paint); }, function () {}); }, { timeout: 1500 }); }
	if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})(typeof window !== 'undefined' ? window : globalThis);
