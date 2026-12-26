"""latest.py <app> "What is new, in one sentence" : tells the desktop programs that a new version can be downloaded (mes.fm/apps/latest-desktop.json).
Run it after ./release.sh and after the GitHub release and the /download/<app>-... lines are in place. Reads the version and the fingerprints from out/<app>/dist."""
import hashlib, json, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
F = HERE.parent / "mes.fm" / "apps" / "latest-desktop.json"
app, what = sys.argv[1], sys.argv[2]
cfg = json.loads((HERE / "apps" / app / "app.json").read_text(encoding="utf-8"))
v, dist = cfg["version"], HERE / "out" / app / "dist"
sha = {}
for f in sorted(dist.iterdir()):
    if v not in f.name or f.suffix not in (".dmg", ".exe"):
        continue
    part = "windows" if f.suffix == ".exe" else "mac" if "arm64" in f.name else "mac-intel"
    assert part not in sha, "two files for " + part
    sha[part] = hashlib.sha256(f.read_bytes()).hexdigest()
assert set(sha) == {"mac", "mac-intel", "windows"}, "files missing in %s: only %s" % (dist, sorted(sha))
j = json.loads(F.read_text(encoding="utf-8")) if F.exists() else {"_about": "Newest version of each MES desktop program (GitHub downloads), read by desktop-shell/src/update.js. Written by desktop-shell/latest.py after a release is live."}
j[cfg["id"]] = {"v": v, "what": what, "sha": sha}
F.write_text(json.dumps(j, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
print("latest-desktop.json:", cfg["id"], v)
