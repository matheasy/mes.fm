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

			// text typed into an input -> number. Accepts 1,234.5 / 1.234,5 / 12,5 / $1 200 / 15% / -3; blank or junk -> NaN (no answer until the row is complete)
			parseNum: function (str) {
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
					case b >= 10000000:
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

			// equations in their canonical order (equation-1 ... equation-10), whatever order the user has arranged them in on the page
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
				}
				if (DEC !== '.') [inputs['answer'], inputs['formula']].forEach(function ($e) { $e.html($e.html().replace(/(\d)\.(\d)/g, '$1' + DEC + '$2')); });   // 12.5 -> 12,5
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
			apply: function (data) {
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
				if (window.PCLayout) window.PCLayout.expandAll();             // so the values are visible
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
				try { var d = JSON.parse(localStorage.getItem(CALCULATOR.STORE) || 'null'); if (d) CALCULATOR.apply(d); } catch (e) {}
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

	// keep digits and the characters people really type into a number: . , - % $ and spaces (and the same in other scripts)
	$(document).on('keypress', '.input', function (e) {
		var c = e.which; if (c < 32 || e.ctrlKey || e.metaKey || e.altKey) return true;
		return /[0-9.,\-%$ \u0660-\u066C\u06F0-\u06F9\u0966-\u096F\uFF05\uFF0C\uFF0D\uFF0E\uFF10-\uFF19]/.test(String.fromCharCode(c));   // + Arabic, Persian, Devanagari, full-width
	});
	// one delegated handler for every row (rows added with + need no re-binding)
	$(document).on('input keyup paste propertychange', '.input', function () {
		var row = $(this).closest('.input-row')[0]; if (!row) return;
		CALCULATOR.calcRow(row);
		clearTimeout(CALCULATOR._st); CALCULATOR._st = setTimeout(CALCULATOR.save, 250);
	});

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
			9: 'Increasing {A} by {B}% results in {R}.', 10: 'Decreasing {A} by {B}% results in {R}.'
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
		$(document).on('click', '.pc-say', function (e) {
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
		return { ensure: ensure, sentence: sentence, setHidden: setHidden, openPop: openPop, speak: speak, pref: pref, hidden: function () { return document.body.classList.contains('pc-nosay'); } };
	})();
	window.PCSay = PCSay;

	/* ---- Charts (2026-12-03): a small picture under every calculation that has an answer, showing what the numbers mean.
	   "Part of a whole" rows (1, 2, 3, 7, 8) = a ring + a bar of the part inside the whole; increase / decrease rows (4, 9, 10) = before and
	   after bars with the change coloured; percentage difference (5) = the two bars and their average; mixed fraction (6) = squares.
	   Drag a round handle (or the ring) to change the row's numbers: the value is written into the row's own input box and an "input"
	   event fires, so the answer, the formula, saved values, share links and Labels / Save all work as if it was typed. Handles are not
	   Tab stops (Tab still goes input to input). "Hide charts" in the toolbar hides them all (localStorage mes-percentagecalculator:charts = "0"). ---- */
	var PCChart = (function () {
		if (!window.SVGElement || !document.querySelector) return null;
		var KEY = 'mes-percentagecalculator:charts';
		var css = document.createElement('style');
		css.textContent =
			'.pc-chart{--pcc-tr:#dfe6ee;--pcc-trs:#aab8c6;--pcc-p:#2f7fd1;--pcc-p2:#185a9e;--pcc-b:#7d8fa3;--pcc-up:#22894b;--pcc-dn:#cc3f3a;--pcc-tx:#2b3540;--pcc-mut:#5b6876;--pcc-hf:#fff;--pcc-av:#7a4fc4;' +
				'flex:0 0 100%;box-sizing:border-box;max-width:100%;display:flex;align-items:center;gap:0.6em;min-width:0;margin-top:0.15em;padding:0.35em 0.5em;border-radius:0.45em;background:rgba(255,255,255,0.55);direction:ltr;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}' +
			'.pc-chart[hidden],body.pc-nochart .pc-chart{display:none}' +
			'.pc-chart svg{display:block;overflow:visible;font-family:inherit}.pc-chart .pcc-ring{flex:0 0 auto;width:64px;height:64px;touch-action:none;cursor:pointer}.pc-chart .pcc-bar{flex:1 1 auto;min-width:0;height:64px;touch-action:pan-y;cursor:ew-resize}' +
			'.pc-chart .pcc-bar.pcc-tall{height:78px}.pc-chart text{fill:var(--pcc-tx);font-size:12.5px}.pc-chart .pcc-m{fill:var(--pcc-mut);font-size:11.5px}.pc-chart .pcc-k{font-weight:700}' +
			'.pc-chart .pcc-h{fill:var(--pcc-hf);stroke:var(--pcc-p2);stroke-width:2.5}.pc-chart .pcc-hit{fill:transparent;stroke:none}.pc-chart.is-drag .pcc-h{stroke-width:3.5}.pc-chart .pcc-h.is-act{fill:var(--pcc-p)}' +
			'.pc-chart .pcc-tr{fill:var(--pcc-tr);stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-p{fill:var(--pcc-p)}.pc-chart .pcc-p2{fill:var(--pcc-p2)}.pc-chart .pcc-b{fill:var(--pcc-b)}.pc-chart .pcc-up{fill:var(--pcc-up)}.pc-chart .pcc-dn{fill:var(--pcc-dn);opacity:.55}' +
			'.pc-chart .pcc-ln{stroke:var(--pcc-mut);stroke-width:1.2;stroke-dasharray:3 3;fill:none}.pc-chart .pcc-avl{stroke:var(--pcc-av);stroke-width:2;stroke-dasharray:4 3;fill:none}.pc-chart .pcc-av{fill:var(--pcc-av)}' +
			'.pc-chart .pcc-up-t{fill:var(--pcc-up)}.pc-chart .pcc-dn-t{fill:var(--pcc-dn)}.pc-chart .pcc-rt{fill:none;stroke:var(--pcc-tr);stroke-width:9}.pc-chart .pcc-ra{fill:none;stroke:var(--pcc-p);stroke-width:9}.pc-chart .pcc-ro{fill:none;stroke:var(--pcc-p2);stroke-width:4}' +
			'.pc-chart .pcc-sq{fill:var(--pcc-tr);stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-dv{stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-mark{stroke:var(--pcc-tx);stroke-width:1.5}' +
			'html body.dark-mode .pc-chart{--pcc-tr:#33404e;--pcc-trs:#56687a;--pcc-p:#5aa9f0;--pcc-p2:#9ccbf6;--pcc-b:#8798ab;--pcc-up:#4fc77f;--pcc-dn:#f07a74;--pcc-tx:#e8eef4;--pcc-mut:#b2bfcc;--pcc-hf:#16202a;--pcc-av:#b99bf2;background:rgba(0,0,0,0.22)}' +
			'.pc-chartbtn-ico{display:inline-block;width:1em;height:0.9em;margin-right:0.25em;vertical-align:-0.05em}';
		document.head.appendChild(css);

		var num = function (row) { return $(row).find('.input').map(function () { return CALCULATOR.parseNum($(this).val()); }).get(); };
		var ok = function (v) { return typeof v === 'number' && isFinite(v); };
		var eqOf = function (row) { var e = row.closest('.equation'); return e ? parseInt(e.id.replace('equation-', ''), 10) : 0; };
		function niceMax(m) {
			if (!(m > 0)) return 1;
			m *= 1.08; var p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p;
			return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
		}
		var stepFor = function (scale) { return Math.pow(10, Math.round(Math.log10(scale / 100))); };
		var snap = function (v, s) { return Math.round(v / s) * s; };
		// a number written back into an input: rounded to the step, no thousands separators, the page's decimal mark
		function inText(v, s) {
			var d = Math.max(0, Math.min(6, -Math.floor(Math.log10(s) + 1e-9)));
			var t = (Math.round(v / s) * s).toFixed(d);
			if (t.indexOf('.') >= 0) t = t.replace(/0+$/, '').replace(/\.$/, '');
			if (t === '-0') t = '0';
			return t.replace('.', DEC);
		}
		function lab(v) {
			var a = Math.abs(v), t;
			if (a >= 1e9 || (a > 0 && a < 0.001)) t = v.toExponential(2);
			else if (a >= 0.01) t = String(Math.round(v * 100) / 100);
			else t = String(Number(v.toPrecision(2)));
			return t.replace('.', DEC);
		}
		var pctLab = function (p) { return lab(Math.round(p * 10) / 10) + '%'; };
		var pctStep = function (p) { return Math.abs(p) < 10 ? 0.1 : 1; };
		var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

		// what to draw for a row (null = nothing to draw). set*() write the row's inputs.
		function spec(row) {
			var n = eqOf(row), v = num(row), A = v[0], B = v[1];
			function part(o) { return (ok(o.part) && ok(o.whole) && ok(o.pct) && o.part >= 0 && o.whole > 0 && o.pct >= 0) ? (o.kind = 'part', o) : null; }
			switch (n) {
				case 1: return part({ part: A, whole: B, pct: A / B * 100, on: 'part', setPct: function (p) { return [[0, p / 100 * B, stepFor(B)]]; }, setVal: function (x, s) { return [[0, x, s]]; } });
				case 2: return part({ part: A * B / 100, whole: B, pct: A, on: 'part', setPct: function (p) { return [[0, p, pctStep(p)]]; }, setVal: function (x) { var p = x / B * 100; return [[0, p, pctStep(p)]]; } });
				case 7: return part({ part: A * B / 100, whole: A, pct: B, on: 'part', setPct: function (p) { return [[1, p, pctStep(p)]]; }, setVal: function (x) { var p = x / A * 100; return [[1, p, pctStep(p)]]; } });
				case 3: case 8: return part({ part: A, whole: A / (B / 100), pct: B, on: 'whole', setPct: function (p) { return p > 0 ? [[1, p, pctStep(p)]] : null; }, setVal: function (x) { if (!(x > 0)) return null; var p = A / x * 100; return [[1, p, pctStep(p)]]; } });
				case 4: if (!(ok(A) && ok(B) && A > 0 && B >= 0)) return null;
					return { kind: 'change', a: A, b: B, pct: (B - A) / A * 100, set0: function (x, s) { return x > 0 ? [[0, x, s]] : null; }, set1: function (x, s) { return [[1, x, s]]; } };
				case 9: case 10: if (!(ok(A) && ok(B) && A > 0)) return null;
					var R = n === 9 ? A * (1 + B / 100) : A * (1 - B / 100); if (!(R >= 0)) return null;
					return { kind: 'change', a: A, b: R, pct: n === 9 ? B : -B,
						set0: function (x, s) { return x > 0 ? [[0, x, s]] : null; },
						set1: function (x) { var p = n === 9 ? Math.max(0, (x / A - 1) * 100) : Math.min(100, Math.max(0, (1 - x / A) * 100)); return [[1, p, pctStep(p)]]; } };
				case 5: if (!(ok(A) && ok(B) && A >= 0 && B >= 0 && A + B > 0)) return null;
					return { kind: 'change', diff: true, a: A, b: B, set0: function (x, s) { return [[0, x, s]]; }, set1: function (x, s) { return [[1, x, s]]; } };
				case 6: var W = ok(A) ? A : 0, C = v[2];
					if (!(ok(B) && ok(C) && C > 0 && W >= 0 && B >= 0)) return null;
					var val = W + B / C; if (val > 12) return null;
					return { kind: 'mixed', w: W, n: B, d: C, val: val, emptyW: !ok(A) };
			}
			return null;
		}

		function box(row) {
			var b = null;
			for (var i = 0; i < row.children.length; i++) if (row.children[i].classList.contains('pc-chart')) { b = row.children[i]; break; }
			if (!b) {
				b = document.createElement('div'); b.className = 'pc-chart'; b.hidden = true;
				b.innerHTML = '<svg class="pcc-ring" viewBox="0 0 64 64" data-drag="ring" role="img"></svg><svg class="pcc-bar" data-drag="bar" role="img"></svg>';
				row.appendChild(b);
			}
			if (ro && !b.__obs) { b.__obs = 1; ro.observe(b); }
			return b;
		}

		var arc = function (cx, cy, r, f) {        // ring arc from the top, clockwise, f = 0..1
			if (f >= 0.9999) return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"';
			var a = f * 2 * Math.PI, x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
			return '<path d="M' + cx + ' ' + (cy - r) + 'A' + r + ' ' + r + ' 0 ' + (f > 0.5 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + '"';
		};
		var handle = function (x, y, k) { return '<circle class="pcc-hit" cx="' + x + '" cy="' + y + '" r="18"/><circle class="pcc-h" data-h="' + k + '" cx="' + x + '" cy="' + y + '" r="8"/>'; };
		var txt = function (x, y, s, cls, anchor) { return '<text x="' + x.toFixed(1) + '" y="' + y + '"' + (cls ? ' class="' + cls + '"' : '') + ' text-anchor="' + (anchor || 'middle') + '">' + esc(s) + '</text>'; };
		var clampX = function (x, W, half) { return Math.max(half, Math.min(W - half, x)); };

		function render(row) {
			var b = box(row), s = spec(row), ring = b.firstChild, bar = b.lastChild;
			b.__s = s;
			if (!s) { b.hidden = true; ring.innerHTML = bar.innerHTML = ''; return; }
			b.hidden = false;
			if (document.body.classList.contains('pc-nochart')) return;
			var W = bar.getBoundingClientRect().width || 0;
			if (s.kind !== 'part') W = W || 0;
			ring.style.display = s.kind === 'part' ? '' : 'none';
			bar.classList.toggle('pcc-tall', s.kind !== 'part');
			if (W < 60) { W = b.clientWidth - (s.kind === 'part' ? 80 : 16); if (W < 60) return; }   // hidden (a collapsed calculation): drawn when it shows
			var drag = row.__pcd, h = '';
			if (s.kind === 'part') {
				var f = s.pct / 100;
				ring.innerHTML = '<circle class="pcc-rt" cx="32" cy="32" r="26"/>' + (f > 0 ? arc(32, 32, 26, Math.min(1, f)) + ' class="pcc-ra"/>' : '') +
					(f > 1 ? arc(32, 32, 17, (f - 1) % 1 || 1) + ' class="pcc-ro"/>' : '') + txt(32, 36, pctLab(s.pct), 'pcc-k');
				ring.setAttribute('aria-label', pctLab(s.pct));
				var sc = drag && drag.scale ? drag.scale : niceMax(Math.max(s.part, s.whole)), x0 = 6, x1 = W - 8, X = function (v) { return x0 + Math.min(1, v / sc) * (x1 - x0); }, y = 30;
				s.sc = sc; s.x0 = x0; s.x1 = x1;
				var xp = X(s.part), xw = X(s.whole);
				h += '<rect class="pcc-tr" x="' + x0 + '" y="' + (y - 8) + '" width="' + Math.max(0, xw - x0).toFixed(1) + '" height="16" rx="3"/>';
				h += '<rect class="pcc-p" x="' + x0 + '" y="' + (y - 6) + '" width="' + Math.max(0, Math.min(xp, xw) - x0).toFixed(1) + '" height="12" rx="2"/>';
				if (xp > xw) h += '<rect class="pcc-p2" x="' + xw.toFixed(1) + '" y="' + (y - 6) + '" width="' + (xp - xw).toFixed(1) + '" height="12" rx="2"/>';
				h += '<line class="pcc-mark" x1="' + xw.toFixed(1) + '" y1="' + (y - 12) + '" x2="' + xw.toFixed(1) + '" y2="' + (y + 12) + '"/>';
				h += txt(clampX(xp, W, 22), y - 15, lab(s.part), 'pcc-k');
				h += txt(clampX(xw, W, 34), y + 26, lab(s.whole) + ' = 100%', 'pcc-m');
				var hx = s.on === 'whole' ? xw : xp;
				h += handle(hx.toFixed(1), y, 0);
				bar.setAttribute('aria-label', lab(s.part) + ' / ' + lab(s.whole) + ' = ' + pctLab(s.pct));
			} else if (s.kind === 'change') {
				var sc2 = drag && drag.scale ? drag.scale : niceMax(Math.max(s.a, s.b)), a0 = 6, a1 = W - 64, Xc = function (v) { return a0 + Math.min(1, v / sc2) * (a1 - a0); };
				s.sc = sc2; s.x0 = a0; s.x1 = a1;
				var xa = Xc(s.a), xb = Xc(s.b), y0 = 14, y1 = 42, up = s.b >= s.a, lo = Math.min(xa, xb), hi = Math.max(xa, xb);
				h += '<rect class="' + (s.diff ? 'pcc-p' : 'pcc-b') + '" x="' + a0 + '" y="' + (y0 - 7) + '" width="' + Math.max(0, xa - a0).toFixed(1) + '" height="14" rx="2"/>';
				if (s.diff) {
					h += '<rect class="pcc-p2" x="' + a0 + '" y="' + (y1 - 7) + '" width="' + Math.max(0, xb - a0).toFixed(1) + '" height="14" rx="2"/>';
					var av = (s.a + s.b) / 2, xv = Xc(av);
					h += '<line class="pcc-avl" x1="' + xv.toFixed(1) + '" y1="2" x2="' + xv.toFixed(1) + '" y2="' + (y1 + 10) + '"/>';
					var pd = Math.abs(s.a - s.b) / av * 100;
					h += txt(Math.max(4, Math.min(W - 4, xv)), y1 + 26, 'Δ ' + lab(Math.abs(s.a - s.b)) + ' = ' + pctLab(pd) + ' · ' + T('average') + ' ' + lab(av), 'pcc-av', xv < W * 0.35 ? 'start' : xv > W * 0.65 ? 'end' : 'middle');
				} else {
					h += '<rect class="pcc-p" x="' + a0 + '" y="' + (y1 - 7) + '" width="' + Math.max(0, lo - a0).toFixed(1) + '" height="14" rx="2"/>';
					if (hi - lo > 0.5) h += '<rect class="' + (up ? 'pcc-up' : 'pcc-dn') + '" x="' + lo.toFixed(1) + '" y="' + (y1 - 7) + '" width="' + (hi - lo).toFixed(1) + '" height="14" rx="2"/>';
					h += '<line class="pcc-ln" x1="' + xa.toFixed(1) + '" y1="' + (y0 - 9) + '" x2="' + xa.toFixed(1) + '" y2="' + (y1 + 9) + '"/>';
					var d = s.b - s.a, sign = d > 0 ? '+' : d < 0 ? '−' : '±';
					var dt = sign + lab(Math.abs(d)) + ' (' + sign + pctLab(Math.abs(s.pct)) + ')';
					var mid = (lo + hi) / 2;
					h += txt(Math.max(4, Math.min(W - 4, mid)), y1 + 26, dt, 'pcc-k ' + (d > 0 ? 'pcc-up-t' : d < 0 ? 'pcc-dn-t' : ''), mid < W * 0.3 ? 'start' : mid > W * 0.7 ? 'end' : 'middle');
				}
				h += txt(xa + 12, y0 + 4, lab(s.a), 'pcc-k', 'start');
				h += txt((s.diff ? xb : Math.max(xa, xb)) + 12, y1 + 4, lab(s.b), 'pcc-k', 'start');
				h += handle(xa.toFixed(1), y0, 0) + handle(xb.toFixed(1), y1, 1);
				bar.setAttribute('aria-label', lab(s.a) + ' → ' + lab(s.b));
			} else {
				var N = drag && drag.N ? drag.N : Math.min(12, Math.max(2, Math.ceil(s.val + 1e-9) + (s.val % 1 === 0 ? 1 : 0)));
				var gap = 6, sz = Math.max(8, Math.min(46, (W - 4 - gap * (N - 1)) / N)), y2 = 2;
				s.N = N; s.sz = sz; s.gap = gap; s.x0 = 2;
				for (var i = 0; i < N; i++) {
					var x = 2 + i * (sz + gap), fill = Math.max(0, Math.min(1, s.val - i));
					h += '<rect class="pcc-sq" x="' + x.toFixed(1) + '" y="' + y2 + '" width="' + sz.toFixed(1) + '" height="' + sz.toFixed(1) + '" rx="3"/>';
					if (fill > 0) h += '<rect class="pcc-p" x="' + x.toFixed(1) + '" y="' + y2 + '" width="' + (sz * fill).toFixed(1) + '" height="' + sz.toFixed(1) + '" rx="2"/>';
					if (fill < 1 && i === Math.floor(s.val) && s.d > 1 && s.d <= 24 && s.d % 1 === 0 && sz / s.d >= 2.5)
						for (var k = 1; k < s.d; k++) h += '<line class="pcc-dv" x1="' + (x + sz * k / s.d).toFixed(1) + '" y1="' + y2 + '" x2="' + (x + sz * k / s.d).toFixed(1) + '" y2="' + (y2 + sz) + '"/>';
				}
				var hxm = 2 + Math.floor(s.val) * (sz + gap) + sz * (s.val % 1);
				if (s.val % 1 === 0 && s.val > 0) hxm = 2 + (s.val - 1) * (sz + gap) + sz;
				h += handle(hxm.toFixed(1), y2 + sz / 2, 0);
				var full = lab(s.w) + ' + ' + lab(s.n) + '/' + lab(s.d) + ' = ' + lab(s.val) + ' = ' + pctLab(s.val * 100);
				h += txt(2, y2 + sz + 17, full, 'pcc-m', 'start');
				bar.setAttribute('aria-label', full);
			}
			bar.innerHTML = h;
			bar.setAttribute('viewBox', '0 0 ' + Math.round(W) + ' ' + (s.kind === 'part' ? 64 : 78));
			var act = drag && drag.h != null ? bar.querySelector('.pcc-h[data-h="' + drag.h + '"]') : null; if (act) act.classList.add('is-act');
			bar.title = ring.title = T('Drag to change');
		}

		// write [input index, value, step] changes into the row and let the page react as if typed
		function write(row, list) {
			if (!list) return;
			var ins = row.querySelectorAll('.input'), last = null;
			list.forEach(function (c) { var el = ins[c[0]]; if (!el || !isFinite(c[1])) return; var t = inText(c[1], c[2]); if (el.value !== t) { el.value = t; last = el; } });
			if (last) last.dispatchEvent(new Event('input', { bubbles: true }));
		}

		// dragging: mouse / pen act at once; on touch the bar waits for a sideways move, so a page scroll that starts on a chart changes nothing
		$(document).on('pointerdown', '.pc-chart svg', function (je) {
			var e = je.originalEvent || je;   // older jQuery leaves pointerId / pointerType off its own event object
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			var svg = this, b = svg.parentNode, row = b.parentNode, s = b.__s; if (!s) return;
			var isRing = svg.getAttribute('data-drag') === 'ring', touch = e.pointerType === 'touch', started = !touch || isRing;
			var r0 = svg.getBoundingClientRect(), vb = svg.viewBox && svg.viewBox.baseVal, kx = vb && vb.width && r0.width ? vb.width / r0.width : 1;
			var hIdx = 0;
			if (!isRing && s.kind === 'change') {
				var ky = (e.clientY - r0.top) * (vb && vb.height && r0.height ? vb.height / r0.height : 1);
				var px = (e.clientX - r0.left) * kx, Xc = function (v) { return s.x0 + Math.min(1, v / s.sc) * (s.x1 - s.x0); };
				hIdx = ky < 28 ? 0 : 1;
				if (ky >= 22 && ky <= 34) hIdx = Math.abs(px - Xc(s.a)) < Math.abs(px - Xc(s.b)) ? 0 : 1;
			}
			var d = row.__pcd = { scale: s.sc, N: s.N, h: isRing ? null : hIdx }, sx = e.clientX, sy = e.clientY, pid = e.pointerId;
			function apply(ev) {
				var cur = b.__s; if (!cur) return;
				if (isRing) {
					var cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2, ang = Math.atan2(ev.clientX - cx, cy - ev.clientY);
					if (ang < 0) ang += 2 * Math.PI;
					if (Math.hypot(ev.clientX - cx, ev.clientY - cy) < r0.width * 0.18) return;   // the middle of the ring has no direction
					var p = ang / (2 * Math.PI) * 100, prev = d.lastP == null ? Math.min(100, cur.pct) : d.lastP;
					if (prev >= 70 && p < 30) p = 100; else if (prev <= 30 && p > 70) p = 0;   // no jumping between 100% and 0% across the top
					d.lastP = p;
					p = Math.max(0, Math.min(100, p)); p = snap(p, p < 10 ? 0.5 : 1);
					write(row, cur.setPct(p)); return;
				}
				var x = (ev.clientX - r0.left) * kx;
				if (cur.kind === 'mixed') {
					var u = (x - cur.x0) / (cur.sz + cur.gap), i = Math.floor(u), fr = Math.min(1, ((x - cur.x0) - i * (cur.sz + cur.gap)) / cur.sz);
					var v = Math.max(0, Math.min(d.N, i + Math.max(0, fr)));
					if (v > d.N - 0.15 && d.N < 12) { d.N++; }
					var w = Math.floor(v), nn = Math.round((v - w) * cur.d); if (nn >= cur.d) { w++; nn = 0; }
					var ch = [[1, nn, 1]]; if (!(cur.emptyW && w === 0)) ch.unshift([0, w, 1]);
					write(row, ch); return;
				}
				var t = (x - cur.x0) / (cur.x1 - cur.x0);
				if (t > 0.97) { d.scale *= 1.03; }   // dragging past the end grows the scale
				var val = Math.max(0, t) * d.scale, st = stepFor(d.scale);
				val = snap(val, st);
				if (cur.kind === 'part') write(row, cur.setVal(val, st));
				else write(row, (d.h === 0 ? cur.set0 : cur.set1)(val, st));
			}
			function move(ev) {
				if (ev.pointerId !== pid) return;
				if (!started) { if (Math.abs(ev.clientX - sx) < 7 || Math.abs(ev.clientX - sx) < Math.abs(ev.clientY - sy)) return; started = true; b.classList.add('is-drag'); }
				ev.preventDefault(); apply(ev);
			}
			function end(ev) {
				if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
				window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
				b.classList.remove('is-drag'); row.__pcd = null; render(row);
			}
			window.addEventListener('pointermove', move, { capture: true, passive: false });
			window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
			if (started) { e.preventDefault(); b.classList.add('is-drag'); apply(e); }
		});

		var ro = window.ResizeObserver ? new ResizeObserver(function (list) {
			list.forEach(function (en) { var row = en.target.parentNode; if (row && !row.__pcd && en.contentRect.width > 0 && Math.abs((en.target.__w || 0) - en.contentRect.width) > 0.5) { en.target.__w = en.contentRect.width; render(row); } });
		}) : null;
		if (!ro) $(window).on('resize', function () { clearTimeout(render._t); render._t = setTimeout(renderAll, 150); });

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
		return { render: render, renderAll: renderAll, setHidden: setHidden, paintBtn: paintBtn, hidden: function () { return document.body.classList.contains('pc-nochart'); }, spec: spec };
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

	/* ---- Layout: collapse / expand and reorder calculations (saved per browser) ---- */
	window.PCLayout = (function () {
		var KEY = 'pcLayout';
		var first = document.getElementById('equation-1');
		if (!first) return { expandAll: function () {} };
		var parent = first.parentNode;
		var DEFAULT = $('.equation').get().map(function (e) { return e.id; });
		var state = { order: DEFAULT.slice(), collapsed: [] };

		try {
			var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
			if (saved && saved.order && saved.order.length === DEFAULT.length && DEFAULT.every(function (id) { return saved.order.indexOf(id) > -1; })) {
				state.order = saved.order;
			}
			if (saved && saved.collapsed) state.collapsed = saved.collapsed.filter(function (id) { return DEFAULT.indexOf(id) > -1; });
		} catch (e) {}

		function save() {
			try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
		}

		function label(eq) {
			var box = eq.querySelector('.eq-text');
			if (!box) return T('Percentage of the mixed fraction');
			var out = '', nodes = Array.prototype.slice.call(box.childNodes);
			// rows whose sentence says B first keep A, B in the HTML and show them with CSS order (translated pages, data-ord)
			if (box.hasAttribute('data-ord')) nodes.sort(function (x, y) { return ((x.style && +x.style.order) || 0) - ((y.style && +y.style.order) || 0); });
			nodes.forEach(function (n) {
				if (n.nodeType === 3) out += n.textContent;
				else if (n.tagName === 'INPUT') out += '__';
				else if (!n.classList.contains('button-icon')) out += n.textContent;
			});
			out = out.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
			var tag = CALCULATOR.getLabel(eq.id);
			return tag ? tag + ': ' + out : out;
		}

		var svg = function (d) { return '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
		// drag handle: two columns of three dots
		var GRIP = '<svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="2.5" r="1.25"/><circle cx="8" cy="2.5" r="1.25"/><circle cx="4" cy="6" r="1.25"/><circle cx="8" cy="6" r="1.25"/><circle cx="4" cy="9.5" r="1.25"/><circle cx="8" cy="9.5" r="1.25"/></g></svg>';
		// "fold" icon: one chevron, up while the calculation is open (click to collapse) and down once it is collapsed
		var FOLD_IN = svg('M2 8l4-4 4 4'), FOLD_OUT = svg('M2 4l4 4 4-4');

		function el(id) { return document.getElementById(id); }

		function build(eq) {
			var bar = document.createElement('div');
			bar.className = 'pc-eq-tools pc-move';
			bar.innerHTML = '<button type="button" class="pc-tool pc-grip" title="' + T('Drag to reorder') + '" aria-label="' + T('Reorder this calculation: drag, or use the up and down arrow keys') + '">' + GRIP + '</button>';
			var fold = document.createElement('div');
			fold.className = 'pc-eq-tools pc-fold';
			fold.innerHTML = '<button type="button" class="pc-tool pc-toggle"></button>';
			eq.insertBefore(fold, eq.firstChild);
			eq.insertBefore(bar, eq.firstChild);
			var sum = document.createElement('button');
			sum.type = 'button';
			sum.className = 'pc-summary';
			sum.setAttribute('aria-label', TF('Expand: {n}', label(eq)));
			sum.innerHTML = '<span class="pc-summary-text"></span>';
			sum.querySelector('.pc-summary-text').textContent = label(eq);
			eq.insertBefore(sum, fold.nextSibling);
			var grip = bar.querySelector('.pc-grip');
			grip.addEventListener('pointerdown', function (e) { startDrag(eq, grip, e); });
			grip.addEventListener('keydown', function (e) {
				if (e.key === 'ArrowUp') { e.preventDefault(); move(eq.id, -1, '.pc-grip'); }
				else if (e.key === 'ArrowDown') { e.preventDefault(); move(eq.id, 1, '.pc-grip'); }
			});
			fold.querySelector('.pc-toggle').addEventListener('click', function () { setCollapsed(eq.id, !isCollapsed(eq.id)); });
			sum.addEventListener('click', function () { setCollapsed(eq.id, false); });
		}

		function isCollapsed(id) { return state.collapsed.indexOf(id) > -1; }

		function paint() {
			// find a stable node after the block of equations to insert before
			var eqs = DEFAULT.map(el);
			var after = eqs.reduce(function (a, e) { return a.compareDocumentPosition(e) & 4 ? e : a; }, eqs[0]).nextSibling;
			state.order.forEach(function (id) { parent.insertBefore(el(id), after); });
			state.order.forEach(function (id, i) {
				var eq = el(id), c = isCollapsed(id);
				eq.classList.toggle('pc-collapsed', c);
				var t = eq.querySelector('.pc-toggle');
				t.innerHTML = c ? FOLD_OUT : FOLD_IN;
				t.title = c ? T('Expand') : T('Collapse');
				t.setAttribute('aria-label', c ? T('Expand this calculation') : T('Collapse this calculation'));
				t.setAttribute('aria-expanded', c ? 'false' : 'true');
			});
			var all = state.collapsed.length === DEFAULT.length;
			var b = document.getElementById('pc-collapse-all');
			if (b) b.textContent = all ? T('Expand all') : T('Collapse all');
			var r = document.getElementById('pc-reset');
			if (r) r.style.display = (state.order.join() === DEFAULT.join() && !state.collapsed.length) ? 'none' : '';
		}

		// Smooth re-ordering (FLIP): note where every card is, re-order the DOM, then slide each card from where it
		// was to where it now is. A card passed in `skip` (the one being dragged) is positioned by the drag instead.
		var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		function layoutTop(n) { var t = 0; while (n) { t += n.offsetTop; n = n.offsetParent; } return t; }   // ignores transforms
		function animatedPaint(skip) {
			if (reduceMotion) { paint(); return; }
			var cards = DEFAULT.map(el).filter(function (c) { return c !== skip; });
			var first = cards.map(function (c) { return c.getBoundingClientRect().top; });
			paint();
			cards.forEach(function (c) { c.style.transition = 'none'; c.style.transform = ''; });
			var moves = [];
			cards.forEach(function (c, i) {
				var d = first[i] - c.getBoundingClientRect().top;
				if (Math.abs(d) > 1) { c.style.transform = 'translateY(' + d + 'px)'; moves.push(c); }
			});
			if (!moves.length) return;
			void parent.offsetHeight;   // commit the start positions
			moves.forEach(function (c) {
				c.style.transition = 'transform 220ms cubic-bezier(.2,.8,.3,1)';
				c.style.transform = '';
				c.addEventListener('transitionend', function f(ev) { if (ev.target !== c) return; c.removeEventListener('transitionend', f); c.style.transition = ''; });
			});
		}

		function move(id, dir, focusSel) {
			var i = state.order.indexOf(id), j = i + dir;
			if (j < 0 || j >= state.order.length) return;
			state.order.splice(i, 1);
			state.order.splice(j, 0, id);
			save(); animatedPaint();
			var b = el(id).querySelector(focusSel);
			if (b && !b.disabled) b.focus(); else el(id).querySelector('.pc-toggle').focus();
		}

		// Drag a calculation by its handle (mouse, touch or pen). The card follows the pointer: whichever
		// slot the pointer is over, the card takes, and the order is saved when it is released.
		function startDrag(eq, grip, e) {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			e.preventDefault();
			var pid = e.pointerId, lastY = e.clientY, raf = 0, active = true;
			// the card is lifted and follows the pointer; where it was grabbed stays under the finger
			var grab = e.clientY - eq.getBoundingClientRect().top;
			eq.style.transition = 'none'; eq.style.zIndex = 30;
			eq.classList.add('pc-dragging');
			parent.classList.add('pc-sorting');
			follow();

			function follow() {
				var dy = (lastY - grab) - (layoutTop(eq) - window.pageYOffset);
				eq.style.transform = 'translateY(' + dy + 'px) scale(1.015)';
			}

			function place() {
				var others = state.order.filter(function (id) { return id !== eq.id; });
				var idx = 0, y = lastY + window.pageYOffset;
				others.forEach(function (id) {
					var o = el(id);   // untransformed layout, so cards still gliding don't confuse the slot choice
					if (y > layoutTop(o) + o.offsetHeight / 2) idx++;
				});
				var next = others.slice();
				next.splice(idx, 0, eq.id);
				if (next.join() !== state.order.join()) { state.order = next; animatedPaint(eq); }
				follow();
			}
			function tick() {
				if (!active) return;
				var edge = 70, speed = 0;
				if (lastY < edge) speed = -Math.ceil((edge - lastY) / 5);
				else if (lastY > window.innerHeight - edge) speed = Math.ceil((lastY - (window.innerHeight - edge)) / 5);
				if (speed) { window.scrollBy(0, speed); place(); } else follow();
				raf = requestAnimationFrame(tick);
			}
			// Listen on the window, not the handle: re-ordering re-inserts the dragged card into the page, and the
			// browser drops pointer capture from an element that is moved, which ended the drag after one slot.
			function onMove(ev) { if (ev.pointerId !== pid) return; lastY = ev.clientY; place(); }
			function end(ev) {
				if (!active || (ev && ev.pointerId !== undefined && ev.pointerId !== pid)) return;
				active = false;
				cancelAnimationFrame(raf);
				window.removeEventListener('pointermove', onMove, true);
				window.removeEventListener('pointerup', end, true);
				window.removeEventListener('pointercancel', end, true);
				window.removeEventListener('blur', end);
				eq.classList.remove('pc-dragging');
				parent.classList.remove('pc-sorting');
				save(); paint();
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
			save(); paint();
			var eq = el(id);
			var f = c ? eq.querySelector('.pc-summary') : eq.querySelector('.pc-toggle');
			if (f) f.focus();
		}

		// toolbar
		var bar = document.createElement('div');
		bar.className = 'pc-toolbar';
		bar.innerHTML = '<button type="button" id="pc-clear" class="pc-link" title="' + T('Empty every calculation') + '">' + T('Clear all') + '</button><button type="button" id="pc-custom" class="pc-link" aria-pressed="false">' + T('Custom layout') + '</button><button type="button" id="pc-reset" class="pc-link" style="display:none">' + T('Reset layout') + '</button><button type="button" id="pc-collapse-all" class="pc-link">' + T('Collapse all') + '</button>';
		parent.insertBefore(bar, first);
		// the move arrows and fold chevrons are hidden until "Custom layout" is clicked; the link then reads "Hide icons"
		document.getElementById('pc-clear').addEventListener('click', function () { CALCULATOR.clearAll(); });
		document.getElementById('pc-custom').addEventListener('click', function () {
			var on = !parent.classList.contains('pc-customizing');
			parent.classList.toggle('pc-customizing', on);
			this.textContent = on ? T('Hide icons') : T('Custom layout');
			this.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		document.getElementById('pc-collapse-all').addEventListener('click', function () {
			state.collapsed = state.collapsed.length === DEFAULT.length ? [] : DEFAULT.slice();
			save(); paint();
		});
		document.getElementById('pc-reset').addEventListener('click', function () {
			state = { order: DEFAULT.slice(), collapsed: [] };
			save(); paint();
		});

		DEFAULT.forEach(function (id) { build(el(id)); });
		paint();

		return {
			expandAll: function () { state.collapsed = []; paint(); },
			refreshSummaries: function () {
				DEFAULT.forEach(function (id) {
					var eq = el(id), t = eq.querySelector('.pc-summary-text'), sum = eq.querySelector('.pc-summary');
					if (t) { t.textContent = label(eq); if (sum) sum.setAttribute('aria-label', TF('Expand: {n}', label(eq))); }
				});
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

	// restore the saved values (or open a shared link) once the layout controls exist
	if (!CALCULATOR.initializeCustomCalculation()) CALCULATOR.restore();

	// one-calculation links from the guide pages (/percentagecalculator/what-is-x-percent-of-y ...):
	// /percentagecalculator?eq=2&a=20&b=50(&a=..&b=..) fills that one calculation, a row per pair, (in an empty row, or a new row when every row is in use)
	// and leaves the person's other saved numbers alone; nothing is saved until they type, so a reload shows their own numbers again.
	(function deepLink() {
		var q = new URLSearchParams(window.location.search), n = parseInt(q.get('eq'), 10), A = q.getAll('a'), B = q.getAll('b');
		if (!(n >= 1 && n <= 10) || n === 6 || !A.length || A.length !== B.length) return;
		var ok = function (v) { return v.length <= 30 && /^[-+0-9.,\s%$]*$/.test(v); };
		var eq = document.getElementById('equation-' + n);
		if (eq && A.length <= 30 && A.every(ok) && B.every(ok)) {
			A.forEach(function (a, k) {
				var row = $(eq).find('.input-row').filter(function () { return $(this).find('.input').get().every(function (i) { return !i.value; }); }).first();
				if (!row.length) { $(eq).find('.plus-sign-button')[0].click(); row = $(eq).find('.input-row').last(); }
				var loc = function (v) { return DEC === '.' || v.indexOf(',') >= 0 ? v : v.replace('.', DEC); };   // 49.99 -> 49,99 on the comma pages
				var ins = row.find('.input'); ins.eq(0).val(loc(a)); ins.eq(1).val(loc(B[k]));
			});
			if (eq.classList.contains('pc-collapsed')) { var tg = eq.querySelector('.pc-toggle'); if (tg) tg.click(); }
			CALCULATOR.calcAll();
			setTimeout(function () {
				eq.classList.remove('pc-flash'); void eq.offsetWidth; eq.classList.add('pc-flash');
				try { eq.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
			}, 60);
		}
		history.replaceState(null, '', window.location.pathname + window.location.hash);
	})();

});
