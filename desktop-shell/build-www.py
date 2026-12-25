#!/usr/bin/env python3
"""
build-www.py <app> [<app> ...] -- assemble desktop-shell/out/<app>/www/ (the page inside a MES desktop app) from the built page
mes.fm/<slug>/index.html, its scripts and the shared scripts it names.

One generic builder for every app; what differs is in apps/<app>/build.py:
  SLUG    the page (mes.fm/<slug>)          START  the opening tag of the tool's box
  CSS     extra styles (fill the window, hide what a program does not need)
  HTML / JS / SHARED   text replacements (each must match, or the build stops: the page changed)
  CUT     opening tags of boxes to leave out
  VENDOR  libraries the page loads from a CDN, by the names in LIBS below; they are packed in, so the app works offline
  AUTOSAVE  the first setting of the AutoSave switch        CSP  extra Content-Security-Policy sources
  after(www)  optional last step
  make(www, cfg, B)  instead of all this: the app writes www/ itself (B = this file)
and apps/<app>/app.json (names, file types, menus), apps/<app>/page.js (connects the page to the shell).

Re-run after `build_tool_apps.py --only=<slug> --apply`. Wipes and rewrites out/<app>/www/. Downloads are kept in vendor-cache/.
"""
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import tarfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SITE = HERE.parent / "mes.fm"
CACHE = HERE / "vendor-cache"
CDNJS, NPM = "https://cdnjs.cloudflare.com/ajax/libs/", "https://cdn.jsdelivr.net/npm/"
LIBS = {
    "marked": {"marked.min.js": CDNJS + "marked/12.0.2/marked.min.js"},
    "purify": {"purify.min.js": CDNJS + "dompurify/3.1.6/purify.min.js"},
    "hljs": {"highlight.min.js": CDNJS + "highlight.js/11.9.0/highlight.min.js"},
    "jszip": {"jszip.min.js": CDNJS + "jszip/3.10.1/jszip.min.js"},
    "mammoth": {"mammoth.browser.min.js": CDNJS + "mammoth/1.13.0/mammoth.browser.min.js"},
    "docx-preview": {"docx-preview.min.js": NPM + "docx-preview@0.4.1/dist/docx-preview.min.js"},
    "pdfjs": {"pdfjs/pdf.min.js": CDNJS + "pdf.js/3.11.174/pdf.min.js", "pdfjs/pdf.worker.min.js": CDNJS + "pdf.js/3.11.174/pdf.worker.min.js"},
    "tess": {"tess/tesseract.min.js": NPM + "tesseract.js@6.0.1/dist/tesseract.min.js", "tess/worker.min.js": NPM + "tesseract.js@6.0.1/dist/worker.min.js",
             "tess/tesseract-core-simd-lstm.wasm.js": NPM + "tesseract.js-core@6.0.0/tesseract-core-simd-lstm.wasm.js",
             "tess/eng.traineddata.gz": NPM + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz"},
    "mathjax": {},
    "lame": {"lame.min.js": CDNJS + "lamejs/1.2.1/lame.min.js"},
    "mp4-muxer": {"mp4-muxer.min.js": NPM + "mp4-muxer@5.2.2/build/mp4-muxer.min.js", "mp4-muxer.js": NPM + "mp4-muxer@5.2.2/build/mp4-muxer.js"},
    "ort": {"ort/" + n: NPM + "onnxruntime-web@1.22.0/dist/" + n for n in ("ort.all.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm")},
    "ag-psd": {"ag-psd.js": NPM + "ag-psd@30.1.1/dist/bundle.js"},
    "modnet": {"modnet.onnx": "https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model_uint8.onnx"},   # Apache-2.0
    "mp4box": {"mp4box.all.min.js": NPM + "mp4box@0.5.2/dist/mp4box.all.min.js"},
    "mediabunny": {"mediabunny.min.mjs": NPM + "mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs"},
    "transformers": {"transformers/" + n: NPM + "@huggingface/transformers@3.7.6/dist/" + n for n in ("transformers.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm")},
    "rnnoise": {"rnnoise.js": NPM + "@shiguredo/rnnoise-wasm@2025.1.5/dist/rnnoise.js"},
}
MATHJAX_URL = CDNJS + "mathjax/3.2.2/es5/tex-svg.min.js"
BOOTSTRAP = "https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/css/bootstrap.min.css"


def vendor(name, url):
    f = CACHE / name.replace("/", "_")
    if not f.exists():
        CACHE.mkdir(exist_ok=True)
        old = HERE.parent / "pdf-desktop" / "vendor-cache" / name.split("/")[-1]
        if old.exists():
            shutil.copy(old, f)
        else:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r:
                f.write_bytes(r.read())
    return f


def mathjax(www):
    """tex-svg plus the TeX extensions it loads by itself (from the npm package)"""
    tgz = CACHE / "mathjax-3.2.2.tgz"
    if not tgz.exists():
        CACHE.mkdir(exist_ok=True)
        with urllib.request.urlopen("https://registry.npmjs.org/mathjax/-/mathjax-3.2.2.tgz", timeout=180) as r:
            tgz.write_bytes(r.read())
    out = www / "vendor" / "mathjax"
    with tarfile.open(tgz) as t:
        for m in t.getmembers():
            n = m.name.replace("package/es5/", "")
            if m.isfile() and (n == "tex-svg.js" or n.startswith("input/tex/extensions/")) and ".." not in n:
                (out / n).parent.mkdir(parents=True, exist_ok=True)
                (out / n).write_bytes(t.extractfile(m).read())


def patch(text, pairs, what):
    for old, new, *n in pairs:
        want = n[0] if n else 1
        got = text.count(old)
        if want == "?":
            pass
        elif (want == "*" and not got) or (want != "*" and got != want):
            raise SystemExit("%s: expected %s x %d, found %d: the page changed, update apps/<app>/build.py" % (what, repr(old[:110]), 1 if want == "*" else want, got))
        text = text.replace(old, new)
    return text


def box(html, start):
    """the <div> that begins with `start`, up to its own closing tag"""
    i = html.index(start)
    assert html.count(start) == 1, start
    depth = 0
    for m in re.finditer(r"<(/?)div\b", html[i:]):
        depth += -1 if m.group(1) else 1
        if not depth:
            return html[i:html.index(">", i + m.start()) + 1]
    raise SystemExit("no end of " + start)


# main_js/cloud-files.js keeps a document saved to its file. In a program only "this computer" is left of its places, and the shell gets at its functions
CLOUD = [
    ("ok: function () { return !!CLOUD.dropbox; }", "ok: function () { return false; }"), ("ok: function () { return !!CLOUD.onedrive; }", "ok: function () { return false; }"),
    ("ok: function () { return !!CLOUD.gdrive; }", "ok: function () { return false; }"),
    ("\t\treturn {\n\t\t\tlinked: function (d)", "\t\twindow.__mesAttach = { cfg: cfg, setL: setL, L: L, rememberHandle: rememberHandle, pickSave: pickSave, save: save, paint: paint, P: P, prefs: prefs };\n\t\treturn {\n\t\t\tlinked: function (d)"),
    ("\t\t\tsaveNewFile({ make: function (n)", "\t\t\treturn saveNewFile({ make: function (n)"), ('toast("Saved " + h.name + ": every change is now saved there")', 'toast("Saved " + h.name)'),
    ('"AutoSave: pick where to keep this " + (cfg.what || "document") + " (a file on this computer, e.g. in your OneDrive / Dropbox / iCloud folder, or a cloud account) and every change is saved there by itself."',
     '"AutoSave: pick where to keep this " + (cfg.what || "document") + " and every change is saved there by itself."'),
]
BASE_CSS = """
html{color-scheme:light}html.dark{color-scheme:dark}
html,body{margin:0;padding:0;height:100%;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
html,body{background:#fff}html.dark,body.dark-mode{background:#16191d!important}
[id^="mcl-btn-"],#themeToggleBtn{display:none!important}
/* the site's reset paints every element #333, the page's dark block that undoes it only works inside the website */
table,caption,tbody,tfoot,thead,tr,td,th,form,fieldset,label,legend,summary,details,small,strong,b,em,i,u,s,q,sub,sup,cite,big,center,p,li,ul,ol,dl,dt,dd,span,div,section,article,aside,nav,header,footer,menu,figure,figcaption,output,time,h1,h2,h3,h4,h5,h6,blockquote,pre,code{color:inherit}
#desk-paper{display:none}
@media print{body.desk-paper>*:not(#desk-paper){display:none!important}#desk-paper{display:block}}
@media print{html,body{height:auto;overflow:visible;background:#fff!important}}
"""
CSP = {"default-src": "'self'", "script-src": "'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:", "worker-src": "'self' blob:", "style-src": "'self' 'unsafe-inline'",
       "img-src": "'self' blob: data: https:", "font-src": "'self' blob: data:", "media-src": "'self' blob: data:", "connect-src": "'self' blob: data:", "object-src": "'none'", "frame-src": "'self' blob: data:"}


def bundle(app, cfg):
    """an app with "bundle" in its app.json holds many tools: app-bundles/bundle.py makes its pages"""
    www = HERE / "out" / app / "www"
    subprocess.run(["python3.14", str(HERE.parent / "app-bundles" / "bundle.py"), cfg["bundle"], "--desktop", "--out=" + str(www)], check=True)
    b = json.loads((HERE.parent / "app-bundles" / cfg["bundle"] / "bundle.json").read_text(encoding="utf-8"))
    cfg["tools"] = [t for g in b["groups"] for t in g["tools"] if t not in b.get("phones", [])]
    if b.get("start"):
        cfg["start"] = b["start"]
    if b.get("last"):
        cfg["last"] = b["last"]["title"]
    (www / "app.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    shutil.copy(HERE / "apps" / app / "icon.png", www / "icon.png")


def build(app, src=None, www=None, shell=None):
    """src = the folder with build.py, app.json, page.js; www = where to write; shell = the script that takes desk.js's place (video-app/ builds its phone page with these)"""
    src = Path(src or HERE / "apps" / app)
    if json.loads((src / "app.json").read_text(encoding="utf-8")).get("bundle"):
        return bundle(app, json.loads((src / "app.json").read_text(encoding="utf-8")))
    spec = importlib.util.spec_from_file_location("app_" + app, src / "build.py")
    A = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(A)
    get = lambda k, d: getattr(A, k, d)
    cfg = json.loads((src / "app.json").read_text())
    www = Path(www or HERE / "out" / app / "www")
    if www.exists():
        shutil.rmtree(www)
    (www / "js").mkdir(parents=True)
    (www / "vendor").mkdir()
    if hasattr(A, "make"):   # an app made of several pages puts its page together itself (apps/music)
        A.make(www, cfg, sys.modules[__name__])
        print("%s: www/ written, %.1f MB" % (app, sum(f.stat().st_size for f in www.rglob("*") if f.is_file()) / 1e6))
        return
    html = (SITE / A.SLUG / "index.html").read_text(encoding="utf-8")
    head = re.split(r"\n\s*<body\b", html, maxsplit=1)[0]   # not the word in a comment of the styles
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", head, flags=re.S))
    tool = "\n".join(box(html, s) for s in [A.START] + get("ALSO", []))
    tool = re.sub(r"<script\b.*?</script>", "", tool, flags=re.S)
    if '<div class="mes-deskcard"' in tool:   # "get the program" makes no sense inside the program
        tool = tool.replace(box(tool, '<div class="mes-deskcard"'), "")
    for c in get("CUT", []):   # parts of the page that belong to the website only
        tool = tool.replace(box(tool, c), "")
    tool = patch(tool, get("HTML", []), A.SLUG + " page")
    tool = re.sub(r'href="/(?!/)([^"]*)"', r'href="https://mes.fm/\1"', tool)
    tool = re.sub(r'src="/%s/' % A.SLUG, 'src="/page/', tool)
    # libraries
    urls = []
    for lib in get("VENDOR", []):
        for n, u in LIBS[lib].items():
            (www / "vendor" / n).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(vendor(n, u), www / "vendor" / n)
            urls.append((u, "/vendor/" + n))
        if lib == "mathjax":
            mathjax(www)
            urls.append((MATHJAX_URL, "/vendor/mathjax/tex-svg.js"))
    shutil.copy(vendor("bootstrap.min.css", BOOTSTRAP), www / "vendor" / "bootstrap.min.css")

    def local(js):
        for u, n in urls:
            js = js.replace(u, n)
        return js
    # scripts: the page's own order (shared ones, then the tool's)
    names = [u.split("?")[0] for u in re.findall(r'<script[^>]*src="(/[^"]+)"', html)]
    own = "/%s/js/%s.js" % (A.SLUG, A.SLUG)
    names = [n for n in names[:names.index(own) + 1] if n not in get("DROP", []) + ["/main_js/desktop-card.js"]]
    seen = []
    for n in names + get("LAZY", []):
        js = (SITE / n.lstrip("/")).read_text(encoding="utf-8")
        f = n.split("/")[-1]
        if f == "cloud-files.js":
            js = patch(js, CLOUD + [("Object.assign({ auto: true, tab:", "Object.assign({ auto: %s, tab:" % ("true" if get("AUTOSAVE", False) else "false"))], f)
        if n == own:
            js = patch(js, get("JS", []), f)
        js = local(patch(js, get("SHARED", {}).get(f, []), f))
        if n == own:
            js = get("WORDS", lambda t: t)(js)
        (www / "js" / f).write_text(js, encoding="utf-8")
        seen.append(js)
    for f, dst in get("FILES", []):
        (www / dst).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SITE / f, www / dst)
    img = SITE / A.SLUG / "img"
    for f in re.findall(r'src="/page/([^"?]+)', tool):
        (www / "page" / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SITE / A.SLUG / f, www / "page" / f)
    shutil.copy(shell or HERE / "src" / "desk.js", www / "js" / "desk.js")
    shutil.copy(src / "page.js", www / "js" / "page.js")
    csp = dict(CSP)
    for k, v in get("CSP", {}).items():
        csp[k] = (csp.get(k, "'self'") + " " + v).strip()
    public = {k: cfg.get(k) for k in ("id", "name", "docs", "types", "anyFile", "never", "defExt", "bigFiles", "recorder")}
    order = ["desk.js"] + get("FIRST", []) + [n.split("/")[-1] for n in names] + ["page.js"]
    tool = get("WORDS", lambda t: t)(tool)
    page = """<!DOCTYPE html>
<html lang="en" class="mes-desk"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="%s">
<title>%s</title>
<link rel="stylesheet" href="/vendor/bootstrap.min.css">
<style>%s</style>
<style>%s</style>
</head>
<body>
<button type="button" id="themeToggleBtn" hidden></button>
%s
<script>window.MESDeskApp=%s;</script>
%s
</body></html>
""" % ("; ".join("%s %s" % kv for kv in csp.items()), cfg["name"], css, BASE_CSS + get("CSS", ""), tool, json.dumps(public).replace("</", "<\\/"),
       "\n".join('<script src="/js/%s"></script>' % n for n in order))
    (www / "index.html").write_text(page, encoding="utf-8")
    if not shell:
        shutil.copy(src / "app.json", www / "app.json")
        shutil.copy(src / "icon.png", www / "icon.png")
    if hasattr(A, "after"):
        A.after(www)
    bad = [p for p in ("adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/main', 'class="tu-seo"') if p in tool]
    left = sorted(set(re.findall(r'https://(?:cdnjs|cdn\.jsdelivr|unpkg|fonts\.g|maxcdn)[^"\'\s\\)]+', "".join(seen))))
    size = sum(f.stat().st_size for f in www.rglob("*") if f.is_file())
    print("%s: www/ written, %.1f MB%s; still online: %s" % (app, size / 1e6, "  <-- CHECK " + ", ".join(bad) if bad else "", left or "nothing"))


if __name__ == "__main__":
    for a in sys.argv[1:] or sorted(p.parent.name for p in (HERE / "apps").glob("*/app.json")):
        build(a)
