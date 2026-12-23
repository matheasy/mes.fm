/* the app for app-test.js: its own data and pictures folders, no global shortcuts, and the system's windows answer by themselves */
"use strict";
const { app, dialog, globalShortcut, BrowserWindow } = require("electron"), fs = require("fs"), path = require("path"), dir = process.env.MES_TEST_DIR;
for (const d of ["data", "pictures", "asked", "picked"]) fs.mkdirSync(path.join(dir, d), { recursive: true });
app.setPath("userData", path.join(dir, "data")); app.setPath("pictures", path.join(dir, "pictures"));
const log = t => fs.appendFileSync(path.join(dir, "asked.log"), t + "\n"), opt = a => a[a.length - 1];
dialog.showSaveDialog = async (...a) => { log("save " + opt(a).defaultPath); return { canceled: false, filePath: path.join(dir, "asked", path.basename(opt(a).defaultPath)) }; };
dialog.showOpenDialog = async (...a) => { log("open " + opt(a).defaultPath); return { canceled: false, filePaths: [path.join(dir, "picked")] }; };
globalShortcut.register = () => true; BrowserWindow.prototype.show = function () {}; BrowserWindow.prototype.focus = function () {};
require("../src/main.js");
