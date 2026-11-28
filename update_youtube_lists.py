#!/usr/bin/env python3
"""Snapshot three YouTube lists into the JSON files read by the hub generators.

  * https://www.youtube.com/@mes/videos            -> mes.fm/math/youtube-videos.json      (page mes.fm/youtube, built by mes.fm/math/build.mjs)
  * https://www.youtube.com/@mestruth/videos       -> mes.fm/math/youtube-mestruth-videos.json (page mes.fm/youtube-mestruth, same build)
  * playlist PLai3U8-WIK0FfZ_7hUuyO7xN8lp5oaDiu    -> mes.fm/experiments/draft-videos.json (page mes.fm/experiments-draft, mes.fm/experiments/build.mjs;
                                                      an unlisted "DRAFT experiments" playlist)
  * playlist PLai3U8-WIK0HdmnNqdqxhSSd5jNSUtvKk    -> mes.fm/math/djw-youtube-videos.json  (page mes.fm/djw-youtube, mes.fm/math/build.mjs;
                                                      the unlisted DJW playlist, playlist order; the page is noindex)
  * playlist PLa5fm1VQVdz4                          -> mes.fm/math/columbia-news-videos.json (page mes.fm/columbia-disaster-news, math/build.mjs;
                                                      "Columbia Disaster Feb 1, 2003: Full News Coverage + Amateur Footage", playlist order,
                                                      each video also keeps its channel name as "ch")

Per video: id, title, duration (seconds), views. Order is YouTube's own, newest first (channel Videos tab; the draft playlist is kept newest first
too, which was checked on 2026-10-09). Private / deleted entries are dropped. The build scripts run offline from these snapshots, so after new
uploads:

    python3 update_youtube_lists.py --apply      # refresh both JSON files (needs yt-dlp)
    cd mes.fm/math && npm run build              # then diff, and `git checkout math/link-meta.json`
    cd mes.fm/experiments && npm run build

Dry-runs by default (prints counts and what changed); --apply writes. --only=mes,mestruth,draft,djw,columbia limits it to those lists.
"""
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent / "mes.fm"
LISTS = [
    ("mes", "https://www.youtube.com/@mes/videos", ROOT / "math" / "youtube-videos.json"),
    ("mestruth", "https://www.youtube.com/@mestruth/videos", ROOT / "math" / "youtube-mestruth-videos.json"),
    ("draft", "https://www.youtube.com/playlist?list=PLai3U8-WIK0FfZ_7hUuyO7xN8lp5oaDiu", ROOT / "experiments" / "draft-videos.json"),
    ("djw", "https://www.youtube.com/playlist?list=PLai3U8-WIK0HdmnNqdqxhSSd5jNSUtvKk", ROOT / "math" / "djw-youtube-videos.json"),
    ("columbia", "https://www.youtube.com/playlist?list=PLa5fm1VQVdz4", ROOT / "math" / "columbia-news-videos.json"),
]
WITH_CHANNEL = {"columbia"}  # lists whose snapshot also keeps each video's channel name ("ch")


def fetch(url, ch=False):
    p = subprocess.run(["yt-dlp", "--flat-playlist", "--dump-json", "--no-update", url], capture_output=True, text=True, check=True)
    out, seen = [], set()
    for line in p.stdout.splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        title = re.sub(r"\s+", " ", r.get("title") or "").strip()
        if not title or title in ("[Private video]", "[Deleted video]"):
            continue
        if r['id'] in seen:
            continue
        seen.add(r['id'])
        v = {"id": r["id"], "title": title, "dur": int(r.get("duration") or 0), "views": int(r.get("view_count") or 0)}
        if ch:
            v["ch"] = (r.get("channel") or r.get("uploader") or "").strip()
        out.append(v)
    return out


def main():
    apply = "--apply" in sys.argv
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)
    for key, url, path in LISTS:
        if only and key not in only:
            continue
        new = fetch(url, key in WITH_CHANNEL)
        old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        oi = {v["id"] for v in old}; ni = {v["id"] for v in new}
        print(f"{path.relative_to(ROOT.parent)}: {len(new)} videos (was {len(old)}; +{len(ni - oi)} -{len(oi - ni)})")
        if apply:
            path.write_text(json.dumps(new, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    if not apply:
        print("dry run: pass --apply to write")


if __name__ == "__main__":
    main()
