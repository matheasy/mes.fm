/* node tool_apps_src/symbol-picker-tests.js */
"use strict";
const store = {}; global.localStorage = { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); } };
const S = require("../mes.fm/main_js/symbol-picker.js"), cp = require("child_process"); let n = 0, bad = 0;
function ok(c, m, x) { n++; if (!c) { bad++; console.log("FAIL " + m, x === undefined ? "" : JSON.stringify(x)); } }
const f = (q, k) => S.find(q).slice(0, k || 1).map(s => s.c).join("");
[["greater than or equal", "≥"], [">=", "≥"], ["<=", "≤"], ["!=", "≠"], ["+-", "±"], ["->", "→"], ["\\geq", "≥"], ["pi", "π"], ["Pi", "Π"], ["omega", "ω"], ["Omega", "Ω"], ["\\Delta", "Δ"], ["infinity", "∞"], ["≈", "≈"], ["1/2", "½"], ["degree", "°"], ["euro", "€"]].forEach(([q, c]) => ok(f(q) === c, "find " + q, f(q, 5)));
ok(f("greater", 9).includes("≥") && f("equal", 20).includes("≤"), "one word"); ok(!S.find("").length && !S.find("zzzz").length, "nothing");
S.used("≥"); S.used("π"); S.used("≥"); ok(S.recent().join("") === "≥π", "recent: newest first, once each", S.recent());
S.all.slice(0, 40).forEach(s => S.used(s.c)); ok(S.recent().length === 24, "at most 24"); store["mes-symbols-recent-v1"] = '{"a":1}'; ok(!S.recent().length, "a broken list is no list");
ok(cp.spawnSync("node", [__dirname + "/symbol-picker/sync.js", "--check"]).status === 0, "the list is the one of /symbols");
console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
