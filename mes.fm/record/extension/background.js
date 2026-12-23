/* MES Recorder Keys: global shortcuts (chrome.commands with "global": true work while another app is in front), and, once allowed in
 * the popup, the recording page's own keys (F4...) in every tab of this browser (catch.js). Each key is passed to the open
 * mes.fm/record or mes.fm/notes tab as a "mes-rec-cmd" event; the page does the rest. */
"use strict";
importScripts("names.js");
var PAGES = ["https://mes.fm/record*", "https://mes.fm/notes*", "https://mes.fm/screen-recorder*"];
var ALL = { origins: ["<all_urls>"] };
function badge(st) { chrome.action.setBadgeBackgroundColor({ color: st === "paused" ? "#888888" : "#dc2626" }); chrome.action.setBadgeText({ text: st === "rec" ? "REC" : st === "paused" ? "❚❚" : "" }); }
function send(cmd) {
  chrome.tabs.query({ url: PAGES }, function (tabs) {
    if (!tabs || !tabs.length) { chrome.action.setBadgeText({ text: "?" }); setTimeout(function () { chrome.action.setBadgeText({ text: "" }); }, 2500); return; }
    chrome.storage.local.get("mesrk", function (o) {
      var recTab = o && o.mesrk && o.mesrk.rec ? o.mesrk.tab : null;
      // a key from another tab goes only to the tab that is recording; the old global shortcuts go to every MES tab (as before)
      var list = recTab != null && tabs.some(function (t) { return t.id === recTab; }) ? tabs.filter(function (t) { return t.id === recTab; }) : tabs;
      list.forEach(function (t) {
        chrome.scripting.executeScript({ target: { tabId: t.id }, world: "MAIN", args: [cmd], func: function (c) { window.dispatchEvent(new CustomEvent("mes-rec-cmd", { detail: c })); return document.documentElement.dataset.mesRec || ""; } })
          .then(function (r) { badge(r && r[0] && r[0].result); })
          .catch(function () { /* tab not ready */ });
      });
    });
  });
}
chrome.commands.onCommand.addListener(send);
chrome.runtime.onMessage.addListener(function (m, sender) {
  if (!m) return;
  if (m.t === "cmd" && typeof m.c === "string" && /^(pause|section|stop|end|restart|shot)$/.test(m.c)) send(m.c);
  else if (m.t === "state" && sender.tab) {
    chrome.storage.local.get("mesrk", function (o) {
      var cur = (o && o.mesrk) || {};
      // a page that is not recording must not wipe the state of another tab that is
      if (!m.rec && cur.rec && cur.tab !== sender.tab.id) return;
      var keys = MESRK.forTabs(m.keys);
      if (!m.gone) chrome.storage.local.set({ mesrkKeys: keys });   // what the popup lists, also after the page is closed
      chrome.storage.local.set({ mesrk: { rec: m.rec || "", keys: keys, tab: sender.tab.id } });
      badge(m.rec);
    });
  }
});
chrome.tabs.onRemoved.addListener(function (id) { chrome.storage.local.get("mesrk", function (o) { if (o && o.mesrk && o.mesrk.tab === id) { chrome.storage.local.set({ mesrk: { rec: "", keys: [], tab: null } }); badge(""); } }); });
/* "every tab": the key catcher is registered for all pages once the visitor allows it (popup), and put into tabs already open */
function everyTab(on) {
  chrome.scripting.getRegisteredContentScripts({ ids: ["mes-catch"] }, function (got) {
    var has = got && got.length;
    if (on && !has) chrome.scripting.registerContentScripts([{ id: "mes-catch", matches: ["<all_urls>"], js: ["catch.js"], runAt: "document_start", allFrames: true, persistAcrossSessions: true }]).catch(function () { });
    if (!on && has) chrome.scripting.unregisterContentScripts({ ids: ["mes-catch"] }).catch(function () { });
    if (on) chrome.tabs.query({}, function (tabs) { tabs.forEach(function (t) { if (/^(https?|file):/.test(t.url || "")) chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["catch.js"] }).catch(function () { }); }); });
  });
}
function check() { chrome.permissions.contains(ALL, everyTab); }
chrome.permissions.onAdded.addListener(check);
chrome.permissions.onRemoved.addListener(check);
chrome.runtime.onInstalled.addListener(check);
chrome.runtime.onStartup.addListener(check);
