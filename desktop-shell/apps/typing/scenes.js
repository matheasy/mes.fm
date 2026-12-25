/* a finished test, listening, the progress page: for the store pictures. sample.js (invented results) fills the progress page */
const fs = require("fs"), path = require("path"), sample = fs.readFileSync(path.join(__dirname, "../../../app-bundles/typing/sample.js"), "utf8");
const go = async (D, sleep, s, js, wait) => { await D.until("window.MESBUNDLE&&document.readyState==='complete'", "the app"); await D.ev("location.href='" + (s ? "/" + s : "") + "/index.html';return 1").catch(() => {}); await sleep(600); await D.until("window.MESBUNDLE&&(MESBUNDLE.slug||'')==='" + s + "'&&document.readyState==='complete'", s); await sleep(1500); if (js) await D.ev(js + ";return 1").catch(() => {}); await sleep(wait || 1500); };
const type = "const f=document.getElementById('tt-in');f.focus();const x=1,w=[...document.querySelectorAll('#tt-words .tt-word')].slice(0,9).map(e=>e.textContent.trim()).join(' ')+' ';for(const c of w){f.value+=c;f.dispatchEvent(new InputEvent('input',{bubbles:true,data:c,inputType:'insertText'}));await new Promise(r=>setTimeout(r,170))}";
module.exports = [
	{ dark: false, run: (D, sleep) => go(D, sleep, "typing-test", type, 300) },
	{ dark: true, run: async (D, sleep) => { await go(D, sleep, "", sample, 300); await go(D, sleep, "", "", 1500); } },
	{ dark: false, run: (D, sleep) => go(D, sleep, "typing-test-transcribe", "speechSynthesis.speak=((o)=>u=>{u.volume=0;o(u)})(speechSynthesis.speak.bind(speechSynthesis));document.getElementById('tc-start').click();await new Promise(r=>setTimeout(r,2500));const i=document.getElementById('tc-in');i.value='Thank you all for coming. The first item';i.dispatchEvent(new Event('input',{bubbles:true}))", 300) }
];
