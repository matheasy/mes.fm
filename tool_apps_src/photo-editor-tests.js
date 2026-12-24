// node tool_apps_src/photo-editor-tests.js
const P = require("./photo-editor/lib.js"); const assert = require("assert"); let n = 0;
function t(name, f) { try { f(); n++; } catch (e) { console.log("FAIL " + name + ": " + e.message); process.exitCode = 1; } }
const px = (arr) => new Uint8ClampedArray(arr);
t("hex roundtrip", () => { assert.deepStrictEqual(P.hexToRgb("#ff8000"), [255, 128, 0]); assert.strictEqual(P.rgbToHex(255, 128, 0), "#ff8000"); assert.deepStrictEqual(P.hexToRgb("#f00"), [255, 0, 0]); });
t("hsl roundtrip", () => { for (const c of [[200, 30, 60], [10, 250, 90], [128, 128, 128], [255, 0, 0]]) { const h = P.rgbToHsl(...c), r = P.hslToRgb(...h); c.forEach((v, i) => assert(Math.abs(v - r[i]) < 1, c + " vs " + r)); } });
t("invert", () => { const d = px([10, 20, 30, 77]); P.invert(d); assert.deepStrictEqual(Array.from(d), [245, 235, 225, 77]); });
t("grayscale keeps alpha", () => { const d = px([255, 0, 0, 128]); P.grayscale(d); assert.strictEqual(d[0], d[1]); assert.strictEqual(d[3], 128); assert.strictEqual(d[0], 54); });
t("threshold", () => { const d = px([200, 200, 200, 255, 50, 50, 50, 255]); P.threshold(d, 128); assert.deepStrictEqual(Array.from(d), [255, 255, 255, 255, 0, 0, 0, 255]); });
t("levels identity", () => { const l = P.levelsLUT(0, 255, 1, 0, 255); for (let i = 0; i < 256; i++) assert.strictEqual(l[i], i); });
t("levels stretch", () => { const l = P.levelsLUT(50, 200, 1, 0, 255); assert.strictEqual(l[50], 0); assert.strictEqual(l[200], 255); assert.strictEqual(l[0], 0); assert.strictEqual(l[255], 255); });
t("levels gamma > 1 brightens", () => { const l = P.levelsLUT(0, 255, 2, 0, 255); assert(l[128] > 128 + 40); });
t("curve identity", () => { const l = P.curveLUT([[0, 0], [255, 255]]); for (let i = 0; i < 256; i += 15) assert(Math.abs(l[i] - i) <= 1); });
t("curve passes through points + monotone", () => { const l = P.curveLUT([[0, 0], [64, 40], [192, 220], [255, 255]]); assert.strictEqual(l[64], 40); assert.strictEqual(l[192], 220); for (let i = 1; i < 256; i++) assert(l[i] >= l[i - 1]); });
t("brightness", () => { const d = px([100, 100, 100, 255]); P.brightnessContrast(d, 20, 0); assert.strictEqual(d[0], 151); });
t("contrast mid stays", () => { const d = px([128, 128, 128, 255]); P.brightnessContrast(d, 0, 50); assert.strictEqual(d[0], 128); });
t("exposure +1 EV doubles", () => { const d = px([60, 60, 60, 255]); P.exposure(d, 1, 0, 1); assert.strictEqual(d[0], 120); });
t("hueSat 120 turns red to green", () => { const d = px([255, 0, 0, 255]); P.hueSat(d, 120, 0, 0); assert(d[1] > 250 && d[0] < 5); });
t("hueSat -100 gray", () => { const d = px([200, 50, 50, 255]); P.hueSat(d, 0, -100, 0); assert(Math.abs(d[0] - d[1]) < 1 && Math.abs(d[1] - d[2]) < 1); });
t("vibrance leaves gray", () => { const d = px([100, 100, 100, 255]); P.vibrance(d, 80); assert.strictEqual(d[0], 100); });
t("posterize 2", () => { const d = px([100, 200, 130, 255]); P.posterize(d, 2); assert.deepStrictEqual(Array.from(d), [0, 255, 255, 255]); });
t("blur keeps flat colour and alpha", () => { const w = 9, h = 9, d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 50; d[i + 1] = 100; d[i + 2] = 150; d[i + 3] = 255; } P.gaussianBlur(d, w, h, 6); assert.deepStrictEqual(Array.from(d.slice(0, 4)), [50, 100, 150, 255]); assert.deepStrictEqual(Array.from(d.slice(-4)), [50, 100, 150, 255]); });
t("blur preserves mean and spreads", () => { const w = 21, h = 21, d = new Uint8ClampedArray(w * h * 4); for (let i = 3; i < d.length; i += 4) d[i] = 255; const c = (10 * w + 10) * 4; d[c] = d[c + 1] = d[c + 2] = 255; const before = 255; P.gaussianBlur(d, w, h, 2); assert(d[c] < 120 && d[c] > 5, 'peak ' + d[c]); let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i]; assert(Math.abs(sum - before) < before * 0.1, "mean " + sum); });
t("blur transparent edge has no dark fringe", () => { const w = 16, h = 1, d = new Uint8ClampedArray(w * 4); for (let x = 0; x < 8; x++) { d[x * 4] = 255; d[x * 4 + 1] = 255; d[x * 4 + 2] = 255; d[x * 4 + 3] = 255; } P.gaussianBlur(d, w, h, 4); for (let x = 0; x < 12; x++) if (d[x * 4 + 3] > 30) assert(d[x * 4] > 240, "px " + x + " = " + d[x * 4]); });
t("unsharp raises edge contrast", () => { const w = 20, h = 1, d = new Uint8ClampedArray(w * 4); for (let x = 0; x < w; x++) { const v = x < 10 ? 80 : 160; d[x * 4] = d[x * 4 + 1] = d[x * 4 + 2] = v; d[x * 4 + 3] = 255; } P.unsharp(d, w, h, 150, 2, 0); assert(d[9 * 4] < 80 && d[10 * 4] > 160); });
t("noise reproducible", () => { const a = new Uint8ClampedArray(400).fill(128), b = new Uint8ClampedArray(400).fill(128); P.noise(a, 20, false, 7); P.noise(b, 20, false, 7); assert.deepStrictEqual(a, b); assert(a.some((v) => v !== 128)); });
t("pixelate blocks", () => { const w = 4, h = 4, d = new Uint8ClampedArray(w * h * 4); for (let p = 0; p < 16; p++) { d[p * 4] = p * 10; d[p * 4 + 3] = 255; } P.pixelate(d, w, h, 4); for (let p = 1; p < 16; p++) assert.strictEqual(d[p * 4], d[0]); });
t("vignette darkens corners only", () => { const w = 21, h = 21, d = new Uint8ClampedArray(w * h * 4).fill(200); P.vignette(d, w, h, 100, 20, 60); assert.strictEqual(d[(10 * w + 10) * 4], 200); assert(d[0] < 100); });
t("flood contiguous", () => { const w = 6, h = 3, d = new Uint8ClampedArray(w * h * 4); for (let p = 0; p < w * h; p++) { const col = p % w; const v = (col === 2 || col === 5) ? 255 : 0; d[p * 4] = v; d[p * 4 + 3] = 255; }
	const m = P.floodMask(d, w, h, 0, 0, 10, true); let cnt = 0; m.forEach((v) => { if (v) cnt++; }); assert.strictEqual(cnt, 6); const a = P.floodMask(d, w, h, 0, 0, 10, false); cnt = 0; a.forEach((v) => { if (v) cnt++; }); assert.strictEqual(cnt, 12); });
t("flood tolerance", () => { const d = new Uint8ClampedArray([100, 0, 0, 255, 110, 0, 0, 255, 160, 0, 0, 255]); const m = P.floodMask(d, 3, 1, 0, 0, 15, true); assert.deepStrictEqual(Array.from(m), [255, 255, 0]); });
t("grow/shrink", () => { const w = 9, h = 9, m = new Uint8Array(w * h); m[4 * w + 4] = 255; const g = P.growShrinkMask(m, w, h, 1, true); let c = 0; g.forEach((v) => { if (v) c++; }); assert.strictEqual(c, 9); const s = P.growShrinkMask(g, w, h, 1, false); c = 0; s.forEach((v) => { if (v) c++; }); assert.strictEqual(c, 1); });
t("feather", () => { const w = 20, h = 20, m = new Uint8Array(w * h); for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) m[y * w + x] = 255; const f = P.featherMask(m, w, h, 6); assert(f[10 * w + 4] > 0 && f[10 * w + 4] < 255); assert(f[0] <= 2); });
t("bounds", () => { const w = 5, h = 5, m = new Uint8Array(w * h); m[1 * w + 2] = 1; m[3 * w + 3] = 1; assert.deepStrictEqual(P.maskBounds(m, w, h), { x: 2, y: 1, w: 2, h: 3 }); assert.strictEqual(P.maskBounds(new Uint8Array(4), 2, 2), null); });
t("blendByMask", () => { const b = px([0, 0, 0, 255, 0, 0, 0, 255]), a = px([200, 200, 200, 255, 200, 200, 200, 255]); P.blendByMask(b, a, new Uint8Array([0, 255])); assert.strictEqual(a[0], 0); assert.strictEqual(a[4], 200); });
t("autoLevels", () => { const h = new Uint32Array(256); for (let i = 40; i <= 200; i++) h[i] = 100; const r = P.autoLevels(h, 0.005); assert(r.black >= 40 && r.black < 50 && r.white <= 200 && r.white > 190); });
t("convolve identity", () => { const w = 3, h = 3, d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i++) d[i] = (i * 7) % 256; const c = new Uint8ClampedArray(d); P.convolve(d, w, h, [0, 0, 0, 0, 1, 0, 0, 0, 0], 1, 0); for (let i = 0; i < d.length; i++) if (i % 4 !== 3) assert.strictEqual(d[i], c[i]); });
console.log(n + " photo-editor pixel checks passed");

