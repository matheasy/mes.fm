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
