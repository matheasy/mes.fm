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

/* MES Golf: talking to /api/golf and to Hive (window.GFNet), with stand-ins for local copies (localhost / ?mock=1). */
(function () {
	"use strict";
	if (typeof window === "undefined" || !document.getElementById("gf")) return;
	var G = window.MESGolf, H = G.hive, MOCK = !/[?&]mock=0/.test(location.search) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), KEY = "mes-golf:";
	function rnd() { return Math.random().toString(36).slice(2, 10); }
	function api(method, body, query) {
		if (MOCK) return Promise.resolve().then(function () { return mock(method, body, query || ""); });
		return fetch("/api/golf" + (query || ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return { error: "The server answered strangely (" + r.status + ")." }; }).then(function (j) { if (!r.ok && !j.error) j.error = "Error " + r.status; return j; });
		}, function () { return { error: "No connection to mes.fm." }; });
	}
	function get(k) { try { return JSON.parse(localStorage.getItem(KEY + k) || "null"); } catch (e) { return null; } }
	function put(k, v) { localStorage.setItem(KEY + k, JSON.stringify(v)); }
	/* the same rules as the server, kept in localStorage: two tabs can play each other */
	function mock(method, b, q) {
		var now = Date.now(), m, chain = get("chain") || [];
		function pub(g) {
			var o = { id: g.id, o: g.o, pub: g.pub, round: g.round, start: g.start, status: g.start ? "play" : "wait", win: [], players: g.p.map(function (p, i) { var r = get("m:" + g.id + ":" + g.round + ":" + i) || { r: "", n: 0, to: 0, thru: 0, done: false }; return { name: p.n, r: r.r, n: r.n, to: r.to, thru: r.thru, done: r.done, left: !!p.left, idle: false }; }) };
			if (g.start) { var inn = o.players.filter(function (p) { return !p.left; }), d = o.players.filter(function (p) { return p.done; }); if (inn.length < 2 || inn.every(function (p) { return p.done; })) { o.status = "over"; var best = Math.min.apply(null, d.map(function (p) { return p.n; })); o.players.forEach(function (p, i) { if (d.length ? p.done && p.n === best : inn.length === 1 && inn[0] === p) o.win.push(i); }); } } return o;
		}
		if (method === "GET") {
			if (/lobby/.test(q)) return { open: (get("list") || []).map(function (i) { return get("g:" + i); }).filter(function (g) { return g && !g.start && g.pub && g.p.length < 4 && now - g.created < 1800000; }).map(function (g) { return { id: g.id, name: g.p[0].n, o: g.o, players: g.p.length, age: now - g.created }; }) };
			var runs = H.parse(chain).map(function (o) { o.res = H.check(o); return o; }).filter(function (o) { return o.res; });
			if ((m = /htop=(\w+)/.exec(q))) { var best = {}; runs.forEach(function (o) { if (G.board(G.optParse(o.o)) === m[1] && (!best[o.acct] || o.res.to < best[o.acct].to)) best[o.acct] = { acct: o.acct, to: o.res.to, n: o.n, g: o.g, o: o.o }; }); return { top: Object.keys(best).map(function (a) { return best[a]; }).sort(function (x, y) { return x.to - y.to; }), recent: runs.slice().reverse().slice(0, 25).map(function (o) { return { acct: o.acct, g: o.g, o: o.o, n: o.n, par: o.res.par, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; }) }; }
			if ((m = /hc=([^&]+)/.exec(q))) { var p = decodeURIComponent(m[1]).split("/"), r = runs.filter(function (o) { return o.acct === p[0] && o.g === p[1]; })[0]; return r ? { run: { acct: r.acct, g: r.g, o: r.o, r: r.r, n: r.n, to: r.to }, answers: runs.filter(function (o) { return o.h === p[0] && o.c === p[1]; }).map(function (o) { return { acct: o.acct, n: o.n }; }) } : { error: "That round is not listed (any more)." }; }
			m = /id=([a-z0-9]+)/.exec(q); var g0 = m && get("g:" + m[1]); return g0 ? { g: pub(g0), now: now } : { error: "Game not found." };
		}
		if (b.act === "hrun") return { ok: true };
		if (b.act === "new") { var g = { id: (rnd() + "abcdefgh").slice(0, 8), o: b.o, pub: b.pub, round: 0, start: 0, created: now, p: [{ n: b.name, k: rnd() + rnd() }] }; put("g:" + g.id, g); put("list", [g.id].concat(get("list") || []).slice(0, 20)); return { g: pub(g), key: g.p[0].k, seat: 0, now: now }; }
		var gg = get("g:" + b.id); if (!gg) return { error: "Game not found." };
		if (b.act === "join") { if (gg.start) return { error: "That game has started already." }; if (gg.p.length > 3) return { error: "That game is full." }; gg.p.push({ n: b.name, k: rnd() + rnd() }); put("g:" + gg.id, gg); return { g: pub(gg), key: gg.p[gg.p.length - 1].k, seat: gg.p.length - 1, now: now }; }
		var seat = -1; gg.p.forEach(function (p, i) { if (p.k === b.key) seat = i; }); if (seat < 0) return { error: "That isn't your game." };
		function draw() { var o = G.optParse(gg.o); o.s = Math.floor(Math.random() * 46656); gg.o = G.optCode(o); gg.round++; gg.start = now; put("g:" + gg.id, gg); }
		if (b.act === "start") { if (gg.p.length < 2) return { error: "Nobody has joined yet." }; if (!gg.start && seat === 0) draw(); return { g: pub(gg), now: now }; }
		if (b.act === "shots") { var s = b.round === gg.round && G.dec(b.r), res = s && G.run(G.optParse(gg.o), s); if (!res) return { error: "Those shots aren't possible.", now: now }; put("m:" + gg.id + ":" + gg.round + ":" + seat, { r: b.r, n: res.n, to: res.to, thru: res.thru, done: res.done }); return { g: pub(gg), now: now }; }
		if (b.act === "leave") { gg.p[seat].left = true; put("g:" + gg.id, gg); return { g: pub(gg), now: now }; }
		if (b.act === "rematch") { if (gg.p.filter(function (p) { return !p.left; }).length < 2) return { error: "The others have left." }; if (b.round === gg.round && pub(gg).status === "over") draw(); return { g: pub(gg), now: now }; }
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
	window.GFNet = { api: api, hive: MOCK ? fake : real, MOCK: MOCK };
})();

/* MES Golf: the "Learn golf" tab (score names, parts of a hole, clubs, curves, dictionary). */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("gf")) return;
	var G = window.MESGolf, $ = function (i) { return document.getElementById("gf-" + i); }, esc = window.MESSport.esc, par = 4, cur = 3, club = 6, built = false, unit = function () { return "m"; };
	function dist(m) { return unit() === "y" ? Math.round(m * 1.09361) + " yards" : Math.round(m) + " m"; }
	/* ---------- score names ---------- */
	var MORE = { ace: "Every golfer dreams of it. Most never see one: about 1 in 12,000 tries on a par 3.", alb: "Very rare, even for professionals. Americans also say double eagle.", eagle: "For example 3 strokes on a par 5. Birds again: the bigger the bird, the better the score.", birdie: "An American called a great shot \"a bird of a shot\" around 1900. The name stayed. On a scorecard it gets a circle.", par: "The normal result for a very good player. \"Even par\" means the whole round was exactly par.", bogey: "A good score for most people. On a scorecard it gets a square.", dbl: "Often a ball in the water or in a bunker.", tri: "It happens to everybody. Forget it and play the next hole.", more: "Many club rounds stop counting at double par: pick the ball up and go on." };
	function ladder() {
		var h = "", n; for (n = 1; n <= par + 4; n++) { var t = G.term(n, par), d = n - par; h += '<button type="button" data-n="' + n + '" class="' + (d < 0 ? "is-good" : d > 0 ? "is-bad" : "") + (Math.abs(d) > 1 ? " is-dbl" : "") + '" aria-pressed="' + (n === cur) + '"><b><span>' + n + "</span></b>" + esc(t.n.replace("!", "")) + "</button>"; } $("ladder").innerHTML = h;
		var q = G.term(cur, par), e = cur - par; $("lout").innerHTML = "<b>" + esc(q.n) + "</b> " + cur + (cur === 1 ? " stroke" : " strokes") + " on a par " + par + ", written " + (e ? G.toPar(e) : "E (even)") + ". " + esc(q.d) + " " + esc(MORE[q.k] || "");
		[].forEach.call($("lpar").children, function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-v") === par)); });
	}
	/* ---------- the hole ---------- */
	var PARTS = [["tee", "Tee", "The start. The ball may stand on a small wooden peg, which is also called a tee."], ["fairway", "Fairway", "The short grass between tee and green. From here the ball is easy to hit."], ["rough", "Rough", "Longer grass beside the fairway. It grabs the club: the ball flies shorter and with less spin."], ["bunker", "Bunker", "A pit filled with sand, also called a sand trap. You need the sand wedge to get out."], ["water", "Water hazard", "A pond, stream or the sea. A ball in the water costs one penalty stroke."], ["green", "Green", "The very short, smooth grass around the hole. Here you roll the ball with the putter."], ["fringe", "Fringe", "The ring of slightly longer grass around the green."], ["pin", "Flag and hole", "The flag (pin) shows from far away where the hole is. The hole is 10.8 cm wide."], ["ob", "Out of bounds", "Outside the white stakes. One penalty stroke, and you play again from the same place."], ["trees", "Trees", "A ball that hits a tree drops down. Often it is better to play around them."]], part = "fairway";
	function holeMap() {
		$("hmap").innerHTML = '<svg viewBox="0 0 560 330" role="img" aria-label="A golf hole seen from above"><rect width="560" height="330" fill="#3b6b2c" data-p="ob"/><path d="M40 165Q60 60 250 50T520 90Q545 180 500 260T260 300T60 260Z" fill="#5d9440" data-p="rough"/><path d="M130 185C210 150 260 130 330 140S420 175 440 175" stroke="#8fd062" stroke-width="58" fill="none" stroke-linecap="round" data-p="fairway"/><rect x="52" y="172" width="44" height="30" rx="4" fill="#a2dc78" data-p="tee" transform="rotate(-14 74 187)"/><circle cx="66" cy="184" r="3" fill="#2b6fd6"/><circle cx="72" cy="203" r="3" fill="#2b6fd6"/><ellipse cx="470" cy="165" rx="52" ry="42" fill="#83bf5a" data-p="fringe"/><ellipse cx="470" cy="165" rx="42" ry="33" fill="#b4ec8b" data-p="green"/><ellipse cx="402" cy="112" rx="24" ry="13" fill="#f3e3b1" data-p="bunker"/><ellipse cx="432" cy="222" rx="25" ry="12" fill="#f3e3b1" data-p="bunker"/><path d="M215 222Q250 196 300 214T350 262Q300 288 245 270T215 222Z" fill="#4b9fd4" data-p="water"/>' + [[150, 90], [185, 78], [222, 84], [130, 240], [160, 262], [310, 74], [345, 82], [505, 235], [380, 262]].map(function (t) { return '<g data-p="trees"><circle cx="' + t[0] + '" cy="' + t[1] + '" r="15" fill="#2a5a24"/><circle cx="' + (t[0] - 4) + '" cy="' + (t[1] - 5) + '" r="9" fill="#3f7a35"/></g>'; }).join("") + [[36, 130], [120, 46], [250, 34], [390, 34], [530, 90], [545, 180], [500, 282], [250, 316], [60, 278]].map(function (s) { return '<rect x="' + s[0] + '" y="' + s[1] + '" width="4" height="12" fill="#fff" data-p="ob"/>'; }).join("") + '<path d="M86 184C180 90 260 60 322 138" stroke="#fff" stroke-width="2.5" stroke-dasharray="7 6" fill="none"/><path d="M322 138C370 80 430 90 462 150" stroke="#fff" stroke-width="2.5" stroke-dasharray="7 6" fill="none"/><circle cx="322" cy="138" r="4" fill="#fff"/><text x="196" y="62" fill="#fff" font-size="13" font-weight="700">1st stroke</text><text x="352" y="66" fill="#fff" font-size="13" font-weight="700">2nd</text><g data-p="pin"><rect x="440" y="140" width="60" height="50" fill="transparent"/><circle cx="478" cy="172" r="5" fill="#102010"/><path d="M478 172V126" stroke="#fff" stroke-width="3"/><path d="M478 126l26 9-26 9z" fill="#e5252f"/></g></svg>';
		$("hwords").innerHTML = PARTS.map(function (p) { return '<button type="button" data-p="' + p[0] + '">' + p[1] + "</button>"; }).join("");
	}
	function showPart(k) { part = k; var p = PARTS.filter(function (x) { return x[0] === k; })[0]; $("hout").innerHTML = "<b>" + p[1] + ".</b> " + esc(p[2]); [].forEach.call($("hwords").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-p") === k)); }); [].forEach.call($("hmap").querySelectorAll("svg [data-p]"), function (e) { var on = e.getAttribute("data-p") === k; e.style.filter = on ? "drop-shadow(0 0 5px #fff) brightness(1.15)" : ""; }); }
	/* ---------- clubs ---------- */
	function clubs() { $("clubs").innerHTML = G.CLUBS.slice(0, 12).map(function (c, i) { return '<button type="button" data-c="' + i + '">' + c.n + "</button>"; }).join("") + '<button type="button" data-c="13">Putter</button>'; }
	function fly() {
		var cv = $("fly"), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; var d = Math.min(2, window.devicePixelRatio || 1); cv.width = w * d; cv.height = h * d; var x = cv.getContext("2d"); x.scale(d, d); var g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#9ccbeb"); g.addColorStop(1, "#e2f0f8"); x.fillStyle = g; x.fillRect(0, 0, w, h); var B = h - 34, k = (w - 40) / 275, up = Math.min(k, (B - 18) / 42); x.fillStyle = "#6fb04c"; x.fillRect(0, B, w, 34); x.font = "12px sans-serif"; x.textAlign = "center";
		for (var m = 0; m <= 250; m += 50) { x.fillStyle = "rgba(255,255,255,.7)"; x.fillRect(20 + m * k, B, 1.5, 9); x.fillStyle = "#12301a"; x.fillText(m ? dist(m) : "tee", 20 + m * k + (m ? 0 : 6), B + 24); }
		var R = G.reach(); function draw(i, on) { var p = R[i].path, n = p.length / 3; x.beginPath(); for (var j = 0; j < n; j++) { var X = 20 + p[j * 3 + 1] * k, Y = B - p[j * 3 + 2] * up; if (j) x.lineTo(X, Y); else x.moveTo(X, Y); } x.strokeStyle = on ? "#c4231f" : "rgba(20,50,90,.28)"; x.lineWidth = on ? 3.5 : 1.5; x.stroke(); if (on) { x.beginPath(); x.arc(20 + R[i].total * k, B - 3, 5, 0, 7); x.fillStyle = "#fff"; x.fill(); x.strokeStyle = "#c4231f"; x.lineWidth = 2; x.stroke(); } }
		for (var i = 0; i < 12; i++) if (i !== club) draw(i); if (club < 12) draw(club, true); else { x.strokeStyle = "#c4231f"; x.lineWidth = 3.5; x.beginPath(); x.moveTo(20, B - 2); x.lineTo(20 + 13 * k, B - 2); x.stroke(); }
		var c = G.CLUBS[club], r = R[club]; $("cout").innerHTML = "<b>" + c.n.replace(", short", "") + ".</b> " + esc(club === 13 ? "Rolls the ball on the green. Its face is almost upright, so the ball does not fly. About 4 of 10 strokes in a round are putts." : c.use) + (club < 12 ? " Flies about <b>" + dist(r.carry) + "</b>, stops at about " + dist(r.total) + ", goes " + dist(r.apex) + " high. Face angle (loft) " + c.loft + "°." : ""); [].forEach.call($("clubs").children, function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-c") === club)); });
	}
	/* ---------- curves ---------- */
	var CUR = [["draw", "Draw", "M280 250C330 170 330 90 282 30", "A gentle curve to the left. It rolls a little further. Many good players like it."], ["fade", "Fade", "M280 250C230 170 230 90 278 30", "A gentle curve to the right. It lands softly and is easy to control."], ["straight", "Straight", "M280 250V30", "The rarest shot of all: even professionals nearly always have a small curve."], ["hook", "Hook", "M280 250C350 190 330 90 170 52", "A draw that went wrong: far to the left."], ["slice", "Slice", "M280 250C210 190 230 90 390 52", "The most common mistake of beginners: far to the right, often into the trees."], ["push", "Push", "M280 250L372 44", "Straight, but to the right of the target."], ["pull", "Pull", "M280 250L188 44", "Straight, but to the left of the target."]], cr = "slice";
	function curves() {
		var c = CUR.filter(function (q) { return q[0] === cr; })[0]; $("curves").innerHTML = CUR.map(function (q) { return '<button type="button" data-k="' + q[0] + '" aria-pressed="' + (q[0] === cr) + '">' + q[1] + "</button>"; }).join("");
		$("csvg").innerHTML = '<svg viewBox="0 0 560 280" role="img" aria-label="' + c[1] + '"><rect width="560" height="280" fill="#4f8a38"/><rect x="190" width="180" height="280" fill="#84c55a"/><circle cx="280" cy="30" r="24" fill="#b4ec8b"/><path d="M280 32V8l15 6-15 6" fill="#e5252f" stroke="#fff" stroke-width="1.5"/><path d="M280 250V40" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 7" opacity=".7"/>' + CUR.map(function (q) { return '<path d="' + q[2] + '" fill="none" stroke="' + (q[0] === cr ? "#ffd23f" : "rgba(255,255,255,.28)") + '" stroke-width="' + (q[0] === cr ? 6 : 2) + '" stroke-linecap="round"/>'; }).join("") + '<circle r="7" fill="#fff" stroke="#333"><animateMotion dur="2.2s" repeatCount="indefinite" path="' + c[2] + '" keyPoints="0;1;1" keyTimes="0;0.75;1" calcMode="linear"/></circle></svg>'; $("crout").innerHTML = "<b>" + c[1] + ".</b> " + esc(c[3]);
	}
	/* ---------- dictionary ---------- */
	var WORDS = [["Ace", "A hole-in-one: the ball goes in with the first stroke."], ["Address", "Standing ready beside the ball, just before the swing."], ["Albatross", "Three strokes fewer than par on one hole."], ["Approach", "The shot towards the green."], ["Back nine", "Holes 10 to 18. Holes 1 to 9 are the front nine."], ["Backspin", "The ball spins backwards. It flies higher and stops sooner."], ["Birdie", "One stroke fewer than par."], ["Bogey", "One stroke more than par."], ["Break", "How much a putt curves because the green slopes."], ["Bunker", "A pit filled with sand. Also: sand trap."], ["Caddie", "The person who carries the bag and gives advice. In this game the caddie picks club, aim and power."], ["Carry", "How far the ball flies before it touches the ground."], ["Chip", "A short, low shot next to the green that rolls most of the way."], ["Divot", "The piece of grass a club cuts out of the ground. Put it back."], ["Dogleg", "A hole that bends to the left or right."], ["Drive", "The first long shot from the tee."], ["Driver", "The longest club, used from the tee."], ["Eagle", "Two strokes fewer than par."], ["Fairway", "The short grass between tee and green."], ["Fore!", "What you shout when a ball flies towards people. It means: watch out!"], ["Gimme", "A putt so short that the others let you count it as in. Only among friends."], ["Green", "The very short grass around the hole."], ["Green in regulation", "On the green with two strokes left for par, for example after 2 strokes on a par 4."], ["Handicap", "A number for how well you play. A player with handicap 18 needs about 18 strokes more than par, and may take them off to play fairly against better players."], ["Hazard", "An obstacle such as water or a bunker."], ["Hook", "A strong curve to the left (for right-handers)."], ["Honour", "The right to play first from the tee. It goes to the best score of the last hole."], ["Hybrid", "A club between a wood and an iron, easy to hit."], ["Iron", "A club with a flat metal head, numbered 3 to 9. A higher number flies higher and shorter."], ["Lay up", "Playing short on purpose, for example to stop before water."], ["Lie", "How the ball lies: on short grass, in the rough, in sand."], ["Links", "A golf course by the sea, with dunes and wind and few trees."], ["Lip out", "The ball runs around the edge of the hole and stays out."], ["Loft", "The angle of the club face. More loft = higher and shorter."], ["Match play", "Every hole is a small match of its own. Whoever wins more holes wins, no matter how many strokes."], ["Mulligan", "A second try that does not count. Friendly, but against the rules."], ["Par", "The number of strokes a very good player needs for a hole."], ["Penalty stroke", "An extra stroke added to your score, for example after a ball in the water."], ["Pin", "The flagstick in the hole."], ["Pitch", "A short, high shot that stops quickly."], ["Putt", "Rolling the ball on the green."], ["Putter", "The club for the green, with an upright face."], ["Rough", "The longer grass beside the fairway."], ["Sand wedge", "The club for getting out of bunkers."], ["Scratch player", "Somebody with handicap 0, who usually plays par."], ["Slice", "A strong curve to the right (for right-handers)."], ["Stableford", "A way of scoring with points: par gives 2, birdie 3, bogey 1. Highest number wins."], ["Stroke play", "All strokes of the round are added up. The lowest number wins. This is how this game counts."], ["Tee", "The place where a hole starts, and the small peg for the ball."], ["Wedge", "A club with a lot of loft for short, high shots."], ["Wood", "A club with a big head for long shots. Today the heads are made of metal."]];
	function words() { var q = $("gq").value.trim().toLowerCase(), l = WORDS.filter(function (w) { return !q || (w[0] + " " + w[1]).toLowerCase().indexOf(q) >= 0; }); l.sort(function (a, b) { var x = a[0].toLowerCase().indexOf(q) === 0 ? 0 : 1, y = b[0].toLowerCase().indexOf(q) === 0 ? 0 : 1; return q ? x - y : 0; }); $("gl").innerHTML = l.length ? l.map(function (w) { return "<div><dt>" + esc(w[0]) + "</dt><dd>" + esc(w[1]) + "</dd></div>"; }).join("") : '<p class="gf-dim">No such word here. Try a shorter one.</p>'; }
	function open(u) {
		if (u) unit = u; if (!built) { built = true; holeMap(); clubs(); words(); curves();
			$("lpar").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { par = +b.getAttribute("data-v"); cur = Math.min(cur, par + 4); ladder(); } }); $("ladder").addEventListener("click", function (e) { var b = e.target.closest("[data-n]"); if (b) { cur = +b.getAttribute("data-n"); ladder(); $("ladder").querySelector('[data-n="' + cur + '"]').focus(); } });
			$("hmap").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (b) showPart(b.getAttribute("data-p")); }); $("hwords").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (b) showPart(b.getAttribute("data-p")); }); $("clubs").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b) { club = +b.getAttribute("data-c"); fly(); } }); $("curves").addEventListener("click", function (e) { var b = e.target.closest("[data-k]"); if (b) { cr = b.getAttribute("data-k"); curves(); $("curves").querySelector('[data-k="' + cr + '"]').focus(); } }); $("gq").addEventListener("input", words); window.addEventListener("resize", function () { if ($("fly").clientWidth) fly(); }); }
		ladder(); showPart(part); fly();
	}
	window.GFSchool = { open: open, WORDS: WORDS };
})();

