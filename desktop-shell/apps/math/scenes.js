/* the calculator with a function, its graph, a derivative with steps, a surface: for the store pictures */
const go = async (D, sleep, s, js, wait) => { await D.until("window.MESBUNDLE&&MESBUNDLE.slug&&document.readyState==='complete'", "the app"); await D.ev("location.href='/" + s + "/index.html';return 1").catch(() => {}); await sleep(400); await D.until("window.MESBUNDLE&&MESBUNDLE.slug==='" + s + "'&&document.readyState==='complete'", s); await sleep(1500); if (js) await D.ev(js + ";return 1"); await sleep(wait || 2500); };
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep, "2d-graphing-calculator", "MMGraph.add(['y = x^2 - 4','y = 3sin(x)'])") },
	{ dark: false, run: (D, sleep) => go(D, sleep, "derivative-calculator", "MMCas.set('x^2 sin(x)',{});MMCas.run()", 12000) },
	{ dark: true, run: (D, sleep) => go(D, sleep, "3d-graphing-calculator", "MMGraph.add(['z = sin(x) cos(y)'])", 4000) }
];
