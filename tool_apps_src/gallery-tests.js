// node tool_apps_src/gallery-tests.js -- the pure part of MES Gallery (tool_apps_src/gallery/lib.js)
'use strict';
var G = require('./gallery/lib.js'), assert = require('assert'), n = 0;
function t(name, fn) { try { fn(); n++; } catch (e) { console.error('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }
function near(a, b, eps, msg) { assert.ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' vs ' + b); }

t('kind by ending', function () {
	assert.strictEqual(G.kindOf('IMG_1.JPG'), 'image');
	assert.strictEqual(G.kindOf('a.heic'), 'image');
	assert.strictEqual(G.kindOf('clip.MOV'), 'video');
	assert.strictEqual(G.kindOf('x.mkv'), 'video');
	assert.strictEqual(G.kindOf('notes.txt'), null);
	assert.strictEqual(G.kindOf('noext', 'image/png'), 'image');
	assert.strictEqual(G.kindOf('.DS_Store'), null);
	assert.ok(G.showable('a.webp') && !G.showable('a.heic') && !G.showable('a.avi'));
});
function bytes(arr, len) { var u = new Uint8Array(len || Math.max(64, arr.length)); arr.forEach(function (b, i) { u[i] = typeof b === 'string' ? b.charCodeAt(0) : b; }); return u; }
function str(s) { return s.split(''); }
t('sniff magic bytes', function () {
	assert.deepStrictEqual(G.sniff(bytes([0xFF, 0xD8, 0xFF, 0xE0])), { kind: 'image', ext: 'jpg' });
	assert.strictEqual(G.sniff(bytes([0x89].concat(str('PNG')))).ext, 'png');
	assert.strictEqual(G.sniff(bytes(str('GIF89a'))).ext, 'gif');
	assert.strictEqual(G.sniff(bytes(str('RIFF....WEBPVP8 '))).ext, 'webp');
	assert.strictEqual(G.sniff(bytes(str('RIFF....AVI LIST'))).kind, 'video');
	assert.strictEqual(G.sniff(bytes(str('....ftypheic'))).ext, 'heic');
	assert.strictEqual(G.sniff(bytes(str('....ftypavif'))).ext, 'avif');
	assert.strictEqual(G.sniff(bytes(str('....ftypqt  '))).ext, 'mov');
	assert.strictEqual(G.sniff(bytes(str('....ftypisom'))).ext, 'mp4');
	assert.strictEqual(G.sniff(bytes([0x1A, 0x45, 0xDF, 0xA3].concat(str('....webm')))).ext, 'webm');
	assert.strictEqual(G.sniff(bytes(str('<?xml version="1.0"?><svg xmlns="x">'))).ext, 'svg');
	assert.strictEqual(G.sniff(bytes(str('hello world, plain text'))), null);
});
t('image size from headers', function () {
	var png = bytes([0x89].concat(str('PNG'), [13, 10, 26, 10, 0, 0, 0, 13], str('IHDR'), [0, 0, 0x0F, 0xA0, 0, 0, 0x0B, 0xB8]));
	assert.deepStrictEqual(G.imageSize(png), { w: 4000, h: 3000, o: 1 });
	var gif = bytes(str('GIF89a').concat([0x40, 0x01, 0xF0, 0x00]));
	assert.deepStrictEqual(G.imageSize(gif), { w: 320, h: 240, o: 1 });
	var vp8x = bytes(str('RIFF....WEBPVP8X').concat([0, 0, 0, 0, 0, 0, 0, 0, 0x7F, 0x07, 0, 0x37, 0x04, 0]));
	assert.deepStrictEqual(G.imageSize(vp8x), { w: 1920, h: 1080, o: 1 });
	// JPEG: SOI, APP1 Exif with orientation 6 (rotated 90), SOF0 3000x4000 stored -> shown 3000 wide is the stored height
	var exif = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0];
	var app1 = str('Exif').concat([0, 0], exif), len = app1.length + 2;
	var jpg = [0xFF, 0xD8, 0xFF, 0xE1, len >> 8, len & 255].concat(app1, [0xFF, 0xC0, 0, 17, 8, 0x0B, 0xB8, 0x0F, 0xA0, 3]);
	assert.deepStrictEqual(G.imageSize(bytes(jpg, 200)), { w: 3000, h: 4000, o: 6 });
	var jpg2 = [0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, 0xFF, 0xC2, 0, 17, 8, 0x01, 0xE0, 0x02, 0x80, 3];
	assert.deepStrictEqual(G.imageSize(bytes(jpg2, 64)), { w: 640, h: 480, o: 1 });
	assert.strictEqual(G.imageSize(bytes([0xFF, 0xD8, 0xFF, 0xE0, 0, 60], 30)), null);
});
t('dates', function () {
	var d = new Date(G.exifDate('2024:05:01 12:34:56'));
	assert.deepStrictEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getSeconds()], [2024, 4, 1, 12, 56]);
	assert.strictEqual(G.exifDate('0000:00:00 00:00:00'), null);
	assert.strictEqual(G.exifDate(''), null);
	var n1 = new Date(G.nameDate('IMG_20240501_123456.jpg'));
	assert.deepStrictEqual([n1.getFullYear(), n1.getMonth(), n1.getDate(), n1.getHours(), n1.getMinutes()], [2024, 4, 1, 12, 34]);
	assert.ok(G.nameDate('Screenshot 2023-11-30 at 09.15.02.png'));
	assert.ok(G.nameDate('VID-20220101-WA0003.mp4'));
	assert.strictEqual(G.nameDate('IMG_1234.jpg'), null);
	assert.strictEqual(G.nameDate('20241399_bad.jpg'), null);
	assert.strictEqual(G.dateOf({ taken: 5, named: 4, mtime: 3 }), 5);
	assert.strictEqual(G.dateOf({ named: 4, mtime: 3 }), 4);
});
function it(name, o) { o = o || {}; var p = o.folder ? o.folder + '/' + name : name; return { name: name, path: p, folder: o.folder || '', kind: G.kindOf(name), ext: G.ext(name), size: o.size || 0, mtime: o.mtime || 0, taken: o.taken || 0, w: o.w, h: o.h, rkey: G.rateKey(name, o.size || 0) }; }
t('natural sort and keys', function () {
	var L = [it('IMG 10.jpg'), it('img 2.jpg'), it('IMG 1.jpg')];
	assert.deepStrictEqual(G.sortItems(L, 'name', 1).map(function (x) { return x.name; }), ['IMG 1.jpg', 'img 2.jpg', 'IMG 10.jpg']);
	assert.deepStrictEqual(G.sortItems(L, 'name', -1).map(function (x) { return x.name; })[0], 'IMG 10.jpg');
	var D = [it('a.jpg', { mtime: 300 }), it('b.jpg', { mtime: 100, taken: 500 }), it('c.jpg', { mtime: 200 })];
	assert.deepStrictEqual(G.sortItems(D, 'date', 1).map(function (x) { return x.name; }), ['c.jpg', 'a.jpg', 'b.jpg']);
	var S = [it('a.mp4', { size: 9 }), it('b.jpg', { size: 3 })];
	assert.strictEqual(G.sortItems(S, 'size', -1)[0].name, 'a.mp4');
	assert.strictEqual(G.sortItems(S, 'type', 1)[0].name, 'b.jpg');
	var R = [it('a.jpg'), it('b.jpg'), it('c.jpg')], rt = {}; rt[R[1].rkey] = { r: 5 }; rt[R[2].rkey] = { f: 1 };
	assert.deepStrictEqual(G.sortItems(R, 'rating', -1, rt).map(function (x) { return x.name; }), ['b.jpg', 'c.jpg', 'a.jpg']);
	var r1 = G.sortItems(R, 'random', 1, null, 7).map(function (x) { return x.name; }), r2 = G.sortItems(R, 'random', 1, null, 7).map(function (x) { return x.name; });
	assert.deepStrictEqual(r1, r2);
	assert.strictEqual(G.sortItems(R, 'name', 1).length, 3);
	assert.strictEqual(R[0].name, 'a.jpg'); // input not changed
});
t('filter', function () {
	var L = [it('Beach day.jpg', { folder: 'Holiday/Été' }), it('beach.mp4'), it('cat.png', { folder: 'Pets' })], rt = {};
	rt[L[2].rkey] = { f: 1, r: 4 };
	assert.strictEqual(G.filterItems(L, { q: 'beach' }).length, 2);
	assert.strictEqual(G.filterItems(L, { q: 'ete' }).length, 1);
	assert.strictEqual(G.filterItems(L, { q: 'beach -day' }).length, 1);
	assert.strictEqual(G.filterItems(L, { q: '.mp4' }).length, 1);
	assert.strictEqual(G.filterItems(L, { q: 'ext:png' }).length, 1);
	assert.strictEqual(G.filterItems(L, { kind: 'video' }).length, 1);
	assert.strictEqual(G.filterItems(L, { kind: 'image' }).length, 2);
	assert.strictEqual(G.filterItems(L, { kind: 'fav' }, rt).length, 1);
	assert.strictEqual(G.filterItems(L, { minRating: 3 }, rt).length, 1);
});
t('grouping', function () {
	var a = new Date(2024, 4, 1, 10).getTime(), b = new Date(2024, 4, 1, 20).getTime(), c = new Date(2023, 0, 5).getTime();
	var L = [it('1.jpg', { taken: a, folder: 'X' }), it('2.mp4', { mtime: b, folder: 'Y' }), it('3.jpg', { taken: c, folder: 'X' }), it('4.jpg')];
	var day = G.groupItems(L, 'day');
	assert.deepStrictEqual(day.map(function (g) { return g.items.length; }), [2, 1, 1]);
	assert.strictEqual(day[0].label, 'Wednesday, May 1, 2024');
	assert.strictEqual(day[2].label, 'No date');
	assert.strictEqual(G.groupItems(L, 'month')[0].label, 'May 2024');
	assert.deepStrictEqual(G.groupItems(L, 'year').map(function (g) { return g.key; }), ['2024', '2023', 'none']);
	assert.deepStrictEqual(G.groupItems(L, 'folder').map(function (g) { return g.label; }), ['X', 'Y', 'Top folder']);
	assert.deepStrictEqual(G.groupItems(L, 'type').map(function (g) { return g.label + g.items.length; }), ['Photos3', 'Videos1']);
	assert.strictEqual(G.groupItems(L, 'none').length, 1);
});
t('justified rows fill the width', function () {
	var asp = [1.5, 1, 0.66, 1.78, 1.33, 1.5, 0.75, 2, 1, 1.5];
	var rows = G.justify(asp.slice(), 1000, 200, 4);
	var count = 0;
	rows.forEach(function (r, k) {
		count += r.items.length;
		var last = r.items[r.items.length - 1];
		if (k < rows.length - 1) { near(last.x + last.w, 1000, 0.01, 'row ' + k + ' ends at the edge'); assert.ok(r.h <= 200 + 1e-9 && r.h > 100, 'height ' + r.h); }
		else assert.ok(r.h <= 200 + 1e-9);
		r.items.forEach(function (c, j) { if (j) near(c.x, r.items[j - 1].x + r.items[j - 1].w + 4, 0.01); });
	});
	assert.strictEqual(count, asp.length);
	near(rows[1].y, rows[0].h + 4);
	// a single very wide panorama is capped instead of making a 20 px row
	var p = G.justify([12], 1000, 200, 4); assert.ok(p[0].h >= 1000 / 6 - 1e-9);
	assert.deepStrictEqual(G.justify([], 1000, 200, 4), []);
});
t('masonry + squares', function () {
	var m = G.masonry([1, 0.5, 2, 1, 1], 900, 200, 10);
	assert.strictEqual(m.cols, 4);
	near(m.colW, (900 - 30) / 4);
	assert.strictEqual(m.pos[4].x, m.pos[2].x); // the 2:1 picture made column 3 the shortest
	m.pos.forEach(function (p) { assert.ok(p.x + p.w <= 900 + 1e-9); });
	var s = G.squares(7, 500, 100, 4);
	assert.strictEqual(s.cols, 4); near(s.size, (500 - 12) / 4); near(s.height, 2 * s.size + 4);
	assert.strictEqual(s.pos[4].x, 0); near(s.pos[4].y, s.size + 4);
});
t('page layout with group headings', function () {
	var L = [it('1.jpg', { folder: 'A', w: 400, h: 300 }), it('2.jpg', { folder: 'A', w: 300, h: 400 }), it('3.jpg', { folder: 'B', w: 400, h: 400 })];
	var groups = G.groupItems(L, 'folder');
	['justified', 'square', 'masonry', 'list'].forEach(function (v) {
		var lay = G.layout(groups, { width: 600, size: 150, gap: 4, view: v }, function (x) { return x.w / x.h; });
		assert.strictEqual(lay.tiles.length, 3, v);
		assert.strictEqual(lay.heads.length, 2, v);
		assert.ok(lay.heads[1].y > lay.tiles[0].y, v + ' second heading below the first group');
		assert.ok(lay.tiles[2].y >= lay.heads[1].y + lay.heads[1].h, v);
		assert.ok(lay.height >= lay.tiles[2].y + lay.tiles[2].h - 1e-9, v);
	});
	var flat = G.layout(G.groupItems(L, 'none'), { width: 600, size: 150, view: 'list', listH: 50 }, function () { return 1; });
	assert.strictEqual(flat.heads.length, 0); assert.strictEqual(flat.height, 150);
	var vis = G.visible(flat.tiles, 60, 90); assert.deepStrictEqual(vis, [1]);
});
t('viewer fit maths', function () {
	near(G.fitScale('fit', 4000, 3000, 1000, 1000, 0), 0.25);
	near(G.fitScale('fit', 4000, 3000, 1000, 1000, 90), 0.25);
	near(G.fitScale('fit', 4000, 2000, 1000, 1000, 90), 0.25);
	near(G.fitScale('fill', 4000, 2000, 1000, 1000, 0), 0.5);
	near(G.fitScale('fit', 200, 100, 1000, 1000, 0), 5);
	near(G.fitScale('fit', 200, 100, 1000, 1000, 0, { noUpscale: true }), 1);
	near(G.fitScale('actual', 200, 100, 1000, 1000, 0, { dpr: 2 }), 0.5);
	near(G.fitScale('custom', 200, 100, 1000, 1000, 0, { pct: 150 }), 1.5);
	var c = G.clampPan(900, -900, 1, 2000, 1000, 1000, 800, 0); near(c.x, 500); near(c.y, -100);
	var c2 = G.clampPan(50, 50, 0.1, 2000, 1000, 1000, 800, 0); near(c2.x, 0); near(c2.y, 0);
	var z = G.zoomAbout(0, 0, 1, 2, 100, 50); near(z.s, 2); near(z.x, -100); near(z.y, -50);
	near(G.zoomAbout(0, 0, 30, 2, 0, 0, 0.1, 40).s, 40);
});
t('video speed + A-B loop', function () {
	near(G.speedStep(1, 1), 1.1); near(G.speedStep(1, -1), 0.9); near(G.speedStep(0.3, -1), 0.25); near(G.speedStep(4, 1), 4);
	near(G.speedStep(1.25, 1, 0.25), 1.5);
	assert.strictEqual(G.fmtSpeed(1), '1×'); assert.strictEqual(G.fmtSpeed(0.25), '0.25×'); assert.strictEqual(G.fmtSpeed(1.1), '1.1×');
	assert.strictEqual(G.abCheck(5, 2, 4), 2); assert.strictEqual(G.abCheck(3, 2, 4), null); assert.strictEqual(G.abCheck(1, 2, 4), 2);
	assert.strictEqual(G.abCheck(5, 2, null), null); assert.strictEqual(G.abCheck(5, 4, 4), null);
	assert.deepStrictEqual(G.setAB({}, 'a', 3), { a: 3, b: undefined });
	assert.deepStrictEqual(G.setAB({ a: 3 }, 'b', 7, 6), { a: 3, b: 6 });
	assert.deepStrictEqual(G.setAB({ a: 5 }, 'b', 2), { a: 2, b: 5 });
	assert.deepStrictEqual(G.setAB({ a: 1, b: 4 }, 'a', 6), { a: 6, b: null });
	near(G.posterTime(60), 5); near(G.posterTime(10), 1); near(G.posterTime(0.3), 0.15); near(G.posterTime(NaN), 0.5);
	assert.strictEqual(G.nextIndex(0, 5, -1, true), 4); assert.strictEqual(G.nextIndex(4, 5, 1, false), 4); assert.strictEqual(G.nextIndex(2, 5, 1), 3);
});
t('formatters + paths', function () {
	assert.strictEqual(G.fmtBytes(999), '999 B'); assert.strictEqual(G.fmtBytes(1500), '1.5 KB'); assert.strictEqual(G.fmtBytes(2345678), '2.35 MB');
	assert.strictEqual(G.fmtDur(65), '1:05'); assert.strictEqual(G.fmtDur(3725), '1:02:05'); assert.strictEqual(G.fmtTime(1.5, true), '0:01.50');
	assert.strictEqual(G.mp(4000, 3000), '12 MP');
	assert.deepStrictEqual(G.splitPath('Photos/2024/a.jpg', true), { name: 'a.jpg', folder: '2024' });
	assert.deepStrictEqual(G.splitPath('a.jpg', true), { name: 'a.jpg', folder: '' });
	assert.strictEqual(G.thumbKey({ path: 'x/a.jpg', size: 5, mtime: 9 }, 480), 'x/a.jpg|5|9|480');
	var s = G.summary([it('a.jpg', { size: 10, mtime: 5 }), it('b.mp4', { size: 20, mtime: 9 })]);
	assert.deepStrictEqual([s.images, s.videos, s.bytes, s.first, s.last], [1, 1, 30, 5, 9]);
	assert.strictEqual(G.plural(1, 'photo'), '1 photo'); assert.strictEqual(G.plural(1200, 'photo'), '1,200 photos');
});
t('hidden files and duplicates', function () {
	var a = it('x.jpg', { size: 10, mtime: 1 }), b = it('x.jpg', { size: 10, mtime: 2 }), c = it('y.jpg', { size: 11, mtime: 3 }), d = it('z.jpg', { size: 10, mtime: 0, folder: 'f' });
	assert.notStrictEqual(G.hideKey(a), G.hideKey(b)); assert.ok(G.sameFile(a, it('x.jpg', { size: 10, mtime: 1 })));
	var H = {}; H[G.hideKey(a)] = 1;
	assert.deepStrictEqual(G.filterItems([a, b, c], { hidden: H }).map(function (x) { return x.mtime; }), [2, 3]);
	assert.deepStrictEqual(G.filterItems([a, b, c], { hidden: H, kind: 'hidden' }), [a]);
	assert.strictEqual(G.sizeBuckets([a, b, c, d]).length, 1);
	a.hash = b.hash = d.hash = 'h'; c.hash = 'h';
	var sets = G.dupSets([a, b, c, d]);
	assert.strictEqual(sets.length, 1); assert.strictEqual(sets[0][0], d); assert.strictEqual(sets[0].length, 3);
	d._dup = 1; d._dupN = 3; assert.strictEqual(G.groupItems([d], 'dup')[0].label, 'Same picture: 3 copies');
});
t('sound files', function () {
	assert.strictEqual(G.kindOf('song.MP3'), 'audio'); assert.strictEqual(G.kindOf('a.flac'), 'audio'); assert.strictEqual(G.kindOf('x', 'audio/ogg'), 'audio');
	assert.strictEqual(G.mimeOf('a.m4a'), 'audio/mp4'); assert.ok(G.showable('a.wav'));
	assert.strictEqual(G.sniff(bytes(str('RIFF....WAVEfmt '))).kind, 'audio');
	assert.strictEqual(G.sniff(bytes(str('ID3\x04\x00\x00\x00\x00\x00\x00ab'))).ext, 'mp3');
	assert.strictEqual(G.sniff(bytes(str('....ftypM4A isom'))).ext, 'm4a');
	assert.strictEqual(G.filterItems([{ kind: 'audio', name: 'a.mp3' }, { kind: 'image', name: 'b.jpg' }], { kind: 'audio' }).length, 1);
	assert.strictEqual(G.summary([{ kind: 'audio', size: 1 }]).sounds, 1);
	// ID3v2.3 tag with one APIC frame
	var img = []; for (var i = 0; i < 200; i++) img.push(i & 255);
	var body = [0].concat(str('image/png'), [0, 3], str('cv'), [0], img);
	var fr = str('APIC').concat([0, 0, 0, body.length, 0, 0], body), sz = fr.length;
	var tag = str('ID3').concat([3, 0, 0, (sz >> 21) & 127, (sz >> 14) & 127, (sz >> 7) & 127, sz & 127], fr);
	var pic = G.id3Picture(bytes(tag));
	assert.strictEqual(pic.mime, 'image/png'); assert.strictEqual(pic.bytes.length, 200); assert.strictEqual(pic.bytes[5], 5);
	assert.strictEqual(G.id3Picture(bytes(str('ID3\x03\x00\x00\x00\x00\x00\x00'))), null);
});

