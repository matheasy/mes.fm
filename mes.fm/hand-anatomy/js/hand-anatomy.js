/* MES How Your Hand Works: maths (pure; node: require('./tool_apps_src/hand-anatomy/lib.js')). Tests: node tool_apps_src/hand-anatomy-tests.js
   Units: lengths mm, angles radians (degrees only in the UI), forces N, torques N*mm.
   1. A finger in side view: wrist, metacarpal, three phalanges. x runs along the finger, y is towards the back of the hand (dorsal), so the palm side is -y.
      Flexion (bending) turns each bone clockwise (towards the palm). Joint 0 = wrist (extension +), 1 = MCP (knuckle), 2 = PIP (middle joint), 3 = DIP (end joint).
   2. The two long flexor tendons (FDP, FDS) are held to the bones by pulleys (A1-A5 annular, C1-C3 cruciate, plus the palm's PA pulley and the carpal
      tunnel at the wrist). With the pulleys intact each tendon keeps a constant lever arm (moment arm) at each joint (Brand's model: shortening = r x angle).
      Cut a pulley and the tendon is unsupported over a longer stretch, so when the joint bends it lifts into a straight line farther from the joint: that is
      bowstringing (see spanOf / chordArm). Tendon shortening = the integral of the lever arm over the bend.
   3. The extensor (EDC with its central slip and terminal tendon) and the intrinsic muscles (lumbricals + interossei) use fixed lever arms from the literature.
   4. Joint angles = the pose where the joint springs, the joint stops and every muscle-tendon spring are in balance (energy minimum, damped Newton).
   5. Trigger finger (a lump on the tendon that catches under A1), statics (tendon forces needed for a fingertip force), fingertip contact pressure, grip norms.
   6. A whole hand in 3D (five fingers + thumb opposition) and joint angles from MediaPipe hand landmarks. */
