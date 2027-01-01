/* what the MES PDF page (www/desktop.js) can ask the desktop app for */
"use strict";
const { contextBridge, ipcRenderer, webUtils } = require("electron");
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a).then(r => { if (r && r.error) throw new Error(r.error); return r ? r.value : undefined; });
contextBridge.exposeInMainWorld("MESPdfDesk", {
	mac: process.platform === "darwin",
	second: process.argv.includes("--mes-same"),   /* a second window on a PDF of the main window (www/js/pdf.js, same.js) */
	openSame: (share, name) => call("pdf:openSame", share, name),
	toMain: async file => { let p = ""; try { p = webUtils.getPathForFile(file); } catch (e) {} return !!p && await call("pdf:toMain", p); },
	ready: () => call("pdf:ready"),
	/* the path of a file the person dropped or picked (only real files have one); the app then lets the page read and save that file */
	pathFor: async file => { let p = ""; try { p = webUtils.getPathForFile(file); } catch (e) {} return p && (await call("pdf:grant", p)) ? p : ""; },
	read: p => call("pdf:read", p),
	same: (a, b) => call("pdf:same", a, b),
	changed: p => call("pdf:changed", p),
	write: (p, bytes) => call("pdf:write", p, bytes),
	saveAs: (name, near) => call("pdf:saveAs", name, near),
	saveCopy: (name, near, bytes) => call("pdf:saveCopy", name, near, bytes),
	print: (bytes, name) => call("pdf:print", bytes, name),
	web: p => call("pdf:web", p),
	open: () => call("pdf:open"),
	help: () => call("pdf:help"),
	/* is this the program that opens PDFs? true / false, null = can't be known here */
	isDefault: () => call("pdf:isDefault"),
	recent: () => call("pdf:recent"),
	openRecent: p => call("pdf:openRecent", p),
	forgetRecent: p => call("pdf:forgetRecent", p),
	keepRecent: v => call("pdf:keepRecent", v),
	onRecent: cb => ipcRenderer.on("recent", () => cb()),
	state: s => ipcRenderer.send("pdf:state", s),
	savedAll: ok => ipcRenderer.send("pdf:savedAll", !!ok),
	onOpen: cb => ipcRenderer.on("open", (e, list) => cb(list)),
	onCommand: cb => ipcRenderer.on("cmd", (e, c) => cb(c))
});
