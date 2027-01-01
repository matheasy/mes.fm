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
	if (ok.length) { win.webContents.send("open", ok); addRecent(ok); }
	if (bad.length) dialog.showMessageBox(win, { type: "warning", message: "Could not open " + bad.map(p => path.basename(p)).join(", "), detail: "The file is not there any more, or it can't be read." });
}

/* ---------- recent PDFs: where they are, not what is in them (recent.json); also handed to the system's own list (Dock, Apple menu, Windows taskbar) ---------- */
let mac = null; if (IS_MAC) { try { mac = require("./macos.node"); } catch (e) { console.error("macos.node: " + e.message); } }
const REC = () => path.join(app.getPath("userData"), "recent.json"), HIDDEN = !!process.env.MES_PDF_HIDDEN;
let R = null;
function rec() { if (!R) { let t = ""; try { t = fs.readFileSync(REC(), "utf8"); } catch (e) {} R = C.readRecent(t); } return R; }
function recSave() { try { fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(REC(), JSON.stringify(R)); } catch (e) { console.error("recent: " + e.message); } if (app.isReady()) remenu(); if (win && pageReady) win.webContents.send("recent"); }
function sysRecent(list) { if (process.mas || HIDDEN) return; list.forEach(p => { try { app.addRecentDocument(p); } catch (e) {} }); }
function addRecent(list) {
	if (rec().off) return;
	list.forEach(p => { let bm; try { bm = mac ? mac.bookmark(p) : undefined; } catch (e) {} R.list = C.pushRecent(R.list, { path: p, time: Date.now(), bm }, process.platform); });
	recSave(); sysRecent(list);
}
function forgetRecent(p) {
	rec().list = p ? C.dropRecent(R.list, p, process.platform) : []; recSave(); if (HIDDEN) return;
	app.clearRecentDocuments(); sysRecent(R.list.map(x => x.path).reverse());   // one line can't be taken out of the system's list: it is made again
}
async function openRecent(p) {
	const x = rec().list.find(r => key(r.path) === key(p)); if (!x) return; showMain(); let f = x.path, code = "";
	let now; if (process.mas && mac && x.bm) { try { now = mac.find(x.bm); } catch (e) {} }   // also the permission to open it
	const look = async q => { const h = await fs.promises.open(q, "r"); await h.close(); };
	try { await look(f); } catch (e) {
		code = e.code || "ENOENT"; try { now = now || (mac && x.bm ? mac.find(x.bm) : undefined); } catch (e2) {}   // moved or renamed: the Mac still finds it
		if (now && now !== f && C.isPdf(now) && !/\/\.Trash(es)?\//.test(now)) { try { await look(now); R.list = C.dropRecent(R.list, f, process.platform); f = now; code = ""; } catch (e2) {} }
	}
	if (!code) return openPaths([f]);
	const q = C.recentTrouble(code, path.basename(x.path), IS_MAC); if (HIDDEN) throw new Error(q.message);   /* tests */
	const a = await dialog.showMessageBox(win, Object.assign({ type: "warning", buttons: ["Choose the PDF\u2026", "Take It off the List", "Cancel"], defaultId: 0, cancelId: 2, noLink: true }, q));
	if (a.response === 1) forgetRecent(x.path); else if (a.response === 0 && await openDialog(path.dirname(x.path)) && code !== "EPERM" && code !== "EACCES") forgetRecent(x.path);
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
	win.on("closed", () => { sameWins.forEach(w => { if (!w.isDestroyed()) w.destroy(); }); win = null; pageReady = false; allowed.clear(); });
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
/* the same PDF in a second window (Split menu, View menu). It gets the PDF, and every change, from the main window through the page (a BroadcastChannel); it reads and writes
   no files itself: saving is done by the main window, which also asks about unsaved changes. So it closes with the main window. */
const sameWins = new Set();
function openSame(share, name) {
	if (!/^[\w-]{4,40}$/.test(String(share))) throw new Error("not a PDF of this window");
	const b = win.getBounds(), a = screen.getDisplayMatching(b).workArea, wd = Math.min(b.width, 1100), x = b.x + b.width + wd <= a.x + a.width ? b.x + b.width : Math.min(b.x + 60 + sameWins.size * 30, a.x + a.width - wd);
	const w = new BrowserWindow({ x: Math.max(a.x, x), y: Math.max(a.y, b.y + (x === b.x + b.width ? 0 : 40)), width: wd, height: b.height, minWidth: 420, minHeight: 420, show: false, title: C.safeName(name) + " (2)", backgroundColor: "#1f2228", webPreferences: { preload: path.join(__dirname, "preload.js"), additionalArguments: ["--mes-same"], contextIsolation: true, sandbox: true, spellcheck: false } });
	sameWins.add(w); guard(w); w.on("page-title-updated", e => e.preventDefault()); w.on("closed", () => sameWins.delete(w)); w.once("ready-to-show", () => { if (!HIDDEN) w.show(); }); w.loadURL(ORIGIN + "/index.html#same=" + share);
}
/* a menu line works in the window in front */
function send(c) { const f = BrowserWindow.getFocusedWindow(); if (f && sameWins.has(f)) f.webContents.send("cmd", c); else sendMain(c); }
function sendMain(c) { if (win && pageReady) win.webContents.send("cmd", c); }
const toolWins = {};
function openTool(url) {
	const id = (url.match(/\/([\w-]+)\.html/) || [])[1], t = TOOLS.find(x => x[0] === id); if (!t) return;
	if (toolWins[id]) { toolWins[id].show(); toolWins[id].focus(); return; }
	const w = toolWins[id] = new BrowserWindow({ width: 980, height: 820, minWidth: 420, minHeight: 420, title: t[1] + " – MES PDF", webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false } });
	guard(w); w.on("page-title-updated", e => e.preventDefault()); w.on("closed", () => { delete toolWins[id]; }); w.loadURL(ORIGIN + "/" + id + ".html");
}

/* ---------- what the page asks for ---------- */
const SAME_OK = ["pdf:toMain", "pdf:open", "pdf:print", "pdf:saveCopy", "pdf:isDefault", "pdf:help", "pdf:recent", "pdf:openRecent", "pdf:forgetRecent", "pdf:keepRecent"];   /* a second window may not read or write a file */
function on(ch, fn) {
	ipcMain.handle(ch, async (e, ...a) => {
		const two = SAME_OK.includes(ch) && [...sameWins].some(w => !w.isDestroyed() && w.webContents === e.sender);
		if (!win || (e.sender !== win.webContents && !two) || !e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN + "/")) return { error: "not allowed" };
		try { return { value: await fn(...a) }; } catch (er) { return { error: C.friendly(er, typeof a[0] === "string" ? path.basename(a[0]) : "") }; }
	});
}
on("pdf:ready", () => { pageReady = true; flush(); });
on("pdf:grant", p => allow(p));
on("pdf:openSame", (share, name) => openSame(share, String(name || "PDF")));
on("pdf:toMain", p => { if (!C.isPdf(String(p))) return false; openPaths([String(p)]); showMain(); return true; });
on("pdf:read", async p => { const a = known(p), bytes = await fs.promises.readFile(a.file); a.stamp = C.stamp(await fs.promises.stat(a.file)); return { name: path.basename(a.file), bytes: new Uint8Array(bytes) }; });
on("pdf:same", (a, b) => { if (key(a) === key(b)) return true; try { const x = fs.statSync(a), y = fs.statSync(b); return !!x.ino && x.ino === y.ino && x.dev === y.dev; } catch (e) { return false; } });
on("pdf:changed", async p => { const a = known(p); try { return C.stamp(await fs.promises.stat(a.file)) !== a.stamp; } catch (e) { return false; } });
on("pdf:write", async (p, bytes) => { const a = known(p); await C.writeSafely(fs.promises, a.file, bytes, path.join(app.getPath("userData"), "saving")); a.stamp = C.stamp(await fs.promises.stat(a.file)); addRecent([a.file]); });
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
on("pdf:help", () => makeDefault());
on("pdf:isDefault", () => isDefault());
on("pdf:recent", () => { const home = app.getPath("home"); return rec().list.map(x => { const d = path.dirname(x.path); return { path: x.path, name: path.basename(x.path), dir: d === home || d.startsWith(home + path.sep) ? "~" + d.slice(home.length) : d, time: x.time }; }); });
on("pdf:openRecent", p => openRecent(String(p)));
on("pdf:forgetRecent", p => forgetRecent(p ? String(p) : ""));
on("pdf:keepRecent", v => { if (v !== undefined) { rec().off = !v; if (!v) forgetRecent(""); else recSave(); } return !rec().off; });
on("pdf:print", (bytes, name) => printPdf(bytes, name));
ipcMain.on("pdf:state", (e, s) => {
	if (!win || e.sender !== win.webContents || !s) return;
	state = { name: String(s.name || ""), path: String(s.path || ""), dirty: !!s.dirty, unsaved: (s.unsaved || []).map(String) };
	win.setTitle(C.windowTitle(state)); if (IS_MAC) { win.setRepresentedFilename(state.path); win.setDocumentEdited(state.dirty); }
	const m = Menu.getApplicationMenu(); ["save", "saveas", "copyas", "print", "reveal", "close"].forEach(id => { const it = m && m.getMenuItemById(id); if (it) it.enabled = id === "reveal" ? !!state.path : id === "close" || !!state.name; });
});
ipcMain.on("pdf:savedAll", (e, ok) => { if (!win || e.sender !== win.webContents) return; if (ok) { closeOk = true; finishClose(); } else stayOpen(); });

