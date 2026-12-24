/* node tool_apps_src/voice-input-tests.js : the pure parts of main_js/voice-input.js (microphone buttons) and main_js/select-search.js (where a searchable list opens) */
"use strict";
var assert = require("assert"), V = require("../mes.fm/main_js/voice-input.js"), place = require("../mes.fm/main_js/select-search.js").place, n = 0;
function eq(a, b, m) { n++; assert.deepStrictEqual(a, b, m || "check " + n); }
function ok(a, m) { n++; assert.ok(a, m || "check " + n); }

// results of one round
eq(V.collect(["hello", " world"], false), "hello world");
eq(V.collect(["hello", "hello how", "Hello how are you"], true), "Hello how are you", "Android repeats itself");
eq(V.collect(["no", "no way"], false), "no no way", "elsewhere nothing is dropped");
eq(V.collect(["", null, " a  b "], false), "a b");
eq(V.joinRounds("", "a"), "a"); eq(V.joinRounds("a", ""), "a"); eq(V.joinRounds("a", "b"), "a b");
eq(V.tidy("45 % of 5 000"), "45% of 5000");

// putting words into a text
eq(V.fit("", "hello there", "", "en-US", true), "Hello there");
eq(V.fit("", "hello there", "", "en-US", false), "hello there", "search boxes keep their case");
eq(V.fit("I like", "green tea", "", "en", true), " green tea");
eq(V.fit("I like ", "green", "tea", "en", true), "green ");
eq(V.fit("Done.", "next one", "", "en", true), " Next one");
eq(V.fit("Done. ", "next one", "", "en", true), "Next one");
eq(V.fit("Line\n", "next one", "", "en", true), "Next one");
eq(V.fit("(", "aside", ")", "en", true), "aside");
eq(V.fit("word", ", and", "", "en", true), ", and");
eq(V.fit("mes.fm/", "photo", "", "en", true), "photo");
eq(V.fit("a", "one new line two new paragraph three", "", "en", true), " one\nTwo\n\nThree");
eq(V.fit("a", "one new line two", "", "de-DE", true), " one new line two", "English only");
eq(V.fit("a", "a new linen shirt", "", "en", true), " a new linen shirt");
eq(V.fit("", "élan", "", "fr", true), "Élan");
eq(V.fit("東京", "大阪", "京都", "ja-JP", true), "大阪", "no spaces in Japanese");
eq(V.fit("안녕", "하세요", "", "ko-KR", true), " 하세요", "Korean does use spaces");
eq(V.fit("a", "  ", "", "en", true), "");

// language
eq(V.pickLang("en", ["en-CA", "en"], "text", ""), "en-CA");
eq(V.pickLang("en", ["vi-VN", "en-US"], "text", ""), "vi-VN", "own notes: own language");
eq(V.pickLang("en", ["vi-VN", "en-US"], "fill", ""), "en-US", "searches: the page's language");
eq(V.pickLang("es", ["en-US", "es-MX"], "text", ""), "es-MX");
eq(V.pickLang("es", ["en-US"], "text", ""), "es");
eq(V.pickLang("en", ["en-US"], "text", "hr-HR"), "hr-HR");
eq(V.pickLang("en", ["en-US"], "enter", "hr-HR"), "en-US", "the saved choice is for sentences only");
eq(V.pickLang("", [], "text", ""), "en-US");
eq(new Set(V.LANGS).size, V.LANGS.length);

// where a list opens: always inside what can be seen
var B = function (l, t, w, h) { return { left: l, top: t, right: l + w, bottom: t + h }; }, W = function (w, h, l, t) { return { left: l || 0, top: t || 0, width: w, height: h }; };
eq(place(B(100, 100, 200, 30), W(1200, 800), 320, 70, 256), { left: 100, top: 134, width: 320, list: 256, side: "down" });
eq(place(B(1000, 100, 180, 30), W(1200, 800), 320, 70, 256).left, 860, "near the right edge it lines up with the button's right side");
eq(place(B(100, 700, 200, 30), W(1200, 800), 320, 70, 256), { left: 100, top: 370, width: 320, list: 256, side: "up" });
var p = place(B(20, 180, 200, 40), W(844, 390), 320, 70, 256); eq(p.side, "up"); ok(p.list < 256);
eq(place(B(20, 60, 200, 40), W(844, 160), 320, 70, 256).side, "over", "phone held sideways, keyboard open");
for (var i = 0, s = 7; i < 4000; i++) {
	var R = function (m) { s = (s * 16807) % 2147483647; return s % m; }, w = 320 + R(1600), h = 130 + R(1000), v = W(w, h, R(40), R(60)), b = B(R(w), R(h), 40 + R(300), 24 + R(30));
	p = place(b, v, 100 + R(500), 70, 30 + R(300));
	ok(p.left >= v.left && p.left + p.width <= v.left + w && p.top >= v.top && p.top + 70 + p.list <= v.top + h, JSON.stringify([b, v, p]));
	if (p.side === "down") ok(p.top >= b.bottom); if (p.side === "up") ok(p.top + 70 + p.list <= b.top);
}
console.log("voice-input + select-search: " + n + " checks passed");
