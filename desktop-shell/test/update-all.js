/* node test/update-all.js [program ..] : does every program of the shared shell show the notice? (its www/ has to be built) One line per program; 4 at a time. */
"use strict";
const { start, ok, sleep, done } = require("./drive.js"), http = require("http"), fs = require("fs"), path = require("path"), H = path.resolve(__dirname, "..");
(async () => {
	const all = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(H + "/apps").filter(d => fs.existsSync(H + "/apps/" + d + "/app.json"));
	const srv = http.createServer((q, r) => r.end(JSON.stringify(Object.fromEntries(all.map(a => [a, { v: "99.0.0", what: "Test", sha: {} }]))))); await new Promise(r => srv.listen(0, "127.0.0.1", r)); const q = all.slice();
	const one = async id => {
		if (!fs.existsSync(H + "/out/" + id + "/www/index.html")) return ok(false, id + ": build-www.py first"); let D;
		try { D = await start(id, { env: { MES_DESK_UPDATE: "http://127.0.0.1:" + srv.address().port + "/" } }); await D.until("document.querySelector('.desk-upd')", id, 20000); await sleep(200);
			const r = await D.ev("const c=document.querySelector('.desk-upd'),g=c&&c.querySelector('.is-go'),b=g&&g.getBoundingClientRect();return c&&[document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===g,!!document.querySelector('.desk-upb'),b.right<=innerWidth&&b.bottom<=innerHeight]");
			ok(r && r[0] && r[2], id + ": the card shows and Update can be pressed" + (r && r[1] ? ", with a button in the bar" : ""), r); if (process.env.MES_SHOTS) await D.shot(process.env.MES_SHOTS + "/all-" + id + ".png"); } catch (e) { ok(false, id + ": " + e.message); } finally { if (D) await D.end(); }
	};
	await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) await one(q.shift()); })); srv.close(); done();
})();
