/* MES Recorder Keys: runs only on mes.fm/record, /notes and /screen-recorder. It tells the extension whether this tab is recording
 * and which record keys the page uses (the page writes them on <html>: data-mes-rec = "rec" | "paused" | "", data-mes-rec-keys = JSON
 * [{k: "F4", c: "pause"}, ...]), so catch.js can pass those keys on from any other tab. */
"use strict";
(function () {
  var h = document.documentElement, last = "";
  function tell() {
    var st = { rec: h.dataset.mesRec || "", keys: [] };
    try { st.keys = JSON.parse(h.dataset.mesRecKeys || "[]") || []; } catch (e) { /* ignore */ }
    var s = JSON.stringify(st); if (s === last) return; last = s;
    try { chrome.runtime.sendMessage({ t: "state", rec: st.rec, keys: st.keys }); } catch (e) { /* extension reloaded */ }
  }
  new MutationObserver(tell).observe(h, { attributes: true, attributeFilter: ["data-mes-rec", "data-mes-rec-keys"] });
  tell();
  window.addEventListener("pagehide", function () { try { chrome.runtime.sendMessage({ t: "state", rec: "", keys: [], gone: true }); } catch (e) { /* ignore */ } });
})();
