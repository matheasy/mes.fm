"""MES Video Editor for Mac and Windows = mes.fm/video (see ../../build-www.py). What the phones change too is in video-app/shared/words.py."""
import importlib.util
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
_s = importlib.util.spec_from_file_location("video_words", ROOT / "video-app" / "shared" / "words.py")
W = importlib.util.module_from_spec(_s)
_s.loader.exec_module(W)
SLUG = "video"
START = '<div class="tu" id="vd">'
CUT = ['<div class="tu-seo">']
VENDOR = ["mp4box", "mp4-muxer", "mediabunny", "transformers", "ort", "rnnoise", "lame"]
LAZY = ["/main_js/denoise.js", "/main_js/openverse.js", "/main_js/ascii-art.js", "/main_js/narrate.js"]
DROP = ["/main_js/tab-progress.js", "/main_js/cloud-files.js"]
FIRST = ["host.js", "convert.js"]
FILES = [("main_js/denoise/deepfilter.onnx", "models/deepfilter.onnx"), ("main_js/denoise/LICENSE-MIT", "models/LICENSE-MIT")]
# Openverse and its sound files, archive.org, Google Fonts, the speech model (huggingface.co): all only when the person uses them
CSP = {"connect-src": "https:", "media-src": "https:", "style-src": "https://fonts.googleapis.com", "font-src": "https://fonts.gstatic.com"}
WORDS = staticmethod(W.words).__func__
HTML = W.HTML
JS = W.JS + [
    ("var f = await e.getFile(); out.push({ name: e.name, size: f.size", "var f = await window.MESDesk.call(\"info\", e.deskPath); out.push({ name: e.name, size: f.size"),   # looking through a folder must not open every file
    ('	function download(blob, name) { ', '	function download(blob, name) { return MESDesk.saveFile(blob, name).then(function (n) { if (n) toast("Saved " + n); return n; }, function (e) { toast("Could not save: " + (e.message || e)); }); '),
    ('list.forEach(function (m, i) { setTimeout(function () { var a = document.createElement("a"); a.href = URL.createObjectURL(m.file); a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); }, i * 500); m.only = false; });',
     'list.reduce(function (p, m) { return p.then(function () { return download(m.file, m.name); }).then(function (n) { if (n) m.only = false; }); }, Promise.resolve()).then(function () { VE.save(); });'),
    ('pm.forEach(function (m) { var a = document.createElement("a"), u = URL.createObjectURL(m.file); a.href = u; a.download = m.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); });',
     'pm.reduce(function (p, m) { return p.then(function () { return download(m.file, m.name); }); }, Promise.resolve());'),
    ('<div class="vd-checks"><label><input type="checkbox" id="vd-x-disk"', '<div class="vd-checks" hidden><label><input type="checkbox" id="vd-x-disk"'), ('disk = $("vd-x-disk") && $("vd-x-disk").checked', "disk = true"),
    ('types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch (e) { return; } }', 'types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch (e) { return; } if (VE.bin.some(function (m) { return m.ref && MESDesk.samePath(m.ref.path, handle.deskPath); })) { toast(handle.name + " is used in this project: choose another name for the export.", 8000); return; } }'),
    ("$(\"vd-projfile\").click();", "$(\"vd-projfile\").click();"),
]
SHARED = {"denoise.js": [
    ("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.all.min.js", "/vendor/ort/ort.all.min.js"), ('ORT_WASM = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/"', 'ORT_WASM = location.origin + "/vendor/ort/"'),
    ('["/main_js/denoise/deepfilter.onnx", "https://huggingface.co/soniqo/DeepFilterNet3-ONNX/resolve/63d8ba442ba900143c468b798e94a04009b2f0c9/deepfilter.onnx"]', '["/models/deepfilter.onnx"]'),
    ("window.caches ? caches.open(CACHE)", "false ? caches.open(CACHE)"), ('new Function("u", "return import(u)")(RNN_URL)', "import(RNN_URL)"),
]}
CSS = W.CSS + """
#vd-app{z-index:1}
#vd-ndlrow{display:none}
"""


def after(www):
    shutil.copy(ROOT / "video-app" / "shared" / "convert.js", www / "js" / "convert.js")
    shutil.copy(Path(__file__).parent / "host.js", www / "js" / "host.js")