(function (root) {
	"use strict";
	var D2R = Math.PI / 180, R2D = 180 / Math.PI;
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

	/* ------------------------------------------------------------------ 1. finger geometry (adult index finger) */
	/* Bone lengths after Buryanov & Kotiuk 2010 (index: P1 39.8, P2 22.4, P3 15.8 mm; tip pad added to P3); carpals 10 mm between wrist centre and metacarpal base. */
	var FINGER = { carp: 10, mc: 68, p1: 40, p2: 23, p3: 18, rad: [5.5, 5.2, 4.3, 3.6], /* bone half-thickness for drawing */ lim: [[-70, 70], [-25, 90], [-5, 110], [-10, 80]] };
	var REST = [0, 18, 24, 12]; /* relaxed finger: a gentle curve (degrees), wrist straight */

	/* world pose from angles a = [wrist, MCP, PIP, DIP] (radians, flexion + for 1-3, extension + for the wrist) */
	function pose(a) {
		var F = FINGER, phi = [], J = [];
		phi[0] = a[0]; J[0] = [0, 0];
		var c = Math.cos(phi[0]), s = Math.sin(phi[0]);
		J[1] = [(F.carp + F.mc) * c, (F.carp + F.mc) * s];
		phi[1] = phi[0] - a[1]; J[2] = [J[1][0] + F.p1 * Math.cos(phi[1]), J[1][1] + F.p1 * Math.sin(phi[1])];
		phi[2] = phi[1] - a[2]; J[3] = [J[2][0] + F.p2 * Math.cos(phi[2]), J[2][1] + F.p2 * Math.sin(phi[2])];
		phi[3] = phi[2] - a[3]; J[4] = [J[3][0] + F.p3 * Math.cos(phi[3]), J[3][1] + F.p3 * Math.sin(phi[3])];
		return { J: J, phi: phi };
	}
	/* point on a segment: seg -1 forearm (origin wrist, u<0), 0 metacarpal (origin MCP, u<0), 1 P1 (origin MCP), 2 P2 (origin PIP), 3 P3 (origin DIP); v>0 = back of hand */
	function at(P, seg, u, v) {
		var o, ph;
		if (seg < 0) { o = [0, 0]; ph = 0; } else if (seg === 0) { o = P.J[1]; ph = P.phi[0]; } else { o = P.J[seg]; ph = P.phi[seg]; }
		var c = Math.cos(ph), s = Math.sin(ph);
		return [o[0] + u * c - v * s, o[1] + u * s + v * c];
	}
	/* joint centres: 0 wrist, 1 MCP, 2 PIP, 3 DIP */
	function jointAt(P, k) { return P.J[k]; }

	/* Pulley / anchor list for the flexors, proximal to distal. d = depth of the tendon centre below the bone axis at that spot (FDP, FDS; null = FDS not there).
	   Joint radii (how close a tendon can come to a joint centre when it wraps round it): wrist 13, MCP 9.5 / 11.5, PIP 7.5 / 6.5, DIP 5. */
	var PULLEYS = [
		{ id: "origin", seg: -1, u: -130, fdp: 14, fds: 16, fixed: true },
		{ id: "ret", name: "Flexor retinaculum", seg: -1, u: -6, fdp: 13, fds: 15, fixed: true },
		{ id: "CT", name: "Carpal tunnel", seg: 0, u: -FINGER.mc - 2, fdp: 13, fds: 15, fixed: true },
		{ id: "PA", name: "Palmar aponeurosis pulley", seg: 0, u: -14, fdp: 10.5, fds: 12.5, kind: "PA" },
		{ id: "A1", seg: 0, u: -2.5, fdp: 9.6, fds: 11.6, kind: "A" },
		{ id: "A2a", group: "A2", seg: 1, u: 8, fdp: 7.6, fds: 9.0, kind: "A" },
		{ id: "A2b", group: "A2", seg: 1, u: 22, fdp: 7.5, fds: 6.6, kind: "A" },
		{ id: "C1", seg: 1, u: 31, fdp: 7.5, fds: 6.5, kind: "C" },
		{ id: "A3", seg: 1, u: 38, fdp: 7.5, fds: 6.5, kind: "A" },
		{ id: "C2", seg: 2, u: 3.5, fdp: 6.5, fds: 5.5, kind: "C" },
		{ id: "FDSins", seg: 2, u: 9.5, fdp: null, fds: 4.6, ins: "fds" },
		{ id: "A4a", group: "A4", seg: 2, u: 8.5, fdp: 6.0, fds: null, kind: "A" },
		{ id: "A4b", group: "A4", seg: 2, u: 15, fdp: 5.7, fds: null, kind: "A" },
		{ id: "C3", seg: 2, u: 18.5, fdp: 5.4, fds: null, kind: "C" },
		{ id: "A5", seg: 2, u: 21.5, fdp: 5.0, fds: null, kind: "A" },
		{ id: "FDPins", seg: 3, u: 4, fdp: 3.6, fds: null, ins: "fdp" }
	];
	var PULLEY_IDS = ["A1", "A2", "A3", "A4", "A5", "C1", "C2", "C3", "PA"];
	var JR = { fdp: [13, 9.5, 7.5, 5.0], fds: [15, 11.5, 6.5, 0] };
	
	function pulleyOn(cfg, p) { if (p.fixed || p.ins) return true; var key = p.group || p.id; if (cfg.pulleys && cfg.pulleys[key] === false) return false; if (cfg.failed && cfg.failed[key]) return false; return true; }
	function anchors(name, cfg, P) {
		var out = [];
		for (var i = 0; i < PULLEYS.length; i++) {
			var p = PULLEYS[i], d = p[name]; if (d == null) continue; if (!pulleyOn(cfg, p)) continue;
			out.push({ id: p.group || p.id, raw: p.id, seg: p.seg, pt: at(P, p.seg, p.u, -d), kind: p.kind || "", fixed: !!p.fixed || !!p.ins });
			if (p.ins === name) break;
		}
		return out;
	}
	function hyp(x, y) { return Math.sqrt(x * x + y * y); }
	/* position of a pulley along the finger (mm from the knuckle, MCP = 0): metacarpal -, P1 0..40, P2 40..63, P3 63.. */
	var JS = [-FINGER.mc - FINGER.carp, 0, FINGER.p1, FINGER.p1 + FINGER.p2]; /* wrist, MCP, PIP, DIP */
	function sOf(p) { return p.seg <= 0 ? (p.seg < 0 ? JS[0] + p.u : p.u) : JS[p.seg] + p.u; }
	/* Bowstringing. Around each joint the tendon is held by the pulley on the joint (A1, A3, A5: narrow bands on the joint's palm plate) and by the nearest
	   pulleys on the bones either side. If the tendon is unsupported for a half-span s, bending the joint by t lets it lift into a straight line whose distance
	   from the joint centre is s*sin(t/2) + r0*cos(t/2) (never less than r0, Brand's constant lever arm; never more than the skin allows). A narrow joint pulley
	   cuts the lift to JP_HOLD of that; without it the palm plate and skin still hold JP_CUT. Cruciate pulleys are thin, so they only count while the annular
	   pulley on the same bone is intact. */
	var JP_HOLD = 0.35, JP_CUT = 0.75, SKIN = [99, 24, 15, 11];
	var JPULLEY = { 1: "A1", 2: "A3", 3: "A5" };
	function boneAnnular(cfg, seg) { return seg === 1 ? pulleyOn(cfg, { id: "A2" }) : seg === 2 ? pulleyOn(cfg, { id: "A4" }) : true; }
	function gaps(name, k, cfg) {
		var sj = JS[k], lo = -999, hi = 999;
		for (var i = 0; i < PULLEYS.length; i++) {
			var p = PULLEYS[i]; if (p[name] == null || !pulleyOn(cfg, p)) continue;
			if (p.id === "A1" || p.id === "A3" || p.id === "A5" || p.fixed) continue; /* joint pulleys handled by JP_HOLD; wrist anchors are far */
			if (p.kind === "C" && !boneAnnular(cfg, p.seg)) continue;
			var s = sOf(p); if (s < sj && s > lo) lo = s; if (s > sj && s < hi) hi = s;
			if (p.ins === name) break;
		}
		return [Math.min(60, sj - lo), Math.min(60, hi - sj)];
	}
	function spanOf(name, k, cfg) { var g = gaps(name, k, cfg), id = JPULLEY[k]; return 0.5 * (g[0] + g[1]) * (id && pulleyOn(cfg, { id: id }) ? JP_HOLD : JP_CUT); }
	function chordArm(sp, r0, t, k) { if (t <= 0) return r0; var r = sp * Math.sin(t / 2) + r0 * Math.cos(t / 2); return Math.min(Math.max(r, r0), Math.max(r0, SKIN[k] || 99)); }
	function jointArm(name, k, t, cfg) { var r0 = JR[name][k]; if (!r0) return 0; if (k === 0) return r0; return chordArm(spanOf(name, k, cfg), r0, t, k); }
	/* tendon shortening from joint k bent 0 -> t: integral of the lever arm (Simpson) */
	function jointShort(name, k, t, cfg) {
		var r0 = JR[name][k]; if (!r0) return 0; if (t <= 0 || k === 0) return r0 * t;
		var sp = spanOf(name, k, cfg), n = 12, h = t / n, sum = chordArm(sp, r0, 0, k) + chordArm(sp, r0, t, k);
		for (var i = 1; i < n; i++) sum += (i % 2 ? 4 : 2) * chordArm(sp, r0, i * h, k);
		return sum * h / 3;
	}
	/* tendon path for a flexor: length + polyline (anchors on the bones and the tendon's spot at each joint) + anchors used */
	function flexorPath(name, a, cfg, wantPts) {
		cfg = cfg || {};
		var len = 300 + JR[name][0] * a[0]; /* the wrist: bending it back (extension) stretches the flexors */
		var last = name === "fdp" ? 3 : 2;
		for (var k = 1; k <= last; k++) len -= jointShort(name, k, a[k], cfg);
		if (!wantPts) return { len: len };
		var P = pose(a), items = [];
		for (var i = 0; i < PULLEYS.length; i++) {
			var p = PULLEYS[i], d = p[name]; if (d == null || !pulleyOn(cfg, p)) continue;
			if (p.id === "A1" || p.id === "A3" || p.id === "A5") continue;
			if (p.kind === "C" && !boneAnnular(cfg, p.seg)) continue;
			items.push({ s: sOf(p), pt: at(P, p.seg, p.u, -d), id: p.group || p.id, kind: p.kind || "", fixed: !!p.fixed || !!p.ins });
			if (p.ins === name) break;
		}
		for (k = 0; k <= last; k++) {
			var r = jointArm(name, k, a[k], cfg), J = P.J[k], ph = (k === 0 ? (P.phi[0] + 0) / 1 : (P.phi[k - 1] + P.phi[k]) / 2) - Math.PI / 2;
			if (k === 0) ph = (0 + P.phi[0]) / 2 - Math.PI / 2;
			items.push({ s: JS[k], pt: [J[0] + r * Math.cos(ph), J[1] + r * Math.sin(ph)], joint: k, r: r });
		}
		items.sort(function (x, y) { return x.s - y.s; });
		return { len: len, pts: items.map(function (x) { return x.pt; }), items: items, anchors: items.filter(function (x) { return x.joint == null; }), P: P };
	}

	/* ------------------------------------------------------------------ 3. muscles */
	/* lever arms (mm) of the dorsal / intrinsic tendons at [wrist, MCP, PIP, DIP]; + = the tendon gets shorter when that joint bends (a flexor of it).
	   EDC: wrist 9 (it shortens when the wrist bends back), MCP 8.5, central slip 3.5, terminal 2.5 (An et al. 1983, Brand & Hollister). Intrinsics: flex the MCP 6.5, extend PIP 3 and DIP 2.2. */
	var MUSCLES = {
		fdp: { name: "FDP", long: "Flexor digitorum profundus (deep flexor)", flexor: true, kp: 1.0, ka: 6, slack: 1.5, tone: 2.2 },
		fds: { name: "FDS", long: "Flexor digitorum superficialis (shallow flexor)", flexor: true, kp: 1.0, ka: 6, slack: 1.5, tone: 2.0 },
		edc: { name: "EDC", long: "Extensor digitorum (long extensor)", r: [9, -8.5, -3.5, -2.5], kp: 1.0, ka: 6, slack: 1.0, tone: 2.4 },
		int: { name: "Intrinsics", long: "Lumbricals and interossei (small hand muscles)", r: [0, 6.5, -3, -2.2], kp: 0.8, ka: 5, slack: 0.5, tone: 1.6 }
	};
	var MUSCLE_KEYS = ["fdp", "fds", "edc", "int"];
	/* default condition */
	function defaults() { return { pulleys: { A1: true, A2: true, A3: true, A4: true, A5: true, C1: true, C2: true, C3: true, PA: true }, cut: { fdp: false, fds: false, edc: false, int: false, central: false, terminal: false }, pull: { fdp: 0, fds: 0, edc: 0, int: 0 }, wrist: 0, failed: {} }; }
	function dorsalR(key, cfg) {
		var r = MUSCLES[key].r.slice(), cut = cfg.cut || {};
		if (cut.central) { /* boutonniere: central slip gone, lateral bands slide below the PIP axis and pull harder on the end joint */
			if (key === "edc") { r[2] = 1.5; r[3] = -4; } if (key === "int") { r[2] = 1.0; r[3] = -3.2; } }
		if (cut.terminal) { if (key === "edc" || key === "int") r[3] = 0; } /* mallet finger */
		if (cut.int && key === "edc") { r[2] *= 0.3; r[3] *= 0.12; } /* without the small muscles the long extensor cannot straighten the finger joints well */
		return r;
	}
	var REF = {};
	function refLen(key) { if (REF[key] == null) REF[key] = muscleLen(key, REST.map(function (x) { return x * D2R; }), defaults()); return REF[key]; }
	function muscleLen(key, a, cfg) {
		if (MUSCLES[key].flexor) return flexorPath(key, a, cfg, false).len;
		var r = dorsalR(key, cfg), L = 200; for (var j = 0; j < 4; j++) L -= r[j] * a[j]; return L;
	}
	function stiff(key, cfg) { var m = MUSCLES[key], p = (cfg.pull && cfg.pull[key]) || 0; return m.kp * (cfg.kpScale || 1) + m.ka * clamp(p / 5, 0, 1); }
	function freeLen(key, cfg) { var m = MUSCLES[key], tight = m.flexor && cfg.kpScale ? (cfg.kpScale - 1) * 4 : 0; return refLen(key) + m.slack - tight - ((cfg.pull && cfg.pull[key]) || 0) - (cfg.noTone ? 0 : m.tone); }
	function isCut(key, cfg) { return !!(cfg.cut && cfg.cut[key]); }
	function tensionOf(key, a, cfg) { if (isCut(key, cfg)) return 0; var x = muscleLen(key, a, cfg) - freeLen(key, cfg); return x > 0 ? stiff(key, cfg) * x : 0; }

	/* ------------------------------------------------------------------ 4. balance */
	var KJ = [0, 120, 55, 22]; /* joint springs N*mm/rad (wrist is set by the user, not solved) */
	var KLIM = 20000;
	function energy(q, a0w, cfg) {
		var a = [a0w, q[0], q[1], q[2]], E = 0;
		for (var j = 1; j < 4; j++) {
			var d = a[j] - REST[j] * D2R; E += 0.5 * KJ[j] * d * d;
			var lo = FINGER.lim[j][0] * D2R, hi = FINGER.lim[j][1] * D2R;
			if (a[j] > hi) E += 0.5 * KLIM * (a[j] - hi) * (a[j] - hi); if (a[j] < lo) E += 0.5 * KLIM * (lo - a[j]) * (lo - a[j]);
		}
		for (var i = 0; i < 4; i++) { var k = MUSCLE_KEYS[i]; if (isCut(k, cfg)) continue; var x = muscleLen(k, a, cfg) - freeLen(k, cfg); if (x > 0) E += 0.5 * stiff(k, cfg) * x * x; }
		return E;
	}
	function solve3(H, g) { /* solve H x = g (3x3) by Cramer */
		var a = H[0][0], b = H[0][1], c = H[0][2], d = H[1][0], e = H[1][1], f = H[1][2], gg = H[2][0], h = H[2][1], i = H[2][2];
		var det = a * (e * i - f * h) - b * (d * i - f * gg) + c * (d * h - e * gg); if (Math.abs(det) < 1e-12) return null;
		return [(g[0] * (e * i - f * h) - b * (g[1] * i - f * g[2]) + c * (g[1] * h - e * g[2])) / det,
			(a * (g[1] * i - f * g[2]) - g[0] * (d * i - f * gg) + c * (d * g[2] - g[1] * gg)) / det,
			(a * (e * g[2] - g[1] * h) - b * (d * g[2] - g[1] * gg) + g[0] * (d * h - e * gg)) / det];
	}
	/* damped Newton on the energy; q0 = start angles [MCP, PIP, DIP] (radians) */
	function balance(cfg, q0, iters) {
		var w = (cfg.wrist || 0), q = (q0 || REST.slice(1).map(function (x) { return x * D2R; })).slice(), lam = 1e-3, E = energy(q, w, cfg), h = 2e-3;
		for (var it = 0; it < (iters || 40); it++) {
			var g = [0, 0, 0], H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], f0 = E, fp = [], fm = [];
			for (var i = 0; i < 3; i++) { var qp = q.slice(), qm = q.slice(); qp[i] += h; qm[i] -= h; fp[i] = energy(qp, w, cfg); fm[i] = energy(qm, w, cfg); g[i] = (fp[i] - fm[i]) / (2 * h); H[i][i] = (fp[i] - 2 * f0 + fm[i]) / (h * h); }
			for (i = 0; i < 3; i++) for (var j = i + 1; j < 3; j++) { var qa = q.slice(); qa[i] += h; qa[j] += h; var fij = energy(qa, w, cfg); H[i][j] = H[j][i] = (fij - fp[i] - fp[j] + f0) / (h * h); }
			var gn = Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2]); if (gn < 1e-3) break;
			var ok = false;
			for (var t = 0; t < 12; t++) {
				var Hd = [[H[0][0] + lam * (1 + Math.abs(H[0][0])), H[0][1], H[0][2]], [H[1][0], H[1][1] + lam * (1 + Math.abs(H[1][1])), H[1][2]], [H[2][0], H[2][1], H[2][2] + lam * (1 + Math.abs(H[2][2]))]];
				var dx = solve3(Hd, g); if (!dx) { lam *= 10; continue; }
				var m = Math.max(Math.abs(dx[0]), Math.abs(dx[1]), Math.abs(dx[2])); if (m > 0.35) { dx = dx.map(function (v) { return v * 0.35 / m; }); }
				var qn = [q[0] - dx[0], q[1] - dx[1], q[2] - dx[2]], En = energy(qn, w, cfg);
				if (En < E) { q = qn; E = En; lam = Math.max(1e-6, lam / 4); ok = true; break; }
				lam *= 8;
			}
			if (!ok) break;
		}
		return q;
	}
	/* full solve: balance + forces, lever arms and pulley loads at that pose */
	function solve(cfg, q0) {
		cfg.failed = {};
		var q = balance(cfg, q0), A = [cfg.wrist || 0].concat(q);
		return { a: A, deg: A.map(function (x) { return x * R2D; }), T: tensions(A, cfg), arms: allArms(A, cfg), loads: pulleyLoads(A, cfg), failed: [] };
	}
	function tensions(a, cfg) { var o = {}; MUSCLE_KEYS.forEach(function (k) { o[k] = tensionOf(k, a, cfg); }); return o; }
	/* lever arm of a muscle at joint j: r = -dL/dtheta (mm) */
	function arm(key, a, cfg, j) {
		if (!MUSCLES[key].flexor) return dorsalR(key, cfg)[j];
		if (j === 3 && key === "fds") return 0;
		return jointArm(key, j, a[j], cfg); /* wrist: reported as a flexion lever arm */
	}
	function allArms(a, cfg) { var o = {}; MUSCLE_KEYS.forEach(function (k) { o[k] = [0, 1, 2, 3].map(function (j) { return arm(k, a, cfg, j); }); }); return o; }
	/* force on each pulley = tension x (change of direction of the tendon there), summed over both flexors */
	function pulleyLoads(a, cfg, T) {
		var out = {}; T = T || tensions(a, cfg);
		["fdp", "fds"].forEach(function (k) {
			if (!T[k]) return;
			/* the pull round each bend (2 T sin(angle/2)): shared by the joint pulley (30%) and the annular pulley on each side (35% each); missing ones pass their share on */
			for (var j = 1; j <= 3; j++) {
				if (JR[k][j] === 0 || !(a[j] > 0)) continue;
				var F2 = 2 * T[k] * Math.sin(a[j] / 2), jp = JPULLEY[j], share = { };
				var prox = j === 1 ? "PA" : j === 2 ? "A2" : "A4", dist = j === 1 ? "A2" : j === 2 ? "A4" : null;
				var parts = [[jp, 0.3], [prox, 0.35], [dist, 0.35]].filter(function (x) { return x[0] && pulleyOn(cfg, { id: x[0] }) && !(x[0] === "A4" && k === "fds"); });
				var tot = parts.reduce(function (s0, x) { return s0 + x[1]; }, 0);
				parts.forEach(function (x) { out[x[0]] = (out[x[0]] || 0) + F2 * x[1] / (tot || 1); });
			}
		});
		return out;
	}
	/* tendon pull needed to bend into a fist: excursion (mm) vs fraction of a full fist */
	var FIST = [0, 90, 100, 75];
	function excursionCurve(key, cfg, n) {
		n = n || 40; var out = [], a0 = [cfg.wrist || 0, 0, 0, 0], L0 = muscleLen(key, a0, cfg);
		for (var i = 0; i <= n; i++) { var f = i / n, a = [cfg.wrist || 0, FIST[1] * f * D2R, FIST[2] * f * D2R, FIST[3] * f * D2R]; out.push({ f: f, bend: (FIST[1] + FIST[2] + FIST[3]) * f, mm: L0 - muscleLen(key, a, cfg) }); }
		return out;
	}
	function excursionNow(key, a, cfg) { return muscleLen(key, [a[0], 0, 0, 0], cfg) - muscleLen(key, a, cfg); }

	/* ------------------------------------------------------------------ 5a. trigger finger */
	/* A lump on the flexor tendons sits just past the A1 pulley when the finger is straight. Pulling the tendons moves the lump towards A1: after CATCH mm of
	   pull it jams. Only an extra EXTRA mm of pull (more force) squeezes it through, and then the finger snaps shut. Coming back, it jams again on the other side
	   and the finger stays bent until the pull drops BACK mm lower: then it snaps open (the "trigger"). */
	var TRIG = { catchAt: 9, extra: 6, back: 6 };
	function trigger(st, p) {
		st = st || { past: false, stuck: false };
		var c = TRIG.catchAt, out;
		if (!st.past) {
			if (p <= c) { out = p; st.stuck = false; }
			else if (p < c + TRIG.extra) { out = c; st.stuck = true; }
			else { st.past = true; st.stuck = false; st.snap = "shut"; out = p; }
		} else {
			if (p >= c) { out = p; st.stuck = false; }
			else if (p > c - TRIG.back) { out = c; st.stuck = true; }
			else { st.past = false; st.stuck = false; st.snap = "open"; out = p; }
		}
		return { p: out, st: st };
	}

	/* ------------------------------------------------------------------ 5b. statics: tendon forces for a fingertip force */
	/* F = force the object puts on the finger (world N), applied at the point (seg, u, v). Returns tensions for FDP, FDS, intrinsics, EDC: the least-effort
	   (smallest sum of squares) non-negative set that balances the turning effect at MCP, PIP and DIP (wrist held by the forearm). */
	function statics(a, cfg, F, seg, u, v) {
		var P = pose(a), X = at(P, seg, u, v), need = [];
		for (var j = 1; j <= 3; j++) { var J = P.J[j]; var rx = X[0] - J[0], ry = X[1] - J[1]; need.push(j <= seg ? rx * F[1] - ry * F[0] : 0); } /* flexion torque needed (N*mm) */
		var R = [[], [], []]; /* R[j][i] = lever arm of muscle i at joint j+1 */
		MUSCLE_KEYS.forEach(function (k, i) { for (var j = 0; j < 3; j++) R[j][i] = isCut(k, cfg) ? 0 : arm(k, a, cfg, j + 1); });
		/* a joint pressed against its bent-back stop holds the push itself (the palm plate and ligaments), no muscle needed */
		var cols = 4, stops = [];
		for (var j = 1; j <= 3; j++) if (a[j] * R2D <= FINGER.lim[j][0] + 1) { for (var r = 0; r < 3; r++) R[r][cols] = r === j - 1 ? 1 : 0; stops.push(j); cols++; }
		/* least effort, weighted by how strong each muscle is (EDC is a weak muscle, so using it costs more; a joint stop is nearly free) */
		var Wt = [1, 1, 1.6, 5]; for (var c2 = 4; c2 < cols; c2++) Wt.push(0.001);
		var best = null;
		function score(T) { var res = 0, ss = 0, i; for (var j2 = 0; j2 < 3; j2++) { var s2 = 0; for (i = 0; i < cols; i++) s2 += R[j2][i] * T[i]; res += (s2 - need[j2]) * (s2 - need[j2]); } for (i = 0; i < cols; i++) ss += Wt[i] * T[i] * T[i]; return { score: res * 1e3 + ss, T: T, res: Math.sqrt(res) }; }
		for (var mask = 1; mask < (1 << cols); mask++) {
			var idx = []; for (var i = 0; i < cols; i++) if (mask & (1 << i)) idx.push(i);
			if (idx.length > 3) continue;
			var T = lsq(R, need, idx, cols); if (!T) continue;
			var neg = false; for (i = 0; i < cols; i++) if (T[i] < -1e-6) neg = true; if (neg) continue;
			var sc = score(T); if (sc.res < 1 && (!best || best.res >= 1 || sc.score < best.score)) best = sc; else if (!best) best = sc;
		}
		var o = { need: need, at: X, arms: R, ok: !!best && best.res < 1, stops: stops, stopT: best ? best.T.slice(4) : [] };
		var T = best ? best.T : [0, 0, 0, 0]; MUSCLE_KEYS.forEach(function (k, i) { o[k] = Math.max(0, T[i]); });
		return o;
	}
	function lsq(R, b, idx, cols) { /* least squares with columns idx of R (3 rows) */
		var n = idx.length, M = [], y = [];
		for (var p = 0; p < n; p++) { M.push([]); for (var q = 0; q < n; q++) { var s = 0; for (var j = 0; j < 3; j++) s += R[j][idx[p]] * R[j][idx[q]]; M[p].push(s + 1e-9); } var t = 0; for (j = 0; j < 3; j++) t += R[j][idx[p]] * b[j]; y.push(t); }
		var x;
		if (n === 1) { x = [y[0] / M[0][0]]; }
		else if (n === 2) { var det = M[0][0] * M[1][1] - M[0][1] * M[1][0]; if (Math.abs(det) < 1e-9) return null; x = [(y[0] * M[1][1] - M[0][1] * y[1]) / det, (M[0][0] * y[1] - M[1][0] * y[0]) / det]; }
		else { x = solve3(M, y); if (!x) return null; }
		var T = []; for (var c0 = 0; c0 < (cols || 4); c0++) T.push(0); idx.forEach(function (c, k) { T[c] = x[k]; }); return T;
	}

	/* ------------------------------------------------------------------ 5c. fingertip contact */
	/* Fingertip pad: contact area rises fast up to about 1 N and then levels off (Serina et al. 1997), max about 1.4 cm2 for the index pad.
	   Peak pressure in a round contact is 1.5 x the mean (Hertz). */
	function contact(F) { F = Math.max(0, F); var A = 140 * (1 - Math.exp(-F / 1.1)) + 1e-9; /* mm2 */ var mean = F / A; return { area: A, mean: mean * 1000, peak: mean * 1500, a: Math.sqrt(A / Math.PI * 1.4), b: Math.sqrt(A / Math.PI / 1.4) }; } /* pressures in kPa (N/mm2 x 1000) */

	/* share of grip force per finger in a cylinder grip (Radhakrishnan & Nagaravindra 1993, rounded) */
	var GRIP_SHARE = { index: 0.30, middle: 0.32, ring: 0.23, little: 0.15 };
	/* average strength, kg (Mathiowetz et al. 1985, dominant hand, rounded): [age band, men grip, women grip, men tip pinch, women tip pinch, men key pinch, women key pinch] */
	var NORMS = [["20-29", 54, 32, 8.3, 5.0, 12.0, 8.0], ["30-39", 54, 32, 8.0, 5.3, 12.1, 8.0], ["40-49", 50, 29, 8.2, 5.0, 11.8, 7.6], ["50-59", 46, 26, 8.0, 5.0, 11.7, 7.6], ["60-69", 41, 23, 7.6, 4.8, 11.0, 7.0], ["70+", 33, 20, 6.9, 4.4, 9.4, 6.4]];

	/* pinch / grip poses of the index finger (degrees: wrist, MCP, PIP, DIP), where the object pushes (seg, u, v) and the direction it pushes (degrees from +x) */
	var GRIPS = {
		tip: { name: "Tip pinch (thread a needle)", deg: [20, 45, 55, 40], seg: 3, u: 15, v: -2.5, dir: "pad", note: "Tip to tip with the thumb. The end joint is bent, so FDP does most of the work." },
		pulp: { name: "Pad pinch (hold a card)", deg: [20, 40, 45, 5], seg: 3, u: 11, v: -3.6, dir: "pad", note: "Flat pads together, end joint nearly straight." },
		key: { name: "Key pinch (turn a key)", deg: [15, 20, 50, 25], seg: 2, u: 14, v: 4.5, dir: "side", note: "The thumb presses on the side of the middle bone. Shown here as a push on the middle bone." },
		crimp: { name: "Crimp (climbing hold)", deg: [10, 5, 100, -10], seg: 3, u: 11, v: -3.6, dir: "arm", note: "Middle joint sharply bent, end joint bent back. The A2 and A4 pulleys take huge loads: the classic climbing pulley injury. This simple model (one finger, four muscles, no help from the other fingers) gives larger forces than measured in climbers, but the crimp is always far worse than the open hand." },
		open: { name: "Open hand (climbing hold)", deg: [10, 35, 35, 60], seg: 3, u: 10, v: -3.6, dir: "arm", note: "Fingers more open: lower pulley loads than a crimp for the same weight." },
		hook: { name: "Hook (carry a bag)", deg: [0, 10, 90, 55], seg: 2, u: 12, v: -4.5, dir: "arm", note: "The bag handle hangs on the middle bones. Flexors only, no thumb, very little effort from the small muscles." },
		power: { name: "Power grip (hold a bottle)", deg: [25, 60, 75, 45], seg: 2, u: 11, v: -4.5, dir: "pad2", note: "Wrapped round a cylinder. One finger's share of the grip, pushing on the middle bone." }
	};
	function gripForceDir(g, a) {
		var P = pose(a);
		if (Array.isArray(g.dir)) { var l = hyp(g.dir[0], g.dir[1]); return [g.dir[0] / l, g.dir[1] / l]; }
		if (g.dir === "arm") { var X = at(P, g.seg, g.u, g.v), m = hyp(X[0], X[1]); return [X[0] / m, X[1] / m]; } /* hanging: the arm pulls at the wrist, the hold pulls at the finger, along one line */
		var ph = g.dir === "pad" ? P.phi[3] : P.phi[2];
		if (g.dir === "side") ph = P.phi[2];
		return [-Math.sin(ph), Math.cos(ph)]; /* push towards the back of the finger, square to the bone */
	}

	/* ------------------------------------------------------------------ 6a. whole hand (3D) */
	/* x across the palm (thumb side -), y towards the fingertips, z out of the palm (the palm side). Lengths after Buryanov & Kotiuk 2010 (rounded). */
	var HAND = {
		fingers: [
			{ id: "index", name: "Index", mcp: [-24, 70, 0], base: [-11, 8, 0], L: [40, 23, 18], r: 8.5 },
			{ id: "middle", name: "Middle", mcp: [-5, 72, 2], base: [-2, 8, 0], L: [45, 27, 19], r: 8.6 },
			{ id: "ring", name: "Ring", mcp: [13, 66, 1], base: [7, 8, 0], L: [42, 26, 19], r: 8.0 },
			{ id: "little", name: "Little", mcp: [29, 57, -1], base: [15, 9, 0], L: [33, 19, 17], r: 7.0 }
		],
		thumb: { cmc: [-16, 12, 6], L: [46, 32, 27], r: 9.5 }
	};
	function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
	function vsc(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
	function vnorm(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
	function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function rotAxis(v, k, t) { var c = Math.cos(t), s = Math.sin(t), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2], x = vcross(k, v); return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)]; }
	/* st = { f: [[mcp, pip, dip, spread] x4] (degrees), t: { opp 0-1, cmc, mcp, ip } (degrees), wrist: degrees (extension +) } -> joints per finger */
	function handPose(st) {
		var out = { fingers: [], thumb: null };
		HAND.fingers.forEach(function (F, i) {
			var A = st.f[i], dir = vnorm([F.mcp[0] - F.base[0], F.mcp[1] - F.base[1], 0]), ax = vnorm(vcross(dir, [0, 0, 1])); /* bending axis across the finger */
			dir = rotAxis(dir, [0, 0, 1], -(A[3] || 0) * D2R * (i < 2 ? -1 : 1) * (i === 1 ? 0.3 : 1));
			ax = vnorm(vcross(dir, [0, 0, 1]));
			var pts = [F.mcp.slice()], p = F.mcp.slice(), d = dir;
			for (var k = 0; k < 3; k++) { d = rotAxis(d, ax, (A[k] || 0) * D2R); p = vadd(p, vsc(d, F.L[k])); pts.push(p); }
			out.fingers.push({ id: F.id, base: F.base, pts: pts, r: F.r });
		});
		var T = HAND.thumb, t = st.t, o = clamp(t.opp, 0, 1);
		/* thumb metacarpal: beside the index (in the palm plane) -> swung across and out in front of the palm */
		var d0 = vnorm([-0.72, 0.69, 0.05]), d1 = vnorm([0.1, 0.6, 0.79]), d = vnorm(vadd(vsc(d0, 1 - o), vsc(d1, o)));
		var ax = vnorm(vcross(d, [1, 0, 0])); /* bending the thumb swings its tip across towards the little finger */
		d = rotAxis(d, ax, (t.cmc || 0) * D2R);
		var p = vadd(T.cmc, vsc(d, T.L[0])), pts = [T.cmc.slice(), p];
		var dd = rotAxis(d, ax, (t.mcp || 0) * D2R); p = vadd(p, vsc(dd, T.L[1])); pts.push(p);
		dd = rotAxis(dd, ax, (t.ip || 0) * D2R); p = vadd(p, vsc(dd, T.L[2])); pts.push(p);
		out.thumb = { pts: pts, r: T.r };
		return out;
	}
	function dist3(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); }
	/* move the thumb so its tip meets a point (coarse search then refine). Returns t + distance. */
	function thumbTo(target, st) {
		var best = null, s = { f: st.f, t: { opp: 0.8, cmc: 10, mcp: 20, ip: 20 } };
		function score(t) { s.t = t; var h = handPose(s); return dist3(h.thumb.pts[3], target); }
		for (var o = 0; o <= 1.0001; o += 0.125) for (var c = -10; c <= 70; c += 10) for (var m = -10; m <= 70; m += 10) for (var ip = -10; ip <= 85; ip += 15) { var t = { opp: o, cmc: c, mcp: m, ip: ip }, sc = score(t); if (!best || sc < best.d) best = { t: t, d: sc }; }
		var step = [0.06, 5, 5, 5], keys = ["opp", "cmc", "mcp", "ip"], lim = [[0, 1], [-15, 75], [-10, 75], [-15, 85]];
		for (var it = 0; it < 12; it++) { for (var k = 0; k < 4; k++) for (var sg = -1; sg <= 1; sg += 2) { var t2 = Object.assign({}, best.t); t2[keys[k]] = clamp(t2[keys[k]] + sg * step[k], lim[k][0], lim[k][1]); var d = score(t2); if (d < best.d) best = { t: t2, d: d }; } step = step.map(function (x) { return x * 0.6; }); }
		return best;
	}
	/* hand poses (degrees). f: [MCP, PIP, DIP, spread] for index, middle, ring, little. pinch: thumb tip goes to that finger's tip. */
	var HAND_POSES = {
		relaxed: { name: "Relaxed", f: [[15, 20, 10, 2], [18, 25, 12, 0], [22, 30, 14, 2], [25, 35, 15, 4]], t: { opp: 0.25, cmc: 5, mcp: 10, ip: 10 } },
		open: { name: "Open hand", f: [[0, 0, 0, 10], [0, 0, 0, 0], [0, 0, 0, 10], [0, 0, 0, 18]], t: { opp: 0, cmc: -5, mcp: 0, ip: 0 } },
		fist: { name: "Fist", f: [[85, 100, 60, 0], [88, 102, 62, 0], [90, 102, 62, 0], [90, 100, 60, 0]], thumbOn: [1, 2, 14] },
		point: { name: "Point", f: [[0, 0, 0, 0], [88, 102, 62, 0], [90, 102, 62, 0], [90, 100, 60, 0]], thumbOn: [1, 2, 14] },
		pinch: { name: "Tip pinch", f: [[40, 55, 35, 0], [30, 40, 20, 0], [35, 45, 25, 2], [40, 50, 25, 4]], pinch: 0 },
		ok: { name: "OK sign", f: [[45, 65, 40, 0], [10, 10, 5, 0], [10, 10, 5, 4], [10, 10, 5, 10]], pinch: 0 },
		key: { name: "Key pinch", f: [[50, 80, 40, 0], [70, 90, 55, 0], [75, 90, 55, 0], [80, 90, 55, 0]], t: { opp: 0.15, cmc: 5, mcp: 15, ip: 10 } },
		hook: { name: "Hook (bag)", f: [[10, 90, 55, 0], [10, 92, 58, 0], [10, 92, 58, 0], [10, 90, 55, 0]], t: { opp: 0.1, cmc: -5, mcp: 0, ip: 0 } },
		claw: { name: "Claw (ulnar nerve)", f: [[-10, 60, 40, 0], [-10, 60, 40, 0], [-20, 80, 55, 0], [-20, 85, 55, 0]], t: { opp: 0.15, cmc: 0, mcp: -5, ip: 30 } },
		peace: { name: "Peace", f: [[0, 0, 0, -8], [0, 0, 0, 8], [90, 102, 62, 0], [90, 100, 60, 0]], thumbOn: [2, 2, 14] },
		thumbsup: { name: "Thumbs up", f: [[85, 100, 60, 0], [88, 102, 62, 0], [90, 102, 62, 0], [90, 100, 60, 0]], t: { opp: 0, cmc: -10, mcp: 0, ip: 0 } }
	};
	function handPreset(id) {
		var p = HAND_POSES[id]; if (!p) return null;
		var st = { f: p.f.map(function (r) { return r.slice(); }), t: p.t ? Object.assign({}, p.t) : { opp: 0.8, cmc: 10, mcp: 20, ip: 20 }, wrist: 0 };
		if (p.pinch != null) { var tip = handPose(st).fingers[p.pinch].pts[3]; st.t = thumbTo(tip, st).t; }
		if (p.thumbOn) { var q = handPose(st).fingers[p.thumbOn[0]].pts[p.thumbOn[1]]; st.t = thumbTo([q[0], q[1], q[2] + p.thumbOn[2]], st).t; }
		return st;
	}
	/* the wrist bend in the 3D hand: only the hand (points past the wrist, y > WRIST_Y) turns, about the wrist; the forearm stays put.
	   wDeg > 0 = bent back (extension): the fingers tilt towards the back of the hand (-z). */
	var WRIST_Y = -4;
	function wristTilt(p, wDeg) {
		var w = (wDeg || 0) * D2R; if (!w || p[1] <= WRIST_Y) return p;
		var y = p[1] - WRIST_Y, z = p[2];
		return [p[0], WRIST_Y + y * Math.cos(w) + z * Math.sin(w), -y * Math.sin(w) + z * Math.cos(w)];
	}
	/* tenodesis in the whole hand: finger bend from the wrist angle when the muscles are relaxed (from the finger model, as a fraction of a fist) */

	/* ------------------------------------------------------------------ 6b. MediaPipe hand landmarks -> angles */
	/* lm = 21 points [x, y, z] (world landmarks are best). Indices: 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; little 17-20. */
	function angleBetween(u, v) { var d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]) * Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])) || 1); return Math.acos(clamp(d, -1, 1)) * R2D; }
	function sub(a, b) { return [a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0)]; }
	function anglesFromLandmarks(lm) {
		if (!lm || lm.length < 21) return null;
		var P = lm.map(function (p) { return Array.isArray(p) ? p : [p.x, p.y, p.z || 0]; }), f = [];
		var palmN = vnorm(vcross(sub(P[5], P[0]), sub(P[17], P[0]))); /* palm normal (sign depends on which hand) */
		var midDir = sub(P[9], P[0]);
		for (var i = 0; i < 4; i++) {
			var b = 5 + i * 4, mcp = angleBetween(sub(P[b], P[0]), sub(P[b + 1], P[b])), pip = angleBetween(sub(P[b + 1], P[b]), sub(P[b + 2], P[b + 1])), dip = angleBetween(sub(P[b + 2], P[b + 1]), sub(P[b + 3], P[b + 2]));
			/* MCP bent backwards (hyperextension): the first bone points to the back of the hand */
			var p1 = sub(P[b + 1], P[b]), back = p1[0] * palmN[0] + p1[1] * palmN[1] + p1[2] * palmN[2], tipSide = sub(P[b + 3], P[b]);
			var curl = tipSide[0] * palmN[0] + tipSide[1] * palmN[1] + tipSide[2] * palmN[2];
			if (curl * back < 0 && mcp < 40 && Math.abs(back) > 0.25 * Math.sqrt(p1[0] * p1[0] + p1[1] * p1[1] + p1[2] * p1[2])) mcp = -mcp;
			var spread = angleBetween(sub(P[b + 1], P[b]), midDir); if (i === 1) spread = 0; else spread = clamp(spread - 5, 0, 30) * (mcp > 50 ? 0.3 : 1);
			f.push([clamp(mcp, -25, 95), clamp(pip, 0, 115), clamp(dip, 0, 90), spread]);
		}
		var tmcp = angleBetween(sub(P[2], P[1]), sub(P[3], P[2])), tip = angleBetween(sub(P[3], P[2]), sub(P[4], P[3]));
		var tdir = vnorm(sub(P[2], P[1])), opp = clamp(Math.abs(tdir[0] * palmN[0] + tdir[1] * palmN[1] + tdir[2] * palmN[2]) * 1.6, 0, 1);
		var cmc = clamp(angleBetween(sub(P[1], P[0]), sub(P[2], P[1])) - 20, -10, 50);
		return { f: f, t: { opp: opp, cmc: cmc, mcp: clamp(tmcp, -10, 70), ip: clamp(tip, -15, 85) } };
	}
	/* map hand angles onto the side-view finger model (index finger) */
	function fingerFromHand(row) { return [0, clamp(row[0], -25, 90), clamp(row[1], -5, 110), clamp(row[2], -10, 80)]; }

	/* ------------------------------------------------------------------ conditions (presets for the finger) */
	var CONDITIONS = [
		{ id: "normal", name: "Healthy finger", set: {} },
		{ id: "a1", name: "A1 cut (trigger finger surgery)", set: { pulleys: { A1: false } }, note: "Cutting A1 is the standard operation for trigger finger. A2 and the palm pulley still hold the tendons, so the finger works almost as before." },
		{ id: "a2", name: "A2 cut", set: { pulleys: { A2: false } }, note: "Without A2 the tendons lift away from the first finger bone when you bend (bowstringing). Bigger lever at the knuckle, so the same tendon pull bends the finger less." },
		{ id: "a4", name: "A4 cut", set: { pulleys: { A4: false } }, note: "Without A4 the deep tendon bowstrings over the middle bone. A2 and A4 are the two pulleys hand surgeons try hardest to keep or rebuild." },
		{ id: "a24", name: "A2 + A4 cut", set: { pulleys: { A2: false, A4: false } }, note: "Both key pulleys gone: big bowstringing, a lot more tendon pull is needed and the finger can no longer make a full fist." },
		{ id: "none", name: "All pulleys cut", set: { pulleys: { A1: false, A2: false, A3: false, A4: false, A5: false, C1: false, C2: false, C3: false, PA: false } }, note: "The tendons take the shortest line from the palm to the bone they pull on. Pulleys are what keep the pull close to the joints." },
		{ id: "fdp", name: "FDP cut (deep tendon)", set: { cut: { fdp: true } }, note: "Only the shallow tendon (FDS) is left. It ends on the middle bone, so the end joint (DIP) cannot bend on its own. Test: hold the middle joint straight and try to bend the tip." },
		{ id: "fds", name: "FDS cut (shallow tendon)", set: { cut: { fds: true } }, note: "The deep tendon (FDP) still bends all three joints, so the finger still makes a fist. Doctors test FDS by holding the other fingers straight (that locks FDP) and asking you to bend the middle joint." },
		{ id: "both", name: "Both flexor tendons cut", set: { cut: { fdp: true, fds: true } }, note: "Nothing can bend the two finger joints. The knuckle still bends a little through the small hand muscles." },
		{ id: "trigger", name: "Trigger finger", set: { trigger: true }, note: "A thickened spot on the tendons catches under the A1 pulley. Pull the flexor sliders up slowly: the finger sticks, then snaps shut. Let go: it stays bent, then snaps open." },
		{ id: "mallet", name: "Mallet finger (end tendon torn)", set: { cut: { terminal: true }, pull: { edc: 10, int: 4 } }, note: "The thin tendon that straightens the tip is torn (often a ball hitting the fingertip). The tip droops and cannot be straightened by the muscles." },
		{ id: "bout", name: "Boutonnière (central slip torn)", set: { cut: { central: true }, pull: { edc: 10, int: 4 } }, note: "The central slip over the middle joint is torn. The side bands slide below the joint, so they bend it instead of straightening it, and pull the tip back." },
		{ id: "claw", name: "Claw hand (small muscles weak)", set: { cut: { int: true }, pull: { edc: 14 } }, note: "Ulnar nerve damage weakens the small hand muscles. Trying to open the hand with the long extensor alone bends the knuckle backwards and the finger joints curl: a claw." }
	];
	function conditionCfg(id, base) {
		var c = base || defaults(), d = null; CONDITIONS.forEach(function (x) { if (x.id === id) d = x; }); if (!d) return c;
		var s = d.set; if (s.pulleys) for (var k in s.pulleys) c.pulleys[k] = s.pulleys[k]; if (s.cut) for (k in s.cut) c.cut[k] = s.cut[k]; if (s.pull) for (k in s.pull) c.pull[k] = s.pull[k]; c.trigger = !!s.trigger;
		return c;
	}
	/* muscle pull presets (mm of pull) */
	var PULL_PRESETS = [
		{ id: "rest", name: "Relaxed", pull: { fdp: 0, fds: 0, edc: 0, int: 0 } },
		{ id: "fist", name: "Full fist", pull: { fdp: 30, fds: 28, edc: 0, int: 0 } },
		{ id: "hook", name: "Hook fist (knuckle straight)", pull: { fdp: 20, fds: 6, edc: 4, int: 0 } },
		{ id: "fdp", name: "Deep tendon only", pull: { fdp: 22, fds: 0, edc: 0, int: 0 } },
		{ id: "fds", name: "Shallow tendon only", pull: { fdp: 0, fds: 18, edc: 0, int: 0 } },
		{ id: "point", name: "Straighten (extensor)", pull: { fdp: 0, fds: 0, edc: 10, int: 4 } },
		{ id: "table", name: "Tabletop (small muscles)", pull: { fdp: 0, fds: 0, edc: 3, int: 14 } }
	];

	var api = {
		D2R: D2R, R2D: R2D, FINGER: FINGER, REST: REST, PULLEYS: PULLEYS, PULLEY_IDS: PULLEY_IDS, JR: JR, MUSCLES: MUSCLES, MUSCLE_KEYS: MUSCLE_KEYS,
		pose: pose, at: at, flexorPath: flexorPath, gaps: gaps, chordArm: chordArm, jointArm: jointArm, spanOf: spanOf, muscleLen: muscleLen, dorsalR: dorsalR, defaults: defaults, tensionOf: tensionOf, tensions: tensions,
		energy: energy, balance: balance, solve: solve, arm: arm, allArms: allArms, pulleyLoads: pulleyLoads, excursionCurve: excursionCurve, excursionNow: excursionNow, FIST: FIST,
		TRIG: TRIG, trigger: trigger, statics: statics, contact: contact, GRIP_SHARE: GRIP_SHARE, NORMS: NORMS, GRIPS: GRIPS, gripForceDir: gripForceDir,
		HAND: HAND, handPose: handPose, thumbTo: thumbTo, HAND_POSES: HAND_POSES, handPreset: handPreset, wristTilt: wristTilt, WRIST_Y: WRIST_Y, dist3: dist3, anglesFromLandmarks: anglesFromLandmarks, fingerFromHand: fingerFromHand,
		CONDITIONS: CONDITIONS, conditionCfg: conditionCfg, PULL_PRESETS: PULL_PRESETS, clamp: clamp
	};
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESHand = api;
})(typeof self !== "undefined" ? self : this);

