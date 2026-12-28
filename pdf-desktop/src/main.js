/* MES PDF for Mac and Windows (Electron).
 * The editor is the mes.fm/pdf page (www/, made by build-www.py); this file adds what a page can't do: being the program that opens PDFs,
 * saving back into the same file, native menus and dialogs, printing, and asking before unsaved changes are lost. Works offline. */
"use strict";
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol, net, nativeTheme, screen } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const C = require("./core");

const IS_MAC = process.platform === "darwin", IS_WIN = process.platform === "win32";
const WWW = path.join(__dirname, "..", "www"), ORIGIN = "mes-app://pdf";
const TOOLS = [["merge", "Merge PDFs"], ["split", "Split a PDF"], ["organize", "Organize pages"], ["jpg-to-pdf", "Pictures to PDF"], ["pdf-to-jpg", "PDF to pictures"], ["compress", "Compress a PDF"]];
let win = null, pageReady = false, quitting = false, closeOk = false, queue = [], state = { name: "", path: "", dirty: false, unsaved: [] };
const allowed = new Map();   /* path key -> { file, stamp }: the only files the page may read or write */

protocol.registerSchemesAsPrivileged([{ scheme: "mes-app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (process.env.MES_PDF_DATA) app.setPath("userData", process.env.MES_PDF_DATA);   /* tests */
const first = C.filesFromArgv(process.argv.slice(app.isPackaged ? 0 : 1), process.cwd());
const firstLink = C.linkFromArgv(process.argv);
if (!app.requestSingleInstanceLock({ files: first, link: firstLink })) { app.quit(); }
app.on("second-instance", (e, argv, cwd, data) => { openPaths((data && data.files) || C.filesFromArgv(argv, cwd)); showMain(); const l = (data && data.link) || C.linkFromArgv(argv); if (l) openLink(l); });
app.on("open-url", (e, u) => { e.preventDefault(); app.whenReady().then(() => openLink(u)); });
app.on("open-file", (e, p) => { e.preventDefault(); openPaths([p]); if (app.isReady()) showMain(); });
queue = first.slice();

/* ---------- files ---------- */
const key = p => C.pathKey(p, process.platform);
function allow(p) {
	if (!C.isPdf(p)) return false; let st; try { st = fs.statSync(p); } catch (e) { return false; } if (!st.isFile()) return false;
	const k = key(p); if (!allowed.has(k)) allowed.set(k, { file: p, stamp: C.stamp(st) }); return true;
}
function known(p) { const a = allowed.get(key(p)); if (!a) throw new Error("That file was not opened here."); return a; }
function openPaths(list) {
	(list || []).forEach(p => { if (C.isPdf(p) && !queue.includes(p)) queue.push(p); }); flush();
}
function flush() {
	if (!pageReady || !win || !queue.length) return; const list = queue; queue = [];
	const ok = list.filter(allow), bad = list.filter(p => !ok.includes(p));
	if (ok.length) { win.webContents.send("open", ok); if (!process.mas) ok.forEach(p => { try { app.addRecentDocument(p); } catch (e) {} }); }
	if (bad.length) dialog.showMessageBox(win, { type: "warning", message: "Could not open " + bad.map(p => path.basename(p)).join(", "), detail: "The file is not there any more, or it can't be read." });
}

/* "Open in app" on mes.fm/pdf: wait for the PDF the page is just saving to Downloads, then open it */
async function openLink(u) {
	const want = C.parseLink(u); if (!want) return; showMain(); if (!want.name) return;
	const dir = process.env.MES_PDF_DOWNLOADS || app.getPath("downloads");
	for (let i = 0; i < 40; i++) {
		let list = []; try { list = fs.readdirSync(dir).filter(C.isPdf).map(f => { try { const st = fs.statSync(path.join(dir, f)); return { file: f, size: st.size, mtimeMs: st.mtimeMs }; } catch (e) { return null; } }).filter(Boolean); } catch (e) {}
		const f = C.pickDownload(list, want, Date.now()); if (f) return openPaths([path.join(dir, f.file)]);
		await new Promise(r => setTimeout(r, 500));
	}
	if (!win) return;
	const r = await dialog.showMessageBox(win, { type: "info", message: "Where is " + want.name + "?", detail: "mes.fm saved it for MES PDF, but it is not in your Downloads folder. If your browser asked where to save it, choose it there.", buttons: ["Choose the PDF…", "Cancel"], defaultId: 0, cancelId: 1, noLink: true });
	if (r.response === 0) openDialog();
}

/* ---------- windows ---------- */
const SET = () => path.join(app.getPath("userData"), "window.json");
function readBounds() { try { return C.fitBounds(JSON.parse(fs.readFileSync(SET(), "utf8")), screen.getAllDisplays().map(d => d.workArea)); } catch (e) { return null; } }
function guard(w) {   /* links open in the normal browser; only the app's own pages load here */
	w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith(ORIGIN + "/")) openTool(url); else if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
	w.webContents.on("will-navigate", (e, url) => { e.preventDefault(); if (url.startsWith(ORIGIN + "/")) openTool(url); else if (/^https?:/.test(url)) shell.openExternal(url); });
}
function createMain() {
	const b = readBounds() || { width: 1280, height: 900 };
	win = new BrowserWindow(Object.assign(b, { minWidth: 520, minHeight: 420, show: false, title: "MES PDF", backgroundColor: "#1f2228", autoHideMenuBar: false, icon: path.join(__dirname, "..", "build", "icon.png"),
		webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, spellcheck: false } }));
	pageReady = false; closeOk = false; state = { name: "", path: "", dirty: false, unsaved: [] };
	guard(win); win.loadURL(ORIGIN + "/index.html");
	win.once("ready-to-show", () => { if (!process.env.MES_PDF_HIDDEN) win.show(); });
	win.on("page-title-updated", e => e.preventDefault());
	win.on("close", e => {
		try { if (!win.isMinimized() && !win.isFullScreen()) fs.writeFileSync(SET(), JSON.stringify(win.getNormalBounds())); } catch (x) {}
		if (closeOk || !state.unsaved.length) return;
		e.preventDefault(); askClose();
	});
	win.on("closed", () => { win = null; pageReady = false; allowed.clear(); });
	win.webContents.on("render-process-gone", (e, d) => { if (d.reason === "clean-exit") return; pageReady = false; state.unsaved = []; dialog.showMessageBox(win, { type: "error", message: "MES PDF ran into a problem and has to start again", detail: "Your PDFs on disk are as you last saved them." }).then(() => { if (win) win.reload(); }); });
}
let asking = false, upd = null;   /* upd: the "new version" notice (update-host.js, copied from desktop-shell) */
async function askClose() {
	if (asking) return; asking = true;
	try {
		const q = C.closeQuestion(state.unsaved), r = await dialog.showMessageBox(win, { type: "warning", message: q.message, detail: q.detail, buttons: q.buttons, defaultId: 0, cancelId: 1, noLink: true });
		if (r.response === 0) { win.webContents.send("cmd", "save-all"); return; }   /* pdf:savedAll goes on from here */
		if (r.response === 2) { closeOk = true; finishClose(); } else stayOpen();
	} finally { asking = false; }
}
function stayOpen() { quitting = false; if (upd) upd.held(); }
function finishClose() { const q = quitting; if (win) win.close(); if (q) app.quit(); }
function showMain() { if (!win) createMain(); if (process.env.MES_PDF_HIDDEN) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function send(c) { if (win && pageReady) win.webContents.send("cmd", c); }
const toolWins = {};
function openTool(url) {
	const id = (url.match(/\/([\w-]+)\.html/) || [])[1], t = TOOLS.find(x => x[0] === id); if (!t) return;
	if (toolWins[id]) { toolWins[id].show(); toolWins[id].focus(); return; }
	const w = toolWins[id] = new BrowserWindow({ width: 980, height: 820, minWidth: 420, minHeight: 420, title: t[1] + " – MES PDF", webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false } });
	guard(w); w.on("page-title-updated", e => e.preventDefault()); w.on("closed", () => { delete toolWins[id]; }); w.loadURL(ORIGIN + "/" + id + ".html");
}

/* ---------- what the page asks for ---------- */
function on(ch, fn) {
	ipcMain.handle(ch, async (e, ...a) => {
		if (!win || e.sender !== win.webContents || !e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN + "/")) return { error: "not allowed" };
		try { return { value: await fn(...a) }; } catch (er) { return { error: C.friendly(er, typeof a[0] === "string" ? path.basename(a[0]) : "") }; }
	});
}
on("pdf:ready", () => { pageReady = true; flush(); });
on("pdf:grant", p => allow(p));
on("pdf:read", async p => { const a = known(p), bytes = await fs.promises.readFile(a.file); a.stamp = C.stamp(await fs.promises.stat(a.file)); return { name: path.basename(a.file), bytes: new Uint8Array(bytes) }; });
on("pdf:same", (a, b) => { if (key(a) === key(b)) return true; try { const x = fs.statSync(a), y = fs.statSync(b); return !!x.ino && x.ino === y.ino && x.dev === y.dev; } catch (e) { return false; } });
on("pdf:changed", async p => { const a = known(p); try { return C.stamp(await fs.promises.stat(a.file)) !== a.stamp; } catch (e) { return false; } });
on("pdf:write", async (p, bytes) => { const a = known(p); await C.writeSafely(fs.promises, a.file, bytes, path.join(app.getPath("userData"), "saving")); a.stamp = C.stamp(await fs.promises.stat(a.file)); });
async function pick(name, near) {
	const r = await dialog.showSaveDialog(win, { defaultPath: path.join(near ? path.dirname(near) : app.getPath("documents"), C.safeName(name)), filters: [{ name: "PDF", extensions: ["pdf"] }] });
	return r.canceled || !r.filePath ? null : C.isPdf(r.filePath) ? r.filePath : r.filePath + ".pdf";
}
on("pdf:saveAs", async (name, near) => {
	const f = await pick(name, near); if (!f) return null;
	let st = null; try { st = C.stamp(fs.statSync(f)); } catch (e) {} allowed.set(key(f), { file: f, stamp: st }); return { path: f, name: path.basename(f) };
});
on("pdf:saveCopy", async (name, near, bytes) => { const f = await pick(name, near); if (!f) return false; await C.writeSafely(fs.promises, f, bytes, path.join(app.getPath("userData"), "saving")); return path.basename(f); });
on("pdf:open", () => openDialog());
/* the other way: mes.fm/pdf in the browser asks for this file; its folder is shown behind it, to drag it from (a page can't be handed a file) */
on("pdf:web", async p => {
	const url = "https://mes.fm/pdf" + (p ? "#open=" + encodeURIComponent(path.basename(known(p).file)) : "");
	if (process.env.MES_PDF_HIDDEN) { fs.appendFileSync(path.join(app.getPath("userData"), "outside.log"), url + "\n"); return; }   /* tests */
	if (p) { shell.showItemInFolder(known(p).file); await new Promise(r => setTimeout(r, 700)); }
	await shell.openExternal(url);
});
on("pdf:help", () => defaultHelp());
on("pdf:print", (bytes, name) => printPdf(bytes, name));
ipcMain.on("pdf:state", (e, s) => {
	if (!win || e.sender !== win.webContents || !s) return;
	state = { name: String(s.name || ""), path: String(s.path || ""), dirty: !!s.dirty, unsaved: (s.unsaved || []).map(String) };
	win.setTitle(C.windowTitle(state)); if (IS_MAC) { win.setRepresentedFilename(state.path); win.setDocumentEdited(state.dirty); }
	const m = Menu.getApplicationMenu(); ["save", "saveas", "copyas", "print", "reveal", "close"].forEach(id => { const it = m && m.getMenuItemById(id); if (it) it.enabled = id === "reveal" ? !!state.path : id === "close" || !!state.name; });
});
ipcMain.on("pdf:savedAll", (e, ok) => { if (!win || e.sender !== win.webContents) return; if (ok) { closeOk = true; finishClose(); } else stayOpen(); });

