/* node tool_apps_src/rec-sections-tests.js -- recording in sections: a pause, a redo, a delete and an undo never lose another section */
"use strict";
const S = require("./rec-sections/sections.js"); let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) ok++; else { bad++; console.log("FAIL " + n, x === undefined ? "" : JSON.stringify(x)); } };
const f = (v, n) => new Float32Array(n || 10).fill(v), out = T => { const r = T.result(); return r.secs.map(s => { const a = Array.from(r.pcm.subarray(s.from, s.to)); return [...new Set(a)].join("+") + "x" + a.length; }).join(" "); };
let T = S.take(100);
t("nothing yet", T.result().pcm.length === 0 && T.result().secs.length === 0); t("no empty sections", T.next() === false && T.secs.length === 1);
T.push(f(1)); T.pause(); T.push(f(1, 5)); T.next(); T.push(f(2)); T.next(); T.push(f(3));
t("three sections in order", out(T) === "1x15 2x10 3x10", out(T)); t("the pause is kept", T.result().pz.join() === "10", T.result().pz);
T.redo(); T.push(f(4, 7)); t("redo changes only its section", out(T) === "1x15 2x10 4x7", out(T));
T.undo(); t("undo brings the first try back", out(T) === "1x15 2x10 3x10", out(T)); T.push(f(9, 2)); t("sound after an undo goes to its own section", out(T) === "1x15 2x10 3x10 9x2", out(T));
T.drop(1); t("delete in the middle", out(T) === "1x15 3x10 9x2", out(T)); T.push(f(9, 1)); t("the running section goes on", out(T) === "1x15 3x10 9x3", out(T));
T.undo(); t("undo of a delete, same place", out(T) === "1x15 2x10 3x10 9x3", out(T)); T.push(f(9, 1)); t("still the same running section", out(T) === "1x15 2x10 3x10 9x4", out(T));
T.redo(0); T.push(f(5, 3)); T.next(); T.push(f(6, 4)); t("an older section again, then on at the end", out(T) === "5x3 2x10 3x10 9x4 6x4", out(T));
T.drop(T.at); T.push(f(7, 2)); t("deleting the running section starts an empty one", out(T) === "5x3 2x10 3x10 9x4 7x2", out(T));
T = S.take(100); T.push(f(1)); T.drop(0); t("deleting the only one", out(T) === "" && T.secs.length === 1); T.undo(); t("and back", out(T) === "1x10", out(T)); T.push(f(2)); t("new sound is not mixed in", out(T) === "1x10 2x10", out(T));
T = S.take(100); T.push(f(1)); T.redo(); T.undo(); T.push(f(2)); t("undo before anything new was said", out(T) === "1x10 2x10", out(T));
T = S.take(100); T.push(f(1)); T.redo(); T.push(f(2)); T.undo(); T.undo(); t("undo twice = the second try", out(T) === "2x10", out(T));
T = S.take(100); T.push(f(1)); T.next(); T.push(f(2)); T.redo(0); T.push(f(3)); T.drop(0); T.undo(); t("redo, delete, undo", out(T) === "3x10 2x10", out(T));
t("redo / delete of nothing", !S.take(1).redo() && !S.take(1).drop(0) && !S.take(1).undo());
T = S.take(100); T.push(f(1)); T.next(); T.push(f(2)); T.clear(); T.push(f(3)); t("start over", out(T) === "3x10"); T.undo(); t("start over, undone", out(T) === "1x10 2x10", out(T)); T.push(f(4)); t("and on in a section of its own", out(T) === "1x10 2x10 4x10", out(T));
// anything in any order: what is in the sections is exactly what was put in and not taken away
let seed = 7; const rnd = n => (seed = seed * 16807 % 2147483647) % n;
for (let round = 0; round < 300; round++) {
	const T = S.take(100); let v = 1; const all = {};
	for (let k = 0; k < 40; k++) {
		const others = () => T.secs.filter((s, i) => i !== T.at).map(s => s.ch.map(c => c[0]).join()).join("|"), w = rnd(7), i = rnd(T.secs.length);
		if (w < 3) { const b = others(); T.push(f(v++, 1 + rnd(5))); if (others() !== b) { t("push touches only the running section", false); break; } }
		else if (w === 3) T.next(); else if (w === 4) { const keep = T.secs.filter((s, j) => j !== i); T.redo(i); if (!keep.every(s => T.secs.includes(s))) t("redo keeps the others", false); }
		else if (w === 5) { const keep = T.secs.filter((s, j) => j !== i); T.drop(i); if (!keep.every(s => T.secs.includes(s))) t("drop keeps the others", false); }
		else { const keep = T.secs.slice(), g = T.gone && T.gone.now; T.undo(); if (!keep.every(s => s === g || !s.n || T.secs.includes(s))) t("undo keeps the others", false); }
		if (T.at < 0 || T.at >= T.secs.length) t("the running section exists", false);
	}
	const r = T.result(); if (r.pcm.length !== T.len() || r.secs.some((s, i) => s.to <= s.from || (i && s.from !== r.secs[i - 1].to))) t("result is whole", false);
}
t("300 random rounds", true);
// a recorder that can only start and stop (the phone app)
(async () => {
	let n = 0, open = false, removed = []; const zz = ms => new Promise(r => setTimeout(r, ms));
	const NR = { start: async () => { if (open) throw new Error("already running"); open = true; n++; }, stop: async () => { if (!open) throw new Error("not running"); open = false; const id = n; return { buf: id, discard: () => removed.push(id) }; }, level: async () => ({ db: -10 }) };
	const ev = [], C = await S.pieces(NR, { rate: 1000, decode: async b => f(b, 100), on: w => ev.push(w) });
	await zz(30); await C.pause(); t("paused = not recording", C.paused && !open); await zz(20); const s0 = C.secs(); await zz(20); t("the clock stands still", C.secs() === s0);
	await C.resume(); await zz(20); C.next(); C.next(); await C.redo(); await zz(20); await C.next(); await zz(15); await C.redo(0); await zz(15);
	const r = await C.stop(); t("not running after stop", !open); t("pieces: the newest first section, then the others", r.secs.length >= 2 && r.pcm[0] > r.pcm[r.pcm.length - 1], [r.secs, r.pcm[0]]); t("every file is removed at the end", removed.length === n, [removed.length, n]); t("events", ev[0] === "pause" && ev[ev.length - 1] === "stop", ev);
	const C2 = await S.pieces(NR, { rate: 1000, decode: async () => { throw new Error("unreadable"); } }); removed = []; await zz(10); let e = null; await C2.stop().catch(x => { e = x; }); t("an unreadable file is not thrown away", e && removed.length === 0);
	console.log(ok + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
})();
