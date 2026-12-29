/* MES PDF desktop app: the pure parts (tests: node test/core-tests.js). */
"use strict";
const path = require("path");

const isPdf = p => typeof p === "string" && /\.pdf$/i.test(p);

/* the PDF files named on a command line ("open with" on Windows, or a terminal): relative names belong to cwd, switches are skipped */
function filesFromArgv(argv, cwd, P) {
	P = P || path; const out = [];
	(argv || []).slice(1).forEach(a => {
		if (typeof a !== "string" || !a || a[0] === "-") return;
		if (/^file:\/\//i.test(a)) { try { a = require("url").fileURLToPath(a); } catch (e) { return; } }
		if (/^mespdf:/i.test(a) || !isPdf(a)) return;
		const f = P.isAbsolute(a) ? P.normalize(a) : P.resolve(cwd || ".", a);
		if (!out.includes(f)) out.push(f);
	});
	return out;
}
/* mes.fm/pdf's "Open in app" button: mespdf://open?name=<file>&size=<bytes>, sent right after the page saved that file to Downloads.
   Any website can send such a link, so it only ever names a file (no folders) and the size has to fit to the byte. */
function parseLink(u) {
	let x; try { x = new URL(u); } catch (e) { return null; } if (x.protocol !== "mespdf:" || (x.hostname || x.pathname.replace(/\W/g, "")) !== "open") return null;
	const name = (x.searchParams.get("name") || "").split(/[\\/]/).pop().slice(0, 255), size = Number(x.searchParams.get("size"));
	return isPdf(name) && Number.isInteger(size) && size > 0 ? { name, size } : {};
}
const linkFromArgv = argv => (argv || []).find(a => typeof a === "string" && /^mespdf:/i.test(a)) || "";
/* the download it means among [{ file, size, mtimeMs }]: same size, saved in the last 10 minutes, and its name or "name (1)"; the newest */
function pickDownload(list, want, now) {
	const base = want.name.normalize("NFC").replace(/\.pdf$/i, "").toLowerCase();
	return list.filter(f => f.size === want.size && now - f.mtimeMs < 600000 && f.file.normalize("NFC").toLowerCase().replace(/\.pdf$/, "").replace(/ ?\(\d+\)$/, "") === base.replace(/ ?\(\d+\)$/, "")).sort((a, b) => b.mtimeMs - a.mtimeMs)[0] || null;
}
/* Mac and Windows disks ignore capitals; accents may be stored in two ways */
function pathKey(p, platform) { const s = String(p || "").normalize("NFC"); return platform === "darwin" ? s.toLowerCase() : platform === "win32" ? s.replace(/\//g, "\\").toLowerCase() : s; }

/* mes-app://pdf/<path> -> a file inside www, or null */
function assetPath(root, url, P) {
	P = P || path; let u; try { u = new URL(url); } catch (e) { return null; }
	let p; try { p = decodeURIComponent(u.pathname); } catch (e) { return null; }
	if (p === "/" || p === "") p = "/index.html"; if (p.includes("\0") || p.includes("\\")) return null;
	const f = P.join(root, p), rel = P.relative(root, f);
	return rel && !rel.startsWith("..") && !P.isAbsolute(rel) ? f : null;
}
function safeName(n) {
	let s = String(n || "").replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^[.\s]+|[.\s]+$/g, "");
	if (!s || s.toLowerCase() === "pdf") s = "document"; return isPdf(s) ? s : s + ".pdf";
}
function windowTitle(st) { return st && st.name ? (st.dirty ? "● " : "") + st.name + " – MES PDF" : "MES PDF"; }

/* the question asked when the window closes with unsaved PDFs */
function closeQuestion(names) {
	const n = names.length; if (!n) return null;
	return { message: n === 1 ? "Save the changes to " + names[0] + "?" : "Save the changes to " + n + " PDFs?",
		detail: (n === 1 ? "" : names.slice(0, 8).join("\n") + (n > 8 ? "\n…and " + (n - 8) + " more" : "") + "\n\n") + "Your changes are lost if you don't save them.",
		buttons: [n === 1 ? "Save" : "Save all", "Cancel", "Don't save"] };
}
function friendly(e, name) {
	const c = e && e.code; name = name || "The file";
	if (c === "EACCES" || c === "EPERM" || c === "EROFS") return name + " can't be written: it is read-only, or another program has it open. Use Save As.";
	if (c === "EBUSY") return name + " is open in another program. Close it there and save again.";
	if (c === "ENOSPC") return "the disk is full.";
	if (c === "ENOENT") return name + " is no longer there (moved, renamed or on a disk that was removed). Use Save As.";
	return String((e && e.message) || e);
}
const stamp = st => st.size + ":" + Math.round(st.mtimeMs);

/* Write over a file without ever leaving half a PDF behind: the old contents are kept beside in tmpDir until the new ones are complete
   (writing into the same file keeps its Finder tags, permissions and cloud-folder history). */
async function writeSafely(fsp, file, bytes, tmpDir) {
	if (!bytes || bytes.length < 5 || Buffer.from(bytes.slice(0, 5)).toString("latin1") !== "%PDF-") throw new Error("the new PDF is not complete, so nothing was written.");
	let old = null; try { old = await fsp.readFile(file); } catch (e) { if (e.code !== "ENOENT") throw e; }
	let bak = null;
	if (old) { await fsp.mkdir(tmpDir, { recursive: true }); bak = path.join(tmpDir, "before-save-" + process.pid + "-" + Date.now() + ".pdf"); await fsp.writeFile(bak, old); }
	try {
		await fsp.writeFile(file, bytes);
		const st = await fsp.stat(file); if (st.size !== bytes.length) throw new Error("only part of the PDF was written.");
	} catch (e) {
		if (old && e.code !== "EACCES" && e.code !== "EPERM" && e.code !== "EROFS") {
			try { await fsp.writeFile(file, old); } catch (e2) { throw new Error(friendly(e, path.basename(file)) + " The PDF as it was before is kept in " + bak); }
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
/* recent PDFs, newest first: [{ path, time, bm }] ("bm" = the Mac's bookmark: finds a moved file, and in the App Store build it is the permission to open it again) */
function pushRecent(list, item, platform, max) { return [item].concat(dropRecent(list, item.path, platform)).slice(0, max || 30); }
function dropRecent(list, p, platform) { const k = pathKey(p, platform); return (list || []).filter(x => pathKey(x.path, platform) !== k); }
function readRecent(text) { let j; try { j = JSON.parse(text); } catch (e) {} j = j && typeof j === "object" ? j : {}; return { off: !!j.off, list: (Array.isArray(j.list) ? j.list : []).filter(x => x && isPdf(x.path)).map(x => ({ path: x.path, time: Number(x.time) || 0, bm: typeof x.bm === "string" ? x.bm : undefined })) }; }
/* menu lines: the file name, with its folder when two have the same name; "&" would underline the next letter */
function recentLabels(list, P) { P = P || path; const n = {}; list.forEach(x => { const b = P.basename(x.path).toLowerCase(); n[b] = (n[b] || 0) + 1; }); return list.map(x => { const b = P.basename(x.path); return (n[b.toLowerCase()] > 1 ? b + " \u2013 " + P.basename(P.dirname(x.path)) : b).replace(/&/g, "&&"); }); }
/* why a recent PDF did not open -> the question */
function recentTrouble(code, name, mac) {
	if (code === "EACCES" || code === "EPERM") return { message: (mac ? "macOS" : "This computer") + " did not let MES PDF open " + name, detail: "Choose the file once more: that gives MES PDF permission to open it." };
	return { message: name + " is not there any more", detail: "It was moved, renamed or deleted, or it is on a disk that is not connected. Choose it where it is now, or take it off the list." };
}
/* a program started from a disk image, or by macOS from a hidden copy because it was never moved out of Downloads, can't be the default */
const strayApp = exe => /^\/Volumes\/|\/AppTranslocation\//.test(exe);
module.exports = { pushRecent, dropRecent, readRecent, recentLabels, recentTrouble, strayApp, parseLink, linkFromArgv, pickDownload, isPdf, filesFromArgv, pathKey, assetPath, safeName, windowTitle, closeQuestion, friendly, stamp, writeSafely, fitBounds };
