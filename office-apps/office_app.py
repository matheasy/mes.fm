"""Shared by the MES apps that open and save files (notes-app, sheets-app, docx-app, text-app, photo-app, draw-app): everything their build-www.py have in common.

Each app = ONE page: the web tool's block + its CSS + its script, filling the whole screen (no web header, footer, ads, FAQ, cloud
button), with the app's menu button put into the tool's own toolbar. office-apps/native.js joins it to the phone and
office-apps/native/ holds the Swift / Java parts, copied into every app here so the four can't drift apart.
All libraries are bundled (vendor-cache/, git-ignored): the apps work with no connection.

Changes to the web tools are string replacements that stop the build when the web text is gone (patch()), so a web change can't
silently break an app. The web sources (tool_apps_src/...) are never edited for the apps."""
import re
import shutil
import sys
import urllib.request
from pathlib import Path

SHARED = Path(__file__).resolve().parent
REPO = SHARED.parent
SITE = REPO / "mes.fm"
CACHE = SHARED / "vendor-cache"
EXT = "https://mes.fm"
CDN = "https://cdnjs.cloudflare.com/ajax/libs/"
NPM = "https://cdn.jsdelivr.net/npm/"
LIBS = {
    "mathjax.js": CDN + "mathjax/3.2.2/es5/tex-svg.min.js",
    "mammoth.js": CDN + "mammoth/1.13.0/mammoth.browser.min.js",
    "jszip.js": CDN + "jszip/3.10.1/jszip.min.js",
    "docx-preview.js": NPM + "docx-preview@0.4.1/dist/docx-preview.min.js",
    "marked.js": CDN + "marked/12.0.2/marked.min.js",
    "purify.js": CDN + "dompurify/3.1.6/purify.min.js",
    "highlight.js": CDN + "highlight.js/11.9.0/highlight.min.js",
    "pdf.min.js": CDN + "pdf.js/3.11.174/pdf.min.js",
    "pdf.worker.min.js": CDN + "pdf.js/3.11.174/pdf.worker.min.js",
    "tesseract.min.js": NPM + "tesseract.js@6.0.1/dist/tesseract.min.js",
    "worker.min.js": NPM + "tesseract.js@6.0.1/dist/worker.min.js",
    "tesseract-core-simd-lstm.wasm.js": NPM + "tesseract.js-core@6.0.0/tesseract-core-simd-lstm.wasm.js",
    "eng.traineddata.gz": NPM + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz",
}
# the web says "browser"; on a phone it is the phone or tablet itself
WORDS = [
    (r"\bThis browser's\b", "This device's"), (r"\bthis browser's\b", "this device's"), (r"\bThis browser\b", "This device"), (r"\bthis browser\b", "this device"),
    (r"\b[Yy]our (?:own )?browser's\b", "your device's"), (r"\bYour (?:own )?browser\b", "Your device"), (r"\byour (?:own )?browser\b", "your device"),
    (r"\bThe browser\b", "The device"), (r"\bthe browser\b", "the device"), (r"\bby a browser\b", "here"), (r"\bin the print window\b", "in the print window"),
]


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:110])
        s = s.replace(old, new)
    return s


def words(s):
    s = s.replace('href="/', 'href="%s/' % EXT)
    for a, b in WORDS:
        s = re.sub(a, b, s)
    return s


def balanced(fragment):
    opens, closes = len(re.findall(r"<div\b", fragment)), len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    while opens > closes:
        fragment += "</div>"
        closes += 1
    return fragment


def extract(slug, start_tag):
    """The tool block (without the FAQ text and the links to other tools) and the page's inline CSS."""
    html = (SITE / slug / "index.html").read_text(encoding="utf-8")
    html = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", html, flags=re.S)
    head = html.split("<body", 1)[0]
    css = "\n".join(re.findall(r"<style>(.*?)</style>", head, flags=re.S)[:2])
    start = html.index(start_tag)
    tool = html[start:html.index("<!-- PC (Responsive/Rectangle)", start)]
    tool = re.sub(r"<script[^>]*>.*?</script>", "", tool, flags=re.S)
    i, j = tool.find('<div class="tu-seo">'), 0
    if i >= 0:      # drop the FAQ block, keep what follows it (the tool's windows)
        depth = 0
        for m in re.finditer(r"<div\b|</div>", tool[i:]):
            depth += 1 if m.group(0) != "</div>" else -1
            if depth == 0:
                j = i + m.end()
                break
        tool = tool[:i] + tool[j:]
    tool = re.sub(r'<div class="tu-card tu-card--tint (?:dx|xl)-cross">.*?</div>', "", tool, flags=re.S)
    tool = re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r'(target="_blank" rel="noopener")((?:\s[^<>]*)?)\starget="_blank"(?: rel="noopener")?', r"\1\2", tool)
    return css, balanced(tool)


