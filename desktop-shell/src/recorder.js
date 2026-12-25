/* What a screen recorder needs from the computer ("recorder": true in app.json, MES Screen Recorder): shortcuts that work in every program, the
 * Mac's permission for the screen, a folder for the recordings, the screen kept awake, recordings rescued after a crash, and the way to MES Video Editor.
 * The page calls it with call("rec", what, ...). */
"use strict";
const { app, globalShortcut, powerSaveBlocker, shell, systemPreferences } = require("electron");
const path = require("path"), fs = require("fs"), { execFile } = require("child_process"), fsp = fs.promises;
const OURS = /^(Screen|Camera|Voice) recording \d{4}-\d\d-\d\d at .+\.(mp4|m4a|webm|ogg)$/;

module.exports = function (X) {   /* X = { CFG, HIDDEN, IS_MAC, IS_WIN, on, remember, known, outs, showMain } from main.js */
	const { HIDDEN, IS_MAC, IS_WIN } = X; let blocker = null, keys = {}, page = null, hid = false, log = [];
	const send = act => { if (page && !page.win.isDestroyed()) page.win.webContents.send("desk:act", "rec", act); };
	const screenOk = () => IS_MAC ? systemPreferences.getMediaAccessStatus("screen") : "granted";
	/* the folder used until the person picks another one. The App Store version may only write where the person said so: there it asks at the first recording */
	function home() {
		if (process.mas && !(HIDDEN && process.env.MES_DESK_DIR) /* the test */) return null; const d = path.join(process.env.MES_DESK_DIR || app.getPath("videos"), "MES Screen Recorder");
		try { fs.mkdirSync(d, { recursive: true }); } catch (e) { return null; } X.remember(d, "dir"); return { path: d, name: path.basename(d) };
	}
	/* a recording is written as ".name.mp4.part" beside its empty final file. After a crash that part is the recording; beside a file that is complete it is only an unfinished tidy-up */
	async function rescue(dir) {
		const d = X.known(dir, true).file, back = [], busy = new Set([...X.outs.values()].map(o => o.part)); let l = []; try { l = await fsp.readdir(d); } catch (e) { return back; }
		for (const f of l) {
			const m = /^\.(.+)\.part$/.exec(f), part = path.join(d, f); if (!m || !OURS.test(m[1]) || busy.has(part)) continue;
			const to = path.join(d, m[1]); let size = 0, got = 0; try { size = (await fsp.stat(to)).size; } catch (e) {} try { got = (await fsp.stat(part)).size; } catch (e) { continue; }
			if (size || !got) await fsp.rm(part, { force: true }).catch(() => {}); else await fsp.rename(part, to).then(() => back.push(m[1]), () => {});
		}
		return back;
	}
	/* where MES Video Editor is, or "" */
	function editor() {
		if (IS_MAC) return Promise.resolve([path.join("/Applications", "MES Video Editor.app"), path.join(app.getPath("home"), "Applications", "MES Video Editor.app")].find(p => fs.existsSync(p)) || "");
		if (!IS_WIN) return Promise.resolve(""); return new Promise(res => execFile("reg", ["query", "HKCU\\Software\\Classes\\Applications\\MES Video Editor.exe\\shell\\open\\command", "/ve"], { windowsHide: true }, (e, out) => { const m = /"([^"]+\.exe)"/i.exec(String(out || "")); res(m && fs.existsSync(m[1]) ? m[1] : ""); }));
	}
	const DO = {
		info: async () => ({ mac: IS_MAC, store: !!(process.mas || process.windowsStore), screen: screenOk(), folder: home(), editor: !!(await editor()) }),
		screen: () => screenOk(),
		rescue,
		space: async dir => { const s = await fsp.statfs(X.known(dir, true).file); return s.bavail * s.bsize; },
		/* { rec: "CommandOrControl+Shift+7", ... } -> { rec: true, ... }: false = another program has that key */
		keys: map => {
			Object.values(keys).forEach(k => { try { globalShortcut.unregister(k); } catch (e) {} }); keys = {}; const got = {};
			for (const a of ["rec", "pause", "shot"]) { const k = String((map && map[a]) || ""); if (!k) continue; let ok = false; try { ok = HIDDEN ? !/Taken/.test(k) : globalShortcut.register(k, () => send(a)); } catch (e) {} got[a] = ok; if (ok) keys[a] = k; }
			return got;
		},
		/* the screen must not go dark while it is being recorded */
		awake: want => { if (want && blocker === null) blocker = powerSaveBlocker.start("prevent-display-sleep"); else if (!want && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; } return blocker !== null; },
		/* the program's own window out of the picture and back again */
		hide: want => { if (want) { if (!page.win.isDestroyed()) { hid = true; if (page.win.isFullScreen()) page.win.setFullScreen(false); page.win.hide(); } } else if (hid) { hid = false; X.showMain(); } return hid; },
		edit: async file => {
			const f = X.known(file).file, e = await editor(); if (HIDDEN) { log.push(["edit", f, e]); return !!e; } if (!e) { shell.openExternal("https://mes.fm/desktop-apps#video"); return false; }
			return new Promise(res => IS_MAC ? execFile("/usr/bin/open", ["-b", "fm.mes.video", f], er => { if (er) shell.showItemInFolder(f); res(!er); }) : execFile(e, [f], { detached: true }).once("spawn", () => res(true)).once("error", () => { shell.showItemInFolder(f); res(false); }));
		},
		settings: which => { if (!IS_MAC) return; const u = "x-apple.systempreferences:com.apple.preference.security?Privacy_" + (which === "mic" ? "Microphone" : which === "cam" ? "Camera" : "ScreenCapture"); if (HIDDEN) log.push(["settings", u]); else shell.openExternal(u); },
		restart: () => { if (HIDDEN) { log.push(["restart"]); return; } app.relaunch(); app.quit(); },
		test: act => { if (!HIDDEN) return null; if (act) send(act); return { log, keys, hid, awake: blocker !== null, shown: page.win.isVisible() }; }
	};
	X.on("rec", (r, what, ...a) => { page = r; if (!Object.prototype.hasOwnProperty.call(DO, what)) throw new Error("not known"); return DO[what](...a); });
	app.on("will-quit", () => { try { globalShortcut.unregisterAll(); } catch (e) {} });
};
