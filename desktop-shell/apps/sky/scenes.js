/* tonight's sky, the solar system, the Moon page, the seasons: for the store pictures (one place and night, so the pictures belong together) */
const V = "localStorage.setItem('sky:t',Date.parse('2026-12-31T06:30Z'));MESSkyHome.pick(49.28,-123.12,'Vancouver');scrollTo(0,0)";
const go = async (D, sleep, s, js, wait) => {
	await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); await D.ev("location.href='/index.html';return 1").catch(() => {}); await sleep(400);
	await D.until("window.MESSkyHome&&MESSkyHome.st.stars", "the start page"); await D.ev(V + ";return 1"); await sleep(600);
	if (s) { await D.ev("location.href='/" + s + "/index.html';return 1").catch(() => {}); await sleep(400); await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); await sleep(1500); }
	if (js) await D.ev(js + ";return 1"); await sleep(wait || 2500);
};
module.exports = [
	{ dark: true, run: (D, sleep) => go(D, sleep, "") },
	{ dark: true, run: (D, sleep) => go(D, sleep, "solar-system-today", "scrollTo(0,0)", 3500) },
	{ dark: false, run: (D, sleep) => go(D, sleep, "moon", "scrollTo(0,0)", 6000) },
	{ dark: true, run: (D, sleep) => go(D, sleep, "solstice", "scrollTo(0,0)", 3500) },
	{ dark: false, run: (D, sleep) => go(D, sleep, "flights", "scrollTo(0,0)", 8000) }
];