// where a layer came from (Files and folders dialog), side-panel width
t("describeSource: every kind", () => {
	const d = P.describeSource;
	assert.strictEqual(d(null).how, "made"); assert.strictEqual(d(undefined).text, "Made in the editor"); assert.strictEqual(d({ how: "nonsense" }).how, "made");
	assert.strictEqual(d({ how: "open", file: "photo.jpg", bytes: 2516582 }).text, "Opened from a file: photo.jpg (2.4 MB)");
	assert.strictEqual(d({ how: "drop", file: "a.png", bytes: 900 }).text, "Dropped onto the editor: a.png (900 B)");
	assert.strictEqual(d({ how: "folder", dir: "Pics", file: "cat.webp", bytes: 20480 }).text, "From a folder on this computer: Pics/cat.webp (20 KB)");
	assert.strictEqual(d({ how: "folder-ro", path: "Pics/2024/cat.png" }).where, "Pics/2024/cat.png"); assert.strictEqual(d({ how: "folder-ro", dir: "Pics", file: "x.png" }).where, "Pics/x.png");
	assert.strictEqual(d({ how: "paste" }).text, "Pasted from the clipboard"); assert.strictEqual(d({ how: "paste", clip: "editor" }).label, "Pasted (copied inside the editor)");
	assert.strictEqual(d({ how: "psd", file: "design.psd" }).text, "From a Photoshop file: design.psd"); assert.strictEqual(d({ how: "xcf", file: "thumb.xcf", bytes: 2048 }).text, "From a GIMP file: thumb.xcf (2.0 KB)"); assert.strictEqual(d({ how: "project", file: "thumb.mesproj" }).where, "thumb.mesproj");
	assert.strictEqual(d({ how: "merge", from: ["A", "B", "C", "D", "E"] }).where, "A, B, C and 2 more"); assert.strictEqual(d({ how: "merge", from: ["A", "B"] }).text, "Merged from layers: A, B");
	assert.strictEqual(d({ how: "open", file: "p.jpg", copy: true, ai: ["background removed", "upscaled 2×"] }).text, "Opened from a file: p.jpg, duplicated · then AI: background removed, upscaled 2×");
	assert.strictEqual(d({ how: "made", ai: ["object erased"] }).text, "Made in the editor · then AI: object erased");
	assert.strictEqual(P.bytesText(0), "0 B"); assert.strictEqual(P.bytesText(1536), "1.5 KB"); assert.strictEqual(P.bytesText(52428800), "50 MB");
});
t("panelClamp: 12-48 em, leaves the picture 240 px", () => {
	assert.strictEqual(P.panelClamp(17.5, 1400, 60, 13), 17.5); assert.strictEqual(P.panelClamp(5, 1400, 60, 13), 12); assert.strictEqual(P.panelClamp(99, 4000, 60, 13), 48);
	assert.strictEqual(P.panelClamp(40, 800, 60, 13), Math.round((800 - 60 - 240) / 13 * 100) / 100);   // 38.46 em: the picture keeps 240 px
	assert.strictEqual(P.panelClamp(30, 300, 60, 13), 12);   // tiny editor: never below the minimum
	assert.strictEqual(P.panelClamp(NaN, 1400, 60, 13), 17.5); assert.strictEqual(P.panelClamp(20, 1400, 60, 0), 20);
});
t("panelKey: arrows follow the grip, Shift = 4 em", () => {
	assert.deepStrictEqual(P.panelKey("ArrowLeft", false, false), { d: 1 }); assert.deepStrictEqual(P.panelKey("ArrowRight", false, false), { d: -1 });   // panels on the right: grip to the left = wider
	assert.deepStrictEqual(P.panelKey("ArrowRight", true, true), { d: 4 }); assert.deepStrictEqual(P.panelKey("ArrowLeft", false, true), { d: -1 });       // panels on the left
	assert.deepStrictEqual(P.panelKey("Home"), { to: "min" }); assert.deepStrictEqual(P.panelKey("End"), { to: "max" }); assert.deepStrictEqual(P.panelKey("Enter"), { to: "reset" }); assert.strictEqual(P.panelKey("a"), null);
});

// Move tool: multi-selection box, rubber band, snapping
t("unionBox / boxesTouch / rectFrom", () => {
	assert.deepStrictEqual(P.unionBox([{ x: 10, y: 20, w: 30, h: 10 }, null, { x: -5, y: 25, w: 10, h: 40 }]), { x: -5, y: 20, w: 45, h: 45 }); assert.strictEqual(P.unionBox([]), null);
	assert.ok(P.boxesTouch({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 5, w: 5, h: 5 })); assert.ok(!P.boxesTouch({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 0, w: 5, h: 5 }));
	assert.deepStrictEqual(P.rectFrom(30, 5, 10, 25), { x: 10, y: 5, w: 20, h: 20 });
});
t("snapBox: canvas edges + centre, other layers, threshold, guides", () => {
	const tg = P.snapTargets(1280, 720, [{ x: 400, y: 100, w: 200, h: 50 }]);
	let r = P.snapBox({ x: 4, y: 300, w: 100, h: 40 }, tg, 6); assert.strictEqual(r.dx, -4); assert.strictEqual(r.dy, 0); assert.deepStrictEqual(r.gx, [{ p: 0, k: "c" }]); assert.deepStrictEqual(r.gy, []);
	r = P.snapBox({ x: 587, y: 300, w: 100, h: 40 }, tg, 6); assert.strictEqual(r.dx, 3); assert.ok(r.gx.some((g) => g.p === 640 && g.k === "c"));    // centre 637 -> canvas centre 640 (beats the layer's right edge 600: farther)
	r = P.snapBox({ x: 603, y: 152, w: 50, h: 30 }, tg, 6); assert.strictEqual(r.dx, -3); assert.strictEqual(r.dy, -2); assert.deepStrictEqual(r.gx, [{ p: 600, k: "l" }]); assert.deepStrictEqual(r.gy, [{ p: 150, k: "l" }]);
	r = P.snapBox({ x: 620, y: 300, w: 10, h: 10 }, tg, 6); assert.strictEqual(r.dx, 0); assert.strictEqual(r.dy, 0);
	r = P.snapBox({ x: 1180, y: 690, w: 98, h: 31 }, tg, 6); assert.strictEqual(r.dx, 2); assert.strictEqual(r.dy, -1); assert.deepStrictEqual(r.gy, [{ p: 720, k: "c" }]);
	const tie = P.snapAxis([100], [{ p: 103, k: "l" }, { p: 97, k: "c" }], 6); assert.strictEqual(tie.k, "c");
	assert.strictEqual(P.snapTargets(null, null, []).x.length, 0);
});
t("linSolve + scaleAbout (resize snapping)", () => {
	// right edge of a box anchored at x=100: edge = 100 + 50 * f; which f puts it on 300?
	assert.strictEqual(P.linSolve(1, 150, 2, 200, 300), 4); assert.strictEqual(P.linSolve(1, 5, 2, 5, 9), null);
	assert.strictEqual(P.scaleAbout(150, 100, 2), 200); assert.strictEqual(P.scaleAbout(50, 100, 0.5), 75);
});
// Text editor: wrapping with offsets, caret positions
const mono = (s) => s.length * 10;
t("wrapLines: offsets match the string, same lines as the old wrapper", () => {
	const s = "Fetzer 2.0 is here\nsecond", L = P.wrapLines(s, 100, mono);
	assert.deepStrictEqual(L.map((l) => l.text), ["Fetzer 2.0", "is here", "second"]); L.forEach((l) => assert.strictEqual(s.slice(l.start, l.end), l.text));
	const long = P.wrapLines("abcdefghijklmnop", 50, mono); assert.deepStrictEqual(long.map((l) => l.text), ["abcde", "fghij", "klmno", "p"]); assert.deepStrictEqual(long.map((l) => l.start), [0, 5, 10, 15]);
	assert.deepStrictEqual(P.wrapLines("", 50, mono), [{ text: "", start: 0, end: 0 }]); assert.deepStrictEqual(P.wrapLines("a\n\nb", 50, mono).map((l) => l.start), [0, 2, 3]);
	const sp = "one two three four", W = P.wrapLines(sp, 85, mono); W.forEach((l) => assert.strictEqual(sp.slice(l.start, l.end), l.text)); assert.deepStrictEqual(W.map((l) => l.text), ["one two", "three", "four"]);
});
t("caretLine / hitInLine / wordAt", () => {
	const L = P.wrapLines("Fetzer 2.0 is here", 100, mono);
	assert.deepStrictEqual(P.caretLine(L, 0), { line: 0, k: 0 }); assert.deepStrictEqual(P.caretLine(L, 10), { line: 0, k: 10 }); assert.deepStrictEqual(P.caretLine(L, 11), { line: 1, k: 0 }); assert.deepStrictEqual(P.caretLine(L, 18), { line: 1, k: 7 });
	assert.strictEqual(P.hitInLine(L[0], 34, mono), 3); assert.strictEqual(P.hitInLine(L[0], 999, mono), 10); assert.strictEqual(P.hitInLine(L[1], 26, mono), 14);
	assert.deepStrictEqual(P.wordAt("Fetzer 2.0 is", 2), [0, 6]); assert.deepStrictEqual(P.wordAt("Fetzer 2.0 is", 6), [0, 6]); assert.deepStrictEqual(P.wordAt("a  b", 2), [2, 2]); assert.deepStrictEqual(P.wordAt("Fetzer 2.0", 8), [7, 10]); assert.deepStrictEqual(P.wordAt("Hi Fetzer, yes", 5), [3, 9]); assert.deepStrictEqual(P.wordAt("Hi Fetzer, yes", 9), [3, 9]);
});

// GIMP (.xcf) writer: structure checked with a tiny reader (and, once, against the independent Python `gimpformats` reader)
t("xcf: header, layer list, tiles", () => {
	const X = require("./photo-editor/xcf.js"), mk = (w, h, c) => { const d = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) d.set(c, i * 4); return d; };
	const b = X.write({ w: 150, h: 90, layers: [{ name: "Bottom", x: 0, y: 0, w: 150, h: 90, data: mk(150, 90, [1, 2, 3, 255]), opacity: 1 }, { name: "Top é", x: 20, y: 10, w: 70, h: 100, data: mk(70, 100, [9, 8, 7, 200]), opacity: 0.5, mode: 3 }] });
	const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (o) => dv.getUint32(o);
	assert.strictEqual(String.fromCharCode(...b.slice(0, 13)), "gimp xcf file"); assert.strictEqual(u32(14), 150); assert.strictEqual(u32(18), 90);
	let o = 26; for (;;) { const id = u32(o), len = u32(o + 4); o += 8 + len; if (id === 0) break; }
	const p0 = u32(o), p1 = u32(o + 4); assert.ok(p0 > 0 && p1 > 0 && u32(o + 8) === 0);
	const name = (off) => { const L = u32(off + 12); return String.fromCharCode(...b.slice(off + 16, off + 16 + L - 1)); };
	assert.strictEqual(u32(p0), 70); assert.strictEqual(u32(p0 + 4), 100); assert.ok(/^Top/.test(name(p0))); assert.strictEqual(u32(p1), 150); assert.strictEqual(name(p1), "Bottom");   // top-first
});

