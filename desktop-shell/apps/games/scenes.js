/* chess in 3D, a pool table, the flight simulator: for the store pictures */
const go = async (D, sleep, s, js, wait) => { await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); await D.ev("location.href='/" + (s ? s + "/" : "") + "index.html';return 1").catch(() => {}); await sleep(400); await D.until("window.MESBUNDLE&&(MESBUNDLE.slug||'')==='" + s + "'&&document.readyState==='complete'", s); await sleep(1500); if (js) await D.ev(js + ";return 1"); await sleep(wait || 2500); };
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep, "") },
	{ dark: true, run: (D, sleep) => go(D, sleep, "billiards", "document.getElementById('bl-ohelp').hidden=true", 4000) },
	{ dark: false, run: (D, sleep) => go(D, sleep, "chess", "document.querySelector('#ch-dim [data-v=\"3d\"]')?.click()", 9000) }
];
