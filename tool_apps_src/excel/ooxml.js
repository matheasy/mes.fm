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
