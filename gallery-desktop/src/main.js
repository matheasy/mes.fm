/* MES Gallery for Mac and Windows (Electron).
 * The pages are mes.fm/gallery and mes.fm/watch (www/, made by gallery-app/build-www.py --desktop). This file adds what a web page can't do:
 * opening photos and videos double-clicked in Finder / Explorer (with the rest of their folder, so the arrows go on), a library of folders that is
 * simply there at each start, HEIC / TIFF pictures, thumbnails for videos the browser part can't read, the Trash, and "make it the default app".
 * Files reach the pages through mesapp://app/__f/<path as base64url>/<name> (with byte ranges, so big videos seek at once), and only files inside
 * the library folders or folders of files the person opened. Nothing is uploaded. */
"use strict";
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, session, nativeImage, screen } = require("electron");
const path = require("path"), fs = require("fs"), fsp = fs.promises, os = require("os"), { Readable } = require("stream"), { execFile } = require("child_process");
const C = require("./core");

const IS_MAC = process.platform === "darwin", IS_MAS = !!process.mas, WWW = path.join(__dirname, "..", "www"), NAME = "MES Gallery";
let win = null, S = null, pageReady = false, pending = [];
const okDirs = new Set(), okFiles = new Set(), stops = [];

protocol.registerSchemesAsPrivileged([{ scheme: "mesapp", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true } }]);
if (process.env.MES_GALLERY_PROFILE) app.setPath("userData", process.env.MES_GALLERY_PROFILE);   /* tests: a throw-away profile */
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", (e, argv, cwd) => { opened(C.filesFromArgv(argv, f => fs.existsSync(path.resolve(cwd, f))).map(f => path.resolve(cwd, f))); showMain(); });
app.on("open-file", (e, f) => { e.preventDefault(); opened([f]); if (app.isReady()) showMain(); });

/* ---------- settings ---------- */
const SET = () => path.join(app.getPath("userData"), "settings.json");
function load() { let s = null; try { s = JSON.parse(fs.readFileSync(SET(), "utf8")); } catch (e) {} S = C.merge(s); }
function save() { try { fs.mkdirSync(path.dirname(SET()), { recursive: true }); fs.writeFileSync(SET(), JSON.stringify(S, null, 1)); } catch (e) {} }
/* Mac App Store build: a folder chosen earlier is only readable again through its bookmark */
function access(f) { if (IS_MAS && f.bookmark) try { stops.push(app.startAccessingSecurityScopedResource(f.bookmark)); } catch (e) {} okDirs.add(f.path); }

