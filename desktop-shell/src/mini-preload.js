/* the small window on top (mini.html): gets the times, sends the buttons */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("Mini", { onState: cb => { ipcRenderer.on("mini:state", (e, s) => cb(s)); }, act: a => ipcRenderer.send("mini:act", a) });
