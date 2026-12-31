#!/usr/bin/env python3
"""Snapshot of a public BitChute channel's video list, read by mes.fm/math/build.mjs.

  EyesIsWatchin https://www.bitchute.com/channel/LzzSQpmQ4HUK/ -> mes.fm/math/eyesiswatchin-videos.json (page mes.fm/eyesiswatchin)

Per video: id, title, duration (seconds), views, date, newest first. Only this public list is read: no video is downloaded, and the pictures stay
on BitChute's servers. The list comes from the address the channel page itself uses (at most 50 videos a call, no key); BitChute does not allow
other sites' pages to read it (no CORS), so mes.fm/eyesiswatchin has no live top-up like /youtube.

    python3 update_bitchute_list.py            # dry run: what changed
    python3 update_bitchute_list.py --apply    # write, then `npm run build` in mes.fm/math (diff; git checkout math/link-meta.json)
"""
import json
import pathlib
import re
import subprocess
import sys

API = "https://api.bitchute.com/api/beta/channel/videos"
CHANNEL = "LzzSQpmQ4HUK"
OUT = pathlib.Path(__file__).resolve().parent / "mes.fm" / "math" / "eyesiswatchin-videos.json"


def page(offset):
    r = subprocess.run(["curl", "-sS", "-f", "-m", "30", "-X", "POST", API, "-A", "mes.fm-lists/1.0", "-H", "content-type: application/json",
                        "-d", json.dumps({"channel_id": CHANNEL, "offset": offset, "limit": 50})], capture_output=True, text=True, check=True)
    return json.loads(r.stdout).get("videos") or []


def seconds(t):
    n = 0
    for p in str(t or "0").split(":"):
        n = n * 60 + int(p)
    return n


def main():
    out, seen, off = [], set(), 0
    while off < 5000:
        got = page(off)
        for v in got:
            if not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", v["video_id"]) or v["video_id"] in seen or v.get("state_id") != "published":
                continue
            seen.add(v["video_id"])
            title = re.sub(r"\s+([,.])", r"\1", re.sub(r"\s+", " ", v["video_name"])).strip()
            out.append({"id": v["video_id"], "title": title, "dur": seconds(v["duration"]), "views": int(v["view_count"]), "date": v["date_published"][:10]})
        if len(got) < 50:
            break
        off += 50
    out.sort(key=lambda v: v["date"], reverse=True)
    old = json.loads(OUT.read_text()) if OUT.exists() else []
    if old and len(out) < 0.8 * len(old):
        sys.exit(f"only {len(out)} videos came back, the saved list has {len(old)}: not written")
    had = {v["id"] for v in old}
    print(f"{len(out)} videos ({len(old)} before), new: {sum(v['id'] not in had for v in out)}, gone: {len(had - seen)}")
    for v in out:
        if v["id"] not in had and old:
            print("  +", v["date"], v["title"])
    if "--apply" in sys.argv:
        OUT.write_text("[\n" + ",\n".join(json.dumps(v, ensure_ascii=False) for v in out) + "\n]\n")
        print("wrote", OUT)


main()
