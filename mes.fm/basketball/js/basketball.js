/* MES Basketball (mes.fm/basketball): shot physics, scoring, rounds, computer players, run codes and the Hive format. Pure, no DOM.
   mes.fm/api/_basketball-lib.js is a byte-identical copy (cp after every edit; the tests check): the server replays every run with it.
   The physics uses only + - * / and sqrt, because sin / cos / exp may differ in the last digit between browsers and the server.
   Metres: x = right, y = up, z = away from the player. The ball leaves at (0, REL.y, 0).
   A shot is three whole numbers: t = hundredths of a second since the start, p = power 0..400, s = side -200..200. */
(function (root) {
	"use strict";
	var B = {};
	var G = 9.81, DT = 1 / 240, R = 0.089, RIM = B.RIM = { y: 2.1, z: 1.95, r: 0.168, tube: 0.009 }, REL = B.REL = { y: 1.35 };
	var BOARD = B.BOARD = { w: 0.58, y0: 2.02, y1: 2.5, z: 2.19, d: 0.03 };
	B.HALF = 0.52; B.BACK = 2.42; B.BALL_R = R; B.RAMP = { y: 0.78, k: 0.13 }; B.LOFT = 2.1;
	B.BALLS = 5; B.GAP = 25; B.RETURN = 200; B.LAST = 1000; B.SIM = 2.3;
	/* rounds: dur in hundredths, amp (m) and per (s) of the moving hoop, from = when it starts to move, goal = points to go on */
	B.ROUNDS = {
		A1: { name: "Round 1", dur: 4500, amp: 0, per: 5, from: 0, goal: 20 }, A2: { name: "Round 2", dur: 4500, amp: 0.12, per: 5, from: 0, goal: 28 },
		A3: { name: "Round 3", dur: 4000, amp: 0.18, per: 4.2, from: 0, goal: 34 }, A4: { name: "Round 4", dur: 4000, amp: 0.2, per: 3.3, from: 0, goal: 40 },
		A5: { name: "Final round", dur: 4000, amp: 0.22, per: 2.6, from: 0, goal: 46 },
		B: { name: "Battle", dur: 4500, amp: 0.17, per: 4.4, from: 22, goal: 0 }, P: { name: "Practice", dur: 1e9, amp: 0, per: 5, from: 0, goal: 0 }, Q: { name: "Practice, moving hoop", dur: 1e9, amp: 0.18, per: 4.2, from: 0, goal: 0 }
	};
	B.LEVELS = { easy: { name: "Easy", p: 34, s: 27, gap: 170 }, medium: { name: "Medium", p: 23, s: 18, gap: 135 }, hard: { name: "Hard", p: 15, s: 12, gap: 108 }, pro: { name: "Pro", p: 9.5, s: 8, gap: 88 } };

	/* where the hoop is, t in seconds: a sine-like wave made of parabolas */
	B.hoopX = function (c, t) {
		if (!c.amp || t <= c.from) return 0;
		var u = (t - c.from) / c.per; u -= Math.floor(u);
		return c.amp * (u < 0.5 ? 16 * u * (0.5 - u) : -16 * (u - 0.5) * (1 - u));
	};
	B.speed = function (p) { return 1.9 + p * 0.0023; };                         // forward speed, m/s
	B.vel = function (sh) { var v = B.speed(sh.p); return [sh.s * 0.005, v * B.LOFT, v]; };
	/* the power and side that go straight in when thrown at time t (hundredths) */
	B.perfect = function (c, t) {
		var z = RIM.z, v = z * Math.sqrt(G / (2 * (B.LOFT * z - (RIM.y - REL.y)))), f = z / v;
		return { p: Math.round((v - 1.9) / 0.0023), s: Math.round(B.hoopX(c, t / 100 + f) / f / 0.005), f: f };
	};

	/* one shot. -> {in: seconds after the throw (0 = missed), done: when it is decided, rim, board: touches, swish, path: [x, y, z, ...] every step} */
	B.sim = function (c, sh, noPath) {
		var t0 = sh.t / 100, v = B.vel(sh), x = 0, y = REL.y, z = 0, vx = v[0], vy = v[1], vz = v[2], path = noPath ? null : [0, y, 0], o = { in: 0, done: 0, rim: 0, board: 0, swish: false, path: path, hits: [] };
		var n = Math.round(B.SIM / DT), bad = false, side = B.HALF - R, lastRim = -1, lastBoard = -1, i, k, e, dx, dy, dz, h, d, nx, ny, nz, vn;
		for (i = 1; i <= n; i++) {
			var t = i * DT, hx = B.hoopX(c, t0 + t), hv = (hx - B.hoopX(c, t0 + t - DT)) / DT, py = y;
			vy -= G * DT; x += vx * DT; y += vy * DT; z += vz * DT;
			if (o.in && y > RIM.y - 0.36) {                                      // in the net: it slows the ball and leads it down
				vx += (hv - vx) * 0.06; vz += (0 - vz) * 0.06; if (vy < -2.4) vy += (-2.4 - vy) * 0.08;
				dx = x - hx; dz = z - RIM.z; h = Math.sqrt(dx * dx + dz * dz); d = 0.075; if (h > d) { x = hx + dx * d / h; z = RIM.z + dz * d / h; }
			} else if (!o.in) {
				dx = x - hx; dz = z - RIM.z; h = Math.sqrt(dx * dx + dz * dz); dy = y - RIM.y;
				if (py >= RIM.y && y < RIM.y && h < RIM.r && !bad) { o.in = t; o.done = t; o.swish = !o.rim && !o.board; }
				else {
					if (py < RIM.y && y >= RIM.y && h < RIM.r) bad = true;
					if (h > 0.0001) {
						nx = dx - dx * RIM.r / h; nz = dz - dz * RIM.r / h; d = Math.sqrt(nx * nx + dy * dy + nz * nz); k = R + RIM.tube;
						if (d < k && d > 0) {
							nx /= d; ny = dy / d; nz /= d; x += nx * (k - d); y += ny * (k - d); z += nz * (k - d);
							vn = (vx - hv) * nx + vy * ny + vz * nz;
							if (vn < 0) { vx -= 1.52 * vn * nx; vy -= 1.52 * vn * ny; vz -= 1.52 * vn * nz; if (i - lastRim > 10) { o.rim++; o.hits.push([t, "rim", -vn]); } lastRim = i; }
						}
					}
				}
			}
			/* the backboard: the nearest point of a thin box */
			nx = x - Math.max(hx - BOARD.w / 2, Math.min(hx + BOARD.w / 2, x)); ny = y - Math.max(BOARD.y0, Math.min(BOARD.y1, y)); nz = z - Math.max(BOARD.z, Math.min(BOARD.z + BOARD.d, z)); d = Math.sqrt(nx * nx + ny * ny + nz * nz);
			if (d < R && d > 0 && !o.in) {
				nx /= d; ny /= d; nz /= d; x += nx * (R - d); y += ny * (R - d); z += nz * (R - d); vn = (vx - hv) * nx + vy * ny + vz * nz;
				if (vn < 0) { vx -= 1.62 * vn * nx; vy -= 1.62 * vn * ny; vz -= 1.62 * vn * nz; if (i - lastBoard > 10) { o.board++; o.hits.push([t, "board", -vn]); } lastBoard = i; }
			}
			if (x > side) { x = side; if (vx > 0) vx *= -0.45; } else if (x < -side) { x = -side; if (vx < 0) vx *= -0.45; }
			if (z > B.BACK - R) { z = B.BACK - R; if (vz > 0) vz *= -0.35; }
			e = B.RAMP.y + B.RAMP.k * z + R;                                      // the ramp that rolls the balls back
			if (y < e && z > -0.05) { y = e; if (vy < 0) { if (vy < -0.6) o.hits.push([t, "ramp", -vy]); vy *= vy < -0.6 ? -0.42 : 0; } if (vz > -0.4) vz = -0.4; vx *= 0.992; }
			if (y < e + 0.03 && z > -0.05) { vz -= 6 * DT; if (z < 0.12) { z = 0.12; vz = 0; vx *= 0.9; } }
			if (!o.done && y < RIM.y - 0.2 && vy < 0) o.done = t;
			if (path) path.push(x, y, z); else if (o.done) break;
		}
		if (!o.done) o.done = B.SIM;
		return o;
	};
	/* is the ball there to be thrown? 5 balls, each comes back after 2 seconds; at least a quarter of a second between two throws */
	B.canThrow = function (c, shots, t) {
		var n = shots.length;
		return t >= 0 && t < c.dur && (!n || t - shots[n - 1].t >= B.GAP) && (n < B.BALLS || t - shots[n - B.BALLS].t >= B.RETURN);
	};
	B.ballsLeft = function (shots, t) { var u = 0; for (var i = shots.length - 1; i >= 0 && i >= shots.length - B.BALLS; i--) if (t - shots[i].t < B.RETURN) u++; return B.BALLS - u; };
	function whole(v, a, b) { return typeof v === "number" && v >= a && v <= b && Math.floor(v) === v; }
	B.valid = function (v, shots) {
		var c = B.ROUNDS[v]; if (!c || !Array.isArray(shots) || shots.length > 200) return false;
		for (var i = 0; i < shots.length; i++) { var s = shots[i]; if (!s || !whole(s.t, 0, 46655) || !whole(s.p, 0, 400) || !whole(s.s, -200, 200) || !B.canThrow(c, shots.slice(Math.max(0, i - B.BALLS), i), s.t)) return false; }
		return true;
	};
	/* points: 2 a basket, 3 when thrown in the last ten seconds, +1 from the third basket in a row on ("on fire").
	   res = [{in, ...}] results of the shots (null = not decided yet) -> {pts, made, n, streak, best, ev: [points of each shot or null]} */
	B.score = function (v, shots, res) {
		var c = B.ROUNDS[v], o = { pts: 0, made: 0, n: 0, streak: 0, best: 0, swish: 0, ev: [] };
		for (var i = 0; i < shots.length; i++) {
			var r = res[i]; if (!r) { o.ev.push(null); continue; } o.n++;
			if (!r.in) { o.streak = 0; o.ev.push(0); continue; }
			o.streak++; o.made++; if (r.swish) o.swish++; if (o.streak > o.best) o.best = o.streak;
			var p = (c.dur - shots[i].t <= B.LAST ? 3 : 2) + (o.streak >= 3 ? 1 : 0); o.pts += p; o.ev.push(p);
		}
		return o;
	};
	B.run = function (v, shots) { if (!B.valid(v, shots)) return null; var c = B.ROUNDS[v]; return B.score(v, shots, shots.map(function (s) { return B.sim(c, s, true); })); };

	/* run code: 7 characters a shot (time 3, power 2, side + 200 2; base 36) */
	function b36(n, w) { var s = n.toString(36); while (s.length < w) s = "0" + s; return s; }
	B.enc = function (shots) { return shots.map(function (s) { return b36(s.t, 3) + b36(s.p, 2) + b36(s.s + 200, 2); }).join(""); };
	B.dec = function (str) {
		if (typeof str !== "string" || str.length % 7 || str.length > 1400 || !/^[0-9a-z]*$/.test(str)) return null;
		var o = []; for (var i = 0; i < str.length; i += 7) o.push({ t: parseInt(str.substr(i, 3), 36), p: parseInt(str.substr(i + 3, 2), 36), s: parseInt(str.substr(i + 5, 2), 36) - 200 }); return o;
	};

	B.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	B.gauss = function (r) { var s = 0; for (var i = 0; i < 6; i++) s += r(); return (s - 3) * 1.414; };
	B.make = function (t, p, s) { return { t: Math.round(t), p: B.clamp(Math.round(p), 0, 400), s: B.clamp(Math.round(s), -200, 200) }; };
	/* the computer's next shot: {t (when), ...} */
	B.cpu = function (c, level, shots, now, rnd) {
		var L = B.LEVELS[level], r = rnd || Math.random, last = shots.length ? shots[shots.length - 1].t : -L.gap * 0.4, t = Math.max(now, last + L.gap * (0.8 + r() * 0.4)); t = Math.ceil(t);
		while (!B.canThrow(c, shots, t) && t < c.dur) t++;
		var q = B.perfect(c, t); return B.make(t, q.p + 2 + B.gauss(r) * L.p, q.s + B.gauss(r) * L.s);
	};
	/* help with aiming: pulls a throw part of the way to the perfect one. help 0 .. 1; a throw that is far off stays off */
	B.assist = function (c, sh, help) {
		var q = B.perfect(c, sh.t), dp = sh.p - q.p - 2, ds = sh.s - q.s, f = function (d, w) { var a = Math.abs(d); return a < w ? 1 : a > 2 * w ? 0 : 2 - a / w; };
		return B.make(sh.t, sh.p - dp * help * f(dp, 60), sh.s - ds * help * f(ds, 45));
	};
	B.HELP = { easy: 0.8, normal: 0.55, pro: 0 };
	/* a swipe: up = how far up as a part of the picture's height, ms = how long, ang = sideways / upwards -> power and side */
	B.swipe = function (up, ms, ang, hoop) { var q = B.perfect(B.ROUNDS.P, 0).p, v = up / Math.max(0.05, ms / 1000); return { p: q + (Math.sqrt(v) - 1.35) * 130, s: ang * 170 + (hoop || 0) }; };

	/* ---------- Hive: one signed custom_json (id mes_bball) for each saved battle run ----------
	   {a:"run", g: own id of 8 characters, v:"B", r: run code, p: points, to?: challenged account, h? + c?: the challenge it answers (account + its g)} */
	var H = B.hive = { ID: "mes_bball", GID_RE: /^[a-z0-9]{8}$/, ACCT_RE: /^[a-z][a-z0-9.-]{2,15}$/ };
	H.clean = function (j) {
		if (!j || typeof j !== "object" || j.a !== "run" || j.v !== "B" || !H.GID_RE.test(String(j.g)) || typeof j.r !== "string" || !whole(j.p, 0, 2000)) return null;
		var o = { a: "run", g: String(j.g), v: "B", r: j.r, p: j.p };
		if (j.to !== undefined) { if (!H.ACCT_RE.test(String(j.to))) return null; o.to = String(j.to); }
		if (j.h !== undefined || j.c !== undefined) { if (!H.ACCT_RE.test(String(j.h)) || !H.GID_RE.test(String(j.c))) return null; o.h = String(j.h); o.c = String(j.c); }
		return o;
	};
	/* the run played again: its score, or null when the code is not a real run or the points do not match */
	H.check = function (o) { var s = B.dec(o.r), r = s && s.length ? B.run(o.v, s) : null; return r && r.pts === o.p ? r : null; };
	H.parse = function (entries, acct) {
		var out = [];
		(entries || []).forEach(function (e) {
			var x = e[1] || {}, op = x.op; if (!op || op[0] !== "custom_json" || !op[1] || op[1].id !== H.ID) return;
			var au = op[1].required_posting_auths || [], j; if (au.length !== 1 || (acct && au[0] !== acct)) return;
			try { j = typeof op[1].json === "string" ? JSON.parse(op[1].json) : op[1].json; } catch (er) { return; }
			var o = H.clean(j); if (!o) return; o.acct = au[0]; o.trx = x.trx_id || ""; o.ts = Date.parse(String(x.timestamp || "") + (/Z$/.test(x.timestamp || "") ? "" : "Z")) || 0; out.push(o);
		});
		return out;
	};
	H.newGid = function (r) { var A = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; r = r || Math.random; for (var i = 0; i < 8; i++) s += A[(r() * A.length) | 0]; return s; };

	if (typeof module !== "undefined" && module.exports) module.exports = B;
	root.MESBball = B;
})(typeof self !== "undefined" ? self : this);

