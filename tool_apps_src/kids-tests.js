// node tool_apps_src/kids-tests.js  -- MES Kids (tool_apps_src/kids/lib.js)
"use strict";
const K = require("./kids/bible.js"), fs = require("fs"), path = require("path");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }

// data
const ids = new Set();
K.ITEMS.forEach(it => { ok(!ids.has(it.id), "unique id " + it.id); ids.add(it.id); ok(it.word && it.pic, "word + pic " + it.id); ok(K.CATS.some(c => c.id === it.cat), "known cat " + it.id); });
ok(K.ITEMS.filter(i => i.cat === "letters").length === 26, "26 letters");
ok(K.ITEMS.filter(i => i.cat === "numbers").length === 20, "20 numbers");
for (const m in K.MODES) K.MODES[m].cats.forEach(c => ok(K.CATS.some(x => x.id === c), "mode cat " + m + c));

// every recording: file on disk, mp3, small, credited with a free licence; every animal with a recording points at a real entry
const SND = path.join(__dirname, "..", "mes.fm", "kids", "sounds");
for (const k in K.SOUNDS) {
	const s = K.SOUNDS[k], f = path.join(SND, k + ".mp3");
	ok(fs.existsSync(f), "sound file " + k);
	if (fs.existsSync(f)) { const b = fs.readFileSync(f); ok(b.length > 2000 && b.length < 80000, "sound size " + k + " " + b.length); ok(b[0] === 0x49 || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), "mp3 header " + k); }
	ok(/^(Public domain|CC0)$/.test(s[3]), "free licence " + k);
	ok(/^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|freesound\.org\/people\/[^/]+\/sounds\/\d+\/)/.test(s[1]), "source page " + k);
	ok(K.ITEMS.some(i => i.snd === k), "sound used " + k);
}
fs.readdirSync(SND).forEach(f => ok(K.SOUNDS[f.replace(/\.mp3$/, "")], "no stray sound file " + f));
K.ITEMS.forEach(it => { if (it.snd) { ok(K.SOUNDS[it.snd], "snd entry " + it.id); ok(K.soundFor(it) === "/kids/sounds/" + it.snd + ".mp3", "soundFor " + it.id); ok(it.sw || it.cat === "anabc", "sound word " + it.id); } });
ok(K.deck("animals").every(id => K.soundFor(K.BY_ID[id])), "every animal of the page has a real recording");

