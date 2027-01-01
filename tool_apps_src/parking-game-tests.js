#!/usr/bin/env node
/* node tool_apps_src/parking-game-tests.js [--all]. Parking Game (mes.fm/parking-game): a driver that only presses the buttons a person has finishes every level.
   Without --all: bus and bean on all 400 levels at three difficulties, the other ten vehicles on a part of them. --all: 12 x 400 x 3 (about two minutes). */
"use strict";
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads"), os = require("os"), fs = require("fs"), path = require("path"), P = require("./parking-game/lib.js");
function play(n, car, hard) { const L = P.level(n, car, hard), G = P.start(L), D = P.Driver(G), hits = []; let i = 0; while (!G.done && !G.lost && i++ < 60 * 600) { P.step(G, D.keys(G)); for (const e of G.ev) if (e.t === "hit") hits.push(e.why); G.ev.length = 0; } return { done: !!G.done, stars: G.stars, lost: G.lost, hits, t: G.t, out: G.out, total: L.total }; }
if (!isMainThread) { for (const j of workerData) { const r = play(...j); if (!r.done || r.stars < 2 || (r.total && r.out !== r.total)) parentPort.postMessage({ j, r }); } parentPort.postMessage({ end: workerData.length }); }
else {
	let ok = 0, bad = 0; const T = (c, m) => { if (c) ok++; else { bad++; console.log("FAIL " + m); } }, LV = Array.from({ length: P.LEVELS }, (_, i) => i + 1), str = (L) => JSON.stringify(L, (k, v) => typeof v === "function" ? undefined : v);
	T(P.LEVELS === 400, "400 levels"); T(P.CARS.length === 12 && new Set(P.CARS.map((c) => c.id)).size === 12, "12 vehicles"); T(P.CARS.slice(1).every((c, i) => c.price >= P.CARS[i].price), "prices rise");
	for (const n of LV) { const L = P.level(n, "bus", 1); T(L.kind === (n % 2 ? "park" : "ride"), "level " + n + " takes its turn"); T(L.hearts > 0 && L.par > 0 && L.pay > 0 && L.name && L.how, "level " + n + " has everything"); }
	for (const n of [1, 2, 77, 158, 399, 400]) T(str(P.level(n, "van", 2)) === str(P.level(n, "van", 2)), "level " + n + " is the same every time");
	T(P.level(1, "bus", 1).name.toLowerCase().includes("parallel"), "the first level is parallel parking"); T(P.level(2, "bus", 1).total <= 4, "the second is a short ride");
	/* harder: rides get longer with more stops, hearts go down with the difficulty */
	const avg = (a, b, f) => { let s = 0, k = 0; for (let n = a; n <= b; n += 2) { s += f(P.level(n, "bus", 1)); k++; } return s / k; }; const st = [2, 102, 202, 302].map((a) => avg(a, a + 98, (L) => L.stops.length)), pp = [2, 102, 202, 302].map((a) => avg(a, a + 98, (L) => L.total)); T(st.every((v, i) => !i || v >= st[i - 1]) && st[3] > st[0], "more stops later " + st); T(pp[3] > pp[0], "more people later " + pp);
	T(P.level(5, "bus", 0).hearts > P.level(5, "bus", 1).hearts && P.level(5, "bus", 1).hearts > P.level(5, "bus", 2).hearts, "Hard has fewer hearts");
	/* people who do not steer, and people who press anything */
	for (const n of [1, 2, 9, 60, 151, 260, 399, 400]) { let s = n * 7919; const R = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, G = P.start(P.level(n, "bean", 1)); let k = {}, fine = true; for (let i = 0; i < 60 * 90; i++) { if (i % 24 === 0) k = { s: Math.floor(R() * 3) - 1, g: R() < .6, b: R() < .3 }; P.step(G, k); G.ev.length = 0; if (i % 2000 === 1999) P.reset(G); if (![G.x, G.z, G.h, G.v].every(Number.isFinite)) { fine = false; break; } } T(fine, "random buttons, level " + n); }
	{ const G = P.start(P.level(1, "bus", 2)); for (let i = 0; i < 60 * 240 && !G.lost; i++) { const f = i % 480 < 300; P.step(G, { s: f ? .5 : 0, g: f, b: !f }); G.ev.length = 0; } T(G.lost && !G.done, "driving into everything loses"); }
	{ let all = true; for (const c of P.CARS) for (const n of LV) { const L = P.level(n, c.id, 1); if (!(L.par < 400)) all = false; } T(all, "every level exists for every vehicle"); }
	const b = path.join(__dirname, "../mes.fm/parking-game/index.html"); if (fs.existsSync(b)) { const h = fs.readFileSync(b, "utf8"); for (const w of ["compact-nav", "TOOL-DARK", "MES-ASIDE", "page-wide", "panel-view.js"]) T(h.includes(w), "the built page has " + w); }
	const all = process.argv.includes("--all"), jobs = []; P.CARS.forEach((c, k) => { for (const h of [0, 1, 2]) for (const n of LV) if (all || k < 2 || (n + k * 3 + h * 5) % 16 < 2) jobs.push([n, c.id, h]); });
	const W = Math.max(2, Math.min(10, os.cpus().length - 2)), t0 = Date.now(); let left = W, played = 0, two = []; for (let i = 0; i < W; i++) { const w = new Worker(__filename, { workerData: jobs.filter((_, j) => j % W === i) }); w.on("error", (e) => { bad++; console.log("FAIL worker", e); process.exitCode = 1; }); w.on("message", (m) => { if (m.end) { played += m.end; if (!--left) end(); } else { T(false, "level " + m.j.join(" ") + " " + JSON.stringify(m.r)); } }); }
	function end() { T(played === jobs.length, "all played"); console.log((bad ? "FAILED " + bad : "All good") + ": " + ok + " checks, " + played + " levels driven to the end in " + Math.round((Date.now() - t0) / 1000) + " s"); process.exitCode = bad ? 1 : 0; }
}
