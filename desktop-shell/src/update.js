/* "A new version is ready". Also used by pdf-desktop, screenshot-desktop and gallery-desktop: their build-www.py copies this file, stores.json and update-ui.js.
   Copies from the Mac App Store and the Microsoft Store: the store is asked for its newest version (Apple's lookup, Microsoft's catalogue; once at the start, then every 6 hours), and the button only OPENS THE STORE PAGE:
   both stores forbid a program that updates itself. An app without a number in stores.json, or not in that store yet, says nothing.
   Copies from mes.fm: at every start, and once an hour while it is open, the program reads https://mes.fm/apps/latest-desktop.json
   (nothing about the person or the files is sent), and the window shows an "Update to 1.2.3" button in its top bar until the new version is installed, and a small card. Update downloads the installer and checks its fingerprint, then:
   Mac: the new program is taken out of the disk image, its signature is checked (ours, the same program, that version), the windows close (unsaved work is asked about as always), the program is
        replaced and opens again with the same files. Where it cannot replace itself (run from the disk image, no right to the folder) the disk image opens in Finder as before.
   Windows: the program closes and the installer opens.
   Later puts the card away for 3 days; the button stays.
   Help > Look for New Versions by Itself switches it off. Raise a number in that file only after the download is live (desktop-shell/latest.py). */
