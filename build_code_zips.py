#!/usr/bin/env python3
"""Download the code of a physics simulator (/edits 6a69bd8e0076, 2026-12-30).

For every page in SLUGS: writes mes.fm/<slug>/code/<slug>-code.zip (the page's own source files from tool_apps_src/, its node tests, a small
local server and a README with the copyright notice) and puts a "Download the code" box on the page, marker-delimited so a re-run replaces it:
  * <!-- MES-CODE-LINK -->  a small link under the page description, down to the box
  * <!-- MES-CODE -->       the box itself, above the Comments bar

The notice is the one of the repository's README.md ("License / usage"), read from that file, so the two can't drift apart.
build_tool_apps.py runs this for the pages it rebuilds. The zips are deterministic: no source change = no change in git.
Dry-runs by default; --apply writes; --only=slug,slug; --check unpacks every zip into a temporary folder and runs its tests there."""
import html
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE, SRC = ROOT / "mes.fm", ROOT / "tool_apps_src"

SLUGS = """3d-fluid-simulator atomic-clock-simulator black-hole-simulator bridge-builder car-sandbox circuit-simulator crash-physics double-pendulum droplet
ductile-fracture-simulator earth-curvature-calculator electromagnetic-fields-simulator falling-plank-simulator faster-than-light-shadow-simulator
fluid-simulator grounding-rod-simulator gyroscope-simulator half-life-simulator heart-simulator hologram hookes-law-simulator
hutchison-effect-simulator ideal-gas-simulator lens-mirror-simulator light-in-a-medium luders-bands maxwell-vortices metric-tensor
michelson-morley-experiment multibody-simulator negative-index neuron-simulator orbit-simulator photoelectric-effect-simulator
projectile-motion-simulator quantum quantum-computing quaternions redshift-simulator reynolds-number-calculator school-physics
space-shuttle-simulator spin-half spin-simulator spin-wave-field standing-wave-simulator time-dilation""".split()

# files another page owns that a test file reads (path as the test asks for it)
EXTRA = {"3d-fluid-simulator": {"fluid-simulator/%s" % f: "tool_apps_src/fluid-simulator/" + f for f in ("lib.js", "rheo.js")},
         "projectile-motion-simulator": {"school-physics-kit/lib.js": "tool_apps_src/school-physics-kit/lib.js"}}
SITE_TESTS = {"school-physics"}      # test files that check pages of the site, not physics: left out

SERVE = r"""// Runs this simulator on your own computer:  node serve.js   then open http://localhost:8000
// The page's own files (the folder next to this one) come from your disk, so a change in them shows after a reload.
// Shared parts of the page (buttons, 3D library, pictures) are read from https://mes.fm, so this needs the internet.
"use strict";
const http = require("http"), https = require("https"), fs = require("fs"), path = require("path");
const JS_PATH = @@JSPATH@@;      // the address the page asks for
const PARTS = @@PARTS@@;         // the source files it is made of, in this order
const port = +process.argv[2] || 8000;
http.createServer(function (q, r) {
  const url = (q.url || "/").split("?")[0];
  if (url === "/") { r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return r.end(fs.readFileSync(path.join(__dirname, "index.html"))); }
  if (url === JS_PATH) {
    r.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    return r.end(PARTS.map(function (p) { return fs.readFileSync(path.join(__dirname, p), "utf8"); }).join("\n"));
  }
  if (q.method !== "GET" || url.startsWith("/api/")) { r.writeHead(404); return r.end(); }
  https.get({ host: "mes.fm", path: q.url, headers: { "User-Agent": "mes-code-zip" } }, function (up) {
    r.writeHead(up.statusCode, { "Content-Type": up.headers["content-type"] || "application/octet-stream" });
    up.pipe(r);
  }).on("error", function () { r.writeHead(502); r.end(); });
}).listen(port, "127.0.0.1", function () { console.log("Open http://localhost:" + port); });
"""


def test_files(slug):
    """<slug>-tests.js, or the shorter name some older simulators use (half-life-tests.js); /quantum has one file per tab."""
    if slug in SITE_TESTS:
        return []
    if slug == "quantum":
        return sorted(SRC / ("quantum-%s-tests.js" % x) for x in ("atom", "ent", "slit", "tunnel"))
    names = [slug, re.sub(r"-(simulator|experiment|calculator)$", "", slug)]
    return next(([SRC / (n + "-tests.js")] for n in names if (SRC / (n + "-tests.js")).exists()), [])


