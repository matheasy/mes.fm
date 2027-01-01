// Tests for the MES Spreadsheet Viewer & Editor's pure logic (tool_apps_src/excel/lib.js). Run: node tool_apps_src/excel-tests.js
"use strict";
var X = require("./excel/lib.js");
var pass = 0, fail = 0;
function eq(a, b, msg) {
	var ok = JSON.stringify(a) === JSON.stringify(b);
	if (ok) pass++; else { fail++; console.log("FAIL " + msg + "\n  got:  " + JSON.stringify(a) + "\n  want: " + JSON.stringify(b)); }
}
function near(a, b, msg) { if (typeof a === "number" && Math.abs(a - b) < 1e-9) pass++; else { fail++; console.log("FAIL " + msg + ": got " + a + ", want " + b); } }
function throws(fn, msg) { try { fn(); fail++; console.log("FAIL (no throw) " + msg); } catch (e) { pass++; } }

/* A1 */
eq([X.colName(0), X.colName(25), X.colName(26), X.colName(701), X.colName(702), X.colName(16383)], ["A", "Z", "AA", "ZZ", "AAA", "XFD"], "colName");
eq([X.colIndex("A"), X.colIndex("z"), X.colIndex("AA"), X.colIndex("XFD"), X.colIndex("1")], [0, 25, 26, 16383, -1], "colIndex");
for (var i = 0; i < 16384; i += 37) if (X.colIndex(X.colName(i)) !== i) { fail++; console.log("FAIL colName round trip " + i); break; }
pass++;
eq(X.parseA1("$B$12"), { r: 11, c: 1, ac: true, ar: true }, "parseA1 absolute");
eq(X.parseA1("c3"), { r: 2, c: 2, ac: false, ar: false }, "parseA1 lower case");
eq([X.parseA1("A0"), X.parseA1("XFE1"), X.parseA1("A1048577"), X.parseA1("hello")], [null, null, null, null], "parseA1 rejects");
eq(X.a1(0, 0), "A1", "a1"); eq(X.a1(4, 27, true, false), "AB$5", "a1 abs row");
eq(X.parseRange("C5:A1"), { s: { r: 0, c: 0 }, e: { r: 4, c: 2 } }, "parseRange normalises");
eq(X.rangeA1(X.parseRange("B2")), "B2", "rangeA1 single");
eq(X.rangeA1(X.parseRange("B2:D9")), "B2:D9", "rangeA1");

/* CSV */
eq(X.parseDelimited('a,b,c\r\n1,"two, 2","say ""hi"""\n'), [["a", "b", "c"], ["1", "two, 2", 'say "hi"']], "csv quotes, CRLF, trailing newline");
eq(X.parseDelimited('x,"multi\nline",z'), [["x", "multi\nline", "z"]], "csv newline in quotes");
eq(X.parseDelimited("a;b;c\n1;2;3"), [["a", "b", "c"], ["1", "2", "3"]], "semicolon detected");
eq(X.parseDelimited("a\tb\n1\t2"), [["a", "b"], ["1", "2"]], "tab detected");
eq(X.parseDelimited("a,,c\n,\n"), [["a", "", "c"], ["", ""]], "empty fields");
eq(X.parseDelimited("﻿h1,h2\n1,2"), [["h1", "h2"], ["1", "2"]], "BOM dropped");
eq(X.detectDelimiter('"x;y",1,2\n"z",3,4'), ",", "delimiter inside quotes ignored");
eq(X.toDelimited([["a", "b,c", 'q"'], ["1", "", "line\nbreak"]]), 'a,"b,c","q"""\r\n1,,"line\nbreak"', "toDelimited");
var round = [["x", "y, z", '"', ""], ["1", "2\n3", " lead", "end"]];
eq(X.parseDelimited(X.toDelimited(round)), round, "csv round trip");
eq(X.parseDelimited(X.toDelimited(round, "\t", "\n"), "\t"), round, "tsv round trip");

/* input */
eq(X.parseInput("42"), { t: "n", v: 42 }, "input number");
eq(X.parseInput("-1,234.50"), { t: "n", v: -1234.5 }, "input thousands");
eq(X.parseInput("$12"), { t: "n", v: 12 }, "input currency");
eq(X.parseInput("15%"), { t: "n", v: 0.15, z: "0%" }, "input percent");
eq(X.parseInput("(5)"), { t: "n", v: -5 }, "input accounting negative");
eq(X.parseInput("1e3"), { t: "n", v: 1000 }, "input exponent");
eq(X.parseInput("true"), { t: "b", v: true }, "input boolean");
eq(X.parseInput("=A1+1"), { f: "A1+1" }, "input formula");
eq(X.parseInput("'007"), { t: "s", v: "007" }, "input apostrophe text");
eq(X.parseInput("1,2,3"), { t: "s", v: "1,2,3" }, "input not a number");
eq(X.parseInput(""), { t: "z" }, "input empty");
eq(X.parseInput("2026-10-30"), { t: "n", v: 46325, z: "yyyy-mm-dd", date: true }, "input ISO date = Excel serial");
eq(X.parseInput("2026-02-30"), { t: "s", v: "2026-02-30" }, "input impossible date stays text");
eq(X.parseInput("="), { t: "s", v: "=" }, "input lone equals");

/* formulas */
var cells = { A1: 2, A2: 3, A3: "x", A4: true, A5: null, B1: 10, B2: "5", C1: "Hello", D1: X.err("#DIV/0!") };
function get(sheet, r, c) { if (sheet === "Other") return r === 0 && c === 0 ? 100 : null; var k = X.colName(c) + (r + 1); return k in cells ? cells[k] : null; }
function f(s) { var v = X.calc(s, get, "Sheet1"); return X.isErr(v) ? v.code : v; }
eq(f("1+2*3"), 7, "precedence");
eq(f("(1+2)*3"), 9, "brackets");
eq(f("-2^2"), 4, "negation before power (Excel)");
eq(f("2^3^2"), 64, "power left to right (Excel)");
eq(f("50%*4"), 2, "percent");
eq(f("A1*B1"), 20, "refs");
eq(f("$A$1+A$2"), 5, "absolute refs");
eq(f("B2+1"), 6, "numeric text converts");
eq(f("A3+1"), "#VALUE!", "text in arithmetic");
eq(f("A5+1"), 1, "blank is 0");
eq(f("A4+1"), 2, "TRUE is 1");
eq(f("1/0"), "#DIV/0!", "divide by zero");
eq(f("D1+1"), "#DIV/0!", "error propagates");
eq(f("SUM(A1:A5)"), 5, "SUM range skips text, booleans, blanks");
eq(f("SUM(A1:A5, 4, TRUE)"), 10, "SUM direct booleans count");
eq(f("SUM(A1,\"x\")"), "#VALUE!", "SUM direct text is #VALUE!");
eq(f("SUM(A1:D1)"), "#DIV/0!", "SUM range with an error");
eq(f("AVERAGE(A1:A3)"), 2.5, "AVERAGE");
eq(f("AVERAGE(A3:A5)"), "#DIV/0!", "AVERAGE nothing");
eq(f("MIN(A1:B2)"), 2, "MIN"); eq(f("MAX(A1:B2)"), 10, "MAX"); eq(f("MAX(A3)"), 0, "MAX of no numbers");
eq(f("COUNT(A1:B2)"), 3, "COUNT"); eq(f("COUNTA(A1:A5)"), 4, "COUNTA"); eq(f("COUNT(1,\"2\",\"a\")"), 2, "COUNT direct");
eq(f("ROUND(2.5,0)"), 3, "ROUND half away"); eq(f("ROUND(-2.5,0)"), -3, "ROUND negative half away");
eq(f("ROUND(1.005,2)"), 1.01, "ROUND 1.005 (float trap)"); eq(f("ROUND(1234.5,-2)"), 1200, "ROUND negative digits");
eq(f("ROUNDUP(1.21,1)"), 1.3, "ROUNDUP"); eq(f("ROUNDDOWN(-1.29,1)"), -1.2, "ROUNDDOWN");
eq(f("IF(A1>1,\"big\",\"small\")"), "big", "IF true");
eq(f("IF(A1>5,\"big\")"), false, "IF missing else");
eq(f("IF(A1>1,,1)"), 0, "IF empty then is 0");
eq(f("IF(A1>5,1/0,7)"), 7, "IF is lazy");
eq(f("IF(\"x\",1,2)"), "#VALUE!", "IF text condition");
eq(f("ABS(-3)"), 3, "ABS"); eq(f("SQRT(16)"), 4, "SQRT"); eq(f("SQRT(-1)"), "#NUM!", "SQRT negative");
eq(f("\"a\"&\"b\"&1&TRUE"), "ab1TRUE", "concatenation");
eq(f("C1&\" \"&A1*1.5"), "Hello 3", "concat after arithmetic");
eq(f("A1=2"), true, "equal"); eq(f("C1=\"hello\""), true, "text compare ignores case");
eq(f("\"a\"<1"), false, "text sorts after numbers"); eq(f("A5=0"), true, "blank equals 0"); eq(f("A5=\"\""), true, "blank equals empty text");
eq(f("1<>2"), true, "not equal");
eq(f("Other!A1+1"), 101, "sheet ref"); eq(f("'Other'!A1*2"), 200, "quoted sheet ref");
eq(f("SUM(A:A)"), 5, "whole column");
eq(f("IFERROR(1/0,\"none\")"), "none", "IFERROR");
eq(f("AND(A1>1,TRUE)"), true, "AND"); eq(f("OR(A1>5,FALSE)"), false, "OR"); eq(f("NOT(A4)"), false, "NOT");
eq(f("LEN(C1)&UPPER(\"x\")&LOWER(\"Y\")"), "5Xy", "text functions");
eq(f("MOD(-3,2)"), 1, "MOD sign like Excel"); eq(f("INT(-1.5)"), -2, "INT floors");
eq(f("0.1+0.2"), 0.30000000000000004, "float kept exactly");
eq(X.fmtGeneral(0.1 + 0.2), "0.3", "general format trims float noise");
eq(X.fmtGeneral(1234567), "1234567", "general integer");
eq(X.fmtGeneral(1e12), "1E+12", "general big");
throws(function () { X.parse("1+"); }, "incomplete formula");
throws(function () { X.parse("SUM(1,2"); }, "unclosed bracket");
throws(function () { X.parse("\"abc"); }, "unclosed text");
try { X.calc("FOOBAR(1,A1:B2,2)", get); fail++; console.log("FAIL unknown function should throw"); } catch (e) { eq(e instanceof X.Unknown && e.name, "FOOBAR", "unknown function reported"); }
eq(X.unknownFunctions(X.parse("SUM(A1)+NOSUCHFN(1,A:A,B:B)+MyName")), ["NOSUCHFN", "MyName"], "unknownFunctions");
eq(X.refsOf(X.parse("SUM(A1:B2)+Other!C3")).map(function (r) { return [r.sheet, X.rangeA1(r.g)]; }), [[null, "A1:B2"], ["Other", "C3"]], "refsOf");
eq(X.FUNCTIONS.indexOf("SUM") >= 0 && X.FUNCTIONS.indexOf("IF") >= 0, true, "FUNCTIONS list");

