/* Percentage Calculator guide pages (build_percentage_guides.py): the small calculator on each page.
   Plain JS, no jQuery. <div class="pcg-calc" data-kind="of|whatpct|change|diff|reverse|discount|pofp" data-eq="N"> with
   .pcg-a / .pcg-b inputs, .pcg-out, .pcg-steps and an .pcg-open link that opens the same numbers in the main calculator
   (/percentagecalculator?eq=N&a=..&b=.., which fills that one calculation there). */
(function () {
	function num(v) {
		v = String(v || '').replace(/[\s$%,]/g, '');
		if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(v)) return NaN;
		return parseFloat(v);
	}
	function f(x) {
		if (!isFinite(x)) return '–';
		var r = Math.round(x * 10000) / 10000;
		return r.toLocaleString('en-US', { maximumFractionDigits: 4 });
	}
	var KINDS = {
		of: function (a, b) { var r = a * b / 100; return [f(r), f(a) + ' ÷ 100 × ' + f(b) + ' = ' + f(a / 100) + ' × ' + f(b) + ' = ' + f(r)]; },
		pofp: function (a, b) { var r = a * b / 100; return [f(r) + '%', f(a) + '% of ' + f(b) + '% = ' + f(a / 100) + ' × ' + f(b) + '% = ' + f(r) + '%']; },
		whatpct: function (a, b) { if (!b) return null; var r = a / b * 100; return [f(r) + '%', f(a) + ' ÷ ' + f(b) + ' × 100 = ' + f(r) + '%']; },
		change: function (a, b) {
			if (!a) return null; var r = (b - a) / a * 100;
			return [(r > 0 ? '+' : '') + f(r) + '% (' + (r > 0 ? 'increase' : r < 0 ? 'decrease' : 'no change') + ')', '(' + f(b) + ' − ' + f(a) + ') ÷ ' + f(a) + ' × 100 = ' + f(r) + '%'];
		},
		diff: function (a, b) {
			if (!(a + b)) return null; var avg = (a + b) / 2, r = Math.abs(a - b) / avg * 100;
			return [f(r) + '%', '|' + f(a) + ' − ' + f(b) + '| ÷ ' + f(avg) + ' × 100 = ' + f(r) + '%'];
		},
		reverse: function (a, b) { if (!b) return null; var r = a / (b / 100); return [f(r), f(a) + ' ÷ ' + f(b / 100) + ' = ' + f(r) + '  (' + f(a) + ' is ' + f(b) + '% of ' + f(r) + ')']; },
		discount: function (a, b) {
			var save = a * b / 100, r = a - save;
			return ['Sale price ' + f(r), 'You save ' + f(a) + ' × ' + f(b) + ' ÷ 100 = ' + f(save) + ', so ' + f(a) + ' − ' + f(save) + ' = ' + f(r)];
		}
	};
	Array.prototype.forEach.call(document.querySelectorAll('.pcg-calc'), function (box) {
		var kind = KINDS[box.getAttribute('data-kind')], eq = box.getAttribute('data-eq');
		var ia = box.querySelector('.pcg-a'), ib = box.querySelector('.pcg-b');
		var out = box.querySelector('.pcg-out'), steps = box.querySelector('.pcg-steps'), open = box.querySelector('.pcg-open');
		if (!kind || !ia || !ib) return;
		function run() {
			var a = num(ia.value), b = num(ib.value), r = (isNaN(a) || isNaN(b)) ? null : kind(a, b);
			out.textContent = r ? r[0] : (ia.value && ib.value ? 'Type two numbers' : '');
			steps.textContent = r ? r[1] : '';
			var qa = String(ia.value).replace(/[\s$,]/g, '').slice(0, 30), qb = String(ib.value).replace(/[\s$,]/g, '').slice(0, 30);
			open.href = '/percentagecalculator' + (r ? '?eq=' + eq + '&a=' + encodeURIComponent(qa) + '&b=' + encodeURIComponent(qb) : '');
		}
		ia.addEventListener('input', run); ib.addEventListener('input', run);
		run();
	});
})();
