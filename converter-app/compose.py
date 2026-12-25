"""The inside of MES Converter, shared by the phone app (build-www.py) and the program for Mac and Windows (desktop-shell/apps/converter/build.py):
app.html + app.css + the scripts of this folder, and the libraries, packed in (no connection is ever needed). pieces(www) copies the files, parts() gives HTML and CSS.
Try it without an app: python3 converter-app/compose.py <folder> writes a plain web page for a local server."""
import json
import shutil
import sys
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent
ROOT = APP.parent
CACHE = APP / "vendor-cache"     # git-ignored
NPM, CDNJS = "https://cdn.jsdelivr.net/npm/", "https://cdnjs.cloudflare.com/ajax/libs/"
VENDOR = {
    "mediabunny.min.mjs": NPM + "mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs",
    **{"mediabunny-%s-encoder.min.mjs" % k: NPM + "@mediabunny/%s-encoder@1.66.8/dist/bundles/mediabunny-%s-encoder.min.mjs" % (k, k) for k in ("mp3", "aac", "flac")},
    **{"mediabunny-%s-encoder.worker.js" % k: NPM + "@mediabunny/%s-encoder@1.66.8/dist/bundles/mediabunny-%s-encoder.worker.js" % (k, k) for k in ("mp3", "aac", "flac")},
    "gifenc.esm.js": NPM + "gifenc@1.0.3/dist/gifenc.esm.js",
    "mozjpeg/mozjpeg_enc.js": NPM + "@jsquash/jpeg@1.6.0/codec/enc/mozjpeg_enc.js", "mozjpeg/mozjpeg_enc.wasm": NPM + "@jsquash/jpeg@1.6.0/codec/enc/mozjpeg_enc.wasm",
    "webp/webp_enc_simd.js": NPM + "@jsquash/webp@1.5.0/codec/enc/webp_enc_simd.js", "webp/webp_enc_simd.wasm": NPM + "@jsquash/webp@1.5.0/codec/enc/webp_enc_simd.wasm",
    "avif/avif_enc.js": NPM + "@jsquash/avif@2.1.1/codec/enc/avif_enc.js", "avif/avif_enc.wasm": NPM + "@jsquash/avif@2.1.1/codec/enc/avif_enc.wasm",
    "libarchive/libarchive.js": NPM + "libarchive.js@2.0.2/dist/libarchive.js", "libarchive/worker-bundle.js": NPM + "libarchive.js@2.0.2/dist/worker-bundle.js", "libarchive/libarchive.wasm": NPM + "libarchive.js@2.0.2/dist/libarchive.wasm",
    "pdf-lib.min.js": CDNJS + "pdf-lib/1.17.1/pdf-lib.min.js", "pdfjs/pdf.min.js": CDNJS + "pdf.js/3.11.174/pdf.min.js", "pdfjs/pdf.worker.min.js": CDNJS + "pdf.js/3.11.174/pdf.worker.min.js",
}
HIDDEN = {"upng.js": CDNJS + "upng-js/2.1.0/UPNG.min.js", "pako.js": CDNJS + "pako/2.1.0/pako.min.js"}   # both go into upng.mjs
SCRIPTS = ["core.js", "compress.js", "docs.js", "app.js"]


def get(name, url):
    f = CACHE / name.replace("/", "_")
    if not f.exists():
        CACHE.mkdir(exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=120) as r:
            f.write_bytes(r.read())
    return f


def pieces(www):
    for n, u in VENDOR.items():
        to = www / "vendor" / n
        to.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(get(n, u), to)
        if n.endswith("-encoder.min.mjs"):
            s = to.read_text(encoding="utf-8")
            assert 'from"mediabunny"' in s
            to.write_text(s.replace('from"mediabunny"', 'from"./mediabunny.min.mjs"'), encoding="utf-8")
    up, pa = (get(n, u).read_text(encoding="utf-8") for n, u in HIDDEN.items())
    wrap = "const %s = (function () { const module = { exports: {} }, exports = module.exports, require = %s, window = {}; %s\n; return Object.keys(module.exports).length ? module.exports : window.%s; }).call({});\n"
    (www / "vendor" / "upng.mjs").write_text(wrap % ("pako", "undefined", pa, "pako") + wrap % ("UPNG", "() => pako", up, "UPNG") + "export default UPNG;\n", encoding="utf-8")
    (www / "decoder").mkdir()
    for n in ("mesdec.js", "mesdec.wasm", "reader.js"):
        shutil.copy(APP / "decoder" / n, www / "decoder" / n)
    for n in ("core.js", "docs.js", "app.js", "media.mjs", "pic-worker.mjs"):
        shutil.copy(APP / n, www / n)
    (www / "pic-worker.mjs").rename(www / "pic-worker.js")   # one kind of ending for every server of files (Android's and Electron's know .js)
    shutil.copy(ROOT / "tool_apps_src" / "compress" / "lib.js", www / "compress.js")
    shutil.copytree(APP / "licenses", www / "licenses")
    icon = APP / "icon.png"
    if icon.exists():
        shutil.copy(icon, www / "logo.png")


def parts(device, links, drop):
    """device = computer | phone (the page says "phone or tablet" itself), links = what stands right in the bar"""
    read = lambda n: (APP / n).read_text(encoding="utf-8")
    return dict(css=read("app.css"), html=read("app.html").replace("{{LINKS}}", links).replace("{{DROP}}", drop).replace("{{DEVICE}}", device),
                tail="\n".join('<script src="/%s"></script>' % s for s in SCRIPTS) + '\n<script type="module" src="/media.mjs"></script>')


def main():
    www = Path(sys.argv[1])
    if www.exists():
        shutil.rmtree(www)
    www.mkdir(parents=True)
    pieces(www)
    p = parts("computer", '<a href="https://mes.fm/all">More apps</a>', "Drop anything here")
    (www / "index.html").write_text('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MES Converter</title><style>%s</style></head><body>%s%s</body></html>' % (p["css"], p["html"], p["tail"]), encoding="utf-8")


if __name__ == "__main__":
    main()