/* adjust references on insert / delete */
function adj(fm, axis, at, n, sheet, here) { return X.adjust(fm, { axis: axis, at: at, n: n, sheet: sheet || "S", here: here || "S" }); }
eq(adj("A1+A5", "r", 2, 1), "A1+A6", "insert row shifts below");
eq(adj("SUM(A1:A5)", "r", 2, 2), "SUM(A1:A7)", "insert inside range grows it");
eq(adj("SUM(A1:A5)", "r", 0, 1), "SUM(A2:A6)", "insert above range moves it");
eq(adj("$B$3*2", "c", 1, 1), "$C$3*2", "insert column keeps $");
eq(adj("A1+A3", "r", 2, -1), "A1+#REF!", "deleted reference becomes #REF!");
eq(adj("SUM(A1:A5)", "r", 1, -2), "SUM(A1:A3)", "delete inside range shrinks it");
eq(adj("SUM(A2:A3)", "r", 1, -2), "SUM(#REF!)", "delete whole range");
eq(adj("SUM(A:A)", "r", 1, 3), "SUM(A:A)", "whole column unchanged by row insert");
eq(adj("SUM(B:C)", "c", 0, 1), "SUM(C:D)", "whole column shifts on column insert");
eq(adj("Other!A5+A5", "r", 0, 1), "Other!A5+A6", "other sheet's refs untouched");
eq(adj("Other!A5+A5", "r", 0, 1, "Other", "S"), "Other!A6+A5", "refs into the changed sheet from another sheet");
eq(adj("\"A5\"&A5", "r", 0, 1), "\"A5\"&A6", "text that looks like a ref is left alone");
eq(adj("  A1 + 1", "r", 5, 1), "  A1 + 1", "unchanged formula returned as is");
eq(X.renameSheetRefs("Data!A1+'Data'!B2+A1", "Data", "My data"), "'My data'!A1+'My data'!B2+A1", "rename sheet refs");

/* Calc: dependency recalculation */
function book() {
	return { sheets: [
		{ name: "S1", data: [[{ t: "n", v: 1 }, { t: "n", v: 2 }, { t: "n", v: 3, f: "A1+B1" }], [{ t: "n", v: 6, f: "SUM(A1:C1)" }, { t: "n", v: 12, f: "A2*2" }, { t: "n", v: 99, f: "NOSUCHFN(1,A1:B1,2)" }]] },
		{ name: "S2", data: [[{ t: "n", v: 7, f: "S1!B2+1" }]] }
	] };
}
var bk = book(), cc = new X.Calc(bk);
eq(cc.count, 5, "Calc indexed formulas");
bk.sheets[0].data[0][0] = { t: "n", v: 10 };
var res = cc.recalc([{ si: 0, r: 0, c: 0 }]);
eq([bk.sheets[0].data[0][2].v, bk.sheets[0].data[1][0].v, bk.sheets[0].data[1][1].v, bk.sheets[1].data[0][0].v], [12, 24, 48, 49], "chain recalculated in order across sheets");
eq(bk.sheets[0].data[1][2].v, 99, "unknown function keeps cached value");
eq(res.stale.map(function (s) { return s.unknown[0]; }), ["NOSUCHFN"], "stale reported");
eq(bk.sheets[0].data[0][2].f, "A1+B1", "formula kept");
// new formula + cycle
bk.sheets[0].data[0][0] = { t: "n", v: 0, f: "C1" }; cc.add(0, 0, 0, "C1");
res = cc.recalc([{ si: 0, r: 0, c: 0 }]);
eq(res.cycles > 0, true, "cycle detected");
// big chain stays fast
var big = { sheets: [{ name: "B", data: [] }] };
for (var r2 = 0; r2 < 20000; r2++) big.sheets[0].data.push([r2 ? { t: "n", v: r2, f: "A" + r2 + "+1" } : { t: "n", v: 0 }]);
var t0 = Date.now(), cb = new X.Calc(big);
big.sheets[0].data[0][0] = { t: "n", v: 5 };
cb.recalc([{ si: 0, r: 0, c: 0 }]);
eq(big.sheets[0].data[19999][0].v, 20004, "20k chain");
eq(Date.now() - t0 < 4000, true, "20k chain under 4 s (" + (Date.now() - t0) + " ms)");
// range dependency (large range -> range list)
var rb = { sheets: [{ name: "R", data: [] }] };
for (var r3 = 0; r3 < 200; r3++) rb.sheets[0].data.push([{ t: "n", v: 1 }]);
rb.sheets[0].data[0][1] = { t: "n", v: 200, f: "SUM(A1:A200)" };
var cr = new X.Calc(rb); rb.sheets[0].data[150][0] = { t: "n", v: 51 };
cr.recalc([{ si: 0, r: 150, c: 0 }]);
eq(rb.sheets[0].data[0][1].v, 250, "large range dependency");
cr.remove(0, 0, 1); eq(cr.dependents(0, 150, 0).length, 0, "remove drops dependency");
eq(X.resultCell(X.err("#DIV/0!"), { f: "1/0" }), { f: "1/0", t: "e", v: 7, w: "#DIV/0!" }, "error result cell");
eq(X.cellValue({ t: "e", v: 42 }).code, "#N/A", "cellValue error");

/* view */
var data = [["Name", "Qty"], ["pear", 3], ["Apple", 10], ["fig", null], ["apple 2", 2], ["kiwi", "n/a"]];
function vr(o) { o.nrows = data.length; o.value = function (r, c) { return data[r][c]; }; o.text = function (r, c) { var v = data[r][c]; return v == null ? "" : String(v); }; return X.viewRows(o); }
eq(vr({ header: true, sort: { c: 0, dir: 1 } }), [0, 2, 4, 3, 5, 1], "sort text A-Z, case-insensitive, numeric aware");
eq(vr({ header: true, sort: { c: 1, dir: -1 } }), [0, 5, 2, 1, 4, 3], "sort numbers Z-A: text after numbers flips, blanks last");
eq(vr({ header: true, sort: { c: 1, dir: 1 } }), [0, 4, 1, 2, 5, 3], "numbers first, then text, blanks last");
eq(vr({ header: true, filters: [{ c: 0, op: "contains", v: "APP" }] }), [0, 2, 4], "filter contains");
eq(vr({ header: false, filters: [{ c: 1, op: "gt", v: "2" }] }), [1, 2], "filter > number");
eq(vr({ header: true, filters: [{ c: 1, op: "blank" }] }), [0, 3], "filter blank");
eq(vr({ header: true, filters: [{ c: 1, op: "eq", v: "10" }, { c: 0, op: "begins", v: "a" }] }), [0, 2], "two filters");
eq(vr({ header: true }), null, "no view");
eq(X.cmpValues(2, "a") < 0 && X.cmpValues("a", true) < 0 && X.cmpValues(null, 1) > 0, true, "cmpValues type order");

/* misc */
eq([X.kindOf("a.xlsx", new Uint8Array([0x50, 0x4b, 3, 4])), X.kindOf("a.xls", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), X.kindOf("x.csv", new Uint8Array([97, 44, 98, 10])), X.kindOf("b.ods", new Uint8Array([0x50, 0x4b, 3, 4]))], ["zip", "xls", "text", "ods"], "kindOf");
eq(X.baseName("Budget 2026.xlsx"), "Budget 2026", "baseName");
eq(X.safeSheetName("a/b:c", ["a b c"]), "a b c (2)", "safeSheetName");
eq(X.fmtBytes(2048), "2.0 KB", "fmtBytes");

/* a table filtered in the file + a filter set here: a row shows only if it passes both, by its values (not the old hidden flags) */
(function () {
	// rows: 0 header, 1..6 data; col 0 = Completed, col 1 = Kind
	var tb = [["Completed", "Kind"], ["Yes", "A"], ["Periodic", "A"], ["Periodic", "B"], ["No", "B"], ["", "A"], ["periodic", "A"]];
	var tables = [{ name: "T1", g: { s: { r: 0, c: 0 }, e: { r: 6, c: 1 } }, header: true, totals: false, fok: true, fcols: [{ c: 0, vals: ["periodic"], blank: false }] }];
	var ff = X.tableFileFilters(tables, null);
	eq(ff.ranges, [[1, 6]], "tableFileFilters: data rows of the table");
	eq(ff.filters.map(function (f) { return [f.c, f.op, f.r1, f.r2]; }), [[0, "fin", 1, 6]], "tableFileFilters: the file filter as a view filter");
	var opts = function (filters) { return { nrows: tb.length, header: 1, sort: null, filters: filters, value: function (r, c) { return tb[r][c]; }, text: function (r, c) { return tb[r][c]; } }; };
	eq(X.viewRows(opts(ff.filters)), [0, 2, 3, 6], "file filter judged by value (case ignored, like Excel)");
	eq(X.viewRows(opts(ff.filters.concat([{ c: 1, op: "in", vals: ["A"], t: "T1", r1: 1, r2: 6 }]))), [0, 2, 6], "file filter AND a filter set here");
	eq(X.tableFileFilters(tables, { T1: [1, 6] }).filters.length, 0, "a table whose filter was changed here: its file filter is no longer used");
	eq(X.tableFileFilters([Object.assign({}, tables[0], { fok: false })], null).filters.length, 0, "custom / date filters the page can't read: hidden flags still used");
	eq(X.viewRows(Object.assign(opts(ff.filters), { keep: function (r) { return r === 5; } })), [0, 2, 3, 5, 6], "a row just inserted shows although the filter does not match it");
	eq(X.matchFilter("", "", { op: "fin", vals: [], blank: true }), true, "fin: blanks ticked");
	eq(X.matchFilter("", "", { op: "fin", vals: ["x"], blank: false }), false, "fin: blanks not ticked");
})();
/* AutoFit maths */
eq(X.fitRowPt([20, 26.6], 1, 24), null, "fitRowPt: one wrapped line = normal height");
eq(X.fitRowPt([20, 49.6], 1, 24), 31, "fitRowPt: 49.6 px = 31 pt");
eq(X.fitRowPt([99.2], 2, 48), 31, "fitRowPt: zoom 200% measures twice as tall, same points");
eq(X.fitRowPt([10000], 1, 24), 409, "fitRowPt: Excel's limit 409 pt");
eq(X.fitColPx([50, 120.2], 1, 12), 133, "fitColPx: longest text + padding");
eq(X.fitColPx([240], 2, 24), 132, "fitColPx: zoom 200%");
eq(X.fitColPx([], 1, 12), 24, "fitColPx: nothing = the narrowest");
eq(X.fitScope({ mode: "", r1: 5, r2: 5, c1: 2, c2: 2, nrows: 50, ncols: 9, table: { r1: 3, r2: 20, c1: 1, c2: 6 } }), { rows: [3, 20], cols: [1, 6], what: "table" }, "fitScope: cursor in a table = the whole table");
eq(X.fitScope({ mode: "row", r1: 5, r2: 7, c1: 0, c2: 8, nrows: 50, ncols: 9 }).cols, [0, 8], "fitScope: whole rows look at every column");
eq(X.fitScope({ mode: "", r1: 5, r2: 5, c1: 2, c2: 2, nrows: 50, ncols: 9, whole: true, table: { r1: 3, r2: 20, c1: 1, c2: 6 } }).what, "sheet", "fitScope: whole sheet");
eq(X.fitScope({ mode: "", r1: 5, r2: 9, c1: 2, c2: 3, nrows: 50, ncols: 9, table: { r1: 3, r2: 20, c1: 1, c2: 6 } }), { rows: [5, 9], cols: [2, 3], what: "selection" }, "fitScope: a selection of several cells");

