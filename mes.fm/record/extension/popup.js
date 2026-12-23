"use strict";
var ALL = { origins: ["<all_urls>"] }, $ = function (id) { return document.getElementById(id); };
var MAC = /Mac/i.test(navigator.platform || navigator.userAgent), S = { pc: false, keys: MESRK.DEF, cmds: [] };
function row(key, name) {
  var li = document.createElement("li"), pc = MAC && S.pc && key ? MESRK.pcName(key) : "";
  function kbd(t) { var k = document.createElement("kbd"); k.textContent = t; li.append(k, " "); }
  if (!key) kbd("off"); else if (pc && pc !== key) { kbd(pc); var s = document.createElement("small"); s.textContent = "(" + key + ") "; li.append(s); } else kbd(key);
  li.append(name); return li;
}
function paint() {
  $("t").replaceChildren.apply($("t"), S.keys.map(function (x) { return row(x.k, MESRK.NAMES[x.c]); }));
  $("tn").hidden = !!S.keys.length;
  $("k").replaceChildren.apply($("k"), S.cmds.map(function (c) { return row(c.shortcut, MESRK.NAMES[c.name]); }));
  $("cmd").textContent = !MAC ? "Ctrl or Alt" : S.pc ? "Ctrl, Alt or the Windows key" : "Ctrl, Option or Cmd";
  $("pcl").hidden = !MAC; $("pc").checked = S.pc;
}
function access() { chrome.permissions.contains(ALL, function (on) { $("evon").hidden = on; $("evoff").hidden = !on; $("on").hidden = !on; $("off").hidden = on; }); }
chrome.commands.getAll(function (cs) { S.cmds = cs.filter(function (c) { return MESRK.NAMES[c.name]; }).sort(function (a, b) { return MESRK.ORDER.indexOf(a.name) - MESRK.ORDER.indexOf(b.name); }); paint(); });
chrome.storage.local.get(["pckb", "mesrkKeys"], function (o) { S.pc = !!(o && o.pckb); if (o && Array.isArray(o.mesrkKeys)) S.keys = o.mesrkKeys; paint(); });
$("pc").onchange = function () { S.pc = this.checked; chrome.storage.local.set({ pckb: S.pc }); paint(); };
$("evon").onclick = function () { chrome.permissions.request(ALL, access); };
$("evoff").onclick = function () { chrome.permissions.remove(ALL, access); };
$("edit").onclick = function () { chrome.tabs.create({ url: (navigator.userAgent.indexOf("Edg/") >= 0 ? "edge" : "chrome") + "://extensions/shortcuts" }); };
access();
