/* Reads folders for a program with "disk" in its app.json (apps/storage), in a thread of its own: names, sizes and dates only. Also makes the fingerprints
   for the check for copies. Nothing is written, changed or deleted here. Started from its text (disk.js), so it needs nothing but node's own modules. */
"use strict";
const { parentPort } = require("worker_threads"), fs = (() => { try { return require("original-fs"); } catch (e) { return require("fs"); } })() /* Electron's own fs takes every .asar file for a folder */, path = require("path"), crypto = require("crypto");
const MAC = process.platform === "darwin", WIN = process.platform === "win32", SEP = path.sep;
const CLOUD = /[\/\\](cloudstorage|mobile documents)[\/\\]|onedrive|dropbox|google ?drive|icloud ?drive/i, ICLOUD = /^\/Users\/[^\/]+\/(Desktop|Documents)\//;
/* what must not be counted when the whole disk is looked at: other disks, and places that show the same files a second time */
const SKIP = MAC ? new Set(["/System/Volumes", "/Volumes", "/dev", "/private/var/run", "/.vol", "/.nofollow", "/.resolve", "/Library/Developer/CoreSimulator/Volumes"]) : new Set();
const why = e => e.code === "EPERM" || e.code === "EACCES" ? "The system did not let MES Storage read this" : e.code === "ENOENT" ? "It disappeared while looking" : "Could not be read (" + (e.code || e.message) + ")";

