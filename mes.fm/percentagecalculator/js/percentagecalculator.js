$(document).ready(function(){

	// Translated pages (/calculadora-de-porcentaje, /prozentrechner ...) set window.PC_I18N = { "English text": "translation", __dec: ",", __path: "/slug" }
	// before this script loads; the English page (and the app build) set nothing, so every string below stays as written.
	var I18N = window.PC_I18N || {}, T = function (s) { return I18N[s] || s; }, TF = function (s, n) { return T(s).replace('{n}', n); };
	var DEC = I18N.__dec || '.', PATH = I18N.__path || '/percentagecalculator';

	var CALCULATOR = (function() {

		return {
			// Arabic-Indic, Persian, Devanagari and full-width digits (and the Arabic / full-width decimal mark, % and minus) -> plain ASCII,
			// so a phone keyboard on the Arabic, Hindi or Japanese page gives the same answer (2026-12-03)
			digits: function (s) {
				return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\uFF10-\uFF19]/g, function (c) {
					var n = c.charCodeAt(0); return String(n - (n >= 0xFF10 ? 0xFF10 : n >= 0x0966 ? 0x0966 : n >= 0x06F0 ? 0x06F0 : 0x0660));
				}).replace(/[\u066B\uFF0E]/g, '.').replace(/[\u066C\uFF0C]/g, ',').replace(/[\u066A\uFF05]/g, '%').replace(/[\u2212\uFF0D]/g, '-');
			},

			// text typed into an input -> number. Accepts 1,234.5 / 1.234,5 / 12,5 / $1 200 / 15% / -3, and (2026-12-04) a sum such as 13/5 + 4
			// (js/pc-kit.js, no eval; the box shows an "=" button that swaps the sum for its result); blank or junk -> NaN (no answer until the row is complete)
			parseNum: function (str) {
				var v = CALCULATOR.plainNum(str);
				if (!isNaN(v) || !window.PCKit || !PCKit.isExpr(str)) return v;
				return PCKit.evalExpr(CALCULATOR.digits(str), CALCULATOR.plainNum);
			},
			plainNum: function (str) {
				var t = CALCULATOR.digits(str == null ? '' : str).replace(/[\s$%\u00a0]/g, '');
				if (t === '' || t === '-' || t === '.' || t === ',') return NaN;
				var lastDot = t.lastIndexOf('.'), lastComma = t.lastIndexOf(',');
				if (lastDot >= 0 && lastComma >= 0) {                       // both: the later one is the decimal mark
					if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
				} else if (lastComma >= 0) {                                 // only commas: 12,5 is a decimal, 1,234 / 1,234,567 are thousands
					t = (/^-?\d{1,3}(,\d{3})+$/.test(t)) ? t.replace(/,/g, '') : t.replace(',', '.');
				} else if (DEC === ',' && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {   // only dots on a decimal-comma page: 1.200 / 1.200.000 are thousands (0.125 stays a decimal, like "Type it in words")
					t = t.replace(/\./g, '');
				}
				return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
			},

			preciseAnswer: function(a) {
				var b = Math.abs(a);
				switch(true) {
					case b >= 1e12:                                       // plain numbers (with thousands separators, see calcRow) up to a trillion
						a = CALCULATOR.convertToScientific(a);
		            	return a;
		            case b >= 1:
						// round half away from zero on the decimal digits we can trust (180.075 -> 180.08, not the binary-float 180.07)
						a = (Math.sign(a) * Math.round(Number(b.toPrecision(12) + 'e2')) / 100).toFixed(2);
		            	return a;	            	
		        	case b >= 0.000001:
		            	a = Number(a.toPrecision(2));
		            	return a;
		            case b == 0:
		            	return a.toFixed(2);
		        	default:
						a = CALCULATOR.convertToScientific(a);
						return a;
				}
			},

			convertToScientific: function(num) {
				num = num.toExponential(2);
				num = num.replace("e", "x10^");
				num = num.replace("+", "");
				num = num.split("^");
            	num = num[0]+num[1].sup();
            	return num;
			},

			calcAnswer1: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1/input2*100;
				var a = inputs['answer'];
				var f = inputs['formula'];
				//.replace(/\$|\,/g, ""));

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)){
				    a.html("");
					f.html("A / B * 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer+"%");
					f.html(input1+" / " + input2 + " * 100 = " +answer + "%");
				}

			},

			calcAnswer2: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1*input2/100;
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A * B / 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" * " + input2 + " / 100 = " +answer);
				}
			},

			calcAnswer3: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1/input2*100;
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A / B * 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" / " + input2 + " * 100 = " +answer);
				}
			},

			calcAnswer4: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = (input2-input1)/input1 * 100;
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("(B - A) / A * 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer+"%");
					f.html("("+input2+" - " + input1 + ") / "+input1+" * 100 = " +answer + "%");
				}
			},

			// percentage difference between A and B (symmetric: relative to the average of the two)
			calcAnswerDiff: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = Math.abs(input1-input2)/((input1+input2)/2)*100;
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("|A - B| / ((A + B) / 2) * 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer+"%");
					f.html("|"+input1+" - "+input2+"| / (("+input1+" + "+input2+") / 2) * 100 = "+answer+"%");
				}
			},

			calcAnswer5: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var input3 = inputs[2];

				if(!input1)
					input1 = 0;

				var answer = (input1*input3+input2)/input3*100;
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("(A * C + B) / C * 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer+"%");
					f.html("("+input1+" * "+input3+" + "+input2+") / "+input3+" * 100 = " +answer+"%");
				}
			},

			calcAnswer6: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1*(input2/100);
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A * B / 100");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" * "+input2+" / 100 = "+answer);
				}
			},

			calcAnswer7: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1/(input2/100);
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A / (B / 100)");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" / ("+input2+" / 100) = "+answer);
				}
			},

			calcAnswer8: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1*(1+input2/100);
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A * (1 + B / 100)");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" * (1 + "+input2+" / 100) = "+answer);
				}
			},

			calcAnswer9: function (inputs) {
				var input1 = inputs[0];
				var input2 = inputs[1];
				var answer = input1-input1*(input2/100);
				var a = inputs['answer'];
				var f = inputs['formula'];

				if(isNaN(answer) || typeof answer === "undefined" || !isFinite(answer)) {
				    a.html("");
				    f.html("A * ( 1 - B / 100)");
				} else {
					answer = CALCULATOR.preciseAnswer(answer);
					a.html(answer);
					f.html(input1+" * (1 - "+input2+" / 100) = "+answer);
				}
			},

			// where C sits between A (0%) and B (100%): "if 13 is 0% and 24 is 100%, what % is 20.35?" (2026-12-22, equation-11). It is the LAST
			// entry of saved data and share links: older ones have 10 entries, so this calculation just stays blank for them.
			calcAnswerBetween: function (inputs) {
				var A = inputs[0], B = inputs[1], C = inputs[2], a = inputs['answer'], f = inputs['formula'];
				var answer = (C - A) / (B - A) * 100, p = function (x) { return x < 0 ? '(' + x + ')' : x; };
				if (isNaN(answer) || !isFinite(answer)) { a.html(''); f.html('(C - A) / (B - A) * 100'); return; }
				answer = CALCULATOR.preciseAnswer(answer);
				a.html(answer + '%');
				f.html('(' + C + ' - ' + p(A) + ') / (' + B + ' - ' + p(A) + ') * 100 = ' + answer + '%');
			},

			// equations in their canonical order (equation-1 ... equation-11), whatever order the user has arranged them in on the page
			canonicalEquations: function () {
				return $('.equation').get().sort(function (a, b) {
					return parseInt(a.id.replace('equation-', ''), 10) - parseInt(b.id.replace('equation-', ''), 10);
				});
			},

			// one row's answer from its inputs
			calcRow: function (row) {
				var $row = $(row), inputs = [];
				$row.find('.input').each(function () { inputs.push(CALCULATOR.parseNum($(this).val())); });
				inputs['answer'] = $row.find('.answer');
				inputs['formula'] = $row.find('.formula');
				var equation = parseInt($row.closest('.equation').attr('id').replace('equation-', ''), 10);
				// rows in page order: 1-4, 5 = percentage difference, then the old 5-9 (mixed fraction, more calculations) as 6-10
				switch (equation) {
					case 1: CALCULATOR.calcAnswer1(inputs); break;
					case 2: CALCULATOR.calcAnswer2(inputs); break;
					case 3: CALCULATOR.calcAnswer3(inputs); break;
					case 4: CALCULATOR.calcAnswer4(inputs); break;
					case 5: CALCULATOR.calcAnswerDiff(inputs); break;
					case 6: CALCULATOR.calcAnswer5(inputs); break;
					case 7: CALCULATOR.calcAnswer6(inputs); break;
					case 8: CALCULATOR.calcAnswer7(inputs); break;
					case 9: CALCULATOR.calcAnswer8(inputs); break;
					case 10: CALCULATOR.calcAnswer9(inputs); break;
					case 11: CALCULATOR.calcAnswerBetween(inputs); break;
				}
				if (DEC !== '.') [inputs['answer'], inputs['formula']].forEach(function ($e) { $e.html($e.html().replace(/(\d)\.(\d)/g, '$1' + DEC + '$2')); });   // 12.5 -> 12,5
				[inputs['answer'], inputs['formula']].forEach(function ($e) { var h = $e.html(), g = CALCULATOR.group(h); if (g !== h) $e.html(g); });   // 1234567.5 -> 1,234,567.5
			},
			// thousands separators in an answer / formula: whole-number parts of 4+ digits (never digits after the decimal mark)
			GSEP: DEC === ',' ? (/^fr/.test(document.documentElement.lang || '') ? '\u00a0' : '.') : ',',
			group: function (h) {
				return String(h).replace(/(^|[^\d.,\u00a0])(\d{4,})(?=[^\d]|$)/g, function (m, pre, d) { return pre + d.replace(/\B(?=(\d{3})+(?!\d))/g, CALCULATOR.GSEP); });
			},
			calcAll: function () { $('.input-row').each(function () { CALCULATOR.calcRow(this); }); },

			/* ---- saved values + share links (no server: the whole state travels in the link) ---- */
			STORE: 'mes-percentagecalculator:v1',
			// every equation's rows of raw input text, canonical order: [[ [a, b], [a2, b2] ], ...]; trailing empty rows are dropped
			collect: function () {
				return $(CALCULATOR.canonicalEquations()).map(function () {
					var rows = $(this).find('.input-row').map(function () { return [$(this).find('.input').map(function () { return $(this).val(); }).get()]; }).get();
					while (rows.length > 1 && rows[rows.length - 1].join('') === '') rows.pop();
					return [rows];
				}).get();
			},
			isEmpty: function (data) { return !data.some(function (rows) { return rows.some(function (r) { return r.join('') !== ''; }); }); },
			save: function () {
				try {
					var d = CALCULATOR.collect();
					if (CALCULATOR.isEmpty(d)) localStorage.removeItem(CALCULATOR.STORE); else localStorage.setItem(CALCULATOR.STORE, JSON.stringify(d));
				} catch (e) {}
			},
			// put saved / shared values back: add rows with the + button, fill the inputs, compute every row
			apply: function (data, keepLayout) {
				if (!Array.isArray(data)) return false;
				if (data.length === 9) data.splice(4, 0, [["", ""]]);        // links saved before the percentage-difference row was added
				var eqs = CALCULATOR.canonicalEquations();
				for (var i = 0; i < eqs.length && i < data.length; i++) {
					var rows = Array.isArray(data[i]) ? data[i] : [];
					var have = $(eqs[i]).find('.input-row').length;
					for (var x = have; x < rows.length && x < 30; x++) $(eqs[i]).find('.plus-sign-button')[0].click();
					$(eqs[i]).find('.input-row').each(function (r) {
						var vals = Array.isArray(rows[r]) ? rows[r] : [];
						$(this).find('.input').each(function (k) { $(this).val(vals[k] == null ? '' : String(vals[k])); });
					});
				}
				if (window.PCLayout && !keepLayout) window.PCLayout.expandAll();             // so the values are visible (a plain reload keeps what was folded / hidden)
				CALCULATOR.calcAll();
				return true;
			},
			LABELS: 'mes-percentagecalculator:labels',     // { "1": "Personal taxes", ... } (equation number -> text)
			SAVES: 'mes-percentagecalculator:saves',       // { name: { d: <rows of raw input text>, l: <labels>, ts } }
			LSHOW: 'mes-percentagecalculator:labels-shown',
			readJ: function (k, fb) { try { var v = localStorage.getItem(k); return v == null ? fb : JSON.parse(v); } catch (e) { return fb; } },
			writeJ: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
			labels: {},
			getLabel: function (eqId) { return (CALCULATOR.labels[String(eqId).replace('equation-', '')] || '').trim(); },
			setLabels: function (l) {
				CALCULATOR.labels = {};
				for (var k in (l || {})) if (/^\d+$/.test(k) && typeof l[k] === 'string' && l[k].trim()) CALCULATOR.labels[k] = l[k].slice(0, 40);
				CALCULATOR.writeJ(CALCULATOR.LABELS, CALCULATOR.labels);
				$('.calc-label-field input').each(function () { $(this).val(CALCULATOR.labels[$(this).attr('data-eq')] || ''); });
				if (window.PCLayout && window.PCLayout.refreshSummaries) window.PCLayout.refreshSummaries();
			},
			b64e: function (s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
			b64d: function (s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); },
			shareLink: function () { var l = CALCULATOR.labels, has = Object.keys(l).some(function (k) { return l[k]; }), d = CALCULATOR.collect(); return window.location.origin + PATH + '?s=1' + CALCULATOR.b64e(JSON.stringify(has ? { d: d, l: l } : d)); },
			decodeLink: function (s) { try { if (String(s).charAt(0) !== '1') return null; var d = JSON.parse(CALCULATOR.b64d(String(s).slice(1))); if (Array.isArray(d)) return { d: d, l: {} }; return d && Array.isArray(d.d) ? { d: d.d, l: d.l || {} } : null; } catch (e) { return null; } },

			toast: function (msg, undo) {
				var t = document.getElementById('pc-toast');
				if (!t) {
					t = document.createElement('div'); t.id = 'pc-toast'; t.setAttribute('role', 'status');
					t.style.cssText = 'position:fixed;left:50%;top:4.2em;transform:translateX(-50%);max-width:92vw;text-align:center;background:#222;color:#fff;border:2px solid #fff;box-shadow:0 0.3em 1em rgba(0,0,0,0.45);padding:0.7em 1.2em;border-radius:0.5em;z-index:99999;font-size:1.05em;font-weight:700;opacity:0;transition:opacity .2s;pointer-events:none;';
					document.body.appendChild(t);
				}
				t.textContent = msg; t.style.opacity = '1'; t.style.pointerEvents = undo ? 'auto' : 'none'; t.style.cursor = undo ? 'pointer' : '';
				t.onclick = undo ? function () { undo(); t.style.opacity = '0'; t.style.pointerEvents = 'none'; } : null;
				clearTimeout(CALCULATOR._tt); CALCULATOR._tt = setTimeout(function () { t.style.opacity = '0'; t.style.pointerEvents = 'none'; }, undo ? 6000 : 2600);
			},
			copyText: function (text, msg) {
				function fb() { var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); CALCULATOR.toast(ok ? msg : T('Copy failed')); }
				if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { CALCULATOR.toast(msg); }, fb); else fb();
			},

			// links made before 2026-10-06 stored the values on the server: /percentagecalculator/s/<id>
			initializeCustomCalculation: function () {
				var q = new URLSearchParams(window.location.search), match = window.location.pathname.match(/^\/percentagecalculator\/s\/([A-Za-z0-9]+)\/?$/);
				if (q.get('s')) {
					var d = CALCULATOR.decodeLink(q.get('s'));
					if (d && CALCULATOR.apply(d.d)) { if (Object.keys(d.l).length) { CALCULATOR.setLabels(d.l); CALCULATOR.showLabels(true); } CALCULATOR.save(); CALCULATOR.toast(T('Shared calculations loaded')); }
					history.replaceState(null, '', window.location.pathname);
					return true;
				}
				if (match) {
					$.ajax({ url: '/api/share', type: 'GET', data: ({ calc: 'pc', id: match[1] }) })
						.done(function (data) { if (data) { CALCULATOR.apply((typeof data === 'string') ? JSON.parse(data) : data); CALCULATOR.save(); history.replaceState(null, '', '/percentagecalculator'); } })
						.fail(function () { /* bad/expired id: leave the calculator as it is */ });
					return true;
				}
				return false;
			},
			restore: function () {
				try { var d = JSON.parse(localStorage.getItem(CALCULATOR.STORE) || 'null'); if (d) CALCULATOR.apply(d, true); } catch (e) {}
			},
			showLabels: function (on) {
				document.body.classList.toggle('pc-show-labels', !!on);
				CALCULATOR.writeJ(CALCULATOR.LSHOW, on ? 1 : 0);
				$('#pc-labels').attr('aria-pressed', on ? 'true' : 'false').text(on ? T('Hide labels') : T('Labels'));
			},
			// named saves: several scenarios side by side (taxes, a discount, a tip...), each with its labels
			renderSaves: function () {
				var $strip = $('#pc-saved-strip').empty(), all = CALCULATOR.readJ(CALCULATOR.SAVES, {});
				Object.keys(all).forEach(function (name) {
					var $chip = $('<span class="pc-chip"></span>');
					$('<button type="button" class="pc-chip-open"></button>').text(name).attr('title', TF("Open '{n}'", name)).appendTo($chip).on('click', function () {
						var e = CALCULATOR.readJ(CALCULATOR.SAVES, {})[name]; if (!e) return;
						CALCULATOR.clearRows();
						CALCULATOR.setLabels(e.l || {}); if (Object.keys(e.l || {}).length) CALCULATOR.showLabels(true);
						CALCULATOR.apply(e.d); CALCULATOR.save(); CALCULATOR.toast(TF("Opened '{n}'", name));
					});
					$('<button type="button" class="pc-chip-del">&times;</button>').attr({ title: TF("Delete '{n}'", name), 'aria-label': TF("Delete saved calculation {n}", name) }).appendTo($chip).on('click', function () {
						var cur = CALCULATOR.readJ(CALCULATOR.SAVES, {}), snap = cur[name]; delete cur[name]; CALCULATOR.writeJ(CALCULATOR.SAVES, cur); CALCULATOR.renderSaves();
						CALCULATOR.toast(TF("Deleted '{n}' (click here to undo)", name), function () { var c2 = CALCULATOR.readJ(CALCULATOR.SAVES, {}); c2[name] = snap; CALCULATOR.writeJ(CALCULATOR.SAVES, c2); CALCULATOR.renderSaves(); });
					});
					$strip.append($chip);
				});
			},
			saveCurrent: function () {
				if (CALCULATOR.isEmpty(CALCULATOR.collect())) { CALCULATOR.toast(T('Type some numbers into a calculation first, then press Save')); return; }
				var raw = window.prompt(T('Name this saved calculation (up to 20 characters):'), ''); if (raw == null) return;
				var name = raw.trim().slice(0, 20); if (!name) return;
				var all = CALCULATOR.readJ(CALCULATOR.SAVES, {});
				if (all[name] && !window.confirm(TF("Replace the existing '{n}'?", name))) return;
				all[name] = { d: CALCULATOR.collect(), l: CALCULATOR.labels, ts: Date.now() };
				CALCULATOR.writeJ(CALCULATOR.SAVES, all); CALCULATOR.renderSaves(); CALCULATOR.toast(TF("Saved '{n}'", name));
			},
			clearRows: function () {
				$('.equation').each(function () { $(this).find('.input-row').not(':first').remove(); });
				$('.input').val(''); $('.answer').html('');
			},
			clearAll: function () {
				var snap = CALCULATOR.collect();
				$('.equation').each(function () { $(this).find('.input-row').not(':first').remove(); });
				$('.input').val(''); $('.answer').html('');
				$('.formula').each(function () { $(this).html($(this).closest('.box-container').data('f') || ''); });
				CALCULATOR.calcAll(); CALCULATOR.save();
				CALCULATOR.toast(T('Cleared'));
			}
		}
	})();

	// keep digits and the characters people really type into a number: . , - % $ and spaces (and the same in other scripts),
	// plus + * / x × ÷ ^ ( ) = for a quick sum (2026-12-04; "=" works it out)
	$(document).on('keypress', '.input', function (e) {
		var c = e.which; if (c < 32 || e.ctrlKey || e.metaKey || e.altKey) return true;
		return /[0-9.,\-%$ +*\/xX×÷^()\u0660-\u066C\u06F0-\u06F9\u0966-\u096F\uFF05\uFF0C\uFF0D\uFF0E\uFF10-\uFF19]/.test(String.fromCharCode(c));   // + Arabic, Persian, Devanagari, full-width
	});
	// one delegated handler for every row (rows added with + need no re-binding)
	$(document).on('input keyup paste propertychange', '.input', function () {
		var row = $(this).closest('.input-row')[0]; if (!row) return;
		CALCULATOR.calcRow(row);
		clearTimeout(CALCULATOR._st); CALCULATOR._st = setTimeout(CALCULATOR.save, 250);
	});

	// the "?" buttons read "How?" (readers missed a bare "?"); clones made by "+" copy the label
	$('.question-mark-button').each(function () { this.textContent = T('How?'); this.classList.add('pc-how'); this.title = T('Show how the answer is worked out'); this.setAttribute('role', 'button'); this.setAttribute('tabindex', '0'); this.setAttribute('aria-label', T('Show how the answer is worked out')); });
	$(document).on('keydown', '.question-mark-button', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $(this).click(); } });
	$(document).on('click', '.question-mark-button', function () {
		// the "?" sits inside the row's .eq-text wrapper, so the formula box is a sibling of the wrapper, not of the button
		$(this).closest(".input-row").children(".box-container").toggleClass("hide");
		$(this).toggleClass("selected");
	});
	$(document).on('click', '.button-icon--mixed-fraction', function () {
		$(this).closest('div[class^="mixed-fraction-container"]').nextAll(".box-container").toggleClass("hide");
		$(this).toggleClass("selected");
	});

	// "+" adds another row of the same calculation, the new row's "x" removes it again
	// A click by the person (not apply() / share links, which fill the rows themselves) starts the new row with the numbers of the
	// last row, so comparing means changing one number (2026-12-02); the first box is selected, so typing replaces it.
	$(document).on('click', '.plus-sign-button:not(.x-sign-button)', function (e) {
		var $row = $(this).closest('div[class^="input-row"]'), $eq = $row.closest('.equation');
		var byUser = !!(e.originalEvent && e.originalEvent.isTrusted);
		var $new = $row.clone(), last = $eq.find('.input-row').last().find('.input').map(function () { return $(this).val(); }).get();
		$new.find('.input').val(''); $new.find('.answer').html('');
		if (byUser) $new.find('.input').each(function (k) { $(this).val(last[k] == null ? '' : last[k]); });
		var f = $new.find('.formula'); f.html($row.closest('.equation').find('.input-row').first().find('.formula').data('f') || f.html());
		$new.find('.box-container').addClass('hide'); $new.find('.question-mark-button, .button-icon--mixed-fraction').removeClass('selected');
		$new.appendTo($eq);
		$eq.find('.plus-sign-button').last().html('x').addClass('x-sign-button').attr('title', T('Remove this row')).attr('aria-label', T('Remove this row'));
		if (PCSay) { $new.find('.pc-say').removeClass('is-on'); PCSay.ensure(); }
		CALCULATOR.calcRow($new[0]); CALCULATOR.save();
		if (byUser) { var first = $new.find('.input')[0]; if (first) { try { first.focus({ preventScroll: true }); } catch (x) { first.focus(); } first.select(); } }
	});
	$(document).on('click', '.x-sign-button', function () { $(this).closest('.input-row').remove(); CALCULATOR.save(); });

	/* ---- Read an answer aloud: a speaker button at the right of every Answer box, says the whole sentence of that row
	   ("Increasing 48 by 34% results in 64.32"). Translated pages pass their own sentences in PC_I18N.__say ({A} {B} {C} = the
	   row's inputs, {R} = the answer; "4-" = a decrease). "🔊 Speak ▾" in the toolbar opens a panel: show / hide the buttons (localStorage), voice, speed. Not shown where the
	   browser has no speech voices (e.g. Android's WebView in the app). ---- */
	var PCSay = (function () {
		var syn = window.speechSynthesis;
		if (!syn || !window.SpeechSynthesisUtterance) return null;
		var KEY = 'mes-percentagecalculator:speak';
		var SAY = I18N.__say || {
			1: '{A} is {R} of {B}.', 2: '{A}% of {B} is {R}.', 3: '{A} is {B}% of {R}.',
			4: 'Going from {A} to {B} is an increase of {R}.', '4-': 'Going from {A} to {B} is a decrease of {R}.', '40': 'Going from {A} to {B} is no change.',
			5: 'The percentage difference between {A} and {B} is {R}.', 6: '{A} and {B} over {C} is {R}.',
			7: '{A} times {B}% is {R}.', 8: '{A} divided by {B}% is {R}.',
			9: 'Increasing {A} by {B}% results in {R}.', 10: 'Decreasing {A} by {B}% results in {R}.',
			11: 'If {A} is 0% and {B} is 100%, {C} is {R}.'
		};
		var LANG = document.documentElement.getAttribute('lang') || 'en';
		var ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 9.5v5a1 1 0 0 0 1 1h3l4 3.5a.6.6 0 0 0 1-.45V5.45a.6.6 0 0 0-1-.45L8 8.5H5a1 1 0 0 0-1 1zm12.1-2.6a1 1 0 0 0-.2 1.4 6.2 6.2 0 0 1 0 7.4 1 1 0 1 0 1.6 1.2 8.2 8.2 0 0 0 0-9.8 1 1 0 0 0-1.4-.2zm-2.4 2.4a1 1 0 0 0-.1 1.4 2.3 2.3 0 0 1 0 2.6 1 1 0 0 0 1.6 1.2 4.3 4.3 0 0 0 0-5 1 1 0 0 0-1.5-.2z"/></svg>';
		var css = document.createElement('style');
		css.textContent = '.pc-say{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:2.1em;height:2.1em;margin-left:0.35em;padding:0;border:1px solid #9aa7b4;border-radius:50%;background:#fff;color:#2a6db0;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
			'.pc-say.is-wait{position:relative}.pc-say.is-wait::before{content:"";position:absolute;inset:-4px;border-radius:50%;pointer-events:none;background:conic-gradient(var(--mw-c,#6d4fd0) calc(var(--mw-p,0)*1turn),rgba(124,92,214,.22) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 3px))}.pc-say.is-wait[data-left]::after{content:attr(data-left);position:absolute;top:-0.75em;right:-0.85em;min-width:1.6em;padding:0.05em 0.35em;border-radius:1em;background:#6d4fd0;color:#fff;font:700 11px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none;white-space:nowrap}body.dark-mode .pc-say.is-wait{--mw-c:#cbbcff}body.dark-mode .pc-say.is-wait[data-left]::after{background:#b9a6ff;color:#111}.pc-say:hover{background:#eaf3fb}.pc-say:focus-visible{outline:3px solid #2a6db0;outline-offset:2px}.pc-say.is-on{background:#2a6db0;border-color:#2a6db0;color:#fff}' +
			'.answer:empty+.pc-say{visibility:hidden}body.pc-nosay .pc-say{display:none}' +
			'.pc-vpop{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0.5em 0.8em;align-items:center;margin:0 0 0.8em auto;max-width:30em;padding:0.8em 0.9em;border:1px solid #cbcbcb;border-radius:0.6em;background:#f7f9fb;font-size:0.95em}.pc-vpop[hidden]{display:none}' +
			'.pc-vpop label{font-weight:700;color:#333}.pc-vpop label.pc-vshow{grid-column:1/-1;font-weight:400;display:flex;gap:0.5em;align-items:center;cursor:pointer}.pc-vsel{min-width:0;position:relative}.pc-vsel select{max-width:100%}.pc-vpop select,.pc-vpop .mes-sel-btn{min-width:0;width:100%;font:inherit;padding:0.35em 0.4em;border:1px solid #9aa7b4;border-radius:0.4em;background:#fff;color:#222}.pc-vpop input[type=range]{width:100%}' +
			'.pc-vrow{grid-column:1/-1;display:flex;gap:0.6em}.pc-vbtn{font:inherit;font-weight:700;padding:0.4em 1em;border-radius:0.4em;border:1px solid #2a6db0;background:#2a6db0;color:#fff;cursor:pointer}.pc-vbtn--ghost{background:transparent;color:#2a6db0}' +
			'.pc-vnote{grid-column:1/-1;margin:0;font-size:0.9em;color:#555;min-height:1.2em}' +
			'.pc-vnat{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:0.4em;align-items:center;font-size:0.92em;color:#333}.pc-vchip{font:inherit;padding:0.25em 0.75em;border-radius:1em;border:1px solid #7c5cd6;background:#f1ecff;color:#4c2fa8;cursor:pointer}.pc-vchip.is-sel{background:#6d4fd0;color:#fff;border-color:#6d4fd0}' +
			'body.dark-mode .pc-vnat{color:#eef2f6}body.dark-mode .pc-vchip{background:#2a2350;color:#d9ceff;border-color:#8b74e8}body.dark-mode .pc-vchip.is-sel{background:#8b74e8;color:#111}' +
			'body.dark-mode .pc-vpop{background:#1c2733;border-color:#3f5568}body.dark-mode .pc-vpop label{color:#eef2f6}body.dark-mode .pc-vpop .ss-btn{background:#0f1720;color:#eef2f6;border-color:#3f5568}body.dark-mode .pc-vpop select{background:#0f1720;color:#eef2f6;border-color:#3f5568}body.dark-mode .pc-vnote{color:#b8c4d0}body.dark-mode .pc-vbtn{background:#6cb6f5;border-color:#6cb6f5;color:#111}body.dark-mode .pc-vbtn--ghost{background:transparent;color:#9cc8f0}' +
			'body.dark-mode .pc-say{background:#1c2733;border-color:#4a5d70;color:#9cc8f0}body.dark-mode .pc-say:hover{background:#26384a}body.dark-mode .pc-say.is-on{background:#6cb6f5;border-color:#6cb6f5;color:#111}';
		document.head.appendChild(css);

		function ensure() {
			$('.input-container').each(function () {
				if (this.querySelector('.pc-say')) return;
				var a = this.querySelector('.answer'); if (!a) return;
				var b = document.createElement('button');
				b.type = 'button'; b.className = 'pc-say'; b.innerHTML = ICON; b.title = T('Read the answer aloud'); b.setAttribute('aria-label', T('Read the answer aloud'));
				a.parentNode.insertBefore(b, a.nextSibling);
			});
		}
		function answerText(el) {
			var h = el.innerHTML.replace(/x10\^?<sup>([^<]*)<\/sup>/i, function (m, p) { return ' ' + TF('times ten to the power of {n}', p); });
			var d = document.createElement('div'); d.innerHTML = h;
			var t = (d.textContent || '').replace(/ /g, ' ').trim();
			return t.replace(/([.,])00(?=%|$)/, '');       // "25.00%" -> "25%" (it reads better)
		}
		function sentence(row) {
			var eq = row.closest('.equation'), n = eq ? +eq.id.replace('equation-', '') : 0;
			var a = row.querySelector('.answer'), R = a ? answerText(a) : '';
			if (!R) return '';
			var ins = row.querySelectorAll('input.input'), v = [];
			for (var i = 0; i < ins.length; i++) v.push(ins[i].value.trim());
			var key = n;
			if (n === 4) { if (/^[-−]/.test(R)) { key = '4-'; R = R.replace(/^[-−]\s*/, ''); } else if (/^0%$/.test(R) && SAY['40']) key = '40'; }
			var tpl = SAY[key] || SAY[n];
			if (!tpl) return R;
			return tpl.replace('{A}', v[0] || '').replace('{B}', v[1] || '').replace('{C}', v[2] || '').replace('{R}', R);
		}
		/* voice: Automatic (best device voice for the page language), a chosen device voice, or (English page, not in the app) one of the
		   natural Kokoro voices of mes.fm/narration (main_js/narrate.js, a one-time ~92 MB download, runs in this browser). Speed for both.
		   Saved as localStorage mes-percentagecalculator:voice = {v: "" | "dev:<voiceURI>" | "ai:<kokoro id>", r: 0.6-1.6} */
		var VKEY = 'mes-percentagecalculator:voice', pref = { v: '', r: 1 };
		try { var pv = JSON.parse(localStorage.getItem(VKEY) || localStorage.getItem('mes-speak:voice') || 'null'); if (pv && typeof pv === 'object') { pref.v = String(pv.v || ''); pref.r = Math.min(1.6, Math.max(0.6, +pv.r || 1)); } } catch (e) {}
		function savePref() { try { if (!pref.v && pref.r === 1) { localStorage.removeItem(VKEY); localStorage.removeItem('mes-speak:voice'); } else { localStorage.setItem(VKEY, JSON.stringify(pref)); localStorage.setItem('mes-speak:voice', JSON.stringify(pref)); } } catch (e) {} }   // shared with the other calculators (main_js/speak-answer.js)
		var AIV = (/^en\b/i.test(LANG) && !window.Capacitor && window.Worker && window.AudioContext !== undefined) ? [
			['af_heart', 'Heart', 'US, woman'], ['af_bella', 'Bella', 'US, woman'], ['af_nicole', 'Nicole', 'US, woman, soft'], ['af_sarah', 'Sarah', 'US, woman'],
			['am_michael', 'Michael', 'US, man'], ['am_adam', 'Adam', 'US, man'], ['am_onyx', 'Onyx', 'US, man, deep'],
			['bf_emma', 'Emma', 'UK, woman'], ['bf_isabella', 'Isabella', 'UK, woman'], ['bm_george', 'George', 'UK, man'], ['bm_fable', 'Fable', 'UK, man']
		] : [];
		if (/^ai:/.test(pref.v) && !AIV.some(function (x) { return 'ai:' + x[0] === pref.v; })) pref.v = '';
		function devVoices() {
			var vs = syn.getVoices() || [], base = LANG.toLowerCase().slice(0, 2);
			return vs.filter(function (x) { return String(x.lang || '').toLowerCase().slice(0, 2) === base; });
		}
		var voice = null;
		function pickVoice() {
			var vs = devVoices(), l = LANG.toLowerCase(), best = null, score = -1;
			if (/^dev:/.test(pref.v)) { var want = pref.v.slice(4); for (var i = 0; i < vs.length; i++) if (vs[i].voiceURI === want) { voice = vs[i]; return; } }
			vs.forEach(function (x) {
				var vl = String(x.lang || '').toLowerCase().replace('_', '-'), s2 = vl === l ? 3 : 2;
				if (x.localService) s2 += 0.5; if (x['default']) s2 += 0.25;
				if (s2 > score) { score = s2; best = x; }
			});
			voice = best;
		}
		pickVoice(); if (syn.addEventListener) syn.addEventListener('voiceschanged', function () { pickVoice(); if (pop && !pop.hidden) fillVoices(); });

		// natural voices (Kokoro through mes.fm/narration's engine)
		var ai = null, aiP = null;
		function note(t) { var n = document.getElementById('pc-vnote'); if (n) n.textContent = t || ''; }
		function aiLoad() {
			if (ai) return Promise.resolve(ai);
			if (aiP) return aiP;
			aiP = new Promise(function (res, rej) { if (window.MESNarrate) return res(); var sc = document.createElement('script'); sc.src = '/main_js/narrate.js?v=1'; sc.onload = res; sc.onerror = function () { rej(new Error('load')); }; document.head.appendChild(sc); })
				.then(function () { return window.MESNarrate.loadWithBar ? window.MESNarrate.loadWithBar('kokoro', { label: '✨ ' + T('Getting the natural voice ready'), onText: note }) : window.MESNarrate.load('kokoro', { onProgress: function (f) { note(TF('Getting the natural voice ready (one-time download): {n}%', Math.round(f * 100))); } }); })
				.then(function () { ai = window.MESNarrate; note(T('The natural voice is ready.')); return ai; });
			aiP.catch(function () { aiP = null; note(T("Couldn't load the natural voice, so this device's voice is used.")); });
			return aiP;
		}

		// Kokoro's text reader drops decimal points ("64.32" came out as "64 32"), so numbers are written out for it (English only)
		function aiText(t) {
			return String(t)
				.replace(/(\d),(?=\d{3}\b)/g, '$1')
				.replace(/(^|[^\d.])[-\u2212](?=\d)/g, '$1minus ')
				.replace(/(\d*)\.(\d+)/g, function (m, a, b) { return (a || '0') + ' point ' + b.split('').map(function (d) { return ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][d]; }).join(' '); })
				.replace(/\s*%/g, ' percent');
		}
		/* natural voice: the sentence is made before it plays (a few seconds on a computer without a fast GPU). The button shows a ring
		   filling up and the seconds left, from this browser's own past speed (localStorage mes-speak:kms = ms per letter, learned). */
		var KMS = 'mes-speak:kms', kms = 80;
		try { var k0 = +localStorage.getItem(KMS); if (k0 > 2 && k0 < 2000) kms = k0; } catch (e) {}
		function waitStart(btn, text) {
			if (btn && btn.__mw) btn.__mw(false);
			var t0 = performance.now(), est = 300 + kms * text.length, raf = 0, n = text.length;
			if (btn) {
				btn.classList.add('is-wait'); btn.style.setProperty('--mw-p', '0');
				var tick = function () {
					var el = performance.now() - t0, p = el / est, left = Math.ceil((est - el) / 1000);
					p = p < 0.9 ? p : 0.9 + 0.09 * (1 - Math.exp(-(p - 0.9) * 3));   // never reaches the end before the sound starts
					btn.style.setProperty('--mw-p', p.toFixed(3));
					btn.setAttribute('data-left', left >= 1 ? left + 's' : '…');
					raf = btn.classList.contains('is-wait') ? requestAnimationFrame(tick) : 0;
				};
				tick();
			}
			var fin = function (ok) {
				var cur = btn && btn.__mw === fin; cancelAnimationFrame(raf); if (cur) btn.__mw = null;
				if (cur) { btn.classList.remove('is-wait'); btn.removeAttribute('data-left'); btn.style.removeProperty('--mw-p'); }
				var el = performance.now() - t0;
				if (ok && n > 8 && el > 150) { kms = Math.max(3, Math.min(1500, kms * 0.5 + ((el - 300) / n) * 0.5)); try { localStorage.setItem(KMS, String(Math.round(kms))); } catch (e) {} }
			};
			if (btn) btn.__mw = fin;
			return fin;
		}
		var on = null, audio = null, tok = 0;
		function stop() { tok++; try { syn.cancel(); } catch (e) {} if (audio) { try { audio.pause(); } catch (e) {} audio = null; } if (on) on.classList.remove('is-on', 'is-wait'); on = null; }
		function done(btn, t) { if (t === tok && on === btn) { btn.classList.remove('is-on', 'is-wait'); on = null; } }
		function sayDevice(text, btn, t) {
			var u = new SpeechSynthesisUtterance(text); u.lang = LANG; if (voice) u.voice = voice; u.rate = pref.r;
			u.onend = u.onerror = function () { done(btn, t); };
			try { syn.speak(u); } catch (e2) { done(btn, t); }
		}
		function speak(text, btn) {
			stop(); var t = tok; on = btn; if (btn) btn.classList.add('is-on');
			if (/^ai:/.test(pref.v)) {
				if (!ai) { aiLoad().catch(function () {}); if (!speak.told) { speak.told = 1; CALCULATOR.toast(T('Getting the natural voice ready (one-time download). This device\'s voice speaks until then.')); } return sayDevice(text, btn, t); }
				var fin = waitStart(btn, aiText(text));
				ai.speak(aiText(text), { engine: 'kokoro', voice: pref.v.slice(3), speed: 1 }).then(function (r) {
					fin(t === tok); if (t !== tok) return;
					var url = URL.createObjectURL(new Blob([ai.wav(r.audio, r.sr)], { type: 'audio/wav' }));
					audio = new Audio(url); audio.playbackRate = pref.r; try { audio.preservesPitch = true; } catch (e) {}
					audio.onended = audio.onerror = function () { URL.revokeObjectURL(url); done(btn, t); };
					audio.play().catch(function () { URL.revokeObjectURL(url); done(btn, t); });
				}, function () { fin(false); if (t === tok) sayDevice(text, btn, t); });
				return;
			}
			sayDevice(text, btn, t);
		}
		$(document).on('click', '.pc-say:not(.pc-mine-say)', function (e) {
			e.preventDefault(); e.stopPropagation();
			var btn = this, wasOn = btn === on; stop(); if (wasOn) return;
			var text = sentence(btn.closest('.input-row')); if (text) speak(text, btn);
		});

		// the "🔊 Speak" panel (opened from the toolbar): show / hide the buttons, voice, speed
		var pop = null;
		function paintBtn() {
			var b = document.getElementById('pc-voicebtn'); if (!b) return;
			var hid = document.body.classList.contains('pc-nosay');
			b.textContent = (hid ? '🔇 ' : '🔊 ') + T('Speak') + ' ▾';
			b.title = hid ? T('Speak buttons are hidden: click to show them or choose a voice') : T('Speak buttons: voice, speed, show or hide');
			b.setAttribute('aria-expanded', String(!!(pop && !pop.hidden)));
		}
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pop && !pop.hidden && !e.defaultPrevented) closePop(true); });
		function closePop(focus) { if (!pop) return; pop.hidden = true; paintBtn(); var b = document.getElementById('pc-voicebtn'); if (focus && b) b.focus(); }
		function sample() { return (SAY[9] || '{A} {B} {R}').replace('{A}', '48').replace('{B}', '34').replace('{R}', ('64.32').replace('.', DEC)); }
		function fillVoices() {
			var sel = document.getElementById('pc-voice'); if (!sel) return;
			var h = '<option value="">' + T('Automatic (this device)') + '</option>';
			var dv = devVoices();
			// natural voices first: they sound far better, and at the end of a long device list nobody found them
			if (AIV.length) h += '<optgroup label="✨ ' + T('Natural AI voices (best sound, one-time download of about 92 MB)') + '">' + AIV.map(function (x) { return '<option value="ai:' + x[0] + '">✨ ' + x[1] + ' (' + x[2] + ')</option>'; }).join('') + '</optgroup>';
			if (dv.length) h += '<optgroup label="' + T('This device') + '">' + dv.map(function (x) { return '<option value="dev:' + String(x.voiceURI).replace(/"/g, '&quot;') + '">' + $('<i>').text(x.name + (x.localService ? '' : ' (online)')).html() + '</option>'; }).join('') + '</optgroup>';
			sel.innerHTML = h; sel.value = pref.v; if (sel.value !== pref.v) sel.value = '';
			if (sel.__mesSel && sel.__mesSel.refresh) sel.__mesSel.refresh();
			paintNat();
		}
		function paintNat() { var r = document.getElementById('pc-vnat'); if (!r) return; $(r).find('.pc-vchip').each(function () { this.classList.toggle('is-sel', this.getAttribute('data-v') === pref.v); }); }
		function openPop(anchor) {
			if (!pop) {
				pop = document.createElement('div'); pop.className = 'pc-vpop'; pop.hidden = true; pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', T('Voice'));
				pop.innerHTML = '<label class="pc-vshow"><input type="checkbox" id="pc-vshow"> ' + T('Show the 🔊 buttons next to the answers') + '</label>' +
					'<label for="pc-voice">' + T('Voice') + '</label><div class="pc-vsel"><select id="pc-voice"></select></div>' +
					(AIV.length ? '<div class="pc-vnat" id="pc-vnat"><span>✨ ' + T('Try a natural AI voice:') + '</span> ' + AIV.filter(function (x) { return /^(af_heart|am_michael|bf_emma|bm_george)$/.test(x[0]); }).map(function (x) { return '<button type="button" class="pc-vchip" data-v="ai:' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' : '') +
					'<label for="pc-vrate">' + T('Speed') + ' <b id="pc-vrate-v"></b></label><input type="range" id="pc-vrate" min="0.6" max="1.6" step="0.1">' +
					'<div class="pc-vrow"><button type="button" id="pc-vtest" class="pc-vbtn">' + T('Test') + '</button><button type="button" id="pc-vclose" class="pc-vbtn pc-vbtn--ghost">' + T('Close') + '</button></div><p id="pc-vnote" class="pc-vnote" aria-live="polite"></p>';
				anchor.parentNode.insertBefore(pop, anchor.nextSibling);
				var sel = document.getElementById('pc-voice'), rate = document.getElementById('pc-vrate');
				document.getElementById('pc-vshow').addEventListener('change', function () { setHidden(!this.checked); });
				$(pop).on('click', '.pc-vchip', function () { sel.value = this.getAttribute('data-v'); if (sel.__mesSel && sel.__mesSel.refresh) sel.__mesSel.refresh(); sel.dispatchEvent(new Event('change')); });
				sel.addEventListener('change', function () {
					pref.v = sel.value; savePref(); pickVoice(); note(''); paintNat();
					if (/^ai:/.test(pref.v)) { if (!ai) aiLoad().then(function () { speak(sample(), null); }, function () {}); else speak(sample(), null); }
					else speak(sample(), null);
				});
				rate.addEventListener('input', function () { pref.r = Math.round(+rate.value * 10) / 10; document.getElementById('pc-vrate-v').textContent = pref.r.toFixed(1) + '×'; savePref(); });
				rate.addEventListener('change', function () { speak(sample(), null); });
				document.getElementById('pc-vtest').addEventListener('click', function () { speak(sample(), null); });
				document.getElementById('pc-vclose').addEventListener('click', function () { closePop(true); });
				// a searchable list when there are many voices (main_js/select-search.js; plain select where it can't load, e.g. the app)
				if (!window.Capacitor) { var sc = document.createElement('script'); sc.src = '/main_js/select-search.js'; sc.onload = function () { if (window.MESSelect && sel.options.length >= 10) { try { sel.__mesSel = MESSelect.enhance(sel, { placeholder: T('Search voices…') }); } catch (e) {} } }; document.head.appendChild(sc); }
			}
			document.getElementById('pc-vshow').checked = !document.body.classList.contains('pc-nosay');
			fillVoices();
			var rate2 = document.getElementById('pc-vrate'); rate2.value = pref.r; document.getElementById('pc-vrate-v').textContent = pref.r.toFixed(1) + '×';
			pop.hidden = !pop.hidden; paintBtn();
			if (/^ai:/.test(pref.v) && !pop.hidden && !ai) note(T('This natural voice downloads the first time it speaks (about 92 MB, once).'));
		}

		function setHidden(h) {
			document.body.classList.toggle('pc-nosay', h);
			try { if (h) localStorage.setItem(KEY, '0'); else localStorage.removeItem(KEY); } catch (e) {}
			var c = document.getElementById('pc-vshow'); if (c) c.checked = !h;
			if (h) stop();
			paintBtn();
		}
		var hidden = false; try { hidden = localStorage.getItem(KEY) === '0'; } catch (e) {}
		document.body.classList.toggle('pc-nosay', hidden);
		ensure();
		return { icon: ICON, stop: stop, ensure: ensure, sentence: sentence, setHidden: setHidden, openPop: openPop, speak: speak, pref: pref, hidden: function () { return document.body.classList.contains('pc-nosay'); } };
	})();
	window.PCSay = PCSay;

	/* ---- Charts (2026-12-03): a small picture under every calculation that has an answer, showing what the numbers mean.
	   "Part of a whole" rows (1, 2, 3, 7, 8) = a ring + a bar of the part inside the whole; increase / decrease rows (4, 9, 10) = before and
	   after bars with the change coloured; percentage difference (5) = the two bars and their average; mixed fraction (6) = squares.
	   Drag a round handle (or the ring) to change the row's numbers: the value is written into the row's own input box and an "input"
	   event fires, so the answer, the formula, saved values, share links and Labels / Save all work as if it was typed. Handles are not
	   Tab stops (Tab still goes input to input). "Hide charts" in the toolbar hides them all (localStorage mes-percentagecalculator:charts = "0").
	   2026-12-04: the drawing itself lives in js/pc-kit.js (shared with the guide pages); this part only ties it to the rows. ---- */
	var PCChart = (function () {
		if (!window.PCKit || !window.SVGElement || !document.querySelector) return null;
		var KEY = 'mes-percentagecalculator:charts';
		var num = function (row) { return $(row).find('.input').map(function () { return CALCULATOR.parseNum($(this).val()); }).get(); };
		var eqOf = function (row) { var e = row.closest('.equation'); return e ? parseInt(e.id.replace('equation-', ''), 10) : 0; };
		var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
		function chartOf(row) {
			if (row.__pcc && row.__pcc.el.parentNode === row) return row.__pcc;
			$(row).children('.pc-chart').remove();   // a copy made by the + button (its listeners don't come with it)
			var c = row.__pcc = PCKit.chart(row, {
				T: T, dec: DEC,
				// the picture grows with its box: up to 2.6x in the big view, 1.7x in Fill window, 1.5x on the page
				maxScale: function () { var e = row.closest('.equation'); return e && e.classList.contains('pc-bigeq') ? 2.6 : document.documentElement.classList.contains('pc-fill-on') ? 1.7 : 1.5; },
				spec: function () { return PCKit.spec(eqOf(row), num(row)); },
				hidden: function () { return document.body.classList.contains('pc-nochart'); },
				write: function (list) {
					var ins = row.querySelectorAll('.input'), last = null;
					list.forEach(function (c2) { var el = ins[c2[0]]; if (el && el.value !== c2[1]) { el.value = c2[1]; last = el; } });
					if (last) last.dispatchEvent(new Event('input', { bubbles: true }));
				}
			});
			return c;
		}
		function render(row) { var c = chartOf(row); if (c) c.render(); }
		function renderAll() { $('.input-row').each(function () { render(this); }); }
		var BAR = '<svg class="pc-chartbtn-ico" viewBox="0 0 16 14" aria-hidden="true"><rect x="1" y="7" width="3.2" height="6" fill="currentColor"/><rect x="6.4" y="3" width="3.2" height="10" fill="currentColor"/><rect x="11.8" y="5" width="3.2" height="8" fill="currentColor"/></svg>';
		function paintBtn() {
			var btn = document.getElementById('pc-chartbtn'); if (!btn) return;
			var hid = document.body.classList.contains('pc-nochart');
			btn.innerHTML = BAR + esc(hid ? T('Show charts') : T('Hide charts'));
			btn.setAttribute('aria-pressed', hid ? 'false' : 'true');
		}
		function setHidden(hd) {
			document.body.classList.toggle('pc-nochart', hd);
			try { if (hd) localStorage.setItem(KEY, '0'); else localStorage.removeItem(KEY); } catch (e) {}
			paintBtn(); if (!hd) renderAll();
		}
		var hid0 = false; try { hid0 = localStorage.getItem(KEY) === '0'; } catch (e) {}
		document.body.classList.toggle('pc-nochart', hid0);

		// every answer update redraws that row's chart (typing, saved values, share links, "Type it in words", the + row, Clear all)
		var calc0 = CALCULATOR.calcRow;
		CALCULATOR.calcRow = function (row) { calc0(row); try { render(row); } catch (e) {} };
		return { render: render, renderAll: renderAll, setHidden: setHidden, paintBtn: paintBtn, hidden: function () { return document.body.classList.contains('pc-nochart'); } };
	})();
	window.PCChart = PCChart;

	// click an answer to copy it
	$(document).on('click', '.answer', function () {
		var t = $(this).text().replace(/ /g, ' ').trim(); if (!t) return;
		CALCULATOR.copyText(t, TF('Copied {n}', t));
	});

	// share: no server any more, the link itself holds the numbers; the box shows it and the scissors copy it
	$("#share-calc-button").click(function () {
		var d = CALCULATOR.collect();
		if (CALCULATOR.isEmpty(d)) { $("#url-to-share").val("https://mes.fm" + PATH); }
		else $("#url-to-share").val(CALCULATOR.shareLink());
		if ($("#share-calc-url-container").hasClass("hide")) {
			$("#share-calc-url-container").fadeIn(500).removeClass("hide").css("display", "inline-block");
		}
		$(this).html(T("Update Calculations"));
		if (!CALCULATOR.isEmpty(d)) CALCULATOR.copyText($("#url-to-share").val(), T('Link copied'));
	});
	$("#copy-link-button").click(function () { CALCULATOR.copyText($("#url-to-share").val(), T('Link copied')); });

	// accessibility + phone keyboards
	$('.input').attr('inputmode', 'decimal');
	$('.answer').attr({ 'aria-live': 'polite', title: T('Click to copy') });
	$('.formula').each(function () { $(this).closest('.box-container').data('f', $(this).text()); $(this).data('f', $(this).text()); });

	/* ---- Layout: every calculation has its own small bar of buttons (2026-12-29, replaces the "Custom layout / Hide icons" switch) ----
	   On a computer the bar shows while the mouse is over a calculation (or when Tab reaches it); at rest only a faint "⋯" sits in the corner.
	   On a touch screen the "⋯" opens it. The bar: drag handle, (touch) up / down, width, big view, fold, hide; the person's own calculations
	   get the same bar with change / duplicate / remove. Saved per browser in localStorage pcLayout = {order, collapsed, hidden}; `order` may hold
	   ids of own calculations ("pc-mine-c<id>") when these are shown between the others. Other blocks add buttons with decorate(fn). ---- */
	window.PCLayout = (function () {
		var KEY = 'pcLayout';
		var first = document.getElementById('equation-1');
		if (!first) return { expandAll: function () {} };
		// 2026-12-04: the calculations sit in their own box (.pc-eqs), so they can be laid out in columns ("Columns" in the toolbar)
		var all = $('.equation').get(), parent = document.createElement('div');
		parent.className = 'pc-eqs pc-cols-a';
		all[0].parentNode.insertBefore(parent, all[0]);
		all.forEach(function (e) { parent.appendChild(e); });
		var DEFAULT = all.map(function (e) { return e.id; });
		var MINE = /^pc-mine-c/, okId = function (id) { return DEFAULT.indexOf(id) > -1 || MINE.test(id); };
		var state = { order: DEFAULT.slice(), collapsed: [], hidden: [] }, decos = [], resets = [], mineCtx = null;

		try {
			var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
			// a saved order from before a calculation was added keeps working: the new one goes to the end (2026-12-22)
			if (saved && Array.isArray(saved.order)) {
				var known = saved.order.filter(function (id, i, l) { return okId(id) && l.indexOf(id) === i; });
				if (known.length) state.order = known.concat(DEFAULT.filter(function (id) { return known.indexOf(id) < 0; }));
			}
			if (saved && Array.isArray(saved.collapsed)) state.collapsed = saved.collapsed.filter(okId);
			if (saved && Array.isArray(saved.hidden)) state.hidden = saved.hidden.filter(function (id) { return DEFAULT.indexOf(id) > -1; });
		} catch (e) {}

		function save() {
			try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
		}

		function label(eq) {
			if (eq.classList.contains('pc-mine-card')) {
				var s = Array.prototype.map.call(eq.querySelectorAll('.pc-mine-w, .pc-mine-in'), function (n) { return n.tagName === 'INPUT' ? '__' : n.textContent; }).join('').replace(/\s+/g, ' ').trim();
				return s || eq.getAttribute('data-lab') || T('Answer');
			}
			var box = eq.querySelector('.eq-text');
			if (!box) return T('Percentage of the mixed fraction');
			var out = '', nodes = Array.prototype.slice.call(box.childNodes);
			// rows whose sentence says B first keep A, B in the HTML and show them with CSS order (translated pages, data-ord)
			if (box.hasAttribute('data-ord')) nodes.sort(function (x, y) { return ((x.style && +x.style.order) || 0) - ((y.style && +y.style.order) || 0); });
			nodes.forEach(function (n) {
				if (n.nodeType === 3) out += n.textContent;
				else if (n.tagName === 'INPUT' || (n.classList && n.classList.contains('pck-w'))) out += '__';
				else if (!n.classList.contains('button-icon')) out += n.textContent;
			});
			out = out.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
			var tag = CALCULATOR.getLabel(eq.id);
			return tag ? tag + ': ' + out : out;
		}

		var svg = function (d) { return '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
		// drag handle: two columns of three dots
		var GRIP = '<svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="2.5" r="1.25"/><circle cx="8" cy="2.5" r="1.25"/><circle cx="4" cy="6" r="1.25"/><circle cx="8" cy="6" r="1.25"/><circle cx="4" cy="9.5" r="1.25"/><circle cx="8" cy="9.5" r="1.25"/></g></svg>';
		var DOTS = '<svg viewBox="0 0 16 6" width="16" height="6" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.6"/><circle cx="8" cy="3" r="1.6"/><circle cx="13.5" cy="3" r="1.6"/></g></svg>';
		// "fold" icon: one chevron, up while the calculation is open (click to collapse) and down once it is collapsed
		var FOLD_IN = svg('M2 8l4-4 4 4'), FOLD_OUT = svg('M2 4l4 4 4-4'), UP = svg('M6 10.5V1.5M2.5 5L6 1.5 9.5 5'), DOWN = svg('M6 1.5v9M2.5 7L6 10.5 9.5 7');
		var HIDE = svg('M1 6c1.3-2.2 3-3.3 5-3.3S9.7 3.8 11 6C9.7 8.2 8 9.3 6 9.3S2.3 8.2 1 6zM2 10.5L10 1.5');

		function el(id) { return document.getElementById(id); }
		function toolBtn(cls, ico, text, title) {
			var b = document.createElement('button'); b.type = 'button'; b.className = 'pc-tool ' + cls; b.innerHTML = ico; b.tabIndex = -1;
			b.title = title || text; b.setAttribute('aria-label', text); return b;
		}

		// gives one calculation (or one of the person's own cards) its bar, its "⋯" and its folded line
		function build(eq) {
			var mine = eq.classList.contains('pc-mine-card');
			var ctl = document.createElement('div'); ctl.className = 'pc-ctl'; ctl.setAttribute('role', 'toolbar'); ctl.setAttribute('aria-label', TF('Buttons for: {n}', label(eq)));
			var grip = toolBtn('pc-grip', GRIP, T('Reorder this calculation: drag, or use the up and down arrow keys'), T('Drag to reorder')); grip.tabIndex = 0;
			ctl.appendChild(grip);
			var up = toolBtn('pc-up', UP, T('Move up')), dn = toolBtn('pc-dn', DOWN, T('Move down'));
			ctl.appendChild(up); ctl.appendChild(dn);
			var fold = toolBtn('pc-toggle', FOLD_IN, T('Collapse this calculation'), T('Collapse')); ctl.appendChild(fold);
			if (!mine) { var hide = toolBtn('pc-hide', HIDE, T('Hide this calculation')); ctl.appendChild(hide); hide.addEventListener('click', function () { setHidden(eq.id, true); }); }
			var dots = document.createElement('button'); dots.type = 'button'; dots.className = 'pc-dots'; dots.innerHTML = DOTS; dots.tabIndex = -1;
			dots.title = T('Move, fold, hide…'); dots.setAttribute('aria-label', TF('Buttons for: {n}', label(eq))); dots.setAttribute('aria-expanded', 'false');
			var sum = document.createElement('button');
			sum.type = 'button';
			sum.className = 'pc-summary';
			sum.setAttribute('aria-label', TF('Expand: {n}', label(eq)));
			sum.innerHTML = '<span class="pc-summary-text"></span>';
			sum.querySelector('.pc-summary-text').textContent = label(eq);
			eq.insertBefore(sum, eq.firstChild);
			eq.appendChild(dots); eq.appendChild(ctl);
			grip.addEventListener('pointerdown', function (e) { startDrag(eq, grip, e); });
			up.addEventListener('click', function () { move(eq, -1, '.pc-up'); });
			dn.addEventListener('click', function () { move(eq, 1, '.pc-dn'); });
			fold.addEventListener('click', function () { setCollapsed(eq.id, !isCollapsed(eq.id)); });
			sum.addEventListener('click', function () { setCollapsed(eq.id, false); });
			dots.addEventListener('click', function () { openCtl(eq.classList.contains('pc-ctl-open') ? null : eq); });
			// one Tab stop per bar: ← → go through its buttons, ↑ ↓ on the handle move the calculation
			ctl.addEventListener('keydown', function (e) {
				if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (e.target.closest('.pc-grip')) { e.preventDefault(); move(eq, e.key === 'ArrowUp' ? -1 : 1, '.pc-grip'); } return; }
				if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
				e.preventDefault(); e.stopPropagation();
				var bs = Array.prototype.filter.call(ctl.querySelectorAll('button'), function (b) { return b.offsetWidth; }), i = bs.indexOf(document.activeElement);
				var step = (e.key === 'ArrowRight') === (getComputedStyle(ctl).direction !== 'rtl') ? 1 : -1;
				if (bs.length) bs[(i + step + bs.length) % bs.length].focus();
			});
			decos.forEach(function (f) { f(eq, ctl); });
			paintOne(eq);
		}
		function openCtl(eq) {
			$('.pc-ctl-open').each(function () { if (this !== eq) { this.classList.remove('pc-ctl-open'); $(this).children('.pc-dots').attr('aria-expanded', 'false'); } });
			if (eq) { eq.classList.add('pc-ctl-open'); $(eq).children('.pc-dots').attr('aria-expanded', 'true'); }
		}
		document.addEventListener('pointerdown', function (e) { var c = e.target.closest && e.target.closest('.pc-ctl-open'); if (!c || !e.target.closest('.pc-ctl, .pc-dots')) openCtl(e.target.closest && e.target.closest('.pc-dots') ? c : null); }, true);
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.querySelector('.pc-ctl-open')) { openCtl(null); e.preventDefault(); } }, true);

		function isCollapsed(id) { return state.collapsed.indexOf(id) > -1; }
		function isHidden(id) { return state.hidden.indexOf(id) > -1; }
		function present() { return state.order.map(el).filter(Boolean); }
		function mineIds() { return Array.prototype.map.call(document.querySelectorAll('.pc-mine-card'), function (c) { return c.id; }); }
		function cards() { return $('.equation, .pc-mine-card').get(); }

		function paintOne(eq) {
			var c = isCollapsed(eq.id), t = eq.querySelector('.pc-ctl .pc-toggle');
			eq.classList.toggle('pc-collapsed', c); eq.classList.toggle('pc-hid', isHidden(eq.id));
			if (!t) return;
			t.innerHTML = c ? FOLD_OUT : FOLD_IN;
			t.title = c ? T('Expand') : T('Collapse');
			t.setAttribute('aria-label', c ? T('Expand this calculation') : T('Collapse this calculation'));
			t.setAttribute('aria-expanded', c ? 'false' : 'true');
		}
		function paint() {
			// only what is out of place moves in the page, so a box being typed in keeps its cursor
			var cur = parent.firstElementChild, form = parent.querySelector('.pc-mine-form'), after = form && form.__after;
			present().forEach(function (e) {
				if (e.parentNode !== parent) return;
				[e].concat(form && after === e.id ? [form] : []).forEach(function (n) { if (n === cur) cur = cur.nextElementSibling; else parent.insertBefore(n, cur); });
			});
			cards().forEach(paintOne);
			var cs = cards().filter(function (e) { return !isHidden(e.id); });
			var b = document.getElementById('pc-collapse-all');
			if (b) b.textContent = cs.length && cs.every(function (e) { return isCollapsed(e.id); }) ? T('Expand all') : T('Collapse all');
			var r = document.getElementById('pc-reset');
			if (r) r.style.display = isDefault() ? 'none' : '';
			paintHidden();
		}
		function isDefault() {
			var o = state.order.filter(function (id) { return el(id); }), d = DEFAULT.concat(mineIds().filter(function (id) { return el(id).parentNode === parent; }).sort(function (a, b) { return +el(a).getAttribute('data-i') - +el(b).getAttribute('data-i'); }));
			return o.filter(function (id) { return d.indexOf(id) > -1; }).join() === d.join() && !state.collapsed.some(el) && !state.hidden.length && resets.every(function (r) { return !r.changed(); });
		}
		// hidden calculations wait in a line under the others: click one to bring it back
		var strip = document.createElement('div'); strip.className = 'pc-hidstrip'; strip.hidden = true;
		parent.parentNode.insertBefore(strip, parent.nextSibling);
		function paintHidden() {
			strip.hidden = !state.hidden.length; strip.innerHTML = ''; if (strip.hidden) return;
			$('<span class="pc-hidstrip-l"></span>').text(T('Hidden calculations:')).appendTo(strip);
			state.hidden.forEach(function (id) {
				$('<button type="button" class="pc-hidchip"></button>').text('＋ ' + label(el(id))).attr('title', T('Show this calculation again')).on('click', function () { setHidden(id, false); }).appendTo(strip);
			});
			if (state.hidden.length > 1) $('<button type="button" class="pc-link"></button>').text(T('Show all')).on('click', function () { state.hidden = []; save(); paint(); }).appendTo(strip);
		}
		function setHidden(id, h) {
			var i = state.hidden.indexOf(id);
			if (h && i < 0) state.hidden.push(id);
			if (!h && i > -1) state.hidden.splice(i, 1);
			openCtl(null); save(); paint();
			if (h) CALCULATOR.toast(T('Hidden. Click here to bring it back.'), function () { setHidden(id, false); });
			else flash(el(id));
		}

		// a yellow frame for a few seconds, so the eye finds the calculation that was just filled in ("Type it in words", links, brought back)
		function flash(eq) {
			if (!eq) return;
			eq.classList.remove('pc-flash'); void eq.offsetWidth; eq.classList.add('pc-flash');
			clearTimeout(eq.__fl); eq.__fl = setTimeout(function () { eq.classList.remove('pc-flash'); }, 4600);
			try { eq.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' }); } catch (e) {}
			setTimeout(function () { var r = eq.getBoundingClientRect(); if (r.bottom < 40 || r.top > window.innerHeight - 60) try { eq.scrollIntoView({ block: 'center' }); } catch (e) {} }, 900);   // the smooth scroll was interrupted
		}
		// make sure a calculation can be seen: not hidden, not folded, and the one on show in the big view
		function reveal(eq) {
			if (isHidden(eq.id)) { state.hidden.splice(state.hidden.indexOf(eq.id), 1); save(); }
			if (isCollapsed(eq.id)) { state.collapsed.splice(state.collapsed.indexOf(eq.id), 1); save(); }
			paint();
			if (window.PCBig && PCBig.current() && PCBig.current() !== eq.id) PCBig.set(eq.id);
		}

		// Smooth re-ordering (FLIP): note where every card is, re-order the DOM, then slide each card from where it
		// was to where it now is. A card passed in `skip` (the one being dragged) is positioned by the drag instead.
		var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		function layoutTop(n) { var t = 0; while (n) { t += n.offsetTop; n = n.offsetParent; } return t; }   // ignores transforms
		function layoutLeft(n) { var t = 0; while (n) { t += n.offsetLeft; n = n.offsetParent; } return t; }
		function animated(host, doIt, skip) {
			if (reduceMotion) { doIt(); return; }
			var cs = Array.prototype.filter.call(host.children, function (c) { return c !== skip && c.matches('.equation, .pc-mine-card'); });
			var first = cs.map(function (c) { var r = c.getBoundingClientRect(); return [r.left, r.top]; });
			doIt();
			cs.forEach(function (c) { c.style.transition = 'none'; c.style.transform = ''; });
			var moves = [];
			cs.forEach(function (c, i) {
				var r = c.getBoundingClientRect(), dx = first[i][0] - r.left, d = first[i][1] - r.top;
				if (Math.abs(d) > 1 || Math.abs(dx) > 1) { c.style.transform = 'translate(' + dx + 'px,' + d + 'px)'; moves.push(c); }
			});
			if (!moves.length) return;
			void host.offsetHeight;   // commit the start positions
			moves.forEach(function (c) {
				c.style.transition = 'transform 220ms cubic-bezier(.2,.8,.3,1)';
				c.style.transform = '';
				c.addEventListener('transitionend', function f(ev) { if (ev.target !== c) return; c.removeEventListener('transitionend', f); c.style.transition = ''; });
			});
		}

		// where a card can be moved: between all calculations in the grid, or (own cards shown at the top) inside their own list
		var gridCtx = {
			host: parent,
			ids: function () { return present().filter(function (e) { return e.parentNode === parent && !isHidden(e.id); }).map(function (e) { return e.id; }); },
			set: function (ids) {   // ids = the visible ones in their new order; hidden ones keep the neighbour they had before them
				var out = [], vis = ids.slice();
				state.order.forEach(function (id) { if (ids.indexOf(id) > -1) out.push(vis.shift()); else out.push(id); });
				state.order = out; paint();
			},
			done: function () { save(); paint(); }
		};
		function ctxOf(eq) { return eq.parentNode === parent ? gridCtx : mineCtx; }

		function move(eq, dir, focusSel) {
			var ctx = ctxOf(eq), ids = ctx.ids(), i = ids.indexOf(eq.id), j = i + dir;
			if (i < 0 || j < 0 || j >= ids.length) return;
			ids.splice(i, 1); ids.splice(j, 0, eq.id);
			animated(ctx.host, function () { ctx.set(ids); }); ctx.done();
			var b = el(eq.id).querySelector('.pc-ctl ' + focusSel); if (b) b.focus();
			try { eq.scrollIntoView({ block: 'nearest' }); } catch (e) {}
		}

		// Drag a calculation by its handle (mouse, touch or pen). The card follows the pointer: whichever
		// slot the pointer is over, the card takes, and the order is saved when it is released.
		function startDrag(eq, grip, e) {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			e.preventDefault();
			var ctx = ctxOf(eq), host = ctx.host;
			var pid = e.pointerId, lastY = e.clientY, lastX = e.clientX, raf = 0, active = true;
			// the card is lifted and follows the pointer; where it was grabbed stays under the finger
			var r0 = eq.getBoundingClientRect(), grab = e.clientY - r0.top, grabX = e.clientX - r0.left;
			var cols = function () { return host.classList.contains('pc-multi'); };
			eq.style.transition = 'none'; eq.style.zIndex = 30;
			eq.classList.add('pc-dragging');
			document.body.classList.add('pc-sorting');
			follow();

			// layoutTop / layoutLeft are page positions; in Fill window the calculator box scrolls instead of the page
			function scY() { return main && main.classList.contains('pc-fill') ? main.scrollTop : window.pageYOffset; }
			function follow() {
				var dy = (lastY - grab) - (layoutTop(eq) - scY());
				var dx = cols() ? (lastX - grabX) - (layoutLeft(eq) - window.pageXOffset) : 0;
				eq.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.015)';
			}

			function place() {
				var now = ctx.ids(), others = now.filter(function (id) { return id !== eq.id; });
				var idx = 0, y = lastY + scY(), x = lastX + window.pageXOffset, multi = cols(), rtl = getComputedStyle(host).direction === 'rtl';
				others.forEach(function (id) {
					var o = el(id), t = layoutTop(o), l = layoutLeft(o);   // untransformed layout, so cards still gliding don't confuse the slot choice
					if (!multi) { if (y > t + o.offsetHeight / 2) idx++; return; }
					// columns (masonry): a card comes before the pointer when the pointer is past it
					// (masonry places cards in order of their tops, so "before" = its middle is above the pointer, or it starts above and the pointer is right of its centre)
					var mid = l + o.offsetWidth / 2;
					if (y > t + o.offsetHeight / 2 || (y >= t && (rtl ? x < mid : x > mid))) idx++;
				});
				others.splice(idx, 0, eq.id);
				if (others.join() !== now.join()) animated(host, function () { ctx.set(others); }, eq);
				follow();
			}
			function tick() {
				if (!active) return;
				var edge = 70, speed = 0;
				if (lastY < edge) speed = -Math.ceil((edge - lastY) / 5);
				else if (lastY > window.innerHeight - edge) speed = Math.ceil((lastY - (window.innerHeight - edge)) / 5);
				if (speed) { if (main && main.classList.contains('pc-fill')) main.scrollTop += speed; else window.scrollBy(0, speed); place(); } else follow();
				raf = requestAnimationFrame(tick);
			}
			// Listen on the window, not the handle: re-ordering re-inserts the dragged card into the page, and the
			// browser drops pointer capture from an element that is moved, which ended the drag after one slot.
			function onMove(ev) { if (ev.pointerId !== pid) return; lastY = ev.clientY; lastX = ev.clientX; place(); }
			function end(ev) {
				if (!active || (ev && ev.pointerId !== undefined && ev.pointerId !== pid)) return;
				active = false;
				cancelAnimationFrame(raf);
				window.removeEventListener('pointermove', onMove, true);
				window.removeEventListener('pointerup', end, true);
				window.removeEventListener('pointercancel', end, true);
				window.removeEventListener('blur', end);
				eq.classList.remove('pc-dragging');
				document.body.classList.remove('pc-sorting');
				ctx.done();
				// settle: ease the card from where it was let go into its slot
				if (reduceMotion) { eq.style.transition = ''; eq.style.transform = ''; eq.style.zIndex = ''; }
				else {
					void eq.offsetHeight;
					eq.style.transition = 'transform 200ms cubic-bezier(.2,.8,.3,1)'; eq.style.transform = '';
					var fin = function () { eq.removeEventListener('transitionend', fin); eq.style.transition = ''; eq.style.zIndex = ''; };
					eq.addEventListener('transitionend', fin); setTimeout(fin, 300);
				}
			}
			window.addEventListener('pointermove', onMove, true);
			window.addEventListener('pointerup', end, true);
			window.addEventListener('pointercancel', end, true);
			window.addEventListener('blur', end);
			raf = requestAnimationFrame(tick);
		}

		function setCollapsed(id, c) {
			var i = state.collapsed.indexOf(id);
			if (c && i < 0) state.collapsed.push(id);
			if (!c && i > -1) state.collapsed.splice(i, 1);
			openCtl(null); save(); paint();
			var eq = el(id), f = c ? eq.querySelector('.pc-summary') : eq.querySelector('.input, .pc-mine-in');
			if (f && !(window.matchMedia && matchMedia('(hover: none)').matches)) f.focus({ preventScroll: true });   // (a phone would open its keyboard)
			if (!c) { $(eq).find('.input-row').each(function () { if (window.PCChart) PCChart.render(this); }); if (eq.__pcc) eq.__pcc.render(); }
		}

		// toolbar
		var bar = document.createElement('div');
		bar.className = 'pc-toolbar';
		var main = document.getElementById('main-content');
		bar.innerHTML = '<button type="button" id="pc-clear" class="pc-link" title="' + T('Empty every calculation') + '">' + T('Clear all') + '</button><button type="button" id="pc-reset" class="pc-link" style="display:none" title="' + T('Put every calculation back in its first place and size') + '">' + T('Reset layout') + '</button><button type="button" id="pc-collapse-all" class="pc-link">' + T('Collapse all') + '</button>';
		parent.parentNode.insertBefore(bar, parent);
		document.getElementById('pc-clear').addEventListener('click', function () { CALCULATOR.clearAll(); });
		document.getElementById('pc-collapse-all').addEventListener('click', function () {
			var ids = cards().map(function (e) { return e.id; }), open = ids.some(function (id) { return !isHidden(id) && !isCollapsed(id); });
			state.collapsed = open ? ids : [];
			save(); paint();
			if (!open && window.PCChart) PCChart.renderAll();
		});
		document.getElementById('pc-reset').addEventListener('click', function () {
			state = { order: DEFAULT.slice(), collapsed: [], hidden: [] };
			resets.forEach(function (r) { r.reset(); });
			sync(); save();
		});
		// own calculations came or went: new ones join the order at the end
		function sync() {
			mineIds().sort(function (a, b) { return +el(a).getAttribute('data-i') - +el(b).getAttribute('data-i'); }).forEach(function (id) { if (state.order.indexOf(id) < 0) state.order.push(id); });
			paint();
		}

		DEFAULT.forEach(function (id) { build(el(id)); });
		paint();

		return {
			// a shared link or a named save was opened: its values must be visible
			expandAll: function () {
				state.collapsed = [];
				state.hidden = state.hidden.filter(function (id) { return !$(el(id)).find('.input').get().some(function (i) { return i.value; }); });
				paint();
			},
			build: build, sync: sync, flash: flash, reveal: reveal, isHidden: isHidden, repaint: paint,
			decorate: function (f) { decos.push(f); cards().forEach(function (c) { var t = c.querySelector('.pc-ctl'); if (t) f(c, t); }); },
			onReset: function (r) { resets.push(r); },          // {changed(), reset()}
			setMineCtx: function (c) { mineCtx = c; },
			prune: function (ids) { ['order', 'collapsed'].forEach(function (k) { state[k] = state[k].filter(function (id) { return !MINE.test(id) || ids.indexOf(id) > -1; }); }); },
			toolBtn: toolBtn,
			refreshSummaries: function () {
				DEFAULT.forEach(function (id) {
					var eq = el(id), t = eq.querySelector('.pc-summary-text'), sum = eq.querySelector('.pc-summary');
					if (t) { t.textContent = label(eq); if (sum) sum.setAttribute('aria-label', TF('Expand: {n}', label(eq))); }
				});
				paintHidden();
			}
		};
	})();


	/* ---- Labels and Save (as in the app): the toolbar buttons, a label field per calculation, the strip of saved scenarios ---- */
	(function () {
		var bar = document.querySelector('.pc-toolbar'), main = document.getElementById('main-content');
		if (!bar || !main) return;
		CALCULATOR.labels = CALCULATOR.readJ(CALCULATOR.LABELS, {});
		$('.equation').each(function () {
			var key = this.id.replace('equation-', ''), $f = $('<div class="calc-label-field"></div>'), $i = $('<input type="text" maxlength="40" autocomplete="off">');
			$i.attr({ 'data-eq': key, placeholder: T('Label: e.g. Personal taxes, Business, Discount'), 'aria-label': TF('Label for calculation {n}', key) }).val(CALCULATOR.labels[key] || '');
			$i.on('input', function () { var l = $.extend({}, CALCULATOR.labels); l[key] = this.value; CALCULATOR.labels = l; CALCULATOR.writeJ(CALCULATOR.LABELS, l); if (window.PCLayout) window.PCLayout.refreshSummaries(); });
			$f.append($i); var first = $(this).find('.input-row').first(); if (first.length) $f.insertBefore(first); else $(this).append($f);
		});
		var $labels = $('<button type="button" id="pc-labels" class="pc-link" aria-pressed="false">' + T('Labels') + '</button>').on('click', function () { CALCULATOR.showLabels(!document.body.classList.contains('pc-show-labels')); });
		var $save = $('<button type="button" id="pc-save" class="pc-link" title="' + T('Keep the current numbers under a name') + '">' + T('Save') + '</button>').on('click', CALCULATOR.saveCurrent);
		$(bar).prepend($save).prepend($labels);
		if (PCChart) { $('<button type="button" id="pc-chartbtn" class="pc-link" aria-pressed="true"></button>').attr('title', T('Show or hide a chart under each calculation')).on('click', function () { PCChart.setHidden(!PCChart.hidden()); }).insertAfter($save); PCChart.paintBtn(); }
		$('<div id="pc-saved-strip" class="pc-saved-strip" aria-label="' + T('Saved calculations') + '"></div>').insertAfter(bar);
		CALCULATOR.showLabels(CALCULATOR.readJ(CALCULATOR.LSHOW, 0) == 1);
		if (PCSay && bar) {
			var $vb = $('<button type="button" id="pc-voicebtn" class="pc-link" aria-expanded="false" aria-haspopup="true"></button>').on('click', function () { PCSay.openPop(bar); });
			$(bar).append($vb); PCSay.setHidden(PCSay.hidden());
		}
		CALCULATOR.renderSaves();
		if (window.PCLayout) window.PCLayout.refreshSummaries();
	})();

	/* ---- Smart number boxes (2026-12-04, js/pc-kit.js): ▲ ▼ inside every box (+1 / −1, hold to repeat, Shift = 10; on a touch screen − at
	   the left and + at the right), ArrowUp / ArrowDown, and an "=" button in the box whenever it holds a sum (13/5 + 4) that swaps the sum
	   for its result (Enter does the same). The row works the sum out as you type anyway. "View" in the toolbar can hide the ▲ ▼. ---- */
	var SMART = window.PCKit ? {
		T: T, dec: DEC, plain: CALCULATOR.plainNum, digits: CALCULATOR.digits, num: CALCULATOR.parseNum,
		fmt: function (v, d) {
			var t;
			if (d >= 0) t = v.toFixed(d);
			else { var a = Math.abs(v); t = a !== 0 && a < 1e-6 ? v.toFixed(10).replace(/0+$/, '') : String(+v.toPrecision(10)); }
			if (t === '-0') t = '0';
			return t.replace('.', DEC);
		}
	} : null;
	if (SMART) {
		var stc = document.createElement('style');   // the boxes get a little wider so the number still has room beside the ▲ ▼
		stc.textContent = '.equation .pck-w>.input{width:5.7em}.equation .pck-w>.small-input{width:4.6em}.equation .fraction-line{width:4.6em}' +
			'@media (pointer:coarse){.equation .pck-w>.input{width:6.8em}.equation .pck-w>.small-input{width:6.3em}.equation .fraction-line{width:6.3em}}' +
			'body.pck-nostep .equation .pck-w>.input{width:4.5em}body.pck-nostep .equation .pck-w>.small-input{width:3.4em}body.pck-nostep .equation .fraction-line{width:3.4em}' +
			'.equation .pck-w.pck-x>.input{width:7.2em}@media (pointer:coarse){.equation .pck-w.pck-x>.input{width:8.6em}}';
		document.head.appendChild(stc);
		$('.equation .input').each(function () { PCKit.smart(this, SMART); });
		var calc1 = CALCULATOR.calcRow;
		CALCULATOR.calcRow = function (row) { calc1(row); $(row).find('.input').each(function () { PCKit.refresh(this); }); };
	}

	/* ---- View (2026-12-04): calculations in columns (Auto = as many as fit, 1-4), the ▲ ▼ buttons on / off, and Fill window: the calculator
	   covers the whole browser window (Esc or the button goes back). Saved as localStorage mes-percentagecalculator:view = {c: 'a'|'1'..'4', s: 0|1}.
	   The page's own Standard | Wide | Theatre switch (main_js/aside.js) sets the width; Auto puts two or more columns side by side once there is room. ---- */
	(function () {
		var grid = document.querySelector('.pc-eqs'), main = document.getElementById('main-content'), bar = document.querySelector('.pc-toolbar');
		if (!grid || !main || !bar) return;
		var st = document.createElement('style');
		st.textContent =
			'.pc-eqs{display:grid;grid-template-columns:minmax(0,1fr);column-gap:1em;align-items:start}' +
			'.pc-eqs.pc-cols-a{grid-template-columns:repeat(auto-fill,minmax(min(100%,27em),1fr))}.pc-eqs.pc-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}' +
			'.pc-eqs.pc-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.pc-eqs.pc-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}' +
			'@media (max-width:700px){.pc-eqs.pc-eqs{grid-template-columns:minmax(0,1fr)}}' +
			'.pc-eqs.pc-multi>.equation{container-type:inline-size;min-width:0}' +
			'.pc-eqs.pc-masonry{grid-auto-rows:2px;row-gap:0;grid-auto-flow:row}' +
			'@container (max-width:36em){.input-container{flex:0 0 100%;margin-left:0;padding-left:0}}' +
			'.pc-toolbar-view{display:inline-flex}.pc-vwpop{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0.55em 0.8em;align-items:center;margin:0 0 0.8em auto;max-width:30em;padding:0.8em 0.9em;border:1px solid #cbcbcb;border-radius:0.6em;background:#f7f9fb;font-size:0.95em}' +
			'.pc-vwpop[hidden]{display:none}.pc-vw-l{font-weight:700;color:#333}.pc-vw-seg{display:inline-flex;flex-wrap:wrap;gap:0.3em}' +
			'.pc-vw-c{font:inherit;min-width:2.4em;padding:0.3em 0.7em;border:1px solid #9aa7b4;border-radius:999px;background:#fff;color:#1d5a91;cursor:pointer}.pc-vw-c[aria-pressed=true]{background:#1479c7;border-color:#1479c7;color:#fff;font-weight:700}' +
			'.pc-vw-n{grid-column:1/-1;margin:0;font-size:0.88em;color:#555;line-height:1.4}.pc-vw-chk{grid-column:1/-1;display:flex;gap:0.5em;align-items:center;cursor:pointer;color:#333}.pc-vw-x{grid-column:1/-1;justify-self:start}' +
			'body.dark-mode .pc-vwpop{background:#1c2733;border-color:#3f5568}body.dark-mode .pc-vw-l,body.dark-mode .pc-vw-chk{color:#eef2f6}body.dark-mode .pc-vw-n{color:#b8c4d0}' +
			'body.dark-mode .pc-vw-c{background:#0f1720;color:#cfe6fb;border-color:#3f5568}body.dark-mode .pc-vw-c[aria-pressed=true]{background:#6cb6f5;border-color:#6cb6f5;color:#111}' +
			'.pc-fill-btn{font:inherit;font-size:0.9em;font-weight:700;padding:0.25em 0.8em;border:0;border-radius:999px;background:#1479c7;color:#fff;cursor:pointer;white-space:nowrap}.pc-fill-btn:hover{background:#0d5ea3}' +
			'body.dark-mode .pc-fill-btn{background:#6cb6f5;color:#111}' +
			'#main-content.pc-fill{position:fixed;inset:0;z-index:2147483000;margin:0;overflow:auto;box-sizing:border-box;padding:10px max(16px,2vw) 48px;background:#f4f5f7;-webkit-overflow-scrolling:touch}' +
			'body.dark-mode #main-content.pc-fill{background:#1a1a1a}html.pc-fill-on,html.pc-fill-on body{overflow:hidden}' +
			'html.pc-fill-on ins.adsbygoogle[data-anchor-status],html.pc-fill-on ins.adsbygoogle[data-vignette-loaded],html.pc-fill-on .google-auto-placed{display:none !important}' +
			'.pc-toolbar>.pc-lang--bar{margin:0!important;align-self:center}' +
			'.pc-share-bar{display:inline-flex;align-items:center;gap:0.35em;align-self:center;padding:0.28em 0.8em;border:1.5px solid #1479c7;border-radius:999px;color:#1479c7;font-weight:600;font-size:0.92em;cursor:pointer;user-select:none;white-space:nowrap;background:transparent}' +
			'.pc-share-bar:hover{background:rgba(20,121,199,0.1)}.pc-share-bar:focus-visible{outline:2px solid #1479c7;outline-offset:2px}.pc-share-ico{width:1.05em;height:1.05em;flex:none}' +
			'body.dark-mode .pc-share-bar{color:#8cc4f2;border-color:#8cc4f2}body.dark-mode .pc-share-bar:hover{background:rgba(140,196,242,0.12)}' +
			'body.dark-mode .pc-share-row .scissors-icon{filter:invert(1)}.pc-share-row .scissors-icon{cursor:pointer}' +
			'.pc-share-row:not(.hide){display:flex!important;justify-content:flex-end;align-items:center;gap:0.4em;margin:0 0 0.6em}' +
			'#main-content.pc-fill .pc-toolbar{position:sticky;top:-10px;z-index:5;margin-top:0;padding:0.45em 0;background:inherit}';
		document.head.appendChild(st);
		var VKEY = 'mes-percentagecalculator:view', V = CALCULATOR.readJ(VKEY, {}) || {};
		if (!/^(a|1|2|3|4)$/.test(V.c)) V.c = 'a';
		function applyView() {
			grid.classList.remove('pc-cols-a', 'pc-cols-1', 'pc-cols-2', 'pc-cols-3', 'pc-cols-4');
			grid.classList.add('pc-cols-' + V.c);
			document.body.classList.toggle('pck-nostep', V.s === 0);
			$('.pc-vw-c').each(function () { this.setAttribute('aria-pressed', this.getAttribute('data-c') === V.c ? 'true' : 'false'); });
			$('#pc-vw-step').prop('checked', V.s !== 0);
			multi();
			if (PCChart) setTimeout(PCChart.renderAll, 0);
		}
		// .pc-multi = the calculations really are side by side now (drag-to-reorder then works in two directions)
		// count with .pc-multi off: its 'wide' spans (grid-column: span 2) add an implicit column in a 1-column grid, so 4 -> 1 stayed side by side (2026-12-13)
		function multi() { var had = grid.classList.contains('pc-multi'); if (had) grid.classList.remove('pc-multi'); var n = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length; grid.classList.toggle('pc-multi', n > 1); pack(); }
		/* Masonry (2026-12-17): side by side, a grid row used to be as tall as its tallest calculation, leaving holes under the short ones.
		   Now the grid has 2px rows and each box spans as many rows as it is tall (+ its bottom margin), so grid auto-placement drops every
		   next box into the column that ends highest: no holes, DOM order kept (reading order, drag-to-reorder, saves unchanged), 'wide' spans still work.
		   Each box is watched with a ResizeObserver (collapse, charts, "+" rows, text size, width), new boxes with a MutationObserver. */
		var ROW = 2, packRO = window.ResizeObserver ? new ResizeObserver(function (es) { es.forEach(function (e) { span(e.target); }); }) : null, watched = [];
		function items() { var out = []; Array.prototype.forEach.call(grid.children, function (c) { if (getComputedStyle(c).display === 'contents') Array.prototype.forEach.call(c.children, function (k) { out.push(k); }); else out.push(c); }); return out; }
		function on() { return grid.classList.contains('pc-masonry'); }
		function span(c) {
			if (!on()) { c.style.gridRowEnd = ''; return; }
			var h = c.offsetHeight; if (!h) { c.style.gridRowEnd = ''; return; }
			var cs = getComputedStyle(c), m = (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
			c.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((h + m) / ROW));
		}
		function pack() {
			var want = grid.classList.contains('pc-multi') && !grid.classList.contains('pc-big');
			if (on() !== want) grid.classList.toggle('pc-masonry', want);
			var its = items();
			watched.forEach(function (c) { if (its.indexOf(c) < 0) { if (packRO) packRO.unobserve(c); c.style.gridRowEnd = ''; } });
			its.forEach(function (c) { if (packRO && watched.indexOf(c) < 0) packRO.observe(c); span(c); });
			watched = its;
		}
		if (window.MutationObserver) {
			new MutationObserver(function (ms) { if (ms.some(function (m) { return m.target === grid || (m.type === 'childList' && m.target.parentNode === grid); })) pack(); })
				.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
		}
		window.PCMasonry = { pack: pack };
		if (window.ResizeObserver) new ResizeObserver(function () { multi(); }).observe(grid); else $(window).on('resize', multi);
		function saveView() { var o = {}; if (V.c !== 'a') o.c = V.c; if (V.s === 0) o.s = 0; if (V.w && Object.keys(V.w).length) o.w = V.w; if (Object.keys(o).length) CALCULATOR.writeJ(VKEY, o); else try { localStorage.removeItem(VKEY); } catch (e) {} }
		var pop = null;
		var $vb = $('<button type="button" id="pc-viewbtn" class="pc-link" aria-expanded="false" aria-haspopup="true"></button>').text(T('Columns') + ' ▾')
			.attr('title', T('Calculations in columns, and the up / down buttons in the boxes')).on('click', function () {
				if (!pop) {
					pop = document.createElement('div'); pop.className = 'pc-vwpop'; pop.hidden = true; pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', T('Columns'));
					var cs = [['a', T('Auto')], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']];
					pop.innerHTML = '<span class="pc-vw-l">' + T('Columns') + '</span><span class="pc-vw-seg">' + cs.map(function (c) { return '<button type="button" class="pc-vw-c" data-c="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</span>' +
						'<p class="pc-vw-n">' + T('Auto puts calculations side by side when the page is wide: choose Wide or Theatre at the top of the page, or Fill window.') + '</p>' +
						(SMART ? '<label class="pc-vw-chk"><input type="checkbox" id="pc-vw-step"> ' + T('Up / down buttons in the number boxes') + '</label>' : '') +
						'<button type="button" class="pc-vbtn pc-vbtn--ghost pc-vw-x">' + T('Close') + '</button>';
					bar.parentNode.insertBefore(pop, bar.nextSibling);
					$(pop).on('click', '.pc-vw-c', function () { V.c = this.getAttribute('data-c'); saveView(); applyView(); })
						.on('change', '#pc-vw-step', function () { V.s = this.checked ? 1 : 0; saveView(); applyView(); })
						.on('click', '.pc-vw-x', function () { pop.hidden = true; $vb.attr('aria-expanded', 'false'); $vb.focus(); });
				}
				pop.hidden = !pop.hidden; $vb.attr('aria-expanded', String(!pop.hidden)); applyView();
			});
		document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pop && !pop.hidden) { pop.hidden = true; $vb.attr('aria-expanded', 'false'); } });

		// Fill window (not in the app: the app already fills the phone)
		var $fb = null;
		if (!window.Capacitor) {
			$fb = $('<button type="button" id="pc-fillbtn" class="pc-fill-btn" data-mes-fill aria-pressed="false"></button>');
			var paintFill = function () { var on = main.classList.contains('pc-fill'); $fb.text(on ? '✕ ' + T('Exit window') : '⤢ ' + T('Fill window')).attr({ 'aria-pressed': on ? 'true' : 'false', title: on ? T('Back to the page (Esc)') : T('Make the calculator fill the whole browser window') }); };
			var setFill = function (on) {
				var y = window.pageYOffset;
				if (on) { main.__y = y; main.classList.add('pc-fill'); document.documentElement.classList.add('pc-fill-on'); main.scrollTop = 0; }
				else { main.classList.remove('pc-fill'); document.documentElement.classList.remove('pc-fill-on'); if (main.__y != null) window.scrollTo(0, main.__y); }
				paintFill();
				try { window.dispatchEvent(new Event('resize')); } catch (e) {}
				if (PCChart) setTimeout(PCChart.renderAll, 30);
			};
			$fb.on('click', function () { setFill(!main.classList.contains('pc-fill')); });
			document.addEventListener('keydown', function (e) {
				if (e.key !== 'Escape' || !main.classList.contains('pc-fill') || e.defaultPrevented) return;
				if ((pop && !pop.hidden) || document.querySelector('.pc-vpop:not([hidden])')) return;   // Esc closes an open panel first
				setFill(false);
			});
			paintFill();
		}
		if (!window.Capacitor) $(bar).append($('<span class="pc-toolbar-view"></span>').append($vb));   // the app is always one column on a phone
		if ($fb) $(bar).prepend($fb);
		// 2026-12-04: the language menu (PC-LANGS, under the intro) sits on this line too, before Fill window: saves a row
		(function () { var lg = document.querySelector('nav.pc-lang'); if (lg && !bar.contains(lg)) { lg.classList.add('pc-lang--bar'); bar.insertBefore(lg, bar.firstChild); } })();
		// and "Share Calculations": a small 🔗 pill on this line too; its link box opens in a row right under the toolbar
		(function () {
			var sb = document.getElementById('share-calc-button'), box = document.getElementById('share-calc-url-container');
			if (!sb || bar.contains(sb)) return;
			var ICO = '<svg class="pc-share-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 14a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5M14 10a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
			var paint = function () { var t = sb.textContent.trim(); sb.innerHTML = ICO + '<span></span>'; sb.lastChild.textContent = t; sb.title = t + ' (' + T('Link copied') + ')'; };
			sb.classList.remove('button', 'button--share-calc'); sb.classList.add('pc-share-bar');
			sb.setAttribute('role', 'button'); sb.setAttribute('tabindex', '0');
			paint();
			$(sb).on('click', function () { setTimeout(paint, 0); });
			sb.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sb.click(); } });
			var lg = bar.querySelector('.pc-lang--bar'); bar.insertBefore(sb, lg ? lg.nextSibling : bar.firstChild);
			if (box) { box.classList.add('pc-share-row'); bar.parentNode.insertBefore(box, bar.nextSibling); }
		})();

		/* ---- 2026-12-04: per-calculation width + "Show big" ----
		   ↔ on a calculation (only while they sit side by side) cycles its width: normal -> 2 columns -> the whole row (saved in V.w by id).
		   ⤢ shows that ONE calculation big (bigger text and chart) with every calculation as a tab under it: click a tab, ‹ ›, or the
		   arrow keys (outside a number box) to go through them; Esc / ✕ goes back. Good for presentations, with or without Fill window. */
		if (!window.Capacitor) (function () {
			var css2 = document.createElement('style');
			css2.textContent =
				'.pc-ctl .pc-wbtn{display:none}.pc-eqs.pc-multi:not(.pc-big) .pc-ctl .pc-wbtn{display:flex}' +
				'.pc-eqs.pc-multi>.pc-span-w{grid-column:span 2}.pc-eqs.pc-multi>.pc-span-f{grid-column:1/-1}' +
				'.pc-eqs.pc-big{grid-template-columns:minmax(0,1fr) !important}.pc-eqs.pc-big>.equation:not(.pc-bigeq){display:none}' +
				'.pc-eqs.pc-big>.pc-bigeq{grid-column:1/-1;font-size:1.32em}.pc-eqs.pc-big>.pc-bigeq .input-row{padding:1em 1.4em}' +
				'.pc-bigeq>.pc-ctl{font-size:0.8em}.pc-bigeq>.pc-ctl .pc-tool:not(.pc-bigbtn-eq):not(.pc-mine-edit){display:none}' +
				'.pc-bighead{display:flex;flex-wrap:wrap;align-items:center;gap:0.5em;margin:0 0 0.7em}.pc-bighead[hidden],.pc-bigtabs[hidden]{display:none}' +
				'.pc-bighead b{font-size:1.05em;margin-right:auto}.pc-bigbtn{font:inherit;font-size:0.92em;padding:0.3em 0.85em;border:1px solid #1479c7;border-radius:999px;background:#fff;color:#1479c7;cursor:pointer;white-space:nowrap}' +
				'.pc-bigbtn:hover{background:#eef6fc}.pc-bigbtn--x{background:#1479c7;color:#fff}.pc-bigbtn--x:hover{background:#0d5ea3}' +
				'.pc-bigtabs{display:flex;gap:0.6em;overflow-x:auto;padding:0.3em 0.1em 0.8em;margin:0.2em 0 1em;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}' +
				'.pc-btab{flex:0 0 auto;width:15em;max-width:70vw;scroll-snap-align:start;text-align:left;font:inherit;font-size:0.9em;line-height:1.35;padding:0.6em 0.75em;border:1px solid #cbcbcb;border-radius:0.6em;background:#fff;color:#333;cursor:pointer}' +
				'.pc-btab:hover{border-color:#1479c7}.pc-btab[aria-current=true]{border:2px solid #1479c7;background:#eef6fc}.pc-btab .pc-btn-n{display:block;font-size:0.8em;font-weight:700;color:#1479c7;margin-bottom:0.15em}' +
				'.pc-btab .pc-btn-a{display:block;margin-top:0.3em;font-weight:700;font-size:1.1em;color:#0d5ea3}.pc-btab .pc-btn-a:empty{display:none}' +
				'body.dark-mode .pc-bigbtn{background:#0f1720;color:#9cc8f0;border-color:#6cb6f5}body.dark-mode .pc-bigbtn:hover{background:#1c2733}body.dark-mode .pc-bigbtn--x{background:#6cb6f5;color:#111}' +
				'body.dark-mode .pc-btab{background:#1f2429;color:#e4e4e4;border-color:#444}body.dark-mode .pc-btab:hover{border-color:#6cb6f5}body.dark-mode .pc-btab[aria-current=true]{border-color:#6cb6f5;background:#1c2733}' +
				'body.dark-mode .pc-btab .pc-btn-n{color:#9cc8f0}body.dark-mode .pc-btab .pc-btn-a{color:#cfe6fb}body.dark-mode .pc-bighead b{color:#eef2f6}' +
				'@media (max-width:700px){.pc-eqs.pc-big>.pc-bigeq{font-size:1.12em}.pc-eqs.pc-big>.pc-bigeq .input-row{padding:0.8em}}';
			document.head.appendChild(css2);
			if (!V.w || typeof V.w !== 'object') V.w = {};
			var W_ICO = '↔', BIG_ICO = '⤢', bigId = null, saveW = saveView;
			// 2026-12-07: the big view also steps through "My own calculations" cards (in page order, wherever they sit)
			var eqs = function () { return Array.prototype.filter.call(document.querySelectorAll('.pc-eqs > .equation, .pc-mine-card'), function (e) { return e.id && !e.classList.contains('pc-hid') && (e.classList.contains('pc-mine-card') || e.parentNode === grid); }); };
			var isMine = function (e) { return e && e.classList.contains('pc-mine-card'); };
			function paintW(eq) {
				var w = V.w[eq.id] || '';
				eq.classList.toggle('pc-span-w', w === 'w'); eq.classList.toggle('pc-span-f', w === 'f');
				var b = eq.querySelector('.pc-wbtn');
				if (b) b.title = w === 'f' ? T('Width: the whole row (click for normal)') : w === 'w' ? T('Width: 2 columns (click for the whole row)') : T('Width: normal (click for 2 columns)');
			}
			PCLayout.decorate(function (eq, ctl) {
				var w0 = PCLayout.toolBtn('pc-wbtn', W_ICO, T('Width of this calculation')), big = PCLayout.toolBtn('pc-bigbtn-eq', BIG_ICO, T('Show this calculation big'));
				var fold = ctl.querySelector('.pc-toggle'); ctl.insertBefore(w0, fold); ctl.insertBefore(big, fold);
				w0.addEventListener('click', function () {
					var w = V.w[eq.id] || ''; w = w === '' ? 'w' : w === 'w' ? 'f' : '';
					if (w) V.w[eq.id] = w; else delete V.w[eq.id];
					saveW(); paintW(eq); PCLayout.repaint(); if (PCChart) setTimeout(PCChart.renderAll, 0); if (eq.__pcc) setTimeout(function () { eq.__pcc.render(); }, 0);
				});
				big.addEventListener('click', function () { setBig(bigId === eq.id ? null : eq.id); });
				paintW(eq);
			});
			PCLayout.onReset({ changed: function () { return Object.keys(V.w).some(function (id) { return document.getElementById(id); }); }, reset: function () { V.w = {}; saveW(); eqs().forEach(paintW); } });
			

			var head = document.createElement('div'); head.className = 'pc-bighead'; head.hidden = true;
			head.innerHTML = '<b class="pc-bigtitle"></b><button type="button" class="pc-bigbtn pc-bigprev">‹ ' + T('Previous') + '</button>' +
				'<button type="button" class="pc-bigbtn pc-bignext">' + T('Next') + ' ›</button><button type="button" class="pc-bigbtn pc-bigbtn--x pc-bigclose">✕ ' + T('Close big view') + '</button>';
			var tabs = document.createElement('div'); tabs.className = 'pc-bigtabs'; tabs.hidden = true; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', T('Calculations'));
			grid.parentNode.insertBefore(head, grid); grid.parentNode.insertBefore(tabs, grid.nextSibling);
			head.querySelector('.pc-bigprev').addEventListener('click', function () { step(-1); });
			head.querySelector('.pc-bignext').addEventListener('click', function () { step(1); });
			head.querySelector('.pc-bigclose').addEventListener('click', function () { setBig(null); });
			// the sentence with the typed numbers in place of the boxes, and the first answer
			function sentence(eq) {
				if (isMine(eq)) return Array.prototype.map.call(eq.querySelectorAll('.pc-mine-w, .pc-mine-in'), function (n) { return n.tagName === 'INPUT' ? ' ' + (n.value.trim() || '__') + ' ' : n.textContent; }).join('').replace(/\s+/g, ' ').trim();
				var row = eq.querySelector('.input-row'), box = row && row.querySelector('.eq-text'); if (!box) return '';
				var out = '', walk = function (n) {
					Array.prototype.forEach.call(n.childNodes, function (c) {
						if (c.nodeType === 3) out += c.textContent;
						else if (c.tagName === 'INPUT') out += ' ' + (c.value.trim() || '__') + ' ';
						else if (c.classList && (c.classList.contains('button-icon') || c.classList.contains('pck-b') || c.classList.contains('pck-st') || c.classList.contains('pck-eq'))) return;
						else walk(c);
					});
				};
				walk(box);
				return out.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
			}
			function paintTabs() {
				var list = eqs(); tabs.innerHTML = '';
				list.forEach(function (eq, i) {
					var t = document.createElement('button'); t.type = 'button'; t.className = 'pc-btab'; t.setAttribute('role', 'tab');
					t.setAttribute('aria-current', eq.id === bigId ? 'true' : 'false');
					var lab = isMine(eq) ? (eq.getAttribute('data-lab') || '') : CALCULATOR.getLabel ? CALCULATOR.getLabel(eq.id) : '';
					var ans = eq.querySelector(isMine(eq) ? '.pc-mine-ans b' : '.answer');
					t.innerHTML = '<span class="pc-btn-n"></span><span class="pc-btn-s"></span><span class="pc-btn-a"></span>';
					t.querySelector('.pc-btn-n').textContent = (i + 1) + (lab ? ' · ' + lab : '');
					t.querySelector('.pc-btn-s').textContent = sentence(eq);
					t.querySelector('.pc-btn-a').textContent = ans ? ans.textContent.trim() : '';
					t.addEventListener('click', function () { setBig(eq.id); });
					tabs.appendChild(t);
				});
				var i0 = list.map(function (e) { return e.id; }).indexOf(bigId);
				head.querySelector('.pc-bigtitle').textContent = T('Big view') + ' · ' + (i0 + 1) + ' / ' + list.length;
				var cur = tabs.children[i0];
				if (cur && cur.scrollIntoView) { var l = cur.offsetLeft - (tabs.clientWidth - cur.offsetWidth) / 2; tabs.scrollTo ? tabs.scrollTo({ left: Math.max(0, l), behavior: 'smooth' }) : (tabs.scrollLeft = l); }
			}
			function step(d) { var ids = eqs().map(function (e) { return e.id; }), i = ids.indexOf(bigId); if (i < 0) return; setBig(ids[(i + d + ids.length) % ids.length]); }
			function setBig(id) {
				eqs().forEach(function (e) { e.classList.toggle('pc-bigeq', e.id === id); });
				var was = bigId; bigId = id;
				grid.classList.toggle('pc-big', !!id); document.body.classList.toggle('pc-bigon', !!id); head.hidden = tabs.hidden = !id;
				if (id) {
					var eq = document.getElementById(id);
					// an own card shown above the calculations: the Previous / Next bar goes above it, not under it
					var mb = isMine(eq) && !grid.contains(eq) ? document.getElementById('pc-mine') : null;
					if (mb) { if (head.nextSibling !== mb) mb.parentNode.insertBefore(head, mb); }
					else if (head.nextSibling !== grid) grid.parentNode.insertBefore(head, grid);
					if (isMine(eq) && eq.__pcc) setTimeout(function () { eq.__pcc.render(); }, 0);
					if (eq.classList.contains('pc-collapsed')) PCLayout.reveal(eq);
					paintTabs();
					if (!was) try { head.scrollIntoView({ block: 'nearest' }); } catch (e) {}
				}
				multi();
				if (PCChart) setTimeout(PCChart.renderAll, 0);
			}
			var tTab = 0;
			document.addEventListener('input', function (e) { if (bigId && (grid.contains(e.target) || (e.target.closest && e.target.closest('.pc-mine-card')))) { clearTimeout(tTab); tTab = setTimeout(paintTabs, 250); } }, true);
			document.addEventListener('keydown', function (e) {
				if (!bigId || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
				var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
				if (e.key === 'Escape') { if (document.querySelector('.pc-vpop:not([hidden])') || (pop && !pop.hidden)) return; e.preventDefault(); e.stopImmediatePropagation(); setBig(null); }
				else if (!typing && (e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); step(1); }
				else if (!typing && (e.key === 'ArrowLeft' || e.key === 'PageUp')) { e.preventDefault(); step(-1); }
			}, true);
			window.PCBig = { set: setBig, step: step, current: function () { return bigId; } };
		})();

		/* ---- 2026-12-05: 💡 Tips (what the boxes can do) and, on phones, the toolbar folded behind "⋯ More" ----
		   On a phone the toolbar took four or five lines (worse in Fill window, where it also stuck to the top): now it is one line
		   (language, share, Fill window, More); More shows the rest (choice kept in localStorage). In Fill window on a phone it no longer sticks. */
		(function () {
			var css3 = document.createElement('style');
			css3.textContent =
				'.pc-tips{margin:0 0 0.9em auto;max-width:38em;padding:0.8em 1em 0.7em;border:1px solid #cbcbcb;border-radius:0.6em;background:#f7f9fb;font-size:0.95em;line-height:1.45;color:#333}.pc-tips[hidden]{display:none}' +
				'.pc-tips h3{margin:0 0 0.4em;font-size:1.05em}.pc-tips ul{margin:0 0 0.5em;padding-left:1.2em}.pc-tips li{margin:0.25em 0}.pc-tips code{font-size:0.95em;padding:0 0.25em;border-radius:0.25em;background:rgba(20,121,199,.12)}' +
				'body.dark-mode .pc-tips{background:#1c2733;border-color:#3f5568;color:#e6ecf2}body.dark-mode .pc-tips code{background:rgba(110,180,240,.2)}' +
				'.pc-more{display:none}' +
				'@media (max-width:700px){.pc-more{display:inline-flex}.pc-toolbar{justify-content:flex-start;gap:0.45em 0.9em}' +
				'.pc-toolbar:not(.pc-bar-open)>:not(.pc-keep){display:none !important}' +
				'#main-content.pc-fill .pc-toolbar{position:static;padding:0.2em 0}#main-content.pc-fill{padding-top:6px}}';
			document.head.appendChild(css3);
			var tipsBtn = document.createElement('button');
			tipsBtn.type = 'button'; tipsBtn.className = 'pc-link'; tipsBtn.id = 'pc-tipsbtn'; tipsBtn.setAttribute('aria-expanded', 'false');
			tipsBtn.textContent = '💡 ' + T('Tips');
			tipsBtn.title = T('What the boxes and buttons can do');
			var tips = document.createElement('div'); tips.className = 'pc-tips'; tips.hidden = true; tips.id = 'pc-tips';
			var TIPS = [
				'Type a sum in any box, for example <code>120*1.13</code> or <code>(45+12)/2</code>, then press <b>=</b> or Enter to work it out.',
				'<b>▲ ▼</b> in a box (or the up / down arrow keys) add or take away 1; hold to keep going, Shift + arrow = 10.',
				'Press <b>?</b> next to a calculation to see its formula.',
				'<b>+</b> adds another row under a calculation, starting from your last numbers, so comparing is easy.',
				'Very big or very small answers show in scientific notation: 2.7x10<sup>5</sup> = 270,000 and 2.7x10<sup>-5</sup> = 0.000027.',
				'Every calculation has its own buttons: point at it (on a phone tap its <b>⋯</b>) to drag it to another place, make it wide or big, fold it or hide it.',
				'<b>Labels</b> names your calculations, <b>Save</b> keeps a set of numbers to open later and <b>Share Calculations</b> makes a link.',
				'Your numbers stay in this browser for your next visit. Tab and Shift + Tab move between the boxes.'
			];
			tips.innerHTML = '<h3>💡 ' + T('Tips') + '</h3><ul>' + TIPS.map(function (t) { return '<li>' + T(t) + '</li>'; }).join('') + '</ul>' +
				'<button type="button" class="pc-vbtn pc-vbtn--ghost pc-tips-x">' + T('Close') + '</button>';
			bar.parentNode.insertBefore(tips, bar.nextSibling);
			var setTips = function (on) { tips.hidden = !on; tipsBtn.setAttribute('aria-expanded', String(on)); };
			tipsBtn.addEventListener('click', function () { setTips(tips.hidden); });
			tips.querySelector('.pc-tips-x').addEventListener('click', function () { setTips(false); tipsBtn.focus(); });
			document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !tips.hidden) { setTips(false); e.preventDefault(); } }, true);
			var more = document.createElement('button');
			more.type = 'button'; more.className = 'pc-link pc-more pc-keep'; more.setAttribute('aria-expanded', 'false');
			var MKEY = 'mes-percentagecalculator:bar';
			var paintMore = function () {
				var open = bar.classList.contains('pc-bar-open');
				more.textContent = open ? '▴ ' + T('Fewer options') : '⋯ ' + T('More options');
				more.setAttribute('aria-expanded', String(open));
			};
			more.addEventListener('click', function () {
				var open = !bar.classList.contains('pc-bar-open');
				bar.classList.toggle('pc-bar-open', open);
				try { if (open) localStorage.setItem(MKEY, '1'); else localStorage.removeItem(MKEY); } catch (e) {}
				paintMore();
			});
			try { if (localStorage.getItem(MKEY) === '1') bar.classList.add('pc-bar-open'); } catch (e) {}
			var place = function () {
				if (!bar.contains(tipsBtn)) { var fb = document.getElementById('pc-fillbtn'); bar.insertBefore(tipsBtn, fb ? fb.nextSibling : bar.firstChild); }
				['.pc-lang--bar', '#share-calc-button', '#pc-fillbtn'].forEach(function (q) { var e = bar.querySelector(q); if (e) e.classList.add('pc-keep'); });
				bar.appendChild(more);
				paintMore();
			};
			place();
			setTimeout(place, 0);   // items other blocks add to the toolbar later (Speak, Hide charts) stay before More
			setTimeout(place, 800);
		})();

		applyView();
	})();

	/* ---- 2026-12-05: "My own calculations" (owner's idea): build a calculation from your own words + two boxes + one of the formulas below,
	   e.g. "Bill [  ] with a tip of [  ] %  ->  Total with tip". They sit under "Type it in words", work like the other rows (sums, ▲ ▼),
	   and are kept in this browser only (localStorage 'mes-percentagecalculator:mine'), never in share links or the ten calculations' saved state.
	   2026-12-05 (b): a chart under the ones that match a standard calculation (same chart, drag to change), and "My own sentence and
	   formula": any sentence with boxes {A}..{F} and a formula in A..F (e.g. "{A} and {B}/{C} is what % of {D}?" with (A + B/C) / D * 100),
	   worked out by PCKit.evalExpr (no eval). Card data: simple {w:[3 words], f, lab, a, b}; own {f:'own', t, x, u, lab, v:{A..F}}. */
	(function () {
		var anchor = document.getElementById('pc-ask') || document.getElementById('share-calc-button');
		if (!anchor) return;
		var KEY = 'mes-percentagecalculator:mine';
		var F = {   // id: [label, function(a, b), unit]
			add: ['A plus B%   (A × (1 + B ÷ 100))', function (a, b) { return a * (1 + b / 100); }, ''],
			sub: ['A minus B%   (A × (1 − B ÷ 100))', function (a, b) { return a * (1 - b / 100); }, ''],
			pctOf: ['B% of A   (A × B ÷ 100)', function (a, b) { return a * b / 100; }, ''],
			isPct: ['A is what % of B   (A ÷ B × 100)', function (a, b) { return a / b * 100; }, '%'],
			change: ['% change from A to B   ((B − A) ÷ A × 100)', function (a, b) { return (b - a) / a * 100; }, '%'],
			orig: ['A before B% was added   (A ÷ (1 + B ÷ 100))', function (a, b) { return a / (1 + b / 100); }, ''],
			origOff: ['A before B% was taken off   (A ÷ (1 − B ÷ 100))', function (a, b) { return a / (1 - b / 100); }, ''],
			whole: ['A is B% of what?   (A ÷ B × 100)', function (a, b) { return a / b * 100; }, ''],
			diff: ['% difference between A and B', function (a, b) { return Math.abs(a - b) / ((a + b) / 2) * 100; }, '%'],
			ratio: ['A ÷ B', function (a, b) { return a / b; }, '']
		};
		var FX = {   // formula shown by the "?" (same style as the standard calculations' formula boxes)
			add: 'A * (1 + B / 100)', sub: 'A * (1 - B / 100)', pctOf: 'A * B / 100', isPct: 'A / B * 100', change: '(B - A) / A * 100',
			orig: 'A / (1 + B / 100)', origOff: 'A / (1 - B / 100)', whole: 'A / B * 100', diff: '|A - B| / ((A + B) / 2) * 100', ratio: 'A / B'
		};
		var CH = { isPct: 1, pctOf: 7, whole: 3, change: 4, diff: 5, add: 9, sub: 10 };   // formula -> standard calculation whose chart fits (inputs A, B in the same order)
		var LET = ['A', 'B', 'C', 'D', 'E', 'F'];
		// an own formula -> a function of the box values, or an error message
		function compile(x) {
			var f = String(x || '').replace(/[a-f]/g, function (c) { return c.toUpperCase(); }).replace(/[×xX✕·]/g, '*').replace(/[÷]/g, '/').replace(/[−–]/g, '-').replace(/\s+/g, '');
			if (!f) return { err: T('Type a formula.') };
			if (/[^A-F0-9.+\-*/^()]/.test(f)) return { err: T('Use only the letters A to F, numbers and + − × ÷ ^ ( ).') };
			f = f.replace(/([0-9A-F)])(?=[A-F(])/g, '$1*');   // 2A, AB, A(B+C) = multiply
			var used = LET.filter(function (L) { return f.indexOf(L) >= 0; });
			if (!used.length) return { err: T('Use at least one box letter (A to F) in the formula.') };
			var run = function (vals) {
				var e = f.replace(/[A-F]/g, function (L) { var v = vals[L]; return isFinite(v) ? '(' + (Math.abs(v) < 1e21 ? (v < 0 ? '-' : '') + Math.abs(v).toFixed(12) : 'x') + ')' : 'x'; });
				return PCKit.evalExpr(e, Number);
			};
			var test = {}; used.forEach(function (L, k) { test[L] = k + 2; });
			if (isNaN(run(test))) return { err: T('This formula cannot be worked out: check the brackets and signs.') };
			return { run: run, used: used };
		}
		function boxesOf(t) { var m = String(t || '').match(/\{[A-F]\}/g) || []; return m.map(function (x) { return x.charAt(1); }).filter(function (L, i, a) { return a.indexOf(L) === i; }); }
		var OWN_STARTS = [   // [name, sentence, formula, unit, answer label]
			['Mixed number as a %', '{A} and {B}/{C} is what % of {D}?', '(A + B/C) / D * 100', '%', 'Answer'],
			['Weighted grade', '{A}% worth {B}% plus {C}% worth {D}%', '(A*B + C*D) / (B + D)', '%', 'Grade'],
			['Average of three', 'Average of {A}, {B} and {C}', '(A + B + C) / 3', '', 'Average'],
			['Price with tax and tip', 'Bill {A} with {B}% tax and {C}% tip', 'A * (1 + B/100) * (1 + C/100)', '', 'Total', [50, 12, 15]],
			// 2026-12-05 (c): more ideas, so people see what it can do
			['Split the bill', 'Bill {A} with a {B}% tip shared by {C} people', 'A * (1 + B/100) / C', '', 'Each pays', [120, 15, 4]],
			['Two discounts', 'Price {A} with {B}% off, then {C}% off', 'A * (1 - B/100) * (1 - C/100)', '', 'Sale price', [80, 20, 10]],
			['Share of a total', '{A} is what % of {A} + {B} + {C}?', 'A / (A + B + C) * 100', '%', 'Share', [30, 50, 20]],
			['Profit margin', 'Sold for {A}, cost {B}', '(A - B) / A * 100', '%', 'Margin', [25, 15]],
			['Markup', 'Cost {A}, sold for {B}', '(B - A) / A * 100', '%', 'Markup', [15, 25]],
			['Savings goal', 'Saved {A} of {B}', 'A / B * 100', '%', 'Done', [750, 2000]],
			['Growth over years', '{A} growing {B}% a year for {C} years', 'A * (1 + B/100) ^ C', '', 'Total', [1000, 5, 10]],
			['Test with bonus marks', '{A} right out of {B}, plus {C} bonus marks', '(A + C) / B * 100', '%', 'Score', [42, 50, 3]]
		];
		OWN_STARTS[0][5] = [1, 3, 4, 3]; OWN_STARTS[1][5] = [88, 60, 75, 40]; OWN_STARTS[2][5] = [70, 85, 91];
		var STARTS = [   // quick starts: [name, words before A, between, after B, formula, answer label]
			['Sales tax', 'Price', 'plus tax of', '%', 'add', 'Total'],
			['Tip', 'Bill', 'with a tip of', '%', 'add', 'Total with tip'],
			['Discount', 'Price', 'with', '% off', 'sub', 'Sale price'],
			['Tax amount', 'Tax on', 'at', '%', 'pctOf', 'Tax'],
			['Price before tax', 'Price', 'includes', '% tax', 'orig', 'Before tax'],
			['Test score', 'Score', 'out of', '', 'isPct', 'Grade'],
			['Pay rise', 'Pay went from', 'to', '', 'change', 'Raise'],
			['Commission', 'Sales of', 'with a commission of', '%', 'pctOf', 'Commission'],
			['Price drop', 'Price went from', 'to', '', 'change', 'Change']
		];
		var list = [];
		try { list = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { list = []; }
		if (!Array.isArray(list)) list = [];
		list = list.filter(function (c) { return c && ((F[c.f] && Array.isArray(c.w)) || (c.f === 'own' && typeof c.t === 'string' && typeof c.x === 'string')); }).slice(0, 40);
		// every own calculation has a lasting id, so its place between the others, its width and its fold survive a reload (2026-12-29)
		var fresh = function () { var t; do { t = Math.random().toString(36).slice(2, 8); } while (list.some(function (c) { return c.id === t; })); return t; };
		var noId = false;
		list.forEach(function (c, i) { if (!/^[a-z0-9]{3,12}$/.test(c.id || '') || list.some(function (o, j) { return j < i && o.id === c.id; })) { c.id = fresh(); noId = true; } });
		var save = function () { try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY); } catch (e) {} };
		var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
		var clip = function (t, n) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, n); };

		var css = document.createElement('style');
		css.textContent =
			'.pc-mine{margin:0 0 0.9em}.pc-mine-top{display:flex;flex-wrap:wrap;gap:0.4em 0.8em;align-items:center}' +
			'.pc-mine-add{font:inherit;font-size:0.92em;font-weight:600;padding:0.3em 0.9em;border:1.5px dashed #3b82c4;border-radius:999px;background:transparent;color:#1d5a91;cursor:pointer}.pc-mine-add:hover{background:rgba(20,121,199,.08)}' +
			'.pc-mine-card>.pc-ctl{top:-1.2em}.pc-mine-list{display:grid;gap:0.9em;margin:0 0 0.8em}.pc-mine-list:empty{display:none}.pc-mine-card{position:relative;min-width:0;padding:0.75em 0.8em 0.6em;border:1px solid #cbcbcb;border-radius:0.6em;background:#fff;color:#333;line-height:2.6}' +
			'.pc-mine-card .pc-mine-w{white-space:pre-wrap}.pc-mine-in{height:2.3em;width:6.2em;font-size:1em;text-align:center;box-sizing:border-box;padding:0 0.3em;border:1px solid #9aa7b4;border-radius:0.4em;background:#fff;color:#1e2733;vertical-align:middle}' +
			'.pc-mine-ans{display:inline-block;margin-left:0.4em;white-space:nowrap}.pc-mine-ans b{display:inline-block;min-width:4.5em;padding:0 0.6em;border:1px solid #9aa7b4;border-radius:0.4em;text-align:center;line-height:2.3em;vertical-align:middle;color:#0d5ea3}' +
			'.pc-mine-form{margin:0.4em 0 0.6em;padding:0.8em 0.9em;border:1.5px solid #3b82c4;border-radius:0.6em;background:#f7f9fb;color:#333}.pc-mine-form[hidden]{display:none}' +
			'.pc-mine-form h3{margin:0 0 0.5em;font-size:1.05em}.pc-mine-chips{display:flex;flex-wrap:wrap;gap:0.35em;margin:0 0 0.7em}.pc-mine-chips button{font:inherit;font-size:0.88em;padding:0.25em 0.75em;border:1px solid #9aa7b4;border-radius:999px;background:#fff;color:#1d5a91;cursor:pointer}' +
			'.pc-mine-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(13em,1fr));gap:0.5em 0.8em}.pc-mine-grid label{display:flex;flex-direction:column;gap:0.2em;font-size:0.9em;font-weight:600}' +
			'.pc-mine-grid input,.pc-mine-grid select{font:inherit;font-weight:400;padding:0.35em 0.5em;border:1px solid #9aa7b4;border-radius:0.4em;background:#fff;color:#1e2733;min-width:0}.pc-mine-grid .pc-mine-wide{grid-column:1/-1}' +
			'.pc-mine-prev{margin:0.7em 0;padding:0.5em 0.7em;border-radius:0.4em;background:rgba(20,121,199,.08);font-size:0.95em}.pc-mine-prev i{display:inline-block;min-width:2.5em;padding:0 0.4em;border:1px dashed #6f8aa5;border-radius:0.3em;font-style:normal;text-align:center;color:#555}' +
			'.pc-mine-btns{display:flex;flex-wrap:wrap;gap:0.5em}.pc-mine-btns button{font:inherit;font-weight:700;padding:0.4em 1em;border-radius:0.4em;border:1px solid #2a6db0;background:#2a6db0;color:#fff;cursor:pointer}.pc-mine-btns .pc-mine-ghost{background:transparent;color:#2a6db0}' +
			'.pc-mine-undo{font-size:0.9em;margin:0 0 0.4em}.pc-mine-undo button{font:inherit;border:0;background:none;color:#1479c7;text-decoration:underline;cursor:pointer}' +
			'body.dark-mode .pc-mine-card,body.dark-mode .pc-mine-form{background:#1f2429;color:#e6ecf2;border-color:#3f5568}body.dark-mode .pc-mine-in,body.dark-mode .pc-mine-grid input,body.dark-mode .pc-mine-grid select,body.dark-mode .pc-mine-chips button{background:#0f1720;color:#eef2f6;border-color:#3f5568}' +
			'body.dark-mode .pc-mine-ans b{color:#cfe6fb;border-color:#3f5568}body.dark-mode .pc-mine-add{color:#9cc8f0;border-color:#6cb6f5}' +
			'body.dark-mode .pc-mine-prev{background:rgba(110,180,240,.12)}body.dark-mode .pc-mine-prev i{color:#b8c4d0;border-color:#6f8aa5}body.dark-mode .pc-mine-btns button{background:#6cb6f5;border-color:#6cb6f5;color:#111}body.dark-mode .pc-mine-btns .pc-mine-ghost{background:transparent;color:#9cc8f0}' +
			'body.dark-mode .pc-mine-undo button{color:#8cc4f2}' +
			'.pc-mine-kind{display:flex;flex-wrap:wrap;gap:0.4em;margin:0 0 0.7em}.pc-mine-kind button{font:inherit;font-size:0.9em;padding:0.35em 0.9em;border:1px solid #9aa7b4;border-radius:999px;background:#fff;color:#1d5a91;cursor:pointer}.pc-mine-kind button[aria-checked=true]{background:#1479c7;border-color:#1479c7;color:#fff;font-weight:700}' +
			'.pc-mine-two[hidden],.pc-mine-own[hidden]{display:none}.pc-mine-help{margin:0 0 0.6em;font-size:0.9em;line-height:1.45}.pc-mine-help code,.pc-mine-form code{padding:0 0.25em;border-radius:0.25em;background:rgba(20,121,199,.12)}' +
			'.pc-eqs.pc-big .pc-mine-card{display:none}.pc-eqs>.pc-mine-card{margin:0 0 1em;border-color:#1479c7;border-radius:0.5em}' +
			'.pc-mine-pos{font:inherit;font-size:0.88em;border:0;background:none;color:#1479c7;text-decoration:underline;cursor:pointer;padding:0.3em 0.2em}.pc-mine-pos[hidden]{display:none}body.dark-mode .pc-mine-pos{color:#8cc4f2}' +
			'.pc-mine-form code{color:#1d3d5c}body.dark-mode .pc-mine-form code{color:#e6ecf2}.pc-mine-ideas{margin:0 0 0.8em}.pc-mine-isl{display:flex;align-items:center;gap:0.5em;font-weight:700;font-size:0.92em;margin:0 0 0.45em}.pc-mine-isearch{flex:1;min-width:0;font:inherit;font-weight:400;padding:0.35em 0.6em;border:1px solid #9aa7b4;border-radius:999px;background:#fff;color:#1e2733}' +
			'@media (hover:none){.pc-mine-card{padding-right:2.5em}}.pc-mine-card.pc-collapsed{padding:0;border:0;background:none !important}.pc-mine-card.pc-collapsed>*:not(.pc-summary):not(.pc-ctl):not(.pc-dots){display:none}.pc-mine-card>.pc-summary{margin:0;line-height:normal}body.pc-bigon .pc-mine-card:not(.pc-bigeq){display:none}.pc-mine-card.pc-bigeq{display:block !important;grid-column:1/-1;font-size:1.32em}' +
			'@media (max-width:640px){.pc-mine-card.pc-bigeq{font-size:1.12em}}' +
			'.pc-mine-ans b:empty+.pc-mine-say{visibility:hidden}.pc-mine-say{vertical-align:middle}.pc-mine-new{box-shadow:0 0 0 3px rgba(20,121,199,.45);transition:box-shadow .8s}' +
			'.pc-mine-card .pc-mine-q{margin-right:0.6em;vertical-align:middle}.pc-mine-fx{line-height:1.4}.pc-mine-fx[hidden]{display:none}.pc-mine-fx .box-border__inside{margin:0.3em 0 0.1em;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}' +
			'.pc-mine-ilist{display:flex;flex-wrap:wrap;gap:0.35em;max-height:1.5em;overflow:hidden;padding:1px}.pc-mine-ilist.pc-mine-open,.pc-mine-ilist.pc-mine-searching{max-height:12em;overflow:auto}' +
			'.pc-mine-irow{display:flex;align-items:flex-start;gap:0.6em}.pc-mine-irow .pc-mine-ilist{flex:1 1 auto;min-width:0}' +
			'.pc-mine-ilist .pc-mine-imore{border:0 !important;background:none !important;padding:0 0.2em !important}' +
			'.pc-mine-imore{flex:0 0 auto;white-space:nowrap;line-height:1.75;font:inherit;font-size:0.86em;margin-top:1px;padding:0;border:0;background:none;color:#1479c7;text-decoration:underline;cursor:pointer}.pc-mine-imore[hidden]{display:none}body.dark-mode .pc-mine-imore{color:#8cc4f2}' +
			'.pc-mine-ilist button{font:inherit;font-size:0.86em;padding:0.22em 0.7em;border:1px solid #9aa7b4;border-radius:999px;background:#fff;color:#1d5a91;cursor:pointer}.pc-mine-ilist button[hidden]{display:none}.pc-mine-ilist button[data-o]{border-style:dashed}' +
			'.pc-mine-ilist button.pc-mine-hit{border:1.5px solid #1479c7;background:#e7f2fc;font-weight:700}.pc-mine-inone{font-size:0.88em;color:#666;margin-top:0.3em}.pc-mine-inone[hidden]{display:none}' +
			'.pc-mine-keys{display:flex;flex-wrap:wrap;gap:0.25em;margin-top:-0.2em}.pc-mine-keys button{font:inherit;font-size:0.85em;min-width:2em;padding:0.15em 0.5em;border:1px solid #c5d3e0;border-radius:0.35em;background:#fff;color:#1d5a91;cursor:pointer}' +
			'.pc-eqs>.pc-mine-form{grid-column:1/-1}.pc-mine-form.pc-mine-under{margin-top:-0.4em}.pc-mine-prev small{color:#555}' +
			'body.dark-mode .pc-mine-isearch,body.dark-mode .pc-mine-ilist button,body.dark-mode .pc-mine-keys button{background:#0f1720;color:#cfe6fb;border-color:#3f5568}body.dark-mode .pc-mine-ilist button.pc-mine-hit{background:#173b5c;border-color:#6cb6f5}body.dark-mode .pc-mine-inone,body.dark-mode .pc-mine-prev small{color:#b8c4d0}' +
			'.pc-mine-err{color:#b3261e;font-size:0.9em;margin:0 0 0.5em}.pc-mine-err:empty{display:none}.pc-mine-card .pc-chart{line-height:normal}' +
			'body.dark-mode .pc-mine-kind button{background:#0f1720;color:#cfe6fb;border-color:#3f5568}body.dark-mode .pc-mine-kind button[aria-checked=true]{background:#6cb6f5;border-color:#6cb6f5;color:#111}body.dark-mode .pc-mine-err{color:#ff9b8f}body.dark-mode .pc-mine-help code{background:rgba(110,180,240,.2)}';
		document.head.appendChild(css);

		var box = document.createElement('div'); box.className = 'pc-mine'; box.id = 'pc-mine';
		box.innerHTML = '<div class="pc-mine-list"></div><div class="pc-mine-undo" hidden></div>' +
			'<div class="pc-mine-top"><button type="button" class="pc-mine-add">＋ ' + esc(T('Make my own calculation')) + '</button><button type="button" class="pc-mine-pos" hidden></button></div>' +
			'<div class="pc-mine-form" hidden></div>';
		anchor.parentNode.insertBefore(box, anchor.nextSibling);
		var $list = box.querySelector('.pc-mine-list'), form = box.querySelector('.pc-mine-form'), undo = box.querySelector('.pc-mine-undo');
		// where the cards show: here at the top (default) or at the end of the ten calculations, in their columns ('mes-percentagecalculator:minepos' = "list")
		var PKEY = 'mes-percentagecalculator:minepos', posBtn = box.querySelector('.pc-mine-pos'), grid0 = document.querySelector('.pc-eqs');
		var inList = false; try { inList = localStorage.getItem(PKEY) === 'list'; } catch (e) {}
		var cardAt = function (i) { return list[i] ? document.getElementById('pc-mine-c' + list[i].id) : null; };
		function place() {
			var on = inList && !!grid0, host = on ? grid0 : $list;
			if (form.parentNode === grid0) box.appendChild(form);
			list.forEach(function (c, i) { var cd = cardAt(i); if (cd && (cd.parentNode !== host || !on)) host.appendChild(cd); });
			posBtn.hidden = !list.length || !grid0;
			posBtn.textContent = on ? '⇡ ' + T('Show my calculations up here') : '⇣ ' + T('Show my calculations with the others');
			PCLayout.sync();
			list.forEach(function (c, i) { var cd = cardAt(i); if (cd && cd.__pcc) cd.__pcc.render(); });
		}
		// dragging inside the list at the top changes the order of the list itself
		PCLayout.setMineCtx({
			host: $list,
			ids: function () { return Array.prototype.map.call($list.children, function (c) { return c.id; }); },
			set: function (ids) { ids.forEach(function (id) { $list.appendChild(document.getElementById(id)); }); },
			done: function () {
				var ids = this.ids(); list.sort(function (a, b) { return ids.indexOf('pc-mine-c' + a.id) - ids.indexOf('pc-mine-c' + b.id); });
				list.forEach(function (c, i) { cardAt(i).setAttribute('data-i', i); }); save(); PCLayout.repaint();
			}
		});
		posBtn.addEventListener('click', function () {
			inList = !inList;
			try { if (inList) localStorage.setItem(PKEY, 'list'); else localStorage.removeItem(PKEY); } catch (e) {}
			place();
			var first = cardAt(0); if (first) try { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
		});

		function answer(c) {
			var v, unit;
			if (c.f === 'own') {
				var k = compile(c.x); if (!k.run) return '';
				var vals = {}, miss = false;
				k.used.forEach(function (L) { var n = CALCULATOR.parseNum((c.v && c.v[L]) || ''); if (isNaN(n)) miss = true; vals[L] = n; });
				if (miss) return '';
				v = k.run(vals); unit = c.u === '%' ? '%' : '';
			} else {
				var a = CALCULATOR.parseNum(c.a || ''), b = CALCULATOR.parseNum(c.b || '');
				if (isNaN(a) || isNaN(b)) return '';
				v = F[c.f][1](a, b); unit = F[c.f][2];
			}
			if (!isFinite(v)) return '';
			var t = String(CALCULATOR.preciseAnswer(v));
			if (DEC !== '.') t = t.replace(/(\d)\.(\d)/g, '$1' + DEC + '$2');
			return t + unit;
		}
		// 2026-12-07: the "?" formula box of a card: the formula with the numbers put in and "= answer", or the plain formula until every box is filled
		var qOpen = typeof WeakSet === 'function' ? new WeakSet() : { has: function () { return false; }, add: function () {}, delete: function () {} };
		function formulaText(c) {
			var own = c.f === 'own', x = own ? String(c.x || '') : FX[c.f] || '';
			x = x.replace(/[a-f]/g, function (L) { return L.toUpperCase(); }).replace(/\s+/g, ' ').trim();
			var ans = answer(c); if (!ans) return x;
			var val = function (L) {
				var n = CALCULATOR.parseNum(own ? ((c.v && c.v[L]) || '') : (c[L.toLowerCase()] || ''));
				var t = String(n); if (DEC !== '.') t = t.replace('.', DEC);
				return n < 0 ? '(' + t + ')' : t;
			};
			var out = x.replace(/([0-9A-F)])?\s*([A-F])/g, function (m, pre, L) { return (pre ? pre + ' * ' : m.charAt(0) === ' ' ? ' ' : '') + val(L); });
			return out + ' = ' + ans;
		}
		function paintQ(card, c) { var f = card.querySelector('.pc-mine-fx .formula'); if (f) f.textContent = formulaText(c); }
		// the chart (only for the two-box kinds that match a standard calculation); hidden with the toolbar's Hide charts
		// own formula: the value of box L that makes the answer equal target (secant steps, then a widening bracket + bisection); NaN = none found
		function solveBox(c, L, target) {
			var k = compile(c.x); if (!k.run) return NaN;
			var vals = {}; k.used.forEach(function (M) { vals[M] = CALCULATOR.parseNum((c.v && c.v[M]) || ''); });
			var f = function (x) { vals[L] = x; return k.run(vals) - target; };
			var x0 = isFinite(vals[L]) ? vals[L] : 1, x1 = x0 === 0 ? 1 : x0 * 1.01, f0 = f(x0), f1 = f(x1), tol = 1e-9 * Math.max(1, Math.abs(target));
			for (var i = 0; i < 60 && isFinite(f0) && isFinite(f1); i++) {
				if (Math.abs(f1) < tol) return x1;
				if (f1 === f0) break;
				var x2 = x1 - f1 * (x1 - x0) / (f1 - f0); x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
			}
			if (isFinite(f1) && Math.abs(f1) < 1e-6 * Math.max(1, Math.abs(target))) return x1;
			return NaN;
		}
		function ownSpec(card, c) {
			if (c.u !== '%') return null;
			var k = compile(c.x); if (!k.run) return null;
			var vals = {}; k.used.forEach(function (M) { vals[M] = CALCULATOR.parseNum((c.v && c.v[M]) || ''); });
			var a = k.run(vals);
			if (!(a >= 0 && a <= 1000)) return null;
			var L = boxesOf(c.t).filter(function (M) { return k.used.indexOf(M) >= 0; })[0];
			if (!L) return null;
			var ins = card.querySelectorAll('.pc-mine-in'), idx = -1;
			Array.prototype.forEach.call(ins, function (el, j) { if (idx < 0 && el.getAttribute('data-k') === L) idx = j; });
			var set = function (p) {
				var x = solveBox(c, L, p); if (!isFinite(x)) return null;
				var m = Math.abs(x), st = m >= 100 ? 1 : m >= 1 ? 0.01 : 0.0001;
				return [[idx, x, st]];
			};
			return { kind: 'part', part: a, whole: 100, pct: a, setPct: set, setPart: set, setWhole: function () { return null; } };
		}
		function chartFor(card, c) {
			if (window.PCKit && PCKit.chart && c.f === 'own' && c.u === '%') {
				if (!card.__pcc) card.__pcc = PCKit.chart(card, {
					T: T, dec: DEC, maxScale: function () { return 1.3; },
					spec: function () { return ownSpec(card, c); },
					hidden: function () { return document.body.classList.contains('pc-nochart'); },
					write: function (l) {
						var ins = card.querySelectorAll('.pc-mine-in'), last = null;
						l.forEach(function (c2) { var el = ins[c2[0]]; if (el && el.value !== c2[1]) { el.value = c2[1]; last = el; } });
						if (last) last.dispatchEvent(new Event('input', { bubbles: true }));
					}
				});
				if (card.__pcc) card.__pcc.render();
				return;
			}
			if (!window.PCKit || !PCKit.chart || c.f === 'own' || !CH[c.f]) return;
			if (!card.__pcc) card.__pcc = PCKit.chart(card, {
				T: T, dec: DEC, maxScale: function () { return 1.3; },
				spec: function () { var ins = card.querySelectorAll('.pc-mine-in'); return PCKit.spec(CH[c.f], [CALCULATOR.parseNum(ins[0].value), CALCULATOR.parseNum(ins[1].value)]); },
				hidden: function () { return document.body.classList.contains('pc-nochart'); },
				write: function (l) {
					var ins = card.querySelectorAll('.pc-mine-in'), last = null;
					l.forEach(function (c2) { var el = ins[c2[0]]; if (el && el.value !== c2[1]) { el.value = c2[1]; last = el; } });
					if (last) last.dispatchEvent(new Event('input', { bubbles: true }));
				}
			});
			if (card.__pcc) card.__pcc.render();
		}
		var tSave = 0;
		function paint() {
			if (form.parentNode !== box) box.appendChild(form);   // the form may sit under a card being changed: never wiped with the list
			Array.prototype.forEach.call(document.querySelectorAll('.pc-mine-card'), function (c) { c.remove(); });
			list.forEach(function (c, i) {
				var d = document.createElement('div'); d.className = 'pc-mine-card'; d.setAttribute('data-i', i); d.id = 'pc-mine-c' + c.id; d.setAttribute('data-lab', c.lab || '');
				var BOX = function (k) { return '<input class="pc-mine-in" data-k="' + k + '" type="text" inputmode="decimal" autocomplete="off">'; };
				var body = c.f === 'own'
					? String(c.t).split(/(\{[A-F]\})/).map(function (part) { var m = /^\{([A-F])\}$/.exec(part); return m ? BOX(m[1]) : '<span class="pc-mine-w">' + esc(part) + '</span>'; }).join('')
					: '<span class="pc-mine-w">' + esc(c.w[0]) + ' </span>' + BOX('a') + '<span class="pc-mine-w"> ' + esc(c.w[1]) + ' </span>' + BOX('b') + '<span class="pc-mine-w"> ' + esc(c.w[2]) + '</span>';
				var qon = qOpen.has(c);
				d.innerHTML = '<span class="button-icon pc-mine-q' + (qon ? ' selected' : '') + '" role="button" tabindex="0" aria-expanded="' + qon + '" title="' + esc(T('Formula')) + '" aria-label="' + esc(T('Formula')) + '">?</span>' +
					body + '<span class="pc-mine-ans">' + esc(c.lab || T('Answer')) + ': <b aria-live="polite"></b>' +
					(PCSay ? '<button type="button" class="pc-say pc-mine-say" title="' + esc(T('Read the answer aloud')) + '" aria-label="' + esc(T('Read the answer aloud')) + '">' + PCSay.icon + '</button>' : '') + '</span>' +
					'<div class="pc-mine-fx"' + (qon ? '' : ' hidden') + '><div class="box-border__inside"><span>' + esc(T('Formula')) + ':&nbsp;&nbsp;<span class="formula"></span></span></div></div>';
				var ins = d.querySelectorAll('.pc-mine-in');
				Array.prototype.forEach.call(ins, function (el) {
					var k = el.getAttribute('data-k');
					if (c.f === 'own') { el.value = (c.v && c.v[k]) || ''; el.setAttribute('aria-label', TF('Box {n}', k)); }
					else { el.value = c[k] || ''; el.setAttribute('aria-label', clip((k === 'a' ? c.w[0] : c.w[1]) + ' ' + k.toUpperCase(), 60)); }
				});
				d.querySelector('b').innerHTML = answer(c);
				paintQ(d, c);
				$list.appendChild(d);
				PCLayout.build(d);
				[['pc-mine-edit', '✎', 'Change this calculation'], ['pc-mine-dup', '⧉', 'Duplicate this calculation'], ['pc-mine-del', '✕', 'Remove this calculation']].forEach(function (b) { d.querySelector('.pc-ctl').appendChild(PCLayout.toolBtn(b[0], b[1], T(b[2]))); });
				if (SMART) Array.prototype.forEach.call(ins, function (el) { PCKit.smart(el, SMART); });
				chartFor(d, c);
			});
			place();
			if (window.PCBig) { var bid = PCBig.current(); if (bid && /^pc-mine-c/.test(bid)) PCBig.set(document.getElementById(bid) ? bid : null); }
		}
		var on = function (ev, f) { [$list, grid0].forEach(function (h) { if (h) h.addEventListener(ev, f); }); };   // the cards live in either place
		on('input', function (e) {
			var el = e.target; if (!el.classList || !el.classList.contains('pc-mine-in')) return;
			var card = el.closest('.pc-mine-card'), c = list[+card.getAttribute('data-i')]; if (!c) return;
			var k = el.getAttribute('data-k'), val = el.value.slice(0, 60);
			if (c.f === 'own') { if (!c.v) c.v = {}; c.v[k] = val; card.querySelectorAll('.pc-mine-in[data-k="' + k + '"]').forEach(function (o) { if (o !== el) o.value = val; }); }
			else c[k] = val;
			card.querySelector('b').innerHTML = answer(c);
			paintQ(card, c);
			if (card.__pcc) card.__pcc.render();
			clearTimeout(tSave); tSave = setTimeout(save, 400);
		});
		on('click', function (e) {
			var card = e.target.closest && e.target.closest('.pc-mine-card'); if (!card) return;
			var i = +card.getAttribute('data-i');
			var qb = e.target.closest('.pc-mine-q');
			if (qb) {
				var cq = list[i], fx = card.querySelector('.pc-mine-fx'), on = fx.hidden;
				fx.hidden = !on; qb.classList.toggle('selected', on); qb.setAttribute('aria-expanded', String(on));
				if (cq) { if (on) qOpen.add(cq); else qOpen.delete(cq); }
				return;
			}
			if (e.target.closest('.pc-mine-say')) {
				var sb = e.target.closest('.pc-mine-say'), wasOn = sb.classList.contains('is-on');
				PCSay.stop(); if (wasOn) return;
				var words = [];
				Array.prototype.forEach.call(card.querySelectorAll('.pc-mine-w, .pc-mine-in'), function (n) {   // inputs sit inside PCKit's wrapper
					if (n.classList.contains('pc-mine-w')) words.push(n.textContent);
					else if (n.classList.contains('pc-mine-in')) words.push(' ' + n.value + ' ');
				});
				var ans = card.querySelector('.pc-mine-ans b').textContent; if (!ans) return;
				var said = words.join('').replace(/\s+/g, ' ').replace(/ %/g, '%').trim().replace(/[?.:!]$/, '');
				PCSay.speak(said + '. ' + (list[i] && list[i].lab || T('Answer')) + ': ' + ans + '.', sb);
				return;
			}
			if (e.target.closest('.pc-mine-dup')) {
				if (list.length >= 40) { CALCULATOR.toast(T('You can keep up to 40 of your own calculations.')); return; }
				var copy = JSON.parse(JSON.stringify(list[i])); copy.id = fresh(); list.splice(i + 1, 0, copy); save(); paint();
				var nc = cardAt(i + 1);
				if (nc) { nc.classList.add('pc-mine-new'); setTimeout(function () { nc.classList.remove('pc-mine-new'); }, 1200); var fi = nc.querySelector('.pc-mine-in'); if (fi) { fi.focus(); try { fi.select(); } catch (e2) {} } }
				return;
			}
			if (e.target.closest('.pc-mine-del')) {
				var gone = list.splice(i, 1)[0]; save(); paint();
				undo.hidden = false; undo.innerHTML = esc(T('Calculation removed.')) + ' <button type="button">' + esc(T('Undo')) + '</button>';
				undo.querySelector('button').onclick = function () { list.splice(Math.min(i, list.length), 0, gone); save(); paint(); undo.hidden = true; };
				clearTimeout(undo.__t); undo.__t = setTimeout(function () { undo.hidden = true; }, 8000);
			} else if (e.target.closest('.pc-mine-edit')) openForm(i);
		});

		on('keydown', function (e) {
			if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('pc-mine-q')) { e.preventDefault(); e.target.click(); }
		});

		function openForm(idx) {
			var c = idx == null ? { w: ['', '', ''], f: 'add', lab: '' } : list[idx];
			var own = c.f === 'own';
			var opts = Object.keys(F).map(function (k) { return '<option value="' + k + '"' + (k === c.f ? ' selected' : '') + '>' + esc(T(F[k][0])) + '</option>'; }).join('');
			var chips = function (arr, attr) { return arr.map(function (st, k) { return '<button type="button" ' + attr + '="' + k + '">' + esc(T(st[0])) + '</button>'; }).join(''); };
			form.innerHTML = '<h3>' + esc(idx == null ? T('Make my own calculation') : T('Change this calculation')) + '</h3>' +
				'<div class="pc-mine-kind" role="radiogroup" aria-label="' + esc(T('Kind of calculation')) + '">' +
				'<button type="button" data-kind="two" role="radio">' + esc(T('Two boxes and a formula from the list')) + '</button>' +
				'<button type="button" data-kind="own" role="radio">' + esc(T('My own sentence and formula')) + '</button></div>' +
				(idx == null ? '<div class="pc-mine-ideas"><label class="pc-mine-isl">💡 ' + esc(T('Ideas')) + ' <input type="search" class="pc-mine-isearch" placeholder="' + esc(T('Search ideas: tax, tip, grade, discount, profit…')) + '" autocomplete="off"></label>' +
					'<div class="pc-mine-irow"><div class="pc-mine-ilist" role="group" aria-label="' + esc(T('Ideas')) + '">' + chips(STARTS, 'data-s') + chips(OWN_STARTS, 'data-o') + '</div><button type="button" class="pc-mine-imore" aria-expanded="false" hidden>' + esc(T('More ideas')) + ' ▾</button></div><div class="pc-mine-inone" hidden>' + esc(T('No idea matches: start from an empty form, or try another word.')) + '</div></div>' : '') +
				'<div class="pc-mine-two">' +
				'<div class="pc-mine-grid"><label>' + esc(T('Words before box A')) + '<input data-f="w0" maxlength="40"></label><label>' + esc(T('Words between the boxes')) + '<input data-f="w1" maxlength="40"></label>' +
				'<label>' + esc(T('Words after box B')) + '<input data-f="w2" maxlength="40"></label><label>' + esc(T('Name of the answer')) + '<input data-f="lab" maxlength="30" placeholder="' + esc(T('Answer')) + '"></label>' +
				'<label class="pc-mine-wide">' + esc(T('What it works out')) + '<select data-f="f">' + opts + '</select></label></div></div>' +
				'<div class="pc-mine-own">' +
				'<p class="pc-mine-help">' + T('Write the sentence with a box where you want one: <code>{A}</code> to <code>{F}</code>. Then write the formula with the same letters, for example <code>(A + B/C) / D * 100</code>. A box can hold a fraction or a sum too, like <code>3/4</code>.') + '</p>' +
				'<div class="pc-mine-grid"><label class="pc-mine-wide">' + esc(T('Sentence')) + '<input data-f="t" maxlength="160" placeholder="{A} and {B}/{C} is what % of {D}?"></label>' +
				'<div class="pc-mine-wide pc-mine-keys"><button type="button" data-box="1">＋ ' + esc(T('Add a box here')) + '</button></div>' +
				'<label class="pc-mine-wide">' + esc(T('Formula')) + '<input data-f="x" maxlength="120" placeholder="(A + B/C) / D * 100" spellcheck="false"></label>' +
				'<div class="pc-mine-wide pc-mine-keys" aria-label="' + esc(T('Formula')) + '">' + ['A', 'B', 'C', 'D', 'E', 'F', '+', '−', '×', '÷', '(', ')', '^', '100'].map(function (k) { return '<button type="button" data-key="' + k + '">' + k + '</button>'; }).join('') + '</div>' +
				'<label>' + esc(T('Name of the answer')) + '<input data-f="lab2" maxlength="30" placeholder="' + esc(T('Answer')) + '"></label>' +
				'<label>' + esc(T('Answer ends with')) + '<select data-f="u"><option value="">' + esc(T('nothing')) + '</option><option value="%">%</option></select></label></div></div>' +
				'<div class="pc-mine-prev" aria-live="polite"></div><div class="pc-mine-err" role="alert"></div>' +
				'<div class="pc-mine-btns"><button type="button" class="pc-mine-ok">' + esc(idx == null ? T('Add it') : T('Save')) + '</button><button type="button" class="pc-mine-ghost pc-mine-cancel">' + esc(T('Cancel')) + '</button></div>';
			var q = function (n) { return form.querySelector('[data-f="' + n + '"]'); };
			// 2026-12-05 (d): every word box has a list of words to pick from (or type your own); pick-list.js shows them all
			var uniq = function (arr) { var o = []; arr.forEach(function (v) { v = String(v || '').trim(); if (v && o.indexOf(v) < 0) o.push(v); }); return o; };
			var DL = {
				w0: uniq(STARTS.map(function (x) { return T(x[1]); })), w1: uniq(STARTS.map(function (x) { return T(x[2]); })),
				w2: uniq(STARTS.map(function (x) { return T(x[3]); })), lab: uniq(STARTS.map(function (x) { return T(x[5]); }).concat([T('Answer')])),
				t: uniq(OWN_STARTS.map(function (x) { return T(x[1]); })), lab2: uniq(OWN_STARTS.map(function (x) { return T(x[4]); }).concat([T('Answer')]))
			};
			Object.keys(DL).forEach(function (f) {
				var el = q(f); if (!el) return;
				var dl = document.createElement('datalist'); dl.id = 'pc-mine-dl-' + f;
				dl.innerHTML = DL[f].map(function (v) { return '<option value="' + esc(v) + '">'; }).join('');
				form.appendChild(dl); el.setAttribute('list', dl.id); el.setAttribute('autocomplete', 'off');
			});
			if (!window.MESPickList && !document.getElementById('mes-picklist-js')) { var pl = document.createElement('script'); pl.id = 'mes-picklist-js'; pl.src = '/main_js/pick-list.js?v=1'; pl.async = true; document.head.appendChild(pl); }
			if (own) { q('t').value = c.t || ''; q('x').value = c.x || ''; q('lab2').value = c.lab || ''; q('u').value = c.u === '%' ? '%' : ''; }
			else { q('w0').value = c.w[0] || ''; q('w1').value = c.w[1] || ''; q('w2').value = c.w[2] || ''; q('lab').value = c.lab || ''; }
			var kind = own ? 'own' : 'two', exVals = null;
			// insert text at the caret of an input
			var ins0 = function (el, t) {
				var a = el.selectionStart == null ? el.value.length : el.selectionStart, b = el.selectionEnd == null ? a : el.selectionEnd;
				el.value = el.value.slice(0, a) + t + el.value.slice(b); el.focus();
				try { el.setSelectionRange(a + t.length, a + t.length); } catch (x) {}
				prev();
			};
			// the ideas: filtered by the search box, or (while it is empty) by the words typed in the form
			var ideaText = function (b) {
				var s0 = b.hasAttribute('data-s') ? STARTS[+b.getAttribute('data-s')] : OWN_STARTS[+b.getAttribute('data-o')];
				return (s0[0] + ' ' + T(s0[0]) + ' ' + T(s0[1]) + ' ' + (b.hasAttribute('data-s') ? T(s0[2]) + ' ' + T(s0[3]) + ' ' + T(s0[5]) : T(s0[4]))).toLowerCase();
			};
			var moreBtn = function () {
				var L0 = form.querySelector('.pc-mine-ilist'), mb = form.querySelector('.pc-mine-imore'); if (!L0 || !mb) return;
				var open = L0.classList.contains('pc-mine-open');
				// folded: the button sits at the end of the one line; open: it follows the last idea, so the ideas get the whole width
				var wantIn = open || L0.classList.contains('pc-mine-searching');
				if (wantIn && mb.parentNode !== L0) { mb.style.order = '999'; L0.appendChild(mb); } else if (!wantIn && mb.parentNode === L0) { mb.style.order = ''; L0.parentNode.appendChild(mb); }
				mb.hidden = L0.classList.contains('pc-mine-searching') || (!open && L0.scrollHeight <= L0.clientHeight + 2);
				mb.textContent = open ? T('Fewer ideas') + ' ▴' : T('More ideas') + ' ▾'; mb.setAttribute('aria-expanded', open ? 'true' : 'false');
			};
			var STOP = /^(the|a|an|of|is|and|to|with|what|for|by|on|at|in|de|la|le|el|und|der|die|das|des|du|di|da|e|y|et|o)$/;
			var filterIdeas = function () {
				var L0 = form.querySelector('.pc-mine-ilist'); if (!L0) return;
				var sb = form.querySelector('.pc-mine-isearch'), typed = sb.value.trim(), fromForm = !typed;
				if (fromForm) typed = [q('t').value.replace(/\{[A-F]\}/g, ' '), q('w0').value, q('w1').value, q('w2').value, q('lab').value, q('lab2').value].join(' ');
				var words = typed.toLowerCase().split(/[^\p{L}\p{N}%]+/u).filter(function (w) { return w.length > 1 && !STOP.test(w); });
				var any = 0;
				L0.querySelectorAll('[data-s],[data-o]').forEach(function (b) {
					var t0 = ideaText(b), hit = !words.length || (fromForm ? words.some(function (w) { return t0.indexOf(w) >= 0; }) : words.every(function (w) { return t0.indexOf(w) >= 0; }));
					b.hidden = !hit && !(fromForm && !words.length); b.classList.toggle('pc-mine-hit', fromForm && !!words.length && hit); if (!b.hidden) any++;
				});
				if (fromForm && words.length && !any) L0.querySelectorAll('[data-s],[data-o]').forEach(function (b) { b.hidden = false; });   // nothing fits the typed words: show them all
				L0.querySelectorAll('[data-s],[data-o]').forEach(function (b) { b.style.order = b.classList.contains('pc-mine-hit') ? '-1' : ''; });   // matches first, so they show on the one line
				form.querySelector('.pc-mine-inone').hidden = fromForm || any > 0;
				L0.classList.toggle('pc-mine-searching', !fromForm);   // a search shows every match
				moreBtn();
			};
			var setKind = function (k) {
				kind = k;
				form.querySelectorAll('[data-kind]').forEach(function (bt) { bt.setAttribute('aria-checked', bt.getAttribute('data-kind') === k ? 'true' : 'false'); });
				form.querySelector('.pc-mine-two').hidden = k !== 'two'; form.querySelector('.pc-mine-own').hidden = k !== 'own';
				prev();
			};
			// own: the boxes in the sentence and in the formula must match
			var checkOwn = function () {
				var k = compile(q('x').value); if (k.err) return k.err;
				var inS = boxesOf(q('t').value);
				if (!inS.length) return T('Put at least one box in the sentence, for example {A}.');
				var miss = k.used.filter(function (L) { return inS.indexOf(L) < 0; });
				if (miss.length) return TF('The formula uses {n}, but the sentence has no box for it.', miss.join(', '));
				return '';
			};
			var prev = function () {
				var P = form.querySelector('.pc-mine-prev'), E = form.querySelector('.pc-mine-err');
				if (kind === 'own') {
					P.innerHTML = String(q('t').value).split(/(\{[A-F]\})/).map(function (part) { var m = /^\{([A-F])\}$/.exec(part); return m ? '<i>' + m[1] + '</i>' : esc(part); }).join('') +
						' &rarr; <b>' + esc(q('lab2').value || T('Answer')) + '</b>';
					E.textContent = (q('t').value || q('x').value) ? checkOwn() : '';
					if (!E.textContent && q('x').value) {   // a worked example with the idea's numbers (or 10, 20, 5, 4, 3, 2)
						var kk = compile(q('x').value), ex = {}, dflt = [10, 20, 5, 4, 3, 2];
						kk.used.forEach(function (L, j) { ex[L] = exVals && exVals[LET.indexOf(L)] != null ? exVals[LET.indexOf(L)] : dflt[j]; });
						var r = kk.run(ex);
						if (isFinite(r)) P.innerHTML += '<br><small>' + esc(T('Example')) + ': ' + kk.used.map(function (L) { return L + ' = ' + String(ex[L]).replace('.', DEC); }).join(', ') +
							' &rarr; ' + esc(String(CALCULATOR.preciseAnswer(r)).replace(/(\d)\.(\d)/g, '$1' + DEC + '$2') + (q('u').value === '%' ? '%' : '')) +
							(q('u').value === '%' ? ' · ' + esc(T('answers that end with % get a chart')) : '') + '</small>';
					}
				} else {
					P.innerHTML = esc(q('w0').value) + ' <i>A</i> ' + esc(q('w1').value) + ' <i>B</i> ' + esc(q('w2').value) + ' &rarr; <b>' + esc(q('lab').value || T('Answer')) + '</b>';
					E.textContent = '';
				}
			};
			form.oninput = function (e) { if (!e.target.classList.contains('pc-mine-isearch')) prev(); filterIdeas(); }; form.onchange = prev;
			form.onclick = function (e) {
				var kb = e.target.closest && e.target.closest('[data-kind]'); if (kb) { setKind(kb.getAttribute('data-kind')); return; }
				var ch = e.target.closest && e.target.closest('[data-s]');
				if (ch) { var s = STARTS[+ch.getAttribute('data-s')]; setKind('two'); q('w0').value = T(s[1]); q('w1').value = T(s[2]); q('w2').value = T(s[3]); q('f').value = s[4]; q('lab').value = T(s[5]); prev(); return; }
				var oc = e.target.closest && e.target.closest('[data-o]');
				if (oc) { var o = OWN_STARTS[+oc.getAttribute('data-o')]; setKind('own'); exVals = o[5] || null; q('t').value = T(o[1]); q('x').value = o[2]; q('u').value = o[3]; q('lab2').value = T(o[4]); prev(); return; }
				if (e.target.closest && e.target.closest('.pc-mine-imore')) { form.querySelector('.pc-mine-ilist').classList.toggle('pc-mine-open'); moreBtn(); return; }
				var bx = e.target.closest && e.target.closest('[data-box]');
				if (bx) { var used0 = boxesOf(q('t').value), nx = LET.filter(function (L) { return used0.indexOf(L) < 0; })[0]; if (nx) ins0(q('t'), '{' + nx + '}'); return; }
				var ky = e.target.closest && e.target.closest('[data-key]');
				if (ky) { var kv = ky.getAttribute('data-key'); ins0(q('x'), /^[A-F0-9]+$/.test(kv) ? kv : ' ' + kv + ' '); return; }
				if (e.target.closest('.pc-mine-cancel')) { form.hidden = true; box.querySelector('.pc-mine-add').focus(); return; }
				if (e.target.closest('.pc-mine-ok')) {
					var n;
					if (kind === 'own') {
						var err = checkOwn(); if (err) { form.querySelector('.pc-mine-err').textContent = err; q(/formula|letters|brackets|Type a formula/i.test(err) ? 'x' : 't').focus(); return; }
						n = { f: 'own', t: clip(q('t').value, 160), x: clip(q('x').value, 120), u: q('u').value === '%' ? '%' : '', lab: clip(q('lab2').value, 30), v: (own && c.v) || {} };
						if (idx == null && exVals) boxesOf(n.t).forEach(function (L) { var j = LET.indexOf(L); if (exVals[j] != null && !n.v[L]) n.v[L] = String(exVals[j]).replace('.', DEC); });
					} else {
						n = { w: [clip(q('w0').value, 40), clip(q('w1').value, 40), clip(q('w2').value, 40)], f: F[q('f').value] ? q('f').value : 'add', lab: clip(q('lab').value, 30), a: own ? '' : (c.a || ''), b: own ? '' : (c.b || '') };
					}
					n.id = idx == null ? fresh() : c.id;
					if (idx == null) list.push(n); else list[idx] = n;
					save(); paint(); form.hidden = true;
					var card = cardAt(idx == null ? list.length - 1 : idx), first = card && card.querySelector('.pc-mine-in');
					if (first && idx == null) { try { first.focus({ preventScroll: true }); } catch (x) { first.focus(); } }
				}
			};
			// 2026-12-05: ✎ opens the form right under that calculation (it used to open at the top, out of sight) and scrolls to it
			var at = idx == null ? null : cardAt(idx);
			form.__after = at ? at.id : null;
			if (at) at.parentNode.insertBefore(form, at.nextSibling); else if (form.parentNode !== box) box.appendChild(form);
			form.classList.toggle('pc-mine-under', !!at);
			form.hidden = false; setKind(kind); filterIdeas();
			try { q(kind === 'own' ? 't' : 'w0').focus({ preventScroll: true }); } catch (x) {}
			try { form.scrollIntoView({ behavior: 'smooth', block: at ? 'center' : 'nearest' }); } catch (x) { form.scrollIntoView(); }
		}
		box.querySelector('.pc-mine-add').addEventListener('click', function () { if (!form.hidden) { form.hidden = true; return; } openForm(null); });
		if (noId) save();
		PCLayout.prune(list.map(function (c) { return 'pc-mine-c' + c.id; }));
		paint();
		window.PCMine = { list: function () { return list; }, open: openForm };
	})();

	// restore the saved values (or open a shared link) once the layout controls exist
	if (!CALCULATOR.initializeCustomCalculation()) CALCULATOR.restore();

	// one-calculation links from the guide pages (/percentagecalculator/what-is-x-percent-of-y ...):
	// /percentagecalculator?eq=2&a=20&b=50(&a=..&b=..) fills that one calculation, a row per pair, (in an empty row, or a new row when every row is in use)
	// and leaves the person's other saved numbers alone; nothing is saved until they type, so a reload shows their own numbers again.
	(function deepLink() {
		var q = new URLSearchParams(window.location.search), n = parseInt(q.get('eq'), 10), A = q.getAll('a'), B = q.getAll('b'), C = q.getAll('c');
		if (!(n >= 1 && n <= 11) || n === 6 || (n === 11 && C.length !== A.length) || !A.length || A.length !== B.length) return;
		var ok = function (v) { return v.length <= 30 && /^[-+0-9.,\s%$]*$/.test(v); };
		var eq = document.getElementById('equation-' + n);
		if (eq && A.length <= 30 && A.every(ok) && B.every(ok) && C.every(ok)) {
			A.forEach(function (a, k) {
				var row = $(eq).find('.input-row').filter(function () { return $(this).find('.input').get().every(function (i) { return !i.value; }); }).first();
				if (!row.length) { $(eq).find('.plus-sign-button')[0].click(); row = $(eq).find('.input-row').last(); }
				var loc = function (v) { return DEC === '.' || v.indexOf(',') >= 0 ? v : v.replace('.', DEC); };   // 49.99 -> 49,99 on the comma pages
				var ins = row.find('.input'); ins.eq(0).val(loc(a)); ins.eq(1).val(loc(B[k])); if (n === 11) ins.eq(2).val(loc(C[k]));
			});
			PCLayout.reveal(eq);
			CALCULATOR.calcAll();
			setTimeout(function () { PCLayout.flash(eq); }, 60);
		}
		history.replaceState(null, '', window.location.pathname + window.location.hash);
	})();

	// "Share your result" in the Comments box (main_js/mes-comments.js) asks the page for its share link (2026-12-13)
	window.MESShareLink = function () {
		var d = CALCULATOR.collect();
		return CALCULATOR.isEmpty(d) ? null : { url: CALCULATOR.shareLink(), text: 'My calculation:' };
	};

});
