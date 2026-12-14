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
