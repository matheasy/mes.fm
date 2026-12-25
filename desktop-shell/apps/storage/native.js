/* put into the page's own script (build.py), so it reaches the page's functions: what the program can do and a browser can't */
var NS = { platform: 'desktop', list: function () { return Promise.resolve([]); }, cancel: function () { return MESDesk.call('disk', 'cancel'); }, forget: function (p) { return MESDesk.call('disk', 'forget', p); },
	open: function (n) { return MESDesk.call('disk', 'open', n).then(function (r) { if (r && r.shown) toast('That would start a program, so it is shown in its folder instead.', 5000); }); },
	thumb: function (n) { return MESDesk.call('disk', 'thumb', n).catch(function () { return ''; }); }, hash: function (n, quick) { return MESDesk.call('disk', 'hash', n, quick); } };
var BINN = MESDesk.mac ? 'Trash' : 'Recycle Bin', FINDER = MESDesk.mac ? 'Finder' : 'File Explorer', homeNow = null;
MESDesk.bridge.onDisk(function (p) { if (busy) onProg(p); });
function deskErr(e) { toast(String(e && e.message || e), 6000); }

/* ---------- first screen: the disks, the usual folders, and what was looked at before ---------- */
function deskHome() {
	$('st-drop').className = 'st-homewrap';
	$('st-drop').innerHTML = '<div class="sd-home"><div id="sd-disks" class="sd-disks"></div><h2 class="st-h">Look at a folder</h2><div id="sd-folders" class="sd-tiles"></div>' +
		'<div class="st-pickbtns"><button type="button" class="tu-btn tu-btn--primary st-big" id="st-choose">Choose a Folder…</button><button type="button" class="tu-btn tu-btn--ghost" id="st-files" hidden></button><button type="button" class="tu-btn tu-btn--ghost" id="st-demo">Try an Example</button></div>' +
		'<p class="tu-note">Or drop folders and disks anywhere on this window.</p><div id="sd-before" hidden></div><details class="st-can"><summary>What does MES Storage see, and what does it change?</summary><p>It reads names, sizes and dates of what you pick. It opens a file only for its small picture and when you check for copies. Nothing leaves this computer. Things go to the ' + BINN + ' only when you choose them and say yes, and you can put them back from there.</p><div id="sd-mac"></div></details></div>' +
		'<input type="file" id="st-dirinput" hidden><input type="file" id="st-fileinput" hidden>';
	deskPlaces();
	$('st-drop').addEventListener('click', function (e) {
		var b = e.target.closest('[data-go],[data-path],[data-forget],[data-allow]'); if (!b || busy) return;
		if (b.hasAttribute('data-allow')) MESDesk.call('disk', 'allow');
		else if (b.hasAttribute('data-forget')) NS.forget(b.getAttribute('data-forget')).then(deskPlaces, deskErr);
		else if (b.hasAttribute('data-path')) deskScan([b.getAttribute('data-path')]);
		else MESDesk.call('disk', 'go', b.getAttribute('data-go')).then(function (r) { if (r) deskScan([r.path]); }).catch(deskErr);
	});
}
function deskPlaces() {
	return MESDesk.call('disk', 'places').then(function (p) {
		homeNow = p; if (!$('sd-disks')) return;
		$('sd-disks').innerHTML = p.disks.map(function (d) {
			var used = d.total - d.free, pc = L.pct(used, d.total);
			return '<div class="sd-disk"><span class="st-pic" aria-hidden="true">💽</span><div><div class="st-spline"><b>' + esc(d.name) + '</b><span>' + B(d.free) + ' free of ' + B(d.total) + '</span></div><div class="st-sbar' + (pc > 90 ? ' sd-full' : '') + '"><b style="width:' + pc.toFixed(1) + '%"></b></div></div><button type="button" class="tu-btn" data-go="' + esc(d.id) + '">Look at All of It</button></div>';
		}).join('');
		var ic = { home: '🏠', downloads: '⬇️', documents: '📄', desktop: '🖥️', pictures: '🖼️', movies: '🎬', videos: '🎬', music: '🎵', applications: '📦' };
		$('sd-folders').innerHTML = p.folders.map(function (f) { return '<div class="st-place"><button type="button" data-go="' + f.id + '"><span class="st-pic" aria-hidden="true">' + (ic[f.id] || '📁') + '</span><span class="st-ptx"><b>' + esc(f.name) + '</b></span></button></div>'; }).join('');
		var bf = $('sd-before'); bf.hidden = !p.before.length;
		bf.innerHTML = '<h2 class="st-h">Looked at before</h2><div class="sd-tiles">' + p.before.map(function (f) { return '<div class="st-place"><button type="button" data-path="' + esc(f.path) + '" title="' + esc(f.path) + '"><span class="st-pic" aria-hidden="true">📁</span><span class="st-ptx"><b>' + esc(f.name) + '</b><small>' + esc(f.path) + '</small></span></button><button type="button" class="st-rx" data-forget="' + esc(f.path) + '" aria-label="Take ' + esc(f.name) + ' off this list">×</button></div>'; }).join('') + '</div>';
		$('sd-mac').innerHTML = !p.mac ? '' : p.store ? '<p>macOS shows its own window the first time you pick a place: press “Look at This” there. Mail, Safari and some other apps keep their data closed to programs like this one.</p>' : '<p>macOS asks before it lets a program into Documents, Downloads, the Desktop or other apps\' data. To count everything without questions, switch MES Storage on under Full Disk Access.</p><p><button type="button" class="tu-btn tu-btn--ghost st-small" data-allow="1">Open Full Disk Access…</button></p>';
	}, deskErr);
}

