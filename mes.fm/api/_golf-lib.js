/* MES Golf (mes.fm/golf): physics, courses, rules, computer player, codes. Pure: no DOM. window.MESGolf / module.exports.
   Byte-identical copy at mes.fm/api/_golf-lib.js (cp after editing; the tests check).
   Metres, seconds. x = right, y = from the tee towards the green, z = up.
   The server decides by playing every shot again, so only + - * / and sqrt are used (sin, pow ... may differ in the last digit between
   browsers and Node; a test forbids them). A shot is whole numbers only: {c club, a aim in 1/100 degree (0 = +y, clockwise), p power 0..1000,
   e strike error -100..100, s shape -5 (draw) .. 5 (fade), t time in 1/100 s 0..1199 (moving things of the mini-golf)}. */
(function (root) {
	"use strict";
	var G = {}, sqrt = Math.sqrt, abs = Math.abs, floor = Math.floor;
	var GR = 9.81, R = 0.02135, CUP = 0.054; G.R = R; G.CUP = CUP;
	G.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
	var clamp = G.clamp;
	/* sine and cosine of degrees with + - * / only */
	function sind(d) {
		d = d - 360 * floor(d / 360); var s = 1; if (d >= 180) { d -= 180; s = -1; } if (d > 90) d = 180 - d;
		var x = d * 0.017453292519943295, y = x * x;
		return s * x * (1 - y / 6 * (1 - y / 20 * (1 - y / 42 * (1 - y / 72 * (1 - y / 110 * (1 - y / 156))))));
	}
	function cosd(d) { return sind(d + 90); }
	G.sind = sind; G.cosd = cosd;
	/* the angle (degrees, 0 = +y, clockwise) of a direction: only for aiming, never inside the simulation */
	G.bearing = function (dx, dy) { var a = Math["atan2"](dx, dy) * 57.29577951308232; return a < 0 ? a + 360 : a; };
	/* a small repeatable random generator (whole numbers, exact in every engine) */
	G.rng = function (seed) { var s = (seed % 233280 + 233280) % 233280; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };
	function smooth(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }

	/* ---------- clubs: ball speed at full power, launch angle, back spin (a good amateur) ---------- */
	G.CLUBS = [
		{ k: "D", n: "Driver", v: 67.5, la: 12.5, rpm: 2600, loft: 10.5, kind: "wood", use: "The longest club. Only from the tee: the ball stands on a small peg." },
		{ k: "3W", n: "3-wood", v: 62.5, la: 12.5, rpm: 3400, loft: 15, kind: "wood", use: "Long shots from the tee or from the short grass." },
		{ k: "5W", n: "5-wood", v: 59.5, la: 14, rpm: 4100, loft: 18, kind: "wood", use: "Long shots that fly higher and stop sooner." },
		{ k: "4H", n: "4-hybrid", v: 56, la: 15, rpm: 4500, loft: 22, kind: "hybrid", use: "Half wood, half iron: easy to hit, also from the rough." },
		{ k: "5i", n: "5-iron", v: 52.5, la: 16, rpm: 5100, loft: 26, kind: "iron", use: "Long approach shots." },
		{ k: "6i", n: "6-iron", v: 49.5, la: 17.5, rpm: 5700, loft: 29, kind: "iron", use: "Approach shots from about 150 metres." },
		{ k: "7i", n: "7-iron", v: 46.5, la: 19, rpm: 6400, loft: 33, kind: "iron", use: "The club most people learn with." },
		{ k: "8i", n: "8-iron", v: 43.5, la: 21.5, rpm: 7100, loft: 37, kind: "iron", use: "Shorter and higher than the 7-iron." },
		{ k: "9i", n: "9-iron", v: 40.5, la: 24.5, rpm: 7700, loft: 41, kind: "iron", use: "High shots that stop quickly on the green." },
		{ k: "PW", n: "Pitching wedge", v: 37, la: 28, rpm: 8200, loft: 46, kind: "wedge", use: "About 100 metres and less." },
		{ k: "SW", n: "Sand wedge", v: 31.5, la: 34, rpm: 8800, loft: 56, kind: "wedge", use: "Made to slide through sand. Also for short, high shots." },
		{ k: "LW", n: "Lob wedge", v: 26.5, la: 42, rpm: 8800, loft: 60, kind: "wedge", use: "Very short and very high, for example over a bunker." },
		{ k: "P1", n: "Putter, short", v: 2.1, la: 0, rpm: 0, loft: 3, kind: "putter", roll: 4, use: "Rolls the ball on the green. This range is for putts up to about 4 metres." },
		{ k: "P2", n: "Putter", v: 3.85, la: 0, rpm: 0, loft: 3, kind: "putter", roll: 13, use: "Rolls the ball on the green, up to about 13 metres." },
		{ k: "P3", n: "Putter, long", v: 6.4, la: 0, rpm: 0, loft: 3, kind: "putter", roll: 37, use: "For very long putts." },
		{ k: "MP", n: "Mini-golf putter", v: 6.2, la: 0, rpm: 0, loft: 3, kind: "putter", roll: 25, use: "The only club you need in mini-golf." }
	];
	G.CI = {}; G.CLUBS.forEach(function (c, i) { G.CI[c.k] = i; });
	G.isPutter = function (i) { return G.CLUBS[i].kind === "putter"; };

	/* ---------- the ground ---------- decel = how fast a rolling ball slows down; e = bounce; mu = grip; v / spin = what the lie takes away */
	G.SURF = {
		tee: { n: "Tee", decel: 1.4, e: 0.38, mu: 0.6, v: 1, spin: 1 },
		fairway: { n: "Fairway", decel: 1.8, e: 0.36, mu: 0.6, v: 1, spin: 1 },
		fringe: { n: "Fringe", decel: 1, e: 0.33, mu: 0.6, v: 1, spin: 1 },
		green: { n: "Green", decel: 0.55, e: 0.3, mu: 0.6, v: 1, spin: 1 },
		rough: { n: "Rough", decel: 4.2, e: 0.22, mu: 0.65, v: 0.9, spin: 0.6 },
		deep: { n: "Deep rough", decel: 6.5, e: 0.16, mu: 0.7, v: 0.76, spin: 0.45 },
		sand: { n: "Bunker", decel: 10, e: 0.05, mu: 0.6, v: 0.62, spin: 0.6 },
		water: { n: "Water", decel: 9, e: 0, mu: 0, v: 0, spin: 0 },
		ob: { n: "Out of bounds", decel: 5, e: 0.2, mu: 0.5, v: 0, spin: 0 },
		felt: { n: "Carpet", decel: 0.75, e: 0.3, mu: 0.4, v: 1, spin: 1 },
		msand: { n: "Sand", decel: 5, e: 0.1, mu: 0.5, v: 0.7, spin: 1 }
	};
	/* what a club gets out of a lie: the sand wedge is made for sand, hybrids and wedges cope with rough, woods do not */
	G.lie = function (surf, ci) {
		var s = G.SURF[surf] || G.SURF.rough, c = G.CLUBS[ci], v = s.v;
		if (surf === "sand") v = c.k === "SW" ? 0.86 : c.k === "LW" ? 0.8 : c.kind === "wedge" ? 0.7 : c.kind === "iron" ? 0.6 : 0.4;
		else if (surf === "rough" || surf === "deep") { if (c.kind === "wood") v -= surf === "deep" ? 0.24 : 0.09; else if (c.kind === "hybrid" || c.kind === "wedge") v += surf === "deep" ? 0.06 : 0.04; }
		if (c.k === "D" && surf !== "tee") v *= 0.8;
		if (c.kind === "putter") v = surf === "sand" ? 0.3 : 1;
		return { v: v, spin: s.spin };
	};

	/* ---------- courses ----------
	   line = the middle of the fairway, w = half its width, from = where it begins; green [x, y, a, b, turn, tilt right %, tilt up %];
	   pins = offsets on the green; sand / water = ellipses [x, y, a, b, turn]; hills [x, y, size, height]; trees = how many, ob = limit beside the line */
	var PARK = [
		{ n: "First steps", par: 4, line: [[0, 0], [0, 150], [12, 305]], w: 19, from: 70, green: [14, 318, 13, 15, 0, 1.2, 2], pins: [[0, 2], [-5, -5], [5, 6]], sand: [[-6, 303, 6, 4, 20], [33, 316, 5, 8, 0]], water: [], hills: [[-60, 130, 50, 5], [70, 230, 60, 6]], trees: 90, ob: 58, tip: "A gentle start: a wide fairway and nothing in the way." },
		{ n: "Over the pond", par: 3, line: [[0, 0], [0, 128]], w: 10, from: 112, green: [0, 136, 13, 11, 0, -1, 2.5], pins: [[0, 0], [6, 2], [-6, -2]], sand: [[-18, 130, 5, 6, 0], [16, 146, 6, 4, 0]], water: [[2, 86, 34, 26, 0]], hills: [[-50, 60, 40, 4], [50, 150, 45, 6]], trees: 70, ob: 52, tip: "The ball has to carry the whole pond. Take one club more than you think." },
		{ n: "The long walk", par: 5, line: [[0, 0], [-8, 200], [-50, 330], [-46, 452]], w: 18, from: 80, green: [-46, 466, 14, 14, 0, 1.5, 1.5], pins: [[0, 0], [6, -5], [-6, 4]], sand: [[14, 215, 6, 11, 10], [-72, 330, 6, 10, 0], [-30, 452, 5, 7, 0], [-64, 458, 5, 7, 0]], water: [], hills: [[40, 100, 60, 7], [-100, 240, 60, 8], [0, 400, 70, 6]], trees: 130, ob: 60, tip: "Three good shots bring you to the green. Two long ones can too." },
		{ n: "Dogleg right", par: 4, line: [[0, 0], [0, 190], [78, 305]], w: 17, from: 70, green: [88, 317, 13, 13, 0, -1.5, 1.5], pins: [[0, 0], [5, 5], [-5, -4]], sand: [[24, 186, 8, 6, 30], [70, 326, 5, 7, 40], [102, 306, 6, 4, 0]], water: [], hills: [[60, 150, 45, 8], [-60, 220, 55, 5]], trees: 130, ob: 56, tip: "The hole bends to the right like the leg of a dog. Aim at the corner, not at the flag." },
		{ n: "Little one", par: 3, line: [[0, 0], [0, 98]], w: 10, from: 86, green: [0, 106, 10, 9, 0, 2, 2.5], pins: [[0, 0], [4, 3], [-4, -2]], sand: [[-14, 100, 4, 7, 0], [14, 100, 4, 7, 0], [0, 92, 8, 3, 0]], water: [], hills: [[0, 120, 45, 5], [40, 40, 40, 5]], trees: 70, ob: 48, tip: "Short, but with sand on three sides. A high shot stops best." },
		{ n: "The lake", par: 4, line: [[0, 0], [-6, 180], [8, 340]], w: 17, from: 80, green: [10, 354, 14, 13, 0, 1.5, 2], pins: [[-2, 2], [6, -3], [-6, 4]], sand: [[-22, 210, 6, 10, 0], [-10, 350, 5, 7, 0]], water: [[44, 245, 24, 62, 0], [38, 346, 13, 12, 0]], hills: [[-70, 120, 60, 7], [-60, 320, 50, 7]], trees: 100, ob: 60, tip: "Water all along the right side. Aim a little to the left." },
		{ n: "Two streams", par: 5, line: [[0, 0], [10, 210], [46, 340], [40, 470]], w: 18, from: 80, green: [40, 484, 14, 13, 0, -1.5, 2], pins: [[0, 0], [6, 4], [-6, -4]], sand: [[-14, 205, 6, 9, 0], [68, 350, 5, 10, 0], [58, 478, 5, 7, 0]], water: [[14, 258, 46, 5, 12], [42, 448, 44, 5, 0]], hills: [[-60, 90, 60, 6], [90, 230, 60, 8], [-20, 420, 60, 6]], trees: 120, ob: 62, tip: "Two streams cross the fairway. Stop before the first one, or fly over it." },
		{ n: "Uphill", par: 3, line: [[0, 0], [0, 150]], w: 11, from: 130, green: [0, 160, 13, 12, 0, 0, 3], pins: [[0, 0], [6, 3], [-6, -3]], sand: [[-17, 152, 6, 5, 0], [15, 170, 5, 5, 0]], water: [], hills: [[0, 178, 75, 13], [-55, 80, 40, 5]], trees: 90, ob: 52, tip: "The green lies about ten metres higher than the tee: play it one club longer." },
		{ n: "Home", par: 4, line: [[0, 0], [-10, 190], [-56, 348]], w: 18, from: 70, green: [-62, 362, 15, 14, 0, 1.5, 1.5], pins: [[0, 0], [7, -4], [-6, 5]], sand: [[14, 196, 6, 11, 0], [-42, 352, 5, 8, 0], [-82, 356, 5, 7, 0]], water: [[-78, 258, 26, 30, 0]], hills: [[70, 120, 60, 7], [20, 330, 60, 9]], trees: 110, ob: 60, tip: "The last hole bends to the left around a pond." }
	];
	var LINKS = [
		{ n: "Harbour view", par: 4, line: [[0, 0], [6, 180], [-4, 330]], w: 20, from: 60, green: [-4, 344, 16, 14, 0, 1.5, 1], pins: [[0, 0], [7, 4], [-7, -4]], sand: [[22, 200, 3.5, 3.5, 0], [-18, 220, 3.5, 3.5, 0], [14, 334, 3.5, 3.5, 0], [-22, 338, 3.5, 3.5, 0]], water: [], hills: [[-34, 110, 22, 5], [38, 160, 24, 6], [-36, 260, 22, 5], [36, 300, 22, 5]], trees: 8, ob: 60, tip: "A links course by the sea: hardly any trees, but wind and small deep bunkers." },
		{ n: "Lighthouse", par: 3, line: [[0, 0], [0, 142]], w: 10, from: 126, green: [0, 150, 15, 11, 0, 1, 2], pins: [[0, 0], [8, 1], [-8, 0]], sand: [[-10, 135, 3.5, 3.5, 0], [6, 134, 3.5, 3.5, 0], [20, 150, 3.5, 3.5, 0]], water: [[-52, 100, 24, 90, 0]], hills: [[34, 70, 24, 6], [32, 130, 20, 5]], trees: 4, ob: 80, tip: "The sea is on the left. The wind often pushes the ball around here." },
		{ n: "Long dunes", par: 5, line: [[0, 0], [20, 190], [10, 330], [44, 460]], w: 19, from: 70, green: [48, 474, 16, 15, 0, -1.5, 1.5], pins: [[0, 0], [7, 5], [-7, -4]], sand: [[42, 205, 3.5, 3.5, 0], [-2, 230, 3.5, 3.5, 0], [30, 340, 3.5, 3.5, 0], [34, 462, 3.5, 3.5, 0], [66, 468, 3.5, 3.5, 0]], water: [], hills: [[-26, 110, 24, 7], [56, 130, 26, 7], [-24, 290, 24, 7], [52, 390, 24, 6], [4, 420, 22, 5]], trees: 6, ob: 60, tip: "Dunes on both sides. Three straight shots beat two wild ones." },
		{ n: "The burn", par: 4, line: [[0, 0], [-12, 170], [4, 300]], w: 18, from: 60, green: [6, 318, 15, 12, 0, 1, 2.5], pins: [[0, 1], [7, 3], [-7, 2]], sand: [[-34, 190, 3.5, 3.5, 0], [10, 195, 3.5, 3.5, 0], [26, 318, 3.5, 3.5, 0]], water: [[4, 294, 60, 3.6, 4]], hills: [[32, 100, 24, 6], [-44, 260, 24, 6]], trees: 6, ob: 60, tip: "A burn is a small stream. This one runs right in front of the green." },
		{ n: "Postage stamp", par: 3, line: [[0, 0], [0, 104]], w: 8, from: 94, green: [0, 112, 8, 10, 0, 0, 2.5], pins: [[0, 0], [2, 5], [-2, -5]], sand: [[-13, 106, 3.5, 4.5, 0], [13, 104, 3.5, 4.5, 0], [13, 118, 3.5, 3.5, 0], [-13, 119, 3.5, 3.5, 0]], water: [], hills: [[-32, 100, 22, 7], [34, 60, 24, 5]], trees: 4, ob: 50, tip: "The smallest green of the course, small as a stamp." },
		{ n: "Along the beach", par: 4, line: [[0, 0], [-14, 190], [10, 355]], w: 19, from: 70, green: [14, 370, 15, 14, 0, -1.5, 1.5], pins: [[0, 0], [6, 5], [-6, -5]], sand: [[8, 215, 3.5, 3.5, 0], [-34, 235, 3.5, 3.5, 0], [-6, 362, 3.5, 3.5, 0]], water: [[70, 210, 26, 210, 0]], hills: [[-46, 110, 24, 7], [-44, 320, 24, 7]], trees: 5, ob: 85, tip: "The beach is on the right, all the way to the green." },
		{ n: "Short and tricky", par: 4, line: [[0, 0], [0, 160], [-30, 262]], w: 15, from: 60, green: [-34, 274, 12, 12, 0, 2, 2], pins: [[0, 0], [4, 4], [-4, -4]], sand: [[-22, 175, 3.5, 3.5, 0], [14, 185, 3.5, 3.5, 0], [-18, 268, 3.5, 3.5, 0], [-50, 270, 3.5, 3.5, 0], [-32, 256, 3.5, 3.5, 0]], water: [], hills: [[28, 90, 22, 6], [-46, 150, 24, 8], [8, 262, 20, 6]], trees: 6, ob: 56, tip: "No need for the driver: an iron and a wedge are enough." },
		{ n: "The big one", par: 5, line: [[0, 0], [-10, 200], [26, 350], [0, 482]], w: 18, from: 70, green: [-2, 496, 16, 15, 0, 1.5, 1.5], pins: [[0, 0], [7, -4], [-7, 5]], sand: [[14, 220, 3.5, 3.5, 0], [-34, 210, 3.5, 3.5, 0], [48, 360, 3.5, 3.5, 0], [16, 484, 3.5, 3.5, 0], [-20, 488, 3.5, 3.5, 0]], water: [[-6, 292, 50, 4, -8]], hills: [[36, 110, 26, 7], [-48, 300, 26, 8], [56, 430, 26, 7]], trees: 6, ob: 60, tip: "The longest hole. A stream waits where the second shot wants to land." },
		{ n: "Clubhouse", par: 4, line: [[0, 0], [10, 190], [0, 368]], w: 21, from: 60, green: [0, 384, 18, 15, 0, 1, 1.5], pins: [[0, 0], [8, -4], [-8, 4]], sand: [[34, 215, 3.5, 3.5, 0], [-14, 230, 3.5, 3.5, 0], [21, 378, 3.5, 3.5, 0], [-23, 380, 3.5, 3.5, 0]], water: [], hills: [[-36, 130, 24, 6], [44, 290, 24, 6]], trees: 6, ob: 60, tip: "Back to the clubhouse over a wide fairway." }
	];
	/* mini-golf: walls = closed outlines (the first is the edge); ramps [y0, y1, height, along x?]; bumps as hills; posts [x, y, r]; movers; pipes */
	function box(x0, y0, x1, y1) { return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
	var MINI = [
		{ n: "Warm-up", par: 2, tee: [0, 0.4], cup: [0, 4.4], walls: [box(-0.6, 0, 0.6, 5)], tip: "Straight ahead. Find out how hard you have to hit." },
		{ n: "The corner", par: 2, tee: [0, 0.4], cup: [2.6, 3.6], walls: [[[-0.6, 0], [0.6, 0], [0.6, 3], [3.2, 3], [3.2, 4.2], [0, 4.2], [-0.6, 3.6]]], tip: "Bounce the ball off the slanted wall in the corner." },
		{ n: "The hump", par: 2, tee: [0, 0.4], cup: [0, 5.6], walls: [box(-0.7, 0, 0.7, 6.2)], hills: [[0, 3, 0.75, 0.16]], tip: "Over the middle, or around it? Too slow and the ball rolls back." },
		{ n: "Windmill", par: 3, tee: [0, 0.4], cup: [0, 6.2], walls: [box(-0.8, 0, 0.8, 6.8), box(-0.8, 3.3, -0.16, 4.1), box(0.16, 3.3, 0.8, 4.1)], movers: [{ k: "mill", x: 0, y: 3.24, w: 0.34, T: 400, open: 0.55 }], tip: "Wait until the blade has passed the door." },
		{ n: "Island bridge", par: 3, tee: [0, 0.4], cup: [0, 6], walls: [box(-1, 0, 1, 6.6)], water: [[-1, 2.2, -0.2, 4], [0.2, 2.2, 1, 4]], tip: "Only the bridge in the middle is dry. Water costs one stroke." },
		{ n: "Pinball", par: 3, tee: [0, 0.4], cup: [0, 6.1], walls: [box(-1.1, 0, 1.1, 6.7)], posts: [[0, 2.2, 0.16], [-0.6, 3, 0.14], [0.6, 3, 0.14], [0, 3.8, 0.16], [-0.62, 4.7, 0.14], [0.62, 4.7, 0.14]], tip: "Look for a straight way between the posts, or use the walls." },
		{ n: "The pipe", par: 3, tee: [0, 0.4], cup: [2.6, 5.2], walls: [[[-0.7, 0], [0.7, 0], [0.7, 3.4], [3.4, 3.4], [3.4, 5.9], [-0.7, 5.9]], box(1.7, 3.4, 1.86, 5)], ramps: [[1.2, 2.2, 0.16]], pipes: [{ x: 0, y: 3, r: 0.11, ox: 2.6, oy: 3.75, dx: 0, dy: 1, v: 0.55 }], tip: "The pipe on the hill leads right to the hole. The long way round works as well." },
		{ n: "Sliding doors", par: 3, tee: [0, 0.4], cup: [0, 6.4], walls: [box(-0.8, 0, 0.8, 7)], movers: [{ k: "slide", x: 0, y: 2.6, w: 0.7, d: 0.14, amp: 0.45, T: 400, ph: 0 }, { k: "slide", x: 0, y: 4.4, w: 0.7, d: 0.14, amp: 0.45, T: 300, ph: 0.5 }], tip: "Two doors slide from side to side. Time your stroke." },
		{ n: "The volcano", par: 3, tee: [0, 0.4], cup: [0, 4.6], walls: [[[-0.6, 0], [0.6, 0], [0.6, 2.6], [1.3, 3.4], [1.3, 5.8], [0.6, 6.4], [-0.6, 6.4], [-1.3, 5.8], [-1.3, 3.4], [-0.6, 2.6]]], cone: [0, 4.6, 0.95, 0.2, 0.22], tip: "The hole is on top. Too soft and the ball rolls back down, too hard and it flies past." }
	];
	G.COURSES = { p: { n: "Parkland", holes: PARK, what: "Trees, ponds and wide fairways." }, l: { n: "Seaside links", holes: LINKS, what: "Dunes, wind and small deep bunkers, hardly any trees." }, m: { n: "Mini-golf garden", holes: MINI, what: "Nine short lanes with obstacles." } };

	/* ---------- round options ---------- {k: "F" full / "M" mini, c: "p" "l" "a" (both) "m", n: 3 / 9 / 18 holes, w: wind 0..2, s: seed, h: aiming help 0..2, z: easy swing 0 / 1} */
	G.optCode = function (o) { return o.k + o.c + (o.n < 10 ? "0" : "") + o.n + o.w + o.h + o.z + b36(o.s, 3); };
	G.optParse = function (s) {
		var m = /^([FM])([plam])(03|09|18)([0-2])([0-2])([01])([0-9a-z]{3})$/.exec(String(s || "")); if (!m) return null;
		var o = { k: m[1], c: m[2], n: +m[3], w: +m[4], h: +m[5], z: +m[6], s: parseInt(m[7], 36) };
		if ((o.k === "M") !== (o.c === "m") || (o.k === "M" && (o.n === 18 || o.w)) || (o.n === 18) !== (o.c === "a")) return null; return o;
	};
	G.board = function (o) { return o.k + o.n; };
	G.BOARDS = { F3: "Full golf, 3 holes", F9: "Full golf, 9 holes", F18: "Full golf, 18 holes", M3: "Mini-golf, 3 holes", M9: "Mini-golf, 9 holes" };
	/* which holes a round has: [[course, index], ...]. Three holes = one of each kind, picked by the seed */
	G.holes = function (o) {
		var out = [], i; if (o.n === 18) { for (i = 0; i < 9; i++) out.push(["p", i]); for (i = 0; i < 9; i++) out.push(["l", i]); return out; }
		if (o.n === 9) { for (i = 0; i < 9; i++) out.push([o.c, i]); return out; }
		return (o.k === "M" ? [[0, 1, 2], [3, 4, 5], [6, 7, 8]] : o.c === "p" ? [[0, 3, 5, 8], [1, 4, 7], [2, 6]] : [[0, 3, 5, 6, 8], [1, 4], [2, 7]]).map(function (l, k) { return [o.c, l[floor(o.s / (k * 7 + 1)) % l.length]]; });
	};

	/* ---------- a hole made ready to play ---------- */
	function ell(e) { return { x: e[0], y: e[1], a: e[2], b: e[3], c: cosd(e[4] || 0), s: sind(e[4] || 0), rot: e[4] || 0 }; }
	function eq(e, x, y, g) { var dx = x - e.x, dy = y - e.y, u = (dx * e.c + dy * e.s) / (e.a + g), v = (dy * e.c - dx * e.s) / (e.b + g); return u * u + v * v; }
	function lineDist(L, x, y) {
		var best = 1e9, at = 0, run = 0;
		for (var i = 1; i < L.length; i++) {
			var ax = L[i - 1][0], ay = L[i - 1][1], bx = L[i][0] - ax, by = L[i][1] - ay, l2 = bx * bx + by * by, t = clamp(((x - ax) * bx + (y - ay) * by) / l2, 0, 1), dx = x - ax - bx * t, dy = y - ay - by * t, d = dx * dx + dy * dy, len = sqrt(l2);
			if (d < best) { best = d; at = run + len * t; } run += len;
		}
		return { d: sqrt(best), at: at, len: run };
	}
	G.lineDist = lineDist;
	var cache = {};
	G.hole = function (course, idx, seed, wind) {
		var key = course + idx + "/" + seed + "/" + wind; if (cache[key]) return cache[key];
		var d = G.COURSES[course].holes[idx], h = course === "m" ? miniHole(d) : fullHole(d, course), r = G.rng(seed * 31 + idx * 977 + (course === "l" ? 5003 : 11)); r(); r();
		h.course = course; h.idx = idx; h.name = d.n; h.par = d.par; h.tip = d.tip;
		h.max = course === "m" ? 7 : d.par * 2 + 2;
		var pw = r(), pa = r(), pp = r();
		if (h.full) { var p = d.pins[floor(pp * 2.999)]; h.cup = [h.green.x + p[0], h.green.y + p[1]]; h.windV = wind ? (wind === 1 ? 1 + pw * 3.5 : 4 + pw * 5) * (course === "l" ? 1.2 : 1) : 0; h.windA = floor(pa * 360); h.wx = h.windV * sind(h.windA); h.wy = h.windV * cosd(h.windA); }
		else { h.cup = d.cup; h.wx = h.wy = h.windV = h.windA = 0; }
		h.cupZ = h.z(h.cup[0], h.cup[1]); var dx = h.cup[0] - h.tee[0], dy = h.cup[1] - h.tee[1]; h.length = h.full ? lineDist(h.line, h.cup[0], h.cup[1]).len + sqrt((h.cup[0] - h.line[h.line.length - 1][0]) * (h.cup[0] - h.line[h.line.length - 1][0]) + (h.cup[1] - h.line[h.line.length - 1][1]) * (h.cup[1] - h.line[h.line.length - 1][1])) : sqrt(dx * dx + dy * dy);
		cache[key] = h; return h;
	};
	function fullHole(d, course) {
		var h = { full: true, tee: [0, 0], line: d.line, w: d.w, from: d.from, ob: d.ob, hills: d.hills }, i;
		h.green = ell(d.green); h.tilt = [d.green[5] / 100, d.green[6] / 100]; h.sand = d.sand.map(ell); h.water = d.water.map(ell);
		function base(x, y) { var z = 0; for (var i = 0; i < d.hills.length; i++) { var q = d.hills[i], a = x - q[0], b = y - q[1], u = 1 + (a * a + b * b) / (q[2] * q[2]); z += q[3] / (u * u); } return z; }
		/* flat places: the tee, the green (with a gentle tilt) and the water */
		var pads = h.water.map(function (e) { return { e: e, z: base(e.x, e.y) - 0.5, g: 9, w: true }; }); pads.push({ e: ell([0, 0, 5, 7]), z: base(0, 0) + 0.4, g: 8 }); pads.push({ e: h.green, z: base(h.green.x, h.green.y) + 0.3, g: 12, t: h.tilt });
		h.water.forEach(function (e, i) { e.z = pads[i].z; });
		h.z = function (x, y) {
			var z = base(x, y), i, q, w, e;
			for (i = 0; i < pads.length; i++) { var p = pads[i]; e = p.e; if (abs(x - e.x) > e.a + e.b + p.g || abs(y - e.y) > e.a + e.b + p.g) continue; q = sqrt(eq(e, x, y, 0)); w = 1 - (q - 1) * (e.a < e.b ? e.a : e.b) / p.g; if (w <= 0) continue; var lv = p.z + (p.t ? (x - e.x) * p.t[0] + (y - e.y) * p.t[1] : 0); z += (lv - z) * smooth(w); if (p.w && q < 1) z -= 1.1 * (1 - q * q); }
			for (i = 0; i < h.sand.length; i++) { e = h.sand[i]; if (abs(x - e.x) > 14 || abs(y - e.y) > 14) continue; q = eq(e, x, y, 0); if (q < 1) z -= (course === "l" ? 0.8 : 0.45) * (1 - q); }
			return z;
		};
		h.surf = function (x, y) {
			var i; for (i = 0; i < h.water.length; i++) if (eq(h.water[i], x, y, 0) <= 1) return "water";
			for (i = 0; i < h.sand.length; i++) if (eq(h.sand[i], x, y, 0) <= 1) return "sand";
			var q = eq(h.green, x, y, 0); if (q <= 1) return "green"; if (eq(h.green, x, y, 2.5) <= 1) return "fringe";
			if (abs(x) < 4 && y > -5 && y < 5) return "tee";
			var l = lineDist(d.line, x, y); if (l.d <= d.w && l.at >= d.from) return "fairway";
			if (l.d > d.ob || y < -30) return "ob"; return l.d > d.w + 16 && q > 9 ? "deep" : "rough";
		};
		/* trees: repeatable places beside the fairway */
		var r = G.rng(d.trees * 71 + d.par * 13 + d.ob * 7 + d.green[1]), T = h.trees = [], tries = 0, tot = lineDist(d.line, 0, 0).len + 30;
		while (T.length < d.trees && tries++ < d.trees * 12) {
			var at = r() * tot, side = r() < 0.5 ? -1 : 1, off = d.w + 9 + r() * (d.ob - d.w + 6), kd = r(), hh = r(), k = 1, run = 0, seg, len; seg = d.line;
			for (k = 1; k < seg.length; k++) { len = sqrt((seg[k][0] - seg[k - 1][0]) * (seg[k][0] - seg[k - 1][0]) + (seg[k][1] - seg[k - 1][1]) * (seg[k][1] - seg[k - 1][1])); if (run + len >= at || k === seg.length - 1) break; run += len; }
			var ux = (seg[k][0] - seg[k - 1][0]) / len, uy = (seg[k][1] - seg[k - 1][1]) / len, x = seg[k - 1][0] + ux * (at - run) + uy * off * side, y = seg[k - 1][1] + uy * (at - run) - ux * off * side;
			if (lineDist(d.line, x, y).d < d.w + 7 || y < -14 || eq(h.green, x, y, 9) < 1) continue;
			var bad = false; for (i = 0; i < h.water.length; i++) if (eq(h.water[i], x, y, 3) < 1) bad = true; for (i = 0; i < h.sand.length; i++) if (eq(h.sand[i], x, y, 4) < 1) bad = true; if (bad) continue;
			var H = course === "l" ? 3 + hh * 3 : 8 + hh * 8; T.push({ x: x, y: y, h: H, r: H * (kd < 0.45 ? 0.2 : 0.29), pine: kd < 0.45, z: h.z(x, y) });
		}
		var B = h.treeB = {}; T.forEach(function (t) { for (var k = floor((t.y - t.r) / 10); k <= floor((t.y + t.r) / 10); k++) (B[k] = B[k] || []).push(t); });
		return h;
	}
	function miniHole(d) {
		var h = { full: false, tee: d.tee, outlines: d.walls, water: d.water || [], sandR: d.sand || [], posts: d.posts || [], movers: d.movers || [], pipes: d.pipes || [], hills: d.hills || [], ramps: d.ramps || [], cone: d.cone || null, trees: [], def: d };
		h.segs = []; d.walls.forEach(function (o) { o.forEach(function (p, i) { var q = o[(i + 1) % o.length]; h.segs.push([p[0], p[1], q[0], q[1]]); }); });
		h.z = function (x, y) {
			var z = 0, i, q, a, b, u;
			for (i = 0; i < h.hills.length; i++) { q = h.hills[i]; a = x - q[0]; b = y - q[1]; u = 1 - (a * a + b * b) / (q[2] * q[2]); if (u > 0) z += q[3] * u * u * (3 - 2 * u); }
			for (i = 0; i < h.ramps.length; i++) { q = h.ramps[i]; if (x < 0.7) z += q[2] * smooth((y - q[0]) / (q[1] - q[0])) * (1 - smooth((y - 4) / 1.2)); }
			if (h.cone) { q = h.cone; a = x - q[0]; b = y - q[1]; u = sqrt(a * a + b * b); z += q[3] * smooth((q[2] - u) / (q[2] - q[4])); if (u < q[4]) z -= 0.035 * smooth((q[4] - u) / q[4]); }
			return z;
		};
		h.surf = function (x, y) { var i, q; for (i = 0; i < h.water.length; i++) { q = h.water[i]; if (x > q[0] && x < q[2] && y > q[1] && y < q[3]) return "water"; } for (i = 0; i < h.sandR.length; i++) { q = h.sandR[i]; if (x > q[0] && x < q[2] && y > q[1] && y < q[3]) return "msand"; } return "felt"; };
		h.inside = function (x, y) { function odd(o) { var c = false; for (var i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > y) !== (o[j][1] > y) && x < (o[j][0] - o[i][0]) * (y - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c; } if (!odd(d.walls[0])) return false; for (var k = 1; k < d.walls.length; k++) if (odd(d.walls[k])) return false; return true; };
		return h;
	}
	/* where a moving thing is, t in 1/100 s: slide -> x of its middle and its speed; mill -> is the door open? and the turn of the blades */
	G.mover = function (m, t) {
		var u = t / m.T + (m.ph || 0); u -= floor(u);
		if (m.k === "slide") { var tri = u < 0.5 ? 4 * u - 1 : 3 - 4 * u; return { x: m.x + m.amp * tri, vx: (u < 0.5 ? 4 : -4) * m.amp / m.T * 100, u: u }; }
		return { open: u < m.open, u: u };
	};

	/* ---------- one shot ----------
	   sim(hole, [x, y], shot, {noCup, noMove}) -> {path: [x, y, z, ...] every 1/60 s, end: [x, y], res: "ok" | "in" | "water" | "ob", surf, ev: [[t, what, strength]], carry, apex, T, cross: last dry point} */
	G.sim = function (h, from, sh, o) {
		o = o || {}; return h.full ? simFull(h, from, sh, o) : simMini(h, from, sh, o);
	};
	function simFull(h, from, sh, o) {
		var C = G.CLUBS[sh.c], put = C.kind === "putter", lie0 = h.surf(from[0], from[1]), L = G.lie(lie0, sh.c), pw = clamp(sh.p, 5, 1000) / 1000, er = sh.e / 100, ab = er < 0 ? -er : er;
		var v0 = C.v * sqrt(pw) * L.v * (1 - (put ? 0.03 : 0.07) * ab), aim = sh.a / 100 + er * (put ? 1.1 : 1.6) - (put ? 0 : sh.s * 0.9), tilt = put ? 0 : clamp(er * 15 + sh.s * 3.1, -40, 40);
		var sa = sind(aim), ca = cosd(aim), sl = sind(C.la), cl = cosd(C.la), x = from[0], y = from[1], z = h.z(x, y) + (lie0 === "tee" && !put ? 0.03 : 0), z0 = z;
		var vx = v0 * cl * sa, vy = v0 * cl * ca, vz = v0 * sl, w = C.rpm * 0.10471975511965977 * sqrt(pw) * L.spin, st = sind(tilt), ct = cosd(tilt);
		var dt = 1 / 120, t = 0, n = 0, path = [x, y, z], ev = [], air = !put, apex = 0, carry = 0, cross = [x, y], res = "ok", hitTree = null, bounces = 0, K = 0.01871, cupR2 = CUP * CUP, out = false, lip = false;
		if (put) { vz = 0; }
		for (; n < 120 * 45; n++) {
			if (air) {
				var rx = vx - h.wx * wk(z - z0), ry = vy - h.wy * wk(z - z0), v = sqrt(rx * rx + ry * ry + vz * vz) + 1e-9, S = w * R / v, cd = 0.225 + 0.2 * S, lf = 0.5 * S / (0.13 + S);
				var hv = sqrt(rx * rx + ry * ry) + 1e-9, Rx = ry / hv, Ry = -rx / hv, ux = -rx * vz / (hv * v), uy = -ry * vz / (hv * v), uz = hv / v, q = K * v;
				vx += dt * (-q * cd * rx + q * v * lf * (ct * ux + st * Rx)); vy += dt * (-q * cd * ry + q * v * lf * (ct * uy + st * Ry)); vz += dt * (-GR - q * cd * vz + q * v * lf * ct * uz);
				w -= w * dt * 0.045; x += vx * dt; y += vy * dt; z += vz * dt; if (z - z0 > apex) apex = z - z0;
				var B = h.treeB && h.treeB[floor(y / 10)];
				if (B) for (var i = 0; i < B.length; i++) {
					var T = B[i], dx = x - T.x, dy = y - T.y, d2 = dx * dx + dy * dy; if (d2 > T.r * T.r || hitTree === T || z > T.z + T.h) continue; var rel = (z - T.z) / T.h;
					if (rel < 0.3 && d2 > 0.09) continue; var wid = T.pine ? T.r * (1.05 - rel) * 1.35 : T.r * sqrt(clamp(1 - (rel - 0.66) * (rel - 0.66) / 0.13, 0, 1)); if (rel >= 0.3 && d2 > wid * wid) continue;
					hitTree = T; if (d2 <= 0.09 || rel < 0.3) { vx = -vx * 0.35; vy = -vy * 0.35; } else { var sd = dx * vy - dy * vx < 0 ? -1 : 1, ox = vx; vx = vx * 0.28 + sd * vy * 0.1; vy = vy * 0.28 - sd * ox * 0.1; vz *= 0.3; } w *= 0.2; ev.push([t, "tree", 1]); break;
				}
				var gz = h.z(x, y);
				if (z <= gz) {
					var s = h.surf(x, y); if (!carry) { dx = x - from[0]; dy = y - from[1]; carry = sqrt(dx * dx + dy * dy); }
					if (s === "water") { ev.push([t, "splash", 1]); res = "water"; z = gz + 0.6; path.push(x, y, z); break; }
					var gx = (h.z(x + 0.25, y) - h.z(x - 0.25, y)) * 2, gy = (h.z(x, y + 0.25) - h.z(x, y - 0.25)) * 2, nl = 1 / sqrt(1 + gx * gx + gy * gy), nx = -gx * nl, ny = -gy * nl, nz = nl, vn = vx * nx + vy * ny + vz * nz, P = G.SURF[s];
					z = gz; if (vn < 0) {
						var tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, vt = sqrt(tx * tx + ty * ty + tz * tz) + 1e-9, im = -vn, e = P.e * (im > 20 ? 0.75 : 1 - im * 0.0125), want = (vt * 5 - w * R * 2) / 7, loss = P.mu * (1 + e) * im, nv; if (want > 0) want *= 1 - (im > 23 ? 0.5 : im * 0.0217); nv = vt - want > loss ? vt - loss : want; dx = x - h.cup[0]; dy = y - h.cup[1];
						if (!o.noCup && dx * dx + dy * dy < cupR2 * 1.4) { res = "in"; ev.push([t, "cup", 1]); break; }
						w = nv > 0 && nv === want ? -nv / R : w - (vt - nv) * 2.5 / R; if (s === "sand") nv *= 0.35; vx = tx / vt * nv + nx * e * im; vy = ty / vt * nv + ny * e * im; vz = tz / vt * nv + nz * e * im; hitTree = null; ev.push([t, s === "sand" ? "sand" : "land", im > 20 ? 1 : im / 20]); bounces++;
						if (e * im < 0.55 || bounces > 14) { air = false; vz = 0; w = 0; }
					}
				}
			} else {
				var s2 = h.surf(x, y), P2 = G.SURF[s2]; if (s2 === "water") { ev.push([t, "splash", 0.6]); res = "water"; path.push(x, y, z); break; }
				var ax = (h.z(x + 0.1, y) - h.z(x - 0.1, y)) * 5 * GR * 5 / 7, ay = (h.z(x, y + 0.1) - h.z(x, y - 0.1)) * 5 * GR * 5 / 7, sp = sqrt(vx * vx + vy * vy), as = sqrt(ax * ax + ay * ay);
				if (sp < 0.03 && as <= P2.decel) break; var f = P2.decel * dt, k = sp > f ? 1 - f / sp : 0; vx = vx * k - ax * dt; vy = vy * k - ay * dt; if (sp < 0.03 && as > P2.decel && n > 120 * 30) break;
				var px = x, py = y; x += vx * dt; y += vy * dt; z = h.z(x, y);
				if (!o.noCup) { var c = cupHit(h, px, py, x, y, vx, vy, put ? 1.65 : 2.5, lip); if (c === 1) { res = "in"; x = h.cup[0]; y = h.cup[1]; ev.push([t, "cup", 1]); path.push(x, y, z - 0.08); break; } if (c) { lip = true; ev.push([t, "lip", 1]); vx = c[0]; vy = c[1]; } }
			}
			t += dt; if (n % 2) path.push(x, y, z);
			var sf = h.surf(x, y); if (sf !== "water" && sf !== "ob") { cross[0] = x; cross[1] = y; }
			if (y < -40 || y > 700 || x > 260 || x < -260) { out = true; break; }
		}
		var es = h.surf(x, y); if (res === "ok" && (out || es === "ob")) res = "ob"; if (res === "ok" && !o.noCup) { dx = x - h.cup[0]; dy = y - h.cup[1]; if (dx * dx + dy * dy < cupR2) res = "in"; }
		return { path: path, end: [x, y], res: res, surf: es, ev: ev, carry: carry, apex: apex, T: t, cross: cross, v0: v0 };
	}
	/* less wind close to the ground */
	function wk(z) { return z < 0 ? 0.4 : z > 20 ? 1.1 : 0.4 + z * 0.035; }
	/* does the ball drop on this step? 1 = in, [vx, vy] = it lipped out, 0 = nothing */
	function cupHit(h, px, py, x, y, vx, vy, lim, lip) {
		var cx = h.cup[0], cy = h.cup[1], dx = x - px, dy = y - py, l2 = dx * dx + dy * dy, t = l2 > 0 ? clamp(((cx - px) * dx + (cy - py) * dy) / l2, 0, 1) : 0, ex = px + dx * t - cx, ey = py + dy * t - cy, d2 = (ex * ex + ey * ey) / (CUP * CUP); if (d2 >= 1) return 0;
		if (t >= 1 && l2 > 1e-7) return 0; var sp = sqrt(vx * vx + vy * vy); if (sp < lim * sqrt(1 - d2) + 0.12) return 1; if (lip || d2 < 0.05) return 0;
		var sd = vx * ey - vy * ex > 0 ? 1 : -1, k = 0.35 * sqrt(d2); return [(vx - sd * vy * k) * -1 * -0.72, (vy + sd * vx * k) * 0.72];
	}
	function simMini(h, from, sh, o) {
		var C = G.CLUBS[G.CI.MP], pw = clamp(sh.p, 5, 1000) / 1000, er = sh.e / 100, v0 = C.v * sqrt(pw), aim = sh.a / 100 + er * 1.6, x = from[0], y = from[1], vx = v0 * sind(aim), vy = v0 * cosd(aim), z = h.z(x, y), dt = 1 / 240, t = 0, n = 0, path = [x, y, z], ev = [], res = "ok", lip = false, cross = [x, y], hits = 0, i, m, still = 0;
		function bounce(nx, ny, e, wvx) { var vn = (vx - (wvx || 0)) * nx + vy * ny; if (vn >= 0) return; vx -= (1 + e) * vn * nx; vy -= (1 + e) * vn * ny; hits++; if (vn < -0.15) ev.push([t, "wall", -vn > 3 ? 1 : -vn / 3]); }
		function seg(ax, ay, bx, by, e, wvx) { var ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, u = clamp(((x - ax) * ex + (y - ay) * ey) / l2, 0, 1), dx = x - ax - ex * u, dy = y - ay - ey * u, d2 = dx * dx + dy * dy; if (d2 >= R * R || d2 === 0) return; var d = sqrt(d2); x += dx / d * (R - d); y += dy / d * (R - d); bounce(dx / d, dy / d, e, wvx); }
		for (; n < 240 * 40; n++) {
			var s = h.surf(x, y), P = G.SURF[s]; if (s === "water") { ev.push([t, "splash", 0.7]); res = "water"; break; }
			var ax = (h.z(x + 0.02, y) - h.z(x - 0.02, y)) * 25 * GR * 5 / 7, ay = (h.z(x, y + 0.02) - h.z(x, y - 0.02)) * 25 * GR * 5 / 7, sp = sqrt(vx * vx + vy * vy), as = sqrt(ax * ax + ay * ay);
			if (sp < 0.02 && as <= P.decel) { if (++still > 3) break; } else still = 0;
			var f = P.decel * dt, k = sp > f ? 1 - f / sp : 0; vx = vx * k - ax * dt; vy = vy * k - ay * dt; var px = x, py = y; x += vx * dt; y += vy * dt;
			for (i = 0; i < h.segs.length; i++) { m = h.segs[i]; seg(m[0], m[1], m[2], m[3], 0.72); }
			for (i = 0; i < h.posts.length; i++) { m = h.posts[i]; var dx = x - m[0], dy = y - m[1], d2 = dx * dx + dy * dy, rr = m[2] + R; if (d2 < rr * rr) { var d = sqrt(d2) + 1e-9; x += dx / d * (rr - d); y += dy / d * (rr - d); bounce(dx / d, dy / d, 0.9); } }
			if (!o.noMove) for (i = 0; i < h.movers.length; i++) { m = h.movers[i]; if (y < m.y - 0.6 || y > m.y + 0.6) continue; var q = G.mover(m, sh.t + t * 100); if (m.k === "slide") { var x0 = q.x - m.w / 2, x1 = q.x + m.w / 2, y0 = m.y - m.d / 2, y1 = m.y + m.d / 2; if (x > x0 && x < x1 && y > y0 && y < y1) { if (y < m.y) y = y0 - R; else y = y1 + R; } seg(x0, y0, x1, y0, 0.6, q.vx); seg(x1, y0, x1, y1, 0.6, q.vx); seg(x1, y1, x0, y1, 0.6, q.vx); seg(x0, y1, x0, y0, 0.6, q.vx); } else if (!q.open) seg(m.x - m.w / 2, m.y, m.x + m.w / 2, m.y, 0.6); }
			for (i = 0; i < h.pipes.length; i++) { m = h.pipes[i]; dx = x - m.x; dy = y - m.y; if (dx * dx + dy * dy < m.r * m.r && sp < 4.2) { ev.push([t, "pipe", 1]); z = h.z(x, y); path.push(x, y, z - 0.1); var pv = sp * m.v; if (pv < 0.9) pv = 0.9; if (pv > 1.5) pv = 1.5; x = m.ox; y = m.oy; vx = m.dx * pv; vy = m.dy * pv; px = x; py = y; path.push(x, y, h.z(x, y)); } }
			if (!o.noCup) { var c = cupHit(h, px, py, x, y, vx, vy, 1.65, lip); if (c === 1) { res = "in"; x = h.cup[0]; y = h.cup[1]; ev.push([t, "cup", 1]); path.push(x, y, h.cupZ - 0.08); break; } if (c) { lip = true; ev.push([t, "lip", 1]); vx = c[0]; vy = c[1]; } }
			t += dt; if (n % 4 === 3) path.push(x, y, h.z(x, y)); if (o.first && hits) break;
		}
		return { path: path, end: [x, y], res: res, surf: "felt", ev: ev, carry: 0, apex: 0, T: t, cross: cross, v0: v0 };
	}

	/* ---------- a round ---------- */
	G.start = function (o) { var H = G.holes(o), st = { o: o, holes: H, i: 0, ball: null, n: 0, pen: 0, putts: 0, cards: [], done: false, shots: [] }; st.ball = G.hole(H[0][0], H[0][1], o.s, o.w).tee.slice(); return st; };
	G.cur = function (st) { var q = st.holes[Math.min(st.i, st.holes.length - 1)]; return G.hole(q[0], q[1], st.o.s, st.o.w); };
	G.ok = function (sh, h) { function w(v, a, b) { return typeof v === "number" && v === floor(v) && v >= a && v <= b; } return !!sh && w(sh.c, 0, 15) && w(sh.a, 0, 35999) && w(sh.p, 5, 1000) && w(sh.e, -100, 100) && w(sh.s, -5, 5) && w(sh.t, 0, 1199) && (!h || (h.full ? sh.c !== 15 && sh.t === 0 : sh.c === 15 && sh.s === 0)); };
	/* play one shot: changes st, returns the simulation with what followed: {.., pen, holed, over (hole finished), card} */
	G.play = function (st, sh) {
		if (st.done) return null; var h = G.cur(st); if (!G.ok(sh, h)) return null; if (h.full && G.CLUBS[sh.c].k === "D" && st.n) return null;
		var from = st.ball.slice(), r = G.sim(h, from, sh); r.from = from; r.hole = st.i; r.sh = sh; r.pen = 0; st.shots.push(sh); st.n++; if (G.isPutter(sh.c)) st.putts++;
		if (r.res === "water") { r.pen = 1; r.drop = h.full ? dropAt(h, r.cross) : from; st.ball = r.drop.slice(); } else if (r.res === "ob") { r.pen = 1; r.drop = from; st.ball = from.slice(); } else st.ball = r.end.slice();
		st.n += r.pen; st.pen += r.pen; r.holed = r.res === "in"; r.over = r.holed || st.n >= h.max;
		if (r.over) { var c = { par: h.par, n: r.holed ? st.n : h.max, up: !r.holed, putts: st.putts, pen: st.pen }; if (c.n > h.max) c.n = h.max; r.card = c; st.cards.push(c); st.i++; st.n = st.pen = st.putts = 0; if (st.i >= st.holes.length) { st.done = true; st.ball = r.end.slice(); } else st.ball = G.cur(st).tee.slice(); }
		return r;
	};
	/* after a ball in the water: the last dry place, moved a little away from the edge */
	function dropAt(h, c) { var x = c[0], y = c[1], i, a, d, s; for (d = 0; d < 30; d += 1.5) for (i = 0; i < 12; i++) { a = 180 + (i % 2 ? 1 : -1) * floor((i + 1) / 2) * 30; var X = x + sind(a) * (d + 1), Y = y + cosd(a) * (d + 1); s = h.surf(X, Y); if (s !== "water" && s !== "ob" && s !== "sand" && h.surf(X, Y + 0.8) !== "water") return [X, Y]; } return h.tee.slice(); }
	G.total = function (cards) { var n = 0, p = 0, k = 0; cards.forEach(function (c) { n += c.n; p += c.par; k += c.putts; }); return { n: n, par: p, to: n - p, putts: k }; };
	/* a whole run played again: {n, par, to, cards, done, putts, thru} or null when a shot was not possible */
	G.run = function (o, shots) { var st = G.start(o); for (var i = 0; i < shots.length; i++) if (!G.play(st, shots[i])) return null; var t = G.total(st.cards); t.cards = st.cards; t.done = st.done; t.thru = st.cards.length; t.st = st; return t; };
	G.toPar = function (n) { return n === 0 ? "E" : n > 0 ? "+" + n : "−" + -n; };
	G.term = function (n, par, up) {
		if (up) return { k: "up", n: "Picked up", d: "The limit of strokes for this hole is reached." }; if (n === 1) return { k: "ace", n: "Hole-in-one!", d: "In with the very first stroke, also called an ace." }; var d = n - par;
		return d <= -3 ? { k: "alb", n: "Albatross!", d: "Three strokes fewer than par." } : d === -2 ? { k: "eagle", n: "Eagle!", d: "Two strokes fewer than par." } : d === -1 ? { k: "birdie", n: "Birdie!", d: "One stroke fewer than par." } : d === 0 ? { k: "par", n: "Par", d: "Exactly the number of strokes a good player needs." } : d === 1 ? { k: "bogey", n: "Bogey", d: "One stroke more than par." } : d === 2 ? { k: "dbl", n: "Double bogey", d: "Two strokes more than par." } : d === 3 ? { k: "tri", n: "Triple bogey", d: "Three strokes more than par." } : { k: "more", n: "+" + d, d: d + " strokes more than par." };
	};

	/* ---------- codes: 11 characters a shot ---------- */
	function b36(n, w) { var s = n.toString(36); while (s.length < w) s = "0" + s; return s; }
	G.enc = function (l) { return l.map(function (s) { return b36(s.c, 1) + b36(s.a, 3) + b36(s.p, 2) + b36(s.e + 100, 2) + b36(s.s + 5, 1) + b36(s.t, 2); }).join(""); };
	G.dec = function (str) { if (typeof str !== "string" || str.length % 11 || str.length > 11 * 200 || !/^[0-9a-z]*$/.test(str)) return null; var o = [], i, q; for (i = 0; i < str.length; i += 11) { q = str.substr(i, 11); var s = { c: parseInt(q[0], 36), a: parseInt(q.substr(1, 3), 36), p: parseInt(q.substr(4, 2), 36), e: parseInt(q.substr(6, 2), 36) - 100, s: parseInt(q[8], 36) - 5, t: parseInt(q.substr(9, 2), 36) }; if (!G.ok(s)) return null; o.push(s); } return o; };
	G.shot = function (c, a, p, e, s, t) { a = Math.round(a * 100) % 36000; if (a < 0) a += 36000; return { c: c, a: a, p: clamp(Math.round(p), 5, 1000), e: clamp(Math.round(e || 0), -100, 100), s: clamp(Math.round(s || 0), -5, 5), t: ((Math.round(t || 0) % 1200) + 1200) % 1200 }; };

	/* ---------- caddie and computer ---------- */
	var FLAT = { full: true, tee: [0, 0], cup: [0, 1e6], wx: 0, wy: 0, z: function () { return 0; }, surf: function (x, y) { return y < 1 ? "tee" : "fairway"; } }, reach = null;
	/* flat, no wind, full power: {carry, total} of every club */
	G.reach = function () { if (!reach) reach = G.CLUBS.map(function (c, i) { if (c.kind === "putter") return { carry: 0, total: c.roll, apex: 0, T: 0 }; var r = G.sim(FLAT, [0, 0], G.shot(i, 0, 1000)); return { carry: r.carry, total: r.end[1], apex: r.apex, T: r.T, path: r.path }; }); return reach; };
	G.dist = function (a, b) { var x = a[0] - b[0], y = a[1] - b[1]; return sqrt(x * x + y * y); };
	/* a shot that should end at the target: the simulation is asked again and again, and corrected by what it missed */
	G.solve = function (h, from, ci, to, o) {
		o = o || {}; var d = G.dist(from, to), rc = G.reach()[ci].total * G.lie(h.surf(from[0], from[1]), ci).v, a = G.bearing(to[0] - from[0], to[1] - from[1]), p = clamp(d / rc * 1000, 5, 1000), best = null, bd = 1e9;
		for (var i = 0; i < (o.n || 7); i++) { var sh = G.shot(ci, a, p, 0, 0, o.t || 0), r = G.sim(h, from, sh, { noCup: true, noMove: true }), m = G.dist(r.end, to) + (r.res === "ok" ? 0 : 25); if (m < bd) { bd = m; best = { sh: sh, r: r, miss: m }; } if (m < d * 0.004 + 0.02) break; var got = G.dist(from, r.end) + 1e-6, da = G.bearing(to[0] - from[0], to[1] - from[1]) - G.bearing(r.end[0] - from[0], r.end[1] - from[1]); while (da > 180) da -= 360; while (da < -180) da += 360; a += clamp(da, -25, 25) * 0.9; p = clamp(p * clamp(d / got, 0.5, 2), 5, 1000); }
		return best;
	};
	/* the caddie's advice for where the ball lies: {c, a, p, why, to} */
	G.advice = function (h, from, first) {
		if (!h.full) { var m = G.miniPlan(h, from, 0); return { c: 15, a: m.a / 100, p: m.p, why: "putt", to: h.cup }; }
		var s = h.surf(from[0], from[1]), d = G.dist(from, h.cup), RC = G.reach(), ax = (h.cup[0] - from[0]) / (d + 1e-9), ay = (h.cup[1] - from[1]) / (d + 1e-9), i, b;
		if (s === "green" || (s === "fringe" && d < 14)) { i = d < 3 ? 12 : d < 9.5 ? 13 : 14; var past = Math.min(0.35, 0.12 + d * 0.05); b = G.solve(h, from, i, [h.cup[0] + ax * past, h.cup[1] + ay * past], { n: 12 }); return { c: i, a: b.sh.a / 100, p: b.sh.p, why: "putt", to: h.cup }; }
		var lie = function (i) { return G.lie(s, i).v; }, long = first ? 0 : s === "sand" ? 6 : s === "deep" ? 5 : s === "rough" ? 3 : 1;
		if (RC[long].total * lie(long) >= d * 0.99) {
			var pick = null; for (i = 11; i >= long; i--) if (RC[i].total * lie(i) >= d * 1.03) { if (s === "sand" && d < 60) i = Math.min(i, 10); b = G.solve(h, from, i, [h.cup[0] - ax * 0.3, h.cup[1] - ay * 0.3]); if (b && (!pick || b.miss < pick.miss - 1)) pick = b; if (pick && (pick.miss < 4 || pick.tries++ > 2)) break; pick.tries = pick.tries || 0; }
			if (pick && pick.miss < Math.max(12, d * 0.12)) return { c: pick.sh.c, a: pick.sh.a / 100, p: pick.sh.p, why: d < 40 ? "chip" : "approach", to: h.cup };
		}
		/* too far: the shot along the fairway that leaves the shortest way without trouble */
		var L = lineDist(h.line, from[0], from[1]), top = null, clubs = [], cost = 1e9; for (i = long; i < 9; i += i < 3 ? 1 : 2) clubs.push(i);
		clubs.forEach(function (i) { [1000, 860].forEach(function (p) { var reachD = RC[i].total * lie(i) * p / 1000, T = pointAt(h.line, L.at + reachD), a0 = G.bearing(T[0] - from[0], T[1] - from[1]); [-6, -2, 0, 2, 6].forEach(function (da) { var sh = G.shot(i, a0 + da, p), r = G.sim(h, from, sh), q = lineDist(h.line, r.end[0], r.end[1]), c = (L.len - q.at) + q.d * 0.35 + (r.res === "ok" || r.res === "in" ? ({ fairway: 0, green: -25, fringe: -10, sand: 28, rough: 9, deep: 26 }[r.surf] || 0) : 120); if (c < cost) { cost = c; top = { c: i, a: sh.a / 100, p: p, why: first ? "drive" : "layup", to: r.end }; } }); }); });
		return top;
	};
	function pointAt(L, at) { var run = 0; for (var i = 1; i < L.length; i++) { var dx = L[i][0] - L[i - 1][0], dy = L[i][1] - L[i - 1][1], l = sqrt(dx * dx + dy * dy); if (run + l >= at || i === L.length - 1) { var t = clamp((at - run) / l, 0, 1.05); return [L[i - 1][0] + dx * t, L[i - 1][1] + dy * t]; } run += l; } return L[L.length - 1].slice(); }
	G.pointAt = pointAt;
	/* mini-golf: how far it is to the hole around the walls (a grid filled from the cup) */
	G.field = function (h) {
		if (h.fld) return h.fld; var o = h.outlines[0], x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, S = 0.1; o.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
		var W = Math.ceil((x1 - x0) / S) + 1, H = Math.ceil((y1 - y0) / S) + 1, D = [], ok = [], i, j; for (i = 0; i < W * H; i++) { var x = x0 + i % W * S + 0.05, y = y0 + floor(i / W) * S + 0.05; D.push(1e9); ok.push(h.inside(x, y) && h.surf(x, y) !== "water" && !h.posts.some(function (p) { return G.dist(p, [x, y]) < p[2]; })); }
		var q = [], c = floor((h.cup[1] - y0) / S) * W + floor((h.cup[0] - x0) / S), N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]]; D[c] = 0; q.push(c);
		while (q.length) { var a = q.shift(); for (j = 0; j < 8; j++) { var X = a % W + N[j][0], Y = floor(a / W) + N[j][1], b = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || !ok[b]) continue; var nd = D[a] + N[j][2] * S; if (nd < D[b] - 1e-9) { D[b] = nd; q.push(b); } } }
		h.fld = function (x, y) { var X = clamp(floor((x - x0) / S), 0, W - 1), Y = clamp(floor((y - y0) / S), 0, H - 1), v = D[Y * W + X]; return v < 1e8 ? v : 9; }; return h.fld;
	};
	G.miniPlan = function (h, from, t, o) {
		o = o || {}; var F = G.field(h), best = null, bc = 1e9, dir = G.bearing(h.cup[0] - from[0], h.cup[1] - from[1]), i, j, P = [30, 60, 90, 130, 180, 250, 340, 460, 620, 850], near = G.dist(from, h.cup) < 1.2;
		function tryIt(a, p) { var sh = G.shot(15, a, p, 0, 0, t), r = G.sim(h, from, sh, { noMove: o.noMove }), c = r.res === "in" ? r.v0 * 0.05 : r.res === "water" ? 12 : 0.6 + F(r.end[0], r.end[1]); if (c < bc) { bc = c; best = sh; best.cost = c; } }
		for (i = -1; i < (o.n || 36); i++) for (j = 0; j < P.length; j++) tryIt(i < 0 ? dir : dir + (near ? (i - 18) * 0.7 : i * 360 / (o.n || 36)), near ? P[j] / 3 : P[j]);
		var b0 = best, step = near ? 0.5 : 5; for (var k = 0; k < 5 && bc > 0.5; k++) { b0 = best; [-1, 0, 1].forEach(function (u) { [0.85, 0.93, 1, 1.07, 1.18].forEach(function (v) { tryIt(b0.a / 100 + u * step, b0.p * v); }); }); step *= 0.5; }
		return best;
	};
	G.LEVELS = { easy: { n: "Easy", a: 4.6, p: 0.15, e: 45, pa: 3, pp: 0.3 }, medium: { n: "Medium", a: 2.7, p: 0.09, e: 28, pa: 1.8, pp: 0.17 }, hard: { n: "Hard", a: 1.5, p: 0.05, e: 16, pa: 1, pp: 0.1 }, pro: { n: "Pro", a: 0.8, p: 0.028, e: 8, pa: 0.5, pp: 0.05 } };
	G.gauss = function (r) { return (r() + r() + r() + r() + r() + r() - 3) * 1.414; };
	/* the computer's shot (t = time for the moving things) */
	G.cpu = function (st, level, t, rnd) {
		var L = G.LEVELS[level], r = rnd || Math.random, h = G.cur(st), ad, sh; if (!h.full) { sh = G.miniPlan(h, st.ball, t); return G.shot(15, sh.a / 100 + G.gauss(r) * L.pa * 0.8, sh.p * (1 + G.gauss(r) * L.pp * 0.6), 0, 0, t); }
		ad = G.advice(h, st.ball, st.n === 0); if (ad.why === "putt") return G.shot(ad.c, ad.a + G.gauss(r) * L.pa, ad.p * (1 + G.gauss(r) * L.pp), 0, 0); return G.shot(ad.c, ad.a + G.gauss(r) * L.a, ad.p * (1 + G.gauss(r) * L.p), G.gauss(r) * L.e, 0);
	};

	/* ---------- Hive: one signed custom_json (id mes_golf) for each saved round ----------
	   {a:"round", g: own id of 8 characters, o: option code, r: run code, n: strokes, to?: challenged account, h? + c?: the round it answers} */
	var H = G.hive = { ID: "mes_golf", GID_RE: /^[a-z0-9]{8}$/, ACCT_RE: /^[a-z][a-z0-9.-]{2,15}$/ };
	H.clean = function (j) {
		if (!j || typeof j !== "object" || j.a !== "round" || !H.GID_RE.test(String(j.g)) || typeof j.r !== "string" || !G.optParse(j.o) || typeof j.n !== "number") return null; var o = { a: "round", g: String(j.g), o: String(j.o), r: j.r, n: j.n };
		if (j.to !== undefined) { if (!H.ACCT_RE.test(String(j.to))) return null; o.to = String(j.to); }
		if (j.h !== undefined || j.c !== undefined) { if (!H.ACCT_RE.test(String(j.h)) || !H.GID_RE.test(String(j.c))) return null; o.h = String(j.h); o.c = String(j.c); } return o;
	};
	/* the round played again: its result, or null when it is not a finished round or the strokes do not match */
	H.check = function (o) { var p = G.optParse(o.o), s = G.dec(o.r), r = p && s && s.length ? G.run(p, s) : null; return r && r.done && r.n === o.n ? r : null; };
	H.parse = function (entries, acct) {
		var out = []; (entries || []).forEach(function (e) {
			var x = e[1] || {}, op = x.op; if (!op || op[0] !== "custom_json" || !op[1] || op[1].id !== H.ID) return; var au = op[1].required_posting_auths || [], j; if (au.length !== 1 || (acct && au[0] !== acct)) return;
			try { j = typeof op[1].json === "string" ? JSON.parse(op[1].json) : op[1].json; } catch (er) { return; } var o = H.clean(j); if (!o) return; o.acct = au[0]; o.trx = x.trx_id || ""; o.ts = Date.parse(String(x.timestamp || "") + (/Z$/.test(x.timestamp || "") ? "" : "Z")) || 0; out.push(o);
		}); return out;
	};
	H.newGid = function (r) { var A = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; r = r || Math.random; for (var i = 0; i < 8; i++) s += A[(r() * A.length) | 0]; return s; };

	if (typeof module !== "undefined" && module.exports) module.exports = G;
	root.MESGolf = G;
})(typeof self !== "undefined" ? self : this);
