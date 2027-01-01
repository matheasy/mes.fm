/* MES Screenshot for Mac and Windows (Electron).
 * The editor is the mes.fm/screenshot page (www/, made by build-www.py); this file adds what a page can't do:
 * global shortcuts, dragging over any part of the screen, a window picker, a tray / menu bar icon,
 * an automatic save folder, copying by itself, and screenshots pinned on top of every window. */
"use strict";
const { app, BrowserWindow, Tray, Menu, globalShortcut, desktopCapturer, screen, clipboard, ClipboardItem, nativeImage, ipcMain, dialog, shell, systemPreferences, Notification } = require("electron");
const path = require("path");
const fs = require("fs");
const C = require("./core");

const IS_MAC = process.platform === "darwin";
const IS_MAS = !!process.mas;   /* Mac App Store build: sandboxed, so folders outside ~/Pictures need a security-scoped bookmark */
const WWW = path.join(__dirname, "..", "www", "index.html");
let win = null, tray = null, settingsWin = null, pickWin = null, quitting = false;
let overlays = [], capturing = false;
const pins = new Set();

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on("second-instance", () => showMain());

/* ---------- settings ---------- */
const SET_FILE = () => path.join(app.getPath("userData"), "settings.json");
let S = null;
function loadSettings() { let saved = null; try { saved = JSON.parse(fs.readFileSync(SET_FILE(), "utf8")); } catch (e) {} S = C.merge(saved, app.getPath("pictures")); }
function saveSettings() { try { fs.mkdirSync(path.dirname(SET_FILE()), { recursive: true }); fs.writeFileSync(SET_FILE(), JSON.stringify(S, null, 1)); } catch (e) {} }

/* ---------- windows ---------- */
function createMain() {
	win = new BrowserWindow({
		width: 1280, height: 860, minWidth: 720, minHeight: 520, show: false, title: "MES Screenshot",
		backgroundColor: "#f3f6fb", titleBarStyle: IS_MAC ? "hiddenInset" : "default", autoHideMenuBar: !IS_MAC,
		icon: path.join(__dirname, "..", "build", "icon.png"),
		webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: false, spellcheck: false }
	});
	win.loadFile(WWW);
	win.once("ready-to-show", () => { if (!process.argv.includes("--hidden")) win.show(); });
	win.on("close", e => { if (!quitting) { e.preventDefault(); win.hide(); if (!IS_MAC) note("MES Screenshot is still running", "Use " + C.accelLabel(S.hotkeys.area) + " to take a screenshot. Quit from the tray icon."); } });
	/* links open in the normal browser, never inside the app */
	win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
	win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
function showMain() { if (!win) createMain(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function sendMain(ch, ...a) { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); }

/* ---------- capture ---------- */
function screenAccessProblem() {
	if (!IS_MAC) return false;
	try { const st = systemPreferences.getMediaAccessStatus("screen"); return st === "denied" || st === "restricted"; } catch (e) { return false; }
}
function askScreenAccess() {
	dialog.showMessageBox({ type: "info", buttons: ["Open System Settings", "Not now"], defaultId: 0, message: "Allow MES Screenshot to see your screen",
		detail: "macOS needs your OK once: System Settings › Privacy & Security › Screen & System Audio Recording, then turn on MES Screenshot and open the app again." })
		.then(r => { if (r.response === 0) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"); });
}
/* one full-resolution picture of every display: [{display, image}] */
async function grabDisplays() {
	const ds = screen.getAllDisplays();
	let maxW = 0, maxH = 0; ds.forEach(d => { maxW = Math.max(maxW, Math.round(d.size.width * d.scaleFactor)); maxH = Math.max(maxH, Math.round(d.size.height * d.scaleFactor)); });
	const srcs = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: maxW, height: maxH } });
	return ds.map((d, i) => {
		const s = srcs.find(x => String(x.display_id) === String(d.id)) || srcs[i] || srcs[0];
		return { display: d, image: s ? s.thumbnail : nativeImage.createEmpty() };
	}).filter(x => !x.image.isEmpty());
}
function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
/* fromPage = one of the buttons in our own window: then that window steps aside first (unless the person wants it in the picture). A shortcut, the menu bar
   and the picker take what is on the screen, this program included: that is how a picture of MES Screenshot itself is made.
   The dark layer to drag over is never in a picture: it is opened after the picture is taken. */