/* ================= search in plain words (gallery/search.js) and file details (gallery/meta.js) ================= */
var S = require('./gallery/search.js'), M = require('./gallery/meta.js'), fs = require('fs'), path = require('path');
var NOW = new Date(2026, 11, 21, 15).getTime();
var CTX = { now: NOW, ca: true, tags: ['Family', 'Road trip'], cams: ['Apple iPhone 15 Pro', 'Canon EOS R5'],
	places: [{ city: 'Vancouver', admin: 'British Columbia', country: 'Canada', cc: 'CA' }, { city: 'Paris', admin: 'Île-de-France', country: 'France', cc: 'FR' }],
	find: function (n) { return n === 'paris' ? { name: 'Paris', lat: 48.85, lon: 2.35 } : null; } };
function shape(q, o) { return S.parse(q, Object.assign({}, CTX, o || {})).groups.map(function (g) { return g.map(function (e) { return (e.neg ? '!' : '') + e.t + ':' + e.label; }).join(' | '); }).sort().join(' & '); }
function is(q, want, o) { assert.strictEqual(shape(q, o), want, q); }
t('search: dates in plain words', function () {
	is('last summer', 'date:Jun – Aug 2026'); is('last summer', 'date:Jun – Aug 2025', { now: new Date(2026, 6, 4).getTime() }); is('last summer', 'date:Dec 2025 – Feb 2026', { south: true });
	is('Dec 2024', 'date:Dec 2024'); is('dec 25 2024', 'date:Dec 25, 2024'); is('25th of December 2024', 'date:Dec 25, 2024'); is('2024-07-04', 'date:Jul 4, 2024');
	is('12/25/2024', 'date:Dec 25, 2024'); is('5/6/2024', 'date:Jun 5, 2024', { dmy: true }); is('5/6/2024', 'date:May 6, 2024');
	is('between 2019 and 2021', 'date:2019–2021'); is('from june to august 2023', 'date:Jun – Aug 2023'); is('june 5 - 12, 2023', 'date:Jun 5 – Jun 12, 2023'); is('5-12 june 2023', 'date:Jun 5 – Jun 12, 2023');
	is('june to august', 'months:Jun – Aug, any year'); is('before march 2020', 'date:Before Mar 2020'); is('since 2024', 'date:Since 2024'); is('3 years ago', 'date:2023'); is('last december', 'date:Dec 2025');
	is('yesterday', 'date:Dec 20, 2026'); is('last weekend', 'date:Dec 19 – Dec 20, 2026'); is('last friday', 'date:Dec 18, 2026'); is('last 30 days', 'date:Nov 21 – Dec 21, 2026');
	is('last christmas', 'date:Dec 24 – Dec 26, 2025'); is('winter 2023-24', 'date:Dec 2023 – Feb 2024'); is('90s', 'date:1990–1999'); is('late 2022', 'date:Sep – Dec 2022');
	is('easter 2024', 'date:Mar 29 – Apr 1, 2024'); is('thanksgiving 2024', 'date:Oct 12 – Oct 14, 2024'); is('thanksgiving 2024', 'date:Nov 28 – Dec 1, 2024', { ca: false });
	assert.strictEqual(S.dateExpr('feb 30 2024', { now: NOW, ws: 0 }), null); assert.strictEqual(S.dateExpr('banana', { now: NOW, ws: 0 }), null);
});
t('search: type, size, camera, place, tags, stars and leftovers', function () {
	is('beach photos last summer in Vancouver 4+ stars -screenshots', '!name:Screenshots & date:Jun – Aug 2026 & kind:Photos & place:📍 Vancouver & stars:★★★★ or more & text:beach');
	is('videos longer than 2 minutes', 'dur:≥ 2 min & kind:Videos'); is('iphone portrait over 10 mb', 'cam:📷 iPhone & orient:Portrait & size:≥ 10 MB'); is('4k videos', 'kind:Videos & short:4k');
	is('vancouver or paris', 'place:📍 Vancouver | place:📍 Paris'); is('photos and videos', 'kind:Photos | kind:Videos'); is('near paris', 'near:📍 Near Paris'); is('road trip', 'tag:🏷 Road trip');
	is('#family', 'tag:🏷 Family'); is('dog on the beach', 'text:dog on the beach'); is('sunset without people', '!text:people & text:sunset'); is('png files', 'ext:.png'); is('.mp4', 'ext:.mp4');
	is('tag:"road trip"', 'tag:🏷 Road trip'); is('photos of the', 'kind:Photos'); is('', ''); is('   -  ', '');
	is('may', 'every:May, any year'); is('#', 'text:#'); is('red (car)', 'text:red car');
});
var LIB = [
	{ name: 'IMG_1.jpg', path: 'Trip/IMG_1.jpg', folder: 'Trip', ext: 'jpg', kind: 'image', size: 12e6, w: 4032, h: 3024, taken: new Date(2026, 6, 10, 14).getTime(), cam: 'Apple iPhone 15 Pro', gps: [49.28, -123.12], place: CTX.places[0] },
	{ name: 'dog.png', path: 'dog.png', folder: '', ext: 'png', kind: 'image', size: 2e5, w: 600, h: 900, mtime: new Date(2024, 11, 25, 9).getTime() },
	{ name: 'clip.mp4', path: '2019 party/clip.mp4', folder: '2019 party', ext: 'mp4', kind: 'video', size: 9e8, w: 3840, h: 2160, dur: 400, mtime: new Date(2025, 1, 2, 23).getTime() },
	{ name: 'Screenshot 2024-05-01.png', path: 'Screenshot 2024-05-01.png', folder: '', ext: 'png', kind: 'image', size: 4e5, w: 1000, h: 1000, named: new Date(2024, 4, 1, 12).getTime() }
];
function found(q, ai) {
	var p = S.parse(q, CTX), rt = { 'dog.png': { r: 5, f: 1 } }, tg = { 'IMG_1.jpg': ['Family'] };
	return LIB.filter(function (it) { return S.match(it, p, { rate: function (i) { return rt[i.name]; }, tags: function (i) { return tg[i.name]; }, ai: ai || null }); }).map(function (it) { return it.name[0]; }).join('');
}
t('search: finds the right files', function () {
	assert.strictEqual(found('last summer'), 'I'); assert.strictEqual(found('christmas'), 'd'); assert.strictEqual(found('christmas 2024 or 2026'), 'Id'); assert.strictEqual(found('vancouver'), 'I'); assert.strictEqual(found('bc'), 'I'); assert.strictEqual(found('iphone'), 'I');
	assert.strictEqual(found('near vancouver'), 'I', 'unknown "near" falls back to the words'); assert.strictEqual(found('family'), 'I'); assert.strictEqual(found('5 stars'), 'd'); assert.strictEqual(found('favourites'), 'd');
	assert.strictEqual(found('2019'), 'c', 'a year also finds a folder called that'); assert.strictEqual(found('-2019'), 'IdS'); assert.strictEqual(found('.png'), 'dS');
	assert.strictEqual(found('screenshots'), 'S'); assert.strictEqual(found('not screenshots'), 'Idc'); assert.strictEqual(found('long videos'), 'c'); assert.strictEqual(found('at night'), ''); assert.strictEqual(found('portrait'), 'd'); assert.strictEqual(found('square'), 'S');
	assert.strictEqual(found('over 5 mb photos'), 'I'); assert.strictEqual(found('untagged'), 'dcS'); assert.strictEqual(found('no location'), 'dcS'); assert.strictEqual(found('4k'), 'Ic'); assert.strictEqual(found(''), 'IdcS'); assert.strictEqual(found('zebra'), '');
	var asked = []; assert.strictEqual(found('zebra by a river 2026', function (ph) { asked.push(ph); return new Set([LIB[0], LIB[1]]); }), 'I'); assert.strictEqual(asked[0], 'zebra by a river');
	assert.strictEqual(found('-zebra', function () { return new Set([LIB[0]]); }), 'dcS');
});
t('search: taking a chip out leaves the rest', function () {
	var q = 'beach photos last summer or 2019', p = S.parse(q, CTX);
	assert.strictEqual(S.without(q, p.els.filter(function (e) { return e.label === '2019'; })[0]), 'beach photos last summer'); assert.strictEqual(S.without('beach -2019', S.parse('beach -2019', CTX).els[1]), 'beach');
	p.els.forEach(function (e) { assert.ok(e.b <= q.length && e.a < e.b); });
	var f = S.facets(LIB, function (i) { return i === LIB[0] ? ['Family'] : []; }); assert.deepStrictEqual(f.years, [['2026', 1], ['2025', 1], ['2024', 2]]); assert.deepStrictEqual(f.places, [['Vancouver', 1]]); assert.deepStrictEqual(f.tags, [['Family', 1]]);
});
t('search: AI scores to hits', function () {
	var sc = []; for (var i = 0; i < 100; i++) sc.push([i, i < 5 ? 0.12 - i * 0.004 : -0.01 + (i % 7) * 0.002]);
	assert.deepStrictEqual(S.pickHits(sc).map(function (x) { return x[0]; }), [0, 1, 2, 3, 4]); assert.strictEqual(S.pickHits(sc.map(function (x) { return [x[0], x[1] - 0.2]; })).length, 0, 'nothing like it here = no hits'); assert.strictEqual(S.pickHits([]).length, 0);
});
t('search: odd input never throws', function () {
	['((((', '"', '-"', 'or or', 'tag:', '\\', '****', 'from to', 'between and', '99/99/9999', '😀 😀', new Array(500).join('ab '), 'near ', '- - -', '2019 - ', 'last 0 days', '5 stars or', 'İstanbul'].forEach(function (q) { var p = S.parse(q, CTX); LIB.forEach(function (it) { S.match(it, p, { rate: function () {}, tags: function () {} }); }); p.els.forEach(function (e) { S.without(q, e); }); });
});
/* made-up MP4 boxes */
function B(type, parts) { var body = Buffer.concat(parts.map(function (x) { return Buffer.isBuffer(x) ? x : typeof x === 'string' ? Buffer.from(x, 'latin1') : u4(x); })), h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); }
function u4(n) { var b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; }
function moov() {
	var t0 = Date.UTC(2024, 6, 1, 12) / 1000 + 2082844800, mat = Buffer.alloc(36), key = 'com.apple.quicktime.location.ISO6709', val = '+49.2827-123.1207+010.000/';
	mat.writeUInt32BE(0x10000, 4);   // turned 90 degrees
	var tk = B('tkhd', [Buffer.alloc(40), mat, u4(1920 * 65536), u4(1080 * 65536)]);
	var k = B('keys', [u4(0), u4(1), u4(8 + key.length), 'mdta', key]), data = B('data', [u4(1), u4(0), val]), item = Buffer.concat([u4(8 + data.length), u4(1), data]);
	return B('moov', [B('mvhd', [u4(0), u4(t0), u4(t0), u4(600), u4(600 * 75), Buffer.alloc(80)]), B('trak', [tk]), B('meta', [B('hdlr', [Buffer.alloc(25)]), k, B('ilst', [item])])]);
}
t('details: video date, length, size and place', function () {
	var m = M.mp4Meta(new Uint8Array(moov())); assert.strictEqual(m.taken, Date.UTC(2024, 6, 1, 12)); assert.strictEqual(m.dur, 75); assert.deepStrictEqual([m.w, m.h], [1080, 1920]); near(m.gps[0], 49.2827); near(m.gps[1], -123.1207);
	assert.strictEqual(M.parse6709('+00.0000+000.0000/'), null); assert.deepStrictEqual(M.parse6709('-33.86+151.21/'), [-33.86, 151.21]); assert.deepStrictEqual(M.mp4Meta(new Uint8Array(40)).gps, null);
});
t('details: HEIC EXIF and size, keywords saved by other programs', function () {
	var X = require('./exif-viewer/lib.js'), make = 'Apple\0', tiff = Buffer.concat([Buffer.from('MM\0*'), u4(8), Buffer.from([0, 1, 0x01, 0x0F, 0, 2, 0, 0, 0, 6, 0, 0, 0, 26]), u4(0), Buffer.from(make)]);
	var f = Buffer.concat([B('ftyp', ['heic', u4(0)]), B('ispe', [u4(0), u4(512), u4(512)]), B('ispe', [u4(0), u4(4032), u4(3024)]), B('irot', [Buffer.from([1])]), Buffer.alloc(50), Buffer.from('Exif\0\0'), tiff, Buffer.alloc(40)]);
	assert.deepStrictEqual(M.heicSize(new Uint8Array(f)), { w: 3024, h: 4032, o: 1 }); var ex = X.parse(M.heicExif(new Uint8Array(f))); assert.ok(ex.rows.some(function (r) { return r.name === 'Camera make' && r.value === 'Apple'; }), JSON.stringify(ex.rows)); assert.strictEqual(M.heicExif(new Uint8Array(100)), null);
	var x = M.xmpInfo(new Uint8Array(Buffer.from('junk<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:Description xmp:Rating="4"><dc:subject><rdf:Bag><rdf:li>Café &amp; cake</rdf:li><rdf:li>Mom</rdf:li></rdf:Bag></dc:subject></rdf:Description></x:xmpmeta>'))); assert.deepStrictEqual(x, { tags: ['Café & cake', 'Mom'], r: 4 }); assert.strictEqual(M.xmpInfo(new Uint8Array(30)), null);
});
t('details: nearest town, offline', function () {
	var P = new M.Places(JSON.parse(fs.readFileSync(path.join(__dirname, '../mes.fm/gallery/data/places.json'), 'utf8')));
	function at(a, b) { var p = P.at(a, b); return p ? [p.city, p.admin, p.country].join(', ') : null; }
	assert.strictEqual(at(49.2827, -123.1207), 'Vancouver, British Columbia, Canada'); assert.strictEqual(at(48.8584, 2.2945).split(', ')[0], 'Paris', 'the Eiffel Tower'); assert.strictEqual(at(49.2488, -122.9805).split(', ')[0], 'Burnaby', 'a town next to a bigger one keeps its name'); assert.strictEqual(at(-33.8568, 151.2153).split(', ')[2], 'Australia'); assert.strictEqual(at(0, -150), null); assert.strictEqual(at(-17.7, 179.9).split(', ').pop(), 'Fiji', 'across the date line');
	assert.strictEqual(P.find('paris').country, 'France'); assert.strictEqual(P.find('zurich').name, 'Zürich'); assert.strictEqual(P.find('nowhereville'), null);
});
setTimeout(function () {
	var file = Buffer.concat([B('ftyp', ['isom']), B('mdat', [Buffer.alloc(5000)]), moov()]), reads = 0;
	M.findMoov(function (a, b) { reads += b - a; return Promise.resolve(new Uint8Array(file.subarray(a, b))); }, file.length).then(function (u) { assert.strictEqual(M.mp4Meta(u).dur, 75); assert.ok(reads < 1500, 'the video data itself is never read'); console.log('moov at the end found: ok'); }).catch(function (e) { console.error('FAIL findMoov: ' + e.message); process.exitCode = 1; });
}, 0);
console.log(n + ' test groups passed' + (process.exitCode ? ' (with failures above)' : ''));