// GIMP (.xcf) reader: round trip through the writer, hand-made v3 / v11 files (RLE, zlib, groups, masks), and real GIMP 3.2 files in photo-editor/xcf-fixtures/
{
	const X = require("./photo-editor/xcf.js"), fs = require("fs"), zlib = require("zlib"), path = require("path"), FIX = path.join(__dirname, "photo-editor", "xcf-fixtures");
	const fx = (f) => X.read(fs.readFileSync(path.join(FIX, f))), at = (L, x, y) => Array.from(L.data.slice((y * L.w + x) * 4, (y * L.w + x) * 4 + 4));
	const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
	t("xcf read: writer round trip (v0, 32-bit pointers, uncompressed, several tiles)", () => {
		const W = 130, H = 70, d = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set([x, y * 3, (x + y) & 255, x % 5 ? 255 : 90], (y * W + x) * 4);
		const top = new Uint8Array(20 * 10 * 4).fill(200);
		const b = X.write({ w: 140, h: 80, layers: [{ name: "Bottom ü", x: 3, y: -4, w: W, h: H, data: d, opacity: 1, visible: true, mode: 0 }, { name: "Top", x: 100, y: 70, w: 20, h: 10, data: top, opacity: 0.5, visible: false, mode: X.MODES.multiply }] });
		const r = X.read(b); assert.strictEqual(r.version, 0); assert.strictEqual(r.w, 140); assert.strictEqual(r.compression, "none"); assert.strictEqual(r.layers.length, 2);
		const [T, B] = r.layers; assert.strictEqual(B.name, "Bottom ü"); assert.deepStrictEqual([B.x, B.y, B.w, B.h], [3, -4, W, H]); assert.deepStrictEqual(Array.from(B.data), Array.from(d));
		assert.strictEqual(T.visible, false); assert.ok(Math.abs(T.opacity - 0.5) < 0.003); assert.strictEqual(T.blend, "multiply"); assert.deepStrictEqual(at(T, 19, 9), [200, 200, 200, 200]);
	});
	// a small XCF builder for cases GIMP 3 no longer writes: v3 (32-bit pointers) with RLE, groups via PROP_ITEM_PATH, a mask, a grey and an indexed image
	function build(o) {
		const v = o.version, wide = v >= 11, out = []; let n = 0; const push = (a) => { for (const x of a) out.push(x & 255); };
		const u32 = (x) => [x >>> 24, x >>> 16, x >>> 8, x], ptrB = (x) => wide ? [0, 0, 0, 0].concat(u32(x)) : u32(x), str = (s) => { const e = Array.from(Buffer.from(s + "\0")); return u32(e.length).concat(e); };
		const prop = (id, pl) => u32(id).concat(u32(pl.length), pl);
		const rle = (bytes, bpp) => { const r = []; const np = bytes.length / bpp; for (let c = 0; c < bpp; c++) { const plane = []; for (let i = 0; i < np; i++) plane.push(bytes[i * bpp + c]); for (let i = 0; i < np;) { let k = 1; while (i + k < np && plane[i + k] === plane[i] && k < 127) k++; if (k >= 3) { r.push(k - 1, plane[i]); i += k; } else { const m = Math.min(127, np - i); r.push(256 - m, ...plane.slice(i, i + m)); i += m; } } } return r; };
		const enc = (bytes, bpp) => o.comp === 2 ? Array.from(zlib.deflateSync(Buffer.from(bytes))) : o.comp === 1 ? rle(bytes, bpp) : Array.from(bytes);
		const blocks = []; // [{bytes, patches: [[offsetInBlock, blockIndex]]}] laid out sequentially
		const hdr = Array.from(Buffer.from("gimp xcf " + (v === 0 ? "file" : "v" + String(v).padStart(3, "0")) + "\0")).concat(u32(o.w), u32(o.h), u32(o.base || 0));
		if (v >= 4) hdr.push(...u32(o.precision || 150));
		hdr.push(...prop(17, [o.comp]));
		if (o.cmap) hdr.push(...u32(1), ...u32(o.cmap.length / 3 + 4), ...u32(o.cmap.length / 3), ...o.cmap);   // the old, wrong length word
		hdr.push(...u32(0), ...u32(0));
		// layout: header + layer ptrs, then each layer: struct, hierarchy, level, tiles (one tile per layer: layers <= 64 px), mask likewise
		let parts = [hdr]; const ptrSize = wide ? 8 : 4; let offset = hdr.length + (o.layers.length + 2) * ptrSize; const lptr = [];
		const chunks = [];
		for (const L of o.layers) {
			lptr.push(offset);
			const props = [].concat(prop(15, u32(L.x || 0).concat(u32(L.y || 0))), prop(6, u32(L.op == null ? 255 : L.op)), L.group ? prop(29, []) : [], L.path ? prop(30, [].concat(...L.path.map(u32))) : [], u32(0), u32(0));
			const head = u32(L.w).concat(u32(L.h), u32(L.type), str(L.name), props); const hptrAt = head.length; const after = head.length + ptrSize * 2;
			let block = head.concat(ptrB(0), ptrB(0));
			const pix = (bytes, bpp, w, h) => { const hp = offset + block.length; const tile = enc(bytes, bpp); const lvl = offset + block.length + 12 + ptrSize * 2; block = block.concat(u32(w), u32(h), u32(bpp), ptrB(lvl), ptrB(0)); const tp = offset + block.length + 8 + ptrSize * 2; block = block.concat(u32(w), u32(h), ptrB(tp), ptrB(0), tile); return hp; };
			const hp = pix(L.bytes, L.bpp, L.w, L.h); block.splice(hptrAt, ptrSize, ...ptrB(hp));
			if (L.mask) { const mp = offset + block.length; block = block.concat(u32(L.w), u32(L.h), str("mask"), u32(0), u32(0)); const hpAt = block.length; block = block.concat(ptrB(0)); const mh = pix(L.mask, 1, L.w, L.h); block.splice(hpAt, ptrSize, ...ptrB(mh)); block.splice(hptrAt + ptrSize, ptrSize, ...ptrB(mp)); }
			void after; chunks.push(block); offset += block.length;
		}
		parts.push([].concat(...lptr.map(ptrB), ptrB(0), ptrB(0)));
		for (const c of chunks) parts.push(c);
		const all = [].concat(...parts); return new Uint8Array(all);
	}
	const solid = (w, h, px) => { const a = []; for (let i = 0; i < w * h; i++) a.push(...px); return a; };
	for (const [v, comp] of [[3, 1], [3, 2], [11, 0], [11, 1]]) t("xcf read: hand-made v" + v + " " + ["none", "RLE", "zlib"][comp] + ", groups + mask", () => {
		const mask = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 10; x++) mask.push(x < 5 ? 255 : 0);
		const b = build({ version: v, comp, w: 40, h: 30, layers: [
			{ name: "G", type: 1, w: 1, h: 1, bpp: 4, bytes: [0, 0, 0, 0], group: true, op: 128 },
			{ name: "Kid", type: 1, w: 10, h: 8, x: 5, y: 6, bpp: 4, bytes: solid(10, 8, [1, 2, 3, 255]), path: [0, 0], mask },
			{ name: "Bg", type: 0, w: 40, h: 30, bpp: 3, bytes: solid(40, 30, [9, 8, 7]) }] });
		const r = X.read(b); assert.strictEqual(r.version, v); assert.deepStrictEqual(r.notes, []);
		const [G, K, B] = r.layers; assert.ok(G.group); assert.ok(Math.abs(G.opacity - 128 / 255) < 1e-6); assert.strictEqual(K.parent, 0); assert.strictEqual(B.parent, -1);
		assert.deepStrictEqual(at(K, 9, 7), [1, 2, 3, 255]); assert.deepStrictEqual([K.x, K.y], [5, 6]); assert.strictEqual(K.mask.data[0], 255); assert.strictEqual(K.mask.data[9], 0);
		assert.deepStrictEqual(at(B, 39, 29), [9, 8, 7, 255]);
	});
	t("xcf read: hand-made grey and indexed (colour map with the old wrong length)", () => {
		const g = X.read(build({ version: 3, comp: 1, base: 1, w: 4, h: 4, layers: [{ name: "g", type: 3, w: 4, h: 4, bpp: 2, bytes: solid(4, 4, [77, 200]) }] }));
		assert.deepStrictEqual(at(g.layers[0], 3, 3), [77, 77, 77, 200]);
		const ix = X.read(build({ version: 3, comp: 0, base: 2, w: 3, h: 1, cmap: [255, 0, 0, 0, 255, 0], layers: [{ name: "i", type: 5, w: 3, h: 1, bpp: 2, bytes: [1, 255, 0, 255, 1, 0] }] }));
		assert.deepStrictEqual(Array.from(ix.layers[0].data), [0, 255, 0, 255, 255, 0, 0, 255, 0, 255, 0, 0]);
	});
	t("xcf read: bad input gives a clear error, a broken layer only a note", () => {
		assert.throws(() => X.read(new Uint8Array(40)), /not a GIMP/); assert.throws(() => X.read(new Uint8Array([0x1f, 0x8b].concat(Array(40).fill(0)))), /not a GIMP|gz/);
		const b = X.write({ w: 70, h: 70, layers: [{ name: "A", x: 0, y: 0, w: 70, h: 70, data: new Uint8Array(70 * 70 * 4).fill(9), opacity: 1, visible: true, mode: 0 }] });
		const r = X.read(b.slice(0, b.length - 100)); assert.strictEqual(r.layers.length, 0); assert.ok(/could not be read/.test(r.notes[0]));
	});
	t("xcf read: GIMP 3.2, 8-bit RGB, RLE and zlib: groups, masks, offsets, opacity, mode, text", () => {
		for (const f of ["full-rgb8-rle.xcf", "full-rgb8-zlib.xcf"]) {
			const r = fx(f); assert.strictEqual(r.compression, f.indexOf("zlib") > 0 ? "zlib" : "RLE"); assert.strictEqual(r.version, 19);
			assert.deepStrictEqual(r.layers.map((L) => L.name), ["Hello XCF", "Outer", "Inner", "Deep", "Shallow", "Masked", "Hidden", "Offset", "Background"]);
			const by = {}; r.layers.forEach((L) => { by[L.name] = L; });
			assert.strictEqual(by["Hello XCF"].text, "Hello XCF"); assert.deepStrictEqual(r.notes, ["Text layers became pixels, named after their text (Hello XCF)"]); assert.ok(by.Outer.group && by.Inner.group); assert.strictEqual(by.Inner.parent, 1); assert.strictEqual(by.Deep.parent, 2); assert.strictEqual(by.Shallow.parent, 1); assert.strictEqual(by.Masked.parent, -1);
			assert.ok(Math.abs(by.Outer.opacity - 0.8) < 1e-6); assert.ok(Math.abs(by.Shallow.opacity - 0.5) < 1e-6);
			const O = by.Offset; assert.deepStrictEqual([O.x, O.y, O.w, O.h], [-10, 30, 80, 50]); assert.ok(Math.abs(O.opacity - 0.6) < 1e-6); assert.strictEqual(O.blend, "multiply");
			for (const [x, y] of [[0, 0], [1, 1], [70, 45], [79, 49], [64, 3]]) assert.deepStrictEqual(at(O, x, y), [(x * 3) & 255, (y * 5) & 255, 77, (x + y) % 7 ? 255 : 0]);
			const B = by.Background; for (const [x, y] of [[0, 0], [99, 69], [64, 64], [63, 65]]) assert.deepStrictEqual(at(B, x, y), [(x * 2) & 255, (y * 3) & 255, 128, 255]);
			assert.strictEqual(by.Hidden.visible, false); const M = by.Masked.mask; assert.strictEqual(M.data[49], 255); assert.strictEqual(M.data[50], 0); assert.strictEqual(M.data[69 * 100 + 10], 255);
			// zlib tiles decoded by node's zlib give the same pixels
			if (f.indexOf("zlib") > 0) { const r2 = X.read(fs.readFileSync(path.join(FIX, f)), { inflate: (u, p) => new Uint8Array(zlib.inflateSync(Buffer.from(u.buffer, u.byteOffset + p, u.length - p))) }); r2.layers.forEach((L, i) => { if (L.data) assert.deepStrictEqual(Array.from(L.data), Array.from(r.layers[i].data)); }); }
		}
	});
	t("xcf read: GIMP 3.2 high bit depth (16/32-bit integer, half / float / double, linear and gamma) gives the 8-bit values", () => {
		for (const f of ["small-u16-linear-rle.xcf", "small-u32-gamma-rle.xcf", "small-half-gamma-rle.xcf", "small-half-linear-zlib.xcf", "small-float-linear-rle.xcf", "small-double-gamma-rle.xcf"]) {
			const r = fx(f), [T, B] = r.layers; assert.deepStrictEqual(r.notes, [], f);
			for (const [x, y] of [[0, 0], [1, 1], [65, 39], [64, 10], [30, 20]]) assert.ok(near(at(B, x, y), [x * 3, y * 6, 200, 255], 1), f + " bg " + x + "," + y + " = " + at(B, x, y));
			assert.ok(near(at(T, 0, 0), [250, 128, 10, 255], 1), f + " top"); assert.ok(near(at(T, 29, 19), [250, 128, 10, 100], 1), f + " top alpha " + at(T, 29, 19));
			assert.deepStrictEqual([T.x, T.y], [40, -5]); assert.ok(Math.abs(T.opacity - 0.75) < 1e-6); assert.strictEqual(T.mask.data[0], 0); assert.strictEqual(T.mask.data[5 * 30], 255);
		}
		const l8 = fx("small-u8-linear-rle.xcf"); assert.ok(near(at(l8.layers[1], 65, 39), [195, 234, 200, 255], 3));
	});
	t("xcf read: GIMP 3.2 grayscale 8/16-bit, indexed, legacy mode, live filter note", () => {
		for (const f of ["small-gray8-rle.xcf", "small-gray16-rle.xcf"]) { const r = fx(f); assert.strictEqual(r.base, "Grayscale"); const p = at(r.layers[0], 0, 0); assert.ok(p[0] === p[1] && p[1] === p[2] && Math.abs(p[0] - 163) <= 2 && p[3] === 255, f + " " + p); }
		const ix = fx("small-indexed-rle.xcf"); assert.strictEqual(ix.base, "Indexed"); assert.ok(near(at(ix.layers[0], 0, 0), [250, 128, 10, 255], 4)); assert.ok(near(at(ix.layers[1], 65, 39), [195, 234, 200, 255], 30));
		const pl = fx("plain-rgb8-rle.xcf"); assert.strictEqual(pl.layers[0].blend, "screen"); assert.deepStrictEqual(at(pl.layers[0], 0, 0), [10, 200, 90, 128]);
		const lo = fx("lossy-rgb8-rle.xcf"); assert.strictEqual(lo.version, 23); assert.strictEqual(lo.layers[0].mask, null); assert.ok(lo.layers[0].maskOff); assert.strictEqual(lo.layers[2].parent, 1); assert.strictEqual(lo.layers[3].blend, null); assert.strictEqual(lo.layers[4].blend, null);
		assert.deepStrictEqual(lo.notes, ["Disabled layer masks were left out (Mask off)", "Masks on layer groups are not supported: left out (Masked group)", "Group blend modes are not supported: groups are drawn as pass-through (Masked group)", "Layer mode “Grain merge” is not in this editor: drawn as Normal (Grain)", "Layer mode “Addition” is not in this editor: drawn as Normal (Add)"]);
		const ef = fx("effect-rgb8-rle.xcf"); assert.strictEqual(ef.version, 22); assert.strictEqual(ef.layers[1].effects, 1); assert.ok(ef.notes.some((s) => /live filters/.test(s)));
	});
}
// ---------- round 5: project files, ZIPs, recent projects ----------
{
	const zlib = require("zlib"), I = require("./image-converter/lib.js");
	t("projectKind / projectBase / projectFileName", () => {
		assert.strictEqual(P.projectKind("A.MESPROJ"), "mesproj"); assert.strictEqual(P.projectKind("a.zip"), "zip"); assert.strictEqual(P.projectKind("a.png"), null);
		assert.strictEqual(P.projectBase("Fetzer.mesproj"), "Fetzer"); assert.strictEqual(P.projectBase("Fetzer.zip"), "Fetzer"); assert.strictEqual(P.projectBase("Fetzer.mesproj.zip"), "Fetzer"); assert.strictEqual(P.projectBase("dir/x.zip"), "x"); assert.strictEqual(P.projectBase(""), "Untitled");
		assert.strictEqual(P.projectFileName("Fetzer: 9/11?", "mesproj"), "Fetzer 9 11.mesproj"); assert.strictEqual(P.projectFileName("  ", "zip"), "Untitled.zip"); assert.strictEqual(P.projectFileName("..hidden"), "hidden.mesproj");
	});
	const stored = I.zipStore([{ name: "project.json", data: Buffer.from('{"v":2}') }, { name: "layer-1.png", data: Buffer.from("PNGDATA") }]);
	t("isZipBytes + zipEntries read a stored ZIP like zipRead", () => {
		assert.ok(P.isZipBytes(stored)); assert.ok(!P.isZipBytes(Buffer.from("hello"))); const e = P.zipEntries(stored);
		assert.deepStrictEqual(e.map((x) => [x.name, x.method, Buffer.from(x.data).toString()]), [["project.json", 0, '{"v":2}'], ["layer-1.png", 0, "PNGDATA"]]);
		assert.strictEqual(P.zipEntries(Buffer.from("not a zip at all, no end record here...")), null);
	});
	t("zipEntries reads a deflated ZIP (as Finder / Explorer make), folders skipped", () => {
		// hand-built ZIP: a folder entry, then a deflated file inside it
		const files = [{ name: "Fetzer/", data: Buffer.alloc(0), m: 0 }, { name: "Fetzer/project.json", data: Buffer.from('{"app":"MES Photo Editor","v":3}'), m: 8 }];
		const parts = [], cen = []; let off = 0;
		for (const f of files) { const comp = f.m ? zlib.deflateRawSync(f.data) : f.data, nm = Buffer.from(f.name), lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(f.m, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(f.data.length, 22); lh.writeUInt16LE(nm.length, 26); parts.push(lh, nm, comp);
			const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(f.m, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(f.data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42); cen.push(ch, nm); off += 30 + nm.length + comp.length; }
		const cd = Buffer.concat(cen), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
		const z = new Uint8Array(Buffer.concat([...parts, cd, end])), e = P.zipEntries(z); assert.strictEqual(e.length, 1); assert.strictEqual(e[0].method, 8);
		assert.strictEqual(zlib.inflateRawSync(Buffer.from(e[0].data)).toString(), '{"app":"MES Photo Editor","v":3}'); assert.strictEqual(P.projectPrefix(e.map((x) => x.name)), "Fetzer/");
	});
	t("projectPrefix", () => {
		assert.strictEqual(P.projectPrefix(["project.json", "layer-1.png"]), ""); assert.strictEqual(P.projectPrefix(["a/b/project.json", "a/project.json"]), "a/");
		assert.strictEqual(P.projectPrefix(["__MACOSX/x/project.json", "x/project.json"]), "x/"); assert.strictEqual(P.projectPrefix(["x/._project.json"]), null); assert.strictEqual(P.projectPrefix(["layer.png"]), null);
	});
	t("pruneRecent keeps the newest 8, a byte budget, and remembered files", () => {
		const L = []; for (let i = 0; i < 10; i++) L.push({ id: "p" + i, t: 1000 + i, bytes: 10 });
		let r = P.pruneRecent(L, 8, 1e9); assert.deepStrictEqual(r.keep.map((e) => e.id), ["p9", "p8", "p7", "p6", "p5", "p4", "p3", "p2"]); assert.deepStrictEqual(r.drop, ["p1", "p0"]);
		r = P.pruneRecent([{ id: "a", t: 3, bytes: 300 }, { id: "b", t: 2, bytes: 300, file: { name: "b.mesproj" } }, { id: "c", t: 1, bytes: 100 }], 8, 500);
		assert.deepStrictEqual(r.keep.map((e) => [e.id, e.bytes]), [["a", 300], ["b", 0], ["c", 100]]); assert.deepStrictEqual(r.dropAuto, ["b"]); assert.deepStrictEqual(r.drop, []);
		r = P.pruneRecent([{ id: "a", t: 3, bytes: 900 }, { id: "b", t: 2, bytes: 1 }], 8, 500); assert.deepStrictEqual(r.keep.map((e) => e.id), ["a"]); assert.deepStrictEqual(r.drop, ["b"]);   // the newest is kept even over budget
		r = P.pruneRecent([{ id: "a", t: 1 }, { id: "a", t: 5 }, null], 8, 500); assert.strictEqual(r.keep.length, 1);
	});
	t("upsertRecent merges and moves to the top", () => { const l = P.upsertRecent([{ id: "a", name: "A", t: 1 }, { id: "b", t: 2 }], { id: "a", t: 9 }); assert.deepStrictEqual(l, [{ id: "a", name: "A", t: 9 }, { id: "b", t: 2 }]); });
	t("agoText / diskChanged", () => {
		const now = Date.UTC(2026, 9, 24, 12); assert.strictEqual(P.agoText(now - 5000, now), "just now"); assert.strictEqual(P.agoText(now - 120000, now), "2 min ago"); assert.strictEqual(P.agoText(now - 3 * 3600e3, now), "3 h ago"); assert.ok(/^on \d+ \w{3}$/.test(P.agoText(now - 3 * 86400e3, now))); assert.strictEqual(P.agoText(0, now), "");
		assert.ok(!P.diskChanged(1000, 1500)); assert.ok(P.diskChanged(1000, 5000)); assert.ok(!P.diskChanged(0, 5000));
	});
	t("layerFileNames are numbered, unique and safe", () => { assert.deepStrictEqual(P.layerFileNames(["Background", "Title: 9/11", "Background", ""]), ["01 Background.png", "02 Title 9 11.png", "03 Background.png", "04 Layer.png"]); });
	t("newProjectId", () => { assert.ok(/^p[a-z0-9]{12}$/.test(P.newProjectId())); assert.notStrictEqual(P.newProjectId(), P.newProjectId()); });
}
// Rich text (bold / italic / underline per letter), Auto-fit text, project folders
t("rich text: edits keep styles, new letters take the style before them", () => {
	assert.strictEqual(P.richMask(true, false, true), 5);
	let r = P.richSet("0000000000", 3, 6, 1, true); assert.strictEqual(r, "0001110000");
	assert.strictEqual(P.richEdit(r, "abcdefghij", "abcdeXXfghij", 0), "000111110000");   // typing inside the bold part -> bold
	assert.strictEqual(P.richEdit(r, "abcdefghij", "abcghij", 0), "0000000");          // deleting the bold part
	assert.strictEqual(P.richEdit(r, "abcdefghij", "Zabcdefghij", 0), "00001110000");  // at the start: style of the first letter
	assert.strictEqual(P.richEdit("15", "ab", "", 0), ""); assert.strictEqual(P.richEdit(null, "a", "ab", 0), null);
	assert.ok(P.richAll("0111", 1, 4, 1)); assert.ok(!P.richAll("0111", 0, 4, 1)); assert.ok(P.richAll("0110", 3, 3, 1)); assert.ok(!P.richAll("0110", 1, 1, 1));
	assert.deepStrictEqual(P.richNorm("5555"), { rich: null, mask: 5 }); assert.deepStrictEqual(P.richNorm("1513"), { rich: "1513", mask: 1 });
	assert.deepStrictEqual(P.richSegs("0011400", 1, 6, 0), [{ s: 1, e: 2, m: 0 }, { s: 2, e: 4, m: 1 }, { s: 4, e: 5, m: 4 }, { s: 5, e: 6, m: 0 }]);
	assert.deepStrictEqual(P.richSegs(null, 2, 5, 3), [{ s: 2, e: 5, m: 3 }]); assert.deepStrictEqual(P.richSegs(null, 2, 2, 3), []);
});
t("wrapLines / hitInLine pass the string position to measure (bold letters are wider)", () => {
	const s = "aaaa bbbb", rich = "000001111", me = (x, st) => { let w = 0; for (let i = 0; i < x.length; i++) w += rich[(st || 0) + i] === "1" ? 20 : 10; return w; };
	assert.deepStrictEqual(P.wrapLines(s, 100, me).map((l) => l.text), ["aaaa", "bbbb"]); assert.deepStrictEqual(P.wrapLines(s, 130, me).map((l) => l.text), ["aaaa bbbb"]);
	const L = P.wrapLines(s, 100, me); assert.strictEqual(P.hitInLine(L[1], 41, me), 7);
});
t("fitFontSize: the largest size whose wrapped text fits the box", () => {
	const at = (sz) => (x) => x.length * sz * 0.5;
	const f = P.fitFontSize("Hello world", 300, 100, 1.2, at, 4, 1000); assert.ok(f > 4 && f < 1000);
	const lines = P.wrapLines("Hello world", 300, at(f)).length; assert.ok(f * (1.2 * lines + 0.25) <= 100); assert.ok(at(f)("world") <= 300);
	const g = P.fitFontSize("Hello world", 300, 100, 1.2, at, 4, 1000), bigger = g + 1; assert.ok(at(bigger)("Hello") > 300 || bigger * (1.2 * P.wrapLines("Hello world", 300, at(bigger)).length + 0.25) > 100);
	assert.strictEqual(P.fitFontSize("x", 0, 50, 1.2, at), null); assert.ok(P.fitFontSize("a b c d e f g h", 100, 400, 1.2, at, 4, 1000) > P.fitFontSize("a b c d e f g h", 100, 100, 1.2, at, 4, 1000));
	assert.ok(f % 0.5 === 0);
});
t("folderProject: the project files of an unzipped .mesproj", () => {
	const r = P.folderProject(["Fetzer/project.json", "Fetzer/layer-1.png", "Fetzer/mask-1.png", "Fetzer/notes.txt", "__MACOSX/Fetzer/._layer-1.png", "Fetzer/._project.json", "Fetzer/old/project.json"]);
	assert.strictEqual(r.prefix, "Fetzer/"); assert.deepStrictEqual(r.files, ["Fetzer/project.json", "Fetzer/layer-1.png", "Fetzer/mask-1.png"]);
	assert.deepStrictEqual(P.folderProject(["project.json", "layer-2.png", "sub/layer-3.png"]), { prefix: "", files: ["project.json", "layer-2.png"] });
	assert.strictEqual(P.folderProject(["a.png", "b.jpg"]), null);
});
// ---- round 7 (2026-10-28): colour picker, outline style, tool layout, layer crop ----
t("hsv roundtrip", () => { for (const c of [[200, 30, 60], [10, 250, 90], [128, 128, 128], [255, 0, 0], [0, 0, 0], [255, 255, 255]]) { const h = P.rgbToHsv(...c), r = P.hsvToRgb(...h); c.forEach((v, i) => assert(Math.abs(v - r[i]) < 0.6, c + " vs " + r)); } assert.deepStrictEqual(P.hsvToRgb(120, 1, 1).map(Math.round), [0, 255, 0]); });
t("parseColor", () => { assert.strictEqual(P.parseColor("#ABC"), "#aabbcc"); assert.strictEqual(P.parseColor("ff8000"), "#ff8000"); assert.strictEqual(P.parseColor("rgb(255, 128, 0)"), "#ff8000"); assert.strictEqual(P.parseColor("10,20,30"), "#0a141e"); assert.strictEqual(P.parseColor("rgba(1,2,3,0.5)"), "#010203"); assert.strictEqual(P.parseColor("blue-ish"), null); assert.strictEqual(P.parseColor("300,0,0"), null); });
t("lightness", () => { assert.strictEqual(P.lightness("#000000"), 0); assert(Math.abs(P.lightness("#ffffff") - 1) < 1e-9); assert(P.lightness("#808080") > 0.45 && P.lightness("#808080") < 0.55); });
t("edt distances", () => { const w = 7, h = 1, on = new Uint8Array(w); on[3] = 1; const d = P.edt(on, w, h); assert.deepStrictEqual(Array.from(d), [9, 4, 1, 0, 1, 4, 9]); const on2 = new Uint8Array(25); on2[12] = 1; const d2 = P.edt(on2, 5, 5); assert.strictEqual(d2[0], 8); assert.strictEqual(d2[2], 4); });
t("outline outside / inside / centre", () => {
	const w = 21, h = 21, a = new Uint8Array(w * h); for (let y = 8; y <= 12; y++) for (let x = 8; x <= 12; x++) a[y * w + x] = 255;   // a 5x5 square in the middle
	const o = P.outlineAlpha(a, w, h, 3, "outside"); assert.strictEqual(o[10 * w + 10], 0, "outside never covers the shape"); assert.strictEqual(o[10 * w + 6], 255, "2 px out"); assert.strictEqual(o[10 * w + 3], 0, "5 px out is past the stroke");
	const i = P.outlineAlpha(a, w, h, 1, "inside"); assert.strictEqual(i[10 * w + 8], 255, "edge pixel"); assert.strictEqual(i[10 * w + 10], 0, "centre stays clear"); assert.strictEqual(i[10 * w + 6], 0, "nothing outside");
	const c = P.outlineAlpha(a, w, h, 2, "center"); assert(c[10 * w + 8] > 200 && c[10 * w + 7] > 200 && c[10 * w + 10] === 0 && c[10 * w + 4] === 0);
	assert.strictEqual(P.outlineAlpha(a, w, h, 0, "outside").reduce((s, v) => s + v, 0), 0); });
t("tool layout normalise + move", () => {
	const all = ["move", "brush", "eraser", "text", "newtool"], def = [{ id: "sel", name: "Select", tools: ["move"] }, { id: "paint", name: "Paint", tools: ["brush", "eraser", "newtool"] }, { id: "t", name: "Text", tools: ["text"] }];
	const n0 = P.normToolLayout(null, all, def); assert.deepStrictEqual(n0.groups.map((g) => g.tools), [["move"], ["brush", "eraser", "newtool"], ["text"]]);
	const saved = { groups: [{ id: "mine", name: "Mine", tools: ["text", "gone", "move"] }], hidden: ["eraser"] }, n1 = P.normToolLayout(saved, all, def);
	assert.deepStrictEqual(n1.hidden, ["eraser"]); assert.deepStrictEqual(n1.groups[0].tools, ["text", "move", "brush", "newtool"], "unknown dropped, missing tools appended");
	const m = P.moveTool(n1, "move", "mine", 0); assert.deepStrictEqual(m.groups[0].tools.slice(0, 2), ["move", "text"]); const h2 = P.moveTool(m, "text", "hidden"); assert.deepStrictEqual(h2.hidden, ["eraser", "text"]); assert(h2.groups[0].tools.indexOf("text") < 0);
	assert.deepStrictEqual(n1.groups[0].tools, ["text", "move", "brush", "newtool"], "moveTool does not change its input"); });
t("layer crop helpers", () => {
	assert.strictEqual(P.clampCrop({ x: 0, y: 0, w: 100, h: 50 }, 100, 50), null, "full canvas = no crop"); assert.deepStrictEqual(P.clampCrop({ x: -5, y: 10, w: 200, h: 5 }, 100, 50), { x: 0, y: 10, w: 100, h: 5 });
	assert.deepStrictEqual(P.dragCrop({ x: 10, y: 10, w: 50, h: 30 }, -1, 0, 15, 99, 100, 50), { x: 25, y: 10, w: 35, h: 30 }); assert.deepStrictEqual(P.dragCrop({ x: 10, y: 10, w: 50, h: 30 }, 1, 1, 500, 500, 100, 50), { x: 10, y: 10, w: 90, h: 40 });
	assert.deepStrictEqual(P.dragCrop({ x: 10, y: 10, w: 5, h: 5 }, 1, 0, -50, 0, 100, 50).w, 1, "never below 1 px");
	assert.deepStrictEqual(P.shiftCrop({ x: 10, y: 10, w: 20, h: 20 }, 30, 5, 200, 100), { x: 40, y: 15, w: 20, h: 20 }, "canvas grew on the left / top"); });

/* ---- layer styles (Photoshop-style effects) ---- */
function disk(w, h, cx, cy, r) { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r ? 255 : 0; return a; }
t("signed distance field", () => { const w = 40, h = 40, a = disk(w, h, 20, 20, 10), sd = P.sdField(a, w, h); assert(sd[20 * w + 20] > 8.5 && sd[20 * w + 20] < 11, "centre ~10 in: " + sd[20 * w + 20]); assert(sd[20 * w + 3] < -6, "outside negative"); const c = P.sdCover(sd, 0); assert.strictEqual(c[20 * w + 20], 1); assert.strictEqual(c[0], 0); const g = P.sdCover(sd, 3); assert(g[20 * w + 8] === 1 && c[20 * w + 8] === 0, "grown by 3 px"); });
t("float blur keeps the total and shift moves", () => { const w = 30, h = 30, a = new Float32Array(w * h); a[15 * w + 15] = 1; P.blurF(a, w, h, 3); let s = 0; a.forEach((v) => s += v); assert(Math.abs(s - 1) < 0.02, "sum " + s); const b = new Float32Array(w * h); b[5 * w + 5] = 1; const c = P.shiftF(b, w, h, 3, -2, 0); assert.strictEqual(c[3 * w + 8], 1); const d = P.shiftF(b, w, h, 1, 0, 1); assert.strictEqual(d[0], 1, "fills what comes in"); });
t("fx defaults and old styles", () => { const n = P.fxNorm({ shadow: { on: true, c: "#000", op: 0.5, blur: 10, dx: 6, dy: 8 } }); assert.strictEqual(n.shadow.dist, 10); assert.strictEqual(n.shadow.angle, 127); assert.strictEqual(n.shadow.mode, "source-over"); assert.strictEqual(n.shadow.gl, false); const off = P.fxOffset(n.shadow.angle, n.shadow.dist); assert(Math.abs(off.x - 6) < 0.1 && Math.abs(off.y - 8) < 0.1, JSON.stringify(off));
	assert.strictEqual(P.fxAny(null), false); assert.strictEqual(P.fxAny({ fill: 0.5 }), true); assert.strictEqual(P.fxAny({ bevel: { on: true } }), true); assert.strictEqual(P.fxAny({ outline: { on: true, w: 0 } }), false); });
t("fxOffset: 120 degrees = light from upper left, shadow down right", () => { const o = P.fxOffset(120, 10); assert(o.x > 4 && o.y > 8); const o2 = P.fxOffset(90, 10); assert(Math.abs(o2.x) < 1e-9 && Math.abs(o2.y - 10) < 1e-9); });
t("bevel: lit side bright, far side dark, flat middle untouched", () => { const w = 60, h = 60, a = disk(w, h, 30, 30, 20), sd = P.sdField(a, w, h); const la = 135 * Math.PI / 180, L = { x: Math.cos(la), y: -Math.sin(la) };
	const b = P.bevelPlanes(sd, w, h, { style: "inner", tech: "hard", depth: 300, dir: "up", size: 6, soften: 0, alt: 30 }, L), ul2 = Math.round(30 - 18 / Math.SQRT2) * w + Math.round(30 - 18 / Math.SQRT2), lr = Math.round(30 + 18 / Math.SQRT2) * w + Math.round(30 + 18 / Math.SQRT2);
	assert(b.hiIn[ul2] > 0.5, "upper-left highlight " + b.hiIn[ul2]); assert(b.shIn[ul2] === 0); assert(b.shIn[lr] > 0.5, "lower-right shadow " + b.shIn[lr]); assert(b.hiIn[lr] === 0); assert.strictEqual(b.hiIn[30 * w + 30], 0, "flat top"); assert.strictEqual(b.shIn[30 * w + 30], 0); assert.strictEqual(b.hiOut, null, "inner bevel has nothing outside");
	const dn = P.bevelPlanes(sd, w, h, { style: "inner", tech: "hard", depth: 300, dir: "down", size: 6, alt: 30 }, L); assert(dn.shIn[ul2] > 0.5 && dn.hiIn[lr] > 0.5, "direction down swaps them");
	const ob = P.bevelPlanes(sd, w, h, { style: "outer", tech: "smooth", depth: 100, size: 6, alt: 30 }, L), o2 = Math.round(30 - 23 / Math.SQRT2) * w + Math.round(30 - 23 / Math.SQRT2); assert(ob.hiOut[o2] > 0.05, "outer bevel lights outside " + ob.hiOut[o2]); assert.strictEqual(ob.hiIn, null);
	const emb = P.bevelPlanes(sd, w, h, { style: "emboss", tech: "smooth", depth: 200, size: 8, alt: 30 }, L); assert(emb.hiIn && emb.hiOut);
	const soft = P.bevelPlanes(sd, w, h, { style: "inner", tech: "hard", depth: 300, size: 6, soften: 6, alt: 30 }, L); assert(soft.hiIn[30 * w + 30] === 0 && soft.hiIn[ul2] > 0, "soften keeps the light"); });
t("fxPlanes: stacking order and clipping", () => { const w = 50, h = 50, a = disk(w, h, 25, 25, 12); const fx = { shadow: { on: true, dist: 5, blur: 4, angle: 120, gl: false }, oglow: { on: true, size: 6 }, bevel: { on: true, size: 5, depth: 339 }, outline: { on: true, w: 2, pos: "outside" }, ishadow: { on: true }, iglow: { on: true }, satin: { on: true }, color: { on: true, c: "#00ff00" }, grad: { on: true } };
	const pl = P.fxPlanes(a, w, h, fx, { sc: 1, light: { angle: 120, alt: 30 } }), ks = pl.map((p) => p.k);
	assert.deepStrictEqual(ks, ["shadow", "oglow", "outline", "ishadow", "iglow", "satin", "color", "grad", "bevel-sh", "bevel-hi"], ks.join()); assert(pl.slice(0, 3).every((p) => p.under) && pl.slice(3).every((p) => !p.under));
	const col = pl.find((p) => p.k === "color"); assert.strictEqual(col.a[0], 0); assert.strictEqual(col.a[25 * w + 25], 1); assert.deepStrictEqual(col.rgb, [0, 255, 0]);
	const ol = pl.find((p) => p.k === "outline"); assert.strictEqual(ol.a[25 * w + 25], 0, "outside stroke stays off the shape"); assert(ol.a[25 * w + 25 + 13] > 0.9);
	const sh = pl.find((p) => p.k === "shadow"); assert(sh.a[(25 + 4) * w + 25 + 3] > sh.a[(25 - 4) * w + 25 - 3], "shadow falls down-right");
	pl.filter((p) => !p.under).forEach((p) => assert.strictEqual(p.a[0], 0, p.k + " clipped to the shape"));
	const g = pl.find((p) => p.k === "grad"); assert(g.rgba[(37 * w + 25) * 4] < 60 && g.rgba[(13 * w + 25) * 4] > 195, "default gradient: black at the bottom, white at the top");
	const knock = P.fxPlanes(a, w, h, { fill: 0, shadow: { on: true, dist: 2, blur: 2 } }, { sc: 1 }); assert.strictEqual(knock[0].a[25 * w + 25], 0, "fill 0: the layer knocks out its shadow"); });
t("fxPlanes honours the layer's scale and the global light", () => { const w = 60, h = 60, a = disk(w, h, 30, 30, 12); const f = { shadow: { on: true, dist: 10, blur: 0, angle: 0, gl: true } };
	const p1 = P.fxPlanes(a, w, h, f, { sc: 1, light: { angle: 90, alt: 30 } })[0]; assert(p1.a[(30 + 13 + 8) * w + 30] > 0.9, "global 90 degrees: straight down");
	const p2 = P.fxPlanes(a, w, h, f, { sc: 2, light: { angle: 90, alt: 30 }, vec: (x, y) => ({ x: x / 2, y: y / 2 }) })[0]; assert(p2.a[(30 + 13 + 3) * w + 30] > 0.9 && p2.a[(30 + 13 + 8) * w + 30] < 0.1, "scaled layer: offset in its own pixels"); });
t("gradient stops", () => { const st = [{ p: 0, c: "#000000", a: 1 }, { p: 0.5, c: "#ff0000", a: 0.5 }, { p: 1, c: "#ffffff", a: 1 }]; assert.deepStrictEqual(P.gradAt(st, 0.25).map((v, i) => i < 3 ? Math.round(v) : v), [128, 0, 0, 0.75]); assert.strictEqual(P.gradAt(st, 0.5)[3], 0.5); assert.deepStrictEqual(P.gradAt(st, 2), [255, 255, 255, 1]);
	const g = P.gradPlane(10, 1, { x: 0, y: 0, w: 10, h: 1 }, { type: "linear", stops: [{ p: 0, c: "#000000", a: 1 }, { p: 1, c: "#ffffff", a: 1 }], scale: 100 }, { x: 1, y: 0 }); assert(g[0] < 30 && g[36] > 225); const r = P.gradPlane(10, 1, { x: 0, y: 0, w: 10, h: 1 }, { type: "linear", reverse: true, stops: [{ p: 0, c: "#000000", a: 1 }, { p: 1, c: "#ffffff", a: 1 }] }, { x: 1, y: 0 }); assert(r[0] > 225); });
t("PSD effects -> style -> PSD", () => {
	const eff = { scale: 1, bevel: { enabled: true, present: true, style: "inner bevel", technique: "smooth", strength: 3.39, direction: "up", size: { units: "Pixels", value: 5 }, soften: { units: "Pixels", value: 0 }, angle: 120, altitude: 30, useGlobalLight: true, highlightBlendMode: "normal", highlightColor: { r: 255, g: 255, b: 0 }, highlightOpacity: 1, shadowBlendMode: "normal", shadowColor: { r: 128, g: 0, b: 128 }, shadowOpacity: 1, contour: { name: "Linear", curve: [] } },
		dropShadow: [{ enabled: true, color: { r: 0, g: 0, b: 0 }, opacity: 0.6, blendMode: "multiply", angle: 120, useGlobalLight: true, distance: { units: "Pixels", value: 7 }, size: { units: "Pixels", value: 9 }, choke: { units: "Percent", value: 10 } }],
		stroke: [{ enabled: true, size: { units: "Pixels", value: 3 }, position: "outside", fillType: "color", blendMode: "normal", opacity: 1, color: { fr: 1, fg: 1, fb: 1 } }], patternOverlay: { enabled: true }, solidFill: [{ enabled: false, color: { r: 1, g: 2, b: 3 } }] };
	const r = P.fxFromPsd(eff, 0.8, 100, 35), b = r.fx.bevel; assert(b.on && b.style === "inner" && b.tech === "smooth" && b.depth === 339 && b.size === 5 && b.gl && b.angle === 100 && b.alt === 35, JSON.stringify(b)); assert.strictEqual(b.hiC, "#ffff00"); assert.strictEqual(b.shC, "#800080"); assert.strictEqual(b.hiMode, "source-over");
	assert(r.fx.shadow.on && r.fx.shadow.dist === 7 && r.fx.shadow.blur === 9 && r.fx.shadow.spread === 10 && r.fx.shadow.mode === "multiply"); assert.strictEqual(r.fx.outline.c, "#ffffff"); assert.strictEqual(r.fx.outline.w, 3); assert.strictEqual(r.fx.fill, 0.8); assert.strictEqual(r.fx.color.on, false, "disabled effect stays off");
	assert(r.notes.some((n) => /Pattern/.test(n)), r.notes.join("; "));
	const back = P.fxToPsd(r.fx, 100), e = back.effects; assert.strictEqual(e.bevel.strength, 3.39, "ag-psd keeps depth as a fraction"); assert.strictEqual(e.bevel.style, "inner bevel"); assert.strictEqual(e.bevel.highlightBlendMode, "normal"); assert.deepStrictEqual(e.bevel.shadowColor, { r: 128, g: 0, b: 128 }); assert.strictEqual(e.dropShadow[0].distance.value, 7); assert.strictEqual(e.stroke[0].position, "outside"); assert.strictEqual(back.fillOpacity, 0.8); assert(!e.solidFill);
	const again = P.fxFromPsd(e, back.fillOpacity, 100, 35).fx; assert.deepStrictEqual(again.bevel, r.fx.bevel); assert.deepStrictEqual(again.shadow, r.fx.shadow);
	const scaled = P.fxFromPsd({ scale: 2, dropShadow: [{ enabled: true, distance: { units: "Pixels", value: 4 }, size: { units: "Pixels", value: 3 } }] }).fx; assert.strictEqual(scaled.shadow.dist, 8, "effects scale"); assert.strictEqual(P.fxFromPsd({ disabled: true, bevel: { enabled: true } }).fx, null); });
t("fxReach covers the outside effects", () => { assert.strictEqual(P.fxReach(null), 0); assert(P.fxReach({ shadow: { on: true, dist: 10, blur: 10 } }) >= 26); assert(P.fxReach({ bevel: { on: true, size: 8, style: "inner" } }) <= 3); assert(P.fxReach({ bevel: { on: true, size: 8, style: "outer" } }) >= 10); });
t("text anchor: left keeps left edge, centre keeps centre, right keeps right edge", () => {
	const o = { w: 120, h: 60, pad: 10, mw: 100 }, n = { w: 220, h: 60, pad: 10, mw: 200 };
	assert.strictEqual(P.textAnchorShift("center", o, n).dx, 0); assert.strictEqual(P.textAnchorShift("left", o, n).dx, 50, "grows to the right"); assert.strictEqual(P.textAnchorShift("right", o, n).dx, -50, "grows to the left");
	assert.strictEqual(P.textAnchorShift("left", { w: 120, h: 60 }, { w: 220, h: 80 }).dx, 50, "no old pad: canvas top-left as before");
	assert.strictEqual(P.textAnchorShift("left", { w: 120, h: 60 }, { w: 220, h: 80 }).dy, 10); assert.strictEqual(P.textAnchorShift("center", { w: 100, h: 50, pad: 5, mw: 90 }, { w: 110, h: 60, pad: 10, mw: 90 }).dy, 0, "top of the text stays"); });
t("carryUiState keeps folded groups across undo", () => { const cur = [{ id: 1, collapsed: false }, { id: 2, collapsed: true }], next = [{ id: 1, collapsed: true }, { id: 2, collapsed: false }, { id: 3, collapsed: true }];
	P.carryUiState(cur, next, ["collapsed"]); assert.deepStrictEqual(next.map((l) => l.collapsed), [false, true, true]); });
const FC = require("./photo-editor/fontcat.js");
t("font catalogue: hundreds of fonts, no duplicates, valid categories", () => { assert(FC.GOOGLE.length >= 400, "google " + FC.GOOGLE.length); assert(FC.LOCAL.length >= 250, "local " + FC.LOCAL.length);
	const cats = new Set(FC.CATS.map((c) => c[0])); for (const l of [FC.GOOGLE, FC.LOCAL]) { const seen = new Set(); l.forEach(([n, c]) => { assert(cats.has(c) && c !== "all", n + " " + c); assert(!seen.has(n.toLowerCase()), "dup " + n); seen.add(n.toLowerCase()); }); } });
t("font stacks and family names", () => { assert.strictEqual(FC.stack("Open Sans", "sans"), "'Open Sans', sans-serif"); assert.strictEqual(FC.stack("Pacifico", "hand"), "'Pacifico', cursive"); assert.strictEqual(FC.familyOf("'Open Sans', sans-serif"), "Open Sans"); assert.strictEqual(FC.familyOf("Arial, Helvetica, sans-serif"), "Arial"); assert.strictEqual(FC.familyOf('"Times New Roman", serif'), "Times New Roman"); assert.strictEqual(FC.quote("serif"), "serif"); assert.strictEqual(FC.quote("O'Neil"), "'ONeil'"); });
t("font order A to Z with the computer's fonts first, letter strip", () => { const fs = [{ name: "zed", src: "google" }, { name: "Verdana", src: "local" }, { name: "Abel", src: "google" }, { name: "arial", src: "basic" }, { name: "Calibri", src: "local" }];
	assert.deepStrictEqual(FC.sortFonts(fs, "azl").map((f) => f.name), ["arial", "Calibri", "Verdana", "Abel", "zed"]); assert.deepStrictEqual(FC.sortFonts(fs, "az").map((f) => f.name), ["Abel", "arial", "Calibri", "Verdana", "zed"]);
	assert.strictEqual(FC.letterOf("arial"), "A"); assert.strictEqual(FC.letterOf("Ébène"), "E"); assert.strictEqual(FC.letterOf("8bit Wonder"), "#"); assert.strictEqual(FC.letterOf(" 微软雅黑"), "#"); assert.strictEqual(FC.letterOf(""), "#"); });
t("font category guess", () => { assert.strictEqual(FC.guessCat("Consolas"), "mono"); assert.strictEqual(FC.guessCat("Foo Mono"), "mono"); assert.strictEqual(FC.guessCat("Some Script Pro"), "hand"); assert.strictEqual(FC.guessCat("Noto Sans Thai"), "sans"); assert.strictEqual(FC.guessCat("Acme Serif"), "serif"); assert.strictEqual(FC.guessCat("Lobster"), "display"); assert.strictEqual(FC.googleCat("roboto"), "sans"); assert.strictEqual(FC.googleCat("Nope Nope"), null); });
t("font filter / search / recent", () => { const fs = [{ name: "Roboto", cat: "sans", src: "google", value: "'Roboto', sans-serif" }, { name: "Roboto Slab", cat: "serif", src: "google", value: "'Roboto Slab', serif" }, { name: "Arial", cat: "sans", src: "local", value: "Arial" }, { name: "Caveat", cat: "hand", src: "google", value: "'Caveat', cursive" }];
	assert.deepStrictEqual(FC.filter(fs, "slab", "all", "all").map((f) => f.name), ["Roboto Slab"]); assert.deepStrictEqual(FC.filter(fs, "roboto", "all", "all").map((f) => f.name), ["Roboto", "Roboto Slab"]);
	assert.deepStrictEqual(FC.filter(fs, "", "sans", "local").map((f) => f.name), ["Arial"]); assert.deepStrictEqual(FC.filter(fs, "handwriting", "all", "all").map((f) => f.name), ["Caveat"]);
	assert.deepStrictEqual(FC.filter(fs, "", "all", "recent", ["'Caveat', cursive", "Arial"]).map((f) => f.name), ["Caveat", "Arial"]); assert.deepStrictEqual(FC.pushRecent(["a", "b", "c"], "b", 2), ["b", "a"]); });
t("Google Fonts URLs", () => { const u = FC.googleUrls("Open Sans", "Open Sans"); assert.strictEqual(u.length, 1); assert(/family=Open\+Sans&text=Open%20Sa/.test(u[0]), u[0]); const full = FC.googleUrls("Open Sans"); assert.strictEqual(full.length, 3); assert(/ital,wght@0,400;0,700;1,400;1,700/.test(full[0])); assert(/family=Open\+Sans&display=swap$/.test(full[2]));
	assert.strictEqual(FC.firstFontUrl("src: url(https://fonts.gstatic.com/l/font?kit=x&v=1) format('woff2');"), "https://fonts.gstatic.com/l/font?kit=x&v=1"); assert.strictEqual(FC.uniqChars("aabca"), "abc"); });
/* ---------- round 9 ---------- */
t("angles: degrees in (-180, 180], radians back, snapping", () => {
	assert.strictEqual(P.angleDeg(Math.PI), 180); assert.strictEqual(P.angleDeg(-Math.PI), 180); assert.strictEqual(P.angleDeg(-Math.PI / 2), -90); assert.strictEqual(P.angleDeg(4 * Math.PI + 0.1), 5.7); assert.strictEqual(P.angleDeg(1e-9), 0);
	assert(Math.abs(P.degToRot(270) + Math.PI / 2) < 1e-12, "270 = -90"); assert(Math.abs(P.degToRot(45) - Math.PI / 4) < 1e-12); assert.strictEqual(P.angleDeg(P.degToRot(-33.3)), -33.3);
	const d = (r) => Math.round(r * 180 / Math.PI * 1000) / 1000; assert.strictEqual(d(P.snapAngle(P.degToRot(22), 15, 0)), 15); assert.strictEqual(d(P.snapAngle(P.degToRot(89), 0, 2)), 90, "pulled to 90");
	assert.strictEqual(d(P.snapAngle(P.degToRot(85), 0, 2)), 85, "outside the magnet stays"); assert.strictEqual(d(P.snapAngle(P.degToRot(-178.5), 0, 2)), -180); });
t("PSD download names: versions instead of the browser's (1)", () => {
	assert.strictEqual(P.versionedName("header", "psd", 1), "header.psd"); assert.strictEqual(P.versionedName("header", "psd", 2), "header-v2.psd"); assert.strictEqual(P.versionedName("header-v7", "psd", 8), "header-v8.psd", "no double version");
	assert.strictEqual(P.versionedName("header (3)", "psd", 4), "header-v4.psd");
	assert.deepStrictEqual(P.nameVersion("header.psd"), { base: "header", n: 1 }); assert.deepStrictEqual(P.nameVersion("header-v12.psd"), { base: "header", n: 12 }); assert.deepStrictEqual(P.nameVersion("header (2).psd"), { base: "header", n: 3 }, "the browser's (2) is the 3rd copy");
	assert.deepStrictEqual(P.nameVersion("My v2 file.psd"), { base: "My v2 file", n: 1 }, "a v in the middle is part of the name"); assert.deepStrictEqual(P.nameVersion("noext"), { base: "noext", n: 1 }); });
t("PSD text layers: metadata round trip through XMP, fingerprint is alpha-only", () => {
	const list = [{ i: 3, name: "Title", sig: "8x8:abc", text: { str: "A <b> & \"q\"", font: "'Open Sans', sans-serif", size: 64 }, cx: 10.5, cy: 20, sx: 1, sy: 1, rot: 0.2 }];
	const x = P.psdXmp(P.psdMetaEncode(list)); assert(/<x:xmpmeta/.test(x) && !/<b>/.test(x), "escaped inside XMP"); assert.deepStrictEqual(P.psdMetaDecode(x), list);
	assert.deepStrictEqual(P.psdMetaDecode("<x:xmpmeta>something else</x:xmpmeta>"), []); assert.deepStrictEqual(P.psdMetaDecode(P.psdXmp(JSON.stringify({ app: "other", layers: list }))), [], "not ours");
	assert.deepStrictEqual(P.psdMetaDecode(P.psdXmp(P.psdMetaEncode([{ i: 1, sig: "x", text: {}, cx: 0, cy: 0 }]))), [], "a text without a string is dropped");
	const a = new Uint8ClampedArray(16 * 16 * 4); for (let i = 0; i < 256; i++) { a[i * 4] = i; a[i * 4 + 3] = i % 7 ? 255 : 0; } const b = a.slice(); b[0] = 99; b[40] = 3;
	assert.strictEqual(P.pixelSig(a, 16, 16), P.pixelSig(b, 16, 16), "colour changes from premultiplying do not count"); const c = a.slice(); c[3] = 17; assert.notStrictEqual(P.pixelSig(a, 16, 16), P.pixelSig(c, 16, 16), "a changed shape does");
	assert.notStrictEqual(P.pixelSig(a, 16, 16), P.pixelSig(a, 8, 32), "size is part of it"); });
t("font picker: fonts on this computer before Google, Google can be hidden", () => {
	const fs = [{ name: "Roboto", cat: "sans", src: "google" }, { name: "Arial", cat: "sans", src: "basic" }, { name: "Lato", cat: "sans", src: "google" }, { name: "Calibri", cat: "sans", src: "local" }];
	assert.deepStrictEqual(FC.filter(fs, "", "all", "all").map((f) => f.name), ["Arial", "Calibri", "Roboto", "Lato"], "local first, list order kept");
	assert.deepStrictEqual(FC.filter(fs, "", "all", "all", [], { google: false }).map((f) => f.name), ["Arial", "Calibri"]);
	assert.deepStrictEqual(FC.filter(fs, "", "all", "google", [], { google: false }).map((f) => f.name), ["Roboto", "Lato"], "the Google chip still lists them");
	assert.deepStrictEqual(FC.filter(fs.concat([{ name: "Lato Local", cat: "sans", src: "local" }]), "lato", "all", "all").map((f) => f.name), ["Lato", "Lato Local"], "a search ranks by match first"); });
/* ---------- round 10: font strings (Firefox / old Chromium refuse a whole ctx.font when one family is not quoted right) ---------- */
t("normStack quotes families that are not plain identifiers", () => {
	assert.strictEqual(FC.normStack("'Press Start 2P', cursive"), '"Press Start 2P", cursive');
	assert.strictEqual(FC.normStack("Press Start 2P, cursive"), '"Press Start 2P", cursive', "unquoted digit word gets quoted");
	assert.strictEqual(FC.normStack("Arial, Helvetica, sans-serif"), "Arial, Helvetica, sans-serif");
	assert.strictEqual(FC.normStack("system-ui, -apple-system, 'Segoe UI', sans-serif"), "system-ui, -apple-system, Segoe UI, sans-serif");
	assert.strictEqual(FC.normStack("'Comic Sans MS', 'Comic Neue', cursive"), "Comic Sans MS, Comic Neue, cursive");
	assert.strictEqual(FC.normStack('"serif"'), '"serif"', "a quoted generic stays a family name"); assert.strictEqual(FC.normStack("'inherit'"), '"inherit"');
	assert.strictEqual(FC.normStack("Font, , serif"), "Font, serif"); assert.strictEqual(FC.normStack(""), "sans-serif"); assert.strictEqual(FC.normStack(undefined), "sans-serif");
	assert.strictEqual(FC.normStack("'unterminated"), "unterminated"); assert.strictEqual(FC.normStack("'A & B', serif"), '"A & B", serif');
	assert.strictEqual(FC.normStack('"Say \\"hi\\"", serif'), '"Say \\"hi\\"", serif', "escaped quote kept"); assert.strictEqual(FC.normStack("Arial, arial, sans-serif"), "Arial, sans-serif", "duplicates dropped");
	assert.strictEqual(FC.normStack("'8bit Wonder'"), '"8bit Wonder"'); assert.strictEqual(FC.normStack("Font-Name_2"), "Font-Name_2"); assert.strictEqual(FC.normStack("--x"), '"--x"'); });
t("fontShorthand: style, finite size, normalised stack", () => {
	assert.strictEqual(FC.fontShorthand(3, 64, "'Press Start 2P', cursive"), 'italic bold 64px "Press Start 2P", cursive');
	assert.strictEqual(FC.fontShorthand(1, "40", "Arial"), "bold 40px Arial"); assert.strictEqual(FC.fontShorthand(0, 37.456, "Arial"), "37.46px Arial");
	assert.strictEqual(FC.fontShorthand(0, NaN, "Arial"), "16px Arial", "NaN size must not make the whole font invalid"); assert.strictEqual(FC.fontShorthand(0, -5, "Arial"), "16px Arial"); assert.strictEqual(FC.fontShorthand(0, 0.2, "Arial"), "1px Arial");
	// changing size / bold / italic never touches the family
	const st = "'Bungee Shade', sans-serif"; for (const b of [0, 1, 2, 3]) for (const sz of [6, 64, 400]) assert(FC.fontShorthand(b, sz, st).endsWith('px Bungee Shade, sans-serif'));
	// every stack the picker can produce is a valid font shorthand family list: only identifiers, double-quoted strings and commas
	const ok = /^(?:(?:[A-Za-z_-][\w-]*(?: [A-Za-z_-][\w-]*)*|"(?:[^"\\]|\\.)*")(?:, |$))+$/;
	for (const [name, cat] of FC.GOOGLE.concat(FC.LOCAL)) { const v = FC.normStack(FC.stack(name, cat)); assert(ok.test(v), name + " -> " + v); assert.strictEqual(FC.familyOf(FC.stack(name, cat)), name); } });
t("safeFamily: FontFace names Firefox accepts", () => { const a = FC.safeFamily("MESpv", "Press Start 2P"), b = FC.safeFamily("MESpv", "Press Start 2P "), c = FC.safeFamily("MESfile", "8bit Wonder 2");
	for (const x of [a, c]) assert(/^[A-Za-z]+$/.test(x), x); assert.notStrictEqual(a, b, "different names, different aliases"); assert.strictEqual(a, FC.safeFamily("MESpv", "Press Start 2P"), "stable"); assert(/^[A-Za-z]+$/.test(FC.safeFamily("x", "")));
	assert(/^[A-Za-z]+$/.test(FC.safeFamily("x", "日本語 フォント"))); });
t("quickAdjust: zero = no change, filters at 0% = no change", () => { const d = px([10, 120, 240, 255, 200, 50, 90, 128, 0, 0, 0, 0]), o = new Uint8ClampedArray(d); P.quickAdjust(d, {}); assert.deepStrictEqual(d, o);
	P.quickAdjust(d, { filter: { id: "vivid", amt: 0 } }); assert.deepStrictEqual(d, o); assert.strictEqual(P.adjAny({}), false); assert.strictEqual(P.adjAny({ sat: 3 }), true); assert.strictEqual(P.adjAny({ filter: { id: "bw", amt: 0 } }), false); });
t("quickAdjust sliders do what they say", () => {
	const one = (a, c) => { const d = px([c[0], c[1], c[2], 255]); P.quickAdjust(d, a); return Array.from(d.slice(0, 3)); };
	let g = one({ sat: -100 }, [200, 60, 30]); assert(Math.abs(g[0] - g[1]) <= 1 && Math.abs(g[1] - g[2]) <= 1, "saturation -100 = grey " + g);
	g = one({ sat: 60 }, [160, 120, 100]); assert(g[0] - g[2] > 60, "more saturated " + g);
	g = one({ temp: 60 }, [128, 128, 128]); assert(g[0] > 140 && g[2] < 116, "warmer = more red, less blue " + g); g = one({ temp: -60 }, [128, 128, 128]); assert(g[2] > g[0], "cooler");
	g = one({ tint: 60 }, [128, 128, 128]); assert(g[1] < 115, "tint + = magenta (less green) " + g);
	assert.deepStrictEqual(one({ bright: 80 }, [0, 0, 0]), [0, 0, 0], "black stays black"); assert.deepStrictEqual(one({ bright: 80 }, [255, 255, 255]), [255, 255, 255], "white stays white"); assert(one({ bright: 50 }, [100, 100, 100])[0] > 120);
	assert(Math.abs(one({ contrast: 70 }, [128, 128, 128])[0] - 128) <= 1, "contrast pivots on mid-grey"); assert(one({ contrast: 70 }, [200, 200, 200])[0] > 220); assert(one({ contrast: -70 }, [200, 200, 200])[0] < 180);
	const dk = one({ sh: 80 }, [40, 40, 40])[0] - 40, lt = one({ sh: 80 }, [220, 220, 220])[0] - 220; assert(dk > 25 && lt < 3, "shadows lift darks, not lights " + dk + " " + lt);
	const hd = 230 - one({ hi: -80 }, [230, 230, 230])[0], hl = 30 - one({ hi: -80 }, [30, 30, 30])[0]; assert(hd > 25 && hl < 3, "highlights pull lights down " + hd + " " + hl);
	assert(one({ bl: -80 }, [25, 25, 25])[0] < 15, "blacks deeper"); assert(one({ wh: 80 }, [225, 225, 225])[0] > 240, "whites brighter");
	g = one({ vib: 80 }, [120, 110, 100]); const s1 = g[0] - g[2]; g = one({ vib: 80 }, [250, 20, 20]); assert(s1 > 20, "dull colour gets more vivid " + s1); });
t("quickAdjust filters + intensity, alpha kept, transparent skipped", () => {
	for (const f of P.QFILTERS) { const d = px([180, 90, 40, 200]); P.quickAdjust(d, { filter: { id: f.id, amt: 100 } }); assert.strictEqual(d[3], 200, f.id + " alpha"); }
	const full = px([180, 90, 40, 255]), half = px([180, 90, 40, 255]); P.quickAdjust(full, { filter: { id: "bw", amt: 100 } }); P.quickAdjust(half, { filter: { id: "bw", amt: 50 } });
	assert(Math.abs(full[0] - full[2]) <= 1, "B&W is grey"); assert(Math.abs(half[0] - (180 + full[0]) / 2) <= 1, "50% = half way");
	const tr = px([10, 20, 30, 0]); P.quickAdjust(tr, { bright: 90, sat: 50 }); assert.deepStrictEqual(Array.from(tr), [10, 20, 30, 0]);
	const n = P.adjNorm({ sat: 500, temp: "x", filter: { id: "nope", amt: 5 } }); assert.strictEqual(n.sat, 100); assert.strictEqual(n.temp, 0); assert.strictEqual(n.filter, null);
	assert.deepStrictEqual(P.adjNorm({ filter: { id: "sepia" } }).filter, { id: "sepia", amt: 100 }); });
t("round 11: text box encloses the drawn pixels (textFrameBox)", () => {
	const lay = { pad: 40, mw: 300, bh: 70 }, f0 = P.textFrameBox(lay, null, 3);
	assert.deepStrictEqual([f0.u0, f0.v0, f0.u1, f0.v1], [37, 37, 343, 113], "no ink: the text box plus the gap");
	const f = P.textFrameBox(lay, { x: 30, y: 25, w: 340, h: 100 }, 3);
	assert.deepStrictEqual([f.u0, f.v0, f.u1, f.v1], [28, 23, 372, 127], "grown to every drawn pixel (+2)");
	assert.deepStrictEqual([f.gl, f.gr, f.gt, f.gb], [12, 32, 17, 17], "per-side offsets from the text box");
	const small = P.textFrameBox(lay, { x: 50, y: 50, w: 10, h: 10 }, 3); assert.deepStrictEqual([small.u0, small.u1], [37, 343], "ink inside the box: box unchanged");
	assert.strictEqual(P.textFrameBox(lay, { x: 0, y: 0, w: 0, h: 0 }, 3).u0, 37, "empty ink ignored"); });
t("round 11: textHold keeps a text drawn in a font this browser cannot draw", () => {
	const base = { web: true, available: false, failed: false, real: true, font: "'Press Start 2P', cursive" };
	assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: undefined })), true, "reopened project: pixels assumed in its font"); assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: undefined, failed: true })), false, "round 12: reopened project whose font never comes: editable");
	assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: base.font, failed: true })), false, "round 12: font failed (or cannot load): editable again, never stuck");
	assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: "Georgia, serif" })), true, "font just picked, still loading: old look kept");
	assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: "Georgia, serif", failed: true })), false, "just picked and failed: fallback");
	assert.strictEqual(P.textHold(Object.assign({}, base, { drawn: "" })), false, "already a fallback: redraw is no loss");
	assert.strictEqual(P.textHold(Object.assign({}, base, { available: true })), false); assert.strictEqual(P.textHold(Object.assign({}, base, { web: false })), false, "installed fonts are never held");
	assert.strictEqual(P.textHold(Object.assign({}, base, { real: false })), false, "a new text (4x4 canvas) is drawn"); assert.strictEqual(P.textHold(null), false); });