async function capture(kind, delay, fromPage) {
	if (capturing) return; if (screenAccessProblem()) { askScreenAccess(); return; }
	capturing = true;
	try {
		const wasVisible = win && win.isVisible() && win.isFocused();
		if (wasVisible && fromPage && S.hideSelf && kind !== "window") { win.hide(); await wait(250); }
		if (delay > 0) await countdown(delay);
		if (kind === "window") { await pickWindow(wasVisible); return; }
		const shots = await grabDisplays();
		if (!shots.length) { if (IS_MAC) askScreenAccess(); else note("No picture", "The screen could not be captured."); if (wasVisible) showMain(); return; }
		if (kind === "screen") {
			const p = screen.getCursorScreenPoint(), d = C.displayAt(shots.map(s => s.display), p.x, p.y), s = shots.find(x => x.display === d) || shots[0];
			deliver(s.image, null, null);
		} else if (kind === "repeat" && S.lastArea) {
			const a = S.lastArea, s = shots.find(x => String(x.display.id) === String(a.display)) || shots[0], b = s.display.bounds, sz = s.image.getSize();
			deliver(s.image.crop(C.toPixels(a, { w: b.width, h: b.height }, sz.width, sz.height)), null, null);
		} else openOverlays(shots, wasVisible);
	} catch (e) { note("Could not take the screenshot", String(e && e.message || e)); }
	finally { if (kind === "window" || kind === "screen" || kind === "repeat") capturing = false; }
}
function countdown(sec) {
	return new Promise(res => {
		const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), w = new BrowserWindow({ width: 150, height: 150, x: Math.round(d.workArea.x + d.workArea.width / 2 - 75), y: Math.round(d.workArea.y + d.workArea.height / 2 - 75),
			frame: false, transparent: true, resizable: false, focusable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, webPreferences: { contextIsolation: true } });
		w.setIgnoreMouseEvents(true); w.setAlwaysOnTop(true, "screen-saver");
		w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent('<body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font:700 72px -apple-system,Segoe UI,sans-serif;color:#fff"><div id="n" style="width:130px;height:130px;border-radius:50%;background:rgba(37,99,235,.85);display:flex;align-items:center;justify-content:center">' + sec + '</div><script>var n=' + sec + ';setInterval(function(){n--;if(n>0)document.getElementById("n").textContent=n},1000)<\/script>'));
		setTimeout(() => { w.destroy(); setTimeout(res, 120); }, sec * 1000);
	});
}
function openOverlays(shots, wasVisible) {
	closeOverlays();
	shots.forEach(s => {
		const b = s.display.bounds;
		const o = new BrowserWindow({ x: b.x, y: b.y, width: b.width, height: b.height, frame: false, transparent: false, resizable: false, movable: false, minimizable: false, maximizable: false,
			fullscreenable: false, skipTaskbar: true, hasShadow: false, enableLargerThanScreen: true, alwaysOnTop: true, show: false, backgroundColor: "#000000",
			webPreferences: { preload: path.join(__dirname, "overlay-preload.js"), contextIsolation: true } });
		o.setAlwaysOnTop(true, "screen-saver");
		if (IS_MAC) o.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
		o.__shot = s; o.__wasVisible = wasVisible;
		o.loadFile(path.join(__dirname, "overlay.html"));
		o.webContents.once("did-finish-load", () => {
			o.webContents.send("ov:image", { png: s.image.toPNG(), w: b.width, h: b.height, last: S.lastArea && String(S.lastArea.display) === String(s.display.id) ? S.lastArea : null });
		});
		ipcOnce(o);
		overlays.push(o);
	});
	/* show them all once the pictures are in, focus the one under the pointer */
	setTimeout(() => {
		const p = screen.getCursorScreenPoint(), d = C.displayAt(overlays.map(o => o.__shot.display), p.x, p.y);
		overlays.forEach(o => { if (!o.isDestroyed()) { o.setBounds(o.__shot.display.bounds); o.showInactive(); } });
		const f = overlays.find(o => o.__shot.display === d); if (f && !f.isDestroyed()) { f.show(); f.focus(); }
		if (IS_MAC) app.focus({ steal: true });
	}, 140);
}
function ipcOnce(o) { o.__id = o.webContents.id; }
/* hide before destroying: a destroyed full-screen window can paint one black frame on a Mac (the "screen flashes black" report) */
function closeOverlays() { overlays.forEach(o => { if (o.isDestroyed()) return; try { o.setOpacity(0); o.hide(); } catch (e) {} setTimeout(() => { if (!o.isDestroyed()) o.destroy(); }, 400); }); overlays = []; capturing = false; }
ipcMain.on("ov:done", (e, r) => { try { ovDone(e, r); } catch (er) { console.error("ov:done", er); note("Could not take the screenshot", String(er && er.message || er)); closeOverlays(); } });
function ovDone(e, r) {
	const o = overlays.find(x => !x.isDestroyed() && x.webContents.id === e.sender.id); if (!o) return;
	const s = o.__shot, b = s.display.bounds, sz = s.image.getSize(), wasVisible = o.__wasVisible;
	closeOverlays();
	if (!r || r.cancel) { if (wasVisible) showMain(); return; }
	S.lastArea = { display: String(s.display.id), x: r.x, y: r.y, w: r.w, h: r.h }; saveSettings();
	const img = s.image.crop(C.toPixels(r, { w: b.width, h: b.height }, sz.width, sz.height));
	deliver(img, null, r.action || "edit", r.tool);
}
ipcMain.on("ov:pointer", (e) => { /* the pointer moved to another display: focus that overlay so keys go there */
	const o = overlays.find(x => !x.isDestroyed() && x.webContents.id === e.sender.id); if (o && !o.isFocused()) o.focus();
});

