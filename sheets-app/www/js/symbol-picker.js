/* MES symbol picker (2026-12-28): the symbols of mes.fm/symbols in a small window inside an editor (/notes, /docx, /text, /excel).
 *   var P = MESSymbols.attach({ root, button, area, fallback(ch), before(el), toast });   P.open(btn), P.close(), P.toggle(btn), P.isOpen(), P.busy()
 *   root     = the element that fills the window / screen; the window is put inside it
 *   area     = a click in here, beside the text being typed in, forgets that text (then fallback says where a symbol goes)
 *   fallback = called when no text was being typed in; before = called with the text box right before a symbol goes in
 * A symbol goes in at the cursor and the window stays open. Recently used ones are shared with /symbols (localStorage).
 * The list between the marks is made by: node tool_apps_src/symbol-picker/sync.js (edit it in mes.fm/symbols/js/symbols.js).
 * Tests: node tool_apps_src/symbol-picker-tests.js */
(function (root) {
	"use strict";
	/* SYMBOLS:START */
	var DATA = [
		["Greek Letters (Lowercase)", [["α","alpha","","\\alpha"],["β","beta","","\\beta"],["γ","gamma","","\\gamma"],["δ","delta","","\\delta"],["ε","epsilon","","\\epsilon"],["ζ","zeta","","\\zeta"],["η","eta","","\\eta"],["θ","theta","","\\theta"],["ι","iota","","\\iota"],["κ","kappa","","\\kappa"],["λ","lambda","","\\lambda"],["μ","mu","","\\mu"],["ν","nu","","\\nu"],["ξ","xi","","\\xi"],["ο","omicron","","o"],["π","pi","","\\pi"],["ρ","rho","","\\rho"],["σ","sigma","","\\sigma"],["τ","tau","","\\tau"],["υ","upsilon","","\\upsilon"],["φ","phi","","\\phi"],["ϕ","phi (variant)","varphi","\\varphi"],["χ","chi","","\\chi"],["ψ","psi","","\\psi"],["ω","omega","","\\omega"]]],
		["Greek Letters (Uppercase)", [["Γ","Gamma","","\\Gamma"],["Δ","Delta","","\\Delta"],["Θ","Theta","","\\Theta"],["Λ","Lambda","","\\Lambda"],["Ξ","Xi","","\\Xi"],["Π","Pi","","\\Pi"],["Σ","Sigma","","\\Sigma"],["Φ","Phi","","\\Phi"],["Ψ","Psi","","\\Psi"],["Ω","Omega","","\\Omega"]]],
		["Math Operators & Relations", [["±","plus-minus","","\\pm"],["∓","minus-plus","","\\mp"],["−","minus sign","subtract subtraction negative","-"],["×","times","multiply cross","\\times"],["÷","divide","division","\\div"],["·","middle dot","multiply dot product","\\cdot"],["≈","approximately equal","almost equal tilde","\\approx"],["≠","not equal","unequal","\\neq"],["≤","less than or equal","","\\leq"],["≥","greater than or equal","","\\geq"],["≪","much less than","","\\ll"],["≫","much greater than","","\\gg"],["∞","infinity","","\\infty"],["√","square root","radical","\\sqrt{}"],["∛","cube root","","\\sqrt[3]{}"],["∜","fourth root","","\\sqrt[4]{}"],["∫","integral","","\\int"],["∬","double integral","","\\iint"],["∮","contour integral","","\\oint"],["∑","summation","sigma sum","\\sum"],["∏","product","capital pi","\\prod"],["∂","partial derivative","","\\partial"],["∇","nabla","del gradient","\\nabla"],["∴","therefore","","\\therefore"],["∵","because","","\\because"],["∝","proportional to","","\\propto"],["≡","identical to","equivalent","\\equiv"],["≅","congruent to","","\\cong"],["∅","empty set","null set","\\emptyset"],["⊥","perpendicular","","\\perp"],["∥","parallel","","\\parallel"],["⌊","floor left","floor function greatest integer round down","\\lfloor"],["⌋","floor right","floor function greatest integer round down","\\rfloor"],["⌈","ceiling left","ceiling function least integer round up","\\lceil"],["⌉","ceiling right","ceiling function least integer round up","\\rceil"],["⌊x⌋","floor of x","floor function greatest integer round down","\\lfloor x \\rfloor"],["⌈x⌉","ceiling of x","ceiling function least integer round up","\\lceil x \\rceil"],["⟦","white square bracket left","floor function double bracket greatest integer","\\llbracket"],["⟧","white square bracket right","floor function double bracket greatest integer","\\rrbracket"],["∠","angle","","\\angle"],["′","prime","","'"],["″","double prime","","''"]]],
		["Superscript", [["⁰","superscript 0","","^0"],["¹","superscript 1","","^1"],["²","superscript 2","squared","^2"],["³","superscript 3","cubed","^3"],["⁴","superscript 4","","^4"],["⁵","superscript 5","","^5"],["⁶","superscript 6","","^6"],["⁷","superscript 7","","^7"],["⁸","superscript 8","","^8"],["⁹","superscript 9","","^9"],["ⁿ","superscript n","","^n"],["ⁱ","superscript i","","^i"],["⁺","superscript plus","","^+"],["⁻","superscript minus","","^-"],["⁽","superscript (","","^("],["⁾","superscript )","","^)"]]],
		["Subscript", [["₀","subscript 0","","_0"],["₁","subscript 1","","_1"],["₂","subscript 2","","_2"],["₃","subscript 3","","_3"],["₄","subscript 4","","_4"],["₅","subscript 5","","_5"],["₆","subscript 6","","_6"],["₇","subscript 7","","_7"],["₈","subscript 8","","_8"],["₉","subscript 9","","_9"],["ₐ","subscript a","","_a"],["ᵢ","subscript i","","_i"],["ⱼ","subscript j","","_j"],["ₖ","subscript k","","_k"],["ₗ","subscript l","","_l"],["ₘ","subscript m","","_m"],["ₙ","subscript n","","_n"],["ₓ","subscript x","","_x"],["₊","subscript plus","","_+"],["₋","subscript minus","","_-"],["₍","subscript (","","_("],["₎","subscript )","","_)"]]],
		["Fractions", [["½","one half","","\\frac{1}{2}"],["⅓","one third","","\\frac{1}{3}"],["⅔","two thirds","","\\frac{2}{3}"],["¼","one quarter","","\\frac{1}{4}"],["¾","three quarters","","\\frac{3}{4}"],["⅕","one fifth","","\\frac{1}{5}"],["⅖","two fifths","","\\frac{2}{5}"],["⅗","three fifths","","\\frac{3}{5}"],["⅘","four fifths","","\\frac{4}{5}"],["⅙","one sixth","","\\frac{1}{6}"],["⅚","five sixths","","\\frac{5}{6}"],["⅛","one eighth","","\\frac{1}{8}"],["⅜","three eighths","","\\frac{3}{8}"],["⅝","five eighths","","\\frac{5}{8}"],["⅞","seven eighths","","\\frac{7}{8}"]]],
		["Arrows", [["→","right arrow","","\\rightarrow"],["←","left arrow","","\\leftarrow"],["↑","up arrow","","\\uparrow"],["↓","down arrow","","\\downarrow"],["↔","left-right arrow","","\\leftrightarrow"],["↕","up-down arrow","","\\updownarrow"],["⇒","implies","right double arrow","\\Rightarrow"],["⇐","implied by","left double arrow","\\Leftarrow"],["⇔","if and only if","iff double arrow","\\Leftrightarrow"],["↦","maps to","","\\mapsto"],["↗","up-right arrow","north east diagonal increasing","\\nearrow"],["↘","down-right arrow","south east diagonal decreasing","\\searrow"],["↙","down-left arrow","south west diagonal","\\swarrow"],["↖","up-left arrow","north west diagonal","\\nwarrow"]]],
		["Sets & Logic", [["ℝ","real numbers","R reals blackboard bold double struck set","\\mathbb{R}"],["ℕ","natural numbers","N naturals blackboard bold double struck set","\\mathbb{N}"],["ℤ","integers","Z blackboard bold double struck set","\\mathbb{Z}"],["ℚ","rational numbers","Q rationals blackboard bold double struck set","\\mathbb{Q}"],["ℂ","complex numbers","C blackboard bold double struck set","\\mathbb{C}"],["ℙ","prime numbers","P primes probability blackboard bold double struck","\\mathbb{P}"],["ℍ","quaternions","H blackboard bold double struck","\\mathbb{H}"],["∈","element of","belongs to","\\in"],["∉","not an element of","","\\notin"],["∋","contains as member","","\\ni"],["⊂","subset of","C contained in proper subset inclusion set theory","\\subset"],["⊆","subset of or equal to","C contained in subset inclusion set theory","\\subseteq"],["⊃","superset of","backwards C contains reverse inclusion set theory","\\supset"],["⊇","superset of or equal to","backwards C contains set theory","\\supseteq"],["∪","union","","\\cup"],["∩","intersection","","\\cap"],["∀","for all","universal quantifier","\\forall"],["∃","there exists","existential quantifier","\\exists"],["∄","does not exist","","\\nexists"],["¬","logical not","","\\neg"],["∧","logical and","","\\land"],["∨","logical or","","\\lor"],["⊕","xor","direct sum","\\oplus"],["ℵ","aleph","","\\aleph"]]],
		["Degrees & Units", [["°","degree","","^\\circ"],["℃","degrees Celsius","centigrade"],["℉","degrees Fahrenheit"],["µ","micro sign","micron"],["ℓ","liter sign","litre script small l ell","\\ell"],["Ω","ohm sign","","\\Omega"],["‰","per mille","per thousand"]]],
		["Metals & Alchemy", [["☉","gold (Sun)","sun metal alchemy planet circled dot","\\odot"],["☽","silver (Moon)","moon crescent first quarter metal alchemy"],["♂","iron (Mars)","mars male metal alchemy steel"],["♀","copper (Venus)","venus female metal alchemy"],["☿","mercury (quicksilver)","mercury planet metal alchemy"],["♃","tin (Jupiter)","jupiter metal alchemy"],["♄","lead (Saturn)","saturn metal alchemy"],["♁","antimony (Earth)","earth globus cruciger metal alchemy"],["🜚","alchemical gold","metal alchemy"],["🜛","alchemical silver","metal alchemy"],["🜜","iron ore","metal alchemy steel"],["🜠","copper ore","metal alchemy"],["🜩","tin ore","metal alchemy"],["🜪","lead ore","metal alchemy"],["🜫","antimony ore","metal alchemy"],["🜾","bismuth ore","metal alchemy"],["🜺","arsenic","alchemy element"],["🜍","sulfur","sulphur brimstone alchemy element"],["🜔","salt","alchemy"],["🜓","cinnabar","mercury ore alchemy"],["🜨","verdigris","copper patina alchemy"],["🜖","vitriol","sulfuric acid alchemy"],["🜅","aquafortis","nitric acid alchemy"],["🜆","aqua regia","acid gold dissolve alchemy"],["🜂","fire (element)","alchemy classical element triangle"],["🜄","water (element)","alchemy classical element triangle"],["🜁","air (element)","alchemy classical element triangle"],["🜃","earth (element)","alchemy classical element triangle"],["🜀","quintessence","aether ether fifth element alchemy"]]],
		["Calculator & Keyboard Keys", [["🖩","pocket calculator (Windows / Android fonts only)","calculator calc"],["⌫","backspace / delete","erase key keyboard"],["⏎","return / enter","enter key keyboard"],["⇧","shift","key keyboard"],["⇥","tab","key keyboard"],["⌘","command (Mac)","cmd key keyboard apple"],["⌥","option / alt (Mac)","key keyboard apple"],["⌃","control (Mac)","ctrl key keyboard apple"],["⎋","escape","esc key keyboard"],["␣","space","spacebar key keyboard blank"]]],
		["Currency", [["$","dollar","","\\$"],["€","euro"],["£","pound sterling"],["¥","yen / yuan"],["¢","cent"],["₹","rupee"],["₩","won"],["₽","ruble"],["₿","bitcoin"],["₴","hryvnia"]]],
		["Punctuation & Misc", [["©","copyright","","\\copyright"],["®","registered trademark"],["™","trademark"],["§","section sign","","\\S"],["¶","pilcrow","paragraph sign","\\P"],["†","dagger","","\\dagger"],["‡","double dagger","","\\ddagger"],["•","bullet point"],["✓","check mark","tick correct done checkmark","\\checkmark"],["✗","ballot x","cross wrong incorrect x mark"],["☑","ballot box with check","checkbox ticked done"],["☐","ballot box","empty checkbox unchecked"],["…","ellipsis","dot dot dot","\\ldots"],["—","em dash"],["–","en dash"],["‘","left single quote"],["’","right single quote"],["“","left double quote"],["”","right double quote"]]]
	];
	/* SYMBOLS:END */
	var KEY = "mes-symbols-recent-v1", MAX = 24, COMMON = Array.from("≥≤≠≈±×÷·√∞°πθΔ→½²³");
	var SHORT = [["Greek Letters (Lowercase)", "Greek, small"], ["Greek Letters (Uppercase)", "Greek, capital"], ["Math Operators & Relations", "Math"], ["Calculator & Keyboard Keys", "Keys"]];
	/* what people type for a symbol on a keyboard */
	var TYPED = { ">=": "≥", "=>": "⇒≥", "<=": "≤⇐", "=<": "≤", "!=": "≠", "/=": "≠", "<>": "≠", "~=": "≈≅", "~": "≈≅", "==": "≡", "+-": "±", "+/-": "±", "-+": "∓", "*": "×·", "/": "÷", "->": "→", "<-": "←", "<->": "↔", "<=>": "⇔", ">>": "≫", "<<": "≪", "...": "…", "--": "–—", "-": "−–—", "(c)": "©", "(r)": "®", "tm": "™", "oo": "∞", "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "^2": "²", "^3": "³" };

	var ALL = [], BY = {};
	DATA.forEach(function (g) { g[1].forEach(function (x) { if (!BY[x[0]]) { BY[x[0]] = { c: x[0], n: x[1], k: x[2] || "", l: x[3] || "", g: g[0] }; ALL.push(BY[x[0]]); } }); });
	/* best first: the symbol itself, what is typed for it, a name that starts so, a word that starts so, anywhere */
	function find(q) {
		q = String(q || "").trim(); if (!q) return []; var raw = q, low = q.toLowerCase(), t = TYPED[low] || "", words = low.replace(/^\\/, "").split(/\s+/);
		return ALL.map(function (s, i) {
			var n = s.n.toLowerCase(), l = s.l.replace(/^\\/, ""), hay = (n + " " + s.k + " " + l + " " + s.g).toLowerCase(), r = 9, at = t.indexOf(s.c);
			if (s.c === raw) r = 0; else if (at >= 0) r = 1 + at / 10; else if (l && l === raw.replace(/^\\/, "") || s.n === raw) r = 2; else if (n === low) r = 3; else if (n.indexOf(low) === 0) r = 4;
			else if (words.every(function (w) { return w && (" " + hay).indexOf(" " + w) >= 0; })) r = 5; else if (words.every(function (w) { return w && hay.indexOf(w) >= 0; })) r = 6;
			return { s: s, r: r, i: i };
		}).filter(function (x) { return x.r < 9; }).sort(function (a, b) { return a.r - b.r || a.i - b.i; }).map(function (x) { return x.s; });
	}
	function recent() { try { var l = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(l) ? l.filter(function (c) { return BY[c]; }).slice(0, MAX) : []; } catch (e) { return []; } }
	function used(c) { var l = recent().filter(function (x) { return x !== c; }); l.unshift(c); try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); } catch (e) { /* private window */ } }

	var CSS = ".mes-sy{--sy-bg:#fff;--sy-ink:#1f2328;--sy-dim:#57606a;--sy-line:#d0d7de;--sy-tile:#f3f5f8;--sy-acc:#1f5fbf;position:fixed;z-index:2000;display:flex;flex-direction:column;width:23em;max-width:calc(100vw - 12px);max-height:min(27em,calc(100vh - 16px));box-sizing:border-box;background:var(--sy-bg);color:var(--sy-ink);border:1px solid var(--sy-line);border-radius:10px;box-shadow:0 12px 34px rgba(0,0,0,.3);font:14px/1.35 system-ui,-apple-system,'Segoe UI',sans-serif;text-align:left}"
		+ "body.dark-mode .mes-sy{--sy-bg:#22272e;--sy-ink:#e6edf3;--sy-dim:#a9b4c0;--sy-line:#444c56;--sy-tile:#2f3640;--sy-acc:#8ab8ff}"
		+ ".mes-sy[hidden]{display:none!important}.mes-sy *{box-sizing:border-box}"
		+ ".mes-sy .mes-sy-h{display:flex;align-items:center;gap:6px;padding:7px 7px 5px 11px;cursor:move;touch-action:none;color:var(--sy-ink);font-weight:600}.mes-sy .mes-sy-h span{flex:1;color:inherit}"
		+ ".mes-sy button{font:inherit;color:var(--sy-ink);background:none;border:1px solid transparent;border-radius:6px;cursor:pointer;margin:0;padding:0;min-width:0;box-shadow:none;text-transform:none;letter-spacing:0}"
		+ ".mes-sy .mes-sy-x{width:30px;height:30px}.mes-sy button:hover{border-color:var(--sy-acc)}.mes-sy button:focus-visible,.mes-sy input:focus-visible{outline:2px solid var(--sy-acc);outline-offset:1px}"
		+ ".mes-sy .mes-sy-q{margin:0 9px 6px;padding:6px 9px;width:auto;height:auto;font:inherit;font-size:16px;color:var(--sy-ink);background:var(--sy-tile);border:1px solid var(--sy-line);border-radius:7px}.mes-sy .mes-sy-q::placeholder{color:var(--sy-dim);opacity:1}"
		+ ".mes-sy .mes-sy-t{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));flex:none;gap:1px;padding:0 7px 5px;border-bottom:1px solid var(--sy-line)}.mes-sy .mes-sy-t button{height:28px;font-size:15px;white-space:nowrap;color:var(--sy-dim)}"
		+ ".mes-sy .mes-sy-b{overflow:auto;overscroll-behavior:contain;padding:2px 9px 9px;min-height:0;position:relative}"
		+ ".mes-sy .mes-sy-g{font-size:12px;font-weight:600;color:var(--sy-dim);margin:8px 0 4px}.mes-sy .mes-sy-r{display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:4px}"
		+ ".mes-sy .mes-sy-r button{height:36px;font-size:19px;line-height:1;background:var(--sy-tile);white-space:nowrap}.mes-sy .mes-sy-r button.is-long{font-size:14px}.mes-sy .mes-sy-r button:active{background:var(--sy-acc);color:var(--sy-bg)}"
		+ ".mes-sy .mes-sy-n{padding:5px 11px;border-top:1px solid var(--sy-line);font-size:12px;color:var(--sy-dim);min-height:27px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
		+ ".mes-sy.is-sheet{width:100vw;max-width:100vw;border-radius:12px 12px 0 0;border-width:1px 0 0}.mes-sy.is-sheet .mes-sy-h{cursor:default}.mes-sy.is-sheet .mes-sy-r{grid-template-columns:repeat(auto-fill,minmax(42px,1fr))}.mes-sy.is-sheet .mes-sy-r button{height:42px}.mes-sy.is-sheet .mes-sy-t{grid-template-columns:repeat(14,minmax(38px,1fr));overflow-x:auto;scrollbar-width:none}.mes-sy.is-sheet .mes-sy-t::-webkit-scrollbar{display:none}.mes-sy.is-sheet .mes-sy-t button{height:34px}.mes-sy.is-sheet .mes-sy-n{display:none}@media print{.mes-sy{display:none!important}}";
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
	function tile(s) { return '<button type="button" data-sy="' + esc(s.c) + '" title="' + esc(s.n) + '" aria-label="' + esc(s.n) + '"' + (Array.from(s.c).length > 1 ? ' class="is-long"' : "") + ">" + esc(s.c) + "</button>"; }
	function group(name, list, id) { return '<div class="mes-sy-g"' + (id ? ' data-syg="' + id + '"' : "") + ">" + esc(name) + '</div><div class="mes-sy-r">' + list.map(tile).join("") + "</div>"; }
	function shortName(n) { for (var i = 0; i < SHORT.length; i++) if (SHORT[i][0] === n) return SHORT[i][1]; return n; }
	function editable(el) { if (!el || el.disabled || el.readOnly) return false; return el.isContentEditable || el.nodeName === "TEXTAREA" || el.nodeName === "INPUT" && /^(text|search|)$/.test(el.type || ""); }

	function attach(o) {
		var host = o.root, box = null, qIn, body, note, opener = null, last = null, moved = null, stale = false, HINT = "Click a symbol: it goes in where you are typing.";
		/* the text being typed in, and its cursor, also after the search box took the keyboard */
		function mine(el) { return !!(box && box.contains(el)); }
		function edOf(n) { n = n && (n.nodeType === 1 ? n : n.parentNode); if (!n || !n.isContentEditable) return null; while (n.parentNode && n.parentNode.isContentEditable) n = n.parentNode; return n; }
		function look() {
			var a = document.activeElement; if (!a || mine(a) || !host.contains(a)) return;
			var ce = a.isContentEditable ? edOf(a) : null; if (!editable(ce || a)) return;
			var s = getSelection(), r = ce && s.rangeCount && ce.contains(s.getRangeAt(0).startContainer) ? s.getRangeAt(0).cloneRange() : null;
			if (ce && !r && last && last.el === ce) return; last = { el: ce || a, r: r };
		}
		document.addEventListener("selectionchange", look); host.addEventListener("focusin", look); host.addEventListener("input", look);
		document.addEventListener("pointerdown", function (e) { if (last && o.area && o.area.contains(e.target) && !mine(e.target) && !last.el.contains(e.target)) last = null; }, true);
		function target() { if (last && (!last.el.isConnected || !last.el.getClientRects().length)) last = null; return last; }
		function put(c) {
			var t = target();
			if (!t) { if (o.fallback) o.fallback(c); look(); }
			else {
				var had = document.activeElement === t.el; if (!had) t.el.focus({ preventScroll: true });
				if (t.r && !had) { try { var s = getSelection(); s.removeAllRanges(); s.addRange(t.r); } catch (e) { /* the text changed */ } }
				if (o.before) o.before(t.el); type(c); look();
			}
			used(c); stale = true; note.textContent = c + "  " + BY[c].n + (BY[c].l ? "   LaTeX: " + BY[c].l : "");
		}
		function type(c) {
			var el = document.activeElement, ok = false; try { ok = document.execCommand("insertText", false, c); } catch (e) { /* below */ }
			if (!ok && el && el.setRangeText) { el.setRangeText(c, el.selectionStart, el.selectionEnd, "end"); el.dispatchEvent(new Event("input", { bubbles: true })); }
		}
		function recentRow() {
			var l = recent(), el = body.querySelector("[data-syrec]"); if (!el) return; var h = el.offsetHeight, at = body.scrollTop; stale = false;
			el.innerHTML = (l.length ? group("Recently used", l.map(function (c) { return BY[c]; }), "rec") : "") + group("Often used", COMMON.filter(function (c) { return l.indexOf(c) < 0 && BY[c]; }).map(function (c) { return BY[c]; }), "often");
			if (at) body.scrollTop = at + el.offsetHeight - h;
		}
		function draw() {
			var q = qIn.value.trim();
			if (q) { var f = find(q); body.innerHTML = f.length ? group(f.length === 1 ? "1 symbol. Enter puts it in" : f.length + " symbols. Enter puts the first one in", f) : '<div class="mes-sy-g">Nothing found. Try a word like "greater", "arrow" or "root", or type >=</div>'; body.scrollTop = 0; return; }
			body.innerHTML = "<div data-syrec></div>" + DATA.map(function (g, i) { return group(shortName(g[0]), g[1].map(function (x) { return BY[x[0]]; }), "g" + i); }).join(""); recentRow();
		}
		function make() {
			if (!document.getElementById("mes-sy-css")) { var st = document.createElement("style"); st.id = "mes-sy-css"; st.textContent = CSS; document.head.appendChild(st); }
			box = document.createElement("div"); box.className = "mes-sy"; box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Symbols");
			box.innerHTML = '<div class="mes-sy-h"><span>Symbols</span><button type="button" class="mes-sy-x" title="Close (Esc)" aria-label="Close">✕</button></div><input type="search" class="mes-sy-q" placeholder="Search: greater, arrow, pi, >=" aria-label="Search symbols" autocomplete="off" autocapitalize="none" spellcheck="false"><div class="mes-sy-t" role="toolbar" aria-label="Go to a group"></div><div class="mes-sy-b"></div><div class="mes-sy-n" aria-live="polite"></div>';
			host.appendChild(box); qIn = box.querySelector("input"); body = box.querySelector(".mes-sy-b"); note = box.querySelector(".mes-sy-n"); note.textContent = HINT;
			box.querySelector(".mes-sy-t").innerHTML = '<button type="button" data-syt="rec" title="Recently and often used" aria-label="Recently and often used">🕘</button>' + DATA.map(function (g, i) { return '<button type="button" data-syt="g' + i + '" title="' + esc(shortName(g[0])) + '" aria-label="' + esc(shortName(g[0])) + '">' + esc(g[0].indexOf("Superscript") === 0 ? "x²" : g[0].indexOf("Subscript") === 0 ? "x₂" : /^Math/.test(g[0]) ? "≥" : /^Metals/.test(g[0]) ? "☉" : /^Calc/.test(g[0]) ? "⌘" : g[1][0][0]) + "</button>"; }).join("");
			/* the text keeps the keyboard: only the search box takes it */
			box.addEventListener("mousedown", function (e) { if (e.target !== qIn) e.preventDefault(); });
			box.addEventListener("click", function (e) {
				var b = e.target.closest("button"); if (!b) return; if (b.className === "mes-sy-x") { close(true); return; }
				if (b.dataset.sy) { put(b.dataset.sy); return; }
				if (b.dataset.syt) { if (qIn.value) { qIn.value = ""; draw(); } var g = b.dataset.syt === "rec" ? null : body.querySelector('[data-syg="' + b.dataset.syt + '"]'); body.scrollTop = g ? g.offsetTop - 4 : 0; }
			});
			box.addEventListener("mouseover", function (e) { var b = e.target.closest("[data-sy]"); if (b) { var s = BY[b.dataset.sy]; note.textContent = s.c + "  " + s.n + (s.l ? "   LaTeX: " + s.l : ""); } });
			/* the list of used ones is redrawn once the mouse has left: under it the symbols would move away between two clicks */
			box.addEventListener("pointerleave", function (e) { if (stale && e.pointerType === "mouse") recentRow(); });
			qIn.addEventListener("input", draw);
			box.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); close(true); } else if (e.key === "Enter" && e.target === qIn && !e.isComposing) { e.preventDefault(); var f = find(qIn.value)[0]; if (f) { qIn.value = ""; put(f.c); draw(); } } });
			["keyup", "keypress", "paste", "copy", "cut", "beforeinput"].forEach(function (t) { box.addEventListener(t, function (e) { e.stopPropagation(); }); });
			drag(box.querySelector(".mes-sy-h")); draw();
		}
		function drag(h) {
			var d = null; h.addEventListener("pointerdown", function (e) { if (e.target.closest("button") || box.classList.contains("is-sheet")) return; var r = box.getBoundingClientRect(); d = { x: e.clientX - r.left, y: e.clientY - r.top }; try { h.setPointerCapture(e.pointerId); } catch (x) { /* made-up event */ } });
			h.addEventListener("pointermove", function (e) { if (d) { moved = { x: e.clientX - d.x, y: e.clientY - d.y }; place(); } }); ["pointerup", "pointercancel"].forEach(function (t) { h.addEventListener(t, function () { d = null; }); });
		}
		function place() {
			if (!box || box.hidden) return; var v = window.visualViewport, vw = v ? v.width : innerWidth, vh = v ? v.height : innerHeight, vx = v ? v.offsetLeft : 0, vy = v ? v.offsetTop : 0, sheet = vw < 600, st = box.style;
			box.classList.toggle("is-sheet", sheet); st.maxHeight = sheet ? Math.max(170, Math.round(vh * 0.46)) + "px" : Math.min(400, vh - 16) + "px";
			var x, y, w = box.offsetWidth, h = box.offsetHeight;
			if (sheet) { x = vx; y = vy + vh - h; }
			else {
				if (moved) { x = moved.x; y = moved.y; } else { var r = opener && opener.isConnected && opener.getClientRects().length ? opener.getBoundingClientRect() : { left: vw - w - 12, bottom: 60 }; x = r.left; y = r.bottom + 6; }
				x = Math.max(vx + 6, Math.min(vx + vw - w - 6, x)); y = Math.max(vy + 6, Math.min(vy + vh - h - 6, y));
			}
			st.left = x + "px"; st.top = y + "px";
		}
		window.addEventListener("resize", place); if (window.visualViewport) { visualViewport.addEventListener("resize", place); visualViewport.addEventListener("scroll", place); }
		function mark(on) { if (o.button) o.button.setAttribute("aria-expanded", on ? "true" : "false"); }
		function open(b) { look(); if (!box) make(); opener = b || o.button; moved = null; box.hidden = false; if (qIn.value) { qIn.value = ""; } draw(); note.textContent = HINT; mark(true); place(); }
		function close(back) { if (!isOpen()) return; box.hidden = true; mark(false); var t = back && target(); if (t && document.activeElement !== t.el) { t.el.focus({ preventScroll: true }); if (t.r) { try { var s = getSelection(); s.removeAllRanges(); s.addRange(t.r); } catch (e) { /* gone */ } } } }
		function isOpen() { return !!box && !box.hidden; }
		function toggle(b) { if (isOpen()) close(true); else open(b); }
		/* Esc closes the window first, before the page's own Esc (leave the text, leave the full window) */
		window.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen() && !e.isComposing && !mine(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); close(true); } }, true);
		if (o.button) { o.button.setAttribute("aria-haspopup", "dialog"); mark(false); o.button.addEventListener("mousedown", function (e) { e.preventDefault(); }); o.button.addEventListener("click", function () { if (o.ready && !o.ready()) return; toggle(o.button); }); }
		return { open: open, close: close, toggle: toggle, isOpen: isOpen, busy: function () { return isOpen() && mine(document.activeElement); }, type: type };
	}
	var api = { attach: attach, find: find, recent: recent, used: used, all: ALL };
	root.MESSymbols = api; if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