/* MESSport: the small shared page kit of the sports games (curling, bowling, basketball; js_parts "../sport-kit/kit.js").
   var K = MESSport.kit("cu", "mes-curling:v1", defaults)
     K.$(name) = element "cu-<name>",  K.S settings (localStorage) + K.save(),  K.esc / clamp / toast / copy
     K.seg(name, key, fn)     a .tu-seg group bound to S[key];  K.sel(name, key, fn) a <select>;  K.chk(name, key, fn) a checkbox
     K.tabs(fn(tab))          the section tabs (data-t);  K.show(tab)
     K.sound.tone / noise     synthesised sounds, silent when S.snd is false;  K.soundButton(name)
     K.keys(fn(e, key))       key presses while the game is on screen and nobody is typing
     K.panel(onChange)        Fill window + Full screen (panel-view.js) on cu-view / cu-pbar / cu-stage
     K.zoom(fn() -> stage)    + and - buttons on the picture (.sp-zoom; each page says where in its app.css) and the keys + -
     K.banner(html, [{t, fn, main}]) / K.hideBanner()
     K.share(o)               main_js/score-share.js;  K.hiveBackup(el, app, get, put) = save / load settings on Hive */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESSport) return;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function kit(p, KEY, defs) {
		var root = document.getElementById(p); if (!root) return null;
		var K = { root: root, S: defs, esc: esc, MOCK: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), TOUCH: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches };
		var S = K.S;
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) for (var k in sv) S[k] = sv[k]; } catch (e) { /* defaults */ }
		K.save = function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
		var $ = K.$ = function (id) { return document.getElementById(p + "-" + id); };
		K.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
		K.rnd = function () { return Math.random().toString(36).slice(2, 10); };
		K.ago = function (ms) { var m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
		K.dark = function () { return document.body.classList.contains("dark-mode"); };
		var tt = 0;
		K.toast = function (msg, html) { var t = $("toast"); var f = document.fullscreenElement || document.querySelector(".mes-pfill"), h = f && f.contains && f !== document.documentElement ? f : t._home || (t._home = t.parentNode); if (!t._home) t._home = t.parentNode; if (t.parentNode !== h) h.appendChild(t); if (html) t.innerHTML = msg; else t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 4200); };
		K.copy = function (text, done) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { K.toast(done); }, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text); };
		K.seg = function (id, key, fn) {
			var g = $(id);
			function sync() { [].forEach.call(g.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(S[key]))); }); }
			g.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; var v = b.getAttribute("data-v"); S[key] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v; K.save(); sync(); if (fn) fn(S[key]); });
			sync(); return sync;
		};
		K.sel = function (id, key, fn) { var e = $(id); e.value = String(S[key]); if (e.selectedIndex < 0) e.selectedIndex = 0; e.addEventListener("change", function () { S[key] = /^-?\d+(\.\d+)?$/.test(e.value) ? +e.value : e.value; K.save(); if (fn) fn(S[key]); }); };
		K.chk = function (id, key, fn) { var e = $(id); e.checked = !!S[key]; e.addEventListener("change", function () { S[key] = e.checked; K.save(); if (fn) fn(S[key]); }); };
		var tabFn = null;
		K.show = function (t) {
			[].forEach.call($("tabs").querySelectorAll("[data-t]"), function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; $("p-" + b.getAttribute("data-t")).hidden = !on; });
			K.tab = t; if (tabFn) tabFn(t);
		};
		K.tabs = function (fn) {
			tabFn = fn; K.tab = "play";
			$("tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) K.show(b.getAttribute("data-t")); });
			$("tabs").addEventListener("keydown", function (e) { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; var l = [].slice.call(this.querySelectorAll("[data-t]")), i = l.indexOf(document.activeElement); if (i < 0) return; i = (i + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length; l[i].focus(); K.show(l[i].getAttribute("data-t")); e.preventDefault(); e.stopPropagation(); });
		};
		/* sound */
		var AC = null, nb = null;
		function audio() {
			if (S.snd === false) return null;
			try { if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (AC.state === "suspended") AC.resume(); } catch (e) { return null; }
			return AC;
		}
		K.sound = {
			tone: function (dur, type, f0, f1, vol, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			noise: function (dur, type, f0, f1, q, vol, att, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), n = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; n.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(t); n.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			/* a sound that keeps going (rumble of a stone, a rolling ball): set(volume 0..1, frequency), 0 = off */
			loop: function (type, q) { var n = null, fl, g; return function (vol, f) { if (!vol || !audio()) { if (g) g.gain.setTargetAtTime(0, AC.currentTime, 0.05); return; } try { if (!n) { n = AC.createBufferSource(); n.buffer = nb; n.loop = true; fl = AC.createBiquadFilter(); fl.type = type; fl.Q.value = q; g = AC.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(); } g.gain.setTargetAtTime(vol, AC.currentTime, 0.06); fl.frequency.setTargetAtTime(f, AC.currentTime, 0.06); } catch (e) { /* optional */ } }; },
			cheer: function (v) { K.sound.noise(2.2, "bandpass", 700, 950, 0.6, 0.3 * (v || 1), 0.3); K.sound.noise(2, "bandpass", 1300, 1700, 0.8, 0.13 * (v || 1), 0.3, 0.1); }
		};
		K.soundButton = function (id) { var b = $(id); function sy() { b.textContent = S.snd !== false ? "🔊" : "🔇"; b.setAttribute("aria-pressed", String(S.snd !== false)); } b.addEventListener("click", function () { S.snd = S.snd === false; K.save(); sy(); if (S.snd) K.sound.tone(0.06, "sine", 900, 900, 0.08); }); sy(); };
		K.keys = function (fn) {
			document.addEventListener("keydown", function (e) {
				if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), select, textarea, [contenteditable]")) return;
				if (e.ctrlKey || e.metaKey || e.altKey) return;
				if (K.tab && K.tab !== "play") return;
				if (document.querySelector("[aria-modal=true]:not([hidden])")) return;
				fn(e, e.key.length === 1 ? e.key.toLowerCase() : e.key);
			});
		};
		K.panel = function (onChange) {
			function add() { window.MESPanel.add($("view"), { bar: $("pbar"), stage: $("stage"), onChange: function () { setTimeout(onChange, 30); } }); }
			if (window.MESPanel) add(); else window.addEventListener("load", function () { if (window.MESPanel) add(); });
		};
		K.zoom = function (get) {
			var w = document.createElement("div"); w.className = "sp-zoom"; w.id = p + "-zoom"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "Zoom");
			function go(k) { var s = get(); if (s) s.zoom(k); }
			[["−", "Zoom out (-)", 1.25], ["+", "Zoom in (+)", 0.8]].forEach(function (x) { var b = document.createElement("button"); b.type = "button"; b.className = "sp-ob"; b.textContent = x[0]; b.title = x[1]; b.setAttribute("aria-label", x[1].slice(0, -4)); b.addEventListener("click", function () { go(x[2]); }); w.appendChild(b); });
			$("stage").appendChild(w); K.keys(function (e, k) { if (k === "+" || k === "=") go(0.8); else if (k === "-" || k === "_") go(1.25); }); return w;
		};
		K.banner = function (html, btns) {
			var b = $("banner"); b.innerHTML = '<div class="sp-bin">' + html + (btns && btns.length ? '<div class="sp-bbtns"></div>' : "") + "</div>"; b.hidden = false; b.classList.toggle("is-plain", !(btns && btns.length));
			(btns || []).forEach(function (x, i) { var q = document.createElement("button"); q.type = "button"; q.className = "sp-big" + (i ? " sp-big--2" : ""); q.textContent = x.t; q.addEventListener("click", x.fn); b.querySelector(".sp-bbtns").appendChild(q); if (!i) setTimeout(function () { try { q.focus({ preventScroll: true }); } catch (e) { /* old */ } }, 40); });
		};
		/* a small button on a control panel that folds it away (remembered) */
		K.fold = function (id, label) {
			var el = $(id), b = document.createElement("button"), k = "fold_" + id; b.type = "button"; b.className = "sp-ob sp-fold"; el.insertBefore(b, el.firstChild);
			function sy() { el.classList.toggle("is-folded", !!S[k]); b.textContent = S[k] ? "⚙ " + label : "▾"; b.title = S[k] ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!S[k])); }
			b.addEventListener("click", function () { S[k] = !S[k]; K.save(); sy(); }); sy();
		};
		K.hideBanner = function () { $("banner").hidden = true; };
		K.canvas = function (c, w, h) { var d = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } c.style.width = w + "px"; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return x; };
		/* save / load the page's settings and statistics on Hive (main_js/hive.js + hive-store.js) */
		K.hiveBackup = function (box, app, what, get, put) {
			function H() { return window.MESHive; } function ST() { return window.MESHiveStore; }
			function draw() {
				var u = H() && H().user(), n = u ? u.name : "";
				if (!H() || !ST()) { box.innerHTML = '<p class="tu-note">The Hive helpers did not load: reload the page to save on Hive.</p>'; return; }
				box.innerHTML = n ? '<p>Signed in as <b>@' + esc(n) + '</b></p><div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-h="save">⬢ Save to Hive</button><button type="button" class="tu-btn" data-h="load">Load from Hive</button><button type="button" class="tu-btn" data-h="out">Log out</button></div>' :
					'<div class="sp-row"><input class="tu-input sp-user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>';
			}
			box.addEventListener("click", function (e) {
				var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
				if (a === "in") { H().login(box.querySelector(".sp-user").value).then(function () { draw(); }, function (er) { if (/keychain|signer/i.test((er && er.message) || "")) { var d = document.createElement("div"); d.innerHTML = H().helpHtml(); box.appendChild(d); } else K.toast((er && er.message) || "Could not log in."); }); return; }
				if (a === "out") { H().logout(); draw(); return; }
				b.disabled = true;
				var me = H().user().name, st = ST(), P = a === "save" ? st.save(app, "all", get(), { encrypt: false }) :
					st.list(me, { app: app, name: "all", first: true }).then(function (l) { l = l.filter(function (x) { return x.complete; }); return l.length ? st.load(l[0]) : null; });
				P.then(function (r) { b.disabled = false; if (a === "save") K.toast("Saved on Hive (" + what + ")."); else if (!r) K.toast("Nothing saved on Hive yet."); else { put(typeof r === "string" ? r : r.text !== undefined ? r.text : r); K.toast("Loaded from Hive."); } }, function (er) { b.disabled = false; K.toast((er && er.message) || "That did not work."); });
			});
			if (H()) H().onChange(draw); draw(); K.hiveRedraw = draw;
		};
		return K;
	}
	window.MESSport = { kit: kit, esc: esc };
})();

