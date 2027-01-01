/* main window: what the mes.fm/screenshot page (www/) can ask the desktop app for. The page checks window.MESDesktop. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("MESDesktop", {
	capture: (kind, delay) => ipcRenderer.invoke("ed:capture", kind, delay || 0),
	saveImage: (file, bytes, opts) => ipcRenderer.invoke("ed:save", file, new Uint8Array(bytes), opts || {}),
	copyImage: bytes => ipcRenderer.invoke("ed:copy", new Uint8Array(bytes)),
	reveal: p => ipcRenderer.invoke("ed:reveal", p),
	pin: (bytes, name) => ipcRenderer.invoke("ed:pin", new Uint8Array(bytes), name),
	info: () => ipcRenderer.invoke("ed:info"),
	openFolder: () => ipcRenderer.invoke("ed:openFolder"),
	setSave: v => ipcRenderer.invoke("ed:setSave", v),   /* "ask" | "folder" | "pick" -> { ask, dir } */
	onSave: cb => ipcRenderer.on("savecfg", (e, r) => cb(r)),
	setHide: v => ipcRenderer.invoke("ed:setHide", !!v),   /* hide this window before the buttons take a picture */
	onHide: cb => ipcRenderer.on("hidecfg", (e, v) => cb(v)),
	settings: () => ipcRenderer.invoke("ed:settings"),
	onShot: cb => ipcRenderer.on("shot", (e, png, name, opts) => cb(png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength), name, opts || {})),
	onHotkeys: cb => ipcRenderer.on("hotkeys", (e, labels) => cb(labels || {})),
	onCommand: cb => ipcRenderer.on("cmd", (e, c) => cb(c))
});