/* window picker: thumbnails of the open windows */
async function pickWindow(wasVisible) {
	const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
	const big = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
	if (pickWin && !pickWin.isDestroyed()) { pickWin.destroy(); await wait(120); }   /* a picker still open is not one of the windows; our own main window is */
	let srcs = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: big, fetchWindowIcons: true });
	srcs = srcs.filter(s => !s.thumbnail.isEmpty() && s.name);
	if (!srcs.length) { if (IS_MAC) askScreenAccess(); else note("No windows found", "Try Whole screen or drag over an area."); if (wasVisible) showMain(); return; }
	pickWin = new BrowserWindow({ width: Math.min(1100, d.workArea.width - 80), height: Math.min(760, d.workArea.height - 80), title: "Pick a window", alwaysOnTop: true, show: false,
		webPreferences: { preload: path.join(__dirname, "picker-preload.js"), contextIsolation: true } });
	pickWin.__srcs = srcs; pickWin.__wasVisible = wasVisible;
	pickWin.setMenuBarVisibility(false);
	pickWin.loadFile(path.join(__dirname, "picker.html"));
	pickWin.webContents.once("did-finish-load", () => {
		pickWin.webContents.send("pk:list", srcs.map((s, i) => ({ i, name: s.name, thumb: s.thumbnail.resize({ width: 360 }).toDataURL(), icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.resize({ width: 32 }).toDataURL() : "" })));
		pickWin.show(); pickWin.focus();
	});
	pickWin.on("closed", () => { pickWin = null; });
}
ipcMain.on("pk:pick", (e, i) => {
	if (!pickWin || pickWin.isDestroyed()) return;
	const s = pickWin.__srcs[i], wasVisible = pickWin.__wasVisible; pickWin.destroy(); pickWin = null;
	if (!s) { if (wasVisible) showMain(); return; }
	deliver(s.thumbnail, C.safeName(s.name), null);
});

