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
		{ id: "hook", name: "Hook (FDP + FDS, no small muscles)", pull: { fdp: 22, fds: 18, edc: 4, int: 0 } },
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
