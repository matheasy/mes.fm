/* The worker around mesdec.js: one file at a time, asked in turn. The file (a Blob, on the disk) is read through a 4 MB window. */
"use strict";
/* an iPhone answers the app's own files with status 0, which the loader takes for an error */
var fetch0 = self.fetch; self.fetch = function (u, o) { return fetch0(u, o).then(function (r) { return r.status ? r : r.arrayBuffer().then(function (b) { return new Response(b, { status: 200, headers: { "Content-Type": /wasm/.test(String(u && u.url || u)) ? "application/wasm" : "application/octet-stream" } }); }); }); };
importScripts("mesdec.js");
var M = null, blob = null, wins = [], WIN = 4194304, rd = new FileReaderSync();
function read(at, to, n) {
	var w = wins.find(function (x) { return at >= x.at && at < x.at + x.u.length; });
	if (!w) { try { w = { at: at, u: new Uint8Array(rd.readAsArrayBuffer(blob.slice(at, at + WIN))) }; } catch (e) { return -1; } wins.unshift(w); if (wins.length > 3) wins.pop(); }
	var o = at - w.at, k = Math.min(n, w.u.length - o); M.HEAPU8.set(w.u.subarray(o, o + k), to); return k;
}
var err = function () { return new Error(M.UTF8ToString(M._mes_error()) || "This file can't be read."); };
function piece(kind) {
	var g = M._mes_get, n = g(0), p = M._mes_data(); if (kind === 2) { var len = n * g(7) * 4; return { kind: "sound", t: g(1), n: n, rate: g(6), ch: g(7), data: M.HEAPU8.slice(p, p + len).buffer }; }
	return { kind: "picture", t: g(1), d: g(2), w: g(3), h: g(4), rgba: !!g(5), prim: g(8), trc: g(9), mat: g(10), full: !!g(11), data: M.HEAPU8.slice(p, p + n).buffer };
}
var DO = {
	open: async function (a) {
		if (!M) M = await MESDec({ mesRead: read, locateFile: function (f) { return f; } }); blob = a.blob; wins = [];
		var s = M.stringToNewUTF8(String(a.name || "file")), e = M._mes_open(blob.size, s); M._free(s); if (e) throw err(); return JSON.parse(M.UTF8ToString(M._mes_info()));
	},
	pick: function (a) { if (M._mes_pick(a.v, a.a)) throw err(); return true; },
	seek: function (a) { return M._mes_seek(a.t); },
	/* a handful of pieces at once: at most `max` pictures or about a second of sound */
	next: function (a) { var out = [], pics = 0, snd = 0; while (pics < (a.max || 1) && snd < 60) { var k = M._mes_next(a.still ? 1 : 0); if (k < 0) throw err(); if (!k) { out.push(null); break; } out.push(piece(k)); if (k === 1) pics++; else snd++; } return out; },
	tiles: function () { var k = M._mes_tiles(); if (k < 0) throw err(); if (!k) return null; var p = piece(1); p.rot = M._mes_get(1); return p; },
	close: function () { if (M) M._mes_close(); blob = null; wins = []; return true; }
};
var line = Promise.resolve();
onmessage = function (e) {
	var id = e.data.id, job = line.then(function () { return DO[e.data.what](e.data.arg || {}); });
	line = job.then(function (v) { var t = []; (Array.isArray(v) ? v : [v]).forEach(function (x) { if (x && x.data instanceof ArrayBuffer) t.push(x.data); }); postMessage({ id: id, value: v }, t); }, function (x) { postMessage({ id: id, error: /memory|OOM|Aborted/i.test(x && x.message) ? "This file needs more memory than there is." : x && x.message || String(x) }); });
};