/* MES How Your Hand Works: UI. Inside a finger (side cutaway, tendons, pulleys, injuries, pull-vs-bend chart), whole hand (3D pose, poses, webcam via MediaPipe),
   wrist tenodesis, grip & pinch forces with a fingertip pressure map. Maths: MESHand (node-tested: tool_apps_src/hand-anatomy-tests.js).
   State: localStorage mes-hand-anatomy:v1; links ?tab=finger&p=fdp,fds,edc,int&w=&c=&x=<cut pulleys>&k=<cut tendons> */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("ha"); if (!root) return;
	var M = window.MESHand, KEY = "mes-hand-anatomy:v1", D2R = M.D2R, R2D = M.R2D;
	function sget() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
	function sset(o) { try { var c = sget(); for (var k in o) c[k] = o[k]; localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function num(v, lo, hi, d) { if (v === null || v === undefined || v === "") return d; v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : d; }
	function f0(x) { return isFinite(x) ? String(Math.round(x)).replace("-", "−") : "–"; }
	function f1(x) { return isFinite(x) ? (Math.round(x * 10) / 10).toFixed(1).replace("-", "−") : "–"; }
	var q = new URLSearchParams(location.search), saved = sget(), toastT;
	function toast(msg) { var t = $("ha-toast"); if (!t) { t = document.createElement("div"); t.id = "ha-toast"; t.className = "tu-toast"; document.body.appendChild(t); } t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2400); }
	function copyLink(url) { var done = function () { toast("Link copied"); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt("Copy this link:", url); }); else prompt("Copy this link:", url); }
	function ro(box, items) { box.innerHTML = items.map(function (it) { return '<div class="ha-ro' + (it.c ? " " + it.c : "") + '"><span>' + esc(it.l) + "</span><b>" + esc(it.v) + "</b>" + (it.s ? "<small>" + esc(it.s) + "</small>" : "") + "</div>"; }).join(""); }
	function setPressed(btns, on) { btns.forEach(function (b) { b.setAttribute("aria-pressed", b === on ? "true" : "false"); }); }
	function png(cv, name) { try { var a = document.createElement("a"); a.download = name + ".png"; a.href = cv.toDataURL("image/png"); a.click(); } catch (e) { toast("Could not save the picture"); } }
	var dpr = 1;
	function fitStage(stage, natural) {
		var wrap = stage.parentNode, w = wrap.clientWidth || 600; dpr = Math.min(2, window.devicePixelRatio || 1);
		wrap.setAttribute("data-mes-free", "1");
		var h = natural(w); if (window.MESStage && window.MESStage.sh) h = window.MESStage.sh(stage, h);
		if (document.fullscreenElement === wrap || wrap.classList.contains("mes-fill")) h = window.MESStage && window.MESStage.fillH ? window.MESStage.fillH(wrap) : window.innerHeight - 120;
		h = Math.max(240, Math.round(h)); stage.style.width = w + "px"; stage.style.height = h + "px";
		var cv = stage.querySelector("canvas"), cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
		return { W: w, H: h };
	}
	Array.prototype.forEach.call(root.querySelectorAll(".ha-fs"), function (b) {
		b.onclick = function () { var w = b.closest(".ha-wrap"); if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen().catch(function () { toast("Full screen is not available here"); }); };
	});
	var COL = { bg: "#0b0f17", grid: "#1b2334", axis: "#56637d", text: "#dbe3f0", dim: "#8d99b0", skin: "rgba(236,186,150,0.16)", skinLine: "#d9a982", skinSolid: "#e9b896", bone: "#efe6d2", boneLine: "#a99d84", cart: "rgba(125,200,255,0.55)",
		fdp: "#f59e0b", fds: "#38bdf8", edc: "#a78bfa", int: "#34d399", pul: "#4ade80", pulC: "#86efac", cut: "#ef4444", muscle: "#c2304f", nerve: "#facc15", artery: "#f43f5e", hot: "#ffffff" };
	var MKEYS = ["fdp", "fds", "edc", "int"], MNAME = { fdp: "FDP (deep)", fds: "FDS (shallow)", edc: "Extensor", int: "Small muscles" };

	/* ======================================================= tabs ======================================================= */
	var TABS = ["finger", "hand", "teno", "force"];
	var tab = TABS.indexOf(q.get("tab") || "") >= 0 ? q.get("tab") : (TABS.indexOf(saved.tab) >= 0 ? saved.tab : "finger");
	function setTab(t, init) {
		tab = t; Array.prototype.forEach.call(root.querySelectorAll("[data-tab]"), function (b) { b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false"); });
		Array.prototype.forEach.call(root.querySelectorAll("[data-panel]"), function (p) { p.hidden = p.dataset.panel !== t; });
		if (!init) { sset({ tab: t }); try { var u = new URL(location.href); u.search = t === "finger" ? "" : "?tab=" + t; history.replaceState(null, "", u); } catch (e) {} }
		setTimeout(function () { onResize(); }, 0);
	}
	Array.prototype.forEach.call(root.querySelectorAll("[data-tab]"), function (b) { b.onclick = function () { setTab(b.dataset.tab); }; });

	/* ======================================================= shared finger drawing ======================================================= */
	function bboxOf(pts) { var b = [1e9, 1e9, -1e9, -1e9]; pts.forEach(function (p) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; }); return b; }
	/* skin outline stations: [seg, u, back thickness, palm thickness] */
	var SKIN = [[-1, -150, 21, 23], [-1, -70, 20, 21], [-1, -12, 16, 17], ["w"], [0, -62, 11, 17], [0, -32, 10, 20], [0, -12, 9.6, 17], ["j", 1, 9.5, 13], [1, 18, 7.6, 8.8], ["j", 2, 8.0, 8.4], [2, 11, 6.6, 7.6], ["j", 3, 6.2, 7.0], [3, 9, 5.4, 7.0], [3, 14.5, 5.0, 6.4]];
	function skinShape(P) {
		var dors = [], palm = [];
		SKIN.forEach(function (s) {
			var p, ph, rd, rp;
			if (s[0] === "w") { p = [0, 0]; ph = P.phi[0] / 2; rd = 15; rp = 16.5; }
			else if (s[0] === "j") { p = P.J[s[1]]; ph = (P.phi[s[1] - 1] + P.phi[s[1]]) / 2; rd = s[2]; rp = s[3]; }
			else { p = M.at(P, s[0], s[1], 0); ph = s[0] < 0 ? 0 : P.phi[s[0]]; rd = s[2]; rp = s[3]; }
			var nx = -Math.sin(ph), ny = Math.cos(ph);
			dors.push([p[0] + nx * rd, p[1] + ny * rd]); palm.push([p[0] - nx * rp, p[1] - ny * rp]);
		});
		/* round fingertip */
		var ph3 = P.phi[3], c = M.at(P, 3, 14.5, -0.7), R = 5.7, tip = [];
		for (var i = 0; i <= 10; i++) { var g = ph3 + Math.PI / 2 - Math.PI * i / 10; tip.push([c[0] + R * Math.cos(g), c[1] + R * Math.sin(g)]); }
		return { poly: dors.concat(tip, palm.slice().reverse()), dors: dors, palm: palm };
	}
	function fingerPts(a, cfg) {
		var P = M.pose(a), sk = skinShape(P);
		return { P: P, skin: sk, fdp: M.flexorPath("fdp", a, cfg, true), fds: M.flexorPath("fds", a, cfg, true) };
	}
	/* view: fit world box into area (smoothed) */
	function fitView(V, box, area, pad) {
		var bw = box[2] - box[0], bh = box[3] - box[1], k = Math.min((area.w - 2 * pad) / bw, (area.h - 2 * pad) / bh);
		var ox = area.x + area.w / 2 - (box[0] + bw / 2) * k, oy = area.y + area.h / 2 + (box[1] + bh / 2) * k;
		if (!V.k || V.snap) { V.k = k; V.ox = ox; V.oy = oy; V.snap = false; return false; }
		var moving = Math.abs(V.k - k) / k > 0.002 || Math.abs(V.ox - ox) > 0.5 || Math.abs(V.oy - oy) > 0.5;
		V.k += (k - V.k) * 0.18; V.ox += (ox - V.ox) * 0.18; V.oy += (oy - V.oy) * 0.18; return moving;
	}
	function S(V, p) { return [V.ox + p[0] * V.k, V.oy - p[1] * V.k]; }
	function path(c, V, pts, close) { c.beginPath(); pts.forEach(function (p, i) { var s = S(V, p); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); }); if (close) c.closePath(); }
	function boneSeg(c, V, P, seg, u0, u1, r) {
		var a = M.at(P, seg, u0, 0), b = M.at(P, seg, u1, 0), sa = S(V, a), sb = S(V, b);
		c.lineCap = "round"; c.strokeStyle = COL.boneLine; c.lineWidth = 2 * r * V.k + 2; c.beginPath(); c.moveTo(sa[0], sa[1]); c.lineTo(sb[0], sb[1]); c.stroke();
		c.strokeStyle = COL.bone; c.lineWidth = 2 * r * V.k; c.stroke();
		/* knobbly ends (condyles) */
		c.fillStyle = COL.bone; [[sa, 1.12], [sb, 1.2]].forEach(function (e) { c.beginPath(); c.arc(e[0][0], e[0][1], r * e[1] * V.k, 0, 7); c.fill(); });
	}
	function label(c, V, p, text, col, align, dy) {
		var s = S(V, p); c.font = "600 11px system-ui,sans-serif"; c.textAlign = align || "center"; c.textBaseline = "middle";
		c.lineWidth = 3; c.strokeStyle = "rgba(11,15,23,0.85)"; c.strokeText(text, s[0], s[1] + (dy || 0)); c.fillStyle = col || COL.text; c.fillText(text, s[0], s[1] + (dy || 0));
	}
	function tendonLine(c, V, pts, col, w, T) {
		var glow = T ? clamp(T / 40, 0, 1) : 0;
		c.lineJoin = "round"; c.lineCap = "round";
		if (glow > 0.05) { c.strokeStyle = col; c.globalAlpha = 0.25 * glow; c.lineWidth = (w + 3) * V.k; path(c, V, pts); c.stroke(); c.globalAlpha = 1; }
		c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineWidth = w * V.k + 2; path(c, V, pts); c.stroke();
		c.strokeStyle = col; c.lineWidth = w * V.k; path(c, V, pts); c.stroke();
	}
	/* palm-side points (nerve, artery) inset under the skin */
	function insetPalm(P, inset) {
		var out = [];
		SKIN.forEach(function (s) {
			if (s[0] === "w" || (s[0] !== "j" && s[0] < 0)) return;
			var p, ph, rp; if (s[0] === "j") { p = P.J[s[1]]; ph = (P.phi[s[1] - 1] + P.phi[s[1]]) / 2; rp = s[3]; } else { p = M.at(P, s[0], s[1], 0); ph = P.phi[s[0]]; rp = s[3]; }
			var nx = -Math.sin(ph), ny = Math.cos(ph); out.push([p[0] - nx * (rp - inset), p[1] - ny * (rp - inset)]);
		});
		return out;
	}
	function pulleyDraw(c, V, P, cfg, p, opt) {
		var key = p.group || p.id, on = !(cfg.pulleys && cfg.pulleys[key] === false);
		var deep = (p.fds != null ? Math.max(p.fdp || 0, p.fds) : p.fdp) + 2.2, inner = M.FINGER.rad[Math.max(0, p.seg)] - 0.3;
		var half = p.kind === "C" ? 1.8 : p.group ? 3.4 : p.id === "PA" ? 3.5 : 1.9;
		var q1 = M.at(P, p.seg, p.u - half, -inner), q2 = M.at(P, p.seg, p.u + half, -inner), q3 = M.at(P, p.seg, p.u + half, -deep), q4 = M.at(P, p.seg, p.u - half, -deep);
		if (p.kind === "C") {
			c.strokeStyle = on ? COL.pulC : COL.cut; c.lineWidth = on ? 1.6 : 1.2; if (!on) c.setLineDash([3, 3]);
			path(c, V, [q1, q3]); c.stroke(); path(c, V, [q2, q4]); c.stroke(); c.setLineDash([]);
		} else {
			c.fillStyle = on ? "rgba(74,222,128,0.55)" : "rgba(239,68,68,0.10)"; path(c, V, [q1, q2, q3, q4], true); c.fill();
			c.strokeStyle = on ? COL.pul : COL.cut; c.lineWidth = 1.2; if (!on) c.setLineDash([3, 3]); path(c, V, [q1, q2, q3, q4], true); c.stroke(); c.setLineDash([]);
		}
		var load = opt.loads && opt.loads[key];
		if (opt.show.load && on && load > 1 && (p.group ? p.id === p.group + "a" : true)) {
			var cen = M.at(P, p.seg, p.group ? p.u + (p.group === "A2" ? 7 : 3.2) : p.u, -deep - 1), s = S(V, cen), rr = clamp(Math.sqrt(load) * 1.4, 4, 26);
			var g = c.createRadialGradient(s[0], s[1], 0, s[0], s[1], rr); g.addColorStop(0, "rgba(255,90,60,0.85)"); g.addColorStop(1, "rgba(255,90,60,0)"); c.fillStyle = g; c.beginPath(); c.arc(s[0], s[1], rr, 0, 7); c.fill();
			if (opt.show.lab) label(c, V, M.at(P, p.seg, p.group ? p.u + 7 : p.u, -deep - 6.5), key + " " + f0(load) + " N", "#ffb4a2");
		} else if (opt.show.lab && (!p.group || p.id === p.group + "a") && (V.k > 5.5 || p.group || p.id === "A1" || p.id === "PA")) {
			var lp = M.at(P, p.seg, p.group ? p.u + (p.group === "A2" ? 7 : 3.2) : p.u, -deep - 3.6);
			label(c, V, lp, key, on ? "#bbf7d0" : "#fca5a5");
		}
	}
	/* draw a whole finger. opt: show {skin, nv, lab, arm, load}, T tensions, knobs {fdp, fds, edc}, loads, trig {stuck, past, p}, forearm (bool) */
	function drawFinger(c, V, a, cfg, opt) {
		var G = fingerPts(a, cfg), P = G.P, show = opt.show, T = opt.T || {}, k = V.k, F = M.FINGER;
		/* skin (cut open: a pale fill + outline) */
		if (show.skin) { c.fillStyle = COL.skin; path(c, V, G.skin.poly, true); c.fill(); c.strokeStyle = COL.skinLine; c.lineWidth = 1.6; c.stroke(); }
		/* forearm muscles */
		if (opt.forearm !== false) {
			var kn = opt.knobs || { fdp: 0, fds: 0, edc: 0 };
			[["fds", -17, 6.5], ["fdp", -10.5, 5.5], ["edc", 12, 5.5]].forEach(function (m) {
				var xj = -24 - (kn[m[0]] || 0), y = m[1], w = m[2] * (1 + (kn[m[0]] || 0) / 60);
				var pts = [[-150, y], [-120, y + (y < 0 ? -1 : 1) * w * 0.4], [xj, y]], s0 = S(V, [-150, y]), s1 = S(V, [xj, y]);
				var gr = c.createLinearGradient(s0[0], 0, s1[0], 0); gr.addColorStop(0, "#9f1239"); gr.addColorStop(1, COL.muscle);
				c.fillStyle = gr; c.beginPath(); c.ellipse((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2, Math.abs(s1[0] - s0[0]) / 2, w * k, 0, 0, 7); c.fill();
				c.strokeStyle = "rgba(255,255,255,0.18)"; c.lineWidth = 1; for (var i = 1; i < 6; i++) { var yy = (s0[1] + s1[1]) / 2 + (i - 3) * w * k * 0.28; c.beginPath(); c.moveTo(s0[0] + 10, yy); c.lineTo(s1[0] - 10, yy); c.stroke(); }
				void pts;
			});
			/* forearm bones */
			c.strokeStyle = COL.boneLine; c.lineWidth = 9 * k + 2; c.lineCap = "round"; path(c, V, [[-150, 1.5], [-9, 1.5]]); c.stroke(); c.strokeStyle = COL.bone; c.lineWidth = 9 * k; c.stroke();
		}
		/* carpal bones + metacarpal + phalanges */
		c.fillStyle = COL.bone; c.strokeStyle = COL.boneLine; c.lineWidth = 1;
		[[-6, 2, 4.5], [-6, -4, 3.5], [-2, 4, 3.6], [-3, -1, 3.8]].forEach(function (b) { var p = M.at(P, 0, -F.mc - F.carp - b[0] + 0 - 0, 0); void p; });
		[[-74, 2.5, 4.4], [-75, -3.5, 3.6], [-70, 4, 3.4], [-71, -1, 3.9]].forEach(function (b) { var s = S(V, M.at(P, 0, b[0], b[1])); c.beginPath(); c.arc(s[0], s[1], b[2] * k, 0, 7); c.fill(); c.stroke(); });
		boneSeg(c, V, P, 0, -F.mc + 1, -2.5, F.rad[0] * 0.8); boneSeg(c, V, P, 1, 2, F.p1 - 2.5, F.rad[1] * 0.78); boneSeg(c, V, P, 2, 2, F.p2 - 2.2, F.rad[2] * 0.78); boneSeg(c, V, P, 3, 1.8, F.p3 - 3, F.rad[3] * 0.72);
		/* joint cartilage */
		for (var j = 1; j <= 3; j++) { var s = S(V, P.J[j]); c.fillStyle = COL.cart; c.beginPath(); c.arc(s[0], s[1], F.rad[j - 1] * 0.95 * k, 0, 7); c.fill(); }
		/* nerve and artery */
		if (show.nv) { var nv = insetPalm(P, 2.6), ar = insetPalm(P, 4.2); c.lineWidth = Math.max(1.2, 1.1 * k); c.strokeStyle = COL.artery; path(c, V, ar); c.stroke(); c.strokeStyle = COL.nerve; c.setLineDash([5, 3]); path(c, V, nv); c.stroke(); c.setLineDash([]); }
		/* extensor hood + extensor + side bands + small muscles */
		var cut = cfg.cut || {}, bout = !!cut.central, mallet = !!cut.terminal;
		c.fillStyle = "rgba(167,139,250,0.20)"; path(c, V, [M.at(P, 0, -7, 6), M.at(P, 0, -1, 11), M.at(P, 1, 14, 8.2), M.at(P, 1, 22, 6.4), M.at(P, 1, 14, 3.8), M.at(P, 0, -4, 5.4)], true); c.fill();
		var jd = function (jj, r) { var J = P.J[jj], ph = (P.phi[jj - 1] + P.phi[jj]) / 2; return [J[0] - Math.sin(ph) * r, J[1] + Math.cos(ph) * r]; };
		var ext = [[-24 - ((opt.knobs && opt.knobs.edc) || 0), 12], [-8, 12], M.at(P, 0, -60, 9.6), M.at(P, 0, -22, 8.8), jd(1, 9.2), M.at(P, 1, 10, 6.8), M.at(P, 1, 26, 6.4)];
		if (opt.forearm === false) ext = ext.slice(2);
		if (!cut.edc) { var centralEnd = bout ? [M.at(P, 1, 33, 6.2)] : [jd(2, 6.4), M.at(P, 2, 2.5, 5.0)]; tendonLine(c, V, ext.concat(centralEnd), COL.edc, 2.6, T.edc); }
		else tendonLine(c, V, ext.slice(0, 3), COL.edc, 2.6, 0);
		var band = [M.at(P, 1, 22, 5.6), bout ? jd(2, -1.5) : jd(2, 5.9), M.at(P, 2, 15, 4.9), jd(3, 5.2)];
		band = band.concat(mallet ? [] : [M.at(P, 3, 2.2, 3.9)]);
		tendonLine(c, V, band, "#8b9cf7", 1.7, (T.edc || 0) * 0.5 + (T.int || 0) * 0.5);
		if (mallet) { var m1 = S(V, jd(3, 5.2)); c.strokeStyle = COL.cut; c.lineWidth = 2; c.beginPath(); c.moveTo(m1[0] + 4, m1[1] - 4); c.lineTo(m1[0] + 10, m1[1] - 9); c.stroke(); }
		if (!cut.int) { var ip = [M.at(P, 0, -44, -10.2), M.at(P, 0, -10, -8.6), jd(1, -3.6), M.at(P, 1, 13, 2.2), M.at(P, 1, 22, 5.4)]; tendonLine(c, V, ip, COL.int, 2.1 + (opt.knobs && opt.knobs.int ? opt.knobs.int / 12 : 0), T.int); }
		/* flexor tendons: FDS first (it lies on top in the palm), then FDP; FDS splits around FDP over P1 (Camper's chiasm) */
		var knobs = opt.knobs || {};
		function flexPts(name, g) { var pts = g.pts.slice(1); if (opt.forearm === false) { pts = pts.filter(function (p, i) { return i > 0; }); return pts; } var y = name === "fds" ? -17 : -10.5; return [[-24 - (knobs[name] || 0), y]].concat(pts); }
		var fdsP = flexPts("fds", G.fds), fdpP = flexPts("fdp", G.fdp);
		if (!cut.fds) { tendonLine(c, V, fdsP, COL.fds, 3.0, T.fds); var sp = S(V, M.at(P, 1, 16, -8.2)); c.fillStyle = "rgba(11,15,23,0.9)"; c.beginPath(); c.ellipse(sp[0], sp[1], 3.6 * k, 0.9 * k, -P.phi[1], 0, 7); c.fill(); }
		else { tendonLine(c, V, fdsP.slice(0, Math.max(2, fdsP.length - 4)), COL.fds, 3.0, 0); }
		if (!cut.fdp) tendonLine(c, V, fdpP, COL.fdp, 3.2, T.fdp);
		else tendonLine(c, V, fdpP.slice(0, Math.max(2, fdpP.length - 5)), COL.fdp, 3.2, 0);
		/* tendon knobs in the forearm (drag handles) */
		if (opt.forearm !== false) [["fds", -17], ["fdp", -10.5], ["edc", 12]].forEach(function (m) {
			var sk2 = S(V, [-24 - (knobs[m[0]] || 0), m[1]]); c.fillStyle = COL[m[0]]; c.strokeStyle = "#fff"; c.lineWidth = 2; c.beginPath(); c.arc(sk2[0], sk2[1], Math.max(6, 3.3 * k), 0, 7); c.fill(); c.stroke();
			c.fillStyle = "#0b0f17"; c.font = "700 9px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("⇆", sk2[0], sk2[1] + 0.5);
		});
		/* trigger lump */
		if (opt.trig) {
			var A1 = M.PULLEYS.filter(function (pp) { return pp.id === "A1"; })[0], off = (M.TRIG.catchAt - opt.trig.p) * 0.9 + 2.5;
			var lump = M.at(P, off > 0 ? 1 : 0, off > 0 ? off - 2.5 : A1.u + off, -10.3), ls = S(V, lump);
			c.fillStyle = opt.trig.stuck ? "#ff4d4d" : "#fde68a"; c.strokeStyle = "#111"; c.lineWidth = 1; c.beginPath(); c.ellipse(ls[0], ls[1], 3.2 * k, 2.1 * k, -P.phi[1], 0, 7); c.fill(); c.stroke();
			if (opt.trig.stuck) label(c, V, M.at(P, 0, -2, -21), "stuck under A1", "#ffb4b4");
		}
		/* pulleys */
		M.PULLEYS.forEach(function (p) { if (p.kind) pulleyDraw(c, V, P, cfg, p, opt); });
		/* lever arms */
		if (show.arm) {
			var arms = opt.arms;
			G.fdp.items.forEach(function (it) {
				if (it.joint == null || it.joint === 0 || cut.fdp) return;
				var s1 = S(V, P.J[it.joint]), s2 = S(V, it.pt); c.strokeStyle = "rgba(255,255,255,0.85)"; c.lineWidth = 1.2; c.setLineDash([2, 2]); c.beginPath(); c.moveTo(s1[0], s1[1]); c.lineTo(s2[0], s2[1]); c.stroke(); c.setLineDash([]);
				c.fillStyle = "#fff"; c.beginPath(); c.arc(s1[0], s1[1], 2.2, 0, 7); c.fill();
				/* the lever-arm length is written next to the joint's angle label (on the back of the finger), where it never lands on a tendon or a pulley name */
			});
		}
		/* labels: joints with angles, bones */
		if (show.lab) {
			var nm = ["", "MCP", "PIP", "DIP"];
			for (var jj = 1; jj <= 3; jj++) { var ph2 = (P.phi[jj - 1] + P.phi[jj]) / 2, J = P.J[jj], lp = [J[0] - Math.sin(ph2) * 19, J[1] + Math.cos(ph2) * 19]; var armTxt = show.arm && opt.arms && !cut.fdp && V.k > 3.2 ? " · lever " + f1(opt.arms.fdp[jj]) + " mm" : ""; label(c, V, lp, nm[jj] + " " + f0(a[jj] * R2D) + "°", "#e2e8f0"); if (armTxt) label(c, V, lp, armTxt.slice(3), "#cbd5e1", "center", 13); }
			if (opt.forearm !== false) { var lx = Math.max(-150, (opt.left || -150) + 3); label(c, V, [lx, -27], "← bending muscles", "#fda4af", "left"); label(c, V, [lx, 23], "← straightening muscle", "#fda4af", "left"); if (Math.abs(a[0]) > 0.02) label(c, V, [6, -34], "wrist " + (a[0] >= 0 ? "back " : "forward ") + f0(Math.abs(a[0] * R2D)) + "°", COL.dim); }
			label(c, V, M.at(P, 0, -40, 0), "metacarpal", "#7c6f57");
			var lt = M.at(P, 3, 14, -12); if (!cut.fdp) label(c, V, lt, "FDP", COL.fdp);
			if (V.k > 4.5 || a[2] < 0.6) label(c, V, M.at(P, 2, 9, -11.5), cut.fds ? "" : "FDS", COL.fds);
			label(c, V, M.at(P, 1, 12, 14.5), "extensor", COL.edc);
		}
		return G;
	}

	/* ======================================================= 1. INSIDE A FINGER ======================================================= */
	var fStage = $("ha-f-stage"), fCv = $("ha-f-c"), fX = fCv.getContext("2d"), fRo = $("ha-f-ro");
	var Fs = { cfg: M.defaults(), q: null, disp: null, res: null, trig: null, cond: "normal", V: {}, chartV: {}, W: 600, H: 400, dirty: true, cam: null,
		show: { skin: true, nv: true, lab: true, arm: true, load: false, chart: true }, zoom: saved.fz === "arm" ? "arm" : "finger" };
	(function loadF() {
		var s = saved.f || {};
		if (s.pull) MKEYS.forEach(function (k) { Fs.cfg.pull[k] = num(s.pull[k], 0, 40, 0); });
		if (s.pulleys) for (var k in Fs.cfg.pulleys) if (s.pulleys[k] === false) Fs.cfg.pulleys[k] = false;
		if (s.cut) for (k in Fs.cfg.cut) if (s.cut[k]) Fs.cfg.cut[k] = true;
		Fs.cfg.wrist = num(s.w, -70, 70, 0) * D2R; Fs.cond = s.cond || "normal"; Fs.cfg.trigger = Fs.cond === "trigger";
		if (s.show) for (k in Fs.show) if (typeof s.show[k] === "boolean") Fs.show[k] = s.show[k];
		if (q.get("p")) { var pp = q.get("p").split(","); MKEYS.forEach(function (k2, i) { Fs.cfg.pull[k2] = num(pp[i], 0, 40, 0); }); }
		if (q.get("w")) Fs.cfg.wrist = num(q.get("w"), -70, 70, 0) * D2R;
		if (q.get("c")) { var cc = q.get("c"); if (M.CONDITIONS.some(function (x) { return x.id === cc; })) { var keep = Fs.cfg.pull; Fs.cfg = M.conditionCfg(cc); Fs.cfg.pull = keep; Fs.cond = cc; } }
		if (q.get("x")) q.get("x").split(",").forEach(function (id) { if (id in Fs.cfg.pulleys) { Fs.cfg.pulleys[id] = false; Fs.cond = "custom"; } });
		if (q.get("k")) q.get("k").split(",").forEach(function (id) { if (id in Fs.cfg.cut) { Fs.cfg.cut[id] = true; Fs.cond = "custom"; } });
	})();
	var fSl = {}; MKEYS.forEach(function (k) { fSl[k] = $("ha-p-" + k); });
	function fSave() { sset({ f: { pull: Fs.cfg.pull, pulleys: Fs.cfg.pulleys, cut: Fs.cfg.cut, w: Math.round(Fs.cfg.wrist * R2D), cond: Fs.cond, show: Fs.show } }); }
	function fSolve() {
		var cfg = JSON.parse(JSON.stringify(Fs.cfg)), tr = null;
		if (Fs.cfg.trigger) {
			var pm = Math.max(cfg.pull.fdp, cfg.pull.fds), r = M.trigger(Fs.trig, pm); Fs.trig = r.st;
			var sc = pm > 0 ? r.p / pm : 1; cfg.pull.fdp *= sc; cfg.pull.fds *= sc; tr = { p: r.p, stuck: r.st.stuck, past: r.st.past };
			if (r.st.snap) { toast(r.st.snap === "shut" ? "Click! It squeezed through A1 and snapped shut" : "Click! It snapped open"); r.st.snap = null; }
		}
		if (Fs.cam) { var a = Fs.cam; Fs.res = { a: a, deg: a.map(function (x) { return x * R2D; }), T: { fdp: 0, fds: 0, edc: 0, int: 0 }, arms: M.allArms(a, cfg), loads: {} }; Fs.q = a.slice(1); }
		else { Fs.res = M.solve(cfg, Fs.q); Fs.q = Fs.res.a.slice(1); }
		Fs.tr = tr; Fs.solvedCfg = cfg;
		if (!Fs.disp) Fs.disp = Fs.res.a.slice();
		Fs.curves = { fdp: M.excursionCurve("fdp", cfg, 36), fds: M.excursionCurve("fds", cfg, 36) };
		var c0 = M.defaults(); c0.wrist = cfg.wrist; Fs.curves0 = { fdp: M.excursionCurve("fdp", c0, 36), fds: M.excursionCurve("fds", c0, 36) };
		fReadouts(); Fs.dirty = true;
	}
	function fReadouts() {
		var r = Fs.res, d = r.deg, cfg = Fs.solvedCfg, T = r.T, exc = M.excursionNow("fdp", r.a, cfg), cut = cfg.cut;
		var arms = r.arms.fdp, need = M.excursionCurve("fdp", cfg, 10)[10].mm;
		ro(fRo, [
			{ l: "Knuckle (MCP)", v: f0(d[1]) + "°", s: d[1] < -2 ? "bent backwards" : d[1] > 85 ? "fully bent" : "" },
			{ l: "Middle joint (PIP)", v: f0(d[2]) + "°" },
			{ l: "End joint (DIP)", v: f0(d[3]) + "°", c: cut.fdp && d[3] < 5 ? "is-bad" : "" },
			{ l: "Total bend", v: f0(Math.max(0, d[1]) + Math.max(0, d[2]) + Math.max(0, d[3])) + "°", s: "a full fist is about 265°" },
			{ l: "FDP pull force", v: Fs.cam ? "webcam" : f1(T.fdp) + " N", s: "slide " + f1(exc) + " mm" },
			{ l: "FDS pull force", v: Fs.cam ? "–" : f1(T.fds) + " N" },
			{ l: "Extensor force", v: Fs.cam ? "–" : f1(T.edc) + " N" },
			{ l: "Small muscles force", v: Fs.cam ? "–" : f1(T.int) + " N" },
			{ l: "FDP lever arms", v: f1(arms[1]) + " · " + f1(arms[2]) + " · " + f1(arms[3]), s: "mm at MCP · PIP · DIP" + (arms[1] > 11 || arms[2] > 9 || arms[3] > 6.2 ? " (bowstringing)" : ""), c: arms[1] > 11 || arms[2] > 9 || arms[3] > 6.2 ? "is-bad" : "" },
			{ l: "Slide for a full fist", v: f1(need) + " mm", s: "FDP; healthy about 36 mm", c: need > 42 ? "is-bad" : "" }
		]);
	}
	function fLayout() { var s = fitStage(fStage, function (w) { return Math.min(680, Math.round(34 + w * (Fs.zoom === "arm" ? 0.36 : 0.5) + (Fs.show.chart ? Math.max(130, w * 0.24) : 0))); }); Fs.W = s.W; Fs.H = s.H; Fs.V.snap = true; Fs.dirty = true; }
	function fAreas() {
		var W = Fs.W, H = Fs.H, ch = Fs.show.chart ? Math.max(130, Math.round(H * 0.3)) : 0;
		var top = W < 560 ? 64 : 34;
		return { pic: { x: 0, y: top, w: W, h: H - ch - top }, chart: ch ? { x: 44, y: H - ch + 18, w: W - 58, h: ch - 46 } : null, top: W < 560 ? 40 : 10 };
	}
	function fDraw() {
		var c = fX, W = Fs.W, H = Fs.H; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
		var a = Fs.disp, cfg = Fs.solvedCfg, Ar = fAreas();
		var G = fingerPts(a, cfg), left = Fs.zoom === "arm" ? -160 : Math.min(-46, -36 - Math.max(Fs.cfg.pull.fdp, Fs.cfg.pull.fds, Fs.cfg.pull.edc)), lab = [1, 2, 3].map(function (j) { var ph = (G.P.phi[j - 1] + G.P.phi[j]) / 2; var lr = Fs.show.arm && Fs.show.lab ? 31 : 24; return [G.P.J[j][0] - Math.sin(ph) * lr, G.P.J[j][1] + Math.cos(ph) * lr]; }), box = bboxOf(G.skin.poly.filter(function (p) { return p[0] > left; }).concat(lab, [[left, 0], [left, -24], [left, 24]]));
		var moving = fitView(Fs.V, [box[0], box[1], box[2] + 34 / (Fs.V.k || 3), box[3]], Ar.pic, 10);
		c.save(); c.beginPath(); c.rect(Ar.pic.x, 0, Ar.pic.w, Ar.pic.y + Ar.pic.h); c.clip();
		drawFinger(c, Fs.V, a, cfg, { left: (Ar.pic.x - Fs.V.ox) / Fs.V.k, show: Fs.show, T: Fs.res.T, knobs: Fs.cfg.pull, loads: Fs.res.loads, arms: Fs.res.arms, trig: Fs.tr });
		c.restore();
		/* title strip */
		c.font = "600 12px system-ui,sans-serif"; c.fillStyle = COL.text; c.textAlign = "left"; c.textBaseline = "top";
		/* the buttons in the top right corner cover part of the strip: pick the longest wording that fits beside them */
		var runEl = $("ha-f-stage").querySelector(".ha-run"), room = W - 20 - (runEl && runEl.offsetWidth ? runEl.offsetWidth + 8 : 0);
		function fits(list) { for (var i = 0; i < list.length; i++) if (c.measureText(list[i]).width <= room) return list[i]; return list[list.length - 1]; }
		c.fillText(fits(Fs.cam ? ["Copying your index finger from the webcam", "Copying your finger (webcam)", "Webcam"] : ["Index finger, cut lengthwise, seen from the thumb side", "Index finger, cut lengthwise", "Index finger"]), 10, Ar.top);
		if (Fs.chartHint !== false && !Fs.cam) { c.fillStyle = COL.dim; c.font = "11px system-ui,sans-serif"; c.fillText(fits(["Drag the round handles in the forearm to pull a tendon", "Drag the round handles to pull a tendon", "Drag the round handles"]), 10, Ar.top + 16); }
		if (Ar.chart) fChart(c, Ar.chart);
		return moving;
	}
	function fChart(c, r) {
		var C = Fs.curves, C0 = Fs.curves0, ymax = 10; ["fdp", "fds"].forEach(function (k) { ymax = Math.max(ymax, C[k][C[k].length - 1].mm, C0[k][C0[k].length - 1].mm); }); ymax = Math.ceil((ymax + 4) / 10) * 10;
		var X = function (b) { return r.x + b / 265 * r.w; }, Y = function (v) { return r.y + r.h - v / ymax * r.h; };
		c.save(); c.font = "11px system-ui,sans-serif"; c.lineWidth = 1;
		c.textAlign = "right"; c.textBaseline = "middle";
		for (var v = 0; v <= ymax; v += 10) { c.strokeStyle = COL.grid; c.beginPath(); c.moveTo(r.x, Y(v) + 0.5); c.lineTo(r.x + r.w, Y(v) + 0.5); c.stroke(); c.fillStyle = COL.dim; c.fillText(String(v), r.x - 4, Y(v)); }
		c.textAlign = "center"; c.textBaseline = "top"; for (var b = 0; b <= 265; b += 50) { c.fillStyle = COL.dim; c.fillText(b + "°", X(b), r.y + r.h + 3); }
		c.strokeStyle = COL.axis; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
		c.fillStyle = COL.text; c.font = "600 11px system-ui,sans-serif"; c.textAlign = "left"; c.textBaseline = "bottom"; c.fillText(r.w < 520 ? "Tendon slide (mm) against total bend" : "Tendon slide needed (mm) against total bend, along a fist", r.x, r.y - 3);
		c.fillStyle = COL.dim; c.font = "11px system-ui,sans-serif"; if (r.w < 520) { c.textAlign = "left"; c.textBaseline = "top"; c.fillText("dashed = healthy pulleys", r.x + 6, r.y + 4); } else { c.textAlign = "right"; c.fillText("dashed = healthy pulleys", r.x + r.w, r.y - 3); }
		["fds", "fdp"].forEach(function (k) {
			[[C0[k], [5, 4], 0.6], [C[k], [], 1]].forEach(function (L) { c.strokeStyle = COL[k]; c.globalAlpha = L[2]; c.lineWidth = 2; c.setLineDash(L[1]); c.beginPath(); L[0].forEach(function (p, i) { if (i) c.lineTo(X(p.bend), Y(p.mm)); else c.moveTo(X(p.bend), Y(p.mm)); }); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; });
		});
		var a = Fs.res.a, cfg = Fs.solvedCfg, bend = Math.max(0, a[1]) + Math.max(0, a[2]) + Math.max(0, a[3]);
		if (!cfg.cut.fdp) { var e = M.excursionNow("fdp", a, cfg); c.fillStyle = COL.fdp; c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.beginPath(); c.arc(X(bend * R2D), Y(Math.max(0, e)), 5, 0, 7); c.fill(); c.stroke(); }
		c.restore();
	}
	/* drag handles in the forearm */
	var fDrag = null;
	function fPt(e) { var r = fCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
	fCv.addEventListener("pointerdown", function (e) {
		if (Fs.cam) return; var p = fPt(e), V = Fs.V, best = null;
		[["fds", -17], ["fdp", -10.5], ["edc", 12]].forEach(function (m) { var s = S(V, [-24 - Fs.cfg.pull[m[0]], m[1]]), d = Math.hypot(p[0] - s[0], p[1] - s[1]); if (d < 22 && (!best || d < best.d)) best = { k: m[0], d: d }; });
		if (!best) return; fDrag = { k: best.k, x0: p[0], p0: Fs.cfg.pull[best.k] }; fCv.setPointerCapture(e.pointerId); e.preventDefault(); Fs.chartHint = false;
	});
	fCv.addEventListener("pointermove", function (e) {
		var p = fPt(e);
		if (!fDrag) { var over = false, V = Fs.V; if (!Fs.cam) [["fds", -17], ["fdp", -10.5], ["edc", 12]].forEach(function (m) { var s = S(V, [-24 - Fs.cfg.pull[m[0]], m[1]]); if (Math.hypot(p[0] - s[0], p[1] - s[1]) < 22) over = true; }); fCv.style.cursor = over ? "ew-resize" : "default"; return; }
		var mm = (fDrag.x0 - p[0]) / Fs.V.k, max = fDrag.k === "edc" ? 25 : 40; Fs.cfg.pull[fDrag.k] = Math.round(clamp(fDrag.p0 + mm, 0, max) * 2) / 2; fSync(); fSolve();
	});
	function fUp() { if (fDrag) { fDrag = null; fSave(); } }
	fCv.addEventListener("pointerup", fUp); fCv.addEventListener("pointercancel", fUp);
	fCv.addEventListener("keydown", function (e) { var k = { "q": ["fdp", 1], "a": ["fdp", -1], "w": ["fds", 1], "s": ["fds", -1], "e": ["edc", 1], "d": ["edc", -1] }[e.key]; if (!k) return; Fs.cfg.pull[k[0]] = clamp(Fs.cfg.pull[k[0]] + k[1], 0, k[0] === "edc" ? 25 : 40); fSync(); fSolve(); fSave(); e.preventDefault(); });
	/* sliders */
	function fSync() {
		MKEYS.forEach(function (k) { fSl[k].value = Fs.cfg.pull[k]; $("ha-p-" + k + "-v").textContent = f1(Fs.cfg.pull[k]); });
		$("ha-w").value = Math.round(Fs.cfg.wrist * R2D); $("ha-w-v").textContent = wristText(Fs.cfg.wrist * R2D);
		Array.prototype.forEach.call($("ha-pul").children, function (b) { b.setAttribute("aria-pressed", Fs.cfg.pulleys[b.dataset.id] !== false ? "true" : "false"); });
		Array.prototype.forEach.call($("ha-cut").children, function (b) { b.setAttribute("aria-pressed", Fs.cfg.cut[b.dataset.id] ? "false" : "true"); });
		Array.prototype.forEach.call($("ha-f-cond").children, function (b) { b.setAttribute("aria-pressed", b.dataset.id === Fs.cond ? "true" : "false"); });
		var cd = M.CONDITIONS.filter(function (x) { return x.id === Fs.cond; })[0];
		$("ha-f-note").textContent = cd && cd.note ? cd.note : Fs.cond === "custom" ? "Your own mix of cuts. Pull the tendons and compare with the dashed healthy curves in the chart." : "";
	}
	function wristText(d) { d = Math.round(d); return d === 0 ? "straight" : (d > 0 ? "bent back " : "bent forward ") + Math.abs(d) + "°"; }
	MKEYS.forEach(function (k) { fSl[k].addEventListener("input", function () { Fs.cfg.pull[k] = Number(fSl[k].value); $("ha-p-" + k + "-v").textContent = f1(Fs.cfg.pull[k]); fSolve(); }); fSl[k].addEventListener("change", fSave); });
	$("ha-w").addEventListener("input", function () { Fs.cfg.wrist = Number($("ha-w").value) * D2R; $("ha-w-v").textContent = wristText(Number($("ha-w").value)); fSolve(); });
	$("ha-w").addEventListener("change", fSave);
	M.PULL_PRESETS.forEach(function (p) { var b = document.createElement("button"); b.type = "button"; b.textContent = p.name; b.onclick = function () { MKEYS.forEach(function (k) { Fs.cfg.pull[k] = p.pull[k]; }); Fs.trig = null; fSync(); fSolve(); fSave(); }; $("ha-f-pre").appendChild(b); });
	M.CONDITIONS.forEach(function (cd) { var b = document.createElement("button"); b.type = "button"; b.dataset.id = cd.id; b.textContent = cd.name; b.onclick = function () { setCond(cd.id); }; $("ha-f-cond").appendChild(b); });
	function setCond(id) {
		var pull = Fs.cfg.pull, w = Fs.cfg.wrist, cd = M.CONDITIONS.filter(function (x) { return x.id === id; })[0];
		Fs.cfg = M.conditionCfg(id); Fs.cfg.wrist = w; if (!cd.set.pull) Fs.cfg.pull = pull; Fs.cond = id; Fs.trig = null;
		if (id === "trigger") MKEYS.forEach(function (k) { Fs.cfg.pull[k] = 0; });
		fSync(); fSolve(); fSave();
	}
	[["A1"], ["A2"], ["A3"], ["A4"], ["A5"], ["C1"], ["C2"], ["C3"], ["PA", "Palm (PA)"]].forEach(function (p) {
		var b = document.createElement("button"); b.type = "button"; b.dataset.id = p[0]; b.textContent = p[1] || p[0]; b.title = "Cut or repair the " + (p[1] || p[0]) + " pulley";
		b.onclick = function () { Fs.cfg.pulleys[p[0]] = Fs.cfg.pulleys[p[0]] === false; Fs.cond = "custom"; fSync(); fSolve(); fSave(); }; $("ha-pul").appendChild(b);
	});
	[["fdp", "FDP"], ["fds", "FDS"], ["edc", "Extensor"], ["central", "Central slip"], ["terminal", "End tendon"], ["int", "Small muscles"]].forEach(function (p) {
		var b = document.createElement("button"); b.type = "button"; b.dataset.id = p[0]; b.textContent = p[1]; b.title = "Cut or repair: " + p[1];
		b.onclick = function () { Fs.cfg.cut[p[0]] = !Fs.cfg.cut[p[0]]; Fs.cond = "custom"; fSync(); fSolve(); fSave(); }; $("ha-cut").appendChild(b);
	});
	[["skin", "ha-o-skin"], ["nv", "ha-o-nv"], ["lab", "ha-o-lab"], ["arm", "ha-o-arm"], ["load", "ha-o-load"], ["chart", "ha-o-chart"]].forEach(function (o) {
		var el = $(o[1]); el.checked = Fs.show[o[0]]; el.onchange = function () { Fs.show[o[0]] = el.checked; if (o[0] === "chart") fLayout(); Fs.dirty = true; fSave(); };
	});
	function fZoomBtn() { $("ha-f-zoom").textContent = Fs.zoom === "arm" ? "🔍 Finger" : "🔍 Whole arm"; }
	$("ha-f-zoom").onclick = function () { Fs.zoom = Fs.zoom === "arm" ? "finger" : "arm"; sset({ fz: Fs.zoom }); fZoomBtn(); fLayout(); };
	fZoomBtn();
	$("ha-f-reset").onclick = function () { var w = 0; Fs.cfg = M.defaults(); Fs.cfg.wrist = w; Fs.cond = "normal"; Fs.trig = null; fSync(); fSolve(); fSave(); };
	$("ha-f-png").onclick = function () { png(fCv, "hand-finger"); };
	$("ha-f-link").onclick = function () {
		var u = new URL(location.origin + location.pathname); u.searchParams.set("tab", "finger"); u.searchParams.set("p", MKEYS.map(function (k) { return Fs.cfg.pull[k]; }).join(","));
		if (Fs.cfg.wrist) u.searchParams.set("w", Math.round(Fs.cfg.wrist * R2D));
		if (Fs.cond !== "normal" && Fs.cond !== "custom") u.searchParams.set("c", Fs.cond);
		else { var x = Object.keys(Fs.cfg.pulleys).filter(function (k) { return Fs.cfg.pulleys[k] === false; }), kk = Object.keys(Fs.cfg.cut).filter(function (k) { return Fs.cfg.cut[k]; }); if (x.length) u.searchParams.set("x", x.join(",")); if (kk.length) u.searchParams.set("k", kk.join(",")); }
		copyLink(u.toString());
	};

	/* ======================================================= 2. WHOLE HAND ======================================================= */
	var hStage = $("ha-h-stage"), hCv = $("ha-h-c"), hX = hCv.getContext("2d"), hRo = $("ha-h-ro");
	var Hs = { st: M.handPreset("relaxed"), yaw: -22, pitch: 12, xray: false, W: 600, H: 420, dirty: true, teno: false, pose: "relaxed" };
	(function () { var s = saved.h || {}; if (s.yaw != null) { Hs.yaw = num(s.yaw, -360, 360, -22); Hs.pitch = num(s.pitch, -80, 80, 12); } Hs.xray = !!s.xray; if (s.pose && M.HAND_POSES[s.pose]) { Hs.pose = s.pose; Hs.st = M.handPreset(s.pose); } })();
	var hTarget = null; /* animate towards a preset */
	var FIST = [85, 100, 62];
	function bendOf(row) { return clamp((Math.max(0, row[0]) / FIST[0] + Math.max(0, row[1]) / FIST[1] + Math.max(0, row[2]) / FIST[2]) / 3 * 100, 0, 100); }
	var hSliders = [];
	(function buildHandSliders() {
		var box = $("ha-h-sl"), defs = [["Index finger bend", "f", 0], ["Middle finger bend", "f", 1], ["Ring finger bend", "f", 2], ["Little finger bend", "f", 3], ["Spread the fingers", "spread"], ["Thumb across the palm", "opp"], ["Thumb bend", "tb"], ["Wrist", "wrist"]];
		defs.forEach(function (d, i) {
			var id = "ha-hs-" + i, el = document.createElement("div"); el.className = "tu-field";
			var mn = d[1] === "wrist" ? -70 : 0, mx = d[1] === "wrist" ? 70 : 100;
			el.innerHTML = '<span class="tu-label" id="' + id + '-l">' + esc(d[0]) + ': <b id="' + id + '-v"></b></span><input type="range" id="' + id + '" min="' + mn + '" max="' + mx + '" step="1" aria-labelledby="' + id + '-l">' + (d[1] === "wrist" ? '<label class="ha-check"><input type="checkbox" id="ha-h-teno"> Relaxed hand: let the wrist move the fingers (tenodesis)</label>' : "");
			box.appendChild(el); var inp = el.querySelector("input[type=range]");
			inp.addEventListener("input", function () { hTarget = null; Hs.pose = "custom"; hFromSlider(d, Number(inp.value)); hSync(true); Hs.dirty = true; });
			hSliders.push({ d: d, el: inp, v: el.querySelector("b") });
		});
		$("ha-h-teno").onchange = function () { Hs.teno = $("ha-h-teno").checked; if (Hs.teno) hTeno(); Hs.dirty = true; };
	})();
	function hFromSlider(d, v) {
		var st = Hs.st;
		if (d[1] === "f") { var f = v / 100; st.f[d[2]][0] = FIST[0] * f; st.f[d[2]][1] = FIST[1] * f; st.f[d[2]][2] = FIST[2] * f; }
		else if (d[1] === "spread") { var s = v / 100 * 20; st.f[0][3] = s * 0.6; st.f[1][3] = 0; st.f[2][3] = s * 0.5; st.f[3][3] = s; }
		else if (d[1] === "opp") st.t.opp = v / 100;
		else if (d[1] === "tb") { st.t.cmc = v / 100 * 40 - 5; st.t.mcp = v / 100 * 55; st.t.ip = v / 100 * 70; }
		else if (d[1] === "wrist") { st.wrist = v; if (Hs.teno) hTeno(); }
	}
	function hTeno() { /* wrist drives the relaxed fingers through the finger model */
		var c = M.defaults(); c.wrist = (Hs.st.wrist || 0) * D2R; var r = M.solve(c), d = r.deg;
		[0, 1, 2, 3].forEach(function (i) { var sc = [1, 1.04, 1.08, 1.12][i]; Hs.st.f[i][0] = d[1] * sc; Hs.st.f[i][1] = d[2] * sc; Hs.st.f[i][2] = Math.max(0, d[3]) * sc; });
		Hs.st.t = { opp: 0.25, cmc: 5 + d[1] * 0.2, mcp: d[2] * 0.3, ip: Math.max(0, d[3]) };
	}
	function hSync(skipSliders) {
		hSliders.forEach(function (s) {
			var d = s.d, st = Hs.st, v;
			if (d[1] === "f") v = bendOf(st.f[d[2]]); else if (d[1] === "spread") v = st.f[3][3] / 20 * 100; else if (d[1] === "opp") v = st.t.opp * 100; else if (d[1] === "tb") v = clamp((st.t.mcp / 55 + st.t.ip / 70) / 2 * 100, 0, 100); else v = st.wrist || 0;
			if (!skipSliders) s.el.value = Math.round(v);
			s.v.textContent = d[1] === "wrist" ? wristText(v) : Math.round(v) + "%";
		});
		Array.prototype.forEach.call($("ha-h-pre").children, function (b) { b.setAttribute("aria-pressed", b.dataset.id === Hs.pose ? "true" : "false"); });
		var names = ["Index", "Middle", "Ring", "Little"];
		ro(hRo, Hs.st.f.map(function (r, i) { return { l: names[i] + " finger", v: f0(r[0]) + "° · " + f0(r[1]) + "° · " + f0(r[2]) + "°", s: "MCP · PIP · DIP" }; }).concat([{ l: "Thumb", v: f0(Hs.st.t.mcp) + "° · " + f0(Hs.st.t.ip) + "°", s: "MCP · IP, " + Math.round(Hs.st.t.opp * 100) + "% across the palm" }, { l: "Wrist", v: wristText(Hs.st.wrist || 0) }]));
		$("ha-h-view").textContent = Hs.xray ? "🖐 Skin" : "🦴 X-ray";
	}
	Object.keys(M.HAND_POSES).forEach(function (id) {
		var b = document.createElement("button"); b.type = "button"; b.dataset.id = id; b.textContent = M.HAND_POSES[id].name;
		b.onclick = function () { var t = M.handPreset(id); t.wrist = Hs.st.wrist || 0; hTarget = t; Hs.pose = id; Hs.teno = false; $("ha-h-teno").checked = false; hSync(true); sset({ h: { yaw: Hs.yaw, pitch: Hs.pitch, xray: Hs.xray, pose: id } }); Hs.dirty = true; };
		$("ha-h-pre").appendChild(b);
	});
	function hEase() {
		if (!hTarget) return false; var st = Hs.st, done = true, e = 0.22;
		for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var d = hTarget.f[i][j] - st.f[i][j]; if (Math.abs(d) > 0.3) done = false; st.f[i][j] += d * e; }
		["opp", "cmc", "mcp", "ip"].forEach(function (k) { var d = hTarget.t[k] - st.t[k]; if (Math.abs(d) > (k === "opp" ? 0.005 : 0.3)) done = false; st.t[k] += d * e; });
		if (done) { Hs.st = hTarget; hTarget = null; hSync(); } return true;
	}
	/* 3D projection */
	function hProj(p, W, H, sc) {
		var q = M.wristTilt(p, Hs.st.wrist || 0), y1 = q[1], z1 = q[2]; /* only the hand turns at the wrist; the forearm stays put */
		var cy = Math.cos(Hs.yaw * D2R), sy = Math.sin(Hs.yaw * D2R), cp = Math.cos(Hs.pitch * D2R), spp = Math.sin(Hs.pitch * D2R);
		var x2 = p[0] * cy + z1 * sy, z2 = -p[0] * sy + z1 * cy, y3 = y1 * cp - z2 * spp, z3 = y1 * spp + z2 * cp;
		var persp = 600 / (600 - z3);
		return [W / 2 + x2 * sc * persp, H * 0.56 - (y3 - 62) * sc * persp, z3, persp];
	}
	function hDraw() {
		var c = hX, W = Hs.W, H = Hs.H; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
		var sc = Math.min(W / 250, H / 270), hp = M.handPose(Hs.st), items = [], xr = Hs.xray;
		var skinA = xr ? 0.28 : 1, skinCol = "rgb(233,184,150)", skinDark = "rgb(170,118,88)";
		function cap(a, b, r, col, line, depthBias) { var A = hProj(a, W, H, sc), B = hProj(b, W, H, sc); items.push({ z: (A[2] + B[2]) / 2 + (depthBias || 0), f: function () { c.lineCap = "round"; c.strokeStyle = line; c.lineWidth = 2 * r * sc * (A[3] + B[3]) / 2 + 2; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); c.strokeStyle = col; c.lineWidth = 2 * r * sc * (A[3] + B[3]) / 2; c.stroke(); } }); }
		/* forearm */
		c.globalAlpha = 1;
		var fa = [[0, -95, 0], [0, -6, 0]];
		/* palm polygon */
		var F = hp.fingers, palm = [[-21, -2, 0], [-27, 22, 4], [F[0].pts[0][0] - 6, F[0].pts[0][1] - 4, 0], [F[1].pts[0][0], F[1].pts[0][1] + 1, 0], [F[2].pts[0][0], F[2].pts[0][1], 0], [F[3].pts[0][0] + 6, F[3].pts[0][1] - 4, 0], [24, 4, 0]];
		var pp = palm.map(function (p) { return hProj(p, W, H, sc); }), pz = pp.reduce(function (s, p) { return s + p[2]; }, 0) / pp.length;
		items.push({ z: pz - 4, f: function () { c.globalAlpha = skinA; c.fillStyle = skinCol; c.strokeStyle = skinDark; c.lineWidth = 1.5; c.lineJoin = "round"; c.beginPath(); pp.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); c.fill(); c.stroke(); c.globalAlpha = 1; } });
		var wrap = function (fn) { return function () { c.globalAlpha = skinA; fn(); c.globalAlpha = 1; }; };
		function skinCap(a, b, r, bias) { var A = hProj(a, W, H, sc), B = hProj(b, W, H, sc); items.push({ z: (A[2] + B[2]) / 2 + (bias || 0), f: wrap(function () { c.lineCap = "round"; c.strokeStyle = skinDark; c.lineWidth = 2 * r * sc * (A[3] + B[3]) / 2 + 2; c.beginPath(); c.moveTo(A[0], A[1]); c.lineTo(B[0], B[1]); c.stroke(); c.strokeStyle = skinCol; c.lineWidth = 2 * r * sc * (A[3] + B[3]) / 2; c.stroke(); }) }); }
		skinCap(fa[0], fa[1], 23, -30);
		F.forEach(function (f) { var R = [f.r, f.r * 0.86, f.r * 0.76]; for (var k = 0; k < 3; k++) skinCap(f.pts[k], f.pts[k + 1], R[k] * 0.98); skinCap(f.base, f.pts[0], f.r * 0.9, -2); });
		var T = hp.thumb, TR = [T.r * 1.35, T.r, T.r * 0.85]; for (var k2 = 0; k2 < 3; k2++) skinCap(T.pts[k2], T.pts[k2 + 1], TR[k2]);
		if (xr) {
			var bone = "#f3ead6", bl = "#9e927a";
			cap([-7, -90, 0], [-7, -5, 0], 5, bone, bl, 40); cap([7, -90, 0], [7, -6, 0], 4.5, bone, bl, 40);
			F.forEach(function (f) { cap(f.base, f.pts[0], 3.6, bone, bl, 40); var BR = [3.3, 2.8, 2.3]; for (var k = 0; k < 3; k++) cap(f.pts[k], f.pts[k + 1], BR[k], bone, bl, 40);
				/* flexor tendon on the palm side */
				var tp = f.pts.map(function (p) { return [p[0], p[1], p[2]]; });
				var n = 4.5; var tl = [[f.base[0], f.base[1] + 6, n + 4]].concat(tp.slice(0, 4).map(function (p, i) { return [p[0], p[1], p[2] + n * (1 - i * 0.2)]; }));
				for (var s = 0; s < tl.length - 1; s++) cap(tl[s], tl[s + 1], 1.1, COL.fdp, "rgba(0,0,0,0.6)", 60);
			});
			for (var k3 = 0; k3 < 3; k3++) cap(T.pts[k3], T.pts[k3 + 1], [3.8, 3.2, 2.7][k3], bone, bl, 40);
			[[-12, 6], [-4, 8], [4, 8], [12, 6], [-9, 0], [0, 1], [9, 0], [-16, 12]].forEach(function (cb) { var P = hProj([cb[0], cb[1], 0], W, H, sc); items.push({ z: P[2] + 40, f: function () { c.fillStyle = bone; c.strokeStyle = bl; c.beginPath(); c.arc(P[0], P[1], 3.4 * sc * P[3], 0, 7); c.fill(); c.stroke(); } }); });
		}
		items.sort(function (a, b) { return a.z - b.z; }); items.forEach(function (it) { it.f(); });
		/* fingernails (when the back of the hand faces us) */
		c.font = "600 12px system-ui,sans-serif"; c.fillStyle = COL.text; c.textAlign = "left"; c.textBaseline = "top"; c.fillText(Hs.pose === "custom" ? "Your pose" : (M.HAND_POSES[Hs.pose] || { name: "Webcam" }).name, 10, 10);
		c.fillStyle = COL.dim; c.font = "11px system-ui,sans-serif"; c.fillText("Drag to turn the hand", 10, 26);
		var vw = Math.cos(Hs.yaw * D2R) * Math.cos(Hs.pitch * D2R); c.textAlign = "right"; c.fillText(vw >= 0 ? "seeing the palm" : "seeing the back of the hand", W - 10, H - 18);
	}
	function hLayout() { var s = fitStage(hStage, function (w) { return w >= 700 ? 480 : Math.round(w * 1.1); }); Hs.W = s.W; Hs.H = s.H; Hs.dirty = true; }
	var hDrag = null;
	hCv.addEventListener("pointerdown", function (e) { hDrag = { x: e.clientX, y: e.clientY, yaw: Hs.yaw, pitch: Hs.pitch, id: e.pointerId }; hCv.setPointerCapture(e.pointerId); hCv.style.cursor = "grabbing"; });
	hCv.addEventListener("pointermove", function (e) { if (!hDrag) return; var dx = e.clientX - hDrag.x, dy = e.clientY - hDrag.y; if (e.pointerType === "touch" && Math.abs(dy) > Math.abs(dx) * 1.5 && Math.abs(dx) < 8) return; Hs.yaw = hDrag.yaw + dx * 0.5; Hs.pitch = clamp(hDrag.pitch + dy * 0.4, -80, 80); Hs.dirty = true; });
	function hUp() { if (hDrag) { hDrag = null; hCv.style.cursor = "grab"; sset({ h: { yaw: Hs.yaw, pitch: Hs.pitch, xray: Hs.xray, pose: Hs.pose } }); } }
	hCv.addEventListener("pointerup", hUp); hCv.addEventListener("pointercancel", hUp);
	hCv.addEventListener("keydown", function (e) { var d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (!d) return; Hs.yaw += d[0]; Hs.pitch = clamp(Hs.pitch + d[1], -80, 80); Hs.dirty = true; e.preventDefault(); });
	$("ha-h-view").onclick = function () { Hs.xray = !Hs.xray; hSync(true); Hs.dirty = true; sset({ h: { yaw: Hs.yaw, pitch: Hs.pitch, xray: Hs.xray, pose: Hs.pose } }); };
	$("ha-h-turn").onclick = function () { Hs.yaw = -22; Hs.pitch = 12; Hs.dirty = true; };
	$("ha-h-png").onclick = function () { png(hCv, "hand-3d"); };

	/* ---------- webcam (MediaPipe Hands, loaded only on request) ---------- */
	var Cam = { on: false, lm: null, stream: null, raf: 0, last: -1 };
	var MP_VER = "0.10.14", MP_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + MP_VER;
	var MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
	function camNote(t) { $("ha-cam-n").textContent = t; }
	$("ha-cam-btn").onclick = function () { if (Cam.on) camStop(); else camStart(); };
	$("ha-cam-f").onchange = function () { if (!$("ha-cam-f").checked) { Fs.cam = null; fSolve(); } };
	function camStart() {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camNote("This browser cannot use a webcam here."); return; }
		$("ha-cam-btn").disabled = true; camNote("Asking for the camera…");
		navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false }).then(function (stream) {
			Cam.stream = stream; var v = $("ha-cam-v"); v.srcObject = stream; v.hidden = false; $("ha-cam-c").hidden = false; return v.play();
		}).then(function () {
			if (Cam.lm) return Cam.lm; camNote("Downloading the hand tracker (about 8 MB, once)…");
			return new Function("u", "return import(u)")(MP_URL + "/vision_bundle.mjs").then(function (mp) {
				return mp.FilesetResolver.forVisionTasks(MP_URL + "/wasm").then(function (fs) {
					var opts = function (d) { return { baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: "VIDEO", numHands: 1 }; };
					return mp.HandLandmarker.createFromOptions(fs, opts("GPU")).catch(function () { return mp.HandLandmarker.createFromOptions(fs, opts("CPU")); });
				});
			});
		}).then(function (lm) {
			Cam.lm = lm; Cam.on = true; $("ha-cam-btn").disabled = false; $("ha-cam-btn").textContent = "■ Stop the webcam"; camNote("Show your hand to the camera, palm or back."); Hs.pose = "custom"; hTarget = null; camLoop();
		}).catch(function (err) {
			$("ha-cam-btn").disabled = false; camStop(); camNote(err && err.name === "NotAllowedError" ? "The camera was not allowed. You can allow it in the browser's address bar." : "Could not start the hand tracker: " + (err && err.message ? err.message : err));
		});
	}
	function camStop() {
		Cam.on = false; cancelAnimationFrame(Cam.raf); if (Cam.stream) Cam.stream.getTracks().forEach(function (t) { t.stop(); }); Cam.stream = null;
		$("ha-cam-v").hidden = true; $("ha-cam-c").hidden = true; $("ha-cam-btn").textContent = "📷 Copy my hand (webcam)"; if (Fs.cam) { Fs.cam = null; fSolve(); }
	}
	function camLoop() {
		if (!Cam.on) return; Cam.raf = requestAnimationFrame(camLoop);
		var v = $("ha-cam-v"); if (v.readyState < 2 || v.currentTime === Cam.last) return; Cam.last = v.currentTime;
		var res; try { res = Cam.lm.detectForVideo(v, performance.now()); } catch (e) { return; }
		var dc = $("ha-cam-c"), cx = dc.getContext("2d"); dc.width = v.videoWidth; dc.height = v.videoHeight; cx.clearRect(0, 0, dc.width, dc.height);
		if (!res || !res.landmarks || !res.landmarks.length) { camNote("No hand seen. Hold your hand up, fingers spread, about half a metre away."); return; }
		cx.fillStyle = "#34d399"; res.landmarks[0].forEach(function (p) { cx.beginPath(); cx.arc(p.x * dc.width, p.y * dc.height, 4, 0, 7); cx.fill(); });
		var A = M.anglesFromLandmarks((res.worldLandmarks && res.worldLandmarks[0]) || res.landmarks[0]); if (!A) return;
		var st = Hs.st, e = 0.5; for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) st.f[i][j] += (A.f[i][j] - st.f[i][j]) * e;
		["opp", "cmc", "mcp", "ip"].forEach(function (k) { st.t[k] += (A.t[k] - st.t[k]) * e; });
		camNote("Tracking your hand."); hSync(); Hs.dirty = true;
		if ($("ha-cam-f").checked) { var fr = M.fingerFromHand(st.f[0]); Fs.cam = [Fs.cfg.wrist, fr[1] * D2R, fr[2] * D2R, fr[3] * D2R]; Fs.disp = Fs.cam.slice(); fSolve(); }
	}

	/* ======================================================= 3. TENODESIS ======================================================= */
	var tStage = $("ha-t-stage"), tCv = $("ha-t-c"), tX = tCv.getContext("2d"), tRo = $("ha-t-ro");
	var Ts = { w: num(q.get("tw"), -70, 70, (saved.t && saved.t.w) || 40), k: num(saved.t && saved.t.k, 0.3, 2.5, 1), play: false, ph: 0, V: {}, res: null, disp: null, W: 600, H: 400, dirty: true, curve: null, chart: true };
	function tCfg(w) { var c = M.defaults(); c.wrist = w * D2R; c.kpScale = Ts.k; return c; }
	function tSolve() { Ts.res = M.solve(tCfg(Ts.w), Ts.res ? Ts.res.a.slice(1) : null); if (!Ts.disp) Ts.disp = Ts.res.a.slice(); tRead(); Ts.dirty = true; }
	function tCurve() {
		Ts.curve = []; var qq = null, pts = [[-112, -24], [-112, 24]];
		for (var w = -70; w <= 70; w += 5) { var r = M.solve(tCfg(w), qq); qq = r.a.slice(1); Ts.curve.push([w, Math.max(0, r.deg[1]) + Math.max(0, r.deg[2]) + Math.max(0, r.deg[3])]); if (w % 35 === 0) pts = pts.concat(skinShape(M.pose(r.a)).poly.filter(function (p) { return p[0] > -112; })); }
		Ts.box = bboxOf(pts);
	}
	function tRead() {
		var d = Ts.res.deg, T = Ts.res.T, bend = Math.max(0, d[1]) + Math.max(0, d[2]) + Math.max(0, d[3]);
		$("ha-tw").value = Math.round(Ts.w); $("ha-tw-v").textContent = wristText(Ts.w); $("ha-tk").value = Ts.k; $("ha-tk-v").textContent = Ts.k < 0.8 ? "loose" : Ts.k > 1.4 ? "tight" : "normal";
		ro(tRo, [{ l: "Wrist", v: wristText(Ts.w) }, { l: "Knuckle (MCP)", v: f0(d[1]) + "°" }, { l: "Middle joint (PIP)", v: f0(d[2]) + "°" }, { l: "End joint (DIP)", v: f0(d[3]) + "°" }, { l: "Total finger bend", v: f0(bend) + "°" },
			{ l: "Bending tendons", v: f1(T.fdp + T.fds) + " N", s: "stretched by the wrist" }, { l: "Straightening tendon", v: f1(T.edc) + " N" }]);
	}
	function tLayout() { var s = fitStage(tStage, function (w) { return w >= 900 ? 520 : w >= 600 ? 480 : Math.round(w * 1.2); }); Ts.W = s.W; Ts.H = s.H; Ts.V.snap = true; Ts.dirty = true; }
	function tDraw() {
		var c = tX, W = Ts.W, H = Ts.H; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
		var a = Ts.disp, cfg = tCfg(Ts.w), wide = W >= 640 && Ts.chart, ch = Ts.chart ? (wide ? 0 : Math.max(130, H * 0.32)) : 0;
		var tt = W < 560 ? 44 : 10, pic = { x: 0, y: tt + 20, w: wide ? W * 0.62 : W, h: H - tt - 20 - ch };
		if (!Ts.curve) tCurve();
		fitView(Ts.V, Ts.box, pic, 6);
		c.save(); c.beginPath(); c.rect(pic.x, 0, pic.w, pic.y + pic.h); c.clip();
		drawFinger(c, Ts.V, a, cfg, { show: { skin: true, nv: false, lab: false, arm: false, load: false }, T: Ts.res.T, knobs: { fdp: 0, fds: 0, edc: 0 } });
		c.restore();
		var Pp = M.pose(a), nm = ["", "MCP", "PIP", "DIP"]; for (var jj = 1; jj <= 3; jj++) { var ph2 = (Pp.phi[jj - 1] + Pp.phi[jj]) / 2, J = Pp.J[jj]; label(c, Ts.V, [J[0] - Math.sin(ph2) * 17, J[1] + Math.cos(ph2) * 17], nm[jj] + " " + f0(a[jj] * R2D) + "°", "#e2e8f0"); }
		label(c, Ts.V, [-100, -30], "bending muscles (relaxed)", "#fda4af", "left"); label(c, Ts.V, [-100, 28], "straightening muscle (relaxed)", "#fda4af", "left");
		/* wrist arc */
		var s0 = S(Ts.V, [0, 0]), R = 34 * Ts.V.k; c.strokeStyle = "#fbbf24"; c.lineWidth = 2; c.beginPath(); c.arc(s0[0], s0[1], R, 0, -Ts.w * D2R, Ts.w > 0); c.stroke();
		c.font = "600 12px system-ui,sans-serif"; c.fillStyle = COL.text; c.textAlign = "left"; c.textBaseline = "top"; c.fillText("Relaxed finger: no muscle is working", 10, tt);
		if (Ts.chart) { var r = wide ? { x: W * 0.66, y: 60, w: W * 0.31, h: H - 110 } : { x: 48, y: H - ch + 22, w: W - 64, h: ch - 50 }; tChart(c, r); }
	}
	function tChart(c, r) {
		if (!Ts.curve) tCurve(); var X = function (w) { return r.x + (w + 70) / 140 * r.w; }, Y = function (v) { return r.y + r.h - v / 240 * r.h; };
		c.save(); c.font = "11px system-ui,sans-serif"; c.lineWidth = 1; c.textAlign = "right"; c.textBaseline = "middle";
		for (var v = 0; v <= 240; v += 60) { c.strokeStyle = COL.grid; c.beginPath(); c.moveTo(r.x, Y(v)); c.lineTo(r.x + r.w, Y(v)); c.stroke(); c.fillStyle = COL.dim; c.fillText(v + "°", r.x - 4, Y(v)); }
		c.textAlign = "center"; c.textBaseline = "top"; [-60, -30, 0, 30, 60].forEach(function (w) { c.fillStyle = COL.dim; c.fillText(String(w).replace("-", "−"), X(w), r.y + r.h + 3); });
		c.fillText("wrist (° bent back)", r.x + r.w / 2, r.y + r.h + 16);
		c.strokeStyle = COL.axis; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
		c.strokeStyle = "#fbbf24"; c.lineWidth = 2; c.beginPath(); Ts.curve.forEach(function (p, i) { if (i) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); }); c.stroke();
		var d = Ts.res.deg, b = Math.max(0, d[1]) + Math.max(0, d[2]) + Math.max(0, d[3]); c.fillStyle = "#fbbf24"; c.strokeStyle = "#fff"; c.beginPath(); c.arc(X(Ts.w), Y(b), 5, 0, 7); c.fill(); c.stroke();
		c.fillStyle = COL.text; c.font = "600 11px system-ui,sans-serif"; c.textAlign = "left"; c.textBaseline = "bottom"; c.fillText("Finger bend against wrist angle", r.x, r.y - 4);
		c.restore();
	}
	$("ha-tw").addEventListener("input", function () { Ts.w = Number($("ha-tw").value); Ts.play = false; tPlayBtn(); tSolve(); });
	$("ha-tw").addEventListener("change", function () { sset({ t: { w: Ts.w, k: Ts.k } }); });
	$("ha-tk").addEventListener("input", function () { Ts.k = Number($("ha-tk").value); Ts.curve = null; tSolve(); });
	$("ha-tk").addEventListener("change", function () { sset({ t: { w: Ts.w, k: Ts.k } }); });
	$("ha-t-cmp").onchange = function () { Ts.chart = $("ha-t-cmp").checked; Ts.V.snap = true; Ts.dirty = true; };
	function tPlayBtn() { var b = $("ha-t-play"); b.setAttribute("aria-pressed", Ts.play ? "true" : "false"); b.textContent = Ts.play ? "❚❚ Pause" : "▶ Play"; }
	$("ha-t-play").onclick = function () { Ts.play = !Ts.play; if (Ts.play) Ts.ph = Math.asin(clamp(Ts.w / 60, -1, 1)); tPlayBtn(); };
	$("ha-t-png").onclick = function () { png(tCv, "hand-tenodesis"); };
	var tDragS = null;
	tCv.addEventListener("pointerdown", function (e) { var r = tCv.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], s0 = S(Ts.V, [0, 0]); if (p[0] < s0[0]) return; tDragS = { y: p[1], x: p[0], w: Ts.w }; tCv.setPointerCapture(e.pointerId); Ts.play = false; tPlayBtn(); });
	tCv.addEventListener("pointermove", function (e) { if (!tDragS) return; var r = tCv.getBoundingClientRect(), s0 = S(Ts.V, [0, 0]), p = [e.clientX - r.left, e.clientY - r.top]; var ang = Math.atan2(-(p[1] - s0[1]), p[0] - s0[0]) * R2D; Ts.w = clamp(Math.round(ang), -70, 70); tSolve(); });
	tCv.addEventListener("pointerup", function () { if (tDragS) { tDragS = null; sset({ t: { w: Ts.w, k: Ts.k } }); } });
	tCv.addEventListener("keydown", function (e) { if (e.key === "ArrowRight" || e.key === "ArrowUp") Ts.w = clamp(Ts.w + 2, -70, 70); else if (e.key === "ArrowLeft" || e.key === "ArrowDown") Ts.w = clamp(Ts.w - 2, -70, 70); else return; tSolve(); e.preventDefault(); });

	/* ======================================================= 4. GRIP & PINCH ======================================================= */
	var gStage = $("ha-g-stage"), gCv = $("ha-g-c"), gX = gCv.getContext("2d"), gRo = $("ha-g-ro");
	var Gs = { grip: (saved.g && M.GRIPS[saved.g.grip]) ? saved.g.grip : "tip", F: num(saved.g && saved.g.F, 0, 200, 10), pul: (saved.g && saved.g.pul) || "normal", unit: (saved.g && saved.g.unit) || "n", press: 0, pressing: false, pid: null, V: {}, W: 600, H: 420, dirty: true, pad: null };
	function gSave() { sset({ g: { grip: Gs.grip, F: Gs.F, pul: Gs.pul, unit: Gs.unit } }); }
	function fmtF(n) { return Gs.unit === "k" ? f1(n / 9.80665) + " kg" : Gs.unit === "l" ? f1(n / 4.44822) + " lb" : f1(n) + " N"; }
	function gForce() { return Gs.pressing || Gs.press > 0.05 ? Gs.press : Gs.F; }
	function gCompute() {
		var g = M.GRIPS[Gs.grip], a = g.deg.map(function (x) { return x * D2R; }), cfg = M.conditionCfg(Gs.pul), Fm = gForce(), dir = M.gripForceDir(g, a);
		var s = M.statics(a, cfg, [dir[0] * Fm, dir[1] * Fm], g.seg, g.u, g.v), T = { fdp: s.fdp, fds: s.fds, edc: s.edc, int: s.int };
		Gs.a = a; Gs.cfg = cfg; Gs.s = s; Gs.T = T; Gs.dir = dir; Gs.loads = M.pulleyLoads(a, cfg, T); Gs.ct = M.contact(Fm); Gs.Fm = Fm; Gs.dirty = true;
		var big = null; for (var k in Gs.loads) if (!big || Gs.loads[k] > Gs.loads[big]) big = k;
		var ratio = Fm > 0.01 ? (T.fdp + T.fds) / Fm : 0;
		ro(gRo, [{ l: "Force at the finger", v: fmtF(Fm) }, { l: "FDP (deep tendon)", v: fmtF(T.fdp), s: Fm > 0.01 ? f1(T.fdp / Fm) + " × the finger force" : "" }, { l: "FDS (shallow tendon)", v: fmtF(T.fds) },
			{ l: "Small muscles", v: fmtF(T.int) }, { l: "Extensor", v: fmtF(T.edc) }, { l: "Both bending tendons", v: f1(ratio) + " ×", s: "the force at the finger" },
			{ l: "Biggest pulley load", v: big ? big + " " + fmtF(Gs.loads[big]) : "–", c: big && Gs.loads[big] > 300 ? "is-bad" : "" },
			{ l: "Fingertip contact", v: f0(Gs.ct.area) + " mm²", s: "peak pressure " + f0(Gs.ct.peak) + " kPa" }]);
		if (!s.ok) gRo.insertAdjacentHTML("beforeend", '<div class="ha-ro is-bad"><span>Note</span><b>cannot balance</b><small>no tendon mix holds this pose</small></div>');
		$("ha-gf-v").textContent = fmtF(Gs.F); $("ha-g-note").textContent = M.GRIPS[Gs.grip].note;
		$("ha-gf-n").textContent = Gs.grip === "crimp" || Gs.grip === "open" ? "Hanging by four fingers, one finger takes about a quarter of your weight: 70 kg body ≈ 170 N per finger." : Gs.grip === "power" ? "One finger's share of a hard grip: often 50-150 N." : "A firm pinch is about 20-80 N.";
	}
	function gLayout() { var s = fitStage(gStage, function (w) { return w >= 640 ? Math.min(520, Math.round(w * 0.58)) : Math.round(w * 1.35); }); Gs.W = s.W; Gs.H = s.H; Gs.V.snap = true; Gs.dirty = true; }
	function heat(t) { /* 0..1 -> colour */ t = clamp(t, 0, 1); var stops = [[0, [30, 41, 120]], [0.25, [36, 120, 220]], [0.5, [60, 200, 150]], [0.75, [250, 210, 60]], [1, [240, 60, 50]]]; for (var i = 1; i < stops.length; i++) if (t <= stops[i][0]) { var a = stops[i - 1], b = stops[i], f = (t - a[0]) / (b[0] - a[0]); return "rgb(" + [0, 1, 2].map(function (j) { return Math.round(a[1][j] + (b[1][j] - a[1][j]) * f); }).join(",") + ")"; } return "rgb(240,60,50)"; }
	function gDraw() {
		var c = gX, W = Gs.W, H = Gs.H; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
		var wide = W >= 640, pic = wide ? { x: 0, y: 30, w: W * 0.6, h: H - 40 } : { x: 0, y: 30, w: W, h: H * 0.58 - 30 }, pad = wide ? { x: W * 0.62, y: 40, w: W * 0.36, h: H - 60 } : { x: 10, y: H * 0.6, w: W - 20, h: H * 0.4 - 12 };
		var a = Gs.a, cfg = Gs.cfg, G = fingerPts(a, cfg), n = G.skin.poly.length, X0 = Gs.s.at, d0 = Gs.dir;
		var box = bboxOf(G.skin.poly.filter(function (p, i) { return i >= 5 && i <= n - 6; }).concat([[X0[0] - d0[0] * 45, X0[1] - d0[1] * 45], [X0[0] - d0[0] * 30 - d0[1] * 16, X0[1] - d0[1] * 30 + d0[0] * 16]]));
		box[0] -= 6; box[1] -= 6; box[2] += 6; box[3] += 6;
		fitView(Gs.V, box, pic, 8);
		var g = M.GRIPS[Gs.grip], X = Gs.s.at, dir = Gs.dir, V = Gs.V;
		/* the object */
		var ob = [X[0] - dir[0] * 9, X[1] - dir[1] * 9], so = S(V, ob);
		c.fillStyle = "#5b6475"; c.strokeStyle = "#9aa3b5"; c.lineWidth = 1.5;
		if (Gs.grip === "power" || Gs.grip === "hook") { var rr = (Gs.grip === "power" ? 18 : 6) * V.k, cen = S(V, [X[0] - dir[0] * (Gs.grip === "power" ? 21 : 9), X[1] - dir[1] * (Gs.grip === "power" ? 21 : 9)]); c.beginPath(); c.arc(cen[0], cen[1], rr, 0, 7); c.fill(); c.stroke(); }
		else { c.save(); c.translate(so[0], so[1]); c.rotate(-Math.atan2(dir[1], dir[0]) + Math.PI / 2); c.beginPath(); if (c.roundRect) c.roundRect(-14 * V.k, -6 * V.k, 28 * V.k, 12 * V.k, 3 * V.k); else c.rect(-14 * V.k, -6 * V.k, 28 * V.k, 12 * V.k); c.fill(); c.stroke(); c.restore(); }
		drawFinger(c, V, a, cfg, { show: { skin: true, nv: false, lab: false, arm: false, load: true }, T: Gs.T, knobs: { fdp: 0, fds: 0, edc: 0 }, loads: Gs.loads, forearm: false });
		/* force arrow */
		var Fm = Gs.Fm, L = clamp(8 + Math.sqrt(Fm) * 3, 10, 50), st = [X[0] - dir[0] * (L + 2), X[1] - dir[1] * (L + 2)], s1 = S(V, st), s2 = S(V, X);
		c.strokeStyle = "#fde047"; c.fillStyle = "#fde047"; c.lineWidth = 3; c.beginPath(); c.moveTo(s1[0], s1[1]); c.lineTo(s2[0], s2[1]); c.stroke();
		var ang = Math.atan2(s2[1] - s1[1], s2[0] - s1[0]); c.beginPath(); c.moveTo(s2[0], s2[1]); c.lineTo(s2[0] - 11 * Math.cos(ang - 0.4), s2[1] - 11 * Math.sin(ang - 0.4)); c.lineTo(s2[0] - 11 * Math.cos(ang + 0.4), s2[1] - 11 * Math.sin(ang + 0.4)); c.closePath(); c.fill();
		label(c, V, [st[0] - dir[0] * 6, st[1] - dir[1] * 6], fmtF(Fm), "#fde047");
		/* tendon force tags at the left */
		var P = G.P; c.font = "600 12px system-ui,sans-serif"; c.textAlign = "left"; c.textBaseline = "top"; c.fillStyle = COL.text; c.fillText(g.name, 10, 10);
		var yy = 30; [["fdp", "FDP"], ["fds", "FDS"], ["int", "Small muscles"], ["edc", "Extensor"]].forEach(function (m) { c.fillStyle = COL[m[0]]; c.fillText(m[1] + " " + fmtF(Gs.T[m[0]]), 10, yy); yy += 16; });
		void P;
		/* fingertip pad pressure map */
		gPad(c, pad);
	}
	function gPad(c, r) {
		Gs.pad = r; var cx = r.x + r.w / 2, cy = r.y + r.h * 0.52, sc = Math.min(r.w / 26, r.h / 34) * 0.95, ct = Gs.ct, peak = ct.peak;
		c.save();
		/* fingertip outline seen from the palm side */
		c.fillStyle = "#e9b896"; c.strokeStyle = "#a8714f"; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy, 10 * sc, 14 * sc, 0, 0, 7); c.fill(); c.stroke();
		c.fillStyle = "#e9b896"; c.fillRect(cx - 10 * sc, cy, 20 * sc, 16 * sc); c.beginPath(); c.moveTo(cx - 10 * sc, cy); c.lineTo(cx - 10 * sc, cy + 16 * sc); c.moveTo(cx + 10 * sc, cy); c.lineTo(cx + 10 * sc, cy + 16 * sc); c.stroke();
		c.save(); c.beginPath(); c.ellipse(cx, cy, 10 * sc, 14 * sc, 0, 0, 7); c.rect(cx - 10 * sc, cy, 20 * sc, 16 * sc); c.clip();
		c.strokeStyle = "rgba(140,90,60,0.35)"; c.lineWidth = 1; for (var i = 1; i < 12; i++) { c.beginPath(); c.ellipse(cx, cy + 1 * sc, i * 0.9 * sc, i * 1.15 * sc, 0, Math.PI * 0.9, Math.PI * 2.1); c.stroke(); }
		/* Hertz contact: p(r) = peak * sqrt(1 - (r/a)^2) */
		if (Gs.Fm > 0.02) {
			var ax = ct.a * sc, by = ct.b * sc, cyy = cy - 1 * sc, maxP = Math.max(300, peak);
			for (var s = 1; s >= 0.02; s -= 0.04) { c.fillStyle = heat(peak * Math.sqrt(1 - s * s) / maxP); c.globalAlpha = 0.9; c.beginPath(); c.ellipse(cx, cyy, ax * s, by * s, 0, 0, 7); c.fill(); }
			c.globalAlpha = 1;
		}
		c.restore();
		/* legend */
		var lx = r.x + 8, ly = r.y + r.h - 16, lw = r.w - 16; for (var k = 0; k < 40; k++) { c.fillStyle = heat(k / 39); c.fillRect(lx + k * lw / 40, ly, lw / 40 + 1, 8); }
		c.font = "11px system-ui,sans-serif"; c.fillStyle = COL.dim; c.textAlign = "left"; c.textBaseline = "bottom"; c.fillText("0", lx, ly - 1); c.textAlign = "right"; c.fillText(f0(Math.max(300, peak)) + " kPa", lx + lw, ly - 1);
		c.textAlign = "center"; c.textBaseline = "top"; c.fillStyle = COL.text; c.font = "600 12px system-ui,sans-serif"; c.fillText(Gs.pressing ? "Pressing… " + fmtF(Gs.press) : "Press and hold the fingertip", cx, r.y);
		c.font = "11px system-ui,sans-serif"; c.fillStyle = COL.dim; c.fillText("contact " + f0(ct.area) + " mm² · peak " + f0(peak) + " kPa", cx, r.y + 16);
		c.restore();
	}
	gCv.addEventListener("pointerdown", function (e) {
		var r = gCv.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top], R = Gs.pad; if (!R || p[0] < R.x || p[0] > R.x + R.w || p[1] < R.y || p[1] > R.y + R.h) return;
		Gs.pressing = true; Gs.pid = e.pointerId; Gs.pType = e.pointerType; Gs.pr = e.pressure; gCv.setPointerCapture(e.pointerId); e.preventDefault();
	});
	gCv.addEventListener("pointermove", function (e) { if (Gs.pressing && e.pointerId === Gs.pid) Gs.pr = e.pressure; });
	function gUp(e) { if (Gs.pressing && (!e || e.pointerId === Gs.pid)) { Gs.pressing = false; } }
	gCv.addEventListener("pointerup", gUp); gCv.addEventListener("pointercancel", gUp);
	function gTick(dt) {
		var real = Gs.pressing && (Gs.pType === "pen" || (Gs.pType === "touch" && Gs.pr > 0 && Gs.pr !== 0.5 && Gs.pr !== 1));
		if (Gs.pressing) { if (real) Gs.press = Gs.pr * 60; else Gs.press = Math.min(60, Gs.press + dt * (8 + Gs.press * 0.6)); gCompute(); return true; }
		if (Gs.press > 0) { Gs.press = Math.max(0, Gs.press - dt * 60); if (Gs.press < 0.06) Gs.press = 0; gCompute(); return true; }
		return false;
	}
	Object.keys(M.GRIPS).forEach(function (id) { var b = document.createElement("button"); b.type = "button"; b.dataset.id = id; b.textContent = M.GRIPS[id].name; b.onclick = function () { Gs.grip = id; if (id === "crimp" || id === "open") Gs.F = Math.max(Gs.F, 170); else if (id === "power") Gs.F = Math.max(Gs.F, 60); gSyncG(); gCompute(); gSave(); Gs.V.snap = true; }; $("ha-g-pre").appendChild(b); });
	function gSyncG() { Array.prototype.forEach.call($("ha-g-pre").children, function (b) { b.setAttribute("aria-pressed", b.dataset.id === Gs.grip ? "true" : "false"); }); $("ha-gf").value = Gs.F; $("ha-gp").value = Gs.pul; setPressed([$("ha-gu-n"), $("ha-gu-k"), $("ha-gu-l2")], Gs.unit === "k" ? $("ha-gu-k") : Gs.unit === "l" ? $("ha-gu-l2") : $("ha-gu-n")); }
	$("ha-gf").addEventListener("input", function () { Gs.F = Number($("ha-gf").value); gCompute(); }); $("ha-gf").addEventListener("change", gSave);
	$("ha-gp").addEventListener("change", function () { Gs.pul = $("ha-gp").value; gCompute(); gSave(); });
	[["ha-gu-n", "n"], ["ha-gu-k", "k"], ["ha-gu-l2", "l"]].forEach(function (u) { $(u[0]).onclick = function () { Gs.unit = u[1]; gSyncG(); gCompute(); gNorms(); gSave(); }; });
	$("ha-g-png").onclick = function () { png(gCv, "hand-grip-forces"); };
	function gNorms() {
		var u = Gs.unit === "l" ? "lb" : "kg", cv = function (kg) { return Gs.unit === "l" ? f0(kg * 2.20462) : Gs.unit === "n" ? f0(kg * 9.80665) : f1(kg); }, uu = Gs.unit === "n" ? "N" : u;
		$("ha-norms").innerHTML = "<thead><tr><th>Age</th><th>Grip, men</th><th>Grip, women</th><th>Tip pinch, men</th><th>Tip pinch, women</th><th>Key pinch, men</th><th>Key pinch, women</th></tr></thead><tbody>" +
			M.NORMS.map(function (r) { return "<tr><td>" + r[0] + "</td>" + r.slice(1).map(function (v) { return "<td>" + cv(v) + " " + uu + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody>";
		gYour();
	}
	function gYour() {
		var kg = num($("ha-yg").value, 1, 120, null), out = $("ha-yg-out"); if (kg == null) { out.textContent = ""; return; }
		var N = kg * 9.80665, g = M.GRIPS.power, a = g.deg.map(function (x) { return x * D2R; }), dir = M.gripForceDir(g, a), parts = [];
		["index", "middle", "ring", "little"].forEach(function (f) { var Ff = N * M.GRIP_SHARE[f], s = M.statics(a, M.defaults(), [dir[0] * Ff, dir[1] * Ff], g.seg, g.u, g.v); parts.push(f + " finger about " + fmtF(Ff) + " (its two bending tendons together about " + fmtF(s.fdp + s.fds) + ")"); });
		out.textContent = "A " + f1(kg) + " kg grip shares out roughly as: " + parts.join("; ") + ". The thumb and palm push back against all of it.";
		sset({ yg: kg });
	}
	$("ha-yg").addEventListener("input", gYour); if (saved.yg) $("ha-yg").value = saved.yg;

	/* ======================================================= loop / sizing / start ======================================================= */
	var lastT = 0;
	function frame(t) {
		requestAnimationFrame(frame); var dt = Math.min(0.05, (t - (lastT || t)) / 1000); lastT = t;
		if (document.hidden) return;
		if (tab === "finger") {
			var tgt = Fs.res.a, moved = false; for (var i = 0; i < 4; i++) { var d = tgt[i] - Fs.disp[i]; if (Math.abs(d) > 1e-4) { Fs.disp[i] += d * Math.min(1, dt * 12); moved = true; } else Fs.disp[i] = tgt[i]; }
			if (moved || Fs.dirty) { var mv = fDraw(); Fs.dirty = mv; }
		} else if (tab === "hand") { var e2 = hEase(); if (e2 || Hs.dirty) { hDraw(); Hs.dirty = false; } }
		else if (tab === "teno") {
			if (Ts.play) { Ts.ph += dt * 1.2; Ts.w = Math.round(60 * Math.sin(Ts.ph)); tSolve(); }
			var tg = Ts.res.a, mvd = false; for (var j = 0; j < 4; j++) { var dd = tg[j] - Ts.disp[j]; if (Math.abs(dd) > 1e-4) { Ts.disp[j] += dd * Math.min(1, dt * 12); mvd = true; } else Ts.disp[j] = tg[j]; }
			if (mvd || Ts.dirty) { tDraw(); Ts.dirty = false; }
		} else if (tab === "force") { if (gTick(dt) || Gs.dirty) { gDraw(); Gs.dirty = false; } }
	}
	function onResize() { if (tab === "finger") fLayout(); else if (tab === "hand") hLayout(); else if (tab === "teno") tLayout(); else if (tab === "force") gLayout(); }
	var rT; window.addEventListener("resize", function () { clearTimeout(rT); rT = setTimeout(onResize, 60); });
	document.addEventListener("fullscreenchange", function () { setTimeout(onResize, 60); });
	if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rT); rT = setTimeout(onResize, 60); }).observe(root);
	fSync(); fSolve(); hSync(); tSolve(); gSyncG(); gCompute(); gNorms(); setTab(tab, true);
	requestAnimationFrame(frame);
	window.MESHandDebug = { Fs: Fs, Hs: Hs, Ts: Ts, Gs: Gs, fSolve: fSolve, setCond: setCond, setTab: setTab, hDraw: function () { hDraw(); }, pose: function (id) { Hs.st = M.handPreset(id); Hs.pose = id; hTarget = null; hSync(); hDraw(); }, draw: function () { fDraw(); hDraw(); tDraw(); gDraw(); } };
})();
