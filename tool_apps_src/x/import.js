#!/usr/bin/env node
// Builds mes.fm/x/data (index.json + c<k>.json) for the MES X Archive page (mes.fm/x). Uses lib.js (MESX), so the page and this share one parser.
//
// The full history comes from the owner's own X data archive (X: Settings > Your account > Download an archive of your data). Nothing
// is scraped from x.com: X has no keyless API, and its terms forbid scraping. The archive's data/tweets.js (+ tweets-part1.js ... for big
// accounts) holds every post. The zip itself can stay where it is (it holds videos and can be many GB): only the small text files are read.
//
//   node tool_apps_src/x/import.js ~/Downloads/twitter-2026-12-20-....zip            dry run: what would change
//   node tool_apps_src/x/import.js ~/Downloads/twitter-2026-12-20-....zip --apply    writes mes.fm/x/data
//   node tool_apps_src/x/import.js <unzipped archive folder | tweets.js ...> --apply
//
// Newer posts after an archive (or before one exists): single posts can be added from X's public syndication answer
// (cdn.syndication.twimg.com/tweet-result, the one X's own embeds and mes.fm/api/x-media.js use):
//   node tool_apps_src/x/import.js --seed --apply      every https://x.com/MathEasySolns/status/<id> link found in this repo
//                                                      (mirror pages, sections.mjs, the Telegram archive) that the data lacks
//   node tool_apps_src/x/import.js --id 1234 5678 --apply
// Existing data is always kept and merged (the archive copy of a post beats a syndication copy).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), os = require('os');
const X = require('./lib.js');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'mes.fm', 'x', 'data');
const args = process.argv.slice(2);
const APPLY = args.includes('--apply'), SEED = args.includes('--seed');
const idsArg = [], inputs = [];
for (let k = 0; k < args.length; k++) {
	const a = args[k];
	if (a === '--id') { while (args[k + 1] && /^\d+$/.test(args[k + 1])) idsArg.push(args[++k]); }
	else if (!a.startsWith('--')) inputs.push(a.replace(/^~(?=\/)/, os.homedir()));
}

// ---------- zip (reads only the central directory and the entries we want; zip64 aware) ----------
function zipEntries(file) {
	const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size;
	const tail = Math.min(size, 65557 + 20), buf = Buffer.alloc(tail);
	fs.readSync(fd, buf, 0, tail, size - tail);
	let e = -1;
	for (let i = tail - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
	if (e < 0) throw new Error(file + ': not a zip file');
	let count = buf.readUInt16LE(e + 10), cdSize = buf.readUInt32LE(e + 12), cdOff = buf.readUInt32LE(e + 16);
	if (cdOff === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) {
		const loc = e - 20;
		if (loc >= 0 && buf.readUInt32LE(loc) === 0x07064b50) {
			const z64 = Number(buf.readBigUInt64LE(loc + 8)), r = Buffer.alloc(56);
			fs.readSync(fd, r, 0, 56, z64);
			if (r.readUInt32LE(0) !== 0x06064b50) throw new Error('bad zip64 record');
			count = Number(r.readBigUInt64LE(32)); cdSize = Number(r.readBigUInt64LE(40)); cdOff = Number(r.readBigUInt64LE(48));
		}
	}
	const cd = Buffer.alloc(cdSize);
	fs.readSync(fd, cd, 0, cdSize, cdOff);
	const out = [];
	for (let p = 0, n = 0; n < count && p + 46 <= cd.length; n++) {
		if (cd.readUInt32LE(p) !== 0x02014b50) break;
		const method = cd.readUInt16LE(p + 10), nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
		let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24), off = cd.readUInt32LE(p + 42);
		const name = cd.slice(p + 46, p + 46 + nl).toString('utf8');
		let x = p + 46 + nl; const xe = x + xl;
		while (x + 4 <= xe) {   // zip64 extra field
			const id = cd.readUInt16LE(x), len = cd.readUInt16LE(x + 2);
			if (id === 1) { let q = x + 4; if (usize === 0xffffffff) { usize = Number(cd.readBigUInt64LE(q)); q += 8; } if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(q)); q += 8; } if (off === 0xffffffff) off = Number(cd.readBigUInt64LE(q)); }
			x += 4 + len;
		}
		out.push({ name, method, csize, usize, off });
		p = xe + cl;
	}
	return {
		list: out,
		read(ent) {
			const h = Buffer.alloc(30); fs.readSync(fd, h, 0, 30, ent.off);
			if (h.readUInt32LE(0) !== 0x04034b50) throw new Error('bad local header: ' + ent.name);
			const start = ent.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), data = Buffer.alloc(ent.csize);
			fs.readSync(fd, data, 0, ent.csize, start);
			if (ent.method === 0) return data;
			if (ent.method === 8) return zlib.inflateRawSync(data);
			throw new Error(ent.name + ': unsupported zip method ' + ent.method);
		},
		close() { fs.closeSync(fd); },
	};
}

