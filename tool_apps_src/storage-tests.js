/* node tool_apps_src/storage-tests.js -- MES Storage Analyzer core (tool_apps_src/storage/lib.js) */
'use strict';
var S = require('./storage/lib.js');
var pass = 0, fail = 0;
function ok(c, msg) { if (c) pass++; else { fail++; console.log('FAIL: ' + msg); } }
function eq(a, b, msg) { ok(a === b, msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
function near(a, b, eps, msg) { ok(Math.abs(a - b) <= eps, msg + ' (got ' + a + ', want ' + b + ')'); }

/* fake FileSystemDirectoryHandle tree */
function F(name, size, mt) { return { kind: 'file', name: name, getFile: function () { return Promise.resolve({ size: size, lastModified: mt || 1000 }); } }; }
function Bad(name) { return { kind: 'file', name: name, getFile: function () { var e = new Error('x'); e.name = 'NotReadableError'; return Promise.reject(e); } }; }
function D(name, kids) { return { kind: 'directory', name: name, values: async function* () { for (var k of kids) yield k; } }; }
function Locked(name) { return { kind: 'directory', name: name, values: function () { return { [Symbol.asyncIterator]: function () { return { next: function () { var e = new Error('no'); e.name = 'NotAllowedError'; return Promise.reject(e); } }; } }; } }; }

(async function () {
	var tree = D('top', [
		F('a.mp4', 5000, 10), F('b.JPG', 300, 20), F('.gitignore', 10, 30),
		D('docs', [F('r.pdf', 200, 40), F('r2.pdf', 200, 50), D('empty', [D('emptier', [])]), Bad('gone.txt')]),
		D('music', [F('s.mp3', 1000, 5), F('t.mp3', 1000, 6)]),
		Locked('private')
	]);
	var progressCalls = 0;
	var raw = await S.scanHandle(tree, { onProgress: function () { progressCalls++; } });
	ok(raw, 'scan returns a result');
	eq(raw.names.length, 14, 'node count');
	for (var i = 1; i < raw.names.length; i++) ok(raw.parent[i] < i, 'parent before child for ' + raw.names[i]);
	eq(raw.errors.length, 2, 'two errors (locked folder + unreadable file)');
	ok(raw.errors.some(function (e) { return /permission/.test(e.why); }), 'permission error explained');
	ok(progressCalls >= 1, 'progress reported');

	var m = S.build(raw);
	eq(m.total[0], 5000 + 300 + 10 + 400 + 2000, 'root total');
	eq(m.files[0], 8, 'root file count includes the unreadable file');
	var docs = raw.names.indexOf('docs');
	eq(m.total[docs], 400, 'docs total');
	eq(m.files[docs], 3, 'docs files');
	eq(m.dirs[docs], 2, 'docs folders inside');
	eq(m.newest[docs], 50, 'docs newest');
	var kids0 = S.children(m, 0).map(function (i) { return raw.names[i]; });
	eq(kids0[0], 'a.mp4', 'biggest child first');
	eq(kids0[1], 'music', 'second biggest');
	eq(S.pathOf(m, raw.names.indexOf('r2.pdf')), 'top/docs/r2.pdf', 'path');
	eq(S.CATS[m.cat[raw.names.indexOf('b.JPG')]].k, 'image', 'JPG is a picture');
	eq(S.ext('.gitignore'), '', 'dot file has no extension');
	eq(S.ext('archive.tar.gz'), 'gz', 'last extension');
	eq(S.ext('noext'), '', 'no extension');

	var big = S.largestFiles(m, 3);
	eq(big.map(function (i) { return raw.names[i]; }).join(','), 'a.mp4,s.mp3,t.mp3', 'largest files');

	var bt = S.byType(m, 0);
	eq(bt.cats[0].k, 'video', 'video is biggest type');
	eq(bt.exts.filter(function (e) { return e.ext === 'mp3'; })[0].count, 2, 'mp3 count');
	eq(bt.exts.filter(function (e) { return e.ext === 'pdf'; })[0].bytes, 400, 'pdf bytes');

	var em = S.emptyFolders(m).map(function (i) { return raw.names[i]; });
	ok(em.indexOf('empty') >= 0, 'empty folder found');
	ok(em.indexOf('emptier') < 0, 'only the outermost empty folder listed');
	ok(em.indexOf('private') >= 0, 'unreadable folder counts as empty (no files seen)');

	var dg = S.sameSizeGroups(m, 1);
	eq(dg.length, 2, 'two same-size groups (pdf 200, mp3 1000)');
	eq(dg[0].size, 1000, 'groups sorted by waste');
	var split = S.splitByHash(dg[0], (function () { var h = {}; dg[0].ids.forEach(function (i) { h[i] = 'aa'; }); return h; })());
	eq(split.length, 1, 'equal hashes -> one duplicate group');
	var split2 = S.splitByHash(dg[0], { [dg[0].ids[0]]: 'aa', [dg[0].ids[1]]: 'bb' });
	eq(split2.length, 0, 'different hashes -> no duplicates');

	var ol = S.oldLarge(m, 250, 0, 100);
	eq(ol.count, 4, 'old & large: files >= 250 B older than now');
	eq(raw.names[ol.top[0]], 'a.mp4', 'old & large sorted by size');

	var sr = S.search(m, 'mp3', 10);
	eq(sr.count, 2, 'search by word');
	eq(S.search(m, '*.pdf', 10).count, 2, 'search *.pdf');
	eq(S.search(m, 'ext:pdf r2', 10).count, 1, 'search ext + word');
	eq(S.search(m, 'DOCS', 10).count, 1, 'search ignores case');
	ok(S.matcher('cafe')('Café.txt'), 'search ignores accents');

	/* fromPaths */
	var r2 = S.fromPaths([{ path: 'root/x/y/z.txt', size: 7 }, { path: 'root/x/w.png', size: 3 }, { path: 'root/top.txt', size: 1 }, { path: 'root/e', dir: true }]);
	var m2 = S.build(r2);
	eq(m2.total[0], 11, 'fromPaths total');
	eq(m2.names[0], 'root', 'fromPaths root name');
	for (i = 1; i < r2.names.length; i++) ok(r2.parent[i] < i, 'fromPaths parent first ' + r2.names[i]);
	eq(S.emptyFolders(m2).length, 1, 'fromPaths keeps an empty dir item');

	/* squarify */
	var vals = [6, 6, 4, 3, 2, 2, 1], rects = S.squarify(vals, 0, 0, 6, 4), area = 0;
	eq(rects.length, 7, 'squarify one rect per value');
	rects.forEach(function (r) {
		area += r.w * r.h;
		near(r.w * r.h, vals[r.i], 1e-9, 'area proportional for ' + r.i);
		ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 6 + 1e-9 && r.y + r.h <= 4 + 1e-9, 'inside the box');
	});
	near(area, 24, 1e-9, 'squarify fills the box');
	var worstAR = 0; rects.forEach(function (r) { worstAR = Math.max(worstAR, Math.max(r.w / r.h, r.h / r.w)); });
	ok(worstAR < 3, 'squarified (aspect ratio ' + worstAR.toFixed(2) + ')');
	eq(S.squarify([0, 0], 0, 0, 10, 10).length, 0, 'zero sizes give nothing');
	/* many values stay inside */
	var many = []; for (i = 0; i < 2000; i++) many.push(1 + (i * 7919) % 1000);
	var mr = S.squarify(many, 10, 20, 800, 500), ma = 0; mr.forEach(function (r) { ma += r.w * r.h; });
	near(ma, 400000, 1e-3, 'squarify 2000 values fills the box');

	/* sunburst */
	var arcs = S.sunburst(m, 0, 3, 0);
	var ring1 = arcs.filter(function (a) { return a.ring === 1; }), span = 0;
	ring1.forEach(function (a) { span += a.a1 - a.a0; });
	near(span, Math.PI * 2, 1e-9, 'ring 1 covers the circle');
	var sm = S.sunburst(m, 0, 3, 0.5);
	ok(sm.some(function (a) { return a.i === -1; }), 'small arcs merged');

	/* formatting */
	eq(S.fmtBytes(0), '0 B', 'fmt 0');
	eq(S.fmtBytes(1500), '1.50 KB', 'fmt KB');
	eq(S.fmtBytes(123456789), '123 MB', 'fmt MB');
	eq(S.fmtInt(1234567), '1,234,567', 'fmtInt');
	eq(S.fmtPct(0.05), '<0.1%', 'tiny pct');
	eq(S.parseSize('1.5 GB'), 1.5e9, 'parseSize GB');
	eq(S.parseSize('200k'), 200000, 'parseSize k');
	eq(S.parseSize('1 MiB'), 1048576, 'parseSize MiB');
	eq(S.parseSize('lots'), null, 'parseSize junk');
	eq(S.csvCell('=cmd'), '"=cmd"', 'CSV formula injection quoted');
	eq(S.csvCell('a,b'), '"a,b"', 'CSV comma quoted');
	var csv = S.toCSV(m, 0);
	eq(csv.split('\r\n').length - 2, m.n, 'CSV one row per node');
	ok(/top\/docs\/r\.pdf,file,200/.test(csv), 'CSV row content');
	var js = S.toJSON(m, 0, 1, 0);
	eq(js.tree.bytes, m.total[0], 'JSON root bytes');
	ok(js.tree.children && !js.tree.children.filter(function (c) { return c.name === 'docs'; })[0].children, 'JSON depth limit');
	eq(S.ageText(0, 1), 'unknown', 'ageText unknown');
	eq(S.ageText(1, 1 + 400 * 864e5), '13 months ago', 'ageText months');

	/* worker source parses */
	ok(typeof new Function(S.WORKER_SRC.replace('onmessage =', 'var onmessage =')) === 'function', 'worker source is valid JS');

	/* cancel */
	var calls = 0, cancelled = await S.scanHandle(tree, { cancelled: function () { return ++calls > 2; } });
	eq(cancelled, null, 'cancel returns null');

	/* depth limit */
	var deep = D('d0', []), cur = deep;
	for (i = 1; i < 6; i++) { var nx = D('d' + i, []); (function (p, c) { var ks = [c]; p.values = async function* () { for (var k of ks) yield k; }; })(cur, nx); cur = nx; }
	var rd = await S.scanHandle(deep, { maxDepth: 3 });
	ok(rd.errors.some(function (e) { return /Too deep/.test(e.why); }), 'depth limit reported');

	/* scale: 120k files build quickly */
	var N = 120000, items = [];
	for (i = 0; i < N; i++) items.push({ path: 'r/f' + (i % 300) + '/g' + (i % 7) + '/file' + i + '.' + ['jpg', 'mp4', 'txt'][i % 3], size: (i * 2654435761) % 100000, mtime: i });
	var t0 = Date.now(), mb = S.build(S.fromPaths(items));
	var dt = Date.now() - t0;
	ok(dt < 4000, 'build 120k files in ' + dt + ' ms');
	eq(mb.files[0], N, '120k file count');
	t0 = Date.now(); S.largestFiles(mb, 50); S.byType(mb, 0); S.sameSizeGroups(mb, 1);
	ok(Date.now() - t0 < 3000, 'lists on 120k files in ' + (Date.now() - t0) + ' ms');

	/* cloud or on this computer */
	(function () {
		var raw = S.fromPaths([
			{ path: 'OneDrive-Personal/a.jpg', size: 100, mtime: 1 },
			{ path: 'OneDrive-Personal/Vid/b.mp4', size: 1000, mtime: 1 },
			{ path: 'OneDrive-Personal/Vid/Café.mov', size: 50, mtime: 1 },
			{ path: 'OneDrive-Personal/Icon\r', size: 0, mtime: 1 },
			{ path: 'OneDrive-Personal/x.txt', size: 7, mtime: 1 }
		], 'OneDrive-Personal');
		var m = S.build(raw);
		var mac = '#mes-storage mac\n0\t40000060\t./a.jpg\n2000\t20\t./Vid/b.mp4\n0\t40000060\t./Vid/Café.mov\n2536\t8040\t./Icon\r\nnot a line\n';
		var p = S.parseLocation(mac);
		eq(p.kind, 'mac', 'mac header'); eq(p.count, 4, 'mac rows'); eq(p.bad, 1, 'bad line counted');
		ok(p.map.get('Icon\r') === 1, 'a name ending in \\r is kept on a Mac');
		var loc = S.applyLocation(m, p);
		eq(loc.matched, 4, 'matched (NFD name matches NFC)');
		eq(loc.cloudB[0], 150, 'cloud bytes'); eq(loc.localB[0], 1000, 'local bytes'); eq(loc.cloudN[0], 2, 'cloud files');
		eq(m.total[0] - loc.localB[0] - loc.cloudB[0], 7, 'unknown = not in the list');
		eq(S.largestLocal(m, 5, 0).length, 2, 'largest on-computer files');
		var w = S.parseLocation('﻿#mes-storage win\r\n5242912\ta.jpg\r\n32\tVid\\b.mp4\r\n524320\tx.txt\r\n');
		eq(w.kind, 'win', 'win header'); eq(w.map.get('a.jpg'), 2, 'recall = cloud'); eq(w.map.get('Vid/b.mp4'), 1, 'plain = local'); eq(w.map.get('x.txt'), 3, 'pinned');
		ok(S.parseLocation('hello').error, 'wrong file refused');
		ok(S.looksCloud('OneDrive-Personal') && S.looksCloud('iCloud Drive') && !S.looksCloud('Documents'), 'cloud folder names');
		ok(/CloudStorage\/'OneDrive-Personal'/.test(S.locationCommand('mac', 'OneDrive-Personal').cmd), 'mac cd guess');
		ok(!S.locationCommand('mac', 'Docs').guessed, 'no guess for other folders');
		ok(/\$env:OneDrive/.test(S.locationCommand('win', 'OneDrive').cmd), 'win cd guess');
	})();

		/* full path / open in Finder */
	eq(S.guessRootPath('mac', 'OneDrive-Personal'), '~/Library/CloudStorage/OneDrive-Personal', 'mac OneDrive guess');
	eq(S.guessRootPath('mac', 'Movies'), '', 'no guess for a plain folder');
	eq(S.guessRootPath('win', 'OneDrive'), '%OneDrive%', 'win OneDrive guess');
	eq(S.fullPath('mac', '~/Library/CloudStorage/OneDrive-Personal', 'OneDrive-Personal/MathEasySolutions/YouTube/Video Files'), '~/Library/CloudStorage/OneDrive-Personal/MathEasySolutions/YouTube/Video Files', 'mac full path');
	eq(S.fullPath('mac', '/Volumes/X', 'X'), '/Volumes/X', 'root itself');
	eq(S.fullPath('win', 'C:\\Users\\m\\OneDrive', 'OneDrive/a/b.mp4'), 'C:\\Users\\m\\OneDrive\\a\\b.mp4', 'win full path');
	eq(S.fullPath('mac', '', 'X/a'), '', 'no base = no full path');
	eq(S.cleanRootPath('mac', '"/Users/mes/Library/CloudStorage/OneDrive-Personal/"'), '~/Library/CloudStorage/OneDrive-Personal', 'mac clean');
	eq(S.cleanRootPath('win', '"C:/Users/m/OneDrive/"'), 'C:\\Users\\m\\OneDrive', 'win clean');
	eq(S.cleanRootPath('mac', 'file:///Users/mes/My%20Stuff/'), '~/My Stuff', 'file link');
	eq(S.macOpenCmd('~/A B/#x $y', false), 'open "$HOME/A B/#x \\$y"', 'terminal open, home + escaping');
	eq(S.macOpenCmd('/Volumes/X/f.mp4', true), 'open -R "/Volumes/X/f.mp4"', 'terminal reveal file');

	/* phone round: type filter, two-step duplicate check, sunburst rings */
	(function () {
		var m = S.build(S.fromPaths([{ path: 'R/a.mp4', size: 900, file: { nid: 0 } }, { path: 'R/b.jpg', size: 500, file: { nid: 1 } }, { path: 'R/x/c.jpg', size: 700, file: { nid: 2 } }, { path: 'R/x/d.txt', size: 500, file: { nid: 3 } }], 'R'));
		var img = S.catOf('jpg'), nm = function (i) { return m.names[i]; };
		eq(S.largestFiles(m, 9, 0, img).map(nm).join(), 'c.jpg,b.jpg', 'largest pictures only');
		eq(S.largestFiles(m, 9, 0, -1).length, 4, '-1 = every type');
		eq(S.largestFiles(m, 1, 0).map(nm).join(), 'a.mp4', 'no type given');
		eq(m.fileObj[m.names.indexOf('c.jpg')].nid, 2, 'the native row number survives the build');
		var g = [{ size: 5, ids: [1, 2, 3], waste: 10 }, { size: 4, ids: [7, 8], waste: 4 }];
		eq(S.needFull(g, { 1: 'a', 2: 'b', 3: 'a', 7: 'c', 8: 'd' }).join(), '1,3', 'only quick matches are read in full');
		eq(S.needFull(g, { 1: 'a', 2: null, 7: 'c' }).length, 0, 'unread files are left out');
		var T = Math.PI * 2, arc = function (r, s) { return { ring: r, a0: 0, a1: s }; };
		eq(S.sunRings([arc(1, T), arc(2, 3), arc(3, 0.05), arc(4, 0.05)], 6), 2, 'thin deep branch dropped');
		eq(S.sunRings([arc(1, T), arc(2, 3), arc(3, 2)], 2), 2, 'never more than asked');
		eq(S.sunRings([], 6), 1, 'empty folder');
	})();

	/* deleting: which copy stays, every-copy warning, files in Android's bin */
	(function () {
		var m = S.build(S.fromPaths([{ path: 'R/a (1).jpg', size: 5, mtime: 100 }, { path: 'R/a.jpg', size: 5, mtime: 900 }, { path: 'R/x/deep/a.jpg', size: 5, mtime: 900 }, { path: 'R/.trashed-1737000000-a.jpg', size: 5, mtime: 50 }], 'R'));
		var at = function (p) { for (var i = 0; i < m.n; i++) if (S.pathOf(m, i) === p) return i; return -1; };
		var a1 = at('R/a (1).jpg'), a = at('R/a.jpg'), d = at('R/x/deep/a.jpg'), t = at('R/.trashed-1737000000-a.jpg');
		eq(S.keepOne(m, [a1, d, a]), a, 'keeps the one not named like a copy, then the shorter path');
		m.mtime[d] = 10; eq(S.keepOne(m, [a1, a, d]), d, 'the oldest original stays');
		m.mtime[a] = 0; eq(S.keepOne(m, [a, d]), d, 'no date counts as newest');
		var g = S.sameSizeGroups(m, 1, 0); eq(g.length, 1, 'one set'); eq(g[0].ids.indexOf(t), -1, 'a binned file is not a copy');
		eq(JSON.stringify(S.binned('.trashed-1737000000-a b.jpg')), '{"name":"a b.jpg","until":1737000000000}', 'bin name read'); eq(S.binned('a.jpg'), null, 'normal name');
		eq(S.setsAllPicked(g, new Set([a, d])).length, 0, 'one copy left'); eq(S.setsAllPicked(g, new Set([a, d, a1])).length, 1, 'every copy picked');
	})();

	/* ---------- whole computer + browsers (places.js) ---------- */
	await (async function () {
		var W = require('./storage/places.js'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
		/* fake FileSystemEntry tree: readEntries gives batches, then an empty one */
		function FE(n, s) { return { name: n, isDirectory: false, isFile: true, file: function (a) { a({ size: s, lastModified: 1000 }); } }; }
		function DE(n, kids, err) { return { name: n, isDirectory: true, createReader: function () { var k = 0; return { readEntries: function (a, b) { if (err) { var e = new Error('x'); e.name = 'NoModificationAllowedError'; return b(e); } var part = kids.slice(k, k + 2); k += 2; a(part); } }; } }; }
		var raw = await W.scanEntry(DE('Stuff', [FE('a.mov', 500), DE('in', [FE('b.txt', 20), FE('c.txt', 30), FE('d.txt', 40)]), DE('locked', [], true), DE('none', [])]));
		var m = S.build(raw);
		eq(m.total[0], 590, 'dropped folder total'); eq(m.files[0], 4, 'dropped folder files'); eq(m.dirs[0], 3, 'dropped folder folders'); eq(raw.errors.length, 1, 'locked folder is listed'); ok(/did not let/.test(raw.errors[0].why), 'and explained');
		for (var i = 1; i < raw.names.length; i++) ok(raw.parent[i] < i, 'parents first');
		eq(await W.scanEntry(DE('X', [FE('a', 1)]), { cancelled: function () { return true; } }), null, 'cancel');
		var disk = await W.scanEntry(DE('<root>', [DE('System', [DE('Volumes', [FE('dup', 1e9)]), FE('k', 7)]), DE('Volumes', [FE('ext', 1e9)]), DE('Users', [DE('me', [FE('big.mov', 100)])])]));
		var dm = S.build(disk); eq(dm.total[0], 107, 'disk: /System/Volumes and /Volumes left out'); eq(disk.abs, '/', 'disk root known');
		eq(W.absPath('/', S.pathOf(dm, dm.names.indexOf('big.mov'))), '/Users/me/big.mov', 'full path in a disk scan');
		var wd = await W.scanEntry(DE('C_drive', [FE('x', 1)])); eq(wd.names[0], 'C:', 'windows drive name'); eq(W.absPath('win', 'C:/Users/me/a'), 'C:\\Users\\me\\a', 'windows full path'); eq(W.absPath('win', 'This PC/C:/a'), 'C:\\a', 'windows path in a list');
		var fold = await W.scanEntry(DE('Many', [FE('1', 5), FE('2', 5), FE('3', 5), FE('4', 5), FE('5', 2e6)]), { foldAfter: 2 }), fm = S.build(fold);
		eq(fm.total[0], 2000020, 'folding keeps the total'); eq(fm.files[0], 5, 'folding keeps the count'); ok(fold.names.indexOf('(2 small files)') > 0, 'small files line'); eq(S.largestFiles(fm, 9, 0).length, 3, 'a sum is not listed as a file');
		eq(S.byType(fm, 0).cats.reduce(function (a, c) { return a + c.bytes; }, 0), 2000020, 'but counts in the types');

		/* several folders in one total */
		var co = W.combine([raw, raw, fold], 'Added folders'), cm = S.build(co);
		eq(cm.total[0], 590 * 2 + 2000020, 'combined total'); eq(cm.files[0], 13, 'combined files'); ok(co.names.indexOf('Stuff (2)') > 0, 'same name twice'); ok(co.errors.some(function (e) { return e.path === 'Added folders/Stuff (2)/locked'; }), 'error paths moved');
		for (i = 1; i < co.names.length; i++) ok(co.parent[i] < i, 'combined: parents first');

		/* the command, for real, on a throw-away folder (never the real disk) */
		if (process.platform !== 'win32') {
			var T = fs.mkdtempSync(path.join(os.tmpdir(), 'mes-st-')), home = path.join(T, 'home'), br = path.join(home, process.platform === 'darwin' ? 'Library/Caches/BraveSoftware/Brave-Browser' : '.cache/BraveSoftware/Brave-Browser');
			fs.mkdirSync(path.join(br, "Default/it's a \"dir\""), { recursive: true }); fs.mkdirSync(path.join(home, 'Downloads'));
			fs.writeFileSync(path.join(br, "Default/it's a \"dir\"/big $x.bin"), Buffer.alloc(3e6, 1)); fs.writeFileSync(path.join(br, 'Default/small.txt'), 'hi');
			var deny = path.join(br, 'secret'); fs.mkdirSync(deny); fs.chmodSync(deny, 0);
			var sysn = process.platform === 'darwin' ? 'mac' : 'linux', files = function () { return cp.spawnSync('find', [home, '-type', 'f']).stdout.toString().split('\n').filter(function (x) { return x && !/mes-storage-sizes/.test(x); }).sort().join('\n'); }, before = files();
			['bash', 'zsh'].forEach(function (sh) {
				if (!fs.existsSync('/bin/' + sh)) return;
				cp.execFileSync('/bin/' + sh, ['-c', W.scanCommand(sysn, 'browsers').replace(/; open -R "\$o"/, '')], { env: { HOME: home, PATH: process.env.PATH }, stdio: 'pipe' });
				var txt = fs.readFileSync(path.join(home, 'Downloads', W.OUT), 'utf8'), rp = W.parseReport(txt);
				ok(W.isReport(txt) && !rp.error && !rp.cut && !rp.bad, sh + ': the list is read back');
				ok(rp.disk && rp.disk.total > 1e9 && rp.disk.free > 0, sh + ': disk size and free space');
				var rm = S.build(rp.raw), big = S.largestFiles(rm, 5, 0);
				eq(big.length, 1, sh + ': one file over 1 MB'); eq(W.absPath(rp.raw.abs, S.pathOf(rm, big[0])), path.join(br, "Default/it's a \"dir\"/big $x.bin"), sh + ': odd names survive');
				ok(rm.total[big[0]] >= 3e6 && rm.total[0] < 3.3e6, sh + ': sizes'); eq(rm.errors.length, 1, sh + ': the locked folder is reported');
				var u = W.browserUse(rm, true, false); eq(u.length, 1, sh + ': one browser'); eq(u[0].id + u[0].unread, 'brave1', sh + ': Brave, part unread'); eq(u[0].cache, u[0].total, sh + ': all of it cache');
			});
			eq(files(), before, 'nothing else was written or removed');
			fs.chmodSync(deny, 448); fs.rmSync(T, { recursive: true });
		}
		ok(!/\b(rm|del|Remove-Item|mv|Delete)\b/i.test(['mac', 'win', 'linux'].map(function (o) { return W.scanCommand(o, 'all') + W.scanCommand(o, 'browsers'); }).join('').replace(/delete s\[p\]/g, '')), 'the size commands delete nothing');
		['all', 'browsers'].forEach(function (w) { var c = W.scanCommand('win', w); eq((c.match(/\{/g) || []).length, (c.match(/\}/g) || []).length, 'win braces'); eq((c.match(/\(/g) || []).length, (c.match(/\)/g) || []).length, 'win brackets'); eq((c.match(/"/g) || []).length % 2, 0, 'win quotes'); ok(c.indexOf('\n') < 0, 'one line'); });

		/* a whole-disk list */
		var R = W.parseReport('#mes-storage-sizes mac all\nT\t1000\t900\t100\nd\t300\t/System/Volumes/Data/Users/me/Movies\nf\t200\t/System/Volumes/Data/Users/me/Movies/a.mov\nd\t500\t/System/Volumes/Data\nE\t/System/Volumes/Data/private/x\n'), rm2;
		ok(R.cut, 'a list without the end line is flagged'); rm2 = S.build(R.raw);
		eq(rm2.total[0], 500 * 1024, 'whole disk total'); ok(!R.raw.names.some(function (n) { return n === 'Volumes'; }), 'data volume prefix removed');
		eq(rm2.total[rm2.names.indexOf('Movies')], 300 * 1024, 'folder keeps its own total'); eq(R.raw.errors[0].path, 'This Mac/private/x', 'error path');
		var R2 = W.parseReport('#mes-storage-sizes win all\r\nT\t9000000000\t8000000000\t1000000000\r\nf\t20\tC:\\Users\\me\\AppData\\Local\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Cache\\x\r\nd\t50\tC:\\Users\\me\\AppData\\Local\\BraveSoftware\\Brave-Browser\r\nd\t100\tC:\\\r\nZ\r\n'), rm3 = S.build(R2.raw), bu = W.browserUse(rm3, true, false)[0];
		eq(rm3.total[0], 8e9, 'what the list could not see fills up to the used space'); eq(bu.total + '/' + bu.cache, '50/20', 'windows browser: total and cache inside the profile'); ok(!R2.cut, 'complete');
		ok(W.parseReport('hello').error && W.parseReport('#mes-storage-sizes mac all\nZ').error, 'wrong or empty list refused');

		/* which browser */
		[['/Users/me/Library/Application Support/Google/Chrome/Default', 'chrome'], ['C:\\Program Files\\Google\\Chrome\\Application', 'chrome'], ['C:\\Users\\me\\AppData\\Roaming\\Mozilla\\Firefox\\Profiles', 'firefox'], ['~/.config/BraveSoftware', 'brave'], ['/Applications/Safari.app', 'safari'],
			['/Users/me/Documents/chrome', ''], ['/Users/me/Movies/Arc', ''], ['/Users/me/Projects/opera', ''], ['/Users/me/Library/Application Support/Google', '']].forEach(function (x) { eq(W.browserOfPath(x[0]), x[1], 'browser of ' + x[0]); });
		['mac', 'win', 'linux'].forEach(function (o) { W.rowsFor(o).forEach(function (b) { b.data.concat(b.cache).forEach(function (p) { eq(W.browserOfPath(p), b.id, o + ' path recognised: ' + p); ok(W.protect(o, p), 'and protected: ' + p); }); }); });

		/* never offered for deleting */
		[['mac', '/'], ['mac', '/System/Library/x'], ['mac', '/usr/local/bin'], ['mac', '/Users'], ['mac', '/Users/me'], ['mac', '~'], ['mac', '/Users/me/Documents'], ['mac', '/Users/me/Library/Application Support/Foo/big'], ['mac', '/Users/me/Library/Caches/Foo'], ['mac', '~/.ssh/id'], ['mac', '/Users/me/Pictures/Photos Library.photoslibrary/originals/a.jpg'],
			['mac', '/Applications'], ['mac', '/Applications/A.app/Contents'], ['mac', '/Applications/Brave Browser.app'], ['mac', '/Volumes/USB'], ['mac', '/Users/me/a/../../../System'], ['mac', '/Users/me/a\nb'], ['mac', 'relative/x'], ['mac', ''],
			['win', 'C:\\'], ['win', 'C:\\Windows\\Temp\\x'], ['win', 'C:\\Program Files\\Foo'], ['win', 'c:\\program files (x86)'], ['win', 'C:\\ProgramData\\x'], ['win', 'C:\\pagefile.sys'], ['win', 'C:\\Users\\me'], ['win', 'C:\\Users\\me\\AppData\\Local\\Foo'], ['win', '%USERPROFILE%\\AppData\\Local\\x'], ['win', 'C:\\Users\\me\\Downloads'], ['win', 'C:\\$Recycle.Bin\\x'],
			['linux', '/etc/passwd'], ['linux', '/var/log'], ['linux', '/home/me/.config/foo'], ['linux', '/home/me'], ['linux', '/home/me/snap/x']].forEach(function (x) { ok(W.protect(x[0], x[1]), 'protected: ' + x.join(' ')); eq(W.trashCommand(x[0], [x[1]]), '', 'no command for ' + x.join(' ')); });
		[['mac', '/Users/me/Downloads/old.dmg'], ['mac', '~/Movies/a b.mov'], ['mac', '/Volumes/USB/x'], ['mac', '/Applications/Foo.app'], ['mac', '~/Library/CloudStorage/OneDrive-Personal/x'], ['win', 'C:\\Users\\me\\Downloads\\a.zip'], ['win', 'D:\\Games\\x'], ['win', '%OneDrive%\\a'], ['linux', '/home/me/Videos/x.mkv']].forEach(function (x) { eq(W.protect(x[0], x[1]), null, 'ordinary: ' + x.join(' ')); });
		eq(W.trashCommand('linux', ["/home/me/it's/$x `y`"]), "gio trash -- '/home/me/it'\\''s/$x `y`'", 'quoting');
		ok(W.trashCommand('mac', ['~/a b']).indexOf("for p in \"$HOME\"'/a b'; do") === 0, 'home written out by the shell'); ok(W.trashCommand('win', ["C:\\Users\\me\\it's"]).indexOf("'C:\\Users\\me\\it''s'") > 0, 'PowerShell quoting');
		ok(/SendToRecycleBin/.test(W.trashCommand('win', ['D:\\a\\b'])) && !/\brm\b/.test(W.trashCommand('mac', ['~/a'])), 'always the bin');
	})();

console.log(pass + ' passed, ' + fail + ' failed');
	process.exit(fail ? 1 : 0);
})();
