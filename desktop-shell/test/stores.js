/* node test/stores.js [program ..] : the "new version is ready" notice in every kind of copy, with a pretended newer version from a local server:
   copies from mes.fm, the Mac App Store and the Microsoft Store (the button must open the store page and download nothing), in the shared shell with and without a bar of its own,
   and in the programs with a shell of their own (pdf, screenshot, gallery). --live asks the real stores once. ~60 s. Pictures: MES_SHOTS=<folder> */
"use strict";
const { start, ok, sleep, done } = require("./drive.js"), http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), U = require("../src/update.js"), R = path.resolve(__dirname, "../..");
const ALL = { converter: {}, notes: { bar: 1 },
	pdf: { app: R + "/pdf-desktop", url: /index\.html/, bar: 1, env: d => ({ MES_PDF_DATA: d + "/data", MES_PDF_HIDDEN: "1" }) },
	screenshot: { app: R + "/screenshot-desktop/test/app-main.js", url: /index\.html/, bar: 1, env: d => ({ MES_TEST_DIR: d }) },
	gallery: { app: R + "/gallery-desktop", url: /index\.html/, bar: 1, env: d => ({ MES_GALLERY_PROFILE: d + "/data" }) } };
const args = process.argv.slice(2), pick = args.filter(a => ALL[a]), SHOTS = process.env.MES_SHOTS;
const ms = v => ({ Product: { DisplaySkuAvailabilities: [{ Sku: { Properties: { Packages: [{ PackageFullName: "MathEasySolutions.X_1.0.0.0_x64__abc" }, { PackageFullName: "MathEasySolutions.X_" + v + ".0_x64__abc" }] } } }] } }), as = v => ({ resultCount: 1, results: [{ version: v, releaseNotes: "New <b>things</b>" }] });
ok(U.STORES.ms.read(ms("99.0.0")).v === "99.0.0" && U.STORES.mas.read(as("99.0")).v === "99.0", "both stores' answers are understood");
ok(!U.STORES.ms.read({}) && !U.STORES.mas.read({ results: [] }) && !U.STORES.mas.read(null), "an app that is not in the store yet has no new version");
ok(Object.values(U.IDS).every(i => /^\d{10}$/.test(i.asc) && (!i.ms || /^9[A-Z0-9]{11}$/.test(i.ms))), "every number in stores.json looks right");
for (const d of fs.readdirSync(R + "/desktop-shell/apps")) { const f = R + "/desktop-shell/apps/" + d + "/store/listing.json"; if (fs.existsSync(f)) { const a = JSON.parse(fs.readFileSync(f)).asc; if (a) ok(U.IDS[d] && U.IDS[d].asc === String(a), d + ": the App Store number is the one of its listing", [a, U.IDS[d]]); } }
(async () => {
	if (args.includes("--live")) {
		const get = async u => { const r = await fetch(u); return r.ok ? r.json() : null; }, m = U.STORES.ms.read(await get(U.STORES.ms.ask(U.IDS.music))); ok(m && /^\d+\.\d+\.\d+$/.test(m.v), "Microsoft's real answer for MES Music", m);
		const a = U.STORES.mas.read(await get("https://itunes.apple.com/lookup?entity=desktopSoftware&id=497799835")); ok(a && a.v, "Apple's real answer for a Mac program (Xcode)", a && a.v);
	}
	let where = "", down = 0, body = null; const srv = http.createServer((q, r) => { if (q.url.startsWith("/latest")) { if (!body) { r.statusCode = 404; return r.end("{}"); } r.end(JSON.stringify(body)); } else { down++; r.end("x"); } }); await new Promise(r => srv.listen(0, "127.0.0.1", r)); const base = "http://127.0.0.1:" + srv.address().port;
	/* 99: a program started from its test file has no version of its own and says Electron's */
	async function run(id, store) {
		const A = ALL[id], t = id + (store ? " (" + store + "): " : " (mes.fm): "), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mesupd-")); fs.mkdirSync(dir + "/data"); down = 0;
		body = store === "mas" ? as("99.0") : store === "ms" ? ms("99.0.0") : { [id]: { v: "99.0.0", what: "New <b>things</b>", sha: {} } };
		const env = Object.assign({ MES_DESK_UPDATE: base + "/latest", MES_DESK_DL: base + "/dl/", MES_DESK_STORE: store }, A.env ? A.env(dir) : {});
		let D = await start(id, { dir, app: A.app, url: A.url, env });
		try {
			ok(await D.until("document.querySelector('.desk-upd')", "card", 15000), t + "the card shows"); const say = await D.ev("return document.querySelector('.desk-upd').textContent"); ok(/ 99\.0(\.0)? is ready/.test(say) && !(await D.ev("return !!document.querySelector('.desk-upd p b')")), t + "it names the version, as text", say);
			if (A.bar) ok(await D.ev("const b=document.querySelector('.desk-upb'),r=b&&b.getBoundingClientRect();return !!b&&r.width>60&&r.right<=innerWidth&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b"), t + "the button in the bar can be pressed", await D.ev("const b=document.querySelector('.desk-upb'),r=b&&b.getBoundingClientRect();return b&&[r.x,r.y,r.width,r.height,innerWidth]"));
			if (SHOTS) await D.shot(path.join(SHOTS, id + "-" + (store || "site") + ".png"));
			if (store) {
				ok(new RegExp("Open the " + U.STORES[store].name).test(say), t + "the button names the store"); await D.ev("document.querySelector('.desk-upd .is-go').click()"); await sleep(500);
				const o = fs.readFileSync(path.join(dir, "data", "outside.log"), "utf8").trim(); ok(o === U.STORES[store].page(U.IDS[id]) && !/undefined/.test(o), t + "it opens the program's own store page", o); ok(!down, t + "nothing is downloaded");
			}
			await D.ev("[...document.querySelectorAll('.desk-upd button')].pop().click()"); await sleep(300); ok(!(await D.ev("return !!document.querySelector('.desk-upd')")), t + "Later puts the card away"); ok(!D.logs.length, t + "no errors", D.logs.slice(0, 2));
			await D.end(true); D = await start(id, { dir, app: A.app, url: A.url, env }); await sleep(3500);
			ok(!(await D.ev("return !!document.querySelector('.desk-upd')")), t + "after Later it does not come back at the next start"); if (A.bar) ok(await D.ev("return !!document.querySelector('.desk-upb')"), t + "the button in the bar is still there");
			await D.end(true); body = store === "mas" ? { resultCount: 0, results: [] } : store ? null : {}; D = await start(id, { dir, app: A.app, url: A.url, env }); await sleep(2600); ok(!(await D.ev("return !!document.querySelector('.desk-upd,.desk-upb')")), t + "no newer version: nothing shows");
		} finally { await D.end(true); fs.rmSync(dir, { recursive: true, force: true }); }
	}
	for (const id of pick.length ? pick : Object.keys(ALL)) for (const s of ["", "mas", "ms"]) if (!s || U.IDS[id][U.STORES[s] && s === "mas" ? "asc" : "ms"]) await run(id, s);
	srv.close(); done();
})().catch(e => { console.log("FAIL", e.stack); process.exit(1); });