/* Electron 45+ has the W3C-style clipboard (write([ClipboardItem])); older ones have writeImage */
function copyPng(png) {
	png = Buffer.from(png);
	if (typeof clipboard.writeImage === "function") { clipboard.writeImage(nativeImage.createFromBuffer(png)); return Promise.resolve(); }
	return clipboard.write([new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) })]);
}
/* a new screenshot: clipboard / folder / editor / pin, as the settings say */
function deliver(img, name, action, tool) {
	if (!img || img.isEmpty()) return;
	name = name || C.fileStamp(new Date());
	action = action || (S.openEditor ? "edit" : "none");
	if (S.autoCopy || action === "copy") copyPng(img.toPNG()).catch(e => note("Could not copy", String(e.message || e)));
	if (action === "save" && S.askSave) saveAsk(name + "." + S.fmt, imageBytes(img, S.fmt), true).then(r => { if (r) note("Saved " + r.file, r.dir); });
	if (S.autoSave || (action === "save" && !S.askSave)) { const r = writeImage(name + "." + S.fmt, imageBytes(img, S.fmt)); if (r && action === "save") note("Saved " + r.file, r.dir); }
	const png = img.toPNG();
	if (action === "pin") openPin(png, name, img.getSize());
	if (action === "edit") { showMain(); sendMain("shot", png, name, { tool: tool || null }); }
	else { sendMain("shot", png, name, { quiet: true, background: true }); if (action === "copy" && !S.autoSave) note("Copied to the clipboard", "Paste it anywhere. It is also in MES Screenshot."); }
}
function imageBytes(img, fmt) { return fmt === "jpg" ? img.toJPEG(92) : img.toPNG(); }   /* webp is written by the page; auto-save of webp falls back to png */
function writeImage(file, bytes, dir) {
	dir = dir || S.saveDir; if (!dir) return null;
	let stop = null;
	if (IS_MAS && S.dirBookmark && dir === S.saveDir) { try { stop = app.startAccessingSecurityScopedResource(S.dirBookmark); } catch (e) {} }
	try {
		fs.mkdirSync(dir, { recursive: true });
		let f = C.safeName(file.replace(/\.[^.]+$/, "")) + (file.match(/\.[^.]+$/) || [".png"])[0];
		if (S.fmt === "webp" && /\.webp$/.test(f) && !bytes.__webp) f = f.replace(/\.webp$/, ".png");
		f = C.uniqueName(f, fs.readdirSync(dir));
		const full = path.join(dir, f); fs.writeFileSync(full, bytes); return { path: full, file: f, dir };
	} catch (e) { note("Could not save", String(e.message || e)); return null; }
	finally { if (typeof stop === "function") try { stop(); } catch (e) {} }
}

/* the save window; it opens in the folder used last. Without the editor open (Save in the area bar) it stands alone */
async function saveAsk(file, bytes, alone) {
	const base = C.safeName(file.replace(/\.[^.]+$/, "")), ext = (file.match(/\.[^.]+$/) || [".png"])[0], real = ext === ".webp" && !bytes.__webp ? ".png" : ext;
	const dir = [S.askDir, S.saveDir, app.getPath("pictures")].find(d => d && fs.existsSync(d)) || "", opt = { defaultPath: path.join(dir, base + real), filters: [{ name: "Picture", extensions: [real.slice(1)] }] };
	if (alone && IS_MAC) app.focus({ steal: true });
	const r = alone || !win || win.isDestroyed() ? await dialog.showSaveDialog(opt) : await dialog.showSaveDialog(win, opt); if (r.canceled || !r.filePath) return null;
	try { fs.writeFileSync(r.filePath, bytes); } catch (e) { note("Could not save", String(e.message || e)); return null; }
	S.askDir = path.dirname(r.filePath); saveSettings(); return { path: r.filePath, file: path.basename(r.filePath), dir: S.askDir };
}
const saveCfg = () => ({ ask: S.askSave, dir: S.saveDir });

