#!/usr/bin/env python3
"""
bundle.py -- turns many built pages of mes.fm into ONE app: a home page with search, groups, favourites and recently used, and one tool
at a time. Used by the phone apps (<key>-app/build-www.py) and by desktop-shell/build-www.py (app.json with "bundle").

    python3 app-bundles/bundle.py <key> [--desktop] [--out=<folder>]      (default: app-bundles/out/<key>)

How it stays simple with 50+ pages:
  - every tool keeps its own document (<slug>/index.html), so styles, ids and memory never meet; leaving a tool frees all of it;
  - the app's folder has the same layout as the website (/main_js/..., /<slug>/js/...), so the pages' scripts run unchanged and a shared
    script or library is packed once. boot.js shows the page under its own address (/<slug>), as on the web;
  - files a page loads later are found by reading its scripts; libraries from a CDN are packed in (VENDOR); nothing needs a connection.

app-bundles/<key>/bundle.json   name, ids, colours, groups with page slugs, apps of ours to point to, pages left out and why
app-bundles/<key>/patches.py    optional: PATCH = {slug: {"js": [(old, new)], "html": [(old, new)], "css": "...", "cut": ["<div ..."],
                                "first": ["/main_js/jquery-1.11.3.min.js"]  scripts it needs that are left out of the others (or /vendor/<dir>/...),
                                "drop": ["/main_js/hive.js"]  scripts of the page the app goes without (the page has to manage)
                                "wrap": "page-content"  a class of the website around the page that its styles name
                                "inline": ["text"]  the page's inline script that holds this text,
                                "src": function(html) -> html  a hand-made page brought into the shape of the tool pages first (moon)
                                "skip": "regular expression"  files of the page's folder that stay out,
                                "derive": True      a page without dark rules of its own (the website works them out in display-controls.js)}}
                                a text that is gone stops the build: the page changed, look at it again
                                EXTRA = function(bundle): more files of the bundle's own (home-extra.js below); called before the home page is made
                                FILE_WORDS = {"/main_js/x.js": [(old, new)]}  changes to shared scripts, for this bundle only
app-bundles/<key>/tool-extra*.js optional: more for every page of the app (tools and list), loaded before the pages' own scripts, in the order of their names
bundle.json "tabs": [{"s": slug, "t": "short name", "i": "icon"}] = a tab bar (phones: at the bottom, else in the bar) that ends with "More" = the list; "start": slug = the app opens there, not on the list
app-bundles/<key>/home-extra.js optional: more for the home page. window.MESBundleAnswer(text) -> html above the search results
bundle.json: "only_named": true = pack pictures and data only when a page or script names them; "words_js": true = "in this browser" -> "on this device"
                                in the pages' scripts too; "net": {slug: ["https://host"]} = addresses this tool may ask (desktop security rule and check.mjs), all others none;
                                "subs": {slug: [pages below it, opened from it, not in the list]}; "keywords": {slug: "more words for the search"};
                                "cards": {slug: [title, description, picture]} = for a page without a card of its own on /all, or other words than its card;
                                "no_side": [slugs] = tools that stay as they are when a phone is turned sideways (forms and lists, no picture to fill the app);
                                "may_name": {slug: ["googletagmanager"]} = a page that only names an advertising address (a list of known sites) and never loads it
bundle.json "phones": [slugs] = tools left out of the computer version; "last": {"t", "i", "title"} + <key>/home.html, home.css, home-extra.js = a page of its own as the last tab instead of the list;
                                "plugins": [class names] + <key>/native/ = native parts only this app has (phone.py)
bundle.json (games): "cards": {slug: [title, sentence, icon file]} = pages without a card of their own on /all; "tiles": {slug: [picture file, x, y, w, h]} = the start page
                                shows big pictures cut from these; "descs": {slug: sentence}; "recent_word": title above the recently used ones; "drop_js": scripts of the website left out (file names);
                                "drop_words": a regular expression: sentences of the pages' long text that match are left out (things only the website has)
app-bundles/web/                boot.js, bundle.js, bundle.css, home.js: the app around the pages, the same for every bundle
"""
import html as H
import importlib.util
import hashlib
import json
import re
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SITE = ROOT / "mes.fm"
CACHE = HERE / "vendor-cache"
WEB = HERE / "web"
CDNJS, NPM = "https://cdnjs.cloudflare.com/ajax/libs/", "https://cdn.jsdelivr.net/npm/"
PYO = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/"
# address in a page's script -> place in the app, and the files it needs. "tgz" = taken from the npm package
VENDOR = [
    dict(url=CDNJS + "mathjax/3.2.2/es5/tex-svg.min.js", to="/vendor/mathjax/tex-svg.js", tgz="mathjax-3.2.2", strip="package/es5/",
         want=r"tex-svg\.js|input/tex/extensions/.*\.js", dir="mathjax"),
    dict(url=NPM + "three@0.170.0/", to="/vendor/three/", dir="three",
         files=["build/three.module.min.js"] + ["examples/jsm/" + n for n in ("controls/OrbitControls.js",)]),
    dict(url=PYO, to="/vendor/pyodide/", dir="pyodide", files=["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json",
         "mpmath-1.3.0-py3-none-any.whl", "sympy-1.13.3-py3-none-any.whl"]),
]
BOOTSTRAP = "https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/css/bootstrap.min.css"
# scripts of the website around the tool: none of them belongs in an app
SITE_JS = re.compile(r"jquery|lazysizes|ad-quiet|/main\.js|/track\.js|info-bar-fit|display-controls|/aside\.js|bottom-ad|site-search|desktop-card|android-testers|app-links|offline\.js|adsbygoogle|fastcomments|mac-chip")
ASSET = re.compile(r"""["'`(](/[A-Za-z0-9_@.\-]+(?:/[A-Za-z0-9_@.\-]+)*\.(?:js|mjs|css|json|geojson|csv|txt|png|jpe?g|webp|svg|gif|glb|gltf|bin|wasm|mp3|ogg|wav|m4a|mp4|webm|woff2?|ttf|py|onnx|dat|gz))(?=["'`)?])""")
# shared scripts that say or do something that only fits the web
WEB_WORDS = {
    "/main_js/cas/cas-ui.js": [("https://cdn.jsdelivr.net/npm/mathjax@4/tex-mml-chtml.js", CDNJS + "mathjax/3.2.2/es5/tex-svg.min.js"), ("(first use only, ~10 MB, cached afterwards)", "(some seconds the first time)")],
    "/main_js/cas/cas-client.js": [("The math engine could not be downloaded (offline, or the CDN is blocked). Check your connection and try again.", "The math engine could not start. Please try again.")],
    "/main_js/stage-ctl.js": [("Fill the browser window with the simulation (Esc leaves). Your browser\\'s own full screen: F11 on Windows, Ctrl+Cmd+F on a Mac", "Fill the app with the picture"), ("Fill window", "Fill the screen"), ("'✕ Close (Esc)'", "'✕ Close'")],
    "/main_js/panel-view.js": [("Fill window", "Fill the screen")],
}
SRC = {}   # slug -> function(html) -> html: a hand-made page brought into the shape of the others first (patches.py "src")
def derive():
    """the website's own code that works out a dark theme from the page's styles, without the buttons around it"""
    s = (SITE / "main_js/display-controls.js").read_text(encoding="utf-8")
    a, b = s.index("    function deriveDark() {"), s.index("    /* dark / light -- defaults to")
    s = patch(s[a:b], [('if (derived || !self || self.getAttribute("data-dark") !== "derive" || isTool) return;', "if (derived) return;"), ('".page-content [style]"', '"#main-content [style]"'),
                       ("if (sh.ownerNode && ", 'if (sh.ownerNode && sh.ownerNode.nodeName === "LINK") continue;\n            if (sh.ownerNode && ')], "display-controls.js")
    return ('/* dark theme of a page that has no dark rules of its own; made by bundle.py from main_js/display-controls.js */\n(function () {\n    var derived = false;\n' + s +
            '    function go() { var d = document.body.classList.contains("dark-mode"); if (d) deriveDark(); paintInline(d); }\n    go(); new MutationObserver(go).observe(document.body, { attributes: true, attributeFilter: ["class"] });\n})();\n')


