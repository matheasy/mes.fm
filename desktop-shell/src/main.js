/* The MES desktop shell (Electron): one program for every MES app that opens and saves files. What differs per app is in
 * apps/<id>/app.json (names, file types, menus) and apps/<id>/page.js (how the page's own functions are reached); the page itself is
 * the mes.fm page (www/, made by build-www.py). This file is what a web page can't do: opening files by double-click, saving into the
 * same file, native menus and dialogs, several windows, and asking before unsaved changes are lost. Works offline. */
"use strict";
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol, net, nativeTheme, screen, session, systemPreferences, desktopCapturer, powerSaveBlocker, globalShortcut, Tray, nativeImage } = require("electron");
const path = require("path"), fs = require("fs"), { pathToFileURL } = require("url");
const C = require("./core");

const IS_MAC = process.platform === "darwin", IS_WIN = process.platform === "win32", IS_STORE = !!(process.mas || process.windowsStore);
const HERE = path.join(__dirname, ".."), DEV = !app.isPackaged ? path.join(HERE, "out", process.env.MES_APP || "text") : HERE;
const CFG = JSON.parse(fs.readFileSync(path.join(DEV, "www", "app.json"), "utf8")), WWW = path.join(DEV, "www"), ORIGIN = "mes-app://" + CFG.id;
const NAME = CFG.name, HIDDEN = !!process.env.MES_DESK_HIDDEN, WHAT = CFG.plural || "documents";
const BUNDLE = CFG.docs === "bundle";   /* many tools in one program (app-bundles/): pages of its own, no files */
app.setName(NAME);
if (process.env.MES_DESK_DATA) app.setPath("userData", process.env.MES_DESK_DATA);   /* tests */
else if (!app.isPackaged) app.setPath("userData", path.join(app.getPath("appData"), NAME + " (dev)"));

