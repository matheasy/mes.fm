/* the store pictures (store/demo/Best day.mesproj is not in git: claude-notes/photo-draw-apps.md says how it was made) */
const F = ["Best day.mesproj"], run = js => async (D, sleep) => { await D.until("PE.doc&&PE.doc.layers.length>3", "the project"); await sleep(700); await D.ev("const T=n=>document.querySelector('#pe-tools [data-t='+n+']').click(),L=n=>PE.setActive(PE.doc.layers.find(l=>l.name===n).id);document.querySelectorAll('.pe-toast').forEach(t=>t.remove());" + js + ";PE.invalidate();return 1"); await sleep(1200); };
module.exports = [
	{ files: F, dark: true, run: run("T('move');L('Dog')") },
	{ files: F, dark: true, run: run("L('Background');PE.showAdjust&&PE.showAdjust(true)") },
	{ files: F, run: run("T('text');L('Best day ever!')") }
];
