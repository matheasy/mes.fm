/* MES Storage Analyzer: whole computer + browsers (pure; node tests in tool_apps_src/storage-tests.js). MESPlaces =
     BROWSERS / rowsFor(os)       where each browser keeps its profile and cache, and its own "clear" page
     scanEntry(entry, opt)        walks a DROPPED folder (FileSystemDirectoryEntry). Checked 2026-12-22 in Chrome 159 and Brave: the folder PICKER refuses
                                  the disk, the home folder, Desktop, Documents, Downloads, Library / AppData and /Applications, but the same folders
                                  can be read when they are dropped on the page (getAsFileSystemHandle is refused too, webkitGetAsEntry is not)
     combine(parts, name)         several scans in one total
     scanCommand(os, what)        read-only command that writes mes-storage-sizes.txt; parseReport(text) turns it into the same raw model
     browserUse(m)                how much each browser takes in a built model
     protect(os, path)            why something must not be deleted by hand (null = an ordinary file or folder)
     trashCommand(os, paths)      command that moves the chosen items to the Trash / Recycle Bin (never deletes for good) */
var MESPlaces = (function () {
	'use strict';

	/* ---------- browsers ----------
	   data / cache / app = paths per system; key = lower-case path endings that recognise the folder in a scan; root = names that are clear on their own */
	var AS = '~/Library/Application Support/', CA = '~/Library/Caches/', LA = '%LOCALAPPDATA%\\', RA = '%APPDATA%\\';
	var BROWSERS = [
		{ id: 'brave', name: 'Brave', color: '#fb542b', clear: 'brave://settings/clearBrowserData', sites: 'brave://settings/content/all',
			mac: { data: [AS + 'BraveSoftware/Brave-Browser'], cache: [CA + 'BraveSoftware/Brave-Browser'] },
			win: { data: [LA + 'BraveSoftware\\Brave-Browser\\User Data'] },
			linux: { data: ['~/.config/BraveSoftware/Brave-Browser', '~/.var/app/com.brave.Browser', '~/snap/brave'], cache: ['~/.cache/BraveSoftware/Brave-Browser'] },
			key: ['bravesoftware', 'com.brave.browser', 'snap/brave', 'brave browser.app'], root: ['brave-browser'] },
		{ id: 'chrome', name: 'Chrome', color: '#1a73e8', clear: 'chrome://settings/clearBrowserData', sites: 'chrome://settings/content/all',
			mac: { data: [AS + 'Google/Chrome'], cache: [CA + 'Google/Chrome'] },
			win: { data: [LA + 'Google\\Chrome\\User Data'] },
			linux: { data: ['~/.config/google-chrome', '~/.var/app/com.google.Chrome'], cache: ['~/.cache/google-chrome'] },
			key: ['google/chrome', 'google-chrome', 'com.google.chrome', 'google chrome.app'], root: ['chrome'] },
		{ id: 'edge', name: 'Edge', color: '#0c8a9c', clear: 'edge://settings/clearBrowserData', sites: 'edge://settings/content/all',
			mac: { data: [AS + 'Microsoft Edge'], cache: [CA + 'Microsoft Edge'] },
			win: { data: [LA + 'Microsoft\\Edge\\User Data'] },
			linux: { data: ['~/.config/microsoft-edge', '~/.var/app/com.microsoft.Edge'], cache: ['~/.cache/microsoft-edge'] },
			key: ['application support/microsoft edge', 'caches/microsoft edge', 'microsoft/edge', 'microsoft-edge', 'com.microsoft.edge', 'microsoft edge.app'], root: ['microsoft edge', 'edge'] },
		{ id: 'firefox', name: 'Firefox', color: '#e66000', clear: 'about:preferences#privacy', sites: 'about:preferences#privacy',
			mac: { data: [AS + 'Firefox'], cache: [CA + 'Firefox'] },
			win: { data: [RA + 'Mozilla\\Firefox'], cache: [LA + 'Mozilla\\Firefox'] },
			linux: { data: ['~/.mozilla/firefox', '~/.config/mozilla/firefox', '~/snap/firefox', '~/.var/app/org.mozilla.firefox'], cache: ['~/.cache/mozilla/firefox'] },
			key: ['application support/firefox', 'caches/firefox', 'mozilla/firefox', '.mozilla/firefox', 'snap/firefox', 'org.mozilla.firefox', 'program files/mozilla firefox', 'firefox.app'], root: ['firefox'] },
		{ id: 'safari', name: 'Safari', color: '#0a84ff', clear: '', how: 'Safari menu > Settings > Privacy > Manage Website Data. For the cache: Settings > Advanced > tick "Show features for web developers", then Develop > Empty Caches.',
			mac: { data: ['~/Library/Safari', '~/Library/Containers/com.apple.Safari'], cache: [CA + 'com.apple.Safari'] },
			key: ['library/safari', 'com.apple.safari', 'safari.app'], root: ['safari'] },
		{ id: 'opera', name: 'Opera', color: '#d6102a', clear: 'opera://settings/clearBrowserData', sites: 'opera://settings/content/all',
			mac: { data: [AS + 'com.operasoftware.Opera', AS + 'com.operasoftware.OperaGX'], cache: [CA + 'com.operasoftware.Opera', CA + 'com.operasoftware.OperaGX'] },
			win: { data: [RA + 'Opera Software'], cache: [LA + 'Opera Software'] },
			linux: { data: ['~/.config/opera'], cache: ['~/.cache/opera'] },
			key: ['com.operasoftware.opera', 'com.operasoftware.operagx', 'opera software', '.config/opera', '.cache/opera', 'opera.app', 'opera gx.app'], root: [] },
		{ id: 'vivaldi', name: 'Vivaldi', color: '#b0305c', clear: 'vivaldi://settings/clearBrowserData', sites: 'vivaldi://settings/content/all',
			mac: { data: [AS + 'Vivaldi'], cache: [CA + 'Vivaldi'] }, win: { data: [LA + 'Vivaldi\\User Data'] }, linux: { data: ['~/.config/vivaldi'], cache: ['~/.cache/vivaldi'] },
			key: ['application support/vivaldi', 'caches/vivaldi', 'local/vivaldi', '.config/vivaldi', '.cache/vivaldi', 'vivaldi.app'], root: ['vivaldi'] },
		{ id: 'arc', name: 'Arc', color: '#6b5bd6', clear: 'arc://settings/clearBrowserData', sites: 'arc://settings/content/all',
			mac: { data: [AS + 'Arc'], cache: [CA + 'Arc', CA + 'company.thebrowser.Browser'] },
			key: ['application support/arc', 'caches/arc', 'company.thebrowser.browser', 'arc.app'], root: ['arc'] },
		{ id: 'chromium', name: 'Chromium', color: '#4a7fc1', clear: 'chrome://settings/clearBrowserData', sites: 'chrome://settings/content/all',
			mac: { data: [AS + 'Chromium'], cache: [CA + 'Chromium'] }, win: { data: [LA + 'Chromium\\User Data'] }, linux: { data: ['~/.config/chromium', '~/snap/chromium'], cache: ['~/.cache/chromium'] },
			key: ['application support/chromium', 'caches/chromium', 'local/chromium', '.config/chromium', '.cache/chromium', 'snap/chromium', 'chromium.app'], root: ['chromium'] }
	];
	var BY_ID = {}, KEYS = {};   /* last part of a key -> [{id, parts}] */
	BROWSERS.forEach(function (b) {
		BY_ID[b.id] = b;
		b.key.forEach(function (k) { var p = k.split('/'), l = p[p.length - 1]; (KEYS[l] || (KEYS[l] = [])).push({ id: b.id, p: p }); });
		b.root.forEach(function (k) { (KEYS[k] || (KEYS[k] = [])).push({ id: b.id, p: [k], root: true }); });
	});
	var CACHE_DIR = /^(cache|caches|code cache|gpucache|cache2|startupcache|media cache|webkitcache|networkcache|shadercache|grshadercache|graphitedawncache|dawn\w*cache|\.cache)$/;
	function rowsFor(os) {
		return BROWSERS.filter(function (b) { return b[os]; }).map(function (b) { return { id: b.id, name: b.name, color: b.color, clear: b.clear, sites: b.sites, how: b.how, data: b[os].data || [], cache: b[os].cache || [] }; });
	}
	/* which browser a folder belongs to. segs = lower-case path parts, topKnown = segs[0] is really the top of the disk (else a dropped folder) */
	function match(segs, topKnown) {
		var c = KEYS[segs[segs.length - 1]]; if (!c) return null;
		for (var k = 0; k < c.length; k++) {
			var p = c[k].p, n = p.length, m = segs.length;
			if (c[k].root) { if (m === 1 && !topKnown) return c[k].id; continue; }
			if (m >= n && segs.slice(m - n).join('/') === p.join('/')) return c[k].id;
		}
		return null;
	}
	function cleanSeg(s) { return String(s).toLowerCase().replace(/^program files \(x86\)$/, 'program files'); }
	/* browser that owns a full path, or '' */
	function browserOfPath(path) {
		var s = String(path).replace(/^%localappdata%/i, 'AppData\\Local').replace(/^%appdata%/i, 'AppData\\Roaming').split(/[\/\\]/).filter(Boolean).map(cleanSeg);
		for (var n = 1; n <= s.length; n++) { var id = match(s.slice(0, n), true); if (id) return id; }
		return '';
	}

	/* per browser: total, cache, app and the outermost folders. m = built model; combo = its first level holds separately added folders */
	function browserUse(m, abs, combo) {
		var own = new Array(m.n), cache = new Uint8Array(m.n), out = {}, segs = new Array(m.n);
		segs[0] = abs || combo ? [] : [cleanSeg(m.names[0])];
		function hit(i, id) {
			var o = out[id] || (out[id] = { id: id, name: BY_ID[id].name, color: BY_ID[id].color, total: 0, cache: 0, app: 0, nodes: [], kinds: [], unread: 0 }), kind = 'Profile';
			own[i] = id; o.nodes.push(i); o.total += m.total[i];
			var p = segs[i].join('/');
			if (/\.app$|(^|\/)(program files|programs)\//.test(p)) { o.app += m.total[i]; kind = 'App'; }
			else if (segs[i].some(function (s) { return CACHE_DIR.test(s); })) { cache[i] = 1; o.cache += m.total[i]; kind = 'Cache'; }
			o.kinds.push(kind);
		}
		if (segs[0].length) { var r = match(segs[0], false); if (r) hit(0, r); }
		for (var i = 1; i < m.n; i++) {
			if (!m.isDir[i]) continue;
			var p = m.parent[i], o = own[p], nm = cleanSeg(m.names[i]);
			if (o) { own[i] = o; cache[i] = cache[p]; if (!cache[p] && CACHE_DIR.test(nm)) { cache[i] = 1; out[o].cache += m.total[i]; } continue; }
			segs[i] = segs[p].concat(nm);
			var id = match(segs[i], !!abs); if (id) hit(i, id);
		}
		(m.errors || []).forEach(function (e) {
			var s = String(e.path).split('/').filter(Boolean).map(cleanSeg); if (abs || combo) s.shift();
			for (var n = 1; n <= s.length; n++) { var id = match(s.slice(0, n), !!abs); if (id) { if (!out[id]) out[id] = { id: id, name: BY_ID[id].name, color: BY_ID[id].color, total: 0, cache: 0, app: 0, nodes: [], kinds: [], unread: 0 }; out[id].unread++; break; } }
		});
		return Object.keys(out).map(function (k) { return out[k]; }).sort(function (a, b) { return b.total - a.total; });
	}

	/* ---------- a dropped folder ----------
	   opt: {onProgress, cancelled, foldAfter (300000 files), foldBelow (1e6 bytes), maxDepth}. After foldAfter files, small files are added up per folder
	   ("… small files", raw.rest / raw.cnt), so a disk with millions of files still fits in memory. Same result shape as MESStorage.scanHandle. */
	function diskKind(name) { return /^<root>/.test(name) ? 'root' : /^([a-z])_drive/i.test(name) ? 'win' : ''; }
	function skipDir(kind, path) {
		if (kind !== 'root') return false;
		return /^\/(System\/Volumes|Volumes|dev|proc|sys|run|net|home\/\.snapshots|mnt|media|private\/var\/run|Library\/Developer\/CoreSimulator\/Volumes|\.vol|\.nofollow|\.resolve)$/.test(path);
	}
	async function scanEntry(root, opt) {
		opt = opt || {};
		var kind = diskKind(root.name), foldAfter = opt.foldAfter || 300000, foldBelow = opt.foldBelow || 1e6, maxDepth = opt.maxDepth || 64;
		var top = kind === 'win' ? root.name.charAt(0).toUpperCase() + ':' : kind === 'root' ? 'Whole disk' : root.name;
		var names = [top], parent = [-1], isDir = [1], size = [0], mtime = [0], files = [null], cnt = [0], rest = [0], errors = [], skipped = [];
		var nF = 0, nD = 1, bytes = 0, last = 0, stack = [{ e: root, i: 0, d: 0, p: '' }], active = 0, stop = false;
		function add(n, p, dir, s, t, f, c, r) { names.push(n); parent.push(p); isDir.push(dir ? 1 : 0); size.push(s); mtime.push(t); files.push(f); cnt.push(c); rest.push(r ? 1 : 0); return names.length - 1; }
		function prog(path, force) { var t = Date.now(); if (!force && t - last < 120) return; last = t; if (opt.onProgress) opt.onProgress({ files: nF, dirs: nD, bytes: bytes, path: top + path, errors: errors.length }); }
		function why(e, what) { return (e && (e.name === 'NoModificationAllowedError' || e.name === 'NotReadableError' || e.name === 'SecurityError' || e.name === 'NotAllowedError') ? 'The system did not let the browser read ' : 'Could not read ') + what + (e && e.name ? ' (' + e.name + ')' : ''); }
		async function one(job) {
			var rd = job.e.createReader(), fes = [], small = 0, smallN = 0, smallT = 0;
			try {
				for (;;) {
					var l = await new Promise(function (a, b) { rd.readEntries(a, b); });
					if (!l.length || stop) break;
					for (var k = 0; k < l.length; k++) {
						var en = l[k], p = job.p + '/' + en.name;
						if (!en.isDirectory) { fes.push(en); continue; }
						if (skipDir(kind, p)) { skipped.push(p); continue; }
						if (job.d + 1 > maxDepth) { errors.push({ path: top + p, why: 'Too deep (more than ' + maxDepth + ' levels): skipped, in case of a link loop' }); continue; }
						nD++; stack.push({ e: en, i: add(en.name, job.i, true, 0, 0, null, 0), d: job.d + 1, p: p });
					}
				}
			} catch (e) { errors.push({ path: top + job.p, why: why(e, 'this folder') }); }
			for (var a = 0; a < fes.length; a += 64) {
				if (opt.cancelled && opt.cancelled()) { stop = true; return; }
				var part = fes.slice(a, a + 64);
				var got = await Promise.all(part.map(function (fe) { return new Promise(function (r) { fe.file(r, function (e) { r({ __err: e }); }); }); }));
				for (var j = 0; j < got.length; j++) {
					var f = got[j]; nF++;
					if (f.__err) { errors.push({ path: top + job.p + '/' + part[j].name, why: why(f.__err, 'the size') }); add(part[j].name, job.i, false, 0, 0, null, 1); continue; }
					bytes += f.size;
					if (nF > foldAfter && f.size < foldBelow) { small += f.size; smallN++; if (f.lastModified > smallT) smallT = f.lastModified; }
					else add(part[j].name, job.i, false, f.size, f.lastModified || 0, f, 1);
				}
				prog(job.p);
			}
			if (smallN) add('(' + smallN + ' small file' + (smallN > 1 ? 's' : '') + ')', job.i, false, small, smallT, null, smallN, true);
			prog(job.p);
		}
		await new Promise(function (done) {
			(function next() {
				if (opt.cancelled && opt.cancelled()) stop = true;
				if (stop) { if (!active) done(); return; }
				while (active < 16 && stack.length) { active++; one(stack.pop()).then(function () { active--; next(); }, function () { active--; next(); }); }
				if (!active && !stack.length) done();
			})();
		});
		if (stop) return null;
		prog('', true);
		return { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size), mtime: Float64Array.from(mtime), files: files,
			cnt: Uint32Array.from(cnt), rest: Uint8Array.from(rest), errors: errors, skipped: skipped, abs: kind === 'root' ? '/' : kind === 'win' ? 'win' : '' };
	}

	/* ---------- several scans, one total ---------- */
	function combine(parts, name) {
		var o = { names: [name], parent: [-1], isDir: [1], size: [0], mtime: [0], files: [null], cnt: [0], rest: [0], errors: [] }, used = {};
		parts.forEach(function (r) {
			var off = o.names.length, base = r.names[0], n = base, k = 2;
			while (used[n]) n = base + ' (' + k++ + ')';
			used[n] = 1;
			for (var i = 0; i < r.names.length; i++) {
				o.names.push(i ? r.names[i] : n); o.parent.push(i ? r.parent[i] + off : 0); o.isDir.push(r.isDir[i]); o.size.push(r.size[i]); o.mtime.push(r.mtime[i]);
				o.files.push(r.files ? r.files[i] || null : null); o.cnt.push(r.cnt ? r.cnt[i] : r.isDir[i] ? 0 : 1); o.rest.push(r.rest ? r.rest[i] : 0);
			}
			(r.errors || []).forEach(function (e) { o.errors.push({ path: name + '/' + n + String(e.path).slice(base.length), why: e.why }); });
		});
		return { names: o.names, parent: Int32Array.from(o.parent), isDir: Uint8Array.from(o.isDir), size: Float64Array.from(o.size), mtime: Float64Array.from(o.mtime), files: o.files,
			cnt: Uint32Array.from(o.cnt), rest: Uint8Array.from(o.rest), errors: o.errors, abs: '', combo: true };
	}

	/* ---------- the read-only command ----------
	   It only lists sizes and writes one text file in Downloads: header line, then tab-separated rows
	     T total used free        the disk (mac / linux in KB, win in bytes)
	     d|f size path            a folder (everything inside) or a file, above the size limit
	     E path                   could not be read
	     Z                        the end (missing = the command was stopped early)
	   what = 'all' (whole computer) | 'browsers' */
	var OUT = 'mes-storage-sizes.txt', LIMIT = { all: 5000, browsers: 1000 };   /* KB */
	function dq(p) { return '"' + p.replace(/^~/, '$HOME') + '"'; }
	function browserPaths(os) { var o = []; BROWSERS.forEach(function (b) { if (b[os]) o = o.concat(b[os].data || [], b[os].cache || []); }); return o; }
	function scanCommand(os, what) {
		var all = what !== 'browsers', kb = LIMIT[all ? 'all' : 'browsers'], head = '#mes-storage-sizes ' + os + ' ' + (all ? 'all' : 'browsers');
		if (os === 'win') {
			var roots = all ? "$env:SystemDrive + '\\'" : browserPaths('win').map(function (p) { return '"' + p.replace('%LOCALAPPDATA%', '$env:LOCALAPPDATA').replace('%APPDATA%', '$env:APPDATA') + '"'; }).join(', ');
			return '$o = "$env:USERPROFILE\\Downloads\\' + OUT + '"; $min = ' + kb * 1024 + '; $w = New-Object IO.StreamWriter($o, $false, (New-Object Text.UTF8Encoding $false)); $w.WriteLine("' + head + '"); ' +
				'$v = New-Object IO.DriveInfo $env:SystemDrive; $w.WriteLine(("T`t{0}`t{1}`t{2}" -f $v.TotalSize, ($v.TotalSize - $v.TotalFreeSpace), $v.TotalFreeSpace)); ' +
				'function MesSize($d) { $s = [long]0; try { foreach ($i in (New-Object IO.DirectoryInfo $d).EnumerateFileSystemInfos()) { $a = [int]$i.Attributes; ' +
				'if ($i -is [IO.DirectoryInfo]) { if (($a -band 0x400) -and -not ($a -band 0x5C0000) -and ($i.FullName -notmatch "OneDrive|Dropbox|iCloud")) { continue }; $s += (MesSize $i.FullName) } ' +
				'elseif (-not ($a -band 0x441000)) { $n = $i.Length; $s += $n; if ($n -ge $min) { $w.WriteLine(("f`t{0}`t{1}" -f $n, $i.FullName)) } } } } catch { $w.WriteLine("E`t" + $d) }; ' +
				'if ($s -ge $min) { $w.WriteLine(("d`t{0}`t{1}" -f $s, $d)) }; return $s }; ' +
				'Write-Host "Adding up sizes. Nothing is changed. This can take several minutes..."; foreach ($p in @(' + roots + ')) { if (Test-Path -LiteralPath $p) { [void](MesSize $p) } }; ' +
				'$w.WriteLine("Z"); $w.Close(); Write-Host "Done: $o"; explorer.exe "/select,$o"';
		}
		var mac = os === 'mac', disk = mac ? '/System/Volumes/Data' : '/';
		var list = all ? (mac ? '"' + disk + '"' : '/ "$HOME"') : browserPaths(os).map(dq).join(' ');
		/* linux: the home folder is added only when it is on another disk, or it would count twice */
		var skip = all && !mac ? '[ "$p" != / ] && [ "$(stat -c %d "$p")" = "$(stat -c %d /)" ] && continue; ' : '';
		var awk = '{ i = index($0, "\\t"); k = substr($0, 1, i - 1) + 0; p = substr($0, i + 1); q = p; sub(/\\/[^\\/]*$/, "", q); d = (p in s); delete s[p]; s[q] = 1; if (k >= ' + kb + ' || p == ENVIRON["MESP"]) print (d ? "d" : "f") "\\t" k "\\t" p }';
		return '(o="$HOME/Downloads/' + OUT + '"; echo "Adding up sizes. Nothing is changed. This can take several minutes..."; { echo "' + head + '"; df -kP ' + (all ? disk : '"$HOME"') + ' | awk \'NR == 2 { print "T\\t" $2 "\\t" ($2 - $4) "\\t" $4 }\'; ' +
			'for p in ' + list + '; do [ -e "$p" ] || continue; ' + skip + 'e=$({ du -xak "$p" | MESP="$p" LC_ALL=C awk \'' + awk + '\' >&3; } 2>&1); printf "%s\\n" "$e" | sed -n -e "s/^du: cannot [a-z ]* \'\\(.*\\)\': .*/E\\t\\1/p" -e t -e "s/^du: \\(.*\\): [^:]*$/E\\t\\1/p"; done; echo Z; } 3>"$o" >&3; echo "Done: $o"' + (mac ? '; open -R "$o"' : '') + ')';
	}

	function isReport(text) { return /^\uFEFF?\s*#mes-storage-sizes (mac|win|linux) (all|browsers)/.test(String(text || '').slice(0, 200)); }
	/* -> {raw, os, what, disk: {total, used, free} | null, cut} or {error} */
	function parseReport(text) {
		text = String(text || '').replace(/^\uFEFF/, '').replace(/^\s+/, '');
		var h = /^#mes-storage-sizes (mac|win|linux) (all|browsers)/.exec(text);
		if (!h) return { error: 'This isn\'t the list the command makes (its first line should start with "#mes-storage-sizes").' };
		var os = h[1], unit = os === 'win' ? 1 : 1024, lines = text.split('\n'), disk = null, end = false, errs = [], bad = 0;
		var root = { n: '', k: new Map(), v: null, d: true };
		function parts(p) { if (os === 'win') return p.split('\\').filter(Boolean); return p.replace(/^\/System\/Volumes\/Data(?=\/|$)/, '').split('/').filter(Boolean); }
		for (var a = 1; a < lines.length; a++) {
			var ln = lines[a].replace(/\r$/, ''); if (!ln) continue;
			var c = ln.split('\t'), t = c[0];
			if (t === 'Z') end = true;
			else if (t === 'T') { if (c.length >= 4 && +c[1] > 0) disk = { total: c[1] * unit, used: c[2] * unit, free: c[3] * unit }; }
			else if (t === 'E' && c[1]) errs.push(c.slice(1).join('\t'));
			else if ((t === 'd' || t === 'f') && c.length >= 3 && c[1] !== '' && +c[1] >= 0) {
				var cur = root; parts(c.slice(2).join('\t')).forEach(function (s) { var x = cur.k.get(s); if (!x) cur.k.set(s, x = { n: s, k: new Map(), v: null, d: true }); cur = x; });
				cur.v = c[1] * unit; if (t === 'f') cur.d = false;
			} else bad++;
		}
		var names = [os === 'mac' ? 'This Mac' : os === 'win' ? 'This PC' : 'This computer'], parent = [-1], isDir = [1], size = [0], rest = [0];
		function push(n, p, dir, s, r) { names.push(n); parent.push(p); isDir.push(dir ? 1 : 0); size.push(s); rest.push(r ? 1 : 0); return names.length - 1; }
		function sum(x) { var s = 0; x.k.forEach(function (y) { s += sum(y); }); x.s = s; x.t = x.v == null ? s : Math.max(x.v, s); return x.t; }
		var seen = sum(root);
		/* no recursion on the way down: parents before children */
		var q = [[root, 0]];
		while (q.length) {
			var j = q.pop(), x = j[0], me = j[1];
			x.k.forEach(function (y) { var dir = y.d || y.k.size > 0, id = push(y.n, me, dir, dir ? 0 : y.t); if (dir) q.push([y, id]); });
			if (x.t - x.s > 0) push('(smaller files)', me, false, x.t - x.s, true);
		}
		if (h[2] === 'all' && disk && disk.used - seen > 1e6) push('(system files, snapshots and what could not be read)', 0, false, disk.used - seen, true);
		if (names.length < 2 && !errs.length) return { error: 'The list is empty: the command found nothing to add up.' };
		return { os: os, what: h[2], disk: disk, cut: !end, bad: bad, raw: { names: names, parent: Int32Array.from(parent), isDir: Uint8Array.from(isDir), size: Float64Array.from(size), mtime: new Float64Array(names.length),
			files: [], cnt: new Uint32Array(names.length), rest: Uint8Array.from(rest), abs: os === 'win' ? 'win' : '/', report: true,
			errors: errs.map(function (p) { return { path: names[0] + '/' + parts(p).join('/'), why: os === 'mac' ? 'macOS did not let Terminal read this' : 'No permission to read this' }; }) } };
	}
	/* full path of an item in a scan whose top is the disk. rel = pathOf() */
	function absPath(abs, rel) {
		var p = String(rel).split('/');
		if (abs === 'win') { if (!/^[A-Za-z]:$/.test(p[0])) p.shift(); return p.length ? p.join('\\') + (p.length === 1 ? '\\' : '') : ''; }
		return '/' + p.slice(1).join('/');
	}

	/* ---------- what must not be deleted by hand ---------- */
	function protect(os, path) {
		var p = String(path || ''), win = os === 'win';
		if (!p) return { why: 'The page doesn\'t know where this is on your computer yet.' };
		if (/[\x00-\x1f\x7f]/.test(p) || /(^|[\/\\])\.\.?([\/\\]|$)/.test(p)) return { why: 'This name has unusual characters, so a copied command could hit the wrong file. Delete it in your file manager.' };
		var b = browserOfPath(p);
		if (b) {
			var B = BY_ID[b];
			if (/\.app$/i.test(p) || /program files|\\programs\\/i.test(p)) return { why: 'This is the ' + B.name + ' app itself. Uninstall it the normal way.', browser: b };
			return { why: 'This belongs to ' + B.name + ': bookmarks, passwords, open tabs and site data live here. Clear it from inside ' + B.name + ' instead.', browser: b, clear: B.clear, how: B.how };
		}
		if (win) {
			var w = p.replace(/\//g, '\\').replace(/^%(userprofile|onedrive|localappdata|appdata)%/i, function (m, k) { k = k.toLowerCase(); return 'C:\\Users\\me' + (k === 'userprofile' ? '' : k === 'onedrive' ? '\\OneDrive' : '\\AppData\\' + (k === 'appdata' ? 'Roaming' : 'Local')); }).replace(/\\+$/, '');
			if (!/^[a-z]:/i.test(w)) return { why: 'The page doesn\'t know the full path of this.' };
			var s = w.toLowerCase().split('\\');
			if (s.length < 2) return { why: 'This is the whole drive.' };
			if (s.length === 2 && /^(pagefile|swapfile|hiberfil)\.sys$/.test(s[1])) return { why: 'Windows itself uses this file (memory swap or hibernation).' };
			if (/^(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information|recovery|boot|perflogs|\$windows.*|msocache|documents and settings|bootmgr|efi)$/.test(s[1])) return { why: /^program/.test(s[1]) ? 'Apps live here. Uninstall them in Settings > Apps.' : 'Windows needs this folder. Use Settings > System > Storage > Cleanup recommendations.' };
			if (s[1] === 'users') {
				if (s.length < 4) return { why: 'This is a whole user folder.' };
				if (s[3] === 'appdata') return { why: 'Apps keep their settings and data here. Clear it inside the app that owns it.' };
				if (/^\.|^ntuser/.test(s[3])) return { why: 'A program keeps its settings here.' };
				if (s.length === 4 && /^(desktop|documents|downloads|pictures|music|videos|onedrive.*|favorites|links|contacts|searches|saved games)$/.test(s[3])) return { why: 'This is one of your main folders. Pick things inside it.' };
			}
			return null;
		}
		var u = p.replace(/^\/(Users|home)\/[^\/]+(?=\/|$)/, '~').replace(/(.)\/+$/, '$1'), l = u.toLowerCase();
		if (u[0] !== '~') {
			if (u[0] !== '/') return { why: 'The page doesn\'t know the full path of this.' };
			if (/^\/volumes\/[^\/]+\/./.test(l) || /^\/(mnt|media)\/.+\/./.test(l) || /^\/run\/media\/[^\/]+\/[^\/]+\/./.test(l)) return null;
			if (os === 'mac' && /^\/applications\/[^\/]+\.app$/.test(l)) return null;
			if (/^\/users\/shared\/./.test(l)) return null;
			return { why: 'The system needs this. ' + (os === 'mac' ? 'Use Apple menu > System Settings > General > Storage.' : 'Use your package manager to remove programs.') };
		}
		if (l === '~') return { why: 'This is your whole home folder.' };
		if (/^~\/\./.test(l)) return { why: /^~\/\.trash|^~\/\.local\/share\/trash/.test(l) ? 'This is the Trash. Empty it from ' + (os === 'mac' ? 'Finder' : 'your file manager') + '.' : 'A program keeps its settings or data here.' };
		if (/^~\/(desktop|documents|downloads|pictures|music|movies|videos|public|applications|library|snap)$/.test(l)) return { why: 'This is one of your main folders. Pick things inside it.' };
		if (/^~\/snap\//.test(l)) return { why: 'Apps keep their data here. Clear it inside the app that owns it.' };
		if (/^~\/library\//.test(l)) {
			if (/^~\/library\/(cloudstorage\/[^\/]+|mobile documents\/com~apple~clouddocs)\/./.test(l)) return null;
			return { why: 'Apps keep their settings, data and caches here. Clear it inside the app that owns it.' };
		}
		if (/\.photoslibrary(\/|$)|\.musiclibrary(\/|$)|\.tvlibrary(\/|$)/.test(l)) return { why: 'This is a Photos, Music or TV library. Delete items inside that app.' };
		return null;
	}
	function inCloud(path) { return /[\/\\](cloudstorage|mobile documents)[\/\\]|onedrive|dropbox|google ?drive|icloud ?drive/i.test(String(path)); }

	/* move to the bin, never delete. Every path is checked with protect() again. */
	function sq(s) { return "'" + s.replace(/'/g, "'\\''") + "'"; }
	function shPath(p) { return /^~\//.test(p) ? '"$HOME"' + sq(p.slice(1)) : sq(p); }
	function trashCommand(os, paths) {
		var ok = paths.filter(function (p) { return !protect(os, p); });
		if (!ok.length) return '';
		if (os === 'win') return "Add-Type -AssemblyName Microsoft.VisualBasic; $f = [Microsoft.VisualBasic.FileIO.FileSystem]; foreach ($p in @(" + ok.map(function (p) { return "'" + p.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&') + "'"; }).join(', ') +
			")) { $p = $p -replace '^%USERPROFILE%', $env:USERPROFILE -replace '^%OneDrive%', $env:OneDrive; if (Test-Path -LiteralPath $p -PathType Container) { $f::DeleteDirectory($p, 'AllDialogs', 'SendToRecycleBin') } elseif (Test-Path -LiteralPath $p) { $f::DeleteFile($p, 'AllDialogs', 'SendToRecycleBin') } else { Write-Host \"Not found: $p\" } }";
		var list = ok.map(shPath).join(' ');
		if (os === 'linux') return 'gio trash -- ' + list;
		return 'for p in ' + list + '; do if [ ! -e "$p" ]; then echo "Not found: $p"; elif [ -x /usr/bin/trash ]; then /usr/bin/trash "$p" && echo "In the Trash: $p"; else osascript -e "on run a" -e "tell application \\"Finder\\" to delete (POSIX file (item 1 of a) as alias)" -e "end run" "$p" >/dev/null && echo "In the Trash: $p"; fi; done';
	}

	return { BROWSERS: BROWSERS, byId: BY_ID, rowsFor: rowsFor, browserOfPath: browserOfPath, browserUse: browserUse, diskKind: diskKind, scanEntry: scanEntry, combine: combine, scanCommand: scanCommand,
		isReport: isReport, parseReport: parseReport, absPath: absPath, protect: protect, inCloud: inCloud, trashCommand: trashCommand, OUT: OUT };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESPlaces;