def notice():
    """The README's own words, as plain text."""
    t = (ROOT / "README.md").read_text(encoding="utf-8")
    t = t[t.index("## License / usage"):].split("\n", 1)[1]
    t = re.split(r"\n## ", t)[0].strip()
    paras = [re.sub(r"\s*\n\s*", " ", p) for p in re.split(r"\n\s*\n", t)]
    return paras


def plain(md):
    return re.sub(r"\[([^\]]*)\]\(([^)]*)\)", r"\1 (\2)", md).replace("**", "")


def rich(md):
    h = html.escape(md, quote=False)
    h = re.sub(r"\[([^\]]*)\]\((https://mes\.fm)?([^)]*)\)", r'<a href="\3">\1</a>', h)
    return re.sub(r"\*\*([^*]*)\*\*", r"<b>\1</b>", h)


def wrap(t, n=100):
    out, line = [], ""
    for w in t.split():
        if len(line) + len(w) + 1 > n:
            out.append(line)
            line = w
        else:
            line = (line + " " + w).strip()
    return "\n".join(out + [line])


def parts(slug, cfg, me):
    """(path in the zip, path on disk) of the page's script, in the order build_tool_apps joins them."""
    d = SRC / slug
    out = [("%s/%s-lib.js" % (slug, o), SRC / o / "lib.js") for o in cfg.get("lib_from", [])]
    out += [("%s/%s" % (slug, p), d / p) for p in (["lib.js"] if (d / "lib.js").exists() else []) + list(cfg.get("js_parts", [])) + ["app.js"]]
    return out


def make(slug, B):
    cfg = B.APPS[slug]
    d, tests = SRC / slug, test_files(slug)
    js = parts(slug, cfg, None)
    page, _, jsp = B.build_from_source(slug, cfg, (ROOT / "tool_page_template.html").read_text(encoding="utf-8"))
    jspath = "/" + str(jsp.relative_to(SITE)).replace(os.sep, "/")
    css = page[page.index("<style>", page.index("</style>")):]
    css = css[:css.index("</style>") + 8]
    a = page.index('<h1 class="page-title"')
    m = re.search(r"<!-- PC \(Responsive/Rectangle\) Matched Content -->", page[a:])
    body = page[a:a + m.start()] if m else page[a:page.index('<div id="comments-button"')]
    srcs = re.findall(r'<script src="[^"]+"[^>]*></script>', page[page.index("jquery.min.js"):])
    srcs = [s for s in srcs if "/js/" in s or any(p in s for p in cfg.get("pre_js", [])) or "stage-ctl" in s]
    index = ('<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n'
             '<title>%s (local copy)</title>\n<!-- Copy of https://mes.fm/%s for testing. See README.txt for the terms. -->\n'
             '<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 Arial,Helvetica,sans-serif;color:#333}#main-content{max-width:1200px;margin:0 auto;padding:12px}</style>\n%s</head>\n'
             '<body><div id="main-content" class="page-content">\n%s\n</div>\n%s\n</body></html>\n') % (html.escape(cfg["title"]), slug, css, body, "\n".join(srcs))
    phys = [z for z, _ in js if not z.endswith("/app.js") and not re.search(r"/(ui-|tabs|view|photos|sfx|map)", z)]
    readme = [cfg["title"] + ": the code", "https://mes.fm/" + slug, "", "COPYRIGHT"] + [wrap(plain(p)) + "\n" for p in notice()] + [
        "You may run it, read it and test it to check our physics. Found a mistake? Tell us: https://mes.fm/contact", "",
        "WHAT IS INSIDE"]
    if phys:
        readme.append("  %s   the physics: plain JavaScript, no web page needed" % ", ".join(phys))
    readme += ["  %s/app.js   the page: drawing, buttons, charts" % slug, "  %s/content.html, app.css   the page's text and styles" % slug]
    readme += ["  %s   the checks we run on the physics" % t.name for t in tests]
    readme += ["  run/serve.js   shows the simulator on your own computer", "", "RUN IT (needs Node.js, free from https://nodejs.org)"]
    readme += ["  Test the physics:     node " + t.name for t in tests]
    readme += ["  Open the simulator:   node run/serve.js     then go to http://localhost:8000",
               "  A change you make in the %s folder shows after a reload." % slug,
               "  The buttons, the 3D library and pictures shared by all our pages are read from mes.fm, so stay online.", ""]
    if (d / "lib.js").exists():
        g = re.search(r"module\.exports\s*=\s*(\w+)", (d / "lib.js").read_text(encoding="utf-8"))
        readme += ["USE THE PHYSICS IN YOUR OWN TEST", "  const P = require('./%s/lib.js');" % slug,
                   "  console.log(Object.keys(P));   // every function and constant; the comments in lib.js explain them", ""]
    files = {"README.txt": "\n".join(readme), "run/index.html": index,
             "run/serve.js": SERVE.replace("@@JSPATH@@", json.dumps(jspath)).replace("@@PARTS@@", json.dumps(["../" + z for z, _ in js]))}
    for z, p in js:
        files[z] = p.read_bytes()
    for p in sorted(d.rglob("*")):
        if p.is_file() and p.suffix in (".js", ".css", ".html", ".json") and "seo" not in p.parts and p.name != "seo.html":
            files.setdefault("%s/%s" % (slug, p.relative_to(d)), p.read_bytes())
    for t in tests:
        files[t.name] = t.read_bytes()
    for z, p in EXTRA.get(slug, {}).items():
        files[z] = (ROOT / p).read_bytes()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as f:
        for name in sorted(files, key=lambda n: (n != "README.txt", n)):
            i = zipfile.ZipInfo("%s-code/%s" % (slug, name), (2026, 1, 1, 0, 0, 0))
            i.compress_type, i.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
            v = files[name]
            f.writestr(i, v.encode("utf-8") if isinstance(v, str) else v)
    return buf.getvalue(), [t.name for t in tests], bool(phys)


