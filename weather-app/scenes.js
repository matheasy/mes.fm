/* What the store pictures show: the real app with real forecasts of the moment. Used by weather-app/shots.mjs (phones, tablets) and desktop-shell/apps/weather/scenes.js.
   Each text runs inside the app's page. */
const P = [[49.25, -123.12, "Vancouver", "British Columbia, Canada"], [51.51, -0.13, "London", "England, United Kingdom"], [59.91, 10.75, "Oslo", "Norway"], [35.69, 139.69, "Tokyo", "Japan"], [-33.87, 151.21, "Sydney", "New South Wales, Australia"]];
const wait = t => `await new Promise(r=>setTimeout(r,${t}));`;
/* the saved places first, each with its own forecast */
const fill = `const D=MESWeatherDebug,$=i=>document.getElementById(i),until=async f=>{for(let i=0;i<120&&!f();i++)await new Promise(r=>setTimeout(r,100))},L=${JSON.stringify(P)}.map(a=>({lat:a[0],lon:a[1],n:a[2],r:a[3]}));
const go=async n=>{const p=L.find(q=>q.n===n);if(D.cur()&&D.cur().n===n&&D.cur().lat===p.lat&&D.model())return;D.open(p);await until(()=>D.model()&&D.cur().lat===p.lat&&$("wx-name").textContent===n&&!$("wx-chartcard").hidden&&!$("wx-cols").classList.contains("is-old"));};
for(const p of L){if(document.querySelectorAll("#wx-saved .wx-pl").length>=L.length)break;await go(p.n);if($("wx-star").getAttribute("aria-pressed")!=="true")$("wx-star").click();}
if(!$("wx-set").hidden)$("wx-ub").click();document.querySelectorAll(".mes-pfill .mes-pbtn[aria-pressed=true]").forEach(b=>b.click());$("wx-tbl").open=false;$("wx-msg").hidden=true;`;
const top = `($("wx").scrollHeight>$("wx").clientHeight?$("wx"):document.scrollingElement).scrollTo(0,0);`;
const S = {
	now: fill + `await go("Vancouver");document.querySelector('#wx-ranges [data-r="48"]').click();` + top + wait(500),
	rain: fill + `await go("London");document.querySelector('#wx-metrics [data-m="rain"]').click();document.querySelector('#wx-ranges [data-r="48"]').click();$("wx-chartcard").scrollIntoView({block:"center"});` + wait(500),
	days: fill + `await go("Oslo");document.querySelector('#wx-metrics [data-m="temp"]').click();$("wx-days").scrollIntoView({block:"center"});` + wait(500),
	chart: fill + `await go("Tokyo");document.querySelector('#wx-ranges [data-r="all"]').click();document.querySelector("#wx-cb .mes-pbtn").click();` + wait(700),
	units: fill + `await go("Vancouver");$("wx-ub").click();` + top + wait(400),
	sydney: fill + `await go("Sydney");document.querySelector('#wx-metrics [data-m="temp"]').click();document.querySelector('#wx-ranges [data-r="48"]').click();` + top + wait(500)
};
module.exports = { S };