async function openDialog() {
	const r = await dialog.showOpenDialog(win, { properties: ["openFile", "multiSelections"], filters: [{ name: "PDF", extensions: ["pdf"] }] });
	if (!r.canceled) { openPaths(r.filePaths); showMain(); }
}
/* printing: Chromium's own PDF viewer in a hidden window opens the system's print dialog, so text stays sharp */
async function printPdf(bytes, name) {
	const dir = path.join(app.getPath("temp"), "mes-pdf-print"); fs.mkdirSync(dir, { recursive: true });
	const f = path.join(dir, Date.now() + "-" + C.safeName(name)); fs.writeFileSync(f, bytes);
	const w = new BrowserWindow({ width: 900, height: 1100, show: false, title: "Print " + name, webPreferences: { plugins: true, contextIsolation: true, sandbox: true } });
	try {
		await w.loadURL(pathToFileURL(f).href); await new Promise(r => setTimeout(r, 900));
		await new Promise((res, rej) => w.webContents.print({ silent: false, printBackground: true }, (ok, why) => ok || /cancel/i.test(why || "") ? res() : rej(new Error(why || "the printer did not answer"))));
	} finally { if (!w.isDestroyed()) w.destroy(); fs.rm(f, { force: true }, () => {}); }
}

/* ---------- "make this the default" ---------- */
async function defaultHelp() {
	if (IS_WIN) {
		const r = await dialog.showMessageBox(win, { type: "info", message: "Open every PDF with MES PDF", buttons: ["Open Windows Settings", "Close"], defaultId: 0, cancelId: 1, noLink: true,
			detail: "1. In Settings › Apps › Default apps, pick MES PDF.\n2. Click .pdf, choose MES PDF and press Set default.\n\nOr: right-click any PDF › Open with › Choose another app › MES PDF › Always." });
		if (r.response === 0) shell.openExternal("ms-settings:defaultapps?registeredAppUser=MES%20PDF"); return;
	}
	await dialog.showMessageBox(win, { type: "info", message: "Open every PDF with MES PDF", buttons: ["OK"],
		detail: "1. In Finder, click any PDF once and press Cmd+I (Get Info).\n2. Under “Open with”, choose MES PDF.\n3. Press “Change All…”, then “Continue”.\n\nFrom then on, a double-click on any PDF opens it here. To go back, do the same and choose Preview." });
}

