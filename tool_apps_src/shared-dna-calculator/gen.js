/* Writes data.js: node tool_apps_src/shared-dna-calculator/gen.js [families per relationship, default 20000] (about a minute, one worker per core up to 6). Same seed = same file. */
const { Worker, isMainThread, workerData, parentPort } = require("worker_threads"), fs = require("fs"), path = require("path");
const N = +(process.argv[2] || 20000);
function keys() { const o = []; for (let k = 1; k <= 7; k++) o.push({ a: k, b: 0, n: 1 }); for (let a = 1; a <= 6; a++) for (let b = a; b <= 7; b++) for (const n of [2, 1]) o.push({ a, b, n }); for (const sp of ["twin", "dc1", "dc2", "tq", "tw1"]) o.push({ sp }); return o; }
if (isMainThread) {
	const all = keys(), W = Math.min(6, Math.max(1, require("os").cpus().length - 2)), out = {}; let left = W;
	for (let w = 0; w < W; w++) new Worker(__filename, { workerData: { w, W, N } }).on("message", m => Object.assign(out, m)).on("exit", () => { if (--left) return; const S = require("./lib.js");
		fs.writeFileSync(path.join(__dirname, "data.js"), "/* written by gen.js (" + N.toLocaleString("en-US") + " simulated families per relationship); layout: see stats() in lib.js */\n(function (r) { var D = " + JSON.stringify(Object.fromEntries(all.map(r => [S.key(r), out[S.key(r)]]))) + ";\nif (typeof module !== \"undefined\" && module.exports) module.exports = D; else r.SD_DATA = D; })(typeof window !== \"undefined\" ? window : globalThis);\n"); console.log("data.js written:", all.length, "relationships"); });
} else {
	const S = require("./lib.js"), all = keys(), res = {};
	all.forEach((r, i) => { if (i % workerData.W !== workerData.w) return; let s = 1000 + i * 7919; const R = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
		const v = []; for (let k = 0; k < workerData.N; k++) v.push(S.simulate(r, R).m.cm); v.sort((x, y) => x - y); const q = p => Math.round(v[Math.min(v.length - 1, Math.floor(p * v.length))]), hit = v.filter(x => x > 0), h = {}; hit.forEach(x => { const b = Math.floor(Math.sqrt(x)); h[b] = (h[b] || 0) + 1; });
		const b = Object.keys(h).map(Number), lo = b.length ? Math.min(...b) : 0, hi = b.length ? Math.max(...b) : -1, H = []; for (let k = lo; k <= hi; k++) H.push(h[k] || 0);
		res[S.key(r)] = [Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10, q(.005), q(.25), q(.5), q(.75), q(.995), Math.round((1 - hit.length / v.length) * 1e4), lo].concat(H); });
	parentPort.postMessage(res);
}