APP_CSS = """
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;height:100%;overflow:hidden;overscroll-behavior:none;}
body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:var(--app-bg,#f3f4f6);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;}
body.dark-mode{background:var(--app-bgd,#16181d);color:#e6e9ee;}
body.dark-mode :where(div,span,p,h1,h2,h3,h4,h5,h6,b,strong,em,small,label,ul,ol,li,dl,dt,dd,table,thead,tbody,tr,td,th,caption,i,u,blockquote,article,section,legend,figcaption){color:inherit;}
:root{--st:max(env(safe-area-inset-top,0px),var(--safe-area-inset-top,0px));--sb:max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px));
  --sl:max(env(safe-area-inset-left,0px),var(--safe-area-inset-left,0px));--sr:max(env(safe-area-inset-right,0px),var(--safe-area-inset-right,0px));}
html.kb{--sb:0px;}
#app-main{position:fixed;left:0;right:0;top:var(--app-t,0px);height:var(--app-h,100dvh);padding:var(--st) var(--sr) var(--sb) var(--sl);display:flex;flex-direction:column;background:var(--app-bar);}
#app-main>.tu{flex:1 1 0;min-height:0;min-width:0;width:100%;max-width:none;margin:0 !important;padding:0;}
#menu-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;border:0;border-radius:10px;background:var(--app-col);color:#fff;cursor:pointer;-webkit-appearance:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu{position:fixed;left:50%;transform:translateX(-50%);bottom:0;z-index:2147483601;width:min(30em,100vw);background:#fff;color:#222;border-radius:16px 16px 0 0;box-shadow:0 -6px 28px rgba(0,0,0,.3);
  padding:.5em 0 calc(var(--sb) + .6em);display:none;max-height:calc(100dvh - var(--st) - 20px);overflow:auto;overscroll-behavior:contain;}
body.dark-mode #menu{background:#23262d;color:#e9ecf1;}
#menu.open{display:block;}
#menu .h{display:flex;align-items:center;gap:.7em;padding:.6em 1.1em .7em;} #menu .h img{width:40px;height:40px;border-radius:9px;flex:none;}
#menu .h b{display:block;font-size:1.1em;} #menu .h span{display:block;font-size:.85em;color:#5d6675;} body.dark-mode #menu .h span{color:#a9b1be;}
#menu a,#menu label.r,#menu button.r{display:flex;align-items:center;justify-content:space-between;gap:1em;width:100%;box-sizing:border-box;padding:.78em 1.1em;color:inherit;font:inherit;font-weight:600;text-align:left;text-decoration:none;border:0;border-top:1px solid #e7eaef;background:none;font-size:1em;}
body.dark-mode #menu a,body.dark-mode #menu label.r,body.dark-mode #menu button.r{border-top-color:#383d47;color:#e9ecf1;}
#menu a:hover{color:inherit;}
#menu select{font:inherit;font-weight:400;padding:.35em .6em;border-radius:8px;border:1px solid #b9c0ca;background:#fff;color:#222;} body.dark-mode #menu select{background:#15171c;color:#e9ecf1;border-color:#4a505c;}
#menu p{margin:0;padding:.8em 1.1em .3em;font-size:.86em;line-height:1.45;color:#5d6675;border-top:1px solid #e7eaef;} body.dark-mode #menu p{color:#a9b1be;border-top-color:#383d47;}
#menu-scrim{position:fixed;inset:0;z-index:2147483600;display:none;background:rgba(0,0,0,.45);} #menu-scrim.open{display:block;}
.app-toast{position:fixed;z-index:2147483647;left:50%;transform:translateX(-50%);bottom:calc(var(--sb) + 5em);background:#22252b;color:#fff !important;padding:.7em 1.1em;border-radius:10px;max-width:90vw;font-size:.92em;box-shadow:0 4px 16px rgba(0,0,0,.35);}
.tu-toast{z-index:2147483647 !important;bottom:calc(var(--sb) + 5em) !important;}
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);max-height:100%;overflow:auto;border-radius:16px 16px 0 0;padding:.6em .7em calc(var(--sb) + .8em);}
body.dark-mode #as-box{background:#23262d;color:#e9ecf1;}
#as-box .t{font-size:.88em;color:#5d6675;text-align:center;padding:.4em .5em .7em;word-break:break-all;} body.dark-mode #as-box .t{color:#a9b1be;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.8em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#eceef2;color:#22262e;}
#as-box button.p{background:var(--app-col);color:#fff;}
body.dark-mode #as-box button{background:#343944;color:#e9ecf1;} body.dark-mode #as-box button.p{background:var(--app-col);color:#fff;}
@media (max-height:480px){#as-box button{margin:.22em 0;padding:.55em;}#as-box .t{padding:.1em .5em .3em;}#menu a,#menu label.r,#menu button.r{padding:.5em 1.1em;}}
html.is-print,html.is-print body{height:auto !important;overflow:visible !important;background:#fff !important;} html.is-print #app-main{position:static;height:auto;display:block;padding:0;background:#fff;}
/* phones zoom the page in when a box with small text gets the cursor */
html.is-ios :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea){font-size:max(16px,1em);}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
MENU_BTN = '<button type="button" id="menu-btn" aria-label="App menu" aria-expanded="false">%s</button>' % BURGER


def page(cfg, css, tool, app_css, before_js, scripts, after_js=""):
    menu_extra = cfg.get("menu", "")
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%(name)s</title>
<style>%(css)s</style>
<style>:root{--app-col:%(color)s;--app-bar:%(bar)s;}
body.dark-mode{--app-bar:%(bard)s;}
%(app)s
%(own)s</style>
</head>
<body class="app-%(key)s">
<main id="app-main">
%(tool)s
</main>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="App menu">
  <div class="h"><img src="img/logo.png" alt=""><div><b>%(name)s</b><span>Version %(version)s &middot; Math Easy Solutions</span></div></div>
  %(menu)s
  <label class="r">Look <select id="app-look"><option value="auto">Follow the phone</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
  <a href="%(ext)s/%(web)s" target="_blank" rel="noopener">Open on mes.fm</a>
  <a href="%(ext)s/all" target="_blank" rel="noopener">More MES apps</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
  <a href="%(ext)s/privacy-policy#%(key)s-app" target="_blank" rel="noopener">Privacy Policy</a>
  <p>%(private)s</p>
</nav>
<script>%(before)s</script>
%(scripts)s
<script>%(after)s</script>
</body>
</html>
""" % dict(name=cfg["name"], key=cfg["key"], web=cfg["web"], color=cfg["color"], bar=cfg["bar"], bard=cfg["bard"], css=css, app=APP_CSS, own=app_css,
           tool=tool, version=cfg["version"], menu=menu_extra, more='<a href="%s/all" target="_blank" rel="noopener">More MES apps</a>\n  ' % EXT if cfg.get("more") else "", ext=EXT, private=cfg["private"], before=before_js, after=after_js,
           scripts="\n".join('<script src="js/%s"></script>' % s for s in scripts))


