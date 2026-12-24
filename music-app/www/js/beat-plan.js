/* MESBeatPlan: turns the metronome's cursor (tool_apps_src/metronome/lib.js, MESMetro.make / next) into a plan that the phone can play
   by itself, with the screen off and the web page asleep.
   plan = {from, end, segs: [{t, len, bars, ev: [[part of the bar, sound]], play, hush, bar0}]}, all times in seconds on the stream's own clock.
     from   the plan takes over after this moment (the last click the page has already given out)
     end    stop at this moment, 0 = never
     segs   one after another: `bars` bars (0 = for ever) of `len` seconds from `t`; sound 0 strong, 1 medium, 2 normal, 3 between, 4 second rhythm
     play / hush / bar0   silent bars: of every play + hush bars the last `hush` are quiet; bar0 = the number of the segment's first bar
   The Java and Swift BeatCore classes play it; walk() below does the same in JavaScript (tests, and the reference for both). */
(function (g) {
	"use strict";
	var B = {}, PART = B.PART = { hi: 0, mid: 1, lo: 2, sub: 3, poly: 4 };
	/* given = time of the last click the page has given out, -1 = none yet */
	B.make = function (T, cur, L, end, given) {
		var c = JSON.parse(JSON.stringify(cur)), from = given, bar = c.bar, segs = [], ev = [], e, n = L.accents.length, guard = 0;
		/* the rest of the bar that is running (or the whole of the next one), click by click */
		do { e = T.next(c, L); if (e.bar !== bar) break; if (e.lv && !e.hush) ev.push([e.t, PART[T.part(e)]]); } while (c.bar === bar && ++guard < 5000);
		if (e.bar !== bar) {   // the last part of the bar was dropped (fewer beats now): that click already belongs to the next bar
			c = JSON.parse(JSON.stringify(cur)); ev = []; c.i = 0; c.list = null; c.f0 = 0; c.t0 = e.t; c.last = e.t; c.lastF = 0; c.bar = e.bar; c.bpm = e.bpm;
		}
		if (ev.length) segs.push({ t: 0, len: 1, bars: 1, ev: ev, play: 0, hush: 0, bar0: 0 });
		var list = T.bar(L).filter(function (x) { return x.lv; }).map(function (x) { return [x.f, PART[T.part(x)]]; }), t = c.t0, b = c.bar, bpm, k, len;
		while (true) {
			bpm = L.train ? T.trainBpm(L.train, b) : T.bpm(L.bpm); len = n * 60 / bpm;
			var ev2 = L.train && T.trainBars(L.train) !== Infinity && b < T.trainBars(L.train);
			k = ev2 ? Math.max(1, L.train.every) - b % Math.max(1, L.train.every) : 0;
			segs.push({ t: t, len: len, bars: k, ev: list, play: L.gap ? L.gap.play : 0, hush: L.gap ? L.gap.hush : 0, bar0: b });
			if (!k) break; t += k * len; b += k;
		}
		return { from: from, end: end || 0, segs: segs };
	};
	/* reads a plan like the phone does: next() gives {t, part} or null at the end */
	B.walk = function (plan) {
		var s = 0, bar = 0, i = 0;
		return { next: function () {
			for (var guard = 0; guard < 100000; guard++) {
				var g = plan.segs[s]; if (!g || !g.ev.length && !g.bars) return null;
				if (g.bars && bar >= g.bars) { s++; bar = 0; i = 0; continue; }
				if (i >= g.ev.length || g.hush > 0 && (g.bar0 + bar) % (g.play + g.hush) >= g.play) { bar++; i = 0; continue; }
				var e = g.ev[i++], t = g.t + (bar + e[0]) * g.len; if (t <= plan.from + 1e-6) continue; if (plan.end && t >= plan.end) return null; return { t: t, part: e[1] };
			} return null;
		} };
	};
	g.MESBeatPlan = B; if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof window !== "undefined" ? window : globalThis);