/* ---------- files for the pages ---------- */
function allowed(p) { if (okFiles.has(p)) return true; for (const d of okDirs) if (C.inside(d, p)) return true; return false; }
function urlOf(p) { const n = C.CONVERT.includes(C.ext(p)) ? "__c" : "__f"; return "mesapp://app/" + n + "/" + C.idOf(p) + "/" + encodeURIComponent(path.basename(p)); }
function item(p, root, st) { const rel = root ? path.relative(root.path, path.dirname(p)) : "", many = S.folders.length > 1; return { id: C.idOf(p), name: path.basename(p), folder: (root && many ? [path.basename(root.path)] : []).concat(rel ? rel.split(path.sep) : []).join("/"), kind: C.kindOf(p), size: st.size, mtime: Math.round(st.mtimeMs), url: urlOf(p) }; }
async function scan(root) {
	const out = [], queue = [root.path]; let active = 0;
	await new Promise(res => {
		const next = () => { while (active < 12 && queue.length) { active++; one(queue.shift()).catch(() => {}).then(() => { active--; next(); }); } if (!active && !queue.length) res(); };
		const one = async dir => {
			const ents = await fsp.readdir(dir, { withFileTypes: true }), files = [];
			for (const e of ents) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (!C.skipDir(e.name)) queue.push(p); } else if (C.kindOf(e.name)) files.push(p); }
			for (let i = 0; i < files.length; i += 64) (await Promise.all(files.slice(i, i + 64).map(p => fsp.stat(p).then(st => st.isFile() ? item(p, root, st) : null, () => null)))).forEach(x => { if (x) out.push(x); });
		};
		next();
	});
	return out;
}
async function sendFile(p, req) {
	const st = await fsp.stat(p), r = C.range(req.headers.get("range"), st.size), h = { "Content-Type": C.mimeOf(p), "Accept-Ranges": "bytes", "Cache-Control": "no-cache" };
	if (r === false) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + st.size } });
	const a = r ? r[0] : 0, b = r ? r[1] : st.size - 1; h["Content-Length"] = String(Math.max(0, b - a + 1)); if (r) h["Content-Range"] = "bytes " + a + "-" + b + "/" + st.size;
	const body = st.size ? Readable.toWeb(fs.createReadStream(p, { start: a, end: b })) : null;
	return new Response(body, { status: r ? 206 : 200, headers: h });
}
/* HEIC / TIFF -> JPEG: the Mac's own sips; elsewhere (and if that fails) the system's preview picture */
const conv = new Map();
function convert(p) {
	if (conv.has(p)) return conv.get(p);
	const job = (async () => {
		if (IS_MAC) {
			const dir = path.join(app.getPath("temp"), "mes-gallery"); await fsp.mkdir(dir, { recursive: true }); const out = path.join(dir, Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + ".jpg");
			try { await new Promise((res, rej) => execFile("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "90", p, "--out", out], { timeout: 30000 }, e => e ? rej(e) : res())); const b = await fsp.readFile(out); fsp.unlink(out).catch(() => {}); if (b.length > 100) return b; } catch (e) {}
		}
		const im = await nativeImage.createThumbnailFromPath(p, { width: 2560, height: 2560 }); return im.toJPEG(90);
	})();
	conv.set(p, job); job.catch(() => conv.delete(p)); while (conv.size > 6) conv.delete(conv.keys().next().value);
	return job;
}
async function answer(req) {
	const u = new URL(req.url), parts = u.pathname.split("/"); if (u.host !== "app") return new Response("", { status: 404 });
	try {
		if (parts[1] === "__f" || parts[1] === "__c") {
			const p = C.pathOf(parts[2]); if (!C.kindOf(p) || !allowed(p)) return new Response("", { status: 403 });
			if (parts[1] === "__f" || req.headers.get("range")) return await sendFile(p, req);   /* a range = the page reading the file's own bytes (dates, place) */
			return new Response(await convert(p), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-cache" } });
		}
		const f = path.join(WWW, decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname)); if (!C.inside(WWW, f)) return new Response("", { status: 403 });
		return new Response(await fsp.readFile(f), { headers: { "Content-Type": C.mimeOf(f), "Cache-Control": "no-cache" } });
	} catch (e) { return new Response("", { status: 404 }); }
}

/* ---------- files opened from outside ---------- */
function opened(files) { files = files.filter(f => C.kindOf(f)); if (!files.length) return; const now = Date.now(); if (pending.length && now - pending.t > 1500) pending = []; pending = pending.concat(files); pending.t = now; clearTimeout(opened.t); opened.t = setTimeout(() => { if (pageReady && win) win.webContents.send("opened"); }, 120); }
async function takeOpened() {
	pageReady = true; const fl = pending; pending = []; if (!fl.length) return { items: [] };
	const first = fl[0], dir = path.dirname(first); let list = fl; fl.forEach(f => okFiles.add(f));
	if (fl.length === 1) { okDirs.add(dir); try { list = (await fsp.readdir(dir)).filter(n => C.kindOf(n)).sort(C.nat).map(n => path.join(dir, n)); } catch (e) { list = fl; } if (!list.includes(first)) list = fl; }
	const items = (await Promise.all(list.map(p => fsp.stat(p).then(st => st.isFile() ? item(p, null, st) : null, () => null)))).filter(Boolean), id = C.idOf(first);
	return { items, at: Math.max(0, items.findIndex(x => x.id === id)), name: fl.length > 1 ? "Opened files" : path.basename(dir) };
}

/* ---------- window ---------- */
function createMain() {
	const b = S.bounds, vis = b && screen.getAllDisplays().some(d => b.x < d.workArea.x + d.workArea.width - 80 && b.x + b.width > d.workArea.x + 80 && b.y >= d.workArea.y - 20 && b.y < d.workArea.y + d.workArea.height - 60);
	pageReady = false;
	win = new BrowserWindow(Object.assign({ width: 1320, height: 880 }, vis ? b : {}, { minWidth: 560, minHeight: 420, show: false, title: NAME, backgroundColor: "#14171d", titleBarStyle: IS_MAC ? "hiddenInset" : "default", trafficLightPosition: { x: 16, y: 15 }, autoHideMenuBar: !IS_MAC, icon: path.join(__dirname, "..", "build", "icon.png"),
		webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, spellcheck: false } }));
	win.loadURL("mesapp://app/index.html");
	win.once("ready-to-show", () => process.env.MES_GALLERY_PROFILE ? win.showInactive() : win.show());
	win.on("close", () => { if (!win.isFullScreen()) { S.bounds = win.getNormalBounds(); save(); } });
	win.on("closed", () => { win = null; pageReady = false; });
	win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: "deny" }; });
	win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("mesapp://app/")) { e.preventDefault(); external(url); } });
}
function showMain() { if (!win) createMain(); if (process.env.MES_GALLERY_PROFILE) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function external(u) { if (/^mesapp:\/\/app\//.test(u)) u = "https://mes.fm/" + u.slice(13); if (/^https?:/.test(u)) shell.openExternal(u); }
let upd = null;   /* the "new version" notice (update-host.js, copied from desktop-shell) */
function menu() {
	const cmd = c => () => { showMain(); win.webContents.send("cmd", c); }, tpl = [];
	if (IS_MAC) tpl.push({ label: NAME, submenu: [{ role: "about" }, { type: "separator" }, { label: "Settings…", accelerator: "Cmd+,", click: cmd("settings") }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { type: "separator" }, { role: "quit" }] });
	tpl.push({ label: "File", submenu: [{ label: "Open…", accelerator: "CmdOrCtrl+O", click: openDialog }, { label: "Add a folder to the library…", accelerator: "CmdOrCtrl+Shift+O", click: cmd("add") }, { type: "separator" }].concat(IS_MAC ? [{ role: "close" }] : [{ label: "Settings…", accelerator: "Ctrl+,", click: cmd("settings") }, { role: "quit" }]) });
	tpl.push({ label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] });
	tpl.push({ label: "View", submenu: [{ label: "Gallery", accelerator: "CmdOrCtrl+1", click: cmd("gallery") }, { label: "Watch", accelerator: "CmdOrCtrl+2", click: cmd("watch") }, { label: "My library", accelerator: "CmdOrCtrl+L", click: cmd("library") }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, { role: "toggleDevTools" }] });
	if (IS_MAC) tpl.push({ role: "windowMenu" });
	tpl.push({ label: "Help", submenu: [...(upd ? upd.menu() : []), { label: "MES Gallery website", click: () => shell.openExternal("https://mes.fm/gallery") }, { label: "Report a problem", click: () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent("MES Gallery desktop app")) }] });
	return Menu.buildFromTemplate(tpl);
}
async function openDialog() { showMain(); const r = await dialog.showOpenDialog(win, { properties: ["openFile", "multiSelections"], filters: [{ name: "Photos, videos and sounds", extensions: C.IMAGE.concat(C.VIDEO, C.AUDIO) }] }); if (!r.canceled) opened(r.filePaths); }

/* ---------- what the pages ask for ---------- */
const mine = e => { if (!win || e.sender !== win.webContents || !/^mesapp:\/\/app\//.test(e.senderFrame.url)) throw new Error("not allowed"); };
function on(ch, fn) { ipcMain.handle(ch, (e, ...a) => { mine(e); return fn(...a); }); }
on("g:info", () => ({ version: app.getVersion(), platform: process.platform, folders: S.folders.map(f => ({ path: f.path, name: path.basename(f.path) })) }));
on("g:library", async () => { const lists = await Promise.all(S.folders.map(scan)); return { folders: S.folders.map(f => ({ path: f.path, name: path.basename(f.path) })), items: [].concat(...lists) }; });
on("g:pickFolder", async () => {
	const r = await dialog.showOpenDialog(win, { properties: ["openDirectory", "multiSelections"], defaultPath: S.folders.length ? undefined : app.getPath("pictures"), message: "Choose folders with photos and videos", securityScopedBookmarks: IS_MAS }); if (r.canceled || !r.filePaths.length) return false;
	r.filePaths.forEach((p, i) => { const f = { path: p, bookmark: (r.bookmarks || [])[i] || "" }; access(f); S.folders = C.addFolder(S.folders, f); }); save(); return true;
});
on("g:removeFolder", p => { S.folders = S.folders.filter(f => f.path !== p); okDirs.delete(p); save(); return true; });
on("g:takeOpened", takeOpened);
on("g:allow", id => { const p = C.pathOf(id); if (!C.kindOf(p) || C.kindOf(p) === "image" || !fs.existsSync(p)) return { ok: false }; okFiles.add(p); return { ok: true }; });   /* a video Watch remembers from an earlier day */
on("g:thumb", async (id, px) => { const p = C.pathOf(id); if (!allowed(p)) return null; try { const im = await nativeImage.createThumbnailFromPath(p, { width: px, height: px }), z = im.getSize(); return z.width ? { data: im.toJPEG(82), w: z.width, h: z.height } : null; } catch (e) { return null; } });
on("g:reveal", id => { const p = C.pathOf(id); if (allowed(p)) shell.showItemInFolder(p); });
on("g:trash", async ids => {
	const ps = ids.map(C.pathOf).filter(allowed), bin = IS_MAC ? "Trash" : "Recycle Bin"; if (!ps.length) return { gone: [] };
	const r = await dialog.showMessageBox(win, { type: "question", buttons: ["Move to the " + bin, "Cancel"], defaultId: 0, cancelId: 1, message: ps.length === 1 ? "Move “" + path.basename(ps[0]) + "” to the " + bin + "?" : "Move " + ps.length + " files to the " + bin + "?", detail: "You can put " + (ps.length === 1 ? "it" : "them") + " back from there." });
	if (r.response !== 0) return { gone: [] }; const gone = []; for (const p of ps) try { await shell.trashItem(p); gone.push(C.idOf(p)); } catch (e) {} return { gone };
});
on("g:makeDefault", async kind => {
	if (process.platform === "win32") { await shell.openExternal("ms-settings:defaultapps?registeredAppUser=" + encodeURIComponent(NAME)); return { msg: "Windows settings opened: pick MES Gallery for the file types you want." }; }
	if (!IS_MAC) return { msg: "Right-click a file, Open with, and choose MES Gallery as the default." };
	const manual = "Right-click a file in Finder, choose Get Info, set “Open with” to MES Gallery and press Change All."; if (IS_MAS) return { msg: "macOS lets only you do this for App Store apps: " + manual };
	const js = "ObjC.import('CoreServices'); var bad = 0; " + JSON.stringify(C.UTI[kind] || []) + ".forEach(function (t) { if ($.LSSetDefaultRoleHandlerForContentType($(t), 0xFFFFFFFF, $(" + JSON.stringify("fm.mes.gallery") + "))) bad++; }); bad;";
	return new Promise(res => execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", js], { timeout: 15000 }, (e, out) => res({ msg: !e && String(out).trim() === "0" ? "Done: " + (kind === "video" ? "videos" : "photos") + " now open in MES Gallery." : "macOS did not accept it for every type. " + manual })));
});
on("g:openExternal", external);

app.whenReady().then(() => {
	load(); S.folders.forEach(access); protocol.handle("mesapp", answer);
	/* YouTube's player only plays for a page with a web address; mes.fm's own small lookups (X, BitChute, comments) answer this app too */
	session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["https://www.youtube.com/*", "https://www.youtube-nocookie.com/*"] }, (d, cb) => { const h = d.requestHeaders; if (!h.Referer && !h.referer) h.Referer = "https://mes.fm/"; cb({ requestHeaders: h }); });
	session.defaultSession.webRequest.onHeadersReceived({ urls: ["https://mes.fm/api/*"] }, (d, cb) => { const h = d.responseHeaders; Object.keys(h).forEach(k => { if (k.toLowerCase() === "access-control-allow-origin") delete h[k]; }); h["Access-Control-Allow-Origin"] = ["*"]; cb({ responseHeaders: h }); });
	session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(["fullscreen", "clipboard-sanitized-write", "clipboard-read"].includes(perm)));
	upd = require("./update-host")({ id: "gallery", appId: "fm.mes.gallery", name: NAME, hidden: !!process.env.MES_GALLERY_PROFILE, win: () => win, menu: () => Menu.setApplicationMenu(menu()) });
	Menu.setApplicationMenu(menu()); opened(C.filesFromArgv(process.argv, f => fs.existsSync(f)).map(f => path.resolve(f))); createMain();
	app.on("activate", showMain);
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => stops.forEach(s => { try { s(); } catch (e) {} }));
