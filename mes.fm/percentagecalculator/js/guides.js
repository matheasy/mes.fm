/* Percentage Calculator guide pages (build_percentage_guides.py): the small calculator on each page.
   Plain JS, no jQuery. <div class="pcg-calc" data-kind="of|whatpct|change|diff|reverse|discount|pofp" data-eq="N" data-main="/percentagecalculator">
   .pcg-a / .pcg-b inputs, .pcg-out, .pcg-steps, .pcg-open, and the "your calculations" controls:
   several calculations of the same type, flipped with ‹ ›, + New, × delete, and a compare list. Kept in localStorage
   mes-pcguide:<kind> = {c: current index, l: [[a, b], ...]} (shared by the English and translated pages of that type).
   "Open in the Percentage Calculator" sends every calculation: <main page>?eq=N&a=..&b=..&a=..&b=.. (js/percentagecalculator.js fills them).
   2026-12-03: kinds frac (one input) / markup / points / tip / avgpct (lists) / grade for the English-only guides
   (2026-12-12: between = three inputs, .pcg-c, stored as [a, b, c]); a kind may return a third
   item [a, b] = the numbers sent to the main calculator. PCG_I18N.__loc = the locale for number formatting (Arabic pages: en-US, Western digits).
   Typed Arabic-Indic, Persian, Devanagari and full-width digits are read too.
   2026-12-04 (js/pc-kit.js, loaded first): the same picture as under the main calculator's calculations (drag either number, or the ring),
   ▲ ▼ buttons and an "=" for sums (13/5 + 4) in the number boxes, and Fill window for the calculator box. CHART below = which of the main
   calculator's calculations each kind is drawn as, and which box each of its numbers comes from. */
