/* MES Dice Templates (mes.fm/dice-templates): the page. Geometry, nets, tabs and sheets are in lib.js (MESDice). */
(function () {
	'use strict';
	var D = window.MESDice, $ = function (id) { return document.getElementById(id); }, root = $('dt'); if (!root || !D) return;
	var KEY = 'mes-dice-templates:v1', NS = 'http://www.w3.org/2000/svg';
	var us = /^en-(US|CA)|^es-(MX|US)|^fr-CA/.test(navigator.language || '');
	var DEF = { die: 'd6', join: 'tabs', size: 'sheet', per: 1, mm: 50, unit: 'mm', copies: 1, cols: 2, rows: 2, split: false, paper: us ? 'letter' : 'a4', pw: 210, ph: 297, stock: 'card', margin: 6, mode: 'dots', pip: 'dot', list: 'Jump\nClap\nSpin\nHop\nDance\nFreeze', theme: 'white', c1: '#ffd54a', c2: '#1d1d1d', big: 100, font: 'sans', outline: false, letters: false, net: 0 };
	var st = {}, photos = [], L = null, prev = null, imgs = {}, show = 'fold';
	var THEMES = [
		{ id: 'white', name: 'White', f: ['#ffffff'], c: '#111111' }, { id: 'red', name: 'Casino red', f: ['#c81e2b'], c: '#ffffff' }, { id: 'gold', name: 'Black and gold', f: ['#1b1b1f'], c: '#f2c14e' }, { id: 'rainbow', name: 'Rainbow', f: ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#b197fc'], c: '#1d1d1d' },
		{ id: 'pastel', name: 'Pastel', f: ['#ffd6e0', '#ffe8c7', '#fff6c2', '#d3f5dc', '#cfeaff', '#e4d9ff'], c: '#3b3557' }, { id: 'ocean', name: 'Ocean', f: ['#023e8a', '#0077b6', '#0096c7', '#00b4d8'], c: '#ffffff' }, { id: 'forest', name: 'Forest', f: ['#2d6a4f', '#40916c', '#1b4332'], c: '#fefae0' }, { id: 'candy', name: 'Candy', f: ['#ff70a6', '#70d6ff'], c: '#ffffff' },
		{ id: 'wood', name: 'Wood', f: ['#d9a566', '#cf9853'], c: '#4a2c0f' }, { id: 'night', name: 'Glow', f: ['#14082b'], c: '#7dffb2' }, { id: 'own', name: 'My colours', f: null, c: null }
	];
	var FONTS = { sans: 'Helvetica, Arial, sans-serif', round: '"Chalkboard SE", "Comic Sans MS", "Comic Neue", cursive, sans-serif', serif: 'Georgia, "Times New Roman", serif', slab: '"Courier New", Courier, monospace', black: '"Arial Black", Impact, Arial, sans-serif' };
	var IDEAS = [
		['🎲', 'Classic dot die', { die: 'd6', mode: 'dots', pip: 'dot', theme: 'white', size: 'sheet', per: 1 }, 'normal board game'], ['🏟️', 'Giant party die', { die: 'd6', mode: 'dots', pip: 'dot', theme: 'rainbow', size: 'poster', cols: 3, rows: 3 }, 'big huge large sheets'], ['✂️', 'No-glue cube', { die: 'd6', mode: 'dots', join: 'slots', theme: 'white', size: 'sheet', per: 1 }, 'folds slots tabs'],
		['🐉', 'd20 for role-playing', { die: 'd20', mode: 'numbers', theme: 'gold', size: 'sheet', per: 1 }, 'dnd rpg dungeons'], ['📷', 'Photo cube', { die: 'd6', mode: 'photos', theme: 'white', size: 'sheet', per: 1 }, 'family picture gift'], ['💕', 'Hearts die', { die: 'd6', mode: 'dots', pip: 'heart', theme: 'pastel', size: 'sheet', per: 1 }, 'valentine love'],
		['📖', 'Story dice', { die: 'd6', mode: 'list', list: '🏰\n🐉\n🧙\n🚀\n🌧️\n🗝️', theme: 'pastel', size: 'sheet', per: 1 }, 'emoji pictures tale'], ['🤸', 'Exercise die', { die: 'd6', mode: 'list', list: '10 star jumps\n5 push-ups\n10 squats\nRun on the spot\n15 s plank\nTouch your toes', theme: 'ocean', size: 'sheet', per: 1 }, 'gym sport pe move'], ['🧹', 'Chore die', { die: 'd6', mode: 'list', list: 'Dishes\nVacuum\nLaundry\nTrash\nDust\nFree pass!', theme: 'candy', size: 'sheet', per: 1 }, 'housework family'],
		['✖️', 'Times table d12', { die: 'd12', mode: 'list', list: '× 1\n× 2\n× 3\n× 4\n× 5\n× 6\n× 7\n× 8\n× 9\n× 10\n× 11\n× 12', theme: 'rainbow', size: 'sheet', per: 1 }, 'math school multiplication'], ['➕', 'Maths signs', { die: 'd6', mode: 'list', list: '+\n−\n×\n÷\n=\n?', theme: 'rainbow', size: 'sheet', per: 1 }, 'math school operations'], ['🍕', 'What do we eat?', { die: 'd8', mode: 'list', list: 'Pizza\nSushi\nTacos\nPasta\nCurry\nSalad\nBurgers\nLeftovers', theme: 'pastel', size: 'sheet', per: 1 }, 'food dinner decision'],
		['🤔', 'Yes, no, maybe', { die: 'd6', mode: 'list', list: 'Yes\nNo\nMaybe\nAsk again\nYes!\nNo way', theme: 'night', size: 'sheet', per: 1 }, 'decision magic'], ['😀', 'Feelings die', { die: 'd6', mode: 'list', list: '😀\n😢\n😡\n😱\n😴\n🥰', theme: 'pastel', size: 'sheet', per: 1 }, 'emotions emoji'], ['🔤', 'Letter d24', { die: 'd24', mode: 'list', list: 'A\nB\nC\nD\nE\nF\nG\nH\nI\nJ\nK\nL\nM\nN\nO\nP\nR\nS\nT\nU\nV\nW\nY\nZ', theme: 'rainbow', size: 'sheet', per: 1 }, 'alphabet word game spelling'], ['🖍️', 'Colour-in die', { die: 'd6', mode: 'numbers', outline: true, theme: 'white', size: 'sheet', per: 1 }, 'kids hollow draw'],
		['🐜', 'Tiny 16 mm dice', { die: 'd6', mode: 'dots', pip: 'dot', theme: 'white', size: 'mm', mm: 16, copies: 12 }, 'small standard real size'], ['🏷️', 'Stickers for a wooden cube', { die: 'd6', mode: 'dots', join: 'none', split: true, stock: 'sticker', size: 'mm', mm: 40, copies: 1, theme: 'white' }, 'sticker blocks'], ['🪵', 'Log roller', { die: 'b6', mode: 'numbers', theme: 'wood', size: 'sheet', per: 1 }, 'barrel stick']
	];
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
	function r2(x) { return Math.round(x * 100) / 100; }
	function toast(t) { var e = $('dt-toast'); e.textContent = t; e.classList.add('tu-toast--show'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('tu-toast--show'); }, 2600); }
	function theme() { for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === st.theme) return THEMES[i].f ? THEMES[i] : { f: [st.c1], c: st.c2 }; return THEMES[0]; }

	/* ---------- what is drawn on each side: a list of simple marks, used by the sheets (SVG) and the 3D view (canvas) ---------- */
	var mc = document.createElement('canvas').getContext('2d'), EMO = /\p{Extended_Pictographic}/u, WORD = /[\p{L}\p{N}]/u;
	function widthOf(t) { mc.font = '700 100px ' + FONTS[st.font]; return mc.measureText(t).width / 72; }   // in units of the height of a capital
	function wrap(t, k) { var w = t.split(/\s+/), best = null; if (w.length < k) return null; (function go(i, left, acc) { if (left === 1) { var a = acc.concat([w.slice(i).join(' ')]), m = Math.max.apply(null, a.map(widthOf)); if (!best || m < best.m) best = { m: m, a: a }; return; } for (var j = i + 1; j <= w.length - left + 1; j++) go(j, left - 1, acc.concat([w.slice(i, j).join(' ')])); })(0, k, []); return best; }
	function textMark(P, t, fill, k) {
		if (EMO.test(t) && !WORD.test(t)) { var n = Math.max(1, Array.from(t.replace(/[\uFE0F\u200D]/g, '')).length > 2 && !/\u200D/.test(t) ? 2 : 1), e = D.fitText(P, n * 1.1); return { k: 'text', emo: 1, x: e.x, y: e.y, a: e.a, fs: e.h * 0.9 * fill, lines: [t], c: k }; }
		var best = null, words = t.split(/\s+/).length;
		for (var q = 1; q <= Math.min(4, words); q++) { var w = wrap(t, q), H = 1 + (q - 1) * 1.45, f = D.fitText(P, Math.max(w.m, 0.3) / H), cap = f.h / H; if (!best || cap > best.cap * 1.05) best = { cap: cap, f: f, a: w.a }; }
		return { k: 'text', x: best.f.x, y: best.f.y, a: best.f.a, cap: best.cap * fill, r: best.f.r, lines: best.a, c: k };
	}
	function pip(kind, x, y, r) {   // outline points of one pip, y up
		var a = [], i, t; if (kind === 'dot') { for (i = 0; i < 28; i++) a.push([x + r * Math.cos(i * Math.PI / 14), y + r * Math.sin(i * Math.PI / 14)]); return a; }
		if (kind === 'square') return [[x - r * 0.85, y - r * 0.85], [x + r * 0.85, y - r * 0.85], [x + r * 0.85, y + r * 0.85], [x - r * 0.85, y + r * 0.85]];
		if (kind === 'star') { for (i = 0; i < 10; i++) { t = Math.PI / 2 + i * Math.PI / 5; var q = i % 2 ? r * 0.52 : r * 1.25; a.push([x + q * Math.cos(t), y + q * Math.sin(t)]); } return a; }
		for (i = 0; i < 36; i++) { t = i * Math.PI / 18; a.push([x + r * 1.15 * Math.pow(Math.sin(t), 3), y + r * 1.15 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 15]); } return a;
	}
	function art(d, piece, o) {   // {face: {fill, marks}}
		var S = D.solid(d.solid), th = theme(), out = {}, mode = st.mode === 'photos' ? 'blank' : st.mode, list = st.list.split('\n'), C = D.content(d, { mode: mode, list: list }), big = st.big / 100, minCap = 1e9, rotIx = {};
		D.order(d).forEach(function (v, i) { rotIx[S.num[i]] = v; });
		piece.faces.forEach(function (F) {
			var q = S.num.indexOf(F.f), c = C[q], P = F.p, M = [], v = rotIx[F.f] || 1, fill = th.f[(Math.min(v, S.num.length + 1 - v) + (v * 2 > S.num.length + 1 ? Math.ceil(th.f.length / 2) : 0)) % th.f.length], ink = th.c, m = D.middle(P);
			if (q < 0) { out[F.f] = { fill: th.f[0], marks: [] }; return; }
			if (st.mode === 'photos') { var im = photos[q]; if (im) { var far = 0, ft = D.fitText(P, 1); P.forEach(function (p) { far = Math.max(far, Math.hypot(p[0] - m.x, p[1] - m.y)); }); M.push({ k: 'img', im: im, x: m.x, y: m.y, a: ft.a, r: far, z: big, P: P }); } }
			else if (d.corner && mode !== 'blank') {   // d4: every corner has its number, upright when that corner is on top
				S.faces[F.f].v.forEach(function (vx, i) { var p = P[i], t = mode === 'list' ? String(list.filter(function (x) { return x.trim(); })[vx % Math.max(1, list.filter(function (x) { return x.trim(); }).length)] || '').trim() : String(vx + 1), a = Math.atan2(p[1] - m.y, p[0] - m.x), R = Math.hypot(p[0] - m.x, p[1] - m.y), cap = Math.min(m.r * 0.42, m.r * 0.8 / Math.max(0.6, widthOf(t))) * big; M.push(EMO.test(t) && !WORD.test(t) ? { k: 'text', emo: 1, x: m.x + Math.cos(a) * R * 0.47, y: m.y + Math.sin(a) * R * 0.47, a: a, fs: m.r * 0.55 * big, lines: [t], c: ink } : { k: 'text', x: m.x + Math.cos(a) * R * 0.47, y: m.y + Math.sin(a) * R * 0.47, a: a, cap: cap, lines: [t], c: ink }); });
			}
			else if (c.kind === 'pips') {
				var f = D.fitText(P, 1), g = m.r * (c.n > 6 || P.length === 3 ? 0.52 : 0.5), pr = m.r * (c.n > 6 || P.length === 3 ? 0.16 : 0.185) * big, ux = Math.cos(f.a), uy = Math.sin(f.a);
				D.PIPS[c.n].forEach(function (z) { var X = z[0] * g, Y = z[1] * g; M.push({ k: 'pip', p: pip(st.pip, 0, 0, pr).map(function (s) { return [m.x + (X + s[0]) * uy + (Y + s[1]) * ux, m.y - (X + s[0]) * ux + (Y + s[1]) * uy]; }), c: ink }); });
			}
			else if (c.kind === 'num' || c.kind === 'text') { var T = textMark(P, c.text, big * (c.kind === 'num' ? 0.62 : 0.94), ink); T.line = c.line; if (c.kind === 'num') { T.num = 1; minCap = Math.min(minCap, T.cap); } M.push(T); }
			out[F.f] = { fill: fill, marks: M };
		});
		Object.keys(out).forEach(function (f) { out[f].marks.forEach(function (T) { if (T.num) T.cap = Math.min(minCap * 1.25, T.cap); }); });   // numbers about the same size on every side
		return out;
	}

	/* ---------- a sheet as SVG (mm) ---------- */
	function pathOf(P, f) { return 'M' + P.map(function (p) { var q = f(p); return r2(q[0]) + ' ' + r2(q[1]); }).join('L') + 'Z'; }
	var clipN = 0;
	function pieceSVG(d, piece, A, f, ang, groups) {   // f: piece mm (y up) -> sheet mm (y down); ang = turn of the piece in radians
		var g = { art: '', cut: '', fold: '' }, ol = st.outline;
		piece.faces.forEach(function (F) {
			var a = A[F.f]; g.art += '<path d="' + pathOf(F.p, f) + '" fill="' + a.fill + '"/>';
			a.marks.forEach(function (m) {
				if (m.k === 'pip') { g.art += '<path d="' + pathOf(m.p, f) + '" ' + (ol ? 'fill="none" stroke="' + m.c + '" stroke-width="0.35"' : 'fill="' + m.c + '"') + '/>'; return; }
				var c = f([m.x, m.y]), rot = r2(90 - (m.a + ang) * 180 / Math.PI);
				if (m.k === 'img') { var id = 'dtc' + (++clipN), s = 2 * m.r * Math.max(1, m.z), w = m.im.w >= m.im.h ? s * m.im.w / m.im.h : s, h = m.im.w >= m.im.h ? s : s * m.im.h / m.im.w; g.art += '<clipPath id="' + id + '"><path d="' + pathOf(m.P, f) + '"/></clipPath><g clip-path="url(#' + id + ')"><image href="' + m.im.src + '" transform="translate(' + r2(c[0]) + ' ' + r2(c[1]) + ') rotate(' + rot + ')" x="' + r2(-w / 2) + '" y="' + r2(-h / 2) + '" width="' + r2(w) + '" height="' + r2(h) + '" preserveAspectRatio="xMidYMid slice"/></g>'; return; }
				var fs = m.emo ? m.fs : m.cap / 0.72, n = m.lines.length, lh = m.emo ? 0 : m.cap * 1.45, y0 = m.emo ? fs * 0.35 : m.cap / 2 - (n - 1) * lh / 2;
				g.art += '<g transform="translate(' + r2(c[0]) + ' ' + r2(c[1]) + ') rotate(' + rot + ')" font-family="' + esc(FONTS[st.font]) + '" font-weight="700" font-size="' + r2(fs) + '" text-anchor="middle" ' + (ol && !m.emo ? 'fill="none" stroke="' + m.c + '" stroke-width="' + r2(Math.max(0.25, fs * 0.02)) + '"' : 'fill="' + m.c + '"') + '>' + m.lines.map(function (t, i) { return '<text x="0" y="' + r2(y0 + i * lh) + '">' + esc(t) + '</text>'; }).join('') + (m.line ? '<path d="M' + r2(-m.cap * 0.32) + ' ' + r2(y0 + m.cap * 0.2) + 'h' + r2(m.cap * 0.64) + '" stroke="' + m.c + '" stroke-width="' + r2(m.cap * 0.09) + '"/>' : '') + '</g>';
			});
		});
		piece.tabs.forEach(function (t) { g.art += '<path d="' + pathOf(t.p, f) + '" fill="' + (t.k === 'in' ? '#cfd6de' : '#eef1f4') + '"/>'; });
		if (st.letters || st.split) piece.edges.forEach(function (E) {
			var l = Math.hypot(E.b[0] - E.a[0], E.b[1] - E.a[1]), nx = (E.b[1] - E.a[1]) / l, ny = -(E.b[0] - E.a[0]) / l, s = Math.min(3.4, l * 0.13), mx = (E.a[0] + E.b[0]) / 2, my = (E.a[1] + E.b[1]) / 2, c = f([mx - nx * s * 0.75, my - ny * s * 0.75]);
			g.art += '<text x="' + r2(c[0]) + '" y="' + r2(c[1] + s * 0.36) + '" font-family="Helvetica, Arial, sans-serif" font-size="' + r2(s) + '" text-anchor="middle" fill="#7a8490" stroke="#ffffff" stroke-width="' + r2(s * 0.12) + '" paint-order="stroke">' + E.name + '</text>';
		});
		piece.lines.forEach(function (q) { var a = f(q.a), b = f(q.b), s = 'M' + r2(a[0]) + ' ' + r2(a[1]) + 'L' + r2(b[0]) + ' ' + r2(b[1]); if (q.k === 'fold') g.fold += '<path d="' + s + '"/>'; else g.cut += '<path d="' + s + '"' + (q.k === 'slit' ? ' stroke="#d3152a" stroke-width="0.6"' : '') + '/>'; });
		if (groups) return g;
		return g.art + '<g fill="none" stroke="#6d7782" stroke-width="0.3" stroke-dasharray="2 1.3">' + g.fold + '</g><g fill="none" stroke="#111" stroke-width="0.35" stroke-linecap="round">' + g.cut + '</g>';
	}
	function mapper(it, m, H) { var T = D.TURN[it.t], c = T[0], s = T[1]; return function (p) { return [m + p[0] * c - p[1] * s + it.x, H - m - 7 - (p[0] * s + p[1] * c + it.y)]; }; }
	function inch(mm) { return (mm / 25.4).toFixed(mm < 254 ? 1 : 0).replace(/\.0$/, ''); }
	function sheetSVG(job, i) {
		var s = job.L.sheets[i], W = job.paper.w, H = job.paper.h, m = job.margin, pw = W - 2 * m, ph = H - 2 * m - 7, x = '', tag = job.L.tiles ? ', ' + s.tag : '', id = 'dtc' + (++clipN), ruler = pw > 190 ? 50 : 20, fs = Math.min(2.7, pw / 62);
		x += '<svg xmlns="' + NS + '" viewBox="0 0 ' + r2(W) + ' ' + r2(H) + '" width="' + r2(W) + 'mm" height="' + r2(H) + 'mm"><rect width="' + r2(W) + '" height="' + r2(H) + '" fill="#ffffff"/>';
		if (job.L.tiles) x += '<clipPath id="' + id + '"><rect x="' + m + '" y="' + m + '" width="' + r2(pw) + '" height="' + r2(ph) + '"/></clipPath><g clip-path="url(#' + id + ')">';
		s.items.forEach(function (it) { x += pieceSVG(job.d, it.piece, job.art(it.piece), mapper(it, m, H), it.t * Math.PI / 60); });
		if (job.L.tiles) {
			x += '</g><g fill="none" stroke="#2f7fd1" stroke-width="0.25">'; var lap = job.L.lap;
			if (s.c > 0) x += '<path d="M' + m + ' ' + m + 'v' + r2(ph) + '"/>'; if (s.r > 0) x += '<path d="M' + m + ' ' + m + 'h' + r2(pw) + '"/>';
			if (s.c < s.cols - 1) x += '<path stroke-dasharray="1 1.5" d="M' + r2(W - m - lap) + ' ' + m + 'v' + r2(ph) + '"/>'; if (s.r < s.rows - 1) x += '<path stroke-dasharray="1 1.5" d="M' + m + ' ' + r2(m + ph - lap) + 'h' + r2(pw) + '"/>';
			x += '</g>';
		}
		x += '<g font-family="Helvetica, Arial, sans-serif" font-size="' + r2(fs) + '" fill="#555"><text x="' + m + '" y="' + r2(H - m - 0.6) + '">' + esc(job.d.name + ', ' + Math.round(job.L.height) + ' mm (' + inch(job.L.height) + ' in) tall. Sheet ' + (i + 1) + ' of ' + job.L.sheets.length + tag + '. Print at 100%.') + '</text><text x="' + m + '" y="' + r2(H - m - 3.9) + '" fill="#888">mes.fm/dice-templates</text>';
		x += '<text x="' + r2(W - m) + '" y="' + r2(H - m - 3.2) + '" text-anchor="end">' + ruler + ' mm</text><path d="M' + r2(W - m - ruler) + ' ' + r2(H - m - 2.2) + 'v1.8h' + ruler + 'v-1.8" fill="none" stroke="#333" stroke-width="0.3"/></g></svg>';
		return x;
	}
	function mapSVG(job) {   // the whole net with the sheets drawn over it
		var s0 = job.L.sheets[0]; if (!job.L.tiles || st.split || job.L.pieces.length > 1) return '';
		var pw = job.paper.w - 2 * job.margin, ph = job.paper.h - 2 * job.margin - 7, W = s0.cols * (pw - D.LAP) + D.LAP, H = s0.rows * (ph - D.LAP) + D.LAP, it = s0.items[0], T = D.TURN[it.t], ox = it.x + s0.c * (pw - D.LAP), oy = it.y + (s0.rows - 1 - s0.r) * (ph - D.LAP);
		var f = function (p) { return [p[0] * T[0] - p[1] * T[1] + ox, H - (p[0] * T[1] + p[1] * T[0] + oy)]; }, x = '<svg xmlns="' + NS + '" viewBox="0 0 ' + r2(W) + ' ' + r2(H) + '" role="img" aria-label="How the sheets go together"><g>' + pieceSVG(job.d, it.piece, job.art(it.piece), f, it.t * Math.PI / 60) + '</g>';
		job.L.sheets.forEach(function (s, i) { if (s.copy) return; var X = s.c * (pw - D.LAP), Y = s.r * (ph - D.LAP); x += '<rect x="' + r2(X) + '" y="' + r2(Y) + '" width="' + r2(pw) + '" height="' + r2(ph) + '" fill="none" stroke="#2f7fd1" stroke-width="' + r2(W / 250) + '"/><text x="' + r2(X + pw * 0.08) + '" y="' + r2(Y + W * 0.055) + '" font-family="Helvetica, Arial" font-weight="700" font-size="' + r2(W * 0.045) + '" fill="#2f7fd1" stroke="#ffffff" stroke-width="' + r2(W * 0.008) + '" paint-order="stroke">' + (i + 1) + '</text>'; });
		return x + '</svg>';
	}
	function makeJob(die, over) {
		var d = D.die(die), p = D.paper(st.paper, st.pw, st.ph), o = { solid: d.solid, join: st.join, split: st.split, net: st.net, paper: p, margin: st.margin, size: st.size, per: st.per, mm: st.mm, cols: st.cols, rows: st.rows, copies: st.size === 'mm' ? st.copies : 1 };
		for (var k in over || {}) o[k] = over[k];
		var job = { d: d, paper: p, margin: st.margin, L: D.layout(o) }, done = []; job.art = function (pc) { for (var i = 0; i < done.length; i++) if (done[i][0] === pc) return done[i][1]; var a = art(d, pc); done.push([pc, a]); return a; }; return job;
	}

	/* ---------- 3D view: the real net, folded along its own folds ---------- */
	var cv = $('dt-cv'), cx = cv.getContext('2d'), fold = 1, Q = [1, 0, 0, 0], anim = 0, model = null;
	function qm(a, b) { return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]; }
	function qa(x, y, z, t) { var l = Math.hypot(x, y, z) || 1, s = Math.sin(t / 2) / l; return [Math.cos(t / 2), x * s, y * s, z * s]; }
	function qr(q, v) { var w = q[0], x = q[1], y = q[2], z = q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }
	function qn(q) { var l = Math.hypot(q[0], q[1], q[2], q[3]); return q.map(function (x) { return x / l; }); }
	function slerp(a, b, t) { var c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (c < 0) { b = b.map(function (x) { return -x; }); c = -c; } if (c > 0.9995) return qn(a.map(function (x, i) { return x + (b[i] - x) * t; })); var h = Math.acos(c), s = Math.sin(h), p = Math.sin((1 - t) * h) / s, q = Math.sin(t * h) / s; return a.map(function (x, i) { return x * p + b[i] * q; }); }
	function qframe(n, up) {   // the turn that brings normal n to the viewer and up to the top of the screen
		var x = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]], m = [x, up, n], t = m[0][0] + m[1][1] + m[2][2], s, q;
		if (t > 0) { s = Math.sqrt(t + 1) * 2; q = [s / 4, (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s]; }
		else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [(m[2][1] - m[1][2]) / s, s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s]; }
		else if (m[1][1] > m[2][2]) { s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][2] - m[2][0]) / s, (m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s]; }
		else { s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[1][0] - m[0][1]) / s, (m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4]; }
		return qn(q);
	}
	function setModel() {
		var d = D.die(st.die), S = D.solid(d.solid), ns = D.netsOf(d.solid, st.join), net = ns[st.net % ns.length], pc = D.build(S, net, 30, st.join, 16), byF = {};
		pc.faces.forEach(function (F) { byF[F.f] = F; }); model = { d: d, S: S, pc: pc, art: art(d, pc), byF: byF, flat: 0, solid: 0 }; pose(0); model.flat = model.R; model.c0 = model.c; pose(1); model.solid = model.R;
	}
	function hinge(M, a, b, t) {   // M: net plane -> space as {o, x, y, z (unit vectors)}; fold about the line a -> b, away from the printed side
		var l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dy = (b[1] - a[1]) / l, c = Math.cos(t), s = Math.sin(t), rx = dy, ry = -dx;   // (rx, ry) points to the folding part
		function at(p) { return [0, 1, 2].map(function (i) { return M.o[i] + M.x[i] * p[0] + M.y[i] * p[1]; }); }
		var D3 = [0, 1, 2].map(function (i) { return M.x[i] * dx + M.y[i] * dy; }), R3 = [0, 1, 2].map(function (i) { return M.x[i] * rx + M.y[i] * ry; }), N = R3.map(function (v, i) { return v * c - M.z[i] * s; }), Z = M.z.map(function (v, i) { return v * c + R3[i] * s; });
		var X = D3.map(function (v, i) { return v * dx + N[i] * rx; }), Y = D3.map(function (v, i) { return v * dy + N[i] * ry; }), A = at(a); return { o: A.map(function (v, i) { return v - X[i] * a[0] - Y[i] * a[1]; }), x: X, y: Y, z: Z };
	}
	function pose(t) {
		var m = model, pos = {}, all = [], n = 0, c = [0, 0, 0]; m.pos = pos;
		m.pc.faces.forEach(function (F) {
			if (F.par < 0) pos[F.f] = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
			else { var P = m.byF[F.par].p; pos[F.f] = hinge(pos[F.par], P[F.pe], P[(F.pe + 1) % P.length], Math.acos(Math.max(-1, Math.min(1, D.dot(m.S.faces[F.f].n, m.S.faces[F.par].n)))) * t); }
		});
		function at(M, p) { return [0, 1, 2].map(function (i) { return M.o[i] + M.x[i] * p[0] + M.y[i] * p[1]; }); }
		m.at = at; m.pc.faces.forEach(function (F) { F.p.forEach(function (p) { var q = at(pos[F.f], p); all.push(q); }); var mid = D.middle(F.p), z = at(pos[F.f], [mid.x, mid.y]); n++; c[0] += z[0]; c[1] += z[1]; c[2] += z[2]; });
		if (t < 0.02) { var b = D.box(m.pc.pts); c = [b.x + b.w / 2, b.y + b.h / 2, 0]; n = 1; }
		m.c = c.map(function (v) { return v / n; }); m.R = 0; all.forEach(function (q) { m.R = Math.max(m.R, Math.hypot(q[0] - m.c[0], q[1] - m.c[1], q[2] - m.c[2])); });
		m.tabs = m.pc.tabs.map(function (T) { var F = m.byF[T.f], g = m.S.faces[T.f].nb[T.i][0], al = Math.acos(Math.max(-1, Math.min(1, D.dot(m.S.faces[T.f].n, m.S.faces[g].n)))); return { T: T, M: hinge(pos[T.f], F.p[T.i], F.p[(T.i + 1) % F.p.length], Math.min(Math.PI * 0.97, al + 0.12) * t) }; });
	}
	function draw() {
		if (!model || show !== 'fold') return;
		var w = cv.clientWidth, h = cv.clientHeight, dp = Math.min(2.5, window.devicePixelRatio || 1); if (!w) return; if (cv.width !== Math.round(w * dp) || cv.height !== Math.round(h * dp)) { cv.width = Math.round(w * dp); cv.height = Math.round(h * dp); }
		var e = fold * fold * (3 - 2 * fold); pose(e); var m = model, R = m.flat + (m.solid - m.flat) * e, k = Math.min(w, h) * 0.46 / Math.max(R, m.R * 0.9) * dp, q = slerp([1, 0, 0, 0], Q, Math.min(1, e * 1.2)), list = [];
		cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height);
		function add(M, P, it) { var X = qr(q, M.x), Y = qr(q, M.y), Z = qr(q, M.z), O = qr(q, [M.o[0] - m.c[0], M.o[1] - m.c[1], M.o[2] - m.c[2]]), s = 0; P.forEach(function (p) { s += O[2] + X[2] * p[0] + Y[2] * p[1]; }); list.push({ z: s / P.length + (it.tab ? -0.4 : 0), T: [X[0] * k, -X[1] * k, Y[0] * k, -Y[1] * k, cv.width / 2 + O[0] * k, cv.height / 2 - O[1] * k], n: Z, P: P, it: it }); }
		if (e < 0.985) m.tabs.forEach(function (t) { add(t.M, t.T.p, { tab: t.T }); });   // closed: the tabs are inside
		m.pc.faces.forEach(function (F) { add(m.pos[F.f], F.p, { f: F.f }); });
		list.sort(function (a, b) { return a.z - b.z; });
		list.forEach(function (o) {
			cx.setTransform.apply(cx, o.T); cx.beginPath(); o.P.forEach(function (p, i) { cx[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); cx.closePath();
			var front = o.n[2] > 0, a = m.art[o.it.f]; cx.fillStyle = o.it.tab ? (front ? '#e3e8ee' : '#cfd6de') : front ? a.fill : '#e9e6df'; cx.fill();
			if (front && a) { cx.save(); cx.clip(); a.marks.forEach(mark); cx.restore(); }
			cx.beginPath(); o.P.forEach(function (p, i) { cx[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); cx.closePath();
			var sh = 0.34 * (1 - Math.abs(o.n[2] * 0.72 + o.n[1] * 0.5 + o.n[0] * -0.25)) * (0.25 + 0.75 * e); cx.fillStyle = 'rgba(0,0,0,' + Math.max(0, sh).toFixed(3) + ')'; cx.fill();
			cx.lineWidth = 1.1 * dp / k; cx.lineJoin = 'round'; cx.strokeStyle = 'rgba(20,24,30,0.75)'; cx.stroke();
		});
		cx.setTransform(1, 0, 0, 1, 0, 0);
	}
	function mark(m) {
		if (m.k === 'pip') { cx.beginPath(); m.p.forEach(function (p, i) { cx[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); cx.closePath(); if (st.outline) { cx.lineWidth = 0.5; cx.strokeStyle = m.c; cx.stroke(); } else { cx.fillStyle = m.c; cx.fill(); } return; }
		cx.save(); cx.translate(m.x, m.y); cx.rotate(m.a - Math.PI / 2); cx.scale(1, -1);
		if (m.k === 'img') { var s = 2 * m.r * Math.max(1, m.z), W = m.im.w >= m.im.h ? s * m.im.w / m.im.h : s, H = m.im.w >= m.im.h ? s : s * m.im.h / m.im.w; if (m.im.el.complete) cx.drawImage(m.im.el, -W / 2, -H / 2, W, H); cx.restore(); return; }
		var z = 0.02, fs = (m.emo ? m.fs : m.cap / 0.72) / z, n = m.lines.length, lh = m.emo ? 0 : m.cap * 1.45, y0 = m.emo ? m.fs * 0.35 : m.cap / 2 - (n - 1) * lh / 2; cx.scale(z, z); cx.font = '700 ' + fs + 'px ' + FONTS[st.font]; cx.textAlign = 'center'; cx.fillStyle = cx.strokeStyle = m.c;
		m.lines.forEach(function (t, i) { if (st.outline && !m.emo) { cx.lineWidth = fs * 0.03; cx.strokeText(t, 0, (y0 + i * lh) / z); } else cx.fillText(t, 0, (y0 + i * lh) / z); });
		if (m.line) cx.fillRect(-m.cap * 0.32 / z, (y0 + m.cap * 0.16) / z, m.cap * 0.64 / z, m.cap * 0.09 / z); cx.restore();
	}
	function run(ms, step, end) { var id = ++anim, t0 = performance.now(); (function f(now) { if (id !== anim) return; var t = Math.min(1, Math.max(0, (now - t0) / ms)); step(t); draw(); if (t < 1) requestAnimationFrame(f); else if (end) end(); })(t0); }
	function setFold(v) { fold = v; $('dt-fold').value = Math.round(v * 1000); $('dt-play').textContent = v > 0.5 ? 'Unfold it' : 'Fold it'; }
	function play() { var a = fold, b = fold > 0.5 ? 0 : 1; $('dt-rolled').textContent = ''; run(2200, function (t) { setFold(a + (b - a) * t); }); }
	function roll() {
		var d = model.d, S = model.S, i = Math.floor(Math.random() * S.num.length), a0 = fold;
		function go() {
			fold = 1; pose(1); var f = S.num[i], M = model.pos[f], F = model.byF[f], up, res, c = D.content(d, { mode: st.mode === 'photos' ? 'numbers' : st.mode, list: st.list.split('\n') })[i], mid = D.middle(F.p);
			if (d.corner) { var p = F.p[0], l = Math.hypot(p[0] - mid.x, p[1] - mid.y), ux = (p[0] - mid.x) / l, uy = (p[1] - mid.y) / l; up = M.x.map(function (v, k) { return v * ux + M.y[k] * uy; }); res = st.mode === 'list' ? model.art[f].marks[0] && model.art[f].marks[0].lines[0] : S.faces[f].v[0] + 1; }
			else { var mk = model.art[f].marks[0], an = mk && mk.a !== undefined ? mk.a : D.fitText(F.p, 1).a; up = M.x.map(function (v, k) { return v * Math.cos(an) + M.y[k] * Math.sin(an); }); res = c.kind === 'pips' ? c.n : c.text; }
			var end = qm(qa(1, 0, 0, 0.35), qm(qa(0, 1, 0, -0.3), qframe(M.z, up))), from = Q, ax = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
			$('dt-rolled').textContent = ''; run(1100, function (t) { var e = 1 - Math.pow(1 - t, 3); Q = qm(qa(ax[0], ax[1], ax[2], (1 - e) * Math.PI * 4), slerp(from, end, e)); }, function () { Q = end; $('dt-rolled').textContent = st.mode === 'blank' || st.mode === 'photos' || res === undefined ? 'Rolled!' : 'You rolled ' + res; });
		}
		if (a0 < 1) run(900, function (t) { setFold(a0 + (1 - a0) * t); }, go); else go();
	}
	(function drag() { var on = null; cv.addEventListener('pointerdown', function (e) { on = [e.clientX, e.clientY]; anim++; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', function (e) { if (!on) return; var dx = e.clientX - on[0], dy = e.clientY - on[1]; on = [e.clientX, e.clientY]; Q = qn(qm(qm(qa(0, 1, 0, dx * 0.011), qa(1, 0, 0, dy * 0.011)), Q)); draw(); }); ['pointerup', 'pointercancel'].forEach(function (t) { cv.addEventListener(t, function () { on = null; }); }); })();

	/* ---------- repaint ---------- */
	var STOCK = { plain: 'Fine for small dice. Fold along a ruler.', card: 'The best choice: 160 to 220 g/m² (60 to 80 lb cover). Score the folds with an empty pen first.', photo: 'Looks great, but it can crack on the folds: score them gently and fold slowly.', sticker: 'Cut out each side and stick it on a wooden cube, a box or a foam block.', box: 'Glue the whole sheet on the box with a glue stick, let it dry, then cut and score it.', foam: 'For giant dice. Use one piece for each side and tape the edges from the inside.' };
	var JOIN = { tabs: 'Light grey tabs go inside and get a little glue.', slots: 'Dark grey tabs push into the red slits. Cut the slits before you fold.', none: 'No tabs at all: tape the edges, or use sticker paper.' };
	function fmt(mm) { return Math.round(mm) + ' mm (' + inch(mm) + ' in)'; }
	function press(id, v) { [].forEach.call($(id).querySelectorAll('[data-v]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }); }
	function toR(mm) { return Math.log(mm / 8) / Math.log(125) * 100; } function fromR(r) { return 8 * Math.pow(125, r / 100); }
	function controls() {
		press('dt-join', st.join); press('dt-size', st.size); press('dt-mode', st.mode); press('dt-pip', st.pip); press('dt-unit', st.unit); press('dt-show', show); press('dt-dice', st.die); press('dt-themes', st.theme);
		['sheet', 'mm', 'poster'].forEach(function (k) { $('dt-s-' + k).hidden = st.size !== k; }); ['dots', 'list', 'photos'].forEach(function (k) { $('dt-m-' + k).hidden = st.mode !== k; });
		$('dt-joinnote').textContent = JOIN[st.join]; $('dt-stocknote').textContent = STOCK[st.stock]; $('dt-custom').hidden = st.paper !== 'custom'; $('dt-own').hidden = st.theme !== 'own';
		var d = D.die(st.die), n = D.solid(d.solid).num.length, v = { 'dt-per': st.per, 'dt-copies': st.copies, 'dt-cols': st.cols, 'dt-rows': st.rows, 'dt-pw': st.pw, 'dt-ph': st.ph, 'dt-stock': st.stock, 'dt-margin': st.margin, 'dt-list': st.list, 'dt-c1': st.c1, 'dt-c2': st.c2, 'dt-big': st.big, 'dt-font': st.font, 'dt-paper': st.paper, 'dt-mm': st.unit === 'in' ? +(st.mm / 25.4).toFixed(2) : +st.mm.toFixed(1), 'dt-mmr': toR(st.mm) };
		Object.keys(v).forEach(function (k) { if (document.activeElement !== $(k) && $(k).value !== String(v[k])) { $(k).value = v[k]; if (k === 'dt-paper' && window.MESSelect && MESSelect.refresh) MESSelect.refresh($(k)); } });
		$('dt-split').checked = st.split; $('dt-outline').checked = st.outline; $('dt-letters').checked = st.letters || st.split; $('dt-letters').disabled = st.split;
		var td = { d3: 'dice', d5: 'dice-d10', d6: 'dice', d100: 'dice-d10', d12r: 'dice-d12' }[st.die] || (/^d(4|8|10|12|20)$/.test(st.die) ? 'dice-' + st.die : 'dice-d20'); $('dt-studio').href = '/3d-studio?template=' + td;
		$('dt-note').textContent = d.note; var ln = st.list.split('\n').filter(function (x) { return x.trim(); }).length; $('dt-listnote').textContent = d.corner ? 'This die has a word at each of its 4 corners.' : ln === n ? 'One for each of the ' + n + ' sides.' : ln < n ? n + ' sides, ' + ln + ' lines: they repeat.' : n + ' sides: only the first ' + n + ' lines are used.';
		if (st.mode === 'photos') $('dt-photos').innerHTML = D.solid(d.solid).num.map(function (f, i) { return '<button type="button" class="dt-ph" data-i="' + i + '" aria-label="Picture for side ' + (i + 1) + '"' + (photos[i] ? ' style="background-image:url(' + photos[i].src + ')"' : '') + '>' + (photos[i] ? '' : i + 1) + '</button>'; }).join('');
	}
	function steps() {
		var t = L.L.tiles, a = ['Print at <b>100%</b> (&ldquo;Actual size&rdquo;), not &ldquo;Fit to page&rdquo;. Check the ruler at the bottom of the sheet.'];
		if (t) a.push('Trim each sheet on its solid blue lines, lay it over the dashed blue line of the sheet before it, and tape the back. The picture above shows which sheet goes where.');
		if (st.stock === 'box' || st.stock === 'foam') a.push('Glue the print on the ' + (st.stock === 'box' ? 'cardboard' : 'foam board') + ' and let it dry flat.');
		a.push('Score every dashed line with an empty pen and a ruler.', 'Cut along the solid black lines.');
		if (st.join === 'slots') a.push('Cut the red slits with a craft knife (an adult should do this). With scissors: pinch the paper across the line, snip, then cut both ways.');
		if (st.join === 'none') a.push(st.split ? 'Stick each side on, or tape the edges together. Edges with the same letter meet.' : 'Fold all the dashed lines back so the print stays outside, and tape the open edges.');
		else a.push('Fold all the dashed lines back, so the print stays on the outside.' + (st.split ? ' Edges with the same letter meet.' : ''), st.join === 'slots' ? 'Light grey flaps go inside. Push each dark grey tab into the red slit it meets, the last side at the end. If one will not go in, make its slit about 1 mm longer.' : 'Put glue on the grey tabs, one or two at a time, and hold each for ten seconds. Close the last side at the end.');
		if (L.L.tape && st.join !== 'none') a.push('Use a small piece of tape on the ' + L.L.tape + ' seam' + (L.L.tape > 1 ? 's' : '') + ' without room for ' + (st.join === 'slots' ? 'a slit' : 'a tab') + '.');
		$('dt-steps').innerHTML = a.map(function (x) { return '<li>' + x + '</li>'; }).join('');
	}
	var MAXP = 24;
	function paint() {
		controls(); L = makeJob(st.die); var n = L.L.sheets.length, seams = L.L.pieces.reduce(function (s, p) { return s + p.edges.length; }, 0) / 2;
		$('dt-facts').innerHTML = '<b>' + esc(L.d.name) + '</b>, stands <b>' + fmt(L.L.height) + '</b> tall, on <b>' + n + ' sheet' + (n > 1 ? 's' : '') + '</b> of ' + esc(L.paper.name.replace(/ \(.*/, '')) + '.' + (st.join !== 'none' && L.L.tape ? ' ' + L.L.tape + ' of its ' + seams + ' seams need tape: there is no room for a ' + (st.join === 'slots' ? 'slit' : 'tab') + ' there.' : st.join === 'slots' ? ' No glue needed.' : '') + (n > 60 ? ' That is a lot of paper.' : '');
		if (show === 'sheets') { var h = ''; for (var i = 0; i < Math.min(n, MAXP); i++) h += '<figure>' + sheetSVG(L, i) + '<figcaption>Sheet ' + (i + 1) + (L.L.tiles ? ': ' + L.L.sheets[i].tag : '') + '</figcaption></figure>'; if (n > MAXP) h += '<p class="tu-note">and ' + (n - MAXP) + ' more in the PDF</p>'; $('dt-sheets').innerHTML = h; $('dt-sheets').classList.toggle('is-one', n === 1); $('dt-map').innerHTML = mapSVG(L); }
		$('dt-p-fold').hidden = show !== 'fold'; $('dt-p-sheets').hidden = show !== 'sheets';
		setModel(); draw(); steps(); save();
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
	var later = 0; function soon() { clearTimeout(later); later = setTimeout(paint, 60); }
	function set(o, now) { for (var k in o) st[k] = o[k]; if (o.die || o.join) st.net = o.net || 0; if (now) paint(); else soon(); }

	/* ---------- files ---------- */
	function saveFile(data, name, type) { var b = data instanceof Blob ? data : new Blob([data], { type: type }), u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function jpg(svg, w, h, dpi) { return new Promise(function (ok, no) { var im = new Image(), W = Math.round(w / 25.4 * dpi), H = Math.round(h / 25.4 * dpi); im.onload = function () { var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H); c.toBlob(function (b) { c.width = c.height = 1; if (!b) return no(new Error('no picture')); b.arrayBuffer().then(function (a) { ok({ w: w, h: h, pw: W, ph: H, jpg: new Uint8Array(a) }); }, no); }, 'image/jpeg', 0.93); }; im.onerror = function () { no(new Error('sheet')); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/ width="[\d.]+mm" height="[\d.]+mm"/, ' width="' + W + '" height="' + H + '"')); }); }
	function pdfOf(jobs, title, say) {
		var todo = []; jobs.forEach(function (j) { j.L.sheets.forEach(function (s, i) { todo.push([j, i]); }); }); var out = [], n = todo.length;
		return todo.reduce(function (p, q, i) { return p.then(function () { if (say) say(i + 1, n); var j = q[0], w = j.paper.w, h = j.paper.h, dpi = Math.min(n > 30 ? 200 : 300, Math.sqrt(1.6e7 / (w * h / 645.16))); return jpg(sheetSVG(j, q[1]), w, h, dpi).then(function (r) { out.push(r); }); }); }, Promise.resolve()).then(function () { return D.pdf(out, title); });
	}
	function busy(b, work) { if (b.disabled) return; var t = b.textContent; b.disabled = true; work(function (i, n) { b.textContent = n > 1 ? 'Sheet ' + i + ' of ' + n : 'Making it...'; }).catch(function () { toast('That did not work. Try a smaller size or fewer sheets.'); }).then(function () { b.disabled = false; b.textContent = t; }); }
	function fname(x) { return 'dice-template-' + x.replace('%', '100').replace(/[^a-z0-9]+/gi, '-').toLowerCase(); }
	$('dt-pdf').onclick = function () { paint(); busy(this, function (say) { return pdfOf([L], L.d.name + ' dice template', say).then(function (u) { saveFile(u, fname(L.d.name) + '.pdf', 'application/pdf'); toast('PDF saved. Print it at 100%.'); }); }); };
	$('dt-set').onclick = function () { busy(this, function (say) { return pdfOf(['d4', 'd6', 'd8', 'd10', 'd100', 'd12', 'd20'].map(function (x) { return makeJob(x, { net: 0 }); }), 'Set of 7 dice', say).then(function (u) { saveFile(u, 'dice-templates-set-of-7.pdf', 'application/pdf'); toast('PDF saved: d4, d6, d8, d10, d%, d12 and d20.'); }); }); };
	$('dt-print').onclick = function () {
		paint(); var old = $('dt-frame'); if (old) old.remove(); var f = document.createElement('iframe'), h = ''; f.id = 'dt-frame'; f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'; for (var i = 0; i < L.L.sheets.length; i++) h += sheetSVG(L, i);
		f.onload = function () { setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Printing is blocked here: download the PDF instead.'); } }, 150); };
		f.srcdoc = '<!DOCTYPE html><title>' + esc(L.d.name) + ' dice template</title><style>@page{size:' + L.paper.w + 'mm ' + L.paper.h + 'mm;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0}svg{display:block;break-after:page;break-inside:avoid;width:' + L.paper.w + 'mm;height:' + (L.paper.h - 0.2) + 'mm}svg:last-child{break-after:auto}</style>' + h; document.body.appendChild(f);
	};
	$('dt-svg').onclick = function () {   // the whole die in real size, cut / fold / art in their own layers
		var x = 0, g = { art: '', cut: '', fold: '' }, H = 0; L.L.pieces.forEach(function (p) { var b = D.box(p.pts), ox = x - b.x + 3, top = b.y + b.h, q = pieceSVG(L.d, p, L.art(p), function (z) { return [z[0] + ox, top - z[1] + 3]; }, 0, true); x += b.w + 6; H = Math.max(H, b.h + 6); g.art += q.art; g.cut += q.cut; g.fold += q.fold; });
		saveFile('<svg xmlns="' + NS + '" width="' + r2(x) + 'mm" height="' + r2(H) + 'mm" viewBox="0 0 ' + r2(x) + ' ' + r2(H) + '"><title>' + esc(L.d.name) + ' dice template, mes.fm/dice-templates</title><g id="art">' + g.art + '</g><g id="fold" fill="none" stroke="#0070c0" stroke-width="0.25" stroke-dasharray="2 1.3">' + g.fold + '</g><g id="cut" fill="none" stroke="#000000" stroke-width="0.25">' + g.cut + '</g></svg>', fname(L.d.name) + '.svg', 'image/svg+xml'); toast('SVG saved, in real size. Layers: art, fold, cut.');
	};
	$('dt-stl').onclick = function () { var mm = st.size === 'mm' ? st.mm : 20; saveFile(D.stl(L.d.solid, mm), 'die-' + st.die + '.stl', 'model/stl'); toast('STL saved, ' + fmt(mm) + ' tall.'); };
	$('dt-link').onclick = function () { var o = [], k; for (k in DEF) if (st[k] !== DEF[k] && k !== 'unit' || k === 'die') o.push(k + '=' + encodeURIComponent(st[k])); var u = location.origin + '/dice-templates#' + o.join('&'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast(st.mode === 'photos' ? 'Link copied. Your photos are not in it.' : 'Link copied'); }, function () { window.prompt('Copy this link:', u); }); };

	/* ---------- pictures ---------- */
	var target = 0;
	function addFiles(files, at) { [].slice.call(files).filter(function (f) { return /^image\//.test(f.type); }).forEach(function (f, i) { var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { var s = Math.min(1, 1000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s)); var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); var src = c.toDataURL('image/jpeg', 0.88), el = new Image(); el.onload = soon; el.src = src; photos[at + i] = { src: src, w: c.width, h: c.height, el: el }; URL.revokeObjectURL(u); soon(); }; im.onerror = function () { toast('That picture cannot be opened here.'); }; im.src = u; }); }
	$('dt-photos').onclick = function (e) { var b = e.target.closest('.dt-ph'); if (!b) return; target = +b.dataset.i; $('dt-file').click(); };
	$('dt-addph').onclick = function () { target = 0; while (photos[target]) target++; $('dt-file').click(); };
	$('dt-clrph').onclick = function () { photos = []; paint(); };
	$('dt-file').onchange = function () { addFiles(this.files, target); this.value = ''; };

	/* ---------- wiring ---------- */
	function seg(id, k) { $(id).addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (!b) return; var o = {}; o[k] = b.dataset.v; set(o, true); }); }
	seg('dt-join', 'join'); seg('dt-size', 'size'); seg('dt-mode', 'mode'); seg('dt-pip', 'pip'); seg('dt-unit', 'unit'); seg('dt-dice', 'die'); seg('dt-themes', 'theme');
	$('dt-show').addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) { show = b.dataset.v; paint(); } });
	function num(id, k, lo, hi, f) { $(id).addEventListener('input', function () { var v = parseFloat(this.value); if (!isFinite(v)) return; if (f) v = f(v); var o = {}; o[k] = Math.min(hi, Math.max(lo, v)); set(o); }); $(id).addEventListener('change', function () { this.blur(); paint(); }); }
	num('dt-copies', 'copies', 1, 100, Math.round); num('dt-cols', 'cols', 1, 10, Math.round); num('dt-rows', 'rows', 1, 10, Math.round); num('dt-pw', 'pw', 50, 2000); num('dt-ph', 'ph', 50, 2000); num('dt-big', 'big', 40, 130); num('dt-mm', 'mm', 8, 1000, function (v) { return st.unit === 'in' ? v * 25.4 : v; }); num('dt-mmr', 'mm', 8, 1000, function (r) { var v = fromR(r); return v < 30 ? Math.round(v * 2) / 2 : Math.round(v); });
	$('dt-grids').onclick = function (e) { var b = e.target.closest('[data-g]'); if (b) { var g = b.dataset.g.split(','); set({ cols: +g[0], rows: +g[1] }, true); } };
	$('dt-per').onchange = function () { set({ per: +this.value }, true); }; $('dt-margin').onchange = function () { set({ margin: +this.value }, true); }; $('dt-paper').onchange = function () { set({ paper: this.value }, true); }; $('dt-font').onchange = function () { set({ font: this.value }, true); };
	$('dt-stock').onchange = function () { var o = { stock: this.value }; if (o.stock === 'sticker') { o.join = 'none'; o.split = true; } else if (st.stock === 'sticker') { o.join = 'tabs'; o.split = false; } set(o, true); };
	$('dt-list').addEventListener('input', function () { set({ list: this.value.slice(0, 4000) }); }); ['c1', 'c2'].forEach(function (k) { $('dt-' + k).addEventListener('input', function () { var o = {}; o[k] = this.value; set(o); }); });
	['split', 'outline', 'letters'].forEach(function (k) { $('dt-' + k).onchange = function () { var o = {}; o[k] = this.checked; set(o, true); }; });
	$('dt-net').onclick = function () { st.net = (st.net + 1) % D.netsOf(D.die(st.die).solid, st.join).length; paint(); if (show === 'fold' && fold > 0.5) play(); };
	$('dt-fold').addEventListener('input', function () { anim++; setFold(this.value / 1000); draw(); }); $('dt-play').onclick = play; $('dt-roll').onclick = roll;
	$('dt-dice').innerHTML = D.DICE.map(function (d) {   // small pictures of the solids
		var S = D.solid(d.solid), q = d.barrel ? qm(qa(1, 0, 0, 0.45), qa(0, 1, 0, 1.15)) : d.corner ? qm(qa(1, 0, 0, -0.95), qa(0, 0, 1, 0.5)) : qm(qa(1, 0, 0, 0.62), qa(0, 1, 0, 0.5)), V = S.V.map(function (v) { return qr(q, v); }), R = Math.max.apply(null, V.map(function (v) { return Math.hypot(v[0], v[1]); })), p = '';
		S.faces.forEach(function (f) { var n = qr(q, f.n); if (n[2] <= 0.01) return; p += '<path fill-opacity="' + r2(0.28 + 0.62 * Math.max(0, n[2] * 0.7 + n[1] * 0.5)) + '" d="M' + f.v.map(function (i) { return r2(50 + V[i][0] / R * 46) + ' ' + r2(50 - V[i][1] / R * 46); }).join('L') + 'Z"/>'; });
		return '<button type="button" class="dt-die" data-v="' + d.id + '" aria-pressed="false" data-s="' + esc((d.name + ' ' + d.tags).toLowerCase()) + '"><svg viewBox="0 0 100 100" aria-hidden="true">' + p + '</svg>' + esc(d.name) + '</button>';
	}).join('');
	$('dt-themes').innerHTML = THEMES.map(function (t) { var f = t.f || ['#ffd54a', '#ff70a6', '#70d6ff']; return '<button type="button" class="dt-theme" data-v="' + t.id + '"><i style="background:' + (f.length > 1 ? 'conic-gradient(' + f.map(function (c, i) { return c + ' ' + r2(i / f.length * 100) + '% ' + r2((i + 1) / f.length * 100) + '%'; }).join(',') + ')' : f[0]) + '"></i>' + t.name + '</button>'; }).join('');
	$('dt-ideas').innerHTML = IDEAS.map(function (q, i) { return '<button type="button" class="tu-chip" data-i="' + i + '" data-s="' + esc((q[1] + ' ' + q[3]).toLowerCase()) + '">' + q[0] + ' ' + esc(q[1]) + '</button>'; }).join('');
	$('dt-ideas').onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; var o = { join: 'tabs', split: false, outline: false, stock: 'card', big: 100, net: 0 }, q = IDEAS[+b.dataset.i][2]; for (var k in q) o[k] = q[k]; set(o, true); $('dt-view').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
	$('dt-find').addEventListener('input', function () { var w = this.value.toLowerCase().trim().split(/\s+/); [].forEach.call(root.querySelectorAll('.dt-die, #dt-ideas .tu-chip'), function (b) { b.hidden = !w.every(function (x) { return b.dataset.s.indexOf(x) >= 0; }); b.style.display = b.hidden ? 'none' : ''; }); });
	$('dt-paper').innerHTML = D.PAPER.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '<option value="custom">Custom size...</option>';
	function load() {
		var o = {}, k; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {} var h = location.hash.slice(1);
		if (/(^|&)die=/.test(h)) { o = { paper: o.paper || DEF.paper, unit: o.unit || 'mm' }; h.split('&').forEach(function (p) { var i = p.indexOf('='); try { o[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); } catch (e) {} }); }
		for (k in DEF) { var v = o[k]; st[k] = v === undefined ? DEF[k] : typeof DEF[k] === 'number' ? (isFinite(+v) ? +v : DEF[k]) : typeof DEF[k] === 'boolean' ? v === true || v === 'true' : String(v).slice(0, 4000); }
		var one = function (k2, a) { if (a.indexOf(st[k2]) < 0) st[k2] = DEF[k2]; }, lim = function (k2, a, b) { st[k2] = Math.min(b, Math.max(a, st[k2])); };
		st.die = D.die(st.die).id; one('join', ['tabs', 'slots', 'none']); one('size', ['sheet', 'mm', 'poster']); one('mode', ['numbers', 'dots', 'list', 'photos', 'blank']); one('pip', ['dot', 'heart', 'star', 'square']); one('unit', ['mm', 'in']); one('font', Object.keys(FONTS)); one('stock', Object.keys(STOCK)); one('theme', THEMES.map(function (t) { return t.id; })); one('paper', D.PAPER.map(function (p) { return p.id; }).concat('custom'));
		['c1', 'c2'].forEach(function (c) { if (!/^#[0-9a-f]{6}$/i.test(st[c])) st[c] = DEF[c]; }); lim('per', 1, 9); lim('mm', 8, 1000); lim('copies', 1, 100); lim('cols', 1, 10); lim('rows', 1, 10); lim('margin', 0, 30); lim('big', 40, 130); lim('pw', 50, 2000); lim('ph', 50, 2000); st.net = Math.max(0, Math.round(st.net)) % 8;
	}
	load(); Q = qm(qa(1, 0, 0, 0.55), qa(0, 1, 0, -0.6)); setFold(1); paint(); window.addEventListener('hashchange', function () { if (/die=/.test(location.hash)) { load(); paint(); } });
	function extras() { if (window.MESPanel && !extras.p) { extras.p = 1; MESPanel.add($('dt-view'), { bar: $('dt-bar'), stage: $('dt-stage'), onChange: function () { setTimeout(draw, 40); } }); } if (window.MESSelect && !extras.s) { extras.s = 1; MESSelect.enhance($('dt-paper'), { placeholder: 'Find a paper size', noun: 'sizes' }); } }
	extras(); window.addEventListener('load', extras); window.addEventListener('resize', draw); if (window.ResizeObserver) new ResizeObserver(draw).observe(cv);
	window.__dt = { st: st, set: set, paint: paint, draw: draw, setFold: setFold, job: function () { return L; }, pdfOf: pdfOf, makeJob: makeJob, sheetSVG: sheetSVG, art: art, roll: roll, model: function () { return model; }, setQ: function (q) { Q = q; draw(); } };
})();
