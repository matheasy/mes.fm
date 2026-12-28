/* MES Ask -- "type it in words" for the calculators (no AI service, nothing leaves the browser).
 * Turns plain-English requests into what each MES calculator understands:
 *   MESAsk.calc("what is 38 percent of 75")        -> {expr: "38% of 75", said: "38% of 75"}
 *   MESAsk.percent("what percent of 80 is 20")      -> {eq: 1, a: 20, b: 80}   (rows of mes.fm/percentagecalculator)
 *   MESAsk.percent("cuánto es el 15 % de 80", "es") -> {eq: 2, a: 15, b: 80}   (es, pt, id, fr, de: the translated pages; English also works there)
 *   MESAsk.graph("graph a sphere with radius 7", 3) -> {rows: ["x^2 + y^2 + z^2 = 49"], dom: [...], said: ...}
 *   MESAsk.cas("derivative of x^2 sin x")           -> {op: "diff", q: "x^2 sin x", said: ...}
 * Each returns null when the text doesn't look like a request it knows, so the page can fall back to its normal parser.
 * Works in node too: require('./mes.fm/main_js/mes-ask.js'). Tests: node tool_apps_src/mes-ask-tests.js */
(function (root) {
	'use strict';

	/* ---------- number words ---------- */
	var ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
		fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
	var TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
	var SCALES = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
	var FRACW = { half: 0.5, halves: 0.5, third: 1 / 3, thirds: 1 / 3, quarter: 0.25, quarters: 0.25, fourth: 0.25, fourths: 0.25, fifth: 0.2, fifths: 0.2, tenth: 0.1, tenths: 0.1 };
	function wordsToNumbers(s) {
		// "twenty five" -> 25, "one hundred and two" -> 102, "3 million" -> 3000000, "a half" stays (handled by callers)
		var re = /\b((?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|\d+(?:\.\d+)?)(?:[\s-]+(?:and[\s-]+)?(?=(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fourty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion)\b))?)+)\b/gi;
		s = s.replace(/\b(?:a|an)\s+(hundred|thousand|million|billion|trillion)\b/gi, 'one $1'); // "a hundred and fifty six" (speech) -> 156
		return s.replace(re, function (m) {
			var parts = m.toLowerCase().split(/[\s-]+/).filter(function (w) { return w && w !== 'and'; });
			if (parts.length === 1 && /^\d/.test(parts[0])) return m;
			var total = 0, cur = 0, any = false;
			for (var i = 0; i < parts.length; i++) {
				var w = parts[i];
				if (/^\d/.test(w)) { cur += parseFloat(w); any = true; }
				else if (ONES.hasOwnProperty(w)) { cur += ONES[w]; any = true; }
				else if (TENS.hasOwnProperty(w)) { cur += TENS[w]; any = true; }
				else if (w === 'hundred') { cur = (cur || 1) * 100; any = true; }
				else if (SCALES.hasOwnProperty(w)) { total += (cur || 1) * SCALES[w]; cur = 0; any = true; }
				else return m;
			}
			return any ? String(total + cur) : m;
		});
	}

	var NUM = '(-?\\d+(?:\\.\\d+)?(?:e-?\\d+)?)';
	function clean(text) {
		var s = String(text || '').trim().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[−–—]/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
		s = s.replace(/(\d),(?=\d{3}\b)/g, '$1');                    // 1,234 -> 1234
		s = s.replace(/\$\s?(\d)/g, '$1');                             // $50 -> 50
		s = wordsToNumbers(s);
		s = s.replace(/\s+/g, ' ').replace(/[?!]+$/, '').replace(/\.$/, '').trim();
		return s;
	}
	function lead(s) {                                               // strip polite / question openers
		return s.replace(/^(?:hey |ok |okay |please |pls |can you |could you |would you |i want to |i need to |help me |tell me |show me |find |calculate |compute |work out |figure out |evaluate |solve for me |what(?:'s| is| are| does| do)? |how much is |how many is |whats )+/i, '').replace(/\b(?:please|for me|thanks|thank you)\b/gi, '').replace(/\s+/g, ' ').replace(/[ ,=]+$/, '').trim();
	}
	function n(x) { return parseFloat(x); }
	function fmtN(x) { return String(+(+x).toPrecision(12)); }

	/* ---------- arithmetic in words -> expression for mes.fm/calculator ---------- */
	var OPS = [
		[/\bmultiplied by\b|\btimes\b|\bmultiply by\b|\bx(?=\s*\d)/gi, '*'],
		[/\bdivided by\b|\bdivide by\b|\bover\b|\bper\b/gi, '/'],
		[/\bplus\b|\badded to\b|\band\b(?=\s*-?\d)/gi, '+'],
		[/\bminus\b|\bless\b(?! than)/gi, '-'],
		[/\bto the power of\b|\braised to(?: the power(?: of)?)?\b|\bto the\b(?=\s*\d)/gi, '^'],
		[/\bmod(?:ulo)?\b/gi, ' mod '],
		[/\bpercent\b|\bper cent\b|\bpct\b/gi, '%']
	];
	function calc(text) {
		var s = lead(clean(text)).toLowerCase(), s0;
		if (!s || !/\d|\bpi\b|π/.test(s)) return null;
		var m; s0 = s;
		// "x percent of y", "x% of y"
		if ((m = new RegExp('^' + NUM + '\\s*(?:%|percent|per cent)\\s*of\\s*' + NUM + '$').exec(s))) return out(m[1] + '% of ' + m[2]);
		// "x is what percent of y" / "what percent of y is x"
		if ((m = new RegExp('^' + NUM + ' is what (?:%|percent(?:age)?) of ' + NUM + '$').exec(s)) || (m = new RegExp('^(?:what )?(?:%|percent(?:age)?) of ' + NUM + ' is ' + NUM + '$').exec(s)))
			return /of (\S+) is/.test(s) ? out('(' + m[2] + ' / ' + m[1] + ') * 100', '%') : out('(' + m[1] + ' / ' + m[2] + ') * 100', '%');
		// "increase 80 by 15 percent", "80 plus 15 percent", "decrease 80 by 15%"
		if ((m = new RegExp('^(increase|raise|add) ' + NUM + ' by ' + NUM + '\\s*(?:%|percent)$').exec(s))) return out(m[2] + ' + ' + m[3] + '%');
		if ((m = new RegExp('^(decrease|reduce|lower|discount|take) ' + NUM + ' by ' + NUM + '\\s*(?:%|percent)(?: off)?$').exec(s))) return out(m[2] + ' - ' + m[3] + '%');
		if ((m = new RegExp('^' + NUM + '\\s*(?:%|percent) off(?: of)? ' + NUM + '$').exec(s))) return out(m[2] + ' - ' + m[1] + '%');
		// "percent change from a to b"
		if ((m = new RegExp('^(?:the )?(?:percent(?:age)? )?(?:change|increase|decrease|difference) from ' + NUM + ' to ' + NUM + '$').exec(s))) return out('(' + m[2] + ' - ' + m[1] + ') / ' + m[1] + ' * 100', '%');
		// roots / powers in words
		s = s.replace(/\b(?:the )?cube root of\b/g, 'cbrt ').replace(/\b(\d+)(?:st|nd|rd|th) root of (\S+)/g, 'root($1, $2)').replace(/\b(?:the )?(?:square root|sqrt|root) of\b/g, 'sqrt ');
		s = s.replace(/(\S+) squared\b/g, '$1^2').replace(/(\S+) cubed\b/g, '$1^3');
		s = s.replace(/\b(\d+)(?:st|nd|rd|th) root of (\S+)/g, 'root($1, $2)');
		s = s.replace(/\bfactorial of (\S+)/g, '$1!').replace(/(\d+) factorial\b/g, '$1!');
		s = s.replace(/\b(?:sum|total) of ([\d.\s,and]+)$/, function (_, l) { return l.replace(/\s*(?:,|and)\s*/g, ' + '); });
		s = s.replace(/\b(?:average|mean) of ([\d.\s,and]+)$/, function (_, l) { return 'avg(' + l.trim().split(/\s*(?:,|and|\s)\s*/).filter(Boolean).join(', ') + ')'; });
		s = s.replace(/\b(?:the )?(sine|cosine|tangent|sin|cos|tan|log|ln) of (\S+)/g, function (_, f, x) { return { sine: 'sin', cosine: 'cos', tangent: 'tan' }[f] ? { sine: 'sin', cosine: 'cos', tangent: 'tan' }[f] + '(' + x + ')' : f + '(' + x + ')'; });
		s = s.replace(/\bdegrees?\b/g, '');
		// "subtract a from b" / "divide a by b" / "multiply a by b" / "add a to b" / "a into b"
		if ((m = new RegExp('^subtract ' + NUM + ' from ' + NUM + '$').exec(s))) return out(m[2] + ' - ' + m[1]);
		if ((m = new RegExp('^add ' + NUM + ' (?:to|and) ' + NUM + '$').exec(s))) return out(m[1] + ' + ' + m[2]);
		if ((m = new RegExp('^multiply ' + NUM + ' (?:by|and|with) ' + NUM + '$').exec(s))) return out(m[1] + ' * ' + m[2]);
		if ((m = new RegExp('^divide ' + NUM + ' (?:by|into) ' + NUM + '$').exec(s))) return out(m[1] + ' / ' + m[2]);
		if ((m = new RegExp('^(?:the )?(?:product) of ' + NUM + ' and ' + NUM + '$').exec(s))) return out(m[1] + ' * ' + m[2]);
		if ((m = new RegExp('^(?:the )?(?:quotient) of ' + NUM + ' and ' + NUM + '$').exec(s))) return out(m[1] + ' / ' + m[2]);
		if ((m = new RegExp('^(?:the )?(?:difference) (?:of|between) ' + NUM + ' and ' + NUM + '$').exec(s))) return out(m[1] + ' - ' + m[2]);
		if ((m = new RegExp('^half of ' + NUM + '$').exec(s))) return out(m[1] + ' / 2');
		if ((m = new RegExp('^(?:a )?(third|quarter|fifth|tenth) of ' + NUM + '$').exec(s))) return out(m[2] + ' * ' + fmtN(FRACW[m[1]]));
		if ((m = new RegExp('^(double|twice|triple) ' + NUM + '$').exec(s))) return out(m[2] + ' * ' + (m[1] === 'triple' ? 3 : 2));
		var e = s;
		OPS.forEach(function (o) { e = e.replace(o[0], o[1]); });
		e = e.replace(/\s+/g, ' ').trim();
		if (e === s0 && !/[a-z]{3,}/.test(s0.replace(/\b(sqrt|cbrt|root|sin|cos|tan|log|ln|avg|pi|mod|of|e)\b/g, ''))) return null;   // no words translated: let the normal parser take it
		if (/[a-z]{3,}/.test(e.replace(/\b(sqrt|cbrt|root|sin|cos|tan|asin|acos|atan|log|ln|exp|avg|pi|mod|of|abs|round|floor|ceil|fact)\b/g, ''))) return null;   // words we don't understand
		return out(e);
		function out(x, unit) { return { expr: x, unit: unit || '', said: x }; }
	}

	/* ---------- the ten rows of mes.fm/percentagecalculator ---------- */
	// eq 1: A is what % of B | 2: what is A % of B | 3: A is B % of what | 4: % change from A to B | 5: % difference between A and B
	// eq 7: A x B % | 8: A / B % | 9: increase A by B % | 10: decrease A by B %
	function percent(text, lang) {
		if (lang && lang !== 'en') { var rl = percentLang(text, lang); if (rl) return rl; }    // then the English phrasings, which work on every page
		var s = lead(clean(text)).toLowerCase().replace(/\bper cent\b|\bpercentage\b/g, 'percent').replace(/\s*%/g, ' percent').replace(/\s+/g, ' '), m;
		var P = ' ?percent';
		function r(eq, a, b) { return { eq: eq, a: n(a), b: n(b) }; }
		if ((m = new RegExp('^' + NUM + ' is what percent of ' + NUM + '$').exec(s))) return r(1, m[1], m[2]);
		if ((m = new RegExp('^(?:what )?percent of ' + NUM + ' is ' + NUM + '$').exec(s))) return r(1, m[2], m[1]);
		if ((m = new RegExp('^' + NUM + ' (?:out )?of ' + NUM + ' (?:as a|in) percent$').exec(s))) return r(1, m[1], m[2]);
		if ((m = new RegExp('^' + NUM + P + ' of ' + NUM + '$').exec(s))) return r(2, m[1], m[2]);
		if ((m = new RegExp('^' + NUM + ' is ' + NUM + P + ' of what$').exec(s)) || (m = new RegExp('^' + NUM + P + ' of what (?:number )?is ' + NUM + '$').exec(s)))
			return /of what/.test(s) && /^\S+ percent/.test(s) ? r(3, m[2], m[1]) : r(3, m[1], m[2]);
		if ((m = new RegExp('^(?:the )?percent (?:change|increase|decrease) from ' + NUM + ' to ' + NUM + '$').exec(s)) || (m = new RegExp('^(?:increase|decrease|change) from ' + NUM + ' to ' + NUM + '$').exec(s))) return r(4, m[1], m[2]);
		if ((m = new RegExp('^(?:going |went |go )?(?:from )?' + NUM + ' to ' + NUM + '(?: (?:is|as|in))?(?: (?:what|a|the))?(?: percent)?(?: (?:change|increase|decrease|difference|growth|drop))?$').exec(s)) && (/^(?:going |went |go )?from /.test(s) || /percent|change|increase|decrease|growth|drop/.test(s))) return r(4, m[1], m[2]);
		if ((m = new RegExp('^' + NUM + P + ' (?:more|higher|bigger|greater) than ' + NUM + '$').exec(s))) return r(9, m[2], m[1]);
		if ((m = new RegExp('^' + NUM + P + ' (?:less|lower|smaller|fewer) than ' + NUM + '$').exec(s))) return r(10, m[2], m[1]);
		if ((m = new RegExp('^(?:a |an )?' + NUM + P + ' (?:tip|tax|discount|commission|fee) (?:on|of|for) ' + NUM + '$').exec(s))) return r(2, m[1], m[2]);
		// 11: where C sits between A (0%) and B (100%)
		if ((m = new RegExp('^(?:if |when )?' + NUM + ' (?:is|=|equals) 0' + P + ',? (?:and )?' + NUM + ' (?:is|=|equals) 100' + P + ',? (?:then )?(?:what percent (?:is|of the way is) ' + NUM + '|' + NUM + ' is what percent)$').exec(s))) {
			var r11 = r(11, m[1], m[2]); r11.c = n(m[3] != null ? m[3] : m[4]); return r11;
		}
		if ((m = new RegExp('^(?:what percent of the way (?:is )?|where is )' + NUM + ' between ' + NUM + ' and ' + NUM + '$').exec(s))) { var r12 = r(11, m[2], m[3]); r12.c = n(m[1]); return r12; }
		if ((m = new RegExp('^(?:the )?percent difference between ' + NUM + ' and ' + NUM + '$').exec(s))) return r(5, m[1], m[2]);
		if ((m = new RegExp('^(?:increase|raise|add) ' + NUM + ' by ' + NUM + P + '$').exec(s)) || (m = new RegExp('^' + NUM + ' plus ' + NUM + P + '$').exec(s))) return r(9, m[1], m[2]);
		if ((m = new RegExp('^(?:decrease|reduce|lower|discount) ' + NUM + ' by ' + NUM + P + '$').exec(s)) || (m = new RegExp('^' + NUM + ' minus ' + NUM + P + '$').exec(s))) return r(10, m[1], m[2]);
		if ((m = new RegExp('^' + NUM + P + ' off(?: of)? ' + NUM + '$').exec(s))) return r(10, m[2], m[1]);
		if ((m = new RegExp('^' + NUM + ' (?:times|x|\\*) ' + NUM + P + '$').exec(s))) return r(7, m[1], m[2]);
		if ((m = new RegExp('^' + NUM + ' (?:divided by|/) ' + NUM + P + '$').exec(s))) return r(8, m[1], m[2]);
		return null;
	}

	/* ---------- the same ten rows in Spanish, Portuguese, Indonesian, French, German, Hindi, Vietnamese, Turkish, Japanese and Arabic ---------- */
	// MESAsk.percent(text, 'es' | 'pt' | 'id' | 'fr' | 'de' | 'hi' | 'vi' | 'tr' | 'ja' | 'ar'). Accents are ignored (cuanto = cuánto), decimal commas are read (12,5 = 12.5;
	// 1.234,5 and 1 234 = thousands), "por ciento", "por cento", "persen", "pour cent", "Prozent" mean %. Numbers must be written in digits.
	// Each rule = [row, 'ab' | 'ba' (which number is A), pattern]; in a pattern # = a number and % = an optional space + "%". First match wins.
	var LRULES = {
		es: [
			[1, 'ab', '# (?:es|son|representa|representan|supone) (?:que|cual|cuanto|cuantos) (?:%|porcentaje|tanto ?%) (?:de|del|sobre|respecto a|respecto de) #'],
			[1, 'ab', '(?:que|cual es el|cual|cuanto|cuantos) (?:%|porcentaje|tanto ?%) (?:es|son|representa|representan|supone) # (?:de|del|sobre|respecto a|en) #'],
			[1, 'ba', '(?:que|cual es el|cual|cuanto|cuantos) (?:%|porcentaje) de # (?:es|son|representa|representan) #'],
			[1, 'ab', '(?:el )?porcentaje de # (?:sobre|en|respecto a|respecto de) #'],
			[1, 'ab', '# (?:de|sobre) # en (?:%|porcentaje)'],
			[3, 'ab', '# (?:es|son|representa|representan) (?:el |un )?#% (?:de|del) (?:que numero|que cantidad|que|cual numero|cual|cuanto)'],
			[3, 'ba', '(?:el |un )?#% (?:de|del) (?:que numero|que cantidad|que|cual numero|cuanto) (?:es|son|da|seria) #'],
			[5, 'ab', '(?:la )?diferencia (?:porcentual|en %|en porcentaje|%) entre # y #'],
			[5, 'ab', '(?:el )?(?:%|porcentaje) de diferencia entre # y #'],
			[2, 'ab', '(?:(?:cuanto|cual|que) (?:es|son|seria|serian|da) )?(?:el |un )?#% (?:de|del) #'],
			[4, 'ab', '(?:la |el |una? )?(?:variacion|cambio|aumento|disminucion|incremento|descenso|reduccion|subida|bajada|crecimiento)(?: porcentual| en %| en porcentaje| %)? (?:de|desde|del) # (?:a|al|hasta) #'],
			[4, 'ab', '(?:el |la )?(?:%|porcentaje|tasa) de (?:variacion|cambio|aumento|disminucion|incremento|descenso|reduccion|crecimiento) (?:de|desde|del) # (?:a|al|hasta) #'],
			[4, 'ab', '(?:de|desde) # (?:a|hasta) #'],
			[9, 'ab', '(?:aumentar|aumenta|aumente|aumentale|incrementar|incrementa|incremente|subir|sube|suba|sumar|suma|sumale|anadir) (?:a )?# (?:en )?(?:un |el )?#%'],
			[9, 'ab', '# (?:\\+|mas) (?:un |el )?#%'],
			[9, 'ba', '(?:sumar|suma|sumale|anadir|anade|agregar|agrega|aplicar|aplica) (?:un |el )?#% (?:a|al) #'],
			[9, 'ab', '# con (?:un )?(?:aumento|incremento|recargo) (?:del|de un|de) #%'],
			[10, 'ab', '(?:disminuir|disminuye|disminuya|reducir|reduce|reduzca|rebajar|rebaja|bajar|baja|descontar|descuenta) (?:a )?# (?:en )?(?:un |el )?#%'],
			[10, 'ab', '# (?:-|menos) (?:un |el )?#%'],
			[10, 'ba', '(?:restar|resta|restale|quitar|quita|quitale|descontar|descuenta) (?:un |el )?#% (?:a|al|de|del) #'],
			[10, 'ba', '(?:un |el )?(?:descuento|rebaja) (?:del|de un|de) #% (?:a|al|en|sobre|de) #'],
			[10, 'ba', '(?:un |el )?#% de (?:descuento|rebaja) (?:a|al|en|sobre|de) #'],
			[10, 'ab', '# con (?:un )?(?:descuento|rebaja) (?:del|de un|de) #%'],
			[7, 'ab', '# (?:x|\\*|por|veces) #%'],
			[8, 'ab', '# (?:/|entre|dividido (?:por|entre)) #%']
		],
		pt: [
			[1, 'ab', '# (?:e|sao|representa|representam) (?:quantos|qual|que|quanto) (?:%|porcentagem|percentagem|porcento) (?:de|do|da|sobre|em relacao a) #'],
			[1, 'ab', '(?:quantos|qual (?:e )?(?:a )?|que|quanto) (?:%|porcentagem|percentagem) (?:e|sao|representa|representam) # (?:de|do|da|sobre|em) #'],
			[1, 'ab', '(?:qual (?:e )?)?(?:a )?(?:%|porcentagem|percentagem) de # (?:em|sobre|no total de|em relacao a) #'],
			[1, 'ba', '(?:quantos|qual (?:e )?(?:a )?|que|quanto) (?:%|porcentagem|percentagem) de # (?:e|sao|representa|representam|da) #'],
			[1, 'ab', '# (?:de|em|sobre) # em (?:%|porcentagem|percentagem)'],
			[3, 'ab', '# (?:e|sao|representa|representam) (?:o |a )?#% de (?:quanto|que numero|qual numero|qual valor|que valor)'],
			[3, 'ba', '(?:o |a )?#% de (?:quanto|que numero|qual numero|qual valor|que valor) (?:e|sao|da|dao) #'],
			[5, 'ab', '(?:a )?diferenca (?:percentual|em %|em porcentagem|%) entre # e #'],
			[5, 'ab', '(?:a )?(?:%|porcentagem|percentagem) de diferenca entre # e #'],
			[2, 'ab', '(?:(?:quanto|qual|quantos) (?:e|sao|da|dao|sera|seria) )?(?:o |a )?#% (?:de|do|da|sobre) #'],
			[4, 'ab', '(?:a |o |uma? )?(?:variacao|mudanca|aumento|reducao|diminuicao|queda|crescimento|alta|subida|baixa)(?: percentual| em %| em porcentagem| %)? (?:de|desde|do) # (?:para|a|ate|pra) #'],
			[4, 'ab', '(?:a |o )?(?:%|porcentagem|percentagem|taxa) de (?:variacao|mudanca|aumento|reducao|diminuicao|crescimento|queda) (?:de|desde|do) # (?:para|a|ate|pra) #'],
			[4, 'ab', '(?:de|desde) # (?:para|ate|pra) #'],
			[9, 'ab', '(?:aumentar|aumente|aumenta|acrescentar|acrescente|acrescenta|subir|suba|somar|some|soma|reajustar|reajuste) # (?:em )?(?:mais )?#%'],
			[9, 'ab', '# (?:\\+|mais) #%'],
			[9, 'ba', '(?:acrescentar|acrescente|acrescenta|somar|some|soma|adicionar|adicione|adiciona|aplicar|aplique) #% (?:a|ao|em|sobre|de) #'],
			[9, 'ab', '# com (?:um )?(?:aumento|acrescimo|reajuste) de #%'],
			[10, 'ab', '(?:diminuir|diminua|diminui|reduzir|reduza|reduz|baixar|baixe|descontar|desconte|desconta|abater|abata) # (?:em )?#%'],
			[10, 'ab', '# (?:-|menos) #%'],
			[10, 'ba', '(?:tirar|tire|tira|subtrair|subtraia|descontar|desconte|desconta|abater|abata) #% (?:de|do|da|em|sobre) #'],
			[10, 'ba', '(?:um |o )?desconto de #% (?:em|sobre|de|no|na) #'],
			[10, 'ba', '#% de desconto (?:em|sobre|de|no|na) #'],
			[10, 'ab', '# com (?:um )?desconto de #%'],
			[7, 'ab', '# (?:x|\\*|vezes) #%'],
			[8, 'ab', '# (?:/|dividido por) #%']
		],
		id: [
			[1, 'ab', '# (?:adalah |itu |merupakan |sama dengan )?berapa ?% (?:dari|terhadap) #'],
			[1, 'ab', 'berapa ?% (?:dari )?# (?:dari|terhadap) #'],
			[1, 'ba', 'berapa ?% dari # (?:adalah|itu|yaitu) #'],
			[1, 'ab', '(?:persentase|prosentase) # (?:dari|terhadap) #'],
			[1, 'ab', '# (?:dari|per) # (?:dalam|jadi|dalam bentuk|ke) (?:%|persentase)'],
			[3, 'ab', '# (?:adalah |itu |merupakan |sama dengan )?#% dari (?:angka |bilangan |nilai )?berapa'],
			[3, 'ba', '#% dari (?:angka |bilangan |nilai )?berapa (?:adalah |itu |sama dengan )?#'],
			[5, 'ab', '(?:selisih|perbedaan|beda)(?: persen| persentase| %| dalam %)? (?:antara )?# dan #'],
			[2, 'ab', '(?:berapa |berapa nilai |nilai |hasil )?#% dari #(?: (?:adalah |itu |sama dengan )?berapa)?'],
			[4, 'ab', '(?:perubahan|kenaikan|penurunan|peningkatan|pertumbuhan|naik|turun)(?: persen| persentase| %| dalam %)? (?:dari )?# (?:ke|menjadi|jadi|hingga|sampai) #'],
			[4, 'ab', '(?:persentase|prosentase|%) (?:perubahan|kenaikan|penurunan|peningkatan|pertumbuhan) (?:dari )?# (?:ke|menjadi|jadi|hingga|sampai) #'],
			[4, 'ab', 'dari # (?:ke|menjadi|jadi) #'],
			[9, 'ab', '(?:naikkan|naikan|tambah|tambahkan|tingkatkan) # (?:sebesar |dengan |sebanyak )?#%'],
			[9, 'ab', '# (?:\\+|tambah|ditambah|plus|naik) #%'],
			[9, 'ba', '(?:tambahkan|tambah) #% (?:ke|pada|untuk|dari) #'],
			[10, 'ab', '(?:turunkan|kurangi|kurangkan|potong) # (?:sebesar |dengan |sebanyak )?#%'],
			[10, 'ab', '# (?:-|kurang|dikurangi|minus|turun|diskon|potongan|potong) #%'],
			[10, 'ba', '(?:diskon|potongan|potong) #% (?:dari|untuk|pada|atas|harga) #'],
			[7, 'ab', '# (?:x|\\*|kali|dikali|dikalikan) #%'],
			[8, 'ab', '# (?:/|bagi|dibagi|dibagi dengan) #%']
		],
		fr: [
			[1, 'ab', '# (?:represente|representent|est|fait|font|sont|correspond a|correspondent a) (?:quel ?%|quel pourcentage|combien de ?%|combien de pourcentage|quelle proportion|quelle part) (?:de|du|des|sur|par rapport a) #'],
			[1, 'ab', '(?:quel ?%|quel pourcentage|combien de ?%|combien de pourcentage)(?: de)? (?:represente|representent|est|fait|font|sont) # (?:de|du|sur|par rapport a) #'],
			[1, 'ba', '(?:quel ?%|quel pourcentage|combien de ?%) (?:de|du) # (?:est|font|fait|sont|represente|representent) #'],
			[1, 'ab', '(?:le )?pourcentage de # (?:sur|par rapport a|dans) #'],
			[1, 'ab', '# sur # en (?:%|pourcentage)'],
			[3, 'ab', '# (?:est|sont|represente|representent|font|fait|correspond a) (?:les |le )?#% (?:de|du) (?:combien|quel nombre|quoi|quelle valeur|quelle somme)'],
			[3, 'ba', '(?:les |le )?#% (?:de|du) (?:combien|quel nombre|quoi|quelle valeur|quelle somme) (?:font|fait|est|sont|donnent|donne|valent|vaut) #'],
			[5, 'ab', '(?:le |la )?(?:ecart|difference)(?: relatif| relative)?(?: en %| en pourcentage| %)? entre # et #'],
			[5, 'ab', '(?:le )?pourcentage de (?:difference|ecart) entre # et #'],
			[2, 'ab', '(?:(?:combien|que|quel|quels|quelle|ca) (?:font|fait|vaut|valent|est|sont|donne|donnent|represente) )?(?:les |le )?#% (?:de|du|des) #'],
			[4, 'ab', '(?:le |la |une? )?(?:evolution|variation|augmentation|diminution|baisse|hausse|changement|progression|croissance)(?: en %| en pourcentage| %)? (?:de|depuis|du) # (?:a|jusqu a|vers) #'],
			[4, 'ab', '(?:le )?(?:taux|pourcentage) de (?:evolution|variation|augmentation|diminution|baisse|hausse|progression|croissance) (?:de|du|depuis) # (?:a|jusqu a) #'],
			[4, 'ab', '(?:de|depuis) # (?:a|jusqu a) #'],
			[9, 'ab', '(?:augmenter|augmente|augmentez|majorer|majore|majorez|hausser|rehausser) # de #%'],
			[9, 'ab', '# (?:\\+|plus) #%'],
			[9, 'ba', '(?:ajouter|ajoute|ajoutez|appliquer|applique) #% (?:a|au|sur) #'],
			[9, 'ab', '# (?:avec une |apres une )?(?:augmentation|hausse|majoration) de #%'],
			[10, 'ab', '(?:diminuer|diminue|diminuez|reduire|reduis|reduisez|baisser|baisse|baissez|minorer|minore) # de #%'],
			[10, 'ab', '# (?:-|moins) #%'],
			[10, 'ba', '(?:enlever|enleve|enlevez|retirer|retire|retirez|soustraire|soustrais|deduire|deduis) #% (?:a|au|de|du|sur) #'],
			[10, 'ba', '(?:une |la )?(?:remise|reduction|rabais|ristourne|promo|promotion|solde) de #% (?:sur|a|de|au) #'],
			[10, 'ba', '#% de (?:remise|reduction|rabais|ristourne) (?:sur|a|de|au) #'],
			[10, 'ab', '# (?:avec une |apres une )?(?:remise|reduction|baisse|rabais|diminution) de #%'],
			[7, 'ab', '# (?:x|\\*|fois) #%'],
			[8, 'ab', '# (?:/|divise par) #%']
		],
		de: [
			[1, 'ab', '# (?:sind|ist|macht|machen|entspricht|entsprechen|ergibt|ergeben) wie viel ?% (?:von|aus|an) #'],
			[1, 'ab', 'wie viel ?% (?:sind|ist|macht|machen|ergibt|ergeben) # (?:von|aus|an) #'],
			[1, 'ba', 'wie viel ?% von # (?:sind|ist|macht|machen|ergibt|ergeben) #'],
			[1, 'ab', '(?:welcher|der) (?:prozentsatz|anteil)(?: in %)? (?:ist|sind|von|entspricht) # (?:von|aus|an) #'],
			[1, 'ab', '# (?:sind|ist) welcher (?:prozentsatz|anteil) von #'],
			[1, 'ab', '# von # in (?:%|prozentsatz)'],
			[3, 'ab', '# (?:sind|ist|entspricht|entsprechen|ergibt|ergeben) #% von (?:wie viel|was|welcher zahl|welchem wert|welchem betrag)'],
			[3, 'ba', '#% von (?:wie viel|was|welcher zahl|welchem wert|welchem betrag) (?:sind|ist|ergeben|ergibt|machen|macht) #'],
			[5, 'ab', '(?:der |die )?(?:prozentuale[rns]? |relative[rns]? )?(?:unterschied|differenz|abweichung)(?: in %| %)? zwischen # und #'],
			[2, 'ab', '(?:(?:wie viel|was|wieviel) (?:sind|ist|macht|machen|ergeben|ergibt|sind denn) )?#% (?:von|aus) #'],
			[4, 'ab', '(?:die |der |das )?(?:prozentuale[rns]? |relative[rns]? )?(?:veranderung|anderung|steigerung|zunahme|abnahme|anstieg|ruckgang|wachstum|senkung|erhohung|verringerung)(?: in %| %)? von # (?:auf|zu|nach|bis) #'],
			[4, 'ab', 'von # (?:auf|zu|nach) #'],
			[9, 'ab', '# um #% (?:erhohen|erhoht|steigern|gesteigert|vergrossern|anheben|angehoben|erhoht werden)'],
			[9, 'ab', '(?:erhohe|erhohen|steigere|steigern|hebe) # um #%(?: an)?'],
			[9, 'ab', '# (?:\\+|plus|zuzuglich|zzgl\\.?) #%'],
			[9, 'ba', '#% (?:auf|zu) # (?:aufschlagen|addieren|dazurechnen|dazu|hinzufugen|draufrechnen)'],
			[9, 'ab', '# (?:mit|plus) #% aufschlag'],
			[10, 'ab', '# um #% (?:verringern|verringert|reduzieren|reduziert|senken|gesenkt|vermindern|vermindert|kurzen|gekurzt|mindern|gemindert)'],
			[10, 'ab', '(?:verringere|verringern|reduziere|reduzieren|senke|senken|vermindere|vermindern|kurze|kurzen) # um #%'],
			[10, 'ab', '# (?:-|minus|abzuglich|abzgl\\.?|weniger) #%'],
			[10, 'ba', '#% (?:rabatt|nachlass|skonto|abzug|ermassigung) (?:auf|von|bei) #'],
			[10, 'ab', '# (?:mit|abzuglich|nach) #% (?:rabatt|nachlass|skonto|ermassigung)'],
			[10, 'ba', '#% von # (?:abziehen|abgezogen)'],
			[7, 'ab', '# (?:x|\\*|mal) #%'],
			[8, 'ab', '# (?:/|durch|geteilt durch|dividiert durch) #%']
		],
		// Hindi (2026-12-03): nukta dropped (बढ़ाएँ = बढाएं), chandrabindu = anusvara, Devanagari digits read; प्रतिशत / परसेंट / फीसदी = %.
		hi: [
			[1, 'ab', '# # (?:का|की|के) (?:कितना|कितनी|कितने)%(?: (?:है|हैं|होता है|होगा|होगी))?'],
			[1, 'ba', '# (?:में|मे) (?:से )?# (?:कितना|कितनी|कितने)%(?: (?:है|हैं|होता है|होगा))?'],
			[1, 'ab', '# (?:का|की|के) # (?:में|मे|से) (?:कितना|कितनी|कितने)%(?: (?:है|हैं|होता है|होगा))?'],
			[3, 'ab', '# (?:किस|कौन सी|कौनसी) (?:संख्या|नंबर|अंक|रकम|राशि) (?:का|की|के) #%(?: (?:है|हैं|होता है|होगा))?'],
			[3, 'ab', '# (?:कितने|कितनी) (?:का|की|के) #%(?: (?:है|हैं|होता है|होगा))?'],
			[3, 'ba', '(?:किस|कौन सी|कौनसी) (?:संख्या|नंबर|अंक|रकम|राशि) (?:का|की|के) #% # (?:है|हैं|होता है|होगा)'],
			[5, 'ab', '# (?:और|व|तथा) # (?:में|के बीच|का|की)(?: कितना| कितनी| क्या)?(?: %)? (?:अंतर|अन्तर|फर्क)(?: (?:कितना|क्या))?(?: (?:है|होगा))?'],
			[5, 'ab', '%? ?(?:अंतर|अन्तर|फर्क) # (?:और|व|तथा) #(?: (?:में|के बीच))?'],
			[2, 'ba', '# (?:का|की|के) #%(?: (?:कितना|कितनी|कितने|क्या)(?: (?:है|हैं|होगा|होगी|होता है|होती है))?)?'],
			[4, 'ab', '# से # (?:तक )?(?:का |की |में )?(?:कितना |कितनी |कितने )?(?:% ?)?(?:बदलाव|परिवर्तन|बढोतरी|बढोत्तरी|वृद्धि|बढत|कमी|गिरावट|घटोतरी)(?: (?:कितना|कितनी|क्या)(?: (?:है|हुआ|हुई))?)?'],
			[4, 'ab', '(?:% ?)?(?:बदलाव|परिवर्तन|बढोतरी|वृद्धि|कमी|गिरावट) # से #(?: तक)?'],
			[4, 'ab', '# से #(?: तक)?'],
			[9, 'ab', '# (?:को|में|पर) #%(?: से)? (?:बढाएं|बढाओ|बढाइए|बढाइये|बढाना|बढा दें|बढा दो|बढाकर|बढने पर|जोडें|जोडो|जोडना|जोड दें)'],
			[9, 'ab', '# (?:पर|में) #% (?:की )?(?:बढोतरी|वृद्धि|इजाफा|बढत)'],
			[9, 'ab', '# (?:\\+|प्लस|जमा) #%'],
			[9, 'ba', '#% (?:जोडें|जोडो|जोड दें) # (?:में|पर)'],
			[10, 'ab', '# (?:को|में से|से|पर) #%(?: से)? (?:घटाएं|घटाओ|घटाइए|घटाना|घटा दें|घटा दो|घटाकर|घटने पर|कम करें|कम करो|कम करना|कम कर दें)'],
			[10, 'ab', '# (?:पर|में) #% (?:की )?(?:छूट|डिस्काउंट|कटौती|कमी)'],
			[10, 'ba', '#% (?:की )?(?:छूट|डिस्काउंट|कटौती) # (?:पर|में)?'],
			[10, 'ab', '# (?:-|माइनस) #%'],
			[7, 'ab', '# (?:x|\\*|गुणा|गुणे|गुना) #%'],
			[8, 'ab', '# (?:/|भाग|बटा|विभाजित) #%']
		],
		// Vietnamese: accents dropped (phần trăm = phan tram), đ = d; "phần trăm" = %.
		vi: [
			[1, 'ab', '# (?:la|bang|chiem|duoc) (?:bao nhieu|may) ?% (?:cua|so voi|tren|trong) #'],
			[1, 'ba', '(?:bao nhieu|may) ?% (?:cua|trong) # (?:la|bang) #'],
			[1, 'ab', '# (?:tren|trong|cua) # (?:la|bang|chiem|duoc) (?:bao nhieu|may) ?%'],
			[1, 'ab', '(?:ti|ty) le(?: %)? (?:cua )?# (?:so voi|tren|trong) #'],
			[3, 'ab', '# (?:la|bang|chiem) #% (?:cua )?(?:so nao|bao nhieu|gia tri nao|so bao nhieu|may)'],
			[3, 'ba', '#% (?:cua )?(?:so nao|bao nhieu|gia tri nao|so bao nhieu) (?:la|bang) #'],
			[5, 'ab', '(?:su |do )?(?:chenh lech|khac biet|khac nhau)(?: %| ti le| ty le)? (?:giua )?# (?:va|voi) #'],
			[2, 'ab', '#% (?:cua|trong) #(?: (?:la|bang) (?:bao nhieu|may))?'],
			[4, 'ab', '(?:% )?(?:thay doi|tang|giam|bien dong|tang truong|tang giam)(?: %| bao nhieu %| bao nhieu)? (?:tu )?# (?:den|len|xuong|thanh|toi|sang) #(?: (?:la )?(?:bao nhieu %|bao nhieu))?'],
			[4, 'ab', 'tu # (?:den|len|xuong|thanh|toi) #(?: (?:tang|giam|thay doi)(?: bao nhieu)?(?: %)?)?'],
			[9, 'ab', '(?:tang|cong|nang|cong them) # (?:(?:them|len|len them) )?#%'],
			[9, 'ab', '# (?:\\+|cong|them|cong them|tang) #%'],
			[9, 'ba', '(?:cong|them|cong them) #% (?:vao|cho) #'],
			[10, 'ab', '(?:giam|bot|tru|ha) # (?:(?:di|xuong|bot|di bot) )?#%'],
			[10, 'ba', '(?:giam gia|giam|chiet khau|khuyen mai|sale|discount) #% (?:cho|tren|cua|tu|o) #'],
			[10, 'ab', '# (?:giam gia|giam|chiet khau|-|tru|bot|tru di|sale) #%'],
			[7, 'ab', '# (?:x|\\*|nhan|nhan voi) #%'],
			[8, 'ab', '# (?:/|chia|chia cho) #%']
		],
		// Turkish: ı = i, accents dropped; suffixes after numbers kept only where they matter (80'den -> 80 den, 75'e -> 75 e, 80'de -> 80 de,
		// 80'in -> 80); "yüzde 15" and "%15" -> 15%.
		tr: [
			[1, 'ab', '# (?:sayisi )?# (?:sayisinin |degerinin )?yuzde (?:kac|kaci|kacidir|kac eder|kacini olusturur|kacina esittir)'],
			[1, 'ba', '# de # yuzde (?:kac|kaci|kacidir)(?: eder| tutar)?'],
			[1, 'ab', '# (?:sayisi )?# (?:sayisinin |degerinin )?yuzdesi (?:nedir|kac|kactir)'],
			[3, 'ab', '# (?:hangi|ne) (?:sayinin |degerin |rakamin )?#%(?: kadari| kadaridir)?'],
			[3, 'ba', '#% # olan (?:sayi|deger|rakam)(?: kac| nedir| kactir)?'],
			[5, 'ab', '# (?:ile|ve) # (?:arasindaki|arasinda) (?:yuzde |yuzdelik )?fark(?: (?:nedir|kac|ne kadar))?'],
			[5, 'ab', '(?:yuzde |yuzdelik )?fark # (?:ile|ve) #'],
			[4, 'ab', '# den # e (?:yuzde )?(?:degisim|degisme|artis|azalis|dusus|degisimi|artisi|azalisi)(?: (?:nedir|kac|ne kadar|kactir|yuzde kac))?'],
			[4, 'ab', '# (?:degerinden|sayisindan) # (?:degerine|sayisina) (?:yuzde )?(?:degisim|artis|azalis)'],
			[4, 'ab', '# den # e(?: (?:yuzde kac|kac))?'],
			[9, 'ab', '# (?:e )?#% (?:zam|artis|ekle|ekleyin|ilave|kdv|kdv ekle)'],
			[9, 'ab', '# (?:degerini |sayisini |fiyati |fiyatini )?#% (?:artir|artirin|arttir|arttirin|yukselt|zam yap|ekle|artirilmis|arttirilmis|fazlasi)'],
			[9, 'ab', '# (?:\\+|arti) #%(?: kdv)?'],
			[10, 'ab', '# (?:e )?#% (?:indirim|iskonto|azalis)'],
			[10, 'ab', '# (?:degerini |sayisini |fiyatini |fiyati )?#% (?:azalt|azaltin|dusur|dusurun|indir|indirim yap|eksilt|iskonto yap)'],
			[10, 'ba', '#% indirim(?:le| ile)? #'],
			[10, 'ab', '# (?:-|eksi) #%'],
			[2, 'ba', '# (?:sayisinin |degerinin |tutarinin )?#%(?: kadari)?(?: (?:kac|kactir|ne kadar|ne kadardir|kac eder|nedir|eder|kac yapar))?'],
			[7, 'ab', '# (?:x|\\*|carpi|kere) #%'],
			[8, 'ab', '# (?:/|bolu) #%']
		],
		// Japanese: full-width digits, ％ and spaces normalised away (all spaces removed); パーセント = %; N割 = N×10%.
		ja: [
			[1, 'ab', '#(?:は|が)#(?:の|に対して|に対する|のうち)(?:何|なん)%(?:ですか|か|になる|になりますか)?'],
			[1, 'ba', '#(?:のうち|の中で|中)#(?:は|が)(?:何|なん)%(?:ですか|か)?'],
			[1, 'ba', '#に対する#の(?:割合|比率|%)(?:は)?(?:何%|いくつ)?'],
			[3, 'ab', '#(?:は|が)(?:何|なん|いくつ|いくら)の#%(?:ですか|か)?'],
			[3, 'ab', '#(?:が|は)#%(?:にあたる|に当たる|となる|になる)(?:数|元の数|もとの数|値)(?:は)?(?:いくつ|何)?(?:ですか|か)?'],
			[3, 'ba', '#%(?:が|は)#(?:になる|である)(?:数|元の数|もとの数|値)(?:は)?(?:いくつ|何|なに)?(?:ですか|か)?'],
			[5, 'ab', '#と#の?%の?差(?:は)?(?:何%|いくつ)?(?:ですか|か)?'],
			[5, 'ab', '#と#の(?:差は何%|相対差|割合の差)(?:ですか|か)?'],
			[4, 'ab', '#から#(?:へ|まで|に)?(?:の)?(?:増減率|変化率|増加率|減少率|上昇率|下落率|伸び率|値上がり率|値下がり率)(?:は)?(?:何%|いくつ)?(?:ですか|か)?'],
			[4, 'ab', '#から#(?:へ|まで|に)?(?:は|で)?(?:何|なん)%(?:の)?(?:増|減|増加|減少|アップ|ダウン|変化)?(?:ですか|か)?'],
			[9, 'ab', '#(?:を|に)#%(?:増やす|増やすと|増やした値|増し|増|アップ|上げる|上げると|加える|足す|足すと|値上げ|加算)(?:は|と)?(?:いくつ|いくら)?(?:ですか|か)?'],
			[9, 'ab', '#の#%(?:増し|増|アップ|上乗せ|値上げ)(?:は)?(?:いくつ|いくら)?(?:ですか|か)?'],
			[9, 'ab', '#(?:\\+|プラス|たす|足す)#%'],
			[10, 'ab', '#の#%(?:引き|引|オフ|off|割引|値引き|減|ダウン)(?:は)?(?:いくら|いくつ)?(?:ですか|か)?'],
			[10, 'ab', '#(?:を|から)#%(?:減らす|減らすと|減らした値|引く|引くと|下げる|下げると|値引き|割引|オフ|ダウン|減)(?:は|と)?(?:いくつ|いくら)?(?:ですか|か)?'],
			[10, 'ba', '#%(?:オフ|off|引き|割引)(?:の|で)#'],
			[10, 'ab', '#(?:-|マイナス|ひく|引く)#%'],
			[2, 'ba', '#の#%(?:は|って)?(?:いくつ|いくら|何|なに|どれくらい|どのくらい)?(?:ですか|か|になる|になりますか)?'],
			[7, 'ab', '#(?:x|\\*|かける|掛ける)#%(?:は)?(?:いくつ)?'],
			[8, 'ab', '#(?:/|わる|割る)#%(?:は)?(?:いくつ)?']
		],
		// Arabic: harakat, tatweel and hamza seats dropped (أ = ا, ئ = ي), ة = ه, ى = ي; Arabic-Indic digits, ٫ and ٪ read; بالمئة = %; %15 = 15%.
		ar: [
			[1, 'ab', '(?:كم|ما) (?:هي )?(?:نسبه|النسبه(?: الميويه)?)(?: العدد)? ?ل?# (?:من|الي|بالنسبه ل|بالنسبه الي|مقارنه ب) ?#'],
			[1, 'ab', '# (?:تساوي|يساوي|هي|هو|تمثل|يمثل|تشكل|يشكل) (?:كم|اي) (?:%|نسبه)(?: ميويه)? (?:من|ل) ?#'],
			[1, 'ab', 'كم ?% (?:هي |يمثل |تمثل |يساوي |تساوي )?# (?:من|ل) ?#'],
			[3, 'ab', '#(?: (?:هي|هو|تساوي|يساوي|تمثل|يمثل))? #% (?:من )?(?:اي عدد|اي رقم|اي قيمه|كم)'],
			[3, 'ba', '#% (?:من )?(?:اي عدد|اي رقم|اي قيمه|كم) (?:تساوي|يساوي|هي|هو|تعطي) #'],
			[5, 'ab', '(?:ما |كم )?(?:هو )?(?:ال)?فرق(?: الميوي| النسبي| %| بالنسبه الميويه)? بين # و ?#'],
			[4, 'ab', '(?:ما |كم )?(?:نسبه |% ?)?(?:ال)?(?:تغير|تغيير|زياده|نقصان|انخفاض|ارتفاع|نمو|تراجع)(?: الميويه| %)? من # (?:الي|ل|حتي) ?#'],
			[4, 'ab', 'من # (?:الي|حتي) ?#'],
			[9, 'ab', '(?:زد|زيد|اضف|ارفع|زياده) # (?:(?:بنسبه|بمقدار|ب) ?)?#%'],
			[9, 'ba', '(?:اضف|زد) #% (?:الي|ل|علي) ?#'],
			[9, 'ab', '#(?: (?:مع|بعد))? زياده (?:بنسبه |قدرها )?#%'],
			[9, 'ab', '# (?:\\+|زايد) #%'],
			[10, 'ba', '(?:خصم|تخفيض|تنزيل|خفض|اطرح|انقص|نقص) #% (?:علي|من|ل) ?#'],
			[10, 'ab', '(?:انقص|اطرح|خفض|قلل|نقص|خصم) # (?:(?:بنسبه|بمقدار|ب) ?)?#%'],
			[10, 'ab', '#(?: (?:مع|بعد))? (?:خصم|تخفيض) (?:بنسبه |قدره )?#%'],
			[10, 'ab', '# (?:-|ناقص) #%'],
			[2, 'ab', '(?:(?:كم|ما) (?:يساوي|تساوي|هي|هو|يكون|تكون|قيمه) |ما قيمه |احسب )?#% (?:من|ل) ?#'],
			[7, 'ab', '# (?:x|\\*|ضرب|في|مضروب في|مضروبا في) #%'],
			[8, 'ab', '# (?:/|قسمه|علي|مقسوم علي|مقسوما علي) #%']
		]
	};
	// words that only make the request polite, per language (removed from the start / end)
	var LOPEN = {
		es: /^(?:hola |oye |por favor |porfa |calcula(?:r|me)? |calcule |dime |digame |quiero saber |necesito saber |me puedes decir |puedes calcular |ayudame a calcular )+|(?: por favor| gracias)$/,
		pt: /^(?:ola |oi |por favor |calcule |calcular |calcula |me diga |me fala |quero saber |preciso saber |pode calcular |voce pode calcular )+|(?: por favor| obrigad[oa])$/,
		id: /^(?:halo |tolong |mohon |hitunglah |hitung |coba hitung |coba |saya ingin tahu |saya mau tahu )+|(?: ya| dong| tolong| terima kasih)$/,
		fr: /^(?:bonjour |salut |s il (?:te|vous) plait |calcule(?:r|z)? |dis-moi |dites-moi |je veux savoir |je voudrais savoir |peux-tu calculer |pouvez-vous calculer )+|(?: s il (?:te|vous) plait| merci)$/,
		de: /^(?:hallo |hi |bitte |berechne(?:n)? |rechne |rechnen sie |sag mir |sagen sie mir |ich mochte wissen |ich will wissen |kannst du ausrechnen |kannst du berechnen )+|(?: bitte| danke| aus| ausrechnen| berechnen)$/
,
		hi: /^(?:कृपया |बताओ |बताइए |बताइये |बताएं |मुझे बताओ |मुझे बताइए |निकालो |निकालें |गणना करें |हिसाब लगाओ )+|(?: बताओ| बताइए| बताइये| बताएं| निकालो| निकालें| कृपया| धन्यवाद)$/,
		vi: /^(?:tinh |hay tinh |tinh giup |tinh giup toi |cho hoi |cho toi hoi |cho toi biet |toi muon biet |lam on |xin )+|(?: giup| giup toi| giup minh| nhe| nha| a| vay)$/,
		tr: /^(?:lutfen |hesapla |hesaplayin |hesaplar misin |soyle |soyler misin |bana soyle |merhaba )+|(?: lutfen| hesapla| hesaplayin| hesaplar misin| tesekkurler| sagol)$/,
		ja: /^(?:すみません|ちなみに|計算して|教えて)+|(?:を計算して|を計算|を教えて|を求めて|計算して|教えて|求めて|ください|下さい|でしょうか|ですか|か)+$/,
		ar: /^(?:من فضلك |لو سمحت |احسب لي |احسب |اريد ان اعرف |قل لي |اخبرني )+|(?: من فضلك| لو سمحت| شكرا)$/
	};
	// text -> one form: lower case, no accents, digits with a decimal point, every way of saying "percent" as %, no punctuation
	// other scripts' digits and marks -> ASCII: Arabic-Indic, Persian, Devanagari and full-width digits, ٫ ٬ ٪, full-width ％ ＋ － ／ ？ and spaces
	function asciiDigits(s) {
		return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\uFF10-\uFF19]/g, function (c) {
			var n = c.charCodeAt(0); return String(n - (n >= 0xFF10 ? 0xFF10 : n >= 0x0966 ? 0x0966 : n >= 0x06F0 ? 0x06F0 : 0x0660));
		}).replace(/[\u066B\uFF0E]/g, '.').replace(/\u066C/g, '').replace(/\uFF0C/g, ',').replace(/[\u066A\uFF05]/g, '%').replace(/\uFF0B/g, '+')
			.replace(/\uFF0D/g, '-').replace(/\uFF0F/g, '/').replace(/\u3000/g, ' ').replace(/\uFF1F/g, '?').replace(/\uFF01/g, '!').replace(/\uFF08/g, '(').replace(/\uFF09/g, ')');
	}
	var DOTDEC = { hi: 1, ja: 1, ar: 1 };   // languages written 1,234.5 (a comma between digits is a thousands mark)
	function normLang(text, lang) {
		var s = asciiDigits(text || '').toLowerCase();
		if (lang === 'tr') s = s.replace(/ı/g, 'i');
		if (s.normalize) s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
		if (lang === 'ja' && s.normalize) s = s.normalize('NFC');                         // NFD split が into か + ゛: put kana back together
		if (lang === 'vi') s = s.replace(/đ/g, 'd');
		if (lang === 'hi') s = s.replace(/\u093C/g, '').replace(/\u0901/g, '\u0902');
		if (lang === 'ar') s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647');
		s = s.replace(/ß/g, 'ss').replace(/[‘’´`ʼ]/g, "'").replace(/[−–—]/g, '-').replace(/×/g, 'x').replace(/÷/g, '/').replace(/[  ]/g, ' ');
		s = s.replace(/\b(d|l|qu|j)'\s*/g, '$1e ').replace(/\b(s|jusqu)'\s*/g, '$1 ');     // d'augmentation -> de augmentation, s'il, jusqu'à
		s = s.replace(/(?:r\$|us\$|rp\.?|\$|€|£|₹|¥)\s*(?=\d)/g, '').replace(/(\d)\s*(?:€|\$|£|eur|euros?|reais|real|rupiah|dolares|dolars?|dollars?)(?![a-z])/g, '$1');
		if (lang && LRULES[lang] && !/^(es|pt|id|fr|de)$/.test(lang))     // currencies of the 2026-12-03 languages
			s = s.replace(/(\d)\s*(?:₹|₫|円|rs\.?|rupees?|रुपये|रुपए|रु\.?|dong|vnd|tl|₺|lira|ريالا?|ريالات|درهم|دولار|جنيه)(?![a-z])/g, '$1');
		if (lang === 'tr') s = s.replace(/(\d)'([a-z]+)/g, function (m, d, suf) {          // 50'den -> 50 den, 75'e -> 75 e, 80'de -> 80 de, 80'in -> 80
			return d + (/^[dt][ea]n$/.test(suf) ? ' den' : /^[dt][ea]$/.test(suf) ? ' de' : /^y?[ea]$/.test(suf) ? ' e' : '');
		});
		if (DOTDEC[lang]) s = s.replace(/(\d),(?=\d)/g, '$1');                            // 1,200 and 1,20,000 are thousands
		else {
			// thousands: 1.234 / 1.234.567 / 1'234, and 1 234 in French and German (a dot with exactly three digits after it; 0.125 stays a decimal)
			for (var i = 0; i < 3; i++) s = s.replace(/(^|[^\d.,])([1-9]\d{0,2}(?:\d{3})*)[.'](\d{3})(?!\d)/g, '$1$2$3').replace(/(^|[^\d.,])(\d{1,3}) (\d{3})(?!\d)/g, function (m, p, a, b) { return lang === 'fr' || lang === 'de' ? p + a + b : m; });
			s = s.replace(/(\d),(\d)/g, '$1.$2');                                          // 12,5 -> 12.5
		}
		s = s.replace(/\bpor ?cientos?\b|\bpor ?cento\b|\bporcentos?\b|\bpour ?cents?\b|\bprozent\b|\bpersen\b|\bpct\b/g, '%');
		if (lang === 'vi') s = s.replace(/\bphan ?tram\b/g, '%');
		if (lang === 'hi') s = s.replace(/प्रतिशत|परसेंट|पर्सेंट|फीसदी|फीसद/g, '%');
		if (lang === 'ja') s = s.replace(/パーセンテージ|パーセント|ﾊﾟｰｾﾝﾄ/g, '%').replace(/(\d+(?:\.\d+)?)割(?!る|っ)/g, function (m, x) { return String(+(x * 10).toFixed(6)) + '%'; });
		if (lang === 'ar') s = s.replace(/بالميه|بالمايه|في الميه|في المايه/g, '%');
		if (lang === 'tr') s = s.replace(/\byuzde\s*(-?\d+(?:\.\d+)?)/g, '$1%');
		if (lang === 'tr' || lang === 'ar') s = s.replace(/(^|[^\d])%\s?(-?\d+(?:\.\d+)?)/g, '$1$2%');     // %15 -> 15%
		s = s.replace(/\bwieviel\b/g, 'wie viel').replace(/\bberapakah\b/g, 'berapa').replace(/\bque est-ce que\b/g, '').replace(/\bcombien de pour\b/g, 'combien de %');
		s = s.replace(/[¿¡?!;:"«»“”„()।॥؟،؛、。「」『』]/g, ' ').replace(/(\D)\.(?=\s|$)/g, '$1 ').replace(/\.$/, '').replace(/,(?=\s|$)/g, ' ');
		s = s.replace(/(\d)\s+%/g, '$1%').replace(/([^\d\s])%/g, '$1 %').replace(/%(?=[^\s])/g, '% ').replace(/\s+/g, ' ').trim();   // 15 % -> 15%, but "quel %" keeps its space
		if (lang === 'ja') s = s.replace(/\s+/g, '');                                       // Japanese has no spaces between words
		var o = LOPEN[lang]; if (o) for (var k = 0; k < 3; k++) s = s.replace(o, '').trim();
		return s;
	}
	var LRX = {};
	function percentLang(text, lang) {
		var rules = LRULES[lang]; if (!rules) return null;
		var s = normLang(text, lang);
		if (!LRX[lang]) LRX[lang] = rules.map(function (r) { return [r[0], r[1], new RegExp('^' + r[2].replace(/#/g, '(-?\\d+(?:\\.\\d+)?)').replace(/%/g, '\\s?%') + '$')]; });
		for (var i = 0; i < LRX[lang].length; i++) {
			var R = LRX[lang][i], m = R[2].exec(s);
			if (m) return R[1] === 'ab' ? { eq: R[0], a: n(m[1]), b: n(m[2]) } : { eq: R[0], a: n(m[2]), b: n(m[1]) };
		}
		return null;
	}

	/* ---------- shapes and equations in words -> rows for the 2D / 3D graphing calculators ---------- */
	function val(s, words, def) {          // "radius 7", "radius of 7", "r = 7", "with a radius of 7"
		for (var i = 0; i < words.length; i++) {
			var m = new RegExp('\\b' + words[i] + '(?: of| is| =|=|:)?\\s*' + NUM).exec(s);
			if (m) return n(m[1]);
		}
		return def;
	}
	function pt(s, after) {                // "(1, 2, 3)" or "1,2,3" after a word
		var m = new RegExp((after ? after + '\\s*' : '') + '\\(?\\s*' + NUM + '\\s*,\\s*' + NUM + '(?:\\s*,\\s*' + NUM + ')?\\s*\\)?').exec(s);
		return m ? [n(m[1]), n(m[2]), m[3] != null ? n(m[3]) : 0] : null;
	}
	function sq(a, c) { return c ? '(' + a + (c > 0 ? ' - ' + fmtN(c) : ' + ' + fmtN(-c)) + ')^2' : a + '^2'; }
	function box(r) { var b = Math.max(2, Math.ceil(r * 1.25)); return [-b, b, -b, b, -b, b]; }
	function graph(text, dim) {
		var raw = lead(clean(text)), s = raw.toLowerCase(), m;
		var asked = /^(?:graph|plot|draw|sketch|show|make|render|visuali[sz]e)\b/.test(s);
		s = s.replace(/^(?:graph|plot|draw|sketch|show|make|render|visuali[sz]e)\s+(?:me\s+)?(?:an?\s+|the\s+)?/, '');
		var c = pt(s, '(?:centered|centred|center|centre|at)(?: at)?') || [0, 0, 0];
		var r = val(s, ['radius', 'r'], null), d = val(s, ['diameter', 'd'], null); if (r == null && d != null) r = d / 2;
		var h = val(s, ['height', 'h', 'tall'], null), Rr = val(s, ['major radius', 'big radius', 'outer radius', 'r1', 'ring radius', 'distance'], null), rr = val(s, ['minor radius', 'tube radius', 'small radius', 'inner radius', 'thickness', 'r2'], null);
		var X = sq('x', c[0]), Y = sq('y', c[1]), Z = sq('z', c[2]);
		// equations typed after "graph": pass them straight through
		var eq = raw.replace(/^(?:graph|plot|draw|sketch|show)\s+(?:me\s+)?(?:the\s+)?(?:(?:function|equation|curve|surface|line)\s+)?/i, '');
		if (asked && /[=<>]|^[-\d(xyzt]/.test(eq) && /[xyzt]/.test(eq) && !/\b(sphere|circle|cube|cylinder|cone|torus|plane|line|parabola|ellipse|helix|spiral|heart|through)\b/i.test(raw)) {
			var e2 = eq.replace(/\s*\bsquared\b/g, '^2').replace(/\s*\bcubed\b/g, '^3');
			if (!/[=<>]/.test(e2)) e2 = (dim === 3 ? 'z = ' : 'y = ') + e2;
			return { rows: [e2], said: e2 };
		}
		if (dim === 3) {
			if (/\bsphere|ball\b/.test(s)) { r = r || 3; return res([X + ' + ' + Y + ' + ' + Z + ' = ' + fmtN(r * r)], box(r + Math.max.apply(null, c.map(Math.abs))), 'sphere, radius ' + fmtN(r)); }
			if (/\bcube|box\b/.test(s)) { var sd = val(s, ['side', 'edge', 'size', 'length', 's'], 4) / 2; return res(['max(abs(x' + off(c[0]) + '), abs(y' + off(c[1]) + '), abs(z' + off(c[2]) + ')) = ' + fmtN(sd)], box(sd * 1.5), 'cube, side ' + fmtN(sd * 2)); }
			if (/\bcylinder\b/.test(s)) { r = r || 2; h = h || 6; return res([X + ' + ' + Y + ' = ' + fmtN(r * r) + ' {' + fmtN(c[2]) + ' <= z <= ' + fmtN(c[2] + h) + '}'], box(Math.max(r, h)), 'cylinder, radius ' + fmtN(r) + ', height ' + fmtN(h)); }
			if (/\bcone\b/.test(s)) { r = r || 3; h = h || 6; return res(['sqrt(' + X + ' + ' + Y + ') = ' + fmtN(r) + ' (1 - (z' + off(c[2]) + ')/' + fmtN(h) + ') {' + fmtN(c[2]) + ' <= z <= ' + fmtN(c[2] + h) + '}'], box(Math.max(r, h)), 'cone, radius ' + fmtN(r) + ', height ' + fmtN(h)); }
			if (/\btorus|donut|doughnut|ring\b/.test(s)) { var R = Rr || (r && rr ? r : 3), q = rr || (Rr && r ? r : 1); return res(['((' + fmtN(R) + ' + ' + fmtN(q) + ' cos(v)) cos(u), (' + fmtN(R) + ' + ' + fmtN(q) + ' cos(v)) sin(u), ' + fmtN(q) + ' sin(v))'], box(R + q), 'torus, R = ' + fmtN(R) + ', r = ' + fmtN(q)); }
			if (/\bellipsoid\b/.test(s)) { var ea = val(s, ['a'], 4), eb = val(s, ['b'], 3), ec = val(s, ['c'], 2); return res(['x^2/' + fmtN(ea * ea) + ' + y^2/' + fmtN(eb * eb) + ' + z^2/' + fmtN(ec * ec) + ' = 1'], box(Math.max(ea, eb, ec)), 'ellipsoid'); }
			if (/\bparaboloid\b/.test(s)) return res(['z = (x^2 + y^2)/4'], null, 'paraboloid');
			if (/\bsaddle|hyperbolic paraboloid\b/.test(s)) return res(['z = (x^2 - y^2)/4'], null, 'saddle');
			if (/\bhelix|spiral|spring\b/.test(s)) { r = r || 3; var turns = val(s, ['turns'], 3), pitch = val(s, ['pitch'], 1.5); return res(['(' + fmtN(r) + ' cos(t), ' + fmtN(r) + ' sin(t), ' + fmtN(pitch / (2 * Math.PI)) + ' t) {0 <= t <= ' + fmtN(2 * turns) + 'π}'], box(Math.max(r, turns * pitch)), 'helix'); }
			if (/\bplane\b/.test(s)) { var p3 = /(-?\d*\.?\d*)\s*x\s*([+-]\s*\d*\.?\d*)\s*y\s*([+-]\s*\d*\.?\d*)\s*z\s*=\s*(-?\d+\.?\d*)/.exec(s); if (p3) return res([s.slice(s.indexOf(p3[0])).trim()], null, 'plane'); return res(['z = ' + fmtN(val(s, ['z', 'height', 'at'], 0))], null, 'plane'); }
			if ((m = /spherical harmonic.*?\bl\s*=?\s*(\d+).*?\bm\s*=?\s*(-?\d+)/.exec(s)) || /spherical harmonic/.test(s)) { var L = m ? m[1] : 2, Mm = m ? m[2] : 1, Yl = '6 abs(ylm(l, m, v, u))'; var o = res(['l = ' + L, 'm = ' + Mm, '(' + Yl + ' sin(v) cos(u), ' + Yl + ' sin(v) sin(u), ' + Yl + ' cos(v)) {0<=u<=2π, 0<=v<=π}'], [-3, 3, -3, 3, -3, 3], 'spherical harmonic l = ' + L + ', m = ' + Mm); o.meta = { l: [0, 6, 1], m: [-6, 6, 1] }; return o; }
			if (/\bpoint\b/.test(s) && (m = pt(s, ''))) return res(['(' + m.map(fmtN).join(', ') + ')'], null, 'point');
		} else {
			if (/\bcircle\b/.test(s)) { r = r || 3; return res([X + ' + ' + Y + ' = ' + fmtN(r * r)], null, 'circle, radius ' + fmtN(r)); }
			if (/\bellipse\b/.test(s)) { var a2 = val(s, ['a', 'width', 'semi-major axis'], 4), b2 = val(s, ['b', 'semi-minor axis'], 2); return res([X.replace('x', 'x') + '/' + fmtN(a2 * a2) + ' + ' + Y + '/' + fmtN(b2 * b2) + ' = 1'], null, 'ellipse'); }
			if (/\bline\b/.test(s)) {
				var two = /\(\s*(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)\s*\)\s*(?:and|to)\s*\(\s*(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)\s*\)/.exec(s);
				if (two) { var x1 = n(two[1]), y1 = n(two[2]), x2 = n(two[3]), y2 = n(two[4]); if (x1 === x2) return res(['x = ' + fmtN(x1)], null, 'vertical line'); var k = (y2 - y1) / (x2 - x1); return res(['y = ' + fmtN(k) + '(x' + off(x1) + ')' + (y1 ? (y1 > 0 ? ' + ' : ' - ') + fmtN(Math.abs(y1)) : '')], null, 'line through two points'); }
				var sl = val(s, ['slope', 'gradient', 'm'], null), yi = val(s, ['y-intercept', 'intercept', 'b'], 0);
				if (sl != null) return res(['y = ' + fmtN(sl) + 'x' + (yi ? (yi > 0 ? ' + ' : ' - ') + fmtN(Math.abs(yi)) : '')], null, 'line');
			}
			if (/\bparabola\b/.test(s)) { var v = pt(s, 'vertex(?: at)?'); return res([v ? 'y = (x' + off(v[0]) + ')^2' + (v[1] ? (v[1] > 0 ? ' + ' : ' - ') + fmtN(Math.abs(v[1])) : '') : 'y = x^2'], null, 'parabola'); }
			if (/\bheart\b/.test(s)) return res(['(x^2 + y^2 - 1)^3 = x^2 y^3'], null, 'heart');
			if (/\bsine wave|sin wave\b/.test(s)) { var amp = val(s, ['amplitude'], 1), per = val(s, ['period'], 2 * Math.PI); return res(['y = ' + fmtN(amp) + ' sin(' + fmtN(2 * Math.PI / per) + 'x)'], null, 'sine wave'); }
			if (/\bspiral\b/.test(s)) return res(['r = θ/2'], null, 'spiral');
		}
		return null;
		function res(rows, dom, said) { return { rows: rows, dom: dom || null, said: said }; }
	}
	function off(c) { return c ? (c > 0 ? ' - ' + fmtN(c) : ' + ' + fmtN(-c)) : ''; }

	/* ---------- CAS requests ---------- */
	function cas(text) {
		var raw = lead(clean(text)), s = raw.toLowerCase(), m;
		function rest(re) { var k = re.exec(raw); return k ? raw.slice(k.index + k[0].length).trim() : ''; }
		function tidy(x) { return x.replace(/\bsquared\b/gi, '^2').replace(/\bcubed\b/gi, '^3').replace(/\btimes\b/gi, '*').replace(/\bdivided by\b|\bover\b/gi, '/').replace(/\bplus\b/gi, '+').replace(/\bminus\b/gi, '-').replace(/\bto the power of\b/gi, '^').replace(/\bthe square root of\b|\bsquare root of\b/gi, 'sqrt ').trim(); }
		if ((m = /^(?:convert )?(-?\d+(?:\.\d+)?(?:e-?\d+)?)\s*([a-zA-Zµ°'"\/\^\d·*]+(?:\s(?:per|squared|cubed)\s[a-zA-Z]+)?)\s+(?:to|in|into|as)\s+([a-zA-Zµ°'"\/\^\d·*]+(?:\s(?:per|squared|cubed)\s?[a-zA-Z]*)?)$/i.exec(raw)) && !/^\d+$/.test(m[2])) return { op: 'units', q: m[1] + ' ' + m[2] + ' to ' + m[3], said: 'convert ' + m[1] + ' ' + m[2] + ' to ' + m[3] };
		if (/^(?:the )?(?:derivative|differentiate|d\/dx|derive|slope of)\b/.test(s)) {
			var body = rest(/^(?:the )?(?:derivative|differentiate|d\/dx|derive|slope)(?: of)?\s*/i), wrt = /\s+(?:with respect to|wrt|w\.r\.t\.?)\s+([a-z])\s*$/i.exec(body);
			if (wrt) body = body.slice(0, wrt.index);
			return body ? { op: 'diff', q: tidy(body), v: wrt ? wrt[1] : null, said: 'derivative of ' + tidy(body) } : null;
		}
		if (/^(?:the )?(?:integral|integrate|antiderivative|area under)\b/.test(s)) {
			var ib = rest(/^(?:the )?(?:integral|integrate|antiderivative|area under)(?: of| the curve)?\s*/i), lim = /\s+from\s+(\S+)\s+to\s+(\S+)\s*$/i.exec(ib);
			if (lim) ib = ib.slice(0, lim.index);
			ib = ib.replace(/\s*d[xyt]$/, '');
			return ib ? { op: 'integrate', q: tidy(ib), a: lim ? lim[1] : null, b: lim ? lim[2] : null, said: 'integral of ' + tidy(ib) + (lim ? ' from ' + lim[1] + ' to ' + lim[2] : '') } : null;
		}
		if (/^(?:solve|find x|roots of|zeros of)\b/.test(s)) { var sb = tidy(rest(/^(?:solve|find x(?: in| when| if)?|roots of|zeros of)\s*(?:for [a-z]\s*)?:?\s*/i)); return sb ? { op: 'solve', q: sb, said: 'solve ' + sb } : null; }
		var verbs = { factor: 'factor', factorise: 'factor', factorize: 'factor', expand: 'expand', simplify: 'simplify', 'partial fractions of': 'apart' };
		for (var k in verbs) if (s.indexOf(k + ' ') === 0) return { op: 'cas', fn: verbs[k], q: tidy(raw.slice(k.length + 1)), said: k + ' ' + tidy(raw.slice(k.length + 1)) };
		if ((m = /^(?:the )?limit of (.+?) as ([a-z]) (?:goes to|approaches|->|tends to) (\S+)$/i.exec(raw))) return { op: 'cas', fn: 'limit', q: 'limit(' + tidy(m[1]) + ', ' + m[2] + ', ' + m[3].replace(/infinity/i, 'oo') + ')', said: 'limit of ' + tidy(m[1]) + ' as ' + m[2] + ' → ' + m[3] };
		// an equation / inequality in words ("x squared minus 4 = 6") is something to solve, even without the word "solve" (2026-12-12)
		var c0 = calc(text); if (c0) return /[=<>\u2264\u2265\u2260]/.test(c0.expr) ? { op: 'solve', q: c0.expr, said: 'solve ' + c0.said } : { op: 'cas', fn: 'evaluate', q: c0.expr, said: c0.said };
		return null;
	}

	/* ---------- grade questions in words (Final / Midterm Grade Calculators) ----------
	 * MESAsk.grade("if my midterm is forty percent of the course and I have 72 what do I need on it to pass")
	 *   -> {exam: "midterm", cur: 72, w: 40, target: 50, pass: 50, ...}
	 * Fields (null when not said): cur = grade now, w = the exam's weight %, weights = {midterm, final, exam}, target = the grade wanted
	 * (a pass = 50 unless another pass mark is said; letters use the common US scale: A = 93, B+ = 87 ...), score = a score already
	 * known on the exam ("I got 65 on the midterm" / "if I get 70 on the final"), tlabel = "a pass" / "an A" when the target was a word.
	 * exam = "midterm" | "final" | "both" | "exam" | null. said = short words for a preview line. null when nothing grade-like was found. */
	var LETTER_PCT = { 'A+': 97, 'A': 93, 'A-': 90, 'B+': 87, 'B': 83, 'B-': 80, 'C+': 77, 'C': 73, 'C-': 70, 'D+': 67, 'D': 63, 'D-': 60, 'F': 0 };
	function gLetter(l, sign, art) {
		var up = l.toUpperCase();
		if (l !== up) { if (!art) return null; if (up === 'A' && art !== 'an') return null; }   // lowercase letters only after "a / an" ("for a pass" is not an A)
		var s = !sign ? '' : /\+|plus/.test(sign) ? '+' : '-';
		if (up === 'F') s = '';
		return LETTER_PCT.hasOwnProperty(up + s) ? { pct: LETTER_PCT[up + s], label: (up === 'A' || up === 'F' ? 'an ' : 'a ') + up + s } : null;
	}
	function grade(text) {
		var o = clean(text);
		if (!o) return null;
		o = o.replace(/\bmid[\s-]?terms?\b/gi, 'midterm').replace(/\b(?:per ?cent(?:age)?|pct)\b/gi, '%').replace(/(\d)\s+%/g, '$1%')
			.replace(/\bit'?s\b/gi, 'it is').replace(/\bi'?m\b/gi, 'i am').replace(/\bwhat'?s\b/gi, 'what is').replace(/\bi'?ve\b/gi, 'i have').replace(/\bi'?d\b/gi, 'i would')
			.replace(/\bfinals\b/gi, 'final').replace(/\bfinal exam\b/gi, 'final').replace(/\bmidterm exam\b/gi, 'midterm').replace(/\b(?:out of|\/)\s*100\b/gi, '%')
			.replace(/[,;:!?]+/g, ' , ').replace(/\s+/g, ' ').trim();
		var s = o.toLowerCase();
		if (!/\b(?:midterm|final|exam|test|grade|pass(?:ing)?|course|class|marks?|score|semester|term)\b/.test(s)) return null;
		var EX = '(midterm|final|exam|test)', N = '(\\d+(?:\\.\\d+)?)(?!\\d|\\.\\d)', P = '\\s?%', A = '(?:(?:an?|the|my)\\s)?';
		var r = { exam: null, cur: null, w: null, weights: { midterm: null, final: null, exam: null }, target: null, tlabel: '', score: null, pass: null, said: '' };
		var hasMid = /\bmidterm\b/.test(s), hasFin = /\bfinal\b/.test(s);
		r.exam = hasMid && hasFin ? 'both' : hasMid ? 'midterm' : hasFin ? 'final' : /\b(?:exam|test)\b/.test(s) ? 'exam' : null;
		var used = [];   // [start, end] spans already read
		function free(i, j) { for (var k = 0; k < used.length; k++) if (i < used[k][1] && j > used[k][0]) return false; return true; }
		function take(re, fn) {          // run a global regex over s, call fn(match) for every match outside used spans; mark the span used when fn returns true
			re.lastIndex = 0; var m;
			while ((m = re.exec(s))) { if (free(m.index, m.index + m[0].length) && fn(m) !== false) used.push([m.index, m.index + m[0].length]); if (!m[0].length) re.lastIndex++; }
		}
		function exOf(w) { return /midterm/.test(w || '') ? 'midterm' : /final/.test(w || '') ? 'final' : 'exam'; }
		function setW(ex, v) { v = n(v); if (!(v > 0 && v <= 100)) return false; if (r.weights[ex] == null) r.weights[ex] = v; }
		// 1. a pass mark: "the pass mark is 60", "passing is 65", "60 is a pass", "you need 55 to pass" (55 = the mark)
		take(/\bpass(?:ing)?(?: mark| grade| line| score)? (?:is |of |= ?|at )(?:an? )?(\d+(?:\.\d+)?)%?/g, function (m) { r.pass = n(m[1]); });
		take(/(\d+(?:\.\d+)?)%? (?:is |counts as )(?:a |the )?pass(?:ing)?(?: mark| grade)?\b/g, function (m) { r.pass = n(m[1]); });
		take(/\b(?:you )?need (?:an? )?(\d+(?:\.\d+)?)%? (?:overall )?to pass\b/g, function (m) { if (s.slice(Math.max(0, m.index - 2), m.index) === 'i ') return false; r.pass = n(m[1]); });
		// 2. a score already on an exam: "I got 65 on the midterm", "if I get 70 on a 25% final", "my midterm score was 68", "scored 80 in the test"
		take(new RegExp('\\b(?:got|get|scored?|scoring|getting|made|make|earned?|received?)\\s' + A + N + '(?:' + P + ')?\\s(?:on|in)\\s' + A + '(?:' + N + P + '\\s)?' + EX + '\\b', 'g'), function (m) {
			r.score = n(m[1]); if (m[2]) setW(exOf(m[3]), m[2]); r.sexam = exOf(m[3]);
		});
		take(new RegExp('\\b' + EX + '\\s(?:score|mark|grade|result)\\s(?:was|is|of)\\s' + A + N, 'g'), function (m) { r.score = n(m[2]); r.sexam = exOf(m[1]); });
		// 3. the weight: "the midterm is 40% of the course", "final is worth 30%", "counts for 25%", "a 30% midterm", "midterm 40%", "it is 30%"
		take(new RegExp('\\b' + EX + '\\s(?:(?:is|will be|was)\\s)?(?:(?:worth|counts?|counting|weighs?|weighted|makes up|accounts for|carries|takes up)\\s)+(?:for\\s|as\\s|at\\s)?(?:about\\s)?' + N + '(?:' + P + ')?', 'g'), function (m) { return setW(exOf(m[1]), m[2]); });
		take(new RegExp('\\b' + EX + '\\s(?:(?:is|will be|was)\\s)?(?:about\\s)?' + N + P + '(?:\\s(?:of\\s(?:the|my|our)\\s(?:\\w+\\s)?(?:course|class|grade|mark|total|semester|term)))?', 'g'), function (m) { return setW(exOf(m[1]), m[2]); });
		take(new RegExp('\\b' + EX + '\\s(?:(?:is|will be|was)\\s)?(?:about\\s)?' + N + '\\sof\\s(?:the|my|our)\\s(?:\\w+\\s)?(?:course|class|grade|mark|total|semester|term)', 'g'), function (m) { return setW(exOf(m[1]), m[2]); });
		take(new RegExp('\\b' + N + P + '\\s' + EX + '\\b', 'g'), function (m) { return setW(exOf(m[2]), m[1]); });
		take(new RegExp('\\b' + EX + '\\sweight(?:ing)?\\s(?:is\\s|of\\s|=\\s?)?' + N, 'g'), function (m) { return setW(exOf(m[1]), m[2]); });
		take(new RegExp('\\bweight(?:ing)?\\s(?:of\\s' + A + EX + '\\s)?(?:is\\s|of\\s|=\\s?)?' + N, 'g'), function (m) { return setW(exOf(m[1]), m[2]); });
		take(new RegExp('\\b(?:(?:it|which|that)\\s(?:is\\s)?(?:worth|counts?(?:\\sfor)?|weighs|is)|worth|counts?\\sfor|weighs|weighted)\\s(?:about\\s)?' + N + '(?:' + P + ')?(?:\\sof\\s(?:the|my|our)\\s(?:\\w+\\s)?(?:course|class|grade|mark|total|semester|term))?', 'g'), function (m) {
			if (!/%|of /.test(m[0]) && !/worth|count|weigh/.test(m[0])) return false;
			return setW(r.exam === 'midterm' || r.exam === 'final' ? r.exam : 'exam', m[1]);
		});
		// 4. the grade now: "I have 72", "I have a 72 in the class", "my grade is 72", "I am at 68", "72% now", "currently 80", "had 80 before"
		take(new RegExp('\\b(?:i\\s(?:have|had|got)(?:\\sgot)?|i\\sam\\s(?:currently\\s|sitting\\s)?(?:at|on)|sitting\\sat|currently(?:\\s(?:have|at|on))?|(?:my\\s)?(?:current|overall|class|course)(?:\\s(?:grade|mark|average|score))?(?:\\s(?:is|of))?|my\\s(?:grade|mark|average|score)(?:\\s(?:so\\sfar|right\\snow|now|currently|going\\sin))?\\s(?:is|was)|grade\\s(?:so\\sfar|right\\snow|now)(?:\\sis)?)\\s(?:an?\\s)?' + N + '(?:' + P + ')?', 'g'), function (m) { var v = n(m[1]); if (v < 0 || v > 150) return false; r.cur = v; });
		take(new RegExp('\\b' + N + '(?:' + P + ')?\\s(?:right\\snow|now|currently|so\\sfar|at\\sthe\\smoment|before(?:\\sthe\\s' + EX + ')?|going\\sin(?:to)?(?:\\s(?:the|my)\\s' + EX + ')?|in\\sthe\\s(?:class|course))\\b', 'g'), function (m) { if (r.cur != null) return false; r.cur = n(m[1]); });
		// a letter grade now: "I have a B", "currently a C+"
		(function () {
			var re = /\b(?:i (?:have|had)|i am at|currently|i am (?:on|getting)|sitting at)\s(?:(an?)\s)?([A-Fa-f])(\+|-| plus\b| minus\b)?(?![A-Za-z0-9])/gi, m;
			while (r.cur == null && (m = re.exec(o))) {
				if (!free(m.index, m.index + m[0].length)) continue;
				var L = gLetter(m[2], m[3], m[1] && m[1].toLowerCase());
				if (L) { r.cur = L.pct; used.push([m.index, m.index + m[0].length]); }
			}
		})();
		// 5. the grade wanted: letters ("get an A", "keep a B+"), "to pass", numbers ("want 85", "end with 80", "for an 80", "85 overall")
		(function () {
			var re = /\b(?:get|keep|want|for|achieve|aim for|earn|reach|hit|finish with|end (?:up )?with|pull|stay at|bring it up to|raise it to|have|need)\s(?:(an?|the)\s)?([A-Fa-f])(\+|-| plus\b| minus\b)?(?![A-Za-z0-9])/gi, m;
			while ((m = re.exec(o))) {
				if (!free(m.index, m.index + m[0].length)) continue;
				var L = gLetter(m[2], m[3], m[1] && m[1].toLowerCase());
				if (L) { r.target = L.pct; r.tlabel = L.label; used.push([m.index, m.index + m[0].length]); break; }
			}
		})();
		if (r.target == null) take(new RegExp('\\b(?:get|want|keep(?:\\sit)?(?:\\sat|\\sabove)?|achieve|aim\\sfor|earn|reach|hit|finish(?:\\sthe\\s(?:course|class))?\\s(?:with|at|on)|end(?:\\sup)?\\s(?:with|at|on)|target(?:\\sis|\\sof)?|goal(?:\\sis|\\sof)?|for|stay\\s(?:at|above)|bring\\sit\\sup\\sto|raise\\sit\\sto|to\\shave|need\\s(?:an?\\s)?(?:overall|final\\sgrade\\sof))\\s(?:an?\\s|at\\sleast\\s)?' + N + '(?:' + P + ')?(?!\\s?%?\\s(?:on|in)\\s(?:the|my|a|this)\\s' + EX + ')', 'g'), function (m) {
			var v = n(m[1]); if (v < 0 || v > 110) return false; r.target = v;
		});
		if (r.target == null) take(new RegExp('\\b' + N + '(?:' + P + ')?\\s(?:overall|in\\sthe\\s(?:course|class)|for\\sthe\\s(?:course|class|semester|term)|final\\sgrade)\\b', 'g'), function (m) { r.target = n(m[1]); });
		if (r.target == null && /\bpass(?:ing|ed)?\b/.test(s)) { r.target = r.pass != null ? r.pass : 50; r.tlabel = 'a pass'; if (r.pass == null) r.pass = 50; }
		// 6. numbers nobody claimed: "72, final 30%, want 80" style lists
		take(new RegExp(N + '(' + P + ')?', 'g'), function (m) {
			var v = n(m[1]); if (v > 100) return false;
			if (r.cur == null) r.cur = v; else if (r.target == null && r.score == null) r.target = v; else return false;
		});
		var ex = r.exam === 'both' ? (r.sexam === 'midterm' ? 'midterm' : 'final') : r.exam || 'exam';
		r.w = r.weights[ex] != null ? r.weights[ex] : r.weights.exam != null ? r.weights.exam : r.weights.midterm != null ? r.weights.midterm : r.weights.final;
		if (r.cur == null && r.w == null && r.target == null && r.score == null) return null;
		var nm = ex === 'exam' ? 'the exam' : 'the ' + ex, bits = [];
		if (r.cur != null) bits.push('grade now <b>' + fmtN(r.cur) + '%</b>');
		if (r.w != null) bits.push(nm + ' counts <b>' + fmtN(r.w) + '%</b>');
		if (r.score != null) bits.push('scored <b>' + fmtN(r.score) + '%</b> on ' + (r.sexam === 'final' ? 'the final' : r.sexam === 'midterm' ? 'the midterm' : nm));
		if (r.target != null) bits.push('want <b>' + fmtN(r.target) + '%</b>' + (r.tlabel ? ' (' + r.tlabel + ')' : ''));
		r.said = bits.join(' &middot; ');
		delete r.sexam;
		return r;
	}

	/* ---------- other languages for gpa() / bmi(): words are mapped to the English ones the readers know (case and accents kept, so course names stay as typed) ---------- */
	function code2(lang) { return String(lang || 'en').toLowerCase().slice(0, 2); }
	function prepLang(text, lang) {
		var L = code2(lang), s = asciiDigits(String(text || '')).replace(/[。．]/g, '. ').replace(/[，、]/g, ', ').replace(/[；]/g, '; ').replace(/[।॥]/g, '. ').replace(/[¿¡؟]/g, ' ').replace(/،/g, ', ');
		s = s.replace(/([\u3400-\u9fff])(?=[A-Za-z0-9%])/g, '$1 ').replace(/([A-Za-z0-9%+])(?=[\u3400-\u9fff])/g, '$1 ');   // 修15学分 -> 修 15 学分
		if (!DOTDEC[L]) s = s.replace(/(\d),(\d)/g, '$1.$2');                                   // 1,75 m -> 1.75 m (Hindi / Arabic write 1,200 for thousands)
		s = s.replace(/\b([12])\s?m\s?(\d{1,2})\b/g, function (m, a, b) { return a + '.' + (b.length === 1 ? b + '0' : b) + ' m'; });   // 1m75 / 1m7 -> 1.75 m / 1.70 m
		return ' ' + s + ' ';
	}
	function wmap(s, list) {
		list.forEach(function (x) {   // Chinese words have no spaces round them: replace those anywhere
			if (typeof x[0] === 'string') x[0].split('|').forEach(function (w) { if (/[\u3400-\u9fff]/.test(w)) s = s.split(w).join(' ' + x[1] + ' '); });
		});
		list.forEach(function (x) { s = s.replace(typeof x[0] === 'string' ? new RegExp('(^|[\\s,.;:(])(?:' + x[0] + ')(?=[\\s,.;:)!?]|$)', 'gi') : x[0], typeof x[0] === 'string' ? '$1' + x[1] : x[1]); });
		return s;
	}
	var BMI_WORDS = [
		['kil[oó]gram(?:os?|mes?|my?|[oó]w|as?|m)|quilogramas?|quilos?|chilogrammi|chili|kilos?|kgs?|كيلوغرام|كيلو|كغ|كجم|किलोग्राम|किलो|किग्रा', 'kg'],
		['cent[ií]m[eé]tr(?:os?|es?|i)|zentimeter|sentimeter|santimetre|santim|centymetr(?:ów|ow|y)|سنتيمتر|سنتي|سم|सेंटीमीटर|सेमी', 'cm'],
		['m[eé]tr(?:os?|es?|i|y)|meter|metre|metr|mét|متر|मीटर', 'm'],
		['libras?|livres?|libbre|funt(?:ów|ow|y)|pon|رطل|باوند|पाउंड', 'lb'],
		['pi[eé]s|pie|pés|pieds?|piedi|fu(?:ss|ß)|stop[ay]?|kaki|قدم|اقدام|फुट|फीट', 'ft'],
		['pulgadas?|polegadas?|pouces?|pollici|zoll|cali|inci|بوصة|بوصه|انش|इंच', 'in']
	];
	var GPA_WORDS = [
		['cr[eé]ditos?|cr[eé]dits?|学分|क्रेडिट|unidades', 'credits'],
		['promedio|moyenne|m[eé]dia|绩点|平均绩点|जीपीए', 'GPA'],
		['pr[oó]xim[oa]|prochaine?|siguiente|अगले|अगला', 'next'], ['下学期|下个学期', 'next semester'],
		['semestres?|trimestres?|सेमेस्टर|学期', 'semester'],
		['llegar a|alcanzar|obtener|subir a|atteindre|obtenir|chegar a|alcançar|conseguir|达到|提高到|获得', 'get'],
		['cu[aá]nto es|cu[aá]nto vale|combien fait|combien vaut|quanto [eé]|quanto vale', 'what is'],
		['换算成|का', 'to'], ['convertir|convertis|converter|换算|बदलें', 'convert'],
		['qu[eé] necesito|que me faut-il|o que preciso|需要多少|क्या चाहिए', 'what need'],
		['mi|ma|mon|meu|minha|我的|मेरा|मेरी', 'my'], ['con|avec|com|已修', 'with'],
		['y|et|和|及|और|तथा', 'and'], ['en|em|dans', 'in'],
		['es de|est de|es|est|é|है|हैं|是多少|是|हो चुके हैं|कितना है|में', '']
	];
	function bmiLang(text, lang) { return wmap(prepLang(text, lang), BMI_WORDS); }
	function gpaLang(text, lang) {
		var s = wmap(prepLang(text, lang), GPA_WORDS);
		s = s.replace(/(\d+(?:\.\d+)?)\s*(?:पाने|लाने|तक पहुँचने|तक पहुंचने)/g, 'get $1').replace(/\ba\s+(?=GPA\b)/gi, 'to ');   // Hindi: 3.3 पाने = get 3.3; es: 87% a GPA
		return s.replace(/\s+/g, ' ').trim();
	}

	/* ---------- lists in words: "A in calculus 4 credits, B+ in history 3 credits" / "quizzes 88 worth 20%, final 81 worth 30%" ---------- */
	function listPrep(text) {
		var s = clean(text).replace(/\b(?:per ?cent|pct)\b/gi, '%').replace(/(\d)\s+%/g, '$1%').replace(/\bi'?m\b/gi, 'i am').replace(/\bit'?s\b/gi, 'it is').replace(/\bwhat'?s\b/gi, 'what is');
		return s.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
	}
	function listItems(s) { return s.split(/\s*(?:[,;\n]|\band\b|\bthen\b|\bplus\b)\s*/i).map(function (x) { return x.trim(); }).filter(Boolean); }
	var LETTER_TOK = /(?:^|\s)([A-Fa-f])(\+|-|\s?plus\b|\s?minus\b)?(?=\s|$)/;
	function letterIn(x) {   // the letter grade in one list item ("an A in calc", "B+ in history", "a in calc")
		x = x.replace(/\b(?:i got|got|i have|i had|with|had|earned)\s/gi, ' ').replace(/(?:^|\s)an?\s(?=[A-Fa-f](?:\+|-|\s?plus\b|\s?minus\b)?(?:\s|$))/gi, ' ');
		var m = LETTER_TOK.exec(x); if (!m) return null;
		if (m[1] === 'a' && !/^\s*(?:in|for|on)\s/i.test(x.slice(m.index + m[0].length))) return null;   // a lone lowercase "a" is the word, not an A (unless "a in calc")
		var sign = m[2] ? (/\+|plus/i.test(m[2]) ? '+' : '-') : '';
		return { g: m[1].toUpperCase() + (m[1].toUpperCase() === 'F' ? '' : sign), at: m.index, len: m[0].length };
	}
	var CRED = /(\d+(?:\.\d+)?)\s?(?:credits?(?:\s(?:hours?|points?|units?))?|credit-hours?|cr\b|crs\b|hours?\b|hrs?\b|units?\b|ects\b|sch\b)/i;
	function nameOf(x) {
		var m = /\b(?:in|for|on)\s+(?:the\s|my\s)?([a-z][\w&'. -]*?)\s*$/i.exec(x);
		var nm = (m ? m[1] : x).replace(/\b(?:worth|weight(?:ed)?|counts?|credits?|units?|hours?|got|i|have|a|an|the|my|with|grade|score|of|is|was|at|in|for)\b/gi, ' ').replace(/[%\d.:=+-]+/g, ' ').replace(/\s+/g, ' ').trim();
		return nm.length > 40 ? nm.slice(0, 40) : nm.replace(/^./, function (c) { return c.toUpperCase(); });
	}

	/* MESAsk.gpa(text) -> {courses: [{n, g, c}], prior: {gpa, credits}, plan: {target, credits}, conv, said} (fields null / [] when not said)
	 *   "A in calculus 4 credits, B+ in history 3 credits, 87% in chem 3 credits"
	 *   "my GPA is 3.2 with 60 credits, what do I need next semester with 15 credits to get a 3.5"
	 *   "what is 87% as a GPA" / "what GPA is a B+" */
	function gpa(text, lang) {
		if (lang && code2(lang) !== 'en') text = gpaLang(text, lang);
		var s = listPrep(text); if (!s) return null;
		var low = s.toLowerCase(), r = { courses: [], prior: { gpa: null, credits: null }, plan: { target: null, credits: null }, conv: null, said: '' }, m;
		// converting one grade
		if ((m = /^(?:what(?: is)?|convert|turn|change|how much is)?\s*(?:an?\s)?(\d+(?:\.\d+)?%?|[A-Fa-f][+-]?)\s(?:as an?|in|to|into|on the|on a|equals?|is what)\s(?:gpa|grade points?|4\.0(?: scale)?|points)$/i.exec(s)) ||
			(m = /^what (?:gpa|grade point|grade points) (?:is|does|do)?\s?(?:an?\s)?(\d+(?:\.\d+)?%?|[A-Fa-f][+-]?)(?:\s(?:give|get|equal|count as)(?:\s(?:me|you))?)?$/i.exec(s))) {
			r.conv = /^[a-f]/i.test(m[1]) ? m[1].toUpperCase() : m[1]; r.said = 'convert <b>' + r.conv + '</b> to grade points'; return r;
		}
		// cumulative GPA so far, the GPA wanted, credits so far / next
		if ((m = /\b(?:(?:my\s)?(?:current\s|cumulative\s|overall\s|cum\s)?gpa\s(?:is\s|of\s|was\s|=\s?)?(?:a\s)?|i (?:have|am at|got) an?\s)(\d{1,2}(?:\.\d+)?)/i.exec(s)) && +m[1] <= 10 && (/gpa/i.test(m[0]) || /gpa/i.test(low))) r.prior.gpa = n(m[1]);
		else if ((m = /\b(\d{1,2}\.\d+)\s(?:cumulative\s|overall\s|current\s)?gpa\b/i.exec(s))) r.prior.gpa = n(m[1]);
		var tre = /\b(?:get|raise|bring|pull|push|reach|to have|end(?: up)? with|graduate with|target(?: is| of)?|want|aim for|hit|keep|stay (?:at|above))\s(?:(?:it|my gpa|my cumulative gpa|my cum|my overall gpa|that)\s)?(?:up\s|back\s)?(?:to\s)?(?:an?\s|at least\s)?(\d{1,2}(?:\.\d+)?)(?![\d.]|\s?%|\s?credits?|\s(?:cumulative\s|current\s)?gpa\b)/gi;
		while ((m = tre.exec(s))) if (+m[1] <= 10 && +m[1] !== r.prior.gpa) { r.plan.target = n(m[1]); break; }
		var credRe = /(\d+(?:\.\d+)?)\s?(?:credits?(?:\shours?)?|credit-hours?|units?|hours?|hrs?)\b/gi, before;
		while ((m = credRe.exec(s))) {
			before = low.slice(Math.max(0, m.index - 45), m.index + m[0].length + 30);
			var bcl = low.slice(Math.max(0, m.index - 30), m.index).split(/[,.;]/).pop(), acl = low.slice(m.index + m[0].length, m.index + m[0].length + 15).split(/[,.;]/)[0];
			var nextish = /\b(?:next|taking|take|will|going to|upcoming|this (?:semester|term|year)|coming)\b/.test(bcl + ' ' + m[0] + ' ' + acl);
			var afterTxt = low.slice(m.index + m[0].length, m.index + m[0].length + 25);
			if (/^\s*(?:in|for)\s|\bin\s[a-z]/.test(afterTxt) && !/(?:so far|done|completed|earned|taken)/.test(afterTxt)) continue;   // a course's own credits
			if (nextish && r.plan.credits == null) r.plan.credits = n(m[1]);
			else if (r.prior.credits == null && /\b(?:gpa|so far|completed|done|earned|taken|have|with|over|after|across)\b/.test(before)) r.prior.credits = n(m[1]);
		}
		// course list (items with a letter or a % grade)
		listItems(s).forEach(function (x) {
			if ((/\bgpa\b/i.test(x) && !/\b(?:in|for)\s[a-z]/i.test(x)) || /\b(?:what|how|need|want|raise|next|semester|term)\b/i.test(x)) return;
			var L = letterIn(x), c = CRED.exec(x), g = null, rest = x;
			if (L) { g = L.g; rest = x.slice(0, L.at) + ' ' + x.slice(L.at + L.len); }
			else { var p = /(\d+(?:\.\d+)?)\s?%/.exec(x); if (p) { g = p[1]; rest = x.replace(p[0], ' '); } else if (c) { var q = /(?:^|\s)(\d{2,3}(?:\.\d+)?)(?=\s|$)/.exec(x.replace(c[0], ' ')); if (q && +q[1] <= 100) { g = q[1]; rest = x.replace(q[1], ' '); } } }
			if (!g) return;
			if (c) rest = rest.replace(c[0], ' ');
			r.courses.push({ n: nameOf(rest), g: g, c: c ? c[1] : '' });
		});
		if (!r.courses.length && r.prior.gpa == null && r.plan.target == null && r.prior.credits == null && r.plan.credits == null) return null;
		var bits = [];
		if (r.courses.length) bits.push('<b>' + r.courses.length + '</b> ' + (r.courses.length === 1 ? 'course' : 'courses') + ': ' + r.courses.slice(0, 4).map(function (c) { return (c.n ? c.n + ' ' : '') + '<b>' + c.g + (/^\d/.test(c.g) ? '%' : '') + '</b>' + (c.c ? ' (' + c.c + ' cr)' : ''); }).join(', ') + (r.courses.length > 4 ? ', &hellip;' : ''));
		if (r.prior.gpa != null) bits.push('GPA so far <b>' + fmtN(r.prior.gpa) + '</b>');
		if (r.prior.credits != null) bits.push('<b>' + fmtN(r.prior.credits) + '</b> credits so far');
		if (r.plan.target != null) bits.push('want <b>' + fmtN(r.plan.target) + '</b>');
		if (r.plan.credits != null) bits.push('<b>' + fmtN(r.plan.credits) + '</b> credits next');
		r.said = bits.join(' &middot; ');
		return r;
	}

	/* MESAsk.wavg(text) -> {rows: [{n, v, w}], said}: "quizzes 88 worth 20%, labs 92 worth 25%" / "85 with weight 2 and 90 with weight 3" /
	 *   "average of 85, 90 and 72" (equal weights) */
	function wavg(text) {
		var s = listPrep(text).replace(/^(?:what is |find |calculate |work out )?(?:the )?(?:weighted )?(?:average|mean) of\s/i, ''); if (!s) return null;
		var rows = [];
		listItems(s).forEach(function (x) {
			var w = null, m, rest = x;
			if ((m = /\b(?:worth|weight(?:ed)?(?:\s(?:of|is|=))?|counts?(?:\sfor)?|at|x|times)\s(\d+(?:\.\d+)?)\s?%?/i.exec(rest)) || (m = /(\d+(?:\.\d+)?)\s?%\s?(?:of the (?:grade|course|class|total|mark))?(?=\s|$)/i.exec(rest)) || (m = CRED.exec(rest))) { w = m[1]; rest = rest.replace(m[0], ' '); }
			var v = /(?:^|\s)(-?\d+(?:\.\d+)?)(?=\s|$|%)/.exec(rest);
			if (!v) return;
			rows.push({ n: nameOf(rest.replace(v[1], ' ')), v: v[1], w: w == null ? '' : w });
		});
		if (!rows.length || (rows.length === 1 && rows[0].w === '')) return null;
		var any = rows.some(function (x) { return x.w !== ''; });
		if (!any) rows.forEach(function (x) { x.w = '1'; });
		return { rows: rows, said: '<b>' + rows.length + '</b> ' + (rows.length === 1 ? 'row' : 'rows') + ': ' + rows.slice(0, 5).map(function (x) { return (x.n ? x.n + ' ' : '') + '<b>' + x.v + '</b>' + (x.w !== '' ? ' &times; ' + x.w : ''); }).join(', ') + (rows.length > 5 ? ', &hellip;' : '') + (any ? '' : ' (equal weights)') };
	}

	/* MESAsk.bmi(text) -> {kg, cm, said}: "I'm 5 foot 10 and 180 pounds", "5'10 180lbs", "175 cm 70 kg", "1.75 m and 70 kilos", "6 ft, 12 stone 4" */
	function bmi(text, lang) {
		var other = lang && code2(lang) !== 'en';
		if (other) text = bmiLang(text, lang);
		var s = clean(text).toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/\bi'?m\b/g, 'i am'), m, cm = null, kg = null, imp = false;
		if ((m = /(\d)\s?(?:'|ft\b|foot\b|feet\b)\s?(?:(\d{1,2}(?:\.\d+)?)\s?(?:"|''|in\b|inch(?:es)?\b)?)?/.exec(s))) { cm = (n(m[1]) * 12 + (m[2] ? n(m[2]) : 0)) * 2.54; imp = true; s = s.replace(m[0], ' '); }
		else if ((m = /(\d{2,3}(?:\.\d+)?)\s?(?:in\b|inch(?:es)?\b|")/.exec(s))) { cm = n(m[1]) * 2.54; imp = true; s = s.replace(m[0], ' '); }
		else if ((m = /(\d{3}(?:\.\d+)?|\d{2}\.\d+)\s?(?:cm\b|centimet(?:er|re)s?\b)/.exec(s))) { cm = n(m[1]); s = s.replace(m[0], ' '); }
		else if ((m = /\b([12](?:\.\d+)?)\s?(?:m\b|met(?:er|re)s?\b)(?:\s?(\d{1,2})\b(?!\s?(?:kg|kilo|lb|pound|st)))?/.exec(s))) {   // "1 m 75" = 175 cm, but in "1.75 m 70" the 70 is the weight
			var dec = /\./.test(m[1]); cm = n(m[1]) * 100 + (m[2] && !dec ? n(m[2]) : 0); s = s.replace(m[0], dec && m[2] ? ' ' + m[2] + ' ' : ' '); }
		if (cm == null && other && (m = /(?:^|\s)(1\.\d{1,2}|2\.[0-2]\d?)(?=\s|$)/.exec(s))) { cm = n(m[1]) * 100; s = s.replace(m[0], ' '); }       // "mido 1.75 y peso 70"
		if (cm == null && other && (m = /(?:^|\s)(1[2-9]\d|2[0-2]\d)(?=\s|$)/.exec(s))) { cm = n(m[1]); s = s.replace(m[0], ' '); }
		if ((m = /(\d{1,2})\s?(?:st\b|stone\b)\s?(?:(\d{1,2}(?:\.\d+)?)\s?(?:lbs?\b|pounds?\b)?)?/.exec(s))) { kg = (n(m[1]) * 14 + (m[2] ? n(m[2]) : 0)) * 0.45359237; imp = true; }
		else if ((m = /(\d{2,3}(?:\.\d+)?)\s?(?:lbs?\b|pounds?\b)/.exec(s))) { kg = n(m[1]) * 0.45359237; imp = true; }
		else if ((m = /(\d{2,3}(?:\.\d+)?)\s?(?:kgs?\b|kilos?\b|kilograms?\b)/.exec(s))) kg = n(m[1]);
		else if ((m = /\b(?:weigh(?:s|ing)?|weight(?: is)?|at)\s(?:about\s)?(\d{2,3}(?:\.\d+)?)\b/.exec(s)) || (cm != null && (m = /(?:^|\s)(\d{2,3}(?:\.\d+)?)(?=\s|$)/.exec(s)))) kg = imp ? n(m[1]) * 0.45359237 : n(m[1]);
		if (cm != null && !(cm > 50 && cm < 260)) cm = null;
		if (kg != null && !(kg > 10 && kg < 400)) kg = null;
		if (cm == null && kg == null) return null;
		var bits = [];
		if (cm != null) bits.push('height <b>' + (imp ? Math.floor(cm / 30.48 + 1e-9) + ' ft ' + fmtN(Math.round((cm / 2.54 - Math.floor(cm / 30.48 + 1e-9) * 12) * 10) / 10) + ' in' : fmtN(Math.round(cm * 10) / 10) + ' cm') + '</b>');
		if (kg != null) bits.push('weight <b>' + (imp ? fmtN(Math.round(kg / 0.45359237 * 10) / 10) + ' lb' : fmtN(Math.round(kg * 10) / 10) + ' kg') + '</b>');
		return { kg: kg == null ? null : Math.round(kg * 100) / 100, cm: cm == null ? null : Math.round(cm * 10) / 10, imperial: imp, said: bits.join(' &middot; ') };
	}

	/* MESAsk.body(text) -> {kg, cm, imperial, age, sex: 'm'|'f', act: sed|light|mod|very|extra, goal: kg a week (-1 .. 0.5), said} for BMR / TDEE / macros:
	 *   "30 year old man, 5'10, 180 lbs, moderately active" / "45 year old woman, 165 cm, 68 kg, desk job, want to lose weight" */
	function body(text) {
		var s = clean(text).replace(/[’′]/g, "'"), low, m, r = { kg: null, cm: null, imperial: false, age: null, sex: null, act: null, goal: null, said: '' };
		if ((m = /\b(\d{1,2})[\s-]?(?:years?|yrs?|y)[\s-]?(?:old\b|o\b)|\b(\d{1,2})\s?(?:yo|y\/o)\b|\b(?:age|aged|i am|i'm)\s(\d{1,2})(?=\s|,|$)(?!\s?(?:'|ft|foot|feet|cm|kg|lb|pounds?|st|m\b))/i.exec(s))) {
			var a = n(m[1] || m[2] || m[3]); if (a >= 10 && a <= 100) { r.age = a; s = s.slice(0, m.index) + ' , ' + s.slice(m.index + m[0].length); }
		}
		if ((m = /\b(?:man|male|guy|boy|gentleman|he|husband|father|dad)\b/i.exec(s))) r.sex = 'm';
		if ((m = /\b(?:woman|female|girl|lady|she|wife|mother|mom|mum)\b/i.exec(s))) r.sex = r.sex ? null : 'f';
		low = s.toLowerCase();
		r.act = /\b(?:extra(?:emely)? active|athlete|physical job|manual (?:job|labou?r)|twice a day|training twice)\b/.test(low) ? 'extra'
			: /\b(?:very active|6[\s-]?(?:to|-)?\s?7 days|every day|daily exercise|exercise daily|train(?:ing)? daily)\b/.test(low) ? 'very'
			: /\b(?:moderate(?:ly)?(?: active)?|3[\s-]?(?:to|-)?\s?5 days|[345] (?:days|times) a week)\b/.test(low) ? 'mod'
			: /\b(?:light(?:ly)?(?: active)?|1[\s-]?(?:to|-)?\s?3 days|[12] (?:days|times) a week|walk(?:s|ing)? a bit)\b/.test(low) ? 'light'
			: /\b(?:sedentary|desk job|office job|no exercise|don'?t exercise|do not exercise|inactive|sit(?:ting)? all day)\b/.test(low) ? 'sed' : null;
		r.goal = /\blose (?:weight )?fast\b|\bcut hard\b/.test(low) ? -1 : /\blose (?:weight )?slowly\b/.test(low) ? -0.25 : /\b(?:lose|cut|cutting|slim down|drop)\b/.test(low) ? -0.5
			: /\bgain (?:weight )?slowly\b|\blean bulk\b/.test(low) ? 0.25 : /\b(?:gain|bulk|bulking|build muscle|put on)\b/.test(low) ? 0.5 : /\b(?:maintain|keep my weight|stay the same)\b/.test(low) ? 0 : null;
		var b = bmi(s.replace(/\b\d+[\s-]?(?:to|-)?\s?\d* (?:days|times) a week\b/gi, ' '));
		if (b) { r.kg = b.kg; r.cm = b.cm; r.imperial = b.imperial; }
		if (r.kg == null && r.cm == null && r.age == null && r.sex == null && r.act == null && r.goal == null) return null;
		var bits = [], ACT = { sed: 'sedentary', light: 'lightly active', mod: 'moderately active', very: 'very active', extra: 'extra active' };
		if (r.sex) bits.push(r.sex === 'm' ? 'male' : 'female');
		if (r.age != null) bits.push('<b>' + r.age + '</b> years');
		if (b && b.said) bits.push(b.said.replace(/height |weight /g, ''));
		if (r.act) bits.push(ACT[r.act]);
		if (r.goal != null) bits.push(r.goal < 0 ? 'lose ' + (-r.goal) + ' kg a week' : r.goal > 0 ? 'gain ' + r.goal + ' kg a week' : 'keep your weight');
		r.said = bits.join(' &middot; ');
		return r;
	}

	/* ---------- fitness readers (English): one-rep max, pace, calories burned, sleep, heart rate, protein, water ---------- */
	function prepFit(text) { return clean(text).replace(/[’′]/g, "'").replace(/\bi'?m\b/gi, 'i am').replace(/\bit'?s\b/gi, 'it is').replace(/\bmins?\b/gi, 'minutes').replace(/\bhrs?\b/gi, 'hours'); }
	function weightIn(s) {   // "180 lbs" / "80 kg" / "weigh 180 pounds" -> {kg, lb: true|false, at, len} (a unit is needed)
		var m = /(\d{2,3}(?:\.\d+)?)\s?(lbs?|pounds?|kgs?|kilos?|kilograms?)\b/i.exec(s); if (!m) return null;
		var lb = /^l|^p/i.test(m[2]), v = n(m[1]);
		return { kg: Math.round((lb ? v * 0.45359237 : v) * 100) / 100, v: v, lb: lb, at: m.index, len: m[0].length };
	}
	function hhmm(h, mi) { return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
	function clock(x) {      // "7", "7am", "6:30", "11 pm", "23:00", "noon", "midnight" -> "HH:MM"
		if (/^noon$/i.test(x)) return '12:00'; if (/^midnight$/i.test(x)) return '00:00';
		var m = /^(\d{1,2})(?:[:.](\d{2}))?\s?(a\.?m\.?|p\.?m\.?)?$/i.exec(x.trim()); if (!m) return null;
		var h = +m[1], mi = +(m[2] || 0); if (h > 23 || mi > 59) return null;
		if (m[3]) { var pm = /^p/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
		return hhmm(h, mi);
	}
	var TIME_RE = '(\\d{1,2}(?:[:.]\\d{2})?\\s?(?:a\\.?m\\.?|p\\.?m\\.?)?|noon|midnight)';

	/* MESAsk.lift("I benched 225 for 5 reps, I weigh 180 lbs") -> {w, u: 'kg'|'lb'|null, r, lift: bench|squat|deadlift|ohp|null, bw (in u), sex} */
	function lift(text) {
		var s = prepFit(text), low = s.toLowerCase(), m, r = { w: null, u: null, r: null, lift: null, bw: null, sex: null, said: '' };
		if ((m = /\b(?:i\s)?(?:weigh|bodyweight|body weight|bw)\s(?:is\s)?(?:about\s)?(\d{2,3}(?:\.\d+)?)\s?(lbs?|pounds?|kgs?|kilos?)?/i.exec(s))) { r.bw = n(m[1]); if (m[2]) r.u = /^l|^p/i.test(m[2]) ? 'lb' : 'kg'; s = s.replace(m[0], ' '); }
		r.lift = /\bbench(?:ed|ing)?\b/i.test(low) ? 'bench' : /\bsquat/i.test(low) ? 'squat' : /\bdead ?lift/i.test(low) ? 'deadlift' : /\b(?:overhead|military|shoulder) press|\bohp\b/i.test(low) ? 'ohp' : null;
		if ((m = /(\d{1,3}(?:\.\d+)?)\s?(lbs?|pounds?|kgs?|kilos?)?\s?(?:x|×|for|times)\s?(\d{1,2})\b(?:\s?reps?)?/i.exec(s))) { r.w = n(m[1]); r.r = n(m[3]); if (m[2]) r.u = /^l|^p/i.test(m[2]) ? 'lb' : 'kg'; }
		else if ((m = /\b(\d{1,2})\s?(?:x|×)\s?(\d{2,3}(?:\.\d+)?)\s?(lbs?|pounds?|kgs?|kilos?)?/i.exec(s))) { r.r = n(m[1]); r.w = n(m[2]); if (m[3]) r.u = /^l|^p/i.test(m[3]) ? 'lb' : 'kg'; }
		else {
			if ((m = /(\d{2,3}(?:\.\d+)?)\s?(lbs?|pounds?|kgs?|kilos?)\b/i.exec(s))) { r.w = n(m[1]); r.u = /^l|^p/i.test(m[2]) ? 'lb' : 'kg'; }
			if ((m = /\b(\d{1,2})\s?(?:reps?|repetitions|times)\b/i.exec(s))) r.r = n(m[1]);
		}
		if (/\b(?:man|male|guy)\b/i.test(low)) r.sex = 'm'; else if (/\b(?:woman|female|girl|lady)\b/i.test(low)) r.sex = 'f';
		if (r.w == null && r.r == null) return null;
		var u = r.u || '';
		r.said = [r.lift ? { bench: 'bench press', squat: 'squat', deadlift: 'deadlift', ohp: 'overhead press' }[r.lift] : '', r.w != null ? '<b>' + fmtN(r.w) + (u ? ' ' + u : '') + '</b>' : '', r.r != null ? '&times; <b>' + r.r + '</b> reps' : '', r.bw != null ? 'body weight ' + fmtN(r.bw) + (u ? ' ' + u : '') : ''].filter(Boolean).join(' &middot; ');
		return r;
	}

	/* MESAsk.pace("I ran a 5k in 25 minutes") -> {d, du: km|mi, t: "h:mm:ss" | null, p: "m:ss" | null, pu: km|mi} (two of d / t / p) */
	var RACE_M = [[/\bhalf[\s-]?marathon\b/i, 21.0975, 'km'], [/\bmarathon\b/i, 42.195, 'km'], [/\b(\d{1,3})\s?k\b/i, null, 'km'], [/\b(?:a|one)\s?mile\b/i, 1, 'mi']];
	function dur(x) {   // "25 minutes", "1 hour 45 minutes", "1:45:30", "2 hours", "1h45", "25:30" -> seconds
		var m;
		if ((m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(x))) return +m[1] * 3600 + +m[2] * 60 + +m[3];
		if ((m = /^(\d{1,3}):(\d{2})$/.exec(x))) return +m[1] * 60 + +m[2];
		var t = 0, any = false;
		x.replace(/(\d+(?:\.\d+)?)\s?(hours?|h|minutes?|m|seconds?|secs?|s)\b/gi, function (_, v, u) { any = true; t += n(v) * (/^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1); });
		if ((m = /\b(\d+)\s?h\s?(\d{1,2})\b(?!\s?(?:m|s))/i.exec(x))) { any = true; t = +m[1] * 3600 + +m[2] * 60; }
		return any ? Math.round(t) : null;
	}
	function hms(sec, short) { var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), ss = Math.round(sec % 60); return (h || !short ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (ss < 10 ? '0' : '') + ss; }
	function pace(text) {
		var s = prepFit(text).replace(/\bkilomet(?:er|re)s?\b/gi, 'km').replace(/\bmiles?\b/gi, 'mi').replace(/\bmetres?\b|\bmeters?\b/gi, 'm'), m, r = { d: null, du: 'km', t: null, p: null, pu: 'km', said: '' };
		// pace first: "8 minute miles", "8:00 per mile", "5:30/km", "at 8 minute pace", "pace of 9:30"
		if ((m = /(\d{1,2}(?::\d{2})?)\s?(?:minutes?\s)?(?:per|\/|a)\s?(km|mi)\b/i.exec(s)) || (m = /\b(\d{1,2}(?::\d{2})?)[\s-]?minutes?[\s-](km|mi)\b/i.exec(s))) {
			r.p = /:/.test(m[1]) ? m[1] : m[1] + ':00'; r.pu = m[2].toLowerCase(); s = s.replace(m[0], ' ');
		} else if ((m = /\b(?:at\s(?:an?\s)?|pace\s(?:of\s)?)(\d{1,2}(?::\d{2})?)\s?(?:minutes?\s)?pace\b|\bpace\s(?:of\s|is\s)?(\d{1,2}:\d{2})\b/i.exec(s))) { r.p = m[1] || m[2]; if (!/:/.test(r.p)) r.p += ':00'; r.pfree = true; s = s.replace(m[0], ' '); }
		// distance
		for (var i = 0; i < RACE_M.length && r.d == null; i++) if ((m = RACE_M[i][0].exec(s))) { r.d = RACE_M[i][1] != null ? RACE_M[i][1] : n(m[1]); r.du = RACE_M[i][2]; s = s.replace(m[0], ' '); }
		if (r.d == null && (m = /(\d+(?:\.\d+)?)\s?(km|mi|m)\b(?!\s?(?:\/|per))/i.exec(s))) { var u = m[2].toLowerCase(); r.d = u === 'm' ? n(m[1]) / 1000 : n(m[1]); r.du = u === 'mi' ? 'mi' : 'km'; s = s.replace(m[0], ' '); }
		if (r.pfree) r.pu = r.du;   // "10 miles at 8 minute pace" = 8 minutes a mile
		delete r.pfree;
		// time: "in 25 minutes", "in 1:45:30", "sub 2 hours", "under 4 hours", "finish in 3:30"
		if ((m = /\b(?:in|under|sub|below|within|finish(?:ed)? in|time of|took)\s(?:about\s|a\s)?((?:\d+(?:\.\d+)?\s?(?:hours?|h|minutes?|m|seconds?|secs?|s)\b\s?(?:and\s)?)+|\d{1,2}:\d{2}(?::\d{2})?|\d+\s?h\s?\d{1,2})/i.exec(s))) { var sec = dur(m[1].replace(/\band\b/gi, ' ').trim()); if (sec) r.t = hms(sec, true); }
		else if ((m = /\b(\d{1,2}:\d{2}:\d{2})\b/.exec(s))) r.t = m[1];
		var have = (r.d != null) + (r.t != null) + (r.p != null);
		if (!have) return null;
		var dd = r.d != null ? fmtN(Math.round(r.d * 1000) / 1000) + ' ' + r.du : '';
		r.said = [dd ? 'distance <b>' + dd + '</b>' : '', r.t ? 'time <b>' + r.t + '</b>' : '', r.p ? 'pace <b>' + r.p + ' / ' + r.pu + '</b>' : ''].filter(Boolean).join(' &middot; ');
		return r;
	}

	/* MESAsk.burn("I ran 30 minutes at 6 mph and lifted weights for 45 minutes, I weigh 180 lbs") -> {kg, items: [{id, min, days}]} (ids of mes.fm/calories-burned-calculator) */
	var BURN = [
		[/\btrail run/, 'trail'], [/\bjog/, 'jog'], [/\b(?:ran|run|runs|running)\b/, 'run'], [/\bwalk(?:ed|ing)?\s(?:the\s|my\s)?dog/, 'dog'], [/\b(?:brisk(?:ly)?|power)\s?walk/, 'walk-4'], [/\bwalk/, 'walk'],
		[/\bhik/, 'hike'], [/\bstair ?master|stair[\s-]climber/, 'stairm'], [/\b(?:climbed|climbing) stairs|\bstairs\b/, 'stairs'], [/\bspin(?:ning)?\b/, 'spin'], [/\b(?:stationary|exercise) bike|\bpeloton/, 'bike-stat'], [/\bmountain bik/, 'mtb'],
		[/\b(?:bik|cycl|rode)/, 'bike-mod'], [/\bcrossfit/, 'crossfit'], [/\bhiit\b|\bbootcamp/, 'hiit'], [/\bcircuit/, 'circuit'], [/\bpush-?ups|\bsit-?ups|\bcalisthenics/, 'calis'],
		[/\b(?:lift(?:ed|ing)?|weights?|weight training|strength training|gym)\b/, 'weights-v'], [/\belliptical/, 'elliptical'], [/\brow(?:ed|ing|er)\b/, 'row-mod'], [/\bzumba/, 'zumba'], [/\bdanc/, 'dance'],
		[/\baerobics/, 'aerobics'], [/\bjump(?:ing|ed)? rope|\bskipping/, 'jump'], [/\bswim/, 'swim-l'], [/\bkayak/, 'kayak'], [/\bpaddle ?board/, 'sup'], [/\bski(?:ing|ed)?\b/, 'ski-dh'], [/\bsnowboard/, 'snow'],
		[/\bskat/, 'skate-ice'], [/\bbasketball/, 'basket'], [/\b(?:soccer|football)/, 'soccer'], [/\b(?:table tennis|ping pong)/, 'tt'], [/\btennis/, 'tennis-s'], [/\bbadminton/, 'bad'], [/\bvolleyball/, 'vball'],
		[/\bgolf/, 'golf-w'], [/\bbox(?:ing|ed)\b/, 'box'], [/\b(?:karate|judo|taekwondo|martial arts)/, 'martial'], [/\bclimb/, 'climb'], [/\bpickleball/, 'pickle'], [/\b(?:baseball|softball)/, 'baseball'],
		[/\brugby/, 'rugby'], [/\bhockey/, 'hockey'], [/\b(?:squash|racquetball)/, 'squash'], [/\bvacuum/, 'vac'], [/\b(?:clean|housework)/, 'clean'], [/\bgarden/, 'garden'], [/\bmow/, 'mow'], [/\bshovel/, 'shovel'],
		[/\bcook/, 'cook'], [/\b(?:power|vinyasa) yoga|\byoga (?:power|vinyasa)/, 'yoga-p'], [/\byoga/, 'yoga'], [/\bpilates/, 'pilates'], [/\bstretch/, 'stretch'], [/\btai chi/, 'taichi'], [/\bmeditat/, 'med']
	];
	function burn(text) {
		var s = prepFit(text), w = weightIn(s), items = [];
		if (w) s = s.slice(0, w.at) + ' , ' + s.slice(w.at + w.len);
		s.split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b|\bplus\b)\s*/i).forEach(function (part) {
			var low = part.toLowerCase(), id = null, m, k;
			for (k = 0; k < BURN.length; k++) if (BURN[k][0].test(low)) { id = BURN[k][1]; break; }
			var mn = null;
			if ((m = /(\d+(?:\.\d+)?)\s?(hours?|h|minutes?)\b/.exec(low))) mn = n(m[1]) * (/^h/.test(m[2]) ? 60 : 1);
			else if (/\bhalf an hour\b/.test(low)) mn = 30; else if (/\ban hour\b/.test(low)) mn = 60;
			if ((m = /(\d+(?:\.\d+)?)\s?minutes? and (\d+)/.exec(low))) mn = mn;
			if (!id) { if (mn != null && items.length && items[items.length - 1].min == null) items[items.length - 1].min = mn; return; }
			if (id === 'run' || id === 'walk') {
				var sp = null;
				if ((m = /(\d+(?:\.\d+)?)\s?(?:mph|miles? (?:an|per) hour)/.exec(low))) sp = n(m[1]);
				else if ((m = /(\d+(?:\.\d+)?)\s?(?:km\/h|kph|kmh|km per hour)/.exec(low))) sp = n(m[1]) / 1.609344;
				else if ((m = /(\d{1,2})(?::(\d{2}))?[\s-]?(?:minutes?[\s-])?(?:per |\/|a )?miles?\b/.exec(low)) && id === 'run') sp = 60 / (+m[1] + (+m[2] || 0) / 60);
				if (id === 'run') { var R = [5, 6, 7, 8, 10], best = 6; if (sp) R.forEach(function (x) { if (Math.abs(60 / x - 60 / sp) < Math.abs(60 / best - 60 / sp)) best = x; });  id = 'run-' + best; }
				else id = sp == null ? 'walk-3' : sp < 2.5 ? 'walk-slow' : sp < 3.5 ? 'walk-3' : 'walk-4';
			}
			var days = /\bevery ?day\b|\bdaily\b|\b7 days\b/.test(low) ? 7 : (m = /(\d)\s?(?:times|days|x)\s?(?:a|per)\s?week/.exec(low)) ? +m[1] : /\btwice a week\b/.test(low) ? 2 : /\bonce a week\b/.test(low) ? 1 : 1;
			items.push({ id: id, min: mn, days: days });
		});
		items.forEach(function (x) { if (x.min == null) x.min = 30; x.min = Math.max(1, Math.min(1440, Math.round(x.min))); });
		if (!items.length && !w) return null;
		return { kg: w ? w.kg : null, lb: w ? w.lb : false, items: items };
	}

	/* MESAsk.sleep("I need to wake up at 6:30") -> {mode: wake|bed|now, time: "HH:MM"} */
	function sleep(text) {
		var s = prepFit(text).toLowerCase(), m;
		if (/\b(?:going to (?:bed|sleep)|go to (?:bed|sleep)|fall asleep|sleep|bed)\s(?:right\s)?now\b|\bif i (?:sleep|go to bed) now\b/.test(s)) return { mode: 'now', time: null, said: 'going to bed <b>now</b>' };
		var bed = /\b(?:bed|bedtime|go to sleep|going to sleep|fall asleep|sleep at|asleep at|sleep by|in bed by|turn in)\b/.test(s), wake = /\b(?:wake|waking|get up|getting up|alarm|be up|up at|up by)\b/.test(s);
		if ((m = new RegExp('\\b(?:wake(?: up)?|waking(?: up)?|get(?:ting)? up|alarm(?: is)?(?: set)?(?: for)?|be up|up)\\s(?:at|by|for)?\\s?' + TIME_RE, 'i').exec(s)) && clock(m[1])) return { mode: 'wake', time: clock(m[1]), said: 'wake up at <b>' + clock(m[1]) + '</b>' };
		if ((m = new RegExp('\\b(?:bed|bedtime(?: is)?|sleep|asleep|turn in)\\s(?:at|by|around)?\\s?' + TIME_RE, 'i').exec(s)) && clock(m[1])) return { mode: 'bed', time: clock(m[1]), said: 'bedtime <b>' + clock(m[1]) + '</b>' };
		if ((m = new RegExp('\\b(?:at|by)\\s' + TIME_RE, 'i').exec(s)) && clock(m[1]) && (bed || wake)) return { mode: wake && !bed ? 'wake' : 'bed', time: clock(m[1]), said: (wake && !bed ? 'wake up at <b>' : 'bedtime <b>') + clock(m[1]) + '</b>' };
		return null;
	}

	/* MESAsk.heart("I am 40 and my resting heart rate is 60") -> {age, rest, max} */
	function heart(text) {
		var s = clean(text), r = { age: null, rest: null, max: null }, m;
		if ((m = /\b(?:max(?:imum)?|peak)\s(?:heart rate|hr|pulse)?\s?(?:is|of)?\s?(\d{3})\b|\b(\d{3})\s?(?:bpm)?\s?(?:max|maximum)\b/i.exec(s))) { r.max = n(m[1] || m[2]); s = s.replace(m[0], ' '); }
		if ((m = /\b(?:resting|rhr|rest)\s(?:heart rate|hr|pulse)?\s?(?:is|of|at)?\s?(?:about\s)?(\d{2,3})\b|\b(\d{2,3})\s?(?:bpm)?\s?(?:resting|at rest)\b/i.exec(s))) { r.rest = n(m[1] || m[2]); s = s.replace(m[0], ' '); }
		if ((m = /\b(\d{2})[\s-]?(?:years?|yrs?)[\s-]?old\b|\b(\d{2})\s?yo\b|\b(?:age|aged|i am)\s(\d{2})\b/i.exec(s))) r.age = n(m[1] || m[2] || m[3]);
		if (r.rest != null && !(r.rest >= 30 && r.rest <= 120)) r.rest = null;
		if (r.max != null && !(r.max >= 120 && r.max <= 230)) r.max = null;
		if (r.age == null && r.rest == null && r.max == null) return null;
		r.said = [r.age != null ? 'age <b>' + r.age + '</b>' : '', r.rest != null ? 'resting <b>' + r.rest + '</b> bpm' : '', r.max != null ? 'max <b>' + r.max + '</b> bpm' : ''].filter(Boolean).join(' &middot; ');
		return r;
	}

	/* MESAsk.protein / water = body() + their own extras */
	function protein(text) {
		var r = body(text), low = clean(text).toLowerCase(), g = null, d = null;
		g = /\bbreast ?feeding|\bnursing\b/.test(low) ? 'bf' : /\bpregnan/.test(low) ? 'preg' : /\b(?:build|gain|put on) (?:some )?muscle|\bbulk|\bbodybuild/.test(low) ? 'muscle'
			: /\b(?:lose|cut|cutting|lose fat|drop)\b/.test(low) ? 'cut' : /\b(?:runner|cyclist|marathon|triathl|endurance|swimmer)/.test(low) ? 'endurance' : r && r.age >= 65 ? 'older' : /\b(?:exercise|work out|workout|active|gym|train)/.test(low) ? 'active' : null;
		d = /\bvegan\b/.test(low) ? 'vegan' : /\bvegetarian\b/.test(low) ? 'veg' : null;
		if (!r && !g && !d) return null;
		r = r || { kg: null, cm: null, said: '' }; r.goal = g; r.diet = d;
		r.said = [r.kg != null ? '<b>' + fmtN(r.imperial ? Math.round(r.kg / 0.45359237) : r.kg) + (r.imperial ? ' lb' : ' kg') + '</b>' : '', g ? { bf: 'breastfeeding', preg: 'pregnant', muscle: 'build muscle', cut: 'lose fat', endurance: 'endurance', older: 'over 65', active: 'active' }[g] : '', d ? (d === 'veg' ? 'vegetarian' : 'vegan') : ''].filter(Boolean).join(' &middot; ');
		return r;
	}
	function water(text) {
		var r = body(text), low = prepFit(text).toLowerCase(), m, ex = null, cl = null, st = null;
		if ((m = /\b(?:exercise|work out|workout|train|run|walk|gym|play)\w*\s(?:for\s)?(?:about\s)?(\d+(?:\.\d+)?)\s?(hours?|minutes?)/.exec(low)) || (m = /(\d+(?:\.\d+)?)\s?(hours?|minutes?)\s(?:of\s)?(?:exercise|workout|training|running|sport)/.exec(low))) ex = Math.round(n(m[1]) * (/^h/.test(m[2]) ? 60 : 1));
		else if (/\b(?:exercise|work out)\s(?:for\s)?an hour\b|\ban hour of exercise\b/.test(low)) ex = 60;
		else if (/\bdon'?t exercise\b|\bno exercise\b|\bsedentary\b/.test(low)) ex = 0;
		cl = /\bvery hot|\bhumid|\bscorching|\btropical/.test(low) ? 'vhot' : /\bhot\b/.test(low) ? 'hot' : /\bwarm\b/.test(low) ? 'warm' : /\b(?:cool|cold|air[\s-]?condition)/.test(low) ? 'cool' : /\bmild\b|\btemperate\b/.test(low) ? 'temp' : null;
		st = /\bbreast ?feeding|\bnursing\b/.test(low) ? 'bf' : /\bpregnan/.test(low) ? 'preg' : null;
		if (st && r && !r.sex) r.sex = 'f';
		if (!r && ex == null && !cl && !st) return null;
		r = r || { kg: null, sex: st ? 'f' : null }; r.ex = ex; r.cl = cl; r.st = st;
		r.said = [r.sex ? (r.sex === 'm' ? 'male' : 'female') : '', r.kg != null ? '<b>' + fmtN(r.imperial ? Math.round(r.kg / 0.45359237) : r.kg) + (r.imperial ? ' lb' : ' kg') + '</b>' : '', ex != null ? '<b>' + ex + '</b> minutes of exercise' : '', cl ? { vhot: 'very hot', hot: 'hot', warm: 'warm', cool: 'cool', temp: 'mild' }[cl] + ' weather' : '', st ? (st === 'bf' ? 'breastfeeding' : 'pregnant') : ''].filter(Boolean).join(' &middot; ');
		return r;
	}

	/* ---------- words for the boxes on the translated pages (examples are checked by tool_apps_src/mes-ask-tests.js) ---------- */
	var BOX_UI = {
		en: ['Fill in', 'Reads as:', 'press Enter', 'Try:'], es: ['Rellenar', 'Entendido:', 'pulsa Intro', 'Prueba:'], pt: ['Preencher', 'Entendi:', 'tecle Enter', 'Experimente:'],
		id: ['Isi', 'Terbaca:', 'tekan Enter', 'Coba:'], fr: ['Remplir', 'Compris :', 'appuyez sur Entrée', 'Essayez :'], de: ['Ausfüllen', 'Verstanden:', 'Enter drücken', 'Beispiele:'],
		it: ['Compila', 'Ho capito:', 'premi Invio', 'Prova:'], tr: ['Doldur', 'Anlaşılan:', 'Enter\u2019a basın', 'Deneyin:'], vi: ['Điền', 'Đã hiểu:', 'nhấn Enter', 'Thử:'],
		pl: ['Uzupełnij', 'Rozumiem:', 'naciśnij Enter', 'Spróbuj:'], ar: ['املأ', 'فهمت:', 'اضغط Enter', 'جرّب:'], hi: ['भरें', 'समझा गया:', 'Enter दबाएँ', 'आज़माएँ:'], zh: ['填入', '理解为：', '按回车', '试试：']
	};
	var TEXT = {
		bmi: {
			en: { label: 'Say it in words', ph: "e.g. I'm 5 foot 10 and 180 pounds", ex: ["I'm 5 foot 10 and 180 pounds", '175 cm and 70 kg', "5'4 and 130 lbs"], hint: 'Say your height and weight, e.g. &ldquo;5 foot 10, 180 pounds&rdquo; or &ldquo;175 cm, 70 kg&rdquo;.', done: 'Your BMI is <b>{v}</b>. Details below.', noW: 'Now add your weight.', noH: 'Now add your height.' },
			es: { label: 'Dilo con palabras', ph: 'p. ej. mido 1,75 m y peso 70 kilos', ex: ['Mido 1,75 m y peso 70 kilos', '170 cm y 65 kg', '5 pies 7 pulgadas, 150 libras'], hint: 'Escribe tu altura y tu peso.', done: 'Tu IMC es <b>{v}</b>. Más detalles abajo.', noW: 'Falta tu peso.', noH: 'Falta tu altura.' },
			pt: { label: 'Diga com palavras', ph: 'ex. tenho 1,75 m e peso 70 quilos', ex: ['Tenho 1,75 m e peso 70 quilos', '170 cm e 65 kg', '1,62 m, 58 kg'], hint: 'Escreva sua altura e seu peso.', done: 'Seu IMC é <b>{v}</b>. Detalhes abaixo.', noW: 'Falta o seu peso.', noH: 'Falta a sua altura.' },
			id: { label: 'Tulis dengan kata-kata', ph: 'mis. tinggi 170 cm, berat 65 kg', ex: ['Tinggi 170 cm, berat 65 kg', 'Tinggi 1,60 m berat 52 kilo', '158 cm 50 kg'], hint: 'Tulis tinggi dan berat badan Anda.', done: 'BMI Anda <b>{v}</b>. Detailnya di bawah.', noW: 'Tambahkan berat badan Anda.', noH: 'Tambahkan tinggi badan Anda.' },
			fr: { label: 'Dites-le avec des mots', ph: 'ex. je mesure 1m75 et je pèse 70 kilos', ex: ['Je mesure 1m75 et je pèse 70 kilos', '170 cm et 65 kg', '1,62 m, 58 kg'], hint: 'Écrivez votre taille et votre poids.', done: 'Votre IMC est de <b>{v}</b>. Détails ci-dessous.', noW: 'Ajoutez votre poids.', noH: 'Ajoutez votre taille.' },
			de: { label: 'In Worten sagen', ph: 'z. B. ich bin 1,80 m groß und wiege 80 Kilo', ex: ['Ich bin 1,80 m groß und wiege 80 Kilo', '170 cm und 65 kg', '1,65 m, 60 kg'], hint: 'Schreiben Sie Größe und Gewicht.', done: 'Ihr BMI ist <b>{v}</b>. Details unten.', noW: 'Fehlt noch: Ihr Gewicht.', noH: 'Fehlt noch: Ihre Größe.' },
			it: { label: 'Dillo a parole', ph: 'es. sono alto 1,75 m e peso 70 chili', ex: ['Sono alto 1,75 m e peso 70 chili', '170 cm e 65 kg', '1,60 m, 55 kg'], hint: 'Scrivi altezza e peso.', done: 'Il tuo BMI è <b>{v}</b>. Dettagli qui sotto.', noW: 'Manca il peso.', noH: 'Manca l\u2019altezza.' },
			tr: { label: 'Kelimelerle yazın', ph: '\u00f6rn. boyum 1,75 m, kilom 70', ex: ['Boyum 1,75 m, kilom 70', '170 cm 65 kg', 'boy 160 santim, 55 kilo'], hint: 'Boyunuzu ve kilonuzu yazın.', done: 'Vücut kitle indeksiniz <b>{v}</b>. Ayrıntılar aşağıda.', noW: 'Kilonuzu da yazın.', noH: 'Boyunuzu da yazın.' },
			vi: { label: 'Nói bằng lời', ph: 'vd. tôi cao 1m70 nặng 65 kg', ex: ['Tôi cao 1m70 nặng 65 kg', 'cao 1m58 nặng 50 kg', '165 cm 60 kg'], hint: 'Viết chiều cao và cân nặng của bạn.', done: 'Chỉ số BMI của bạn là <b>{v}</b>. Chi tiết bên dưới.', noW: 'Thêm cân nặng của bạn.', noH: 'Thêm chiều cao của bạn.' },
			pl: { label: 'Powiedz słowami', ph: 'np. mam 1,80 m wzrostu i ważę 80 kg', ex: ['Mam 1,80 m wzrostu i ważę 80 kg', '170 cm i 65 kg', '1,65 m, 60 kg'], hint: 'Wpisz wzrost i wagę.', done: 'Twoje BMI wynosi <b>{v}</b>. Szczegóły poniżej.', noW: 'Dodaj swoją wagę.', noH: 'Dodaj swój wzrost.' },
			ar: { label: 'قلها بالكلمات', ph: 'مثلاً: طولي 175 سم ووزني 70 كيلو', ex: ['طولي 175 سم ووزني 70 كيلو', '170 سم و 65 كغ', '160 سم و 55 كيلو'], hint: 'اكتب طولك ووزنك.', done: 'مؤشر كتلة جسمك <b>{v}</b>. التفاصيل بالأسفل.', noW: 'أضف وزنك.', noH: 'أضف طولك.' },
			hi: { label: 'शब्दों में बताएँ', ph: 'जैसे मेरी लंबाई 5 फुट 6 इंच और वज़न 65 किलो है', ex: ['मेरी लंबाई 5 फुट 6 इंच और वज़न 65 किलो है', '170 सेमी और 65 किलो', '5 फीट 2 इंच, 50 किलो'], hint: 'अपनी लंबाई और वज़न लिखें।', done: 'आपका BMI <b>{v}</b> है। पूरी जानकारी नीचे।', noW: 'अब अपना वज़न लिखें।', noH: 'अब अपनी लंबाई लिखें।' }
		},
		gpa: {
			en: { label: 'Ask in words', ph: 'e.g. A in calculus 4 credits, B+ in history 3 credits', ex: ['A in calculus 4 credits, B+ in history 3 credits, 87% in chem 3 credits', 'My GPA is 3.2 with 60 credits. What do I need next semester with 15 credits to get a 3.3?', 'What is 87% as a GPA?'], hint: 'List your courses with a grade and credits, ask what you need next term, or ask what a grade is in GPA points.', added: 'Added {n} course(s): term GPA <b>{g}</b>.', still: 'Still to fill in:' },
			es: { label: 'Pregunta con palabras', ph: 'p. ej. A en Cálculo 4 créditos, B+ en Historia 3 créditos', ex: ['A en Cálculo 4 créditos, B+ en Historia 3 créditos, 87% en Química 3 créditos', 'Mi promedio es 3,2 con 60 créditos. ¿Qué necesito el próximo semestre con 15 créditos para llegar a 3,3?', '¿Cuánto es 87% en GPA?'], hint: 'Escribe tus materias con nota y créditos, pregunta qué necesitas el próximo semestre o cuánto es una nota en GPA.', added: '{n} materia(s) añadida(s): GPA del periodo <b>{g}</b>.', still: 'Falta:' },
			fr: { label: 'Demandez avec des mots', ph: 'ex. A en Calcul 4 crédits, B+ en Histoire 3 crédits', ex: ['A en Calcul 4 crédits, B+ en Histoire 3 crédits, 87% en Chimie 3 crédits', 'Ma moyenne est de 3,2 avec 60 crédits. Que me faut-il le prochain semestre avec 15 crédits pour atteindre 3,3 ?', 'Combien fait 87% en GPA ?'], hint: 'Listez vos cours avec note et crédits, demandez ce qu\u2019il vous faut le prochain semestre ou ce que vaut une note en GPA.', added: '{n} cours ajouté(s) : GPA du semestre <b>{g}</b>.', still: 'À remplir :' },
			pt: { label: 'Pergunte com palavras', ph: 'ex. A em Cálculo 4 créditos, B+ em História 3 créditos', ex: ['A em Cálculo 4 créditos, B+ em História 3 créditos, 87% em Química 3 créditos', 'Meu GPA é 3,2 com 60 créditos. O que preciso no próximo semestre com 15 créditos para chegar a 3,3?', 'Quanto é 87% em GPA?'], hint: 'Liste suas matérias com nota e créditos, pergunte o que precisa no próximo semestre ou quanto vale uma nota em GPA.', added: '{n} matéria(s) adicionada(s): GPA do período <b>{g}</b>.', still: 'Falta preencher:' },
			zh: { label: '用文字提问', ph: '例如：微积分 A 4学分，历史 B+ 3学分', ex: ['微积分 A 4学分，历史 B+ 3学分，化学 87% 3学分', '我的GPA是3.2，已修60学分。下学期修15学分，要达到3.3需要多少？', '87%换算成GPA是多少？'], hint: '列出课程、成绩和学分，或问下学期需要多少，或问某个成绩换算成多少GPA。', added: '已添加 {n} 门课程：本学期 GPA <b>{g}</b>。', still: '还需填写：' },
			hi: { label: 'शब्दों में पूछें', ph: 'जैसे गणित में A 4 क्रेडिट, इतिहास में B+ 3 क्रेडिट', ex: ['गणित में A 4 क्रेडिट, इतिहास में B+ 3 क्रेडिट, रसायन में 87% 3 क्रेडिट', 'मेरा GPA 3.2 है और 60 क्रेडिट हो चुके हैं। अगले सेमेस्टर 15 क्रेडिट में 3.3 पाने के लिए क्या चाहिए?', '87% का GPA कितना है?'], hint: 'अपने विषय ग्रेड और क्रेडिट के साथ लिखें, पूछें कि अगले सेमेस्टर में क्या चाहिए, या कोई ग्रेड GPA में कितना है।', added: '{n} विषय जोड़े गए: इस सत्र का GPA <b>{g}</b>।', still: 'अभी भरना है:' }
		}
	};
	function text(page, lang) { var t = TEXT[page] || {}; return t[code2(lang)] || t.en; }

	/* A small "Ask in words" box for a page (browser only): MESAsk.box({into, before, id, label, placeholder, examples: [text...],
	 *   parse(text) -> result or null, preview(result) -> html (what it read), fill(result) -> html (what was done), hint: html when nothing was read})
	 * Live preview while typing, Enter / the button fills the page, three example chips, a microphone where the browser can do it. */
	var BOX_CSS = '.mes-askbox{margin:0 0 0.9em;padding:0.5em 0.65em;border:1.5px solid var(--accent,#3b82c4);border-radius:0.6em;background:var(--tint,#f3f8fd);display:flex;flex-wrap:wrap;align-items:center;gap:0.35em 0.7em}' +
		'.mes-askbox__l{font-weight:700;margin:0;flex:0 0 auto;font-size:0.95em;color:inherit}' +
		'.mes-askbox__row{display:flex;gap:0.45em;flex:1 1 20em;min-width:0;align-items:center}' +
		'.mes-askbox__in{flex:1 1 auto;min-width:0;font-size:1.02em;padding:0.42em 0.6em;border:1px solid #9aa3b5;border-radius:0.4em;background:#fff;color:#1e2733}' +
		'.mes-askbox__go{flex:0 0 auto;cursor:pointer;border:0;border-radius:0.4em;background:var(--accent,#2a6db0);color:#fff;font:inherit;font-weight:700;padding:0.4em 1em;min-height:38px}' +
		'.mes-askbox__out{flex:1 0 100%;font-size:0.92em;color:#3a4552;margin:0}.mes-askbox__out:empty{display:none}.mes-askbox__out b{color:#1e2733}' +
		'.mes-askbox__ex{flex:1 0 100%;display:flex;flex-wrap:wrap;gap:0.35em;align-items:center;font-size:0.85em;color:#555d6b}' +
		'.mes-askbox__ex button{cursor:pointer;border:1px dashed #9aa3b5;background:transparent;color:inherit;border-radius:1em;padding:0.18em 0.7em;font:inherit;text-align:left}' +
		'.mes-askbox__ex button:hover{border-style:solid;border-color:var(--accent,#2a6db0)}' +
		'.mes-askbox__out a{font-weight:700}' +
		'body.dark-mode .mes-askbox{background:rgba(255,255,255,0.05);border-color:#7d86c8}' +
		'body.dark-mode .mes-askbox__in{background:#141414;color:#eef0f3;border-color:#555}' +
		'body.dark-mode .mes-askbox__out,body.dark-mode .mes-askbox__ex{color:#b9c0ca}body.dark-mode .mes-askbox__out b{color:#f2f3f5}' +
		'body.dark-mode .mes-askbox__ex button{border-color:#666}body.dark-mode .mes-askbox__go{background:#5a63c9;color:#fff}' +
		'@media (max-width:480px){.mes-askbox__ex button{flex:1 1 100%}}' +
		'@media (pointer:coarse){.mes-askbox__ex button{min-height:36px}.mes-askbox__in{font-size:max(16px,1.02em);min-height:42px;box-sizing:border-box}.mes-askbox__go{min-height:42px}}';
	function box(o) {
		if (typeof document === 'undefined') return null;
		if (!document.getElementById('mes-askbox-css')) { var st = document.createElement('style'); st.id = 'mes-askbox-css'; st.textContent = BOX_CSS; document.head.appendChild(st); }
		var id = o.id || 'mes-ask', el = document.createElement('div'), U = BOX_UI[code2(o.lang)] || BOX_UI.en;
		el.className = 'mes-askbox'; el.id = id; if (o.attrs) Object.keys(o.attrs).forEach(function (k) { el.setAttribute(k, o.attrs[k]); });
		var esc = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
		el.innerHTML = '<label class="mes-askbox__l" for="' + id + '-in">' + esc(o.label || 'Ask in words') + '</label>' +
			'<div class="mes-askbox__row"><input id="' + id + '-in" class="mes-askbox__in" type="text" autocomplete="off" spellcheck="false" enterkeyhint="go" placeholder="' + esc(o.placeholder || '') + '" aria-describedby="' + id + '-out"><button type="button" class="mes-askbox__go">' + esc(U[0]) + '</button></div>' +
			'<p class="mes-askbox__out" id="' + id + '-out" aria-live="polite"></p>' +
			((o.examples || []).length ? '<div class="mes-askbox__ex"><span>' + esc(U[3]) + '</span>' + o.examples.map(function (x, i) { return '<button type="button" data-i="' + i + '">' + esc(x) + '</button>'; }).join('') + '</div>' : '');
		if (o.before) o.before.parentNode.insertBefore(el, o.before); else o.into.appendChild(el);
		var inp = el.querySelector('input'), out = el.querySelector('.mes-askbox__out'), t = 0;
		function look() {
			var v = inp.value.trim(); if (!v) { out.innerHTML = ''; return null; }
			var r = o.parse(v);
			out.innerHTML = r ? esc(U[1]) + ' ' + o.preview(r) + ' <span style="opacity:0.75">&mdash; ' + esc(U[2]) + '</span>' : (o.hint || 'Say what you have, how much the exam counts and the grade you want.');
			return r;
		}
		function go() { var r = look(); if (r) out.innerHTML = o.fill(r); }
		inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(look, 120); });
		inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
		el.querySelector('.mes-askbox__go').addEventListener('click', go);
		el.addEventListener('click', function (e) { var b = e.target.closest('.mes-askbox__ex button'); if (!b) return; inp.value = o.examples[+b.dataset.i]; go(); });
		mic(inp, { after: inp, lang: o.lang });
		return el;
	}

	// microphone button for an ask box (main_js/voice-input.js, loaded on first use; nothing shown where speech recognition can't work)
	function mic(inp, opts) {
		if (typeof window === 'undefined' || !inp) return;
		var w = window; if (!(w.SpeechRecognition || w.webkitSpeechRecognition) || w.Capacitor || (w.navigator && w.navigator.brave)) return;
		if (w.MESVoiceIn) return w.MESVoiceIn.add(inp, opts);
		(w.__mesMicQ = w.__mesMicQ || []).push([inp, opts]);
		if (w.__mesMicLoading) return; w.__mesMicLoading = 1;
		var s = document.createElement('script'); s.src = '/main_js/voice-input.js?v=1'; s.async = true;
		s.onload = function () { (w.__mesMicQ || []).forEach(function (q) { w.MESVoiceIn.add(q[0], q[1]); }); w.__mesMicQ = []; };
		document.head.appendChild(s);
	}

	var API = { mic: mic, box: box, body: body, lift: lift, pace: pace, burn: burn, sleep: sleep, heart: heart, protein: protein, water: water, text: text, TEXT: TEXT, BOX_UI: BOX_UI, gpaLang: gpaLang, bmiLang: bmiLang, grade: grade, gpa: gpa, wavg: wavg, bmi: bmi, clean: clean, wordsToNumbers: wordsToNumbers, calc: calc, percent: percent, normLang: normLang, LANGS: Object.keys(LRULES), graph: graph, cas: cas };
	if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.MESAsk = API;
})(this);