CSP = ("default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
       "font-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self' blob: data:; object-src 'none'; frame-src 'self' blob: data:")
# these compile what is typed (a formula, a value) with new Function: only their pages may do that. desktop: without it the graph stays empty, the phones have no such rule
EVAL = {"2d-graphing-calculator", "3d-graphing-calculator", "trigonometry"}
COMPILES = re.compile(r"(?<![\w.])(?:new Function|Function|eval)\(")


def get(name, url):
    f = CACHE / name
    if not f.exists() or not f.stat().st_size:
        f.parent.mkdir(parents=True, exist_ok=True)
        print("  downloading", url)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=300) as r:
            f.write_bytes(r.read())
    return f


def patch(text, pairs, what):
    for old, new in pairs:
        if old not in text:
            raise SystemExit("%s: the page changed, this text is gone: %r (app-bundles/<key>/patches.py)" % (what, old[:120]))
        text = text.replace(old, new)
    return text


def box(html, i, tag="div"):
    """end of the element that begins at i"""
    depth = 0
    for m in re.compile(r"<(/?)%s\b" % tag).finditer(html, i):
        depth += -1 if m.group(1) else 1
        if not depth:
            return html.index(">", m.start()) + 1
    raise SystemExit("no end of " + html[i:i + 80])


def page_text(slug):
    t = source(slug).read_text(encoding="utf-8")
    return SRC[slug](t) if slug in SRC else t