/* MES Basketball: talking to /api/basketball and to Hive (window.BKNet), with stand-ins for local copies (localhost / ?mock=1). */
(function () {
	"use strict";
	if (typeof window === "undefined" || !document.getElementById("bk")) return;
	var B = window.MESBball, H = B.hive, MOCK = !/[?&]mock=0/.test(location.search) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), KEY = "mes-basketball:";
	function rnd() { return Math.random().toString(36).slice(2, 10); }
	function api(method, body, query) {
		if (MOCK) return Promise.resolve().then(function () { return mock(method, body, query || ""); });
		return fetch("/api/basketball" + (query || ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return { error: "The server answered strangely (" + r.status + ")." }; }).then(function (j) { if (!r.ok && !j.error) j.error = "Error " + r.status; return j; });
		}, function () { return { error: "No connection to mes.fm." }; });
	}
	function get(k) { try { return JSON.parse(localStorage.getItem(KEY + k) || "null"); } catch (e) { return null; } }
	function put(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }
	/* the same rules as the server, kept in localStorage: two tabs can play each other */
	function mock(method, b, q) {
		var now = Date.now(), DUR = B.ROUNDS.B.dur * 10, m;
		function pub(g) { var r = [0, 1].map(function (s) { return get("m:" + g.id + ":" + g.round + ":" + s) || { r: "", e: false }; }), o = { id: g.id, names: g.names, round: g.round, start: g.start, status: g.start ? "play" : "wait", runs: [r[0].r, r[1].r], end: [r[0].e, r[1].e], win: null, why: "" }; o.pts = o.runs.map(function (x) { var k = B.run("B", B.dec(x) || []); return k ? k.pts : 0; }); if (g.start) { if (g.left !== null) { o.status = "over"; o.win = 1 - g.left; o.why = "left"; } else if ((o.end[0] && o.end[1]) || now > g.start + DUR + 5000) { o.status = "over"; o.win = o.pts[0] === o.pts[1] ? -1 : o.pts[0] > o.pts[1] ? 0 : 1; o.why = "score"; } } return o; }
		var chain = get("chain") || [];
		if (method === "GET") {
			if (/lobby/.test(q)) return { open: (get("list") || []).map(function (i) { return get("g:" + i); }).filter(function (g) { return g && !g.start && g.pub && now - g.created < 1200000; }).map(function (g) { return { id: g.id, name: g.names[0], age: now - g.created }; }) };
			var runs = H.parse(chain).filter(H.check);
			if (/htop/.test(q)) { var best = {}; runs.forEach(function (o) { best[o.acct] = Math.max(best[o.acct] || 0, o.p); }); return { top: Object.keys(best).map(function (a) { return { acct: a, p: best[a] }; }).sort(function (x, y) { return y.p - x.p; }), recent: runs.slice().reverse().slice(0, 25).map(function (o) { var s = H.check(o); return { acct: o.acct, g: o.g, p: o.p, m: s.made, n: s.n, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; }) }; }
			if ((m = /hc=([^&]+)/.exec(q))) { var p = decodeURIComponent(m[1]).split("/"), r = runs.filter(function (o) { return o.acct === p[0] && o.g === p[1]; })[0]; return r ? { run: r, answers: runs.filter(function (o) { return o.h === p[0] && o.c === p[1]; }).map(function (o) { return { acct: o.acct, p: o.p }; }) } : { error: "That run is not listed (any more)." }; }
			m = /id=([a-z0-9]+)/.exec(q); var g0 = m && get("g:" + m[1]); return g0 ? { g: pub(g0), now: now } : { error: "Game not found." };
		}
		if (b.act === "hrun") return { ok: true };
		if (b.act === "new") { var g = { id: rnd(), names: [b.name, null], tok: [rnd() + rnd(), null], pub: b.pub, round: 0, start: 0, left: null, created: now }; put("g:" + g.id, g); put("list", [g.id].concat(get("list") || []).slice(0, 20)); return { g: pub(g), key: g.tok[0], seat: 0, now: now }; }
		var gg = get("g:" + b.id); if (!gg) return { error: "Game not found." };
		if (b.act === "join") { if (gg.start) return { error: "Someone else already joined that game." }; gg.tok[1] = rnd() + rnd(); gg.names[1] = b.name; gg.start = now + 6000; put("g:" + gg.id, gg); return { g: pub(gg), key: gg.tok[1], seat: 1, now: now }; }
		var seat = gg.tok.indexOf(b.key); if (seat < 0) return { error: "That isn't your game." };
		if (b.act === "shots") { if (b.round === gg.round && B.valid("B", B.dec(b.r))) put("m:" + gg.id + ":" + gg.round + ":" + seat, { r: b.r, e: !!b.end && now > gg.start + DUR - 1500 }); return { g: pub(gg), now: now }; }
		if (b.act === "leave") { if (pub(gg).status === "play") gg.left = seat; gg.gone = true; put("g:" + gg.id, gg); return { g: pub(gg), now: now }; }
		if (b.act === "rematch") { if (gg.gone) return { error: "The other player has left." }; if (b.round === gg.round && pub(gg).status === "over") { gg.round++; gg.start = now + 6000; gg.left = null; put("g:" + gg.id, gg); } return { g: pub(gg), now: now }; }
		if (b.act === "cancel") { localStorage.removeItem(KEY + "g:" + gg.id); return { ok: true }; }
		return { g: pub(gg), now: now };
	}
	function M() { return window.MESHive || null; }
	var real = {
		user: function () { var u = M() && M().user(); return u ? u.name : ""; },
		login: function (n) { return M() ? M().login(n) : Promise.reject(new Error("The Hive helpers did not load: reload the page.")); },
		logout: function () { if (M()) M().logout(); },
		onChange: function (f) { if (M()) M().onChange(f); else window.addEventListener("load", function () { if (M()) M().onChange(f); }); },
		help: function () { return M() ? M().helpHtml() : ""; },
		send: function (obj, label) { var me = this.user(); return M().keychain().then(function (k) { if (!k) throw new Error("Hive Keychain is not installed in this browser."); return new Promise(function (ok, no) { k.requestCustomJson(me, H.ID, "Posting", JSON.stringify(obj), label, function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); }); }); },
		ops: function (a) { return M().call("condenser_api.get_account_history", [a, -1, 1000, 262144, 0]).then(function (r) { return H.parse(r || [], a); }); }
	}, subs = [];
	var fake = {
		user: function () { try { return sessionStorage.getItem(KEY + "me") || ""; } catch (e) { return ""; } },
		login: function (n) { n = String(n || "").replace(/^@/, "").toLowerCase(); if (!H.ACCT_RE.test(n)) return Promise.reject(new Error("Type a Hive username.")); sessionStorage.setItem(KEY + "me", n); subs.forEach(function (f) { f(); }); return Promise.resolve({ name: n }); },
		logout: function () { sessionStorage.removeItem(KEY + "me"); subs.forEach(function (f) { f(); }); }, onChange: function (f) { subs.push(f); }, help: function () { return ""; },
		send: function (obj) { var c = get("chain") || [], t = rnd() + rnd(); c.push([c.length, { trx_id: t, timestamp: new Date().toISOString().slice(0, 19), op: ["custom_json", { id: H.ID, required_auths: [], required_posting_auths: [this.user()], json: JSON.stringify(obj) }] }]); put("chain", c); return Promise.resolve(t); },
		ops: function (a) { return Promise.resolve(H.parse(get("chain") || [], a)); }
	};
	window.BKNet = { api: api, hive: MOCK ? fake : real, MOCK: MOCK };
})();