/* ---------- pins: a screenshot that stays on top of every window ---------- */
function openPin(png, name, size) {
	const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), z = C.pinSize(size.width, size.height, d.scaleFactor, d.workArea.width, d.workArea.height);
	const p = new BrowserWindow({ width: z.w, height: z.h, x: Math.round(d.workArea.x + (d.workArea.width - z.w) / 2), y: Math.round(d.workArea.y + (d.workArea.height - z.h) / 3),
		frame: false, transparent: true, resizable: true, alwaysOnTop: true, skipTaskbar: true, hasShadow: true, minWidth: 60, minHeight: 40, title: "Pinned: " + name,
		webPreferences: { preload: path.join(__dirname, "pin-preload.js"), contextIsolation: true } });
	p.setAlwaysOnTop(true, "floating"); if (IS_MAC) p.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
	p.__ratio = z.w / z.h; p.setAspectRatio(p.__ratio);
	p.loadFile(path.join(__dirname, "pin.html"));
	p.webContents.once("did-finish-load", () => p.webContents.send("pin:image", { png, name }));
	pins.add(p); p.on("closed", () => pins.delete(p));
	updateTray();
}
function pinOf(e) { const w = BrowserWindow.fromWebContents(e.sender); return w && pins.has(w) ? w : null; }
ipcMain.on("pin:move", (e, dx, dy) => { const p = pinOf(e); if (!p) return; const [x, y] = p.getPosition(); p.setPosition(Math.round(x + dx), Math.round(y + dy)); });
ipcMain.on("pin:zoom", (e, k) => { const p = pinOf(e); if (!p) return; const b = p.getBounds(), w = Math.max(60, Math.round(b.width * k)), h = Math.max(40, Math.round(w / p.__ratio)); p.setBounds({ x: Math.round(b.x + (b.width - w) / 2), y: Math.round(b.y + (b.height - h) / 2), width: w, height: h }); });
ipcMain.on("pin:opacity", (e, v) => { const p = pinOf(e); if (p) p.setOpacity(Math.max(0.15, Math.min(1, v))); });
ipcMain.on("pin:close", e => { const p = pinOf(e); if (p) p.close(); });
ipcMain.on("pin:copy", (e, png) => { copyPng(png).catch(() => {}); });
ipcMain.on("pin:edit", (e, png, name) => { showMain(); sendMain("shot", Buffer.from(png), name, {}); });
ipcMain.on("pin:through", (e, on) => { const p = pinOf(e); if (p) p.setIgnoreMouseEvents(!!on, { forward: true }); });