async function openDialog(dir) {
	const r = await dialog.showOpenDialog(win, { defaultPath: dir || undefined, properties: ["openFile", "multiSelections"], filters: [{ name: "PDF", extensions: ["pdf"] }] });
	if (!r.canceled) { openPaths(r.filePaths); showMain(); } return !r.canceled;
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

/* ---------- "make this the default" ----------
   Mac: the program asks macOS (src/macos.node), macOS asks the person. The tick box "Always Open With" in Finder's Open With > Other only
   changes that one file, which is why people think they did it. Windows lets no program do it: its settings page is opened with the steps. */
const PDF = "com.adobe.pdf", ME = "fm.mes.pdfdesktop";
function isDefault() { try { return mac ? mac.opener(PDF) === ME : null; } catch (e) { return null; } }
async function makeDefault() {
	if (HIDDEN) { fs.appendFileSync(path.join(app.getPath("userData"), "outside.log"), "make default\n"); return; }   /* tests never touch the real setting */
	showMain(); if (!mac) return defaultHelp(); const say = (message, detail) => dialog.showMessageBox(win, { type: "info", message, detail, buttons: ["OK"] });
	const YES = "A double-click on a PDF opens it here.\n\nIf one PDF still opens in another program, that file has its own setting: click it in Finder, press Cmd+I and choose MES PDF under \u201cOpen with\u201d.";
	if (isDefault()) return say("MES PDF already opens your PDFs", YES);
	if (C.strayApp(process.execPath)) return say("Move MES PDF to your Applications folder first", "It is running from the download. Quit it, drag MES PDF into Applications in Finder, open it from there and choose this again.");
	const err = await new Promise(r => { try { mac.makeOpener(PDF, r); } catch (e) { r(e.message); } });
	for (let i = 0; i < 10 && !err && !isDefault(); i++) await new Promise(r => setTimeout(r, 200));
	if (isDefault()) return say("Done: MES PDF now opens your PDFs", YES);
	return defaultHelp("Nothing was changed. ");
}
async function defaultHelp(first) {
	if (IS_WIN) {
		const r = await dialog.showMessageBox(win, { type: "info", message: "Open every PDF with MES PDF", buttons: ["Open Windows Settings", "Close"], defaultId: 0, cancelId: 1, noLink: true,
			detail: "Windows lets only you change this:\n\n1. In Settings › Apps › Default apps, pick MES PDF.\n2. Click .pdf, choose MES PDF and press Set default.\n\nOr: right-click any PDF › Open with › Choose another app › MES PDF › Always." });
		if (r.response === 0) shell.openExternal("ms-settings:defaultapps" + (process.windowsStore ? "" : "?registeredAppUser=MES%20PDF")); return;
	}
	await dialog.showMessageBox(win, { type: "info", message: "Open every PDF with MES PDF", buttons: ["OK"],
		detail: (first || "") + "You can do it in Finder:\n\n1. In Finder, click any PDF once and press Cmd+I (Get Info).\n2. Under “Open with”, choose MES PDF.\n3. Press “Change All…”, then “Continue”.\n\nFrom then on, a double-click on any PDF opens it here. (The box “Always Open With” in Finder's “Open With” list only changes that one PDF.) To go back, do the same and choose Preview." });
}

/* ---------- menu ---------- */
function buildMenu() {
	const c = id => () => send(id), sep = { type: "separator" }, t = [], list = rec().list.slice(0, 15), names = C.recentLabels(list);
	const recent = list.length ? list.map((x, i) => ({ label: names[i], click: () => openRecent(x.path).catch(e => console.error(e)) })).concat([sep, { label: "Clear This List", click: () => forgetRecent("") }]) : [{ label: rec().off ? "Not remembered (see the start screen)" : "No recent PDFs", enabled: false }];
	if (IS_MAC) t.push({ label: "MES PDF", submenu: [{ role: "about" }, { label: "Make MES PDF the Default…", click: makeDefault }, sep, { role: "services" }, sep, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, sep, { role: "quit" }] });
	t.push({ label: "File", submenu: [
		{ label: "New Blank PDF", accelerator: "CmdOrCtrl+N", click: () => { showMain(); sendMain("new"); } },
		{ label: "Open…", accelerator: "CmdOrCtrl+O", click: () => { showMain(); openDialog(); } }
	].concat([{ label: "Open Recent", submenu: recent }], [sep,
		{ id: "save", label: "Save", accelerator: "CmdOrCtrl+S", enabled: false, click: c("save") }, { id: "saveas", label: "Save As…", accelerator: "CmdOrCtrl+Alt+Shift+S", enabled: false, click: c("save-as") },
		{ id: "copyas", label: "Save a Copy, Flattened…", enabled: false, click: c("export") }, sep,
		{ id: "print", label: "Print…", accelerator: "CmdOrCtrl+P", enabled: false, click: c("print") },
		{ label: "Open on mes.fm…", click: () => { showMain(); sendMain("web"); } },
		{ id: "reveal", label: IS_MAC ? "Show in Finder" : "Show in Folder", enabled: false, click: () => { if (state.path) shell.showItemInFolder(state.path); } }, sep,
		{ id: "close", label: "Close Tab", accelerator: "CmdOrCtrl+W", click: () => { const f = BrowserWindow.getFocusedWindow(); if (f && f !== win) f.close(); else if (state.name) send("close-tab"); else if (win) win.close(); } }
	], IS_MAC ? [] : [sep, { label: "Exit", accelerator: "Ctrl+Q", click: () => app.quit() }]) });
	t.push({ label: "Edit", submenu: [{ label: "Undo", accelerator: "CmdOrCtrl+Z", click: c("undo") }, { label: "Redo", accelerator: IS_MAC ? "Cmd+Shift+Z" : "Ctrl+Y", click: c("redo") }, sep, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, sep, { label: "Find…", accelerator: "CmdOrCtrl+F", click: c("find") }] });
	t.push({ label: "View", submenu: [{ label: "Zoom In", accelerator: "CmdOrCtrl+=", click: c("zoom-in") }, { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: c("zoom-out") }, { label: "Fit Width", accelerator: "CmdOrCtrl+0", click: c("fit") }, sep,
		{ label: "Read Mode", click: c("read") }, { label: "Dark Pages", click: c("dark") }, { label: "Page List", click: c("pages") }, { label: "Bookmarks", click: c("bookmarks") }, { label: "Page List and Bookmarks on the Other Side", click: c("side") }, sep,
		{ label: "One View", accelerator: "CmdOrCtrl+1", click: c("split-1") }, { label: "Two Views, Side by Side", accelerator: "CmdOrCtrl+2", click: c("split-2h") }, { label: "Two Views, Stacked", accelerator: "CmdOrCtrl+3", click: c("split-2v") }, { label: "Four Views", accelerator: "CmdOrCtrl+4", click: c("split-4") },
		{ label: "Same PDF in a New Tab", click: () => sendMain("dup-tab") }, { label: "Same PDF in a New Window", accelerator: "CmdOrCtrl+Shift+N", click: () => sendMain("same") }, sep,
		{ label: "Next PDF", accelerator: "Ctrl+Tab", click: c("next-tab") }, { label: "Previous PDF", accelerator: "Ctrl+Shift+Tab", click: c("prev-tab") }, sep, { role: "togglefullscreen" }, { role: "toggleDevTools" }] });
	t.push({ label: "Tools", submenu: TOOLS.map(x => ({ label: x[1] + "…", click: () => openTool(ORIGIN + "/" + x[0] + ".html") })) });
	if (IS_MAC) t.push({ role: "windowMenu" });
	t.push({ role: "help", submenu: [{ label: "Make MES PDF the Default…", click: makeDefault }, ...(upd ? upd.menu() : []), { label: "MES PDF Website", click: () => shell.openExternal("https://mes.fm/pdf") }, { label: "Report a Problem", click: () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent("MES PDF desktop app " + app.getVersion())) }] });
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
