"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("PK", { onList: cb => ipcRenderer.on("pk:list", (e, l) => cb(l)), pick: i => ipcRenderer.send("pk:pick", i) });
