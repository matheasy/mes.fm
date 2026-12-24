/* the demo project of the store pictures: the four clips, a tune, a title, captions, an arrow; runs in the page after the files are in the bin (scenes.js, shots.sh) */
window.demoProject = async function () {
	const E = window.MESVideoEditor, V = E.V, sleep = t => new Promise(r => setTimeout(r, t)), m = n => E.bin.find(x => x.name.indexOf(n) === 0);
	for (let i = 0; i < 200 && !(E.bin.length === 5 && E.bin.every(x => x.state === "ready")); i++) await sleep(100);
	E.root.clips.length = 0; E.sel = []; E.commit("empty");
	const L = ["Lake", "Autumn", "Beach", "Camping"], T = E.P.tracks.filter(t => t.kind === "v"), base = T[T.length - 1]; let at = 0;
	L.forEach((n, i) => { const d = [6, 5, 5, 6][i], c = V.clipDefaults({ id: V.uid("c"), type: "video", media: m(n).id, track: base.id, start: at, in: 1, out: 1 + d, fin: i ? 0.5 : 0, fout: 0.5 }); E.P.clips.push(c); at += d; });
	E.commit("clips");
	const a = E.tl.placeMedia(m("Acoustic"), null, null, 0, true); a.out = at; a.vol = .6; a.fout = 2;
	E.addTitle({ y: .3, dur: 4.5, text: { s: "Weekend in the mountains", size: .11, bg: false, shadow: true } }, .5); await sleep(150);
	E.addTitle({ y: .85, dur: 4, text: { s: "Day 2: the road to the coast", size: .06 } }, 7); await sleep(150);
	E.addTitle({ y: .85, dur: 4.5, text: { s: "Goodnight from the campsite", size: .06 } }, 16.5); await sleep(150);
	if (document.activeElement) document.activeElement.blur(); if (!document.getElementById("demo-q")) { const s = document.createElement("style"); s.id = "demo-q"; s.textContent = "#vd-toast,.vd-toast,.vd-tip{display:none!important}"; document.head.append(s); }
	E.sel = []; E.commit("demo"); E.emit("select"); E.t = 3; E.preview.seek(3); await sleep(900); if (E.tl.fit) E.tl.fit(); await sleep(300);
};
window.demoAt = async function (t, name) { const E = window.MESVideoEditor; E.sel = name ? [E.P.clips.find(c => c.type === "text" ? c.text.s.indexOf(name) === 0 : (E.media(c.media) || {}).name && E.media(c.media).name.indexOf(name) === 0).id] : []; E.emit("select"); E.t = t; E.preview.seek(t); await new Promise(r => setTimeout(r, 1200)); };
