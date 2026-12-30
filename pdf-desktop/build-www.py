#!/usr/bin/env python3
"""
build-www.py -- assemble pdf-desktop/www/ (the pages inside the MES PDF desktop app for Mac and Windows) from the built pages
mes.fm/pdf (editor) and the six PDF tools (merge, split, organize, jpg-to-pdf, pdf-to-jpg, compress).

It uses the extraction code of the phone app (pdf-app/build-www.py: extract, rewrite_links, patch, vendor, fonts) and adds desktop.js,
which joins the editor to the app (saving into the same file, native dialogs, menu commands). Everything is local, also the text
reader for scanned PDFs (Tesseract.js 6.0.1 + English), so the app works offline.

Re-run after `build_tool_apps.py --only=pdf --apply`, then `npm start` (test), `npm run dist:mac` / `dist:win`.
Idempotent: wipes and rewrites www/. The downloads are kept in vendor-cache/ (git-ignored).
"""
import importlib.util
import json
import re
import shutil
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
WWW = APP / "www"
VERSION = json.loads((APP / "package.json").read_text())["version"]
spec = importlib.util.spec_from_file_location("pdf_app_www", REPO / "pdf-app" / "build-www.py")
P = importlib.util.module_from_spec(spec)
spec.loader.exec_module(P)
P.WWW, P.CACHE = WWW, APP / "vendor-cache"
NPM = "https://cdn.jsdelivr.net/npm/"
TESS = {"tesseract.min.js": NPM + "tesseract.js@6.0.1/dist/tesseract.min.js", "worker.min.js": NPM + "tesseract.js@6.0.1/dist/worker.min.js",
        "tesseract-core-simd-lstm.wasm.js": NPM + "tesseract.js-core@6.0.0/tesseract-core-simd-lstm.wasm.js",
        "eng.traineddata.gz": NPM + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz"}
CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' blob: data:; font-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; frame-src 'none'")

EDITOR_CSS = """
html{color-scheme:dark;}
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#1f2228;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}
#pd.pd{position:fixed !important;inset:0 !important;height:auto !important;margin:0 !important;border:0 !important;border-radius:0 !important;z-index:1;}
#pd-openlink,#pd-nativebtn,#pd-winbtn,#pd-fullstrip,#pd-grip,#pd-linkform,#pd-linknote,#pd-name{display:none !important;}
"""
TOOL_CSS = """
html{color-scheme:dark;}
html,body{margin:0;padding:0;}
body{background:#16141a;color:#e9e6ec;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}
body.dark-mode :where(div,span,p,ul,ol,dl,section,form,fieldset,h1,h2,h3,h4,h5,h6,b,strong,em,small,label,li,dt,dd,td,th,i,u,legend,figcaption){color:inherit;}
main{max-width:1100px;margin:0 auto;padding:18px 20px 40px;}
main > h1{font-size:1.35em;margin:0 0 .7em;}
"""


def page(title, css, body, scripts, dark_cls=""):
    return """<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="%s">
<title>%s</title>
<style>%s</style>
</head>
<body class="dark-mode">
%s
%s
</body></html>
""" % (CSP, title, css, body, scripts)


def dark(html):
    """the page's hand-written dark rules (TOOL-DARK block and what follows it), so the pages look like the site in dark mode"""
    head = html.split("<body", 1)[0]
    return "\n".join(s for s in re.findall(r"<style[^>]*>(.*?)</style>", head, flags=re.S) if "body.dark-mode" in s)


def script_tags(names):
    return "\n".join('<script src="js/%s"></script>' % n for n in names)


def editor():
    html = (SITE / "pdf" / "index.html").read_text(encoding="utf-8")
    css, tool = P.extract(html, '<div class="tu pd" id="pd"')
    tool = re.sub(r'\s*<div class="pd-empty-s">Have a Word document\?.*?</div>', "", tool, flags=re.S)
    tool = P.rewrite_links(tool).replace('href="index.html"', 'href="merge.html"')
    tool = P.patch(tool, [
        ("Free PDF editor and signer", "Open a PDF"),
        ("Everything happens in your browser: your PDF is never uploaded.", "Everything stays on this computer: your PDF is never uploaded."),
        ("&hellip;or drop a PDF anywhere here. Password-protected files work too. Google Docs, Google Drive and Dropbox links work if the file is shared publicly.",
         "&hellip;or drop PDFs anywhere here. Password-protected files work too. <b>Save</b> writes into the same file; <b>File &rsaquo; Save As</b> makes a new one.</div>\n"
         '\t\t\t\t\t\t<div class="pd-empty-s"><button type="button" class="pd-btn" id="pd-defhelp">Open every PDF with MES PDF&hellip;</button><span id="pd-defis" hidden>&#10003; Your PDFs open with MES PDF</span>'),
        ('<span class="pd-lbl"> Download PDF</span>', '<span class="pd-lbl"> Save</span>'), ('aria-hidden="true">&#11015;</span>', 'aria-hidden="true">&#128190;</span>'),
        ('<div class="tu pd" id="pd"', '<div class="tu pd pd-win" id="pd"'),
    ], "pdf/index.html")
    js = (SITE / "pdf" / "js" / "pdf.js").read_text(encoding="utf-8")
    js = P.patch(js, P.VENDOR_PATCH + [
        ('"%s"' % P.FONT_CSS, '"vendor/fonts.css"'),
        ('"/main_js/site-read-aloud.js?v=2"', '"js/site-read-aloud.js"'),
        ('"%s"' % TESS["tesseract.min.js"], '"vendor/tess/tesseract.min.js"'),
        ('window.Tesseract.createWorker("eng")', 'window.Tesseract.createWorker("eng", 1, { workerPath: location.origin + "/vendor/tess/worker.min.js", corePath: location.origin + "/vendor/tess/tesseract-core-simd-lstm.wasm.js", langPath: location.origin + "/vendor/tess", workerBlobURL: false, cacheMethod: "none" })'),
        ('"Getting the text reader ready (about 5 MB, once)..."', '"Getting the text reader ready..."'),
        ("<h3>Download your PDF</h3>", "<h3>Save a copy</h3>"), ('id="pd-x-go">Download</button>', 'id="pd-x-go">Save a copy</button>'),
        ('PD.toast("Downloaded " + name', 'PD.toast("Saved a copy: " + name'),
        ("It stays in your browser.", "It stays on this computer."),
        ("Save it in this browser for next time (it never leaves your device)", "Keep it for next time (it never leaves this computer)"),
        ("They are stored only in this browser.", "They are stored only on this computer."),
        ("Could not save the signature in this browser", "Could not save the signature"),
        ("They are saved into the PDF when you download it.", "They are saved into the PDF when you save it."),
    ], "pdf.js")
    (WWW / "js" / "pdf.js").write_text(js, encoding="utf-8")
    (WWW / "index.html").write_text(page("MES PDF", css + dark(html) + EDITOR_CSS, tool, script_tags(["find-bar.js", "pdf.js", "desktop.js"])), encoding="utf-8")


def tools():
    js = (SITE / "merge-pdf" / "js" / "merge-pdf.js").read_text(encoding="utf-8")
    js = P.patch(js, P.VENDOR_PATCH, "merge-pdf.js")
    (WWW / "js" / "pdf-tools.js").write_text(js, encoding="utf-8")
    for slug, web, title, *_ in P.TOOLS[1:]:
        html = (SITE / web / "index.html").read_text(encoding="utf-8")
        css, tool = P.extract(html, '<div class="tu" id="pt"')
        tool = P.patch(P.rewrite_links(tool), [("Private: your files are processed in this browser and never uploaded.", "Private: your files stay on this computer."),
                                               ('<form class="pt-linkform"', '<form class="pt-linkform" hidden style="display:none"')], web)
        (WWW / (slug + ".html")).write_text(page(title, css + dark(html) + TOOL_CSS, "<main><h1>%s</h1>\n%s\n</main>" % (title, tool), script_tags(["pdf-tools.js"])), encoding="utf-8")


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "vendor/tess"):
        (WWW / d).mkdir(parents=True)
    for n, u in P.VENDOR.items():
        shutil.copy(P.vendor(n, u), WWW / "vendor" / n)
    for n, u in TESS.items():
        shutil.copy(P.vendor(n, u), WWW / "vendor" / "tess" / n)
    P.fonts()
    editor()
    tools()
    for n in ("find-bar.js", "site-read-aloud.js"):
        shutil.copy(SITE / "main_js" / n, WWW / "js" / n)
    shutil.copy(APP / "desktop.js", WWW / "js" / "desktop.js")
    for f in sorted(WWW.glob("*.html")):
        out = f.read_text(encoding="utf-8")
        bad = [p for p in ("adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=", 'class="tu-seo"') if p in out]
        print("  %-16s %7d bytes%s" % (f.name, len(out), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    left = sorted({u for u in re.findall(r'https://(?:cdnjs|cdn\.jsdelivr|unpkg|fonts)[^"\'\s]+', "".join((WWW / "js" / n).read_text(encoding="utf-8") for n in ("pdf.js", "pdf-tools.js", "find-bar.js")))})
    print("www/ written, version %s; still online: %s" % (VERSION, left or "nothing"))


if __name__ == "__main__":
    main()
