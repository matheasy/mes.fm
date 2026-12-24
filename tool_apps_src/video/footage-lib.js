/* MES Video Editor, "Old footage": the parts without a page (tests: node tool_apps_src/video-footage-tests.js).
 * Searching the Internet Archive (query, rights, length, which file to use) and cutting a part out of an MP4 while it streams in:
 * archive.org/cors/<id>/<file> answers other sites but only with the whole file from its first byte, so cutPart() reads the file's index
 * (it sits at the front), drops everything before the chosen part and stops the download right after it. No proxy, nothing re-encoded. */
(function (root) {
	"use strict";
	var F = {};
	F.HOST = "https://archive.org";
	F.PER = 24;

	/* ---------- choices ---------- */
	F.TOPICS = [["", "Most watched"], ["atomic bomb", "Atomic tests"], ["apollo moon", "Moon & Apollo"], ["civil defense", "Civil defense"], ["factory", "Factories"], ["steel", "Steel"], ["electricity", "Electricity"], ["science", "Science"], ["airplane", "Airplanes"], ["train railroad", "Trains"], ["new york city", "New York"], ["hurricane", "Storms"], ["fire", "Fire"], ["world war", "World war"], ["television", "Television"], ["school", "School"], ["kitchen", "Kitchens"], ["farm", "Farms"], ["automobile", "Cars"], ["advertising", "Adverts"]];
	// offered while typing
	F.SUGGEST = ["atomic bomb", "radiation", "civil defense", "nuclear power", "rocket launch", "apollo moon", "space", "satellite", "astronaut", "airplane", "helicopter", "airport", "train railroad", "ship", "submarine", "automobile", "highway", "traffic", "bridge", "dam", "skyscraper", "construction", "demolition", "steel", "factory", "coal mine", "oil", "electricity", "telephone", "radio", "television", "computer", "science", "laboratory", "microscope", "chemistry", "physics", "mathematics", "school", "teenagers", "family", "kitchen", "housewife", "supermarket", "money", "bank", "election", "president", "propaganda", "communism", "cold war", "world war", "pearl harbor", "hiroshima", "army training", "police", "crime", "fire", "firefighters", "hurricane", "tornado", "flood", "earthquake", "volcano", "weather", "ocean", "farm", "forest", "animals", "health", "hospital", "vaccine", "smoking", "safety", "advertising", "cartoon", "dance", "sports", "new york city", "san francisco", "chicago", "japan", "germany", "russia", "vietnam"];
	F.YEARS = [["", "Old (before 1980)"], ["any", "Any time"], ["-1929", "Before 1930"], ["1930-1939", "1930s"], ["1940-1949", "1940s"], ["1950-1959", "1950s"], ["1960-1969", "1960s"], ["1970-1979", "1970s"], ["1980-", "1980 and later"]];
	F.LENS = [["", "Any length"], ["0-120", "Under 2 min"], ["120-600", "2 to 10 min"], ["600-1800", "10 to 30 min"], ["1800-", "Over 30 min"]];
	F.COLORS = [["", "Colour or not"], ["color", "Colour"], ["bw", "Black and white"]];
	F.COLLS = [["", "All collections"], ["prelinger", "Prelinger Archives"], ["gov", "US government films"], ["nara", "US National Archives"], ["news", "Universal newsreels"], ["nasa", "NASA"]];
	// house hearings and C-SPAN sit in the government collection: hours of meetings, not old film
	var GOV = "collection:(FedFlix OR usgovfilms) AND NOT identifier:(gov.house* OR org.c-span*)", NARA = '(identifier:gov.archives* OR creator:"National Archives and Records Administration")';
	var COLLQ = { prelinger: "collection:prelinger", gov: GOV, nara: "collection:(FedFlix OR usgovfilms) AND " + NARA, news: "collection:universal_newsreels", nasa: "collection:nasa",
		"": "collection:(prelinger OR FedFlix OR usgovfilms OR universal_newsreels OR nasa) AND NOT identifier:(gov.house* OR org.c-span*)" };
	// licences that let anyone use the film in any video, also one with ads: public domain, CC0, CC BY, CC BY-SA
	var FREEQ = '(licenseurl:(*publicdomain* OR *licenses\\/by\\/* OR *licenses\\/by-sa\\/*) OR rights:"public domain")';

	/* ---------- the query ---------- */
	// the words of a search: "quoted phrases" stay together, everything the search engine would read as a command is taken out
	F.words = function (q) {
		var out = [], s = String(q || "").slice(0, 200).replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
		s = s.replace(/"([^"]*)"/g, function (_, p) { p = clean(p); if (p) out.push(p.indexOf(" ") >= 0 ? '"' + p + '"' : p); return " "; });
		clean(s).split(" ").forEach(function (w) { if (w) out.push(/-/.test(w) ? '"' + w + '"' : w); });
		return out.slice(0, 8);
		function clean(x) { return x.replace(/[^\p{L}\p{N}\s'-]+/gu, " ").replace(/(^|\s)['-]+|['-]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim().toLowerCase(); }
	};
	// o = {q, years, color, coll, all (also without a clear licence)} -> the search text
	F.query = function (o) {
		o = o || {};
		var p = ["mediatype:movies", COLLQ[o.coll] || COLLQ[""]];
		// every word in the title, the topics or the description; the reviews people wrote are not searched (they matched everything)
		F.words(o.q).forEach(function (w) { p.push("(title:" + w + " OR subject:" + w + " OR description:" + w + ")"); });
		var y = /^(\d*)-(\d*)$/.exec(o.years || ""); if (y && (y[1] || y[2])) p.push("year:[" + (y[1] || "1880") + " TO " + (y[2] || "2030") + "]"); else if (o.years !== "any") p.push("NOT year:[1980 TO 2030]");   // films without a year stay in: many old ones have none
		if (o.color === "color") p.push("color:(color OR colour OR C)"); else if (o.color === "bw") p.push('color:("B&W" OR bw OR "black and white")');
		if (!o.all) p.push(FREEQ);
		return p.join(" AND ");
	};
	F.searchUrl = function (o) {
		var u = ["q=" + encodeURIComponent(F.query(o))];
		["identifier", "title", "creator", "year", "date", "runtime", "color", "licenseurl", "rights", "collection"].forEach(function (f) { u.push("fl%5B%5D=" + f); });
		u.push("sort%5B%5D=" + encodeURIComponent("downloads desc"));   // most watched first: the archive's own order put news items with one passing word on top
		u.push("rows=" + F.PER, "page=" + (o.page || 1), "output=json");
		return F.HOST + "/advancedsearch.php?" + u.join("&");
	};

	/* ---------- reading a record ---------- */
	function one(v) { return v == null ? "" : String(Array.isArray(v) ? v[0] : v); }
	function many(v) { return (v == null ? [] : Array.isArray(v) ? v : [v]).map(String); }
	F.plain = function (h) { return String(h || "").replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/g, " ").replace(/&quot;|&#34;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); };
	// "9:15", "0:09:56", "1h 21' 03\"", "28' 02\"", "ca. 12 min", "45 seconds" -> seconds (0 = not known)
	F.seconds = function (s) {
		s = one(s).trim(); var m;
		if (!s) return 0;
		if ((m = /(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(s))) return m[3] != null ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
		var h = /(\d+)\s*h/i.exec(s), mi = /(\d+(?:\.\d+)?)\s*(?:'(?!')|′|m(?!s))/i.exec(s), se = /(\d+(?:\.\d+)?)\s*(?:"|″|''|s)/i.exec(s);
		var t = (h ? +h[1] * 3600 : 0) + (mi ? +mi[1] * 60 : 0) + (se ? +se[1] : 0);
		return t || (/^\d+(\.\d+)?$/.test(s) ? +s : 0);
	};
	F.year = function (d) { var m = /\b(1[89]\d\d|20\d\d)\b/.exec(one(d.year) || one(d.date)); return m ? +m[1] : 0; };
	F.colour = function (c) { c = one(c); var bw = /b\s*(&|\/|and)?\s*w|black/i.test(c), co = /colou?r|\bc\b/i.test(c); return bw && co ? "Colour and B&W" : bw ? "B&W" : co ? "Colour" : ""; };
	F.clock = function (s, tenths) { s = Math.max(0, s || 0); var t = tenths ? Math.round(s * 10) / 10 : Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60, xs = tenths ? x.toFixed(1) : String(x); if (x < 10) xs = "0" + xs; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + xs; };
	// what someone types in a time box -> seconds, or null
	F.parseClock = function (s) { var p = String(s).trim().replace(",", ".").split(":"); if (!p.length || p.length > 3 || p.some(function (x) { return !/^\d+(\.\d+)?$/.test(x); })) return null; return p.reduce(function (a, x) { return a * 60 + +x; }, 0); };

	// rights, only from the film's own record -> {ok, id, name, credit (must be given), says (the record's words), url}
	F.rights = function (d) {
		var url = one(d.licenseurl).trim(), txt = F.plain(many(d.rights).join(" ")), r = { ok: false, id: "none", name: "No licence stated", credit: false, says: txt, url: /^https?:\/\//.test(url) ? url : "" }, m;
		function set(id, name, ok, credit) { r.id = id; r.name = name; r.ok = ok; r.credit = !!credit; return r; }
		// a sentence that claims or limits rights beats a licence button someone pressed while uploading
		var held = /\(c\)|©|copyright(ed)? (by|held|owned)|all rights reserved|rights owned|permission|non-?commercial|not (in the |in )?public domain|may (still )?be|unknown|undetermined/i.test(txt);
		if (/creativecommons\.org\/(publicdomain\/zero|licenses\/publicdomain\/zero)/i.test(url)) return held ? set("held", "Check the rights", false) : set("cc0", "CC0", true);
		if (/creativecommons\.org\/(licenses\/publicdomain|publicdomain\/mark|licenses\/mark)/i.test(url)) return held ? set("held", "Check the rights", false) : set("pd", "Public domain", true);
		if ((m = /creativecommons\.org\/licenses\/(by(?:-(?:nc|nd|sa))*)\/(\d\.\d)?/i.exec(url))) {
			var k = m[1].toLowerCase(), free = k === "by" || k === "by-sa";
			return set(k, "CC " + k.toUpperCase() + (m[2] ? " " + m[2] : ""), free && !held, free);
		}
		if (held) return set("held", "Check the rights", false);
		if (/\bpublic domain\b/i.test(txt)) return set("pd", "Public domain", true);
		return r;
	};
	F.rightsText = function (r) {
		if (r.ok && r.credit) return "Free to use in any video, also one with ads, if you give credit (the line below)" + (r.id === "by-sa" ? ". Share-alike: a video that uses it should carry the same licence." : ".");
		if (r.ok) return "Its record says it is free to use in any video, also one with ads. No credit is required; naming the source is good manners.";
		if (/^by-/.test(r.id)) return "This licence does not allow every use (" + (/nc/.test(r.id) ? "no commercial use, so not in a video with ads" : "") + (/nc/.test(r.id) && /nd/.test(r.id) ? "; " : "") + (/nd/.test(r.id) ? "no changed versions, so no cutting" : "") + ").";
		if (r.id === "held") return "Its record names an owner or a limit. Ask the owner, or pick another film.";
		return "Its record does not say it is free to use. Find out who owns it before you publish a video with it.";
	};
	var CNAME = [["prelinger", "Prelinger Archives"], ["universal_newsreels", "Universal Newsreels"], ["nasa", "NASA"], ["fedflix", "FedFlix"], ["usgovfilms", "US government films"]];
	F.collection = function (d) {
		var id = one(d.identifier), cr = many(d.creator).join(" "), cs = many(d.collection).map(function (x) { return x.toLowerCase(); });
		if (/^gov\.archives/i.test(id) || /National Archives and Records Administration/i.test(cr)) return "US National Archives";
		for (var i = 0; i < CNAME.length; i++) if (cs.indexOf(CNAME[i][0]) >= 0) return CNAME[i][1];
		return "Internet Archive";
	};
	// a search result or a full record -> what the list shows; null when it has no usable name
	F.item = function (d) {
		var id = one(d && d.identifier); if (!/^[A-Za-z0-9._-]{1,150}$/.test(id)) return null;
		var it = { id: id, title: F.plain(one(d.title)).slice(0, 160) || id, by: F.plain(many(d.creator).join(", ")).slice(0, 120), year: F.year(d), dur: F.seconds(d.runtime), color: F.colour(d.color), coll: F.collection(d), rights: F.rights(d), page: F.HOST + "/details/" + id, thumb: F.HOST + "/services/img/" + id };
		it.credit = F.credit(it); return it;
	};
	F.credit = function (it) {
		var r = it.rights, by = it.by && it.by.toLowerCase() !== "unknown" && it.by.toLowerCase().indexOf(it.coll.toLowerCase().replace(/^us /, "")) < 0 ? it.by.replace(/\.$/, "") : "";
		return "“" + it.title + "”" + (it.year ? " (" + it.year + ")" : "") + (by ? ", " + by : "") + ". " + (r.ok ? r.name + (r.credit && r.url ? " (" + r.url + ")" : "") : "Rights not confirmed") + ". " + (it.coll === "Internet Archive" ? "" : it.coll + ", ") + "Internet Archive: " + it.page;
	};
	// films with all the words in the title go first, otherwise the order stays
	F.rank = function (its, q) {
		var ws = F.words(q).map(function (w) { return w.replace(/"/g, ""); }); if (!ws.length) return its;
		function hit(it) { var t = " " + it.title.toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu, " "); return ws.every(function (w) { return t.indexOf(" " + w) >= 0; }) ? 0 : 1; }
		return its.map(function (it, i) { return [hit(it), i, it]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
	};
	F.lenOk = function (sec, want) { var m = /^(\d*)-(\d*)$/.exec(want || ""); return !m || (sec > 0 && sec >= +(m[1] || 0) && sec < +(m[2] || Infinity)); };

	/* ---------- which file ---------- */
	// the record's file list -> films [{name, dur, files: [{name, size, w, h, dur, small}]}], best copy first; one record can hold many films
	F.films = function (files) {
		var by = {}, order = [];
		(files || []).forEach(function (f) {
			var n = String(f.name || ""), fmt = String(f.format || "");
			if (!/\.(mp4|m4v)$/i.test(n) || f.private === "true" || f.private === true) return;
			if (/HiRes/i.test(fmt) || (/^MPEG4$/i.test(fmt) && +f.mtime > 0 && +f.mtime < 1167609600)) return;   // before 2007 these were MPEG-4 part 2, which browsers cannot show
			var size = +f.size || 0, dur = F.seconds(f.length); if (!size) return;
			var key = n.replace(/\.(mp4|m4v)$/i, "").replace(/(\.ia|_512kb|_h264|_hd|_edit|_archive)+$/i, "").toLowerCase(), g = by[key];
			if (!g) { g = by[key] = { name: n.replace(/^.*\//, "").replace(/\.(mp4|m4v)$/i, "").replace(/(\.ia|_512kb|_edit)+$/i, "").replace(/_/g, " "), dur: 0, files: [] }; order.push(g); }
			g.dur = Math.max(g.dur, dur);
			g.files.push({ name: n, size: size, w: +f.width || 0, h: +f.height || 0, dur: dur, small: /512kb/i.test(fmt + n) });
		});
		order.forEach(function (g) { g.files.sort(function (a, b) { return (b.h - a.h) || (a.size - b.size); }); });
		return order;
	};
	// the copy to start with: the sharpest one up to 720 lines that does not weigh more than about 5 Mbit/s, else the lightest
	F.pick = function (film) {
		var fs = film.files, dur = film.dur || 600;
		return fs.filter(function (f) { return f.h > 0 && f.h <= 720 && f.size / dur <= 650000; })[0] || fs.slice().sort(function (a, b) { return a.size - b.size; })[0] || null;
	};
	function path(id, name) { return encodeURIComponent(id) + "/" + String(name).split("/").map(encodeURIComponent).join("/"); }
	F.playUrl = function (id, name) { return F.HOST + "/download/" + path(id, name); };
	F.readUrl = function (id, name) { return F.HOST + "/cors/" + path(id, name); };
	// the archive cuts by itself too, but that answer is not open to other sites: only good as a link the person opens
	F.partUrl = function (id, name, a, b) { return F.playUrl(id, name) + "?start=" + (Math.round(a * 10) / 10) + "&end=" + (Math.round(b * 10) / 10); };
	// bytes that must come in to get a..b, and about how many of them are kept
	F.cost = function (f, dur, a, b) { dur = f.dur || dur || 1; return { read: Math.min(f.size, f.size * Math.min(1, b / dur) * 1.02 + 1e6), keep: Math.min(f.size, f.size * Math.min(1, Math.max(0, b - a) / dur) * 1.05) }; };
	F.mb = function (n) { return n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : n >= 9.95e6 ? Math.round(n / 1e6) + " MB" : Math.max(0.1, n / 1e6).toFixed(1) + " MB"; };
	F.MAX_READ = 2e9; F.MAX_KEEP = 400e6; F.WARN_READ = 200e6;
	F.checkCost = function (c) {
		if (c.keep > F.MAX_KEEP) return "This part is too big (" + F.mb(c.keep) + "; the limit is " + F.mb(F.MAX_KEEP) + "). Choose a shorter part or the smaller copy.";
		if (c.read > F.MAX_READ) return "The archive sends a film from its beginning, and up to this part that is " + F.mb(c.read) + ". Choose the smaller copy or an earlier part, or use the link “Open just this part at the archive”.";
		return "";
	};
	F.fileName = function (it, a, b) { return (it.title + (it.year ? " (" + it.year + ")" : "")).replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").slice(0, 80).trim() + " " + F.clock(a).replace(/:/g, ".") + "-" + F.clock(b).replace(/:/g, ".") + ".mp4"; };
	// old copies squeezed to a narrow picture (368 x 480): these films are 4:3
	F.shape = function (w, h) { return w > 0 && h > 0 && w / h < 1.25 ? [Math.round(h * 4 / 3 / 2) * 2, h] : [w, h]; };

	/* ---------- MP4: read the index, choose the samples, write a new small file ---------- */
	function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
	function u64(b, o) { return u32(b, o) * 4294967296 + u32(b, o + 4); }
	function s32(b, o) { return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]; }
	function cc(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }
	// the boxes in b[from, to) -> [{t, o (start), d (data start), e (end)}]; e may lie past the bytes read so far
	F.boxes = function (b, from, to) {
		var out = [], o = from || 0; to = to == null ? b.length : to;
		while (o + 8 <= to) {
			var n = u32(b, o), d = o + 8; if (n === 1) { if (o + 16 > to) break; n = u64(b, o + 8); d = o + 16; } else if (n === 0) n = Infinity;
			if (n < 8) break;
			out.push({ t: cc(b, o + 4), o: o, d: d, e: o + n }); o += n;
		}
		return out;
	};
	function kid(b, p, t) { return p && F.boxes(b, p.d, p.e).filter(function (x) { return x.t === t; })[0]; }
	function err(code, msg) { var e = new Error(msg); e.code = code; return e; }
	F.err = err;
	var CODECS = { avc1: 1, avc3: 1, hvc1: 1, hev1: 1, av01: 1, vp09: 1 };
	// b holds the moov box m -> {ftyp?, v, a}: per track the sample tables (dts / cts in track time, off, size, key) and the boxes to copy
	F.parseMoov = function (b, m) {
		var out = { v: null, a: null }, mvhd = kid(b, m, "mvhd"), mts = mvhd ? u32(b, mvhd.d + (b[mvhd.d] ? 20 : 12)) : 1000, other = "";
		F.boxes(b, m.d, m.e).forEach(function (tr) {
			if (tr.t !== "trak") return;
			var mdia = kid(b, tr, "mdia"), hd = kid(b, mdia, "hdlr"), minf = kid(b, mdia, "minf"), st = kid(b, minf, "stbl"), sd = kid(b, st, "stsd"); if (!hd || !sd) return;
			var type = cc(b, hd.d + 8), k = type === "vide" ? "v" : type === "soun" ? "a" : ""; if (!k || out[k]) return;
			var codec = cc(b, sd.d + 12); if (k === "v" ? !CODECS[codec] : codec !== "mp4a") { other = codec; return; }
			var mh = kid(b, mdia, "mdhd"), T = { codec: codec, ts: u32(b, mh.d + (b[mh.d] ? 20 : 12)), shift: 0 }, i, j, n, o;
			// edit list: how much of the track's start is skipped (sound: the encoder's run-up), or an empty lead-in
			var el = kid(b, kid(b, tr, "edts"), "elst");
			if (el) for (n = u32(b, el.d + 4), o = el.d + 8, i = 0; i < n; i++) {
				var v1 = b[el.d], sdur = v1 ? u64(b, o) : u32(b, o), mt = v1 ? s32(b, o + 8) * 4294967296 + u32(b, o + 12) : s32(b, o + 4); o += v1 ? 20 : 12;
				if (mt < 0) T.shift += sdur / mts; else { T.shift -= mt / T.ts; break; }
			}
			var sz = kid(b, st, "stsz"), N = u32(b, sz.d + 8), fix = u32(b, sz.d + 4); T.n = N;
			T.size = new Uint32Array(N); for (i = 0; i < N; i++) T.size[i] = fix || u32(b, sz.d + 12 + 4 * i);
			T.dts = new Float64Array(N); T.dur = new Uint32Array(N); T.co = new Int32Array(N);
			var tt = kid(b, st, "stts"), t = 0, s = 0; for (n = u32(b, tt.d + 4), i = 0; i < n; i++) for (var c = u32(b, tt.d + 8 + 8 * i), dl = u32(b, tt.d + 12 + 8 * i); c-- > 0 && s < N; s++) { T.dts[s] = t; T.dur[s] = dl; t += dl; }
			var ct = kid(b, st, "ctts"); if (ct) { T.ctv = b[ct.d]; for (s = 0, n = u32(b, ct.d + 4), i = 0; i < n; i++) for (c = u32(b, ct.d + 8 + 8 * i), dl = s32(b, ct.d + 12 + 8 * i); c-- > 0 && s < N; s++) T.co[s] = dl; T.hasCo = true; }
			var ss = kid(b, st, "stss"); T.key = new Uint8Array(N); if (ss) for (n = u32(b, ss.d + 4), i = 0; i < n; i++) T.key[u32(b, ss.d + 8 + 4 * i) - 1] = 1; else T.key.fill(1); T.hasSync = !!ss;
			var co = kid(b, st, "stco"), big = !co; co = co || kid(b, st, "co64"); var sc = kid(b, st, "stsc"), chunks = u32(b, co.d + 4), runs = u32(b, sc.d + 4);
			T.off = new Float64Array(N); s = 0;
			for (i = 0; i < runs; i++) {
				var first = u32(b, sc.d + 8 + 12 * i), per = u32(b, sc.d + 12 + 12 * i), last = i + 1 < runs ? u32(b, sc.d + 8 + 12 * (i + 1)) : chunks + 1;
				for (j = first; j < last && j <= chunks; j++) { o = big ? u64(b, co.d + 8 + 8 * (j - 1)) : u32(b, co.d + 8 + 4 * (j - 1)); for (c = 0; c < per && s < N; c++, s++) { T.off[s] = o; o += T.size[s]; } }
			}
			function copy(x) { return x ? b.slice(x.o, x.e) : null; }
			T.tkhd = copy(kid(b, tr, "tkhd")); T.mdhd = copy(mh); T.hdlr = copy(hd); T.mh = copy(kid(b, minf, k === "v" ? "vmhd" : "smhd")); T.dinf = copy(kid(b, minf, "dinf")); T.stsd = copy(sd);
			if (k === "v") { T.w = (T.stsd[48] << 8) | T.stsd[49]; T.h = (T.stsd[50] << 8) | T.stsd[51]; }
			out[k] = T;
		});
		if (!out.v || !out.v.n) throw err("codec", other ? "This copy is in an old format the browser cannot show (" + other + ")." : "This file has no picture.");
		return out;
	};
	function pres(T, i) { return (T.dts[i] + T.co[i]) / T.ts + T.shift; }
	// the samples for start..end (seconds as the player shows them) -> {lo, hi (bytes to keep), v: [i, j), a: [i, j), lead (where the part begins in the new file), len}
	F.plan = function (mv, a, b) {
		var v = mv.v, k = 0, j, end = 0, lo = Infinity, hi = 0;
		for (j = 0; j < v.n; j++) if (v.key[j]) { if (pres(v, j) <= a + 1e-3) k = j; else break; }
		for (j = k; j < v.n; j++) { if (pres(v, j) < b - 1e-4) end = j + 1; else if (v.dts[j] / v.ts + v.shift > b + 1) break; }
		if (end <= k || a >= pres(v, v.n - 1) + v.dur[v.n - 1] / v.ts) throw err("range", "That part is outside the film.");
		// a file starts at its first sample, so the sound starts where the picture's own first moment (c0) is counted from
		var c0 = v.co[k] / v.ts, from = pres(v, k) - c0, P = { v: [k, end], a: null, lead: Math.max(c0, a - from), len: 0 };
		P.len = Math.min(b, pres(v, end - 1) + v.dur[end - 1] / v.ts) - Math.max(a, pres(v, k));
		if (mv.a && mv.a.n) {
			var s = mv.a, i = 0; while (i + 1 < s.n && Math.abs(pres(s, i + 1) - from) <= Math.abs(pres(s, i) - from)) i++;
			for (j = i; j < s.n && pres(s, j) < b + 0.05; j++);
			if (j > i) P.a = [i, j];
		}
		[[v, P.v], [mv.a, P.a]].forEach(function (q) { if (q[1]) for (var x = q[1][0]; x < q[1][1]; x++) { lo = Math.min(lo, q[0].off[x]); hi = Math.max(hi, q[0].off[x] + q[0].size[x]); } });
		P.lo = lo; P.hi = hi; return P;
	};
	function num(v) { return [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255]; }
	function cat(list) { var n = 0, o = 0; list.forEach(function (x) { n += x.length; }); var r = new Uint8Array(n); list.forEach(function (x) { r.set(x, o); o += x.length; }); return r; }
	function box(t, parts) { var d = cat(parts); return cat([num(d.length + 8), [t.charCodeAt(0), t.charCodeAt(1), t.charCodeAt(2), t.charCodeAt(3)], d]); }
	function table(t, ver, rows, extra) { var n = 0; rows.forEach(function (r) { n += r.length; }); var d = new Uint8Array(8 + (extra ? extra.length : 0) + 4 * n), dv = new DataView(d.buffer), o = 4; d[0] = ver; if (extra) { d.set(extra, 4); o += extra.length; } dv.setUint32(o, rows.length); o += 4; rows.forEach(function (r) { r.forEach(function (x) { dv.setUint32(o, x >>> 0); o += 4; }); }); return box(t, [d]); }
	function runs(T, r, f) { var out = []; for (var i = r[0]; i < r[1]; i++) { var x = f(T, i), l = out[out.length - 1]; if (l && l[1] === x) l[0]++; else out.push([1, x]); } return out; }
	function put32(b, o, v) { b[o] = v >>> 24 & 255; b[o + 1] = v >>> 16 & 255; b[o + 2] = v >>> 8 & 255; b[o + 3] = v & 255; }
	// everything before the kept bytes: ftyp + moov + the head of mdat. The kept bytes [lo, hi) follow as they came
	F.header = function (mv, P) {
		var shape = F.shape(mv.v.w, mv.v.h), MS = 1000;
		function secs(T, r) { return (T.dts[r[1] - 1] + T.dur[r[1] - 1] - T.dts[r[0]]) / T.ts; }
		function trak(T, r, id, base) {
			var tk = T.tkhd.slice(), md = T.mdhd.slice(), sd = T.stsd.slice(), d = secs(T, r);
			if (tk[8]) { put32(tk, 28, id); put32(tk, 36, 0); put32(tk, 40, Math.round(d * MS)); } else { put32(tk, 20, id); put32(tk, 28, Math.round(d * MS)); }
			if (md[8]) { put32(md, 32, 0); put32(md, 36, Math.round(d * T.ts)); } else put32(md, 24, Math.round(d * T.ts));
			if (T === mv.v && shape[0] !== mv.v.w) { sd[48] = shape[0] >> 8; sd[49] = shape[0] & 255; put32(tk, tk.length - 8, shape[0] * 65536); }
			var sizes = [], offs = [], keys = [], i;
			for (i = r[0]; i < r[1]; i++) { sizes.push([T.size[i]]); offs.push([T.off[i] - P.lo + base]); if (T.key[i]) keys.push([i - r[0] + 1]); }
			var st = [sd, table("stts", 0, runs(T, r, function (t, x) { return t.dur[x]; }))];
			if (T.hasCo) st.push(table("ctts", T.ctv || 0, runs(T, r, function (t, x) { return t.co[x]; })));
			if (T.hasSync) st.push(table("stss", 0, keys));
			st.push(table("stsc", 0, [[1, 1, 1]]), table("stsz", 0, sizes, num(0)), table("stco", 0, offs));
			return box("trak", [tk, box("mdia", [md, T.hdlr, box("minf", [T.mh || [], T.dinf || [], box("stbl", st)])])]);
		}
		function build(base) {
			var ts = [trak(mv.v, P.v, 1, base)], d = secs(mv.v, P.v); if (P.a) { ts.push(trak(mv.a, P.a, 2, base)); d = Math.max(d, secs(mv.a, P.a)); }
			var mvhd = box("mvhd", [num(0), num(0), num(0), num(MS), num(Math.round(d * MS)), num(65536), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], num(65536), num(0), num(0), num(0), num(65536), num(0), num(0), num(0), num(0x40000000), new Uint8Array(24), num(3)]);
			return cat([box("ftyp", [[105, 115, 111, 109], num(512), [105, 115, 111, 109, 105, 115, 111, 50, 97, 118, 99, 49, 109, 112, 52, 49]]), box("moov", [mvhd].concat(ts)), num(P.hi - P.lo + 8), [109, 100, 97, 116]]);
		}
		return build(build(0).length);   // the tables have the same size whatever the offsets are
	};

	/* ---------- streaming the part in ---------- */
	/* o = {url, a, b, signal, fetch, onProgress({read, total, need, keep, bps}), onSlow(bool), slowMs, dead Ms} -> {blob, lead, len, read, w, h}
	 * errors have a code: cancel, slow, busy, gone, net, codec, range, big */
	F.cutPart = async function (o) {
		var ac = new AbortController(), why = "", slowT = 0, deadT = 0, fetcher = o.fetch || function (u, x) { return fetch(u, x); };
		function stop() { why = why || "cancel"; ac.abort(); }
		if (o.signal) { if (o.signal.aborted) throw err("cancel", "Stopped."); o.signal.addEventListener("abort", stop); }
		function alive() { clearTimeout(slowT); clearTimeout(deadT); if (o.onSlow) o.onSlow(false); slowT = setTimeout(function () { if (o.onSlow) o.onSlow(true); }, o.slowMs || 8000); deadT = setTimeout(function () { why = "slow"; ac.abort(); }, o.deadMs || 60000); }
		try {
			alive();
			var r = await fetcher(o.url, { signal: ac.signal, credentials: "omit" });
			if (!r.ok) throw r.status === 429 || r.status >= 500 ? err("busy", "The archive is too busy right now (" + r.status + "). Try again in a minute.") : err("gone", "The archive does not give out this copy (" + r.status + "). Try another copy or film.");
			var rd = r.body.getReader(), total = +(r.headers.get("content-length") || 0), pos = 0, t0 = Date.now(), head = [], hn = 0, mv = null, P = null, keep = [], next = 0, all = false, done = false;
			var take = function (chunk, at) { var x = Math.max(0, P.lo - at), y = Math.min(chunk.length, P.hi - at); if (y > x) keep.push(chunk.slice(x, y)); };
			while (!done) {
				var q = await rd.read(); if (q.done) break;
				alive(); var ch = q.value, at = pos; pos += ch.length;
				if (!mv) {
					head.push(ch); hn += ch.length;
					if (hn < next) { tell(); continue; }
					var b = cat(head); head = [b];
					var bs = F.boxes(b, 0, b.length), m = bs.filter(function (x) { return x.t === "moov"; })[0], md = bs.filter(function (x) { return x.t === "mdat"; })[0];
					if (!m) {
						// the index is at the end: the whole film has to come in first
						if (md && total > 250e6) throw err("big", "This copy can only be read as a whole, and it is too big for that (" + F.mb(total) + "). Try another copy.");
						if (!bs.length || (b.length >= 16 && bs[0].t !== "ftyp" && !md)) throw err("codec", "This file is not an MP4 the browser can read.");
						all = !!md; next = Math.max(hn + 65536, bs[bs.length - 1].e + 16); if (total) next = Math.min(next, total);
						tell(); continue;
					}
					if (m.e > b.length) { next = m.e; tell(); continue; }
					ready(b, m); at = 0; ch = b; head = [];
				}
				take(ch, at); tell();
				if (pos >= P.hi) done = true;
			}
			if (!mv && all && head.length) { var w = cat(head), wm = F.boxes(w, 0, w.length).filter(function (x) { return x.t === "moov"; })[0]; if (wm && wm.e <= w.length) { ready(w, wm); take(w, 0); done = true; } }
			if (!done) throw err("net", "The archive stopped sending before the part was complete. Try again.");
			why = "done"; try { ac.abort(); } catch (e) { /* the rest of the film is not needed */ }
			return { blob: new Blob([F.header(mv, P)].concat(keep), { type: "video/mp4" }), lead: P.lead, len: P.len, read: pos, w: mv.v.w, h: mv.v.h };
		} catch (e) {
			if (why === "cancel") throw err("cancel", "Stopped.");
			if (why === "slow") throw err("slow", "The archive stopped answering. It is often slow at busy times: try again in a few minutes, or pick the smaller copy.");
			if (e && e.code && typeof e.code === "string") { try { ac.abort(); } catch (x) { /* already over */ } throw e; }
			throw err("net", "The film could not be read from the archive. Check the connection and try again.");
		} finally { clearTimeout(slowT); clearTimeout(deadT); if (o.signal) o.signal.removeEventListener("abort", stop); }
		function ready(b, m) {
			mv = F.parseMoov(b, m); P = F.plan(mv, o.a, o.b);
			if (P.hi - P.lo > F.MAX_KEEP) throw err("big", F.checkCost({ keep: P.hi - P.lo, read: 0 }));
			if (P.hi > F.MAX_READ) throw err("big", F.checkCost({ keep: 0, read: P.hi }));
		}
		function tell() { if (o.onProgress) o.onProgress({ read: pos, total: total, need: P ? P.hi : 0, keep: P ? P.hi - P.lo : 0, bps: pos / Math.max(0.3, (Date.now() - t0) / 1000) }); }
	};

	/* ---------- made-up results for a local preview (?mock=1): the film is a short test clip on this site ---------- */
	F.MOCK_FILE = "/video/img/footage-sample.mp4";
	F.MOCK = [
		{ identifier: "sample-atom-town", title: "Sample: The Atom Comes to Town", creator: "Sample Pictures, Inc.", year: 1953, runtime: "0:20", color: "B&W", licenseurl: "http://creativecommons.org/licenses/publicdomain/", collection: ["prelinger"], description: "A made-up record for trying the search without the internet." },
		{ identifier: "gov.archives.sample.1", title: "Sample: Building the Dam", creator: "National Archives and Records Administration", year: 1937, color: "B&W", licenseurl: "http://creativecommons.org/publicdomain/zero/1.0/", collection: ["FedFlix"] },
		{ identifier: "sample-kitchen", title: "Sample: Kitchen of Tomorrow, with a rather long title that needs two lines", year: 1957, runtime: "0:20", color: "color", rights: "Public Domain", collection: ["nasa"] },
		{ identifier: "sample-credit", title: "Sample: Harbour, needs a credit", creator: "Ann Example", year: 1968, runtime: "0:20", color: "color", licenseurl: "https://creativecommons.org/licenses/by/4.0/", collection: ["prelinger"] },
		{ identifier: "sample-unclear", title: "Sample: Family Trip, no licence stated", year: 1949, runtime: "0:20", color: "b&w", collection: ["prelinger"] },
		{ identifier: "sample-held", title: "Sample: City Lights, owned by someone", year: 1962, runtime: "0:20", color: "color", rights: "Copyright by Example Films. Shown here by permission.", collection: ["prelinger"] }
	];
	F.mockSearch = function (o) {
		var ws = F.words(o.q).map(function (w) { return w.replace(/"/g, ""); }), docs = F.MOCK.filter(function (d) {
			var it = F.item(d), y = /^(\d*)-(\d*)$/.exec(o.years || "");
			return (o.all || it.rights.ok) && (!ws.length || ws.every(function (w) { return it.title.toLowerCase().indexOf(w) >= 0; })) && (!y || (it.year >= +(y[1] || 0) && it.year <= +(y[2] || 9999))) && (!o.color || (o.color === "bw" ? it.color === "B&W" : it.color === "Colour"));
		});
		return { response: { numFound: docs.length, docs: (o.page || 1) > 1 ? [] : docs } };
	};
	F.mockRecord = function (id) {
		var d = F.MOCK.filter(function (x) { return x.identifier === id; })[0];
		return { metadata: d, files: [{ name: "sample.mp4", format: "h.264", size: "200732", length: "20.0", width: "640", height: "480" }, { name: "sample_512kb.mp4", format: "512Kb MPEG4", size: "150000", length: "20.0", width: "320", height: "240" }] };
	};

	if (typeof module !== "undefined" && module.exports) module.exports = F;
	root.MESFoot = F;
})(typeof window !== "undefined" ? window : globalThis);
