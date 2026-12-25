"""What the everyday tools need changed inside MES Tools. Code from other sites is packed in (stores do not allow programs that load code later);
data that is too large to pack (AI models, reading data of 80 languages, Google's fonts) is fetched when its button is pressed."""
import json
import re
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
CDNJS, NPM = "https://cdnjs.cloudflare.com/ajax/libs/", "https://cdn.jsdelivr.net/npm/"
VENDOR = [
    dict(url=NPM + "tesseract.js@6.0.1/dist/", to="/vendor/tess/", dir="tess", files=["tesseract.min.js", "worker.min.js",
         (NPM + "tesseract.js-core@6.0.0/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"), (NPM + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz")]),
    dict(url=CDNJS + "pdf.js/3.11.174/", to="/vendor/pdfjs/", dir="pdfjs", files=["pdf.min.js", "pdf.worker.min.js"]),
    dict(url=NPM + "onnxruntime-web@1.22.0/dist/", to="/vendor/ort/", dir="ort", files=["ort.all.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]),
    dict(url=NPM + "@huggingface/transformers@3.7.6/dist/", to="/vendor/transformers/", dir="transformers", files=["transformers.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]),
    dict(url=NPM + "mp4-muxer@5.2.2/build/", to="/vendor/mp4-muxer/", dir="mp4-muxer", files=["mp4-muxer.js"]),
    dict(url=NPM + "@twemoji/svg@15.0.0/", to="/vendor/twemoji/", dir="twemoji"),
]
# the reading data of English is in the app; other languages come from the internet the first time they are used
TESS = 'workerPath: location.origin + "/vendor/tess/worker.min.js", corePath: location.origin + "/vendor/tess/tesseract-core-simd-lstm.wasm.js", workerBlobURL: false, '
TESS_EN = TESS + 'cacheMethod: "none", langPath: location.origin + "/vendor/tess", '
ORT = 'window.ort.env.wasm.numThreads = 1; window.ort.env.wasm.wasmPaths = location.origin + "/vendor/ort/"; '
TF = 'm.env.backends.onnx.wasm.wasmPaths = location.origin + "/vendor/transformers/"; m.env.backends.onnx.wasm.numThreads = 1; '
LXO = {"/latex/js/latex-ocr.js": [
    ('try { window.ort.env.logLevel = "error"; } catch (e) {}', 'try { window.ort.env.logLevel = "error"; } catch (e) {} ' + ORT),
    ("return window.Tesseract.createWorker(S.lang, 1, {", 'return window.Tesseract.createWorker(S.lang, 1, { ' + TESS[:-2] + ', ...(S.lang === "eng" ? { cacheMethod: "none", langPath: location.origin + "/vendor/tess" } : {}),'),
]}
FILE_WORDS = dict(LXO)
MJ = """window.MathJax = { tex: { inlineMath: [['$', '$'], ['\\\\(', '\\\\)']], displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']], processEnvironments: true, processRefs: true, tags: 'ams',
	macros: { xleftrightarrow: ['\\\\overset{#1}{\\\\longleftrightarrow}', 1], xLeftrightarrow: ['\\\\overset{#1}{\\\\Longleftrightarrow}', 1] } }, options: { enableMenu: false }, startup: { typeset: false } };
(function () { var s = document.createElement('script'); s.src = '%smathjax/3.2.2/es5/tex-svg.min.js'; document.head.appendChild(s); })();
""" % CDNJS

_cg = (ROOT / "mes.fm/cryptography/js/cryptography.js").read_text(encoding="utf-8")
def _between(a, b):
    """from the first words up to (not with) the last ones: whole parts of the script the app goes without"""
    i = _cg.index(a)
    return _cg[i:_cg.index(b, i)]
CRYPTO = {"cut": ['<section class="cg-pane" data-pane="aes"'],
    "html": [('<button type="button" data-b="512">512</button><button type="button" data-b="1024">1024</button>', '<button type="button" data-b="256">256</button>'),
             ('			<button type="button" role="tab" data-t="aes">Encrypt with a password</button>\n', ""),
             ("				<li><strong>Encrypt with a password</strong>: real AES-256-GCM encryption of text or files with your browser's Web Crypto.</li>\n", ""),
             ("For real secrets use the password tab (AES-256-GCM) or a proper app.", 'For real secrets use a proper app, or the password tab on <a href="https://mes.fm/cryptography">mes.fm/cryptography</a>.'),
             ("				<dt>How strong is the password encryption?</dt><dd>AES-256 itself has never been broken. The weak point is the password: the page estimates how long a guessing attack would take, so use a long passphrase.</dd>\n", "")],
    "js": [(_between("/* MES Quantum Cryptography (#qc,", "/* MES Cryptography Lab -- UI"), ""),
           (_between("	/* =================== AES =================== */", "	/* =================== Encoders"), ""),
           ('"hash", "aes", "enc", "mod"], inited', '"hash", "enc", "mod"], inited'), (" aes: initAes,", ""),
           ('err("cg-rsaerr"); KEYOBJ = k;', 'if (k.bits > 512) { err("cg-rsaerr", "This app teaches RSA with small keys: use primes of at most 256 bits. Longer keys are on mes.fm/cryptography."); KEYOBJ = null; $("cg-rsakey").innerHTML = ""; $("cg-rsamsg").innerHTML = ""; return; } err("cg-rsaerr"); KEYOBJ = k;')]}

# the web page loads the letters as a web font of the CDN; drawings (SVG) need no font files. The start of the script is where MathJax gets its settings
FILE_WORDS["/latex/js/latex.js"] = [('(function () {\n\t"use strict";\n\n\tvar source = document.getElementById("latex-source");', MJ + '(function () {\n\t"use strict";\n\n\tvar source = document.getElementById("latex-source");')]

PATCH = {
    "translate": {"js": [
        ("return window.Tesseract.createWorker(langs.split(\"+\"), 1, { logger", "return window.Tesseract.createWorker(langs.split(\"+\"), 1, { " + TESS + '...(langs === "eng" ? { cacheMethod: "none", langPath: location.origin + "/vendor/tess" } : {}), logger')]},
    "font-finder": {"js": [('window.Tesseract.createWorker("eng", 1, { logger', 'window.Tesseract.createWorker("eng", 1, { ' + TESS_EN + "logger")]},
    "latex": {"wrap": "page-content"},
    "symbols": {"wrap": "page-content"},
    # the names of the drawings, as @twemoji/api works them out
    "emoji": {"wrap": "page-content", "html": [("The one exception: expanding an emoji fetches its high-resolution artwork from the public Twemoji CDN (so the export looks sharp at any size, not just your device's own emoji font) &mdash; that's a request for public emoji artwork, not anything of yours.",
        "The sharp drawings are part of the app: Twemoji, by Twitter, Inc. and other contributors, licensed under CC BY 4.0.")], "js": [("""return window.twemoji && window.twemoji.convert && window.twemoji.convert.toCodePoint
				? window.twemoji.convert.toCodePoint(emoji)
				: null;""", """return Array.from(emoji.indexOf("\\u200d") < 0 ? emoji.replace(/\\ufe0f/g, "") : emoji).map(function (c) { return c.codePointAt(0).toString(16); }).join("-");""")]},
    # reading posts of other sites, their picture searches and a detector on somebody's server stay on the website; pictures, videos and text are checked here
    "ai-detector": {
        "css": "#aid-postf,#aid-post,#aid-gocopy,#aid-dkgo,#aid-dkprog,#aid-dkout,.aid-dk{display:none!important}",
        "js": [("m.env.allowLocalModels = false;", "m.env.allowLocalModels = false; " + TF)]},
    "parallax": {"drop": ["/main_js/cloud-files.js"], "css": "#px-cloudrow,#px-cphoto,#px-tovideo{display:none!important}", "js": [
        ('return imp(THREE_URL).catch(function () { return imp("https://unpkg.com/three@0.170.0/build/three.module.min.js"); })', "return imp(THREE_URL)"),
        ("$(\"px-cloudrow\").innerHTML = '<p class=\"tu-note\">The cloud script did not load. Reload the page to try again.</p>'", "$(\"px-cloudrow\").hidden = true"),
        ('depthT = setTimeout(function () {\n', 'depthT = setTimeout(function () {\n			if (!CUT.c) return;   // closed meanwhile\n')]},
    "ping": {"html": [("a web page can't send real <code>ping</code> (ICMP) packets, so this test sends tiny web requests instead and times the round trip.", "this test sends tiny web requests and times the round trip."),
                      ('<label class="pg-check"><input type="checkbox" id="pg-title"> Show', '<label class="pg-check" hidden><input type="checkbox" id="pg-title"> Show'), ("keeps its pace while you use another tab, the browser tab can show the latest ping, and", "keeps its pace while you use another program, and")]},
    "clock": {"html": [('<label class="ck-check"><input type="checkbox" id="ck-title">', '<label class="ck-check" hidden><input type="checkbox" id="ck-title">'),
                       ("				<li><strong>Time in the browser tab.</strong> Turn on <em>Time in the browser tab</em> to glance at the time while you work in another window.</li>\n", "")]},
    "file-check": {"html": [("a web page can't scan your computer. It can't", "this app can't scan your whole computer. It can't")]},
    "mic-test": {"html": [("Browser sound processing", "Sound processing")]},
    "shaders": {"css": "#shx-tovideo,#shx-tophoto,#shx-clip{display:none!important}"},
    "sfx": {"css": "#sx-audio{display:none!important}"},
    "plants": {"drop": ["/main_js/cloud-files.js"]},
    "workout-planner": {"drop": ["/main_js/hive.js", "/main_js/hive-store.js"], "css": "#wp-hivebtn,#wp-hive{display:none!important}"},
    # real encryption (AES) stays on the website: the app holds none that would have to be reported. RSA here is for learning, with small numbers
    "cryptography": CRYPTO,
}


def twemoji(b):
    """the drawings of the emoji the tool shows (all skin tones), out of the 3,700 of the package"""
    from importlib import import_module
    get = import_module("bundle").get if "bundle" in __import__("sys").modules else __import__("__main__").get
    js = (ROOT / "mes.fm/emoji/js/emoji.js").read_text(encoding="utf-8")
    js = re.sub(r"\\u\{([0-9a-fA-F]+)\}", lambda m: chr(int(m[1], 16)), js)
    js = re.sub(r"((?:\\u[0-9a-fA-F]{4})+)", lambda m: json.loads('"' + m[1] + '"'), js)
    TONE = {"%x" % c for c in range(0x1F3FB, 0x1F400)}
    norm = lambda s: "-".join(x for x in s.split("-") if x not in TONE and x != "fe0f")
    want = {norm("-".join("%x" % ord(c) for c in s)) for s in re.findall(r"""["']([^"'\s\x00-\x7f][^"']{0,20})["']""", js)}
    out, n = b.www / "vendor" / "twemoji", 0
    out.mkdir(parents=True, exist_ok=True)
    with tarfile.open(get("twemoji-svg-15.0.0.tgz", "https://registry.npmjs.org/@twemoji/svg/-/svg-15.0.0.tgz")) as t:
        for m in t.getmembers():
            f = m.name.split("/")[-1]
            if f.endswith(".svg") and norm(f[:-4]) in want:
                (out / f).write_bytes(t.extractfile(m).read())
                n += 1
    print("  %d emoji drawings" % n)


def EXTRA(b):
    twemoji(b)
