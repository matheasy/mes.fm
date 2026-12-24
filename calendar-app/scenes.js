/* what the store pictures show; each text runs inside the app's page. Used by calendar-app/shots.mjs (phones) and desktop-shell/apps/calendar/scenes.js */
const wait = t => `await new Promise(r=>setTimeout(r,${t}));`;
/* made-up reminders around today */
const fill = `const P=n=>String(n).padStart(2,"0"),day=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+"-"+P(d.getMonth()+1)+"-"+P(d.getDate())},T=(id,title,n,t,o)=>Object.assign({id,title,t:day(n)+"T"+t,leads:[15,0],len:30},o||{});
MESCalApp.set([T("a","Dentist",2,"14:30",{leads:[1440,60]}),T("b","Team call",1,"09:00",{rep:"weekly"}),T("c","Mum's birthday",6,"09:00",{all:1,rep:"yearly",leads:[1440,0]}),T("d","Pay the rent",4,"10:00",{all:1,rep:"monthly",leads:[0]}),T("e","Water the plants",0,"21:30",{rep:"weekly",leads:[0]}),T("f","Flight to London",9,"17:45",{leads:[1440,180],d:"Passport, charger, window seat 14A"}),T("g","Call with London",3,"15:00",{tz:"Europe/London",leads:[30]})]);`;
const clean = `while(MESCalApp.back()){}`;
const S = {
	month: fill + clean + `MESCalApp.show("cal");document.getElementById("cl-v-month").click();document.getElementById("cl-today").click();` + wait(500),
	list: fill + clean + `MESCalApp.show("rem");` + wait(500),
	edit: fill + clean + `MESCalApp.show("rem");MESCalApp.make({title:"Dentist"});` + wait(100) + `const w=document.querySelector("#s-edit .mes-when__in");w.value="next Friday 2:30 pm";w.dispatchEvent(new Event("input",{bubbles:true}));` + wait(500) + `document.querySelector("#s-edit .mes-when button").click();document.activeElement&&document.activeElement.blur();` + wait(500),
	view: fill + clean + `MESCalApp.show("rem");MESCalApp.openItem("f");` + wait(500),
	year: fill + clean + `MESCalApp.show("cal");document.getElementById("cl-v-year").click();` + wait(600),
	dates: fill + clean + `document.getElementById("cl-v-month").click();MESCalApp.show("dates");const D=new Date(),s=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));};s("cl-b1",D.getFullYear()+"-12-24");s("cl-b2",(D.getFullYear()+1)+"-07-01");` + wait(500)
};
module.exports = { S };
