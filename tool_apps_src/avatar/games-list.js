/* The order, the kinds, the speeds of the levels and the medals of the games of mes.fm/avatar. Loaded last. spd: how much faster Normal and Hard run (games that have
   no harder boards of their own); goal: the score for the medal, one number or Easy, Normal, Hard. A game missing in ORDER goes to the end, so a new one is never lost. */
(function (root) {
	"use strict";
	var M = root.MESAvatarGames; if (!M) return; var G = M.GAMES, by = {}; G.forEach(function (q) { by[q.id] = q; });
	var SET = {
		clicker: ["look"], catch: ["act", 1, 45, [1, 1.4, 1.8]], jump: ["act", 1, 30, [1, 1.25, 1.5]], pop: ["act", 1, [35, 35, 32], [1, 1.3, 1.6]], spot: ["brain", 0, [12, 14, 16]], pairs: ["brain", 0, [10, 14, 18]], hop: ["act", 1, 60, [1, 1.22, 1.45]], dance: ["brain", 0, [30, 30, 30]],
		goalie: ["sport", 1, 25, [1, 1.35, 1.7]], cake: ["act", 1, [20, 18, 16], [1, 1.4, 1.8]], twins: ["look", 1, [12, 10, 9], [1, 1.3, 1.6]], sled: ["sport", 1, 40, [1, 1.3, 1.6]], fishing: ["act", 1, 25, [1, 1.3, 1.6]], maze: ["think", 1, 25, [1, 1.3, 1.6]], burger: ["act", 1, [10, 9, 8], [1, 1.2, 1.4]], rings: ["act", 1, 20, [1, 1.3, 1.6]],
		band: ["act", 1, 50, [1, 1.2, 1.45]], hoops: ["sport", 1, [18, 16, 14], [1, 1.15, 1.3]], road: ["act", 1, 30, [1, 1.3, 1.6]], puzzle: ["think", 1, 25, [1, 1.3, 1.6]], parade: ["act", 1, 15, [1, 1.3, 1.6]], peek: ["act", 1, 40, [1, 1.35, 1.7]]
	};
	Object.keys(SET).forEach(function (k) { var q = by[k], s = SET[k]; if (!q) return; q.kind = s[0]; if (s[2] != null) q.goal = s[2]; if (s[3]) q.spd = s[3]; });
	/* Rising: their board is made at the start and must not change while you play, so there the next game gets harder instead (games.js riseLv) */
	"merge gems drop snow photo spot pairs quick lift tidyup shop jelly flash blockfit".split(" ").forEach(function (k) { if (by[k]) by[k].plays = 1; });
	/* the front of the list by hand, the rest dealt out by kind, so that five puzzles never stand in a row */
	var FIRST = "parkit hop blockfit catch merge rocks pinball cups gems lanes cave burger golf jam keepup shadow drop cake road fishing horse crumbs clicker snow flow four hockey dig photo hunt".split(" "), KIND = ["act", "think", "sport", "brain", "act", "look"], seen = {}, l = [], left;
	function put(q) { if (q && !seen[q.id]) { seen[q.id] = 1; l.push(q); } }
	FIRST.forEach(function (k) { put(by[k]); });
	do { left = l.length; KIND.forEach(function (k) { put(G.filter(function (q) { return q.kind === k && !seen[q.id]; })[0]); }); } while (l.length > left);
	G.slice().forEach(put); G.length = 0; l.forEach(function (q) { G.push(q); });
})(typeof window !== "undefined" ? window : this);
