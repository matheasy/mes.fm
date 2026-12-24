/* the two small windows of the shell: prompt.html (a question with a text box) and sources.html (what to record) */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ASK", { get: () => ipcRenderer.invoke("ask:get"), done: v => ipcRenderer.send("ask:done", v) });
