/* node apps/photo/test.js : the real MES Photo Editor app in a hidden window */
"use strict";
const { FAINT, start, ok, sleep, done, tmp } = require("../../test/drive.js"), fs = require("fs"), path = require("path"), zlib = require("zlib"), CFG = require("./app.json");
/* a small PNG made here: left half red, right half blue */
function png(w, h) {
	const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
	const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), d.length + 8); return o; };
	const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w * 3 + 1) + 1 + x * 3 + (x < w / 2 ? 0 : 2)] = 255;
	const H = Buffer.alloc(13); H.writeUInt32BE(w, 0); H.writeUInt32BE(h, 4); H[8] = 8; H[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", H), part("IDAT", zlib.deflateSync(raw)), part("IEND", Buffer.alloc(0))]);
}
const size = f => { const b = fs.readFileSync(f); return b.toString("latin1", 1, 4) === "PNG" ? b.readUInt32BE(16) + "x" + b.readUInt32BE(20) : b.toString("latin1", 0, 4); };
(async () => {
	const dir = tmp("photo"), f = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; }, orig = png(400, 300), a = f("Beach.png", orig), b = f("Two.png", png(200, 200)), gif = f("Dot.gif", Buffer.from("R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAkQBADs=", "base64")), bad = f("broken.jpg", "not a picture"), out = path.join(dir, "out"); fs.mkdirSync(out);
	const D = await start("photo", { dir, files: [a], env: { MES_DESK_SAVE: out, MES_DESK_PDF: path.join(dir, "p.pdf") } }), name = "PE.doc&&PE.doc.name", rep = () => D.ev("const r=MESDesk.report();return [r.name,r.path,r.dirty]");
	const open = async (p, n) => { D.second([p]); await D.until("MESDesk.report().name===" + JSON.stringify(n), n + " opens"); };
	try {
		await D.until("PE.doc && PE.doc.w===400", "the picture given at launch"); await D.until("MESDesk.report().path", "its file is linked");   /* a few ms after the picture shows */
		ok(JSON.stringify(await rep()) === JSON.stringify(["Beach.png", a, false]), "it belongs to its file and is not changed", await rep());
		ok(await D.ev("const r=document.getElementById('pe').getBoundingClientRect();return r.width===innerWidth&&r.height===innerHeight"), "the editor fills the window");
		ok(await D.ev("return ['pe-menubar','pe-winbtn','pe-fsbtn','pe-projst'].every(i=>!document.getElementById(i).getClientRects().length) && !document.querySelector('.tu-seo') && !document.querySelector('[role=switch]:not([hidden])')"), "no web-only buttons");
		const more = await D.ev("const s=()=>[...document.querySelectorAll('.pe-cmenu .pe-item')].map(x=>x.textContent).join('|');document.getElementById('pe-more').click();const a=s();[...document.querySelectorAll('.pe-cmenu .pe-item')].find(x=>/Show all/.test(x.textContent)).click();document.querySelectorAll('.pe-cmenu').forEach(x=>x.remove());await new Promise(r=>setTimeout(r,200));const b=document.getElementById('pe-share').getClientRects().length;document.getElementById('pe-compactbtn').click();return a+'#'+b"); ok(/Full screen/.test(more) && !/link|cloud/i.test(more) && /#0$/.test(more), "the \u22ef menu offers no upload and no cloud, not with all buttons shown either", more);
		const want = JSON.stringify(CFG.menu).match(/"cmd":"[^"]+"/g).map(x => x.slice(7, -1)), miss = await D.ev("return " + JSON.stringify(want) + ".filter(c=>!MESDesk.has(c))"); ok(want.length > 80 && !miss.length, "every menu line has its command", miss);
		/* a flat picture is saved into its own file, like any picture program */
		await D.ev("PE.setActive(PE.doc.layers[0].id);await MESDesk.run('image.rotate-90-clockwise');return 1"); ok((await rep())[2] === true, "a change makes it unsaved");
		ok(await D.ev("return MESDesk.save()") === true && size(a) === "300x400" && !D.asked().length && (await rep())[2] === false, "Save writes the turned picture into Beach.png", [size(a), D.asked()]);
		/* with layers: the choice between a project and a flat picture */
		await D.ev("const L=PE.makeLayer({type:'text',name:'Hello',text:Object.assign(JSON.parse(JSON.stringify(PE.TEXTDEF)),{s:'Hello',text:'Hello',size:60}),w:4,h:4});PE.renderText(L);L.cx=150;L.cy=100;PE.addLayer(L);PE.commit('Text');return 1");
		const before = fs.readFileSync(a); D.answers([2]); ok(await D.ev("return MESDesk.save()") === false && !Buffer.compare(before, fs.readFileSync(a)) && /Keep the layers/.test(D.asked().pop().message), "a picture with layers: Save asks first, Cancel changes nothing");
		D.answers([0]); ok(await D.ev("return MESDesk.save()") === true && size(path.join(out, "Beach.mesproj")).startsWith("PK") && !Buffer.compare(before, fs.readFileSync(a)), "Save as a Project writes Beach.mesproj, the picture stays", fs.readdirSync(out)); ok((await rep())[0] === "Beach.mesproj" && !(await rep())[2], "the tab now belongs to the project", await rep());
		await D.ev("await MESDesk.run('filter.pixelate');return 1"); await sleep(200); ok(await D.ev("return PE.modalOpen()"), "a filter from the program's menu opens its window"); await D.first.key("Escape", "Escape"); await D.ev("const b=[...document.querySelectorAll('.pe-modal button')].find(x=>/Cancel/.test(x.textContent));if(b)b.click();return 1");
		const n0 = D.asked().length; await D.ev("PE.duplicateLayer();return 1"); ok(await D.ev("return MESDesk.save()") === true && D.asked().length === n0 && !(await rep())[2], "the next Save goes into the project without a question");
		/* tabs, and opening the saved project again */
		await open(b, "Two.png"); ok(await D.ev("return PE.tabs().length") === 2 && (await D.windows()).length === 1, "another picture opens as a tab"); ok((await D.ev("return MESDesk.report().unsaved.length")) === 0, "changing tabs changes nothing in them");
		await D.ev("return MESDesk.run('prev-tab')"); ok(await D.ev("return " + name) === "Beach", "Previous Tab"); ok(!(await rep())[2], "and it is still saved");
		await D.ev("return MESDesk.run('close-tab')"); ok(await D.ev("return PE.tabs().length") === 1, "a saved tab closes without a question"); await open(path.join(out, "Beach.mesproj"), "Beach.mesproj");
		ok(await D.ev("return PE.doc.layers.length+'|'+PE.doc.layers.filter(l=>l.type==='text').length+'|'+PE.doc.w+'x'+PE.doc.h") === "3|2|300x400", "the project opened again has its layers, the text is still text", await D.ev("return PE.doc.layers.map(l=>l.type+l.name)"));
		/* PSD */
		ok(await D.ev("return MESDesk.run('save-psd')") === true && size(path.join(out, "Beach.psd")) === "8BPS", "Save as a PSD", fs.readdirSync(out)); ok((await rep())[0] === "Beach.psd", "the tab belongs to the PSD");
		await D.ev("PE.deleteLayer();return 1"); ok(await D.ev("return MESDesk.save()") === true, "Save goes into the PSD"); await D.ev("return MESDesk.run('close-tab')"); await open(path.join(out, "Beach.psd"), "Beach.psd"); ok(await D.ev("return PE.doc.layers.length+'|'+PE.doc.layers.filter(l=>l.type==='text').length") === "2|1", "the PSD opened again: two layers, text still editable", await D.ev("return PE.doc.layers.map(l=>l.type+l.name)"));
		/* exports */
		await D.ev("PE.dlgExport();return 1"); await sleep(400); await D.ev("[...document.querySelectorAll('button')].find(x=>x.textContent==='Save…'&&x.getClientRects().length).click();return 1"); for (let i = 0; i < 40 && !fs.existsSync(path.join(out, "Beach.png")); i++) await sleep(100); ok(size(path.join(out, "Beach.png")) === "300x400", "Export makes a PNG", fs.readdirSync(out)); ok((await rep())[0] === "Beach.psd", "and the tab stays with the PSD");
		await D.ev("return MESDesk.run('pdf')"); ok(/\/Type \/Page\b/.test(fs.readFileSync(path.join(dir, "p.pdf"), "latin1")), "PDF"); 
		/* kinds that are only read, and broken files */
		await open(gif, "Dot"); ok((await rep())[1] === gif, "a GIF opens"); await D.ev("return MESDesk.save()"); ok(fs.existsSync(path.join(out, "Dot.mesproj")), "saving it makes a project, the GIF stays"); const t = await D.ev("return PE.tabs().length"); D.second([bad]); await D.until("/broken/.test(document.querySelector('.tu-toast').textContent)", "a message about a broken file"); ok(await D.ev("return PE.tabs().length") === t, "a broken file opens nothing");
		/* closing with changes */
		await open(b, "Two.png"); await D.ev("return MESDesk.run('image.flip-horizontal')"); D.answers([1]); await D.ev("return MESDesk.run('close-tab')"); ok(await D.ev("return PE.tabs().length") === t, "closing a changed tab asks; Cancel keeps it"); D.answers([2]); await D.ev("document.querySelector('.pe-tab.is-on .pe-tab-x').click();return 1"); await sleep(300); ok(await D.ev("return PE.tabs().length") === t - 1, "Don't Save closes it");
		/* the AI tools that are packed in, without the internet */
		await D.cdp("Network.enable"); await D.cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
		const m = await D.ev("const c=PE.mk(320,240),x=c.getContext('2d');x.fillStyle='#8ac';x.fillRect(0,0,320,240);x.fillStyle='#432';x.beginPath();x.arc(160,90,40,0,7);x.fill();x.fillRect(110,130,100,110);const o=await PE.aiEngine.get('people',()=>{}),r=await PE.aiEngine.infer(o,c);let a=0,b=0;for(const v of r.d){a=Math.max(a,v);b=Math.min(b,v)}return [r.w,r.h,r.d.length===r.w*r.h,a<=1.01,b>=-0.01]"); ok(m[2] && m[3] && m[4] && m[0] === 672 && m[1] === 512, "background remover for people runs offline", m);
		ok(/Connect to the internet/.test(await D.ev("try{await PE.aiEngine.get('object',()=>{});return ''}catch(e){return e.message}")), "a model that is not there yet: a plain message");
		ok(await D.ev("const s=await PE.aiRt.session('esrgan','https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx',4.9,()=>{},true);return !!s.sess"), "the upscaler's model loads offline");
		await D.ev("PE.dlgEquation(null,null,'x^2');return 1"); await D.until("window.MathJax&&MathJax.tex2svg", "equations offline"); await D.ev("[...document.querySelectorAll('button')].filter(x=>x.textContent==='Cancel'&&x.getClientRects().length).forEach(x=>x.click());return 1");
		await sleep(200); const x = await D.ev(FAINT); ok(!x.length, "every word can be read", x); if (process.env.SHOTS) { await D.first.size(1360, 880); await sleep(300); await D.shot(process.env.SHOTS + "/photo.png"); }
		const L = D.logs.filter(l => !/ERR_INTERNET|Failed to load resource/.test(l)); ok(!L.length, "no errors in the page", L);
	} catch (e) { ok(false, e.message, D.logs); }
	await D.end(); done();
})();