def bars(www, root):
    """The bar and tool row shared by the picture apps (bars.js + bars.css). root = "#pe" or "#dr"; gives the CSS."""
    shutil.copy(SHARED / "bars.js", www / "js" / "bars.js")
    return (SHARED / "bars.css").read_text(encoding="utf-8").replace("{{R}}", root)


def vendor(www, *names):
    (www / "vendor").mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(exist_ok=True)
    for n in names:
        f = CACHE / n
        if not f.exists() or f.stat().st_size < 1000:
            print("  downloading", LIBS[n])
            with urllib.request.urlopen(urllib.request.Request(LIBS[n], headers={"User-Agent": "app-build/1.0"}), timeout=120) as r:
                f.write_bytes(r.read())
        shutil.copy(f, www / "vendor" / n)


def main_js(www, *names):
    for n in names:
        t = (SITE / "main_js" / n).read_text(encoding="utf-8")
        (www / "js" / Path(n).name).write_text(words(t), encoding="utf-8")


def native(app_dir, cfg):
    """The shared Swift / Java files, with this app's name."""
    fill = lambda t: t.replace("{{PKG}}", cfg["id"]).replace("{{NAME}}", cfg["name"])
    ios = app_dir / "ios" / "App" / "App"
    java = app_dir / "android" / "app" / "src" / "main" / "java" / Path(*cfg["id"].split("."))
    java.mkdir(parents=True, exist_ok=True)
    for f in (SHARED / "native").iterdir():
        if f.suffix in (".swift", ".java"):
            ((ios if f.suffix == ".swift" else java) / f.name).write_text(fill(f.read_text(encoding="utf-8")), encoding="utf-8")


def fresh(app_dir):
    www = app_dir / "www"
    if www.exists():
        shutil.rmtree(www)
    for d in ("js", "img", "vendor"):
        (www / d).mkdir(parents=True)
    shutil.copy(SHARED / "native.js", www / "js" / "native.js")
    icon = app_dir / "assets" / "icon.png"
    if icon.exists():
        from PIL import Image
        Image.open(icon).convert("RGB").resize((160, 160), Image.LANCZOS).save(www / "img" / "logo.png", optimize=True)
    return www


def finish(app_dir, cfg, html):
    www = app_dir / "www"
    (www / "index.html").write_text(html, encoding="utf-8")
    native(app_dir, cfg)
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(app_dir, cfg["key"], cfg["ios_id"], cfg["id"])
    # nothing may be fetched from the web's servers, and no ad or counting code may be in an app
    bad = []
    for f in list(www.glob("*.html")) + list((www / "js").glob("*.js")):
        t = f.read_text(encoding="utf-8")
        for p in ("googletagmanager", "adsbygoogle.js", "googlesyndication", "cdnjs.cloudflare.com", "cdn.jsdelivr.net", '"/main_js/', 'src="/', 'href="/', "data-src="):
            if p in t:
                bad.append("%s: %s" % (f.name, p))
    print("%s -> %d files%s" % (cfg["name"], sum(1 for x in www.rglob("*") if x.is_file()), "\n  CHECK " + ", ".join(bad) if bad else ""))