// ---------- archive -> posts ----------
const TWEETS_RE = /(^|\/)data\/tweets(-part\d+)?\.js$|(^|\/)tweets(-part\d+)?\.js$/;
function fromArchive(input) {
	const posts = [], users = [], notes = [];
	let genDate = '';
	const st = fs.statSync(input);
	const take = (name, text) => {
		if (/(^|\/)account\.js$/.test(name)) users.push(X.archiveUser(text));
		else if (/(^|\/)note-tweet\.js$/.test(name)) notes.push(text);
		else if (/(^|\/)manifest\.js$/.test(name)) { const m = /"generationDate"\s*:\s*"([^"]+)"/.exec(text); if (m && !isNaN(Date.parse(m[1]))) genDate = m[1]; }
		else if (TWEETS_RE.test(name)) { const p = X.parseArchiveJs(text); posts.push(...p); console.log(`  ${name}: ${p.length} posts`); }
	};
	if (st.isDirectory()) {
		const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
			const f = path.join(d, e.name);
			if (e.isDirectory()) { if (!/media|assets/i.test(e.name)) walk(f); }
			else if (/\.js$/.test(e.name)) take(path.relative(input, f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8'));
		});
		walk(input);
	} else if (/\.zip$/i.test(input)) {
		const z = zipEntries(input);
		z.list.filter((e) => TWEETS_RE.test(e.name) || /(^|\/)data\/(account|note-tweet|manifest)\.js$/.test(e.name)).forEach((e) => take(e.name, z.read(e).toString('utf8')));
		z.close();
	} else take(path.basename(input), fs.readFileSync(input, 'utf8'));
	const full = notes.reduce((a, t) => a + X.applyNotes(posts, t), 0);
	if (notes.length) console.log(`  note-tweet.js: whole text put back on ${full} long posts`);
	const u = users.filter(Boolean)[0];
	if (u && u.toLowerCase() !== X.USER.toLowerCase()) throw new Error(`This archive is @${u}'s, not @${X.USER}'s.`);
	posts.archiveDate = genDate;
	return posts;
}

