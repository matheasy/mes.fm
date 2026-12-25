/* node apps/simulators/test.js : the real MES Simulators app in a hidden window */
const { ok, sleep } = require("../../test/drive.js");
require("../../test/bundle-test.js")("simulators", ["orbit-simulator", "metric-tensor", "standing-wave-simulator", "gyroscope-simulator"], async (D, go) => {
	/* 1.0.0 took only plain numbers here: the program's security rule refused the way the page read what was typed */
	await go("quaternions"); await D.ev("[...document.querySelectorAll('#qn [data-tab],#qn [role=tab],#qn button')].find(b=>/calc/i.test((b.dataset.tab||'')+b.textContent)).click();return 1"); await sleep(500);
	const type = async (id, t) => { const b = await D.ev("const e=document.getElementById('" + id + "');e.scrollIntoView({block:'center'});e.focus();e.select();return e.offsetParent?1:0"); if (!b) return "box not shown"; await D.cdp("Input.insertText", { text: t }); await sleep(250); return D.ev("const e=document.getElementById('" + id + "');return e.value+(e.classList.contains('is-bad')?' refused':'')"); };
	const got = []; for (const [id, t] of [["qn-q-x", "0"], ["qn-q-y", "0"], ["qn-q-w", "sqrt(2)/2"], ["qn-q-z", "√2/2"]]) got.push(await type(id, t));
	ok(!/refused|not shown/.test(got.join()), "Quaternions: typed roots are taken", got);
	const deg = await D.ev("const t=document.getElementById('qn-ax-a')||[...document.querySelectorAll('#qn input')].find(e=>/ang|deg/i.test(e.id)&&e.offsetParent);return t?t.id+'='+t.value:'no angle box'"); ok(/=90(\.0*)?$/.test(deg), "and give a turn of 90 degrees", deg);
});
