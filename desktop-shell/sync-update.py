#!/usr/bin/env python3
"""Copy the "new version is ready" code of desktop-shell/src into the desktop programs with a shell of their own (their src/ goes into the program as it is).
python3 desktop-shell/sync-update.py [--check]      --check: only say which copies are old (exit 1). Run it after changing update.js, update-host.js, update-ui.js or stores.json."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TO = ["pdf-desktop", "screenshot-desktop", "gallery-desktop"]
PRE = '''/* made by desktop-shell/sync-update.py from src/update-ui.js: change it there. Runs beside the page (its own world), so no page has to know about it. */
"use strict";
%s
(function () {
	const { ipcRenderer } = require("electron"); if (window.top !== window) return;
	MESUpdateUI({ mac: process.platform === "darwin", bars: [["#pd .pd-top-l", "#none"], ["#ab", "#ab-folder"], ["#bar", "#b-lib"]],
		on: cb => ipcRenderer.on("mes:update", (e, v) => cb(v)),
		call: (ch, what) => ipcRenderer.invoke("mes:" + ch, what).then(r => { if (r && r.error) throw new Error(r.error); return r ? r.value : null; }) });
})();
'''


def files():
    s = HERE / "src"
    out = {n: (s / n).read_text(encoding="utf-8") for n in ("update.js", "update-host.js", "stores.json")}
    out["update-preload.js"] = PRE % (s / "update-ui.js").read_text(encoding="utf-8").rstrip()
    return out


old = 0
for d in TO:
    for n, t in files().items():
        f = HERE.parent / d / "src" / n
        if f.exists() and f.read_text(encoding="utf-8") == t:
            continue
        old += 1
        print(("old: " if "--check" in sys.argv else "written: ") + str(f.relative_to(HERE.parent)))
        if "--check" not in sys.argv:
            f.write_text(t, encoding="utf-8")
print("%d file(s) %s" % (old, "differ" if "--check" in sys.argv else "written"))
sys.exit(1 if old and "--check" in sys.argv else 0)
