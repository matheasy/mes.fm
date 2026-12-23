/* MES Recorder Keys: small shared rules (popup + service worker), no browser calls. Tests: node tool_apps_src/recorder-keys-tests.js */
"use strict";
var MESRK = (function () {
  /* the same defaults as MES Notes: F4 = pause / resume, F3 = new section, everything else off */
  var DEF = [{ k: "F4", c: "pause" }, { k: "F3", c: "section" }];
  var NAMES = { pause: "Pause / resume", section: "New section", stop: "Start / stop", end: "Stop", restart: "Start the take again", shot: "Screenshot" };
  var ORDER = ["pause", "section", "stop", "end", "restart", "shot"];
  /* keys that can be caught in other tabs without getting in the way of typing */
  function usable(k) { return /^F\d{1,2}$/.test(k) || /(^|\+)(Ctrl|Alt|Cmd)\+/.test(k); }
  /* the recording page's keys, cleaned. A pause / section key that is a plain letter (the Screen Recorder's P) can't be caught in
     other tabs, so F4 / F3 stand in for it there; a key the person turned off stays off. */
  function forTabs(keys) {
    var a = (Array.isArray(keys) ? keys : []).filter(function (x) { return x && typeof x.k === "string" && typeof x.c === "string" && NAMES[x.c]; }).slice(0, 8).map(function (x) { return { k: x.k, c: x.c }; });
    var out = a.filter(function (x) { return usable(x.k); });
    DEF.forEach(function (d) {
      var has = a.some(function (x) { return x.c === d.c; }), ok = out.some(function (x) { return x.c === d.c; }), taken = out.some(function (x) { return x.k === d.k; });
      if (has && !ok && !taken) out.push({ k: d.k, c: d.c });
    });
    return out.sort(function (x, y) { return ORDER.indexOf(x.c) - ORDER.indexOf(y.c); });
  }
  /* "⇧⌘8" or "Cmd+Shift+8" -> the names printed on a PC (Windows) keyboard plugged into a Mac: "Windows + Shift + 8" */
  function pcName(s) {
    var m = { ctrl: false, win: false, alt: false, shift: false }, t = String(s || "");
    function eat(re, name) { t = t.replace(re, function () { m[name] = true; return ""; }); }
    eat(/⌘|\b(Command|Cmd|Meta)\s*\+\s*/g, "win"); eat(/⌃|\b(MacCtrl|Control|Ctrl)\s*\+\s*/g, "ctrl"); eat(/⌥|\b(Option|Alt)\s*\+\s*/g, "alt"); eat(/⇧|\bShift\s*\+\s*/g, "shift");
    t = t.trim(); if (!t) return "";
    return [m.win && "Windows", m.ctrl && "Ctrl", m.alt && "Alt", m.shift && "Shift", t].filter(Boolean).join(" + ");
  }
  return { DEF: DEF, NAMES: NAMES, ORDER: ORDER, usable: usable, forTabs: forTabs, pcName: pcName };
})();
if (typeof module !== "undefined") module.exports = MESRK;