/* MES Basketball: the arcade hoop machines in 3D (window.BK3D; three.js through main_js/sport3d.js). Only drawing.
   three x = machine x + lib x, y = up, z = -lib z (the players stand at +z). */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T, S3, B, W = 0.56, GAP = 0.7;
	var ROOMS = {
		arcade: { bg: "#0d0a18", fog: [7, 22], hemi: ["#cfd0ff", "#3a2a5a", 1.15], sun: ["#fff4e2", 1.7], floor: ["#191430", "#ff4fa3", "#33d6ff", "#ffd23f"], wall: "#1a1430", neon: ["#ff3fa4", "#2fd8ff", "#ffd23f"] },
		gym: { bg: "#cfd9e2", fog: [12, 40], hemi: ["#ffffff", "#b58a55", 1.45], sun: ["#fff7e6", 2], floor: null, wall: "#e9e4d8", neon: ["#e8590c", "#1c5fb8", "#e8590c"] },
		street: { bg: "#101a33", fog: [9, 34], hemi: ["#a9c0ff", "#2b2a35", 0.95], sun: ["#ffe2b0", 1.9], floor: ["#2b2f38", "#3a3f4a", "#444a56", "#d9dde5"], wall: null, neon: ["#ffb347", "#7be3d6", "#ff7ab8"] }
	};
	function std(c, r, o) { var p = { color: c, roughness: r === undefined ? 0.7 : r }; for (var k in o || {}) p[k] = o[k]; return new T.MeshStandardMaterial(p); }
	function create(el, o) { S3 = window.MESSport3D; B = window.MESBball; return S3.load().then(function (m) { T = m; return new View(el, o); }); }
	function View(el, o) {
		var self = this; this.o = o; this.list = []; this.cam = "auto";
		this.st = S3.stage(el, { bg: "#0d0a18", fov: 52, ease: 4, canOrbit: o.canOrbit, canPinch: o.canPinch, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.leds(now); } });
		var sc = this.st.scene; this.hemi = new T.HemisphereLight("#fff", "#888", 1); sc.add(this.hemi);
		var s = this.sun = new T.DirectionalLight("#fff", 1.6); s.position.set(1.6, 5.2, 3.6); s.target.position.set(0, 1.2, -1.2); s.castShadow = true; s.shadow.mapSize.set(1536, 1536); s.shadow.bias = -0.0005; s.shadow.normalBias = 0.02;
		var c = s.shadow.camera; c.left = -2.4; c.right = 2.4; c.top = 2.4; c.bottom = -2.4; c.near = 0.5; c.far = 12; sc.add(s); sc.add(s.target);
		this.tex(); this.setRoom(o.room);
	}
	View.prototype.tex = function () {
		this.tBall = S3.canvasTex(512, 256, function (c, w, h) {
			c.fillStyle = "#d9601a"; c.fillRect(0, 0, w, h); for (var i = 0; i < 2600; i++) { c.fillStyle = i % 2 ? "rgba(90,30,0,.16)" : "rgba(255,190,130,.16)"; c.fillRect((i * 97.3) % w, (i * 53.7) % h, 2, 2); }
			c.strokeStyle = "#1a0d06"; c.lineWidth = 6; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); [0, 128, 256, 384, 512].forEach(function (x) { c.moveTo(x, 0); c.lineTo(x, h); }); c.stroke();
			[64, 320].forEach(function (x) { c.beginPath(); c.ellipse(x + 64, h / 2, 40, 86, 0, 0, 7); c.stroke(); });
		});
		this.tGrid = S3.canvasTex(256, 256, function (c, w, h) { c.clearRect(0, 0, w, h); c.strokeStyle = "#f4f6fb"; c.lineWidth = 15; for (var i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); } }); this.tGrid.wrapS = this.tGrid.wrapT = T.RepeatWrapping;
		this.tDood = S3.canvasTex(1024, 768, function (c, w, h) {
			c.fillStyle = "#f3f1fa"; c.fillRect(0, 0, w, h); var words = ["SWISH", "NICE!", "MES", "3 PTS", "GO GO GO", "ON FIRE", "BANK!", "HOOPS"]; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 5;
			for (var i = 0; i < 46; i++) { var x = (i % 7) * 158 + ((i / 7 | 0) % 2 ? 78 : 10), y = (i / 7 | 0) * 118 + 58; c.save(); c.translate(x, y); c.rotate(((i * 37) % 40 - 20) / 60); c.strokeStyle = c.fillStyle = i % 3 ? "#2a2440" : "#6b5fa0";
				if (i % 4 === 1) { c.beginPath(); c.arc(0, 0, 34, 0, 7); c.moveTo(-34, 0); c.lineTo(34, 0); c.moveTo(0, -34); c.lineTo(0, 34); c.stroke(); } else if (i % 4 === 3) { c.beginPath(); for (var k = 0; k < 11; k++) { var a = k * Math.PI / 5 - 1.57, q = k % 2 ? 15 : 36; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.stroke(); } else { c.font = "italic 900 40px Arial Black, Arial, sans-serif"; if (i % 5) c.fillText(words[(i * 5) % 8], 0, 0); else c.strokeText(words[(i * 5) % 8], 0, 0); } c.restore(); }
		});
		this.tLogo = S3.canvasTex(512, 512, function (c, w, h) {
			c.fillStyle = "#1769c4"; c.fillRect(0, 0, w, h); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(256, 256, 226, 0, 7); c.fill(); c.fillStyle = "#e8742a"; c.beginPath(); c.arc(256, 256, 204, 0, 7); c.fill(); c.strokeStyle = "#26120a"; c.lineWidth = 9; c.beginPath(); c.arc(256, 256, 204, 0, 7); c.moveTo(256, 52); c.lineTo(256, 460); c.moveTo(52, 256); c.lineTo(460, 256); c.stroke(); c.beginPath(); c.arc(40, 256, 190, -0.85, 0.85); c.stroke(); c.beginPath(); c.arc(472, 256, 190, 2.3, 3.98); c.stroke();
			c.save(); c.translate(256, 262); c.rotate(-0.09); c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; [["MES", -52, 128], ["HOOPS", 64, 112]].forEach(function (q) { c.font = "italic 900 " + q[2] + "px Arial Black, Arial, sans-serif"; c.lineWidth = 26; c.strokeStyle = "#ffffff"; c.strokeText(q[0], 0, q[1]); c.lineWidth = 10; c.strokeStyle = "#17223c"; c.strokeText(q[0], 0, q[1]); c.fillStyle = q[1] < 0 ? "#17223c" : "#e5252f"; c.fillText(q[0], 0, q[1]); }); c.restore();
		});
	};
	View.prototype.setRoom = function (id) {
		var R = ROOMS[id] || ROOMS.arcade, g = new T.Group(), sc = this.st.scene, i; if (!ROOMS[id]) id = "arcade"; if (this.room) sc.remove(this.room); this.room = g; sc.add(g); this.roomId = id;
		sc.background = new T.Color(R.bg); sc.fog = new T.Fog(R.bg, R.fog[0], R.fog[1]); this.hemi.color.set(R.hemi[0]); this.hemi.groundColor.set(R.hemi[1]); this.hemi.intensity = R.hemi[2]; this.sun.color.set(R.sun[0]); this.sun.intensity = R.sun[1];
		var ft = S3.canvasTex(1024, 1024, function (c, w, h) {
			if (id === "gym") { for (var i = 0; i < 32; i++) { c.fillStyle = ["#d9a566", "#cf9857", "#e0b077"][(i * 7) % 3]; c.fillRect(i * 32, 0, 33, h); c.fillStyle = "rgba(90,50,10,.35)"; c.fillRect(i * 32, 0, 1.5, h); c.fillRect(i * 32, (i * 211) % h, 32, 2); } return; }
			c.fillStyle = R.floor[0]; c.fillRect(0, 0, w, h); for (var k = 0; k < (id === "street" ? 5000 : 150); k++) { var x = (k * 397.3) % w, y = (k * 251.9) % h; c.fillStyle = c.strokeStyle = R.floor[1 + k % 3]; if (id === "street") { c.globalAlpha = 0.25; c.fillRect(x, y, 3, 3); continue; } c.globalAlpha = 0.6; c.lineWidth = 5; c.beginPath(); if (k % 3 === 0) { c.arc(x, y, 13, 0, 7); c.stroke(); } else if (k % 3 === 1) { c.moveTo(x, y); c.lineTo(x + 24, y + 12); c.lineTo(x + 6, y + 30); c.closePath(); c.fill(); } else { c.moveTo(x, y); c.bezierCurveTo(x + 14, y - 22, x + 26, y + 22, x + 42, y); c.stroke(); } }
		}); ft.wrapS = ft.wrapT = T.RepeatWrapping; ft.repeat.set(6, 6);
		var fl = new T.Mesh(new T.PlaneGeometry(26, 26), std("#fff", id === "gym" ? 0.35 : 0.85, { map: ft })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; g.add(fl);
		if (R.wall) { var w = new T.Mesh(new T.PlaneGeometry(26, 7), std(R.wall, 0.95)); w.position.set(0, 3.5, -5); g.add(w); }
		else { var sky = S3.canvasTex(1024, 512, function (c, w, h) { var q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "#0b1230"); q.addColorStop(0.7, "#3a2f66"); q.addColorStop(1, "#d8785a"); c.fillStyle = q; c.fillRect(0, 0, w, h); for (var i = 0; i < 26; i++) { var bh = 120 + (i * 97) % 230; c.fillStyle = i % 2 ? "#141b33" : "#1b2442"; c.fillRect(i * 40, h - bh, 38, bh); c.fillStyle = "#ffd98a"; for (var k = 0; k < bh / 22 - 1; k++) for (var j = 0; j < 3; j++) if ((i * 5 + k * 3 + j * 7) % 4 === 0) c.fillRect(i * 40 + 6 + j * 10, h - bh + 8 + k * 22, 5, 9); } }); var s = new T.Mesh(new T.PlaneGeometry(34, 13), new T.MeshBasicMaterial({ map: sky, fog: false })); s.position.set(0, 5, -10); g.add(s); }
		/* light tubes behind the machines */
		if (id !== "street") for (i = 0; i < 3; i++) { var tb = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 20, 8), new T.MeshBasicMaterial({ color: R.neon[i] })); tb.rotation.z = Math.PI / 2; tb.position.set(0, 1.3 + i * 0.95, -4.9); g.add(tb); }
		if (id === "arcade") for (i = 0; i < 8; i++) { var x = (i < 4 ? -1 : 1) * (2.6 + (i % 4) * 1.25), b = new T.Mesh(new T.BoxGeometry(0.85, 1.9, 0.8), std(["#3b1d66", "#123b66", "#5e1a3c", "#1c4a3a"][i % 4])); b.position.set(x, 0.95, -3.6); g.add(b); var sr = new T.Mesh(new T.PlaneGeometry(0.62, 0.46), new T.MeshBasicMaterial({ color: ["#33d6ff", "#ff5fb0", "#ffe066", "#7dff9a"][(i * 3) % 4] })); sr.position.set(x, 1.38, -3.19); g.add(sr); }
		this.st.kick();
	};
	/* n machines: 1 in the middle or 2 side by side */
	View.prototype.setMachines = function (n, solo) {
		var self = this; if (this.n === n && this.solo === solo) return; this.n = n; this.solo = solo; this.list.forEach(function (m) { self.st.scene.remove(m.g); }); this.list = [];
		for (var i = 0; i < n; i++) this.list.push(this.machine(n === 1 ? 0 : (i ? GAP : -GAP), i));
	};
	View.prototype.machine = function (x0, idx) {
		var g = new T.Group(), m = { g: g, x: x0, balls: [], led: [], key: "", sw: 9, idx: idx }, self = this, i; g.position.x = x0; this.st.scene.add(g);
		var white = std("#f3f5fa", 0.35), blue = std("#2563c9", 0.45), dark = std("#141a28", 0.6), red = std("#e0242c", 0.4, { metalness: 0.3 });
		function box(w, h, d, mt, x, y, z, sh) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); b.castShadow = sh !== false; b.receiveShadow = true; g.add(b); return b; }
		function bar(a, b, r, mt) { var p = new T.Vector3(a[0], a[1], a[2]), q = new T.Vector3(b[0], b[1], b[2]), l = p.distanceTo(q), c = new T.Mesh(new T.CylinderGeometry(r, r, l, 8), mt); c.position.copy(p).add(q).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), q.sub(p).normalize()); c.castShadow = true; g.add(c); return c; }
		/* cabinet, tray, ramp */
		box(W * 2, 0.7, 0.5, white, 0, 0.42, 0.02); var logo = new T.Mesh(new T.PlaneGeometry(0.62, 0.62), std("#fff", 0.5, { map: this.tLogo })); logo.position.set(-0.17, 0.42, 0.275); g.add(logo); box(0.26, 0.5, 0.012, white, 0.36, 0.44, 0.275); [0, 1].forEach(function (k) { var b = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.03, 16), new T.MeshBasicMaterial({ color: k ? "#ff4d4d" : "#ffd23f" })); b.rotation.x = 1.57; b.position.set(0.3 + k * 0.12, 0.62, 0.285); g.add(b); }); box(0.12, 0.16, 0.012, dark, 0.36, 0.42, 0.285);
		var ln = Math.sqrt(1 + B.RAMP.k * B.RAMP.k), rl = 2.42 * ln, rp = box(W * 2 - 0.04, 0.03, rl, blue, 0, B.RAMP.y + B.RAMP.k * 1.21 - 0.016, -1.21); rp.rotation.x = Math.atan(B.RAMP.k); box(W * 2, 0.14, 0.05, white, 0, 0.8, 0.2); bar([-0.5, 0.94, 0.2], [0.5, 0.94, 0.2], 0.022, std("#1b3f9c", 0.3, { metalness: 0.4 })); box(W * 2, 0.75, 2.2, dark, 0, 0.375, -1.3, false);
		/* sides: a solid lower part and a grid above, front edge curved like a quarter of a circle */
		var lo = new T.Shape(); lo.moveTo(-0.25, 0.05); lo.lineTo(2.44, 0.05); lo.lineTo(2.44, 1.5); lo.lineTo(0.95, 1.38); lo.quadraticCurveTo(0.55, 1.0, -0.05, 0.98); lo.lineTo(-0.25, 0.86); var up = new T.Shape(); up.moveTo(0.95, 1.38); up.quadraticCurveTo(0.95, 2.35, 1.55, 2.66); up.lineTo(2.44, 2.78); up.lineTo(2.44, 1.5);
		var gm = new T.MeshStandardMaterial({ map: this.tGrid, transparent: true, alphaTest: 0.4, side: T.DoubleSide, roughness: 0.4 }), dm = std("#fff", 0.6, { map: this.tDood, side: T.DoubleSide });
		var ug = new T.ShapeGeometry(up, 16), lg = new T.ExtrudeGeometry(lo, { depth: 0.03, bevelEnabled: false, curveSegments: 10 }), uv = ug.attributes.uv; for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.6, uv.getY(i) * 2.6); var lv = lg.attributes.uv; for (i = 0; i < lv.count; i++) lv.setXY(i, lv.getX(i) * 0.42, lv.getY(i) * 0.55);
		[-1, 1].forEach(function (s) { var a = new T.Mesh(lg, [dm, white]); a.rotation.y = Math.PI / 2; a.position.x = s * W - (s < 0 ? 0.03 : 0); a.castShadow = true; g.add(a); var b = new T.Mesh(ug, gm); b.rotation.y = Math.PI / 2; b.position.x = s * W; g.add(b); var pt = up.getPoints(12); for (var k = 1; k < pt.length - 1; k++) bar([s * W, pt[k - 1].y, -pt[k - 1].x], [s * W, pt[k].y, -pt[k].x], 0.018, white); bar([s * W, 1.38, -0.95], [s * W, 1.5, -2.44], 0.016, white); box(0.035, 0.42, 0.05, new T.MeshBasicMaterial({ color: "#eaf4ff" }), s * (W - 0.03), 1.72, -2.36, false); });
		/* back with the screen, ring lamps, canopy with light strips */
		box(W * 2, 2.1, 0.04, std("#d9dfee", 0.6), 0, 1.8, -2.47); box(W * 2 - 0.06, 0.9, 0.02, std("#1b4fae", 0.5), 0, 1.5, -2.44); [-0.3, 0.3].forEach(function (x) { var r = new T.Mesh(new T.TorusGeometry(0.085, 0.022, 10, 28), new T.MeshBasicMaterial({ color: "#e8f6ff" })); r.position.set(x, 1.62, -2.42); g.add(r); m.led.push([r, "ring"]); });
		m.cv = document.createElement("canvas"); m.cv.width = 512; m.cv.height = 224; m.st = new T.CanvasTexture(m.cv); m.st.colorSpace = T.SRGBColorSpace; box(0.92, 0.42, 0.04, dark, 0, 2.77, -2.3); var sm = new T.Mesh(new T.PlaneGeometry(0.88, 0.385), new T.MeshBasicMaterial({ map: m.st, toneMapped: false })); sm.position.set(0, 2.77, -2.278); g.add(sm);
		var cn = new T.Mesh(new T.PlaneGeometry(W * 2 + 0.1, 1.75), new T.MeshBasicMaterial({ map: this.tDood, side: T.DoubleSide, color: "#cfc6e6" })); cn.rotation.x = Math.PI / 2 + 0.17; cn.position.set(0, 3.16, -1.6); g.add(cn); var y0 = 3.3, y1 = 3.0, z0 = -0.74, z1 = -2.46, hw = W + 0.05;
		[[[-hw, y1, z1], [-hw, y0, z0]], [[-hw, y0, z0], [hw, y0, z0]], [[hw, y0, z0], [hw, y1, z1]]].forEach(function (e, q) { for (var k = 0; k < 9; k++) { var a = e[0].map(function (v, j) { return v + (e[1][j] - v) * k / 9; }), b = e[0].map(function (v, j) { return v + (e[1][j] - v) * (k + 1) / 9; }); var t = bar(a, b, 0.021, new T.MeshBasicMaterial({ color: "#fff", toneMapped: false })); t.castShadow = false; m.led.push([t, q * 9 + k]); } });
		[-1, 1].forEach(function (s) { bar([s * W, 2.7, -1.62], [s * hw, 3.17, -1.5], 0.014, white); bar([s * W, 2.78, -2.42], [s * hw, 3.0, -2.44], 0.014, white); });
		/* the hoop (moves): board, rim, net */
		var h = m.hoop = new T.Group(); g.add(h); var bt = S3.canvasTex(256, 212, function (c, w, h) { c.fillStyle = "#f8fafd"; c.fillRect(0, 0, w, h); c.strokeStyle = "#d8232c"; c.lineWidth = 13; c.strokeRect(7, 7, w - 14, h - 14); c.lineWidth = 9; c.strokeRect(80, 74, 96, 84); });
		var bd = new T.Mesh(new T.BoxGeometry(B.BOARD.w, B.BOARD.y1 - B.BOARD.y0, B.BOARD.d), [white, white, white, white, std("#fff", 0.35, { map: bt }), white]); bd.position.set(0, (B.BOARD.y0 + B.BOARD.y1) / 2, -(B.BOARD.z + B.BOARD.d / 2)); bd.castShadow = bd.receiveShadow = true; h.add(bd);
		var rim = new T.Mesh(new T.TorusGeometry(B.RIM.r, B.RIM.tube, 10, 40), red); rim.rotation.x = Math.PI / 2; rim.position.set(0, B.RIM.y, -B.RIM.z); rim.castShadow = true; h.add(rim); var ar = new T.Mesh(new T.BoxGeometry(0.1, 0.03, 0.08), red); ar.position.set(0, B.RIM.y - 0.005, -(B.RIM.z + B.RIM.r + 0.04)); h.add(ar);
		var net = m.net = new T.Group(); net.position.set(0, B.RIM.y, -B.RIM.z); h.add(net); var nm = std("#ffffff", 0.8), N = 10, rows = [[0, 0.168], [0.11, 0.142], [0.22, 0.115], [0.33, 0.1]], strands = [];
		for (var r = 0; r < 3; r++) for (i = 0; i < N; i++) for (var d = -1; d <= 1; d += 2) { var a1 = (i + r * 0.5) / N * 6.2832, a2 = a1 + d * 0.5 / N * 6.2832; strands.push([[Math.cos(a1) * rows[r][1], -rows[r][0], Math.sin(a1) * rows[r][1]], [Math.cos(a2) * rows[r + 1][1], -rows[r + 1][0], Math.sin(a2) * rows[r + 1][1]]]); }
		var im = new T.InstancedMesh(new T.CylinderGeometry(0.0032, 0.0032, 1, 5), nm, strands.length), M = new T.Matrix4(), Q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0); strands.forEach(function (s, k) { var p = new T.Vector3().fromArray(s[0]), q = new T.Vector3().fromArray(s[1]), l = p.distanceTo(q); Q.setFromUnitVectors(Y, q.clone().sub(p).normalize()); M.compose(p.clone().add(q).multiplyScalar(0.5), Q, new T.Vector3(1, l, 1)); im.setMatrixAt(k, M); }); im.castShadow = true; im.frustumCulled = false; net.add(im);
		/* balls */
		for (i = 0; i < B.BALLS; i++) { var bl = new T.Mesh(new T.SphereGeometry(B.BALL_R, 32, 22), new T.MeshStandardMaterial({ map: this.tBall, roughness: 0.6, emissive: "#ff3b00", emissiveIntensity: 0 })); bl.castShadow = true; bl.position.set((i - 2) * 0.19, 0.89, -0.1); g.add(bl); m.balls.push(bl); }
		m.dot = new T.Mesh(new T.RingGeometry(0.03, 0.045, 24), new T.MeshBasicMaterial({ color: "#7dff9a", depthTest: false, transparent: true, toneMapped: false })); m.dot.renderOrder = 9; m.dot.visible = false; g.add(m.dot);
		m.man = S3.person({ shirt: idx ? "#e9e7e2" : "#2fb344", pants: idx ? "#5b7289" : "#b3626f", hair: idx ? "#1d1512" : "#6b4a2f" }); m.man.root.position.set(0, 0, 0.62); m.man.root.rotation.y = Math.PI; m.man.root.visible = false; g.add(m.man.root); self.st.kick(); return m;
	};
	View.prototype.leds = function (now) { var c = this._c || (this._c = new T.Color()); this.list.forEach(function (m) { m.led.forEach(function (l) { if (l[1] === "ring") { l[0].material.color.setHSL(0.56, 0.9, m.sw < 0.8 ? 0.55 + 0.4 * Math.abs(Math.sin(now / 60)) : 0.88); return; } if (m.sw < 0.8) c.setHSL((Math.floor(now / 70) + l[1]) % 2 ? 0.13 : 0, 1, 0.6); else c.setHSL(((l[1] / 27 + now / 5200 + m.idx * 0.4) % 1), 1, 0.6); l[0].material.color.copy(c); }); }); };
	/* the small screen: rows of [label, value] */
	View.prototype.screen = function (i, v) {
		var m = this.list[i]; if (!m) return; var k = JSON.stringify(v); if (k === m.key) return; m.key = k; var c = m.cv.getContext("2d"), w = 512, h = 224; c.fillStyle = "#05070c"; c.fillRect(0, 0, w, h); c.strokeStyle = "#e9eef7"; c.lineWidth = 4; c.strokeRect(3, 3, w - 6, h - 6); c.beginPath(); c.moveTo(190, 0); c.lineTo(190, h); c.moveTo(0, 112); c.lineTo(w, 112); c.stroke(); c.textAlign = "center";
		[["ROUND", v.round, 95, 0], ["RECORD", v.rec, 350, 0], ["TIME", v.time, 95, 112], ["SCORE", v.score, 350, 112]].forEach(function (q, j) { c.fillStyle = "#ffffff"; c.font = "800 28px Arial, sans-serif"; c.fillText(q[0], q[2], q[3] + 32); c.fillStyle = j === 2 && v.hot ? "#ff5a4d" : j === 3 ? "#ffe066" : "#ffffff"; c.font = "800 72px Arial, sans-serif"; c.fillText(String(q[1]), q[2], q[3] + 100); }); m.st.needsUpdate = true;
	};
	/* one machine at its own time t (s): c = round, shots + sims, fire = glowing balls, aim = side of the aiming ring or null, live = a ball in the hand */
	View.prototype.play = function (i, o, dt) {
		var m = this.list[i]; if (!m) return; var hx = B.hoopX(o.c, o.t), n = o.shots.length; m.hoop.position.x = hx; m.sw += dt;
		var a = m.sw < 0.7 ? Math.sin(m.sw * 13) * Math.exp(-m.sw * 5) : 0; m.net.scale.set(1 + a * 0.18, 1 - a * 0.3, 1 + a * 0.18);
		for (var b = 0; b < B.BALLS; b++) {
			var ms = m.balls[b], k = n - 1 - (((n - 1 - b) % B.BALLS) + B.BALLS) % B.BALLS, u = k >= 0 && k < n ? o.t - o.shots[k].t / 100 : 9, px = ms.position.x, pz = ms.position.z;
			if (u >= 0 && u < B.RETURN / 100) { var p = o.sims[k].path, f = u * 240, j = Math.min(p.length / 3 - 2, Math.floor(f)); f -= j; j *= 3; ms.position.set(p[j] + (p[j + 3] - p[j]) * f, p[j + 1] + (p[j + 4] - p[j + 1]) * f, -(p[j + 2] + (p[j + 5] - p[j + 2]) * f)); if (u < 0.6) ms.rotation.x += dt * 9; else { ms.rotation.x += (ms.position.z - pz) / B.BALL_R; ms.rotation.z -= (ms.position.x - px) / B.BALL_R; } }
			else { var hand = o.live && b === n % B.BALLS, q = 1 - Math.exp(-dt * (hand ? 14 : 9)), s = ((b - n - 1) % 5 + 5) % 5; ms.position.x += ((hand ? 0 : (s - 1.5) * 0.25) - px) * q; ms.position.y += ((hand ? B.REL.y - 0.1 + (o.pull || 0) * -0.08 : 0.895) - ms.position.y) * q; ms.position.z += ((hand ? 0.05 + (o.pull || 0) * 0.06 : -0.1) - pz) * q; }
			ms.material.emissiveIntensity += ((o.fire ? 0.55 : 0) - ms.material.emissiveIntensity) * 0.15;
		}
		m.dot.visible = o.aim !== null && o.aim !== undefined; if (m.dot.visible) { m.dot.position.set(B.clamp(o.aim * 0.005 * 0.826, -0.5, 0.5), B.RIM.y + 0.02, -B.RIM.z); m.dot.quaternion.copy(this.st.cam.quaternion); m.dot.material.color.set(Math.abs(m.dot.position.x - hx) < 0.08 ? "#7dff9a" : "#ffe066"); }
		if (m.man.root.visible) { var sh = n ? o.t - o.shots[n - 1].t / 100 : 9, e = sh < 0.35 ? 1 - sh / 0.35 : 0; m.man.pose({ armL: -1.5 - e * 1.2, armR: -1.5 - e * 1.2, elbowL: -1 + e * 0.9, elbowR: -1 + e * 0.9, crouch: 0.05 * (1 - e), kneeL: 0.2, kneeR: 0.2, legL: -0.1, legR: -0.1 }); }
	};
	View.prototype.swish = function (i) { if (this.list[i]) this.list[i].sw = 0; };
	/* me = which machine the person plays (-1 = both) */
	View.prototype.camera = function (mode, me, snap) {
		var two = this.n === 2, tall = this.st.w / this.st.h < 0.95, x = two ? (me < 0 ? 0 : (me ? GAP : -GAP) * (tall ? 1 : 0.35)) : 0, mx = two ? (me === 1 ? GAP : me === 0 ? -GAP : 0) : 0, wide = mode === "wide"; this.list.forEach(function (m, i) { m.man.root.visible = wide || (two && me >= 0 && i !== me && !tall); });
		if (wide) this.st.view([2.3, 2.1, 4.1], [0, 1.55, -0.9], 50, snap); else if (mode === "side") this.st.view([mx + 2.7, 2.2, 0.3], [mx, 1.8, -1.15], 48, snap); else if (mode === "hoop") this.st.view([mx + 0.42, 2.92, -1.05], [mx, 1.9, -2.05], 62, snap);
		else if (two && !(tall && me >= 0)) this.st.view([x * 0.6, 1.8, 2.45], [x * 0.75, 1.93, -1.9], tall ? 58 : 48, snap); else this.st.view([x, 1.74, 1.75], [x, tall ? 1.8 : 1.94, -1.9], tall ? 41 : 52, snap);
	};
	window.BK3D = { create: create };
})();

