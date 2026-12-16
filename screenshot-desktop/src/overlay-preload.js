"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("OV", {
	onImage: cb => ipcRenderer.on("ov:image", (e, d) => cb(d)),
	done: r => ipcRenderer.send("ov:done", r),
	pointer: () => ipcRenderer.send("ov:pointer")
});
