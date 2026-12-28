/* "A new version is ready" for the MES programs with a shell of their own (pdf-desktop, screenshot-desktop, gallery-desktop). Copied into their src/ by desktop-shell/sync-update.py, with update.js, stores.json and
   update-preload.js: change it here, never there.
   const upd = require("./update-host")({ id, appId, name, hidden, win: () => the main window, paths: () => files to open again, menu: () => make the menu anew })     after app is ready, before the first window
   upd.menu() = lines for the Help menu, upd.held() = the person said Cancel to closing. null in a copy started from the source, unless a test asks (MES_DESK_UPDATE). */
"use strict";
const { app, ipcMain, session, dialog, shell } = require("electron"), fs = require("fs"), path = require("path");
module.exports = function (o) {
	if (!app.isPackaged && !process.env.MES_DESK_UPDATE) return null;
	const F = path.join(app.getPath("userData"), "update.json"); let S = {}; try { S = JSON.parse(fs.readFileSync(F, "utf8")) || {}; } catch (e) { }
	const save = () => { try { fs.mkdirSync(path.dirname(F), { recursive: true }); fs.writeFileSync(F, JSON.stringify(S)); } catch (e) { } };
	const main = () => { const w = o.win(); return w && !w.isDestroyed() ? w : null; };
	session.defaultSession.registerPreloadScript({ type: "frame", filePath: path.join(__dirname, "update-preload.js") });
	/* only the main window is told anything: the small windows (tools, pins, settings, the area to drag over) stay as they are */
	const on = (ch, fn) => ipcMain.handle("mes:" + ch, async (e, ...a) => { const w = main(); if (!w || e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame) return { value: null }; try { return { value: await fn(w, ...a) }; } catch (er) { return { error: er.message || String(er) }; } });
	const upd = require("./update").start({ paths: o.paths || (() => []), CFG: { id: o.id, appId: o.appId }, NAME: o.name, IS_MAC: process.platform === "darwin", IS_WIN: process.platform === "win32", HIDDEN: !!o.hidden, settings: () => S, save, on,
		open: u => { if (o.hidden) fs.appendFileSync(path.join(app.getPath("userData"), "outside.log"), u + "\n"); else return shell.openExternal(u); }, send: (c, v) => { const w = main(); if (w) w.webContents.send("mes:update", v); if (v.v && o.menu) o.menu(); } });
	const say = b => { const w = main(), x = Object.assign({ type: "info", buttons: ["OK"], noLink: true }, b); return w ? dialog.showMessageBox(w, x) : dialog.showMessageBox(x); };
	return { held: upd.held, look: upd.look, menu: () => module.exports.lines(upd, o.name, say, o.menu) };
};
/* the lines in the Help menu, the same in every program */
module.exports.lines = function (upd, name, say, again) {
	const n = upd.news();
	return [{ label: n ? "Update to " + n.v + "…" : "Look for a New Version", click: () => upd.look(true).then(f => { if (!f) say({ message: "You have the newest version.", detail: name + " " + app.getVersion() }); }, e => say({ type: "warning", message: "Could not look for a new version", detail: e.message })) },
		{ label: "Look for New Versions by Itself", type: "checkbox", checked: !upd.off(), click: i => { upd.off(!i.checked); if (again) again(); } }];
};
