/* MES Converter: one picture at a time in a worker. Gets a drawable picture (ImageBitmap or VideoFrame), gives back the bytes of the new file.
 * Encoders: the browser's own for JPG / PNG, mozjpeg for small JPGs, libwebp and libavif as WebAssembly (jSquash), UPNG for PNGs with fewer colours, gifenc for GIF. */
import "/core.js";
const C = self.MESConvCore, fetch0 = self.fetch; let mods = {};
self.fetch = (u, o) => fetch0(u, o).then(r => r.status ? r : r.arrayBuffer().then(b => new Response(b, { status: 200, headers: { "Content-Type": "application/wasm" } })));   /* an iPhone answers the app's own files with status 0 */
const get = (k, f) => mods[k] || (mods[k] = f().catch(e => { delete mods[k]; throw e; }));
const wasm = (u, n) => get(u, async () => (await import(u)).default({ locateFile: () => u.replace(/[^\/]+$/, n) }));
const J = { quality: 75, baseline: false, arithmetic: false, progressive: true, optimize_coding: true, smoothing: 0, color_space: 3, quant_table: 3, trellis_multipass: false, trellis_opt_zero: false, trellis_opt_table: false, trellis_loops: 1, auto_subsample: true, chroma_subsample: 2, separate_chroma_quality: false, chroma_quality: 75 };
const W = { quality: 75, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 };
const A = { quality: 50, qualityAlpha: -1, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, speed: 7, subsample: 1, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8, lossless: false };
/* halving steps keep fine lines clean when a picture gets much smaller */
function draw(src, sw, sh, rot, w, h, bg) {
	const t = rot % 180 !== 0; let cw = t ? sh : sw, ch = t ? sw : sh, c = new OffscreenCanvas(cw, ch), one = cw < w * 2 || ch < h * 2; if (one) { cw = w; ch = h; c = new OffscreenCanvas(w, h); }
	let g = c.getContext("2d", { willReadFrequently: one }); g.imageSmoothingQuality = "high"; if (bg) { g.fillStyle = bg; g.fillRect(0, 0, cw, ch); } g.translate(cw / 2, ch / 2); g.rotate(rot * Math.PI / 180); g.drawImage(src, -(t ? ch : cw) / 2, -(t ? cw : ch) / 2, t ? ch : cw, t ? cw : ch);
	while (!one) { const nw = cw / 2 >= w ? Math.ceil(cw / 2) : w, nh = ch / 2 >= h ? Math.ceil(ch / 2) : h, n = new OffscreenCanvas(nw, nh), q = n.getContext("2d", { willReadFrequently: nw === w }); q.imageSmoothingQuality = "high"; q.drawImage(c, 0, 0, nw, nh); c.width = c.height = 1; c = n; cw = nw; ch = nh; one = cw === w && ch === h; } return c;
}
const toBlob = async (c, type, q) => new Uint8Array(await (await c.convertToBlob({ type, quality: q })).arrayBuffer());
const deflate = async u => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
function seeThrough(px) { for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return true; return false; }
async function encode(c, ext, o) {
	const w = c.width, h = c.height, px = () => c.getContext("2d").getImageData(0, 0, w, h);
	if (ext === "jpg") { if (!o.fine) return toBlob(c, "image/jpeg", o.q / 100); const m = await wasm("/vendor/mozjpeg/mozjpeg_enc.js", "mozjpeg_enc.wasm"), r = m.encode(px().data, w, h, Object.assign({}, J, { quality: o.q })); if (!r) throw new Error("The JPG could not be made."); return new Uint8Array(r); }
	if (ext === "webp") { if (!o.fine) { const b = await c.convertToBlob({ type: "image/webp", quality: o.q / 100 }); if (b.type === "image/webp") return new Uint8Array(await b.arrayBuffer()); } const m = await wasm("/vendor/webp/webp_enc_simd.js", "webp_enc_simd.wasm"), r = m.encode(px().data, w, h, Object.assign({}, W, { quality: o.q })); if (!r) throw new Error("The WebP could not be made (at most 16,383 pixels a side)."); return new Uint8Array(r); }
	if (ext === "avif") { const m = await wasm("/vendor/avif/avif_enc.js", "avif_enc.wasm"), r = m.encode(new Uint8Array(px().data.buffer), w, h, Object.assign({}, A, { quality: Math.round(o.q * 0.72), speed: w * h > 6e6 ? 8 : 7 })); if (!r) throw new Error("The AVIF could not be made."); return new Uint8Array(r); }
	if (ext === "png") { if (!o.col) return toBlob(c, "image/png"); const U = await get("upng", async () => (await import("/vendor/upng.mjs")).default); return new Uint8Array(U.encode([px().data.buffer], w, h, o.col)); }
	if (ext === "tif") { const d = px().data, al = seeThrough(d); return C.tiff(w, h, al, await deflate(al ? new Uint8Array(d.buffer) : C.rgb(d)), true); }
	if (ext === "bmp") return C.bmp(w, h, px().data);
	if (ext === "gif") { const G = await get("gif", () => import("/vendor/gifenc.esm.js")), d = px().data, al = seeThrough(d), f = al ? "rgba4444" : "rgb565", pal = G.quantize(d, 256, { format: f, oneBitAlpha: al }), ix = G.applyPalette(d, pal, f), e = G.GIFEncoder(), k = al ? pal.findIndex(p => p[3] === 0) : -1; e.writeFrame(ix, w, h, { palette: pal, transparent: k >= 0, transparentIndex: Math.max(0, k) }); e.finish(); return e.bytes(); }
	if (ext === "ico") { const l = []; for (const s of [16, 32, 48, 64, 128, 256]) { const n = new OffscreenCanvas(s, s), g = n.getContext("2d"), k = Math.min(s / w, s / h), a = Math.max(1, Math.round(w * k)), b = Math.max(1, Math.round(h * k)), st = draw(c, w, h, 0, a, b); g.drawImage(st, Math.round((s - a) / 2), Math.round((s - b) / 2)); l.push({ s, png: await toBlob(n, "image/png") }); } return C.ico(l); }
	throw new Error("Unknown kind of picture");
}
/* m: {src, sw, sh, rot, w, h, ext, o: {q, col, fine, kb, bg}, exif} -> {bytes, w, h, note} */
async function work(m) {
	const o = m.o, ext = m.ext, flat = /^(jpg|bmp|pdf)$/.test(ext); let w = m.w, h = m.h, note = "", c = draw(m.src, m.sw, m.sh, m.rot || 0, w, h, flat ? o.bg || "#ffffff" : null); if (m.src.close) m.src.close(); let u;
	const kind = ext === "pdf" ? "jpg" : ext;
	if (o.kb > 0 && /^(jpg|webp|avif|png)$/.test(kind)) {   /* at most so many KB: quality first, then fewer pixels */
		const max = o.kb * 1000 - (m.exif ? m.exif.length + 40 : 0); let best = null, base = c;
		for (let s = 0; s < 9 && !best; s++) {
			if (s) { w = Math.max(16, Math.round(m.w * Math.pow(0.8, s))); h = Math.max(16, Math.round(m.h * Math.pow(0.8, s))); c = draw(base, base.width, base.height, 0, w, h); }
			if (kind === "png") { for (const col of [256, 128, 64, 32]) { const x = await encode(c, "png", { col }); if (x.length <= max) { best = x; break; } u = x; } }
			else { const seen = {}, r = await C.search(async q => { const x = seen[q] = await encode(c, kind, { q, fine: true }); return x.length; }, max, s < 4 ? 42 : 25, 92, kind === "avif" ? 4 : 6); u = seen[r.q]; if (r.ok) best = u; }
		}
		u = best || u; if (!best) note = "It could not be made that small."; else if (w !== m.w) note = "Made smaller in pixels too: " + w + " × " + h;
	} else u = await encode(c, kind, o);
	if (ext === "pdf") u = m.raw ? u : C.pdf([{ w, h, jpg: u }]); else if (m.exif) u = C.addExif(u, m.exif, ext);
	c.width = c.height = 1; return { bytes: u, w, h, note };
}
onmessage = async e => { try { const r = await work(e.data); postMessage({ id: e.data.id, r }, [r.bytes.buffer]); } catch (x) { postMessage({ id: e.data.id, error: String(x && x.message || x) }); } };
postMessage({ ready: 1 });
