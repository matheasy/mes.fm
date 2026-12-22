"use strict";
var NAMES = { pause: "Pause / resume", section: "New section", stop: "Start / stop", shot: "Screenshot" }, ALL = { origins: ["<all_urls>"] };
chrome.commands.getAll(function (cs) {
  document.getElementById("k").innerHTML = cs.filter(function (c) { return NAMES[c.name]; }).map(function (c) { return "<li><kbd>" + (c.shortcut || "not set") + "</kbd> " + NAMES[c.name] + "</li>"; }).join("");
});
function paint() {
  chrome.permissions.contains(ALL, function (on) {
    document.getElementById("evon").hidden = on; document.getElementById("evoff").hidden = !on;
    var p = document.getElementById("ev");
    if (on) p.innerHTML = '<span class="ok">✓ On.</span> While you record on mes.fm/notes or mes.fm/record, its keys (F4 = pause, F3 = new section) work in every tab. Not on the browser\'s own pages (settings, extensions, the Web Store). Only F-keys and keys with Ctrl / Alt / Cmd are caught, so typing is never affected.';
  });
}
document.getElementById("evon").onclick = function () { chrome.permissions.request(ALL, function () { paint(); }); };
document.getElementById("evoff").onclick = function () { chrome.permissions.remove(ALL, function () { paint(); }); };
document.getElementById("edit").onclick = function () { chrome.tabs.create({ url: (navigator.userAgent.indexOf("Edg/") >= 0 ? "edge" : "chrome") + "://extensions/shortcuts" }); };
paint();