t("round 12: fxNorm keeps the text letters-only switch", () => { assert.strictEqual(P.fxNorm({ tall: true, color: { on: true } }).tall, true); assert.strictEqual(P.fxNorm({ color: { on: true } }).tall, undefined); });
t("round 11: fontFileMatch finds texts that used a font file", () => {
	assert(P.fontFileMatch(["8bit Font", "sans-serif"], "8bit Font", "MESfilebitFontxa"), "pre-round-10 projects stored the file name");
	assert(P.fontFileMatch(["MESfilebitFontxa", "8bit Font", "sans-serif"], "8bit font", "MESfilebitFontxa"), "round 10 alias");
	assert(P.fontFileMatch(["MESfileOldxb", "8bit Font", "sans-serif"], "8bit Font", "MESfilebitFontxa"), "another alias, same file name");
	assert(!P.fontFileMatch(["Georgia", "8bit Font"], "8bit Font", "MESfilebitFontxa"), "only a fallback entry of an unrelated stack");
	assert(!P.fontFileMatch(["Arial", "sans-serif"], "8bit Font", "MESfilebitFontxa")); });
t("per-letter text size", function () {
	var r = P.sizeSet(null, 6, 0, 3, 1.5); assert.deepStrictEqual(r, [1.5, 1.5, 1.5, 1, 1, 1]);
	assert.deepStrictEqual(P.sizeEdit(r, "abcdef", "abXcdef"), [1.5, 1.5, 1.5, 1.5, 1, 1, 1]);   // typing inside the big part -> big
	assert.deepStrictEqual(P.sizeEdit(r, "abcdef", "def"), [1, 1, 1]);
	assert.deepStrictEqual(P.sizeNorm([2, 2]), { rsz: null, k: 2 }); assert.strictEqual(P.sizeNorm([1, 2]).k, null);
	var segs = P.textSegs("0011", [1, 2, 2, 2], 0, 4, 0); assert.deepStrictEqual(segs.map(function (g) { return [g.s, g.e, g.m, g.k]; }), [[0, 1, 0, 1], [1, 2, 0, 2], [2, 4, 1, 2]]);
	assert.deepStrictEqual(P.lineScales([{ start: 0, end: 2 }, { start: 3, end: 3 }, { start: 3, end: 4 }], [1, 2, 1, 1]), [2, 1, 1]);
	assert.deepStrictEqual(P.lineScales([{ start: 0, end: 2 }], null), [1]); });
