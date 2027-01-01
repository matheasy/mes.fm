/* MES Notes: pure helpers (window.MESNotes; node: require('./tool_apps_src/notes/lib.js'); tests tool_apps_src/notes-tests.js).
 * Library  = {v, books:[{id,name,color,c,u}], secs:[{id,book,name,color,o,c,u}], pages:[{id,sec,title,lv,o,c,u}], tomb:{id:ms}, trash:[page meta + where it was, del, g, x]}
 * Page     = {id, u, bg, blocks:[{id,t,x,y,w,h,...}], ink:[{id,k:"pen"|"hl",c,s,p:[x,y,pressure,...]}]}
 *   block t: "text" (html), "img" (blob key or src, w/h), "video" (blob key), "embed" (url -> iframe or link card), "math" (tex)
 * Coordinates are CSS px at zoom 100%, from the page's top-left. Everything here runs in node too. */
(function (root) {
	"use strict";
	var N = {};
	N.COLORS = ["#4f8a10", "#c4a35a", "#1e6fd9", "#e0612c", "#9b59d0", "#1f7a78", "#7cb518", "#8a8f98", "#e0218a", "#d62828", "#2b9bd8", "#f2a900"];
	N.PENS = [{ c: "auto", s: 2.2 }, { c: "#d62828", s: 2.2 }, { c: "#1e6fd9", s: 2.2 }, { c: "#2e9d3b", s: 2.2 }, { c: "#ffd400", s: 14, k: "hl" }];
	N.PX_PER_HIMETRIC = 96 / 2540;
	N.uid = function (n) {
		var s = "", a = "abcdefghijklmnopqrstuvwxyz0123456789", r;
		for (var i = 0; i < (n || 10); i++) { r = Math.random(); s += a[Math.floor(r * a.length)]; }
		return s;
	};
	function num(v, d) { v = +v; return isFinite(v) ? v : d; }
	function str(v, max) { return String(v == null ? "" : v).slice(0, max || 500); }

	/* ---------- library ---------- */
	N.empty = function (now) {
		now = now || Date.now();
		var b = { id: N.uid(), name: "My Notebook", color: N.COLORS[2], c: now, u: now };
		var s = { id: N.uid(), book: b.id, name: "Quick Notes", color: N.COLORS[0], o: 1, c: now, u: now };
		return { v: 1, books: [b], secs: [s], pages: [], tomb: {}, trash: [] };
	};
	N.normalize = function (L) {
		if (!L || typeof L !== "object") return N.empty();
		var out = { v: 1, books: [], secs: [], pages: [], tomb: {}, trash: [] }, now = Date.now(), seen = {};
		(L.books || []).forEach(function (b) { if (b && b.id && !seen[b.id]) { seen[b.id] = 1; out.books.push({ id: str(b.id, 40), name: str(b.name, 120) || "Notebook", color: str(b.color, 20) || N.COLORS[2], c: num(b.c, now), u: num(b.u, now) }); } });
		(L.secs || []).forEach(function (s, i) { if (s && s.id && !seen[s.id]) { seen[s.id] = 1; var so = { id: str(s.id, 40), book: str(s.book, 40), name: str(s.name, 120) || "Section", color: str(s.color, 20) || N.COLORS[0], o: num(s.o, i + 1), c: num(s.c, now), u: num(s.u, now) }; if (s.tpl) so.tpl = str(s.tpl, 40); out.secs.push(so); } });
		(L.pages || []).forEach(function (p, i) { if (p && p.id && !seen[p.id]) { seen[p.id] = 1; var po = { id: str(p.id, 40), sec: str(p.sec, 40), title: str(p.title, 300), lv: Math.max(0, Math.min(2, num(p.lv, 0) | 0)), o: num(p.o, i + 1), c: num(p.c, now), u: num(p.u, now) }; if (p.ext) po.ext = str(p.ext, 200); out.pages.push(po); } });
		var t = L.tomb || {}; Object.keys(t).forEach(function (k) { if (isFinite(+t[k])) out.tomb[k] = +t[k]; });
		(L.trash || []).forEach(function (e) {
			if (!e || !e.id || !isFinite(+e.del) || seen[e.id]) return; seen[e.id] = 1;
			var o = { id: str(e.id, 40), sec: str(e.sec, 40), title: str(e.title, 300), lv: Math.max(0, Math.min(2, num(e.lv, 0) | 0)), o: num(e.o, 1), c: num(e.c, now), u: num(e.u, now), sn: str(e.sn, 120), sc: str(e.sc, 20), so: num(e.so, 1), bk: str(e.bk, 40), bn: str(e.bn, 120), bc: str(e.bc, 20), del: +e.del, g: str(e.g, 40), gl: str(e.gl, 200) };
			if (e.ext) o.ext = str(e.ext, 200); if (e.x) o.x = num(e.x, now); out.trash.push(o);
		});
		if (!out.books.length) { var e = N.empty(now); out.books = e.books; if (!out.secs.length) out.secs = e.secs; }
		// orphans go to the first notebook / section
		var bid = {}; out.books.forEach(function (b) { bid[b.id] = 1; });
		out.secs.forEach(function (s) { if (!bid[s.book]) s.book = out.books[0].id; });
		if (!out.secs.length) out.secs.push({ id: N.uid(), book: out.books[0].id, name: "Quick Notes", color: N.COLORS[0], o: 1, c: now, u: now });
		var sid = {}; out.secs.forEach(function (s) { sid[s.id] = 1; });
		out.pages.forEach(function (p) { if (!sid[p.sec]) p.sec = out.secs[0].id; });
		return out;
	};
	function byO(a, b) { return a.o - b.o || a.c - b.c; }
	N.secsOf = function (L, book) { return L.secs.filter(function (s) { return s.book === book; }).sort(byO); };
	N.pagesOf = function (L, sec) { return L.pages.filter(function (p) { return p.sec === sec; }).sort(byO); };
	N.find = function (list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; };
	/* move `id` within the ordered list `items` to position `to` (0-based), renumbering o = 1..n; returns the items changed */
	N.reorder = function (items, id, to, now) {
		var arr = items.slice().sort(byO), from = -1;
		for (var i = 0; i < arr.length; i++) if (arr[i].id === id) from = i;
		if (from < 0) return [];
		var it = arr.splice(from, 1)[0]; to = Math.max(0, Math.min(arr.length, to)); arr.splice(to, 0, it);
		var ch = [];
		arr.forEach(function (x, k) { if (x.o !== k + 1) { x.o = k + 1; x.u = now || Date.now(); ch.push(x); } });
		return ch;
	};
	/* a page and the subpages right under it (lv deeper than it) */
	N.withSubpages = function (pages, id) {
		var out = [], start = -1;
		for (var i = 0; i < pages.length; i++) {
			if (start < 0) { if (pages[i].id === id) { start = i; out.push(pages[i]); } }
			else if (pages[i].lv > pages[start].lv) out.push(pages[i]); else break;
		}
		return out;
	};
	N.nextOrder = function (list) { var m = 0; list.forEach(function (x) { if (x.o > m) m = x.o; }); return m + 1; };
	N.untitled = function (p) { return p && p.title && p.title.trim() ? p.title : "Untitled page"; };

	/* ---------- page ---------- */
	N.emptyPage = function (id, now) { return { id: id, u: now || Date.now(), bg: "none", blocks: [], ink: [] }; };
	N.normPage = function (p, id) {
		p = p && typeof p === "object" ? p : {};
		var out = { id: str(p.id || id, 40), u: num(p.u, 0), bg: /^(none|lines|grid|dots)$/.test(p.bg) ? p.bg : "none", blocks: [], ink: [] };
		(p.blocks || []).forEach(function (b) {
			if (!b || !/^(text|img|video|embed|math)$/.test(b.t)) return;
			var o = { id: str(b.id, 40) || N.uid(), t: b.t, x: num(b.x, 40), y: num(b.y, 80), w: Math.max(20, num(b.w, b.t === "text" ? 600 : 320)) };
			if (b.h != null) o.h = Math.max(10, num(b.h, 200));
			["html", "src", "key", "okey", "ekey", "url", "tex", "name", "type"].forEach(function (k) { if (b[k] != null) o[k] = String(b[k]); });
			if (b.fs) o.fs = num(b.fs, 16);
			if (num(b.r, 0)) o.r = num(b.r, 0);
			out.blocks.push(o);
		});
		(p.ink || []).forEach(function (s) {
			if (!s || !s.p || s.p.length < 3) return;
			var pts = []; for (var i = 0; i + 2 < s.p.length; i += 3) pts.push(num(s.p[i], 0), num(s.p[i + 1], 0), Math.max(0, Math.min(1, num(s.p[i + 2], 0.5))));
			if (pts.length) out.ink.push({ id: str(s.id, 40) || N.uid(), k: s.k === "hl" ? "hl" : "pen", c: str(s.c, 20) || "auto", s: Math.max(0.1, Math.min(800, num(s.s, 2))), p: pts });
		});
		return out;
	};
	N.strokeBox = function (s) {
		var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, p = s.p;
		for (var i = 0; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
		var h = s.s / 2 + 1; return { x: x0 - h, y: y0 - h, w: x1 - x0 + 2 * h, h: y1 - y0 + 2 * h };
	};
	/* the space a box takes on the page; b.r = turned by that many degrees about its middle */
	N.blockBox = function (b, h) {
		var a = (b.r || 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), f = function (v) { return Math.round(v * 1000) / 1000; }, w = b.r ? f(b.w * c + h * s) : b.w, t = b.r ? f(b.w * s + h * c) : h;
		return { x: b.x + (b.w - w) / 2, y: b.y + (h - t) / 2, w: w, h: t };
	};
	/* points [x, y, pressure, ...] turned about (cx, cy); clockwise, as the page's y goes down. Quarter turns are exact */
	/* ---------- writing on pictures in dark mode ---------- */
	/* most of a small copy of a picture (RGBA bytes) is light: black is easier to read on it than white */
	N.isLight = function (d) { var n = 0, l = 0; for (var i = 0; i + 3 < d.length; i += 4) { n++; if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] > 118) l++; } return !n || l * 2 >= n; };
	/* a box turned by a (radians) about cx, cy: its corners q and the upright space it takes */
	N.turnedBox = function (x, y, w, h, a, cx, cy, light) {
		var q = [], c = Math.cos(a), s = Math.sin(a), r = function (v) { return Math.round(v * 100) / 100; };
		[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].forEach(function (p) { var dx = p[0] - cx, dy = p[1] - cy; q.push(r(cx + dx * c - dy * s), r(cy + dx * s + dy * c)); });
		var xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]], x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys);
		return { q: q, x: x0, y: y0, w: r(Math.max.apply(null, xs) - x0), h: r(Math.max.apply(null, ys) - y0), light: !!light };
	};
	/* is the point on a light picture (the last of the list lies on top) */
	N.lightAt = function (pics, x, y) {
		for (var i = pics.length - 1; i >= 0; i--) {
			var p = pics[i], q = p.q, side = 0, inside = true; if (x < p.x || y < p.y || x > p.x + p.w || y > p.y + p.h) continue;
			for (var k = 0; k < 8 && inside; k += 2) { var n = (k + 2) % 8, v = (q[n] - q[k]) * (y - q[k + 1]) - (q[n + 1] - q[k + 1]) * (x - q[k]); if (v && side && v > 0 !== side > 0) inside = false; else if (v) side = v; }
			if (inside) return p.light;
		}
		return false;
	};
	N.turnPts = function (p, cx, cy, deg) {
		var q = ((deg % 360) + 360) % 360, a = q * Math.PI / 180, c = q % 90 ? Math.cos(a) : [1, 0, -1, 0][q / 90], s = q % 90 ? Math.sin(a) : [0, 1, 0, -1][q / 90], out = p.slice();
		for (var i = 0; i < p.length; i += 3) { var x = p[i] - cx, y = p[i + 1] - cy; out[i] = cx + x * c - y * s; out[i + 1] = cy + x * s + y * c; }
		return out;
	};
	/* the angle a drag means: whole degrees in -179..180, held at every 45; step = only multiples of it (Shift) */
	N.turnSnap = function (deg, step) {
		deg = ((deg % 360) + 540) % 360 - 180; step = step || 1; deg = Math.round(deg / step) * step;
		return deg === -180 ? 180 : deg || 0;
	};
	/* the size the page has to be: its content plus room to keep writing */
	N.bounds = function (page, heights) {
		var w = 0, h = 0;
		page.blocks.forEach(function (b) { var r = N.blockBox(b, (heights && heights[b.id]) || b.h || 40); w = Math.max(w, r.x + r.w); h = Math.max(h, r.y + r.h); });
		page.ink.forEach(function (s) { var r = N.strokeBox(s); w = Math.max(w, r.x + r.w); h = Math.max(h, r.y + r.h); });
		return { w: w, h: h };
	};
	function segDist(px, py, ax, ay, bx, by) {
		var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
		t = t < 0 ? 0 : t > 1 ? 1 : t; var x = ax + t * dx - px, y = ay + t * dy - py; return Math.sqrt(x * x + y * y);
	}
	N.strokeDist = function (s, x, y) {
		var p = s.p, best = Infinity;
		if (p.length < 6) return Math.hypot(p[0] - x, p[1] - y);
		for (var i = 0; i + 3 < p.length; i += 3) { var d = segDist(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]); if (d < best) best = d; }
		return best;
	};
	/* ids of strokes the eraser (a circle of radius r at x, y) touches */
	N.eraseHits = function (ink, x, y, r) {
		var out = [];
		ink.forEach(function (s) {
			var b = N.strokeBox(s);
			if (x < b.x - r || x > b.x + b.w + r || y < b.y - r || y > b.y + b.h + r) return;
			if (N.strokeDist(s, x, y) <= r + s.s / 2) out.push(s.id);
		});
		return out;
	};
	N.inPoly = function (poly, x, y) {
		var c = false;
		for (var i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
			var xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
			if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
		}
		return c;
	};
	/* lasso: strokes with at least 60% of their points inside, blocks whose centre is inside */
	N.lassoPick = function (page, poly, heights) {
		var st = [], bl = [];
		page.ink.forEach(function (s) {
			var n = 0, k = 0; for (var i = 0; i < s.p.length; i += 3) { n++; if (N.inPoly(poly, s.p[i], s.p[i + 1])) k++; }
			if (n && k / n >= 0.6) st.push(s.id);
		});
		page.blocks.forEach(function (b) { var h = (heights && heights[b.id]) || b.h || 40; if (N.inPoly(poly, b.x + b.w / 2, b.y + h / 2)) bl.push(b.id); });
		return { ink: st, blocks: bl };
	};
	/* drop points closer than `min` px to the last kept one (keeps the first and last) */
	N.thin = function (p, min) {
		if (p.length <= 6) return p.slice();
		var out = [p[0], p[1], p[2]], lx = p[0], ly = p[1];
		for (var i = 3; i < p.length - 3; i += 3) if (Math.hypot(p[i] - lx, p[i + 1] - ly) >= min) { out.push(p[i], p[i + 1], p[i + 2]); lx = p[i]; ly = p[i + 1]; }
		out.push(p[p.length - 3], p[p.length - 2], p[p.length - 1]);
		return out;
	};
	/* line width for a pressure (0..1); mouse / no pressure = the pen size itself */
	N.widthAt = function (size, pr, usePressure) {
		if (!usePressure || !(pr > 0)) return size;
		return size * (0.35 + 1.15 * Math.min(1, pr));
	};
	N.round = function (p) { return p.map(function (v, i) { return i % 3 === 2 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10; }); };
	N.moveItems = function (page, sel, dx, dy) {
		page.ink.forEach(function (s) { if (sel.ink.indexOf(s.id) >= 0) for (var i = 0; i < s.p.length; i += 3) { s.p[i] += dx; s.p[i + 1] += dy; } });
		page.blocks.forEach(function (b) { if (sel.blocks.indexOf(b.id) >= 0) { b.x += dx; b.y += dy; } });
	};

	/* ---------- text ---------- */
	N.htmlText = function (html) {
		return String(html || "").replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
	};
	N.pageText = function (page) {
		return (page && page.blocks || []).map(function (b) { return b.t === "text" ? N.htmlText(b.html) : b.t === "math" ? b.tex || "" : b.t === "embed" ? b.url || "" : b.name || ""; }).filter(Boolean).join("\n");
	};
	/* table of contents: blocks top to bottom (same row = left first); headings (h1-h3) inside text boxes,
	   and with all=true (or a page with no headings) every other box as a muted line too.
	   [{id, n (heading number inside the box, -1 = the box itself), lv 1-4, t, kind, y}] */
	N.tocItems = function (page, all) {
		var blocks = (page && page.blocks || []).slice().sort(function (a, b) { return Math.abs(a.y - b.y) < 16 ? a.x - b.x : a.y - b.y; });
		function heads(b) {
			var out = [], re = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, m;
			while ((m = re.exec(b.html || ""))) { var t = N.htmlText(m[2]).replace(/\s+/g, " ").trim(); if (t) out.push({ lv: +m[1], t: t }); }
			return out;
		}
		var any = blocks.some(function (b) { return b.t === "text" && heads(b).length; }), items = [];
		if (!any) all = true;
		blocks.forEach(function (b) {
			var hs = b.t === "text" ? heads(b) : [];
			hs.forEach(function (h, i) { items.push({ id: b.id, n: i, lv: h.lv, t: h.t.slice(0, 120), kind: "h", y: b.y }); });
			if (hs.length || !all) return;
			var t = "", kind = b.t;
			if (b.t === "text") t = N.htmlText(b.html).split("\n")[0];
			else if (b.t === "math") t = b.tex || "Equation";
			else if (b.t === "img") t = b.name || "Picture";
			else if (b.t === "video") t = b.name || "Video";
			else if (b.t === "embed") t = b.name || b.url || "Link";
			t = String(t).replace(/\s+/g, " ").trim(); if (!t) return;
			items.push({ id: b.id, n: -1, lv: 4, t: t.length > 70 ? t.slice(0, 68) + "\u2026" : t, kind: kind, y: b.y });
		});
		return items;
	};
	function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	/* every word must be in the title or the text; results: [{id, title, snip, inTitle}] (titles first) */
	N.search = function (L, texts, q) {
		var words = fold(q).split(/\s+/).filter(Boolean);
		if (!words.length) return [];
		var out = [];
		L.pages.forEach(function (p) {
			var t = fold(p.title), body = texts[p.id] || "", fb = fold(body), all = t + "\n" + fb;
			if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return;
			var at = fb.indexOf(words[0]), snip = "";
			if (at >= 0) { var a = Math.max(0, at - 40); snip = (a ? "…" : "") + body.slice(a, at + 80).replace(/\s+/g, " ") + (at + 80 < body.length ? "…" : ""); }
			out.push({ id: p.id, title: N.untitled(p), snip: snip, inTitle: words.some(function (w) { return t.indexOf(w) >= 0; }) });
		});
		out.sort(function (a, b) { return (b.inTitle - a.inTitle) || a.title.localeCompare(b.title); });
		return out;
	};
	N.dateText = function (ms) {
		var d = new Date(ms), M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
		var h = d.getHours(), m = d.getMinutes();
		return { date: M[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(), time: ((h + 11) % 12 + 1) + ":" + (m < 10 ? "0" : "") + m + " " + (h < 12 ? "AM" : "PM") };
	};

	/* ---------- embeds ---------- */
	function tsec(t) {
		if (!t) return 0;
		if (/^\d+$/.test(t)) return +t;
		var m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
	}
	/* a pasted link -> {kind, url, src (iframe address, only for players we trust), start, host} */
	N.embedFor = function (raw) {
		var s = String(raw || "").trim(), u;
		if (!/^https?:\/\//i.test(s)) s = "https://" + s;
		try { u = new URL(s); } catch (e) { return null; }
		if (!/^https?:$/.test(u.protocol)) return null;
		var h = u.hostname.replace(/^(www|m|music)\./, ""), id = "", start = 0, src = "", kind = "link";
		if (h === "youtube.com" || h === "youtube-nocookie.com") {
			var mm = /^\/(?:shorts|live|embed)\/([\w-]{11})/.exec(u.pathname);
			id = mm ? mm[1] : (u.searchParams.get("v") || "");
			start = tsec(u.searchParams.get("t") || u.searchParams.get("start"));
		} else if (h === "youtu.be") { id = u.pathname.slice(1, 12); start = tsec(u.searchParams.get("t")); }
		if (/^[\w-]{11}$/.test(id)) { kind = "youtube"; src = "https://www.youtube-nocookie.com/embed/" + id + "?rel=0" + (start ? "&start=" + start : ""); }
		else if (h === "vimeo.com" || h === "player.vimeo.com") {
			var vm = /\/(?:video\/)?(\d{5,})(?:\/([0-9a-f]{6,}))?/.exec(u.pathname);
			if (vm) { kind = "vimeo"; src = "https://player.vimeo.com/video/" + vm[1] + (vm[2] || u.searchParams.get("h") ? "?h=" + (vm[2] || u.searchParams.get("h")) : ""); }
		} else if (h === "odysee.com") {
			var op = u.pathname.replace(/^\/\$\/embed/, "");
			if (/^\/@[^/]+\/[^/]+/.test(op)) { kind = "odysee"; src = "https://odysee.com/$/embed" + op.split("?")[0]; }
		} else if (h === "rumble.com" && /^\/embed\/[\w-]+/.test(u.pathname)) { kind = "rumble"; src = "https://rumble.com" + u.pathname.match(/^\/embed\/[\w-]+\/?/)[0]; }
		return { kind: kind, url: u.href, src: src, start: start, host: h };
	};

	/* ---------- OneNote import (Microsoft Graph) ---------- */
	/* split a multipart/mixed answer into [{type, headers, body}] */
	N.parseMultipart = function (body, ctype) {
		var m = /boundary="?([^";]+)"?/i.exec(ctype || "");
		if (!m) return [{ type: (ctype || "").split(";")[0], body: body }];
		var parts = String(body).split("--" + m[1]), out = [];
		parts.forEach(function (p) {
			if (!p || /^--\s*$/.test(p) || !p.trim()) return;
			p = p.replace(/^\r?\n/, "");
			var cut = p.search(/\r?\n\r?\n/); if (cut < 0) return;
			var head = p.slice(0, cut), rest = p.slice(cut).replace(/^\r?\n\r?\n/, "").replace(/\r?\n$/, "");
			var ty = /content-type:\s*([^;\r\n]+)/i.exec(head);
			out.push({ type: ty ? ty[1].trim().toLowerCase() : "", headers: head, body: rest });
		});
		return out;
	};
	function attr(tag, name) { var m = new RegExp("\\b" + name + "\\s*=\\s*\"([^\"]*)\"", "i").exec(tag) || new RegExp("\\b" + name + "\\s*=\\s*'([^']*)'", "i").exec(tag); return m ? m[1] : null; }
	/* InkML (OneNote's handwriting) -> strokes in px. Handles !, ' and " value qualifiers (explicit, first and second difference). */
	N.parseInkML = function (xml) {
		xml = String(xml || "");
		var brushes = {}, formats = {}, ctxFmt = {}, out = [];
		var brRe = /<(?:\w+:)?brush\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?brush>/g, b;
		while ((b = brRe.exec(xml))) {
			var bid = attr(b[1], "xml:id"), props = {}, pr, prRe = /<(?:\w+:)?brushProperty\b([^>]*)\/?>/g;
			while ((pr = prRe.exec(b[2]))) props[(attr(pr[1], "name") || "").toLowerCase()] = { v: attr(pr[1], "value"), u: (attr(pr[1], "units") || "").toLowerCase() };
			brushes[bid] = props;
		}
		var fmRe = /<(?:\w+:)?traceFormat\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?traceFormat>/g, f;
		function chans(body) {
			var ch = [], c, cRe = /<(?:\w+:)?channel\b([^>]*)\/?>/g;
			while ((c = cRe.exec(body))) ch.push({ name: (attr(c[1], "name") || "").toUpperCase(), max: +attr(c[1], "max") || 0, units: (attr(c[1], "units") || "").toLowerCase() });
			return ch;
		}
		while ((f = fmRe.exec(xml))) formats[attr(f[1], "xml:id") || "_"] = chans(f[2]);
		var cxRe = /<(?:\w+:)?context\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?context>/g, cx;
		while ((cx = cxRe.exec(xml))) {
			var tf = /<(?:\w+:)?traceFormat\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?traceFormat>/.exec(cx[2]);
			ctxFmt[attr(cx[1], "xml:id")] = tf ? chans(tf[2]) : null;
		}
		var defFmt = formats[Object.keys(formats)[0]] || [{ name: "X", units: "himetric" }, { name: "Y", units: "himetric" }];
		var trRe = /<(?:\w+:)?trace\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?trace>/g, t;
		while ((t = trRe.exec(xml))) {
			var cref = (attr(t[1], "contextRef") || "").replace(/^#/, ""), bref = (attr(t[1], "brushRef") || "").replace(/^#/, "");
			var fmt = (cref && ctxFmt[cref]) || defFmt, n = fmt.length, ix = -1, iy = -1, iff = -1;
			fmt.forEach(function (c, k) { if (c.name === "X") ix = k; else if (c.name === "Y") iy = k; else if (c.name === "F") iff = k; });
			if (ix < 0 || iy < 0) continue;
			var scale = /himetric/.test(fmt[ix].units || "himetric") || !fmt[ix].units ? N.PX_PER_HIMETRIC : /cm/.test(fmt[ix].units) ? 96 / 2.54 : /mm/.test(fmt[ix].units) ? 96 / 25.4 : /in/.test(fmt[ix].units) ? 96 : 1;
			var fmax = iff >= 0 ? (fmt[iff].max || 32767) : 1;
			var mode = [], last = [], d1 = [], pts = [];
			for (var k0 = 0; k0 < n; k0++) { mode[k0] = "!"; last[k0] = 0; d1[k0] = 0; }
			String(t[2]).split(",").forEach(function (pt) {
				var toks = pt.match(/[!'"]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [], vals = [], k = 0, q = null;
				for (var j = 0; j < toks.length && k < n; j++) {
					var tk = toks[j];
					if (tk === "!" || tk === "'" || tk === '"') { q = tk; continue; }
					if (q) { mode[k] = q; q = null; }
					var v = +tk, val;
					if (mode[k] === "'") { d1[k] = v; val = last[k] + v; }
					else if (mode[k] === '"') { d1[k] = d1[k] + v; val = last[k] + d1[k]; }
					else { d1[k] = v - last[k]; val = v; }
					last[k] = val; vals[k] = val; k++;
				}
				if (k > Math.max(ix, iy)) pts.push(vals[ix] * scale, vals[iy] * scale, iff >= 0 && vals[iff] != null ? Math.max(0, Math.min(1, vals[iff] / fmax)) : 0.5);
			});
			if (!pts.length) continue;
			var br = brushes[bref] || {}, w = br.width ? +br.width.v : 0.05, wu = br.width ? br.width.u : "cm";
			var wpx = wu === "himetric" ? w * N.PX_PER_HIMETRIC : wu === "mm" ? w * 96 / 25.4 : wu === "in" ? w * 96 : w * 96 / 2.54;
			var col = br.color && br.color.v ? br.color.v : "#000000", tr = br.transparency ? +br.transparency.v : 0;
			var hl = tr > 0 || (br.tip && /rect/i.test(br.tip.v || ""));
			out.push({ id: N.uid(), k: hl ? "hl" : "pen", c: /^#[0-9a-f]{6}$/i.test(col) ? (/^#000000$/.test(col) ? "auto" : col.toLowerCase()) : "auto", s: Math.max(0.5, Math.min(60, wpx || 2)), p: N.round(pts) });
		}
		return out;
	};
	/* "position:absolute;left:48px;top:120px;width:624px" -> {x, y, w} */
	N.absPos = function (style) {
		var s = String(style || ""), g = function (k) { var m = new RegExp("(?:^|;)\\s*" + k + "\\s*:\\s*(-?[\\d.]+)px", "i").exec(s); return m ? +m[1] : null; };
		return { x: g("left"), y: g("top"), w: g("width"), h: g("height") };
	};

	/* ---------- backup / merge ---------- */
	/* the .mesnotes payload: every page of the library plus the trash's pages (a page purged from the trash is left out) */
	N.backup = function (L, pages) { var want = N.wanted(L), out = {}; Object.keys(pages).forEach(function (k) { if (want[k]) out[k] = pages[k]; }); return { app: "mes-notes", v: 1, saved: Date.now(), lib: L, pages: out }; };
	/* want(id, u) (optional): read only the pages it says yes to (a big notes file is not normalised in full on every look) */
	N.readBackup = function (o, want) {
		if (typeof o === "string") o = JSON.parse(o);
		if (!o || o.app !== "mes-notes") throw new Error("This is not a MES Notes file.");
		var pages = {}, us = {}; Object.keys(o.pages || {}).forEach(function (k) { us[k] = +(o.pages[k] || {}).u || 0; if (!want || want(k, us[k])) pages[k] = N.normPage(o.pages[k], k); });
		return { lib: N.normalize(o.lib), pages: pages, us: us };
	};
	/* library B into library A, in place (the page holds on to A's objects): newest u wins per item, a deletion wins over older edits.
	   A page that goes away without a trash entry (deleted by an older copy of the app) gets one here. -> true when A changed */
	N.mergeInto = function (A, B, now) {
		var ch = false; now = now || Date.now();
		Object.keys(B.tomb || {}).forEach(function (k) { if (!(A.tomb[k] >= B.tomb[k])) { A.tomb[k] = B.tomb[k]; ch = true; } });
		var tr = {}; A.trash.forEach(function (t) { tr[t.id] = t; });
		(B.trash || []).forEach(function (t) {
			var m = tr[t.id];
			if (!m) { m = Object.assign({}, t); tr[t.id] = m; A.trash.push(m); ch = true; }
			else if (t.del > m.del || (t.del === m.del && (t.x || 0) > (m.x || 0))) { Object.keys(m).forEach(function (k) { delete m[k]; }); Object.assign(m, t); ch = true; }
		});
		["pages", "secs", "books"].forEach(function (kind) {   // pages first: a trash entry needs their section's name
			var map = {}, list = A[kind]; list.forEach(function (x) { map[x.id] = x; });
			(B[kind] || []).forEach(function (y) {
				if (A.tomb[y.id] >= y.u) return;
				var x = map[y.id];
				if (!x) { x = Object.assign({}, y); map[y.id] = x; list.push(x); ch = true; }
				else if (y.u > x.u) { Object.keys(x).forEach(function (k) { delete x[k]; }); Object.assign(x, y); ch = true; }
			});
			var gone = list.filter(function (x) { return A.tomb[x.id] >= x.u; });
			if (gone.length) {
				if (kind === "pages") gone.forEach(function (p) { if (!tr[p.id]) { var e = N.trashEntry(A, p, A.tomb[p.id], "d" + A.tomb[p.id], ""); tr[p.id] = e; A.trash.push(e); } });
				A[kind] = list.filter(function (x) { return gone.indexOf(x) < 0; }); ch = true;
			}
		});
		/* a page that is back (undo, restore, edited after the deletion) is not in the trash */
		var live = {}; A.pages.forEach(function (p) { live[p.id] = 1; });
		var n = A.trash.length; A.trash = A.trash.filter(function (t) { return !live[t.id]; }); if (A.trash.length !== n) ch = true;
		var cut = now - 400 * 864e5; Object.keys(A.tomb).forEach(function (k) { if (A.tomb[k] < cut) delete A.tomb[k]; });
		/* never without a notebook or a section; pages of a section that is gone go to the first one */
		var F = N.normalize(A); if (!A.books.length) A.books = F.books; if (!A.secs.length) A.secs = F.secs;
		A.secs.forEach(function (s) { if (!N.find(A.books, s.book)) s.book = A.books[0].id; });
		A.pages.forEach(function (p) { if (!N.find(A.secs, p.sec)) p.sec = A.secs[0].id; });
		return ch;
	};
	/* two libraries -> a new one, with their pages (newer u) */
	N.merge = function (A, B, pa, pb) {
		var L = N.normalize(JSON.parse(JSON.stringify(A))), pages = {}; N.mergeInto(L, N.normalize(B));
		var keep = N.wanted(L);
		[pa || {}, pb || {}].forEach(function (src) { Object.keys(src).forEach(function (k) { if (keep[k] && (!pages[k] || (src[k].u || 0) > (pages[k].u || 0))) pages[k] = src[k]; }); });
		return { lib: L, pages: pages };
	};
	N.wanted = function (L) { var o = {}; L.pages.forEach(function (p) { o[p.id] = 1; }); L.trash.forEach(function (t) { if (!t.x) o[t.id] = 1; }); return o; };
	/* key = the picture shown; okey / ekey = the untouched original and the edits made to it (data-okey / data-ekey inside a text) */
	N.blobKeys = function (pages) {
		var out = {};
		Object.keys(pages).forEach(function (k) {
			(pages[k].blocks || []).forEach(function (b) { [b.key, b.okey, b.ekey].forEach(function (x) { if (x) out[x] = 1; }); var re = /data-[oe]?key="([\w-]+)"/g, m; while ((m = re.exec(b.html || ""))) out[m[1]] = 1; });
		});
		return Object.keys(out);
	};
	function hash(h, s) { for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
	/* a fingerprint of the library: the same whatever order the lists are in (two browsers keep them in different orders) */
	N.sig = function (L) {
		var a = []; ["books", "secs", "pages"].forEach(function (k) { L[k].forEach(function (x) { a.push(x.id + ":" + x.u); }); });
		L.trash.forEach(function (t) { a.push("t" + t.id + ":" + t.del + ":" + (t.x || 0)); }); Object.keys(L.tomb).forEach(function (k) { a.push("d" + k + ":" + L.tomb[k]); });
		a.sort(); var s = a.join("|"); return a.length + ":" + hash(2166136261, s) + ":" + hash(5381, s);
	};

	/* ---------- two copies of one page (two tabs, two browsers) ---------- */
	N.cleanHtml = function (h) { return String(h || "").replace(/\u200B/g, "").replace(/<img\b[^>]*>/gi, function (t) { return /\bdata-key=/.test(t) ? t.replace(/\ssrc="blob:[^"]*"/, "") : t; })
		/* an equation: only its LaTeX is kept, not the drawing */
		.replace(/<span\b[^>]*\bdata-tex="([^"]*)"[^>]*>[\s\S]*?<\/span>/gi, function (m, t) { return '<span class="nt-eq" contenteditable="false" data-tex="' + t + '">' + t.replace(/&quot;/g, '"') + "</span>"; }); };
	N.itemSig = function (o) {
		if (o.p) { var h = hash(2166136261, o.k + o.c + o.s), p = o.p; for (var i = 0; i < p.length; i++) h = Math.imul(h ^ Math.round(p[i] * 100), 16777619); return "s" + p.length + ":" + (h >>> 0); }
		var k = Object.keys(o).filter(function (x) { return x[0] !== "_"; }).sort(), t = k.map(function (x) { return x + "=" + o[x]; }).join("\u0001"); return "b" + t.length + ":" + hash(2166136261, t) + ":" + hash(5381, t);
	};
	N.pageSigs = function (page) { var m = {}; page.blocks.concat(page.ink).forEach(function (o) { m[o.id] = N.itemSig(o); }); return { bg: page.bg, m: m }; };
	/* base = pageSigs of the copy both started from; -> {blocks, ink, bg, took: ids that now show the other copy's version (or came from
	   it), gone: ids the other copy removed, mine: true when the result still differs from theirs}. Changed on both sides = the newer page
	   (always mine with keepMine). */
	N.mergePage = function (base, mine, theirs, keepMine) {
		var took = [], gone = [], differ = false, newer = keepMine || !(theirs.u > mine.u);
		function lists(a, b) {
			var bm = {}, am = {}, out = []; b.forEach(function (o) { bm[o.id] = o; });
			a.forEach(function (o) {
				am[o.id] = 1; var t = bm[o.id], s = N.itemSig(o), b0 = base.m[o.id];
				if (!t) { if (b0 && b0 === s) gone.push(o.id); else { out.push(o); differ = true; } return; }
				var ts = N.itemSig(t);
				if (ts === s) { out.push(o); return; }
				if (s === b0 || (ts !== b0 && !newer)) { out.push(t); took.push(t.id); } else { out.push(o); differ = true; }
			});
			b.forEach(function (o) { if (am[o.id]) return; var b0 = base.m[o.id]; if (b0 && b0 === N.itemSig(o)) { differ = true; return; } out.push(o); took.push(o.id); });
			return out;
		}
		var bl = lists(mine.blocks, theirs.blocks), ink = lists(mine.ink, theirs.ink), bg = mine.bg;
		if (mine.bg !== theirs.bg) { if (mine.bg === base.bg) bg = theirs.bg; else differ = true; }
		return { blocks: bl, ink: ink, bg: bg, took: took, gone: gone, mine: differ };
	};

	/* ---------- trash (30 days) ---------- */
	N.TRASH_DAYS = 30;
	/* an entry = the page's own meta + the names it needs to go back where it was: sn / sc / so section name, colour, order; bk / bn / bc
	   notebook; del = when, g = deleted together, gl = what was deleted ("Section "Limits""), x = removed for good (kept as a stub so another
	   computer's copy does not bring it back) */
	N.trashEntry = function (L, p, del, g, gl) {
		var s = N.find(L.secs, p.sec) || {}, b = N.find(L.books, s.book) || {}, e = Object.assign({}, p, { sn: s.name || "", sc: s.color || "", so: s.o || 1, bk: s.book || "", bn: b.name || "", bc: b.color || "", del: del, g: g, gl: gl || "" });
		return e;
	};
	/* delete pages (metas) from the library: into the trash */
	N.trashPages = function (L, metas, label, now) {
		var g = "g" + now + N.uid(4), ids = {}, es = metas.map(function (p) { ids[p.id] = 1; L.tomb[p.id] = now; return N.trashEntry(L, p, now, g, label); });
		L.trash = L.trash.filter(function (t) { return !ids[t.id]; }).concat(es);
		L.pages = L.pages.filter(function (p) { return !ids[p.id]; });
		return g;
	};
	/* put pages back; their section / notebook is made again when it is gone. -> the metas */
	N.trashRestore = function (L, ids, now) {
		var out = [];
		L.trash.filter(function (t) { return ids.indexOf(t.id) >= 0 && !t.x; }).sort(byO).forEach(function (t) {
			var b = N.find(L.books, t.bk);
			if (!N.find(L.secs, t.sec)) {
				if (!b) { b = { id: t.bk || N.uid(), name: t.bn || "Notebook", color: t.bc || N.COLORS[2], c: now, u: now }; L.books.push(b); delete L.tomb[b.id]; }
				L.secs.push({ id: t.sec || N.uid(), book: b.id, name: t.sn || "Restored pages", color: t.sc || N.COLORS[0], o: t.so || 1, c: now, u: now }); delete L.tomb[t.sec];
			}
			var p = { id: t.id, sec: t.sec, title: t.title, lv: t.lv, o: t.o, c: t.c, u: now }; if (t.ext) p.ext = t.ext;
			delete L.tomb[t.id]; L.pages.push(p); out.push(p);
		});
		L.trash = L.trash.filter(function (t) { return !out.some(function (p) { return p.id === t.id; }); });
		return out;
	};
	/* for good: the ids given, or (ids null) everything older than 30 days. -> the ids whose content can go */
	N.trashPurge = function (L, ids, now) {
		var out = [], cut = now - N.TRASH_DAYS * 864e5;
		L.trash.forEach(function (t) { if (!t.x && (ids ? ids.indexOf(t.id) >= 0 : t.del < cut)) { t.x = now; t.title = ""; out.push(t.id); } });
		L.trash = L.trash.filter(function (t) { return !(t.x && t.del < cut - 5 * 864e5); });
		return out;
	};
	N.trashList = function (L) { return L.trash.filter(function (t) { return !t.x; }).sort(function (a, b) { return b.del - a.del || byO(a, b); }); };
	N.daysLeft = function (del, now) { return Math.max(0, Math.ceil((del + N.TRASH_DAYS * 864e5 - now) / 864e5)); };

	/* ---------- page versions ---------- */
	/* how long versions stay: every one of the last day, then one an hour (a week), one a day (90 days), one a week; at most max. The newest
	   of each slot is kept; starred ones always. list = [{k, t, star}] of ONE page -> the keys to drop */
	N.thinVersions = function (list, now, max) {
		var a = list.slice().sort(function (x, y) { return y.t - x.t; }), slot = {}, kept = 0, drop = [];
		a.forEach(function (v) {
			if (v.star) return; var age = now - v.t, w = age < 864e5 ? "" : age < 7 * 864e5 ? "h" + Math.floor(v.t / 36e5) : age < 90 * 864e5 ? "d" + Math.floor(v.t / 864e5) : "w" + Math.floor(v.t / (7 * 864e5));
			if ((w && slot[w]) || kept >= (max || 60)) { drop.push(v.k); return; } if (w) slot[w] = 1; kept++;
		});
		return drop;
	};
	N.pageSize = function (p) { var n = 0; p.blocks.forEach(function (b) { n += b.t === "text" ? N.htmlText(b.html).length : 60; }); return { ink: p.ink.length, text: n }; };
	/* a lot was removed in one go: keep what was there, whatever the clock says */
	N.bigLoss = function (a, b) { var x = N.pageSize(a), y = N.pageSize(b); return (x.ink >= 15 && y.ink < x.ink * 0.75) || (x.text >= 200 && y.text < x.text * 0.75); };
	N.VER_EVERY = 10 * 6e4;

	/* ---------- handwriting that moves with the text ---------- */
	/* The text box `id` grew by d (px, < 0 = shrank) at the line whose edge is thr. Ink is taken in groups (strokes that touch or nearly touch
	   vertically, and the pictures they are written on, stay together): a group whose middle is below thr moves by d. When text went away
	   (d < 0), thr is where the removed part ended and from is where it began: what sat inside it closes up to `from`. Ink over another
	   text box belongs to that box. Text boxes right under this one move too, with their own ink.
	   h = {blockId: height before}; -> {ink: {id: dy}, blocks: {id: dy}} */
	N.followMoves = function (page, h, id, thr, from, d) {
		var out = { ink: {}, blocks: {}, n: 0 }, me = N.find(page.blocks, id); if (!me || !d) return out;
		var texts = page.blocks.filter(function (b) { return b.t === "text" && b.id !== id; }), hh = function (b) { return h[b.id] || b.h || 40; }, bot = me.y + hh(me), carried = {};
		texts.forEach(function (b) { if (b.y >= bot - 4 && b.x < me.x + me.w && b.x + b.w > me.x) { carried[b.id] = 1; out.blocks[b.id] = d; out.n++; } });
		function owner(x, y) { for (var i = 0; i < texts.length; i++) { var b = texts[i]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + hh(b)) return b.id; } return ""; }
		var items = [];
		page.ink.forEach(function (s) { var r = N.strokeBox(s); items.push({ k: "ink", id: s.id, a: r.y, b: r.y + r.h, o: owner(r.x + r.w / 2, r.y + r.h / 2) }); });
		page.blocks.forEach(function (b) { if (b.t !== "text") items.push({ k: "blocks", id: b.id, a: b.y, b: b.y + hh(b), o: owner(b.x + b.w / 2, b.y + hh(b) / 2) }); });
		items.forEach(function (it) { if (carried[it.o]) { out[it.k][it.id] = d; out.n++; } });
		items = items.filter(function (it) { return !it.o; }).sort(function (x, y) { return x.a - y.a; });
		var groups = [], g = null;
		items.forEach(function (it) { if (!g || it.a > g.b + 6) { g = { a: it.a, b: it.b, l: [] }; groups.push(g); } g.l.push(it); g.b = Math.max(g.b, it.b); });
		groups.forEach(function (q) {
			var mid = (q.a + q.b) / 2, dy = 0;
			if (mid >= thr) dy = d; else if (d < 0 && mid > from) dy = Math.min(0, Math.max(d, from - q.a));
			if (dy) q.l.forEach(function (it) { out[it.k][it.id] = dy; out.n++; });
		});
		return out;
	};

	/* Type maths, then "=" and a space (or Enter): like OneNote, the sum before the "=" is worked out.
	 * line = the text of the line up to the caret (it must end with "=", spaces allowed before it);
	 * evaluate = a safe expression evaluator (the MES Calculator's MC.evaluate, radians like OneNote); fmt formats the number.
	 * Returns {expr, value, text} or null when there is nothing to work out. */
	N.CALC_MAX = 200;
	N.autoCalc = function (line, evaluate, fmt) {
		if (typeof line !== "string" || typeof evaluate !== "function") return null;
		line = line.replace(/\u00a0/g, " ");
		var m = /^([\s\S]*?)\s*=\s*$/.exec(line);
		if (!m) return null;
		var s = m[1];
		if (!s || /[=<>≠≤≥]$/.test(s) || /!=\s*$/.test(line)) return null;   // ==, <=, >=, != are not sums (but "5! =" is)
		if (s.length > N.CALC_MAX) s = s.slice(s.length - N.CALC_MAX);
		for (var i = 0; i < s.length; i++) {
			if (i > 0 && !/[\s:;=?"“”'‘’]/.test(s[i - 1])) continue;    // a sum starts at the line start or after a space / colon / "="
			var ex = s.slice(i).trim();
			if (!ex || !/^[-+(\d.√π]|^[a-z]/i.test(ex)) continue;
			// a sum needs an operator or a function call; a bare number or word is not worked out ("Year 2026 =", "x =")
			if (!/[\d)πe.]\s*[-+*/^×÷·%!]|[-+*/^×÷·]\s*[\d(.a-zπ√]|[a-z]\s*\(|√|^-\s*[\d(]/i.test(ex)) continue;
			if (/[=<>]/.test(ex)) continue;
			var v;
			try { v = evaluate(ex, { deg: false }); } catch (e) { continue; }
			if (typeof v === "bigint") v = Number(v);
			if (typeof v !== "number" || !isFinite(v)) return null;
			var txt = fmt ? fmt(v) : String(+v.toPrecision(12));
			return { expr: ex, value: v, text: txt };
		}
		return null;
	};
	/* what to put after the "=": "4*5=" -> "20", "4*5 =" -> " 20" (copies the space before the "=") */
	N.calcInsert = function (line, text) {
		line = line.replace(/\u00a0/g, " ");
		var m = /(\s?)=\s*$/.exec(line), spaced = !!(m && m[1]), after = /=\s+$/.test(line);
		return (spaced && !after ? " " : "") + text;
	};

	root.MESNotes = N;
	/* how strongly a laser line still glows ms after it was drawn, when it stays for total ms: full, then fading out at the end */
	N.laserAlpha = function (ms, total) { var f = Math.min(700, total * 0.5); return ms >= total ? 0 : ms <= total - f ? 1 : (total - ms) / f; };
	/* names of keys. mode "" = as written, "mac" = Mac keyboard, "pc" = a PC (Windows) keyboard plugged into a Mac: its Windows key is Cmd.
	   keyText: words of the page, where "Ctrl" stands for the main key (Cmd on a Mac). keyName: a key someone pressed, where Ctrl is Ctrl. */
	N.keyText = function (s, mode) {
		if (!mode) return s;
		return String(s).replace(/\bCtrl\b/g, mode === "pc" ? "Windows" : "Cmd").replace(/\bAlt\b/g, mode === "pc" ? "Alt" : "Option");
	};
	N.keyName = function (k, mode) {
		k = String(k || ""); if (!mode) return k;
		if (mode === "mac") return k.replace(/^((?:Ctrl\+)?)Alt\+/, "$1Option+");
		return /(^|\+)Cmd\+/.test(k) ? "Windows+" + k.replace(/(^|\+)Cmd\+/, "$1") : k;
	};
	if (typeof module === "object" && module.exports) module.exports = N;
})(typeof window !== "undefined" ? window : globalThis);