"use strict";
const { app, net, shell } = require("electron"), fs = require("fs"), path = require("path"), crypto = require("crypto"), { execFile, spawn } = require("child_process");
const TEAM = "BS5YQPDA5X", run = (c, a) => new Promise((k, no) => execFile(c, a, { timeout: 180000 }, (e, out) => e ? no(e) : k(String(out))));
const HOUR = 3600000, DAY = 24 * HOUR, IDS = require("./stores.json");
/* which store this copy came from ("" = mes.fm). Tests: MES_DESK_STORE, only in a hidden window */
const storeOf = hidden => process.mas ? "mas" : process.windowsStore ? "ms" : hidden && /^(mas|ms)$/.test(process.env.MES_DESK_STORE || "") ? process.env.MES_DESK_STORE : "";
const STORES = {
	mas: { name: "App Store", ask: i => "https://itunes.apple.com/lookup?entity=desktopSoftware&id=" + i.asc, page: i => "macappstore://apps.apple.com/app/id" + i.asc, has: i => i.asc,
		read: j => { const r = j && j.results && j.results[0]; return r && /^\d+(\.\d+)*$/.test(r.version) ? { v: r.version, what: r.releaseNotes } : null; } },
	ms: { name: "Microsoft Store", ask: i => "https://displaycatalog.mp.microsoft.com/v7.0/products/" + i.ms + "?market=US&languages=en-us", page: i => "ms-windows-store://pdp/?ProductId=" + i.ms, has: i => i.ms,
		read: j => { const l = [...JSON.stringify(j && j.Product || {}).matchAll(/"PackageFullName":"[^"_]+_(\d+\.\d+\.\d+)\.\d+_/g)].map(m => m[1]).sort((a, b) => newer(a, b) ? -1 : 1); return l[0] ? { v: l[0], what: "" } : null; } }
};
function newer(a, b) { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; }
/* only a full, sensible entry counts */
function pick(j, id, now) { const e = j && j[id]; return e && /^\d+\.\d+\.\d+$/.test(e.v) && newer(e.v, now) ? { v: e.v, what: String(e.what || "").slice(0, 300), sha: e.sha || {} } : null; }
/* the .app this program runs from, when it may replace itself there */
function ownBundle() {
	const p = path.resolve(app.getPath("exe"), "../../.."); if (!app.isPackaged || !p.endsWith(".app") || p.includes("/AppTranslocation/") || p.startsWith("/Volumes/")) return "";
	try { fs.accessSync(path.dirname(p), fs.constants.W_OK); fs.accessSync(p, fs.constants.W_OK); return fs.statSync(p).dev === fs.statSync(app.getPath("userData")).dev ? p : ""; } catch (e) { return ""; }
}
/* disk image -> a checked copy of the new program in dir */
async function unpack(dmg, dir, id, v) {
	const mnt = path.join(dir, "disk"), neu = path.join(dir, "new.app"); fs.mkdirSync(mnt, { recursive: true });
	await run("/usr/bin/hdiutil", ["attach", dmg, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mnt]);
	try { const a = fs.readdirSync(mnt).filter(x => x.endsWith(".app")); if (a.length !== 1) throw new Error("no program in the disk image"); await run("/usr/bin/ditto", [path.join(mnt, a[0]), neu]); }
	finally { await run("/usr/bin/hdiutil", ["detach", mnt, "-force"]).catch(() => { }); }
	await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", '-R=identifier "' + id + '" and anchor apple generic and certificate leaf[subject.OU] = "' + TEAM + '"', neu]).catch(() => { throw Object.assign(new Error("The new version is not signed by Math Easy Solutions, so it was not installed. Get it from mes.fm/desktop-apps."), { stop: true }); });
	const got = (await run("/usr/bin/plutil", ["-extract", "CFBundleShortVersionString", "raw", path.join(neu, "Contents/Info.plist")])).trim(); if (got !== v) throw new Error("the disk image holds version " + got);
	return neu;
}
function start({ paths, CFG, NAME, IS_MAC, IS_WIN, HIDDEN, settings, save, on, send, open }) {
	const where = storeOf(HIDDEN), ST = STORES[where], ID = IDS[CFG.id] || {}, EVERY = ST ? 6 * HOUR : HOUR;
	const URL0 = process.env.MES_DESK_UPDATE || (ST ? ST.has(ID) ? ST.ask(ID) : "" : "https://mes.fm/apps/latest-desktop.json"), DL = process.env.MES_DESK_DL || "https://mes.fm/download/"; let found = null, busy = false, last = 0, next = null;
	const DIR = path.join(app.getPath("userData"), "update"); try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }   // the version before, after an update
	const due = () => { const S = settings(); return S.updLater !== found.v || Date.now() - (S.updLaterAt || 0) > 3 * DAY; };
	const news = card => ({ v: found.v, what: found.what, name: NAME, now: app.getVersion(), card, due: due(), store: ST ? ST.name : "" });
	const part = () => IS_MAC ? (process.arch === "arm64" || app.runningUnderARM64Translation ? "mac" : "mac-intel") : IS_WIN ? "windows" : "";
	async function look(asked) {
		const S = settings(); if (!asked && S.noUpdate || !URL0) return null; last = Date.now();
		try {
			const r = await net.fetch(URL0 + (URL0.includes("?") ? "&" : "?") + "t=" + Math.floor(Date.now() / 600000), { cache: "no-store", credentials: "omit" }); if (!r.ok && !(ST && r.status === 404)) throw new Error("the answer was " + r.status);
			if (ST) { const e = r.ok ? ST.read(await r.json()) : null; found = e && newer(e.v, app.getVersion()) ? { v: e.v, what: String(e.what || "").slice(0, 300), sha: {} } : null; }
			else found = pick(await r.json(), CFG.id, app.getVersion());
		} catch (e) { if (asked) throw new Error((ST ? "The " + ST.name : "mes.fm") + " could not be reached. Check your connection."); return null; }
		if (found) send("desk:update", news(!!asked || due()));
		return found;
	}
	on("update", async (r, what) => {
		const S = settings();
		if (what === "later") { if (found) { S.updLater = found.v; S.updLaterAt = Date.now(); save(); } return true; }
		if (what === "look") return !!(await look(true));
		if (what === "state") return found && !S.noUpdate ? news(false) : null;   // a window that opened later
		if (what === "get" && ST) { if (!found) return false; await (open || (u => shell.openExternal(u)))(ST.page(ID)); return { store: ST.name }; }
		if (what === "restart") { if (!next) return false; go(); return true; }
		if (what !== "get" || !found || busy || !part()) return false; busy = true;
		try {
			const res = await net.fetch(DL + CFG.id + "-" + part(), { credentials: "omit" }); if (!res.ok || !res.body) throw new Error("The download did not start (" + res.status + ").");
			const total = +res.headers.get("content-length") || 0, own = IS_MAC && ownBundle(), f = path.join(own ? DIR : app.getPath(HIDDEN ? "userData" : "downloads"), NAME.replace(/[^\w -]/g, "") + " " + found.v + (IS_MAC ? ".dmg" : " Setup.exe")), h = crypto.createHash("sha256"), out = (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.createWriteStream(f + ".part")); let got = 0, last = -1;
			for await (const c of res.body) { const b = Buffer.from(c); h.update(b); got += b.length; if (!out.write(b)) await new Promise(k => out.once("drain", k)); const p = total ? Math.floor(got / total * 100) : 0; if (p !== last) { last = p; send("desk:update", { progress: p }); } }
			await new Promise((k, no) => out.end(e => e ? no(e) : k()));
			/* a file that is not exactly the one that was published is never opened */
			if (h.digest("hex") !== found.sha[part()]) { fs.unlinkSync(f + ".part"); throw new Error("The download was not complete. Try again, or get it from mes.fm/desktop-apps."); }
			fs.renameSync(f + ".part", f); let file = f;
			if (own) {
				send("desk:update", { progress: 100, step: "Getting it ready…" });
				try { next = { own, neu: await unpack(f, DIR, CFG.appId, found.v) }; go(); return { restart: true }; }
				catch (e) { console.error("update", e); next = null; if (e.stop) throw e; file = path.join(app.getPath("downloads"), path.basename(f)); fs.copyFileSync(f, file); }
			} else if (IS_WIN && app.isPackaged) { next = { setup: f }; go(); return { restart: true }; }
			if (!HIDDEN) { const bad = await shell.openPath(file); if (bad) throw new Error(bad); } return { file, mac: IS_MAC };
		} finally { busy = false; }
	});
	/* closes the program the normal way: every window asks about unsaved work, and Cancel keeps it open (held). The update then goes in when the program is closed */
	function go() { next.again = true; next.files = (paths && paths()) || []; setTimeout(() => app.quit(), 400); }
	app.on("will-quit", () => {
		if (!next) return; const n = next; next = null;
		if (n.setup) { try { spawn(n.setup, [], { detached: true, stdio: "ignore" }).unref(); } catch (e) { console.error("update", e); } return; }
		const old = path.join(DIR, "old.app");
		try { fs.renameSync(n.own, old); try { fs.renameSync(n.neu, n.own); } catch (e) { fs.renameSync(old, n.own); throw e; } } catch (e) { console.error("update", e); }
		if (!n.again) return; const env = HIDDEN ? Object.keys(process.env).filter(k => /^MES_(DESK|PDF|SHOT|GALLERY)_/.test(k)).flatMap(k => ["--env", k + "=" + process.env[k]]) : [];
		spawn("/bin/sh", ["-c", 'p=$1; shift; i=0; while kill -0 "$p" 2>/dev/null && [ $i -lt 150 ]; do sleep 0.1; i=$((i+1)); done; exec /usr/bin/open "$@"', "sh", String(process.pid), ...env, "-a", n.own, ...n.files, ...(HIDDEN && process.env.MES_DESK_ARGS ? ["--args", process.env.MES_DESK_ARGS] : [])], { detached: true, stdio: "ignore" }).unref();
	});
	setTimeout(() => look(), HIDDEN ? 1500 : 3000); setInterval(() => look(), EVERY).unref();
	app.on("browser-window-focus", () => { if (last && Date.now() - last > EVERY) look(); });   // a computer that slept
	return { look, news: () => found && !settings().noUpdate ? news(false) : null, store: ST ? ST.name : "", held: () => { if (next && next.again) { next.again = false; send("desk:update", { held: true }); } }, off: v => { const S = settings(); if (v == null) return !!S.noUpdate; S.noUpdate = !!v; save(); } };
}
module.exports = { start, newer, pick, STORES, IDS };