/* o: {roots: [{path, name}], limit: most rows, maxDepth} */
function scan(o) {
	const names = [], parent = [], dir = [], size = [], real = [], time = [], cloud = [], errors = [], skipped = [], bases = {}, seen = new Set(), combo = o.roots.length > 1;
	let files = 0, dirs = 0, bytes = 0, last = 0, cloudN = 0, cloudB = 0;
	const add = (n, p, d, s, r, t, c) => { names.push(n); parent.push(p); dir.push(d); size.push(s); real.push(r); time.push(t); cloud.push(c); return names.length - 1; };
	const tell = (at, force) => { const t = Date.now(); if (!force && t - last < 120) return; last = t; parentPort.postMessage({ type: "progress", id: o.id, p: { files, dirs, bytes, path: at, errors: errors.length } }); };
	if (combo) add(o.name || "Folders", -1, 1, 0, 0, 0, 0);
	const stack = [];
	for (const r of o.roots) {
		const i = add(r.name, combo ? 0 : -1, 1, 0, 0, 0, 0); bases[i] = r.path; let dev = null;
		try { dev = new Set([fs.lstatSync(r.path).dev]); if (r.path === "/" && MAC) dev.add(fs.lstatSync("/System/Volumes/Data").dev); } catch (e) { if (!dev) { errors.push([i, "", why(e)]); continue; } }
		stack.push({ p: r.path, i, d: 0, dev });
	}
	while (stack.length) {
		const j = stack.pop(); let list; dirs++;
		try { list = fs.readdirSync(j.p, { withFileTypes: true }); } catch (e) { errors.push([j.i, "", why(e)]); continue; }
		const base = j.p.endsWith(SEP) ? j.p : j.p + SEP;
		for (const x of list) {
			const p = base + x.name; let link = x.isSymbolicLink(); if (!x.isFile() && !x.isDirectory() && !(WIN && link)) continue;   /* links, pipes, devices take no room */
			let st; try { st = fs.lstatSync(p); } catch (e) { errors.push([j.i, x.name, why(e)]); continue; }
			if (st.isSymbolicLink()) continue;   /* (Windows calls cloud folders links until you look closer) */
			if (st.isDirectory()) {
				if (SKIP.has(p)) { skipped.push(p); continue; }
				if (!j.dev.has(st.dev)) { skipped.push(p); errors.push([j.i, x.name, "This is another disk: look at it by itself"]); continue; }
				if (j.d >= o.maxDepth) { errors.push([j.i, x.name, "Too deep: more than " + o.maxDepth + " folders inside each other"]); continue; }
				stack.push({ p, i: add(x.name, j.i, 1, 0, 0, 0, 0), d: j.d + 1, dev: j.dev }); continue;
			}
			if (!st.isFile()) continue;
			files++;
			/* one file under several names takes its room once */
			let s = st.size, c = 0; if (st.nlink > 1) { const k = st.dev + ":" + st.ino; if (seen.has(k)) s = 0; else seen.add(k); }
			const on = st.blocks * 512;
			if (s && !on && (CLOUD.test(p) || (MAC && ICLOUD.test(p)))) { c = st.size; s = 0; cloudN++; cloudB += c; }   /* only in the cloud: takes no room here */
			else if (s && on && on < s) s = on;   /* compressed files and disk images with holes: what they really take */
			add(x.name, j.i, 0, s, st.size, Math.floor(st.mtimeMs), c); bytes += s;
		}
		tell(j.p);
	}
	tell("", true);
	/* very many files: the small ones are added up per folder, everywhere by the same rule */
	let fold = 0; const n0 = names.length;
	if (n0 > o.limit) {
		for (const t of [16e3, 1e5, 1e6, 1e7, 1e8]) { let n = 0; const f = new Set(); for (let i = 0; i < n0; i++) if (dir[i] || real[i] >= t) n++; else f.add(parent[i]); fold = t; if (n + f.size <= o.limit) break; }
	}
	const N = [], P = [], D = [], S = [], R = [], T = [], C = [], cnt = [], rest = [], to = new Int32Array(n0), sums = new Map();
	const put = (n, p, d, s, r, t, c, k, z) => { N.push(n); P.push(p); D.push(d); S.push(s); R.push(r); T.push(t); C.push(c); cnt.push(k); rest.push(z); return N.length - 1; };
	for (let i = 0; i < n0; i++) {
		if (fold && !dir[i] && real[i] < fold) { let m = sums.get(parent[i]); if (!m) sums.set(parent[i], m = [0, 0, 0, 0]); m[0]++; m[1] += size[i]; m[2] = Math.max(m[2], time[i]); m[3] += cloud[i]; to[i] = -1; continue; }
		to[i] = put(names[i], parent[i] < 0 ? -1 : to[parent[i]], dir[i], size[i], real[i], time[i], cloud[i], dir[i] ? 0 : 1, 0);
	}
	for (const [p, m] of sums) put("(" + m[0] + " small file" + (m[0] > 1 ? "s" : "") + ")", to[p], 0, m[1], m[1], m[2], m[3], m[0], 1);
	const nb = {}; Object.keys(bases).forEach(k => { nb[to[k]] = bases[k]; });
	const r = { names: N.join("\0"), parent: Int32Array.from(P), isDir: Uint8Array.from(D), size: Float64Array.from(S), real: Float64Array.from(R), mtime: Float64Array.from(T), cloud: Float64Array.from(C), cnt: Uint32Array.from(cnt), rest: Uint8Array.from(rest),
		errors: errors.map(e => [to[e[0]], e[1], e[2]]), skipped, bases: nb, combo, fold, files, dirs, cloudN, cloudB };
	parentPort.postMessage({ type: "done", id: o.id, r }, ["parent", "isDir", "size", "real", "mtime", "cloud", "cnt", "rest"].map(k => r[k].buffer));
}
/* quick = a piece from the start and the end: rules out most files of the same size without reading them */
const BUF = Buffer.allocUnsafe(4194304);
function hash(o) {
	const fd = fs.openSync(o.path, "r"), h = crypto.createHash("sha256");
	try {
		const z = fs.fstatSync(fd).size; if (z !== o.size) throw new Error("changed");
		if (o.quick && z > 131072) { for (const at of [0, z - 65536]) h.update(BUF.subarray(0, fs.readSync(fd, BUF, 0, 65536, at))); }
		else for (let at = 0, n; (n = fs.readSync(fd, BUF, 0, BUF.length, at)) > 0; at += n) h.update(BUF.subarray(0, n));
	} finally { fs.closeSync(fd); }
	return h.digest("hex");
}
parentPort.on("message", o => {
	try { if (o.cmd === "scan") scan(o); else parentPort.postMessage({ type: "hash", id: o.id, hex: hash(o) }); }
	catch (e) { parentPort.postMessage({ type: "error", id: o.id, message: e && e.message || String(e) }); }
});
