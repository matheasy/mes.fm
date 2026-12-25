/* node apps/math/test.js : the real MES Math app in a hidden window. More: two tools side by side, sending into the other window, the same history in both */
require("../../test/bundle-test.js")("math", ["2d-graphing-calculator", "calculator", "cas-calculator", "3d-graphing-calculator"], async (D, { go, ok, sleep }) => {
	await go("calculator"); await sleep(500);
	ok(await D.ev("return !!document.getElementById('mm-two')"), "the button for a second tool beside this one");
	await D.ev("document.getElementById('mm-two').click();document.querySelector('#mm-twom [data-s^=\"2d\"]').click();return 1"); const w = await D.windows(2); ok(w.length === 2, "the graph opens in a second window"); const G = w.find(x => x !== D.first);
	await G.until("window.MMGraph&&document.readyState==='complete'", "the graph"); await sleep(700); const a = await D.ev("return[screenX,outerWidth,outerHeight]"), b = await G.ev("return[screenX,outerWidth,outerHeight]"); ok(Math.abs(a[0] + a[1] - b[0]) < 4 && Math.abs(a[1] - b[1]) < 4 && a[2] === b[2], "the two windows share the screen", [a, b]);
	await D.ev("const i=document.querySelector('#mc-expr');i.value='x^2 + 7';i.dispatchEvent(new Event('input',{bubbles:true}));return 1"); await sleep(400); await D.ev("document.querySelector('.mm-send [data-to^=\"2d\"]').click();return 1");
	ok(await G.until("MMGraph.rows().some(r=>r.t.replace(/\\s/g,'')==='y=x^2+7')", "the curve in the other window"), "an expression goes into the window beside"); ok(await D.ev("return location.pathname") === "/calculator", "and the calculator stays where it is");
	await D.ev("document.querySelector('#mc-expr').value='6*7';document.querySelector('#mc-expr').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-act=eq]').click();return 1"); await sleep(300); ok(await G.ev("return MMHist.all()[0].r") === "42", "one history in both windows");
	await G.ev("window.close();return 1").catch(() => {}); await D.windows(1);
	await go("cas-calculator"); await D.ev("MMCas.set('x^2 = 9',{m:'solve'});MMCas.run();return 1"); ok(await D.until("/3/.test((document.querySelector('#cs-out .cs-result')||{}).innerText||'')", "the CAS", 30000), "the CAS solves an equation with no internet");
});
