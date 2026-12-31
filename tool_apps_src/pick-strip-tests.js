/* node tool_apps_src/pick-strip-tests.js : the order rules of main_js/pick-strip.js ("Your emojis", "Your symbols") */
"use strict";
global.window = {}; global.document = {}; require("../mes.fm/main_js/pick-strip.js"); var P = window.MESPickStrip.pure, n = 0, bad = 0;
function eq(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log("FAIL", m, JSON.stringify(a), JSON.stringify(b)); } }
eq(P.move(["a", "b", "c"], 0, 2), ["b", "c", "a"], "to the end"); eq(P.move(["a", "b", "c"], 2, 0), ["c", "a", "b"], "to the start"); eq(P.move(["a", "b"], 1, 9), ["a", "b"], "never past the end");
var L = ["\u270A\u{1F3FF}", "\u{1F600}", "x"].map(function (s) { return s.length; });   // 3, 2, 1 letters
eq(L, [3, 2, 1], "lengths"); eq(P.before(L, 0, 0), 0, "cursor at the start"); eq(P.before(L, 0, 3), 1, "after the first"); eq(P.before(L, 0, 4), 1, "inside the second counts as before it"); eq(P.before(L, 0, 6), 3, "at the end");
eq(P.span(L, 0, 0, 3), [0, 1], "one selected"); eq(P.span(L, 0, 2, 4), [0, 2], "half of two: both"); eq(P.span(L, 0, 3, 3), null, "nothing selected");
console.log(n - bad + "/" + n + " passed"); process.exit(bad ? 1 : 0);