/* MES Golf: the course in 3D (window.GF3D; three.js through main_js/sport3d.js). Only drawing.
   three x = lib x, y = up (lib z), z = -lib y. */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var T, S3, G = window.MESGolf;
	var LOOK = {
		p: { deep: "#3f7230", rough: "#5b9440", fair: ["#86c25a", "#79b54f"], green: ["#a0dc74", "#94d069"], fringe: "#82bd57", sand: "#f1e2b4", tee: ["#8ecb62", "#82bf57"], far: "#4b7d3a" },
		l: { deep: "#8f8a48", rough: "#ada45c", fair: ["#a4bd66", "#98b25b"], green: ["#aed878", "#a2cd6d"], fringe: "#9dba62", sand: "#efe3c2", tee: ["#a4c468", "#98b85d"], far: "#99915a" },
		m: { far: "#69a84c" }
	};
	var SKY = { day: { top: "#3f8fdc", mid: "#a9d5f5", low: "#dcecf5", sun: ["#fff4de", 2.7], hemi: ["#dcefff", "#7c9a5c", 1.25], fog: "#cfe3ef" }, evening: { top: "#33427e", mid: "#e79a78", low: "#ffd7a0", sun: ["#ffc48a", 2.5], hemi: ["#ffd9c4", "#5d6a52", 0.95], fog: "#edc4a0" } };
	function std(c, r, o) { var p = { color: c, roughness: r === undefined ? 0.85 : r }; for (var k in o || {}) p[k] = o[k]; return new T.MeshStandardMaterial(p); }
	function create(el, o) { S3 = window.MESSport3D; G = window.MESGolf; return S3.load().then(function (m) { T = m; return new View(el, o); }); }

	function View(el, o) {
		var self = this; this.o = o; this.balls = []; this.small = Math.min(screen.width, screen.height) < 700;
		var st = this.st = S3.stage(el, { bg: "#cfe3ef", fov: 48, ease: 3.2, canOrbit: o.canOrbit, onFree: o.onFree, onFrame: function (dt, now) { o.onFrame(dt, now); self.tick(dt, now); } });
		st.cam.near = 0.08; st.cam.far = 2600; var sc = st.scene; sc.fog = new T.Fog("#cfe3ef", 260, 1500);
		this.hemi = new T.HemisphereLight("#fff", "#888", 1); sc.add(this.hemi); var s = this.sun = new T.DirectionalLight("#fff", 2); s.castShadow = true; s.shadow.mapSize.set(this.small ? 1024 : 2048, this.small ? 1024 : 2048); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03; sc.add(s); sc.add(s.target);
		this.noise = S3.canvasTex(256, 256, function (c, w, h) { c.fillStyle = "#808080"; c.fillRect(0, 0, w, h); for (var i = 0; i < 9000; i++) { var v = 90 + (i * 7919) % 90; c.fillStyle = "rgba(" + v + "," + v + "," + v + ",.5)"; c.fillRect((i * 131.7) % w, (i * 57.31 + i * i * 0.013) % h, 1 + i % 2, 1 + i % 3); } }); this.noise.wrapS = this.noise.wrapT = T.RepeatWrapping; this.noise.colorSpace = T.NoColorSpace;
		this.world = new T.Group(); sc.add(this.world); this.skyDome = new T.Mesh(new T.SphereGeometry(2200, 24, 16), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, depthWrite: false })); sc.add(this.skyDome);
		this.flag = this.makeFlag(); sc.add(this.flag);
		this.man = this.makeMan(); sc.add(this.man.root);
		this.trail = ribbon("#ffffff", 0.75); sc.add(this.trail.mesh); this.aim = ribbon("#ffe14a", 0.95); sc.add(this.aim.mesh); this.roll = ribbon("#ff9a3c", 0.95); sc.add(this.roll.mesh);
		this.target = new T.Mesh(new T.RingGeometry(0.72, 1, 40), new T.MeshBasicMaterial({ color: "#ffe14a", transparent: true, opacity: 0.9, side: T.DoubleSide, depthTest: false })); this.target.rotation.x = -Math.PI / 2; this.target.visible = false; this.target.renderOrder = 6; sc.add(this.target);
		this.arrows = null; this.setSky(o.sky || "day");
	}
	var P = View.prototype;
	P.setSky = function (k) {
		var c = this.sky = SKY[k] || SKY.day, m = this.skyDome.material, old = m.map; this.hemi.color.set(c.hemi[0]); this.hemi.groundColor.set(c.hemi[1]); this.hemi.intensity = c.hemi[2]; this.sun.color.set(c.sun[0]); this.sun.intensity = c.sun[1]; this.sunDir = k === "evening" ? new T.Vector3(-0.8, 0.42, 0.35).normalize() : new T.Vector3(-0.5, 0.85, 0.35).normalize(); this.st.scene.fog.color.set(c.fog); this.st.scene.background = new T.Color(c.fog);
		m.map = S3.canvasTex(1024, 512, function (x, w, h) { var g = x.createLinearGradient(0, 0, 0, h * 0.52); g.addColorStop(0, c.top); g.addColorStop(0.72, c.mid); g.addColorStop(1, c.low); x.fillStyle = g; x.fillRect(0, 0, w, h); var r = G.rng(77); for (var i = 0; i < 26; i++) { var cx = r() * w, cy = h * (0.2 + r() * 0.24), s = 12 + r() * 26; for (var j = 0; j < 9; j++) { var px = cx + (r() - 0.5) * s * 4, py = cy + (r() - 0.6) * s * 0.7, q = s * (0.4 + r() * 0.5), gg = x.createRadialGradient(px, py, 0, px, py, q); gg.addColorStop(0, "rgba(255,255,255,.55)"); gg.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gg; x.fillRect(px - q, py - q, q * 2, q * 2); } } }); m.map.anisotropy = 1; m.needsUpdate = true; if (old) old.dispose(); this.st.kick();
	};
	/* a strip that always turns towards the camera: trails and aiming lines */
	function ribbon(color, op) {
		var MAX = 700, geo = new T.BufferGeometry(), pos = new Float32Array(MAX * 6), idx = []; geo.setAttribute("position", new T.BufferAttribute(pos, 3)); for (var i = 0; i < MAX - 1; i++) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } geo.setIndex(idx); geo.setDrawRange(0, 0);
		var mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color: color, transparent: true, opacity: op, side: T.DoubleSide, depthWrite: false, fog: false, toneMapped: false })); mesh.frustumCulled = false; mesh.renderOrder = 5;
		return { mesh: mesh, pts: null, draw: function (cam, px, dash) {
			var p = this.pts, n = p ? Math.min(MAX, p.length / 3) : 0; mesh.visible = n > 1; if (n < 2) return; var c = cam.position, k = 0, out = [];
			for (var i = 0; i < n; i++) { var j = i < n - 1 ? i : i - 1, dx = p[j * 3 + 3] - p[j * 3], dy = p[j * 3 + 4] - p[j * 3 + 1], dz = p[j * 3 + 5] - p[j * 3 + 2], x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], ex = x - c.x, ey = y - c.y, ez = z - c.z, d = Math.sqrt(ex * ex + ey * ey + ez * ez), nx = dy * ez - dz * ey, ny = dz * ex - dx * ez, nz = dx * ey - dy * ex, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, w = d * px / l; pos[k++] = x + nx * w; pos[k++] = y + ny * w; pos[k++] = z + nz * w; pos[k++] = x - nx * w; pos[k++] = y - ny * w; pos[k++] = z - nz * w; }
			geo.attributes.position.needsUpdate = true; geo.setDrawRange(0, (n - 1) * 6);
		} };
	}
	P.makeFlag = function () {
		var g = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 2.2, 8), std("#fdfdf5", 0.4)); pole.position.y = 1.1; pole.castShadow = true; g.add(pole); var f = new T.Mesh(new T.PlaneGeometry(0.62, 0.4, 10, 1), new T.MeshStandardMaterial({ color: "#e5252f", side: T.DoubleSide, roughness: 0.7, emissive: "#5a0a0e" })); f.position.set(0.31, 1.98, 0); f.castShadow = true; g.add(f); g.userData.f = f; g.userData.p0 = f.geometry.attributes.position.array.slice();
		var hole = this.cup = new T.Mesh(new T.CircleGeometry(G.CUP, 28), new T.MeshBasicMaterial({ color: "#0c0f0a" })); hole.rotation.x = -Math.PI / 2; var rim = new T.Mesh(new T.RingGeometry(G.CUP, G.CUP * 1.18, 28), new T.MeshBasicMaterial({ color: "#f4f6ee" })); rim.position.z = 0.0005; hole.add(rim); this.st.scene.add(hole); return g;
	};
	P.makeMan = function () {
		var p = S3.person({ shirt: "#f4f6fb", pants: "#2b3a57", hair: "#3b2a20" }), cap = new T.Mesh(new T.SphereGeometry(0.128, 18, 10, 0, 7, 0, 1.45), std("#c92a2a")); cap.position.set(0, 0.115, 0); p.head.add(cap); var peak = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.014, 18, 1, false, -1.57, 3.14), std("#c92a2a")); peak.scale.z = 1.3; peak.position.set(0, 0.13, 0.085); p.head.add(peak);
		var club = new T.Group(), sh = new T.Mesh(new T.CylinderGeometry(0.008, 0.006, 0.92, 8), std("#c9ced6", 0.3, { metalness: 0.7 })); sh.position.y = -0.46; sh.castShadow = true; club.add(sh); var head = new T.Mesh(new T.BoxGeometry(0.1, 0.05, 0.05), std("#8b93a0", 0.3, { metalness: 0.8 })); head.position.set(0.03, -0.92, 0); head.castShadow = true; club.add(head); p.clubHead = head; p.club = club; p.torso.add(club); return p;
	};
	/* the golfer: u = 0 address, -1 top of the back swing, 1 follow through. He stands left of the ball and looks at it */
	P.swing = function (u, putt) {
		var m = this.man, k = putt ? 0.28 : 1, tw = -u * 1.15 * k; m.pose({ lean: 0.5, crouch: 0.05, twist: tw, armL: -0.62 - Math.abs(u) * 0.75 * k, armR: -0.62 - Math.abs(u) * 0.75 * k, outL: -0.32, outR: -0.32, kneeL: 0.22, kneeR: 0.22, legL: -0.18, legR: -0.18, nod: 0.3 });
		var a = 0.62 + Math.abs(u) * 0.75 * k; m.club.position.set(0, 0.47 - Math.cos(a) * 0.52, Math.sin(a) * 0.52); m.club.rotation.set(-0.42 - Math.abs(u) * 0.9 * k, 0, (u < 0 ? -1 : 1) * Math.abs(u) * 1.7 * k * -1);
	};

	/* ---------- the hole ---------- */
	P.clear = function () { this.world.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && !o.userData.keep) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); while (this.world.children.length) this.world.remove(this.world.children[0]); };
	P.setHole = function (h) {
		if (this.h === h) return; this.slopes(false); this.h = h; this.clear(); this.anim = []; this.C = LOOK[h.course]; this.trail.pts = this.aim.pts = this.roll.pts = null; this.target.visible = false;
		if (h.full) this.buildFull(h); else this.buildMini(h);
		var z = h.cupZ; this.flag.position.set(h.cup[0], z, -h.cup[1]); this.cup.position.set(h.cup[0], z + (h.full ? 0.012 : 0.006), -h.cup[1]); this.flag.scale.setScalar(h.full ? 1 : 0.42); this.st.kick();
	};
	function gridMesh(x0, y0, x1, y1, nx, ny, zf, mat) {
		var g = new T.PlaneGeometry(1, 1, nx, ny), p = g.attributes.position, n = 0; for (var j = 0; j <= ny; j++) for (var i = 0; i <= nx; i++) { var x = x0 + (x1 - x0) * i / nx, y = y1 - (y1 - y0) * j / ny; p.setXYZ(n++, x, zf(x, y), -y); } g.computeVertexNormals(); var m = new T.Mesh(g, mat); m.receiveShadow = true; return m;
	}
	/* grass close up: a repeating noise on top of the painted map */
	P.ground = function (map, scale, o) {
		var self = this, m = std("#ffffff", 0.95, Object.assign({ map: map }, o || {})); m.onBeforeCompile = function (s) { s.uniforms.uN = { value: self.noise }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; uniform sampler2D uN;").replace("#include <map_fragment>", "#include <map_fragment>\nfloat nz = texture2D(uN, vWp.xz * " + scale.toFixed(3) + ").r * 0.6 + texture2D(uN, vWp.xz * " + (scale * 0.13).toFixed(3) + ").r * 0.4; diffuseColor.rgb *= 0.62 + nz * 0.78;"); }; return m;
	};
	/* paints the ground of a full hole: c = context, k = pixels a metre, (X, Y) = lib place of the left upper corner */
	function paint(c, w, hh, h, C, k, X, Y, fine) {
		function px(x) { return (x - X) * k; } function py(y) { return (Y - y) * k; } var L = h.line, G2 = G, i;
		function path(q, from) { q.beginPath(); var a = G2.pointAt(L, from || 0), run = 0; q.moveTo(px(a[0]), py(a[1])); for (var i = 1; i < L.length; i++) { run += G2.dist(L[i - 1], L[i]); if (run > (from || 0)) q.lineTo(px(L[i][0]), py(L[i][1])); } }
		function el(q, e, g) { q.beginPath(); q.ellipse(px(e.x), py(e.y), (e.a + g) * k, (e.b + g) * k, -e.rot * Math.PI / 180, 0, 7); }
		c.fillStyle = C.deep; c.fillRect(0, 0, w, hh); c.lineJoin = c.lineCap = "round"; c.strokeStyle = C.rough; c.lineWidth = (h.w + 16) * 2 * k; path(c); c.stroke(); el(c, h.green, h.green.a * 2 - 0 > 0 ? (h.green.a + h.green.b) : 0); c.fillStyle = C.rough; c.fill();
		c.save(); c.translate(px(0), py(0)); c.fillStyle = C.rough; c.fillRect(-14 * k, -12 * k, 28 * k, 26 * k); c.restore();
		/* fairway with mowing stripes */
		var f = document.createElement("canvas"); f.width = w; f.height = hh; var q = f.getContext("2d"); q.lineJoin = "round"; q.strokeStyle = C.fair[0]; q.lineWidth = h.w * 2 * k; path(q, h.from); q.stroke(); var e = L[L.length - 1]; q.fillStyle = C.fair[0]; q.beginPath(); q.arc(px(e[0]), py(e[1]), h.w * k, 0, 7); q.fill(); q.globalCompositeOperation = "source-atop"; q.fillStyle = C.fair[1]; for (var y = Math.floor((Y - hh / k) / 14) * 14; y < Y; y += 14) q.fillRect(0, py(y + 7), w, 7 * k); c.drawImage(f, 0, 0);
		/* tee */
		for (i = 0; i < 5; i++) { c.fillStyle = C.tee[i % 2]; c.fillRect(px(-4 + i * 1.6), py(5), 1.6 * k + 1, 10 * k); }
		el(c, h.green, 2.5); c.fillStyle = C.fringe; c.fill(); c.save(); el(c, h.green, 0); c.clip(); c.fillStyle = C.green[0]; c.fillRect(0, 0, w, hh); c.fillStyle = C.green[1]; for (i = -20; i < 20; i++) if (i % 2) { c.fillRect(px(h.green.x + i * 1.6), py(h.green.y + 40), 1.6 * k, 80 * k); } c.globalAlpha = 0.5; for (i = -20; i < 20; i++) if (i % 2) c.fillRect(px(h.green.x - 40), py(h.green.y + i * 1.6), 80 * k, 1.6 * k); c.restore();
		h.sand.forEach(function (e) { el(c, e, 0.45); c.fillStyle = "rgba(60,80,30,.6)"; c.fill(); el(c, e, 0); c.fillStyle = C.sand; c.fill(); if (fine) { c.save(); el(c, e, 0); c.clip(); c.strokeStyle = "rgba(150,125,70,.25)"; c.lineWidth = 0.05 * k; for (var i = 1; i < 14; i++) { c.beginPath(); c.arc(px(e.x - 6), py(e.y - 6), i * 0.9 * k, 0, 7); c.stroke(); } c.restore(); } }); h.water.forEach(function (e) { el(c, e, 1.1); c.fillStyle = "#8a7f55"; c.fill(); el(c, e, 0.2); c.fillStyle = "#2c5b52"; c.fill(); });
		/* soft shadows of the trees */
		h.trees.forEach(function (t) { var g = c.createRadialGradient(px(t.x + t.h * 0.25), py(t.y + t.h * 0.18), 0, px(t.x + t.h * 0.25), py(t.y + t.h * 0.18), t.r * 1.5 * k); g.addColorStop(0, "rgba(15,30,10,.42)"); g.addColorStop(1, "rgba(15,30,10,0)"); c.fillStyle = g; c.fillRect(px(t.x) - t.h * k, py(t.y) - t.h * k, t.h * 2.4 * k, t.h * 2 * k); });
	}
	P.buildFull = function (h) {
		var self = this, W = this.world, C = this.C, xs = h.line.map(function (p) { return p[0]; }).concat(h.green.x), x0 = Math.min.apply(null, xs) - h.ob - 24, x1 = Math.max.apply(null, xs) + h.ob + 24, y0 = -40, y1 = h.green.y + 62, k = this.small ? 3 : 4.6, step = this.small ? 2.6 : 2; k = Math.min(k, 3900 / (y1 - y0));
		var gx0 = h.green.x - 30, gx1 = h.green.x + 30, gy0 = h.green.y - 30, gy1 = h.green.y + 30; this.box = { x0: x0, x1: x1, y0: y0, y1: y1 };
		function inG(x, y, m) { return x > gx0 + m && x < gx1 - m && y > gy0 + m && y < gy1 - m; }
		var map = S3.canvasTex(Math.round((x1 - x0) * k), Math.round((y1 - y0) * k), function (c, w, hh) { paint(c, w, hh, h, C, k, x0, y1, false); });
		var nx = Math.round((x1 - x0) / step), ny = Math.round((y1 - y0) / step); W.add(gridMesh(x0, y0, x1, y1, nx, ny, function (x, y) { return h.z(x, y) - (inG(x, y, step) ? 1.2 : 0); }, this.ground(map, 0.42)));
		var kg = this.small ? 11 : 17, gm = S3.canvasTex(60 * kg, 60 * kg, function (c, w, hh) { paint(c, w, hh, h, C, kg, gx0, gy1, true); }); W.add(gridMesh(gx0, gy0, gx1, gy1, 96, 96, function (x, y) { return h.z(x, y) + (inG(x, y, 0.4) ? 0 : -0.02); }, this.ground(gm, 0.8)));
		this.meshZ = function (x, y) { if (inG(x, y, 1)) return h.z(x, y); var u = (x - x0) / (x1 - x0) * nx, v = (y1 - y) / (y1 - y0) * ny, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= nx || j >= ny) return h.z(x, y); u -= i; v -= j; function q(a, b) { return h.z(x0 + (x1 - x0) * a / nx, y1 - (y1 - y0) * b / ny); } var a = q(i, j), b = q(i, j + 1), c = q(i + 1, j + 1), d = q(i + 1, j); return Math.max(h.z(x, y), u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v)); };
		/* the land around it */
		var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, far = gridMesh(cx - 900, cy - 900, cx + 900, cy + 900, 60, 60, function (x, y) { return h.z(x, y) - (x > x0 + 2 && x < x1 - 2 && y > y0 + 2 && y < y1 - 2 ? 6 : 0.15) + Math.max(0, Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) - 480) * 0.09 * (1 + Math.sin(x * 0.011) * Math.cos(y * 0.013)); }, this.ground(null, 0.05)); far.material.color.set(C.far); W.add(far);
		/* water */
		this.ripple = this.ripple || S3.canvasTex(256, 256, function (c, w, hh) { c.fillStyle = "#4b93bd"; c.fillRect(0, 0, w, hh); for (var i = 0; i < 260; i++) { c.strokeStyle = i % 2 ? "rgba(255,255,255,.13)" : "rgba(10,60,90,.16)"; c.lineWidth = 1 + i % 3; c.beginPath(); var x = (i * 67.7) % w, y = (i * 41.3) % hh; c.moveTo(x, y); c.quadraticCurveTo(x + 14, y - 5, x + 30, y); c.stroke(); } }); this.ripple.wrapS = this.ripple.wrapT = T.RepeatWrapping;
		h.water.forEach(function (e) { var g = new T.CircleGeometry(1, 56), uv = g.attributes.uv, i; for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * e.a / 6, uv.getY(i) * e.b / 6); var t = self.ripple.clone(); t.needsUpdate = true; var m = new T.Mesh(g, std("#ffffff", 0.12, { map: t, transparent: true, opacity: 0.93, metalness: 0.1 })); m.rotation.set(-Math.PI / 2, 0, e.rot * Math.PI / 180); m.scale.set(e.a, e.b, 1); m.position.set(e.x, e.z - 0.1, -e.y); m.receiveShadow = true; W.add(m); self.anim.push(function (dt, now) { t.offset.set(now * 0.00002, now * 0.000013); }); });
		/* trees: those the ball can hit, and a wood around the hole */
		var all = h.trees.slice(), r = G.rng(h.idx * 31 + 9), n = h.course === "l" ? 30 : 260; for (var i = 0; i < n; i++) { var a = r() * 6.283, d = 1.0 + r() * 1.5, x = cx + Math.cos(a) * (x1 - x0) * 0.62 * d, y = cy + Math.sin(a) * (y1 - y0) * 0.56 * d, H = h.course === "l" ? 3 + r() * 3 : 10 + r() * 9, pi = r() < 0.5; if (x > x0 + 10 && x < x1 - 10 && y > y0 + 6 && y < y1 - 6) continue; all.push({ x: x, y: y, h: H, r: H * (pi ? 0.2 : 0.29), pine: pi, z: h.z(x, y) - 0.2 }); }
		this.trees(all, h.course === "l"); this.tufts(h);
		/* tee markers, stakes, distance posts */
		[[-2.6, 0.6], [2.6, 0.6]].forEach(function (p) { var m = new T.Mesh(new T.SphereGeometry(0.11, 14, 10), std("#2b6fd6", 0.4)); m.position.set(p[0], h.z(p[0], p[1]) + 0.09, -p[1]); m.castShadow = true; W.add(m); });
		var tot = G.lineDist(h.line, 0, 0).len, stakes = []; for (var s = 20; s < tot; s += 34) { var c0 = G.pointAt(h.line, s), c1 = G.pointAt(h.line, s + 2), l = G.dist(c0, c1) || 1, ux = (c1[0] - c0[0]) / l, uy = (c1[1] - c0[1]) / l; [-1, 1].forEach(function (sd) { var X = c0[0] + uy * h.ob * sd, Y = c0[1] - ux * h.ob * sd; if (Math.abs(G.lineDist(h.line, X, Y).d - h.ob) < 1 && h.surf(X, Y) !== "water") stakes.push([X, Y]); }); }
		if (stakes.length) { var im = new T.InstancedMesh(new T.BoxGeometry(0.09, 1.1, 0.09), std("#ffffff", 0.6), stakes.length), M = new T.Matrix4(); stakes.forEach(function (p, i) { M.makeTranslation(p[0], h.z(p[0], p[1]) + 0.5, -p[1]); im.setMatrixAt(i, M); }); W.add(im); }
		if (h.course === "l" && (h.idx === 1 || h.idx === 5)) W.add(lighthouse(h.idx === 1 ? -78 : 96, h.idx === 1 ? 178 : 330, h)); if (h.idx === 8) W.add(clubhouse(h.green.x + 6, h.green.y + 44, h));
	};
	function lighthouse(x, y, h) { var g = new T.Group(); for (var i = 0; i < 5; i++) { var c = new T.Mesh(new T.CylinderGeometry(2.7 - i * 0.28 - 0.28, 2.7 - i * 0.28, 4, 24), std(i % 2 ? "#ffffff" : "#d63a34", 0.6)); c.position.y = 2 + i * 4; g.add(c); } var l = new T.Mesh(new T.CylinderGeometry(1, 1, 2, 16), new T.MeshBasicMaterial({ color: "#fff3b0" })); l.position.y = 21; g.add(l); var t = new T.Mesh(new T.ConeGeometry(1.5, 1.6, 16), std("#7c1f1c")); t.position.y = 22.8; g.add(t); g.position.set(x, h.z(x, y) - 0.4, -y); return g; }
	function clubhouse(x, y, h) { var g = new T.Group(), b = new T.Mesh(new T.BoxGeometry(26, 5, 10), std("#f3ead8")); b.position.y = 2.5; g.add(b); var r = new T.Mesh(new T.CylinderGeometry(0.1, 8, 4.4, 4, 1), std("#8a3b2a")); r.rotation.y = Math.PI / 4; r.scale.set(2.5, 1, 1.05); r.position.y = 7; g.add(r); for (var i = -4; i <= 4; i++) { var w = new T.Mesh(new T.BoxGeometry(1.6, 2, 0.1), std("#3d5a73", 0.2)); w.position.set(i * 2.8, 2.6, 5.03); g.add(w); } g.traverse(function (o) { o.castShadow = true; }); g.position.set(x, h.z(x, y) - 0.3, -y); return g; }
	P.trees = function (l, links) {
		var W = this.world, M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), v = new T.Vector3(), s = new T.Vector3(), col = new T.Color(), pine = l.filter(function (t) { return t.pine; }), rnd = l.filter(function (t) { return !t.pine; });
		function inst(geo, mat, list, f) { if (!list.length) return; var m = new T.InstancedMesh(geo, mat, list.length); list.forEach(function (t, i) { f(t, i, m); }); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; W.add(m); }
		inst(new T.CylinderGeometry(0.7, 1, 1, 7), std("#6a4a31"), l, function (t, i, m) { var r = t.h * 0.022; M.compose(v.set(t.x, t.z + t.h * 0.2, -t.y), q.identity(), s.set(r, t.h * 0.44, r)); m.setMatrixAt(i, M); });
		var cone = new T.ConeGeometry(1, 1, 9, 3), pc = cone.attributes.position; for (var i = 0; i < pc.count; i++) { var k = 1 + 0.16 * Math.sin(i * 12.9); pc.setX(i, pc.getX(i) * k); pc.setZ(i, pc.getZ(i) * k); }
		[[0.36, 1.35, 0.46], [0.58, 1.05, 0.42], [0.8, 0.72, 0.42]].forEach(function (c) { inst(cone, std("#ffffff", 0.95), pine, function (t, i, m) { q.setFromAxisAngle(up, i * 1.7 + c[0]); M.compose(v.set(t.x, t.z + t.h * c[0], -t.y), q, s.set(t.r * c[1], t.h * c[2], t.r * c[1])); m.setMatrixAt(i, M); m.setColorAt(i, col.setHSL(0.33 + (i * 37 % 10) * 0.004, 0.42, 0.2 + (i * 53 % 10) * 0.009)); }); });
		var ico = new T.IcosahedronGeometry(1, 3), p = ico.attributes.position; for (i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i), z = p.getZ(i), kk = 1 + 0.13 * Math.sin(x * 7 + 1) * Math.sin(y * 6 + 2) + 0.09 * Math.sin(z * 11 + x * 5); p.setXYZ(i, x * kk, y * kk, z * kk); var nn = 1 + 0.5 * Math.sin(x * 9 + y * 5) * Math.sin(z * 8); ico.attributes.normal.setXYZ(i, x * nn, y, z * nn); }
		[[0, 0.66, 0, 1, 0.36], [0.5, 0.52, 0.3, 0.68, 0.25], [-0.48, 0.55, -0.28, 0.66, 0.24]].forEach(function (c) { inst(ico, std("#ffffff", 0.95), rnd, function (t, i, m) { q.setFromAxisAngle(up, i * 2.1); M.compose(v.set(t.x + c[0] * t.r, t.z + t.h * c[1], -t.y + c[2] * t.r), q, s.set(t.r * c[3], t.h * c[4], t.r * c[3])); m.setMatrixAt(i, M); m.setColorAt(i, links ? col.setHSL(0.16, 0.45, 0.3 + (i * 53 % 10) * 0.01) : col.setHSL(0.26 + (i * 37 % 10) * 0.007, 0.46, 0.27 + (i * 53 % 10) * 0.011)); }); });
	};
	/* tall grass in the rough */
	P.tufts = function (h) {
		var N = this.small ? 1500 : 4200, r = G.rng(h.idx + 41), geo = new T.BufferGeometry(), a = [], i; for (i = 0; i < 5; i++) { var x = (i - 2) * 0.05, z = (i % 2) * 0.06 - 0.03, l = (i - 2) * 0.05; a.push(x - 0.017, 0, z, x + 0.017, 0, z, x + l, 0.24 + (i % 3) * 0.06, z + l * 0.5); } geo.setAttribute("position", new T.Float32BufferAttribute(a, 3)); var nn = []; for (i = 0; i < a.length / 3; i++) nn.push(0, 1, 0); geo.setAttribute("normal", new T.Float32BufferAttribute(nn, 3));
		var m = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ color: "#c9cfc0", side: T.DoubleSide }), N), M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), v = new T.Vector3(), s = new T.Vector3(), col = new T.Color(), c = this.C, n = 0, tries = 0, len = G.lineDist(h.line, 0, 0).len + 20; while (n < N && tries++ < N * 4) { var at = r() * len, p = G.pointAt(h.line, at), X = p[0] + (r() < 0.5 ? -1 : 1) * (h.w + r() * r() * 34), Y = p[1] + (r() - 0.5) * 12, sf = h.surf(X, Y); if (sf !== "rough" && sf !== "deep") continue; if (sf === "rough" && r() < 0.5) continue; q.setFromAxisAngle(up, r() * 6); var k = sf === "deep" ? 1.3 : 0.75; M.compose(v.set(X, h.z(X, Y) - 0.02, -Y), q, s.set(k * 1.6, k * (0.8 + r() * 0.6), k * 1.6)); m.setMatrixAt(n, M); m.setColorAt(n, col.set(c.rough).multiplyScalar(0.75 + r() * 0.5)); n++; } m.count = n; m.frustumCulled = false; this.world.add(m);
	};

	/* ---------- mini-golf ---------- */
	P.buildMini = function (h) {
		var self = this, W = this.world, o = h.outlines[0], x0 = 99, x1 = -99, y0 = 99, y1 = -99; o.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); this.box = { x0: x0 - 0.5, x1: x1 + 0.5, y0: y0 - 0.5, y1: y1 + 0.5 }; this.meshZ = function (x, y) { return h.z(x, y); };
		var k = 150, hue = ["#1f9d55", "#1f8a8a", "#2f78c4", "#1f9d55", "#2a9d6a", "#7a4fc0", "#1f9d55", "#c2643a", "#8a3f3f"][h.idx], w = x1 - x0, hh = y1 - y0;
		var map = S3.canvasTex(Math.round(w * k), Math.round(hh * k), function (c, W2, H2) {
			c.beginPath(); h.outlines.forEach(function (l) { l.forEach(function (p, i) { c[i ? "lineTo" : "moveTo"]((p[0] - x0) * k, (y1 - p[1]) * k); }); c.closePath(); }); c.save(); c.clip("evenodd"); c.fillStyle = hue; c.fillRect(0, 0, W2, H2); c.fillStyle = "rgba(255,255,255,.06)"; for (var i = 0; i < hh / 0.4; i += 2) c.fillRect(0, i * 0.4 * k, W2, 0.4 * k);
			h.water.forEach(function (q) { c.fillStyle = "#1f6f9e"; c.fillRect((q[0] - x0) * k, (y1 - q[3]) * k, (q[2] - q[0]) * k, (q[3] - q[1]) * k); }); if (h.cone) { c.strokeStyle = "rgba(255,190,90,.5)"; c.lineWidth = 3; for (i = 1; i < 6; i++) { c.beginPath(); c.arc((h.cone[0] - x0) * k, (y1 - h.cone[1]) * k, h.cone[2] * i / 6 * k, 0, 7); c.stroke(); } } h.hills.forEach(function (q) { c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 3; for (i = 1; i < 5; i++) { c.beginPath(); c.arc((q[0] - x0) * k, (y1 - q[1]) * k, q[2] * i / 5 * k, 0, 7); c.stroke(); } }); h.ramps.forEach(function (q) { c.fillStyle = "rgba(255,255,255,.35)"; for (i = 0; i < 4; i++) { var Y = (y1 - (q[0] + (q[1] - q[0]) * (i + 0.5) / 4)) * k, X = (0 - x0) * k; c.beginPath(); c.moveTo(X, Y - 14); c.lineTo(X - 18, Y + 6); c.lineTo(X + 18, Y + 6); c.fill(); } }); c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc((h.tee[0] - x0) * k, (y1 - h.tee[1]) * k, 9, 0, 7); c.fill(); c.restore();
		});
		var nx = Math.round(w / 0.06), ny = Math.round(hh / 0.06), carpet = gridMesh(x0, y0, x1, y1, nx, ny, h.z, this.ground(map, 2.2, { alphaTest: 0.5 })); W.add(carpet);
		/* the lawn: a hole is cut by drawing it lower under the lane */
		var lawn = gridMesh(-60, -50, 60, 70, 90, 90, function (x, y) { return -0.07; }, this.ground(null, 0.5)); lawn.material.color.set("#7dbb55"); W.add(lawn);
		/* borders that follow the ground */
		var brick = std("#b98a5e", 0.8), stone = std("#d9d3c6", 0.85); h.outlines.forEach(function (l, li) { l.forEach(function (a, i) { var b = l[(i + 1) % l.length], len = G.dist(a, b), n = Math.max(1, Math.ceil(len / 0.3)), t = 0.07; for (var j = 0; j < n; j++) { var u0 = j / n, u1 = (j + 1) / n, ax = a[0] + (b[0] - a[0]) * u0, ay = a[1] + (b[1] - a[1]) * u0, bx = a[0] + (b[0] - a[0]) * u1, by = a[1] + (b[1] - a[1]) * u1, mx = (ax + bx) / 2, my = (ay + by) / 2, nxx = (by - ay), nyy = -(bx - ax), nl = Math.sqrt(nxx * nxx + nyy * nyy); nxx /= nl; nyy /= nl; var sd = h.inside(mx + nxx * 0.03, my + nyy * 0.03) ? -1 : 1; mx += nxx * sd * t / 2; my += nyy * sd * t / 2; var z = Math.max(h.z(ax - nxx * sd * 0.02, ay - nyy * sd * 0.02), h.z(bx - nxx * sd * 0.02, by - nyy * sd * 0.02)), m = new T.Mesh(new T.BoxGeometry(nl + (j === 0 || j === n - 1 ? t : 0), 0.17 + z, t), li ? stone : brick); m.position.set(mx, (z + 0.085 - 0.085) / 2 + 0.0, -my); m.rotation.y = Math.atan2(by - ay, bx - ax); m.castShadow = m.receiveShadow = true; W.add(m); } }); });
		h.water.forEach(function (q) { var m = new T.Mesh(new T.PlaneGeometry(q[2] - q[0], q[3] - q[1]), std("#3f9bd0", 0.1, { transparent: true, opacity: 0.85 })); m.rotation.x = -Math.PI / 2; m.position.set((q[0] + q[2]) / 2, 0.006, -(q[1] + q[3]) / 2); W.add(m); });
		h.posts.forEach(function (p, i) { var c = ["#e5484d", "#f5a524", "#2f9e62", "#3b82f6", "#b558d6", "#f06aa8"][i % 6], m = new T.Mesh(new T.CylinderGeometry(p[2], p[2], 0.22, 28), std(c, 0.45)); m.position.set(p[0], 0.11, -p[1]); m.castShadow = true; W.add(m); var t = new T.Mesh(new T.SphereGeometry(p[2] * 0.98, 24, 10, 0, 7, 0, 1.57), std("#ffffff", 0.4)); t.scale.y = 0.45; t.position.set(p[0], 0.22, -p[1]); W.add(t); });
		h.pipes.forEach(function (p) { var z = h.z(p.x, p.y), a = new T.Mesh(new T.CircleGeometry(p.r, 28), new T.MeshBasicMaterial({ color: "#101318" })), b = new T.Mesh(new T.RingGeometry(p.r, p.r * 1.22, 28), std("#f5a524", 0.4)); [a, b].forEach(function (m) { m.rotation.x = -Math.PI / 2; m.position.set(p.x, z + 0.008, -p.y); W.add(m); }); var tb = new T.Mesh(new T.CylinderGeometry(p.r, p.r, 0.3, 24, 1, true), std("#f5a524", 0.4, { side: T.DoubleSide })); tb.rotation.x = Math.PI / 2; tb.position.set(p.ox, h.z(p.ox, p.oy) + p.r * 0.9, -(p.oy - 0.17)); tb.castShadow = true; W.add(tb); });
		h.movers.forEach(function (m) {
			if (m.k === "slide") { var b = new T.Mesh(new T.BoxGeometry(m.w, 0.24, m.d), std("#e5484d", 0.5)), s = new T.Mesh(new T.BoxGeometry(m.w * 0.98, 0.05, m.d * 1.02), std("#ffffff", 0.5)); b.add(s); b.castShadow = true; W.add(b); self.anim.push(function () { b.position.set(G.mover(m, self.mt || 0).x, 0.12, -m.y); }); }
			else { var g = new T.Group(), body = new T.Mesh(new T.CylinderGeometry(0.36, 0.5, 1.25, 8), std("#f6efe0", 0.8)), roof = new T.Mesh(new T.ConeGeometry(0.46, 0.42, 8), std("#b0372f", 0.7)); body.position.y = 0.95; roof.position.y = 1.78; g.add(body); g.add(roof); [-1, 1].forEach(function (s) { var l = new T.Mesh(new T.BoxGeometry(0.64, 0.33, 0.8), std("#e4d8bf", 0.85)); l.position.set(s * 0.48, 0.17, 0); g.add(l); }); var hub = new T.Group(); for (var i = 0; i < 4; i++) { var bl = new T.Mesh(new T.BoxGeometry(0.13, 1.02, 0.025), std("#fff7e8", 0.7)), arm = new T.Mesh(new T.BoxGeometry(0.03, 1.1, 0.035), std("#6a4a31")); bl.position.set(0.05, 0.57, 0); arm.position.y = 0.55; var q = new T.Group(); q.add(bl); q.add(arm); q.rotation.z = i * Math.PI / 2; hub.add(q); } hub.position.set(0, 1.18, 0.5); g.add(hub); g.traverse(function (o) { o.castShadow = true; }); g.position.set(m.x, 0, -(m.y + 0.46)); W.add(g); self.mill = hub;
				/* one blade stands in the door while it is shut */
				self.anim.push(function () { var u = G.mover(m, self.mt || 0).u, sh = m.open + (1 - m.open) / 2; hub.rotation.z = Math.PI + (u - sh) * Math.PI / 2; gate.visible = !G.mover(m, self.mt || 0).open; }); var gate = new T.Mesh(new T.BoxGeometry(m.w, 0.16, 0.02), std("#e5484d", 0.5)); gate.position.set(m.x, 0.08, -m.y); W.add(gate); }
		});
		if (h.cone) { var glow = new T.PointLight("#ff8a3c", 1.2, 2.2); glow.position.set(h.cone[0], 0.6, -h.cone[1]); W.add(glow); }
		/* garden: trees, flowers, stepping stones */
		var r = G.rng(h.idx * 17 + 3), l = [], i; for (i = 0; i < 46; i++) { var a = r() * 6.283, d = 6.5 + r() * 24, X = (x0 + x1) / 2 + Math.cos(a) * d, Y = (y0 + y1) / 2 + Math.sin(a) * d, H = 2.2 + r() * 3.4, pi = r() < 0.4; l.push({ x: X, y: Y, h: H, r: H * (pi ? 0.22 : 0.33), pine: pi, z: -0.07 }); } this.trees(l);
		var fl = new T.InstancedMesh(new T.SphereGeometry(0.026, 8, 6), std("#ffffff", 0.6), 260), M = new T.Matrix4(), col = new T.Color(), n = 0; while (n < 260) { a = r() * 6.283; d = 0.3 + r() * 5; X = (x0 + x1) / 2 + Math.cos(a) * (w / 2 + d); Y = (y0 + y1) / 2 + Math.sin(a) * (hh / 2 + d); if (X > x0 - 0.25 && X < x1 + 0.25 && Y > y0 - 0.25 && Y < y1 + 0.25) continue; M.makeTranslation(X, -0.04 + r() * 0.05, -Y); fl.setMatrixAt(n, M); fl.setColorAt(n, col.set(["#ff5d73", "#ffd23f", "#ffffff", "#c77dff", "#ff9f45"][n % 5])); n++; } W.add(fl);
	};

	/* ---------- balls, lines, camera ---------- */
	P.ball = function (i, color) {
		if (!this.balls[i]) { var m = new T.Mesh(new T.SphereGeometry(G.R, 24, 18), std("#ffffff", 0.35)); m.castShadow = true; this.st.scene.add(m); this.balls[i] = m; var peg = new T.Mesh(new T.CylinderGeometry(0.006, 0.004, 0.05, 8), std("#f5a524")); peg.position.y = -0.045; peg.visible = false; m.add(peg); m.userData.peg = peg; } var b = this.balls[i]; if (color) b.material.color.set(color); return b;
	};
	P.place = function (i, x, y, z, color, peg) { var b = this.ball(i, color), h = this.h, g = this.meshZ ? this.meshZ(x, y) : z; b.visible = true; b.userData.at = [x, Math.max(z, g - (z < h.z(x, y) - 0.02 ? 0.2 : 0)), -y]; b.userData.air = z - h.z(x, y) > 0.05; b.userData.peg.visible = !!peg; };
	P.hideBall = function (i) { if (this.balls[i]) this.balls[i].visible = false; };
	/* lib path [x, y, z ...] -> points for a ribbon, lifted a little */
	P.pts = function (p, from, to, lift) { var o = [], step = Math.max(1, Math.ceil((to - from) / 600)); for (var i = from; i < to; i += step) o.push(p[i * 3], Math.max(p[i * 3 + 2], this.meshZ(p[i * 3], p[i * 3 + 1])) + (lift || 0.03), -p[i * 3 + 1]); return o; };
	P.setAim = function (r, mode, from, a) {
		if (!r && !mode) { this.aim.pts = this.roll.pts = null; this.target.visible = false; return; } var h = this.h;
		if (mode === 1) { var L = h.full ? (G.surfPutt ? 3 : Math.min(26, G.dist(from, h.cup) * 0.5)) : 0.8, p = [], sa = Math.sin(a * Math.PI / 180), ca = Math.cos(a * Math.PI / 180); for (var i = 0; i <= 24; i++) { var x = from[0] + sa * L * i / 24, y = from[1] + ca * L * i / 24; p.push(x, this.meshZ(x, y) + (h.full ? 0.05 : 0.02), -y); } this.aim.pts = p; this.roll.pts = null; this.target.visible = false; return; }
		var n = r.path.length / 3, land = n; if (r.carry) for (i = 1; i < n; i++) if (Math.abs(G.dist(from, [r.path[i * 3], r.path[i * 3 + 1]]) - r.carry) < 1.2) { land = i + 1; break; } this.aim.pts = this.pts(r.path, 0, land, h.full ? 0.04 : 0.02); this.roll.pts = land < n ? this.pts(r.path, land - 1, n, 0.05) : null; this.target.visible = true; this.target.position.set(r.end[0], this.meshZ(r.end[0], r.end[1]) + 0.03, -r.end[1]);
	};
	/* arrows that show which way the green slopes */
	P.slopes = function (on) {
		if (this.arrows) { this.st.scene.remove(this.arrows); this.arrows.geometry.dispose(); this.arrows.material.dispose(); this.arrows = null; } var h = this.h; if (!on || !h) return; var a = [], c = [], col = new T.Color(), full = h.full, S = full ? 1.5 : 0.24, b = full ? { x0: h.green.x - h.green.a, x1: h.green.x + h.green.a, y0: h.green.y - h.green.b, y1: h.green.y + h.green.b } : { x0: this.box.x0 + 0.5, x1: this.box.x1 - 0.5, y0: this.box.y0 + 0.5, y1: this.box.y1 - 0.5 };
		for (var x = b.x0 + S / 2; x < b.x1; x += S) for (var y = b.y0 + S / 2; y < b.y1; y += S) { if (full ? h.surf(x, y) !== "green" : !h.inside(x, y)) continue; var e = full ? 0.2 : 0.03, gx = (h.z(x + e, y) - h.z(x - e, y)) / 2 / e, gy = (h.z(x, y + e) - h.z(x, y - e)) / 2 / e, g = Math.sqrt(gx * gx + gy * gy); if (g < 0.004) continue; var L = S * Math.min(0.42, 0.12 + g * (full ? 7 : 1.6)), dx = -gx / g, dy = -gy / g, w = S * 0.09, z = this.meshZ(x, y) + (full ? 0.02 : 0.012), hx = x + dx * L, hy = y + dy * L, zz = this.meshZ(hx, hy) + (full ? 0.02 : 0.012); col.setHSL(Math.max(0, 0.55 - g * (full ? 11 : 2)), 0.9, 0.55); [[x - dx * L - dy * w * 0.4, y - dy * L + dx * w * 0.4, z], [x - dx * L + dy * w * 0.4, y - dy * L - dx * w * 0.4, z], [hx, hy, zz], [hx - dx * w * 3 - dy * w * 1.6, hy - dy * w * 3 + dx * w * 1.6, zz], [hx - dx * w * 3 + dy * w * 1.6, hy - dy * w * 3 - dx * w * 1.6, zz], [hx, hy, zz]].forEach(function (p) { a.push(p[0], p[2], -p[1]); c.push(col.r, col.g, col.b); }); }
		var geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(a, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(c, 3)); this.arrows = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false })); this.arrows.renderOrder = 4; this.st.scene.add(this.arrows);
	};
	/* the golfer beside the ball; hidden in mini-golf views from above */
	P.stand = function (pos, a, show, putt) { var m = this.man; m.root.visible = show; if (!show) return; var r = a * Math.PI / 180, d = putt ? 0.62 : 0.86, x = pos[0] - Math.cos(r) * d - Math.sin(r) * 0.02, y = pos[1] + Math.sin(r) * d; m.root.position.set(x, this.meshZ(x, y), -y); m.root.rotation.y = Math.PI / 2 - r; m.clubHead.scale.set(putt ? 1.1 : 1, 1, putt ? 0.6 : 1); };
	/* camera places. mode: auto | above | flag */
	P.camera = function (mode, pos, a, snap, o) {
		o = o || {}; var h = this.h, st = this.st, r = a * Math.PI / 180, sx = Math.sin(r), sy = Math.cos(r), z = this.meshZ(pos[0], pos[1]), far = G.dist(pos, h.cup), eye, look, fov = 48;
		if (mode === "above") { if (h.full) { var mx = (pos[0] + h.cup[0]) / 2, my = (pos[1] + h.cup[1]) / 2, H = Math.max(16, far * 1.25); eye = [mx - sx * H * 0.35, z + H, -(my - sy * H * 0.35)]; look = [mx, z, -my]; } else { var b = this.box, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, HH = Math.max(b.y1 - b.y0, (b.x1 - b.x0) * 1.3) * 1.12; eye = [cx, HH, -(cy - 1.6)]; look = [cx, 0, -cy]; } }
		else if (mode === "flag") { var dx = pos[0] - h.cup[0], dy = pos[1] - h.cup[1], l = Math.sqrt(dx * dx + dy * dy) || 1, D = h.full ? 9 : 1.5, u = h.full ? 3 : 0.9; eye = [h.cup[0] - dx / l * D, h.cupZ + u, -(h.cup[1] - dy / l * D)]; look = [h.cup[0] + dx / l * Math.min(l, D), h.cupZ + 0.3, -(h.cup[1] + dy / l * Math.min(l, D))]; }
		else if (!h.full) { eye = [pos[0] - sx * 1.55, z + 1.25, -(pos[1] - sy * 1.55)]; look = [pos[0] + sx * 1.5, z + 0.02, -(pos[1] + sy * 1.5)]; fov = 52; }
		else if (o.putt) { var bk = 2.1 + far * 0.16, up = 1.15 + far * 0.09; eye = [pos[0] - sx * bk + sy * 0.25, z + up, -(pos[1] - sy * bk - sx * 0.25)]; look = [pos[0] + sx * far * 0.55, z + 0.05, -(pos[1] + sy * far * 0.55)]; }
		else { eye = [pos[0] - sx * 6.4 + sy * 0.9, z + 2.7, -(pos[1] - sy * 6.4 - sx * 0.9)]; look = [pos[0] + sx * 30, z - 1.6, -(pos[1] + sy * 30)]; }
		if (mode !== "above") { var g = this.meshZ(eye[0], -eye[2]) + 0.35; if (eye[1] < g) eye[1] = g; } st.o.ease = 3.2; st.view(eye, look, fov, snap);
	};
	/* follow a flying ball: p = where it is, a = direction, u = part of the flight done, end = where it will stop */
	P.follow = function (mode, p, a, putt, end) {
		if (mode === "flag" || mode === "above") return this.camera(mode, [p[0], p[1]], a); var h = this.h, r = a * Math.PI / 180, sx = Math.sin(r), sy = Math.cos(r), st = this.st; if (putt || !h.full) { var d = h.full ? 2.6 : 1.7, e = [p[0] - sx * d, p[2] + (h.full ? 1.5 : 1.35), -(p[1] - sy * d)]; st.o.ease = h.full ? 1.6 : 2; st.view(e, [p[0] + sx * 0.5, p[2], -(p[1] + sy * 0.5)], 50); return; }
		var left = G.dist(p, end), k = left < 60 ? 1 : 0, back = k ? 15 : 26, up = k ? 6 : 9, gx = p[0] - sx * back, gy = p[1] - sy * back, g = this.meshZ(gx, gy) + 2; st.o.ease = 1.9; st.view([gx, Math.max(g, p[2] * 0.72 + up), -gy], [p[0] + sx * 8, p[2], -(p[1] + sy * 8)], 50);
	};
	P.tick = function (dt, now) {
		var vs = this.lift || 0; this.liftNow = (this.liftNow || 0) + (vs - (this.liftNow || 0)) * Math.min(1, dt * 5); if (Math.abs(vs - this.liftNow) < 0.5) this.liftNow = vs; /* the picture moves up so the panel does not cover the ball */ if (this.liftNow > 1) this.st.cam.setViewOffset(this.st.w, this.st.h, 0, this.liftNow, this.st.w, this.st.h); else if (this.st.cam.view && this.st.cam.view.enabled) this.st.cam.clearViewOffset();
		var h = this.h, st = this.st, cam = st.cam, self = this; if (!h) return; this.anim.forEach(function (f) { f(dt, now); }); this.skyDome.position.set(st.eye.x, 0, st.eye.z);
		this.balls.forEach(function (b) { if (!b || !b.visible || !b.userData.at) return; var p = b.userData.at, d = Math.sqrt((p[0] - st.eye.x) * (p[0] - st.eye.x) + (p[1] - st.eye.y) * (p[1] - st.eye.y) + (p[2] - st.eye.z) * (p[2] - st.eye.z)), s = Math.max(1, d / (h.full ? 4.2 : 2.6)); b.scale.setScalar(s); b.position.set(p[0], p[1] + G.R * s, p[2]); });
		cam.position.copy(st.eye); this.trail.draw(cam, 0.0016); this.aim.draw(cam, 0.0019); this.roll.draw(cam, 0.0019); if (this.target.visible) this.target.scale.setScalar(Math.max(h.full ? 0.12 : 0.045, this.target.position.distanceTo(st.eye) * 0.012));
		var f = this.flag, u = f.userData.f, q = u.geometry.attributes.position, p0 = f.userData.p0, w = h.windV || 1.5, fd = f.position.distanceTo(st.eye); if (h.full) f.scale.setScalar(Math.max(1, fd / 55)); f.rotation.y = h.full ? (h.windA - 90) * -Math.PI / 180 : 0.4; for (var i = 0; i < q.count; i++) { var x = p0[i * 3] + 0.31, d = x / 0.62; q.setZ(i, Math.sin(now * 0.006 * (0.6 + w * 0.12) - d * 5) * 0.07 * d); q.setY(i, p0[i * 3 + 1] - d * d * Math.max(0, 0.32 - w * 0.06)); } q.needsUpdate = true;
		var L = h.full ? 26 : 5.2, c = this.focus || [st.look.x, st.look.y, st.look.z], s = this.sun, sc = s.shadow.camera; if (sc.right !== L) { sc.left = sc.bottom = -L; sc.right = sc.top = L; sc.near = 1; sc.far = 160; sc.updateProjectionMatrix(); } s.target.position.set(c[0], c[1], c[2]); s.position.set(c[0] + this.sunDir.x * 70, c[1] + this.sunDir.y * 70, c[2] + this.sunDir.z * 70);
	};
	window.GF3D = { create: create, paint: paint, LOOK: LOOK };
})();

