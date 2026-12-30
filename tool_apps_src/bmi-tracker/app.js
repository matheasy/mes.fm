/* mes.fm/bmi-tracker: the BMI Calculator's diary (../bmicalculator/track.js) on a page of its own. Same localStorage object as the calculator, so
 * save() merges: only the diary's own fields are written, the calculator's units / options stay as they are. */
(function () {
	"use strict";
	var root = document.getElementById("bk"), sc = document.getElementById("bk-scale"), KEY = "mes-bmicalculator:v1"; if (!root || !window.BMTrack) return;
	var st = { kg: "", cm: "", units: "b", scale: "who", history: [], goal: null }, T = null;
	function read() { try { return JSON.parse(localStorage.getItem(KEY) || "null") || {}; } catch (e) { return {}; } }
	function load() {
		var s = read(); st.kg = String(s.kg || ""); st.cm = String(s.cm || ""); st.units = s.ru || "b"; st.scale = BM.SCALES[s.scale] ? s.scale : "who";
		st.history = (Array.isArray(s.history) ? s.history : []).map(BM.cleanEntry).filter(Boolean); st.goal = s.goal && s.goal.bmi > 0 ? { bmi: +s.goal.bmi } : null; sc.value = st.scale;
	}
	function save() { try { var s = read(); s.kg = st.kg; s.cm = st.cm; s.scale = st.scale; s.history = st.history; s.goal = st.goal; localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
	load(); T = window.BMTrack.mount(document.getElementById("bk-track"), { st: st, save: save, page: "tracker" });
	sc.addEventListener("change", function () { st.scale = sc.value; save(); T.render(); });
	window.addEventListener("storage", function (e) { if (e.key === KEY) { load(); T.render(); } });
	window.MESBMTrack = T;
})();
