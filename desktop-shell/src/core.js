/* MES desktop shell: the pure parts, shared by every app (tests: node test/core-tests.js). */
"use strict";
const path = require("path");

const extOf = p => (/\.([a-z0-9]+)$/i.exec(String(p || "")) || ["", ""])[1].toLowerCase();
/* the files this app opens: app.json "types" = [{ name, exts, main?, mime?, uti?, role? }] */
const allExts = cfg => (cfg.types || []).reduce((a, t) => a.concat(t.exts), []).concat(cfg.alsoOpen || []);   /* alsoOpen: read, but never offered as this app's own kind of file */
function canOpen(cfg, p) {
	if (typeof p !== "string" || !p) return false;
	const e = extOf(p); return allExts(cfg).includes(e) || (!!cfg.anyFile && !(cfg.never || []).includes(e));
}
/* the files named on a command line ("open with" on Windows, or a terminal): relative names belong to cwd, switches are skipped */
function filesFromArgv(argv, cwd, cfg, P) {
	P = P || path; const out = [];
	(argv || []).slice(1).forEach(a => {
		if (typeof a !== "string" || !a || a[0] === "-") return;
		if (/^file:\/\//i.test(a)) { try { a = require("url").fileURLToPath(a); } catch (e) { return; } }
		else if (/^[a-z][a-z0-9+.-]+:\/\//i.test(a)) return;
		if (!canOpen(cfg, a)) return;
		const f = P.isAbsolute(a) ? P.normalize(a) : P.resolve(cwd || ".", a);
		if (!out.includes(f)) out.push(f);
	});
	return out;
}
/* Mac and Windows disks ignore capitals; accents may be stored in two ways */
function pathKey(p, platform) { const s = String(p || "").normalize("NFC"); return platform === "darwin" ? s.toLowerCase() : platform === "win32" ? s.replace(/\//g, "\\").toLowerCase() : s; }

/* mes-app://<id>/<path> -> a file inside www, or null */
function assetPath(root, url, P) {
	P = P || path; let u; try { u = new URL(url); } catch (e) { return null; }
	let p; try { p = decodeURIComponent(u.pathname); } catch (e) { return null; }
	if (p === "/" || p === "") p = "/index.html"; if (p.includes("\0") || p.includes("\\")) return null;
	const f = P.join(root, p), rel = P.relative(root, f);
	return rel && !rel.startsWith("..") && !P.isAbsolute(rel) ? f : null;
}
function safeName(n, defExt) {
	let s = String(n || "").replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 200);
	if (!s) s = "Untitled"; return extOf(s) || !defExt ? s : s + "." + defExt;
}
/* a name in a folder and not a way out of it */
const plainName = n => typeof n === "string" && !!n && n !== "." && n !== ".." && !/[\/\\\u0000]/.test(n);
/* Windows reserves these names whatever the ending is */
const reserved = n => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(String(n || ""));
function windowTitle(st, app) { return st && st.name ? (st.dirty ? "● " : "") + st.name + " – " + app : app; }

/* the question asked when a window closes (or the app quits) with unsaved documents */
function closeQuestion(names, what) {
	const n = names.length; if (!n) return null; what = what || "documents";
	return { message: n === 1 ? "Save the changes to " + names[0] + "?" : "Save the changes to " + n + " " + what + "?",
		detail: (n === 1 ? "" : names.slice(0, 8).join("\n") + (n > 8 ? "\n…and " + (n - 8) + " more" : "") + "\n\n") + "Your changes are lost if you don't save them.",
		buttons: [n === 1 ? "Save" : "Save All", "Cancel", "Don't Save"] };
}
function friendly(e, name) {
	const c = e && e.code; name = name || "The file";
	if (c === "EACCES" || c === "EPERM" || c === "EROFS") return name + " can't be written: it is read-only, or another program has it open. Use Save As.";
	if (c === "EBUSY") return name + " is open in another program. Close it there and save again.";
	if (c === "ENOSPC") return "the disk is full.";
	if (c === "ENOENT") return name + " is no longer there (moved, renamed or on a disk that was removed). Use Save As.";
	return String((e && e.message) || e);
}
/* the browser's names for the same problems, which the pages already understand (cloud-files.js: NotFoundError = "was moved or deleted") */
const domName = e => ({ ENOENT: "NotFoundError", EACCES: "NoModificationAllowedError", EPERM: "NoModificationAllowedError", EROFS: "NoModificationAllowedError", ENOSPC: "QuotaExceededError" })[e && e.code] || "";

/* Write over a file without ever leaving half a document behind: the old contents are kept beside in tmpDir until the new ones are
   complete (writing into the same file keeps its Finder tags, permissions and cloud-folder history). */
async function writeSafely(fsp, file, bytes, tmpDir) {
	let old = null; try { old = await fsp.readFile(file); } catch (e) { if (e.code !== "ENOENT") throw e; }
	let bak = null;
	if (old && old.length) { await fsp.mkdir(tmpDir, { recursive: true }); bak = path.join(tmpDir, "before-save-" + process.pid + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6) + path.extname(file)); await fsp.writeFile(bak, old); }
	try {
		await fsp.writeFile(file, bytes);
		const st = await fsp.stat(file); if (st.size !== bytes.length) throw new Error("only part of the file was written.");
	} catch (e) {
		if (old && e.code !== "EACCES" && e.code !== "EPERM" && e.code !== "EROFS") {
			try { await fsp.writeFile(file, old); } catch (e2) { throw new Error(friendly(e, path.basename(file)) + (bak ? " The file as it was before is kept in " + bak : "")); }
		}
		if (bak) await fsp.rm(bak, { force: true }).catch(() => {}); throw e;
	}
	if (bak) await fsp.rm(bak, { force: true }).catch(() => {});
}
/* where the window was, if that is still on a screen */
function fitBounds(b, areas) {
	if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 480 || b.height < 360) return null;
	return areas.some(a => b.x + b.width > a.x + 120 && b.x < a.x + a.width - 120 && b.y >= a.y - 10 && b.y < a.y + a.height - 80) ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
}
/* recent files: newest first, one entry per file, 12 at most ("bm" = the Mac App Store's permission to open it again) */
function pushRecent(list, item, platform, max) {
	const k = pathKey(item.path, platform);
	return [item].concat((list || []).filter(x => x && x.path && pathKey(x.path, platform) !== k)).slice(0, max || 12);
}
/* the endings a Save window offers: the one the document has first, then the others the page can write */
function saveFilters(cfg, name, only) {
	const e = extOf(name), w = (cfg.exactSave || only) && e ? [e] : (cfg.writes || [cfg.defExt]).slice(), nm = x => ((cfg.types || []).find(t => t.exts.includes(x)) || { name: x.toUpperCase() + " file" }).name;
	if (e && !w.includes(e) && (cfg.anyFile || !w.length)) w.unshift(e);
	w.sort((a, b) => (b === e) - (a === e));
	const f = w.map(x => ({ name: nm(x) + " (." + x + ")", extensions: [x] }));
	if (cfg.anyFile) f.push({ name: "All files", extensions: ["*"] });
	return f;
}
module.exports = { extOf, allExts, canOpen, filesFromArgv, pathKey, assetPath, safeName, plainName, reserved, windowTitle, closeQuestion, friendly, domName, writeSafely, fitBounds, pushRecent, saveFilters };
