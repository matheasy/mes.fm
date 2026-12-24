/* what the store pictures show; each text runs inside the app's page. Used by music-app/shots.mjs (phones) and desktop-shell/apps/music/scenes.js */
const tab = id => `MESTabs.show("${id}"); MESTabs.closeAll();`, press = (box, re) => `[...document.querySelectorAll("${box} button")].find(b=>${re}.test(b.textContent)).click();`, wait = t => `await new Promise(r=>setTimeout(r,${t}));`;
const quiet = `document.querySelectorAll("#mm-vol,#ch-vol,#tn-vol").forEach(e=>{e.value=e.min||0;e.dispatchEvent(new Event("input",{bubbles:true}))});`;
const set = (id, v) => `{const e=document.getElementById("${id}");e.value=${JSON.stringify(v)};e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}`;
/* the microphone hears a made-up string: the real listening code runs */
const tone = f => `navigator.mediaDevices.getUserMedia=async()=>{const a=new AudioContext(),o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination();o.type="sawtooth";o.frequency.value=${f};g.gain.value=.3;o.connect(g);g.connect(d);o.start();await a.resume();return d.stream};document.getElementById("tn-mic").click();`;
const swing = `for(let i=0;i<400;i++){const w=MESMetroDebug.where();if(w&&w.beat===1&&w.frac>.3&&w.frac<.42)break;await new Promise(r=>setTimeout(r,8))}`;
const S = {
	beat: quiet + tab("mm") + press("#mm-view", "/Pend/") + set("mm-bpm", "96") + `document.getElementById("mm-start").click();` + wait(2200),
	chord: `MESMetroDebug.on()&&document.getElementById("mm-start").click();` + tab("ch") + press("#ch-view", "/Look/") + `document.querySelectorAll("#ch-roots button")[7].click();` + press("#ch-quick", "/^7$/") + wait(500),
	circle: tab("ch") + `document.querySelectorAll("#ch-roots button")[0].click();` + press("#ch-view", "/Key/") + wait(500),
	tuner: tab("tn") + tone(110.35) + wait(3200),
	map: tab("ch") + press("#ch-view", "/map/") + wait(900),
	wheel: tab("mm") + press("#mm-view", "/Wheel/") + set("mm-bpm", "120") + `document.getElementById("mm-start").click();` + wait(1700)
};
module.exports = { S, swing };
