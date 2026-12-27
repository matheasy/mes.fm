/* The menu bar / tray part of the shell, for programs with "tray" in app.json (MES Timer): the window's close button only hides it, the page goes on
 * inside (its timers are not slowed down: "steady"), its times show beside the clock, it can ring with a real notification, and there is a small
 * window that stays on top of everything. The page (apps/<id>/page.js) sends its state with call("live"), and gets the buttons pressed here through onAct. */
"use strict";
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, nativeTheme, powerMonitor, powerSaveBlocker, screen, systemPreferences } = require("electron");
const path = require("path"), fs = require("fs"), T = require("./tray-core");

module.exports = function (X) {   /* X = { CFG, NAME, WWW, HIDDEN, IS_MAC, IS_WIN, settings(), save(), box(), showMain(), main(), on() } from main.js */
	const { CFG, NAME, WWW, HIDDEN, IS_MAC, IS_WIN } = X; let st = null, tray = null, mini = null, auto = false, blocker = null, sure = false, asking = false, down = false, badge = "", plain = null, lastTitle = null, lastTip = "", test = { notes: [] }, notes = [], plainNotes = [];
	if (IS_WIN && !process.windowsStore) app.setAppUserModelId(CFG.appId);   /* else Windows shows no notifications for it */
	const o = () => T.opts(X.settings().tray), quietStart = process.argv.includes("--hidden") || !!(IS_MAC && app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin);
	const canLogin = app.isPackaged && (IS_MAC ? parseInt(process.getSystemVersion(), 10) >= 13 : IS_WIN && !process.windowsStore), LOGIN = IS_MAC ? { type: "mainAppService" } : { args: ["--hidden"] };
	const send = (what, arg) => { const r = X.main(); if (r && r.ready && !r.win.isDestroyed()) r.win.webContents.send("desk:act", what, arg); };
	const seen = () => { const r = X.main(); return !!r && !r.win.isDestroyed() && r.win.isVisible() && !r.win.isMinimized(); };

	function run(act) {
		const m = /^(\w+)(?::(\w+))?(?::(.*))?$/.exec(act) || [];
		if (m[1] === "open") X.showMain(); else if (m[1] === "quit") app.quit(); else if (m[1] === "mini") setMini(!mini || auto);
		else if (m[1] === "ring") send("ring", m[2]); else if (m[1] === "new") send("new", +m[2]); else if (m[1] === "item") { if (m[2] === "show") X.showMain(); send("item", { key: m[3], act: m[2] }); } else if (m[1] === "show") { X.showMain(); send(m[2], m[3]); } else send(m[1], m[2]);
	}
	const model = () => T.menu(st, { name: NAME, mini: !!mini && !auto, more: CFG.tray.menu, timers: CFG.tray.timers, small: CFG.tray.mini });
	const build = l => Menu.buildFromTemplate(l.map(x => x === "-" ? { type: "separator" } : x.items ? { label: x.label.replace(/&/g, "&&"), submenu: x.items.map(y => ({ label: y.label, click: () => run(y.act) })) } : { label: x.label.replace(/&/g, "&&"), enabled: !x.off, type: x.check === undefined ? "normal" : "checkbox", checked: !!x.check, click: () => run(x.act) }));
	function start() {
		if (HIDDEN) return;
		if (IS_MAC) { plain = nativeImage.createFromPath(path.join(WWW, "trayTemplate.png")); plain.setTemplateImage(true); } else plain = nativeImage.createFromPath(path.join(WWW, "tray.png"));
		tray = new Tray(plain); tray.setToolTip(NAME);
		/* the menu is made when it is opened: one that is replaced every second would close under the mouse */
		const pop = () => tray.popUpContextMenu(build(model()));
		if (IS_MAC) { tray.on("click", pop); tray.on("right-click", pop); } else { tray.on("click", () => X.showMain()); tray.on("right-click", pop); }
	}
	function paint() {
		const t = T.title(st, o().bar), tip = T.tooltip(st, NAME); test.title = t;
		if (tray && !tray.isDestroyed()) {
			if (IS_MAC && t !== lastTitle) tray.setTitle(t ? " " + t : "", { fontType: "monospacedDigit" }); if (!IS_MAC && tip !== lastTip) tray.setToolTip(tip);
			if (!IS_MAC && st && st.badge !== undefined && st.badge !== badge) { badge = st.badge; tray.setImage(badge ? picture(badge) : plain); }
		}
		lastTitle = t; lastTip = tip; onWindow();
		const want = T.awake(st, o()); test.awake = want;
		if (want && blocker === null) blocker = powerSaveBlocker.start("prevent-app-suspension"); else if (!want && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
		if (mini && !mini.isDestroyed()) { fit(); mini.webContents.send("mini:state", { items: T.near(st).slice(0, 6), ring: (st && st.ring) || [] }); }
	}
	/* the time on the window itself: its title (= the text over a minimized window in the Dock, the Windows taskbar and Alt+Tab), and on the Dock icon / taskbar button */
	let winT = null, dockT = "", bar = -1;
	function onWindow() {
		if (CFG.tray.timers === false) return; const r = X.main(); if (!r || r.win.isDestroyed()) return; const w = r.win, want = o().dock, t = T.winTitle(st, NAME);
		if (t !== winT) { winT = t; w.setTitle(t); }
		const d = want === "off" || (want === "away" && seen()) ? "" : T.dock(st); test.win = t; test.dock = d;
		if (d !== dockT) { dockT = d; if (IS_MAC && app.dock && !HIDDEN) app.dock.setBadge(d); }
		if (IS_WIN) { const on = !!d && !!badge; if (on !== !!onWindow.b || (on && onWindow.b !== badge)) { onWindow.b = on ? badge : ""; w.setOverlayIcon(on ? picture(badge) : null, on ? t : ""); }
			const first = T.live(st).find(i => i.pct >= 0 && i.state !== "done" && st.title && st.title.startsWith(i.time)), p = d && first ? Math.round(first.pct) / 100 : -1; if (p !== bar) { bar = p; w.setProgressBar(p, { mode: first && first.state === "pause" ? "paused" : "normal" }); } }
	}
	/* the number of minutes left, drawn by the page: Windows has no room for text beside a tray icon */
	function picture(url) { const big = nativeImage.createFromDataURL(url), im = nativeImage.createEmpty(); [[1, 16], [1.5, 24], [2, 32]].forEach(([k, n]) => im.addRepresentation({ scaleFactor: k, width: n, height: n, buffer: big.resize({ width: n, height: n, quality: "best" }).toPNG() })); return im; }

	/* ---------- the small window ---------- */
	const area = b => (b && Number.isFinite(b.x) ? screen.getDisplayMatching({ x: b.x, y: b.y, width: b.w || 200, height: 60 }) : screen.getPrimaryDisplay()).workArea; let rowsNow = 0;
	function fit(force) { const n = T.rows(st); if (n === rowsNow && !force) return; rowsNow = n; const b = X.settings().mini; mini.setBounds(T.miniBounds(b, n, area(b))); }
	function keepPlace() { if (!mini || mini.isDestroyed()) return; const b = mini.getBounds(); X.settings().mini = { x: b.x, y: b.y, w: b.width, rh: (b.height - T.STRIP) / Math.max(1, rowsNow) }; X.save(); }
	function setMini(on, byRing) {
		if (!on) { if (mini && !mini.isDestroyed()) mini.destroy(); mini = null; auto = false; tell(); return; }
		if (mini) { if (!byRing) auto = false; tell(); return; }
		const b = X.settings().mini; rowsNow = T.rows(st); auto = !!byRing;
		mini = new BrowserWindow(Object.assign(T.miniBounds(b, rowsNow, area(b)), { minWidth: 150, minHeight: 64, frame: false, show: false, resizable: true, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, acceptFirstMouse: true, title: NAME, backgroundColor: nativeTheme.shouldUseDarkColors ? "#1b1f24" : "#ffffff" }, IS_MAC ? { type: "panel" } : { icon: path.join(WWW, "icon.png") },
			{ webPreferences: { preload: path.join(__dirname, "mini-preload.js"), contextIsolation: true, sandbox: true, backgroundThrottling: false } }));
		const w = mini; w.setAlwaysOnTop(true, "floating"); if (IS_MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
		w.on("moved", keepPlace); w.on("resized", keepPlace); w.on("closed", () => { if (mini === w) { mini = null; auto = false; tell(); } });
		w.webContents.setWindowOpenHandler(() => ({ action: "deny" })); w.webContents.on("will-navigate", e => e.preventDefault());
		w.webContents.on("did-finish-load", () => { paint(); if (!HIDDEN) w.showInactive(); });
		w.loadFile(path.join(__dirname, "mini.html")); tell();
	}
	ipcMain.on("mini:act", (e, act) => { if (!mini || e.sender !== mini.webContents) return; if (act === "close") { if (auto) send("ring", "stop"); setMini(false); } else run(String(act)); });
	const tell = () => send("desk", state());   /* the page shows the switches */

	/* ---------- ringing ---------- */
	function ring(title, body, kinds, note) {
		if (note === false) { /* switched off by the person */ } else if (HIDDEN) test.notes.push({ title, body });
		else if (Notification.isSupported()) {
			const acts = kinds === "a" ? [["stop", "Stop"], ["snooze5", "Snooze 5 min"], ["snooze10", "Snooze 10 min"]] : kinds === "t" ? [["stop", "Stop"], ["add1", "1 more minute"], ["add5", "5 more minutes"]] : [["stop", "Stop"]];
			const n = new Notification(Object.assign({ title, body, silent: true }, IS_MAC ? { actions: acts.map(a => ({ type: "button", text: a[1] })) } : { icon: path.join(WWW, "icon.png"), timeoutType: "never" }));
			n.on("click", () => X.showMain()); n.on("action", (e, i) => { const k = typeof i === "number" ? i : e && e.actionIndex; if (acts[k]) send("ring", acts[k][0]); });
			notes.push(n); n.show();
		}
		if (o().ringWin && CFG.tray.mini !== false && kinds && !(seen() && X.main().win.isFocused())) setMini(true, true);
	}
	/* a plain message with the system's sound (MES Calendar): pressing it opens the window and tells the page which one it was */
	function notify(n) {
		n = n || {}; const id = String(n.id || ""), acts = (Array.isArray(n.acts) ? n.acts : []).slice(0, 3), title = String(n.title || NAME).slice(0, 200), body = String(n.body || "").slice(0, 300);
		if (HIDDEN) { test.notes.push({ id, title, body, acts }); return; } if (!Notification.isSupported()) return;
		const x = new Notification(Object.assign({ title, body, silent: false }, IS_MAC ? { actions: acts.map(a => ({ type: "button", text: String(a[1]) })) } : { icon: path.join(WWW, "icon.png") }));
		x.on("click", () => { X.showMain(); send("note", { id, act: "open" }); }); x.on("action", (e, i) => { const k = typeof i === "number" ? i : e && e.actionIndex; if (acts[k]) send("note", { id, act: String(acts[k][0]) }); });
		plainNotes.push(x); if (plainNotes.length > 40) plainNotes.shift(); x.show();   /* kept, or its buttons stop working */
	}
	function quiet() { notes.forEach(n => { try { n.close(); } catch (e) {} }); notes = []; if (auto) setMini(false); }

	/* ---------- what the page says and asks ---------- */
	X.on("live", (r, s) => { const was = !!(st && st.ring && st.ring.length); st = s || null; if (was && !(st && st.ring && st.ring.length)) quiet(); paint(); });
	X.on("ring", (r, t, b, kind, note) => ring(String(t || NAME).slice(0, 200), String(b || "").slice(0, 300), kind, note));
	X.on("notify", (r, n) => notify(n));
	X.on("tray", (r, ch) => {
		if (ch && ch.login !== undefined && canLogin) app.setLoginItemSettings(Object.assign({ openAtLogin: !!ch.login }, LOGIN));
		if (ch && ch.mini !== undefined) setMini(!!ch.mini);
		if (ch && ch.opts) { X.settings().tray = T.opts(Object.assign(o(), ch.opts)); X.save(); lastTitle = null; paint(); }
		return state();
	});
	function state() { let login = false; if (canLogin) try { login = !!app.getLoginItemSettings(LOGIN).openAtLogin; } catch (e) {} return { opts: o(), mini: !!mini && !auto, canLogin, login, store: !!(process.mas || process.windowsStore) }; }
	if (HIDDEN) X.on("trayTest", (r, act) => { if (act) run(act); return Object.assign({ menu: model(), mini: !!mini, auto, shown: X.main().win.isVisible() }, test); });

	/* ---------- closing, quitting ---------- */
	powerMonitor.on("shutdown", () => { down = true; });   /* the computer is switched off: no questions */
	powerMonitor.on("resume", () => send("wake"));
	app.on("will-quit", () => { if (tray) tray.destroy(); });
	return {
		start, quiet: () => quietStart,
		/* true = the window was only hidden */
		closing: r => {
			if (!o().keep) { if (!sure && T.quitQuestion(st, NAME, IS_MAC, CFG.tray.quit)) { app.quit(); return true; } return false; }
			if (r.win.isFullScreen()) { r.win.once("leave-full-screen", () => r.win.hide()); r.win.setFullScreen(false); } else r.win.hide();
			if (!X.settings().trayTold) { X.settings().trayTold = true; X.save(); const w = IS_MAC ? "menu bar" : "tray"; if (HIDDEN) test.notes.push({ told: true }); else if (Notification.isSupported()) { const n = new Notification({ title: NAME + " is still running", body: CFG.tray.told ? "Find it in the " + w + ". " + CFG.tray.told : "Your timers go on and will ring. Find them in the " + w + ", and quit there.", silent: true }); n.on("click", () => X.showMain()); notes.push(n); n.show(); } }
			return true;
		},
		/* true = quitting has to wait for the answer */
		holdQuit: e => {
			if (sure || down) return false; const q = T.quitQuestion(st, NAME, IS_MAC, CFG.tray.quit); if (!q) { shut(); return false; }
			e.preventDefault(); if (asking) return true; asking = true;
			X.box(seen() ? X.main().win : undefined, Object.assign({ type: "warning", noLink: true }, q)).then(a => { asking = false; if (a.response === 1) { sure = true; shut(); app.quit(); } else if (!HIDDEN && seen()) X.main().win.hide(); });
			return true;
		},
		away: () => { send("away", !seen()); onWindow(); }, winTitle: () => CFG.tray.timers === false ? null : T.winTitle(st, NAME)
	};
	function shut() { const r = X.main(); if (r && !r.win.isDestroyed()) r.win.webContents.session.flushStorageData(); if (mini && !mini.isDestroyed()) mini.destroy(); mini = null; }
};
