/* the list, a mortgage and a graph, for the store pictures */
const go = async (D, sleep, s, js) => { await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); if (s) { await D.ev("location.href='/" + s + "/index.html';return 1").catch(() => {}); await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); } await sleep(2500); if (js) { await D.ev(js + ";return 1"); await sleep(2500); } };
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep) },
	{ dark: false, run: (D, sleep) => go(D, sleep, "mortgagecalculator") },
	{ dark: true, run: (D, sleep) => go(D, sleep, "2d-graphing-calculator") }
];
