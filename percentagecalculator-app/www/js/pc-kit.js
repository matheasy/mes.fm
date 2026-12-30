/* Percentage Calculator kit (2026-12-04, /edits aa6325182ea7): the parts shared by the main calculator (js/percentagecalculator.js,
   its 10 translated copies and the iPhone / Android app build) and the guide pages (js/guides.js). Plain JS, no jQuery.

   PCKit.evalExpr(text, plainNum)   safe arithmetic (no eval): + - * / × ÷ x ^ ( ), unary minus; numbers are read by plainNum
                                   (so 1,234.5 / 12,5 follow the page's own rules); % and $ are ignored. NaN when it isn't arithmetic.
   PCKit.isExpr(text)              true when the text has an operator (not just a leading minus): shows the "=" button.
   PCKit.smart(input, opts)        "smart" number box: ▲ ▼ buttons inside the box (+1 / −1, hold to repeat; on touch screens − at the
                                   left and + at the right, big enough for a thumb), ArrowUp / ArrowDown (Shift = 10), and an "=" button
                                   inside the box whenever the text is a sum (13/5 + 4): it (or Enter) replaces the sum with its result.
                                   Every change fires a bubbling "input" event, so pages react as if it was typed. Idempotent; rows
                                   cloned with their buttons keep working (all listeners are delegated). opts: {num(text) -> number,
                                   fmt(number, decimals) -> text, T(string)}. PCKit.refresh(input) re-checks the "=" after a value is
                                   set from code.
   PCKit.chart(host, opts)         the picture under a calculation (moved here from js/percentagecalculator.js, 2026-12-03 version):
                                   opts.spec() -> PCKit.spec(n, [A, B, C]) (n = the main calculator's calculation number 1-10),
                                   opts.write([[input index, value, step], ...]), opts.hidden() -> bool, opts.T. Returns {render}.
                                   2026-12-04: a percentage above 100% is a second ring AROUND the pie (the label in the middle no longer
                                   sits on it), the label shrinks to fit, and the other number (the whole, "10000 = 100%") has its own
                                   handle under its mark, so both numbers can be dragged. */
