/* The shared engine for the games of 2026-12-30 (games-think.js, games-brain.js, games-action.js, games-sport.js). K.add(game) registers a game and gives it:
   cell(g, c, r, p)   a board game: K.board() lays the board out, taps and the keyboard cursor (arrows + Space) arrive here
   pick(g, i, p)      a question with answers: K.answers() draws them, taps and the number keys arrive here
   swipe(g, d, p)     swipes and arrow keys, d = [1, 0] and so on; flow: 1 = one long drag gives several
   K.btns(g, [...])   small buttons drawn in the picture; K.solved(g, next) = the level is done; K.lose(g, text) = a heart less
   g.dn = a finger is down, g.fp = where it is (or the mouse). g.lv = 0 Easy, 1 Normal, 2 Hard: K.lv(g, a, b, c) chooses. g.n = the level of a game with stages. No network, no files. */
(function (root) {
	"use strict";
	var M = root.MESAvatarGames, A = root.MESAvatar, L = root.MESAvatarLib; if (!M || !A || !L || !M.kit.rr) return;
	var K = M.kit, rr = K.rr, U = A.util, cl = K.cl, rnd = K.rnd, pick = K.pick, FONT = "px Arial Rounded MT Bold,Arial,sans-serif";
	K.U = U; K.lv = function (g, a, b, c) { return g.lv === 2 ? c : g.lv ? b : a; };
	K.ri = function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); };
	K.mix = function (l) { l = l.slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; };
	K.some = function (l, n) { return K.mix(l).slice(0, n); };
	K.range = function (n) { var l = []; for (var i = 0; i < n; i++) l.push(i); return l; };
	K.D4 = [[1, 0], [0, 1], [-1, 0], [0, -1]];
	K.COL = ["#ff5d8f", "#4a86e8", "#2fae66", "#ffc02e", "#8b5cf6", "#ff8c42", "#1fb6c1", "#e63946", "#a0704a", "#ff9fd0"];
	K.txt = function (g, s, x, y, px, col, o) { var c = g.x; o = o || {}; c.font = "800 " + Math.round(px) + FONT; c.textAlign = o.a || "center"; c.textBaseline = "middle"; if (o.w) { var w = c.measureText(s).width; if (w > o.w) c.font = "800 " + Math.max(9, Math.floor(px * o.w / w)) + FONT; } if (o.st) { c.lineJoin = "round"; c.lineWidth = px * .22; c.strokeStyle = o.st; c.strokeText(s, x, y); } c.fillStyle = col || "#3b2a63"; c.fillText(s, x, y); c.textBaseline = "alphabetic"; };
	K.tag = function (g, s, x, y, px, bg, col) { var c = g.x; px = px || 17 * g.u; c.font = "800 " + Math.round(px) + FONT; var w = Math.min(g.W - 16, c.measureText(s).width + px * 1.6); x = cl(x, w / 2 + 6, g.W - w / 2 - 6); c.fillStyle = bg || "rgba(255,255,255,.94)"; rr(c, x - w / 2, y - px, w, px * 2, px); c.fill(); K.txt(g, s, x, y + 1, px, col || "#3b2a63", { w: w - px }); };
	K.disc = function (g, x, y, r, col) { var c = g.x, q = c.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r * 1.05); q.addColorStop(0, U.lt(col, .55)); q.addColorStop(.5, col); q.addColorStop(1, U.dk(col, .28)); c.fillStyle = q; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, 7); c.fill(); };
	K.tile = function (g, x, y, w, h, col, r, dn) { var c = g.x, d = dn ? 0 : Math.min(6, h * .08); r = r == null ? Math.min(w, h) * .2 : r; c.fillStyle = U.dk(col, .28); rr(c, x, y + d, w, h - d, r); c.fill(); c.fillStyle = K.grad(c, x, y, x, y + h, U.lt(col, .16), col); rr(c, x, y, w, h - d, r); c.fill(); };
	K.line = function (g, pts, col, w, cap) { var c = g.x; c.strokeStyle = col; c.lineWidth = w; c.lineCap = cap || "round"; c.lineJoin = "round"; c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.stroke(); };
	/* the person who plays: pose, feet at y, s high; f = turned the other way */
	K.me = function (g, pose, x, y, s, o) { o = o || {}; if (s < 24) return; var c = g.x, av = o.av || g.av, f = K.plain(av, Object.assign({ pose: pose || "stand", extra: "none", bag: "none", pet: "none" }, o.wear || {})), im = K.lazy(g, "me" + (o.k || "") + (pose || ""), f, Math.round(s * g.D), o.yaw ? { yaw: o.yaw } : undefined) || K.pic(f, Math.round(s * g.D), o.yaw ? { yaw: o.yaw } : undefined); if (!o.air) K.shade(g, x, y - 2, s * .2); c.save(); c.translate(x, y - (o.up || 0)); if (o.r) c.rotate(o.r); if (o.f) c.scale(-1, 1); if (o.sq) c.scale(1 + o.sq, 1 - o.sq); c.drawImage(im, -s / 2, -s, s, s); c.restore(); };
	K.face = function (g, av, x, y, s, k, o) { var im = K.lazy(g, "f" + k, av, Math.round(s * g.D), Object.assign({ crop: "face", round: true, bg: "#ffffff" }, o || {})); if (im) g.x.drawImage(im, x, y, s, s); };
	K.bust = function (g, av, x, y, s, k) { var im = K.lazy(g, "b" + k, av, Math.round(s * g.D), { crop: "bust" }); if (im) g.x.drawImage(im, x, y, s, s); };
	K.crowd = function (n, o) { return K.range(n).map(function () { return K.plain(L.surprise({}, Math.floor(Math.random() * 1e9)), Object.assign({ extra: "none", pet: "none", bag: "none" }, o || {})); }); };
	/* a board of cols x rows squares: upright it hangs under the score, sideways it stands on the right; the person cheers in the room that is left */
	K.board = function (g, cols, rows, o) {
		o = o || {}; var u = g.u, W = g.W, H = g.H, top = Math.max(60, 64 * u) + (o.top || 0) * u, land = W > H * 1.12, low = land ? 10 : Math.max(o.low == null ? 96 : o.low, 0) * u, x0 = land ? Math.min(W * .3, 330) : 8, w = W - x0 - 8, h = H - top - low, s = Math.floor(Math.min(w / cols, h / rows, o.max || 130)), B = { s: s, cols: cols, rows: rows, w: s * cols, h: s * rows, land: land }; B.x = Math.round(x0 + (w - B.w) / 2); B.y = Math.round(top + (h - B.h) / (land ? 2 : 3)); g.B = B; B.cx = B.x + B.w / 2; B.low = B.y + B.h;
		B.X = function (c) { return B.x + (c + .5) * s; }; B.Y = function (r) { return B.y + (r + .5) * s; };
		var mw = land ? B.x : W, foot = H - 8, free = land ? H - top - 60 * u : H - B.low - 12, ms = Math.min(free, land ? mw * 1.35 : 260 * u, 330 * u); if (ms > 60 && !o.alone) K.me(g, g.cheer > 0 ? "star" : o.pose || "stand", land ? mw / 2 : Math.max(ms * .28, 46 * u), foot, ms, { up: g.cheer > 0 ? Math.abs(Math.sin(g.cheer * 9)) * 12 * u : 0 }); B.free = land ? { x: 4, y: foot - 50 * u, w: mw - 8 } : { x: ms > 60 && !o.alone ? ms * .5 + 8 : 8, y: B.low + Math.min(12 * u, 12) }; if (!land) B.free.w = W - B.free.x - 8; return B;
	};
	K.at = function (B, p) { var c = Math.floor((p.x - B.x) / B.s), r = Math.floor((p.y - B.y) / B.s); return c < 0 || r < 0 || c >= B.cols || r >= B.rows ? null : { c: c, r: r }; };
	/* a row of buttons in the free place beside or under the board: [text, what to do, off?, pressed?] */
	K.btns = function (g, l, at) {
		var u = g.u, f = at || g.B.free, h = Math.max(38, 40 * u), gap = 6, n = l.length, one = (f.w - gap * (n - 1)) / n, two = one < 74 && n > 1, per = two ? Math.ceil(n / 2) : n, w = Math.min(170 * u, (f.w - gap * (per - 1)) / per), y = Math.min(f.y, g.H - 6 - h * (two ? 2 : 1) - (two ? gap : 0));
		l.forEach(function (b, i) { var x = f.x + (f.w - per * w - gap * (per - 1)) / 2 + i % per * (w + gap), yy = y + Math.floor(i / per) * (h + gap); g.x.globalAlpha = b[2] ? .45 : 1; K.tile(g, x, yy, w, h, b[3] ? "#7c4dea" : "#ffffff", h * .4); K.txt(g, b[0], x + w / 2, yy + h / 2 - 1, Math.min(17 * u, h * .42), b[3] ? "#ffffff" : "#4b3b78", { w: w - 12 }); g.x.globalAlpha = 1; if (!b[2]) g.btn.push([x, yy, w, h, b[1]]); });
	};
	/* answers to choose from, at the bottom (sideways too). draw(i, x, y, w, h) paints one; gives back the height that is left above */
	K.answers = function (g, n, draw, o) {
		o = o || {}; var u = g.u, gap = 8, land = g.W > g.H * 1.12, cols = o.cols || (land ? Math.min(n, o.most || 6) : n <= 3 ? n : n === 4 ? 2 : 3), rows = Math.ceil(n / cols), h = o.h ? o.h * u : Math.min((g.H * (o.part || .34)) / rows - gap, 120 * u), W = Math.min(g.W - 16, 760), w = (W - gap * (cols - 1)) / cols, i, x, y; if (o.sq) { w = h = Math.min(w, h); W = w * cols + gap * (cols - 1); } g.op = [];
		for (i = 0; i < n; i++) { x = (g.W - W) / 2 + i % cols * (w + gap); y = g.H - 10 - (rows - Math.floor(i / cols)) * (h + gap) + gap; var st = g.mark && g.mark[i]; K.tile(g, x, y, w, h, st === 1 ? "#a8e6a1" : st === -1 ? "#f7b8c0" : o.col ? o.col(i) : "#ffffff", 16 * u); draw(i, x, y, w, h - 4); g.op.push([x, y, w, h]); }
		return g.H - 10 - rows * (h + gap);
	};
	K.hearts3 = function (g) { return K.hearts(g.lives); };
	K.lose = function (g, s, x, y) { g.lives--; K.bad(); K.burst(g, x == null ? g.W / 2 : x, y == null ? g.H * .4 : y, "#e63946", s || "Oops!"); if (g.lives <= 0) g.over = 1; return g.lives; };
	K.yes = function (g, n, x, y, s) { g.score += n; g.cheer = .7; K.good(); K.burst(g, x == null ? g.W / 2 : x, y == null ? g.H * .4 : y, "#2f9e44", s || "+" + n); };
	K.wait = function (g, t, fn) { g.hold = t; g.then = fn; };
	/* the level is done: counted and kept at once, the next one comes after a moment */
	K.solved = function (g, q, s) { if (g.hold > 0 || g.over) return; g.solved(); g.cheer = 1.3; K.win(); var B = g.B, x = B ? B.cx : g.W / 2, y = B ? B.y + B.h / 2 : g.H * .4; ["#ffd23f", "#ff5d8f", "#4a86e8"].forEach(function (c) { K.burst(g, x + rnd(-80, 80) * g.u, y + rnd(-60, 60) * g.u, c); }); K.burst(g, x, y, "#2f9e44", s || pick(["Well done!", "Super!", "You did it!", "Great!"])); K.wait(g, 1.15, function () { g.t = 0; q.start(g); }); };
	/* quiz helper: right or wrong, then the next question */
	K.judge = function (g, q, i, ok, p, o) { o = o || {}; g.mark = {}; g.mark[i] = ok ? 1 : -1; if (ok) { K.yes(g, o.n || 1, p && p.x, p && p.y, o.s || pick(["Yes!", "Right!", "Super!"])); } else { if (o.right != null) g.mark[o.right] = 1; if (g.lives != null) K.lose(g, o.no || "No", p && p.x, p && p.y); else { g.t += (o.cost || 3) * (g.sp || 1); K.bad(); K.burst(g, p ? p.x : g.W / 2, p ? p.y : g.H / 2, "#e63946", "−" + (o.cost || 3) + " s"); } } if (!g.over) K.wait(g, ok ? .45 : 1.1, function () { g.mark = null; q.ask(g); }); };
	K.clear = function (g) { g.old = null; };      // forget the pictures kept by name, after the people changed

	K.add = function (q) {
		var o = { tick: q.tick, down: q.down, move: q.move, up: q.up, key: q.key }, cell = q.cell;
		q.tick = function (g, dt) {
			g.btn = []; if (g.hold > 0 && !g.over && dt) { g.hold -= dt; if (g.hold <= 0) { var f = g.then; g.then = null; if (f) f(); } } g.cheer = Math.max(0, (g.cheer || 0) - dt); o.tick.call(q, g, dt);
			if (cell && g.kb && g.B) { var B = g.B, k = g.cur; k[0] = cl(k[0], 0, B.cols - 1); k[1] = cl(k[1], 0, B.rows - 1); g.x.strokeStyle = "#111"; g.x.lineWidth = 5; rr(g.x, B.x + k[0] * B.s + 3, B.y + k[1] * B.s + 3, B.s - 6, B.s - 6, B.s * .2); g.x.stroke(); g.x.strokeStyle = "#ffe066"; g.x.lineWidth = 3; g.x.stroke(); }
		};
		q.down = function (g, p) {
			g.dn = 1; if (!p.key) g.fp = p;      // the finger: down or not, and where
			if (p.key && cell && g.B) { if (!g.kb) { g.kb = 1; g.cur = g.cur || [g.B.cols >> 1, g.B.rows >> 1]; return; } if (!(g.hold > 0)) cell.call(q, g, g.cur[0], g.cur[1], { x: g.B.X(g.cur[0]), y: g.B.Y(g.cur[1]), key: 1 }); return; } if (!p.key) g.kb = 0;
			if (!p.key) for (var i = 0; i < (g.btn || []).length; i++) { var b = g.btn[i]; if (p.x >= b[0] && p.y >= b[1] && p.x <= b[0] + b[2] && p.y <= b[1] + b[3]) { K.tone(520, .05, "triangle", .1, 700); if (!(g.hold > 0)) b[4](); return; } }
			if (g.hold > 0) return; if (q.swipe) { g.s0 = p; g.sw = 0; } if (q.pick && g.op && !p.key) { for (i = 0; i < g.op.length; i++) { b = g.op[i]; if (p.x >= b[0] && p.y >= b[1] && p.x <= b[0] + b[2] && p.y <= b[1] + b[3]) { q.pick(g, i, p); return; } } }
			if (cell && g.B && !p.key) { var a = K.at(g.B, p); if (a) { g.dc = a; cell.call(q, g, a.c, a.r, p); return; } } if (o.down) o.down.call(q, g, p);
		};
		q.move = function (g, p) { g.fp = p; if (g.hold > 0) return; if (q.swipe && g.s0) { var dx = p.x - g.s0.x, dy = p.y - g.s0.y; if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) { var d = Math.abs(dx) > Math.abs(dy) ? [dx > 0 ? 1 : -1, 0] : [0, dy > 0 ? 1 : -1], s = g.s0; g.sw = 1; g.s0 = q.flow ? p : null; q.swipe(g, d, s); } } if (q.over && g.B && g.dc) { var a = K.at(g.B, p); if (a && (a.c !== g.dc.c || a.r !== g.dc.r)) { var l = g.dc; g.dc = a; q.over(g, a.c, a.r, l, p); } } if (o.move) o.move.call(q, g, p); };
		q.up = function (g, p) { g.dn = 0; var t = g.s0 && !g.sw; g.s0 = null; g.dc = null; if (o.up && !(g.hold > 0)) o.up.call(q, g, p, t); };      // t = it was a tap, not a swipe
		if (cell) { q.tap = 1; q.step = 1; } if (q.swipe) q.step = 1;
		q.key = function (g, d) { if (g.hold > 0) return; if (q.swipe) { q.swipe(g, d, { x: g.W / 2, y: g.H / 2, key: 1 }); return; } if (cell && g.B) { g.cur = g.cur || [g.B.cols >> 1, g.B.rows >> 1]; if (g.kb) { var was = { c: g.cur[0], r: g.cur[1] }; g.cur[0] = cl(g.cur[0] + d[0], 0, g.B.cols - 1); g.cur[1] = cl(g.cur[1] + d[1], 0, g.B.rows - 1); if (q.over && g.kd) q.over(g, g.cur[0], g.cur[1], was, { x: 0, y: 0, key: 1 }); } g.kb = 1; return; } if (o.key) o.key.call(q, g, d); };
		if (!cell && !q.swipe && !o.key) delete q.key;
		if (q.pick && !q.num) q.num = function (g, n) { var b = g.op && g.op[n - 1]; if (b && !(g.hold > 0)) q.pick(g, n - 1, { x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 }); };
		M.GAMES.push(q); return q;
	};
	/* a grid as a list: helpers */
	K.nb = function (i, cols, rows) { var c = i % cols, r = Math.floor(i / cols), l = []; if (c) l.push(i - 1); if (c < cols - 1) l.push(i + 1); if (r) l.push(i - cols); if (r < rows - 1) l.push(i + cols); return l; };
	K.back = function (g, a, b, gr) { K.sky(g, a, b, gr); };
	K.panel = function (g, B, col) { var c = g.x; c.fillStyle = "rgba(60,30,110,.18)"; rr(c, B.x - 6, B.y - 2, B.w + 12, B.h + 12, 18); c.fill(); c.fillStyle = col || "rgba(255,255,255,.7)"; rr(c, B.x - 6, B.y - 6, B.w + 12, B.h + 12, 18); c.fill(); };
})(typeof window !== "undefined" ? window : this);
