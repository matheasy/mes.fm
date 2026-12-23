# script-fix-relative-canonicals

- `fix_relative_canonicals.py` -- rewrites root-relative `<link rel="canonical" href="/path">` to `https://mes.fm/path` (211 pages on 2026-10-03: all puzzles, the memes/ gallery items, the card hubs, contact / donate / privacy-policy, the homepage; found by the Site Index "Canonical is not absolute" issue). Only the href changes. HTTrack `_http*` folders skipped; idempotent; **dry-runs by default (-v lists pages), `--apply` writes.** New classic pages should carry an absolute canonical from the start.
