/* the app for app-test.js: its own data and pictures folders, no global shortcuts, and the system's windows answer by themselves */
"use strict";
const { app, dialog, globalShortcut, BrowserWindow } = require("electron"), fs = require("fs"), path = require("path"), dir = process.env.MES_TEST_DIR;
for (const d of ["data", "pictures", "asked", "picked"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
app.setPath("userData", path.join(dir, "data")); app.setPath("pictures", path.join(dir, "pictures"));
const log = t => fs.appendFileSync(path.join(dir, "asked.log"), t + "\n"), opt = a => a[a.length - 1];
dialog.showSaveDialog = async (...a) => { log("save " + opt(a).defaultPath); return { canceled: false, filePath: path.join(dir, "asked", path.basename(opt(a).defaultPath)) }; };
dialog.showOpenDialog = async (...a) => { log("open " + opt(a).defaultPath); return { canceled: false, filePaths: [path.join(dir, "picked")] }; };
globalShortcut.register = () => true; BrowserWindow.prototype.show = function () {}; BrowserWindow.prototype.focus = function () {};
const M = require("../src/main.js");
/* edit-test.js: no real picture of the screen, only whether our own window was there when it would have been taken. SIGUSR2 = the shortcut for the whole screen */
if (process.env.MES_TEST_GRAB) {
	const E = require("electron"); let up = true; const own = () => BrowserWindow.getAllWindows().find(w => /index\.html/.test(w.webContents.getURL()));
	BrowserWindow.prototype.isVisible = function () { return up; }; BrowserWindow.prototype.isFocused = function () { return true; }; BrowserWindow.prototype.hide = function () { if (this === own()) up = false; }; BrowserWindow.prototype.show = function () { if (this === own()) up = true; };
	E.systemPreferences.getMediaAccessStatus = () => "granted";
	E.desktopCapturer.getSources = async () => { fs.appendFileSync(path.join(dir, "grab.log"), (up ? "there" : "hidden") + "\n"); return E.screen.getAllDisplays().map(d => ({ display_id: String(d.id), name: "Screen", thumbnail: E.nativeImage.createFromPath(path.join(__dirname, "..", "build", "icon.png")) })); };
	process.on("SIGUSR2", () => M.capture("screen", 0));
}