CSS = ("#mes-code{margin:22px 0 14px;padding:14px 16px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;color:#1f2937;font-size:15px;line-height:1.5}"
       "#mes-code h2{margin:0 0 6px;font-size:19px;color:#111827}#mes-code p,#mes-code li,#mes-code div{color:#1f2937}#mes-code p{margin:0 0 8px}"
       "#mes-code .mc-b{display:inline-block;margin:2px 0 8px;padding:9px 16px;border-radius:8px;background:#1d4ed8;color:#fff;font-weight:700;text-decoration:none}#mes-code .mc-b:hover{background:#1e40af}"
       "#mes-code a:not(.mc-b){color:#1d4ed8}#mes-code code{padding:1px 5px;border-radius:4px;background:#e2e8f0;color:#0f172a;font-size:.92em;overflow-wrap:anywhere}"
       "#mes-code ul{margin:4px 0 8px;padding-left:20px;list-style:disc}#mes-code .mc-c{margin-top:8px;padding-top:8px;border-top:1px solid #cbd5e1;font-size:13.5px}#mes-code summary{cursor:pointer;font-weight:600;color:#1f2937}"
       ".mes-code-link{margin:0 0 8px;font-size:14px}.mes-code-link a{color:#1d4ed8}"
       "html body.dark-mode #mes-code{background:#1f2430;border-color:#3a4252;color:#e6e9ef}html body.dark-mode #mes-code :is(h2,p,li,div,summary,b){color:#e6e9ef}"
       "html body.dark-mode #mes-code a:not(.mc-b),html body.dark-mode .mes-code-link a{color:#93c5fd}html body.dark-mode #mes-code .mc-b{background:#2563eb;color:#fff}"
       "html body.dark-mode #mes-code code{background:#111827;color:#e6e9ef}html body.dark-mode #mes-code .mc-c{border-color:#3a4252}")

LINK_RE = re.compile(r"<!-- MES-CODE-LINK -->.*?<!-- /MES-CODE-LINK -->", re.S)
BOX_RE = re.compile(r"<!-- MES-CODE -->.*?<!-- /MES-CODE -->\n?", re.S)