protocol.registerSchemesAsPrivileged([{ scheme: "mes-app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
/* every native question; the tests answer it from a file (one button number per question) and read what was asked */
function box(w, o) {
	if (!o) { o = w; w = undefined; }
	if (HIDDEN) { const d = app.getPath("userData"), f = path.join(d, "answers.json"); fs.appendFileSync(path.join(d, "asked.log"), JSON.stringify(o) + "\n"); let a = []; try { a = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {} const n = a.shift(); fs.writeFileSync(f, JSON.stringify(a)); return Promise.resolve({ response: n === undefined ? (o.cancelId || 0) : n }); }
	return w ? dialog.showMessageBox(w, o) : dialog.showMessageBox(o);
}
if (CFG.fastGpu) app.commandLine.appendSwitch("force_high_performance_gpu");   /* laptops with two graphics chips: the strong one */
let quitting = false, wins = [], early = C.filesFromArgv(process.argv.slice(app.isPackaged ? 0 : 1), process.cwd(), CFG);
/* App Store version: after a crash a leftover lock in the sandbox's temporary folder makes the first try fail (and removes it): ask once more */
let lock = app.requestSingleInstanceLock({ files: early });
if (!lock && process.mas && !fs.existsSync(path.join(app.getPath("temp"), "S"))) lock = app.requestSingleInstanceLock({ files: early });
if (!lock) app.exit(0);
app.on("second-instance", (e, argv, cwd, data) => { const f = (data && data.files) || C.filesFromArgv(argv, cwd, CFG); if (f.length) openPaths(f); else if (CFG.docs === "windows") newWindow(); showMain(); });
app.on("open-file", (e, p) => { e.preventDefault(); if (app.isReady()) { openPaths([p]); showMain(); } else early.push(p); });

/* ---------- small settings file (window place, look, recent files, files the page may open again) ---------- */
const FILE = () => path.join(app.getPath("userData"), "desktop.json"), SAVING = () => path.join(app.getPath("userData"), "saving");
let S = { theme: "system", bounds: null, recent: [], grants: [] }, setT = null;
function loadSettings() { try { S = Object.assign(S, JSON.parse(fs.readFileSync(FILE(), "utf8"))); } catch (e) {} if (!Array.isArray(S.recent)) S.recent = []; if (!Array.isArray(S.grants)) S.grants = []; }
function saveSettings(now) { clearTimeout(setT); const go = () => { try { fs.writeFileSync(FILE() + ".new", JSON.stringify(S)); fs.renameSync(FILE() + ".new", FILE()); } catch (e) {} }; if (now) go(); else setT = setTimeout(go, 300); }

/* ---------- which files the page may touch: only those the person opened, picked or dropped (now or in an earlier session) ---------- */
const key = p => C.pathKey(p, process.platform), allowed = new Map();
function remember(p, kind, bm) {
	const k = key(p), old = S.grants.find(g => g.k === k); S.grants = [{ k, p, d: kind === "dir" ? 1 : undefined, bm: bm || (old && old.bm) || undefined }].concat(S.grants.filter(g => g.k !== k)).slice(0, CFG.bigFiles ? 3000 : 300);
	allowed.set(k, { file: p, dir: kind === "dir" }); saveSettings();
}
function allow(p, bm) { if (typeof p !== "string" || !path.isAbsolute(p)) return false; let st; try { st = fs.statSync(p); } catch (e) { return false; } if (!st.isFile()) return false; remember(p, "file", bm); return true; }
function known(p, dir) {
	const k = key(p); let a = allowed.get(k);
	if (!a) {
		const g = S.grants.find(x => x.k === k); if (g) { if (g.bm && process.mas) { try { app.startAccessingSecurityScopedResource(g.bm); } catch (e) {} } allowed.set(k, a = { file: g.p, dir: !!g.d }); }
	}
	if (!a) {   /* a file inside a folder the person picked (daily backups, recordings) */
		for (const g of S.grants) if (g.d && k.startsWith(g.k + (IS_WIN ? "\\" : "/")) && path.normalize(p) === p) { known(g.p, true); a = { file: p, dir }; break; }
	}
	if (!a || (dir && !a.dir)) throw Object.assign(new Error("That file was not opened here."), { deskName: "NotAllowedError" }); return a;
}
function addRecent(p) {
	if (CFG.vault && !/\.meskeys$/i.test(p)) return;   /* files with keys in them are never written into a list */
	const g = S.grants.find(x => x.k === key(p)); S.recent = C.pushRecent(S.recent, { path: p, bm: g && g.bm }, process.platform); saveSettings();
	if (!process.mas && !HIDDEN) { try { app.addRecentDocument(p); } catch (e) {} } rebuildMenu();
}

/* ---------- windows ---------- */
const recOf = w => wins.find(r => r.win === w), front = () => recOf(BrowserWindow.getFocusedWindow()) || wins[wins.length - 1] || null;
function guard(w) {   /* links open in the normal browser; only the app's own pages load here */
	w.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
	w.webContents.on("will-navigate", (e, url) => { if (BUNDLE && url.startsWith(ORIGIN + "/") && CFG.tools.concat("").includes(new URL(url).pathname.slice(1).replace(/\/?(index\.html)?$/, ""))) return; if (url === ORIGIN + "/index.html" || url === ORIGIN + "/") return; e.preventDefault(); outside(url); });
}
function outside(url) {
	if (url.startsWith(ORIGIN + "/")) url = "https://mes.fm/" + url.slice(ORIGIN.length + 1).replace(/^index\.html/, "");
	if (!/^(https?|mailto|tel):/i.test(url)) return;
	if (HIDDEN) { fs.appendFileSync(path.join(app.getPath("userData"), "outside.log"), url + "\n"); return; } shell.openExternal(url);
}
/* the right-click menu of a text. Electron has none of its own: words were underlined and nothing could be done about it.
   A page that shows its own menu (preventDefault) never gets here */
function textMenu(win, p) {
	const wc = win.webContents, t = [], add = (label, click, more) => t.push(Object.assign({ label, click }, more)), f = p.editFlags || {}, sel = (p.selectionText || "").trim();
	if (p.isEditable && p.misspelledWord) {
		p.dictionarySuggestions.slice(0, 6).forEach(w => add(w, () => wc.replaceMisspelling(w))); if (!p.dictionarySuggestions.length) add("No Suggestions", null, { enabled: false });
		t.push(SEP); add("Add “" + p.misspelledWord + "” to the Dictionary", () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord)); t.push(SEP);
	}
	if (IS_MAC && sel && sel.length < 60) { add("Look Up “" + (sel.length > 24 ? sel.slice(0, 23) + "…" : sel) + "”", () => wc.showDefinitionForSelection()); t.push(SEP); }
	if (p.isEditable) add("Cut", () => wc.cut(), { enabled: !!f.canCut });
	if (p.isEditable || sel) add("Copy", () => wc.copy(), { enabled: !!f.canCopy });
	if (p.isEditable) { add("Paste", () => wc.paste(), { enabled: !!f.canPaste }); add("Paste as Plain Text", () => wc.pasteAndMatchStyle(), { enabled: !!f.canPaste }); add("Select All", () => wc.selectAll()); }
	if (p.isEditable && CFG.spellcheck) { t.push(SEP); add("Underline Unknown Words", () => { S.spellOff = !S.spellOff; saveSettings(); wc.session.setSpellCheckerEnabled(!S.spellOff); }, { type: "checkbox", checked: !S.spellOff }); }
	return t;
}
/* place = {slug, bounds}: a bundle's tool in a window at a given place (beside(), below) */
function newWindow(files, place) {
	const base = C.fitBounds(S.bounds, screen.getAllDisplays().map(d => d.workArea)), prev = front(), size = CFG.window || { width: 1280, height: 860 }, b = Object.assign({}, size, base || {});
	if (prev && prev.win && !prev.win.isDestroyed()) { const q = prev.win.getNormalBounds(); Object.assign(b, { x: q.x + 26, y: q.y + 26, width: q.width, height: q.height }); }
	if (place && place.bounds) Object.assign(b, place.bounds);
	const win = new BrowserWindow(Object.assign(b, { minWidth: 520, minHeight: 420, show: false, title: NAME, backgroundColor: nativeTheme.shouldUseDarkColors ? "#1b1f24" : "#ffffff", icon: path.join(WWW, "icon.png"), tabbingIdentifier: CFG.docs === "windows" ? CFG.id : undefined,
		webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, spellcheck: !!CFG.spellcheck, backgroundThrottling: !HIDDEN && !CFG.steady } }));
	const r = { win, ready: false, closeOk: false, asking: false, queue: files || [], state: { name: "", path: "", dirty: false, empty: true, unsaved: [] } };
	if (UPD_UI) win.webContents.on("dom-ready", () => win.webContents.executeJavaScript(UPD_UI).catch(() => { }));
	wins.push(r); guard(win); win.loadURL(ORIGIN + (place && place.slug ? "/" + place.slug : "") + "/index.html" + (place && place.page ? "?page=" + encodeURIComponent(place.page) : ""));
	win.once("ready-to-show", () => {
		if (HIDDEN || (TRAY && TRAY.quiet())) return;
		if (IS_MAC && CFG.docs === "windows" && prev && prev.win && !prev.win.isDestroyed() && prev.win.isVisible()) { prev.win.addTabbedWindow(win); win.focus(); } else win.show();
	});
	win.webContents.on("context-menu", (e, p) => {
		const t = textMenu(win, p); if (!t.length) return;
		if (HIDDEN) { fs.appendFileSync(path.join(app.getPath("userData"), "menu.log"), JSON.stringify(t.map(x => x.label || "-")) + "\n"); const f = path.join(app.getPath("userData"), "menu-pick"); if (fs.existsSync(f)) { const w = fs.readFileSync(f, "utf8"); fs.unlinkSync(f); const m = t.find(x => x.label === w); if (m) m.click(); } return; }
		Menu.buildFromTemplate(t).popup({ window: win });
	});
	win.webContents.on("will-prevent-unload", e => e.preventDefault());   /* the shell has asked already: a page must not keep the window open without a word */
	win.on("page-title-updated", e => e.preventDefault());
	win.on("focus", () => syncMenu(r));
	win.on("close", e => {
		if (!win.isMinimized() && !win.isFullScreen()) { S.bounds = win.getNormalBounds(); saveSettings(true); }
		if (r.closeOk) return;
		if (TRAY && !quitting && TRAY.closing(r)) { e.preventDefault(); return; }
		if (!r.ready) return;
		e.preventDefault(); askClose(r);
	});
	if (TRAY) ["show", "hide", "minimize", "restore"].forEach(x => win.on(x, () => TRAY.away()));
	win.on("closed", () => { [...outs].forEach(x => { if (x[1].r === r) dropOut(x[0]); }); wins = wins.filter(x => x !== r); if (RK.r === r) { RK.r = null; recKeys(); } if (RS.r === r) { RS.r = null; RS.s = ""; if (RS.tray) { RS.tray.destroy(); RS.tray = null; } if (IS_MAC && !HIDDEN && app.dock) app.dock.setBadge(""); } rebuildMenu(); });
	win.webContents.on("render-process-gone", (e, d) => {
		if (d.reason === "clean-exit" || win.isDestroyed()) return; [...outs].forEach(x => { if (x[1].r === r) dropOut(x[0]); }); r.ready = false; r.state.unsaved = [];
		box(win, { type: "error", message: NAME + " ran into a problem and has to start again", detail: "Your files on disk are as you last saved them." }).then(() => { if (!win.isDestroyed()) win.reload(); });
	});
	return r;
}
/* a bundle with "menu" in its app.json (MES Math): windows next to each other, as many as the screen has room for in columns, then rows */
function tile(list) {
	const wa = screen.getDisplayMatching(list[0].win.getBounds()).workArea, n = list.length, cols = Math.max(1, Math.min(n, Math.floor(wa.width / 520))), rows = Math.ceil(n / cols), h = Math.floor(wa.height / rows);
	if (h < 420) return;   /* more windows than fit: they stay as they are */
	list.forEach((r, i) => { const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols, w = Math.floor(wa.width / inRow); if (r.win.isFullScreen()) return; if (r.win.isMaximized()) r.win.unmaximize(); if (r.win.isMinimized()) r.win.restore(); r.win.setBounds({ x: wa.x + (i % cols) * w, y: wa.y + row * h, width: w, height: h }); });
}
function beside(r, slug) {
	if (!BUNDLE || !CFG.tools.includes(slug)) return false;
	const nw = newWindow([], { slug }), list = wins.filter(x => !x.win.isMinimized() && x !== r && x !== nw); if (list.length > 2) list.length = 0;
	if (r && !r.win.isFullScreen()) tile([r].concat(list, nw)); return true;
}
async function askClose(r) {
	if (r.asking) return; r.asking = true;
	try {
		/* the page may still hold a change it has not told about (typing, a pending auto-save): ask it first */
		const now = await ask(r, "before-close"); if (now && now.stay) return stayOpen(); if (now && now.unsaved) r.state.unsaved = now.unsaved;
		const q = C.closeQuestion(r.state.unsaved, WHAT); if (!q) { r.closeOk = true; return finishClose(r); }
		if (r.win.isMinimized()) r.win.restore(); if (!HIDDEN) r.win.show();
		const a = await box(r.win, { type: "warning", message: q.message, detail: q.detail, buttons: q.buttons, defaultId: 0, cancelId: 1, noLink: true });
		if (a.response === 1) return stayOpen();
		if (a.response === 0) { const s = await ask(r, "save-all", 600000); if (!s || !s.ok) return stayOpen(); }
		else await ask(r, "discard");
		r.closeOk = true; finishClose(r);
	} finally { r.asking = false; }
}
function stayOpen() { quitting = false; if (upd) upd.held(); }
function finishClose(r) { const q = quitting; if (!r.win.isDestroyed()) r.win.close(); if (q) setImmediate(() => app.quit()); }
function showMain() {
	if (!wins.length) { newWindow(); return; } if (HIDDEN) return;
	const w = (front() || wins[0]).win; if (w.isMinimized()) w.restore(); w.show(); w.focus();
}
/* a question to the page that it answers (desk:answer), or null after a while */
let askN = 0; const waits = new Map();
function ask(r, what, ms) {
	if (!r.ready || r.win.isDestroyed()) return Promise.resolve(null);
	return new Promise(res => {
		const id = ++askN; let t = null; const w = { r, hold: 0, arm: () => { clearTimeout(t); if (!w.hold) t = setTimeout(() => { waits.delete(id); res(null); }, ms || 8000); }, done: v => { clearTimeout(t); waits.delete(id); res(v); } };
		waits.set(id, w); w.arm(); r.win.webContents.send("desk:ask", id, what);
	});
}
/* while the page's own question to the person is on the screen, the clock of ask() stands still */
async function held(r, fn) { const l = [...waits.values()].filter(w => w.r === r); l.forEach(w => { w.hold++; w.arm(); }); try { return await fn(); } finally { l.forEach(w => { w.hold--; w.arm(); }); } }
ipcMain.on("desk:answer", (e, id, v) => { const w = waits.get(id); if (w && w.r.win.webContents === e.sender) w.done(v); });

function openPaths(list) {
	const ok = [], bad = [];
	(list || []).forEach(p => (allow(p) ? ok : bad).push(p));
	if (!app.isReady()) { early = early.concat(ok); return; }
	ok.forEach(p => {
		addRecent(p);
		const open = wins.find(r => (r.state.paths || []).some(x => same(x, p)) || r.queue.some(x => same(x, p)));
		if (open) { if (!open.queue.some(x => same(x, p))) open.win.webContents.send("desk:open", [p]); if (!HIDDEN) { open.win.show(); open.win.focus(); } return; }
		let r = CFG.docs === "windows" ? wins.find(x => (x.state.empty || x.state.blank) && !x.queue.length && !x.closeOk) : wins[0];
		if (!r) { newWindow([p]); return; }
		r.queue.push(p); r.state.empty = r.state.blank = false; flush(r);
	});
	if (bad.length) box({ type: "warning", message: "Could not open " + bad.map(p => path.basename(p)).join(", "), detail: "The file is not there any more, or it can't be read." });
}
function flush(r) { if (!r.ready || !r.queue.length) return; const q = r.queue; r.queue = []; r.win.webContents.send("desk:open", q); }
function same(a, b) { if (!a || !b) return false; if (key(a) === key(b)) return true; try { const x = fs.statSync(a), y = fs.statSync(b); return !!x.ino && x.ino === y.ino && x.dev === y.dev; } catch (e) { return false; } }

/* ---------- what the page asks for ---------- */
function on(ch, fn) {
	ipcMain.handle("desk:" + ch, async (e, ...a) => {
		const r = wins.find(x => x.win.webContents === e.sender);
		if (!r || !e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN + "/")) return { error: "not allowed" };
		try { return { value: await fn(r, ...a) }; } catch (er) { return { error: C.friendly(er, typeof a[0] === "string" ? path.basename(a[0]) : ""), name: er.deskName || C.domName(er) }; }
	});
}
const info = (p, st) => ({ path: p, name: path.basename(p), size: st.size, mtime: Math.floor(st.mtimeMs) });
on("ready", r => { r.ready = true; r.win.webContents.send("desk:look", S.theme); flush(r); if (r.fresh) { r.fresh = false; r.win.webContents.send("desk:cmd", "new"); } });
on("grant", (r, p) => C.canOpen(CFG, p) && allow(p));
on("stat", async (r, p) => { const a = known(p); return info(a.file, await fs.promises.stat(a.file)); });
on("read", async (r, p) => { const a = known(p), st = await fs.promises.stat(a.file), b = await fs.promises.readFile(a.file); return Object.assign(info(a.file, st), { bytes: new Uint8Array(b.buffer, b.byteOffset, b.byteLength) }); });
on("write", async (r, p, bytes) => { const a = known(p); await C.writeSafely(fs.promises, a.file, bytes, SAVING()); return info(a.file, await fs.promises.stat(a.file)); });
/* a few bytes behind a video that must still have exactly this size (the sections of a recording): the video itself is never rewritten */
on("append", async (r, p, size, bytes) => {
	const f = known(p).file; if (!/\.(mp4|m4v|mov|webm)$/i.test(f) || !(bytes instanceof Uint8Array) || bytes.length > 4194304) throw new Error("not a recording");
	const h = await fs.promises.open(f, "r+"); try { if ((await h.stat()).size !== size) return false; try { await h.write(bytes, 0, bytes.length, size); await h.sync(); } catch (e) { await h.truncate(size).catch(() => {}); throw e; } return (await h.stat()).size === size + bytes.length; } finally { await h.close(); }
});
/* a recording in MES Video Editor ("app"), else that program's page and the file shown in its folder ("web") */
on("video", async (r, p) => {
	const O = require("./ours"), f = known(p).file, at = HIDDEN ? "" : await O.find("MES Video Editor"); if (HIDDEN) return fs.existsSync(path.join(app.getPath("userData"), "video-app")) ? "app" : "web";
	if (at && await O.open(at, "fm.mes.video", f)) return "app"; shell.showItemInFolder(f); outside("https://mes.fm/desktop-apps#video"); return "web";
});
on("opened", (r, p) => { known(p); addRecent(p); });
on("grantDir", (r, p) => { if (typeof p !== "string" || !path.isAbsolute(p)) return null; try { if (!fs.statSync(p).isDirectory()) return null; } catch (e) { return null; } remember(p, "dir"); return { path: p, name: path.basename(p) }; });   /* a folder dropped on the window */
on("same", (r, a, b) => same(a, b));
/* the start screen's "Recent files": the same list as File > Open Recent. forgetRecent(path) takes one off, forgetRecent() all */
on("recent", () => S.recent.slice(0, 20).map(x => ({ path: x.path, name: path.basename(x.path), dir: path.dirname(x.path).replace(app.getPath("home"), "~") })));
on("forgetRecent", (r, p) => { S.recent = p ? S.recent.filter(x => !same(x.path, p)) : []; if (!p) app.clearRecentDocuments(); saveSettings(); Menu.setApplicationMenu(buildMenu()); return true; });
on("which", (r, p) => (r.state.paths || []).find(x => same(x, p)) || p);   // the way an open file is already called in this window (accents, capitals, links)
on("saveAs", async (r, name, near, only) => {   /* only = an export: just the kind of file it is */
	const def = C.safeName(name, CFG.defExt), filters = C.saveFilters(CFG, def, only); let dir = "";
	if (near) { try { dir = path.dirname(known(near).file); } catch (e) {} }
	const t = process.env.MES_DESK_SAVE, q = t ? { filePath: fs.existsSync(t) && fs.statSync(t).isDirectory() ? path.join(t, def) : t } : await dialog.showSaveDialog(r.win, { defaultPath: path.join(dir || app.getPath("documents"), def), filters, securityScopedBookmarks: !!process.mas });
	if (q.canceled || !q.filePath) return null;
	let f = q.filePath; if (!C.extOf(f) && C.extOf(def)) f += "." + C.extOf(def);
	if (IS_WIN && C.reserved(path.basename(f))) throw new Error("Windows does not allow the name " + path.basename(f) + ".");
	let fresh = false; try { fs.statSync(f); } catch (e) { fresh = true; }
	remember(f, "file", q.bookmark); return { path: f, name: path.basename(f), fresh };
});
on("open", r => openDialog(r));
on("openPath", (r, p) => { known(p); openPaths([p]); });   /* a dropped file: a window or tab of its own, like a double-click */
on("pickOpen", async (r, multiple) => {
	const q = await dialog.showOpenDialog(r.win, { properties: ["openFile"].concat(multiple ? ["multiSelections"] : []), filters: openFilters(), securityScopedBookmarks: !!process.mas });
	return q.canceled ? null : q.filePaths.filter((p, i) => allow(p, (q.bookmarks || [])[i])).map(p => ({ path: p, name: path.basename(p) }));
});
on("pickDir", async r => {
	const q = process.env.MES_DESK_DIR ? { filePaths: [process.env.MES_DESK_DIR] } : await dialog.showOpenDialog(r.win, { properties: ["openDirectory", "createDirectory"], securityScopedBookmarks: !!process.mas });
	if (q.canceled || !q.filePaths.length) return null; remember(q.filePaths[0], "dir", (q.bookmarks || [])[0]); return { path: q.filePaths[0], name: path.basename(q.filePaths[0]) };
});
on("child", async (r, dir, name, kind, create) => {   /* a file or folder inside a picked folder */
	/* a new name must be a good one; a file that is there already may be called anything (.DS_Store, two spaces) as long as it is in this folder */
	const d = known(dir, true).file, n = String(name); if (create ? C.safeName(n) !== n : !C.plainName(n)) throw Object.assign(new Error("That name can't be used."), { deskName: "TypeError" });
	const p = path.join(d, n); let st = null; try { st = fs.statSync(p); } catch (e) { if (e.code !== "ENOENT" || !create) throw e; }
	if (!st) { if (kind === "dir") await fs.promises.mkdir(p); else await (await fs.promises.open(p, "a")).close(); }
	else if (st.isDirectory() !== (kind === "dir")) throw Object.assign(new Error(name + " is not a " + (kind === "dir" ? "folder" : "file") + "."), { deskName: "TypeMismatchError" });
	return { path: p, name: n };
});
on("list", async (r, dir) => (await fs.promises.readdir(known(dir, true).file, { withFileTypes: true })).filter(x => x.isFile() || x.isDirectory()).map(x => ({ name: x.name, dir: x.isDirectory() })));
on("remove", async (r, dir, name) => { const d = known(dir, true).file, p = path.join(d, String(name)); if (!C.plainName(name) || path.dirname(p) !== d) throw new Error("not allowed"); await shell.trashItem(p); });
on("ask", (r, o) => held(r, async () => (await box(r.win, { type: o.type || "question", message: String(o.message || ""), detail: String(o.detail || ""), buttons: (o.buttons || ["OK"]).map(String), defaultId: o.def || 0, cancelId: o.cancel === undefined ? (o.buttons || ["OK"]).length - 1 : o.cancel, noLink: true })).response));
on("pdf", async (r, name, o) => {   /* what printing would give, as a PDF file */
	r.win.setBackgroundColor("#ffffff");   /* else the paper's margins get the window's dark colour */
	let b; try { b = await r.win.webContents.printToPDF(Object.assign({ printBackground: true, preferCSSPageSize: true }, o && o.landscape ? { landscape: true } : {})); } finally { r.win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#1b1f24" : "#ffffff"); }
	const q = process.env.MES_DESK_PDF ? { filePath: process.env.MES_DESK_PDF } : await dialog.showSaveDialog(r.win, { defaultPath: path.join(app.getPath("documents"), C.safeName(String(name || "").replace(/\.[a-z0-9]+$/i, "") + ".pdf", "pdf")), filters: [{ name: "PDF document", extensions: ["pdf"] }] });
	if (q.canceled || !q.filePath) return null; await C.writeSafely(fs.promises, q.filePath, b, SAVING()); return path.basename(q.filePath);
});
on("help", r => defaultHelp(r));
/* MES Notes: a second window that shows this page (the windows keep each other in step, like two tabs of the web page) */
on("newPage", (r, id) => { if (CFG.docs !== "library" || !/^[\w-]{1,80}$/.test(String(id || ""))) return false; newWindow([], { page: String(id) }); return true; });
on("beside", (r, slug) => beside(r, String(slug)));
on("window", (r, fresh) => { newWindow().fresh = !!fresh; });
/* a picture pasted from a website: the page itself can't fetch it (other sites don't allow that), the program can */
on("image", async (r, u) => {
	if (!CFG.network) throw new Error("This program does not use the internet."); u = new URL(String(u));
	if (u.protocol !== "https:" || /^(localhost|\[|\d+(\.\d+){3}$)|\.(local|internal|lan|home)$/i.test(u.hostname) || !u.hostname.includes(".")) throw new Error("That address can't be used.");
	const x = await net.fetch(u.href, { credentials: "omit", signal: AbortSignal.timeout(30000) }), t = x.headers.get("content-type") || ""; if (!x.ok || !/^image\//i.test(t) || +(x.headers.get("content-length") || 0) > 4e7) throw new Error("No picture there.");
	const b = await x.arrayBuffer(); if (b.byteLength > 4e7) throw new Error("That picture is too big."); return { bytes: new Uint8Array(b), type: t };
});
/* "api" in app.json: the services of mes.fm a page of the program may ask (/api/<name>...); the page is not on mes.fm, so the program asks for it */
on("api", async (r, p) => {
	p = String(p); const name = (/^[a-z-]+(?=\?|$)/.exec(p) || [""])[0]; if (!(CFG.api || []).includes(name)) throw new Error("This program does not use that service.");
	const x = await net.fetch("https://mes.fm/api/" + p, { credentials: "omit", signal: AbortSignal.timeout(30000) }), b = await x.arrayBuffer(); if (b.byteLength > 4e7) throw new Error("That is too big."); return { status: x.status, type: x.headers.get("content-type") || "", bytes: new Uint8Array(b) };
});
/* "report" in app.json: the app name api/bug-report.js knows. "Report this result" sends the reason and the note, never the picture; only this one address.
   The server tells our programs from other websites by the origin the phone apps use. */
on("report", async (r, o) => {
	if (!CFG.report) throw new Error("This program has no reports."); o = o || {};
	if (HIDDEN && process.env.MES_DESK_REPORT) { fs.writeFileSync(process.env.MES_DESK_REPORT, JSON.stringify(o)); return true; }   /* the tests send nothing */
	const x = await net.fetch("https://mes.fm/api/bug-report", { method: "POST", credentials: "omit", signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json", Origin: "https://localhost" },
		body: JSON.stringify({ kind: "content", app: CFG.report, reason: String(o.reason || "other"), what: String(o.what || "").slice(0, 1000), t: +o.t || 0, hp: String(o.hp || "") }) });
	const j = await x.json().catch(() => ({})); if (!x.ok) throw new Error(j.error || "error " + x.status); return true;
});
/* ---------- big files ("bigFiles" in app.json): the page gets real files that stay on the disk, and writes long ones piece by piece ---------- */
const fsp = fs.promises, files1 = new Map();
/* puts files of the disk into an <input type=file> of the page: the only way to give a page a File that is not read into memory */
function setFiles(r, sel, list) {
	const wc = r.win.webContents, go = async () => {
		const d = wc.debugger, had = d.isAttached(); if (!had) d.attach("1.3");
		try { const o = await d.sendCommand("Runtime.evaluate", { expression: "document.querySelector(" + JSON.stringify(sel) + ")" }); if (!o.result || !o.result.objectId) throw new Error("no place for the file"); await d.sendCommand("DOM.setFileInputFiles", { files: list, objectId: o.result.objectId }); }
		finally { if (!had) try { d.detach(); } catch (e) {} }
	}, q = (files1.get(wc.id) || Promise.resolve()).then(go, go); files1.set(wc.id, q); return q;
}
on("file", async (r, p, sel) => { const a = known(p), st = await fsp.stat(a.file); await setFiles(r, sel, [a.file]); return info(a.file, st); });
on("info", async (r, p) => { const a = known(p); return info(a.file, await fsp.stat(a.file)); });
/* a file dialog for an <input type=file> (the browser's own gives no lasting permission in the App Store version) */
on("fill", async (r, sel, multiple, exts, name) => {
	const t = path.join(app.getPath("userData"), "pick.json"), all = (exts || []).filter(x => /^[a-z0-9]+$/.test(x));
	const q = HIDDEN ? { filePaths: JSON.parse(fs.readFileSync(t, "utf8")) } : await dialog.showOpenDialog(r.win, { properties: ["openFile"].concat(multiple ? ["multiSelections"] : []), filters: [{ name: String(name || CFG.openName || "Files"), extensions: all.length ? all : C.allExts(CFG) }], securityScopedBookmarks: !!process.mas });
	const l = q.canceled ? [] : q.filePaths.filter((p, i) => allow(p, (q.bookmarks || [])[i])); if (l.length) await setFiles(r, sel, l); return l.length;
});
/* may this file be opened again after a restart? (a file dropped on the App Store version may not: the page then keeps a copy) */
on("keep", (r, p) => { if (!C.canOpen(CFG, p)) return false; const k = key(p), g = S.grants.find(x => x.k === k || (x.d && x.bm && k.startsWith(x.k + "/"))); if (process.mas) return !!(g && g.bm); return allow(p); });
/* a video named in a project file: where it was, else beside the project (both moved together). Only kinds of file this program opens */
on("find", (r, ref, proj) => {
	const p = ref && String(ref.path || ""), n = path.basename(p.replace(/\\/g, "/")), dir = proj ? path.dirname(known(proj).file) : "", rel = ref && ref.rel ? String(ref.rel) : "";
	for (const f of [p, dir && rel && path.join(dir, rel), dir && n && path.join(dir, n)]) {
		if (!f || !path.isAbsolute(f) || !C.canOpen(CFG, f)) continue; try { known(f); } catch (e) { if (process.mas && !fs.existsSync(f)) continue; } if (allow(f)) return f;
	}
	return null;
});
const outs = new Map(); let outN = 0;
on("wopen", async (r, p) => {   /* beside the target first, so a stopped export never replaces a good file; the App Store version may only write the chosen file itself */
	const a = known(p); let part = path.join(path.dirname(a.file), "." + path.basename(a.file) + ".part"), fh = null; if (!process.mas || CFG.recorder) try { fh = await fsp.open(part, "w"); } catch (e) {} if (!fh) { part = null; fh = await fsp.open(a.file, "w"); }
	outs.set(++outN, { r, fh, part, file: a.file }); return outN;
});
const outOf = (r, id) => { const o = outs.get(id); if (!o || o.r !== r) throw new Error("not open"); return o; };
on("wwrite", async (r, id, pos, bytes) => { const o = outOf(r, id), b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength); let n = 0; while (n < b.length) n += (await o.fh.write(b, n, b.length - n, pos + n)).bytesWritten; });
on("wclose", async (r, id) => { const o = outOf(r, id); outs.delete(id); await o.fh.close(); if (o.part) try { await fsp.rename(o.part, o.file); } catch (e) { await fsp.rm(o.part, { force: true }).catch(() => {}); throw e; } return info(o.file, await fsp.stat(o.file)); });
async function dropOut(id) { const o = outs.get(id); if (!o) return; outs.delete(id); await o.fh.close().catch(() => {});
	if (CFG.recorder && o.part) try { if (!(await fsp.stat(o.file)).size) { await fsp.rename(o.part, o.file); return; } } catch (e) {}   /* a recording that was cut short is still a recording */
	await fsp.rm(o.part || o.file, { force: true }).catch(() => {}); }
on("wabort", (r, id) => { outOf(r, id); return dropOut(id); });
on("reveal", (r, p) => { known(p); if (HIDDEN) return; shell.showItemInFolder(p); });
/* a long job: shown on the program's icon; the computer stays awake and the page works at full speed behind other windows */
let awake = null;
on("progress", (r, f) => {
	const busy = f >= 0 && f < 1; r.win.setProgressBar(busy ? Math.max(0.001, f) : -1); if (!HIDDEN) r.win.webContents.setBackgroundThrottling(!busy);
	if (busy && awake === null) awake = powerSaveBlocker.start("prevent-app-suspension"); else if (!busy && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
});
on("close", r => { setImmediate(() => { if (!r.win.isDestroyed()) r.win.close(); }); });   /* window.close() itself would skip the question about unsaved work */
on("look", (r, v) => setLook(v));
on("full", r => fullScreen(r));
/* recording keys (F4 = pause ...) while another program is in front: the page says which keys while a recording runs, [{k: "F4", c: "pause"}], and [] when it ends.
   They are taken from the computer only while no window of ours is in front (there the page hears them itself). Plain letters are never taken: they would stop working for typing */
const RK = { r: null, l: [], on: [], t: null };
function accel(k) {
	const m = /^((?:(?:Ctrl|Alt|Shift|Cmd)\+)*)(.+)$/.exec(String(k || "")); if (!m || !/^F\d{1,2}$/.test(m[2]) && !/Ctrl|Alt|Cmd/.test(m[1])) return "";
	const key = { "+": "Plus", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Enter: "Return" }[m[2]] || m[2]; if (!/^[\x20-\x7e]+$/.test(key)) return "";
	return m[1].replace("Ctrl", "Control").replace("Cmd", IS_MAC ? "Command" : "Super") + key;
}
function recKeys() {
	clearTimeout(RK.t); RK.t = setTimeout(() => {
		RK.on.splice(0).forEach(a => globalShortcut.unregister(a)); if (!RK.r || RK.r.win.isDestroyed() || BrowserWindow.getFocusedWindow() || HIDDEN && !process.env.MES_DESK_FULL) return;
		RK.l.forEach(x => { const a = accel(x.k); try { if (a && globalShortcut.register(a, () => { if (RK.r && !RK.r.win.isDestroyed()) RK.r.win.webContents.send("desk:cmd", "reckey-" + x.c); })) RK.on.push(a); } catch (e) { /* a key the system does not know */ } });
	}, 60);
}
app.on("browser-window-focus", recKeys); app.on("browser-window-blur", recKeys);
on("recKeys", (r, l) => {
	l = (Array.isArray(l) ? l : []).filter(x => x && /^(pause|section|stop|restart|shot)$/.test(x.c) && accel(x.k)).slice(0, 5); if (!l.length && RK.r !== r) return [];
	RK.r = l.length ? r : null; RK.l = l; recKeys(); return l.map(x => accel(x.k));
});
/* a recording is seen from every program: menu bar (Mac: red REC or PAUSED with the time, and its menu), Dock badge / Windows taskbar button (red, yellow when paused), window title */
const RS = { r: null, s: "", t: "", tray: null };
const setTitle = r => r.win.setTitle((RS.r === r && RS.s ? recMark() + " " + recWord() + " – " : "") + ((TRAY && TRAY.winTitle()) || C.windowTitle(r.state, NAME)));
const recWord = () => RS.s === "rec" ? "REC" : RS.s === "paused" ? "PAUSED" : "", recMark = () => RS.s === "rec" ? "🔴" : "⏸";
on("recState", (r, s, t) => {
	s = s === "rec" || s === "paused" ? s : ""; if (!s && RS.r !== r) return null; const was = RS.s; RS.r = s ? r : null; RS.s = s; RS.t = String(t || "").replace(/[^\d:]/g, "").slice(0, 9);
	const w = r.win, bar = s ? recMark() + " " + recWord() + " " + RS.t : ""; if (was !== s) setTitle(r);
	if (!HIDDEN) {
		if (IS_MAC) {
			if (s && !RS.tray) { RS.tray = new Tray(nativeImage.createEmpty()); RS.tray.setToolTip(NAME); }
			if (s) RS.tray.setTitle(bar, { fontType: "monospacedDigit" }); else if (RS.tray) { RS.tray.destroy(); RS.tray = null; }
			if (was !== s && app.dock) app.dock.setBadge(recWord());
			if (s && was !== s) { const c = (label, cmd) => ({ label, click: () => { if (RS.r && !RS.r.win.isDestroyed()) RS.r.win.webContents.send("desk:cmd", cmd); } }); RS.tray.setContextMenu(Menu.buildFromTemplate([c(s === "paused" ? "Go On Recording" : "Pause", "rec-pause"), c("New Section", "rec-section"), c("Stop Recording", "rec-stop"), SEP, { label: "Show " + NAME, click: () => { if (RS.r && !RS.r.win.isDestroyed()) { RS.r.win.show(); RS.r.win.focus(); } } }])); }
		} else if (was !== s) w.setProgressBar(s ? 1 : -1, { mode: s === "paused" ? "paused" : "error" });
	}
	return { bar, title: w.getTitle() };
});
/* a picture out of this program to MES Photo Editor when it is on this computer ("app"), else mes.fm/photo in the browser with the picture on the
   clipboard ("web"): the browser can't read this program's storage. r = {name, jpg, data}. The file is kept in Pictures, so Save in the editor has a place */
on("photo", async (r, q) => {
	const O = require("./ours"), bytes = Buffer.from(q.data), at = HIDDEN ? (fs.existsSync(path.join(app.getPath("userData"), "photo-app")) ? "test" : "") : await O.find("MES Photo Editor");
	if (at) {
		const name = (String(q.name || "").replace(/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i, "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80) || "picture"), ext = q.jpg ? ".jpg" : ".png";
		for (const base of [HIDDEN ? app.getPath("userData") : app.getPath("pictures"), app.getPath("temp")]) {
			let f = ""; try { const d = path.join(base, NAME); fs.mkdirSync(d, { recursive: true }); for (let i = 1; !f || fs.existsSync(f); i++) f = path.join(d, name + (i > 1 ? " " + i : "") + ext); fs.writeFileSync(f, bytes, { flag: "wx" }); } catch (e) { continue; }
			if (HIDDEN || await O.open(at, "fm.mes.photo", f)) return { how: "app", file: f }; break;
		}
	}
	const im = nativeImage.createFromBuffer(bytes); if (im.isEmpty()) throw new Error("The picture could not be read."); if (!HIDDEN) require("electron").clipboard.writeImage(im); outside("https://mes.fm/photo"); return { how: "web", size: im.getSize() };
});
/* a pen is over the page: its buttons are key presses (Huion: E = erase), which go to the program in front, so this one comes to the front */
function penHere(r) {
	const w = r.win; if (w.isDestroyed() || w.getChildWindows().some(c => c.isModal() && c.isVisible())) return "";
	if (w.isFocused() && w.webContents.isFocused()) return "had it"; if (HIDDEN && !process.env.MES_DESK_FULL) return "takes it";
	if (IS_MAC) app.focus({ steal: true }); w.focus(); w.webContents.focus(); return "takes it";
}
on("penHere", penHere);
/* Chromium tells a page nothing about a pen that hovers over a window without the keyboard, only that it touched: too late for a button pressed before.
   On a Mac native/pen.m sees the pen coming ("pen" in app.json) */
function penWatch() {
	if (!IS_MAC || !CFG.pen || HIDDEN && !process.env.MES_DESK_FULL) return;
	try { require("./pen.node").watch((n, what) => { const r = wins.find(x => !x.win.isDestroyed() && x.win.getMediaSourceId().split(":")[1] === String(n)); if (r && r.ready) what ? penButton(r, what === 1) : penHere(r); }); } catch (e) { console.error("pen: " + e.message); }
}
/* the pen's eraser button, caught before this window had the keyboard: the page gets it as the key it is, once the window is in front
   (it lets go of held keys when it loses or gets no keyboard). A text box is left first, else the "e" would be typed there. */
async function penButton(r, down) {
	const wc = r.win.webContents, key = type => { if (!wc.isDestroyed()) wc.sendInputEvent({ type, keyCode: "E" }); };
	if (!down) { r.penTap = Date.now() - r.penAt < 45; r.penDown = 0; if (r.penSent) { r.penSent = false; key("keyUp"); } return; }
	const me = r.penDown = r.penAt = Date.now(), still = () => !r.win.isDestroyed() && r.penAt === me && (r.penDown === me || r.penTap);   /* penTap: some drivers send down and up at once, the page knows what to do with that */
	r.penTap = false; if (!penHere(r)) return;
	for (let i = 0; i < 60 && !(r.win.isDestroyed() || r.win.isFocused() && wc.isFocused()); i++) await new Promise(f => setTimeout(f, 10));
	if (!still() || !r.win.isFocused()) return;
	await wc.executeJavaScript('(()=>{const a=document.activeElement;if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA)$/.test(a.tagName)))a.blur()})()').catch(() => {});
	if (still()) { key("keyDown"); if (r.penDown === me) r.penSent = true; else key("keyUp"); }
}
ipcMain.on("desk:state", (e, s) => {
	const r = wins.find(x => x.win.webContents === e.sender); if (!r || !s) return;
	r.state = { name: String(s.name || ""), path: String(s.path || ""), dirty: !!s.dirty, empty: !!s.empty && !r.queue.length, blank: !!s.blank && !r.queue.length, unsaved: (s.unsaved || []).map(String), paths: (s.paths || []).map(String), can: s.can || {} };
	setTitle(r); if (IS_MAC) { r.win.setRepresentedFilename(r.state.path); r.win.setDocumentEdited(r.state.dirty || r.state.unsaved.length > 0); }
	if (r === front()) syncMenu(r);
});
/* window.prompt() does not exist in Electron: a small window of our own; the page waits for the answer like in a browser */
ipcMain.on("desk:prompt", (e, text, value) => {
	const r = wins.find(x => x.win.webContents === e.sender); let done = false; const end = v => { if (done) return; done = true; e.returnValue = v; if (w && !w.isDestroyed()) w.destroy(); };
	if (!r) { e.returnValue = null; return; } if (process.env.MES_DESK_PROMPT !== undefined) { e.returnValue = process.env.MES_DESK_PROMPT; return; }
	const lines = String(text || "").split("\n").length;
	const w = new BrowserWindow({ parent: r.win, modal: true, width: 460, height: 172 + 20 * Math.min(6, lines), resizable: false, minimizable: false, maximizable: false, fullscreenable: false, show: false, title: NAME, backgroundColor: nativeTheme.shouldUseDarkColors ? "#22272e" : "#ffffff", webPreferences: { preload: path.join(__dirname, "ask-preload.js"), contextIsolation: true, sandbox: true } });
	w.setMenuBarVisibility(false); w.on("closed", () => end(null));
	w.webContents.ipc.handle("ask:get", () => ({ text: String(text || ""), value: String(value === undefined || value === null ? "" : value) })); w.webContents.ipc.on("ask:done", (x, v) => end(v === null ? null : String(v)));
	w.once("ready-to-show", () => w.show()); w.loadFile(path.join(__dirname, "prompt.html"));
});

const openFilters = () => [{ name: CFG.openName || "Files", extensions: C.allExts(CFG) }].concat(CFG.anyFile ? [{ name: "All files", extensions: ["*"] }] : []);
async function openDialog(r) {
	r = r || front(); const q = HIDDEN ? { filePaths: JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "pick.json"), "utf8")) } : await dialog.showOpenDialog(r && r.win, { properties: ["openFile", "multiSelections"], filters: openFilters(), securityScopedBookmarks: !!process.mas });
	if (q.canceled) return; q.filePaths.forEach((p, i) => { if ((q.bookmarks || [])[i]) allow(p, q.bookmarks[i]); }); openPaths(q.filePaths); showMain();
}

/* ---------- screen recording and microphone (only for apps with "media" in app.json) ---------- */
let shareMode = "";
on("shareMode", (r, m) => { shareMode = m; });
function media() {
	if (CFG.spellcheck && S.spellOff) session.defaultSession.setSpellCheckerEnabled(false);
	const ses = session.defaultSession, ok = (CFG.media ? ["media", "display-capture", "clipboard-read", "clipboard-sanitized-write", "fullscreen", "speaker-selection", "window-management"] : ["clipboard-read", "clipboard-sanitized-write", "fullscreen"]).concat(CFG.permissions || []);
	const mine = u => String(u || "").startsWith(ORIGIN), any = ["fullscreen"];   /* a video of another site on the page may only fill the screen */
	ses.setPermissionCheckHandler((wc, perm, from) => ok.includes(perm) && (mine(from) || any.includes(perm)));
	ses.setPermissionRequestHandler(async (wc, perm, cb, d) => {
		if (!ok.includes(perm) || (!mine(d.requestingUrl) && !any.includes(perm))) return cb(false);
		if (perm === "media" && IS_MAC && !HIDDEN) for (const t of d.mediaTypes || []) if (!(await systemPreferences.askForMediaAccess(t === "video" ? "camera" : "microphone"))) return cb(false);
		cb(true);
	});
	ses.on("will-download", (e, it) => { if (HIDDEN) { const d = path.join(app.getPath("userData"), "downloads"); fs.mkdirSync(d, { recursive: true }); it.setSavePath(path.join(d, C.safeName(it.getFilename()))); } });
	/* video players of other sites (YouTube ...) want to know which site they are shown on; a program has no address, so its page is named */
	if (CFG.network) ses.webRequest.onBeforeSendHeaders({ urls: ["https://www.youtube-nocookie.com/*", "https://www.youtube.com/*", "https://player.vimeo.com/*"] }, (d, cb) => { const h = d.requestHeaders; if (!h.Referer) h.Referer = CFG.web; cb({ requestHeaders: h }); });
	if (!CFG.media) return;
	ses.setDisplayMediaRequestHandler(async (req, cb) => {
		if (shareMode === "page") return cb(Object.assign({ video: req.frame }, req.audioRequested ? { audio: req.frame } : {}));
		try { const s = await pickSource(recOf(BrowserWindow.fromWebContents(require("electron").webContents.fromFrame(req.frame)))); if (!s) return cb({}); cb(Object.assign({ video: s }, req.audioRequested && (IS_WIN || (CFG.recorder && IS_MAC && parseFloat(require("os").release()) >= 23.2 /* macOS 14.2 */)) ? { audio: "loopback" } : {})); } catch (e) { cb({}); }
	});
}
async function pickSource(r) {
	const list = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
	if (HIDDEN) return list[0]; if (!list.length) return null;
	return new Promise(res => {
		let done = false; const end = i => { if (done) return; done = true; res(list[i] || null); if (!w.isDestroyed()) w.destroy(); };
		const w = new BrowserWindow({ parent: r && r.win, modal: !!r, width: 780, height: 560, show: false, title: "What do you want to record?", minimizable: false, maximizable: false, fullscreenable: false, backgroundColor: nativeTheme.shouldUseDarkColors ? "#22272e" : "#ffffff", webPreferences: { preload: path.join(__dirname, "ask-preload.js"), contextIsolation: true, sandbox: true } });
		w.setMenuBarVisibility(false); w.on("closed", () => end(-1));
		w.webContents.ipc.handle("ask:get", () => list.map(s => ({ name: s.name, screen: s.id.startsWith("screen"), pic: s.thumbnail.isEmpty() ? "" : s.thumbnail.toDataURL() }))); w.webContents.ipc.on("ask:done", (x, v) => end(v === null ? -1 : +v));
		w.once("ready-to-show", () => w.show()); w.loadFile(path.join(__dirname, "sources.html"));
	});
}

/* ---------- "make this the default" ---------- */
async function defaultHelp(r) {
	const ext = "." + CFG.types[0].exts[0], w = r ? r.win : undefined;
	if (IS_WIN) {
		const a = await box(w, { type: "info", message: "Open every " + ext + " file with " + NAME, buttons: ["Open Windows Settings", "Close"], defaultId: 0, cancelId: 1, noLink: true,
			detail: "1. In Settings › Apps › Default apps, pick " + NAME + ".\n2. Click " + ext + ", choose " + NAME + " and press Set default.\n\nOr: right-click any " + ext + " file › Open with › Choose another app › " + NAME + " › Always." });
		if (a.response === 0) shell.openExternal("ms-settings:defaultapps" + (IS_STORE ? "" : "?registeredAppUser=" + encodeURIComponent(NAME))); return;
	}
	await box(w, { type: "info", message: "Open every " + ext + " file with " + NAME, buttons: ["OK"],
		detail: "1. In Finder, click any " + ext + " file once and press Cmd+I (Get Info).\n2. Under “Open with”, choose " + NAME + ".\n3. Press “Change All…”, then “Continue”.\n\nFrom then on, a double-click on such a file opens it here. To go back, do the same and choose the other app." });
}

/* ---------- menu ---------- */
function setLook(v) { S.theme = v === "toggle" ? (nativeTheme.shouldUseDarkColors ? "light" : "dark") : ["light", "dark"].includes(v) ? v : "system"; nativeTheme.themeSource = S.theme; saveSettings(); rebuildMenu(); }
const send = c => { const r = front(); if (r && r.ready) r.win.webContents.send("desk:cmd", c); };
let menuT = null; function rebuildMenu() { clearTimeout(menuT); menuT = setTimeout(() => { if (quitting && !wins.length) return; Menu.setApplicationMenu(buildMenu()); syncMenu(front()); }, 50); }
function syncMenu(r) {
	const m = Menu.getApplicationMenu(), st = r ? r.state : { can: {} }; if (!m) return;
	(function walk(items) { items.forEach(it => { if (it.submenu) walk(it.submenu.items); if (/^doc:/.test(it.id || "")) it.enabled = !!r && !st.empty && (!st.can || st.can[it.id.slice(4)] !== false); if (it.id === "reveal") it.enabled = !!st.path; }); })(m.items);
}
const SEP = { type: "separator" }, acc = a => a && (typeof a === "string" ? a : IS_MAC ? a.mac : a.win);
/* full screen on and off. On a Mac not role: "togglefullscreen": macOS copies such a line (fn F) and hides the first one, and Electron shows that again, so there were two */
const fullScreen = r => { if (!r || r.win.isDestroyed()) return ""; const to = !r.win.isFullScreen(); if (!HIDDEN || process.env.MES_DESK_FULL) r.win.setFullScreen(to); return to ? "on" : "off"; };   /* a hidden test only gets the answer */
const FULL = IS_MAC ? { label: "Toggle Full Screen", accelerator: "Ctrl+Cmd+F", click: () => fullScreen(front()) } : { role: "togglefullscreen" };
const item = x => x === "-" ? SEP : x.only && x.only !== (IS_MAC ? "mac" : "win") ? { label: x.label, visible: false } : IS_WIN && x.win ? item(Object.assign({}, x, { label: x.win, win: undefined })) : x.role ? { role: x.role, label: x.label } : x.menu ? { label: x.label, submenu: x.menu.map(item) } : { id: x.always ? undefined : "doc:" + x.cmd, label: x.label, accelerator: acc(x.key), click: () => send(x.cmd) };
const report = () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent(NAME + " desktop app " + app.getVersion()));
/* a bundle: go to the list, find, favourites, one at random; the text size instead of a zoom */
function bundleMenu() {
	const c = (label, cmd, key) => ({ label, accelerator: key, click: () => { showMain(); send(cmd); } }), one = CFG.noun || "Tool", many = CFG.plural || "tools", t = [];
	if (IS_MAC) t.push({ label: NAME, submenu: [{ role: "about", label: "About " + NAME }, SEP, { role: "services" }, SEP, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, SEP, { role: "quit" }] });
	const M = CFG.menu || [], go = s => { showMain(); const r = front(); if (r) r.win.loadURL(ORIGIN + (s ? "/" + s : "") + "/index.html"); };
	/* "few" in app.json (MES Typing Test): two or three pages and no list of tools, so nothing about lists and favourites in the menu */
	if (CFG.few) t.push({ label: one, submenu: M.map((m, i) => ({ label: m[1], accelerator: "CmdOrCtrl+" + (i + 1), click: () => go(m[0]) })).concat([SEP, c("Open on mes.fm", "web"), SEP, { label: "New Window", accelerator: "CmdOrCtrl+N", click: () => newWindow() }, { role: "close" }], IS_MAC ? [] : [SEP, { label: "Exit", accelerator: "Ctrl+Q", click: () => app.quit() }]) });
	else t.push({ label: one, submenu: M.map((m, i) => ({ label: m[1], accelerator: i < 9 ? "CmdOrCtrl+" + (i + 1) : undefined, click: () => go(m[0]) })).concat(M.length ? [SEP, { label: "Open Beside This Window", submenu: M.map((m, i) => ({ label: m[1], accelerator: i < 9 ? "CmdOrCtrl+Alt+" + (i + 1) : undefined, click: () => { showMain(); beside(front(), m[0]); } })) }, { label: "Arrange Windows Side by Side", accelerator: "CmdOrCtrl+Alt+0", click: () => { const l = wins.filter(x => !x.win.isMinimized()); if (l.length) tile(l); } }, c("History", "history", "CmdOrCtrl+Y"), SEP] : [], [c("All " + many, "home", "CmdOrCtrl+L"), c("Find…", "find", "CmdOrCtrl+F"), c("Any One", "random", "CmdOrCtrl+R"), SEP, c("Favourite On / Off", "fav", "CmdOrCtrl+D"), c("Open on mes.fm", "web"), SEP, { label: "New Window", accelerator: "CmdOrCtrl+N", click: () => newWindow() }, { role: "close" }], IS_MAC ? [] : [SEP, { label: "Exit", accelerator: "Ctrl+Q", click: () => app.quit() }]) });
	t.push({ label: "Edit", submenu: ["undo", "redo", "-", "cut", "copy", "paste", "selectAll"].map(x => x === "-" ? SEP : { role: x }) });
	t.push({ label: "View", submenu: [c("Bigger Text", "bigger", "CmdOrCtrl+="), c("Smaller Text", "smaller", "CmdOrCtrl+-"), SEP, { label: "Appearance", submenu: [["system", "Same as the Computer"], ["light", "Light"], ["dark", "Dark"]].map(x => ({ label: x[1], type: "radio", checked: S.theme === x[0], click: () => setLook(x[0]) })) }, SEP, FULL].concat(app.isPackaged ? [] : [{ role: "toggleDevTools" }]) });
	t.push({ role: "windowMenu" });
	t.push({ role: "help", submenu: [{ label: "More MES Apps", click: () => shell.openExternal("https://mes.fm/all") }].concat(updMenu(), [{ label: NAME + " Website", click: () => shell.openExternal(CFG.web) }, { label: "Report a Problem", click: report }], IS_MAC ? [] : [SEP, { label: "About " + NAME, click: () => app.showAboutPanel() }]) });
	return Menu.buildFromTemplate(t);
}
function buildMenu() {
	if (BUNDLE) return bundleMenu();
	const t = [], tabs = CFG.docs === "tabs", lib = CFG.docs === "library", none = CFG.docs === "none" /* no files at all */, extra = CFG.menu || {};
	if (IS_MAC) t.push({ label: NAME, submenu: [{ role: "about", label: "About " + NAME }].concat(none ? [] : [{ label: "Make " + NAME + " the Default…", click: () => defaultHelp(front()) }], [SEP, { role: "services" }, SEP, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, SEP, { role: "quit" }]) });
	const recent = S.recent.map(x => ({ label: path.basename(x.path).replace(/&/g, "&&"), sublabel: IS_MAC ? undefined : path.dirname(x.path), click: () => { try { known(x.path); } catch (e) {} openPaths([x.path]); showMain(); } }));
	const file = [];
	if (none) { if (extra.file) file.push(...extra.file.map(item), SEP); } else {
	if (!lib) file.push({ label: CFG.newLabel || "New", accelerator: "CmdOrCtrl+N", click: () => { if (CFG.docs === "windows") { const r = wins.find(x => x.state.empty && x.ready); if (r) { r.win.webContents.send("desk:cmd", "new"); if (!HIDDEN) r.win.focus(); } else newWindow().fresh = true; } else { showMain(); send("new"); } } });
	else file.push(...(extra.fileNew || []).map(item));
	file.push({ label: CFG.openLabel || "Open…", accelerator: "CmdOrCtrl+O", click: () => openDialog() }, { label: "Open Recent", submenu: recent.length ? recent.concat([SEP, { label: "Clear This List", click: () => { S.recent = []; app.clearRecentDocuments(); saveSettings(); rebuildMenu(); } }]) : [{ label: "No recent files", enabled: false }] }, SEP);
	file.push({ id: "doc:save", label: CFG.saveLabel || "Save", accelerator: "CmdOrCtrl+S", click: () => send("save") }, { id: "doc:save-as", label: CFG.saveAsLabel || "Save As…", accelerator: "CmdOrCtrl+Alt+Shift+S" /* not Shift+S: MES Screenshot's key */, click: () => send("save-as") });
	if (extra.file) file.push(...extra.file.map(item));
	file.push(SEP, ...(CFG.print === false ? [] : [{ id: "doc:print", label: "Print…", accelerator: "CmdOrCtrl+P", click: () => send("print") }]), { id: "reveal", label: IS_MAC ? "Show in Finder" : "Show in Folder", click: () => { const r = front(); if (r && r.state.path) shell.showItemInFolder(r.state.path); } }, SEP);
	}
	file.push({ label: tabs ? "Close Tab" : "Close", accelerator: "CmdOrCtrl+W", click: () => { const w = BrowserWindow.getFocusedWindow(), r = recOf(w); if (!r) { if (w) w.close(); } else if (tabs && !r.state.empty) r.win.webContents.send("desk:cmd", "close-tab"); else r.win.close(); } });
	if (!IS_MAC) file.push(SEP, { label: "Exit", accelerator: "Ctrl+Q", click: () => app.quit() });
	t.push({ label: "File", submenu: file });
	if (none) t.push({ label: "Edit", submenu: [...(extra.edit || []).map(item), { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] });
	else t.push({ label: "Edit", submenu: [{ id: "doc:undo", label: "Undo", accelerator: "CmdOrCtrl+Z", click: () => send("undo") }, { id: "doc:redo", label: "Redo", accelerator: IS_MAC ? "Cmd+Shift+Z" : "Ctrl+Y", click: () => send("redo") }, SEP, { role: "cut" }, { role: "copy" }, { role: "paste" }, extra.selectAll ? { id: "doc:select-all", label: "Select All", accelerator: "CmdOrCtrl+A", click: () => send("select-all") } : { role: "selectAll" }, SEP, { id: extra.findAlways ? undefined : "doc:find", label: extra.find || "Find…", accelerator: "CmdOrCtrl+F", click: () => send("find") }].concat((extra.edit || []).map(item)) });
	t.push({ label: "View", submenu: (none ? [] : [{ id: "doc:zoom-in", label: "Zoom In", accelerator: "CmdOrCtrl+=", click: () => send("zoom-in") }, { id: "doc:zoom-out", label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => send("zoom-out") }, { id: "doc:zoom-reset", label: extra.fit || "Actual Size", accelerator: "CmdOrCtrl+0", click: () => send("zoom-reset") }, SEP]).concat((extra.view || []).map(item), extra.view ? [SEP] : [],
		CFG.look === false ? [] : [{ label: "Appearance", submenu: [["system", "Same as the Computer"], ["light", "Light"], ["dark", "Dark"]].map(x => ({ label: x[1], type: "radio", checked: S.theme === x[0], click: () => setLook(x[0]) })) }, SEP], tabs ? [{ label: "Next Tab", accelerator: "Ctrl+Tab", click: () => send("next-tab") }, { label: "Previous Tab", accelerator: "Ctrl+Shift+Tab", click: () => send("prev-tab") }, SEP] : [], [FULL], app.isPackaged ? [] : [{ role: "toggleDevTools" }]) });
	(extra.more || []).forEach(m => t.push({ label: m.label, submenu: m.items.map(item) }));
	t.push({ role: "windowMenu" });
	t.push({ role: "help", submenu: (none ? [] : [{ label: "Make " + NAME + " the Default…", click: () => defaultHelp(front()) }]).concat((extra.help || []).map(x => ({ label: x.label, click: () => shell.openExternal(x.url) })), updMenu(), [{ label: NAME + " Website", click: () => shell.openExternal(CFG.web) }, { label: "Report a Problem", click: () => shell.openExternal("https://mes.fm/contact?subject=" + encodeURIComponent(NAME + " desktop app " + app.getVersion())) }], IS_MAC ? [] : [SEP, { label: "About " + NAME, click: () => app.showAboutPanel() }]) });
	return Menu.buildFromTemplate(t);
}

if (CFG.recorder) require("./recorder")({ CFG, HIDDEN, IS_MAC, IS_WIN, on, remember, known, outs, showMain });
const FILES = CFG.files ? require("./files")({ WWW, HIDDEN, IS_MAC, IS_WIN, on }) : null;
if (CFG.vault) require("./vault")({ HIDDEN, IS_MAC, on, send, wins: () => wins });
if (CFG.disk) require("./disk")({ CFG, WWW, HIDDEN, IS_MAC, IS_WIN, S: () => S, remember, known, forget: p => { const k = key(p); S.grants = S.grants.filter(g => g.k !== k); allowed.delete(k); saveSettings(); }, box, held, on });
/* programs that go on in the menu bar / tray after their window is closed */
/* new versions: copies from mes.fm install them, store copies open their store (update.js) */
const UPD = !app.isPackaged && !process.env.MES_DESK_UPDATE ? null : require("./update");
let upd = null;
const UPD_UI = !UPD ? "" : fs.readFileSync(path.join(__dirname, "update-ui.js"), "utf8") + ';if(window.MESDeskBridge&&!window.__mesUpd){window.__mesUpd=1;MESUpdateUI({on:MESDeskBridge.onUpdate,call:(c,w)=>MESDeskBridge[c](w).then(r=>{if(r&&r.error)throw new Error(r.error);return r&&"value"in r?r.value:r}),mac:MESDeskBridge.mac,bars:[["#xl .xl-top",".xl-grow"],["#nt-bar","#nt-tools"],["#dx .dx-top",".dx-tabs"]]})}0';
const updMenu = () => !upd ? [] : require("./update-host").lines(upd, NAME, box, () => rebuildMenu());
const TRAY = CFG.tray ? require("./tray")({ CFG, NAME, WWW, HIDDEN, IS_MAC, IS_WIN, settings: () => S, save: () => saveSettings(), box, showMain, main: () => wins[0], on }) : null;

/* without this macOS adds a full screen line of its own to View, as ours (FULL) is no system one */
if (IS_MAC) systemPreferences.registerDefaults({ NSFullScreenMenuItemEverywhere: false });

app.whenReady().then(() => {
	loadSettings(); nativeTheme.themeSource = S.theme;
	protocol.handle("mes-app", async req => { if (FILES) { const v = await FILES.serve(req); if (v) return v; } let f = C.assetPath(WWW, req.url); if (BUNDLE && f && fs.existsSync(path.join(f, "index.html"))) f = path.join(f, "index.html"); if (!f || !fs.existsSync(f)) return new Response("Not found", { status: 404 });
		const x = await net.fetch(pathToFileURL(f).href); if (!CFG.isolated) return x;   /* "isolated": the page may use all processor cores (threads share memory only then) */
		const h = new Headers(x.headers); h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "require-corp"); h.set("Cross-Origin-Resource-Policy", "same-origin"); return new Response(x.body, { status: x.status, headers: h }); });
	app.setAboutPanelOptions({ applicationName: NAME, applicationVersion: app.getVersion(), version: "", copyright: "Math Easy Solutions · " + CFG.web.replace("https://", "") + "\n" + (CFG.about || (BUNDLE ? "Works without the internet." : "Your files stay on this computer.")), iconPath: path.join(WWW, "icon.png") });
	if (UPD) upd = UPD.start({ paths: () => [...new Set(wins.flatMap(r => r.state.paths || []))].filter(p => fs.existsSync(p)), CFG, NAME, IS_MAC, IS_WIN, HIDDEN, settings: () => S, save: () => saveSettings(), on, open: u => { if (HIDDEN) fs.appendFileSync(path.join(app.getPath("userData"), "outside.log"), u + "\n"); else return shell.openExternal(u); }, send: (c, v) => { if (v.v) rebuildMenu(); const r = front(); BrowserWindow.getAllWindows().forEach(w => { if (!w.isDestroyed()) w.webContents.send(c, r && r.win === w || !v.card ? v : Object.assign({}, v, { card: false })); }); } });
	media(); Menu.setApplicationMenu(buildMenu());
	if (TRAY) TRAY.start();
	penWatch();
	const f = early; early = []; if (f.length) openPaths(f); if (!wins.length) newWindow();
	app.on("activate", () => { if (!wins.length) newWindow(); else showMain(); });
});
app.on("before-quit", e => { if (TRAY && TRAY.holdQuit(e)) return; quitting = true; saveSettings(true); });
app.on("window-all-closed", () => { if (!IS_MAC || quitting || CFG.docs === "library" || CFG.docs === "none") app.quit(); });