/* MES Basketball (mes.fm/basketball): the game. lib.js = physics + rules, view3d.js = drawing, net.js = online + Hive. */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("bk") || !window.MESSport) return;
	var B = window.MESBball, N = window.BKNet, H = B.hive, HA = N.hive, clamp = B.clamp;
	var K = window.MESSport.kit("bk", "mes-basketball:v1", { mode: "arcade", lv: "medium", help: "easy", move: false, btns: false, cam: "auto", room: "arcade", name: "", opub: true, stats: {} }), S = K.S, $ = K.$, esc = K.esc, snd = K.sound;
	var M = null, v3 = null, on = { id: null }, onTimer = 0, chal = "", heldKeys = {}, NET_DELAY = 2.2, lobTimer = 0;
	/* M = the running match: {mode, v, P: players, t0: when it starts (performance time) or null, ph: ready | play | over} */
	function player(name, kind, o) { var p = { name: name, kind: kind, shots: [], sims: [], seen: [], fed: null, delay: 0, aim: 0, hold: 0, sc: { pts: 0, streak: 0, ev: [] } }; for (var k in o || {}) p[k] = o[k]; return p; }
	function st(k) { return S.stats[k] || (S.stats[k] = { n: 0, best: 0, pts: 0, made: 0, thrown: 0, streak: 0, last: [], w: {} }); }
	function newMatch(o) {
		o = o || {}; var mode = o.mode || S.mode; K.hideBanner(); $("pops").innerHTML = "";
		M = { mode: mode, v: mode === "arcade" ? "A" + (o.round || 1) : mode === "free" ? (S.move ? "Q" : "P") : "B", round: o.round || 1, total: o.total || 0, t0: null, ph: "ready", beep: -9, saved: false, g: o.g || null, ghost: o.ghost || null };
		M.c = B.ROUNDS[M.v];
		if (mode === "local") M.P = [player("Player 1", "me"), player("Player 2", "me")];
		else if (mode === "cpu") M.P = [player("You", "me"), player("Computer", "cpu", { lv: S.lv, next: null })];
		else if (mode === "ghost") M.P = [player("You", "me"), player("@" + o.ghost.acct, "ghost", { fed: B.dec(o.ghost.r) })];
		else if (mode === "net") { M.P = [0, 1].map(function (s) { return player(o.g.names[s] || "…", s === on.seat ? "me" : "net", s === on.seat ? {} : { fed: [], delay: NET_DELAY }); }); M.t0 = o.g.start ? performance.now() + o.g.start - on.off - Date.now() : null; M.ph = o.g.start ? "play" : "ready"; }
		else M.P = [player("You", "me")];
		M.me = mode === "local" ? -1 : mode === "net" ? on.seat : 0;
		if (v3) { v3.setMachines(M.P.length); v3.camera(S.cam, M.me, false); }
		if (M.ph === "ready") readyBanner(); render();
	}
	function readyBanner() {
		var c = M.c, b = [{ t: "Start", fn: begin }];
		if (M.mode === "arcade") K.banner('<span class="sp-bigt">' + c.name + "</span><br>" + c.dur / 100 + " seconds, " + c.goal + " points to go on" + (c.amp ? "<br><small>The hoop moves.</small>" : "<small>Swipe up on the picture, or hold Space and let go in the green.</small>"), b);
		else if (M.mode === "cpu") K.banner('<span class="sp-bigt">You against the computer</span><br>45 seconds, level ' + B.LEVELS[S.lv].name.toLowerCase() + "<small>The hoop starts to move after 22 seconds.</small>", b);
		else if (M.mode === "local") K.banner('<span class="sp-bigt">Two players</span><br>45 seconds<small>' + (K.TOUCH ? "Each player swipes up on their own half." : "Left: hold W, aim with A and D. Right: hold ↑, aim with ← and →. Or swipe on your half.") + "</small>", b);
		else if (M.mode === "ghost") K.banner('<span class="sp-bigt">Race @' + esc(M.ghost.acct) + "</span><br>Points to beat: " + M.ghost.p + "<small>Their throws are played again beside you.</small>", b.concat([{ t: "Leave", fn: function () { newMatch(); } }]));
		else if (M.mode === "free") { M.ph = "play"; M.t0 = performance.now(); K.hideBanner(); }
		else if (M.mode === "net") K.banner('<span class="sp-bigt">Waiting for a player…</span><small>Send the link to a friend. The game starts by itself when somebody joins.</small>', [{ t: "🔗 Copy the link", fn: copyLink }, { t: "Cancel", fn: netLeave }]);
	}
	function begin() { if (M.ph !== "ready" || M.mode === "net") return; K.hideBanner(); M.ph = "play"; M.t0 = performance.now() + 3000; if (v3) { v3.st.resetView(true); v3.st.kick(); } render(); }
	function T() { return M.t0 === null ? -1 : (performance.now() - M.t0) / 1000; }
	function help() { return (M.mode === "net" || M.mode === "ghost" || (M.mode === "cpu" && chal !== "")) && S.help === "easy" ? "normal" : S.help; }

	/* ---------- throwing ---------- */
	function toss(i, p, s, raw) {
		var P = M.P[i], t = Math.round(T() * 100); if (!P || P.kind !== "me" || M.ph !== "play" || t < 0 || t >= M.c.dur) return false;
		if (!B.canThrow(M.c, P.shots, t)) { if (B.ballsLeft(P.shots, t) === 0) snd.tone(0.05, "square", 160, 120, 0.03); return false; }
		var sh = B.make(t, p, s); if (!raw) sh = B.assist(M.c, sh, B.HELP[help()]); add(P, sh); return true;
	}
	function add(P, sh) { P.shots.push(sh); P.sims.push(B.sim(M.c, sh)); P.seen.push(0); snd.noise(0.12, "bandpass", 700, 1500, 0.8, 0.05); }
	function holdOn(i) { var P = M.P[i]; if (P && P.kind === "me" && !P.hold && M.ph === "play" && T() >= -0.6) P.hold = performance.now(); }
	function meter(P) { var u = (performance.now() - P.hold) / 640 % 2; return u < 1 ? u : 2 - u; }
	function holdOff(i) { var P = M.P[i]; if (!P || !P.hold) return; var m = meter(P); P.hold = 0; toss(i, B.perfect(M.c, 0).p + 2 + (m - 0.75) * 190, P.aim); }

	/* ---------- one picture ---------- */
	function frame(dt) {
		if (!M || !v3) return; var now = T(), c = M.c, end = c.dur / 100, all = true;
		if (M.ph === "play" && M.t0 !== null) {
			var cd = Math.ceil(-now); $("count").textContent = now < 0 && cd <= 3 ? cd : now < 0.6 && M.mode !== "free" && now >= 0 ? "GO!" : "";
			if (now < 0 && cd <= 3 && cd !== M.beep) { M.beep = cd; snd.tone(0.12, "square", 520, 520, 0.05); } if (now >= 0 && M.beep !== 0 && M.mode !== "free") { M.beep = 0; snd.tone(0.4, "square", 900, 900, 0.05); }
			var left = Math.ceil(end - now); if (M.mode !== "free" && left <= 5 && left > 0 && M.tick !== left) { M.tick = left; snd.tone(0.07, "square", 700, 700, 0.04); } if (now >= end && !M.buzz && M.mode !== "free") { M.buzz = true; snd.tone(0.9, "sawtooth", 220, 210, 0.09); }
		} else $("count").textContent = "";
		M.P.forEach(function (P, i) {
			var t = now - P.delay, tc = t * 100;
			if (M.ph === "play") {
				if (P.kind === "cpu" && now >= 0) { if (!P.next) P.next = B.cpu(c, P.lv, P.shots, Math.max(0, Math.round(tc))); while (P.next.t <= tc && P.next.t < c.dur) { add(P, P.next); P.next = B.cpu(c, P.lv, P.shots, Math.round(P.next.t)); } }
				if (P.fed) while (P.shots.length < P.fed.length && P.fed[P.shots.length].t <= tc) add(P, P.fed[P.shots.length]);
				if (P.kind === "me") { var d = (dirOf(i)) * dt * 130; if (d) P.aim = clamp(P.aim + d, -110, 110); }
			}
			/* what has happened by now */
			var res = P.sims.map(function (r, k) { return t * 100 - P.shots[k].t >= r.done * 100 ? r : null; }), sc = B.score(M.v, P.shots, res);
			for (var k = Math.max(0, P.sims.length - 8); k < P.sims.length; k++) {
				var r = P.sims[k], u = t - P.shots[k].t / 100, vol = P.kind === "me" ? 1 : 0.35; r.hits.forEach(function (h, j) { if (h[0] <= u && !(P.seen[k] >> (j + 1) & 1) && j < 25) { P.seen[k] |= 2 << j; if (u - h[0] < 0.2) hitSound(h, vol); } });
				if (res[k] && !(P.seen[k] & 1)) { P.seen[k] |= 1; if (u - r.done < 0.4) decided(i, P, r, sc.ev[k], sc, vol); }
			}
			P.sc = sc; if (res.indexOf(null) >= 0) all = false; if (P.delay && now < end + P.delay + 0.3) all = false; if (P.fed && P.kind === "ghost" && P.shots.length < P.fed.length) all = false;
			v3.play(i, { c: c, t: Math.max(0, t), shots: P.shots, sims: P.sims, fire: sc.streak >= 3, live: t * 100 < c.dur && B.ballsLeft(P.shots, t * 100) > 0, pull: P.hold ? meter(P) : 0, aim: P.kind === "me" && M.ph === "play" && (P.hold || heldKeys["aim" + i] || S.btns) ? P.aim : null }, dt);
			var stt = S.stats, rec = M.mode === "arcade" ? (stt.arcade || { best: 0 }).best : (stt.battle || { best: 0 }).best; v3.screen(i, { round: M.mode === "arcade" ? M.round : M.mode === "free" ? "–" : i + 1, rec: rec, time: M.mode === "free" ? "–" : Math.max(0, Math.ceil(end - Math.max(0, t))), score: sc.pts, hot: end - t <= 10 });
			var mt = $("mt" + (M.P.length === 2 && i ? 1 : 0)); if (P.kind === "me") { var slot = M.mode === "local" ? mt : $("mt0"); slot.hidden = !P.hold; if (P.hold) slot.lastChild.style.bottom = meter(P) * 100 + "%"; }
		});
		hud(now, end);
		if (M.ph === "play" && M.mode !== "free" && now >= end && all) finish();
	}
	function dirOf(i) { var l = M.mode === "local"; return (heldKeys[l ? (i ? "ArrowRight" : "d") : "ArrowRight"] || (!l && heldKeys.d) || heldKeys.tr ? 1 : 0) - (heldKeys[l ? (i ? "ArrowLeft" : "a") : "ArrowLeft"] || (!l && heldKeys.a) || heldKeys.tl ? 1 : 0); }
	function hitSound(h, vol) { var f = clamp(h[2] / 4, 0.15, 1) * vol; if (h[1] === "rim") { snd.tone(0.25, "triangle", 620, 560, 0.12 * f); snd.tone(0.16, "square", 1240, 1100, 0.02 * f); } else if (h[1] === "board") { snd.tone(0.12, "sine", 190, 120, 0.25 * f); snd.noise(0.06, "lowpass", 900, 400, 0.7, 0.1 * f); } else { snd.tone(0.1, "sine", 120, 70, 0.22 * f); } }
	function decided(i, P, r, pts, sc, vol) {
		if (r.in) { v3.swish(i); snd.noise(0.28, "highpass", 2400, 4200, 0.6, 0.12 * vol); if (P.kind === "me") { snd.tone(0.09, "sine", 660, 660, 0.07); snd.tone(0.16, "sine", 990, 990, 0.07, 0.08); } pop(i, "+" + pts + (sc.streak === 3 ? " On fire!" : r.swish ? " Swish!" : r.board ? " Bank!" : ""), pts >= 3 ? " is-3" : ""); }
		else if (P.kind === "me" && M.mode !== "local") { var q = P.shots[P.sims.indexOf(r)], w = B.perfect(M.c, q.t), dp = q.p - w.p, ds = q.s - w.s; pop(i, Math.abs(ds) > Math.abs(dp) * 0.8 + 6 ? (ds > 0 ? "too far right" : "too far left") : dp < 0 ? "too short" : "too long", " is-no"); }
	}
	function pop(i, text, cls) { var m = v3.list[i]; if (!m) return; var p = v3.st.toScreen(m.x + m.hoop.position.x, B.RIM.y + 0.52, -B.RIM.z); var e = document.createElement("span"); e.className = "bk-pop" + cls; e.textContent = text; e.style.left = clamp(p.x, 60, v3.st.w - 60) + "px"; e.style.top = p.y + "px"; $("pops").appendChild(e); setTimeout(function () { e.remove(); }, 1100); while ($("pops").children.length > 8) $("pops").firstChild.remove(); }
	var hudKey = "";
	function hud(now, end) {
		var c = M.c, left = Math.max(0, end - Math.max(0, now)), lead = M.P.length === 2 && M.P[0].sc.pts !== M.P[1].sc.pts ? (M.P[0].sc.pts > M.P[1].sc.pts ? 0 : 1) : -1;
		function box(P, i) { var n = Math.max(0, B.ballsLeft(P.shots, (now - P.delay) * 100)), bl = ""; for (var k = 0; k < B.BALLS; k++) bl += k < n ? "●" : "○"; return '<div class="' + (lead === i ? "is-lead" : "") + '"><span>' + esc(P.name) + "</span><b>" + P.sc.pts + '</b><span class="bk-balls">' + (P.sc.streak >= 3 ? "🔥 " + P.sc.streak : bl) + "</span></div>"; }
		var mid = M.mode === "free" ? "<div><span>Practice</span><b>" + (M.P[0].sc.made || 0) + "/" + (M.P[0].sc.n || 0) + "</b><span>made</span></div>" : '<div class="bk-clock' + (left <= 10 ? " is-hot" : "") + '"><span>' + (M.mode === "arcade" ? "Round " + M.round : "Time") + "</span><b>" + Math.ceil(left) + "</b><span>" + (left <= 10 ? "3 points!" : M.mode === "arcade" ? "goal " + c.goal : "seconds") + "</span></div>";
		var h = box(M.P[0], 0) + mid + (M.P[1] ? box(M.P[1], 1) : ""); if (h !== hudKey) { hudKey = h; $("hud").innerHTML = h; }
	}

	/* ---------- the end ---------- */
	function finish() {
		M.ph = "over"; M.P.forEach(function (P) { P.hold = 0; }); if (M.mode === "net") { netDone(); return; }
		var me = M.P[0], a = me.sc, s, rec = false;
		if (M.mode !== "local") count(a);
		if (M.mode === "arcade") {
			M.total += a.pts; s = st("arcade"); var won = a.pts >= M.c.goal, last = M.round === 5; if (M.total > s.best) { s.best = M.total; rec = true; } if (won ? last : true) { s.n++; } if ((s.round || 0) < (won ? M.round : M.round - 1)) s.round = won ? M.round : M.round - 1; K.save(); if (won) snd.cheer(0.8);
			var tot = M.total, rd = M.round, again = { t: "Start over ↺", fn: function () { newMatch(); begin(); } };
			K.banner('<span class="sp-bigt">' + (won ? (last ? "All five rounds! 🏆" : "Round " + rd + " done") : "Round " + rd + " is over") + "</span><br>" + a.pts + " points, " + a.made + " of " + a.n + " made, best streak " + a.best + "<br>Total <b>" + tot + "</b>" + (rec ? " · a new record!" : "") + (won ? "" : "<small>You needed " + M.c.goal + ".</small>"), won && !last ? [{ t: "Round " + (rd + 1), fn: function () { newMatch({ mode: "arcade", round: rd + 1, total: tot }); begin(); } }, share(tot, "Five rounds, round " + rd, a)] : [again, share(tot, last && won ? "All five rounds" : "Reached round " + rd, a)]);
		} else if (M.mode === "local") { var b = M.P[1].sc; snd.cheer(0.8); K.banner('<span class="sp-bigt">' + (a.pts === b.pts ? "A draw!" : "Player " + (a.pts > b.pts ? 1 : 2) + " wins!") + "</span><br>" + a.pts + " : " + b.pts, [{ t: "Again ↺", fn: function () { newMatch(); begin(); } }]); }
		else {
			var o = M.P[1].sc, w = a.pts > o.pts ? 0 : a.pts < o.pts ? 1 : 2; rec = battle(a, M.mode === "cpu" ? S.lv : "hive", w); if (!w) snd.cheer(1); var gh = M.ghost;
			K.banner('<span class="sp-bigt">' + (w === 2 ? "A draw!" : w ? esc(M.P[1].name) + " wins." : "You win!") + "</span><br>" + a.pts + " : " + o.pts + "<br>" + a.made + " of " + a.n + " made, best streak " + a.best + (rec ? "<br><b>Your best run!</b>" : ""), [{ t: "Again ↺", fn: function () { newMatch(gh ? { mode: "ghost", ghost: gh } : {}); begin(); } }, hiveBtn(), share(a.pts, w === 2 ? "Draw against " + M.P[1].name : (w ? "Lost to " : "Beat ") + M.P[1].name, a)]);
		}
		render();
	}
	function count(a) { var t = st("all"); t.made += a.made; t.thrown += a.n; t.streak = Math.max(t.streak, a.best); }
	function battle(a, who, w) { var s = st("battle"), rec = a.pts > s.best; s.n++; s.pts += a.pts; if (rec) s.best = a.pts; s.last = s.last.concat(a.pts).slice(-20); var q = s.w[who] || (s.w[who] = [0, 0, 0]); q[w]++; K.save(); return rec && s.n > 1; }
	function share(pts, sub, a) { return { t: window.MESScoreShare ? window.MESScoreShare.label() : "Copy my score", fn: function () { var text = "🏀 " + pts + " points in MES Basketball, " + a.made + " of " + a.n + " shots made!"; if (!window.MESScoreShare) return K.copy(text + " https://mes.fm/basketball", "Copied."); window.MESScoreShare.open({ game: "basketball", name: "MES Basketball", accent: "#b8480b", icon: "/basketball/img/logo.png", tag: "basketball", url: "https://mes.fm/basketball", title: String(pts), sub: sub, stats: [["Made", a.made + "/" + a.n], ["Swishes", a.swish], ["Best streak", a.best]], text: text }); } }; }

	/* ---------- Hive runs ---------- */
	function hiveBtn() { return { t: "⬢ Save my run on Hive", fn: saveRun }; }
	function saveRun() {
		var i = M.me < 0 ? 0 : M.me, P = M.P[i], me = HA.user(), m = M; if (m.saved) return K.toast("This run is saved already.");
		if (!me) { K.show("online"); K.toast("Log in with Hive here, then go back to Play and press Save again."); return; }
		var o = { a: "run", g: H.newGid(), v: "B", r: B.enc(P.shots), p: P.sc.pts }; if (!P.shots.length) return K.toast("There is no throw in this run."); if (m.ghost && m.ghost.acct !== me) { o.h = m.ghost.acct; o.c = m.ghost.g; } else if (chal && chal !== me) o.to = chal;
		if (!H.clean(o) || !H.check(o)) return K.toast("This run can't be saved.");
		HA.send(o, "Save a basketball run: " + o.p + " points").then(function (trx) {
			m.saved = true; var link = location.origin + location.pathname + "?run=" + me + "/" + o.g; if (o.to) chal = "";
			K.toast((o.to ? "Challenge sent to @" + esc(o.to) + ". " : "Saved on Hive. ") + '<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">On the blockchain</a> · <a href="' + esc(link) + '">Link to race against it</a>', true); reg(me, o.g, 0);
		}, function (e) { K.toast((e && e.message) || "That did not work."); });
	}
	function reg(acct, g, n) { N.api("POST", { act: "hrun", acct: acct, g: g }).then(function (r) { if (r && r.error && /not on the chain|No Hive node/i.test(r.error) && n < 7) setTimeout(function () { reg(acct, g, n + 1); }, 3500); else loadHive(); }); }
	function race(acct, g) {
		N.api("GET", null, "?hc=" + acct + "/" + g).then(function (r) { if (r.run) return r.run; return HA.ops(acct).then(function (l) { return l.filter(function (o) { return o.g === g; })[0]; }); }).then(function (o) {
			if (!o || !H.check({ v: "B", r: o.r, p: o.p })) return K.toast("That run wasn't found."); if (on.id) return K.toast("Leave the online game first."); K.show("play"); newMatch({ mode: "ghost", ghost: { acct: acct, g: g, r: o.r, p: o.p } });
		}, function () { K.toast("No Hive node answered: try again."); });
	}
	function loadHive() {
		N.api("GET", null, "?htop=1").then(function (r) {
			var me = HA.user(), l = r.recent || [], t = r.top || []; if (r.error) { $("hrecent").innerHTML = '<p class="bk-dim">' + esc(r.error) + "</p>"; $("htop").innerHTML = ""; return; }
			l.sort(function (a, b) { return (b.to === me && !!me) - (a.to === me && !!me); });
			$("hrecent").innerHTML = l.length ? '<ul class="bk-lob">' + l.slice(0, 12).map(function (o) { return "<li><span><b>" + o.p + "</b> points by @" + esc(o.acct) + " <small>· " + o.m + " of " + o.n + " made · " + K.ago(o.age) + (o.to ? (o.to === me ? " · <b>for you</b>" : " · for @" + esc(o.to)) : o.h ? " · answer to @" + esc(o.h) : "") + '</small></span><button type="button" class="tu-btn" data-run="' + esc(o.acct + "/" + o.g) + '">Race</button></li>'; }).join("") + "</ul>" : '<p class="bk-dim">No runs yet. Save the first one!</p>';
			$("htop").innerHTML = t.length ? '<ul class="bk-lob">' + t.slice(0, 10).map(function (o, i) { return "<li><span>" + (i + 1) + ". @" + esc(o.acct) + "</span><b>" + o.p + "</b></li>"; }).join("") + "</ul>" : '<p class="bk-dim">Nothing yet.</p>';
		});
	}
	$("hrecent").addEventListener("click", function (e) { var b = e.target.closest("[data-run]"); if (b) { var p = b.getAttribute("data-run").split("/"); race(p[0], p[1]); } });
	$("hrefresh").addEventListener("click", loadHive);
	function hiveCard() {
		var me = HA.user(), box = $("hlogin"); $("hmake").hidden = !me;
		box.innerHTML = me ? "<p>Signed in as <b>@" + esc(me) + '</b> <button type="button" class="sp-vb" data-h="out">Log out</button></p>' : '<div class="sp-row"><input class="tu-input" id="bk-huser" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div><p class="tu-note">' + (N.MOCK ? "Test mode: any username works here, nothing is signed." : "Your keys never leave Keychain.") + " You can race without logging in; it is only needed to save.</p>";
	}
	$("hlogin").addEventListener("click", function (e) { var b = e.target.closest("[data-h]"); if (!b) return; if (b.getAttribute("data-h") === "out") return HA.logout(); HA.login($("huser").value).then(function () { K.toast("Logged in."); }, function (er) { var m = (er && er.message) || "Could not log in."; if (/keychain|signer/i.test(m) && HA.help()) { var d = document.createElement("div"); d.innerHTML = HA.help(); $("hlogin").appendChild(d); } else K.toast(m); }); });
	HA.onChange(function () { hiveCard(); loadHive(); });
	$("hplay").addEventListener("click", function () { var to = $("hto").value.trim().replace(/^@/, "").toLowerCase(); if (to && (!H.ACCT_RE.test(to) || to === HA.user())) return K.toast("That isn't a Hive user you can challenge."); if (on.id) return K.toast("Leave the online game first."); chal = to; K.show("play"); newMatch({ mode: "cpu" }); K.toast(to ? "Play your run, then press Save on Hive to challenge @" + to + "." : "Play your run, then press Save on Hive."); });

	/* ---------- live against a person ---------- */
	function myName() { return ($("name").value || "").trim().slice(0, 24) || "Guest"; }
	$("name").value = S.name; $("name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 24); K.save(); }); K.chk("opub", "opub");
	/* the seat is kept for this tab only: a reload finds the game again, a second tab can be the other player */
	function keepSeat(v) { try { if (v) sessionStorage.setItem("mes-basketball:seat", JSON.stringify(v)); else if (v === null) sessionStorage.removeItem("mes-basketball:seat"); else return JSON.parse(sessionStorage.getItem("mes-basketball:seat") || "null"); } catch (e) { return null; } }
	function sync(r) { if (r.now) on.off = r.now - Date.now(); }
	function enter(r) { on.id = r.g.id; on.key = r.key; on.seat = r.seat; on.g = r.g; sync(r); keepSeat({ id: on.id, key: on.key, seat: on.seat }); K.show("play"); newMatch({ mode: "net", g: r.g }); netLoop(300); }
	$("ocreate").addEventListener("click", function () { if (on.id) return K.toast("Leave the game you are in first."); N.api("POST", { act: "new", name: myName(), pub: S.opub }).then(function (r) { if (r.error) return K.toast(r.error); enter(r); }); });
	function join(id) { if (on.id) return K.toast("Leave the game you are in first."); N.api("POST", { act: "join", id: id, name: myName() }).then(function (r) { if (r.error) { K.show("online"); return K.toast(r.error); } enter(r); }); }
	function copyLink() { K.copy(location.origin + location.pathname + "?g=" + on.id, "The link is copied: send it to a friend."); }
	function netLoop(ms) { clearTimeout(onTimer); onTimer = setTimeout(netTick, ms); }
	function netTick() {
		if (!on.id || !M || M.mode !== "net") return; var g = on.g, id = on.id, now = T(), end = M.c.dur / 100, P = M.P[on.seat], run = M.ph === "play" && g.start && g.status === "play";
		var q = run && now > 0 ? N.api("POST", { act: "shots", id: id, key: on.key, round: g.round, r: B.enc(P.shots), end: now > end }) : g.status === "wait" && on.seat === 0 ? N.api("POST", { act: "here", id: id, key: on.key }) : N.api("GET", null, "?id=" + id);
		q.then(function (r) { if (on.id !== id) return; if (r.g) { sync(r); netGot(r.g); } else if (/not found/i.test(r.error || "")) { K.toast(r.error); return netReset(); } netLoop(run ? 900 : on.g.status === "wait" ? 2500 : document.hidden ? 6000 : 2000); });
	}
	function netGot(g) {
		var old = on.g; on.g = g;
		if (g.start !== old.start || g.round !== old.round) { if (old.status === "wait") K.toast((g.names[1] || "A player") + " joined. Get ready!"); newMatch({ mode: "net", g: g }); if (v3) v3.st.kick(); return; }
		var o = M.P[1 - on.seat], l = B.dec(g.runs[1 - on.seat]); if (l && l.length > o.fed.length) o.fed = l;
		if (g.status === "over" && g.why === "left" && M.ph !== "over") { M.ph = "over"; netDone(); } else if (M.wait && g.status === "over") netDone(); render();
	}
	function netDone() {
		var g = on.g; if (!g) return; if (g.status !== "over") { M.wait = true; K.banner("Counting…"); return; } if (M.done) return; M.done = true; M.wait = false;
		var i = on.seat, w = g.win < 0 ? 2 : g.win === i ? 0 : 1, a = M.P[i].sc; if (g.why === "score") { count(a); battle(a, "online", w); } if (!w) snd.cheer(1);
		K.banner('<span class="sp-bigt">' + (w === 2 ? "A draw!" : w ? esc(g.names[1 - i]) + " wins." : "You win!") + "</span><br>" + (g.why === "left" ? "The other player left." : g.pts[i] + " : " + g.pts[1 - i]), [{ t: "Rematch ↺", fn: function () { N.api("POST", { act: "rematch", id: on.id, key: on.key, round: on.g.round }).then(function (r) { if (r.error) K.toast(r.error); if (r.g) { sync(r); netGot(r.g); netLoop(500); } }); } }, hiveBtn(), { t: "Leave", fn: netLeave }]); render();
	}
	function netReset() { clearTimeout(onTimer); on = { id: null }; keepSeat(null); newMatch(); }
	function netLeave() { if (!on.id) return netReset(); if (M.ph === "play" && on.g.status === "play" && !confirm("Leave this game? You will lose it.")) return; N.api("POST", { act: on.g.status === "wait" ? "cancel" : "leave", id: on.id, key: on.key }); netReset(); }
	function lobby() { N.api("GET", null, "?lobby=1").then(function (r) { var l = (r.open || []).filter(function (o) { return o.id !== on.id; }); $("lobby").innerHTML = r.error ? '<p class="bk-dim">' + esc(r.error) + "</p>" : l.length ? '<ul class="bk-lob">' + l.map(function (o) { return "<li><span>" + esc(o.name) + " <small>· " + K.ago(o.age) + '</small></span><button type="button" class="tu-btn tu-btn--primary" data-join="' + esc(o.id) + '">Join</button></li>'; }).join("") + "</ul>" : '<p class="bk-dim">Nobody is waiting right now. Make a game above and send the link to a friend.</p>'; }); }
	$("lobby").addEventListener("click", function (e) { var b = e.target.closest("[data-join]"); if (b) join(b.getAttribute("data-join")); }); $("orefresh").addEventListener("click", lobby);
	$("obar").addEventListener("click", function (e) { var a = e.target.getAttribute("data-o"); if (a === "copy") copyLink(); else if (a === "leave") netLeave(); else if (a === "quit") { chal = ""; newMatch(); } });

	/* ---------- the page around it ---------- */
	function render() {
		if (!M) return; var c = M.c, net = M.mode === "net", s;
		$("setup").hidden = net || M.mode === "ghost"; $("lvw").hidden = S.mode !== "cpu"; $("movew").hidden = S.mode !== "free"; $("stage").classList.toggle("is-two", M.mode === "local");
		$("obar").hidden = !net && M.mode !== "ghost" && !chal; $("obar").innerHTML = net ? "<span>Online: " + esc(on.g.names.map(function (x) { return x || "…"; }).join(" against ")) + '</span><span class="sp-vbtns">' + (on.g.status === "wait" ? '<button type="button" class="sp-vb" data-o="copy">🔗 Copy the link</button>' : "") + '<button type="button" class="sp-vb" data-o="leave">Leave</button></span>' : "<span>" + (M.mode === "ghost" ? "Race against a run of @" + esc(M.ghost.acct) : "Challenge for @" + esc(chal)) + '</span><button type="button" class="sp-vb" data-o="quit">Leave</button>';
		if (M.mode === "arcade") s = c.name + " of 5: " + c.goal + " points to go on" + (M.total ? " · total so far " + M.total : ""); else if (M.mode === "free") s = "Practice: no clock, throw as often as you like"; else if (M.mode === "local") s = "Two players, 45 seconds"; else if (net) s = on.g.status === "wait" ? "Waiting for a player" : "Live race, 45 seconds"; else s = "You against " + M.P[1].name + ", 45 seconds";
		$("status").textContent = s; $("new").hidden = net; var b = S.btns && M.ph === "play" && M.mode !== "local"; $("go").hidden = !b; $("aimb").hidden = !b; $("camreset").hidden = !(v3 && v3.st.moved());
	}
	["mode", "lv"].forEach(function (k) { K.seg(k, k, function () { chal = ""; newMatch(); }); }); K.sel("help", "help"); K.chk("move", "move", function () { newMatch(); }); K.chk("btns", "btns", render);
	K.sel("cam", "cam", function () { if (v3) { v3.st.resetView(); v3.camera(S.cam, M.me); } }); K.sel("room", "room", function (r) { if (v3) v3.setRoom(r); }); $("new").addEventListener("click", function () { newMatch(); }); $("camreset").addEventListener("click", function () { v3.st.resetView(); render(); }); K.soundButton("snd"); K.zoom(function () { return v3 && v3.st; });
	/* swipes: every finger on its own, so two people can throw at the same time */
	var sw = {};
	function half(e) { if (M.mode !== "local") return M.me; var r = $("3d").getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? 0 : 1; }
	$("3d").addEventListener("pointerdown", function (e) { if (e.button || e.shiftKey || !M || M.ph !== "play") return; sw[e.pointerId] = { i: half(e), p: [[e.clientX, e.clientY, performance.now()]] }; });
	window.addEventListener("pointermove", function (e) { var s = sw[e.pointerId]; if (s) { s.p.push([e.clientX, e.clientY, performance.now()]); if (s.p.length > 60) s.p.shift(); } });
	window.addEventListener("pointercancel", function (e) { delete sw[e.pointerId]; });
	window.addEventListener("pointerup", function (e) {
		var s = sw[e.pointerId]; delete sw[e.pointerId]; if (!s || !M || M.ph !== "play") return; var z = [e.clientX, e.clientY, performance.now()], a = s.p.filter(function (q) { return q[2] >= z[2] - 320; })[0] || s.p[0], dy = a[1] - z[1], h = Math.min(560, $("3d").clientHeight) || 400;
		if (dy < h * 0.07) { if (Math.abs(z[0] - a[0]) < 12 && M.mode !== "local" && !M.told) { M.told = true; K.toast("Swipe up to throw."); } return; } var w = B.swipe(dy / h, Math.max(40, z[2] - a[2]), (z[0] - a[0]) / dy, 0); toss(s.i, w.p, w.s);
	});
	/* keys */
	function skey(k) { return M.mode === "local" ? (k === "w" ? 0 : k === "ArrowUp" ? 1 : -1) : k === " " || k === "w" || k === "ArrowUp" ? M.me : -1; }
	K.keys(function (e, k) {
		if (!M) return; if (k === "Enter" || k === " ") { if (e.target.closest && e.target.closest("button, a, summary")) { if (!(k === " " && M.ph === "play" && $("stage").contains(e.target))) return; } if (M.ph === "ready") { e.preventDefault(); begin(); return; } }
		if (M.ph === "play" && skey(k) >= 0) { e.preventDefault(); if (!e.repeat) holdOn(skey(k)); return; }
		if (/^(ArrowLeft|ArrowRight|a|d)$/.test(k)) { if (e.target.type === "range") return; if (M.ph === "play") e.preventDefault(); heldKeys[k] = true; if (M.mode === "local") heldKeys["aim" + (k === "a" || k === "d" ? 0 : 1)] = true; else heldKeys["aim" + M.me] = true; return; }
		if (k === "n" && M.mode !== "net") newMatch(); else if (k === "m") $("snd").click(); else if (k === "0" && v3) { v3.st.resetView(); render(); } else if (k === "c") { var o = $("cam").options, i = ($("cam").selectedIndex + 1) % o.length; $("cam").value = o[i].value; $("cam").dispatchEvent(new Event("change")); }
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key; delete heldKeys[k]; if (M && skey(k) >= 0) holdOff(skey(k)); });
	window.addEventListener("blur", function () { heldKeys = {}; if (M) M.P.forEach(function (P) { P.hold = 0; }); });
	$("go").addEventListener("pointerdown", function (e) { e.preventDefault(); try { this.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } holdOn(M.me); }); ["pointerup", "pointercancel"].forEach(function (n) { $("go").addEventListener(n, function () { holdOff(M.me); }); }); $("go").addEventListener("click", function (e) { if (e.detail === 0) toss(M.me, B.perfect(M.c, 0).p + 2 + (Math.random() - 0.5) * 40, M.P[M.me].aim); });
	[].forEach.call($("aimb").children, function (b) { var k = b.getAttribute("data-d") > 0 ? "tr" : "tl"; b.addEventListener("pointerdown", function (e) { e.preventDefault(); heldKeys[k] = true; }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { delete heldKeys[k]; }); }); b.addEventListener("click", function (e) { if (e.detail === 0 && M) M.P[M.me].aim = clamp(M.P[M.me].aim + b.getAttribute("data-d") * 10, -110, 110); }); });

	K.tabs(function (t) { clearInterval(lobTimer); if (t === "online") { lobby(); hiveCard(); loadHive(); lobTimer = setInterval(function () { if (!document.hidden) lobby(); }, 6000); } if (t === "stats") stats(); if (t === "play" && v3) { v3.st.size(); v3.st.kick(); } });
	$("rtab").innerHTML = '<table class="sp-tbl"><tr><th></th><th>Time</th><th>Points to go on</th><th>Hoop</th></tr>' + ["A1", "A2", "A3", "A4", "A5"].map(function (k) { var c = B.ROUNDS[k]; return "<tr><th>" + c.name + "</th><td>" + c.dur / 100 + " s</td><td>" + c.goal + "</td><td>" + (c.amp ? "moves " + Math.round(c.amp * 200) + " cm in " + c.per + " s" : "stands still") + "</td></tr>"; }).join("") + "</table>";
	function stats() {
		var a = S.stats.arcade, b = S.stats.battle, t = S.stats.all, box = function (v, l) { return '<div class="tu-stat"><b>' + v + "</b><span>" + l + "</span></div>"; }, h = "";
		if (t) h += '<div class="bk-stats">' + box(t.made, "baskets") + box(t.thrown ? Math.round(t.made / t.thrown * 100) + "%" : "–", "of all throws") + box(t.streak, "longest streak") + "</div>"; if (a) h += "<h3>Five rounds</h3><div class=\"bk-stats\">" + box(a.n, "games") + box(a.best, "most points") + box((a.round || 0) + " of 5", "rounds passed") + "</div>";
		if (b) { h += "<h3>45-second races</h3><div class=\"bk-stats\">" + box(b.n, "races") + box(b.best, "best run") + box(b.n ? Math.round(b.pts / b.n) : "–", "average") + "</div>"; var mx = Math.max.apply(null, b.last.concat(20)); if (b.last.length > 1) h += '<svg class="bk-hist" viewBox="0 0 300 70" role="img" aria-label="Last runs: ' + b.last.join(", ") + '">' + b.last.map(function (v, i) { var hh = v / mx * 62; return '<rect x="' + (i * 15 + 1) + '" y="' + (68 - hh).toFixed(1) + '" width="13" height="' + hh.toFixed(1) + '" rx="1.5"><title>' + v + "</title></rect>"; }).join("") + "</svg>"; h += "<p>" + Object.keys(b.w).map(function (k) { var w = b.w[k]; return (k === "online" ? "Online" : k === "hive" ? "Hive runs" : "Computer, " + B.LEVELS[k].name.toLowerCase()) + ": " + w[0] + " won, " + w[1] + " lost" + (w[2] ? ", " + w[2] + " drawn" : ""); }).join("<br>") + "</p>"; }
		$("statsb").innerHTML = (h || "<p>No games finished yet.</p>") + '<p style="margin-top:0.8em"><button type="button" class="tu-btn" id="bk-sreset">Reset statistics</button></p>'; $("sreset").addEventListener("click", function () { if (confirm("Reset all basketball statistics?")) { S.stats = {}; K.save(); stats(); } });
	}
	K.hiveBackup($("hive"), "basketball", "records and settings", function () { return { stats: S.stats, help: S.help, room: S.room }; }, function (d) { if (d && d.stats && confirm("Replace the statistics on this device with the ones from Hive?")) { S.stats = d.stats; K.save(); stats(); } });

	/* ---------- start ---------- */
	K.panel(function () { if (v3) { v3.st.size(); v3.camera(S.cam, M.me); v3.st.kick(); } render(); });
	window.addEventListener("resize", function () { if (v3 && M) { v3.st.size(); v3.camera(S.cam, M.me); } });
	var qs = new URLSearchParams(location.search), tab = qs.get("tab"), run = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9]{8})$/.exec(qs.get("run") || ""), go = keepSeat();
	newMatch();
	window.BK3D.create($("3d"), { room: S.room, canOrbit: function () { return !M || M.ph !== "play"; }, canPinch: function () { return !M || M.ph !== "play"; }, onFrame: frame, onFree: render }).then(function (v) { v3 = v; $("load").hidden = true; v3.setMachines(M.P.length); v3.camera(S.cam, M.me, true); v3.st.kick(); render(); }, function (e) { $("load").innerHTML = "The 3D machines could not load (" + esc((e && e.message) || "no connection") + ")."; });
	if (/^(online|how|stats)$/.test(tab || "")) K.show(tab); if (/^[a-z0-9]{8}$/.test(qs.get("g") || "") && !(go && go.id === qs.get("g"))) join(qs.get("g")); else if (run) race(run[1], run[2]);
	else if (go && go.id) N.api("GET", null, "?id=" + go.id).then(function (r) { if (r.g && r.g.status !== "over") enter({ g: r.g, now: r.now, key: go.key, seat: go.seat }); else keepSeat(null); });
	window.MESBasketballDebug = { B: B, S: S, m: function () { return M; }, on: function () { return on; }, begin: begin, toss: toss, now: T, start: function (o) { newMatch(o); begin(); }, view: function () { return v3; }, jump: function (s) { M.t0 -= s * 1000; }, saveRun: saveRun, join: join };
})();