// decks
ok(K.deck("animals").every(id => K.hasSound(K.BY_ID[id])), "animal page only has animals with a sound");
ok(K.deck("animals").length === 45, "45 animals with a sound: " + K.deck("animals").length);
const sws = K.deck("animals").map(id => K.BY_ID[id].sw.toLowerCase()); ok(new Set(K.deck("animals").map(id => K.BY_ID[id].snd)).size === 45, "no recording used for two animals");
// groups: every animal with a sound is in exactly one, and the group decks add up
const inG = []; for (const g in K.GROUPS) K.GROUPS[g].split(" ").forEach(k => { inG.push(k); ok(K.hasSound(K.BY_ID["animals:" + k] || {}), "group animal has a sound " + k); });
ok(new Set(inG).size === 45 && inG.length === 45, "every animal in one group");
ok(K.SETS.animals.filter(s => s[4]).reduce((n, s) => n + K.deck("animals", s[3], { group: s[4] }).length, 0) === 45, "group decks add up");
// animal alphabet: 26 letters in order, the word starts with its letter (X: ends with it), picture on disk, recording exists
const AB = K.deck("animals", ["anabc"]).map(id => K.BY_ID[id]);
ok(AB.map(i => i.letter).join("") === "abcdefghijklmnopqrstuvwxyz", "animal ABC in order");
AB.forEach(i => { const w = K.BY_ID[i.an].word.toLowerCase(); ok(w.replace(/^(blue|sea) /, "").startsWith(i.ex) && (i.end ? i.ex.endsWith(i.letter) : i.ex[0] === i.letter), "letter fits " + i.id); ok(i.ph && fs.existsSync(path.join(__dirname, "..", "mes.fm", i.ph.split("?")[0])), "photo " + i.id); });
ok(AB.filter(i => !i.snd).map(i => i.letter).join("") === "ijuvy", "letters without a sound: " + AB.filter(i => !i.snd).map(i => i.letter).join(""));
ok(K.speakText(K.BY_ID["anabc:b"]) === "B. B is for bear." && K.speakText(K.BY_ID["anabc:x"]) === "X. Fox ends with X.", "animal ABC speech");
ok(K.keyToId("b", K.deck("abc", ["anabc"])) === "anabc:b" && K.orderFor(K.clean({ set: { animals: "abc" } }), "animals") === "order" && K.orderFor(K.clean({}), "animals") === "shuffle", "animal ABC keys and order");
ok(K.clean({ set: { animals: "farm", abc: "nope" }, view: { animals: "guess", abc: "x" } }).set.animals === "farm" && !K.clean({ set: { abc: "nope" } }).set.abc && K.clean({ view: { animals: "guess" } }).view.animals === "guess" && !K.clean({ view: { abc: "x" } }).view.abc, "clean set + view");
// two animals that say the same word are never offered together
for (let s = 0; s < 400; s++) { const P = K.deck("animals"), id = P[s % 45], c = K.quizChoices(id, P, 4, K.rng(s)); ok(c.filter(x => K.BY_ID[x].sw.toLowerCase() === K.BY_ID[id].sw.toLowerCase()).length === 1, "one right answer " + id); }
// photos by other people: credited, free licence, on disk
for (const k in K.PHOTO_CREDITS) { const p = K.PHOTO_CREDITS[k]; ok(/^(CC0|Public domain)$/.test(p[3]) && /^https:\/\/(www\.flickr\.com|www\.inaturalist\.org)\//.test(p[1]) && p[2], "photo credit " + k); ok(fs.existsSync(path.join(__dirname, "../mes.fm/kids/img/animals", k + ".jpg")), "credited photo exists " + k); }
// printed cards: every card once, and each back lies behind its front when the sheet is flipped on the long edge
for (const n of [1, 2, 4, 6, 9]) for (const two of [false, true]) {
	const ids = K.deck("abc"), sh = K.sheets(ids, n, two), g = K.PRINT[n], fr = two ? sh.filter((_, i) => i % 2 === 0) : sh;
	ok(fr.flat().filter(Boolean).map(c => c.id).join() === ids.join() && sh.every(s => s.length === n), "sheets " + n + two);
	if (two) fr.forEach((f, i) => { const b = sh[i * 2 + 1]; for (let y = 0; y < g[1]; y++) for (let x = 0; x < g[0]; x++) { const a = f[y * g[0] + x], z = b[y * g[0] + g[0] - 1 - x]; ok((!a && !z) || (a.id === z.id && z.back && !a.back), "back behind front"); } });
}
ok(K.deck("abc").length === 26 && K.deck("abc")[0] === "letters:a", "abc deck in order");
ok(K.deck("numbers", null, { maxNum: 5 }).length === 5 && K.deck("numbers", null, { maxNum: 20 }).length === 20, "numbers capped");
ok(K.deck("shapes", ["colours"]).every(id => id.startsWith("colours:")), "shapes page colours only");
ok(K.deck("shapes", ["letters"]).length === K.deck("shapes").length, "a category the page doesn't allow falls back to the default");
ok(K.deck("cards", ["food", "vehicles"]).every(id => /^(food|vehicles):/.test(id)), "flashcards chosen cats");

// shuffle / reshuffle / step
const r = K.rng(42), arr = Array.from({ length: 30 }, (_, i) => i), sh = K.shuffle(arr, r);
ok(sh.length === 30 && sh.slice().sort((a, b) => a - b).join() === arr.join(), "shuffle is a permutation");
ok(sh.join() !== arr.join(), "shuffle changes the order");
ok(K.shuffle(arr, K.rng(7)).join() === K.shuffle(arr, K.rng(7)).join(), "seeded shuffle repeatable");
for (let s = 0; s < 50; s++) ok(K.reshuffle(arr, 5, K.rng(s))[0] !== 5, "reshuffle avoids the current card");
ok(K.step(0, -1, 5) === 4 && K.step(4, 1, 5) === 0 && K.step(2, 1, 0) === 0, "step wraps");

// quiz
for (let s = 0; s < 300; s++) {
	const pool = K.deck(s % 2 ? "cards" : "shapes"), id = pool[s % pool.length], nn = 2 + (s % 3);
	const ch = K.quizChoices(id, pool, nn, K.rng(s));
	ok(ch.length === nn, "quiz size " + id);
	ok(ch.indexOf(id) >= 0, "quiz contains answer " + id);
	ok(new Set(ch).size === ch.length, "quiz distinct " + id);
	ok(new Set(ch.map(x => K.BY_ID[x].word.toLowerCase())).size === ch.length, "quiz distinct words " + id);
	ok(new Set(ch.map(x => K.BY_ID[x].pic)).size === ch.length, "quiz distinct pictures " + id);
}
// same category preferred
const cq = K.quizChoices("animals:dog", K.deck("cards"), 3, K.rng(1));
ok(cq.every(x => x.startsWith("animals:")), "quiz picks from the same category first");
// tiny pool still gets enough choices
ok(K.quizChoices("numbers:1", ["numbers:1", "numbers:2"], 3, K.rng(3)).length === 3, "quiz fills from outside a small pool");
// orange the colour vs orange the fruit never together
for (let s = 0; s < 100; s++) { const c = K.quizChoices("colours:orange", K.deck("cards", ["colours", "food"]), 4, K.rng(s)); ok(!c.includes("food:orange"), "no two oranges"); }

// words
ok(K.label(K.BY_ID["letters:b"], "title") === "Bb" && K.label(K.BY_ID["letters:b"], "upper") === "B" && K.label(K.BY_ID["letters:b"], "lower") === "b", "letter case");
ok(K.label(K.BY_ID["animals:cat"], "upper") === "CAT" && K.label(K.BY_ID["animals:cat"], "lower") === "cat" && K.label(K.BY_ID["things:teddy"], "title") === "Teddy bear", "word case");
ok(K.label(K.BY_ID["numbers:7"], "upper") === "7", "number label");
ok(K.speakText(K.BY_ID["letters:a"]) === "A. A is for apple.", "letter speech");
ok(K.speakText(K.BY_ID["numbers:3"], { count: true }) === "Three. One, two, three!", "counting speech");
ok(K.speakText(K.BY_ID["numbers:3"], { count: false }) === "Three.", "number speech");
ok(K.speakText(K.BY_ID["animals:cow"], { soundWord: true }) === "Cow. The cow says moo!", "animal sound speech");
ok(/Find the letter Q/.test(K.findPrompt(K.BY_ID["letters:q"])) && /Find blue/.test(K.findPrompt(K.BY_ID["colours:blue"])), "prompts");
ok(/Who says woof woof\? Find the dog/.test(K.findPrompt(K.BY_ID["animals:dog"])), "animal prompt");
ok(/Try again!$/.test(K.gentle(K.BY_ID["food:apple"])) && /That's the apple/.test(K.gentle(K.BY_ID["food:apple"])), "gentle wrong answer");
ok(/That's the pig\.$/.test(K.praise(K.BY_ID["animals:pig"], K.rng(1))), "praise");
ok(K.keyToId("c", K.deck("abc")) === "letters:c" && K.keyToId("0", K.deck("numbers")) === "numbers:10" && K.keyToId("x", K.deck("numbers")) === "", "typed keys jump");

// voices
const V = [{ name: "Zarvox", lang: "en-US", localService: true }, { name: "Samantha", lang: "en-US", localService: true }, { name: "Thomas", lang: "fr-FR", localService: true }, { name: "Google UK English Female", lang: "en-GB", localService: false }, { name: "Anna", lang: "de-DE", localService: true }];
ok(K.pickVoice(V, "en-US").name === "Samantha", "default voice skips novelty voices");
ok(K.pickVoice(V, "fr-CA").name === "Thomas", "browser language first");
ok(K.pickVoice(V, "ja-JP").name === "Google UK English Female", "falls back to the best English voice");
const W = [{ name: "Microsoft David - English (United States)", lang: "en-US", localService: true }, { name: "Microsoft Zira - English (United States)", lang: "en-US", localService: true },
	{ name: "Microsoft Guy Online (Natural) - English (United States)", lang: "en-US" }, { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
	{ name: "Google US English", lang: "en-US" }, { name: "Samantha", lang: "en-US", localService: true }, { name: "Ava (Premium)", lang: "en-US", localService: true }, { name: "Zarvox", lang: "en-US", localService: true }];
ok(K.pickVoice(W.slice(0, 5), "en-US").name.indexOf("Aria") >= 0, "Edge: a Natural female voice first");
ok(K.pickVoice([W[0], W[1], W[4]], "en-US").name === "Google US English", "Chrome: the Google voice before the basic ones");
ok(K.pickVoice(W.slice(5), "en-US").name === "Ava (Premium)", "Apple: a Premium voice first");
ok(K.pickVoice([W[0], W[1]], "en-US").name.indexOf("Zira") >= 0, "female before male");
ok(K.pickVoice([{ name: "Bahh", lang: "en-US", localService: true }, { name: "Kathy", lang: "en-US", localService: true }, { name: "Karen", lang: "en-AU", localService: true }], "en-US").name === "Karen", "old and novelty Mac voices last");
ok(K.pickVoice(W.slice(5), "en-US", { "Ava (Premium)|en-US": 1 }).name === "Samantha", "bad voices are skipped");
ok(K.styleText("Cow.", "teacher") === "Cow!" && K.styleText("Cow. The cow says moo!", "robot") === "Cow. The. cow. says. moo." && K.styleText("Cow.", "giant") === "Cow.", "voice styles change the text");
ok(Object.keys(K.STYLES).every(s => K.STYLES[s].rate >= 0.4 && K.STYLES[s].rate <= 1.5 && K.STYLES[s].pitch >= 0.5 && K.STYLES[s].pitch <= 2), "styles within the slider ranges");
ok(K.clean({ style: "robot" }).style === "robot" && K.clean({ style: "x" }).style === "teacher", "clean style");
ok(K.speechFailure({ error: "interrupted" }) === "" && K.speechFailure({ started: false }) === "nostart" && K.speechFailure({ started: true, words: 5, ms: 50, expectMs: 3000 }) === "silent" && K.speechFailure({ started: true, words: 5, ms: 2500, expectMs: 3000 }) === "", "bad voice detection");
ok(Object.keys(K.pruneBadVoices({ a: { t: 0 }, b: { t: 1e12 } }, 1e12 + 1000)).join() === "b", "bad voices are forgotten after 30 days");
// labels match the pictures
ok(K.BY_ID["animals:monkey"].word === "Monkey" && K.BY_ID["animals:deer"].word === "Deer" && K.BY_ID["animals:crocodile"].word === "Crocodile" && K.BY_ID["animals:cricket"].word === "Cricket", "animal names match their emoji");
ok(K.filterVoices(V, "uk female").length === 1 && K.filterVoices(V, "fr").length === 1 && K.filterVoices(V, "online").length === 1 && K.filterVoices(V, "").length === 5, "voice search");

// settings
const c = K.clean({ rate: 9, pitch: "x", lcase: "weird", maxNum: 7, adv: 6, quizN: 4, cats: { cards: ["food", "nope"], abc: "x" }, auto: false, voice: 5 });
ok(c.rate === 1.5 && c.pitch === K.DEFAULTS.pitch && c.lcase === "title" && c.maxNum === 10 && c.adv === 6 && c.quizN === 4, "clean numbers");
ok(c.cats.cards.join() === "food" && !c.cats.abc && c.auto === false && c.voice === "", "clean cats + flags");
ok(K.clean(null).rate === 0.82 && K.clean(null).style === "teacher", "slower default speech rate");

ok(K.orderFor(K.clean({}), "abc") === "order" && K.orderFor(K.clean({}), "cards") === "shuffle" && K.orderFor(K.clean({ ord: { abc: "shuffle", x: "order" } }), "abc") === "shuffle", "order per page");

// math page: every question for every age is well formed, the answer is right, no fail state (every wrong choice explains itself)
const NW = K.NUMW;
const seen = { 1: new Set(), 2: new Set(), 3: new Set() };
for (const age of [1, 2, 3]) for (let s = 0; s < 1500; s++) {
	const nc = 2 + (s % 3), q = K.mathQ(age, K.rng(s * 7 + age), null, nc);
	seen[age].add(q.kind);
	ok(K.MATH_KINDS[age].includes(q.kind), "kind fits the age " + age + q.kind);
	ok(q.say && q.text && q.right && q.key, "texts " + q.key);
	ok(q.ans >= 0 && q.ans < q.choices.length, "answer index " + q.key);
	ok(q.choices.length === (q.kind === "more" ? 2 : age === 1 ? Math.min(nc, 3) : q.kind === "pattern" ? Math.min(nc, 3) : nc), "choice count " + q.key + " " + q.choices.length + " nc " + nc);
	ok(new Set(q.choices.map(c => String(c.v))).size === q.choices.length, "distinct choices " + q.key);
	q.choices.forEach((c, i) => { ok(i === q.ans ? c.no === "" : /Try again!$/.test(c.no), "gentle wrong line " + q.key); ok(c.say, "choice spoken " + q.key); });
	const A = q.choices[q.ans].v;
	const m = /^(\d+) ([+−]) (\d+) = \?$/.exec(q.text);
	if (m) ok(A === (m[2] === "+" ? +m[1] + +m[3] : +m[1] - +m[3]), "sum right " + q.text + " -> " + A);
	if (q.kind === "count" || q.kind === "count10") { ok(A === q.parts[0].n, "count right " + q.key); ok(q.kind === "count" ? A <= 5 : A <= 10, "count range"); }
	if (q.kind === "more") ok(q.choices[q.ans].v > q.choices[1 - q.ans].v, "more right " + q.key);
	if (q.kind === "take") ok(A === q.parts[0].n - q.parts[0].gone && A >= 1, "take away right " + q.key);
	if (q.kind === "after" || q.kind === "before") { const n = +/\d+/.exec(q.text)[0]; ok(A === n + (q.kind === "after" ? 1 : -1), "before/after right " + q.key); }
	if (q.kind === "add") ok(A <= 10, "pictures add up to at most ten");
	if (q.kind === "add20" || q.kind === "sub20") ok(A >= 0 && A <= 20, "within 20 " + q.key);
	if (q.kind === "skip") { const v = q.parts.filter(p => p.t === "num").map(p => p.v); ok(A - v[2] === v[2] - v[1] && v[1] - v[0] === v[2] - v[1], "skip counting right " + q.key); }
	if (q.kind === "pattern") { const row = q.parts.filter(p => p.t === "shape").map(p => p.name); ok(row.length === 5, "pattern length"); ok(q.choices.some(c => c.v === A), "pattern answer offered");
		// the answer continues the repeating unit (period 2 or 3)
		const per = [2, 3].find(L => row.every((x, i) => i < L || x === row[i - L])); ok(per && A === row[5 % per], "pattern next " + q.key); }
	if (q.kind === "sides") ok({ triangle: 3, square: 4, pentagon: 5, hexagon: 6 }[A] === +/\d/.exec(q.text)[0], "sides right " + q.key);
	q.choices.forEach(c => { if (c.show.t === "shape") ok(["circle", "square", "triangle", "star", "heart", "diamond", "pentagon", "hexagon"].includes(c.show.name), "known shape " + c.show.name); });
	ok(!/undefined|NaN/.test(JSON.stringify(q)), "no undefined " + q.key);
	ok(/^[A-Z0-9]/.test(q.right) && /^[A-Z]/.test(q.say), "sentences start with a capital " + q.key);
}
for (const age of [1, 2, 3]) ok(seen[age].size === new Set(K.MATH_KINDS[age]).size, "every kind appears for age " + age);
ok(K.mathQ(9, K.rng(1)).age === 2 && K.clean({ age: 3 }).age === 3 && K.clean({ age: 7 }).age === 2, "age defaults to 4-5");
// no immediate repeats
let rep = 0; for (let s = 0; s < 300; s++) { const r = K.rng(s), a = K.mathQ(1, r), b = K.mathQ(1, r, a.key); if (a.key === b.key) rep++; } ok(rep < 3, "same question twice in a row is rare: " + rep);
ok(/^(Yes|Great|You|Super|Hooray|Amazing|That's|Brilliant)/.test(K.cheer(K.rng(2))), "cheer");
ok(K.MODES.math && K.deck("math").length > 0, "math mode exists");
// the crescent shape is a real filled shape (its inner arc fits between the two points), so it isn't drawn as a thin outline
const appJs = fs.readFileSync(path.join(__dirname, "kids", "app.js"), "utf8"), cres = /case "crescent": b = '<path d="([^"]+)"/.exec(appJs)[1];
const nums = cres.match(/-?\d+(\.\d+)?/g).map(Number); // M x y A r r 0 1 0 x y A r r 0 0 1 x y
const [mx, my, r1, , , , , x2, y2, r2] = nums, chord = Math.hypot(x2 - mx, y2 - my);
ok(2 * r1 >= chord && 2 * r2 >= chord && Math.abs(r1 - r2) > 2, "crescent arcs fit their chord and differ in size (" + cres + ")");

// natural AI voices: every fixed line the cards can say is covered by pre-made clips (MESKids.voiceLines), keys don't collide, letter names
{
	const L = K.voiceLines(), have = new Set(L.map((x) => x[0])), keys = new Set(L.map((x) => K.vkey(x[0])));
	ok(keys.size === L.length, "voice clip keys are unique (" + L.length + ")");
	let miss = [];
	const need = (t) => K.vSentences(t).forEach((x) => { if (!have.has(x)) miss.push(x); });
	K.ITEMS.forEach((it) => { if (it.story) { need(K.storyText(it, true)); return; } need(K.speakText(it, { count: true })); need(K.speakText(it, { count: false })); need(K.findPrompt(it)); need(K.gentle(it)); for (let i = 0; i < 8; i++) need(K.praise(it, () => i / 8)); });
	for (let i = 0; i < 8; i++) need(K.cheer(() => i / 8));
	// Bible quiz: every question, answer line and gentle "try again" line of every age, over many seeds
	for (let a = 1; a <= 3; a++) for (let sd = 1; sd < 300; sd++) for (const nc of [2, 3, 4]) { const q = K.bibleQ(a, K.rng(sd * 7 + a), "", nc); need(q.say); need(q.right); q.choices.forEach((c) => { if (c.no) need(c.no); }); }
	ok(!miss.length, "every card line has clips: " + miss.slice(0, 5).join(" | "));
	ok(JSON.stringify(K.vSentences("Who says moo? Find the cow!")) === '["Who says moo?","Find the cow!"]' && K.vSentences("One, two, three!").length === 1, "sentence split");
	ok(K.clean({ ai: "nope" }).ai === "af_heart" && K.clean({ ai: "" }).ai === "" && K.clean({ ai: "bf_emma" }).ai === "bf_emma", "ai voice setting is checked");
	// clips that were made: index.json lists exactly the lines
	const vdir = path.join(__dirname, "../mes.fm/kids/voice");
	for (const [vid] of K.AI_VOICES) { const f = path.join(vdir, vid, "index.json"); if (!fs.existsSync(f)) continue; const j = JSON.parse(fs.readFileSync(f, "utf8")); ok(j.keys.length === keys.size && j.keys.every((k) => keys.has(k) && fs.existsSync(path.join(vdir, vid, k + ".mp3"))), vid + " clips match the lines"); }
}


// ---------- Bible stories (bible.js) ----------
{
	ok(K.BIBLE.length === 14, "14 Bible stories");
	ok(K.MODES.bible && K.MODES.bible.cats.length === 14 && K.MODES.bible.order, "bible mode: every story, in order");
	const kjv = /\b(thou|thy|hath|ye|unto|spake|LORD)\b/;
	K.BIBLE.forEach((s) => {
		ok(s.pages.length === 4, "4 pages " + s.id);
		ok(s.verse && /^(Genesis|Exodus|Psalm|Jonah|Daniel|Luke|Mark|John) \d+:\d+$/.test(s.ref), "verse + reference " + s.id);
		ok(K.deck("bible", [s.cat]).join() === s.pages.join(), "deck of one story in page order " + s.id);
		const last = K.BY_ID[s.pages[3]];
		ok(last.verse === s.verse && K.verseSay(last).indexOf("LORD") < 0, "verse on the last page, LORD said as Lord " + s.id);
		ok(K.coverPage(s) >= 1 && K.coverPage(s) <= 4, "cover page " + s.id);
		s.pages.forEach((id) => { const it = K.BY_ID[id]; ok(it.text.length < 170, "short page text " + id); ok(it.ph === "/kids/img/bible/" + it.key + ".jpg?v=1", "photo path " + id); ok(fs.existsSync(path.join(__dirname, "../mes.fm/kids/img/bible/" + it.key + ".jpg")), "photo file " + id); ok(!kjv.test(it.text), "own words, not KJV, on " + id); });
	});
	ok(K.sayRef("Genesis 1:1") === "Genesis chapter 1, verse 1" && K.sayRef("Psalm 23:1") === "Psalm 23, verse 1", "references read out");
	// quiz: no fail state, exactly one right answer, no repeats, the right answer is always there, every age
	for (let a = 1; a <= 3; a++) {
		const seen = new Set(); let last = "";
		for (let sd = 1; sd < 400; sd++) for (const nc of [2, 3, 4]) {
			const q = K.bibleQ(a, K.rng(sd * 13 + a), last, nc);
			ok(q.choices.length === nc, "bible q " + a + " has " + nc + " choices");
			ok(q.choices.filter((c) => !c.no).length === 1 && !q.choices[q.ans].no, "one right answer " + a);
			ok(new Set(q.choices.map((c) => c.v)).size === nc, "no repeated choice " + a);
			ok(q.choices.every((c, k) => k === q.ans || /Try again!$/.test(c.no)), "gentle try again " + a);
			ok(q.key !== last || sd === 1, "no same question twice in a row " + a);
			last = q.key; seen.add(q.key);
			if (a === 1) q.choices.forEach((c) => ok(c.show.t === "pic" && fs.existsSync(path.join(__dirname, "../mes.fm" + c.show.ph.split("?")[0])), "story picture exists " + c.v));
		}
		ok(seen.size >= (a === 1 ? 14 : a === 2 ? 16 : 20), "every question comes up, age " + a + " (" + seen.size + ")");
	}
	K.BTHINGS.forEach((t) => ok(K.BIBLE_BY[t[0]], "thing question story " + t[0]));
	K.BNAMES.forEach((t) => ok(K.BIBLE_BY[t[0]] && t[3].indexOf(t[2]) < 0, "name question " + t[1]));
}

// my own voice: keys, merge (newest wins, deletes as tombstones), backup read
{
	ok(K.recKey("animals:cow", "say") === "animals:cow|say" && K.recKey("animals:cow", "snd") === "animals:cow|snd" && K.recKey("x", "zz") === "x|say", "recKey");
	const a = { clips: { "a|say": { t: 10, b64: "AA" }, "b|say": { t: 5, b64: "BB" } }, del: {} };
	const b = { clips: { "a|say": { t: 20, b64: "A2" }, "c|snd": { t: 3, b64: "CC" } }, del: { "b|say": 8 } };
	const m = K.recMerge(a, b);
	ok(m.clips["a|say"].b64 === "A2" && m.clips["c|snd"] && !m.clips["b|say"] && m.del["b|say"] === 8, "merge newest + delete");
	ok(m.add.sort().join() === "a|say,c|snd" && m.drop.join() === "b|say", "merge add / drop lists");
	const m2 = K.recMerge(m, { clips: { "a|say": { t: 15, b64: "old" } }, del: { "c|snd": 1 } });
	ok(m2.clips["a|say"].b64 === "A2" && m2.clips["c|snd"] && !m2.add.length && !m2.drop.length, "older clip / older delete lose");
	const m3 = K.recMerge({ clips: {}, del: { "d|say": 50 } }, { clips: { "d|say": { t: 60, b64: "D" } } });
	ok(m3.clips["d|say"] && !m3.del["d|say"], "newer clip beats older delete");
	ok(K.recSig(m.clips, m.del) === K.recSig(JSON.parse(JSON.stringify(m.clips)), m.del) && K.recSig(m.clips, m.del) !== K.recSig(m2.clips, {}), "recSig");
	const txt = JSON.stringify(K.recBackup({ "animals:cow|snd": { t: 7, type: "audio/webm;codecs=opus", ms: 1200, b64: "AAAA" }, "bad key": { t: 1, b64: "x" }, "x|say": { t: 2, b64: "<script>" } }, { "y|say": 9, "z": 3 }, 100));
	const r = K.recRead(txt);
	ok(r.clips["animals:cow|snd"] && r.clips["animals:cow|snd"].type === "audio/webm;codecs=opus" && Object.keys(r.clips).length === 1, "recRead keeps good clips only");
	ok(r.del["y|say"] === 9 && !r.del.z, "recRead deletes");
	let threw = 0; try { K.recRead("{}"); } catch (e) { threw = 1; } ok(threw, "recRead refuses other files");
	threw = 0; try { K.recRead("not json"); } catch (e) { threw = 1; } ok(threw, "recRead refuses text");
	ok(K.recMaxMs(K.ITEMS.find(i => i.story)) === 60000 && K.recMaxMs(K.BY_ID["animals:cow"]) === 10000, "recMaxMs");
	ok(K.clean({}).mine === true && K.clean({ mine: false }).mine === false, "mine setting");
}
console.log(bad ? bad + " of " + n + " checks FAILED" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