t("text on an ellipse", () => {
  assert.ok(Math.abs(P.ellipseTable(100, 100).P - 2 * Math.PI * 100) < 0.1);
  const top = P.pathPlace({ rx: 100, ry: 100, adv: [10, 10, 10], start: 0, dir: 1, align: "center" });
  assert.ok(Math.abs(top.chars[1].x) < 1e-6 && Math.abs(top.chars[1].y + 100) < 1e-6 && Math.abs(top.chars[1].uy + 1) < 1e-6);   // middle letter at the top, standing outside
  assert.ok(top.chars[0].x < 0 && top.chars[2].x > 0 && top.bounds.length === 4);
  const bot = P.pathPlace({ rx: 100, ry: 60, adv: [10, 10], start: 180, dir: -1, align: "center" });
  assert.ok(bot.chars[0].x < bot.chars[1].x && Math.abs(bot.chars[0].uy + 1) < 0.05);   // bottom: reads left to right, standing inside
  assert.ok(Math.abs(P.ellipseDist(100, 50, 0, -60) - 10) < 1e-6 && Math.abs(P.ellipseDist(100, 50, 70, 0) - 30) < 1e-6);
});
t("despill: green / blue / red screens only, inside the region", function () {
	assert.strictEqual(P.spillChannel([0, 255, 0]), 1); assert.strictEqual(P.spillChannel([30, 60, 220]), 2); assert.strictEqual(P.spillChannel([255, 255, 255]), -1); assert.strictEqual(P.spillChannel([255, 255, 0]), -1); assert.strictEqual(P.spillChannel([0, 0, 0]), -1);
	var d = new Uint8ClampedArray([20, 90, 30, 255, 200, 200, 200, 255, 10, 120, 10, 255, 0, 255, 0, 0]);
	assert.strictEqual(P.despill(d, 4, 1, [0, 255, 0], [1, 1, 0, 1]), 1); assert.deepStrictEqual(Array.from(d.slice(0, 12)), [20, 30, 30, 255, 200, 200, 200, 255, 10, 120, 10, 255]);
	assert.strictEqual(P.despill(d, 4, 1, [255, 255, 255], null), 0); });
t("what a device can hold", function () {
	var pc = P.deviceLimit({ ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", touch: 0 }), ipad = P.deviceLimit({ ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", touch: 5 }), iph = P.deviceLimit({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)" }), weak = P.deviceLimit({ ua: "Linux; Android 14", mem: 2 });
	assert.ok(!pc.small && pc.area === 120e6 && P.deviceLimit().area === 120e6); assert.ok(ipad.small && iph.small && iph.area === 4096 * 4096 && weak.area < iph.area);
	var s = P.limitScale(8064, 6048, iph.px, iph.area); assert.ok(Math.floor(8064 * s) * Math.floor(6048 * s) <= iph.area && s > 0.58); assert.strictEqual(P.limitScale(4032, 3024, iph.px, iph.area), 1); assert.ok(20000 * P.limitScale(20000, 100, iph.px, iph.area) <= 8192); });
console.log(n + " checks ok");
