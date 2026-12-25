/* Looking at folders and disks for a program with "disk" in its app.json (MES Storage). The page only ever names things by their number in the last look
   (never by a path of its own), so it can touch nothing the person did not pick. Things go to the Trash / Recycle Bin after a question of the system's own;
   there is no way here to delete for good. */
"use strict";
const { app, dialog, shell, nativeImage } = require("electron"), { Worker } = require("worker_threads"), fs = require("original-fs"), packed = require("fs"), path = require("path"), os = require("os");
module.exports = function ({ CFG, WWW, HIDDEN, IS_MAC, IS_WIN, S, remember, known, forget, box, held, on }) {
	const W3 = require(path.join(WWW, "js", "places.js")), OS = IS_WIN ? "win" : "mac", BIN = IS_WIN ? "Recycle Bin" : "Trash", scans = new WeakMap();
	const code = packed.readFileSync(path.join(__dirname, "disk-worker.js"), "utf8"), worker = () => new Worker(code, { eval: true, resourceLimits: { maxOldGenerationSizeMb: 6144 } });
	const bytes = b => { const u = ["bytes", "KB", "MB", "GB", "TB"]; let k = 0; while (b >= 999.5 && k < 4) { b /= 1000; k++; } return (k && b < 99.5 ? b.toFixed(b < 9.95 ? 2 : 1) : Math.round(b)) + " " + u[k]; }, num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

	/* ---------- where to look ---------- */
	const TEST = HIDDEN && process.env.MES_DESK_HOME, HOME = TEST || app.getPath("home"), FREE = TEST && process.mas;   /* the sandbox test can only use its own container, where nothing may be moved otherwise */
	const FOLDERS = [["home", "Home folder", () => HOME]].concat([["downloads", "Downloads"], ["documents", "Documents"], ["desktop", "Desktop"], ["pictures", "Pictures"], [IS_MAC ? "movies" : "videos", IS_MAC ? "Movies" : "Videos"], ["music", "Music"]].map(x => [x[0], x[1], () => TEST ? path.join(HOME, x[1]) : app.getPath(x[0] === "movies" ? "videos" : x[0])]), IS_MAC ? [["applications", "Applications", () => "/Applications"]] : []);
	async function room(p) { const s = await fs.promises.statfs(p); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; }
	async function disks() {
		const out = [], put = async (p, name) => { try { const r = await room(p); if (r.total > 0) out.push(Object.assign({ id: "disk:" + p, path: p, name }, r)); } catch (e) {} };
		if (IS_WIN) { const own = (process.env.SystemDrive || "C:").toUpperCase(); await Promise.all("CDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(c => put(c + ":\\", c + ":"))); return out.sort((a, b) => (b.name === own) - (a.name === own) || (a.name < b.name ? -1 : 1)); }
		let l = [], own = "This Mac"; try { l = fs.readdirSync("/Volumes"); } catch (e) {}
		const more = []; for (const n of l) { const p = "/Volumes/" + n; try { if (fs.realpathSync(p) === "/") own = n; else if (!n.startsWith(".") && fs.statSync(p).isDirectory()) more.push([p, n]); } catch (e) {} }
		await put("/", own); for (const m of more) await put(m[0], m[1]);
		/* no installer images and hidden parts of the start disk: what nobody can write to, unless it is a big disk of its own */
		return out.filter((d, i) => { if (!i) return true; try { fs.accessSync(d.path, fs.constants.W_OK); return true; } catch (e) { return d.total > 16e9 && d.total !== out[0].total; } });
	}
	const pathOfPlace = async id => { const f = FOLDERS.find(x => x[0] === id); if (f) return f[2](); const d = (await disks()).find(x => x.id === id); if (d) return d.path; throw new Error("That place is not there any more."); };
	const nameOf = async p => { const d = (await disks()).find(x => x.path === p); return d ? d.name : path.basename(p) || p; };
	async function ask(r, at) {
		const t = process.env.MES_DESK_DIR, q = HIDDEN ? { filePaths: t ? [t] : [] } : await dialog.showOpenDialog(r.win, Object.assign({ properties: ["openDirectory"], buttonLabel: "Look at This", message: at ? "Press “Look at This” to let MES Storage see the sizes in here" : "Pick a folder or a disk to see what takes up its space", securityScopedBookmarks: !!process.mas }, at ? { defaultPath: at } : {}));
		if (q.canceled || !q.filePaths.length) return null; remember(q.filePaths[0], "dir", (q.bookmarks || [])[0]); return { path: q.filePaths[0], name: await nameOf(q.filePaths[0]) };
	}
	const has = p => { try { known(p, true); return true; } catch (e) { return false; } };

	/* ---------- the last look of a window ---------- */
	const lookOf = r => { const l = scans.get(r); if (!l || !l.r) throw new Error("Look at a folder first."); return l; };
	function pathOf(l, i) {
		const parts = []; i = +i; if (!(i >= 0 && i < l.names.length) || l.r.rest[i]) throw new Error("not in the list");
		for (; i >= 0 && l.r.bases[i] === undefined; i = l.r.parent[i]) parts.push(l.names[i]); if (i < 0) throw new Error("not in the list"); return path.join(l.r.bases[i], ...parts.reverse());
	}
	const unchanged = (l, i, st) => l.r.isDir[i] ? st.isDirectory() : st.isFile() && st.size === l.r.real[i] && Math.floor(st.mtimeMs) === l.r.mtime[i];
	function stop(l) { if (l && l.w) { l.w.terminate(); l.w = null; } if (l && l.end) { l.end({ cancelled: true }); l.end = null; } }
	let hashW = null, hashN = 0; const waits = new Map();
	function hashJob(o) {
		if (!hashW) { hashW = worker(); hashW.on("message", m => { const w = waits.get(m.id); waits.delete(m.id); if (w) m.type === "hash" ? w[0](m.hex) : w[1](new Error(m.message)); }); hashW.on("error", e => { waits.forEach(w => w[1](e)); waits.clear(); hashW = null; }); hashW.unref(); }
		return new Promise((a, b) => { const id = ++hashN; waits.set(id, [a, b]); hashW.postMessage(Object.assign({ cmd: "hash", id }, o)); });
	}
	/* opening these starts a program: they are shown in their folder instead */
	const RUNS = /\.(app|command|tool|sh|zsh|bash|csh|terminal|workflow|scpt|applescript|action|pkg|mpkg|exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|cpl|reg|lnk|url|inf|jar|py|pyw|rb|pl|appref-ms|gadget|msc|webloc|inetloc|fileloc)$/i;

	const DO = {
		places: async () => { const l = FOLDERS.map(f => { let p = ""; try { p = f[2](); if (!process.mas && !fs.existsSync(p)) p = ""; } catch (e) {} return p && { id: f[0], name: f[1], path: p }; }).filter(Boolean), d = await disks(), own = new Set(l.map(x => x.path).concat(d.map(x => x.path)));
			return { disks: d, folders: l, before: S().grants.filter(g => g.d && !own.has(g.p)).slice(0, 12).map(g => ({ path: g.p, name: path.basename(g.p) || g.p })), mac: IS_MAC, store: !!process.mas, free: !!FREE }; },
		/* a place on the first screen. The App Store version may only look where the person said yes in the system's own window */
		go: async (r, id) => { const p = await pathOfPlace(id); if (process.mas && !has(p)) return ask(r, p); remember(p, "dir"); return { path: p, name: await nameOf(p) }; },
		pick: r => ask(r),
		forget: (r, p) => { known(p, true); forget(p); },
		scan: async (r, paths) => {
			const roots = []; for (const p of [].concat(paths)) { const f = known(p, true).file; if (!roots.some(x => x.path === f || f.startsWith(x.path.endsWith(path.sep) ? x.path : x.path + path.sep))) roots.push({ path: f, name: await nameOf(f) }); }
			const list = roots.filter(a => !roots.some(b => b !== a && a.path.startsWith(b.path.endsWith(path.sep) ? b.path : b.path + path.sep)));
			const old = scans.get(r); stop(old); const l = { w: worker(), r: old && old.r, names: old && old.names }; scans.set(r, l);
			const res = await new Promise((a, b) => {
				l.end = a; l.w.on("error", e => b(/memory/i.test(e.message) ? new Error("There are too many files for one look. Pick a folder inside it.") : e)); l.w.on("message", m => { if (m.type === "progress") { if (!r.win.isDestroyed()) r.win.webContents.send("desk:disk", m.p); } else if (m.type === "done") a(m.r); else b(new Error(m.message)); });
				l.w.postMessage({ cmd: "scan", roots: list, limit: +process.env.MES_DISK_LIMIT || 700000, maxDepth: 100 });
			}).finally(() => { l.end = null; if (l.w) { l.w.terminate(); l.w = null; } });
			if (res.cancelled) return res; l.r = res; l.names = res.names.split("\0");
			if (list.length === 1) try { res.disk = await room(list[0].path); res.whole = list[0].path === (IS_WIN ? path.parse(list[0].path).root : "/") || /^\/Volumes\/[^\/]+$/.test(list[0].path); } catch (e) {}
			return res;
		},
		cancel: r => stop(scans.get(r)),
		full: (r, i) => pathOf(lookOf(r), i),
		show: (r, i) => { const p = pathOf(lookOf(r), i); fs.lstatSync(p); if (!HIDDEN) shell.showItemInFolder(p); return p; },
		open: async (r, i) => { const p = pathOf(lookOf(r), i); fs.lstatSync(p); if (RUNS.test(p)) { if (!HIDDEN) shell.showItemInFolder(p); return { shown: true }; } if (HIDDEN) return {}; const e = await shell.openPath(p); if (e) throw new Error(e); return {}; },
		look: (r, i) => { const p = pathOf(lookOf(r), i); fs.lstatSync(p); if (IS_MAC && !HIDDEN) r.win.previewFile(p); },
		thumb: async (r, i) => { const l = lookOf(r); if (l.r.cloud[i]) return ""; try { return (await nativeImage.createThumbnailFromPath(pathOf(l, i), { width: 192, height: 192 })).toDataURL(); } catch (e) { return ""; } },
		hash: (r, i, quick) => { const l = lookOf(r); if (l.r.cloud[i]) throw new Error("only in the cloud"); return hashJob({ path: pathOf(l, i), size: l.r.real[i], quick: !!quick }); },
		/* note = what the page knows about them (every copy of a file is in the list). Asks, then moves; whatever has no bin stays where it is */
		trash: (r, ids, note) => held(r, async () => {
			const l = lookOf(r); ids = [...new Set([].concat(ids).map(Number))]; if (!ids.length) return { done: [], failed: [] }; if (ids.length > 5000) throw new Error("That is a lot at once: up to 5,000 things.");
			const fail = [], go = []; let sum = 0, cloud = false, folders = 0; const total = i => { if (!l.r.isDir[i]) return l.r.size[i]; if (!l.tot) { l.tot = Float64Array.from(l.r.size); for (let k = l.tot.length - 1; k > 0; k--) if (l.r.parent[k] >= 0 && !l.r.rest[k]) l.tot[l.r.parent[k]] += l.tot[k]; else if (l.r.rest[k]) l.tot[l.r.parent[k]] += l.r.size[k]; } return l.tot[i]; };
			for (const i of ids) {
				const p = pathOf(l, i), g = l.r.bases[i] !== undefined ? { why: "This is the folder you are looking at." } : FREE ? null : W3.protect(OS, p); if (g) { fail.push([i, g.why]); continue; }
				let st; try { st = await fs.promises.lstat(p); } catch (e) { fail.push([i, e.code === "ENOENT" ? "It is not there any more." : "The system did not let MES Storage reach it."]); continue; }
				if (!unchanged(l, i, st)) { fail.push([i, "It changed since the last look. Press Refresh first."]); continue; }
				go.push([i, p]); sum += total(i); if (l.r.isDir[i]) folders++; if (W3.inCloud(p)) cloud = true;
			}
			if (!go.length) return { done: [], failed: fail };
			const what = go.length === 1 ? "“" + path.basename(go[0][1]) + "”" : folders === go.length ? num(go.length) + " folders" : folders ? num(go.length) + " things" : num(go.length) + " files";
			const say = go.slice(0, 8).map(x => (l.r.isDir[x[0]] ? path.basename(x[1]) + " (the folder and everything in it)" : path.basename(x[1])) + "   " + bytes(total(x[0]))).concat(go.length > 8 ? ["and " + num(go.length - 8) + " more"] : []);
			const a = await box(r.win, { type: "warning", message: "Move " + what + " (" + bytes(sum) + ") to the " + BIN + "?", detail: say.join("\n") + (note ? "\n\nCareful: " + String(note).slice(0, 300) : "") + (cloud ? "\n\nThis is in a cloud folder: it will be gone from the cloud and your other devices too." : "") + "\n\nYou can put " + (go.length === 1 ? "it" : "them") + " back until you empty the " + BIN + ". The space is free after that.", buttons: ["Move to " + BIN, "Cancel"], defaultId: 1, cancelId: 1, noLink: true });
			if (a.response !== 0) return { done: [], failed: [], cancelled: true };
			const done = []; for (const [i, p] of go) {
				try { if (HIDDEN && process.env.MES_DESK_TRASH !== "real") { if (!process.env.MES_DESK_TRASH) throw new Error("no bin in a test"); fs.renameSync(p, path.join(process.env.MES_DESK_TRASH, path.basename(p))); } else await shell.trashItem(p); done.push(i); }
				catch (e) { fail.push([i, fs.existsSync(p) ? "It could not be moved to the " + BIN + " (this disk may not have one, or the file is in use). It is still where it was." : "It is not there any more."]); }
			}
			return { done, failed: fail };
		}),
		bin: () => { if (HIDDEN) return; if (IS_MAC) return shell.openPath(path.join(app.getPath("home"), ".Trash")); return shell.openExternal("shell:RecycleBinFolder"); },
		allow: () => { if (IS_MAC && !HIDDEN) return shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"); }
	};
	on("disk", (r, what, ...a) => { if (!Object.prototype.hasOwnProperty.call(DO, what)) throw new Error("not allowed"); return DO[what](r, ...a); });
};
