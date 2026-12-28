"""MES Upscale for Mac and Windows = mes.fm/upscale (see ../../build-www.py) + big.js (pictures of any size, straight to the disk)."""
import shutil
from pathlib import Path

SLUG = "upscale"
START = '<div class="tu up" id="up">'
ALSO = ['<div class="up-cmp" id="up-cmp" hidden role="dialog" aria-label="Compare before and after">']
CUT = ['<div class="tu-seo">', '<div class="tu-card tu-card--tint up-priv">']
VENDOR = ["ort", "tess"]
FILES = [("upscale/models/" + n, "models/" + n) for n in ("realesr-general-x4v3.onnx", "realesr-animevideov3-256.onnx", "LICENSE-Real-ESRGAN.txt")] + [("upscale/img/sample.jpg", "page/img/sample.jpg")]
DROP = ["/main_js/tab-progress.js"]
HTML = [
    ("you can also paste (Ctrl+V)", 'you can also paste (<span class="up-pk">Ctrl+V</span>)'),
    ("⬇ Download all (ZIP)", "Save all…"), ("⬇ Download</button>", "Save…</button>"),
    ("Runs on your device. The first AI upscale downloads a small model (5 MB or less) and keeps it in your browser.", "Runs on this computer. Nothing is uploaded."),
    ('<div class="up-eng" id="up-eng">', """<div class="up-field2"><span class="tu-label">When a picture is done</span>
				<label class="up-auto"><input type="checkbox" id="up-auto"> Save it by itself into a folder</label>
				<span class="tu-note" id="up-auto-n"></span></div>
			<div class="up-field2"><label class="tu-label" for="up-hw">Work with</label> <select id="up-hw" class="tu-input"><option value="gpu">Graphics card (fastest)</option><option value="cpu">Processor</option></select></div>
			<div class="up-eng" id="up-eng">"""),
]
JS = [
    ("window.ort.env.wasm.numThreads = 1;", 'window.ort.env.wasm.numThreads = window.crossOriginIsolated ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)) : 1; window.ort.env.wasm.wasmPaths = location.origin + "/vendor/ort/"; window.ort.env.webgpu.powerPreference = "high-performance";'),
    ('"/upscale/models/" + m.file', '"/models/" + m.file'), ("window.caches ? caches.open(CACHE)", "false ? caches.open(CACHE)"), ('"/upscale/img/sample.jpg"', '"/page/img/sample.jpg"'),
    ("/[?&]cpu=1/.test(location.search)", "MESUpDesk.cpu()"),
    ("function tileOpt(key, prov) { var m = U.MODELS[key];", 'function tileOpt(key, prov) { var m = U.MODELS[key]; prov = prov || (MESUpDesk.cpu() ? "wasm" : null);'),
    ('⚡ <b>Using your graphics chip</b> (WebGPU): fast. Runs on your device, nothing is uploaded.', '⚡ <b>Using the graphics card</b><span id=up-gpu></span>. Nothing is uploaded.'),
    ('🐢 <b>Using the processor</b>: your browser did not offer the graphics chip (WebGPU), so big pictures take a while. Chrome, Edge or Brave on a computer are fastest.', '<b>Using the processor</b>: slower than a graphics card, so big pictures take a while. Nothing is uploaded.'),
    ('"Runs on your device. The first AI upscale downloads a small model (5 MB or less) and keeps it in your browser." + (navigator.gpu ? "" : " <b>No WebGPU in this browser</b>: it will use the processor, which is slower.")', '"The AI runs on this computer. Nothing is uploaded."'),
    ('" · on the processor (no WebGPU)"', '" · on the processor"'), ('"Downloading the AI model… "', '"Loading the AI model… "'), ("Getting the letter reader ready (first time only)…", "Getting the letter reader ready…"),
    ("	function target(it) { ", "	function target(it) { var t = target0(it); if (t.tooBig && MESUpBig.limits(t.W, t.H)) { t.tooBig = false; t.big = true; } return t; }\n	function target0(it) { "),
    ("too big for a browser (max 16,384 px a side, 80 MP)", "too big (at most 1,000 megapixels, 100,000 px a side)"), ("Too big for a browser: choose a smaller size", "Too big: at most 1,000 megapixels. Choose a smaller size"),
    ("var it = { id: ++seq, file: f,", "var it = { id: ++seq, file: f, deskPath: f.deskPath || \"\","),
    ("This browser cannot open that file", "This picture can't be read"),
    ("	function add(files) {", "	function add(files) { files = MESUpDesk.take(files); if (!files.length) return;"),
    ('"</b> px · " + fmtB(it.out.blob.size)', '"</b> px · " + fmtB(it.out.size || it.out.blob.size)'),
    ("if (it.status === \"busy\") meta +=", "if (t.big && it.status === \"wait\") meta += ' · <span class=\"up-ok\">very big: written straight into a PNG file</span>';\n			if (it.status === \"busy\") meta +="),
    ("""'<button type="button" data-a="cmp" class="up-b-p">Compare</button><button type="button" data-a="dl">⬇ Save</button><button type="button" data-a="cp" title="Copy the upscaled picture">📋 Copy</button>' + """, "MESUpDesk.buttons(it) + "),
    (""" + '<button type="button" data-a="ed" title="Open the result in the MES Photo Editor">Edit</button>'""", ""),
    ("	function act(it, a) {\n", "	function act(it, a) {\n		if (MESUpDesk.act(it, a)) return;\n"),
    ('var send = location.protocol === "http:" ? Promise.resolve({ ok: true }) : fetch(REP_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || "error"); return j; }); });', 'var send = MESDesk.call("report", body);'),
    ("The picture stays on your device.", "The picture stays on this computer."),
    ("	function download(blob, name) {", "	function download(blob, name) { return MESUpDesk.save(blob, name);"),
    ("use Download instead", "use Save instead", 2), ("⬇ Download the upscaled picture", "Save the upscaled picture…", 2),
    ("		var t = target(it), mode = U.MODES[S.mode], t0 = performance.now();\n", "		var t = target(it), mode = U.MODES[S.mode], t0 = performance.now(); if (t.big) return MESUpDesk.big(it, t, prog);\n"),
    ("if (!it.base) it.canvas = null;", "if (!it.base) it.canvas = null; return MESUpDesk.finished(it);"),
    ("if (!U.MODES[S.mode].ai) prog(1);", "if (!U.MODES[S.mode].ai && !it.out.path) prog(1);"),
    ("done += n; var f = done / total,", "done += n; var f = Math.min(1, done / total), "),
    ("Promise.all([it.canvas || createImageBitmap(it.out.blob), pic(it)])", "Promise.all([it.canvas || it.out.look || createImageBitmap(it.out.blob), pic(it)])"),
    ("if (C.bm && C.bm.close) C.bm.close();", "if (C.bm && C.bm.close) C.bm.close(); MESUpDesk.closed();"),
    ("window.Tesseract.createWorker(\"eng\", 1, {", 'window.Tesseract.createWorker("eng", 1, { workerPath: "/vendor/tess/worker.min.js", corePath: "/vendor/tess/tesseract-core-simd-lstm.wasm.js", langPath: "/vendor/tess", workerBlobURL: false,'),
    ("window.MESUpscaleDebug = {", "window.MESUpscaleApp = window.MESUpscaleDebug = { U: U, C: C, session: function (k) { return session(k, function () {}); }, runTile: runTile, tileOpt: tileOpt, reset: function () { sessions = {}; provider = null; engNote(); changed(); }, stop: function () { stopReq = true; }, stopped: function () { return stopReq; }, running: function () { return running; }, hasAlpha: hasAlpha, key: settingsKey, target: target, draw: function (it) { drawItem(it); summary(); }, open: openCmp, close: closeCmp, zoom: zoomAt, fit: function () { C.fit = true; layoutCmp(); drawCmp(); }, copy: copyPic, blob: ensureBlob, toast: toast, fmtB: fmtB,"),
]
CSS = """
#up{position:fixed;inset:0;margin:0;padding:0;max-width:none;display:grid;grid-template-columns:23em minmax(0,1fr);grid-template-rows:auto auto auto auto minmax(0,1fr);background:#f6f5fa;color:#1f2328;font-size:14px}
#up .up-opts{grid-column:1;grid-row:1/-1;margin:0;border-radius:0;border-width:0 1px 0 0;overflow:auto;padding:1em 1.1em;box-shadow:none}
#up .up-opts .up-grid{grid-template-columns:minmax(0,1fr);gap:1.15em}
#up .up-seg{display:flex}#up .up-seg button{flex:1 1 auto;white-space:nowrap}#up #up-mode button{flex:1 1 45%}
#up .up-drop{margin:1em 1.2em .4em}
#up.has-items .up-drop{padding:.7em 1em}#up.has-items .up-drop-ico,#up.has-items .up-drop-s,#up.has-items #up-sample{display:none}#up.has-items .up-drop{display:flex;align-items:center;justify-content:center;gap:1em}#up.has-items .up-drop-b,#up.has-items .up-drop-t{margin:0}
#up:not(.has-items) .up-drop{grid-row:1/-1;grid-column:2;margin:1.2em;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:1.15em}
#up .up-bar,#up .up-prog,#up .up-st{margin-left:1.2em;margin-right:1.2em}#up .up-bar{margin-top:.5em}
#up .up-prog,#up .up-st{grid-column:2}#up:not(.has-items) .up-st{display:none}
#up .up-list{overflow:auto;padding:.2em 1.2em 1.2em}
#up .up-btns [data-a=rm]{color:inherit}
.up-field2{margin-top:1.15em}.up-auto{display:block;font-weight:400;margin:.2em 0;cursor:pointer}
.up-links{margin-top:.9em;font-size:.92em;display:flex;flex-wrap:wrap;gap:.3em 1.2em}.up-links a{color:#6d28d9;font-weight:600}body.dark-mode #up .up-links a{color:#c4b5fd}
.up-link{all:unset;cursor:pointer;color:#6d28d9;text-decoration:underline}body.dark-mode #up .up-link{color:#c4b5fd}
html body.dark-mode #up{background:#16181c;color:#e6e6e6}body.dark-mode #up .up-opts{background:#1d2025;border-color:#33383f}
.up-cmp.is-big .up-cmp-copy,.up-cmp.is-big #up-cmp-dl,.up-cmp.is-big .up-cmp-z{display:none}
.is-drag #up .up-drop{border-color:#6d28d9;background:#efe9fb}body.dark-mode.is-drag #up .up-drop{background:#2a2140}
@media (max-width:820px){#up{grid-template-columns:minmax(0,1fr);grid-template-rows:none;display:block;overflow:auto}#up .up-opts{border-width:1px 0 0;margin-top:1em}#up .up-list{overflow:visible}}
"""


def after(www):
    f = www / "index.html"
    s = f.read_text()
    tag = '<script src="/js/upscale.js"></script>'
    assert s.count(tag) == 1
    f.write_text(s.replace(tag, '<script src="/js/big.js"></script>\n' + tag))
    shutil.copy(Path(__file__).with_name("big.js"), www / "js" / "big.js")
