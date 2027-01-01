/* node test/keys-camera.js : MES Keys reads the vault's password with a (pretended) camera: a QR code by itself, and words in the frame. Needs ffmpeg and swift (Mac). Everything is made up. */
"use strict";
const { start, ok, sleep, done, tmp } = require("./drive.js"), fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const P = "made up maple otter lantern";
const DRAW = `import AppKit
import CoreImage
let t=CommandLine.arguments[1],d=CommandLine.arguments[2]
func save(_ n:String,_ f:(NSRect)->Void){let r=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1280,pixelsHigh:720,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!;NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:r);NSColor.white.setFill();NSRect(x:0,y:0,width:1280,height:720).fill();f(NSRect(x:0,y:0,width:1280,height:720));try! r.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:d+"/"+n))}
save("qr.png"){_ in let q=CIFilter(name:"CIQRCodeGenerator")!;q.setValue(t.data(using:.utf8),forKey:"inputMessage");let i=q.outputImage!.transformed(by:CGAffineTransform(scaleX:14,y:14)),c=CIContext().createCGImage(i,from:i.extent)!;NSImage(cgImage:c,size:.zero).draw(in:NSRect(x:400,y:120,width:480,height:480))}
save("text.png"){_ in (t as NSString).draw(at:NSPoint(x:290,y:330),withAttributes:[.font:NSFont.systemFont(ofSize:52),.foregroundColor:NSColor.black])}`;
(async () => {
	const dir = tmp("keyscam"); fs.writeFileSync(path.join(dir, "draw.swift"), DRAW); execFileSync("swift", [path.join(dir, "draw.swift"), P, dir]);
	const cam = n => { const o = path.join(dir, n + ".mjpeg"); execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", path.join(dir, n + ".png"), "-t", "1", "-r", "10", "-pix_fmt", "yuvj420p", "-q:v", "2", "-f", "mjpeg", o]); return ["--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + o]; };
	const H = "const q=s=>document.querySelector(s),W=m=>new Promise(r=>setTimeout(r,m)),top=()=>[...document.querySelectorAll('.kv-modal')].pop(),typ=(e,t)=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}))};";
	const COUNT = "window.__cams=[];const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async o=>{const s=await g(o);__cams.push(s);return s};return 1", OFF = "__cams.length>0&&__cams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))";
	let D;
	try {
		for (const kind of ["qr", "text"]) {
			D = await start("keys", { dir, files: cam(kind) }); const ev = x => D.ev(H + x), until = (x, m, ms) => D.until("(()=>{" + H + "return " + x + "})()", m, ms);
			if (kind === "qr") { await until("q('[data-a=new]')", "the start page"); await ev(`q('[data-a=new]').click();await W(100);typ(q('#kv-n1'),'${P}');typ(q('#kv-n12'),'${P}');q('#kv-wr').checked=true;top().querySelector('form').requestSubmit();return 1`); await until("q('#kv-view')", "a new vault"); await sleep(400); await ev("const b=[...document.querySelectorAll('button')].find(b=>/Lock now/.test(b.textContent));b.click();return 1"); }
			await until("q('#kv-up')", "the locked vault"); await D.ev(COUNT); await ev("q('[data-pwcam=kv-up]').click();return 1");
			if (kind === "text") { await until("(q('.kv-cam video')||{}).videoWidth>0", "the camera's picture"); await sleep(500); await ev("[...top().querySelectorAll('button')].find(b=>/Read the text/.test(b.textContent)).click();return 1"); await until("q('#kv-pct')", "the words read", 30000); const got = await ev("return q('#kv-pct').value"); ok(got === P, "the words in the frame are read", got); await ev("top().querySelector('[data-a=use]').click();return 1"); }
			await until("q('#kv-up').value", "the password filled in", 15000); const val = await ev("return [q('#kv-up').value,q('#kv-up').type,!!top()]"); ok(val[0] === P && val[1] === "password" && !val[2], kind + ": the password is filled in, hidden, and the window is closed", val);
			ok(await D.ev("return " + OFF), kind + ": the camera is off again");
			await ev("q('#kv-uf').requestSubmit();return 1"); await until("q('#kv-view')", "unlocked", 20000); ok(await ev("return !!q('#kv-view')"), kind + ": it opens the vault"); ok(!D.logs.length, kind + ": no errors in the page", D.logs); D.proc.kill("SIGTERM"); await Promise.race([D.gone, sleep(5000)]); await D.end(true); D = null;   /* a normal quit: killed in its first seconds, a brand-new data folder is not on the disk yet */
		}
	} catch (e) { ok(false, "the test ran through", e.message); }
	if (D) await D.end(true); fs.rmSync(dir, { recursive: true, force: true }); done();
})();