(function () {
	var I = window.PCG_I18N || {}, LANG = I.__loc || document.documentElement.lang || 'en';
	function T(s, v) { s = I[s] || s; for (var k in (v || {})) s = s.split('{' + k + '}').join(v[k]); return s; }
	var COMMA = (1.5).toLocaleString(LANG).indexOf(',') >= 0;
	function digits(s) {
		return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\uFF10-\uFF19]/g, function (c) {
			var n = c.charCodeAt(0); return String(n - (n >= 0xFF10 ? 0xFF10 : n >= 0x0966 ? 0x0966 : n >= 0x06F0 ? 0x06F0 : 0x0660));
		}).replace(/[\u066B\uFF0E]/g, '.').replace(/[\u066C\uFF0C]/g, ',').replace(/[\u066A\uFF05]/g, '%').replace(/[\u2212\uFF0D]/g, '-');
	}
	function num(v) {
		var t = digits(v == null ? '' : v).replace(/[\s$%  €£₹₫¥円]/g, '').replace(/^(Rp|R\$)/i, '').replace(/(TL|₺|ريال|ر\.س)$/i, '');
		if (!t) return NaN;
		var d = t.lastIndexOf('.'), c = t.lastIndexOf(',');
		if (d >= 0 && c >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
		else if (c >= 0) t = (!COMMA && /^-?\d{1,3}(,\d{3})+$/.test(t)) ? t.replace(/,/g, '') : t.replace(',', '.');
		else if (d >= 0 && COMMA && /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
		return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
	}
	function f(x) {
		if (!isFinite(x)) return '–';
		return (Math.round(x * 10000) / 10000).toLocaleString(LANG, { maximumFractionDigits: 4 });
	}
	var KINDS = {
		of: function (a, b) { var r = a * b / 100; return [f(r), f(a) + ' ÷ 100 × ' + f(b) + ' = ' + f(a / 100) + ' × ' + f(b) + ' = ' + f(r)]; },
		pofp: function (a, b) { var r = a * b / 100; return [f(r) + '%', f(a / 100) + ' × ' + f(b) + '% = ' + f(r) + '%']; },
		whatpct: function (a, b) { if (!b) return null; var r = a / b * 100; return [f(r) + '%', f(a) + ' ÷ ' + f(b) + ' × 100 = ' + f(r) + '%']; },
		change: function (a, b) {
			if (!a) return null; var r = (b - a) / a * 100;
			return [(r > 0 ? '+' : '') + f(r) + '% (' + T(r > 0 ? 'increase' : r < 0 ? 'decrease' : 'no change') + ')', '(' + f(b) + ' − ' + f(a) + ') ÷ ' + f(a) + ' × 100 = ' + f(r) + '%'];
		},
		diff: function (a, b) {
			if (!(a + b)) return null; var avg = (a + b) / 2, r = Math.abs(a - b) / avg * 100;
			return [f(r) + '%', '|' + f(a) + ' − ' + f(b) + '| ÷ ' + f(avg) + ' × 100 = ' + f(r) + '%'];
		},
		reverse: function (a, b) { if (!b) return null; var r = a / (b / 100); return [f(r), f(a) + ' ÷ ' + f(b / 100) + ' = ' + f(r)]; },
		discount: function (a, b) {
			var save = a * b / 100, r = a - save;
			return [T('Sale price {n}', { n: f(r) }), T('You save {s}, so {a} − {s} = {r}', { s: f(save), a: f(a), r: f(r) })];
		},
		frac: function (a) {
			var s = String(a), k = s.indexOf('.') < 0 ? 0 : Math.min(6, s.length - s.indexOf('.') - 1), sc = Math.pow(10, k);
			var n = Math.round(a * sc), d = 100 * sc, g = gcd(Math.abs(n), d); n /= g; d /= g;
			var mixed = Math.abs(n) > d && d > 1 ? ' (' + (n < 0 ? '−' : '') + Math.floor(Math.abs(n) / d) + ' ' + (Math.abs(n) % d) + '/' + d + ')' : '';
			return [f(a / 100) + '  =  ' + n + '/' + d + mixed, f(a) + ' ÷ 100 = ' + f(a / 100) + ';  ' + f(a) + '/100 = ' + n + '/' + d, [n, d]];
		},
		markup: function (c, p) {
			if (!c || !p) return null; var pr = p - c;
			return ['Markup ' + f2(pr / c * 100) + '%  ·  margin ' + f2(pr / p * 100) + '%',
				'Profit ' + f(p) + ' − ' + f(c) + ' = ' + f(pr) + ';  ' + f(pr) + ' ÷ ' + f(c) + ' × 100 = ' + f2(pr / c * 100) + '%;  ' + f(pr) + ' ÷ ' + f(p) + ' × 100 = ' + f2(pr / p * 100) + '%'];
		},
		points: function (o, n) {
			var d = n - o, sg = d > 0 ? '+' : d < 0 ? '−' : '', pts = Math.abs(d) === 1 ? ' percentage point' : ' percentage points';
			if (!o) return [sg + f(Math.abs(d)) + pts, f(n) + ' − ' + f(o) + ' = ' + f(d)];
			return [sg + f(Math.abs(d)) + pts + '  ·  ' + sg + f2(Math.abs(d / o * 100)) + '% change',
				f(n) + ' − ' + f(o) + ' = ' + f(d) + pts.replace(' percentage', '') + ';  ' + f(d) + ' ÷ ' + f(o) + ' × 100 = ' + f2(d / o * 100) + '%'];
		},
		tip: function (b, t) {
			var tip = b * t / 100;
			return ['Tip ' + m2(tip) + '  ·  total ' + m2(b + tip), f(b) + ' × ' + f(t) + ' ÷ 100 = ' + m2(tip) + ';  ' + f(b) + ' + ' + m2(tip) + ' = ' + m2(b + tip)];
		},
		tax: function (p, t) {                  // a price plus sales tax (add-13-percent-tax)
			var x = p * t / 100;
			return [m2(p + x) + '  ·  tax ' + m2(x), f(p) + ' × ' + f(1 + t / 100) + ' = ' + m2(p + x) + ';  ' + f(p) + ' × ' + f(t / 100) + ' = ' + m2(x)];
		},
		avgpct: function (ps, ns) {
			if (!ns.length) ns = ps.map(function () { return 1; });
			var cs = ps.map(function (p, i) { return p * ns[i] / 100; }), sc = sum(cs), sn = sum(ns);
			if (!sn) return null;
			var w = sc / sn * 100, s = sum(ps) / ps.length;
			return ['Weighted ' + f2(w) + '%  ·  simple ' + f2(s) + '%',
				'(' + cs.map(f).join(' + ') + ') ÷ (' + ns.map(f).join(' + ') + ') × 100 = ' + f2(w) + '%', [sc, sn]];
		},
		between: function (a, b, x) {          // where x sits on the way from a (0%) to b (100%); sent to calculation 1 as "x − a is what % of b − a"
			if (a === b) return null; var r = (x - a) / (b - a) * 100;
			var where = r < 0 ? '  (' + T('before the start') + ')' : r > 100 ? '  (' + T('past the end') + ')' : '';
			return [f2(r) + '%' + where, '(' + f(x) + ' − ' + f(a) + ') ÷ (' + f(b) + ' − ' + f(a) + ') × 100 = ' + f(x - a) + ' ÷ ' + f(b - a) + ' × 100 = ' + f2(r) + '%', [x - a, b - a]];
		},
		grade: function (e, p) {
			if (!p) return null; var r = e / p * 100;
			return [f2(r) + '%  (' + (r >= 90 ? 'A' : r >= 80 ? 'B' : r >= 70 ? 'C' : r >= 60 ? 'D' : 'F') + ')', f(e) + ' ÷ ' + f(p) + ' × 100 = ' + f2(r) + '%'];
		}
	};
	KINDS.avgpct.list = true;
	// tax: the same amount read both ways (tax still to add / tax already inside), shown as two boxes instead of the one answer line
	KINDS.tax.two = function (p, t) {
		var k = 1 + t / 100; if (!(k > 0)) return null;
		var tax = p * t / 100, net = p / k, r2 = function (x) { return Math.round(x * 100) / 100; };
		return [[m2(p) + ' + ' + f(t) + '%', m2(p + tax), 'tax ' + m2(tax) + '  (' + f(p) + ' × ' + f(k) + ')'],
			[m2(p) + ' with ' + f(t) + '% already inside', m2(net), 'before tax, plus ' + m2(p - r2(net)) + ' tax  (' + f(p) + ' ÷ ' + f(k) + ')']];
	};
	function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a || 1; }
	function sum(l) { return l.reduce(function (s, x) { return s + x; }, 0); }
	function f2(x) { return isFinite(x) ? (Math.round(x * 100) / 100).toLocaleString(LANG, { maximumFractionDigits: 2 }) : '–'; }
	function m2(x) { return '$' + (Math.round(x * 100) / 100).toLocaleString(LANG, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
	// "80, 60" / "80 60" / "80; 60" -> [80, 60]; a comma followed by exactly three digits is a thousands mark (1,200)
	function list(v) {
		var t = digits(v == null ? '' : v).trim(); if (!t) return [];
		return t.split(/[;\s]+|,(?!\d{3}(?:\D|$))/).filter(function (x) { return x !== ''; }).map(num);
	}
	// kind -> [calculation number of the main calculator, function(a, b) -> its inputs, the guide box each input index writes to (-1 = none)]
	var CHART = {
		of: [2, function (a, b) { return [a, b]; }, [0, 1]], pofp: [2, function (a, b) { return [a, b]; }, [0, 1]],
		whatpct: [1, function (a, b) { return [a, b]; }, [0, 1]], grade: [1, function (a, b) { return [a, b]; }, [0, 1]],
		change: [4, function (a, b) { return [a, b]; }, [0, 1]], markup: [4, function (a, b) { return [a, b]; }, [0, 1]], points: [4, function (a, b) { return [a, b]; }, [0, 1]],
		diff: [5, function (a, b) { return [a, b]; }, [0, 1]], reverse: [8, function (a, b) { return [a, b]; }, [0, 1]],
		discount: [10, function (a, b) { return [a, b]; }, [0, 1]], tip: [9, function (a, b) { return [a, b]; }, [0, 1]], tax: [9, function (a, b) { return [a, b]; }, [0, 1]],
		frac: [2, function (a) { return [a, 100]; }, [0, -1]]
	};
	var CKEY = 'mes-percentagecalculator:charts';   // "Hide chart" is shared with the main calculator's "Hide charts"
	var K = window.PCKit, DEC = COMMA ? ',' : '.';
	var SMART = K ? {
		T: T, dec: DEC, digits: digits, plain: num,
		num: function (t) { var v = num(t); return isNaN(v) && K.isExpr(t) ? K.evalExpr(digits(t), num) : v; },
		fmt: function (v, d) { var t = d >= 0 ? v.toFixed(d) : String(+v.toPrecision(10)); if (t === '-0') t = '0'; return t.replace('.', DEC); }
	} : null;
	function load(k) { try { var d = JSON.parse(localStorage.getItem(k) || 'null'); if (d && Array.isArray(d.l) && d.l.length) return d; } catch (e) {} return null; }
	function store(k, d) { try { localStorage.setItem(k, JSON.stringify(d)); } catch (e) {} }

	Array.prototype.forEach.call(document.querySelectorAll('.pcg-calc'), function (box) {
		var kindName = box.getAttribute('data-kind'), kind = KINDS[kindName], eq = box.getAttribute('data-eq');
		var main = box.getAttribute('data-main') || '/percentagecalculator';
		var ia = box.querySelector('.pcg-a'), ib = box.querySelector('.pcg-b'), ic = box.querySelector('.pcg-c'), three = !!ic;
		var out = box.querySelector('.pcg-out'), steps = box.querySelector('.pcg-steps'), open = box.querySelector('.pcg-open');
		var prev = box.querySelector('.pcg-prev'), next = box.querySelector('.pcg-next'), add = box.querySelector('.pcg-add'), del = box.querySelector('.pcg-del');
		var pos = box.querySelector('.pcg-pos'), listEl = box.querySelector('.pcg-list');
		if (!kind || !ia) return;
		var one = !ib, rtl = !!box.closest('[dir=rtl]');
		var stub = function () { return { value: '', focus: function () {}, select: function () {}, addEventListener: function () {} }; };
		if (one) ib = stub();
		if (!three) ic = stub();
		var twoEl = null, chips = [].slice.call(box.querySelectorAll('.pcg-chips [data-b]'));
		if (kind.two) { twoEl = document.createElement('div'); twoEl.className = 'pcg-two'; twoEl.setAttribute('aria-live', 'polite'); out.parentNode.insertBefore(twoEl, out); }
		chips.forEach(function (c) { c.addEventListener('click', function () { ib.value = c.getAttribute('data-b'); ib.dispatchEvent(new Event('input', { bubbles: true })); if (K) K.refresh(ib); }); });
		var KEY = 'mes-pcguide:' + kindName;
		var S = load(KEY) || { c: 0, l: [three ? [ia.value, ib.value, ic.value] : [ia.value, ib.value]] }, saved = !!load(KEY);
		if (S.c >= S.l.length || S.c < 0) S.c = 0;
		function calc(p) {
			if (kind.list) {
				var la = list(p[0]), lb = list(p[1]);
				if (!la.length || la.some(isNaN) || lb.some(isNaN) || (lb.length && lb.length !== la.length)) return null;
				var rl = kind(la, lb); return rl ? { a: rl[2][0], b: rl[2][1], r: rl } : null;
			}
			var a = SMART ? SMART.num(p[0]) : num(p[0]), b = one ? 0 : SMART ? SMART.num(p[1]) : num(p[1]);
			var c = three ? (SMART ? SMART.num(p[2]) : num(p[2])) : 0;
			if (isNaN(a) || isNaN(b) || isNaN(c)) return null;
			var r = kind(a, b, c);
			return r && r[2] ? { a: r[2][0], b: r[2][1], r: r } : { a: a, b: b, r: r };
		}
		function save() { if (saved || S.l.length > 1) { saved = true; store(KEY, S); } }
		function paint() {
			var cur = S.l[S.c], x = calc(cur);
			out.textContent = x && x.r ? x.r[0] : kind.list ? (cur[0] ? T('Give one group size for each percent, or leave the sizes empty') : '')
				: one ? (cur[0] ? T('Type a number') : '') : three ? (cur[0] && cur[1] && cur[2] ? T('Type three numbers (the start and the end must differ)') : '') : (cur[0] && cur[1] ? T('Type two numbers') : '');
			steps.textContent = x && x.r ? x.r[1] : '';
			if (kind.two) {
				var tw = x && x.r ? kind.two(x.a, x.b) : null; twoEl.hidden = !tw; out.hidden = steps.hidden = !!tw; twoEl.textContent = '';
				if (tw) tw.forEach(function (w) { var d = document.createElement('div'), h = document.createElement('h3'), b = document.createElement('b'), s = document.createElement('span'); h.textContent = w[0]; b.textContent = w[1]; s.textContent = w[2]; d.appendChild(h); d.appendChild(b); d.appendChild(s); twoEl.appendChild(d); });
			}
			chips.forEach(function (c) { c.setAttribute('aria-pressed', x && x.b === +c.getAttribute('data-b') ? 'true' : 'false'); });
			var ok = S.l.map(calc).filter(function (y) { return y && y.r; });
			var q = ok.map(function (y) { return 'a=' + encodeURIComponent(String(+y.a.toPrecision(12))) + '&b=' + encodeURIComponent(String(+y.b.toPrecision(12))); }).join('&');
			open.href = main + (q ? '?eq=' + eq + '&' + q : '');
			open.textContent = ok.length > 1 ? T('Open all {n} in the Percentage Calculator →', { n: ok.length }) : T('Open in the Percentage Calculator →');
			var n = S.l.length;
			pos.textContent = T('Calculation {i} of {n}', { i: S.c + 1, n: n });
			prev.disabled = next.disabled = n < 2; del.hidden = n < 2;
			listEl.hidden = n < 2; listEl.innerHTML = '';
			if (n > 1) {
				var h = document.createElement('p'); h.className = 'pcg-list-h'; h.textContent = T('Your calculations'); listEl.appendChild(h);
				S.l.forEach(function (p, i) {
					var y = calc(p), b = document.createElement('button');
					b.type = 'button'; b.className = 'pcg-li'; if (i === S.c) b.setAttribute('aria-current', 'true');
					b.textContent = (i + 1) + '.  ' + (p[0] || '…') + (one ? '' : ' · ' + (p[1] || '…')) + (three ? ' · ' + (p[2] || '…') : '') + '  →  ' + (y && y.r ? y.r[0] : '–');
					if (rtl) b.dir = 'auto';
					b.addEventListener('click', function () { go(i); });
					listEl.appendChild(b);
				});
			}
			if (chartObj) chartObj.render();
		}
		/* the picture (same drawing and dragging as the main calculator) + Fill window */
		var chartObj = null;
		if (K && CHART[kindName]) {
			var cm = CHART[kindName], host = document.createElement('div'); host.className = 'pcg-chart';
			steps.parentNode.insertBefore(host, steps.nextSibling);
			chartObj = K.chart(host, {
				T: T, dec: DEC,
				maxScale: function () { return box.classList.contains('pcg-filled') ? 2.6 : 1.8; },   // bigger picture in a wide box / Fill window
				hidden: function () { return document.body.classList.contains('pc-nochart'); },
				spec: function () {
					var p = S.l[S.c], a = SMART.num(p[0]), b = one ? 0 : SMART.num(p[1]);
					if (isNaN(a) || isNaN(b)) return null;
					return K.spec(cm[0], cm[1](a, b));
				},
				write: function (list) {
					var boxes = [ia, ib], last = null;
					list.forEach(function (c) { var bx = boxes[cm[2][c[0]]]; if (bx && bx.value !== c[1]) { bx.value = c[1]; last = bx; } });
					if (last) last.dispatchEvent(new Event('input', { bubbles: true }));
				}
			});
		}
		if (SMART && !kind.list) { K.smart(ia, SMART); if (!one) K.smart(ib, SMART); if (three) K.smart(ic, SMART); }
		(function tools() {
			var bar = document.createElement('div'); bar.className = 'pcg-tools';
			var ch = null;
			if (chartObj) {
				ch = document.createElement('button'); ch.type = 'button'; ch.className = 'pcg-btn pcg-chartbtn';
				var paintCh = function () { var h = document.body.classList.contains('pc-nochart'); ch.textContent = T(h ? 'Show chart' : 'Hide chart'); ch.setAttribute('aria-pressed', h ? 'false' : 'true'); };
				ch.addEventListener('click', function () {
					var h = !document.body.classList.contains('pc-nochart');
					document.body.classList.toggle('pc-nochart', h);
					try { if (h) localStorage.setItem(CKEY, '0'); else localStorage.removeItem(CKEY); } catch (e) {}
					paintCh(); if (!h) chartObj.render();
				});
				try { document.body.classList.toggle('pc-nochart', localStorage.getItem(CKEY) === '0'); } catch (e) {}
				paintCh(); bar.appendChild(ch);
			}
			var fb = document.createElement('button'); fb.type = 'button'; fb.className = 'pcg-fill'; fb.setAttribute('data-mes-fill', '');
			var paintF = function () { var on = box.classList.contains('pcg-filled'); fb.textContent = on ? '✕ ' + T('Exit window') : '⤢ ' + T('Fill window'); fb.setAttribute('aria-pressed', on ? 'true' : 'false'); fb.title = on ? T('Back to the page (Esc)') : T('Make the calculator fill the whole browser window'); };
			var setF = function (on) {
				box.classList.toggle('pcg-filled', on); document.documentElement.classList.toggle('pc-fill-on', on);
				paintF(); if (chartObj) setTimeout(chartObj.render, 30);
				if (!on) try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {}
			};
			fb.addEventListener('click', function () { setF(!box.classList.contains('pcg-filled')); });
			document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('pcg-filled') && !e.defaultPrevented) setF(false); });
			paintF(); bar.appendChild(fb);
			var head = box.querySelector('.pcg-head');
			if (head) head.parentNode.insertBefore(bar, head); else box.insertBefore(bar, box.firstChild);
		})();
		function go(i) { S.c = (i + S.l.length) % S.l.length; ia.value = S.l[S.c][0]; ib.value = S.l[S.c][1]; if (three) ic.value = S.l[S.c][2] || ''; save(); paint(); if (K) { K.refresh(ia); if (!one) K.refresh(ib); if (three) K.refresh(ic); } }
		function edit() { S.l[S.c] = three ? [ia.value, ib.value, ic.value] : [ia.value, ib.value]; save(); paint(); }
		ia.addEventListener('input', edit); ib.addEventListener('input', edit); ic.addEventListener('input', edit);
		prev.addEventListener('click', function () { go(S.c - 1); });
		next.addEventListener('click', function () { go(S.c + 1); });
		add.addEventListener('click', function () {
			if (S.l.length >= 30) return;
			S.l.splice(S.c + 1, 0, S.l[S.c].slice()); saved = true; go(S.c + 1); (three ? ic : ib).focus(); (three ? ic : ib).select();
		});
		del.addEventListener('click', function () {
			if (S.l.length < 2) return;
			S.l.splice(S.c, 1); if (S.c >= S.l.length) S.c = S.l.length - 1; go(S.c);
		});
		ia.value = S.l[S.c][0]; ib.value = S.l[S.c][1]; if (three) ic.value = S.l[S.c][2] || '';
		paint();
	});
})();
