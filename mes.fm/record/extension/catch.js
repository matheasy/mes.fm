/* MES Recorder Keys, "every tab" mode: put into every page (after you allow it in the popup). While a MES recording is on, the
 * record keys the recording page uses (F4 by default) are caught here and sent to that tab, so they work in whichever tab is in front.
 * Plain letters / digits / Space are never caught (they would stop you typing): only F-keys and keys with Ctrl, Alt or Cmd. */
"use strict";
(function () {
  if (window.__mesRecCatch) return; window.__mesRecCatch = true;
  if (location.hostname === "mes.fm" && /^\/(record|notes|screen-recorder)(\/|$)/.test(location.pathname)) return;   // the page handles its own keys
  var st = { rec: "", keys: [] };
  function load() { try { chrome.storage.local.get("mesrk", function (o) { if (o && o.mesrk) st = o.mesrk; }); } catch (e) { /* ignore */ } }
  load();
  try { chrome.storage.onChanged.addListener(function (ch, area) { if (area === "local" && ch.mesrk) st = ch.mesrk.newValue || { rec: "", keys: [] }; }); } catch (e) { /* ignore */ }
  function names(e) {
    var k = e.key; if (!k || /^(Control|Shift|Alt|Meta|OS|Dead|Unidentified|Process)$/.test(k)) return [];
    if (k === " ") k = "Space";
    var mods = (e.ctrlKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "");
    // MES Notes writes "Ctrl+Shift+P", the Screen Recorder "Ctrl+p": try both spellings
    var a = mods + (e.shiftKey ? "Shift+" : "") + (e.metaKey ? "Cmd+" : "") + (k.length === 1 ? k.toUpperCase() : k);
    var b = mods + (e.metaKey ? "Cmd+" : "") + (e.shiftKey && k.length > 1 ? "Shift+" : "") + (k.length === 1 ? k.toLowerCase() : k);
    return [a, b];
  }
  window.addEventListener("keydown", function (e) {
    if (!st.rec || !st.keys || !st.keys.length || e.repeat) return;
    if (!/^F\d{1,2}$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    var n = names(e), hit = null;
    st.keys.forEach(function (x) { if (!hit && x && x.k && n.indexOf(x.k) >= 0) hit = x.c; });
    if (!hit) return;
    e.preventDefault(); e.stopPropagation();
    try { chrome.runtime.sendMessage({ t: "cmd", c: hit }); } catch (x) { /* extension reloaded */ }
  }, true);
})();
