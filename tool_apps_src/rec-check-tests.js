/* node tool_apps_src/rec-check-tests.js : the pure part of rec-check/check.js and "Listen" of rec-sections (cutting a file that has only its start and end, what is said about the sound) */
"use strict";
const C = require("./rec-check/check.js"), S = require("./rec-sections/sections.js"); let ok = 0, bad = 0;
const t = (m, c, x) => { if (c) ok++; else { bad++; console.log("FAIL " + m, x === undefined ? "" : x); } };
const box = (n, k) => { const b = new Uint8Array(8 + k); new DataView(b.buffer).setUint32(0, 8 + k); for (let i = 0; i < 4; i++) b[4 + i] = n.charCodeAt(i); return b; }, cat = (...l) => Uint8Array.from(l.flatMap(x => [...x]));
const init = cat(box("ftyp", 12), box("moov", 40)), piece = k => cat(box("moof", 20), box("mdat", k)), CL = [0x1f, 0x43, 0xb6, 0x75], webm = cat([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3], CL, [1, 2]);
t("mp4 header", C.headLen(cat(init, piece(9))) === init.length); t("mp4 header not whole yet", C.headLen(init) === -1); t("webm header", C.headLen(webm) === 7);
t("mp4 cut at a piece", C.cutAt(cat(box("mdat", 5), piece(3)), true) === 13); t("mp4 cut in the middle of a box", C.cutAt(cat([1, 2, 3, 250, 9, 9, 9, 9, 9], piece(3)), true) === -1); t("webm cut", C.cutAt(cat([9, 9, 0x1f, 0x43], CL), false) === 4);
t("loudness", C.verdict(.5) === "ok" && C.verdict(.01) === "low" && C.verdict(0) === "none");
const L = C.lines([{ name: "Microphone", peak: 0 }, { name: "Computer sound", peak: 0 }, { name: "Microphone", off: "not in the recording" }]); t("silent microphone is a warning", /say a few words/.test(L[0].t)); t("silent computer is normal", /normal/.test(L[1].t)); t("a missing source is told", /not in the recording/.test(L[2].t));
const f = (v, n) => new Float32Array(n).fill(v), T = S.take(100); T.push(f(1, 10)); T.push(f(2, 10)); T.next(); T.push(f(3, 10));
const flat = l => l.map(p => p.x[0] + "x" + p.n + "@" + p.from).join(" "); t("tail across sections", flat(T.tail(15)) === "2x5@5 3x10@0", flat(T.tail(15))); t("tail of everything", flat(T.tail(999)) === "1x10@0 2x10@0 3x10@0"); t("tail changes nothing", T.len() === 30);
const w = new DataView(S.wav(f(.5, 4), 48000)); t("wav", w.byteLength === 52 && w.getUint32(24, true) === 48000 && w.getInt16(44, true) === 16383);
(async () => {
	const pieces = Array.from({ length: 100 }, (_, i) => new Blob([i ? piece(i) : cat(init, piece(0))], { type: "video/mp4" })), R = C.ring(5000); pieces.forEach((b, i) => R.push(b, i * 1000));
	const b = new Uint8Array(await (await R.blob()).arrayBuffer()); t("ring: header, then only the end", C.headLen(b) === init.length && b.length < 1000 && b.length > 5 * 90, b.length);
	const R2 = C.ring(5000); R2.push(pieces[0], 0); t("ring: a short recording is whole", (await R2.blob()).size === pieces[0].size);
	console.log(ok + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
})();
