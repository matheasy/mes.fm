/* MES Recorder Keys: global shortcuts (chrome.commands with "global": true work while another app is in front).
 * Each key is passed to the open mes.fm/record or mes.fm/notes tab as a "mes-rec-cmd" event; the page does the rest.
 * Only mes.fm pages are touched (host permission https://mes.fm/*). */
"use strict";
var PAGES = ["https://mes.fm/record*", "https://mes.fm/notes*", "https://mes.fm/screen-recorder*"];
function send(cmd) {
  chrome.tabs.query({ url: PAGES }, function (tabs) {
    if (!tabs || !tabs.length) { chrome.action.setBadgeText({ text: "?" }); setTimeout(function () { chrome.action.setBadgeText({ text: "" }); }, 2500); return; }
    // prefer a tab that is recording (the page marks it with document.documentElement.dataset.mesRec)
    tabs.forEach(function (t) {
      chrome.scripting.executeScript({ target: { tabId: t.id }, world: "MAIN", args: [cmd], func: function (c) { window.dispatchEvent(new CustomEvent("mes-rec-cmd", { detail: c })); return document.documentElement.dataset.mesRec || ""; } })
        .then(function (r) { var st = r && r[0] && r[0].result; chrome.action.setBadgeBackgroundColor({ color: st === "paused" ? "#888888" : "#dc2626" }); chrome.action.setBadgeText({ text: st === "rec" ? "REC" : st === "paused" ? "❚❚" : "" }); })
        .catch(function () { /* tab not ready */ });
    });
  });
}
chrome.commands.onCommand.addListener(send);
