/* MES Math Keys (2026-12-26): typing math the plain way and with picture buttons, for any page with a LaTeX box (/latex, /notes).
 *   MESMath.plain("sqrt(x+1)/2")        -> "\\frac{\\sqrt{x+1}}{2}"  (LaTeX already in the text is left alone)
 *   MESMath.palette(el, textarea, opts) -> tabs of buttons that write into the textarea at the cursor. opts.wrap(text, pos, tex) may add $ signs,
 *                                          opts.plain() = true puts "sqrt()" style text in instead, opts.changed() after each press
 *   MESMath.png(tex, opts)              -> Promise of a PNG blob (opts.svg = function (tex) giving an <svg>; else MathJax in a small hidden frame)
 * Tests: node tool_apps_src/math-keys-tests.js. No other files needed; styles are added by the script. */
(function (root) {
	"use strict";
	var M = root.MESMath = root.MESMath || {};

	/* ---------- plain typing -> LaTeX ---------- */
	var GREEK = "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega".split(" ");
	var FN = "arcsin arccos arctan sinh cosh tanh coth sin cos tan cot sec csc log ln exp lim max min sup inf det dim ker gcd".split(" ");
	var WORD = { infinity: "\\infty", infty: "\\infty", oo: "\\infty", partial: "\\partial", nabla: "\\nabla", grad: "\\nabla", del: "\\nabla", times: "\\times", cdot: "\\cdot", div: "\\div", degrees: "^{\\circ}", deg: "^{\\circ}", hbar: "\\hbar",
		pm: "\\pm", approx: "\\approx", neq: "\\neq", leq: "\\leq", geq: "\\geq", forall: "\\forall", exists: "\\exists", "in": "\\in", notin: "\\notin", subset: "\\subset", union: "\\cup", intersect: "\\cap", therefore: "\\therefore", because: "\\because", dots: "\\dots",
		sum: "\\sum", prod: "\\prod", product: "\\prod", integral: "\\int", "int": "\\int", iint: "\\iint", iiint: "\\iiint", oint: "\\oint", quad: "\\quad", tab: "\\quad", newline: "\\\\" };
	GREEK.forEach(function (g) { WORD[g] = "\\" + g; }); FN.forEach(function (f) { WORD[f] = "\\" + f; });
	var WRAP = { sqrt: "\\sqrt", vec: "\\vec", hat: "\\hat", bar: "\\bar", dot: "\\dot", ddot: "\\ddot", tilde: "\\tilde", bold: "\\mathbf", bf: "\\mathbf", text: "\\text", overline: "\\overline", underline: "\\underline", boxed: "\\boxed", box: "\\boxed" };
	var OPS = [["<=>", "\\Leftrightarrow "], ["...", "\\dots "], ["<->", "\\leftrightarrow "], ["->", "\\to "], ["=>", "\\Rightarrow "], ["<-", "\\leftarrow "], ["<=", "\\leq "], [">=", "\\geq "], ["!=", "\\neq "], ["~=", "\\approx "], ["+-", "\\pm "], ["-+", "\\mp "], ["**", "^"], ["*", "\\cdot "]];
	var UNI = { "≤": "\\leq ", "≥": "\\geq ", "≠": "\\neq ", "≈": "\\approx ", "±": "\\pm ", "×": "\\times ", "÷": "\\div ", "·": "\\cdot ", "∞": "\\infty ", "→": "\\to ", "⇒": "\\Rightarrow ", "∫": "\\int ", "∑": "\\sum ", "∂": "\\partial ", "∇": "\\nabla ", "°": "^{\\circ}", "−": "-", "²": "^{2}", "³": "^{3}", "∈": "\\in ", "½": "\\frac{1}{2}", "…": "\\dots " };
	"αalpha βbeta γgamma δdelta εvarepsilon θtheta λlambda μmu πpi ρrho σsigma τtau φphi χchi ψpsi ωomega ΔDelta ΣSigma ΩOmega ΦPhi ΨPsi".split(" ").forEach(function (x) { UNI[x[0]] = "\\" + x.slice(1) + " "; });

	/* the closing bracket that belongs to s[i], or -1 */
	function close(s, i) {
		var o = s[i], c = { "(": ")", "[": "]", "{": "}" }[o], d = 0;
		for (var j = i; j < s.length; j++) { if (s[j] === "\\" && j > i) { j++; continue; } if (s[j] === o) d++; else if (s[j] === c && !--d) return j; }
		return -1;
	}
	function join(a, b) { return a + (/\\[A-Za-z]+$/.test(a) && /^[A-Za-z]/.test(b) ? " " : "") + b; }
	/* s -> list of {t, k}: k = "a" atom, "p" (group in round brackets, inner = without them), "f" function name, "o" operator, "s" space, "x" ^ or _, "/" , "r" LaTeX kept as it is */
	function lex(s) {
		var out = [], i = 0, m;
		while (i < s.length) {
			var r = s.slice(i), c = s[i];
			if ((m = /^\\begin\{([^{}]*)\}/.exec(r))) { var e = r.lastIndexOf("\\end{" + m[1] + "}"); if (e < 0) { out.push({ k: "r", t: r }); break; } var whole = r.slice(0, e + m[1].length + 6); out.push({ k: "r", t: whole }); i += whole.length; continue; }
			if ((m = /^\\(left|right|big|Big|bigg|Bigg)\b\s*(\\?.)/.exec(r))) { out.push({ k: "r", t: m[0] }); i += m[0].length; continue; }
			if ((m = /^\\([A-Za-z]+\*?|[\s\S])/.exec(r))) {
				/* a command with its {arguments} is one piece, untouched */
				var t = m[0], p = i + t.length, q;
				if (/^\\[A-Za-z]/.test(t)) while ((s[p] === "{" || (s[p] === "[" && /^\\(sqrt|\\)/.test(t))) && (q = close(s, p)) > 0) { t += s.slice(p, q + 1); p = q + 1; }
				var name = m[1].replace("*", "");
				out.push({ k: FN.indexOf(name) >= 0 ? "f" : /^(cdot|times|pm|leq?|geq?|neq?|to|approx|[,;:! ]|quad|qquad|hspace|\\)$/.test(name) ? "o" : "a", t: t }); i = p; continue;
			}
			if (/\s/.test(c)) { m = /^\s+/.exec(r); out.push({ k: "s", t: m[0] }); i += m[0].length; continue; }
			if (c === '"') { var e2 = s.indexOf('"', i + 1); if (e2 > 0) { out.push({ k: "a", t: "\\text{" + s.slice(i + 1, e2) + "}" }); i = e2 + 1; continue; } }
			if (c === "{") { var z = close(s, i); if (z > 0) { var g = M.plain(s.slice(i + 1, z)); out.push({ k: "a", t: "{" + g + "}", inner: g }); i = z + 1; continue; } }
			if (c === "(") {
				var y = close(s, i); if (y > 0) { var inn = M.plain(s.slice(i + 1, y)); out.push({ k: "p", t: (/\\frac|\\sum|\\int|\\prod/.test(inn) ? "\\left(" + inn + "\\right)" : "(" + inn + ")"), inner: inn, raw: s.slice(i + 1, y) }); i = y + 1; continue; }
			}
			if (c === "[") { var w = close(s, i); if (w > 0) { var row = s.slice(i, w + 1); if (/^\[\s*\[/.test(row)) { out.push({ k: "a", t: matrix(row) }); i = w + 1; continue; } } }
			if (c === "^" || c === "_") { out.push({ k: "x", t: c }); i++; continue; }
			if (c === "/") { out.push({ k: "/", t: "/" }); i++; continue; }
			if ((m = /^\d+(\.\d+)?|^\.\d+/.exec(r))) { out.push({ k: "a", t: m[0] }); i += m[0].length; continue; }
			var op = OPS.filter(function (o) { return r.indexOf(o[0]) === 0; })[0];
			if (op) { out.push(op[1] === "^" ? { k: "x", t: "^" } : { k: "o", t: op[1] }); i += op[0].length; continue; }
			if (UNI[c]) { out.push({ k: /^\^/.test(UNI[c]) || /\\(alpha|beta|[a-zA-Z]*(ta|ma|mu|pi|rho|tau|phi|chi|psi|ega|elta|psilon|infty|partial|nabla))\s$|frac/.test(UNI[c]) ? "a" : "o", t: UNI[c].trim(), sp: 1 }); i++; continue; }
			if ((m = /^[A-Za-z]+/.exec(r))) { words(m[0], out, s[i + m[0].length]); i += m[0].length; continue; }
			out.push({ k: "o", t: c }); i++;
		}
		return out;
	}
	/* a run of letters: a word it knows ("theta", "sin", "sqrt"), else single letters (xy = x times y) */
	function words(w, out, next) {
		if (WRAP[w] && next === "(") { out.push({ k: "w", t: WRAP[w] }); return; }
		if (w === "abs" && next === "(") { out.push({ k: "w", t: "|" }); return; }
		if ((w === "cbrt" || w === "root") && next === "(") { out.push({ k: "w", t: w }); return; }
		if (Object.prototype.hasOwnProperty.call(WORD, w)) { out.push({ k: FN.indexOf(w) >= 0 ? "f" : /^\^/.test(WORD[w]) || /^\\(infty|partial|nabla|hbar)$/.test(WORD[w]) || GREEK.indexOf(w) >= 0 ? "a" : "o", t: WORD[w], big: /^\\(i*int|oint|sum|prod)$/.test(WORD[w]) }); return; }
		var m = /^(\d*)(sin|cos|tan|ln|log|pi|theta)$/.exec(w.slice(1));
		if (w.length > 1 && m) { out.push({ k: "a", t: w[0] }); words(w.slice(1), out, next); return; }
		w.split("").forEach(function (c) { out.push({ k: "a", t: c }); });
	}
	function matrix(row) {
		var rows = [], d = 0, cur = ""; row.slice(1, -1).split("").forEach(function (c) { if (c === "[") { if (!d++) { cur = ""; return; } } if (c === "]") { if (!--d) { rows.push(cur); return; } } if (d) cur += c; });
		return "\\begin{pmatrix} " + rows.map(function (r) { return r.split(",").map(function (x) { return M.plain(x.trim()); }).join(" & "); }).join(" \\\\ ") + " \\end{pmatrix}";
	}
	/* wrappers and scripts take the piece after them */
	function bind(L) {
		var out = [], i;
		for (i = 0; i < L.length; i++) {
			var a = L[i], b = L[i + 1];
			if (a.k === "w" && b && b.k === "p") {
				i++;
				if (a.t === "|") { out.push({ k: "a", t: "\\left|" + b.inner + "\\right|" }); continue; }
				if (a.t === "cbrt") { out.push({ k: "a", t: "\\sqrt[3]{" + b.inner + "}" }); continue; }
				if (a.t === "root") { var c = L[i + 1]; if (c && c.k === "p") { i++; out.push({ k: "a", t: "\\sqrt[" + b.inner + "]{" + c.inner + "}" }); } else out.push({ k: "a", t: "\\sqrt{" + b.inner + "}" }); continue; }
				out.push({ k: "a", t: a.t + "{" + (a.t === "\\text" ? b.raw : b.inner) + "}" }); continue;
			}
			if (a.k === "x" && out.length && b) {
				var n = b, sign = ""; i++;
				if (b.k === "o" && /^[-+]$/.test(b.t) && L[i + 1]) { sign = b.t; n = L[++i]; }
				if (n.k === "w" && L[i + 1] && L[i + 1].k === "p") { n = bind([n, L[++i]])[0]; }
				var arg = sign + (n.inner != null ? n.inner : n.t.trim()), last = out[out.length - 1];
				/* a_12, x^10 keep the whole number; x^2y = x²y */
				last.t += a.t + "{" + arg + "}"; last.sc = 1; delete last.inner; continue;
			}
			if (a.k === "w") { out.push({ k: "o", t: a.t === "|" ? "abs" : a.t.replace("\\math", "").replace("\\", "") }); continue; }   /* "sqrt(" while it is being typed */
			out.push(a.k === "x" ? { k: "o", t: a.t } : Object.assign({}, a));
		}
		return out;
	}
	/* what stands next to a / without a space or an operator between belongs to the fraction */
	function fractions(L) {
		for (var i = 0; i < L.length; i++) {
			if (L[i].k !== "/") continue;
			var a = i - 1, b = i + 1, ok = function (x) { return x && /^[apf]$/.test(x.k); };
			while (L[a] && L[a].k === "s") a--; while (L[b] && L[b].k === "s") b++;
			var a1 = a, b0 = b; if (!ok(L[a]) || !(ok(L[b]) || L[b] && L[b].t === "-")) { L[i] = { k: "o", t: "/" }; continue; }
			while (ok(L[a - 1])) a--; if (L[b].t === "-") b++;
			if (L[b] && L[b].k !== "p") while (ok(L[b + 1])) b++;
			var side = function (x) { return x.length === 1 && x[0].inner != null ? x[0].inner : x.reduce(function (t, y) { return join(t, y.t); }, ""); };
			var f = { k: "a", t: "\\frac{" + side(L.slice(a, a1 + 1)) + "}{" + side(L.slice(b0, b + 1)) + "}" };
			L.splice(a, b - a + 1, f); i = a;
		}
		return L;
	}
	M.plain = function (s) {
		s = String(s == null ? "" : s);
		/* words that say where a sum, integral or limit goes */
		s = s.replace(/\b(int|integral|sum|prod|product)\s+from\s+(\S+)\s+to\s+(\S+)/g, function (_, w, a, b) { return w + "_{" + a + "}^{" + b + "}"; })
			.replace(/\blim(?:it)?\s+(?:as\s+)?([A-Za-z]+)\s*(?:->|→|to)\s*(\S+)/g, "lim_{$1 -> $2}").replace(/\blimit\b/g, "lim").replace(/\bsquare root of\s+(\([^()]*\)|\S+)/g, function (_, x) { return "sqrt(" + x.replace(/^\((.*)\)$/, "$1") + ")"; });
		var L = fractions(bind(lex(s))), o = "";
		L.forEach(function (x, i) {
			var t = x.t; if (x.k === "s") { if (!/\s$/.test(o)) o += " "; return; }
			o = join(o, t);
		});
		return o.replace(/[ \t]{2,}/g, " ").trim();
	};

	/* ---------- the buttons ---------- */
	var B = "<b></b>";   /* an empty place */
	function fr(a, b) { return '<i class="mk-fr"><u>' + a + "</u><u>" + b + "</u></i>"; }
	function big(s, lo, hi) { return '<i class="mk-big"><small>' + hi + "</small><span>" + s + "</span><small>" + lo + "</small></i>"; }
	/* [face, LaTeX, name, plain typing]; the first {} in the LaTeX gets the cursor (or the words that were selected) */
	M.GROUPS = [
		["Basic", [[fr(B, B), "\\frac{}{}", "Fraction", "()/()"], [B + "<sup>" + B + "</sup>", "^{}", "Power", "^()"], [B + "<sub>" + B + "</sub>", "_{}", "Small number below", "_()"], ["√" + '<i class="mk-ov">' + B + "</i>", "\\sqrt{}", "Square root", "sqrt()"], ["<sup>n</sup>√" + '<i class="mk-ov">' + B + "</i>", "\\sqrt[n]{}", "nth root", "root(n)()"],
			["(" + B + ")", "\\left({}\\right)", "Brackets that grow", "()"], ["|" + B + "|", "\\left|{}\\right|", "Absolute value", "abs()"], ["±", "\\pm", "Plus or minus", "+-"], ["×", "\\times", "Times", "times"], ["·", "\\cdot", "Dot (times)", "*"], ["÷", "\\div", "Divided by", "div"], ["=", "=", "Equals", "="], ["≠", "\\neq", "Not equal", "!="], ["≈", "\\approx", "About", "~="], ["≤", "\\leq", "Less or equal", "<="], ["≥", "\\geq", "Greater or equal", ">="], ["∞", "\\infty", "Infinity", "infinity"], ["°", "^{\\circ}", "Degrees", "deg"]]],
		["Calculus", [[fr("d", "dx"), "\\frac{d}{dx}", "Derivative", "d/dx"], [fr("∂", "∂x"), "\\frac{\\partial {}}{\\partial x}", "Partial derivative"], ["∫", "\\int {}\\,dx", "Integral"], [big("∫", "a", "b"), "\\int_{a}^{b} {}\\,dx", "Integral from a to b"], ["∬", "\\iint_{} ", "Double integral"], ["∮", "\\oint_{} ", "Closed integral"], [big("∑", "n=1", "∞"), "\\sum_{n=1}^{\\infty} ", "Sum"], [big("∏", "n=1", "N"), "\\prod_{n=1}^{N} ", "Product"], [big("lim", "x→0", ""), "\\lim_{x \\to 0} ", "Limit"], ["∂", "\\partial", "Partial"], ["∇", "\\nabla", "Gradient"], ["f′", "f'({})", "f prime"], ["<i class=\"mk-vec\">v</i>", "\\vec{}", "Vector", "vec()"], ["x̂", "\\hat{}", "Hat", "hat()"], ["x̄", "\\bar{}", "Bar", "bar()"], ["sin", "\\sin", "Sine", "sin"], ["cos", "\\cos", "Cosine", "cos"], ["tan", "\\tan", "Tangent", "tan"], ["ln", "\\ln", "Natural log", "ln"], ["log", "\\log_{}", "Log"]]],
		["Greek", "α alpha,β beta,γ gamma,δ delta,ε varepsilon,ζ zeta,η eta,θ theta,κ kappa,λ lambda,μ mu,ν nu,ξ xi,π pi,ρ rho,σ sigma,τ tau,φ phi,χ chi,ψ psi,ω omega,Γ Gamma,Δ Delta,Θ Theta,Λ Lambda,Π Pi,Σ Sigma,Φ Phi,Ψ Psi,Ω Omega".split(",").map(function (x) { var p = x.split(" "); return [p[0], "\\" + p[1], p[1], p[1]]; })],
		["Arrows & sets", [["→", "\\to", "To", "->"], ["⇒", "\\Rightarrow", "Implies", "=>"], ["⇔", "\\Leftrightarrow", "If and only if", "<=>"], ["←", "\\leftarrow", "From", "<-"], ["∈", "\\in", "In the set", "in"], ["∉", "\\notin", "Not in", "notin"], ["⊂", "\\subset", "Subset", "subset"], ["∪", "\\cup", "Union", "union"], ["∩", "\\cap", "Intersection", "intersect"], ["∅", "\\emptyset", "Empty set"], ["ℝ", "\\mathbb{R}", "Real numbers"], ["ℤ", "\\mathbb{Z}", "Whole numbers"], ["∀", "\\forall", "For all", "forall"], ["∃", "\\exists", "There exists", "exists"], ["∴", "\\therefore", "Therefore", "therefore"], ["…", "\\dots", "Dots", "..."]]],
		["Layout", [['<i class="mk-mx">(' + B + B + "<br>" + B + B + ")</i>", "\\begin{pmatrix} {} & b \\\\ c & d \\end{pmatrix}", "Matrix"], ["<i class=\"mk-mx\">{" + B + "<br>" + B + "</i>", "\\begin{cases} {} & \\text{if } x \\ge 0 \\\\ b & \\text{if } x < 0 \\end{cases}", "Cases"], ['<i class="mk-mx">a=b<br>&nbsp;&nbsp;=c</i>', "\\begin{aligned} a &= {} \\\\ &= c \\end{aligned}", "Lines with = under ="], ["<i class=\"mk-bx\">" + B + "</i>", "\\boxed{}", "Box around it", "boxed()"], ["Aa", "\\text{}", "Ordinary words", "text()"], ["<strong>B</strong>", "\\mathbf{}", "Bold", "bold()"], ["(1)", "\\tag{1}", "Number at the side"]]],
		["Spaces", [["thin", "\\,", "A thin space"], ["medium", "\\;", "A medium space"], ["a space", "\\ ", "One ordinary space"], ["tab", "\\quad", "A wide space, like Tab"], ["2 tabs", "\\qquad", "Twice as wide"], ["1 cm", "\\hspace{1cm}", "Exactly 1 cm: change the number to what you like"], ["closer", "\\!", "Pulls two things together"], ["new line", "\\\\ ", "Start a new line (in Lines, Matrix or Cases)"]]]
	];
	M.SPACE_TIP = "LaTeX leaves out ordinary spaces. For a gap, use one of these: <code>\\,</code> thin, <code>\\;</code> medium, <code>\\quad</code> like Tab, <code>\\hspace{1cm}</code> for an exact width.";

	var CSS = ".mk{margin:.4em 0;color:inherit}.mk-tabs,.mk-keys{display:flex;flex-wrap:wrap;gap:.3em;align-items:center}.mk-tabs{margin-bottom:.35em}.mk button{font:inherit;cursor:pointer;border:1px solid var(--mk-line,#ccd2da);border-radius:.4em;background:var(--mk-bg,#fff);color:var(--mk-ink,#222)}" +
		".mk .mk-tab{font-size:.85em;padding:.25em .7em;border-radius:1em}.mk .mk-tab[aria-selected=true]{background:var(--mk-acc,#137752);border-color:var(--mk-acc,#137752);color:var(--mk-on,#fff);font-weight:700}.mk .mk-k{min-width:2.5em;min-height:2.5em;padding:.1em .5em;font-size:1em;line-height:1.1;font-family:Cambria,'Times New Roman',serif}.mk .mk-k--w{font-family:inherit;font-size:.88em}" +
		".mk .mk-k:hover,.mk .mk-tab:hover{border-color:var(--mk-acc,#137752)}.mk .mk-k *{color:inherit;background:none}.mk .mk-k b{display:inline-block;width:.6em;height:.7em;border:1px dashed currentColor;border-radius:2px;opacity:.65;vertical-align:-.05em;margin:0 1px}.mk .mk-k sup b,.mk .mk-k sub b{width:.6em;height:.6em}.mk .mk-k i{font-style:normal}.mk .mk-k u{text-decoration:none}" +
		".mk-fr{display:inline-flex;flex-direction:column;vertical-align:middle;font-size:.8em;text-align:center}.mk-fr u:first-child{border-bottom:1px solid currentColor;padding:0 .2em 1px}.mk-fr u:last-child{padding-top:1px}.mk-ov{border-top:1px solid currentColor;padding:1px 1px 0}.mk-big{display:inline-flex;flex-direction:column;align-items:center;line-height:1}.mk-big small{font-size:.55em;min-height:.6em}.mk-big span{font-size:1em}.mk-mx{display:inline-block;font-size:.72em;line-height:1.15}.mk-bx{border:1.5px solid currentColor;padding:1px 4px}.mk-vec{border-top:1px solid currentColor}" +
		".mk-tip{font-size:.85em;margin:.4em 0 0;opacity:.9}.mk-tip code{font-size:.95em;padding:0 .25em;border:1px solid var(--mk-line,#ccd2da);border-radius:.25em;background:none;color:inherit}@media(max-width:600px){.mk-keys{flex-wrap:nowrap;overflow-x:auto;padding-bottom:.3em}.mk .mk-k{flex:none}}";
	function css() { if (document.getElementById("mk-css")) return; var s = document.createElement("style"); s.id = "mk-css"; s.textContent = CSS; document.head.appendChild(s); }

	/* tex at the cursor of a textarea; what was selected goes into the first {} */
	M.insert = function (ta, tex, opts) {
		opts = opts || {}; var a = ta.selectionStart == null ? ta.value.length : ta.selectionStart, b = ta.selectionEnd == null ? a : ta.selectionEnd, v = ta.value, pick = v.slice(a, b), hole = opts.plain ? "()" : "{}", h = tex.indexOf(hole), ins = tex, at;
		if (h >= 0) { ins = tex.slice(0, h + 1) + pick + tex.slice(h + 1); at = pick ? ins.length : h + 1; if (pick) { var h2 = ins.indexOf(hole, h + pick.length); if (h2 >= 0) at = h2 + 1; } }
		else at = ins.length;
		if (/\\[A-Za-z]+$/.test(v.slice(0, a)) && /^[A-Za-z]/.test(ins) || opts.plain && /[A-Za-z]$/.test(v.slice(0, a)) && /^[A-Za-z]/.test(ins)) { ins = " " + ins; at++; }
		if (/\\[A-Za-z]+$/.test(ins) && /^[A-Za-z]/.test(v.slice(b)) || opts.plain && /[A-Za-z]$/.test(ins) && /^[A-Za-z]/.test(v.slice(b))) { if (at === ins.length) at++; ins += " "; }
		if (opts.wrap) { var w = opts.wrap(v, a, ins); if (w) { ins = w[0] + ins + w[1]; at += w[0].length; } }
		ta.focus(); ta.setSelectionRange(a, b);
		var done = false; try { done = document.execCommand("insertText", false, ins); } catch (e) { /* older browsers */ }   /* keeps Ctrl+Z working */
		if (!done || ta.value !== v.slice(0, a) + ins + v.slice(b)) { ta.value = v.slice(0, a) + ins + v.slice(b); }
		ta.setSelectionRange(a + at, a + at);
	};
	/* Tab goes to the next empty {} (or () in plain typing) */
	M.tabs = function (ta, plain) {
		ta.addEventListener("keydown", function (e) {
			if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
			var p = ta.selectionEnd, i = ta.value.indexOf(plain && plain() ? "()" : "{}", p); if (i < 0) return;
			e.preventDefault(); ta.setSelectionRange(i + 1, i + 1);
		});
	};
	M.palette = function (el, ta, opts) {
		css(); opts = opts || {}; var on = 0; try { on = Math.min(M.GROUPS.length - 1, +localStorage.getItem("mes-mathkeys:tab") || 0); } catch (e) { /* ignore */ }
		var box = document.createElement("div"); box.className = "mk"; el.insertBefore(box, el.firstChild);
		function draw() {
			var g = M.GROUPS[on];
			box.innerHTML = '<div class="mk-tabs" role="tablist">' + M.GROUPS.map(function (x, i) { return '<button type="button" class="mk-tab" role="tab" data-t="' + i + '" aria-selected="' + (i === on) + '">' + x[0].replace("&", "&amp;") + "</button>"; }).join("") + '</div><div class="mk-keys">' +
				g[1].map(function (k, i) { return '<button type="button" class="mk-k' + (g[0] === "Spaces" ? " mk-k--w" : "") + '" data-k="' + i + '" title="' + (k[2] + "  " + k[1]).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") + '" aria-label="' + k[2] + '">' + k[0] + "</button>"; }).join("") + "</div>" + (g[0] === "Spaces" ? '<p class="mk-tip">' + M.SPACE_TIP + "</p>" : "");
		}
		draw();
		box.addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); });   /* the cursor stays in the box */
		box.addEventListener("click", function (e) {
			var t = e.target.closest("[data-t]"), k = e.target.closest("[data-k]");
			if (t) { on = +t.dataset.t; try { localStorage.setItem("mes-mathkeys:tab", on); } catch (x) { /* ignore */ } draw(); return; }
			if (!k) return; var it = M.GROUPS[on][1][+k.dataset.k], pl = opts.plain && opts.plain() && it[3];
			M.insert(ta, pl ? it[3] : it[1], { plain: !!pl, wrap: opts.wrap }); if (opts.changed) opts.changed();
		});
		return { show: function (n) { on = n; draw(); }, el: box };
	};

	/* ---------- an equation as a picture ---------- */
	var frame = null;
	function frameSvg(tex) {
		if (!frame) frame = new Promise(function (res, rej) {
			var f = document.createElement("iframe"); f.style.cssText = "position:absolute;width:10px;height:10px;left:-9999px;border:0"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; document.body.appendChild(f);
			var w = f.contentWindow, d = f.contentDocument; w.MathJax = { svg: { fontCache: "none" }, startup: { typeset: false, ready: function () { w.MathJax.startup.defaultReady(); w.MathJax.startup.promise.then(function () { res(w.MathJax); }); } } };
			var s = d.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js"; s.onerror = function () { frame = null; f.remove(); rej(new Error("The equation drawer did not load.")); }; d.head.appendChild(s);
		});
		return frame.then(function (MJ) { return MJ.tex2svg(tex, { display: true }).querySelector("svg"); });
	}
	M.png = function (tex, opts) {
		opts = opts || {};
		return Promise.resolve(opts.svg ? opts.svg(tex) : frameSvg(tex)).then(function (src) {
			if (!src) throw new Error("There is no equation to copy.");
			var svg = src.cloneNode(true), vb = (svg.getAttribute("viewBox") || "0 0 1000 1000").split(/\s+/).map(Number), px = (opts.size || 64) / 1000, w = Math.max(1, vb[2] * px), h = Math.max(1, vb[3] * px), pad = opts.pad == null ? 24 : opts.pad, k = Math.min(1, 8000 / w);
			w *= k; h *= k; svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); svg.setAttribute("width", w); svg.setAttribute("height", h); svg.removeAttribute("style"); svg.style.color = opts.color || "#000";
			return new Promise(function (res, rej) {
				var im = new Image(); im.onerror = function () { rej(new Error("The picture could not be made.")); };
				im.onload = function () { var c = document.createElement("canvas"); c.width = Math.ceil(w + pad * 2); c.height = Math.ceil(h + pad * 2); var x = c.getContext("2d"); if (opts.bg !== "none") { x.fillStyle = opts.bg || "#fff"; x.fillRect(0, 0, c.width, c.height); } x.drawImage(im, pad, pad, w, h); c.toBlob(function (b) { if (b) res(b); else rej(new Error("The picture could not be made.")); }, "image/png"); };
				im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
			});
		});
	};
	/* to the clipboard; where the browser can't, it is saved as a file. Resolves to "copied" or "saved" */
	M.copyPng = function (tex, opts) {
		var p = M.png(tex, opts);
		function file() { return p.then(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "equation.png"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000); return "saved"; }); }
		if (!navigator.clipboard || !navigator.clipboard.write || !root.ClipboardItem) return file();
		var item; try { item = new root.ClipboardItem({ "image/png": p }); } catch (e) { return p.then(function (b) { return navigator.clipboard.write([new root.ClipboardItem({ "image/png": b })]); }).then(function () { return "copied"; }, file); }
		return navigator.clipboard.write([item]).then(function () { return "copied"; }, file);
	};
	if (typeof module !== "undefined" && module.exports) module.exports = M;
})(typeof window !== "undefined" ? window : globalThis);
