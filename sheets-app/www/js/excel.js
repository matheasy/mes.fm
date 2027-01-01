/* MES Spreadsheet Viewer & Editor (mes.fm/excel): pure logic, no DOM. window.MESXL in the page, require()-able in node
   (tests: node tool_apps_src/excel-tests.js).
   - A1 references and ranges (colName, colIndex, parseA1, a1, parseRange, rangeA1)
   - CSV / TSV parsing and writing (parseDelimited, detectDelimiter, toDelimited)
   - typed input -> cell value (parseInput)
   - a small formula engine: tokenize, parse (Excel precedence), evaluate (SUM AVERAGE MIN MAX COUNT COUNTA ROUND IF ABS SQRT
     and a few more, & concatenation, comparisons, ranges, Sheet!A1 / 'My sheet'!A1:B2), unknownFunctions, adjust (insert /
     delete rows and columns rewrite references, a deleted reference becomes #REF!)
   - Calc: dependency index over a workbook of dense sheets ({name, data: rows of cells}) that recalculates only the cells that
     depend on an edit; a formula using a function this engine does not know keeps the value saved in the file and is reported
   - sorting / filtering a view of the rows without changing the data (viewRows, cmpValues, matchFilter)
   Cells are SheetJS-style objects: {t: "n"|"s"|"b"|"e"|"z", v, f (formula without "="), w (formatted text), z (number format)}. */
(function (root) {
	"use strict";

	/* ---------- A1 references ---------- */
	function colName(c) { var s = ""; c = Math.floor(c); while (c >= 0) { s = String.fromCharCode(65 + (c % 26)) + s; c = Math.floor(c / 26) - 1; } return s; }
	function colIndex(s) { s = String(s).toUpperCase().replace(/\$/g, ""); if (!/^[A-Z]{1,3}$/.test(s)) return -1; var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n - 1; }
	var MAXR = 1048576, MAXC = 16384;
	function parseA1(s) {
		var m = /^(\$?)([A-Za-z]{1,3})(\$?)([0-9]{1,7})$/.exec(String(s).trim());
		if (!m) return null;
		var c = colIndex(m[2]), r = +m[4] - 1;
		if (c < 0 || c >= MAXC || r < 0 || r >= MAXR) return null;
		return { r: r, c: c, ac: !!m[1], ar: !!m[3] };
	}
	function a1(r, c, ar, ac) { return (ac ? "$" : "") + colName(c) + (ar ? "$" : "") + (r + 1); }
	function parseRange(s) {
		s = String(s).trim();
		var p = s.split(":");
		if (p.length === 1) { var x = parseA1(p[0]); return x ? { s: { r: x.r, c: x.c }, e: { r: x.r, c: x.c } } : null; }
		if (p.length !== 2) return null;
		var a = parseA1(p[0]), b = parseA1(p[1]);
		if (!a || !b) return null;
		return { s: { r: Math.min(a.r, b.r), c: Math.min(a.c, b.c) }, e: { r: Math.max(a.r, b.r), c: Math.max(a.c, b.c) } };
	}
	function rangeA1(g) { var s = a1(g.s.r, g.s.c), e = a1(g.e.r, g.e.c); return s === e ? s : s + ":" + e; }
	function inRange(g, r, c) { return r >= g.s.r && r <= g.e.r && c >= g.s.c && c <= g.e.c; }

	/* ---------- CSV / TSV ---------- */
	function detectDelimiter(text) {
		var sample = String(text).slice(0, 20000), lines = sample.split(/\r\n|\n|\r/).filter(function (l) { return l.length; }).slice(0, 30);
		if (!lines.length) return ",";
		var best = ",", bestScore = -1;
		["\t", ",", ";", "|"].forEach(function (d) {
			var counts = lines.map(function (l) { var n = 0, q = false; for (var i = 0; i < l.length; i++) { var ch = l[i]; if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; });
			var first = counts[0]; if (!first) return;
			var same = counts.filter(function (n) { return n === first; }).length;
			var score = same * 1000 + first;
			if (score > bestScore) { bestScore = score; best = d; }
		});
		return best;
	}
	function parseDelimited(text, delim) {
		text = String(text == null ? "" : text);
		if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
		if (delim == null) delim = detectDelimiter(text);
		var rows = [], row = [], f = "", i = 0, n = text.length, q = false, any = false;
		while (i < n) {
			var ch = text[i];
			if (q) {
				if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
				f += ch; i++; continue;
			}
			if (ch === '"' && f === "") { q = true; any = true; i++; continue; }
			if (ch === delim) { row.push(f); f = ""; any = true; i++; continue; }
			if (ch === "\r" || ch === "\n") {
				row.push(f); rows.push(row); row = []; f = ""; any = false;
				i += (ch === "\r" && text[i + 1] === "\n") ? 2 : 1; continue;
			}
			f += ch; any = true; i++;
		}
		if (any || f !== "" || row.length) { row.push(f); rows.push(row); }
		return rows;
	}
	function quoteField(s, delim) {
		s = s == null ? "" : String(s);
		return (s.indexOf(delim) >= 0 || /["\r\n]/.test(s) || /^\s|\s$/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s;
	}
	function toDelimited(rows, delim, eol) {
		delim = delim || ","; eol = eol || "\r\n";
		return rows.map(function (r) { return r.map(function (x) { return quoteField(x, delim); }).join(delim); }).join(eol);
	}

	// how a text file is written: separator, line ends, byte-order mark, line end after the last row
	function textStyle(text, delim) {
		var m = /\r\n|\r|\n/.exec(text);
		return { delim: delim, eol: m ? m[0] : "\r\n", bom: text.charCodeAt(0) === 0xFEFF, end: /[\r\n]$/.test(text), utf8: true };
	}

	/* ---------- typed input -> value ---------- */
	function parseNumberText(s) {
		var t = String(s).trim();
		if (!t) return null;
		var neg = false, pct = false;
		if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
		if (/%$/.test(t)) { pct = true; t = t.slice(0, -1).trim(); }
		t = t.replace(/^([-+]?)\s*[$€£¥]\s*/, "$1").replace(/\s*[$€£¥]$/, "");
		if (/^[-+]?(\d{1,3}(,\d{3})+)(\.\d*)?$/.test(t)) t = t.replace(/,/g, "");
		if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return null;
		var v = parseFloat(t);
		if (!isFinite(v)) return null;
		if (neg) v = -v;
		if (pct) v = v / 100;
		return { v: v, pct: pct };
	}
	/* typed dates -> serial number + a format that looks like what was typed. "date: true" lets the page swap in the
	   column's own date format (a date typed under "24-May-2026" rows becomes 22-Nov-2026, like Excel). */
	var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
	function monOf(w) { w = String(w).toLowerCase().replace(/\.$/, ""); if (MON[w]) return MON[w]; var k = w.slice(0, 3); return w.length >= 3 && MON[k] && "january february march april may june july august september october november december".split(" ")[MON[k] - 1].indexOf(w) === 0 ? MON[k] : 0; }
	function serialOf(y, mo, da) {
		if (y < 100) y += y < 50 ? 2000 : 1900;
		var t = Date.UTC(y, mo - 1, da), dd = new Date(t);
		if (y < 1900 || y > 9999 || dd.getUTCMonth() !== mo - 1 || dd.getUTCDate() !== da) return null;
		return (t - Date.UTC(1899, 11, 30)) / 864e5;
	}
	function parseDateText(text, now) {
		var s = String(text).trim().replace(/\s+/g, " "), m, y, mo, da, z, v;
		var curY = (now || new Date()).getFullYear();
		if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) { y = +m[1]; mo = +m[2]; da = +m[3]; z = "yyyy-mm-dd"; }
		else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s))) {   // 11/22/2026 (month first, unless the first number can only be a day)
			var a = +m[1], b = +m[2]; y = +m[3];
			if (a > 12 && b <= 12) { da = a; mo = b; z = "d/m/yyyy"; } else { mo = a; da = b; z = "m/d/yyyy"; }
		}
		else if ((m = /^([A-Za-z]{3,9}\.?) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(s)) && (mo = monOf(m[1]))) { da = +m[2]; y = +m[3]; z = "mmm d, yyyy"; }   // Nov 22, 2026
		else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[ -]([A-Za-z]{3,9}\.?)[ ,-]+(\d{2}|\d{4})$/.exec(s)) && (mo = monOf(m[2]))) { da = +m[1]; y = +m[3]; z = /-/.test(s) ? "d-mmm-yyyy" : "d mmm yyyy"; }   // 22-Nov-2026, 22 Nov 2026
		else if ((m = /^([A-Za-z]{3,9}\.?) (\d{1,2})(?:st|nd|rd|th)?$/.exec(s)) && (mo = monOf(m[1]))) { da = +m[2]; y = curY; z = "mmm d"; }   // Nov 22 (this year)
		else if ((m = /^(\d{1,2})[ -]([A-Za-z]{3,9}\.?)$/.exec(s)) && (mo = monOf(m[2]))) { da = +m[1]; y = curY; z = "d-mmm"; }
		else return null;
		v = serialOf(y, mo, da);
		return v == null ? null : { t: "n", v: v, z: z, date: true };
	}
	/* is this number format a date (or date + time) format? */
	// a time-only number format (h:mm, hh:mm AM/PM, [h]:mm:ss, mm:ss...)
	function isTimeFmt(z) {
		if (!z || z === "General" || isDateFmt(z)) return false;
		var q = String(z).replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[(?![hms]+\])[^\]]*\]/gi, "");
		return /h|s|\[[hms]+\]/i.test(q) && /:/.test(q);
	}
	// a typed time like Excel reads it: 9:00 AM, 5:14 pm, 17:33:05, 7:45, 0:30.5 -> a fraction of a day with a time format
	// (over 24 hours, e.g. 25:30, is a duration: [h]:mm)
	function parseTimeText(s) {
		var m = /^\s*(\d{1,4}):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?\s*(?:([AaPp])(?:\.?\s?[Mm]\.?)?)?\s*$/.exec(s) || /^\s*(\d{1,2})(?=\s*[AaPp])()()\s*([AaPp])\.?[Mm]\.?\s*$/.exec(s);   // also "4 PM" and "4:20 p"
		if (!m) return null; if (m[3] === "") m[3] = null;
		var h = +m[1], mi = +m[2], se = m[3] != null ? +m[3] : 0, ap = m[4] ? m[4].toUpperCase() : "";
		if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === "P" ? 12 : 0); }
		var v = (h * 3600 + mi * 60 + se) / 86400, sec = m[3] != null;
		var z = ap ? (sec ? "h:mm:ss AM/PM" : "h:mm AM/PM") : h >= 24 ? (sec ? "[h]:mm:ss" : "[h]:mm") : (sec ? "h:mm:ss" : "h:mm");
		return { t: "n", v: v, z: z, time: true };
	}
	function isDateFmt(z) {
		if (!z || z === "General") return false;
		var q = String(z).replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[[^\]]*\]/g, "");
		return /[dy]/i.test(q) || /m{3,}/i.test(q);
	}

	function parseInput(text) {
		var s = text == null ? "" : String(text);
		if (s === "") return { t: "z" };
		if (s[0] === "=" && s.length > 1) return { f: s.slice(1) };
		if (s[0] === "'") return { t: "s", v: s.slice(1) };
		var u = s.trim().toUpperCase();
		if (u === "TRUE" || u === "FALSE") return { t: "b", v: u === "TRUE" };
		var dt = parseDateText(s);
		if (dt) return dt;
		var tm = parseTimeText(s);
		if (tm) return tm;
		// a date with a time behind it: 12/31/2026 4:20 PM, 2026-12-31 16:20
		var both = /^(.*\d),?(?:\s+|T)(\d{1,2}(?::\d.*|\s*[AaPp]\.?[Mm]\.?))$/.exec(s.trim());
		if (both && (dt = parseDateText(both[1])) && (tm = parseTimeText(both[2])) && tm.v < 1) return { t: "n", v: dt.v + tm.v, z: dt.z + " " + tm.z, date: true, clock: true };
		var n = parseNumberText(s);
		if (n) return n.pct ? { t: "n", v: n.v, z: "0%" } : { t: "n", v: n.v };
		return { t: "s", v: s };
	}

	/* ---------- errors ---------- */
	function Err(code) { this.code = code; }
	Err.prototype.toString = function () { return this.code; };
	var E = {}; ["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A", "#CYCLE!", "#SPILL!", "#CALC!"].forEach(function (c) { E[c] = new Err(c); });
	var ERRCODE = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A" };
	var ERRNUM = { "#NULL!": 0, "#DIV/0!": 7, "#VALUE!": 15, "#REF!": 23, "#NAME?": 29, "#NUM!": 36, "#N/A": 42, "#CYCLE!": 15, "#SPILL!": 15, "#CALC!": 15 };
	function isErr(x) { return x instanceof Err; }
	function err(code) { return E[code] || new Err(code); }
	function Unknown(name) { this.name = name; this.message = "Unknown function " + name; }

	/* ---------- tokenizer ---------- */
	var FUNC_RE = /^[A-Za-z_][A-Za-z0-9_.]*(?=\s*\()/;
	function tokenize(src) {
		var s = String(src), i = 0, out = [], n = s.length;
		function push(type, v, raw) { out.push({ type: type, v: v, raw: raw, pos: i }); }
		while (i < n) {
			var ch = s[i], rest = s.slice(i), m;
			if (/\s/.test(ch)) { var j = i; while (j < n && /\s/.test(s[j])) j++; out.push({ type: "ws", raw: s.slice(i, j), pos: i }); i = j; continue; }
			if (ch === '"') {
				var j2 = i + 1, str = "";
				for (;;) { if (j2 >= n) throw new SyntaxError("A text in quotes is not closed."); if (s[j2] === '"') { if (s[j2 + 1] === '"') { str += '"'; j2 += 2; continue; } break; } str += s[j2]; j2++; }
				push("str", str, s.slice(i, j2 + 1)); i = j2 + 1; continue;
			}
			// sheet-qualified reference: 'My sheet'!A1 or Sheet1!A1:B2
			if ((m = /^'((?:[^']|'')+)'!/.exec(rest)) || (m = /^([A-Za-z_À-￿][A-Za-z0-9_.À-￿]*)!/.exec(rest))) {
				var sheet = m[1].replace(/''/g, "'"), after = rest.slice(m[0].length);
				var rm = /^(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+|#)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+)(?![A-Za-z0-9_(])/.exec(after);
				if (!rm) throw new SyntaxError("Unreadable reference after " + m[0]);
				push("ref", { sheet: sheet, text: rm[1] }, m[0] + rm[1]); i += m[0].length + rm[1].length; continue;
			}
			if ((m = /^#(NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|SPILL!|CALC!)/i.exec(rest))) { push("err", "#" + m[1].toUpperCase(), m[0]); i += m[0].length; continue; }
			if ((m = /^(\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+)(?![A-Za-z0-9_(!])/.exec(rest)) && !/^\d+(\.\d*)?$/.test(m[1])) {
				push("ref", { sheet: null, text: m[1] }, m[1]); i += m[1].length; continue;
			}
			if ((m = /^\$?[A-Za-z]{1,3}\$?\d+(?![A-Za-z0-9_(!.\[])#?/.exec(rest)) && parseA1(m[0].replace(/#$/, "")) && !/^#[A-Za-z]/.test(rest.slice(m[0].length - (/#$/.test(m[0]) ? 1 : 0)))) { push("ref", { sheet: null, text: m[0] }, m[0]); i += m[0].length; continue; }
			// structured reference: Table1[Col], Table1[[#Headers],[Col]], [@Col]
			if ((m = /^([A-Za-z_\\][A-Za-z0-9_.\\]*)?\[((?:[^\[\]']|'.|\[(?:[^\]']|'.)*\])*)\]/.exec(rest)) && (m[1] || /^\[@|^\[\[|^\[#/.test(m[0]))) { push("sref", { table: m[1] || null, spec: m[2] }, m[0]); i += m[0].length; continue; }
			if ((m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(rest))) { push("num", parseFloat(m[0]), m[0]); i += m[0].length; continue; }
			if ((m = FUNC_RE.exec(rest))) { push("func", m[0].toUpperCase(), m[0]); i += m[0].length; continue; }
			if ((m = /^(TRUE|FALSE)(?![A-Za-z0-9_.(])/i.exec(rest))) { push("bool", m[1].toUpperCase() === "TRUE", m[0]); i += m[0].length; continue; }
			if ((m = /^[A-Za-z_\\][A-Za-z0-9_.\\]*/.exec(rest))) { push("name", m[0], m[0]); i += m[0].length; continue; }
			if ((m = /^(<>|<=|>=|[-+*\/^&=<>%(),;:{}\[\]])/.exec(rest))) { push(m[1] === "(" || m[1] === ")" || m[1] === "," || m[1] === ";" ? m[1] : "op", m[1], m[1]); i += m[1].length; continue; }
			throw new SyntaxError("Unexpected character “" + ch + "”");
		}
		return out;
	}

	/* ---------- parser (Excel precedence: negation > % > ^ > * / > + - > & > comparison) ---------- */
	function refNode(tok) {
		var t = tok.v.text, sheet = tok.v.sheet, m;
		if (/#$/.test(t)) { var a0 = parseA1(t.slice(0, -1)); if (!a0) throw new SyntaxError("Unreadable reference " + t); return { k: "ref", sheet: sheet, g: { s: { r: a0.r, c: a0.c }, e: { r: a0.r, c: a0.c } }, single: true, spill: true }; }
		var g = parseRange(t);
		if (g) return { k: "ref", sheet: sheet, g: g, single: t.indexOf(":") < 0 };
		if ((m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})$/.exec(t))) { var c1 = colIndex(m[1]), c2 = colIndex(m[2]); return { k: "ref", sheet: sheet, g: { s: { r: 0, c: Math.min(c1, c2) }, e: { r: MAXR - 1, c: Math.max(c1, c2) } }, single: false, whole: "c" }; }
		if ((m = /^\$?(\d+):\$?(\d+)$/.exec(t))) { var r1 = +m[1] - 1, r2 = +m[2] - 1; return { k: "ref", sheet: sheet, g: { s: { r: Math.min(r1, r2), c: 0 }, e: { r: Math.max(r1, r2), c: MAXC - 1 } }, single: false, whole: "r" }; }
		throw new SyntaxError("Unreadable reference " + t);
	}
	function normFn(n) { n = String(n).toUpperCase(); while (/^_(XLFN|XLWS|XLUDF)\./.test(n)) n = n.replace(/^_(XLFN|XLWS|XLUDF)\./, ""); return n; }
	function parse(src) {
		var all = tokenize(src), toks = all.filter(function (t) { return t.type !== "ws"; }), p = 0;
		function peek() { return toks[p]; }
		function next() { return toks[p++]; }
		function isOp(v) { var t = toks[p]; return t && t.type === "op" && t.v === v; }
		function expect(type) { var t = next(); if (!t || t.type !== type) throw new SyntaxError("Expected " + (type === ")" ? "a closing bracket" : type)); return t; }
		function cmp() {
			var a = cat();
			while (peek() && peek().type === "op" && /^(=|<>|<|>|<=|>=)$/.test(peek().v)) { var o = next().v; a = { k: "bin", op: o, a: a, b: cat() }; }
			return a;
		}
		function cat() { var a = add(); while (isOp("&")) { next(); a = { k: "bin", op: "&", a: a, b: add() }; } return a; }
		function add() { var a = mul(); while (isOp("+") || isOp("-")) { var o = next().v; a = { k: "bin", op: o, a: a, b: mul() }; } return a; }
		function mul() { var a = pow(); while (isOp("*") || isOp("/")) { var o = next().v; a = { k: "bin", op: o, a: a, b: pow() }; } return a; }
		function pow() { var a = pct(); while (isOp("^")) { next(); a = { k: "bin", op: "^", a: a, b: pct() }; } return a; }
		function pct() { var a = unary(); while (isOp("%")) { next(); a = { k: "pct", a: a }; } return a; }
		function unary() {
			if (isOp("-")) { next(); return { k: "neg", a: unary() }; }
			if (isOp("+")) { next(); return unary(); }
			return prim();
		}
		function prim() {
			var t = next();
			if (!t) throw new SyntaxError("The formula ends too early.");
			if (t.type === "num") return { k: "num", v: t.v };
			if (t.type === "str") return { k: "str", v: t.v };
			if (t.type === "bool") return { k: "bool", v: t.v };
			if (t.type === "err") return { k: "err", v: t.v };
			if (t.type === "ref") return refNode(t);
			if (t.type === "sref") return { k: "sref", table: t.v.table, spec: t.v.spec };
			if (t.type === "name") return { k: "name", v: t.v };
			if (t.type === "(") { var e = cmp(); expect(")"); return e; }
			if (t.type === "func") {
				t = { v: normFn(t.v) };
				expect("(");
				var args = [];
				if (peek() && peek().type === ")") { next(); return { k: "call", name: t.v, args: args }; }
				for (;;) {
					if (peek() && (peek().type === "," || peek().type === ";")) args.push({ k: "missing" });
					else if (peek() && peek().type === ")") { args.push({ k: "missing" }); next(); break; }
					else args.push(cmp());
					var sep = next();
					if (!sep) throw new SyntaxError("Expected a closing bracket");
					if (sep.type === ")") break;
					if (sep.type !== "," && sep.type !== ";") throw new SyntaxError("Expected , or ) in " + t.v + "()");
				}
				return { k: "call", name: t.v, args: args };
			}
			if (t.type === "op" && t.v === "{") {
				var rowsA = [[]];
				for (;;) {
					var x = next(); if (!x) throw new SyntaxError("Expected } to close the array.");
					var neg = false;
					if (x.type === "op" && x.v === "-") { neg = true; x = next(); }
					else if (x.type === "op" && x.v === "+") x = next();
					if (!x) throw new SyntaxError("Expected } to close the array.");
					var v0;
					if (x.type === "num") v0 = neg ? -x.v : x.v; else if (x.type === "str") v0 = x.v; else if (x.type === "bool") v0 = x.v; else if (x.type === "err") v0 = err(x.v);
					else throw new SyntaxError("Arrays can only hold numbers, text, TRUE / FALSE and errors.");
					rowsA[rowsA.length - 1].push(v0);
					var sp = next(); if (!sp) throw new SyntaxError("Expected } to close the array.");
					if (sp.type === "op" && sp.v === "}") break;
					if (sp.type === ",") continue;
					if (sp.type === ";") { rowsA.push([]); continue; }
					throw new SyntaxError("Unexpected “" + (sp.raw || sp.v) + "” in an array.");
				}
				var w0 = rowsA[0].length; if (rowsA.some(function (r) { return r.length !== w0; })) throw new SyntaxError("Every row of an array needs the same number of values.");
				return { k: "arr", v: rowsA };
			}
			throw new SyntaxError("Unexpected “" + (t.raw || t.v) + "”");
		}
		if (!toks.length) throw new SyntaxError("The formula is empty.");
		var ast = cmp();
		if (p < toks.length) throw new SyntaxError("Unexpected “" + (toks[p].raw || toks[p].v) + "”");
		return ast;
	}
	function walk(ast, fn) { if (!ast) return; fn(ast); if (ast.a) walk(ast.a, fn); if (ast.b) walk(ast.b, fn); if (ast.args) ast.args.forEach(function (x) { walk(x, fn); }); }
	function refsOf(ast) { var out = []; walk(ast, function (n) { if (n.k === "ref") out.push({ sheet: n.sheet, g: n.g }); }); return out; }
	// function names this engine does not know, and names that are not LET variables / defined names (known(name) -> true)
	function unknownFunctions(ast, known) {
		var out = [], bound = {};
		walk(ast, function (n) { if (n.k === "call" && (n.name === "LET" || n.name === "LAMBDA")) n.args.forEach(function (x, i) { if (x.k === "name" && (n.name === "LAMBDA" ? i < n.args.length - 1 : i % 2 === 0 && i < n.args.length - 1)) bound[x.v.toUpperCase()] = 1; }); });
		walk(ast, function (n) {
			if (n.k === "call" && !FN[n.name] && !LAZY[n.name] && out.indexOf(n.name) < 0) out.push(n.name);
			if (n.k === "name" && !bound[n.v.toUpperCase()] && !(known && known(n.v)) && out.indexOf(n.v) < 0) out.push(n.v);
		});
		return out;
	}

	/* ---------- evaluation ---------- */
	// Values: number | string | boolean | null (blank) | Err | Range (a reference) | Arr (an array, from {1,2;3,4}, a range used in a
	// calculation, or a function such as SORT / FILTER / SEQUENCE). A formula whose result is an array "spills" into the cells below
	// and to the right (Calc does that); a formula from an older file that is not an array formula takes the value in its own row or
	// column instead (implicit intersection, like Excel).
	function Range(sheet, g, ctx) { this.sheet = sheet; this.g = g; this.ctx = ctx; }
	Range.prototype.isCell = function () { return this.g.s.r === this.g.e.r && this.g.s.c === this.g.e.c; };
	Range.prototype.each = function (fn) {
		var g = this.g, b = this.ctx.bounds ? this.ctx.bounds(this.sheet) : null;
		var r2 = g.e.r, c2 = g.e.c;
		if (b) { r2 = Math.min(r2, b.r); c2 = Math.min(c2, b.c); }
		for (var r = g.s.r; r <= r2; r++) for (var c = g.s.c; c <= c2; c++) { if (fn(this.ctx.get(this.sheet, r, c), r, c) === false) return; }
	};
	// the rows / columns actually read when the range is used as an array: a range reaching far past the data (A:A, A2:A1048576)
	// is cut at the last row / column with data, so two such ranges keep the same size
	Range.prototype.box = function () {
		var g = this.g, b = this.ctx.bounds ? this.ctx.bounds(this.sheet) : null, r2 = g.e.r, c2 = g.e.c;
		if (b) { if (r2 > b.r + 1000) r2 = Math.max(g.s.r, b.r); if (c2 > b.c + 200) c2 = Math.max(g.s.c, b.c); }
		return { r1: g.s.r, r2: r2, c1: g.s.c, c2: c2 };
	};
	Range.prototype.toArr = function () {
		var B = this.box(), rows = [];
		if ((B.r2 - B.r1 + 1) * (B.c2 - B.c1 + 1) > 5e6) throw new RangeError("That range is too big to use as an array.");
		for (var r = B.r1; r <= B.r2; r++) { var row = []; for (var c = B.c1; c <= B.c2; c++) row.push(this.ctx.get(this.sheet, r, c)); rows.push(row); }
		return new Arr(rows);
	};
	function Arr(rows) { this.rows = rows; this.h = rows.length; this.w = rows.length ? rows[0].length : 0; }
	Arr.prototype.each = function (fn) { for (var i = 0; i < this.h; i++) for (var j = 0; j < this.w; j++) if (fn(this.rows[i][j], i, j) === false) return; };
	Arr.prototype.at = function (i, j) { var ii = this.h === 1 ? 0 : i, jj = this.w === 1 ? 0 : j; return ii < this.h && jj < this.w ? this.rows[ii][jj] : E["#N/A"]; };
	function isMulti(x) { return (x instanceof Range && !x.isCell()) || (x instanceof Arr && (x.h > 1 || x.w > 1)); }
	function toArr(x) { if (x instanceof Arr) return x; if (x instanceof Range) return x.toArr(); return new Arr([[x]]); }
	function mapArr(a, fn) { return new Arr(a.rows.map(function (row, i) { return row.map(function (v, j) { return fn(v, i, j); }); })); }
	// element-wise over arrays of any size: a single row / column / value is repeated, cells outside the smaller array are #N/A
	function broadcast(list, fn) {
		var arrs = list.map(toArr), h = 1, w = 1;
		arrs.forEach(function (a) { if (a.h > h) h = a.h; if (a.w > w) w = a.w; });
		var rows = [];
		for (var i = 0; i < h; i++) { var row = []; for (var j = 0; j < w; j++) row.push(fn.apply(null, arrs.map(function (a) { return a.at(i, j); }))); rows.push(row); }
		return new Arr(rows);
	}
	// implicit intersection: a range in a place that wants one value takes the cell in the formula's own row (a column range) or column (a row range)
	function intersect(x, ctx) {
		var g = x.g;
		if (ctx && ctx.r != null) {
			if (g.s.c === g.e.c && ctx.r >= g.s.r && ctx.r <= g.e.r) return x.ctx.get(x.sheet, ctx.r, g.s.c);
			if (g.s.r === g.e.r && ctx.c >= g.s.c && ctx.c <= g.e.c) return x.ctx.get(x.sheet, g.s.r, ctx.c);
		}
		return E["#VALUE!"];
	}
	function scalar(x) {
		if (x instanceof Range) { if (x.isCell()) return x.ctx.get(x.sheet, x.g.s.r, x.g.s.c); return intersect(x, x.ctx.cur); }
		if (x instanceof Arr) return x.h && x.w ? x.rows[0][0] : E["#VALUE!"];
		return x;
	}
	function num(x) {
		if (x instanceof Range || x instanceof Arr) x = scalar(x);
		if (isErr(x)) return x;
		if (x == null) return 0;
		if (typeof x === "number") return x;
		if (typeof x === "boolean") return x ? 1 : 0;
		var t = String(x).trim(); if (t === "") return E["#VALUE!"];
		var n = parseNumberText(t); if (n) return n.v;
		var d = dateText(t); return d != null ? d : E["#VALUE!"];
	}
	// "2026-01-15", "1/15/2026", "15 Jan 2026", "12:30", "2026-01-15 08:00" -> serial number (null when it is not a date / time)
	var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
	function ymdSerial(y, m, d) { var t = Date.UTC(y, m - 1, d); var s = (t - Date.UTC(1899, 11, 30)) / 864e5; return s < 61 ? s - 1 : s; }
	function timeText(t) {
		var m = /^(\d{1,4}):(\d{2})(?::(\d{2}(?:\.\d+)?))?\s*([ap](?:\.?m\.?)?)?$/i.exec(t) || /^(\d{1,2})()()\s*([ap]\.?m\.?)$/i.exec(t);
		if (!m) return null;
		var h = +m[1], mi = +m[2], se = m[3] ? +m[3] : 0;
		if (m[4]) { if (h > 12) return null; var pm = /^p/i.test(m[4]); if (h === 12) h = 0; if (pm) h += 12; }
		if (mi > 59 || se >= 60) return null;   // "25:00" is a length of time, like in Excel
		return (h * 3600 + mi * 60 + se) / 86400;
	}
	function dateText(t) {
		t = String(t).trim(); var m, y, mo, d, rest = "";
		if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[ T](.+))?$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4] || ""; }
		else if ((m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?:\s+(.+))?$/.exec(t))) { mo = +m[1]; d = +m[2]; y = +m[3]; if (y < 100) y += y < 30 ? 2000 : 1900; rest = m[4] || ""; if (mo > 12 && d <= 12) { var x0 = mo; mo = d; d = x0; } }
		else if ((m = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s,-]+(\d{2,4})(?:\s+(.+))?$/.exec(t)) && MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) { d = +m[1]; mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1; y = +m[3]; if (y < 100) y += y < 30 ? 2000 : 1900; rest = m[4] || ""; }
		else if ((m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})(?:\s+(.+))?$/.exec(t)) && MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) { mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; d = +m[2]; y = +m[3]; if (y < 100) y += y < 30 ? 2000 : 1900; rest = m[4] || ""; }
		else { var tt = timeText(t); return tt; }
		var dt = new Date(Date.UTC(y, mo - 1, d));
		if (mo < 1 || mo > 12 || dt.getUTCDate() !== d || y < 1900 || y > 9999) return null;
		var s = ymdSerial(y, mo, d);
		if (rest) { var tm = timeText(rest); if (tm == null) return null; s += tm; }
		return s;
	}
	function fmtGeneral(v) {
		if (typeof v !== "number") return String(v);
		if (!isFinite(v)) return "#NUM!";
		if (v === 0) return "0";
		var a = Math.abs(v);
		if (a >= 1e11 || a < 1e-9) { var e = v.toExponential(5).replace(/\.?0+e/, "e").replace(/e\+?(-?)(\d)$/, "E$10$2").replace(/e\+?/, "E+").replace("E+-", "E-"); return e; }
		var s = String(+v.toPrecision(11));
		if (/e/.test(s)) s = v.toFixed(10).replace(/\.?0+$/, "");
		return s;
	}
	function txt(x) {
		if (x instanceof Range || x instanceof Arr) x = scalar(x);
		if (isErr(x)) return x;
		if (x == null) return "";
		if (typeof x === "boolean") return x ? "TRUE" : "FALSE";
		if (typeof x === "number") return fmtGeneral(x);
		return String(x);
	}
	function bool(x) {
		if (x instanceof Range || x instanceof Arr) x = scalar(x);
		if (isErr(x)) return x;
		if (x == null) return false;
		if (typeof x === "boolean") return x;
		if (typeof x === "number") return x !== 0;
		var u = String(x).toUpperCase(); if (u === "TRUE") return true; if (u === "FALSE") return false;
		return E["#VALUE!"];
	}
	function typeRank(x) { return typeof x === "number" ? 0 : typeof x === "string" ? 1 : typeof x === "boolean" ? 2 : 3; }
	function compare(a, b) {
		if (a == null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
		if (b == null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
		var ta = typeRank(a), tb = typeRank(b);
		if (ta !== tb) return ta < tb ? -1 : 1;
		if (ta === 1) { a = a.toLowerCase(); b = b.toLowerCase(); }
		return a < b ? -1 : a > b ? 1 : 0;
	}
	function roundHalfAway(x, d) {
		d = Math.trunc(d);
		if (!isFinite(x)) return x;
		var s = x < 0 ? -1 : 1, a = Math.abs(x);
		var r = Number(Math.round(Number(a + "e" + d)) + "e" + (-d));
		if (!isFinite(r)) { var f = Math.pow(10, d); r = Math.round(a * f) / f; }
		return s * r;
	}
	// Each argument is either a Range / Arr or a scalar. Excel rules: numbers inside ranges and arrays are counted, text and
	// TRUE/FALSE inside them are skipped; typed-in arguments are converted ("3" -> 3, TRUE -> 1), other text = #VALUE!.
	function numbersOf(args, opts) {
		var out = [], e = null;
		for (var i = 0; i < args.length && !e; i++) {
			var a = args[i];
			if (a instanceof Range || a instanceof Arr) a.each(function (v) { if (isErr(v)) { e = v; return false; } if (typeof v === "number") out.push(v); });
			else if (a === undefined) continue;
			else if (isErr(a)) e = a;
			else if (typeof a === "number") out.push(a);
			else if (typeof a === "boolean") out.push(a ? 1 : 0);
			else if (a == null) { if (!opts || !opts.skipBlank) out.push(0); }
			else { var n = parseNumberText(a); if (n) out.push(n.v); else if (!opts || !opts.lenient) e = E["#VALUE!"]; }
		}
		return e || out;
	}
	function binScalar(op, a, b) {
		if (isErr(a)) return a; if (isErr(b)) return b;
		if (op === "&") { var ta = txt(a), tb = txt(b); return isErr(ta) ? ta : isErr(tb) ? tb : ta + tb; }
		if (op === "=" || op === "<>" || op === "<" || op === ">" || op === "<=" || op === ">=") {
			var c = compare(a, b);
			return op === "=" ? c === 0 : op === "<>" ? c !== 0 : op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0;
		}
		var p = num(a), q = num(b);
		if (isErr(p)) return p; if (isErr(q)) return q;
		var r;
		if (op === "+") r = p + q; else if (op === "-") r = p - q; else if (op === "*") r = p * q;
		else if (op === "/") { if (q === 0) return E["#DIV/0!"]; r = p / q; }
		else if (op === "^") { if (p === 0 && q === 0) return E["#NUM!"]; r = Math.pow(p, q); }
		return isFinite(r) ? r : E["#NUM!"];
	}
	var FN = {}, LAZY = {}, VOLATILE = { NOW: 1, TODAY: 1, RAND: 1, RANDBETWEEN: 1, RANDARRAY: 1, OFFSET: 1, INDIRECT: 1 };
	var FUNCTIONS = [];
	function refreshFunctions() { FUNCTIONS.length = 0; Object.keys(FN).concat(Object.keys(LAZY)).sort().forEach(function (k) { FUNCTIONS.push(k); }); return FUNCTIONS; }
	function Env(parent) { this.p = parent; this.v = {}; }
	Env.prototype.get = function (n) { var e = this; n = n.toUpperCase(); while (e) { if (n in e.v) return { v: e.v[n] }; e = e.p; } return null; };
	function evaluate(ast, ctx) {
		var cur = { r: ctx.r, c: ctx.c };
		var self = Object.create(ctx); self.cur = cur;
		function ev(n, env) {
			switch (n.k) {
				case "num": case "str": case "bool": return n.v;
				case "err": return err(n.v);
				case "arr": return new Arr(n.v);
				case "missing": return undefined;
				case "name": {
					var b = env && env.get(n.v); if (b) return b.v;
					if (ctx.name) { var nv = ctx.name(n.v, self); if (nv !== undefined) return nv; }
					throw new Unknown(n.v);
				}
				case "ref": {
					var sh = n.sheet == null ? ctx.sheet : n.sheet;
					if (ctx.hasSheet && !ctx.hasSheet(sh)) return E["#REF!"];
					if (n.spill) { var sg = ctx.spillRange ? ctx.spillRange(sh, n.g.s.r, n.g.s.c) : null; return sg ? new Range(sh, sg, self) : E["#REF!"]; }
					return new Range(sh, n.g, self);
				}
				case "sref": { var sr = ctx.sref ? ctx.sref(n.table, n.spec, self) : null; return sr ? new Range(sr.sheet, sr.g, self) : E["#REF!"]; }
				case "neg": case "pct": {
					var a0 = ev(n.a, env), f0 = function (x) { var y = num(x); return isErr(y) ? y : n.k === "neg" ? -y : y / 100; };
					return isMulti(a0) ? mapArr(toArr(a0), f0) : f0(scalar(a0));
				}
				case "bin": {
					var a = ev(n.a, env), b2 = ev(n.b, env);
					if (isMulti(a) || isMulti(b2)) return broadcast([a, b2], function (x, y) { return binScalar(n.op, x, y); });
					return binScalar(n.op, scalar(a), scalar(b2));
				}
				case "call": {
					if (LAZY[n.name]) return LAZY[n.name](n.args, function (x, e2) { return ev(x, e2 === undefined ? env : e2); }, self, env);
					var f = FN[n.name];
					if (!f) throw new Unknown(n.name);
					return f(n.args.map(function (x) { return x.k === "missing" ? undefined : ev(x, env); }), self);
				}
			}
			return E["#VALUE!"];
		}
		var out = ev(ast, null);
		if (out instanceof Range) out = out.isCell() ? out.ctx.get(out.sheet, out.g.s.r, out.g.s.c) : (ctx.dyn ? out.toArr() : intersect(out, cur));
		if (out instanceof Arr) {
			if (out.h === 1 && out.w === 1) out = out.rows[0][0];
			else if (!ctx.dyn) out = out.h && out.w ? out.rows[0][0] : E["#VALUE!"];
			else out = mapArr(out, function (v) { return v == null ? 0 : (typeof v === "number" && !isFinite(v)) ? E["#NUM!"] : v; });
		}
		if (out === undefined || out == null) out = 0;
		if (typeof out === "number" && !isFinite(out)) out = E["#NUM!"];
		return out;
	}
	// One-shot helper: evaluate a formula text with a get(sheet, r, c) function. opts: {r, c (the formula's cell), dyn (keep arrays)}
	function calc(formula, get, sheet, opts) {
		var ast = parse(String(formula).replace(/^=/, ""));
		var o = opts || {};
		return evaluate(ast, { get: get, sheet: sheet || "Sheet1", r: o.r, c: o.c, dyn: !!o.dyn, now: o.now, bounds: o.bounds, name: o.name, sref: o.sref });
	}

	/* ---------- insert / delete rows and columns: rewrite references ---------- */
	// op = {axis: "r"|"c", at (0-based first row/column affected), n (> 0 insert n before `at`, < 0 delete -n starting at `at`),
	//       sheet (name of the sheet being changed), here (name of the sheet the formula lives on)}
	function shiftIdx(i, op) {
		if (op.n > 0) return i >= op.at ? i + op.n : i;
		var d = -op.n;
		if (i < op.at) return i;
		if (i >= op.at + d) return i - d;
		return null;
	}
	function shiftRange(g, op, whole) {
		var key = op.axis === "r" ? "r" : "c";
		if ((whole === "c" && key === "r") || (whole === "r" && key === "c")) return g;
		var s = g.s[key], e = g.e[key], s2, e2;
		if (op.n > 0) { s2 = s >= op.at ? s + op.n : s; e2 = e >= op.at ? e + op.n : e; }
		else {
			var d = -op.n, lo = op.at, hi = op.at + d - 1;
			if (s >= lo && e <= hi) return null;
			s2 = s < lo ? s : (s > hi ? s - d : lo);
			e2 = e < lo ? e : (e > hi ? e - d : lo - 1);
			if (e2 < s2) return null;
		}
		var out = { s: { r: g.s.r, c: g.s.c }, e: { r: g.e.r, c: g.e.c } };
		out.s[key] = s2; out.e[key] = e2;
		return out;
	}
	function refText(raw, g, whole, single) {
		var m;
		var abs = function (part) { return { ac: /^\$/.test(part), ar: /\$\d/.test(part) }; };
		var parts = raw.split(":");
		if (whole === "c") { m = /^(\$?)[A-Za-z]+:(\$?)[A-Za-z]+$/.exec(raw); return m[1] + colName(g.s.c) + ":" + m[2] + colName(g.e.c); }
		if (whole === "r") { m = /^(\$?)\d+:(\$?)\d+$/.exec(raw); return m[1] + (g.s.r + 1) + ":" + m[2] + (g.e.r + 1); }
		var A = abs(parts[0]);
		if (single) return a1(g.s.r, g.s.c, A.ar, A.ac);
		var B = abs(parts[1]);
		return a1(g.s.r, g.s.c, A.ar, A.ac) + ":" + a1(g.e.r, g.e.c, B.ar, B.ac);
	}
	function adjust(formula, op) {
		var toks;
		try { toks = tokenize(formula); } catch (e) { return formula; }
		var out = "", changed = false;
		toks.forEach(function (t) {
			if (t.type !== "ref") { out += t.raw; return; }
			var sheet = t.v.sheet == null ? op.here : t.v.sheet;
			if (sheet !== op.sheet) { out += t.raw; return; }
			var node; try { node = refNode(t); } catch (e) { out += t.raw; return; }
			var g2 = shiftRange(node.g, op, node.whole);
			var prefix = t.raw.slice(0, t.raw.length - t.v.text.length);
			if (!g2) { out += prefix + "#REF!"; changed = true; return; }
			var txt2 = refText(t.v.text, g2, node.whole, node.single);
			if (txt2 !== t.v.text) changed = true;
			out += prefix + txt2;
		});
		return changed ? out : formula;
	}
	// Rewrite references after a sheet is renamed.
	function renameSheetRefs(formula, from, to) {
		var toks; try { toks = tokenize(formula); } catch (e) { return formula; }
		var q = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(to) && !parseA1(to) ? to : "'" + to.replace(/'/g, "''") + "'";
		return toks.map(function (t) { return t.type === "ref" && t.v.sheet === from ? q + "!" + t.v.text : t.raw; }).join("");
	}

	/* ---------- charts and drawings follow every change (2026-12-21) ----------
	   ops = what was done to rows, columns and sheets since the file was opened, in order:
	   {t:"shift", sheet, axis:"r"|"c", at, n, grow:[{c1,c2,r0}]} | {t:"ren", from, to} | {t:"del", sheet} | {t:"move", from:{sheet,g}, dr, dc, to}
	   They are applied to the ORIGINAL references of the file's charts when drawing and when saving, so a chart is never dropped. */
	function chartRef(f, ops) {
		(ops || []).forEach(function (o) {
			if (o.t === "ren") f = renameSheetRefs(f, o.from, o.to);
			else if (o.t === "move") f = api.moveRefs ? api.moveRefs(f, o.from, o.dr, o.dc, "", o.to) : f;
			else if (o.t === "del") { try { f = tokenize(f).map(function (t) { return t.type === "ref" && t.v.sheet === o.sheet ? "#REF!" : t.raw; }).join(""); } catch (e) { /* as it was */ } }
			else {
				var at = o.at;
				// rows added right under the last data row of a table: a series that stopped there takes them in, like Excel
				if (o.n > 0 && o.axis === "r" && o.grow && o.grow.length) {
					var tk = null; try { tk = tokenize(f).filter(function (t) { return t.type === "ref"; }); } catch (e) { tk = null; }
					if (tk && tk.length === 1 && tk[0].v.sheet === o.sheet) { var g = null; try { g = refNode(tk[0]).g; } catch (e) { g = null; } if (g && g.e.r === at - 1 && g.e.r > g.s.r && o.grow.some(function (z) { return g.s.c >= z.c1 && g.e.c <= z.c2 && g.s.r >= z.r0; })) at--; }
				}
				f = adjust(f, { axis: o.axis, at: at, n: o.n, sheet: o.sheet, here: "" });
			}
		});
		return f;
	}
	// the formulas Excel works out again every time a file is opened (TODAY, NOW, RAND, OFFSET...) -> [{si, r, c}]
	function volatileCells(book) {
		var out = [], re = new RegExp("(?:^|[^A-Z0-9_.])(?:" + Object.keys(VOLATILE).join("|") + ")\\(", "i");
		book.SheetNames.forEach(function (n, s) { var d = book.Sheets[n]["!data"] || []; for (var r = 0; r < d.length; r++) { var row = d[r]; if (row) for (var c = 0; c < row.length; c++) if (row[c] && row[c].f && re.test(String(row[c].f).replace(/"[^"]*"/g, '""'))) out.push({ si: s, r: r, c: c }); } });
		return out;
	}
	// the row / column changes of one sheet, by the name it had in the file
	function sheetShifts(name, ops) {
		var cur = name, out = [];
		(ops || []).forEach(function (o) { if (o.t === "ren") { if (o.from === cur) cur = o.to; } else if (o.t === "shift" && o.sheet === cur) out.push(o); });
		return out;
	}
	// one edge of a drawing: i = row / column, off = how far into it. The end edge stays when rows go in exactly at it.
	function shiftEdge(i, off, at, n, end) {
		if (n > 0) return i > at || (i === at && !(end && !off)) ? [i + n, off] : [i, off];
		if (i >= at - n) return [i + n, off];
		return i >= at ? [at, 0] : [i, off];
	}
	// from / to = {r, ro, c, co}; edit = Excel's "move and size" (twoCell), "move" (oneCell) or "don't move" (absolute)
	function moveAnchor(from, to, edit, shifts) {
		if (!from || edit === "absolute") return { from: from, to: to };
		var a = Object.assign({}, from), b = to ? Object.assign({}, to) : null;
		shifts.forEach(function (o) {
			var k = o.axis, q = k + "o", i0 = a[k], x = shiftEdge(a[k], a[q], o.at, o.n, false); a[k] = x[0]; a[q] = x[1];
			if (!b) return;
			if (edit === "oneCell") { b[k] += a[k] - i0; return; }
			var y = shiftEdge(b[k], b[q], o.at, o.n, true); b[k] = y[0]; b[q] = y[1];
			if (b[k] < a[k]) b[k] = a[k];
		});
		return { from: a, to: b };
	}
	function patchDrawing(xml, shifts) {
		if (!shifts || !shifts.length) return xml;
		return xml.replace(/<((?:\w+:)?)(twoCell|oneCell)Anchor\b([^>]*)>([\s\S]*?)<\/\1\2Anchor>/g, function (m, ns, kind, at, body) {
			var ed = /\beditAs="(\w+)"/.exec(at), edit = kind === "oneCell" ? "oneCell" : ed ? ed[1] : "twoCell", num = function (b, t) { var q = new RegExp("<(?:\\w+:)?" + t + ">\\s*(-?\\d+)\\s*<").exec(b); return q ? +q[1] : 0; };
			var get = function (t) { var q = new RegExp("<" + ns + t + ">([\\s\\S]*?)</" + ns + t + ">").exec(body); return q ? { c: num(q[1], "col"), co: num(q[1], "colOff"), r: num(q[1], "row"), ro: num(q[1], "rowOff") } : null; };
			var r = moveAnchor(get("from"), get("to"), edit, shifts), put = function (t, p) { if (p) body = body.replace(new RegExp("<" + ns + t + ">[\\s\\S]*?</" + ns + t + ">"), function () { return "<" + ns + t + "><" + ns + "col>" + p.c + "</" + ns + "col><" + ns + "colOff>" + p.co + "</" + ns + "colOff><" + ns + "row>" + p.r + "</" + ns + "row><" + ns + "rowOff>" + p.ro + "</" + ns + "rowOff></" + ns + t + ">"; }); };
			put("from", r.from); put("to", r.to);
			return "<" + ns + kind + "Anchor" + at + ">" + body + "</" + ns + kind + "Anchor>";
		});
	}

	/* ---------- version history: which saved versions to keep ----------
	   list = [{id, t, size, pin}] of ONE spreadsheet, any order. Everything of the last day, then one an hour for a week, one a day for
	   three months, one a week after that; starred ones and the newest always stay; then the oldest go until the rest fits maxBytes. */
	function versionsToDrop(list, now, maxBytes) {
		var l = list.slice().sort(function (a, b) { return b.t - a.t; }), seen = {}, drop = [], keep = [];
		l.forEach(function (v, i) {
			if (!i || v.pin) { keep.push(v); return; }
			var age = now - v.t, k = age < 864e5 ? "v" + v.id : age < 7 * 864e5 ? "h" + Math.floor(v.t / 36e5) : age < 90 * 864e5 ? "d" + Math.floor(v.t / 864e5) : "w" + Math.floor(v.t / 6048e5);
			if (seen[k]) drop.push(v.id); else { seen[k] = 1; keep.push(v); }
		});
		var total = keep.reduce(function (n, v) { return n + (v.size || 0); }, 0);
		for (var j = keep.length - 1; j > 0 && total > maxBytes; j--) { if (keep[j].pin) continue; total -= keep[j].size || 0; drop.push(keep[j].id); }
		return drop;
	}

	/* ---------- cell values ---------- */
	function cellValue(cell) {
		if (!cell) return null;
		switch (cell.t) {
			case "n": return typeof cell.v === "number" ? cell.v : null;
			case "s": case "str": return cell.v == null ? "" : String(cell.v);
			case "b": return !!cell.v;
			case "e": return err(ERRCODE[cell.v] || cell.w || "#VALUE!");
			case "d": return cell.v instanceof Date ? dateToSerial(cell.v) : null;
			default: return null;
		}
	}
	function dateToSerial(d) { return (d.getTime() - Date.UTC(1899, 11, 30)) / 864e5; }
	function resultCell(v, old) {
		var c = { f: old && old.f };
		if (old && old.z && typeof v === "number") c.z = old.z;
		if (old && old.s) c.s = old.s;
		if (old && old.xs != null) { c.xs = old.xs; if (old.xz) c.xz = old.xz; }
		if (old && old.ml) c.ml = old.ml;
		if (isErr(v)) { c.t = "e"; c.v = ERRNUM[v.code] != null ? ERRNUM[v.code] : 15; c.w = v.code; }
		else if (typeof v === "number") { c.t = "n"; c.v = v; }
		else if (typeof v === "boolean") { c.t = "b"; c.v = v; }
		else { c.t = "s"; c.v = v == null ? "" : String(v); }
		if (!c.f) delete c.f;
		return c;
	}

	/* ---------- dependency index + recalculation ---------- */
	// book = {sheets: [{name, data: [[cell, ...], ...]}], names (optional): {NAME: "Sheet1!$A$1:$A$9"}, tables (optional): [{name, sheet,
	// g (the whole table incl. header / total rows), header (bool), totals (bool), cols: [column names]}]}. Calc reads book.sheets each time.
	// Spills: a dynamic formula (typed here, or an array formula in the file) whose result is an array writes it into the cells below /
	// right; those cells get sp: 1 and belong to the formula (this.spilledBy). A value in the way gives #SPILL!.
	function Calc(book) { this.book = book; this.reindex(); }
	Calc.prototype.sheetIndex = function (name) {
		var ss = this.book.sheets;
		for (var i = 0; i < ss.length; i++) if (ss[i].name === name) return i;
		var low = String(name).toLowerCase();
		for (var j = 0; j < ss.length; j++) if (ss[j].name.toLowerCase() === low) return j;
		return -1;
	};
	Calc.prototype.reindex = function () {
		this.entries = {}; this.single = {}; this.ranges = {}; this.count = 0; this.vol = {};
		this.spills = {}; this.spilledBy = {}; this.blocked = {}; this.pending = []; this.nameAst = {};
		var ss = this.book.sheets;
		for (var si = 0; si < ss.length; si++) {
			var data = ss[si].data || [];
			for (var r = 0; r < data.length; r++) {
				var row = data[r]; if (!row) continue;
				for (var c = 0; c < row.length; c++) {
					var cell = row[c]; if (!cell || !cell.f) continue;
					var own = colName(c) + (r + 1), F = cell.F ? String(cell.F).replace(/\$/g, "") : null, dyn = !!cell.da || (F != null && F.split(":")[0] === own);
					this.add(si, r, c, cell.f, dyn);
					if (dyn && F && F.indexOf(":") > 0) {         // an array formula from the file: its other cells are its spill
						var g = parseRange(F); if (!g) continue;
						var k = this.key(si, r, c), h = g.e.r - g.s.r + 1, w = g.e.c - g.s.c + 1;
						this.spills[k] = { si: si, r: r, c: c, h: h, w: w };
						for (var i = 0; i < h; i++) for (var j = 0; j < w; j++) if (i || j) { var gc = (data[r + i] || [])[c + j]; if (gc && !gc.f) { gc.sp = 1; this.spilledBy[this.key(si, r + i, c + j)] = k; } }
					}
				}
			}
		}
	};
	Calc.prototype.key = function (si, r, c) { return si + ":" + r + ":" + c; };
	Calc.prototype.tableList = function () { var t = this.book.tables; return typeof t === "function" ? t() : (t || []); };
	Calc.prototype.findTable = function (name, si, r, c) {
		var list = this.tableList(), self = this;
		for (var i = 0; i < list.length; i++) {
			var t = list[i];
			if (name ? String(t.name).toLowerCase() === String(name).toLowerCase() : (self.sheetIndex(t.sheet) === si && r >= t.g.s.r && r <= t.g.e.r && c >= t.g.s.c && c <= t.g.e.c)) return t;
		}
		return null;
	};
	Calc.prototype.nameRef = function (n) {
		var nm = this.book.names; if (typeof nm === "function") nm = nm();
		if (!nm) return null;
		var ref = nm[String(n).toUpperCase()];
		if (ref == null) return null;
		if (!this.nameAst[ref]) { try { this.nameAst[ref] = parse(String(ref).replace(/^=/, "")); } catch (e) { this.nameAst[ref] = { k: "err", v: "#NAME?" }; } }
		return this.nameAst[ref];
	};
	Calc.prototype.add = function (si, r, c, f, dyn) {
		var k = this.key(si, r, c), self = this, ent = { si: si, r: r, c: c, f: f, ast: null, refs: [], unknown: [], bad: null, dyn: !!dyn };
		if (this.entries[k]) this.remove(si, r, c, true);
		try { ent.ast = parse(f); ent.unknown = unknownFunctions(ent.ast, function (n) { return !!self.nameRef(n); }); } catch (e) { ent.bad = e.message || "Unreadable formula"; }
		var link = function (sheetName, g) {
			var tsi = sheetName == null ? si : self.sheetIndex(sheetName);
			if (tsi < 0) return;
			var ref = { si: tsi, g: g, ent: ent };
			ent.refs.push(ref);
			var sz = (g.e.r - g.s.r + 1) * (g.e.c - g.s.c + 1);
			if (sz <= 64) { for (var rr = g.s.r; rr <= g.e.r; rr++) for (var cc = g.s.c; cc <= g.e.c; cc++) { var kk = self.key(tsi, rr, cc); (self.single[kk] = self.single[kk] || []).push(ent); } ref.small = true; }
			else (self.ranges[tsi] = self.ranges[tsi] || []).push(ref);
		};
		if (ent.ast) walk(ent.ast, function (n) {
			if (n.k === "ref") {
				if (n.spill) link(n.sheet, { s: { r: n.g.s.r, c: n.g.s.c }, e: { r: Math.min(MAXR - 1, n.g.s.r + 5000), c: Math.min(MAXC - 1, n.g.s.c + 100) } });
				else link(n.sheet, n.g);
			}
			else if (n.k === "sref") {
				// only the part of the table the reference really reads (Table[[#This Row],[Col]] = one cell): linking the whole table made
				// every row formula depend on every cell, so one typed value recalculated the whole table (seconds on a 1,700-row one)
				var t = self.findTable(n.table, si, r, c); if (!t) return;
				var part = null; try { part = srefRange(self, n.table, n.spec, { si: si, cur: { r: r, c: c } }); } catch (x) { part = null; }
				link(t.sheet, part ? part.g : t.g);
			}
			else if (n.k === "name") { var na = self.nameRef(n.v); if (na) refsOf(na).forEach(function (x) { link(x.sheet, x.g); }); }
			else if (n.k === "call" && VOLATILE[n.name]) self.vol[k] = ent;
		});
		this.entries[k] = ent; this.count++;
		return ent;
	};
	// keep: the formula is replaced right away (add), so its spill stays until the new result is known
	Calc.prototype.remove = function (si, r, c, keep) {
		var k = this.key(si, r, c), ent = this.entries[k], self = this;
		if (!ent) return;
		delete this.entries[k]; delete this.vol[k]; this.count--;
		ent.refs.forEach(function (ref) {
			if (ref.small) { for (var rr = ref.g.s.r; rr <= ref.g.e.r; rr++) for (var cc = ref.g.s.c; cc <= ref.g.e.c; cc++) { var kk = self.key(ref.si, rr, cc), a = self.single[kk]; if (a) { var i = a.indexOf(ent); if (i >= 0) a.splice(i, 1); if (!a.length) delete self.single[kk]; } } }
			else { var l = self.ranges[ref.si]; if (l) { var j = l.indexOf(ref); if (j >= 0) l.splice(j, 1); } }
		});
		if (!keep) { this.clearSpill(k, null); delete this.blocked[k]; }
	};
	// empty the spilled cells of anchor k that are outside rect `keep` ({h, w} from the anchor) -> pending changes
	Calc.prototype.clearSpill = function (k, keep) {
		var sp = this.spills[k]; if (!sp) return [];
		var out = [];
		for (var i = 0; i < sp.h; i++) for (var j = 0; j < sp.w; j++) {
			if (!i && !j) continue;
			if (keep && i < keep.h && j < keep.w) continue;
			var kk = this.key(sp.si, sp.r + i, sp.c + j);
			if (this.spilledBy[kk] !== k) continue;
			delete this.spilledBy[kk];
			var old = this.getCell(sp.si, sp.r + i, sp.c + j);
			if (old && old.sp) { var stub; if (old.xs != null || old.s) { stub = { t: "z" }; if (old.xs != null) { stub.xs = old.xs; if (old.xz) { stub.xz = old.xz; stub.z = old.xz; } } if (old.s) stub.s = old.s; } this.setCell(sp.si, sp.r + i, sp.c + j, stub); }
			out.push({ si: sp.si, r: sp.r + i, c: sp.c + j });
		}
		if (keep) this.spills[k] = { si: sp.si, r: sp.r, c: sp.c, h: Math.min(sp.h, keep.h), w: Math.min(sp.w, keep.w) }; else delete this.spills[k];
		this.pending = this.pending.concat(out);
		return out;
	};
	Calc.prototype.entry = function (si, r, c) { return this.entries[this.key(si, r, c)] || null; };
	Calc.prototype.dependents = function (si, r, c) {
		var out = (this.single[this.key(si, r, c)] || []).slice(), l = this.ranges[si] || [];
		for (var i = 0; i < l.length; i++) if (inRange(l[i].g, r, c) && out.indexOf(l[i].ent) < 0) out.push(l[i].ent);
		return out;
	};
	Calc.prototype.getCell = function (si, r, c) { var d = this.book.sheets[si] && this.book.sheets[si].data, row = d && d[r]; return row ? row[c] : undefined; };
	Calc.prototype.setCell = function (si, r, c, cell) {
		var d = this.book.sheets[si].data;
		while (d.length <= r) d.push(undefined);
		if (!d[r]) d[r] = [];
		d[r][c] = cell;
	};
	// the area a spilling formula at (r, c) covers now, for the A1# reference
	Calc.prototype.spillOf = function (si, r, c) { var sp = this.spills[this.key(si, r, c)]; return sp ? { s: { r: r, c: c }, e: { r: r + sp.h - 1, c: c + sp.w - 1 } } : null; };
	// changed = [{si, r, c}] cells whose value or formula just changed (formulas already registered with add()).
	// Recalculates everything that depends on them, in dependency order. Returns {updated: [{si, r, c}], stale: [{si, r, c, unknown}],
	// cycles: n, cycleCells: [{si, r, c}], spilled: [{si, r, c}] (cells written or emptied by spills)}.
	Calc.prototype.recalc = function (changed, opts) {
		opts = opts || {};
		var self = this, dirty = {}, order = [], queue = [], all = changed.concat(this.pending);
		this.pending = [];
		all.forEach(function (p) {
			var k0 = self.key(p.si, p.r, p.c);
			if (!opts.fromSpill && self.spilledBy[k0]) { var an = self.spilledBy[k0]; delete self.spilledBy[k0]; var ae = self.entries[an]; if (ae) queue.push(ae); }
			for (var bk in self.blocked) { var b = self.blocked[bk]; if (b.si === p.si && p.r >= b.r && p.r < b.r + b.h && p.c >= b.c && p.c < b.c + b.w && self.entries[bk]) queue.push(self.entries[bk]); }
			var e = self.entry(p.si, p.r, p.c); if (e) queue.push(e);
			queue = queue.concat(self.dependents(p.si, p.r, p.c));
		});
		if (!opts.fromSpill) for (var vk in this.vol) queue.push(this.vol[vk]);
		for (var qi = 0; qi < queue.length; qi++) {
			var e = queue[qi], k = self.key(e.si, e.r, e.c);
			if (dirty[k]) continue;
			dirty[k] = e; order.push(e);
			var ds = self.dependents(e.si, e.r, e.c);
			for (var i = 0; i < ds.length; i++) if (!dirty[self.key(ds[i].si, ds[i].r, ds[i].c)]) queue.push(ds[i]);
			var sp0 = self.spills[k];       // formulas reading this one's spilled cells
			if (sp0) for (var a = 0; a < sp0.h; a++) for (var b2 = 0; b2 < sp0.w; b2++) if (a || b2) { var d2 = self.dependents(e.si, e.r + a, e.c + b2); for (var i2 = 0; i2 < d2.length; i2++) if (!dirty[self.key(d2[i2].si, d2[i2].r, d2[i2].c)]) queue.push(d2[i2]); }
			if (queue.length > 2e6) break;
		}
		order = this.topo(order, dirty);
		var state = {}, updated = [], stale = [], cycles = 0, cycleCells = [], bmemo = {}, spilled = [], now = opts.now != null ? opts.now : Date.now();
		var sheetName = function (si) { return self.book.sheets[si].name; };
		var ctx = {
			sheet: null, now: now, dyn: false,
			hasSheet: function (n) { return self.sheetIndex(n) >= 0; },
			bounds: function (n) { if (bmemo[n]) return bmemo[n]; var si = self.sheetIndex(n), d = self.book.sheets[si].data || []; var mc = 0; for (var i = 0; i < d.length; i++) if (d[i] && d[i].length > mc) mc = d[i].length; return (bmemo[n] = { r: d.length - 1, c: mc - 1 }); },
			get: function (n, r, c) {
				var si = self.sheetIndex(n), k = self.key(si, r, c);
				if (dirty[k] && state[k] !== 2) { if (state[k] === 1) { cycles++; if (cycleCells.length < 50) cycleCells.push({ si: si, r: r, c: c }); return E["#CYCLE!"]; } compute(dirty[k]); }
				else { var an = self.spilledBy[k]; if (an && dirty[an] && state[an] !== 2) { if (state[an] === 1) { cycles++; return E["#CYCLE!"]; } compute(dirty[an]); } }
				return cellValue(self.getCell(si, r, c));
			},
			cellAt: function (n, r, c) { return self.getCell(self.sheetIndex(n), r, c); },
			rowHidden: function (n, r) { return !!(self.rowHidden && self.rowHidden(self.sheetIndex(n), r)); },
			spillRange: function (n, r, c) { var si = self.sheetIndex(n), k = self.key(si, r, c); if (dirty[k] && state[k] !== 2 && state[k] !== 1) compute(dirty[k]); return self.spillOf(si, r, c); },
			sref: function (table, spec, cur) { return srefRange(self, table, spec, cur); },
			name: function (n, cur) { var na = self.nameRef(n); if (!na) return undefined; return evaluateRaw(na, cur); }
		};
		function compute(e) {
			var k = self.key(e.si, e.r, e.c);
			if (state[k] === 2) return;
			state[k] = 1;
			var old = self.getCell(e.si, e.r, e.c);
			if (!e.ast || e.unknown.length) { state[k] = 2; stale.push({ si: e.si, r: e.r, c: e.c, unknown: e.ast ? e.unknown : [], bad: e.bad }); return; }
			var saved = [ctx.sheet, ctx.r, ctx.c, ctx.dyn, ctx.si]; ctx.sheet = sheetName(e.si); ctx.r = e.r; ctx.c = e.c; ctx.dyn = e.dyn; ctx.si = e.si;
			var v;
			try { v = evaluate(e.ast, ctx); } catch (x) {
				ctx.sheet = saved[0]; ctx.r = saved[1]; ctx.c = saved[2]; ctx.dyn = saved[3]; ctx.si = saved[4];
				if (x instanceof Unknown) { state[k] = 2; stale.push({ si: e.si, r: e.r, c: e.c, unknown: [x.name] }); return; }
				if (x instanceof RangeError && /stack/i.test(x.message)) throw x;
				v = E["#VALUE!"];
			}
			ctx.sheet = saved[0]; ctx.r = saved[1]; ctx.c = saved[2]; ctx.dyn = saved[3]; ctx.si = saved[4];
			if (v instanceof Arr) v = self.spill(e, v, spilled);
			else if (self.spills[k] || self.blocked[k]) { spilled.push.apply(spilled, self.clearSpill(k, null)); self.pending = []; delete self.blocked[k]; }
			var cell = resultCell(v, old); cell.f = e.f; if (e.dyn) cell.da = 1;
			if (self.spills[k]) { var sp = self.spills[k]; cell.F = colName(e.c) + (e.r + 1) + ":" + colName(e.c + sp.w - 1) + (e.r + sp.h); } else delete cell.F;
			self.setCell(e.si, e.r, e.c, cell);
			state[k] = 2;
			updated.push({ si: e.si, r: e.r, c: e.c });
		}
		function evaluateRaw(ast, cur) {   // a defined name: evaluated in the calling formula's context, references stay references
			var c2 = Object.create(ctx); c2.r = cur && cur.cur ? cur.cur.r : ctx.r; c2.c = cur && cur.cur ? cur.cur.c : ctx.c; c2.dyn = true;
			if (ast.k === "ref" && !ast.spill) { var sh = ast.sheet == null ? ctx.sheet : ast.sheet; return self.sheetIndex(sh) < 0 ? E["#REF!"] : new Range(sh, ast.g, cur || c2); }
			return evaluate(ast, c2);
		}
		for (var oi = 0; oi < order.length; oi++) compute(order[oi]);
		var res = { updated: updated, stale: stale, cycles: cycles, cycleCells: cycleCells, spilled: spilled };
		// cells a spill just wrote or emptied: what reads them (and was not already worked out after the spill) goes again
		if (spilled.length && (opts.depth || 0) < 8) {
			var more = this.recalc(spilled, { fromSpill: true, depth: (opts.depth || 0) + 1, now: now });
			res.updated = res.updated.concat(more.updated); res.stale = res.stale.concat(more.stale); res.cycles += more.cycles; res.spilled = res.spilled.concat(more.spilled);
		}
		return res;
	};
	// write an array result: returns the anchor's own value (or #SPILL!)
	Calc.prototype.spill = function (e, arr, changed) {
		var k = this.key(e.si, e.r, e.c), h = arr.h, w = arr.w, self = this;
		if (e.r + h > MAXR || e.c + w > MAXC || h * w > 2e6) { changed.push.apply(changed, this.clearSpill(k, null)); this.pending = []; return E["#SPILL!"]; }
		var blockedBy = null;
		for (var i = 0; i < h && !blockedBy; i++) for (var j = 0; j < w; j++) {
			if (!i && !j) continue;
			var kk = this.key(e.si, e.r + i, e.c + j), cell = this.getCell(e.si, e.r + i, e.c + j), own = this.spilledBy[kk];
			if (this.entries[kk] || (cell && cell.t !== "z" && !(cell.sp && (own == null || own === k)))) { blockedBy = { r: e.r + i, c: e.c + j }; break; }
			if (own && own !== k && self.entries[own]) { blockedBy = { r: e.r + i, c: e.c + j }; break; }
		}
		if (blockedBy) {
			changed.push.apply(changed, this.clearSpill(k, null)); this.pending = [];
			this.blocked[k] = { si: e.si, r: e.r, c: e.c, h: h, w: w, at: blockedBy };
			return E["#SPILL!"];
		}
		delete this.blocked[k];
		changed.push.apply(changed, this.clearSpill(k, { h: h, w: w })); this.pending = [];
		for (var a = 0; a < h; a++) for (var b = 0; b < w; b++) {
			if (!a && !b) continue;
			var key2 = this.key(e.si, e.r + a, e.c + b), old = this.getCell(e.si, e.r + a, e.c + b), v = arr.rows[a][b];
			var cell = resultCell(v == null ? 0 : v, old && (old.sp || old.t === "z") ? { z: old.z, s: old.s } : null); cell.sp = 1;
			if (old && old.xs != null) { cell.xs = old.xs; cell.xz = old.xz; }
			var same = old && old.sp && old.t === cell.t && old.v === cell.v && this.spilledBy[key2] === k;
			this.setCell(e.si, e.r + a, e.c + b, cell); this.spilledBy[key2] = k;
			if (!same) changed.push({ si: e.si, r: e.r + a, c: e.c + b });
		}
		this.spills[k] = { si: e.si, r: e.r, c: e.c, h: h, w: w };
		return arr.rows[0][0] == null ? 0 : arr.rows[0][0];
	};
	// order the dirty formulas so each comes after the dirty formulas it reads (iterative depth-first search, no deep recursion)
	Calc.prototype.topo = function (order, dirty) {
		if (order.length < 2) return order;
		var self = this, byCol = {}, anchors = [];
		order.forEach(function (e) { var kc = e.si + ":" + e.c; (byCol[kc] = byCol[kc] || []).push(e); if (self.spills[self.key(e.si, e.r, e.c)]) anchors.push(e); });
		for (var kc in byCol) byCol[kc].sort(function (a, b) { return a.r - b.r; });
		var colsOf = {}; for (var kc2 in byCol) { var p = kc2.split(":"); (colsOf[p[0]] = colsOf[p[0]] || []).push(+p[1]); }
		function precedents(e) {
			var out = [];
			e.refs.forEach(function (ref) {
				var g = ref.g;
				if (ref.small) { for (var r = g.s.r; r <= g.e.r; r++) for (var c = g.s.c; c <= g.e.c; c++) { var k = self.key(ref.si, r, c); if (dirty[k]) out.push(dirty[k]); else { var an = self.spilledBy[k]; if (an && dirty[an]) out.push(dirty[an]); } } }
				else (colsOf[ref.si] || []).forEach(function (c) {
					if (c < g.s.c || c > g.e.c) return;
					var list = byCol[ref.si + ":" + c], lo = 0, hi = list.length;
					while (lo < hi) { var m = (lo + hi) >> 1; if (list[m].r < g.s.r) lo = m + 1; else hi = m; }
					for (var i = lo; i < list.length && list[i].r <= g.e.r; i++) out.push(list[i]);
				});
				anchors.forEach(function (a) { var sp = self.spills[self.key(a.si, a.r, a.c)]; if (sp && a.si === ref.si && !(a.r + sp.h - 1 < g.s.r || a.r > g.e.r || a.c + sp.w - 1 < g.s.c || a.c > g.e.c)) out.push(a); });
			});
			return out;
		}
		var mark = {}, out = [];
		order.forEach(function (start) {
			var k0 = self.key(start.si, start.r, start.c);
			if (mark[k0]) return;
			var stack = [[start, null, 0]]; mark[k0] = 1;
			while (stack.length) {
				var top = stack[stack.length - 1];
				if (!top[1]) top[1] = precedents(top[0]);
				if (top[2] < top[1].length) {
					var nx = top[1][top[2]++], kn = self.key(nx.si, nx.r, nx.c);
					if (!mark[kn]) { mark[kn] = 1; stack.push([nx, null, 0]); }
				} else { stack.pop(); mark[self.key(top[0].si, top[0].r, top[0].c)] = 2; out.push(top[0]); }
			}
		});
		return out;
	};
	// Table1[Col] / [@Col] / Table1[[#Headers],[A]:[C]] / Table1[#All] -> {sheet, g}
	function srefRange(calc, table, spec, cur) {
		var si = cur && cur.si != null ? cur.si : calc.sheetIndex(cur && cur.sheet), t = calc.findTable(table, si, cur && cur.cur ? cur.cur.r : cur && cur.r, cur && cur.cur ? cur.cur.c : cur && cur.c);
		if (!t) return null;
		var g = t.g, top = g.s.r + (t.header ? 1 : 0), bot = g.e.r - (t.totals ? 1 : 0), items = [], s = String(spec).trim();
		if (s === "") items = [];
		else if (s[0] === "[" || s[0] === "@" && s[1] === "[") {
			var at = s[0] === "@"; if (at) { items.push("#This Row"); s = s.slice(1); }
			var re = /\[((?:[^\]']|'.)*)\]|(:)|,\s*/g, m, cols = [], colon = false;
			while ((m = re.exec(s))) { if (m[2]) colon = true; else if (m[1] != null) { var name = m[1].replace(/'(.)/g, "$1"); if (name[0] === "#") items.push(name); else { if (colon && cols.length) cols[cols.length - 1] = [cols[cols.length - 1][0], name]; else cols.push([name, name]); colon = false; } } }
			items.cols = cols;
		} else if (s[0] === "@") { items.push("#This Row"); items.cols = [[s.slice(1).replace(/'(.)/g, "$1"), s.slice(1).replace(/'(.)/g, "$1")]]; }
		else if (s[0] === "#") items.push(s);
		else items.cols = [[s.replace(/'(.)/g, "$1"), s.replace(/'(.)/g, "$1")]];
		var r1 = top, r2 = bot, kinds = items.filter(function (x) { return typeof x === "string"; }).map(function (x) { return x.toLowerCase(); });
		if (kinds.indexOf("#all") >= 0) { r1 = g.s.r; r2 = g.e.r; }
		else if (kinds.length) {
			var hs = kinds.indexOf("#headers") >= 0, ds = kinds.indexOf("#data") >= 0, ts = kinds.indexOf("#totals") >= 0, tr = kinds.indexOf("#this row") >= 0;
			if (tr) { var rr = cur && cur.cur ? cur.cur.r : null; if (rr == null || rr < top || rr > bot) return null; r1 = r2 = rr; }
			else { r1 = hs ? (t.header ? g.s.r : top) : ds ? top : (t.totals ? g.e.r : bot + 1); r2 = ts ? (t.totals ? g.e.r : null) : ds ? bot : hs ? (t.header ? g.s.r : null) : bot; if (r2 == null || r2 < r1) return null; }
		}
		var c1 = g.s.c, c2 = g.e.c;
		if (items.cols && items.cols.length) {
			var idx = function (n) { var low = n.toLowerCase(); for (var i = 0; i < t.cols.length; i++) if (String(t.cols[i]).toLowerCase() === low) return g.s.c + i; return -1; };
			var a = idx(items.cols[0][0]), b = idx(items.cols[items.cols.length - 1][1]);
			if (a < 0 || b < 0) return null;
			c1 = Math.min(a, b); c2 = Math.max(a, b);
		}
		if (r2 < r1) return null;
		return { sheet: t.sheet, g: { s: { r: r1, c: c1 }, e: { r: r2, c: c2 } } };
	}

	/* ---------- sort / filter view (the data is never changed) ---------- */
	function cmpValues(a, b) {
		var ea = a == null || a === "", eb = b == null || b === "";
		if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;      // blanks always last
		if (isErr(a) || isErr(b)) return isErr(a) === isErr(b) ? 0 : isErr(a) ? 1 : -1;
		var ta = typeRank(a), tb = typeRank(b);
		if (ta !== tb) return ta - tb;
		if (ta === 1) return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
		return a < b ? -1 : a > b ? 1 : 0;
	}
	var FILTER_OPS = { contains: "contains", notcontains: "does not contain", eq: "equals", neq: "is not", begins: "begins with", ends: "ends with", gt: ">", ge: "≥", lt: "<", le: "≤", blank: "is empty", notblank: "is not empty", "in": "shows", cust: "", fin: "shows" };
	/* the filters of an .xlsx, both ways: a <filterColumn> read by ooxml.js is {c, vals (lower case), blank, dates} (a ticked list) or
	   {c, ops: [{o: "equal" ..., v}], and} (Excel's "custom filter": contains, greater than, two conditions...) */
	var CUST = { greaterThan: ">", greaterThanOrEqual: "\u2265", lessThan: "<", lessThanOrEqual: "\u2264" };
	function wildRe(v) { return new RegExp("^" + v.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\])/g, function (m, e, w, x) { return e ? "\\" + e : w ? (w === "*" ? "[\\s\\S]*" : "[\\s\\S]") : "\\" + x; }) + "$", "i"); }
	function isWild(v) { return /[*?]/.test(v.replace(/~[*?~]/g, "")); }
	function custOne(op, value, text) {
		var v = String(op.v == null ? "" : op.v), empty = value == null || value === "", n = v.trim() === "" ? NaN : +v;
		if (op.o === "notEqual") return v.trim() === "" ? !empty : !custOne({ o: "equal", v: v }, value, text);
		if (!op.o || op.o === "equal") {
			if (v.trim() === "") return empty;
			if (isWild(v)) return typeof value === "string" && wildRe(v).test(value);   // like Excel: "contains" looks at text, not at numbers
			if (typeof value === "number" && !isNaN(n)) return Math.abs(value - n) < 1e-9;
			return String(text == null ? "" : text).trim().toLowerCase() === v.replace(/~([*?~])/g, "$1").trim().toLowerCase();
		}
		var k = null;
		if (!isNaN(n)) { if (typeof value === "number") k = value - n; } else if (typeof value === "string" && value !== "") k = value.toLowerCase().localeCompare(v.toLowerCase());
		if (k == null) return false;
		return op.o === "greaterThan" ? k > 0 : op.o === "greaterThanOrEqual" ? k >= 0 : op.o === "lessThan" ? k < 0 : k <= 0;
	}
	function custText(f) {
		return (f.ops || []).map(function (p) {
			var v = String(p.v == null ? "" : p.v), q = function (x) { return "\u201c" + x.replace(/~([*?~])/g, "$1") + "\u201d"; }, neg = p.o === "notEqual";
			if (CUST[p.o]) return CUST[p.o] + " " + v;
			if (v.trim() === "") return neg ? "is not empty" : "is empty";
			var m = /^\*([\s\S]*?)\*$/.exec(v); if (m && m[1] && !isWild(m[1])) return (neg ? "does not contain " : "contains ") + q(m[1]);
			if (/\*$/.test(v) && !isWild(v.slice(0, -1))) return (neg ? "does not begin with " : "begins with ") + q(v.slice(0, -1));
			if (/^\*/.test(v) && !isWild(v.slice(1))) return (neg ? "does not end with " : "ends with ") + q(v.slice(1));
			return (neg ? "is not " : "equals ") + q(v);
		}).join(f.and ? " and " : " or ");
	}
	// year, month, day, hour, minute, second of an Excel date number
	function dateParts(n) { var d = new Date(Math.round((n - (n < 60 ? 25568 : 25569)) * 86400) * 1000); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]; }
	var DG = ["year", "month", "day", "hour", "minute", "second"];
	function dateIn(value, dates) { if (typeof value !== "number" || !dates || !dates.length) return false; var p = dateParts(value); return dates.some(function (g) { for (var i = 0; i < g.length; i++) if (g[i] !== p[i]) return false; return true; }); }
	// one <filterColumn> for the filters fs set on a column. cells: [{v: value, t: shown text, d: is a date}] of the column's data rows.
	// The ways Excel has for it (a list of values, up to two conditions); anything it cannot say that way becomes the list of values that pass
	function filterColXml(id, fs, cells) {
		var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\r\n\t]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); };
		var pass = function (c, l) { return (l || fs).every(function (f) { return matchFilter(c.v, c.t, f); }); }, isE = function (c) { return c.v == null || c.v === "" || String(c.t == null ? "" : c.t).trim() === ""; };
		var conds = function (f) {
			var q = String(f.v == null ? "" : f.v), w = q.trim().replace(/[*?~]/g, "~$&"), n = parseNumberText(q), allText = cells.every(function (c) { return isE(c) || typeof c.v === "string" || !pass(c, [f]); });
			switch (f.op) {
				case "cust": return f.ops && f.ops.length <= 2 ? f.ops : null;
				case "contains": return allText ? [{ o: "equal", v: "*" + w + "*" }] : null;
				case "begins": return allText ? [{ o: "equal", v: w + "*" }] : null;
				case "ends": return allText ? [{ o: "equal", v: "*" + w }] : null;
				case "notcontains": return cells.every(function (c) { return typeof c.v !== "number" || pass(c, [f]); }) ? [{ o: "notEqual", v: "*" + w + "*" }] : null;
				case "eq": case "neq": return [{ o: f.op === "eq" ? "equal" : "notEqual", v: n ? String(n.v) : w }];
				case "gt": case "ge": case "lt": case "le": return n && cells.every(function (c) { return typeof c.v === "number" || !pass(c, [f]); }) ? [{ o: { gt: "greaterThan", ge: "greaterThanOrEqual", lt: "lessThan", le: "lessThanOrEqual" }[f.op], v: String(n.v) }] : null;
				case "notblank": return [{ o: "notEqual", v: " " }];
			}
			return null;
		};
		var ops = [], and = false, ok = true;
		fs.forEach(function (f) { var l = conds(f); if (!l) { ok = false; return; } ops = ops.concat(l); if (f.op === "cust") and = !!f.and; });
		if (fs.length > 1) { and = true; if (fs.some(function (f) { return f.op === "cust" && f.ops.length > 1 && !f.and; })) ok = false; }
		if (ok && ops.length && ops.length <= 2) return '<filterColumn colId="' + id + '"><customFilters' + (ops.length > 1 && and ? ' and="1"' : "") + ">" + ops.map(function (p) { return "<customFilter" + (p.o && p.o !== "equal" ? ' operator="' + p.o + '"' : "") + ' val="' + esc(p.v) + '"/>'; }).join("") + "</customFilters></filterColumn>";
		var seen = {}, had = {}, out = [], dg = [], blank = false;
		cells.forEach(function (c) {
			if (!pass(c)) return; if (isE(c)) { blank = true; return; }
			var k = String(c.t).toLowerCase(); had[k.trim()] = 1; if (seen[k]) return; seen[k] = 1;
			if (c.d && typeof c.v === "number") { var p = dateParts(c.v), g = p[3] || p[4] || p[5] ? 6 : 3; dg.push('<dateGroupItem ' + p.slice(0, g).map(function (x, i) { return DG[i] + '="' + x + '"'; }).join(" ") + ' dateTimeGrouping="' + DG[g - 1] + '"/>'); }
			else out.push(c.t);
		});
		// ticked values no row has any more stay ticked
		if (fs.length === 1 && (fs[0].op === "in" || fs[0].op === "fin")) { (fs[0].vals || []).forEach(function (t) { if (t === "") { blank = true; return; } if (!had[t.toLowerCase()] && !dg.length) { had[t.toLowerCase()] = 1; out.push(t); } }); if (fs[0].blank) blank = true; }
		if (fs.length === 1 && fs[0].op === "blank") blank = true;
		var inner = out.map(function (t) { return '<filter val="' + esc(t) + '"/>'; }).join("") + dg.filter(function (x, i) { return dg.indexOf(x) === i; }).join("");
		return '<filterColumn colId="' + id + '"><filters' + (blank ? ' blank="1"' : "") + (inner ? ">" + inner + "</filters>" : "/>") + "</filterColumn>";
	}
	// a filter read from the file as a filter of the view
	function fileFilter(f) { return f.ops ? { c: f.c, op: "cust", ops: f.ops, and: f.and, v: custText(f) } : { c: f.c, op: "fin", vals: f.vals, blank: f.blank, dates: f.dates, v: (f.vals || []).length + (f.dates || []).length + (f.blank ? 1 : 0) + " value" + ((f.vals || []).length + (f.dates || []).length + (f.blank ? 1 : 0) === 1 ? "" : "s") }; }
	function matchFilter(value, text, f) {
		var t = (text == null ? "" : String(text)), lo = t.toLowerCase(), q = String(f.v == null ? "" : f.v), ql = q.toLowerCase().trim();
		var empty = value == null || value === "";
		switch (f.op) {
			case "in": return (f.vals || []).indexOf(t.trim()) >= 0;   // a ticked-values list (table header menu), by the shown text
			case "fin": { var tl = lo.trim(); return tl === "" ? !!f.blank : (f.vals || []).indexOf(tl) >= 0 || dateIn(value, f.dates); }   // a table filter saved in the file (lower-case values)
			case "cust": { var cr = (f.ops || []).map(function (p) { return custOne(p, value, t); }); return !cr.length || (f.and ? cr.every(Boolean) : cr.some(Boolean)); }
			case "blank": return empty;
			case "notblank": return !empty;
			case "contains": return lo.indexOf(ql) >= 0;
			case "notcontains": return lo.indexOf(ql) < 0;
			case "begins": return lo.indexOf(ql) === 0;
			case "ends": return ql === "" || lo.slice(-ql.length) === ql;
			case "eq": case "neq": {
				var n = parseNumberText(q), same = (n && typeof value === "number") ? Math.abs(value - n.v) < 1e-9 : lo.trim() === ql;
				return f.op === "eq" ? same : !same;
			}
			case "gt": case "ge": case "lt": case "le": {
				var m = parseNumberText(q), x = typeof value === "number" ? value : (parseNumberText(t) || {}).v;
				if (!m || x == null) return false;
				return f.op === "gt" ? x > m.v : f.op === "ge" ? x >= m.v : f.op === "lt" ? x < m.v : x <= m.v;
			}
		}
		return true;
	}
	// the filters saved with a sheet's tables, as view filters (op "fin"), for tables whose filter the page understands (fok)
	// and has not been changed here (tov[name]): a row of such a table then shows only if it passes every column's filter,
	// judged by its values, like Excel, instead of by the hidden flags in the file (out of date once cells change).
	// Returns {filters, ranges: [[r1, r2]]} (the data rows of those tables: their hidden flags are not used)
	function tableFileFilters(tables, tov) {
		var out = { filters: [], ranges: [] };
		(tables || []).forEach(function (t) {
			if (!t || !t.g || !t.fcols || !t.fcols.length || t.fok === false || (tov && tov[t.name])) return;
			var r1 = t.g.s.r + (t.header ? 1 : 0), r2 = t.g.e.r - (t.totals ? 1 : 0); if (r2 < r1) return;
			out.ranges.push([r1, r2]);
			t.fcols.forEach(function (f) { out.filters.push(Object.assign(fileFilter(f), { t: t.name, r1: r1, r2: r2, file: true })); });
		});
		return out;
	}
	/* ---------- AutoFit (row heights / column widths from measured text) ---------- */
	// heights: the measured heights (screen px at zoom zm) of a row's cells. Returns the row height in points to store
	// (hpt, 1.6 screen px a point at 100%, rounded up to 0.25), or null = the normal height (nothing more than 3 px taller than defPx)
	function fitRowPt(heights, zm, defPx) {
		zm = zm || 1; var mx = 0;
		(heights || []).forEach(function (h) { if (h > mx) mx = h; });
		if (!(mx > (defPx || 24 * zm) + 3 * zm)) return null;   // one line of wrapped text (2 px padding) still fits the normal row
		return Math.min(409, Math.ceil(mx / zm / 1.6 * 4 - 1e-6) / 4);
	}
	// widths: the measured text widths (screen px at zoom zm) of a column's cells, pad = padding + room for a filter button
	// (screen px). Returns the width to store in px at 100% (wpx), between min and max (default 24..900)
	function fitColPx(widths, zm, pad, min, max) {
		zm = zm || 1; var mx = 0;
		(widths || []).forEach(function (w) { if (w > mx) mx = w; });
		return Math.max(min || 24, Math.min(max || 900, Math.ceil((mx + (pad || 0)) / zm)));
	}
	// what an AutoFit covers. o: {mode: "row"|"col"|"all"|"" (the selection kind), r1, r2, c1, c2 (the selected actual rows /
	// columns), table: {r1, r2, c1, c2} | null (the table the cursor is in), whole: true = the whole sheet, nrows, ncols}
	// -> {rows: [r1, r2], cols: [c1, c2], what: "sheet"|"table"|"selection"}
	function fitScope(o) {
		var all = { rows: [0, Math.max(0, (o.nrows || 1) - 1)], cols: [0, Math.max(0, (o.ncols || 1) - 1)], what: "sheet" };
		if (o.whole || o.mode === "all") return all;
		var one = o.r1 === o.r2 && o.c1 === o.c2;
		if (one && o.table) return { rows: [o.table.r1, o.table.r2], cols: [o.table.c1, o.table.c2], what: "table" };
		if (o.mode === "row") return { rows: [o.r1, o.r2], cols: all.cols, what: "selection" };
		if (o.mode === "col") return { rows: all.rows, cols: [o.c1, o.c2], what: "selection" };
		return { rows: [o.r1, o.r2], cols: [o.c1, o.c2], what: "selection" };
	}
	// opts: {nrows, header (true = row 0 / a number n = rows 0..n-1 stay first and are never filtered), hidden(r) (rows left out), sort: {c, dir: 1|-1} | null, filters: [{c, op, v}],
	//        keep(r) (rows shown whatever the filters say), value(r, c), text(r, c)}. Returns the row indexes to show, in order (null when there is nothing to do).
	function viewRows(opts) {
		var hasF = opts.filters && opts.filters.length, hasS = opts.sort && opts.sort.c != null, hid = opts.hidden;
		if (!hasF && !hasS && !hid) return null;
		var start = opts.header === true ? 1 : Math.max(0, opts.header | 0), rows = [];
		for (var r = start; r < opts.nrows; r++) {
			if (opts.keep && opts.keep(r)) { rows.push(r); continue; }
			if (hid && hid(r)) continue;
			var ok = true;
			if (hasF) for (var i = 0; i < opts.filters.length; i++) { var f = opts.filters[i]; if (f.r1 != null && (r < f.r1 || r > f.r2)) continue; if (!matchFilter(opts.value(r, f.c), opts.text(r, f.c), f)) { ok = false; break; } }
			if (ok) rows.push(r);
		}
		if (hasS) {
			var c = opts.sort.c, d = opts.sort.dir < 0 ? -1 : 1, keys = {};
			rows.forEach(function (r) { keys[r] = opts.value(r, c); });
			rows.sort(function (a, b) {
				var x = keys[a], y = keys[b], ex = x == null || x === "", ey = y == null || y === "";
				if (ex || ey) return ex === ey ? a - b : ex ? 1 : -1;     // blanks last in both directions
				return (cmpValues(x, y) * d) || (a - b);
			});
		}
		for (var h = Math.min(start, opts.nrows) - 1; h >= 0; h--) rows.unshift(h);
		return rows;
	}

	/* ---------- misc ---------- */
	function fmtBytes(n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
	function kindOf(name, u8) {
		var ext = (/\.([a-z0-9]+)$/i.exec(name || "") || [])[1];
		ext = ext ? ext.toLowerCase() : "";
		if (u8 && u8.length >= 4) {
			if (u8[0] === 0x50 && u8[1] === 0x4b) return ext === "ods" ? "ods" : (ext === "numbers" ? "numbers" : "zip");
			if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) return "xls";
			if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return "pdf";
		}
		if (/^(csv|tsv|tab|txt|prn)$/.test(ext)) return "text";
		if (/^(xlsx|xlsm|xltx|xltm|xlsb|xls|ods|fods|xml|html|htm|dbf|sylk|slk|dif|numbers)$/.test(ext)) return ext;
		return ext ? "other" : "text";
	}
	function baseName(name) { return String(name || "spreadsheet").replace(/\.[^.\/\\]+$/, "") || "spreadsheet"; }
	function safeSheetName(s, taken) {
		s = String(s || "Sheet").replace(/[\\\/?*\[\]:]/g, " ").replace(/^'+|'+$/g, "").trim().slice(0, 31) || "Sheet";
		var base = s, n = 2, low = function (x) { return x.toLowerCase(); };
		while ((taken || []).map(low).indexOf(low(s)) >= 0) { var suf = " (" + n++ + ")"; s = base.slice(0, 31 - suf.length) + suf; }
		return s;
	}

	var api = {
		colName: colName, colIndex: colIndex, parseA1: parseA1, a1: a1, parseRange: parseRange, rangeA1: rangeA1, inRange: inRange, MAXR: MAXR, MAXC: MAXC,
		detectDelimiter: detectDelimiter, parseDelimited: parseDelimited, toDelimited: toDelimited, textStyle: textStyle,
		parseNumberText: parseNumberText, parseInput: parseInput, parseDateText: parseDateText, parseTimeText: parseTimeText, isDateFmt: isDateFmt, isTimeFmt: isTimeFmt,
		Err: Err, isErr: isErr, err: err, ERRCODE: ERRCODE, ERRNUM: ERRNUM, Unknown: Unknown,
		tokenize: tokenize, parse: parse, refsOf: refsOf, unknownFunctions: unknownFunctions, evaluate: evaluate, calc: calc, FUNCTIONS: FUNCTIONS, refreshFunctions: refreshFunctions,
		FN: FN, LAZY: LAZY, VOLATILE: VOLATILE, Range: Range, Arr: Arr, isMulti: isMulti, toArr: toArr, mapArr: mapArr, broadcast: broadcast, scalar: scalar,
		num: num, txt: txt, bool: bool, numbersOf: numbersOf, binScalar: binScalar, Env: Env, E: E, dateText: dateText, timeText: timeText, ymdSerial: ymdSerial, normFn: normFn, walk: walk,
		fmtGeneral: fmtGeneral, roundHalfAway: roundHalfAway, compare: compare,
		adjust: adjust, renameSheetRefs: renameSheetRefs, chartRef: chartRef, sheetShifts: sheetShifts, volatileCells: volatileCells, moveAnchor: moveAnchor, patchDrawing: patchDrawing, versionsToDrop: versionsToDrop, shiftIdx: shiftIdx,
		cellValue: cellValue, resultCell: resultCell, Calc: Calc, srefRange: srefRange,
		cmpValues: cmpValues, matchFilter: matchFilter, viewRows: viewRows, tableFileFilters: tableFileFilters, fileFilter: fileFilter, filterColXml: filterColXml, custText: custText, fitRowPt: fitRowPt, fitColPx: fitColPx, fitScope: fitScope, FILTER_OPS: FILTER_OPS,
		fmtBytes: fmtBytes, kindOf: kindOf, baseName: baseName, safeSheetName: safeSheetName
	};
	/* names of keys in the page's texts, where "Ctrl" (also "Ctrl+S (Cmd+S)", "Ctrl / Cmd") is the main key: mode "" = as written,
	   "mac" = Cmd / Option, "pc" = a PC (Windows) keyboard plugged into a Mac, whose Windows key is Cmd */
	api.keyText = function (s, mode) {
		if (!mode) return s; var main = mode === "pc" ? "Windows" : "Cmd";
		return String(s).replace(/ \(Cmd(\+\w+)?\)/g, "").replace(/\bCtrl \/ Cmd\b/g, "Ctrl").replace(/\b(Ctrl|Cmd)\b/g, main).replace(/\bAlt\b/g, mode === "pc" ? "Alt" : "Option");
	};
	if (typeof module === "object" && module.exports) { module.exports = api; require("./formulas.js").install(api); require("./edit.js").install(api); }
	else root.MESXL = api;
})(typeof window !== "undefined" ? window : this);

/* MES Spreadsheet Viewer & Editor (mes.fm/excel): the worksheet function library (about 250 Excel functions) for the formula engine in
   lib.js. install(MESXL) registers them in MESXL.FN (arguments already worked out) and MESXL.LAZY (arguments worked out on demand:
   IF, IFS, IFERROR, SWITCH, CHOOSE, LET, AND / OR short cuts...). Results are checked against Excel in tool_apps_src/excel-tests.js.
   Conventions: an argument is a Range (a reference), an Arr (an array) or a scalar (number, text, boolean, null = blank, Err).
   Functions that take single values are "lifted": given a range or array they work on every cell and return an array (spill). */
(function (root) {
	"use strict";
	function install(X) {
		var FN = X.FN, LAZY = X.LAZY, E = X.E, isErr = X.isErr, Range = X.Range, Arr = X.Arr, num = X.num, txt = X.txt, bool = X.bool;
		var scalar = X.scalar, isMulti = X.isMulti, toArr = X.toArr, mapArr = X.mapArr, broadcast = X.broadcast, numbersOf = X.numbersOf;
		var compare = X.compare, parseNumberText = X.parseNumberText, roundHalfAway = X.roundHalfAway, fmtGeneral = X.fmtGeneral;
		var NA = E["#N/A"], VAL = E["#VALUE!"], NUM = E["#NUM!"], DIV = E["#DIV/0!"], REF = E["#REF!"];

		/* ---------- helpers ---------- */
		// lift(fn, n): fn(a, b, ...) gets single values; when any of the first n arguments (all when n is omitted) is a range / array the
		// result is an array of fn over every cell (sizes broadcast like Excel).
		function lift(fn, n) {
			return function (args, ctx) {
				var m = n == null ? args.length : Math.min(n, args.length), multi = false;
				for (var i = 0; i < m; i++) if (isMulti(args[i])) { multi = true; break; }
				if (!multi) return fn.apply(ctx, args.map(function (a, i2) { return i2 < m || !(a instanceof Range || a instanceof Arr) ? scalar(a) : a; }));
				var lifted = [], pos = [];
				for (var j = 0; j < m; j++) if (isMulti(args[j])) { lifted.push(args[j]); pos.push(j); }
				return broadcast(lifted, function () {
					var vals = arguments, a2 = args.map(function (a, i3) { var p = pos.indexOf(i3); return p >= 0 ? vals[p] : (i3 < m ? scalar(a) : a); });
					return fn.apply(ctx, a2);
				});
			};
		}
		function N1(x) { var v = num(x); return v; }
		function optNum(x, d) { return x === undefined || x === null && false ? d : (x === undefined ? d : num(x)); }
		function firstErr() { for (var i = 0; i < arguments.length; i++) if (isErr(arguments[i])) return arguments[i]; return null; }
		function isBlank(v) { return v == null; }
		function flat(args, keep) {   // every value of every argument (ranges / arrays read cell by cell), keep(v) filters
			var out = [];
			args.forEach(function (a) { if (a instanceof Range || a instanceof Arr) a.each(function (v) { if (!keep || keep(v)) out.push(v); }); else if (a !== undefined && (!keep || keep(a))) out.push(a); });
			return out;
		}
		function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
		function nums(args) { return numbersOf(args); }
		function statNums(args) { var n = numbersOf(args); return n; }
		function mean(a) { return sum(a) / a.length; }
		function variance(a, sample) { if (a.length < (sample ? 2 : 1)) return DIV; var m = mean(a), s = 0; a.forEach(function (x) { s += (x - m) * (x - m); }); return s / (a.length - (sample ? 1 : 0)); }
		function sortNum(a) { return a.slice().sort(function (x, y) { return x - y; }); }
		function percentile(a, p, exc) {
			var s = sortNum(a), n = s.length;
			if (!n) return NUM;
			if (exc) { var h = p * (n + 1) - 1; if (h < 0 || h > n - 1) return NUM; var lo = Math.floor(h); return s[lo] + (h - lo) * ((s[lo + 1] != null ? s[lo + 1] : s[lo]) - s[lo]); }
			if (p < 0 || p > 1) return NUM;
			var x = p * (n - 1), l = Math.floor(x); return l + 1 < n ? s[l] + (x - l) * (s[l + 1] - s[l]) : s[l];
		}
		function int(x) { return x < 0 ? Math.ceil(x) : Math.floor(x); }
		function ret(v) { return typeof v === "number" && !isFinite(v) ? NUM : v; }
		function arrOf(x) { return x instanceof Range || x instanceof Arr ? toArr(x) : new Arr([[x]]); }
		function dimsOf(x) { if (x instanceof Range) { var b = x.box(); return { h: b.r2 - b.r1 + 1, w: b.c2 - b.c1 + 1 }; } if (x instanceof Arr) return { h: x.h, w: x.w }; return { h: 1, w: 1 }; }

		/* ---------- criteria (COUNTIF, SUMIF ...) ---------- */
		function wild(s) { return new RegExp("^" + s.replace(/~([*?~])|([*?])|([.+^${}()|[\]\\\/])/g, function (m, esc, w, sp) { return esc ? "\\" + esc : w ? (w === "*" ? "[\\s\\S]*" : "[\\s\\S]") : "\\" + sp; }) + "$", "i"); }
		function criterion(c) {
			if (c instanceof Range || c instanceof Arr) c = scalar(c);
			if (isErr(c)) return function (v) { return isErr(v) && v.code === c.code; };
			if (typeof c === "number") return function (v) { if (typeof v === "number") return v === c; if (typeof v === "string") { var n = parseNumberText(v); return !!n && n.v === c; } return false; };
			if (typeof c === "boolean") return function (v) { return v === c; };
			if (c == null) return function (v) { return v === 0; };
			var s = String(c), m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(s), op = m[1] || "=", rest = m[2];
			if (rest === "") { if (op === "=") return function (v) { return v == null || v === ""; }; if (op === "<>") return function (v) { return !(v == null || v === ""); }; }
			var n = parseNumberText(rest), d = n ? null : X.dateText(rest);
			var target = n ? n.v : d;
			var up = rest.toUpperCase();
			if (target != null) {
				return function (v) {
					var x = typeof v === "number" ? v : null;
					if (x == null && typeof v === "string" && (op === "=" || op === "<>")) { var pv = parseNumberText(v); x = pv ? pv.v : null; }
					if (op === "<>") return x == null || x !== target;
					if (x == null) return false;
					return op === "=" ? x === target : op === "<" ? x < target : op === ">" ? x > target : op === "<=" ? x <= target : x >= target;
				};
			}
			if (up === "TRUE" || up === "FALSE") { var bv = up === "TRUE"; return function (v) { return op === "<>" ? v !== bv : op === "=" ? v === bv : false; }; }
			if (/^#/.test(up)) return function (v) { var same = isErr(v) && v.code === up; return op === "<>" ? !same : same; };
			if (op === "=" || op === "<>") {
				var re = /[*?~]/.test(rest) ? wild(rest) : null, low = rest.toLowerCase();
				return function (v) { var same = typeof v === "string" && (re ? re.test(v) : v.toLowerCase() === low); return op === "<>" ? !same : same; };
			}
			return function (v) { if (typeof v !== "string") return false; var k = compare(v, rest); return op === "<" ? k < 0 : op === ">" ? k > 0 : op === "<=" ? k <= 0 : k >= 0; };
		}
		// [range, criteria] pairs -> array of booleans over the shape of the first range (other ranges are read at the same offsets)
		function matches(pairs, ctx) {
			var first = pairs[0][0];
			if (!(first instanceof Range || first instanceof Arr)) first = new Arr([[first]]);
			var D = first instanceof Range ? first.box() : { r1: 0, r2: first.h - 1, c1: 0, c2: first.w - 1 }, h = D.r2 - D.r1 + 1, w = D.c2 - D.c1 + 1;
			var tests = pairs.map(function (p) { return criterion(p[1]); }), ok = [];
			var readers = pairs.map(function (p) {
				var rg = p[0];
				if (rg instanceof Range) { var r0 = rg.g.s.r, c0 = rg.g.s.c; return function (i, j) { return rg.ctx.get(rg.sheet, r0 + i, c0 + j); }; }
				if (rg instanceof Arr) return function (i, j) { return i < rg.h && j < rg.w ? rg.rows[i][j] : null; };
				return function () { return rg; };
			});
			for (var i = 0; i < h; i++) { var row = []; for (var j = 0; j < w; j++) { var all = true; for (var t = 0; t < tests.length && all; t++) if (!tests[t](readers[t](i, j))) all = false; row.push(all); } ok.push(row); }
			return { ok: ok, h: h, w: w };
		}
		function pairsOf(args, from) { var p = []; for (var i = from; i + 1 < args.length; i += 2) p.push([args[i], args[i + 1]]); return p; }
		function valuesAt(rg, ok) {   // the cells of rg (from its top-left) where ok is true
			var out = [];
			for (var i = 0; i < ok.h; i++) for (var j = 0; j < ok.w; j++) if (ok.ok[i][j]) {
				var v = rg instanceof Range ? rg.ctx.get(rg.sheet, rg.g.s.r + i, rg.g.s.c + j) : rg instanceof Arr ? (i < rg.h && j < rg.w ? rg.rows[i][j] : null) : rg;
				out.push(v);
			}
			return out;
		}
		function numsOnly(vals) { var out = []; for (var i = 0; i < vals.length; i++) { if (isErr(vals[i])) return vals[i]; if (typeof vals[i] === "number") out.push(vals[i]); } return out; }
		X.criterion = criterion;

		/* ---------- dates ---------- */
		var EPOCH = Date.UTC(1899, 11, 30);
		function toDate(s) { s = Math.floor(s); if (s < 61) s += 1; return new Date(EPOCH + s * 864e5); }       // 1900 leap-year bug: serial 60 = 29 Feb 1900
		function fromYMD(y, m, d) { var t = Date.UTC(y, m - 1, d), s = Math.round((t - EPOCH) / 864e5); return s < 61 ? s - 1 : s; }
		function serialArg(x) { var v = num(x); if (isErr(v)) return v; if (v < 0) return NUM; return v; }
		function ymd(s) { if (s === 60) return { y: 1900, m: 2, d: 29 }; var dt = toDate(s); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: dt.getUTCDay() }; }
		function wdOf(s) { return toDate(s).getUTCDay(); }
		function lastDay(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
		function holidaySet(h) { var set = {}; if (h === undefined) return set; flat([h]).forEach(function (v) { if (typeof v === "number") set[Math.floor(v)] = 1; }); return set; }
		function weekendMask(w) {   // NETWORKDAYS.INTL / WORKDAY.INTL weekend: 1 = Sat+Sun ... or "0000011"
			if (w === undefined || w == null) w = 1;
			if (typeof w === "string") { if (!/^[01]{7}$/.test(w) || w === "1111111") return null; return [w[6], w[0], w[1], w[2], w[3], w[4], w[5]].map(function (c) { return c === "1"; }); }
			var m = { 1: [6, 0], 2: [0, 1], 3: [1, 2], 4: [2, 3], 5: [3, 4], 6: [4, 5], 7: [5, 6], 11: [0], 12: [1], 13: [2], 14: [3], 15: [4], 16: [5], 17: [6] }[w];
			if (!m) return null;
			var out = [false, false, false, false, false, false, false]; m.forEach(function (d) { out[d] = true; }); return out;
		}
		function networkdays(a, b, hol, wk) {
			a = Math.floor(a); b = Math.floor(b);
			var sign = 1; if (b < a) { var t = a; a = b; b = t; sign = -1; }
			var n = 0; for (var s = a; s <= b; s++) if (!wk[wdOf(s)] && !hol[s]) n++;
			return sign * n;
		}
		function workday(a, days, hol, wk) {
			var s = Math.floor(a), step = days < 0 ? -1 : 1, left = Math.abs(Math.trunc(days)), guard = 0;
			while (left > 0 && guard++ < 1e6) { s += step; if (!wk[wdOf(s)] && !hol[s]) left--; }
			return s;
		}
		function addMonths(s, m) { var d = ymd(Math.floor(s)), y = d.y, mo = d.m + m; y += Math.floor((mo - 1) / 12); mo = ((mo - 1) % 12 + 12) % 12 + 1; return fromYMD(y, mo, Math.min(d.d, lastDay(y, mo))); }
		function days360(a, b, eu) {
			var A = ymd(a), B = ymd(b), d1 = A.d, d2 = B.d;
			if (eu) { if (d1 === 31) d1 = 30; if (d2 === 31) d2 = 30; }
			else { var lastFebA = A.m === 2 && A.d === lastDay(A.y, 2); if (lastFebA) d1 = 30; if (d1 === 31) d1 = 30; if (d2 === 31 && d1 === 30) d2 = 30; if (lastFebA && B.m === 2 && B.d === lastDay(B.y, 2)) d2 = 30; }
			return (B.y - A.y) * 360 + (B.m - A.m) * 30 + d2 - d1;
		}
		function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
		X.ymd = ymd; X.fromYMD = fromYMD;

		/* ---------- number formatting for TEXT() (SheetJS's SSF when the page has loaded it) ---------- */
		function textFormat(v, fmt) {
			if (X.ssf && typeof v === "number") { try { return X.ssf.format(fmt, v); } catch (e) { /* fall back */ } }
			if (typeof v !== "number") return txt(v);
			var f = String(fmt);
			if (/^general$/i.test(f)) return fmtGeneral(v);
			if (/[ymdhs]/i.test(f.replace(/"[^"]*"/g, "")) && !/[0#]/.test(f.replace(/"[^"]*"/g, ""))) return dateFormat(v, f);
			var secs = f.split(";"), sec = v < 0 && secs[1] != null ? secs[1] : v === 0 && secs[2] != null ? secs[2] : secs[0], neg = v < 0 && secs[1] == null;
			var a = Math.abs(v), pct = /%/.test(sec.replace(/"[^"]*"/g, ""));
			if (pct) a *= 100;
			var core = /[0#?,.]+/.exec(sec.replace(/"[^"]*"/g, "")); if (!core) return sec.replace(/"/g, "");
			var p = core[0], dp = p.indexOf("."), decs = dp >= 0 ? p.slice(dp + 1).replace(/[^0#]/g, "").length : 0, comma = p.indexOf(",") >= 0 && /,[0#]/.test(p);
			var minDec = dp >= 0 ? (p.slice(dp + 1).match(/0/g) || []).length : 0;
			var s = roundHalfAway(a, decs).toFixed(decs);
			if (decs > minDec) { s = s.replace(/0+$/, function (z) { return z.slice(0, Math.max(0, z.length - (decs - minDec))); }); s = s.replace(/\.$/, minDec ? "." : ""); }
			var ip = s.split(".")[0], dpart = s.split(".")[1];
			var minInt = ((dp >= 0 ? p.slice(0, dp) : p).match(/0/g) || []).length;
			while (ip.length < minInt) ip = "0" + ip;
			if (ip === "0" && minInt === 0) ip = "";
			if (comma) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
			var body = ip + (dpart != null && dpart !== "" ? "." + dpart : "");
			var out = sec.replace(/"([^"]*)"/g, "\u0001$1\u0002"), idx = out.search(/[0#?,.]+/);
			out = out.slice(0, idx) + body + out.slice(idx).replace(/^[0#?,.]+/, "");
			out = out.replace(/\u0001([^\u0002]*)\u0002/g, "$1").replace(/\\(.)/g, "$1").replace(/_./g, " ").replace(/\[[^\]]*\]/g, "");
			return (neg ? "-" : "") + out;
		}
		var DAYN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
		function dateFormat(v, f) {
			var d = ymd(Math.floor(v)), secs = Math.round((v - Math.floor(v)) * 86400), H = Math.floor(secs / 3600), Mi = Math.floor(secs % 3600 / 60), Se = secs % 60, ampm = /AM\/PM|A\/P/i.test(f);
			var hh = ampm ? (H % 12 || 12) : H, pad = function (n) { return (n < 10 ? "0" : "") + n; };
			var toks = f.match(/"[^"]*"|\\.|yyyy|yy|mmmmm|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM|am\/pm|A\/P|a\/p|[^"\\ymdhsAa]+|./gi) || [], out = "", lastH = false;
			toks.forEach(function (t, i) {
				var low = t.toLowerCase();
				if (t[0] === '"') out += t.slice(1, -1); else if (t[0] === "\\") out += t[1];
				else if (low === "yyyy") out += d.y; else if (low === "yy") out += pad(d.y % 100);
				else if (low === "mmmmm") out += MONN[d.m - 1][0]; else if (low === "mmmm") out += MONN[d.m - 1]; else if (low === "mmm") out += MONN[d.m - 1].slice(0, 3);
				else if (low === "mm" || low === "m") { var next = toks.slice(i + 1).join("").toLowerCase(); var isMin = lastH || /^[^a-z]*s/.test(next); out += isMin ? (low === "mm" ? pad(Mi) : Mi) : (low === "mm" ? pad(d.m) : d.m); }
				else if (low === "dddd") out += DAYN[wdOf(Math.floor(v))]; else if (low === "ddd") out += DAYN[wdOf(Math.floor(v))].slice(0, 3);
				else if (low === "dd") out += pad(d.d); else if (low === "d") out += d.d;
				else if (low === "hh") out += pad(hh); else if (low === "h") out += hh;
				else if (low === "ss") out += pad(Se); else if (low === "s") out += Se;
				else if (low === "am/pm") out += H < 12 ? "AM" : "PM"; else if (low === "a/p") out += H < 12 ? "A" : "P";
				else out += t;
				if (/^[a-z]/i.test(t)) lastH = low === "hh" || low === "h";
			});
			return out;
		}
		X.textFormat = textFormat;

		/* ---------- math and statistics ---------- */
		var M = {
			SUM: function (a) { var n = nums(a); return isErr(n) ? n : sum(n); },
			SUMSQ: function (a) { var n = nums(a); if (isErr(n)) return n; var s = 0; n.forEach(function (x) { s += x * x; }); return s; },
			AVERAGE: function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? mean(n) : DIV; },
			AVERAGEA: function (a) { var v = flat(a, function (x) { return x != null; }), n = []; for (var i = 0; i < v.length; i++) { if (isErr(v[i])) return v[i]; n.push(typeof v[i] === "number" ? v[i] : v[i] === true ? 1 : 0); } return n.length ? mean(n) : DIV; },
			MIN: function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? Math.min.apply(null, n) : 0; },
			MAX: function (a) { var n = nums(a); if (isErr(n)) return n; return n.length ? Math.max.apply(null, n) : 0; },
			MINA: function (a) { var v = flat(a, function (x) { return x != null; }).map(function (x) { return typeof x === "number" ? x : x === true ? 1 : 0; }); return v.length ? Math.min.apply(null, v) : 0; },
			MAXA: function (a) { var v = flat(a, function (x) { return x != null; }).map(function (x) { return typeof x === "number" ? x : x === true ? 1 : 0; }); return v.length ? Math.max.apply(null, v) : 0; },
			PRODUCT: function (a) { var n = nums(a); if (isErr(n)) return n; if (!n.length) return 0; var s = 1; n.forEach(function (x) { s *= x; }); return ret(s); },
			COUNT: function (a) { var k = 0; a.forEach(function (x) { if (x instanceof Range || x instanceof Arr) x.each(function (v) { if (typeof v === "number") k++; }); else if (typeof x === "number" || typeof x === "boolean" || (typeof x === "string" && parseNumberText(x))) k++; }); return k; },
			COUNTA: function (a) { var k = 0; a.forEach(function (x) { if (x instanceof Range || x instanceof Arr) x.each(function (v) { if (v != null) k++; }); else if (x !== undefined) k++; }); return k; },
			COUNTBLANK: function (a) { var k = 0; a.forEach(function (x) { if (x instanceof Range) { var g = x.g, B = x.box(); var total = (B.r2 - B.r1 + 1) * (B.c2 - B.c1 + 1); var filled = 0; x.each(function (v) { if (v != null && v !== "") filled++; }); k += total - filled; } else if (x instanceof Arr) x.each(function (v) { if (v == null || v === "") k++; }); }); return k; },
			MEDIAN: function (a) { var n = nums(a); if (isErr(n)) return n; if (!n.length) return NUM; var s = sortNum(n), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; },
			MODE: function (a) { var n = nums(a); if (isErr(n)) return n; var cnt = {}, best = null, bc = 1; n.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; if (cnt[x] > bc) { bc = cnt[x]; best = x; } }); return best == null ? NA : best; },
			"STDEV.S": function (a) { var n = nums(a); if (isErr(n)) return n; var v = variance(n, true); return isErr(v) ? v : Math.sqrt(v); },
			"STDEV.P": function (a) { var n = nums(a); if (isErr(n)) return n; var v = variance(n, false); return isErr(v) ? v : Math.sqrt(v); },
			"VAR.S": function (a) { var n = nums(a); return isErr(n) ? n : variance(n, true); },
			"VAR.P": function (a) { var n = nums(a); return isErr(n) ? n : variance(n, false); },
			LARGE: function (a) { var n = nums([a[0]]), k = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(k)) return k; k = Math.ceil(k); if (k < 1 || k > n.length) return NUM; return sortNum(n)[n.length - k]; },
			SMALL: function (a) { var n = nums([a[0]]), k = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(k)) return k; k = Math.ceil(k); if (k < 1 || k > n.length) return NUM; return sortNum(n)[k - 1]; },
			"RANK.EQ": lift(function (x, ref, ord) { x = num(x); if (isErr(x)) return x; var n = nums([ref]); if (isErr(n)) return n; if (n.indexOf(x) < 0) return NA; var o = ord === undefined ? 0 : num(ord); var k = 1; n.forEach(function (y) { if (o ? y < x : y > x) k++; }); return k; }, 1),
			"RANK.AVG": lift(function (x, ref, ord) { x = num(x); if (isErr(x)) return x; var n = nums([ref]); if (isErr(n)) return n; var o = ord === undefined ? 0 : num(ord), k = 1, same = 0; n.forEach(function (y) { if (o ? y < x : y > x) k++; if (y === x) same++; }); return same ? k + (same - 1) / 2 : NA; }, 1),
			"PERCENTILE.INC": function (a) { var n = nums([a[0]]), p = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(p)) return p; return percentile(n, p, false); },
			"PERCENTILE.EXC": function (a) { var n = nums([a[0]]), p = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(p)) return p; return percentile(n, p, true); },
			"QUARTILE.INC": function (a) { var n = nums([a[0]]), q = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(q)) return q; q = Math.floor(q); if (q < 0 || q > 4) return NUM; return percentile(n, q / 4, false); },
			"QUARTILE.EXC": function (a) { var n = nums([a[0]]), q = num(scalar(a[1])); if (isErr(n)) return n; if (isErr(q)) return q; q = Math.floor(q); if (q < 1 || q > 3) return NUM; return percentile(n, q / 4, true); },
			CORREL: function (a) { var x = arrOf(a[0]), y = arrOf(a[1]), xs = [], ys = []; x.each(function (v, i, j) { var w = y.at(i, j); if (typeof v === "number" && typeof w === "number") { xs.push(v); ys.push(w); } }); if (xs.length < 2) return DIV; var mx = mean(xs), my = mean(ys), sxy = 0, sxx = 0, syy = 0; xs.forEach(function (v, i) { sxy += (v - mx) * (ys[i] - my); sxx += (v - mx) * (v - mx); syy += (ys[i] - my) * (ys[i] - my); }); return sxx && syy ? sxy / Math.sqrt(sxx * syy) : DIV; },
			SUMPRODUCT: function (a) {
				if (!a.length) return VAL;
				var arrs = a.map(arrOf), h = arrs[0].h, w = arrs[0].w;
				if (arrs.some(function (x) { return x.h !== h || x.w !== w; })) return VAL;
				var s = 0;
				for (var i = 0; i < h; i++) for (var j = 0; j < w; j++) {
					var p = 1;
					for (var k = 0; k < arrs.length; k++) { var v = arrs[k].rows[i][j]; if (isErr(v)) return v; p *= typeof v === "number" ? v : 0; }
					s += p;
				}
				return s;
			},
			SUBTOTAL: function (a, ctx) {
				var f = num(scalar(a[0])); if (isErr(f)) return f;
				var fn = { 1: "AVERAGE", 2: "COUNT", 3: "COUNTA", 4: "MAX", 5: "MIN", 6: "PRODUCT", 7: "STDEV.S", 8: "STDEV.P", 9: "SUM", 10: "VAR.S", 11: "VAR.P" }[f % 100];
				if (!fn) return VAL;
				var rest = a.slice(1).map(function (x) {
					if (!(x instanceof Range) || !ctx.cellAt) return x;
					var B = x.box(), rows = [];
					for (var r = B.r1; r <= B.r2; r++) { var row = []; for (var c = B.c1; c <= B.c2; c++) { var cl = ctx.cellAt(x.sheet, r, c); row.push(cl && cl.f && /SUBTOTAL\s*\(|AGGREGATE\s*\(/i.test(cl.f) ? null : x.ctx.get(x.sheet, r, c)); } rows.push(row); }
					return new Arr(rows);
				});
				return FN[fn](rest, ctx);
			},
			// AGGREGATE(function 1-19, option 0-7, range or array, [k]): options leave out nested SUBTOTAL / AGGREGATE cells (0-3),
			// hidden rows (1, 3, 5, 7) and errors (2, 3, 6, 7)
			AGGREGATE: function (a, ctx) {
				var f = num(scalar(a[0])), o = a[1] == null ? 0 : num(scalar(a[1])); if (isErr(f)) return f; if (isErr(o)) return o;
				f = Math.floor(f); o = Math.floor(o);
				var fn = [0, "AVERAGE", "COUNT", "COUNTA", "MAX", "MIN", "PRODUCT", "STDEV.S", "STDEV.P", "SUM", "VAR.S", "VAR.P", "MEDIAN", "MODE.SNGL", "LARGE", "SMALL", "PERCENTILE.INC", "QUARTILE.INC", "PERCENTILE.EXC", "QUARTILE.EXC"][f];
				if (!fn || o < 0 || o > 7 || a.length < (f > 13 ? 4 : 3)) return VAL;
				var noErr = o === 2 || o === 3 || o === 6 || o === 7, noHid = o % 2 === 1, noNest = o < 4;
				var clean = function (x) {
					if (x instanceof Range && ctx.cellAt) {
						var B = x.box(), rows = [];
						for (var r = B.r1; r <= B.r2; r++) {
							if (noHid && ctx.rowHidden && ctx.rowHidden(x.sheet, r)) continue;
							var row = [];
							for (var c = B.c1; c <= B.c2; c++) { var cl = noNest ? ctx.cellAt(x.sheet, r, c) : null, v = cl && cl.f && /SUBTOTAL\s*\(|AGGREGATE\s*\(/i.test(cl.f) ? null : x.ctx.get(x.sheet, r, c); row.push(noErr && isErr(v) ? null : v); }
							rows.push(row);
						}
						return new Arr(rows.length ? rows : [[null]]);
					}
					var A = X.toArr(x); return noErr ? new Arr(A.rows.map(function (q) { return q.map(function (v) { return isErr(v) ? null : v; }); })) : A;
				};
				for (var i = 2; i < a.length; i++) if (isErr(a[i])) return a[i];   // the range itself is broken (#REF!): not an error to skip
				return f > 13 ? FN[fn]([clean(a[2]), a[3]], ctx) : FN[fn](a.slice(2).map(clean), ctx);
			},
			ROUND: lift(function (x, d) { x = num(x); d = d === undefined ? 0 : num(d); return firstErr(x, d) || roundHalfAway(x, d); }),
			ROUNDUP: lift(function (x, d) { x = num(x); d = d === undefined ? 0 : num(d); if (firstErr(x, d)) return firstErr(x, d); var f = Math.pow(10, Math.trunc(d)), y = Math.abs(x) * f; y = Math.abs(y - Math.round(y)) < 1e-9 ? Math.round(y) : Math.ceil(y); return (x < 0 ? -1 : 1) * y / f; }),
			ROUNDDOWN: lift(function (x, d) { x = num(x); d = d === undefined ? 0 : num(d); if (firstErr(x, d)) return firstErr(x, d); var f = Math.pow(10, Math.trunc(d)), y = Math.abs(x) * f; y = Math.abs(y - Math.round(y)) < 1e-9 ? Math.round(y) : Math.floor(y); return (x < 0 ? -1 : 1) * y / f; }),
			TRUNC: lift(function (x, d) { x = num(x); d = d === undefined ? 0 : num(d); if (firstErr(x, d)) return firstErr(x, d); var f = Math.pow(10, Math.trunc(d)); return int(roundHalfAway(x * f, 9)) / f; }),
			MROUND: lift(function (x, m) { x = num(x); m = num(m); if (firstErr(x, m)) return firstErr(x, m); if (m === 0) return 0; if (x * m < 0) return NUM; return roundHalfAway(x / m, 0) * m; }),
			CEILING: lift(function (x, s) { x = num(x); s = s === undefined ? 1 : num(s); if (firstErr(x, s)) return firstErr(x, s); if (s === 0) return 0; if (x > 0 && s < 0) return NUM; return Math.ceil(roundHalfAway(x / s, 9)) * s; }),
			"CEILING.MATH": lift(function (x, s, mode) { x = num(x); s = s === undefined ? 1 : Math.abs(num(s)); mode = mode === undefined ? 0 : num(mode); if (firstErr(x, s, mode)) return firstErr(x, s, mode); if (s === 0) return 0; var q = roundHalfAway(x / s, 9); return (x < 0 && mode ? Math.floor(q) : Math.ceil(q)) * s; }),
			FLOOR: lift(function (x, s) { x = num(x); s = s === undefined ? 1 : num(s); if (firstErr(x, s)) return firstErr(x, s); if (s === 0) return DIV; if (x > 0 && s < 0) return NUM; return Math.floor(roundHalfAway(x / s, 9)) * s; }),
			"FLOOR.MATH": lift(function (x, s, mode) { x = num(x); s = s === undefined ? 1 : Math.abs(num(s)); mode = mode === undefined ? 0 : num(mode); if (firstErr(x, s, mode)) return firstErr(x, s, mode); if (s === 0) return 0; var q = roundHalfAway(x / s, 9); return (x < 0 && mode ? Math.ceil(q) : Math.floor(q)) * s; }),
			INT: lift(function (x) { x = num(x); return isErr(x) ? x : Math.floor(x); }),
			MOD: lift(function (x, y) { x = num(x); y = num(y); if (firstErr(x, y)) return firstErr(x, y); if (y === 0) return DIV; var r = x - y * Math.floor(x / y); return Math.abs(r) < 1e-12 ? 0 : roundHalfAway(r, 12); }),
			QUOTIENT: lift(function (x, y) { x = num(x); y = num(y); if (firstErr(x, y)) return firstErr(x, y); if (y === 0) return DIV; return int(x / y); }),
			POWER: lift(function (x, y) { x = num(x); y = num(y); if (firstErr(x, y)) return firstErr(x, y); if (x === 0 && y === 0) return NUM; var r = Math.pow(x, y); return isFinite(r) ? r : (x === 0 ? DIV : NUM); }),
			ABS: lift(function (x) { x = num(x); return isErr(x) ? x : Math.abs(x); }),
			SIGN: lift(function (x) { x = num(x); return isErr(x) ? x : x > 0 ? 1 : x < 0 ? -1 : 0; }),
			SQRT: lift(function (x) { x = num(x); if (isErr(x)) return x; return x < 0 ? NUM : Math.sqrt(x); }),
			SQRTPI: lift(function (x) { x = num(x); if (isErr(x)) return x; return x < 0 ? NUM : Math.sqrt(x * Math.PI); }),
			EXP: lift(function (x) { x = num(x); return isErr(x) ? x : ret(Math.exp(x)); }),
			LN: lift(function (x) { x = num(x); if (isErr(x)) return x; return x <= 0 ? NUM : Math.log(x); }),
			LOG: lift(function (x, b) { x = num(x); b = b === undefined ? 10 : num(b); if (firstErr(x, b)) return firstErr(x, b); if (x <= 0 || b <= 0) return NUM; if (b === 1) return DIV; return Math.log(x) / Math.log(b); }),
			LOG10: lift(function (x) { x = num(x); if (isErr(x)) return x; return x <= 0 ? NUM : Math.log10(x); }),
			PI: function () { return Math.PI; },
			SIN: lift(function (x) { x = num(x); return isErr(x) ? x : Math.sin(x); }), COS: lift(function (x) { x = num(x); return isErr(x) ? x : Math.cos(x); }),
			TAN: lift(function (x) { x = num(x); return isErr(x) ? x : Math.tan(x); }),
			ASIN: lift(function (x) { x = num(x); if (isErr(x)) return x; return Math.abs(x) > 1 ? NUM : Math.asin(x); }), ACOS: lift(function (x) { x = num(x); if (isErr(x)) return x; return Math.abs(x) > 1 ? NUM : Math.acos(x); }),
			ATAN: lift(function (x) { x = num(x); return isErr(x) ? x : Math.atan(x); }),
			ATAN2: lift(function (x, y) { x = num(x); y = num(y); if (firstErr(x, y)) return firstErr(x, y); if (x === 0 && y === 0) return DIV; return Math.atan2(y, x); }),
			SINH: lift(function (x) { x = num(x); return isErr(x) ? x : Math.sinh(x); }), COSH: lift(function (x) { x = num(x); return isErr(x) ? x : Math.cosh(x); }), TANH: lift(function (x) { x = num(x); return isErr(x) ? x : Math.tanh(x); }),
			DEGREES: lift(function (x) { x = num(x); return isErr(x) ? x : x * 180 / Math.PI; }), RADIANS: lift(function (x) { x = num(x); return isErr(x) ? x : x * Math.PI / 180; }),
			FACT: lift(function (x) { x = num(x); if (isErr(x)) return x; x = Math.floor(x); if (x < 0) return NUM; var r = 1; for (var i = 2; i <= x; i++) r *= i; return ret(r); }),
			FACTDOUBLE: lift(function (x) { x = num(x); if (isErr(x)) return x; x = Math.floor(x); if (x < -1) return NUM; var r = 1; for (var i = x; i > 1; i -= 2) r *= i; return ret(r); }),
			COMBIN: lift(function (n, k) { n = num(n); k = num(k); if (firstErr(n, k)) return firstErr(n, k); n = Math.floor(n); k = Math.floor(k); if (n < 0 || k < 0 || k > n) return NUM; var r = 1; for (var i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }),
			PERMUT: lift(function (n, k) { n = num(n); k = num(k); if (firstErr(n, k)) return firstErr(n, k); n = Math.floor(n); k = Math.floor(k); if (n < 0 || k < 0 || k > n) return NUM; var r = 1; for (var i = 0; i < k; i++) r *= n - i; return r; }),
			GCD: function (a) { var n = nums(a); if (isErr(n)) return n; if (n.some(function (x) { return x < 0; })) return NUM; var g = function (x, y) { x = Math.floor(x); y = Math.floor(y); while (y) { var t = y; y = x % y; x = t; } return x; }; return n.reduce(g, 0); },
			LCM: function (a) { var n = nums(a); if (isErr(n)) return n; if (n.some(function (x) { return x < 0; })) return NUM; var g = function (x, y) { while (y) { var t = y; y = x % y; x = t; } return x; }; return n.reduce(function (acc, x) { x = Math.floor(x); return acc === 0 || x === 0 ? 0 : acc * x / g(acc, x); }, 1); },
			EVEN: lift(function (x) { x = num(x); if (isErr(x)) return x; var s = x < 0 ? -1 : 1, a = Math.ceil(Math.abs(x)); return s * (a % 2 ? a + 1 : a); }),
			ODD: lift(function (x) { x = num(x); if (isErr(x)) return x; var s = x < 0 ? -1 : 1, a = Math.ceil(Math.abs(x)); return s * (a % 2 ? a : a + 1); }),
			RAND: function () { return Math.random(); },
			RANDBETWEEN: function (a) { var lo = num(scalar(a[0])), hi = num(scalar(a[1])); if (firstErr(lo, hi)) return firstErr(lo, hi); lo = Math.ceil(lo); hi = Math.floor(hi); if (hi < lo) return NUM; return lo + Math.floor(Math.random() * (hi - lo + 1)); }
		};
		M.MEDIAN = M.MEDIAN; M["MODE.SNGL"] = M.MODE; M.STDEV = M["STDEV.S"]; M.STDEVP = M["STDEV.P"]; M.VAR = M["VAR.S"]; M.VARP = M["VAR.P"]; M.RANK = M["RANK.EQ"];
		M.PERCENTILE = M["PERCENTILE.INC"]; M.QUARTILE = M["QUARTILE.INC"]; M.PEARSON = M.CORREL; M["CEILING.PRECISE"] = M["CEILING.MATH"]; M["FLOOR.PRECISE"] = M["FLOOR.MATH"]; M["ISO.CEILING"] = M["CEILING.MATH"];

		/* ---------- conditional sums and counts ---------- */
		M.COUNTIF = function (a) { var m = matches([[a[0], a[1]]]), k = 0; m.ok.forEach(function (r) { r.forEach(function (x) { if (x) k++; }); }); return k; };
		M.COUNTIFS = function (a) { if (a.length < 2 || a.length % 2) return VAL; var m = matches(pairsOf(a, 0)), k = 0; m.ok.forEach(function (r) { r.forEach(function (x) { if (x) k++; }); }); return k; };
		M.SUMIF = function (a) { var m = matches([[a[0], a[1]]]), v = numsOnly(valuesAt(a.length > 2 && a[2] !== undefined ? a[2] : a[0], m)); return isErr(v) ? v : sum(v); };
		M.SUMIFS = function (a) { if (a.length < 3 || a.length % 2 === 0) return VAL; var m = matches(pairsOf(a, 1)), v = numsOnly(valuesAt(a[0], m)); return isErr(v) ? v : sum(v); };
		M.AVERAGEIF = function (a) { var m = matches([[a[0], a[1]]]), v = numsOnly(valuesAt(a.length > 2 && a[2] !== undefined ? a[2] : a[0], m)); return isErr(v) ? v : v.length ? mean(v) : DIV; };
		M.AVERAGEIFS = function (a) { if (a.length < 3 || a.length % 2 === 0) return VAL; var m = matches(pairsOf(a, 1)), v = numsOnly(valuesAt(a[0], m)); return isErr(v) ? v : v.length ? mean(v) : DIV; };
		M.MAXIFS = function (a) { if (a.length < 3 || a.length % 2 === 0) return VAL; var m = matches(pairsOf(a, 1)), v = numsOnly(valuesAt(a[0], m)); return isErr(v) ? v : v.length ? Math.max.apply(null, v) : 0; };
		M.MINIFS = function (a) { if (a.length < 3 || a.length % 2 === 0) return VAL; var m = matches(pairsOf(a, 1)), v = numsOnly(valuesAt(a[0], m)); return isErr(v) ? v : v.length ? Math.min.apply(null, v) : 0; };

		/* ---------- logic and information ---------- */
		function logic(a, op) {
			var any = false, res = op === "and", cnt = 0, e = null;
			a.forEach(function (x) {
				if (e) return;
				if (x instanceof Range || x instanceof Arr) x.each(function (v) { if (isErr(v)) { e = v; return false; } if (typeof v === "number" || typeof v === "boolean") { any = true; if (op === "and" && !v) res = false; if (op === "or" && v) res = true; if (v) cnt++; } });
				else if (x !== undefined) { var b = bool(x); if (isErr(b)) e = b; else { any = true; if (op === "and" && !b) res = false; if (op === "or" && b) res = true; if (b) cnt++; } }
			});
			if (e) return e; if (!any) return VAL;
			return op === "xor" ? cnt % 2 === 1 : res;
		}
		M.AND = function (a) { return logic(a, "and"); }; M.OR = function (a) { return logic(a, "or"); }; M.XOR = function (a) { return logic(a, "xor"); };
		M.NOT = lift(function (x) { var b = bool(x); return isErr(b) ? b : !b; });
		M.TRUE = function () { return true; }; M.FALSE = function () { return false; };
		M.NA = function () { return NA; };
		M.ISBLANK = lift(function (x) { return x == null; });
		M.ISNUMBER = lift(function (x) { return typeof x === "number"; });
		M.ISTEXT = lift(function (x) { return typeof x === "string"; });
		M.ISNONTEXT = lift(function (x) { return typeof x !== "string"; });
		M.ISLOGICAL = lift(function (x) { return typeof x === "boolean"; });
		M.ISERROR = lift(function (x) { return isErr(x); });
		M.ISERR = lift(function (x) { return isErr(x) && x.code !== "#N/A"; });
		M.ISNA = lift(function (x) { return isErr(x) && x.code === "#N/A"; });
		M.ISEVEN = lift(function (x) { x = num(x); return isErr(x) ? x : Math.floor(Math.abs(x)) % 2 === 0; });
		M.ISODD = lift(function (x) { x = num(x); return isErr(x) ? x : Math.floor(Math.abs(x)) % 2 === 1; });
		M.ISREF = function (a) { return a[0] instanceof Range; };
		M.ISFORMULA = function (a, ctx) { var r = a[0]; if (!(r instanceof Range)) return VAL; var cl = ctx.cellAt ? ctx.cellAt(r.sheet, r.g.s.r, r.g.s.c) : null; return !!(cl && cl.f); };
		M.N = function (a) { var x = scalar(a[0]); return typeof x === "number" ? x : x === true ? 1 : isErr(x) ? x : 0; };
		M.T = function (a) { var x = scalar(a[0]); return typeof x === "string" ? x : isErr(x) ? x : ""; };
		M.TYPE = function (a) { var x = a[0]; if (x instanceof Arr || isMulti(x)) return 64; x = scalar(x); return typeof x === "number" || x == null ? 1 : typeof x === "string" ? 2 : typeof x === "boolean" ? 4 : isErr(x) ? 16 : 1; };
		M["ERROR.TYPE"] = function (a) { var x = scalar(a[0]); if (!isErr(x)) return NA; return { "#NULL!": 1, "#DIV/0!": 2, "#VALUE!": 3, "#REF!": 4, "#NAME?": 5, "#NUM!": 6, "#N/A": 7, "#SPILL!": 9, "#CALC!": 14 }[x.code] || NA; };

		/* ---------- text ---------- */
		function T1(fn) { return lift(function () { for (var i = 0; i < arguments.length; i++) if (isErr(arguments[i])) return arguments[i]; return fn.apply(null, arguments); }); }
		M.LEN = T1(function (s) { return txt(s).length; });
		M.UPPER = T1(function (s) { return txt(s).toUpperCase(); });
		M.LOWER = T1(function (s) { return txt(s).toLowerCase(); });
		M.PROPER = T1(function (s) { return txt(s).toLowerCase().replace(/(^|[^A-Za-zÀ-ÿ'])([a-zà-ÿ])/g, function (m, p, c) { return p + c.toUpperCase(); }).replace(/([A-Za-zÀ-ÿ])'([a-z])/g, function (m, a, b) { return a + "'" + b.toUpperCase(); }); });
		M.TRIM = T1(function (s) { return txt(s).replace(/ +/g, " ").trim(); });
		M.CLEAN = T1(function (s) { return txt(s).replace(/[\x00-\x1f]/g, ""); });
		M.LEFT = T1(function (s, n) { n = n === undefined ? 1 : num(n); if (isErr(n)) return n; if (n < 0) return VAL; return txt(s).slice(0, Math.floor(n)); });
		M.RIGHT = T1(function (s, n) { n = n === undefined ? 1 : num(n); if (isErr(n)) return n; if (n < 0) return VAL; var t = txt(s); n = Math.floor(n); return n ? t.slice(-n) : ""; });
		M.MID = T1(function (s, st, n) { st = num(st); n = num(n); if (firstErr(st, n)) return firstErr(st, n); if (st < 1 || n < 0) return VAL; return txt(s).substr(Math.floor(st) - 1, Math.floor(n)); });
		M.REPT = T1(function (s, n) { n = num(n); if (isErr(n)) return n; if (n < 0) return VAL; var t = txt(s); if (t.length * n > 32767) return VAL; return new Array(Math.floor(n) + 1).join(t); });
		M.EXACT = T1(function (a, b) { return txt(a) === txt(b); });
		M.FIND = T1(function (f, s, st) { st = st === undefined ? 1 : num(st); if (isErr(st)) return st; var t = txt(s); if (st < 1 || st > t.length + 1) return VAL; var i = t.indexOf(txt(f), Math.floor(st) - 1); return i < 0 ? VAL : i + 1; });
		M.SEARCH = T1(function (f, s, st) {
			st = st === undefined ? 1 : num(st); if (isErr(st)) return st;
			var t = txt(s), q = txt(f); if (st < 1 || st > t.length + 1) return VAL;
			if (/[*?]/.test(q)) { var re = new RegExp(wild(q).source.slice(1, -1), "i"), sub = t.slice(Math.floor(st) - 1), m = re.exec(sub); return m ? m.index + Math.floor(st) : VAL; }
			var i = t.toLowerCase().indexOf(q.toLowerCase(), Math.floor(st) - 1); return i < 0 ? VAL : i + 1;
		});
		M.SUBSTITUTE = T1(function (s, o, n, inst) {
			var t = txt(s), a = txt(o), b = txt(n); if (a === "") return t;
			if (inst === undefined) return t.split(a).join(b);
			inst = num(inst); if (isErr(inst)) return inst; if (inst < 1) return VAL;
			var i = -1; for (var k = 0; k < Math.floor(inst); k++) { i = t.indexOf(a, i + 1); if (i < 0) return t; }
			return t.slice(0, i) + b + t.slice(i + a.length);
		});
		M.REPLACE = T1(function (s, st, n, nw) { st = num(st); n = num(n); if (firstErr(st, n)) return firstErr(st, n); if (st < 1 || n < 0) return VAL; var t = txt(s); return t.slice(0, Math.floor(st) - 1) + txt(nw) + t.slice(Math.floor(st) - 1 + Math.floor(n)); });
		M.CHAR = T1(function (n) { n = num(n); if (isErr(n)) return n; n = Math.floor(n); if (n < 1 || n > 255) return VAL; return n < 128 ? String.fromCharCode(n) : new TextDecoder("windows-1252").decode(new Uint8Array([n])); });
		M.UNICHAR = T1(function (n) { n = num(n); if (isErr(n)) return n; n = Math.floor(n); if (n < 1 || n > 0x10FFFF) return VAL; return String.fromCodePoint(n); });
		M.CODE = T1(function (s) { var t = txt(s); return t ? t.charCodeAt(0) : VAL; });
		M.UNICODE = T1(function (s) { var t = txt(s); return t ? t.codePointAt(0) : VAL; });
		M.VALUE = T1(function (s) { if (typeof s === "number") return s; if (typeof s === "boolean") return VAL; var t = txt(s).trim(); if (t === "") return 0; var n = parseNumberText(t); if (n) return n.v; var d = X.dateText(t); return d != null ? d : VAL; });
		M.NUMBERVALUE = T1(function (s, dec, grp) { var t = txt(s).replace(/\s/g, ""), d = dec === undefined ? "." : txt(dec), g = grp === undefined ? "," : txt(grp); if (g) t = t.split(g).join(""); if (d !== ".") t = t.split(d).join("."); var pct = 0; while (/%$/.test(t)) { pct++; t = t.slice(0, -1); } if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return VAL; return +t / Math.pow(100, pct); });
		M.TEXT = T1(function (v, f) { var x = v; if (typeof x === "string") { var n = parseNumberText(x); if (n) x = n.v; else { var d = X.dateText(x); if (d != null) x = d; } } if (typeof x === "boolean") return txt(x); return textFormat(x, txt(f)); });
		M.FIXED = T1(function (v, d, nc) { v = num(v); d = d === undefined ? 2 : num(d); if (firstErr(v, d)) return firstErr(v, d); var r = roundHalfAway(v, d), s = Math.abs(r).toFixed(Math.max(0, d)); if (!(nc !== undefined && bool(nc) === true)) s = s.replace(/^(\d+)/, function (m) { return m.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }); return (r < 0 ? "-" : "") + s; });
		M.DOLLAR = T1(function (v, d) { v = num(v); d = d === undefined ? 2 : num(d); if (firstErr(v, d)) return firstErr(v, d); var r = roundHalfAway(v, d), s = Math.abs(r).toFixed(Math.max(0, d)).replace(/^(\d+)/, function (m) { return m.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }); return r < 0 ? "($" + s + ")" : "$" + s; });
		M.CONCATENATE = function (a) { var s = ""; for (var i = 0; i < a.length; i++) { if (isMulti(a[i])) return lift(function () { return Array.prototype.map.call(arguments, txt).join(""); })(a); var t = txt(a[i]); if (isErr(t)) return t; s += t; } return s; };
		M.CONCAT = function (a) { var s = "", e = null; a.forEach(function (x) { if (e) return; if (x instanceof Range || x instanceof Arr) x.each(function (v) { if (isErr(v)) { e = v; return false; } s += txt(v); }); else if (x !== undefined) { var t = txt(x); if (isErr(t)) e = t; else s += t; } }); return e || (s.length > 32767 ? VAL : s); };
		M.TEXTJOIN = function (a) {
			var d = arrOf(a[0]), ign = bool(scalar(a[1])); if (isErr(ign)) return ign;
			var parts = [], e = null;
			a.slice(2).forEach(function (x) { if (e) return; if (x instanceof Range || x instanceof Arr) x.each(function (v) { if (isErr(v)) { e = v; return false; } var t = txt(v); if (!(ign && t === "")) parts.push(t); }); else if (x !== undefined) { if (isErr(x)) { e = x; return; } var t = txt(x); if (!(ign && t === "")) parts.push(t); } });
			if (e) return e;
			var ds = []; d.each(function (v) { ds.push(txt(v)); }); if (!ds.length) ds = [""];
			var out = ""; parts.forEach(function (p, i) { out += (i ? ds[(i - 1) % ds.length] : "") + p; });
			return out.length > 32767 ? VAL : out;
		};
		function beforeAfter(after) {
			return lift(function (s, dl, inst, mm, me, nf) {
				var t = txt(s), d = txt(dl), n = inst === undefined ? 1 : num(inst), ci = mm !== undefined && num(mm) === 1, end = me !== undefined && num(me) === 1;
				if (isErr(n)) return n; if (n === 0) return VAL;
				var hay = ci ? t.toLowerCase() : t, nd = ci ? d.toLowerCase() : d, pos = -1;
				if (n > 0) { var from = 0; for (var k = 0; k < n; k++) { pos = hay.indexOf(nd, from); if (pos < 0) break; from = pos + Math.max(1, nd.length); } if (pos < 0 && end && k === n - 1) pos = t.length; }
				else { var from2 = hay.length; for (var k2 = 0; k2 < -n; k2++) { pos = hay.lastIndexOf(nd, from2); if (pos < 0) break; from2 = pos - 1; } if (pos < 0 && end && k2 === -n - 1) pos = 0; }
				if (pos < 0) return nf === undefined ? NA : nf;
				return after ? t.slice(pos + d.length) : t.slice(0, pos);
			}, 1);
		}
		M.TEXTBEFORE = beforeAfter(false); M.TEXTAFTER = beforeAfter(true);
		M.TEXTSPLIT = function (a) {
			var t = txt(scalar(a[0])); if (isErr(t)) return t;
			var cd = a[1] === undefined ? [] : flat([a[1]]).map(txt), rd = a[2] === undefined ? [] : flat([a[2]]).map(txt), ign = a[3] !== undefined && bool(scalar(a[3])) === true, pad = a[5] === undefined ? NA : scalar(a[5]);
			var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
			var split = function (s, ds) { if (!ds.length) return [s]; var parts = s.split(new RegExp(ds.filter(Boolean).map(esc).join("|"))); return ign ? parts.filter(function (p) { return p !== ""; }) : parts; };
			var rows = split(t, rd).map(function (r) { return split(r, cd); }), w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
			return new Arr(rows.map(function (r) { while (r.length < w) r.push(pad); return r; }));
		};

		/* ---------- dates and times ---------- */
		M.DATE = lift(function (y, m, d) {
			y = num(y); m = num(m); d = num(d); if (firstErr(y, m, d)) return firstErr(y, m, d);
			y = Math.floor(y); m = Math.floor(m); d = Math.floor(d);
			if (y < 1900) y += 1900; if (y < 1900 || y > 9999) return NUM;
			var t = Date.UTC(y, m - 1, 1) + (d - 1) * 864e5, dt = new Date(t), s = fromYMD(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
			return s < 0 ? NUM : s;
		});
		M.TIME = lift(function (h, mi, s) { h = num(h); mi = num(mi); s = num(s); if (firstErr(h, mi, s)) return firstErr(h, mi, s); var t = (Math.floor(h) * 3600 + Math.floor(mi) * 60 + Math.floor(s)) / 86400; return t < 0 ? NUM : t - Math.floor(t); });
		M.TODAY = function (a, ctx) { var d = new Date(ctx && ctx.now != null ? ctx.now : Date.now()); return fromYMD(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
		M.NOW = function (a, ctx) { var d = new Date(ctx && ctx.now != null ? ctx.now : Date.now()); return fromYMD(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
		M.YEAR = lift(function (s) { s = serialArg(s); return isErr(s) ? s : ymd(Math.floor(s)).y; });
		M.MONTH = lift(function (s) { s = serialArg(s); return isErr(s) ? s : ymd(Math.floor(s)).m; });
		M.DAY = lift(function (s) { s = serialArg(s); return isErr(s) ? s : ymd(Math.floor(s)).d; });
		M.HOUR = lift(function (s) { s = serialArg(s); return isErr(s) ? s : Math.floor(Math.round((s - Math.floor(s)) * 86400) / 3600) % 24; });
		M.MINUTE = lift(function (s) { s = serialArg(s); return isErr(s) ? s : Math.floor(Math.round((s - Math.floor(s)) * 86400) % 3600 / 60); });
		M.SECOND = lift(function (s) { s = serialArg(s); return isErr(s) ? s : Math.round((s - Math.floor(s)) * 86400) % 60; });
		M.WEEKDAY = lift(function (s, t) {
			s = serialArg(s); t = t === undefined ? 1 : num(t); if (firstErr(s, t)) return firstErr(s, t);
			var w = wdOf(Math.floor(s));
			if (t === 1 || t === 17) return w + 1; if (t === 2 || t === 11) return (w + 6) % 7 + 1; if (t === 3) return (w + 6) % 7;
			if (t >= 12 && t <= 16) return (w - (t - 10) + 7) % 7 + 1;
			return NUM;
		});
		M.WEEKNUM = lift(function (s, t) {
			s = serialArg(s); t = t === undefined ? 1 : num(t); if (firstErr(s, t)) return firstErr(s, t);
			if (t === 21) return M.ISOWEEKNUM([s]);
			var start = { 1: 0, 17: 0, 2: 1, 11: 1, 12: 2, 13: 3, 14: 4, 15: 5, 16: 6 }[t]; if (start == null) return NUM;
			var d = ymd(Math.floor(s)), jan1 = fromYMD(d.y, 1, 1), off = (wdOf(jan1) - start + 7) % 7;
			return Math.floor((Math.floor(s) - jan1 + off) / 7) + 1;
		});
		M.ISOWEEKNUM = lift(function (s) { s = serialArg(s); if (isErr(s)) return s; var dt = toDate(Math.floor(s)), day = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - day + 3); var fy = new Date(Date.UTC(dt.getUTCFullYear(), 0, 4)); return 1 + Math.round(((dt - fy) / 864e5 - 3 + ((fy.getUTCDay() + 6) % 7)) / 7); });
		M.EOMONTH = lift(function (s, m) { s = serialArg(s); m = num(m); if (firstErr(s, m)) return firstErr(s, m); var d = ymd(Math.floor(s)), mo = d.m + Math.trunc(m), y = d.y + Math.floor((mo - 1) / 12); mo = ((mo - 1) % 12 + 12) % 12 + 1; return fromYMD(y, mo, lastDay(y, mo)); });
		M.EDATE = lift(function (s, m) { s = serialArg(s); m = num(m); if (firstErr(s, m)) return firstErr(s, m); return addMonths(s, Math.trunc(m)); });
		M.DAYS = lift(function (b, a) { b = num(b); a = num(a); if (firstErr(a, b)) return firstErr(a, b); return Math.floor(b) - Math.floor(a); });
		M.DAYS360 = lift(function (a, b, m) { a = num(a); b = num(b); if (firstErr(a, b)) return firstErr(a, b); return days360(Math.floor(a), Math.floor(b), m !== undefined && bool(m) === true); });
		M.DATEVALUE = T1(function (s) { var d = X.dateText(txt(s)); return d == null ? VAL : Math.floor(d); });
		M.TIMEVALUE = T1(function (s) { var t = txt(s).trim(), d = X.timeText(t); if (d == null) { var dd = X.dateText(t); if (dd == null) return VAL; d = dd; } return d - Math.floor(d); });
		M.NETWORKDAYS = function (a) { var s = num(scalar(a[0])), e = num(scalar(a[1])); if (firstErr(s, e)) return firstErr(s, e); return networkdays(s, e, holidaySet(a[2]), weekendMask(1)); };
		M["NETWORKDAYS.INTL"] = function (a) { var s = num(scalar(a[0])), e = num(scalar(a[1])); if (firstErr(s, e)) return firstErr(s, e); var w = weekendMask(a[2] === undefined ? 1 : scalar(a[2])); if (!w) return NUM; return networkdays(s, e, holidaySet(a[3]), w); };
		M.WORKDAY = function (a) { var s = num(scalar(a[0])), d = num(scalar(a[1])); if (firstErr(s, d)) return firstErr(s, d); return workday(s, d, holidaySet(a[2]), weekendMask(1)); };
		M["WORKDAY.INTL"] = function (a) { var s = num(scalar(a[0])), d = num(scalar(a[1])); if (firstErr(s, d)) return firstErr(s, d); var w = weekendMask(a[2] === undefined ? 1 : scalar(a[2])); if (!w) return NUM; return workday(s, d, holidaySet(a[3]), w); };
		M.DATEDIF = lift(function (a, b, u) {
			a = num(a); b = num(b); if (firstErr(a, b)) return firstErr(a, b); a = Math.floor(a); b = Math.floor(b); if (b < a) return NUM;
			var A = ymd(a), B = ymd(b), unit = txt(u).toUpperCase();
			var months = (B.y - A.y) * 12 + B.m - A.m - (B.d < A.d ? 1 : 0);
			if (unit === "D") return b - a; if (unit === "M") return months; if (unit === "Y") return Math.floor(months / 12);
			if (unit === "YM") return months % 12;
			if (unit === "MD") { var pm = B.m - 1, py = B.y; if (pm < 1) { pm = 12; py--; } return B.d >= A.d ? B.d - A.d : (lastDay(py, pm) - A.d + B.d < 0 ? 0 : Math.max(0, lastDay(py, pm) - A.d) + B.d); }
			if (unit === "YD") { var y2 = B.m > A.m || (B.m === A.m && B.d >= A.d) ? B.y : B.y - 1; return b - fromYMD(y2, A.m, Math.min(A.d, lastDay(y2, A.m))); }
			return NUM;
		});
		M.YEARFRAC = lift(function (a, b, basis) {
			a = num(a); b = num(b); basis = basis === undefined ? 0 : Math.floor(num(basis)); if (firstErr(a, b, basis)) return firstErr(a, b, basis);
			a = Math.floor(a); b = Math.floor(b); if (a > b) { var t = a; a = b; b = t; }
			if (basis === 0) return days360(a, b, false) / 360;
			if (basis === 2) return (b - a) / 360; if (basis === 3) return (b - a) / 365; if (basis === 4) return days360(a, b, true) / 360;
			if (basis === 1) {
				var A = ymd(a), B = ymd(b);
				if (A.y === B.y) return (b - a) / (isLeap(A.y) ? 366 : 365);
				var oneYear = B.y === A.y + 1 && (B.m < A.m || (B.m === A.m && B.d <= A.d));
				if (oneYear) { var leap = (isLeap(A.y) && (A.m < 3)) || (isLeap(B.y) && (B.m > 2 || (B.m === 2 && B.d === 29))); return (b - a) / (leap ? 366 : 365); }
				var total = 0; for (var y = A.y; y <= B.y; y++) total += isLeap(y) ? 366 : 365;
				return (b - a) / (total / (B.y - A.y + 1));
			}
			return NUM;
		});

		/* ---------- financial ---------- */
		function pmt(r, n, pv, fv, t) { if (r === 0) return -(pv + fv) / n; var q = Math.pow(1 + r, n); return -(r * (fv + pv * q)) / ((1 + r * t) * (q - 1)); }
		function fvf(r, n, p, pv, t) { if (r === 0) return -(pv + p * n); var q = Math.pow(1 + r, n); return -(pv * q + p * (1 + r * t) * (q - 1) / r); }
		function pvf(r, n, p, fv, t) { if (r === 0) return -(fv + p * n); var q = Math.pow(1 + r, n); return -(fv + p * (1 + r * t) * (q - 1) / r) / q; }
		function ipmt(r, per, n, pv, fv, t) { var p = pmt(r, n, pv, fv, t), i; if (per === 1) i = t === 1 ? 0 : -pv; else i = t === 1 ? fvf(r, per - 2, p, pv, 1) - p : fvf(r, per - 1, p, pv, 0); return i * r; }
		function fin(fn, req) { return lift(function () { var a = []; for (var i = 0; i < arguments.length; i++) { if (arguments[i] === undefined) { a.push(undefined); continue; } var v = num(arguments[i]); if (isErr(v)) return v; a.push(v); } if (a.length < req) return VAL; var r = fn.apply(null, a); return typeof r === "number" && !isFinite(r) ? NUM : r; }); }
		M.PMT = fin(function (r, n, pv, fv, t) { return n === 0 ? NUM : pmt(r, n, pv, fv || 0, t ? 1 : 0); }, 3);
		M.FV = fin(function (r, n, p, pv, t) { return fvf(r, n, p, pv || 0, t ? 1 : 0); }, 3);
		M.PV = fin(function (r, n, p, fv, t) { return pvf(r, n, p, fv || 0, t ? 1 : 0); }, 3);
		M.NPER = fin(function (r, p, pv, fv, t) { fv = fv || 0; t = t ? 1 : 0; if (r === 0) return p === 0 ? NUM : -(pv + fv) / p; var a = p * (1 + r * t) - fv * r, b = pv * r + p * (1 + r * t); if (a / b <= 0) return NUM; return Math.log(a / b) / Math.log(1 + r); }, 3);
		M.IPMT = fin(function (r, per, n, pv, fv, t) { t = t ? 1 : 0; if (per < 1 || per > n) return NUM; return ipmt(r, per, n, pv, fv || 0, t); }, 4);
		M.PPMT = fin(function (r, per, n, pv, fv, t) { t = t ? 1 : 0; fv = fv || 0; if (per < 1 || per > n) return NUM; return pmt(r, n, pv, fv, t) - ipmt(r, per, n, pv, fv, t); }, 4);
		M.RATE = fin(function (n, p, pv, fv, t, g) {
			fv = fv || 0; t = t ? 1 : 0; var r = g === undefined ? 0.1 : g;
			for (var i = 0; i < 100; i++) {
				var f = r === 0 ? pv + p * n + fv : pv * Math.pow(1 + r, n) + p * (1 + r * t) * (Math.pow(1 + r, n) - 1) / r + fv;
				var h = 1e-7 * Math.max(1, Math.abs(r)), r2 = r + h, f2 = r2 === 0 ? pv + p * n + fv : pv * Math.pow(1 + r2, n) + p * (1 + r2 * t) * (Math.pow(1 + r2, n) - 1) / r2 + fv;
				var d = (f2 - f) / h; if (!d || !isFinite(d)) return NUM;
				var nr = r - f / d; if (!isFinite(nr)) return NUM;
				if (Math.abs(nr - r) < 1e-10) return nr;
				r = nr; if (r <= -1) r = -0.999999;
			}
			return NUM;
		}, 3);
		M.NPV = function (a) { var r = num(scalar(a[0])); if (isErr(r)) return r; var n = nums(a.slice(1)); if (isErr(n)) return n; var s = 0; n.forEach(function (v, i) { s += v / Math.pow(1 + r, i + 1); }); return s; };
		function irr(vals, guess) {
			var npv = function (r) { var s = 0; for (var i = 0; i < vals.length; i++) s += vals[i] / Math.pow(1 + r, i); return s; };
			var dnpv = function (r) { var s = 0; for (var i = 1; i < vals.length; i++) s -= i * vals[i] / Math.pow(1 + r, i + 1); return s; };
			var r = guess;
			for (var k = 0; k < 100; k++) { var f = npv(r), d = dnpv(r); if (!d) break; var nr = r - f / d; if (!isFinite(nr)) break; if (Math.abs(nr - r) < 1e-12) return nr; r = nr <= -1 ? (r - 1) / 2 : nr; }
			var lo = -0.9999, hi = 10, flo = npv(lo), fhi = npv(hi); if (flo * fhi > 0) return NUM;
			for (var j = 0; j < 300; j++) { var mid = (lo + hi) / 2, fm = npv(mid); if (Math.abs(fm) < 1e-10) return mid; if (fm * flo < 0) { hi = mid; } else { lo = mid; flo = fm; } }
			return (lo + hi) / 2;
		}
		M.IRR = function (a) { var n = nums([a[0]]); if (isErr(n)) return n; var g = a[1] === undefined ? 0.1 : num(scalar(a[1])); if (!n.some(function (v) { return v > 0; }) || !n.some(function (v) { return v < 0; })) return NUM; return irr(n, g); };
		function xnpv(r, v, d) { var s = 0; for (var i = 0; i < v.length; i++) s += v[i] / Math.pow(1 + r, (d[i] - d[0]) / 365); return s; }
		M.XNPV = function (a) { var r = num(scalar(a[0])), v = nums([a[1]]), d = nums([a[2]]); if (firstErr(r, v, d)) return firstErr(r, v, d); if (v.length !== d.length) return NUM; return xnpv(r, v, d.map(Math.floor)); };
		M.XIRR = function (a) {
			var v = nums([a[0]]), d = nums([a[1]]); if (firstErr(v, d)) return firstErr(v, d); if (v.length !== d.length) return NUM; d = d.map(Math.floor);
			var r = a[2] === undefined ? 0.1 : num(scalar(a[2]));
			for (var k = 0; k < 100; k++) { var f = xnpv(r, v, d), h = 1e-7, df = (xnpv(r + h, v, d) - f) / h; if (!df) break; var nr = r - f / df; if (Math.abs(nr - r) < 1e-12) return nr; r = nr <= -1 ? -0.99 : nr; }
			return NUM;
		};
		M.SLN = fin(function (c, s, l) { return l === 0 ? DIV : (c - s) / l; }, 3);
		M.SYD = fin(function (c, s, l, p) { return l === 0 ? DIV : (c - s) * (l - p + 1) * 2 / (l * (l + 1)); }, 4);
		M.DDB = fin(function (c, s, l, p, f) { f = f === undefined ? 2 : f; var v = c, d = 0; for (var i = 1; i <= p; i++) { d = Math.min(v * f / l, Math.max(0, v - s)); v -= d; } return d; }, 4);
		M.EFFECT = fin(function (r, n) { n = Math.floor(n); if (r <= 0 || n < 1) return NUM; return Math.pow(1 + r / n, n) - 1; }, 2);
		M.NOMINAL = fin(function (r, n) { n = Math.floor(n); if (r <= 0 || n < 1) return NUM; return n * (Math.pow(1 + r, 1 / n) - 1); }, 2);
		M.RRI = fin(function (n, pv, fv) { if (n <= 0) return NUM; return Math.pow(fv / pv, 1 / n) - 1; }, 3);
		M.CUMIPMT = fin(function (r, n, pv, s, e, t) { var x = 0; for (var p = Math.ceil(s); p <= Math.floor(e); p++) x += ipmt(r, p, n, pv, 0, t ? 1 : 0); return x; }, 6);
		M.CUMPRINC = fin(function (r, n, pv, s, e, t) { var x = 0, P = pmt(r, n, pv, 0, t ? 1 : 0); for (var p = Math.ceil(s); p <= Math.floor(e); p++) x += P - ipmt(r, p, n, pv, 0, t ? 1 : 0); return x; }, 6);

		/* ---------- lookup and reference ---------- */
		function lookCmp(a, b) { return compare(a, b); }
		function eqLook(needle, wildOk) {
			if (typeof needle === "string" && wildOk && /[*?~]/.test(needle)) { var re = wild(needle); return function (v) { return typeof v === "string" && re.test(v); }; }
			return function (v) { if (v == null) v = typeof needle === "string" ? null : v; return v != null && typeRank0(v) === typeRank0(needle) && lookCmp(v, needle) === 0; };
		}
		function typeRank0(x) { return typeof x === "number" ? 0 : typeof x === "string" ? 1 : typeof x === "boolean" ? 2 : 3; }
		function vector(x) { var a = arrOf(x); if (a.h === 1) return a.rows[0].slice(); if (a.w === 1) return a.rows.map(function (r) { return r[0]; }); return null; }
		// sorted (approximate) search like Excel: the last position whose value is <= needle (asc) / >= needle (desc), same type only
		function approx(vals, needle, desc) {
			var lo = 0, hi = vals.length - 1, best = -1, t = typeRank0(needle);
			while (lo <= hi) {
				var mid = (lo + hi) >> 1, v = vals[mid], m2 = mid;
				while (m2 >= lo && (v == null || typeRank0(v) !== t)) { m2--; v = vals[m2]; }
				if (m2 < lo) { lo = mid + 1; continue; }
				var c = lookCmp(v, needle);
				if (desc ? c >= 0 : c <= 0) { best = m2; lo = mid + 1; } else hi = m2 - 1;
			}
			return best;
		}
		function findIn(vals, needle, mode, search) {   // XLOOKUP / XMATCH: mode 0 exact, -1 exact or next smaller, 1 exact or next larger, 2 wildcard
			var n = vals.length, order = [];
			if (search === 2 || search === -2) {
				var asc = search === 2, lo = 0, hi = n - 1, hit = -1;
				while (lo <= hi) { var mid = (lo + hi) >> 1, c = lookCmp(vals[mid], needle); if (c === 0) { hit = mid; if (asc) hi = mid - 1; else lo = mid + 1; } else if (asc ? c < 0 : c > 0) lo = mid + 1; else hi = mid - 1; }
				if (hit >= 0 || mode === 0 || mode === 2) return hit;
				// next smaller / larger in a sorted list
				var cand = -1; for (var q = 0; q < n; q++) { var v = vals[q]; if (v == null || typeRank0(v) !== typeRank0(needle)) continue; var cc = lookCmp(v, needle); if ((mode === -1 && cc < 0 && (cand < 0 || lookCmp(v, vals[cand]) > 0)) || (mode === 1 && cc > 0 && (cand < 0 || lookCmp(v, vals[cand]) < 0))) cand = q; } return cand;
			}
			for (var i = 0; i < n; i++) order.push(search === -1 ? n - 1 - i : i);
			var eq = eqLook(needle, mode === 2), best = -1;
			for (var k = 0; k < n; k++) { var j = order[k], x = vals[j]; if (eq(x)) return j; if (mode === -1 || mode === 1) { if (x == null || typeRank0(x) !== typeRank0(needle)) continue; var c2 = lookCmp(x, needle); if ((mode === -1 && c2 < 0 && (best < 0 || lookCmp(x, vals[best]) > 0)) || (mode === 1 && c2 > 0 && (best < 0 || lookCmp(x, vals[best]) < 0))) best = j; } }
			return best;
		}
		function sliceOf(x, i, byRow) {   // row i (byRow) or column i of x, as a Range when x is one
			if (x instanceof Range) { var g = x.g, B = x.box(); return byRow ? new Range(x.sheet, { s: { r: g.s.r + i, c: g.s.c }, e: { r: g.s.r + i, c: B.c2 } }, x.ctx) : new Range(x.sheet, { s: { r: g.s.r, c: g.s.c + i }, e: { r: B.r2, c: g.s.c + i } }, x.ctx); }
			var a = arrOf(x); return byRow ? new Arr([a.rows[i]]) : new Arr(a.rows.map(function (r) { return [r[i]]; }));
		}
		function cellOf(x, i, j) { if (x instanceof Range) return new Range(x.sheet, { s: { r: x.g.s.r + i, c: x.g.s.c + j }, e: { r: x.g.s.r + i, c: x.g.s.c + j } }, x.ctx); var a = arrOf(x); return i < a.h && j < a.w ? a.rows[i][j] : REF; }
		function lookupRV(horiz) {
			return lift(function (needle, table, idx, rl) {
				if (isErr(needle)) return needle;
				idx = num(idx); if (isErr(idx)) return idx;
				var exact = rl !== undefined && rl !== null && !(bool(rl) === true), t = arrOf(table);
				if (idx < 1) return VAL;
				var keys = horiz ? t.rows[0] : t.rows.map(function (r) { return r[0]; }), lim = horiz ? t.h : t.w;
				if (Math.floor(idx) > lim) return REF;
				var pos = exact ? findIn(keys, needle, 2, 1) : approx(keys, needle, false);
				if (pos < 0) return NA;
				var v = horiz ? t.rows[Math.floor(idx) - 1][pos] : t.rows[pos][Math.floor(idx) - 1];
				return v == null ? 0 : v;
			}, 1);
		}
		M.VLOOKUP = lookupRV(false); M.HLOOKUP = lookupRV(true);
		M.LOOKUP = function (a) {
			var needle = scalar(a[0]); if (isErr(needle)) return needle;
			var lv = vector(a[0 + 1]), rv = a[2] !== undefined ? vector(a[2]) : null;
			if (!lv) { var t = arrOf(a[1]); var horiz = t.w > t.h; lv = horiz ? t.rows[0] : t.rows.map(function (r) { return r[0]; }); rv = horiz ? t.rows[t.h - 1] : t.rows.map(function (r) { return r[t.w - 1]; }); }
			var pos = approx(lv, needle, false); if (pos < 0) return NA;
			var out = (rv || lv)[pos]; return out == null ? 0 : out;
		};
		M.MATCH = lift(function (needle, arr, type) {
			if (isErr(needle)) return needle;
			var t = type === undefined ? 1 : num(type), v = vector(arr); if (!v) return NA; if (isErr(t)) return t;
			var pos = t === 0 ? findIn(v, needle, 2, 1) : approx(v, needle, t < 0);
			return pos < 0 ? NA : pos + 1;
		}, 1);
		M.XMATCH = lift(function (needle, arr, mode, search) {
			if (isErr(needle)) return needle;
			var v = vector(arr); if (!v) return VAL;
			var m = mode === undefined ? 0 : num(mode), s = search === undefined ? 1 : num(search);
			var pos = findIn(v, needle, m, s); return pos < 0 ? NA : pos + 1;
		}, 1);
		M.XLOOKUP = function (a) {
			var la = a[1], ra = a[2], nf = a[3], mode = a[4] === undefined ? 0 : num(scalar(a[4])), search = a[5] === undefined ? 1 : num(scalar(a[5]));
			var D = dimsOf(la), byRow = D.h === 1 && D.w > 1, keys = vector(la); if (!keys) return VAL;
			var one = function (needle) {
				if (isErr(needle)) return needle;
				var pos = findIn(keys, needle, mode, search);
				if (pos < 0) return nf === undefined ? NA : scalar(nf);
				var R = dimsOf(ra);
				if (byRow ? R.w !== keys.length : R.h !== keys.length) return VAL;
				return byRow ? sliceOf(ra, pos, false) : sliceOf(ra, pos, true);
			};
			if (isMulti(a[0])) return mapArr(toArr(a[0]), function (v) { var r = one(v); return r instanceof Range || r instanceof Arr ? scalar(r) : r; });
			var r = one(scalar(a[0]));
			if (r instanceof Range && r.isCell()) return r;
			return r;
		};
		M.INDEX = function (a) {
			var x = a[0], D = dimsOf(x), r = a[1] === undefined ? 0 : num(scalar(a[1])), c = a[2] === undefined ? (D.h === 1 && a[1] !== undefined ? null : 0) : num(scalar(a[2]));
			if (firstErr(r, c)) return firstErr(r, c);
			if (c === null) { c = r; r = 1; }
			if (D.w === 1 && a[2] === undefined) c = 1;
			r = Math.floor(r); c = Math.floor(c);
			if (r < 0 || c < 0) return VAL;
			if (x instanceof Range) { if (r > x.g.e.r - x.g.s.r + 1 || c > x.g.e.c - x.g.s.c + 1) return REF; }
			else if (r > D.h || c > D.w) return REF;
			if (r === 0 && c === 0) return x;
			if (r === 0) return sliceOf(x, c - 1, false);
			if (c === 0) return sliceOf(x, r - 1, true);
			return cellOf(x, r - 1, c - 1);
		};
		M.ROW = function (a, ctx) { var x = a[0]; if (x === undefined) return ctx.cur ? ctx.cur.r + 1 : VAL; if (!(x instanceof Range)) return VAL; if (x.g.s.r === x.g.e.r || !ctx.dyn) return x.g.s.r + 1; var rows = []; for (var r = x.g.s.r; r <= x.g.e.r; r++) rows.push([r + 1]); return new Arr(rows); };
		M.COLUMN = function (a, ctx) { var x = a[0]; if (x === undefined) return ctx.cur ? ctx.cur.c + 1 : VAL; if (!(x instanceof Range)) return VAL; if (x.g.s.c === x.g.e.c || !ctx.dyn) return x.g.s.c + 1; var row = []; for (var c = x.g.s.c; c <= x.g.e.c; c++) row.push(c + 1); return new Arr([row]); };
		M.ROWS = function (a) { var x = a[0]; if (x instanceof Range) return x.g.e.r - x.g.s.r + 1; if (x instanceof Arr) return x.h; return isErr(x) ? x : 1; };
		M.COLUMNS = function (a) { var x = a[0]; if (x instanceof Range) return x.g.e.c - x.g.s.c + 1; if (x instanceof Arr) return x.w; return isErr(x) ? x : 1; };
		M.OFFSET = function (a) {
			var x = a[0]; if (!(x instanceof Range)) return VAL;
			var dr = num(scalar(a[1])), dc = num(scalar(a[2])), h = a[3] === undefined ? x.g.e.r - x.g.s.r + 1 : num(scalar(a[3])), w = a[4] === undefined ? x.g.e.c - x.g.s.c + 1 : num(scalar(a[4]));
			if (firstErr(dr, dc, h, w)) return firstErr(dr, dc, h, w);
			h = Math.floor(h); w = Math.floor(w); if (h === 0 || w === 0) return REF;
			var r1 = x.g.s.r + Math.floor(dr), c1 = x.g.s.c + Math.floor(dc), r2 = r1 + h - (h > 0 ? 1 : -1), c2 = c1 + w - (w > 0 ? 1 : -1);
			var g = { s: { r: Math.min(r1, r2), c: Math.min(c1, c2) }, e: { r: Math.max(r1, r2), c: Math.max(c1, c2) } };
			if (g.s.r < 0 || g.s.c < 0 || g.e.r >= X.MAXR || g.e.c >= X.MAXC) return REF;
			return new Range(x.sheet, g, x.ctx);
		};
		M.INDIRECT = function (a, ctx) {
			var t = txt(scalar(a[0])); if (isErr(t)) return t;
			var a1 = a[1] === undefined || bool(scalar(a[1])) === true;
			t = t.trim();
			var sheet = ctx.sheet, m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(t);
			if (m) { sheet = m[1] != null ? m[1].replace(/''/g, "'") : m[2]; t = m[3]; }
			if (ctx.hasSheet && !ctx.hasSheet(sheet)) return REF;
			var g = null;
			if (a1) g = X.parseRange(t.replace(/\$/g, ""));
			else { var rc = /^R(\d+)C(\d+)(?::R(\d+)C(\d+))?$/i.exec(t); if (rc) g = { s: { r: +rc[1] - 1, c: +rc[2] - 1 }, e: { r: +(rc[3] || rc[1]) - 1, c: +(rc[4] || rc[2]) - 1 } }; }
			if (!g && a1 && ctx.name) { var nv = ctx.name(t, ctx); if (nv instanceof Range) return nv; }
			if (!g && a1 && ctx.sref) { var mm = /^([A-Za-z_][\w.]*)\[(.*)\]$/.exec(t); if (mm) { var sr = ctx.sref(mm[1], mm[2], ctx); if (sr) return new Range(sr.sheet, sr.g, ctx); } }
			return g ? new Range(sheet, g, ctx) : REF;
		};
		M.ADDRESS = lift(function (r, c, abs, a1, sh) {
			r = num(r); c = num(c); abs = abs === undefined ? 1 : num(abs); if (firstErr(r, c, abs)) return firstErr(r, c, abs);
			r = Math.floor(r); c = Math.floor(c); if (r < 1 || c < 1) return VAL;
			var style = a1 === undefined || bool(a1) === true, out;
			if (style) out = (abs === 1 || abs === 3 ? "$" : "") + X.colName(c - 1) + (abs === 1 || abs === 2 ? "$" : "") + r;
			else out = "R" + (abs === 1 || abs === 2 ? r : "[" + r + "]") + "C" + (abs === 1 || abs === 3 ? c : "[" + c + "]");
			if (sh !== undefined && sh !== null) { var s = txt(sh); out = (/^[A-Za-z_][\w.]*$/.test(s) ? s : "'" + s.replace(/'/g, "''") + "'") + "!" + out; }
			return out;
		});
		M.TRANSPOSE = function (a) { var x = arrOf(a[0]), rows = []; for (var j = 0; j < x.w; j++) { var row = []; for (var i = 0; i < x.h; i++) row.push(x.rows[i][j]); rows.push(row); } return new Arr(rows); };
		M.SINGLE = function (a, ctx) { var x = a[0]; return x instanceof Range && !x.isCell() ? scalar(x) : x instanceof Arr ? scalar(x) : x; };
		M.ANCHORARRAY = function (a, ctx) { var x = a[0]; if (!(x instanceof Range)) return REF; var g = ctx.spillRange ? ctx.spillRange(x.sheet, x.g.s.r, x.g.s.c) : null; return g ? new Range(x.sheet, g, x.ctx) : REF; };

		/* ---------- dynamic arrays ---------- */
		function rowsOf(a, byCol) { return byCol ? a.rows[0].map(function (_, j) { return a.rows.map(function (r) { return r[j]; }); }) : a.rows.map(function (r) { return r.slice(); }); }
		function fromRows(list, byCol) { if (!byCol) return new Arr(list); var rows = []; for (var i = 0; i < (list[0] || []).length; i++) rows.push(list.map(function (c) { return c[i]; })); return new Arr(rows); }
		function keyOf(r) { return r.map(function (v) { return v == null ? "\u0000" : isErr(v) ? "#" + v.code : typeof v === "string" ? "s" + v.toLowerCase() : typeof v + String(v); }).join("\u0001"); }
		M.UNIQUE = function (a) {
			var x = arrOf(a[0]), byCol = a[1] !== undefined && bool(scalar(a[1])) === true, once = a[2] !== undefined && bool(scalar(a[2])) === true;
			var list = rowsOf(x, byCol), cnt = {}, first = [];
			list.forEach(function (r) { var k = keyOf(r); if (!(k in cnt)) { cnt[k] = 0; first.push(r); } cnt[k]++; });
			var out = first.filter(function (r) { return !once || cnt[keyOf(r)] === 1; });
			return out.length ? fromRows(out, byCol) : E["#CALC!"];
		};
		function sortCmp(a, b) { var ea = a == null, eb = b == null; if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1; if (isErr(a) || isErr(b)) return isErr(a) === isErr(b) ? 0 : isErr(a) ? 1 : -1; return compare(a, b); }
		M.SORT = function (a) {
			var x = arrOf(a[0]), idx = a[1] === undefined ? [1] : flat([a[1]]).map(function (v) { return num(v); }), ord = a[2] === undefined ? [1] : flat([a[2]]).map(function (v) { return num(v); }), byCol = a[3] !== undefined && bool(scalar(a[3])) === true;
			var list = rowsOf(x, byCol), w = list[0] ? list[0].length : 0;
			for (var i = 0; i < idx.length; i++) if (isErr(idx[i]) || idx[i] < 1 || idx[i] > w) return VAL;
			var keyed = list.map(function (r, i) { return { r: r, i: i }; });
			keyed.sort(function (p, q) { for (var k = 0; k < idx.length; k++) { var o = ord[k] != null ? ord[k] : ord[0], c = sortCmp(p.r[idx[k] - 1], q.r[idx[k] - 1]); if (c) return o < 0 ? -c : c; } return p.i - q.i; });
			return fromRows(keyed.map(function (k) { return k.r; }), byCol);
		};
		M.SORTBY = function (a) {
			var x = arrOf(a[0]), list = x.rows.map(function (r, i) { return { r: r, i: i }; }), keys = [];
			for (var i = 1; i < a.length; i += 2) { var by = arrOf(a[i]), o = a[i + 1] === undefined ? 1 : num(scalar(a[i + 1])); if (by.h !== x.h && by.w === x.h && by.h === 1) by = new Arr(by.rows[0].map(function (v) { return [v]; })); if (by.h !== x.h) return VAL; keys.push({ v: by.rows.map(function (r) { return r[0]; }), o: o }); }
			list.sort(function (p, q) { for (var k = 0; k < keys.length; k++) { var c = sortCmp(keys[k].v[p.i], keys[k].v[q.i]); if (c) return keys[k].o < 0 ? -c : c; } return p.i - q.i; });
			return new Arr(list.map(function (p) { return p.r; }));
		};
		M.FILTER = function (a) {
			var x = arrOf(a[0]), inc = arrOf(a[1]), out;
			if (inc.w === 1 && inc.h === x.h) { out = []; for (var i = 0; i < x.h; i++) { var v = inc.rows[i][0]; if (isErr(v)) return v; if (bool(v) === true) out.push(x.rows[i]); } if (!out.length) return a[2] === undefined ? E["#CALC!"] : a[2]; return new Arr(out); }
			if (inc.h === 1 && inc.w === x.w) { var keep = []; for (var j = 0; j < x.w; j++) { var v2 = inc.rows[0][j]; if (isErr(v2)) return v2; if (bool(v2) === true) keep.push(j); } if (!keep.length) return a[2] === undefined ? E["#CALC!"] : a[2]; return new Arr(x.rows.map(function (r) { return keep.map(function (j2) { return r[j2]; }); })); }
			return VAL;
		};
		M.SEQUENCE = function (a) {
			var r = num(scalar(a[0])), c = a[1] === undefined ? 1 : num(scalar(a[1])), s = a[2] === undefined ? 1 : num(scalar(a[2])), st = a[3] === undefined ? 1 : num(scalar(a[3]));
			if (firstErr(r, c, s, st)) return firstErr(r, c, s, st);
			r = Math.floor(r); c = Math.floor(c); if (r < 1 || c < 1) return E["#CALC!"]; if (r * c > 1e6) return NUM;
			var rows = []; for (var i = 0; i < r; i++) { var row = []; for (var j = 0; j < c; j++) row.push(s + (i * c + j) * st); rows.push(row); }
			return new Arr(rows);
		};
		M.RANDARRAY = function (a) {
			var r = a[0] === undefined ? 1 : num(scalar(a[0])), c = a[1] === undefined ? 1 : num(scalar(a[1])), lo = a[2] === undefined ? 0 : num(scalar(a[2])), hi = a[3] === undefined ? 1 : num(scalar(a[3])), whole = a[4] !== undefined && bool(scalar(a[4])) === true;
			if (firstErr(r, c, lo, hi)) return firstErr(r, c, lo, hi); if (hi < lo) return VAL; if (r * c > 1e6) return NUM;
			var rows = []; for (var i = 0; i < r; i++) { var row = []; for (var j = 0; j < c; j++) row.push(whole ? Math.ceil(lo) + Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) : lo + Math.random() * (hi - lo)); rows.push(row); }
			return new Arr(rows);
		};
		function stack(a, horiz) {
			var parts = a.filter(function (x) { return x !== undefined; }).map(arrOf), rows = [];
			if (horiz) { var h = Math.max.apply(null, parts.map(function (p) { return p.h; })); for (var i = 0; i < h; i++) { var row = []; parts.forEach(function (p) { for (var j = 0; j < p.w; j++) row.push(i < p.h ? p.rows[i][j] : NA); }); rows.push(row); } }
			else { var w = Math.max.apply(null, parts.map(function (p) { return p.w; })); parts.forEach(function (p) { p.rows.forEach(function (r) { var row = r.slice(); while (row.length < w) row.push(NA); rows.push(row); }); }); }
			return new Arr(rows);
		}
		M.HSTACK = function (a) { return stack(a, true); }; M.VSTACK = function (a) { return stack(a, false); };
		function takeDrop(drop) {
			return function (a) {
				var x = arrOf(a[0]), r = a[1] === undefined ? null : num(scalar(a[1])), c = a[2] === undefined ? null : num(scalar(a[2])); if (firstErr(r, c)) return firstErr(r, c);
				var rs = 0, re = x.h, cs = 0, ce = x.w;
				if (r != null) { r = Math.trunc(r); if (drop) { if (r >= 0) rs = Math.min(x.h, r); else re = Math.max(0, x.h + r); } else { if (r >= 0) re = Math.min(x.h, r); else rs = Math.max(0, x.h + r); } }
				if (c != null) { c = Math.trunc(c); if (drop) { if (c >= 0) cs = Math.min(x.w, c); else ce = Math.max(0, x.w + c); } else { if (c >= 0) ce = Math.min(x.w, c); else cs = Math.max(0, x.w + c); } }
				if (re <= rs || ce <= cs) return E["#CALC!"];
				return new Arr(x.rows.slice(rs, re).map(function (row) { return row.slice(cs, ce); }));
			};
		}
		M.TAKE = takeDrop(false); M.DROP = takeDrop(true);
		function choose(cols) {
			return function (a) {
				var x = arrOf(a[0]), n = cols ? x.w : x.h, idx = flat(a.slice(1)).map(function (v) { return num(v); }), out = [];
				for (var i = 0; i < idx.length; i++) { if (isErr(idx[i])) return idx[i]; var k = Math.trunc(idx[i]); if (k < 0) k = n + k + 1; if (k < 1 || k > n) return VAL; out.push(k - 1); }
				return cols ? new Arr(x.rows.map(function (r) { return out.map(function (k) { return r[k]; }); })) : new Arr(out.map(function (k) { return x.rows[k].slice(); }));
			};
		}
		M.CHOOSECOLS = choose(true); M.CHOOSEROWS = choose(false);
		M.TOCOL = function (a) { var x = arrOf(a[0]), out = []; x.each(function (v) { out.push([v]); }); return new Arr(out); };
		M.TOROW = function (a) { var x = arrOf(a[0]), out = []; x.each(function (v) { out.push(v); }); return new Arr([out]); };

		Object.keys(M).forEach(function (k) { FN[k] = M[k]; });

		/* ---------- functions whose arguments are worked out only when needed ---------- */
		var LZ = {
			IF: function (args, ev, ctx, env) {
				if (!args.length) return VAL;
				var c0 = ev(args[0]);
				if (isMulti(c0)) {
					var thenV = args.length > 1 && args[1].k !== "missing" ? ev(args[1]) : (args.length > 1 ? 0 : true), elseV = args.length > 2 ? (args[2].k === "missing" ? 0 : ev(args[2])) : false;
					return broadcast([c0, thenV, elseV], function (c, t, e) { var b = bool(c); return isErr(b) ? b : b ? t : e; });
				}
				var c = bool(scalar(c0));
				if (isErr(c)) return c;
				if (c) return args.length > 1 && args[1].k !== "missing" ? ev(args[1]) : (args.length > 1 ? 0 : true);
				return args.length > 2 ? (args[2].k === "missing" ? 0 : ev(args[2])) : false;
			},
			IFS: function (args, ev) {
				for (var i = 0; i + 1 < args.length; i += 2) { var c = bool(scalar(ev(args[i]))); if (isErr(c)) return c; if (c) return ev(args[i + 1]); }
				return NA;
			},
			IFERROR: function (args, ev) { var v0 = ev(args[0]); if (isMulti(v0)) { var alt = args.length > 1 ? ev(args[1]) : 0; return broadcast([v0, alt], function (v, a) { return isErr(v) ? a : v; }); } var v = scalar(v0); return isErr(v) ? (args.length > 1 ? ev(args[1]) : 0) : v0; },
			IFNA: function (args, ev) { var v0 = ev(args[0]); if (isMulti(v0)) { var alt = ev(args[1]); return broadcast([v0, alt], function (v, a) { return isErr(v) && v.code === "#N/A" ? a : v; }); } var v = scalar(v0); return isErr(v) && v.code === "#N/A" ? ev(args[1]) : v0; },
			SWITCH: function (args, ev) {
				var x = scalar(ev(args[0])); if (isErr(x)) return x;
				var i = 1; for (; i + 1 < args.length; i += 2) { var v = scalar(ev(args[i])); if (!isErr(v) && compare(x, v) === 0 && typeRank0(x == null ? 0 : x) === typeRank0(v == null ? 0 : v)) return ev(args[i + 1]); }
				return i < args.length ? ev(args[i]) : NA;
			},
			CHOOSE: function (args, ev) {
				var i0 = ev(args[0]);
				if (isMulti(i0)) { var opts = args.slice(1).map(function (a) { return ev(a); }); return mapArr(toArr(i0), function (v) { var k = num(v); if (isErr(k)) return k; k = Math.floor(k); return k < 1 || k > opts.length ? VAL : scalar(opts[k - 1]); }); }
				var i = num(scalar(i0)); if (isErr(i)) return i; i = Math.floor(i);
				if (i < 1 || i >= args.length) return VAL;
				return ev(args[i]);
			},
			LET: function (args, ev, ctx, env) {
				if (args.length < 3 || args.length % 2 === 0) return VAL;
				var e = new X.Env(env);
				for (var i = 0; i + 1 < args.length; i += 2) { if (args[i].k !== "name") return VAL; e.v[args[i].v.toUpperCase()] = ev(args[i + 1], e); }
				return ev(args[args.length - 1], e);
			}
		};
		Object.keys(LZ).forEach(function (k) { LAZY[k] = LZ[k]; });
		X.refreshFunctions();
		X.lift = lift;
	}
	if (typeof module === "object" && module.exports) module.exports = { install: install };
	else if (root.MESXL) install(root.MESXL);
})(typeof window !== "undefined" ? window : this);

/* MES Spreadsheet Viewer & Editor (mes.fm/excel): pure editing helpers, installed into MESXL (node tests: tool_apps_src/excel-tests.js).
   - shiftFormula: copy / paste / fill a formula by (dr, dc): relative references move, $ parts stay, references pushed off the
     sheet become #REF! (like Excel)
   - moveRefs: after cutting and pasting a block, references to cells inside it follow it
   - formula entry: refSpans (references with their position, for the coloured outlines), canPoint (is the caret where a click inserts
     a reference?), cycleAbs / f4At (F4: A1 -> $A$1 -> A$1 -> $A1), refText (a range as text, with the sheet when needed)
   - fillSeries: what the fill handle writes (1, 2, 3 / dates / "Item 1", "Item 2" / Mon, Tue / Jan, Feb / copies)
   - clipboard: htmlTable (an Excel / Google Sheets compatible HTML table) and parseHtmlTable (cells from a pasted HTML table)
   - futureFns / toFile / fromFile: _xlfn. prefixes for the newer functions when a formula is written to .xlsx */
(function (root) {
	"use strict";
	function install(X) {
		var MAXR = X.MAXR, MAXC = X.MAXC, colName = X.colName, colIndex = X.colIndex;

		/* ---------- reference text <-> parts ---------- */
		// one side of a reference: {c, r, ac, ar} (c or r null for whole rows / columns)
		function partsOf(t) {
			var m = /^(\$?)([A-Za-z]{1,3})?(\$?)(\d+)?$/.exec(t);
			if (!m || (!m[2] && !m[4])) return null;
			return { c: m[2] ? colIndex(m[2]) : null, ac: !!m[1] && !!m[2], r: m[4] ? +m[4] - 1 : null, ar: m[2] ? !!m[3] && !!m[4] : !!m[1] && !!m[4] };
		}
		function partText(p) { return (p.c != null ? (p.ac ? "$" : "") + colName(p.c) : "") + (p.r != null ? (p.ar ? "$" : "") + (p.r + 1) : ""); }
		function sheetPrefix(name) { if (name == null) return ""; return (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !X.parseA1(name) && !/^(TRUE|FALSE|R\d*C\d*)$/i.test(name) ? name : "'" + String(name).replace(/'/g, "''") + "'") + "!"; }
		// a range as typed in a formula: refText({s, e}, sheet?) -> "A5" / "A5:C9" / "Sheet2!B3"
		function refText(g, sheet) {
			var body;
			if (g.s.r === 0 && g.e.r === MAXR - 1) body = colName(g.s.c) + ":" + colName(g.e.c);
			else if (g.s.c === 0 && g.e.c === MAXC - 1) body = (g.s.r + 1) + ":" + (g.e.r + 1);
			else { var a = colName(g.s.c) + (g.s.r + 1), b = colName(g.e.c) + (g.e.r + 1); body = a === b ? a : a + ":" + b; }
			return sheetPrefix(sheet) + body;
		}

		/* ---------- copy / fill: shift relative references ---------- */
		function shiftPart(p, dr, dc) {
			var q = { c: p.c, r: p.r, ac: p.ac, ar: p.ar };
			if (q.c != null && !q.ac) q.c += dc;
			if (q.r != null && !q.ar) q.r += dr;
			if ((q.c != null && (q.c < 0 || q.c >= MAXC)) || (q.r != null && (q.r < 0 || q.r >= MAXR))) return null;
			return q;
		}
		function shiftFormula(f, dr, dc) {
			if (!dr && !dc) return f;
			var toks; try { toks = X.tokenize(f); } catch (e) { return f; }
			return toks.map(function (t) {
				if (t.type !== "ref") return t.raw;
				var text = t.v.text, prefix = t.raw.slice(0, t.raw.length - text.length), hash = /#$/.test(text) ? "#" : "";
				if (hash) text = text.slice(0, -1);
				var sides = text.split(":"), out = [];
				for (var i = 0; i < sides.length; i++) { var p = partsOf(sides[i]); if (!p) return t.raw; var q = shiftPart(p, dr, dc); if (!q) return prefix + "#REF!"; out.push(partText(q)); }
				return prefix + out.join(":") + hash;
			}).join("");
		}
		// cut + paste: every reference to a range entirely inside `from` (sheet name + {s, e}) moves by (dr, dc) to `toSheet`
		// (absolute or not). here = the sheet of the formula being rewritten.
		function moveRefs(f, from, dr, dc, here, toSheet) {
			var toks; try { toks = X.tokenize(f); } catch (e) { return f; }
			var changed = false;
			var out = toks.map(function (t) {
				if (t.type !== "ref") return t.raw;
				var sheet = t.v.sheet == null ? here : t.v.sheet;
				if (String(sheet).toLowerCase() !== String(from.sheet).toLowerCase()) return t.raw;
				var text = t.v.text, hash = /#$/.test(text) ? "#" : ""; if (hash) text = text.slice(0, -1);
				var sides = text.split(":").map(partsOf); if (sides.some(function (p) { return !p || p.r == null || p.c == null; })) return t.raw;
				var r1 = Math.min.apply(null, sides.map(function (p) { return p.r; })), r2 = Math.max.apply(null, sides.map(function (p) { return p.r; }));
				var c1 = Math.min.apply(null, sides.map(function (p) { return p.c; })), c2 = Math.max.apply(null, sides.map(function (p) { return p.c; }));
				if (r1 < from.g.s.r || r2 > from.g.e.r || c1 < from.g.s.c || c2 > from.g.e.c) return t.raw;
				var moved = sides.map(function (p) { return partText({ c: p.c + dc, r: p.r + dr, ac: p.ac, ar: p.ar }); });
				changed = true;
				var ts = toSheet == null ? sheet : toSheet, pre = t.v.sheet != null || ts !== here ? sheetPrefix(ts) : "";
				return pre + moved.join(":") + hash;
			});
			return changed ? out.join("") : f;
		}

		/* ---------- formula entry ---------- */
		var PALETTE = ["#1f6feb", "#d1242f", "#7b3fe4", "#1a7f37", "#bf5af2", "#c4570f", "#0a8fa0", "#b0186d"];
		// the references in a formula ("=..." with the "=") with their character positions and a colour each (same text = same colour)
		function refSpans(text) {
			var s = String(text || ""); if (s[0] !== "=") return [];
			var toks; try { toks = X.tokenize(s.slice(1)); } catch (e) { toks = tolerant(s.slice(1)); }
			var out = [], colors = {}, n = 0;
			toks.forEach(function (t) {
				if (t.type !== "ref") return;
				var text2 = t.v.text.replace(/#$/, ""), g = X.parseRange(text2.replace(/\$/g, ""));
				if (!g) { var m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})$/.exec(text2), m2 = /^\$?(\d+):\$?(\d+)$/.exec(text2); if (m) g = { s: { r: 0, c: Math.min(colIndex(m[1]), colIndex(m[2])) }, e: { r: MAXR - 1, c: Math.max(colIndex(m[1]), colIndex(m[2])) } }; else if (m2) g = { s: { r: +m2[1] - 1, c: 0 }, e: { r: +m2[2] - 1, c: MAXC - 1 } }; }
				if (!g) return;
				var key = (t.v.sheet || "").toLowerCase() + "!" + X.rangeA1(g);
				if (!(key in colors)) colors[key] = PALETTE[n++ % PALETTE.length];
				out.push({ start: t.pos + 1, end: t.pos + 1 + t.raw.length, text: t.raw, sheet: t.v.sheet, g: g, color: colors[key] });
			});
			return out;
		}
		// tokenize as far as the formula can be read (while typing, "=SUM(A1:B2" is not finished)
		function tolerant(s) {
			for (var cut = s.length; cut > 0; cut--) { try { return X.tokenize(s.slice(0, cut)); } catch (e) { /* shorter */ } }
			return [];
		}
		// is the caret at a place where clicking a cell should insert its reference? (after =, an operator, "(", "," ...)
		function canPoint(text, caret) {
			var s = String(text || ""); if (s[0] !== "=") return false;
			if (caret == null) caret = s.length;
			var before = s.slice(0, caret).replace(/\s+$/, ""), after = s.slice(caret);
			if (/^[A-Za-z0-9_$("']/.test(after)) return false;
			var q = (before.match(/"/g) || []).length; if (q % 2) return false;
			var last = before[before.length - 1];
			return before.length === 1 || /[=+\-*\/^&(,;<>:%{]/.test(last);
		}
		// F4: A1 -> $A$1 -> A$1 -> $A1 -> A1 (a range changes both ends together)
		function cycleAbs(ref) {
			var m = /^((?:'(?:[^']|'')+'|[^'!]+)!)?(.+)$/.exec(ref), pre = m[1] || "", body = m[2], hash = /#$/.test(body) ? "#" : "";
			if (hash) body = body.slice(0, -1);
			var sides = body.split(":").map(partsOf); if (sides.some(function (p) { return !p; })) return ref;
			var p0 = sides[0], state = p0.c != null && p0.r != null ? (p0.ac && p0.ar ? 1 : p0.ar ? 2 : p0.ac ? 3 : 0) : ((p0.c != null ? p0.ac : p0.ar) ? 1 : 0);
			var next = p0.c != null && p0.r != null ? (state + 1) % 4 : (state + 1) % 2;
			sides.forEach(function (p) {
				if (p.c != null && p.r != null) { p.ac = next === 1 || next === 3; p.ar = next === 1 || next === 2; }
				else if (p.c != null) p.ac = next === 1; else p.ar = next === 1;
			});
			return pre + sides.map(partText).join(":") + hash;
		}
		// F4 in a formula being typed: the reference at / just before the caret -> {text, caret} (null when there is none)
		function f4At(text, caret, selEnd) {
			var spans = refSpans(text), hit = null;
			for (var i = 0; i < spans.length; i++) { var sp = spans[i]; if (caret >= sp.start && caret <= sp.end) { hit = sp; break; } if (selEnd != null && sp.start >= caret && sp.end <= selEnd) { hit = sp; break; } }
			if (!hit) return null;
			var nt = cycleAbs(hit.text);
			return { text: text.slice(0, hit.start) + nt + text.slice(hit.end), caret: hit.start + nt.length, start: hit.start, end: hit.start + nt.length };
		}

		/* ---------- fill handle ---------- */
		var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
		function listMatch(s) {
			var t = String(s), low = t.toLowerCase(), lists = [DAYS, MONTHS];
			for (var l = 0; l < lists.length; l++) for (var i = 0; i < lists[l].length; i++) {
				var full = lists[l][i], short = full.slice(0, 3);
				if (low === full.toLowerCase()) return { list: lists[l], i: i, form: "full", cap: caseOf(t) };
				if (low === short.toLowerCase()) return { list: lists[l], i: i, form: "short", cap: caseOf(t) };
			}
			var q = /^(Q|Qtr|Quarter )([1-4])$/i.exec(t);
			if (q) return { quarter: q[1], i: +q[2] - 1 };
			return null;
		}
		function caseOf(t) { return t === t.toUpperCase() ? "up" : t === t.toLowerCase() ? "low" : "title"; }
		function applyCase(s, c) { return c === "up" ? s.toUpperCase() : c === "low" ? s.toLowerCase() : s; }
		// src: [{v (number | string | boolean | null), date: bool}] in fill order; n: how many to make.
		// opts.copy: copy instead of making a series (Ctrl while dragging, like Excel). Returns [{v, date}]
		function fillSeries(src, n, opts) {
			opts = opts || {};
			var out = [];
			if (!src.length) return out;
			if (opts.copy) { for (var k = 0; k < n; k++) out.push(src[k % src.length]); return out; }
			var allNum = src.every(function (x) { return typeof x.v === "number"; });
			if (allNum) {
				var isDate = src[0].date, step;
				if (src.length === 1) step = isDate ? 1 : 0;
				else if (isDate && src.length >= 2 && monthStep(src)) return monthSeries(src, n);
				else {   // least-squares line like Excel's linear trend (exact for an even step)
					var m = src.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
					src.forEach(function (p, i) { sx += i; sy += p.v; sxx += i * i; sxy += i * p.v; });
					step = (m * sxy - sx * sy) / (m * sxx - sx * sx);
					var b = (sy - step * sx) / m;
					for (var j = 0; j < n; j++) out.push({ v: clean(b + step * (m + j)), date: isDate });
					return out;
				}
				for (var j2 = 0; j2 < n; j2++) out.push({ v: clean(src[src.length - 1].v + step * (j2 + 1)), date: isDate });
				return out;
			}
			// text with a number at the end ("Item 1", "Week 2"), or day / month names; otherwise the cells repeat
			var lm = src.map(function (x) { return typeof x.v === "string" ? listMatch(x.v) : null; });
			if (lm.every(Boolean)) {
				var last = lm[lm.length - 1], st = src.length > 1 ? ((lm[lm.length - 1].i - lm[lm.length - 2].i) || 1) : 1;
				for (var a = 0; a < n; a++) {
					if (last.quarter) { var qi = ((last.i + st * (a + 1)) % 4 + 4) % 4; out.push({ v: last.quarter + (qi + 1) }); continue; }
					var len = last.list.length, idx = ((last.i + st * (a + 1)) % len + len) % len, word = last.list[idx];
					out.push({ v: applyCase(last.form === "short" ? word.slice(0, 3) : word, last.cap) });
				}
				return out;
			}
			var tn = src.map(function (x) { return typeof x.v === "string" ? /^(.*?)(\d+)(\D*)$/.exec(x.v) : null; });
			if (tn.every(Boolean) && tn.every(function (m) { return m[1] === tn[0][1] && m[3] === tn[0][3]; })) {
				var lastN = +tn[tn.length - 1][2], width = tn[tn.length - 1][2].length, st2 = src.length > 1 ? (lastN - +tn[tn.length - 2][2]) || 1 : 1;
				for (var b2 = 0; b2 < n; b2++) { var v = Math.abs(lastN + st2 * (b2 + 1)), s = String(v); if (/^0/.test(tn[0][2]) && s.length < width) s = new Array(width - s.length + 1).join("0") + s; out.push({ v: tn[0][1] + s + tn[0][3] }); }
				return out;
			}
			for (var c = 0; c < n; c++) out.push(src[c % src.length]);
			return out;
		}
		function clean(v) { return +v.toPrecision(15); }
		function monthStep(src) {   // dates on the same day of the month, a whole number of months apart
			if (!X.ymd) return false;
			var d = src.map(function (x) { return X.ymd(Math.floor(x.v)); });
			if (d.some(function (x) { return x.d !== d[0].d; }) || d[0].d === 1 && false) return false;
			var steps = []; for (var i = 1; i < d.length; i++) steps.push((d[i].y - d[i - 1].y) * 12 + d[i].m - d[i - 1].m);
			return steps.length && steps.every(function (s) { return s === steps[0] && s !== 0; }) && d.some(function (x, i) { return i && Math.floor(src[i].v) - Math.floor(src[i - 1].v) !== 7 && Math.floor(src[i].v) - Math.floor(src[i - 1].v) !== 1; });
		}
		function monthSeries(src, n) {
			var d = src.map(function (x) { return X.ymd(Math.floor(x.v)); }), step = (d[1].y - d[0].y) * 12 + d[1].m - d[0].m, last = d[d.length - 1], out = [];
			for (var i = 1; i <= n; i++) { var m = last.m + step * i, y = last.y + Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; var ld = new Date(Date.UTC(y, m, 0)).getUTCDate(); out.push({ v: X.fromYMD(y, m, Math.min(d[0].d, ld)), date: true }); }
			return out;
		}

		/* ---------- clipboard HTML ---------- */
		function escH(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
		// rows: [[{text, css, num, f}]] -> an HTML table Excel and Google Sheets read (styles inline)
		function htmlTable(rows) {
			var h = ['<meta charset="utf-8"><table style="border-collapse:collapse">'];
			rows.forEach(function (r) {
				h.push("<tr>");
				r.forEach(function (c) { var st = (c && c.css ? c.css.replace(/box-shadow:[^;]*;/g, "") : "") + (c && c.num ? "text-align:right;" : ""); h.push("<td" + (st ? ' style="' + escH(st) + '"' : "") + (c && c.span ? ' colspan="' + c.span[1] + '" rowspan="' + c.span[0] + '"' : "") + ">" + escH(c ? c.text : "").replace(/\n/g, "<br>") + "</td>"); });
				h.push("</tr>");
			});
			h.push("</table>");
			return h.join("");
		}
		var ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
		function unent(s) { return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) { if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)); return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m; }); }
		// a pasted HTML table (from Excel, Google Sheets, a web page) -> [[{text, style: {b, i, u, color, fill, ha}}]] | null
		function parseHtmlTable(html) {
			var s = String(html || ""), t0 = s.search(/<table\b/i); if (t0 < 0) return null;
			var t1 = s.search(/<\/table>/i); var body = s.slice(t0, t1 < 0 ? s.length : t1);
			var classes = {}; (s.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).forEach(function (st) { var re = /\.([\w-]+)\s*\{([^}]*)\}/g, m; while ((m = re.exec(st))) classes[m[1]] = m[2]; });
			var rows = [], occupied = {}, ri = 0, trRe = /<tr\b[^>]*>([\s\S]*?)(?=<tr\b|$)/gi, tm;
			while ((tm = trRe.exec(body))) {
				var cellRe = /<t([dh])\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/tr>|$)/gi, cm, ci = 0, row = rows[ri] || (rows[ri] = []);
				while ((cm = cellRe.exec(tm[1]))) {
					while (occupied[ri + ":" + ci]) ci++;
					var attrs = cm[2], inner = cm[3].replace(/<\/t[dh]>[\s\S]*$/i, "");
					var cls = /class\s*=\s*"?([\w-]+)/i.exec(attrs), css = ((/style\s*=\s*"([^"]*)"/i.exec(attrs) || [])[1] || "") + ";" + (cls && classes[cls[1]] || "");
					var text = unent(inner.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/\n+$/, "").replace(/ /g, " ");
					if (/<b\b|<strong\b/i.test(inner)) css += ";font-weight:bold";
					var cs = +((/colspan\s*=\s*"?(\d+)/i.exec(attrs) || [])[1] || 1), rs = +((/rowspan\s*=\s*"?(\d+)/i.exec(attrs) || [])[1] || 1);
					row[ci] = { text: text, style: styleOf(css, cm[1] === "h") };
					if (cs > 1 || rs > 1) { row[ci].span = [rs, cs]; for (var a = 0; a < rs; a++) for (var b = 0; b < cs; b++) if (a || b) occupied[(ri + a) + ":" + (ci + b)] = 1; }
					ci += cs;
				}
				ri++;
			}
			var w = 0; rows.forEach(function (r) { if (r.length > w) w = r.length; });
			return rows.length ? rows.map(function (r) { var o = []; for (var i = 0; i < w; i++) o.push(r[i] || { text: "" }); return o; }) : null;
		}
		function hexOf(c) {
			c = String(c || "").trim().toLowerCase(); var m;
			if ((m = /^#([0-9a-f]{6})$/.exec(c))) return m[1].toUpperCase();
			if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c))) return (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase();
			if ((m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c))) { if (m[4] != null && +m[4] === 0) return null; return [m[1], m[2], m[3]].map(function (v) { v = (+v).toString(16); return v.length < 2 ? "0" + v : v; }).join("").toUpperCase(); }
			var named = { black: "000000", white: "FFFFFF", red: "FF0000", blue: "0000FF", green: "008000", yellow: "FFFF00" };
			return named[c] || null;
		}
		function styleOf(css, th) {
			var st = {}, get = function (k) { var re = new RegExp("(?:^|;)\\s*" + k + "\\s*:\\s*([^;]+)", "i"), m = re.exec(css); return m ? m[1].trim() : null; };
			var fw = get("font-weight"); if ((fw && (/bold/i.test(fw) || +fw >= 600)) || (th && !fw)) st.b = true;
			if (/italic/i.test(get("font-style") || "")) st.i = true;
			if (/underline/i.test(get("text-decoration") || "")) st.u = true;
			var col = hexOf(get("color")); if (col && col !== "000000") st.color = col;
			var bg = hexOf(get("background-color") || get("background")); if (bg && bg !== "FFFFFF") st.fill = bg;
			var ta = get("text-align"); if (ta && /^(center|right|left)$/i.test(ta)) st.ha = ta.toLowerCase();
			return Object.keys(st).length ? st : null;
		}

		/* ---------- formulas written to .xlsx: newer functions need the _xlfn. prefix or Excel shows #NAME? ---------- */
		// (the list of Microsoft's file format; NETWORKDAYS.INTL, WORKDAY.INTL and ISO.CEILING are written without it)
		var FUTURE = {};
		("ACOT ACOTH AGGREGATE ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR " +
			"BYCOL BYROW CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST CHOOSECOLS CHOOSEROWS COMBINA CONCAT " +
			"CONFIDENCE.NORM CONFIDENCE.T COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL DROP ERF.PRECISE ERFC.PRECISE EXPAND EXPON.DIST F.DIST " +
			"F.DIST.RT F.INV F.INV.RT F.TEST FILTERXML FLOOR.MATH FLOOR.PRECISE FORECAST.ETS FORECAST.ETS.CONFINT FORECAST.ETS.SEASONALITY " +
			"FORECAST.ETS.STAT FORECAST.LINEAR FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HSTACK HYPGEOM.DIST IFNA IFS IMAGE IMCOSH " +
			"IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ISFORMULA ISOMITTED ISOWEEKNUM LAMBDA LET LOGNORM.DIST LOGNORM.INV MAKEARRAY MAP MAXIFS MINIFS " +
			"MODE.MULT MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC " +
			"PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ REDUCE RRI SCAN SEC SECH " +
			"SEQUENCE SHEET SHEETS SINGLE SKEW.P SORTBY STDEV.P STDEV.S SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TAKE TEXTAFTER TEXTBEFORE " +
			"TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE VALUETOTEXT VAR.P VAR.S VSTACK WEBSERVICE WEIBULL.DIST WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR " +
			"Z.TEST ANCHORARRAY").split(" ").forEach(function (n) { FUTURE[n] = "_xlfn."; });
		FUTURE.SORT = FUTURE.FILTER = "_xlfn._xlws.";
		var PRE = /^(?:_(?:xlfn|xlws|xludf)\.)+/i;
		function toFile(f) {
			f = String(f); if (!/[A-Za-z)]\s*\(|#/.test(f)) return f;
			var toks; try { toks = X.tokenize(f); } catch (e) { return f; }
			// the names a LET / LAMBDA makes are written with _xlpm. in front
			var own = {};
			if (toks.some(function (t) { return t.type === "func" && /^(?:_xl\w+\.)*(LET|LAMBDA)$/i.test(t.v); })) {
				try { X.walk(X.parse(f), function (n) { if (n.k === "call" && (n.name === "LET" || n.name === "LAMBDA")) n.args.forEach(function (x, i) { if (x.k === "name" && i < n.args.length - 1 && (n.name === "LAMBDA" || i % 2 === 0)) own[x.v.toUpperCase()] = 1; }); }); } catch (e) { }
			}
			return toks.map(function (t) {
				if (t.type === "func") { var n = X.normFn(t.v); return own_(FUTURE, n) ? FUTURE[n] + t.raw.replace(PRE, "") : t.raw; }
				if (t.type === "name" && own_(own, t.v.toUpperCase()) && !/^_xlpm\./i.test(t.v)) return "_xlpm." + t.raw;
				if (t.type === "ref" && /#$/.test(t.v.text)) return "_xlfn.ANCHORARRAY(" + t.raw.slice(0, -1) + ")";
				return t.raw;
			}).join("");
		}
		function own_(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
		// the other way, when a file is opened. _xludf. is what Excel makes of a newer function that was saved without its prefix
		// (this page did that until 2026-12-22, so Excel showed #NAME?): it goes too when the function is a known one
		function fromFile(f) {
			f = String(f); if (!/_xl|ANCHORARRAY\(/i.test(f)) return f;
			var toks; try { toks = X.tokenize(f); } catch (e) { return f.replace(/_xlfn\.(_xlws\.)?/gi, ""); }
			return toks.map(function (t) {
				if (t.type === "func") return own_(FUTURE, X.normFn(t.v)) ? t.raw.replace(PRE, "") : t.raw.replace(/^_xlfn\./i, "");
				if (t.type === "name") return t.raw.replace(/^_xlpm\./i, "");
				return t.raw;
			}).join("").replace(/\bANCHORARRAY\(((?:'(?:[^']|'')+'!|[A-Za-z_][\w.]*!)?\$?[A-Za-z]{1,3}\$?\d+)\)/gi, "$1#");
		}
		// every formula of a workbook as the file wants it while write() runs, then back as they were
		function eachFormula(wb, fn) {
			wb.SheetNames.forEach(function (n, si) { var d = wb.Sheets[n]["!data"] || []; for (var r = 0; r < d.length; r++) { var row = d[r]; if (row) for (var c = 0; c < row.length; c++) if (row[c] && row[c].f) fn(row[c], si, r, c); } });
		}
		function withFileFormulas(wb, write) {
			var was = [];
			eachFormula(wb, function (cl) { var f = toFile(cl.f); if (f !== cl.f) { was.push(cl, cl.f); cl.f = f; } });
			try { return write(); } finally { for (var i = 0; i < was.length; i += 2) was[i].f = was[i + 1]; }
		}
		// -> the cells to work out again: those that lost a value to the missing prefix
		function cleanFormulas(wb) {
			var redo = [];
			eachFormula(wb, function (cl, si, r, c) {
				if (!/_xl|ANCHORARRAY\(/i.test(cl.f)) return;
				var bad = /_xludf\./i.test(cl.f), f = fromFile(cl.f);
				if (f !== cl.f) { cl.f = f; if (bad) redo.push({ si: si, r: r, c: c }); }
			});
			return redo;
		}

		/* ---------- times and dates ---------- */
		function bare(z) { return String(z || "").replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[(?![hms]+\])[^\]]*\]/gi, ""); }
		function isClock(z) { return X.isDateFmt(z) || X.isTimeFmt(z); }
		function hasHours(z) { return /[hs]/i.test(bare(z)); }
		function isSpan(z) { return /\[[hms]+\]/i.test(bare(z)); }          // [h]:mm = a length of time, may be over 24 hours
		// a date format that shows the time as well
		function withClock(z) { return !z || hasHours(z) ? z : String(z).split(";")[0] + " h:mm AM/PM"; }
		// what a cell holds: {v, z, date, hours} when it is a time or a date (also one kept as text), else null
		function clockOf(cell) {
			if (!cell || cell.v == null) return null;
			var z = cell.z || cell.xz, v = cell.v;
			if (cell.t === "s" || cell.t === "str") { var p = X.parseInput(String(v)); if (!p.date && !p.time) return null; z = p.z; v = p.v; }
			else if (cell.t !== "n" || typeof v !== "number" || !isClock(z)) return null;
			return { v: v, z: z, date: X.isDateFmt(z), hours: hasHours(z) || v % 1 !== 0, span: isSpan(z) };
		}
		// a = {sign, mo, d, h, mi}. A time of day goes round at midnight, a length of time and a date do not
		function addSpan(v, k, a) {
			var s = a.sign < 0 ? -1 : 1, part = (a.h * 60 + a.mi) / 1440;
			if (k.date && a.mo) { var day = Math.floor(v), D = new Date(Date.UTC(1899, 11, 30) + day * 864e5), y = D.getUTCFullYear(), m = D.getUTCMonth() + s * a.mo, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); v = (Date.UTC(y, m, Math.min(D.getUTCDate(), last)) - Date.UTC(1899, 11, 30)) / 864e5 + (v - day); }
			v += s * ((k.date ? a.d : 0) + part);
			if (!k.date && !k.span) v -= Math.floor(v);
			return Math.round(v * 864e5) / 864e5;
		}
		function spanFmt(k, a) { return k.date && (a.h || a.mi) ? withClock(k.z) : k.z; }
		function spanFormula(ref, k, a) {
			var op = a.sign < 0 ? "-" : "+", out = ref, min = a.h * 60 + a.mi, days = (k.date ? a.d : 0) + Math.floor(min / 1440); min %= 1440;
			if (k.date && a.mo) out = "EDATE(" + ref + "," + (a.sign < 0 ? "-" : "") + a.mo + ")" + (k.hours ? "+MOD(" + ref + ",1)" : "");
			if (days) out += op + days;
			if (min) out += op + "TIME(" + Math.floor(min / 60) + "," + min % 60 + ",0)";
			return k.date || k.span ? out : "MOD(" + out + ",1)";
		}
		function spanText(v) { var m = Math.round(v * 1440), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), q = []; if (d) q.push(d + (d > 1 ? " days" : " day")); if (h) q.push(h + " h"); if (m % 60 || !q.length) q.push(m % 60 + " min"); return q.join(" "); }
		/* the number format a new formula's answer gets, as Excel does it: 4:20 PM minus 1 hour is a time, a date plus 30 a date, a date minus
		   a date a plain number. fmtAt(sheet, r, c) = the format of a cell. null = General */
		var DATE_FN = { TODAY: 1, DATE: 1, EDATE: 1, EOMONTH: 1, WORKDAY: 1, "WORKDAY.INTL": 1 }, PASS_FN = { MIN: 0, MAX: 0, SUM: 0, AVERAGE: 0, MEDIAN: 0, LARGE: 0, SMALL: 0, MOD: 0, ROUND: 0, MROUND: 0, FLOOR: 0, CEILING: 0, ABS: 0, INT: 0, IFERROR: 0, IFNA: 0, IF: 1 };
		function resultFmt(ast, fmtAt) {
			function len(z) { return /s/i.test(bare(z)) ? "[h]:mm:ss" : "[h]:mm"; }
			function see(n) {   // {z, d: a date, len: a length of time}
				if (!n) return null;
				if (n.k === "ref") { if (!n.g || n.g.s.r == null || n.g.s.c == null) return null; var z = fmtAt(n.sheet, n.g.s.r, n.g.s.c); return !z ? null : X.isDateFmt(z) ? { z: z, d: true } : X.isTimeFmt(z) ? { z: z, len: isSpan(z) } : null; }
				if (n.k === "call") {
					if (n.name === "NOW") return { z: "m/d/yyyy h:mm", d: true };
					if (DATE_FN[n.name]) { var w = n.name === "DATE" || n.name === "TODAY" ? null : see(n.args[0]); return w && w.d && !hasHours(w.z) ? w : { z: "m/d/yyyy", d: true }; }
					if (n.name === "TIME" || n.name === "TIMEVALUE") return { z: "h:mm AM/PM", fn: true };
					if (!(n.name in PASS_FN)) return null;
					var i = PASS_FN[n.name], q = see(n.args[i]) || (n.name === "IF" ? see(n.args[2]) : null);
					if (q && n.name === "INT") return q.d ? { z: hasHours(q.z) ? "m/d/yyyy" : q.z, d: true } : null;
					return q && n.name === "SUM" ? (q.d ? null : { z: len(q.z), len: true }) : q;
				}
				if (n.k !== "bin" || n.op !== "+" && n.op !== "-") return null;
				var a = see(n.a), b = see(n.b);
				if (!a && !b) return null;
				if (n.op === "-") {
					if (!a) return null;
					if (a.d && b && b.d) return hasHours(a.z) || hasHours(b.z) ? { z: len(a.z + b.z), len: true } : null;
					if (!a.d && b && b.d) return null;
					if (!a.d && !a.len && !a.fn && b && !b.len && !b.fn && /a\/p|am\/pm/i.test(a.z) === /a\/p|am\/pm/i.test(b.z)) return { z: len(a.z), len: true };   // from 9:00 AM to 5:30 PM
				}
				if (a && b && a.d !== b.d) { var D = a.d ? a : b; return { z: withClock(D.z), d: true }; }   // a date and a time
				if (!a) return b; if (!b) return a;
				return a.fn || a.len && !b.len && !b.fn ? b : a;
			}
			var r = see(ast); return r ? r.z : null;
		}
		X.isClock = isClock; X.withClock = withClock; X.clockOf = clockOf; X.addSpan = addSpan; X.spanFmt = spanFmt; X.spanFormula = spanFormula; X.spanText = spanText; X.resultFmt = resultFmt;
		X.shiftFormula = shiftFormula; X.moveRefs = moveRefs; X.refSpans = refSpans; X.canPoint = canPoint; X.cycleAbs = cycleAbs; X.f4At = f4At;
		X.refText = refText; X.sheetPrefix = sheetPrefix; X.fillSeries = fillSeries; X.htmlTable = htmlTable; X.parseHtmlTable = parseHtmlTable;
		X.REF_COLORS = PALETTE; X.toFile = toFile; X.fromFile = fromFile; X.withFileFormulas = withFileFormulas; X.cleanFormulas = cleanFormulas; X.hexOf = hexOf;
	}
	if (typeof module === "object" && module.exports) module.exports = { install: install };
	else if (root.MESXL) install(root.MESXL);
})(typeof window !== "undefined" ? window : this);

/* MES Spreadsheet Viewer (mes.fm/excel): the parts of an .xlsx that SheetJS Community Edition does not read or write.
   Pure logic, no DOM: window.MESXLO in the page, require()-able in node (tests: node tool_apps_src/excel-tests.js).
   - zip: read the central directory, inflate entries through an injected async inflate(u8) (DecompressionStream in the
     browser, zlib in node), write a zip (stored, or deflated through an injected deflate)
   - a small XML parser (xml, kid, kids, att, txt) good enough for the package parts (never used on sheetData, which is
     scanned with regular expressions so a 50 MB sheet stays fast)
   - readPackage: theme colours, styles (fonts, fills, borders, alignment, number formats, dxfs, custom table styles),
     per sheet: state (hidden / veryHidden), frozen pane, columns (width, hidden, style), hidden rows, row styles, the
     style index of every cell, conditional formatting, tables (xl/tables/*), drawings with chart / picture anchors,
     charts (xl/charts/*: bar, column, line, area, pie, doughnut, scatter, radar; stacked / percent; secondary axis)
   - looks: cell xf -> look {fill, color, b, i, u, s, sz, ha, va, wrap, bd}, built-in TableStyleLight1-21 / Medium1-28 /
     Dark1-11 (approximated from Excel's presets) and custom table styles -> per-cell look, look -> CSS
   - conditional formatting: cellIs, text rules, blanks / errors, top / bottom N, above / below average, duplicates,
     expressions (through an injected evaluator), colour scales, data bars
   - chartSvg: an SVG drawing of a parsed chart with live values
   - graft: patch the .xlsx SheetJS writes so it keeps the original styles, theme, freeze panes, conditional formatting,
     tables, charts and pictures. */
(function (root) {
	"use strict";
	var EMU = 9525;

	/* ---------- bytes / text ---------- */
	function utf8(u8) {
		if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8").decode(u8);
		return Buffer.from(u8).toString("utf8");
	}
	function enc(s) {
		if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s);
		return new Uint8Array(Buffer.from(s, "utf8"));
	}
	var CRC = null;
	function crc32(u8) {
		if (!CRC) { CRC = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c; } }
		var crc = -1; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
		return (crc ^ -1) >>> 0;
	}

	/* ---------- zip ---------- */
	function unzip(u8) {
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), eocd = -1;
		for (var i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
		if (eocd < 0) throw new Error("not a zip file");
		var n = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), out = {}, order = [];
		if (p === 0xFFFFFFFF) {   // zip64
			var loc = dv.getUint32(eocd - 20, true) === 0x07064b50 ? Number(dv.getBigUint64(eocd - 12, true)) : -1;
			if (loc >= 0) { n = Number(dv.getBigUint64(loc + 32, true)); p = Number(dv.getBigUint64(loc + 48, true)); }
		}
		for (var k = 0; k < n; k++) {
			if (dv.getUint32(p, true) !== 0x02014b50) break;
			var method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), cs = dv.getUint32(p + 20, true), us = dv.getUint32(p + 24, true);
			var nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
			var name = utf8(u8.subarray(p + 46, p + 46 + nl));
			if (cs === 0xFFFFFFFF || us === 0xFFFFFFFF || lo === 0xFFFFFFFF) {
				var x = p + 46 + nl, xe = x + xl;
				while (x + 4 <= xe) { var id = dv.getUint16(x, true), sz = dv.getUint16(x + 2, true), q = x + 4;
					if (id === 1) { if (us === 0xFFFFFFFF) { us = Number(dv.getBigUint64(q, true)); q += 8; } if (cs === 0xFFFFFFFF) { cs = Number(dv.getBigUint64(q, true)); q += 8; } if (lo === 0xFFFFFFFF) lo = Number(dv.getBigUint64(q, true)); }
					x += 4 + sz; }
			}
			var lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), d0 = lo + 30 + lnl + lxl;
			out[name] = { name: name, method: method, crc: crc, csize: cs, usize: us, raw: u8.subarray(d0, d0 + cs) };
			order.push(name);
			p += 46 + nl + xl + cl;
		}
		return { files: out, order: order };
	}
	function entryBytes(z, name, inflate) {
		var e = z.files[name];
		if (!e) return Promise.resolve(null);
		if (e.method === 0) return Promise.resolve(e.raw);
		if (e.method !== 8) return Promise.reject(new Error("unsupported zip compression"));
		return Promise.resolve(inflate(e.raw));
	}
	function entryText(z, name, inflate) { return entryBytes(z, name, inflate).then(function (b) { return b ? utf8(b) : null; }); }
	// files: [{name, data: Uint8Array}] (compressed here if deflate is given) or [{name, raw, method, crc, usize}] (copied as is)
	function zipWrite(files, deflate) {
		return Promise.all(files.map(function (f) {
			if (f.raw) return { name: f.name, raw: f.raw, method: f.method, crc: f.crc, usize: f.usize };
			var data = f.data, crc = crc32(data);
			if (!deflate || data.length < 64) return { name: f.name, raw: data, method: 0, crc: crc, usize: data.length };
			return Promise.resolve(deflate(data)).then(function (d) { return d.length < data.length ? { name: f.name, raw: d, method: 8, crc: crc, usize: data.length } : { name: f.name, raw: data, method: 0, crc: crc, usize: data.length }; });
		})).then(function (list) {
			var parts = [], cen = [], off = 0;
			list.forEach(function (f) {
				var nm = enc(f.name), h = new Uint8Array(30 + nm.length), dv = new DataView(h.buffer);
				dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(8, f.method, true);
				dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true); dv.setUint32(14, f.crc, true); dv.setUint32(18, f.raw.length, true); dv.setUint32(22, f.usize, true);
				dv.setUint16(26, nm.length, true); h.set(nm, 30);
				var c = new Uint8Array(46 + nm.length), cv = new DataView(c.buffer);
				cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, f.method, true);
				cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true); cv.setUint32(16, f.crc, true); cv.setUint32(20, f.raw.length, true); cv.setUint32(24, f.usize, true);
				cv.setUint16(28, nm.length, true); cv.setUint32(42, off, true); c.set(nm, 46);
				parts.push(h, f.raw); cen.push(c); off += h.length + f.raw.length;
			});
			var cs = 0; cen.forEach(function (c) { cs += c.length; });
			var e = new Uint8Array(22), ev = new DataView(e.buffer);
			ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, list.length, true); ev.setUint16(10, list.length, true); ev.setUint32(12, cs, true); ev.setUint32(16, off, true);
			var all = parts.concat(cen, [e]), total = 0; all.forEach(function (a) { total += a.length; });
			var out = new Uint8Array(total), o = 0; all.forEach(function (a) { out.set(a, o); o += a.length; });
			return out;
		});
	}

	/* ---------- XML ---------- */
	var ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
	function unesc(s) { return s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (m, e) { return e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()]; }); }
	function escX(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	function local(q) { var i = q.indexOf(":"); return i < 0 ? q : q.slice(i + 1); }
	// -> {n: local name, q: qualified name, a: {qualified attr: value}, c: [children], t: text}
	function xml(s) {
		var rootN = { n: "#root", q: "#root", a: {}, c: [], t: "" }, st = [rootN], re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s>\/]+)((?:\s+[^\s=>\/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g, m;
		var ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
		while ((m = re.exec(s))) {
			var top = st[st.length - 1];
			if (m[6] != null) { top.t += unesc(m[6]); continue; }
			if (m[1] != null) { top.t += m[1]; continue; }
			if (m[2]) { if (st.length > 1) st.pop(); continue; }
			if (m[3]) {
				var a = {}, am; ar.lastIndex = 0;
				if (m[4]) while ((am = ar.exec(m[4]))) a[am[1]] = unesc(am[2] != null ? am[2] : am[3]);
				var nd = { n: local(m[3]), q: m[3], a: a, c: [], t: "" };
				top.c.push(nd);
				if (!m[5]) st.push(nd);
			}
		}
		return rootN.c[0] || rootN;
	}
	function kid(n, name) { if (!n) return null; for (var i = 0; i < n.c.length; i++) if (n.c[i].n === name) return n.c[i]; return null; }
	function kids(n, name) { return n ? n.c.filter(function (x) { return x.n === name; }) : []; }
	function path(n) { for (var i = 1; i < arguments.length && n; i++) n = kid(n, arguments[i]); return n; }
	function att(n, name) { if (!n) return undefined; if (n.a[name] != null) return n.a[name]; for (var k in n.a) if (local(k) === name) return n.a[k]; return undefined; }
	function val(n) { return n ? att(n, "val") : undefined; }
	function all(n, name, out) { out = out || []; if (!n) return out; n.c.forEach(function (x) { if (x.n === name) out.push(x); all(x, name, out); }); return out; }
	function txt(n) { if (!n) return ""; return all(n, "t").map(function (t) { return t.t; }).join(""); }
	function on(v, def) { if (v == null) return def; return v === "1" || v === "true" || v === true; }

	/* ---------- paths / rels ---------- */
	function dirOf(p) { var i = p.lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i + 1); }
	function resolve(base, target) {
		if (/^[a-z]+:/i.test(target)) return target;
		var parts = (target[0] === "/" ? target.slice(1) : dirOf(base) + target).split("/"), out = [];
		parts.forEach(function (p) { if (p === "..") out.pop(); else if (p !== "." && p !== "") out.push(p); });
		return out.join("/");
	}
	function relsPath(part) { return dirOf(part) + "_rels/" + part.slice(dirOf(part).length) + ".rels"; }
	function parseRels(s, part) {
		var out = {}; if (!s) return out;
		kids(xml(s), "Relationship").forEach(function (r) { out[r.a.Id] = { id: r.a.Id, type: (r.a.Type || "").replace(/^.*\//, ""), target: r.a.TargetMode === "External" ? r.a.Target : resolve(part, r.a.Target), ext: r.a.TargetMode === "External" }; });
		return out;
	}

	/* ---------- colours ---------- */
	var DEFAULT_THEME = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47", "0563C1", "954F72"];
	var INDEXED = ["000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF", "000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF",
		"800000", "008000", "000080", "808000", "800080", "008080", "C0C0C0", "808080", "9999FF", "993366", "FFFFCC", "CCFFFF", "660066", "FF8080", "0066CC", "CCCCFF",
		"000080", "FF00FF", "FFFF00", "00FFFF", "800080", "800000", "008080", "0000FF", "00CCFF", "CCFFFF", "CCFFCC", "FFFF99", "99CCFF", "FF99CC", "CC99FF", "FFCC99",
		"3366FF", "33CCCC", "99CC00", "FFCC00", "FF9900", "FF6600", "666699", "969696", "003366", "339966", "003300", "333300", "993300", "993366", "333399", "333333"];
	function parseTheme(s) {
		var t = DEFAULT_THEME.slice(), fonts = { major: "Calibri Light", minor: "Calibri" };
		if (!s) return { colors: t, fonts: fonts };
		var x = xml(s), cs = all(x, "clrScheme")[0];
		if (cs) {
			var get = function (name) { var n = kid(cs, name); if (!n || !n.c[0]) return null; var c = n.c[0]; return (c.a.lastClr || c.a.val || "").slice(-6).toUpperCase() || null; };
			var order = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
			order.forEach(function (k, i) { var v = get(k); if (v && /^[0-9A-F]{6}$/.test(v)) t[i] = v; });
		}
		var mj = all(x, "majorFont")[0], mn = all(x, "minorFont")[0];
		if (mj && kid(mj, "latin")) fonts.major = kid(mj, "latin").a.typeface || fonts.major;
		if (mn && kid(mn, "latin")) fonts.minor = kid(mn, "latin").a.typeface || fonts.minor;
		return { colors: t, fonts: fonts };
	}
	function hexRgb(h) { return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
	function rgbHex(r, g, b) { return [r, g, b].map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }).join("").toUpperCase(); }
	function toHls(h) {
		var c = hexRgb(h), r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = 0, hu = 0;
		if (mx !== mn) { var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hu = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hu /= 6; }
		return [hu, l, s];
	}
	function fromHls(hu, l, s) {
		if (!s) return rgbHex(l * 255, l * 255, l * 255);
		var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
		var f = function (t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
		return rgbHex(f(hu + 1 / 3) * 255, f(hu) * 255, f(hu - 1 / 3) * 255);
	}
	// Excel tint: < 0 darkens (lum * (1 + tint)), > 0 lightens (lum + (1 - lum) * tint)
	function tint(h, t) { if (!t) return h; var x = toHls(h), l = t < 0 ? x[1] * (1 + t) : x[1] + (1 - x[1]) * t; return fromHls(x[0], Math.max(0, Math.min(1, l)), x[2]); }
	function lumMod(h, mod, off) { var x = toHls(h); return fromHls(x[0], Math.max(0, Math.min(1, x[1] * mod + off)), x[2]); }
	function luminance(h) { var c = hexRgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
	// <color rgb|theme|indexed|auto tint/> -> "RRGGBB" | null
	function color(n, theme, indexed) {
		if (!n) return null;
		var a = n.a || n, h = null;
		if (a.rgb) h = String(a.rgb).slice(-6).toUpperCase();
		else if (a.theme != null) h = (theme || DEFAULT_THEME)[+a.theme] || null;
		else if (a.indexed != null) { var i = +a.indexed; h = i === 64 ? "000000" : i === 65 ? "FFFFFF" : ((indexed || INDEXED)[i] || null); }
		else if (on(a.auto)) return null;
		if (!h || !/^[0-9A-F]{6}$/.test(h)) return null;
		return a.tint ? tint(h, +a.tint) : h;
	}
	var SCHEME = { lt1: 0, bg1: 0, dk1: 1, tx1: 1, lt2: 2, bg2: 2, dk2: 3, tx2: 3, accent1: 4, accent2: 5, accent3: 6, accent4: 7, accent5: 8, accent6: 9, hlink: 10, folHlink: 11 };
	// DrawingML colour: <a:solidFill><a:srgbClr val/> | <a:schemeClr val><a:lumMod val/><a:lumOff val/></a:schemeClr> ...
	function dmlColor(fill, theme) {
		if (!fill) return null;
		var c = fill.c.filter(function (x) { return /Clr$/.test(x.n); })[0];
		if (!c) return null;
		var h = null;
		if (c.n === "srgbClr") h = String(c.a.val || "").toUpperCase();
		else if (c.n === "schemeClr") { var i = SCHEME[c.a.val]; h = i != null ? (theme || DEFAULT_THEME)[i] : null; }
		else if (c.n === "sysClr") h = String(c.a.lastClr || (c.a.val === "window" ? "FFFFFF" : "000000")).toUpperCase();
		else if (c.n === "prstClr") h = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080" }[c.a.val] || null;
		if (!h || !/^[0-9A-F]{6}$/.test(h)) return null;
		var mod = kid(c, "lumMod"), off = kid(c, "lumOff"), sh = kid(c, "shade"), tn = kid(c, "tint");
		if (mod || off) h = lumMod(h, mod ? +mod.a.val / 1e5 : 1, off ? +off.a.val / 1e5 : 0);
		if (sh) { var s = +sh.a.val / 1e5, rgb = hexRgb(h); h = rgbHex(rgb[0] * s, rgb[1] * s, rgb[2] * s); }
		if (tn) { var tt = +tn.a.val / 1e5, rg = hexRgb(h); h = rgbHex(255 - (255 - rg[0]) * tt, 255 - (255 - rg[1]) * tt, 255 - (255 - rg[2]) * tt); }
		return h;
	}

	/* ---------- styles ---------- */
	var BUILTIN_FMT = { 0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?", 13: "# ??/??", 14: "m/d/yy", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy",
		18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: "m/d/yy h:mm", 37: "#,##0 ;(#,##0)", 38: "#,##0 ;[Red](#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mmss.0", 48: "##0.0E+0", 49: "@" };
	var LINE = { hair: "dotted", dotted: "dotted", dashed: "dashed", dashDot: "dashed", dashDotDot: "dashed", mediumDashed: "dashed", mediumDashDot: "dashed", mediumDashDotDot: "dashed", slantDashDot: "dashed", double: "double" };   // the others are solid
	var BW = { hair: 1, thin: 1, dotted: 1, dashed: 1, dashDot: 1, dashDotDot: 1, medium: 2, mediumDashed: 2, mediumDashDot: 2, mediumDashDotDot: 2, slantDashDot: 2, thick: 3, double: 3 };
	function parseFont(n, theme, indexed) {
		if (!n) return null;
		var f = {}, b = kid(n, "b"), i = kid(n, "i"), u = kid(n, "u"), s = kid(n, "strike"), sz = kid(n, "sz"), nm = kid(n, "name"), c = kid(n, "color");
		if (b) f.b = on(val(b), true); if (i) f.i = on(val(i), true); if (s) f.s = on(val(s), true);
		if (u) f.u = val(u) !== "none";
		if (sz) f.sz = +val(sz); if (nm) f.name = val(nm);
		if (c) { var h = color(c, theme, indexed); if (h) f.color = h; }
		var va = kid(n, "vertAlign"); if (va) f.va = val(va);
		return f;
	}
	// a conditional format's solid fill is its bgColor: one that only has an fgColor (written by some programs) paints nothing in Excel
	function cfDxf(L) { if (!L || !L.fill || !L.fill.fgOnly) return L || null; var o = Object.assign({}, L); delete o.fill; return o; }
	function parseFill(n, theme, indexed, dxf) {
		if (!n) return null;
		var p = kid(n, "patternFill");
		if (p) {
			var pt = p.a.patternType || (dxf ? "solid" : "none");
			if (pt === "none") return null;
			var fg = color(kid(p, "fgColor"), theme, indexed), bg = color(kid(p, "bgColor"), theme, indexed);
			if (dxf && pt === "solid") return bg ? { c: bg } : fg ? { c: fg, fgOnly: true } : null;
			if (pt === "solid") return fg ? { c: fg } : (bg ? { c: bg } : null);
			if (pt === "gray125" || pt === "gray0625") return dxf ? null : { c: fg || "D9D9D9", pat: pt };
			return { c: fg || bg || "D9D9D9", pat: pt };
		}
		var g = kid(n, "gradientFill");
		if (g) { var stops = kids(g, "stop").map(function (s) { return color(kid(s, "color"), theme, indexed); }).filter(Boolean); return stops.length ? { c: stops[0], grad: stops, deg: +(g.a.degree || 0) } : null; }
		return null;
	}
	function parseBorder(n, theme, indexed) {
		if (!n) return null;
		var out = {}, any = false;
		[["left", "l"], ["right", "r"], ["top", "t"], ["bottom", "b"], ["start", "l"], ["end", "r"], ["horizontal", "h"], ["vertical", "v"]].forEach(function (p) {
			var e = kid(n, p[0]); if (!e || !e.a.style || e.a.style === "none") return;
			out[p[1]] = { w: BW[e.a.style] || 1, st: e.a.style, c: color(kid(e, "color"), theme, indexed) || "000000" }; any = true;
		});
		return any ? out : null;
	}
	function parseStyles(s, theme) {
		var st = { xfs: [], dxfs: [], fmts: {}, tableStyles: {}, defaultTableStyle: "TableStyleMedium2", indexed: INDEXED, raw: s || "" };
		if (!s) return st;
		var x = xml(s);
		var ic = path(x, "colors", "indexedColors");
		if (ic) { var list = kids(ic, "rgbColor").map(function (c) { return String(c.a.rgb || "").slice(-6).toUpperCase(); }); if (list.length) st.indexed = list.concat(INDEXED.slice(list.length)); }
		kids(kid(x, "numFmts"), "numFmt").forEach(function (f) { st.fmts[+f.a.numFmtId] = f.a.formatCode; });
		var fonts = kids(kid(x, "fonts"), "font").map(function (f) { return parseFont(f, theme, st.indexed); });
		var fills = kids(kid(x, "fills"), "fill").map(function (f) { return parseFill(f, theme, st.indexed); });
		var borders = kids(kid(x, "borders"), "border").map(function (b) { return parseBorder(b, theme, st.indexed); });
		st.font0 = fonts[0] || {};
		kids(kid(x, "cellXfs"), "xf").forEach(function (xf) {
			var a = xf.a, al = kid(xf, "alignment"), o = { fmt: +(a.numFmtId || 0), font: +(a.fontId || 0), fill: +(a.fillId || 0), border: +(a.borderId || 0) };
			var look = {};
			var f = fonts[o.font];
			if (f && o.font !== 0) { ["b", "i", "u", "s", "va"].forEach(function (k) { if (f[k]) look[k] = f[k]; }); if (f.color) look.color = f.color; if (f.sz) look.sz = f.sz; if (f.name) look.font = f.name; }
			var fl = fills[o.fill]; if (fl) look.fill = fl;
			var bd = borders[o.border]; if (bd) look.bd = bd;
			if (al) {
				if (al.a.horizontal && al.a.horizontal !== "general") look.ha = al.a.horizontal;
				if (al.a.vertical) look.vaAlign = al.a.vertical;
				if (on(al.a.wrapText)) look.wrap = true;
				if (al.a.indent) look.indent = +al.a.indent;
				if (al.a.textRotation && +al.a.textRotation) look.rot = +al.a.textRotation;
			}
			o.look = look; o.code = st.fmts[o.fmt] || BUILTIN_FMT[o.fmt] || "General";
			st.xfs.push(o);
		});
		kids(kid(x, "dxfs"), "dxf").forEach(function (d) {
			var look = {}, f = parseFont(kid(d, "font"), theme, st.indexed), fl = parseFill(kid(d, "fill"), theme, st.indexed, true), bd = parseBorder(kid(d, "border"), theme, st.indexed);
			if (f) { ["b", "i", "u", "s"].forEach(function (k) { if (f[k] != null) look[k] = f[k]; }); if (f.color) look.color = f.color; }
			if (fl) look.fill = fl; if (bd) look.bd = bd;
			var nf = kid(d, "numFmt"); if (nf) look.code = nf.a.formatCode;
			st.dxfs.push(look);
		});
		var ts = kid(x, "tableStyles");
		if (ts) {
			if (ts.a.defaultTableStyle) st.defaultTableStyle = ts.a.defaultTableStyle;
			kids(ts, "tableStyle").forEach(function (t) {
				var els = {};
				kids(t, "tableStyleElement").forEach(function (e) { var d = st.dxfs[+e.a.dxfId]; if (d) els[e.a.type] = Object.assign({ size: +(e.a.size || 1) }, d); });
				st.tableStyles[t.a.name] = els;
			});
		}
		return st;
	}

	/* ---------- built-in table styles (approximations of Excel's presets) ---------- */
	function TS(theme) {
		var T = theme || DEFAULT_THEME;
		return {
			key: function (k) { return k === "dk1" ? T[1] : k === "lt1" ? T[0] : T[4 + (+k.slice(6) - 1)]; },
			t: function (k, v) { return tint(this.key(k), v); }
		};
	}
	function line(c, w) { return { w: w || 1, st: w === 3 ? "double" : "thin", c: c }; }
	function builtinTableStyle(name, theme) {
		var m = /^TableStyle(Light|Medium|Dark)(\d+)$/.exec(name || "");
		if (!m) return null;
		var kind = m[1], n = +m[2], H = TS(theme), white = H.key("lt1"), black = H.key("dk1");
		var gi = function (size) { return (n - 1) % size; }, grp = function (size) { return Math.floor((n - 1) / size); };
		var acc = function (i) { return i === 0 ? "dk1" : "accent" + i; };
		var E = {};
		if (kind === "Light" && n <= 21) {
			var k = acc(gi(7)), K = H.key(k), g = grp(7), stripe = k === "dk1" ? tint(K, 0.85) : H.t(k, 0.8), tx = k === "dk1" ? black : H.t(k, -0.25);
			if (g === 0) {
				E.wholeTable = { color: tx, bd: { t: line(K), b: line(K) } };
				E.headerRow = { b: true, bd: { b: line(K) } }; E.totalRow = { b: true, bd: { t: line(K) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true }; E.firstRowStripe = { fill: { c: stripe } }; E.firstColumnStripe = { fill: { c: stripe } };
			} else if (g === 1) {
				E.wholeTable = { bd: { t: line(K), b: line(K), l: line(K), r: line(K) } };
				E.headerRow = { b: true, color: white, fill: { c: K } }; E.totalRow = { b: true, bd: { t: line(K, 3) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true };
				E.firstRowStripe = { bd: { t: line(K), b: line(K) } }; E.firstColumnStripe = { bd: { l: line(K), r: line(K) } };
			} else {
				E.wholeTable = { bd: { t: line(K), b: line(K), l: line(K), r: line(K), h: line(K), v: line(K) } };
				E.headerRow = { b: true, bd: { b: line(K, 2) } }; E.totalRow = { b: true, bd: { t: line(K, 3) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true }; E.firstRowStripe = { fill: { c: stripe } }; E.firstColumnStripe = { fill: { c: stripe } };
			}
		} else if (kind === "Medium" && n <= 28) {
			var k2 = acc(gi(7)), K2 = H.key(k2), g2 = grp(7), neutral = k2 === "dk1";
			var t8 = neutral ? tint(black, 0.85) : H.t(k2, 0.8), t6 = neutral ? tint(black, 0.65) : H.t(k2, 0.6), t4 = neutral ? tint(black, 0.5) : H.t(k2, 0.4);
			if (g2 === 0) {
				E.wholeTable = { color: black, bd: { t: line(t4), b: line(t4), l: line(t4), r: line(t4), h: line(t4) } };
				E.headerRow = { b: true, color: white, fill: { c: K2 } }; E.totalRow = { b: true, bd: { t: line(K2, 3) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true }; E.firstRowStripe = { fill: { c: t8 } }; E.firstColumnStripe = { fill: { c: t8 } };
			} else if (g2 === 1) {
				E.wholeTable = { color: black, fill: { c: t8 }, bd: { h: line(white), v: line(white) } };
				E.headerRow = { b: true, color: white, fill: { c: K2 }, bd: { b: line(white, 3) } }; E.totalRow = { b: true, color: white, fill: { c: K2 }, bd: { t: line(white, 3) } };
				E.firstColumn = { b: true, color: white, fill: { c: K2 } }; E.lastColumn = { b: true, color: white, fill: { c: K2 } };
				E.firstRowStripe = { fill: { c: t6 } }; E.firstColumnStripe = { fill: { c: t6 } };
			} else if (g2 === 2) {
				var gray = tint(black, 0.85);
				E.wholeTable = { color: black, bd: { t: line(black, 2), b: line(black, 2), h: line(tint(black, 0.5)) } };
				E.headerRow = { b: true, color: white, fill: { c: K2 }, bd: { b: line(black, 2) } }; E.totalRow = { b: true, bd: { t: line(black, 3) } };
				E.firstColumn = { b: true, color: white, fill: { c: K2 } }; E.lastColumn = { b: true, color: white, fill: { c: K2 } };
				E.firstRowStripe = { fill: { c: gray } }; E.firstColumnStripe = { fill: { c: gray } };
			} else {
				E.wholeTable = { color: black, fill: { c: t8 }, bd: { t: line(t4), b: line(t4), l: line(t4), r: line(t4), h: line(t4), v: line(t4) } };
				E.headerRow = { b: true }; E.totalRow = { b: true, bd: { t: line(K2, 3) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true }; E.firstRowStripe = { fill: { c: t6 } }; E.firstColumnStripe = { fill: { c: t6 } };
			}
		} else if (kind === "Dark" && n <= 11) {
			if (n <= 7) {
				var k3 = acc(n - 1), K3 = n === 1 ? tint(black, 0.45) : H.key(k3), dk = n === 1 ? tint(black, 0.25) : tint(K3, -0.25), dd = n === 1 ? tint(black, 0.15) : tint(K3, -0.5);
				E.wholeTable = { color: white, fill: { c: K3 } };
				E.headerRow = { b: true, color: white, fill: { c: black }, bd: { b: line(white, 2) } }; E.totalRow = { b: true, color: white, fill: { c: dd }, bd: { t: line(white, 3) } };
				E.firstColumn = { b: true, color: white, fill: { c: dk } }; E.lastColumn = { b: true, color: white, fill: { c: dk } };
				E.firstRowStripe = { fill: { c: dk } }; E.firstColumnStripe = { fill: { c: dk } };
			} else {
				var a1 = n === 8 ? null : "accent" + ((n - 9) * 2 + 1), a2 = n === 8 ? null : "accent" + ((n - 9) * 2 + 2);
				var rowsC = a1 ? H.t(a1, 0.8) : tint(black, 0.85), band = a1 ? H.t(a1, 0.6) : tint(black, 0.75), head = a2 ? H.key(a2) : black;
				E.wholeTable = { color: black, fill: { c: rowsC } };
				E.headerRow = { b: true, color: white, fill: { c: head } }; E.totalRow = { b: true, bd: { t: line(black, 3) } };
				E.firstColumn = { b: true }; E.lastColumn = { b: true }; E.firstRowStripe = { fill: { c: band } }; E.firstColumnStripe = { fill: { c: band } };
			}
		} else return null;
		return E;
	}
	// the look of cell (r, c) inside table t ({ref g, header, totals, style info}); els = element map
	function tableLook(t, r, c, els) {
		if (!els) return null;
		var g = t.g, inT = r >= g.s.r && r <= g.e.r && c >= g.s.c && c <= g.e.c;
		if (!inT) return null;
		var hdr = t.header && r === g.s.r, tot = t.totals && r === g.e.r, look = {}, bd = {};
		var put = function (e, edges) {
			if (!e) return;
			["fill", "color", "b", "i", "u"].forEach(function (k) { if (e[k] != null) look[k] = e[k]; });
			if (e.bd) edges.forEach(function (p) { var src = e.bd[p[0]]; if (src) bd[p[1]] = src; });
		};
		var first = g.s.r + (t.header ? 1 : 0), last = g.e.r - (t.totals ? 1 : 0);
		var outer = function (rTop, rBot) { var ed = []; if (r === rTop) ed.push(["t", "t"]); else ed.push(["h", "t"]); if (r === rBot) ed.push(["b", "b"]); else ed.push(["h", "b"]); if (c === g.s.c) ed.push(["l", "l"]); else ed.push(["v", "l"]); if (c === g.e.c) ed.push(["r", "r"]); else ed.push(["v", "r"]); return ed; };
		put(els.wholeTable, outer(g.s.r, g.e.r));
		var bodyRow = !hdr && !tot, edgesBox = [["t", "t"], ["b", "b"], ["l", "l"], ["r", "r"]];
		if (bodyRow && t.colStripes) { var ci = c - g.s.c, sz1 = (els.firstColumnStripe && els.firstColumnStripe.size) || 1, sz2 = (els.secondColumnStripe && els.secondColumnStripe.size) || 1; if (ci % (sz1 + sz2) < sz1) put(els.firstColumnStripe, edgesBox); else put(els.secondColumnStripe, edgesBox); }
		if (bodyRow && t.rowStripes) { var ri = r - first, s1 = (els.firstRowStripe && els.firstRowStripe.size) || 1, s2 = (els.secondRowStripe && els.secondRowStripe.size) || 1; if (ri % (s1 + s2) < s1) put(els.firstRowStripe, edgesBox); else put(els.secondRowStripe, edgesBox); }
		if (t.firstCol && c === g.s.c) put(els.firstColumn, edgesBox);
		if (t.lastCol && c === g.e.c) put(els.lastColumn, edgesBox);
		if (hdr) put(els.headerRow, edgesBox);
		if (tot) put(els.totalRow, edgesBox);
		if (hdr && t.firstCol && c === g.s.c) put(els.firstHeaderCell, edgesBox);
		if (hdr && t.lastCol && c === g.e.c) put(els.lastHeaderCell, edgesBox);
		if (tot && t.firstCol && c === g.s.c) put(els.firstTotalCell, edgesBox);
		if (tot && t.lastCol && c === g.e.c) put(els.lastTotalCell, edgesBox);
		void last;
		if (Object.keys(bd).length) look.bd = bd;
		return look;
	}
	function tableElements(t, styles, theme) {
		var name = t.style || "";
		if (!name) return null;
		return (styles && styles.tableStyles[name]) || builtinTableStyle(name, theme) || null;
	}
	// writes the total row of a table part: tot = one {fn | fx | label} per column, [] = no total row
	function tableTotals(tx, tot) {
		var on = tot.length > 0, i = 0;
		tx = tx.replace(/<((?:\w+:)?table)\b([^>]*)>/, function (m, n, a) { return "<" + n + a.replace(/\s+totalsRow(Count|Shown)="[^"]*"/g, "") + (on ? ' totalsRowCount="1"' : ' totalsRowShown="0"') + ">"; });
		return tx.replace(/<((?:\w+:)?)tableColumn\b([^>]*?)(\/>|>([\s\S]*?)<\/(?:\w+:)?tableColumn>)/g, function (m, p, a, e, inner) {
			var t = tot[i++] || {};
			a = a.replace(/\s+totalsRow(Function|Label)="[^"]*"/g, "") + (t.label ? ' totalsRowLabel="' + escX(t.label) + '"' : t.fn || t.fx ? ' totalsRowFunction="' + (t.fn || "custom") + '"' : "");
			inner = String(inner || "").replace(/<(?:\w+:)?totalsRowFormula\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?totalsRowFormula>)/g, "");
			if (t.fx) { var fx = "<" + p + "totalsRowFormula>" + escX(t.fx) + "</" + p + "totalsRowFormula>", k = inner.search(/<(?:\w+:)?(xmlColumnPr|extLst)\b/); inner = k < 0 ? inner + fx : inner.slice(0, k) + fx + inner.slice(k); }
			return "<" + p + "tableColumn" + a + (inner ? ">" + inner + "</" + p + "tableColumn>" : "/>");
		});
	}
	// the filter saved with a table or a sheet (Excel hid the other rows) -> {fcols, fok, unk}. fcols: the filters this page understands,
	// [{c: sheet column, vals: [lower-case texts], blank, dates: [[year, month, day...]]} (a ticked list) or {c, ops: [{o, v}], and} (conditions)].
	// fok: every filter of it is one of those (the page then judges the rows by their values, not by the hidden flags Excel saved,
	// which go out of date when cells change); unk: some are not (top 10, by colour, "this month")
	function parseAF(af, g) {
		var out = { fcols: [], fok: true, unk: false };
		(af ? kids(af, "filterColumn") : []).forEach(function (fc) {
			if (!fc.c.length) return;   // only says the column has no button
			var fs = kid(fc, "filters"), cf = kid(fc, "customFilters"), c = g.s.c + (+fc.a.colId || 0);
			if (fc.c.length === 1 && cf) { out.fcols.push({ c: c, and: on(cf.a.and), ops: kids(cf, "customFilter").map(function (f) { return { o: f.a.operator || "equal", v: f.a.val == null ? "" : f.a.val }; }) }); return; }
			if (!fs || fc.c.length !== 1) { out.fok = false; out.unk = true; if (!fs) return; }
			var o = { c: c, vals: kids(fs, "filter").map(function (f) { return String(f.a.val || "").trim().toLowerCase(); }), blank: on(fs.a.blank) };
			var dg = kids(fs, "dateGroupItem").map(function (d) { var p = [], u = ["year", "month", "day", "hour", "minute", "second"]; for (var i = 0; i < 6 && d.a[u[i]] != null; i++) { p.push(+d.a[u[i]]); if (u[i] === d.a.dateTimeGrouping) break; } return p; }).filter(function (p) { return p.length; });
			if (dg.length) o.dates = dg;
			out.fcols.push(o);
		});
		return out;
	}
	// put the filters set here into an <autoFilter> (of a table part or a sheet). fp: {ref, cols: {colId: "<filterColumn ...>"}, rest: keep the
	// other columns' filters}; a column without a filter button keeps that
	function filterCols(tx, fp) {
		var re = /<((?:\w+:)?)autoFilter\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?autoFilter>)/, m = re.exec(tx);
		var p = m ? m[1] : (/<(\w+:)?table\b/.exec(tx) || [])[1] || "", list = {}, ids;
		((m && m[3] || "").match(/<(?:\w+:)?filterColumn\b[^>]*?\/>|<(?:\w+:)?filterColumn\b[^>]*>[\s\S]*?<\/(?:\w+:)?filterColumn>/g) || []).forEach(function (fc) {
			var id = (/\bcolId="(\d+)"/.exec(fc) || [])[1], head = /^<[^>]*?(\/?)>/.exec(fc), noBtn = /\s(?:hiddenButton="(?:1|true)"|showButton="(?:0|false)")/.exec(head[0]);
			if (id == null) return;
			if (fp.rest || head[1]) list[id] = { xml: fc, btn: noBtn && noBtn[0] }; else if (noBtn) list[id] = { xml: "<" + p + 'filterColumn colId="' + id + '"' + noBtn[0] + "/>", btn: noBtn[0] };
		});
		for (var k in fp.cols) { var x = fp.cols[k]; if (p) x = x.replace(/<(\/?)(?=\w)/g, "<$1" + p); list[k] = { xml: list[k] && list[k].btn ? x.replace(/(colId="\d+")/, function (a) { return a + list[k].btn; }) : x }; }
		ids = Object.keys(list).sort(function (a, b) { return a - b; });
		var at = m ? m[2] : "", inner = ids.map(function (i) { return list[i].xml; }).join("");
		if (fp.ref) at = at.replace(/\sref="[^"]*"/, "").replace(/\s+$/, "") + ' ref="' + fp.ref + '"';
		var el = "<" + p + "autoFilter" + at + (inner ? ">" + inner + "</" + p + "autoFilter>" : "/>");
		if (m) return tx.replace(m[0], function () { return el; });
		return /<(?:\w+:)?table\b/.test(tx) ? (inner ? tx.replace(/<(?:\w+:)?table\b[^>]*>/, function (t) { return t + el; }) : tx) : el;
	}
	function parseTable(s) {
		var x = xml(s), g = parseRange(x.a.ref), si = kid(x, "tableStyleInfo");
		if (!g) return null;
		var fl = parseAF(kid(x, "autoFilter"), g);
		return {
			fcols: fl.fcols, fok: fl.fok, unk: fl.unk,
			name: x.a.displayName || x.a.name, g: g, ref: x.a.ref,
			header: x.a.headerRowCount !== "0", totals: on(x.a.totalsRowCount) || +(x.a.totalsRowCount || 0) > 0 || on(x.a.totalsRowShown, false) && +(x.a.totalsRowCount || 0) > 0,
			style: si ? si.a.name : "", rowStripes: si ? on(si.a.showRowStripes, false) : false, colStripes: si ? on(si.a.showColumnStripes, false) : false,
			firstCol: si ? on(si.a.showFirstColumn, false) : false, lastCol: si ? on(si.a.showLastColumn, false) : false,
			columns: kids(kid(x, "tableColumns"), "tableColumn").map(function (c) { return c.a.name; }),
			filter: !!kid(x, "autoFilter")
		};
	}

	/* ---------- A1 (a copy of the bits needed here, so this file stands alone) ---------- */
	function colIndex(s) { s = s.replace(/\$/g, "").toUpperCase(); var n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n - 1; }
	function colName(c) { var s = ""; c = Math.floor(c); while (c >= 0) { s = String.fromCharCode(65 + c % 26) + s; c = Math.floor(c / 26) - 1; } return s; }
	function cellRef(s) { var m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(s); return m ? { r: +m[2] - 1, c: colIndex(m[1]) } : null; }
	function parseRange(s) {
		if (!s) return null; var p = String(s).split(":"), a = cellRef(p[0]), b = p[1] ? cellRef(p[1]) : a;
		if (!a || !b) { var cm = /^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})$/i.exec(s); if (cm) return { s: { r: 0, c: colIndex(cm[1]) }, e: { r: 1048575, c: colIndex(cm[2]) } }; var rm = /^\$?(\d+):\$?(\d+)$/.exec(s); if (rm) return { s: { r: +rm[1] - 1, c: 0 }, e: { r: +rm[2] - 1, c: 16383 } }; return null; }
		return { s: { r: Math.min(a.r, b.r), c: Math.min(a.c, b.c) }, e: { r: Math.max(a.r, b.r), c: Math.max(a.c, b.c) } };
	}
	function sqref(s) { return String(s || "").trim().split(/\s+/).map(parseRange).filter(Boolean); }
	// chart / CF references: "'My sheet'!$B$2:$B$9", "(Sheet1!$A$1,Sheet1!$A$3)", "Sheet1!B1"
	function parseRefs(f) {
		if (!f) return [];
		f = String(f).trim().replace(/^\(|\)$/g, "");
		var out = [], re = /(?:'((?:[^']|'')+)'|([^!,'()]+))!(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)/g, m;
		while ((m = re.exec(f))) { var g = parseRange(m[3]); if (g) out.push({ sheet: m[1] != null ? m[1].replace(/''/g, "'") : m[2].trim(), g: g }); }
		return out;
	}
	// shift the relative parts of the A1 references in a formula by (dr, dc) (conditional formatting formulas are written for the top-left cell)
	function shiftFormula(f, dr, dc) {
		if (!dr && !dc) return f;
		return String(f).replace(/("[^"]*")|(\b[A-Za-z_][\w.]*\()|(\$?)\b([A-Z]{1,3})(\$?)(\d+)\b/g, function (m, str, fn, ac, col, ar, row) {
			if (str || fn) return m;
			var c = colIndex(col), r = +row - 1;
			if (!ac) c += dc; if (!ar) r += dr;
			if (c < 0 || r < 0) return "#REF!";
			return ac + colName(c) + ar + (r + 1);
		});
	}

	var AFNAME = "this sheet";   // the name the sheet's own filter goes by in the view (no table can be called that: it has a space)
	/* ---------- sheet XML (sheetData scanned with regular expressions) ---------- */
	function parseSheet(s, styles) {
		var out = { keep: {}, dvRaw: [], extRaw: [], pane: null, view: {}, cols: [], rowsHidden: [], rowXf: {}, cells: [], cf: [], cfRaw: [], tableRids: [], drawingRid: null, tabColor: null, defaultRowHeight: 15, merges: [] };
		var i0 = s.indexOf("<sheetData"), i1 = s.indexOf("</sheetData>");
		var selfClose = i0 >= 0 && i1 < 0;
		var head, tail, body = "";
		if (i0 < 0) { head = s; tail = ""; }
		else if (selfClose) { var e0 = s.indexOf(">", i0); head = s.slice(0, i0); tail = s.slice(e0 + 1); }
		else { head = s.slice(0, i0); body = s.slice(i0, i1); tail = s.slice(i1 + 12); }
		var hx = xml(head.replace(/<worksheet\b[^>]*>/, "<worksheet>") + "</worksheet>");
		var tc = path(hx, "sheetPr", "tabColor"); if (tc) out.tabColor = color(tc, styles && styles.theme, styles && styles.indexed);
		var sv = path(hx, "sheetViews", "sheetView");
		if (sv) {
			out.view = { showGridLines: sv.a.showGridLines !== "0" && sv.a.showGridLines !== "false", rtl: on(sv.a.rightToLeft), zoom: +(sv.a.zoomScale || 100), ownZoom: +(sv.a.zoomScale || 0) || null, tabSelected: on(sv.a.tabSelected) };
			var pn = kid(sv, "pane");
			if (pn && (pn.a.state === "frozen" || pn.a.state === "frozenSplit")) out.pane = { r: Math.round(+(pn.a.ySplit || 0)), c: Math.round(+(pn.a.xSplit || 0)), top: pn.a.topLeftCell || "" };
			// where the sheet was left: the selected cells and the first row / column showing (below / beside the frozen part)
			var sl = kids(sv, "selection"), s1 = (pn && sl.filter(function (q) { return (q.a.pane || "topLeft") === (pn.a.activePane || "topLeft"); })[0]) || sl[0], tl = cellRef((out.pane ? pn.a.topLeftCell : sv.a.topLeftCell) || ""), ac = s1 && cellRef(s1.a.activeCell || "A1"), sg = s1 && s1.a.sqref && !/\s/.test(s1.a.sqref.trim()) && cellRef(s1.a.sqref.split(":")[0]) ? parseRange(s1.a.sqref) : null;
			if (tl || ac) out.place = { tr: tl ? tl.r : out.pane ? out.pane.r : 0, tc: tl ? tl.c : out.pane ? out.pane.c : 0, ar: ac ? ac.r : 0, ac: ac ? ac.c : 0, g: ac && sg && ac.r >= sg.s.r && ac.r <= sg.e.r && ac.c >= sg.s.c && ac.c <= sg.e.c && (sg.s.r !== sg.e.r || sg.s.c !== sg.e.c) ? sg : null };
		}
		var fp = kid(hx, "sheetFormatPr"); if (fp && fp.a.defaultRowHeight) out.defaultRowHeight = +fp.a.defaultRowHeight;
		kids(kid(hx, "cols"), "col").forEach(function (c) {
			out.cols.push({ min: +c.a.min - 1, max: +c.a.max - 1, width: c.a.width != null ? +c.a.width : null, hidden: on(c.a.hidden), style: c.a.style != null ? +c.a.style : null });
		});
		// rows and cells: hidden rows, row styles, cell style indexes ([r, c, xf] triples in a flat array)
		var rr = /<row\b([^>]*)>|<c\b([^>]*?)(\/?)>/g, m, row = -1, cells = [];
		while ((m = rr.exec(body))) {
			if (m[1] != null) {
				var ra = m[1], rn = /\br="(\d+)"/.exec(ra); row = rn ? +rn[1] - 1 : row + 1;
				if (/\bhidden="(1|true)"/.test(ra)) out.rowsHidden.push(row);
				var rs = /\bs="(\d+)"/.exec(ra); if (rs && /\bcustomFormat="(1|true)"/.test(ra)) out.rowXf[row] = +rs[1];
				continue;
			}
			var ca = m[2], cs = /\bs="(\d+)"/.exec(ca);
			if (!cs || cs[1] === "0") continue;
			var cr = /\br="([A-Z]+)(\d+)"/.exec(ca);
			var c = cr ? colIndex(cr[1]) : -1, r = cr ? +cr[2] - 1 : row;
			if (c >= 0) cells.push(r, c, +cs[1]);
		}
		out.cells = cells;
		var tx = xml("<worksheet>" + tail.replace(/<\/worksheet>\s*$/, "") + "</worksheet>");
		kids(kid(tx, "mergeCells"), "mergeCell").forEach(function (mc) { var g = parseRange(mc.a.ref); if (g) out.merges.push(g); });
		var cfRe = /<(?:\w+:)?conditionalFormatting\b[\s\S]*?<\/(?:\w+:)?conditionalFormatting>/g, cm;
		// the sheet's own extLst (newer data bars, icon sets...) comes after the last conditionalFormatting block; a cfRule can hold an
		// extLst of its own (the link to that newer data bar), so cut at the first extLst after the last block, not at the first one
		var lastCf = tail.lastIndexOf("</conditionalFormatting>"), extAt = tail.indexOf("<extLst>", lastCf < 0 ? 0 : lastCf);
		var tailNoExt = extAt >= 0 ? tail.slice(0, extAt) : tail;
		// what this page does not show but must not lose when it saves: page setup, protection, tab colour, outline settings, page
		// breaks (keep), the rules for what a cell may hold (dvRaw) and the newer Excel features (extRaw, one string per <ext>)
		var rootTag = (/<worksheet\b[^>]*>/.exec(head) || [""])[0];
		KEEP.forEach(function (t) { var e = rawEl(HEAD_KEEP[t] ? head : tailNoExt, t); if (e) out.keep[t] = tidyRaw(e, rootTag); });
		// the sheet's own filter (Data > Filter on cells that are not a table)
		var afR = rawEl(tailNoExt, "autoFilter"), afx = afR && kid(tx, "autoFilter"), afg = afx && parseRange(afx.a.ref);
		if (afg) { var afp = parseAF(afx, afg); out.af = { name: AFNAME, sheet: true, g: afg, ref: afx.a.ref, header: true, totals: false, fcols: afp.fcols, fok: afp.fok, unk: afp.unk, raw: tidyRaw(afR, rootTag) }; }
		var dvr = rawEl(tailNoExt, "dataValidations"); if (dvr) out.dvRaw = (dvr.match(/<dataValidation\b[^>]*\/>|<dataValidation\b[^>]*>[\s\S]*?<\/dataValidation>/g) || []).map(function (e) { return tidyRaw(e, rootTag); });
		if (extAt >= 0) out.extRaw = (tail.slice(extAt).match(/<ext\b[^>]*>[\s\S]*?<\/ext>/g) || []).filter(function (e) { return !/\sr:id=/.test(e); }).map(function (e) { return tidyRaw(e, rootTag); }).filter(Boolean);
		while ((cm = cfRe.exec(tailNoExt))) out.cfRaw.push(cm[0].replace(/<(?:\w+:)?extLst>[\s\S]*?<\/(?:\w+:)?extLst>/g, ""));
		kids(tx, "conditionalFormatting").forEach(function (cf) {
			var ranges = sqref(cf.a.sqref);
			kids(cf, "cfRule").forEach(function (rule) { var p = parseRule(rule, styles); if (p) { p.ranges = ranges; out.cf.push(p); } });
		});
		var dr = kid(tx, "drawing"); if (dr) out.drawingRid = att(dr, "id");
		kids(kid(tx, "tableParts"), "tablePart").forEach(function (t) { out.tableRids.push(att(t, "id")); });
		return out;
	}
	/* ---------- parts of a sheet kept as they were ---------- */
	var HEAD_KEEP = { sheetPr: 1, sheetFormatPr: 1 };
	var KEEP = ["sheetPr", "sheetFormatPr", "sheetProtection", "protectedRanges", "phoneticPr", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "ignoredErrors"];
	var SHEET_ORDER = ["sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData", "sheetCalcPr", "sheetProtection", "protectedRanges", "scenarios", "autoFilter", "sortState", "dataConsolidate", "customSheetViews", "mergeCells", "phoneticPr", "conditionalFormatting", "dataValidations", "hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing", "legacyDrawing", "legacyDrawingHF", "picture", "oleObjects", "controls", "webPublishItems", "tableParts", "extLst"];
	function elRe(t) { return new RegExp("<" + t + "(?:\\s[^>]*)?\\/>|<" + t + "(?:\\s[^>]*)?>[\\s\\S]*?<\\/" + t + ">"); }
	function rawEl(s, t) { var m = elRe(t).exec(s); return m ? m[0] : null; }
	// a piece of XML that can stand in another file: no revision ids, no link to a part that is not copied, and every prefix it uses
	// declared on it (Excel declares some on <worksheet>); "" when a prefix is not known
	function tidyRaw(e, rootTag) {
		e = e.replace(/\s(?:xr\d*:\w+|x14ac:\w+|r:id)="[^"]*"/g, "");
		var used = {}, re = /<\/?(\w+):|\s(\w+):\w+=/g, m, add = "";
		while ((m = re.exec(e))) { var p = m[1] || m[2]; if (p !== "xmlns" && p !== "xml") used[p] = 1; }
		for (var k in used) {
			if (e.slice(0, e.indexOf(">")).indexOf("xmlns:" + k + "=") >= 0) continue;
			var d = new RegExp("\\sxmlns:" + k + '="[^"]*"').exec(rootTag);
			if (d) add += d[0]; else if (e.indexOf("xmlns:" + k + "=") < 0) return "";
		}
		return add ? e.replace(/^<[\w:]+/, function (t) { return t + add; }) : e;
	}
	// put <t> at its place in the sheet (the schema fixes the order), instead of the one SheetJS wrote
	function putEl(s, t, raw) {
		var i0 = s.indexOf("<sheetData"), body = "", h = s, tl = "";
		if (i0 >= 0) { var i1 = s.indexOf("</sheetData>"); i1 = i1 < 0 ? s.indexOf(">", i0) + 1 : i1 + 12; h = s.slice(0, i0); body = s.slice(i0, i1); tl = s.slice(i1); }
		h = h.replace(elRe(t), ""); tl = tl.replace(elRe(t), "");
		if (!raw) return h + body + tl;
		var after = SHEET_ORDER.slice(SHEET_ORDER.indexOf(t) + 1), inHead = SHEET_ORDER.indexOf(t) < SHEET_ORDER.indexOf("sheetData"), part = inHead ? h : tl, best = -1;
		after.forEach(function (a) { var m = new RegExp("<" + a + "[\\s/>]").exec(part); if (m && (best < 0 || m.index < best)) best = m.index; });
		if (best < 0) best = inHead ? part.length : part.lastIndexOf("</worksheet>");
		part = part.slice(0, best) + raw + part.slice(best);
		return inHead ? part + body + tl : h + body + part;
	}
	/* ---------- data validation: which values a cell takes (drop-down lists, number / date limits), old and new (x14) form ---------- */
	function parseDv(dvRaw, extRaw) {
		var items = (dvRaw || []).slice();
		(extRaw || []).forEach(function (e) { items = items.concat(e.match(/<x14:dataValidation\b[^>]*>[\s\S]*?<\/x14:dataValidation>/g) || []); });
		return items.map(function (s) {
			var n = kid(xml("<r>" + s + "</r>"), "dataValidation"); if (!n) return null;
			var a = n.a, f = function (k) { var e = kid(n, k), i = e && kid(e, "f"); return e ? (i ? i.t : e.t).trim() : null; }, sq = a.sqref || (kid(n, "sqref") || { t: "" }).t;
			return { type: a.type || "none", op: a.operator || "between", ranges: sqref(sq), f1: f("formula1"), f2: f("formula2"), blank: on(a.allowBlank), arrow: !on(a.showDropDown), err: on(a.showErrorMessage), style: a.errorStyle || "stop", errTitle: a.errorTitle || "", errText: a.error || "", tip: on(a.showInputMessage), tipTitle: a.promptTitle || "", tipText: a.prompt || "" };
		}).filter(function (r) { return r && r.ranges.length; });
	}
	// change the ranges (fnRange: "A1:B2" -> "A1:B3" or null = gone) and the formulas (fnF) in those raw rules; a rule left with no cell goes
	function mapRules(list, fnRange, fnF) {
		var un = function (t) { return String(t).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); };
		var one = function (raw) {
			var gone = false, rg = function (m, a, v, b) { if (!fnRange) return m; var l = v.trim().split(/\s+/).map(fnRange).filter(Boolean); if (!l.length) gone = true; return a + l.join(" ") + b; };
			raw = raw.replace(/(\ssqref=")([^"]*)(")/, rg).replace(/(<xm:sqref>)([^<]*)(<\/xm:sqref>)/, rg);
			if (fnF) raw = raw.replace(/(<(?:formula1|formula2|xm:f)>)([^<]*)(<)/g, function (m, a, f, b) { return a + escX(fnF(un(f))) + b; });
			return gone ? "" : raw;
		};
		return list.map(function (e) {
			if (!/^<ext\b/.test(e)) return one(e);
			var n = 0, out = e.replace(/<(x14:dataValidation|x14:conditionalFormatting|x14:sparkline)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/g, function (m) { var r = one(m); if (r) n++; return r; });
			if (out === e) return e;
			return n ? out.replace(/(<x14:dataValidations\b[^>]*?\scount=")\d+/, function (m, a) { return a + n; }) : "";
		}).filter(Boolean);
	}
	function listItems(f) { return /^".*"$/.test(f || "") ? f.slice(1, -1).replace(/""/g, '"').split(",").map(function (x) { return x.trim(); }) : null; }
	// does the value v (number, text, true / false, null = empty) fit rule R? a, b: its limits worked out; items: the list's texts
	function dvOk(R, v, a, b, items) {
		if (v == null || v === "") return true;
		if (R.type === "none" || R.type === "custom") return true;
		if (R.type === "list") { if (!items) return true; var t = String(v).trim().toLowerCase(); return items.some(function (x) { return String(x).trim().toLowerCase() === t; }); }
		var x = R.type === "textLength" ? String(v).length : v;
		if (typeof x !== "number" || (R.type === "whole" && x % 1)) return false;
		if (typeof a !== "number" || ((R.op === "between" || R.op === "notBetween") && typeof b !== "number")) return true;
		return { between: x >= a && x <= b, notBetween: x < a || x > b, equal: x === a, notEqual: x !== a, greaterThan: x > a, lessThan: x < a, greaterThanOrEqual: x >= a, lessThanOrEqual: x <= a }[R.op] !== false;
	}
	function parseRule(n, styles) {
		var a = n.a, r = { type: a.type, priority: +(a.priority || 0), stop: on(a.stopIfTrue), op: a.operator, text: a.text, dxf: a.dxfId != null && styles ? cfDxf(styles.dxfs[+a.dxfId]) : null,
			formulas: kids(n, "formula").map(function (f) { return f.t; }), rank: +(a.rank || 10), percent: on(a.percent), bottom: on(a.bottom), above: a.aboveAverage !== "0", equal: on(a.equalAverage), stdDev: +(a.stdDev || 0) };
		var th = styles && styles.theme;
		var cs = kid(n, "colorScale");
		if (cs) { r.cfvo = kids(cs, "cfvo").map(function (v) { return { type: v.a.type, val: v.a.val }; }); r.colors = kids(cs, "color").map(function (c) { return color(c, th, styles && styles.indexed) || "FFFFFF"; }); }
		var db = kid(n, "dataBar");
		if (db) { r.cfvo = kids(db, "cfvo").map(function (v) { return { type: v.a.type, val: v.a.val }; }); r.color = color(kid(db, "color"), th, styles && styles.indexed) || "638EC6"; r.showValue = db.a.showValue !== "0"; }
		if (kid(n, "iconSet")) r.type = "iconSet";
		return r;
	}

	/* ---------- drawings + charts ---------- */
	function anchorOf(a) {
		var pos = function (n) { return n ? { c: +txt0(kid(n, "col")), co: +txt0(kid(n, "colOff")) / EMU, r: +txt0(kid(n, "row")), ro: +txt0(kid(n, "rowOff")) / EMU } : null; };
		var out = { kind: a.n, from: pos(kid(a, "from")), to: pos(kid(a, "to")), edit: a.n === "oneCellAnchor" ? "oneCell" : a.a.editAs || "twoCell" };
		var ext = kid(a, "ext"); if (ext) out.ext = { w: +ext.a.cx / EMU, h: +ext.a.cy / EMU };
		var p = kid(a, "pos"); if (p) out.pos = { x: +p.a.x / EMU, y: +p.a.y / EMU };
		if (!out.ext) { var x = all(a, "xfrm")[0], e2 = x && kid(x, "ext"); if (e2 && e2.a.cx) out.ext = { w: +e2.a.cx / EMU, h: +e2.a.cy / EMU }; }
		return out;
	}
	function txt0(n) { return n ? n.t.trim() || "0" : "0"; }
	function parseDrawing(s, rels) {
		var x = xml(s), out = [], list = [];
		// Excel wraps newer objects in <mc:AlternateContent>: use the first anchor of the Choice, else of the Fallback
		x.c.forEach(function (a) { if (a.n === "AlternateContent") { var ch0 = kid(a, "Choice"), fb = kid(a, "Fallback"); var an = (ch0 && ch0.c.filter(function (y) { return /Anchor$/.test(y.n); })[0]) || (fb && fb.c.filter(function (y) { return /Anchor$/.test(y.n); })[0]); if (an) list.push(an); } else list.push(a); });
		list.forEach(function (a) {
			if (!/Anchor$/.test(a.n)) return;
			var an = anchorOf(a), ch = all(a, "chart")[0], pic = kid(a, "pic") || all(a, "pic")[0];
			var name = (all(a, "cNvPr")[0] || { a: {} }).a.name || "";
			var hidden = on((all(a, "cNvPr")[0] || { a: {} }).a.hidden);
			if (ch && att(ch, "id") && rels[att(ch, "id")]) out.push({ type: "chart", anchor: an, target: rels[att(ch, "id")].target, name: name, hidden: hidden });
			else if (pic) { var bl = all(pic, "blip")[0], id = bl && (att(bl, "embed")); if (id && rels[id]) out.push({ type: "pic", anchor: an, target: rels[id].target, name: name, hidden: hidden }); }
		});
		return out;
	}
	// the text look of a chart part (<c:txPr>): bold / italic / size in points / colour / rotation in degrees (Excel's rot is 1/60000°)
	function txStyle(n, theme) {
		var tp = n && kid(n, "txPr"); if (!tp) return null;
		var bp = kid(tp, "bodyPr"), d = null, out = {};
		walkFind(tp, function (e) { if (!d && e.n === "defRPr") d = e; });
		if (bp && bp.a.rot != null && +bp.a.rot > -21600000 && +bp.a.rot < 21600000) out.rot = Math.round(+bp.a.rot / 60000);
		if (d) {
			if (d.a.b != null) out.b = on(d.a.b); if (d.a.i != null) out.i = on(d.a.i); if (d.a.sz) out.sz = +d.a.sz / 100;
			var sf = kid(d, "solidFill"); if (sf) { try { out.color = dmlColor(sf, theme); } catch (e) { /* ignore */ } }
		}
		return out;
	}
	function walkFind(n, fn) { if (!n || !n.c) return; n.c.forEach(function (k) { if (k && k.n) { fn(k); walkFind(k, fn); } }); }
	function richText(n) { if (!n) return ""; return all(n, "p").map(function (p) { return all(p, "t").map(function (t) { return t.t; }).join(""); }).join("\n"); }
	function dataRef(n) {
		if (!n) return null;
		var ref = kid(n, "numRef") || kid(n, "strRef") || kid(n, "multiLvlStrRef"), lit = kid(n, "numLit") || kid(n, "strLit");
		var src = ref || lit; if (!src && kid(n, "v")) return { f: null, cache: [kid(n, "v").t], fmt: null };
		if (!src) return null;
		var cache = kid(src, "numCache") || kid(src, "strCache") || kid(src, "multiLvlStrCache") || src, pts = [], cnt = +(val(kid(cache, "ptCount")) || 0);
		all(cache, "pt").forEach(function (p) { var i = +p.a.idx, v = kid(p, "v"); if (v) pts[i] = v.t; });
		if (cnt > pts.length) pts.length = cnt;
		var fc = kid(cache, "formatCode");
		return { f: ref && kid(ref, "f") ? kid(ref, "f").t : null, cache: pts, fmt: fc ? fc.t : null, num: src.n === "numRef" || src.n === "numLit" };
	}
	var CHART_TYPES = { barChart: "bar", bar3DChart: "bar", lineChart: "line", line3DChart: "line", areaChart: "area", area3DChart: "area", pieChart: "pie", pie3DChart: "pie", ofPieChart: "pie", doughnutChart: "doughnut", scatterChart: "scatter", bubbleChart: "scatter", radarChart: "radar", stockChart: "line" };
	// a title's own size / bold / colour (its text runs, else the paragraph's default)
	function titleStyle(t, theme) {
		var out = txStyle(t, theme) || {}, r = path(t, "tx", "rich"), d = null, q = null;
		walkFind(r, function (e) { if (!d && e.n === "defRPr") d = e; if (!q && e.n === "rPr") q = e; });
		[d, q].forEach(function (e) { if (!e) return; if (e.a.b != null) out.b = on(e.a.b); if (e.a.i != null) out.i = on(e.a.i); if (e.a.sz) out.sz = +e.a.sz / 100; var sf = kid(e, "solidFill"); if (sf) { try { out.color = dmlColor(sf, theme); } catch (x) { /* ignore */ } } });
		return out;
	}
	function serColor(ser, theme) {
		var sp = kid(ser, "spPr"); if (!sp) return {};
		var o = {}, sf = kid(sp, "solidFill"), ln = kid(sp, "ln");
		if (sf) o.fill = dmlColor(sf, theme);
		if (kid(sp, "noFill")) o.noFill = true;
		if (ln) { var lf = kid(ln, "solidFill"); if (lf) o.line = dmlColor(lf, theme); if (kid(ln, "noFill")) o.noLine = true; if (ln.a.w) o.lw = +ln.a.w / 12700; var pd = kid(ln, "prstDash"); if (pd && pd.a.val && pd.a.val !== "solid") o.dash = pd.a.val; }
		var gf = kid(sp, "gradFill"); if (gf && !o.fill) { var gs = all(gf, "gs")[0]; if (gs) o.fill = dmlColor(gs, theme); }
		return o;
	}
	var chartClipN = 0;
	function parseChart(s, theme) {
		var x = xml(s), ch = kid(x, "chart");
		if (!ch) return null;
		var out = { title: null, autoDel: on(val(kid(ch, "autoTitleDeleted"))), legend: null, plots: [], axes: {}, visOnly: val(kid(ch, "plotVisOnly")) !== "0" };
		var t = kid(ch, "title");
		if (t) { out.title = richText(path(t, "tx", "rich")) || null; var tr = path(t, "tx", "strRef"); if (tr) out.titleRef = dataRef(path(t, "tx")); if (!out.title && !tr) out.title = ""; }
		out.text = txStyle(x, theme); if (t) out.titleText = titleStyle(t, theme);
		var lg = kid(ch, "legend"); if (lg) { out.legendText = txStyle(lg, theme); var lsp = kid(lg, "spPr"); if (lsp) { var lln = kid(lsp, "ln"), lsf = kid(lsp, "solidFill"); if (lln && kid(lln, "solidFill")) out.legendBorder = dmlColor(kid(lln, "solidFill"), theme); if (lsf) out.legendFill = dmlColor(lsf, theme); } out.legend = val(kid(lg, "legendPos")) || "r"; var lml = path(lg, "layout", "manualLayout"); if (lml) { var lnum = function (k) { var e = kid(lml, k); return e ? +val(e) : null; }, ly = lnum("y"), lw2 = lnum("w"), lh = lnum("h"), lx2 = lnum("x"); if (ly != null && lw2 != null && lw2 > 0.45 && (lh == null || lh < 0.4)) out.legend = ly + (lh || 0) / 2 < 0.5 ? "t" : "b"; else if (lx2 != null && lw2 != null && lw2 < 0.45) out.legend = lx2 + lw2 / 2 < 0.5 ? "l" : "r"; } }
		var cs = kid(x, "spPr"); if (cs) { var csf = kid(cs, "solidFill"); if (csf) out.bg = dmlColor(csf, theme); if (kid(cs, "noFill")) out.noBg = true; }
		var pa = kid(ch, "plotArea"); if (!pa) return out;
		pa.c.forEach(function (p) {
			var type = CHART_TYPES[p.n];
			if (type) {
				var dl = kid(p, "dLbls");
				var plot = { type: type, dir: val(kid(p, "barDir")) || "col", grouping: val(kid(p, "grouping")) || (type === "bar" ? "clustered" : "standard"), vary: on(val(kid(p, "varyColors"))),
					hole: +(val(kid(p, "holeSize")) || (type === "doughnut" ? 50 : 0)), axes: kids(p, "axId").map(function (a) { return a.a.val; }), gap: +(val(kid(p, "gapWidth")) || 150), overlap: +(val(kid(p, "overlap")) || 0),
					style: val(kid(p, "scatterStyle")) || val(kid(p, "radarStyle")) || "", labels: dl ? { val: on(val(kid(dl, "showVal"))), pct: on(val(kid(dl, "showPercent"))), cat: on(val(kid(dl, "showCatName"))) } : null,
					firstAngle: +(val(kid(p, "firstSliceAng")) || 0), series: [] };
				if (type === "bar" && plot.grouping !== "clustered" && !kid(p, "overlap")) plot.overlap = 100;
				kids(p, "ser").forEach(function (sr) {
					var sdl = kid(sr, "dLbls"), mk = kid(sr, "marker");
					var se = { idx: +(val(kid(sr, "idx")) || 0), order: +(val(kid(sr, "order")) || 0), name: dataRef(kid(sr, "tx")), cat: dataRef(kid(sr, "cat")), val: dataRef(kid(sr, "val")), x: dataRef(kid(sr, "xVal")), y: dataRef(kid(sr, "yVal")),
						smooth: on(val(kid(sr, "smooth"))), marker: mk ? (val(kid(mk, "symbol")) || "auto") : null, look: serColor(sr, theme),
						pts: kids(sr, "dPt").map(function (d) { return { idx: +val(kid(d, "idx")), look: serColor(d, theme) }; }),
						labels: sdl ? { val: on(val(kid(sdl, "showVal"))), pct: on(val(kid(sdl, "showPercent"))), cat: on(val(kid(sdl, "showCatName"))) } : null };
					if (mk && kid(mk, "spPr")) { var mlook = serColor(mk, theme); se.markerFill = mlook.fill; }
					if (se.y && !se.val) se.val = se.y;
					plot.series.push(se);
				});
				plot.series.sort(function (a, b) { return a.order - b.order; });
				out.plots.push(plot);
				return;
			}
			if (/Ax$/.test(p.n)) {
				var id = val(kid(p, "axId")), sc = kid(p, "scaling"), nf = kid(p, "numFmt"), at = kid(p, "title");
				out.axes[id] = { id: id, n: Object.keys(out.axes).length, kind: p.n.replace(/Ax$/, ""), pos: val(kid(p, "axPos")) || "b", deleted: on(val(kid(p, "delete"))), cross: val(kid(p, "crossAx")),
					min: sc && kid(sc, "min") ? +val(kid(sc, "min")) : null, max: sc && kid(sc, "max") ? +val(kid(sc, "max")) : null, rev: sc && val(kid(sc, "orientation")) === "maxMin",
					log: sc && kid(sc, "logBase") ? +val(kid(sc, "logBase")) : null, grid: !!kid(p, "majorGridlines"), fmt: nf ? nf.a.formatCode : null, linked: nf ? on(nf.a.sourceLinked) : true,
					title: at ? richText(path(at, "tx", "rich")) || "" : null, titleText: at ? titleStyle(at, theme) : null, unit: kid(p, "majorUnit") ? +val(kid(p, "majorUnit")) || null : null, skip: +(val(kid(p, "tickLblSkip")) || 0) || null, crosses: val(kid(p, "crosses")) || null, lbl: val(kid(p, "tickLblPos")) || "nextTo", text: txStyle(p, theme) };
				if (out.axes[id].lbl === "none") out.axes[id].noLbl = true;
			}
		});
		return out;
	}

	/* ---------- the whole package ---------- */
	// -> Promise<{u8, theme, fonts, styles, sheets: [{name, state, part, rels, ...parseSheet, tables, objects}], ct (content types)}>
	function readPackage(u8, inflate, opt) {
		opt = opt || {};
		var z = unzip(u8), T = function (n) { return entryText(z, n, inflate); };
		var model = { u8: u8, zip: z, sheets: [], media: {} };
		return T("_rels/.rels").then(function (r0) {
			var rr = parseRels(r0, ""), wbPart = "xl/workbook.xml";
			for (var k in rr) if (rr[k].type === "officeDocument") wbPart = rr[k].target;
			model.wbPart = wbPart;
			return Promise.all([T(wbPart), T(relsPath(wbPart)), T("[Content_Types].xml")]);
		}).then(function (r) {
			var wx = xml(r[0] || "<workbook/>"), wrel = parseRels(r[1], model.wbPart);
			model.ct = r[2] || "";
			model.wbRels = wrel;
			var themeT = null, stylesT = null;
			for (var k in wrel) { if (wrel[k].type === "theme") themeT = wrel[k].target; if (wrel[k].type === "styles") stylesT = wrel[k].target; }
			model.themePart = themeT; model.stylesPart = stylesT;
			kids(kid(wx, "sheets"), "sheet").forEach(function (s) { var rel = wrel[att(s, "id")]; model.sheets.push({ name: s.a.name, state: s.a.state || "visible", part: rel ? rel.target : null }); });
			var wk = {}; ["workbookProtection", "bookViews", "calcPr"].forEach(function (t) { var e = rawEl(r[0] || "", t); if (e) wk[t] = tidyRaw(e, ""); }); model.wbKeep = wk;
			var bv = kid(kid(wx, "bookViews"), "workbookView"); model.activeTab = bv ? +(bv.a.activeTab || 0) : 0;
			model.pivotCaches = kids(kid(wx, "pivotCaches"), "pivotCache").map(function (p) { var rel = wrel[att(p, "id")]; return { cacheId: +p.a.cacheId, part: rel ? rel.target : null }; });
			return Promise.all([themeT ? T(themeT) : null, stylesT ? T(stylesT) : null]);
		}).then(function (r) {
			var th = parseTheme(r[0]);
			model.theme = th.colors; model.fonts = th.fonts; model.themeRaw = r[0];
			model.styles = parseStyles(r[1], model.theme); model.styles.theme = model.theme;
			return Promise.all(model.sheets.map(function (sh) {
				if (!sh.part) return null;
				return Promise.all([T(sh.part), T(relsPath(sh.part))]).then(function (x) {
					if (x[0] == null) return;
					var big = x[0].length > (opt.maxSheetChars || 80e6);
					// a sheet that is only a chart (Excel: Move Chart > New sheet): shown as an empty sheet with that chart on it, saved as it was
					if (/<(?:\w+:)?chartsheet\b/.test(x[0].slice(0, 3000))) { sh.chartXml = x[0]; x[0] = x[0].replace(/(<\/?)(?:\w+:)?chartsheet\b/g, "$1worksheet").replace(/<(?=pageMargins|pageSetup|headerFooter|drawing)/, "<sheetData/><"); }
					Object.assign(sh, parseSheet(big ? x[0].replace(/<sheetData[\s\S]*<\/sheetData>/, "<sheetData/>") : x[0], model.styles));
					if (sh.chartXml) { sh.view.zoom = 100; sh.view.ownZoom = null; }   // "fit to the window" in Excel, whatever number is with it
					sh.rels = parseRels(x[1], sh.part); sh.relsRaw = x[1];
					sh.tables = []; sh.objects = [];
					var jobs = sh.tableRids.map(function (id) { var rel = sh.rels[id]; if (!rel) return null; return T(rel.target).then(function (s) { if (!s) return; var t = parseTable(s); if (t) { t.part = rel.target; t.els = tableElements(t, model.styles, model.theme); sh.tables.push(t); } }); });
					// pivot tables: the table definition, its cache definition and the cached records (raw XML: MESPivot reads them)
					sh.pivots = [];
					Object.keys(sh.rels).forEach(function (rid) {
						var rel = sh.rels[rid]; if (rel.type !== "pivotTable") return;
						jobs.push(Promise.all([T(rel.target), T(relsPath(rel.target))]).then(function (px) {
							if (!px[0]) return;
							var prels = parseRels(px[1], rel.target), cpart = null; for (var k in prels) if (prels[k].type === "pivotCacheDefinition") cpart = prels[k].target;
							if (!cpart) return;
							return Promise.all([T(cpart), T(relsPath(cpart))]).then(function (cx) {
								if (!cx[0]) return;
								var crels = parseRels(cx[1], cpart), rpart = null; for (var k2 in crels) if (crels[k2].type === "pivotCacheRecords") rpart = crels[k2].target;
								return (rpart ? T(rpart) : Promise.resolve(null)).then(function (rx) { sh.pivots.push({ part: rel.target, cachePart: cpart, recPart: rpart, xml: px[0], cacheXml: cx[0], recXml: rx }); });
							});
						}));
					});
					var drel = sh.drawingRid && sh.rels[sh.drawingRid];
					if (drel) { sh.drawingPart = drel.target; jobs.push(Promise.all([T(drel.target), T(relsPath(drel.target))]).then(function (d) {
						if (!d[0]) return;
						var objs = parseDrawing(d[0], parseRels(d[1], drel.target));
						if (sh.chartXml) objs.forEach(function (o) { if (!o.anchor.from && !(o.anchor.ext && o.anchor.ext.w > 99 && o.anchor.ext.h > 99)) { o.anchor.pos = { x: 0, y: 0 }; o.anchor.ext = { w: 920, h: 600 }; } });   // "fit to the window", no size written
						return Promise.all(objs.map(function (o) {
							if (o.type === "chart") return T(o.target).then(function (cs) { try { o.xml = cs || ""; o.chart = cs ? parseChart(cs, model.theme) : null; o.refs = cs ? (cs.match(/<(?:\w+:)?f>[^<]*<\/(?:\w+:)?f>/g) || []).map(function (m) { return m.replace(/<[^>]+>/g, "").replace(/&apos;/g, "'").replace(/&amp;/g, "&"); }).filter(function (f, i, a) { return a.indexOf(f) === i; }).slice(0, 400) : []; } catch (e) { o.chart = null; } if (o.chart) sh.objects.push(o); });
							if (o.type === "pic") return entryBytes(z, o.target, inflate).then(function (b) { if (b) { o.bytes = b; o.mime = /\.png$/i.test(o.target) ? "image/png" : /\.gif$/i.test(o.target) ? "image/gif" : /\.svg$/i.test(o.target) ? "image/svg+xml" : /\.(jpe?g)$/i.test(o.target) ? "image/jpeg" : /\.emf$/i.test(o.target) ? "" : "image/" + (o.target.split(".").pop() || "png"); if (o.mime) sh.objects.push(o); } });
						}));
					})); }
					return Promise.all(jobs);
				});
			}));
		}).then(function () { return model; });
	}

	/* ---------- looks -> CSS ---------- */
	function mergeLook(base, top) { if (!top) return base; if (!base) return top; var o = Object.assign({}, base); for (var k in top) { if (k === "bd") o.bd = Object.assign({}, base.bd || {}, top.bd); else if (top[k] != null) o[k] = top[k]; } return o; }
	function lightFor(h) { var x = toHls(h); return fromHls(x[0], Math.max(0.72, 1 - x[1]), x[2]); }
	// the ink for text that runs over from its own cell onto another one: ink = its colour at home (null = the page's own), bg = the fill it
	// lies on there (null = no fill). It stays as it is where it can be read, else it changes: null = the page's own ink
	function overInk(ink, bg, dark) {
		var on = bg || (dark ? "1C211E" : "FFFFFF"), a = luminance(on);
		var ok = function (h, min) { var b = luminance(h); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= min; };
		if (ink ? ok(ink, 3) : !bg) return ink;
		if (ink) { var r = hexRgb(ink); if (Math.max.apply(null, r) - Math.min.apply(null, r) > 60) { var x = toHls(ink), up = a < 0.22; for (var l = x[1], i = 0; i < 12; i++) { l = Math.max(0, Math.min(1, l + (up ? 0.06 : -0.06))); var h = fromHls(x[0], l, x[2]); if (ok(h, 4)) return h; } } }   // red stays a red, blue a blue
		if (!bg) return null;
		return a < 0.22 ? (dark ? "E6ECE8" : "FFFFFF") : "111111";
	}
	// look -> {css, fill: bool}. dark: page in dark mode (dark text with no fill under it is lightened so it stays readable)
	function lookCss(L, dark) {
		if (!L) return { css: "", fill: false, ha: null };
		var css = "", fill = L.fill && L.fill.c, fg = L.color;
		// dark mode: pale greys (table bands, light cell fills) glare next to the dark page, so they turn into a soft dark grey that
		// is still lighter than the dark rows (stripes stay readable); strong colours are left as they are
		if (fill && dark && !(L.fill.grad && L.fill.grad.length > 1)) {
			var hl = toHls(fill), rgb = hexRgb(fill), chroma = Math.max.apply(null, rgb) - Math.min.apply(null, rgb);
			if (hl[1] > 0.6 && chroma < 48) { fill = fromHls(hl[0], 0.22 + (hl[1] - 0.6) * 0.3, Math.min(hl[2], 0.35)); if (fg && luminance(fg) < 0.25) { var fr = hexRgb(fg); fg = Math.max.apply(null, fr) - Math.min.apply(null, fr) > 60 ? lightFor(fg) : "E6ECE8"; } }   // red stays red (negative amounts in a banded table went white)
		}
		if (fill) {
			if (L.fill.grad && L.fill.grad.length > 1) css += "background:linear-gradient(" + (90 + (L.fill.deg || 0)) + "deg,#" + L.fill.grad.join(",#") + ");";
			else css += "background:#" + fill + ";";
			if (!fg) fg = luminance(fill) < 0.22 ? "FFFFFF" : "111111";
		} else if (fg && dark && luminance(fg) < 0.12) fg = lightFor(fg);
		if (fg) css += "color:#" + fg + ";";
		if (L.b) css += "font-weight:700;";
		if (L.i) css += "font-style:italic;";
		if (L.u || L.s) css += "text-decoration:" + (L.u ? "underline " : "") + (L.s ? "line-through" : "") + ";";
		if (L.sz && L.sz !== 11) css += "font-size:calc(" + Math.max(7, Math.min(64, L.sz * 96 / 72 * 0.968)).toFixed(1) + "px * var(--xl-z, 1));";
		if (L.font && !/^(Calibri|Aptos( Narrow)?)$/i.test(L.font)) css += "font-family:'" + L.font.replace(/'/g, "") + "',Calibri,Carlito,'MES Calibri',sans-serif;";
		if (L.ha) { var ha = { center: "center", centerContinuous: "center", right: "right", left: "left", justify: "justify", distributed: "center", fill: "left" }[L.ha]; if (ha) css += "text-align:" + ha + ";"; }
		if (L.indent) css += "padding-left:" + (4 + L.indent * 9) + "px;";
		if (L.bd) {
			var sh = [], b = {}, ln = null, col = function (e) { var c = e.c || "000000"; if (dark && !fill && luminance(c) < 0.05) c = "9AA59E"; return "#" + c; };
			// dashed, dotted and double lines cannot be a shadow: ln = {l, r, t, b} as CSS borders, drawn over the cell by the grid
			["l", "r", "t", "b"].forEach(function (k) { var e = L.bd[k]; if (!e) return; if (LINE[e.st]) (ln = ln || {})[k] = e.w + "px " + LINE[e.st] + " " + col(e); else b[k] = e; });
			// the left / top line lies on the neighbour's last pixel, where its own right / bottom line is: two touching cells show one line
			if (b.l) sh.push("-" + b.l.w + "px 0 0 0 " + col(b.l));
			if (b.r) sh.push("inset -" + b.r.w + "px 0 0 0 " + col(b.r));
			if (b.t) sh.push("0 -" + b.t.w + "px 0 0 " + col(b.t));
			if (b.b) sh.push("inset 0 -" + b.b.w + "px 0 0 " + col(b.b));
			if (sh.length) css += "box-shadow:" + sh.join(",") + ";" + (b.l || b.t ? "z-index:1;" : "");
		}
		return { css: css, ln: ln || null, ink: fg || null, bg: fill ? (L.fill.grad && L.fill.grad.length > 1 ? L.fill.grad[0] : fill) : null, sz: L.sz || 11, b: !!L.b, fill: !!fill, ha: L.ha || null, wrap: !!L.wrap, va: L.vaAlign || null, shadow: !!(L.bd && (L.bd.l || L.bd.r || L.bd.t || L.bd.b)) };
	}

	/* ---------- conditional formatting ---------- */
	function isNum(v) { return typeof v === "number" && isFinite(v); }
	function percentileOf(sorted, p) { if (!sorted.length) return 0; var i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }
	// stats over a rule's ranges; value(r, c) -> cell value
	function ruleStats(rule, value) {
		var nums = [], counts = new Map(), cap = 400000, n = 0;
		rule.ranges.forEach(function (g) {
			for (var r = g.s.r; r <= Math.min(g.e.r, g.s.r + 100000); r++) for (var c = g.s.c; c <= Math.min(g.e.c, g.s.c + 200); c++) {
				if (++n > cap) return;
				var v = value(r, c);
				if (isNum(v)) nums.push(v);
				if (v != null && v !== "") { var k = typeof v === "string" ? "s" + v.toLowerCase() : "n" + v; counts.set(k, (counts.get(k) || 0) + 1); }
			}
		});
		var sorted = nums.slice().sort(function (a, b) { return a - b; }), sum = 0; nums.forEach(function (v) { sum += v; });
		var mean = nums.length ? sum / nums.length : 0, sd = 0;
		if (nums.length > 1) { var q = 0; nums.forEach(function (v) { q += (v - mean) * (v - mean); }); sd = Math.sqrt(q / (nums.length - 1)); }
		return { sorted: sorted, mean: mean, sd: sd, counts: counts, min: sorted[0], max: sorted[sorted.length - 1] };
	}
	function cfvoValue(v, st, evalF) {
		if (!v) return null;
		switch (v.type) {
			case "min": return st.min; case "max": return st.max;
			case "num": return +v.val;
			case "percent": return st.min + (st.max - st.min) * (+v.val / 100);
			case "percentile": return percentileOf(st.sorted, +v.val / 100);
			case "formula": { var x = evalF ? evalF(v.val, 0, 0) : +v.val; return isNum(x) ? x : +v.val; }
			case "autoMin": return Math.min(0, st.min); case "autoMax": return Math.max(0, st.max);
		}
		return null;
	}
	function mix(a, b, t) { var x = hexRgb(a), y = hexRgb(b); return rgbHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); }
	function inRanges(rule, r, c) { for (var i = 0; i < rule.ranges.length; i++) { var g = rule.ranges[i]; if (r >= g.s.r && r <= g.e.r && c >= g.s.c && c <= g.e.c) return g; } return null; }
	// -> {look, bar: {pct, color}} | null.  ctx: {value(r,c), text(r,c), stats(rule), evalF(formula, dr, dc) -> value}
	function cfFor(rules, r, c, ctx) {
		var look = null, bar = null, done = {};
		for (var i = 0; i < rules.length; i++) {
			var R = rules[i], g = inRanges(R, r, c);
			if (!g) continue;
			var v = ctx.value(r, c), hit = false;
			switch (R.type) {
				case "cellIs": {
					var a = ctx.evalF(R.formulas[0], r - g.s.r, c - g.s.c, g), b = R.formulas[1] != null ? ctx.evalF(R.formulas[1], r - g.s.r, c - g.s.c, g) : null;
					if (v == null) v = isNum(a) ? 0 : "";   // an empty cell counts as 0; a formula's "" is text, and text is above any number
					var cmp = function (x, y) { if (typeof x === "string" && isNum(y)) return 1; if (isNum(x) && typeof y === "string") return -1; if (typeof x === "string" || typeof y === "string") { x = String(x).toLowerCase(); y = String(y == null ? "" : y).toLowerCase(); } return x < y ? -1 : x > y ? 1 : 0; };
					var k = cmp(v, a);
					hit = { equal: k === 0, notEqual: k !== 0, greaterThan: k > 0, greaterThanOrEqual: k >= 0, lessThan: k < 0, lessThanOrEqual: k <= 0,
						between: b != null && cmp(v, Math.min(a, b)) >= 0 && cmp(v, Math.max(a, b)) <= 0, notBetween: b != null && (cmp(v, Math.min(a, b)) < 0 || cmp(v, Math.max(a, b)) > 0) }[R.op] || false;
					break;
				}
				case "containsText": hit = ctx.text(r, c).toLowerCase().indexOf(String(R.text || "").toLowerCase()) >= 0; break;
				case "notContainsText": hit = ctx.text(r, c).toLowerCase().indexOf(String(R.text || "").toLowerCase()) < 0; break;
				case "beginsWith": hit = ctx.text(r, c).toLowerCase().indexOf(String(R.text || "").toLowerCase()) === 0; break;
				case "endsWith": { var tx = ctx.text(r, c).toLowerCase(), q = String(R.text || "").toLowerCase(); hit = tx.length >= q.length && tx.slice(tx.length - q.length) === q; break; }
				case "containsBlanks": hit = v == null || String(v).trim() === ""; break;
				case "notContainsBlanks": hit = !(v == null || String(v).trim() === ""); break;
				case "containsErrors": hit = /^#/.test(ctx.text(r, c)) && ctx.isErr(r, c); break;
				case "notContainsErrors": hit = !ctx.isErr(r, c); break;
				case "top10": {
					if (!isNum(v)) break;
					var s = ctx.stats(R), n = R.percent ? Math.max(1, Math.floor(s.sorted.length * R.rank / 100)) : R.rank;
					if (!s.sorted.length) break;
					hit = R.bottom ? v <= s.sorted[Math.min(n, s.sorted.length) - 1] : v >= s.sorted[Math.max(0, s.sorted.length - n)];
					break;
				}
				case "aboveAverage": {
					if (!isNum(v)) break;
					var s2 = ctx.stats(R), lim = s2.mean + (R.stdDev ? (R.above ? 1 : -1) * R.stdDev * s2.sd : 0);
					hit = R.above ? (R.equal ? v >= lim : v > lim) : (R.equal ? v <= lim : v < lim);
					break;
				}
				case "duplicateValues": case "uniqueValues": {
					if (v == null || v === "") break;
					var cnt = ctx.stats(R).counts.get(typeof v === "string" ? "s" + v.toLowerCase() : "n" + v) || 0;
					hit = R.type === "duplicateValues" ? cnt > 1 : cnt === 1;
					break;
				}
				case "expression": { var x = ctx.evalF(R.formulas[0], r - g.s.r, c - g.s.c, g); hit = x === true || (isNum(x) && x !== 0); break; }
				case "colorScale": {
					if (!isNum(v) || done.scale) break;
					var s3 = ctx.stats(R), pts = R.cfvo.map(function (o) { return cfvoValue(o, s3, ctx.evalF); }), cols = R.colors, out;
					if (pts.length === 2) { var t = pts[1] === pts[0] ? 0.5 : (v - pts[0]) / (pts[1] - pts[0]); out = mix(cols[0], cols[1], Math.max(0, Math.min(1, t))); }
					else { if (v <= pts[1]) { var t1 = pts[1] === pts[0] ? 1 : (v - pts[0]) / (pts[1] - pts[0]); out = mix(cols[0], cols[1], Math.max(0, Math.min(1, t1))); } else { var t2 = pts[2] === pts[1] ? 0 : (v - pts[1]) / (pts[2] - pts[1]); out = mix(cols[1], cols[2], Math.max(0, Math.min(1, t2))); } }
					done.scale = true; if (!look || !look.fill) look = mergeLook({ fill: { c: out } }, look);
					continue;
				}
				case "dataBar": {
					if (!isNum(v) || bar) break;
					var s4 = ctx.stats(R), lo = cfvoValue(R.cfvo[0], s4, ctx.evalF), hi = cfvoValue(R.cfvo[1], s4, ctx.evalF);
					if (lo == null) lo = s4.min; if (hi == null) hi = s4.max;
					var p = hi === lo ? 1 : (v - lo) / (hi - lo);
					bar = { pct: Math.max(0.03, Math.min(1, p)) * 100, color: R.color, hideValue: R.showValue === false };
					continue;
				}
			}
			if (hit && R.dxf) { look = mergeLook(R.dxf, look); }
			if (hit && R.stop) break;
		}
		return look || bar ? { look: look, bar: bar } : null;
	}

	/* ---------- chart SVG ---------- */
	var PALETTE_K = [4, 5, 6, 7, 8, 9];
	function seriesColor(i, theme) {
		var T = theme || DEFAULT_THEME, base = T[PALETTE_K[i % 6]], round = Math.floor(i / 6);
		return round === 0 ? base : round === 1 ? lumMod(base, 0.6, 0) : round === 2 ? lumMod(base, 0.8, 0.2) : lumMod(base, 0.5, 0);
	}
	// the axis' own step ("major unit"); a step that would draw hundreds of lines is left out
	function ownTicks(nc, ax) {
		var u = ax.unit, a = ax.min != null ? ax.min : Math.floor(nc.lo / u + 1e-9) * u, b = ax.max != null ? ax.max : Math.ceil(nc.hi / u - 1e-9) * u; if (!(u > 0) || (b - a) / u > 200) return;
		nc.lo = a; nc.hi = b > a ? b : a + u; nc.step = u; nc.ticks = []; for (var i = 0; a + i * u <= nc.hi + u * 1e-6; i++) nc.ticks.push(+(a + i * u).toPrecision(12));
	}
	function nice(lo, hi, n) {
		if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
		if (lo === hi) { if (lo === 0) hi = 1; else if (lo > 0) lo = 0; else hi = 0; }
		var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = n / span * step;
		if (err <= 0.15) step *= 10; else if (err <= 0.35) step *= 5; else if (err <= 0.75) step *= 2;
		var a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
		var ticks = []; for (var v = a; v <= b + step / 2; v += step) ticks.push(+v.toPrecision(12));
		return { lo: a, hi: b, step: step, ticks: ticks };
	}
	function fmtShort(v) {
		if (!isNum(v)) return "";
		var a = Math.abs(v);
		if (a >= 1e9) return +(v / 1e9).toPrecision(3) + "B"; if (a >= 1e6) return +(v / 1e6).toPrecision(3) + "M"; if (a >= 1e4) return +(v / 1e3).toPrecision(3) + "K";
		return String(+v.toPrecision(6));
	}
	function svgEsc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	function clipText(s, maxCh) { s = String(s == null ? "" : s); return s.length > maxCh ? s.slice(0, Math.max(1, maxCh - 1)) + "…" : s; }
	// data: {title, plots: [{type, ..., series: [{name, color, values: [num|null], cats: [str], xs: [num]}]}]} built by the page from parseChart + live cells
	// opts: {w, h, dark, fmt(v, code) -> text, theme}
	function chartSvg(ch, data, opts) {
		var W = Math.max(60, opts.w), H = Math.max(40, opts.h), dark = !!opts.dark, fmt = opts.fmt || function (v) { return fmtShort(v); };
		var bg = ch.noBg ? "none" : (ch.bg ? "#" + ch.bg : (dark ? "#20262299" : "#ffffff"));
		if (ch.bg && dark) bg = "#" + ch.bg;
		var ink = ch.bg ? (luminance(ch.bg) < 0.3 ? "#e8ece9" : "#404040") : (dark ? "#d5ddd7" : "#404040"), mute = ch.bg ? ink : (dark ? "#9aa59e" : "#595959"), gridC = dark && !ch.bg ? "#3a443d" : "#d9d9d9";
		// dark mode: a light chart (white background from the file) is drawn dark, its black / dark text light and its very dark
		// lines lightened (opts.darkChart === false keeps the file's colours)
		var flip = dark && opts.darkChart !== false && !ch.noBg && (!ch.bg || luminance(ch.bg) > 0.55);
		if (flip) { bg = "#1d2320"; ink = "#e6ece8"; mute = "#c3ccc5"; gridC = "#39433c"; }
		var Z = opts.z || 1;
		var txc = function (c, def) { if (!c) return def; if (flip && luminance(c) < 0.4) return def; if (!flip && dark && !ch.bg && luminance(c) < 0.2) return def; return "#" + c; };
		// a text style from the file -> {fs: px, a: SVG attributes, fill, cw: rough char width}
		var tx = function (ts, base, def) { ts = ts || {}; var f = ts.sz ? Math.max(7, Math.min(40, ts.sz * 96 / 72 * Z)) : base; return { fs: f, a: ' font-size="' + f.toFixed(1) + '"' + (ts.b ? ' font-weight="bold"' : "") + (ts.i ? ' font-style="italic"' : ""), fill: txc(ts.color, def), cw: f * (ts.b ? 0.6 : 0.55), rot: ts.rot }; };
		var mix = function (a, b) { var r = {}; [a, b].forEach(function (x) { if (x) for (var k in x) if (x[k] != null) r[k] = x[k]; }); return r; };
		var o = [], fs = Math.max(9, Math.min(13, Math.round(Math.min(W, H) / 26)));
		o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" font-family="Calibri,Carlito,Segoe UI,sans-serif" font-size="' + fs + '">');
		o.push('<rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (H - 1) + '" fill="' + bg + '" stroke="' + (dark ? "#3a443d" : "#d9d9d9") + '" rx="2"/>');
		var top = 8, left = 10, right = W - 10, bottom = H - 8;
		var title = data.title;
		if (title) { var TT = tx(mix(ch.text, ch.titleText), Math.round(fs * 1.35), ink), tfs = TT.fs; o.push('<text data-part="title" x="' + W / 2 + '" y="' + (top + tfs) + '" text-anchor="middle"' + TT.a + ' fill="' + TT.fill + '">' + svgEsc(clipText(title, Math.floor(W / TT.cw))) + "</text>"); top += tfs + 8; }
		var plots = data.plots.filter(function (p) { return p.series.length; });
		if (flip) plots = plots.map(function (p) { return Object.assign({}, p, { series: p.series.map(function (s) { var c = s.color, L = c ? luminance(c) : 1; if (L >= 0.06) return s; var t = L < 0.01 ? 0.86 : 0.55, rgb = hexRgb(c).map(function (v) { return Math.round(v + (255 - v) * t); }); return Object.assign({}, s, { color: rgb.map(function (v) { return (v < 16 ? "0" : "") + v.toString(16); }).join("").toUpperCase() }); }) }); });
		if (!plots.length) { o.push('<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" fill="' + mute + '">(no data)</text></svg>'); return o.join(""); }
		var isPie = plots[0].type === "pie" || plots[0].type === "doughnut";
		// legend
		var items = [];
		if (ch.legend) {
			if (isPie) { var p0 = plots[0], s0 = p0.series[0]; (s0.cats || []).forEach(function (c, i) { if (s0.values[i] != null) items.push({ name: c, color: s0.ptColors[i] }); }); }
			else plots.forEach(function (p) { p.series.forEach(function (s) { items.push({ idx: s.idx, name: s.name, color: s.color, dash: s.dash, line: p.type === "line" || p.type === "scatter" || p.type === "radar" }); }); });
		}
		var lp = ch.legend;
		if (items.length) {
			var LT = tx(mix(ch.text, ch.legendText), fs, ink), lf = LT.fs, lrow = lf + 6, longest = Math.max.apply(null, items.map(function (it) { return String(it.name).length; }));
			var boxed = !!(ch.legendBorder || ch.legendFill), lpad = boxed ? 6 : 0;
			var box = function (x, y, w, h) { if (boxed) o.push('<rect data-part="legend" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + (ch.legendFill && !flip ? "#" + ch.legendFill : "none") + '" stroke="' + (ch.legendBorder ? txc(ch.legendBorder, mute) : "none") + '" stroke-width="1"/>'); };
			if (lp === "r" || lp === "l" || lp === "tr") {
				var maxW = Math.min(W * 0.34, 32 + LT.cw * longest + 2 * lpad), lx = lp === "l" ? left : right - maxW;
				var fit = items.slice(0, Math.floor((bottom - top - 2 * lpad) / lrow)), ly0 = Math.max(top, (top + bottom) / 2 - fit.length * lrow / 2);
				box(lx, ly0 - lpad, maxW, fit.length * lrow + 2 * lpad);
				fit.forEach(function (it, i) { o.push('<g data-part="ser:' + (it.idx == null ? "" : it.idx) + '">' + legendItem(lx + lpad + 2, ly0 + i * lrow + 2, it, lf, LT, Math.floor((maxW - 27 - 2 * lpad) / LT.cw)) + "</g>"); });
				if (lp === "l") left += maxW + 8; else right -= maxW + 8;
			} else {
				// a grid of equal columns (like Excel's legend box), as many columns as fit; names are cut only when the legend would take
				// more than 45% of the chart
				var avail = right - left - 2 * lpad, colW = Math.min(avail, 26 + LT.cw * longest), ncol = Math.max(1, Math.floor(avail / colW));
				var maxRows = Math.max(1, Math.floor((bottom - top) * 0.45 / lrow));
				if (Math.ceil(items.length / ncol) > maxRows) { ncol = Math.min(items.length, Math.ceil(items.length / maxRows)); colW = avail / ncol; }
				var nrow = Math.ceil(items.length / ncol), lh2 = nrow * lrow + 2 * lpad, gw = ncol * colW, gx = left + (right - left - gw - 2 * lpad) / 2, gy = lp === "t" ? top + 2 : bottom - lh2 - 2;
				box(gx, gy, gw + 2 * lpad, lh2);
				items.forEach(function (it, i) { var r = Math.floor(i / ncol), c = i % ncol; o.push('<g data-part="ser:' + (it.idx == null ? "" : it.idx) + '">' + legendItem(gx + lpad + c * colW + 4, gy + lpad + r * lrow + 3, it, lf, LT, Math.max(4, Math.floor((colW - 26) / LT.cw))) + "</g>"); });
				if (lp === "t") top += lh2 + 10; else bottom -= lh2 + 10;
			}
		}
		if (isPie) { o.push(pieSvg(plots[0], left, top, right, bottom, ink, fs, fmt, bg)); o.push("</svg>"); return o.join(""); }
		if (plots[0].type === "radar") { o.push(radarSvg(plots[0], left, top, right, bottom, ink, mute, gridC, fs, fmt)); o.push("</svg>"); return o.join(""); }
		// value scales: primary + optional secondary
		var axisOf = function (p, kind) {
			var ax = p.axes.map(function (id) { return ch.axes[id]; }).filter(Boolean);
			if (p.type === "scatter" && ax.length > 1) { var side = function (a) { return a.pos === "l" || a.pos === "r"; }, y = ax.filter(side)[0] || ax[1], xx = ax.filter(function (a) { return !side(a); })[0] || ax[0]; return (kind === "val" ? y : xx) || {}; }
			return ax.filter(function (a) { return kind === "val" ? a.kind === "val" : a.kind !== "val"; })[0] || (kind === "val" ? ax[ax.length - 1] : ax[0]) || {};
		};
		var scatter = plots[0].type === "scatter", horiz = plots[0].type === "bar" && plots[0].dir === "bar";
		var prim = axisOf(plots[0], "val"), groups = [{ ax: prim, plots: [] }, { ax: null, plots: [] }];
		plots.forEach(function (p) { var va = axisOf(p, "val"); if (va && prim && va.id !== prim.id && p !== plots[0]) { groups[1].ax = va; groups[1].plots.push(p); } else groups[0].plots.push(p); });
		var extent = function (g) {
			var lo = Infinity, hi = -Infinity;
			g.plots.forEach(function (p) {
				var n = Math.max.apply(null, p.series.map(function (s) { return s.values.length; }));
				if ((p.grouping === "stacked" || p.grouping === "percentStacked") && p.type !== "scatter") {
					for (var i = 0; i < n; i++) { var pos = 0, neg = 0; p.series.forEach(function (s) { var v = s.values[i]; if (isNum(v)) { if (v >= 0) pos += v; else neg += v; } }); if (p.grouping === "percentStacked") { lo = Math.min(lo, neg < 0 ? -100 : 0); hi = Math.max(hi, pos > 0 ? 100 : 0); } else { lo = Math.min(lo, neg); hi = Math.max(hi, pos); } }
				} else p.series.forEach(function (s) { s.values.forEach(function (v) { if (isNum(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
			});
			if (lo === Infinity) { lo = 0; hi = 1; }
			var bars = g.plots.some(function (p) { return p.type === "bar" || p.type === "area"; });
			if (bars || lo > 0 && lo < hi * 0.6) lo = Math.min(lo, 0);
			if (g.ax && g.ax.min != null) lo = g.ax.min; if (g.ax && g.ax.max != null) hi = g.ax.max;
			var nc = nice(lo, hi, Math.max(3, Math.min(8, Math.floor((horiz ? right - left : bottom - top) / 42))));
			if (g.ax && g.ax.min != null) nc.lo = g.ax.min; if (g.ax && g.ax.max != null) nc.hi = g.ax.max;
			if (g.ax && g.ax.unit > 0) ownTicks(nc, g.ax);
			nc.ticks = nc.ticks.filter(function (t) { return t >= nc.lo - 1e-9 && t <= nc.hi + 1e-9; });
			return nc;
		};
		var sc0 = extent(groups[0]), sc1 = groups[1].plots.length ? extent(groups[1]) : null;
		var pct0 = groups[0].plots.some(function (p) { return p.grouping === "percentStacked"; });
		var axFmt = function (ax, pct) { return function (v) { if (pct) return Math.round(v) + "%"; return ax && ax.fmt && ax.fmt !== "General" && !ax.linked ? fmt(v, ax.fmt) : (ax && ax.fmt && ax.fmt !== "General" ? fmt(v, ax.fmt) : fmtShort(v)); }; };
		var f0 = axFmt(prim, pct0), f1 = sc1 ? axFmt(groups[1].ax, false) : null;
		var VT = tx(mix(ch.text, prim && prim.text), fs, mute), V2 = sc1 ? tx(mix(ch.text, groups[1].ax && groups[1].ax.text), fs, mute) : null, CT = tx(mix(ch.text, (axisOf(plots[0], "cat") || {}).text), fs, mute);
		var cAx = axisOf(plots[0], "cat") || {}, vRot = VT.rot != null && !horiz && Math.abs(VT.rot) >= 60;
		var VTT = tx(mix(mix(ch.text, { rot: 0 }), prim && prim.titleText), fs, ink), CTT = tx(mix(ch.text, cAx.titleText), fs, ink);
		// categories
		var cats = [], nCat = 0;
		plots.forEach(function (p) { p.series.forEach(function (s) { nCat = Math.max(nCat, s.values.length); if (!cats.length && s.cats && s.cats.length) cats = s.cats; }); });
		var xsc = null;
		if (scatter) { var xl = Infinity, xh = -Infinity; plots[0].series.forEach(function (s) { (s.xs || []).forEach(function (v) { if (isNum(v)) { xl = Math.min(xl, v); xh = Math.max(xh, v); } }); }); if (xl === Infinity) { xl = 1; xh = nCat; } var xa = axisOf(plots[0], "cat"); if (xa.min != null) xl = xa.min; if (xa.max != null) xh = xa.max; xsc = nice(xl, xh, Math.max(3, Math.floor((right - left) / 70))); if (xa.min != null) xsc.lo = xa.min; if (xa.max != null) xsc.hi = xa.max; if (xa.unit > 0) ownTicks(xsc, xa); xsc.ticks = xsc.ticks.filter(function (t) { return t >= xsc.lo - 1e-9 && t <= xsc.hi + 1e-9; }); }
		var valAxW = Math.max.apply(null, sc0.ticks.map(function (t) { return String(f0(t)).length; })) * VT.cw + 8; if (vRot) valAxW = VT.fs + 9; if (prim && prim.noLbl) valAxW = 4;
		var catLabelW = horiz ? Math.min(W * 0.3, Math.max.apply(null, [3].concat(cats.map(function (c) { return String(c == null ? "" : c).length; }))) * fs * 0.55 + 8) : 0;
		var vTitle = prim && prim.title, cTitle = (axisOf(plots[0], "cat") || {}).title;
		if (vTitle && !horiz) left += VTT.fs + 6; if (cTitle && !horiz) bottom -= CTT.fs + 6;
		if (vTitle && horiz) bottom -= VTT.fs + 6; if (cTitle && horiz) left += CTT.fs + 6;
		var pl = left + (horiz ? catLabelW : (prim && prim.deleted ? 4 : valAxW)), pr = right - (sc1 ? Math.max.apply(null, sc1.ticks.map(function (t) { return String(f1(t)).length; })) * V2.cw + 8 : 6), pt = top + 4, pb = bottom - (horiz ? VT.fs + 6 : (CT.fs + 8));
		/* the labels under the chart: flat when they fit, else slanted; an angle from the file (or the Format panel) always counts.
		   Any angle works: negative reads upwards, positive downwards, 80 and more is upright */
		var xTxt = scatter ? xsc.ticks.map(function (t) { return cAx.fmt && cAx.fmt !== "General" ? fmt(t, cAx.fmt) : fmtShort(t); }) : cats.map(function (c) { return String(c == null ? "" : c); });
		var rotA = 0, longX = Math.max.apply(null, [1].concat(xTxt.map(function (t) { return String(t).length; }))), noX = cAx.deleted || cAx.noLbl;
		if (!horiz && !noX && (scatter || nCat)) {
			var room = (pr - pl) / Math.max(1, scatter ? xTxt.length - 1 : nCat);
			if (CT.rot != null) rotA = Math.max(-90, Math.min(90, CT.rot)); else if (longX * CT.cw > room * (scatter ? 0.98 : 1.05) && !cAx.skip) rotA = -45;
			if (rotA) pb -= Math.min(H * 0.32, Math.min(longX, 26) * CT.cw * Math.sin(Math.abs(rotA) * Math.PI / 180) + 2 - (Math.abs(rotA) >= 80 ? CT.fs * 0.6 : 0));
		} else if (!horiz && noX) pb += CT.fs + 2;
		var xLabel = function (x, t, w) {
			t = String(t);
			if (!rotA) o.push('<text x="' + x + '" y="' + (pb + CT.fs + 3) + '" text-anchor="middle"' + CT.a + ' fill="' + CT.fill + '">' + svgEsc(w ? clipText(t, Math.max(3, Math.floor(w / CT.cw))) : t) + "</text>");
			else { var up = rotA < 0, st = Math.abs(rotA) >= 80; o.push('<text transform="translate(' + (x + (st ? (up ? 1 : -1) * CT.fs * 0.35 : 0)) + "," + (pb + (st ? 5 : CT.fs * 0.8)) + ") rotate(" + rotA + ')" text-anchor="' + (up ? "end" : "start") + '"' + CT.a + ' fill="' + CT.fill + '">' + svgEsc(clipText(t, 26)) + "</text>"); }
		};
		if (pr - pl < 20 || pb - pt < 20) { o.push("</svg>"); return o.join(""); }
		var clipId = "xlclip" + (++chartClipN); o.push('<defs><clipPath id="' + clipId + '"><rect x="' + (pl - 3) + '" y="' + (pt - 3) + '" width="' + (pr - pl + 6) + '" height="' + (pb - pt + 6) + '"/></clipPath></defs>');
		var vy = function (sc, v) { var t = (v - sc.lo) / (sc.hi - sc.lo || 1); return horiz ? pl + t * (pr - pl) : pb - t * (pb - pt); };
		// grid + value axis labels
		o.push('<g data-part="ax:' + (prim && prim.id || "") + '">');
		sc0.ticks.forEach(function (t) {
			var p = vy(sc0, t);
			if (!prim || prim.grid !== false) { if (horiz) o.push('<line x1="' + p + '" y1="' + pt + '" x2="' + p + '" y2="' + pb + '" stroke="' + gridC + '"/>'); else if (!prim || prim.grid) o.push('<line x1="' + pl + '" y1="' + p + '" x2="' + pr + '" y2="' + p + '" stroke="' + gridC + '"/>'); }
			if (prim && (prim.deleted || prim.noLbl)) return;
			if (horiz) o.push('<text x="' + p + '" y="' + (pb + VT.fs + 3) + '" text-anchor="middle"' + VT.a + ' fill="' + VT.fill + '">' + svgEsc(f0(t)) + "</text>");
			else if (vRot) o.push('<text transform="translate(' + (pl - 6) + "," + p + ') rotate(' + (VT.rot < 0 ? -90 : 90) + ')" text-anchor="middle"' + VT.a + ' fill="' + VT.fill + '">' + svgEsc(f0(t)) + "</text>");
			else o.push('<text x="' + (pl - 5) + '" y="' + (p + VT.fs * 0.35) + '" text-anchor="end"' + VT.a + ' fill="' + VT.fill + '">' + svgEsc(f0(t)) + "</text>");
		});
		o.push("</g>");
		if (sc1) o.push('<g data-part="ax:' + (groups[1].ax.id || "") + '">');
		if (sc1 && !groups[1].ax.deleted && !groups[1].ax.noLbl) sc1.ticks.forEach(function (t) { var p = vy(sc1, t); o.push('<text x="' + (pr + 5) + '" y="' + (p + V2.fs * 0.35) + '"' + V2.a + ' fill="' + V2.fill + '">' + svgEsc(f1(t)) + "</text>"); });
		if (sc1) o.push("</g>");
		var zeroY = vy(sc0, Math.max(sc0.lo, Math.min(sc0.hi, 0)));
		if (horiz) o.push('<line x1="' + zeroY + '" y1="' + pt + '" x2="' + zeroY + '" y2="' + pb + '" stroke="' + mute + '" stroke-width="0.8"/>');
		else o.push('<line x1="' + pl + '" y1="' + zeroY + '" x2="' + pr + '" y2="' + zeroY + '" stroke="' + mute + '" stroke-width="0.8"/>');
		var axTitle = function (t, T, id, side) {
			var y0 = H - 8, at = ' data-part="ax:' + (id || "") + '" text-anchor="middle"' + T.a + ' fill="' + T.fill + '">' + svgEsc(t) + "</text>";
			if (side) o.push('<text transform="translate(' + (left - 6) + "," + (pt + pb) / 2 + ') rotate(-90)"' + at); else o.push('<text x="' + (pl + pr) / 2 + '" y="' + (bottom + T.fs + 1 < y0 ? bottom + T.fs + 1 : y0) + '"' + at);
		};
		if (vTitle) axTitle(vTitle, VTT, prim.id, !horiz); if (cTitle) axTitle(cTitle, CTT, cAx.id, horiz);
		// category axis
		var slotW = nCat ? (horiz ? pb - pt : pr - pl) / nCat : 1;
		var catRev = !!(axisOf(plots[0], "cat") || {}).rev;
		// horizontal bars: the first category sits at the bottom, like Excel (unless the axis is reversed)
		var catPos = function (i, area) { if (horiz) return catRev ? pt + (i + 0.5) * slotW : pb - (i + 0.5) * slotW; return area ? pl + (nCat > 1 ? i * (pr - pl) / (nCat - 1) : (pr - pl) / 2) : pl + (i + 0.5) * slotW; };
		var lineMode = plots.every(function (p) { return p.type === "line" || p.type === "area"; }) && plots.some(function (p) { return p.type === "area"; });
		o.push('<g data-part="ax:' + (cAx.id || "") + '">');
		if (scatter) {
			var thin = CT.rot != null && !rotA ? Math.max(1, Math.ceil(longX * CT.cw * 1.08 / ((pr - pl) / Math.max(1, xTxt.length - 1)))) : rotA ? Math.max(1, Math.ceil(CT.fs * 1.15 / ((pr - pl) / Math.max(1, xTxt.length - 1)))) : 1;
			xsc.ticks.forEach(function (t, i) { var x = pl + (t - xsc.lo) / (xsc.hi - xsc.lo || 1) * (pr - pl); if (cAx.grid) o.push('<line x1="' + x + '" y1="' + pt + '" x2="' + x + '" y2="' + pb + '" stroke="' + gridC + '"/>'); if (!noX && i % thin === 0) xLabel(x, xTxt[i]); });
		} else {
			var need = horiz ? CT.fs * 2.2 : rotA ? CT.fs * 1.3 : CT.rot != null ? Math.min(longX * CT.cw * 1.08, (pr - pl) / 3) : CT.fs * 2.2;
			var every = cAx.skip || Math.max(1, Math.ceil(nCat / Math.max(1, Math.floor((horiz ? pb - pt : pr - pl) / need))));
			if (cAx.grid) for (var gi0 = 0; gi0 <= nCat; gi0 += every) { var gp = horiz ? pb - gi0 * slotW : pl + gi0 * slotW; o.push(horiz ? '<line x1="' + pl + '" y1="' + gp + '" x2="' + pr + '" y2="' + gp + '" stroke="' + gridC + '"/>' : '<line x1="' + gp + '" y1="' + pt + '" x2="' + gp + '" y2="' + pb + '" stroke="' + gridC + '"/>'); }
			if (!noX) for (var ci = 0; ci < nCat; ci += every) {
				var lab = cats[ci] != null ? cats[ci] : String(ci + 1), cp = catPos(ci, lineMode);
				if (horiz) o.push('<text x="' + (pl - 5) + '" y="' + (cp + CT.fs * 0.35) + '" text-anchor="end"' + CT.a + ' fill="' + CT.fill + '">' + svgEsc(clipText(lab, Math.floor(catLabelW / CT.cw))) + "</text>");
				else xLabel(cp, lab, slotW * every);
			}
		}
		o.push("</g>");
		// series
		groups.forEach(function (g, gi) {
			var sc = gi ? sc1 : sc0; if (!sc) return;
			var barPlots = g.plots.filter(function (p) { return p.type === "bar"; });
			barPlots.forEach(function (p) {
				var stacked = p.grouping === "stacked" || p.grouping === "percentStacked", ns = p.series.length, inner = slotW / (1 + p.gap / 100);
				var bw = stacked ? inner : inner / Math.max(1, ns - (ns - 1) * Math.max(0, p.overlap) / 100), posS = [], negS = [];
				p.series.forEach(function (s, si) {
					for (var i = 0; i < s.values.length; i++) {
						var v = s.values[i]; if (!isNum(v)) continue;
						var tot = 0; if (p.grouping === "percentStacked") p.series.forEach(function (x) { if (isNum(x.values[i])) tot += Math.abs(x.values[i]); });
						var vv = p.grouping === "percentStacked" ? (tot ? v / tot * 100 : 0) : v, b0 = 0;
						if (stacked) { if (vv >= 0) { b0 = posS[i] || 0; posS[i] = b0 + vv; } else { b0 = negS[i] || 0; negS[i] = b0 + vv; } }
						var c0 = (horiz ? pt : pl) + i * slotW + (slotW - inner) / 2 + (stacked ? 0 : si * bw * (1 - Math.max(0, p.overlap) / 100));
						var a = vy(sc, Math.max(sc.lo, Math.min(sc.hi, b0))), b = vy(sc, Math.max(sc.lo, Math.min(sc.hi, b0 + vv)));
						var col = s.ptColors && s.ptColors[i] || s.color;
						if (horiz) o.push('<rect data-part="ser:' + s.idx + '" x="' + Math.min(a, b) + '" y="' + (horiz && !catRev ? (pb - (c0 - pt) - bw) : c0) + '" width="' + Math.max(0.5, Math.abs(b - a)) + '" height="' + Math.max(0.5, bw - 0.6) + '" fill="#' + col + '"><title>' + svgEsc(s.name + ": " + (cats[i] != null ? cats[i] + ", " : "") + fmt(v, s.fmt)) + "</title></rect>");
						else o.push('<rect data-part="ser:' + s.idx + '" x="' + c0 + '" y="' + Math.min(a, b) + '" width="' + Math.max(0.5, bw - 0.6) + '" height="' + Math.max(0.5, Math.abs(b - a)) + '" fill="#' + col + '"><title>' + svgEsc(s.name + ": " + (cats[i] != null ? cats[i] + ", " : "") + fmt(v, s.fmt)) + "</title></rect>");
						if ((s.labels || p.labels) && (s.labels || p.labels).val) { var lx = horiz ? Math.max(a, b) + 3 : c0 + bw / 2, ly = horiz ? ((catRev ? c0 + bw / 2 : pb - (c0 - pt) - bw / 2) + fs * 0.35) : Math.min(a, b) - 3; o.push('<text x="' + lx + '" y="' + ly + '"' + (horiz ? "" : ' text-anchor="middle"') + ' fill="' + ink + '" font-size="' + (fs - 1) + '">' + svgEsc(fmt(v, s.fmt)) + "</text>"); }
					}
				});
			});
			g.plots.filter(function (p) { return p.type === "area"; }).forEach(function (p) {
				var stacked = p.grouping !== "standard", acc = [];
				p.series.forEach(function (s) {
					var top2 = [], bot = [];
					for (var i = 0; i < nCat; i++) {
						var v = isNum(s.values[i]) ? s.values[i] : 0, tot = 0;
						if (p.grouping === "percentStacked") p.series.forEach(function (x) { if (isNum(x.values[i])) tot += Math.abs(x.values[i]); });
						var vv = p.grouping === "percentStacked" ? (tot ? v / tot * 100 : 0) : v, b0 = stacked ? (acc[i] || 0) : 0;
						if (stacked) acc[i] = b0 + vv;
						var x = catPos(i, true);
						top2.push(x + "," + vy(sc, b0 + vv)); bot.unshift(x + "," + vy(sc, b0));
					}
					o.push('<polygon data-part="ser:' + s.idx + '" points="' + top2.concat(bot).join(" ") + '" fill="#' + s.color + '" fill-opacity="' + (stacked ? 0.9 : 0.6) + '" stroke="#' + s.color + '"><title>' + svgEsc(s.name) + "</title></polygon>");
				});
			});
			g.plots.filter(function (p) { return p.type === "line" || p.type === "scatter"; }).forEach(function (p) {
				var stacked = p.grouping === "stacked" || p.grouping === "percentStacked", acc = [];
				p.series.forEach(function (s) {
					var pts = [], noLine = s.noLine || p.style === "marker" || p.style === "lineMarker" && s.noLine;
					for (var i = 0; i < s.values.length; i++) {
						var v = s.values[i]; if (!isNum(v)) { pts.push(null); continue; }
						var vv = v; if (stacked) { vv = (acc[i] || 0) + v; acc[i] = vv; }
						var x = scatter ? pl + ((isNum(s.xs && s.xs[i]) ? s.xs[i] : i + 1) - xsc.lo) / (xsc.hi - xsc.lo || 1) * (pr - pl) : catPos(i, lineMode);
						pts.push([x, vy(sc, vv), v, i]);
					}
					if (!noLine) {
						var segs = [], cur = [];
						pts.forEach(function (q) { if (q) cur.push(q[0].toFixed(1) + "," + q[1].toFixed(1)); else { if (cur.length) segs.push(cur); cur = []; } });
						if (cur.length) segs.push(cur);
						var dsh = s.dash ? ' stroke-dasharray="' + (/dot/i.test(s.dash) && !/dash/i.test(s.dash) ? "1.5,3" : /long/i.test(s.dash) ? "9,4" : "5,4") + '"' : "";
						segs.forEach(function (sg) { o.push('<' + (s.smooth && sg.length > 2 && sg.length < 3000 ? 'path d="' + smoothPath(sg) : 'polyline points="' + sg.join(" ")) + '" data-part="ser:' + s.idx + '" fill="none" stroke="#' + s.color + '" stroke-width="' + (s.lw || 2.2) + '"' + dsh + ' stroke-linejoin="round" stroke-linecap="round" clip-path="url(#' + clipId + ')"/>'); });
					}
					var mk = s.marker && s.marker !== "none" || (scatter && s.marker !== "none") || noLine;
					if (mk && pts.length < 400) pts.forEach(function (q) { if (q) o.push('<circle clip-path="url(#' + clipId + ')" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + Math.max(2.5, fs * 0.28) + '" fill="#' + (s.markerFill || s.color) + '"><title>' + svgEsc(s.name + ": " + (scatter ? fmtShort(s.xs && s.xs[q[3]]) + ", " : cats[q[3]] != null ? cats[q[3]] + ", " : "") + fmt(q[2], s.fmt)) + "</title></circle>"); });
					else if (pts.length < 400) pts.forEach(function (q) { if (q) o.push('<circle clip-path="url(#' + clipId + ')" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="5" fill="transparent"><title>' + svgEsc(s.name + ": " + (cats[q[3]] != null ? cats[q[3]] + ", " : "") + fmt(q[2], s.fmt)) + "</title></circle>"); });
					if ((s.labels || p.labels) && (s.labels || p.labels).val) pts.forEach(function (q) { if (q) o.push('<text x="' + q[0] + '" y="' + (q[1] - 6) + '" text-anchor="middle" fill="' + ink + '" font-size="' + (fs - 1) + '">' + svgEsc(fmt(q[2], s.fmt)) + "</text>"); });
				});
			});
		});
		o.push("</svg>");
		return o.join("");
	}
	function smoothPath(sg) {
		var p = sg.map(function (q) { return q.split(",").map(Number); }), d = "M" + sg[0];
		for (var i = 0; i < p.length - 1; i++) { var a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c; d += "C" + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(function (v) { return v.toFixed(1); }).join(" "); }
		return d;
	}
	// T = a text style from chartSvg's tx() (or a colour string, from older callers)
	function legendItem(x, y, it, fs, T, maxCh) {
		var ta = typeof T === "string" ? ' fill="' + T + '"' : T.a + ' fill="' + T.fill + '"', dsh = it.dash ? ' stroke-dasharray="' + (/dot/i.test(it.dash) && !/dash/i.test(it.dash) ? "1.5,2.5" : "4,3") + '"' : "";
		var sw = it.line ? '<line x1="' + x + '" y1="' + (y + fs * 0.5) + '" x2="' + (x + 18) + '" y2="' + (y + fs * 0.5) + '" stroke="#' + it.color + '" stroke-width="2.5"' + dsh + "/>" : '<rect x="' + x + '" y="' + (y + 1) + '" width="12" height="' + (fs - 2) + '" fill="#' + it.color + '"/>';
		return sw + '<text x="' + (x + 23) + '" y="' + (y + fs * 0.85) + '"' + ta + ">" + svgEsc(clipText(it.name, maxCh)) + "</text>";
	}
	function pieSvg(p, l, t, r, b, ink, fs, fmt, bg) {
		var s = p.series[0], vals = s.values.map(function (v) { return isNum(v) && v > 0 ? v : 0; }), tot = vals.reduce(function (a, v) { return a + v; }, 0);
		var cx = (l + r) / 2, cy = (t + b) / 2, R = Math.max(5, Math.min(r - l, b - t) / 2 - 6), hole = p.type === "doughnut" ? R * Math.max(10, p.hole || 50) / 100 : 0, o = [];
		if (!tot) return '<text x="' + cx + '" y="' + cy + '" text-anchor="middle" fill="' + ink + '">(no data)</text>';
		var a = (p.firstAngle || 0) / 180 * Math.PI - Math.PI / 2, lab = s.labels || p.labels;
		vals.forEach(function (v, i) {
			if (!v) return;
			var a2 = a + v / tot * Math.PI * 2, large = a2 - a > Math.PI ? 1 : 0, col = s.ptColors[i];
			var P = function (ang, rad) { return (cx + Math.cos(ang) * rad).toFixed(2) + "," + (cy + Math.sin(ang) * rad).toFixed(2); };
			var d = v === tot ? "M" + P(a, R) + " A" + R + "," + R + " 0 1 1 " + P(a + Math.PI * 1.999, R) + "Z" : "M" + (hole ? P(a, hole) : cx + "," + cy) + " L" + P(a, R) + " A" + R + "," + R + " 0 " + large + " 1 " + P(a2, R) + (hole ? " L" + P(a2, hole) + " A" + hole + "," + hole + " 0 " + large + " 0 " + P(a, hole) : "") + "Z";
			o.push('<path d="' + d + '" fill="#' + col + '" stroke="' + (bg === "none" ? "#fff" : bg) + '" stroke-width="1"><title>' + svgEsc((s.cats[i] != null ? s.cats[i] + ": " : "") + fmt(s.values[i], s.fmt) + " (" + Math.round(v / tot * 1000) / 10 + "%)") + "</title></path>");
			if (lab && (lab.val || lab.pct || lab.cat) && v / tot > 0.03) {
				var m = (a + a2) / 2, rr = hole ? (R + hole) / 2 : R * 0.65, txt = [lab.cat ? s.cats[i] : null, lab.val ? fmt(s.values[i], s.fmt) : null, lab.pct ? Math.round(v / tot * 100) + "%" : null].filter(function (x) { return x != null; }).join("; ");
				o.push('<text x="' + (cx + Math.cos(m) * rr).toFixed(1) + '" y="' + (cy + Math.sin(m) * rr + fs * 0.35).toFixed(1) + '" text-anchor="middle" fill="' + (luminance(col) < 0.3 ? "#fff" : "#111") + '" font-size="' + (fs - 1) + '">' + svgEsc(txt) + "</text>");
			}
			a = a2;
		});
		return o.join("");
	}
	function radarSvg(p, l, t, r, b, ink, mute, gridC, fs, fmt) {
		var cx = (l + r) / 2, cy = (t + b) / 2 + 4, R = Math.max(5, Math.min(r - l, b - t) / 2 - fs * 1.6), o = [], n = 0, hi = 0;
		p.series.forEach(function (s) { n = Math.max(n, s.values.length); s.values.forEach(function (v) { if (isNum(v)) hi = Math.max(hi, v); }); });
		if (n < 3) return "";
		var sc = nice(0, hi || 1, 4), P = function (i, v) { var ang = -Math.PI / 2 + i / n * Math.PI * 2, rad = (v - sc.lo) / (sc.hi - sc.lo) * R; return [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad]; };
		sc.ticks.forEach(function (tk) { var pts = []; for (var i = 0; i < n; i++) pts.push(P(i, tk).map(function (x) { return x.toFixed(1); }).join(",")); o.push('<polygon points="' + pts.join(" ") + '" fill="none" stroke="' + gridC + '"/>'); });
		var cats = p.series[0].cats || [];
		for (var i = 0; i < n; i++) { var e = P(i, sc.hi), q = P(i, sc.hi * 1.12); o.push('<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0] + '" y2="' + e[1] + '" stroke="' + gridC + '"/><text x="' + q[0] + '" y="' + (q[1] + fs * 0.35) + '" text-anchor="middle" fill="' + mute + '">' + svgEsc(clipText(cats[i] != null ? cats[i] : i + 1, 14)) + "</text>"); }
		p.series.forEach(function (s) { var pts = []; for (var i = 0; i < n; i++) pts.push(P(i, isNum(s.values[i]) ? s.values[i] : 0).map(function (x) { return x.toFixed(1); }).join(",")); o.push('<polygon points="' + pts.join(" ") + '" fill="' + (p.style === "filled" ? "#" + s.color : "none") + '" fill-opacity="0.35" stroke="#' + s.color + '" stroke-width="2"><title>' + svgEsc(s.name) + "</title></polygon>"); });
		return o.join("");
	}

	/* ---------- saving: graft the original parts onto SheetJS's output ---------- */
	// pl: where the sheet was left {tr, tc (first row / column showing), ar, ac (the cell), g (the selected cells) | null}; null = the top
	function selXml(pl, pane) {
		var a = colName(pl.ac) + (pl.ar + 1), g = pl.g, sq = g && (g.s.r !== g.e.r || g.s.c !== g.e.c) ? colName(g.s.c) + (g.s.r + 1) + ":" + colName(g.e.c) + (g.e.r + 1) : a;
		return "<selection" + (pane ? ' pane="' + pane + '"' : "") + ' activeCell="' + a + '" sqref="' + sq + '"/>';
	}
	function paneXml(fr, pl) {
		if (!fr || (!fr.r && !fr.c)) return "";
		if (!pl) pl = { tr: fr.r, tc: fr.c, ar: fr.r, ac: fr.c };
		var tl = colName(Math.max(fr.c, pl.tc | 0)) + (Math.max(fr.r, pl.tr | 0) + 1), low = fr.r && pl.ar >= fr.r, right = fr.c && pl.ac >= fr.c;
		var ap = low ? (right ? "bottomRight" : "bottomLeft") : right ? "topRight" : "topLeft";
		return '<pane' + (fr.c ? ' xSplit="' + fr.c + '"' : "") + (fr.r ? ' ySplit="' + fr.r + '"' : "") + ' topLeftCell="' + tl + '" activePane="' + ap + '" state="frozen"/>' + selXml(pl, ap);
	}
	function sheetViewsXml(fr, view, selected, pl) {
		var a = ' workbookViewId="0"' + (selected ? ' tabSelected="1"' : "") + (view && view.showGridLines === false ? ' showGridLines="0"' : "") + (view && view.rtl ? ' rightToLeft="1"' : "") + (view && view.zoom && view.zoom !== 100 ? ' zoomScale="' + view.zoom + '"' : "");
		var p = paneXml(fr, pl);
		if (!p && pl && (pl.tr || pl.tc)) a += ' topLeftCell="' + colName(pl.tc) + (pl.tr + 1) + '"';
		if (!p && pl && (pl.ar || pl.ac || pl.g)) p = selXml(pl, "");
		return "<sheetViews><sheetView" + a + (p ? ">" + p + "</sheetView>" : "/>") + "</sheetViews>";
	}
	// the place a sheet written that way opens at (to know later whether the file was moved on by another program)
	function placeKey(fr, pl) { var x = parseSheet("<worksheet>" + sheetViewsXml(fr, null, false, pl) + "<sheetData/></worksheet>").place; return x ? [x.tr, x.tc, x.ar, x.ac].join(",") : ""; }
	// add empty formatted cells ([r, c, s] triples, SheetJS does not write cells without a value) and rows that must exist
	// (rowAttrs: {r: ' hidden="1"'}) into a sheet's <sheetData>, keeping rows and cells in order
	function addStubCells(s, stubs, rowAttrs) {
		rowAttrs = rowAttrs || {};
		if (!stubs.length && !Object.keys(rowAttrs).length) return s;
		var by = {}; stubs.forEach(function (t) { (by[t[0]] || (by[t[0]] = [])).push(t); });
		Object.keys(rowAttrs).forEach(function (r) { if (!by[r]) by[r] = []; });
		var i0 = s.indexOf("<sheetData"), e0 = s.indexOf(">", i0);
		if (i0 < 0) return s;
		var self = s[e0 - 1] === "/", i1 = self ? e0 + 1 : s.indexOf("</sheetData>");
		var body = self ? "" : s.slice(e0 + 1, i1), out = [], rowRe = /<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, m, last = 0;
		var keys = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }), ki = 0;
		var cellXml = function (t) { return '<c r="' + colName(t[1]) + (t[0] + 1) + '" s="' + t[2] + '"/>'; };
		var newRow = function (r) { var list = by[r].slice().sort(function (a, b) { return a[1] - b[1]; }); return '<row r="' + (r + 1) + '"' + (rowAttrs[r] || "") + (list.length ? ">" + list.map(cellXml).join("") + "</row>" : "/>"); };
		while ((m = rowRe.exec(body))) {
			out.push(body.slice(last, m.index)); last = rowRe.lastIndex;
			var rn = /\br="(\d+)"/.exec(m[1]), r = rn ? +rn[1] - 1 : -1;
			while (ki < keys.length && keys[ki] < r) out.push(newRow(keys[ki++]));
			if (ki < keys.length && keys[ki] === r) {
				ki++;
				var attrs = m[1].replace(/\/$/, ""); if (rowAttrs[r] && !/\bhidden=/.test(attrs)) attrs += rowAttrs[r];
				var list = by[r].slice().sort(function (a, b) { return a[1] - b[1]; }), inner = m[3] || "", cells = [], cre = /<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, cm, have = {};
				while ((cm = cre.exec(inner))) { var cr = /\br="([A-Z]+)\d+"/.exec(cm[0]), cc = cr ? colIndex(cr[1]) : cells.length; have[cc] = 1; cells.push([cc, cm[0]]); }
				list.forEach(function (t) { if (!have[t[1]]) cells.push([t[1], cellXml(t)]); });
				cells.sort(function (a, b) { return a[0] - b[0]; });
				out.push("<row" + attrs + ">" + cells.map(function (x) { return x[1]; }).join("") + "</row>");
			} else out.push(m[0]);
		}
		out.push(body.slice(last));
		while (ki < keys.length) out.push(newRow(keys[ki++]));
		return s.slice(0, i0) + "<sheetData>" + out.join("") + "</sheetData>" + s.slice(self ? e0 + 1 : i1 + 12);
	}
	function insertBefore(s, tags, frag) {
		var best = -1;
		tags.forEach(function (t) { var i = s.indexOf("<" + t); if (i >= 0 && (best < 0 || i < best)) best = i; });
		if (best < 0) best = s.lastIndexOf("</worksheet>");
		return s.slice(0, best) + frag + s.slice(best);
	}
	var AFTER_CF = ["dataValidations", "hyperlinks", "printOptions", "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks", "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing", "legacyDrawing", "legacyDrawingHF", "picture", "oleObjects", "controls", "webPublishItems", "tableParts", "extLst"];
	var AFTER_DRAWING = ["legacyDrawing", "legacyDrawingHF", "picture", "oleObjects", "controls", "webPublishItems", "tableParts", "extLst"];
	// styles.xml with extra cellXfs appended (clones of existing xfs with another number format)
	function stylesWithXfs(raw, extra) {
		if (!extra.length) return raw;
		var fmts = [], xfs = [];
		extra.forEach(function (e) { if (e.newFmt) fmts.push('<numFmt numFmtId="' + e.fmtId + '" formatCode="' + escX(e.code) + '"/>'); xfs.push(e.xml); });
		var s = raw;
		if (fmts.length) {
			// replacements are functions: a format code such as "$"#,##0.00 is written &quot;$&quot;, and "$&" in a replacement string means "the matched text"
			var add = fmts.join("");
			if (/<numFmts\b[^>]*\/>/.test(s)) s = s.replace(/<numFmts\b[^>]*\/>/, function () { return "<numFmts>" + add + "</numFmts>"; });
			else if (/<numFmts\b/.test(s)) s = s.replace(/<\/numFmts>/, function () { return add + "</numFmts>"; });
			else s = s.replace(/(<styleSheet\b[^>]*>)/, function (m) { return m + "<numFmts>" + add + "</numFmts>"; });
			s = s.replace(/<numFmts\b[^>]*>([\s\S]*?)<\/numFmts>/, function (m, inner) { var n = (inner.match(/<numFmt\b/g) || []).length; return "<numFmts count=\"" + n + "\">" + inner + "</numFmts>"; });
		}
		s = s.replace(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/, function (m, inner) { var n = (inner.match(/<xf\b/g) || []).length + xfs.length; return '<cellXfs count="' + n + '">' + inner + xfs.join("") + "</cellXfs>"; });
		return s;
	}
	// append fonts / fills / borders / dxfs (XML strings) to styles.xml: more = {fonts: [], fills: [], borders: [], dxfs: []}
	function stylesAdd(raw, more) {
		if (!more) return raw;
		var s = raw;
		[["fonts", "font"], ["fills", "fill"], ["borders", "border"], ["dxfs", "dxf"]].forEach(function (p) {
			var list = more[p[0]]; if (!list || !list.length) return;
			var re = new RegExp("<" + p[0] + "\\b[^>]*?(?:/>|>([\\s\\S]*?)</" + p[0] + ">)");
			if (re.test(s)) s = s.replace(re, function (m, inner) { inner = (inner || "") + list.join(""); return "<" + p[0] + ' count="' + (inner.match(new RegExp("<" + p[1] + "\\b", "g")) || []).length + '">' + inner + "</" + p[0] + ">"; });
			else {
				var after = { fonts: /<\/numFmts>|(<styleSheet\b[^>]*>)/, fills: /<\/fonts>/, borders: /<\/fills>/, dxfs: /<\/cellStyles>|<\/cellXfs>/ }[p[0]];
				s = s.replace(after, function (m) { return m + "<" + p[0] + ' count="' + list.length + '">' + list.join("") + "</" + p[0] + ">"; });
			}
		});
		return s;
	}
	function countOf(raw, tag) { var m = new RegExp("<" + tag + "s\\b[^>]*?(?:/>|>([\\s\\S]*?)</" + tag + "s>)").exec(raw || ""); return m && m[1] ? (m[1].match(new RegExp("<" + tag + "\\b", "g")) || []).length : 0; }
	function rawList(raw, tag) { var m = new RegExp("<" + tag + "s\\b[^>]*>([\\s\\S]*?)</" + tag + "s>").exec(raw || ""); if (!m) return []; return m[1].match(new RegExp("<" + tag + "\\b[^>]*/>|<" + tag + "\\b[^>]*>[\\s\\S]*?</" + tag + ">", "g")) || []; }
	function rawXfs(raw) { var m = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(raw || ""); if (!m) return []; return m[1].match(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g) || []; }
	function maxFmtId(raw) { var mx = 163, re = /numFmtId="(\d+)"/g, m; while ((m = re.exec(raw || ""))) mx = Math.max(mx, +m[1]); return mx; }
	function ctAdd(ct, part, type) {
		if (ct.indexOf('PartName="/' + part + '"') >= 0) return ct;
		return ct.replace("</Types>", '<Override PartName="/' + part + '" ContentType="' + type + '"/></Types>');
	}
	function ctDefault(ct, ext, type) {
		if (new RegExp('Extension="' + ext + '"', "i").test(ct)) return ct;
		return ct.replace(/(<Types\b[^>]*>)/, '$1<Default Extension="' + ext + '" ContentType="' + type + '"/>');
	}
	function ctTypeOf(origCt, part) {
		var m = new RegExp('<Override[^>]*PartName="/' + part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"[^>]*ContentType="([^"]+)"', "i").exec(origCt) || new RegExp('<Override[^>]*ContentType="([^"]+)"[^>]*PartName="/' + part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"', "i").exec(origCt);
		return m ? m[1] : null;
	}
	// table column names: XML-escaped, control characters as _xHHHH_ (how Excel writes them)
	function unescName(nm) { return unesc(nm).replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
	function escName(n) { return escX(String(n).replace(/\r\n?/g, "\n").replace(/_x[0-9A-Fa-f]{4}_/g, function (m) { return "_x005F" + m.slice(1); }).replace(/[\x00-\x1f]/g, function (ch) { var h = ch.charCodeAt(0).toString(16).toUpperCase(); return "_x" + "0000".slice(h.length) + h + "_"; })); }
	function colNameEq(a, b) { var f = function (x) { return String(x).replace(/\r\n?/g, "\n"); }; return f(a) === f(b); }
	var REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
	var CT_PT = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml", CT_PC = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml", CT_PR = "application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheRecords+xml";
	function relsXml(list) { return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(function (r) { return '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + r.target + '"/>'; }).join("") + "</Relationships>"; }
	function relRel(from, to) {
		var a = dirOf(from).split("/").filter(Boolean), b = to.split("/");
		var i = 0; while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
		var up = []; for (var k = i; k < a.length; k++) up.push("..");
		return up.concat(b.slice(i)).join("/");
	}
	/* outU8: what SheetJS wrote (any compression). model: readPackage of the original (or null). info: {sheets: [{model (original sheet
	   model or null), freeze {r, c} | null, cells: Map "r:c" -> s index for the output}], extraXfs, structOk (rows / columns / sheets
	   unchanged since opening, so tables, charts and conditional formatting still point at the right cells), tableHeaders: {part: [names]}} */
	/* a chart part with the Format chart choices written in (any may be missing):
	   f = {legB, legSz, axB, axSz (all axes), legPos: t|b|l|r|none, title ("" = none), titleB, titleSz, bg ("RRGGBB" | "none"), gap (bars, %),
	        ax: {<axis id>: {rot, b, sz, title, titleSz, titleB, min, max, unit, skip (null = automatic), hide, grid, rev, fmt}},
	        ser: {<series idx>: {color, lw, dash, line (false = markers only), marker, labels, smooth}}}
	   What the page draws is the patched part read again, so the picture and the file can't differ. */
	function patchChartXml(x, f) {
		var has = function (o, k) { return o && Object.prototype.hasOwnProperty.call(o, k); };
		if (!f || !Object.keys(f).length) return x;
		// some programs (openpyxl) write the chart's own tags without "c:": the same thing in the usual spelling
		if (/<chartSpace\b/.test(x)) x = x.replace(/<(\/?)([A-Za-z]\w*)(?=[\s/>])/g, "<$1c:$2").replace(/(<c:chartSpace\b[^>]*?)\sxmlns="([^"]*)"/, function (m, a, ns) { return a + (/\sxmlns:c="/.test(m) ? "" : ' xmlns:c="' + ns + '"'); });
		var ATTR = "[^>]*?";
		// <c:tag .../> or <c:tag ...>...</c:tag>
		var el = function (tag) { return new RegExp("<c:" + tag + "(?:\\s" + ATTR + ")?(?:/>|>[\\s\\S]*?</c:" + tag + ">)"); };
		// put xml in front of the first of these tags that is there (the order Excel asks for)
		var before = function (blk, xml, tags) { for (var i = 0; i < tags.length; i++) { var k = blk.search(new RegExp("<c:" + tags[i] + "[\\s/>]")); if (k >= 0) return blk.slice(0, k) + xml + blk.slice(k); } return blk.replace(/<\/c:\w+>$/, function (m) { return xml + m; }); };
		var setDef = function (tag, st) {
			if (st.sz) tag = tag.replace(/\ssz="[^"]*"/, ""); if (st.b != null) tag = tag.replace(/\sb="[^"]*"/, "");
			return tag.replace(/^<a:defRPr/, "<a:defRPr" + (st.sz ? ' sz="' + Math.round(st.sz * 100) + '"' : "") + (st.b != null ? ' b="' + (st.b ? 1 : 0) + '"' : ""));
		};
		var rotBody = function (tp, rot) {
			return tp.replace(/<a:bodyPr\b([^>]*?)(\/?)>/, function (m, a, z) { a = a.replace(/\s(?:rot|vert)="[^"]*"/g, ""); return "<a:bodyPr" + a + (rot == null ? ' rot="-60000000" vert="horz"' : ' rot="' + Math.round(rot * 60000) + '" vert="horz"') + z + ">"; });
		};
		// text style of an axis or the legend: st = {b, sz, rot (null = automatic)}
		var rpr = function (blk, st) {
			if (st.b == null && !st.sz && !has(st, "rot")) return blk;
			// an axis title may hold a txPr of its own: only the axis' own one counts
			var ti = el("title").exec(blk), cut = ti ? ti.index + ti[0].length : 0, head = blk.slice(0, cut), rest = blk.slice(cut);
			if (/<c:txPr>/.test(rest)) return head + rest.replace(/<c:txPr>[\s\S]*?<\/c:txPr>/, function (tp) {
				if (has(st, "rot")) tp = rotBody(tp, st.rot); if (st.b == null && !st.sz) return tp;
				if (/<a:defRPr\b/.test(tp)) return tp.replace(/<a:defRPr\b[^>]*?\/?>/, function (m) { return setDef(m, st); });
				if (/<a:pPr\b[^>]*\/>/.test(tp)) return tp.replace(/<a:pPr\b([^>]*)\/>/, function (m, a) { return "<a:pPr" + a + ">" + setDef("<a:defRPr/>", st) + "</a:pPr>"; });
				return tp.replace(/<a:p>/, "<a:p><a:pPr>" + setDef("<a:defRPr/>", st) + "</a:pPr>");
			});
			var tp2 = "<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>" + setDef("<a:defRPr/>", st) + '</a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>'; if (has(st, "rot")) tp2 = rotBody(tp2, st.rot);
			if (/<c:crossAx\b/.test(rest)) return head + rest.replace(/<c:crossAx\b/, tp2 + "<c:crossAx");
			return head + rest.replace(/(<c:extLst>[\s\S]*)?<\/c:legend>$/, function (m, ext) { return tp2 + (ext || "") + "</c:legend>"; });
		};
		// a title element; the colour of the old one is kept
		var titleXml = function (text, st, old, side) {
			var col = old && /<a:solidFill>[\s\S]*?<\/a:solidFill>/.exec(old), at = (st.sz ? ' sz="' + Math.round(st.sz * 100) + '"' : "") + ' b="' + (st.b ? 1 : 0) + '"', in2 = col ? ">" + col[0] + "</a:" : "";
			var body = side ? '<a:bodyPr rot="-5400000" vert="horz"/>' : "<a:bodyPr/>";
			return "<c:title><c:tx><c:rich>" + body + "<a:lstStyle/>" + String(text).split("\n").map(function (l) { return "<a:p><a:pPr>" + (in2 ? "<a:defRPr" + at + in2 + "defRPr>" : "<a:defRPr" + at + "/>") + "</a:pPr><a:r>" + (in2 ? '<a:rPr lang="en-US"' + at + in2 + "rPr>" : '<a:rPr lang="en-US"' + at + "/>") + "<a:t>" + escX(l) + "</a:t></a:r></a:p>"; }).join("") + '</c:rich></c:tx><c:overlay val="0"/></c:title>';
		};
		if (f.legPos === "none") x = x.replace(/<c:legend>[\s\S]*?<\/c:legend>/, "");
		else {
			if (f.legPos && !/<c:legend>/.test(x)) x = x.replace(/<c:plotVisOnly\b/, '<c:legend><c:legendPos val="' + f.legPos + '"/><c:overlay val="0"/></c:legend><c:plotVisOnly');
			x = x.replace(/<c:legend>[\s\S]*?<\/c:legend>/, function (blk) {
				if (f.legPos) blk = blk.replace(/<c:legendPos val="[^"]*"\/>/, '<c:legendPos val="' + f.legPos + '"/>').replace(/<c:layout>[\s\S]*?<\/c:layout>|<c:layout\/>/, "");
				return rpr(blk, { b: f.legB, sz: f.legSz });
			});
		}
		if (f.title != null) x = x.replace(/(<c:chart>)(<c:title>[\s\S]*?<\/c:title>)?((?:<c:autoTitleDeleted\b[^>]*\/>)?)/, function (m, a, old) { return a + (f.title ? titleXml(f.title, { b: f.titleB, sz: f.titleSz || 14 }, old) : "") + '<c:autoTitleDeleted val="' + (f.title ? 0 : 1) + '"/>'; });
		if (f.bg) x = x.replace(/(<\/c:chart>)(<c:spPr>[\s\S]*?<\/c:spPr>|<c:spPr\/>)?/, function (m, a, sp) {
			var fill = f.bg === "none" ? "<a:noFill/>" : '<a:solidFill><a:srgbClr val="' + f.bg + '"/></a:solidFill>', ln = sp && /<a:ln\b[\s\S]*<\/a:ln>|<a:ln\b[^>]*\/>/.exec(sp); return a + "<c:spPr>" + fill + (ln ? ln[0] : "") + "</c:spPr>";
		});
		if (f.gap != null) x = x.replace(/<c:gapWidth val="[^"]*"\/>/g, '<c:gapWidth val="' + Math.round(f.gap) + '"/>');
		var hbar = /<c:barDir val="bar"/.test(x), xy = /<c:(?:scatter|bubble)Chart>/.test(x);   // some programs write axPos="l" for the axis at the bottom
		x = x.replace(/<c:(catAx|valAx|dateAx|serAx)>[\s\S]*?<\/c:\1>/g, function (blk, kind) {
			var id = (/<c:axId val="([^"]*)"/.exec(blk) || [])[1], q = f.ax && f.ax[id] || {}, st = { b: q.b != null ? q.b : f.axB, sz: q.sz || f.axSz }, num = kind === "valAx"; if (has(q, "rot")) st.rot = q.rot;
			var side = xy ? /<c:axPos val="[lr]"/.test(blk) : num ? !hbar : hbar, AFTER = ["numFmt", "majorTickMark", "minorTickMark", "tickLblPos", "txPr", "crossAx"];
			if (has(q, "min") || has(q, "max") || has(q, "rev")) blk = blk.replace(el("scaling"), function (sc) {
				var get = function (t) { var m = new RegExp("<c:" + t + ' val="([^"]*)"').exec(sc); return m ? m[1] : null; }, lg = get("logBase"), or = has(q, "rev") ? (q.rev ? "maxMin" : "minMax") : get("orientation") || "minMax", mx = has(q, "max") ? q.max : get("max"), mn = has(q, "min") ? q.min : get("min");
				return "<c:scaling>" + (lg ? '<c:logBase val="' + lg + '"/>' : "") + '<c:orientation val="' + or + '"/>' + (mx != null ? '<c:max val="' + mx + '"/>' : "") + (mn != null ? '<c:min val="' + mn + '"/>' : "") + "</c:scaling>";
			});
			if (has(q, "hide")) { var dl = '<c:delete val="' + (q.hide ? 1 : 0) + '"/>'; blk = el("delete").test(blk) ? blk.replace(el("delete"), dl) : before(blk, dl, ["axPos"]); }
			if (has(q, "title") || q.titleSz || q.titleB != null) {
				var old = el("title").exec(blk); blk = blk.replace(el("title"), "");
				if (q.title) blk = before(blk, titleXml(q.title, { b: q.titleB, sz: q.titleSz || 10 }, old && old[0], side), AFTER);
			}
			if (has(q, "grid")) { blk = blk.replace(el("majorGridlines"), ""); if (q.grid) blk = blk.replace(/<c:axPos\b[^>]*\/>/, function (m) { return m + "<c:majorGridlines/>"; }); }
			if (q.fmt != null) { blk = blk.replace(el("numFmt"), ""); blk = before(blk, '<c:numFmt formatCode="' + escX(q.fmt || "General") + '" sourceLinked="' + (q.fmt ? 0 : 1) + '"/>', AFTER.slice(1)); }
			if (has(q, "unit") && kind !== "catAx") { blk = blk.replace(el("majorUnit"), ""); if (q.unit > 0) blk = before(blk, '<c:majorUnit val="' + q.unit + '"/>', num ? ["minorUnit", "dispUnits", "extLst"] : ["majorTimeUnit", "minorUnit", "minorTimeUnit", "extLst"]); }
			if (has(q, "skip") && kind === "catAx") { blk = blk.replace(el("tickLblSkip"), ""); if (q.skip > 0) blk = before(blk, '<c:tickLblSkip val="' + Math.round(q.skip) + '"/>', ["tickMarkSkip", "noMultiLvlLbl", "extLst"]); }
			return rpr(blk, st);
		});
		if (f.ser) x = x.replace(/<c:(barChart|lineChart|areaChart|scatterChart|pieChart|doughnutChart|radarChart|bubbleChart|bar3DChart|line3DChart|area3DChart|pie3DChart)>[\s\S]*?<\/c:\1>/g, function (plot, kind) {
			var lineish = /line|scatter|radar/i.test(kind);
			return plot.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, function (blk) {
				var q = f.ser[(/<c:idx val="(\d+)"/.exec(blk) || [])[1]]; if (!q) return blk;
				var LATE = ["dPt", "dLbls", "trendline", "errBars", "cat", "xVal", "val", "yVal", "smooth", "extLst"];
				var hd = /<c:order\b[^>]*\/>(?:<c:tx>[\s\S]*?<\/c:tx>)?/.exec(blk); if (!hd) return blk;
				var at = hd.index + hd[0].length, A = blk.slice(0, at), B = blk.slice(at), sp = /^\s*(?:<c:spPr\/>|<c:spPr>[\s\S]*?<\/c:spPr>)/.exec(B); if (sp) B = B.slice(sp[0].length); sp = sp ? sp[0].trim() : "";
				if (q.color || q.lw || q.dash != null || q.line != null) {
					var ln = /<a:ln\b[^>]*\/>|<a:ln\b[\s\S]*?<\/a:ln>/.exec(sp); ln = ln ? ln[0] : ""; var noLn = sp.replace(ln, ""), fill = (/<a:solidFill>[\s\S]*?<\/a:solidFill>|<a:gradFill[\s\S]*?<\/a:gradFill>|<a:pattFill[\s\S]*?<\/a:pattFill>|<a:noFill\/>/.exec(noLn) || [""])[0];
					var sol = q.color ? '<a:solidFill><a:srgbClr val="' + q.color + '"/></a:solidFill>' : "";
					if (lineish) {
						var w = q.lw ? Math.round(q.lw * 12700) : +(/^<a:ln\b[^>]*\sw="(\d+)"/.exec(ln) || [0, 28575])[1], lf = sol || (/<a:solidFill>[\s\S]*?<\/a:solidFill>/.exec(ln) || [""])[0], off = q.line != null ? !q.line : /<a:noFill\/>/.test(ln), ds = q.dash != null ? q.dash : (/<a:prstDash val="([^"]*)"/.exec(ln) || [])[1];
						sp = "<c:spPr>" + fill + '<a:ln w="' + w + '" cap="rnd">' + (off ? "<a:noFill/>" : lf) + (ds && ds !== "solid" ? '<a:prstDash val="' + ds + '"/>' : "") + "<a:round/></a:ln></c:spPr>";
					} else sp = "<c:spPr>" + (sol || fill) + (/area/i.test(kind) && sol ? ln.replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, sol) : ln) + "</c:spPr>";
				}
				if (lineish && (q.marker != null || q.color)) {
					var mo = /^\s*(?:<c:marker\/>|<c:marker>[\s\S]*?<\/c:marker>)/.exec(B), sy = q.marker != null ? (q.marker ? "circle" : "none") : mo ? (/<c:symbol val="([^"]*)"/.exec(mo[0]) || [])[1] : null, c2 = q.color ? '<c:spPr><a:solidFill><a:srgbClr val="' + q.color + '"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>' : "";
					if (sy) { if (mo) B = B.slice(mo[0].length); if (q.marker && mo && !/val="none"/.test(mo[0]) && !q.color) B = mo[0] + B; else B = '<c:marker><c:symbol val="' + sy + '"/>' + (sy === "none" ? "" : '<c:size val="' + ((mo && /<c:size val="(\d+)"/.exec(mo[0]) || [0, 6])[1]) + '"/>' + c2) + "</c:marker>" + B; }
				}
				blk = A + sp + B;
				if (q.labels != null) { blk = blk.replace(/<c:dLbls>[\s\S]*?<\/c:dLbls>/, ""); var pc = /pie|doughnut/i.test(kind); blk = before(blk, '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="' + (q.labels && !pc ? 1 : 0) + '"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="' + (q.labels && pc ? 1 : 0) + '"/><c:showBubbleSize val="0"/></c:dLbls>', LATE.slice(2)); }
				if (q.smooth != null && /^(line|scatter)Chart$/.test(kind)) { blk = blk.replace(/<c:smooth\b[^>]*\/>/, ""); blk = before(blk, '<c:smooth val="' + (q.smooth ? 1 : 0) + '"/>', ["extLst"]); }
				return blk;
			});
		});
		return x;
	}
	// every <c:f> of a chart through fix(f); where it changed, the values kept beside it are written again from the cells (vals(f, isNumber) -> array | null)
	function fixChartRefs(x, fix, vals) {
		x = x.replace(/<((?:\w+:)?)(numRef|strRef)>([\s\S]*?)<\/\1\2>/g, function (m, ns, kind, body) {
			var q = new RegExp("<" + ns + "f>([^<]*)</" + ns + "f>").exec(body); if (!q) return m;
			var f0 = unesc(q[1]), f = fix(f0); if (f === f0) return m;
			body = body.replace(q[0], function () { return "<" + ns + "f>\u0001" + escX(f) + "</" + ns + "f>"; });
			var v = vals ? vals(f, kind === "numRef") : null;
			if (v) body = body.replace(new RegExp("(<" + ns + "(?:num|str)Cache>)([\\s\\S]*?)(</" + ns + "(?:num|str)Cache>)"), function (c, a, inner, z) {
				var fc = new RegExp("<" + ns + "formatCode>[\\s\\S]*?</" + ns + "formatCode>").exec(inner), pts = "";
				v.forEach(function (y, i) { if (y != null && y !== "") pts += "<" + ns + 'pt idx="' + i + '"><' + ns + "v>" + escX(String(y)) + "</" + ns + "v></" + ns + "pt>"; });
				return a + (fc ? fc[0] : "") + "<" + ns + 'ptCount val="' + v.length + '"/>' + pts + z;
			});
			return "<" + ns + kind + ">" + body + "</" + ns + kind + ">";
		});
		// anything else that holds a reference (multi-level categories, error bars, newer chart kinds); \u0001 marks the ones done above
		return x.replace(/(<(?:\w+:)?f(?:\s[^>]*)?>)(\u0001?)([^<]*)(<\/(?:\w+:)?f>)/g, function (m, a, done, f, b) { return a + (done ? f : escX(fix(unesc(f)))) + b; });
	}
	// the default format of whole columns: SheetJS does not write it, so a cell typed later in an empty part of the column lost it
	function colStyles(s, cols) {
		var st = (cols || []).filter(function (c) { return c.style; }); if (!st.length) return s;
		var rows = [], m, re = /<col\b([^>]*)\/>/g, old = rawEl(s, "cols") || "";
		while ((m = re.exec(old))) { var a = m[1], mn = +(/\bmin="(\d+)"/.exec(a) || [])[1], mx = +(/\bmax="(\d+)"/.exec(a) || [])[1]; rows.push({ mn: mn, mx: mx, a: a.replace(/\s(?:min|max|style)="[^"]*"/g, "") }); }
		var out = [], at = function (i) { for (var k = 0; k < st.length; k++) if (i >= st[k].min + 1 && i <= st[k].max + 1) return st[k]; return null; };
		var cuts = {}; rows.forEach(function (r) { cuts[r.mn] = cuts[r.mx + 1] = 1; }); st.forEach(function (c) { cuts[c.min + 1] = cuts[c.max + 2] = 1; });
		var pts = Object.keys(cuts).map(Number).sort(function (a, b) { return a - b; });
		for (var i = 0; i + 1 < pts.length; i++) {
			var p = pts[i], q = pts[i + 1] - 1, r = rows.filter(function (x) { return p >= x.mn && p <= x.mx; })[0], c = at(p); if (!r && !c) continue;
			out.push('<col min="' + p + '" max="' + q + '"' + (c ? ' style="' + c.style + '"' : "") + (r ? r.a : ' width="' + (c.width || 9.140625) + '"' + (c.hidden ? ' hidden="1"' : "")) + "/>");
		}
		return putEl(s, "cols", "<cols>" + out.join("") + "</cols>");
	}
	function shiftBreaks(raw, axis, shifts) {
		(shifts || []).forEach(function (o) {
			if (o.axis !== axis) return;
			raw = raw.replace(/<brk\b[^>]*?\bid="(\d+)"[^>]*?(?:\/>|>\s*<\/brk>)/g, function (m, id) { id = +id; if (o.n < 0 && id > o.at && id <= o.at - o.n) return ""; return id > o.at ? m.replace(/\bid="\d+"/, 'id="' + (id + o.n) + '"') : m; });
		});
		var n = (raw.match(/<brk\b/g) || []).length, man = (raw.match(/<brk\b[^>]*\bman="1"/g) || []).length;
		return n ? raw.replace(/\scount="\d+"/, ' count="' + n + '"').replace(/\smanualBreakCount="\d+"/, ' manualBreakCount="' + man + '"') : "";
	}
	function graft(outU8, model, info, inflate, deflate) {
		var z = unzip(outU8), files = {}, order = z.order.slice();
		var T = function (n) { return entryText(z, n, inflate); };
		var O = model ? function (n) { return entryBytes(model.zip, n, inflate); } : null;
		var write = {};   // name -> Uint8Array (new or changed)
		var copy = {};    // name -> original zip entry (copied as is)
		var drop = {}, moved = {};   // parts SheetJS wrote that go / that another part takes the place of (chart sheets)
		var ct, wbRelsP, report = { charts: 0, tables: 0, cf: 0, pics: 0, styles: !!(model && model.styles.raw) };
		return Promise.all([T("[Content_Types].xml"), T("_rels/.rels")]).then(function (r) {
			ct = r[0];
			var rr = parseRels(r[1], ""), wbPart = "xl/workbook.xml"; for (var k in rr) if (rr[k].type === "officeDocument") wbPart = rr[k].target;
			wbRelsP = relsPath(wbPart);
			return Promise.all([T(wbPart), T(wbRelsP)]).then(function (x) { return { wbPart: wbPart, wbx: xml(x[0]), rels: parseRels(x[1], wbPart), relsRaw: x[1] }; });
		}).then(function (W) {
			var sheetParts = kids(kid(W.wbx, "sheets"), "sheet").map(function (s) { var rel = W.rels[att(s, "id")]; return rel ? rel.target : null; });
			var stylesPart = null, themePart = null; for (var k in W.rels) { if (W.rels[k].type === "styles") stylesPart = W.rels[k].target; if (W.rels[k].type === "theme") themePart = W.rels[k].target; }
			var jobs = [];
			// styles + theme
			if (model && model.styles.raw && stylesPart) write[stylesPart] = enc(stylesAdd(stylesWithXfs(model.styles.raw, info.extraXfs || []), info.moreStyles));
			else if (info.baseStyles && stylesPart) write[stylesPart] = enc(stylesAdd(stylesWithXfs(info.baseStyles, info.extraXfs || []), info.moreStyles));   // a book made here with formatting: our own styles.xml
			if (model && model.themeRaw && themePart) write[themePart] = enc(model.themeRaw);
			// charts formatted here (bold / size / legend place) are changed in copyTree, together with their references
			var chFmt = {}; (info.chartFmt || []).forEach(function (cf) { chFmt[cf.target] = cf.fmt; });
			sheetParts.forEach(function (part, i) {
				var si = info.sheets[i]; if (!part || !si) return;
				jobs.push(Promise.all([T(part), T(relsPath(part))]).then(function (x) {
					var s = x[0], relsRaw = x[1], newRels = [];
					if (si.chartOnly && model && si.model && si.model.drawingPart) { chartSheet(part, i, si); return; }
					// cell styles
					if (si.cells) s = s.replace(/<c r="([A-Z]+)(\d+)"([^>]*?)(\/?)>/g, function (m, col, row, rest, sl) {
						var want = si.cells.get((+row - 1) + ":" + colIndex(col));
						rest = rest.replace(/\s+s="\d+"/, "");
						return '<c r="' + col + row + '"' + (want ? ' s="' + want + '"' : "") + rest + sl + ">";
					});
					if ((si.stubs && si.stubs.length) || si.rowAttrs) s = addStubCells(s, si.stubs || [], si.rowAttrs);
					// freeze panes + view
					var sv = sheetViewsXml(si.freeze, si.view || (si.model && si.model.view), i === (info.active || 0), si.place);
					if (/<sheetViews>[\s\S]*?<\/sheetViews>|<sheetViews\/>/.test(s)) s = s.replace(/<sheetViews>[\s\S]*?<\/sheetViews>|<sheetViews\/>/, sv);
					else s = s.replace(/(<sheetFormatPr|<cols|<sheetData)/, sv + "$1");
					var sm = si.model;
					s = s.replace(/<cols>[\s\S]*?<\/cols>/, function (m) { return m.replace(/\slevel="\d+"/g, ""); });   // SheetJS writes this next to outlineLevel; it is not in the format
					if (si.rich) s = s.replace(/<c r="([A-Z]+\d+)"([^>]*?)\s+t="(?:str|s|inlineStr)"([^>]*)>[\s\S]*?<\/c>/g, function (m, a, x1, x2) { var h = si.rich[a]; return h ? '<c r="' + a + '"' + x1 + x2 + ' t="inlineStr"><is>' + h + "</is></c>" : m; });
					if (sm && model) {
						if (!(si.shifts || []).some(function (o) { return o.axis === "c"; })) s = colStyles(s, sm.cols);
						KEEP.forEach(function (t) { var raw = sm.keep && sm.keep[t]; if (raw) s = putEl(s, t, /Breaks$/.test(t) ? shiftBreaks(raw, t === "rowBreaks" ? "r" : "c", si.shifts) : raw); });
						if (sm.dvRaw && sm.dvRaw.length) s = putEl(s, "dataValidations", '<dataValidations count="' + sm.dvRaw.length + '">' + sm.dvRaw.join("") + "</dataValidations>");
						if (sm.extRaw && sm.extRaw.length) s = putEl(s, "extLst", "<extLst>" + sm.extRaw.join("") + "</extLst>");
					}
					if (si.af) s = putEl(s, "autoFilter", filterCols(si.af.raw || "", si.af));   // the sheet's own filter
					var sOk = si.structOk != null ? si.structOk : info.structOk, rOk = si.rowsOk != null ? si.rowsOk : info.rowsOk != null ? info.rowsOk : info.structOk;
					if (sm && model && (sOk || rOk)) {
						if (rOk && sm.cfRaw && sm.cfRaw.length) { s = insertBefore(s, AFTER_CF, sm.cfRaw.join("")); report.cf += sm.cfRaw.length; }
						var relN = 0, rid = function () { var id; do { id = "rIdMes" + (++relN); } while (relsRaw && relsRaw.indexOf('Id="' + id + '"') >= 0); return id; };
						if (sm.drawingPart && sOk) {
							var id = rid(); newRels.push('<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="' + relRel(part, sm.drawingPart) + '"/>');
							s = insertBefore(s, AFTER_DRAWING, '<drawing r:id="' + id + '"/>');
							copyTree(sm.drawingPart, si.shifts);
							report.charts += sm.objects.filter(function (o) { return o.type === "chart"; }).length; report.pics += sm.objects.filter(function (o) { return o.type === "pic"; }).length;
						}
						if (rOk && sm.tables && sm.tables.length) {
							var tp = sm.tables.map(function (t) {
								var id2 = rid(); newRels.push('<Relationship Id="' + id2 + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="' + relRel(part, t.part) + '"/>');
								var names = info.tableHeaders && info.tableHeaders[t.part];
								jobs.push(O(t.part).then(function (b) {
									var tx = utf8(b), k2 = 0;
									var tr = info.tableRefs && info.tableRefs[t.part];
									if (tr && tx.indexOf('ref="' + tr.ref + '"') < 0) {   // rows went in / out of the table: its range, and the filter range, follow
										tx = tx.replace(/(<(?:\w+:)?table\b[^>]*?\sref=")[^"]*(")/, "$1" + tr.ref + "$2").replace(/(<(?:\w+:)?autoFilter\b[^>]*?\sref=")[^"]*(")/, "$1" + tr.af + "$2");
										tx = tx.replace(/<(?:\w+:)?sortState\b[\s\S]*?<\/(?:\w+:)?sortState>|<(?:\w+:)?sortState\b[^>]*\/>/g, "");
									}
									if (tr && tr.tot) tx = tableTotals(tx, tr.tot);   // its total row was added, changed or removed here
									if (info.tableFilters && info.tableFilters[t.part]) tx = filterCols(tx, info.tableFilters[t.part]).replace(/<(?:\w+:)?sortState\b[\s\S]*?<\/(?:\w+:)?sortState>|<(?:\w+:)?sortState\b[^>]*\/>/g, "");   // the filters set or cleared here
									// a header that still says the same keeps its name as written (Excel codes line breaks as _x000a_; a raw line break
									// in the attribute reads back as a space and Excel "repairs" the file)
									if (names) tx = tx.replace(/(<(?:\w+:)?tableColumn\b[^>]*?\bname=")([^"]*)(")/g, function (m, a, nm, c) { var n = names[k2++]; if (n == null || n === "" || colNameEq(unescName(nm), n)) return m; return a + escName(n) + c; });
									if (info.fixFormula) tx = tx.replace(/(<(?:\w+:)?(?:calculatedColumnFormula|totalsRowFormula)\b[^>]*>)([^<]*)(<)/g, function (m, a, f, b) { return a + escX(info.fixFormula(unesc(f), si.name)) + b; });
									write[t.part] = enc(tx); ct = ctAdd(ct, t.part, "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml");
								}));
								return '<tablePart r:id="' + id2 + '"/>';
							});
							s = insertBefore(s, ["extLst"], '<tableParts count="' + tp.length + '">' + tp.join("") + "</tableParts>");
							report.tables += tp.length;
						}
						if (newRels.length && !/xmlns:r=/.test(s.slice(0, 600))) s = s.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
					}
					// parts made in the editor: new tables, a new drawing with its charts, new conditional formatting (si.add / si.cfXml)
					if (si.cfXml) s = insertBefore(s, AFTER_CF, si.cfXml);
					(si.add || []).forEach(function (a, k) {
						var id = "rIdMesN" + (k + 1);
						while (relsRaw && relsRaw.indexOf('Id="' + id + '"') >= 0) id += "x";
						newRels.push('<Relationship Id="' + id + '" Type="' + a.relType + '" Target="' + relRel(part, a.part) + '"/>');
						write[a.part] = enc(a.xml); ct = ctAdd(ct, a.part, a.ctType);
						(a.sub || []).forEach(function (sb) { write[sb.part] = enc(sb.xml); ct = ctAdd(ct, sb.part, sb.ctType); });
						if (a.rels) write[relsPath(a.part)] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + a.rels.map(function (r) { return '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + relRel(a.part, r.target) + '"/>'; }).join("") + "</Relationships>");
						if (a.tag === "tablePart") {
							if (/<tableParts\b[^>]*>/.test(s)) s = s.replace(/<tableParts\b[^>]*>([\s\S]*?)<\/tableParts>/, function (m, inner) { inner += '<tablePart r:id="' + id + '"/>'; return '<tableParts count="' + (inner.match(/<tablePart\b/g) || []).length + '">' + inner + "</tableParts>"; });
							else s = insertBefore(s, ["extLst"], '<tableParts count="1"><tablePart r:id="' + id + '"/></tableParts>');
						} else if (a.tag === "drawing" && !/<drawing\b/.test(s)) s = insertBefore(s, AFTER_DRAWING, '<drawing r:id="' + id + '"/>');
					});
					// pivot tables: copied as they were (copy) or written new (made or changed here)
					(si.pivots || []).forEach(function (pv, k) {
						var id = "rIdMesP" + (k + 1);
						while (relsRaw && relsRaw.indexOf('Id="' + id + '"') >= 0) id += "x";
						newRels.push('<Relationship Id="' + id + '" Type="' + REL + 'pivotTable" Target="' + relRel(part, pv.part) + '"/>');
						if (pv.copy && model) { copyTree(pv.part); return; }
						write[pv.part] = enc(pv.xml); ct = ctAdd(ct, pv.part, CT_PT);
						write[relsPath(pv.part)] = enc(relsXml([{ id: "rId1", type: REL + "pivotCacheDefinition", target: relRel(pv.part, pv.cachePart) }]));
						write[pv.cachePart] = enc(pv.cacheXml); ct = ctAdd(ct, pv.cachePart, CT_PC);
						write[relsPath(pv.cachePart)] = enc(relsXml([{ id: "rId1", type: REL + "pivotCacheRecords", target: relRel(pv.cachePart, pv.recPart) }]));
						write[pv.recPart] = enc(pv.recXml); ct = ctAdd(ct, pv.recPart, CT_PR);
						report.pivots = (report.pivots || 0) + 1;
					});
					if (newRels.length && !/xmlns:r=/.test(s.slice(0, 600))) s = s.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
					write[part] = enc(s);
					if (newRels.length) {
						var rr2 = relsRaw || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
						write[relsPath(part)] = enc(rr2.replace("</Relationships>", newRels.join("") + "</Relationships>"));
					}
				}));
			});
			// a chart sheet goes back as one, in place of the worksheet SheetJS wrote for it
			function chartSheet(part, i, si) {
				var to = "xl/chartsheets/sheetMes" + (i + 1) + ".xml", c = si.model.chartXml, root = (/<(?:\w+:)?chartsheet\b[^>]*>/.exec(c) || [""])[0], px = (/xmlns:(\w+)="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships"/.exec(root) || [0, "r"])[1];
				c = c.replace(/<(?:\w+:)?(?:legacyDrawing|legacyDrawingHF|drawingHF|picture|webPublishItems|customSheetViews)\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?(?:legacyDrawing|legacyDrawingHF|drawingHF|picture|webPublishItems|customSheetViews)>)/g, "");
				c = c.replace(/<(?:\w+:)?(?:pageSetup|drawing)\b[^>]*>/g, function (m) { return /^<(?:\w+:)?drawing/.test(m) ? m.replace(/(\s\w+:id=")[^"]*"/, '$1rId1"') : m.replace(new RegExp("\\s" + px + ':id="[^"]*"'), ""); });
				c = c.replace(/<(?:\w+:)?sheetView\b[^>]*?(?=\s*\/?>)/, function (m) { m = m.replace(/\stabSelected="[^"]*"/, ""); return i === (info.active || 0) ? m + ' tabSelected="1"' : m; });
				write[to] = enc(c); write[relsPath(to)] = enc(relsXml([{ id: "rId1", type: REL + "drawing", target: relRel(to, si.model.drawingPart) }]));
				ct = ct.replace(new RegExp('<Override[^>]*PartName="/' + part.replace(/[.]/g, "\\.") + '"[^>]*/>'), ""); ct = ctAdd(ct, to, "application/vnd.openxmlformats-officedocument.spreadsheetml.chartsheet+xml");
				drop[part] = drop[relsPath(part)] = 1; moved[part] = to;
				copyTree(si.model.drawingPart); report.charts += si.model.objects.length;
			}
			// copy a part and everything its .rels points at (drawings -> charts -> chart styles / colours / images)
			var seen = {};
			function copyTree(p, shifts) {
				if (seen[p] || !model) return; seen[p] = 1;
				var e = model.zip.files[p]; if (!e) return;
				copy[p] = e;
				var t = ctTypeOf(model.ct, p);
				if (t) ct = ctAdd(ct, p, t);
				else { var ext = (p.split(".").pop() || "").toLowerCase(), dm = new RegExp('<Default[^>]*Extension="' + ext + '"[^>]*ContentType="([^"]+)"', "i").exec(model.ct); if (dm) ct = ctDefault(ct, ext, dm[1]); }
				// the drawing follows inserted / deleted rows and columns; its charts point at where their cells are now
				if (shifts && shifts.length && info.patchDrawing) jobs.push(O(p).then(function (b) { write[p] = enc(info.patchDrawing(utf8(b), shifts)); }));
				if (/chart(ex)?\+xml/i.test(t || "") && (chFmt[p] || info.fixRef)) jobs.push(O(p).then(function (b) { var x0 = utf8(b), x1 = info.fixRef ? fixChartRefs(x0, info.fixRef, info.chartVals) : x0; if (chFmt[p]) x1 = patchChartXml(x1, chFmt[p]); if (x1 !== x0) write[p] = enc(x1); }));
				var rp = relsPath(p);
				if (model.zip.files[rp]) { copy[rp] = model.zip.files[rp]; jobs.push(O(rp).then(function (b) { var rels = parseRels(utf8(b), p); for (var k in rels) if (!rels[k].ext) copyTree(rels[k].target); })); }
			}
			var settle = function () { var n = jobs.length; return Promise.all(jobs).then(function () { return jobs.length > n ? settle() : null; }); };
			return settle().then(function () {
				// the workbook lists every pivot cache: <pivotCaches> + a relationship to each cache definition
				var pcs = info.pivotCaches || [];
				return Promise.all([T(W.wbPart), T(wbRelsP)]).then(function (x) {
					var wx = x[0], rr = x[1] || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>', add = [];
					// the window, the password on the structure and the calculation settings of the file
					var wk = model && model.wbKeep || {};
					if (!/<bookViews/.test(wx)) wx = wx.replace(/<sheets\b/, function (m) { return (wk.bookViews || "<bookViews><workbookView/></bookViews>") + m; });
					else if (wk.bookViews) wx = wx.replace(elRe("bookViews"), function () { return wk.bookViews; });
					if (wk.workbookProtection && !/<workbookProtection/.test(wx)) wx = wx.replace(/<bookViews\b/, function (m) { return wk.workbookProtection + m; });
					if (wk.calcPr && !/<calcPr/.test(wx)) wx = wx.replace(/<definedNames\b[\s\S]*?<\/definedNames>|<\/sheets>(?![\s\S]*<definedNames)/, function (m) { return m + wk.calcPr; });
					wx = wx.replace(/<definedName name="_xlnm\._FilterDatabase"(?![^>]*\shidden=)/g, '$& hidden="1"');   // like Excel: not in its list of names
					// the active tab = the sheet marked selected (else Excel opens with two sheets grouped)
					if (info.active != null) wx = wx.replace(/<workbookView\b[^>]*?\/?>/, function (m) {
						var a = +info.active; m = m.replace(/\sactiveTab="\d+"/, "").replace(/<workbookView\b/, '<workbookView activeTab="' + a + '"');
						return m.replace(/\sfirstSheet="(\d+)"/, function (q, f) { return +f > a ? ' firstSheet="' + a + '"' : q; });
					});
					for (var mv in moved) for (var rk in W.rels) if (W.rels[rk].target === mv) rr = rr.replace(new RegExp('<Relationship\\b[^>]*\\bId="' + rk + '"[^>]*/>'), '<Relationship Id="' + rk + '" Type="' + REL + 'chartsheet" Target="' + relRel(W.wbPart, moved[mv]) + '"/>');
					if (!pcs.length) { write[W.wbPart] = enc(wx); if (Object.keys(moved).length) write[wbRelsP] = enc(rr); return; }
					var items = pcs.map(function (pc, k) {
						var id = "rIdMesC" + (k + 1); while (rr.indexOf('Id="' + id + '"') >= 0) id += "x";
						add.push('<Relationship Id="' + id + '" Type="' + REL + 'pivotCacheDefinition" Target="' + relRel(W.wbPart, pc.part) + '"/>');
						return '<pivotCache cacheId="' + pc.cacheId + '" r:id="' + id + '"/>';
					});
					wx = wx.replace(/<pivotCaches\b[\s\S]*?<\/pivotCaches>|<pivotCaches\/>/, "");
					var at = -1; ["smartTagPr", "smartTagTypes", "webPublishing", "fileRecoveryPr", "webPublishObjects", "extLst"].forEach(function (t) { var i = wx.indexOf("<" + t); if (i >= 0 && (at < 0 || i < at)) at = i; });
					if (at < 0) at = wx.lastIndexOf("</workbook>");
					wx = wx.slice(0, at) + "<pivotCaches>" + items.join("") + "</pivotCaches>" + wx.slice(at);
					if (!/xmlns:r=/.test(wx.slice(0, 800))) wx = wx.replace(/<workbook\b/, '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
					write[W.wbPart] = enc(wx);
					write[wbRelsP] = enc(rr.replace("</Relationships>", add.join("") + "</Relationships>"));
				});
			});
		}).then(function () {
			write["[Content_Types].xml"] = enc(ct);
			Object.keys(copy).concat(Object.keys(write)).forEach(function (n) { if (order.indexOf(n) < 0) order.push(n); });
			return Promise.all(order.filter(function (n) { return !drop[n]; }).map(function (n) {
				if (write[n]) return { name: n, data: write[n] };
				if (copy[n]) return { name: n, raw: copy[n].raw, method: copy[n].method, crc: copy[n].crc, usize: copy[n].usize };
				var e = z.files[n];
				if (e.method === 0) return { name: n, data: e.raw };
				return { name: n, raw: e.raw, method: e.method, crc: e.crc, usize: e.usize };
			}));
		}).then(function (list) { return zipWrite(list, deflate); }).then(function (u8) { return { bytes: u8, report: report }; });
	}

	var api = {
		EMU: EMU, unzip: unzip, entryBytes: entryBytes, entryText: entryText, zipWrite: zipWrite, crc32: crc32, utf8: utf8, enc: enc,
		xml: xml, kid: kid, kids: kids, att: att, txt: txt, resolve: resolve, relsPath: relsPath, parseRels: parseRels,
		DEFAULT_THEME: DEFAULT_THEME, parseTheme: parseTheme, color: color, dmlColor: dmlColor, tint: tint, lumMod: lumMod, luminance: luminance,
		BUILTIN_FMT: BUILTIN_FMT, parseStyles: parseStyles, builtinTableStyle: builtinTableStyle, tableLook: tableLook, tableElements: tableElements, parseTable: parseTable,
		parseRange: parseRange, sqref: sqref, parseRefs: parseRefs, shiftFormula: shiftFormula, colName: colName, colIndex: colIndex,
		parseSheet: parseSheet, parseDrawing: parseDrawing, parseChart: parseChart, readPackage: readPackage,
		parseDv: parseDv, mapRules: mapRules, listItems: listItems, dvOk: dvOk, putEl: putEl,
		tableTotals: tableTotals, mergeLook: mergeLook, lookCss: lookCss, overInk: overInk, ruleStats: ruleStats, cfFor: cfFor, seriesColor: seriesColor, nice: nice, chartSvg: chartSvg, patchChartXml: patchChartXml, chartTree: function (x) { return parseChart(x, null); }, fixChartRefs: fixChartRefs,
		addStubCells: addStubCells, paneXml: paneXml, placeKey: placeKey, filterCols: filterCols, parseAF: parseAF, sheetViewsXml: sheetViewsXml, stylesWithXfs: stylesWithXfs, stylesAdd: stylesAdd, countOf: countOf, rawList: rawList, rawXfs: rawXfs, escX: escX, maxFmtId: maxFmtId, graft: graft, TS: TS, escName: escName, unescName: unescName
	};
	if (typeof module === "object" && module.exports) { module.exports = api; require("./parts.js").install(api); }
	else root.MESXLO = api;
})(typeof window !== "undefined" ? window : this);

/* MES Spreadsheet Viewer & Editor (mes.fm/excel): XML for what is made in the editor and saved into the .xlsx (installed into MESXLO,
   node tests in tool_apps_src/excel-tests.js):
   - tableXml: an Excel table part (header, banded rows, total row functions, style)
   - chartXml + drawingXml: a chart part (column, bar, line, area, pie, doughnut, scatter) and the drawing that places it on the sheet.
     The page draws a new chart by reading its own chartXml back with MESXLO.parseChart, so what you see is what is saved.
   - fontXml / fillXml / borderXml / alignXml: cell formats from a "look" ({b, i, u, s, color, sz, font, fill: {c}, bd: {l, r, t, b},
     ha, vaAlign, wrap}), used to append new cellXfs to styles.xml
   - cfXml + dxfXml: conditional formatting rules made here */
(function (root) {
	"use strict";
	function install(O) {
		var esc = O.escX, colName = O.colName;
		var NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart", NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main", NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
		var HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
		function a1(r, c, abs) { return abs ? "$" + colName(c) + "$" + (r + 1) : colName(c) + (r + 1); }
		function sheetRef(sheet, g) { var q = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(sheet) ? sheet : "'" + String(sheet).replace(/'/g, "''") + "'"; var a = a1(g.s.r, g.s.c, true), b = a1(g.e.r, g.e.c, true); return q + "!" + (a === b ? a : a + ":" + b); }

		/* ---------- tables ---------- */
		// t = {id, name, g, header, totals, style, rowStripes, colStripes, firstCol, lastCol, cols: [names], totalFns: [null | "sum" | "average" | "count" | "countNums" | "max" | "min" | "stdDev" | "var"], totalLabel: [text]}
		function tableXml(t) {
			var ref = a1(t.g.s.r, t.g.s.c) + ":" + a1(t.g.e.r, t.g.e.c), af = t.header ? a1(t.g.s.r, t.g.s.c) + ":" + a1(t.totals ? t.g.e.r - 1 : t.g.e.r, t.g.e.c) : null;
			var cols = t.cols.map(function (n, i) {
				var fn = t.totals && t.totalFns && t.totalFns[i], lab = t.totals && t.totalLabel && t.totalLabel[i];
				return '<tableColumn id="' + (i + 1) + '" name="' + (O.escName ? O.escName(n) : esc(n)) + '"' + (lab ? ' totalsRowLabel="' + esc(lab) + '"' : "") + (fn ? ' totalsRowFunction="' + fn + '"' : "") + "/>";
			});
			var xml = HDR + '<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="' + t.id + '" name="' + esc(t.name) + '" displayName="' + esc(t.name) + '" ref="' + ref + '"' +
				(t.header ? "" : ' headerRowCount="0"') + (t.totals ? ' totalsRowCount="1"' : ' totalsRowShown="0"') + ">" +
				(af ? '<autoFilter ref="' + af + '"' + (t.afx ? ">" + t.afx + "</autoFilter>" : "/>") : "") +
				'<tableColumns count="' + cols.length + '">' + cols.join("") + "</tableColumns>" +
				'<tableStyleInfo name="' + esc(t.style || "TableStyleMedium2") + '" showFirstColumn="' + (t.firstCol ? 1 : 0) + '" showLastColumn="' + (t.lastCol ? 1 : 0) + '" showRowStripes="' + (t.rowStripes === false ? 0 : 1) + '" showColumnStripes="' + (t.colStripes ? 1 : 0) + '"/></table>';
			return t.totals && t.tot && O.tableTotals ? O.tableTotals(xml, t.tot) : xml;
		}
		// unique, non-empty column names (Excel needs them to match the header cells)
		function tableColNames(texts) {
			var seen = {}, out = [];
			texts.forEach(function (t, i) {
				var n = String(t == null ? "" : t).replace(/[\r\n]+/g, " ").trim() || "Column" + (i + 1), base = n, k = 2;
				while (seen[n.toLowerCase()]) n = base + k++;
				seen[n.toLowerCase()] = 1; out.push(n);
			});
			return out;
		}

		/* ---------- charts ---------- */
		// m = {type: column|bar|line|area|pie|doughnut|scatter, stacked: bool, title, legend: "r"|"b"|null, sheet, series: [{name: {s, g} | text,
		//      cat: {g} (categories / x values), val: {g}}], labels: bool}
		function dataRef(tag, sheet, ref, num) {
			if (!ref) return "";
			if (typeof ref === "string") return "<c:" + tag + "><c:v>" + esc(ref) + "</c:v></c:" + tag + ">";
			var f = sheetRef(ref.sheet || sheet, ref.g);
			return "<c:" + tag + "><c:" + (num ? "numRef" : "strRef") + "><c:f>" + esc(f) + "</c:f></c:" + (num ? "numRef" : "strRef") + "></c:" + tag + ">";
		}
		// the Format chart choices of a chart made here travel in m.fmt (ooxml.js patchChartXml)
		function chartXml(m) { var x = chartXml0(m); return m.fmt && O.patchChartXml ? O.patchChartXml(x, m.fmt) : x; }
		function chartXml0(m) {
			var t = m.type, kind = t === "column" || t === "bar" ? "barChart" : t === "line" ? "lineChart" : t === "area" ? "areaChart" : t === "pie" ? "pieChart" : t === "doughnut" ? "doughnutChart" : "scatterChart";
			var round = t === "pie" || t === "doughnut", sc = t === "scatter", ax1 = 50010, ax2 = 50020;
			var ser = m.series.map(function (s, i) {
				var x = "<c:ser><c:idx val=\"" + i + "\"/><c:order val=\"" + i + "\"/>" + (s.name ? (typeof s.name === "string" ? "<c:tx><c:v>" + esc(s.name) + "</c:v></c:tx>" : dataRef("tx", m.sheet, s.name, false)) : "");
				if (t === "line" || sc) x += sc && !m.lines ? '<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/></c:marker>' : '<c:marker><c:symbol val="none"/></c:marker>';
				if (t === "column" || t === "bar") x += '<c:invertIfNegative val="0"/>';
				if (m.labels) x += '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="' + (round ? 0 : 1) + '"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="' + (round ? 1 : 0) + '"/><c:showBubbleSize val="0"/></c:dLbls>';
				if (sc) x += dataRef("xVal", m.sheet, s.cat, true) + dataRef("yVal", m.sheet, s.val, true) + '<c:smooth val="0"/>';
				else x += dataRef("cat", m.sheet, s.cat, false) + dataRef("val", m.sheet, s.val, true) + (t === "line" ? '<c:smooth val="0"/>' : "");
				return x + "</c:ser>";
			}).join("");
			var grouping = m.stacked ? (m.stacked === "percent" ? "percentStacked" : "stacked") : (t === "line" || t === "area" ? "standard" : "clustered");
			var plot = "<c:" + kind + ">";
			if (kind === "barChart") plot += '<c:barDir val="' + (t === "bar" ? "bar" : "col") + '"/><c:grouping val="' + grouping + '"/>';
			else if (kind === "lineChart" || kind === "areaChart") plot += '<c:grouping val="' + grouping + '"/>';
			else if (sc) plot += '<c:scatterStyle val="lineMarker"/>';
			plot += '<c:varyColors val="' + (round ? 1 : 0) + '"/>' + ser;
			if (kind === "barChart") plot += '<c:gapWidth val="150"/>' + (m.stacked ? '<c:overlap val="100"/>' : "");
			if (kind === "lineChart") plot += '<c:marker val="1"/>';
			if (t === "pie") plot += '<c:firstSliceAng val="0"/>';
			if (t === "doughnut") plot += '<c:firstSliceAng val="0"/><c:holeSize val="50"/>';
			if (!round) plot += '<c:axId val="' + ax1 + '"/><c:axId val="' + ax2 + '"/>';
			plot += "</c:" + kind + ">";
			var axes = "";
			if (!round) {
				var catPos = t === "bar" ? "l" : "b", valPos = t === "bar" ? "b" : "l";
				var common = function (id, cross, pos, grid, isCat) { return '<c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="' + pos + '"/>' + (grid ? "<c:majorGridlines/>" : "") + '<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="' + cross + '"/><c:crosses val="autoZero"/>' + (isCat ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>' : '<c:crossBetween val="' + (t === "area" ? "midCat" : "between") + '"/>'); };
				if (sc) axes = "<c:valAx>" + common(ax1, ax2, "b", false, false) + "</c:valAx><c:valAx>" + common(ax2, ax1, "l", true, false) + "</c:valAx>";
				else axes = "<c:catAx>" + common(ax1, ax2, catPos, false, true) + "</c:catAx><c:valAx>" + common(ax2, ax1, valPos, true, false) + "</c:valAx>";
			}
			var title = m.title ? '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="0"/></a:pPr><a:r><a:t>' + esc(m.title) + "</a:t></a:r></a:p></c:rich></c:tx><c:overlay val=\"0\"/></c:title>" : "";
			var legend = m.legend ? '<c:legend><c:legendPos val="' + m.legend + '"/><c:overlay val="0"/></c:legend>' : "";
			return HDR + '<c:chartSpace xmlns:c="' + NS_C + '" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '"><c:roundedCorners val="0"/><c:chart>' + title +
				'<c:autoTitleDeleted val="' + (m.title ? 0 : 1) + '"/><c:plotArea><c:layout/>' + plot + axes + "</c:plotArea>" + legend + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>';
		}
		// charts = [{from: {c, co, r, ro}, to: {...} (Excel cells + offsets in pixels), name, rid}]
		function drawingXml(charts) {
			var pos = function (tag, p) { return "<xdr:" + tag + "><xdr:col>" + p.c + "</xdr:col><xdr:colOff>" + Math.round((p.co || 0) * 9525) + "</xdr:colOff><xdr:row>" + p.r + "</xdr:row><xdr:rowOff>" + Math.round((p.ro || 0) * 9525) + "</xdr:rowOff></xdr:" + tag + ">"; };
			return HDR + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="' + NS_A + '">' + charts.map(function (ch, i) {
				return '<xdr:twoCellAnchor editAs="oneCell">' + pos("from", ch.from) + pos("to", ch.to) + '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (i + 2) + '" name="' + esc(ch.name || "Chart " + (i + 1)) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' + NS_C + '"><c:chart xmlns:c="' + NS_C + '" xmlns:r="' + NS_R + '" r:id="' + ch.rid + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
			}).join("") + "</xdr:wsDr>";
		}

		/* ---------- cell formats ---------- */
		function argb(h) { return "FF" + String(h || "000000").replace(/^#/, "").slice(-6).toUpperCase(); }
		// base = the font XML of the cell's current format (or null); look = what to change
		function fontXml(base, look) {
			var b = base || "<font><sz val=\"11\"/><color theme=\"1\"/><name val=\"Calibri\"/><family val=\"2\"/><scheme val=\"minor\"/></font>";
			var get = function (tag) { var m = new RegExp("<" + tag + "\\b[^>]*/>|<" + tag + "\\b[^>]*>[\\s\\S]*?</" + tag + ">").exec(b); return m ? m[0] : null; };
			var flag = function (tag, on, cur) { if (on === undefined) return cur ? "<" + tag + "/>" : ""; return on ? "<" + tag + "/>" : ""; };
			var has = function (tag) { var x = get(tag); return !!x && !/val="(0|false)"/.test(x); };
			var size = look.sz != null ? '<sz val="' + look.sz + '"/>' : (get("sz") || "");
			var col = look.color !== undefined ? (look.color ? '<color rgb="' + argb(look.color) + '"/>' : '<color theme="1"/>') : (get("color") || "");
			var name = look.font ? '<name val="' + esc(look.font) + '"/>' : (get("name") || "");
			var fam = look.font ? "" : (get("family") || ""), scheme = look.font ? "" : (get("scheme") || "");
			return "<font>" + flag("b", look.b, has("b")) + flag("i", look.i, has("i")) + flag("strike", look.s, has("strike")) + (look.u !== undefined ? (look.u ? "<u/>" : "") : (get("u") || "")) + size + col + name + fam + get_("charset", get) + scheme + "</font>";
		}
		function get_(t, get) { return get(t) || ""; }
		function fillXml(look) { if (!look.fill || !look.fill.c) return '<fill><patternFill patternType="none"/></fill>'; return '<fill><patternFill patternType="solid"><fgColor rgb="' + argb(look.fill.c) + '"/><bgColor indexed="64"/></patternFill></fill>'; }
		var BS = { 1: "thin", 2: "medium", 3: "thick" };
		function borderXml(bd) {
			bd = bd || {};
			var side = function (tag, e) { if (!e) return "<" + tag + "/>"; var st = e.st || BS[e.w] || "thin"; if (st === "double" && e.w === 3) st = "double"; return "<" + tag + ' style="' + st + '"><color rgb="' + argb(e.c || "000000") + '"/></' + tag + ">"; };
			return "<border>" + side("left", bd.l) + side("right", bd.r) + side("top", bd.t) + side("bottom", bd.b) + "<diagonal/></border>";
		}
		function alignXml(look) {
			var a = "";
			if (look.ha) a += ' horizontal="' + look.ha + '"';
			if (look.vaAlign) a += ' vertical="' + look.vaAlign + '"';
			if (look.wrap) a += ' wrapText="1"';
			if (look.indent) a += ' indent="' + look.indent + '"';
			if (look.rot) a += ' textRotation="' + look.rot + '"';
			return a ? "<alignment" + a + "/>" : "";
		}
		// a differential format (conditional formatting): font colour / bold / italic and a fill
		function dxfXml(look) {
			var f = "";
			if (look.b || look.i || look.u || look.color) f = "<font>" + (look.b ? "<b/>" : "") + (look.i ? "<i/>" : "") + (look.u ? "<u/>" : "") + (look.color ? '<color rgb="' + argb(look.color) + '"/>' : "") + "</font>";
			var fl = look.fill && look.fill.c ? '<fill><patternFill><bgColor rgb="' + argb(look.fill.c) + '"/></patternFill></fill>' : "";
			return "<dxf>" + f + fl + "</dxf>";
		}
		// rules = [{type, op, formulas, text, look, colors, color, cfvo, ranges}]; dxf0 = the dxfs already in styles.xml
		// -> {xml (for the sheet), dxfs: [xml], next}
		function cfXml(rules, dxf0, prio0) {
			var dxfs = [], out = [], prio = prio0 || 1;
			rules.forEach(function (R) {
				var sq = R.ranges.map(function (g) { var a = a1(g.s.r, g.s.c), b = a1(g.e.r, g.e.c); return a === b ? a : a + ":" + b; }).join(" ");
				var body = "", attrs = ' type="' + R.type + '" priority="' + (prio++) + '"';
				if (R.type === "colorScale") body = "<colorScale>" + (R.colors.length === 3 ? '<cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/>' : '<cfvo type="min"/><cfvo type="max"/>') + R.colors.map(function (c) { return '<color rgb="' + argb(c) + '"/>'; }).join("") + "</colorScale>";
				else if (R.type === "dataBar") body = '<dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="' + argb(R.color) + '"/></dataBar>';
				else {
					if (R.dxf) { attrs += ' dxfId="' + (dxf0 + dxfs.length) + '"'; dxfs.push(dxfXml(R.dxf)); }
					if (R.type === "cellIs") { attrs += ' operator="' + R.op + '"'; body = R.formulas.map(function (f) { return "<formula>" + esc(f) + "</formula>"; }).join(""); }
					else if (R.type === "containsText") { attrs += ' operator="containsText" text="' + esc(R.text) + '"'; var tl = a1(R.ranges[0].s.r, R.ranges[0].s.c); body = '<formula>NOT(ISERROR(SEARCH("' + esc(String(R.text).replace(/"/g, '""')) + '",' + tl + ")))</formula>"; }
					else if (R.type === "duplicateValues" || R.type === "uniqueValues") body = "";
					else if (R.type === "top10") { attrs += ' rank="' + (R.rank || 10) + '"' + (R.bottom ? ' bottom="1"' : "") + (R.percent ? ' percent="1"' : ""); }
					else if (R.type === "aboveAverage") { if (!R.above) attrs += ' aboveAverage="0"'; }
					else if (R.type === "expression") body = "<formula>" + esc(R.formulas[0]) + "</formula>";
				}
				out.push('<conditionalFormatting sqref="' + sq + '"><cfRule' + attrs + (body ? ">" + body + "</cfRule>" : "/>") + "</conditionalFormatting>");
			});
			return { xml: out.join(""), dxfs: dxfs, next: prio };
		}

		O.tableXml = tableXml; O.tableColNames = tableColNames; O.chartXml = chartXml; O.drawingXml = drawingXml; O.sheetRef = sheetRef;
		O.fontXml = fontXml; O.fillXml = fillXml; O.borderXml = borderXml; O.alignXml = alignXml; O.dxfXml = dxfXml; O.cfXml = cfXml;
		O.CT = { table: "application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml", drawing: "application/vnd.openxmlformats-officedocument.drawing+xml", chart: "application/vnd.openxmlformats-officedocument.drawingml.chart+xml" };
		O.REL = { table: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/table", drawing: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing", chart: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" };
	}
	if (typeof module === "object" && module.exports) module.exports = { install: install };
	else if (root.MESXLO) install(root.MESXLO);
})(typeof window !== "undefined" ? window : this);

/* MES Spreadsheet: pivot tables (MESPivot). Pure: works out a pivot table's cells from its source records and its layout, reads
   Excel's pivotTableDefinition / pivotCacheDefinition XML into that layout, and writes the three parts back (cache definition, records,
   table definition) for a saved .xlsx. Node: require("./excel/pivot.js").

   spec = {
     name, fields: [source column names], rows: [field idx], cols: [field idx or -2 (= the Values)], pages: [{f, sel: [item keys] | null}],
     values: [{f, fn: sum|count|average|max|min|product|countNums|stdDev|stdDevp|var|varp, name, z (number format)}],
     items: {f: [values in the field's own item order]}, hidden: {f: [item keys]}, sort: {f: {dir: "asc"|"desc", by: value idx | null}},
     subtotals: {f: false}, grandRows, grandCols, form: "compact"|"outline"|"tabular",
     captions: {row, col, grand, data}, style, loc: {r, c}
   }
   records = [[value per field]] (number | string | boolean | null) */
(function (root) {
	"use strict";
	var FN = {
		sum: "Sum", count: "Count", average: "Average", max: "Max", min: "Min", product: "Product", countNums: "Count Numbers",
		stdDev: "StdDev", stdDevp: "StdDevp", "var": "Var", varp: "Varp"
	};
	var FN_LIST = ["sum", "count", "average", "max", "min", "product", "countNums", "stdDev", "stdDevp", "var", "varp"];
	function isNum(v) { return typeof v === "number" && isFinite(v); }
	function blank(v) { return v == null || v === ""; }
	// items are grouped case-insensitively, like Excel
	function keyOf(v) { if (blank(v)) return "\u0000b"; if (typeof v === "number") return "n" + v; if (typeof v === "boolean") return "b" + v; return "s" + String(v).toLowerCase(); }
	function cmpVals(a, b) {
		var ba = blank(a), bb = blank(b);
		if (ba || bb) return ba && bb ? 0 : ba ? 1 : -1;   // (blank) goes last
		var na = typeof a === "number", nb = typeof b === "number";
		if (na && nb) return a - b;
		if (na !== nb) return na ? -1 : 1;                 // numbers before text
		return String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });
	}
	// sums keep 15 significant digits, like Excel (no 942.4000000000001)
	function agg(fn, list) { var v = agg0(fn, list); return typeof v === "number" && isFinite(v) && v !== 0 ? +v.toPrecision(15) : v; }
	function agg0(fn, list) {
		var nums = [], n = 0, i;
		for (i = 0; i < list.length; i++) { var v = list[i]; if (!blank(v)) n++; if (isNum(v)) nums.push(v); }
		if (fn === "count") return n;
		if (fn === "countNums") return nums.length;
		if (fn === "sum") { var s = 0; for (i = 0; i < nums.length; i++) s += nums[i]; return s; }
		if (fn === "product") { if (!nums.length) return 0; var p = 1; for (i = 0; i < nums.length; i++) p *= nums[i]; return p; }
		if (!nums.length) return fn === "max" || fn === "min" ? 0 : { e: "#DIV/0!" };
		if (fn === "max") return Math.max.apply(null, nums);
		if (fn === "min") return Math.min.apply(null, nums);
		var mean = 0; for (i = 0; i < nums.length; i++) mean += nums[i]; mean /= nums.length;
		if (fn === "average") return mean;
		var q = 0; for (i = 0; i < nums.length; i++) q += (nums[i] - mean) * (nums[i] - mean);
		if (fn === "stdDevp") return Math.sqrt(q / nums.length);
		if (fn === "varp") return q / nums.length;
		if (nums.length < 2) return { e: "#DIV/0!" };
		if (fn === "stdDev") return Math.sqrt(q / (nums.length - 1));
		if (fn === "var") return q / (nums.length - 1);
		return null;
	}
	function valueName(v, fields) { return (FN[v.fn] || "Sum") + " of " + (fields[v.f] || "Field " + (v.f + 1)); }

	// the items of field f in display order: the pivot's own item order first, then values that are new in the data (A-Z)
	function fieldItems(spec, recs, f) {
		var order = [], seen = {}, own = (spec.items && spec.items[f]) || [];
		var present = {};
		recs.forEach(function (r) { var k = keyOf(r[f]); if (!present[k]) present[k] = r[f]; });
		own.forEach(function (v) { var k = keyOf(v); if (seen[k] || !(k in present)) return; seen[k] = 1; order.push({ k: k, v: present[k] }); });
		var extra = [];
		for (var k in present) if (!seen[k]) extra.push({ k: k, v: present[k] });
		extra.sort(function (a, b) { return cmpVals(a.v, b.v); });
		if (!own.length) return extra;
		return order.concat(extra);
	}
	function labelOf(v, fmt, f) { if (blank(v)) return "(blank)"; return fmt ? fmt(f, v) : v; }

	function compute(spec, recs, opt) {
		opt = opt || {};
		var fields = spec.fields || [], values = (spec.values || []).filter(function (v) { return v && v.f >= 0 && v.f < fields.length; });
		values.forEach(function (v) { if (!v.fn) v.fn = "sum"; if (!v.name) v.name = valueName(v, fields); });
		var rowsF = (spec.rows || []).filter(function (f) { return f >= 0 && f < fields.length; });
		var colsAll = (spec.cols || []).filter(function (f) { return f === -2 || (f >= 0 && f < fields.length); });
		if (values.length > 1 && colsAll.indexOf(-2) < 0 && !spec.dataOnRows) colsAll.push(-2);
		if (values.length < 2) colsAll = colsAll.filter(function (f) { return f !== -2; });
		var realCols = colsAll.filter(function (f) { return f !== -2; });
		var hidden = {}; Object.keys(spec.hidden || {}).forEach(function (f) { var h = {}; (spec.hidden[f] || []).forEach(function (k) { h[k] = 1; }); hidden[f] = h; });
		var pages = (spec.pages || []).filter(function (p) { return p && p.f >= 0 && p.f < fields.length; });
		// records that pass the filters (hidden items of any field, and the page filters)
		var keep = recs.filter(function (r) {
			for (var f in hidden) if (hidden[f][keyOf(r[f])]) return false;
			for (var i = 0; i < pages.length; i++) { var p = pages[i]; if (p.sel && p.sel.indexOf(keyOf(r[p.f])) < 0) return false; }
			return true;
		});
		var fmt = opt.label;
		var itemsOf = {};
		rowsF.concat(realCols).forEach(function (f) { itemsOf[f] = fieldItems(spec, keep, f); });
		var allItems = {}; for (var f0 = 0; f0 < fields.length; f0++) allItems[f0] = null;
		var sub = function (f) { return !(spec.subtotals && spec.subtotals[f] === false); };
		var form = spec.form || "compact";

		// the value of (row records, column records, value): records are lists of indexes into keep
		var valueAt = function (ri, ci, v) {
			var set = ri, list = [];
			if (ci) { var m = {}; ci.forEach(function (i) { m[i] = 1; }); set = ri.filter(function (i) { return m[i]; }); }
			if (!set.length) return null;
			for (var i = 0; i < set.length; i++) list.push(keep[set[i]][values[v].f]);
			return agg(values[v].fn, list);
		};
		// group record indexes by the items of fields[level...]
		function groups(idx, flist, level) {
			var f = flist[level], by = {};
			idx.forEach(function (i) { var k = keyOf(keep[i][f]); (by[k] || (by[k] = [])).push(i); });
			return itemsOf[f].filter(function (it) { return by[it.k]; }).map(function (it) { return { it: it, idx: by[it.k] }; });
		}
		function sortGroups(gs, f, colIdxs) {
			var s = spec.sort && spec.sort[f];
			if (!s) return gs;
			var dir = s.dir === "desc" ? -1 : 1;
			var withPos = gs.map(function (g, i) { return { g: g, i: i }; });
			if (s.by != null && values[s.by]) {
				withPos.forEach(function (w) { var x = valueAt(w.g.idx, colIdxs, s.by); w.x = isNum(x) ? x : null; });
				withPos.sort(function (a, b) { if (a.x == null || b.x == null) return a.x == null && b.x == null ? a.i - b.i : a.x == null ? 1 : -1; return (a.x - b.x) * dir || a.i - b.i; });
			} else withPos.sort(function (a, b) { return cmpVals(a.g.it.v, b.g.it.v) * dir || a.i - b.i; });
			return withPos.map(function (w) { return w.g; });
		}
		var allIdx = keep.map(function (r, i) { return i; });

		// row axis: list of {path: [items], lv, idx, t: "data"|"sub"|"subB"(tabular total row)|"grand"}
		var rowList = [];
		function walkRows(idx, level, path) {
			if (level >= rowsF.length) return;
			var f = rowsF[level], gs = sortGroups(groups(idx, rowsF, level), f, null), last = level === rowsF.length - 1;
			gs.forEach(function (g) {
				var p = path.concat([g.it]);
				if (last) rowList.push({ path: p, lv: level, idx: g.idx, t: "data" });
				else {
					var top = form !== "tabular";
					rowList.push({ path: p, lv: level, idx: g.idx, t: top && sub(f) ? "sub" : "head" });
					walkRows(g.idx, level + 1, p);
					if (!top && sub(f)) rowList.push({ path: p, lv: level, idx: g.idx, t: "subB" });
				}
			});
		}
		walkRows(allIdx, 0, []);
		if (!rowsF.length) rowList.push({ path: [], lv: 0, idx: allIdx, t: "data", none: true });
		else if (spec.grandRows !== false) rowList.push({ path: [], lv: 0, idx: allIdx, t: "grand" });

		// column axis: list of leaves {path: [items], idx (or null = all), v (value idx), t, lv}
		var colList = [], vIdx = colsAll.indexOf(-2);
		function walkCols(idx, level, path) {
			if (level >= colsAll.length) return;
			var f = colsAll[level], last = level === colsAll.length - 1;
			if (f === -2) {
				values.forEach(function (v, k) { var p = path.concat([{ v: k }]); if (last) colList.push({ path: p, idx: idx, v: k, t: "data", lv: level }); else walkCols(idx, level + 1, p); });
				return;
			}
			var gs = sortGroups(groups(idx || allIdx, colsAll, level), f, null);
			gs.forEach(function (g) {
				var p = path.concat([g.it]);
				if (last) { if (vIdx > level) values.forEach(function (v, k) { colList.push({ path: p, idx: g.idx, v: k, t: "data", lv: level }); }); else colList.push({ path: p, idx: g.idx, v: path.length && path[vIdx] ? path[vIdx].v : 0, t: "data", lv: level }); }
				else {
					walkCols(g.idx, level + 1, p);
					// a column subtotal after the inner items (only between real fields)
					var innerReal = colsAll.slice(level + 1).some(function (x) { return x !== -2; });
					if (innerReal && sub(f)) { if (vIdx > level) values.forEach(function (v, k) { colList.push({ path: p, idx: g.idx, v: k, t: "sub", lv: level }); }); else colList.push({ path: p, idx: g.idx, v: vIdx >= 0 && vIdx < level && path[vIdx] ? path[vIdx].v : 0, t: "sub", lv: level }); }
				}
			});
		}
		if (realCols.length) {
			walkCols(null, 0, []);
			if (spec.grandCols !== false) {
				if (vIdx >= 0) values.forEach(function (v, k) { colList.push({ path: [], idx: null, v: k, t: "grand", lv: 0 }); });
				else colList.push({ path: [], idx: null, v: 0, t: "grand", lv: 0 });
			}
		} else if (values.length) values.forEach(function (v, k) { colList.push({ path: vIdx >= 0 ? [{ v: k }] : [], idx: null, v: k, t: "data", lv: 0 }); });

		// geometry
		var labelCols = form === "compact" ? (rowsF.length || realCols.length ? 1 : (values.length ? 0 : 1)) : Math.max(rowsF.length, realCols.length || values.length ? (rowsF.length ? rowsF.length : 1) : 1);
		if (!rowsF.length && !realCols.length) labelCols = form === "compact" ? 1 : 1;
		var colLevels = colsAll.length;
		var headerRows = realCols.length ? 1 + colLevels : 1;
		var W = labelCols + Math.max(colList.length, values.length ? 0 : 1), H = headerRows + rowList.length;
		var cells = [], kinds = [];
		for (var r = 0; r < H; r++) { cells.push(new Array(W).fill(null)); kinds.push(new Array(W).fill("")); }
		var put = function (r, c, v, k, extra) { if (r < 0 || r >= H || c < 0 || c >= W) return; cells[r][c] = v; kinds[r][c] = k; if (extra) (cells.__x || (cells.__x = {}))[r + ":" + c] = extra; };
		var cap = spec.captions || {};
		var rowCap = cap.row || "Row Labels", colCap = cap.col || "Column Labels", grandCap = cap.grand || "Grand Total";
		// header
		if (realCols.length) {
			put(0, 0, values.length === 1 ? values[0].name : (cap.data && colsAll.indexOf(-2) < 0 ? cap.data : null), "corner");
			put(0, labelCols, colCap, "colCap");
			for (var lv = 0; lv < colLevels; lv++) {
				var rr = 1 + lv, f = colsAll[lv], prev = null;
				colList.forEach(function (cl, ci) {
					var cc = labelCols + ci;
					if (cl.t === "grand") { if (lv === 0 && (ci === 0 || colList[ci - 1].t !== "grand")) put(rr, cc, vIdx >= 0 ? null : grandCap, "colGrand"); if (lv === 0 && vIdx >= 0) put(rr, cc, "Total " + values[cl.v].name, "colGrand"); return; }
					if (cl.t === "sub") { if (lv === cl.lv) put(rr, cc, labelOf(cl.path[lv].v, fmt, f) + " Total" + (vIdx > lv ? " " + values[cl.v].name : ""), "colSub"); return; }
					if (lv >= cl.path.length) return;
					var it = cl.path[lv], key = cl.path.slice(0, lv + 1).map(function (x) { return x.k != null ? x.k : "v" + x.v; }).join("|");
					if (key === prev) return; prev = key;
					if (f === -2) put(rr, cc, values[it.v].name, "colHead"); else put(rr, cc, labelOf(it.v, fmt, f), "colHead", { f: f, k: it.k });
				});
			}
			if (form === "compact") put(headerRows - 1, 0, rowsF.length ? rowCap : null, "rowCap");
			else rowsF.forEach(function (f, i) { put(headerRows - 1, i, fields[f], "rowCap", { f: f }); });
		} else {
			if (rowsF.length) { if (form === "compact") put(0, 0, rowCap, "rowCap", { f: rowsF.length === 1 ? rowsF[0] : null }); else rowsF.forEach(function (f, i) { put(0, i, fields[f], "rowCap", { f: f }); }); }
			colList.forEach(function (cl, ci) { put(0, labelCols + ci, values[cl.v].name, "valHead"); });
			if (!values.length && !rowsF.length) put(0, 0, null, "rowCap");
		}
		// rows
		rowList.forEach(function (rw, i) {
			var r = headerRows + i, k = rw.t === "grand" ? "grand" : rw.t === "data" ? "lbl" : rw.t === "subB" ? "subB" : "subLbl";
			if (rw.t === "grand") put(r, 0, grandCap, "grandLbl");
			else if (!rw.none) {
				var f = rowsF[rw.lv], it = rw.path[rw.lv], text = labelOf(it.v, fmt, f);
				if (form === "compact") put(r, 0, text, k, { lv: rw.lv, f: f, k: it.k });
				else if (rw.t === "subB") put(r, rw.lv, text + " Total", "subB", { lv: rw.lv, f: f, k: it.k });
				else put(r, rw.lv, text, k, { lv: rw.lv, f: f, k: it.k });
				if (form === "tabular" && rw.t === "data") for (var l2 = 0; l2 < rw.lv; l2++) { var up = rowList[i - 1]; if (!up || up.path[l2] !== rw.path[l2] || up.t === "subB") put(r, l2, labelOf(rw.path[l2].v, fmt, rowsF[l2]), "lbl", { lv: l2, f: rowsF[l2], k: rw.path[l2].k }); }
			}
			if (rw.t === "head") return;
			colList.forEach(function (cl, ci) {
				var v = valueAt(rw.idx, cl.idx, cl.v);
				var dk = rw.t === "grand" || cl.t === "grand" ? "dataGrand" : rw.t === "sub" || rw.t === "subB" || cl.t === "sub" ? "dataSub" : "data";
				put(r, labelCols + ci, v, dk, { v: cl.v });
			});
		});
		// page filters (above the table)
		var pageCells = pages.map(function (p) {
			var label = "(All)";
			if (p.sel) { if (p.sel.length === 1) { var it = fieldItems(spec, recs, p.f).filter(function (x) { return x.k === p.sel[0]; })[0]; label = it ? labelOf(it.v, fmt, p.f) : "(blank)"; } else label = "(Multiple Items)"; }
			return [fields[p.f], label];
		});
		return {
			cells: cells, kinds: kinds, extra: cells.__x || {}, w: W, h: H, headerRows: headerRows, labelCols: labelCols,
			rowList: rowList, colList: colList, values: values, rowsF: rowsF, colsAll: colsAll, realCols: realCols, itemsOf: itemsOf, pages: pageCells,
			records: keep.length
		};
	}

	/* ---------- reading Excel's pivot parts ---------- */
	// O = the ooxml.js helpers (xml, kid, kids, att); returns {cache: {fields: [{name, shared: [values]}], source: {name | sheet, ref}}, records: [[...]]}
	function readCache(O, defXml, recXml) {
		var x = O.xml(defXml), cs = O.kid(x, "cacheSource"), ws = O.kid(cs, "worksheetSource");
		var source = ws ? { name: O.att(ws, "name") || null, sheet: O.att(ws, "sheet") || null, ref: O.att(ws, "ref") || null } : null;
		var fields = O.kids(O.kid(x, "cacheFields"), "cacheField").map(function (cf) {
			var si = O.kid(cf, "sharedItems"), shared = si ? si.c.map(itemValue) : [];
			return { name: O.att(cf, "name"), shared: shared, numFmtId: +(O.att(cf, "numFmtId") || 0), formula: O.att(cf, "formula") || null };
		});
		var recs = [];
		if (recXml) {
			var rx = O.xml(recXml);
			O.kids(rx, "r").forEach(function (r) {
				recs.push(r.c.map(function (e, i) { if (e.n === "x") { var f = fields[i]; return f ? f.shared[+(e.a.v || 0)] : null; } return itemValue(e); }));
			});
		}
		return { fields: fields, source: source, records: recs, refreshOnLoad: O.att(x, "refreshOnLoad") === "1", raw: defXml };
	}
	function itemValue(e) {
		var v = e.a.v;
		switch (e.n) {
			case "n": return +v;
			case "b": return v === "1" || v === "true";
			case "m": return null;
			case "e": return { e: v };
			case "d": var t = Date.parse(v + (/Z$|[+-]\d\d:?\d\d$/.test(v) ? "" : "Z")); return isFinite(t) ? t / 864e5 + 25569 : v;
			default: return v == null ? "" : String(v);
		}
	}
	function readTable(O, tx, cache) {
		var x = O.xml(tx), loc = O.kid(x, "location"), on = function (n, name, d) { var v = O.att(n, name); return v == null ? d : v === "1" || v === "true"; };
		var g = O.parseRange(O.att(loc, "ref"));
		var cf = cache.fields, spec = {
			name: O.att(x, "name"), cacheId: +O.att(x, "cacheId"), fields: cf.map(function (f) { return f.name; }), rows: [], cols: [], pages: [], values: [], items: {}, hidden: {}, sort: {}, subtotals: {},
			grandRows: on(x, "rowGrandTotals", true), grandCols: on(x, "colGrandTotals", true),
			form: on(x, "compact", true) ? "compact" : on(x, "outline", false) ? "outline" : "tabular",
			captions: { row: O.att(x, "rowHeaderCaption") || null, col: O.att(x, "colHeaderCaption") || null, grand: O.att(x, "grandTotalCaption") || null, data: O.att(x, "dataCaption") || null },
			dataOnRows: on(x, "dataOnRows", false),
			loc: g ? { r: g.s.r, c: g.s.c } : { r: 0, c: 0 }, g: g,
			first: { hr: +(O.att(loc, "firstHeaderRow") || 0), dr: +(O.att(loc, "firstDataRow") || 0), dc: +(O.att(loc, "firstDataCol") || 0) }
		};
		var st = O.kid(x, "pivotTableStyleInfo");
		spec.style = st ? { name: O.att(st, "name") || "PivotStyleLight16", rowStripes: O.att(st, "showRowStripes") === "1", colStripes: O.att(st, "showColStripes") === "1", rowHeaders: O.att(st, "showRowHeaders") !== "0", colHeaders: O.att(st, "showColHeaders") !== "0" } : { name: "PivotStyleLight16", rowHeaders: true, colHeaders: true };
		var pfs = O.kids(O.kid(x, "pivotFields"), "pivotField");
		pfs.forEach(function (pf, f) {
			var shared = cf[f] ? cf[f].shared : [], its = O.kids(O.kid(pf, "items"), "item").filter(function (i) { return !i.a.t; });
			if (its.length) {
				spec.items[f] = []; var hid = [];
				its.forEach(function (it) { var v = shared[+(it.a.x || 0)]; if (it.a.m === "1") return; spec.items[f].push(v); if (it.a.h === "1") hid.push(keyOf(v)); });
				if (hid.length) spec.hidden[f] = hid;
			}
			if (O.att(pf, "defaultSubtotal") === "0") spec.subtotals[f] = false;
			var stp = O.att(pf, "sortType");
			if (stp === "ascending" || stp === "descending") {
				var s = { dir: stp === "descending" ? "desc" : "asc", by: null };
				var ref = (O.kids(O.kid(O.kid(O.kid(pf, "autoSortScope"), "pivotArea"), "references"), "reference") || []).filter(function (r) { return r.a.field === "4294967294"; })[0];
				if (ref) { var xv = O.kid(ref, "x"); s.by = xv ? +(xv.a.v || 0) : 0; }
				spec.sort[f] = s;
			}
		});
		O.kids(O.kid(x, "rowFields"), "field").forEach(function (fl) { var v = +fl.a.x; if (v === -2) spec.dataOnRows = true; else spec.rows.push(v); });
		O.kids(O.kid(x, "colFields"), "field").forEach(function (fl) { spec.cols.push(+fl.a.x); });
		O.kids(O.kid(x, "pageFields"), "pageField").forEach(function (pg) {
			var f = +pg.a.fld, item = pg.a.item, sel = null;
			if (item != null && spec.items[f]) { var v = spec.items[f][+item]; sel = [keyOf(v)]; }
			else if (spec.hidden[f]) { var hset = {}; spec.hidden[f].forEach(function (k) { hset[k] = 1; }); sel = (spec.items[f] || []).map(keyOf).filter(function (k) { return !hset[k]; }); delete spec.hidden[f]; }
			spec.pages.push({ f: f, sel: sel });
		});
		var fnOf = { sum: "sum", count: "count", average: "average", max: "max", min: "min", product: "product", countNums: "countNums", stdDev: "stdDev", stdDevp: "stdDevp", "var": "var", varp: "varp" };
		O.kids(O.kid(x, "dataFields"), "dataField").forEach(function (df) {
			spec.values.push({ f: +df.a.fld, fn: fnOf[df.a.subtotal || "sum"] || "sum", name: df.a.name || null, numFmtId: df.a.numFmtId != null ? +df.a.numFmtId : null, showAs: df.a.showDataAs || null });
		});
		if (spec.dataOnRows) spec.cols = spec.cols.filter(function (c) { return c !== -2; });
		return spec;
	}

	/* ---------- writing the parts for a saved .xlsx ---------- */
	function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	function num(v) { var s = String(v); return /e/i.test(s) ? v.toPrecision(17).replace(/\.?0+e/, "e") : s; }
	function xmlVal(v) {
		if (blank(v)) return "<m/>";
		if (typeof v === "number") return '<n v="' + num(v) + '"/>';
		if (typeof v === "boolean") return '<b v="' + (v ? 1 : 0) + '"/>';
		if (v && v.e) return '<e v="' + esc(v.e) + '"/>';
		return '<s v="' + esc(v) + '"/>';
	}
	// which fields need shared items (every field on an axis or a page): returns per field the list of distinct values
	function sharedOf(spec, recs) {
		var axis = {}; spec.rows.concat(spec.cols, spec.pages.map(function (p) { return p.f; })).forEach(function (f) { if (f >= 0) axis[f] = 1; });
		return spec.fields.map(function (n, f) {
			if (!axis[f]) return null;
			var seen = {}, out = [];
			(spec.items[f] || []).forEach(function (v) { var k = keyOf(v); if (!seen[k]) { seen[k] = 1; out.push(v); } });
			recs.forEach(function (r) { var k = keyOf(r[f]); if (!seen[k]) { seen[k] = 1; out.push(blank(r[f]) ? null : r[f]); } });
			return out;
		});
	}
	function sharedItemsXml(list, recs, f) {
		if (!list) {   // no shared items: describe the values (Excel wants the types)
			var hasS = false, hasN = false, hasB = false, allInt = true, mn = Infinity, mx = -Infinity;
			recs.forEach(function (r) { var v = r[f]; if (blank(v)) hasB = true; else if (typeof v === "number") { hasN = true; if (v % 1) allInt = false; if (v < mn) mn = v; if (v > mx) mx = v; } else hasS = true; });
			var a = "";
			if (!hasS && hasN) a += ' containsSemiMixedTypes="0" containsString="0"';
			if (hasB) a += ' containsBlank="1"';
			if (hasN) a += (hasS ? ' containsMixedTypes="1"' : "") + ' containsNumber="1"' + (allInt ? ' containsInteger="1"' : "") + ' minValue="' + num(mn) + '" maxValue="' + num(mx) + '"';
			return "<sharedItems" + a + "/>";
		}
		var hasBlank = list.some(blank), nums = list.filter(function (v) { return typeof v === "number"; }), hasNum = nums.length > 0, hasStr = list.some(function (v) { return typeof v === "string" && v !== ""; });
		var mm = hasNum ? (nums.every(function (v) { return v % 1 === 0; }) ? ' containsInteger="1"' : "") + ' minValue="' + num(Math.min.apply(null, nums)) + '" maxValue="' + num(Math.max.apply(null, nums)) + '"' : "";
		var at = (hasNum && !hasStr ? ' containsSemiMixedTypes="0" containsString="0"' : "") + (hasBlank ? ' containsBlank="1"' : "") + (hasNum && hasStr ? ' containsMixedTypes="1"' : "") + (hasNum ? ' containsNumber="1"' + mm : "");
		return "<sharedItems" + at + ' count="' + list.length + '">' + list.map(xmlVal).join("") + "</sharedItems>";
	}
	function cacheXml(spec, recs, opt) {
		var shared = sharedOf(spec, recs);
		var src = spec.src && spec.src.name ? '<worksheetSource name="' + esc(spec.src.name) + '"/>' : '<worksheetSource ref="' + esc(spec.src.ref) + '" sheet="' + esc(spec.src.sheet) + '"/>';
		var def = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotCacheDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="' + (opt.recRid || "rId1") + '" refreshOnLoad="1" refreshedBy="MES Spreadsheet" refreshedDate="' + num(opt.now || 0) + '" createdVersion="8" refreshedVersion="8" minRefreshableVersion="3" recordCount="' + recs.length + '"><cacheSource type="worksheet">' + src + '</cacheSource><cacheFields count="' + spec.fields.length + '">' +
			spec.fields.map(function (n, f) { return '<cacheField name="' + esc(n == null || n === "" ? "Column" + (f + 1) : n) + '" numFmtId="0">' + sharedItemsXml(shared[f], recs, f) + "</cacheField>"; }).join("") + "</cacheFields></pivotCacheDefinition>";
		var idx = shared.map(function (list) { if (!list) return null; var m = {}; list.forEach(function (v, i) { m[keyOf(v)] = i; }); return m; });
		var rec = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotCacheRecords xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" count="' + recs.length + '">' +
			recs.map(function (r) { return "<r>" + spec.fields.map(function (n, f) { var v = r[f]; if (idx[f]) return '<x v="' + idx[f][keyOf(v)] + '"/>'; return xmlVal(v); }).join("") + "</r>"; }).join("") + "</pivotCacheRecords>";
		return { def: def, rec: rec, shared: shared };
	}
	// the table definition matching what compute() laid out (res), so Excel opens it as it is and refreshes it on load
	function tableXml(spec, recs, res, shared, opt) {
		opt = opt || {};
		var g = { s: { r: spec.loc.r, c: spec.loc.c }, e: { r: spec.loc.r + res.h - 1, c: spec.loc.c + res.w - 1 } };
		var ref = opt.rangeA1(g);
		var pos = shared.map(function (list) { if (!list) return null; var m = {}; list.forEach(function (v, i) { m[keyOf(v)] = i; }); return m; });
		var onAxis = {}; res.rowsF.forEach(function (f) { onAxis[f] = "axisRow"; }); res.realCols.forEach(function (f) { onAxis[f] = "axisCol"; }); spec.pages.forEach(function (p) { onAxis[p.f] = "axisPage"; });
		var isData = {}; res.values.forEach(function (v) { isData[v.f] = 1; });
		// items of a field: in display order of compute (itemsOf), then the rest
		var itemOrder = {};
		var pf = spec.fields.map(function (n, f) {
			var a = (onAxis[f] ? ' axis="' + onAxis[f] + '"' : "") + (isData[f] ? ' dataField="1"' : "") + ' showAll="0"';
			var s = spec.sort[f];
			if (s && onAxis[f] && onAxis[f] !== "axisPage") a += ' sortType="' + (s.dir === "desc" ? "descending" : "ascending") + '"';
			if (spec.subtotals[f] === false) a += ' defaultSubtotal="0"';
			if (!pos[f]) return "<pivotField" + a + "/>";
			var hid = {}; (spec.hidden[f] || []).forEach(function (k) { hid[k] = 1; });
			var order = [], seen = {};
			((res.itemsOf[f] || []).map(function (it) { return it.k; })).concat(shared[f].map(keyOf)).forEach(function (k) { if (!seen[k]) { seen[k] = 1; order.push(k); } });
			itemOrder[f] = order;
			var its = order.map(function (k) { return '<item' + (hid[k] ? ' h="1"' : "") + ' x="' + pos[f][k] + '"/>'; });
			if (spec.subtotals[f] !== false) its.push('<item t="default"/>');
			var scope = s && s.by != null && onAxis[f] !== "axisPage" ? '<autoSortScope><pivotArea dataOnly="0" outline="0" fieldPosition="0"><references count="1"><reference field="4294967294" count="1" selected="0"><x v="' + s.by + '"/></reference></references></pivotArea></autoSortScope>' : "";
			return "<pivotField" + a + '><items count="' + its.length + '">' + its.join("") + "</items>" + scope + "</pivotField>";
		});
		var ix = function (f, k) { return itemOrder[f] ? itemOrder[f].indexOf(k) : 0; };
		// rowItems: one <i> per row of the table body, with the indexes that changed from the row above (r = how many are repeated)
		var rowItems = [], prevPath = [];
		res.rowList.forEach(function (rw) {
			if (rw.t === "grand") { rowItems.push('<i t="grand"><x/></i>'); return; }
			if (rw.none) { rowItems.push("<i/>"); return; }
			var path = rw.path.map(function (it, l) { return ix(res.rowsF[l], it.k); }), same = 0;
			if (rw.t === "subB") { rowItems.push('<i t="default"' + (rw.lv ? ' r="' + rw.lv + '"' : "") + ">" + '<x v="' + path[rw.lv] + '"/></i>'); prevPath = []; return; }
			while (same < path.length - 1 && same < prevPath.length && path[same] === prevPath[same]) same++;
			var xs = path.slice(same).map(function (v) { return v ? '<x v="' + v + '"/>' : "<x/>"; }).join("");
			rowItems.push("<i" + (same ? ' r="' + same + '"' : "") + ">" + xs + "</i>");
			prevPath = path;
		});
		var colItems = [], prevC = [];
		var vi = res.colsAll.indexOf(-2);
		res.colList.forEach(function (cl) {
			if (cl.t === "grand") { colItems.push('<i t="grand"' + (vi >= 0 && cl.v ? ' i="' + cl.v + '"' : "") + "><x/></i>"); return; }
			var path = cl.path.map(function (it, l) { var f = res.colsAll[l]; return f === -2 ? it.v : ix(f, it.k); }), same = 0;
			if (cl.t === "sub") { colItems.push('<i t="default"' + (cl.lv ? ' r="' + cl.lv + '"' : "") + (vi >= 0 && cl.v ? ' i="' + cl.v + '"' : "") + '><x v="' + path[cl.lv] + '"/></i>'); prevC = []; return; }
			while (same < path.length - 1 && same < prevC.length && path[same] === prevC[same]) same++;
			var xs = path.slice(same).map(function (v) { return v ? '<x v="' + v + '"/>' : "<x/>"; }).join("");
			colItems.push("<i" + (same ? ' r="' + same + '"' : "") + (vi >= 0 && cl.v ? ' i="' + cl.v + '"' : "") + ">" + xs + "</i>");
			prevC = path;
		});
		if (!colItems.length) colItems.push("<i/>");
		var fhr = res.realCols.length ? 1 : 0, fdr = res.headerRows, fdc = res.labelCols;
		var cap = spec.captions || {}, form = spec.form || "compact";
		var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<pivotTableDefinition xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" name="' + esc(spec.name || "PivotTable1") + '" cacheId="' + spec.cacheId + '" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="' + esc(cap.data || "Values") + '"' +
			(cap.row ? ' rowHeaderCaption="' + esc(cap.row) + '"' : "") + (cap.col ? ' colHeaderCaption="' + esc(cap.col) + '"' : "") + (cap.grand ? ' grandTotalCaption="' + esc(cap.grand) + '"' : "") +
			(spec.grandRows === false ? ' rowGrandTotals="0"' : "") + (spec.grandCols === false ? ' colGrandTotals="0"' : "") +
			' updatedVersion="8" minRefreshableVersion="3" useAutoFormatting="1" itemPrintTitles="1" createdVersion="8" indent="0"' + (form === "compact" ? ' outline="1" outlineData="1"' : form === "outline" ? ' compact="0" compactData="0" outline="1" outlineData="1"' : ' compact="0" compactData="0" gridDropZones="1"') + ' multipleFieldFilters="0">';
		var body = '<location ref="' + ref + '" firstHeaderRow="' + fhr + '" firstDataRow="' + fdr + '" firstDataCol="' + fdc + '"' + (spec.pages.length ? ' rowPageCount="' + spec.pages.length + '" colPageCount="1"' : "") + "/>" +
			'<pivotFields count="' + pf.length + '">' + pf.join("") + "</pivotFields>" +
			(res.rowsF.length ? '<rowFields count="' + res.rowsF.length + '">' + res.rowsF.map(function (f) { return '<field x="' + f + '"/>'; }).join("") + "</rowFields>" : "") +
			'<rowItems count="' + rowItems.length + '">' + rowItems.join("") + "</rowItems>" +
			(res.colsAll.length ? '<colFields count="' + res.colsAll.length + '">' + res.colsAll.map(function (f) { return '<field x="' + f + '"/>'; }).join("") + "</colFields>" : "") +
			'<colItems count="' + colItems.length + '">' + colItems.join("") + "</colItems>" +
			(spec.pages.length ? '<pageFields count="' + spec.pages.length + '">' + spec.pages.map(function (p) { var it = p.sel && p.sel.length === 1 && itemOrder[p.f] ? itemOrder[p.f].indexOf(p.sel[0]) : -1; return '<pageField fld="' + p.f + '"' + (it >= 0 ? ' item="' + it + '"' : "") + ' hier="-1"/>'; }).join("") + "</pageFields>" : "") +
			(res.values.length ? '<dataFields count="' + res.values.length + '">' + res.values.map(function (v) { return '<dataField name="' + esc(v.name) + '" fld="' + v.f + '"' + (v.fn !== "sum" ? ' subtotal="' + v.fn + '"' : "") + ' baseField="0" baseItem="0"' + (v.numFmtId != null ? ' numFmtId="' + v.numFmtId + '"' : "") + "/>"; }).join("") + "</dataFields>" : "") +
			'<pivotTableStyleInfo name="' + esc(spec.style && spec.style.name || "PivotStyleLight16") + '" showRowHeaders="1" showColHeaders="1" showRowStripes="' + (spec.style && spec.style.rowStripes ? 1 : 0) + '" showColStripes="' + (spec.style && spec.style.colStripes ? 1 : 0) + '" showLastColumn="1"/>';
		// page fields with several items chosen: the others are hidden items of that field
		if (spec.pages.some(function (p) { return p.sel && p.sel.length > 1; })) {
			spec.pages.forEach(function (p) {
				if (!(p.sel && p.sel.length > 1) || !itemOrder[p.f]) return;
				var keepK = {}; p.sel.forEach(function (k) { keepK[k] = 1; });
				var fi = p.f, n = 0;
				pf[fi] = pf[fi].replace(/<item x="(\d+)"\/>/g, function (m, xv) { var k = itemOrder[fi][n++]; return keepK[k] ? m : '<item h="1" x="' + xv + '"/>'; });
			});
			body = body.replace(/<pivotFields count="\d+">[\s\S]*?<\/pivotFields>/, '<pivotFields count="' + pf.length + '">' + pf.join("") + "</pivotFields>");
		}
		// Excel adds a "Values" caption row above the headers unless hideValuesRow is on (our layout never has that row)
		body += '<extLst><ext uri="{962EF5D1-5CA2-4c93-8EF4-DBF5C05439D2}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:pivotTableDefinition hideValuesRow="1" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"/></ext></extLst>';
		return { xml: head + body + "</pivotTableDefinition>", ref: ref, g: g };
	}

	/* ---------- a pivot style's look for a cell kind (approximation of Excel's built-in PivotStyleLight/Medium/Dark 1-28) ---------- */
	function styleLook(name, kind, lv, T) {
		var m = /^PivotStyle(Light|Medium|Dark)(\d+)$/.exec(name || "PivotStyleLight16") || [0, "Light", "16"];
		var fam = m[1], n = +m[2], ai = (n - 1) % 7, grp = Math.floor((n - 1) / 7);
		var acc = ai === 0 ? (T ? T.key("dk1") : "000000") : (T ? T.key("accent" + ai) : "4472C4");
		var tint = function (t) { return T ? T.t(ai === 0 ? "dk1" : "accent" + ai, t) : acc; };
		var thin = function (c) { return { w: 1, st: "thin", c: c }; }, dbl = function (c) { return { w: 3, st: "double", c: c }; };
		var head = kind === "rowCap" || kind === "colCap" || kind === "colHead" || kind === "valHead" || kind === "corner" || kind === "colGrand" || kind === "colSub";
		var grand = kind === "grand" || kind === "grandLbl" || kind === "dataGrand";
		var subL = kind === "subLbl" || kind === "subB";
		var L = {};
		if (fam === "Light") {
			if (head) { L.b = true; if (grp === 1) { L.fill = { c: acc }; L.color = "FFFFFF"; } else if (grp >= 2) { L.bd = { b: thin(acc) }; if (grp === 3) L.fill = { c: tint(0.8) }; } else L.bd = { b: thin(acc) }; }
			if (grand) { L.b = true; L.bd = { t: grp === 1 ? dbl(acc) : thin(acc) }; if (grp === 2) L.bd = { t: dbl(acc) }; }
			if (subL || (kind === "dataSub")) L.b = true;
			if (kind === "subLbl" && grp === 2 && !lv) L.bd = { t: thin(tint(0.4)) };
		} else if (fam === "Medium") {
			if (head) { L.b = true; L.fill = { c: acc }; L.color = "FFFFFF"; }
			if (grand) { L.b = true; L.fill = { c: tint(0.6) }; L.bd = { t: dbl(acc) }; }
			if (subL || kind === "dataSub") { L.b = true; L.fill = { c: tint(0.8) }; }
		} else {
			if (head) { L.b = true; L.fill = { c: T ? (ai === 0 ? "000000" : T.t("accent" + ai, -0.5)) : "1F3864" }; L.color = "FFFFFF"; }
			if (grand) { L.b = true; L.fill = { c: T ? (ai === 0 ? "000000" : T.t("accent" + ai, -0.5)) : "1F3864" }; L.color = "FFFFFF"; }
			if (subL || kind === "dataSub") { L.b = true; L.fill = { c: tint(0.4) }; L.color = "FFFFFF"; }
			if (kind === "lbl" || kind === "data") L.fill = { c: tint(0.8) };
		}
		return Object.keys(L).length ? L : null;
	}

	var api = { FN: FN, FN_LIST: FN_LIST, keyOf: keyOf, cmpVals: cmpVals, agg: agg, valueName: valueName, fieldItems: fieldItems, compute: compute, readCache: readCache, readTable: readTable, itemValue: itemValue, cacheXml: cacheXml, tableXml: tableXml, sharedOf: sharedOf, styleLook: styleLook };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESPivot = api;
})(typeof window !== "undefined" ? window : this);

/* MESXLCrypt: opens password-protected Office files (.xlsx / .xlsm / .docx ...) in the device.
   An encrypted Office file is an OLE "compound file" (CFB) holding EncryptionInfo + EncryptedPackage; inside is the normal zip.
   Agile encryption (Excel 2010 and later): SHA-512 (or the hash the file names), spin count 100,000, AES-CBC per 4096-byte segment.
   Standard encryption (Excel 2007): SHA-1, 50,000 spins, AES-ECB.
   Web Crypto only: AES-CBC always strips padding, so rawCbc() adds one extra block that decrypts to valid padding,
   and ECB is CBC with IV 0, then each block XORed back with the ciphertext block before it.
   Works in the page and in node (globalThis.crypto). Tests: node tool_apps_src/excel-tests.js */
(function (root, factory) {
	if (typeof module === "object" && module.exports) module.exports = factory();
	else root.MESXLCrypt = factory();
}(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var C = typeof crypto !== "undefined" ? crypto : (typeof globalThis !== "undefined" && globalThis.crypto) || null;
	var SIG = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

	function isCfb(u8) { for (var i = 0; i < 8; i++) if (u8[i] !== SIG[i]) return false; return u8.length >= 512; }

	/* ---------- compound file (CFB) reader: just enough to get streams by name ---------- */
	function readCfb(u8) {
		if (!isCfb(u8)) throw new Error("not a compound file");
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
		var u16 = function (o) { return dv.getUint16(o, true); }, u32 = function (o) { return dv.getUint32(o, true); };
		var ss = 1 << u16(30), mss = 1 << u16(32), nFat = u32(44), dir0 = u32(48), cutoff = u32(56) || 4096, mfat0 = u32(60), difat0 = u32(68);
		var sec = function (n) { return 512 + n * ss; };   // v3 (512) and v4 (4096): header occupies sector -1
		if (ss === 4096) sec = function (n) { return (n + 1) * ss; };
		var END = 0xFFFFFFFE, FREE = 0xFFFFFFFF;
		// FAT sector list from the header DIFAT and its chain
		var fatSecs = [];
		for (var i = 0; i < 109 && fatSecs.length < nFat; i++) { var s = u32(76 + i * 4); if (s !== FREE) fatSecs.push(s); }
		var d = difat0, guard = 0;
		while (d !== END && d !== FREE && fatSecs.length < nFat && guard++ < 100000) {
			var per = ss / 4 - 1;
			for (var j = 0; j < per && fatSecs.length < nFat; j++) { var v = u32(sec(d) + j * 4); if (v !== FREE) fatSecs.push(v); }
			d = u32(sec(d) + per * 4);
		}
		var fat = [];
		fatSecs.forEach(function (fs) { var o = sec(fs); for (var k = 0; k < ss / 4 && o + k * 4 + 4 <= u8.length; k++) fat.push(u32(o + k * 4)); });
		function chain(start, table) {
			var out = [], n = start, g = 0;
			while (n !== END && n !== FREE && n < table.length + 1 && g++ < 10000000) { out.push(n); n = table[n]; if (n === undefined) break; }
			return out;
		}
		function readChain(start, size) {
			var ids = chain(start, fat), buf = new Uint8Array(ids.length * ss), p = 0;
			ids.forEach(function (id) { var o = sec(id); buf.set(u8.subarray(o, Math.min(o + ss, u8.length)), p); p += ss; });
			return size == null ? buf : buf.subarray(0, size);
		}
		// directory
		var dir = readChain(dir0), ents = [];
		var ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
		for (var e = 0; e + 128 <= dir.length; e += 128) {
			var nl = ddv.getUint16(e + 64, true), type = dir[e + 66];
			if (!type || nl < 2) { ents.push(null); continue; }
			var name = ""; for (var c = 0; c < nl / 2 - 1; c++) name += String.fromCharCode(ddv.getUint16(e + c * 2, true));
			ents.push({ name: name, type: type, start: ddv.getUint32(e + 116, true), size: ddv.getUint32(e + 120, true) });
		}
		var rootEnt = ents[0], mini = null, mfat = null;
		function miniStream() {
			if (mini) return;
			mini = readChain(rootEnt.start, rootEnt.size);
			mfat = []; var mb = readChain(mfat0), md = new DataView(mb.buffer, mb.byteOffset, mb.byteLength);
			for (var q = 0; q + 4 <= mb.length; q += 4) mfat.push(md.getUint32(q, true));
		}
		return {
			names: ents.filter(Boolean).map(function (x) { return x.name; }),
			get: function (nm) {
				var en = ents.find(function (x) { return x && x.type === 2 && x.name === nm; });
				if (!en) return null;
				if (en.size < cutoff) {
					miniStream();
					var ids = chain(en.start, mfat), out = new Uint8Array(ids.length * mss);
					ids.forEach(function (id, k) { out.set(mini.subarray(id * mss, id * mss + mss), k * mss); });
					return out.subarray(0, en.size);
				}
				return readChain(en.start, en.size);
			}
		};
	}

	/* what kind of file: "agile" / "standard" / "xls" (old binary workbook, password not supported) / null */
	function kind(u8) {
		if (!u8 || !isCfb(u8)) return null;
		var cf; try { cf = readCfb(u8); } catch (e) { return null; }
		var info = cf.get("EncryptionInfo");
		if (info && cf.get("EncryptedPackage")) {
			var maj = info[0] | info[1] << 8, min = info[2] | info[3] << 8;
			if (maj === 4 && min === 4) return "agile";
			if (min === 2 && (maj === 2 || maj === 3 || maj === 4)) return "standard";
			return "unknown";
		}
		var wbk = cf.get("Workbook") || cf.get("Book");
		if (wbk && xlsHasPassword(wbk)) return "xls";
		return null;
	}
	// BIFF8: a FILEPASS record (0x002F) in the globals before the first BOUNDSHEET / EOF
	function xlsHasPassword(b) {
		for (var p = 0, n = 0; p + 4 <= b.length && n < 400; n++) {
			var t = b[p] | b[p + 1] << 8, l = b[p + 2] | b[p + 3] << 8;
			if (t === 0x2F) return true;
			if (t === 0x0A || t === 0x85) return false;
			p += 4 + l;
		}
		return false;
	}

	/* ---------- helpers ---------- */
	function cat() { var n = 0, a = arguments, i; for (i = 0; i < a.length; i++) n += a[i].length; var o = new Uint8Array(n), p = 0; for (i = 0; i < a.length; i++) { o.set(a[i], p); p += a[i].length; } return o; }
	function le32(n) { return new Uint8Array([n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255]); }
	function utf16(s) { var o = new Uint8Array(s.length * 2); for (var i = 0; i < s.length; i++) { o[i * 2] = s.charCodeAt(i) & 255; o[i * 2 + 1] = s.charCodeAt(i) >> 8; } return o; }
	function b64(s) {
		if (typeof atob === "function") { var bin = atob(s), o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
		return new Uint8Array(Buffer.from(s, "base64"));
	}
	function fit(h, n, padByte) { if (h.length >= n) return h.subarray(0, n); var o = new Uint8Array(n).fill(padByte); o.set(h); return o; }
	function same(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
	var HASH = { SHA1: "SHA-1", "SHA-1": "SHA-1", SHA256: "SHA-256", "SHA-256": "SHA-256", SHA384: "SHA-384", "SHA-384": "SHA-384", SHA512: "SHA-512", "SHA-512": "SHA-512" };
	function digest(alg, data) { return C.subtle.digest(alg, data).then(function (b) { return new Uint8Array(b); }); }
	function spin(alg, h, count, onTick) {
		// H(i || H) count times; resolved in batches so the page stays responsive and can show progress
		var buf = new Uint8Array(4 + h.length), i = 0;
		return new Promise(function (resolve, reject) {
			function step() {
				var stop = Math.min(count, i + 2000), p = Promise.resolve(h);
				function one() {
					if (i >= stop) return p;
					var k = i++;
					p = p.then(function (cur) { if (buf.length !== 4 + cur.length) buf = new Uint8Array(4 + cur.length); buf[0] = k & 255; buf[1] = k >>> 8 & 255; buf[2] = k >>> 16 & 255; buf[3] = k >>> 24 & 255; buf.set(cur, 4); return digest(alg, buf); });
					return one();
				}
				one().then(function (cur) { h = cur; if (onTick) onTick(i / count); if (i >= count) resolve(h); else setTimeout(step, 0); }, reject);
			}
			step();
		});
	}
	function aesKey(raw) { return C.subtle.importKey("raw", raw, { name: "AES-CBC" }, false, ["encrypt", "decrypt"]); }
	// AES-CBC without padding
	function rawCbc(key, iv, data) {
		var n = data.length - data.length % 16;
		if (!n) return Promise.resolve(new Uint8Array(0));
		data = data.subarray(0, n);
		var last = data.subarray(n - 16, n), pad = new Uint8Array(16).fill(16);
		return C.subtle.encrypt({ name: "AES-CBC", iv: last }, key, pad).then(function (x) {
			return C.subtle.decrypt({ name: "AES-CBC", iv: iv }, key, cat(data, new Uint8Array(x).subarray(0, 16)));
		}).then(function (b) { return new Uint8Array(b); });
	}
	function rawEcb(key, data) {
		return rawCbc(key, new Uint8Array(16), data).then(function (p) {
			for (var i = 16; i < p.length; i++) p[i] ^= data[i - 16];
			return p;
		});
	}
	function wrong() { var e = new Error("wrong password"); e.code = "password"; return e; }
	function pkgSize(pkg) { return pkg[0] + pkg[1] * 256 + pkg[2] * 65536 + pkg[3] * 16777216 + (pkg[4] + pkg[5] * 256) * 4294967296; }

	/* ---------- Agile ---------- */
	function attrs(xml, tag) {
		var m = new RegExp("<(?:[\\w]+:)?" + tag + "\\b([^>]*)>").exec(xml); if (!m) return null;
		var o = {}, re = /([\w:]+)\s*=\s*"([^"]*)"/g, a;
		while ((a = re.exec(m[1]))) o[a[1].replace(/^\w+:/, "")] = a[2];
		return o;
	}
	function agileInfo(info) {
		var xml = new TextDecoder("utf-8").decode(info.subarray(8)).replace(/^﻿/, "");
		var kd = attrs(xml, "keyData"), ek = attrs(xml, "encryptedKey");
		if (!kd || !ek) throw new Error("this file's encryption is not supported.");
		if (!/^AES$/i.test(ek.cipherAlgorithm || "AES") || !/CBC/i.test(ek.cipherChaining || "ChainingModeCBC")) throw new Error("this file's encryption (" + ek.cipherAlgorithm + ") is not supported.");
		return {
			kd: { salt: b64(kd.saltValue), hash: HASH[kd.hashAlgorithm] || "SHA-512", bs: +kd.blockSize || 16, bits: +kd.keyBits || 256 },
			ek: { salt: b64(ek.saltValue), hash: HASH[ek.hashAlgorithm] || "SHA-512", bs: +ek.blockSize || 16, bits: +ek.keyBits || 256, spin: +ek.spinCount || 100000,
				vin: b64(ek.encryptedVerifierHashInput), vhash: b64(ek.encryptedVerifierHashValue), key: b64(ek.encryptedKeyValue) }
		};
	}
	var BK_VIN = new Uint8Array([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]), BK_VHASH = new Uint8Array([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]), BK_KEY = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);
	function agile(cf, info, password, onProgress) {
		var I = agileInfo(info), ek = I.ek, kd = I.kd, nk = ek.bits / 8, H;
		return digest(ek.hash, cat(ek.salt, utf16(password))).then(function (h0) {
			return spin(ek.hash, h0, ek.spin, function (f) { if (onProgress) onProgress(f * 0.85); });
		}).then(function (h) {
			H = h;
			return Promise.all([BK_VIN, BK_VHASH, BK_KEY].map(function (bk) { return digest(ek.hash, cat(H, bk)).then(function (x) { return aesKey(fit(x, nk, 0x36)); }); }));
		}).then(function (keys) {
			var iv = fit(ek.salt, ek.bs, 0x36);
			return Promise.all([rawCbc(keys[0], iv, ek.vin), rawCbc(keys[1], iv, ek.vhash), rawCbc(keys[2], iv, ek.key)]);
		}).then(function (r) {
			var vin = r[0].subarray(0, ek.salt.length);
			return digest(ek.hash, vin).then(function (hv) {
				if (!same(hv, r[1].subarray(0, hv.length))) throw wrong();
				return aesKey(r[2].subarray(0, kd.bits / 8));
			});
		}).then(function (key) {
			var pkg = cf.get("EncryptedPackage"), size = pkgSize(pkg), data = pkg.subarray(8), SEG = 4096, segs = Math.ceil(data.length / SEG);
			var out = new Uint8Array(segs * SEG), done = 0;
			function seg(i) {
				var part = data.subarray(i * SEG, Math.min((i + 1) * SEG, data.length));
				return digest(kd.hash, cat(kd.salt, le32(i))).then(function (h) { return rawCbc(key, fit(h, kd.bs, 0x36), part); })
					.then(function (p) { out.set(p, i * SEG); done++; if (onProgress && done % 64 === 0) onProgress(0.85 + 0.15 * done / segs); });
			}
			// a few segments at a time
			var next = 0;
			function worker() { if (next >= segs) return Promise.resolve(); var i = next++; return seg(i).then(worker); }
			var ws = []; for (var w = 0; w < 8; w++) ws.push(worker());
			return Promise.all(ws).then(function () { return out.subarray(0, Math.min(size, out.length)); });
		});
	}

	/* ---------- Standard ---------- */
	function standard(cf, info, password, onProgress) {
		var dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
		var hsz = dv.getUint32(8, true), h = 12, alg = dv.getUint32(h + 8, true), bits = dv.getUint32(h + 16, true);
		if (alg && alg !== 0x660E && alg !== 0x660F && alg !== 0x6610) throw new Error("this file uses RC4 encryption, which is not supported. In Excel, save it again with a password (AES).");
		if (!bits) bits = 128;
		var v = h + hsz, saltSize = dv.getUint32(v, true), salt = info.subarray(v + 4, v + 4 + saltSize);
		var ever = info.subarray(v + 4 + saltSize, v + 20 + saltSize), evhash = info.subarray(v + 24 + saltSize, v + 56 + saltSize);
		var key;
		return digest("SHA-1", cat(salt, utf16(password))).then(function (h0) {
			return spin("SHA-1", h0, 50000, function (f) { if (onProgress) onProgress(f * 0.85); });
		}).then(function (hh) { return digest("SHA-1", cat(hh, le32(0))); }).then(function (hf) {
			var b1 = new Uint8Array(64).fill(0x36), b2 = new Uint8Array(64).fill(0x5c);
			for (var i = 0; i < hf.length; i++) { b1[i] ^= hf[i]; b2[i] ^= hf[i]; }
			return Promise.all([digest("SHA-1", b1), digest("SHA-1", b2)]);
		}).then(function (x) { return aesKey(cat(x[0], x[1]).subarray(0, bits / 8)); }).then(function (k) {
			key = k;
			return Promise.all([rawEcb(key, ever), rawEcb(key, evhash)]);
		}).then(function (r) {
			return digest("SHA-1", r[0]).then(function (hv) { if (!same(hv, r[1].subarray(0, 20))) throw wrong(); });
		}).then(function () {
			var pkg = cf.get("EncryptedPackage"), size = pkgSize(pkg);
			return rawEcb(key, pkg.subarray(8)).then(function (p) { if (onProgress) onProgress(1); return p.subarray(0, Math.min(size, p.length)); });
		});
	}


	/* ---------- writing: Agile encryption (what Excel 2010+ writes) inside a new compound file ---------- */
	// raw AES-CBC encrypt of data whose length is a multiple of 16 (Web Crypto adds a padding block: drop it)
	function rawCbcEnc(key, iv, data) { return C.subtle.encrypt({ name: "AES-CBC", iv: iv }, key, data).then(function (b) { return new Uint8Array(b).subarray(0, data.length); }); }
	function pad16(u) { var n = Math.ceil(u.length / 16) * 16 || 16; if (n === u.length) return u; var o = new Uint8Array(n); o.set(u); return o; }
	function rnd(n) { var o = new Uint8Array(n); C.getRandomValues(o); return o; }
	function b64e(u) {
		if (typeof btoa === "function") { var s = ""; for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
		return Buffer.from(u).toString("base64");
	}
	var BK_HMK = new Uint8Array([0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6]), BK_HMV = new Uint8Array([0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33]);
	// the \x06DataSpaces streams Office writes next to an encrypted package (fixed content, MS-OFFCRYPTO 2.1)
	var DS = {
		Version: "PAAAAE0AaQBjAHIAbwBzAG8AZgB0AC4AQwBvAG4AdABhAGkAbgBlAHIALgBEAGEAdABhAFMAcABhAGMAZQBzAAEAAAABAAAAAQAAAA==",
		DataSpaceMap: "CAAAAAEAAABoAAAAAQAAAAAAAAAgAAAARQBuAGMAcgB5AHAAdABlAGQAUABhAGMAawBhAGcAZQAyAAAAUwB0AHIAbwBuAGcARQBuAGMAcgB5AHAAdABpAG8AbgBEAGEAdABhAFMAcABhAGMAZQAAAA==",
		Space: "CAAAAAEAAAAyAAAAUwB0AHIAbwBuAGcARQBuAGMAcgB5AHAAdABpAG8AbgBUAHIAYQBuAHMAZgBvAHIAbQAAAA==",
		Primary: "WAAAAAEAAABMAAAAewBGAEYAOQBBADMARgAwADMALQA1ADYARQBGAC0ANAA2ADEAMwAtAEIARABEADUALQA1AEEANAAxAEMAMQBEADAANwAyADQANgB9AE4AAABNAGkAYwByAG8AcwBvAGYAdAAuAEMAbwBuAHQAYQBpAG4AZQByAC4ARQBuAGMAcgB5AHAAdABpAG8AbgBUAHIAYQBuAHMAZgBvAHIAbQAAAAEAAAABAAAAAQAAAAAAAAAAAAAAAAAAAAQAAAA="
	};
	/* encryptor(password, onProgress) -> Promise<{ encrypt(zipBytes) -> Promise<compound file bytes> }>.
	   The slow part (100,000 SHA-512 rounds) runs once; every save after that only encrypts the data. */
	function encryptor(password, onProgress) {
		if (!C || !C.subtle) return Promise.reject(new Error("this device cannot encrypt files (no Web Crypto)."));
		var kdSalt = rnd(16), pwSalt = rnd(16), secret = rnd(32), vin = rnd(16), SPIN = 100000, st = {};
		return digest("SHA-512", cat(pwSalt, utf16(String(password)))).then(function (h0) {
			return spin("SHA-512", h0, SPIN, onProgress);
		}).then(function (H) {
			return Promise.all([BK_VIN, BK_VHASH, BK_KEY].map(function (bk) { return digest("SHA-512", cat(H, bk)).then(function (x) { return aesKey(fit(x, 32, 0x36)); }); }));
		}).then(function (keys) {
			return digest("SHA-512", vin).then(function (vh) {
				return Promise.all([rawCbcEnc(keys[0], pwSalt, vin), rawCbcEnc(keys[1], pwSalt, vh), rawCbcEnc(keys[2], pwSalt, secret), aesKey(secret)]);
			});
		}).then(function (r) {
			st.evin = r[0]; st.evh = r[1]; st.ekey = r[2]; st.key = r[3];
			return {
				encrypt: function (zip) {
					zip = zip instanceof Uint8Array ? zip : new Uint8Array(zip);
					var SEG = 4096, n = Math.ceil(zip.length / SEG) || 1, parts = new Array(n);
					var head = new Uint8Array(8); var L = zip.length; for (var i = 0; i < 8; i++) { head[i] = L % 256; L = Math.floor(L / 256); }
					function one(i) {
						return digest("SHA-512", cat(kdSalt, le32(i))).then(function (h) { return rawCbcEnc(st.key, h.subarray(0, 16), pad16(zip.subarray(i * SEG, Math.min((i + 1) * SEG, zip.length)))); }).then(function (c) { parts[i] = c; });
					}
					var next = 0;
					function worker() { if (next >= n) return Promise.resolve(); var i = next++; return one(i).then(worker); }
					var ws = []; for (var w = 0; w < 8; w++) ws.push(worker());
					var pkg, hmacKey = rnd(64);
					return Promise.all(ws).then(function () {
						pkg = cat.apply(null, [head].concat(parts));
						return C.subtle.importKey("raw", hmacKey, { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
					}).then(function (hk) { return C.subtle.sign("HMAC", hk, pkg); }).then(function (hv) {
						return Promise.all([digest("SHA-512", cat(kdSalt, BK_HMK)), digest("SHA-512", cat(kdSalt, BK_HMV))]).then(function (ivs) {
							return Promise.all([rawCbcEnc(st.key, ivs[0].subarray(0, 16), hmacKey), rawCbcEnc(st.key, ivs[1].subarray(0, 16), new Uint8Array(hv))]);
						});
					}).then(function (hm) {
						var a = ' saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512" saltValue="';
						var xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password" xmlns:c="http://schemas.microsoft.com/office/2006/keyEncryptor/certificate">' +
							'<keyData' + a + b64e(kdSalt) + '"/><dataIntegrity encryptedHmacKey="' + b64e(hm[0]) + '" encryptedHmacValue="' + b64e(hm[1]) + '"/>' +
							'<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password"><p:encryptedKey spinCount="' + SPIN + '"' + a + b64e(pwSalt) +
							'" encryptedVerifierHashInput="' + b64e(st.evin) + '" encryptedVerifierHashValue="' + b64e(st.evh) + '" encryptedKeyValue="' + b64e(st.ekey) + '"/></keyEncryptor></keyEncryptors></encryption>';
						var info = cat(new Uint8Array([4, 0, 4, 0, 0x40, 0, 0, 0]), new TextEncoder().encode(xml));
						return writeCfb([
							{ path: ["\u0006DataSpaces", "Version"], data: b64(DS.Version) },
							{ path: ["\u0006DataSpaces", "DataSpaceMap"], data: b64(DS.DataSpaceMap) },
							{ path: ["\u0006DataSpaces", "DataSpaceInfo", "StrongEncryptionDataSpace"], data: b64(DS.Space) },
							{ path: ["\u0006DataSpaces", "TransformInfo", "StrongEncryptionTransform", "\u0006Primary"], data: b64(DS.Primary) },
							{ path: ["EncryptionInfo"], data: info },
							{ path: ["EncryptedPackage"], data: pkg }
						]);
					});
				}
			};
		});
	}
	function encrypt(zip, password, onProgress) { return encryptor(password, onProgress).then(function (e) { return e.encrypt(zip); }); }

	/* compound file writer (version 3, 512-byte sectors): streams under 4096 bytes go into the mini stream */
	function writeCfb(files) {
		var END = 0xFFFFFFFE, FREE = 0xFFFFFFFF, FATSECT = 0xFFFFFFFD, DIFSECT = 0xFFFFFFFC, NONE = 0xFFFFFFFF;
		var root = { name: "Root Entry", type: 5, kids: [] }, all = [root];
		files.forEach(function (f) {
			var cur = root;
			f.path.forEach(function (nm, i) {
				var last = i === f.path.length - 1, k = cur.kids.find(function (x) { return x.name === nm; });
				if (!k) { k = { name: nm, type: last ? 2 : 1, kids: [], data: last ? f.data : null }; cur.kids.push(k); all.push(k); }
				cur = k;
			});
		});
		all.forEach(function (e, i) { e.id = i; });
		// mini stream and big streams
		var mini = [], miniFat = [], big = [];
		all.forEach(function (e) {
			if (e.type !== 2) return;
			if (e.data.length < 4096) {
				var n = Math.ceil(e.data.length / 64); e.start = e.data.length ? miniFat.length : END;
				for (var i = 0; i < n; i++) miniFat.push(i === n - 1 ? END : miniFat.length + 1);
				var padded = new Uint8Array(n * 64); padded.set(e.data); mini.push(padded);
			} else big.push(e);
		});
		var miniBytes = cat.apply(null, mini.length ? mini : [new Uint8Array(0)]);
		var dirSecs = Math.ceil(all.length * 128 / 512), mfSecs = Math.ceil(miniFat.length * 4 / 512), msSecs = Math.ceil(miniBytes.length / 512);
		var bigSecs = big.reduce(function (s, e) { return s + Math.ceil(e.data.length / 512); }, 0);
		var content = dirSecs + mfSecs + msSecs + bigSecs, F = 1, D = 0;
		for (var g = 0; g < 50; g++) { var nf = Math.ceil((content + F + D) / 128), nd = nf > 109 ? Math.ceil((nf - 109) / 127) : 0; if (nf === F && nd === D) break; F = nf; D = nd; }
		var total = F + D + content, fat = new Array(F * 128).fill(FREE), p = 0;
		for (var a = 0; a < F; a++) fat[p++] = FATSECT;
		for (a = 0; a < D; a++) fat[p++] = DIFSECT;
		function run(n) { var s = p; for (var q = 0; q < n; q++) { fat[p] = q === n - 1 ? END : p + 1; p++; } return n ? s : END; }
		var dirStart = run(dirSecs), mfStart = run(mfSecs), msStart = run(msSecs);
		big.forEach(function (e) { e.start = run(Math.ceil(e.data.length / 512)); });
		root.start = miniBytes.length ? msStart : END; root.size = miniBytes.length;
		all.forEach(function (e) { if (e.type === 2) e.size = e.data.length; });
		// red-black tree of each storage's children, ordered by name length then upper-case name (all black: readers do not check)
		function cmp(x, y) { if (x.name.length !== y.name.length) return x.name.length - y.name.length; var X = x.name.toUpperCase(), Y = y.name.toUpperCase(); return X < Y ? -1 : X > Y ? 1 : 0; }
		function tree(list) { if (!list.length) return NONE; var m = list.length >> 1, e = list[m]; e.left = tree(list.slice(0, m)); e.right = tree(list.slice(m + 1)); return e.id; }
		all.forEach(function (e) { e.child = tree(e.kids.slice().sort(cmp)); });
		var out = new Uint8Array(512 * (1 + total)), dv = new DataView(out.buffer);
		var at = function (s) { return 512 * (s + 1); };
		// header
		[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1].forEach(function (b, i) { out[i] = b; });
		dv.setUint16(24, 0x3E, true); dv.setUint16(26, 3, true); dv.setUint16(28, 0xFFFE, true); dv.setUint16(30, 9, true); dv.setUint16(32, 6, true);
		dv.setUint32(44, F, true); dv.setUint32(48, dirStart, true); dv.setUint32(56, 4096, true);
		dv.setUint32(60, mfSecs ? mfStart : END, true); dv.setUint32(64, mfSecs, true);
		dv.setUint32(68, D ? F : END, true); dv.setUint32(72, D, true);
		for (var h = 0; h < 109; h++) dv.setUint32(76 + h * 4, h < F ? h : FREE, true);
		// DIFAT sectors
		for (var d = 0; d < D; d++) {
			var o = at(F + d);
			for (var j = 0; j < 127; j++) { var idx = 109 + d * 127 + j; dv.setUint32(o + j * 4, idx < F ? idx : FREE, true); }
			dv.setUint32(o + 508, d === D - 1 ? END : F + d + 1, true);
		}
		// FAT
		for (var fi = 0; fi < fat.length; fi++) dv.setUint32(at(0) + fi * 4, fat[fi], true);
		// directory
		var dOff = at(dirStart);
		for (var e2 = 0; e2 < dirSecs * 4; e2++) {
			var b0 = dOff + e2 * 128, en = all[e2];
			dv.setUint32(b0 + 68, NONE, true); dv.setUint32(b0 + 72, NONE, true); dv.setUint32(b0 + 76, NONE, true);
			if (!en) continue;
			for (var c = 0; c < en.name.length; c++) dv.setUint16(b0 + c * 2, en.name.charCodeAt(c), true);
			dv.setUint16(b0 + 64, (en.name.length + 1) * 2, true);
			out[b0 + 66] = en.type; out[b0 + 67] = 1;
			dv.setUint32(b0 + 68, en.left == null ? NONE : en.left, true); dv.setUint32(b0 + 72, en.right == null ? NONE : en.right, true); dv.setUint32(b0 + 76, en.child, true);
			dv.setUint32(b0 + 116, en.type === 1 ? 0 : (en.start == null ? END : en.start), true); dv.setUint32(b0 + 120, en.type === 1 ? 0 : en.size || 0, true);
		}
		// mini FAT, mini stream, big streams
		for (var mf = 0; mf < mfSecs * 128; mf++) dv.setUint32(at(mfStart) + mf * 4, mf < miniFat.length ? miniFat[mf] : FREE, true);
		if (msSecs) out.set(miniBytes, at(msStart));
		big.forEach(function (e) { out.set(e.data, at(e.start)); });
		return out;
	}

	/* decrypt(bytes, password, onProgress(0..1)) -> Promise<zip bytes>; a wrong password rejects with err.code === "password" */
	function decrypt(u8, password, onProgress) {
		return Promise.resolve().then(function () {
			if (!C || !C.subtle) throw new Error("this device cannot decrypt files (no Web Crypto; the page must be opened over https).");
			var cf = readCfb(u8), info = cf.get("EncryptionInfo");
			if (!info || !cf.get("EncryptedPackage")) throw new Error("this file is not password-protected.");
			var k = kind(u8);
			if (k === "agile") return agile(cf, info, String(password), onProgress);
			if (k === "standard") return standard(cf, info, String(password), onProgress);
			throw new Error("this file's encryption is not supported.");
		});
	}

	/* sheet / workbook protection (no password needed to open): which sheets, read from the plain zip's XML text */
	function protectionNote(xmlBySheet, workbookXml) {
		var locked = [];
		Object.keys(xmlBySheet || {}).forEach(function (n) { if (/<sheetProtection\b[^>]*\bsheet="(1|true)"/.test(xmlBySheet[n])) locked.push(n); });
		return { sheets: locked, structure: !!(workbookXml && /<workbookProtection\b[^>]*\block(Structure|Windows)="(1|true)"/.test(workbookXml)) };
	}

	return { isCfb: isCfb, readCfb: readCfb, writeCfb: writeCfb, kind: kind, decrypt: decrypt, encrypt: encrypt, encryptor: encryptor, protectionNote: protectionNote, _rawCbc: rawCbc, _rawEcb: rawEcb };
}));

/* MES Spreadsheet Viewer & Editor (mes.fm/excel): open .xlsx / .xlsm / .xls / .ods / .csv / .tsv in the device, view them in a
 * virtualised grid (only the cells on screen exist in the page, so 100k-row files scroll smoothly), edit values and simple formulas
 * (our own evaluator in lib.js = MESXL; formulas with other functions keep the value saved in the file), find, sort / filter as a
 * view, add / delete rows, columns and sheets, undo / redo, save as .xlsx / .ods / .csv / .tsv, print, recent files + autosave in
 * IndexedDB. Files are read and written by SheetJS Community Edition (Apache-2.0), self-hosted in /main_js/sheetjs/ and loaded on
 * first open. Nothing is uploaded. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("xl");
	if (!root || !window.MESXL) return;
	var X = window.MESXL, KEY = "mes-excel:v1";
	var SHEETJS = "vendor/xlsx.full.min.js";
	var RH = 24, CHH = 24, MAXH = 12e6, ZM = 1;   // ZM = zoom (1 = 100%): rows, columns and cell text scale; headers stay put
	var S = { freeze: true, remember: true, zoom: 100, pckb: false };   // pckb = a PC keyboard on a Mac (key names)
	try { var sv = JSON.parse(localStorage.getItem(KEY)); if (sv) for (var k in S) if (sv[k] != null) S[k] = sv[k]; } catch (e) { /* ignore */ }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }

	var app = $("xl-app"), grid = $("xl-grid"), scroll = $("xl-scroll"), sizer = $("xl-sizer"), cellsEl = $("xl-cells"), ed = $("xl-ed"), fxin = $("xl-fxin"), nameBox = $("xl-name"), emptyEl = $("xl-empty");
	var lib = null;
	function loadLib() {
		if (window.XLSX) return Promise.resolve(window.XLSX);
		if (!lib) lib = new Promise(function (res, rej) {
			var s = document.createElement("script"); s.src = SHEETJS; s.async = true;
			s.onload = function () { if (window.XLSX) { X.ssf = window.XLSX.SSF; res(window.XLSX); } else rej(new Error("The spreadsheet library did not start.")); };
			s.onerror = function () { lib = null; rej(new Error("Could not load the spreadsheet library. Check your connection and try again.")); };
			document.head.appendChild(s);
		});
		return lib;
	}
	function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	function note(html, err) { var n = $("xl-note"); n.hidden = !html; n.innerHTML = html || ""; n.classList.toggle("is-err", !!err);
		// a locked tab hides the note: an error (a file that can't be opened) shows in the lock form instead
		var lm = err && curLocked() && document.querySelector("#xl-lockov .xl-pwmsg"); if (lm) { lm.className = "xl-pwmsg is-err"; lm.innerHTML = html; }
	}
	function download(blob, name) { var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }
	/* key names: on a Mac the page's Ctrl is Cmd, or the Windows key of a PC keyboard (tick in the Keys window) */
	function kMode() { return !/Mac|iPhone|iPad/.test(navigator.platform || "") ? "" : S.pckb ? "pc" : "mac"; }
	function kT(s) { return X.keyText(s, kMode()); }
	var kWas = new WeakMap();
	function paintKeyNames() {
		if (!kMode()) return;
		app.querySelectorAll("[title]").forEach(function (el) { if (el.id === "xl-undo" || el.id === "xl-autosave" || el.closest(".xl-kbg")) return; var w = kWas.get(el); if (w == null && /\bCtrl\b/.test(el.title)) kWas.set(el, w = el.title); if (w != null) el.title = kT(w); });
		app.querySelectorAll("[role=menuitem] > small").forEach(function (el) { var w = kWas.get(el); if (w == null && /\bCtrl\b/.test(el.textContent)) kWas.set(el, w = el.textContent); if (w != null) el.textContent = kT(w); });
	}
	function toast(msg) { msg = kT(msg); [].forEach.call(document.querySelectorAll(".tu-toast"), function (x) { x.remove(); }); var t = document.createElement("div"); t.className = "tu-toast tu-toast--show"; t.textContent = msg; document.body.appendChild(t); setTimeout(function () { t.remove(); }, Math.max(2600, msg.length * 55)); }
	var nf = function (n) { return Number(n).toLocaleString(); };

	/* ---------- state ---------- */
	var wb = null, file = null, si = 0, calc = null, nRows = 0, nCols = 0;
	var views = {};        // per sheet name: {sort, filters, rows (actual row indexes, header excluded), inv}
	var stale = {};        // "si:r:c" -> unknown function names (formulas that could not be worked out again after an edit)
	var sel = { ar: 0, ac: 0, fr: 0, fc: 0, mode: "" }, editing = null;
	var undo = [], redo = [];
	var colX = [0], NR = 0, NC = 0, base = 1, HW = 44, FR = RH, FC = 0, FW = 0;
	var hits = [], hitSet = null, hitIx = -1;
	var O = window.MESXLO, dver = 0;   // dver: bumped on every edit (conditional formatting statistics and charts are recomputed)
	if (S.showHidden == null) S.showHidden = false;
	if (S.objs == null) S.objs = true;

	function ws() { return wb.Sheets[wb.SheetNames[si]]; }
	function data() { var w = ws(); if (!w["!data"]) w["!data"] = []; return w["!data"]; }
	function view() { var v = views[wb.SheetNames[si]]; return v && v.rows ? v : null; }
	function isSF(v) { v = v || view(); return !!(v && v.rows && (v.sort || (v.filters && v.filters.length))); }   // a sort / filter view (not just hidden rows left out)
	function getCell(r, c) { var row = data()[r]; return row ? row[c] : undefined; }
	function sx(w) { w = w || ws(); return w && w["!mesx"] || null; }        // what ooxml.js read for this sheet (styles, tables, charts...)
	function pkgOf() { return wb && wb["!mespkg"] || null; }
	// frozen rows / columns: chosen here, else the file's pane, else the "header row" setting
	// (an .xlsx we could read follows its own panes; other files get the "header row" setting)
	function frzOf(w) { w = w || ws(); if (w["!mesfrz"]) return w["!mesfrz"]; var x = sx(w); if (x) return x.pane ? { r: x.pane.r, c: x.pane.c } : { r: 0, c: 0 }; return { r: S.freeze ? 1 : 0, c: 0 }; }
	function setFrozen() { var f = frzOf(); base = Math.max(0, Math.min(f.r | 0, 30)); FC = Math.max(0, Math.min(f.c | 0, 30)); }
	function rowHid(r) { var m = ws()["!rows"]; return !!(m && m[r] && m[r].hidden); }
	function colHid(c) { var cs = ws()["!cols"], o = cs && cs[c]; return !!(o && o.hidden); }
	function hiddenCounts(w) { w = w || ws(); var m = w["!rows"] || [], nr = 0, nc = 0; for (var i = 0; i < m.length; i++) if (m[i] && m[i].hidden) nr++; (w["!cols"] || []).forEach(function (o) { if (o && o.hidden) nc++; }); return { r: nr, c: nc }; }
	function isDark() { return document.body.classList.contains("dark-mode"); }

	/* ---------- display text ---------- */
	function fmtNum(v, z) {
		if (v < 0 && X.isClock(z)) return "########";   // like Excel: no time is earlier than midnight of day 0
		if (z && z !== "General" && window.XLSX) { try { return window.XLSX.SSF.format(z, v); } catch (e) { /* fall through */ } }
		return X.fmtGeneral(v);
	}
	// a format with a fill ("* "): the accounting format puts the $ at the left edge of the cell and the number at the right one -> [left, right]
	function fillParts(cell) {
		if (!cell || cell.t !== "n" || typeof cell.v !== "number" || !cell.z || cell.z.indexOf("*") < 0 || !window.XLSX) return null;
		var z = fillFmt[cell.z]; if (z === undefined) { var hit = false; z = cell.z.replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*(.)/g, function (m, ch) { if (ch !== " ") return m; hit = true; return '"\u0001"'; }); fillFmt[cell.z] = z = hit ? z : null; }
		if (!z) return null;
		try { var p = window.XLSX.SSF.format(z, cell.v).split("\u0001"); return p.length === 2 ? p : null; } catch (e) { return null; }
	}
	var fillFmt = {}, mctx = null;
	// a number too wide for its cell shows ####, like Excel: half of a number reads as a different number
	function tooWide(t, w, L) {
		if (t.length * 5 * ZM * ((L && L.sz || 11) / 11) < w - 10) return false;
		if (!mctx) mctx = document.createElement("canvas").getContext("2d");
		mctx.font = (L && L.b ? "700 " : "") + (14.2 * ZM * ((L && L.sz) || 11) / 11).toFixed(1) + "px Calibri, Carlito, 'MES Calibri', sans-serif";
		return mctx.measureText(t.trim()).width > w - 1;
	}
	function disp(cell) {
		if (!cell) return "";
		if (cell.w != null && !(cell.w === "" && cell.t === "n" && cell.v < 0)) return cell.w;   // SheetJS reads a time before midnight as ""
		var t;
		switch (cell.t) {
			case "n": t = typeof cell.v === "number" ? fmtNum(cell.v, cell.z) : ""; break;
			case "b": t = cell.v ? "TRUE" : "FALSE"; break;
			case "e": t = X.ERRCODE[cell.v] || "#VALUE!"; break;
			case "s": case "str": t = cell.v == null ? "" : String(cell.v); break;
			case "d": t = cell.v instanceof Date ? cell.v.toISOString().slice(0, 10) : String(cell.v); break;
			default: t = "";
		}
		cell.w = t;
		return t;
	}
	function editText(cell) {
		if (!cell) return "";
		if (cell.f) return "=" + cell.f;
		if (cell.sp && wb) { var C = ensureCalc(), k = C.spilledBy[si + ":" + actualRow(sel.ar) + ":" + sel.ac], p = k && k.split(":"), an = p && C.getCell(+p[0], +p[1], +p[2]); if (an && an.f) return "=" + an.f; }
		if (cell.t === "n" && typeof cell.v === "number") {
			if (cell.z && /%/.test(cell.z) && !/"[^"]*%/.test(cell.z)) return X.fmtGeneral(+(cell.v * 100).toPrecision(15)) + "%";
			if (cell.z && /[dy]/i.test(cell.z.replace(/"[^"]*"/g, "")) && !/\[/.test(cell.z) && window.XLSX) { try { return window.XLSX.SSF.format("yyyy-mm-dd", cell.v) + (cell.v % 1 ? " " + window.XLSX.SSF.format("hh:mm:ss", cell.v) : ""); } catch (e) { /* ignore */ } }
			if (cell.z && X.isTimeFmt(cell.z) && window.XLSX && cell.v >= 0) { try { return window.XLSX.SSF.format(cell.v >= 1 ? "[h]:mm:ss" : /AM\/PM|A\/P/i.test(cell.z) ? "h:mm:ss AM/PM" : "h:mm:ss", cell.v); } catch (e) { /* fall through */ } }   // like Excel: 8:59:00 AM, not 0.3743...
			return String(cell.v);
		}
		if (cell.t === "s" && /^(=|'|[-+$(]?\d|TRUE$|FALSE$)/i.test(String(cell.v)) && X.parseInput(String(cell.v)).t !== "s") return "'" + cell.v;
		return disp(cell);
	}
	function fillOf(cell) {
		var s = cell && cell.s;
		if (!s || s.patternType !== "solid" || !s.fgColor || !s.fgColor.rgb) return "";
		var rgb = String(s.fgColor.rgb).slice(-6);
		return /^[0-9a-f]{6}$/i.test(rgb) && rgb.toUpperCase() !== "FFFFFF" ? "#" + rgb : "";
	}
	/* ---------- cell styles: the file's own formatting, Excel tables, conditional formatting ---------- */
	var cssCache = {};
	function xfLook(i) { var p = pkgOf(); var xf = p && i ? p.styles.xfs[i] : null; return xf && Object.keys(xf.look).length ? xf.look : null; }
	function cfCtx() {
		var d = data(), name = wb.SheetNames[si];
		var get = function (sheet, r, c) { var w = sheet && sheet !== name ? wb.Sheets[sheet] : ws(); if (!w) return null; var row = (w["!data"] || [])[r]; var v = X.cellValue(row ? row[c] : undefined); return v == null ? 0 : v; };
		return {
			value: function (r, c) { var row = d[r], v = X.cellValue(row ? row[c] : undefined); return X.isErr(v) ? null : v; },
			text: function (r, c) { var row = d[r]; return disp(row ? row[c] : undefined); },
			isErr: function (r, c) { var row = d[r], cl = row && row[c]; return !!(cl && cl.t === "e"); },
			stats: function (rule) { if (rule.__v !== dver) { rule.__v = dver; rule.__st = O.ruleStats(rule, this.value); } return rule.__st; },
			evalF: function (f, dr, dc) {
				if (f == null) return null;
				var src = O.shiftFormula(f, dr, dc), k = src;
				var c = this.__c || (this.__c = {}); if (k in c) return c[k];
				var out; try { out = X.calc(src, get, name); if (X.isErr(out)) out = null; } catch (e) { out = /^-?\d+(\.\d+)?$/.test(f) ? +f : String(f).replace(/^"|"$/g, ""); }
				return (c[k] = out);
			}
		};
	}
	var cfc = null, cfcV = -1, cfcS = -1;
	// -> {css: {css, fill, ha, wrap, va}, bar, fmtColor} | null for cell (ar, c)
	function styleAt(ar, c, cell) {
		var x = sx(), w = ws(), L = null, key = null, nt = w["!mestables"], mcf = w["!mescf"], cfs = null, ml = cell && cell.ml;
		if (x) {
			var xs = cell && cell.xs != null ? cell.xs : (x.rowXf[ar] != null ? x.rowXf[ar] : x.colXf[c]);
			L = xs ? xfLook(xs) : null; key = xs ? "x" + xs : "";
			for (var i = 0; i < x.tables.length; i++) { var t = x.tables[i]; if (t.els && ar >= t.g.s.r && ar <= t.g.e.r && c >= t.g.s.c && c <= t.g.e.c) { L = O.mergeLook(O.tableLook(t, ar, c, t.els), L); key = null; break; } }
			if (x.cf.length) cfs = x.cf;
		} else { var f = fillOf(cell); if (f) L = { fill: { c: f.slice(1) } }; key = f ? "f" + f : ""; }
		var pvl = w["!mespiv"]; if (pvl && pvl.length && ar != null) { var pvA = pivotAt(ar, c); if (pvA) { var PL = pvLook(pvA, ar, c); if (PL) { L = O.mergeLook(PL, L); key = null; } } }
		if (nt && nt.length) for (var j = 0; j < nt.length; j++) { var t2 = nt[j]; if (ar >= t2.g.s.r && ar <= t2.g.e.r && c >= t2.g.s.c && c <= t2.g.e.c) { L = O.mergeLook(O.tableLook(t2, ar, c, tableEls(t2)), L); key = null; break; } }
		if (ml) { L = withMl(L, ml); key = null; }
		if (mcf && mcf.length) cfs = cfs ? cfs.concat(mcf) : mcf;
		if (cfs && ar != null) {
			if (!cfc || cfcV !== dver || cfcS !== si) { cfc = cfCtx(); cfcV = dver; cfcS = si; }
			var res = O.cfFor(cfs, ar, c, cfc);
			if (res) { if (res.look) { L = O.mergeLook(L, res.look); key = null; } if (res.bar) { key = null; return { css: O.lookCss(L, isDark()), bar: res.bar }; } }
		}
		if (!L) return null;
		if (key) { var k2 = key + (isDark() ? "d" : ""); return cssCache[k2] || (cssCache[k2] = { css: O.lookCss(L, isDark()) }); }
		return { css: O.lookCss(L, isDark()) };
	}
	var FMTCOL = { red: "#d40000", blue: "#1f4fd8", green: "#0a8a2a", magenta: "#c0189c", cyan: "#0a8fa0", yellow: "#b38f00", white: "#ffffff", black: "#111111" };
	function fmtColor(cell) {
		if (!cell || cell.t !== "n" || !cell.z || cell.z.indexOf("[") < 0) return "";
		var secs = cell.z.replace(/"[^"]*"/g, "").split(";"), v = cell.v, s = secs.length > 1 && v < 0 ? secs[1] : secs.length > 2 && v === 0 ? secs[2] : secs[0];
		var m = /\[(Red|Blue|Green|Magenta|Cyan|Yellow|White|Black)\]/i.exec(s || "");
		return m ? FMTCOL[m[1].toLowerCase()] : "";
	}

	/* ---------- merged cells ---------- */
	function mergeInfo() {
		var w = ws(), list = w["!merges"];
		if (!list || !list.length) return null;
		if (w["!mesmerge"] && w["!mesmerge"].list === list && w["!mesmerge"].n === list.length) return w["!mesmerge"];
		var at = new Map(), cells = 0;
		list.forEach(function (g, i) { var n = (g.e.r - g.s.r + 1) * (g.e.c - g.s.c + 1); if (cells + n > 1e6) return; cells += n; for (var r = g.s.r; r <= g.e.r; r++) for (var c = g.s.c; c <= g.e.c; c++) at.set(r * 16384 + c, i); });
		return (w["!mesmerge"] = { list: list, n: list.length, at: at });
	}

	/* ---------- dimensions ---------- */
	function dims() {
		var d = data(), mc = 0;
		for (var r = 0; r < d.length; r++) if (d[r] && d[r].length > mc) { var row = d[r]; for (var c = row.length - 1; c >= mc; c--) if (row[c]) { mc = c + 1; break; } }
		var mr = d.length; while (mr > 0 && !(d[mr - 1] && d[mr - 1].some(Boolean))) mr--;
		nRows = mr; nCols = mc;
	}
	function setRef() {
		var w = ws(); w["!ref"] = nRows && nCols ? X.rangeA1({ s: { r: 0, c: 0 }, e: { r: nRows - 1, c: nCols - 1 } }) : "A1";
	}
	function colW(c) { var w = colW0(c); return ZM === 1 || !w ? w : Math.max(3, Math.round(w * ZM)); }
	function colW0(c) {
		var cs = ws()["!cols"], o = cs && cs[c];
		if (!o) return 88;
		if (o.hidden && !S.showHidden) return 0;
		if (o.width) return Math.max(8, Math.round(o.width * 7.2));
		if (o.wpx) return Math.max(8, Math.round(o.wpx));
		if (o.wch) return Math.max(8, Math.round(o.wch * 7 + 5));
		return 88;
	}
	// the column / row sizes Excel uses (for placing charts and pictures sized in EMUs)
	function xlColPx(c) { var cs = ws()["!cols"], o = cs && cs[c]; if (o && o.hidden) return 0; if (o && o.width) return Math.max(1, Math.round(o.width * 7)); if (o && o.wpx) return o.wpx * 64 / 88; return 64; }
	function xlRowPx(r) { var m = ws()["!rows"], o = m && m[r], x = sx(); if (o && o.hidden) return 0; if (o && o.hpx) return o.hpx; if (o && o.hpt) return o.hpt * 4 / 3; return (x ? x.defaultRowHeight : 15) * 4 / 3; }
	function layout() {
		if (!wb) return;
		setFrozen();
		var v = view();
		NR = v ? v.rows.length : Math.max(nRows + 60, 120) - base;
		buildRows();
		NC = Math.max(nCols + 6, 26, FC + 6);
		colX = [0]; for (var c = 0; c < NC; c++) colX.push(colX[c] + colW(c));
		FW = colX[FC];
		var gw = grid.clientWidth || 900;
		if (FW > gw * 0.65) { FC = 0; FW = 0; }       // a frozen block wider than the screen (phones): scroll it instead
		var maxRow = v ? nRows : NR + base;
		HW = Math.max(40, 12 + 8 * String(maxRow).length);
		var sty = function (el, css) { for (var k in css) el.style[k] = typeof css[k] === "number" ? css[k] + "px" : css[k]; };
		sty($("xl-corner"), { width: HW, height: CHH });
		sty($("xl-colh"), { left: HW, height: CHH });
		sty($("xl-colhf"), { width: FW, height: CHH, display: FW ? "" : "none" });
		sty($("xl-frzh"), { top: CHH, width: HW, height: FR, display: base ? "" : "none" });
		sty($("xl-frzc"), { top: CHH, left: HW, width: FW, height: FR, display: base && FW ? "" : "none" });
		sty($("xl-frz"), { top: CHH, left: HW + FW, height: FR, display: base ? "" : "none" });
		sty($("xl-fcols"), { top: CHH + FR, left: HW, width: FW, display: FW ? "" : "none" });
		sty($("xl-rowh"), { top: CHH + FR, width: HW });
		sty(scroll, { top: CHH + FR, left: HW + FW });
		sty(sizer, { width: colX[NC] - FW + 40, height: Math.min(YD(NR), MAXH) + RH });
		toolState();
	}
	function actualRow(dr) { if (dr < 0) return dr + base; var v = view(); return v ? v.rows[dr] : dr + base; }
	function displayRow(ar) {
		if (ar < base) return ar - base;
		var v = view();
		if (v) { if (!v.inv) { v.inv = new Map(); v.rows.forEach(function (r, i) { v.inv.set(r, i); }); } return v.inv.has(ar) ? v.inv.get(ar) : null; }
		return ar - base;
	}
	// display row of an actual row, or of the next one showing (hidden rows): for merged cells and pictures
	function drNear(ar, last) { for (var r = ar; r <= Math.max(ar, last == null ? ar + 2000 : last); r++) { var d = displayRow(r); if (d != null) return d; } return null; }
	/* row heights: a row's own height (set here or in the file), in our pixels. Excel's 15 pt default row = our 24 px, so
	   file heights are scaled the same way (px = pt x 1.6) and dragging a row stores pt = px / 1.6 back into the file.
	   rY = top of every scrolling display row (null while every row is the default height); fY = tops of the frozen rows. */
	var rY = null, fY = [0, RH];
	function rowPx(ar) {
		if (ar == null) return RH;
		var m = ws()["!rows"], o = m && m[ar];
		if (!o) return RH;
		var px = o.hpt ? o.hpt * 1.6 * ZM : o.hpx ? o.hpx * 1.2 * ZM : RH;
		return Math.max(Math.round(8 * ZM), Math.min(600 * ZM, Math.round(px)));
	}
	function buildRows() {
		var m = ws()["!rows"], any = false;
		if (m) for (var i = 0; i < m.length; i++) { var o = m[i]; if (o && (o.hpt || o.hpx) && rowPx(i) !== RH) { any = true; break; } }
		fY = [0]; for (var f = 0; f < base; f++) fY.push(fY[f] + rowPx(f));
		FR = fY[base];
		if (!any) { rY = null; return; }
		rY = new Float64Array(NR + 1);
		for (var d = 0; d < NR; d++) rY[d + 1] = rY[d] + rowPx(actualRow(d));
	}
	// top of display row d (frozen rows: negative d, measured up from the first scrolling row)
	function YD(d) {
		if (d < 0) return fY[Math.max(0, d + base)] - FR;
		if (!rY) return d * RH;
		return d <= NR ? rY[d] : rY[NR] + (d - NR) * RH;
	}
	function HD(a, b) { return YD(b + 1) - YD(a); }
	function rowH(d) { return YD(d + 1) - YD(d); }
	function drAt(y) {
		if (!rY) return Math.floor(y / RH);
		if (y >= rY[NR]) return NR + Math.floor((y - rY[NR]) / RH);
		var lo = 0, hi = NR - 1; while (lo < hi) { var mi = (lo + hi + 1) >> 1; if (rY[mi] <= y) lo = mi; else hi = mi - 1; } return lo;
	}
	// the drag handle on the line under a row number
	function rrzHtml(rw, y) { return rw.ar == null ? "" : '<span class="xl-rrz" data-rrz="' + rw.ar + '" data-rd="' + rw.dr + '" title="Drag to change the height (double-click: fit the text)" style="top:' + (y - 4) + "px;width:" + HW + 'px"></span>'; }
	function frAt(y) { for (var f = 0; f < base; f++) if (y < fY[f + 1]) return f; return base - 1; }
	function colAt(x) { var lo = 0, hi = NC - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (colX[m] <= x) lo = m; else hi = m - 1; } return lo; }
	function scrollInfo() {
		var vh = scroll.clientHeight, st = scroll.scrollTop, T = YD(NR), H = Math.min(T, MAXH);
		var P = (T > H && H > vh) ? st / (H + RH - vh) * (T + RH - vh) : st;
		return { vh: vh, vw: scroll.clientWidth, st: st, sl: scroll.scrollLeft, P: P, T: T, H: H };
	}

	/* ---------- render ---------- */
	var rq = 0;
	function render() { if (!rq) rq = requestAnimationFrame(function () { rq = 0; draw(); }); }
	function selRect() { return { r1: Math.min(sel.ar, sel.fr), r2: Math.max(sel.ar, sel.fr), c1: Math.min(sel.ac, sel.fc), c2: Math.max(sel.ac, sel.fc) }; }
	function hasNl(t) { return typeof t === "string" && t.indexOf("\n") >= 0; }
	function cellHtml(cell, ar, c, left, top, width, height, extra) {
		var t = disp(cell), cls = "xl-c" + (extra || ""), st = "left:" + left + "px;top:" + top + "px;width:" + width + "px;height:" + height + "px;";
		if (cell) {
			if (cell.t === "n") cls += " n"; else if (cell.t === "b") cls += " b"; else if (cell.t === "e") cls += " e";
			if (cell.f && stale[si + ":" + ar + ":" + c]) cls += " stale";
		}
		var sa = styleAt(ar, c, cell);
		if (sa) {
			var L = sa.css;
			st += L.css;
			if (L.fill) cls += " f-fill";
			if (L.ha) cls += " ha";
			if (L.wrap) cls += " wrap";
			if (L.va && (height > RH || L.wrap)) cls += " va-" + L.va;
			if (sa.bar) { st += "background-image:linear-gradient(90deg,#" + sa.bar.color + "aa 0,#" + sa.bar.color + "33 " + sa.bar.pct.toFixed(1) + "%,transparent " + sa.bar.pct.toFixed(1) + "%);"; if (sa.bar.hideValue) t = ""; }
		}
		var fc = fmtColor(cell); if (fc) st += "color:" + fc + ";";
		if (cell && (cell.l || (cell.t === "s" && /^(https?:\/\/|www\.|mailto:)\S+$/i.test(String(cell.v)))) && cellLink(cell)) cls += " lnk";
		var box = height > RH || (sa && sa.css.wrap);
		if (height > RH && !(sa && sa.css.wrap)) cls += hasNl(t) ? " tall nl" : " tall";   // line breaks show even without Wrap text, once the row has room
		if (hitSet && hitSet.has(ar + ":" + c)) cls += " hit";
		var tb = "";
		if (ar != null && (ws()["!mestables"] || (sx() && sx().tables && sx().tables.length))) { var tt = tableAt(ar, c); if (tt && tt.header && tt.filterBtn !== false && ar === tt.g.s.r) { var vv = views[wb.SheetNames[si]], on = (vv && vv.filters && vv.filters.some(function (f) { return f.c === c && f.t === tt.name; })) || (tt.fcols && tt.fcols.some(function (f) { return f.c === c; }) && !tableFiltered(tt)); tb = '<button type="button" class="xl-tfb' + (on ? " is-on" : "") + '" data-tf="' + ar + ":" + c + '" aria-label="Sort and filter ' + esc(t) + '" tabindex="-1">' + (on ? "&#9660;&#8226;" : "&#9662;") + "</button>"; cls += " has-tfb"; } }
		if (!tb && ar != null && ws()["!mespiv"]) { var pvc = pivotAt(ar, c); if (pvc) { tb = pvHeaderBtn(pvc, ar, c); if (tb) cls += " has-tfb"; } }
		var body = box ? '<span class="xl-ct">' + esc(t) + "</span>" : esc(t);
		if (t && cell && cell.t === "n" && cell.z && cell.z !== "General") {
			var fp = fillParts(cell);
			if (tooWide(fp ? fp.join("") : t, width, sa && sa.css)) { body = '<span class="xl-ct xl-wide" title="' + esc(t) + '">' + "#".repeat(Math.max(1, Math.min(200, Math.floor((width - 6) / (7.6 * ZM))))) + "</span>"; }
			else if (fp) body = '<span class="xl-ct xl-acct"><span>' + esc(fp[0]) + "</span><span>" + esc(fp[1]) + "</span></span>";
		}
		return '<div class="' + cls + '" style="' + st + '">' + body + tb + "</div>" + (sa && sa.css.ln ? '<div class="xl-ln" style="left:' + (left - 1) + "px;top:" + (top - 1) + "px;width:" + (width + 1) + "px;height:" + (height + 1) + "px;" + lnCss(sa.css.ln) + '"></div>' : "");
	}
	function lnCss(ln) { return [["l", "left"], ["r", "right"], ["t", "top"], ["b", "bottom"]].map(function (p) { return ln[p[0]] ? "border-" + p[1] + ":" + ln[p[0]] + ";" : ""; }).join(""); }
	// text that is wider than its cell, drawn over its empty neighbours: wl / wr = how far it may go left / right of the cell c of row ar.
	// The ink is chosen for each cell it lies on: dark text of a yellow cell turns light where it runs onto the dark page
	function overText(cell, L, x, y, w, h, wl, wr, ar, c, row) {
		var ha = L && L.ha, css = L ? L.css.replace(/background:[^;]*;|box-shadow:[^;]*;|text-align:[^;]*;/g, "") : "", va = L && L.va === "center" ? "center" : L && L.va === "top" ? "flex-start" : "flex-end";
		var pos = ha === "center" ? "margin-left:" + (wl + w / 2) + "px;transform:translateX(-50%);" : ha === "right" ? "margin-left:auto;padding-right:" + (4 * ZM) + "px;" : "padding-left:" + (4 * ZM) + "px;";
		var ink = L ? L.ink : null, W = wl + w + wr, x0 = colX[c] - wl, x1 = x0 + W, parts = [{ a: 0, b: W, ink: ink }], q;
		for (q = c - 1; q >= 0 && colX[q + 1] > x0; q--) put(q, true);
		for (q = c + 1; q < NC && colX[q] < x1; q++) put(q, false);
		function put(q, left) {
			var s2 = styleAt(ar, q, row && row[q]), k = O.overInk(ink, s2 ? s2.css.bg : null, isDark()), e = left ? parts[0] : parts[parts.length - 1], at = left ? colX[q + 1] - x0 : colX[q] - x0;
			if (e.ink === k) return;
			if (left) { parts.unshift({ a: 0, b: at, ink: k }); e.a = at; } else { parts.push({ a: at, b: W, ink: k }); e.b = at; }
		}
		return parts.map(function (p) {
			var cut = parts.length > 1 ? "clip-path:inset(0 " + (W - p.b) + "px 0 " + p.a + "px);" : "", col = p.ink === ink ? "" : "color:" + (p.ink ? "#" + p.ink : "var(--xl-ink)") + ";";
			return '<div class="xl-over" style="left:' + (x - wl) + "px;top:" + y + "px;width:" + W + "px;height:" + h + "px;" + (h > RH ? "padding-bottom:3px;" : "") + css + col + cut + "align-items:" + va + ';"><span style="' + pos + '">' + esc(disp(cell)) + "</span></div>";
		}).join("");
	}
	function onFill(row, ar, c, ce) { for (; c < ce; c++) { var s = styleAt(ar, c, row && row[c]); if (s && s.css.bg) return true; } return false; }
	function blankAt(row, ar, c, M) { return c >= 0 && !(row && row[c] && disp(row[c]) !== "") && !(M && M.at.has(ar * 16384 + c)); }
	function roughW(cell, L) { return disp(cell).length * 7 * ZM * Math.max(0.7, ((L && L.sz) || 11) / 11) * (L && L.b ? 1.1 : 1) * 1.08 + 8; }
	// one quadrant of the grid. rows: [{dr, ar, y}], cols: [{c, x, w}], dom: {r0, r1 (display rows), c0, c1 (columns)} it may draw in,
	// yOf(dr) / xOf(c) give positions inside the quadrant's container
	function block(rows, cols, dom, yOf, xOf) {
		var h = [], d = data(), M = isSF() ? null : mergeInfo(), seen = {};
		if (!rows.length || !cols.length) return "";
		for (var i = 0; i < rows.length; i++) {
			var rw = rows[i], ar = rw.ar, row = ar == null ? null : d[ar], late = "";
			for (var k = 0; k < cols.length; k++) {
				var cc = cols[k], c = cc.c, cell = row ? row[c] : undefined, w = cc.w;
				if (M && ar != null) {
					var mi = M.at.get(ar * 16384 + c);
					if (mi != null) {
						if (seen[mi]) continue; seen[mi] = 1;
						var g = M.list[mi], ca = Math.max(g.s.c, dom.c0), cb = Math.min(g.e.c, dom.c1);
						var ra = drNear(Math.max(g.s.r, actualRow(dom.r0)), g.e.r), rb = null;
						for (var rr = g.e.r; rr >= g.s.r; rr--) { var dd = displayRow(rr); if (dd != null) { rb = dd; break; } }
						if (ra == null || rb == null) continue;
						ra = Math.max(ra, dom.r0); rb = Math.min(rb, dom.r1);
						var tl = row && ar === g.s.r && c === g.s.c ? cell : (d[g.s.r] || [])[g.s.c];
						var mw = colX[cb + 1] - colX[ca], d0 = displayRow(g.s.r);
						// a merge cut by the frozen line: only the part holding its top-left cell shows the text
						if (g.s.c < dom.c0 || d0 == null || d0 < dom.r0) tl = tl ? Object.assign({}, tl, { t: "z", w: "", v: null, f: null }) : { t: "z", xs: ((d[g.s.r] || [])[g.s.c] || {}).xs };
						if (mw > 0 && rb >= ra) h.push(cellHtml(tl, g.s.r, g.s.c, xOf(ca), yOf(ra), mw, HD(ra, rb), " mg"));
						continue;
					}
				}
				// the text of a cell left of this part of the grid (frozen columns, or scrolled out of sight) runs on into it
				if (k === 0 && c > 0 && ar != null && blankAt(row, ar, c, M)) {
					var q = c - 1, lim = c === dom.c0 && dom.still === false ? c : Math.max(c - 40, dom.still === false ? dom.c0 : 0); while (q >= lim && blankAt(row, ar, q, M)) q--;
					var qc = q >= lim && row && row[q];
					if (qc && (qc.t === "s" || qc.t === "str") && !(M && M.at.has(ar * 16384 + q)) && !colHid(q)) {
						var qs = styleAt(ar, q, qc), QL = qs && qs.css, need = roughW(qc, QL);
						if (!(QL && (QL.wrap || (QL.ha && QL.ha !== "left"))) && !hasNl(disp(qc)) && colX[q] + need > colX[c]) {
							var qe = c; while (qe < NC && colX[qe] - colX[q] < need && blankAt(row, ar, qe, M)) qe++;
							late += overText(qc, QL, xOf(q), rw.y, colX[q + 1] - colX[q], rowH(rw.dr), 0, colX[qe] - colX[q + 1], ar, q, row);
						}
					}
				}
				// text runs on over empty cells to its right, like Excel (centred text on both sides, right-aligned text to the left)
				if (cell && (cell.t === "s" || cell.t === "str")) {
					var tx = disp(cell), sa0 = styleAt(ar, c, cell), L0 = sa0 && sa0.css, chw = 7 * ZM * Math.max(0.7, ((L0 && L0.sz) || 11) / 11) * (L0 && L0.b ? 1.1 : 1);   // rough letter width at this font size + zoom
					if (tx.length * chw > w && !(L0 && (L0.fill || L0.wrap || (L0.ha && L0.ha !== "left")))) {
						var c2 = c + 1, ww = w, kk = k + 1;
						while (kk < cols.length && cols[kk].c === c2 && ww < tx.length * chw * 1.08 + 8 && ww < 2400 && !(row[c2] && disp(row[c2]) !== "") && !(M && M.at.has(ar * 16384 + c2))) { ww += cols[kk].w; c2++; kk++; }
						if (ww > w && ((L0 && L0.shadow) || onFill(row, ar, c + 1, c2))) { h.push(cellHtml(Object.assign({}, cell, { w: "", t: "z" }), ar, c, cc.x, rw.y, w, rowH(rw.dr), "")); late += overText(cell, L0, cc.x, rw.y, w, rowH(rw.dr), 0, ww - w, ar, c, row); continue; }
						if (ww > w) { late += cellHtml(cell, ar, c, cc.x, rw.y, ww, rowH(rw.dr), " ofl"); continue; }
					} else if (L0 && !L0.wrap && !hasNl(tx) && !tableAt(ar, c) && roughW(cell, L0) > w && /^(left|center|right)$/.test(L0.ha || "left")) {
						var nd = roughW(cell, L0) - w, side = L0.ha === "center" ? nd / 2 : nd, wl = 0, wr = 0, cl0 = c - 1, cr0 = c + 1;
						if (L0.ha === "center" || L0.ha === "right") while (wl < side && cl0 >= 0 && blankAt(row, ar, cl0, M)) { wl += colX[cl0 + 1] - colX[cl0]; cl0--; }
						if (L0.ha !== "right") while (wr < side && cr0 < NC && blankAt(row, ar, cr0, M)) { wr += colX[cr0 + 1] - colX[cr0]; cr0++; }
						if (wl || wr) { h.push(cellHtml(Object.assign({}, cell, { w: "", t: "z" }), ar, c, cc.x, rw.y, w, rowH(rw.dr), "")); late += overText(cell, L0, cc.x, rw.y, w, rowH(rw.dr), wl, wr, ar, c, row); continue; }
					}
				}
				h.push(cellHtml(cell, ar, c, cc.x, rw.y, w, rowH(rw.dr), ""));
			}
			h.push(late);
		}
		// selection inside this quadrant
		var R = selRect(), a = Math.max(R.r1, dom.r0, rows[0].dr - 1), b = Math.min(R.r2, dom.r1, rows[rows.length - 1].dr + 1);
		var c0 = Math.max(R.c1, dom.c0), c1 = Math.min(R.c2, dom.c1);
		var multi = R.r1 !== R.r2 || R.c1 !== R.c2;
		if (multi && b >= a && c1 >= c0) h.push('<div class="xl-selbox" style="left:' + xOf(c0) + "px;top:" + yOf(a) + "px;width:" + (colX[c1 + 1] - colX[c0]) + "px;height:" + HD(a, b) + 'px"></div>');
		if (sel.ar >= dom.r0 && sel.ar <= dom.r1 && sel.ac >= dom.c0 && sel.ac <= dom.c1 && sel.ar >= rows[0].dr - 1 && sel.ar <= rows[rows.length - 1].dr + 1) {
			var aw = colX[sel.ac + 1] - colX[sel.ac], ah = rowH(sel.ar), ax = xOf(sel.ac), ay = yOf(sel.ar);
			var am = M && M.at.get(actualRow(sel.ar) * 16384 + sel.ac);
			if (am != null) { var gg = M.list[am]; ax = xOf(Math.max(gg.s.c, dom.c0)); aw = colX[Math.min(gg.e.c, dom.c1) + 1] - colX[Math.max(gg.s.c, dom.c0)]; var t0 = displayRow(gg.s.r), t1 = displayRow(gg.e.r); if (t0 != null && t1 != null) { ay = yOf(Math.max(t0, dom.r0)); ah = HD(Math.max(t0, dom.r0), Math.min(t1, dom.r1)); } }
			if (!(editing && editing.si !== si)) h.push('<div class="xl-act' + (editing && isFormulaText(edText()) ? " is-ed" : "") + '" style="left:' + ax + "px;top:" + ay + "px;width:" + aw + "px;height:" + ah + 'px"></div>');
			var dvr = editing ? null : dvAt(actualRow(sel.ar), sel.ac), dvBox = "";
			if (dvr && dvr.type === "list" && dvr.arrow) { var bz = Math.max(16, Math.min(22, ah)), bx = ax + aw + bz > xOf(dom.c1 + 1) || dom.c1 < FC ? ax + aw - bz - 1 : ax + aw + 1; dvBox = '<button type="button" class="xl-dvb" tabindex="-1" aria-label="Choose from the list" title="Choose from the list (Alt+Down)" style="left:' + bx + "px;top:" + (ay + ah - bz) + "px;width:" + bz + "px;height:" + bz + 'px">&#9662;</button>'; }
			if (dvr && dvr.tip && (dvr.tipText || dvr.tipTitle)) dvBox += '<div class="xl-dvtip" style="left:' + (ax + 12) + "px;top:" + (ay + ah + 6) + 'px">' + (dvr.tipTitle ? "<b>" + esc(dvr.tipTitle) + "</b>" : "") + esc(dvr.tipText) + "</div>";
		}
		if (dvBox) h.push(dvBox);
		h.push(spillBox(dom, yOf, xOf, rows), clipBox(dom, yOf, xOf, rows), refBoxes(dom, yOf, xOf, rows), fillPrevBox(dom, yOf, xOf, rows), fillHandle(dom, xOf, yOf, rows));
		return h.join("");
	}
	function draw() {
		if (!wb) return;
		var I = scrollInfo(), R = selRect();
		var r0 = Math.max(0, drAt(I.P)), r1 = Math.min(NR - 1, drAt(I.P + I.vh));
		var c0 = Math.max(FC, colAt(I.sl + FW)), c1 = Math.min(NC - 1, colAt(I.sl + FW + I.vw));
		var srows = [], frows = [], scols = [], fcols = [], rh = [], hh = [], hf = [];
		for (var dr = r0; dr <= r1; dr++) srows.push({ dr: dr, ar: actualRow(dr), y: I.st + YD(dr) - I.P });
		for (var fr = 0; fr < base; fr++) frows.push({ dr: fr - base, ar: fr, y: fY[fr] });
		for (var c = c0; c <= c1; c++) { var w = colX[c + 1] - colX[c]; if (w) scols.push({ c: c, x: colX[c] - FW, w: w }); }
		for (var c3 = 0; c3 < FC; c3++) { var w3 = colX[c3 + 1] - colX[c3]; if (w3) fcols.push({ c: c3, x: colX[c3], w: w3 }); }
		var ySc = function (d) { return I.st + YD(d) - I.P; }, yFz = function (d) { return YD(d) + FR; }, xSc = function (cc) { return colX[cc] - FW; }, xFz = function (cc) { return colX[cc]; };
		var still = !I.sl;   // not scrolled sideways: text of the frozen columns may run on into the rest
		var domS = { r0: 0, r1: NR - 1, c0: FC, c1: NC - 1, still: still }, domF = { r0: -base, r1: -1, c0: FC, c1: NC - 1, still: still };
		cellsEl.innerHTML = block(srows, scols, domS, ySc, xSc);
		var v = views[wb.SheetNames[si]], hidShown = S.showHidden;
		// like Excel: once a table's heading row has scrolled out of sight, its headings take the place of the column letters
		// (the table the active cell is in, else the table at the top of the view)
		var th = (function () {
			var topAr = actualRow(r0), t = sel.ar != null ? tableAt(actualRow(sel.ar), sel.ac) : null, x = sx(), all = (ws()["!mestables"] || []).concat(x && x.tables || []);
			var ok = function (tb) { if (!tb || tb.header === false || topAr == null) return false; var hr = tb.g.s.r; if (hr < base) return false; var hd = displayRow(hr); return (hd == null || hd < r0) && tb.g.e.r >= topAr && hr < topAr; };
			if (!ok(t)) { t = null; for (var i = 0; i < all.length; i++) if (ok(all[i]) && topAr <= all[i].g.e.r) { t = all[i]; break; } }
			return t;
		})();
		var colHead = function (c2, out) {
			var w2 = colX[c2 + 1] - colX[c2]; if (!w2) return;
			var tn = th && c2 >= th.g.s.c && c2 <= th.g.e.c ? disp(getCell(th.g.s.r, c2)) || (th.columns && th.columns[c2 - th.g.s.c]) || "" : "";
			var srt = v && v.sort && v.sort.c === c2 ? '<span class="xl-sorti">' + (v.sort.dir > 0 ? "▲" : "▼") + "</span>" : "";
			var flt = v && v.filters && v.filters.some(function (f) { return f.c === c2; }) ? '<span class="xl-sorti">▾</span>' : "";
			out.push('<div class="xl-ch' + (c2 >= R.c1 && c2 <= R.c2 ? " is-on" : "") + (hidShown && colHid(c2) ? " is-hid" : "") + (tn ? " is-th" : "") + '" data-c="' + c2 + '"' + (tn ? ' title="' + esc(tn) + " (column " + X.colName(c2) + ')"' : "") + ' style="left:' + colX[c2] + "px;width:" + w2 + "px;height:" + CHH + 'px">' + (tn ? '<span class="xl-thn">' + esc(tn) + "</span>" : X.colName(c2)) + srt + flt + '</div><span class="xl-rz" data-rz="' + c2 + '" title="Drag to change the width (double-click: fit)" style="left:' + (colX[c2 + 1] - 5) + 'px;height:' + CHH + 'px"></span>');
		};
		for (var c2 = c0; c2 <= c1; c2++) colHead(c2, hh);
		for (var c4 = 0; c4 < FC; c4++) colHead(c4, hf);
		var chIn = $("xl-colh-in"); chIn.innerHTML = hh.join(""); chIn.style.transform = "translateX(" + (-I.sl) + "px)";
		$("xl-colhf").innerHTML = hf.join("");
		srows.forEach(function (rw) { rh.push('<div class="xl-rh' + (rw.dr >= R.r1 && rw.dr <= R.r2 ? " is-on" : "") + (hidShown && rw.ar != null && rowHid(rw.ar) ? " is-hid" : "") + '" data-dr="' + rw.dr + '" style="top:' + (YD(rw.dr) - I.P) + "px;width:" + HW + "px;height:" + rowH(rw.dr) + 'px">' + (rw.ar == null ? "" : rw.ar + 1) + "</div>" + rrzHtml(rw, YD(rw.dr + 1) - I.P)); });
		var rhIn = $("xl-rowh-in"); rhIn.innerHTML = rh.join(""); rhIn.style.transform = "";
		if (FW) {
			var fc = $("xl-fcols"); fc.style.height = I.vh + "px";
			$("xl-fcol-in").innerHTML = block(srows.map(function (rw) { return { dr: rw.dr, ar: rw.ar, y: YD(rw.dr) - I.P }; }), fcols, { r0: 0, r1: NR - 1, c0: 0, c1: FC - 1 }, function (d) { return YD(d) - I.P; }, xFz);
		}
		if (base) {
			var fIn = $("xl-frz-in"); fIn.innerHTML = block(frows, scols, domF, yFz, xSc); fIn.style.transform = "translateX(" + (-I.sl) + "px)";
			if (FW) $("xl-frzc").innerHTML = block(frows, fcols, { r0: -base, r1: -1, c0: 0, c1: FC - 1 }, yFz, xFz);
			$("xl-frzh").innerHTML = frows.map(function (rw) { return '<div class="xl-rh' + (rw.dr >= R.r1 && rw.dr <= R.r2 ? " is-on" : "") + '" data-dr="' + rw.dr + '" style="top:' + rw.y + "px;width:" + HW + "px;height:" + rowH(rw.dr) + 'px">' + (rw.ar + 1) + "</div>" + rrzHtml(rw, fY[rw.ar + 1]); }).join("");
		}
		if (editing && editing.where === "cell") placeEditor();
	}

	/* ---------- charts and pictures (drawn into the scrolling area, redrawn only when something changes) ---------- */
	function yOfAr(ar) { if (ar < base) return YD(ar - base); var d = drNear(ar); return d == null ? null : YD(d); }
	// Excel position (column / row + offset in Excel pixels) -> our grid
	function gridX(c, off) { var x = c < colX.length ? colX[c] : colX[colX.length - 1], ex = xlColPx(c), ow = colX[c + 1] - colX[c]; return x + (ex ? Math.min(off, ex) / ex * ow : 0) - FW; }
	function gridY(r, off) { var y = yOfAr(r); if (y == null) return null; var ex = xlRowPx(r); return y + (ex ? Math.min(off, ex) / ex * rowPx(r) : 0); }
	function walk(start, off, len, size, max) { var c = start, left = off + len; while (c < max && left > size(c)) { left -= size(c); c++; } return { c: c, off: left }; }
	function rectOf(a) {
		if (!a.from) { if (!a.pos || !a.ext) return null; var px = walk(0, 0, a.pos.x, xlColPx, NC + 200), py = walk(0, 0, a.pos.y, xlRowPx, nRows + 2000); a = { from: { c: px.c, co: px.off, r: py.c, ro: py.off }, ext: a.ext }; }
		var to = a.to;
		if (!to && a.ext) { var ec = walk(a.from.c, a.from.co, a.ext.w, xlColPx, a.from.c + 400), er = walk(a.from.r, a.from.ro, a.ext.h, xlRowPx, a.from.r + 4000); to = { c: ec.c, co: ec.off, r: er.c, ro: er.off }; }
		if (!to) return null;
		while (colX.length <= to.c + 1) colX.push(colX[colX.length - 1] + Math.round(88 * ZM));
		var x1 = gridX(a.from.c, a.from.co), x2 = gridX(to.c, to.co), y1 = gridY(a.from.r, a.from.ro), y2 = gridY(to.r, to.ro);
		if (y1 == null || y2 == null) return null;
		return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
	}
	function readRef(ref, num, vis) {
		if (!ref) return [];
		var areas = ref.f ? O.parseRefs(ref.f) : [];
		if (!areas.length || !areas.every(function (a) { return wb.Sheets[a.sheet]; })) return (ref.cache || []).map(function (v) { if (v == null) return null; if (num) { var n = parseFloat(v); return isFinite(n) ? n : null; } return v; });
		var out = [];
		areas.forEach(function (a) {
			var w = wb.Sheets[a.sheet], d = w["!data"] || [], rows = w["!rows"] || [], cs = w["!cols"] || [], g = a.g;
			// a series that runs over a whole table leaves its total row out, as Excel does (one bar as tall as all the others together)
			var tot = g.e.r > g.s.r && allTables().some(function (t) { return t.totals && t.sheet === a.sheet && t.g.e.r === g.e.r && g.s.r >= t.g.s.r && g.s.c >= t.g.s.c && g.e.c <= t.g.e.c; }) ? 1 : 0;
			for (var r = g.s.r; r <= Math.min(g.e.r - tot, g.s.r + 20000); r++) {
				if (vis && rows[r] && rows[r].hidden && g.e.r > g.s.r) continue;
				for (var c = g.s.c; c <= Math.min(g.e.c, g.s.c + 2000); c++) {
					if (vis && cs[c] && cs[c].hidden && g.e.c > g.s.c) continue;
					var cell = (d[r] || [])[c];
					if (num) { var v = X.cellValue(cell); out.push(typeof v === "number" ? v : null); }
					else out.push(cell ? disp(cell) : "");
				}
			}
		});
		return out;
	}
	function chartModel(ch) {
		var p0 = pkgOf(), theme = p0 ? p0.theme : null, n = 0, total = 0;
		ch.plots.forEach(function (p) { total += p.series.length; });
		var plots = ch.plots.map(function (p) {
			return Object.assign({}, p, { series: p.series.map(function (s, k) {
				var vals = readRef(s.val, true, ch.visOnly), cats = s.cat ? readRef(s.cat, false, ch.visOnly) : [], xs = p.type === "scatter" && s.x ? readRef(s.x, true, ch.visOnly) : null;
				if (p.type === "scatter" && s.x && !xs.some(function (v) { return v != null; })) xs = null;
				var name = s.name ? (readRef(s.name, false, false).filter(function (t) { return t !== ""; }).join(" ") || "Series " + (n + 1)) : "Series " + (n + 1);
				var lineish = p.type === "line" || p.type === "scatter" || p.type === "radar";
				var col = (lineish ? s.look.line || s.look.fill : s.look.fill || s.look.line) || O.seriesColor(s.idx != null ? s.idx : n, theme);
				var pts = [];
				if (p.vary || p.type === "pie" || p.type === "doughnut") for (var i = 0; i < vals.length; i++) pts[i] = O.seriesColor(i, theme);
				s.pts.forEach(function (d) { if (d.look.fill) pts[d.idx] = d.look.fill; });
				if (p.type !== "pie" && p.type !== "doughnut" && !p.vary) pts = pts.length ? pts : null;
				n++;
				return { idx: s.idx != null ? s.idx : k, smooth: s.smooth, name: name, values: vals, cats: cats.length ? cats : null, xs: xs, color: col, ptColors: pts, fmt: s.val && s.val.fmt, marker: s.marker, markerFill: s.markerFill, noLine: s.look.noLine, lw: s.look.lw, dash: s.look.dash, labels: s.labels };
			}) });
		});
		var title = ch.title;
		if (ch.titleRef) title = readRef(ch.titleRef, false, false).join(" ") || title;
		if (title == null && !ch.autoDel && total === 1) title = plots[0].series[0].name;
		var all = plots.map(function (p) { return p.series; });
		if (ch.hid && Object.keys(ch.hid).length) plots = plots.map(function (p) { return Object.assign({}, p, { series: p.series.filter(function (s) { return !ch.hid[s.idx]; }) }); });
		return { title: title || null, plots: plots, all: all };
	}
	function fmtVal(v, code) { if (typeof v !== "number") return v == null ? "" : String(v); if (code && code !== "General" && window.XLSX) { try { return window.XLSX.SSF.format(code, v); } catch (e) { /* ignore */ } } return X.fmtGeneral(+v.toPrecision(10)); }
	function objUrl(o) { if (!o.url) { try { o.url = URL.createObjectURL(new Blob([o.bytes], { type: o.mime })); } catch (e) { o.url = ""; } } return o.url; }
	var objT = 0;
	// the file's charts and drawings follow every row / column / sheet change (wb.__ops, X.chartRef); an unchanged book costs nothing
	function addOp(o) { wb.__ops = (wb.__ops || []).concat([o]); }
	function opsSync() {
		var ops = wb.__ops || null; if ((wb.__opsDone || null) === ops) return; wb.__opsDone = ops;
		wb.SheetNames.forEach(function (n) {
			var x = sx(wb.Sheets[n]); if (!x) return;
			(x.objects || []).forEach(function (o) {
				if (!o.chart) return;
				var fix = function (d) { if (d && d.f) { if (d.f0 == null) d.f0 = d.f; d.f = X.chartRef(d.f0, ops); } };
				fix(o.chart.titleRef); o.chart.plots.forEach(function (p) { p.series.forEach(function (s) { [s.name, s.cat, s.val, s.x, s.y].forEach(fix); }); });
			});
		});
	}
	// the last row a chart or picture of this sheet reaches
	function objBottom() { var x = sx(), b = 0; (x && x.objects || []).forEach(function (o) { var a = o.anchor; if (a.to) b = Math.max(b, a.to.r); else if (a.from) b = Math.max(b, a.from.r + Math.ceil((a.ext ? a.ext.h : 0) / 15)); }); (ws()["!mescharts"] || []).forEach(function (c) { if (c.at && c.at.to) b = Math.max(b, c.at.to.r); }); return Math.min(b, nRows + 5000); }
	function drawObjects(now) {
		if (!now) { clearTimeout(objT); objT = setTimeout(function () { drawObjects(true); }, 60); return; }
		if (chP && (!wb || chWs !== ws() || !chGet(chP))) chClose();   // another sheet or file
		var box = $("xl-objs"); if (!box) return;
		var x = wb && sx();
		var mine = ws()["!mescharts"];
		if ((!x || !x.objects.length) && !(mine && mine.length) || !S.objs || (view() && view().sort) || YD(NR) > MAXH) { box.innerHTML = ""; return; }
		opsSync();
		var html = [], dark = isDark(), shifts = x ? X.sheetShifts(x.name, wb.__ops) : [];
		(x ? x.objects : []).forEach(function (o, i) {
			if (o.hidden) return;
			var r = rectOf(shifts.length ? Object.assign({}, o.anchor, X.moveAnchor(o.anchor.from, o.anchor.to, o.anchor.edit, shifts)) : o.anchor); if (!r || r.w < 6 || r.h < 6) return;
			var pos = "left:" + r.x.toFixed(1) + "px;top:" + r.y.toFixed(1) + "px;width:" + r.w.toFixed(1) + "px;height:" + r.h.toFixed(1) + "px";
			if (o.type === "pic") { var u = objUrl(o); if (u) html.push('<img class="xl-obj xl-pic" alt="' + esc(o.name || "Picture") + '" src="' + u + '" style="' + pos + '" draggable="false">'); return; }
			var svg = "";
			try { svg = O.chartSvg(o.chart, chartModel(o.chart), { w: Math.round(r.w), h: Math.round(r.h), dark: dark, fmt: fmtVal, z: ZM, darkChart: S.chartDark !== false }); } catch (e) { svg = ""; if (window.console) console.warn("[excel] chart", e); }
			if (svg) html.push('<div class="xl-obj xl-chart" data-oi="' + i + '" role="img" aria-label="' + esc((o.name || "Chart") + (o.chart.title ? ": " + o.chart.title : "")) + '" style="' + pos + '">' + svg + '<button type="button" class="xl-chfmt" data-cf="' + i + '" title="Axis labels, colours, lines, legend, title">&#9998; Format chart</button></div>');
		});
		drawMyCharts(html, dark); 
		box.innerHTML = html.join("");
	}
	/* ---------- Format chart: a panel beside the sheet (like Excel's, 2026-12-26). Click any part of a chart (an axis, the legend, a
	   line, the title) and its settings open. Works for the file's charts and for charts made here. Every choice goes into fmt
	   (ooxml.js patchChartXml); the chart is drawn from the patched part, so the picture is what gets saved. ---------- */
	var chP = null, chWs = null, chEl = null, chHist = [], chOpen = { look: 1 }, chQ = "";
	var CH_PALS = [["Office", "4472C4 ED7D31 A5A5A5 FFC000 5B9BD5 70AD47 264478 9E480E 636363 997300"], ["Bright", "0072B2 D55E00 009E73 CC79A7 E69F00 56B4E9 F0E442 7F3C8D 11A579 3969AC"], ["Calm", "4E79A7 F28E2B 76B7B2 E15759 59A14F EDC948 B07AA1 FF9DA7 9C755F BAB0AC"], ["One colour", "08519C 3182BD 6BAED6 9ECAE1 08306B 2171B5 4292C6 74A9CF 0570B0 A6BDDB"], ["Sunset", "7A0403 D93806 FD8D3C FEB24C 800026 BD0026 E31A1C FC4E2A 993404 CC4C02"]];
	var CH_FMTS = [["", "As in the cells"], ["0", "1235"], ["0.0", "1234.6"], ["0.00", "1234.57"], ["#,##0", "1,235"], ["$#,##0", "$1,235"], ["0%", "12%"], ["0.0%", "12.3%"], ["0.00E+00", "1.23E+03"], ["d mmm", "5 Jan"], ["mmm yyyy", "Jan 2026"], ["mmm/yyyy", "Jan/2026"], ["mmm", "Jan"], ["yyyy", "2026"], ["yyyy-mm-dd", "2026-01-05"], ["h:mm", "13:30"], ["h:mm AM/PM", "1:30 PM"]];
	function chGet(ref) {
		if (!wb || !ref) return null; var i = +ref.slice(2);
		if (ref[0] === "m") { var c = (ws()["!mescharts"] || [])[i]; return c && { ref: ref, own: c, chart: c.chart, name: "Chart " + (i + 1), get fmt() { return c.m.fmt || {}; }, raw: c, put: function (f) { c.m.fmt = f; chartBuild(c); c.chart.hid = c.hid; } }; }
		var x = sx(), o = x && x.objects[i]; if (!o || !o.chart) return null;
		return { ref: ref, chart: o.chart, name: o.name || "Chart", get fmt() { return o.fmt || {}; }, raw: o, put: function (f) { o.fmt = Object.keys(f).length ? f : null; if (o.xml) { var p = pkgOf(); o.chart = O.parseChart(O.patchChartXml(o.xml, f), p ? p.theme : null); wb.__opsDone = {}; } o.chart.hid = o.hid; } };
	}
	function chState(C) { return JSON.stringify([C.fmt, C.own ? [C.own.m.type, C.own.m.stacked] : null]); }
	function chDone() { file.dirty = true; file.saved = false; renderName(); autosave(); drawObjects(true); }
	// one change; quiet = in the middle of dragging a slider (no redraw of the panel, one undo step for the whole drag)
	function chSet(path, v, quiet) {
		var C = chGet(chP); if (!C) return; var last = chHist[chHist.length - 1];
		if (!(last && last.live === path)) chHist.push({ s: chState(C), live: quiet ? path : "" }); if (!quiet && chHist.length) chHist[chHist.length - 1].live = "";
		if (path === "type") { var p = String(v).split(":"); C.own.m.type = p[0]; C.own.m.stacked = p[1] ? (p[1] === "p" ? "percent" : true) : false; C.put(C.fmt); chDone(); chPaint(); return; }
		var f = JSON.parse(JSON.stringify(C.fmt)), k = path.split("|"), q = f;
		if (path === "titleSz" || path === "titleB") { if (f.title == null) f.title = chartModel(C.chart).title || ""; if (f.titleSz == null) f.titleSz = (C.chart.titleText || {}).sz || 14; if (f.titleB == null) f.titleB = !!(C.chart.titleText || {}).b; }
		if (k[0] === "ax" && /^title/.test(k[2])) { var a = C.chart.axes[k[1]], t = a.titleText || {}, g = f.ax = f.ax || {}; g = g[k[1]] = g[k[1]] || {}; if (g.title == null) g.title = a.title || ""; if (g.titleSz == null) g.titleSz = t.sz || 10; if (g.titleB == null) g.titleB = !!t.b; }
		for (var i = 0; i < k.length - 1; i++) q = q[k[i]] = q[k[i]] || {};
		q[k[k.length - 1]] = v; if (path === "axB" || path === "axSz") Object.keys(f.ax || {}).forEach(function (id) { delete f.ax[id][path === "axB" ? "b" : "sz"]; });
		C.put(f); chDone(); if (!quiet) chPaint();
	}
	function chMany(fn) { var C = chGet(chP); if (!C) return; chHist.push({ s: chState(C) }); var f = JSON.parse(JSON.stringify(C.fmt)); f = fn(f, C.chart) || f; C.put(f); chDone(); chPaint(); }
	function chUndo() { var C = chGet(chP), h = chHist.pop(); if (!C || !h) return; var s = JSON.parse(h.s); if (C.own && s[1]) { C.own.m.type = s[1][0]; C.own.m.stacked = s[1][1]; } C.put(s[0]); chDone(); chPaint(); }
	function chClose() { if (chEl) chEl.hidden = true; chP = null; }
	function chPlace() { if (!chEl || chEl.hidden) return; var a = app.getBoundingClientRect(), b = scroll.getBoundingClientRect(), g = grid.getBoundingClientRect(), low = a.width < 620; chEl.classList.toggle("is-low", low); chEl.style.top = low ? "auto" : Math.max(0, Math.round((a.height < 420 ? g.top : b.top) - a.top)) + "px"; chEl.style.bottom = low ? "0" : Math.max(0, Math.round(a.bottom - b.bottom)) + "px"; chEl.style.maxHeight = low ? Math.round(a.height * 0.52) + "px" : ""; }
	window.addEventListener("resize", chPlace);
	function chShow(ref, part) {
		var C = chGet(ref); if (!C) return;
		if (chP !== ref || chWs !== ws()) { chHist = []; chQ = ""; } chP = ref; chWs = ws();
		if (part) { chOpen = {}; chOpen[/^(title|legend)$/.test(part) ? part : /^ser:/.test(part) ? "ser" : part] = 1; }
		if (!chEl) chBuild(); chEl.hidden = false; pvClose(); chPlace(); chPaint();
		// the chart itself stays in sight beside (above) the panel
		var oe = $("xl-objs").querySelector(ref[0] === "m" ? '[data-mc="' + ref.slice(2) + '"]' : '[data-oi="' + ref.slice(2) + '"]');
		if (oe) { var r1 = oe.getBoundingClientRect(), b1 = scroll.getBoundingClientRect(), p1 = chEl.getBoundingClientRect(); if (chEl.classList.contains("is-low")) { var room = p1.top - b1.top; if (r1.bottom > p1.top || r1.top < b1.top) scroll.scrollTop += r1.top - b1.top - Math.max(4, (room - r1.height) / 2); if (r1.left < b1.left || r1.right > b1.right) scroll.scrollLeft += r1.left - b1.left - 4; } else { if (r1.right > p1.left - 8) scroll.scrollLeft += Math.max(0, Math.min(r1.right - p1.left + 12, r1.left - b1.left - 6)); if (r1.top < b1.top || r1.bottom > b1.bottom) scroll.scrollTop += Math.min(r1.top - b1.top - 6, Math.max(0, r1.bottom - b1.bottom + 8)); } }
		if (part) { var el = chEl.querySelector('[data-sec="' + (/^ser:/.test(part) ? "ser" : part) + '"]'), row = /^ser:/.test(part) && chEl.querySelector('[data-ser="' + part.slice(4) + '"]'); if (row) row.open = true; if (row || el) { var t = row || el; chEl.scrollTop += t.getBoundingClientRect().top - chEl.getBoundingClientRect().top - 48; } }
	}
	function chPaint() {
		var C = chGet(chP); if (!chEl || chEl.hidden) return; if (!C) { chClose(); return; }
		var ch = C.chart, f = C.fmt, top = chEl.scrollTop, open = {}; [].forEach.call(chEl.querySelectorAll("[data-ser]"), function (d) { if (d.open) open[d.getAttribute("data-ser")] = 1; });
		var A = function (p, t) { return ' data-ch="' + esc(p) + '" data-t="' + t + '"'; };
		var seg = function (p, cur, l, t) { return '<span class="xl-cseg" role="group">' + l.map(function (o) { var on = String(cur) === String(o[0]); return '<button type="button"' + A(p, t || "s") + ' data-v="' + esc(o[0] == null ? "" : o[0]) + '" aria-pressed="' + on + '"' + (o[2] ? ' title="' + esc(o[2]) + '"' : "") + ">" + o[1] + "</button>"; }).join("") + "</span>"; };
		var row = function (lab, h) { return '<div class="xl-crow"><span class="xl-clab">' + lab + "</span>" + h + "</div>"; };
		var chk = function (p, on, lab) { return '<label class="xl-cchk"><input type="checkbox"' + A(p, "b") + (on ? " checked" : "") + "> " + lab + "</label>"; };
		var txt = function (p, v, ph, w, t) { return '<input class="xl-in xl-ctxt"' + A(p, t || "s") + ' value="' + esc(v == null ? "" : v) + '" placeholder="' + esc(ph || "") + '" aria-label="' + esc(ph || "") + '"' + (w ? ' style="flex:0 1 ' + w + 'px"' : "") + ">"; };
		var rng = function (p, v, a, b, st, unit) { return '<input type="range"' + A(p, "n") + ' min="' + a + '" max="' + b + '" step="' + st + '" value="' + v + '"><output>' + v + (unit || "") + "</output>"; };
		var sz = function (p, v) { return '<span class="xl-cseg"><button type="button" data-step="-1"' + A(p, "n") + ' data-v="' + v + '" aria-label="Smaller">&minus;</button><span class="xl-csz">' + v + ' pt</span><button type="button" data-step="1"' + A(p, "n") + ' data-v="' + v + '" aria-label="Bigger">+</button></span>'; };
		var bold = function (p, on) { return '<button type="button" class="xl-cbt"' + A(p, "b") + ' data-v="' + !on + '" aria-pressed="' + !!on + '" title="Bold"><b>B</b></button>'; };
		var sec = function (id, name, h) { return '<details class="xl-csec" data-sec="' + id + '"' + (chOpen[id] ? " open" : "") + "><summary>" + name + '</summary><div class="xl-cin">' + h + "</div></details>"; };
		var M = chartModel(ch), base = ch.text || {}, lt = Object.assign({}, base, ch.legendText || {}), tt = ch.titleText || {}, S1 = []; ch.plots.forEach(function (p, pi) { p.series.forEach(function (s, k) { S1.push({ s: s, p: p, m: M.all[pi][k] }); }); });
		var axes = Object.keys(ch.axes).map(function (k) { return ch.axes[k]; }).filter(function (a) { return !a.deleted || f.ax && f.ax[a.id] && f.ax[a.id].hide; }), round = ch.plots[0] && /pie|doughnut/.test(ch.plots[0].type);
		var h = '<div class="xl-chh"><b>Format chart</b><button type="button" class="xl-link" data-ca2="undo"' + (chHist.length ? "" : " disabled") + '>Undo</button><button type="button" class="xl-link" data-ca2="reset" title="Back to how the chart was in the file">Reset</button><span class="xl-grow"></span><button type="button" class="xl-ib" data-ca2="close" aria-label="Close" title="Close">&times;</button></div><p class="xl-ctip">Click any part of the chart to change it.</p>';
		var tCur = C.own ? C.own.m.type + (C.own.m.stacked ? (C.own.m.stacked === "percent" ? ":p" : ":s") : "") : "";
		h += sec("look", "Look", (C.own ? row("Kind", '<select class="xl-in"' + A("type", "s") + ' aria-label="Kind of chart">' + [["column", "Columns"], ["column:s", "Columns, stacked"], ["column:p", "Columns, 100%"], ["bar", "Bars"], ["bar:s", "Bars, stacked"], ["line", "Line"], ["area", "Area"], ["area:s", "Area, stacked"], ["scatter", "Scatter"], ["pie", "Pie"], ["doughnut", "Doughnut"]].map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === tCur ? " selected" : "") + ">" + t[1] + "</option>"; }).join("") + "</select>") : "") +
			row("In one click", '<span class="xl-cseg"><button type="button" data-ca2="big" title="Large bold text and thick lines, for a screen or a slide">Presentation</button><button type="button" data-ca2="clean" title="No gridlines, legend below, thin text">Clean</button></span>') +
			'<div class="xl-clab">Colours</div><div class="xl-cpals">' + CH_PALS.map(function (p, i) { return '<button type="button" data-ca2="pal" data-i="' + i + '" title="' + p[0] + '" aria-label="' + p[0] + ' colours">' + p[1].split(" ").slice(0, 6).map(function (c) { return '<i style="background:#' + c + '"></i>'; }).join("") + "</button>"; }).join("") + "</div>" +
			row("Background", '<input type="color"' + A("bg", "c") + ' value="#' + (ch.bg || "FFFFFF").toLowerCase() + '" aria-label="Background colour"><button type="button" class="xl-cbt"' + A("bg", "s") + ' data-v="none">None</button>') +
			(ch.plots.some(function (p) { return p.type === "bar"; }) ? row("Gap between bars", rng("gap", ch.plots.filter(function (p) { return p.type === "bar"; })[0].gap, 0, 300, 10, "%")) : "") +
			'<label class="xl-cchk"><input type="checkbox" data-ca2="dark"' + (S.chartDark !== false ? " checked" : "") + "> Dark colours in dark mode <small>(only how it looks here)</small></label>");
		h += sec("title", "Title", txt("title", M.title || "", "No title") + row("Text", bold("titleB", f.titleB != null ? f.titleB : tt.b) + sz("titleSz", f.titleSz || tt.sz || base.sz || 14)));
		h += sec("legend", "Legend", row("Place", seg("legPos", ch.legend || "none", [["t", "Top"], ["b", "Bottom"], ["l", "Left"], ["r", "Right"], ["none", "Off"]])) + (ch.legend ? row("Text", bold("legB", lt.b) + sz("legSz", lt.sz || 10)) : ""));
		if (axes.length > 1) h += '<div class="xl-crow xl-call"><span class="xl-clab">Text of all axes</span>' + bold("axB", axes.every(function (a) { return a.text ? a.text.b : base.b; })) + sz("axSz", (axes[0].text || {}).sz || base.sz || 10) + "</div>";
		var xy = ch.plots.some(function (p) { return p.type === "scatter" || p.type === "bubble"; }), hbar = ch.plots.some(function (p) { return p.type === "bar" && p.dir === "bar"; });
		axes.sort(function (a, b) { return (a.kind === "val") - (b.kind === "val"); }).forEach(function (a) {
			var side = xy ? a.pos === "l" || a.pos === "r" : (a.kind === "val") !== hbar, P = "ax|" + a.id + "|", t = Object.assign({}, base, a.text || {}), q = f.ax && f.ax[a.id] || {}, num = a.kind === "val" || a.kind === "date", fm = q.fmt != null ? q.fmt : a.linked ? "" : a.fmt || "", isD = chDate(a.fmt), rot = t.rot == null ? null : t.rot;
			var nm = (side ? "Vertical axis" : "Horizontal axis") + ' <small>' + (side ? (a.pos === "r" ? "right" : "left") : a.pos === "t" ? "top" : "bottom") + (a.title ? ", " + esc(a.title) : "") + "</small>";
			h += sec("ax:" + a.id, nm, chk(P + "hide", a.deleted, "Hide this axis") + (a.deleted ? "" :
				'<div class="xl-clab">Direction of the labels</div>' + seg(P + "rot", rot == null ? "" : rot, side ? [["", "Automatic"], [0, "Flat"], [-90, "&#8593; Up"], [90, "&#8595; Down"]] : [["", "Auto"], [0, "Flat"], [-45, "&#8599; 45&deg;"], [-90, "&#8593; Up"], [45, "&#8600; 45&deg;"], [90, "&#8595; Down"]], "n") +
				(side ? "" : row("Any angle", rng(P + "rot", rot || 0, -90, 90, 5, "&deg;"))) +
				row("Text", bold(P + "b", t.b) + sz(P + "sz", t.sz || 10)) +
				(a.kind === "val" || a.kind === "date" ? row("From", txt(P + "min", chOut(a.min, a.fmt), "automatic", 104, "v") + '<span class="xl-clab">to</span>' + txt(P + "max", chOut(a.max, a.fmt), "automatic", 104, "v")) + row(isD ? "A label every (days)" : "A label every", txt(P + "unit", chOut(a.unit, isD ? "" : a.fmt), "automatic", 104, "v")) : row("Show every", txt(P + "skip", a.skip || "", "automatic", 104, "n") + '<span class="xl-clab">labels</span>')) +
				(num ? row("Numbers as", '<select class="xl-in"' + A(P + "fmt", "s") + ' aria-label="Number format">' + (CH_FMTS.some(function (x) { return x[0] === fm; }) ? "" : '<option value="' + esc(fm) + '" selected>' + esc(fm) + "</option>") + CH_FMTS.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === fm ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>") : "") +
				chk(P + "grid", a.grid, "Gridlines") + chk(P + "rev", a.rev, "Backwards order") +
				'<div class="xl-clab">Name of the axis</div>' + txt(P + "title", a.title || "", "No name") + (a.title ? row("", bold(P + "titleB", (a.titleText || {}).b) + sz(P + "titleSz", (a.titleText || {}).sz || 10)) : "")));
		});
		var hid = C.raw.hid || {}, many = S1.length > 9;
		h += sec("ser", "Lines and bars <small>" + S1.length + "</small>", (many ? '<input type="search" class="xl-in xl-ctxt" id="xl-chq" placeholder="Find one of ' + S1.length + '" aria-label="Find a line" value="' + esc(chQ) + '">' : "") + '<p class="xl-ctip">The eye hides a line only on your screen: nothing is taken out of the file.' + (Object.keys(hid).length ? ' <button type="button" class="xl-link" data-ca2="showall">Show all</button>' : "") + "</p>" + S1.map(function (e) {
			var s = e.s, P = "ser|" + s.idx + "|", li = /line|scatter|radar/.test(e.p.type), lb = s.labels || e.p.labels, off = !!s.look.noLine;
			return '<details class="xl-cser" data-ser="' + s.idx + '"' + (open[s.idx] ? " open" : "") + ' data-n="' + esc(e.m.name.toLowerCase()) + '"><summary><i style="background:#' + e.m.color + '"></i><span>' + esc(e.m.name) + '</span><button type="button" data-ca2="eye" data-i="' + s.idx + '" aria-pressed="' + !hid[s.idx] + '" title="Show or hide on this screen">' + (hid[s.idx] ? "Show" : "&#128065;") + '</button></summary><div class="xl-cin">' +
				(round ? "" : row("Colour", '<input type="color"' + A(P + "color", "c") + ' value="#' + e.m.color.toLowerCase() + '" aria-label="Colour">')) +
				(li ? row("Thickness", rng(P + "lw", s.look.lw || 2.25, 0.5, 8, 0.25, " pt")) + row("Style", seg(P + "dash", s.look.dash || "solid", [["solid", "&#9473;&#9473;", "Solid"], ["dash", "&#9476;&#9476;", "Dashes"], ["sysDot", "&#8943;&#8943;", "Dots"], ["lgDash", "&#9473; &#9473;", "Long dashes"]])) + chk(P + "line", !off, "Draw the line") + chk(P + "marker", s.marker ? s.marker !== "none" : e.p.type === "scatter", "Dots on the points") + (e.p.type === "radar" ? "" : chk(P + "smooth", s.smooth, "Smooth curve")) : "") + chk(P + "labels", !!(lb && (lb.val || lb.pct)), "Show the values") + "</div></details>";
		}).join(""));
		h += '<div class="xl-crow"><button type="button" class="xl-btn" data-ca2="png">Save picture</button><button type="button" class="xl-btn" data-ca2="copy">Copy picture</button>' + (C.own ? '<button type="button" class="xl-btn" data-ca2="del">Delete chart</button>' : "") + '</div><p class="xl-ctip">Saved into the file with the spreadsheet, so Excel shows it too.</p>';
		chEl.innerHTML = h; chEl.scrollTop = top; chFilter();
	}
	function chFilter() { [].forEach.call(chEl.querySelectorAll("[data-ser]"), function (d) { d.hidden = !!chQ && d.getAttribute("data-n").indexOf(chQ.toLowerCase()) < 0; }); }
	function chDate(fm) { return !!fm && fm !== "General" && /[yd]|mmm/i.test(fm.replace(/\[[^\]]*\]|"[^"]*"/g, "")); }
	function chOut(v, fm) { if (v == null) return ""; if (chDate(fm)) return new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, 10); if (fm && /h/i.test(fm)) { var m = Math.round(v * 1440); return Math.floor(m / 60) + ":" + ("0" + m % 60).slice(-2); } return String(+(+v).toPrecision(12)); }
	// what is typed for an axis: a number, 12%, 7:30 or a date
	function chIn(t) {
		t = String(t).trim(); if (!t) return null; var m = /^(-?\d+):(\d\d)$/.exec(t); if (m) return (+m[1] + m[2] / 60) / 24;
		if (/^-?[\d.,\s]+%$/.test(t)) return parseFloat(t.replace(/[,\s]/g, "")) / 100;
		if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(t)) { var p = t.split("-"); return Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5 + 25569; }
		var n = Number(t.replace(/[,\s$]/g, "")); return isFinite(n) ? n : undefined;
	}
	function chPicture(C, done) {
		var svg = O.chartSvg(C.chart, chartModel(C.chart), { w: 1200, h: 750, dark: false, fmt: fmtVal, z: 1.5 }), im = new Image(), u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
		im.onload = function () { var c = document.createElement("canvas"); c.width = 2400; c.height = 1500; c.getContext("2d").drawImage(im, 0, 0, 2400, 1500); URL.revokeObjectURL(u); c.toBlob(done, "image/png"); }; im.onerror = function () { toast("The picture could not be made."); }; im.src = u;
	}
	function chBuild() {
		chEl = document.createElement("aside"); chEl.className = "xl-chp"; chEl.setAttribute("aria-label", "Format chart"); app.appendChild(chEl);
		var val = function (e, v) { var t = e.getAttribute("data-t"); return t === "b" ? (typeof v === "boolean" ? v : v === "true") : t === "n" ? (v === "" ? null : +v) : t === "c" ? v.slice(1).toUpperCase() : v; };
		chEl.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return; var a = b.getAttribute("data-ca2"), C = chGet(chP), k = b.getAttribute("data-ch"); if (!C) return;
			if (b.closest("summary")) e.preventDefault();
			if (k) { var v = val(b, b.getAttribute("data-v")); if (b.hasAttribute("data-step")) v = Math.max(6, Math.min(48, Math.round(v + +b.getAttribute("data-step") * (v >= 20 ? 2 : 1)))); chSet(k, v); return; }
			if (a === "close") { chClose(); scroll.focus({ preventScroll: true }); } else if (a === "undo") chUndo(); else if (a === "reset") chMany(function () { return {}; });
			else if (a === "pal") chMany(function (f, ch) { var l = CH_PALS[+b.getAttribute("data-i")][1].split(" "), n = 0; f.ser = f.ser || {}; ch.plots.forEach(function (p) { p.series.forEach(function (s) { (f.ser[s.idx] = f.ser[s.idx] || {}).color = l[n++ % l.length]; }); }); });
			else if (a === "big") chMany(function (f, ch) { f.axB = f.legB = true; f.axSz = 14; f.legSz = 14; var t = chartModel(ch).title; if (t) { f.title = t; f.titleSz = 22; f.titleB = true; } f.ser = f.ser || {}; Object.keys(f.ax || {}).forEach(function (id) { delete f.ax[id].b; delete f.ax[id].sz; }); ch.plots.forEach(function (p) { p.series.forEach(function (s) { if (/line|scatter/.test(p.type) && !s.look.noLine) (f.ser[s.idx] = f.ser[s.idx] || {}).lw = 3.5; }); }); });
			else if (a === "clean") chMany(function (f, ch) { f.axB = f.legB = false; f.axSz = f.legSz = 11; if (ch.legend) f.legPos = "b"; f.ax = f.ax || {}; Object.keys(ch.axes).forEach(function (id) { (f.ax[id] = f.ax[id] || {}).grid = false; }); });
			else if (a === "eye") { var h = C.raw.hid = C.raw.hid || {}, i = b.getAttribute("data-i"); if (h[i]) delete h[i]; else h[i] = 1; C.chart.hid = h; drawObjects(true); chPaint(); }
			else if (a === "showall") { C.raw.hid = {}; C.chart.hid = null; drawObjects(true); chPaint(); }
			else if (a === "del") { chClose(); deleteChart(+C.ref.slice(2)); }
			else if (a === "png") chPicture(C, function (bl) { var l = document.createElement("a"), u = URL.createObjectURL(bl); l.href = u; l.download = (chartModel(C.chart).title || "chart").replace(/[^\w -]+/g, "").trim().slice(0, 60) + ".png"; l.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); });
			else if (a === "copy") { if (!navigator.clipboard || !window.ClipboardItem) { toast("This device can't copy pictures. Use Save picture."); return; } navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise(function (r) { chPicture(C, r); }) })]).then(function () { toast("Picture copied."); }, function () { toast("The picture could not be copied. Use Save picture."); }); }
		});
		chEl.addEventListener("input", function (e) { var t = e.target; if (t.id === "xl-chq") { chQ = t.value; chFilter(); return; } if (t.type === "range") { var o = t.nextElementSibling; if (o) o.textContent = t.value + (o.textContent.replace(/^-?[\d.]+/, "")); chSet(t.getAttribute("data-ch"), +t.value, true); } else if (t.type === "color" && t.hasAttribute("data-ch")) chSet(t.getAttribute("data-ch"), val(t, t.value), true); });
		chEl.addEventListener("change", function (e) {
			var t = e.target, k = t.getAttribute("data-ch"); if (t.getAttribute("data-ca2") === "dark") { S.chartDark = t.checked; save(); drawObjects(true); return; }
			if (!k) return; if (t.getAttribute("data-t") === "v") { var v = chIn(t.value); if (v === undefined) { toast("Type a number, 12%, 7:30 or a date like 2026-01-31. Empty = automatic."); return; } chSet(k, v); return; }
			chSet(k, t.type === "checkbox" ? t.checked : val(t, t.value));
		});
		chEl.addEventListener("toggle", function (e) { var id = e.target.getAttribute && e.target.getAttribute("data-sec"); if (id) { if (e.target.open) chOpen[id] = 1; else delete chOpen[id]; } }, true);
		chEl.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); chClose(); scroll.focus({ preventScroll: true }); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/^(text|search)$/.test(e.target.type || "")) { e.preventDefault(); e.stopPropagation(); chUndo(); } else e.stopPropagation(); });
	}
	$("xl-objs").addEventListener("pointerdown", function (e) { var o = e.target.closest(".xl-chart[data-oi]"); if (o && e.pointerType === "mouse" && !e.target.closest("button")) { e.stopPropagation(); e.preventDefault(); if (editing) commitEdit(); scroll.focus({ preventScroll: true }); } });
	$("xl-objs").addEventListener("click", function (e) {
		var o = e.target.closest && e.target.closest(".xl-chart[data-oi]"); if (!o) return; e.stopPropagation(); var pt = e.target.closest("[data-part]"), ref = "f:" + o.getAttribute("data-oi");
		if (e.target.closest(".xl-chfmt") && chP === ref) { chClose(); return; } chShow(ref, pt && pt.getAttribute("data-part"));
	});
	[scroll, $("xl-frz"), $("xl-frzc"), $("xl-fcols")].forEach(function (el) { el.addEventListener("pointerdown", function (e) { if (chP && !e.target.closest(".xl-obj")) chClose(); }); });
	// toolbar buttons that depend on the sheet (hidden rows / columns, charts, freeze)
	function toolState() {
		if (!wb) return;
		var hc = hiddenCounts(), hb = $("xl-hid"), ob = $("xl-objbtn"), x = sx(), f = frzOf();
		hb.hidden = !(hc.r || hc.c);
		hb.setAttribute("aria-pressed", String(!!S.showHidden));
		$("xl-hidn").textContent = (hc.r ? hc.r + " row" + (hc.r > 1 ? "s" : "") : "") + (hc.r && hc.c ? ", " : "") + (hc.c ? hc.c + " col" + (hc.c > 1 ? "s" : "") : "");
		hb.title = (S.showHidden ? "Showing" : "Show") + " the hidden rows and columns of this sheet (they stay hidden in the file)";
		ob.hidden = !((x && x.objects.length) || (ws()["!mescharts"] || []).length);
		ob.setAttribute("aria-pressed", String(!!S.objs));
		var gOn = gridOn(); grid.classList.toggle("xl-nogrid", !gOn);
		var gb = $("xl-gridbtn"); if (gb) { gb.setAttribute("aria-pressed", String(gOn)); gb.title = (gOn ? "Hide" : "Show") + " the gridlines of this sheet (saved in the file, like Excel's View > Gridlines)"; }
		var hd = $("xl-hdr"); hd.setAttribute("aria-pressed", String(!!(f.r || f.c)));
		$("xl-frzl").textContent = f.r || f.c ? "Frozen" + (f.r ? " " + f.r + "R" : "") + (f.c ? " " + f.c + "C" : "") : "Freeze";
		var fb = $("xl-frzfile"); if (fb) { fb.hidden = !(x && x.pane); if (x && x.pane) fb.querySelector("small").textContent = (x.pane.r ? x.pane.r + " row" + (x.pane.r > 1 ? "s" : "") : "") + (x.pane.r && x.pane.c ? " and " : "") + (x.pane.c ? x.pane.c + " column" + (x.pane.c > 1 ? "s" : "") : "") + ", as saved in the file"; }
	}

	/* ---------- selection ---------- */
	function minRow() { return -base; }
	function clampSel() {
		var lo = minRow();
		sel.ar = Math.max(lo, Math.min(NR - 1, sel.ar)); sel.fr = Math.max(lo, Math.min(NR - 1, sel.fr));
		sel.ac = Math.max(0, Math.min(NC - 1, sel.ac)); sel.fc = Math.max(0, Math.min(NC - 1, sel.fc));
	}
	function select(dr, c, extend, keepMode) {
		if (!tabKeep) tabAnchor = null;
		if (extend) { sel.fr = dr; sel.fc = c; }
		else { sel.ar = sel.fr = dr; sel.ac = sel.fc = c; }
		if (!keepMode) sel.mode = "";
		clampSel();
		reveal(sel.fr, sel.fc);
		showActive();
		render();
	}
	function reveal(dr, c) {
		var I = scrollInfo();
		if (dr >= 0) {
			var y = YD(dr), hh = rowH(dr), P = I.P;
			if (y < P) P = y; else if (y + hh > P + I.vh) P = y + hh - I.vh;
			if (P !== I.P) scroll.scrollTop = (I.T > I.H && I.H > I.vh) ? P * (I.H + RH - I.vh) / (I.T + RH - I.vh) : P;
		}
		if (c < FC) return;
		var x = colX[c] - FW, w = colX[c + 1] - colX[c];
		if (x < I.sl) scroll.scrollLeft = x; else if (x + w > I.sl + I.vw) scroll.scrollLeft = Math.min(x, x + w - I.vw);
	}
	function showActive() {
		if (!wb) return;
		var ar = actualRow(sel.ar), cell = getCell(ar, sel.ac), R = selRect();
		nameBox.value = R.r1 === R.r2 && R.c1 === R.c2 ? X.a1(ar, sel.ac) : X.a1(actualRow(R.r1), R.c1) + ":" + X.a1(actualRow(R.r2), R.c2);
		if (!editing) { fxin.value = editText(cell); fxFit(); }
		fxin.classList.toggle("is-ghost", !!(cell && cell.sp && !editing));
		status(); fmtState();
		var pvb = $("xl-pvbtn"); if (pvb) { var pva = ws()["!mespiv"] && pivotAt(ar, sel.ac); pvb.hidden = !pva; if (pva && pvPanelEl && !pvPanelEl.hidden && pvPanelP !== pva) { pvPanelP = pva; pvPanelPaint(); } }
	}
	function selectedActualRows() { var R = selRect(), out = []; for (var r = R.r1; r <= R.r2; r++) out.push(actualRow(r)); return out; }

	/* ---------- status bar ---------- */
	function status() {
		if (!wb) { $("xl-status").innerHTML = ""; return; }
		var parts = [], v = view(), R = selRect();
		parts.push("<span><b>" + esc(wb.SheetNames[si]) + "</b> &middot; " + nf(nRows) + " rows &times; " + nf(nCols) + " columns</span>");
		if (isSF(v)) parts.push("<span>Showing <b>" + nf(v.dataN != null ? v.dataN : v.rows.length) + "</b> of " + nf(Math.max(0, nRows - base)) + " rows (sorted / filtered view)</span>");
		var hc = hiddenCounts(), fz = frzOf();
		if (hc.r || hc.c) parts.push("<span>" + (hc.r ? nf(hc.r) + " hidden row" + (hc.r > 1 ? "s" : "") : "") + (hc.r && hc.c ? ", " : "") + (hc.c ? nf(hc.c) + " hidden column" + (hc.c > 1 ? "s" : "") : "") + (S.showHidden ? " (shown, striped headers)" : " (not shown)") + "</span>");
		if (base || FC) parts.push("<span>Frozen: " + (base ? base + " row" + (base > 1 ? "s" : "") : "") + (base && FC ? " and " : "") + (FC ? FC + " column" + (FC > 1 ? "s" : "") : "") + "</span>");
		var x0 = sx(), ar0 = actualRow(sel.ar);
		if (x0) x0.tables.forEach(function (t) { if (ar0 >= t.g.s.r && ar0 <= t.g.e.r && sel.ac >= t.g.s.c && sel.ac <= t.g.e.c) parts.push("<span>Table <b>" + esc(t.name) + "</b> (" + esc(t.ref) + (t.style ? ", " + esc(t.style.replace(/^TableStyle/, "")) : "") + ")</span>"); });
		var cnt = (R.r2 - R.r1 + 1) * (R.c2 - R.c1 + 1);
		if (cnt > 1 && cnt <= 400000) {
			var sum = 0, n = 0, filled = 0, c2 = Math.min(R.c2, nCols - 1);
			for (var r = Math.max(R.r1, minRow()); r <= R.r2; r++) {
				var ar = actualRow(r); if (ar == null || ar >= nRows) { if (!view()) break; continue; }
				var row = data()[ar]; if (!row) continue;
				for (var c = R.c1; c <= c2; c++) { var cell = row[c]; if (!cell || cell.t === "z") continue; filled++; if (cell.t === "n" && typeof cell.v === "number") { sum += cell.v; n++; } }
			}
			if (n) parts.push("<span>Sum <b>" + esc(X.fmtGeneral(+sum.toPrecision(15))) + "</b> &middot; Average <b>" + esc(X.fmtGeneral(+(sum / n).toPrecision(15))) + "</b> &middot; Count <b>" + nf(filled) + "</b></span>");
			else if (filled) parts.push("<span>Count <b>" + nf(filled) + "</b></span>");
		}
		var cell1 = getCell(actualRow(sel.ar), sel.ac);
		if (cell1 && cell1.f) {
			var unk = []; try { unk = X.unknownFunctions(X.parse(cell1.f)); } catch (e) { unk = ["?"]; }
			if (unk.length) parts.push('<span class="xl-warn">' + (unk[0] === "?" ? "This formula can't be read here" : "Uses " + esc(unk.join(", ")) + ", which this page can't calculate") + ": showing the value saved in the file.</span>");
		}
		if (cell1 && cell1.t === "n" && cell1.v < 0 && X.isClock(cell1.z || cell1.xz)) parts.push('<span class="xl-warn">This is ' + esc(X.spanText(-cell1.v)) + ' before midnight, and a time can\'t go below zero. For the evening before, use =MOD(your formula, 1).</span>');
		var ns = Object.keys(stale).length;
		if (ns) parts.push('<span class="xl-warn">' + nf(ns) + " formula" + (ns > 1 ? "s were" : " was") + " not recalculated (marked with a corner)</span>");
		$("xl-status").innerHTML = parts.join("");
	}

	/* ---------- editing ---------- */
	function placeEditor() {
		var I = scrollInfo(), dr = editing.dr, c = editing.c;
		ed.style.visibility = editing.si != null && editing.si !== si ? "hidden" : "";
		var top = dr < 0 ? CHH + YD(dr) + FR : CHH + FR + YD(dr) - I.P, left = c < FC ? HW + colX[c] : HW + colX[c] - I.sl;
		ed.style.left = left + "px"; ed.style.top = top + "px";
		ed.style.minWidth = (colX[c + 1] - colX[c] + 1) + "px"; ed.style.height = "auto";
		ed.style.whiteSpace = "pre"; ed.style.width = "1px";
		var need = ed.scrollWidth + 6, room = grid.clientWidth - left - 4; ed.style.width = Math.min(room, Math.max(colX[c + 1] - colX[c] + 1, need)) + "px";
		ed.style.whiteSpace = need > room ? "pre-wrap" : "pre";   // a long text goes on in the next line, in the coloured copy too
		ed.style.height = Math.max(rowH(dr) + 1, ed.scrollHeight + 2) + "px";
		paintEdHL();
	}
	function startEdit(text, where) {
		if (!wb) return;
		if (editing) commitEdit();
		var ar = actualRow(sel.ar), cell = getCell(ar, sel.ac);
		editing = { dr: sel.ar, c: sel.ac, ar: ar, si: si, where: where || "cell", orig: cell && cell.sp ? "" : editText(cell), mode: text != null ? "enter" : "edit", pick: null };
		if (editing.where === "cell") {
			ed.hidden = false; ed.value = text != null ? text : (cell && cell.sp ? "" : editing.orig);
			placeEditor(); ed.focus(); var n = ed.value.length; ed.setSelectionRange(n, n);
			if (text != null) acInput({ inputType: "insertText" });
			fxin.value = ed.value;
		}
		refHL(); status();
	}
	// the formula bar: one line, and while text with line breaks is edited in it, as many as it has (up to 6)
	function fxFit() { var on = editing && editing.where === "bar" && hasNl(fxin.value); fxin.style.height = on ? Math.min(6, fxin.value.split("\n").length) * 24 + 10 + "px" : ""; if (!on) fxin.scrollTop = 0; }
	function cancelEdit() { acHide(); if (!editing) return; backToEditSheet(); var w = editing.where; editing = null; fxFit(); ed.hidden = true; hlRefs = []; paintEdHL(); fxin.value = editText(getCell(actualRow(sel.ar), sel.ac)); if (w === "cell") scroll.focus({ preventScroll: true }); note(""); render(); status(); }
	function commitEdit() {
		acHide();
		if (!editing) return true;
		var e = editing, val = e.where === "cell" ? ed.value : fxin.value;
		if (isFormulaText(val)) val = autoClose(val);
		else if (e.where === "cell" && val && e.mode === "enter") { var ex = acExact(val); if (ex && ex !== val) val = ex; }
		backToEditSheet();
		if (val === e.orig.replace(/\r\n?/g, "\n")) { editing = null; ed.hidden = true; hlRefs = []; paintEdHL(); fxFit(); render(); return true; }
		var bad = dvCheck(e.ar, e.c, val);
		if (bad && bad.stop) { note(esc(bad.text) + " <small>(Esc puts the old value back.)</small>", true); if (e.where === "cell") ed.focus(); else fxin.focus(); return false; }
		if (bad) toast(bad.text);
		try { setCells([{ r: e.ar, c: e.c, text: val }], "Edit " + X.a1(e.ar, e.c)); }
		catch (err) { note(esc(err.message || "That formula can't be read."), true); if (e.where === "cell") ed.focus(); else fxin.focus(); return false; }
		editing = null; ed.hidden = true; hlRefs = []; paintEdHL(); fxFit(); note(""); render();
		return true;
	}
	function buildCell(text, old, pos) {
		var p = X.parseInput(text), cell;
		// a cell formatted as Text (@) keeps what is typed as text, like Excel (a leading = still makes a formula there)
		if (old && old.z === "@" && p.f == null && p.t !== "z") {
			cell = { t: "s", v: String(text).replace(/^'/, ""), z: "@" };
			if (old.s) cell.s = old.s; if (old.ml) cell.ml = old.ml; if (old.xs != null) { cell.xs = old.xs; cell.xz = old.xz; }
			return cell;
		}
		if (p.f != null) {
			var ast;
			try { ast = X.parse(p.f); } catch (e) { throw new Error("That formula can't be read: " + e.message + " (start with an apostrophe, like '=, to type it as text)"); }
			var unk = X.unknownFunctions(ast);
			cell = unk.length ? { t: "e", v: 29, w: "#NAME?", f: p.f, da: 1 } : { t: "n", v: 0, f: p.f, da: 1 };
			var oz = old && (old.z || old.xz);
			if (old && old.z) cell.z = old.z;
			if (!oz || oz === "General") { var rz = X.resultFmt(ast, fmtAt()); if (rz) cell.z = rz; }   // 4:20 PM minus 1 hour is a time again
		} else if (p.t === "z") {
			if (old && (old.s || old.xs != null || old.ml || old.z)) { var stub = { t: "z" }; if (old.s) stub.s = old.s; if (old.ml) stub.ml = old.ml; if (old.z) stub.z = old.z; if (old.xs != null) { stub.xs = old.xs; stub.xz = old.xz; } return stub; }
			return undefined;
		} else {
			cell = { t: p.t, v: p.v };
			if (p.z) cell.z = p.z;
			if (p.z && /%/.test(p.z) && old && old.z && /%/.test(old.z)) cell.z = old.z;   // "50%" typed into a 0.0% cell keeps 0.0%
			else if (p.t === "n" && old && old.z && (old.t === "n" || old.t === "z")) cell.z = old.z;
		}
		if (old && old.s) cell.s = old.s;
		if (old && old.ml) cell.ml = old.ml;
		if (old && old.xs != null) { cell.xs = old.xs; cell.xz = old.xz; if (!cell.z && old.xz && old.t === "z" && p.t === "n") cell.z = old.xz; }
		if (p.f == null && p.t === "n") {
			// like Excel: a date typed under dates (or a number under formatted numbers) takes the column's format
			var ownD = old && (X.isDateFmt(old.z) ? old.z : X.isDateFmt(old.xz) ? old.xz : null);
			if (p.date) { var dz = ownD || (pos && neighbourFmt(pos.r, pos.c, true)); cell.z = dz && p.clock ? X.withClock(dz) : dz || p.z; }
			else if (p.time) {   // a time keeps the cell's own (else the column's) time format, like 08:59 AM
				var ownT = old && (X.isTimeFmt(old.z) ? old.z : X.isTimeFmt(old.xz) ? old.xz : null);
				cell.z = ownT || (pos && neighbourFmt(pos.r, pos.c, "time")) || p.z;
			}
			else if (!p.z && !cell.z && pos) { var nz = neighbourFmt(pos.r, pos.c, false); if (nz) cell.z = nz; }
		}
		return cell;
	}
	// the number format of the cells a formula reads, for X.resultFmt
	var inNow = null;   // what setCells is putting in: a pasted block has its times and its formulas in one go
	function fmtAt() {
		return function (sheet, r, c) {
			var tx = inNow && sheet == null ? inNow[r + ":" + c] : null;
			if (tx != null && !isFormulaText(tx)) { var q = X.parseInput(tx); if (q.date || q.time) return q.z; if (q.t !== "n") return null; }
			var w = sheet == null ? ws() : wb.Sheets[wb.SheetNames.find(function (n) { return n.toLowerCase() === String(sheet).toLowerCase(); })], d = w && w["!data"], cl = d && d[r] && d[r][c];
			if (!cl) return null;
			if (cl.t === "s" || cl.t === "str") { var p = X.parseInput(String(cl.v)); return p.date || p.time ? p.z : null; }   // a time kept as text
			return cl.t === "n" ? cl.z || cl.xz || null : null;
		};
	}
	// the number format of the nearest filled cell above (else below) in the same column, if it is the same kind (date / number)
	function neighbourFmt(r, c, wantDate) {
		var d = data();
		for (var dir = -1; dir <= 1; dir += 2) {
			for (var i = 1, rr = r + dir; i <= 12 && rr >= 0 && rr < d.length + 1; i++, rr += dir) {
				var row = d[rr], cl = row && row[c];
				if (!cl || cl.t === "z" || (cl.t === "s" && cl.v === "")) continue;
				if (cl.t !== "n") break;
				var z = cl.z || cl.xz;
				if (!z || z === "General") break;
				if (wantDate === "time" ? X.isTimeFmt(z) : X.isDateFmt(z) === wantDate) return z;
				break;
			}
		}
		return null;
	}
	function ensureCalc() {
		if (!calc) calc = new X.Calc({ sheets: wb.SheetNames.map(function (n) { return { name: n, get data() { var w = wb.Sheets[n]; if (!w["!data"]) w["!data"] = []; return w["!data"]; } }; }), names: bookNames, tables: calcTables });
		calc.rowHidden = function (s, r) { var w = wb.Sheets[wb.SheetNames[s]], m = w && w["!rows"]; return !!(m && m[r] && m[r].hidden); };
		return calc;
	}
	function resetCalc() { calc = null; }
	function writeCells(s, list, which) {
		var w = wb.Sheets[wb.SheetNames[s]], d = w["!data"] || (w["!data"] = []), C = ensureCalc(), changed = [];
		if (!jReplaying) jAdd(wb.SheetNames[s], list, which);
		list.forEach(function (x) {
			var cell = x[which];
			if (!d[x.r]) d[x.r] = [];
			d[x.r][x.c] = cell;
			if (cell && cell.f) C.add(s, x.r, x.c, cell.f); else C.remove(s, x.r, x.c);
			delete stale[s + ":" + x.r + ":" + x.c];
			changed.push({ si: s, r: x.r, c: x.c });
		});
		var res = C.recalc(changed);
		res.stale.forEach(function (p) { stale[p.si + ":" + p.r + ":" + p.c] = p.unknown; });
		if (res.cycles) { var cc = res.cycleCells[0]; note("Circular reference: a formula refers to its own cell" + (cc ? " (" + esc((cc.si !== s ? wb.SheetNames[cc.si] + "!" : "") + X.a1(cc.r, cc.c)) + ")" : "") + ", directly or through other cells, so it shows #CYCLE!.", true); }
		return res;
	}
	function setCells(list, label) {
		var s = si, ch = [];
		if (ws()["!mespiv"] && list.some(function (x) { return pivotAt(x.r, x.c); })) { toast("That's part of a pivot table: change it with the PivotTable panel (Insert ▾ or the PivotTable button), or Refresh it."); return; }
		inNow = {}; list.forEach(function (x) { inNow[x.r + ":" + x.c] = x.text; });
		try { list.forEach(function (x) { var b = getCell(x.r, x.c); var a = buildCell(x.text, b, x); if (!b && !a) return; if (a && x.z && (a.f || a.t === "n")) a.z = x.z; if (a && a.t === "s" && hasNl(a.v)) setMl(a, { wrap: true }); ch.push({ r: x.r, c: x.c, b: b, a: a }); }); } finally { inNow = null; }
		if (!ch.length) return;
		// a table's heading changed: formulas link only the table columns they read (by name), so they are linked again
		if (ch.some(function (x) { var t = tableAt(x.r, x.c); return t && t.header !== false && x.r === t.g.s.r; })) resetCalc();
		var res = writeCells(s, ch, "a");
		pushUndo(growOp(widenOp({ k: "cells", si: s, ch: ch, label: label })));
		afterChange(ch.some(function (x) { return x.r >= nRows || x.c >= nCols; }) || ch.some(function (x) { return !x.a; }) || !!(res && res.spilled.length));
	}
	function afterChange(redim) {
		if (redim) { var r0 = NR, c0 = NC; dims(); setRef(); layout(); if (NR !== r0 || NC !== c0) clampSel(); }
		dver++; file.dirty = true; file.saved = false; renderName(); showActive(); render(); drawObjects(); autosave();
		if (hits.length || $("xl-q").value) runFind(true);
		pvAutoSoon();
	}
	function pushUndo(op) { undo.push(op); if (undo.length > 200) undo.shift(); var structs = undo.filter(function (o) { return o.k === "struct"; }); if (structs.length > 12) undo.splice(undo.indexOf(structs[0]), 1); redo = []; undoBtns(); }
	function undoBtns() { $("xl-undo").disabled = !undo.length; $("xl-redo").disabled = !redo.length; $("xl-undo").title = undo.length ? "Undo " + (undo[undo.length - 1].label || "") + kT(" (Ctrl+Z)") : kT("Undo (Ctrl+Z)"); }
	function doUndo(isRedo) {
		if (editing) cancelEdit();
		var from = isRedo ? redo : undo, to = isRedo ? undo : redo, op = from.pop();
		if (!op) return;
		if (op.k === "cells") {
			if (op.si !== si) showSheet(op.si);
			if (op.nocalc) { var d0 = wb.Sheets[wb.SheetNames[op.si]]["!data"]; op.ch.forEach(function (x) { if (!d0[x.r]) d0[x.r] = []; d0[x.r][x.c] = isRedo ? x.a : x.b; }); cssCache = {}; if (op.rowsB) { wb.Sheets[wb.SheetNames[op.si]]["!rows"] = (isRedo ? op.rowsA : op.rowsB).slice(); layout(); } if (op.colsB) { wb.Sheets[wb.SheetNames[op.si]]["!cols"] = (isRedo ? op.colsA : op.colsB).map(function (o) { return o && Object.assign({}, o); }); layout(); } }
			else { writeCells(op.si, op.ch, isRedo ? "a" : "b"); if (op.rowsB) { ws()["!rows"] = (isRedo ? op.rowsA : op.rowsB).slice(); layout(); } if (op.colsB) { ws()["!cols"] = (isRedo ? op.colsA : op.colsB).map(function (o) { return o && Object.assign({}, o); }); layout(); } }
			var f = op.ch[0], dr = f ? displayRow(f.r) : null;
			if (dr != null) { sel.ar = sel.fr = dr; sel.ac = sel.fc = f.c; }
		} else if (op.k === "struct") {
			var oldV = views; restore(isRedo ? op.after : op.before);
			if (op.si != null && op.si < wb.SheetNames.length) si = op.si;
			afterStruct(oldV);
		}
		to.push(op); undoBtns();
		afterChange(true);
		toast((isRedo ? "Redo: " : "Undo: ") + (op.label || "change"));
	}

	/* ---------- structural changes (rows, columns, sheets) ---------- */
	function snapshot() {
		var snap = { ops: wb.__ops || null, cut: Object.assign({}, file && file.colSheets), names: wb.SheetNames.slice(), wbs: wb.Workbook && wb.Workbook.Sheets ? JSON.parse(JSON.stringify(wb.Workbook.Sheets)) : null, sheets: {} };
		wb.SheetNames.forEach(function (n) {
			var w = wb.Sheets[n];
			snap.sheets[n] = { ws: w, data: (w["!data"] || []).map(function (r) { return r && r.slice(); }), cols: w["!cols"] ? w["!cols"].map(function (o) { return o && Object.assign({}, o); }) : null, ref: w["!ref"],
				rows: w["!rows"] ? w["!rows"].slice() : null, merges: w["!merges"] ? w["!merges"].map(function (g) { return { s: Object.assign({}, g.s), e: Object.assign({}, g.e) }; }) : null,
				x: modelSnap(w), pv: (w["!mespiv"] || []).map(function (p) { return { p: p, spec: JSON.stringify(p.spec), g: p.g, pg: p.pg, res: p.res, kindsOk: p.kindsOk, changed: p.changed, sig: p.sig }; }),
				mine: JSON.stringify({ t: (w["!mestables"] || []).map(function (t) { var o = Object.assign({}, t); delete o.els; return o; }), c: (w["!mescharts"] || []).map(function (c) { return { id: c.id, m: c.m, range: c.range, byRow: c.byRow, at: c.at, name: c.name }; }), f: w["!mescf"] || [] }) };
		});
		return snap;
	}
	function restore(snap) {
		wb.SheetNames = snap.names.slice(); wb.Sheets = {}; wb.__ops = snap.ops; if (file) file.colSheets = Object.assign({}, snap.cut);
		if (snap.wbs && wb.Workbook) wb.Workbook.Sheets = JSON.parse(JSON.stringify(snap.wbs));
		snap.names.forEach(function (n) {
			var s = snap.sheets[n], w = s.ws;
			w["!data"] = s.data.map(function (r) { return r && r.slice(); });
			if (s.cols) w["!cols"] = s.cols.map(function (o) { return o && Object.assign({}, o); }); else delete w["!cols"];
			if (s.rows) w["!rows"] = s.rows.slice(); else delete w["!rows"];
			if (s.merges) w["!merges"] = s.merges.map(function (g) { return { s: Object.assign({}, g.s), e: Object.assign({}, g.e) }; }); else delete w["!merges"];
			w["!ref"] = s.ref; wb.Sheets[n] = w;
			modelRestore(w, s.x);
			w["!mespiv"] = (s.pv || []).map(function (o) { var p = o.p; p.spec = JSON.parse(o.spec); p.g = o.g; p.pg = o.pg; p.res = o.res; p.kindsOk = o.kindsOk; p.changed = o.changed || p.changed; p.sig = o.sig; return p; });
			var mine = JSON.parse(s.mine || "{}"); w["!mestables"] = mine.t || []; w["!mescharts"] = (mine.c || []).map(function (c) { chartBuild(c); return c; }); w["!mescf"] = mine.f || [];
		});
		stale = {}; cssCache = {}; cfc = null;
	}
	// what ooxml.js read for a sheet and that moves with inserted / deleted rows: tables, conditional formatting, row styles
	function modelSnap(w) { var x = sx(w); if (!x) return null; return { tables: x.tables.map(function (t) { return [t, t.g, t.ref, t.totals, t.totCh, t.fcols]; }), af: x.af && [x.af, x.af.g, x.af.fcols], cf: x.cf.map(function (r) { return [r, r.ranges, r.formulas]; }), cfRaw: x.cfRaw.slice(), dvRaw: x.dvRaw, extRaw: x.extRaw, rowXf: x.rowXf }; }
	function modelRestore(w, m) { var x = sx(w); if (!x || !m) return; x.tables = m.tables.map(function (a) { a[0].g = a[1]; a[0].ref = a[2]; a[0].totals = a[3]; a[0].totCh = a[4]; a[0].fcols = a[5]; return a[0]; }); if (m.af) { x.af = m.af[0]; x.af.g = m.af[1]; x.af.fcols = m.af[2]; } x.cf = m.cf.map(function (a) { a[0].ranges = a[1]; a[0].formulas = a[2]; a[0].__v = -1; return a[0]; }); x.cfRaw = m.cfRaw.slice(); x.dvRaw = m.dvRaw; x.extRaw = m.extRaw; x.rowXf = m.rowXf; }
	// a table whose file filter was changed / cleared here (view.tov) stays that way after rows or columns change: otherwise the
	// rows Excel saved as hidden came back hidden, which looked like the file had gone back to its saved filter
	function keepTov(old) {
		Object.keys(old || {}).forEach(function (n) {
			var o = old[n], w = wb.Sheets[n], x = w && sx(w); if (!o || !x) return;
			var tabs = (x.tables || []).concat(w["!mestables"] || [], x.af || []), byName = {};
			tabs.forEach(function (t) { if (t && t.g && t.name) byName[t.name] = t; });
			var tov = {}, any = false;
			Object.keys(o.tov || {}).forEach(function (name) { var t = byName[name]; if (t) { tov[name] = [t.g.s.r + (t.header ? 1 : 0), t.g.e.r - (t.totals ? 1 : 0)]; any = true; } });
			// a table's column filters stay too (a sort of the table or a row added to it used to clear every filter of the sheet):
			// moved with the table's new rows, and with its columns when the filter knows which column of the table it is (tc)
			var keep = [];
			(o.filters || []).forEach(function (f) {
				var t = f.t && byName[f.t]; if (!t) return;
				var c = f.tc != null ? t.g.s.c + f.tc : f.c; if (c < t.g.s.c || c > t.g.e.c) return;
				keep.push(Object.assign({}, f, { c: c, r1: t.g.s.r + (t.header ? 1 : 0), r2: t.g.e.r - (t.totals ? 1 : 0) }));
			});
			if (any || keep.length) views[n] = { sort: null, filters: keep, rows: null, tov: any ? tov : undefined };
		});
	}
	function afterStruct(old) {
		// the selection counts shown rows: turn it into the sheet's own row before the old view goes, or it lands on another row
		var ov = old && old[wb.SheetNames[si]], a0 = ov && ov.rows && sel.ar >= 0 ? ov.rows[sel.ar] : null;
		if (a0 != null) { sel.ar = sel.fr = a0 - base; }
		resetCalc(); views = {}; keepTov(old); si = Math.min(si, wb.SheetNames.length - 1); dims(); layout(); ensureView(); renderSheets(); clampSel();
	}
	function struct(label, fn, soft) {
		if (editing) commitEdit();
		var hadView = isSF(), oldViews = Object.assign({}, views);
		if (view()) { views[wb.SheetNames[si]] = null; layout(); }
		var before = snapshot(), s0 = si, nm0 = wb.SheetNames[si], names0 = wb.SheetNames.join("\u0001");
		var changedF = fn(); stale = {};
		// charts and pictures are never dropped any more: fn() logs what it did in wb.__ops and the saver moves them and rewrites their
		// references (a "Sleep Chart" sheet lost its chart whenever rows changed on the "Sleep" sheet it reads, 2026-12-20 / 21)
		if (file && (soft === "rows" || !soft)) {
			file.structN = (file.structN || 0) + 1;   // something moved: pivot tables are written new instead of copied (columns cut through a table: insertCols)
		}
		resetCalc();
		if (changedF && changedF.length) { var C = ensureCalc(), res = C.recalc(changedF); res.stale.forEach(function (p) { stale[p.si + ":" + p.r + ":" + p.c] = p.unknown; }); }
		var after = snapshot();   // with the results worked out: Redo brought new formulas back as 0
		pushUndo({ k: "struct", before: before, after: after, si: s0, label: label });
		afterStruct(oldViews); jStruct();
		afterChange(true);
		if (hadView && !isSF()) note("The sort / filter view was cleared before changing rows or columns.");
	}
	function adjustAll(op) {
		var changed = [];
		wb.SheetNames.forEach(function (n, s) {
			var d = wb.Sheets[n]["!data"] || [];
			for (var r = 0; r < d.length; r++) {
				var row = d[r]; if (!row) continue;
				for (var c = 0; c < row.length; c++) {
					var cell = row[c]; if (!cell || !cell.f) continue;
					var f2 = X.adjust(cell.f, { axis: op.axis, at: op.at, n: op.n, sheet: op.sheet, here: n });
					if (f2 !== cell.f) { var nc = Object.assign({}, cell, { f: f2 }); delete nc.w; row[c] = nc; changed.push({ s: s, r: r, c: c }); }
				}
			}
		});
		return changed;
	}
	function finalPositions(changed) { return changed.map(function (p) { return { si: p.s, r: p.r, c: p.c }; }); }
	// grow: a table that should take in the new rows even though they go just below its last row (Tab in its last cell)
	function insertRows(at, n, grow) {
		var v0 = views[wb.SheetNames[si]], filt = n > 0 && !!((v0 && v0.filters && v0.filters.length) || fileTableFilters().filters.length);
		struct((n > 0 ? "Insert " : "Delete ") + Math.abs(n) + " row" + (Math.abs(n) > 1 ? "s" : ""), function () { return shiftRows(at, n, grow, filt); }, "rows");
	}
	function shiftRows(at, n, grow, filt) {
			var d = data(), name = wb.SheetNames[si];
			if (n > 0) { while (d.length < at) d.push(undefined); var add = []; for (var i = 0; i < n; i++) add.push(undefined); Array.prototype.splice.apply(d, [at, 0].concat(add)); }
			else d.splice(at, -n);
			var rm = ws()["!rows"]; if (rm && rm.length > at) { if (n > 0) Array.prototype.splice.apply(rm, [at, 0].concat(new Array(n))); else rm.splice(at, -n); }
			if (filt) { rm = ws()["!rows"] || (ws()["!rows"] = []); for (var k = at; k < at + n; k++) rm[k] = { mesNew: true }; }   // stays in view under the filter (rowNew)
			// a row added at the end of a table: formatting rules that stop at its last data row take in the new rows too (as in Excel)
			rowGrow = n > 0 ? tablesHere().filter(function (T) { return (T.totals && T.g.e.r === at) || (grow && T.t === grow); }).map(function (T) { return { c1: T.g.s.c, c2: T.g.e.c, r0: T.g.s.r }; }) : null;
			addOp({ t: "shift", sheet: name, axis: "r", at: at, n: n, grow: rowGrow });
			try { shiftMerges("r", at, n); shiftObjects("r", at, n, name); } finally { rowGrow = null; }
			if (grow && n > 0 && grow.g.e.r === at - 1) { grow.g = { s: Object.assign({}, grow.g.s), e: { r: at + n - 1, c: grow.g.e.c } }; grow.ref = X.rangeA1(grow.g); delete grow.__cols; }
			var changed = finalPositions(adjustAll({ axis: "r", at: at, n: n, sheet: name }));
			if (n > 0) changed = changed.concat(formatNewRows(at, n));
			// formulas that use table names (Table1[Goals], [@Date]...) now cover a different range: work them out again
			wb.SheetNames.forEach(function (nm, s2) { (wb.Sheets[nm]["!data"] || []).forEach(function (row, r) { if (row) row.forEach(function (cell, c) { if (cell && cell.f && cell.f.indexOf("[") >= 0) changed.push({ si: s2, r: r, c: c }); }); }); });
			return changed;
	}
	// new rows look like the row above them (Excel's "format same as above"); in a table they also get its calculated-column formulas.
	// The row above is skipped when it is a table's header or total row (then the row below is used).
	function formatNewRows(at, n) {
		var d = data(), out = [], tabs = tablesHere();
		var specialRow = function (r, c) { for (var i = 0; i < tabs.length; i++) { var t = tabs[i]; if (c >= t.g.s.c && c <= t.g.e.c && ((t.header && r === t.g.s.r) || (t.totals && r === t.g.e.r))) return true; } return false; };
		var inTable = function (r, c) { for (var i = 0; i < tabs.length; i++) { var t = tabs[i]; if (r >= t.g.s.r && r <= t.g.e.r && c >= t.g.s.c && c <= t.g.e.c) return t; } return null; };
		var above = d[at - 1] || [], below = d[at + n] || [], w = Math.max(above.length, below.length);
		for (var c = 0; c < w; c++) {
			var src = at - 1, cell = above[c];
			if (at === 0 || specialRow(at - 1, c)) { src = at + n; cell = below[c]; if (specialRow(src, c)) continue; }
			if (!cell) continue;
			var t = inTable(at, c);
			for (var i = 0; i < n; i++) {
				var r = at + i, nc;
				if (t && cell.f && !cell.sp) { nc = cloneFor(cell, r - src, 0); delete nc.v; nc.t = "n"; nc.v = 0; out.push({ si: si, r: r, c: c }); }
				else { if (cell.xs == null && !cell.s && !cell.ml && !cell.z) continue; nc = { t: "z" }; if (cell.xs != null) { nc.xs = cell.xs; if (cell.xz) nc.xz = cell.xz; } if (cell.s) nc.s = cell.s; if (cell.ml) nc.ml = cell.ml; if (cell.z) nc.z = cell.z; }
				if (!d[r]) d[r] = [];
				d[r][c] = nc;
			}
		}
		return out;
	}
	// tables of this sheet (from the file and made here): {g, header, totals, name, mine, t}
	function tablesHere() {
		var out = [], x = sx();
		(x && x.tables || []).forEach(function (t) { out.push({ g: t.g, header: t.header, totals: t.totals, name: t.name, t: t }); });
		(ws()["!mestables"] || []).forEach(function (t) { out.push({ g: t.g, header: t.header, totals: t.totals, name: t.name, mine: true, t: t }); });
		return out;
	}
	function anyTableAt(ar, c) { var l = tablesHere(); for (var i = 0; i < l.length; i++) { var g = l[i].g; if (ar >= g.s.r && ar <= g.e.r && c >= g.s.c && c <= g.e.c) return l[i]; } return null; }
	function insertCols(at, n) {
		struct((n > 0 ? "Insert " : "Delete ") + Math.abs(n) + " column" + (Math.abs(n) > 1 ? "s" : ""), function () {
			var d = data(), name = wb.SheetNames[si], w = ws();
			var spl = function (arr) { if (!arr) return; if (n > 0) { if (arr.length < at) return; var add = []; for (var i = 0; i < n; i++) add.push(undefined); Array.prototype.splice.apply(arr, [at, 0].concat(add)); } else arr.splice(at, -n); };
			d.forEach(function (row, i) { if (row) spl(row); });
			if (w["!cols"]) spl(w["!cols"]);
			addOp({ t: "shift", sheet: name, axis: "c", at: at, n: n });
			// only a table (or a formula rule) that the change cuts through needs its columns rebuilt; tables beside it just move
			var xt = sx(); if (xt && (xt.tables || []).some(function (t) { return n > 0 ? at > t.g.s.c && at <= t.g.e.c : at <= t.g.e.c && at - n - 1 >= t.g.s.c; })) (file.colSheets || (file.colSheets = {}))[name] = 1;
			shiftMerges("c", at, n); shiftObjects("c", at, n, name);
			return finalPositions(adjustAll({ axis: "c", at: at, n: n, sheet: name }));
		});
	}
	function shiftMerges(axis, at, n) {
		var w = ws(), list = w["!merges"]; if (!list || !list.length) return;
		var k = axis, out = [];
		list.forEach(function (g0) {
			var g = { s: Object.assign({}, g0.s), e: Object.assign({}, g0.e) };
			if (n > 0) { if (g.s[k] >= at) g.s[k] += n; if (g.e[k] >= at) g.e[k] += n; }
			else { var a = at, b = at - n - 1; if (g.e[k] < a) { /* above */ } else if (g.s[k] > b) { g.s[k] += n; g.e[k] += n; } else { var s2 = g.s[k] < a ? g.s[k] : a, e2 = g.e[k] > b ? g.e[k] + n : a - 1; if (e2 < s2) return; g.s[k] = s2; g.e[k] = e2; } }
			if (g.e.r > g.s.r || g.e.c > g.s.c) out.push(g);
		});
		w["!merges"] = out;
	}
	function rowsCols(kind) {
		if (!wb) return;
		var R = selRect(), rows = selectedActualRows().filter(function (r) { return r != null; });
		var rmin = Math.min.apply(null, rows), rmax = Math.max.apply(null, rows);
		// filtered / sorted: only rows next to each other in the sheet are taken together, never the hidden rows between them
		var filt = isSF() || fileTableFilters().filters.length > 0 || !!(sx() && (sx().tables || []).some(function (t) { return t.fok === false; })), part = false;
		if (!rows.length) return;
		if (filt) { rmin = rmax = rows[0]; for (var q = 1; q < rows.length && rows[q] === rmax + 1; q++) rmax++; part = q < rows.length; }
		var nrSel = rmax - rmin + 1, ncSel = R.c2 - R.c1 + 1;
		if (sel.mode === "all") { nrSel = Math.max(1, nRows); ncSel = Math.max(1, nCols); }
		// the view is worked out again after rows change: put the selection back on the new rows (on what took a deleted row's place)
		var ac0 = sel.ac, fc0 = sel.fc, mode0 = sel.mode, back = function (at, n) {
			if (!filt) return;
			var a = displayRow(at), b = displayRow(at + n - 1); if (a == null) a = drNear(at); if (a == null) return; if (b == null) b = a;
			select(a, ac0); sel.fr = b; sel.fc = fc0; sel.mode = mode0; clampSel(); showActive(); render();
		};
		var nIns = sel.mode === "row" ? nrSel : 1;
		if (kind === "row-above") { insertRows(rmin, nIns); back(rmin, nIns); }
		else if (kind === "row-below") { insertRows(rmax + 1, nIns); back(rmax + 1, nIns); }
		else if (kind === "row-del") { if (nrSel > 1000 && !confirm("Delete " + nf(nrSel) + " rows?")) return; insertRows(rmin, -Math.min(nrSel, Math.max(1, nRows - rmin))); if (sel.mode !== "all") back(rmin, 1); if (part && mode0 !== "all") toast("Deleted " + (nrSel > 1 ? "rows " + (rmin + 1) + " to " + (rmax + 1) : "row " + (rmin + 1)) + ". The other rows you picked have hidden rows between them: delete them separately."); }
		else if (kind === "col-left") insertCols(R.c1, sel.mode === "col" ? ncSel : 1);
		else if (kind === "col-right") insertCols(R.c2 + 1, sel.mode === "col" ? ncSel : 1);
		else if (kind === "col-del") insertCols(R.c1, -ncSel);
		else if (kind === "sheet-add") addSheet();
		else if (kind === "sheet-ren") renameSheet(si);
		else if (kind === "sheet-del") deleteSheet(si);
	}
	function addSheet() {
		var name = X.safeSheetName("Sheet" + (wb.SheetNames.length + 1), wb.SheetNames);
		// a sheet added at the end moves nothing: the file's tables, charts and formatting are still kept on save (soft)
		struct("Add sheet", function () { window.XLSX.utils.book_append_sheet(wb, { "!data": [], "!ref": "A1" }, name); si = wb.SheetNames.length - 1; return []; }, true);
		si = wb.SheetNames.length - 1; showSheet(si);
	}
	function renameSheet(i) {
		var old = wb.SheetNames[i], nn = prompt("New name for the sheet “" + old + "”:", old);
		if (nn == null) return;
		nn = X.safeSheetName(nn, wb.SheetNames.filter(function (x, j) { return j !== i; }));
		if (nn === old) return;
		struct("Rename sheet", function () {
			var changed = [];
			addOp({ t: "ren", from: old, to: nn });
			wb.SheetNames.forEach(function (n) { var x = sx(wb.Sheets[n]); if (!x) return; var rn = function (f) { return X.renameSheetRefs(f, old, nn); }; mapDv(x, null, rn); x.cf.forEach(function (r) { if (r.formulas) r.formulas = r.formulas.map(function (f) { return typeof f === "string" ? rn(f) : f; }); }); x.cfRaw = x.cfRaw.map(function (raw) { return raw.replace(/(<(?:\w+:)?formula>)([\s\S]*?)(<\/(?:\w+:)?formula>)/g, function (m, a, f, b) { return a + enX(rn(unX(f))) + b; }); }); });
			wb.SheetNames[i] = nn; wb.Sheets[nn] = wb.Sheets[old]; delete wb.Sheets[old];
			if (wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i]) wb.Workbook.Sheets[i].name = nn;
			wb.SheetNames.forEach(function (n, s) { var d = wb.Sheets[n]["!data"] || []; d.forEach(function (row, r) { if (row) row.forEach(function (cell, c) { if (cell && cell.f) { var f2 = X.renameSheetRefs(cell.f, old, nn); if (f2 !== cell.f) { row[c] = Object.assign({}, cell, { f: f2 }); changed.push({ si: s, r: r, c: c }); } } }); }); });
			wb.SheetNames.forEach(function (n) { (wb.Sheets[n]["!mescharts"] || []).forEach(function (ch) { if (ch.m.sheet === old) ch.m.sheet = nn; ch.m.series.forEach(function (sr) { ["name", "cat", "val"].forEach(function (k) { if (sr[k] && sr[k].sheet === old) sr[k].sheet = nn; }); }); chartBuild(ch); }); });
			return [];
		});
	}
	function deleteSheet(i) {
		if (wb.SheetNames.length < 2) { toast("A workbook needs at least one sheet."); return; }
		if (!confirm("Delete the sheet “" + wb.SheetNames[i] + "”? (Undo brings it back.)")) return;
		struct("Delete sheet", function () {
			var n = wb.SheetNames[i]; addOp({ t: "del", sheet: n }); wb.SheetNames.splice(i, 1); delete wb.Sheets[n];
			if (wb.Workbook && wb.Workbook.Sheets) wb.Workbook.Sheets.splice(i, 1);
			si = Math.max(0, i - 1);
			var all = []; wb.SheetNames.forEach(function (nm, s) { (wb.Sheets[nm]["!data"] || []).forEach(function (row, r) { if (row) row.forEach(function (cell, c) { if (cell && cell.f && cell.f.indexOf(n) >= 0) all.push({ si: s, r: r, c: c }); }); }); });
			return all;
		});
	}

	/* ---------- sheets ---------- */
	function sheetHid(i) { var s = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i]; return s && s.Hidden || 0; }
	function renderSheets() {
		var nh = 0, tabs = wb.SheetNames.map(function (n, i) {
			var h = sheetHid(i), x = sx(wb.Sheets[n]), tc = x && x.tabColor;
			if (h) nh++;
			if (h && i !== si) return "";                       // hidden sheets live in the "Hidden" menu; one being looked at gets a tab while it is open
			return '<button type="button" class="xl-stab' + (i === si ? " is-on" : "") + (h ? " is-hid" : "") + '" role="tab" aria-selected="' + (i === si) + '" data-si="' + i + '" title="' + esc(n) + (h === 2 ? " (very hidden: Excel only shows it through VBA)" : h ? " (hidden in Excel)" : "") + ' (double-click to rename, right-click for more)"' + (tc ? ' style="box-shadow:inset 0 -3px 0 #' + tc + '"' : "") + ">" + (h ? '<span class="xl-eye" aria-hidden="true">&#9680;</span> ' : "") + esc(n) + "</button>";
		}).join("");
		$("xl-stabs").innerHTML = tabs;
		var hb = $("xl-shid"); hb.hidden = !nh; hb.innerHTML = "Hidden (" + nh + ") &#9662;"; hb.title = nh + " hidden sheet" + (nh === 1 ? "" : "s") + ": look at or unhide";
	}
	var shMenuEl = null;
	function closeShMenu() { if (shMenuEl) { shMenuEl.remove(); shMenuEl = null; } }
	function placeMenu(m, x, y) { root.appendChild(m); shMenuEl = m; var w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 6)) + "px"; m.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 6)) + "px"; var f = m.querySelector("button:not([disabled]),input"); if (f) f.focus({ preventScroll: true }); }
	function setHidden(i, h) {
		if (!wb.Workbook) wb.Workbook = {}; if (!wb.Workbook.Sheets) wb.Workbook.Sheets = [];
		for (var k = 0; k < wb.SheetNames.length; k++) if (!wb.Workbook.Sheets[k]) wb.Workbook.Sheets[k] = { name: wb.SheetNames[k], Hidden: 0 };
		if (h) { var vis = 0; for (k = 0; k < wb.SheetNames.length; k++) if (!sheetHid(k) && k !== i) vis++; if (!vis) { toast("A workbook needs at least one visible sheet."); return false; } }
		wb.Workbook.Sheets[i].Hidden = h; file.dirty = true; file.saved = false; renderName(); autosave();
		return true;
	}
	function hiddenMenu(x, y) {
		closeShMenu();
		var m = document.createElement("div"); m.className = "xl-menu xl-cmenu xl-shmenu"; m.setAttribute("role", "menu");
		var rows = []; wb.SheetNames.forEach(function (n, i) { var h = sheetHid(i); if (h) rows.push({ n: n, i: i, h: h }); });
		m.innerHTML = '<div class="xl-cmh">Hidden sheets (' + rows.length + ")</div>" + (rows.length > 8 ? '<input type="search" class="xl-in xl-shq" placeholder="Find a sheet" aria-label="Find a hidden sheet">' : "") +
			'<div class="xl-shl">' + rows.map(function (o) { return '<div class="xl-shr" data-n="' + esc(o.n.toLowerCase()) + '"><button type="button" role="menuitem" data-look="' + o.i + '" title="Look at it (it stays hidden)"><span>' + esc(o.n) + (o.h === 2 ? " <small>very hidden</small>" : "") + '</span></button><button type="button" class="xl-shu" data-unhide="' + o.i + '" title="Show its tab again (saved in the file)">Unhide</button></div>'; }).join("") + "</div>" +
			(rows.length > 1 ? '<hr><button type="button" data-unall="1"><span>Unhide all</span></button>' : "");
		var q = m.querySelector(".xl-shq"); if (q) q.addEventListener("input", function () { var v = q.value.trim().toLowerCase(); [].forEach.call(m.querySelectorAll(".xl-shr"), function (r) { r.hidden = v && r.getAttribute("data-n").indexOf(v) < 0; }); });
		m.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.hasAttribute("data-look")) { closeShMenu(); showSheet(+b.getAttribute("data-look")); }
			else if (b.hasAttribute("data-unhide")) { var i = +b.getAttribute("data-unhide"); closeShMenu(); setHidden(i, 0); showSheet(i); toast("“" + wb.SheetNames[i] + "” is visible again (saved with the file)."); }
			else if (b.hasAttribute("data-unall")) { closeShMenu(); rows.forEach(function (o) { setHidden(o.i, 0); }); renderSheets(); toast("Every sheet is visible again."); }
		});
		m.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); closeShMenu(); } });
		placeMenu(m, x, y - 10 - 0);
		var h = m.offsetHeight; m.style.top = Math.max(4, y - h - 6) + "px";
	}
	function tabMenu(i, x, y) {
		closeShMenu();
		var h = sheetHid(i), nh = 0; wb.SheetNames.forEach(function (n, k) { if (sheetHid(k)) nh++; });
		var m = document.createElement("div"); m.className = "xl-menu xl-cmenu xl-shmenu"; m.setAttribute("role", "menu");
		m.innerHTML = '<div class="xl-cmh">' + esc(wb.SheetNames[i]) + "</div>" +
			'<button type="button" role="menuitem" data-t="rename"><span>Rename</span></button>' +
			(h ? '<button type="button" role="menuitem" data-t="unhide"><span>Unhide this sheet</span></button>' : '<button type="button" role="menuitem" data-t="hide"><span>Hide</span></button>') +
			(nh ? '<button type="button" role="menuitem" data-t="hidden"><span>Hidden sheets (' + nh + ")…</span></button>" : "") +
			'<button type="button" role="menuitem" data-t="add"><span>Add a sheet</span></button><hr><button type="button" role="menuitem" data-t="del"><span>Delete</span></button>';
		m.addEventListener("click", function (e) {
			var b = e.target.closest("[data-t]"); if (!b) return; var a = b.getAttribute("data-t"); closeShMenu();
			if (a === "rename") renameSheet(i);
			else if (a === "hide") { if (setHidden(i, 1)) { var nx = -1; for (var k = 0; k < wb.SheetNames.length; k++) if (!sheetHid(k)) { nx = k; if (k > i) break; } if (i === si && nx >= 0) showSheet(nx); else renderSheets(); toast("“" + wb.SheetNames[i] + "” is hidden. Hidden (…) at the bottom brings it back."); } }
			else if (a === "unhide") { setHidden(i, 0); renderSheets(); }
			else if (a === "hidden") hiddenMenu(x, y);
			else if (a === "add") addSheet();
			else if (a === "del") deleteSheet(i);
		});
		m.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); closeShMenu(); } });
		placeMenu(m, x, y);
	}
	document.addEventListener("pointerdown", function (e) { if (shMenuEl && !e.target.closest(".xl-shmenu") && !e.target.closest("#xl-shid")) closeShMenu(); }, true);
	function showSheet(i, keepEdit) {
		if (editing && !keepEdit) commitEdit();
		if (wb.SheetNames[si]) { var ar0 = actualRow(sel.ar); views["@" + wb.SheetNames[si]] = { st: scroll.scrollTop, sl: scroll.scrollLeft, sel: Object.assign({}, sel), ar: ar0 == null ? 0 : ar0, ac: sel.ac, vis: !restoring, pl: placeNow() }; }
		si = i; hits = []; hitSet = null; hitIx = -1; $("xl-qn").textContent = ""; zoomSheet();
		dims(); layout(); renderSheets();
		var back = views["@" + wb.SheetNames[si]];
		if (back && back.sel) { sel = back.sel; scroll.scrollTop = back.st; scroll.scrollLeft = back.sl; }
		else if (back) {   // a place kept from before a refresh: an actual row, turned into this sheet's display row
			var dr = displayRow(back.ar | 0); if (dr == null) dr = drNear(back.ar | 0); if (dr == null) dr = 0;
			sel = { ar: dr, ac: back.ac | 0, fr: dr, fc: back.ac | 0, mode: "" }; scroll.scrollTop = back.st || 0; scroll.scrollLeft = back.sl || 0;
		}
		else { sel = { ar: 0, ac: 0, fr: 0, fc: 0, mode: "" }; scroll.scrollTop = 0; scroll.scrollLeft = 0; }
		var st0 = scroll.scrollTop, sl0 = scroll.scrollLeft;
		ensureView();
		if (back && back.sel == null && back.st == null && back.pl) goPlace(back.pl);
		else if (back) { scroll.scrollTop = st0; scroll.scrollLeft = sl0; }
		clampSel(); showActive(); renderFilterBar(); render(); drawObjects();
		var hs = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[si];
		if (hs && hs.Hidden) note("“" + esc(wb.SheetNames[si]) + "” is a " + (hs.Hidden === 2 ? "very hidden" : "hidden") + " sheet: Excel does not show its tab. <button type=\"button\" class=\"xl-link\" id=\"xl-unhide\">Unhide it in the saved file</button>");
		else if ($("xl-unhide")) note("");
		var ub = $("xl-unhide"); if (ub) ub.onclick = function () { var s2 = wb.Workbook.Sheets[si]; if (s2) s2.Hidden = 0; note(""); renderSheets(); file.dirty = true; file.saved = false; renderName(); autosave(); toast("The sheet will be visible when you save the file."); };
		if ($("xl-q").value) runFind(true);
		var b = $("xl-stabs").querySelector(".is-on"); if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
	$("xl-stabs").addEventListener("pointerdown", function (e) { if (editing && isFormulaText(edText()) && e.target.closest("[data-si]")) e.preventDefault(); });
	$("xl-stabs").addEventListener("click", function (e) { var b = e.target.closest("[data-si]"); if (!b) return; var i = +b.getAttribute("data-si"); if (editing && isFormulaText(edText())) { if (i !== si) editSheetSwitch(i); else (editing.where === "bar" ? fxin : ed).focus(); return; } if (i !== si) showSheet(i); });
	$("xl-stabs").addEventListener("contextmenu", function (e) { var b = e.target.closest("[data-si]"); if (!wb) return; e.preventDefault(); if (b) tabMenu(+b.getAttribute("data-si"), e.clientX, e.clientY); else if ($("xl-shid") && !$("xl-shid").hidden) hiddenMenu(e.clientX, e.clientY); });
	$("xl-shid").onclick = function () { if (!wb) return; if (shMenuEl) { closeShMenu(); return; } var r = this.getBoundingClientRect(); hiddenMenu(r.left, r.top); };
	$("xl-stabs").addEventListener("dblclick", function (e) { var b = e.target.closest("[data-si]"); if (b) renameSheet(+b.getAttribute("data-si")); });
	$("xl-sadd").onclick = function () { if (!wb) newBook(); else addSheet(); };

	/* ---------- where a sheet was left ----------
	   place = {tr, tc: the first row and column showing (below / beside the frozen part), ar, ac: the selected cell, g: the selected
	   cells | null}, all the sheet's own rows. It is written into the .xlsx the way Excel does (<pane topLeftCell>, <selection>) and
	   read back when the file opens (ooxml.js sheetViewsXml / parseSheet). */
	function placeNow() {
		var I = scrollInfo(), sorted = !!(view() && view().sort), a = actualRow(sel.ar), f = actualRow(sel.fr), t = sorted ? base : actualRow(Math.max(0, drAt(I.P + 8)));
		if (a == null) a = base; if (f == null || sorted || sel.mode) f = a;
		var c2 = sel.mode ? sel.ac : sel.fc, one = a === f && sel.ac === c2;
		return { tr: Math.max(base, t == null ? base : t), tc: Math.max(FC, colAt(I.sl + FW + 8)), ar: Math.max(0, a), ac: sel.ac, g: one ? null : { s: { r: Math.min(a, f), c: Math.min(sel.ac, c2) }, e: { r: Math.max(a, f), c: Math.max(sel.ac, c2) } } };
	}
	function goPlace(p) {
		var dr = function (r) { var d = displayRow(r); if (d == null) d = drNear(r); return d == null ? 0 : d; }, a = dr(p.ar | 0);
		sel = { ar: a, ac: p.ac | 0, fr: a, fc: p.ac | 0, mode: "" };
		if (p.g) { sel.fr = dr(p.ar === p.g.s.r ? p.g.e.r : p.g.s.r); sel.fc = p.ac === p.g.s.c ? p.g.e.c : p.g.s.c; }
		clampSel();
		var P = YD(Math.max(0, Math.min(NR - 1, dr(p.tr | 0)))), I = scrollInfo();
		scroll.scrollTop = I.T > I.H && I.H > I.vh ? P * (I.H + RH - I.vh) / (I.T + RH - I.vh) : P;
		scroll.scrollLeft = p.tc > FC ? Math.max(0, colX[Math.min(NC, p.tc)] - FW) : 0;
	}
	function placeOf(n) { if (n === wb.SheetNames[si]) return placeNow(); var v = views["@" + n], x = sx(wb.Sheets[n]); return v && v.pl || x && x.place || null; }
	// the place on this device: looking around in a spreadsheet does not change its file, but opening it again goes back to where you
	// were. Used only while the file itself still has the place it had then (else another program moved on in it: its place counts)
	var PLKEY = "mes-excel:places";
	function plOn() { return S.remember || !!window.MESXLRecent; }   // (the desktop programs keep their own list of recent files)
	function plName(f) { return f.deskPath || f.name; }
	function plAll() { try { return JSON.parse(localStorage.getItem(PLKEY) || "{}") || {}; } catch (e) { return {}; } }
	// (a desktop program tells the file's folder just after opening it: until then the name decides)
	function plFind(f) { var all = plAll(); if (f.deskPath) return all[f.deskPath]; for (var k in all) if (all[k].n === f.name && all[k].fp === f.__fp) return all[k]; return null; }
	function plKeep(list) {
		if (!plOn()) { try { localStorage.removeItem(PLKEY); } catch (e) { /* blocked */ } return; }
		var all = plAll(), t = Date.now(), any = false;
		list.forEach(function (q) { if (q.f && q.p && q.f.__fp != null && q.f.kind !== "new") { all[plName(q.f)] = { n: q.f.name, p: q.p, fp: q.f.__fp, t: t }; any = true; } });
		if (!any) return;
		var ks = Object.keys(all).sort(function (a, b) { return all[b].t - all[a].t; }); ks.slice(40).forEach(function (k) { delete all[k]; });
		try { localStorage.setItem(PLKEY, JSON.stringify(all)); } catch (e) { /* storage full or blocked */ }
	}
	function fileFp(active, list) { return active + ";" + list.map(function (q) { return q ? [q.tr, q.tc, q.ar, q.ac].join(",") : ""; }).join(";"); }

	/* ---------- sort / filter view ---------- */
	function vstate() { var n = wb.SheetNames[si]; return views[n] || (views[n] = { sort: null, filters: [], rows: null }); }
	// a row inserted while a filter is on shows, empty, until a filter or sort is next changed, as in Excel (the filter used to
	// hide it at once, so Insert row seemed to do nothing). The mark sits in "!rows", so it moves with its row and with undo
	function rowNew(w, r) { var m = w["!rows"]; return !!(m && m[r] && m[r].mesNew); }
	function dropNewRows() { var m = ws()["!rows"]; if (m) for (var r = 0; r < m.length; r++) if (m[r] && m[r].mesNew) { m[r] = Object.assign({}, m[r]); delete m[r].mesNew; } }
	// keep: true = leave the selection and scroll position alone (hidden rows toggled, freeze changed, file loaded)
	function computeView(keep) {
		setFrozen(); if (!keep) dropNewRows();
		var v = vstate(), d = data(), w = ws(), hid = !S.showHidden && hiddenCounts().r > 0, ar = keep ? actualRow(sel.ar) : null;
		// the file's table filters are judged by the rows' values (with the filters set here: a row must pass them all)
		var ff = fileTableFilters();
		var tf = (v.tov ? Object.keys(v.tov).map(function (k) { return v.tov[k]; }) : []).concat(ff.ranges);
		var hidFn = function (r) { if (!rowHid(r)) return false; for (var i = 0; i < tf.length; i++) if (r >= tf[i][0] && r <= tf[i][1]) return false; return true; };
		var rows = X.viewRows({ nrows: nRows, header: base, sort: v.sort, filters: v.filters.concat(ff.filters), hidden: hid ? hidFn : null, keep: function (r) { return rowNew(w, r); },
			value: function (r, c) { var row = d[r]; return X.cellValue(row ? row[c] : undefined); },
			text: function (r, c) { var row = d[r]; return disp(row ? row[c] : undefined); } });
		if (rows && base) rows.splice(0, base);
		if (rows) { v.dataN = rows.length; if (!v.sort && v.filters.concat(ff.filters).every(function (f) { return f.r2 != null; })) for (var r = nRows, r9 = Math.max(nRows + 60, objBottom() + 3); r < r9; r++) rows.push(r); }   // room to type below the data, and the charts and pictures there (a table's filter leaves the rows under it alone)
		v.rows = rows; v.inv = null;
		layout();
		if (keep) { var dr = ar == null ? null : displayRow(ar); if (dr == null) dr = drNear(ar || 0); sel = { ar: dr == null ? 0 : dr, ac: sel.ac, fr: dr == null ? 0 : dr, fc: sel.ac, mode: "" }; }
		else { sel = { ar: base ? -1 : 0, ac: sel.ac, fr: base ? -1 : 0, fc: sel.ac, mode: "" }; scroll.scrollTop = 0; }
		clampSel(); showActive(); renderFilterBar(); render(); drawObjects();
		if ($("xl-q").value) runFind(true);
	}
	// a view is needed for a sort / filter, or to leave hidden rows out
	function ensureView() {
		if (!wb) return;
		var v = vstate();
		if (v.sort || v.filters.length || (!S.showHidden && hiddenCounts().r > 0) || fileTableFilters().filters.length) computeView(true);
		else if (v.rows) { var ar = actualRow(sel.ar); v.rows = null; v.inv = null; layout(); var dr = displayRow(ar); sel.ar = sel.fr = dr == null ? 0 : dr; clampSel(); render(); drawObjects(); }
	}
	function sortBy(dir) { if (!wb) return; var v = vstate(); v.sort = { c: sel.ac, dir: dir }; computeView(); toast("Sorted by column " + X.colName(sel.ac) + (dir > 0 ? ", A to Z" : ", Z to A") + ". The file itself is not changed."); }
	$("xl-sasc").onclick = function () { sortBy(1); };
	$("xl-sdesc").onclick = function () { sortBy(-1); };
	function colLabel(c) { var h = base ? disp(getCell(0, c)) : ""; return X.colName(c) + (h ? ": " + (h.length > 24 ? h.slice(0, 23) + "…" : h) : ""); }
	var barAuto = false;
	function renderFilterBar() {
		if (!wb) return;
		var v = views[wb.SheetNames[si]], bar = $("xl-filterbar");
		var on = !bar.hidden;
		$("xl-filt").setAttribute("aria-pressed", String(on || !!(v && v.filters && v.filters.length)));
		var opts = []; for (var c = 0; c < Math.max(nCols, 1) && c < 500; c++) opts.push('<option value="' + c + '"' + (c === sel.ac ? " selected" : "") + ">" + esc(colLabel(c)) + "</option>");
		$("xl-fcol").innerHTML = opts.join("");
		var chips = [];
		if (v && v.sort) chips.push('<span class="xl-chip">Sorted by ' + esc(X.colName(v.sort.c)) + (v.sort.dir > 0 ? " ↑" : " ↓") + '<button type="button" data-rm="sort" aria-label="Remove the sort">&times;</button></span>');
		var chip = function (f, rm) { return '<span class="xl-chip">' + esc(X.colName(f.c)) + " " + (f.op === "cust" ? "" : esc(X.FILTER_OPS[f.op])) + (f.op === "blank" || f.op === "notblank" ? "" : /^(in|fin|cust)$/.test(f.op) ? (f.op === "cust" ? "" : " ") + esc(f.v) + (f.t ? " (" + esc(f.t) + ")" : "") : " “" + esc(f.v) + "”") + '<button type="button" ' + rm + ' aria-label="Remove this filter">&times;</button></span>'; };
		(v && v.filters || []).forEach(function (f, i) { chips.push(chip(f, 'data-rm="' + i + '"')); });
		// the filters the file came with
		fileFiltered().forEach(function (t) {
			(t.fcols || []).forEach(function (f) { chips.push(chip(Object.assign(X.fileFilter(f), { t: t.name }), 'data-rmt="' + esc(t.name) + '" data-rmc="' + f.c + '"')); });
			if (t.unk) chips.push('<span class="xl-chip">' + esc(t.name) + ': filter from the file<button type="button" data-rmt="' + esc(t.name) + '" data-rmc="-1" aria-label="Remove this filter">&times;</button></span>');
		});
		$("xl-fchips").innerHTML = chips.join("");
		$("xl-fclear").hidden = !chips.length;
		// the bar comes with the filters of a sheet and goes with them, unless you opened it yourself
		if (chips.length && bar.hidden) { bar.hidden = false; barAuto = true; } else if (!chips.length && barAuto && !bar.contains(document.activeElement)) { bar.hidden = true; barAuto = false; $("xl-filt").setAttribute("aria-pressed", "false"); }
	}
	$("xl-filt").onclick = function () { if (!wb) return; var bar = $("xl-filterbar"); bar.hidden = !bar.hidden; barAuto = false; renderFilterBar(); if (!bar.hidden) $("xl-fval").focus(); };
	$("xl-fop").onchange = function () { $("xl-fval").disabled = /blank/.test(this.value); };
	function addFilter() {
		var c = +$("xl-fcol").value, op = $("xl-fop").value, val = $("xl-fval").value;
		if (!/blank/.test(op) && val === "") { $("xl-fval").focus(); return; }
		pushFilter({ c: c, op: op, v: val }); $("xl-fval").value = ""; computeView();
	}
	// a filter for a column: inside a table it is that table's filter, as in Excel (the rows above and below the table stay), else
	// the sheet's own. The names of the columns are never filtered away in a workbook without a frozen row
	function pushFilter(f) {
		var w = ws(), ar = actualRow(sel.ar), x = sx(), l = (w["!mestables"] || []).concat(x && x.tables || [], x && x.af || []).filter(function (t) { return t.header && f.c >= t.g.s.c && f.c <= t.g.e.c; });
		var t = l.filter(function (q) { return ar >= q.g.s.r && ar <= q.g.e.r; })[0] || l[0];
		if (t) { var r1 = t.g.s.r + 1, r2 = t.g.e.r - (t.totals ? 1 : 0); fileFilters(t, -1, r1, r2); Object.assign(f, { t: t.name, tc: f.c - t.g.s.c, r1: r1, r2: r2 }); }
		else if (!base && x) { f.r1 = headRow(w) + 1; f.r2 = X.MAXR; }
		vstate().filters.push(f); filtersChanged();
	}
	function headRow(w) { var d = w["!data"] || []; for (var r = 0; r < d.length; r++) if (d[r] && d[r].some(function (c) { return c && c.t !== "z"; })) return r; return 0; }
	// filters are part of an .xlsx, so changing one is a change to save (a CSV cannot hold them)
	function filtersChanged() { if (!file || file.kind === "text" || file.kind === "ods") return; file.dirty = true; file.saved = false; renderName(); autosave(); }
	$("xl-fadd").onclick = addFilter;
	$("xl-fval").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); addFilter(); } });
	$("xl-fchips").addEventListener("click", function (e) { var b = e.target.closest("[data-rm]"); if (!b) return; var v = vstate(), w = b.getAttribute("data-rm"); if (w === "sort") v.sort = null; else { v.filters.splice(+w, 1); filtersChanged(); } dropNewRows(); computeView(true); });
	$("xl-fchips").addEventListener("click", function (e) {
		var b = e.target.closest("[data-rmt]"); if (!b) return;
		var t = fileFiltered().filter(function (q) { return q.name === b.getAttribute("data-rmt"); })[0]; if (!t) return;
		fileFilters(t, +b.getAttribute("data-rmc"), t.g.s.r + (t.header ? 1 : 0), t.g.e.r - (t.totals ? 1 : 0)); filtersChanged(); dropNewRows(); computeView(true);
	});
	$("xl-fclear").onclick = function () { var v = vstate(); var had = v.filters.length; v.sort = null; fileFiltered().forEach(function (t) { had = 1; takeOver(t, t.g.s.r + (t.header ? 1 : 0), t.g.e.r - (t.totals ? 1 : 0)); }); v.filters = []; if (had) filtersChanged(); dropNewRows(); computeView(true); };
	// freeze panes: top row, first column, at the selected cell, as in the file, or none
	function setFreeze(kind) {
		if (!wb) return;
		if (editing) commitEdit();
		var w = ws(), ar = actualRow(sel.ar), x = sx(), was = frzOf();
		if (kind === "top") { w["!mesfrz"] = { r: 1, c: 0 }; S.freeze = true; }
		else if (kind === "col") w["!mesfrz"] = { r: 0, c: 1 };
		else if (kind === "sel") w["!mesfrz"] = { r: Math.min(30, ar == null ? 0 : ar), c: Math.min(30, sel.ac) };
		else if (kind === "file") delete w["!mesfrz"];
		else { w["!mesfrz"] = { r: 0, c: 0 }; S.freeze = false; }
		save();
		var now = frzOf();
		if (now.r !== was.r || now.c !== was.c) { file.dirty = true; file.saved = false; renderName(); autosave(); }
		if (view() || now.r !== was.r) { var v = vstate(); if (v.rows || v.sort || v.filters.length) { computeView(true); } else { layout(); var dr = displayRow(ar); select(dr == null ? 0 : dr, sel.ac); } }
		else layout();
		if (now.c && sel.ac < now.c) scroll.scrollLeft = 0;
		renderFilterBar(); render(); drawObjects(); status();
		toast(now.r || now.c ? "Frozen: " + (now.r ? now.r + " row" + (now.r > 1 ? "s" : "") : "") + (now.r && now.c ? " and " : "") + (now.c ? now.c + " column" + (now.c > 1 ? "s" : "") : "") : "Nothing frozen");
	}
	$("xl-frzmenu").addEventListener("click", function (e) { var b = e.target.closest("[data-frz]"); if (!b) return; closeMenus(); setFreeze(b.getAttribute("data-frz")); });
	// gridlines: the sheet's own setting (from the file) unless changed here; the choice is written into the file's sheet view
	function gridOn(w) { w = w || ws(); if (!w) return true; if (w["!mesgrid"] != null) return !!w["!mesgrid"]; var x = sx(w); return !(x && x.view && x.view.showGridLines === false); }
	$("xl-gridbtn").onclick = function () { if (!wb) return; var w = ws(); w["!mesgrid"] = !gridOn(w); toolState(); file.dirty = true; file.saved = false; renderName(); autosave(); };
	$("xl-hid").onclick = function () { if (!wb) return; if (editing) commitEdit(); S.showHidden = !S.showHidden; save(); ensureView(); layout(); render(); drawObjects(); status(); };
	$("xl-objbtn").onclick = function () { if (!wb) return; S.objs = !S.objs; save(); toolState(); drawObjects(true); };

	/* ---------- find ---------- */
	var findT = 0;
	function runFind(keep) {
		var q = $("xl-q").value.trim().toLowerCase();
		hits = []; hitSet = null;
		if (!wb || !q) { $("xl-qn").textContent = ""; hitIx = -1; render(); return; }
		var d = data(), cap = 20000;
		outer: for (var r = 0; r < d.length; r++) { var row = d[r]; if (!row) continue; for (var c = 0; c < row.length; c++) { var cell = row[c]; if (!cell) continue; if (disp(cell).toLowerCase().indexOf(q) >= 0 || (cell.f && cell.f.toLowerCase().indexOf(q) >= 0)) { hits.push([r, c]); if (hits.length >= cap) break outer; } } }
		hitSet = new Set(hits.map(function (h) { return h[0] + ":" + h[1]; }));
		if (!keep) hitIx = -1;
		$("xl-qn").textContent = hits.length ? (hitIx >= 0 ? hitIx + 1 + " of " : "") + nf(hits.length) + (hits.length >= cap ? "+" : "") + (hitIx >= 0 ? "" : " found") : "No matches";
		render();
	}
	function gotoHit(step) {
		if (!hits.length) { runFind(); if (!hits.length) return; }
		hitIx = (hitIx + step + hits.length) % hits.length;
		var h = hits[hitIx], dr = displayRow(h[0]);
		$("xl-qn").textContent = (hitIx + 1) + " of " + nf(hits.length);
		if (dr == null) { note("Match " + (hitIx + 1) + " (" + esc(X.a1(h[0], h[1])) + ") is hidden by the filter. <button type=\"button\" class=\"xl-link\" id=\"xl-unf\">Clear the filter</button>"); var b = $("xl-unf"); if (b) b.onclick = function () { note(""); $("xl-fclear").click(); }; return; }
		note(""); select(dr, h[1]);
	}
	$("xl-q").addEventListener("input", function () { clearTimeout(findT); findT = setTimeout(function () { runFind(); }, 220); });
	$("xl-q").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); clearTimeout(findT); if (!hits.length) runFind(); gotoHit(e.shiftKey ? -1 : 1); } else if (e.key === "Escape") { this.value = ""; runFind(); scroll.focus(); } });
	$("xl-qnext").onclick = function () { gotoHit(1); };
	$("xl-qprev").onclick = function () { gotoHit(-1); };

	/* ---------- pointer: select, drag, resize columns, headers ---------- */
	function hitCell(e, el) {
		var r = el.getBoundingClientRect(), I = scrollInfo();
		var x = e.clientX - r.left + I.sl, y = e.clientY - r.top;
		return { dr: Math.min(NR - 1, Math.max(0, drAt(y + I.P))), c: Math.max(FC, colAt(Math.max(0, x) + FW)) };
	}
	var drag = null;
	scroll.addEventListener("pointerdown", function (e) {
		if (!wb || e.button > 0) return;
		var p = hitCell(e, scroll);
		if (e.clientX - scroll.getBoundingClientRect().left > scroll.clientWidth || e.clientY - scroll.getBoundingClientRect().top > scroll.clientHeight) return;  // scroll bars
		if (e.target.closest && (e.target.closest(".xl-fh") || e.target.closest(".xl-tfb"))) return;
		if (editing && tryPoint(p, e)) return;
		if (editing) { if (!commitEdit()) return; }
		if (e.pointerType === "touch" || e.pointerType === "pen") { drag = { touch: true, x: e.clientX, y: e.clientY, p: p }; return; }
		e.preventDefault(); scroll.focus({ preventScroll: true });
		if (!painter && !e.shiftKey && (kMac ? e.metaKey : e.ctrlKey) && openLinkAt(p.dr, p.c)) return;
		var now = Date.now(), dbl = !painter && !e.shiftKey && lastDown.dr === p.dr && lastDown.c === p.c && now - lastDown.t < 500;
		lastDown = dbl ? { t: 0 } : { t: now, dr: p.dr, c: p.c };
		select(p.dr, p.c, e.shiftKey);
		if (dbl) { dblAt = now; if (!openLinkAt(p.dr, p.c)) startEdit(); return; }
		drag = { el: scroll };
		try { scroll.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
	});
	scroll.addEventListener("pointermove", function (e) {
		if (!drag || drag.touch || drag.el !== scroll) return;
		var rect = scroll.getBoundingClientRect();
		if (drag.point) { if (!editing || !editing.pick) return; var pp = hitCell(e, scroll), pk = editing.pick; if (pp.dr !== pk.dr1 || pp.c !== pk.c1) pointSet(pk.dr0, pk.c0, pp.dr, pp.c); return; }
		if (e.clientY > rect.bottom - 6) scroll.scrollTop += RH; else if (e.clientY < rect.top + 6) scroll.scrollTop -= RH;
		if (e.clientX > rect.right - 6) scroll.scrollLeft += 40; else if (e.clientX < rect.left + 6) scroll.scrollLeft -= 40;
		var p = hitCell(e, scroll);
		if (p.dr !== sel.fr || p.c !== sel.fc) { sel.fr = p.dr; sel.fc = p.c; showActive(); render(); }
	});
	scroll.addEventListener("pointerup", function (e) {
		if (drag && drag.touch && Math.abs(e.clientX - drag.x) < 10 && Math.abs(e.clientY - drag.y) < 10) {
			var p = drag.p, again = p.dr === sel.ar && p.c === sel.ac && sel.ar === sel.fr && sel.ac === sel.fc;
			if (painter) { select(p.dr, p.c); painterApply(); }
			else if (again) startEdit(); else { select(p.dr, p.c); scroll.focus({ preventScroll: true }); }   // focus: a tablet's own keyboard types into the cell
		} else if (drag && !drag.touch && !drag.point && painter) painterApply();
		drag = null;
	});
	scroll.addEventListener("pointercancel", function () { drag = null; });
	// a cell's link: its hyperlink (from the file), else text that is a web / mail address
	function cellLink(cell) {
		if (!cell) return null;
		var t = cell.l && (cell.l.Target || cell.l.target), x = String(t || disp(cell) || "").trim();
		if (!t && !/^(https?:\/\/|www\.|mailto:)\S+$/i.test(x)) return null;
		if (/^www\./i.test(x)) x = "https://" + x;
		return /^(https?:|mailto:)/i.test(x) ? x : null;
	}
	// double-click (or Ctrl / Cmd + click) a link: open it in a new tab (F2 or the formula bar still edit the cell). The double-click
	// is noticed in pointerdown (two presses on one cell within 0.5 s): the device's own dblclick never arrived, because the grid is
	// drawn again between the two clicks.
	var lastDown = { t: 0 }, dblAt = 0;
	function openLinkAt(dr, c) {
		var ar = actualRow(dr), u = ar == null ? null : cellLink(getCell(ar, c));
		if (!u) return false;
		if (editing) cancelEdit();
		var w = window.open(u, "_blank", "noopener"); if (w) w.opener = null;
		toast("Opened the link in a new tab. To edit this cell press F2 or use the formula bar.");
		return true;
	}
	scroll.addEventListener("dblclick", function (e) {
		if (!wb || Date.now() - dblAt < 800 || painter) return; var p = hitCell(e, scroll); select(p.dr, p.c);
		if (!e.shiftKey && openLinkAt(p.dr, p.c)) return;
		startEdit();
	});
	/* table columns and rows, like Excel: point at the top edge of a table's header cell (the pointer turns into a black down arrow)
	   and click to select that column's data; click again for the whole column with its header and total row. Drag along the header, or
	   Shift + click another one, for several columns. The left edge of a table's first column does the same for its rows, the corner
	   where both edges meet takes the whole table. Ctrl+Space / Shift+Space in a table do the same (outside a table they take the
	   sheet's columns / rows). Works for the file's own tables and tables made here. */
	function tcolHit(e, el) {
		if (!wb || editing) return null;
		var r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ar, dr, c, off, xo, edge = 6 * Math.max(1, ZM);
		if (el === scroll) {
			if (x > scroll.clientWidth || y > scroll.clientHeight) return null;
			var I = scrollInfo(), yy = y + I.P; dr = drAt(yy); off = yy - YD(dr); ar = actualRow(dr); c = Math.max(FC, colAt(x + I.sl + FW)); xo = x + I.sl + FW - colX[c];
		} else if (el.id === "xl-fcols") { var y3 = y + scrollInfo().P; dr = drAt(y3); off = y3 - YD(dr); ar = actualRow(dr); c = Math.min(FC - 1, colAt(x)); xo = x - colX[c]; }
		else { var f = frAt(y); off = y - fY[f]; ar = f; dr = f - base; c = el.id === "xl-frzc" ? Math.min(FC - 1, colAt(x)) : Math.max(FC, colAt(x + scroll.scrollLeft + FW)); xo = el.id === "xl-frzc" ? x - colX[c] : x + scroll.scrollLeft + FW - colX[c]; }
		if (ar == null || off < 0) return null;
		var t = tableAt(ar, c); if (!t) return null;
		if (e.target && e.target.closest && (e.target.closest(".xl-tfb") || e.target.closest(".xl-fh"))) return null;
		var up = off <= edge && t.header && ar === t.g.s.r, left = xo >= 0 && xo <= Math.min(edge, 7) && c === t.g.s.c;
		return up && left ? { t: t, c: c, dr: dr, k: "all" } : up ? { t: t, c: c, dr: dr, k: "c" } : left ? { t: t, c: c, dr: dr, k: "r" } : null;
	}
	function tcolRows(t, whole) {
		var r1 = whole ? t.g.s.r : t.g.s.r + (t.header ? 1 : 0), r2 = whole ? t.g.e.r : t.g.e.r - (t.totals ? 1 : 0);
		if (r2 < r1) r2 = r1;
		var d1 = displayRow(r1); if (d1 == null) d1 = drNear(r1, r2);
		var d2 = null; for (var r = r2; r >= r1 && d2 == null; r--) d2 = displayRow(r);
		if (d1 == null || d2 == null) return null;
		return [d1, d2];
	}
	// select the data of table column c (again: with the header and total row; with sheetToo, a third time: the sheet column)
	function selectTableCol(t, c, sheetToo, c2) {
		if (c2 == null) c2 = c; var lo = Math.min(c, c2), hi = Math.max(c, c2);
		var R = selRect(), data1 = tcolRows(t, false), all = tcolRows(t, true), on = function (q) { return q && R.c1 === lo && R.c2 === hi && R.r1 === q[0] && R.r2 === q[1]; };
		if (sheetToo && on(all)) { sel = { ar: minRow(), ac: c, fr: Math.max(minRow(), dataN() - 1), fc: c2, mode: "col" }; clampSel(); showActive(); render(); return; }
		var q = on(data1) && !on(all) ? all : data1 || all; if (!q) return;
		sel = { ar: q[0], ac: c, fr: q[1], fc: c2, mode: "" }; clampSel(); if (!tcolDrag) reveal(q[0], c); showActive(); render();
	}
	// the table's rows from display row d1 to d2; again: the whole sheet rows (sheetToo)
	function selectTableRow(t, d1, d2, sheetToo) {
		if (d2 == null) d2 = d1; var R = selRect();
		if (sheetToo && R.c1 === t.g.s.c && R.c2 === t.g.e.c && R.r1 === Math.min(d1, d2) && R.r2 === Math.max(d1, d2)) { sel = { ar: d1, ac: 0, fr: d2, fc: Math.max(0, Math.max(nCols, 1) - 1), mode: "row" }; clampSel(); showActive(); render(); return; }
		sel = { ar: d1, ac: t.g.s.c, fr: d2, fc: t.g.e.c, mode: "" }; clampSel(); showActive(); render();
	}
	var tcolDrag = null;
	function tcolCursor(e) { if (drag || rz || tcolDrag) return; var h = e.pointerType === "mouse" || !e.pointerType ? tcolHit(e, this) : null; this.classList.toggle("xl-tcolcur", !!h && h.k === "c"); this.classList.toggle("xl-trowcur", !!h && h.k === "r"); this.classList.toggle("xl-tallcur", !!h && h.k === "all"); }
	function tcolDown(e) {
		if (e.button > 0 || e.ctrlKey || e.metaKey || painter || (e.pointerType && e.pointerType !== "mouse")) return false;
		var h = tcolHit(e, this); if (!h) return false;
		e.preventDefault(); e.stopImmediatePropagation(); scroll.focus({ preventScroll: true });
		var t = h.t, R = selRect(), q = tcolRows(t, false) || tcolRows(t, true), whole = tcolRows(t, true);
		if (h.k === "all") { var fullOn = R.c1 === t.g.s.c && R.c2 === t.g.e.c && q && R.r1 === q[0] && R.r2 === q[1]; q = fullOn ? whole : q; if (q) { sel = { ar: q[0], ac: t.g.s.c, fr: q[1], fc: t.g.e.c, mode: "" }; clampSel(); showActive(); render(); } return true; }
		// Shift: from the columns (rows) that are selected now to this one
		var ext = e.shiftKey && sel.ac >= t.g.s.c && sel.ac <= t.g.e.c && (h.k === "c" ? (q && R.r1 === q[0] && R.r2 === q[1] || whole && R.r1 === whole[0] && R.r2 === whole[1]) : R.c1 === t.g.s.c && R.c2 === t.g.e.c);
		if (h.k === "c") { if (ext) { sel.fc = h.c; showActive(); render(); } else if (e.shiftKey) { tcolDrag = 1; selectTableCol(t, Math.max(t.g.s.c, Math.min(t.g.e.c, sel.ac)), false, h.c); } else selectTableCol(t, h.c); }
		else if (ext) { sel.fr = h.dr; showActive(); render(); } else selectTableRow(t, e.shiftKey ? sel.ar : h.dr, h.dr);
		tcolDrag = { t: t, k: h.k, x: e.clientX, y: e.clientY, tm: 0 };
		var lim = whole || q, go = function () {
			var D = tcolDrag; if (!D) return; var b = scroll.getBoundingClientRect(), I = scrollInfo(), x = D.x - b.left, y = D.y - b.top;
			if (D.k === "c") { var c = x < 0 && FC ? colAt(Math.max(0, x + FW)) : Math.max(FC, colAt(Math.min(x, scroll.clientWidth) + I.sl + FW)); c = Math.max(t.g.s.c, Math.min(t.g.e.c, c)); if (c !== sel.fc) { sel.fc = c; showActive(); render(); } }
			else { var d = y < 0 && base ? frAt(Math.max(0, y + fY[base])) - base : drAt(Math.max(0, Math.min(y, scroll.clientHeight)) + I.P); d = Math.max(lim[0], Math.min(lim[1], d)); if (d !== sel.fr) { sel.fr = d; showActive(); render(); } }
		};
		var tick = function () { var D = tcolDrag; if (!D) return; var b = scroll.getBoundingClientRect(), dx = D.k === "c" ? (D.x > b.left + scroll.clientWidth - 8 ? 22 : D.x < b.left + 8 && scroll.scrollLeft ? -22 : 0) : 0, dy = D.k === "r" ? (D.y > b.top + scroll.clientHeight - 8 ? RH : D.y < b.top + 8 && scroll.scrollTop ? -RH : 0) : 0; if (D.moved && (dx || dy)) { scroll.scrollLeft += dx; scroll.scrollTop += dy; go(); } };
		var mv = function (ev) { tcolDrag.x = ev.clientX; tcolDrag.y = ev.clientY; if (!tcolDrag.moved && Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY) < 5) return; tcolDrag.moved = true; go(); };
		var iv = setInterval(tick, 45), up = function () { clearInterval(iv); tcolDrag = null; document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up); };
		document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
		return true;
	}
	[scroll, $("xl-frz"), $("xl-frzc"), $("xl-fcols")].forEach(function (el) {
		el.addEventListener("pointermove", tcolCursor);
		el.addEventListener("pointerleave", function () { this.classList.remove("xl-tcolcur", "xl-trowcur", "xl-tallcur"); });
		el.addEventListener("pointerdown", tcolDown, true);
	});
	// clicks in the frozen parts: frozen rows (xl-frz), the corner block (xl-frzc) and frozen columns (xl-fcols)
	function frozenDown(e) {
		if (!wb || e.button > 0) return;
		var r = this.getBoundingClientRect(), id = this.id, x = e.clientX - r.left, y = e.clientY - r.top, dr, c;
		if (id === "xl-fcols") { dr = Math.min(NR - 1, Math.max(0, drAt(y + scrollInfo().P))); c = Math.min(FC - 1, colAt(x)); }
		else { dr = Math.min(-1, frAt(y) - base); c = id === "xl-frzc" ? Math.min(FC - 1, colAt(x)) : Math.max(FC, colAt(x + scroll.scrollLeft + FW)); }
		if (editing && tryPoint({ dr: dr, c: c }, e)) return;
		if (editing && !commitEdit()) return;
		e.preventDefault(); scroll.focus({ preventScroll: true });
		if (painter) { select(dr, c); painterApply(); return; }
		if (!e.shiftKey && (kMac ? e.metaKey : e.ctrlKey) && openLinkAt(dr, c)) return;
		if (e.detail > 1) { select(dr, c); if (!openLinkAt(dr, c)) startEdit(); return; }
		select(dr, c, e.shiftKey);
	}
	["xl-frz", "xl-frzc", "xl-fcols"].forEach(function (id) { $(id).addEventListener("pointerdown", frozenDown); });
	// resize rows: drag the line under a row number (all selected rows when the row is part of a row selection)
	function rowsToSize(ar) {
		var R0 = selRect(), out = [];
		if (sel.mode === "row" || sel.mode === "all") for (var d = R0.r1; d <= R0.r2; d++) { var a = actualRow(d); if (a != null) out.push(a); }
		return out.indexOf(ar) >= 0 ? out : [ar];
	}
	function setRowPx(list, px) {
		var w = ws(), m = w["!rows"] || (w["!rows"] = []);
		list.forEach(function (ar) {
			var o = Object.assign({}, m[ar] || {});
			if (px == null) { delete o.hpt; delete o.hpx; delete o.customHeight; }
			else { o.hpt = Math.round(px / ZM / 1.6 * 4) / 4; delete o.hpx; o.customHeight = 1; }   // only hpt: SheetJS writes hpx as if it were points
			m[ar] = Object.keys(o).length ? o : undefined;
		});
	}
	var rrz = null;
	function rowRzDown(e, h) {
		e.preventDefault(); e.stopPropagation();
		if (editing && !commitEdit()) return;
		var ar = +h.getAttribute("data-rrz"), dr = +h.getAttribute("data-rd");
		rrz = { list: rowsToSize(ar), y: e.clientY, h0: rowH(dr), moved: false };
		var mv = function (ev) {
			if (!rrz) return;
			var px = Math.max(8, Math.min(600 * ZM, Math.round(rrz.h0 + ev.clientY - rrz.y)));
			rrz.moved = true; setRowPx(rrz.list, px); layout(); render();
			note("Row height: " + Math.round(px / ZM / 1.6 * 4) / 4 + " pt (" + Math.round(px / ZM) + " px)" + (rrz.list.length > 1 ? " · " + rrz.list.length + " rows" : ""));
		};
		var up = function () {
			document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up);
			var was = rrz; rrz = null; if (was && was.moved) { note(""); drawObjects(); file.dirty = true; renderName(); autosave(); }
		};
		document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
	}
	// double-click the line under a row number: AutoFit those rows to their text (like Excel)
	function rowRzDbl(e) {
		var h = e.target.closest && e.target.closest("[data-rrz]"); if (!h || !wb) return;
		e.preventDefault(); autoFitRows(rowsToSize(+h.getAttribute("data-rrz")), null, "AutoFit row height");
	}
	/* ---------- AutoFit: row heights / column widths from the cells' text, measured with the cells' own font, width and
	   wrapping at the current zoom (a hidden copy of each cell in the grid). One undo step; only hpt / wpx are stored. ---------- */
	var FIT_MAX = 60000;   // cells measured at most in one AutoFit
	function fitTargets(whole) {
		var R = selRect(), ar = actualRow(sel.ar), T = !whole && ar != null ? anyTableAt(ar, sel.ac) : null;
		var sc = X.fitScope({ mode: sel.mode, r1: R.r1, r2: R.r2, c1: R.c1, c2: R.c2, whole: whole, nrows: nRows, ncols: nCols,
			table: T ? { r1: T.g.s.r, r2: T.g.e.r, c1: T.g.s.c, c2: T.g.e.c } : null });
		var rows = [], r;
		if (sc.what === "selection" && sel.mode !== "col") { for (var d = R.r1; d <= R.r2; d++) { r = actualRow(d); if (r != null && r < nRows) rows.push(r); } }
		else for (r = sc.rows[0]; r <= sc.rows[1]; r++) rows.push(r);
		var cols = []; for (var c = sc.cols[0]; c <= Math.min(sc.cols[1], Math.max(0, nCols - 1)); c++) cols.push(c);
		return { rows: rows, cols: cols, what: sc.what, table: T };
	}
	function fitBox() { var b = document.createElement("div"); b.style.cssText = "position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none;"; grid.appendChild(b); return b; }
	// the height each cell of these rows needs for its text: {row: [px, ...]} at the current zoom
	function measureRows(rows, cols) {
		var m = ws()["!rows"] || [], M = isSF() ? null : mergeInfo(), box = fitBox(), jobs = [], html = [], n = 0;
		rows.forEach(function (r) {
			var row = data()[r]; if (!row || (m[r] && m[r].hidden)) return;
			cols.forEach(function (c) {
				var cell = row[c], wd = colW(c); if (!cell || !wd || n > FIT_MAX) return;
				var t = disp(cell); if (t === "" || (M && M.at.has(r * 16384 + c))) return;
				var sa = styleAt(r, c, cell), L = sa && sa.css, wrap = !!(L && L.wrap), nl = !wrap && hasNl(t);
				n++; jobs.push(r);
				html.push('<div class="xl-c' + (wrap ? " wrap" : nl ? " nl" : "") + '" style="' + (L ? L.css : "") + 'position:relative;left:0;top:0;width:' + wd + 'px;height:auto;' + (wrap || nl ? "" : "line-height:normal;padding-top:2px;padding-bottom:2px;") + '">' + (wrap || nl ? '<span class="xl-ct">' + esc(t) + "</span>" : esc(t)) + "</div>");
			});
		});
		box.innerHTML = html.join("");
		var hs = {}, kids = box.children;
		for (var i = 0; i < kids.length; i++) { var r2 = jobs[i]; (hs[r2] || (hs[r2] = [])).push(kids[i].offsetHeight); }
		box.remove();
		return hs;
	}
	// text with line breaks typed or pasted into a row nobody gave a height: the row grows to show every line, like Excel. It never shrinks
	function growNl(list) {
		var rows = {}, cols = {}, m = ws()["!rows"] || (ws()["!rows"] = []), any = false, num = function (o) { return Object.keys(o).map(Number); };
		list.forEach(function (x) { if (!x.a || !hasNl(x.a.v) || (m[x.r] && (m[x.r].customHeight || m[x.r].hidden))) return; rows[x.r] = cols[x.c] = 1; });
		rows = num(rows).slice(0, 5000); if (!rows.length) return false;
		var hs = measureRows(rows, num(cols));
		rows.forEach(function (r) {
			var pt = X.fitRowPt(hs[r] || [], ZM, RH); if (pt == null || pt * 1.6 * ZM <= rowPx(r)) return;
			m[r] = Object.assign({}, m[r] || {}, { hpt: pt }); delete m[r].hpx; any = true;
		});
		return any;
	}
	// after writeCells(): grow the rows if needed and keep both heights in the undo step
	// a time or date that does not fit makes its column wider, like in Excel, unless the column was given a width
	function widenOp(op) {
		var cs = ws()["!cols"] || [], need = {}, n = 0;
		op.ch.forEach(function (x) { var a = getCell(x.r, x.c); if (!a || a.t !== "n" || a.v < 0 || cs[x.c] || !colW(x.c) || n > 2000 || !X.isClock(a.z || a.xz)) return; n++; var t = disp(a), px; if (!mctx) mctx = document.createElement("canvas").getContext("2d"); mctx.font = "14.2px Calibri, Carlito, 'MES Calibri', sans-serif"; px = Math.ceil(mctx.measureText(t).width) + 12; if (px > colW(x.c) / ZM && px > (need[x.c] || 0)) need[x.c] = px; });
		if (!Object.keys(need).length) return op;
		op.colsB = cs.map(function (o) { return o && Object.assign({}, o); }); if (!ws()["!cols"]) ws()["!cols"] = cs;
		Object.keys(need).forEach(function (c) { cs[c] = { wpx: need[c], width: +(need[c] / 7.2).toFixed(2) }; });
		op.colsA = cs.map(function (o) { return o && Object.assign({}, o); }); layout(); return op;
	}
	function growOp(op) {
		if (op.ch.some(function (x) { return x.a && hasNl(x.a.v); })) { var rb = (ws()["!rows"] || []).slice(); cssCache = {}; if (growNl(op.ch)) { op.rowsB = rb; op.rowsA = ws()["!rows"].slice(); layout(); } }
		return op;
	}
	// rows: actual rows; cols: the columns to look at (default: every column of the sheet)
	function autoFitRows(rows, cols, label) {
		if (!wb || !rows.length) return;
		if (editing && !commitEdit()) return;
		if (!cols) { cols = []; for (var c0 = 0; c0 < nCols; c0++) cols.push(c0); }
		var w = ws(), m = w["!rows"] || (w["!rows"] = []), hs = measureRows(rows, cols);
		var before = m.slice(), changed = 0;
		rows.forEach(function (r) {
			var o = m[r]; if (o && o.hidden) return;
			var pt = X.fitRowPt(hs[r] || [], ZM, RH), nw = Object.assign({}, o || {});
			delete nw.hpx;
			if (pt == null) { delete nw.hpt; delete nw.customHeight; } else { nw.hpt = pt; nw.customHeight = 1; }
			var nv = Object.keys(nw).length ? nw : undefined;
			if ((o && o.hpt) !== (nv && nv.hpt) || (o && o.hpx)) changed++;
			m[r] = nv;
		});
		if (!changed) { toast("The row heights already fit their text."); return; }
		pushUndo({ k: "cells", si: si, ch: [], nocalc: true, label: label, rowsB: before, rowsA: m.slice() });
		layout(); afterChange(false);
		toast(label + ": " + nf(changed) + " row" + (changed > 1 ? "s" : "") + " changed. Ctrl+Z undoes it.");
	}
	function autoFitCols(cols, rows, label) {
		if (!wb || !cols.length) return;
		if (editing && !commitEdit()) return;
		if (!rows) { rows = []; for (var r0 = 0; r0 < nRows; r0++) rows.push(r0); }
		var cs = ws()["!cols"] || (ws()["!cols"] = []), rw = ws()["!rows"], M = isSF() ? null : mergeInfo(), box = fitBox(), jobs = [], html = [], n = 0, d = data();
		cols.forEach(function (c) {
			if (!colW(c)) return;
			rows.forEach(function (r) {
				var row = d[r], cell = row && row[c]; if (!cell || n > FIT_MAX || (rw && rw[r] && rw[r].hidden)) return;
				var t = disp(cell); if (t === "" || (M && M.at.has(r * 16384 + c))) return;
				var sa = styleAt(r, c, cell), L = sa && sa.css, tt = tableAt(r, c), btn = tt && tt.header && tt.filterBtn !== false && r === tt.g.s.r;
				n++; jobs.push({ c: c, b: btn });
				html.push('<span class="xl-c" style="' + (L ? L.css : "") + 'position:absolute;left:0;top:0;width:auto;height:auto;white-space:pre;padding:0;border:0;">' + esc(t) + "</span>");
			});
		});
		box.innerHTML = html.join("");
		var ws2 = {}, pad = {}, kids = box.children;
		for (var i = 0; i < kids.length; i++) { var j = jobs[i]; (ws2[j.c] || (ws2[j.c] = [])).push(kids[i].getBoundingClientRect().width); if (j.b) pad[j.c] = 1; }
		box.remove();
		var before = cs.map(function (o) { return o && Object.assign({}, o); }), changed = 0;
		cols.forEach(function (c) {
			if (!ws2[c]) return;
			var px = X.fitColPx(ws2[c], ZM, 8 * ZM + 4 + (pad[c] ? 20 : 0)), o = cs[c];
			if (o && o.wpx === px && !o.hidden) return;
			cs[c] = Object.assign({}, o || {}, { wpx: px, width: +(px / 7.2).toFixed(2) }); delete cs[c].wch; delete cs[c].MDW; changed++;
		});
		if (!changed) { toast("The column widths already fit their text."); return; }
		pushUndo({ k: "cells", si: si, ch: [], nocalc: true, label: label, colsB: before, colsA: cs.map(function (o) { return o && Object.assign({}, o); }) });
		layout(); afterChange(false);
		toast(label + ": " + nf(changed) + " column" + (changed > 1 ? "s" : "") + " changed. Ctrl+Z undoes it.");
	}
	function autoFit(kind, whole) {
		if (!wb) return;
		var T = fitTargets(whole), where = T.what === "table" ? " (" + T.table.name + ")" : T.what === "sheet" ? " (whole sheet)" : "";
		if (kind === "rows") autoFitRows(T.rows, T.what === "sheet" ? null : T.cols, "AutoFit row height" + where);
		else autoFitCols(T.cols, T.what === "sheet" || T.what === "selection" && sel.mode === "col" ? null : T.rows, "AutoFit column width" + where);
	}
	function rowHeadDown(e) {
		var hz = e.target.closest("[data-rrz]"); if (hz && wb) { rowRzDown(e, hz); return; }
		var t = e.target.closest("[data-dr]"); if (!t || !wb) return;
		if (editing && !commitEdit()) return;
		e.preventDefault(); scroll.focus({ preventScroll: true });
		var dr = +t.getAttribute("data-dr");
		if (e.shiftKey) { sel.fr = dr; } else { sel.ar = sel.fr = dr; }
		sel.ac = 0; sel.fc = Math.max(0, Math.max(nCols, 1) - 1); sel.mode = "row"; clampSel(); showActive(); render();
		headDrag(e, "row");
	}
	// drag along the row numbers / column letters to select several rows / columns (like Excel); past the edge the grid scrolls
	function headDrag(e, kind) {
		var lastX = e.clientX, lastY = e.clientY, timer = 0;
		var pick = function () {
			var el = document.elementFromPoint(lastX, lastY), h = el && el.closest && el.closest(kind === "row" ? "[data-dr]" : "#xl-colh [data-c]");
			var b = scroll.getBoundingClientRect();
			if (!h) {   // pointer beyond the header: use the row / column at the grid's edge
				var probe = kind === "row" ? document.elementFromPoint(b.left - 8, Math.max(b.top + 2, Math.min(b.bottom - 2, lastY))) : document.elementFromPoint(Math.max(b.left + 2, Math.min(b.right - 2, lastX)), b.top - 8);
				h = probe && probe.closest && probe.closest(kind === "row" ? "[data-dr]" : "#xl-colh [data-c]");
			}
			if (h) {
				if (kind === "row") { var dr = +h.getAttribute("data-dr"); if (dr !== sel.fr) { sel.fr = dr; clampSel(); showActive(); render(); } }
				else { var c = +h.getAttribute("data-c"); if (c !== sel.fc) { sel.fc = c; clampSel(); showActive(); render(); } }
			}
			var dy = kind === "row" ? (lastY > b.bottom ? lastY - b.bottom : lastY < b.top ? lastY - b.top : 0) : 0;
			var dx = kind === "col" ? (lastX > b.right ? lastX - b.right : lastX < b.left ? lastX - b.left : 0) : 0;
			if ((dy || dx) && !timer) timer = setInterval(function () {
				var bb = scroll.getBoundingClientRect(), ddy = kind === "row" ? (lastY > bb.bottom ? lastY - bb.bottom : lastY < bb.top ? lastY - bb.top : 0) : 0, ddx = kind === "col" ? (lastX > bb.right ? lastX - bb.right : lastX < bb.left ? lastX - bb.left : 0) : 0;
				if (!ddy && !ddx) { clearInterval(timer); timer = 0; return; }
				scroll.scrollTop += Math.max(-60, Math.min(60, ddy)); scroll.scrollLeft += Math.max(-60, Math.min(60, ddx)); requestAnimationFrame(pick);
			}, 40);
		};
		var mv = function (ev) { lastX = ev.clientX; lastY = ev.clientY; pick(); };
		var up = function () { clearInterval(timer); document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up); };
		document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
	}
	$("xl-rowh").addEventListener("pointerdown", rowHeadDown);
	$("xl-rowh").addEventListener("dblclick", rowRzDbl);
	$("xl-frzh").addEventListener("dblclick", rowRzDbl);
	$("xl-frzh").addEventListener("pointerdown", rowHeadDown);
	$("xl-corner").addEventListener("pointerdown", function (e) { if (!wb) return; e.preventDefault(); sel = { ar: minRow(), ac: 0, fr: Math.max(minRow(), dataN() - 1), fc: Math.max(0, nCols - 1), mode: "all" }; clampSel(); showActive(); render(); scroll.focus({ preventScroll: true }); });
	var rz = null;
	$("xl-colh").addEventListener("pointerdown", function (e) {
		if (!wb) return;
		var h = e.target.closest("[data-rz]");
		if (h) {
			e.preventDefault(); var c = +h.getAttribute("data-rz");
			var R0 = selRect(), cols = [];
			if (sel.mode === "col" || sel.mode === "all") for (var cc = R0.c1; cc <= R0.c2; cc++) cols.push(cc);
			if (cols.indexOf(c) < 0) cols = [c];
			rz = { c: c, cols: cols, x: e.clientX, w: colX[c + 1] - colX[c], h: h }; h.classList.add("is-drag");
			try { this.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			return;
		}
		var t = e.target.closest("[data-c]"); if (!t) return;
		if (editing && !commitEdit()) return;
		e.preventDefault(); scroll.focus({ preventScroll: true });
		var col = +t.getAttribute("data-c"), last = Math.max(minRow(), dataN() - 1);
		if (e.shiftKey) sel.fc = col; else { sel.ac = sel.fc = col; }
		sel.ar = minRow(); sel.fr = Math.max(last, minRow()); sel.mode = "col"; clampSel(); showActive(); render();
		headDrag(e, "col");
	});
	$("xl-colh").addEventListener("pointermove", function (e) {
		if (!rz) return;
		var w = Math.max(16, Math.round((rz.w + e.clientX - rz.x) / ZM)), cs = ws()["!cols"] || (ws()["!cols"] = []);
		rz.cols.forEach(function (c) { cs[c] = Object.assign({}, cs[c] || {}, { wpx: w, width: +(w / 7.2).toFixed(2) }); delete cs[c].wch; delete cs[c].hidden; delete cs[c].MDW; });
		layout(); render(); note("Column width: " + (w / 7.2).toFixed(2) + " (" + w + " px)" + (rz.cols.length > 1 ? " · " + rz.cols.length + " columns" : ""));
	});
	$("xl-colh").addEventListener("pointerup", function () { if (rz) { rz.h.classList.remove("is-drag"); rz = null; note(""); drawObjects(); file.dirty = true; renderName(); autosave(); } });
	$("xl-colh").addEventListener("dblclick", function (e) {
		var h = e.target.closest("[data-rz]"); if (!h || !wb) return;
		var c = +h.getAttribute("data-rz"), R0 = selRect(), cols = [];
		if (sel.mode === "col" || sel.mode === "all") for (var cc = R0.c1; cc <= R0.c2; cc++) cols.push(cc);
		if (cols.indexOf(c) < 0) cols = [c];
		autoFitCols(cols, null, "AutoFit column width");
	});
	scroll.addEventListener("scroll", function () { render(); }, { passive: true });
	if (window.ResizeObserver) new ResizeObserver(function () { if (editing && editing.si === si && !editing.pick) { reveal(editing.dr, editing.c); render(); placeEditor(); } else render(); }).observe(grid); else window.addEventListener("resize", render);

	/* ---------- keyboard ---------- */
	function dataN() { var v = view(); return v ? (v.dataN != null ? v.dataN : v.rows.length) : nRows - base; }
	function lastDataDr() { return Math.max(minRow(), dataN() - 1); }
	// Ctrl + arrow (with Shift: select) like Excel: to the end of the filled cells, or over the empty ones to the next filled
	// cell; a table's first / last row and column are stops too, so the jump stays in the table
	function filledAt(dr, c) { var ar = actualRow(dr); if (ar == null || c < 0) return false; var cl = getCell(ar, c); return !!cl && cl.t !== "z" && disp(cl) !== ""; }
	function edgeRow(dr, c, dir) {
		var lo = minRow(), hi = Math.max(lastDataDr(), dr), t = tableAt(actualRow(dr), c), stop = null;
		if (t) { var x = dr; while (x + dir >= lo && x + dir <= hi) { var a = actualRow(x + dir); if (a == null || a < t.g.s.r || a > t.g.e.r) break; x += dir; } if (x !== dr) stop = x; }
		var lim = stop != null ? stop : dir > 0 ? hi : lo, n = dr + dir;
		if ((dir > 0 && n > lim) || (dir < 0 && n < lim)) return dr;
		if (filledAt(dr, c) && filledAt(n, c)) { while ((dir > 0 ? n + dir <= lim : n + dir >= lim) && filledAt(n + dir, c)) n += dir; return n; }
		while ((dir > 0 ? n < lim : n > lim) && !filledAt(n, c)) n += dir;
		return n;
	}
	function edgeCol(dr, c, dir) {
		var ar = actualRow(dr), row = data()[ar] || [], hi = Math.max(nCols - 1, row.length - 1, c), lo = 0, t = tableAt(ar, c), lim = dir > 0 ? hi : lo;
		var fc = function (x) { return filledAt(dr, x); };
		if (t) { var tl = dir > 0 ? t.g.e.c : t.g.s.c; if (tl !== c) lim = tl; }
		var n = c + dir; if ((dir > 0 && n > lim) || (dir < 0 && n < lim)) { lim = dir > 0 ? hi : lo; if ((dir > 0 && n > lim) || (dir < 0 && n < lim)) return c; }
		if (fc(c) && fc(n)) { while ((dir > 0 ? n + dir <= lim : n + dir >= lim) && fc(n + dir)) n += dir; return n; }
		while ((dir > 0 ? n < lim : n > lim) && !fc(n)) n += dir;
		return n;
	}
	scroll.addEventListener("keydown", function (e) {
		if (!wb || editing) return;
		var mod = e.ctrlKey || e.metaKey, k = e.key, dr = sel.fr, c = sel.fc, page = Math.max(1, Math.floor(scroll.clientHeight / RH) - 1);
		var mv = function (r, cc, ext) { e.preventDefault(); select(r, cc, ext); };
		if (e.altKey && !mod && !e.shiftKey && (k === "ArrowLeft" || k === "ArrowRight")) { e.preventDefault(); stepSheet(k === "ArrowRight" ? 1 : -1); return; }
		if (e.altKey && !mod && k === "ArrowDown") { var dvk = dvAt(actualRow(sel.ar), sel.ac); if (dvk && dvk.type === "list") { e.preventDefault(); dvOpen(); return; } }
		if (k === "Escape" && painter) { e.preventDefault(); painterOff(); return; }
		if (mod && !e.altKey && !e.shiftKey && /^[biu]$/i.test(k)) { e.preventDefault(); var fk = k.toLowerCase(); fmtToggle(fk, { b: "Bold", i: "Italic", u: "Underline" }[fk]); return; }
		if (k === "ArrowDown") return mv(mod ? edgeRow(e.shiftKey ? dr : sel.ar, e.shiftKey ? c : sel.ac, 1) : (e.shiftKey ? dr : sel.ar) + 1, e.shiftKey ? c : sel.ac, e.shiftKey);
		if (k === "ArrowUp") return mv(mod ? edgeRow(e.shiftKey ? dr : sel.ar, e.shiftKey ? c : sel.ac, -1) : (e.shiftKey ? dr : sel.ar) - 1, e.shiftKey ? c : sel.ac, e.shiftKey);
		if (k === "ArrowRight") return mv(e.shiftKey ? dr : sel.ar, mod ? edgeCol(e.shiftKey ? dr : sel.ar, e.shiftKey ? c : sel.ac, 1) : (e.shiftKey ? c : sel.ac) + 1, e.shiftKey);
		if (k === "ArrowLeft") return mv(e.shiftKey ? dr : sel.ar, mod ? edgeCol(e.shiftKey ? dr : sel.ar, e.shiftKey ? c : sel.ac, -1) : (e.shiftKey ? c : sel.ac) - 1, e.shiftKey);
		if (k === "PageDown") return mv((e.shiftKey ? dr : sel.ar) + page, e.shiftKey ? c : sel.ac, e.shiftKey);
		if (k === "PageUp") return mv((e.shiftKey ? dr : sel.ar) - page, e.shiftKey ? c : sel.ac, e.shiftKey);
		if (k === "Home") return mv(mod ? minRow() : sel.ar, 0, e.shiftKey);
		if (k === "End" && mod) return mv(lastDataDr(), Math.max(0, nCols - 1), e.shiftKey);
		if (k === "Tab") { e.preventDefault(); tabMove(e.shiftKey); return; }
		if (k === "Enter") { e.preventDefault(); enterMove(e.shiftKey); return; }
		if (k === "F2") { e.preventDefault(); startEdit(); return; }
		if (k === "Escape" && clip) { clip = null; render(); return; }
		if (mod && k.toLowerCase() === "d") { e.preventDefault(); fillDown(); return; }
		if (mod && k.toLowerCase() === "r") { e.preventDefault(); fillRight(); return; }
		if (k === "Delete" || k === "Backspace") { e.preventDefault(); clearSel(); return; }
		if (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (k === " " || k === "Spacebar")) {
			e.preventDefault(); var tt = tableAt(actualRow(sel.ar), sel.ac);
			if (tt) selectTableCol(tt, sel.ac, true, Math.max(tt.g.s.c, Math.min(tt.g.e.c, sel.fc))); else { sel = { ar: minRow(), ac: sel.ac, fr: Math.max(minRow(), dataN() - 1), fc: sel.fc, mode: "col" }; clampSel(); showActive(); render(); }
			return;
		}
		if (e.shiftKey && !mod && !e.altKey && !e.ctrlKey && (k === " " || k === "Spacebar")) {
			e.preventDefault(); var tr = tableAt(actualRow(sel.ar), sel.ac);
			if (tr) selectTableRow(tr, sel.ar, sel.fr, true); else { sel = { ar: sel.ar, ac: 0, fr: sel.fr, fc: Math.max(0, Math.max(nCols, 1) - 1), mode: "row" }; clampSel(); showActive(); render(); }
			return;
		}
		if (mod && k.toLowerCase() === "a") { e.preventDefault(); $("xl-corner").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); return; }
		if (mod && (k === "-" )) { e.preventDefault(); rowsCols(sel.mode === "col" ? "col-del" : "row-del"); return; }
		if (mod && e.shiftKey && (k === "+" || k === "=")) { e.preventDefault(); rowsCols(sel.mode === "col" ? "col-left" : "row-above"); return; }
		if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); startEdit(k); return; }
	});
	// the next / previous visible sheet (hidden ones are skipped), like Excel's Ctrl+Page Down / Up
	function stepSheet(dir) {
		for (var k = si + dir; k >= 0 && k < wb.SheetNames.length; k += dir) if (!sheetHid(k)) { showSheet(k); toast("Sheet: " + wb.SheetNames[k]); return; }
		toast(dir > 0 ? "This is the last sheet." : "This is the first sheet.");
	}
	function clearSel() {
		var R = selRect(), list = [], max = 200000;
		for (var r = Math.max(R.r1, minRow()); r <= R.r2; r++) {
			var ar = actualRow(r); if (ar == null || ar >= nRows) { if (!view()) break; continue; }
			var row = data()[ar]; if (!row) continue;
			for (var c = R.c1; c <= Math.min(R.c2, row.length - 1); c++) if (row[c] && row[c].t !== "z") { list.push({ r: ar, c: c, text: "" }); if (list.length > max) break; }
		}
		if (list.length) setCells(list, "Clear " + list.length + " cell" + (list.length > 1 ? "s" : ""));
	}
	ed.addEventListener("keydown", function (e) {
		var k = e.key;
		if (f4Key(e)) return;
		if (acKey(e)) return;
		if (editing && editing.mode === "enter" && /^Arrow(Up|Down|Left|Right)$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey && pointable()) { e.preventDefault(); e.stopPropagation(); arrowPoint(k, e.shiftKey); return; }
		if (/^(Arrow|Home|End)/.test(k) && editing) editing.pick = null;
		if (k === "Enter" && !e.altKey) { e.preventDefault(); e.stopPropagation(); if (commitEdit()) { scroll.focus({ preventScroll: true }); enterMove(e.shiftKey); } return; }
		if (k === "Enter" && e.altKey) { e.preventDefault(); var s = ed.selectionStart; ed.value = ed.value.slice(0, s) + "\n" + ed.value.slice(ed.selectionEnd); ed.setSelectionRange(s + 1, s + 1); placeEditor(); return; }
		if (k === "Tab") { e.preventDefault(); e.stopPropagation(); if (commitEdit()) { scroll.focus({ preventScroll: true }); tabMove(e.shiftKey); } return; }
		if (k === "Escape") { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }
		e.stopPropagation();
	});
	ed.addEventListener("input", function (ev) { if (editing) acInput(ev); fxin.value = ed.value; placeEditor(); if (editing) { editing.pick = null; refHL(); } });
	ed.addEventListener("blur", function () { setTimeout(function () { if (editing && editing.where === "cell" && document.activeElement !== ed && document.activeElement !== fxin) commitEdit(); render(); }, 0); });
	fxin.addEventListener("focus", function () { if (!wb) return; if (editing && editing.where === "cell") { var v = ed.value; editing.where = "bar"; ed.hidden = true; fxin.value = v; fxFit(); return; } editing = { dr: sel.ar, c: sel.ac, ar: actualRow(sel.ar), si: si, where: "bar", mode: "edit", pick: null, orig: editText(getCell(actualRow(sel.ar), sel.ac)) }; fxFit(); refHL(); });
	fxin.addEventListener("input", function () { if (!editing) return; editing.pick = null; fxFit(); refHL(); });
	fxin.addEventListener("keydown", function (e) {
		if (!editing) return;
		if (f4Key(e)) return;
		if (e.key === "Enter" && e.altKey) { e.preventDefault(); fxin.setRangeText("\n", fxin.selectionStart, fxin.selectionEnd, "end"); fxFit(); return; }
		if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (commitEdit()) { scroll.focus({ preventScroll: true }); enterMove(e.shiftKey); } }
		else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelEdit(); scroll.focus({ preventScroll: true }); }
		else if (e.key === "Tab") { e.preventDefault(); if (commitEdit()) { scroll.focus({ preventScroll: true }); tabMove(e.shiftKey); } }
	});
	fxin.addEventListener("blur", function () { if (editing && editing.where === "bar") { if (!commitEdit()) { cancelEdit(); } } });
	$("xl-editbtn").onclick = function () { if (!wb) return; scroll.focus({ preventScroll: true }); startEdit(); };
	nameBox.addEventListener("keydown", function (e) {
		if (e.key !== "Enter" || !wb) return;
		e.preventDefault();
		var g = X.parseRange(this.value.replace(/^.*!/, ""));
		if (!g) { toast("Type a cell address such as B12, or a range such as A1:C10."); return; }
		var a = displayRow(g.s.r), b = displayRow(g.e.r);
		if (a == null) { toast("Row " + (g.s.r + 1) + " is hidden by the filter."); return; }
		while (g.s.r >= NR + base && !view()) { NR += 1000; }
		layout();
		sel = { ar: a, ac: g.s.c, fr: b == null ? a : b, fc: g.e.c, mode: "" }; clampSel(); reveal(sel.ar, sel.ac); showActive(); render(); scroll.focus({ preventScroll: true });
	});
	nameBox.addEventListener("focus", function () { this.select(); });

	/* ---------- clipboard (TSV, compatible with Excel and Google Sheets) ---------- */
	function selTSV() {
		var R = selRect(), rows = [];
		var r2 = Math.min(R.r2, dataN() - 1), c2 = Math.min(R.c2, Math.max(nCols - 1, R.c1));
		if ((r2 - R.r1 + 1) * (c2 - R.c1 + 1) > 500000) { toast("That is too many cells to copy at once."); return null; }
		for (var r = R.r1; r <= Math.max(r2, R.r1); r++) { var row = data()[actualRow(r)], out = []; for (var c = R.c1; c <= c2; c++) out.push(disp(row ? row[c] : undefined)); rows.push(out); }
		return X.toDelimited(rows, "\t", "\n");
	}
	function inGridFocus() { var a = document.activeElement; return a === scroll || (a && a.closest && a.closest("#xl-grid") && a !== ed); }
	function copyEvent(e, cut) {
		if (!wb || editing || !inGridFocus()) return;
		var o = doCopy(cut); if (!o) return;
		e.preventDefault(); e.clipboardData.setData("text/plain", o.text); e.clipboardData.setData("text/html", o.html);
		var R = selRect(); toast((cut ? "Cut " : "Copied ") + nf((R.r2 - R.r1 + 1) * (R.c2 - R.c1 + 1)) + " cell" + ((R.r2 - R.r1 + R.c2 - R.c1) ? "s" : "") + (cut ? ": select where it goes and paste" : ""));
	}
	document.addEventListener("copy", function (e) { copyEvent(e, false); });
	document.addEventListener("cut", function (e) { copyEvent(e, true); });
	function pasteText(text) {
		if (!wb || text == null) return;
		var rows = X.parseDelimited(text.replace(/\r?\n$/, ""), text.indexOf("\t") >= 0 || text.indexOf("\n") < 0 ? "\t" : null);
		if (!rows.length) return;
		var R = selRect(), v = view(), list = [], cut = false;
		var h = rows.length, w = Math.max.apply(null, rows.map(function (r) { return r.length; }));
		var tile = rows.length === 1 && w === 1 && (R.r2 > R.r1 || R.c2 > R.c1);    // one value pasted into a selection fills it
		var rN = tile ? R.r2 - R.r1 + 1 : h, cN = tile ? R.c2 - R.c1 + 1 : w;
		if (rN * cN > 300000) { toast("That is too much to paste at once (" + nf(rN * cN) + " cells)."); return; }
		for (var i = 0; i < rN; i++) {
			var dr = R.r1 + i;
			if (v && dr >= v.rows.length) { cut = true; break; }
			var ar = actualRow(dr);
			for (var j = 0; j < cN; j++) { var t = tile ? rows[0][0] : rows[i][j]; if (t === undefined) continue; list.push({ r: ar, c: R.c1 + j, text: t }); }
		}
		try { setCells(list, "Paste"); } catch (err) { note(esc(err.message), true); return; }
		sel.fr = Math.min(NR - 1, R.r1 + rN - 1); sel.fc = R.c1 + cN - 1; clampSel(); showActive(); render();
		if (cut) note("Only the rows showing in the sorted / filtered view were filled.");
	}
	document.addEventListener("paste", function (e) {
		var fs = [].filter.call((e.clipboardData && e.clipboardData.files) || [], function (f) { return /\.(xlsx|xlsm|xls|ods|csv|tsv|xlsb|numbers)$/i.test(f.name || ""); });
		if (fs.length && !(document.activeElement && /input|textarea/i.test(document.activeElement.tagName) && document.activeElement !== scroll)) { e.preventDefault(); openFile(fs[0]); return; }
		if (!wb || editing || !inGridFocus()) return;
		e.preventDefault();
		var txt = e.clipboardData.getData("text/plain");
		if (clipSame(txt)) pasteInternal(); else pasteText(txt);
	});

	/* ---------- global shortcuts ---------- */
	document.addEventListener("keydown", function (e) {
		var mod = e.ctrlKey || e.metaKey;
		if (!mod || e.altKey) return;
		var inUs = root.contains(document.activeElement) || app.classList.contains("mes-pfill") || document.activeElement === document.body;
		if (!inUs) return;
		var k = e.key.toLowerCase(), typing = document.activeElement && /input|textarea|select/i.test(document.activeElement.tagName);
		if (k === "o") { e.preventDefault(); pick(); }
		else if (k === "s" && e.shiftKey) return;   // Cmd+Shift+S is MES Screenshot on a Mac (Ctrl+Shift+S = Brave's own on Windows): saving is Ctrl/Cmd+S
		else if (k === "s" && wb) { e.preventDefault(); if (editing && !commitEdit()) return; if (!(cloud && cloud.save(file))) { if (window.showSaveFilePicker) linkToFile(); else saveAs(wb.vbaraw ? "xlsm" : "xlsx"); } }
		else if (k === "p" && wb) { e.preventDefault(); printSheet(); }
		else if (k === "f" && wb) { e.preventDefault(); $("xl-q").focus(); $("xl-q").select(); }
		else if ((k === "z" || k === "y") && wb && !typing) { e.preventDefault(); doUndo(k === "y" || e.shiftKey); }
	});

	/* ---------- opening files ---------- */
	var input = $("xl-input");
	function pick() { input.click(); }
	$("xl-open").onclick = pick; $("xl-e-open").onclick = function (e) { e.stopPropagation(); pick(); };
	$("xl-new").onclick = $("xl-e-new").onclick = function (e) { e.stopPropagation(); if (confirmLeave()) newBook(); };
	$("xl-drop").addEventListener("click", function (e) { if (!e.target.closest("button,label,input")) pick(); });
	$("xl-drop").addEventListener("keydown", function (e) { if (e.target !== this) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
	function openFiles(list) { var fs = [].slice.call(list || []); input.value = ""; fs.reduce(function (p, f) { return p.then(function () { return openFile(f); }); }, Promise.resolve()); }
	input.onchange = function () { openFiles(input.files); };
	var hasFiles = function (e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };
	["dragenter", "dragover"].forEach(function (t) { document.addEventListener(t, function (e) { if (hasFiles(e)) { e.preventDefault(); app.classList.add("is-over"); } }); });
	document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) app.classList.remove("is-over"); });
	document.addEventListener("drop", function (e) { if (!hasFiles(e)) return; e.preventDefault(); app.classList.remove("is-over"); openFiles(e.dataTransfer.files); });
	function confirmLeave() { return true; }   // files open in their own tab now, so nothing is replaced
	function openFile(f) {
		if (!confirmLeave()) return;
		note("Opening " + esc(f.name) + "…");
		return f.arrayBuffer().then(function (b) { return openBytes(new Uint8Array(b), f.name, {}); }).catch(function (err) { note(esc(f.name) + ": " + esc(err.message || "could not be read."), true); });
	}
	function decodeText(u8) {
		var t = new TextDecoder("utf-8", { ignoreBOM: true }).decode(u8);
		if (u8[0] === 0xFF && u8[1] === 0xFE && (decodeText.old = true)) return new TextDecoder("utf-16le").decode(u8);   // Excel's "Unicode text"
		if (u8[0] === 0xFE && u8[1] === 0xFF && (decodeText.old = true)) return new TextDecoder("utf-16be").decode(u8);
		if (/�/.test(t.slice(0, 200000))) { try { t = new TextDecoder("windows-1252").decode(u8); decodeText.old = true; } catch (e) { /* keep utf-8 */ } }
		return t;
	}
	function bookFromText(text, name, X2) {
		var ext = (/\.([a-z]+)$/i.exec(name) || [])[1] || "", delim = /^(tsv|tab)$/i.test(ext) ? "\t" : null;
		if (delim == null) delim = X.detectDelimiter(text);
		var rows = X.parseDelimited(text, delim), d = [], dec = delim === ";";   // semicolon files come from decimal-comma countries: 1,5 = 1.5
		for (var r = 0; r < rows.length; r++) {
			var row = rows[r], out = new Array(row.length);
			for (var c = 0; c < row.length; c++) {
				var p = row[c] === "" ? { t: "z" } : X.parseInput(dec && /^-?\d+(\.\d{3})*,\d+$/.test(row[c].trim()) ? row[c].trim().replace(/\./g, "").replace(",", ".") : row[c]);
				if (p.f != null) { try { X.parse(p.f); out[c] = { t: "z", f: p.f }; } catch (e) { out[c] = { t: "s", v: row[c] }; } }
				else if (p.t !== "z") { var cl = out[c] = p.z ? { t: p.t, v: p.v, z: p.z } : { t: p.t, v: p.v }; if (p.t !== "s" || p.v !== row[c]) cl.raw = { x: row[c], v: p.v, z: p.z || "" }; }
			}
			out.tw = row.length;
			d.push(out);
		}
		var book = X2.utils.book_new();
		X2.utils.book_append_sheet(book, { "!data": d, "!ref": "A1" }, X.safeSheetName(X.baseName(name)));
		book.__txt = X.textStyle(text, delim);
		return book;
	}
	/* ---------- password-protected files (crypt.js = MESXLCrypt): ask for the password, decrypt here, then open as normal ---------- */
	function unlock(u8, name, enc) {
		return new Promise(function (resolve) {
			var d = document.createElement("div"); d.className = "xl-pwbg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "xl-pwt");
			d.innerHTML = '<span class="mes-ptheme" hidden></span><form class="xl-pw" autocomplete="off"><h3 id="xl-pwt">&#128274;&#xFE0E; This file has a password</h3>' +
				'<p class="xl-pwf">' + esc(name) + '</p><label for="xl-pwin">Password to open it</label>' +
				'<div class="xl-pwrow"><input id="xl-pwin" type="password" autocomplete="off" spellcheck="false"><button type="button" class="xl-pweye" aria-pressed="false" title="Show the password">Show</button></div>' +
				'<p class="xl-pwmsg" aria-live="polite"></p>' +
				'<p class="xl-pwhelp">The file is unlocked here in your device: the password and the file never leave this computer. ' +
				'When you save as .xlsx, the file keeps this password (you can remove it in Save &#9662;).</p>' +
				'<div class="xl-pwbtns"><button type="button" class="xl-btn" data-pw="no">Cancel</button><button type="submit" class="xl-btn xl-btn--primary">Open</button></div></form>';
			$("xl").appendChild(d);
			var form = d.querySelector("form"), inp = d.querySelector("#xl-pwin"), msg = d.querySelector(".xl-pwmsg"), ok = form.querySelector("[type=submit]"), busy = false;
			function close(v) { d.remove(); document.removeEventListener("keydown", esc2, true); resolve(v); }
			function esc2(e) { if (e.key === "Escape" && !busy) { e.preventDefault(); e.stopPropagation(); close(null); } }
			document.addEventListener("keydown", esc2, true);
			d.querySelector("[data-pw=no]").onclick = function () { if (!busy) close(null); };
			d.querySelector(".xl-pweye").onclick = function () { var sh = inp.type === "password"; inp.type = sh ? "text" : "password"; this.textContent = sh ? "Hide" : "Show"; this.setAttribute("aria-pressed", String(sh)); inp.focus(); };
			form.onsubmit = function (e) {
				e.preventDefault(); if (busy) return;
				if (!inp.value) { msg.textContent = "Type the password first."; msg.className = "xl-pwmsg is-err"; inp.focus(); return; }
				busy = true; ok.disabled = true; inp.disabled = true; msg.className = "xl-pwmsg"; msg.textContent = "Unlocking…";
				window.MESXLCrypt.decrypt(u8, inp.value, function (f) { msg.textContent = "Unlocking… " + Math.round(f * 100) + "%"; }).then(function (plain) {
					close({ plain: plain, pw: inp.value });
				}, function (err) {
					busy = false; ok.disabled = false; inp.disabled = false;
					msg.className = "xl-pwmsg is-err";
					msg.textContent = err && err.code === "password" ? "That password is not right. Passwords are case-sensitive: check Caps Lock and try again." : String(err && err.message || err);
					inp.select(); inp.focus();
				});
			};
			setTimeout(function () { inp.focus(); }, 30);
		});
	}
	// .xlsx / .xlsm bytes -> the same file locked with the workbook's password (Agile encryption, like Excel 2010+), when it has one
	function lockOut(f, bytes) {
		if (!f || !f.pw || !f.keepPw || !window.MESXLCrypt) return Promise.resolve(bytes);
		var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
		if (!f.__enc || f.__encPw !== f.pw) { f.__encPw = f.pw; f.__enc = window.MESXLCrypt.encryptor(f.pw); }
		return f.__enc.then(function (e) { return e.encrypt(u); }, function (err) { f.__enc = null; throw err; });
	}
	function pwPaint() {
		var on = !!(file && file.pw && file.keepPw), l = $("xl-pwlab"), s2 = $("xl-pwsub");
		if (!l) return;
		l.textContent = on ? "Password: on" : "Add a password";
		s2.textContent = on ? ".xlsx files you save need it to open. Change or remove it" : ".xlsx files you save then ask for it to open, in Excel too";
	}
	// Save ▾ → Password: add, change or remove the password the saved .xlsx is locked with
	function pwDialog() {
		if (!wb || !file || !window.MESXLCrypt) return;
		var f = file, has = !!(f.pw && f.keepPw);
		var d = document.createElement("div"); d.className = "xl-pwbg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "xl-pwt");
		d.innerHTML = '<span class="mes-ptheme" hidden></span><form class="xl-pw" autocomplete="off"><h3 id="xl-pwt">&#128274;&#xFE0E; ' + (has ? "Change or remove the password" : "Lock this workbook with a password") + '</h3>' +
			'<p class="xl-pwf">' + esc(f.name) + '</p>' +
			'<label for="xl-pwin">' + (has ? "New password" : "Password") + '</label><div class="xl-pwrow"><input id="xl-pwin" type="password" autocomplete="new-password" spellcheck="false"><button type="button" class="xl-pweye" aria-pressed="false" title="Show the password">Show</button></div>' +
			'<label for="xl-pwin2">Type it again</label><div class="xl-pwrow"><input id="xl-pwin2" type="password" autocomplete="new-password" spellcheck="false"></div>' +
			'<p class="xl-pwmsg" aria-live="polite"></p>' +
			'<p class="xl-pwhelp">Every .xlsx you save from here (download, a kept file or &#9729;&#xFE0E; Cloud) is then locked with it, the same encryption Excel uses: it opens in Excel, here and in other apps that know the password. ' +
			'<b>Write it down</b>: a forgotten password cannot be recovered. CSV and .ods files cannot carry a password.</p>' +
			'<div class="xl-pwbtns">' + (has ? '<button type="button" class="xl-btn" data-pw="off">Remove the password</button>' : "") + '<button type="button" class="xl-btn" data-pw="no">Cancel</button><button type="submit" class="xl-btn xl-btn--primary">' + (has ? "Change" : "Lock it") + '</button></div></form>';
		$("xl").appendChild(d);
		var inp = d.querySelector("#xl-pwin"), inp2 = d.querySelector("#xl-pwin2"), msg = d.querySelector(".xl-pwmsg");
		function close() { d.remove(); document.removeEventListener("keydown", k, true); }
		function k(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }
		document.addEventListener("keydown", k, true);
		function done(t) { f.__enc = null; if (f === file) { f.dirty = true; f.saved = false; renderName(); pwPaint(); if (cloud) cloud.changed(f); } close(); toast(t); }
		d.querySelector("[data-pw=no]").onclick = close;
		if (has) d.querySelector("[data-pw=off]").onclick = function () { f.keepPw = false; done("Password removed: files you save now open without one"); };
		d.querySelector(".xl-pweye").onclick = function () { var sh = inp.type === "password"; inp.type = inp2.type = sh ? "text" : "password"; this.textContent = sh ? "Hide" : "Show"; this.setAttribute("aria-pressed", String(sh)); inp.focus(); };
		d.querySelector("form").onsubmit = function (e) {
			e.preventDefault(); msg.className = "xl-pwmsg is-err";
			if (!inp.value) { msg.textContent = "Type a password first."; inp.focus(); return; }
			if (inp.value !== inp2.value) { msg.textContent = "The two passwords are not the same."; inp2.select(); inp2.focus(); return; }
			if (inp.value.length > 255) { msg.textContent = "Excel allows at most 255 characters."; return; }
			f.pw = inp.value; f.keepPw = true;
			done("Password set: .xlsx files you save are now locked with it");
		};
		setTimeout(function () { inp.focus(); }, 30);
	}
	// after opening: say that a password file is saved without its password, and that protected sheets can be edited here
	function lockNotes(book, u8, kind, opt) {
		var parts = [];
		if (opt.locked) parts.push("&#128275;&#xFE0E; Unlocked with your password. Saving as .xlsx keeps the same password (change or remove it in <b>Save &#9662; &rarr; Password</b>). This device keeps only the locked copy, so it asks for the password again next time.");
		var prot = book.SheetNames.filter(function (n) { return book.Sheets[n] && book.Sheets[n]["!protect"]; });
		var show = function (structure) {
			if (prot.length) parts.push("Protected in Excel: " + (prot.length === book.SheetNames.length ? (prot.length > 1 ? "every sheet" : "this sheet") : prot.map(esc).join(", ")) + ". You can still edit it here" + (/^xls[xm]$/.test(kind) || kind === "zip" ? "; the copy you save stays protected in Excel." : " (the copy you save here may not keep that protection)."));
			if (structure) parts.push("The workbook's structure is protected in Excel (sheets cannot be added or renamed there).");
			if (parts.length && (wb === book)) note(parts.join(" "));
		};
		if (O && canGraft() && /^(zip|xlsx|xlsm|xltx|xltm)$/.test(kind)) {
			// which sheets carry <sheetProtection>: workbook.xml names -> rels -> sheet parts
			try {
				var z = O.unzip(u8), txt = function (n) { return O.entryText(z, n, inflateRaw).catch(function () { return ""; }); };
				Promise.all([txt("xl/workbook.xml"), txt("xl/_rels/workbook.xml.rels")]).then(function (r) {
					var rel = {}, re = /<Relationship\b[^>]*>/g, m;
					while ((m = re.exec(r[1]))) { var id = /\bId="([^"]+)"/.exec(m[0]), tg = /\bTarget="([^"]+)"/.exec(m[0]); if (id && tg) rel[id[1]] = tg[1].replace(/^\/?(xl\/)?/, "xl/"); }
					var sh = [], rs = /<sheet\b[^>]*>/g;
					while ((m = rs.exec(r[0]))) { var nm = /\bname="([^"]*)"/.exec(m[0]), rid = /\br:id="([^"]+)"/.exec(m[0]); if (nm && rid && rel[rid[1]]) sh.push({ n: nm[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"), p: rel[rid[1]] }); }
					return Promise.all(sh.slice(0, 200).map(function (x) { return txt(x.p).then(function (t) { return [x.n, t]; }); })).then(function (list) {
						var by = {}; list.forEach(function (x) { by[x[0]] = x[1].slice(0, 400000); });
						var pn = window.MESXLCrypt.protectionNote(by, r[0]);
						pn.sheets.forEach(function (n) { if (prot.indexOf(n) < 0) prot.push(n); });
						show(pn.structure);
					});
				}).catch(function () { show(false); });
				return;
			} catch (e) { /* fall through */ }
		}
		show(false);
	}
	function sameBytes(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
	function openBytes(u8, name, opt) {
		opt = opt || {};
		if (!u8 || !u8.length) { note(esc(name) + " is empty (0 bytes): there is nothing in it to open. A save may have been cut short. Look for an older copy: <b>Save &#9662; &rarr; Version history</b> here, or the file's version history on OneDrive / Dropbox.", true); return Promise.resolve(); }
		if (!opt.key) { var same = tabs.find(function (t) { var f = t === cur ? file : t.file; return f ? f.name === name && f.size === u8.length && !f.dirty && (!f.bytes || f.locked || sameBytes(f.bytes, u8)) : t.name === name && t.size === u8.length; }); if (same) { note(""); if (!cur) startOn = false; switchTab(same); toast(name + " is already open"); return Promise.resolve(); } }
		var enc = window.MESXLCrypt && !opt.locked ? window.MESXLCrypt.kind(u8) : null;
		if (enc === "xls") { note(esc(name) + ": this older .xls file has a password, which can only be opened here as .xlsx. In Excel: File &rarr; Save As &rarr; Excel Workbook (.xlsx) (the password can stay), then open that file here.", true); return Promise.resolve(); }
		if (enc) return unlock(u8, name, enc).then(function (r) { if (r) return openBytes(r.plain, name, Object.assign({}, opt, { locked: u8, pw: r.pw })); });
		var kind = X.kindOf(name, u8);
		if (kind === "pdf") { note(esc(name) + ' is a PDF. <a href="https://mes.fm/pdf">Open it in the PDF Editor</a>.', true); return Promise.resolve(); }
		if (/\.(docx|docm|dotx|doc)$/i.test(name)) { note(esc(name) + ' is a Word document. <a href="https://mes.fm/docx">Open it in the Word Viewer</a>.', true); return Promise.resolve(); }
		return loadLib().then(function (XL) {
			var t0 = performance.now(), book;
			if (kind === "text") { decodeText.old = false; book = bookFromText(decodeText(u8), name, XL); if (decodeText.old) book.__txt.utf8 = false; }
			else book = XL.read(u8, { type: "array", dense: true, cellFormula: true, cellNF: true, cellStyles: true, bookVBA: true, cellDates: false, WTF: false });
			book.SheetNames.forEach(function (n) { var q = book.Sheets[n]; if (q && q["!type"] === "chart") { q["!data"] = []; q["!ref"] = "A1"; delete q["!type"]; } });   // a chart sheet: SheetJS puts the chart's numbers in its cells
			if (!book.SheetNames.length) throw new Error("this file has no sheets.");
			var redo = X.cleanFormulas(book);   // file prefixes off (_xlfn. ...); cells an earlier save broke are worked out again below
			load(book, { name: name, size: u8.length, bytes: u8, kind: kind, key: opt.key || ("x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)) }, opt);
			if (!opt.tab && !opt.fromDraft && !opt.draft) jPut(file, null);   // a fresh open: an edit log left from before does not belong to it
			// what SheetJS CE does not read (styles, tables, charts, pictures, freeze panes, conditional formatting): our own reader, then redraw
			readPkg(u8, kind).then(function (pkg) { if (pkg && (wb === book || tabs.some(function (t) { return t.wb === book; }))) { try { applyPkg(book, pkg); } catch (e) { if (window.console) console.warn("[excel] package", e); } }
				// repaired formulas are worked out once the tables they name are known; so are the ones Excel works out on every opening
				// (TODAY, NOW, OFFSET...), with everything that reads them: "days left" showed the number of the day the file was saved
				redo = redo.concat(X.volatileCells(book));
				if (redo.length && wb === book) { resetCalc(); var rr = ensureCalc().recalc(redo); rr.stale.forEach(function (p) { stale[p.si + ":" + p.r + ":" + p.c] = p.unknown; }); dver++; showActive(); render(); drawObjects(); }
			});
			// formulas saved without a value (CSV files, files written by some libraries): work them out now
			var missing = [];
			wb.SheetNames.forEach(function (n, s) { var d = wb.Sheets[n]["!data"] || []; for (var r = 0; r < d.length && missing.length < 50000; r++) { var row = d[r]; if (row) for (var c = 0; c < row.length; c++) { var cl = row[c]; if (cl && cl.f && (cl.v == null || cl.t === "z")) missing.push({ si: s, r: r, c: c }); } } });
			if (missing.length) { var res = ensureCalc().recalc(missing); res.stale.forEach(function (p) { stale[p.si + ":" + p.r + ":" + p.c] = p.unknown; }); dims(); layout(); showActive(); render(); }
			var ms = Math.round(performance.now() - t0);
			if (!opt.quiet) note("");
			if (redo.length) { note("Repaired " + redo.length + " formula" + (redo.length === 1 ? "" : "s") + " that Excel would show as #NAME? (a save had dropped the prefix newer functions need). Save the file and Excel shows them properly again."); file.dirty = true; file.saved = false; renderName(); autosave(); }
			lockNotes(book, u8, kind, opt);
			if (opt.draft) {
				note('This file has edits from earlier that you did not save. <button type="button" class="xl-link" id="xl-draftgo">Continue with my edits</button> <button type="button" class="xl-link" id="xl-draftno">Discard them</button>');
				$("xl-draftgo").onclick = function () { note(""); var keep = file; openBytes(new Uint8Array(opt.draft), name, { key: keep.key, fromDraft: true, draftLost: opt.draftLost0, orig: keep.bytes }).then(function () { file.dirty = true; file.autosaved = true; renderName(); jReplay(); }); };
				$("xl-draftno").onclick = function () { note(""); jPut(file, null); recentUpdate(file.key, function (r) { delete r.draft; delete r.draftTime; }); };
			}
			status();
			if (window.console) console.info("[excel] opened " + name + " in " + ms + " ms");
		}).catch(function (err) {
			var m = String(err && err.message || err || "");
			var msg = /password|encrypt/i.test(m) ? "this file is protected with a password in a way this page cannot open. In Excel, save it again as .xlsx with a password (File → Info → Protect Workbook → Encrypt with Password), then open that." :
				/Unsupported ZIP|zip|central|end of data|corrupt/i.test(m) ? "this file is damaged or is not a spreadsheet." : (m || "could not be opened.");
			note(esc(name) + ": " + esc(msg), true);
		});
	}
	/* ---------- the .xlsx package: our own reader for what SheetJS CE leaves out (ooxml.js) ---------- */
	function streamBytes(u8, ts) { return new Response(new Blob([u8]).stream().pipeThrough(ts)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
	function inflateRaw(u8) { return streamBytes(u8, new DecompressionStream("deflate-raw")); }
	function deflateRaw(u8) { return streamBytes(u8, new CompressionStream("deflate-raw")); }
	function canGraft() { return !!(O && window.CompressionStream && window.DecompressionStream); }
	function readPkg(u8, kind) {
		if (!canGraft() || !/^(zip|xlsx|xlsm|xltx|xltm)$/.test(kind)) return Promise.resolve(null);
		return O.readPackage(u8, inflateRaw).catch(function (e) { if (window.console) console.warn("[excel] could not read the package", e); return null; });
	}
	function applyPkg(book, pkg) {
		book["!mespkg"] = pkg;
		var xfs = pkg.styles.xfs, stubs = 0;
		pkg.sheets.forEach(function (sm) {
			var w = book.Sheets[sm.name]; if (!w) return;
			w["!mesx"] = sm;
			sm.colXf = []; sm.cols.forEach(function (c) { if (c.style) for (var i = c.min; i <= Math.min(c.max, c.min + 500); i++) sm.colXf[i] = c.style; });
			if (sm.rowsHidden.length) { var rm = w["!rows"] || (w["!rows"] = []); sm.rowsHidden.forEach(function (r) { if (!rm[r]) rm[r] = {}; rm[r].hidden = true; }); }
			// the style of every cell (empty formatted cells become stubs, so their fill and borders show and are saved)
			var d = w["!data"] || (w["!data"] = []), cs = sm.cells || [];
			for (var i = 0; i < cs.length; i += 3) {
				var r = cs[i], c = cs[i + 1], xs = cs[i + 2];
				var row = d[r] || (d[r] = []), cell = row[c];
				if (cell) { cell.xs = xs; cell.xz = cell.z; }
				else if (stubs < 2e6 && xfs[xs]) { stubs++; var code = xfs[xs].code; row[c] = code && code !== "General" ? { t: "z", xs: xs, xz: code, z: code } : { t: "z", xs: xs }; }
			}
			sm.cells = null;
		});
		pvTheme = null;
		try { pvLoad(book, pkg); } catch (e) { if (window.console) console.warn("[excel] pivots", e); }
		cssCache = {}; dver++;
		if (wb !== book) return;
		zoomSheet();
		// open it where it was left: a restored tab, else the place kept on this device, else the one saved in the file
		var bp = book.__pos, own = null; book.__pos = null;
		if (file && file.key === (cur && cur.key) && file.kind !== "text") {
			file.__fp = fileFp(book.__act | 0, pkg.sheets.map(function (m) { return m.place; }));
			var kept = !bp && plOn() && plFind(file); if (kept && kept.fp === file.__fp) bp = kept.p;
		}
		pkg.sheets.forEach(function (m) { if (m.place && book.Sheets[m.name] && !views["@" + m.name]) views["@" + m.name] = { ar: m.place.ar, ac: m.place.ac, pl: m.place }; });
		var here = pkg.sheets.filter(function (m) { return m.name === wb.SheetNames[si]; })[0];
		if (!bp && here && here.place && !sel.ar && !sel.ac && !sel.mode && !scroll.scrollTop && !scroll.scrollLeft && !editing) own = here.place;   // not when you already moved
		dims(); layout();
		wb.SheetNames.forEach(checkFilters);
		if (bp) { ensureView(); restorePos(bp); }
		dims(); layout(); ensureView(); if (own) goPlace(own); renderSheets(); showActive(); render(); drawObjects(true); status();
		var n = { charts: 0, tables: 0, pics: 0 };
		pkg.sheets.forEach(function (sm) { (sm.objects || []).forEach(function (o) { if (o.type === "chart") n.charts++; else n.pics++; }); n.tables += (sm.tables || []).length; });
		if (window.console) console.info("[excel] package: " + n.charts + " charts, " + n.pics + " pictures, " + n.tables + " tables");
	}
	function load(book, f, opt) {
		if (editing) cancelEdit();
		pvClose(); if (!opt.tab) verClose(); pvTheme = null;
		if (file && file.key === f.key && file.deskPath && !f.deskPath) f.deskPath = file.deskPath;   // read again (a newer file, an earlier version): it is still that file
		tabFor(f, opt);
		wb = book; file = f; si = 0; calc = null; views = {}; stale = {}; undo = []; redo = []; undoBtns();
		if (opt.fromDraft && opt.orig) file.bytes = opt.orig;
		if (opt.draftLost) file.draftLost = opt.draftLost;
		file.__v0 = file.locked || opt.locked || file.bytes; file.__v0t = Date.now();   // the file as opened: the first entry of its version history
		if (opt.locked) file.locked = opt.locked;
		if (opt.pw) { file.pw = opt.pw; file.keepPw = true; }   // kept in memory only, to lock the file again when it is saved
		pwPaint();
		var first = 0; if (wb.Workbook && wb.Workbook.Sheets) for (var i = 0; i < wb.SheetNames.length; i++) { var s = wb.Workbook.Sheets[i]; if (!(s && s.Hidden)) { first = i; break; } }
		var at = 0; if (wb.Workbook) (wb.Workbook.WBView || []).concat(wb.Workbook.Views || []).some(function (v) { return v && v.activeTab != null ? (at = +v.activeTab || 0, true) : false; });   // the sheet the file was saved on, like Excel
		if (at > 0 && at < wb.SheetNames.length && !((wb.Workbook.Sheets || [])[at] || {}).Hidden) first = at;
		si = first; wb.__act = first;
		emptyEl.hidden = true;
		$("xl-save-xlsm").hidden = !wb.vbaraw;
		$("xl-save-orig").hidden = !file.bytes;
		$("xl-hdr").setAttribute("aria-pressed", String(S.freeze));
		dims(); layout(); renderSheets(); renderName();
		sel = { ar: 0, ac: 0, fr: 0, fc: 0, mode: "" }; scroll.scrollTop = 0; scroll.scrollLeft = 0; clampSel(); showActive(); renderFilterBar(); render(); drawObjects(true);   // the charts of the file shown before go away
		scroll.focus({ preventScroll: true });
		clip = null; bookNamesCache = null; cssCache = {}; dver++;
		tabsAfterLoad(opt);
		var kb = f.locked || f.bytes;   // a password file is kept locked: reopening asks for the password again
		if (!opt.key && kb) recentPut({ key: f.key, name: f.name, size: f.size, time: Date.now(), bytes: kb.buffer.slice(kb.byteOffset, kb.byteOffset + kb.byteLength) });
		else if (opt.key) recentUpdate(opt.key, function (r) { r.time = Date.now(); });
	}
	function newBook() {
		return loadLib().then(function (XL) {
			var book = XL.utils.book_new(); XL.utils.book_append_sheet(book, { "!data": [], "!ref": "A1" }, "Sheet1");
			load(book, { name: "Untitled.xlsx", size: 0, bytes: null, kind: "new", key: "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, {});
			note("");
		}).catch(function (err) { note(esc(err.message), true); });
	}
	// AutoSave switch, like Excel's: on = the spreadsheet is kept saved to its file (Save ▾ > Save to a file and keep it saved, or a
	// ☁ Cloud file) and every change is written 3 s later; off = only Ctrl+S / Save writes. Turning it on for a file that is not
	// linked yet asks where to keep it.
	function autoPaint() {
		var b = $("xl-autosave"); if (!b) return;
		var on = !!(cloud && file && wb && cloud.linked(file) && cloud.auto());
		b.setAttribute("aria-checked", String(on)); b.hidden = !wb;
		b.title = on ? "AutoSave is on: changes are saved to " + (cloud.link(file) || {}).name + " by themselves. Click to turn it off." : cloud && file && cloud.linked(file) ? "AutoSave is off: press " + kT("Ctrl+S (Cmd+S)") + " or Save to write changes to " + (cloud.link(file) || {}).name + ". Click to turn it on." : "AutoSave: pick a file (OneDrive, Dropbox, iCloud folder...) and every change is saved there by itself, like Excel.";
	}
	$("xl-autosave").onclick = function () {
		if (!wb || !cloud) return;
		if (cloud.linked(file)) { var on = cloud.auto(!(cloud.auto())); autoPaint(); toast(on ? "AutoSave is on." : "AutoSave is off: Ctrl+S (Cmd+S) saves."); return; }
		cloud.auto(true);
		if (window.showSaveFilePicker) linkToFile(); else cloud.open();
	};
	function renderName() {
		pwPaint();
		autoPaint();
		var n = $("xl-fname");
		if (!file) { n.textContent = "No file open"; document.title = "MES Spreadsheet Viewer"; tabsPaintSoon(); return; }
		n.innerHTML = esc(file.name) + (file.dirty ? ' <span class="xl-dot" title="Edited">&bull;</span>' : "");
		n.title = file.name + (file.size ? " (" + X.fmtBytes(file.size) + ")" : "");
		document.title = (file.dirty ? "• " : "") + file.name + " - MES Spreadsheet Viewer";
		tabsPaintSoon();
	}
	window.addEventListener("beforeunload", function (e) {
		flushAutosave(); sessionSave();
		var risky = tabs.some(function (t) { var f = t === cur ? file : t.file; return f && f.dirty && !f.autosaved && !f.saved; });
		if (!window.__mesCloudLeaving && risky) { e.preventDefault(); e.returnValue = ""; }
	});

	/* ---------- recent files + autosave (IndexedDB, this device only) ---------- */
	var idb = null;
	function db() {
		if (idb) return idb;
		idb = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var r = indexedDB.open("mes-excel", 1);
			r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "key" }); };
			r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
		});
		idb.catch(function () { idb = null; });
		return idb;
	}
	function store(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction("files", mode), st = tx.objectStore("files"), out = fn(st); tx.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; tx.onerror = function () { rej(tx.error); }; }); }); }
	function recentList() { return store("readonly", function (st) { return st.getAll(); }).then(function (a) { return (a || []).sort(function (x, y) { return y.time - x.time; }); }).catch(function () { return []; }); }
	function recentPut(rec) {
		if (!S.remember) return Promise.resolve();
		return store("readwrite", function (st) { st.put(rec); }).then(function () {
			return recentList().then(function (all) {          // keep the 10 newest and at most ~120 MB
				var total = 0, drop = [], seen = {};
				var open = openTabKeys();
				all.forEach(function (r, i) {
					if (open[r.key]) { total += (r.bytes ? r.bytes.byteLength : 0) + (r.draft ? r.draft.byteLength : 0); return; }
					var id = r.name + "|" + r.size;
					if (seen[id] && !r.draft) { drop.push(r.key); return; } seen[id] = 1;
					total += (r.bytes ? r.bytes.byteLength : 0) + (r.draft ? r.draft.byteLength : 0); if (i >= 10 || total > 120e6) drop.push(r.key);
				});
				if (drop.length) return store("readwrite", function (st) { drop.forEach(function (k) { st.delete(k); }); });
			});
		}).catch(function () { /* storage full or blocked: not important */ });
	}
	function recentUpdate(key, fn, create) {
		return store("readwrite", function (st) { var g = st.get(key); g.onsuccess = function () { var r = g.result || (create ? create() : null); if (r) { fn(r); st.put(r); } }; }).catch(function () { });
	}
	function recentDel(key) { return store("readwrite", function (st) { if (key) st.delete(key); else st.clear(); }).catch(function () { }); }
	var asT = 0;
	function autosave() {
		if (!file) return;
		file.autosaved = false; file.asGen = (file.asGen || 0) + 1;
		if (cloud) cloud.changed(file);
		tabsPaintSoon();
		clearTimeout(asT);
		if (!S.remember) return;
		asT = setTimeout(doAutosave, 2500);
	}
	/* ---------- edit log: typed / pasted cells are written to localStorage at once (mes-excel:j:<file key>), because the autosave
	   waits 2.5 s and then works in the background, so a refresh soon after an edit lost it. Reopening the tab replays the log on
	   top of the autosaved draft; a finished autosave or save removes what it already holds. Rows / columns changes save at once. */
	var jReplaying = false;
	function jKey(f) { return "mes-excel:j:" + f.key; }
	function jGet(f) { try { return JSON.parse(localStorage.getItem(jKey(f)) || "null"); } catch (e) { return null; } }
	function jPut(f, j) { if (f && (f.locked || f.pw) && j) return; try { if (j && j.ops.length) localStorage.setItem(jKey(f), JSON.stringify(j)); else localStorage.removeItem(jKey(f)); } catch (e) { /* storage full: the autosave still runs */ } }
	function jLen(f) { var j = f && jGet(f); return j ? j.ops.length : 0; }
	function jAdd(sheet, list, which) {
		if (!file || !S.remember || list.length > 5000) return;
		var j = jGet(file) || { ops: [] };
		list.forEach(function (x) { j.ops.push([sheet, x.r, x.c, x[which] || null]); });
		if (j.ops.length > 20000) { j.ops = []; flushAutosave(); }
		jPut(file, j);
	}
	function jDrop(f, n) { var j = jGet(f); if (!j) return; j.ops.splice(0, n); jPut(f, j); }
	function jStruct() { if (file) { jPut(file, null); autosave(); flushAutosave(); } }
	function jReplay() {
		var j = file && jGet(file); if (!j || !j.ops.length || !wb) return;
		var by = {};
		j.ops.forEach(function (o) { var s2 = wb.SheetNames.indexOf(o[0]); if (s2 < 0) return; (by[s2] || (by[s2] = [])).push({ r: o[1], c: o[2], a: o[3] || undefined }); });
		jReplaying = true;
		try { Object.keys(by).forEach(function (k) { writeCells(+k, by[k], "a"); }); } catch (e) { /* ignore */ }
		jReplaying = false;
		cssCache = {}; file.dirty = true; file.saved = false; afterChange(true);
		toast("Brought back " + nf(j.ops.length) + " recent edit" + (j.ops.length > 1 ? "s" : "") + " that were not saved yet.");
	}
	function flushAutosave() { if (asT) { clearTimeout(asT); doAutosave(); } }
	function doAutosave() {
			asT = 0;
			if (!wb || !window.XLSX || !S.remember || file.locked || file.pw) return;
			var cellsN = 0; wb.SheetNames.forEach(function (n) { var d = wb.Sheets[n]["!data"] || []; cellsN += d.length * 12; });
			if (cellsN > 3e6) { file.autosaveSkipped = true; return; }
			var f = file, gen = f.asGen, jn = jLen(f);
			xlsxBytes("xlsx").then(function (res) {
			var bytes = res.bytes, buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
			recentUpdate(f.key, function (r) { r.draft = buf; r.draftLost = res.lost && res.lost.length && !f.lossyOk ? res.lost : f.draftLost || null; r.draftTime = Date.now(); r.time = Date.now(); r.name = f.name; }, function () { return { key: f.key, name: f.name, size: f.size || buf.byteLength, time: Date.now(), bytes: null }; }).then(function () { jDrop(f, jn); if (f.asGen === gen) { f.autosaved = true; sessionSoon(); } });
			}).catch(function () { /* autosave is best effort */ });
	}
	function recentItems() {
		var R = window.MESXLRecent; if (R) return R.list();
		return S.remember ? recentList().then(function (all) { return all.map(function (r) { return { k: r.key, n: r.name, s: (r.size ? X.fmtBytes(r.size) + " \u00b7 " : "") + new Date(r.time).toLocaleString() + (r.draft ? " \u00b7 has unsaved edits" : "") }; }); }) : Promise.resolve([]);
	}
	function recentHtml(all) { return all.map(function (r) { return '<div class="xl-ritem"><button type="button" class="xl-ropen" data-k="' + esc(r.k) + '" title="' + esc(r.n) + '"><b>' + esc(r.n) + "</b><small>" + esc(r.s) + '</small></button><button type="button" class="xl-link" data-del="' + esc(r.k) + '" aria-label="Forget ' + esc(r.n) + '">Forget</button></div>'; }).join(""); }
	function showRecent() {
		$("xl-remember").checked = !!S.remember;
		return recentItems().then(function (all) { $("xl-recent").hidden = !all.length; $("xl-rlist").innerHTML = recentHtml(all); var q = $("xl-rfind"); q.hidden = all.length < 10; if (q.hidden) q.value = ""; rfind(); return all; });
	}
	function rfind() { var w = $("xl-rfind").value.trim().toLowerCase(); [].forEach.call($("xl-rlist").querySelectorAll(".xl-ritem"), function (d) { d.hidden = d.textContent.toLowerCase().indexOf(w) < 0; }); }
	$("xl-rfind").oninput = rfind;
	function recentClick(e) {
		var o = e.target.closest("[data-k]"), d = e.target.closest("[data-del]"), R = window.MESXLRecent, inMenu = !!e.target.closest("#xl-recmenu");
		if (d) { e.stopPropagation(); (R ? R.forget(d.getAttribute("data-del")) : recentDel(d.getAttribute("data-del"))).then(showRecent).then(function () { if (inMenu) recentMenu(); }); return; }
		if (!o) return; closeMenus(); var k = o.getAttribute("data-k"); if (R) { R.open(k); return; }
		var ot = tabs.find(function (t) { return t.key === k; }); if (ot) { if (!cur) startOn = false; switchTab(ot); return; }
		recentList().then(function (all) {
			var r = all.find(function (x) { return x.key === k; }); if (!r) return;
			if (r.bytes) openBytes(new Uint8Array(r.bytes), r.name, { key: r.key, draft: r.draft, draftLost0: r.draftLost });
			else if (r.draft) openBytes(new Uint8Array(r.draft), /\.xlsx$/i.test(r.name) ? r.name : X.baseName(r.name) + ".xlsx", { key: r.key, fromDraft: true });
		});
	}
	$("xl-rlist").addEventListener("click", recentClick); $("xl-recmenu").addEventListener("click", recentClick);
	// the Recent button beside Open: the same list while a spreadsheet is open; a box to search it when it is long
	function recentMenu() {
		var m = $("xl-recmenu");
		return recentItems().then(function (all) {
			m.innerHTML = '<div class="xl-tfh">Recent files</div>' + (all.length > 9 ? '<input type="search" class="xl-in xl-ctxt" id="xl-recq" placeholder="Find a file" aria-label="Find a recent file">' : "") + '<div class="xl-reclist">' + recentHtml(all) + "</div>" + (all.length ? "" : '<p class="xl-ctip">' + (window.MESXLRecent || S.remember ? "Files you open show up here." : "Nothing is kept. Tick \u201cRemember files I open here\u201d on the start screen to see them here.") + "</p>");
			var q = $("xl-recq"); if (q) { q.oninput = function () { [].forEach.call(m.querySelectorAll(".xl-ritem"), function (d) { d.hidden = d.textContent.toLowerCase().indexOf(q.value.toLowerCase()) < 0; }); }; q.focus({ preventScroll: true }); }
		});
	}
	$("xl-recbtn").addEventListener("click", function (e) { e.stopPropagation(); var m = $("xl-recmenu"), open = m.hidden; closeMenus(); if (!open) return; recentMenu().then(function () { m.hidden = false; $("xl-recbtn").setAttribute("aria-expanded", "true"); menuPlace($("xl-recbtn"), m); }); });
	$("xl-recmenu").addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeMenus(); $("xl-recbtn").focus(); } });
	$("xl-rclear").onclick = function () { try { if (window.MESXLRecent) localStorage.removeItem(PLKEY); } catch (e) { /* blocked */ } var R = window.MESXLRecent; if (R) { R.forget(null).then(showRecent); return; } if (confirm("Forget all recent files and saved edits on this device?")) { try { localStorage.removeItem(PLKEY); } catch (e) { /* blocked */ } recentDel(null).then(showRecent); } };
	$("xl-remember").onchange = function () { S.remember = this.checked; save(); if (!S.remember) recentDel(null).then(showRecent); sessionSave(); };
	/* ---------- file tabs (several spreadsheets open at once) + bring them back after a refresh or a restart ----------
	   Each tab keeps its own workbook, sheet, selection, scroll, sort / filter views and undo. The list of tabs, the place in each
	   one and any ☁ / file link are kept in localStorage (mes-excel:session); the files themselves are the recent-files records in
	   IndexedDB (original bytes + the autosaved edits), so they come back after the computer was turned off. Tabs not looked at yet
	   after a restart are "lazy": they are read from IndexedDB when clicked. */
	var SKEY = "mes-excel:session", tabs = [], cur = null, sesT = 0, tpT = 0;
	/* the + after the tabs: the start screen (drop area, new, recent files) as a tab of its own. startOn = it is in the strip; it is the one on
	   screen when cur is null. A file opened from it takes its place; startFrom = the tab to go back to when it is closed. */
	var startOn = false, startFrom = null;
	function openTabKeys() { var o = {}; tabs.forEach(function (t) { o[t.key] = 1; }); return o; }
	function tabFile(t) { return t === cur ? file : t.file; }
	// the place in every sheet looked at (s: sheet name -> actual row, column, scroll), so a refresh brings each one back
	function livePos() {
		var ar = actualRow(sel.ar), sh = {}, cn = wb.SheetNames[si];
		Object.keys(views).forEach(function (k) {
			if (k.charAt(0) !== "@") return; var n = k.slice(1), v = views[k];
			if (n === cn || wb.SheetNames.indexOf(n) < 0 || !v || v.st == null) return;
			if (!(v.ar > 0 || v.ac > 0 || v.st > 0 || v.sl > 0)) return;
			sh[n] = { ar: Math.max(0, v.ar | 0), ac: v.ac | 0, st: Math.round(v.st || 0), sl: Math.round(v.sl || 0) };
		});
		return { si: si, ar: Math.max(0, ar == null ? 0 : ar), ac: sel.ac, st: scroll.scrollTop, sl: scroll.scrollLeft, s: sh };
	}
	// put the kept places of the other sheets back (never over a sheet looked at since the file opened)
	function seedSheetPos(p) {
		if (!p || !p.s) return;
		Object.keys(p.s).forEach(function (n) {
			var k = "@" + n, e = views[k], q = p.s[n];
			if (n === wb.SheetNames[si] || wb.SheetNames.indexOf(n) < 0 || (e && e.vis)) return;
			views[k] = { st: q.st || 0, sl: q.sl || 0, ar: q.ar | 0, ac: q.ac | 0 };
		});
	}
	function snap() {
		if (!cur || !wb || cur.lazy) return;
		cur.wb = wb; cur.file = file; cur.si = si; cur.calc = calc; cur.views = views; cur.stale = stale; cur.undo = undo; cur.redo = redo;
		cur.sel = Object.assign({}, sel); cur.st = scroll.scrollTop; cur.sl = scroll.scrollLeft; cur.pos = livePos();
	}
	// called at the start of load(): which tab the new workbook goes into (the globals still hold the old one here)
	function tabFor(f, opt) {
		var t = opt.tab || tabs.find(function (x) { return x.key === f.key; }) || null;
		if (cur && t === cur) return;
		if (!cur && !opt.tab) startOn = false;   // opened from the start tab
		if (cur && !t && !cur.lazy && file && file.kind === "new" && !file.dirty) t = cur;   // an untouched blank sheet is replaced
		else snap();
		if (!t) { t = { key: f.key }; tabs.splice(cur ? tabs.indexOf(cur) + 1 : tabs.length, 0, t); }
		cur = t;
	}
	// called at the end of load()
	function tabsAfterLoad(opt) {
		if (!cur) return;
		cur.key = file.key; cur.lazy = false; cur.name = file.name; cur.size = file.size; cur.wb = wb; cur.file = file;
		if (opt && opt.pos) { restorePos(opt.pos); if (file.kind !== "text") wb.__pos = opt.pos; }
		if (opt && opt.link) relink(file, opt.link);
		renderTabs(); sessionSoon(); lockPaint(false);
		if (cloud) cloud.refresh();   // the button and the Saved chip belong to this spreadsheet, not to the tab shown before
	}
	var restoring = false;
	function restorePos(p) {
		seedSheetPos(p);
		if (p.si > 0 && p.si < wb.SheetNames.length && p.si !== si) { restoring = true; try { showSheet(p.si); } finally { restoring = false; } seedSheetPos(p); }
		var dr = displayRow(p.ar); if (dr == null) dr = drNear(p.ar || 0); if (dr == null) dr = 0;
		sel = { ar: dr, ac: p.ac | 0, fr: dr, fc: p.ac | 0, mode: "" }; clampSel();
		scroll.scrollTop = p.st || 0; scroll.scrollLeft = p.sl || 0;
		showActive(); render(); drawObjects();
	}
	function applyTab(t) {
		if (editing) cancelEdit();
		verClose(); cur = t; wb = t.wb; file = t.file; si = t.si; calc = t.calc; views = t.views; stale = t.stale; undo = t.undo; redo = t.redo;
		clip = null; bookNamesCache = null; cssCache = {}; cfc = null; dver++; hits = []; hitSet = null; hitIx = -1; $("xl-qn").textContent = "";
		emptyEl.hidden = true; note("");
		$("xl-save-xlsm").hidden = !wb.vbaraw; $("xl-save-orig").hidden = !file.bytes;
		dims(); layout(); renderSheets(); renderName(); undoBtns();
		sel = Object.assign({}, t.sel); clampSel(); renderFilterBar();
		scroll.scrollTop = t.st || 0; scroll.scrollLeft = t.sl || 0;
		showActive(); render(); drawObjects(true); status();
		if ($("xl-q").value) runFind(true);
		if (cloud) { cloud.refresh(); if (file.dirty) cloud.changed(file); }
		scroll.focus({ preventScroll: true });
		renderTabs(); sessionSoon(); lockPaint();
	}
	// a cloud link can only save the workbook on screen, so a pending save goes out before switching
	function leaveCur() {
		if (editing && !commitEdit()) return null;
		flushAutosave();
		var f = file;
		return Promise.resolve(cloud && cloud.flush && f && cloud.auto() ? cloud.flush(f) : null).catch(function () { });
	}
	function switchTab(t) {
		if (!t || t === cur) return Promise.resolve();
		var go = leaveCur(); if (!go) return Promise.resolve();
		return go.then(function () { snap(); if (t.lazy) return openTab(t); applyTab(t); });
	}
	function openTab(t) {
		note("Opening " + esc(t.name || "file") + "…");
		return store("readonly", function (st) { return st.get(t.key); }).then(function (r) {
			if (!r || (!r.bytes && !r.draft)) { dropTab(t); note(esc(t.name || "This file") + " is no longer kept in this device. Open it again.", true); return; }
			var o = { key: t.key, tab: t, pos: t.pos, link: t.link, quiet: true };
			var p = r.draft
				? openBytes(new Uint8Array(r.draft), r.bytes ? r.name : (/\.xlsx$/i.test(r.name) ? r.name : X.baseName(r.name) + ".xlsx"), Object.assign(o, { fromDraft: true, draftLost: r.draftLost, orig: r.bytes ? new Uint8Array(r.bytes) : null }))
				: openBytes(new Uint8Array(r.bytes), r.name, o);
			return p.then(function () {
				if (!file || file.key !== t.key) return;
				if (r.bytes) file.size = r.size || r.bytes.byteLength;
				if (r.draft) { file.dirty = true; file.autosaved = true; renderName(); if (cloud) cloud.changed(file); }
				if (!file.locked) note(""); jReplay();
			});
		}).catch(function (e) { note("Could not reopen " + esc(t.name || "the file") + ": " + esc(e && e.message || e), true); });
	}
	function dropTab(t) { var i = tabs.indexOf(t); if (i >= 0) tabs.splice(i, 1); if (t === cur) cur = null; renderTabs(); sessionSave(); if (!cur && !tabs.length) showEmpty(); }
	function closeTab(t) {
		var f = tabFile(t);
		if (f && f.dirty && !f.autosaved && !f.saved && !confirm("“" + f.name + "” has changes that are not saved yet. Close it anyway?")) return;
		var go = t === cur ? leaveCur() : Promise.resolve();
		if (!go) return;
		return go.then(function () {
			var i = tabs.indexOf(t); if (i < 0) return;
			plKeep([{ f: f, p: t === cur && wb && !t.lazy ? livePos() : t.pos }]);
			tabs.splice(i, 1); t.wb = null; t.file = null;
			if (t === cur) {
				cur = null;
				var n = tabs[i] || tabs[i - 1];
				if (n) { if (n.lazy) openTab(n); else applyTab(n); } else showEmpty();
			}
			renderTabs(); sessionSave(); showRecent();
		});
	}
	function showEmpty() {
		if (editing) cancelEdit();
		wb = null; file = null; cur = null; calc = null; views = {}; stale = {}; undo = []; redo = []; undoBtns(); clip = null;
		emptyEl.hidden = false; $("xl-stabs").innerHTML = ""; cellsEl.innerHTML = ""; $("xl-objs").innerHTML = ""; $("xl-filterbar").hidden = true;
		fxin.value = ""; nameBox.value = ""; renderName(); status(); showRecent(); lockPaint(false);
		if (cloud) cloud.refresh();
	}
	/* ---------- lock a tab of a password file ----------
	   🔒 on the tab (or "Lock all" / Lock by itself after N minutes doing nothing): the tab's sheets, formula bar, tools and
	   any open dialog are hidden and it needs the file's password to show again. The workbook stays in this page's memory
	   (closing the tab or the device tab drops it; after a refresh the file asks for its password anyway), so unsaved
	   edits and undo are kept. Keys and pastes do nothing to a locked tab. */
	function canLock(t) { var f = tabFile(t); return !!(f && f.pw && f.keepPw); }
	function curLocked() { return !!(cur && cur.lk && wb); }
	function lockTab(t, quiet) {
		if (!t || !canLock(t) || t.lk) return;
		if (t === cur) { if (editing && !commitEdit()) cancelEdit(); flushAutosave(); clip = null; closeTf(); pvClose(); document.querySelectorAll("#xl .xl-pwbg, #xl .xl-menu:not([hidden])").forEach(function (el) { if (el.classList.contains("xl-pwbg")) el.remove(); else el.hidden = true; }); }
		t.lk = true; renderTabs(); lockPaint();
		if (!quiet) toast("Locked: it needs the password to show again");
	}
	function lockAll(auto) {
		var n = 0; tabs.forEach(function (t) { if (!t.lk && canLock(t)) { lockTab(t, true); n++; } });
		if (n && !auto) toast(n === 1 ? "1 password file locked" : n + " password files locked");
		else if (!n && !auto) toast("No open password file to lock");
	}
	function showStart() {
		if (!tabs.length || !cur) { if (tabs.length) startOn = true; renderTabs(); $("xl-e-open").focus({ preventScroll: true }); return Promise.resolve(); }
		var go = leaveCur(); if (!go) return Promise.resolve();
		return go.then(function () { snap(); startFrom = cur; startOn = true; closeMenus(); closeTf(); pvClose(); verClose(); note(""); showEmpty(); renderTabs(); sessionSoon(); emptyEl.scrollTop = 0; $("xl-e-open").focus({ preventScroll: true }); });
	}
	function closeStart() {
		startOn = false; var t = tabs.indexOf(startFrom) >= 0 ? startFrom : tabs[tabs.length - 1]; startFrom = null;
		if (cur || !t) { renderTabs(); return Promise.resolve(); }
		return switchTab(t);
	}
	function lockPaint(focus) {
		var on = curLocked(), ov = $("xl-lockov");
		$("xl").classList.toggle("xl-tablocked", on);
		if (!ov) return;
		ov.hidden = !on; if (!on) return;
		ov.querySelector(".xl-pwf").textContent = file ? file.name : "";
		var inp = ov.querySelector("#xl-lkin"); inp.value = ""; ov.querySelector(".xl-pwmsg").textContent = "";
		ov.querySelector("#xl-lkauto").value = String(S.autoLock || 0);
		if (focus !== false) setTimeout(function () { if (curLocked()) inp.focus(); }, 30);
	}
	(function () {
		var ov = document.createElement("div"); ov.className = "xl-lockov"; ov.id = "xl-lockov"; ov.hidden = true;
		ov.innerHTML = '<form class="xl-pw" autocomplete="off"><h3>&#128274;&#xFE0E; This tab is locked</h3><p class="xl-pwf"></p>' +
			'<label for="xl-lkin">Password of the file</label><div class="xl-pwrow"><input id="xl-lkin" type="password" autocomplete="off" spellcheck="false"><button type="button" class="xl-pweye" aria-pressed="false" title="Show the password">Show</button></div>' +
			'<p class="xl-pwmsg" aria-live="polite"></p>' +
			'<p class="xl-pwhelp">The other tabs still work. Your unsaved edits are kept. Closing the device tab, or a refresh, drops the unlocked copy: the file then asks for its password when it opens.</p>' +
			'<label for="xl-lkauto">Lock password files by themselves</label><div class="xl-pwrow"><select id="xl-lkauto" class="xl-in"><option value="0">Only when I click &#128275;&#xFE0E;</option><option value="2">after 2 minutes doing nothing</option><option value="5">after 5 minutes doing nothing</option><option value="15">after 15 minutes doing nothing</option><option value="30">after 30 minutes doing nothing</option><option value="60">after 1 hour doing nothing</option></select></div>' +
			'<div class="xl-pwbtns" style="margin-top:14px"><button type="submit" class="xl-btn xl-btn--primary">Unlock</button></div></form>';
		var app = $("xl-app"), top = app.querySelector(".xl-top"); (top ? top.parentNode : app).insertBefore(ov, top ? top.nextSibling : app.firstChild);
		var inp = ov.querySelector("#xl-lkin"), msg = ov.querySelector(".xl-pwmsg"), eye = ov.querySelector(".xl-pweye");
		eye.onclick = function () { var sh = inp.type === "password"; inp.type = sh ? "text" : "password"; eye.textContent = sh ? "Hide" : "Show"; eye.setAttribute("aria-pressed", String(sh)); inp.focus(); };
		ov.querySelector("#xl-lkauto").onchange = function () { S.autoLock = +this.value || 0; save(); };
		ov.querySelector("form").onsubmit = function (e) {
			e.preventDefault(); if (!curLocked()) return;
			if (inp.value !== file.pw) { msg.className = "xl-pwmsg is-err"; msg.textContent = inp.value ? "That is not the password of this file." : "Type the password first."; inp.select(); return; }
			cur.lk = false; inp.value = ""; inp.type = "password"; eye.textContent = "Show"; lockPaint(); renderTabs();
			render(); drawObjects(true); scroll.focus({ preventScroll: true });
		};
		// a locked tab takes no keys, pastes or drops of cells (the lock form and the file tabs still work)
		var guard = function (e) {
			if (!curLocked()) return;
			var t = e.target; if (t && t.closest && (t.closest("#xl-lockov") || t.closest("#xl-ftabs") || t.closest(".xl-pwbg"))) return;   // (.xl-pwbg: the password of another file being opened)
			if (e.type === "keydown" && e.altKey && (e.key === "PageUp" || e.key === "PageDown")) return;
			if (e.type === "keydown" && t && t.closest && !t.closest("#xl")) return;   // keys elsewhere on the page
			e.stopPropagation(); if (e.type !== "keydown" || e.key !== "Tab") e.preventDefault();
		};
		window.addEventListener("keydown", guard, true); window.addEventListener("paste", guard, true); window.addEventListener("cut", guard, true); window.addEventListener("copy", guard, true);
		// lock by itself after a while with nothing done on the page
		var last = Date.now(), bump = function () { last = Date.now(); };
		["pointerdown", "keydown", "wheel"].forEach(function (ev) { window.addEventListener(ev, bump, { capture: true, passive: true }); });
		setInterval(function () { var m = +S.autoLock || 0; if (m && Date.now() - last > m * 60000 && tabs.some(function (t) { return !t.lk && canLock(t); })) lockAll(true); }, 15000);
	})();
	function renderTabs() {
		var box = $("xl-ftabs"); if (!box) return; if (!tabs.length) startOn = false;
		box.hidden = !tabs.length; $("xl").classList.toggle("xl-hastabs", !!tabs.length);
		box.innerHTML = tabs.map(function (t, i) {
			var f = tabFile(t), name = f ? f.name : t.name || "Spreadsheet", dirty = f ? f.dirty : false, on = t === cur, ln = f && f.__mcl, pw = canLock(t), lk = !!t.lk;
			return '<div class="xl-ftab' + (on ? " is-on" : "") + (lk ? " is-lk" : "") + '" draggable="true" data-ti="' + i + '"><button type="button" role="tab" class="xl-ftab-b" aria-selected="' + on + '" data-ti="' + i + '" title="' + esc(name) + (lk ? " · locked: needs the password to show" : "") + (ln ? " · kept saved to " + esc(ln.name) : "") + '">' +
				(ln ? '<span class="xl-ftab-ln" aria-hidden="true" title="' + (ln.p === "file" ? "Kept in a file on this computer" : "Kept in the cloud") + '">' + (ln.p === "file" ? "&#128187;" : "&#9729;&#xFE0E;") + "</span>" : "") + '<span class="xl-ftab-n">' + esc(name) + "</span>" + (dirty ? '<span class="xl-dot" title="Edited">&bull;</span>' : "") +
				"</button>" + (pw ? '<button type="button" class="xl-ftab-lk" data-tl="' + i + '" aria-pressed="' + lk + '" aria-label="' + (lk ? "Unlock " : "Lock ") + esc(name) + '" title="' + (lk ? "Locked: click to unlock with the password" : "Lock this tab: it then needs the password to show again (right-click: lock all)") + '">' + (lk ? "&#128274;&#xFE0E;" : "&#128275;&#xFE0E;") + "</button>" : "") +
				'<button type="button" class="xl-ftab-x" data-tx="' + i + '" aria-label="Close ' + esc(name) + '" title="Close (middle-click also closes)">&times;</button></div>';
		}).join("") + (startOn ? '<div class="xl-ftab xl-ftab--start' + (cur ? "" : " is-on") + '"><button type="button" role="tab" class="xl-ftab-b" data-ts="1" aria-selected="' + !cur + '" title="Open or start a spreadsheet"><span class="xl-ftab-n">New tab</span></button><button type="button" class="xl-ftab-x" data-tsx="1" aria-label="Close this new tab" title="Close (middle-click also closes)">&times;</button></div>' : "") +
			'<button type="button" class="xl-ftab-add" data-tadd="1" title="New tab: recent files, a new spreadsheet or open one" aria-label="New tab: recent files, a new spreadsheet or open one">+</button>';
		var on = box.querySelector(".is-on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
	function tabsPaintSoon() { if (!tpT) tpT = requestAnimationFrame(function () { tpT = 0; renderTabs(); }); }
	(function () {
		var box = $("xl-ftabs"); if (!box) return;
		box.addEventListener("click", function (e) {
			var x = e.target.closest("[data-tx]"), a = e.target.closest("[data-tadd]"), b = e.target.closest("[data-ti]"), l = e.target.closest("[data-tl]");
			if (x) { closeTab(tabs[+x.getAttribute("data-tx")]); return; }
			if (l) { var tl = tabs[+l.getAttribute("data-tl")]; if (tl.lk) { if (tl !== cur) switchTab(tl); else lockPaint(true); } else lockTab(tl); return; }
			if (e.target.closest("[data-tsx]")) { closeStart(); return; }
			if (a || e.target.closest("[data-ts]")) { showStart(); return; }
			if (b) switchTab(tabs[+b.getAttribute("data-ti")]);
		});
		box.addEventListener("contextmenu", function (e) { if (!e.target.closest("[data-tl]")) return; e.preventDefault(); lockAll(); });
		box.addEventListener("auxclick", function (e) { if (e.button === 1 && e.target.closest(".xl-ftab--start")) { e.preventDefault(); closeStart(); return; } var b = e.target.closest("[data-ti]"); if (b && e.button === 1) { e.preventDefault(); closeTab(tabs[+b.getAttribute("data-ti")]); } });
		box.addEventListener("mousedown", function (e) { if (e.button === 1 && e.target.closest("[data-ti], .xl-ftab--start")) e.preventDefault(); });
		var from = -1;
		box.addEventListener("dragstart", function (e) { var t = e.target.closest(".xl-ftab"); if (!t) return; from = +t.getAttribute("data-ti"); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/x-mes-tab", String(from)); } catch (er) { /* ignore */ } });
		box.addEventListener("dragover", function (e) { if (from >= 0) { e.preventDefault(); e.stopPropagation(); } });
		box.addEventListener("drop", function (e) {
			if (from < 0) return; e.preventDefault(); e.stopPropagation();
			var t = e.target.closest(".xl-ftab"), to = t && t.hasAttribute("data-ti") ? +t.getAttribute("data-ti") : tabs.length - 1;
			if (to !== from) { var m = tabs.splice(from, 1)[0]; tabs.splice(to, 0, m); renderTabs(); sessionSave(); }
			from = -1;
		});
		box.addEventListener("dragend", function () { from = -1; });
	})();
	document.addEventListener("keydown", function (e) {
		if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== "PageUp" && e.key !== "PageDown") || tabs.length < (cur ? 2 : 1)) return;
		e.preventDefault(); var i = cur ? tabs.indexOf(cur) : e.key === "PageDown" ? -1 : tabs.length; switchTab(tabs[(i + (e.key === "PageDown" ? 1 : tabs.length - 1)) % tabs.length]);
	});
	function linkOut(l) { return l ? { p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir } : null; }
	function sessionSoon() { clearTimeout(sesT); sesT = setTimeout(sessionSave, 700); }
	function sessionSave() {
		clearTimeout(sesT);
		try {
			if (!S.remember || !tabs.length) { localStorage.removeItem(SKEY); return; }
			var out = [], a = 0;
			tabs.forEach(function (t) {
				var live = t === cur && wb && !t.lazy, f = tabFile(t);
				if (f && f.kind === "new" && !f.dirty && !f.autosaved) return;   // an untouched blank sheet: nothing to bring back
				if (t === cur || !cur && t === startFrom) a = out.length;
				out.push({ k: t.key, n: f ? f.name : t.name, z: f ? f.size : t.size, p: live ? livePos() : t.pos || null, l: linkOut(f ? f.__mcl : t.link) });
			});
			plKeep(tabs.map(function (t) { return { f: tabFile(t), p: t === cur && wb && !t.lazy ? livePos() : t.pos }; }));
			if (out.length) localStorage.setItem(SKEY, JSON.stringify({ a: a, t: out })); else localStorage.removeItem(SKEY);
		} catch (e) { /* storage full or blocked */ }
	}
	scroll.addEventListener("scroll", function () { if (wb) sessionSoon(); }, { passive: true });
	app.addEventListener("pointerup", function () { if (wb) sessionSoon(); });
	app.addEventListener("keyup", function () { if (wb) sessionSoon(); });
	document.addEventListener("visibilitychange", function () { if (document.hidden) { flushAutosave(); sessionSave(); } });
	window.addEventListener("pagehide", function () { flushAutosave(); sessionSave(); });
	function restoreSession(thenNew) {
		var ss = null; try { ss = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) { /* ignore */ }
		if (!S.remember || !ss || !ss.t || !ss.t.length) { if (thenNew) newBook(); return; }
		recentList().then(function (all) {
			var have = {}; all.forEach(function (r) { have[r.key] = 1; });
			ss.t.forEach(function (x) { if (x && have[x.k] && !tabs.some(function (t) { return t.key === x.k; })) tabs.push({ key: x.k, lazy: true, name: x.n, size: x.z, pos: x.p, link: x.l }); });
			renderTabs();
			if (thenNew) { newBook(); return; }
			var want = ss.t[ss.a | 0], t = want && tabs.find(function (y) { return y.key === want.k; }) || tabs[0];
			if (t) openTab(t);
		});
	}

	/* ---------- keep the workbook saved to a file on this computer (any folder: OneDrive / Dropbox / iCloud folders sync it) ----------
	   The link is the same one the ☁ Cloud button makes ("this computer"), so the chip, auto-save 3 s after changes, the
	   "changed on another computer" check and Ctrl+S all come from cloud-files.js. The file handle is kept in IndexedDB
	   (mes-cloud / h), so the link survives a restart; the device then asks once before writing again ("⚠ Allow saving"). */
	function cloudDb() {
		return new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var q = indexedDB.open("mes-cloud", 1);
			q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
			q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
		});
	}
	function cloudHandle(id) { return cloudDb().then(function (d) { return new Promise(function (res) { var r = d.transaction("h").objectStore("h").get(id); r.onsuccess = function () { res(r.result || null); }; r.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
	function rememberHandle(h) {
		var id = h.__mclId || ("h" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); h.__mclId = id;
		return cloudDb().then(function (d) { return new Promise(function (res) { var tx = d.transaction("h", "readwrite"); tx.objectStore("h").put(h, id); tx.oncomplete = function () { res(id); }; tx.onerror = function () { res(id); }; }); }).catch(function () { return id; });
	}
	function relink(f, k) {
		if (!k || !k.p || !cloud || f.__mcl) return;
		var put = function (ref) { if (f.__mcl) return; f.__mcl = { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir }; cloud.refresh(); renderTabs(); if (f === file) { if (f.dirty) cloud.changed(f); else if (cloud.check) cloud.check(f); } };
		if (k.p !== "file") return put(k.ref);
		if (k.hid) cloudHandle(k.hid).then(function (h) { if (h) { h.__mclId = k.hid; put(h); } });
	}
	// pivot tables are written back now (pivot.js); only a pivot whose data is gone could be lost, and saving says so first
	function hasPivots() { return false; }
	function lossyAsk(f, lost, retry) {
		if (f !== file) return;
		note("Not saved to " + esc(f.__mcl ? f.__mcl.name : "the file") + " yet: it would drop " + esc(lost.join(", ")) + ", because columns were added to or removed from an Excel table. Your edits are safe in this device. " +
			'<button type="button" class="xl-link" id="xl-lossyok">Save anyway</button> <button type="button" class="xl-link" id="xl-lossycp">Save a copy instead</button>', true);
		$("xl-lossyok").onclick = function () { note(""); f.lossyOk = true; if (retry) retry(); else if (cloud) cloud.save(f); };
		$("xl-lossycp").onclick = function () { note(""); if (f === file) saveAs(wb.vbaraw ? "xlsm" : "xlsx"); };
	}
	function linkToFile() {
		if (!wb) return;
		if (editing && !commitEdit()) return;
		if (!window.showSaveFilePicker) {
			note("This device can't keep a file on your computer up to date" + (navigator.brave ? " until you turn on <b>brave://flags/#file-system-access-api</b> and restart Brave" : " (Chrome, Edge and Opera on a computer can)") + ". You can still use <b>☁ Cloud</b> for Dropbox, OneDrive or Google Drive, or <b>Save ▾</b> to download a copy. Your edits are kept in this device either way.", true);
			return;
		}
		var f = file, name = cloudWriteName(f.name), piv = hasPivots(f.bytes), ext = ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "xlsx").toLowerCase();
		if (piv) name = X.baseName(name) + " (edited)." + ext;
		var MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12", ods: "application/vnd.oasis.opendocument.spreadsheet", csv: "text/csv", tsv: "text/tab-separated-values" };
		var types = [{ description: "Spreadsheet", accept: {} }]; types[0].accept[MIME[ext] || MIME.xlsx] = ["." + ext];
		// the bytes are made BEFORE the Save window: Chrome empties an existing file as soon as it is picked there (MESCloud.saveNewFile)
		var gen = 0;
		return window.MESCloud.saveNewFile({ opts: { suggestedName: name, types: types }, make: function (n) { if (f !== file) throw new Error("Switch back to that spreadsheet and try again."); gen = f.asGen || 0; return cloudBytes(f, n); } }).then(function (w) {
			var h = w.h;
			return Promise.resolve(w.f).then(function (g) {
				return rememberHandle(h).then(function (id) {
					f.__mcl = { p: "file", ref: h, name: h.name, ver: g.lastModified + ":" + g.size, at: Date.now(), hid: id };
					f.name = h.name; f.dirty = (f.asGen || 0) !== gen; f.saved = !f.dirty; renderName(); if (f.dirty && cloud) cloud.changed(f);
					keepSaved(f);
					if (cloud) cloud.refresh(); sessionSave();
					toast("Saved to " + h.name + "." + (cloud && !cloud.auto() ? "" : " From now on your changes are saved there by themselves."));
					if (piv) note("This file had pivot tables, which MES can't keep, so it was saved under a new name. The original is untouched.");
				});
			});
		}).catch(function (e) {
			if (e && e.name === "AbortError") return;
			if (e && e.lost) return lossyAsk(f, e.lost, linkToFile);
			note("Could not save: " + esc(e && e.message || e), true);
		});
	}


	/* ---------- menus ---------- */
	// in the one-line toolbar (and on low screens) a menu is placed by hand: the line scrolls sideways and would cut it off
	function menuPlace(btn, m) {
		var st = m.style; st.position = st.left = st.top = st.right = st.maxHeight = st.overflowY = ""; if (!$("xl-tools").classList.contains("is-1") && window.innerHeight > 560) return;
		var r = btn.getBoundingClientRect(), h = window.innerHeight; st.position = "fixed"; st.right = "auto"; st.overflowY = "auto"; st.zIndex = 2147483000; st.maxHeight = Math.max(150, h - 12) + "px"; var mh = Math.min(m.offsetHeight, h - 12);
		st.left = Math.max(6, Math.min(r.left, window.innerWidth - m.offsetWidth - 6)) + "px"; st.top = Math.max(6, Math.min(r.bottom + 4, h - mh - 6)) + "px";
	}
	function menu(btn, m) {
		btn.addEventListener("click", function (e) { e.stopPropagation(); var open = m.hidden; closeMenus(); if (open && wb) { m.hidden = false; btn.setAttribute("aria-expanded", "true"); menuPlace(btn, m); var f = m.querySelector("button:not([hidden])"); if (f) f.focus({ preventScroll: true }); } });
		m.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeMenus(); btn.focus(); } });
	}
	function closeMenus() { [["xl-bdbtn", "xl-bdmenu"], ["xl-editm", "xl-editmenu"], ["xl-rcbtn", "xl-rcmenu"], ["xl-insbtn", "xl-insmenu"], ["xl-save", "xl-savemenu"], ["xl-hdr", "xl-frzmenu"], ["xl-recbtn", "xl-recmenu"]].forEach(function (p) { $(p[1]).hidden = true; $(p[0]).setAttribute("aria-expanded", "false"); }); }
	document.addEventListener("click", function (e) { if (!e.target.closest(".xl-dd")) closeMenus(); });
	menu($("xl-editm"), $("xl-editmenu")); $("xl-editmenu").addEventListener("click", function (e) { var b = e.target.closest("[data-ca]"); if (!b) return; closeMenus(); cellAct(b.getAttribute("data-ca")); });
	menu($("xl-rcbtn"), $("xl-rcmenu")); menu($("xl-insbtn"), $("xl-insmenu")); menu($("xl-save"), $("xl-savemenu")); menu($("xl-hdr"), $("xl-frzmenu"));
	$("xl-rcmenu").addEventListener("click", function (e) { var b = e.target.closest("[data-rc]"); if (!b) return; closeMenus(); rowsCols(b.getAttribute("data-rc")); });
	$("xl-savemenu").addEventListener("click", function (e) { var b = e.target.closest("[data-save]"); if (!b) return; closeMenus(); var sv = b.getAttribute("data-save"); if (sv === "hist") verOpen(); else if (sv === "link") linkToFile(); else if (sv === "pw") pwDialog(); else saveAs(sv); });
	$("xl-undo").onclick = function () { doUndo(false); };
	$("xl-redo").onclick = function () { doUndo(true); };

	/* ---------- save ---------- */
	/* This sheet as a .csv / .tsv file. A file that came as text keeps its own separator, line ends and byte-order mark, and every cell that was
	   not changed keeps the exact text it had (007, 1.50, 2026-06-15 ...): opening and saving must not rewrite somebody's data. */
	function sheetText(kind) {
		var d = data(), T = wb.__txt || null, delim = kind === "tsv" ? "\t" : T && T.delim !== "\t" ? T.delim : ",", dec = delim === ";", out = [];
		for (var r = 0; r < nRows; r++) {
			var row = d[r] || [], o = [], w = nCols;
			if (row.tw != null) { w = row.length; while (w > 0 && !(row[w - 1] && row[w - 1].t !== "z")) w--; w = Math.max(w, Math.min(row.tw, nCols)); }
			for (var c = 0; c < w; c++) {
				var cl = row[c], x = cl && cl.raw;
				if (x && !cl.f && cl.v === x.v && (cl.z || "") === x.z) o.push(x.x);
				else { var t = disp(cl); o.push(dec && cl && cl.t === "n" && /^-?\d+\.\d+$/.test(t) ? t.replace(".", ",") : t); }
			}
			out.push(o);
		}
		var txt = X.toDelimited(out, delim, T ? T.eol : "\r\n") + (T && T.end && out.length ? T.eol : "");
		return (T && !T.bom && (T.utf8 || !/[^\x00-\x7f]/.test(txt)) ? "" : "\ufeff") + txt;
	}
	function saveAs(kind) {
		if (!wb) return;
		if (editing && !commitEdit()) return;
		var b = X.baseName(file.name);
		try {
			if (kind === "orig") { var ob = file.locked || file.bytes; if (ob) download(new Blob([ob]), file.name); return; }
			if (kind === "csv" || kind === "tsv") {
				var txt = sheetText(kind);
				download(new Blob([txt], { type: kind === "csv" ? "text/csv;charset=utf-8" : "text/tab-separated-values;charset=utf-8" }), b + (wb.SheetNames.length > 1 ? " - " + wb.SheetNames[si] : "") + "." + kind);
				return;
			}
			var bt = kind === "xlsm" ? "xlsm" : kind === "ods" ? "ods" : "xlsx";
			var mime = bt === "ods" ? "application/vnd.oasis.opendocument.spreadsheet" : bt === "xlsm" ? "application/vnd.ms-excel.sheet.macroEnabled.12" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
			var f = file;
			(bt === "ods" ? Promise.resolve({ bytes: writeOds() }) : xlsxBytes(bt).then(function (res) {
				return lockOut(f, res.bytes).then(function (b) { res.pw = b !== res.bytes; res.bytes = b; return res; });
			})).then(function (res) {
				download(new Blob([res.bytes], { type: mime }), b + "." + bt);
				window.MESAPP.saved = function () { if (f === file) { file.saved = true; file.dirty = false; renderName(); } };
				if (bt !== "ods") verSaved(f, res.bytes, "download");
				var lost = res.lost && res.lost.length ? " Not kept, because columns of an Excel table were changed: " + res.lost.join(", ") + ". (Save the Original file to keep them as they were.)" : "";
				if (lost) note(esc(lost.trim()));
				if (res.pw || f.locked || (f.pw && bt === "ods")) toast(b + "." + bt + (res.pw ? " (locked with its password)" : f.locked || (f.pw && bt === "ods") ? " (without a password)" : ""));
			}).catch(function (err) { note("Could not save: " + esc(err && err.message || err), true); });
		} catch (err) { note("Could not save: " + esc(err.message || err), true); }
	}
	/* ---------- ☁ Cloud: open from / keep saved to OneDrive, Dropbox, Google Drive or a synced folder (/main_js/cloud-files.js) ---------- */
	var WRITABLE = { xlsx: 1, xlsm: 1, ods: 1, csv: 1, tsv: 1 };
	function cloudWriteName(n) { var e = (/\.([a-z0-9]+)$/i.exec(n || "") || [])[1]; e = e ? e.toLowerCase() : ""; if (e === "xlsm" && !(wb && wb.vbaraw)) return X.baseName(n) + ".xlsx"; return WRITABLE[e] ? n : X.baseName(n || "Untitled") + ".xlsx"; }
	// what was just written to the linked file becomes the copy kept in this device, so a refresh reopens the saved version
	// (it used to reopen the bytes first opened, losing everything saved since); the edit log up to now is no longer needed
	function keepSaved(f) {
		var b = f.__lastSaved, lk = f.__lastLocked, n = jLen(f), kb = lk || b; if (kb) verSaved(f, kb, "save"); f.__lastSaved = null; f.__lastLocked = null;
		// a file saved with its password is kept here locked (the device never stores the unlocked copy)
		recentUpdate(f.key, function (r) { delete r.draft; delete r.draftTime; r.name = f.name; if (kb) { r.bytes = kb.buffer.slice(kb.byteOffset, kb.byteOffset + kb.byteLength); r.size = kb.byteLength; } }).then(function () { jDrop(f, n); });
		if (b) { f.bytes = b; f.size = b.byteLength; f.locked = lk || null; }
	}
	function cloudBytes(f, name) {
		var e0 = ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "xlsx").toLowerCase();
		return cloudBytes0(f, name).then(function (b) {
			var x = e0 === "xlsx" || e0 === "xlsm";
			f.__lastSaved = x && b ? (b instanceof Uint8Array ? b : new Uint8Array(b)) : null; f.__lastLocked = null;
			if (!x || !b) return b;
			return lockOut(f, f.__lastSaved).then(function (enc) { if (enc !== f.__lastSaved) f.__lastLocked = enc; return enc; });
		});
	}
	function cloudBytes0(f, name) {
		var e = ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "xlsx").toLowerCase();
		if (e === "csv" || e === "tsv") {
			if (wb.SheetNames.length > 1 && f.__mclCsvNote !== 1) { f.__mclCsvNote = 1; toast("A ." + e + " file holds one sheet: saving the sheet on screen"); }
			return Promise.resolve(new TextEncoder().encode(sheetText(e)));
		}
		if (e === "ods") return Promise.resolve(new Uint8Array(writeOds()));
		return xlsxBytes(e === "xlsm" ? "xlsm" : "xlsx").then(function (res) {
			// a book brought back from this device's own copy may already miss something: that is asked about too, never saved quietly
			if (f.draftLost && !f.lossyOk) res.lost = f.draftLost.concat(res.lost || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
			if (res.lost && res.lost.length && !f.lossyOk) { lossyAsk(f, res.lost); var er = new Error("Not saved: it would drop " + res.lost.join(", ") + "."); er.code = "other"; er.lost = res.lost; throw er; }
			if (res.fp != null) f.__fp = res.fp;
			return res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes); });
	}
	var cloud = window.MESCloud ? window.MESCloud.attach({ keyText: kT,
		app: "excel", folder: "MES Apps/Excel", extra: function () { return wb ? '<p><button type="button" class="mcl-b" data-a="x" data-x="hist">&#128339; Version history</button> earlier saved versions, kept in this device</p>' : ""; }, onExtra: function (a) { if (a === "hist") { var q = document.querySelector("#mcl-dlg [data-a=close]"); if (q) q.click(); verOpen(); } }, what: "spreadsheet", defExt: "xlsx", btnClass: "xl-btn", before: $("xl-fname"), replaces: true, toast: toast, autoSwitch: false,
		exts: [".xlsx", ".xlsm", ".xls", ".xlsb", ".ods", ".csv", ".tsv"],
		accept: [{ description: "Spreadsheet", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"], "application/vnd.ms-excel.sheet.macroEnabled.12": [".xlsm"], "application/vnd.ms-excel": [".xls"], "application/vnd.oasis.opendocument.spreadsheet": [".ods"], "text/csv": [".csv"], "text/tab-separated-values": [".tsv"] } }],
		doc: function () { return wb ? file : null; },
		name: function (f) { return f.name; },
		writeName: cloudWriteName,
		bytes: function (f, name) { if (f !== file) return Promise.reject(new Error("That spreadsheet is no longer open.")); return cloudBytes(f, name); },
		autoNewer: true,
		open: function (u8, name, replace) {
			if (editing) cancelEdit();
			if (replace && replace === file) return replaceCur(u8, name);
			var was = file; return openBytes(u8, name, {}).then(function () { return wb && file && file !== was ? file : null; });
		},
		dirty: function (f) { return !!f.dirty; },
		saved: function (f, name) { if (name && name !== f.name) f.name = name; f.dirty = false; f.saved = true; renderName(); sessionSoon(); keepSaved(f); }
	}) : null;
	// .xlsx bytes: SheetJS writes the cells, then ooxml.js grafts back the original styles, theme, freeze panes, tables, charts,
	// pictures and conditional formatting (only the last four need the rows / columns / sheets to be unchanged since opening)
	function graftInfo(plan) {
		var colCh = file && file.colSheets || {}, moved = !!(wb.__ops && wb.__ops.length) || !!(file && file.structN > 0);
		var pkg = pkgOf(), info = { sheets: [], extraXfs: [], structOk: !!pkg && !moved, rowsOk: !!pkg, tableHeaders: {}, tableRefs: {}, active: si }, lost = {};
		// charts, pictures and drawings are always written: moved with their rows / columns, their references rewritten (wb.__ops).
		// Only a table whose own columns were inserted / deleted here cannot be written back as an Excel table: saving asks first.
		var sheetRowsOk = function (n) { return !!pkg && !colCh[n]; };
		if (wb.__ops && wb.__ops.length) {
			info.fixRef = function (f) { return X.chartRef(f, wb.__ops); };
			info.chartVals = function (f, num) { var a = O.parseRefs(f); return a.length && a.every(function (q) { return wb.Sheets[q.sheet]; }) ? readRef({ f: f }, num, false) : null; };
			info.patchDrawing = X.patchDrawing;
			var rens = wb.__ops.filter(function (o) { return o.t === "ren"; }); if (rens.length) info.fixFormula = function (f) { return X.chartRef(f, rens); };
		}
		// a book with no styles.xml of its own (new, CSV...) that has cells formatted here gets a plain one to add the formats to
		var baseRaw = pkg ? pkg.styles.raw : (anyMl() ? BASE_STYLES : null); if (!pkg && baseRaw) info.baseStyles = baseRaw;
		var raws = baseRaw ? O.rawXfs(baseRaw) : [], next = raws.length, nextFmt = baseRaw ? O.maxFmtId(baseRaw) + 1 : 164, made = {}, fmtIds = {};
		if (baseRaw) { if (pkg) for (var id in pkg.styles.fmts) fmtIds[pkg.styles.fmts[id]] = +id; for (var bi in O.BUILTIN_FMT) if (!(O.BUILTIN_FMT[bi] in fmtIds)) fmtIds[O.BUILTIN_FMT[bi]] = +bi; }
		var more = { fonts: [], fills: [], borders: [] }, nAt = { font: O.countOf(baseRaw, "font"), fill: O.countOf(baseRaw, "fill"), border: O.countOf(baseRaw, "border") }, partIds = {};
		var partId = function (kind, x) { var k = kind + x; if (partIds[k] == null) { more[kind + "s"].push(x); partIds[k] = nAt[kind]++; } return partIds[k]; };
		info.moreStyles = more;
		var xfFor = function (xs, z, ml) {
			var key = xs + "|" + (z || "") + "|" + (ml ? JSON.stringify(ml) : ""); if (made[key] != null) return made[key];
			var src = raws[xs] || raws[0] || '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', fid = 0, nw = false;
			var m = /^<xf\b([^>]*?)\s*(\/?)>([\s\S]*?)(?:<\/xf>)?$/.exec(src) || ["", ' numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"', "/", ""], at = m[1], kids = m[2] ? "" : m[3];
			var setA = function (n, v) { at = at.replace(new RegExp("\\s" + n + '="[^"]*"'), "") + " " + n + '="' + v + '"'; };
			if (z) { fid = fmtIds[z]; if (fid == null) { fid = nextFmt++; fmtIds[z] = fid; nw = true; } setA("numFmtId", fid); setA("applyNumberFormat", 1); }
			if (ml) {
				var E = O.mergeLook(xfLook(xs) || {}, ml), bf = baseFont();
				if (FONT_KEYS.some(function (k) { return k in ml; })) { setA("fontId", partId("font", fontXml(E, bf))); setA("applyFont", 1); }
				if ("fill" in ml) { setA("fillId", E.fill && E.fill.c ? partId("fill", '<fill><patternFill patternType="solid"><fgColor rgb="FF' + E.fill.c + '"/><bgColor indexed="64"/></patternFill></fill>') : 0); setA("applyFill", 1); }
				if ("bd" in ml) { setA("borderId", partId("border", borderXml(E.bd || {}))); setA("applyBorder", 1); }
				if (ALIGN_KEYS.some(function (k) { return k in ml; })) {
					kids = kids.replace(/<alignment\b[^>]*\/>|<alignment\b[^>]*>[\s\S]*?<\/alignment>/, "");
					var al = (E.ha && E.ha !== "general" ? ' horizontal="' + E.ha + '"' : "") + (E.vaAlign && E.vaAlign !== "bottom" ? ' vertical="' + E.vaAlign + '"' : "") + (E.wrap ? ' wrapText="1"' : "") + (E.indent ? ' indent="' + E.indent + '"' : "") + (E.rot ? ' textRotation="' + E.rot + '"' : "");
					if (al) kids = "<alignment" + al + "/>" + kids;
					setA("applyAlignment", 1);
				}
			}
			info.extraXfs.push({ fmtId: fid, code: z, newFmt: nw, xml: "<xf" + at + (kids ? ">" + kids + "</xf>" : "/>") });
			return (made[key] = next++);
		};
		wb.SheetNames.forEach(function (n) {
			var w = wb.Sheets[n], sm = sx(w), cells = null, stubs = [], rowAttrs = null, d = w["!data"] || [];
			if (baseRaw) {
				cells = new Map();
				for (var r = 0; r < d.length; r++) {
					var row = d[r]; if (!row) continue;
					for (var c = 0; c < row.length; c++) {
						var cl = row[c]; if (!cl) continue;
						var xs = cl.xs != null ? cl.xs : 0, z = cl.z, want = xs, zc = z && z !== (cl.xz || "General") ? z : null;
						if (zc || cl.ml) want = xfFor(xs, zc, cl.ml);
						if (cl.t === "z" && want) stubs.push([r, c, want]);
						if (want) cells.set(r + ":" + c, want);   // empty cells too: SheetJS writes some as a bare <c r="K5"></c>, which then lost its number format, fill and bold
					}
				}
			}
			if (pkg) {
				if (sm && sm.tables) sm.tables.forEach(function (t) { if (!t.header) return; var row0 = d[t.g.s.r] || [], names = []; for (var c2 = t.g.s.c; c2 <= t.g.e.c; c2++) names.push(row0[c2] ? disp(row0[c2]) : null); info.tableHeaders[t.part] = names; });
				if (sm && sm.tables) sm.tables.forEach(function (t) { var af = { s: t.g.s, e: { r: t.g.e.r - (t.totals ? 1 : 0), c: t.g.e.c } }; info.tableRefs[t.part] = { ref: X.rangeA1(t.g), af: X.rangeA1(af), tot: t.totCh ? (t.totals ? totalsOf(t, d) : []) : null }; });
				var rOk = sheetRowsOk(n);
				if (sm && !rOk) { if (sm.tables && sm.tables.length) lost["table formats"] = 1; if (sm.cfRaw && sm.cfRaw.length) lost["conditional formatting"] = 1; }
			}
			var rm = w["!rows"]; if (rm) for (var hr = 0; hr < rm.length; hr++) if (rm[hr] && rm[hr].hidden) (rowAttrs || (rowAttrs = {}))[hr] = ' hidden="1"';
			var add = mineParts(w, info.sheets.length);
			if (sm && sm.drawingPart && add.some(function (a) { return a.tag === "drawing"; })) { add = add.filter(function (a) { return a.tag !== "drawing"; }); lost["new charts (this sheet already has a drawing)"] = 1; }
			var gv = w["!mesgrid"] != null ? Object.assign({}, sm && sm.view, { showGridLines: !!w["!mesgrid"] }) : null;
			if (w["!meszoom"]) gv = Object.assign({}, gv || sm && sm.view, { zoom: w["!meszoom"] });
			// cells whose text has several looks (one red word): kept as long as the text itself was not changed here
			var rich = null; for (var rr = 0; rr < d.length; rr++) if (d[rr]) for (var rc = 0; rc < d[rr].length; rc++) { var rl = d[rr][rc]; if (rl && rl.t === "s" && !rl.f && rl.r && /^\s*<r>/.test(rl.r) && !/<\/?(?!\/|r>|rPr|t[ >\/]|b|i|u|s[ >\/tz]|sz|color|rFont|family|scheme|charset|vertAlign|outline|shadow|condense|extend)/.test(rl.r)) (rich || (rich = {}))[X.a1(rr, rc)] = rl.r; }
			info.sheets.push({ name: n, shifts: sm ? X.sheetShifts(sm.name, wb.__ops) : [], structOk: !!pkg, rowsOk: pkg ? sheetRowsOk(n) : false, model: sm, view: gv, freeze: w["!mesfrz"] || (sm && sm.pane ? { r: sm.pane.r, c: sm.pane.c } : (!sm && !pkg && S.freeze ? { r: 1, c: 0 } : null)), cells: cells, stubs: stubs, rowAttrs: rowAttrs, add: add, rich: rich, place: placeOf(n), af: plan && plan.af[n], chartOnly: !!(sm && sm.chartXml) && !add.length && !d.some(function (row) { return row && row.some(function (c) { return c && c.t !== "z"; }); }) });   // a chart sheet stays one until something is typed on it
		});
		if (plan) info.tableFilters = plan.parts;
		info.fp = fileFp(si, info.sheets.map(function (s) { var q = O.placeKey(s.freeze, s.place).split(","); return q[0] === "" ? null : { tr: q[0], tc: q[1], ar: q[2], ac: q[3] }; }));
		if (PV && pvSaveInfo(info)) lost["pivot tables (their data was not found)"] = 1;
		info.chartFmt = []; wb.SheetNames.forEach(function (n) { var x2 = sx(wb.Sheets[n]); if (!x2) return; (x2 && x2.objects || []).forEach(function (o) { if (o.type === "chart" && o.fmt && o.target) info.chartFmt.push({ target: o.target, fmt: o.fmt }); }); });
		info.lost = Object.keys(lost);
		return info;
	}
	// SheetJS's writer fails on a missing row inside the data (left by inserting rows): fill the holes first
	// SheetJS's writer reads every row inside the sheet's range: a row with no entry (a range larger than the cells, e.g. a sheet
	// that only holds a chart or a pivot table) made it crash, so every row up to the end of the range gets an (empty) entry
	// the range also grows to cover every cell (a CSV book starts with "A1", and only the sheet on screen was kept up to date: the rest was not written)
	// the workbook's active tab is the sheet on screen (it is also the one marked selected: two different ones open as a "Group" in Excel)
	var BASE_STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2"/></styleSheet>';
	function anyMl() { return wb.SheetNames.some(function (n) { var d = wb.Sheets[n]["!data"] || []; for (var r = 0; r < d.length; r++) { var row = d[r]; if (row) for (var c = 0; c < row.length; c++) if (row[c] && row[c].ml) return true; } return false; }); }
	function fontXml(E, bf) {
		var u = E.u ? "<u/>" : "", s = "<font>" + (E.b ? "<b/>" : "") + (E.i ? "<i/>" : "") + (E.s ? "<strike/>" : "") + u + (E.va ? '<vertAlign val="' + E.va + '"/>' : "") + '<sz val="' + (E.sz || bf.sz) + '"/>';
		if (E.color) s += '<color rgb="FF' + String(E.color).toUpperCase() + '"/>';
		return s + '<name val="' + O.escX(E.font || bf.font) + '"/><family val="2"/></font>';
	}
	function borderXml(b) {
		var side = function (tag, e) { return e ? "<" + tag + ' style="' + (e.st || "thin") + '"><color rgb="FF' + String(e.c || "000000").toUpperCase() + '"/></' + tag + ">" : "<" + tag + "/>"; };
		return "<border>" + side("left", b.l) + side("right", b.r) + side("top", b.t) + side("bottom", b.b) + "<diagonal/></border>";
	}
	/* the filters as they are now, for the .xlsx: every table (and the sheet itself) gets the filters set here on its columns, or keeps
	   the ones of the file, and the rows they leave out are marked hidden, which is how Excel stores a filter. Only for the time of
	   writing: the hidden marks are put back afterwards (undo), so a filter cleared later brings its rows back.
	   -> {parts: {table part: {cols, rest, ref}}, af: {sheet name: {ref, cols, rest, raw}}, any, undo()}. plain: a format or browser that
	   cannot hold filters: rows of a filter changed here are written as showing */
	function savePlan(plain) {
		var out = { parts: {}, af: {}, any: false }, back = [];
		wb.SheetNames.forEach(function (n) {
			var w = wb.Sheets[n], x = w && sx(w), v = views[n] || {}, vf = v.filters || [], tov = v.tov || {}, d = w && w["!data"] || [], m = null;
			if (!w) return;
			var tables = (x && x.tables || []).concat(w["!mestables"] || [], x && x.af || []);
			tables.forEach(function (t) { t.afx = ""; });
			var flag = function (r, hid) { var o = (m || w["!rows"] || [])[r]; if (!!(o && o.hidden) === hid) return; if (!m) { var old = w["!rows"]; back.push(function () { if (old) w["!rows"] = old; else delete w["!rows"]; }); m = w["!rows"] = old ? old.slice() : []; } o = Object.assign({}, m[r] || {}); if (hid) o.hidden = true; else delete o.hidden; m[r] = o; };
			var hide = function (r1, r2, fs, keep) { for (var r = r1; r <= r2; r++) { var o = (m || w["!rows"] || [])[r]; flag(r, (keep && !!(o && o.hidden)) || !(rowNew(w, r) || passAll(d[r], fs))); } };
			var cols = function (g, r1, r2, fs) {
				var by = {}, res = {}; fs.forEach(function (f) { (by[f.c] || (by[f.c] = [])).push(f); });
				Object.keys(by).forEach(function (c) { if (c < g.s.c || c > g.e.c) return; var cells = []; for (var r = r1; r <= r2; r++) { var cl = d[r] ? d[r][c] : undefined; cells.push({ v: X.cellValue(cl), t: String(disp(cl)), d: !!(cl && cl.t !== "s" && X.isDateFmt(cl.z)) }); } res[c - g.s.c] = X.filterColXml(c - g.s.c, by[c], cells); });
				return res;
			};
			tables.forEach(function (t) {
				var r1 = t.g.s.r + (t.header ? 1 : 0), r2 = t.g.e.r - (t.totals ? 1 : 0), mine = vf.filter(function (f) { return f.t === t.name; }), off = !!tov[t.name], ff = X.tableFileFilters([t], tov).filters, ch = off || mine.length > 0, fs = ff.concat(mine);
				var ref = X.rangeA1({ s: t.g.s, e: { r: r2, c: t.g.e.c } });
				if (t.sheet) out.af[n] = { ref: ref, cols: {}, rest: !off, raw: t.raw };
				if (!ch && !(t.sheet && t.moved && ff.length)) { if (ff.length) hide(r1, r2, ff); return; }
				if (plain) { if (off) hide(r1, r2, []); return; }
				hide(r1, r2, fs, !off && !ff.length); out.any = true;
				var p = { ref: ref, cols: cols(t.g, r1, r2, fs), rest: !off && !ff.length };
				if (t.sheet) out.af[n] = Object.assign(p, { raw: t.raw }); else if (t.part) out.parts[t.part] = p; else t.afx = Object.keys(p.cols).sort(function (a, b) { return a - b; }).map(function (k) { return p.cols[k]; }).join("");
			});
			// filters on cells that are in no table: the sheet's own filter (it may not overlap a table, and a sheet has one)
			var free = vf.filter(function (f) { return !f.t; });
			if (free.length && !(x && x.af) && !plain) {
				var fz = frzOf(w).r | 0, h = fz ? fz - 1 : headRow(w), mc = 0, last = 0; d.forEach(function (row, r) { if (row) for (var c = row.length - 1; c >= 0; c--) if (row[c]) { mc = Math.max(mc, c); last = r; break; } });
				var c1 = Math.min.apply(null, free.map(function (f) { return f.c; })), c2 = Math.max.apply(null, free.map(function (f) { return f.c; })), clash = function (a, b) { return tables.some(function (t) { return t.g.s.c <= b && t.g.e.c >= a && t.g.e.r >= h && t.g.s.r <= last; }); };
				if (!clash(0, Math.max(mc, c2))) { c1 = 0; c2 = Math.max(mc, c2); }
				if (last > h && !clash(c1, c2)) { var g = { s: { r: h, c: c1 }, e: { r: last, c: c2 } }; hide(h + 1, last, free, true); out.af[n] = { ref: X.rangeA1(g), cols: cols(g, h + 1, last, free), raw: "" }; out.any = true; }
			}
			// the range of the sheet's filter follows its rows (SheetJS writes it, with the name Excel keeps for it)
			if (x && (out.af[n] || w["!autofilter"])) { var was = w["!autofilter"]; back.push(function () { if (was) w["!autofilter"] = was; else delete w["!autofilter"]; }); if (out.af[n]) w["!autofilter"] = { ref: out.af[n].ref }; else delete w["!autofilter"]; }
			else if (out.af[n]) { back.push(function () { delete w["!autofilter"]; }); w["!autofilter"] = { ref: out.af[n].ref }; }
		});
		out.undo = function () { back.reverse().forEach(function (f) { f(); }); };
		return out;
	}
	function writeOds() { prepWrite(); var p = savePlan(true); try { return window.XLSX.write(wb, { bookType: "ods", type: "array", compression: true }); } finally { p.undo(); } }
	function prepWrite() { if (!wb.Workbook) wb.Workbook = {}; var wv = Object.assign({}, (wb.Workbook.Views || [])[0] || {}); wv.activeTab = si; if (wv.firstSheet != null && wv.firstSheet > si) wv.firstSheet = si; wb.Workbook.Views = [wv].concat((wb.Workbook.Views || []).slice(1)); wb.SheetNames.forEach(function (n) { var w = wb.Sheets[n], d = w["!data"]; if (!d) return; if (!d.length) d.push([]); fitRef(w); var g = w["!ref"] ? X.parseRange(String(w["!ref"]).replace(/\$/g, "")) : null, end = Math.max(d.length, g ? Math.min(g.e.r + 1, 1048576) : 0); if (end - d.length > 2e5) end = d.length; for (var r = 0; r < end; r++) if (!d[r]) d[r] = []; }); }
	function fitRef(w) {
		var d = w["!data"] || [], mr = 0, mc = 0;
		for (var r = 0; r < d.length; r++) { var row = d[r]; if (!row) continue; for (var c = row.length - 1; c >= 0; c--) if (row[c]) { if (c + 1 > mc) mc = c + 1; mr = r + 1; break; } }
		if (!mr || !mc) return;
		var g = null; try { g = w["!ref"] ? X.parseRange(String(w["!ref"]).replace(/\$/g, "")) : null; } catch (e) { g = null; }
		var er = Math.max(mr - 1, g ? g.e.r : 0), ec = Math.max(mc - 1, g ? g.e.c : 0);
		if (!g || er > g.e.r || ec > g.e.c) w["!ref"] = X.rangeA1({ s: { r: g ? Math.min(g.s.r, 0) : 0, c: g ? Math.min(g.s.c, 0) : 0 }, e: { r: er, c: ec } });
	}
	function xlsxBytes(bt) {
		var vba = bt === "xlsm";
		prepWrite();
		var plan = savePlan(!canGraft()), plainOut = function () { return Promise.resolve({ bytes: X.withFileFormulas(wb, function () { return window.XLSX.write(wb, { bookType: bt, type: "array", compression: true, bookVBA: vba }); }) }); }, info, raw;
		try {
			if (!canGraft()) return plainOut();
			info = graftInfo(plan);
			if (!pkgOf() && !info.baseStyles && !plan.any && !info.sheets.some(function (s) { return (s.freeze && (s.freeze.r || s.freeze.c)) || (s.add && s.add.length) || (s.pivots && s.pivots.length) || (s.place && (s.place.tr || s.place.tc || s.place.ar || s.place.ac)); })) return plainOut();
			raw = X.withFileFormulas(wb, function () { return window.XLSX.write(wb, { bookType: bt, type: "array", compression: false, bookVBA: vba }); });
		} finally { plan.undo(); }
		return O.graft(new Uint8Array(raw), pkgOf(), info, inflateRaw, deflateRaw).then(function (res) { res.lost = info.lost; res.fp = info.fp; return res; });
	}

	// put another version of the open spreadsheet in its own tab (the newer file, an earlier version) -> Promise<file | null>
	function replaceCur(u8, name) {
		var was = file, k = file.key; jPut(file, null);
		return openBytes(u8, name, { key: k, tab: cur, pos: livePos(), quiet: true }).then(function () {
			if (!wb || !file || file === was) return null;
			var f = file, kb = f.locked || f.bytes;
			if (kb) recentUpdate(k, function (r) { delete r.draft; delete r.draftTime; delete r.draftLost; r.name = f.name; r.bytes = kb.buffer.slice(kb.byteOffset, kb.byteOffset + kb.byteLength); r.size = kb.byteLength; });
			return f;
		});
	}

	/* ---------- version history (this device only, IndexedDB mes-excel-versions) ----------
	   Why: a browser replaces the whole file when it saves, so OneDrive can start a new history for it; these versions do not depend
	   on that. Each save adds one (saves within 10 minutes of each other are one entry, like Excel); the file as it was opened is the
	   first. meta = {id, doc, name, t, t0, kind: open|save|download|restore, size, hash, pin, hid}; data = {id, b}. Which ones go:
	   X.versionsToDrop. A spreadsheet is known by its linked file (the same file on disk, the cloud id), else by its name. */
	var verDbP = null, verQ = Promise.resolve(), verEl = null, VER_MAX = 150 * 1048576;
	function verDb() {
		if (verDbP) return verDbP;
		verDbP = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var q = indexedDB.open("mes-excel-versions", 1);
			q.onupgradeneeded = function () { q.result.createObjectStore("meta", { keyPath: "id", autoIncrement: true }); q.result.createObjectStore("data", { keyPath: "id" }); };
			q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
		});
		verDbP.catch(function () { verDbP = null; });
		return verDbP;
	}
	function verTx(mode, fn) { return verDb().then(function (d) { return new Promise(function (res, rej) { var tx = d.transaction(["meta", "data"], mode), q = fn(tx.objectStore("meta"), tx.objectStore("data")); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = tx.onabort = function () { rej(tx.error); }; }); }); }
	function verAll() { return verTx("readonly", function (m) { return m.getAll(); }).then(function (a) { return a || []; }); }
	// which spreadsheet is this? -> Promise<doc id>
	function verDoc(f, all) {
		var l = f.__mcl;
		if (!l) return Promise.resolve("n:" + f.name.toLowerCase());
		if (l.p !== "file") return Promise.resolve(l.p + ":" + l.ref);
		if (f.__vdoc && f.__vref === l.ref) return Promise.resolve(f.__vdoc);
		var ids = {}; all.forEach(function (v) { if (v.hid) ids[v.hid] = v.doc; });
		if (l.hid && ids[l.hid]) { f.__vdoc = ids[l.hid]; f.__vref = l.ref; return Promise.resolve(f.__vdoc); }
		// the same file picked again gets a new handle: compare it with the ones known
		return Object.keys(ids).reduce(function (p, hid) {
			return p.then(function (got) { return got || cloudHandle(hid).then(function (h) { return h && h.isSameEntry && l.ref.isSameEntry ? h.isSameEntry(l.ref) : false; }).then(function (same) { return same ? ids[hid] : null; }, function () { return null; }); });
		}, Promise.resolve(null)).then(function (got) { f.__vdoc = got || "h:" + (l.hid || l.name.toLowerCase()); f.__vref = l.ref; return f.__vdoc; });
	}
	function verHash(u8) { return crypto.subtle.digest("SHA-256", u8).then(function (h) { return Array.prototype.map.call(new Uint8Array(h).slice(0, 12), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }); }
	function verAdd(f, u8, kind, t) {
		var b = u8.slice(), l = f.__mcl, name = f.name;
		return Promise.all([verAll(), verHash(b)]).then(function (r) {
			var all = r[0], hash = r[1];
			return verDoc(f, all).then(function (doc) {
				var mine = all.filter(function (v) { return v.doc === doc; }).sort(function (a, c) { return c.t - a.t; }), last = mine[0];
				if (mine.some(function (v) { return v.hash === hash && (v === last || kind === "open"); })) return;
				var m = { doc: doc, name: name, t: t, t0: t, kind: kind, size: b.length, hash: hash, hid: l && l.p === "file" ? l.hid || null : null };
				// a run of auto-saves is one version
				if (kind === "save" && last && last.kind === "save" && !last.pin && t - last.t0 < 600000) { m.id = last.id; m.t0 = last.t0; last.gone = 1; }
				return verTx("readwrite", function (ms, ds) { var q = ms.put(m); q.onsuccess = function () { m.id = q.result; ds.put({ id: m.id, b: b.buffer }); }; }).then(function () {
					var list = mine.filter(function (v) { return !v.gone; }).concat([m]), drop = X.versionsToDrop(list, Date.now(), VER_MAX);
					// all spreadsheets together: at most ~400 MB, the oldest go first (never a starred one or the newest of a spreadsheet)
					var rest = all.filter(function (v) { return v.doc !== doc; }).concat(list).filter(function (v) { return drop.indexOf(v.id) < 0; }), tot = rest.reduce(function (n, v) { return n + v.size; }, 0), newest = {};
					rest.forEach(function (v) { if (!(newest[v.doc] > v.t)) newest[v.doc] = v.t; });
					rest.sort(function (a, c) { return a.t - c.t; }).forEach(function (v) { if (tot > 400e6 && !v.pin && v.t < newest[v.doc]) { tot -= v.size; drop.push(v.id); } });
					if (drop.length) return verTx("readwrite", function (ms, ds) { drop.forEach(function (id) { ms.delete(id); ds.delete(id); }); });
				});
			});
		});
	}
	function verPush(fn) { verQ = verQ.then(fn).catch(function (e) { if (window.console) console.warn("[excel] version history", e); }); return verQ; }
	function verFirst(f) { if (f.__v0 && f.__v0.length) { var b = f.__v0, t = f.__v0t || Date.now(); f.__v0 = null; verPush(function () { return verAdd(f, b, "open", t); }); } }
	function verSaved(f, u8, kind) {
		if (!S.remember || !window.crypto || !crypto.subtle || !u8) return;
		if (!(u8 instanceof Uint8Array)) u8 = new Uint8Array(u8);
		verFirst(f); var t = Date.now(); verPush(function () { return verAdd(f, u8, kind, t); }).then(function () { if (verEl && !verEl.hidden && f === file) verPaint(); });
	}
	var VER_KIND = { open: "As opened", save: "Saved", download: "Downloaded copy", restore: "Before going back" };
	function verWhen(t) { return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
	function verDay(t) { var d = new Date(t), n = new Date(), y = new Date(n.getTime() - 864e5); return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : d.toLocaleDateString([], { weekday: "short", year: "numeric", month: "short", day: "numeric" }); }
	function verClose() { if (verEl) verEl.hidden = true; }
	function verPlace() { if (!verEl || verEl.hidden) return; var a = app.getBoundingClientRect(), b = scroll.getBoundingClientRect(); verEl.style.top = Math.max(0, Math.round(b.top - a.top)) + "px"; verEl.style.bottom = Math.max(0, Math.round(a.bottom - b.bottom)) + "px"; }
	window.addEventListener("resize", verPlace);
	function verOpen() {
		if (!wb || !file) return;
		if (S.remember) verFirst(file);
		pvClose();
		if (!verEl) {
			verEl = document.createElement("aside"); verEl.className = "xl-pvp xl-ver"; verEl.setAttribute("aria-label", "Version history"); app.appendChild(verEl);
			verEl.addEventListener("click", verClick);
			verEl.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); verClose(); scroll.focus({ preventScroll: true }); } });
		}
		verEl.hidden = false; verPlace();
		verPaint().then(function () { var b = verEl.querySelector("button"); if (b) b.focus({ preventScroll: true }); });
	}
	function verPaint() {
		var f = file; if (!f) { verClose(); return Promise.resolve(); }
		return verQ.then(verAll).then(function (all) { return verDoc(f, all).then(function (doc) { return all.filter(function (v) { return v.doc === doc; }).sort(function (a, b) { return b.t - a.t; }); }); }).catch(function () { return []; }).then(function (l) {
			if (f !== file) return;
			var h = '<div class="xl-pvh"><b>&#128339; Version history</b><span class="xl-grow"></span><button type="button" class="xl-ib" data-v="x" aria-label="Close">&#10005;</button></div><p class="xl-pvsrc"><b>' + esc(f.name) + "</b></p>", day = "";
			if (!S.remember) h += "<p>Versions are not kept because “Remember files I open here” is off (on the start screen).</p>";
			else if (!l.length) h += "<p>No versions yet. Every save from now on is kept here.</p>";
			l.forEach(function (v, i) {
				var d = verDay(v.t); if (d !== day) { day = d; h += '<div class="xl-pvsec">' + esc(d) + "</div>"; }
				h += '<div class="xl-verr" data-id="' + v.id + '"><div class="xl-vert"><b>' + esc(verWhen(v.t)) + "</b> <span>" + esc(VER_KIND[v.kind] || "Saved") + (i === 0 && v.kind === "save" ? " (newest)" : "") + "</span><small>" + esc(X.fmtBytes(v.size)) + '</small><button type="button" class="xl-ib" data-v="pin" aria-pressed="' + !!v.pin + '" title="' + (v.pin ? "Starred: kept for good" : "Star it to keep it for good") + '" aria-label="Keep this version">' + (v.pin ? "&#9733;" : "&#9734;") + "</button></div>" +
					'<div class="xl-verb"><button type="button" class="xl-btn" data-v="open" title="Look at it in a new tab: your file does not change">Open</button><button type="button" class="xl-btn" data-v="back" title="Make this the current version. What you have now is kept in this list.">Go back to it</button><button type="button" class="xl-btn" data-v="dl">Download</button></div></div>';
			});
			h += '<p class="xl-pvsrc xl-verf">Kept in this device only, up to ' + esc(X.fmtBytes(VER_MAX)) + " a spreadsheet: every version of the last day, then one an hour, a day and a week. Saves within 10 minutes count as one.</p>" + (l.length ? '<button type="button" class="xl-link" data-v="clear">Delete this history</button>' : "");
			var st = verEl.scrollTop; verEl.innerHTML = h; verEl.scrollTop = st;
			[].forEach.call(verEl.querySelectorAll(".xl-verr"), function (el) { el.__v = l.find(function (v) { return String(v.id) === el.getAttribute("data-id"); }); });
			verEl.__doc = l.length ? l[0].doc : null;
		});
	}
	function verClick(e) {
		var b = e.target.closest("[data-v]"); if (!b) return;
		var a = b.getAttribute("data-v"), row = b.closest(".xl-verr"), v = row && row.__v, f = file;
		if (a === "x") { verClose(); scroll.focus({ preventScroll: true }); return; }
		if (a === "clear") {
			if (!confirm("Delete every kept version of “" + f.name + "” in this device? The file itself is not touched.")) return;
			var doc = verEl.__doc; verPush(function () { return verAll().then(function (all) { return verTx("readwrite", function (ms, ds) { all.forEach(function (q) { if (q.doc === doc) { ms.delete(q.id); ds.delete(q.id); } }); }); }); }).then(verPaint); return;
		}
		if (!v) return;
		if (a === "pin") { verPush(function () { return verTx("readwrite", function (ms) { var q = ms.get(v.id); q.onsuccess = function () { if (q.result) { q.result.pin = v.pin ? 0 : 1; ms.put(q.result); } }; }); }).then(verPaint); return; }
		verTx("readonly", function (ms, ds) { return ds.get(v.id); }).then(function (r) {
			if (!r) { toast("That version is no longer here."); return verPaint(); }
			var u8 = new Uint8Array(r.b), d = new Date(v.t), p = function (n) { return (n < 10 ? "0" : "") + n; };
			var nm = X.baseName(v.name) + " (" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "." + p(d.getMinutes()) + ").xlsx";
			if (a === "dl") { download(new Blob([u8]), nm); return; }
			if (a === "open") { var go = leaveCur(); if (go) go.then(function () { return openBytes(u8, nm, {}); }).then(function () { toast("This is a copy of the version of " + verDay(v.t) + ", " + verWhen(v.t) + ". Your file has not changed."); }); return; }
			return verBack(f, v, u8);
		}).catch(function (er) { note("Could not open that version: " + esc(er && er.message || er), true); });
	}
	// go back to a version: what is on screen now is kept in the list first; the file link stays, so the next save writes the old version
	function verBack(f, v, u8) {
		if (f !== file || (editing && !commitEdit())) return;
		if (!confirm("Go back to the version of " + verDay(v.t) + ", " + verWhen(v.t) + "?\n\n" + (f.__mcl ? f.__mcl.name + " is then saved with it. " : "") + "What you have now stays in this list.")) return;
		var link = f.__mcl, key = f.__vdoc, ref = f.__vref;
		return xlsxBytes(wb.vbaraw ? "xlsm" : "xlsx").then(function (res) { return lockOut(f, res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes)); }).then(function (now) { var t = Date.now(); return verPush(function () { return verAdd(f, now, "restore", t); }); }).then(function () {
			if (f !== file) return null;
			return replaceCur(u8, f.name);
		}).then(function (nf2) {
			if (!nf2) return;
			nf2.__v0 = null; if (link) { nf2.__mcl = link; nf2.__vdoc = key; nf2.__vref = ref; }
			nf2.dirty = true; nf2.saved = false; renderName(); renderTabs(); autosave(); if (cloud) cloud.refresh();
			toast("Back to the version of " + verDay(v.t) + ", " + verWhen(v.t) + "."); verPaint();
		});
	}

	/* ---------- print ---------- */
	function paperHtml() {   // this sheet as a page of its own, wide sheets made smaller so that every column is on the paper
		var d = data(), v = view(), maxRows = 5000, rows = [];
		if (base && nRows) rows.push(0);
		var n = v ? v.rows.length : Math.max(0, nRows - base);
		for (var i = 0; i < n && rows.length < maxRows; i++) rows.push(v ? v.rows[i] : i + base);
		var nc = Math.min(nCols, 80), html = [], wide = 0;
		for (var c0 = 0; c0 < nc; c0++) wide += colW(c0) || 0;
		var land = wide > 720, zm = Math.max(0.35, Math.min(1, (land ? 960 : 720) / (wide || 1)));
		html.push('<table style="zoom:' + zm.toFixed(3) + '"><colgroup>'); for (var c = 0; c < nc; c++) if (colW(c)) html.push('<col style="width:' + colW(c) + 'px">'); html.push("</colgroup>");
		rows.forEach(function (r, i) {
			var row = d[r], tag = base && i === 0 ? "th" : "td";
			html.push("<tr>"); for (var c2 = 0; c2 < nc; c2++) { if (!colW(c2)) continue; var cell = row ? row[c2] : undefined, sa = styleAt(r, c2, cell), css = sa ? sa.css.css.replace(/color:#([0-9A-F]{6});/i, function (m0, h) { return sa.css.fill ? m0 : (O.luminance(h) > 0.6 ? "" : m0); }) + (sa.css.ln ? lnCss(sa.css.ln) : "") : ""; html.push("<" + tag + (cell && cell.t === "n" ? ' class="n"' : "") + (css || hasNl(disp(cell)) ? ' style="' + css + ((sa && sa.css.wrap) || hasNl(disp(cell)) ? "white-space:pre-wrap;overflow-wrap:anywhere;" : "") + '"' : "") + ">" + esc(disp(cell)) + "</" + tag + ">"); }
			html.push("</tr>");
		});
		html.push("</table>");
		var more = n + base > maxRows ? "<p>Only the first " + nf(maxRows) + " rows are printed. Save the file and print it from a spreadsheet app for all " + nf(n) + ".</p>" : "";
		var doc = "<!doctype html><html><head><meta charset=\"utf-8\"><title>" + esc(file.name + " - " + wb.SheetNames[si]) + "</title><style>@page{margin:12mm" + (land ? ";size:landscape" : "") + "}body{font:10pt Calibri,Carlito,Arial,sans-serif;color:#000;margin:0}h1{font-size:12pt;margin:0 0 6px}table{border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #bbb;padding:2px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:400px;font-weight:normal;text-align:left}th{background:#eef2ef;font-weight:bold}td.n{text-align:right}tr{break-inside:avoid}thead{display:table-header-group}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body><h1>" + esc(file.name + " – " + wb.SheetNames[si]) + "</h1>" + html.join("") + more + "</body></html>";
		return doc;
	}
	function printSheet() {
		if (!wb || (editing && !commitEdit())) return;
		var doc = paperHtml(), fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(fr);
		var w = fr.contentWindow; w.document.open(); w.document.write(doc); w.document.close();
		setTimeout(function () { try { if (window.MESAppPrintDoc && window.Capacitor) window.MESAppPrintDoc(w.document, file && file.name); else { w.focus(); w.print(); } } catch (e) { note("Printing is blocked here.", true); } setTimeout(function () { fr.remove(); }, 60000); }, 250);
		toast("In the print window, choose “Save as PDF” to make a PDF.");
	}
	$("xl-print").onclick = printSheet;

	/* ---------- formula entry: click / drag cells to insert references, coloured outlines, F4 ---------- */
	var hlRefs = [], hlEl = null, clip = null, fillDrag = null, tfMenuEl = null, bookNamesCache = null;
	function isFormulaText(t) { return typeof t === "string" && t.length > 0 && t.charAt(0) === "="; }
	function edEl() { return editing && editing.where === "bar" ? fxin : ed; }
	function edText() { return editing ? edEl().value : ""; }
	function autoClose(v) {
		var q = false, depth = 0;
		for (var i = 0; i < v.length; i++) { var ch = v.charAt(i); if (ch === '"') q = !q; else if (!q) { if (ch === "(") depth++; else if (ch === ")" && depth > 0) depth--; } }
		if (q) v += '"';
		while (depth-- > 0) v += ")";
		return v;
	}
	function setEdText(v, a, b) {
		var el = edEl(); el.value = v;
		if (el === fxin) ed.value = v; else fxin.value = v;
		if (a != null) { try { el.setSelectionRange(a, b == null ? a : b); } catch (e) { /* ignore */ } }
		if (editing.where === "cell") placeEditor();
		refHL();
	}
	function refHL() {
		var t = edText(), was = hlRefs.length;
		hlRefs = editing && isFormulaText(t) ? X.refSpans(t).concat(srefSpans(t)).sort(function (a, b) { return a.start - b.start; }) : [];
		paintEdHL();
		if (was || hlRefs.length) render();
	}
	// table references (Table1[League], [@Goals], Table1[[#Totals],[Date]]) get a colour and an outline too
	var SREF_COL = ["#0a8fa0", "#c4570f", "#b0186d", "#1a7f37", "#7b3fe4", "#d1242f"];
	function srefSpans(t) {
		if (t.indexOf("[") < 0 || !X.srefRange) return [];
		var toks; try { toks = X.tokenize(t.slice(1)); } catch (e) { return []; }
		var out = [], C = ensureCalc(), colors = {}, n = 0;
		toks.forEach(function (k) {
			if (k.type !== "sref") return;
			var res = null; try { res = X.srefRange(C, k.v.table, k.v.spec, { si: editing.si, cur: { r: editing.ar, c: editing.c } }); } catch (e) { res = null; }
			if (!res) return;
			var key = (k.v.table || "") + "|" + X.rangeA1(res.g);
			if (!(key in colors)) colors[key] = SREF_COL[n++ % SREF_COL.length];
			out.push({ start: k.pos + 1, end: k.pos + 1 + k.raw.length, text: k.raw, sheet: res.sheet, g: res.g, color: colors[key] });
		});
		return out;
	}
	// the cell editor is a textarea, which cannot colour parts of its text: a copy of the text sits behind it with the references coloured
	function paintEdHL() {
		if (!hlEl) { hlEl = document.createElement("div"); hlEl.className = "xl-edhl"; hlEl.setAttribute("aria-hidden", "true"); hlEl.hidden = true; grid.appendChild(hlEl); }
		var on = !!(editing && editing.where === "cell" && !ed.hidden && hlRefs.length && editing.si === si);
		ed.classList.toggle("xl-ed--hl", on); hlEl.hidden = !on;
		if (!on) return;
		var t = ed.value, h = "", p = 0;
		hlRefs.forEach(function (s) { h += esc(t.slice(p, s.start)) + '<span style="color:' + s.color + '">' + esc(t.slice(s.start, s.end)) + "</span>"; p = s.end; });
		h += esc(t.slice(p)); if (/\n$/.test(t)) h += " ";
		hlEl.innerHTML = h;
		hlEl.style.left = ed.style.left; hlEl.style.top = ed.style.top; hlEl.style.width = ed.style.width; hlEl.style.height = ed.style.height; hlEl.style.minWidth = ed.style.minWidth; hlEl.style.whiteSpace = ed.style.whiteSpace;
	}
	function backToEditSheet() { if (editing && editing.si != null && editing.si !== si && editing.si < wb.SheetNames.length) showSheet(editing.si, true); }
	function editSheetSwitch(i) {
		if (editing.pick) editing.pick = null;
		showSheet(i, true);
		var el = edEl(); el.focus({ preventScroll: true });
		render();
	}
	// is a click / arrow key now "pointing" (inserting a reference) rather than ending the edit?
	function pointable() {
		if (!editing || !isFormulaText(edText())) return false;
		var el = edEl(), t = el.value, p = editing.pick;
		if (p && p.si === si && t.slice(p.start, p.end) === p.text) return true;
		var s = el.selectionStart, e = el.selectionEnd;
		return X.canPoint(t.slice(0, s) + t.slice(e), s);
	}
	function pointSet(dr0, c0, dr1, c1) {
		var el = edEl(), t = el.value, p = editing.pick, s, e;
		if (p && p.si === si && t.slice(p.start, p.end) === p.text) { s = p.start; e = p.end; } else { s = el.selectionStart; e = el.selectionEnd; }
		var a = actualRow(Math.min(dr0, dr1)), b = actualRow(Math.max(dr0, dr1));
		if (a == null || b == null) return;
		var g = { s: { r: a, c: Math.min(c0, c1) }, e: { r: b, c: Math.max(c0, c1) } };
		var text = X.refText(g, si !== editing.si ? wb.SheetNames[si] : null);
		editing.pick = { start: s, end: s + text.length, text: text, si: si, dr0: dr0, c0: c0, dr1: dr1, c1: c1 };
		setEdText(t.slice(0, s) + text + t.slice(e), s + text.length);
	}
	function tryPoint(p, e) {
		if (!pointable()) return false;
		e.preventDefault();
		edEl().focus({ preventScroll: true });
		var pk = editing.pick && editing.pick.si === si ? editing.pick : null;
		if (e.shiftKey && pk) pointSet(pk.dr0, pk.c0, p.dr, p.c); else pointSet(p.dr, p.c, p.dr, p.c);
		if (e.pointerType !== "touch") { drag = { el: scroll, point: true }; try { scroll.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
		return true;
	}
	function arrowPoint(k, shift) {
		var p = editing.pick && editing.pick.si === si ? editing.pick : null, dy = k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0, dx = k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0;
		var cur = p ? { dr0: p.dr0, c0: p.c0, dr1: p.dr1, c1: p.c1 } : (editing.si === si ? { dr0: editing.dr, c0: editing.c, dr1: editing.dr, c1: editing.c } : { dr0: sel.ar, c0: sel.ac, dr1: sel.ar, c1: sel.ac });
		cur.dr1 = Math.max(minRow(), Math.min(NR - 1, cur.dr1 + dy)); cur.c1 = Math.max(0, Math.min(NC - 1, cur.c1 + dx));
		if (!shift) { cur.dr0 = cur.dr1; cur.c0 = cur.c1; }
		pointSet(cur.dr0, cur.c0, cur.dr1, cur.c1);
		reveal(cur.dr1, cur.c1);
	}
	function f4Key(e) {
		if (e.key !== "F4" || !editing || !isFormulaText(edText())) return false;
		e.preventDefault(); e.stopPropagation();
		var el = edEl(), r = X.f4At(el.value, el.selectionStart, el.selectionEnd);
		if (r) {
			var pk = editing.pick;
			if (pk) editing.pick = Object.assign({}, pk, { start: r.start, end: r.end, text: r.text.slice(r.start, r.end) });
			setEdText(r.text, r.caret);
		}
		return true;
	}
	// outlines of the references being typed, in the colours the formula text uses
	function boxOf(g, dom, yOf, xOf) {
		var r0 = g.s.r, r1 = Math.min(g.e.r, Math.max(nRows - 1, g.s.r, 0));
		var d0 = displayRow(r0), d1 = displayRow(r1);
		if (d0 == null || d1 == null) return null;
		var a = Math.max(d0, dom.r0), b = Math.min(d1, dom.r1), c0 = Math.max(g.s.c, dom.c0), c1 = Math.min(g.e.c, dom.c1);
		if (a > b || c0 > c1) return null;
		return { l: xOf(c0), t: yOf(a), w: colX[c1 + 1] - colX[c0], h: HD(a, b) };
	}
	function boxDiv(b, cls, extra) { return b ? '<div class="' + cls + '" style="left:' + b.l + "px;top:" + b.t + "px;width:" + b.w + "px;height:" + b.h + "px;" + (extra || "") + '"></div>' : ""; }
	function refBoxes(dom, yOf, xOf) {
		if (!editing || !hlRefs.length) return "";
		var out = [];
		hlRefs.forEach(function (s) {
			var onSheet = s.sheet ? String(s.sheet).toLowerCase() === wb.SheetNames[si].toLowerCase() : editing.si === si;
			if (onSheet) out.push(boxDiv(boxOf(s.g, dom, yOf, xOf), "xl-refbox", "border-color:" + s.color + ";background:" + s.color + "1f"));
		});
		return out.join("");
	}
	function spillBox(dom, yOf, xOf) {
		if (!wb || !calc || editing || sel.mode) return "";
		var ar = actualRow(sel.ar); if (ar == null) return "";
		var g = calc.spillOf(si, ar, sel.ac);
		if (!g) { var k = calc.spilledBy[si + ":" + ar + ":" + sel.ac], p = k && k.split(":"); if (p && +p[0] === si) g = calc.spillOf(si, +p[1], +p[2]); }
		if (!g || (g.s.r === g.e.r && g.s.c === g.e.c)) return "";
		return boxDiv(boxOf(g, dom, yOf, xOf), "xl-spill");
	}
	function clipBox(dom, yOf, xOf) {
		if (!clip || clip.si !== si || editing) return "";
		var g = { s: { r: Math.min.apply(null, clip.ar), c: clip.c1 }, e: { r: Math.max.apply(null, clip.ar), c: clip.c2 } };
		return boxDiv(boxOf(g, dom, yOf, xOf), "xl-clip");
	}
	function fillPrevBox(dom, yOf, xOf) {
		if (!fillDrag || !fillDrag.prev) return "";
		var p = fillDrag.prev, a = Math.max(p.r1, dom.r0), b = Math.min(p.r2, dom.r1), c0 = Math.max(p.c1, dom.c0), c1 = Math.min(p.c2, dom.c1);
		if (a > b || c0 > c1) return "";
		return boxDiv({ l: xOf(c0), t: yOf(a), w: colX[c1 + 1] - colX[c0], h: HD(a, b) }, "xl-fillprev");
	}
	function fillHandle(dom, xOf, yOf) {
		if (!wb || editing || sel.mode === "all") return "";
		var R = selRect();
		if (R.r2 < dom.r0 || R.r2 > dom.r1 || R.c2 < dom.c0 || R.c2 > dom.c1 || R.c2 >= NC) return "";
		var w = colX[R.c2 + 1] - colX[R.c2]; if (!w) return "";
		return '<div class="xl-fh" data-fh="1" title="Drag to fill (double-click: fill down to the end of the data)" style="left:' + (xOf(R.c2) + w - 5) + "px;top:" + (yOf(R.r2) + rowH(R.r2) - 5) + 'px"></div>';
	}
	function withMl(L, ml) { return O ? O.mergeLook(L, ml) : L; }
	/* ---------- cell formatting (Excel's Home tab): font, size, bold / italic / underline / strike, colours, borders, alignment,
	   wrap, merge, number formats, decimals, clear formats, Format Painter. A cell's own changes go into cell.ml (a "look" laid
	   over the cell's xf from the file: b i u s color sz font fill bd ha vaAlign wrap; false = switched off). graftInfo() turns
	   xs + ml into new fonts / fills / borders / cellXfs in styles.xml when an .xlsx is saved. ---------- */
	var FONTS = ["Aptos", "Aptos Narrow", "Arial", "Arial Black", "Book Antiqua", "Calibri", "Cambria", "Candara", "Century Gothic", "Comic Sans MS", "Consolas", "Constantia", "Corbel", "Courier New", "Franklin Gothic Medium", "Garamond", "Georgia", "Helvetica", "Impact", "Lucida Console", "Palatino Linotype", "Segoe UI", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"];
	var FONT_KEYS = ["b", "i", "u", "s", "color", "sz", "font"], ALIGN_KEYS = ["ha", "vaAlign", "wrap"];
	var fbar = $("xl-fbar"), fPal = $("xl-pal"), fCols = { color: "FF0000", fill: "FFFF00" }, painter = null;
	function xsOf(cell, ar, c) { if (cell && cell.xs != null) return cell.xs; var x = sx(); if (!x || ar == null) return 0; var v = x.rowXf[ar] != null ? x.rowXf[ar] : x.colXf[c]; return v || 0; }
	function baseFont() { var p = pkgOf(), f = p && p.styles.font0 || {}; return { font: f.name || "Calibri", sz: f.sz || 11 }; }
	function lookOf(ar, c, cell) {
		var L = xfLook(xsOf(cell, ar, c));
		if (!L && !pkgOf()) { var f = fillOf(cell); if (f) L = { fill: { c: f.slice(1) } }; }
		return cell && cell.ml ? O.mergeLook(L || {}, cell.ml) : (L || {});
	}
	function zOf(cell) { return cell ? (cell.z || cell.xz || "General") : "General"; }
	function mergeAt(ar, c) { var l = wb && ws()["!merges"]; if (!l) return null; for (var i = 0; i < l.length; i++) { var g = l[i]; if (ar >= g.s.r && ar <= g.e.r && c >= g.s.c && c <= g.e.c) return g; } return null; }
	function fmtState() {
		if (!fbar) return;
		fbar.hidden = !wb; if (!wb) return;
		var ar = actualRow(sel.ar), cell = ar == null ? null : getCell(ar, sel.ac), L = lookOf(ar, sel.ac, cell), bf = baseFont();
		var pr = function (k, on) { var b = fbar.querySelector('[data-fx="' + k + '"]'); if (b) b.setAttribute("aria-pressed", on ? "true" : "false"); };
		pr("b", L.b); pr("i", L.i); pr("u", L.u); pr("s", L.s); pr("wrap", L.wrap); pr("merge", !!(ar != null && mergeAt(ar, sel.ac)));
		["left", "center", "right"].forEach(function (k) { pr("ha:" + k, L.ha === k); });
		["top", "center", "bottom"].forEach(function (k) { pr("va:" + k, (L.vaAlign || "bottom") === k); });
		var fs = $("xl-ffont"), fn = L.font || bf.font;
		if (![].some.call(fs.options, function (o) { return o.value === fn; })) { var o = document.createElement("option"); o.value = o.textContent = fn; fs.insertBefore(o, fs.firstChild); }
		fs.value = fn;
		if (document.activeElement !== $("xl-fsz")) $("xl-fsz").value = String(L.sz || bf.sz);
		var nf = $("xl-fnf"), z = zOf(cell), has = [].some.call(nf.options, function (o) { return o.value === z; });
		[].slice.call(nf.querySelectorAll("option[data-custom]")).forEach(function (o) { if (o.value !== z) o.remove(); });
		if (!has) { var oc = document.createElement("option"); oc.value = z; oc.textContent = "Custom: " + z; oc.setAttribute("data-custom", "1"); nf.appendChild(oc); }
		nf.value = z;
		$("xl-fcolbar").style.background = "#" + fCols.color; $("xl-fillbar").style.background = "#" + fCols.fill;
		var pb = $("xl-painter"); pb.setAttribute("aria-pressed", painter ? "true" : "false"); pb.classList.toggle("is-sticky", !!(painter && painter.sticky));
	}
	// fn(newCell, ctx) for every cell of the selection (whole rows / columns: only up to the data); ctx.del = true removes the cell
	function fmtApply(label, fn, opt) {
		if (!wb) return false;
		if (editing && !commitEdit()) return false;
		var R = selRect(), d = data(), ch = [], x = sx(), r2 = R.r2, c2 = R.c2, rowsB = null;
		if (sel.mode === "col" || sel.mode === "all") r2 = Math.min(r2, Math.max(R.r1, NR - 1));
		if (sel.mode === "row" || sel.mode === "all") c2 = Math.min(c2, Math.max(R.c1, nCols - 1));
		if ((r2 - R.r1 + 1) * (c2 - R.c1 + 1) > 300000) { toast("That is too many cells to format at once."); return false; }
		if (opt && opt.rows) rowsB = (ws()["!rows"] || []).slice();
		var ring = opt && opt.ring ? 1 : 0, last = -1;   // ring: also the cells around the selection (ctx.out = the edge of the selection they touch)
		for (var dr = Math.max(0, R.r1 - ring); dr <= r2 + ring; dr++) {
			var ar = actualRow(dr); if (ar == null || ar === last) continue; last = ar;
			for (var c = Math.max(0, R.c1 - ring); c <= c2 + ring; c++) {
				var oy = dr < R.r1 ? "t" : dr > r2 ? "b" : "", ox = c < R.c1 ? "l" : c > c2 ? "r" : ""; if (oy && ox) continue;
				var old = d[ar] ? d[ar][c] : undefined, nw = old ? Object.assign({}, old) : { t: "z" };
				if (!old && x) { var xs = xsOf(null, ar, c); if (xs) nw.xs = xs; }
				var ctx = { ar: ar, c: c, dr: dr, R: R, top: dr === R.r1, bottom: dr === r2, left: c === R.c1, right: c === c2, out: oy || ox, del: false };
				if (fn(nw, ctx) === false) continue;
				if (nw.ml && !Object.keys(nw.ml).length) delete nw.ml;
				if (nw.t !== "s" && nw.t !== "str") delete nw.w;
				if (nw.t === "z" && !nw.f && !nw.ml && !nw.z && !nw.s && !nw.xs) ctx.del = true;
				var a = ctx.del ? undefined : nw;
				if (!old && !a) continue;
				ch.push({ r: ar, c: c, b: old, a: a });
			}
		}
		if (opt && opt.rows) opt.rows(R, r2);
		if (!ch.length && !rowsB) return false;
		ch.forEach(function (y) { if (!d[y.r]) d[y.r] = []; d[y.r][y.c] = y.a; });
		var op = { k: "cells", si: si, ch: ch, nocalc: true, label: label };
		if (rowsB) { op.rowsB = rowsB; op.rowsA = (ws()["!rows"] || []).slice(); }
		pushUndo(op);
		cssCache = {};
		afterChange(true);
		return true;
	}
	function setMl(nw, o) { nw.ml = Object.assign({}, nw.ml || {}, o); }
	function curLook() { var ar = actualRow(sel.ar); return lookOf(ar, sel.ac, ar == null ? null : getCell(ar, sel.ac)); }
	function fmtToggle(k, label) { var on = !curLook()[k], o = {}; o[k] = on; fmtApply(label + (on ? " on" : " off"), function (nw) { setMl(nw, o); }); }
	// bigger text: rows that were never given a height grow so the text fits (like Excel's automatic row height)
	function growRows(sz) {
		return function (R, r2) {
			var w = ws(), m = w["!rows"] || (w["!rows"] = []), need = Math.round(sz * 1.32 * 4) / 4;
			for (var dr = R.r1; dr <= r2; dr++) { var ar = actualRow(dr); if (ar == null) continue; var o = m[ar] || {}; if (o.customHeight || o.hidden) continue; if (sz <= 11 && !o.hpt) continue; m[ar] = Object.assign({}, o, { hpt: Math.max(15, need) }); }
		};
	}
	function setSize(sz) {
		sz = Math.round(Math.max(1, Math.min(409, +sz)) * 2) / 2; if (!isFinite(sz)) return;
		fmtApply("Font size " + sz, function (nw) { setMl(nw, { sz: sz }); }, { rows: growRows(sz) });
	}
	/* Borders. A preset = {side: line} with the sides of the SELECTION: t, b, l, r = its edges, h, v = the lines between its cells;
	   the menu's pictures, its words and what is done all come from this one table. null = take the line away. */
	function bdLine(st, c) { st = st === "dbl" ? "double" : st; return { w: { medium: 2, mediumDashed: 2, thick: 3, double: 3 }[st] || 1, st: st, c: c || "000000" }; }
	var BDP = [["bottom", "Bottom border", { b: "thin" }], ["top", "Top border", { t: "thin" }], ["left", "Left border", { l: "thin" }], ["right", "Right border", { r: "thin" }], "-",
		["none", "No border", { t: null, b: null, l: null, r: null, h: null, v: null }], ["all", "All borders", { t: "thin", b: "thin", l: "thin", r: "thin", h: "thin", v: "thin" }], ["outside", "Outside borders", { t: "thin", b: "thin", l: "thin", r: "thin" }], ["inside", "Inside borders", { h: "thin", v: "thin" }], ["thick", "Thick outside borders", { t: "thick", b: "thick", l: "thick", r: "thick" }], "-",
		["dbottom", "Double bottom border", { b: "dbl" }], ["tbottom", "Thick bottom border", { b: "thick" }], ["topbottom", "Top and bottom border", { t: "thin", b: "thin" }], ["toptbottom", "Top and thick bottom border", { t: "thin", b: "thick" }], ["topdbottom", "Top and double bottom border", { t: "thin", b: "dbl" }]];
	function bdPic(o) {   // the little picture: faint dotted cells, the lines of the preset on top
		var at = { t: [2, 3, 22, 3], b: [2, 21, 22, 21], l: [3, 2, 3, 22], r: [21, 2, 21, 22], h: [3, 12, 21, 12], v: [12, 3, 12, 21] }, out = "", k;
		for (k in at) out += '<path class="g" d="M' + at[k][0] + " " + at[k][1] + "L" + at[k][2] + " " + at[k][3] + '"/>';
		for (k in at) if (o[k]) { var p = at[k], L = function (dx, dy) { out += '<path d="M' + (p[0] + dx) + " " + (p[1] + dy) + "L" + (p[2] + dx) + " " + (p[3] + dy) + '" stroke-width="' + (o[k] === "dbl" ? 1.2 : o[k] === "thick" ? 3.4 : 1.8) + '"/>'; }; if (o[k] === "dbl") { L(0, -1.7); L(0, 1.7); } else L(0, 0); }
		return '<svg class="xl-bdp" viewBox="0 0 24 24" aria-hidden="true">' + out + "</svg>";
	}
	function setBorder(kind) {
		var p = BDP.filter(function (q) { return q[0] === kind; })[0]; if (!p) return;
		var o = {}; for (var k in p[2]) o[k] = p[2][k] && bdLine(p[2][k]);
		return bdApply(o, p[1]);
	}
	// o = {t, b, l, r, h, v}: a line, null (take it away) or missing (leave it). A line between two cells may be stored with either one, so
	// the cells around the selection lose theirs on that edge: else a removed or changed line would still show
	function bdApply(o, label) {
		return fmtApply(label || "Borders", function (nw, x) {
			var b = Object.assign({}, nw.ml && nw.ml.bd || {}), any = false;
			if (x.out) { var opp = { t: "b", b: "t", l: "r", r: "l" }[x.out], L = lookOf(x.ar, x.c, nw).bd; if (o[x.out] === undefined || !L || !L[opp]) return false; b[opp] = null; setMl(nw, { bd: b }); return; }
			[["t", x.top ? "t" : "h"], ["b", x.bottom ? "b" : "h"], ["l", x.left ? "l" : "v"], ["r", x.right ? "r" : "v"]].forEach(function (p) { if (o[p[1]] !== undefined) { b[p[0]] = o[p[1]]; any = true; } });
			if (!any) return false;
			setMl(nw, { bd: b });
		}, { ring: true });
	}
	/* the window for borders of your own: a line, a colour, and a picture of the selection whose lines are clicked on and off */
	var bdPen = { st: "thin", c: "000000" };
	function bdDialog() {
		if (!wb || (editing && !commitEdit())) return;
		var R = selRect(), multiR = R.r2 > R.r1, multiC = R.c2 > R.c1, st = {}, touched = {}, d = document.createElement("div"), x0 = 20, x1 = 220, y0 = 16, y1 = 124, xm = 120, ym = 70;
		var g = mergeAt(actualRow(R.r1), R.c1); if (g && g.e.r >= actualRow(R.r2) && g.e.c >= R.c2) multiR = multiC = false;
		// what the selection has now: a line all of its cells share, "mix" when they differ
		function now() {
			var got = {}, n = 0, r2 = Math.min(R.r2, R.r1 + 199), c2 = Math.min(R.c2, R.c1 + 49);
			function see(k, e) { var q = e ? e.st + e.c : ""; if (!(k in got)) got[k] = { q: q, e: e || null }; else if (got[k].q !== q) got[k] = { q: "\u0001", e: "mix" }; }
			for (var dr = R.r1; dr <= r2; dr++) for (var c = R.c1; c <= c2 && n < 10000; c++, n++) { var ar = actualRow(dr); if (ar == null) continue; var b = lookOf(ar, c, getCell(ar, c)).bd || {}; see(dr === R.r1 ? "t" : "h", b.t); see(c === R.c1 ? "l" : "v", b.l); if (dr === R.r2) see("b", b.b); if (c === R.c2) see("r", b.r); }
			["t", "b", "l", "r", "h", "v"].forEach(function (k) { st[k] = got[k] ? got[k].e : null; });
		}
		now();
		var STY = [["thin", "Thin"], ["medium", "Medium"], ["thick", "Thick"], ["double", "Double"], ["dashed", "Dashed"], ["mediumDashed", "Bold dashed"], ["dotted", "Dotted"]];
		var cols = ["000000", "7F7F7F", "C00000", "FF0000", "ED7D31", "FFC000", "00B050", "0070C0", "1F3864", "7030A0"];
		d.className = "xl-pwbg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "xl-bdt");
		d.innerHTML = '<span class="mes-ptheme" hidden></span><div class="xl-pw xl-bdd"><h3 id="xl-bdt">Borders</h3><div class="xl-bdg"><div><p class="xl-bdh">1. Line</p><div class="xl-bdsty" role="group" aria-label="Line style">' +
			STY.map(function (s) { var L = bdLine(s[0]); return '<button type="button" data-st="' + s[0] + '" title="' + s[1] + '" aria-label="' + s[1] + '"><i style="border-top:' + L.w + "px " + ({ double: "double", dotted: "dotted", dashed: "dashed", mediumDashed: "dashed" }[s[0]] || "solid") + ' currentColor"></i><span>' + s[1] + "</span></button>"; }).join("") +
			'</div><p class="xl-bdh">Colour</p><div class="xl-bdcol" role="group" aria-label="Line colour">' + cols.map(function (c) { return '<button type="button" data-c="' + c + '" style="background:#' + c + '" title="#' + c + '" aria-label="Colour #' + c + '"></button>'; }).join("") + '<input type="color" id="xl-bdc" title="Any other colour" aria-label="Any other colour"></div></div>' +
			'<div><p class="xl-bdh">2. Click the lines</p><div class="xl-bdpre"><button type="button" data-p="none">None</button><button type="button" data-p="out">Outside</button><button type="button" data-p="in"' + (multiR || multiC ? "" : " disabled") + '>Inside</button><button type="button" data-p="all">All</button></div><svg class="xl-bdv" viewBox="0 0 240 140" role="group" aria-label="The selected cells: click a line to add it or take it away"></svg><p class="xl-bdn"></p></div></div>' +
			'<div class="xl-pwbtns"><button type="button" class="xl-btn" data-pw="no">Cancel</button><button type="button" class="xl-btn xl-btn--primary" data-pw="ok">Apply</button></div></div>';
		$("xl").appendChild(d);
		var pos = { t: [x0, y0, x1, y0, "Top"], b: [x0, y1, x1, y1, "Bottom"], l: [x0, y0, x0, y1, "Left"], r: [x1, y0, x1, y1, "Right"], h: multiR && [x0, ym, x1, ym, "Between the rows"], v: multiC && [xm, y0, xm, y1, "Between the columns"] };
		var svg = d.querySelector(".xl-bdv"), note2 = d.querySelector(".xl-bdn");
		function paint(focus) {
			var out = '<rect class="pg" x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '"/>', mix = false;
			for (var i = 0; i < (multiR ? 2 : 1); i++) for (var j = 0; j < (multiC ? 2 : 1); j++) out += '<text x="' + (multiC ? (j ? 170 : 70) : xm) + '" y="' + ((multiR ? (i ? 97 : 43) : ym) + 5) + '">Text</text>';
			for (var k in pos) { var p = pos[k], e = st[k]; if (!p) continue; var ln = function (dx, dy, w, c, da) { return '<path d="M' + (p[0] + dx) + " " + (p[1] + dy) + "L" + (p[2] + dx) + " " + (p[3] + dy) + '" style="stroke:' + c + ";stroke-width:" + w + (da ? ";stroke-dasharray:" + da : "") + '"/>'; };
				var up = p[0] === p[2], body;
				if (e === "mix") { mix = true; body = ln(0, 0, 5, "rgba(128,128,128,.45)"); }
				else if (!e) body = ln(0, 0, 1, "#c4ccc7", "2 4");
				else { var c = "#" + e.c, w = { 1: 1.6, 2: 3, 3: 4.6 }[e.w] || 1.6; body = e.st === "double" ? ln(up ? -2 : 0, up ? 0 : -2, 1.5, c) + ln(up ? 2 : 0, up ? 0 : 2, 1.5, c) : ln(0, 0, w, c, /ash/.test(e.st) ? "9 5" : /dotted|hair/.test(e.st) ? "2 3" : ""); }
				out += '<g data-k="' + k + '" tabindex="0" role="button" aria-pressed="' + (e && e !== "mix" ? "true" : e ? "mixed" : "false") + '" aria-label="' + p[4] + '"><title>' + p[4] + "</title>" + ln(0, 0, 18, "transparent") + body + "</g>"; }
			svg.innerHTML = out; note2.textContent = mix ? "Wide grey = the cells differ there. It stays that way unless you click it." : "Click a line again to take it away.";
			[].forEach.call(d.querySelectorAll("[data-st]"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-st") === bdPen.st); }); [].forEach.call(d.querySelectorAll("[data-c]"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-c") === bdPen.c); });
			d.querySelector("#xl-bdc").value = "#" + bdPen.c.toLowerCase();
			if (focus) { var f = svg.querySelector('[data-k="' + focus + '"]'); if (f) f.focus(); }
		}
		function put(k, e) { if (!pos[k]) return; st[k] = e; touched[k] = true; }
		function flip(k) { var pen = bdLine(bdPen.st, bdPen.c), e = st[k]; put(k, e && e !== "mix" && e.st === pen.st && e.c === pen.c ? null : pen); paint(k); }
		function close() { d.remove(); document.removeEventListener("keydown", key, true); scroll.focus({ preventScroll: true }); }
		function key(e) {
			if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(); }
			var a = document.activeElement, k = a && a.getAttribute && a.getAttribute("data-k");
			if (k && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); flip(k); }
			else if (e.key === "Tab") { var f = [].slice.call(d.querySelectorAll("button:not([disabled]),input,[data-k]")), i = f.indexOf(a); e.preventDefault(); e.stopPropagation(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
			else if (!d.contains(a)) { e.preventDefault(); e.stopPropagation(); }
		}
		document.addEventListener("keydown", key, true);
		d.querySelector("#xl-bdc").addEventListener("input", function () { bdPen.c = this.value.slice(1).toUpperCase(); paint(); });
		d.addEventListener("click", function (e) {
			var t = e.target, b;
			if (t === d) return close();
			if ((b = t.closest("[data-st]"))) { bdPen.st = b.getAttribute("data-st"); return paint(); }
			if ((b = t.closest("[data-c]"))) { bdPen.c = b.getAttribute("data-c"); return paint(); }
			if ((b = t.closest("[data-k]"))) return flip(b.getAttribute("data-k"));
			if ((b = t.closest("[data-p]"))) { var w = b.getAttribute("data-p"), pen = w === "none" ? null : bdLine(bdPen.st, bdPen.c); (w === "out" ? ["t", "b", "l", "r"] : w === "in" ? ["h", "v"] : ["t", "b", "l", "r", "h", "v"]).forEach(function (k) { put(k, pen); }); return paint(); }
			if ((b = t.closest("[data-pw]"))) { if (b.getAttribute("data-pw") === "ok") { var o = {}; for (var k in touched) o[k] = st[k]; if (Object.keys(o).length) bdApply(o, "Borders"); } close(); }
		});
		paint(); d.querySelector('[data-st="' + bdPen.st + '"]').focus();
	}
	/* "Add or subtract time": for the selected cells, writes the formula (and shows it) or changes the cells themselves */
	var tmLast = { sign: -1, h: 1, mi: 0, d: 0, mo: 0, to: "f" };
	function timeDialog() {
		if (!wb || (editing && !commitEdit())) return;
		var R = selRect(), src = [], skipped = 0, dd = data();
		for (var dr = R.r1; dr <= R.r2; dr++) { var ar = actualRow(dr); if (ar == null || !dd[ar]) continue; for (var c = R.c1; c <= Math.min(R.c2, dd[ar].length - 1); c++) { var cl = getCell(ar, c), k = X.clockOf(cl); if (k) src.push({ r: ar, c: c, k: k, cell: cl }); else if (cl && disp(cl) !== "") skipped++; } }
		if (!src.length) { toast("Select the cell with the time or the date first, for example one with 4:20 PM."); return; }
		if (src.length > 20000) { toast("Select fewer cells: 20,000 at most."); return; }
		var wide = R.c2 - R.c1 + 1, free = R.c2 + 1;
		while (free < R.c2 + 200 && src.some(function (s) { var q = getCell(s.r, s.c - R.c1 + free); return q && (q.f || disp(q) !== ""); })) free++;
		var dates = src.some(function (s) { return s.k.date; }), d = document.createElement("div"), f0 = src[0];
		d.className = "xl-pwbg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "xl-tmt");
		var num = function (id, lab, v) { return '<label class="xl-tmn"><span>' + lab + '</span><input type="number" inputmode="numeric" min="0" max="99999" step="1" data-n="' + id + '" value="' + v + '"></label>'; };
		d.innerHTML = '<span class="mes-ptheme" hidden></span><form class="xl-pw xl-tm" autocomplete="off"><h3 id="xl-tmt">Add or subtract time</h3>' +
			'<p class="xl-pwf">' + esc(X.a1(f0.r, f0.c)) + " is " + esc(disp(f0.cell)) + (src.length > 1 ? ", and " + nf(src.length - 1) + " more" : "") + (skipped ? " (" + nf(skipped) + " without a time or date left out)" : "") + "</p>" +
			'<div class="xl-tms" role="group" aria-label="Add or subtract"><button type="button" data-s="1">+ Add</button><button type="button" data-s="-1">&minus; Subtract</button></div>' +
			'<div class="xl-tmg">' + (dates ? num("mo", "Months", tmLast.mo) + num("d", "Days", tmLast.d) : "") + num("h", "Hours", tmLast.h) + num("mi", "Minutes", tmLast.mi) + "</div>" +
			'<p class="xl-tmr" aria-live="polite"></p>' +
			'<label class="xl-tmo"><input type="radio" name="xl-tmto" value="f"> <span>Put a formula in <b>' + esc(X.a1(f0.r, f0.c - R.c1 + free)) + "</b>" + (src.length > 1 ? " and so on" : "") + '<small></small></span></label>' +
			'<label class="xl-tmo"><input type="radio" name="xl-tmto" value="v"> <span>Change ' + (src.length > 1 ? "the cells themselves" : "the cell itself") + "</span></label>" +
			'<p class="xl-pwhelp">Days between two dates: subtract one cell from the other, or use the <a href="https://mes.fm/days-between-dates-calculator" target="_blank" rel="noopener">Days Between Dates Calculator</a>.</p>' +
			'<div class="xl-pwbtns"><button type="button" class="xl-btn" data-pw="no">Cancel</button><button type="submit" class="xl-btn xl-btn--primary">OK</button></div></form>';
		$("xl").appendChild(d);
		var form = d.querySelector("form"), out = d.querySelector(".xl-tmr"), okb = d.querySelector("[type=submit]");
		function read() { var a = { sign: tmLast.sign, mo: 0, d: 0, h: 0, mi: 0 }; [].forEach.call(d.querySelectorAll("[data-n]"), function (i) { a[i.getAttribute("data-n")] = Math.max(0, Math.min(99999, Math.floor(+i.value || 0))); }); return a; }
		function shown(s, a) { var v = X.addSpan(s.k.v, s.k, a), z = X.spanFmt(s.k, a); return v < 0 || v >= 2958466 ? null : fmtNum(v, z); }
		function paint() {
			var a = read(), any = a.mo || a.d || a.h || a.mi, t = any ? shown(f0, a) : null, bad = any && src.some(function (s) { return shown(s, a) == null; });
			[].forEach.call(d.querySelectorAll("[data-s]"), function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-s") === tmLast.sign)); });
			[].forEach.call(d.querySelectorAll("[name=xl-tmto]"), function (i) { i.checked = i.value === tmLast.to; });
			out.innerHTML = !any ? "Type how much." : bad ? "That goes back before the first day a spreadsheet knows (1900)." : esc(disp(f0.cell)) + " &rarr; <b>" + esc(t) + "</b>";
			d.querySelector(".xl-tmo small").textContent = any ? "=" + X.spanFormula(X.a1(f0.r, f0.c), f0.k, a) : ""; okb.disabled = !any || !!bad;
		}
		function close() { d.remove(); document.removeEventListener("keydown", key, true); scroll.focus({ preventScroll: true }); }
		function key(e) {
			if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return close(); }
			var a = document.activeElement;
			if (e.key === "Tab") { var f = [].slice.call(d.querySelectorAll("button:not([disabled]),input,a[href]")), i = f.indexOf(a); e.preventDefault(); e.stopPropagation(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
			else if (!d.contains(a)) { e.preventDefault(); e.stopPropagation(); }
		}
		document.addEventListener("keydown", key, true);
		d.addEventListener("click", function (e) { var b; if (e.target === d || e.target.closest("[data-pw]")) return close(); if ((b = e.target.closest("[data-s]"))) { tmLast.sign = +b.getAttribute("data-s"); paint(); } });
		d.addEventListener("input", function (e) { if (e.target.name === "xl-tmto") tmLast.to = e.target.value; paint(); });
		form.addEventListener("submit", function (e) {
			e.preventDefault(); if (okb.disabled) return;
			var a = read(), ch = [], f = tmLast.to === "f"; ["mo", "d", "h", "mi"].forEach(function (k) { if (d.querySelector('[data-n="' + k + '"]')) tmLast[k] = a[k]; });
			close();
			src.forEach(function (s) { var c2 = f ? s.c - R.c1 + free : s.c; ch.push(f ? { r: s.r, c: c2, text: "=" + X.spanFormula(X.a1(s.r, s.c), s.k, a), z: X.spanFmt(s.k, a) } : { r: s.r, c: c2, text: String(X.addSpan(s.k.v, s.k, a)), z: X.spanFmt(s.k, a) }); });
			setCells(ch, a.sign < 0 ? "Subtract time" : "Add time");
			if (f && src.length === 1) select(sel.ar, free);
		});
		paint(); var h = d.querySelector('[data-n="h"]'); h.focus(); h.select();
	}
	// more / fewer decimals in a number format (General: from the value's own decimals)
	function decZ(z, v, delta) {
		if (!z || z === "General") {
			var n = typeof v === "number" && isFinite(v) ? (String(+v.toPrecision(12)).split(".")[1] || "").length : 0;
			n = Math.max(0, n + delta); return n ? "0." + new Array(n + 1).join("0") : "0";
		}
		return z.split(";").map(function (sec) {
			var out = "", q = false, done = false;
			// only the first number in each part (outside quotes / [brackets]) changes
			var re = /("[^"]*"|\[[^\]]*\]|\\.)|([#0?,]*[0#?](?:\.[0#?]*)?)/g, m, last = 0;
			while ((m = re.exec(sec))) {
				if (m[1] || done) continue;
				var num = m[2], dot = num.indexOf("."), rep2;
				if (delta > 0) rep2 = dot >= 0 ? num + "0" : num + ".0";
				else rep2 = dot < 0 ? num : (num.length - dot - 1 > 1 ? num.slice(0, -1) : num.slice(0, dot));
				out += sec.slice(last, m.index) + rep2; last = m.index + num.length; done = true;
			}
			return out + sec.slice(last);
		}).join(";");
	}
	function setNumFmt(z, label) {
		fmtApply(label || "Number format", function (nw) {
			if (z === "General" && !nw.xz) delete nw.z; else nw.z = z;
		});
	}
	function clearFormats() {
		var pk = !!pkgOf();
		fmtApply("Clear formats", function (nw) {
			delete nw.ml; delete nw.s; delete nw.z; delete nw.xz;
			if (pk) nw.xs = 0; else delete nw.xs;
			if (nw.t === "z" && !nw.f) { delete nw.xs; return; }
		});
	}
	// Merge & Centre: the selected cells become one (only the top-left value is kept, like Excel); on a merged cell: unmerge
	function mergeToggle() {
		if (!wb) return; if (editing && !commitEdit()) return;
		if (isSF()) { toast("Clear the sort / filter view first: merging needs the rows in their own order."); return; }
		var R = selRect(), a1 = actualRow(R.r1), a2 = actualRow(R.r2), cur = a1 != null ? mergeAt(actualRow(sel.ar), sel.ac) : null;
		if (a1 == null || a2 == null) return;
		var g = { s: { r: Math.min(a1, a2), c: R.c1 }, e: { r: Math.max(a1, a2), c: R.c2 } };
		var hits = (ws()["!merges"] || []).filter(function (m) { return !(m.e.r < g.s.r || m.s.r > g.e.r || m.e.c < g.s.c || m.s.c > g.e.c); });
		if (cur || (hits.length && g.s.r === g.e.r && g.s.c === g.e.c)) {
			struct("Unmerge cells", function () { var w = ws(); w["!merges"] = (w["!merges"] || []).filter(function (m) { return hits.indexOf(m) < 0 && m !== cur; }); delete w["!mesmerge"]; return []; }, true);
			toast("Unmerged."); return;
		}
		if (g.s.r === g.e.r && g.s.c === g.e.c) { toast("Select two or more cells to merge them."); return; }
		var lost = 0, d = data();
		for (var r = g.s.r; r <= g.e.r; r++) for (var c = g.s.c; c <= g.e.c; c++) { if (r === g.s.r && c === g.s.c) continue; var cl = d[r] && d[r][c]; if (cl && cl.t !== "z") lost++; }
		struct("Merge & centre", function () {
			var w = ws(), dd = data(), changed = [];
			w["!merges"] = (w["!merges"] || []).filter(function (m) { return hits.indexOf(m) < 0; }).concat([g]); delete w["!mesmerge"];
			for (var r2 = g.s.r; r2 <= g.e.r; r2++) for (var c2 = g.s.c; c2 <= g.e.c; c2++) {
				var cl2 = dd[r2] && dd[r2][c2];
				if (r2 === g.s.r && c2 === g.s.c) { var tl = cl2 ? Object.assign({}, cl2) : { t: "z" }; tl.ml = Object.assign({}, tl.ml || {}, { ha: "center", vaAlign: (tl.ml && tl.ml.vaAlign) || "center" }); if (!dd[r2]) dd[r2] = []; dd[r2][c2] = tl; continue; }
				if (cl2 && cl2.t !== "z") { var st = { t: "z" }; if (cl2.xs != null) { st.xs = cl2.xs; st.xz = cl2.xz; } if (cl2.ml) st.ml = cl2.ml; if (cl2.z) st.z = cl2.z; dd[r2][c2] = st; changed.push({ si: si, r: r2, c: c2 }); }
			}
			return changed;
		}, true);
		toast(lost ? "Merged. Only the top-left value was kept (Ctrl+Z brings the others back)." : "Merged and centred.");
	}
	/* Format Painter: click = paint once, double-click = stays on until Esc (or a click on the button) */
	function painterPick(sticky) {
		if (!wb) return; if (editing && !commitEdit()) return;
		var R = selRect(), h = Math.min(50, R.r2 - R.r1 + 1), w = Math.min(50, R.c2 - R.c1 + 1), g = [];
		for (var i = 0; i < h; i++) {
			var ar = actualRow(R.r1 + i), row = [];
			for (var j = 0; j < w; j++) {
				var cl = ar == null ? null : getCell(ar, R.c1 + j), z = cl ? cl.z || cl.xz : null;
				row.push({ xs: xsOf(cl, ar, R.c1 + j), xz: cl && cl.xz || null, z: z || null, ml: cl && cl.ml ? JSON.parse(JSON.stringify(cl.ml)) : null, s: cl && cl.s || null });
			}
			g.push(row);
		}
		painter = { g: g, h: h, w: w, sticky: !!sticky };
		root.classList.add("xl-painting"); fmtState();
		toast(sticky ? "Format Painter stays on: click or drag over cells to paint. Esc (or the brush) stops." : "Now click or drag over the cells to paint the formatting on.");
	}
	function painterOff() { painter = null; root.classList.remove("xl-painting"); fmtState(); }
	function painterApply() {
		var P = painter; if (!P) return;
		var R0 = selRect();
		if (R0.r1 === R0.r2 && R0.c1 === R0.c2 && (P.h > 1 || P.w > 1)) { sel.ar = R0.r1; sel.ac = R0.c1; sel.fr = Math.min(NR - 1, R0.r1 + P.h - 1); sel.fc = R0.c1 + P.w - 1; clampSel(); }
		var pk = !!pkgOf(), big = 0;
		P.g.forEach(function (row) { row.forEach(function (c) { if (c.ml && c.ml.sz > big) big = c.ml.sz; }); });
		fmtApply("Format Painter", function (nw, x) {
			var src = P.g[(x.dr - x.R.r1) % P.h][(x.c - x.R.c1) % P.w];
			delete nw.ml; delete nw.s;
			if (src.ml) nw.ml = JSON.parse(JSON.stringify(src.ml));
			if (src.s) nw.s = src.s;
			if (pk || src.xs) nw.xs = src.xs || 0; else delete nw.xs;
			if (src.xz) nw.xz = src.xz; else delete nw.xz;
			if (src.z) nw.z = src.z; else delete nw.z;
		}, big > 11 ? { rows: growRows(big) } : null);
		if (!P.sticky) painterOff(); else fmtState();
	}
	/* colour palette (font colour / fill) */
	function tintHex(h, t) { var n = parseInt(h, 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, f = function (v) { return Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t)); }; return [f(r), f(g), f(b)].map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("").toUpperCase(); }
	var PAL_BASE = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"], PAL_STD = ["C00000", "FF0000", "FFC000", "FFFF00", "92D050", "00B050", "00B0F0", "0070C0", "002060", "7030A0"];
	var palFor = null;
	function palOpen(kind, btn) {
		if (palFor === kind && !fPal.hidden) { palClose(); return; }
		palFor = kind;
		var sw = function (h) { return '<button type="button" class="xl-sw" data-col="' + h + '" style="background:#' + h + '" title="#' + h + '" aria-label="#' + h + '"></button>'; };
		var rows = [PAL_BASE], tints = [0.8, 0.6, 0.4, -0.25, -0.5];
		tints.forEach(function (t) { rows.push(PAL_BASE.map(function (h) { return h === "FFFFFF" ? tintHex("FFFFFF", -[0.05, 0.15, 0.25, 0.35, 0.5][tints.indexOf(t)]) : h === "000000" ? tintHex("000000", [0.5, 0.35, 0.25, 0.15, 0.05][tints.indexOf(t)]) : tintHex(h, t); })); });
		fPal.innerHTML = '<button type="button" class="xl-palauto" data-col="">' + (kind === "fill" ? "No fill" : "Automatic") + "</button>" +
			'<div class="xl-palh">Theme colours</div><div class="xl-palg">' + rows.map(function (r) { return r.map(sw).join(""); }).join("") + "</div>" +
			'<div class="xl-palh">Standard colours</div><div class="xl-palg">' + PAL_STD.map(sw).join("") + "</div>" +
			'<label class="xl-palmore">More colours… <input type="color" id="xl-palin" value="#' + fCols[kind] + '"></label>';
		btn.parentNode.appendChild(fPal); fPal.style.left = ""; fPal.style.right = ""; fPal.hidden = false; btn.setAttribute("aria-expanded", "true");
		var pr = fPal.getBoundingClientRect(), ar0 = app.getBoundingClientRect(); if (pr.right > ar0.right - 4) { fPal.style.left = "auto"; fPal.style.right = "0"; }
		var f = fPal.querySelector(".xl-sw"); if (f) f.focus();
		$("xl-palin").addEventListener("change", function () { palPick(this.value.slice(1).toUpperCase()); });
	}
	function palClose() { if (fPal) fPal.hidden = true; palFor = null; [].forEach.call(fbar.querySelectorAll("[data-pal]"), function (b) { b.setAttribute("aria-expanded", "false"); }); }
	function palPick(h) {
		var kind = palFor; palClose(); if (!kind) return;
		if (h) fCols[kind] = h;
		applyColour(kind, h || null);
	}
	function applyColour(kind, h) {
		if (kind === "fill") fmtApply(h ? "Fill colour" : "No fill", function (nw) { setMl(nw, { fill: h ? { c: h } : false }); });
		else fmtApply(h ? "Font colour" : "Automatic font colour", function (nw) { setMl(nw, { color: h || false }); });
		fmtState();
	}
	if (fbar) {
		var ff = $("xl-ffont"); ff.innerHTML = FONTS.map(function (f) { return '<option value="' + esc(f) + '" style="font-family:\'' + esc(f) + '\'">' + esc(f) + "</option>"; }).join("");
		ff.addEventListener("change", function () { var v = ff.value; fmtApply("Font " + v, function (nw) { setMl(nw, { font: v }); }); scroll.focus({ preventScroll: true }); });
		var fsz = $("xl-fsz");
		fsz.addEventListener("change", function () { var v = parseFloat(fsz.value); if (v > 0) setSize(v); });
		fsz.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var v = parseFloat(fsz.value); if (v > 0) setSize(v); scroll.focus({ preventScroll: true }); } else if (e.key === "Escape") { fmtState(); scroll.focus({ preventScroll: true }); } });
		$("xl-fnf").addEventListener("change", function () { var o = this.options[this.selectedIndex]; setNumFmt(this.value, "Format: " + (o ? o.textContent : this.value)); scroll.focus({ preventScroll: true }); });
		$("xl-bdmenu").innerHTML = BDP.map(function (p) { return p === "-" ? '<hr class="xl-bdhr">' : '<button type="button" role="menuitem" data-bd="' + p[0] + '">' + bdPic(p[2]) + "<b>" + p[1] + "</b></button>"; }).join("") + '<hr class="xl-bdhr"><button type="button" role="menuitem" data-bd="more">' + bdPic({ t: "thick", v: "thin", b: "dbl" }) + "<b>Your own borders&hellip;</b><small>Line, colour and which sides</small></button>";
		menu($("xl-bdbtn"), $("xl-bdmenu"));
		$("xl-bdmenu").addEventListener("click", function (e) { var b = e.target.closest("[data-bd]"); if (!b) return; closeMenus(); if (b.getAttribute("data-bd") === "more") return bdDialog(); setBorder(b.getAttribute("data-bd")); scroll.focus({ preventScroll: true }); });
		fbar.addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); });   // the grid keeps the keyboard
		fbar.addEventListener("click", function (e) {
			var pb = e.target.closest("[data-pal]"); if (pb) { e.stopPropagation(); if (wb) palOpen(pb.getAttribute("data-pal"), pb); return; }
			var sw = e.target.closest("[data-col]"); if (sw && fPal.contains(sw)) { palPick(sw.getAttribute("data-col")); scroll.focus({ preventScroll: true }); return; }
			var b = e.target.closest("[data-fx]"); if (!b || !wb) return;
			var a = b.getAttribute("data-fx"), L = curLook(), bf = baseFont(), cell = getCell(actualRow(sel.ar), sel.ac);
			if (a === "b") fmtToggle("b", "Bold"); else if (a === "i") fmtToggle("i", "Italic"); else if (a === "u") fmtToggle("u", "Underline"); else if (a === "s") fmtToggle("s", "Strikethrough");
			else if (a === "wrap") fmtToggle("wrap", "Wrap text");
			else if (a.indexOf("ha:") === 0) { var hv = a.slice(3), hon = L.ha !== hv; fmtApply(hon ? "Align " + hv : "Align as general", function (nw) { setMl(nw, { ha: hon ? hv : "general" }); }); }
			else if (a.indexOf("va:") === 0) { var vv = a.slice(3); fmtApply("Vertical align " + vv, function (nw) { setMl(nw, { vaAlign: vv }); }); }
			else if (a === "szup" || a === "szdn") { var SZ = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72], cur = L.sz || bf.sz, nx = a === "szup" ? SZ.filter(function (v) { return v > cur; })[0] : SZ.filter(function (v) { return v < cur; }).pop(); if (nx) setSize(nx); }
			else if (a === "color" || a === "fill") applyColour(a, fCols[a]);
			else if (a === "merge") mergeToggle();
			else if (a === "cur") setNumFmt('"$"#,##0.00', "Currency format");
			else if (a === "pct") setNumFmt("0%", "Percent format");
			else if (a === "comma") setNumFmt("#,##0.00", "Thousands separator");
			else if (a === "dec+" || a === "dec-") { var nz = decZ(zOf(cell), cell && cell.v, a === "dec+" ? 1 : -1); setNumFmt(nz, a === "dec+" ? "More decimals" : "Fewer decimals"); }
			else if (a === "clear") clearFormats();
			scroll.focus({ preventScroll: true });
		});
		$("xl-painter").addEventListener("click", function (e) {
			if (!wb) return;
			if (e.detail >= 2) { if (painter) { painter.sticky = true; fmtState(); toast("Format Painter stays on: click or drag over cells to paint. Esc (or the brush) stops."); } else painterPick(true); return; }
			if (painter) painterOff(); else painterPick(false);
			scroll.focus({ preventScroll: true });
		});
		document.addEventListener("click", function (e) { if (!fPal.hidden && !e.target.closest("#xl-pal") && !e.target.closest("[data-pal]")) palClose(); });
		fPal.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); palClose(); scroll.focus({ preventScroll: true }); } });
	}

	/* ---------- internal clipboard (copy / cut / paste keep formulas and formats; relative references shift like Excel) ---------- */
	function isDateZ(z) { return !!(z && /[dy]/i.test(String(z).replace(/"[^"]*"/g, "")) && !/\[/.test(z)); }
	function cloneFor(cell, dr, dc) {
		if (!cell) return undefined;
		var n = Object.assign({}, cell); delete n.w; delete n.sp;
		if (n.f) { n.f = X.shiftFormula(n.f, dr, dc); n.t = n.t === "e" ? "n" : n.t; }
		return n;
	}
	function setCellObjs(list, label) {
		var s = si, ch = [];
		list.forEach(function (x) { var b = getCell(x.r, x.c); if (!b && !x.a) return; ch.push({ r: x.r, c: x.c, b: b, a: x.a }); });
		if (!ch.length) return;
		var res = writeCells(s, ch, "a");
		pushUndo(growOp({ k: "cells", si: s, ch: ch, label: label }));
		afterChange(ch.some(function (x) { return x.r >= nRows || x.c >= nCols; }) || ch.some(function (x) { return !x.a; }) || !!(res && res.spilled && res.spilled.length));
	}
	function doCopy(cut) {
		if (!wb) return null;
		var R = selRect(), r2 = Math.min(R.r2, Math.max(dataN() - 1, R.r1)), c2 = Math.min(R.c2, Math.max(nCols - 1, R.c1));
		if ((r2 - R.r1 + 1) * (c2 - R.c1 + 1) > 500000) { toast("That is too many cells to copy at once."); return null; }
		var ars = [], cells = [], tsv = [], htm = [];
		for (var r = R.r1; r <= Math.max(r2, R.r1); r++) {
			var ar = actualRow(r), row = ar == null ? null : data()[ar], cr = [], tr = [], hr = [];
			for (var c = R.c1; c <= c2; c++) {
				var cell = row ? row[c] : undefined, t = disp(cell), css = "";
				try { var sa = cell ? styleAt(ar, c, cell) : null; css = sa && sa.css && sa.css.css || ""; } catch (e) { css = ""; }
				cr.push(cell ? Object.assign({}, cell) : undefined); tr.push(t); hr.push({ text: t, css: css, num: !!(cell && cell.t === "n") });
			}
			ars.push(ar); cells.push(cr); tsv.push(tr); htm.push(hr);
		}
		var text = X.toDelimited(tsv, "\t", "\n");
		clip = { si: si, ar: ars, c1: R.c1, c2: c2, cells: cells, text: text, cut: !!cut };
		render();
		return { text: text, html: X.htmlTable(htm) };
	}
	function clipSame(text) { return !!clip && String(text).replace(/\r?\n$/, "") === clip.text.replace(/\r?\n$/, ""); }
	function pasteInternal() {
		var R = selRect(), h = clip.ar.length, w = clip.c2 - clip.c1 + 1;
		var tr = R.r2 - R.r1 + 1, tc = R.c2 - R.c1 + 1;
		var nH = !clip.cut && tr > h && tr % h === 0 ? tr : h, nW = !clip.cut && tc > w && tc % w === 0 ? tc : w;
		if (nH * nW > 300000) { toast("That is too much to paste at once (" + nf(nH * nW) + " cells)."); return; }
		var t0 = actualRow(R.r1); if (t0 == null) return;
		if (clip.cut) return pasteCut(R, t0);
		var list = [], cutShort = false;
		for (var i = 0; i < nH; i++) {
			var trow = actualRow(R.r1 + i); if (trow == null) { cutShort = true; break; }
			for (var j = 0; j < nW; j++) {
				var sr = clip.ar[i % h], sc = clip.c1 + (j % w), tcol = R.c1 + j;
				if (sr == null) continue;
				list.push({ r: trow, c: tcol, a: cloneFor(clip.cells[i % h][j % w], trow - sr, tcol - sc) });
			}
		}
		try { setCellObjs(list, "Paste"); } catch (err) { note(esc(err.message), true); return; }
		sel.fr = Math.min(NR - 1, R.r1 + nH - 1); sel.fc = R.c1 + nW - 1; clampSel(); showActive(); render();
		if (cutShort) note("Only the rows showing in the sorted / filtered view were filled.");
	}
	function pasteCut(R, t0) {
		var srcName = wb.SheetNames[clip.si], dstName = wb.SheetNames[si], h = clip.ar.length, w = clip.c2 - clip.c1 + 1;
		var a0 = clip.ar[0], dr = t0 - a0, dc = R.c1 - clip.c1;
		var g = { s: { r: Math.min.apply(null, clip.ar), c: clip.c1 }, e: { r: Math.max.apply(null, clip.ar), c: clip.c2 } }, from = { sheet: srcName, g: g };
		var s0 = clip.si, dst = si;
		struct("Move cells", function () {
			addOp({ t: "move", from: from, dr: dr, dc: dc, to: dstName });
			var changed = [];
			// references (anywhere in the book) to cells that are moving follow them
			wb.SheetNames.forEach(function (n, s) {
				var d = wb.Sheets[n]["!data"] || [];
				for (var r = 0; r < d.length; r++) { var row = d[r]; if (!row) continue; for (var c = 0; c < row.length; c++) { var cell = row[c]; if (!cell || !cell.f) continue; var f2 = X.moveRefs(cell.f, from, dr, dc, n, dstName); if (f2 !== cell.f) { var nc = Object.assign({}, cell, { f: f2 }); delete nc.w; row[c] = nc; changed.push({ si: s, r: r, c: c }); } } }
			});
			var sd = wb.Sheets[srcName]["!data"] || (wb.Sheets[srcName]["!data"] = []), dd = wb.Sheets[dstName]["!data"] || (wb.Sheets[dstName]["!data"] = []), moved = [];
			for (var i = 0; i < h; i++) { var sr = clip.ar[i]; for (var j = 0; j < w; j++) { var cc = clip.c1 + j, cell2 = sd[sr] && sd[sr][cc]; moved.push({ r: sr + dr, c: cc + dc, cell: cell2 ? Object.assign({}, cell2) : undefined }); if (sd[sr]) sd[sr][cc] = undefined; changed.push({ si: s0, r: sr, c: cc }); } }
			moved.forEach(function (m) { if (m.cell) { delete m.cell.w; delete m.cell.sp; } if (!dd[m.r]) dd[m.r] = []; dd[m.r][m.c] = m.cell; changed.push({ si: dst, r: m.r, c: m.c }); });
			return changed;
		}, true);
		clip = null;
		sel.ar = Math.max(minRow(), R.r1); sel.ac = R.c1; sel.fr = Math.min(NR - 1, R.r1 + h - 1); sel.fc = R.c1 + w - 1; clampSel(); showActive(); render();
	}

	/* ---------- fill handle, Ctrl+D / Ctrl+R ---------- */
	function seriesVals(cells, n) {
		var src = cells.map(function (c) {
			if (!c) return { v: null };
			if (c.t === "n" && typeof c.v === "number") return { v: c.v, date: isDateZ(c.z) };
			if ((c.t === "s" || c.t === "str") && c.v != null) return { v: String(c.v) };
			if (c.t === "b") return { v: !!c.v };
			return { v: null };
		});
		if (src.some(function (x) { return x.v === null; })) return null;
		return X.fillSeries(src, n, {});
	}
	function fromVal(base, r) {
		var n = Object.assign({}, base || {}); delete n.f; delete n.w; delete n.sp; delete n.da; delete n.v; delete n.t;
		if (typeof r.v === "number") { n.t = "n"; n.v = r.v; } else if (typeof r.v === "boolean") { n.t = "b"; n.v = r.v; } else { n.t = "s"; n.v = String(r.v); }
		return n;
	}
	// R: selection (display rows); dir d / u / r / l; n = how many cells to add beyond it; copy = copy instead of making a series
	function fillCells(R, dir, n, copy, label) {
		var vert = dir === "d" || dir === "u", fwd = dir === "d" || dir === "r", ch = [], rows = [];
		for (var r = R.r1; r <= R.r2; r++) rows.push(actualRow(r));
		var nLines = vert ? R.c2 - R.c1 + 1 : rows.length, m = vert ? rows.length : R.c2 - R.c1 + 1;
		for (var L = 0; L < nLines; L++) {
			var src = [], pos = [];
			for (var i = 0; i < m; i++) { var ar = vert ? rows[i] : rows[L], c = vert ? R.c1 + L : R.c1 + i; if (ar == null) continue; src.push(getCell(ar, c)); pos.push({ r: ar, c: c }); }
			if (!src.length) continue;
			m = src.length;
			var ord = fwd ? src.slice() : src.slice().reverse(), ordPos = fwd ? pos : pos.slice().reverse();
			var hasF = ord.some(function (x) { return x && x.f; }), vals = !hasF && !copy ? seriesVals(ord, n) : null;
			for (var k = 0; k < n; k++) {
				var tr, tc;
				if (vert) { tc = R.c1 + L; tr = actualRow(fwd ? R.r2 + 1 + k : R.r1 - 1 - k); } else { tr = rows[L]; tc = fwd ? R.c2 + 1 + k : R.c1 - 1 - k; }
				if (tr == null || tr < 0 || tc < 0 || tc >= 16384) continue;
				var q = k % m, a = vals ? fromVal(ord[q], vals[k]) : cloneFor(ord[q], tr - ordPos[q].r, tc - ordPos[q].c);
				ch.push({ r: tr, c: tc, a: a });
			}
		}
		if (!ch.length) return false;
		try { setCellObjs(ch, label || "Fill"); } catch (err) { note(esc(err.message), true); return false; }
		return true;
	}
	function fillDown(copy) {
		var R = selRect(); if (!wb) return;
		if (R.r2 > R.r1) fillCells({ r1: R.r1, r2: R.r1, c1: R.c1, c2: R.c2 }, "d", R.r2 - R.r1, true, "Fill down");
		else if (R.r1 > minRow()) fillCells({ r1: R.r1 - 1, r2: R.r1 - 1, c1: R.c1, c2: R.c2 }, "d", 1, true, "Fill down");
		render(); void copy;
	}
	function fillRight() {
		var R = selRect(); if (!wb) return;
		if (R.c2 > R.c1) fillCells({ r1: R.r1, r2: R.r2, c1: R.c1, c2: R.c1 }, "r", R.c2 - R.c1, true, "Fill right");
		else if (R.c1 > 0) fillCells({ r1: R.r1, r2: R.r2, c1: R.c1 - 1, c2: R.c1 - 1 }, "r", 1, true, "Fill right");
		render();
	}
	function fillTarget(p) {
		var R = fillDrag.R, dv = p.dr > R.r2 ? p.dr - R.r2 : p.dr < R.r1 ? p.dr - R.r1 : 0, dh = p.c > R.c2 ? p.c - R.c2 : p.c < R.c1 ? p.c - R.c1 : 0;
		if (!dv && !dh) return { dir: null, n: 0, prev: null };
		if (Math.abs(dv) >= Math.abs(dh) * (dh ? 1 : 1) && dv) return dv > 0 ? { dir: "d", n: dv, prev: { r1: R.r1, r2: R.r2 + dv, c1: R.c1, c2: R.c2 } } : { dir: "u", n: -dv, prev: { r1: R.r1 + dv, r2: R.r2, c1: R.c1, c2: R.c2 } };
		return dh > 0 ? { dir: "r", n: dh, prev: { r1: R.r1, r2: R.r2, c1: R.c1, c2: R.c2 + dh } } : { dir: "l", n: -dh, prev: { r1: R.r1, r2: R.r2, c1: R.c1 + dh, c2: R.c2 } };
	}
	grid.addEventListener("pointerdown", function (e) {
		if (!wb || e.button > 0) return;
		var dvb = e.target.closest && e.target.closest(".xl-dvb");
		if (dvb) { e.preventDefault(); e.stopPropagation(); if (dvEl && !dvEl.hidden) dvHide(); else dvOpen(); return; }
		var tf = e.target.closest && e.target.closest(".xl-tfb");
		if (tf) { e.preventDefault(); e.stopPropagation(); if (editing && !commitEdit()) return; tfMenu(tf); return; }
		var fh = e.target.closest && e.target.closest(".xl-fh");
		if (fh) {
			e.preventDefault(); e.stopPropagation();
			fillDrag = { R: selRect(), prev: null, dir: null, n: 0 };
			try { fh.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
			var mv = function (ev) {
				var rect = scroll.getBoundingClientRect();
				if (ev.clientY > rect.bottom - 6) scroll.scrollTop += RH; else if (ev.clientY < rect.top + 6) scroll.scrollTop -= RH;
				if (ev.clientX > rect.right - 6) scroll.scrollLeft += 40; else if (ev.clientX < rect.left + 6) scroll.scrollLeft -= 40;
				var t = fillTarget(hitCell(ev, scroll)); fillDrag.dir = t.dir; fillDrag.n = t.n; fillDrag.prev = t.prev; render();
			};
			var up = function (ev) {
				document.removeEventListener("pointermove", mv); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up);
				var fd = fillDrag; if (fd && !fd.dir && ev.type === "pointerup") { var t2 = fillTarget(hitCell(ev, scroll)); fd.dir = t2.dir; fd.n = t2.n; fd.prev = t2.prev; } fillDrag = null;
				if (fd && fd.dir && fd.n > 0 && ev.type === "pointerup") {
					if (fillCells(fd.R, fd.dir, fd.n, ev.ctrlKey || ev.metaKey)) { var p = fd.prev; sel.ar = p.r1; sel.fr = p.r2; sel.ac = p.c1; sel.fc = p.c2; sel.mode = ""; clampSel(); showActive(); }
				}
				render();
			};
			document.addEventListener("pointermove", mv); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
		}
	}, true);
	grid.addEventListener("dblclick", function (e) {
		var fh = e.target.closest && e.target.closest(".xl-fh"); if (!fh || !wb) return;
		e.preventDefault(); e.stopPropagation();
		var R = selRect(), nc = R.c1 > 0 ? R.c1 - 1 : R.c2 + 1, n = 0;
		for (var dr = R.r2 + 1; dr < NR && n < 100000; dr++) { var ar = actualRow(dr); var cl = ar == null ? null : getCell(ar, nc); if (!cl || cl.t === "z" || disp(cl) === "") break; n++; }
		if (n > 0 && fillCells(R, "d", n, false)) { sel.fr = R.r2 + n; clampSel(); showActive(); render(); }
	}, true);

	/* ---------- Excel tables (Insert > Table): banded rows, header sort / filter buttons ---------- */
	function myTables(w) { w = w || ws(); return w["!mestables"] || (w["!mestables"] = []); }
	function tableEls(t) { if (!t.els) { var p = pkgOf(); t.els = O.tableElements(t, p ? p.styles : null, p ? p.theme : null) || null; } return t.els; }
	// a table made here, or one from the file (file tables carry their own autoFilter: Excel shows header arrows only then)
	function tableAt(ar, c) {
		var l = ws()["!mestables"], i, t;
		if (l) for (i = 0; i < l.length; i++) { t = l[i]; if (ar >= t.g.s.r && ar <= t.g.e.r && c >= t.g.s.c && c <= t.g.e.c) return t; }
		var x = sx(), fl = x && x.tables;
		if (fl) for (i = 0; i < fl.length; i++) { t = fl[i]; if (ar >= t.g.s.r && ar <= t.g.e.r && c >= t.g.s.c && c <= t.g.e.c) { if (t.filterBtn == null) t.filterBtn = t.filter !== false; return t; } }
		return null;
	}
	function allTables() {
		var out = [];
		wb.SheetNames.forEach(function (n) {
			var w = wb.Sheets[n], x = sx(w);
			(x && x.tables || []).forEach(function (t) { out.push({ name: t.name, sheet: n, g: t.g, header: t.header, totals: t.totals, cols: t.columns || [] }); });
			(w["!mestables"] || []).forEach(function (t) { out.push({ name: t.name, sheet: n, g: t.g, header: t.header, totals: t.totals, cols: t.columns || [] }); });
		});
		return out;
	}
	var calcTables = function () { return allTables(); };
	var bookNames = function () {
		var o = {}, nm = wb && wb.Workbook && wb.Workbook.Names || [];
		nm.forEach(function (n) { if (n && n.Name && n.Ref && n.Sheet == null) o[String(n.Name).toUpperCase()] = n.Ref; });
		return o;
	};
	// the block of filled cells around (r, c) (what Excel selects for a one-cell selection)
	function region(r, c) {
		var d = data(), has = function (rr, cc) { var cl = d[rr] && d[rr][cc]; return !!(cl && cl.t !== "z" && disp(cl) !== ""); };
		var r1 = r, r2 = r, c1 = c, c2 = c, grew = true, guard = 0;
		while (grew && guard++ < 500) {
			grew = false;
			var rowHas = function (rr) { for (var cc = c1 - 1; cc <= c2 + 1; cc++) if (cc >= 0 && has(rr, cc)) return true; return false; };
			var colHas = function (cc) { for (var rr = r1 - 1; rr <= r2 + 1; rr++) if (rr >= 0 && has(rr, cc)) return true; return false; };
			if (r1 > 0 && rowHas(r1 - 1)) { r1--; grew = true; }
			if (r2 + 1 < nRows && rowHas(r2 + 1)) { r2++; grew = true; }
			if (c1 > 0 && colHas(c1 - 1)) { c1--; grew = true; }
			if (c2 + 1 < nCols && colHas(c2 + 1)) { c2++; grew = true; }
		}
		return { s: { r: r1, c: c1 }, e: { r: r2, c: c2 } };
	}
	function selGrid() {
		var R = selRect(), a = actualRow(R.r1), b = actualRow(Math.min(R.r2, Math.max(dataN() - 1, R.r1)));
		if (a == null || b == null) return null;
		var g = { s: { r: Math.min(a, b), c: R.c1 }, e: { r: Math.max(a, b), c: Math.min(R.c2, Math.max(nCols - 1, R.c1)) } };
		if (g.s.r === g.e.r && g.s.c === g.e.c) { var cl = getCell(g.s.r, g.s.c); if (!cl || cl.t === "z") return null; g = region(g.s.r, g.s.c); }
		return g;
	}
	function insertTable() {
		if (!wb) return;
		var g = selGrid();
		if (!g || g.e.r === g.s.r) { toast("Select the cells for the table first (a header row and at least one row of data)."); return; }
		var clash = (ws()["!mestables"] || []).some(function (t) { return !(g.e.r < t.g.s.r || g.s.r > t.g.e.r || g.e.c < t.g.s.c || g.s.c > t.g.e.c); });
		if (clash) { toast("Those cells are already in a table."); return; }
		var names = {}; allTables().forEach(function (t) { names[String(t.name).toLowerCase()] = 1; });
		var k = 1; while (names["table" + k]) k++;
		var id = 1; wb.SheetNames.forEach(function (n) { (wb.Sheets[n]["!mestables"] || []).forEach(function (t) { id = Math.max(id, t.id + 1); }); });
		struct("Insert table", function () {
			var d = data(), texts = [], c;
			for (c = g.s.c; c <= g.e.c; c++) texts.push(disp(d[g.s.r] && d[g.s.r][c]));
			var cols = O.tableColNames(texts), changed = [];
			if (!d[g.s.r]) d[g.s.r] = [];
			cols.forEach(function (nm, i) { var cc = g.s.c + i, old = d[g.s.r][cc]; if (!old || old.t === "n" || disp(old) !== nm) { d[g.s.r][cc] = Object.assign({}, old || {}, { t: "s", v: nm }); delete d[g.s.r][cc].w; delete d[g.s.r][cc].f; changed.push({ si: si, r: g.s.r, c: cc }); } });
			myTables().push({ id: id, name: "Table" + k, g: { s: { r: g.s.r, c: g.s.c }, e: { r: g.e.r, c: g.e.c } }, header: true, totals: false, style: "TableStyleMedium2", rowStripes: true, colStripes: false, firstCol: false, lastCol: false, columns: cols, cols: cols });
			return changed;
		}, true);
		toast("Made Table" + k + ". Use the arrows in the header row to sort it.");
	}
	function sortTable(t, c, dir) {
		var first = t.g.s.r + (t.header ? 1 : 0), last = t.g.e.r - (t.totals ? 1 : 0);
		if (last <= first) return;
		struct("Sort table", function () {
			dropNewRows();
			var d = data(), rows = [], changed = [], i;
			for (i = first; i <= last; i++) rows.push({ i: i, row: d[i] ? d[i].slice() : [], key: X.cellValue(d[i] ? d[i][c] : undefined) });
			var rank = function (v) { return v == null || v === "" ? 3 : typeof v === "number" ? 0 : typeof v === "boolean" ? 2 : 1; };
			rows.sort(function (a, b) {
				var ra = rank(a.key), rb = rank(b.key); if (ra === 3 || rb === 3) return ra === rb ? a.i - b.i : ra === 3 ? 1 : -1;
				if (ra !== rb) return ra - rb;
				var cmp = ra === 1 ? String(a.key).toLowerCase().localeCompare(String(b.key).toLowerCase()) : (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
				return cmp ? cmp * dir : a.i - b.i;
			});
			rows.forEach(function (o, k) {
				var tr = first + k; if (!d[tr]) d[tr] = [];
				for (var cc = t.g.s.c; cc <= t.g.e.c; cc++) { var src = o.row[cc]; d[tr][cc] = o.i === tr ? src : cloneFor(src, tr - o.i, 0); changed.push({ si: si, r: tr, c: cc }); }
			});
			return changed;
		}, true);
		toast("Sorted " + t.name + " by " + (t.columns[c - t.g.s.c] || X.colName(c)) + (dir > 0 ? ", A to Z." : ", Z to A."));
	}
	/* ---------- total row of a table (Excel's Table Design > Total Row): SUBTOTAL formulas in one more row, one function per column ---------- */
	var TOT = [["sum", "Sum", 109], ["average", "Average", 101], ["count", "Count", 103], ["countNums", "Count numbers", 102], ["max", "Largest", 104], ["min", "Smallest", 105]];
	function totRef(t, c) { return String(t.columns[c - t.g.s.c]).replace(/_x([0-9a-fA-F]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }).replace(/(['\[\]#@])/g, "'$1"); }
	function totFx(t, c, fn) { var o = TOT.filter(function (x) { return x[0] === fn; })[0]; return o ? "SUBTOTAL(" + o[2] + "," + t.name + "[" + totRef(t, c) + "])" : null; }
	// what fits a column: rates and levels (a balance, a limit, a score) are averaged, amounts are added up, texts and dates get nothing
	function totGuess(t, c) {
		var d = data(), n = 0, all = 0, pct = 0, date = 0;
		for (var r = t.g.s.r + (t.header ? 1 : 0); r <= t.g.e.r; r++) {
			var cl = d[r] && d[r][c], v = X.cellValue(cl); if (v == null || v === "") continue; all++;
			if (typeof v !== "number") continue; n++;
			var z = String(cl.z || cl.xz || "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ""); if (/%/.test(z)) pct++; else if (/[dmyhs]/i.test(z.replace(/General/i, ""))) date++;
		}
		if (!n || n < all / 2 || date > n / 2) return null;
		return pct > n / 2 || /\b(rate|ratio|average|avg|score|utili[sz]ation|balance|debt|limit|available|cash|che?quing|checking|savings|price|age|weight|height|bmi|temperature|year)\b|%/i.test(totRef(t, c)) ? "average" : "sum";
	}
	function totCell(old, f, label) {
		var nc = {}; ["xs", "xz", "z", "s", "ml"].forEach(function (k) { if (old && old[k] != null) nc[k] = old[k]; });
		if (f) { nc.t = "n"; nc.v = 0; nc.f = f; } else if (label) { nc.t = "s"; nc.v = label; } else nc.t = "z";
		return nc;
	}
	function totalRow(t) {
		if (t.totals) {
			struct("Remove total row", function () {
				var d = data(), r = t.g.e.r, ch = [];
				for (var c = t.g.s.c; c <= t.g.e.c; c++) if (d[r] && d[r][c]) { d[r][c] = undefined; ch.push({ si: si, r: r, c: c }); }
				t.totals = false; t.totCh = true; t.g = { s: Object.assign({}, t.g.s), e: { r: r - 1, c: t.g.e.c } }; t.ref = X.rangeA1(t.g); delete t.__cols;
				return ch;
			}, true);
			toast("Took the total row off " + t.name + "."); return;
		}
		var at = t.g.e.r + 1, d0 = data(), used = false, c;
		for (c = t.g.s.c; c <= t.g.e.c; c++) { var b = d0[at] && d0[at][c]; if (b && b.t !== "z" && (b.f || disp(b) !== "")) used = true; }
		if (!used) used = (ws()["!merges"] || []).some(function (g) { return g.s.r <= at && g.e.r >= at && g.s.c <= t.g.e.c && g.e.c >= t.g.s.c; }) || tablesHere().some(function (T) { return T.t !== t && T.g.s.r <= at && T.g.e.r >= at && T.g.s.c <= t.g.e.c && T.g.e.c >= t.g.s.c; });
		struct("Total row", function () {
			var fns = [], ch = used ? shiftRows(at, 1, null, false) : [], d = data(), has = {};
			for (var c = t.g.s.c; c <= t.g.e.c; c++) { var g = totGuess(t, c); fns.push(g); if (g) has[g] = 1; }
			if (!d[at]) d[at] = [];
			fns.forEach(function (fn, i) {
				var cc = t.g.s.c + i, up = d[at - 1] && d[at - 1][cc], lab = !i && !fn ? (has.sum && has.average ? "Total / Avg" : has.average ? "Average" : "Total") : null;
				var nc = totCell(up, fn && totFx(t, cc, fn), lab); nc.ml = Object.assign({}, nc.ml, { b: true });
				d[at][cc] = nc; ch.push({ si: si, r: at, c: cc });
			});
			t.g = { s: Object.assign({}, t.g.s), e: { r: at, c: t.g.e.c } }; t.ref = X.rangeA1(t.g); t.totals = true; t.totCh = true; delete t.__cols;
			return ch;
		}, used ? "rows" : true);
		var dr = displayRow(at); if (dr != null) select(dr, sel.ac);
		toast("Added a total row. Right-click a total to choose Sum, Average, Count, Largest or Smallest.");
	}
	function totalFn(t, c, fn) {
		struct("Total: " + fn, function () {
			var d = data(), r = t.g.e.r, up = d[r - 1] && d[r - 1][c], old = d[r] && d[r][c]; if (!d[r]) d[r] = [];
			var nc = totCell(old && old.t !== "z" ? old : Object.assign({}, up, { ml: Object.assign({}, up && up.ml, { b: true }) }), totFx(t, c, fn));
			if (/^count/.test(fn)) nc.z = "0";
			else if (old && old.z === "0") { if (up && up.z) nc.z = up.z; else delete nc.z; }
			d[r][c] = nc; t.totCh = true; return [{ si: si, r: r, c: c }];
		}, true);
	}
	// what each cell of a total row is for the file: {fn} a function, {fx} another formula, {label} a text
	function totalsOf(t, d) {
		var out = [], row = d[t.g.e.r] || [], by = { 107: "stdDev", 110: "var" }; TOT.forEach(function (x) { by[x[2]] = x[0]; });
		for (var c = t.g.s.c; c <= t.g.e.c; c++) {
			var cl = row[c], m = cl && cl.f && /^SUBTOTAL\((\d+),/i.exec(cl.f), fn = m && by[m[1]];
			if (fn && t.columns && cl.f.toLowerCase() === ("SUBTOTAL(" + m[1] + "," + t.name + "[" + totRef(t, c) + "])").toLowerCase()) out.push({ fn: fn });
			else out.push(cl && cl.f ? { fx: cl.f } : cl && cl.t !== "z" && disp(cl) !== "" ? { label: disp(cl) } : {});
		}
		return out;
	}
	function totalHere() { var ar = actualRow(sel.ar), T = ar != null ? anyTableAt(ar, sel.ac) : null; if (T) totalRow(T.t); else toast("Select a cell inside a table first (Insert > Table makes one)."); }
	function closeTf() { if (tfMenuEl) { tfMenuEl.remove(); tfMenuEl = null; } }
	// header ▾ of a table: sort, then an Excel-style list of the column's values to tick (a view: the file's cells are not hidden or changed)
	// filtering a table keeps the view where it is: the table's heading row stays at the same place on screen
	// (it used to jump to the top of the sheet)
	// a table filtered in the file: Excel saved those rows as hidden. Once a filter of that table is changed here, the file's
	// filters of its other columns become filters of this view, and the table's rows are judged by them, not by the hidden flag
	function tableFiltered(t) { var o = vstate().tov; return !!(o && o[t.name]); }
	function fileTableFilters() { var x = sx(); return X.tableFileFilters(S.showHidden || !x ? [] : (x.tables || []).concat(x.af || []), vstate().tov); }
	// tables (and the sheet's own filter) still filtered the way the file came
	function fileFiltered() { var x = wb && sx(); return x ? (x.tables || []).concat(x.af || []).filter(function (t) { return ((t.fcols && t.fcols.length) || t.unk) && !tableFiltered(t); }) : []; }
	// its filter is ours from now on: the hidden marks Excel gave its rows are done with
	function takeOver(t, r1, r2) {
		var vs = vstate(), w = ws(), m = w["!rows"]; (vs.tov || (vs.tov = {}))[t.name] = [r1, r2];
		if (m) { m = w["!rows"] = m.slice(); for (var r = r1; r <= r2; r++) if (m[r] && m[r].hidden) { m[r] = Object.assign({}, m[r]); delete m[r].hidden; } }
	}
	// the file's filters of t become filters of this view, except the one of column c (it is being changed)
	function fileFilters(t, c, r1, r2) {
		if (tableFiltered(t) || !((t.fcols && t.fcols.length) || t.unk)) return;
		var vs = vstate(), d = data(); takeOver(t, r1, r2);
		(t.fcols || []).forEach(function (f) {
			if (f.c === c) return;
			var g = X.fileFilter(f), o = { c: f.c, tc: f.c - t.g.s.c, t: t.name, r1: r1, r2: r2 };
			if (f.ops) { vs.filters.push(Object.assign(g, o)); return; }
			var seen = {}, all = 0, keep = [];
			for (var r = r1; r <= r2; r++) { var cl = d[r] ? d[r][f.c] : undefined, tx = String(disp(cl)).trim(); if (tx in seen) continue; seen[tx] = 1; all++; if (X.matchFilter(X.cellValue(cl), tx, g)) keep.push(tx); }
			vs.filters.push(Object.assign(o, { op: "in", vals: keep, v: keep.length + " of " + all + " values" }));
		});
	}
	// conditions and dates are judged here the way Excel does; where that gives other rows than the file has hidden, the file is right
	function checkFilters(n) {
		var w = wb.Sheets[n], x = w && sx(w); if (!x) return;
		var d = w["!data"] || [], m = w["!rows"] || [];
		(x.tables || []).concat(x.af || []).forEach(function (t) {
			if (!t.fok || !(t.fcols || []).some(function (f) { return t.sheet || f.ops || f.dates; })) return;
			var fl = X.tableFileFilters([t]), g = fl.ranges[0]; if (!g) return;
			for (var r = g[0]; r <= g[1]; r++) if (!passAll(d[r], fl.filters) !== !!(m[r] && m[r].hidden)) { t.fok = false; return; }
		});
	}
	function passAll(row, fs) { return fs.every(function (f) { var c = row ? row[f.c] : undefined; return X.matchFilter(X.cellValue(c), disp(c), f); }); }
	function tableView(t, c) {
		var hr = t.g.s.r, I = scrollInfo(), d0 = hr >= base ? displayRow(hr) : null, off = d0 != null ? YD(d0) - I.P : null, st0 = scroll.scrollTop;
		var gy0 = scroll.getBoundingClientRect().top;   // the filter line above the grid may appear / go: keep the grid still on the page too
		if (d0 != null) sel = { ar: d0, ac: c, fr: d0, fc: c, mode: "" };
		dropNewRows(); computeView(true);
		var d1 = hr >= base ? displayRow(hr) : null;
		if (off != null && d1 != null) {
			var J = scrollInfo(), P = Math.max(0, YD(d1) - off);
			scroll.scrollTop = J.T > J.H && J.H > J.vh ? P * (J.H + RH - J.vh) / (J.T + RH - J.vh) : P;
		} else scroll.scrollTop = st0;
		renderFilterBar(); var dy = scroll.getBoundingClientRect().top - gy0; if (dy && !root.classList.contains("mes-pfill") && !document.fullscreenElement) window.scrollBy(0, dy);
		render(); drawObjects();
	}
	function tfMenu(btn) {
		closeTf();
		var pvf = btn.getAttribute("data-pvf");
		if (pvf) { var pp = pvf.split(":"), pvp = pvById(+pp[2], +pp[0]); if (pvp) pvFieldMenu(pvp, +pp[1], btn); return; }
		var parts = btn.getAttribute("data-tf").split(":"), ar = +parts[0], c = +parts[1], t = tableAt(ar, c); if (!t) return;
		var cname = String((t.columns && t.columns[c - t.g.s.c]) || X.colName(c)).replace(/_x([0-9a-fA-F]{4})_/g, function (m, h) { var ch = String.fromCharCode(parseInt(h, 16)); return /[\r\n\t]/.test(ch) ? " " : ch; }).replace(/\s+/g, " ");
		var r1 = t.g.s.r + (t.header ? 1 : 0), r2 = t.g.e.r - (t.totals ? 1 : 0), d = data();
		var v = vstate(), cur = null; (v.filters || []).forEach(function (f) { if (f.c === c && f.t === t.name) cur = f; });
		var fileF = !cur && !tableFiltered(t) && t.fcols ? t.fcols.filter(function (f) { return f.c === c; })[0] : null;   // the filter saved in the file (Excel hid those rows)
		var counts = {}, order = [];
		// like Excel, the list holds only the values of rows the table's other filters let through (the view's, or the file's
		// until a filter of this table is changed here)
		var others = (v.filters || []).filter(function (f) { return f.t === t.name && f.c !== c; });
		var fileOthers = !tableFiltered(t) && t.fcols ? t.fcols.filter(function (f) { return f.c !== c; }) : [];
		var passes = function (r) {
			var row = d[r];
			for (var i = 0; i < others.length; i++) { var f = others[i]; if (!X.matchFilter(X.cellValue(row ? row[f.c] : undefined), disp(row ? row[f.c] : undefined), f)) return false; }
			for (var j = 0; j < fileOthers.length; j++) { var g = fileOthers[j]; if (!X.matchFilter(X.cellValue(row ? row[g.c] : undefined), disp(row ? row[g.c] : undefined), X.fileFilter(g))) return false; }
			return true;
		};
		for (var r = r1; r <= r2; r++) { if (!passes(r)) continue; var tx = String(disp(d[r] ? d[r][c] : undefined)).trim(); if (!(tx in counts)) { counts[tx] = 0; order.push({ t: tx, v: X.cellValue(d[r] ? d[r][c] : undefined) }); } counts[tx]++; }
		var rk = function (o) { return o.t === "" ? 3 : typeof o.v === "number" ? 0 : 1; };
		order.sort(function (a, b) { var ra = rk(a), rb = rk(b); if (ra !== rb) return ra - rb; return ra === 0 ? a.v - b.v : a.t.toLowerCase().localeCompare(b.t.toLowerCase()); });
		var tick = {}; order.forEach(function (o) { tick[o.t] = fileF ? X.matchFilter(o.v, o.t, X.fileFilter(fileF)) : !cur || X.matchFilter(o.v, o.t, cur); });
		var m = document.createElement("div"); m.className = "xl-menu xl-tfmenu"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", "Sort and filter " + cname);
		m.innerHTML = '<div class="xl-tfh">' + esc(cname) + '</div><button type="button" data-a="asc"><b>Sort A to Z</b><small>smallest first</small></button><button type="button" data-a="desc"><b>Sort Z to A</b><small>largest first</small></button>' +
			(cur || fileF || (t.unk && !tableFiltered(t)) ? '<button type="button" data-a="clear"><b>Clear filter from “' + esc(cname) + '”</b></button>' : "") +
			'<hr><input type="search" class="xl-in xl-tfq" placeholder="Search" aria-label="Search the values"><label class="xl-tfv xl-tfall"><input type="checkbox" data-all> <b>(Select all)</b></label><div class="xl-tflist"></div>' +
			'<button type="button" data-a="contains" class="xl-tfmore"><b>Text contains…</b></button>' +
			'<div class="xl-tfok"><button type="button" class="xl-btn xl-btn--primary" data-a="ok">OK</button><button type="button" class="xl-btn" data-a="cancel">Cancel</button></div>';
		var list = m.querySelector(".xl-tflist"), q = m.querySelector(".xl-tfq"), all = m.querySelector("[data-all]");
		var shown = function () { var ql = q.value.trim().toLowerCase(); return order.filter(function (o) { return !ql || o.t.toLowerCase().indexOf(ql) >= 0; }); };
		var paint = function () {
			var sh = shown();
			list.innerHTML = sh.slice(0, 1000).map(function (o, k) { return '<label class="xl-tfv"><input type="checkbox" data-k="' + order.indexOf(o) + '"' + (tick[o.t] ? " checked" : "") + "> <span>" + (o.t === "" ? "<i>(Blanks)</i>" : esc(o.t)) + '</span><small>' + counts[o.t] + "</small></label>"; }).join("") + (sh.length > 1000 ? '<div class="xl-tfv"><small>' + nf(sh.length - 1000) + " more: search to find them</small></div>" : "") + (sh.length ? "" : '<div class="xl-tfv"><small>No match</small></div>');
			var n = sh.filter(function (o) { return tick[o.t]; }).length; all.checked = n === sh.length && n > 0; all.indeterminate = n > 0 && n < sh.length;
		};
		paint();
		q.addEventListener("input", function () { if (q.value.trim()) order.forEach(function (o) { tick[o.t] = o.t.toLowerCase().indexOf(q.value.trim().toLowerCase()) >= 0; }); paint(); });
		m.addEventListener("change", function (e) {
			var k = e.target.getAttribute("data-k");
			if (k != null) tick[order[+k].t] = e.target.checked;
			else if (e.target.hasAttribute("data-all")) shown().forEach(function (o) { tick[o.t] = e.target.checked; });
			paint();
		});
		var apply = function () {
			var vals = order.filter(function (o) { return tick[o.t]; }).map(function (o) { return o.t; });
			fileFilters(t, c, r1, r2); var vs = vstate(); vs.filters = vs.filters.filter(function (f) { return !(f.c === c && f.t === t.name); });
			if (vals.length < order.length) vs.filters.push({ c: c, tc: c - t.g.s.c, op: "in", vals: vals, t: t.name, r1: r1, r2: r2, v: vals.length + " of " + order.length + " values" });
			filtersChanged(); tableView(t, c); renderFilterBar(); status();
		};
		var r = btn.getBoundingClientRect();
		m.style.position = "fixed"; m.style.left = Math.max(4, Math.min(r.left, window.innerWidth - 290)) + "px"; m.style.width = "280px"; m.style.zIndex = 2147483000;
		root.appendChild(m); tfMenuEl = m;
		var top = r.bottom + 4, h = m.offsetHeight; if (top + h > window.innerHeight - 6) top = Math.max(6, window.innerHeight - h - 6); m.style.top = top + "px";
		m.addEventListener("click", function (e) {
			var b = e.target.closest("[data-a]"); if (!b) return; var a = b.getAttribute("data-a");
			if (a === "ok") { closeTf(); apply(); return; }
			closeTf();
			if (a === "asc") sortTable(t, c, 1); else if (a === "desc") sortTable(t, c, -1);
			else if (a === "contains") { var val = window.prompt("Show only the rows where " + cname + " contains:", ""); if (val) { fileFilters(t, c, r1, r2); var vs = vstate(); vs.filters = vs.filters.filter(function (f) { return !(f.c === c && f.t === t.name); }); vs.filters.push({ c: c, tc: c - t.g.s.c, op: "contains", v: val, t: t.name, r1: r1, r2: r2 }); filtersChanged(); tableView(t, c); renderFilterBar(); } }
			else if (a === "clear") { fileFilters(t, c, r1, r2); var v2 = vstate(); v2.filters = v2.filters.filter(function (f) { return !(f.c === c && f.t === t.name); }); filtersChanged(); tableView(t, c); renderFilterBar(); }
		});
		setTimeout(function () { var f = m.querySelector("button"); if (f) f.focus(); }, 0);
		m.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeTf(); scroll.focus({ preventScroll: true }); } else if (e.key === "Enter" && e.target === q) { e.preventDefault(); closeTf(); apply(); } });
	}
	document.addEventListener("pointerdown", function (e) { if (tfMenuEl && !e.target.closest(".xl-tfmenu") && !e.target.closest(".xl-tfb")) closeTf(); }, true);

	/* ---------- pivot tables (pivot.js = MESPivot): read from the file, refreshed from their data, changed in the PivotTable panel,
	   written back on save. A sheet's pivots are w["!mespiv"] = [{spec, raw (the file's parts) | null, g (the table's cells), pg (page
	   filter cells above it), res (last layout: kinds of cells for the look), sig (the data last used), changed, auto}] ---------- */
	var PV = window.MESPivot || null, pvBusy = false, pvTimer = 0, pvPanelEl = null, pvPanelP = null, pvTheme = null;
	function pivots(w) { w = w || ws(); return w["!mespiv"] || (w["!mespiv"] = []); }
	function inG(g, r, c) { return g && r >= g.s.r && r <= g.e.r && c >= g.s.c && c <= g.e.c; }
	function pivotAt(ar, c, w) { var l = (w || ws())["!mespiv"]; if (!l || ar == null) return null; for (var i = 0; i < l.length; i++) if (inG(l[i].g, ar, c) || inG(l[i].pg, ar, c)) return l[i]; return null; }
	function pvSheetOf(p) { for (var i = 0; i < wb.SheetNames.length; i++) if ((wb.Sheets[wb.SheetNames[i]]["!mespiv"] || []).indexOf(p) >= 0) return i; return -1; }
	function pvFmt(id) { if (id == null) return null; var pk = pkgOf(), f = pk && pk.styles.fmts[id]; return f || O.BUILTIN_FMT[id] || null; }
	// the source of a pivot as records in the order of its fields (new columns of the source become new fields)
	function pvRecords(p, grow) {
		var s = p.spec.src || {}, sheet = null, g = null, totals = false;
		if (s.name) {
			var t = allTables().filter(function (x) { return String(x.name).toLowerCase() === String(s.name).toLowerCase(); })[0];
			if (t) { sheet = t.sheet; g = t.g; totals = t.totals; }
			else { var nm = bookNames()[String(s.name).toUpperCase()]; if (nm) { var m = /^'?(.+?)'?!(.+)$/.exec(String(nm)); if (m) { sheet = m[1].replace(/''/g, "'"); g = X.parseRange(m[2].replace(/\$/g, "")); } } }
		} else if (s.ref) { sheet = s.sheet || wb.SheetNames[Math.max(0, pvSheetOf(p))]; g = X.parseRange(String(s.ref).replace(/\$/g, "")); }
		var w = sheet != null ? wb.Sheets[sheet] : null; if (!w || !g) return null;
		var d = w["!data"] || [], head = [], cols = [];
		for (var c = g.s.c; c <= g.e.c; c++) { var h = String(disp(d[g.s.r] && d[g.s.r][c])).trim(); head.push(h || "Column" + (c - g.s.c + 1)); cols.push(c); }
		var r2 = g.e.r - (totals ? 1 : 0);
		if (!s.name) { while (r2 > g.s.r && !(d[r2] && cols.some(function (cc) { var cl = d[r2][cc]; return cl && cl.t !== "z" && disp(cl) !== ""; }))) r2--; }
		var lower = head.map(function (h) { return h.toLowerCase(); });
		var fields = p.spec.fields, map = fields.map(function (n) { return lower.indexOf(String(n == null ? "" : n).toLowerCase()); });
		if (map.every(function (j) { return j < 0; }) && fields.length === head.length) map = head.map(function (h, j) { return j; });
		if (grow) head.forEach(function (h, j) { if (map.indexOf(j) < 0) { fields.push(h); map.push(j); } });
		var labels = map.map(function () { return {}; }), recs = [], sigParts = [];
		for (var r = g.s.r + 1; r <= r2; r++) {
			var row = d[r], vals = new Array(map.length);
			for (var f = 0; f < map.length; f++) {
				var j = map[f]; if (j < 0) { vals[f] = null; continue; }
				var cell = row ? row[cols[j]] : undefined, v = X.cellValue(cell);
				if (X.isErr(v)) v = { e: String(disp(cell)) }; else if (v === undefined || (cell && cell.t === "z")) v = null;
				vals[f] = v;
				if (v != null && typeof v !== "object") { var k = PV.keyOf(v); if (!(k in labels[f])) labels[f][k] = disp(cell); }
			}
			recs.push(vals); sigParts.push(JSON.stringify(vals));
		}
		return { recs: recs, sheet: sheet, g: g, sig: fields.join("\u0001") + "\u0002" + sigParts.join("\u0003"), label: function (f, v) { var t = labels[f] && labels[f][PV.keyOf(v)]; return t != null && t !== "" ? t : v; } };
	}
	function pvCompute(p, rr) { var res = PV.compute(p.spec, rr.recs, { label: rr.label }); res.vfmt = res.values.map(function (v) { return v.z || pvFmt(v.numFmtId); }); return res; }
	function pvCellOf(v, z, xs) {
		var cl;
		if (v == null || v === "") cl = xs ? { t: "z", xs: xs } : undefined;
		else if (typeof v === "number") { cl = { t: "n", v: v }; if (z && z !== "General") cl.z = z; }
		else if (typeof v === "boolean") cl = { t: "b", v: v };
		else if (typeof v === "object" && v.e) cl = { t: "e", v: 7, w: v.e };
		else cl = { t: "s", v: String(v) };
		if (cl && xs != null && cl.t !== "z") { cl.xs = xs; }
		return cl;
	}
	// write a layout into the sheet (returns the changed cells); keeps each cell's own style where the same kind of cell stays there,
	// else the style of a cell of that kind from before (Excel bakes number formats and alignment into the cells)
	function pvWrite(p, s, res, direct) {
		var w = wb.Sheets[wb.SheetNames[s]], d = w["!data"] || (w["!data"] = []), loc = p.spec.loc;
		var pages = res.pages || [];
		if (pages.length && loc.r < pages.length + 1) { loc.r = pages.length + 1; }
		var g = { s: { r: loc.r, c: loc.c }, e: { r: loc.r + res.h - 1, c: loc.c + res.w - 1 } };
		var pg = pages.length ? { s: { r: loc.r - pages.length - 1, c: loc.c }, e: { r: loc.r - 2, c: loc.c + 1 } } : null;
		var proto = {}, old = p.res && p.kindsOk !== false ? p.res : null, oldG = p.g;
		if (old && oldG) for (var r0 = 0; r0 < old.h; r0++) for (var c0 = 0; c0 < old.w; c0++) {
			var k0 = old.kinds[r0] && old.kinds[r0][c0]; if (!k0) continue;
			var ex0 = old.extra[r0 + ":" + c0], key0 = k0 + (ex0 && ex0.v != null ? "|" + ex0.v : "") + (ex0 && ex0.lv ? "|l" + ex0.lv : "");
			if (proto[key0]) continue;
			var cl0 = d[oldG.s.r + r0] && d[oldG.s.r + r0][oldG.s.c + c0];
			if (cl0 && cl0.xs != null) proto[key0] = { xs: cl0.xs, z: cl0.z };
		}
		var want = new Map(), ch = [];
		var keyAt = function (rr, cc) { return rr * 16384 + cc; };
		for (var r = 0; r < res.h; r++) for (var c = 0; c < res.w; c++) {
			var k = res.kinds[r][c], ex = res.extra[r + ":" + c], key = k + (ex && ex.v != null ? "|" + ex.v : "") + (ex && ex.lv ? "|l" + ex.lv : "");
			var ar = g.s.r + r, ac = g.s.c + c, cur = d[ar] && d[ar][ac];
			var sameKind = old && oldG && inG(oldG, ar, ac) && old.kinds[ar - oldG.s.r] && old.kinds[ar - oldG.s.r][ac - oldG.s.c] === k;
			// data cells take the look of their value column (formats Excel kept for single items would follow the wrong rows); labels keep their own cell's
			var pr = /^data/.test(k) ? (proto[key] || (k === "dataGrand" || k === "dataSub" ? proto["data" + (ex && ex.v != null ? "|" + ex.v : "")] : null) || (sameKind && cur && cur.xs != null ? { xs: cur.xs, z: cur.z } : null))
				: (sameKind && cur && cur.xs != null ? { xs: cur.xs, z: cur.z } : (proto[key] || proto[k] || (cur && cur.xs != null ? { xs: cur.xs } : null)));
			var z = /^data/.test(k) && ex && ex.v != null ? (res.vfmt[ex.v] || (pr && pr.z)) : null;
			want.set(keyAt(ar, ac), pvCellOf(res.cells[r][c], z, pr ? pr.xs : null));
		}
		pages.forEach(function (pgRow, i) { pgRow.forEach(function (v, j) { var ar = pg.s.r + i, ac = pg.s.c + j, cur = d[ar] && d[ar][ac]; want.set(keyAt(ar, ac), pvCellOf(v, null, cur && cur.xs != null ? cur.xs : null)); }); });
		// clear what the old layout covered and the new one doesn't
		[oldG, p.pg].forEach(function (og) { if (!og) return; for (var rr = og.s.r; rr <= og.e.r; rr++) for (var cc = og.s.c; cc <= og.e.c; cc++) { var kk = keyAt(rr, cc); if (!want.has(kk)) want.set(kk, undefined); } });
		want.forEach(function (a, kk) {
			var ar = Math.floor(kk / 16384), ac = kk % 16384, b = d[ar] ? d[ar][ac] : undefined;
			if (sameCell(a, b)) return;
			ch.push({ r: ar, c: ac, b: b, a: a });
		});
		pvShiftCf(w, p, res, oldG, g);
		p.g = g; p.pg = pg; p.res = res; p.kindsOk = true;
		if (direct) { ch.forEach(function (x) { if (!d[x.r]) d[x.r] = []; d[x.r][x.c] = x.a; }); return ch.map(function (x) { return { si: s, r: x.r, c: x.c }; }); }
		if (ch.length) writeCells(s, ch, "a");
		return ch;
	}
	function sameCell(a, b) {
		if (!a || !b) return !a && !b;
		return a.t === b.t && a.v === b.v && (a.z || "") === (b.z || "") && (a.xs == null ? null : a.xs) === (b.xs == null ? null : b.xs) && !b.f;
	}
	// the conditional formatting Excel put on a value column of the pivot (pivot="1") follows its new length
	function pvShiftCf(w, p, res, oldG, g) {
		var x = sx(w), old = p.res; if (!x || !old || !oldG) return;
		var colRange = function (R, G, vi) {
			var c = -1; for (var cc = 0; cc < R.w; cc++) { var e = R.extra[(R.headerRows) + ":" + cc]; if (e && e.v === vi && R.kinds[R.headerRows][cc] === "data") { c = cc; break; } }
			if (c < 0) return null;
			var last = R.headerRows; for (var r = R.headerRows; r < R.h; r++) if (R.kinds[r][c] === "data") last = r;
			return { s: { r: G.s.r + R.headerRows, c: G.s.c + c }, e: { r: G.s.r + last, c: G.s.c + c } };
		};
		old.values.forEach(function (v, vi) {
			if (vi >= res.values.length) return;
			var a = colRange(old, oldG, vi), b = colRange(res, g, vi); if (!a || !b) return;
			var A = X.rangeA1(a), B = X.rangeA1(b); if (A === B) return;
			x.cf.forEach(function (rule) { if (rule.ranges.length === 1 && X.rangeA1(rule.ranges[0]) === A) { rule.ranges = [b]; rule.__v = -1; } });
			x.cfRaw = x.cfRaw.map(function (raw) { return raw.replace(new RegExp('(sqref=")' + A + '(")'), "$1" + B + "$2"); });
		});
	}
	// read the file's pivots (after the package is read)
	function pvLoad(book, pkg) {
		if (!PV) return;
		var ids = 0, stale = [];
		pkg.sheets.forEach(function (sm) {
			var w = book.Sheets[sm.name]; if (!w || !sm.pivots || !sm.pivots.length) return;
			var list = w["!mespiv"] = [];
			sm.pivots.forEach(function (raw) {
				try {
					var cache = PV.readCache(O, raw.cacheXml, raw.recXml), spec = PV.readTable(O, raw.xml, cache);
					spec.src = cache.source || {};
					spec.values.forEach(function (v) { v.z = pvFmt(v.numFmtId); });
					var p = { id: ++ids, spec: spec, raw: raw, g: spec.g, pg: null, changed: false, auto: true };
					delete spec.g;
					var res = PV.compute(spec, cache.records, {}); res.vfmt = res.values.map(function (v) { return v.z; });
					p.res = res; p.kindsOk = !!(spec.g || p.g) && res.h === p.g.e.r - p.g.s.r + 1 && res.w === p.g.e.c - p.g.s.c + 1;
					if (res.pages.length) p.pg = { s: { r: p.g.s.r - res.pages.length - 1, c: p.g.s.c }, e: { r: p.g.s.r - 2, c: p.g.s.c + 1 } };
					list.push(p);
				} catch (e) { if (window.console) console.warn("[excel] pivot table not read", raw.part, e); }
			});
		});
		if (book !== wb) return;
		// what each pivot's data is now: a later edit of that data refreshes it; out-of-date pivots are pointed out
		book.SheetNames.forEach(function (n) {
			(book.Sheets[n]["!mespiv"] || []).forEach(function (p) {
				var rr = pvRecords(p); if (!rr) return;
				p.sig = rr.sig;
				try { var res = pvCompute(p, rr), d = book.Sheets[n]["!data"] || [], same = res.h === p.g.e.r - p.g.s.r + 1 && res.w === p.g.e.c - p.g.s.c + 1;
					for (var r = 0; same && r < res.h; r++) for (var c = 0; same && c < res.w; c++) { var v = res.cells[r][c], cl = d[p.g.s.r + r] && d[p.g.s.r + r][p.g.s.c + c], cv = X.cellValue(cl); if (v == null || v === "") { if (cl && cl.t !== "z" && disp(cl) !== "") same = false; } else if (typeof v === "number") { if (typeof cv !== "number" || Math.abs(cv - v) > 1e-9 * Math.max(1, Math.abs(v))) same = false; } else if (typeof v === "object") { if (!cl || cl.t !== "e") same = false; } else if (String(disp(cl)) !== String(v)) same = false; }
					if (!same) { p.stale = true; stale.push({ n: n, p: p }); }
				} catch (e) { /* keep the file's numbers */ }
			});
		});
		if (stale.length) {
			note("The pivot table" + (stale.length > 1 ? "s " : " ") + stale.map(function (x) { return "<b>" + esc(x.p.spec.name) + "</b> (" + esc(x.n) + ")"; }).join(", ") + (stale.length > 1 ? " show" : " shows") + " numbers from before its data last changed. " +
				'<button type="button" class="xl-link" id="xl-pvrefall">Refresh now</button> <button type="button" class="xl-link" id="xl-pvrefno">Keep as it is</button>');
			$("xl-pvrefall").onclick = function () { note(""); pvRefreshAll(stale.map(function (x) { return x.p; })); };
			$("xl-pvrefno").onclick = function () { note(""); };
		}
	}
	// refresh (as one undo step)
	function pvRefreshAll(list, label) {
		list = (list || []).filter(Boolean); if (!list.length) return;
		struct(label || ("Refresh " + (list.length > 1 ? list.length + " pivot tables" : list[0].spec.name)), function () {
			var changed = [];
			list.forEach(function (p) { var s = pvSheetOf(p); if (s < 0) return; var rr = pvRecords(p, true); if (!rr) { toast("Can't find the data of " + p.spec.name + " (" + (p.spec.src.name || p.spec.src.ref || "?") + ")."); return; } var res = pvCompute(p, rr); changed = changed.concat(pvWrite(p, s, res, true)); p.sig = rr.sig; p.stale = false; p.changed = true; });
			return changed;
		}, true);
		dims(); layout(); render(); pvPanelPaint();
	}
	// a change of the layout (fields, sort, filters...): fn(spec) then refresh, one undo step
	function pvChange(p, label, fn) {
		var s = pvSheetOf(p); if (s < 0) return;
		struct(label, function () {
			fn(p.spec);
			var rr = pvRecords(p, true); if (!rr) { toast("Can't find the data of " + p.spec.name + "."); return []; }
			var res = pvCompute(p, rr), ch = pvWrite(p, s, res, true); p.sig = rr.sig; p.changed = true; p.stale = false;
			return ch;
		}, true);
		dims(); layout(); render(); pvPanelPaint();
	}
	// the data of a pivot changed: refresh it by itself (not an undo step of its own: it follows the edit)
	function pvAutoSoon() { if (pvBusy || !PV) return; clearTimeout(pvTimer); pvTimer = setTimeout(pvAuto, 220); }
	function pvAuto() {
		if (!wb || pvBusy) return;
		var any = false;
		pvBusy = true;
		try {
			wb.SheetNames.forEach(function (n, s) {
				(wb.Sheets[n]["!mespiv"] || []).forEach(function (p) {
					if (p.auto === false) return;
					var rr = pvRecords(p); if (!rr || rr.sig === p.sig) return;
					var res = pvCompute(p, rr); pvWrite(p, s, res, false); p.sig = rr.sig; p.changed = true; p.stale = false; any = true;
				});
			});
		} finally { pvBusy = false; }
		if (any) { var r0 = NR, c0 = NC; dims(); setRef(); layout(); if (NR !== r0 || NC !== c0) clampSel(); dver++; render(); pvPanelPaint(); status(); }
	}
	// a pivot's look for one cell (the pivot style under the cell's own formatting)
	function pvLook(p, ar, c) {
		if (!p.res || p.kindsOk === false || !inG(p.g, ar, c)) return null;
		var r = ar - p.g.s.r, cc = c - p.g.s.c, k = p.res.kinds[r] && p.res.kinds[r][cc]; if (!k) return null;
		if (!pvTheme) { var pk = pkgOf(); pvTheme = O.TS ? O.TS(pk && pk.theme) : null; }
		var ex = p.res.extra[r + ":" + cc], L = PV.styleLook(p.spec.style && p.spec.style.name, k, ex && ex.lv, pvTheme);
		if (ex && ex.lv && (p.spec.form || "compact") === "compact") L = Object.assign({}, L || {}, { indent: ex.lv * 1 });
		return L;
	}
	function pvHeaderBtn(p, ar, c) {
		if (!p.res || !inG(p.g, ar, c)) return "";
		var r = ar - p.g.s.r, cc = c - p.g.s.c, k = p.res.kinds[r] && p.res.kinds[r][cc];
		if (k !== "rowCap" && k !== "colCap") return "";
		var f = k === "rowCap" ? (p.res.extra[r + ":" + cc] && p.res.extra[r + ":" + cc].f != null ? p.res.extra[r + ":" + cc].f : p.res.rowsF[0]) : p.res.realCols[0];
		if (f == null) return "";
		var on = (p.spec.hidden[f] && p.spec.hidden[f].length) || p.spec.sort[f];
		return '<button type="button" class="xl-tfb' + (on ? " is-on" : "") + '" data-pvf="' + p.id + ":" + f + ":" + pvSheetOf(p) + '" aria-label="Sort and filter ' + esc(p.spec.fields[f]) + '" tabindex="-1">' + (p.spec.hidden[f] && p.spec.hidden[f].length ? "&#9660;&#8226;" : "&#9662;") + "</button>";
	}
	function pvById(s, id) { var w = wb.Sheets[wb.SheetNames[s]]; return w && (w["!mespiv"] || []).filter(function (p) { return p.id === id; })[0]; }
	// sort / filter menu of one field (the ▾ on Row Labels / Column Labels, or a field in the panel)
	function pvFieldMenu(p, f, anchor) {
		closeTf();
		var rr = pvRecords(p); if (!rr) { toast("Can't find the data of this pivot table."); return; }
		var items = PV.fieldItems(p.spec, rr.recs, f), name = p.spec.fields[f], hid = {}; (p.spec.hidden[f] || []).forEach(function (k) { hid[k] = 1; });
		var counts = {}; rr.recs.forEach(function (r) { var k = PV.keyOf(r[f]); counts[k] = (counts[k] || 0) + 1; });
		var tick = {}; items.forEach(function (it) { tick[it.k] = !hid[it.k]; });
		var vals = p.spec.values, s = p.spec.sort[f];
		var m = document.createElement("div"); m.className = "xl-menu xl-tfmenu"; m.setAttribute("role", "dialog"); m.setAttribute("aria-label", "Sort and filter " + name);
		m.innerHTML = '<div class="xl-tfh">' + esc(name) + '</div><button type="button" data-a="asc"><b>Sort A to Z</b>' + (s && s.dir === "asc" && s.by == null ? "<small>✓ now</small>" : "") + '</button><button type="button" data-a="desc"><b>Sort Z to A</b>' + (s && s.dir === "desc" && s.by == null ? "<small>✓ now</small>" : "") + "</button>" +
			vals.map(function (v, i) { return '<button type="button" data-a="vd:' + i + '"><b>Largest first</b><small>by ' + esc(v.name || PV.valueName(v, p.spec.fields)) + (s && s.by === i && s.dir === "desc" ? " ✓" : "") + '</small></button><button type="button" data-a="va:' + i + '"><b>Smallest first</b><small>by ' + esc(v.name || PV.valueName(v, p.spec.fields)) + (s && s.by === i && s.dir === "asc" ? " ✓" : "") + "</small></button>"; }).join("") +
			(s ? '<button type="button" data-a="nosort"><b>Original order</b><small>as the items were</small></button>' : "") +
			(p.spec.hidden[f] && p.spec.hidden[f].length ? '<button type="button" data-a="clear"><b>Clear filter from “' + esc(name) + '”</b></button>' : "") +
			'<hr><input type="search" class="xl-in xl-tfq" placeholder="Search" aria-label="Search the items"><label class="xl-tfv xl-tfall"><input type="checkbox" data-all> <b>(Select all)</b></label><div class="xl-tflist"></div>' +
			'<div class="xl-tfok"><button type="button" class="xl-btn xl-btn--primary" data-a="ok">OK</button><button type="button" class="xl-btn" data-a="cancel">Cancel</button></div>';
		var list = m.querySelector(".xl-tflist"), q = m.querySelector(".xl-tfq"), all = m.querySelector("[data-all]");
		var shown = function () { var ql = q.value.trim().toLowerCase(); return items.filter(function (it) { return !ql || String(rr.label(f, it.v) == null ? "" : rr.label(f, it.v)).toLowerCase().indexOf(ql) >= 0; }); };
		var lab = function (it) { return it.v == null || it.v === "" ? "<i>(blank)</i>" : esc(rr.label(f, it.v)); };
		var paint = function () {
			var sh = shown();
			list.innerHTML = sh.slice(0, 1000).map(function (it) { return '<label class="xl-tfv"><input type="checkbox" data-k="' + esc(it.k) + '"' + (tick[it.k] ? " checked" : "") + "> <span>" + lab(it) + "</span><small>" + (counts[it.k] || 0) + "</small></label>"; }).join("") + (sh.length ? "" : '<div class="xl-tfv"><small>No match</small></div>');
			var n = sh.filter(function (it) { return tick[it.k]; }).length; all.checked = n === sh.length && n > 0; all.indeterminate = n > 0 && n < sh.length;
		};
		paint();
		q.addEventListener("input", function () { if (q.value.trim()) { var ok = {}; shown().forEach(function (it) { ok[it.k] = 1; }); items.forEach(function (it) { tick[it.k] = !!ok[it.k]; }); } paint(); });
		m.addEventListener("change", function (e) {
			var k = e.target.getAttribute("data-k");
			if (k != null) tick[k] = e.target.checked;
			else if (e.target.hasAttribute("data-all")) shown().forEach(function (it) { tick[it.k] = e.target.checked; });
			paint();
		});
		var apply = function () {
			var h = items.filter(function (it) { return !tick[it.k]; }).map(function (it) { return it.k; });
			if (h.length === items.length) { toast("Leave at least one item ticked."); return; }
			pvChange(p, "Filter " + name, function (sp) { if (h.length) sp.hidden[f] = h; else delete sp.hidden[f]; });
		};
		var r = anchor.getBoundingClientRect();
		m.style.position = "fixed"; m.style.left = Math.max(4, Math.min(r.left, window.innerWidth - 290)) + "px"; m.style.width = "280px"; m.style.zIndex = 2147483000;
		root.appendChild(m); tfMenuEl = m;
		var top = r.bottom + 4, hh = m.offsetHeight; if (top + hh > window.innerHeight - 6) top = Math.max(6, window.innerHeight - hh - 6); m.style.top = top + "px";
		m.addEventListener("click", function (e) {
			var b = e.target.closest("[data-a]"); if (!b) return; var a = b.getAttribute("data-a");
			if (a === "ok") { closeTf(); apply(); return; }
			closeTf();
			if (a === "asc" || a === "desc") pvChange(p, "Sort " + name, function (sp) { sp.sort[f] = { dir: a, by: null }; });
			else if (/^v[ad]:/.test(a)) pvChange(p, "Sort " + name, function (sp) { sp.sort[f] = { dir: a[1] === "d" ? "desc" : "asc", by: +a.slice(3) }; });
			else if (a === "nosort") pvChange(p, "Sort " + name, function (sp) { delete sp.sort[f]; });
			else if (a === "clear") pvChange(p, "Clear filter " + name, function (sp) { delete sp.hidden[f]; });
		});
		setTimeout(function () { var fb = m.querySelector("button"); if (fb) fb.focus(); }, 0);
		m.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeTf(); scroll.focus({ preventScroll: true }); } else if (e.key === "Enter" && e.target === q) { e.preventDefault(); closeTf(); apply(); } });
	}

	/* the PivotTable panel: fields to Rows / Columns / Values / Filters, value functions, layout, style, refresh */
	var PV_STYLES = [["PivotStyleLight16", "Light 16 (Excel's default)"], ["PivotStyleLight9", "Light 9"], ["PivotStyleLight1", "Light 1"], ["PivotStyleLight15", "Light 15"], ["PivotStyleLight20", "Light 20"], ["PivotStyleLight21", "Light 21"], ["PivotStyleMedium2", "Medium 2"], ["PivotStyleMedium9", "Medium 9"], ["PivotStyleMedium14", "Medium 14"], ["PivotStyleDark2", "Dark 2"], ["PivotStyleDark9", "Dark 9"]];
	function pvOpen(p) { pvPanelP = p; if (!pvPanelEl) pvBuildPanel(); pvPanelEl.hidden = false; pvPlace(); pvPanelPaint(); }
	function pvPlace() { if (!pvPanelEl || pvPanelEl.hidden) return; var app = root.querySelector(".xl-app"), a = app.getBoundingClientRect(), b = scroll.getBoundingClientRect(); pvPanelEl.style.top = Math.max(0, Math.round(b.top - a.top)) + "px"; pvPanelEl.style.bottom = Math.max(0, Math.round(a.bottom - b.bottom)) + "px"; }
	window.addEventListener("resize", function () { pvPlace(); });
	function pvClose() { if (pvPanelEl) pvPanelEl.hidden = true; pvPanelP = null; }
	function pvBuildPanel() {
		var el = document.createElement("aside"); el.className = "xl-pvp"; el.setAttribute("aria-label", "PivotTable fields"); el.hidden = true;
		root.querySelector(".xl-app").appendChild(el); pvPanelEl = el;
		el.addEventListener("click", function (e) {
			var b = e.target.closest("[data-pa]"), p = pvPanelP; if (!b || !p) return;
			var a = b.getAttribute("data-pa"), arg = b.getAttribute("data-arg"), f = arg != null ? +arg : null;
			if (a === "close") { pvClose(); return; }
			if (a === "refresh") { pvRefreshAll([p]); toast("Refreshed " + p.spec.name + "."); return; }
			if (a === "menu") { pvFieldMenu(p, f, b); return; }
			if (a === "go") { var sI = pvSheetOf(p); if (sI !== si) showSheet(sI); selectCell(p.g.s.r, p.g.s.c); return; }
			if (a === "delete") { if (!confirm("Delete the pivot table " + p.spec.name + "? Its cells are cleared.")) return; pvDelete(p); return; }
			var fname = f != null ? p.spec.fields[f] : "";
			pvChange(p, ({ row: "Rows", col: "Columns", val: "Values", page: "Filters" }[a] || "Change") + (fname ? ": " + fname : ""), function (sp) {
				var drop = function (k) { sp.rows = sp.rows.filter(function (x) { return x !== k; }); sp.cols = sp.cols.filter(function (x) { return x !== k; }); sp.pages = sp.pages.filter(function (x) { return x.f !== k; }); };
				var move = function (arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; };
				if (a === "row" || a === "col" || a === "page") {
					var on = a === "row" ? sp.rows.indexOf(f) >= 0 : a === "col" ? sp.cols.indexOf(f) >= 0 : sp.pages.some(function (x) { return x.f === f; });
					drop(f);
					if (!on) { if (a === "row") sp.rows.push(f); else if (a === "col") sp.cols.splice(sp.cols.indexOf(-2) >= 0 ? sp.cols.indexOf(-2) : sp.cols.length, 0, f); else sp.pages.push({ f: f, sel: null }); }
				} else if (a === "val") {
					var i0 = -1; sp.values.forEach(function (v, i) { if (v.f === f) i0 = i; });
					if (i0 >= 0) sp.values.splice(i0, 1);
					else { var numeric = (pvRecords(p) || { recs: [] }).recs.some(function (r) { return typeof r[f] === "number"; }); sp.values.push({ f: f, fn: numeric ? "sum" : "count", name: null }); }
					sp.values.forEach(function (v) { if (v.auto !== false && v.name === PV.valueName(v, sp.fields)) v.name = null; });
				} else if (a === "rup" || a === "rdn") move(sp.rows, sp.rows.indexOf(f), a === "rup" ? -1 : 1);
				else if (a === "cup" || a === "cdn") move(sp.cols, sp.cols.indexOf(f), a === "cup" ? -1 : 1);
				else if (a === "vup" || a === "vdn") move(sp.values, f, a === "vup" ? -1 : 1);
				else if (a === "vx") sp.values.splice(f, 1);
				else if (a === "rx") drop(f); else if (a === "cx") drop(f); else if (a === "px") drop(f);
				Object.keys(sp.sort).forEach(function (k) { var st = sp.sort[k]; if (st && st.by != null && st.by >= sp.values.length) st.by = null; });
			});
		});
		el.addEventListener("change", function (e) {
			var t = e.target, p = pvPanelP; if (!p) return;
			var o = t.getAttribute("data-po"), i = +(t.getAttribute("data-arg") || 0);
			if (o === "fn") pvChange(p, "Summarize by", function (sp) { var v = sp.values[i]; var wasAuto = !v.name || v.name === PV.valueName(v, sp.fields); v.fn = t.value; if (wasAuto) v.name = null; });
			else if (o === "vname") pvChange(p, "Rename value", function (sp) { sp.values[i].name = t.value.trim() || null; });
			else if (o === "page") pvChange(p, "Filter", function (sp) { var pg = sp.pages[i]; pg.sel = t.value === "" ? null : [t.value]; });
			else if (o === "form") pvChange(p, "Layout", function (sp) { sp.form = t.value; });
			else if (o === "style") pvChange(p, "Pivot style", function (sp) { sp.style = Object.assign({}, sp.style || {}, { name: t.value }); });
			else if (o === "grows") pvChange(p, "Grand totals", function (sp) { sp.grandRows = t.checked; });
			else if (o === "gcols") pvChange(p, "Grand totals", function (sp) { sp.grandCols = t.checked; });
			else if (o === "subs") pvChange(p, "Subtotals", function (sp) { sp.rows.concat(sp.cols).forEach(function (f) { if (f >= 0) { if (t.checked) delete sp.subtotals[f]; else sp.subtotals[f] = false; } }); });
			else if (o === "auto") { p.auto = t.checked; if (t.checked) pvAutoSoon(); }
			else if (o === "name") { var nn = t.value.trim(); if (nn) { p.spec.name = nn; p.changed = true; file.dirty = true; renderName(); } }
		});
		el.addEventListener("input", function (e) { if (e.target.classList.contains("xl-pvq")) { var q = e.target.value.trim().toLowerCase(); el.querySelectorAll(".xl-pvf").forEach(function (r) { r.hidden = q && r.getAttribute("data-n").indexOf(q) < 0; }); } });
		el.addEventListener("keydown", function (e) { if (e.key === "Escape") { pvClose(); scroll.focus({ preventScroll: true }); } });
	}
	function pvPanelPaint() {
		var el = pvPanelEl, p = pvPanelP; if (!el || el.hidden) return;
		if (!p || pvSheetOf(p) < 0) { pvClose(); return; }
		var sp = p.spec, F = sp.fields, rr = pvRecords(p);
		var inRows = {}, inCols = {}, inVals = {}, inPages = {};
		sp.rows.forEach(function (f) { inRows[f] = 1; }); sp.cols.forEach(function (f) { inCols[f] = 1; }); sp.values.forEach(function (v) { inVals[v.f] = 1; }); sp.pages.forEach(function (pg) { inPages[pg.f] = 1; });
		var tog = function (a, f, on, txt, tip) { return '<button type="button" class="xl-pvt' + (on ? " is-on" : "") + '" data-pa="' + a + '" data-arg="' + f + '" aria-pressed="' + (on ? "true" : "false") + '" title="' + tip + '">' + txt + "</button>"; };
		var src = sp.src.name ? sp.src.name : (sp.src.sheet ? sp.src.sheet + "!" : "") + (sp.src.ref || "?");
		var h = '<div class="xl-pvh"><b>PivotTable</b><input class="xl-in xl-pvname" data-po="name" value="' + esc(sp.name || "") + '" aria-label="Pivot table name"><button type="button" class="xl-ib" data-pa="close" title="Close (Esc)">✕</button></div>' +
			'<div class="xl-pvsrc">Data: <b>' + esc(src) + "</b>" + (rr ? " · " + nf(rr.recs.length) + " rows" : ' · <span class="xl-pvwarn">not found</span>') + (p.stale ? ' · <span class="xl-pvwarn">out of date</span>' : "") + "</div>" +
			'<div class="xl-pvrow"><button type="button" class="xl-btn xl-btn--primary" data-pa="refresh">⟳ Refresh</button><label class="xl-pvck"><input type="checkbox" data-po="auto"' + (p.auto !== false ? " checked" : "") + "> Refresh when the data changes</label></div>" +
			'<div class="xl-pvsec">Fields <small>tap where each one goes</small></div>' + (F.length > 8 ? '<input type="search" class="xl-in xl-pvq" placeholder="Find a field" aria-label="Find a field">' : "") +
			'<div class="xl-pvfl">' + F.map(function (n, f) {
				return '<div class="xl-pvf' + (inRows[f] || inCols[f] || inVals[f] || inPages[f] ? " is-used" : "") + '" data-n="' + esc(String(n).toLowerCase()) + '"><span class="xl-pvfn" title="' + esc(n) + '">' + esc(n) + "</span>" +
					tog("row", f, inRows[f], "Rows", "Show its items as rows") + tog("col", f, inCols[f], "Cols", "Show its items as columns") + tog("val", f, inVals[f], "Σ", "Add it up (Values)") + tog("page", f, inPages[f], "Filter", "Filter the whole pivot table by it") + "</div>";
			}).join("") + "</div>";
		var lst = function (title, arr, kind) {
			if (!arr.length) return '<div class="xl-pvsec">' + title + '</div><div class="xl-pvnone">None</div>';
			return '<div class="xl-pvsec">' + title + "</div>" + arr.map(function (f, i) {
				if (f === -2) return '<div class="xl-pva"><span>Σ Values</span></div>';
				var srt = sp.sort[f], hid = sp.hidden[f] && sp.hidden[f].length;
				return '<div class="xl-pva"><span title="' + esc(F[f]) + '">' + esc(F[f]) + (srt ? ' <small>' + (srt.dir === "desc" ? "↓" : "↑") + "</small>" : "") + (hid ? " <small>filtered</small>" : "") + "</span>" +
					'<button type="button" class="xl-ib" data-pa="menu" data-arg="' + f + '" title="Sort and filter">▾</button>' +
					'<button type="button" class="xl-ib" data-pa="' + kind + 'up" data-arg="' + f + '"' + (i ? "" : " disabled") + ' title="Move up">↑</button><button type="button" class="xl-ib" data-pa="' + kind + 'dn" data-arg="' + f + '"' + (i < arr.length - 1 ? "" : " disabled") + ' title="Move down">↓</button>' +
					'<button type="button" class="xl-ib" data-pa="' + kind + 'x" data-arg="' + f + '" title="Remove">✕</button></div>';
			}).join("");
		};
		h += lst("Rows", sp.rows, "r") + lst("Columns", sp.cols, "c");
		h += '<div class="xl-pvsec">Values</div>' + (sp.values.length ? sp.values.map(function (v, i) {
			var nm = v.name || PV.valueName(v, F);
			return '<div class="xl-pva xl-pvav"><input class="xl-in" data-po="vname" data-arg="' + i + '" value="' + esc(nm) + '" aria-label="Name of this value"><select class="xl-in" data-po="fn" data-arg="' + i + '" aria-label="Summarize by">' + PV.FN_LIST.map(function (k) { return '<option value="' + k + '"' + (v.fn === k ? " selected" : "") + ">" + PV.FN[k] + "</option>"; }).join("") + "</select>" +
				'<button type="button" class="xl-ib" data-pa="vup" data-arg="' + i + '"' + (i ? "" : " disabled") + ' title="Move up">↑</button><button type="button" class="xl-ib" data-pa="vdn" data-arg="' + i + '"' + (i < sp.values.length - 1 ? "" : " disabled") + ' title="Move down">↓</button><button type="button" class="xl-ib" data-pa="vx" data-arg="' + i + '" title="Remove">✕</button>' +
				(v.showAs ? '<small class="xl-pvwarn">“Show values as” from Excel is not used here</small>' : "") + "</div>";
		}).join("") : '<div class="xl-pvnone">None: tap Σ next to a field</div>');
		h += '<div class="xl-pvsec">Filters</div>' + (sp.pages.length ? sp.pages.map(function (pg, i) {
			var items = rr ? PV.fieldItems(sp, rr.recs, pg.f) : [];
			return '<div class="xl-pva xl-pvav"><span title="' + esc(F[pg.f]) + '">' + esc(F[pg.f]) + '</span><select class="xl-in" data-po="page" data-arg="' + i + '" aria-label="Show"><option value="">(All)</option>' + items.map(function (it) { return '<option value="' + esc(it.k) + '"' + (pg.sel && pg.sel.length === 1 && pg.sel[0] === it.k ? " selected" : "") + ">" + (it.v == null || it.v === "" ? "(blank)" : esc(rr.label(pg.f, it.v))) + "</option>"; }).join("") + (pg.sel && pg.sel.length > 1 ? '<option value="" selected disabled>(Multiple Items)</option>' : "") + '</select><button type="button" class="xl-ib" data-pa="px" data-arg="' + pg.f + '" title="Remove">✕</button></div>';
		}).join("") : '<div class="xl-pvnone">None</div>');
		var anySub = sp.rows.concat(sp.cols).some(function (f) { return f >= 0 && sp.subtotals[f] !== false; });
		h += '<div class="xl-pvsec">Layout</div><div class="xl-pvopts"><label>Form <select class="xl-in" data-po="form">' + [["compact", "Compact (one label column)"], ["outline", "Outline (a column per field)"], ["tabular", "Tabular (totals below)"]].map(function (o) { return '<option value="' + o[0] + '"' + ((sp.form || "compact") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
			'<label>Style <select class="xl-in" data-po="style">' + PV_STYLES.concat(PV_STYLES.some(function (s) { return s[0] === (sp.style && sp.style.name); }) || !sp.style ? [] : [[sp.style.name, sp.style.name.replace("PivotStyle", "")]]).map(function (o) { return '<option value="' + o[0] + '"' + ((sp.style && sp.style.name || "PivotStyleLight16") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
			'<label class="xl-pvck"><input type="checkbox" data-po="grows"' + (sp.grandRows !== false ? " checked" : "") + "> Grand total row</label>" +
			'<label class="xl-pvck"><input type="checkbox" data-po="gcols"' + (sp.grandCols !== false ? " checked" : "") + "> Grand total column</label>" +
			'<label class="xl-pvck"><input type="checkbox" data-po="subs"' + (anySub ? " checked" : "") + "> Subtotals</label></div>" +
			'<div class="xl-pvrow xl-pvfoot"><button type="button" class="xl-btn" data-pa="go">Go to its top-left cell</button><button type="button" class="xl-btn" data-pa="delete">Delete pivot table</button></div>';
		var q = el.querySelector(".xl-pvq"), qv = q ? q.value : "", st = el.scrollTop;
		el.innerHTML = h; el.scrollTop = st;
		if (qv) { var q2 = el.querySelector(".xl-pvq"); if (q2) { q2.value = qv; q2.dispatchEvent(new Event("input", { bubbles: true })); } }
	}
	function pvDelete(p) {
		var s = pvSheetOf(p); if (s < 0) return;
		struct("Delete pivot table", function () {
			var w = wb.Sheets[wb.SheetNames[s]], d = w["!data"] || [], ch = [];
			[p.g, p.pg].forEach(function (g) { if (!g) return; for (var r = g.s.r; r <= g.e.r; r++) for (var c = g.s.c; c <= g.e.c; c++) if (d[r] && d[r][c]) { d[r][c] = undefined; ch.push({ si: s, r: r, c: c }); } });
			w["!mespiv"] = (w["!mespiv"] || []).filter(function (x) { return x !== p; });
			return ch;
		}, true);
		pvClose(); dims(); layout(); render();
	}
	// Insert > PivotTable: from the table the selection is in, or the selected cells; on a new sheet at A3 (like Excel)
	function insertPivot() {
		if (!wb || !PV) return;
		var ar = actualRow(sel.ar), t = tableAt(ar, sel.ac), src = null, nm = wb.SheetNames[si];
		if (t && t.name) src = { name: t.name };
		else {
			var g = selGrid();
			if (!g || g.e.r === g.s.r) { toast("Select the data first (a header row and at least one row below it), or click inside a table."); return; }
			src = { sheet: nm, ref: X.rangeA1(g) };
		}
		var ids = 0, cid = 0; wb.SheetNames.forEach(function (n) { (wb.Sheets[n]["!mespiv"] || []).forEach(function (p) { ids = Math.max(ids, p.id); cid = Math.max(cid, p.spec.cacheId || 0); }); });
		var pk = pkgOf(); (pk && pk.pivotCaches || []).forEach(function (pc) { cid = Math.max(cid, pc.cacheId); });
		var names = {}; wb.SheetNames.forEach(function (n) { (wb.Sheets[n]["!mespiv"] || []).forEach(function (p) { names[String(p.spec.name).toLowerCase()] = 1; }); });
		var k = 1; while (names["pivottable" + k]) k++;
		var p = { id: ids + 1, spec: { name: "PivotTable" + k, cacheId: cid + 1, src: src, fields: [], rows: [], cols: [], pages: [], values: [], items: {}, hidden: {}, sort: {}, subtotals: {}, grandRows: true, grandCols: true, form: "compact", captions: {}, style: { name: "PivotStyleLight16" }, loc: { r: 2, c: 0 } }, raw: null, g: null, pg: null, changed: true, auto: true };
		var rr = pvRecords(p, true); if (!rr) { toast("Can't read that data."); return; }
		if (!rr.recs.length) { toast("That data has no rows below its header."); return; }
		var sheet = X.safeSheetName("Pivot " + k, wb.SheetNames), s;
		struct("Insert pivot table", function () {
			window.XLSX.utils.book_append_sheet(wb, { "!data": [], "!ref": "A1" }, sheet);
			s = wb.SheetNames.length - 1; si = s;
			wb.Sheets[sheet]["!mespiv"] = [p];
			var res = pvCompute(p, rr); p.sig = rr.sig;
			var w = wb.Sheets[sheet], d = w["!data"];
			if (!d[0]) d[0] = []; d[0][0] = { t: "s", v: "Tap Rows, Cols, Σ or Filter next to the fields on the right." };
			return pvWrite(p, s, res, true);
		}, true);
		showSheet(s); selectCell(p.g.s.r, p.g.s.c); pvOpen(p);
		toast("Made " + p.spec.name + " on the sheet “" + sheet + "”. Pick the fields in the panel on the right.");
	}
	function selectCell(r, c) { var dr = displayRow(r); if (dr != null) select(dr, c); }
	// pivots for saving: copied as they were when nothing changed, else written from their layout and data
	function pvSaveInfo(info) {
		var pk = pkgOf(), used = {}, cacheIds = {}, out = [], lost = false;
		if (pk && pk.zip) Object.keys(pk.zip.files).forEach(function (n) { used[n.toLowerCase()] = 1; });
		var fresh = function (dir, base) { var i = 1; while (used[(dir + base + i + ".xml").toLowerCase()]) i++; var n = dir + base + i + ".xml"; used[n.toLowerCase()] = 1; return n; };
		var maxId = 0; wb.SheetNames.forEach(function (n) { (wb.Sheets[n]["!mespiv"] || []).forEach(function (p) { maxId = Math.max(maxId, p.spec.cacheId || 0); }); }); (pk && pk.pivotCaches || []).forEach(function (pc) { maxId = Math.max(maxId, pc.cacheId); });
		var now = Date.now() / 864e5 + 25569;
		info.pivotCaches = [];
		wb.SheetNames.forEach(function (n, i) {
			var list = wb.Sheets[n]["!mespiv"] || [], si2 = info.sheets[i]; if (!si2) return;
			si2.pivots = [];
			list.forEach(function (p) {
				if (p.raw && !p.changed && info.structOk && pk) {
					var pc = (pk.pivotCaches || []).filter(function (x) { return x.part === p.raw.cachePart; })[0];
					si2.pivots.push({ copy: true, part: p.raw.part });
					if (pc && !cacheIds[pc.cacheId]) { cacheIds[pc.cacheId] = 1; info.pivotCaches.push({ cacheId: pc.cacheId, part: pc.part }); }
					return;
				}
				var rr = pvRecords(p, true);
				if (!rr) { if (p.raw && pk && info.structOk) { si2.pivots.push({ copy: true, part: p.raw.part }); var pc2 = (pk.pivotCaches || []).filter(function (x) { return x.part === p.raw.cachePart; })[0]; if (pc2 && !cacheIds[pc2.cacheId]) { cacheIds[pc2.cacheId] = 1; info.pivotCaches.push({ cacheId: pc2.cacheId, part: pc2.part }); } } else lost = true; return; }
				var id = ++maxId, spec = JSON.parse(JSON.stringify(p.spec)); spec.cacheId = id; spec.loc = { r: p.g.s.r, c: p.g.s.c };
				var res = PV.compute(spec, rr.recs, { label: rr.label });
				var cache = PV.cacheXml(spec, rr.recs, { now: now }), tbl = PV.tableXml(spec, rr.recs, res, cache.shared, { rangeA1: X.rangeA1 });
				var tp = fresh("xl/pivotTables/", "pivotTable"), cp = fresh("xl/pivotCache/", "pivotCacheDefinition"), rp = fresh("xl/pivotCache/", "pivotCacheRecords");
				si2.pivots.push({ part: tp, xml: tbl.xml, cachePart: cp, cacheXml: cache.def, recPart: rp, recXml: cache.rec });
				info.pivotCaches.push({ cacheId: id, part: cp });
			});
		});
		return lost;
	}
	// rows / columns inserted or deleted: tables and charts of this sheet follow (a table grows when rows go inside it; a deleted one goes)
	function shiftIdx(i, at, n, isEnd) {
		if (n > 0) return i >= at ? i + n : i;
		var m = -n; if (i >= at + m) return i + n; if (i >= at) return isEnd ? at - 1 : at; return i;
	}
	// a range after rows / columns go in or out (null: deleted with them)
	var rowGrow = null;
	function shiftG(g, k, at, n) {
		var s0 = g.s[k], e0 = g.e[k], lim = (k === "r" ? X.MAXR : X.MAXC) - 1;
		if (n < 0 && s0 >= at && e0 < at - n) return null;
		var s1 = shiftIdx(s0, at, n, false), e1 = e0 >= lim ? e0 : Math.min(lim, shiftIdx(e0, at, n, true));
		if (e1 < s1) return null;
		var o = { s: Object.assign({}, g.s), e: Object.assign({}, g.e) }; o.s[k] = s1; o.e[k] = e1; return o;
	}
	function unX(t) { return String(t).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"); }
	function enX(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	function mapDv(x, fr, ff) { if (x.dvRaw && x.dvRaw.length) x.dvRaw = O.mapRules(x.dvRaw, fr, ff); if (x.extRaw && x.extRaw.length) x.extRaw = O.mapRules(x.extRaw, fr, ff); }
	function shiftModel(w, k, at, n, name) {
		if (w["!mespiv"]) w["!mespiv"] = w["!mespiv"].filter(function (p) {
			var g = shiftG(p.g, k, at, n); if (!g) return false;
			if (g.e[k] - g.s[k] !== p.g.e[k] - p.g.s[k]) return false;   // rows went in / out inside it: Excel would refuse, we drop the pivot (its cells stay)
			p.g = g; p.spec.loc = { r: g.s.r, c: g.s.c }; if (p.pg) p.pg = shiftG(p.pg, k, at, n); p.changed = true;
			var src = p.spec.src; if (src && src.ref && (src.sheet || name) === name) { var sg = X.parseRange(String(src.ref).replace(/\$/g, "")); if (sg) { var g2 = shiftG(sg, k, at, n); if (g2) src.ref = X.rangeA1(g2); } }
			return true;
		});
		// rules on other sheets that read this one (a drop-down list kept on its own sheet) follow it too
		wb.SheetNames.forEach(function (n2) { var x2 = sx(wb.Sheets[n2]); if (!x2 || n2 === name) return; mapDv(x2, null, function (f) { try { return X.adjust(f, { axis: k, at: at, n: n, sheet: name, here: n2 }); } catch (e) { return f; } }); });
		var x = sx(w); if (!x) return;
		var op = { axis: k, at: at, n: n, sheet: name, here: name }, adj = function (f) { try { return X.adjust(f, op); } catch (e) { return f; } };
		// (their filters know a column by its place on the sheet)
		var moveF = function (t) { if (k === "c" && t.fcols) t.fcols = t.fcols.map(function (f) { var z = shiftG({ s: { r: 0, c: f.c }, e: { r: 0, c: f.c } }, k, at, n); return z && Object.assign({}, f, { c: z.s.c }); }).filter(Boolean); };
		x.tables = x.tables.filter(function (t) { var g = shiftG(t.g, k, at, n); if (!g) return false; t.g = g; t.ref = X.rangeA1(g); moveF(t); return true; });
		if (x.af) { var ag = shiftG(x.af.g, k, at, n); if (ag) { x.af.g = ag; moveF(x.af); if (k === "c") x.af.moved = true; } else x.af = null; }
		var growG = function (g) {
			if (k === "r" && rowGrow && g.e.r === at - 1 && rowGrow.some(function (z) { return g.s.c >= z.c1 && g.e.c <= z.c2 && g.s.r >= z.r0; })) { var o = { s: Object.assign({}, g.s), e: Object.assign({}, g.e) }; o.e.r = at - 1 + n; return o; }
			return shiftG(g, k, at, n);
		};
		var done = new Map();
		x.cf = x.cf.filter(function (rule) {
			var nr = done.get(rule.ranges);
			if (!nr) { nr = rule.ranges.map(growG).filter(Boolean); done.set(rule.ranges, nr); }
			if (!nr.length) return false;
			rule.ranges = nr; rule.__v = -1;
			if (rule.formulas) rule.formulas = rule.formulas.map(function (f) { return typeof f === "string" ? adj(f) : f; });
			return true;
		});
		x.cfRaw = x.cfRaw.map(function (raw) {
			var gone = false;
			raw = raw.replace(/(<(?:\w+:)?conditionalFormatting\b[^>]*?\bsqref=")([^"]*)(")/, function (m, a, v, b) {
				var list = v.trim().split(/\s+/).map(function (one) { var g = X.parseRange(one); if (!g) return one; var g2 = growG(g); return g2 ? X.rangeA1(g2) : null; }).filter(Boolean);
				if (!list.length) gone = true; return a + list.join(" ") + b;
			});
			if (gone) return null;
			return raw.replace(/(<(?:\w+:)?formula>)([\s\S]*?)(<\/(?:\w+:)?formula>)/g, function (m, a, f, b) { return a + enX(adj(unX(f))) + b; });
		}).filter(Boolean);
		mapDv(x, function (one) { var g = X.parseRange(one); if (!g) return one; var g2 = growG(g); return g2 ? X.rangeA1(g2) : null; }, adj);
		if (k === "r") { var nx = {}; Object.keys(x.rowXf).forEach(function (r0) { var r = +r0, g = shiftG({ s: { r: r, c: 0 }, e: { r: r, c: 0 } }, "r", at, n); if (g) nx[g.s.r] = x.rowXf[r0]; }); x.rowXf = nx; }
		cssCache = {};
	}
	function shiftObjects(axis, at, n, name) {
		var w = ws(), k = axis, tl = w["!mestables"], cl = w["!mescharts"];
		shiftModel(w, k, at, n, name);
		if (tl) w["!mestables"] = tl.filter(function (t) {
			var s0 = t.g.s[k], e0 = t.g.e[k], s1 = shiftIdx(s0, at, n, false), e1 = shiftIdx(e0, at, n, true);
			if (n < 0 && s0 >= at && e0 < at - n) return false;
			if (e1 < s1) return false;
			t.g = { s: Object.assign({}, t.g.s), e: Object.assign({}, t.g.e) }; t.g.s[k] = s1; t.g.e[k] = e1; delete t.els;
			if (k === "c") {
				var d = w["!data"] || [], cols = t.columns.slice();
				if (n > 0 && at > s0 && at <= e0) { for (var j = 0; j < n; j++) { var nm = "Column" + (cols.length + 1); while (cols.indexOf(nm) >= 0) nm += "x"; cols.splice(at - s0 + j, 0, nm); if (!d[t.g.s.r]) d[t.g.s.r] = []; d[t.g.s.r][at + j] = { t: "s", v: nm }; } }
				else if (n < 0) cols.splice(Math.max(0, at - s0), Math.min(cols.length, Math.max(0, Math.min(e0, at - n - 1) - Math.max(s0, at) + 1)));
				t.columns = cols; t.cols = cols;
			}
			return true;
		});
		if (cl) w["!mescharts"] = cl.filter(function (c) {
			var key = k === "r" ? "r" : "c", f = c.at.from, t2 = c.at.to;
			f[key] = shiftIdx(f[key], at, n, false); t2[key] = shiftIdx(t2[key], at, n, true); if (t2[key] < f[key]) t2[key] = f[key];
			["s", "e"].forEach(function (_) { /* data refs follow through the series ranges below */ });
			(c.m.series || []).forEach(function (s) { ["name", "cat", "val"].forEach(function (q) { var o = s[q]; if (o && o.g) { o.g = { s: Object.assign({}, o.g.s), e: Object.assign({}, o.g.e) }; o.g.s[k] = shiftIdx(o.g.s[k], at, n, false); o.g.e[k] = shiftIdx(o.g.e[k], at, n, true); } }); });
			chartBuild(c);
			return true;
		});
	}

	/* ---------- charts (Insert > Chart): drawn from the selection, saved into the .xlsx ---------- */
	function myCharts(w) { w = w || ws(); return w["!mescharts"] || (w["!mescharts"] = []); }
	function chartBuild(c) {
		c.xml = O.chartXml(c.m);
		var p = pkgOf();
		c.chart = O.parseChart(c.xml, p ? p.theme : null);
		return c;
	}
	function drawMyCharts(html, dark) {
		var l = ws()["!mescharts"]; if (!l) return;
		l.forEach(function (c, i) {
			var r = rectOf({ from: c.at.from, to: c.at.to }); if (!r || r.w < 30 || r.h < 30) return;
			var svg = "";
			try { svg = O.chartSvg(c.chart, chartModel(c.chart), { w: Math.round(r.w), h: Math.round(r.h), dark: dark, fmt: fmtVal, z: ZM, darkChart: S.chartDark !== false }); } catch (e) { svg = ""; if (window.console) console.warn("[excel] chart", e); }
			if (svg) html.push('<div class="xl-obj xl-chart xl-mychart' + (i === mcSel ? " is-sel" : "") + '" data-mc="' + i + '" tabindex="0" role="img" aria-label="' + esc("Chart" + (c.m.title ? ": " + c.m.title : "")) + '" style="left:' + r.x.toFixed(1) + "px;top:" + r.y.toFixed(1) + "px;width:" + r.w.toFixed(1) + "px;height:" + r.h.toFixed(1) + 'px">' + svg + '<button type="button" class="xl-mcx" data-mcx="' + i + '" aria-label="Delete this chart" title="Delete this chart">&times;</button></div>');
		});
	}
	var mcSel = -1;
	function numCell(c) { return !!(c && c.t === "n" && typeof c.v === "number"); }
	function textCell(c) { return !!(c && (c.t === "s" || c.t === "str") && String(c.v == null ? "" : c.v) !== ""); }
	function chartModelFor(type) {
		var g = selGrid();
		if (!g || (g.e.r === g.s.r && g.e.c === g.s.c)) { toast("Select the cells to chart first (for example a column of labels and a column of numbers)."); return null; }
		var d = data(), rows = g.e.r - g.s.r + 1, cols = g.e.c - g.s.c + 1;
		var cell = function (r, c) { return d[r] && d[r][c]; };
		// header row: the first row has text where the rows below have numbers
		var dataC0 = g.s.c, hasCat = false;
		var body0 = g.s.r + 1;
		var firstColText = 0, firstColNum = 0; for (var r = body0; r <= g.e.r; r++) { var q = cell(r, g.s.c); if (textCell(q)) firstColText++; else if (numCell(q)) firstColNum++; }
		var scatter = type === "scatter";
		if (cols > 1 && (scatter ? firstColNum > 0 && firstColText === 0 : firstColText > firstColNum || (firstColNum === 0 && firstColText === 0))) hasCat = true;
		if (hasCat) dataC0 = g.s.c + 1;
		var header = false;
		for (var c = dataC0; c <= g.e.c; c++) if (textCell(cell(g.s.r, c))) header = true;
		if (!header && rows > 1 && numCell(cell(g.s.r, dataC0)) === false && !textCell(cell(g.s.r, dataC0))) header = false;
		var r0 = header ? g.s.r + 1 : g.s.r;
		if (r0 > g.e.r) { toast("Select at least one row of numbers under the headings."); return null; }
		var series = [];
		for (var cc = dataC0; cc <= g.e.c; cc++) {
			var nums = 0; for (var rr = r0; rr <= g.e.r; rr++) if (numCell(cell(rr, cc))) nums++;
			if (!nums) continue;
			var s = { name: header && textCell(cell(g.s.r, cc)) ? { g: { s: { r: g.s.r, c: cc }, e: { r: g.s.r, c: cc } } } : "Series " + (series.length + 1), val: { g: { s: { r: r0, c: cc }, e: { r: g.e.r, c: cc } } } };
			if (hasCat) s.cat = { g: { s: { r: r0, c: g.s.c }, e: { r: g.e.r, c: g.s.c } } };
			series.push(s);
		}
		if (!series.length) { toast("No numbers in the selection to chart."); return null; }
		if (type === "pie" || type === "doughnut") series = series.slice(0, 1);
		var title = series.length === 1 && header && textCell(cell(g.s.r, dataC0)) ? String(cell(g.s.r, dataC0).v) : "";
		return { type: type, sheet: wb.SheetNames[si], title: title, legend: series.length > 1 || type === "pie" || type === "doughnut" ? "r" : null, series: series, grid: g };
	}
	function insertChart(type) {
		if (!wb) return;
		var m = chartModelFor(type); if (!m) return;
		var g = m.grid; delete m.grid;
		var from = { c: g.e.c + 2, co: 0, r: g.s.r, ro: 0 }, to = { c: g.e.c + 10, co: 0, r: g.s.r + 15, ro: 0 };
		var ch = chartBuild({ m: m, at: { from: from, to: to }, id: Date.now() });
		struct("Insert chart", function () { myCharts().push(ch); return []; }, true);
		S.objs = true; save(); toolState(); drawObjects(true); chShow("m:" + (myCharts().length - 1));
		toast("Added a " + type + " chart. Click it to change how it looks, drag it to move it.");
	}
	function deleteChart(i) { struct("Delete chart", function () { myCharts().splice(i, 1); return []; }, true); mcSel = -1; chClose(); drawObjects(true); }
	var mcDrag = null;
	$("xl-objs").addEventListener("pointerdown", function (e) {
		var x = e.target.closest("[data-mcx]"); if (x) { e.preventDefault(); e.stopPropagation(); deleteChart(+x.getAttribute("data-mcx")); return; }
		var o = e.target.closest("[data-mc]"); if (!o || e.button > 0) return;
		var i = +o.getAttribute("data-mc"), c = ws()["!mescharts"][i]; if (!c) return;
		mcSel = i; var p = hitCell(e, scroll);
		var pt = e.target.closest("[data-part]"); mcDrag = { i: i, part: pt && pt.getAttribute("data-part"), dr: p.dr, c: p.c, from: JSON.parse(JSON.stringify(c.at)), moved: false };
		try { o.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
		e.preventDefault(); drawObjects(true);
	});
	$("xl-objs").addEventListener("pointermove", function (e) {
		if (!mcDrag) return;
		var p = hitCell(e, scroll), dr = actualRow(p.dr) - actualRow(mcDrag.dr), dc = p.c - mcDrag.c, c = ws()["!mescharts"][mcDrag.i]; if (!c) return;
		if (!dr && !dc && !mcDrag.moved) return;
		mcDrag.moved = true;
		var f0 = mcDrag.from.from, t0 = mcDrag.from.to, nr = Math.max(0, f0.r + dr), nc = Math.max(0, f0.c + dc);
		c.at = { from: { c: nc, co: f0.co, r: nr, ro: f0.ro }, to: { c: t0.c + (nc - f0.c), co: t0.co, r: t0.r + (nr - f0.r), ro: t0.ro } };
		drawObjects(true);
	});
	$("xl-objs").addEventListener("pointerup", function () { var d = mcDrag; mcDrag = null; if (d && d.moved && file) { file.dirty = true; renderName(); autosave(); } else if (d) chShow("m:" + d.i, d.part); });
	$("xl-objs").addEventListener("keydown", function (e) { var o = e.target.closest && e.target.closest("[data-mc]"); if (o && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); deleteChart(+o.getAttribute("data-mc")); scroll.focus({ preventScroll: true }); } });
	// the editor's own tables and charts, as new parts for the .xlsx
	function mineParts(w, k) {
		var add = [], tl = w["!mestables"] || [], cl = w["!mescharts"] || [], d = w["!data"] || [];
		tl.forEach(function (t) {
			var texts = []; for (var c = t.g.s.c; c <= t.g.e.c; c++) texts.push(disp(d[t.g.s.r] && d[t.g.s.r][c]));
			t.cols = t.columns = O.tableColNames(texts); t.tot = t.totals ? totalsOf(t, d) : null;
			add.push({ tag: "tablePart", relType: O.REL.table, part: "xl/tables/tableMes" + t.id + ".xml", xml: O.tableXml(t), ctType: O.CT.table });
		});
		if (cl.length) {
			var list = cl.map(function (c, i) { return { from: c.at.from, to: c.at.to, name: "Chart " + (i + 1), rid: "rId" + (i + 1) }; });
			add.push({ tag: "drawing", relType: O.REL.drawing, part: "xl/drawings/drawingMes" + (k + 1) + ".xml", xml: O.drawingXml(list), ctType: O.CT.drawing,
				rels: cl.map(function (c, i) { return { id: "rId" + (i + 1), type: O.REL.chart, target: "xl/charts/chartMes" + (k + 1) + "_" + (i + 1) + ".xml" }; }),
				sub: cl.map(function (c, i) { return { part: "xl/charts/chartMes" + (k + 1) + "_" + (i + 1) + ".xml", xml: O.chartXml(c.m), ctType: O.CT.chart }; }) });
		}
		return add;
	}

	/* symbols (main_js/symbol-picker.js): where the cursor is in a cell or the formula bar, else at the end of the selected cell */
	var SY = window.MESSymbols ? MESSymbols.attach({ root: app, area: scroll, fallback: function (c) {
		if (!wb) return; if (!editing) { var cell = getCell(actualRow(sel.ar), sel.ac); startEdit((cell && cell.sp ? "" : editText(cell)) + c); } else { edEl().focus({ preventScroll: true }); document.execCommand("insertText", false, c); } } }) : null;
	/* ---------- Insert menu ---------- */
	if ($("xl-pvbtn")) $("xl-pvbtn").addEventListener("click", function () { var p = wb && pivotAt(actualRow(sel.ar), sel.ac); if (!p) return; if (pvPanelEl && !pvPanelEl.hidden && pvPanelP === p) pvClose(); else pvOpen(p); });
	if ($("xl-insmenu")) $("xl-insmenu").addEventListener("click", function (e) {
		var b = e.target.closest("[data-ins]"); if (!b) return; closeMenus();
		var w = b.getAttribute("data-ins");
		if (w === "table") insertTable(); else if (w === "total") totalHere(); else if (w === "time") timeDialog(); else if (w === "pivot") insertPivot(); else if (w.indexOf("chart:") === 0) insertChart(w.slice(6));
		else if (w === "fill-down") fillDown(); else if (w === "fill-right") fillRight();
		else if (w === "symbol" && SY) SY.open($("xl-insbtn"));
	});

	/* ---------- Tab / Enter like Excel: Tab at a table's last column goes to the start of the next row (a new row from its last
	   cell); Enter after a run of Tabs goes back to the column the run started in ---------- */
	var tabAnchor = null, tabKeep = false;
	function sel2(dr, c) { tabKeep = true; try { select(dr, c); } finally { tabKeep = false; } }
	function tabMove(back) {
		if (!wb) return;
		var ar = actualRow(sel.ar);
		if (!tabAnchor || tabAnchor.dr !== sel.ar) tabAnchor = { dr: sel.ar, c: sel.ac };
		var T = ar != null && !isSF() ? anyTableAt(ar, sel.ac) : null;
		if (T) {
			var g = T.g, first = g.s.r + (T.header ? 1 : 0), last = g.e.r - (T.totals ? 1 : 0);
			if (ar >= first && ar <= last) {
				if (!back && sel.ac >= g.e.c) {
					if (ar === last) { insertRows(last + 1, 1, T.totals ? null : T.t); toast("Added a row to " + T.name); }
					var nd = displayRow(ar + 1); if (nd == null) nd = sel.ar + 1;
					sel2(nd, g.s.c); tabAnchor = { dr: nd, c: g.s.c }; return;
				}
				if (back && sel.ac <= g.s.c && ar > first) { var pd = displayRow(ar - 1); if (pd != null) { sel2(pd, g.e.c); tabAnchor = null; return; } }
			}
		}
		sel2(sel.ar, Math.max(0, sel.ac + (back ? -1 : 1)));
	}
	function enterMove(back) {
		var a = tabAnchor; tabAnchor = null;
		if (!back && a && a.dr === sel.ar) { select(sel.ar + 1, a.c); return; }
		select(sel.ar + (back ? -1 : 1), sel.ac);
	}

	/* ---------- AutoComplete: typing text in a column offers the entries already in it (the table's column, or the rows near) ---------- */
	var acEl = null, acList = [], acIx = -1;
	function acHide() { if (acEl) acEl.hidden = true; acList = []; acIx = -1; }
	// the entry already in the column that the typed text equals apart from capitals (Excel keeps that entry's capitals)
	function acExact(typed) {
		if (!editing || editing.where !== "cell" || !typed || isFormulaText(typed)) return null;
		var ar = editing.ar, c = editing.c, d = data(), T = anyTableAt(ar, c), lo = T ? T.g.s.r + (T.header ? 1 : 0) : Math.max(base, ar - 2000), hi = T ? T.g.e.r - (T.totals ? 1 : 0) : Math.min(nRows - 1, ar + 2000), low = typed.toLowerCase();
		for (var k = 1; k <= Math.max(ar - lo, hi - ar); k++) for (var sgn = -1; sgn <= 1; sgn += 2) { var r = ar + sgn * k; if (r < lo || r > hi) continue; var cl = d[r] && d[r][c]; if (cl && !cl.f && (cl.t === "s" || cl.t === "str") && String(cl.v).toLowerCase() === low) return String(cl.v); }
		return null;
	}
	function acCandidates(typed) {
		if (!editing || editing.si !== si || !typed || isFormulaText(typed) || /^['\-+$(]?\d/.test(typed) || typed.length > 200) return [];
		var ar = editing.ar, c = editing.c, d = data(), T = anyTableAt(ar, c), lo, hi;
		if (T) { lo = T.g.s.r + (T.header ? 1 : 0); hi = T.g.e.r - (T.totals ? 1 : 0); } else { lo = Math.max(base, ar - 2000); hi = Math.min(nRows - 1, ar + 2000); }
		var low = typed.toLowerCase(), seen = {}, out = [];
		var look = function (r) {
			if (r === ar) return;
			var cl = d[r] && d[r][c]; if (!cl || cl.f || !(cl.t === "s" || cl.t === "str")) return;
			var v = String(cl.v == null ? "" : cl.v); if (v.length <= typed.length || v.toLowerCase().indexOf(low) !== 0) return;
			var key = v.toLowerCase(); if (seen[key]) { seen[key].n++; return; }
			seen[key] = { v: v, n: 1, d: Math.abs(r - ar) }; out.push(seen[key]);
		};
		for (var r = ar - 1; r >= lo; r--) look(r);
		for (var r2 = ar + 1; r2 <= hi; r2++) look(r2);
		out.sort(function (a, b) { return a.d - b.d; });
		return out.slice(0, 8).map(function (o) { return o.v; });
	}
	function acInput(ev) {
		if (editing.where !== "cell") { acHide(); return; }
		var v = ed.value, it = ev && ev.inputType || "";
		if (/^delete/.test(it) || ed.selectionStart !== v.length) { acHide(); return; }
		var list = acCandidates(v);
		if (!list.length) { acHide(); return; }
		// one match: fill in the rest, selected, so Enter / Tab keeps it and typing replaces it (Excel AutoComplete)
		if (list.length === 1 && /^insert/.test(it)) { var n = v.length; ed.value = v + list[0].slice(n); ed.setSelectionRange(n, ed.value.length); }
		acShow(v, list);
	}
	function acShow(typed, list) {
		if (!acEl) {
			acEl = document.createElement("div"); acEl.className = "xl-ac"; acEl.setAttribute("role", "listbox"); grid.appendChild(acEl);
			acEl.addEventListener("pointerdown", function (e) { e.preventDefault(); var b = e.target.closest("[data-ai]"); if (!b) return; acPick(+b.getAttribute("data-ai")); });
		}
		acList = list; acIx = -1;
		acEl.innerHTML = list.map(function (v, i) { return '<button type="button" role="option" tabindex="-1" data-ai="' + i + '"><b>' + esc(v.slice(0, typed.length)) + "</b>" + esc(v.slice(typed.length)) + "</button>"; }).join("") + "<small>" + (list.length > 1 ? "&darr; to choose, Enter to use" : "Enter keeps it, keep typing to change it") + "</small>";
		acEl.hidden = false;
		acEl.style.left = ed.style.left; acEl.style.top = (parseFloat(ed.style.top) + ed.offsetHeight + 2) + "px";
	}
	function acMark() { [].forEach.call(acEl.querySelectorAll("[data-ai]"), function (b, i) { b.classList.toggle("is-on", i === acIx); }); if (acIx >= 0) { ed.value = acList[acIx]; ed.setSelectionRange(ed.value.length, ed.value.length); fxin.value = ed.value; placeEditor(); } }
	function acPick(i) { if (!editing || !acList[i]) return; ed.value = acList[i]; fxin.value = ed.value; acHide(); ed.focus(); ed.setSelectionRange(ed.value.length, ed.value.length); placeEditor(); }
	function acKey(e) {
		if (!acEl || acEl.hidden || !acList.length) return false;
		if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); acIx = e.key === "ArrowDown" ? Math.min(acList.length - 1, acIx + 1) : Math.max(-1, acIx - 1); acMark(); return true; }
		if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); acHide(); return true; }
		return false;
	}

	/* ---------- data validation: drop-down lists and limits set in Excel (Data > Data Validation) ---------- */
	function dvRules(w) { var x = sx(w); if (!x || !O.parseDv) return []; if (!x.__dv || x.__dv.a !== x.dvRaw || x.__dv.b !== x.extRaw) x.__dv = { a: x.dvRaw, b: x.extRaw, r: O.parseDv(x.dvRaw, x.extRaw) }; return x.__dv.r; }
	function dvAt(ar, c) {
		if (ar == null) return null; var l = dvRules();
		for (var i = 0; i < l.length; i++) for (var j = 0; j < l[i].ranges.length; j++) { var g = l[i].ranges[j]; if (ar >= g.s.r && ar <= g.e.r && c >= g.s.c && c <= g.e.c) return l[i]; }
		return null;
	}
	// a rule's formula for the cell (ar, c): written for the top-left cell of its range
	function dvEval(R, f, ar, c) {
		if (f == null) return null; if (/^-?\d+(\.\d+)?$/.test(f)) return +f;
		var name = wb.SheetNames[si], g = R.ranges[0], C = ensureCalc(), src = O.shiftFormula(f, ar - g.s.r, c - g.s.c);
		var get = function (sheet, r, cc) { var w = sheet ? wb.Sheets[sheet] : ws(), row = w && (w["!data"] || [])[r]; var v = X.cellValue(row ? row[cc] : undefined); return v == null ? 0 : v; };
		try { var v = X.calc(src, get, name); return X.isErr(v) ? null : v; } catch (e) { return null; }
	}
	// the choices of a list rule, as they show in their cells -> [text] | null when the list cannot be worked out
	function dvItems(R, ar, c) {
		var q = O.listItems(R.f1); if (q) return q;
		var f = String(R.f1 || "").replace(/^=/, "").trim(), nm = bookNames()[f.toUpperCase()]; if (nm) f = String(nm).replace(/^=/, "");
		var g0 = R.ranges[0]; if (!nm) f = O.shiftFormula(f, ar - g0.s.r, c - g0.s.c);
		var m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3})$/i.exec(f), sh = null, g = null;
		if (m) { sh = m[1] ? m[1].replace(/''/g, "'") : m[2] || wb.SheetNames[si]; g = X.parseRange(m[3].replace(/\$/g, "")); if (!g) { var cm = m[3].replace(/\$/g, "").split(":"); g = { s: { r: 0, c: X.colIndex(cm[0]) }, e: { r: 1048575, c: X.colIndex(cm[1]) } }; } }
		if (!g) { var t = /^INDIRECT\(\s*"([A-Za-z_][\w.]*)\[(?:\[[^\]]*\],)?\[?([^\]]+)\]?\]"\s*\)$/i.exec(f); if (t) wb.SheetNames.forEach(function (n) { (sx(wb.Sheets[n]) ? sx(wb.Sheets[n]).tables : []).concat(wb.Sheets[n]["!mestables"] || []).forEach(function (T) { var i = (T.columns || []).findIndex(function (cn) { return String(cn && cn.name || cn).toLowerCase() === t[2].toLowerCase(); }); if (T.name.toLowerCase() === t[1].toLowerCase() && i >= 0) { sh = n; g = { s: { r: T.g.s.r + (T.header === false ? 0 : 1), c: T.g.s.c + i }, e: { r: T.g.e.r - (T.totals ? 1 : 0), c: T.g.s.c + i } }; } }); }); }
		var w = g && wb.Sheets[sh]; if (!w) return null;
		var d = w["!data"] || [], out = [];
		for (var r = g.s.r; r <= Math.min(g.e.r, d.length - 1) && out.length < 5000; r++) for (var cc = g.s.c; cc <= g.e.c; cc++) { var cl = d[r] && d[r][cc], s = cl ? disp(cl) : ""; if (s !== "") out.push(s); }
		return out;
	}
	// what is wrong with typing text into the cell -> null | {stop, text}
	function dvCheck(ar, c, text) {
		var R = dvAt(ar, c); if (!R || !R.err || text === "" || isFormulaText(text)) return null;
		var p = X.parseInput(text), v = p.t === "z" || p.f != null ? null : p.v, items = R.type === "list" ? dvItems(R, ar, c) : null;
		if (R.type === "list" && items && O.dvOk(R, text, null, null, items)) return null;
		if (O.dvOk(R, R.type === "list" || R.type === "textLength" ? text : v, dvEval(R, R.f1, ar, c), dvEval(R, R.f2, ar, c), items)) return null;
		var say = (R.errTitle ? R.errTitle + ": " : "") + (R.errText || (R.type === "list" ? "This cell only takes a value from its list." : "This cell only takes certain values (a rule set in the file)."));
		return { stop: R.style === "stop", text: say };
	}
	var dvEl = null, dvFor = null;
	function dvHide() { if (dvEl && !dvEl.hidden) { var had = dvEl.contains(document.activeElement); dvEl.hidden = true; if (had) scroll.focus({ preventScroll: true }); } }
	function dvPick(v) { var at = dvFor; dvHide(); if (!at || at.si !== si) return; scroll.focus({ preventScroll: true }); setCells([{ r: at.ar, c: at.c, text: v }], "Choose " + X.a1(at.ar, at.c)); }
	function dvOpen() {
		var ar = actualRow(sel.ar), c = sel.ac, R = dvAt(ar, c); if (!R || R.type !== "list") return;
		var items = dvItems(R, ar, c); if (!items) { toast("The choices for this cell come from a formula this page cannot work out. You can still type a value."); return; }
		if (!items.length) { toast("The list for this cell is empty."); return; }
		if (!dvEl) {
			dvEl = document.createElement("div"); dvEl.className = "xl-ac xl-dv"; grid.appendChild(dvEl);
			dvEl.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
			dvEl.addEventListener("click", function (e) { var b = e.target.closest("[data-dv]"); if (b) dvPick(b.getAttribute("data-dv")); });
			dvEl.addEventListener("input", function (e) { var q = e.target.value.trim().toLowerCase(), first = null; [].forEach.call(dvEl.querySelectorAll("[data-dv]"), function (b) { b.hidden = !!q && b.textContent.toLowerCase().indexOf(q) < 0; b.classList.remove("is-on"); if (!b.hidden && !first) first = b; }); if (first) first.classList.add("is-on"); dvEl.querySelector(".xl-dvnone").hidden = !!first; });
			dvEl.addEventListener("keydown", function (e) {
				var bs = [].filter.call(dvEl.querySelectorAll("[data-dv]"), function (b) { return !b.hidden; }), i = bs.findIndex(function (b) { return b.classList.contains("is-on"); });
				if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); dvHide(); scroll.focus({ preventScroll: true }); }
				else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); if (!bs.length) return; var n = Math.max(0, Math.min(bs.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))); bs.forEach(function (b, k) { b.classList.toggle("is-on", k === n); }); bs[n].scrollIntoView({ block: "nearest" }); }
				else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (bs[i]) dvPick(bs[i].getAttribute("data-dv")); }
				else e.stopPropagation();
			});
			document.addEventListener("pointerdown", function (e) { if (!dvEl.hidden && !dvEl.contains(e.target) && !(e.target.closest && e.target.closest(".xl-dvb"))) dvHide(); }, true);
			scroll.addEventListener("scroll", dvHide);
		}
		dvFor = { si: si, ar: ar, c: c };
		var now = disp(getCell(ar, c)).trim().toLowerCase(), hit = items.findIndex(function (v) { return v.trim().toLowerCase() === now; });
		dvEl.innerHTML = (items.length >= 10 ? '<input type="search" class="xl-in" placeholder="Find one of ' + items.length + '" aria-label="Find a choice">' : "") + '<div class="xl-dvl" role="listbox" tabindex="-1">' + items.map(function (v, i) { return '<button type="button" role="option" tabindex="-1" class="' + (i === Math.max(0, hit) ? "is-on" : "") + '" aria-selected="' + (i === hit) + '" data-dv="' + esc(v) + '">' + esc(v) + "</button>"; }).join("") + '<small class="xl-dvnone" hidden>Nothing in the list matches.</small></div>';
		dvEl.hidden = false;
		var a = grid.querySelector(".xl-act"), G = grid.getBoundingClientRect(), r = a ? a.getBoundingClientRect() : { left: G.left + 40, bottom: G.top + 40, top: G.top + 40, width: 0 };
		dvEl.style.minWidth = Math.max(140, Math.min(360, r.width)) + "px";
		var h = dvEl.offsetHeight, below = G.bottom - r.bottom - 4;
		dvEl.style.left = Math.max(2, Math.min(r.left - G.left, G.width - dvEl.offsetWidth - 4)) + "px";
		dvEl.style.top = Math.max(2, h <= below || below >= r.top - G.top ? Math.min(r.bottom - G.top + 1, G.height - h - 2) : r.top - G.top - h - 1) + "px";
		var on = dvEl.querySelector(".is-on"); if (on) on.scrollIntoView({ block: "nearest" });
		(dvEl.querySelector("input") || dvEl.querySelector(".xl-dvl")).focus({ preventScroll: true });
	}

	/* ---------- Edit actions (Edit menu, right-click menu) ---------- */
	function cellAct(a) {
		if (!wb) return;
		if (editing && a !== "edit" && !commitEdit()) return;
		var R = selRect();
		switch (a) {
			case "cut": case "copy": {
				var o = doCopy(a === "cut"); if (!o) return;
				var done = function () { toast((a === "cut" ? "Cut" : "Copied") + (a === "cut" ? ": select where it goes and paste" : "")); };
				try { if (navigator.clipboard && window.ClipboardItem) navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([o.text], { type: "text/plain" }), "text/html": new Blob([o.html], { type: "text/html" }) })]).then(done, function () { navigator.clipboard.writeText(o.text).then(done, done); }); else if (navigator.clipboard) navigator.clipboard.writeText(o.text).then(done, done); else done(); } catch (err) { done(); }
				break;
			}
			case "paste": case "pastev": {
				var useText = function (t) { if (a === "paste" && clip && (t == null || clipSame(t))) pasteInternal(); else if (t != null) pasteText(t); else if (clip) { if (a === "paste") pasteInternal(); else pasteText(clip.text); } else toast("Nothing to paste. Copy something first, or press Ctrl+V."); };
				if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(useText, function () { useText(null); }); else useText(null);
				break;
			}
			case "clear": clearSel(); break;
			case "fclear": clearFormats(); break;
			case "painter": painterPick(false); break;
			case "olink": openLinkAt(sel.ar, sel.ac); break;
			case "clink": { var lk = cellLink(getCell(actualRow(sel.ar), sel.ac)); if (lk && navigator.clipboard) navigator.clipboard.writeText(lk).then(function () { toast("Link copied."); }, function () { toast(lk); }); break; }
			case "time": timeDialog(); break;
			case "filld": fillDown(); break;
			case "fillr": fillRight(); break;
			case "edit": scroll.focus({ preventScroll: true }); startEdit(); break;
			case "all": $("xl-corner").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); break;
			case "find": $("xl-q").focus(); $("xl-q").select(); break;
			case "sasc": sortBy(1); break;
			case "sdesc": sortBy(-1); break;
			case "fval": { var cl = getCell(actualRow(sel.ar), sel.ac); if (disp(cl) === "") pushFilter({ c: sel.ac, op: "blank" }); else pushFilter({ c: sel.ac, op: "eq", v: disp(cl) }); computeView(); toast("Showing only the rows where column " + X.colName(sel.ac) + (disp(cl) === "" ? " is empty." : " is “" + disp(cl) + "”.")); break; }
			case "table": insertTable(); break;
			case "frz": setFreeze("sel"); break;
			case "fitr": autoFit("rows"); break;
			case "fitc": autoFit("cols"); break;
			case "fitrs": autoFit("rows", true); break;
			case "fitcs": autoFit("cols", true); break;
			case "total": totalHere(); break;
			case "t-sum": case "t-average": case "t-count": case "t-max": case "t-min": { var T3 = anyTableAt(actualRow(sel.ar), sel.ac); if (T3) totalFn(T3.t, sel.ac, a.slice(2)); break; }
			case "trow": { var ar = actualRow(R.r2), T = anyTableAt(ar, sel.ac); if (T) { insertRows(ar + 1, 1, ar === T.g.e.r ? T.t : null); select(displayRow(ar + 1), sel.ac); } break; }
			case "tsasc": case "tsdesc": { var T2 = anyTableAt(actualRow(sel.ar), sel.ac); if (T2) sortTable(T2.t, sel.ac, a === "tsasc" ? 1 : -1); break; }
			default: rowsCols(a);
		}
	}
	/* ---------- right-click menu (instead of the device's) ---------- */
	var cmEl = null;
	function closeCm() { if (cmEl) { cmEl.remove(); cmEl = null; } }
	function cmOpen(x, y, where) {
		closeCm();
		var R = selRect(), nr = R.r2 - R.r1 + 1, ncl = R.c2 - R.c1 + 1, ar = actualRow(sel.ar), T = ar != null ? anyTableAt(ar, sel.ac) : null, sf = isSF();
		var rows = nr > 1 ? nr + " rows" : "row", cols = ncl > 1 ? ncl + " columns" : "column";
		var it = [];
		var add = function (label, act, key, off) { it.push('<button type="button" role="menuitem" data-ca="' + act + '"' + (off ? " disabled" : "") + "><span>" + label + "</span>" + (key ? "<kbd>" + kT(key) + "</kbd>" : "") + "</button>"); };
		var hr = function () { it.push("<hr>"); }, head = function (t) { it.push('<div class="xl-cmh">' + t + "</div>"); };
		var lnk = where === "cell" && ar != null ? cellLink(getCell(ar, sel.ac)) : null;
		if (lnk) { add("Open link in a new tab", "olink", "Ctrl+click"); add("Copy link", "clink"); hr(); }
		add("Cut", "cut", "Ctrl+X"); add("Copy", "copy", "Ctrl+C"); add("Paste", "paste", "Ctrl+V"); add("Paste values only", "pastev");
		hr();
		if (where !== "col") { add("Insert " + (nr > 1 && where === "row" ? nr + " rows" : "row") + " above", "row-above", "Ctrl+Shift+="); add("Insert " + (nr > 1 && where === "row" ? nr + " rows" : "row") + " below", "row-below"); }
		if (where !== "row") { add("Insert column left", "col-left"); add("Insert column right", "col-right"); }
		if (where !== "col") add("Delete " + rows, "row-del", "Ctrl+-");
		if (where !== "row") add("Delete " + cols, "col-del");
		add("Clear contents", "clear", "Delete"); add("Clear formats", "fclear"); add("Format Painter", "painter");
		hr();
		var fitOn = where === "cell" && nr === 1 && ncl === 1 && T ? " (" + esc(T.name) + ")" : "";
		if (where !== "col") add("AutoFit row height" + (where === "row" ? (nr > 1 ? " (" + nr + " rows)" : "") : fitOn), "fitr");
		if (where !== "row") add("AutoFit column width" + (where === "col" ? (ncl > 1 ? " (" + ncl + " columns)" : "") : fitOn), "fitc");
		if (where === "cell") {
			hr(); if (ar != null && X.clockOf(getCell(ar, sel.ac))) add("Add or subtract time…", "time");
			add("Fill down", "filld", "Ctrl+D"); add("Fill right", "fillr", "Ctrl+R");
			if (T) {
				if (T.totals && ar === T.g.e.r) { hr(); head("Total of this column"); add("Sum", "t-sum"); add("Average", "t-average"); add("Count", "t-count"); add("Largest", "t-max"); add("Smallest", "t-min"); }
				hr(); head("Table " + esc(T.name)); add(T.totals ? "Remove the total row" : "Add a total row", "total"); add("Add a table row below", "trow"); add("Sort table A to Z", "tsasc", null, sf); add("Sort table Z to A", "tsdesc", null, sf); }
			hr(); head("View (the file is not changed)"); add("Sort sheet A to Z by this column", "sasc"); add("Sort sheet Z to A", "sdesc"); add("Show only rows with this value", "fval");
			hr(); if (!T) add("Make a table from these cells", "table"); add("Freeze panes here", "frz"); add("Edit the cell", "edit", "F2");
		}
		var m = document.createElement("div"); m.className = "xl-menu xl-cmenu"; m.setAttribute("role", "menu"); m.innerHTML = it.join("");
		root.appendChild(m); cmEl = m;
		var w = m.offsetWidth, h = m.offsetHeight;
		m.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 6)) + "px"; m.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 6)) + "px";
		m.addEventListener("click", function (e) { var b = e.target.closest("[data-ca]"); if (!b || b.disabled) return; closeCm(); scroll.focus({ preventScroll: true }); cellAct(b.getAttribute("data-ca")); });
		m.addEventListener("keydown", function (e) {
			var bs = [].slice.call(m.querySelectorAll("button:not([disabled])")), i = bs.indexOf(document.activeElement);
			if (e.key === "Escape") { e.preventDefault(); closeCm(); scroll.focus({ preventScroll: true }); }
			else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length].focus(); }
		});
		var f = m.querySelector("button:not([disabled])"); if (f) f.focus({ preventScroll: true });
	}
	function onCtx(e) {
		if (!wb) return;
		e.preventDefault();
		if (editing && !commitEdit()) return;
		var where = "cell", R = selRect(), p = null;
		var rh = e.target.closest && e.target.closest("[data-dr]"), ch = e.target.closest && e.target.closest("#xl-colh [data-c]");
		if (rh && (e.currentTarget.id === "xl-rowh" || e.currentTarget.id === "xl-frzh")) { where = "row"; var dr = +rh.getAttribute("data-dr"); if (!(sel.mode === "row" && dr >= R.r1 && dr <= R.r2)) rowHeadDown.call(e.currentTarget, { target: rh, shiftKey: false, preventDefault: function () {} }); }
		else if (ch) { where = "col"; var c = +ch.getAttribute("data-c"); if (!(sel.mode === "col" && c >= R.c1 && c <= R.c2)) { sel.ac = sel.fc = c; sel.ar = minRow(); sel.fr = Math.max(minRow(), dataN() - 1); sel.mode = "col"; clampSel(); showActive(); render(); } }
		else if (e.currentTarget === scroll) { p = hitCell(e, scroll); if (!(p.dr >= R.r1 && p.dr <= R.r2 && p.c >= R.c1 && p.c <= R.c2)) select(p.dr, p.c); }
		scroll.focus({ preventScroll: true });
		cmOpen(e.clientX, e.clientY, where);
	}
	[scroll, $("xl-rowh"), $("xl-frzh"), $("xl-colh"), $("xl-frz"), $("xl-frzc"), $("xl-fcols")].forEach(function (el) { el.addEventListener("contextmenu", onCtx); });
	document.addEventListener("pointerdown", function (e) { if (cmEl && !e.target.closest(".xl-cmenu")) closeCm(); }, true);
	scroll.addEventListener("scroll", closeCm, { passive: true });
	// Shift+F10 / the menu key open it at the selected cell
	scroll.addEventListener("keydown", function (e) {
		if (!wb || editing || !(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) return;
		e.preventDefault(); var g = grid.getBoundingClientRect(), I = scrollInfo();
		cmOpen(g.left + HW + colX[sel.ac + 1] - (sel.ac < FC ? 0 : I.sl), g.top + CHH + FR + YD(sel.ar + 1) - I.P, "cell");
	});

	/* ---------- light / dark switch in the top bar (Fill window and full screen hide the page's own one) ---------- */
	function themeIcon() { var b = $("xl-theme"); if (b) { b.innerHTML = isDark() ? "&#9728;&#65038;" : "&#9790;"; b.title = isDark() ? "Switch to light" : "Switch to dark"; } }
	$("xl-theme").onclick = function () {
		var site = document.getElementById("themeToggleBtn");
		if (site) site.click();
		else { var d = !isDark(); document.body.classList.toggle("dark-mode", d); try { localStorage.setItem("theme", d ? "dark" : "light"); } catch (e) { /* ignore */ } }
		themeIcon();
	};
	themeIcon();

	/* ---------- zoom (rows, columns, cell text and objects scale; the row / column headers keep their size) ---------- */
	var ZSTEPS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400];
	function zoomPaint() { var p = Math.round(ZM * 100); $("xl-zpct").textContent = p + "%"; $("xl-zr").value = p; $("xl-zout").disabled = p <= 25; $("xl-zin").disabled = p >= 400; }
	function zoomVars(pct) { var z = pct / 100; ZM = z; RH = Math.max(6, Math.round(24 * z)); grid.style.setProperty("--xl-z", String(z)); zoomPaint(); }
	// each sheet has its own zoom, like Excel (the file's, or the one set here); a sheet with none, and a narrow screen, use the last one set
	function ownZoom() { return wb && grid.clientWidth >= 700; }
	function zoomSheet() { var x = sx(), z = ownZoom() && (ws()["!meszoom"] || (x && x.view && x.view.ownZoom)) || S.zoom || 100; if (z !== Math.round(ZM * 100)) zoomVars(Math.max(25, Math.min(400, z))); }
	function setZoom(pct, quiet) {
		pct = Math.max(25, Math.min(400, Math.round(pct)));
		var x0 = wb && !quiet ? sx() : null; if (!quiet && ownZoom()) ws()["!meszoom"] = pct;
		if (!(x0 && x0.view && x0.view.ownZoom && ownZoom())) { S.zoom = pct; save(); }
		zoomVars(pct);
		if (!wb || quiet) return;
		if (editing) commitEdit();
		layout(); render(); drawObjects(true); showActive(); status();
	}
	function zoomStep(dir) { var p = Math.round(ZM * 100), n = p; if (dir > 0) { for (var i = 0; i < ZSTEPS.length; i++) if (ZSTEPS[i] > p) { n = ZSTEPS[i]; break; } } else { for (var k = ZSTEPS.length - 1; k >= 0; k--) if (ZSTEPS[k] < p) { n = ZSTEPS[k]; break; } } setZoom(n); }
	$("xl-zout").onclick = function () { zoomStep(-1); };
	$("xl-zin").onclick = function () { zoomStep(1); };
	$("xl-zpct").onclick = function () { setZoom(100); };
	$("xl-zr").addEventListener("input", function () { setZoom(+this.value); });
	/* zoom with Ctrl / Cmd + wheel or a pinch on the trackpad: the cell under the pointer stays under the pointer */
	var zLive = 0, zGoal = 0, zT = 0, zAt = null;
	function zoomAt(pct, cx, cy) {
		var r = scroll.getBoundingClientRect(), px = Math.max(0, Math.min(scroll.clientWidth, cx - r.left)), py = Math.max(0, Math.min(scroll.clientHeight, cy - r.top)), I = scrollInfo();
		var X0 = px + I.sl + FW, Y0 = py + I.P, c = Math.max(FC, colAt(X0)), dr = Math.max(0, Math.min(NR - 1, drAt(Y0))), fx = (X0 - colX[c]) / Math.max(1, colX[c + 1] - colX[c]), fy = (Y0 - YD(dr)) / Math.max(1, rowH(dr));
		setZoom(pct); r = scroll.getBoundingClientRect(); px = cx - r.left; py = cy - r.top; I = scrollInfo();
		scroll.scrollLeft = Math.max(0, colX[c] + fx * (colX[c + 1] - colX[c]) - FW - px);
		var P = Math.max(0, YD(dr) + fy * rowH(dr) - py); scroll.scrollTop = (I.T > I.H && I.H > I.vh) ? P * (I.H + RH - I.vh) / (I.T + RH - I.vh) : P; render();
	}
	grid.addEventListener("wheel", function (e) {
		if (!wb) return;
		if (e.ctrlKey || e.metaKey) {
			e.preventDefault(); if (Date.now() - zLive > 250) zGoal = ZM * 100; zLive = Date.now();
			/* one notch of a mouse wheel = about 6%, a pinch follows the fingers */
			var d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1); zGoal = Math.max(25, Math.min(400, zGoal * Math.exp(-(Math.abs(d) >= 50 ? (d > 0 ? 1 : -1) * 0.06 : d * 0.006))));
			zAt = [e.clientX, e.clientY]; if (!zT) zT = setTimeout(function () { zT = 0; var g = Math.abs(zGoal - 100) < 2 ? 100 : zGoal; if (Math.round(g) !== Math.round(ZM * 100)) zoomAt(g, zAt[0], zAt[1]); }, 16);
			return;
		}
		/* over the frozen rows / columns, the row numbers and the letters the sheet itself has to be told to move */
		if (scroll.contains(e.target) || e.target.closest(".xl-chp, .xl-pvp, .xl-menu, textarea, select")) return;
		var k = e.deltaMode === 1 ? RH : e.deltaMode === 2 ? scroll.clientHeight : 1, dx = e.deltaX * k, dy = e.deltaY * k; if (e.shiftKey && !dx) { dx = dy; dy = 0; }
		var t0 = scroll.scrollTop, l0 = scroll.scrollLeft; scroll.scrollTop += dy; scroll.scrollLeft += dx; if (scroll.scrollTop !== t0 || scroll.scrollLeft !== l0) e.preventDefault();
	}, { passive: false });
	root.addEventListener("keydown", function (e) {
		if (!(e.ctrlKey || e.metaKey) || e.altKey || !wb || e.defaultPrevented) return;
		if (e.key === "=" || e.key === "+") { e.preventDefault(); zoomStep(1); } else if (e.key === "-" && !e.shiftKey && !(document.activeElement === scroll && sel.mode)) { e.preventDefault(); zoomStep(-1); } else if (e.key === "0") { e.preventDefault(); setZoom(100); }
	});
	setZoom(S.zoom || 100, true);

	/* ---------- the toolbars: all of them, one line that slides sideways, or hidden (drag the handle under them, or press it) ---------- */
	var tools = $("xl-tools"), tgrip = $("xl-tgrip");
	function lowScreen() { return app.classList.contains("mes-pfill") && (app.clientHeight < 520 || app.clientWidth < 560); }
	function toolsState() { var k = lowScreen() ? "toolsLow" : "tools"; return S[k] == null ? (lowScreen() ? 1 : 2) : S[k]; }
	function toolsPaint() {
		var n = toolsState(), low = lowScreen(); app.classList.toggle("is-lowscr", low && app.clientHeight < 520); [0, 1, 2].forEach(function (i) { tools.classList.toggle("is-" + i, i === n); });
		tgrip.setAttribute("aria-valuenow", n); tgrip.title = ["Show the tools", "One line of tools: drag down for all, up to hide", "Drag up for one line of tools or none"][n]; $("xl-tgl").textContent = n ? "" : "\u25be Tools";
	}
	function toolsSet(n) { n = Math.max(0, Math.min(2, n)); if (n === toolsState()) return; S[lowScreen() ? "toolsLow" : "tools"] = n; save(); closeMenus(); toolsPaint(); layout(); render(); if (editing) placeEditor(); chPlace(); }
	(function () {
		var y0 = 0, n0 = 0, moved = false, on = false;
		tgrip.addEventListener("pointerdown", function (e) { on = true; moved = false; y0 = e.clientY; n0 = toolsState(); try { tgrip.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } e.preventDefault(); });
		tgrip.addEventListener("pointermove", function (e) { if (!on) return; var d = e.clientY - y0; if (Math.abs(d) > 6) moved = true; if (moved && Math.abs(d) > 22) toolsSet(n0 + (d > 0 ? Math.ceil((d - 22) / 60) : -Math.ceil((-d - 22) / 60))); });
		tgrip.addEventListener("pointerup", function () { if (on && !moved) toolsSet(toolsState() ? 0 : lowScreen() ? 1 : 2); on = false; });
		tgrip.addEventListener("pointercancel", function () { on = false; });
		tgrip.addEventListener("keydown", function (e) { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); toolsSet(toolsState() + (e.key === "ArrowUp" ? -1 : 1)); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); toolsSet(toolsState() ? 0 : lowScreen() ? 1 : 2); } });
		window.addEventListener("resize", toolsPaint); toolsPaint();
	})();

	/* ---------- fill window / full screen ---------- */
	function addPanel() { if (window.MESPanel) window.MESPanel.add(app, { bar: $("xl-pv"), noEsc: true, noTheme: true, remember: "excel", onChange: function () { toolsPaint(); layout(); render(); } }); toolsPaint(); }
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);

	/* ---------- start ---------- */
	$("xl-hdr").setAttribute("aria-pressed", String(S.freeze));
	showRecent();
	var q = /[?&]new=1/.test(location.search);
	restoreSession(q);
	// dark mode switched: cell colours (dark text without a fill is lightened) and charts follow
	if (window.MutationObserver) { var wasDark = isDark(); new MutationObserver(function () { var d = isDark(); if (d !== wasDark) { wasDark = d; cssCache = {}; themeIcon(); if (wb) { render(); drawObjects(true); } } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); }
	if (window.MESGrip) MESGrip.add(document.getElementById("xl-grid"), { key: "mes-excel:h", min: 220 });
	/* ---------- keyboard shortcuts: see them and change them (like /video); saved in localStorage mes-excel:keys ----------
	   A changed key is turned into the original key the editor already understands (a synthetic keydown), so every
	   handler stays as it is. Keys typed into a cell, the formula bar or another box are never changed. */
	var KACT = [
		["edgeDown", "Jump down to the end of the data / table", "Move", ["Ctrl+ArrowDown"]], ["edgeUp", "Jump up to the end of the data / table", "Move", ["Ctrl+ArrowUp"]],
		["edgeRight", "Jump right to the end of the data / table", "Move", ["Ctrl+ArrowRight"]], ["edgeLeft", "Jump left to the end of the data / table", "Move", ["Ctrl+ArrowLeft"]],
		["top", "Go to the first cell", "Move", ["Ctrl+Home"]], ["end", "Go to the last cell with data", "Move", ["Ctrl+End"]], ["rowStart", "Go to the start of the row", "Move", ["Home"]],
		["pgDown", "One screen down", "Move", ["PageDown"]], ["pgUp", "One screen up", "Move", ["PageUp"]],
		["selDown", "Select down to the end of the data / table", "Select", ["Ctrl+Shift+ArrowDown"]], ["selUp", "Select up to the end of the data / table", "Select", ["Ctrl+Shift+ArrowUp"]],
		["selRight", "Select right to the end of the data / table", "Select", ["Ctrl+Shift+ArrowRight"]], ["selLeft", "Select left to the end of the data / table", "Select", ["Ctrl+Shift+ArrowLeft"]],
		["selAll", "Select everything", "Select", ["Ctrl+A"]],
		["edit", "Edit the cell", "Edit", ["F2"]], ["clear", "Clear the selected cells", "Edit", ["Delete", "Backspace"]],
		["fillDown", "Fill down", "Edit", ["Ctrl+D"]], ["fillRight", "Fill right", "Edit", ["Ctrl+R"]],
		["undo", "Undo", "Edit", ["Ctrl+Z"]], ["redo", "Redo", "Edit", ["Ctrl+Y", "Ctrl+Shift+Z"]], ["find", "Find in the sheet", "Edit", ["Ctrl+F"]],
		["menu", "Right-click menu of the cell", "Edit", ["Shift+F10", "ContextMenu"]],
		["insRows", "Insert rows / columns (with rows or columns selected)", "Rows & columns", ["Ctrl++"]], ["delRows", "Delete the selected rows / columns", "Rows & columns", ["Ctrl+-"]],
		["open", "Open a file", "File", ["Ctrl+O"]], ["save", "Save", "File", ["Ctrl+S"]], ["print", "Print / PDF", "File", ["Ctrl+P"]],
		["nextSheet", "Next sheet", "Move", ["Alt+ArrowRight"]], ["prevSheet", "Previous sheet", "Move", ["Alt+ArrowLeft"]],
		["bold", "Bold", "Format", ["Ctrl+B"]], ["italic", "Italic", "Format", ["Ctrl+I"]], ["underline", "Underline", "Format", ["Ctrl+U"]],
		["nextFile", "Next open file (tab)", "File", ["Alt+PageDown"]], ["prevFile", "Previous open file (tab)", "File", ["Alt+PageUp"]],
		["zoomIn", "Zoom in", "View", ["Ctrl+="]], ["zoom100", "Zoom 100%", "View", ["Ctrl+0"]]
	];
	var KFIXEDTXT = "Always the same: the arrows, Shift + arrows (select), Tab, Enter, Esc, Ctrl+C / X / V (copy, cut, paste), F4 while typing a formula ($ signs), Ctrl+- zooms out when no row or column is selected, and any key you type into a cell.";
	var kCustom = {}; try { kCustom = JSON.parse(localStorage.getItem("mes-excel:keys") || "{}") || {}; } catch (x) { kCustom = {}; }
	function kSave() { try { if (Object.keys(kCustom).length) localStorage.setItem("mes-excel:keys", JSON.stringify(kCustom)); else localStorage.removeItem("mes-excel:keys"); } catch (x) { /* ignore */ } }
	function kDef(a) { for (var i = 0; i < KACT.length; i++) if (KACT[i][0] === a) return KACT[i]; return null; }
	function kKeys(a) { return kCustom[a] ? kCustom[a].slice() : kDef(a)[3].slice(); }
	function kChanged(a) { return !!kCustom[a] && kCustom[a].join("|") !== kDef(a)[3].join("|"); }
	function kSet(a, list) { if (list.join("|") === kDef(a)[3].join("|")) delete kCustom[a]; else kCustom[a] = list; }
	function kMap() { var m = {}; KACT.forEach(function (d) { kKeys(d[0]).forEach(function (k) { m[k] = d[0]; }); }); return m; }
	var kDefaults = {}; KACT.forEach(function (d) { d[3].forEach(function (k) { kDefaults[k] = d[0]; }); });
	// a pressed key as a name: "Ctrl+Shift+ArrowDown", "Alt+PageUp", "F2"; Cmd counts as Ctrl; Shift is left out of a symbol it already made ("+")
	function kName(e) {
		var k = e.key; if (k === " " || k === "Spacebar") k = "Space"; if (/^[a-z]$/i.test(k)) k = k.toUpperCase();
		var sym = k.length === 1 && !/[A-Z0-9]/.test(k);
		return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey && !sym ? "Shift+" : "") + k;
	}
	var kMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
	function kLabel(n) { return kT(n).replace(/ArrowDown/, "↓").replace(/ArrowUp/, "↑").replace(/ArrowLeft/, "←").replace(/ArrowRight/, "→").replace(/PageDown/, "Page Down").replace(/PageUp/, "Page Up").replace(/ContextMenu/, "Menu key").replace(/\+(?=.)/g, " + "); }
	function kParse(n) {
		var p = n === "Ctrl++" ? ["Ctrl", "+"] : n.split("+"), key = p.pop(); if (key === "" ) key = "+";
		if (key === "Space") key = " "; else if (/^[A-Z]$/.test(key)) key = key.toLowerCase();
		return { key: key, ctrlKey: p.indexOf("Ctrl") >= 0, altKey: p.indexOf("Alt") >= 0, shiftKey: p.indexOf("Shift") >= 0 || key === "+" };
	}
	function kRefused(n) {
		if (/^(Shift\+)?(ArrowDown|ArrowUp|ArrowLeft|ArrowRight|Tab|Enter|Escape)$/.test(n)) return kLabel(n) + " always moves / types in the sheet, so it can't be used.";
		if (/^Ctrl\+[CXV]$/.test(n)) return kLabel(n) + " is copy / cut / paste and stays that way.";
		if (/^(Shift\+)?(.|Space)$/.test(n)) return kT("A key on its own types into the cell. Hold Ctrl (Cmd) or Alt with it, or use an F key.");
		if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(n.split("+").pop())) return "";
		return null;
	}
	var kSynth = typeof WeakSet === "function" ? new WeakSet() : null;
	document.addEventListener("keydown", function (e) {
		if (!wb || (kSynth && kSynth.has(e)) || !Object.keys(kCustom).length) return;
		var ae = document.activeElement, inUs = root.contains(ae) || app.classList.contains("mes-pfill") || ae === document.body;
		if (!inUs || (ae && (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) || ae.isContentEditable)) || kDlg) return;
		var n = kName(e), a = kMap()[n];
		if (a) {
			if (kDef(a)[3].indexOf(n) >= 0) return;   // still the normal key: the editor handles it as before
			e.preventDefault(); e.stopImmediatePropagation();
			var o = kParse(kDef(a)[3][0]), ev = new KeyboardEvent("keydown", { key: o.key, ctrlKey: o.ctrlKey, altKey: o.altKey, shiftKey: o.shiftKey, bubbles: true, cancelable: true });
			if (kSynth) kSynth.add(ev);
			(ae && ae !== document.body ? ae : scroll).dispatchEvent(ev);
			return;
		}
		if (kDefaults[n]) { e.preventDefault(); e.stopImmediatePropagation(); }   // a normal key you gave to something else: it now does nothing
	}, true);
	var kDlg = null;
	function openKeys() {
		if (kDlg) return;
		var wait = null, note = "", q = "", back = document.activeElement;
		var box = document.createElement("div"); box.className = "xl-kbg"; box.innerHTML =
			'<div class="xl-kdlg" role="dialog" aria-modal="true" aria-labelledby="xl-kt"><h3 id="xl-kt">Keyboard shortcuts</h3>' +
			'<p class="xl-ksub" data-kt></p>' +
			(kMac ? '<label class="xl-kpc"><input type="checkbox" data-kpc> I use a PC keyboard on this Mac (show its key names)</label>' : "") +
			'<input type="search" class="xl-in xl-ksearch" placeholder="Find an action or a key…" aria-label="Find an action or a key">' +
			'<p class="xl-knote" role="status" hidden></p><div class="xl-klist"></div><p class="xl-ksub" data-kf></p>' +
			'<div class="xl-krow2"><button type="button" class="xl-btn" data-k="reset">Reset all</button><span class="xl-grow"></span><button type="button" class="xl-btn xl-btn--primary" data-k="done">Done</button></div></div>';
		app.appendChild(box); kDlg = box;
		var list = box.querySelector(".xl-klist"), noteEl = box.querySelector(".xl-knote"), srch = box.querySelector(".xl-ksearch");
		function row(d) {
			var a = d[0], ks = kKeys(a);
			return '<div class="xl-kr' + (kChanged(a) ? " is-chg" : "") + '" data-a="' + a + '"><span class="xl-kn">' + esc(d[1]) + '</span><span class="xl-kk">' +
				ks.map(function (k, i) { var w = wait && wait.a === a && wait.i === i; return '<span class="xl-kc' + (w ? " is-wait" : "") + '"><button type="button" class="xl-kset" data-i="' + i + '" title="Click, then press the new key">' + (w ? "Press a key…" : "<kbd>" + esc(kLabel(k)) + "</kbd>") + '</button><button type="button" class="xl-kdel" data-i="' + i + '" aria-label="Remove ' + esc(kLabel(k)) + '">&times;</button></span>'; }).join("") +
				(wait && wait.a === a && wait.i === -1 ? '<span class="xl-kc is-wait"><button type="button" class="xl-kset">Press a key…</button></span>' : "") +
				'<button type="button" class="xl-kadd" aria-label="Add a key for ' + esc(d[1]) + '">+ key</button></span>' +
				'<button type="button" class="xl-krst" title="Back to ' + esc(d[3].map(kLabel).join(" or ")) + '"' + (kChanged(a) ? "" : " hidden") + '>&#8634;</button></div>';
		}
		function paint() {
			var h = "", grp = "", lq = q.toLowerCase();
			KACT.forEach(function (d) {
				if (lq && (d[1] + " " + kKeys(d[0]).map(kLabel).join(" ")).toLowerCase().indexOf(lq) < 0) return;
				if (d[2] !== grp) { grp = d[2]; h += "<h4>" + esc(grp) + "</h4>"; }
				h += row(d);
			});
			box.querySelector("[data-kt]").innerHTML = kT("Click a key, then press the new one (with Ctrl / Cmd or Alt, or an F key).") + " <b>+ key</b> gives an action a second key, &times; removes one. A key does one thing only: taking a key that is in use moves it here." + (kMac ? "" : " On a Mac, Cmd works as Ctrl.");
			box.querySelector("[data-kf]").textContent = kT(KFIXEDTXT);
			list.innerHTML = h || '<p class="xl-ksub">Nothing matches.</p>';
			noteEl.textContent = note; noteEl.hidden = !note;
			box.querySelector('[data-k="reset"]').disabled = !Object.keys(kCustom).length;
			var w = list.querySelector(".is-wait .xl-kset"); if (w) w.focus();
		}
		function onKey(e) {
			if (!wait) { if (e.key === "Escape") { e.preventDefault(); close(); } return; }
			e.preventDefault(); e.stopImmediatePropagation();
			if (e.key === "Escape") { wait = null; note = ""; paint(); return; }
			var n = kName(e), why = kRefused(n);
			if (why === "") return;
			if (why) { note = why; paint(); return; }
			var a = wait.a, m = kMap(), other = m[n];
			note = "";
			if (other && other !== a) { kSet(other, kKeys(other).filter(function (k) { return k !== n; })); note = kLabel(n) + " was on “" + kDef(other)[1] + "”; that one " + (kKeys(other).length ? "keeps " + kKeys(other).map(kLabel).join(" or ") : "has no key now") + "."; }
			var l = kKeys(a).filter(function (k) { return k !== n; });
			if (wait.i >= 0 && wait.i < kKeys(a).length) { var old = kKeys(a)[wait.i], at = l.indexOf(old); if (at >= 0) l[at] = n; else l.push(n); } else l.push(n);
			kSet(a, l); kSave(); wait = null; paint();
		}
		function close() { window.removeEventListener("keydown", onKey, true); box.remove(); kDlg = null; if (back && back.focus) back.focus({ preventScroll: true }); else scroll.focus({ preventScroll: true }); }
		window.addEventListener("keydown", onKey, true);
		box.addEventListener("click", function (e) {
			if (e.target === box) { close(); return; }
			var b = e.target.closest("button"); if (!b) return;
			var k = b.getAttribute("data-k");
			if (k === "done") { close(); return; }
			if (k === "reset") { if (!confirm("Put every shortcut back to how it was?")) return; kCustom = {}; kSave(); wait = null; note = "Every key is back to normal."; paint(); return; }
			var r = b.closest(".xl-kr"); if (!r) return; var a = r.getAttribute("data-a");
			if (b.classList.contains("xl-kset")) { var i = b.hasAttribute("data-i") ? +b.getAttribute("data-i") : -1; wait = wait && wait.a === a && wait.i === i ? null : { a: a, i: i }; note = ""; }
			else if (b.classList.contains("xl-kadd")) { wait = { a: a, i: -1 }; note = ""; }
			else if (b.classList.contains("xl-kdel")) { var l = kKeys(a); l.splice(+b.getAttribute("data-i"), 1); kSet(a, l); kSave(); wait = null; note = l.length ? "" : "“" + kDef(a)[1] + "” has no key now (its button / menu still works)."; }
			else if (b.classList.contains("xl-krst")) { delete kCustom[a]; var m = kMap(); kDef(a)[3].forEach(function (x) { var o = m[x]; if (o && o !== a) kSet(o, kKeys(o).filter(function (y) { return y !== x; })); }); kSave(); wait = null; note = ""; }
			paint();
		});
		var pcb = box.querySelector("[data-kpc]"); if (pcb) { pcb.checked = S.pckb; pcb.onchange = function () { S.pckb = this.checked; save(); wait = null; paint(); paintKeyNames(); undoBtns(); autoPaint(); if (cloud) cloud.refresh(); }; }
		srch.addEventListener("input", function () { q = this.value.trim(); wait = null; paint(); });
		srch.addEventListener("keydown", function (e) { e.stopPropagation(); });
		paint(); srch.focus();
	}
	$("xl-keys").onclick = openKeys; paintKeyNames(); undoBtns();
	function formatAnyChart() { var x = sx(), i = x ? x.objects.findIndex(function (o) { return o.chart; }) : -1, m = ws()["!mescharts"]; if (i >= 0) chShow("f:" + i); else if (m && m.length) chShow("m:" + Math.max(0, Math.min(m.length - 1, mcSel))); else toast("This sheet has no chart. Select cells, then Insert > a chart."); }
	/* find any tool or setting: Ctrl / Cmd + K, or the button (main_js/cmd-search.js reads the list from the page) */
	if (window.MESCmd) window.MESCmd.add(app, { btn: $("xl-findtool"), key: "k", busy: function () { return !!editing; }, toast: toast, eg: "freeze, percent, chart, pivot, gridlines, password", before: closeMenus,
		scan: [[".xl-top", "File"], ["#xl-editmenu", "Edit"], ["#xl-rcmenu", "Rows and columns"], ["#xl-insmenu", "Insert"], ["#xl-frzmenu", "Freeze"], ["#xl-bdmenu", "Borders"], ["#xl-savemenu", "Save"], ["#xl-bar", "Tools"], ["#xl-fbar", "Format"], [".xl-sheets", "Sheets and zoom"]],
		extra: function () { return [["One line of tools", "toolbar smaller compact ribbon", 1], ["Hide the toolbars", "ribbon collapse more room", 0], ["Show all toolbars", "ribbon expand", 2]].map(function (x) { return { l: x[0], g: "View", hay: (x[0] + " " + x[1]).toLowerCase(), run: function () { toolsSet(x[2]); } }; }).concat(ws() ? [{ l: "Format chart", g: "Chart", hay: "format chart axis labels orientation angle legend colours title gridlines line", run: formatAnyChart }] : []); } });
	window.MESExcelApp = { S: S, showRecent: showRecent, start: showStart, closeStart: closeStart, get atStart() { return startOn && !cur; }, formatChart: formatAnyChart, toolbar: toolsSet, get file() { return file; }, get wb() { return wb; }, get editing() { return !!editing; }, get tabs() { return tabs; }, tabOf: function (f) { return tabs.find(function (t) { return tabFile(t) === f; }); }, fileOf: tabFile, open: openBytes, show: switchTab, close: closeTab, newBook: newBook, commit: function () { return !editing || commitEdit(); }, undo: doUndo, act: cellAct, rows: rowsCols, fmt: fmtToggle, saveAs: saveAs, keep: linkToFile, sheetText: sheetText, paperHtml: paperHtml, zoom: zoomStep, setZoom: setZoom, find: gotoHit, step: stepSheet, versions: verOpen, password: pwDialog, borders: bdDialog, freeze: setFreeze, table: insertTable, total: totalHere, addTime: timeDialog, pivot: insertPivot, chart: insertChart, cloud: cloud, toast: toast, status: status };
	window.MESExcelDebug = { get wb() { return wb; }, get views() { return views; }, insertRows: insertRows, lockTab: function (i) { lockTab(tabs[i || 0]); }, lockAll: lockAll, xlsxBytes: function (bt) { return xlsxBytes(bt || "xlsx"); }, painterPick: painterPick, stepSheet: stepSheet, get tabs() { return tabs; }, switchTab: switchTab, closeTab: closeTab, sessionSave: sessionSave, flushAutosave: flushAutosave, get sel() { return sel; }, openBytes: openBytes, setCells: setCells, pasteText: pasteText, get stale() { return stale; }, select: select, actualRow: actualRow,
		xlsxBytes: xlsxBytes, setFreeze: setFreeze, showSheet: showSheet, drawObjects: drawObjects, draw: draw, autoFit: autoFit, cellAct: cellAct, doUndo: doUndo };
})();
