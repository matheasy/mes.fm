/* a physics notebook with handwriting, made up for the store pictures */
const make = `const A=MESNotesApp,N=A.N,L=A.lib(),t=Date.now(),wait=ms=>new Promise(r=>setTimeout(r,ms));
L.books[0].name='Physics'; const s0=L.secs[0]; s0.name='Waves'; s0.color='#2f7de1';
[['Forces','#e2574c'],['Light','#f2a33a'],['Homework','#36a269']].forEach((x,i)=>L.secs.push({id:N.uid(),book:s0.book,name:x[0],color:x[1],c:t,o:s0.o+1+i,u:t}));
L.pages[0].title='Standing waves'; ['Speed of sound','Doppler effect','Lab: the string'].forEach((n,i)=>L.pages.push({id:N.uid(),sec:s0.id,title:n,lv:i===2?1:0,o:2+i,c:t,u:t}));
const p=A.page(); p.blocks=[{id:N.uid(),t:'text',x:48,y:110,w:480,html:'<h2>A string fixed at both ends</h2><ul><li>Only whole numbers of half waves fit between the ends.</li><li>Points that never move are <b>nodes</b>, the widest points are <b>antinodes</b>.</li><li>Twice the tension does <i>not</i> double the pitch: the speed grows with the square root.</li></ul>'},
{id:N.uid(),t:'math',x:60,y:330,w:300,tex:'f_n = \\\\frac{n}{2L}\\\\sqrt{\\\\frac{T}{\\\\mu}}'},{id:N.uid(),t:'text',x:48,y:470,w:480,html:'<b>Example.</b> A 0.65 m guitar string, wave speed 143 m/s:<br>f = 143 / (2 · 0.65) = <span style="background-color:#ffe566">110 Hz</span>, the open A string.'}];
const wave=(x0,y0,w,a,n,c,s)=>{const q=[];for(let i=0;i<=90;i++)q.push(x0+w*i/90,y0-a*Math.sin(Math.PI*n*i/90),.4+.25*Math.sin(i/9));return{id:N.uid(),k:'pen',c,s,p:q}},line=(a,c,s,k)=>({id:N.uid(),k:k||'pen',c,s,p:a.flatMap(q=>[q[0],q[1],.5])});
p.ink=[];[1,2,3].forEach(n=>{const y=170+(n-1)*150;p.ink.push(line([[580,y],[680,y+1],[800,y],[880,y]],'#8a919c',1.4),wave(580,y,300,42,n,'#1d72d8',3),wave(580,y,300,-42,n,'#e0453a',2.2));for(let i=0;i<=n;i++){const cx=580+300*i/n,r=[];for(let k=0;k<=16;k++)r.push([cx+6*Math.cos(k*.41),y+6*Math.sin(k*.41)]);p.ink.push(line(r,'#2aa35b',2.6))}
 const nx=905;p.ink.push(line([[nx,y+12],[nx,y-10],[nx+4,y-14],[nx+10,y-12],[nx+12,y+12]],'#e0453a',2.6),line([[nx+22,y-5],[nx+34,y-5]],'#e0453a',2.4),line([[nx+22,y+3],[nx+34,y+3]],'#e0453a',2.4));
 const g={1:[[[50,-12],[54,-16],[54,12]]],2:[[[46,-9],[51,-16],[59,-14],[60,-6],[46,12],[62,12]]],3:[[[46,-13],[54,-17],[60,-11],[52,-3],[61,3],[56,12],[45,9]]]}[n];g.forEach(a=>p.ink.push(line(a.map(q=>[nx+q[0],y+q[1]]),'#e0453a',2.8)))});
await A.pagePut(p); await A.kvPut('lib',L); A.touchLib(); await A.flushAll(); await wait(300); location.reload(); return 1`;
const go = async (D, sleep) => { await D.until("window.MESNotesApp && MESNotesApp.page()", "notes"); await sleep(500); await D.ev(make); await sleep(2200); await D.until("window.MESNotesApp && MESNotesApp.page()", "again"); await D.ev("document.querySelectorAll('.nt-pg')[0].click();return 1"); await sleep(1500); };
module.exports = [
	{ run: go },
	{ dark: true, run: go },
	{ run: async (D, sleep) => { await go(D, sleep); await D.ev("document.getElementById('nt-recbtn').click();return 1"); await sleep(600); } }
];
