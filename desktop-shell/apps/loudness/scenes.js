/* the store pictures: a made-up tune at different loudness, the site's own speech sample; really measured when the picture is taken */
const L = "MESLoudApp", all = ["Podcast 12.mp3", "Night Drive.mp3", "Travel Video.mp4", "Interview.m4a", "Fast Lane.mp3", "Morning Light.m4a"];
const ready = async (D, n, pick) => { await D.until(`${L}.list().length===${n}&&!${L}.busy()`, "measured", 40000); await D.ev(`${L}.choose(${L}.list().find(x=>x.name===${JSON.stringify(pick)}));return 1`); };
module.exports = [
	{ files: all, run: async (D, sleep) => { await ready(D, 6, "Night Drive.mp3"); await D.ev(`${L}.set({goal:"own",own:-14,limit:true});document.getElementById("ya-stats").parentElement&&document.getElementById("ya-main").scrollTo(0,0);return 1`); await sleep(500); } },
	{ files: all, dark: true, run: async (D, sleep) => { await ready(D, 6, "Night Drive.mp3"); await D.ev(`${L}.set({goal:"own",own:-14,limit:true});return 1`); await sleep(300); await D.ev("document.getElementById('ya-tl').scrollIntoView({block:'start'});return 1"); await sleep(500); } },
	{ files: all, run: async (D, sleep) => { await ready(D, 6, "Podcast 12.mp3"); await D.ev(`${L}.set({goal:"own",own:-16,limit:true});return 1`); await sleep(200); await D.ev("document.getElementById('ya-tl').scrollIntoView({block:'start'});return 1"); await sleep(500); } }
];
