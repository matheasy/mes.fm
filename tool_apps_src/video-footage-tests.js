/* Tests for the Video Editor's "Old footage" search (tool_apps_src/video/footage-lib.js): node tool_apps_src/video-footage-tests.js */
"use strict";
const F = require("./video/footage-lib.js");
let ok = 0, bad = 0;
const t = (c, m) => { if (c) ok++; else { bad++; console.log("FAIL " + m); } };
const eq = (a, b, m) => t(JSON.stringify(a) === JSON.stringify(b), m + ": " + JSON.stringify(a) + " wanted " + JSON.stringify(b));

/* the query */
eq(F.words('  "Pearl Harbor"  attack! AND (B-29) OR *:* '), ['"pearl harbor"', "attack", "and", '"b-29"', "or"], "words: phrases, no commands");
eq(F.words("don’t -x- title:evil]"), ["don't", "x", "title", "evil"], "words: quotes and fields");
eq(F.words("a b c d e f g h i j").length, 8, "at most 8 words");
let q = F.query({ q: "atomic bomb", years: "1950-1959", color: "bw", coll: "prelinger" });
t(/^mediatype:movies AND collection:prelinger AND /.test(q) && /title:atomic OR subject:atomic OR description:atomic/.test(q) && /year:\[1950 TO 1959\]/.test(q) && /"black and white"/.test(q) && /licenseurl:\(\*publicdomain\*/.test(q), "query: collection, words, years, colour, licence");
t(!/licenseurl/.test(F.query({ all: 1 })) && /NOT year:\[1980 TO 2030\]/.test(F.query({})) && !/year:/.test(F.query({ years: "any" })) && /NOT identifier:\(gov\.house\*/.test(F.query({})), "query: without the licence filter; hearings left out");
t(/year:\[1880 TO 1929\]/.test(F.query({ years: "-1929" })) && /year:\[1980 TO 2030\]/.test(F.query({ years: "1980-" })), "query: open ends");
t(/sort%5B%5D=downloads%20desc/.test(F.searchUrl({})) && /sort/.test(F.searchUrl({ q: "dam" })) && /page=3/.test(F.searchUrl({ page: 3 })) && F.searchUrl({ coll: "<x>" }).indexOf("%3Cx") < 0, "address: most watched first; unknown collection ignored");
t(F.YEARS.length < 10 && F.LENS.length < 10 && F.COLLS.length < 10, "short lists (no search box needed)");

/* records */
[["9:15", 555], ["0:09:56", 596], ["1h 21' 03\"", 4863], ["28' 02\"", 1682], ["10 min", 600], ["Approx 45 seconds", 45], ["12 minutes 30 sec", 750], ["", 0], [["3:25"], 205], ["555.58", 555.58]].forEach(x => eq(F.seconds(x[0]), x[1], "length " + x[0]));
eq([F.colour("B&W"), F.colour("b/w"), F.colour("C"), F.colour("color"), F.colour("B&W/C"), F.colour("")], ["B&W", "B&W", "Colour", "Colour", "Colour and B&W", ""], "colour");
eq([F.year({ year: 1951 }), F.year({ date: "ca. 1954" }), F.year({ date: "6/3/2003" }), F.year({})], [1951, 1954, 2003, 0], "year");
eq([F.clock(555), F.clock(3725), F.clock(65.25, 1), F.clock(59.96, 1)], ["9:15", "1:02:05", "1:05.3", "1:00.0"], "clock");
eq([F.parseClock("1:05.5"), F.parseClock("1:00:00"), F.parseClock("12"), F.parseClock("x"), F.parseClock("1:")], [65.5, 3600, 12, null, null], "typed times");
eq([F.lenOk(100, "0-120"), F.lenOk(0, "0-120"), F.lenOk(1800, "1800-"), F.lenOk(0, "")], [true, false, true, true], "length filter");
const R = (l, r) => { const x = F.rights({ licenseurl: l, rights: r }); return [x.id, x.ok, x.credit]; };
eq(R("http://creativecommons.org/licenses/publicdomain/"), ["pd", true, false], "rights: public domain");
eq(R("http://creativecommons.org/publicdomain/mark/1.0/"), ["pd", true, false], "rights: public domain mark");
eq(R("http://creativecommons.org/publicdomain/zero/1.0/"), ["cc0", true, false], "rights: CC0");
eq(R("http://creativecommons.org/licenses/publicdomain/zero/1.0/"), ["cc0", true, false], "rights: CC0, old address");
eq(R("http://creativecommons.org/licenses/by/3.0/"), ["by", true, true], "rights: BY needs credit");
eq(R("http://creativecommons.org/licenses/by-sa/4.0/"), ["by-sa", true, true], "rights: BY-SA");
eq(R("http://creativecommons.org/licenses/by-nc-sa/3.0/"), ["by-nc-sa", false, false], "rights: NC is not for every video");
eq(R("http://creativecommons.org/licenses/by-nd/3.0/")[1], false, "rights: ND is not for cutting");
eq(R("", "Public Domain"), ["pd", true, false], "rights: words of the record");
eq(R("", "Copyright by Josh Morton. Film appears here by his permission.")[1], false, "rights: owner named");
eq(R("", "(c) Young America Films, Inc.; 15Sep48; No renewal shown, may be public domain")[1], false, "rights: maybe is not yes");
eq(R("http://creativecommons.org/licenses/publicdomain/", "Rights owned by Prelinger Archives.")[0], "held", "rights: an owner beats the button");
eq(R("", "Not in the public domain")[1], false, "rights: not public domain");
eq(R(), ["none", false, false], "rights: nothing stated");
["none", "held", "by-nc-nd", "by", "by-sa", "pd"].forEach(id => t(F.rightsText({ id, ok: /^(by|by-sa|pd)$/.test(id), credit: /^by/.test(id) }).length > 30, "rights text " + id));
const it = F.item({ identifier: "DuckandC1951", title: "Duck and Cover", creator: "Archer Productions, Inc.", year: 1951, runtime: "9:15", color: "B&W", licenseurl: "http://creativecommons.org/licenses/publicdomain/", collection: ["prelinger", "fav-x"] });
eq(it.credit, "“Duck and Cover” (1951), Archer Productions, Inc. Public domain. Prelinger Archives, Internet Archive: https://archive.org/details/DuckandC1951", "credit line");
t(F.item({ identifier: "../x" }) === null && F.item(null) === null, "odd ids refused");
eq(F.item({ identifier: "gov.archives.arc.1", creator: "National Archives and Records Administration" }).credit, "“gov.archives.arc.1”. Rights not confirmed. US National Archives, Internet Archive: https://archive.org/details/gov.archives.arc.1", "credit without a licence, owner not twice");
eq(F.plain("<b>A</b>&amp;B<br>C"), "A&B C", "plain text");

eq(F.rank([{ title: "Newsreel" }, { title: "The Drama of Steel" }, { title: "Stainless" }, { title: "Steel: A Symphony" }], "steel").map(x => x.title[0]).join(""), "TSNS", "title matches first");

/* files */
const files = [
	{ name: "A1935.mp4", format: "h.264", size: "69000000", length: "664", width: "640", height: "480" },
	{ name: "A1935_512kb.mp4", format: "512Kb MPEG4", size: "46000000", length: "664", width: "320", height: "240" },
	{ name: "A1935_edit.mp4", format: "HiRes MPEG4", size: "212000000", length: "664", width: "320", height: "240" },
	{ name: "B.mp4", format: "MPEG4", size: "900000000", mtime: "1500000000", length: "10:00", width: "1920", height: "1080" },
	{ name: "B.ia.mp4", format: "h.264 IA", size: "50000000", length: "600", width: "854", height: "480" },
	{ name: "old.mp4", format: "MPEG4", size: "5", mtime: "1048555780" }, { name: "A.mp3", format: "MP3", size: "5" }, { name: "p.mp4", format: "h.264", size: "9", private: "true" }];
const films = F.films(files);
eq(films.map(f => [f.name, f.files.length, f.dur]), [["A1935", 2, 664], ["B", 2, 600]], "copies grouped into films, unplayable ones left out");
eq([F.pick(films[0]).name, F.pick(films[1]).name], ["A1935.mp4", "B.ia.mp4"], "the copy to start with");
eq(F.pick({ dur: 600, files: [{ name: "x", h: 1080, size: 9e9 }, { name: "y", h: 1080, size: 2e9 }] }).name, "y", "only big copies: the lightest");
eq(F.partUrl("id", "a b/c#1.mp4", 1, 2.55), "https://archive.org/download/id/a%20b/c%231.mp4?start=1&end=2.6", "part address");
eq(F.readUrl("id", "x.mp4"), "https://archive.org/cors/id/x.mp4", "read address");
t(F.cost(films[0].files[0], 664, 300, 332).read < 38e6 && F.cost(films[0].files[0], 664, 300, 332).keep < 4e6, "cost of a part");
t(F.checkCost({ read: 1e6, keep: 1e6 }) === "" && /shorter/.test(F.checkCost({ read: 5e8, keep: 5e8 })) && /beginning/.test(F.checkCost({ read: 3e9, keep: 1e6 })), "limits explained");
eq([F.mb(300), F.mb(3.2e6), F.mb(69e6), F.mb(1.5e9)], ["0.1 MB", "3.2 MB", "69 MB", "1.5 GB"], "sizes");
eq(F.fileName({ title: "What: a/b?", year: 1950 }, 65, 80), "What- a-b- (1950) 1.05-1.20.mp4", "file name");
eq([F.shape(368, 480), F.shape(640, 480), F.shape(852, 480)], [[640, 480], [640, 480], [852, 480]], "squeezed copies widened");

/* a hand-made MP4: 10 s of picture at 10 fps (a key frame every second, B-frame style offsets) and sound with a run-up, bytes = sample number */
const u4 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255], bx = (n, ...p) => { const d = p.flat(Infinity); return [...u4(d.length + 8), ...Buffer.from(n), ...d]; }, z = n => Array(n).fill(0);
function film(o) {
	o = o || {};
	const N = 100, M = 200, vs = 20, as = 5;   // interleaved: 1 picture, 2 sounds
	const data = []; for (let i = 0; i < N; i++) { data.push(...Array(vs).fill(i)); data.push(...Array(as).fill(100 + 2 * i & 255), ...Array(as).fill(101 + 2 * i & 255)); }
	const mk = base => {
		const vo = [], ao = []; for (let i = 0; i < N; i++) { vo.push(base + i * 30); ao.push(base + i * 30 + vs); }
		const trak = (id, type, ts, dur, w, codec, elst, stbl) => bx("trak", bx("tkhd", z(12), u4(id), z(4), u4(10000), z(52), u4(w << 16), u4(480 << 16)), bx("edts", bx("elst", z(4), u4(1), u4(10000), u4(elst), u4(65536))),
			bx("mdia", bx("mdhd", z(12), u4(ts), u4(dur), z(4)), bx("hdlr", z(8), [...Buffer.from(type)], z(13)), bx("minf", bx(type === "vide" ? "vmhd" : "smhd", z(8)), bx("dinf", z(8)), bx("stbl", bx("stsd", z(4), u4(1), bx(codec, z(24), [w >> 8, w & 255, 1, 224], z(50))), stbl))));
		const co = o.big ? (l => bx("co64", z(4), u4(l.length), l.map(x => [u4(0), u4(x)]))) : (l => bx("stco", z(4), u4(l.length), l.map(u4)));
		const v = trak(1, "vide", 1000, 10000, o.w || 640, o.codec || "avc1", 200, [bx("stts", z(4), u4(1), u4(N), u4(100)), bx("ctts", z(4), u4(1), u4(N), u4(200)), bx("stss", z(4), u4(10), [...Array(10).keys()].map(i => u4(i * 10 + 1))), bx("stsc", z(4), u4(1), u4(1), u4(1), u4(1)), bx("stsz", z(4), u4(vs), u4(N)), co(vo)]);
		const a = trak(2, "soun", 1000, 10000, 0, "mp4a", 50, [bx("stts", z(4), u4(1), u4(M), u4(50)), bx("stsc", z(4), u4(1), u4(1), u4(2), u4(1)), bx("stsz", z(4), u4(0), u4(M), Array(M).fill(u4(as))), co(ao)]);
		return bx("moov", bx("mvhd", z(12), u4(1000), u4(10000), z(80)), v, o.silent ? [] : a);
	};
	const ft = bx("ftyp", [...Buffer.from("isom")], z(4));
	if (o.tail) return Uint8Array.from([...ft, ...bx("mdat", data), ...mk(ft.length + 8)]);
	const L = mk(0).length; return Uint8Array.from([...ft, ...mk(ft.length + L + 8), ...bx("mdat", data)]);
}
const parse = b => F.parseMoov(b, F.boxes(b, 0, b.length).find(x => x.t === "moov"));
{
	const b = film(), mv = parse(b), P = F.plan(mv, 3.45, 5.05);
	eq([mv.v.n, mv.a.n, mv.v.key.reduce((a, x) => a + x, 0), mv.v.w, mv.v.h], [100, 200, 10, 640, 480], "index read");
	eq(P.v, [30, 51], "pictures from the key frame before the start to the last one shown");
	t(Math.abs(P.lead - 0.65) < 1e-6 && Math.abs(P.len - 1.6) < 1e-6, "lead-in and length " + P.lead + " " + P.len);
	// sound sample i is heard at i * 0.05 - 0.05; the new file's zero is 2.8 s of the film
	eq(P.a[0], 57, "sound starts with the picture");
	eq(film({ big: true }).length > b.length && F.plan(parse(film({ big: true })), 3.45, 5.05).v, [30, 51], "64-bit offsets");
	eq(F.plan(parse(film({ silent: true })), 0, 99).a, null, "silent film"); eq(F.plan(mv, 0, 99).v, [0, 100], "whole film");
	let c = ""; try { F.plan(mv, 50, 60); } catch (e) { c = e.code; } eq(c, "range", "past the end");
	c = ""; try { parse(film({ codec: "mp4v" })); } catch (e) { c = e.code + /old format/.test(e.message); } eq(c, "codectrue", "old codec named");
}
/* the whole way: a server that sends pieces, the new file read back */
function server(b, o) {
	o = o || {}; const st = { sent: 0, stopped: false };
	st.fetch = (u, x) => { st.url = u; if (o.status) return Promise.resolve({ ok: false, status: o.status }); let p = 0;
		return Promise.resolve({ ok: true, status: 200, headers: { get: () => String(b.length) }, body: { getReader: () => ({ read: () => new Promise((res, rej) => {
			if (x.signal.aborted) return rej(new Error("aborted")); x.signal.addEventListener("abort", () => { st.stopped = true; rej(new Error("aborted")); });
			if (o.hang && p > 0) return; if (o.cutAt && p >= o.cutAt) return res({ done: true });
			if (p >= b.length) return res({ done: true }); const c = b.slice(p, p + (o.piece || 97)); p += c.length; st.sent = p; setTimeout(() => res({ done: false, value: c }), 0); }) }) } }); };
	return st;
}
const code = p => p.then(() => "none", e => e.code);
(async () => {
	for (const o of [{}, { tail: true }, { big: true }, { w: 368 }]) {
		const b = film(o), s = server(b), seen = [], r = await F.cutPart({ url: "u", a: 3.45, b: 5.05, fetch: s.fetch, onProgress: p => seen.push(p) });
		const nb = new Uint8Array(await r.blob.arrayBuffer()), n = parse(nb), name = JSON.stringify(o);
		eq([n.v.n, n.a.n], [21, 46], name + " samples in the new file");
		t([...n.v.off].every((x, i) => nb[x] === 30 + i && nb[x + 19] === 30 + i) && [...n.a.off].every((x, i) => nb[x] === ((157 + i) & 255)), name + " every sample points at its own bytes");
		eq([n.v.w, n.v.key[0], n.v.co[0], n.v.shift + 0], [640, 1, 200, 0], name + " picture 4:3, starts on a key frame");
		const top = F.boxes(nb, 0, nb.length); eq(top.map(x => x.t).join(), "ftyp,moov,mdat", name + " boxes"); eq(top[2].e, nb.length, name + " mdat length");
		t(o.tail || s.sent < b.length * 0.8, name + " stops after the part: " + s.sent + " of " + b.length); t(nb.length < b.length, name + " small file"); t(seen.length > 3 && seen[seen.length - 1].need > 0, name + " progress");
	}
	const b = film();
	eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: server(b, { status: 503 }).fetch })), "busy", "busy archive");
	eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: server(b, { status: 403 }).fetch })), "gone", "closed file");
	eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: server(b, { cutAt: film().length - 2900 }).fetch })), "net", "cut off half way");
	let slow = 0; eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: server(b, { hang: true }).fetch, slowMs: 20, deadMs: 80, onSlow: x => { if (x) slow++; } })) + slow, "slow1", "slow archive: told, then given up");
	const ac = new AbortController(), sv = server(b, { hang: true }); setTimeout(() => ac.abort(), 30); eq([await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: sv.fetch, signal: ac.signal })), sv.stopped], ["cancel", true], "cancel stops the download");
	eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: server(Uint8Array.from(Buffer.from("<html>not a film at all, sorry</html>".repeat(9)))).fetch })), "codec", "a web page instead of a film");
	eq(await code(F.cutPart({ url: "u", a: 1, b: 2, fetch: () => Promise.reject(new TypeError("Failed to fetch")) })), "net", "no connection");

	/* stand-in */
	eq([F.mockSearch({}).response.numFound, F.mockSearch({ all: 1 }).response.numFound, F.mockSearch({ q: "dam" }).response.numFound, F.mockSearch({ years: "1950-1959" }).response.numFound], [4, 6, 1, 2], "sample results follow the filters");
	t(F.films(F.mockRecord("sample-kitchen").files)[0].files.length === 2, "sample record");
	/* the editor's own part: a film brought in with its lead-in shows only the chosen part */
	const V = require("./video/lib.js");
	eq(V.creditsText({ credits: [{ id: "a", text: "A" }, { id: "f", text: "F", k: "film" }] }), "Music and sounds:\nA\n\nOld footage:\nF", "credits: footage under its own heading");
	eq(V.creditsText({ credits: [{ id: "f", text: "F", k: "film" }] }), "Old footage:\nF", "credits: only footage");
	console.log("old footage: " + ok + " passed" + (bad ? ", " + bad + " FAILED" : "")); process.exit(bad ? 1 : 0);
})();
