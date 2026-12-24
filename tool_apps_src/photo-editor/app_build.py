"""What the MES Photo Editor apps share (desktop-shell/apps/photo/build.py and photo-app/build-www.py): the libraries and AI models that are packed in,
and the sentences of the page that speak about a browser. where = "computer" or "device", save = the word on the buttons that make a file."""
MJ, PSD = "https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.js", "https://cdn.jsdelivr.net/npm/ag-psd@30.1.1/dist/bundle.js"
ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/"
MODNET = "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_uint8.onnx"
MODNET_REV = "fa2fa546052fba4c08921230a26cc69a333fca12"
ESRGAN = "https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx"
LOCAL_MODELS = {MODNET: "/models/modnet.onnx", ESRGAN: "/models/realesr-general-x4v3.onnx"}
FILES = [("upscale/models/realesr-general-x4v3.onnx", "models/realesr-general-x4v3.onnx"), ("upscale/models/LICENSE-Real-ESRGAN.txt", "models/LICENSE-Real-ESRGAN.txt"),
         ("../tool_apps_src/photo-editor/photo-ai.js", "js/photo-ai.js"), ("main_js/ascii-art.js", "js/ascii-art.js")]
CUT = []   # nothing: the box of the tool ends before the page's text


def html(where):
    return [
        ("Everything stays in your browser.", "Everything stays on this %s." % where),
        ('<script>try{if(!localStorage.getItem(\'pageMode\')){document.documentElement.classList.add(\'page-wide\')}}catch(e){}</script>', "", "?"),
        ('<div class="pe-empty-t">Free photo editor</div>', '<div class="pe-empty-t">MES Photo Editor</div>'),
    ]


def js(where, save):
    return [
        # the menu is no browser window: F and Shift+F have nothing to fill
        ("function toggleWin(auto) { var on", "function toggleWin(auto) { if (window.MESPhotoAI) return; var on"),
        ("	function toggleFs() {\n", "	function toggleFs() {\n		if (window.MESPhotoAI) return;\n"),
        ('ORT = "%sort.all.min.js"' % ORT, 'ORT = "/vendor/ort/ort.all.min.js"'),
        ("s.onload = function () { res(window.ort); }", 's.onload = function () { window.ort.env.wasm.wasmPaths = location.origin + "/vendor/ort/"; window.ort.env.wasm.numThreads = 1; res(window.ort); }'),
        ('"/main_js/ascii-art.js?v=1"', '"/js/ascii-art.js"'), (PSD, "/vendor/ag-psd.js", 2), (MJ, "/vendor/mathjax/tex-svg.js"),
        ("The model downloads once on first use.", "The model for people is part of the app; the one for objects downloads once."),
        ("Adds real detail to small or soft pictures (photos, screenshots, logos). First use downloads a 5 MB AI model and keeps it in your browser; everything", "Adds real detail to small or soft pictures (photos, screenshots, logos). The AI model is part of the app; everything"),
        ("MB AI model is downloaded and kept in your browser.", "MB AI model is downloaded and kept by the app."),
        ("Projects autosaved in this browser and project files opened or saved here", "Projects autosaved by the app and files saved here"),
        ("Too large for a browser: choose", "Too large for this %s: choose" % where), ("to fit the browser", "to fit what this %s can hold" % where), ("That size is too large for a browser", "That size is too large for this %s" % where),
        ("is too large for a browser", "is too large for this %s" % where), ("not available in this browser", "not available on this %s" % where), ("not loaded in this browser", "not loaded here"),
        ("This browser can't copy images", "The picture could not be copied"), ("Works in all modern browsers and most apps", "Works in most apps and on every website"),
        ("This browser can't save ", "This %s can't save " % where, "*"), ('" from this browser\'s autosave', '" from the app\'s autosave', "*"), ("” from this browser's autosave (", "” from the app's autosave (", "?"),
        ("No recent projects in this browser yet.", "No recent projects yet."), ("Its autosave in this browser is deleted.", "Its autosave is deleted."), ("Each project here is kept in this browser (autosave,", "Each project here is kept by the app (autosave,"),
        ("This browser cannot unpack compressed ZIPs", "This %s cannot unpack compressed ZIPs" % where), ("(browser storage is full)", "(the storage is full)"),
        ("“⬇ Download”", "“%s”" % save, "?"), ('label: "⬇ Download"', 'label: "%s"' % save, "*"), ('label: "⬇ Download ZIP"', 'label: "%s"' % save),
        ('app: "photo", folder:', 'autoSwitch: false, app: "photo", folder:'),
    ]
