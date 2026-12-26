/* MESBowlPins: the pin deck in the Rapier 0.14 rigid-body engine (window.MESBowlPins, or require() with a RAPIER module in the tests).
   World: x = right, y = up, z = -d (d = metres from the foul line, see lib.js). Only physics, no drawing. */
(function (root) {
	"use strict";
	var B = typeof module !== "undefined" && module.exports ? require("./lib.js") : root.MESBowl, HEAD = B.LANE.len;
	/* outline [height, radius] of a ten-pin pin in metres (published dimensions), the others are scaled; candlepins are thin at both ends */
	var TEN = [[0, 0.0258], [0.019, 0.0359], [0.0572, 0.0496], [0.0857, 0.0573], [0.1143, 0.0605], [0.1492, 0.058], [0.1842, 0.047], [0.2191, 0.0314], [0.2381, 0.025], [0.254, 0.0228], [0.2762, 0.0238], [0.2985, 0.0266], [0.3207, 0.0306], [0.3429, 0.0323], [0.362, 0.0285], [0.374, 0.019], [0.381, 0]];
	var CAN = [[0, 0.0225], [0.04, 0.026], [0.1, 0.0325], [0.15, 0.036], [0.2, 0.0373], [0.25, 0.036], [0.3, 0.0325], [0.36, 0.026], [0.4, 0.0225], [0.4, 0]];
	function outline(t) { var p = B.TYPES[t].pin; if (p.candle) return CAN; var k = p.h / 0.381, w = k * p.w; return TEN.map(function (q) { return [q[0] * k, q[1] * w]; }); }
	function hull(prof, a, b) { var o = []; prof.forEach(function (q) { if (q[0] < a - 1e-9 || q[0] > b + 1e-9) return; if (q[1] < 1e-6) { o.push(0, q[0], 0); return; } for (var i = 0; i < 14; i++) { var g = i / 14 * Math.PI * 2; o.push(Math.cos(g) * q[1], q[0], Math.sin(g) * q[1]); } }); return new Float32Array(o); }

	function Deck(R, t) {
		var T = B.TYPES[t], L = B.LANE, w = this.w = new R.World({ x: 0, y: -9.81, z: 0 }), fix = w.createRigidBody(R.RigidBodyDesc.fixed());
		this.R = R; this.t = t; w.timestep = 1 / 240; try { w.integrationParameters.numSolverIterations = 6; } catch (e) { /* older build */ }
		function box(hx, hy, hz, x, y, z, fr, e, rot) { var c = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fr).setRestitution(e); if (rot) c.setRotation(rot); w.createCollider(c, fix); }
		var end = HEAD + L.deck, g = L.half + L.gutter, a = 9;
		box(L.half, 0.1, (end - a) / 2, 0, -0.1, -(a + end) / 2, 0.28, 0.35);                                       // lane and pin deck
		[-1, 1].forEach(function (s) {
			box(L.gutter / 2, 0.05, (end - a) / 2, s * (L.half + L.gutter / 2), -0.1 - 0.05 + 0.012, -(a + end) / 2, 0.3, 0.2);   // gutter floor
			box(0.05, 0.5, 1.5, s * (g + 0.05), 0.35, -(HEAD + 0.75), 0.35, 0.45);                                   // kickback walls beside the pins
		});
		box(g + 0.1, 0.05, 0.6, 0, -0.3, -(end + 0.6), 0.6, 0.1);                                                    // pit floor
		box(g + 0.1, 0.6, 0.05, 0, 0.3, -(end + 0.95), 0.6, 0.08);                                                   // pit cushion
		this.prof = outline(t); this.pins = []; this.ball = null; this.time = 0; this.hits = []; this.ev = new R.EventQueue(true);
		var p = T.pin, cut = p.candle ? 0.2 : 0.254 * p.h / 0.381, self = this; this.cut = cut;
		this.shapes = [hull(this.prof, 0, cut), hull(this.prof, cut, p.h)];
		this.make = function (x, d) {
			var b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 0.0005, -d).setLinearDamping(0.05).setAngularDamping(0.25).setCcdEnabled(true));
			self.shapes.forEach(function (h, i) { w.createCollider(R.ColliderDesc.convexHull(h).setMass(p.m * (i ? (p.candle ? 0.5 : 0.2) : (p.candle ? 0.5 : 0.8))).setFriction(0.32).setRestitution(p.e).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), b); });
			return b;
		};
	}
	/* stand the pins of a mask up (all others are taken away); spots = [[x, d]...] keeps pins where they slid to */
	Deck.prototype.rack = function (mask, spots) {
		var self = this, A = B.TYPES[this.t].at; this.pins.forEach(function (p) { if (p.b) self.w.removeRigidBody(p.b); }); this.dropBall(); this.pins = [];
		A.forEach(function (q, i) { var s = spots && spots[i] || [q[0], HEAD + q[1]]; self.pins.push({ i: i, b: mask & 1 << i ? self.make(s[0], s[1]) : null, x0: s[0], d0: s[1], up: !!(mask & 1 << i), out: false }); });
		for (var k = 0; k < 30; k++) this.w.step(); this.time = 0; this.hits = []; return this;
	};
	Deck.prototype.dropBall = function () { if (this.ball) { this.w.removeRigidBody(this.ball); this.ball = null; } };
	/* hand the ball over from the lane formula: s = state of lib.step (x, d, vx, vd, rx, rd, gut) */
	Deck.prototype.throwBall = function (s) {
		var R = this.R, q = B.TYPES[this.t].ball, y = s.gut ? q.r - 0.086 : q.r; this.dropBall();
		this.ball = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(s.x, y + 0.0005, -s.d).setLinvel(s.vx, 0, -s.vd).setAngvel({ x: -s.rd / q.r, y: 0, z: -s.rx / q.r }).setCcdEnabled(true));
		this.w.createCollider(R.ColliderDesc.ball(q.r).setMass(q.m).setFriction(0.2).setRestitution(0.35).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), this.ball); this.time = 0;
	};
	Deck.prototype.step = function () {
		var self = this; this.w.step(this.ev); this.time += this.w.timestep; this.ev.drainCollisionEvents(function (a, b, on) { if (on) self.hits.push(self.time); });
	};
	function upright(b) { var q = b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); }
	Deck.prototype.isUp = function (p) { if (!p.b) return false; var c = p.b.translation(); return upright(p.b) > 0.86 && c.y > -0.03 && -c.z < HEAD + B.LANE.deck && Math.abs(c.x) < B.LANE.half + 0.02; };
	/* everything at rest (or out of play)? */
	Deck.prototype.quiet = function () {
		var self = this; return this.pins.every(function (p) { if (!p.b) return true; var c = p.b.translation(), v = p.b.linvel(), a = p.b.angvel(); if (c.y < -0.2) return true; var s = Math.hypot(v.x, v.y, v.z) + 0.05 * Math.hypot(a.x, a.y, a.z); return s < (self.isUp(p) ? 0.03 : 0.25); });
	};
	/* bit mask of the pins that stand, and where */
	Deck.prototype.standing = function () { var self = this, m = 0; this.pins.forEach(function (p) { if (self.isUp(p)) m |= 1 << p.i; }); return m; };
	Deck.prototype.spots = function () { return this.pins.map(function (p) { if (!p.b) return null; var c = p.b.translation(); return [c.x, -c.z]; }); };
	/* after a throw: clear the ball and the fallen pins, except the lying wood of candlepins that is still on the lane */
	Deck.prototype.sweep = function (keepWood) {
		var self = this; this.dropBall(); this.pins.forEach(function (p) { if (!p.b) return; var up = self.isUp(p), c = p.b.translation(); if (up || (keepWood && c.y > -0.02 && Math.abs(c.x) < B.LANE.half && -c.z < HEAD + B.LANE.deck)) { p.b.setLinvel({ x: 0, y: 0, z: 0 }, true); p.b.setAngvel({ x: 0, y: 0, z: 0 }, true); p.up = up; } else { self.w.removeRigidBody(p.b); p.b = null; p.up = false; } });
	};
	/* a whole throw without drawing: returns the mask that still stands */
	Deck.prototype.sim = function (th, oil) {
		var s = B.run(this.t, th, oil, HEAD - 0.75), n = 0; this.throwBall(s); while (n++ < 240 * 6) { this.step(); if (n > 300 && n % 24 === 0 && this.quiet()) break; } return this.standing();
	};
	Deck.prototype.free = function () { this.w.free(); this.ev.free(); };
	var api = { create: function (R, t) { return new Deck(R, t); }, outline: outline, HEAD: HEAD };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESBowlPins = api;
})(typeof window !== "undefined" ? window : this);
