/* The file manager behind MES Files ("files" in app.json). Rules that hold whatever the page asks for:
   - deleting = the Trash / Recycle Bin, always; there is no way here to delete a thing of the person's for good
   - nothing is ever written over: every new name is checked first (and files are made with "only if it is not there"); "Replace" puts the old one in the Trash
   - a move to another disk copies everything first, then puts the originals in the Trash
   - whole disks, system folders and the main folders of the person can't be moved, renamed or thrown away (guard in lib.js)
   The rules without a disk are in www/js/lib.js = tool_apps_src/files/lib.js. */
"use strict";
const { app, shell, nativeImage, clipboard } = require("electron"), fs = require("original-fs"), path = require("path"), P = fs.promises, { spawn } = require("child_process");
module.exports = function ({ WWW, HIDDEN, IS_MAC, IS_WIN, on }) {
	const L = require(path.join(WWW, "js", "lib.js")), OS = IS_WIN ? "win" : IS_MAC ? "mac" : "linux", BIN = IS_WIN ? "Recycle Bin" : "Trash";
	const TEST = HIDDEN && process.env.MES_DESK_HOME, HOME = TEST || app.getPath("home"), LIMIT = 200000;
	const RUNS = /\.(command|tool|sh|zsh|bash|csh|terminal|workflow|scpt|applescript|action|pkg|mpkg|exe|msi|msix|appx|bat|cmd|com|scr|pif|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|cpl|reg|jar|py|pyw|rb|pl|gadget|msc)$/i;
	const PACK = /\.(app|bundle|framework|pkg|mpkg|plugin|kext|photoslibrary|musiclibrary|tvlibrary|imovielibrary|fcpbundle|band|logicx|pages|numbers|key|rtfd|xcodeproj|workflow|prefPane|component|vst|vst3|qlgenerator|saver|appex|playground|sparsebundle)$/i;
	const abs = p => { if (typeof p !== "string" || !p || p.includes("\0") || !path.isAbsolute(p)) throw new Error("That is not a place on this computer."); return path.normalize(p); };
	const say = (e, n) => { const c = e && e.code; return c === "ENOENT" ? "It is not there any more." : c === "EPERM" || c === "EACCES" ? "The computer did not allow it." : c === "EBUSY" || c === "ETXTBSY" ? "Another program is using it." : c === "ENOSPC" ? "The disk is full." : c === "EROFS" ? "This disk can only be read." : c === "EEXIST" ? "Something with this name is there already." : c === "ENAMETOOLONG" ? "The name is too long." : c === "EFBIG" ? "This disk can't hold a file that big." : e && e.message || "It did not work."; };
	const there = async p => { try { return await P.lstat(p); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return null; throw e; } };
	const guard = p => { const g = L.guard(OS, p, HOME); if (g) throw new Error(g); };
	/* where a thing really is: its folder without links, its own name as it is */
	const real = async p => path.join(await P.realpath(path.dirname(p)), path.basename(p));
	const safe = async p => { p = abs(p); guard(p); const q = await real(p); guard(q); return q; };
	const jobs = new Map(), tell = (r, v) => { if (!r.win.isDestroyed()) r.win.webContents.send("desk:files", v); };
	async function job(r, id, fn) { const j = { r, stop: false }; jobs.set(id, j); try { return await fn(j); } finally { jobs.delete(id); } }
	const STOP = () => Object.assign(new Error("Stopped."), { stopped: true });

	/* ---------- looking ---------- */
	const FOLDERS = [["home", "Home", () => HOME, "🏠"]].concat([["desktop", "Desktop", "🖥️"], ["documents", "Documents", "📄"], ["downloads", "Downloads", "⬇️"], ["pictures", "Pictures", "🖼️"], [IS_MAC ? "movies" : "videos", IS_MAC ? "Movies" : "Videos", "🎬"], ["music", "Music", "🎵"]].map(x => [x[0], x[1], () => TEST ? path.join(HOME, x[1]) : app.getPath(x[0] === "movies" ? "videos" : x[0]), x[2]]), IS_MAC ? [["applications", "Applications", () => "/Applications", "🚀"], ["icloud", "iCloud Drive", () => path.join(HOME, "Library/Mobile Documents/com~apple~CloudDocs"), "☁️"]] : []);
	const room = async p => { const s = await P.statfs(p); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; };
	async function disks() {
		const out = [], put = async (p, name) => { try { const q = await room(p); if (q.total > 0) out.push(Object.assign({ p, n: name }, q)); } catch (e) {} };
		if (IS_WIN) { await Promise.all("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(c => put(c + ":\\", "Disk " + c + ":"))); return out.sort((a, b) => a.p < b.p ? -1 : 1); }
		let l = [], own = "This Mac"; try { l = await P.readdir("/Volumes"); } catch (e) {} const more = [];
		for (const n of l) { const p = "/Volumes/" + n; try { if (await P.realpath(p) === "/") own = n; else if (!n.startsWith(".") && (await P.stat(p)).isDirectory()) more.push([p, n]); } catch (e) {} }
		await put("/", own); for (const m of more) await put(m[0], m[1]);
		for (const d of out.slice(1)) await P.access(d.p, fs.constants.W_OK).catch(() => { d.ro = 1; }); return out;   /* ro: installer images and the like */
	}
	async function one(dir, n) {
		const p = path.join(dir, n), it = { n }; let st; try { st = await P.lstat(p); } catch (e) { return e.code === "ENOENT" ? null : { n, bad: 1 }; }
		if (st.isSymbolicLink()) { it.l = 1; try { st = await P.stat(p); } catch (e) { it.bad = 1; } }
		it.d = st.isDirectory(); it.m = Math.floor(st.mtimeMs); it.b = Math.floor(st.birthtimeMs); if (it.d) { if (IS_MAC && PACK.test(n)) it.pk = 1; } else { it.s = st.size; if (!IS_WIN && st.size > 0 && st.blocks === 0) it.cl = 1; }
		return it;
	}
	async function list(p) {
		p = abs(p); const names = await P.readdir(p), items = []; for (let i = 0; i < names.length; i += 400) items.push(...await Promise.all(names.slice(i, i + 400).map(n => one(p, n))));
		let q = {}; try { q = await room(p); } catch (e) {} return { path: p, items: items.filter(Boolean).map(x => { if (L.hidden(x.n, p, OS, HOME)) x.h = 1; return x; }), free: q.free };
	}
	async function walk(p, j, each) {   /* everything inside a folder; links are not followed */
		const todo = [p]; while (todo.length) { if (j.stop) throw STOP(); const d = todo.pop(); let l; try { l = await P.readdir(d, { withFileTypes: true }); } catch (e) { j.closed = (j.closed || 0) + 1; continue; }
			for (let i = 0; i < l.length; i += 200) { if (j.stop) throw STOP(); await Promise.all(l.slice(i, i + 200).map(async e => { const q = path.join(d, e.name), dir = e.isDirectory(); if (dir) todo.push(q); await each(q, e.name, dir, d, e.isSymbolicLink()); })); } }
	}

	/* ---------- putting things somewhere ---------- */
	const OWN = ".mes-files-part-";   /* a copy that is not finished yet */
	async function copyFile(from, to) {
		try { await P.copyFile(from, to, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE); } catch (e) { if (e.code !== "EEXIST") await P.rm(to, { force: true }).catch(() => {}); throw e; }
	}
	async function copyTree(from, to, j) {   /* "to" does not exist yet. All or an error */
		if (j.stop) throw STOP(); const st = await P.lstat(from);
		if (st.isSymbolicLink()) { await P.symlink(await P.readlink(from), to); return; }
		if (st.isDirectory()) { await P.mkdir(to); for (const n of await P.readdir(from)) await copyTree(path.join(from, n), path.join(to, n), j); await P.chmod(to, st.mode).catch(() => {}); await P.utimes(to, st.atime, st.mtime).catch(() => {}); return; }
		if (!st.isFile()) throw new Error("This is not a normal file."); await copyFile(from, to);
		if ((await P.stat(to)).size !== st.size) throw new Error("The copy is not complete."); await P.utimes(to, st.atime, st.mtime).catch(() => {}); j.bytes += st.size; j.files++; j.tick();
	}
	/* a copy beside its last name, so a stopped or failed one never looks finished */
	async function copyIn(from, to, j, before) {
		const part = path.join(path.dirname(to), OWN + process.pid + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7));
		try { await copyTree(from, part, j); if (before) await before(); await ren(part, to); } catch (e) { await P.rm(part, { recursive: true, force: true }).catch(() => {}); throw e; }
	}
	/* rename that never writes over something (the system's own one does) */
	async function ren(from, to) { const b = await there(to); if (b) { const a = await P.lstat(from); if (!(a.ino && a.ino === b.ino && a.dev === b.dev && L.fold(path.basename(from)) === L.fold(path.basename(to)))) throw Object.assign(new Error("exists"), { code: "EEXIST" }); } await P.rename(from, to); }
	async function bin(p) {
		if (HIDDEN) { const t = process.env.MES_DESK_TRASH; if (!t) throw new Error("no bin in a test"); let q = path.join(t, path.basename(p)), i = 2; while (await there(q)) q = path.join(t, path.basename(p) + " " + i++); await P.rename(p, q); return; }
		await shell.trashItem(p); if (await there(p)) throw new Error("It is still there.");
	}
	const noBin = e => say(e) === "It is not there any more." ? say(e) : "It could not go to the " + BIN + " (this disk may not have one, or a program is using it). It is still where it was.";

	const DO = {
		start: async () => { const pl = []; for (const f of FOLDERS) { let p = ""; try { p = f[2](); await P.access(p); } catch (e) { continue; } pl.push({ id: f[0], n: f[1], p, i: f[3] }); } return { os: OS, home: HOME, bin: BIN, places: pl, disks: await disks() }; },
		disks, list: (r, p) => list(p),
		watch: (r, dirs) => {
			dirs = [...new Set([].concat(dirs || []).map(abs))].slice(0, 12); const w = r.fwatch = r.fwatch || new Map(); for (const [k, v] of w) if (!dirs.includes(k)) { v.close(); w.delete(k); }
			for (const d of dirs) if (!w.has(d)) try { let t = 0; const x = fs.watch(d, { persistent: false }, () => { clearTimeout(t); t = setTimeout(() => tell(r, { changed: d }), 250); }); x.on("error", () => { x.close(); w.delete(d); tell(r, { changed: d }); }); w.set(d, x); } catch (e) {}
			if (!r.fclose) { r.fclose = true; r.win.once("closed", () => { for (const x of w.values()) x.close(); w.clear(); jobs.forEach(j => { if (j.r === r) j.stop = true; }); }); }
		},
		stop: (r, id) => { const j = jobs.get(id); if (j) j.stop = true; },
		open: async (r, p) => { p = abs(p); await P.lstat(p); if (HIDDEN) return { ran: RUNS.test(p) }; const e = await shell.openPath(p); if (e) throw new Error(e); return {}; },
		runs: (r, p) => RUNS.test(p),
		show: async (r, p) => { p = abs(p); await P.lstat(p); if (!HIDDEN) shell.showItemInFolder(p); },
		term: async (r, p) => { p = abs(p); if (!(await P.stat(p)).isDirectory()) throw new Error("That is not a folder."); if (IS_MAC && !HIDDEN) spawn("/usr/bin/open", ["-a", "Terminal", p], { stdio: "ignore" }).on("error", () => {}); },
		trashcan: () => { if (HIDDEN) return; return IS_MAC ? shell.openPath(path.join(app.getPath("home"), ".Trash")) : shell.openExternal("shell:RecycleBinFolder"); },
		allow: () => { if (IS_MAC && !HIDDEN) return shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"); },
		where: (r, p) => { p = abs(p); return P.stat(p).then(s => ({ dir: s.isDirectory(), p })); },
		size: (r, id, p) => job(r, id, async j => { let s = 0, f = 0, d = 0; p = abs(p); const st = await P.lstat(p); if (!st.isDirectory()) return { s: st.size, f: 1, d: 0 }; const seen = new Set(); await walk(p, j, async (q, n, dir, up, link) => { if (link) return; if (dir) { d++; return; } try { const x = await P.lstat(q); f++; if (x.nlink > 1) { const k = x.dev + ":" + x.ino; if (seen.has(k)) return; seen.add(k); } s += x.size; } catch (e) {} }); return { s, f, d, closed: j.closed || 0 }; }),
		search: (r, id, p, q, hid) => job(r, id, async j => {
			p = abs(p); const m = L.matcher(q); let n = 0, looked = 0, box = [], last = Date.now(); const flush = () => { if (box.length || Date.now() - last > 200) { tell(r, { found: id, items: box, looked }); box = []; last = Date.now(); } };
			const skip = new Set(); await walk(p, j, async (f, name, dir, d) => { looked++; if (!hid && (L.hidden(name, d, OS, HOME) || skip.has(d))) { if (dir) skip.add(f); return; } if (skip.has(d)) { if (dir) skip.add(f); return; } if (dir && IS_MAC && PACK.test(name)) skip.add(f); const it = await one(d, name); if (it && m(it) && n < 3000) { n++; it.in = d; box.push(it); if (n === 3000) j.stop = j.full = true; } if (Date.now() - last > 150) flush(); }).catch(e => { if (!e.stopped) throw e; });
			flush(); return { n, looked, full: !!j.full, closed: j.closed || 0 };
		}),
		thumb: async (r, p, s) => { try { return (await nativeImage.createThumbnailFromPath(abs(p), { width: s || 192, height: s || 192 })).toDataURL(); } catch (e) { return ""; } },
		text: async (r, p) => { const h = await P.open(abs(p), "r"); try { const st = await h.stat(); if (!st.isFile()) return null; const b = Buffer.alloc(Math.min(st.size, 200000)); const { bytesRead } = await h.read(b, 0, b.length, 0); const c = b.subarray(0, bytesRead); if (c[0] === 0xff && c[1] === 0xfe) return { t: c.toString("utf16le").slice(1), more: st.size > b.length }; if (c.subarray(0, 4000).includes(0)) return null; return { t: c.toString("utf8"), more: st.size > b.length }; } finally { await h.close(); } },
		view: async (r, p) => { p = abs(p); const t = TYPES[L.ext(path.basename(p))]; if (!t || !(await P.stat(p)).isFile()) return null; const id = ++viewN + "-" + Math.random().toString(36).slice(2); VIEW.set(id, { p, t }); if (VIEW.size > 60) VIEW.delete(VIEW.keys().next().value); return { url: "/__file/" + id, type: t }; },
		look: async (r, p) => { p = abs(p); await P.lstat(p); if (IS_MAC && !HIDDEN) r.win.previewFile(p); },

		make: async (r, dir, name, folder) => {
			dir = abs(dir); const e = L.badName(name, IS_WIN); if (e) throw new Error(e); const n = L.free(name, L.setOf(await P.readdir(dir)), folder), p = path.join(dir, n);
			if (folder) await P.mkdir(p); else await (await P.open(p, "wx")).close(); return { n, p };
		},
		/* new names in one folder: [[old, new]...]. All are checked first; a chain (a -> b, b -> c) or a swap goes over names of its own */
		rename: async (r, dir, list) => {
			dir = abs(dir); list = list.filter(x => x[0] !== x[1]); const all = await P.readdir(dir), src = L.setOf(list.map(x => x[0])), stay = L.setOf(all.filter(n => !src[L.fold(n)])), to = Object.create(null);
			for (const [a, b] of list) { const e = L.badName(b, IS_WIN); if (e) throw new Error("“" + b + "”: " + e); if (a !== path.basename(a)) throw new Error("That is not a name."); if (stay[L.fold(b)] || to[L.fold(b)]) throw new Error("“" + b + "” is there already."); to[L.fold(b)] = 1; await safe(path.join(dir, a)); await P.lstat(path.join(dir, a)); }
			const via = list.map(([a, b]) => src[L.fold(b)] && L.fold(a) !== L.fold(b)), mid = list.map((x, i) => OWN + process.pid + "-r" + Date.now().toString(36) + i), done = [];
			try { for (let i = 0; i < list.length; i++) if (via[i]) { await ren(path.join(dir, list[i][0]), path.join(dir, mid[i])); done.push([mid[i], list[i][0]]); }
				for (let i = 0; i < list.length; i++) { const a = via[i] ? mid[i] : list[i][0]; await ren(path.join(dir, a), path.join(dir, list[i][1])); done.push([list[i][1], a]); }
			} catch (e) { for (const [now, was] of done.reverse()) await ren(path.join(dir, now), path.join(dir, was)).catch(() => {}); throw new Error(say(e) + " Nothing was renamed."); }
			return list.map(([a, b]) => ({ from: path.join(dir, a), to: path.join(dir, b) }));
		},
		/* copy or move into a folder. how: undefined = say which names are taken, "both" | "replace" | "skip" */
		put: (r, id, from, dir, copy, how) => job(r, id, async j => {
			dir = await P.realpath(abs(dir)); if (!(await P.stat(dir)).isDirectory()) throw new Error("That is not a folder."); from = [...new Set([].concat(from).map(abs))]; if (from.length > 20000) throw new Error("That is a lot at once: up to 20,000 things.");
			const items = [], failed = []; for (const p of from) try { const q = copy ? await real(p) : await safe(p), st = await P.lstat(q); if (st.isDirectory() && L.within(q, dir, IS_WIN)) throw new Error("A folder can't go into itself."); items.push({ n: path.basename(q), d: st.isDirectory(), p: q, dir: path.dirname(q), dev: st.dev }); } catch (e) { failed.push([p, say(e)]); }
			const own = items.filter(x => L.fold(x.dir) === L.fold(dir)), rest = items.filter(x => L.fold(x.dir) !== L.fold(dir)), names = await P.readdir(dir), a = L.plan(rest, names, how); if (a.ask) return { ask: a.ask };
			const todo = a.put.map(x => Object.assign(x, { it: rest[x.i] })); if (copy && own.length) L.plan(own, names.concat(todo.map(x => x.to)), "both").put.forEach(x => todo.push(Object.assign(x, { it: own[x.i] })));
			const made = [], dev = (await P.stat(dir)).dev; let last = 0, left = 0; j.bytes = 0; j.files = 0; j.tick = () => { if (Date.now() - last > 120) { last = Date.now(); tell(r, { job: id, files: j.files, bytes: j.bytes, done: made.length, of: todo.length }); } };
			for (const x of todo) {
				if (j.stop) break; const src = x.it.p, to = path.join(dir, x.to);
				try {
					const old = x.replace && await there(to), away = old && (async () => { if (L.within(to, src, IS_WIN)) throw new Error("What it would replace holds this one."); guard(to); await bin(to).catch(e => { throw new Error("The old one could not go to the " + BIN + ", so nothing was replaced."); }); });
					if (old) { if (L.within(to, src, IS_WIN)) throw new Error("What it would replace holds this one."); }
					if (copy) await copyIn(src, to, j, away);
					else if (x.it.dev === dev) { if (away) await away(); try { await ren(src, to); } catch (e) { if (e.code !== "EXDEV") throw e; await copyIn(src, to, j); await bin(src).catch(() => { left++; }); } }
					else { await copyIn(src, to, j, away); await bin(src).catch(() => { left++; }); }
					made.push({ from: src, to, copy: !!copy, rep: !!old }); j.tick();
				} catch (e) { if (e.stopped) break; failed.push([src, say(e)]); }
			}
			return { made, failed, skipped: a.skipped, stopped: j.stop, left };
		}),
		/* undo of a move: every thing back to where it was, only if that name is free */
		back: async (r, list) => { const failed = [], made = []; for (const x of list) try { const a = await safe(x.to), b = abs(x.from); guard(b); await ren(a, b); made.push({ from: a, to: b }); } catch (e) { failed.push([x.to, e.code === "EXDEV" ? "It was on another disk. The original is in the " + BIN + "." : say(e)]); } return { made, failed }; },
		trash: async (r, list) => { const done = [], failed = []; for (const p of [...new Set([].concat(list))]) try { const q = await safe(p); await P.lstat(q); try { await bin(q); } catch (e) { throw new Error(noBin(e)); } done.push(p); } catch (e) { failed.push([p, say(e)]); } return { done, failed }; },
		/* copied things can be pasted in Finder too (Windows: only inside the program) */
		clip: (r, list) => { list = [].concat(list).map(abs); if (!IS_MAC || HIDDEN) return; const x = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); clipboard.writeBuffer("NSFilenamesPboardType", Buffer.from('<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><array>' + list.map(p => "<string>" + x(p) + "</string>").join("") + "</array></plist>")); },
		drag: async (r, list) => { list = [].concat(list).map(abs); if (!list.length || HIDDEN) return; let icon = nativeImage.createEmpty(); try { icon = await app.getFileIcon(list[0], { size: "normal" }); } catch (e) {} if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(WWW, "icon.png")).resize({ width: 32 }); r.win.webContents.startDrag({ file: list[0], files: list, icon }); }
	};
	on("files", (r, what, ...a) => { if (!Object.prototype.hasOwnProperty.call(DO, what)) throw new Error("not allowed"); return Promise.resolve().then(() => DO[what](r, ...a)).catch(e => { throw new Error(say(e)); }); });

	/* pictures, sound and video for the preview: only files the page asked for by "view", only as these types */
	const VIEW = new Map(); let viewN = 0; const TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", ico: "image/x-icon", mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", mkv: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg" };
	return { serve: async req => {
		const m = /^mes-app:\/\/[^\/]+\/__file\/([\w-]+)$/.exec(req.url), v = m && VIEW.get(m[1]); if (!m) return null; if (!v) return new Response("Not found", { status: 404 }); let st; try { st = await P.stat(v.p); } catch (e) { return new Response("Not found", { status: 404 }); }
		const g = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || ""); let a = 0, b = st.size - 1; if (g && (g[1] || g[2])) { if (g[1]) { a = +g[1]; if (g[2]) b = Math.min(b, +g[2]); } else a = Math.max(0, st.size - +g[2]); if (a > b) return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + st.size } }); }
		const h = { "Content-Type": v.t, "Content-Length": String(b - a + 1), "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'" }; if (g) h["Content-Range"] = "bytes " + a + "-" + b + "/" + st.size;
		return new Response(st.size ? require("stream").Readable.toWeb(fs.createReadStream(v.p, { start: a, end: b })) : "", { status: g ? 206 : 200, headers: h });
	} };
};
