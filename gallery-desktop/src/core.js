/* MES Gallery desktop: pure helpers (node test/core-tests.js) */
"use strict";
const path = require("path");
const IMAGE = ["jpg", "jpeg", "jpe", "jfif", "png", "apng", "gif", "webp", "avif", "bmp", "heic", "heif", "tif", "tiff", "svg", "ico"];
const VIDEO = ["mp4", "m4v", "mov", "webm", "mkv", "ogv", "3gp", "avi", "wmv", "flv", "mpg", "mpeg", "m2ts", "mts"];
const AUDIO = ["mp3", "m4a", "aac", "wav", "flac", "ogg", "oga", "opus", "weba"];
const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", jpe: "image/jpeg", jfif: "image/jpeg", png: "image/png", apng: "image/apng", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", heic: "image/heic", heif: "image/heif", tif: "image/tiff", tiff: "image/tiff", svg: "image/svg+xml", ico: "image/x-icon",
	mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", mkv: "video/webm", ogv: "video/ogg", "3gp": "video/3gpp", avi: "video/x-msvideo", wmv: "video/x-ms-wmv", flv: "video/x-flv", mpg: "video/mpeg", mpeg: "video/mpeg", m2ts: "video/mp2t", mts: "video/mp2t",
	mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", flac: "audio/flac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", weba: "audio/webm",
	html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", wasm: "application/wasm" };
/* pictures Chromium can't draw: made into a JPEG first */
const CONVERT = ["heic", "heif", "tif", "tiff"];
function ext(name) { const m = /\.([a-z0-9]{1,5})$/i.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
function kindOf(name) { if (/^\./.test(path.basename(name || ""))) return null; const e = ext(name); return IMAGE.includes(e) ? "image" : VIDEO.includes(e) ? "video" : AUDIO.includes(e) ? "audio" : null; }
function mimeOf(name) { return MIME[ext(name)] || "application/octet-stream"; }
/* a path as one safe piece of an address, and back */
function idOf(p) { return Buffer.from(p, "utf8").toString("base64url"); }
function pathOf(id) { return Buffer.from(String(id), "base64url").toString("utf8"); }
/* is p inside dir (or dir itself)? "/a/bc" is not inside "/a/b" */
function inside(dir, p, P) { P = P || path; const r = P.relative(P.resolve(dir), P.resolve(p)); return r === "" || (!!r && r !== ".." && !r.startsWith(".." + P.sep) && !P.isAbsolute(r)); }
/* "bytes=100-" -> [from, to] (both included), null = send everything, false = can't be answered */
function range(h, size) {
	const m = /^bytes=(\d*)-(\d*)$/.exec(h || ""); if (!m || (!m[1] && !m[2])) return null;
	let a, b; if (m[1] === "") { a = Math.max(0, size - +m[2]); b = size - 1; } else { a = +m[1]; b = m[2] === "" ? size - 1 : Math.min(+m[2], size - 1); }
	return a > b || a >= size ? false : [a, b];
}
/* the files among the command line words (Windows: "MES Gallery.exe" "C:\...\a.mp4") */
function filesFromArgv(argv, exists) { return argv.slice(1).filter(a => a && a[0] !== "-" && kindOf(a) && exists(a)); }
function skipDir(name) { return name[0] === "." || /^(node_modules|\$RECYCLE\.BIN|System Volume Information|AppData)$/i.test(name) || /\.(app|photoslibrary|bundle|imovielibrary|fcpbundle)$/i.test(name); }
function merge(saved) {
	const o = { folders: [], bounds: null }; if (!saved || typeof saved !== "object") return o;
	if (Array.isArray(saved.folders)) o.folders = saved.folders.filter(f => f && typeof f.path === "string" && f.path).map(f => ({ path: f.path, bookmark: typeof f.bookmark === "string" ? f.bookmark : "" }));
	const b = saved.bounds; if (b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width >= 400 && b.height >= 300) o.bounds = { x: b.x, y: b.y, width: b.width, height: b.height };
	return o;
}
/* adding a folder that is already inside another one changes nothing; adding a parent replaces its subfolders */
function addFolder(list, f, P) { if (list.some(x => inside(x.path, f.path, P))) return list; return list.filter(x => !inside(f.path, x.path, P)).concat([f]); }
function nat(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }); }
const UTI = { video: ["public.mpeg-4", "com.apple.quicktime-movie", "com.apple.m4v-video", "org.webmproject.webm", "org.matroska.mkv", "public.3gpp"], image: ["public.jpeg", "public.png", "public.heic", "public.heif", "org.webmproject.webp", "com.compuserve.gif", "public.tiff", "com.microsoft.bmp", "public.avif"] };
module.exports = { IMAGE, VIDEO, AUDIO, CONVERT, UTI, ext, kindOf, mimeOf, idOf, pathOf, inside, range, filesFromArgv, skipDir, merge, addFolder, nat };
