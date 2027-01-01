/* MES Spreadsheet Viewer & Editor (mes.fm/excel): open .xlsx / .xlsm / .xls / .ods / .csv / .tsv in the browser, view them in a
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
	var SHEETJS = "/main_js/sheetjs/0.20.3/xlsx.full.min.js";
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
			else if (a === "copy") { if (!navigator.clipboard || !window.ClipboardItem) { toast("This browser can't copy pictures. Use Save picture."); return; } navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise(function (r) { chPicture(C, r); }) })]).then(function () { toast("Picture copied."); }, function () { toast("The picture could not be copied. Use Save picture."); }); }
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
	// is noticed in pointerdown (two presses on one cell within 0.5 s): the browser's own dblclick never arrived, because the grid is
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
	if (window.ResizeObserver) new ResizeObserver(function () { render(); }).observe(grid); else window.addEventListener("resize", render);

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
				'<p class="xl-pwhelp">The file is unlocked here in your browser: the password and the file never leave this computer. ' +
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
		if (opt.locked) parts.push("&#128275;&#xFE0E; Unlocked with your password. Saving as .xlsx keeps the same password (change or remove it in <b>Save &#9662; &rarr; Password</b>). This browser keeps only the locked copy, so it asks for the password again next time.");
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
		if (kind === "pdf") { note(esc(name) + ' is a PDF. <a href="/pdf">Open it in the PDF Editor</a>.', true); return Promise.resolve(); }
		if (/\.(docx|docm|dotx|doc)$/i.test(name)) { note(esc(name) + ' is a Word document. <a href="/docx">Open it in the Word Viewer</a>.', true); return Promise.resolve(); }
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
			if (!r || (!r.bytes && !r.draft)) { dropTab(t); note(esc(t.name || "This file") + " is no longer kept in this browser. Open it again.", true); return; }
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
	   (closing the tab or the browser tab drops it; after a refresh the file asks for its password anyway), so unsaved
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
			'<p class="xl-pwhelp">The other tabs still work. Your unsaved edits are kept. Closing the browser tab, or a refresh, drops the unlocked copy: the file then asks for its password when it opens.</p>' +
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
	   (mes-cloud / h), so the link survives a restart; the browser then asks once before writing again ("⚠ Allow saving"). */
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
		note("Not saved to " + esc(f.__mcl ? f.__mcl.name : "the file") + " yet: it would drop " + esc(lost.join(", ")) + ", because columns were added to or removed from an Excel table. Your edits are safe in this browser. " +
			'<button type="button" class="xl-link" id="xl-lossyok">Save anyway</button> <button type="button" class="xl-link" id="xl-lossycp">Save a copy instead</button>', true);
		$("xl-lossyok").onclick = function () { note(""); f.lossyOk = true; if (retry) retry(); else if (cloud) cloud.save(f); };
		$("xl-lossycp").onclick = function () { note(""); if (f === file) saveAs(wb.vbaraw ? "xlsm" : "xlsx"); };
	}
	function linkToFile() {
		if (!wb) return;
		if (editing && !commitEdit()) return;
		if (!window.showSaveFilePicker) {
			note("This browser can't keep a file on your computer up to date" + (navigator.brave ? " until you turn on <b>brave://flags/#file-system-access-api</b> and restart Brave" : " (Chrome, Edge and Opera on a computer can)") + ". You can still use <b>☁ Cloud</b> for Dropbox, OneDrive or Google Drive, or <b>Save ▾</b> to download a copy. Your edits are kept in this browser either way.", true);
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
				toast("Saved this sheet as ." + kind); return;
			}
			var bt = kind === "xlsm" ? "xlsm" : kind === "ods" ? "ods" : "xlsx";
			var mime = bt === "ods" ? "application/vnd.oasis.opendocument.spreadsheet" : bt === "xlsm" ? "application/vnd.ms-excel.sheet.macroEnabled.12" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
			var f = file;
			(bt === "ods" ? Promise.resolve({ bytes: writeOds() }) : xlsxBytes(bt).then(function (res) {
				return lockOut(f, res.bytes).then(function (b) { res.pw = b !== res.bytes; res.bytes = b; return res; });
			})).then(function (res) {
				download(new Blob([res.bytes], { type: mime }), b + "." + bt);
				if (f === file) { file.saved = true; file.dirty = false; renderName(); }
				if (bt !== "ods") verSaved(f, res.bytes, "download");
				var lost = res.lost && res.lost.length ? " Not kept, because columns of an Excel table were changed: " + res.lost.join(", ") + ". (Save the Original file to keep them as they were.)" : "";
				if (lost) note(esc(lost.trim()));
				toast("Saved " + b + "." + bt + (res.pw ? " (locked with its password)" : f.locked || (f.pw && bt === "ods") ? " (without a password)" : ""));
			}).catch(function (err) { note("Could not save: " + esc(err && err.message || err), true); });
		} catch (err) { note("Could not save: " + esc(err.message || err), true); }
	}
	/* ---------- ☁ Cloud: open from / keep saved to OneDrive, Dropbox, Google Drive or a synced folder (/main_js/cloud-files.js) ---------- */
	var WRITABLE = { xlsx: 1, xlsm: 1, ods: 1, csv: 1, tsv: 1 };
	function cloudWriteName(n) { var e = (/\.([a-z0-9]+)$/i.exec(n || "") || [])[1]; e = e ? e.toLowerCase() : ""; if (e === "xlsm" && !(wb && wb.vbaraw)) return X.baseName(n) + ".xlsx"; return WRITABLE[e] ? n : X.baseName(n || "Untitled") + ".xlsx"; }
	// what was just written to the linked file becomes the copy kept in this browser, so a refresh reopens the saved version
	// (it used to reopen the bytes first opened, losing everything saved since); the edit log up to now is no longer needed
	function keepSaved(f) {
		var b = f.__lastSaved, lk = f.__lastLocked, n = jLen(f), kb = lk || b; if (kb) verSaved(f, kb, "save"); f.__lastSaved = null; f.__lastLocked = null;
		// a file saved with its password is kept here locked (the browser never stores the unlocked copy)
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
			// a book brought back from this browser's own copy may already miss something: that is asked about too, never saved quietly
			if (f.draftLost && !f.lossyOk) res.lost = f.draftLost.concat(res.lost || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
			if (res.lost && res.lost.length && !f.lossyOk) { lossyAsk(f, res.lost); var er = new Error("Not saved: it would drop " + res.lost.join(", ") + "."); er.code = "other"; er.lost = res.lost; throw er; }
			if (res.fp != null) f.__fp = res.fp;
			return res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes); });
	}
	var cloud = window.MESCloud ? window.MESCloud.attach({ keyText: kT,
		app: "excel", folder: "MES Apps/Excel", extra: function () { return wb ? '<p><button type="button" class="mcl-b" data-a="x" data-x="hist">&#128339; Version history</button> earlier saved versions, kept in this browser</p>' : ""; }, onExtra: function (a) { if (a === "hist") { var q = document.querySelector("#mcl-dlg [data-a=close]"); if (q) q.click(); verOpen(); } }, what: "spreadsheet", defExt: "xlsx", btnClass: "xl-btn", before: $("xl-fname"), replaces: true, toast: toast, autoSwitch: false,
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

	/* ---------- version history (this browser only, IndexedDB mes-excel-versions) ----------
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
			h += '<p class="xl-pvsrc xl-verf">Kept in this browser only, up to ' + esc(X.fmtBytes(VER_MAX)) + " a spreadsheet: every version of the last day, then one an hour, a day and a week. Saves within 10 minutes count as one.</p>" + (l.length ? '<button type="button" class="xl-link" data-v="clear">Delete this history</button>' : "");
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
			if (!confirm("Delete every kept version of “" + f.name + "” in this browser? The file itself is not touched.")) return;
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
		setTimeout(function () { try { w.focus(); w.print(); } catch (e) { note("Printing is blocked here.", true); } setTimeout(function () { fr.remove(); }, 60000); }, 250);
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
	/* ---------- right-click menu (instead of the browser's) ---------- */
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
