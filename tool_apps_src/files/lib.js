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