/* ---------- a look at one or several folders ---------- */
function deskPick() { if (busy) return; return MESDesk.call('disk', 'pick').then(function (r) { if (r) deskScan(adding && src && src.kind === 'native' ? src.ids.concat(r.path) : [r.path]); adding = false; }).catch(deskErr); }
function deskScan(ids) {
	if (busy) return; if (!refreshing && clean.length) clean = [];
	src = { kind: 'native', ids: ids, name: '' }; showProg(true); var cancelled = false; busy = { cancel: function () { cancelled = true; NS.cancel(); } };
	return MESDesk.call('disk', 'scan', ids).then(function (r) {
		busy = null; if (cancelled || r.cancelled) { var was = refreshing; refreshing = null; paintRefresh(); showProg(false); if (was) { $('st-pick').hidden = true; } else if (M) { $('st-pick').hidden = true; $('st-res').hidden = false; } toast('Stopped.'); return; }
		finish(deskRaw(r), 'paths');
	}, function (e) { busy = null; refreshing = null; paintRefresh(); showProg(false); deskErr(e); });
}
function deskRaw(r) {
	var names = r.names.split('\0'), files = new Array(names.length);
	for (var i = 0; i < names.length; i++) files[i] = r.rest[i] ? null : { nid: i };
	var raw = { names: names, parent: r.parent, isDir: r.isDir, size: r.size, mtime: r.mtime, files: files, cnt: r.cnt, rest: r.rest, cloud: r.cloud, bases: r.bases, combo: r.combo, fold: r.fold, cloudN: r.cloudN, cloudB: r.cloudB, disk: r.disk, whole: r.whole, skipped: r.skipped };
	raw.errors = r.errors.map(function (e) { return { path: pathIn(raw, e[0]) + (e[1] ? '/' + e[1] : ''), why: e[2] }; }); return raw;
}
function pathIn(r, i) { var p = []; while (i >= 0) { p.push(r.names[i]); i = r.parent[i]; } return p.reverse().join('/'); }
/* what is only in the cloud takes no room here: counted beside the sizes, for every folder */
function deskModel(m, raw) {
	m.bases = raw.bases || null; m.fold = raw.fold || 0; m.disk = raw.disk || null; m.whole = !!raw.whole; m.cloudN = raw.cloudN || 0;
	if (raw.cloud && raw.cloudN) { m.cl = Float64Array.from(raw.cloud); for (var i = m.n - 1; i > 0; i--) m.cl[m.parent[i]] += m.cl[i]; } else m.cl = null; return m;
}
/* after things went to the bin: the same view without them */
function dropNodes(list) {
	var gone = new Uint8Array(M.n), to = new Int32Array(M.n), keep = [], r = lastRaw, open = new Set(), run = hashRun, z = zoom, h = {}; list.forEach(function (i) { gone[i] = 1; });
	for (var i = 0; i < M.n; i++) { if (i && gone[M.parent[i]]) gone[i] = 1; to[i] = gone[i] ? -1 : keep.push(i) - 1; }
	while (gone[z]) z = M.parent[z]; expanded.forEach(function (i) { if (to[i] >= 0) open.add(to[i]); }); for (var k in hashes) if (to[k] >= 0) h[to[k]] = hashes[k];
	function cut(a) { return a && a.constructor.from(keep, function (i) { return a[i]; }); }
	var raw = Object.assign({}, r, { names: cut(r.names), parent: Int32Array.from(keep, function (i) { return i ? to[r.parent[i]] : -1; }), isDir: cut(r.isDir), size: cut(r.size), mtime: cut(r.mtime), files: cut(r.files), cnt: cut(r.cnt), rest: cut(r.rest), cloud: cut(r.cloud), bases: {} });
	raw.cloudN = 0; if (raw.cloud) raw.cloud.forEach(function (c) { if (c) raw.cloudN++; }); Object.keys(r.bases || {}).forEach(function (i) { raw.bases[to[i]] = r.bases[i]; });
	lastRaw = raw; var wasZoom = zoom; M = model(raw); zoom = to[z]; sel = -1; hover = -1; expanded = open; moreN = new Map(); hashes = h; hashRun = run && run.done && run.zoom === wasZoom ? Object.assign({}, run, { zoom: zoom }) : null;
	clean = clean.map(function (i) { return to[i]; }).filter(function (i) { return i >= 0; }); picked.clear(); picking = false; renderAll(); pickBar();
}
function toBin(list) {
	if (deleting || !list.length || !M || !src || src.kind !== 'native') return Promise.resolve(false);
	list = list.filter(function (i) { return nid(i) >= 0; }).filter(function (i, k, a) { return !a.some(function (o) { return o !== i && L.isInside(M, i, o); }); });
	var by = {}, m = M; list.forEach(function (i) { by[nid(i)] = i; }); var all = confirmedSets && list.length ? L.setsAllPicked(confirmedSets, new Set(list)) : [];
	deleting = true;
	return MESDesk.call('disk', 'trash', Object.keys(by).map(Number), all.length ? 'this includes every copy of ' + (all.length === 1 ? 'one file' : N(all.length) + ' files') + ', so none would be left.' : '').then(function (r) {
		deleting = false; if (m !== M || r.cancelled) return false; var t = 0; r.done.forEach(function (k) { t += M.total[by[k]]; }); if (r.done.length) dropNodes(r.done.map(function (k) { return by[k]; }));
		var s = r.done.length ? 'Moved ' + N(r.done.length) + (r.done.length === 1 ? ' thing' : ' things') + ' (' + B(t) + ') to the ' + BINN + '. The space is free once you empty it.' : '';
		if (r.failed.length) s += (s ? ' ' : '') + N(r.failed.length) + (r.failed.length === 1 ? ' was' : ' were') + ' left alone: ' + r.failed[0][1]; toast(s, 9000); return r.done.length > 0;
	}, function (e) { deleting = false; deskErr(e); return false; });
}
function deskCan(i) { return !!(src && src.kind === 'native' && nid(i) >= 0); }
function deskShow(i) { return MESDesk.call('disk', 'show', nid(i)).catch(function () { toast('It is not there any more. Press Refresh.'); }); }
function deskBtns(i, cls) {
	if (!deskCan(i)) return '';
	return (M.isDir[i] ? '' : '<button type="button" class="tu-btn ' + cls + '" data-sd="open">Open</button>') + '<button type="button" class="tu-btn ' + (M.isDir[i] ? '' : 'tu-btn--ghost ') + cls + '" data-sd="show">Show in ' + FINDER + '</button>' + (MESDesk.mac && !M.isDir[i] ? '<button type="button" class="tu-btn tu-btn--ghost ' + cls + '" data-sd="look">Quick Look</button>' : '');
}
function deskDo(a, i) { if (a === 'open') NS.open(nid(i)).catch(deskErr); else if (a === 'show') deskShow(i); else if (a === 'look') MESDesk.call('disk', 'look', nid(i)).catch(deskErr); else if (a === 'bin') toBin([i]); }
function deskCloud(i) { return M.cl && M.cl[i] ? '<div>☁️ ' + B(M.cl[i]) + ' more only in the cloud</div>' : ''; }