(function (root) {
	'use strict';
	if (root.PCKit) return;
	var HAS_DOM = typeof document !== 'undefined';

	/* ---------- arithmetic ---------- */
	// mixed numbers and fraction characters -> a bracketed sum the parser reads: "83 1/5" -> (83+1/5), "2½" -> (2+1/2), "-1 3/4" -> -(1+3/4).
	// Without this the space was dropped as a thousands separator and "83 1/5" became 831/5 = 166.2 (old comments review, 2026-12-11).
	// A whole part written with thousands spaces ("1 200 1/2") stays one number: 1200.5. An improper fraction ("10 7/4") is left as before.
	var VULGAR = { '\u00bd': '1/2', '\u2153': '1/3', '\u2154': '2/3', '\u00bc': '1/4', '\u00be': '3/4', '\u2155': '1/5', '\u2156': '2/5', '\u2157': '3/5', '\u2158': '4/5',
		'\u2159': '1/6', '\u215a': '5/6', '\u2150': '1/7', '\u215b': '1/8', '\u215c': '3/8', '\u215d': '5/8', '\u215e': '7/8', '\u2151': '1/9', '\u2152': '1/10' };
	var VULGAR_RE = /[\u00bc-\u00be\u2150-\u215e\u2044]/;
	function mixed(src) {
		var s = String(src == null ? '' : src).replace(/\u2044/g, '/');
		s = s.replace(/(\d*)[ \u00a0]*([\u00bc-\u00be\u2150-\u215e])/g, function (m, w, f) { return '(' + (w ? w + '+' : '') + VULGAR[f] + ')'; });
		return s.replace(/(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)[ \u00a0]+(\d+)[ \u00a0]*\/[ \u00a0]*(\d+)(?![\d.,])/g, function (m, w, a, b, at, all) {
			if (/[\d.,]$/.test(all.slice(0, at))) return m;
			return Number(a) < Number(b) ? '(' + w.replace(/[ \u00a0]/g, '') + '+' + a + '/' + b + ')' : m;
		});
	}
	function evalExpr(src, plainNum) {
		var s = mixed(src).replace(/[\s$% €£₹₫¥]/g, '').replace(/[×xX✕·]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-');
		if (!s || /[^0-9.,+\-*/^()]/.test(s)) return NaN;
		var i = 0;
		function peek() { return s.charAt(i); }
		function number() {
			var m = /^(\d[\d.,]*|[.,]\d+)/.exec(s.slice(i));
			if (!m) throw 0;
			i += m[0].length;
			var v = plainNum ? plainNum(m[0]) : Number(m[0]);
			if (!isFinite(v)) throw 0;
			return v;
		}
		function atom() {
			var c = peek();
			if (c === '(') { i++; var v = sum(); if (peek() !== ')') throw 0; i++; return v; }
			if (c === '-') { i++; return -power(); }
			if (c === '+') { i++; return power(); }
			return number();
		}
		function power() {
			var b = atom();
			if (peek() === '^') { i++; var e = power(); return Math.pow(b, e); }   // right associative: 2^3^2 = 2^9
			return b;
		}
		function product() {
			var v = power();
			for (;;) {
				var c = peek();
				if (c === '*') { i++; v *= power(); }
				else if (c === '/') { i++; v /= power(); }
				else if (c === '(') { v *= power(); }      // 2(3+4)
				else return v;
			}
		}
		function sum() {
			var v = product();
			for (;;) {
				var c = peek();
				if (c === '+') { i++; v += product(); }
				else if (c === '-') { i++; v -= product(); }
				else return v;
			}
		}
		try {
			var r = sum();
			if (i !== s.length) return NaN;
			return isFinite(r) ? r : NaN;
		} catch (e) { return NaN; }
	}
	function isExpr(src) {
		if (VULGAR_RE.test(String(src == null ? '' : src))) return true;
		var s = String(src == null ? '' : src).replace(/\s/g, '');
		return /[+*/^()×÷xX✕]/.test(s.replace(/^[+-]/, '')) || /[\d.)]-/.test(s);
	}

	/* ---------- smart number boxes ---------- */
	var SVG_UP = '<svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M1.5 6.5L6 2l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	var SVG_DN = '<svg viewBox="0 0 12 8" aria-hidden="true" focusable="false"><path d="M1.5 1.5L6 6l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	var CSS_SMART =
		'.pck-w{position:relative;display:inline-block;vertical-align:middle;max-width:100%;line-height:normal}' +
		'.pck-w.pck-blk{display:block;width:fit-content;max-width:100%}' +
		'.pck-w>input.pck-in{padding-right:1.45em !important;max-width:100%}' +
		'.pck-w.pck-x>input.pck-in{padding-right:3.6em !important}' +
		'.pck-st{position:absolute;top:1px;bottom:1px;right:1px;width:1.25em;display:flex;flex-direction:column;border-left:1px solid rgba(127,140,155,.35);border-radius:0 0.35em 0.35em 0;overflow:hidden}' +
		'.pck-b{font-size:inherit;flex:1 1 50%;display:flex;align-items:center;justify-content:center;min-height:0;margin:0;padding:0;border:0;background:transparent;color:#3d6f9e;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;user-select:none;-webkit-user-select:none}' +
		'.pck-b svg{width:0.62em;height:0.45em;display:block}' +
		'.pck-b:hover{background:rgba(20,121,199,.13);color:#0d5ea3}.pck-b:active,.pck-b.is-on{background:rgba(20,121,199,.26)}' +
		'.pck-eq{position:absolute;top:50%;right:2.2em;transform:translateY(-50%);display:none;align-items:center;justify-content:center;min-width:1.45em;height:1.45em;padding:0 0.2em;margin:0;border:0;border-radius:0.35em;background:#1479c7;color:#fff;font:700 0.85em/1 system-ui,Arial,sans-serif;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.25)}' +
		'.pck-w.pck-x .pck-eq{display:flex}.pck-eq:hover{background:#0d5ea3}.pck-eq:focus-visible,.pck-b:focus-visible{outline:2px solid #1479c7;outline-offset:1px}' +
		'body.dark-mode .pck-b{color:#9cc8f0}body.dark-mode .pck-b:hover{background:rgba(110,180,240,.18);color:#cfe6fb}body.dark-mode .pck-b:active,body.dark-mode .pck-b.is-on{background:rgba(110,180,240,.32)}' +
		'body.dark-mode .pck-eq{background:#6cb6f5;color:#111}body.dark-mode .pck-eq:hover{background:#9ccbf6}body.dark-mode .pck-st{border-left-color:rgba(160,175,190,.3)}' +
		'body.pck-nostep .pck-st{display:none}body.pck-nostep .pck-w>input.pck-in{padding-right:0.3em !important}body.pck-nostep .pck-w.pck-x>input.pck-in{padding-right:1.8em !important}body.pck-nostep .pck-eq{right:0.2em}' +
		/* touch screens: − on the left, + on the right, the whole height of the box, wide enough for a thumb */
		'@media (pointer:coarse){.pck-w>input.pck-in{padding-left:1.75em !important;padding-right:1.75em !important}.pck-w.pck-x>input.pck-in{padding-right:4em !important}' +
		'.pck-st{display:contents}.pck-b{position:absolute;top:1px;bottom:1px;width:1.6em;flex:none}.pck-up{right:1px;border-left:1px solid rgba(127,140,155,.35);border-radius:0 0.35em 0.35em 0}.pck-dn{left:1px;border-right:1px solid rgba(127,140,155,.35);border-radius:0.35em 0 0 0.35em}' +
		'.pck-b svg{width:0.78em;height:0.55em}.pck-eq{right:2.6em}' +
		'body.pck-nostep .pck-b{display:none}body.pck-nostep .pck-w>input.pck-in{padding-left:0.3em !important}}';
	var cssDone = false;
	function css(id, text) { var st = document.createElement('style'); st.id = id; st.textContent = text; document.head.appendChild(st); }
	function ensureCss() { if (!cssDone) { cssDone = true; css('pck-smart-css', CSS_SMART); } }

	var cfgOf = function (input) { var w = input && input.closest && input.closest('.pck-w'); return (w && w.__pck) || (input && input.__pck) || DEFAULT; };
	var DEFAULT = {
		num: function (t) { var v = Number(String(t).replace(/,/g, '')); return isFinite(v) && String(t).trim() !== '' ? v : NaN; },
		fmt: function (v, d) { return String(d >= 0 ? Number(v.toFixed(d)) : +v.toPrecision(12)); },
		T: function (s) { return s; }
	};
	var cfgs = [];   // one config per page (rows cloned with + share it through the wrapper's data-pck index)

	function fire(input) { input.dispatchEvent(new Event('input', { bubbles: true })); }
	// decimals typed after the page's decimal mark (2.50 + 1 = 3.50; 1,200 on an English page has none)
	function decimals(text, dec) {
		var t = String(text).replace(/[\s%$]/g, ''), k = t.lastIndexOf(dec || '.');
		if (k < 0) return 0;
		var tail = t.slice(k + 1);
		return /^\d+$/.test(tail) ? Math.min(6, tail.length) : 0;
	}
	function refresh(input) {
		var w = input && input.parentNode; if (!w || !w.classList || !w.classList.contains('pck-w')) return;
		var c = cfgOf(input), t = input.value, ex = false;
		if (t && isExpr(t) && isNaN(c.plain ? c.plain(t) : NaN)) { var v = evalExpr(c.digits ? c.digits(t) : t, c.plain || c.num); ex = isFinite(v); if (ex) w.querySelector('.pck-eq').title = c.T('Work it out') + ': ' + c.fmt(v, -1); }
		w.classList.toggle('pck-x', ex);
		fit(input);
	}
	// the box grows wider while the number in it does not fit (2026-12-05: long numbers were cut off), never past its row
	var mctx = null;
	function fit(input) {
		if (!HAS_DOM || !input.isConnected) return;
		var was = input.style.width;
		input.style.width = '';
		var base = input.offsetWidth, t = input.value;
		if (!t || !base) return;
		var cs = root.getComputedStyle(input);
		if (!mctx) mctx = document.createElement('canvas').getContext('2d');
		mctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
		var need = Math.ceil(mctx.measureText(t).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) + 6);
		if (need <= base) return;
		var row = input.parentNode && input.parentNode.parentNode, max = row && row.clientWidth ? row.clientWidth - 4 : need;
		input.style.width = Math.max(base, Math.min(need, max)) + 'px';
		if (was !== input.style.width && input.parentNode) input.parentNode.style.maxWidth = '100%';
	}
	/* 2026-12-05: 100,000 then ▲ gives 100,001 (was 100001): the thousands separator the person typed is kept (not the decimal mark) */
	function groupSep(t, dec) {
		var m = String(t).match(/\d([,.\u00a0\u202f '’])\d{3}(?!\d)/);
		return m && m[1] !== dec ? m[1] : '';
	}
	function regroup(out, sep) {
		if (!sep) return out;
		return String(out).replace(/^(-?)(\d+)/, function (m, sg, i) { return sg + i.replace(/\B(?=(\d{3})+(?!\d))/g, sep); });
	}
	function stepBy(input, k) {
		var c = cfgOf(input), t = input.value.trim(), v = t === '' ? 0 : c.num(t);
		if (!isFinite(v)) return false;
		var d = isExpr(t) ? 0 : decimals(t, c.dec);
		var nv = Math.round((v + k) * 1e9) / 1e9;
		input.value = regroup(c.fmt(nv, d), isExpr(t) ? '' : groupSep(t, c.dec || '.'));
		fire(input); refresh(input);
		return true;
	}
	function solve(input) {
		var c = cfgOf(input), t = input.value;
		if (!isExpr(t)) return false;
		var v = evalExpr(c.digits ? c.digits(t) : t, c.plain || c.num); if (!isFinite(v)) return false;
		input.value = c.fmt(v, -1); fire(input); refresh(input);
		return true;
	}
	function smart(input, opts) {
		if (!input || input.closest('.pck-w')) return;
		ensureCss();
		var idx = cfgs.indexOf(opts); if (idx < 0) { cfgs.push(opts); idx = cfgs.length - 1; }
		var T = (opts && opts.T) || DEFAULT.T;
		var w = document.createElement('span');
		w.className = 'pck-w'; w.setAttribute('data-pck', idx); w.__pck = opts;
		var cs = root.getComputedStyle(input);
		if (cs.display === 'block' || cs.display === 'flex') w.classList.add('pck-blk');
		if (input.style.order) { w.style.order = input.style.order; input.style.order = ''; }   // translated pages that show B before A (flex order)
		if (cs.width && /%$/.test(input.style.width || '')) w.style.width = input.style.width;
		// the box's own side margins move to the wrapper, or the buttons (placed at the wrapper's edge) hang outside the box
		// (the mixed fraction's whole-number box has margin-right: 0.5em)
		['Left', 'Right'].forEach(function (side) { var m = cs['margin' + side]; if (m && parseFloat(m)) { w.style['margin' + side] = m; input.style['margin' + side] = '0'; } });
		input.parentNode.insertBefore(w, input);
		w.appendChild(input);
		input.classList.add('pck-in');
		var eq = document.createElement('button'); eq.type = 'button'; eq.className = 'pck-eq'; eq.tabIndex = -1; eq.textContent = '='; eq.setAttribute('aria-label', T('Work it out'));
		var st = document.createElement('span'); st.className = 'pck-st';
		st.innerHTML = '<button type="button" class="pck-b pck-up" tabindex="-1">' + SVG_UP + '</button><button type="button" class="pck-b pck-dn" tabindex="-1">' + SVG_DN + '</button>';
		st.firstChild.title = T('Add 1 (hold to keep going)'); st.firstChild.setAttribute('aria-label', T('Add 1'));
		st.lastChild.title = T('Take away 1 (hold to keep going)'); st.lastChild.setAttribute('aria-label', T('Take away 1'));
		w.appendChild(eq); w.appendChild(st);
		refresh(input);
	}
	// re-attach the config to rows cloned with their wrapper (the clone has no __pck property)
	function cfgFromDom(w) { if (!w.__pck) { var i = +w.getAttribute('data-pck'); if (cfgs[i]) w.__pck = cfgs[i]; } return w.__pck; }

	var hold = null;
	if (HAS_DOM) {
	function stopHold() { if (!hold) return; clearTimeout(hold.t); if (hold.b) hold.b.classList.remove('is-on'); hold = null; }
	document.addEventListener('pointerdown', function (e) {
		var b = e.target.closest && e.target.closest('.pck-b'); if (!b) return;
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();   // keep the focus (and a phone's keyboard) where it was
		var w = b.closest('.pck-w'), input = w && w.querySelector('input'); if (!input) return;
		cfgFromDom(w);
		stopHold();
		var k = b.classList.contains('pck-up') ? 1 : -1, n = 0;
		if (e.shiftKey) k *= 10;
		if (!stepBy(input, k)) return;
		b.classList.add('is-on');
		hold = { b: b, t: 0 };
		var my = hold;
		function rep() {
			if (hold !== my) return;
			n++;
			stepBy(input, n > 40 ? k * 10 : k);
			my.t = setTimeout(rep, n < 6 ? 140 : n < 20 ? 75 : 45);
		}
		my.t = setTimeout(rep, 420);
	}, true);
	['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { window.addEventListener(ev, stopHold, true); });
	// a phone must not raise its keyboard when ▲ ▼ are tapped (that is the point of them): cancel the tap's own focus / click
	// (touch adjustment could also hand the tap to the box right under the small button), and blur the box if it got focus anyway
	var tapFocus = null;
	document.addEventListener('touchstart', function (e) { var b = e.target.closest && e.target.closest('.pck-b'); if (b) tapFocus = document.activeElement; }, { capture: true, passive: true });
	document.addEventListener('touchend', function (e) {
		var b = e.target.closest && e.target.closest('.pck-b'); if (!b) return;
		if (e.cancelable) e.preventDefault();
		var w = b.closest('.pck-w'), input = w && w.querySelector('input'), before = tapFocus;
		setTimeout(function () { if (input && document.activeElement === input && before !== input) input.blur(); }, 0);
	}, { capture: true, passive: false });
	document.addEventListener('pointerout', function (e) { if (hold && e.target === hold.b && !hold.b.contains(e.relatedTarget)) stopHold(); }, true);
	document.addEventListener('click', function (e) {
		var q = e.target.closest && e.target.closest('.pck-eq'); if (!q) return;
		e.preventDefault();
		var w = q.closest('.pck-w'), input = w && w.querySelector('input'); if (!input) return;
		cfgFromDom(w); solve(input);
		try { input.focus({ preventScroll: true }); } catch (x) { input.focus(); }
	});
	document.addEventListener('keydown', function (e) {
		var input = e.target; if (!input || input.tagName !== 'INPUT' || !input.classList.contains('pck-in')) return;
		var w = input.parentNode; cfgFromDom(w);
		if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey && !e.metaKey) {
			if (stepBy(input, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1))) e.preventDefault();
		} else if ((e.key === 'Enter' || e.key === '=') && w.classList.contains('pck-x')) {
			if (solve(input)) e.preventDefault();
		}
	}, true);
	document.addEventListener('input', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('pck-in')) { cfgFromDom(t.parentNode); refresh(t); } }, true);
	}

	/* ---------- charts ---------- */
	var CSS_CHART =
		'.pc-chart{--pcc-tr:#dfe6ee;--pcc-trs:#aab8c6;--pcc-p:#2f7fd1;--pcc-p2:#185a9e;--pcc-b:#7d8fa3;--pcc-up:#22894b;--pcc-dn:#cc3f3a;--pcc-tx:#2b3540;--pcc-mut:#5b6876;--pcc-hf:#fff;--pcc-av:#7a4fc4;' +
			'flex:0 0 100%;box-sizing:border-box;max-width:100%;display:flex;align-items:center;gap:0.6em;min-width:0;margin-top:0.15em;padding:0.35em 0.5em;border-radius:0.45em;background:rgba(255,255,255,0.55);direction:ltr;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;line-height:normal}' +
		'.pc-chart[hidden],body.pc-nochart .pc-chart{display:none}' +
		'.pc-chart svg{display:block;overflow:visible;font-family:inherit}.pc-chart .pcc-ring{flex:0 0 auto;width:70px;height:70px;touch-action:none;cursor:pointer}.pc-chart .pcc-bar{flex:1 1 auto;min-width:0;height:66px;touch-action:pan-y;cursor:ew-resize}' +
		'.pc-chart .pcc-bar.pcc-tall{height:78px}.pc-chart text{fill:var(--pcc-tx);font-size:12.5px}.pc-chart .pcc-m{fill:var(--pcc-mut);font-size:11.5px}.pc-chart .pcc-k{font-weight:700}' +
		'.pc-chart .pcc-h{fill:var(--pcc-hf);stroke:var(--pcc-p2);stroke-width:2.5}.pc-chart .pcc-h2{fill:var(--pcc-hf);stroke:var(--pcc-tx);stroke-width:2}.pc-chart .pcc-hit{fill:transparent;stroke:none}.pc-chart.is-drag .pcc-h,.pc-chart.is-drag .pcc-h2{stroke-width:3.5}.pc-chart .pcc-h.is-act{fill:var(--pcc-p)}.pc-chart .pcc-h2.is-act{fill:var(--pcc-tx)}' +
		'.pc-chart .pcc-tr{fill:var(--pcc-tr);stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-p{fill:var(--pcc-p)}.pc-chart .pcc-p2{fill:var(--pcc-p2)}.pc-chart .pcc-b{fill:var(--pcc-b)}.pc-chart .pcc-up{fill:var(--pcc-up)}.pc-chart .pcc-dn{fill:var(--pcc-dn);opacity:.55}.pc-chart .pcc-neg{opacity:.85}' +
		'.pc-chart .pcc-ln{stroke:var(--pcc-mut);stroke-width:1.2;stroke-dasharray:3 3;fill:none}.pc-chart .pcc-avl{stroke:var(--pcc-av);stroke-width:2;stroke-dasharray:4 3;fill:none}.pc-chart .pcc-av{fill:var(--pcc-av)}' +
		'.pc-chart .pcc-up-t{fill:var(--pcc-up)}.pc-chart .pcc-dn-t{fill:var(--pcc-dn)}.pc-chart .pcc-rt{fill:none;stroke:var(--pcc-tr);stroke-width:9}.pc-chart .pcc-ra{fill:none;stroke:var(--pcc-p);stroke-width:9}.pc-chart .pcc-ro{fill:none;stroke:var(--pcc-p2);stroke-width:5;stroke-linecap:round}.pc-chart .pcc-rot{fill:none;stroke:var(--pcc-tr);stroke-width:5;opacity:.7}' +
		'.pc-chart .pcc-lap{stroke:var(--pcc-hf);stroke-width:2;opacity:.85}.pc-chart .pcc-lapt{font-size:10.5px}' +
		'.pc-chart .pcc-sq{fill:var(--pcc-tr);stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-dv{stroke:var(--pcc-trs);stroke-width:1}.pc-chart .pcc-mark{stroke:var(--pcc-tx);stroke-width:1.5}' +
		'html body.dark-mode .pc-chart{--pcc-tr:#33404e;--pcc-trs:#56687a;--pcc-p:#5aa9f0;--pcc-p2:#9ccbf6;--pcc-b:#8798ab;--pcc-up:#4fc77f;--pcc-dn:#f07a74;--pcc-tx:#e8eef4;--pcc-mut:#b2bfcc;--pcc-hf:#16202a;--pcc-av:#b99bf2;background:rgba(0,0,0,0.22)}' +
		'.pc-chartbtn-ico{display:inline-block;width:1em;height:0.9em;margin-right:0.25em;vertical-align:-0.05em}';
	var chartCss = false;

	var ok = function (v) { return typeof v === 'number' && isFinite(v); };
	function niceMax(m) {
		if (!(m > 0)) return 1;
		m *= 1.08; var p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p;
		return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
	}
	var stepFor = function (scale) { return Math.pow(10, Math.round(Math.log10(scale / 100))); };
	var snap = function (v, s) { return Math.round(v / s) * s; };
	var pctStep = function (p) { return Math.abs(p) < 10 ? 0.1 : 1; };
	var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

	/* what to draw for calculation n (1-10, the main calculator's numbering) with inputs v = [A, B, C]; null = nothing.
	   Part-of-a-whole specs (1, 2, 3, 7, 8) have setPart / setWhole / setPct; change specs (4, 5, 9, 10) set0 / set1. Each returns
	   [[input index, value, step], ...] (or null = not allowed). */
	function spec(n, v) {
		var r = spec0(n, v) || signedSpec(n, v);
		if (r && r.kind !== 'mixed') r.raw = rawSet(n, v);
		return r;
	}
	/* 2026-12-06 (/edits): a negative number has no pie, so those calculations get a number line instead: zero marked, a bar per value
	   (left of zero = negative), the result written under it. Draggable: a value dragged across zero switches the chart between this and the bar / pie. */
	function signedSpec(n, v) {
		var A = v[0], B = v[1], neg = function () { for (var i = 0; i < arguments.length; i++) if (arguments[i] < 0) return true; return false; };
		if (!(ok(A) && ok(B)) || !neg(A, B)) return null;
		var P = function (val, pct, h) { return { v: val, pct: pct, h: h }; };
		switch (n) {
			case 1: if (!B) return null; return { kind: 'signed', rows: [P(B, 100, 1), P(A, A / B * 100, 0)] };
			case 2: return { kind: 'signed', rows: [P(B, 100, 1), P(A * B / 100, A, 0)] };
			case 7: return { kind: 'signed', rows: [P(A, 100, 1), P(A * B / 100, B, 0)] };
			case 3: case 8: if (!B) return null; return { kind: 'signed', rows: [P(A / (B / 100), 100, 1), P(A, B, 0)] };
			case 4: case 5: return { kind: 'signed', rows: [P(A, null, 0), P(B, null, 1)], delta: B - A };
			case 9: case 10: var R = n === 9 ? A * (1 + B / 100) : A * (1 - B / 100); if (!ok(R)) return null;
				return { kind: 'signed', rows: [P(A, null, 0), P(R, null, 1)], delta: R - A };
		}
		return null;
	}
	/* setter that also takes negatives, by handle: h 0 = the part / the first value, h 1 = the whole / the second value (2026-12-06) */
	function rawSet(n, v) {
		var A = v[0], B = v[1];
		return function (h, x, st) {
			switch (n) {
				case 1: return h ? (x ? [[1, x, st]] : null) : [[0, x, st]];
				case 2: if (h) return x ? [[1, x, st]] : null; if (!B) return null; var p2 = x / B * 100; return [[0, p2, pctStep(p2)]];
				case 7: if (h) return x ? [[0, x, st]] : null; if (!A) return null; var p7 = x / A * 100; return [[1, p7, pctStep(p7)]];
				case 3: case 8: if (!h) return [[0, x, st]]; if (!x) return null; var p3 = A / x * 100; return [[1, p3, pctStep(p3)]];
				case 4: case 5: return [[h, x, st]];
				case 9: case 10: if (!h) return x ? [[0, x, st]] : null; if (!A) return null;
					var p9 = n === 9 ? (x / A - 1) * 100 : (1 - x / A) * 100; return [[1, p9, pctStep(p9)]];
			}
			return null;
		};
	}
	function spec0(n, v) {
		var A = v[0], B = v[1];
		function part(o) { return (ok(o.part) && ok(o.whole) && ok(o.pct) && o.part >= 0 && o.whole > 0 && o.pct >= 0) ? (o.kind = 'part', o) : null; }
		switch (n) {
			case 1: return part({ part: A, whole: B, pct: A / B * 100,
				setPct: function (p) { return [[0, p / 100 * B, stepFor(B)]]; }, setPart: function (x, s) { return [[0, x, s]]; }, setWhole: function (x, s) { return x > 0 ? [[1, x, s]] : null; } });
			case 2: return part({ part: A * B / 100, whole: B, pct: A,
				setPct: function (p) { return [[0, p, pctStep(p)]]; }, setPart: function (x) { var p = x / B * 100; return [[0, p, pctStep(p)]]; }, setWhole: function (x, s) { return x > 0 ? [[1, x, s]] : null; } });
			case 7: return part({ part: A * B / 100, whole: A, pct: B,
				setPct: function (p) { return [[1, p, pctStep(p)]]; }, setPart: function (x) { var p = x / A * 100; return [[1, p, pctStep(p)]]; }, setWhole: function (x, s) { return x > 0 ? [[0, x, s]] : null; } });
			case 3: case 8: return part({ part: A, whole: A / (B / 100), pct: B, ans: 'whole',
				setPct: function (p) { return p > 0 ? [[1, p, pctStep(p)]] : null; }, setPart: function (x, s) { return [[0, x, s]]; },
				setWhole: function (x) { if (!(x > 0)) return null; var p = A / x * 100; return [[1, p, pctStep(p)]]; } });
			case 4: if (!(ok(A) && ok(B) && A > 0 && B >= 0)) return null;
				return { kind: 'change', a: A, b: B, pct: (B - A) / A * 100, set0: function (x, s) { return x > 0 ? [[0, x, s]] : null; }, set1: function (x, s) { return [[1, x, s]]; } };
			case 9: case 10: if (!(ok(A) && ok(B) && A > 0)) return null;
				var R = n === 9 ? A * (1 + B / 100) : A * (1 - B / 100); if (!(R >= 0)) return null;
				return { kind: 'change', a: A, b: R, pct: n === 9 ? B : -B,
					set0: function (x, s) { return x > 0 ? [[0, x, s]] : null; },
					set1: function (x) { var p = n === 9 ? Math.max(0, (x / A - 1) * 100) : Math.min(100, Math.max(0, (1 - x / A) * 100)); return [[1, p, pctStep(p)]]; } };
			case 5: if (!(ok(A) && ok(B) && A >= 0 && B >= 0 && A + B > 0)) return null;
				return { kind: 'change', diff: true, a: A, b: B, set0: function (x, s) { return [[0, x, s]]; }, set1: function (x, s) { return [[1, x, s]]; } };
			case 11: var X = v[2]; if (!(ok(A) && ok(B) && ok(X)) || A === B) return null;   // X between A (0%) and B (100%); works downwards too (150 -> 120)
				var sg = B > A ? 1 : -1, len = Math.abs(B - A), st = stepFor(Math.max(Math.abs(A), Math.abs(B)));
				return part({ part: sg * (X - A), whole: len, pct: (X - A) / (B - A) * 100, from: A, sg: sg,
					setPct: function (p) { return [[2, A + sg * p / 100 * len, st]]; }, setPart: function (x, s) { return [[2, A + sg * x, s]]; }, setWhole: function (x, s) { return x > 0 ? [[1, A + sg * x, s]] : null; } });
			case 6: var W = ok(A) ? A : 0, C = v[2];
				if (!(ok(B) && ok(C) && C > 0 && W >= 0 && B >= 0)) return null;
				var val = W + B / C; if (val > 12) return null;
				return { kind: 'mixed', w: W, n: B, d: C, val: val, emptyW: !ok(A) };
		}
		return null;
	}

	var arc = function (cx, cy, r, f) {        // ring arc from the top, clockwise, f = 0..1
		if (f >= 0.9999) return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"';
		var a = f * 2 * Math.PI, x = cx + r * Math.sin(a), y = cy - r * Math.cos(a);
		return '<path d="M' + cx + ' ' + (cy - r) + 'A' + r + ' ' + r + ' 0 ' + (f > 0.5 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + '"';
	};
	var handle = function (x, y, k, two) { return '<circle class="pcc-hit" cx="' + x + '" cy="' + y + '" r="16"/><circle class="' + (two ? 'pcc-h2' : 'pcc-h') + '" data-h="' + k + '" cx="' + x + '" cy="' + y + '" r="' + (two ? 6.5 : 8) + '"/>'; };
	var txt = function (x, y, s, cls, anchor, extra) { return '<text x="' + x.toFixed(1) + '" y="' + y + '"' + (cls ? ' class="' + cls + '"' : '') + ' text-anchor="' + (anchor || 'middle') + '"' + (extra || '') + '>' + esc(s) + '</text>'; };
	var MAXLAP = 9, LAPGAP = 6.5;   // up to 1000% drawn as laps round the pie
	var clampX = function (x, W, half) { return Math.max(half, Math.min(W - half, x)); };

	function chart(host, o) {
		if (!HAS_DOM || !root.SVGElement) return null;
		if (!chartCss) { chartCss = true; css('pck-chart-css', CSS_CHART); }
		var T = o.T || DEFAULT.T, DEC = o.dec || '.';
		function lab(v) {
			var a = Math.abs(v), t;
			if (a >= 1e9 || (a > 0 && a < 0.001)) t = v.toExponential(2);
			else if (a >= 0.01) t = String(Math.round(v * 100) / 100);
			else t = String(Number(v.toPrecision(2)));
			return t.replace('.', DEC);
		}
		var pctLab = function (p) { return lab(Math.round(p * 10) / 10) + '%'; };
		// a number written back into an input: rounded to the step, no thousands separators, the page's decimal mark
		function inText(v, s) {
			var d = Math.max(0, Math.min(6, -Math.floor(Math.log10(s) + 1e-9)));
			var t = (Math.round(v / s) * s).toFixed(d);
			if (t.indexOf('.') >= 0) t = t.replace(/0+$/, '').replace(/\.$/, '');
			if (t === '-0') t = '0';
			return t.replace('.', DEC);
		}
		var b = document.createElement('div'); b.className = 'pc-chart'; b.hidden = true;
		b.innerHTML = '<svg class="pcc-ring" viewBox="-3 -3 70 70" data-drag="ring" role="img"></svg><svg class="pcc-bar" data-drag="bar" role="img"></svg>';
		host.appendChild(b);
		var ring = b.firstChild, bar = b.lastChild, cur = null, drag = null;

		function render() {
			var s = cur = o.spec();
			if (!s) { b.hidden = true; ring.innerHTML = bar.innerHTML = ''; return; }
			b.hidden = false;
			if (o.hidden && o.hidden()) return;
			ring.style.display = s.kind === 'part' ? '' : 'none';
			bar.classList.toggle('pcc-tall', s.kind !== 'part');
			/* 2026-12-04: the picture grows with the room it has (k = 1 on a phone or a narrow column, up to o.maxScale() in a wide box,
			   Fill window or the big view), so it never looks lost in a wide calculator; everything inside scales together */
			var bw = b.clientWidth, km = o.maxScale ? +o.maxScale() || 1.5 : 1.5, k = Math.max(1, Math.min(km, bw / 520));
			var f0 = s.kind === 'part' ? s.pct / 100 : 0, laps = f0 > 1 ? Math.min(MAXLAP, Math.ceil(f0 - 1e-9) - 1) : 0;
			var Rv = laps ? Math.max(35, 32.5 + (laps - 1) * LAPGAP + 3.5) : 35, ringPx = s.kind === 'part' ? Math.round(2 * Rv * k) : 0;
			ring.style.width = ring.style.height = ringPx ? ringPx + 'px' : '';
			bar.style.height = Math.round((s.kind === 'part' ? 66 : s.kind === 'signed' ? 82 : 78) * k) + 'px';
			var W = (bar.getBoundingClientRect().width || 0) / k;
			if (W < 60) { W = (bw - (s.kind === 'part' ? ringPx + 16 : 16)) / k; if (W < 60) return; }   // hidden (a collapsed calculation): drawn when it shows
			var h = '';
			if (s.kind === 'part') {
				/* the pie: up to 100% fills the thick ring; the part above 100% is a thinner ring AROUND it (one lap = another 100%),
				   so the label in the middle never sits on it */
				/* 2026-12-04: every further 100% is one more lap, a ring outside the last (up to MAXLAP rings; the picture grows to fit them) */
				var f = s.pct / 100, L = pctLab(s.pct), fs = Math.max(7.5, Math.min(12.5, 34 / (L.length * 0.6)));
				var rh = '<circle class="pcc-rt" cx="32" cy="32" r="24"/>' + (f > 0 ? arc(32, 32, 24, Math.min(1, f)) + ' class="pcc-ra"/>' : '');
				for (var j = 1; j <= laps; j++) {
					var rj = 32.5 + (j - 1) * LAPGAP, fj = j < laps ? 1 : (f0 > MAXLAP + 1 ? 1 : f - j);
					if (j === laps && fj < 1) rh += '<circle class="pcc-rot" cx="32" cy="32" r="' + rj + '"/>';
					rh += fj >= 1 ? '<circle class="pcc-ro pcc-full" cx="32" cy="32" r="' + rj + '"/>' : arc(32, 32, rj, fj) + ' class="pcc-ro"/>';
				}
				ring.setAttribute('viewBox', (32 - Rv) + ' ' + (32 - Rv) + ' ' + (2 * Rv) + ' ' + (2 * Rv));
				rh += txt(32, 32 + fs * 0.36, L, 'pcc-k', 'middle', ' style="font-size:' + fs.toFixed(1) + 'px"');
				ring.innerHTML = rh;
				ring.setAttribute('aria-label', L);
				var sc = drag && drag.scale ? drag.scale : niceMax(Math.max(s.part, s.whole)), x0 = 8, x1 = W - 10, X = function (v) { return x0 + Math.min(1, v / sc) * (x1 - x0); }, y = 27;
				s.sc = sc; s.x0 = x0; s.x1 = x1;
				var xp = X(s.part), xw = X(s.whole);
				h += '<rect class="pcc-tr" x="' + x0 + '" y="' + (y - 8) + '" width="' + Math.max(0, xw - x0).toFixed(1) + '" height="16" rx="3"/>';
				h += '<rect class="pcc-p" x="' + x0 + '" y="' + (y - 6) + '" width="' + Math.max(0, Math.min(xp, xw) - x0).toFixed(1) + '" height="12" rx="2"/>';
				if (xp > xw) h += '<rect class="pcc-p2" x="' + xw.toFixed(1) + '" y="' + (y - 6) + '" width="' + (xp - xw).toFixed(1) + '" height="12" rx="2"/>';
				h += '<line class="pcc-mark" x1="' + xw.toFixed(1) + '" y1="' + (y - 11) + '" x2="' + xw.toFixed(1) + '" y2="' + (y + 10) + '"/>';
				// past 100%: a tick at every further 100% of the whole (200%, 300% ...), so the laps can be counted on the bar too
				if (s.part > s.whole && s.whole > 0) {
					var nt = Math.floor(Math.min(s.part, sc) / s.whole), every = Math.max(1, Math.ceil((nt - 1) / 12));
					for (var m = 2; m <= nt; m += every) {
						var xm = X(m * s.whole); if (xm - xw < 14) continue;
						h += '<line class="pcc-lap" x1="' + xm.toFixed(1) + '" y1="' + (y - 6) + '" x2="' + xm.toFixed(1) + '" y2="' + (y + 6) + '"/>';
						if ((xm - xw) / (m - 1) >= 34 && Math.abs(xm - xp) > 22) h += txt(xm, y + 21, m * 100 + '%', 'pcc-m pcc-lapt');
					}
				}
				// calculation 11 starts at A, not at 0: the labels show the real numbers and where 0% is
				var real = function (d) { return s.from == null ? d : +(s.from + s.sg * d).toPrecision(12); };
				h += txt(clampX(xp, W, 22), y - 14, lab(real(s.part)), 'pcc-k');
				if (s.from != null && xw > 120) h += txt(x0, y + 36, lab(s.from) + ' = 0%', 'pcc-m', 'start');
				h += txt(clampX(xw, W, 34), y + 36, lab(real(s.whole)) + ' = 100%', 'pcc-m');
				// two handles: the part on the bar, the whole (100%) under its mark
				h += handle(xw.toFixed(1), y + 17, 1, true) + handle(xp.toFixed(1), y, 0);
				s.hp = [[xp, y], [xw, y + 17]];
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
				s.hp = [[xa, y0], [xb, y1]];
				bar.setAttribute('aria-label', lab(s.a) + ' → ' + lab(s.b));
			} else if (s.kind === 'signed') {
				var mn = 0, mx = 0; s.rows.forEach(function (r) { mn = Math.min(mn, r.v); mx = Math.max(mx, r.v); });
				var lo = mn < 0 ? -niceMax(-mn) : 0, hi = mx > 0 ? niceMax(mx) : 0, g0 = 10, g1 = W - 10;
				if (drag && drag.lo != null) { lo = Math.min(lo, drag.lo); hi = Math.max(hi, drag.hi); }
				s.lo = lo; s.hi = hi; s.x0 = g0; s.x1 = g1; s.hp = [];
				var Xs = function (val) { return g0 + (val - lo) / (hi - lo) * (g1 - g0); }, xz = Xs(0);
				s.rows.forEach(function (r, i) {
					var yy = 14 + i * 28, xv = Xs(r.v), l = Math.min(xz, xv), wd = Math.abs(xv - xz);
					h += '<rect class="' + (r.v < 0 ? 'pcc-dn pcc-neg' : i ? 'pcc-p' : 'pcc-b') + '" x="' + l.toFixed(1) + '" y="' + (yy - 7) + '" width="' + Math.max(0.5, wd).toFixed(1) + '" height="14" rx="2"/>';
					var t = lab(r.v) + (r.pct != null ? ' = ' + pctLab(r.pct) : ''), room = r.v < 0 ? l - g0 : g1 - (l + wd), est = t.length * 6.6 + 8;
					s.hp[r.h] = [xv, yy];
					if (room >= est + 10) h += txt(r.v < 0 ? l - 14 : l + wd + 14, yy + 4, t, 'pcc-k', r.v < 0 ? 'end' : 'start');
					else h += txt(r.v < 0 ? xz + 5 : xz - 5, yy + 4, t, 'pcc-k', r.v < 0 ? 'start' : 'end');
				});
				h += '<line class="pcc-ln" x1="' + xz.toFixed(1) + '" y1="2" x2="' + xz.toFixed(1) + '" y2="52"/>';
				h += txt(xz, 64, '0', 'pcc-m');
				s.rows.forEach(function (r) { h += handle(s.hp[r.h][0].toFixed(1), s.hp[r.h][1], r.h); });
				if (lo < 0 && xz - g0 > 30) h += txt(g0, 64, lab(lo), 'pcc-m', 'start');
				if (hi > 0 && g1 - xz > 30) h += txt(g1, 64, lab(hi), 'pcc-m', 'end');
				if (s.delta != null) {
					var dd = s.delta, sg = dd > 0 ? '+' : dd < 0 ? '−' : '±';
					h += txt(W / 2, 77, 'Δ ' + sg + lab(Math.abs(dd)), 'pcc-k ' + (dd > 0 ? 'pcc-up-t' : dd < 0 ? 'pcc-dn-t' : ''));
				}
				bar.setAttribute('aria-label', s.rows.map(function (r) { return lab(r.v) + (r.pct != null ? ' = ' + pctLab(r.pct) : ''); }).join(', '));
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
			bar.setAttribute('viewBox', '0 0 ' + Math.round(W) + ' ' + (s.kind === 'part' ? 66 : s.kind === 'signed' ? 82 : 78));
			var act = drag && drag.h != null ? bar.querySelector('[data-h="' + drag.h + '"]') : null; if (act) act.classList.add('is-act');
			bar.title = ring.title = T('Drag to change');
		}

		function hv(c, h) {   // the value handle h stands for now
			if (c.kind === 'signed') { for (var i = 0; i < c.rows.length; i++) if (c.rows[i].h === h) return c.rows[i].v; return 0; }
			if (c.kind === 'part') return h ? c.whole : c.part;
			return h ? c.b : c.a;
		}
		function write(list) {
			if (!list) return;
			o.write(list.filter(function (c) { return c && isFinite(c[1]); }).map(function (c) { return [c[0], inText(c[1], c[2])]; }));
		}

		// dragging: mouse / pen act at once; on touch the bar waits for a sideways move, so a page scroll that starts on a chart changes nothing
		function down(e) {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			var svg = e.currentTarget, s = cur; if (!s) return;
			var isRing = svg === ring, touch = e.pointerType === 'touch', started = !touch || isRing;
			var r0 = svg.getBoundingClientRect(), vb = svg.viewBox && svg.viewBox.baseVal;
			var kx = vb && vb.width && r0.width ? vb.width / r0.width : 1, ky = vb && vb.height && r0.height ? vb.height / r0.height : 1;
			var hIdx = 0;
			if (!isRing && s.hp) {
				var px = (e.clientX - r0.left) * kx, py = (e.clientY - r0.top) * ky;
				if (s.kind === 'signed') {
					hIdx = Math.hypot(px - s.hp[0][0], (py - s.hp[0][1]) * 1.5) <= Math.hypot(px - s.hp[1][0], (py - s.hp[1][1]) * 1.5) ? 0 : 1;
				} else if (s.kind === 'change') {
					hIdx = py < 28 ? 0 : 1;
					if (py >= 22 && py <= 34) hIdx = Math.abs(px - s.hp[0][0]) < Math.abs(px - s.hp[1][0]) ? 0 : 1;
				} else {   // part: the whole's handle sits under the bar; a press near it (or below the bar) takes it
					var dw = Math.hypot(px - s.hp[1][0], py - s.hp[1][1]), dp = Math.hypot(px - s.hp[0][0], py - s.hp[0][1]);
					hIdx = (py > s.hp[0][1] + 9 || (dw < 14 && dw < dp)) ? 1 : 0;
				}
			}
			var d = drag = { scale: s.sc, N: s.N, h: isRing ? null : hIdx }, sx = e.clientX, sy = e.clientY, pid = e.pointerId;
			function apply(ev) {
				var c = cur; if (!c) return;
				if (isRing) {
					var cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2, ang = Math.atan2(ev.clientX - cx, cy - ev.clientY);
					if (ang < 0) ang += 2 * Math.PI;
					if (Math.hypot(ev.clientX - cx, ev.clientY - cy) < r0.width * 0.18) return;   // the middle of the ring has no direction
					/* 2026-12-04: keep turning past the top for 200%, 300% ... (the nearest lap to where it was); back past 0% stops at 0% */
					var a = ang / (2 * Math.PI) * 100, prev = d.lastP == null ? c.pct : d.lastP;
					var p = a + 100 * Math.round((prev - a) / 100);
					p = Math.max(0, Math.min(100 * (MAXLAP + 1), p));
					d.lastP = p;
					p = snap(p, p < 10 ? 0.5 : 1);
					write(c.setPct(p)); return;
				}
				var x = (ev.clientX - r0.left) * kx;
				if (c.kind === 'mixed') {
					var u = (x - c.x0) / (c.sz + c.gap), i = Math.floor(u), fr = Math.min(1, ((x - c.x0) - i * (c.sz + c.gap)) / c.sz);
					var v = Math.max(0, Math.min(d.N, i + Math.max(0, fr)));
					if (v > d.N - 0.15 && d.N < 12) { d.N++; }
					var w = Math.floor(v), nn = Math.round((v - w) * c.d); if (nn >= c.d) { w++; nn = 0; }
					var ch = [[1, nn, 1]]; if (!(c.emptyW && w === 0)) ch.unshift([0, w, 1]);
					write(ch); return;
				}
				/* 2026-12-06: values may go below zero. The bar / pie charts follow the pointer as before (left of zero = negative); once the
				   chart has become the number line (or started as one) the value moves by how far the pointer moves, so nothing jumps when the
				   chart changes type under the finger, whichever way it goes */
				var val, st;
				if (c.kind === 'signed' || d.rel) {
					if (c.kind === 'signed' && d.lo == null) { d.lo = c.lo; d.hi = c.hi; }
					var span = c.kind === 'signed' ? (d.hi - d.lo) : d.scale;
					if (!d.rel) { d.rel = true; d.raw = hv(c, d.h); d.px = x; }
					d.raw += (x - d.px) * span / (c.x1 - c.x0); d.px = x;
					if (c.kind === 'signed') { if (d.raw > d.hi * 0.97) d.hi = niceMax(Math.abs(d.raw)); if (d.raw < d.lo * 0.97) d.lo = -niceMax(Math.abs(d.raw)); if (!d.scale || d.scale < Math.max(-d.lo, d.hi)) d.scale = Math.max(-d.lo, d.hi); }
					else if (d.raw > d.scale * 0.97) d.scale *= 1.03;
					st = stepFor(Math.max(Math.abs(d.lo || 0), Math.abs(d.hi || 0), d.scale || 0) || 1); val = snap(d.raw, st);
				} else {
					var t = (x - c.x0) / (c.x1 - c.x0);
					if (t > 0.97) { d.scale *= 1.03; }   // dragging past the end grows the scale
					st = stepFor(d.scale); val = snap((t < -0.02 ? Math.max(-1, t) : Math.max(0, t)) * d.scale, st);
				}
				if (c.kind === 'signed' || val < 0) { if (c.raw) write(c.raw(d.h, val, st)); }
				else if (c.kind === 'part') write((d.h === 1 ? c.setWhole : c.setPart)(val, st));
				else write((d.h === 0 ? c.set0 : c.set1)(val, st));
			}
			function move(ev) {
				if (ev.pointerId !== pid) return;
				if (!started) { if (Math.abs(ev.clientX - sx) < 7 || Math.abs(ev.clientX - sx) < Math.abs(ev.clientY - sy)) return; started = true; b.classList.add('is-drag'); }
				ev.preventDefault(); apply(ev);
			}
			function end(ev) {
				if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
				window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', end, true); window.removeEventListener('pointercancel', end, true);
				b.classList.remove('is-drag'); drag = null; render();
			}
			window.addEventListener('pointermove', move, { capture: true, passive: false });
			window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
			if (started) { e.preventDefault(); b.classList.add('is-drag'); apply(e); }
		}
		ring.addEventListener('pointerdown', down); bar.addEventListener('pointerdown', down);

		if (root.ResizeObserver) {
			new ResizeObserver(function (list) {
				list.forEach(function (en) { if (!drag && en.contentRect.width > 0 && Math.abs((b.__w || 0) - en.contentRect.width) > 0.5) { b.__w = en.contentRect.width; render(); } });
			}).observe(b);
		} else window.addEventListener('resize', function () { clearTimeout(b.__t); b.__t = setTimeout(render, 150); });
		return { render: render, el: b, dragging: function () { return !!drag; } };
	}

	root.PCKit = { evalExpr: evalExpr, isExpr: isExpr, mixed: mixed, smart: smart, refresh: refresh, fit: fit, step: stepBy, solve: solve, chart: chart, spec: spec, niceMax: niceMax };
	if (typeof module !== 'undefined' && module.exports) module.exports = root.PCKit;
})(typeof window !== 'undefined' ? window : this);
