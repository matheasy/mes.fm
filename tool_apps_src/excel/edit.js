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