/* viewRows: several header rows and hidden rows */
eq(X.viewRows({ nrows: 6, header: 2, sort: null, filters: [], hidden: function (r) { return r === 3; }, value: function () { return 0; }, text: function () { return ""; } }), [0, 1, 2, 4, 5], "viewRows header 2 + hidden row");
eq(X.viewRows({ nrows: 4, header: true, sort: null, filters: [], value: function () { return 0; }, text: function () { return ""; } }), null, "viewRows nothing to do");

/* ---------- ooxml.js (MESXLO): the parts SheetJS CE does not read ---------- */
/* copy / paste / fill / formula entry helpers (edit.js) */
require("./excel/edit.js").install(X);
eq(X.shiftFormula("SUM(A1:B2)+$C$3+D$4+$E5+Sheet2!F6", 1, 1), "SUM(B2:C3)+$C$3+E$4+$E6+Sheet2!G7", "paste shifts relative parts only");
eq(X.shiftFormula("A1", -1, 0), "#REF!", "pushed off the sheet = #REF!");
eq(X.shiftFormula('"A1"&A1', 0, 1), '"A1"&B1', "text in quotes untouched");
eq(["A5", "$A$5", "A$5", "$A5", "A5:C9"].map(X.cycleAbs), ["$A$5", "A$5", "$A5", "A5", "$A$5:$C$9"], "F4 cycles");
eq(X.f4At("=SUM(A1:B2)", 9, 9).text, "=SUM($A$1:$B$2)", "F4 inside a formula");
eq([X.canPoint("=", 1), X.canPoint("=A1", 3), X.canPoint("=SUM(", 5), X.canPoint('="x', 3), X.canPoint("=1+", 3)], [true, false, true, false, true], "where a click inserts a reference");
eq(X.refText({ s: { r: 4, c: 0 }, e: { r: 8, c: 2 } }), "A5:C9", "range text");
eq(X.refText({ s: { r: 0, c: 1 }, e: { r: 0, c: 1 } }, "My Sheet"), "'My Sheet'!B1", "sheet prefix");
eq(X.moveRefs("A1+SUM(B2:B3)+Z9", { sheet: "S", g: { s: { r: 0, c: 0 }, e: { r: 2, c: 2 } } }, 5, 5, "S", "S"), "F6+SUM(G7:G8)+Z9", "cut + paste: references into the block follow it");
eq(X.fillSeries([{ v: 1 }, { v: 2 }], 3, {}).map(function (x) { return x.v; }), [3, 4, 5], "fill series");
eq(X.fillSeries([{ v: "Mon" }], 2, {}).map(function (x) { return x.v; }), ["Tue", "Wed"], "fill weekdays");
eq(adj("A5+SUM(A1:A9)", "r", 2, 1), "A6+SUM(A1:A10)", "insert a row: references follow");
eq(adj("A3", "r", 2, -1), "#REF!", "delete the row a reference points at: #REF!");

var O = require("./excel/ooxml.js"), zlib = require("zlib"), fs = require("fs");
var inflate = function (u) { return new Uint8Array(zlib.inflateRawSync(u)); }, deflate = function (u) { return new Uint8Array(zlib.deflateRawSync(u)); };
var x0 = O.xml('<a:root xmlns:a="x"><a:b val="1"/>t&amp;x<c r:id="rId3"><a:t>hi</a:t></c><!-- no --><![CDATA[<z>]]></a:root>');
eq([x0.n, O.kid(x0, "b").a.val, O.att(O.kid(x0, "c"), "id"), x0.t, O.txt(x0)], ["root", "1", "rId3", "t&x<z>", "hi"], "xml parser: prefixes, entities, CDATA, comments");
eq(O.resolve("xl/worksheets/sheet1.xml", "../drawings/drawing1.xml"), "xl/drawings/drawing1.xml", "resolve relative target");
eq(O.resolve("xl/worksheets/sheet1.xml", "/xl/tables/table1.xml"), "xl/tables/table1.xml", "resolve absolute target");
eq(O.relsPath("xl/charts/chart1.xml"), "xl/charts/_rels/chart1.xml.rels", "relsPath");
eq([O.tint("4472C4", 0.8), O.tint("4472C4", -0.25), O.tint("000000", 0.5)], ["DAE3F3", "2F5597", "808080"], "Excel tint (accent1 80% lighter, 25% darker)");
eq([O.color({ theme: "4" }), O.color({ rgb: "FF00B050" }), O.color({ indexed: "2" }), O.color({ auto: "1" })], ["4472C4", "00B050", "FF0000", null], "colour: theme, ARGB, indexed, auto");
eq(O.dmlColor(O.xml('<solidFill><schemeClr val="accent1"><lumMod val="75000"/></schemeClr></solidFill>')), "2F5597", "DrawingML scheme colour with lumMod");
eq(O.parseRefs("'My ''Q'' sheet'!$B$2:$B$9"), [{ sheet: "My 'Q' sheet", g: { s: { r: 1, c: 1 }, e: { r: 8, c: 1 } } }], "chart reference with quoted sheet");
eq(O.parseRefs("(Sheet1!$A$1,Sheet1!C3)").length, 2, "multi-area chart reference");
eq(O.shiftFormula('AND($B2>100,C$3<"B2",SUM(A1:A2)>0)', 2, 1), 'AND($B4>100,D$3<"B2",SUM(B3:B4)>0)', "shift a CF formula (absolute parts, strings and functions kept)");
eq(O.sheetViewsXml({ r: 1, c: 2 }, null, true), '<sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C2" sqref="C2"/></sheetView></sheetViews>', "freeze pane XML");
eq(O.sheetViewsXml(null, { showGridLines: false }), '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>', "sheet view without a pane");
var sd = '<worksheet><sheetData><row r="2"><c r="B2" s="3"><v>1</v></c></row><row r="5"/></sheetData></worksheet>';
eq(O.addStubCells(sd, [[1, 0, 4], [1, 3, 5], [3, 1, 6]], { 4: ' hidden="1"' }), '<worksheet><sheetData><row r="2"><c r="A2" s="4"/><c r="B2" s="3"><v>1</v></c><c r="D2" s="5"/></row><row r="4"><c r="B4" s="6"/></row><row r="5" hidden="1"></row></sheetData></worksheet>', "empty formatted cells and hidden rows added in order");

// parsing a sheet: pane, hidden rows, styles, merges, conditional formatting
var sh = O.parseSheet('<worksheet><sheetPr><tabColor rgb="FFFF0000"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="2" ySplit="3" state="frozen"/></sheetView></sheetViews><cols><col min="2" max="3" width="20" hidden="1" style="4"/></cols><sheetData><row r="1" s="2" customFormat="1"><c r="A1" s="5" t="s"><v>0</v></c><c r="B1"><v>2</v></c></row><row r="4" hidden="1"><c r="C4" s="7"/></row></sheetData><mergeCells count="1"><mergeCell ref="A1:B2"/></mergeCells><conditionalFormatting sqref="A1:A9 C1"><cfRule type="cellIs" operator="greaterThan" dxfId="0" priority="1"><formula>5</formula></cfRule></conditionalFormatting><drawing r:id="rId1"/><tableParts count="1"><tablePart r:id="rId2"/></tableParts></worksheet>', { dxfs: [{ fill: { c: "FFC7CE" } }] });
eq([sh.pane, sh.view.showGridLines, sh.tabColor, sh.rowsHidden, sh.rowXf, sh.cells, sh.cols[0].hidden, sh.cols[0].style, sh.merges.length, sh.cf.length, sh.cf[0].ranges.length, sh.drawingRid, sh.tableRids],
	[{ r: 3, c: 2, top: "" }, false, "FF0000", [3], { 0: 2 }, [0, 0, 5, 3, 2, 7], true, 4, 1, 1, 2, "rId1", ["rId2"]], "parseSheet");

// conditional formatting evaluation
var vals = { "0:0": 1, "1:0": 5, "2:0": 9, "3:0": 9 };
var ctx = { value: function (r, c) { return vals[r + ":" + c]; }, text: function (r, c) { var v = vals[r + ":" + c]; return v == null ? "" : String(v); }, isErr: function () { return false; },
	stats: function (rule) { return O.ruleStats(rule, this.value); }, evalF: function (f) { return +f; } };
var G = [{ s: { r: 0, c: 0 }, e: { r: 3, c: 0 } }];
eq(O.cfFor([{ type: "cellIs", op: "greaterThan", formulas: ["4"], dxf: { b: true }, ranges: G }], 1, 0, ctx).look, { b: true }, "cellIs greaterThan hit");
eq(O.cfFor([{ type: "cellIs", op: "greaterThan", formulas: ["4"], dxf: { b: true }, ranges: G }], 0, 0, ctx), null, "cellIs miss");
eq(O.cfFor([{ type: "colorScale", cfvo: [{ type: "min" }, { type: "max" }], colors: ["000000", "FFFFFF"], ranges: G }], 1, 0, ctx).look.fill.c, "808080", "two-colour scale midpoint");
eq(Math.round(O.cfFor([{ type: "dataBar", cfvo: [{ type: "min" }, { type: "max" }], color: "638EC6", ranges: G }], 1, 0, ctx).bar.pct), 50, "data bar length");
eq(!!O.cfFor([{ type: "duplicateValues", dxf: { b: true }, ranges: G }], 2, 0, ctx), true, "duplicate values");
eq(!!O.cfFor([{ type: "top10", rank: 1, dxf: { b: true }, ranges: G }], 2, 0, ctx) && !O.cfFor([{ type: "top10", rank: 1, dxf: { b: true }, ranges: G }], 1, 0, ctx), true, "top 1");
eq(!!O.cfFor([{ type: "aboveAverage", above: true, dxf: { b: true }, ranges: G }], 2, 0, ctx), true, "above average");

