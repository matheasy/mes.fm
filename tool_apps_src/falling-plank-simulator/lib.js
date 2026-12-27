/* MESPlank: the falling plank (hinged at one end, on the floor) beside a dropped ball. Pure functions, node tests = tool_apps_src/falling-plank-simulator-tests.js
 * Plank: length l, mass M, uniform; extra small mass m at distance s from the hinge; angle th above the floor (radians inside, degrees outside); no friction, no air.
 *   I = M l^2/3 + m s^2      C = M l/2 + m s      alpha = g cos(th) C/I      end point: a = l alpha, downward part = k g cos^2(th) with k = l C/I (3/2 for a bare plank)
 *   energy: w^2 = 2 g (C/I)(sin th0 - sin th) */
(function (root) {
	"use strict";
	var D = Math.PI / 180;
	function body(p) { var I = p.M * p.l * p.l / 3 + p.m * p.s * p.s, C = p.M * p.l / 2 + p.m * p.s; return { I: I, C: C, k: p.l * C / I, keep: I / C, cm: C / (p.M + p.m) }; }
	/* everything at one angle: alpha, end acceleration (along its path), its downward part, the distance from the hinge where the downward acceleration is exactly g.
	 * downAll adds the part from moving in a circle (w^2 r points at the hinge, so partly down); at rest it equals down */
	function now(p, th, w) {
		var b = body(p), c = Math.cos(th), s = Math.sin(th), al = p.g * c * b.C / b.I, q; w = w || 0; q = al * c + w * w * s;
		return { alpha: al, a: p.l * al, down: p.l * al * c, downAll: p.l * q, rg: q > 0 ? p.g / q : Infinity, torque: p.g * c * b.C, hx: b.C * (al * s - w * w * c), hy: (p.M + p.m) * p.g - b.C * (al * c + w * w * s) };
	}
	function critical(k) { return k <= 1 ? 0 : Math.acos(Math.sqrt(1 / k)) / D; }
	/* time to reach the floor from rest. th = th0 - u^2 takes away the endless 1/0 at the start; Simpson */
	function J(th0) { var U = Math.sqrt(th0), n = 400, h = U / n, sum = 0; for (var i = 0; i <= n; i++) { var u = i * h, q = u < 1e-7 ? 2 / Math.sqrt(Math.cos(th0)) : 2 * u / Math.sqrt(2 * Math.cos(th0 - u * u / 2) * Math.sin(u * u / 2)); sum += q * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); } return sum * h / 3; }
	function plankTime(p) { return Math.sqrt(p.l / (2 * p.g * body(p).k)) * J(p.a * D); }
	function ballTime(p) { return Math.sqrt(2 * p.l * Math.sin(p.a * D) / p.g); }
	/* release angle where both reach the floor together (depends only on k) */
	function tie(k) { if (k <= 1) return 0; var f = function (a) { return J(a * D) / Math.sqrt(2 * k) - Math.sqrt(2 * Math.sin(a * D)); }, a = 1, b = 89.99; if (f(b) < 0) return 90; if (f(a) > 0) return 0; for (var i = 0; i < 50; i++) { var m = (a + b) / 2; if (f(m) > 0) b = m; else a = m; } return (a + b) / 2; }
	/* the whole fall, step by step (RK4) */
	function fall(p, n) {
		n = n || 600; var b = body(p), T = plankTime(p), Tb = ballTime(p), h = T / n, th = p.a * D, w = 0, pts = [{ t: 0, th: th, w: 0 }], f = function (x) { return -p.g * Math.cos(x) * b.C / b.I; };
		for (var i = 1; i <= n; i++) { var k1 = w, l1 = f(th), k2 = w + h * l1 / 2, l2 = f(th + h * k1 / 2), k3 = w + h * l2 / 2, l3 = f(th + h * k2 / 2), k4 = w + h * l3, l4 = f(th + h * k3); th += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; w += h * (l1 + 2 * l2 + 2 * l3 + l4) / 6; pts.push({ t: i * h, th: th, w: w }); }
		function at(t) { if (t >= T) return { th: 0, w: 0, down: true }; var i = Math.min(n - 1, Math.max(0, Math.floor(t / h))), q = t / h - i, A = pts[i], B = pts[i + 1]; return { th: A.th + (B.th - A.th) * q, w: A.w + (B.w - A.w) * q, down: false }; }
		return { p: p, b: b, T: T, Tb: Tb, max: Math.max(T, Tb), h: h, pts: pts, at: at, H: p.l * Math.sin(p.a * D), wEnd: Math.sqrt(2 * p.g * b.C / b.I * Math.sin(p.a * D)) };
	}
	function ballY(f, t) { return Math.max(0, f.H - f.p.g * t * t / 2); }
	/* a coin at distance r lying on the plank: beyond I/C it is left behind at once and falls freely; otherwise it rides. Height of the plank under it is kept as the floor for it. */
	function coin(f, r, t) { var x = r * Math.cos(f.p.a * D), s = f.at(t), ride = r <= f.b.keep; if (ride) return { x: r * Math.cos(s.th), y: r * Math.sin(s.th), on: true, th: s.th }; var y = r * Math.sin(f.p.a * D) - f.p.g * t * t / 2, u = x * Math.tan(s.th); return { x: x, y: Math.max(y, u, 0), on: y <= u + 1e-9, th: s.th }; }
	/* who is in front at time t: > 0 = the plank's end is lower than the ball by this much */
	function gap(f, t) { return ballY(f, t) - f.p.l * Math.sin(f.at(t).th); }
	var API = { D: D, body: body, now: now, critical: critical, J: J, plankTime: plankTime, ballTime: ballTime, tie: tie, fall: fall, ballY: ballY, coin: coin, gap: gap };
	if (typeof module !== "undefined" && module.exports) module.exports = API; root.MESPlank = API;
})(typeof window !== "undefined" ? window : globalThis);