def source(slug):
    """the built page of a slug: a folder, or a single file (weighted-average-calculator.html)"""
    f = SITE / slug / "index.html"
    return f if f.exists() else SITE / (slug + ".html")


def cut(html, start):
    while start in html:
        i = html.index(start)
        html = html[:i] + html[box(html, i, re.match(r"<(\w+)", start).group(1)):]
    return html


def cards():
    """slug -> (title, description, icon file), from the site's own list of everything"""
    out = {}
    t = (SITE / "all.html").read_text(encoding="utf-8")
    for m in re.finditer(r'<a class="calc-link" href="(?:https://mes\.fm)?/?([^"]+)">(.*?)</a>', t, re.S):
        s = m.group(1).strip("/")
        ti, de, im = re.search(r'text--title">(.*?)</span>', m.group(2), re.S), re.search(r'text--desc">(.*?)</span>', m.group(2), re.S), re.search(r'src="([^"?]+)', m.group(2))
        if ti and s not in out:
            out[s] = (H.unescape(re.sub("<.*?>", "", ti.group(1))).strip(), H.unescape(re.sub("<.*?>", "", de.group(1))).strip() if de else "", im.group(1).lstrip("/") if im else "")
    return out


def drop_words(html, words):
    """leaves out the sentences (and questions, headings, list lines) that talk about what only the website has"""
    rx, plain = re.compile(words, re.I), lambda x: re.sub("<[^>]*>", "", x)

    def one(m):
        if m[1] in ("h2", "h3", "h4", "li"):
            return "" if rx.search(plain(m[3])) else m[0]
        keep = [x for x in re.split(r"(?<=[.!?])\s+(?=[A-Z<\"“])", m[3]) if not rx.search(plain(x))]
        t = " ".join(keep)
        for tag in ("b", "a", "i", "em", "strong", "code"):   # a sentence that began or ended inside a tag
            if len(re.findall(r"<%s\b" % tag, t)) != t.count("</%s>" % tag):
                t = re.sub(r"</?%s\b[^>]*>" % tag, "", t)
        return "<%s%s>%s</%s>" % (m[1], m[2], t, m[1]) if plain(t).strip() else ""
    html = re.sub(r"<dt>((?:(?!</dt>).)*)</dt>\s*<dd>.*?</dd>", lambda m: "" if rx.search(plain(m[1])) else m[0], html, flags=re.S)
    html = re.sub(r"<(p|dd|h2|h3|h4|li)((?:\s[^>]*)?)>((?:(?!<(?:p|dd|h2|h3|h4|li)[\s>]).)*?)</\1>", one, html, flags=re.S)
    return re.sub(r"<dt>(?:(?!</dt>).)*</dt>\s*(?=<dt|</dl)", "", html, flags=re.S)


