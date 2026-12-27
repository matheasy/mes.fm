/* Another MES program on this computer: where it is, and opening a file in it. */
"use strict";
const { app } = require("electron"), path = require("path"), fs = require("fs"), { execFile } = require("child_process");
const IS_MAC = process.platform === "darwin", IS_WIN = process.platform === "win32";
/* where "MES Video Editor" / "MES Photo Editor" is, or "" (Windows: only the version from the website can be found, not the Store's) */
exports.find = name => {
	if (IS_MAC) return Promise.resolve([path.join("/Applications", name + ".app"), path.join(app.getPath("home"), "Applications", name + ".app")].find(p => fs.existsSync(p)) || "");
	if (!IS_WIN) return Promise.resolve(""); return new Promise(res => execFile("reg", ["query", "HKCU\\Software\\Classes\\Applications\\" + name + ".exe\\shell\\open\\command", "/ve"], { windowsHide: true }, (e, out) => { const m = /"([^"]+\.exe)"/i.exec(String(out || "")); res(m && fs.existsSync(m[1]) ? m[1] : ""); }));
};
/* -> true when it started */
exports.open = (where, id, file) => new Promise(res => IS_MAC ? execFile("/usr/bin/open", ["-b", id, file], er => res(!er)) : execFile(where, [file], { detached: true }).once("spawn", () => res(true)).once("error", () => res(false)));
