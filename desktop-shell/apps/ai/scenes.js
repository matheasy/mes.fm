/* the store pictures: answers the 4B model really gave (store/demo/answers.json), played back so that taking pictures needs no download */
const A = require("./store/demo/answers.json"), X = "MESAIApp";
const ready = async (D, sleep) => { await D.until(`window.${X}&&${X}.L.looked`, "the start"); await D.ev(`Object.assign(AILocal,{load:async()=>{},has:async()=>true,chat:async(id,m,max,on)=>{const q=m[m.length-1].content,a=${JSON.stringify(A)}.find(x=>q.includes(x.q));on({t:'text',v:a?a.a:'?'});on({t:'done',stop:'end_turn'});}});for(const k of ['fast','good'])${X}.L.cached[MESAIModels.id(k)]=true;${X}.use('good');${X}.L.loaded=MESAIModels.id('good');${X}.log();${X}.price();return 1`); await sleep(300); };
const ask = async (D, sleep, i) => { await D.ev(`document.getElementById('ai-in').value=${JSON.stringify(A[i].q)};${X}.price();${X}.send(true);return 1`); await D.until(`!${X}.busy()`, "the answer"); await sleep(900); };
module.exports = [
	{ files: ["Apartment lease.pdf"], run: async (D, sleep) => { await ready(D, sleep); await D.until(`(${X}.cur().docs||[]).length`, "the file"); await ask(D, sleep, 2); } },
	{ dark: true, run: async (D, sleep) => { await ready(D, sleep); await ask(D, sleep, 1); await D.ev("MESDesk.run('new');return 1"); await ask(D, sleep, 0); await D.ev("document.getElementById('ai-log').scrollTop=0;return 1"); } },
	{ run: async (D, sleep) => { await ready(D, sleep); await D.ev("MESDesk.run('models');return 1"); await sleep(400); } }
];
