"use strict";
var NAMES = { pause: "Pause / resume", stop: "Start / stop", shot: "Screenshot" };
chrome.commands.getAll(function (cs) {
  document.getElementById("k").innerHTML = cs.filter(function (c) { return NAMES[c.name]; }).map(function (c) { return "<li><kbd>" + (c.shortcut || "not set") + "</kbd> " + NAMES[c.name] + "</li>"; }).join("");
});
document.getElementById("edit").onclick = function () { chrome.tabs.create({ url: (navigator.userAgent.indexOf("Edg/") >= 0 ? "edge" : "chrome") + "://extensions/shortcuts" }); };
