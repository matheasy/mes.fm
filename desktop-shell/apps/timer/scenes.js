/* store pictures: several times at once, Pomodoro and intervals in the dark, Display mode, alarm + date, light */
const up = "window.MESTimerHook && window.MESTimerDesk && document.querySelector('.dt-links')";
const fill = "const H=MESTimerHook,S=H.state(),n=Date.now(),t=(l,total,left,st)=>({id:l,label:l,say:'',total:total*6e4,rem:left*6e4,end:n+left*6e4,st}),X=new Date();X.setDate(X.getDate()+38);X.setHours(9,0,0,0);S.optNotify=false;" +
	"S.timers=[t('Pasta',10,6.4,'run'),t('Tea',4,1.7,'run'),t('Laundry',45,31.2,'pause')];S.sws=[{id:'w',label:'Morning run',st:'run',startAt:n-1284000,base:0,laps:[312000,630000,939000]}];" +
	"S.alarms=[{id:'a',time:'16:30',label:'Call home',say:'',daily:true,cd:false,on:true,at:TM.nextAlarm('16:30',new Date()),snooze:0}];" +
	"Object.assign(S.po,{label:'Essay',phase:'focus',round:2,st:'run',end:n+17.3*6e4,rem:17.3*6e4,done:3});Object.assign(S.iv,{label:'Tabata',st:'run',startAt:n-97000,base:0});S.ev=[{id:'e',name:'Final exam',at:+X},{id:'f',name:'Summer holiday',at:+X+134*864e5}];H.apply(()=>{});";
/* show: the panels in the picture (none named = the usual three) */
const one = (dark, show, more) => ({ dark, run: async (D, sleep) => { await D.until(up, "the timers"); await D.ev(fill + (show.length ? "MESTimerHook.show('" + show[0] + "',true);" + show.slice(1).map(v => "MESTimerHook.show('" + v + "');").join("") : "") + "return 1"); if (more) await D.ev(more + ";return 1"); await sleep(400); } });
module.exports = [one(false, []), one(true, [], "MESTimerHook.state().display=['t:Pasta','t:Tea','t:Laundry','s:w','po','iv'];MESTimerHook.display()"), one(true, ["cd", "po"]), one(false, ["sw", "al", "ev"]), one(true, ["cd", "iv"])];
