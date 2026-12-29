/* "vault" in app.json (MES Keys): what a program that shows secrets needs from the computer.
 * - the windows are left out of screen pictures, recordings and shared screens (as far as the system allows)
 * - Mac: "secure keyboard entry" while a window of ours is in front, so other programs can't read along
 * - the page is told to lock when the computer sleeps, its screen is locked or another person is switched to
 * - clip(text, secs): copies, and clears the clipboard after secs or at the end, if the text is still on it
 * - Touch ID on a Mac: a random key per vault, encrypted with a key of the Mac's keychain (safeStorage) in unlock.json and given to the page
 *   only after a finger. Electron has no way to ask Windows Hello, so on Windows there is only the password. */
"use strict";
const { app, clipboard, powerMonitor, safeStorage, systemPreferences } = require("electron"), fs = require("fs"), path = require("path");
module.exports = function ({ HIDDEN, IS_MAC, on, send, wins }) {
	const show = !app.isPackaged && process.env.MES_VAULT_SHOW;   /* pictures for the stores */
	app.on("browser-window-created", (e, w) => { if (!show) w.setContentProtection(true); });
	if (HIDDEN && IS_MAC) app.commandLine.appendSwitch("use-mock-keychain");
	if (IS_MAC && !HIDDEN) { app.on("browser-window-focus", () => app.setSecureKeyboardEntryEnabled(true)); app.on("browser-window-blur", () => app.setSecureKeyboardEntryEnabled(false)); }
	const lock = () => wins().forEach(r => { if (r.ready && !r.win.isDestroyed()) r.win.webContents.send("desk:cmd", "vault-lock"); });
	app.whenReady().then(() => ["suspend", "lock-screen", "user-did-resign-active"].forEach(x => powerMonitor.on(x, lock)));

	let text = "", t = null;
	const clear = () => { clearTimeout(t); if (text && clipboard.readText() === text) clipboard.clear(); text = ""; };
	app.on("will-quit", clear);

	const FILE = () => path.join(app.getPath("userData"), "unlock.json"), all = () => { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) { return {}; } };
	const keep = o => { fs.writeFileSync(FILE() + ".new", JSON.stringify(o), { mode: 0o600 }); fs.renameSync(FILE() + ".new", FILE()); };
	const can = () => IS_MAC && (HIDDEN || systemPreferences.canPromptTouchID()) && safeStorage.isEncryptionAvailable();
	const finger = why => HIDDEN ? (process.env.MES_VAULT_FINGER === "no" || fs.existsSync(path.join(app.getPath("userData"), "wrong-finger")) ? Promise.reject(new Error("no")) : Promise.resolve()) : systemPreferences.promptTouchID(why);
	on("vault", async (r, what, id, x) => {
		if (what === "clip") { if (!id) return clear(); clearTimeout(t); text = String(id); clipboard.writeText(text); if (x > 0) t = setTimeout(clear, x * 1000); return true; }
		if (what === "bio") return can();
		id = String(id || ""); if (!/^[\w+/=-]{1,80}$/.test(id)) throw new Error("not allowed"); const o = all();
		if (what === "has") return can() && !!o[id];
		if (what === "remove") { delete o[id]; keep(o); return true; }
		if (what === "save") { if (!can() || !(x instanceof Uint8Array) || x.length !== 32) throw new Error("This Mac can't store the key safely."); try { await finger("turn on Touch ID for this vault"); } catch (e) { return false; } o[id] = safeStorage.encryptString(Buffer.from(x).toString("base64")).toString("base64"); keep(o); return true; }
		if (what === "get") { if (!o[id] || !can()) return null; try { await finger("open your vault"); } catch (e) { return null; } return new Uint8Array(Buffer.from(safeStorage.decryptString(Buffer.from(o[id], "base64")), "base64")); }
		throw new Error("not allowed");
	});
};