/* ---------- from the editor page ---------- */
ipcMain.handle("ed:capture", (e, kind, delay) => { capture(kind, delay || 0, true); return true; });
ipcMain.handle("ed:setHide", (e, v) => { S.hideSelf = !!v; saveSettings(); if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.reload(); return S.hideSelf; });
ipcMain.handle("ed:save", async (e, file, bytes, opts) => {
	const buf = Buffer.from(bytes); if (/\.webp$/i.test(file)) buf.__webp = true;
	return (opts && opts.ask) || S.askSave ? saveAsk(file, buf) : writeImage(file, buf);
});
ipcMain.handle("ed:setSave", async (e, v) => {
	if (v === "pick") { const d = await chooseDir(win); if (d) { S.saveDir = d; S.askSave = false; } } else S.askSave = v !== "folder";
	saveSettings(); updateTray(); if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.reload(); return saveCfg();
});
ipcMain.handle("ed:copy", async (e, bytes) => { await copyPng(bytes); return true; });
ipcMain.handle("ed:reveal", (e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); return true; });
ipcMain.handle("ed:pin", (e, bytes, name) => { const img = nativeImage.createFromBuffer(Buffer.from(bytes)); openPin(img.toPNG(), name || "Screenshot", img.getSize()); return true; });
ipcMain.handle("ed:info", () => ({ mac: IS_MAC, version: app.getVersion(), hotkeys: S.hotkeys, labels: Object.fromEntries(Object.entries(S.hotkeys).map(([k, v]) => [k, C.accelLabel(v)])), saveDir: S.saveDir, askSave: S.askSave, hideSelf: S.hideSelf, autoSave: S.autoSave, autoCopy: S.autoCopy }));
ipcMain.handle("ed:openFolder", () => { if (S.saveDir) { fs.mkdirSync(S.saveDir, { recursive: true }); shell.openPath(S.saveDir); } return true; });
ipcMain.handle("ed:settings", () => { openSettings(); return true; });

/* ---------- settings window ---------- */
function openSettings() {
	if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
	settingsWin = new BrowserWindow({ width: 620, height: 720, title: "MES Screenshot settings", resizable: true, show: false, parent: undefined,
		webPreferences: { preload: path.join(__dirname, "settings-preload.js"), contextIsolation: true } });
	settingsWin.setMenuBarVisibility(false);
	settingsWin.loadFile(path.join(__dirname, "settings.html"));
	settingsWin.once("ready-to-show", () => settingsWin.show());
	settingsWin.on("closed", () => { settingsWin = null; registerHotkeys(); });
}
ipcMain.handle("set:get", () => ({ S, names: C.HOTKEY_NAMES, defaults: C.hotkeyDefaults(), mac: IS_MAC, labels: Object.fromEntries(Object.entries(S.hotkeys).map(([k, v]) => [k, C.accelLabel(v)])), failed: hotkeyFailed }));
ipcMain.handle("set:put", (e, patch) => {
	for (const k of Object.keys(patch || {})) if (k in S && k !== "lastArea") S[k] = k === "hotkeys" ? Object.assign({}, S.hotkeys, patch.hotkeys) : patch[k];
	S = C.merge(S, app.getPath("pictures")); saveSettings();
	if ("loginStart" in (patch || {})) try { app.setLoginItemSettings({ openAtLogin: !!S.loginStart, args: ["--hidden"] }); } catch (er) {}
	registerHotkeys(); updateTray(); try { Menu.setApplicationMenu(appMenu()); } catch (er) {} if (tray) tray.setToolTip("MES Screenshot (" + C.accelLabel(S.hotkeys.area) + ")");
	sendMain("hotkeys", Object.fromEntries(Object.entries(S.hotkeys).map(([k, v]) => [k, C.accelLabel(v)])));
	sendMain("savecfg", saveCfg()); sendMain("hidecfg", S.hideSelf);
	return { S, labels: Object.fromEntries(Object.entries(S.hotkeys).map(([k, v]) => [k, C.accelLabel(v)])), failed: hotkeyFailed };
});
ipcMain.handle("set:pause", (e, on) => { if (on) globalShortcut.unregisterAll(); else registerHotkeys(); return true; });
ipcMain.handle("set:accel", (e, ev) => C.accelFromKey(ev));
ipcMain.handle("set:label", (e, a) => C.accelLabel(a));
ipcMain.handle("set:chooseDir", () => chooseDir(settingsWin || win));
async function chooseDir(parent) {
	const r = await dialog.showOpenDialog(parent, { properties: ["openDirectory", "createDirectory"], defaultPath: S.saveDir, securityScopedBookmarks: IS_MAS });
	if (r.canceled || !r.filePaths[0]) return null;
	if (IS_MAS) { S.dirBookmark = (r.bookmarks && r.bookmarks[0]) || ""; saveSettings(); }
	return r.filePaths[0];
}

