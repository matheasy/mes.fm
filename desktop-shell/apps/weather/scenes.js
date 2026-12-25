/* store pictures: five places with their real forecasts of the moment (the scenes are the phone app's) */
const { S } = require("../../../weather-app/scenes.js");
const one = (k, dark) => ({ dark, run: async (D, sleep) => { await D.until("window.MESWeatherDebug && window.MESGlance && document.getElementById('dk-keep')", "the page"); await D.ev(S[k] + "return 1"); await sleep(300); } });
module.exports = [one("now", false), one("rain", true), one("chart", false), one("days", false), one("units", true)];
