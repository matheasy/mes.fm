"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("SET", {
	get: () => ipcRenderer.invoke("set:get"), put: p => ipcRenderer.invoke("set:put", p), pause: on => ipcRenderer.invoke("set:pause", on),
	accel: ev => ipcRenderer.invoke("set:accel", ev), label: a => ipcRenderer.invoke("set:label", a), chooseDir: () => ipcRenderer.invoke("set:chooseDir")
});
