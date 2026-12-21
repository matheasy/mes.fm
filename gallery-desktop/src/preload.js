/* what the pages (www/, made by gallery-app/build-www.py --desktop) can ask the desktop app for */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
const ask = ch => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld("MESDesktop", {
	info: ask("g:info"), library: ask("g:library"), pickFolder: ask("g:pickFolder"), removeFolder: ask("g:removeFolder"), takeOpened: ask("g:takeOpened"),
	thumb: ask("g:thumb"), trash: ask("g:trash"), reveal: ask("g:reveal"), allow: ask("g:allow"), makeDefault: ask("g:makeDefault"), openExternal: ask("g:openExternal"),
	onOpened: cb => ipcRenderer.on("opened", () => cb()), onCommand: cb => ipcRenderer.on("cmd", (e, c) => cb(c))
});
