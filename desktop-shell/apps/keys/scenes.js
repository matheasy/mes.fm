/* the store pictures: a real vault, made-up keys (test-files/) */
const fs = require("fs"), path = require("path"), P = "dust-lid-spray-grant-tux-wasp-net", pdf = fs.readFileSync(path.join(__dirname, "test-files/keys.pdf")).toString("base64");
const H = `const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)],W=m=>new Promise(r=>setTimeout(r,m)),top=()=>qa('.kv-modal').pop(),typ=(e,t)=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}))},til=async f=>{for(let i=0;i<200&&!f();i++)await W(100)},shut=async()=>{while(top()){top().querySelector('.kv-x').click();await W(120)}},doc=()=>new File([Uint8Array.from(atob('${pdf}'),c=>c.charCodeAt(0))],'Server keys.pdf');`;
const vault = D => D.ev(H + `document.head.insertAdjacentHTML('beforeend','<style>#kv-toast{display:none!important}</style>');q('[data-a=new]').click();await W(300);typ(q('#kv-n1'),'${P}');typ(q('#kv-n12'),'${P}');q('#kv-wr').checked=true;top().querySelector('form').requestSubmit();await til(()=>q('#kv-view'));KVTake([doc()]);await til(()=>qa('.kv-fnd').length>5);[...top().querySelectorAll('button')].find(b=>/Put into the vault/.test(b.textContent)).click();await til(()=>qa('[data-i]').length>6);await shut();return 1`);
module.exports = [
	{ dark: true, run: async D => { await vault(D); await D.ev(H + "[...qa('[data-i]')].find(x=>/Recovery/.test(x.textContent)).click();await W(300);return 1"); } },
	{ run: async D => { await vault(D); await D.ev(H + "KVTake([doc()]);await til(()=>qa('.kv-fnd').length>5);await W(300);return 1"); } },
	{ dark: true, run: async D => { await vault(D); await D.ev(H + "q('[data-v=backup]').click();await W(300);return 1"); } },
	{ run: async D => { await vault(D); await D.ev(H + "q('[data-v=places]').click();await W(300);return 1"); } }
];
