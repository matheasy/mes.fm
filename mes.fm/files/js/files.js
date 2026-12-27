/* MES Files (mes.fm/files): the pure rules, also used by the desktop program (desktop-shell/src/files.js). Tests: node tool_apps_src/files-tests.js */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.MESFilesLib = make(); })(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var KINDS = {
		image: ["Picture", "🖼️", "jpg jpeg jfif png gif webp avif bmp svg ico heic heif tif tiff psd raw cr2 cr3 nef arw dng"], video: ["Video", "🎬", "mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp mts trec"], audio: ["Sound", "🎵", "mp3 m4a aac wav flac ogg oga opus aif aiff wma mid"],
		pdf: ["PDF", "📕", "pdf"], doc: ["Document", "📝", "doc docx odt rtf pages epub"], sheet: ["Spreadsheet", "📊", "xls xlsx xlsm ods numbers csv tsv"], slides: ["Slides", "📽️", "ppt pptx odp key"],
		text: ["Text", "📄", "txt md markdown log json xml yml yaml toml ini cfg conf srt vtt tex env plist"], code: ["Code", "📜", "js mjs cjs ts tsx jsx css scss html htm py rb php java kt swift c h cpp hpp cs go rs sh zsh bash bat ps1 sql lua r pl vue svelte"],
		zip: ["Archive", "🗜️", "zip rar 7z tar gz tgz bz2 xz zst iso dmg cab"], app: ["Program", "⚙️", "app exe msi msix pkg apk ipa deb rpm appimage"], font: ["Font", "🔤", "ttf otf woff woff2 ttc"], book: ["Book", "📚", "mobi azw3 cbz cbr"]
	}, BY = {}; Object.keys(KINDS).forEach(function (k) { KINDS[k][2].split(" ").forEach(function (x) { BY[x] = k; }); });
	function ext(n) { var m = /[^.].*\.([^.\s]{1,12})$/.exec(n); return m ? m[1].toLowerCase() : ""; }
	/* "a.tar.gz" -> ["a", ".tar.gz"]; ".hidden" has no ending; a folder's name has none either */
	function split(n, dir) { var m = !dir && /^(.*[^.].*)(\.[^.\s]{1,12})$/.exec(n); if (!m) m = !dir && /^([^.])(\.[^.\s]{1,12})$/.exec(n); if (!m) return [n, ""]; var t = /^(.+)(\.tar)$/i.exec(m[1]); return t ? [t[1], t[2] + m[2]] : [m[1], m[2]]; }
	function kind(it) { if (it.d) return it.pk ? "app" : "folder"; return BY[ext(it.n)] || "file"; }
	function kindName(it) { var k = kind(it), x = ext(it.n); return k === "folder" ? "Folder" : k === "app" && it.d ? "Program" : k === "file" ? (x ? x.toUpperCase() + " file" : "File") : KINDS[k][0]; }
	function icon(it) { var k = kind(it); return k === "folder" ? "📁" : k === "file" ? "📄" : KINDS[k][1]; }
	function size(b, win) {
		if (b == null || b < 0) return ""; var K = win ? 1024 : 1000, u = ["bytes", "KB", "MB", "GB", "TB"], k = 0; if (b < K) return b === 1 ? "1 byte" : b + " bytes";
		while (b >= K && k < 4) { b /= K; k++; } if (b >= 999.5 && k < 4 && !win) { b /= 1000; k++; } return (b < 9.95 ? b.toFixed(1) : Math.round(b)) + " " + u[k];
	}
	function when(ms, now) {
		if (!ms) return ""; var d = new Date(ms), n = new Date(now || Date.now()), day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); }, diff = Math.round((day(n) - day(d)) / 864e5), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
		return diff === 0 ? "Today, " + t : diff === 1 ? "Yesterday, " + t : d.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" }) + ", " + t;
	}
	var col = typeof Intl !== "undefined" ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }) : { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } };
	/* key: name | m (changed) | s (size) | kind; the names decide between equals, always A to Z */
	function sort(list, key, desc, mixed, sizes) {
		var sz = function (x) { return x.d && sizes ? (sizes[x.n] == null ? -1 : sizes[x.n]) : x.d ? -1 : x.s || 0; };
		return list.slice().sort(function (a, b) {
			if (!mixed && !!(a.d && !a.pk) !== !!(b.d && !b.pk)) return a.d && !a.pk ? -1 : 1;
			var r = key === "m" ? (a.m || 0) - (b.m || 0) : key === "s" ? sz(a) - sz(b) : key === "kind" ? col.compare(kindName(a), kindName(b)) : col.compare(a.n, b.n);
			return r ? (desc ? -r : r) : col.compare(a.n, b.n) || (a.n < b.n ? -1 : 1);
		});
	}
	/* what is typed in the search box: words that must all be in the name, *.jpg and ? as wild cards, kind:picture, >10mb, <1gb */
	function matcher(q) {
		var ks = [], t = String(q || "").normalize("NFC").toLowerCase().trim().split(/\s+/).filter(Boolean).map(function (w) {
			var m = /^([<>])(\d+(?:\.\d+)?)(b|kb|mb|gb|tb)?$/.exec(w); if (m) { var v = +m[2] * Math.pow(1000, ["b", "kb", "mb", "gb", "tb"].indexOf(m[3] || "mb")); return function (it) { return !it.d && (m[1] === ">" ? it.s > v : it.s < v); }; }
			m = /^kind:(\w+)$/.exec(w); if (m) { return function (it) { return kind(it).indexOf(m[1].replace(/s$/, "")) === 0 || kindName(it).toLowerCase().indexOf(m[1].replace(/s$/, "")) === 0; }; }
			if (/[*?]/.test(w)) { var re = new RegExp("^" + w.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$"); return function (it, n) { return re.test(n); }; }
			return function (it, n) { return n.indexOf(w) >= 0; };
		}); ks = t;
		return function (it) { var n = it.n.normalize("NFC").toLowerCase(); return ks.every(function (f) { return f(it, n); }); };
	}
	/* same name for the disk: Macs and Windows do not tell A from a */
	function fold(n) { return n.normalize("NFC").toLowerCase(); }
	function setOf(names) { var s = Object.create(null); names.forEach(function (n) { s[fold(n)] = 1; }); return s; }
	/* a free name: "note.txt" -> "note (2).txt" -> "note (3).txt" */
	function free(name, taken, dir) { if (!taken[fold(name)]) return name; var p = split(name, dir), m = /^(.*) \((\d+)\)$/.exec(p[0]), b = m ? m[1] : p[0], i = m ? +m[2] + 1 : 2, n; do { n = b + " (" + i++ + ")" + p[1]; } while (taken[fold(n)]); return n; }
	/* what may be a name; "" = fine */
	function badName(n, win) {
		if (!n || !n.trim()) return "Type a name."; if (n === "." || n === "..") return "That name is not possible."; if (/[\/\x00-\x1f\x7f]/.test(n) || (!win && /:/.test(n))) return "A name can't have " + (win ? "/ " : "/ or : ") + "in it.";
		if (typeof TextEncoder !== "undefined" && new TextEncoder().encode(n).length > 255) return "That name is too long.";
		if (win) { if (/[<>:"\\|?*]/.test(n)) return 'A name can\'t have < > : " / \\ | ? * in it.'; if (/[. ]$/.test(n)) return "A name can't end with a dot or a space on Windows."; if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(n)) return "Windows keeps that name for itself."; }
		return "";
	}
	/* putting items {n, d} into a folder whose names are taken: how = undefined (ask), "both", "replace", "skip".
	   -> {ask: [names]} or {put: [{i, to, replace}], skipped} ; two items with one name never overwrite each other */
	function plan(items, takenNames, how, own) {
		var there = setOf(takenNames), taken = setOf(takenNames), put = [], skip = 0, ask = items.filter(function (x) { return there[fold(x.n)]; }).map(function (x) { return x.n; });
		if (own) how = "both"; if (ask.length && !how) return { ask: ask };
		items.forEach(function (x, i) {
			var f = fold(x.n), hit = there[f];
			if (hit && how === "skip") { skip++; return; }
			if (hit && how === "replace") { there[f] = 0; put.push({ i: i, to: x.n, replace: true }); return; }
			var to = free(x.n, taken, x.d); taken[fold(to)] = 1; put.push({ i: i, to: to, replace: false });
		});
		return { put: put, skipped: skip };
	}
	/* many names at once. o = {find, repl, regex, before, after, num: "" | "before" | "after" | "only", start, digits, letters: "" | "lower" | "upper" | "title"} */
	function renames(items, o, others, win) {
		var re = null, err = ""; if (o.find) try { re = new RegExp(o.regex ? o.find : o.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"); } catch (e) { err = "That pattern is not complete yet."; }
		var out = items.map(function (it, i) {
			var p = split(it.n, it.d), b = p[0]; if (re) b = b.replace(re, o.regex ? o.repl || "" : function () { return o.repl || ""; });
			if (o.letters === "lower") b = b.toLowerCase(); else if (o.letters === "upper") b = b.toUpperCase(); else if (o.letters === "title") b = b.toLowerCase().replace(/(^|[\s\-_(])(\p{L})/gu, function (m, a, c) { return a + c.toUpperCase(); });
			var n = String((+o.start || 0) + i); while (n.length < (+o.digits || 1)) n = "0" + n; if (o.num === "only") b = n; else if (o.num === "before") b = n + " " + b; else if (o.num === "after") b = b + " " + n;
			return (o.before || "") + b + (o.after || "") + p[1];
		}), seen = Object.create(null), taken = setOf(others || []);
		var list = out.map(function (n, i) { var e = badName(n, win), f = fold(n); if (!e && seen[f]) e = "Two would get this name."; else if (!e && taken[f]) e = "This name is there already."; seen[f] = 1; return { from: items[i].n, to: n, err: e, same: n === items[i].n }; });
		return { list: list, err: err, ok: !err && list.every(function (x) { return !x.err; }) && list.some(function (x) { return !x.same; }) };
	}
	/* "/Users/me/a" -> [{n, p}...]; "C:\Users\me" the same way */
	function crumbs(p) {
		var win = /^[a-z]:|^\\\\/i.test(p), sep = win ? "\\" : "/", parts = p.split(win ? /[\\\/]+/ : /\/+/).filter(Boolean), out = win ? [] : [{ n: "/", p: "/" }], at = win ? (/^\\\\/.test(p) ? "\\\\" : "") : "";
		parts.forEach(function (x, i) { at = win ? (i ? at.replace(/\\$/, "") + sep + x : at + x + (/:$/.test(x) ? sep : "")) : at + sep + x; out.push({ n: x, p: at }); }); return out;
	}
	function parent(p) { var c = crumbs(p); return c.length > 1 ? c[c.length - 2].p : ""; }
	function join(d, n) { var win = /^[a-z]:|^\\\\/i.test(d); return d.replace(/[\\\/]+$/, "") + (win ? "\\" : "/") + n; }
	function base(p) { var c = crumbs(p); return c.length ? c[c.length - 1].n : p; }
	/* is b the folder a itself, or inside it? */
	function within(a, b, win) { var f = function (x) { x = x.replace(/[\\\/]+$/, "") + "/"; return fold(win ? x.replace(/\\/g, "/") : x); }; return f(b).indexOf(f(a)) === 0; }
	/* may this be moved, renamed or put in the Trash? -> "" or the reason. home = the person's own folder */
	function guard(os, p, home) {
		var win = os === "win", s = win ? p.replace(/\//g, "\\") : p, l = fold(s).replace(/(.)[\\\/]+$/, "$1"), h = home ? fold(home).replace(/[\\\/]+$/, "") : "", c = crumbs(p); if (/(^|[\\\/])\.\.?([\\\/]|$)/.test(p) || /[\x00-\x1f]/.test(p) && !win && /\x00/.test(p)) return "That place is not clear.";
		if (c.length < 2 || (win && c.length === 1)) return "This is a whole disk."; if (h && l === h) return "This is your whole home folder.";
		if (h && within(p, home, win)) return "Your home folder is inside it.";
		if (win) { if (/^[a-z]:\\(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information|recovery|boot|efi|perflogs|pagefile\.sys|swapfile\.sys|hiberfil\.sys|bootmgr)(\\|$)/.test(l)) return "Windows needs this."; if (/^[a-z]:\\users\\[^\\]+$/.test(l) || /^[a-z]:\\users$/.test(l)) return "This is a whole user folder."; }
		else { if (/^\/volumes\/[^\/]+$/.test(l)) return "This is a whole disk."; if (/^\/(system|bin|sbin|usr|etc|dev|cores|private\/(etc|var\/db)|library|users|applications|volumes|opt|var|tmp|private|network|home)$/.test(l) || /^\/(system|bin|sbin|usr|dev|private\/etc|etc)\//.test(l)) return "The system needs this."; }
		if (h && l.indexOf(h) === 0) { var r = l.slice(h.length + 1); if (/^(desktop|documents|downloads|pictures|music|movies|videos|public|library|appdata|applications|favorites|contacts|onedrive|\.trash|\.ssh|\.config)$/.test(r) || (win && /^(ntuser|appdata\\(local|roaming|locallow)$)/.test(r))) return "This is one of your main folders. Pick things inside it."; if (/^library\/[^\/]+$/.test(r)) return "Your programs keep their data here."; }
		return "";
	}
	/* hidden unless asked for */
	function hidden(n, dir, os, home) {
		if (/^\./.test(n)) return true; if (os === "win") return /^(desktop\.ini|thumbs\.db|ntuser.*|\$recycle\.bin|system volume information|config\.msi|pagefile\.sys|swapfile\.sys|hiberfil\.sys|dumpstack.*|recovery|documents and settings|appdata|application data|cookies|local settings|my documents|nethood|printhood|recent|sendto|start menu|templates)$/i.test(n) && (/\.ini$|\.db$/i.test(n) || crumbs(dir).length === 1 || (home && fold(dir) === fold(home)));
		if (dir === "/") return /^(bin|cores|dev|etc|home|opt|private|sbin|tmp|usr|var|Volumes|net)$/.test(n); return !!(n === "Library" && home && fold(dir) === fold(home)) || n === "Icon\r";
	}
	return { KINDS: KINDS, ext: ext, split: split, kind: kind, kindName: kindName, icon: icon, size: size, when: when, sort: sort, matcher: matcher, fold: fold, setOf: setOf, free: free, badName: badName, plan: plan, renames: renames, crumbs: crumbs, parent: parent, join: join, base: base, within: within, guard: guard, hidden: hidden };
});

/* MES Files (mes.fm/files): the pure rules, also used by the desktop program (desktop-shell/src/files.js). Tests: node tool_apps_src/files-tests.js */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.MESFilesLib = make(); })(typeof self !== "undefined" ? self : this, function () {
	"use strict";
	var KINDS = {
		image: ["Picture", "🖼️", "jpg jpeg jfif png gif webp avif bmp svg ico heic heif tif tiff psd raw cr2 cr3 nef arw dng"], video: ["Video", "🎬", "mp4 m4v mov mkv webm avi wmv flv mpg mpeg 3gp mts trec"], audio: ["Sound", "🎵", "mp3 m4a aac wav flac ogg oga opus aif aiff wma mid"],
		pdf: ["PDF", "📕", "pdf"], doc: ["Document", "📝", "doc docx odt rtf pages epub"], sheet: ["Spreadsheet", "📊", "xls xlsx xlsm ods numbers csv tsv"], slides: ["Slides", "📽️", "ppt pptx odp key"],
		text: ["Text", "📄", "txt md markdown log json xml yml yaml toml ini cfg conf srt vtt tex env plist"], code: ["Code", "📜", "js mjs cjs ts tsx jsx css scss html htm py rb php java kt swift c h cpp hpp cs go rs sh zsh bash bat ps1 sql lua r pl vue svelte"],
		zip: ["Archive", "🗜️", "zip rar 7z tar gz tgz bz2 xz zst iso dmg cab"], app: ["Program", "⚙️", "app exe msi msix pkg apk ipa deb rpm appimage"], font: ["Font", "🔤", "ttf otf woff woff2 ttc"], book: ["Book", "📚", "mobi azw3 cbz cbr"]
	}, BY = {}; Object.keys(KINDS).forEach(function (k) { KINDS[k][2].split(" ").forEach(function (x) { BY[x] = k; }); });
	function ext(n) { var m = /[^.].*\.([^.\s]{1,12})$/.exec(n); return m ? m[1].toLowerCase() : ""; }
	/* "a.tar.gz" -> ["a", ".tar.gz"]; ".hidden" has no ending; a folder's name has none either */
	function split(n, dir) { var m = !dir && /^(.*[^.].*)(\.[^.\s]{1,12})$/.exec(n); if (!m) m = !dir && /^([^.])(\.[^.\s]{1,12})$/.exec(n); if (!m) return [n, ""]; var t = /^(.+)(\.tar)$/i.exec(m[1]); return t ? [t[1], t[2] + m[2]] : [m[1], m[2]]; }
	function kind(it) { if (it.d) return it.pk ? "app" : "folder"; return BY[ext(it.n)] || "file"; }
	function kindName(it) { var k = kind(it), x = ext(it.n); return k === "folder" ? "Folder" : k === "app" && it.d ? "Program" : k === "file" ? (x ? x.toUpperCase() + " file" : "File") : KINDS[k][0]; }
	function icon(it) { var k = kind(it); return k === "folder" ? "📁" : k === "file" ? "📄" : KINDS[k][1]; }
	function size(b, win) {
		if (b == null || b < 0) return ""; var K = win ? 1024 : 1000, u = ["bytes", "KB", "MB", "GB", "TB"], k = 0; if (b < K) return b === 1 ? "1 byte" : b + " bytes";
		while (b >= K && k < 4) { b /= K; k++; } if (b >= 999.5 && k < 4 && !win) { b /= 1000; k++; } return (b < 9.95 ? b.toFixed(1) : Math.round(b)) + " " + u[k];
	}
	function when(ms, now) {
		if (!ms) return ""; var d = new Date(ms), n = new Date(now || Date.now()), day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); }, diff = Math.round((day(n) - day(d)) / 864e5), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
		return diff === 0 ? "Today, " + t : diff === 1 ? "Yesterday, " + t : d.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" }) + ", " + t;
	}
	var col = typeof Intl !== "undefined" ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }) : { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } };
	/* key: name | m (changed) | s (size) | kind; the names decide between equals, always A to Z */
	function sort(list, key, desc, mixed, sizes) {
		var sz = function (x) { return x.d && sizes ? (sizes[x.n] == null ? -1 : sizes[x.n]) : x.d ? -1 : x.s || 0; };
		return list.slice().sort(function (a, b) {
			if (!mixed && !!(a.d && !a.pk) !== !!(b.d && !b.pk)) return a.d && !a.pk ? -1 : 1;
			var r = key === "m" ? (a.m || 0) - (b.m || 0) : key === "s" ? sz(a) - sz(b) : key === "kind" ? col.compare(kindName(a), kindName(b)) : col.compare(a.n, b.n);
			return r ? (desc ? -r : r) : col.compare(a.n, b.n) || (a.n < b.n ? -1 : 1);
		});
	}
	/* what is typed in the search box: words that must all be in the name, *.jpg and ? as wild cards, kind:picture, >10mb, <1gb */
	function matcher(q) {
		var ks = [], t = String(q || "").normalize("NFC").toLowerCase().trim().split(/\s+/).filter(Boolean).map(function (w) {
			var m = /^([<>])(\d+(?:\.\d+)?)(b|kb|mb|gb|tb)?$/.exec(w); if (m) { var v = +m[2] * Math.pow(1000, ["b", "kb", "mb", "gb", "tb"].indexOf(m[3] || "mb")); return function (it) { return !it.d && (m[1] === ">" ? it.s > v : it.s < v); }; }
			m = /^kind:(\w+)$/.exec(w); if (m) { return function (it) { return kind(it).indexOf(m[1].replace(/s$/, "")) === 0 || kindName(it).toLowerCase().indexOf(m[1].replace(/s$/, "")) === 0; }; }
			if (/[*?]/.test(w)) { var re = new RegExp("^" + w.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$"); return function (it, n) { return re.test(n); }; }
			return function (it, n) { return n.indexOf(w) >= 0; };
		}); ks = t;
		return function (it) { var n = it.n.normalize("NFC").toLowerCase(); return ks.every(function (f) { return f(it, n); }); };
	}
	/* same name for the disk: Macs and Windows do not tell A from a */
	function fold(n) { return n.normalize("NFC").toLowerCase(); }
	function setOf(names) { var s = Object.create(null); names.forEach(function (n) { s[fold(n)] = 1; }); return s; }
	/* a free name: "note.txt" -> "note (2).txt" -> "note (3).txt" */
	function free(name, taken, dir) { if (!taken[fold(name)]) return name; var p = split(name, dir), m = /^(.*) \((\d+)\)$/.exec(p[0]), b = m ? m[1] : p[0], i = m ? +m[2] + 1 : 2, n; do { n = b + " (" + i++ + ")" + p[1]; } while (taken[fold(n)]); return n; }
	/* what may be a name; "" = fine */
	function badName(n, win) {
		if (!n || !n.trim()) return "Type a name."; if (n === "." || n === "..") return "That name is not possible."; if (/[\/\x00-\x1f\x7f]/.test(n) || (!win && /:/.test(n))) return "A name can't have " + (win ? "/ " : "/ or : ") + "in it.";
		if (typeof TextEncoder !== "undefined" && new TextEncoder().encode(n).length > 255) return "That name is too long.";
		if (win) { if (/[<>:"\\|?*]/.test(n)) return 'A name can\'t have < > : " / \\ | ? * in it.'; if (/[. ]$/.test(n)) return "A name can't end with a dot or a space on Windows."; if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(n)) return "Windows keeps that name for itself."; }
		return "";
	}
	/* putting items {n, d} into a folder whose names are taken: how = undefined (ask), "both", "replace", "skip".
	   -> {ask: [names]} or {put: [{i, to, replace}], skipped} ; two items with one name never overwrite each other */
	function plan(items, takenNames, how, own) {
		var there = setOf(takenNames), taken = setOf(takenNames), put = [], skip = 0, ask = items.filter(function (x) { return there[fold(x.n)]; }).map(function (x) { return x.n; });
		if (own) how = "both"; if (ask.length && !how) return { ask: ask };
		items.forEach(function (x, i) {
			var f = fold(x.n), hit = there[f];
			if (hit && how === "skip") { skip++; return; }
			if (hit && how === "replace") { there[f] = 0; put.push({ i: i, to: x.n, replace: true }); return; }
			var to = free(x.n, taken, x.d); taken[fold(to)] = 1; put.push({ i: i, to: to, replace: false });
		});
		return { put: put, skipped: skip };
	}
	/* many names at once. o = {find, repl, regex, before, after, num: "" | "before" | "after" | "only", start, digits, letters: "" | "lower" | "upper" | "title"} */
	function renames(items, o, others, win) {
		var re = null, err = ""; if (o.find) try { re = new RegExp(o.regex ? o.find : o.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"); } catch (e) { err = "That pattern is not complete yet."; }
		var out = items.map(function (it, i) {
			var p = split(it.n, it.d), b = p[0]; if (re) b = b.replace(re, o.regex ? o.repl || "" : function () { return o.repl || ""; });
			if (o.letters === "lower") b = b.toLowerCase(); else if (o.letters === "upper") b = b.toUpperCase(); else if (o.letters === "title") b = b.toLowerCase().replace(/(^|[\s\-_(])(\p{L})/gu, function (m, a, c) { return a + c.toUpperCase(); });
			var n = String((+o.start || 0) + i); while (n.length < (+o.digits || 1)) n = "0" + n; if (o.num === "only") b = n; else if (o.num === "before") b = n + " " + b; else if (o.num === "after") b = b + " " + n;
			return (o.before || "") + b + (o.after || "") + p[1];
		}), seen = Object.create(null), taken = setOf(others || []);
		var list = out.map(function (n, i) { var e = badName(n, win), f = fold(n); if (!e && seen[f]) e = "Two would get this name."; else if (!e && taken[f]) e = "This name is there already."; seen[f] = 1; return { from: items[i].n, to: n, err: e, same: n === items[i].n }; });
		return { list: list, err: err, ok: !err && list.every(function (x) { return !x.err; }) && list.some(function (x) { return !x.same; }) };
	}
	/* "/Users/me/a" -> [{n, p}...]; "C:\Users\me" the same way */
	function crumbs(p) {
		var win = /^[a-z]:|^\\\\/i.test(p), sep = win ? "\\" : "/", parts = p.split(win ? /[\\\/]+/ : /\/+/).filter(Boolean), out = win ? [] : [{ n: "/", p: "/" }], at = win ? (/^\\\\/.test(p) ? "\\\\" : "") : "";
		parts.forEach(function (x, i) { at = win ? (i ? at.replace(/\\$/, "") + sep + x : at + x + (/:$/.test(x) ? sep : "")) : at + sep + x; out.push({ n: x, p: at }); }); return out;
	}
	function parent(p) { var c = crumbs(p); return c.length > 1 ? c[c.length - 2].p : ""; }
	function join(d, n) { var win = /^[a-z]:|^\\\\/i.test(d); return d.replace(/[\\\/]+$/, "") + (win ? "\\" : "/") + n; }
	function base(p) { var c = crumbs(p); return c.length ? c[c.length - 1].n : p; }
	/* is b the folder a itself, or inside it? */
	function within(a, b, win) { var f = function (x) { x = x.replace(/[\\\/]+$/, "") + "/"; return fold(win ? x.replace(/\\/g, "/") : x); }; return f(b).indexOf(f(a)) === 0; }
	/* may this be moved, renamed or put in the Trash? -> "" or the reason. home = the person's own folder */
	function guard(os, p, home) {
		var win = os === "win", s = win ? p.replace(/\//g, "\\") : p, l = fold(s).replace(/(.)[\\\/]+$/, "$1"), h = home ? fold(home).replace(/[\\\/]+$/, "") : "", c = crumbs(p); if (/(^|[\\\/])\.\.?([\\\/]|$)/.test(p) || /[\x00-\x1f]/.test(p) && !win && /\x00/.test(p)) return "That place is not clear.";
		if (c.length < 2 || (win && c.length === 1)) return "This is a whole disk."; if (h && l === h) return "This is your whole home folder.";
		if (h && within(p, home, win)) return "Your home folder is inside it.";
		if (win) { if (/^[a-z]:\\(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information|recovery|boot|efi|perflogs|pagefile\.sys|swapfile\.sys|hiberfil\.sys|bootmgr)(\\|$)/.test(l)) return "Windows needs this."; if (/^[a-z]:\\users\\[^\\]+$/.test(l) || /^[a-z]:\\users$/.test(l)) return "This is a whole user folder."; }
		else { if (/^\/volumes\/[^\/]+$/.test(l)) return "This is a whole disk."; if (/^\/(system|bin|sbin|usr|etc|dev|cores|private\/(etc|var\/db)|library|users|applications|volumes|opt|var|tmp|private|network|home)$/.test(l) || /^\/(system|bin|sbin|usr|dev|private\/etc|etc)\//.test(l)) return "The system needs this."; }
		if (h && l.indexOf(h) === 0) { var r = l.slice(h.length + 1); if (/^(desktop|documents|downloads|pictures|music|movies|videos|public|library|appdata|applications|favorites|contacts|onedrive|\.trash|\.ssh|\.config)$/.test(r) || (win && /^(ntuser|appdata\\(local|roaming|locallow)$)/.test(r))) return "This is one of your main folders. Pick things inside it."; if (/^library\/[^\/]+$/.test(r)) return "Your programs keep their data here."; }
		return "";
	}
	/* hidden unless asked for */
	function hidden(n, dir, os, home) {
		if (/^\./.test(n)) return true; if (os === "win") return /^(desktop\.ini|thumbs\.db|ntuser.*|\$recycle\.bin|system volume information|config\.msi|pagefile\.sys|swapfile\.sys|hiberfil\.sys|dumpstack.*|recovery|documents and settings|appdata|application data|cookies|local settings|my documents|nethood|printhood|recent|sendto|start menu|templates)$/i.test(n) && (/\.ini$|\.db$/i.test(n) || crumbs(dir).length === 1 || (home && fold(dir) === fold(home)));
		if (dir === "/") return /^(bin|cores|dev|etc|home|opt|private|sbin|tmp|usr|var|Volumes|net)$/.test(n); return !!(n === "Library" && home && fold(dir) === fold(home)) || n === "Icon\r";
	}
	return { KINDS: KINDS, ext: ext, split: split, kind: kind, kindName: kindName, icon: icon, size: size, when: when, sort: sort, matcher: matcher, fold: fold, setOf: setOf, free: free, badName: badName, plan: plan, renames: renames, crumbs: crumbs, parent: parent, join: join, base: base, within: within, guard: guard, hidden: hidden };
});

/* MES Files in a browser: folders the person opened (File System Access), a made-up example in memory, or a folder that can only be looked at.
   Same calls as desktop-shell/src/files.js. Paths are "/<opened folder>/...". Nothing is written over; "delete" moves to a folder of its own (BIN) inside the opened folder. */
(function () {
	"use strict";
	var L = window.MESFilesLib, BIN = "Deleted (MES Files)", roots = [], subs = [], jobs = {}, views = [], DB = "mes-files";
	function MemFile(n, f) { this.kind = "file"; this.name = n; this.f = f; }
	MemFile.prototype.getFile = async function () { return this.f; };
	MemFile.prototype.createWritable = async function () { var me = this, l = []; return { write: async function (b) { l.push(b); }, close: async function () { me.f = new File(l, me.name, { type: l[0] && l[0].type || "" }); }, abort: async function () {} }; };
	function MemDir(n) { this.kind = "directory"; this.name = n; this.m = new Map(); }
	MemDir.prototype.entries = async function* () { yield* Array.from(this.m); };
	function err(n) { return new DOMException(n, n); }
	MemDir.prototype.get = function (n, o, C, k) { var x = this.m.get(n); if (!x) { if (!o || !o.create) throw err("NotFoundError"); x = new C(n, new File([], n)); this.m.set(n, x); } if (x.kind !== k) throw err("TypeMismatchError"); return x; };
	MemDir.prototype.getDirectoryHandle = async function (n, o) { return this.get(n, o, MemDir, "directory"); }; MemDir.prototype.getFileHandle = async function (n, o) { return this.get(n, o, MemFile, "file"); };
	MemDir.prototype.removeEntry = async function (n) { if (!this.m.delete(n)) throw err("NotFoundError"); };

	function say(e) { var n = e && e.name; return n === "NotFoundError" ? "It is not there any more." : n === "NotAllowedError" || n === "SecurityError" ? "The browser did not allow it." : n === "NoModificationAllowedError" ? "Another program or tab is using it." : n === "QuotaExceededError" ? "The disk is full." : e && e.message || "It did not work."; }
	function parts(p) { return p.split("/").filter(Boolean); }
	function rootOf(p) { var r = roots.find(function (x) { return x.n === parts(p)[0]; }); if (!r) throw new Error("Open that folder again first."); return r; }
	async function dirOf(p, make) { var h = rootOf(p).h, l = parts(p).slice(1); for (var i = 0; i < l.length; i++) h = await h.getDirectoryHandle(l[i], make ? { create: true } : undefined); return h; }
	async function get(p) { var l = parts(p); if (l.length < 2) return rootOf(p).h; var d = await dirOf(L.parent(p)), n = l[l.length - 1]; try { return await d.getFileHandle(n); } catch (e) { if (e.name !== "TypeMismatchError") throw e; return d.getDirectoryHandle(n); } }
	async function names(d) { var o = []; for await (var x of d.entries()) o.push(x[0]); return o; }
	async function may(p) { var r = rootOf(p); if (r.ro) throw new Error("This folder can only be looked at in this browser."); if (r.h.requestPermission && await r.h.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("The browser needs your yes to change things in this folder."); }
	async function item(n, h) { var it = { n: n, d: h.kind === "directory" }; if (L.hidden(n, "/x", "mac", "")) it.h = 1; if (!it.d) try { var f = await h.getFile(); it.s = f.size; it.m = f.lastModified; } catch (e) { it.bad = 1; } return it; }
	function stopped() { return Object.assign(new Error("Stopped."), { stopped: true }); }
	async function job(id, fn) { var j = jobs[id] = {}; try { return await fn(j); } finally { delete jobs[id]; } }
	async function copy(h, to, n, j) {   /* n is free in "to" */
		if (j.stop) throw stopped(); if (h.kind === "directory") { var d = await to.getDirectoryHandle(n, { create: true }); for await (var x of h.entries()) await copy(x[1], d, x[0], j); return; }
		var f = await h.getFile(), g = await to.getFileHandle(n, { create: true }), w = await g.createWritable(), C = 16777216;
		try { for (var a = 0; a < f.size || !a; a += C) { if (j.stop) throw stopped(); await w.write(f.size > C ? f.slice(a, a + C) : f); j.bytes += Math.min(C, f.size - a); j.tick(); if (!f.size) break; } await w.close(); } catch (e) { try { await w.abort(); } catch (x) {} throw e; }
		if ((await g.getFile()).size !== f.size) throw new Error("The copy is not complete."); j.files++;
	}
	async function copyNew(h, to, n, j) { if ((await names(to)).some(function (x) { return L.fold(x) === L.fold(n); })) throw new Error("Something with this name is there already."); try { await copy(h, to, n, j); } catch (e) { try { await to.removeEntry(n, { recursive: true }); } catch (x) {} throw e; } }
	async function move(p, to, n, j) {   /* copied and checked first, then the old one goes */
		var h = await get(p), from = await dirOf(L.parent(p)); await copyNew(h, to, n, j); await from.removeEntry(L.base(p), { recursive: true });
	}
	function idle() { return { bytes: 0, files: 0, tick: function () {} }; }
	async function bin(p) {
		var l = parts(p); if (l.length < 2) throw new Error("This is the folder you opened."); if (l[1] === BIN) throw new Error("It is in the folder for deleted things already. Empty that one with your computer's own file program.");
		await may(p); var d = await rootOf(p).h.getDirectoryHandle(BIN, { create: true }), n = L.free(l[l.length - 1], L.setOf(await names(d)), (await get(p)).kind === "directory"); await move(p, d, n, idle()); return "/" + l[0] + "/" + BIN + "/" + n;
	}
	function db(fn) { return new Promise(function (a) { try { var q = indexedDB.open(DB, 1); q.onupgradeneeded = function () { q.result.createObjectStore("r"); }; q.onerror = function () { a(null); }; q.onsuccess = function () { var t = q.result.transaction("r", "readwrite"), x = fn(t.objectStore("r")); t.oncomplete = function () { a(x && x.result); q.result.close(); }; t.onerror = function () { a(null); q.result.close(); }; }; } catch (e) { a(null); } }); }
	function keep() { return db(function (s) { return s.put(roots.filter(function (r) { return r.h.requestPermission; }).map(function (r) { return { n: r.n, h: r.h }; }), "roots"); }); }
	function add(h, ro) { var n = L.free(h.name || "Folder", L.setOf(roots.map(function (r) { return r.n; })), true); roots.push({ n: n, h: h, ro: !!ro }); return "/" + n; }
	function tell(v) { subs.forEach(function (f) { f(v); }); }
	async function look(h, p, j, each) { for await (var x of h.entries()) { if (j.stop) throw stopped(); await each(x[0], x[1], p); if (x[1].kind === "directory") await look(x[1], p + "/" + x[0], j, each); } }

	window.MESFilesWeb = {
		web: true, full: !!window.showDirectoryPicker, BIN: BIN, on: function (f) { subs.push(f); }, say: say, readOnly: function (p) { try { return rootOf(p).ro; } catch (e) { return true; } },
		start: async function () { var l = await db(function (s) { return s.get("roots"); }); (l || []).forEach(function (r) { if (r.h && r.h.entries) roots.push(r); }); return this.info(); },
		info: function () { return { os: /Win/.test(navigator.platform) ? "win" : "mac", home: "", bin: "“" + BIN + "” folder", disks: [], places: roots.map(function (r) { return { n: r.n, p: "/" + r.n, i: r.demo ? "🧪" : "📂", x: 1 }; }) }; },
		pick: async function () {
			if (window.showDirectoryPicker) { var h; try { h = await window.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { if (e.name === "AbortError") return ""; throw e; } return this.addHandle(h); }
			return new Promise(function (a) { var i = document.createElement("input"); i.type = "file"; i.webkitdirectory = true; i.multiple = true; i.oncancel = function () { a(""); }; i.onchange = function () { a(i.files.length ? window.MESFilesWeb.addList(i.files) : ""); }; i.click(); });
		},
		addHandle: async function (h) { for (var i = 0; i < roots.length; i++) if (roots[i].h.isSameEntry && await roots[i].h.isSameEntry(h)) return "/" + roots[i].n; var p = add(h); await keep(); return p; },
		addList: function (files) { var top = null; [].forEach.call(files, function (f) { var l = (f.webkitRelativePath || f.name).split("/"), d; if (!top) top = new MemDir(l.length > 1 ? l[0] : "Files"); d = top; l.slice(1, -1).forEach(function (n) { d = d.get(n, { create: true }, MemDir, "directory"); }); d.m.set(l[l.length - 1], new MemFile(l[l.length - 1], f)); }); return add(top, true); },
		forget: async function (p) { roots = roots.filter(function (r) { return "/" + r.n !== p; }); await keep(); },
		demo: function (tree) { var old = roots.find(function (r) { return r.demo; }); if (old) return "/" + old.n; var top = new MemDir("Example"); (function fill(d, t) { Object.keys(t).forEach(function (n) { var v = t[n]; if (v instanceof Blob) { d.m.set(n, new MemFile(n, v)); } else { var x = new MemDir(n); d.m.set(n, x); fill(x, v); } }); })(top, tree); var p = add(top); roots[roots.length - 1].demo = true; return p; },
		list: async function (p) { var r = rootOf(p); if (r.h.queryPermission && await r.h.queryPermission({ mode: "readwrite" }) !== "granted" && await r.h.requestPermission({ mode: "readwrite" }) !== "granted") throw new Error("The browser needs your yes to open this folder again."); var d = await dirOf(p), o = []; for await (var x of d.entries()) o.push(item(x[0], x[1])); return { path: "/" + parts(p).join("/"), items: await Promise.all(o) }; },
		watch: function () {}, stop: function (id) { if (jobs[id]) jobs[id].stop = true; },
		where: async function (p) { return { dir: (await get(p)).kind === "directory", p: p }; },
		size: function (id, p) { return job(id, async function (j) { var h = await get(p), o = { s: 0, f: 0, d: 0, closed: 0 }; if (h.kind === "file") return { s: (await h.getFile()).size, f: 1, d: 0 }; await look(h, p, j, async function (n, x) { if (x.kind === "directory") o.d++; else try { o.s += (await x.getFile()).size; o.f++; } catch (e) { o.closed++; } }); return o; }); },
		search: function (id, p, q, hid) { return job(id, async function (j) { var m = L.matcher(q), n = 0, looked = 0, full = false; try { await look(await dirOf(p), p, j, async function (name, h, d) { looked++; if (!hid && /(^|\/)\./.test(d + "/" + name)) return; var it = await item(name, h); if (m(it)) { it.in = d; n++; tell({ found: id, items: [it], looked: looked }); if (n >= 3000) j.stop = full = true; } }); } catch (e) { if (!e.stopped) throw e; } return { n: n, looked: looked, full: full, closed: 0 }; }); },
		thumb: async function (p, s) { var h = await get(p), k = L.kind({ n: L.base(p) }); if (k !== "image" || h.kind !== "file") return ""; var f = await h.getFile(); if (f.size > 4e7) return ""; try { var u = URL.createObjectURL(f), i = new Image(); i.src = u; await i.decode(); var c = document.createElement("canvas"), z = Math.min(1, s / Math.max(i.naturalWidth || s, i.naturalHeight || s)); c.width = Math.max(1, (i.naturalWidth || s) * z); c.height = Math.max(1, (i.naturalHeight || s) * z); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); return c.toDataURL("image/webp", .8); } catch (e) { return ""; } },
		text: async function (p) { var f = await (await get(p)).getFile(), b = new Uint8Array(await f.slice(0, 200000).arrayBuffer()); if (b.subarray(0, 4000).indexOf(0) >= 0) return null; return { t: new TextDecoder().decode(b), more: f.size > 200000 }; },
		view: async function (p) { var f = await (await get(p)).getFile(), u = URL.createObjectURL(f); views.push(u); if (views.length > 30) URL.revokeObjectURL(views.shift()); return { url: u, type: f.type }; },
		file: async function (p) { return (await get(p)).getFile(); },
		make: async function (dir, name, folder) { var e = L.badName(name); if (e) throw new Error(e); await may(dir); var d = await dirOf(dir), n = L.free(name, L.setOf(await names(d)), folder); if (folder) await d.getDirectoryHandle(n, { create: true }); else await d.getFileHandle(n, { create: true }); return { n: n, p: dir + "/" + n }; },
		rename: async function (dir, list) {
			await may(dir); list = list.filter(function (x) { return x[0] !== x[1]; }); var d = await dirOf(dir), all = await names(d), src = L.setOf(list.map(function (x) { return x[0]; })), stay = L.setOf(all.filter(function (n) { return !src[L.fold(n)]; })), to = Object.create(null), done = [];
			list.forEach(function (x) { var e = L.badName(x[1]); if (e) throw new Error("“" + x[1] + "”: " + e); if (stay[L.fold(x[1])] || to[L.fold(x[1])]) throw new Error("“" + x[1] + "” is there already."); to[L.fold(x[1])] = 1; });
			async function go(a, b) { await move(dir + "/" + a, d, b, idle()); done.push([b, a]); }
			try { for (var i = 0; i < list.length; i++) if (src[L.fold(list[i][1])]) await go(list[i][0], ".mes-files-part-" + i); for (i = 0; i < list.length; i++) await go(src[L.fold(list[i][1])] ? ".mes-files-part-" + i : list[i][0], list[i][1]); }
			catch (e) { var why = say(e); while (done.length) { var u = done.pop(); try { await move(dir + "/" + u[0], d, u[1], idle()); } catch (x) {} } throw new Error(why + " Nothing was renamed."); }
			return list.map(function (x) { return { from: dir + "/" + x[0], to: dir + "/" + x[1] }; });
		},
		put: function (id, from, dir, cp, how) { return job(id, async function (j) {
			await may(dir); if (!cp) for (var i = 0; i < from.length; i++) await may(from[i]); var d = await dirOf(dir), items = [], failed = [], made = [], last = 0;
			for (i = 0; i < from.length; i++) try { var h = await get(from[i]); if (parts(from[i]).length < 2) throw new Error("This is the folder you opened."); if (h.kind === "directory" && (dir + "/").indexOf(from[i] + "/") === 0) throw new Error("A folder can't go into itself."); items.push({ n: h.name || L.base(from[i]), d: h.kind === "directory", p: from[i], h: h }); } catch (e) { failed.push([from[i], say(e)]); }
			var own = items.filter(function (x) { return L.parent(x.p) === dir; }), rest = items.filter(function (x) { return L.parent(x.p) !== dir; }), there = await names(d), a = L.plan(rest, there, how); if (a.ask) return { ask: a.ask };
			var todo = a.put.map(function (x) { x.it = rest[x.i]; return x; }); if (cp && own.length) L.plan(own, there.concat(todo.map(function (x) { return x.to; })), "both").put.forEach(function (x) { x.it = own[x.i]; todo.push(x); });
			j.bytes = 0; j.files = 0; j.tick = function () { if (Date.now() - last > 120) { last = Date.now(); tell({ job: id, files: j.files, bytes: j.bytes, done: made.length, of: todo.length }); } };
			for (i = 0; i < todo.length && !j.stop; i++) { var x = todo[i], to = dir + "/" + x.to; try { if (x.replace) { if ((x.it.p + "/").indexOf(to + "/") === 0) throw new Error("What it would replace holds this one."); var old = there.find(function (n) { return L.fold(n) === L.fold(x.to); }); await bin(dir + "/" + old); } if (cp) await copyNew(x.it.h, d, x.to, j); else await move(x.it.p, d, x.to, j); made.push({ from: x.it.p, to: to, copy: !!cp, rep: !!x.replace }); j.tick(); } catch (e) { if (e.stopped) break; failed.push([x.it.p, say(e)]); } }
			return { made: made, failed: failed, skipped: a.skipped, stopped: j.stop, left: 0 };
		}); },
		add: async function (files, dir) { await may(dir); var d = await dirOf(dir), made = [], failed = []; for (var i = 0; i < files.length; i++) try { var n = L.free(files[i].name, L.setOf(await names(d))); await copyNew(new MemFile(n, files[i]), d, n, idle()); made.push({ from: "", to: dir + "/" + n, copy: true }); } catch (e) { failed.push([files[i].name, say(e)]); } return { made: made, failed: failed }; },
		back: async function (list) { var made = [], failed = []; for (var i = 0; i < list.length; i++) try { await may(list[i].from); await move(list[i].to, await dirOf(L.parent(list[i].from)), L.base(list[i].from), idle()); made.push(list[i]); } catch (e) { failed.push([list[i].to, say(e)]); } return { made: made, failed: failed }; },
		trash: async function (list) { var done = [], failed = [], moved = []; for (var i = 0; i < list.length; i++) try { moved.push({ from: list[i], to: await bin(list[i]) }); done.push(list[i]); } catch (e) { failed.push([list[i], say(e)]); } return { done: done, failed: failed, moved: moved }; },
		clip: function () {}, runs: function () { return Promise.resolve(false); }
	};
})();

/* MES Files. F = where the files are: the desktop program (MESDesk, desktop-shell/src/files.js) or the browser (web.js). Names come from the disk: always through esc(). */
(function () {
	"use strict";
	var $ = function (i) { return document.getElementById(i); }, L = window.MESFilesLib, W = window.MESFilesWeb, D = window.MESDesk, KEY = "mes-files-v1", MAX = 2000;
	var F = D ? { on: function (f) { D.bridge.onFiles(f); }, say: function (e) { return e && e.message || String(e); }, readOnly: function () { return false; } } : W;
	if (D) ["start", "disks", "list", "watch", "stop", "open", "show", "term", "trashcan", "allow", "where", "size", "search", "thumb", "text", "view", "look", "make", "rename", "put", "back", "trash", "clip", "drag", "runs"].forEach(function (n) { F[n] = function () { return D.call.apply(null, ["files", n].concat([].slice.call(arguments))); }; });
	var S = { view: "list", sort: "name", desc: false, two: false, info: true, hidden: false, mixed: false, ask: true, pins: [], tabs: [], tab: 0, fs: 14 }, I = { places: [], disks: [], os: "mac", bin: "Trash" }, tabs = [], cur = 0, clip = null, dragging = null, undos = [], ids = 0, running = null, thumbs = new Map(), touch = window.matchMedia && matchMedia("(hover: none)").matches, small = window.matchMedia ? matchMedia("(max-width: 760px)") : { matches: false }, busyN = 0;
	try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
	function save() { S.tabs = tabs.map(function (t) { return t.p.map(function (p) { return p.path; }); }); S.tab = cur; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }).replace(/[\u202a-\u202e\u2066-\u2069]/g, "\ufffd"); }
	function N(n) { return Number(n).toLocaleString(); }
	function sz(b) { return L.size(b, I.os === "win"); }
	function many(n, a, b) { return N(n) + " " + (n === 1 ? a : b); }
	function toast(t, act, fn) { var e = $("fx-toast"); e.innerHTML = "<span>" + esc(t) + "</span>" + (act ? "<button type='button'>" + esc(act) + "</button>" : ""); if (act) e.lastChild.onclick = function () { e.classList.remove("on"); fn(); }; e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove("on"); }, act ? 9000 : 4500); }
	function oops(e) { toast(F.say(e)); }

	/* ---------- tabs and panes ---------- */
	function pane(path) { return { path: path || "", hist: [], at: -1, items: [], show: [], sel: new Set(), cur: -1, anchor: -1, q: "", sizes: null, find: null, err: "", el: null, more: MAX }; }
	function T() { return tabs[cur]; }
	function P() { var t = T(); return t && t.p[Math.min(t.on || 0, t.p.length - 1)]; }
	function other() { var t = T(); return t && t.p.length > 1 ? t.p[t.on ? 0 : 1] : null; }
	function each(fn) { tabs.forEach(function (t) { t.p.forEach(fn); }); }
	function full(p, it) { return it.in ? L.join(it.in, it.n) : L.join(p.path, it.n); }
	function picked(p) { p = p || P(); return p ? p.show.filter(function (x) { return p.sel.has(full(p, x)); }) : []; }
	function paths(p) { p = p || P(); return picked(p).map(function (x) { return full(p, x); }); }
	/* a newer look at the same pane (the folder changed meanwhile) takes over: whoever waits, waits for that one */
	function go(p, path, how) { return p.busy = go1(p, path, how); }
	async function go1(p, path, how) {
		if (!path) { p.path = ""; p.items = []; p.err = ""; draw(); return; } var n = p.load = (p.load || 0) + 1; if (how !== "same") { stopFind(p); p.q = ""; p.sizes = null; p.more = MAX; }
		try { var r = await F.list(path); if (p.load !== n) return p.busy; if (how !== "same") { p.sel.clear(); p.cur = -1; p.anchor = -1; } if (how !== "hist" && how !== "same" && p.hist[p.at] !== r.path) { p.hist = p.hist.slice(0, p.at + 1).concat(r.path); p.at = p.hist.length - 1; } p.path = r.path; p.items = r.items; p.free = r.free; p.err = ""; p.ro = F.readOnly(r.path); }
		catch (e) { if (p.load !== n) return p.busy; if (how === "same" && !/not there/.test(F.say(e))) return; p.path = path; p.items = []; p.err = F.say(e); if (how !== "hist" && p.hist[p.at] !== path) { p.hist = p.hist.slice(0, p.at + 1).concat(path); p.at = p.hist.length - 1; } }
		sift(p); save(); watch(); draw();
	}
	function watch() { var l = []; tabs.forEach(function (t) { t.p.forEach(function (p) { if (p.path && !p.err) l.push(p.path); }); }); F.watch(l); }
	function refresh(dirs) { var a = []; each(function (p) { if (p.path && (!dirs || dirs.some(function (d) { return L.fold(d) === L.fold(p.path); }))) a.push(go(p, p.path, "same")); }); return Promise.all(a); }
	function sift(p) {
		var l = p.find ? p.find.items : p.items, m = L.matcher(p.q); l = l.filter(function (x) { return (S.hidden || !x.h) && !/^\.mes-files-part-/.test(x.n) && (p.find || m(x)); });
		p.show = L.sort(l, S.sort, S.desc, S.mixed, p.sizes); var live = new Set(p.show.map(function (x) { return full(p, x); })); p.sel.forEach(function (x) { if (!live.has(x)) p.sel.delete(x); }); if (p.cur >= p.show.length) p.cur = p.show.length - 1;
	}
	function newTab(path) { tabs.push({ p: [pane()].concat(S.two && !small.matches ? [pane()] : []), on: 0 }); cur = tabs.length - 1; T().p.forEach(function (p) { go(p, path || startPath()); }); draw(); }
	function startPath() { var d = I.places.find(function (x) { return x.id === "documents"; }) || I.places[0]; return P() && P().path || d && d.p || ""; }
	function closeTab(i) { if (tabs.length < 2) return; tabs.splice(i, 1); if (cur >= tabs.length || cur > i) cur--; save(); watch(); draw(); }
	function two(on) { S.two = on; tabs.forEach(function (t) { if (on && t.p.length < 2) { var n = pane(); t.p.push(n); go(n, t.p[0].path); } else if (!on && t.p.length > 1) { t.p = [t.p[t.on || 0]]; t.on = 0; } }); save(); draw(); }

	/* ---------- drawing ---------- */
	function draw() { if (!T()) return; drawTabs(); drawPanes(); drawSide(); drawActs(); drawInfo(); drawBar(); }
	function drawBar() {
		[].forEach.call(document.querySelectorAll("#fx-bar [data-c=list],#fx-bar [data-c=grid]"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-c") === S.view)); });
		$("fx-two").setAttribute("aria-pressed", String(S.two)); $("fx-infob").setAttribute("aria-pressed", String(S.info)); $("fx-undo").disabled = !undos.length; $("fx-undo").title = undos.length ? "Undo: " + undos[undos.length - 1].say : "Undo"; $("fx-app").classList.toggle("no-info", !S.info); $("fx-app").style.fontSize = S.fs + "px";
	}
	function drawTabs() { var t = $("fx-tabs"); t.hidden = tabs.length < 2; t.innerHTML = tabs.length < 2 ? "" : tabs.map(function (x, i) { var n = L.base(x.p[x.on || 0].path || "New"); return "<span class='fx-tab" + (i === cur ? " on" : "") + "'><button type='button' role='tab' aria-selected='" + (i === cur) + "' data-tab='" + i + "'>" + esc(n) + "</button><button type='button' class='fx-x' data-close='" + i + "' aria-label='Close " + esc(n) + "'>×</button></span>"; }).join("") + "<button type='button' class='fx-b' data-c='tab' title='New tab'>+</button>"; }
	function drawSide() {
		var p = P(), at = p ? p.path : "", line = function (x, more) { return "<div class='fx-pl" + (L.fold(x.p) === L.fold(at) ? " on" : "") + "' data-drop='" + esc(x.p) + "'><button type='button' data-go='" + esc(x.p) + "' title='" + esc(x.p) + "'><i>" + x.i + "</i><span>" + esc(x.n) + "</span></button>" + (more || "") + "</div>"; }, h = "";
		if (S.pins.length) h += "<h3>Pinned</h3>" + S.pins.map(function (x) { return line({ p: x, n: L.base(x), i: "📌" }, "<button type='button' class='fx-x' data-unpin='" + esc(x) + "' title='Take off this list' aria-label='Unpin " + esc(L.base(x)) + "'>×</button>"); }).join("");
		if (I.places.length) h += "<h3>" + (F.web ? "Opened folders" : "Places") + "</h3>" + I.places.map(function (x) { return line(x, x.x ? "<button type='button' class='fx-x' data-forget='" + esc(x.p) + "' title='Take off this list (nothing is deleted)' aria-label='Close " + esc(x.n) + "'>×</button>" : ""); }).join("");
		if (F.web) h += "<button type='button' class='fx-b fx-wide' data-c='pick'>+ Open a folder…</button>";
		if (I.disks.length) h += "<h3>Disks</h3>" + I.disks.map(function (d) { var u = Math.round((1 - d.free / d.total) * 100); return line({ p: d.p, n: d.n, i: "💽" }, d.ro ? "" : "<div class='fx-room' title='" + u + "% used'><b style='width:" + u + "%'" + (u > 90 ? " class='hot'" : "") + "></b></div><small>" + esc(sz(d.free)) + " free of " + esc(sz(d.total)) + "</small>"); }).join("");
		if (D) h += "<div class='fx-pl'><button type='button' data-c='trashcan'><i>🗑️</i><span>" + esc(I.bin) + "</span></button></div>"; $("fx-side").innerHTML = h;
	}
	function crumbs(p) { var home = I.home && L.within(I.home, p.path, I.os === "win") ? I.home : "", c = L.crumbs(p.path); if (home) { var k = L.crumbs(home).length; c = [{ n: "🏠", p: home, t: "Home" }].concat(c.slice(k)); } else if (F.web) c = c.slice(1); else if (c[0] && c[0].n === "/") c[0] = { n: "💽", p: "/", t: "This computer" }; return c.map(function (x, i) { return "<button type='button' data-go='" + esc(x.p) + "' data-drop='" + esc(x.p) + "' title='" + esc(x.t || x.p) + "'" + (i === c.length - 1 ? " aria-current='page'" : "") + ">" + esc(x.n) + "</button>"; }).join("<i>›</i>"); }
	function drawPanes() {
		var t = T(), box = $("fx-panes"); if (box.children.length !== t.p.length || t.p.some(function (p, i) { return p.el !== box.children[i]; })) { box.textContent = ""; t.p.forEach(function (p, i) {
			var e = document.createElement("section"); e.className = "fx-pane"; e.setAttribute("data-pane", i); e.innerHTML = "<div class='fx-head'><button type='button' class='fx-b' data-c='back' title='Back'>←</button><button type='button' class='fx-b' data-c='next' title='Forward'>→</button><button type='button' class='fx-b' data-c='up' title='Up one folder'>↑</button><div class='fx-crumbs' title='Click beside the names to type a path'></div><input class='fx-path' type='text' spellcheck='false' aria-label='Path' hidden><input class='fx-q' type='search' placeholder='Search' aria-label='Search in this folder and below' spellcheck='false' title='Words, *.jpg, >100mb, <1mb, kind:video'></div><div class='fx-note' hidden></div><div class='fx-list' tabindex='0' role='listbox' aria-multiselectable='true'></div>"; p.el = e; box.append(e); }); }
		box.classList.toggle("is-two", t.p.length > 1); t.p.forEach(function (p) { drawPane(p); });
	}
	function drawPane(p) {
		if (!p.el) return; var e = p.el, q = function (s) { return e.querySelector(s); }, list = q(".fx-list"), top = list.scrollTop; e.classList.toggle("on", p === P()); q(".fx-crumbs").innerHTML = p.path ? crumbs(p) : ""; q(".fx-crumbs").scrollLeft = 1e5; q("[data-c=back]").disabled = p.at < 1; q("[data-c=next]").disabled = p.at >= p.hist.length - 1; q("[data-c=up]").disabled = !up(p); if (document.activeElement !== q(".fx-q")) q(".fx-q").value = p.q; q(".fx-q").hidden = !p.path;
		var n = q(".fx-note"), f = p.find; n.hidden = !f; if (f) n.innerHTML = "<span>" + (f.end ? many(p.show.length, "thing", "things") + " found" + (f.end.full ? " (the first 3,000)" : "") + (f.end.closed ? ". " + many(f.end.closed, "folder", "folders") + " could not be read" : "") : "Searching… " + N(f.looked) + " looked at, " + N(f.items.length) + " found") + "</span><button type='button' class='fx-b' data-c='" + (f.end ? "find-off" : "find-stop") + "'>" + (f.end ? "Back to the folder" : "Stop") + "</button>";
		var g = S.view === "grid"; list.className = "fx-list " + (g ? "fx-grid" : "fx-rows") + (p.sizes ? " has-sizes" : "");
		if (!p.path) { list.innerHTML = welcome(); return; }
		if (p.err) { list.innerHTML = "<div class='fx-empty'><b>" + esc(p.err) + "</b><span>" + (F.web ? "" : "On a Mac you can allow MES Files to see everything in System Settings.") + "</span><div><button type='button' class='tu-btn' data-c='again'>Try again</button>" + (D && D.mac ? " <button type='button' class='tu-btn tu-btn--ghost' data-c='allow'>Open System Settings</button>" : "") + "</div></div>"; return; }
		var h = g ? "" : "<div class='fx-tr fx-th'>" + [["name", "Name"], ["m", "Changed"], ["s", "Size"], ["kind", "Kind"]].map(function (x) { return "<button type='button' data-sort='" + x[0] + "'" + (S.sort === x[0] ? " aria-pressed='true'" : "") + ">" + x[1] + (S.sort === x[0] ? S.desc ? " ▾" : " ▴" : "") + "</button>"; }).join("") + "</div>", now = Date.now(), cutting = clip && clip.cut ? new Set(clip.list) : null;
		h += p.show.slice(0, p.more).map(function (x, i) {
			var a = full(p, x), dir = x.d && !x.pk, s = dir ? p.sizes && p.sizes[x.n] != null ? sz(p.sizes[x.n]) : p.sizes ? "…" : "" : sz(x.s), k = L.kind(x), on = p.sel.has(a), pic = thumbs.get(a + "|" + x.m), th = "<span class='fx-ic" + (pic ? " pic" : "") + "' data-th='" + i + "'>" + (pic ? "<img alt='' src='" + pic + "'>" : L.icon(x)) + "</span>";
			return "<div class='fx-it" + (g ? "" : " fx-tr") + (on ? " on" : "") + (x.h ? " hid" : "") + (cutting && cutting.has(a) ? " cut" : "") + (i === p.cur ? " cur" : "") + "' role='option' aria-selected='" + on + "' draggable='true' data-i='" + i + "'" + (dir ? " data-drop='" + esc(a) + "'" : "") + "><span class='fx-nm'><button type='button' class='fx-ck' tabindex='-1' aria-label='Choose " + esc(x.n) + "'></button>" + th + "<span class='fx-n' title='" + esc(x.n) + "'>" + esc(x.n) + (x.l ? " <em title='A link to another place'>↗</em>" : "") + (x.cl ? " <em title='Only in the cloud'>☁︎</em>" : "") + (x.bad ? " <em title='It can not be read'>⚠︎</em>" : "") + (x.in ? "<small>" + esc(L.base(x.in)) + "</small>" : "") + "</span></span>" + (g ? "<small class='fx-gs'>" + esc(s || (dir ? "Folder" : "")) + "</small>" : "<span class='fx-m'>" + esc(L.when(x.m, now)) + "</span><span class='fx-s'>" + esc(s) + "</span><span class='fx-k'>" + esc(L.kindName(x)) + "</span>") + "</div>";
		}).join("");
		if (p.show.length > p.more) h += "<div class='fx-empty'><button type='button' class='tu-btn' data-c='rest'>Show " + N(p.show.length - p.more) + " more</button></div>"; if (!p.show.length) h += "<div class='fx-empty'><b>" + (p.q ? f && !f.end ? "Searching…" : "Nothing found" : "This folder is empty") + "</b>" + (!p.q && p.items.length ? "<span>" + many(p.items.length, "hidden thing", "hidden things") + "</span>" : "") + "</div>";
		list.innerHTML = h; list.scrollTop = top; pictures(p, list);
	}
	function welcome() { return "<div class='fx-hello'><div class='fx-big'>🗂️</div><h2>Open a folder to tidy it up</h2><p>" + (W.full ? "Your files stay on this computer. Nothing is uploaded, and nothing changes until you do something." : touch ? "Browsers on phones and tablets don't let a page into your folders. Try the example here, and use the page on a computer." : "This browser can show a folder but not change it. Use Chrome, Edge or Brave to move and rename things.") + "</p><div class='fx-hb'><button type='button' class='tu-btn tu-btn--primary' data-c='pick'>Open a folder…</button> <button type='button' class='tu-btn' data-c='demo'>Try an example</button></div><p class='tu-note'>You can also drop a folder here.</p></div>"; }
	var seen = window.IntersectionObserver ? new IntersectionObserver(function (l) { l.forEach(function (x) { if (x.isIntersecting) { seen.unobserve(x.target); wanted.push(x.target); } }); pump(); }, { rootMargin: "150px" }) : null, wanted = [], pumping = 0;
	function pictures(p, list) { if (!seen) return; [].forEach.call(list.querySelectorAll(".fx-ic:not(.pic)"), function (e) { var x = p.show[+e.getAttribute("data-th")], k = L.kind(x); if (x.cl || x.bad || (S.view === "list" && k !== "image") || !(k === "image" || (D && /^(video|pdf|doc|sheet|slides)$/.test(k)))) return; e.p = p; e.key = full(p, x) + "|" + x.m; e.path = full(p, x); seen.observe(e); }); }
	function pump() { while (pumping < 4 && wanted.length) (function (e) { if (!e.isConnected) return; pumping++; F.thumb(e.path, 192).then(function (u) { if (u) { thumbs.set(e.key, u); if (thumbs.size > 1500) thumbs.delete(thumbs.keys().next().value); if (e.isConnected) { e.innerHTML = "<img alt='' src='" + u + "'>"; e.classList.add("pic"); } } }, function () {}).then(function () { pumping--; pump(); }); })(wanted.shift()); }
	function paint(p) { [].forEach.call(p.el.querySelectorAll(".fx-it"), function (e) { var i = +e.getAttribute("data-i"), on = p.sel.has(full(p, p.show[i])); e.classList.toggle("on", on); e.setAttribute("aria-selected", String(on)); e.classList.toggle("cur", i === p.cur); }); drawActs(); drawInfo(); }
	function drawActs() {
		var p = P(), l = picked(), a = $("fx-acts"), o = other(), h = ""; if (!p) return;
		if (l.length && !p.ro) h = [["open", "Open", l.length === 1], ["copy", "Copy", 1], ["cut", "Cut", 1], ["rename", l.length > 1 ? "Rename " + N(l.length) + "…" : "Rename…", 1], ["to-other", "Copy to the other side", o && o.path && !p.find], ["move-other", "Move to the other side", o && o.path && !p.find], ["trash", "🗑 " + (F.web ? "Delete" : I.bin), 1], ["none", "✕", 1]].filter(function (x) { return x[2]; }).map(function (x) { return "<button type='button' class='fx-b" + (x[0] === "trash" ? " fx-red" : "") + "' data-c='" + x[0] + "'" + (x[0] === "none" ? " title='Choose nothing' aria-label='Choose nothing'" : "") + ">" + esc(x[1]) + "</button>"; }).join("");
		if (clip && p.path && !p.ro && !p.find) h += "<button type='button' class='fx-b fx-go' data-c='paste'>Paste " + many(clip.list.length, "thing", "things") + " here</button>"; a.innerHTML = h; a.hidden = !h;
		if (running) return; var s = 0; l.forEach(function (x) { s += x.d ? p.sizes && p.sizes[x.n] || 0 : x.s || 0; }); $("fx-stat").innerHTML = !p.path ? "" : "<span>" + (l.length ? N(l.length) + " of " + N(p.show.length) + " chosen" + (s ? ", " + esc(sz(s)) : "") : many(p.show.length, "thing", "things")) + "</span>" + (p.free != null ? "<span>" + esc(sz(p.free)) + " free</span>" : "") + (p.ro ? "<span>Look only</span>" : "") + (!p.sizes && !p.find && p.show.some(function (x) { return x.d && !x.pk; }) ? "<button type='button' class='fx-lk' data-c='sizes'>Count folder sizes</button>" : "");
	}
	var infoN = 0; function drawInfo(force) {
		var e = $("fx-info"), p = P(), l = picked(); if (!S.info || !p || !p.path) { e.innerHTML = ""; e.key = ""; e.hidden = true; return; } e.hidden = false; var key = p.path + "|" + l.map(function (x) { return x.n + x.m + x.s; }).join("|"); if (key === e.key && !force) return; e.key = key; var n = ++infoN; stopSize();
		if (!l.length) { e.innerHTML = "<div class='fx-ph'>" + (touch ? "Tap the circle" : "Click a file") + " to see what is in it.</div>"; return; }
		if (l.length > 1) { var s = 0, d = 0; l.forEach(function (x) { if (x.d) d++; else s += x.s || 0; }); e.innerHTML = "<div class='fx-bigic'>🗂️</div><h3>" + many(l.length, "thing", "things") + "</h3><dl><dt>Files</dt><dd>" + N(l.length - d) + ", " + esc(sz(s)) + "</dd><dt>Folders</dt><dd>" + N(d) + "</dd></dl>"; return; }
		var x = l[0], a = full(p, x); e.innerHTML = "<div class='fx-pv' id='fx-pv'><div class='fx-bigic'>" + L.icon(x) + "</div></div><h3>" + esc(x.n) + "</h3><dl><dt>Kind</dt><dd>" + esc(L.kindName(x)) + "</dd><dt>Size</dt><dd id='fx-isz'>" + (x.d ? "…" : esc(sz(x.s)) + (x.s > 999 ? " <small>(" + N(x.s) + " bytes)</small>" : "")) + "</dd>" + (x.m ? "<dt>Changed</dt><dd>" + esc(L.when(x.m)) + "</dd>" : "") + (x.b ? "<dt>Made</dt><dd>" + esc(L.when(x.b)) + "</dd>" : "") + "<dt>Where</dt><dd class='fx-wh'>" + esc(x.in || p.path) + "</dd></dl>" + (F.web && !x.d ? "<button type='button' class='tu-btn tu-btn--ghost' data-c='save'>Save a copy…</button>" : "");
		if (x.d) { sizeId = "s" + ++ids; F.size(sizeId, a).then(function (r) { if (n === infoN && $("fx-isz")) $("fx-isz").innerHTML = esc(sz(r.s)) + " <small>(" + many(r.f, "file", "files") + ", " + many(r.d, "folder", "folders") + (r.closed ? ", " + N(r.closed) + " could not be read" : "") + ")</small>"; }, function () {}); }
		if (!x.d && !x.cl) preview($("fx-pv"), a, x, function () { return n === infoN; });
	}
	var sizeId = ""; function stopSize() { if (sizeId) F.stop(sizeId); sizeId = ""; }
	async function preview(box, a, x, live, big) {
		var k = L.kind(x), ex = L.ext(x.n), v; try {
			if (/^(image|video|audio)$/.test(k) && !/^(heic|heif|tiff?|psd|raw|cr2|cr3|nef|arw|dng|avi|wmv|flv|mpe?g|mts|trec|aiff?|wma|mid)$/.test(ex)) { v = await F.view(a); if (!live()) return; if (v) { var m = document.createElement(k === "image" ? "img" : k); if (k !== "image") m.controls = true; else m.alt = x.n; if (k !== "image") m.preload = "metadata"; m.src = v.url; m.onerror = function () { still(); }; box.textContent = ""; box.append(m); return; } }
			if (k === "pdf" && F.web && !touch) { v = await F.view(a); if (!live()) return; var f = document.createElement("iframe"); f.src = v.url; f.title = x.n; box.textContent = ""; box.append(f); return; }
			if (/^(text|code|file)$/.test(k) || /^(csv|tsv|svg)$/.test(ex)) { v = await F.text(a); if (!live()) return; if (v) { var t = document.createElement("pre"); t.textContent = (big ? v.t : v.t.slice(0, 8000)) + (v.more || !big && v.t.length > 8000 ? "\n…" : ""); box.textContent = ""; box.append(t); return; } }
		} catch (e) {} await still();
		async function still() { if (!D) return; var u = await F.thumb(a, big ? 1024 : 512).catch(function () { return ""; }); if (u && live()) box.innerHTML = "<img alt='' src='" + u + "'>"; }
	}

	/* ---------- windows of our own ---------- */
	function ask(o) {   /* {title, html, buttons: [[value, text, kind]], ready(dlg, close)} -> value or null */
		var d = $("fx-dlg"); if (d.open) d.close(); return new Promise(function (ok) { d.className = "fx-dlg" + (o.cls ? " " + o.cls : ""); d.innerHTML = "<form method='dialog'>" + (o.title ? "<h2>" + esc(o.title) + "</h2>" : "") + (o.html || "") + "<div class='fx-dbs'>" + o.buttons.map(function (b) { return "<button type='" + (b[2] === "main" ? "submit" : "button") + "' class='tu-btn" + (b[2] === "main" ? " tu-btn--primary" : " tu-btn--ghost") + "' data-v='" + b[0] + "'>" + esc(b[1]) + "</button>"; }).join("") + "</div></form>";
			var end = function (v) { d.onclose = null; if (d.open) d.close(); ok(v); focus(); }, vals = function (v) { return o.value ? v && o.value(d, v) : v || null; }; d.onclose = function () { if (!d.open) end(null); };   /* the event comes late: it may be the last window's */
			d.querySelector("form").onsubmit = function (e) { e.preventDefault(); var m = d.querySelector("[type=submit]"); if (m && !m.disabled) end(vals(m.getAttribute("data-v"))); };
			d.onclick = function (e) { var b = e.target.closest("button[type=button][data-v]"); if (b) end(vals(b.getAttribute("data-v"))); else if (e.target === d) end(null); }; d.showModal(); if (o.ready) o.ready(d, end); });
	}
	function focus() { var p = P(); if (p && p.el && !small.matches) p.el.querySelector(".fx-list").focus({ preventScroll: true }); }
	function problems(l, what) { if (!l || !l.length) return; if (l.length === 1) return toast("“" + L.base(l[0][0]) + "”: " + l[0][1]); return ask({ title: many(l.length, "thing was", "things were") + " not " + what, html: "<ul class='fx-ul'>" + l.slice(0, 50).map(function (x) { return "<li><b>" + esc(L.base(x[0])) + "</b> " + esc(x[1]) + "</li>"; }).join("") + "</ul>", buttons: [["ok", "OK", "main"]] }); }

	/* ---------- doing ---------- */
	function did(say, fn) { undos.push({ say: say, fn: fn }); if (undos.length > 50) undos.shift(); drawBar(); }
	async function undo() { var u = undos.pop(); if (!u) return; drawBar(); try { await u.fn(); } catch (e) { oops(e); } await refresh(); }
	function sel(p, list) { p.sel = new Set(list); sift(p); p.cur = p.show.findIndex(function (x) { return p.sel.has(full(p, x)); }); draw(); var e = p.el && p.el.querySelector(".fx-it.cur"); if (e) e.scrollIntoView({ block: "nearest" }); }
	async function put(from, dir, copy) {
		if (!from.length || !dir) return; if (running) return toast("Something is being copied already."); var id = "j" + ++ids, how, r; running = id; $("fx-stat").innerHTML = "<span>" + (copy ? "Copying…" : "Moving…") + "</span>";
		try { r = await F.put(id, from, dir, copy); if (r.ask) { running = null; how = await ask({ title: r.ask.length === 1 ? "“" + r.ask[0] + "” is there already" : N(r.ask.length) + " of these names are there already", html: (r.ask.length > 1 ? "<p class='fx-names'>" + esc(r.ask.slice(0, 8).join(", ")) + (r.ask.length > 8 ? " and " + N(r.ask.length - 8) + " more" : "") + "</p>" : "") + "<p>In: <b>" + esc(L.base(dir)) + "</b>. If you replace, the old one goes to the " + esc(I.bin) + ".</p>", buttons: [["both", "Keep both", "main"], ["replace", "Replace"], ["skip", "Skip"], ["", "Cancel"]] }); if (!how) { drawActs(); return; } running = id; r = await F.put(id, from, dir, copy, how); } }
		catch (e) { running = null; drawActs(); oops(e); return; } running = null; await refresh();
		var m = r.made || [], p = P(); if (m.length) {
			if (p && L.fold(p.path) === L.fold(dir)) sel(p, m.map(function (x) { return x.to; })); var word = (copy ? "Copied " : "Moved ") + (m.length === 1 ? "“" + L.base(m[0].to) + "”" : many(m.length, "thing", "things"));
			did(word, function () { return copy ? F.trash(m.map(function (x) { return x.to; })).then(function (q) { problems(q.failed, "undone"); toast("Undone. The copies are in the " + I.bin + "."); }) : F.back(m).then(function (q) { problems(q.failed, "moved back"); if (q.made.length) toast("Moved back."); }); });
			toast(word + " to “" + L.base(dir) + "”." + (r.stopped ? " Stopped before the rest." : "") + (r.left ? " " + many(r.left, "original", "originals") + " could not go to the " + I.bin + " and stayed." : "") + (r.skipped ? " " + N(r.skipped) + " skipped." : ""), "Undo", undo);
		} else if (r.stopped) toast("Stopped."); else if (!r.failed.length) toast(r.skipped ? "Nothing copied: the names were there already." : "It is there already."); problems(r.failed, copy ? "copied" : "moved");
	}
	async function trash() {
		var p = P(), l = paths(), n = picked(); if (!l.length) return; if (S.ask) { var v = await ask({ title: "Move " + (l.length === 1 ? "“" + n[0].n + "”" : many(l.length, "thing", "things")) + " to the " + I.bin + "?", html: "<p>" + (F.web ? "It is not deleted for good: it goes to a folder inside the one you opened." : "You can put " + (l.length === 1 ? "it" : "them") + " back from there.") + "</p><label class='fx-lab'><input type='checkbox' id='fx-noask'> Don't ask again</label>", buttons: [["yes", "Move to the " + (F.web ? "folder" : I.bin), "main"], ["", "Cancel"]], value: function (d, v) { if (v && d.querySelector("#fx-noask").checked) { S.ask = false; save(); } return v; } }); if (!v) return; }
		var i = p.cur; try { var r = await F.trash(l); if (r.moved && r.moved.length) did("Deleted", function () { return F.back(r.moved).then(function (q) { problems(q.failed, "put back"); }); }); await refresh(); if (p.show.length) { p.cur = Math.min(Math.max(i, 0), p.show.length - 1); drawPane(p); } if (r.done.length) toast(many(r.done.length, "thing", "things") + " moved to the " + I.bin + ".", r.moved ? "Undo" : "", undo); problems(r.failed, "moved"); } catch (e) { oops(e); } drawActs(); drawInfo();
	}
	async function make(folder) { var p = P(); if (!p || !p.path) return; var v = await ask({ title: folder ? "New folder" : "New text file", html: "<input class='tu-input' id='fx-name' type='text' spellcheck='false' aria-label='Name' value='" + (folder ? "New folder" : "New file.txt") + "'><p class='fx-err' id='fx-nerr'></p>", buttons: [["ok", "Make it", "main"], ["", "Cancel"]], ready: nameBox(folder), value: function (d, v) { return v && d.querySelector("#fx-name").value.trim(); } }); if (!v) return; try { var r = await F.make(p.path, v, folder); did("New " + (folder ? "folder" : "file"), function () { return F.trash([r.p]).then(function (q) { problems(q.failed, "undone"); }); }); await go(p, p.path, "same"); sel(p, [r.p]); } catch (e) { oops(e); } }
	function nameBox(folder, was) { return function (d) { var i = d.querySelector("#fx-name"), b = d.querySelector("[type=submit]"), go = function () { var e = L.badName(i.value.trim(), I.os === "win"); d.querySelector("#fx-nerr").textContent = e; b.disabled = !!e || i.value.trim() === was; }; i.oninput = go; go(); i.focus(); i.setSelectionRange(0, L.split(i.value, folder)[0].length); }; }
	async function rename() {
		var p = P(), l = picked(); if (!l.length) return; var dir = l[0].in || p.path; if (l.some(function (x) { return (x.in || p.path) !== dir; })) return toast("These are in different folders. Rename them folder by folder."); if (l.length > 1) return renameMany(p, l, dir); var x = l[0], v = await ask({ title: "Rename", html: "<input class='tu-input' id='fx-name' type='text' spellcheck='false' aria-label='New name' value='" + esc(x.n) + "'><p class='fx-err' id='fx-nerr'></p>", buttons: [["ok", "Rename", "main"], ["", "Cancel"]], ready: nameBox(x.d, x.n), value: function (d, v) { return v && d.querySelector("#fx-name").value.trim(); } });
		if (v) await names(p, dir, [[x.n, v]]);
	}
	async function names(p, dir, list) { try { var r = await F.rename(dir, list); did("New " + (r.length === 1 ? "name" : "names"), function () { return F.rename(dir, r.map(function (x) { return [L.base(x.to), L.base(x.from)]; })); }); if (p.find) { p.find.items.forEach(function (x) { var y = r.find(function (z) { return z.from === full(p, x); }); if (y) x.n = L.base(y.to); }); } await refresh([dir]); sel(p, r.map(function (x) { return x.to; })); toast(r.length === 1 ? "Renamed." : many(r.length, "thing", "things") + " renamed.", "Undo", undo); } catch (e) { oops(e); } }
	async function renameMany(p, l, dir) {
		var all = await F.list(dir).catch(function () { return p; }), mine = L.setOf(l.map(function (x) { return x.n; })), rest = all.items.map(function (x) { return x.n; }).filter(function (n) { return !mine[L.fold(n)]; }), out, f = function (id, lab, more) { return "<label>" + lab + "<input class='tu-input' id='fx-r" + id + "' type='text' spellcheck='false' autocomplete='off'" + (more || "") + "></label>"; };
		var v = await ask({ cls: "fx-dlg--big", title: "Rename " + N(l.length) + " things", html: "<div class='fx-rf'>" + f("find", "Find") + f("repl", "Replace with") + f("before", "Add before") + f("after", "Add after") + "<label>Letters<select class='tu-select' id='fx-rletters'><option value=''>As they are</option><option value='lower'>all small</option><option value='upper'>ALL BIG</option><option value='title'>Each Word Big</option></select></label><label>Numbers<select class='tu-select' id='fx-rnum'><option value=''>None</option><option value='before'>Before the name</option><option value='after'>After the name</option><option value='only'>Instead of the name</option></select></label>" + f("start", "First number", " value='1' inputmode='numeric'") + f("digits", "Digits", " value='2' inputmode='numeric'") + "</div><label class='fx-lab'><input type='checkbox' id='fx-rregex'> “Find” is a pattern (regular expression)</label><p class='fx-err' id='fx-nerr'></p><div class='fx-prev' id='fx-prev'></div>", buttons: [["ok", "Rename", "main"], ["", "Cancel"]], value: function (d, v) { return v && out; }, ready: function (d) {
			var g = function (i) { return d.querySelector("#fx-r" + i); }, go = function () { var num = g("num").value; g("start").parentNode.hidden = g("digits").parentNode.hidden = !num; out = L.renames(l, { find: g("find").value, repl: g("repl").value, before: g("before").value, after: g("after").value, letters: g("letters").value, num: num, start: parseInt(g("start").value, 10) || 0, digits: Math.min(9, parseInt(g("digits").value, 10) || 1), regex: g("regex").checked }, rest, I.os === "win"); d.querySelector("[type=submit]").disabled = !out.ok; d.querySelector("#fx-nerr").textContent = out.err; d.querySelector("#fx-prev").innerHTML = out.list.slice(0, 300).map(function (x) { return "<div" + (x.err ? " class='bad'" : x.same ? " class='same'" : "") + "><span>" + esc(x.from) + "</span><i>→</i><b>" + esc(x.to) + "</b>" + (x.err ? "<em>" + esc(x.err) + "</em>" : "") + "</div>"; }).join("") + (out.list.length > 300 ? "<div>and " + N(out.list.length - 300) + " more</div>" : ""); };
			d.oninput = go; go(); g("find").focus(); } });
		$("fx-dlg").oninput = null; if (v) await names(p, dir, v.list.filter(function (x) { return !x.same; }).map(function (x) { return [x.from, x.to]; }));
	}
	async function open(p, x) { var a = full(p, x); if (x.d && !x.pk) { if (x.in) p.find = null; return go(p, a); } if (F.web) return look(p, x); try { if (await F.runs(a)) { var v = await ask({ title: "Start “" + x.n + "”?", html: "<p>This file is a program or script. Only start it if you know where it comes from.</p>", buttons: [["yes", "Start it"], ["", "Cancel", "main"]] }); if (v !== "yes") return; } await F.open(a); } catch (e) { oops(e); } }
	async function look(p, x) { if (!x) return; if (x.d) return; if (D && D.mac && !D.bridge.test && !/^(image|text|code|audio|video)$/.test(L.kind(x))) return F.look(full(p, x)).catch(oops); var a = full(p, x); await ask({ cls: "fx-dlg--look", title: x.n, html: "<div class='fx-pv' id='fx-lk'><div class='fx-bigic'>" + L.icon(x) + "</div></div>", buttons: (F.web ? [["save", "Save a copy…"]] : [["open", "Open"]]).concat([["", "Close", "main"]]), ready: function (d, end) { preview(d.querySelector("#fx-lk"), a, x, function () { return d.open; }, true); d.onkeydown = function (e) { if (e.key === " " && !/^(VIDEO|AUDIO|BUTTON)$/.test(e.target.tagName)) { e.preventDefault(); end(null); } }; } }).then(function (v) { $("fx-dlg").onkeydown = null; if (v === "save") saveCopy(a, x.n); if (v === "open") open(p, x); }); }
	async function saveCopy(a, n) { try { var f = await F.file(a), u = URL.createObjectURL(f), l = document.createElement("a"); l.href = u; l.download = n; l.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); } catch (e) { oops(e); } }
	function up(p) { if (!p.path) return ""; var u = L.parent(p.path); return F.web && u === "/" ? "" : u; }
	async function sizes() { var p = P(); if (!p || p.sizes) return; var z = p.sizes = {}, l = p.items.filter(function (x) { return x.d && !x.pk; }); drawPane(p); for (var i = 0; i < l.length && p.sizes === z; i++) { try { z[l[i].n] = (await F.size("z" + ++ids, L.join(p.path, l[i].n))).s; } catch (e) { z[l[i].n] = -1; } if (i % 8 === 7 || i === l.length - 1) { sift(p); drawPane(p); drawActs(); } } }
	function stopFind(p) { clearTimeout(p.qt); if (p.find && !p.find.end) F.stop(p.find.id); p.find = null; }
	function search(p, q) { stopFind(p); p.q = q; sift(p); if (!q.trim()) { drawPane(p); drawActs(); return; } drawPane(p); p.qt = setTimeout(function () { var f = p.find = { id: "f" + ++ids, items: [], looked: 0, end: null }; drawPane(p); F.search(f.id, p.path, q, S.hidden).then(function (r) { if (p.find === f) { f.end = r; sift(p); drawPane(p); drawActs(); } }, function (e) { if (p.find === f) { f.end = {}; oops(e); drawPane(p); } }); }, 350); }
	F.on(function (v) {
		if (v.changed) return void refresh([v.changed]); if (v.found) each(function (p) { if (p.find && p.find.id === v.found) { p.find.items.push.apply(p.find.items, v.items); p.find.looked = v.looked; clearTimeout(p.ft); p.ft = setTimeout(function () { sift(p); drawPane(p); }, 120); } });
		if (v.job && v.job === running) $("fx-stat").innerHTML = "<span>" + N(v.done) + " of " + N(v.of) + " done, " + many(v.files, "file", "files") + ", " + esc(sz(v.bytes)) + "</span><progress max='" + v.of + "' value='" + v.done + "'></progress><button type='button' class='fx-b' data-c='stop'>Stop</button>";
	});

	/* ---------- commands ---------- */
	function pickClip(cut) { var l = paths(); if (!l.length) return false; clip = { list: l, cut: cut }; F.clip(l); each(function (p) { drawPane(p); }); drawActs(); toast((cut ? "Cut " : "Copied ") + many(l.length, "thing", "things") + ". Go to a folder and paste."); return true; }
	async function paste() { var p = P(); if (!clip || !p || !p.path) return; var c = clip; if (c.cut) clip = null; await put(c.list, p.path, !c.cut); }
	function set(k, v) { S[k] = v; save(); each(sift); draw(); }
	var CMD = {
		back: function () { var p = P(); if (p.at > 0) return go(p, p.hist[--p.at], "hist"); }, next: function () { var p = P(); if (p.at < p.hist.length - 1) return go(p, p.hist[++p.at], "hist"); }, up: function () { var p = P(), was = p.path, u = up(p); if (u) return go(p, u).then(function () { sel(p, [was]); }); },
		again: function () { return go(P(), P().path); }, refresh: function () { return refresh(); }, rest: function () { P().more += 5000; drawPane(P()); }, side: function () { $("fx-app").classList.toggle("side-on"); }, "new-folder": function () { return make(true); }, "new-file": function () { return make(false); }, undo: undo,
		list: function () { set("view", "list"); }, grid: function () { set("view", "grid"); }, two: function () { two(!S.two); }, info: function () { set("info", !S.info); drawInfo(true); }, hidden: function () { set("hidden", !S.hidden); }, mixed: function () { set("mixed", !S.mixed); }, asking: function () { set("ask", !S.ask); },
		more: function () { var r = $("fx-moreb").getBoundingClientRect(); menu(r.left, r.bottom + 4, moreMenu()); }, tab: function () { newTab(); }, "close-tab": function () { closeTab(cur); }, "next-tab": function () { cur = (cur + 1) % tabs.length; draw(); }, "prev-tab": function () { cur = (cur + tabs.length - 1) % tabs.length; draw(); },
		open: function () { var p = P(), l = picked(); if (l.length === 1) return open(p, l[0]); }, look: function () { var l = picked(); if (l.length) return look(P(), l[0]); }, show: function () { var l = paths(); return F.show(l[0] || P().path).catch(oops); }, term: function () { return F.term(P().path).catch(oops); }, copy: function () { pickClip(false); }, cut: function () { pickClip(true); }, paste: paste, rename: rename, trash: trash, trashcan: function () { return F.trashcan(); }, allow: function () { return F.allow(); }, none: function () { P().sel.clear(); paint(P()); },
		all: function () { var p = P(); p.sel = new Set(p.show.map(function (x) { return full(p, x); })); paint(p); }, invert: function () { var p = P(), o = p.sel; p.sel = new Set(p.show.map(function (x) { return full(p, x); }).filter(function (x) { return !o.has(x); })); paint(p); }, duplicate: function () { var p = P(); if (!p.find) return put(paths(), p.path, true); },
		"to-other": function () { var o = other(); if (o) return put(paths(), o.path, true); }, "move-other": function () { var o = other(); if (o) return put(paths(), o.path, false); }, swap: function () { var t = T(); if (t.p.length > 1) { t.p.reverse(); t.on = t.on ? 0 : 1; draw(); } },
		sizes: sizes, find: function () { var q = P().el.querySelector(".fx-q"); q.focus(); q.select(); }, "find-off": function () { search(P(), ""); P().el.querySelector(".fx-q").value = ""; }, "find-stop": function () { F.stop(P().find.id); }, path: function () { pathBox(P()); }, stop: function () { if (running) F.stop(running); }, save: function () { var p = P(), x = picked()[0]; if (x) saveCopy(full(p, x), x.n); },
		"copy-path": function () { var l = paths(), t = (l.length ? l : [P().path]).join("\n"), a = document.createElement("textarea"); a.value = t; $("fx-app").append(a); a.select(); busyN++; try { document.execCommand("copy"); } finally { busyN--; } a.remove(); toast("Copied the path."); focus(); },
		pin: function () { var l = picked().filter(function (x) { return x.d; }).map(function (x) { return full(P(), x); }); if (!l.length) l = [P().path]; l.forEach(function (x) { if (S.pins.indexOf(x) < 0) S.pins.push(x); }); save(); drawSide(); toast("Pinned to the list on the left."); }, bigger: function () { set("fs", Math.min(22, S.fs + 1)); }, smaller: function () { set("fs", Math.max(11, S.fs - 1)); },
		pick: async function () { try { opened(await W.pick()); } catch (e) { oops(e); } }, demo: function () { opened(W.demo(example())); }, "open-tab": function () { var l = picked()[0]; if (l && l.d) newTab(full(P(), l)); }
	};
	function opened(p) { if (!p) return; I = W.info(); go(P(), p); if (other() && !other().path) go(other(), p); }
	function example() {
		var t = function (s, n) { return new File([s], n || "x", { type: "text/plain", lastModified: Date.now() - 864e5 * (s.length % 40) }); }, pic = function (a, b, w) { return new File(["<svg xmlns='http://www.w3.org/2000/svg' width='640' height='420'><rect width='640' height='420' fill='" + a + "'/><circle cx='500' cy='110' r='52' fill='#fff3b0'/><path d='M0 420 L190 170 L330 330 L450 210 L640 420Z' fill='" + b + "'/><text x='24' y='46' font-size='26' font-family='sans-serif' fill='#fff'>" + w + "</text></svg>"], "p.svg", { type: "image/svg+xml", lastModified: Date.now() - 864e5 * w.length }); };
		return { "Holiday": { "IMG_0001.svg": pic("#4a90c2", "#2c5d3f", "Lake"), "IMG_0002.svg": pic("#e08a4f", "#6b3f5e", "Evening"), "IMG_0003.svg": pic("#7ab8d9", "#e9f1f5", "Snow"), "IMG_0004.svg": pic("#2f3f6b", "#141c33", "Night") }, "School": { "Notes week 1.txt": t("Limits and what they mean.\nHomework: page 12, questions 1 to 9."), "Notes week 2.txt": t("Derivatives. The slope of a curve in one point."), "Old": { "Notes week 1.txt": t("An older version of the same notes.") } }, "Shopping list.txt": t("Milk\nBread\nApples\nCoffee"), "Prices.csv": t("Item,Price\nCoffee,8.50\nBread,3.20\nApples,4.10"), "Read me first.md": t("# This is a made-up folder\n\nIt only exists in this tab. Try anything: rename the pictures in Holiday all at once, open two sides, delete something and undo it."), ".hidden settings": t("a=1") };
	}
	function moreMenu() { var p = P(), w = p && p.path && !p.ro; return [["new-file", "New text file…", w], ["tab", "New tab", 1], "-", ["all", "Choose everything", w], ["invert", "Choose the others", w], ["sizes", "Count folder sizes", p && p.path], ["pin", "Pin this folder", p && p.path], ["path", "Type a path…", p && p.path], ["copy-path", "Copy the path", p && p.path], ["term", "Open in Terminal", D && D.mac && p.path], ["refresh", "Refresh", p && p.path], "-", ["hidden", "Hidden files", 1, S.hidden], ["mixed", "Folders between the files", 1, S.mixed], ["asking", "Ask before the " + (F.web ? "delete" : I.bin), 1, S.ask], ["swap", "Swap the two sides", S.two], ["bigger", "Bigger text", 1], ["smaller", "Smaller text", 1], F.web ? "-" : null, ["pick", "Open a folder…", F.web]]; }
	function itemMenu() { var p = P(), l = picked(), one = l.length === 1, x = l[0], o = other(), w = !p.ro; if (!l.length) return [["paste", "Paste here", clip && w], ["new-folder", "New folder…", w], ["new-file", "New text file…", w], ["refresh", "Refresh", 1], ["show", D && D.mac ? "Show in Finder" : "Show in File Explorer", D], ["term", "Open in Terminal", D && D.mac]]; return [["open", "Open", one], ["open-tab", "Open in a new tab", one && x.d && !x.pk], ["look", "Look inside", one && !x.d], ["show", D && D.mac ? "Show in Finder" : "Show in File Explorer", D && one], "-", ["cut", "Cut", w], ["copy", "Copy", w], ["duplicate", "Make a copy here", w && !p.find], ["to-other", "Copy to the other side", o && w], ["move-other", "Move to the other side", o && w], "-", ["rename", l.length > 1 ? "Rename " + N(l.length) + " things…" : "Rename…", w], ["pin", "Pin to the list", one && x.d], ["copy-path", "Copy the path", 1], ["save", "Save a copy…", F.web && one && !x.d], "-", ["trash", F.web ? "Delete…" : "Move to the " + I.bin, w]]; }
	function menu(x, y, l) { var m = $("fx-menu"), last = "-"; l = l.filter(function (i) { var ok = i === "-" ? last !== "-" : i && i[2]; if (ok) last = i; return ok; }); if (last === "-") l.pop(); m.innerHTML = l.map(function (i) { return i === "-" ? "<hr>" : "<button type='button' role='menuitem" + (i.length > 3 ? "checkbox' aria-checked='" + !!i[3] : "") + "' data-c='" + i[0] + "'>" + (i.length > 3 ? "<i>" + (i[3] ? "✓" : "") + "</i>" : "") + esc(i[1]) + "</button>"; }).join(""); m.hidden = false; var a = $("fx-app").getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(4, Math.min(x, innerWidth - w - 6)) - a.left + "px"; m.style.top = Math.max(4, Math.min(y, innerHeight - h - 6)) - a.top + "px"; var b = m.querySelector("button"); if (b) b.focus({ preventScroll: true }); }
	function hideMenu() { if (!$("fx-menu").hidden) { $("fx-menu").hidden = true; return true; } return false; }
	function pathBox(p) { var i = p.el.querySelector(".fx-path"), c = p.el.querySelector(".fx-crumbs"), end = function () { i.hidden = true; c.hidden = false; }; i.hidden = false; c.hidden = true; i.value = p.path; i.focus(); i.select(); i.onblur = end; i.onkeydown = async function (e) { if (e.key === "Escape") { e.stopPropagation(); i.blur(); } if (e.key === "Enter") { e.preventDefault(); var v = i.value.trim().replace(/^["']|["']$/g, ""); if (/^~(?=$|[\/\\])/.test(v) && I.home) v = I.home + v.slice(1); if (!v) return; try { var w = await F.where(v); i.blur(); if (w.dir) await go(p, v); else { await go(p, L.parent(v)); sel(p, [v]); } focus(); } catch (x) { toast("There is no such place: " + F.say(x)); } } }; }

	/* ---------- mouse, touch, keys ---------- */
	var app = $("fx-app");
	function paneOf(e) { var s = e.target.closest && e.target.closest(".fx-pane"); return s ? T().p[+s.getAttribute("data-pane")] : null; }
	function on(p) { var t = T(), i = t.p.indexOf(p); if (i >= 0 && t.on !== i && t.p.length > 1) { t.on = i; [].forEach.call($("fx-panes").children, function (e, k) { e.classList.toggle("on", k === i); }); drawSide(); drawActs(); drawInfo(); } }
	function choose(p, i, e) { var a = full(p, p.show[i]), add = e.metaKey || e.ctrlKey || e.ck; if (e.shiftKey && p.anchor >= 0) { if (!add) p.sel.clear(); for (var k = Math.min(p.anchor, i); k <= Math.max(p.anchor, i); k++) p.sel.add(full(p, p.show[k])); } else if (add) { if (p.sel.has(a)) p.sel.delete(a); else p.sel.add(a); p.anchor = i; } else { p.sel = new Set([a]); p.anchor = i; } p.cur = i; paint(p); }
	app.addEventListener("mousedown", function (e) { var p = paneOf(e); if (p) on(p); }, true);
	app.addEventListener("click", function (e) {
		var q = function (s) { return e.target.closest(s); }, b, p = paneOf(e); if (p) on(p); if (!q("#fx-menu") && !q("#fx-moreb")) hideMenu(); if (q("dialog")) return;
		if (b = q("[data-close]")) return closeTab(+b.getAttribute("data-close")); if (b = q("[data-tab]")) { cur = +b.getAttribute("data-tab"); save(); return draw(); }
		if (b = q("[data-unpin]")) { S.pins = S.pins.filter(function (x) { return x !== b.getAttribute("data-unpin"); }); save(); return drawSide(); }
		if (b = q("[data-forget]")) { var f = b.getAttribute("data-forget"); return W.forget(f).then(function () { I = W.info(); each(function (p) { if (L.within(f, p.path || "/")) { p.path = ""; p.items = []; p.show = []; p.sel.clear(); p.hist = []; p.at = -1; } }); save(); draw(); }); }
		if (b = q("[data-go]")) { app.classList.remove("side-on"); return go(P(), b.getAttribute("data-go")); }
		if (b = q("[data-sort]")) { var k = b.getAttribute("data-sort"); S.desc = S.sort === k ? !S.desc : k === "m" || k === "s"; S.sort = k; save(); each(sift); return draw(); }
		if (b = q("[data-c]")) { var c = b.getAttribute("data-c"); if (c !== "more") hideMenu(); return void Promise.resolve(CMD[c]()).catch(oops); }
		if (D && q(".fx-crumbs")) return pathBox(p); if (q("#fx-side")) return; if (app.classList.contains("side-on") && !q(".fx-bar")) app.classList.remove("side-on");
		if (b = q(".fx-it")) { var i = +b.getAttribute("data-i"), ck = q(".fx-ck"); if (e.shiftKey) window.getSelection().removeAllRanges(); if (ck) return choose(p, i, { ck: true, shiftKey: e.shiftKey }); if (touch && !p.sel.size) return void open(p, p.show[i]); if (touch) return choose(p, i, { ck: true }); return choose(p, i, e); }
		if (q(".fx-list") && p && p.sel.size && !e.shiftKey && !e.metaKey && !e.ctrlKey) { p.sel.clear(); paint(p); }
	});
	app.addEventListener("dblclick", function (e) { var b = e.target.closest(".fx-it"), p = paneOf(e); if (b && p && !touch && !e.target.closest(".fx-ck")) open(p, p.show[+b.getAttribute("data-i")]); });
	app.addEventListener("contextmenu", function (e) { var p = paneOf(e), b = e.target.closest(".fx-it"); if (!p || !p.path || p.err || !e.target.closest(".fx-list")) return; e.preventDefault(); on(p); if (b) { var i = +b.getAttribute("data-i"); if (!p.sel.has(full(p, p.show[i]))) choose(p, i, {}); } else { p.sel.clear(); paint(p); } menu(e.clientX, e.clientY, itemMenu()); });
	app.addEventListener("input", function (e) { if (e.target.classList.contains("fx-q")) search(paneOf(e), e.target.value); });
	document.addEventListener("click", function (e) { if (!app.contains(e.target)) hideMenu(); });
	function typing() { var a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); }
	function mine() { var a = document.activeElement; return !typing() && !$("fx-dlg").open && (D || app.contains(a) || app.classList.contains("mes-pfill")) && P() && P().path; }
	["copy", "cut"].forEach(function (t) { document.addEventListener(t, function (e) { if (busyN || !mine() || !picked().length || String(getSelection())) return; e.preventDefault(); if (!D) e.clipboardData.setData("text/plain", picked().map(function (x) { return x.n; }).join("\n")); pickClip(t === "cut"); }); });
	document.addEventListener("paste", function (e) { if (!mine()) return; e.preventDefault(); bring(e.clipboardData && [].slice.call(e.clipboardData.files), P().path, true); });
	/* files of other programs. The same ones as in our own clipboard = our own cut / copy */
	async function bring(files, dir, pasted) { files = files || []; if (D) { var l = files.map(function (f) { return D.pathOf(f); }).filter(Boolean); if (pasted && clip && (!l.length || l.slice().sort().join("\n") === clip.list.slice().sort().join("\n"))) return paste(); if (l.length) return put(l, dir, true); return; } if (pasted && clip && !files.length) return paste(); if (files.length) try { var r = await W.add(files, dir); await refresh(); if (r.made.length) { did("Added", function () { return F.trash(r.made.map(function (x) { return x.to; })); }); toast(many(r.made.length, "file", "files") + " copied here.", "Undo", undo); } problems(r.failed, "copied"); } catch (e) { oops(e); } }
	window.addEventListener("keydown", function (e) {
		var m = I.os === "win" || !/Mac/.test(navigator.platform) ? e.ctrlKey : e.metaKey, k = e.key, c = "", p = P(); if (!$("fx-menu").hidden) { var l = [].slice.call($("fx-menu").querySelectorAll("button")), i = l.indexOf(document.activeElement); if (k === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); hideMenu(); focus(); } else if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); l[(i + (k === "ArrowDown" ? 1 : l.length - 1)) % l.length].focus(); } return; }
		if (e.target.classList && e.target.classList.contains("fx-q")) { if (k === "Escape" && (p.q || e.target.value)) { e.preventDefault(); e.stopImmediatePropagation(); e.target.value = ""; search(p, ""); focus(); } if (k === "ArrowDown" || k === "Enter") { e.preventDefault(); if (p.show.length) { choose(p, 0, {}); focus(); } } return; }
		if (!mine()) return; var g = S.view === "grid" ? cols(p) : 1, n = p.show.length;
		if (m && !e.altKey) { c = e.shiftKey ? { n: "new-folder", ".": "hidden", c: "copy-path" }[k.toLowerCase()] : { a: "all", z: "undo", d: "duplicate", f: "find", l: "path", t: "tab", w: tabs.length > 1 ? "close-tab" : "", ArrowUp: "up", ArrowDown: "open", Backspace: "trash", "[": "back", "]": "next", r: D ? "refresh" : "", "1": "list", "2": "grid", "3": "two", i: "info" }[k]; if (!D && /^(tab|close-tab|find|new-folder|copy-path|path)$/.test(c)) c = c === "find" && app.classList.contains("mes-pfill") ? c : ""; }
		else if (e.altKey) c = { ArrowUp: "up", ArrowLeft: "back", ArrowRight: "next" }[k]; else c = { F2: "rename", Delete: "trash", F5: D ? S.two ? "to-other" : "refresh" : "", F6: S.two ? "move-other" : "", " ": "look", Backspace: "up" }[k];
		if (c) { e.preventDefault(); e.stopImmediatePropagation(); return void Promise.resolve(CMD[c]()).catch(oops); } if (m || e.altKey) return;
		if (e.target.closest && e.target.closest("button,a") && (k === "Enter" || k === "Tab")) return; if (k === "Enter") { e.preventDefault(); if (p.sel.size === 1) CMD.open(); return; } if (k === "Tab" && T().p.length > 1 && document.activeElement.classList.contains("fx-list")) { e.preventDefault(); on(other()); focus(); return; }
		if (k === "Escape" && p.sel.size && !app.classList.contains("mes-pfill")) { p.sel.clear(); return paint(p); }
		var to = { ArrowDown: p.cur < 0 ? 0 : p.cur + g, ArrowUp: p.cur < 0 ? n - 1 : p.cur - g, ArrowRight: g > 1 ? p.cur + 1 : null, ArrowLeft: g > 1 ? p.cur - 1 : null, Home: 0, End: n - 1, PageDown: p.cur + g * 12, PageUp: p.cur - g * 12 }[k];
		if (to == null && k.length === 1 && /\S/.test(k)) { type.s = Date.now() - type.t < 900 ? type.s + k : k; type.t = Date.now(); var s = L.fold(type.s), from = type.s.length > 1 ? Math.max(p.cur, 0) : p.cur + 1; for (var j = 0; j < n; j++) { var y = (from + j) % n; if (L.fold(p.show[y].n).indexOf(s) === 0) { to = y; break; } } if (to == null) return; }
		if (to == null || !n) return; e.preventDefault(); to = Math.max(0, Math.min(n - 1, to)); if (to >= p.more) { p.more = to + 1000; drawPane(p); } choose(p, to, { shiftKey: e.shiftKey && /Arrow|Home|End|Page/.test(k) }); var el = p.el.querySelector(".fx-it.cur"); if (el) el.scrollIntoView({ block: "nearest" });
	}, true); var type = { s: "", t: 0 };
	function cols(p) { var l = p.el.querySelectorAll(".fx-it"), n = 1; while (n < l.length && l[n].offsetTop === l[0].offsetTop) n++; return Math.max(1, n); }

	/* dragging: inside the window; with Alt held, into other programs (desktop) */
	function target(e) { var b = e.target.closest && e.target.closest("[data-drop]"), p; if (b) return { el: b, dir: b.getAttribute("data-drop") }; p = paneOf(e); return p && p.path && !p.find ? { el: p.el, dir: p.path } : null; }
	function off() { [].forEach.call(app.querySelectorAll(".is-drop"), function (x) { x.classList.remove("is-drop"); }); }
	app.addEventListener("dragstart", function (e) { var b = e.target.closest && e.target.closest(".fx-it"), p = paneOf(e); if (!b || !p) return; var i = +b.getAttribute("data-i"); if (!p.sel.has(full(p, p.show[i]))) choose(p, i, {}); var l = paths(p); if (D && e.altKey) { e.preventDefault(); return void F.drag(l); } dragging = l; e.dataTransfer.effectAllowed = "copyMove"; e.dataTransfer.setData("text/plain", l.map(L.base).join("\n")); });
	app.addEventListener("dragend", function () { dragging = null; off(); });
	app.addEventListener("dragover", function (e) { var ours = !!dragging, theirs = [].indexOf.call(e.dataTransfer.types, "Files") >= 0; if (!ours && !theirs) return; var t = target(e); off(); if (!t && !(F.web && theirs)) return; if (ours && (dragging.indexOf(t.dir) >= 0 || dragging.every(function (x) { return L.parent(x) === t.dir; }) && !(e.altKey || e.ctrlKey))) return; e.preventDefault(); e.dataTransfer.dropEffect = !ours || e.altKey || e.ctrlKey ? "copy" : "move"; if (t) t.el.classList.add("is-drop"); });
	app.addEventListener("drop", async function (e) { var t = target(e), d = dragging; off(); if (!d && [].indexOf.call(e.dataTransfer.types, "Files") < 0) return; e.preventDefault(); e.stopPropagation(); dragging = null; if (d) return t && put(d, t.dir, e.altKey || e.ctrlKey); var files = [].slice.call(e.dataTransfer.files); if (D) return t && bring(files, t.dir);
		var hs = [].filter.call(e.dataTransfer.items, function (i) { return i.kind === "file"; }).map(function (i) { return { h: i.getAsFileSystemHandle && i.getAsFileSystemHandle(), en: i.webkitGetAsEntry && i.webkitGetAsEntry() }; }); for (var i = 0; i < hs.length; i++) { if (hs[i].en && hs[i].en.isDirectory) { if (hs[i].h) return opened(await W.addHandle(await hs[i].h)); return toast("This browser can't open a dropped folder. Use the button."); } } if (t && t.dir) return bring(files, t.dir); opened(W.addList(files)); });

	/* ---------- start ---------- */
	if (!D && window.MESPanel && MESPanel.add) MESPanel.add(app, { bar: $("fx-fill"), title: "Files", remember: "files", onChange: function () {} });
	var ready = F.start().then(function (i) { I = i; var ok = function (p) { return F.web ? I.places.some(function (x) { return L.within(x.p, p || ""); }) : !!p; }, l = F.web ? [] : S.tabs.map(function (t) { return t.filter(ok); }).filter(function (t) { return t.length; }); if (small.matches) S.two = false; if (!l.length) l = [[F.web ? "" : (I.places.find(function (x) { return x.id === "documents"; }) || I.places[0]).p]]; if (small.matches && F.web) S.info = false; tabs = l.slice(0, 20).map(function (t) { return { on: 0, p: t.slice(0, S.two ? 2 : 1).map(function () { return pane(); }) }; }); tabs.forEach(function (t) { if (S.two && t.p.length < 2) t.p.push(pane()); }); cur = Math.min(S.tab || 0, tabs.length - 1); if (F.web) cur = 0; draw(); return Promise.all(tabs.map(function (t, k) { return Promise.all(t.p.map(function (p, n) { return l[k][n] || l[k][0] ? go(p, l[k][n] || l[k][0]) : 0; })); })); }).then(function () { if (D) focus(); });
	if (D) setInterval(function () { if (!document.hidden) F.disks().then(function (d) { if (JSON.stringify(d.map(function (x) { return [x.p, Math.round(x.free / 1e8)]; })) !== I.dk) { I.dk = JSON.stringify(d.map(function (x) { return [x.p, Math.round(x.free / 1e8)]; })); I.disks = d; drawSide(); } }, function () {}); }, 5000);
	window.MESFilesApp = { S: S, F: F, L: L, CMD: CMD, P: P, T: T, tabs: function () { return tabs; }, go: function (p) { return go(P(), p); }, sel: function (names) { var p = P(); sel(p, names.map(function (n) { return L.join(p.path, n); })); }, names: function (p) { return (p || P()).show.map(function (x) { return x.n; }); }, put: put, other: other, on: on, info: function () { return I; }, clip: function () { return clip; }, busy: function () { return running; }, toast: toast, ready: ready, undos: undos, picked: picked, opened: opened, search: function (q) { search(P(), q); }, goPath: function (p) { return F.where(p).then(function (w) { return w.dir ? go(P(), p) : go(P(), L.parent(p)).then(function () { sel(P(), [p]); }); }); } };
})();
