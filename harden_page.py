#!/usr/bin/env python3
"""Pages that handle secrets (mes.fm/keys): no code from other sites and no script written inside the page, so that the strict
Content-Security-Policy in vercel.json (script-src 'self') can be used. Runs by itself at the end of build_tool_apps.py for an APPS entry with
secure=True; by hand: python3 harden_page.py keys [--apply]. What it does to mes.fm/<slug>/index.html:
  - bootstrap.css and jQuery come from this site (/keys/css/bootstrap.min.css, /main_js/jquery-1.11.3.min.js),
  - every inline <script> moves to /<slug>/js/shell-<n>.js (same place, same order; JSON-LD stays: it is data, not code),
  - https://mes.fm/... scripts and pictures become root-relative, <html> gets data-secure-page (site-search.js then loads no ratings, bug
    report, voice or app-link scripts).
It stops when something is left that the policy would block. Run it again after any script that adds inline code to the page."""
import hashlib, re, sys
from pathlib import Path
SITE = Path(__file__).resolve().parent / "mes.fm"

def harden(slug, apply):
    p = SITE / slug / "index.html"; h = p.read_text(encoding="utf-8")
    h = re.sub(r'<link rel="stylesheet" href="https://maxcdn\.bootstrapcdn\.com/bootstrap/3\.3\.7/css/bootstrap\.min\.css"[^>]*>', '<link rel="stylesheet" href="/keys/css/bootstrap.min.css">', h)
    h = re.sub(r'https://ajax\.googleapis\.com/ajax/libs/jquery/1\.11\.3/jquery\.min\.js', '/main_js/jquery-1.11.3.min.js', h)
    h = re.sub(r'((?:src|data-src)=["\'])https://mes\.fm/', r'\1/', h)
    if "data-secure-page" not in h: h = h.replace("<html ", '<html data-secure-page data-no-rating ', 1)
    files = {}
    def out(m):
        if "ld+json" in m.group(1) or "src=" in m.group(1) or not m.group(2).strip(): return m.group(0)
        code = m.group(2).strip() + "\n"; name = "shell-%s.js" % hashlib.sha256(code.encode()).hexdigest()[:8]; files[name] = code
        return '<script src="/%s/js/%s"></script>' % (slug, name)
    h = re.sub(r"<script([^>]*)>(.*?)</script>", out, h, flags=re.S)
    bad = re.findall(r'<(?:script|link|iframe|img)[^>]*(?:src|href)=["\']https?://(?!mes\.fm)[^"\']+', h) + re.findall(r'\son(?:click|load|error|change|input|submit)=["\'][^"\']*', h) + re.findall(r'href=["\']javascript:[^"\']*', h)
    bad = [b for b in bad if "canonical" not in b]
    if bad: sys.exit("harden_page: %s still has: %s" % (slug, bad[:6]))
    if apply:
        for n, c in files.items(): (SITE / slug / "js" / n).write_text(c, encoding="utf-8")
        for f in (SITE / slug / "js").glob("shell-*.js"):
            if f.name not in h: f.unlink()
        p.write_text(h, encoding="utf-8")
    print("harden_page: %s ok, %d scripts moved out%s" % (slug, len(files), "" if apply else " (dry run)"))

if __name__ == "__main__":
    for s in [a for a in sys.argv[1:] if not a.startswith("--")] or ["keys"]: harden(s, "--apply" in sys.argv)
