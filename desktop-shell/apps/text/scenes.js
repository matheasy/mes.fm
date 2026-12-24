module.exports = [
	{ files: ["Garden plan.md"] },
	{ files: ["planets.py"], dark: true },
	{ files: ["birds.csv"] },
	{ files: ["Garden plan.md"], dark: true, run: async (D, sleep) => { await D.ev("return MESDesk.run('find')"); await sleep(200); await D.first.type("Peas"); } }
];