// built-in table styles
var T = { g: O.parseRange("A1:C5"), header: true, totals: false, rowStripes: true, firstCol: false };
var med2 = O.builtinTableStyle("TableStyleMedium2");
eq([O.tableLook(T, 0, 1, med2).fill.c, O.tableLook(T, 0, 1, med2).color, O.tableLook(T, 0, 1, med2).b], ["4472C4", "FFFFFF", true], "Medium2 header row");
eq([O.tableLook(T, 1, 1, med2).fill.c, O.tableLook(T, 2, 1, med2).fill], ["DAE3F3", undefined], "Medium2 banded rows");
eq(O.tableLook(T, 6, 1, med2), null, "outside the table");
["Light", "Medium", "Dark"].forEach(function (k) { var n = k === "Light" ? 21 : k === "Medium" ? 28 : 11; for (var i = 1; i <= n; i++) if (!O.builtinTableStyle("TableStyle" + k + i)) { fail++; console.log("FAIL missing TableStyle" + k + i); return; } pass++; });
eq(O.builtinTableStyle("TableStyleMedium29"), null, "unknown table style");
eq(O.lookCss({ fill: { c: "1F4E78" }, b: true, ha: "center" }, false).css, "background:#1F4E78;color:#FFFFFF;font-weight:700;text-align:center;", "look -> CSS (light text on a dark fill)");
eq(O.lookCss({ color: "000000" }, true).css.indexOf("color:#000000") < 0, true, "dark mode lightens black text without a fill");

// chart drawing
var ch0 = { title: "T", legend: "r", axes: { 1: { id: "1", kind: "cat" }, 2: { id: "2", kind: "val", grid: true } }, plots: [] };
var svg = O.chartSvg(ch0, { title: "T", plots: [{ type: "bar", dir: "col", grouping: "clustered", gap: 150, overlap: 0, axes: ["1", "2"], series: [{ name: "A", values: [1, 2, 3], cats: ["x", "y", "z"], color: "4472C4" }, { name: "B", values: [3, null, 1], cats: ["x", "y", "z"], color: "ED7D31" }] }] }, { w: 400, h: 240 });
eq([(svg.replace(/<defs>[\s\S]*?<\/defs>/g, "").match(/<rect/g) || []).length, /<svg/.test(svg), svg.indexOf(">T<") > 0], [1 + 5 + 2, true, true], "column chart: background + 5 bars + 2 legend swatches");
// scatter: two value axes; the vertical one is the left / right one, the horizontal min cuts the data, date labels use the axis format
var chS = { legend: "t", axes: { 10: { id: "10", kind: "val", pos: "b", min: 45969, fmt: "mmm\\/yyyy", linked: false }, 11: { id: "11", kind: "val", pos: "l", min: 0.25, fmt: "h:mm" } }, plots: [] };
var svgS = O.chartSvg(chS, { plots: [{ type: "scatter", style: "lineMarker", axes: ["10", "11"], series: [{ name: "Sleep", values: [0.3, 0.32, 0.35], xs: [45900, 46000, 46100], color: "4472C4", dash: "sysDash" }] }] }, { w: 600, h: 300, fmt: function (v, f) { return /h:mm/.test(f || "") ? "7:12" : /yyyy/.test(f || "") ? "Nov/2025" : String(v); } });
eq([/clipPath/.test(svgS), /stroke-dasharray/.test(svgS), /\d:\d\d</.test(svgS), /20\d\d</.test(svgS)], [true, true, true, true], "scatter chart: y axis from the left axis (times), dates across, clipped, dashed");
var pie = O.chartSvg({ legend: null, axes: {} }, { title: null, plots: [{ type: "pie", axes: [], series: [{ name: "P", values: [1, 1, 2], cats: ["a", "b", "c"], ptColors: ["111111", "222222", "333333"], color: "111111" }] }] }, { w: 300, h: 200 });
eq((pie.match(/<path/g) || []).length, 3, "pie slices");
eq(O.nice(0, 207, 5).ticks, [0, 50, 100, 150, 200, 250], "nice axis ticks");

// charts follow rows / columns / sheets (2026-12-21: a chart is never dropped by a save)
var rowOp = function (at, n, sheet, grow) { return { t: "shift", sheet: sheet || "Sleep", axis: "r", at: at, n: n, grow: grow }; };
eq(X.chartRef("Sleep!$E$10:$E$1751", [rowOp(1749, 5)]), "Sleep!$E$10:$E$1756", "chart series grows with rows inserted inside it");
eq(X.chartRef("Sleep!$E$10:$E$1751", [rowOp(4, 2), rowOp(20, -3)]), "Sleep!$E$12:$E$1750", "rows above + rows deleted inside");
eq(X.chartRef("Sleep!$E$10:$E$20", [rowOp(20, 1)]), "Sleep!$E$10:$E$20", "row right under the series: not taken in");
eq(X.chartRef("Sleep!$E$10:$E$20", [rowOp(20, 1, "Sleep", [{ c1: 1, c2: 35, r0: 8 }])]), "Sleep!$E$10:$E$21", "row added to the end of the table: taken in");
eq(X.chartRef("Sleep!$E$9", [rowOp(9, 1, "Sleep", [{ c1: 1, c2: 35, r0: 8 }])]), "Sleep!$E$9", "a one-cell name never grows");
eq(X.chartRef("Sleep!$E$10:$E$20", [rowOp(5, 1, "Events")]), "Sleep!$E$10:$E$20", "rows of another sheet");
eq(X.chartRef("Sleep!$E$10:$E$20", [{ t: "shift", sheet: "Sleep", axis: "c", at: 2, n: 1 }]), "Sleep!$F$10:$F$20", "column inserted before it");
eq(X.chartRef("Sleep!$E$10:$E$20", [{ t: "ren", from: "Sleep", to: "My Sleep" }, rowOp(2, 1, "My Sleep")]), "'My Sleep'!$E$11:$E$21", "sheet renamed, then a row");
eq(X.chartRef("Sleep!$E$10:$E$20", [{ t: "del", sheet: "Sleep" }]), "#REF!", "its sheet deleted");
eq(X.chartRef("(Sleep!$A$1,Sleep!$C$3:$C$5)", [rowOp(1, 1)]), "(Sleep!$A$1,Sleep!$C$4:$C$6)", "several areas");
eq(X.chartRef("Sleep!$E$10:$E$20", [{ t: "move", from: { sheet: "Sleep", g: { s: { r: 8, c: 4 }, e: { r: 30, c: 4 } } }, dr: 0, dc: 3, to: "Sleep" }]), "Sleep!$H$10:$H$20", "its cells cut and pasted elsewhere");
eq(X.sheetShifts("A", [rowOp(1, 1, "B"), { t: "ren", from: "A", to: "C" }, rowOp(2, 1, "C"), rowOp(3, 1, "A")]).length, 1, "shifts of one sheet through a rename");
var an = function (r, ro, r2, ro2) { return [{ r: r, ro: ro, c: 1, co: 5 }, { r: r2, ro: ro2, c: 8, co: 0 }]; }, mv = function (a, ed, ops) { var q = X.moveAnchor(a[0], a[1], ed, ops); return [q.from.r, q.from.ro, q.to.r, q.to.ro]; };
eq([mv(an(2, 7, 30, 9), "twoCell", [rowOp(0, 3)]), mv(an(2, 7, 30, 9), "twoCell", [rowOp(10, 3)]), mv(an(2, 7, 30, 9), "oneCell", [rowOp(10, 3)]), mv(an(2, 7, 30, 9), "absolute", [rowOp(0, 3)]), mv(an(5, 7, 30, 9), "twoCell", [rowOp(3, -10)])], [[5, 7, 33, 9], [2, 7, 33, 9], [2, 7, 30, 9], [2, 7, 30, 9], [3, 0, 20, 9]], "drawing anchors");
eq(X.patchDrawing('<xdr:wsDr><xdr:twoCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>5</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>7</xdr:rowOff></xdr:from><xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>30</xdr:row><xdr:rowOff>9</xdr:rowOff></xdr:to><xdr:sp/></xdr:twoCellAnchor></xdr:wsDr>', [rowOp(1, 4)]).replace(/\D+/g, " ").trim().split(/\s+/).join(","), "1,5,6,7,8,0,34,9", "drawing part rewritten");
eq(O.fixChartRefs('<c:tx><c:strRef><c:f>S!$B$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Old</c:v></c:pt></c:strCache></c:strRef></c:tx><c:val><c:numRef><c:f>S!$B$2:$B$3</c:f><c:numCache><c:formatCode>0.0</c:formatCode><c:ptCount val="2"/></c:numCache></c:numRef></c:val><c:cat><c:multiLvlStrRef><c:f>\'A &amp; B\'!$A$1</c:f></c:multiLvlStrRef></c:cat>', function (f) { return f.replace("$3", "$4"); }, function () { return [1, null, 3]; }),
	'<c:tx><c:strRef><c:f>S!$B$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>Old</c:v></c:pt></c:strCache></c:strRef></c:tx><c:val><c:numRef><c:f>S!$B$2:$B$4</c:f><c:numCache><c:formatCode>0.0</c:formatCode><c:ptCount val="3"/><c:pt idx="0"><c:v>1</c:v></c:pt><c:pt idx="2"><c:v>3</c:v></c:pt></c:numCache></c:numRef></c:val><c:cat><c:multiLvlStrRef><c:f>\'A &amp; B\'!$A$1</c:f></c:multiLvlStrRef></c:cat>', "chart references + kept values");
// version history: which versions go
var H1 = 36e5, D1 = 864e5, T0 = 20000 * D1 + 12 * H1, vs = [[1, 0], [2, 600e3], [3, 23 * H1], [4, 2 * D1], [5, 2 * D1 - 60e3], [6, 30 * D1], [7, 30 * D1 + 2 * H1], [8, 200 * D1]].map(function (a) { return { id: a[0], t: T0 - a[1], size: 10 }; });
eq(X.versionsToDrop(vs, T0, 1e9).sort(), [4, 7], "versions: all of today, then one an hour, one a day, one a week");
eq(X.versionsToDrop(vs.map(function (v) { return v.id === 7 ? Object.assign({ pin: 1 }, v) : v; }), T0, 1e9).indexOf(7), -1, "a starred version stays");
eq(X.versionsToDrop(vs, T0, 25).sort(), [3, 4, 5, 6, 7, 8], "size limit: the oldest go first");

