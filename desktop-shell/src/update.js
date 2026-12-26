/* "A new version is ready" for the copies from mes.fm (the stores update their own). At every start, and once an hour while it is open, the program reads https://mes.fm/apps/latest-desktop.json
   (nothing about the person or the files is sent), and the window shows an "Update to 1.2.3" button in its top bar until the new version is installed, and a small card: Update downloads the installer, checks its fingerprint and opens it.
   Later puts the card away for 3 days; the button stays.
   Help > Look for New Versions by Itself switches it off. Raise a number in that file only after the download is live (desktop-shell/latest.py). */
"use strict";
const { app, net, shell } = require("electron"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const HOUR = 3600000, DAY = 24 * HOUR;
function newer(a, b) { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; }
/* only a full, sensible entry counts */
function pick(j, id, now) { const e = j && j[id]; return e && /^\d+\.\d+\.\d+$/.test(e.v) && newer(e.v, now) ? { v: e.v, what: String(e.what || "").slice(0, 300), sha: e.sha || {} } : null; }
function start({ CFG, NAME, IS_MAC, IS_WIN, HIDDEN, settings, save, on, send }) {
	const URL0 = process.env.MES_DESK_UPDATE || "https://mes.fm/apps/latest-desktop.json", DL = process.env.MES_DESK_DL || "https://mes.fm/download/"; let found = null, busy = false, last = 0;
	const news = card => ({ v: found.v, what: found.what, name: NAME, now: app.getVersion(), card });
	const part = () => IS_MAC ? (process.arch === "arm64" || app.runningUnderARM64Translation ? "mac" : "mac-intel") : IS_WIN ? "windows" : "";
	async function look(asked) {
		const S = settings(); if (!asked && S.noUpdate) return null; last = Date.now();
		try {
			const r = await net.fetch(URL0 + "?t=" + Math.floor(Date.now() / 600000), { cache: "no-store", credentials: "omit" }); if (!r.ok) throw new Error("mes.fm answered " + r.status);
			found = pick(await r.json(), CFG.id, app.getVersion());
		} catch (e) { if (asked) throw new Error("mes.fm could not be reached. Check your connection."); return null; }
		if (found) send("desk:update", news(!!asked || S.updLater !== found.v || Date.now() - (S.updLaterAt || 0) > 3 * DAY));
		return found;
	}
	on("update", async (r, what) => {
		const S = settings();
		if (what === "later") { if (found) { S.updLater = found.v; S.updLaterAt = Date.now(); save(); } return true; }
		if (what === "look") return !!(await look(true));
		if (what === "state") return found && !S.noUpdate ? news(false) : null;   // a window that opened later
		if (what !== "get" || !found || busy || !part()) return false; busy = true;
		try {
			const res = await net.fetch(DL + CFG.id + "-" + part(), { credentials: "omit" }); if (!res.ok || !res.body) throw new Error("The download did not start (" + res.status + ").");
			const total = +res.headers.get("content-length") || 0, f = path.join(app.getPath(HIDDEN ? "userData" : "downloads"), NAME.replace(/[^\w -]/g, "") + " " + found.v + (IS_MAC ? ".dmg" : " Setup.exe")), h = crypto.createHash("sha256"), out = fs.createWriteStream(f + ".part"); let got = 0, last = -1;
			for await (const c of res.body) { const b = Buffer.from(c); h.update(b); got += b.length; if (!out.write(b)) await new Promise(k => out.once("drain", k)); const p = total ? Math.floor(got / total * 100) : 0; if (p !== last) { last = p; send("desk:update", { progress: p }); } }
			await new Promise((k, no) => out.end(e => e ? no(e) : k()));
			/* a file that is not exactly the one that was published is never opened */
			if (h.digest("hex") !== found.sha[part()]) { fs.unlinkSync(f + ".part"); throw new Error("The download was not complete. Try again, or get it from mes.fm/desktop-apps."); }
			fs.renameSync(f + ".part", f); if (!HIDDEN) { const bad = await shell.openPath(f); if (bad) throw new Error(bad); } return { file: f, mac: IS_MAC };
		} finally { busy = false; }
	});
	setTimeout(() => look(), HIDDEN ? 1500 : 3000); setInterval(() => look(), HOUR).unref();
	app.on("browser-window-focus", () => { if (last && Date.now() - last > HOUR) look(); });   // a computer that slept
	return { look, off: v => { const S = settings(); if (v == null) return !!S.noUpdate; S.noUpdate = !!v; save(); } };
}
module.exports = { start, newer, pick };
