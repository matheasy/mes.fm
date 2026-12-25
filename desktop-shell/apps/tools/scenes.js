/* the list, the dictionary, text from a picture and plants, for the store pictures */
const go = async (D, sleep, s, js, wait) => { await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); await D.ev("location.href='/" + (s ? s + "/" : "") + "index.html';return 1").catch(() => {}); await sleep(400); await D.until("window.MESBUNDLE&&(MESBUNDLE.slug||'')==='" + s + "'&&document.readyState==='complete'", s || "the list"); await sleep(1200); if (js) await D.ev(js + ";return 1"); await sleep(wait || 1500); };
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep, "") },
	{ dark: true, run: (D, sleep) => go(D, sleep, "define", "document.querySelector('#df-q').value='serendipity';document.querySelector('#df-go').click()", 5000) },
	{ dark: false, run: (D, sleep) => go(D, sleep, "plants") }
];