/* ---------- shortcuts, tray, menu ---------- */
let hotkeyFailed = [];
function registerHotkeys() {
	globalShortcut.unregisterAll(); hotkeyFailed = [];
	const act = { area: () => capture("area", 0), screen: () => capture("screen", 0), window: () => capture("window", 0), repeat: () => capture(S.lastArea ? "repeat" : "area", 0), show: () => showMain() };
	for (const k of Object.keys(act)) {
		const a = S.hotkeys[k]; if (!a) continue;
		let ok = false; try { ok = globalShortcut.register(a, act[k]); } catch (e) { ok = false; }
		if (!ok) hotkeyFailed.push(k);
	}
	if (hotkeyFailed.length) setTimeout(() => note("A shortcut is taken", hotkeyFailed.map(k => C.HOTKEY_NAMES[k] + " (" + C.accelLabel(S.hotkeys[k]) + ")").join(", ") + " is used by another app. Pick another one in Settings."), 1500);
}
function trayIcon() {
	const f = path.join(__dirname, "..", "build", IS_MAC ? "trayTemplate.png" : "tray.png");
	const img = nativeImage.createFromPath(f); if (IS_MAC) img.setTemplateImage(true); return img;
}
function trayMenu() {
	const L = k => C.accelLabel(S.hotkeys[k]);
	return Menu.buildFromTemplate([
		{ label: "Drag over an area", accelerator: S.hotkeys.area || undefined, registerAccelerator: false, click: () => capture("area", 0) },
		{ label: "Whole screen", accelerator: S.hotkeys.screen || undefined, registerAccelerator: false, click: () => capture("screen", 0) },
		{ label: "Pick a window", accelerator: S.hotkeys.window || undefined, registerAccelerator: false, click: () => capture("window", 0) },
		{ label: "Same area again", enabled: !!S.lastArea, accelerator: S.hotkeys.repeat || undefined, registerAccelerator: false, click: () => capture("repeat", 0) },
		{ label: "In 3 seconds", submenu: [3, 5, 10].map(n => ({ label: "Area in " + n + " s", click: () => capture("area", n) })).concat([5].map(n => ({ label: "Whole screen in " + n + " s", click: () => capture("screen", n) }))) },
		{ type: "separator" },
		{ label: "Open MES Screenshot", click: showMain },
		{ label: "Open the screenshots folder", click: () => { fs.mkdirSync(S.saveDir, { recursive: true }); shell.openPath(S.saveDir); } },
		{ label: "Close all pins (" + pins.size + ")", enabled: pins.size > 0, click: () => [...pins].forEach(p => p.close()) },
		{ type: "separator" },
		{ label: "Copy every screenshot to the clipboard", type: "checkbox", checked: S.autoCopy, click: m => { S.autoCopy = m.checked; saveSettings(); } },
		{ label: "Save every screenshot into the folder", type: "checkbox", checked: S.autoSave, click: m => { S.autoSave = m.checked; saveSettings(); } },
		{ label: "Open the editor after a screenshot", type: "checkbox", checked: S.openEditor, click: m => { S.openEditor = m.checked; saveSettings(); } },
		{ label: "Settings…", click: openSettings },
		{ type: "separator" },
		{ label: "Quit MES Screenshot", click: () => { quitting = true; app.quit(); } }
	]);
}
function updateTray() { if (tray) tray.setContextMenu(trayMenu()); }
let upd = null;   /* the "new version" notice (update-host.js, copied from desktop-shell) */
function appMenu() {
	const send = c => () => sendMain("cmd", c);
	const tpl = [];
	if (IS_MAC) tpl.push({ label: "MES Screenshot", submenu: [{ role: "about" }, { type: "separator" }, { label: "Settings…", accelerator: "Cmd+,", click: openSettings }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { type: "separator" }, { label: "Quit MES Screenshot", accelerator: "Cmd+Q", click: () => { quitting = true; app.quit(); } }] });
	tpl.push({ label: "File", submenu: [
		{ label: "Drag over an area", click: () => capture("area", 0) }, { label: "Whole screen", click: () => capture("screen", 0) }, { label: "Pick a window", click: () => capture("window", 0) },
		{ type: "separator" },
		{ label: "Save", accelerator: "CmdOrCtrl+S", click: send("save") }, { label: "Save as…", accelerator: "CmdOrCtrl+Alt+Shift+S", click: send("save-as") },
		{ label: "Copy picture", accelerator: "CmdOrCtrl+Shift+C", click: send("copy") }, { label: "Pin on screen", accelerator: "CmdOrCtrl+P", click: send("pin") },
		{ type: "separator" }, { label: "Open the screenshots folder", click: () => { fs.mkdirSync(S.saveDir, { recursive: true }); shell.openPath(S.saveDir); } },
		{ label: "Close tab", accelerator: "CmdOrCtrl+W", click: send("close-tab") }
	].concat(IS_MAC ? [] : [{ type: "separator" }, { label: "Settings…", accelerator: "Ctrl+,", click: openSettings }, { label: "Quit", accelerator: "Ctrl+Q", click: () => { quitting = true; app.quit(); } }]) });
	tpl.push({ label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] });
	tpl.push({ label: "View", submenu: [{ label: "Next tab", accelerator: "Ctrl+Tab", click: send("next-tab") }, { label: "Previous tab", accelerator: "Ctrl+Shift+Tab", click: send("prev-tab") }, { type: "separator" }, { label: "Zoom in on the picture", accelerator: "CmdOrCtrl+=", click: send("zoom-in") }, { label: "Zoom out", accelerator: "CmdOrCtrl+-", click: send("zoom-out") }, { label: "Whole picture", accelerator: "CmdOrCtrl+0", click: send("zoom-fit") }, { label: "Real size", accelerator: "CmdOrCtrl+1", click: send("zoom-100") },
		{ type: "separator" }, { label: "Bigger buttons and text", click: () => uiZoom(0.5) }, { label: "Smaller buttons and text", click: () => uiZoom(-0.5) }, { label: "Normal buttons and text", click: () => uiZoom(0) }, { type: "separator" }, { role: "togglefullscreen" }, { role: "toggleDevTools" }] });
	tpl.push({ label: "Help", submenu: [...(upd ? upd.menu() : []), { label: "MES Screenshot website", click: () => shell.openExternal("https://mes.fm/screenshot") }, { label: "Report a problem", click: () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent("MES Screenshot desktop app")) }] });
	return Menu.buildFromTemplate(tpl);
}
function uiZoom(d) { if (win && !win.isDestroyed()) win.webContents.setZoomLevel(d ? Math.max(-3, Math.min(5, win.webContents.getZoomLevel() + d)) : 0); }
function note(title, body) { try { if (Notification.isSupported()) new Notification({ title, body: body || "", silent: true }).show(); } catch (e) {} }

app.whenReady().then(() => {
	loadSettings();
	if (IS_MAC && process.argv.includes("--hidden")) { try { app.dock.hide(); } catch (e) {} }
	upd = require("./update-host")({ id: "screenshot", appId: "fm.mes.screenshot", name: "MES Screenshot", hidden: !!process.env.MES_TEST_DIR, win: () => win, menu: () => Menu.setApplicationMenu(appMenu()) });
	Menu.setApplicationMenu(appMenu());
	createMain();
	tray = new Tray(trayIcon()); tray.setToolTip("MES Screenshot (" + C.accelLabel(S.hotkeys.area) + ")"); updateTray();
	if (!IS_MAC) tray.on("click", showMain);
	registerHotkeys();
	if (IS_MAC) app.on("activate", showMain);
});
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => { /* keep running in the tray / menu bar */ });

module.exports = { capture };
