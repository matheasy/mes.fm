/* the store pictures: the made-up example folder of the page, nothing from a real computer */
const X = "MESStorageApp", demo = async (D, sleep) => { await D.until("document.getElementById('st-demo')", "the first screen"); await D.ev("document.getElementById('st-demo').click();return 1"); await D.until(`${X}.M()&&!${X}.busy()`, "the example"); await sleep(400); await D.ev("document.querySelectorAll('.tu-toast').forEach(t=>t.style.visibility='hidden');return 1"); };
module.exports = [
	{ run: async (D, sleep) => { await demo(D, sleep); await D.ev(`${X}.select(${X}.M().names.indexOf('Videos'));return 1`); await sleep(500); } },
	{ dark: true, run: async (D, sleep) => { await demo(D, sleep); await D.ev("await MESDesk.run('tree');await MESDesk.run('types');return 1"); await sleep(600); } },
	{ run: async (D, sleep) => { await demo(D, sleep); await D.ev("await MESDesk.run('old');return 1"); await sleep(600); } }
];
