"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("PIN", {
	onImage: cb => ipcRenderer.on("pin:image", (e, d) => cb(d)),
	move: (dx, dy) => ipcRenderer.send("pin:move", dx, dy), zoom: k => ipcRenderer.send("pin:zoom", k), opacity: v => ipcRenderer.send("pin:opacity", v),
	close: () => ipcRenderer.send("pin:close"), copy: png => ipcRenderer.send("pin:copy", png), edit: (png, name) => ipcRenderer.send("pin:edit", png, name)
});
