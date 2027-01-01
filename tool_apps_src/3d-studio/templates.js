/* MES 3D Studio: ready-made models (window.TD_TEMPLATES). Each make() returns plain objects (no three.js):
 * {type, p (shape settings, mm), pos (centre, mm, Z up), rot (degrees), scl, color, hole, children (groups)}.
 * Positions are where each part's centre goes; the app then puts the whole model on the middle of the plate. */
(function () {
	'use strict';
	var L = window.MES3D;
	function o(type, p, pos, ext) { var r = { type: type, p: p || {}, pos: pos || [0, 0, 0], rot: [0, 0, 0], scl: [1, 1, 1], color: null }; for (var k in ext || {}) r[k] = ext[k]; return r; }
	function hole(type, p, pos, ext) { var r = o(type, p, pos, ext); r.hole = true; return r; }
	function g(children, ext) { var r = { type: 'group', op: 'union', children: children, pos: [0, 0, 0], rot: [0, 0, 0], scl: [1, 1, 1], color: null }; for (var k in ext || {}) r[k] = ext[k]; return r; }
	function pts(a) { return a.map(function (p) { return [+p[0].toFixed(3), +p[1].toFixed(3)]; }); }

	/* Game dice with sunk numbers (made by mes.fm/dice-templates' geometry): h = height for an inradius of 1, f = [turn x, y, z (degrees), number] of every side.
	 * The solid = the space left where one big block per side overlaps; the numbers are holes. */
	var DICE = {"d4":{"h":4,"f":[[-180,0,120,"2"],[-180,0,-120,"1"],[-180,0,0,"3"],[-70.529,0,-180,"4"],[-70.529,0,-60,"1"],[-70.529,0,60,"2"],[54.736,54.736,150,"3"],[54.736,54.736,-90,"1"],[54.736,54.736,30,"4"],[54.736,-54.736,-30,"4"],[54.736,-54.736,90,"2"],[54.736,-54.736,-150,"3"]],"r":1.4142},"d8":{"h":2,"f":[[-180,0,120,"5"],[-109.471,0,-180,"3"],[125.264,54.736,90,"1"],[-54.736,54.736,-150,"7"],[125.264,-54.736,30,"2"],[-54.736,-54.736,-90,"8"],[70.529,0,60,"6"],[0,0,-120,"4"]],"r":0.7071},"d10":{"h":2,"f":[[-180,0,115.874,"2"],[-128.199,0,167.728,"8"],[-90.069,38.173,-154.057,"0"],[-154.1,89.94,-90,"6."],[141.87,38.173,-25.943,"5"],[25.9,-89.94,90,"3"],[-38.13,-38.173,-25.858,"4"],[0,0,-64.073,"7"],[51.801,0,-167.728,"1"],[89.931,-38.173,154.057,"9."]],"r":0.6541},"d12":{"h":2,"f":[[-180,0,144,"3"],[121.717,31.717,54,"11"],[-148.283,58.283,-126,"9."],[-116.565,0,-180,"6."],[121.717,-31.717,90,"5"],[31.717,58.283,90,"1"],[63.435,0,36,"7"],[-58.283,31.717,-162,"8"],[-148.283,-58.283,126,"12"],[0,0,72,"10"],[-58.283,-31.717,162,"2"],[31.717,-58.283,54,"4"]],"r":0.618},"d20":{"h":2,"f":[[-180,0,120,"10"],[-159.095,69.095,-30,"9."],[110.905,-20.905,90,"15"],[65.905,35.264,112.239,"17"],[-114.095,-35.264,-112.239,"4"],[-69.095,20.905,150,"6."],[20.905,-69.095,30,"12"],[0,0,120,"11"],[155.905,35.264,67.761,"5"],[-138.19,0,180,"18"],[155.905,-35.264,172.239,"19"],[110.905,20.905,30,"7"],[-114.095,35.264,-127.761,"13"],[-159.095,-69.095,150,"1"],[-69.095,-20.905,-150,"14"],[65.905,-35.264,127.761,"8"],[20.905,69.095,90,"20"],[-24.095,-35.264,-67.761,"16"],[41.81,0,60,"3"],[-24.095,35.264,-172.239,"2"]],"r":0.382}};
	function gameDie(id, H, color) {
		var d = DICE[id], r = H / d.h, B = 8 * r, seen = {}, blocks = [], nums = [], deep = Math.max(0.5, H * 0.035), size = r * d.r * (id === 'd4' ? 0.36 : id === 'd12' ? 0.8 : 0.72);
		d.f.forEach(function (q) {
			var a = q[0] * Math.PI / 180, b = q[1] * Math.PI / 180, n = [Math.sin(b), -Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b)], k = n.map(function (x) { return Math.round(x * 100); }).join();
			if (!seen[k]) { seen[k] = 1; blocks.push(o('box', { w: B, d: B, h: B }, [n[0] * (r - B / 2), n[1] * (r - B / 2), r + n[2] * (r - B / 2)], { rot: [q[0], q[1], 0] })); }
			var c = q[2] * Math.PI / 180, up = id === 'd4' ? r * d.r * 0.95 : 0, sx = Math.sin(a), cx = Math.cos(a), sy = Math.sin(b), cy = Math.cos(b), u = [-cy * Math.sin(c), cx * Math.cos(c) - sx * sy * Math.sin(c), sx * Math.cos(c) + cx * sy * Math.sin(c)], t = r - deep / 2 + 0.05;
			nums.push(hole('text', { text: q[3], size: +(size * (q[3].length > 1 && !/\./.test(q[3]) ? 0.72 : 1)).toFixed(2), depth: +(deep + 0.1).toFixed(2), font: 'helvetiker_bold' }, [n[0] * t + u[0] * up, n[1] * t + u[1] * up, r + n[2] * t + u[2] * up], { rot: [q[0], q[1], q[2]] }));
		});
		return [g([g(blocks, { op: 'intersect' })].concat(nums), { color: color, name: id + ' die' })];
	}

	var T = [
		{ id: 'keychain', name: 'Name keychain', emoji: '🔑', tags: 'key ring tag name text gift', desc: 'A rounded tag with your name and a ring hole. Select it and type a new name in the Shape panel.',
			make: function () { return [g([o('plate', { w: 50, d: 18, h: 3, r: 5 }, [0, 0, 1.5]), o('text', { text: 'MES', size: 9, depth: 2, font: 'helvetiker_bold' }, [4, 0, 4]), hole('cylinder', { w: 5, d: 5, h: 10, seg: 32 }, [-18.5, 0, 1.5])], { color: '#f97316', name: 'Name keychain' })]; } },
		{ id: 'phone-stand', name: 'Phone stand', emoji: '📱', tags: 'phone tablet holder desk stand', desc: 'A desk stand for a phone, printed on its side so it needs no supports.',
			make: function () { return [o('extrude', { depth: 70, shapes: [{ o: [[0, 0], [75, 0], [75, 4], [32, 4], [54, 60], [47, 62], [24, 4], [8, 4], [8, 16], [0, 16]] }] }, [0, 0, 31], { rot: [90, 0, 0], color: '#3b82f6', name: 'Phone stand' })]; } },
		{ id: 'adjustable-stand', name: 'Adjustable tablet stand (prints in place)', emoji: '⚙️', tags: 'tablet surface pro ipad stand adjustable angle print in place moving hinge ratchet click drawing', desc: 'A tablet stand that prints in one go with a working hinge: lift the plate and it clicks from 10° to 40° in 5° steps; push the springy pawl to lower it. 2 pieces (left and right end of the tablet). Change the angles, sizes and gaps in the Shape panel.',
			make: function () { var p = { amin: 10, amax: 40, step: 5, plate: 150, base: 140, lip: 7, w: 30, pieces: 2, gap: 10, clear: 0.4 }; return [o('astand', p, [0, 0, p.w / 2], { color: '#10b981', name: 'Adjustable stand' })]; } },
		{ id: 'tablet-stand', name: 'Tablet drawing stand', emoji: '🖊️', tags: 'tablet surface pro ipad laptop drawing stand writing desk angle wedge holder pen', desc: 'A wedge that holds a tablet like a Surface Pro at a comfy angle for drawing and writing, with a groove and lip that stop it sliding. 2 pieces, printed on their side so no supports. Change the angle, device thickness, width and more in the Shape panel.',
			make: function () { var p = { angle: 20, slot: 10, lip: 6, sup: 110, w: 30, wall: 4, hollow: 1, pieces: 2, gap: 10 }; return [o('stand', p, [0, 0, p.w / 2], { color: '#0ea5e9', name: 'Tablet stand' })]; } },
		{ id: 'laptop-stand', name: 'Tablet / laptop stand (1 piece)', emoji: '💻', tags: 'tablet laptop surface ipad stand riser wedge desk angle', desc: 'One wide wedge stand (160 mm, fits most printers on its side). Make it wider if your printer is tall enough. Settings in the Shape panel.',
			make: function () { var p = { angle: 15, slot: 10, lip: 6, sup: 130, w: 160, wall: 4, hollow: 1, pieces: 1, gap: 10 }; return [o('stand', p, [0, 0, p.w / 2], { color: '#64748b', name: 'Laptop stand' })]; } },
		{ id: 'cup', name: 'Cup', emoji: '🥤', tags: 'cup mug glass drink lathe revolve', desc: 'A drinking cup made by spinning a side profile around the middle (Revolve).',
			make: function () { return [o('lathe', { seg: 72, pts: [[0, 0], [32, 0], [35, 85], [32.5, 85], [29.6, 3], [0, 3]] }, [0, 0, 42.5], { color: '#14b8a6', name: 'Cup' })]; } },
		{ id: 'box-lid', name: 'Box with lid', emoji: '📦', tags: 'box container storage lid case', desc: 'A small box with 2 mm walls and a lid that pushes on. Print the lid as it lies.',
			make: function () { return [
				g([o('box', { w: 60, d: 40, h: 30 }, [0, 0, 15]), hole('box', { w: 56, d: 36, h: 30 }, [0, 0, 17])], { color: '#8b5cf6', name: 'Box' }),
				g([o('box', { w: 60, d: 40, h: 2 }, [70, 0, 1]), o('box', { w: 55.6, d: 35.6, h: 3 }, [70, 0, 3.5])], { color: '#a78bfa', name: 'Lid' })]; } },
		{ id: 'coaster', name: 'Coaster', emoji: '☕', tags: 'coaster drink mat table text', desc: 'A round coaster with a shallow dish and raised letters.',
			make: function () { return [g([g([o('cylinder', { w: 95, d: 95, h: 5, seg: 96 }, [0, 0, 2.5]), hole('cylinder', { w: 85, d: 85, h: 3, seg: 96 }, [0, 0, 5])]), o('text', { text: 'MES', size: 16, depth: 1.5, font: 'helvetiker_bold' }, [0, 0, 4.25])], { color: '#ef4444', name: 'Coaster' })]; } },
		{ id: 'toothpaste', name: 'Toothpaste squeezer', emoji: '🪥', tags: 'toothpaste tube squeezer key press bathroom cream paint slot last bit clip', desc: 'Slide it on from the flat end of the tube and push it towards the cap to get the last bit out. The slot fits tubes up to 66 mm wide (most big ones): for a wider tube stretch it left to right. Prints flat, no supports, ribs on the sides for grip.',
			make: function () {
				var W = 88, D = 16, H = 10, SW = 68, SD = 2.4, r = D / 2, a = [], h = [], i, n = 24, step = (W - D) / n;     // seen from above: a long rounded bar with ribbed sides and a thin slot
				for (i = 0; i < n; i++) { var x = -(W - D) / 2 + i * step; a.push([x, -r], [x + step * 0.25, -r], [x + step * 0.4, -r + 0.9], [x + step * 0.85, -r + 0.9]); }
				for (i = 0; i <= 20; i++) { var t = -Math.PI / 2 + i / 20 * Math.PI; a.push([(W - D) / 2 + r * Math.cos(t), r * Math.sin(t)]); }
				a = a.concat(a.map(function (p) { return [-p[0], -p[1]]; }));     // the other half is the same, turned round
				for (i = 0; i <= 8; i++) { var u = -Math.PI / 2 + i / 8 * Math.PI; h.push([(SW - SD) / 2 + SD / 2 * Math.cos(u), SD / 2 * Math.sin(u)]); }
				h = h.concat(h.map(function (p) { return [-p[0], -p[1]]; }));
				return [g([o('extrude', { depth: H, shapes: [{ o: pts(a), h: [pts(h)] }] }, [0, 0, H / 2]), hole('box', { w: SW - 1, d: 4.6, h: 4.6 }, [0, 0, H], { rot: [45, 0, 0] })], { color: '#7c3aed', name: 'Toothpaste squeezer' })];
			} },
		{ id: 'gear', name: 'Gear', emoji: '⚙️', tags: 'gear cog wheel teeth mechanical', desc: 'A spur gear: change the teeth and size in the Shape panel. Two gears with the same module mesh.',
			make: function () { return [o('gear', { teeth: 20, mod: 2, h: 8, bore: 5 }, [0, 0, 4], { color: '#64748b', name: 'Gear' })]; } },
		{ id: 'pawn', name: 'Chess pawn', emoji: '♟️', tags: 'chess pawn game piece lathe revolve', desc: 'A chess pawn made with Revolve: edit the profile to make the other pieces.',
			make: function () { return [o('lathe', { seg: 64, pts: [[0, 0], [14, 0], [14, 3], [12, 4], [12, 6], [9, 8], [6, 14], [5, 22], [8, 24], [8, 26], [4.5, 27], [7, 30], [8, 34], [7, 38], [4, 40.5], [0, 41]] }, [0, 0, 20.5], { color: '#1f2937', name: 'Pawn' })]; } },
		{ id: 'planter', name: 'Planter pot', emoji: '🪴', tags: 'plant pot planter flower garden drain', desc: 'A plant pot with a drain hole in the bottom.',
			make: function () { return [g([o('lathe', { seg: 72, pts: [[0, 0], [30, 0], [40, 70], [37, 70], [27.6, 3], [0, 3]] }, [0, 0, 35]), hole('cylinder', { w: 8, d: 8, h: 10, seg: 32 }, [0, 0, 1.5])], { color: '#16a34a', name: 'Planter' })]; } },
		{ id: 'cookie-cutter', name: 'Cookie cutter', emoji: '🍪', tags: 'cookie cutter baking heart kitchen', desc: 'A heart cookie cutter: a thin wall with a wider rim on top for your hand.',
			make: function () {
				var b = L.bounds2(L.heartPts(1)), r = b.h / b.w, W = 60, T = 1.2, w2 = W - 2 * T;     // the wall is the heart minus a slightly smaller heart
				return [g([o('heart', { w: W, d: W * r, h: 12 }, [0, 0, 6]), o('heart', { w: W + 8, d: (W + 8) * r, h: 2 }, [0, 0, 1]), hole('heart', { w: w2, d: w2 * r, h: 16 }, [0, -0.6, 7])], { color: '#ec4899', name: 'Cookie cutter' })];
			} },
		{ id: 'hook', name: 'Wall hook', emoji: '🪝', tags: 'hook wall hang coat key screw', desc: 'A wall hook with two screw holes (for 3.5 mm screws).',
			make: function () { return [g([o('extrude', { depth: 20, shapes: [{ o: [[0, 0], [30, 0], [30, 18], [25, 18], [25, 5], [5, 5], [5, 60], [0, 60]] }] }, [15, 0, 30], { rot: [90, 0, 0] }),
				hole('cylinder', { w: 4, d: 4, h: 14, seg: 24 }, [2.5, 0, 50], { rot: [0, 90, 0] }), hole('cylinder', { w: 4, d: 4, h: 14, seg: 24 }, [2.5, 0, 25], { rot: [0, 90, 0] })], { color: '#0ea5e9', name: 'Wall hook' })]; } },
		{ id: 'nameplate', name: 'Desk nameplate', emoji: '🪧', tags: 'name plate desk sign office text', desc: 'A standing name sign for a desk. Type a new name in the Shape panel.',
			make: function () { return [g([o('box', { w: 120, d: 40, h: 4 }, [0, 0, 2]), o('box', { w: 120, d: 4, h: 30 }, [0, 8, 19]), o('text', { text: 'Your Name', size: 12, depth: 2, font: 'helvetiker_bold' }, [0, 5, 19], { rot: [90, 0, 0] })], { color: '#0f766e', name: 'Nameplate' })]; } },
		{ id: 'house', name: 'Simple house', emoji: '🏠', tags: 'house home building roof door window toy', desc: 'Walls, a roof, a chimney, and a door and windows made with holes.',
			make: function () { return [g([o('box', { w: 40, d: 30, h: 25 }, [0, 0, 12.5]), o('extrude', { depth: 34, shapes: [{ o: [[-23, 0], [23, 0], [0, 16]] }] }, [0, 0, 33], { rot: [90, 0, 0] }), o('box', { w: 5, d: 5, h: 10 }, [12, 8, 38]),
				hole('box', { w: 8, d: 6, h: 14 }, [0, -15, 7]), hole('box', { w: 7, d: 6, h: 7 }, [-12, -15, 15]), hole('box', { w: 7, d: 6, h: 7 }, [12, -15, 15])], { color: '#eab308', name: 'House' })]; } },
		{ id: 'dice', name: 'Dice', emoji: '🎲', tags: 'dice die game cube rounded pips', desc: 'A rounded die: a cube kept only where it overlaps a sphere (Intersect), then pips cut as holes.',
			make: function () {
				var c = [g([o('box', { w: 16, d: 16, h: 16 }, [0, 0, 8]), o('sphere', { w: 22.4, d: 22.4, h: 22.4, seg: 48 }, [0, 0, 8])], { op: 'intersect' })];
				var s = 4, pip = function (x, y, z) { var o2 = function (v, mid) { return v === mid + 8 ? v + 0.4 : v === mid - 8 ? v - 0.4 : v; }; c.push(hole('sphere', { w: 3.4, d: 3.4, h: 3.4, seg: 20 }, [o2(x, 0), o2(y, 0), o2(z, 8)])); };
				pip(0, 0, 16);                                                                   // 1 on top
				pip(-s, -8, 8 + s); pip(s, -8, 8 - s);                                            // 2 at the front
				pip(8, -s, 8 + s); pip(8, 0, 8); pip(8, s, 8 - s);                                // 3 on the right
				[[-s, -s], [s, -s], [-s, s], [s, s]].forEach(function (q) { pip(q[0], 8, 8 + q[1]); });   // 4 at the back
				[[-s, -s], [s, -s], [-s, s], [s, s], [0, 0]].forEach(function (q) { pip(-8, q[0], 8 + q[1]); }); // 5 on the left
				[[-s, -s], [0, -s], [s, -s], [-s, s], [0, s], [s, s]].forEach(function (q) { pip(q[0], q[1], 0); }); // 6 underneath
				return [g(c, { color: '#f8fafc', name: 'Dice' })];
			} },
		{ id: 'dice-d4', name: 'd4 with numbers', emoji: '🎲', tags: 'dice die game four pyramid role playing numbers polyhedral', desc: 'A 4-sided game die with sunk numbers, 18 mm tall. Scale it up for a giant one. For a paper version see mes.fm/dice-templates.',
			make: function () { return gameDie('d4', 18, '#ef4444'); } },
		{ id: 'dice-d8', name: 'd8 with numbers', emoji: '🎲', tags: 'dice die game eight role playing numbers polyhedral', desc: 'A 8-sided game die with sunk numbers, 18 mm tall. Scale it up for a giant one. For a paper version see mes.fm/dice-templates.',
			make: function () { return gameDie('d8', 18, '#3b82f6'); } },
		{ id: 'dice-d10', name: 'd10 with numbers', emoji: '🎲', tags: 'dice die game ten role playing numbers polyhedral', desc: 'A 10-sided game die with sunk numbers, 18 mm tall. Scale it up for a giant one. For a paper version see mes.fm/dice-templates.',
			make: function () { return gameDie('d10', 18, '#10b981'); } },
		{ id: 'dice-d12', name: 'd12 with numbers', emoji: '🎲', tags: 'dice die game twelve role playing numbers polyhedral', desc: 'A 12-sided game die with sunk numbers, 20 mm tall. Scale it up for a giant one. For a paper version see mes.fm/dice-templates.',
			make: function () { return gameDie('d12', 20, '#f59e0b'); } },
		{ id: 'dice-d20', name: 'd20 with numbers', emoji: '🎲', tags: 'dice die game twenty dnd rpg role playing numbers polyhedral', desc: 'A 20-sided game die with sunk numbers, 22 mm tall. Scale it up for a giant one. For a paper version see mes.fm/dice-templates.',
			make: function () { return gameDie('d20', 22, '#8b5cf6'); } },
		{ id: 'ring', name: 'Finger ring', emoji: '💍', tags: 'ring finger jewellery band tube', desc: 'A plain band ring, 17 mm inside (about US size 6.5). Change the Tube size for other fingers.',
			make: function () { return [o('tube', { w: 21, d: 21, h: 6, wall: 2, seg: 96 }, [0, 0, 3], { color: '#fbbf24', name: 'Ring' })]; } },
		{ id: 'pencil-holder', name: 'Pencil holder', emoji: '✏️', tags: 'pencil pen holder cup desk hexagon', desc: 'A six-sided pen cup with 3 mm walls.',
			make: function () { return [g([o('cylinder', { w: 70, d: 70, h: 90, seg: 6 }, [0, 0, 45]), hole('cylinder', { w: 64, d: 64, h: 90, seg: 6 }, [0, 0, 48])], { color: '#22c55e', name: 'Pencil holder' })]; } },
		{ id: 'vase', name: 'Vase', emoji: '🏺', tags: 'vase flower curve lathe revolve', desc: 'A curvy vase made with Revolve. Try your slicer\'s "spiral vase" mode.',
			make: function () { return [o('lathe', { seg: 96, pts: [[0, 0], [25, 0], [33, 30], [22, 70], [26, 100], [24, 100], [20, 70], [31, 30], [23, 2], [0, 2]] }, [0, 0, 50], { color: '#6366f1', name: 'Vase' })]; } },
		{ id: 'bookmark', name: 'Bookmark', emoji: '🔖', tags: 'bookmark book read text tassel', desc: 'A thin bookmark with a word and a hole for a ribbon.',
			make: function () { return [g([o('plate', { w: 40, d: 120, h: 1.5, r: 5 }, [0, 0, 0.75]), o('text', { text: 'READ', size: 14, depth: 1, font: 'helvetiker_bold' }, [0, -8, 2], { rot: [0, 0, 90] }), hole('cylinder', { w: 6, d: 6, h: 5, seg: 32 }, [0, 51, 0.75])], { color: '#e11d48', name: 'Bookmark' })]; } },
		{ id: 'top', name: 'Spinning top', emoji: '🌀', tags: 'spinning top toy spin lathe', desc: 'A toy top: flip it over in the slicer if you prefer to print it point up.',
			make: function () { return [o('lathe', { seg: 72, pts: [[0, 0], [1.5, 0], [22, 14], [22, 17], [5, 22], [4, 40], [0, 40]] }, [0, 0, 20], { color: '#f43f5e', name: 'Spinning top' })]; } },
		{ id: 'star-ornament', name: 'Star ornament', emoji: '⭐', tags: 'star christmas tree ornament hang', desc: 'A star with a loop for a string.',
			make: function () { return [g([o('star', { w: 60, d: 60, h: 4, points: 5, inner: 45 }, [0, 0, 2]), o('tube', { w: 10, d: 10, h: 4, wall: 2, seg: 48 }, [0, 32, 2])], { color: '#facc15', name: 'Star ornament' })]; } },
		{ id: 'snowman', name: 'Snowman', emoji: '⛄', tags: 'snowman winter christmas toy spheres', desc: 'Three spheres and a carrot nose: a good first try at putting shapes together.',
			make: function () { return [g([o('sphere', { w: 40, d: 40, h: 40, seg: 48 }, [0, 0, 20]), o('sphere', { w: 28, d: 28, h: 28, seg: 48 }, [0, 0, 50]), o('sphere', { w: 20, d: 20, h: 20, seg: 48 }, [0, 0, 71])], { color: '#e5e7eb', name: 'Snowman' }),
				o('cone', { w: 4, d: 4, h: 10, top: 0, seg: 24 }, [0, -13, 72], { rot: [90, 0, 0], color: '#f97316', name: 'Nose' })]; } },
		{ id: 'tealight', name: 'Tea light holder', emoji: '🕯️', tags: 'candle tealight holder light star', desc: 'A holder for a standard 39 mm tea light, with star cut-outs.',
			make: function () { var c = [o('cylinder', { w: 60, d: 60, h: 30, seg: 72 }, [0, 0, 15]), hole('cylinder', { w: 40, d: 40, h: 30, seg: 72 }, [0, 0, 18])];
				for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; c.push(hole('star', { w: 12, d: 12, h: 20, points: 5, inner: 45 }, [Math.cos(a) * 26, Math.sin(a) * 26, 17], { rot: [90, 0, a * 180 / Math.PI + 90] })); }
				return [g(c, { color: '#f59e0b', name: 'Tea light holder' })]; } },
		{ id: 'plant-label', name: 'Plant label', emoji: '🌱', tags: 'garden plant label stake sign text', desc: 'A stake for a plant pot with a name on it.',
			make: function () { return [g([o('plate', { w: 60, d: 22, h: 2, r: 4 }, [0, 30, 1]), o('extrude', { depth: 2, shapes: [{ o: [[-4, 0], [4, 0], [4, 60], [0, 70], [-4, 60]] }] }, [0, -14, 1], { rot: [0, 0, 180] }), o('text', { text: 'Basil', size: 10, depth: 1.2, font: 'helvetiker_bold' }, [0, 30, 2.6])], { color: '#65a30d', name: 'Plant label' })]; } }
,
		{ id: 'wtc-before', name: 'World Trade Center before 9/11', emoji: '🏙️', thumb: '/911-3d/photos/p01-t.jpg', file: '/911-3d/print/wtc-full-before.3mf', tags: 'wtc world trade center twin towers 911 9/11 new york manhattan city buildings model',
			desc: 'The WTC complex with both towers, 1:3,856, 16 cm long. Print it with the "after" model to compare (more at mes.fm/911-3d).' },
		{ id: 'wtc-after', name: 'Ground Zero after 9/11 (rubble)', emoji: '🏚️', thumb: '/911-3d/photos/p02-t.jpg', file: '/911-3d/print/wtc-full-after.3mf', tags: 'wtc world trade center ground zero 911 9/11 rubble lidar new york manhattan city model',
			desc: 'The same area after September 11, 2001 with the debris field, same scale as the "before" model, 20 cm long (more at mes.fm/911-3d).' }
	];
	window.TD_TEMPLATES = T;
})();