def patch(page, slug, size, has_tests, has_lib):
    page = BOX_RE.sub("", LINK_RE.sub("", page))
    m = re.search(r'<p class="page-description">.*?</p>', page, re.S)
    c = page.find('<div id="comments-button"')
    assert m and c > m.end(), slug
    kb = max(1, round(size / 1024))
    li = []
    if has_lib:
        li.append("<li>The physics on its own, in plain JavaScript (<code>lib.js</code>)</li>")
    if has_tests:
        li.append("<li>The checks we run on it: %s</li>" % ", ".join("<code>node %s</code>" % t for t in has_tests))
    li.append("<li>The whole page, to run and change on your own computer: <code>node run/serve.js</code></li>")
    li.append("<li>A README that explains the files</li>")
    box = ('<!-- MES-CODE --><section id="mes-code" aria-labelledby="mes-code-h"><style>%s</style><h2 id="mes-code-h">Download the code</h2>'
           "<p>Check our work: run this simulator yourself, read the formulas in the code, change them and test them.</p>"
           '<a class="mc-b" href="/%s/code/%s-code.zip" download>⬇ Download the code (zip, %d KB)</a>'
           "<details><summary>What is inside</summary><ul>%s</ul><p>You need <a href=\"https://nodejs.org\" target=\"_blank\" rel=\"noopener\">Node.js</a> (free) to run it.</p></details>"
           '<div class="mc-c"><p><b>Copyright.</b> %s</p></div></section><!-- /MES-CODE -->\n') % (CSS, slug, slug, kb, "".join(li), "</p><p>".join(rich(p) for p in notice()).replace("This repository", '<a href="https://github.com/matheasy/mes.fm" target="_blank" rel="noopener">This repository</a>', 1))
    link = '<!-- MES-CODE-LINK --><p class="mes-code-link"><a href="#mes-code">⬇ Download the code of this %s</a></p><!-- /MES-CODE-LINK -->' % ("calculator" if slug.endswith("calculator") else "simulator" if "simulator" in slug else "page")
    return page[:m.end()] + link + page[m.end():c] + box + page[c:]


def run(only=None, apply=False, quiet=False):
    import build_tool_apps as B
    done = []
    for slug in SLUGS:
        if only and slug not in only:
            continue
        data, t, lib = make(slug, B)
        out, idx = SITE / slug / "code" / (slug + "-code.zip"), SITE / slug / "index.html"
        old = idx.read_text(encoding="utf-8")
        new = patch(old, slug, len(data), t, lib)
        ch = (not out.exists() or out.read_bytes() != data, new != old)
        if not quiet or any(ch):
            print("%-38s %4d KB%s%s" % (slug, len(data) // 1024, "" if t else "  (no tests)", "  zip+page" if all(ch) else "  zip" if ch[0] else "  page" if ch[1] else ""))
        if apply:
            out.parent.mkdir(exist_ok=True)
            if ch[0]:
                out.write_bytes(data)
            if ch[1]:
                idx.write_text(new, encoding="utf-8")
        done.append((slug, data, t))
    return done


def check(done):
    def one(x):
        slug, data, t = x
        if not t:
            return slug, "no tests", ""
        with tempfile.TemporaryDirectory() as td:
            zipfile.ZipFile(io.BytesIO(data)).extractall(td)
            try:
                for f in t:
                    r = subprocess.run(["node", f], cwd=os.path.join(td, slug + "-code"), capture_output=True, text=True, timeout=240)
                    if r.returncode:
                        break
            except subprocess.TimeoutExpired:
                return slug, "TIMEOUT", ""
            return slug, "ok" if r.returncode == 0 else "FAILED", (r.stdout + r.stderr)[-400:]
    with ThreadPoolExecutor(8) as ex:
        res = list(ex.map(one, done))
    for s, r, o in res:
        print("%-38s %s%s" % (s, r, "\n" + o if r not in ("ok", "no tests") else ""))
    return all(r in ("ok", "no tests") for _, r, _ in res)


if __name__ == "__main__":
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    d = run(only, "--apply" in sys.argv)
    if "--check" in sys.argv and not check(d):
        sys.exit(1)
    print("" if "--apply" in sys.argv else "(dry run -- pass --apply)")
