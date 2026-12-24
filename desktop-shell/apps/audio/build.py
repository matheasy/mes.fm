"""MES Audio for Mac and Windows = mes.fm/audio (see ../../build-www.py)."""
SLUG = "audio"
START = '<div class="tu au" id="au" tabindex="-1">'
VENDOR = ["lame", "mp4-muxer", "ort", "rnnoise"]
LAZY = ["/main_js/openverse.js"]
FILES = [("audio/sample-speech.mp3", "page/sample-speech.mp3"), ("main_js/denoise/deepfilter.onnx", "models/deepfilter.onnx"), ("main_js/denoise/LICENSE-MIT", "models/LICENSE-MIT")]
CSP = {"connect-src": "https:", "media-src": "https:"}   # Find free sounds (openverse.org)
HTML = [
    ("(MP4, MOV, WebM, AVI, MKV, WMV). Everything stays on your device.", "(MP4, MOV, WebM, AVI, MKV). Everything stays on this computer."),
    ("Everything stays on your device.", "Everything stays on this computer."),
]
JS = [
    # no ffmpeg in the program: the system reads most files, our own reader does AVI; the rest gets a plain answer
    ("var viaConv = ", "var viaConv = !/\\.(mkv|webm)$/i.test(f.name) && "),
    ("var mod = await import(FF_MOD), inst = new mod.FFmpeg();", 'throw new Error("this kind of file can\'t be read here. mes.fm/convert-video can turn it into an MP4"); var mod, inst;'),
    ("openFiles(e.dataTransfer.files); });", "if (window.MESDesk && MESDesk.audioDrop(e.dataTransfer.files)) return; openFiles(e.dataTransfer.files); });"),
    ("function toggleWin() { var on", "function toggleWin() { if (window.MESDesk) return; var on"),
    ("	function download(blob, name) { ", "	function download(blob, name) { if (window.MESDesk) return MESDesk.saveFile(blob, name).then(function (n) { if (n) toast(T(\"Saved {name} ({size})\", { name: n, size: (blob.size / 1048576).toFixed(1) + \" MB\" })); return n; }).catch(function (e) { toast(T(\"Could not save: {why}\", { why: e.message || e })); }); "),
    ("		download(blob, name); toast(T(\"Saved {name} ({size})\", { name: name, size: mb }));\n	}", "		download(blob, name).then(function (n) { if (n) window.dispatchEvent(new CustomEvent(\"mes-exported\")); });\n	}"),
    ('"/audio/sample-speech.mp3"', '"/page/sample-speech.mp3"'), ('"/main_js/openverse.js?v=1"', '"/js/openverse.js"'),
    ('Made in your browser from scratch', 'Made on this computer from scratch'), ('First use downloads the 8.6 MB model (kept by the browser). ', ''), ('Encoding happens in this browser.', ''),
    ("'<label class=\"mes-tp\" title=\"'", "'<label class=\"mes-tp\" hidden title=\"'"), ('T("Fill the browser window (F)")', '""'),
]
SHARED = {"denoise.js": [
    ("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js", "/vendor/ort/ort.all.min.js"), ('ORT_WASM = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/"', 'ORT_WASM = location.origin + "/vendor/ort/"'),
    ('["/main_js/denoise/deepfilter.onnx", "https://huggingface.co/soniqo/DeepFilterNet3-ONNX/resolve/63d8ba442ba900143c468b798e94a04009b2f0c9/deepfilter.onnx"]', '["/models/deepfilter.onnx"]'),
    ("window.caches ? caches.open(CACHE)", "false ? caches.open(CACHE)"),   # the model is in the program already
    ('new Function("u", "return import(u)")(RNN_URL)', "import(RNN_URL)"),
]}
DROP = ["/main_js/tab-progress.js"]
CSS = """
#au-menus,#au-winbtn,#au-fsbtn,#aus-back .au-web,.mes-tp{display:none!important}
#au.au-win{z-index:1}
"""
