/* MES Notes: pure helpers (window.MESNotes; node: require('./tool_apps_src/notes/lib.js'); tests tool_apps_src/notes-tests.js).
 * Library  = {v, books:[{id,name,color,c,u}], secs:[{id,book,name,color,o,c,u}], pages:[{id,sec,title,lv,o,c,u}], tomb:{id:ms}}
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
		return { v: 1, books: [b], secs: [s], pages: [], tomb: {} };
	};
	N.normalize = function (L) {
		if (!L || typeof L !== "object") return N.empty();
		var out = { v: 1, books: [], secs: [], pages: [], tomb: {} }, now = Date.now(), seen = {};
		(L.books || []).forEach(function (b) { if (b && b.id && !seen[b.id]) { seen[b.id] = 1; out.books.push({ id: str(b.id, 40), name: str(b.name, 120) || "Notebook", color: str(b.color, 20) || N.COLORS[2], c: num(b.c, now), u: num(b.u, now) }); } });
		(L.secs || []).forEach(function (s, i) { if (s && s.id && !seen[s.id]) { seen[s.id] = 1; var so = { id: str(s.id, 40), book: str(s.book, 40), name: str(s.name, 120) || "Section", color: str(s.color, 20) || N.COLORS[0], o: num(s.o, i + 1), c: num(s.c, now), u: num(s.u, now) }; if (s.tpl) so.tpl = str(s.tpl, 40); out.secs.push(so); } });
		(L.pages || []).forEach(function (p, i) { if (p && p.id && !seen[p.id]) { seen[p.id] = 1; var po = { id: str(p.id, 40), sec: str(p.sec, 40), title: str(p.title, 300), lv: Math.max(0, Math.min(2, num(p.lv, 0) | 0)), o: num(p.o, i + 1), c: num(p.c, now), u: num(p.u, now) }; if (p.ext) po.ext = str(p.ext, 200); out.pages.push(po); } });
		var t = L.tomb || {}; Object.keys(t).forEach(function (k) { if (isFinite(+t[k])) out.tomb[k] = +t[k]; });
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
			["html", "src", "key", "url", "tex", "name", "type"].forEach(function (k) { if (b[k] != null) o[k] = String(b[k]); });
			if (b.fs) o.fs = num(b.fs, 16);
			out.blocks.push(o);
		});
		(p.ink || []).forEach(function (s) {
			if (!s || !s.p || s.p.length < 3) return;
			var pts = []; for (var i = 0; i + 2 < s.p.length; i += 3) pts.push(num(s.p[i], 0), num(s.p[i + 1], 0), Math.max(0, Math.min(1, num(s.p[i + 2], 0.5))));
			if (pts.length) out.ink.push({ id: str(s.id, 40) || N.uid(), k: s.k === "hl" ? "hl" : "pen", c: str(s.c, 20) || "auto", s: Math.max(0.3, Math.min(80, num(s.s, 2))), p: pts });
		});
		return out;
	};
	N.strokeBox = function (s) {
		var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, p = s.p;
		for (var i = 0; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
		var h = s.s / 2 + 1; return { x: x0 - h, y: y0 - h, w: x1 - x0 + 2 * h, h: y1 - y0 + 2 * h };
	};
	/* the size the page has to be: its content plus room to keep writing */
	N.bounds = function (page, heights) {
		var w = 0, h = 0;
		page.blocks.forEach(function (b) { var bh = (heights && heights[b.id]) || b.h || 40; w = Math.max(w, b.x + b.w); h = Math.max(h, b.y + bh); });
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
	/* the whole library as one JSON object (pictures / videos go next to it in the zip as blobs/<key>) */
	N.backup = function (L, pages) { return { app: "mes-notes", v: 1, saved: Date.now(), lib: L, pages: pages }; };
	N.readBackup = function (o) {
		if (typeof o === "string") o = JSON.parse(o);
		if (!o || o.app !== "mes-notes") throw new Error("This is not a MES Notes file.");
		var pages = {}; Object.keys(o.pages || {}).forEach(function (k) { pages[k] = N.normPage(o.pages[k], k); });
		return { lib: N.normalize(o.lib), pages: pages };
	};
	/* two libraries -> one: newest u wins per item, deletions (tomb) win over older edits; pages likewise (newer u). */
	N.merge = function (A, B, pa, pb) {
		var tomb = {}; [A.tomb, B.tomb].forEach(function (t) { Object.keys(t || {}).forEach(function (k) { tomb[k] = Math.max(tomb[k] || 0, t[k]); }); });
		function m(la, lb) {
			var map = {};
			la.concat(lb).forEach(function (x) { var y = map[x.id]; if (!y || x.u > y.u) map[x.id] = x; });
			return Object.keys(map).map(function (k) { return map[k]; }).filter(function (x) { return !(tomb[x.id] >= x.u); });
		}
		var L = N.normalize({ v: 1, books: m(A.books, B.books), secs: m(A.secs, B.secs), pages: m(A.pages, B.pages), tomb: tomb });
		var pages = {}, keep = {}; L.pages.forEach(function (p) { keep[p.id] = 1; });
		[pa || {}, pb || {}].forEach(function (src) { Object.keys(src).forEach(function (k) { if (keep[k] && (!pages[k] || (src[k].u || 0) > (pages[k].u || 0))) pages[k] = src[k]; }); });
		// tombstones older than 400 days are forgotten
		var cut = Date.now() - 400 * 864e5; Object.keys(L.tomb).forEach(function (k) { if (L.tomb[k] < cut) delete L.tomb[k]; });
		return { lib: L, pages: pages };
	};
	N.blobKeys = function (pages) {
		var out = {};
		Object.keys(pages).forEach(function (k) {
			(pages[k].blocks || []).forEach(function (b) { if (b.key) out[b.key] = 1; var re = /data-key="([\w-]+)"/g, m; while ((m = re.exec(b.html || ""))) out[m[1]] = 1; });
		});
		return Object.keys(out);
	};
	N.sig = function (L) { var s = 0; L.books.concat(L.secs, L.pages).forEach(function (x) { s = (s * 31 + x.u + x.id.length) % 1e15; }); return s + ":" + L.pages.length + ":" + Object.keys(L.tomb).length; };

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
	if (typeof module === "object" && module.exports) module.exports = N;
})(typeof window !== "undefined" ? window : globalThis);