class Bundle:
    def __init__(self, key, desktop=False, out=None):
        self.key, self.desktop = key, desktop
        self.cfg = json.loads((HERE / key / "bundle.json").read_text(encoding="utf-8"))
        self.www = Path(out) if out else HERE / "out" / (key + ("-desktop" if desktop else ""))
        self.P, self.extra, self.file_words = {}, None, {}
        p = HERE / key / "patches.py"
        if p.exists():
            spec = importlib.util.spec_from_file_location("patches_" + key, p)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            self.P = mod.PATCH
            self.extra = getattr(mod, "EXTRA", None)
            self.file_words = getattr(mod, "FILE_WORDS", {})
            SRC.update({k: v["src"] for k, v in self.P.items() if "src" in v})
            for v in getattr(mod, "VENDOR", []):
                VENDOR.insert(0, v)
        if desktop and self.cfg.get("phones"):   # tools that only the phones can run
            no = set(self.cfg["phones"])
            self.cfg["groups"] = [dict(g, tools=[s for s in g["tools"] if s not in no]) for g in self.cfg["groups"]]
            self.cfg["tabs"] = [x for x in self.cfg.get("tabs", []) if x["s"] not in no]
        self.slugs = [s for g in self.cfg["groups"] for s in g["tools"]]
        self.subs = [s for l in self.cfg.get("subs", {}).values() for s in l]
        self.done, self.used, self.notes = set(), set(), []

    # ---------- files ----------
    def text(self, s, where=""):
        """what every packed script and page gets: libraries from the app itself, and import() without eval"""
        for v in VENDOR:
            if v["url"] in s:
                s = s.replace(v["url"], v["to"])
                self.used.add(v["dir"])
        s = re.sub(r"""new Function\((["'])u\1, ?(["'])return import\(u\)\2\)""", "(function (u) { return import(u); })", s)
        left = sorted(set(re.findall(r"https://(?:cdnjs|cdn\.jsdelivr|unpkg|esm\.sh|fonts\.g|maxcdn|storage\.googleapis)[^\"'\s\\)]+", s)))
        if left:
            self.notes.append("%s still loads %s" % (where, ", ".join(left)))
        return s

    def add(self, path, pairs=(), force=False):
        """a file of the site by its address, and the files it names"""
        path = path.split("?")[0]
        if pairs and path in self.done:
            raise SystemExit("%s is used by an earlier tool too, so changes for one page come too late: put them in FILE_WORDS" % path)
        if path in self.done or SITE_JS.search(path) and not force:
            return
        f = SITE / path.lstrip("/")
        if not f.is_file():
            return
        self.done.add(path)
        dst = self.www / path.lstrip("/")
        dst.parent.mkdir(parents=True, exist_ok=True)
        if f.suffix in (".js", ".mjs", ".css"):
            s = f.read_text(encoding="utf-8")
            if path == "/main_js/cas/cas-worker.js":   # iOS answers fetch() of the app's own files with status 0
                s = (WEB / "fetch-fix.js").read_text(encoding="utf-8") + s
            for a, b in WEB_WORDS.get(path, []):
                s = s.replace(a, b)
            s = self.text(patch(patch(s, self.file_words.get(path, []), path), pairs, path), path)
            if self.cfg.get("words_js") and f.suffix == ".js":
                s = self.words(s, False)
            dst.write_text(s, encoding="utf-8")
            self.find(s)
        else:
            shutil.copy(f, dst)

    def find(self, s):
        for a in ASSET.findall(s):
            self.add(a)

    def picture(self, url):
        from PIL import Image
        n = "img/" + hashlib.sha1(url.encode()).hexdigest()[:12]
        im = Image.open(get(n, url)).convert("RGB")
        im.thumbnail((900, 900))
        (self.www / "bundle/img").mkdir(parents=True, exist_ok=True)
        im.save(self.www / "bundle" / (n + ".webp"), quality=78)
        return "/bundle/%s.webp" % n

    def folder(self, slug):
        """a page's own files; pictures made only for sharing stay out"""
        d = SITE / slug
        if not d.is_dir():
            return
        named = ""
        if self.cfg.get("only_named"):
            named = "".join([page_text(slug).split('id="main-content"', 1)[1]] + [f.read_text(encoding="utf-8") for f in d.rglob("*.js")])
        for f in sorted(d.rglob("*")):
            if named and f.name not in named:
                continue
            rel = "/" + str(f.relative_to(SITE))
            if self.P.get(slug, {}).get("skip") and re.search(self.P[slug]["skip"], rel):
                continue
            if f.is_file() and f.name not in ("index.html", "desktop.json", ".DS_Store") and not re.search(r"logo-big|/img/memes|/tutorial|/img/logo\.png|/og-|share-image", rel) and f.suffix not in (".js", ".html"):
                self.add(rel)

    def words(self, s, page=True):
        """the web says "browser"; in an app it is the phone, tablet or computer itself"""
        me = "computer" if self.desktop else "device"
        for a, b in ((r"\bin (this|your)(?: own)? browser\b", r"on \1 " + me), (r"\b(T|t)his browser\b", r"\1his " + me), (r"\b(Y|y)our (?:own )?browser\b", r"\1our " + me), (r"\b(T|t)he browser\b", r"\1he " + me), (r"\bin a browser\b", "on a " + me), (r"\b([Tt])his page\b", r"\1his " + self.cfg["noun"])):
            if page or "browser" in a:
                s = re.sub(a, b, s)
        if self.cfg.get("words_js"):
            s = s.replace("Fill window", "Fill the screen")
        return s

    def note(self, slug):   # bundle.json "note" of a group: a line under each of its tools (health: general information, not advice)
        t = next((g["note"] for g in self.cfg["groups"] if slug in g["tools"] and g.get("note")), "")
        return '<p class="ba-note">%s</p>' % H.escape(t) if t else ""

    # ---------- one tool ----------
    def tool(self, slug, card):
        P = self.P.get(slug, {})
        src = page_text(slug)
        head = src.split("<body", 1)[0]
        css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", src[:src.index('id="main-content"')], flags=re.S))
        i = src.index('<div id="main-content"')
        body = src[i:box(src, i)]
        names = [u.split("?")[0].replace("https://mes.fm", "") for u in re.findall(r'<script[^>]*src="([^"]+)"', src)]
        names = [n for k, n in enumerate(names) if n.startswith("/") and not SITE_JS.search(n) and n not in names[:k]]
        names = [n for n in names if n not in P.get("drop", []) and n.rsplit("/", 1)[-1] not in self.cfg.get("drop_js", [])]
        own = [n for n in names if not n.startswith("/main_js/")]
        inline = [next(x for x in re.findall(r"<script(?![^>]*(?:src=|json))[^>]*>(.*?)</script>", src, flags=re.S) if t in x) for t in P.get("inline", [])]
        maps = re.findall(r'<script type="importmap">.*?</script>', src, flags=re.S)
        body = re.sub(r"<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", body, flags=re.S)
        body = re.sub(r"<!-- (MES-CODE(?:-LINK)?) -->.*?<!-- /\1 -->", "", body, flags=re.S)     # "Download the code" is for the web page only
        body = re.sub(r"<script\b.*?</script>", "", body, flags=re.S)
        for c in ['<div class="mes-deskcard"', '<div class="mes-apppill"', '<div class="mes-bottom-ad"', '<div id="comments-button"', '<div id="comments-box"', '<div id="fastcomments'] + P.get("cut", []):
            if c in P.get("cut", []) and c not in body:
                raise SystemExit("%s: the page changed, this box is gone: %s" % (slug, c))
            body = cut(body, c)
        body = patch(body, P.get("html", []), slug + " page")
        body = re.sub(r'(<img[^>]*\bsrc=")(https://[^"]+)', lambda m: m[1] + self.picture(m[2]), body)   # pictures of other addresses (video thumbnails) are packed
        k = body.find('<div class="tu-seo')
        if k >= 0:   # the long text of the page: folded away, below the tool
            e = box(body, k)
            inner = body[body.index(">", k) + 1:e - 6]
            if self.cfg.get("drop_words"):
                inner = drop_words(inner, self.cfg["drop_words"])
            body = body[:k] + '<details class="tu-seo ba-how"><summary>' + H.escape(self.cfg.get("how", "How it works")) + "</summary>" + inner + "</details>" + body[e:]
        for n in names:
            self.add(n, P.get("js", []) if n in own[-1:] else [])
        first = P.get("first", [])
        for n in first:
            if n.startswith("/vendor/"):
                self.used.add(n.split("/")[2])
            else:
                self.add(n, force=True)
        self.folder(slug)
        self.find(body + css)
        body = "".join(x if x.startswith("<") else self.words(x) for x in re.split(r"(<[^>]*>)", self.text(body, slug)))
        if not self.desktop:   # the app's own full screen (web/boot.js) has to look like the real one
            css = css.replace(":fullscreen", ":is(:fullscreen,.ba-fs)")
        page = self.page(card[0], css, P.get("css", ""), "tool", slug, """
<header id="ba-bar"><button type="button" id="ba-home" aria-label="All %s" title="All %s">%s</button><h1>%s</h1><button type="button" id="ba-fav" aria-pressed="false" aria-label="Favourite" title="Favourite">%s</button>%s</header>
<main id="ba-main"%s>%s</main>""" % (self.cfg["nouns"], self.cfg["nouns"], ICON["grid"], H.escape(card[0]), ICON["star"], MENU_BTN + self.tabs(slug), ' class="%s"' % P["wrap"] if P.get("wrap") else "", body + self.note(slug)),
                         self.text("".join(maps), slug), first + names + (["/%s/inline.js" % slug] if inline else []) + (["/bundle/derive.js"] if P.get("derive") else []))
        (self.www / slug).mkdir(exist_ok=True, parents=True)
        if inline:
            (self.www / slug / "inline.js").write_text(self.text("\n".join(inline), slug), encoding="utf-8")
        (self.www / slug / "index.html").write_text(page, encoding="utf-8")

    def tabs(self, slug):
        """bundle.json "tabs": the main tools one tap away; the list of all is the last tab"""
        if not self.cfg.get("tabs"):
            return ""
        t = [(x["s"], x["t"], x["i"]) for x in self.cfg["tabs"]]
        on = slug if slug in [x[0] for x in t] else ""
        one = lambda s, n, i: '<a href="/%s"%s%s>%s<span>%s</span></a>' % (s, ' aria-current="page"' if s == on else "", "" if s else " data-more", SVG % TAB_ICON[i], H.escape(n))
        return '<nav id="ba-tabs" aria-label="Main tools">%s</nav>' % "".join(one(*x) for x in t + [("", *((self.cfg["last"]["t"], self.cfg["last"]["i"]) if "last" in self.cfg else ("More", "more")))])

    def page(self, title, css, more, kind, slug, body, head="", scripts=()):
        c, csp = self.cfg, self.csp(slug)
        for h in c.get("net", {}).get(slug, []):
            csp = re.sub(r"(connect-src|img-src|media-src|font-src|style-src) ", r"\1 %s " % h, csp)
        env = dict(key=c["key"], name=c["name"], slug=slug, kind=kind, version=c["version"], tools=self.slugs, subs=self.subs, folder=c["name"], web=c.get("web", "all"), hint=c.get("try", "“light” or “wave”"), start=c.get("start", ""), noside=c.get("no_side", []), tiles=sorted(c.get("tiles", {})), recent=c.get("recent_word", "Recently used"), tabs=[x["s"] for x in c.get("tabs", [])], **({"last": 1} if "last" in c else {}))
        sc = ["/bundle/desktop.js"] if self.desktop else ["/bundle/native.js"]
        return """<!DOCTYPE html>
<html lang="en" class="ba">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
%s<title>%s</title>
<script>window.MESBUNDLE=%s;</script>
<script src="/bundle/boot.js"></script>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/vendor/bootstrap.min.css">
<style>%s</style>
<link rel="stylesheet" href="/bundle/bundle.css">
<style>:root{--app-col:%s;--app-bar:%s}body.dark-mode{--app-bar:%s}
%s</style>
%s
</head>
<body class="ba-%s"><script>MESBundleLook()</script><button type="button" id="themeToggleBtn" hidden></button>
%s
%s
%s
</body></html>
""" % ('<meta http-equiv="Content-Security-Policy" content="%s">\n' % (csp.replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'") if slug in EVAL else csp) if self.desktop else "", H.escape(title), json.dumps(env).replace("</", "<\\/"), css, c["color"], c["bar"], c["bard"], c.get("css", "") + more, head, kind, body, self.menu(slug if kind == "tool" else "", title),
               "\n".join('<script src="%s" defer></script>' % s for s in ["/bundle/" + f.name for f in self.extras] + list(scripts) + ["/bundle/bundle.js"] + sc))

    def csp(self, slug):
        """bundle.json "online": {slug: ["https://..."]}: the only services on the internet a tool may ask (the desktop program needs "network" too)"""
        on = " ".join(self.cfg.get("online", {}).get(slug, []))
        return CSP.replace("connect-src 'self'", "connect-src 'self' " + on).replace("img-src 'self'", "img-src 'self' " + on) if on else CSP

    def menu(self, slug, title):
        c = self.cfg
        rows = ""
        if slug:
            rows += '<button type="button" class="r" data-ba="home">All %s</button><a href="https://mes.fm/%s" target="_blank" rel="noopener">Open on mes.fm</a><button type="button" class="r" data-ba="share">Share this %s</button>' % (c["nouns"], slug, c["noun"])
        rows += """
  <label class="r">Look <select id="app-look"><option value="auto">Same as the device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
  <div class="r">Text size <span class="ba-ts"><button type="button" data-ts="-1" aria-label="Smaller text">A&minus;</button><b id="ba-tsv">100%</b><button type="button" data-ts="1" aria-label="Bigger text">A+</button></span></div>
  <label class="r ba-phone">Turn sideways for the big picture <input type="checkbox" id="ba-rot"></label>"""
        if not slug:
            rows += '<a href="https://mes.fm/%s" target="_blank" rel="noopener">%s on the web</a>' % (c.get("web", "all"), H.escape(c["name"]))
        rows += """<a href="https://mes.fm/all" target="_blank" rel="noopener">More MES apps</a>
  <a href="https://mes.fm/contact?subject=%s" target="_blank" rel="noopener">Contact us</a>
  <a href="https://mes.fm/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>
  <p>%s</p>""" % (urllib.request.quote(c["name"] + " app"), H.escape(c["private"]))
        return '<div id="menu-scrim"></div>\n<nav id="menu" aria-label="App menu"><div class="h"><img src="/bundle/logo.png" alt=""><div><b>%s</b><span>Version %s &middot; Math Easy Solutions</span></div></div>%s</nav>' % (H.escape(c["name"]), c["version"], rows)

    # ---------- the home page ----------
    def home(self, C):
        c, data = self.cfg, []
        for g in c["groups"]:
            data.append(dict(name=g["name"], tools=[dict(s=s, t=self.names[s][0], d=self.names[s][1], **({"k": c["keywords"][s]} if s in c.get("keywords", {}) else {})) for s in g["tools"]]))
        others = []
        for o in c.get("others", []):
            if "url" in o:   # another collection of ours
                others.append(dict(s=o["slug"], u=o["url"], t=o["name"], a=o["name"], d=o["desc"]))
                continue
            others.append(dict(s=o["slug"], t=C[o["slug"]][0] if o["slug"] in C else o["name"], a=o["name"], d=C[o["slug"]][1] if o["slug"] in C else ""))
        body = """
<header id="ba-bar" class="ba-homebar"><img src="/bundle/logo.png" alt=""><h1>%s</h1><button type="button" id="ba-dice" aria-label="Open a random %s" title="Surprise me">%s</button>%s</header>
<main id="ba-main" class="ba-list"><div class="ba-search"><input type="search" id="ba-q" placeholder="%s" aria-label="Search" autocomplete="off" autocapitalize="off" spellcheck="false"><button type="button" id="ba-qx" aria-label="Clear the search" hidden>&#10005;</button></div>
<div class="ba-chips" id="ba-chips" role="group" aria-label="Groups"></div><div id="ba-out"></div></main>
<script>window.MESBUNDLE_LIST=%s;</script>""" % (H.escape(c["name"]), c["noun"], ICON["dice"], MENU_BTN + self.tabs(""), H.escape(c.get("search") or "Search %d %s" % (len(self.slugs), c["nouns"])), json.dumps(dict(groups=data, others=others), ensure_ascii=False).replace("</", "<\\/"))
        own = HERE / self.key / "home.html"
        scripts, css = ["/bundle/home.js"], ""
        if own.exists():   # an app with few tools: its last tab is a page of its own (MES Typing Test: progress), not a list
            body = '<header id="ba-bar" class="ba-homebar"><img src="/bundle/logo.png" alt=""><h1>%s</h1>%s</header>\n<main id="ba-main" class="ba-list">%s</main>' % (H.escape(c["last"]["title"]), MENU_BTN + self.tabs(""), own.read_text(encoding="utf-8"))
            scripts, css = [], (HERE / self.key / "home.css").read_text(encoding="utf-8")
        (self.www / "index.html").write_text(self.page(c["name"], "", css, "home", "", body, "", ["/bundle/" + f.name for f in sorted((self.www / "bundle").glob("home-extra*.js"))] + scripts), encoding="utf-8")

    def build(self):
        from PIL import Image
        www, C = self.www, cards()
        C.update({k: tuple(v) for k, v in self.cfg.get("cards", {}).items()})   # the bundle's own words win
        miss = [s for s in self.slugs if s not in C or not source(s).exists()]
        if miss or len(set(self.slugs)) != len(self.slugs):
            raise SystemExit("not a page with a card on /all, or listed twice: %s" % (miss or sorted(s for s in set(self.slugs) if self.slugs.count(s) > 1)))
        if www.exists():
            shutil.rmtree(www)
        (www / "bundle" / "icons").mkdir(parents=True)
        (www / "vendor").mkdir()
        self.names = {s: (self.cfg.get("titles", {}).get(s, C[s][0]), self.cfg.get("descs", {}).get(s, C[s][1])) for s in self.slugs}
        self.extras = sorted((HERE / self.key).glob("tool-extra*.js"))
        for f in self.extras:
            shutil.copy(f, www / "bundle" / f.name)
        for s in self.slugs:
            self.tool(s, self.names[s])
        for s in self.subs:
            self.tool(s, (H.unescape(re.search(r"<title>(.*?)</title>", source(s).read_text(encoding="utf-8"), re.S)[1]).split(" | ")[0].strip(), ""))
        for s in self.slugs + [o["slug"] for o in self.cfg.get("others", [])]:
            own = next((ROOT / o["icon"] for o in self.cfg.get("others", []) if o["slug"] == s and "icon" in o), None)
            Image.open(own or SITE / C[s][2]).convert("RGBA").resize((176, 176), Image.LANCZOS).save(www / "bundle" / "icons" / (s + ".webp"), quality=86)
        for s, (f, x, y, w, h) in self.cfg.get("tiles", {}).items():
            (www / "bundle" / "tiles").mkdir(exist_ok=True)
            Image.open(ROOT / f).convert("RGB").crop((x, y, x + w, y + h)).resize((640, 480), Image.LANCZOS).save(www / "bundle" / "tiles" / (s + ".webp"), quality=82)
        if self.extra:
            self.extra(self)
        if (HERE / self.key / "home-extra.js").exists():
            shutil.copy(HERE / self.key / "home-extra.js", www / "bundle" / "home-extra.js")
        if any(p.get("derive") for p in self.P.values()):
            (www / "bundle" / "derive.js").write_text(derive(), encoding="utf-8")
        self.home(C)
        for f in ("boot.js", "bundle.js", "bundle.css", "home.js") + (("desktop.js",) if self.desktop else ()):
            shutil.copy(WEB / f, www / "bundle" / f)
        if not self.desktop:
            shutil.copy(ROOT / "office-apps" / "native.js", www / "bundle" / "native.js")
        icon = HERE / self.key / "icon.png"
        if icon.exists():
            Image.open(icon).convert("RGB").resize((160, 160), Image.LANCZOS).save(www / "bundle" / "logo.png", optimize=True)
        else:
            shutil.copy(SITE / C[self.slugs[0]][2], www / "bundle" / "logo.png")
            self.notes.append("no icon.png yet")
        shutil.copy(get("bootstrap.min.css", BOOTSTRAP), www / "vendor" / "bootstrap.min.css")
        for v in VENDOR:
            if v["dir"] in self.used:
                self.vendor(v)
        self.check()

    def vendor(self, v):
        out = self.www / "vendor" / v["dir"]
        if "tgz" in v:
            name, ver = v["tgz"].rsplit("-", 1)
            with tarfile.open(get(v["tgz"] + ".tgz", "https://registry.npmjs.org/%s/-/%s.tgz" % (name, v["tgz"]))) as t:
                for m in t.getmembers():
                    n = m.name.replace(v["strip"], "")
                    if m.isfile() and re.fullmatch(v["want"], n) and ".." not in n:
                        (out / n).parent.mkdir(parents=True, exist_ok=True)
                        (out / n).write_bytes(t.extractfile(m).read())
        for n in v.get("files", []):
            src, dst = (n, n) if isinstance(n, str) else n
            (out / dst).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(get(v["dir"] + "_" + dst.replace("/", "_"), (v["url"] + src) if "://" not in src else src), out / dst)

    def check(self):
        www, bad = self.www, []
        for f in list(www.rglob("*.html")) + list((www / "main_js").rglob("*.js")) + [f for s in self.slugs for f in (www / s).rglob("*.js")]:
            t = f.read_text(encoding="utf-8")
            for p in ("googletagmanager", "adsbygoogle.js", "googlesyndication", "fastcomments.com"):
                if p in t and p not in self.cfg.get("may_name", {}).get(f.relative_to(www).parts[0], []):
                    bad.append("%s: %s" % (f.relative_to(www), p))
            if COMPILES.search(t) and "jquery" not in f.name and f.relative_to(www).parts[0] not in EVAL:
                bad.append("%s builds a function from text: the computer app refuses that; write it without, or add the page to EVAL" % f.relative_to(www))
            if f.suffix == ".html":
                for u in re.findall(r'(?:src|href)="(/[^"#?]+)', re.sub(r"<a\b[^>]*>", "", t)):
                    if not (www / u.lstrip("/")).exists():
                        bad.append("%s: no file %s" % (f.relative_to(www), u))
        size = sum(f.stat().st_size for f in www.rglob("*") if f.is_file())
        print("%s%s: %d %s, %d files, %.1f MB" % (self.cfg["name"], " (desktop)" if self.desktop else "", len(self.slugs), self.cfg["nouns"], sum(1 for f in www.rglob("*") if f.is_file()), size / 1e6))
        for n in self.notes:
            print("  note:", n)
        if bad:
            raise SystemExit("CHECK\n  " + "\n  ".join(bad))


SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">%s</svg>'
ICON = dict(grid=SVG % '<path d="M15 5l-7 7 7 7"/>', star=SVG % '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
            menu=SVG % '<path d="M4 7h16M4 12h16M4 17h16"/>', dice=SVG % '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01"/>')
TAB_ICON = dict(calc='<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7h7M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>', cas='<path d="M4 8c3-4 5 12 8 0M4 19h7M14 9h7M14 14h7"/>',
                graph='<path d="M4 3v17h17"/><path d="M6.5 16c3 0 3.5-9 6.5-9s3 6 7 6"/>', cube='<path d="M12 2.8l8 4.4v9.6l-8 4.4-8-4.4V7.2z"/><path d="M4 7.2l8 4.4 8-4.4M12 11.6v9.6"/>',
                keys='<rect x="2.5" y="6" width="19" height="12.5" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14.5h8"/>', ear='<path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2"/><rect x="3" y="13.5" width="4.5" height="6.5" rx="1.8"/><rect x="16.5" y="13.5" width="4.5" height="6.5" rx="1.8"/>',
                mic='<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', chart='<path d="M4 4v16h16"/><path d="M7.5 15l3.5-4 3 2.5L19 7"/>',
                matrix='<path d="M7 3.5H4v17h3M17 3.5h3v17h-3"/><path d="M9 8.5h.01M15 8.5h.01M9 15.5h.01M15 15.5h.01"/>', more='<path d="M4 6h16M4 12h16M4 18h16"/>')
MENU_BTN = '<button type="button" id="menu-btn" aria-label="App menu" aria-expanded="false">%s</button>' % ICON["menu"]


def build(key, desktop=False, out=None):
    b = Bundle(key, desktop, out)
    b.build()
    gz = [str(f.relative_to(b.www)) for f in b.www.rglob("*.gz")]
    if gz:
        raise SystemExit("CHECK: Android's build unpacks and renames .gz files, the app would look for them forever: " + ", ".join(gz))


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    o = [x[6:] for x in sys.argv[1:] if x.startswith("--out=")]
    if not a:
        raise SystemExit(__doc__)
    for k in a:
        build(k, "--desktop" in sys.argv, o[0] if o else None)
