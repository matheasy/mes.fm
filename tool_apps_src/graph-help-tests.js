// node tool_apps_src/graph-help-tests.js
const P = require("../mes.fm/main_js/graph-help.js"); let n = 0, bad = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) === JSON.stringify(b)) n++; else { bad++; console.log("FAILED", m, a, b); } };
const A = [["home", "Home", "V", ["0", "H"]], ["grid", "Grid", "V", ["G"]], ["none", "None", "V", []]];
eq([{ key: "g" }, { key: "G", shiftKey: true }, { key: "=" }, { key: "_" }, { key: " " }, { key: "?" }].map(P.keyName), ["G", "Shift+G", "+", "-", "Space", "?"], "names");
eq(["ArrowLeft", "Escape", "Tab", "Enter", "A", "Shift+A", "?", "Space", "F2"].map(P.fixed), [true, true, true, true, false, false, false, false, false], "fixed keys");
eq(P.mapOf(A, {}), { 0: "home", H: "home", G: "grid" }, "defaults");
let own = {}; eq(P.give(A, own, "none", -1, "H"), "home", "taken from home"); eq(own, { home: ["0"], none: ["H"] }, "moved"); eq(P.mapOf(A, own), { 0: "home", G: "grid", H: "none" }, "one job per key");
eq(P.give(A, own, "none", 0, ""), null, "removed"); eq(own, { home: ["0"] }, "none is as it was"); P.give(A, own, "home", -1, "H"); eq(own, {}, "back to the defaults: nothing kept");
P.give(A, own, "grid", 0, "X"); eq(P.mapOf(A, own).G, undefined, "the old key is free"); P.give(A, own, "grid", -1, "X"); eq(own.grid, ["X"], "no key twice");
console.log(n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
