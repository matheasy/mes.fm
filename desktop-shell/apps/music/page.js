/* MES Music for the desktop: joins the three tabs (music-app/app.js: MESTabs) and the metronome (MESMetroApp) to the menus. No files, nothing to save. */
(function () {
	"use strict";
	var T = window.MESTabs, M = window.MESMetroApp, $ = function (id) { return document.getElementById(id); }, WEB = { ch: "chords", mm: "metronome", tn: "tuner" }; if (!window.MESDesk || !T) return;
	function web() { $("mu-web").href = "https://mes.fm/" + WEB[T.cur()]; } window.addEventListener("mes-tab", web); web();
	function tab(id) { return function () { T.closeAll(); T.show(id); }; }
	MESDesk.app({
		doc: function () { return null; }, empty: function () { return true; }, beforeClose: function () { M.stop(); }, menuKeys: "123t",
		cmd: {
			"tab-ch": tab("ch"), "tab-mm": tab("mm"), "tab-tn": tab("tn"), options: function () { T.options(); }, help: function () { T.help(T.cur(), true); }, link: function () { $(T.cur() + "-link").click(); },
			beat: function () { if (!M.on() && T.cur() !== "mm") tab("mm")(); M.toggle(); }, tap: function () { M.tap(); }, faster: function () { M.step(1); }, slower: function () { M.step(-1); }
		}
	});
})();
