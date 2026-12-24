/* the list, a black hole and a circuit, for the store pictures */
const go = async (D, sleep, s, js) => { await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); if (s) { await D.ev("location.href='/" + s + "/index.html';return 1").catch(() => {}); await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); } await sleep(2500); if (js) { await D.ev(js + ";return 1"); await sleep(3000); } };
const fill = "[...document.querySelectorAll('.mes-sbar [data-fill],.mes-pbtn')].find(e=>e.offsetParent)?.click()";
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep) },
	{ dark: true, run: (D, sleep) => go(D, sleep, "black-hole-simulator", fill) },
	{ dark: true, run: (D, sleep) => go(D, sleep, "orbit-simulator", "[...document.querySelectorAll('#main-content button')].find(e=>e.textContent.trim()==='Inner planets')?.click();" + fill) }
];
