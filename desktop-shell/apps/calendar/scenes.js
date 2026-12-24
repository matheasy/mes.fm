/* store pictures: the month, one reminder, the year in the dark, the list, dates (the scenes are the phone app's) */
const { S } = require("../../../calendar-app/scenes.js");
const one = (k, dark) => ({ dark, run: async (D, sleep) => { await D.until("window.MESCalApp && window.MESCalView && document.getElementById('ca-web').href", "the page"); await D.ev(S[k] + "document.querySelectorAll('.ca-toast').forEach(e=>e.remove());document.getElementById('ca-warn').hidden=true;return 1"); await sleep(300); } });
module.exports = [one("month", false), one("list", true), one("edit", false), one("year", true), one("dates", false)];
