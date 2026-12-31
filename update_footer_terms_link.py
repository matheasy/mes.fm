#!/usr/bin/env python3
"""Footer: add "Terms of Use" (-> /terms) right after "Privacy Policy" in the shared footer (2026-12-30, /edits 9f72cd0b97fd).

Covers every mes.fm/**/*.html with the shared footer (HTTrack _http* captures and node_modules skipped), every build.mjs,
and the root templates / generators that carry the footer, so rebuilds keep it. The link uses the same href style as the
privacy link beside it ("/privacy-policy" or "https://mes.fm/privacy-policy").

Idempotent. Dry-runs by default (-v lists files); --apply writes. --core = only templates, generators and the main pages
(home, contact, privacy policy, terms). Files with uncommitted changes are skipped and listed; --include-dirty patches them too.
"""
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
APPLY, VERBOSE, DIRTY_OK, CORE = ("--apply" in sys.argv, "-v" in sys.argv, "--include-dirty" in sys.argv, "--core" in sys.argv)
CORE_PAGES = {"index.html", "contact.html", "privacy-policy.html", "terms.html", "cubic-formula/child-template.html"}

LINK = re.compile(r'(?P<ind>[ \t]*)<a class="footer__text" href="(?P<pre>(?:https://mes\.fm)?/)privacy-policy">Privacy Policy</a>'
                  r'(?P<sep><span class="footer__separator"> \| </span>)(?!\s*<a class="footer__text" href="(?:https://mes\.fm)?/terms")')


def add(m):
    return '%s\n%s<a class="footer__text" href="%sterms">Terms of Use</a>%s' % (m.group(0), m.group("ind"), m.group("pre"), m.group("sep"))


def files():
    for d, dirs, names in os.walk(SITE):
        dirs[:] = [x for x in dirs if x != "node_modules" and not x.startswith("_http")]
        for n in names:
            p = Path(d) / n
            if n == "build.mjs" or (n.endswith(".html") and (not CORE or p.relative_to(SITE).as_posix() in CORE_PAGES)):
                yield p
    for p in ROOT.glob("*"):
        if p.suffix in (".html", ".py") and p.name != Path(__file__).name:
            yield p


def main():
    dirty = set()
    if not DIRTY_OK:
        out = subprocess.run(["git", "status", "--porcelain"], cwd=ROOT, capture_output=True, text=True).stdout
        dirty = {ROOT / l[3:].strip('"') for l in out.splitlines() if l[:2].strip() and not l.startswith("??")}
    n = skipped = 0
    for p in sorted(files()):
        try:
            s = p.read_bytes().decode("utf-8")     # bytes: keep the line endings of old mirrored pages
        except UnicodeDecodeError:
            continue
        new, k = LINK.subn(add, s)
        if not k:
            continue
        if p in dirty:
            skipped += 1
            print("skip (uncommitted changes):", p.relative_to(ROOT))
            continue
        n += 1
        if VERBOSE:
            print(p.relative_to(ROOT))
        if APPLY:
            p.write_bytes(new.encode("utf-8"))
    print("%d file(s) %s, %d skipped" % (n, "patched" if APPLY else "to patch (dry run, --apply writes)", skipped))


if __name__ == "__main__":
    main()
