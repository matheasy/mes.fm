/* node apps/upscale/big-test.js : the pure parts of big.js (PNG piece by piece, shrinking, plain enlargement) */
"use strict";
const B = require("./big.js"), zlib = require("zlib"); let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log("FAIL " + m, x === undefined ? "" : x); } };
/* a small PNG reader, only for filters 0, 1, 2 */
function unpng(b) {
	let p = 8, W, H, c, z = []; while (p < b.length) { const l = b.readUInt32BE(p), t = b.toString("latin1", p + 4, p + 8), d = b.subarray(p + 8, p + 8 + l); ok(b.readUInt32BE(p + 8 + l) === (zlib.crc32 ? zlib.crc32(b.subarray(p + 4, p + 8 + l)) : B.crc(b.subarray(p + 4, p + 8 + l))), "checksum of " + t); if (t === "IHDR") { W = d.readUInt32BE(0); H = d.readUInt32BE(4); c = d[9] === 6 ? 4 : 3; } if (t === "IDAT") z.push(d); p += l + 12; }
	const r = zlib.inflateSync(Buffer.concat(z)), L = W * c, o = new Uint8Array(L * H); for (let y = 0; y < H; y++) { const f = r[y * (L + 1)]; for (let i = 0; i < L; i++) o[y * L + i] = r[y * (L + 1) + 1 + i] + (f === 1 ? (i >= c ? o[y * L + i - c] : 0) : f === 2 ? (y ? o[(y - 1) * L + i] : 0) : 0); } return { W, H, c, o };
}
(async () => {
	for (const c of [3, 4]) { const W = 97, H = 61, px = new Uint8Array(W * H * c).map((_, i) => (i * 7 + (i >> 5) * 13) & 255), parts = [], P = B.png(W, H, c, b => { parts.push(Buffer.from(b)); }); for (let y = 0; y < H;) { const k = Math.min(H - y, 1 + (y % 9)); await P.rows(px.subarray(y * W * c, (y + k) * W * c), k); y += k; } await P.end(); const q = unpng(Buffer.concat(parts)); ok(q.W === W && q.H === H && q.c === c && !Buffer.compare(Buffer.from(q.o), Buffer.from(px)), "PNG comes back the same, " + c + " bytes a pixel"); }
	{ const P = B.png(4, 4, 3, () => {}); await P.rows(new Uint8Array(12), 1); let e = 0; await P.end().catch(() => e++); ok(e === 1, "missing rows are noticed"); await P.rows(new Uint8Array(60), 5).catch(() => e++); ok(e === 2, "too many rows are noticed"); P.abort(); }
	{ let e = ""; const P = B.png(300, 300, 3, b => { if (b.length > 40) throw new Error("the disk is full"); }); try { for (let y = 0; y < 300; y++) await P.rows(new Uint8Array(900).map(() => Math.random() * 256), 1); await P.end(); } catch (x) { e = x.message; } ok(e === "the disk is full", "an error while writing gets through", e); }
	/* shrinking: any cut into pieces gives the same, a flat colour stays flat, averages are right */
	for (const [w, h, W, H] of [[16, 16, 8, 8], [40, 28, 30, 21], [12, 12, 12, 12], [401, 303, 200, 151], [64, 64, 1, 1], [100, 40, 77, 31]]) {
		const px = new Uint8Array(w * h * 3).map((_, i) => (i * 31 + (i >> 7) * 17) & 255), go = async cut => { const o = []; const S = B.shrinker(w, h, W, H, (p, n) => { o.push(Buffer.from(p.slice(0, n * W * 3))); }); for (let y = 0; y < h;) { const k = Math.min(cut, h - y); await S.rows(px.subarray(y * w * 3, (y + k) * w * 3), k); y += k; } await S.end(); return Buffer.concat(o); };
		const a = await go(1), b = await go(7), c = await go(h); ok(a.length === W * H * 3 && !Buffer.compare(a, b) && !Buffer.compare(a, c), `shrink ${w}x${h} to ${W}x${H}: same in any pieces`, a.length);
		const mean = u => u.reduce((s, v) => s + v, 0) / u.length; ok(Math.abs(mean(a) - mean(px)) < 1.2, "brightness stays", [mean(a), mean(px)]);
		const F = []; const S = B.shrinker(w, h, W, H, p => { F.push(...p); }); await S.rows(new Uint8Array(w * h * 3).fill(200), h); ok(F.every(v => v === 200), "a flat colour stays flat", [Math.min(...F), Math.max(...F)]);
	}
	/* plain enlargement */
	{ const src = Uint8Array.from([255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 255, 9, 9, 9, 0]), rd = (y, k) => src.subarray(y * 8, (y + k) * 8), out = new Uint8ClampedArray(6 * 4), sq = B.plain(2, 2, 6, 6, rd, true); sq(0, out, 0); ok([...out.slice(0, 12)].join() === "255,0,0,255,255,0,0,255,255,0,0,255" && out[14] === 255, "squares stay sharp", out); sq(5, out, 0); ok(out[23] === 0 && out[1] === 255, "last row"); const sm = B.plain(2, 2, 6, 6, rd, false); sm(0, out, 0); ok(out[0] === 255 && out[20] === 0 && out[22] === 255 && out[8] > out[12], "smooth between the pixels", out); }
	{ const w = 50, h = 200, src = new Uint8Array(w * h * 4).map((_, i) => (i >> 2) % 251), rd = (y, k) => { if (y + k > h) throw new Error("read outside"); return src.subarray(y * w * 4, (y + k) * w * 4); }, pl = B.plain(w, h, 125, 500, rd, false), o = new Uint8ClampedArray(500); for (let y = 0; y < 500; y++) pl(y, o, 0); ok(true, "reads stay inside the picture"); }
	ok(B.limits(40000, 25000) && !B.limits(40000, 25001) && !B.limits(100001, 10), "limits");
	console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
})();