/* ---------- menu ---------- */
function buildMenu() {
	const c = id => () => send(id), sep = { type: "separator" }, t = [];
	if (IS_MAC) t.push({ label: "MES PDF", submenu: [{ role: "about" }, { label: "Make MES PDF the Default…", click: defaultHelp }, sep, { role: "services" }, sep, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, sep, { role: "quit" }] });
	t.push({ label: "File", submenu: [
		{ label: "New Blank PDF", accelerator: "CmdOrCtrl+N", click: () => { showMain(); if (pageReady) send("new"); } },
		{ label: "Open…", accelerator: "CmdOrCtrl+O", click: () => { showMain(); openDialog(); } }
	].concat(IS_MAC ? [{ label: "Open Recent", role: "recentDocuments", submenu: [{ role: "clearRecentDocuments" }] }] : [], [sep,
		{ id: "save", label: "Save", accelerator: "CmdOrCtrl+S", enabled: false, click: c("save") }, { id: "saveas", label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", enabled: false, click: c("save-as") },
		{ id: "copyas", label: "Save a Copy, Flattened…", enabled: false, click: c("export") }, sep,
		{ id: "print", label: "Print…", accelerator: "CmdOrCtrl+P", enabled: false, click: c("print") },
		{ label: "Open on mes.fm…", click: () => { showMain(); send("web"); } },
		{ id: "reveal", label: IS_MAC ? "Show in Finder" : "Show in Folder", enabled: false, click: () => { if (state.path) shell.showItemInFolder(state.path); } }, sep,
		{ id: "close", label: "Close Tab", accelerator: "CmdOrCtrl+W", click: () => { const f = BrowserWindow.getFocusedWindow(); if (f && f !== win) f.close(); else if (state.name) send("close-tab"); else if (win) win.close(); } }
	], IS_MAC ? [] : [sep, { label: "Exit", accelerator: "Ctrl+Q", click: () => app.quit() }]) });
	t.push({ label: "Edit", submenu: [{ label: "Undo", accelerator: "CmdOrCtrl+Z", click: c("undo") }, { label: "Redo", accelerator: IS_MAC ? "Cmd+Shift+Z" : "Ctrl+Y", click: c("redo") }, sep, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, sep, { label: "Find…", accelerator: "CmdOrCtrl+F", click: c("find") }] });
	t.push({ label: "View", submenu: [{ label: "Zoom In", accelerator: "CmdOrCtrl+=", click: c("zoom-in") }, { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: c("zoom-out") }, { label: "Fit Width", accelerator: "CmdOrCtrl+0", click: c("fit") }, sep,
		{ label: "Read Mode", click: c("read") }, { label: "Dark Pages", click: c("dark") }, { label: "Page List", click: c("pages") }, { label: "Bookmarks", click: c("bookmarks") }, sep,
		{ label: "Next PDF", accelerator: "Ctrl+Tab", click: c("next-tab") }, { label: "Previous PDF", accelerator: "Ctrl+Shift+Tab", click: c("prev-tab") }, sep, { role: "togglefullscreen" }, { role: "toggleDevTools" }] });
	t.push({ label: "Tools", submenu: TOOLS.map(x => ({ label: x[1] + "…", click: () => openTool(ORIGIN + "/" + x[0] + ".html") })) });
	if (IS_MAC) t.push({ role: "windowMenu" });
	t.push({ role: "help", submenu: [{ label: "Make MES PDF the Default…", click: defaultHelp }, ...(upd ? upd.menu() : []), { label: "MES PDF Website", click: () => shell.openExternal("https://mes.fm/pdf") }, { label: "Report a Problem", click: () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent("MES PDF desktop app " + app.getVersion())) }] });
	return Menu.buildFromTemplate(t);
}

