/* node tool_apps_src/recorder-keys-tests.js : MES Recorder Keys extension rules */
"use strict";
const assert = require("assert"), fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
const M = require("../mes.fm/record/extension/names.js"), man = JSON.parse(fs.readFileSync(path.join(root, "mes.fm/record/extension/manifest.json")));
let n = 0; const eq = (a, b) => { assert.deepStrictEqual(a, b); n++; };
eq(M.pcName("⇧⌘8"), "Windows + Shift + 8"); eq(M.pcName("⌃⌥⇧⌘K"), "Windows + Ctrl + Alt + Shift + K");
eq(M.pcName("Ctrl+Alt+P"), "Ctrl + Alt + P"); eq(M.pcName("Cmd+Shift+S"), "Windows + Shift + S"); eq(M.pcName("F4"), "F4"); eq(M.pcName(""), "");
const k = (a) => M.forTabs(a).map((x) => x.k + "=" + x.c).join(" ");
eq(k([{ k: "F4", c: "pause" }, { k: "F3", c: "section" }]), "F4=pause F3=section");
eq(k([{ k: "r", c: "stop" }, { k: "p", c: "pause" }, { k: "F3", c: "section" }, { k: "s", c: "shot" }]), "F4=pause F3=section");   // Screen Recorder "Standard"
eq(k([{ k: "F8", c: "pause" }]), "F8=pause"); eq(k([]), ""); eq(k(null), "");
eq(k([{ k: "p", c: "pause" }, { k: "F4", c: "stop" }]), "F4=stop");   // F4 is already something else
eq(k([{ k: "Ctrl+Shift+P", c: "pause" }, { k: "x", c: "nope" }]), "Ctrl+Shift+P=pause");
/* the defaults must stay the ones MES Notes has */
const notes = fs.readFileSync(path.join(root, "tool_apps_src/notes/record.js"), "utf8").match(/function mesKeys\(\) \{ return (\{.*?\}); \}/)[1], nk = eval("(" + notes + ")");
eq(M.DEF, [{ k: nk.pause, c: "pause" }, { k: nk.section, c: "section" }]);
eq(Object.keys(man.commands).filter((c) => man.commands[c].suggested_key), Object.keys(nk).filter((a) => nk[a]));
assert(man.description.length <= 132); n++;
console.log(n + " passed");
