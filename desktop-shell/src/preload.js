/* what a page (www/js/desk.js) can ask the desktop shell for */
"use strict";
const { contextBridge, ipcRenderer, webUtils } = require("electron");
/* errors cross the bridge as plain values: desk.js turns {error, name} into a DOMException, so the page sees the names a browser would give */
const call = (ch, ...a) => ipcRenderer.invoke("desk:" + ch, ...a);
const api = { mem: Math.round(process.getSystemMemoryInfo().total / 1048576),   /* GB of memory: decides which AI models are offered (apps/ai) */
	mac: process.platform === "darwin", win: process.platform === "win32",
	/* the path of a file the person dropped or picked (only real files have one) */
	pathOf: f => { try { return webUtils.getPathForFile(f) || ""; } catch (e) { return ""; } },
	prompt: (t, v) => ipcRenderer.sendSync("desk:prompt", t, v),
	state: s => ipcRenderer.send("desk:state", s),
	onOpen: cb => { ipcRenderer.on("desk:open", (e, list) => cb(list)); }, onCommand: cb => { ipcRenderer.on("desk:cmd", (e, c) => cb(c)); }, onAct: cb => { ipcRenderer.on("desk:act", (e, what, arg) => cb(what, arg)); }, onDisk: cb => { ipcRenderer.on("desk:disk", (e, v) => cb(v)); }, onFiles: cb => { ipcRenderer.on("desk:files", (e, v) => cb(v)); }, onUpdate: cb => { ipcRenderer.on("desk:update", (e, v) => cb(v)); }, onLook: cb => { ipcRenderer.on("desk:look", (e, v) => cb(v)); },
	onAsk: cb => { ipcRenderer.on("desk:ask", (e, id, what) => cb(what, v => ipcRenderer.send("desk:answer", id, v))); }
};
["ready", "grant", "stat", "read", "write", "opened", "same", "which", "close", "image", "pdf", "saveAs", "open", "openPath", "pickOpen", "pickDir", "child", "list", "remove", "ask", "help", "window", "look", "full", "penHere", "photo", "append", "video", "recKeys", "recState", "shareMode", "file", "info", "fill", "keep", "find", "wopen", "wwrite", "wclose", "wabort", "reveal", "report", "progress", "live", "ring", "notify", "tray", "trayTest", "grantDir", "disk", "files", "beside", "newPage", "update", "recent", "forgetRecent", "api", "rec", "vault"].forEach(n => { api[n] = (...a) => call(n, ...a); });
contextBridge.exposeInMainWorld("MESDeskBridge", api);