// the whole package + saving it back (graft) with zlib standing in for the browser's (De)CompressionStream
var strippedU8 = null, sample = new Uint8Array(fs.readFileSync(__dirname + "/excel/fixtures/sample.xlsx"));
O.readPackage(sample, inflate).then(function (pkg) {
	var names = pkg.sheets.map(function (s) { return s.name + ":" + s.state; });
	eq(names, ["Sales:visible", "Data2:visible", "Secret:hidden", "VerySecret:veryHidden", "Dark:visible"], "sheets with hidden states");
	var s0 = pkg.sheets[0];
	eq([s0.pane, s0.rowsHidden, s0.tables[0].name, s0.tables[0].style, s0.objects.length, s0.cf.length, s0.merges.length], [{ r: 1, c: 1, top: "B2" }, [4], "SalesTable", "TableStyleMedium2", 3, 3, 1], "Sales sheet: pane, hidden row, table, charts, CF, merge");
	eq(s0.objects.map(function (o) { return o.chart.plots[0].type + (o.chart.plots[0].dir === "col" && o.chart.plots[0].type === "bar" ? "/col" : ""); }), ["bar/col", "line", "pie"], "chart types");
	eq(s0.objects[0].chart.plots[0].series[0].val.f, "'Sales'!$B$2:$B$9", "series value reference");
	eq([s0.objects[0].chart.title, s0.objects[0].chart.axes["100"].title], ["Sales by month", "Units"], "chart and axis titles");
	eq(pkg.sheets[1].objects.map(function (o) { return o.chart.plots[0].type; }), ["scatter", "area"], "Data2 charts");
	eq(pkg.styles.xfs[1].look, { b: true, color: "FFFFFF", sz: 14, fill: { c: "1F4E78" }, ha: "center", vaAlign: "center" }, "cell style look");
	eq(pkg.styles.xfs[2].code, "0.0%", "custom number format");
	eq(pkg.styles.dxfs[0], { color: "9C0006", fill: { c: "FFC7CE" } }, "dxf for conditional formatting");
	// SheetJS-like output: the same file with the drawing / table / CF stripped and styles replaced, then grafted back
	var z = O.unzip(sample), list = [];
	return Promise.all(z.order.map(function (n) { return O.entryBytes(z, n, inflate).then(function (b) { return { name: n, data: b }; }); })).then(function (files) {
		files = files.filter(function (f) { return !/^xl\/(drawings|charts|tables)\/|worksheets\/_rels/.test(f.name); }).map(function (f) {
			if (/worksheets\/sheet\d\.xml$/.test(f.name)) { var t = O.utf8(f.data).replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, '<sheetViews><sheetView workbookViewId="0"/></sheetViews>').replace(/<conditionalFormatting[\s\S]*<\/conditionalFormatting>/, "").replace(/<drawing[^>]*\/>|<tableParts[\s\S]*?<\/tableParts>/g, "").replace(/ s="\d+"/g, ""); return { name: f.name, data: O.enc(t) }; }
			return f;
		});
		return O.zipWrite(files, null);
	}).then(function (stripped) { strippedU8 = stripped;
		var cells = new Map([["0:5", 1], ["3:5", 2]]);
		var info = { structOk: true, active: 0, extraXfs: [], tableHeaders: { "xl/tables/table1.xml": ["Month", "North (new)", "South", "West"] },
			sheets: pkg.sheets.map(function (s, i) { return { model: s, freeze: s.pane ? { r: s.pane.r, c: s.pane.c } : null, cells: i === 0 ? cells : new Map(), stubs: i === 0 ? [[10, 0, 4]] : [], rowAttrs: i === 0 ? { 4: ' hidden="1"' } : null }; }) };
		return O.graft(stripped, pkg, info, inflate, deflate);
	}).then(function (res) {
		eq([res.report.charts, res.report.tables, res.report.cf, res.report.styles], [5, 3, 3, true], "graft report");
		return O.readPackage(res.bytes, inflate).then(function (p2) {
			var a = p2.sheets[0];
			eq([a.pane, a.rowsHidden, a.tables.length, a.objects.length, a.cf.length, p2.sheets[1].objects.length, p2.sheets[4].pane], [{ r: 1, c: 1, top: "B2" }, [4], 1, 3, 3, 2, { r: 2, c: 1, top: "B3" }], "grafted file keeps panes, hidden rows, tables, charts, CF");
			eq(a.cells.slice(0, 6), [0, 5, 1, 3, 5, 2], "cell style indexes written back");
			eq(a.cells.slice(-3), [10, 0, 4], "empty formatted cell added");
			return O.entryText(O.unzip(res.bytes), "xl/tables/table1.xml", inflate).then(function (t) { eq(/name="North \(new\)"/.test(t), true, "table header names follow the cells"); });
		});
	}).then(function () {
		// rows went into the Sales sheet: its three charts stay, moved and reading the longer range
		var ops = [{ t: "shift", sheet: "Sales", axis: "r", at: 5, n: 2 }];
		return O.graft(strippedU8, pkg, { fixRef: function (f) { return X.chartRef(f, ops); }, patchDrawing: X.patchDrawing, extraXfs: [], sheets: pkg.sheets.map(function (s) { return { name: s.name, model: s, shifts: X.sheetShifts(s.name, ops), structOk: true, rowsOk: false }; }) }, inflate, deflate).then(function (r2) { return O.readPackage(r2.bytes, inflate); }).then(function (p3) {
			var o = p3.sheets[0].objects[0];
			eq([p3.sheets[0].objects.length, p3.sheets[1].objects.length, p3.sheets[0].tables.length, o.chart.plots[0].series[0].val.f, o.anchor.from.r >= s0.objects[0].anchor.from.r], [3, 2, 0, "'Sales'!$B$2:$B$11", true], "charts are kept when rows change");
		});
	}).then(function () {
		eq(O.stylesWithXfs('<styleSheet><cellXfs count="1"><xf numFmtId="0"/></cellXfs></styleSheet>', [{ fmtId: 164, code: "0.000", newFmt: true, xml: '<xf numFmtId="164"/>' }]), '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="0.000"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>', "extra xf with a new number format");
		eq(O.stylesWithXfs('<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts><cellXfs count="1"><xf numFmtId="0"/></cellXfs></styleSheet>', [{ fmtId: 165, code: '"$"#,##0.00', newFmt: true, xml: '<xf numFmtId="165"/>' }]), '<styleSheet><numFmts count="2"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="165"/></cellXfs></styleSheet>', "a currency format code with $ is written as it is (no $& replacement)");
		eq(O.stylesAdd('<styleSheet><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders></styleSheet>', { fonts: ["<font><b/></font>"], fills: [], borders: ["<border><left/></border>"] }), '<styleSheet><fonts count="2"><font/><font><b/></font></fonts><fills count="1"><fill/></fills><borders count="2"><border/><border><left/></border></borders></styleSheet>', "stylesAdd: new fonts and borders for formats made in the editor");
	});
}).then(function () {
/* pivot tables (pivot.js) */
(function () {
	var PV = require("./excel/pivot.js");
	var F = ["Region", "Item", "Qty", "Price"];
	var R = [["East", "Pen", 2, 1.5], ["West", "Pen", 3, 1.5], ["East", "Book", 1, 10], ["east", "Book", 4, 10], ["West", "Ink", null, 3], ["", "Pen", 1, 1.5]];
	var sp = { fields: F, rows: [0], cols: [], pages: [], values: [{ f: 2, fn: "sum" }], items: {}, hidden: {}, sort: {}, subtotals: {}, loc: { r: 0, c: 0 } };
	var r = PV.compute(sp, R);
	eq(r.cells.map(function (x) { return x.slice(); }), [["Row Labels", "Sum of Qty"], ["East", 7], ["West", 3], ["(blank)", 1], ["Grand Total", 11]], "pivot: rows grouped case-insensitively, blank last, grand total");
	sp.sort = { 0: { dir: "desc", by: 0 } };
	eq(PV.compute(sp, R).cells.map(function (x) { return x[0]; }), ["Row Labels", "East", "West", "(blank)", "Grand Total"], "pivot: sorted by value, largest first");
	sp.sort = { 0: { dir: "asc", by: 0 } };
	eq(PV.compute(sp, R).cells.map(function (x) { return x[0]; }), ["Row Labels", "(blank)", "West", "East", "Grand Total"], "pivot: smallest first");
	sp.sort = {}; sp.hidden = { 0: [PV.keyOf("West")] };
	eq(PV.compute(sp, R).cells[3], ["Grand Total", 8], "pivot: a hidden item leaves the totals too");
	sp.hidden = {}; sp.rows = [0, 1]; sp.values = [{ f: 2, fn: "sum" }, { f: 3, fn: "average" }];
	var r2 = PV.compute(sp, R);
	eq(r2.cells[0], ["Row Labels", "Sum of Qty", "Average of Price"], "pivot: two values on columns");
	eq(r2.cells[1], ["East", 7, 7.16666666666667], "pivot: outer subtotal row (sum 7, average of 1.5, 10, 10)");
	eq(r2.kinds[1][0] + "," + r2.kinds[2][0], "subLbl,lbl", "pivot: kinds of subtotal and item labels");
	eq(r2.extra["2:0"].lv, 1, "pivot: inner level indented");
	sp.rows = [1]; sp.cols = [0]; sp.values = [{ f: 2, fn: "count" }];
	var r3 = PV.compute(sp, R);
	eq(r3.cells[0].slice(0, 2), ["Count of Qty", "Column Labels"], "pivot: column field header");
	eq(r3.cells[1], ["Row Labels", "East", "West", "(blank)", "Grand Total"], "pivot: column items");
	eq(r3.cells[2], ["Book", 2, null, null, 2], "pivot: count per cell, empty where no records");
	eq(PV.agg("sum", [0.1, 0.2]), 0.3, "pivot: sums keep 15 digits"); eq(PV.agg("average", ["a"]).e, "#DIV/0!", "pivot: average of no numbers");
	eq(PV.agg("count", ["a", null, 2]), 2, "pivot: count = non-empty"); eq(PV.agg("countNums", ["a", 2]), 1, "pivot: count numbers");
	sp.pages = [{ f: 1, sel: [PV.keyOf("Pen")] }];
	var r4 = PV.compute(sp, R); eq(r4.pages, [["Item", "Pen"]], "pivot: page filter shown above"); eq(r4.records, 3, "pivot: page filter keeps only Pen rows");
	// writing: the table definition matches the layout, and its XML parses
	sp.pages = []; sp.cacheId = 7; sp.src = { name: "Table1" }; sp.name = "PivotTable1";
	var r5 = PV.compute(sp, R), cache = PV.cacheXml(sp, R, { now: 46000 }), t = PV.tableXml(sp, R, r5, cache.shared, { rangeA1: X.rangeA1 });
	eq(t.ref, "A1:E6", "pivot: location = the layout (2 header rows, 3 items, grand total)");
	var c2 = PV.readCache(O, cache.def, cache.rec);
	eq(c2.records.length, R.length, "pivot: cache records round trip"); eq(c2.records[4][2], null, "pivot: empty value stays empty"); eq(c2.source.name, "Table1", "pivot: source");
	var back = PV.readTable(O, t.xml, c2);
	eq([back.rows, back.cols, back.values.map(function (v) { return v.fn; }), back.cacheId], [[1], [0], ["count"], 7], "pivot: table definition round trip");
	eq(PV.compute(back, c2.records).cells, r5.cells, "pivot: same cells after writing and reading back");
	eq(/hideValuesRow="1"/.test(t.xml), true, "pivot: Excel's Values caption row stays hidden");
	eq(/<cacheField name="Qty"[^>]*><sharedItems[^>]*containsBlank="1"[^>]*containsNumber="1" containsInteger="1" minValue="1" maxValue="4"\/>/.test(cache.def), true, "pivot: numeric field described with min / max");
})();
/* table column names and dark-mode fills (ooxml.js) */
eq(O.escName("Completed?\r\nYes"), "Completed?_x000A_Yes", "table column name: line break coded like Excel");
eq(O.unescName("Completed?_x000a_Yes"), "Completed?\nYes", "table column name: read back");
eq(O.lookCss({ fill: { c: "C8D3CC" }, color: "000000" }, true).css, "background:#405046;color:#E6ECE8;", "dark mode: pale grey fill turns soft dark, text light");
eq(/color:#E6ECE8/.test(O.lookCss({ fill: { c: "D9D9D9" }, color: "C00000" }, true).css), false, "dark mode: red text on a grey table band stays red");
var tt = O.tableTotals('<table id="1" ref="A1:C3" totalsRowShown="0"><tableColumns count="3"><tableColumn id="1" name="M"/><tableColumn id="2" name="A"><calculatedColumnFormula>1+1</calculatedColumnFormula></tableColumn><tableColumn id="3" name="B"/></tableColumns></table>', [{ label: "Total" }, { fn: "sum" }, { fx: "A3<1" }]);
eq(tt, '<table id="1" ref="A1:C3" totalsRowCount="1"><tableColumns count="3"><tableColumn id="1" name="M" totalsRowLabel="Total"/><tableColumn id="2" name="A" totalsRowFunction="sum"><calculatedColumnFormula>1+1</calculatedColumnFormula></tableColumn><tableColumn id="3" name="B" totalsRowFunction="custom"><totalsRowFormula>A3&lt;1</totalsRowFormula></tableColumn></tableColumns></table>', "total row written into a table part");
eq(O.tableTotals(tt, []).replace(' totalsRowShown="0"', ""), '<table id="1" ref="A1:C3"><tableColumns count="3"><tableColumn id="1" name="M"/><tableColumn id="2" name="A"><calculatedColumnFormula>1+1</calculatedColumnFormula></tableColumn><tableColumn id="3" name="B"/></tableColumns></table>', "total row taken out again");
eq(O.lookCss({ fill: { c: "FFFF00" } }, true).css, "background:#FFFF00;color:#111111;", "dark mode: strong colours kept");
{ const L = O.lookCss({ bd: { t: { w: 1, st: "dashed", c: "FF0000" }, b: { w: 3, st: "double", c: "000000" }, l: { w: 1, st: "thin", c: "0000FF" } } }, true); eq(JSON.stringify(L.ln), '{"t":"1px dashed #FF0000","b":"3px double #9AA59E"}', "dashed and double borders are drawn as such"); eq(/box-shadow:-1px 0 0 0 #0000FF;/.test(L.css), true, "a solid border stays a shadow"); }
eq(O.overInk("111111", null, true), null, "text run over from a bright cell onto the dark page takes the page's own ink");
eq(O.overInk("111111", null, false), "111111", "and stays dark on a white page");
eq(O.overInk("FFFFFF", null, false), null, "white text of a dark cell does not vanish on a white page");
eq(O.overInk(null, "FFFF00", true), "111111", "light page text turns dark where it runs over a yellow cell");
eq(O.overInk(null, null, true), null, "no fill anywhere: nothing changes");
eq(/^[C-F]/.test(O.overInk("9C0006", null, true)), true, "dark red text becomes a light red, not white");
eq(O.lookCss({ fill: { c: "FF80DF" } }, true).bg + O.lookCss({ fill: { c: "FF80DF" } }, true).ink, "FF80DF111111", "a look knows its fill and ink");
eq(O.lookCss({ fill: { c: "C8D3CC" } }, false).css, "background:#C8D3CC;color:#111111;", "light mode unchanged");

}).then(function () {
	/* password-protected files (crypt.js); fixtures from excel/fixtures/make_encrypted.py */
	var K = require("./excel/crypt.js"), fx = function (n) { return new Uint8Array(fs.readFileSync(__dirname + "/excel/fixtures/" + n)); };
	var cases = [["agile.xlsx", "Secret-123", "agile"], ["standard.docx", "Password1234_", "standard"]];
	eq(K.kind(sample), null, "crypt: a plain xlsx is not encrypted");
	return cases.reduce(function (p, cs) {
		return p.then(function () {
			var u = fx(cs[0]), want = fx(cs[0] + ".plain");
			eq(K.kind(u), cs[2], "crypt: " + cs[0] + " kind");
			return K.decrypt(u, cs[1]).then(function (out) {
				eq(out.length === want.length && Buffer.compare(Buffer.from(out), Buffer.from(want)) === 0, true, "crypt: " + cs[0] + " decrypts to the same bytes as msoffcrypto-tool");
				return K.decrypt(u, cs[1] + "x").then(function () { eq("opened", "refused", "crypt: wrong password refused"); }, function (e) { eq(e.code, "password", "crypt: " + cs[0] + " wrong password"); });
			});
		});
	}, Promise.resolve()).then(function () {
		// writing: our own Agile encryption, read back by our reader (msoffcrypto-tool and Microsoft Excel open it too: checked by hand 2026-12-16)
		return K.encryptor("Pässwörd 1").then(function (E) {
			return Promise.all([E.encrypt(sample), E.encrypt(new Uint8Array(0))]);
		}).then(function (r) {
			eq(K.kind(r[0]), "agile", "crypt: written file is Agile");
			var cf = K.readCfb(r[0]);
			eq(["EncryptionInfo", "EncryptedPackage", "Version", "DataSpaceMap", "StrongEncryptionDataSpace", "\u0006Primary"].every(function (n) { return !!cf.get(n); }), true, "crypt: written file has every stream Office expects");
			return K.decrypt(r[0], "Pässwörd 1").then(function (back) {
				eq(Buffer.compare(Buffer.from(back), Buffer.from(sample)), 0, "crypt: encrypt -> decrypt round trip");
				return K.decrypt(r[0], "Passwörd 1").then(function () { eq(1, 0, "crypt: wrong password on our own file"); }, function (e) { eq(e.code, "password", "crypt: wrong password on our own file"); });
			}).then(function () { return K.decrypt(r[1], "Pässwörd 1"); }).then(function (z) { eq(z.length, 0, "crypt: empty package"); });
		}).then(function () {
			var big = []; for (var i = 0; i < 300; i++) big.push({ path: ["s" + i], data: new Uint8Array(i * 37 % 5000).fill(i & 255) });
			var cf = K.readCfb(K.writeCfb(big));
			eq(big.every(function (b) { var g = cf.get(b.path[0]); return g && g.length === b.data.length && (!g.length || g[g.length - 1] === b.data[0]); }), true, "crypt: compound file writer, 300 streams big and small");
		}).then(function () {
		var pn = K.protectionNote({ A: '<sheetProtection sheet="1" objects="1"/>', B: "<sheetData/>" }, '<workbookProtection lockStructure="1"/>');
		eq(pn, { sheets: ["A"], structure: true }, "crypt: sheet / workbook protection note");
		});
	});
}).catch(function (e) { fail++; console.log("FAIL package tests threw: " + (e && e.stack || e)); }).then(function () {
	
/* 2026-12-26: the Format chart panel: every choice is written into the chart part and read back */
(function () {
	var m = { type: "line", sheet: "S 1", title: "Old", legend: "r", series: [0, 1].map(function (c) { return { name: "L" + c, val: { g: { s: { r: 1, c: c + 1 }, e: { r: 5, c: c + 1 } } }, cat: { g: { s: { r: 1, c: 0 }, e: { r: 5, c: 0 } } } }; }) };
	var x0 = O.chartXml(m), ids = Object.keys(O.parseChart(x0).axes), f = { title: "A & <B>", titleB: true, titleSz: 20, legPos: "b", legB: true, legSz: 13, axB: true, axSz: 12, bg: "FFEEDD", ax: {}, ser: { 0: { color: "FF0000", lw: 3, dash: "dash", marker: true, labels: true, smooth: true }, 1: { line: false, marker: true } } };
	f.ax[ids[0]] = { rot: -90, title: "Across", skip: 2, rev: true, grid: true, b: false }; f.ax[ids[1]] = { min: -5, max: 25, unit: 7.5, title: "Up", titleSz: 15, grid: false, fmt: "0.0%" };
	var bal = function (x) { var st = [], ok = true; x.replace(/<\?[^>]*>/g, "").replace(/<(\/?)([\w:]+)[^>]*?(\/?)>/g, function (q, z, n, e) { if (z) { if (st.pop() !== n) ok = false; } else if (!e) st.push(n); }); return ok && !st.length; };
	var once = O.patchChartXml(x0, f), twice = O.patchChartXml(once, f), c = O.parseChart(once), a = c.axes[ids[0]], b = c.axes[ids[1]], s0 = c.plots[0].series[0], s1 = c.plots[0].series[1];
	eq(bal(once), true, "chart patch: tags closed"); eq(twice, once, "chart patch: the same choices twice change nothing"); eq(O.patchChartXml(x0, {}), x0, "chart patch: no choices, no change");
	eq([c.title, c.titleText.sz, c.titleText.b, c.legend, c.legendText.b, c.legendText.sz, c.bg], ["A & <B>", 20, true, "b", true, 13, "FFEEDD"], "chart patch: title, legend, background");
	eq([a.text.rot, a.text.b, a.text.sz, a.title, a.skip, a.rev, a.grid], [-90, false, 12, "Across", 2, true, true], "chart patch: horizontal axis"); eq([b.min, b.max, b.unit, b.title, b.titleText.sz, b.grid, b.fmt, b.linked, b.text.b], [-5, 25, 7.5, "Up", 15, false, "0.0%", false, true], "chart patch: vertical axis");
	eq([s0.look.line, s0.look.lw, s0.look.dash, s0.marker, s0.labels.val, s0.smooth, s1.look.noLine, s1.marker], ["FF0000", 3, "dash", "circle", true, true, true, "circle"], "chart patch: lines");
	var order = function (blk, l) { var at = l.map(function (t) { return blk.search(new RegExp("<c:" + t + "[ />]")); }).filter(function (i) { return i >= 0; }); return at.every(function (v, i) { return !i || v > at[i - 1]; }); };
	eq(once.match(/<c:(catAx|valAx)>[\s\S]*?<\/c:\1>/g).every(function (k) { return order(k.replace(/<c:title>[\s\S]*?<\/c:title>/, "<c:title/>"), ["axId", "scaling", "delete", "axPos", "majorGridlines", "title", "numFmt", "majorTickMark", "minorTickMark", "tickLblPos", "txPr", "crossAx", "crosses", "crossBetween", "majorUnit", "auto", "lblAlgn", "lblOffset", "tickLblSkip", "noMultiLvlLbl"]); }), true, "chart patch: axis parts in Excel's order");
	eq(once.match(/<c:ser>[\s\S]*?<\/c:ser>/g).every(function (k) { return order(k.replace(/<c:marker>[\s\S]*?<\/c:marker>/, "<c:marker/>"), ["idx", "order", "tx", "spPr", "marker", "dLbls", "cat", "val", "smooth"]); }), true, "chart patch: line parts in Excel's order");
	var g = JSON.parse(JSON.stringify(f)); g.ax[ids[1]].min = null; g.ax[ids[0]].rot = null; g.title = ""; var d = O.parseChart(O.patchChartXml(once, g)); eq([d.axes[ids[1]].min, d.axes[ids[0]].text.rot == null, d.title, d.autoDel], [null, true, null, true], "chart patch: back to automatic, no title");
	var plain = x0.replace(/<(\/?)c:/g, "<$1").replace("xmlns:c=", "xmlns="), pc = O.patchChartXml(plain, f); eq([bal(pc), O.parseChart(pc).title, /xmlns:c="/.test(pc), / xmlns="/.test(pc)], [true, "A & <B>", true, false], "chart patch: a chart written without c:");
	var bars = { type: "column", sheet: "S", series: m.series }; eq(bal(O.patchChartXml(O.chartXml(bars), { gap: 40, ser: { 0: { color: "00FF00", labels: true } } })), true, "chart patch: bars closed"); var bc = O.parseChart(O.patchChartXml(O.chartXml(bars), { gap: 40, ser: { 0: { color: "00FF00" } } })); eq([bc.plots[0].gap, bc.plots[0].series[0].look.fill], [40, "00FF00"], "chart patch: bars");
	var svg = O.chartSvg(c, { title: "T", plots: [Object.assign({}, c.plots[0], { series: [{ idx: 0, name: "L0", values: [1, 2, 3, 4], cats: ["January 2026", "February 2026", "March 2026", "April 2026"], color: "FF0000", smooth: true }] })] }, { w: 500, h: 300 });
	eq([/rotate\(-90\)/.test(svg), /<path d="M/.test(svg), /data-part="ax:/.test(svg), /NaN|undefined/.test(svg)], [true, true, true, false], "chart drawing: upright labels, curve, parts, no NaN");
})();

/* 2026-12-22: newer functions keep the prefix Excel needs when saved, and files that lost it are repaired */
(function () {
	eq(X.toFile("AGGREGATE(4,6,Table2[Sleep Length])"), "_xlfn.AGGREGATE(4,6,Table2[Sleep Length])", "toFile AGGREGATE");
	eq(X.toFile("_xludf.DAYS(D10,C10)"), "_xlfn.DAYS(D10,C10)", "toFile repairs _xludf");
	eq(X.toFile('IF(A1="DAYS(",SUM(B:B),FILTER(A1:A9,B1:B9>1))'), 'IF(A1="DAYS(",SUM(B:B),_xlfn._xlws.FILTER(A1:A9,B1:B9>1))', "toFile leaves text alone");
	eq(X.toFile("LET(rate,2,rate*A1)"), "_xlfn.LET(_xlpm.rate,2,_xlpm.rate*A1)", "toFile LET names");
	eq(X.toFile("NETWORKDAYS.INTL(A1,B1)+SUM(C1#)"), "NETWORKDAYS.INTL(A1,B1)+SUM(_xlfn.ANCHORARRAY(C1))", "toFile spill, no prefix for .INTL");
	["AGGREGATE(4,6,Table2[Sleep Length])", "LET(rate,2,rate*A1)", "SORT(UNIQUE(A1:A9))", "SUM(C1#)", "XLOOKUP(A1,'My sheet'!A:A,B:B)"].forEach(function (f) { eq(X.fromFile(X.toFile(f)), f, "file round trip " + f); });
	eq(X.fromFile("_xludf.MYOWN(A1)"), "_xludf.MYOWN(A1)", "an unknown add-in function is left alone");
	var n = function (v) { return { t: "n", v: v }; }, D = [[n(3), n(1)], [n(9), n(2)], [{ t: "e", v: 42, w: "#N/A" }, n(3)], [n(5), n(4)]];
	var book = { SheetNames: ["S"], Sheets: { S: { "!data": D } } };
	D.push([{ t: "e", v: 29, w: "#NAME?", f: "_xludf.AGGREGATE(4,6,A1:A4)" }]);
	eq(X.cleanFormulas(book), [{ si: 0, r: 4, c: 0 }], "the broken cell is found"); eq(D[4][0].f, "AGGREGATE(4,6,A1:A4)", "and repaired");
	var seen = X.withFileFormulas(book, function () { return D[4][0].f; });
	eq([seen, D[4][0].f], ["_xlfn.AGGREGATE(4,6,A1:A4)", "AGGREGATE(4,6,A1:A4)"], "prefix only while writing");
	var C, fresh = function () { C = new X.Calc({ sheets: [{ name: "S", data: D }], names: [], tables: [] }); C.rowHidden = function (s, r) { return r === 1; }; };
	[["4,6", 9], ["5,6", 3], ["9,6", 17], ["1,6", 17 / 3], ["2,6", 3], ["4,7", 5], ["12,6", 5], ["14,6", 5, ",2"], ["15,6", 3, ",1"]].forEach(function (q) {
		D[4][0] = { t: "n", v: 0, f: "AGGREGATE(" + q[0] + ",A1:A4" + (q[2] || "") + ")" }; fresh(); C.recalc([{ si: 0, r: 4, c: 0 }]); near(D[4][0].v, q[1], "AGGREGATE " + q[0]);
	});
	D[4][0] = { t: "n", v: 0, f: "AGGREGATE(4,4,A1:A4)" }; fresh(); C.recalc([{ si: 0, r: 4, c: 0 }]); eq(D[4][0].t, "e", "AGGREGATE option 4 keeps the error");
})();

/* 2026-12-26: what an Excel file keeps when it is saved here (drop-downs, page setup, formats of empty cells) */
(function () {
	var NS = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:x14="urn:x14" xmlns:xm="urn:xm">';
	var st = { fonts: [], fills: [], borders: [], xfs: [], dxfs: [], theme: O.DEFAULT_THEME };
	var sh = O.parseSheet(NS + '<sheetPr><tabColor rgb="FFFF0000"/></sheetPr><sheetData/><dataValidations count="2"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="B2:B9"><formula1>"Open, Done"</formula1></dataValidation><dataValidation type="whole" operator="between" sqref="C2:C9 E2"><formula1>1</formula1><formula2>10</formula2></dataValidation></dataValidations><pageSetup orientation="landscape" r:id="rId9"/><extLst><ext uri="{CCE}"><x14:dataValidations count="1"><x14:dataValidation type="list"><x14:formula1><xm:f>Lists!$A$1:$A$5</xm:f></x14:formula1><xm:sqref>D2:D9</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst></worksheet>', st);
	var dv = O.parseDv(sh.dvRaw, sh.extRaw);
	eq(dv.map(function (r) { return [r.type, r.f1, r.f2, r.ranges.length, !!r.blank, !!r.err]; }), [["list", '"Open, Done"', null, 1, true, true], ["whole", "1", "10", 2, false, false], ["list", "Lists!$A$1:$A$5", null, 1, false, false]], "drop-downs of both kinds are read");
	eq(O.listItems(dv[0].f1), ["Open", "Done"], "items typed in the rule");
	eq([/tabColor/.test(sh.keep.sheetPr), sh.keep.pageSetup], [true, '<pageSetup orientation="landscape"/>'], "tab colour and page setup kept, printer link dropped");
	var up = function (a) { return a === "D2:D9" ? "D3:D10" : a === "E2" ? null : a; }, ren = function (f) { return f.replace("Lists!", "Choices!"); };
	eq(O.parseDv(O.mapRules(sh.dvRaw, up, null), O.mapRules(sh.extRaw, up, ren)).map(function (r) { return [r.f1, r.ranges.map(X.rangeA1)]; }), [['"Open, Done"', ["B2:B9"]], ["1", ["C2:C9"]], ["Choices!$A$1:$A$5", ["D3:D10"]]], "rules follow moved rows and a renamed sheet");
	eq(O.mapRules(sh.dvRaw, function () { return null; }, null), [], "a rule with no cell left goes");
	eq([O.dvOk(dv[0], "done", null, null, ["Open", "Done"]), O.dvOk(dv[0], "Late", null, null, ["Open", "Done"]), O.dvOk(dv[1], 5, 1, 10), O.dvOk(dv[1], 5.5, 1, 10), O.dvOk(dv[1], 11, 1, 10), O.dvOk(dv[1], null, 1, 10)], [true, false, true, false, false, true], "which values fit");
	var put = O.putEl('<worksheet><sheetData/><pageMargins left="1"/><tableParts/></worksheet>', "dataValidations", "<dataValidations/>");
	eq(O.putEl(put, "sheetPr", "<sheetPr/>"), '<worksheet><sheetPr/><sheetData/><dataValidations/><pageMargins left="1"/><tableParts/></worksheet>', "parts go where Excel wants them");
	var G = [X.parseRange("A1:A3")], ctx = { value: function (r) { return [null, "", "text"][r]; }, evalF: function (f) { return +f; } };
	var gt = [{ type: "cellIs", op: "equal", formulas: ["0"], dxf: { b: true }, ranges: G }];
	eq([!!O.cfFor(gt, 0, 0, ctx), !!O.cfFor(gt, 1, 0, ctx)], [true, false], "an empty cell equals 0, an empty text does not");
	var dx = O.parseStyles('<styleSheet><dxfs count="2"><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFF8CBAD"/></patternFill></fill></dxf><dxf><fill><patternFill><bgColor rgb="FFF8CBAD"/></patternFill></fill></dxf></dxfs></styleSheet>', O.DEFAULT_THEME).dxfs;
	eq([!!dx[0].fill.fgOnly, !!dx[1].fill.fgOnly], [true, false], "a rule's fill without a background colour is known (Excel does not show it)");
	eq(X.volatileCells({ SheetNames: ["S"], Sheets: { S: { "!data": [[{ f: "TODAY()-A1" }, { f: '"TODAY()"' }, { f: "MYTODAY(1)" }, { f: "SUM(A1)" }]] } } }), [{ si: 0, r: 0, c: 0 }], "formulas worked out on every opening");
})();

/* 2026-12-29: filters and the place in each sheet, written the way Excel does and read back (/edits 4718eb5dd647) */
(function () {
	var G = X.parseRange("A1:D9"), parse = function (inner) { return O.parseAF(O.xml('<autoFilter ref="A1:D9">' + inner + "</autoFilter>"), G); };
	var cell = function (v, d) { return { v: v, t: v == null ? "" : d ? "2026-03-0" + (v - 46081) : String(v), d: !!d }; }, texts = ["Apple", "Pear", "Red apple", null, "a*b"].map(function (v) { return cell(v); }), nums = [5, 20, 21, 80, null].map(function (v) { return cell(v); });
	var back = function (fs, cells, c) { var x = X.filterColXml(c || 0, fs, cells), p = parse(x), f = p.fcols[0]; eq([p.fok, p.fcols.length], [true, 1], "read back: " + JSON.stringify(fs)); var a = cells.map(function (q) { return fs.every(function (g) { return X.matchFilter(q.v, q.t, g); }); }), b = cells.map(function (q) { return X.matchFilter(q.v, q.t, X.fileFilter(f)); }); eq(b, a, "same rows after saving: " + JSON.stringify(fs)); return x; };
	eq(back([{ op: "contains", v: "apple" }], texts), '<filterColumn colId="0"><customFilters><customFilter val="*apple*"/></customFilters></filterColumn>', "contains = Excel's custom filter");
	eq(back([{ op: "gt", v: "5" }, { op: "le", v: "21" }], nums, 3), '<filterColumn colId="3"><customFilters and="1"><customFilter operator="greaterThan" val="5"/><customFilter operator="lessThanOrEqual" val="21"/></customFilters></filterColumn>', "two conditions on one column");
	eq(back([{ op: "in", vals: ["Pear", ""] }], texts), '<filterColumn colId="0"><filters blank="1"><filter val="Pear"/></filters></filterColumn>', "ticked values with the blanks");
	eq(/dateGroupItem year="2026" month="3" day="2" dateTimeGrouping="day"/.test(back([{ op: "in", vals: ["2026-03-02"] }], [cell(46082, 1), cell(46083, 1), cell(46084, 1)])), true, "dates are written as dates");
	[[{ op: "begins", v: "Re" }], [{ op: "ends", v: "r" }], [{ op: "notcontains", v: "apple" }], [{ op: "eq", v: "a*b" }], [{ op: "neq", v: "pear" }], [{ op: "blank" }], [{ op: "notblank" }], [{ op: "contains", v: "a" }, { op: "contains", v: "p" }, { op: "notcontains", v: "red" }]].forEach(function (f) { back(f, texts); });
	[[{ op: "begins", v: "2" }], [{ op: "contains", v: "0" }], [{ op: "eq", v: "20" }], [{ op: "neq", v: "20" }], [{ op: "ge", v: "21" }], [{ op: "lt", v: "20" }]].forEach(function (f) { back(f, nums); });
	var un = parse('<filterColumn colId="1"><top10 val="10"/></filterColumn><filterColumn colId="2" hiddenButton="1"/>'); eq([un.fok, un.unk, un.fcols.length], [false, true, 0], "top 10: the hidden rows of the file are used"); eq(parse('<filterColumn colId="2" hiddenButton="1"/>').fok, true, "a column without a button is no filter");
	eq(X.custText({ and: true, ops: [{ o: "greaterThan", v: "20" }, { o: "equal", v: "*x*" }] }), "> 20 and contains \u201cx\u201d", "conditions in words");
	var T = '<table xmlns="n" id="1" ref="A1:D9"><autoFilter ref="A1:D9"><filterColumn colId="0"><filters><filter val="old"/></filters></filterColumn><filterColumn colId="2" hiddenButton="1"/></autoFilter><tableColumns/></table>', N = '<filterColumn colId="1"><filters blank="1"/></filterColumn>';
	eq(O.filterCols(T, { ref: "A1:D12", cols: { 1: N } }), '<table xmlns="n" id="1" ref="A1:D9"><autoFilter ref="A1:D12">' + N + '<filterColumn colId="2" hiddenButton="1"/></autoFilter><tableColumns/></table>', "the filters set here take the place of the old ones");
	eq(/old[\s\S]*blank="1"/.test(O.filterCols(T, { cols: { 1: N }, rest: true })), true, "or are added to them"); eq(/filterColumn colId="0"/.test(O.filterCols(T, { cols: {} })), false, "cleared"); eq(O.filterCols("", { ref: "B2:C5", cols: {} }), '<autoFilter ref="B2:C5"/>', "a sheet's own filter");
	var pl = { tr: 120, tc: 5, ar: 130, ac: 7, g: X.parseRange("H131:J140") }, rd = function (fr, p) { return O.parseSheet("<worksheet>" + O.sheetViewsXml(fr, null, true, p) + "<sheetData/></worksheet>").place; };
	eq(O.sheetViewsXml(null, null, true, pl), '<sheetViews><sheetView workbookViewId="0" tabSelected="1" topLeftCell="F121"><selection activeCell="H131" sqref="H131:J140"/></sheetView></sheetViews>', "place without a frozen part");
	[null, { r: 3, c: 0 }, { r: 0, c: 1 }, { r: 3, c: 1 }].forEach(function (fr) { eq(rd(fr, pl), pl, "place read back, frozen " + JSON.stringify(fr)); eq(rd(fr, Object.assign({}, pl, { ar: 0, ac: 0, g: null })), Object.assign({}, pl, { ar: 0, ac: 0, g: null }), "cell in the frozen part " + JSON.stringify(fr)); });
	eq(O.placeKey(null, { tr: 0, tc: 0, ar: 0, ac: 0 }), "", "the top of a sheet is no place");
})();

/* 2026-12-31: times and dates in formulas, "Add or subtract time" (/edits 85e2910e75c9) */
(function () {
	var r6 = function (v) { return typeof v === "number" ? Math.round(v * 86400) / 86400 : v && v.code || v; }, T = function (h, m, s) { return Math.round(h * 3600 + (m || 0) * 60 + (s || 0)) / 86400; };
	[["4:20 PM", T(16, 20), "h:mm AM/PM"], ["4:20 p", T(16, 20), "h:mm AM/PM"], ["4 PM", T(16), "h:mm AM/PM"], ["4pm", T(16), "h:mm AM/PM"], ["12 am", 0, "h:mm AM/PM"], ["16:20", T(16, 20), "h:mm"], ["12/31/2026 4:20 PM", 46387 + T(16, 20), "m/d/yyyy h:mm AM/PM"], ["2026-12-31 16:20:05", 46387 + T(16, 20, 5), "yyyy-mm-dd h:mm:ss"], ["2026-12-31T16:20", 46387 + T(16, 20), "yyyy-mm-dd h:mm"], ["Dec 31, 2026 4 PM", 46387 + T(16), "mmm d, yyyy h:mm AM/PM"]].forEach(function (q) { var p = X.parseInput(q[0]); eq([p.t, r6(p.v), p.z], ["n", r6(q[1]), q[2]], "typed " + q[0]); });
	["13 PM", "4 P", "chapter 4 PM", "4:70", "12/31/2026 25:00", "13/13/2026 4:20 PM", "3 apples"].forEach(function (q) { eq(X.parseInput(q).t, "s", "stays text: " + q); });
	var C = { A1: [T(16, 20), "h:mm AM/PM"], A2: [46387, "m/d/yyyy"], A3: [46023, "d-mmm-yyyy"], A4: [T(1), "h:mm"], A5: ["4:20 PM"], A6: [T(0, 30), "h:mm AM/PM"], A7: [46387 + T(9), "m/d/yyyy h:mm"], A8: [T(9), "h:mm AM/PM"], A9: [T(26), "[h]:mm"], B1: [5] }, get = function (s, r, c) { var q = C[X.a1(r, c)]; return q ? q[0] : null; }, fm = function (s, r, c) { var q = C[X.a1(r, c)]; return q && (q[1] || typeof q[0] === "string" && X.parseInput(q[0]).z) || null; };
	[["A1-TIME(1,0,0)", T(15, 20), "h:mm AM/PM"], ["A1+1/24", T(17, 20), "h:mm AM/PM"], ['A1-"1:00"', T(15, 20), "h:mm AM/PM"], ['A1+"1 PM"', T(29, 20), "h:mm AM/PM"], ["A1-A4", T(15, 20), "h:mm AM/PM"], ["A1-A8", T(7, 20), "[h]:mm"], ["A5-TIME(1,0,0)", T(15, 20), "h:mm AM/PM"], ["MOD(A6-TIME(1,0,0),1)", T(23, 30), "h:mm AM/PM"], ["A1+TIME(9,0,0)", T(25, 20), "h:mm AM/PM"], ["A2+30", 46417, "m/d/yyyy"], ["30+A2", 46417, "m/d/yyyy"], ["A2-A3", 364, null], ["A2+A1", 46387 + T(16, 20), "m/d/yyyy h:mm AM/PM"], ["A7-TIME(10,0,0)", 46386 + T(23), "m/d/yyyy h:mm"], ["A7-A2", T(9), "[h]:mm"], ["A1*24", 16 + 1 / 3, null], ["A1-B1", T(16, 20) - 5, "h:mm AM/PM"], ["SUM(A4,A9)", T(27), "[h]:mm"], ["B1+1", 6, null], ["EDATE(A3,1)", 46054, "d-mmm-yyyy"], ["TIME(25,0,0)", T(1), "h:mm AM/PM"], ['TIMEVALUE("25:00")', T(1), "h:mm AM/PM"], ['B1+"25:00"', 5 + T(25), null], ["A1-TIME(-1,0,0)", "#NUM!", "h:mm AM/PM"], ["IF(B1>1,A1,0)", T(16, 20), "h:mm AM/PM"]].forEach(function (q) { eq([r6(X.calc(q[0], get, "S")), X.resultFmt(X.parse(q[0]), fm)], [r6(q[1]), q[2]], "=" + q[0]); });
	var k = function (a) { var q = C[a]; return X.clockOf({ t: typeof q[0] === "number" ? "n" : "s", v: q[0], z: q[1] }); }, sp = function (s, mo, d, h, mi) { return { sign: s, mo: mo, d: d, h: h, mi: mi }; };
	eq([k("B1"), X.clockOf(null), X.clockOf({ t: "s", v: "hello" }), k("A5").v], [null, null, null, r6(T(16, 20))], "which cells hold a time or a date");
	eq([X.spanFormula("A1", k("A1"), sp(-1, 0, 0, 1, 0)), X.spanFormula("A2", k("A2"), sp(1, 0, 30, 0, 0)), X.spanFormula("A7", k("A7"), sp(-1, 1, 2, 25, 5)), X.spanFormula("A9", k("A9"), sp(1, 0, 0, 1, 30))], ["MOD(A1-TIME(1,0,0),1)", "A2+30", "EDATE(A7,-1)+MOD(A7,1)-3-TIME(1,5,0)", "A9+TIME(1,30,0)"], "the formula it writes");
	["A1", "A2", "A3", "A6", "A7", "A9"].forEach(function (a) { [-1, 1].forEach(function (s) { [[0, 0, 1, 0], [0, 0, 0, 45], [0, 3, 30, 15], [1, 0, 0, 0], [14, 40, 23, 59], [0, 0, 24, 0]].forEach(function (q) { var x = sp(s, q[0], q[1], q[2], q[3]), v = X.addSpan(k(a).v, k(a), x); if (v < 0) return; eq(r6(X.calc(X.spanFormula(a, k(a), x), get, "S")), r6(v), "formula and answer agree: " + a + " " + JSON.stringify(x)); }); }); });
	eq([X.addSpan(46053, { date: true }, sp(1, 1, 0, 0, 0)), X.spanText(T(1)), X.spanText(1 + T(2, 5)), X.withClock("m/d/yyyy"), X.withClock("h:mm")], [46081, "1 h", "1 day 2 h 5 min", "m/d/yyyy h:mm AM/PM", "h:mm"], "January 31 and a month = February 28");
})();

[["Undo (Ctrl+Z)", "mac", "Undo (Cmd+Z)"], ["press Ctrl+S (Cmd+S) or Save", "pc", "press Windows+S or Save"], ["Ctrl / Cmd or Alt", "mac", "Cmd or Option"], ["Hold Ctrl (Cmd) or Alt", "pc", "Hold Windows or Alt"], ["Ctrl+-", "pc", "Windows+-"], ["Ctrl+S (Cmd+S)", "", "Ctrl+S (Cmd+S)"]].forEach(function (x) { if (X.keyText(x[0], x[1]) === x[2]) pass++; else { fail++; console.log("FAIL keyText", x, X.keyText(x[0], x[1])); } });
console.log(pass + " passed, " + fail + " failed");
	process.exit(fail ? 1 : 0);
});
