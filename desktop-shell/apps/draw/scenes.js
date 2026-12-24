/* the store pictures: an example, a page made of shapes, a colouring page in the dark look */
const tpl = (id, more) => async (D, sleep) => { await D.ev("const A=MESDrawApp;A.newDoc(" + JSON.stringify(id) + ");A.S.side=true;A.S.menuOff=false;A.S.toolsOff=false;A.uiSide();await new Promise(r=>setTimeout(r,300));" + (more || "") + "A.none&&A.none();A.fit();document.getElementById('dr-toast').style.display='none';return 1"); await sleep(600); };
module.exports = [
	{ run: tpl("land", "A.setTab('shapes');A.setTool('brush');") },
	{ run: tpl("flow", "A.setTab('tpl');A.setTool('select');") },
	{ dark: true, run: tpl("butterfly", "A.setTab('shapes');A.setTool('fill');const F=['#ffb84d','#ff7a59','#ffb84d','#ff7a59','#7048e8','#7048e8','#4dabf7','#4dabf7','#5c3d2e'];A.doc.objs=A.doc.objs.map((o,i)=>F[i]?Object.assign({},o,{f:F[i]}):o);A.resize();") }
];