/* MES Golf (mes.fm/golf): the game. lib.js = physics, courses, rules; view3d.js = drawing; net.js = online + Hive; school.js = Learn golf. */
(function () {
	"use strict";
	if (typeof document === "undefined" || !document.getElementById("gf") || !window.MESSport) return;
	var G = window.MESGolf, N = window.GFNet, H = G.hive, HA = N.hive, clamp = G.clamp;
	var K = window.MESSport.kit("gf", "mes-golf:v1", { kind: "F", who: "solo", course: "p", holes: 3, wind: 1, lv: "easy", np: 2, help: 2, easy: 1, lock: true, cam: "auto", sky: "day", unit: "m", name: "", names: ["", "", "", ""], spd: "2", okind: "F", ocourse: "p", oholes: 3, owind: 1, ohelp: 1, oeasy: 1, opub: true, map: true, stats: {}, cur: null }), S = K.S, $ = K.$, esc = K.esc, snd = K.sound;
	var COL = ["#ffffff", "#ff8f3c", "#4cc3ff", "#e86bff"], M = null, v3 = null, on = { id: null }, onTimer = 0, lobTimer = 0, chal = "", pl = { c: 0, a: 0, p: 100, s: 0 }, sw = null, dirty = true, prev = null, msgT = 0, lastPlan = 0;
	/* M = the running game: {mode solo|cpu|local|net|ghost|game, o, code, P: players, hole, turn, ph: aim|swing|fly|wait|card|over, A: the running animation}
	   a player: {name, kind me|cpu|feed, st (G.start), feed: shots still to be shown} */
	function yd() { return S.unit === "y"; }
	function dist(m, fine) { if (yd()) { var y = m * 1.09361; return y < 10 || fine ? (m * 3.28084).toFixed(m < 3 ? 1 : 0) + " ft" : Math.round(y) + " yd"; } return m < 10 || fine ? m.toFixed(1) + " m" : Math.round(m) + " m"; }
	/* how fast a shot is shown (1 = real time). Only the picture and the pauses are faster: the shot itself is worked out before it is shown, so a saved round stays the same.
	   clk keeps the moving things of mini-golf in step with a ball that is shown faster */
	var clk = 0; function V() { return S.spd === "1" ? 1 : S.spd === "4" ? 4 : 2; } function extra(now) { var A = M && M.A; return A && now > A.t1 ? A.x + (now - A.t1) * (A.v - 1) : A ? A.x : 0; }
	function mt() { var n = performance.now(); return Math.floor((n + clk + extra(n)) / 10) % 1200; }
	function pace(slow, two, four) { return !v3 ? 0 : V() === 1 ? slow : V() === 2 ? two : four; }
	function speed(v) { var A = M && M.A, n = performance.now(); if (A) { A.x = extra(n); var t = Math.max(0, n - A.t1) * A.v + A.t; if (n > A.t1) { A.t = t; A.t1 = n; } } S.spd = v; if (A) A.v = V(); K.save(); $("spd").textContent = "⏩ " + V() + "×"; $("spd").setAttribute("aria-label", "Ball speed: " + (V() === 1 ? "real time" : V() + " times as fast") + ". Press to change."); }
	function say(t, small, ms) { var m = $("msg"); m.innerHTML = esc(t) + (small ? "<small>" + esc(small) + "</small>" : ""); m.classList.add("is-on"); clearTimeout(msgT); msgT = setTimeout(function () { m.classList.remove("is-on"); }, ms || 2400); }

	/* ---------- starting a game ---------- */
	function opts() { var k = S.kind === "M" ? "M" : "F", n = +S.holes; if (k === "M" && n === 18) n = 9; return { k: k, c: k === "M" ? "m" : n === 18 ? "a" : S.course, n: n, w: k === "M" ? 0 : +S.wind, h: +S.help, z: +S.easy, s: Math.floor(Math.random() * 46656) }; }
	function player(name, kind, o, x) { var p = { name: name, kind: kind, st: G.start(o), feed: [] }; for (var k in x || {}) p[k] = x[k]; return p; }
	function newMatch(q) {
		q = q || {}; stopAnim(); K.hideBanner(); $("pop").hidden = true; sw = null; var mode = q.mode || (/^(near|drive|putt)$/.test(S.kind) ? "game" : S.who), o = q.o || opts();
		if (mode === "game") return newGame(S.kind);
		M = { mode: mode, o: o, P: [], hole: 0, turn: 0, ph: "wait", A: null, locked: mode === "net" || mode === "ghost" || (S.lock && !q.resume), ghost: q.ghost || null, me: 0 };
		if (mode === "local") for (var i = 0; i < S.np; i++) M.P.push(player(S.names[i] || "Player " + (i + 1), "me", o)); else if (mode === "cpu") M.P = [player("You", "me", o), player("Computer", "cpu", o)];
		else if (mode === "ghost") { M.P = [player("You", "me", o), player("@" + q.ghost.acct, "feed", o, { feed: G.dec(q.ghost.r) })]; } else if (mode === "net") { M.me = on.seat; q.g.players.forEach(function (p, i) { M.P.push(player(i === on.seat ? "You" : p.name, i === on.seat ? "me" : "feed", o)); }); } else M.P = [player("You", "me", o)];
		if (q.shots) { M.P[M.me].st = G.run(o, q.shots).st; M.hole = Math.min(M.P[M.me].st.i, M.P[M.me].st.holes.length - 1); }
		if (mode === "net" && q.g.status === "wait") { M.ph = "wait"; showHole(true); waiting(q.g); render(); return; }
		if (mode === "net") q.g.players.forEach(function (p, i) { if (i !== on.seat) feed(M.P[i], p.r); });
		if (M.P[M.me].st.done) { finish(); return; } showHole(true); if (!q.shots && !q.quiet) intro(); else nextTurn();
	}
	function hole() { return M.mode === "game" ? M.L[Math.min(M.k, M.L.length - 1)].h : G.hole(M.P[0].st.holes[M.hole][0], M.P[0].st.holes[M.hole][1], M.o.s, M.o.w); }
	function P0() { return M.P[M.turn]; }
	function ball(p) { return M.mode === "game" ? M.at : p.st.ball; }
	function help() { return M && M.locked ? M.o.h : +S.help; }
	function easy() { return M && M.locked ? M.o.z : +S.easy; }
	function showHole(snap) {
		if (!M) return; var h = hole(); prev = null; dirty = true; if (v3) { v3.setHole(h); v3.focus = null; v3.aim.pts = v3.roll.pts = v3.trail.pts = null; for (var i = 0; i < 4; i++) v3.hideBall(i); v3.man.root.visible = false; v3.camera(S.cam === "auto" ? "auto" : S.cam, h.tee, G.bearing(h.cup[0] - h.tee[0], h.cup[1] - h.tee[1]), snap); placeBalls(); } mapBase = null; drawMap();
	}
	function intro() {
		var h = hole(), b = [{ t: "Play", fn: function () { K.hideBanner(); nextTurn(); } }]; M.ph = "card"; M.P.forEach(function (p) { p.shown = false; });
		K.banner('<span class="sp-bigt">Hole ' + (M.hole + 1) + ": " + esc(h.name) + "</span><br>Par " + h.par + (h.full ? ", " + dist(h.length) : "") + (h.windV ? ", wind " + h.windV.toFixed(0) + " m/s" : "") + "<small>" + esc(h.tip) + "</small>" + (M.hole === 0 && help() === 2 ? "<small>Par " + h.par + " means: a very good player needs " + h.par + " strokes.</small>" : ""), b); render();
	}

	/* ---------- whose turn ---------- */
	function pending() { return M.P.map(function (p, i) { return i; }).filter(function (i) { var p = M.P[i]; return p.kind !== "feed" && !p.st.done && p.st.i === M.hole; }); }
	function nextTurn() {
		if (!M || M.ph === "over") return; if (M.mode === "game") return gameTurn(); var l = pending(), h = hole(); if (!l.length) return holeEnd();
		/* on the tee the best score of the last hole starts, afterwards whoever is furthest from the hole */
		var tee = l.filter(function (i) { return M.P[i].st.n === 0; }); if (tee.length) l = tee.sort(function (a, b) { var x = M.P[a].st.cards, y = M.P[b].st.cards; return (x.length ? x[x.length - 1].n : a) - (y.length ? y[y.length - 1].n : b) || a - b; }); else l.sort(function (a, b) { return G.dist(M.P[b].st.ball, h.cup) - G.dist(M.P[a].st.ball, h.cup); });
		var sw1 = M.turn !== l[0]; M.turn = l[0]; var p = P0(); M.ph = "aim"; if (p.kind === "me") { plan(false); if (M.mode === "local" && (sw1 || p.st.n === 0)) say(p.name + ", your turn"); } else { pl.a = G.bearing(h.cup[0] - p.st.ball[0], h.cup[1] - p.st.ball[1]); M.think = setTimeout(cpuShot, v3 ? pace(1100, 550, 250) : 10); } placeBalls(); look(false); render(); drawMap();
	}
	function first() { return M.mode === "game" ? M.k === 0 || M.L[M.k].tee : P0().st.n === 0; }
	/* club, aim and power for the ball as it lies. full = the caddie's best advice, otherwise only what the distance says */
	function plan(ask) {
		var h = hole(), b = ball(P0()), a, d = G.dist(b, h.cup), s = h.surf(b[0], b[1]); pl.s = 0;
		if (!h.full) { if (ask) { a = G.advice(h, b); pl.c = 15; pl.a = a.a; pl.p = a.p / 10; } else { pl.c = 15; pl.a = G.bearing(h.cup[0] - b[0], h.cup[1] - b[1]); pl.p = clamp((d + 0.4) / 25 * 100, 2, 100); } }
		else if (help() === 2 || ask) { a = G.advice(h, b, first()); pl.c = a.c; pl.a = a.a; pl.p = a.p / 10; }
		else { var RC = G.reach(), i, k = 1; pl.a = G.bearing(h.cup[0] - b[0], h.cup[1] - b[1]); if (s === "green" || s === "fringe") { pl.c = d < 3 ? 12 : d < 9.5 ? 13 : 14; pl.p = clamp((d + 0.3) / RC[pl.c].total * 100, 2, 100); } else { for (i = first() ? 0 : 1, pl.c = i; i < 12; i++) { k = RC[i].total * G.lie(s, i).v; if (k >= d) pl.c = i; } if (RC[pl.c].total * G.lie(s, pl.c).v < d) { var L = G.lineDist(h.line, b[0], b[1]), q = G.pointAt(h.line, L.at + RC[pl.c].total * 0.95); pl.a = G.bearing(q[0] - b[0], q[1] - b[1]); } pl.p = clamp(d / (RC[pl.c].total * G.lie(s, pl.c).v) * 100, 5, 100); } }
		G.surfPutt = G.isPutter(pl.c) && h.full; dirty = true;
	}
	function shot(p, e) { return G.shot(pl.c, pl.a, (p === undefined ? pl.p : p) * 10, e || 0, pl.s, hole().full ? 0 : mt()); }
	function reachNow(i) { var h = hole(), b = ball(P0()); return G.reach()[i].total * G.lie(h.surf(b[0], b[1]), i).v; }
	function look(snap) { if (!v3 || !M) return; var p = P0(), b = ball(p); v3.st.resetView(true); v3.camera(S.cam, b, pl.a, snap, { putt: G.isPutter(pl.c) }); v3.stand(b, pl.a, hole().full && S.cam === "auto" && M.ph !== "fly", G.isPutter(pl.c)); v3.swing(0, G.isPutter(pl.c)); }
	function placeBalls() {
		if (!v3 || !M) return; var h = hole(); if (M.mode === "game") { v3.place(0, M.at[0], M.at[1], h.z(M.at[0], M.at[1]), COL[0], h.surf(M.at[0], M.at[1]) === "tee"); return; }
		M.P.forEach(function (p, i) { if (M.A && M.A.i === i) return; if (p.fly) return; var here = p.st.i === M.hole && !p.st.done; if (here) { var b = p.st.ball; v3.place(i, b[0], b[1], h.z(b[0], b[1]), COL[i], p.st.n === 0 && h.full && i === M.turn); if (p.st.n === 0 && i !== M.turn) v3.hideBall(i); } else v3.hideBall(i); });
	}

	/* ---------- swinging ---------- */
	function canPlay() { return M && M.ph === "aim" && P0() && P0().kind === "me"; }
	function hit(p, e) { if (!canPlay() && !(M && M.ph === "swing")) return; sw = null; $("meter").hidden = true; var sh = shot(clamp(p, 0.5, 100), easy() ? 0 : e); doShot(M.turn, sh); }
	function press() {
		if (M && M.ph === "fly") return; if (!canPlay() && !(M && M.ph === "swing")) return;
		if (easy()) { hit(pl.p, 0); return; } var now = performance.now();
		if (!sw) { sw = { k: 1, t: now }; M.ph = "swing"; $("meter").hidden = false; render(); } else if (sw.k === 1) { sw.p = Math.max(2, power1(now)); sw.k = 2; sw.t = now; snd.tone(0.05, "sine", 700, 700, 0.05); } else if (sw.k === 2) hit(sw.p, needle(now));
	}
	function power1(now) { var u = (now - sw.t) / 1300; return u < 1 ? u * 100 : u < 2 ? (2 - u) * 100 : -1; }
	function needle(now) { var u = (now - sw.t) / 850; return clamp(100 - u * 200, -100, 100); }
	function cancelSwing() { sw = null; if (M && M.ph === "swing") M.ph = "aim"; $("meter").hidden = true; dirty = true; render(); }
	function meter(now) {
		var m = $("meter"), i = m.querySelectorAll("i"); if (!sw) return; m.classList.toggle("is-2", sw.k === 2 || (sw.k === 3 && !easy())); var p = sw.k === 1 ? power1(now) : sw.p || 0; if (sw.k === 1 && p < 0) return cancelSwing(); i[1].style.left = pl.p + "%"; i[1].hidden = sw.k === 3; i[2].style.width = p + "%"; var e = sw.k === 2 ? needle(now) : sw.k === 3 ? 100 * Math.sin((now - sw.t) / 260) : 0; i[3].style.left = 50 + e / 2 + "%"; $("mtxt").textContent = sw.k === 1 ? "Press again at the white mark" : sw.k === 2 ? "Now press in the middle" : easy() ? "Power " + Math.round(p) + " %: let go to hit" : "Power " + Math.round(p) + " %: let go when the needle is in the middle"; if (sw.k === 2 && now - sw.t > 900) hit(sw.p, -100);
		if (v3 && hole().full) v3.swing(-clamp(p / 100 + 0.25, 0, 1), G.isPutter(pl.c));
	}
	function cpuShot() { if (!M || M.ph !== "aim" || P0().kind !== "cpu") return; var p = P0(), h = hole(), t = h.full ? 0 : (mt() + 60) % 1200, sh = G.cpu(p.st, S.lv, t); if (!h.full) { var w = ((t - mt()) + 1200) % 1200; if (w < 600) { setTimeout(function () { if (M && M.ph === "aim" && P0() === p) doShot(M.turn, sh, true); }, w * 10); return; } } pl.a = sh.a / 100; pl.c = sh.c; look(false); setTimeout(function () { if (M && M.ph === "aim" && P0() === p) doShot(M.turn, sh); }, v3 ? pace(900, 500, 250) : 10); }
	function doShot(i, sh, now) {
		var h = hole(), p = M.P[i], from = ball(p).slice(), lie = h.surf(from[0], from[1]), r; if (M.mode === "game") { r = G.sim(h, from, sh); r.from = from; r.sh = sh; } else { r = G.play(p.st, sh); if (!r) { M.ph = "aim"; K.toast(G.CLUBS[sh.c].k === "D" ? "The driver is only for the tee: take another club." : "That shot isn't possible."); render(); return; } save(); if (M.mode === "net") netSend(); }
		M.ph = "fly"; r.lie = lie; M.A = { i: i, r: r, t1: performance.now() + (h.full && v3 ? 420 / Math.min(2, V()) : 0), t: 0, x: 0, v: V(), seen: 0, putt: G.isPutter(sh.c), a: sh.a / 100 }; if (v3) { v3.setAim(null, 0); v3.slopes(false); v3.trail.pts = null; v3.trail.mesh.material.color.set(COL[i]); } render(); if (!v3 || !v3.st.on) setTimeout(function () { if (M && M.A && M.A.r === r && (!v3 || !v3.st.on)) endShot(); }, v3 ? 600 : 0);
	}
	function stopAnim() { if (M) { clearTimeout(M.think); M.A = null; } }

	/* ---------- one picture ---------- */
	function frame(dt) {
		if (!M || !v3) return; var now = performance.now(), h = hole(); if (h !== v3.h) showHole(true); v3.mt = mt(); heldAim(dt); if (sw) meter(now); if (canPlay() || (M.ph === "swing" && sw && sw.k === 3)) preview(now);
		if (M.A) anim(now, dt); feeds(now); hudInfo();
	}
	var held = {};
	function heldAim(dt) { if (!canPlay()) return; var d = (held.r ? 1 : 0) - (held.l ? 1 : 0), u = (held.u ? 1 : 0) - (held.d ? 1 : 0); if (d) aimBy(d * dt * (held.s ? 4 : G.isPutter(pl.c) ? 14 : 26)); if (u) setPower(pl.p + u * dt * (held.s ? 8 : 34)); }
	function aimBy(d) { pl.a = ((pl.a + d) % 360 + 360) % 360; dirty = true; look(false); hudInfo(); }
	function setPower(p) { pl.p = clamp(p, 1, 100); $("power").value = pl.p; dirty = true; hudInfo(); }
	function preview(now) {
		if (!dirty || now - lastPlan < 40) return; dirty = false; lastPlan = now; var h = hole(), b = ball(P0()), m = help(), p = sw && sw.k === 3 ? sw.p : pl.p; if (!m || (sw && sw.k === 3 && p < 2)) { v3.setAim(null, 0); v3.slopes(false); prev = null; } else { prev = m === 2 ? G.sim(h, b, shot(p), { noMove: true }) : null; v3.setAim(prev, m, b, pl.a); if (m === 2 && (h.full ? h.surf(b[0], b[1]) === "green" || h.surf(b[0], b[1]) === "fringe" : h.hills.length || h.ramps.length || h.cone)) { if (!v3.arrows) v3.slopes(true); } else v3.slopes(false); } drawMap();
	}
	function anim(now) {
		var A = M.A, r = A.r, h = hole(), t = ((now - A.t1) * (now > A.t1 ? A.v : Math.min(2, A.v)) + A.t) / 1000, n = r.path.length / 3, p = r.path; if (h.full && v3.man.root.visible) { var u = t < 0 ? (t + 0.42) / 0.42 : 0; v3.swing(t < -0.1 ? -Math.sin(u * 2.1) : clamp(t * 4 + 0.4, 0, 1), A.putt); }
		if (t < 0) { v3.place(A.i, p[0], p[1], p[2], COL[A.i], r.lie === "tee"); return; } if (!A.hit) { A.hit = true; A.putt ? snd.tone(0.05, "triangle", 900, 700, 0.12) : (snd.noise(0.05, "highpass", 2500, 1800, 0.7, 0.35), snd.tone(0.07, "square", 420, 200, 0.08)); }
		var f = t * 60, i = Math.min(n - 1, Math.floor(f)), k = clamp(f - i, 0, 1), j = Math.min(n - 1, i + 1), x = p[i * 3] + (p[j * 3] - p[i * 3]) * k, y = p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * k, z = p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * k; A.now = G.dist(r.from, [x, y]); v3.place(A.i, x, y, z, COL[A.i]); if (i > 1) v3.trail.pts = v3.pts(p, 0, i + 1, h.full ? 0.02 : 0.012);
		while (A.seen < r.ev.length && r.ev[A.seen][0] <= t) { var e = r.ev[A.seen++]; if (t - e[0] < 0.4) evSound(e); } v3.focus = [x, z, -y]; if (t > 0.35 || !h.full) { v3.follow(S.cam, [x, y, z], A.a, A.putt || !r.carry, r.end); v3.st.o.ease *= A.v; if (v3.man.root.visible && t > 1.2) v3.man.root.visible = false; } if (!M.mapT || now - M.mapT > 80) { M.mapT = now; drawMap([x, y]); }
		if (f >= n - 1 + (r.res === "in" ? 12 : 26) * (A.v > 2 ? 2 : 1)) endShot();
	}
	function evSound(e) { var v = e[2]; if (e[1] === "cup") { snd.tone(0.09, "sine", 330, 260, 0.3); snd.tone(0.12, "sine", 250, 190, 0.25, 0.08); } else if (e[1] === "splash") snd.noise(0.7, "bandpass", 900, 300, 0.7, 0.4 * v); else if (e[1] === "tree") snd.noise(0.35, "bandpass", 2600, 1400, 0.6, 0.3); else if (e[1] === "wall") snd.tone(0.06, "triangle", 520, 300, 0.22 * v + 0.03); else if (e[1] === "sand") snd.noise(0.25, "lowpass", 900, 300, 0.6, 0.3); else if (e[1] === "lip") snd.tone(0.05, "sine", 900, 820, 0.12); else if (e[1] === "pipe") snd.tone(0.4, "sine", 300, 700, 0.12); else snd.tone(0.07, "sine", 150, 80, 0.24 * v); }
	var LIE = { fairway: "On the fairway", rough: "In the rough", deep: "In the deep rough", sand: "In the bunker", green: "On the green", fringe: "Just beside the green", tee: "Still on the tee" };
	function endShot() {
		if (!M || !M.A) return; var A = M.A, r = A.r, p = M.P[A.i], h = hole(); clk += extra(performance.now()); M.A = null; if (v3) v3.focus = null; if (M.mode === "game") return gameShot(r);
		if (p.kind === "me") track(r, h); var who = M.P.length > 1 ? p.name + ": " : "";
		if (r.over) { var t = G.term(r.card.n, h.par, r.card.up); if (r.holed && v3) v3.hideBall(A.i); say((M.P.length > 1 ? p.name + ": " : "") + t.n, r.card.up ? t.d : r.card.n + (r.card.n === 1 ? " stroke" : " strokes") + ", par " + h.par, 2600); if (r.holed && r.card.n <= h.par) snd.cheer(r.card.n < h.par ? 1 : 0.5); M.ph = "wait"; render(); setTimeout(function () { if (M && M.ph === "wait") { M.ph = "aim"; nextTurn(); } }, pace(1900, 1100, 700)); return; }
		var left = G.dist(p.st.ball, h.cup); if (r.res === "water") say(who + "In the water", "1 penalty stroke. " + (h.full ? "You continue at the edge." : "Again from the same place.")); else if (r.res === "ob") say(who + "Out of bounds", "1 penalty stroke, and again from the same place."); else say(who + (h.full ? LIE[r.surf] || "" : left < 0.6 ? "Very close" : dist(left) + " left"), (h.full ? (r.lie === "tee" && h.par > 3 ? "Drive: " + dist(G.dist(r.from, r.end)) + ". " : "") + dist(left) + " to the hole" : ""), 1900); M.ph = "wait"; placeBalls(); setTimeout(function () { if (M && M.ph === "wait") nextTurn(); }, pace(900, 350, 150)); render();
	}
	/* ---------- the others in an online game: their shots are shown when they play the same hole ---------- */
	function feed(p, code) { var l = G.dec(code); if (!l) return; var have = p.st.shots.length + p.feed.length; if (l.length > have) p.feed = p.feed.concat(l.slice(have)); }
	function feeds(now) {
		M.P.forEach(function (p, i) {
			if (p.kind !== "feed") return; if (p.fly) { var r = p.fly.r, n = r.path.length / 3, k = Math.min(n - 1, Math.floor((now - p.fly.t0) * 0.06 * V())); v3.place(i, r.path[k * 3], r.path[k * 3 + 1], r.path[k * 3 + 2], COL[i]); if (k >= n - 1) { p.fly = null; if (r.over && r.hole === M.hole) say(p.name + ": " + G.term(r.card.n, r.card.par, r.card.up).n, r.card.n + " strokes", 1800); placeBalls(); render(); } return; }
			if (!p.feed.length || p.st.i > M.hole) return; if (M.mode === "ghost" && p.st.i === M.hole && p.st.n > M.P[0].st.n - (M.P[0].st.i > M.hole ? -99 : 0)) return; if (M.mode === "ghost" && p.st.i === M.hole && p.st.n >= M.P[0].st.n && M.P[0].st.i === M.hole && !M.A) return;
			var same = p.st.i === M.hole && M.ph !== "card" && M.ph !== "over", q = G.play(p.st, p.feed.shift()); if (q && same) p.fly = { r: q, t0: now }; else placeBalls(); render();
		});
	}

	/* ---------- end of a hole, end of the round ---------- */
	function num(c) { return c ? '<span class="gf-n ' + G.term(c.n, c.par, c.up).k + '">' + c.n + "</span>" : ""; }
	function card() {
		var H0 = M.P[0].st.holes, h = '<div class="gf-sc"><table><tr><th>Hole</th>', i; for (i = 0; i < H0.length; i++) h += "<th>" + (i + 1) + "</th>"; h += "<th>Total</th><th>±</th></tr><tr><th>Par</th>"; var tp = 0; H0.forEach(function (q) { var p = G.COURSES[q[0]].holes[q[1]].par; tp += p; h += "<td>" + p + "</td>"; }); h += "<td>" + tp + "</td><td></td></tr>";
		M.P.forEach(function (p) { var t = G.total(p.st.cards); h += "<tr><th>" + esc(p.name) + "</th>"; for (i = 0; i < H0.length; i++) h += "<td>" + num(p.st.cards[i]) + "</td>"; h += "<td><b>" + (t.n || "") + "</b></td><td>" + (p.st.cards.length ? G.toPar(t.to) : "") + "</td></tr>"; }); return h + "</table></div><small>Circle = better than par, square = worse.</small>";
	}
	function holeEnd() {
		var p = M.P[M.me], last = M.hole >= p.st.holes.length - 1, c = p.st.cards[M.hole], h = hole(); M.ph = "card"; if (last) return finish();
		var t = G.term(c.n, h.par, c.up), one = M.P.filter(function (q) { return q.kind !== "feed"; }).length === 1; K.banner('<span class="sp-bigt">' + (one ? esc(t.n) : "Hole " + (M.hole + 1) + " is done") + "</span>" + (one ? "<small>" + esc(t.d) + "</small>" : "") + card(), [{ t: "Next hole", fn: function () { M.hole++; showHole(true); if (V() === 1) return intro(); K.hideBanner(); var q = hole(); nextTurn(); say("Hole " + (M.hole + 1) + ": " + q.name, "Par " + q.par + (q.full ? ", " + dist(q.length) : "") + ". " + q.tip, 3600); } }]); render();
	}
	function finish() {
		M.ph = "over"; S.cur = null; K.save(); if (M.mode === "net") { netDone(); return; } var p = M.P[M.me], t = G.total(p.st.cards), rec = false, title, l = M.P.map(function (q, i) { return { i: i, n: G.total(q.st.cards).n }; }), best = Math.min.apply(null, l.map(function (q) { return q.n; })), w = l.filter(function (q) { return q.n === best; });
		while (M.mode === "ghost" && M.P[1].feed.length) G.play(M.P[1].st, M.P[1].feed.shift()); if (M.mode === "ghost") { l[1].n = M.ghost.n; best = Math.min(l[0].n, l[1].n); w = l.filter(function (q) { return q.n === best; }); }
		if (M.mode !== "local") rec = record(t); if (M.mode === "solo") title = G.toPar(t.to) === "E" ? "Even par!" : t.to < 0 ? -t.to + " under par!" : t.to + " over par"; else title = w.length > 1 ? "A draw!" : (M.P[w[0].i].name === "You" ? "You win!" : M.P[w[0].i].name + " wins!"); if (M.mode === "cpu") { var st = S.stats.cpu || (S.stats.cpu = {}), a = st[S.lv] || (st[S.lv] = [0, 0, 0]); a[w.length > 1 ? 2 : w[0].i ? 1 : 0]++; K.save(); } snd.cheer(1); var gh = M.ghost;
		K.banner('<span class="sp-bigt">' + esc(title) + "</span><br>" + t.n + " strokes, par " + t.par + (rec ? "<br><b>Your best round!</b>" : "") + card(), [{ t: "Play again ↺", fn: function () { newMatch(gh ? { mode: "ghost", o: M.o, ghost: gh } : {}); } }].concat(M.mode === "local" ? [] : [hiveBtn(), share(t)])); render();
	}
	function record(t) { var b = G.board(M.o), s = S.stats[b] || (S.stats[b] = { n: 0, best: 999, last: [] }), rec = s.n > 0 && t.to < s.best; s.n++; if (t.to < s.best) s.best = t.to; s.last = s.last.concat(t.to).slice(-20); K.save(); return rec; }
	function track(r, h) { var a = S.stats.all || (S.stats.all = { terms: {}, holes: 0, putts: 0, shots: 0, drive: 0 }); a.shots++; if (h.full && r.lie === "tee" && h.par > 3 && r.res === "ok") a.drive = Math.max(a.drive, Math.round(G.dist(r.from, r.end))); if (r.over) { if (h.full) { a.holes++; a.putts += r.card.putts; } var k = G.term(r.card.n, h.par, r.card.up).k; a.terms[k] = (a.terms[k] || 0) + 1; } K.save(); }
	function share(t, x) { return { t: window.MESScoreShare ? window.MESScoreShare.label() : "Copy my score", fn: function () { var nm = x ? x.name : G.BOARDS[G.board(M.o)], head = x ? x.title : G.toPar(t.to), text = x ? "⛳ " + x.name + ": " + x.title + " in MES Golf!" : "⛳ " + nm + " in " + t.n + " strokes (" + G.toPar(t.to) + ") in MES Golf!"; if (!window.MESScoreShare) return K.copy(text + " https://mes.fm/golf", "Copied."); window.MESScoreShare.open({ game: "golf", name: "MES Golf", accent: "#1b7a43", icon: "/golf/img/logo.png", tag: "golf", url: "https://mes.fm/golf", title: head, sub: nm, stats: x ? x.stats : [["Strokes", t.n], ["Par", t.par], ["Putts", t.putts]], text: text }); } }; }
	function save() { if (M.mode === "solo") { S.cur = { o: G.optCode(M.o), r: G.enc(M.P[0].st.shots), lk: !!M.locked }; K.save(); } }

	/* ---------- the three small games ---------- */
	var GAMES = { near: { n: "Closest to the flag", t: "Five shots on five par 3 holes. The distances to the hole are added up: less is better.", unit: "m", low: true }, drive: { n: "Longest drive", t: "Three drives. Only a ball that stops on the fairway counts.", unit: "m" }, putt: { n: "Putting", t: "Nine putts, from short to long. How many drop with the first try?", unit: "putts" } };
	function newGame(k) {
		var s = Math.floor(Math.random() * 46656), r = G.rng(s), w = +S.wind, L = []; r();
		if (k === "near") [["p", 1], ["l", 1], ["p", 4], ["l", 4], ["p", 7]].forEach(function (q) { var h = G.hole(q[0], q[1], s, w); L.push({ h: h, at: [0, 0], tee: true }); }); else if (k === "drive") for (var i = 0; i < 3; i++) L.push({ h: G.hole(S.course, S.course === "p" ? 0 : 8, s + i, w), at: [0, 0], tee: true });
		else [1.2, 1.8, 2.5, 3.2, 4, 5, 6.5, 8.5, 11].forEach(function (d, i) { var h = G.hole(i % 2 ? "l" : "p", [0, 3, 2, 5, 8, 0, 6, 7, 1][i], s, 0), a, b, n = 0; do { a = r() * 360; b = [h.cup[0] + G.sind(a) * d, h.cup[1] + G.cosd(a) * d]; } while (h.surf(b[0], b[1]) !== "green" && n++ < 60); L.push({ h: h, at: b }); });
		M = { mode: "game", g: k, o: { h: +S.help, z: +S.easy, w: w, k: "F" }, P: [{ name: "You", kind: "me" }], L: L, k: 0, turn: 0, me: 0, res: [], at: L[0].at.slice(), ph: "card", A: null, locked: S.lock }; showHole(true);
		K.banner('<span class="sp-bigt">' + GAMES[k].n + "</span><small>" + GAMES[k].t + "</small>", [{ t: "Start", fn: function () { K.hideBanner(); gameTurn(); } }]); render();
	}
	function gameTurn() { M.at = M.L[M.k].at.slice(); if (v3 && v3.h !== M.L[M.k].h) showHole(true); M.ph = "aim"; plan(false); if (M.g === "drive" && help() === 2) { pl.c = 0; pl.p = 100; } placeBalls(); look(true); render(); drawMap(); }
	function gameShot(r) {
		var h = hole(), d = G.dist(r.end, h.cup), v; if (M.g === "near") { v = r.res === "in" ? 0 : r.res === "ok" ? Math.min(50, d) : 50; say(r.res === "in" ? "Hole-in-one!" : r.res === "ok" ? dist(v, true) : "Lost: " + dist(50), r.res === "ok" && d > 50 ? "50 m is the most that counts" : "from the hole"); if (v < 2) snd.cheer(1); } else if (M.g === "drive") { v = r.res === "ok" && r.surf === "fairway" ? G.dist(r.from, r.end) : 0; say(v ? dist(v) : "Does not count", v ? "carry " + dist(r.carry) : "The ball is not on the fairway."); if (v > 240) snd.cheer(0.8); } else { v = r.res === "in" ? 1 : 0; say(v ? "In!" : "Missed", v ? "" : dist(d, true) + " from the hole"); }
		M.res.push(v); M.k++; M.ph = "wait"; render(); setTimeout(function () { if (!M || M.mode !== "game" || M.ph !== "wait") return; if (M.k < M.L.length) gameTurn(); else gameOver(); }, pace(1700, 1100, 700));
	}
	function gameScore() { var a = M.res; return M.g === "drive" ? Math.max.apply(null, a.concat(0)) : a.reduce(function (x, y) { return x + y; }, 0); }
	function gameText(k, v) { return k === "putt" ? v + " of 9" : dist(v, k === "near"); }
	function gameOver() { var g = GAMES[M.g], v = gameScore(), s = S.stats[M.g] || (S.stats[M.g] = { n: 0, best: null }), rec = s.best !== null && (g.low ? v < s.best : v > s.best), k = M.g; s.n++; if (s.best === null || rec) s.best = v; K.save(); M.ph = "over"; snd.cheer(0.7); K.banner('<span class="sp-bigt">' + gameText(k, v) + "</span><br>" + g.n + (rec ? "<br><b>A new record!</b>" : "<small>Your best: " + gameText(k, s.best) + "</small>"), [{ t: "Again ↺", fn: function () { newMatch(); } }, share(null, { name: g.n, title: gameText(k, v), stats: [["Tries", M.L.length], ["Best", gameText(k, s.best)]] })]); render(); }

	/* ---------- what stands on the picture ---------- */
	var infoKey = "", plKey = "";
	function windSvg(h) { var a = h.windA - pl.a; return '<svg width="22" height="22" viewBox="-12 -12 24 24" aria-hidden="true"><g transform="rotate(' + a.toFixed(0) + ')"><path d="M0 10V-8M-5 -3L0 -9L5 -3" stroke="#7fd4ff" stroke-width="3" fill="none"/></g></svg>'; }
	function hudInfo() {
		if (!M || !P0()) return; var h = hole(), p = P0(), g = M.mode === "game", b = ball(p), d = G.dist(b, h.cup), up = h.full ? h.cupZ - h.z(b[0], b[1]) : 0, s = h.surf(b[0], b[1]);
		var t = "<b>" + (g ? GAMES[M.g].n + " " + Math.min(M.k + 1, M.L.length) + "/" + M.L.length : "Hole " + (M.hole + 1) + " · Par " + h.par) + '</b><span class="gf-big">' + (M.A ? dist(M.A.now || 0) : g && M.g === "drive" ? gameText("drive", gameScore()) : dist(d)) + "</span><span>" + (M.A ? (M.A.putt || !h.full ? "rolled so far" : "flown so far") : g ? (M.g === "drive" ? "longest so far" : M.g === "near" ? "so far " + gameText("near", gameScore()) : "in: " + gameScore()) : "to the hole · stroke " + (p.st.n + 1)) + "</span>" + (h.full && !M.A && Math.abs(up) > 0.7 ? "<span>" + (up > 0 ? "▲ " : "▼ ") + dist(Math.abs(up), true) + (up > 0 ? " uphill" : " downhill") + "</span>" : "") + (h.full && !g && !M.A ? "<span>" + ({ tee: "On the tee", fairway: "Fairway", rough: "Rough", deep: "Deep rough", sand: "Bunker", green: "Green", fringe: "Fringe" }[s] || "") + "</span>" : "") + (h.windV ? "<span>" + windSvg(h) + h.windV.toFixed(1) + " m/s</span>" : ""); if (t !== infoKey) { infoKey = t; $("info").innerHTML = t; }
		var c = G.CLUBS[pl.c], r = c.kind === "putter" ? c.roll : reachNow(pl.c), full = r * pl.p / 100, cl = c.n.replace(", short", "").replace(", long", "") + "<small>" + (c.kind === "putter" ? "rolls up to " + dist(r) : "full: about " + dist(r)) + "</small>", pw = "Power " + Math.round(pl.p) + "%<br>≈ " + dist(full); if (cl + pw !== plKey) { plKey = cl + pw; $("club").innerHTML = cl; $("pwl").innerHTML = pw; if (document.activeElement !== $("power")) $("power").value = pl.p; $("shape").value = String(pl.s); }
	}
	function render() {
		if (!M) return; var g = M.mode === "game", me = canPlay() || M.ph === "swing", h = hole(), net = M.mode === "net"; $("ctl").hidden = !(me || (M.ph === "fly" && P0().kind === "me")); $("ctl").style.opacity = me ? 1 : 0; $("ctl").style.pointerEvents = me ? "" : "none"; $("go").hidden = !me; $("go").textContent = sw ? (sw.k === 1 ? "Power!" : "Hit!") : easy() ? "Hit" : "Swing"; $("skip").hidden = M.ph !== "fly"; $("camreset").hidden = !(v3 && v3.st.moved()); $("shw").hidden = !h.full || G.isPutter(pl.c); $("c0").hidden = $("c1").hidden = !h.full; $("cad").hidden = help() !== 2;
		$("pl").innerHTML = g || M.P.length < 2 ? "" : M.P.map(function (p, i) { var t = G.total(p.st.cards); return '<span class="' + (i === M.turn && M.ph !== "over" && p.kind !== "feed" ? "is-on" : "") + '"><i style="background:' + COL[i] + '"></i>' + esc(p.name) + " " + (p.st.cards.length ? G.toPar(t.to) : "") + (p.kind === "feed" ? " <small>" + (p.gone ? "left" : p.st.done ? "done" : "hole " + (p.st.i + 1)) + "</small>" : "") + "</span>"; }).join("");
		$("setup").hidden = net || M.mode === "ghost" || !!chal; $("lockw").hidden = false; ["help", "easy"].forEach(function (k) { var e = $(k); e.disabled = M.locked && M.ph !== "over" && started(); e.title = e.disabled ? "Locked until this game is over" : ""; if (e.disabled) e.value = String(k === "help" ? M.o.h : M.o.z); else e.value = String(S[k]); }); $("lock").disabled = M.locked && M.ph !== "over" && started();
		var k = S.kind, R = k === "F" || k === "M"; each(".gf-r", !R); each(".gf-f", k !== "F" && k !== "drive" || (k === "F" && +S.holes === 18)); each(".gf-w", k === "M" || k === "putt"); each(".gf-c", !R || S.who !== "cpu"); each(".gf-l", !R || S.who !== "local"); $("holes").options[2].hidden = $("holes").options[2].disabled = k === "M"; if (k === "M" && +S.holes === 18) { S.holes = 9; $("holes").value = "9"; }
		$("obar").hidden = !net && M.mode !== "ghost" && !chal; $("obar").innerHTML = net ? "<span>Online: " + esc(on.g.players.map(function (x) { return x.name; }).join(", ")) + (M.o ? " · 🔒 " + ["no aiming help", "short line", "whole path"][M.o.h] : "") + '</span><span class="sp-vbtns">' + (on.g.status === "wait" ? '<button type="button" class="sp-vb" data-o="copy">🔗 Copy the link</button>' : "") + '<button type="button" class="sp-vb" data-o="leave">Leave</button></span>' : "<span>" + (M.mode === "ghost" ? "Against the round of @" + esc(M.ghost.acct) + " (" + M.ghost.n + " strokes)" : "Challenge for @" + esc(chal)) + '</span><button type="button" class="sp-vb" data-o="quit">Leave</button>';
		$("status").textContent = g ? GAMES[M.g].n + ": try " + Math.min(M.k + 1, M.L.length) + " of " + M.L.length : net && on.g.status === "wait" ? "Waiting for players" : "Hole " + (M.hole + 1) + " of " + M.P[0].st.holes.length + ", " + h.name + (M.P.length > 1 && M.ph !== "over" ? " · " + (P0().kind === "me" && M.mode !== "local" ? "your turn" : P0().name) : "") + (M.P[M.me].st.cards.length ? " · so far " + G.toPar(G.total(M.P[M.me].st.cards).to) : "") + (M.locked && !net ? " · 🔒" : ""); $("new").hidden = net; $("cardb").hidden = g; hudInfo();
	}
	function started() { return M.mode === "game" ? M.k > 0 || M.ph !== "card" : M.P.some(function (p) { return p.st.shots.length; }); }
	function each(q, hide) { [].forEach.call($("setup").querySelectorAll(q), function (e) { e.hidden = !!hide; }); }
	/* ---------- the map ---------- */
	var mapBase = null, mapV = null;
	function drawMap(at) {
		if (!M) return; var c = $("map"), h = hole(), st = $("stage"), off = !S.map; $("mapw").classList.toggle("is-off", off); $("mapb").textContent = off ? "🗺" : "✕"; $("mapb").setAttribute("aria-label", off ? "Show the map" : "Hide the map"); if (off) return; var x0, x1, y0, y1, b = ball(P0() || M.P[0]);
		if (h.full) { var xs = h.line.map(function (p) { return p[0]; }).concat(h.green.x); x0 = Math.min.apply(null, xs) - 45; x1 = Math.max.apply(null, xs) + 45; y0 = -22; y1 = h.green.y + 30; if (b && G.dist(b, h.cup) < 45 && h.surf(b[0], b[1]) !== "tee") { x0 = h.green.x - 26; x1 = h.green.x + 26; y0 = h.green.y - 30; y1 = h.green.y + 30; } } else { var o = h.outlines[0]; x0 = Math.min.apply(null, o.map(function (p) { return p[0]; })) - 0.15; x1 = Math.max.apply(null, o.map(function (p) { return p[0]; })) + 0.15; y0 = -0.15; y1 = Math.max.apply(null, o.map(function (p) { return p[1]; })) + 0.15; }
		var MH = Math.min(st.clientHeight * (st.clientWidth < 520 ? 0.36 : 0.5), 330), MW = st.clientWidth < 520 ? 100 : 150, k = Math.min(MH / (y1 - y0), MW / (x1 - x0)); if (!(k > 0)) return; var w = Math.round((x1 - x0) * k), hh = Math.round((y1 - y0) * k), key = [h.course, h.idx, h.cup, w, hh, x0, y0].join();
		if (!mapBase || mapBase.key !== key) { var d = 2, q = document.createElement("canvas"); q.width = w * d; q.height = hh * d; var z = q.getContext("2d"); if (h.full) window.GF3D.paint(z, w * d, hh * d, h, window.GF3D.LOOK[h.course], k * d, x0, y1, false); else { z.fillStyle = "#6fae4c"; z.fillRect(0, 0, w * d, hh * d); z.beginPath(); h.outlines.forEach(function (l) { l.forEach(function (p, i) { z[i ? "lineTo" : "moveTo"]((p[0] - x0) * k * d, (y1 - p[1]) * k * d); }); z.closePath(); }); z.fillStyle = "#1f8a55"; z.fill("evenodd"); z.strokeStyle = "#e9cfa8"; z.lineWidth = 4; z.stroke(); h.water.forEach(function (p) { z.fillStyle = "#3f9bd0"; z.fillRect((p[0] - x0) * k * d, (y1 - p[3]) * k * d, (p[2] - p[0]) * k * d, (p[3] - p[1]) * k * d); }); h.posts.forEach(function (p) { z.fillStyle = "#f5a524"; z.beginPath(); z.arc((p[0] - x0) * k * d, (y1 - p[1]) * k * d, p[2] * k * d, 0, 7); z.fill(); }); h.movers.forEach(function (p) { z.fillStyle = "#e5484d"; z.fillRect((p.x - p.w / 2 - x0) * k * d, (y1 - p.y) * k * d - 4, p.w * k * d, 8); }); h.pipes.forEach(function (p) { z.fillStyle = "#101318"; [[p.x, p.y], [p.ox, p.oy]].forEach(function (u) { z.beginPath(); z.arc((u[0] - x0) * k * d, (y1 - u[1]) * k * d, p.r * k * d, 0, 7); z.fill(); }); }); } mapBase = { key: key, c: q }; }
		mapV = { x0: x0, y1: y1, k: k }; var g = K.canvas(c, w, hh); g.drawImage(mapBase.c, 0, 0, w, hh); function X(x) { return (x - x0) * k; } function Y(y) { return (y1 - y) * k; }
		if (prev && canPlay()) { g.beginPath(); for (var i = 0; i < prev.path.length; i += 9) g.lineTo(X(prev.path[i]), Y(prev.path[i + 1])); g.strokeStyle = "#ffe14a"; g.lineWidth = 2; g.stroke(); } else if (canPlay() && help() === 1) { var L = h.full ? 60 : 1; g.beginPath(); g.moveTo(X(b[0]), Y(b[1])); g.lineTo(X(b[0] + Math.sin(pl.a * Math.PI / 180) * L), Y(b[1] + Math.cos(pl.a * Math.PI / 180) * L)); g.strokeStyle = "#ffe14a"; g.lineWidth = 2; g.stroke(); }
		var cx = X(h.cup[0]), cy = Y(h.cup[1]); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - 13); g.stroke(); g.fillStyle = "#e5252f"; g.beginPath(); g.moveTo(cx, cy - 13); g.lineTo(cx + 9, cy - 10); g.lineTo(cx, cy - 7); g.fill();
		M.P.forEach(function (p, i) { var a = at && M.A && M.A.i === i ? at : M.mode === "game" ? M.at : p.st.i === M.hole ? p.st.ball : null; if (!a) return; g.beginPath(); g.arc(X(a[0]), Y(a[1]), 4, 0, 7); g.fillStyle = COL[i]; g.fill(); g.strokeStyle = "#111"; g.lineWidth = 1.2; g.stroke(); });
	}
	$("map").addEventListener("click", function (e) { if (!canPlay() || !mapV) return; var r = this.getBoundingClientRect(), x = (e.clientX - r.left) / mapV.k + mapV.x0, y = mapV.y1 - (e.clientY - r.top) / mapV.k, b = ball(P0()); pl.a = G.bearing(x - b[0], y - b[1]); var d = G.dist(b, [x, y]); if (help() === 2) setPower(d / (G.isPutter(pl.c) ? G.CLUBS[pl.c].roll : reachNow(pl.c)) * 100); dirty = true; look(false); hudInfo(); drawMap(); });
	$("mapb").addEventListener("click", function () { S.map = !S.map; K.save(); drawMap(); });

	/* ---------- Hive ---------- */
	function hiveBtn() { return { t: "⬢ Save on Hive", fn: saveRound }; }
	function saveRound() {
		var p = M.P[M.me], me = HA.user(), m = M, t = G.total(p.st.cards); if (m.saved) return K.toast("This round is saved already."); if (!me) { K.show("online"); K.toast("Log in with Hive here, then go back to Play and press Save again."); return; }
		m.o.h = Math.max(m.o.h, m.maxH || 0); var o = { a: "round", g: H.newGid(), o: G.optCode(m.o), r: G.enc(p.st.shots), n: t.n }; if (m.ghost && m.ghost.acct !== me) { o.h = m.ghost.acct; o.c = m.ghost.g; } else if (chal && chal !== me) o.to = chal; if (!H.clean(o) || !H.check(o)) return K.toast("This round can't be saved.");
		HA.send(o, "Save a golf round: " + o.n + " strokes").then(function (trx) { m.saved = true; var link = location.origin + location.pathname + "?round=" + me + "/" + o.g; if (o.to) chal = ""; K.toast((o.to ? "Challenge sent to @" + esc(o.to) + ". " : "Saved on Hive. ") + '<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">On the blockchain</a> · <a href="' + esc(link) + '">Link to play against it</a>', true); reg(me, o.g, 0); }, function (e) { K.toast((e && e.message) || "That did not work."); });
	}
	function reg(acct, g, n) { N.api("POST", { act: "hrun", acct: acct, g: g }).then(function (r) { if (r && r.error && /not on the chain|No Hive node/i.test(r.error) && n < 7) setTimeout(function () { reg(acct, g, n + 1); }, 3500); else loadHive(); }); }
	function against(acct, g) {
		N.api("GET", null, "?hc=" + acct + "/" + g).then(function (r) { if (r.run) return r.run; return HA.ops(acct).then(function (l) { return l.filter(function (o) { return o.g === g; })[0]; }); }).then(function (o) { if (!o || !H.check({ o: o.o, r: o.r, n: o.n })) return K.toast("That round wasn't found."); if (on.id) return K.toast("Leave the online game first."); K.show("play"); newMatch({ mode: "ghost", o: G.optParse(o.o), ghost: { acct: acct, g: g, r: o.r, n: o.n } }); }, function () { K.toast("No Hive node answered: try again."); });
	}
	function how(code) { var o = G.optParse(code); return o ? (o.k === "M" ? "mini-golf" : o.c === "a" ? "both courses" : G.COURSES[o.c].n) + ", " + o.n + " holes" + (o.h ? "" : ", no aiming help") + (o.z ? "" : ", real swing") : ""; }
	function loadHive() {
		N.api("GET", null, "?htop=" + $("hboard").value).then(function (r) { var me = HA.user(), l = r.recent || [], t = r.top || []; if (r.error) { $("hrecent").innerHTML = '<p class="gf-dim">' + esc(r.error) + "</p>"; $("htop").innerHTML = ""; return; } l.sort(function (a, b) { return (b.to === me && !!me) - (a.to === me && !!me); });
			$("hrecent").innerHTML = l.length ? '<ul class="gf-lob">' + l.slice(0, 12).map(function (o) { return "<li><span><b>" + o.n + "</b> strokes (" + G.toPar(o.n - o.par) + ") by @" + esc(o.acct) + " <small>· " + esc(how(o.o)) + " · " + K.ago(o.age) + (o.to ? (o.to === me ? " · <b>for you</b>" : " · for @" + esc(o.to)) : o.h ? " · answer to @" + esc(o.h) : "") + '</small></span><button type="button" class="tu-btn" data-run="' + esc(o.acct + "/" + o.g) + '">Play</button></li>'; }).join("") + "</ul>" : '<p class="gf-dim">No rounds yet. Save the first one!</p>';
			$("htop").innerHTML = t.length ? '<ul class="gf-lob">' + t.slice(0, 20).map(function (o, i) { var q = G.optParse(o.o); return "<li><span>" + (i + 1) + ". @" + esc(o.acct) + (q && !q.h ? ' <small title="Played without aiming help">🎯 no help</small>' : "") + "</span><b>" + G.toPar(o.to) + " <small>(" + o.n + ")</small></b></li>"; }).join("") + "</ul>" : '<p class="gf-dim">Nothing yet.</p>'; });
	}
	$("hrecent").addEventListener("click", function (e) { var b = e.target.closest("[data-run]"); if (b) { var p = b.getAttribute("data-run").split("/"); against(p[0], p[1]); } }); $("hrefresh").addEventListener("click", loadHive); $("hboard").addEventListener("change", loadHive);
	function hiveCard() { var me = HA.user(); $("hlogin").innerHTML = me ? "<p>Signed in as <b>@" + esc(me) + '</b> <button type="button" class="sp-vb" data-h="out">Log out</button></p><div class="sp-row"><input class="tu-input" id="gf-hto" placeholder="Challenge a Hive user (or leave empty for everybody)" spellcheck="false" autocomplete="off" aria-label="Hive user to challenge"><button type="button" class="tu-btn tu-btn--primary" data-h="play">Play a round for it</button></div>' : '<div class="sp-row"><input class="tu-input" id="gf-huser" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div><p class="tu-note">' + (N.MOCK ? "Test mode: any username works here, nothing is signed." : "Your keys never leave Keychain.") + " You can play against saved rounds without logging in; it is only needed to save.</p>"; }
	$("hlogin").addEventListener("click", function (e) { var b = e.target.closest("[data-h]"), a = b && b.getAttribute("data-h"); if (!b) return; if (a === "out") return HA.logout(); if (a === "play") { var to = $("hto").value.trim().replace(/^@/, "").toLowerCase(); if (to && (!H.ACCT_RE.test(to) || to === HA.user())) return K.toast("That isn't a Hive user you can challenge."); if (on.id) return K.toast("Leave the online game first."); chal = to; if (!/^[FM]$/.test(S.kind)) S.kind = "F"; K.show("play"); newMatch({ mode: "solo" }); return; } HA.login($("huser").value).then(function () { K.toast("Logged in."); }, function (er) { var m = (er && er.message) || "Could not log in."; if (/keychain|signer/i.test(m) && HA.help()) { var d = document.createElement("div"); d.innerHTML = HA.help(); $("hlogin").appendChild(d); } else K.toast(m); }); });
	HA.onChange(function () { hiveCard(); loadHive(); });

	/* ---------- online ---------- */
	function myName() { return ($("name").value || "").trim().slice(0, 24) || "Guest"; }
	$("name").value = S.name; $("name").addEventListener("change", function () { S.name = this.value.trim().slice(0, 24); K.save(); }); K.chk("opub", "opub"); ["okind", "ocourse", "oholes", "owind", "ohelp", "oeasy"].forEach(function (k) { K.sel(k, k, onOpts); }); function onOpts() { [].forEach.call(document.querySelectorAll("#gf .gf-of"), function (e) { e.hidden = S.okind === "M"; }); } onOpts();
	/* the seat is kept for this tab only: a reload finds the game again, a second tab can be another player */
	function keepSeat(v) { try { if (v) sessionStorage.setItem("mes-golf:seat", JSON.stringify(v)); else if (v === null) sessionStorage.removeItem("mes-golf:seat"); else return JSON.parse(sessionStorage.getItem("mes-golf:seat") || "null"); } catch (e) { return null; } }
	function enter(r) { on = { id: r.g.id, key: r.key, seat: r.seat, g: r.g }; keepSeat({ id: on.id, key: on.key, seat: on.seat }); K.show("play"); netRound(r.g); netLoop(400); }
	function netRound(g) { var mine = g.players[on.seat].r; newMatch({ mode: "net", o: G.optParse(g.o), g: g, shots: mine ? G.dec(mine) : null }); }
	$("ocreate").addEventListener("click", function () { if (on.id) return K.toast("Leave the game you are in first."); var m = S.okind === "M"; N.api("POST", { act: "new", name: myName(), pub: S.opub, o: G.optCode({ k: S.okind, c: m ? "m" : S.ocourse, n: +S.oholes, w: m ? 0 : +S.owind, h: +S.ohelp, z: +S.oeasy, s: 0 }) }).then(function (r) { if (r.error) return K.toast(r.error); enter(r); }); });
	function join(id) { if (on.id) return K.toast("Leave the game you are in first."); N.api("POST", { act: "join", id: id, name: myName() }).then(function (r) { if (r.error) { K.show("online"); return K.toast(r.error); } enter(r); }); }
	function copyLink() { K.copy(location.origin + location.pathname + "?g=" + on.id, "The link is copied: send it to your friends."); }
	function waiting(g) { K.banner('<span class="sp-bigt">Waiting for players…</span><br>' + g.players.map(function (p) { return esc(p.name); }).join(", ") + "<small>" + esc(how(g.o)) + ". Up to four can play.</small>", (on.seat === 0 && g.players.length > 1 ? [{ t: "Start the round", fn: function () { N.api("POST", { act: "start", id: on.id, key: on.key }).then(function (r) { if (r.error) K.toast(r.error); if (r.g) netGot(r.g); }); } }] : []).concat([{ t: "🔗 Copy the link", fn: copyLink }, { t: on.seat ? "Leave" : "Cancel", fn: netLeave }])); }
	function netLoop(ms) { clearTimeout(onTimer); onTimer = setTimeout(netTick, ms); }
	function netSend() { netLoop(60); }
	function netTick() {
		if (!on.id || !M || M.mode !== "net") return; var id = on.id, g = on.g, code = g.status === "play" ? G.enc(M.P[on.seat].st.shots) : "", known = g.players[on.seat] ? g.players[on.seat].r : "", q = g.status === "play" && code.length > known.length ? N.api("POST", { act: "shots", id: id, key: on.key, round: g.round, r: code }) : g.status === "wait" && on.seat === 0 ? N.api("POST", { act: "here", id: id, key: on.key }) : N.api("GET", null, "?id=" + id);
		q.then(function (r) { if (on.id !== id) return; if (r.g) netGot(r.g); else if (/not found/i.test(r.error || "")) { K.toast(r.error); return netReset(); } netLoop(document.hidden ? 7000 : on.g.status === "play" ? 2000 : 2600); });
	}
	function netGot(g) {
		var old = on.g; on.g = g; if (g.round !== old.round || (old.status === "wait" && g.status !== "wait")) { K.toast("The round starts. Good luck!"); netRound(g); return; } if (g.status === "wait") { if (JSON.stringify(old.players) !== JSON.stringify(g.players)) { waiting(g); render(); } return; }
		g.players.forEach(function (p, i) { if (i === on.seat || !M.P[i]) return; feed(M.P[i], p.r); M.P[i].gone = p.left || p.idle; }); if (g.status === "over" && (M.ph === "over" || !g.players[on.seat].done)) netDone(); render();
	}
	function netDone() {
		var g = on.g; if (!g || M.done) return; M.ph = "over"; M.P.forEach(function (p) { if (p.kind === "feed") { p.fly = null; while (p.feed.length) G.play(p.st, p.feed.shift()); } }); if (g.status !== "over") { K.banner('<span class="sp-bigt">You are in!</span><br>Waiting for the others…' + card(), [{ t: "Leave", fn: netLeave }]); M.done = false; if (!M.waitT) M.waitT = setInterval(function () { if (!M || M.mode !== "net" || M.done || M.ph !== "over") { return; } }, 1e6); return; } M.done = true;
		var win = g.win.indexOf(on.seat) >= 0, t = G.total(M.P[on.seat].st.cards); if (M.P[on.seat].st.done) record(t); var s = S.stats.online || (S.stats.online = [0, 0, 0]); s[win ? (g.win.length > 1 ? 2 : 0) : 1]++; K.save(); if (win) snd.cheer(1);
		K.banner('<span class="sp-bigt">' + (win ? (g.win.length > 1 ? "A draw!" : "You win!") : g.win.length ? esc(g.win.map(function (i) { return g.players[i].name; }).join(", ")) + " wins." : "The round is over") + "</span>" + card(), [{ t: "Another round ↺", fn: function () { N.api("POST", { act: "rematch", id: on.id, key: on.key, round: on.g.round }).then(function (r) { if (r.error) K.toast(r.error); if (r.g) { netGot(r.g); netLoop(500); } }); } }].concat(M.P[on.seat].st.done ? [hiveBtn(), share(t)] : [], [{ t: "Leave", fn: netLeave }])); render();
	}
	function netReset() { clearTimeout(onTimer); on = { id: null }; keepSeat(null); newMatch(); }
	function netLeave() { if (!on.id) return netReset(); if (M.ph !== "over" && on.g.status === "play" && !confirm("Leave this round? You can't come back.")) return; N.api("POST", { act: on.g.status === "wait" && on.seat === 0 ? "cancel" : "leave", id: on.id, key: on.key }); netReset(); }
	function lobby() { N.api("GET", null, "?lobby=1").then(function (r) { var l = (r.open || []).filter(function (o) { return o.id !== on.id; }); $("lobby").innerHTML = r.error ? '<p class="gf-dim">' + esc(r.error) + "</p>" : l.length ? '<ul class="gf-lob">' + l.map(function (o) { return "<li><span>" + esc(o.name) + " <small>· " + esc(how(o.o)) + " · " + o.players + " in · " + K.ago(o.age) + '</small></span><button type="button" class="tu-btn tu-btn--primary" data-join="' + esc(o.id) + '">Join</button></li>'; }).join("") + "</ul>" : '<p class="gf-dim">Nobody is waiting right now. Make a game above and send the link to a friend.</p>'; }); }
	$("lobby").addEventListener("click", function (e) { var b = e.target.closest("[data-join]"); if (b) join(b.getAttribute("data-join")); }); $("orefresh").addEventListener("click", lobby);
	$("obar").addEventListener("click", function (e) { var a = e.target.getAttribute("data-o"); if (a === "copy") copyLink(); else if (a === "leave") netLeave(); else if (a === "quit") { chal = ""; newMatch(); } });

	/* ---------- controls ---------- */
	function sure() { return !M || M.ph === "over" || M.mode === "game" || !started() || M.P[M.me].st.i < 1 || confirm("Start a new game? This one is not finished."); }
	function names() { var n = $("names"); n.innerHTML = [0, 1, 2, 3].slice(0, S.np).map(function (i) { return '<input class="tu-input" maxlength="16" data-i="' + i + '" placeholder="Player ' + (i + 1) + '" aria-label="Name of player ' + (i + 1) + '" value="' + esc(S.names[i] || "") + '">'; }).join(""); }
	$("names").addEventListener("change", function (e) { var i = +e.target.getAttribute("data-i"); S.names[i] = e.target.value.trim().slice(0, 16); K.save(); if (M && M.mode === "local" && M.P[i]) { M.P[i].name = S.names[i] || "Player " + (i + 1); render(); } }); names();
	["kind", "who"].forEach(function (k) { K.seg(k, k, function () { chal = ""; newMatch(); }); }); ["course", "holes", "wind", "np", "lv"].forEach(function (k) { K.sel(k, k, function () { if (k === "np") names(); newMatch(); }); });
	K.sel("help", "help", function () { if (M && !M.locked) { M.o.h = +S.help; M.maxH = Math.max(M.maxH || 0, M.o.h); } else if (M && !started()) M.o.h = +S.help; if (canPlay()) { plan(false); look(false); } dirty = true; render(); }); K.sel("easy", "easy", function () { if (M && (!M.locked || !started())) M.o.z = +S.easy; render(); }); K.chk("lock", "lock", function () { if (M && !started() && M.mode !== "net" && M.mode !== "ghost") { M.locked = S.lock; M.o.h = +S.help; M.o.z = +S.easy; } render(); });
	K.sel("cam", "cam", function () { if (v3) v3.st.resetView(); look(false); }); K.sel("sky", "sky", function (v) { if (v3) v3.setSky(v); }); K.sel("unit", "unit", function () { infoKey = plKey = ""; hudInfo(); }); $("new").addEventListener("click", function () { if (sure()) { S.cur = null; newMatch(); } }); $("camreset").addEventListener("click", function () { v3.st.resetView(); look(false); render(); }); K.zoom(function () { return v3 && v3.st; }); K.soundButton("snd"); $("spd").addEventListener("click", function () { var v = V() === 1 ? "2" : V() === 2 ? "4" : "1"; speed(v); K.toast(v === "1" ? "Ball speed: real time" : "Ball speed: " + v + " times as fast"); }); speed(String(V())); K.fold("ctl", "Controls");
	$("go").addEventListener("click", press); $("skip").addEventListener("click", function () { if (M && M.A) endShot(); }); $("cad").addEventListener("click", function () { if (!canPlay()) return; plan(true); look(false); hudInfo(); var c = G.CLUBS[pl.c]; say(hole().full ? c.n.replace(/, .*/, "") + ", " + Math.round(pl.p) + " % power" : "Power " + Math.round(pl.p) + " %", c.kind === "putter" ? "" : c.use, 2600); });
	$("power").addEventListener("input", function () { setPower(+this.value); }); $("shape").addEventListener("change", function () { pl.s = +this.value; dirty = true; });
	function setClub(i) { if (!canPlay() || !hole().full || i < 0 || i > 14) return; if (i === 0 && !first()) return K.toast("The driver is only for the tee, where the ball stands on a peg."); pl.c = i; pl.s = 0; G.surfPutt = G.isPutter(i); var h = hole(), b = ball(P0()), d = G.dist(b, h.cup); pl.p = clamp(d / (G.isPutter(i) ? G.CLUBS[i].roll : reachNow(i)) * 100, 3, 100); dirty = true; look(false); render(); }
	$("c0").addEventListener("click", function () { setClub(pl.c - 1); }); $("c1").addEventListener("click", function () { setClub(pl.c + 1); });
	$("club").addEventListener("click", function () { if (!canPlay() || !hole().full) return; var p = $("pop"); p.innerHTML = '<button type="button" class="sp-ob gf-x" data-x="1">✕</button><h3>Which club?</h3><div class="gf-cg">' + G.CLUBS.slice(first() ? 0 : 1, 15).map(function (c, i) { i += first() ? 0 : 1; return '<button type="button" class="sp-ob" data-c="' + i + '" aria-pressed="' + (i === pl.c) + '">' + c.n + "<small>" + (c.kind === "putter" ? "rolls up to " + dist(c.roll) : "about " + dist(reachNow(i))) + "</small></button>"; }).join("") + "</div>"; p.hidden = false; p.querySelector('[aria-pressed="true"]').focus(); });
	$("pop").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; this.hidden = true; if (b.hasAttribute("data-c")) setClub(+b.getAttribute("data-c")); }); function cardPop() { if (!M || M.mode === "game") return; var p = $("pop"); if (!p.hidden) { p.hidden = true; return; } p.innerHTML = '<button type="button" class="sp-ob gf-x" data-x="1">✕</button><h3>Scorecard</h3>' + card(); p.hidden = false; } $("cardb").addEventListener("click", cardPop);
	$("af").addEventListener("click", function () { if (!canPlay()) return; var h = hole(), b = ball(P0()); pl.a = G.bearing(h.cup[0] - b[0], h.cup[1] - b[1]); dirty = true; look(false); });
	[["a0", "l"], ["a1", "r"]].forEach(function (q) { var b = $(q[0]); b.addEventListener("pointerdown", function (e) { e.preventDefault(); aimBy(q[1] === "l" ? -0.4 : 0.4); held[q[1]] = held.s = false; clearTimeout(b._t); b._t = setTimeout(function () { held[q[1]] = true; }, 260); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { clearTimeout(b._t); held[q[1]] = false; }); }); b.addEventListener("click", function (e) { if (e.detail === 0) aimBy(q[1] === "l" ? -1 : 1); }); });
	/* drag on the picture: sideways = aim, down = pull back and let go to hit */
	var dg = null, d3 = $("3d");
	d3.addEventListener("pointerdown", function (e) { if (e.button || e.shiftKey || !canPlay()) return; if (dg) { if (sw && sw.k === 3) cancelSwing(); dg = null; return; } dg = { id: e.pointerId, x: e.clientX, y: e.clientY, a: pl.a, k: "" }; });
	window.addEventListener("pointermove", function (e) {
		if (!dg || dg.id !== e.pointerId) return; var dx = e.clientX - dg.x, dy = e.clientY - dg.y, hh = d3.clientHeight; if (!dg.k) { if (Math.abs(dx) + Math.abs(dy) < 9) return; dg.k = dy > Math.abs(dx) ? "pull" : Math.abs(dx) > Math.abs(dy) ? "aim" : "no"; if (dg.k === "pull") { sw = { k: 3, t: performance.now(), p: 0 }; M.ph = "swing"; $("meter").hidden = false; $("ctl").hidden = false; render(); } }
		if (dg.k === "aim" && M.ph === "aim") { pl.a = ((dg.a + dx * (G.isPutter(pl.c) ? 0.05 : 0.09)) % 360 + 360) % 360; dirty = true; look(false); } else if (dg.k === "pull" && sw) { sw.p = clamp(dy / Math.min(300, hh * 0.42) * 100, 0, 100); dirty = true; }
	});
	function drop(e, no) { if (!dg || dg.id !== e.pointerId) return; var d = dg; dg = null; if (d.k !== "pull" || !sw) return; var p = sw.p, e2 = 100 * Math.sin((performance.now() - sw.t) / 260); if (no || p < 3) cancelSwing(); else hit(p, e2); } window.addEventListener("pointerup", function (e) { drop(e); }); window.addEventListener("pointercancel", function (e) { drop(e, true); });
	K.keys(function (e, k) {
		if (!M) return; if ((k === " " || k === "Enter") && e.target.closest && e.target.closest("button, a, summary") && !(k === " " && (e.target.id === "gf-go" || (M.ph === "swing")))) return; if (e.target.type === "range" && /^Arrow/.test(k)) return;
		if (k === " ") { e.preventDefault(); if (e.repeat) return; if (M.ph === "fly") { if (performance.now() - M.A.t1 > 300 || M.A.t) endShot(); } else if (M.ph === "card" && !$("banner").hidden) $("banner").querySelector("button").click(); else press(); return; }
		if (k === "Escape") { if (sw) cancelSwing(); else $("pop").hidden = true; return; } var q = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d", a: "l", d: "r" }[k]; if (q && canPlay()) { e.preventDefault(); held.s = e.shiftKey; if (!held[q] && !e.repeat) { if (q === "l" || q === "r") aimBy((q === "l" ? -1 : 1) * (e.shiftKey ? 0.1 : 0.3)); else setPower(pl.p + (q === "u" ? 1 : -1)); } held[q] = true; return; }
		if (k === "q") setClub(pl.c - 1); else if (k === "e") setClub(pl.c + 1); else if (k === "h" && help() === 2) $("cad").click(); else if (k === "f") $("af").click(); else if (k === "t") cardPop(); else if (k === "v") $("spd").click(); else if (k === "m") $("snd").click(); else if (k === "n" && M.mode !== "net") $("new").click(); else if (k === "c") { var o = $("cam").options, i = ($("cam").selectedIndex + 1) % o.length; $("cam").value = o[i].value; $("cam").dispatchEvent(new Event("change")); }
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key, q = { ArrowLeft: "l", ArrowRight: "r", ArrowUp: "u", ArrowDown: "d", a: "l", d: "r" }[k]; if (q) held[q] = false; }); window.addEventListener("blur", function () { held = {}; });

	/* ---------- the page around it ---------- */
	K.tabs(function (t) { clearInterval(lobTimer); if (t === "online") { lobby(); hiveCard(); loadHive(); lobTimer = setInterval(function () { if (!document.hidden) lobby(); }, 6000); } if (t === "stats") stats(); if (t === "learn") window.GFSchool.open(function () { return S.unit; }); if (t === "play") { if (v3) { v3.st.size(); v3.st.kick(); } drawMap(); } });
	function stats() {
		var T = S.stats, box = function (v, l) { return '<div class="tu-stat"><b>' + v + "</b><span>" + l + "</span></div>"; }, h = "", a = T.all; Object.keys(G.BOARDS).forEach(function (b) { var s = T[b]; if (!s || !s.n) return; h += "<h3>" + G.BOARDS[b] + '</h3><div class="gf-stats">' + box(s.n, "rounds") + box(G.toPar(s.best), "best round") + box(G.toPar(Math.round(s.last.reduce(function (x, y) { return x + y; }, 0) / s.last.length)), "average, last " + s.last.length) + "</div>"; });
		var gm = Object.keys(GAMES).filter(function (k) { return T[k]; }); if (gm.length) h += '<h3>Small games</h3><div class="gf-stats">' + gm.map(function (k) { return box(gameText(k, T[k].best), GAMES[k].n.toLowerCase() + " (" + T[k].n + "×)"); }).join("") + "</div>";
		if (a) { var tm = [["ace", "Hole-in-one"], ["alb", "Albatross"], ["eagle", "Eagle"], ["birdie", "Birdie"], ["par", "Par"], ["bogey", "Bogey"], ["dbl", "Double bogey"], ["tri", "Triple bogey"], ["more", "Worse"], ["up", "Picked up"]].filter(function (q) { return a.terms[q[0]]; }), mx = Math.max.apply(null, tm.map(function (q) { return a.terms[q[0]]; }).concat(1)); h += '<h3>All my holes</h3><div class="gf-stats">' + box(a.shots, "shots") + box(a.drive ? dist(a.drive) : "–", "longest drive on a hole") + box(a.holes ? (a.putts / a.holes).toFixed(1) : "–", "putts a hole (full golf)") + "</div>" + (tm.length ? '<div class="gf-bars">' + tm.map(function (q) { return "<span>" + q[1] + '</span><i style="width:' + a.terms[q[0]] / mx * 100 + '%"></i><b>' + a.terms[q[0]] + "</b>"; }).join("") + "</div>" : ""); }
		var w = function (n, q) { return n + ": " + q[0] + " won, " + q[1] + " lost" + (q[2] ? ", " + q[2] + " drawn" : ""); }, l = []; if (T.cpu) Object.keys(T.cpu).forEach(function (k) { l.push(w("Computer, " + G.LEVELS[k].n.toLowerCase(), T.cpu[k])); }); if (T.online) l.push(w("Online", T.online)); if (l.length) h += "<p>" + l.join("<br>") + "</p>";
		$("statsb").innerHTML = (h || "<p>No rounds finished yet.</p>") + '<p style="margin-top:0.8em"><button type="button" class="tu-btn" id="gf-sreset">Reset statistics</button></p>'; $("sreset").addEventListener("click", function () { if (confirm("Reset all golf statistics?")) { S.stats = {}; K.save(); stats(); } });
	}
	function getAll() { return { stats: S.stats, unit: S.unit }; } function putAll(d) { if (d && d.stats && confirm("Replace the statistics on this device with the saved ones?")) { S.stats = d.stats; K.save(); stats(); } }
	K.hiveBackup($("hive"), "golf", "records", getAll, putAll);
	/* the same as a file in the person's own cloud */
	window.addEventListener("load", function () {
		if (!window.MESCloud) { $("cloud").hidden = true; return; } var doc = { id: "golf" };
		window.MESCloud.attach({ app: "golf", folder: "MES Apps/Golf", what: "golf statistics", title: "Golf", defExt: "json", btnClass: "tu-btn", mount: $("cloud"), toast: K.toast, exts: [".json"], accept: [{ description: "Golf statistics", accept: { "application/json": [".json"] } }], doc: function () { return doc; }, name: function () { return "golf-statistics.json"; }, bytes: function () { return Promise.resolve(new TextEncoder().encode(JSON.stringify(getAll(), null, 1))); }, open: function (u8) { try { putAll(JSON.parse(new TextDecoder().decode(u8))); } catch (e) { K.toast("That is not a golf file."); } return doc; }, dirty: function () { return false; }, markDirty: function () { }, saved: function () { }, autoSwitch: false, replaces: true });
	});

	/* ---------- start ---------- */
	K.panel(function () { if (v3) { v3.st.size(); v3.st.kick(); } mapBase = null; look(true); drawMap(); render(); }); window.addEventListener("resize", function () { if (v3 && M) { v3.st.size(); drawMap(); } });
	var qs = new URLSearchParams(location.search), tab = qs.get("tab"), run = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9]{8})$/.exec(qs.get("round") || ""), seat = keepSeat(), kd = { full: "F", mini: "M", near: "near", drive: "drive", putt: "putt" }[qs.get("game")]; if (kd) { S.kind = kd; [].forEach.call($("kind").children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === kd)); }); }
	var cur = !kd && S.cur && S.who === "solo" && G.optParse(S.cur.o), cs = cur && G.dec(S.cur.r), cr = cs && cs.length && G.run(cur, cs), lk = S.cur && S.cur.lk;
	if (cr && !cr.done && S.kind === cur.k) { newMatch({ mode: "solo", o: cur, shots: cs }); M.locked = lk; K.toast("Your last round goes on. Press New game to start again."); } else newMatch();
	window.GF3D.create($("3d"), { sky: S.sky, canOrbit: function (e) { return !canPlay(); }, onFrame: frame, onFree: function () { render(); } }).then(function (v) { v3 = v; $("load").hidden = true; showHole(true); if (M.ph === "aim") { dirty = true; look(true); } v3.st.kick(); render(); }, function (e) { $("load").innerHTML = "The 3D course could not load (" + esc((e && e.message) || "no connection") + ")."; });
	if (/^(online|learn|stats)$/.test(tab || "")) K.show(tab); if (/^[a-z0-9]{8}$/.test(qs.get("g") || "") && !(seat && seat.id === qs.get("g"))) join(qs.get("g")); else if (run) against(run[1], run[2]); else if (seat && seat.id) N.api("GET", null, "?id=" + seat.id).then(function (r) { if (r.g && r.g.status !== "over") enter({ g: r.g, key: seat.key, seat: seat.seat }); else keepSeat(null); });
	window.MESGolfDebug = { G: G, S: S, m: function () { return M; }, on: function () { return on; }, view: function () { return v3; }, plan: function () { return pl; }, ask: function () { plan(true); dirty = true; look(true); }, hit: hit, press: press, end: endShot, next: nextTurn, start: newMatch, frame: frame, save: saveRound, against: against, join: join };
})();
