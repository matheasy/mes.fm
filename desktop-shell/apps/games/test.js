/* node apps/games/test.js : the real MES Games app in a hidden window. More: a game that is left goes on after the page was closed, pool and snooker keep their own */
require("../../test/bundle-test.js")("games", ["billiards", "chess", "poker", "solitaire"], async (D, { go, ok, sleep }) => {
	await go("minesweeper"); await sleep(600); await D.ev("MESMinesDebug.reveal(0);return 1"); await sleep(1500);
	const state = () => D.ev("const g=MESMinesDebug.game();return g?[g.moves.length,g.opened,g.b.seed,document.querySelectorAll('.ms-c.o').length].join():''"), a = await state();
	await go("chess"); await go("minesweeper"); await sleep(600); ok(a && a === await state(), "minesweeper: the field is as it was left", [a, await state()]);
	ok(await D.ev("MESMinesDebug.newGame();return localStorage.getItem('mes-minesweeper:v1:game')") === null, "a new field forgets the old one");
	await go("billiards"); await sleep(1500); await D.ev("MESBilliardsDebug.shoot(0,0.6);MESBilliardsDebug.finishAnim();return 1"); await sleep(500); const b = await D.ev("const s=MESBilliardsDebug.state();return s.v+s.seed+':'+s.shots"); ok(/:[1-9]/.test(b), "a shot on the pool table", b);
	await go("snooker"); await sleep(1500); ok((await D.ev("return MESBilliardsDebug.state().v")) === "S15", "snooker opens as snooker"); await go("billiards"); await sleep(1500); ok((await D.ev("const s=MESBilliardsDebug.state();return s.v+s.seed+':'+s.shots")).split(":")[0] === b.split(":")[0], "the pool game goes on after a visit to snooker", b);
});
