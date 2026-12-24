module.exports = [
	{ files: ["Trip plan.docx", "Lesson 4.docx"], run: async (D, sleep) => { await D.ev("return MESDesk.run('prev-tab')"); await sleep(500); } },
	{ files: ["Trip plan.docx", "Lesson 4.docx"], dark: true },
	{ files: ["Trip plan.docx"], run: async (D, sleep) => { await D.ev("return MESDesk.run('find')"); await sleep(300); await D.first.type("lake"); } }
];
