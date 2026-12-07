/* MES Animal Personality -- pure engine (no DOM). Browser global `MESAnimal`; node: require('./tool_apps_src/animal-personality/lib.js').
 * Page: mes.fm/animal-personality (a sub-page of the MES Birthday Personality brand). Tests: node tool_apps_src/animal-personality-tests.js
 *
 * FOR FUN ONLY. Every question, animal profile and tier name here is original writing for mes.fm.
 * Model: 24 statements, 6 for each of four traits (half of them reversed), answered 1-5. Each trait score runs -1..+1:
 *   E = Energy   (+ outgoing, lively        - quiet, inward)
 *   H = Heart    (+ warm, feeling-led        - cool, logic-led)
 *   O = Order    (+ planner, steady          - free, spontaneous)
 *   B = Boldness (+ daring, competitive      - gentle, easy-going)
 * Each animal sits at a point in that 4D space; your animal is the nearest point. How RARE an animal is comes from the model itself:
 * RARITY = the share of 40,000 simulated test-takers (answers drawn around the middle, like real survey answers) that land on it.
 * Tiers are cut from those shares, so the ladder is honest about this test, not a claim about the world population. */
(function (root) {
	"use strict";
	var TRAITS = [
		{ k: "E", name: "Energy", lo: "Quiet", hi: "Outgoing", col: "#e8590c" },
		{ k: "H", name: "Heart", lo: "Logic-led", hi: "Feeling-led", col: "#d6336c" },
		{ k: "O", name: "Order", lo: "Spontaneous", hi: "Planner", col: "#1c7ed6" },
		{ k: "B", name: "Boldness", lo: "Gentle", hi: "Daring", col: "#7048e8" }
	];
	var TK = ["E", "H", "O", "B"];

	// [trait, +1 = agreeing means more of the trait / -1 = reversed, statement]
	var QUESTIONS = [
		["E", 1, "A room full of new people gives me energy."], ["H", 1, "I can tell how a friend feels before they say a word."],
		["O", 1, "I like knowing the plan for the weekend by Thursday."], ["B", 1, "When something scary is also exciting, I usually say yes."],
		["E", -1, "After a busy day out, I need a quiet evening to recharge."], ["H", -1, "When a friend has a problem, my first move is to fix it, not to comfort them."],
		["O", -1, "My best days are the ones I did not plan."], ["B", -1, "I would rather keep the peace than win an argument."],
		["E", 1, "I am usually the one who starts the conversation."], ["H", 1, "A sad film or song can stay with me for days."],
		["O", 1, "My desk, phone or room is organised the way I like it."], ["B", 1, "I like being the one who makes the final call."],
		["E", -1, "I think things through on my own before I share them."], ["H", -1, "Facts matter more to me than feelings when I decide."],
		["O", -1, "Deadlines are more of a suggestion to me."], ["B", -1, "I prefer to follow a good leader than to lead."],
		["E", 1, "I tell stories with my hands and my whole face."], ["H", 1, "I go out of my way to make sure nobody feels left out."],
		["O", 1, "I finish one task before I start the next."], ["B", 1, "Competition brings out my best."],
		["E", -1, "A small group of close friends beats a big party."], ["H", -1, "People sometimes say I am too blunt."],
		["O", -1, "I pack for a trip an hour before I leave."], ["B", -1, "Taking big risks with money or safety makes me uneasy."]
	].map(function (q, i) { return { i: i, t: q[0], s: q[1], text: q[2] }; });
	var SCALE = ["Strongly disagree", "Disagree", "Not sure", "Agree", "Strongly agree"];

	// id, name, emoji, point [E,H,O,B], one-line tagline, portrait, strengths, watch-outs, at work, best companions (ids)
	var A = [
		["dog", "Dog", "🐕", [0.35, 0.45, 0.15, 0.0], "Loyal heart, friendly face.", "You are the friend people text first. You show up, you remember birthdays, and you make strangers feel like regulars. Your happiness is simple and contagious: a walk, a meal, the people you love in one room.", ["Loyal through thick and thin", "Warm with newcomers", "Reliable when it counts"], ["Saying yes to everyone", "Taking criticism to heart"], "Team player who keeps morale up; great in care, service, coaching and any job built on trust.", ["horse", "bear", "dolphin"]],
		["cat", "Cat", "🐈", [-0.35, -0.15, -0.05, 0.1], "Independent, curious, on your own terms.", "You keep your own schedule and your own counsel. People who earn your trust find a sharp wit and a surprisingly soft side, but you never perform for an audience. You notice everything and comment on little.", ["Self-sufficient", "Calm in a crisis", "Honest about what you want"], ["Seeming distant when you are just thinking", "Letting chances pass if they need small talk"], "Best with room to work alone: research, design, writing, coding, anything where results count more than meetings.", ["owl", "fox", "turtle"]],
		["horse", "Horse", "🐎", [0.3, 0.1, 0.35, 0.35], "Steady power, always moving.", "You love momentum. Give you a goal and a clear road and you will run it all day, carrying others along. You are practical, hard-working and happiest outdoors or on the move.", ["Stamina for long projects", "Dependable and fair", "Gets things moving"], ["Restless when stuck indoors", "Pushing yourself past tired"], "Thrives in roles with clear targets and visible progress: logistics, sport, sales, operations, trades.", ["dog", "eagle", "lion"]],
		["bear", "Bear", "🐻", [-0.3, 0.4, 0.3, 0.25], "Gentle until it matters.", "You are calm, homely and protective. Most days you are the easiest person in the room to be around; threaten someone you love and a very different side appears. You like comfort, good food and a well-stocked cupboard.", ["Protective of your people", "Patient and steady", "Strong under pressure"], ["Hibernating when life gets hard", "Holding a grudge quietly"], "The steady hand: management, healthcare, building, any role that needs calm strength.", ["dog", "wolf", "panda"]],
		["rabbit", "Rabbit", "🐇", [0.05, 0.4, -0.3, -0.5], "Quick, kind, easily delighted.", "You are light on your feet and light in spirit. You read a room in a second, you avoid conflict like a puddle, and you have a gift for small joys. Under the soft surface is a quick mind that sees danger early.", ["Sensitive to others' moods", "Quick to adapt", "Brings lightness to a group"], ["Freezing when things get tense", "Worrying about what might go wrong"], "Good in creative, caring and fast-changing jobs: hospitality, teaching young children, design, social media.", ["deer", "panda", "otter"]],
		["owl", "Owl", "🦉", [-0.6, -0.2, 0.6, -0.1], "Wise, watchful, well prepared.", "You think before you speak, and when you speak people listen. You love understanding how things work and you keep notes, lists and back-up plans. Night-time quiet is your favourite time to think.", ["Deep thinker", "Careful and accurate", "Gives advice worth taking"], ["Overthinking simple choices", "Hiding behind research instead of acting"], "Natural expert: science, law, finance, engineering, libraries, analysis.", ["cat", "turtle", "raven"]],
		["dolphin", "Dolphin", "🐬", [0.7, 0.55, -0.2, 0.05], "Playful, social, clever.", "You are fun with a purpose. You lift every group you join, learn by playing, and connect people who should know each other. You hate to see anyone left out of the game.", ["Brings people together", "Learns fast by doing", "Infectious good mood"], ["Avoiding hard, lonely work", "Spreading yourself across too many friends"], "Shines in teams and with the public: teaching, events, marketing, community work, entertainment.", ["dog", "otter", "phoenix"]],
		["fox", "Fox", "🦊", [0.2, -0.4, -0.45, 0.3], "Clever, quick, a little mischievous.", "You find the shortcut nobody else saw. You read people well, keep your plans flexible and enjoy a bit of mischief. Rules are, to you, more like a first draft.", ["Inventive problem-solver", "Charming when you want to be", "Thrives in chaos"], ["Bending rules a little too far", "Getting bored once the puzzle is solved"], "Best where wit wins: startups, negotiation, comedy, journalism, troubleshooting.", ["cat", "raven", "otter"]],
		["deer", "Deer", "🦌", [-0.5, 0.55, 0.0, -0.6], "Gentle, graceful, deeply aware.", "You move through life carefully and kindly. You feel the mood of a place before anyone else, you need calm to be at your best, and the people close to you find you endlessly tender.", ["Kind and gentle", "Highly perceptive", "Graceful under quiet pressure"], ["Running from conflict", "Absorbing other people's stress"], "Suited to calm, meaningful work: counselling, nursing, art, nature, music.", ["rabbit", "panda", "bear"]],
		["otter", "Otter", "🦦", [0.7, 0.3, -0.55, -0.2], "Playful, curious, never bored.", "Life is a river to you, and you plan to enjoy it. You collect hobbies, jokes and friends, and you turn chores into games. Nobody has more fun at a lake, a party or a long car ride.", ["Joyful and easy to be with", "Curious about everything", "Makes work feel like play"], ["Leaving things unfinished", "Dodging serious talks with a joke"], "Happiest with variety: creative agencies, travel, youth work, product testing, anything hands-on.", ["dolphin", "rabbit", "fox"]],
		["panda", "Panda", "🐼", [-0.2, 0.35, -0.45, -0.65], "Easy-going, cuddly, unhurried.", "You refuse to rush. You are the calm in other people's storms, happy with simple pleasures and very hard to annoy. Underneath the relaxed look is a stubborn streak about doing things your own way.", ["Calm and soothing", "Accepting of others", "Content with little"], ["Procrastination", "Letting others decide too often"], "Good where patience counts: care, craft, gardening, support roles, slow and careful work.", ["bear", "deer", "rabbit"]],
		["wolf", "Wolf", "🐺", [-0.2, 0.5, 0.5, 0.6], "Fierce loyalty, quiet strength.", "Your pack comes first. You are selective about who gets in, but once someone is yours you will walk through fire for them. You lead from the middle of the group, not from the front.", ["Loyal and protective", "Organised and disciplined", "Strong sense of fairness"], ["Distrust of outsiders", "Carrying too much alone"], "Strong in teams with a mission: emergency services, military, coaching, project leadership.", ["bear", "eagle", "dog"]],
		["lion", "Lion", "🦁", [0.7, 0.2, 0.3, 0.75], "Proud, generous, born to lead.", "You step forward when others step back. You like being seen, you are generous with praise and protection, and you set the tone for any room you walk into.", ["Natural leader", "Generous and protective", "Confident under pressure"], ["Needing the spotlight", "Pride that makes apologies hard"], "Made for the front: leadership, performing, public speaking, founding things.", ["horse", "eagle", "tiger"]],
		["eagle", "Eagle", "🦅", [-0.1, -0.5, 0.65, 0.6], "Focused, ambitious, sees far.", "You set the long goal and fly straight at it. You are sharp, independent and demanding, of yourself above all, and you see the big picture while others argue about the details.", ["Clear long-term vision", "Self-disciplined", "Decisive"], ["Impatience with slower people", "Coming across as cold"], "Strategy and high standards: management, aviation, surgery, investing, elite sport.", ["wolf", "lion", "owl"]],
		["octopus", "Octopus", "🐙", [-0.55, -0.55, -0.55, 0.0], "Brilliant, unusual, hard to pin down.", "Your mind works in eight directions at once. You solve odd problems in odd ways, change colour to fit any setting and keep most of yourself hidden. People find you fascinating and slightly mysterious.", ["Original thinker", "Adapts to anything", "Brilliant at puzzles"], ["Hard for others to read", "Wandering off mid-project"], "Inventor territory: research, engineering, art, hacking, anything nobody has done before.", ["fox", "raven", "cat"]],
		["turtle", "Turtle", "🐢", [-0.75, 0.2, 0.75, -0.5], "Patient, wise, built to last.", "You win the long race. You are careful, steady and in no hurry, and you have a quiet wisdom that comes from watching more than talking. Your shell is home, and you carry it well.", ["Patience few people have", "Steady and dependable", "Wise and calm advice"], ["Slow to change course", "Retreating into your shell"], "Long-game careers: archives, accounting, conservation, crafts, research that takes years.", ["owl", "panda", "bear"]],
		["tiger", "Tiger", "🐅", [0.15, -0.55, 0.15, 0.9], "Intense, fearless, single-minded.", "You do nothing halfway. When you want something, you go for it with total focus and real courage. You need freedom and respect, and you give both back to people who stand up to you.", ["Courageous", "Intense focus", "Independent"], ["Steamrolling quieter people", "Short temper when blocked"], "Where nerve wins: competitive sport, entrepreneurship, crisis work, trading, exploration.", ["lion", "eagle", "dragon"]],
		["raven", "Raven", "🐦‍⬛", [-0.75, -0.65, 0.25, 0.5], "Sharp, mysterious, knows a secret.", "You see what others miss and you remember it. Dry humour, a love of riddles and a taste for the unusual make you unforgettable to the few who really know you.", ["Brilliant observer", "Dry, clever humour", "Fearless about the unusual"], ["Keeping people at arm's length", "Cynicism"], "Detective work of all kinds: investigation, writing, security, history, data.", ["owl", "octopus", "fox"]],
		["phoenix", "Phoenix", "🐦‍🔥", [0.85, 0.85, -0.75, 0.85], "Blazing heart, rises again.", "You are all fire and feeling. You throw yourself into causes, people and adventures, burn out spectacularly, and somehow come back brighter every time. Nobody who meets you forgets you.", ["Unstoppable comeback spirit", "Inspires others", "Passionate and brave"], ["Burning out", "All-or-nothing moods"], "Movements, not jobs: activism, the arts, founding, performing, anything you believe in.", ["dolphin", "lion", "dragon"]],
		["dragon", "Dragon", "🐉", [-0.75, -0.75, 0.75, 0.85], "Rare, powerful, a mind of its own.", "You guard your treasure and your plans. Strategic, self-reliant and formidable, you prefer to act alone and decisively. Few people see past the armour; those who do find fierce loyalty.", ["Master strategist", "Unshakeable will", "Formidable focus"], ["Trusting almost no one", "Hoarding work and knowledge"], "Long-range power: strategy, law, investing, founding, anything that rewards patience and nerve.", ["tiger", "raven", "eagle"]]
	];
	var ANIMALS = A.map(function (r) { return { id: r[0], name: r[1], emoji: r[2], p: r[3], tag: r[4], text: r[5], str: r[6], watch: r[7], work: r[8], pals: r[9] }; });
	var BY = {}; ANIMALS.forEach(function (a) { BY[a.id] = a; });

	// Tier names (our own). Cut by share of simulated test-takers, rarest first.
	var TIERS = [
		{ id: "legend", name: "Legendary", note: "Fewer than 1 in 100 people", max: 0.01 },
		{ id: "rare", name: "Rare", note: "About 1 to 3 in 100", max: 0.03 },
		{ id: "uncommon", name: "Uncommon", note: "About 3 to 6 in 100", max: 0.06 },
		{ id: "familiar", name: "Familiar", note: "About 6 to 10 in 100", max: 0.10 },
		{ id: "everyday", name: "Everyday", note: "More than 1 in 10", max: 1.01 }
	];

	function dist2(a, b) { var s = 0; for (var i = 0; i < 4; i++) { var d = a[i] - b[i]; s += d * d; } return s; }
	function rank(v) {
		return ANIMALS.map(function (a) { var d = Math.sqrt(dist2(v, a.p)); return { a: a, d: d, match: Math.max(0, Math.round(100 - d * 30)) }; })
			.sort(function (x, y) { return x.d - y.d; });
	}
	function nearest(v) { return rank(v)[0].a; }

	// answers: array of 24 values 1..5 (0 / null = skipped). Returns trait vector -1..1 per trait (skipped = neutral).
	function scores(ans) {
		var sum = { E: 0, H: 0, O: 0, B: 0 }, n = { E: 0, H: 0, O: 0, B: 0 };
		QUESTIONS.forEach(function (q, i) {
			var v = ans && ans[i]; if (!(v >= 1 && v <= 5)) return;
			sum[q.t] += ((v - 3) / 2) * q.s; n[q.t]++;
		});
		return TK.map(function (k) { return n[k] ? Math.round(sum[k] / n[k] * 1000) / 1000 : 0; });
	}
	function answered(ans) { var c = 0; for (var i = 0; i < QUESTIONS.length; i++) if (ans && ans[i] >= 1 && ans[i] <= 5) c++; return c; }

	// seeded PRNG (mulberry32), so the rarity table is the same in every browser and in the tests
	function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	var SHARE = null;
	function shares() {
		if (SHARE) return SHARE;
		var r = rng(20261207), N = 40000, cnt = {}, ans = new Array(24);
		ANIMALS.forEach(function (a) { cnt[a.id] = 0; });
		for (var k = 0; k < N; k++) {
			// each simulated person has a true lean per trait (normal, sd 0.45) and answers noisily around it
			var lean = TK.map(function () { return gauss(r) * 0.45; });
			for (var i = 0; i < 24; i++) {
				var q = QUESTIONS[i], li = TK.indexOf(q.t), x = 3 + 2 * lean[li] * q.s + gauss(r) * 0.9;
				ans[i] = Math.max(1, Math.min(5, Math.round(x)));
			}
			cnt[nearest(scores(ans)).id]++;
		}
		SHARE = {}; ANIMALS.forEach(function (a) { SHARE[a.id] = cnt[a.id] / N; });
		return SHARE;
	}
	function gauss(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
	function tierOf(id) { var s = shares()[id]; for (var i = 0; i < TIERS.length; i++) if (s < TIERS[i].max) return TIERS[i]; return TIERS[TIERS.length - 1]; }
	function ladder() {   // tiers rarest first, each with its animals (rarest first)
		var sh = shares();
		return TIERS.map(function (t) {
			return { tier: t, animals: ANIMALS.filter(function (a) { return tierOf(a.id) === t; }).sort(function (x, y) { return sh[x.id] - sh[y.id]; }) };
		});
	}
	function oneIn(id) { var s = shares()[id]; return s > 0 ? Math.max(1, Math.round(1 / s)) : 0; }

	function result(ans) {
		var v = scores(ans), r = rank(v), a = r[0].a, t = tierOf(a.id);
		return { v: v, animal: a, tier: t, share: shares()[a.id], oneIn: oneIn(a.id), top: r.slice(0, 3), all: r };
	}

	// Birthday animal (for fun, linked to mes.fm/birthday-personality): sign element + modality + day number give a point, nearest animal wins.
	var EL = { Fire: [0.45, 0.05, -0.15, 0.5], Earth: [-0.3, 0.05, 0.5, 0.0], Air: [0.45, -0.35, -0.2, 0.0], Water: [-0.35, 0.5, -0.05, -0.15] };
	var MOD = { Cardinal: [0.05, 0, 0.05, 0.3], Fixed: [-0.1, 0.05, 0.3, 0.05], Mutable: [0.1, 0.05, -0.35, -0.2] };
	var DAYN = [null, [0.15, 0, 0, 0.25], [-0.1, 0.25, 0, -0.2], [0.25, 0.05, -0.15, 0], [-0.1, 0, 0.3, 0], [0.2, -0.1, -0.25, 0.1], [0, 0.3, 0.1, -0.1], [-0.3, -0.2, 0.05, 0], [0.05, -0.15, 0.2, 0.3], [0.05, 0.3, -0.1, 0]];
	function birthdayAnimal(mo, d) {
		var B = root.BP || (typeof require === "function" ? safeReq("../birthday-personality/lib.js") : null);
		if (!B || !B.valid(mo, d)) return null;
		var p = B.profile(mo, d), dn = p.birthDayNumber || ((d - 1) % 9) + 1, e = EL[p.element], m = MOD[p.modality], n = DAYN[dn > 9 ? ((dn - 1) % 9) + 1 : dn];
		var v = [0, 1, 2, 3].map(function (i) { return Math.max(-1, Math.min(1, e[i] + m[i] + n[i])); });
		return { animal: nearest(v), v: v, sign: p.sign.name, element: p.element, modality: p.modality, dayNumber: dn, title: p.title };
	}
	function safeReq(p) { try { return require(p); } catch (e) { return null; } }

	// share-link code: 24 digits 0-5 (0 = skipped)
	function encode(ans) { var s = ""; for (var i = 0; i < 24; i++) { var v = ans && ans[i]; s += v >= 1 && v <= 5 ? v : 0; } return s; }
	function decode(s) { if (!/^[0-5]{24}$/.test(String(s || ""))) return null; return String(s).split("").map(function (c) { var v = +c; return v || null; }); }

	var api = { TRAITS: TRAITS, QUESTIONS: QUESTIONS, SCALE: SCALE, ANIMALS: ANIMALS, BY: BY, TIERS: TIERS, scores: scores, answered: answered, rank: rank, nearest: nearest,
		shares: shares, tierOf: tierOf, ladder: ladder, oneIn: oneIn, result: result, birthdayAnimal: birthdayAnimal, encode: encode, decode: decode };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	root.MESAnimal = api;
})(typeof window !== "undefined" ? window : globalThis);