/* the menu made anew (a new version was found) keeps which lines can be pressed */
function remenu() {
	const a = Menu.getApplicationMenu(), m = buildMenu(); ["save", "saveas", "copyas", "print", "reveal", "close"].forEach(id => { const x = a && a.getMenuItemById(id), y = m.getMenuItemById(id); if (x && y) y.enabled = x.enabled; }); Menu.setApplicationMenu(m);
}

app.whenReady().then(() => {
	nativeTheme.themeSource = "dark";
	protocol.handle("mes-app", req => { const f = C.assetPath(WWW, req.url); return f && fs.existsSync(f) ? net.fetch(pathToFileURL(f).href) : new Response("Not found", { status: 404 }); });
	app.setAboutPanelOptions({ applicationName: "MES PDF", applicationVersion: app.getVersion(), version: "", copyright: "Math Easy Solutions · mes.fm/pdf\nYour PDFs stay on this computer." });
	upd = require("./update-host")({ id: "pdf", appId: "fm.mes.pdfdesktop", name: "MES PDF", hidden: !!process.env.MES_PDF_HIDDEN, win: () => win, paths: () => [...allowed.values()].map(a => a.file).filter(f => fs.existsSync(f)), menu: remenu });
	Menu.setApplicationMenu(buildMenu()); createMain(); if (firstLink) openLink(firstLink);
	app.on("activate", showMain);
});
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { if (!IS_MAC || quitting) app.quit(); });
