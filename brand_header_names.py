#!/usr/bin/env python3
"""brand_header_names.py (2026-12-09) -- the name at the top of every calculator / tool page reads "MES <name>".

Owner: people should remember the site by name and search "MES Grade Calculator" etc. next time, so the header
line (<p class="calculator-title">) puts MES first:
  - "Grade Calculator by MES" (the classic calculator sites and their meme / tutorial pages) -> "MES Grade Calculator";
  - a page built by build_tool_apps.py whose header has no MES ("Grade Calculator") -> "MES Grade Calculator",
    using build_tool_apps.mes_name / mes_header (so APPS entries with plain_header=True, e.g. /reminder, stay as they are).
Only the visible header changes; <title>, og:title and JSON-LD keep the plain name for Google.
build_tool_apps.py applies the same rule on every rebuild; the percentage translations / guides get theirs from
build_percentage_translations.py / build_percentage_guides.py. Idempotent; dry-runs by default, -v lists, --apply writes.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
sys.path.insert(0, str(ROOT))
import build_tool_apps as B  # noqa: E402

APPLY = "--apply" in sys.argv
VERBOSE = "-v" in sys.argv
BY = re.compile(r'(<p class="calculator-title">)([^<]*?\S)\s+by MES(</p>)')


def main():
    tool_pages = {}
    for slug, cfg in B.APPS.items():
        tool_pages[(SITE / cfg.get("out", slug + "/index.html")).resolve()] = cfg
    changed = 0
    for f in sorted(SITE.rglob("*.html")):
        rel = f.relative_to(SITE).as_posix()
        if "_http" in rel or "/extension/" in rel or "node_modules" in rel:
            continue
        s = f.read_text(encoding="utf-8", errors="surrogateescape")
        if "calculator-title" not in s:
            continue
        new = BY.sub(lambda m: m.group(1) + "MES " + m.group(2) + m.group(3), s, count=1)
        cfg = tool_pages.get(f.resolve())
        if cfg is not None:
            new = B.mes_header(new, cfg)
        if new != s:
            changed += 1
            if VERBOSE:
                a = re.search(r'<p class="calculator-title">([^<]*)</p>', new)
                print("  %-60s %s" % (rel, a.group(1) if a else "?"))
            if APPLY:
                f.write_text(new, encoding="utf-8", errors="surrogateescape")
    print("%d pages %s" % (changed, "changed" if APPLY else "would change (dry run, --apply writes)"))


if __name__ == "__main__":
    main()
