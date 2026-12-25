/* node shots.js <app> : the store pictures apps/<app>/store/mac-N.png (2880x1800) and win-N.png (1920x1080), from apps/<app>/scenes.js:
   module.exports = [{ files: [...], dark: true, run: async D => {} }]. Then: python3.14 store-art.py <app> (Windows icon and poster) */
"use strict";
const { start, sleep } = require("./test/drive.js"), fs = require("fs"), path = require("path"), a = process.argv[2], st = path.join(__dirname, "apps", a, "store"), demo = path.join(st, "demo");
(async () => {
	const L = require("./apps/" + a + "/scenes.js"); await Promise.all(L.map(async (s, i) => {
		await sleep(i * 700); const D = await start(a, { files: (s.files || []).map(f => path.join(demo, f)) });
		await D.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
		await D.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: s.dark ? "dark" : "light" }] });
		for (const [n, w, h, k] of [["mac", 1440, 900, 2], ["win", 1536, 864, 1.25]]) {
			await D.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: k, mobile: false }); if (n === "mac") { await sleep(1500); if (s.run) await s.run(D, sleep); } else await D.ev("const w=document.createTreeWalker(document.body,4);let n;while(n=w.nextNode())if(/\\bCmd\\b/.test(n.nodeValue)&&!/SCRIPT|STYLE/.test(n.parentNode.tagName))n.nodeValue=n.nodeValue.replace(/\\bCmd\\b/g,'Ctrl');return 1"); await sleep(700);
			await D.shot(path.join(st, n + "-" + (i + 1) + ".png")); }
		if (D.logs.length) console.log(i + 1, D.logs); await D.end();
	})); process.exit(0);
})();