// ---------- syndication (single posts) ----------
function token(id) { return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, ''); }
async function syndication(id) {
	for (let tries = 0; tries < 3; tries++) {
		const r = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${token(id)}&lang=en`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; mes.fm/1.0; +https://mes.fm)' } });
		if (r.status === 404) return null;
		if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 15000)); continue; }
		if (!r.ok) throw new Error('HTTP ' + r.status);
		const txt = await r.text();
		if (!txt.trim()) return null;
		const j = JSON.parse(txt);
		if (!j.user || String(j.user.screen_name).toLowerCase() !== X.USER.toLowerCase()) return null;   // someone else's post
		return X.normalize(j);
	}
	throw new Error('rate limited');
}
function repoIds() {
	const found = new Set(), re = /(?:x|twitter)\.com\/MathEasySolns\/status(?:es)?\/(\d{6,25})/gi;
	const skip = /^(node_modules|\.git|_https?_.*|x)$/;
	const walk = (d) => {
		for (const e of fs.readdirSync(d, { withFileTypes: true })) {
			if (skip.test(e.name)) continue;
			const f = path.join(d, e.name);
			if (e.isDirectory()) walk(f);
			else if (/\.(html|json|mjs|md)$/.test(e.name) && fs.statSync(f).size < 30e6) { let m; const s = fs.readFileSync(f, 'utf8'); re.lastIndex = 0; while ((m = re.exec(s))) found.add(m[1]); }
		}
	};
	walk(path.join(ROOT, 'mes.fm'));
	return [...found];
}

// ---------- existing data ----------
let oldArchiveDate = '';
function existing() {
	try {
		const idx = JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8'));
		oldArchiveDate = idx.archiveDate || '';
		return idx.chunks.flatMap((c) => JSON.parse(fs.readFileSync(path.join(OUT, c.f), 'utf8')).posts);
	} catch (e) { return []; }
}

(async () => {
	const old = existing(), have = new Map(old.map((p) => [p.i, p]));
	let add = [];
	// When the archive was made (data/manifest.js generationDate, or the newest archive post): shown on the page as "Last X archive uploaded".
	// Kept as it was when only --seed / --id add single posts.
	let archiveDate = oldArchiveDate;
	for (const inp of inputs) {
		console.log('Reading ' + inp);
		const got = fromArchive(inp); add.push(...got);
		const d = got.archiveDate || (got.length ? new Date(Math.max(...got.map((p) => p.d || 0)) * 1000).toISOString() : '');
		if (d && (!archiveDate || d > archiveDate)) archiveDate = d;
	}
	let ids = idsArg.slice();
	if (SEED) ids.push(...repoIds());
	ids = [...new Set(ids)].filter((id) => !have.has(id) && !add.some((p) => p.i === id));
	if (ids.length) console.log(`Asking X's embed answer for ${ids.length} single post(s)…`);
	let k = 0, gone = 0;
	for (const id of ids) {
		try { const p = await syndication(id); if (p) add.push(p); else gone++; } catch (e) { console.log(`  ${id}: ${e.message}`); }
		if (++k % 25 === 0) console.log(`  ${k}/${ids.length}`);
		await new Promise((ok) => setTimeout(ok, 350));
	}
	if (gone) console.log(`  ${gone} not available (deleted, private or another account's)`);
	const newIds = add.filter((p) => !have.has(p.i)).length;
	// Our own small copies of post pictures (mes.fm/x/thumbs/<id>.webp, made from the archive's tweets_media by make_x_thumbs.py).
	const TH = path.join(OUT, '..', 'thumbs'), thumbs = new Set(fs.existsSync(TH) ? fs.readdirSync(TH).filter((f) => /^\d+\.webp$/.test(f)).map((f) => f.slice(0, -5)) : []);
	const all = old.concat(add); all.forEach((p) => { if (thumbs.has(p.i)) p.th = 1; else delete p.th; });
	if (thumbs.size) console.log(`  ${thumbs.size} picture thumbnails on mes.fm`);
	const out = X.buildData(all);
	if (archiveDate) { out.index.archiveDate = archiveDate; console.log('  archive made ' + archiveDate); }
	console.log(`Data now: ${out.index.count} posts (${newIds} new, ${out.index.fromArchive} from an archive), ${out.chunks.length} chunk file(s).`);
	console.log('  kinds:', JSON.stringify(out.index.kinds), ' years:', JSON.stringify(out.index.years));
	if (!APPLY) { console.log('Dry run: add --apply to write ' + path.relative(ROOT, OUT)); return; }
	fs.mkdirSync(OUT, { recursive: true });
	const keep = new Set(['index.json']);
	let bytes = 0;
	for (const c of out.chunks) { const s = JSON.stringify(c.data); fs.writeFileSync(path.join(OUT, c.file), s); keep.add(c.file); bytes += s.length; }
	for (const f of fs.readdirSync(OUT)) if (/^c\d+\.json$/.test(f) && !keep.has(f)) fs.unlinkSync(path.join(OUT, f));
	fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(out.index));
	console.log(`Wrote ${path.relative(ROOT, OUT)} (${Math.round(bytes / 1024)} KB). The page needs no rebuild.`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
