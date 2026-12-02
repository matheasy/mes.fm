/* Percentage Calculator guide pages (build_percentage_guides.py): the small calculator on each page.
   Plain JS, no jQuery. <div class="pcg-calc" data-kind="of|whatpct|change|diff|reverse|discount|pofp" data-eq="N" data-main="/percentagecalculator">
   .pcg-a / .pcg-b inputs, .pcg-out, .pcg-steps, .pcg-open, and the "your calculations" controls:
   several calculations of the same type, flipped with ‹ ›, + New, × delete, and a compare list. Kept in localStorage
   mes-pcguide:<kind> = {c: current index, l: [[a, b], ...]} (shared by the English and translated pages of that type).
   "Open in the Percentage Calculator" sends every calculation: <main page>?eq=N&a=..&b=..&a=..&b=.. (js/percentagecalculator.js fills them). */
(function () {
	var I = window.PCG_I18N || {}, LANG = document.documentElement.lang || 'en';
	function T(s, v) { s = I[s] || s; for (var k in (v || {})) s = s.split('{' + k + '}').join(v[k]); return s; }
	var COMMA = (1.5).toLocaleString(LANG).indexOf(',') >= 0;
	function num(v) {
		var t = String(v == null ? '' : v).replace(/[\s$%  €£]/g, '').replace(/^(Rp|R\$)/i, '');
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
		}
	};
	function load(k) { try { var d = JSON.parse(localStorage.getItem(k) || 'null'); if (d && Array.isArray(d.l) && d.l.length) return d; } catch (e) {} return null; }
	function store(k, d) { try { localStorage.setItem(k, JSON.stringify(d)); } catch (e) {} }

	Array.prototype.forEach.call(document.querySelectorAll('.pcg-calc'), function (box) {
		var kindName = box.getAttribute('data-kind'), kind = KINDS[kindName], eq = box.getAttribute('data-eq');
		var main = box.getAttribute('data-main') || '/percentagecalculator';
		var ia = box.querySelector('.pcg-a'), ib = box.querySelector('.pcg-b');
		var out = box.querySelector('.pcg-out'), steps = box.querySelector('.pcg-steps'), open = box.querySelector('.pcg-open');
		var prev = box.querySelector('.pcg-prev'), next = box.querySelector('.pcg-next'), add = box.querySelector('.pcg-add'), del = box.querySelector('.pcg-del');
		var pos = box.querySelector('.pcg-pos'), list = box.querySelector('.pcg-list');
		if (!kind || !ia || !ib) return;
		var KEY = 'mes-pcguide:' + kindName;
		var S = load(KEY) || { c: 0, l: [[ia.value, ib.value]] }, saved = !!load(KEY);
		if (S.c >= S.l.length || S.c < 0) S.c = 0;
		function calc(p) { var a = num(p[0]), b = num(p[1]); return (isNaN(a) || isNaN(b)) ? null : { a: a, b: b, r: kind(a, b) }; }
		function save() { if (saved || S.l.length > 1) { saved = true; store(KEY, S); } }
		function paint() {
			var cur = S.l[S.c], x = calc(cur);
			out.textContent = x && x.r ? x.r[0] : (cur[0] && cur[1] ? T('Type two numbers') : '');
			steps.textContent = x && x.r ? x.r[1] : '';
			var ok = S.l.map(calc).filter(function (y) { return y && y.r; });
			var q = ok.map(function (y) { return 'a=' + encodeURIComponent(String(y.a)) + '&b=' + encodeURIComponent(String(y.b)); }).join('&');
			open.href = main + (q ? '?eq=' + eq + '&' + q : '');
			open.textContent = ok.length > 1 ? T('Open all {n} in the Percentage Calculator →', { n: ok.length }) : T('Open in the Percentage Calculator →');
			var n = S.l.length;
			pos.textContent = T('Calculation {i} of {n}', { i: S.c + 1, n: n });
			prev.disabled = next.disabled = n < 2; del.hidden = n < 2;
			list.hidden = n < 2; list.innerHTML = '';
			if (n > 1) {
				var h = document.createElement('p'); h.className = 'pcg-list-h'; h.textContent = T('Your calculations'); list.appendChild(h);
				S.l.forEach(function (p, i) {
					var y = calc(p), b = document.createElement('button');
					b.type = 'button'; b.className = 'pcg-li'; if (i === S.c) b.setAttribute('aria-current', 'true');
					b.textContent = (i + 1) + '.  ' + (p[0] || '…') + ' · ' + (p[1] || '…') + '  →  ' + (y && y.r ? y.r[0] : '–');
					b.addEventListener('click', function () { go(i); });
					list.appendChild(b);
				});
			}
		}
		function go(i) { S.c = (i + S.l.length) % S.l.length; ia.value = S.l[S.c][0]; ib.value = S.l[S.c][1]; save(); paint(); }
		function edit() { S.l[S.c] = [ia.value, ib.value]; save(); paint(); }
		ia.addEventListener('input', edit); ib.addEventListener('input', edit);
		prev.addEventListener('click', function () { go(S.c - 1); });
		next.addEventListener('click', function () { go(S.c + 1); });
		add.addEventListener('click', function () {
			if (S.l.length >= 30) return;
			S.l.splice(S.c + 1, 0, [S.l[S.c][0], S.l[S.c][1]]); saved = true; go(S.c + 1); ib.focus(); ib.select();
		});
		del.addEventListener('click', function () {
			if (S.l.length < 2) return;
			S.l.splice(S.c, 1); if (S.c >= S.l.length) S.c = S.l.length - 1; go(S.c);
		});
		ia.value = S.l[S.c][0]; ib.value = S.l[S.c][1];
		paint();
	});
})();
