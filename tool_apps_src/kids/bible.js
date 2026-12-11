/* MES Kids Bible stories (tool_apps_src/kids/bible.js): 14 short Bible stories told in our own simple words, one verse from the
   King James Version (public domain) each, and a gentle picture quiz by age (no losing). Pure data + logic, no DOM.
   Adds its stories to MESKids (window.MESKids in the page, require("./lib.js") in node): every page of a story is an ITEM in its own
   category "b-<story>", MODES.bible = all the stories, MESKids.bibleQ(age, r, lastKey, nChoices) = one quiz question shaped like
   MESKids.mathQ's, MESKids.extraLines() = every fixed sentence for the voice clips. */
(function (root) {
	"use strict";
	var K = typeof module !== "undefined" && module.exports ? require("./lib.js") : root.MESKids;
	if (!K || K.BIBLE) return;

	// [id, title, icon, cover word (what the picture shows, for the quiz), pages [[text, emoji]...], verse, reference]
	// Pictures: /kids/img/bible/<id>-<page number>.jpg (AI-made for MES, not copied from any children's Bible).
	var STORIES = [
		["creation", "God Makes the World", "🌍", "the world", [
			["In the beginning, everything was dark. God said, \"Let there be light!\" And there was light.", "💡"],
			["God made the sky and the sea, the land, the trees and the flowers.", "🌳"],
			["God made the sun for the day, and the moon and stars for the night.", "🌙"],
			["God made the fish, the birds and all the animals. Then God made people. God saw that it was all very good.", "🐘"]
		], "In the beginning God created the heaven and the earth.", "Genesis 1:1"],
		["noah", "Noah's Big Boat", "🚢", "Noah's big boat", [
			["Noah loved God. God told Noah to build a very big boat, called an ark.", "🔨"],
			["The animals came to the boat, two by two. Elephants, lions, giraffes and many more!", "🦒"],
			["Rain fell for forty days and forty nights. Noah, his family and the animals were safe inside.", "🌧️"],
			["The rain stopped and the land dried. God put a rainbow in the sky, a promise to never flood the whole world again.", "🌈"]
		], "I do set my bow in the cloud.", "Genesis 9:13"],
		["abraham", "Abraham and the Stars", "⭐", "Abraham looking at the stars", [
			["Abraham and Sarah were very old, and they had no children.", "👴"],
			["One night God said, \"Look up at the sky, Abraham. Can you count the stars?\"", "✨"],
			["\"Your family will be as many as the stars.\" Abraham trusted God.", "⭐"],
			["Then Abraham and Sarah had a baby boy! They named him Isaac, and they laughed for joy.", "👶"]
		], "Look now toward heaven, and tell the stars, if thou be able to number them.", "Genesis 15:5"],
		["joseph", "Joseph's Colourful Coat", "🧥", "Joseph's colourful coat", [
			["Jacob gave his son Joseph a beautiful coat of many colours.", "🧥"],
			["Joseph's brothers were jealous. They sold him, and he was taken far away to Egypt.", "🐪"],
			["God was with Joseph. He helped the king understand his dreams, and the king made Joseph a ruler.", "👑"],
			["When food ran out, Joseph's brothers came to Egypt. Joseph forgave them and gave them food. The family was together again.", "🤗"]
		], "Ye thought evil against me; but God meant it unto good.", "Genesis 50:20"],
		["moses", "Baby Moses in a Basket", "🧺", "baby Moses in a basket", [
			["A mother in Egypt had a baby boy. She wanted to keep him safe.", "👶"],
			["She made a little basket boat and put her baby in it, in the tall grass by the river.", "🧺"],
			["His big sister Miriam watched from close by.", "👧"],
			["A princess found the baby and loved him. She named him Moses.", "👸"]
		], "And she called his name Moses: and she said, Because I drew him out of the water.", "Exodus 2:10"],
		["red-sea", "Moses and the Red Sea", "🌊", "the sea opening up", [
			["Moses led God's people out of Egypt, where they had been slaves.", "🚶"],
			["They came to the Red Sea, and the king's army was coming after them.", "🐎"],
			["Moses held out his staff, and God opened a dry path right through the sea!", "🌊"],
			["The people walked across safely. They sang and danced to thank God.", "🎶"]
		], "The LORD shall fight for you, and ye shall hold your peace.", "Exodus 14:14"],
		["david", "David and Goliath", "🪨", "David with his sling", [
			["David was a young shepherd boy. He took care of his father's sheep.", "🐑"],
			["Goliath was a giant soldier. Everyone was afraid of him.", "🛡️"],
			["David was not afraid. He said, \"God will help me.\" He picked up five smooth stones.", "🪨"],
			["David swung his sling, and one stone knocked the giant down. God helped David win!", "🎉"]
		], "The LORD is my shepherd; I shall not want.", "Psalm 23:1"],
		["jonah", "Jonah and the Big Fish", "🐋", "Jonah and the big fish", [
			["God asked Jonah to go to the city of Nineveh. But Jonah ran away on a boat.", "⛵"],
			["A big storm came. Jonah fell into the sea.", "⛈️"],
			["A big fish swallowed Jonah! He prayed inside the fish for three days and three nights.", "🐋"],
			["The fish put Jonah on dry land. This time Jonah went to Nineveh, and the people listened to God.", "🏙️"]
		], "And the LORD spake unto the fish, and it vomited out Jonah upon the dry land.", "Jonah 2:10"],
		["daniel", "Daniel and the Lions", "🦁", "Daniel with the lions", [
			["Daniel loved God. He prayed three times every day.", "🙏"],
			["Some jealous men made a law: pray only to the king! But Daniel kept praying to God.", "📜"],
			["Daniel was put into a den of hungry lions.", "🦁"],
			["God sent an angel to shut the lions' mouths. In the morning, Daniel was safe!", "😇"]
		], "My God hath sent his angel, and hath shut the lions' mouths.", "Daniel 6:22"],
		["jesus-born", "Baby Jesus Is Born", "👶", "baby Jesus in the manger", [
			["An angel told Mary she would have a very special baby, God's own Son.", "😇"],
			["Mary and Joseph went to Bethlehem. There was no room at the inn, so they stayed where the animals slept.", "🐄"],
			["Baby Jesus was born. Mary laid him in a manger, on soft hay.", "👶"],
			["Angels sang to the shepherds, and wise men followed a bright star to see the baby.", "🌟"]
		], "For unto you is born this day in the city of David a Saviour, which is Christ the Lord.", "Luke 2:11"],
		["storm", "Jesus Calms the Storm", "⛈️", "Jesus calming the storm", [
			["Jesus and his friends got into a boat to cross the lake. Jesus fell asleep.", "⛵"],
			["A big storm came! The wind blew and the waves splashed into the boat.", "🌊"],
			["His friends were afraid. They woke Jesus up and said, \"Help us!\"", "😨"],
			["Jesus stood up and said, \"Peace, be still.\" The wind stopped, and the lake was calm.", "🌤️"]
		], "Peace, be still. And the wind ceased, and there was a great calm.", "Mark 4:39"],
		["loaves", "Five Loaves and Two Fish", "🐟", "the bread and the fish", [
			["Lots and lots of people came to listen to Jesus. Soon they were hungry.", "👨‍👩‍👧"],
			["A boy had five small loaves of bread and two little fish. He shared them with Jesus.", "🍞"],
			["Jesus thanked God and broke the bread. His friends passed it out.", "🧺"],
			["Everyone ate until they were full, and there were twelve baskets left over!", "😋"]
		], "There is a lad here, which hath five barley loaves, and two small fishes.", "John 6:9"],
		["samaritan", "The Good Samaritan", "🫏", "the kind man with his donkey", [
			["Jesus told a story. A man was walking on a road, and robbers hurt him.", "🛣️"],
			["Two people walked by, but they did not stop to help.", "🚶"],
			["Then a man from Samaria came. He stopped, bandaged the hurt man, and took him to an inn on his donkey.", "🫏"],
			["Jesus said, \"Be kind like him. Love everyone, the way you love yourself.\"", "❤️"]
		], "Go, and do thou likewise.", "Luke 10:37"],
		["lost-sheep", "The Lost Sheep", "🐑", "the shepherd carrying a lamb", [
			["Jesus told a story about a shepherd who had one hundred sheep.", "🐑"],
			["One little sheep wandered away and got lost.", "🌄"],
			["The shepherd left the others safe and looked everywhere until he found it.", "🔍"],
			["He carried the sheep home on his shoulders and was so happy. God loves each one of us like that.", "💛"]
		], "Rejoice with me; for I have found my sheep which was lost.", "Luke 15:6"]
	];

	var CAT_IDS = [], BIBLE = [];
	STORIES.forEach(function (s) {
		var cat = "b-" + s[0], n = s[4].length, st = { id: s[0], cat: cat, title: s[1], icon: s[2], cover: s[3], verse: s[5], ref: s[6], pages: [] };
		K.CATS.push({ id: cat, name: s[1], icon: s[2], story: true });
		CAT_IDS.push(cat);
		s[4].forEach(function (p, i) {
			var last = i === n - 1;
			var it = { cat: cat, id: cat + ":" + (i + 1), key: s[0] + "-" + (i + 1), word: s[1], pic: p[1], story: s[0], page: i + 1, pages: n, text: p[0],
				ph: "/kids/img/bible/" + s[0] + "-" + (i + 1) + ".jpg?v=1" };
			if (last) { it.verse = s[5]; it.ref = s[6]; }
			K.ITEMS.push(it); K.BY_ID[it.id] = it; st.pages.push(it.id);
		});
		BIBLE.push(st);
	});
	var BY_STORY = {}; BIBLE.forEach(function (s) { BY_STORY[s.id] = s; });
	K.MODES.bible = { cats: CAT_IDS.slice(), def: CAT_IDS.slice(), order: true, story: true };

	// how a verse is spoken: KJV's small-caps LORD is read "Lord"; the reference read out ("Genesis 1:1" -> "Genesis chapter 1, verse 1")
	function sayRef(ref) { return /^Psalm/.test(ref) ? String(ref).replace(/(\d+):(\d+)/, "$1, verse $2") : String(ref).replace(/(\d+):(\d+)/, "chapter $1, verse $2"); }
	function verseSay(it) { return "The Bible says: " + String(it.verse).replace(/\bLORD\b/g, "Lord") + " " + sayRef(it.ref) + "."; }
	function isStory(it) { return !!(it && it.story); }
	function storyText(it, withVerse) {   // what a story page says
		var t = it.page === 1 ? it.word + ". " + it.text : it.text;
		return withVerse && it.verse ? t + " " + verseSay(it) : t;
	}

	// ---------- quiz by age ----------
	// Ages 2-3: pick the story's picture ("Find Noah's big boat!"). Ages 4-5: pick the right thing (emoji). Ages 6-7: pick the right name or word.
	var BAGES = [{ id: 1, name: "Ages 2-3", icon: "👶" }, { id: 2, name: "Ages 4-5", icon: "🧒" }, { id: 3, name: "Ages 6-7", icon: "🎒" }];
	// [story, question, [emoji, word] answer, [[emoji, word], ...] other choices, what is said after the right answer]
	var THINGS = [
		["noah", "What did God put in the sky after the rain?", ["🌈", "a rainbow"], [["🌙", "the moon"], ["⚡", "lightning"], ["☁️", "a cloud"]], "God put a rainbow in the sky."],
		["noah", "How did the animals come to Noah's boat?", ["👫", "two by two"], [["🏃", "running alone"], ["🚗", "in cars"], ["✈️", "on planes"]], "The animals came two by two."],
		["david", "What did David use to knock Goliath down?", ["🪨", "a stone"], [["⚽", "a ball"], ["🍎", "an apple"], ["🪵", "a stick"]], "David used a stone and his sling."],
		["david", "What animals did David take care of?", ["🐑", "sheep"], [["🐔", "chickens"], ["🐷", "pigs"], ["🐟", "fish"]], "David took care of sheep."],
		["jonah", "What swallowed Jonah?", ["🐋", "a big fish"], [["🦁", "a lion"], ["🐊", "a crocodile"], ["🦅", "an eagle"]], "A big fish swallowed Jonah."],
		["daniel", "What animals were in the den with Daniel?", ["🦁", "lions"], [["🐻", "bears"], ["🐍", "snakes"], ["🐺", "wolves"]], "Daniel was with the lions, and God kept him safe."],
		["moses", "What did baby Moses float in?", ["🧺", "a basket"], [["🛁", "a bathtub"], ["🚢", "a big ship"], ["🪣", "a bucket"]], "Baby Moses floated in a basket."],
		["joseph", "What did Joseph's father give him?", ["🧥", "a colourful coat"], [["👟", "shoes"], ["🎩", "a hat"], ["🧸", "a teddy bear"]], "Joseph got a coat of many colours."],
		["abraham", "What did God ask Abraham to count?", ["⭐", "the stars"], [["🐑", "the sheep"], ["🌳", "the trees"], ["🪙", "coins"]], "God asked Abraham to count the stars."],
		["jesus-born", "Where did Mary lay baby Jesus?", ["🌾", "in a manger, on hay"], [["🛏️", "in a big bed"], ["🚗", "in a car"], ["🏰", "in a castle"]], "Mary laid baby Jesus in a manger."],
		["jesus-born", "What did the wise men follow?", ["🌟", "a bright star"], [["🌈", "a rainbow"], ["🗺️", "a map"], ["🐕", "a dog"]], "The wise men followed a bright star."],
		["loaves", "What food did the boy share with Jesus?", ["🍞", "bread and fish"], [["🍕", "pizza"], ["🍌", "bananas"], ["🍰", "cake"]], "The boy shared five loaves of bread and two fish."],
		["storm", "Where was Jesus sleeping when the storm came?", ["⛵", "in a boat"], [["⛺", "in a tent"], ["🏠", "in a house"], ["🌳", "under a tree"]], "Jesus was sleeping in a boat."],
		["lost-sheep", "What did the shepherd lose?", ["🐑", "one sheep"], [["🔑", "a key"], ["🐕", "a dog"], ["👞", "a shoe"]], "The shepherd lost one sheep, and he found it."],
		["samaritan", "What animal did the kind man from Samaria have?", ["🫏", "a donkey"], [["🐘", "an elephant"], ["🐪", "a camel"], ["🐎", "a horse"]], "The kind man put the hurt man on his donkey."],
		["creation", "What did God make for the night?", ["🌙", "the moon and stars"], [["☀️", "the sun"], ["🌧️", "rain"], ["🔦", "a flashlight"]], "God made the moon and stars for the night."]
	];
	// [story, question, answer, [other choices], what is said after the right answer]
	var NAMES = [
		["noah", "Who built a very big boat called an ark?", "Noah", ["Jonah", "David", "Daniel"], "Noah built the ark."],
		["jonah", "Who was swallowed by a big fish?", "Jonah", ["Noah", "Moses", "Joseph"], "Jonah was inside the big fish."],
		["daniel", "Who was kept safe in a den of lions?", "Daniel", ["David", "Abraham", "Jonah"], "God kept Daniel safe from the lions."],
		["david", "Who beat the giant Goliath?", "David", ["Moses", "Joseph", "Noah"], "David beat Goliath with God's help."],
		["moses", "Who was found in a basket by a princess?", "Moses", ["Joseph", "Isaac", "David"], "The princess found baby Moses."],
		["joseph", "Who had a coat of many colours?", "Joseph", ["Daniel", "Jonah", "Abraham"], "Joseph had a coat of many colours."],
		["abraham", "Who looked up and tried to count the stars?", "Abraham", ["Noah", "Moses", "David"], "Abraham looked at the stars."],
		["moses", "Who was Moses' big sister?", "Miriam", ["Mary", "Sarah", "Ruth"], "Miriam watched over her baby brother."],
		["jesus-born", "In which town was Jesus born?", "Bethlehem", ["Nineveh", "Jericho", "Rome"], "Jesus was born in Bethlehem."],
		["jesus-born", "Who was the mother of Jesus?", "Mary", ["Miriam", "Sarah", "Ruth"], "Mary was the mother of Jesus."],
		["abraham", "What was the name of Abraham and Sarah's baby?", "Isaac", ["Moses", "Joseph", "David"], "Their baby was Isaac."],
		["jonah", "How many days was Jonah inside the fish?", "Three", ["Seven", "One", "Forty"], "Jonah was inside the fish for three days."],
		["noah", "How many days and nights did it rain?", "Forty", ["Three", "Seven", "Ten"], "It rained for forty days and forty nights."],
		["loaves", "How many baskets were left over after everyone ate?", "Twelve", ["Two", "Five", "One"], "There were twelve baskets left over."],
		["david", "How many smooth stones did David pick up?", "Five", ["One", "Three", "Ten"], "David picked up five smooth stones."],
		["storm", "What did Jesus say to the storm?", "Peace, be still", ["Go away", "Be loud", "Hurry up"], "Jesus said, peace, be still, and the storm stopped."],
		["daniel", "How many times a day did Daniel pray?", "Three", ["One", "Ten", "Seven"], "Daniel prayed three times every day."],
		["red-sea", "What did God open up so the people could walk through?", "The sea", ["A mountain", "A cave", "A door"], "God opened a dry path through the sea."],
		["creation", "What was the first thing God made?", "Light", ["Fish", "People", "Trees"], "First God said, let there be light."],
		["samaritan", "Who stopped to help the hurt man?", "A man from Samaria", ["A robber", "Nobody", "A king"], "The man from Samaria stopped to help."]
	];
	function findStory(s) { return "Find " + s.cover + "!"; }
	function rightStory(s) { return "That's " + s.cover + ", from " + s.title + "."; }
	function noStory(s, ans) { return "That's " + s.cover + ". Look for " + ans.cover + ". Try again!"; }
	function noThing(c, ans) { return "That's " + c[1] + ". Try again!"; }
	function noName(w, q) { return "Not " + w + ". Try again!"; }

	function shuffle(a, r) { return K.shuffle(a, r); }
	function bibleQ(age, r, last, nc) {
		r = r || Math.random; nc = Math.max(2, Math.min(4, nc || 3));
		var q, tries = 0;
		do { q = makeBQ(age, r, nc); } while (q.key === last && ++tries < 8);
		return q;
	}
	function makeBQ(age, r, nc) {
		var q = { kind: age === 1 ? "story" : age === 2 ? "thing" : "name", parts: [] };
		if (age === 1) {
			var ans = BIBLE[Math.floor(r() * BIBLE.length)], others = shuffle(BIBLE.filter(function (s) { return s !== ans; }), r).slice(0, nc - 1);
			var all = shuffle([ans].concat(others), r);
			q.key = "s:" + ans.id; q.text = findStory(ans); q.say = q.text; q.right = rightStory(ans);
			q.choices = all.map(function (s) { return { show: { t: "pic", ph: "/kids/img/bible/" + s.id + "-" + coverPage(s) + ".jpg?v=1", e: s.icon }, v: s.id, say: s.cover, no: s === ans ? "" : noStory(s, ans) }; });
			q.choices.forEach(function (c, k) { if (c.v === ans.id) q.ans = k; });
			return q;
		}
		if (age === 2) {
			var t = THINGS[Math.floor(r() * THINGS.length)], opts = shuffle(t[3], r).slice(0, nc - 1), allT = shuffle([t[2]].concat(opts), r);
			q.key = "t:" + t[1]; q.text = t[1]; q.say = t[1]; q.right = t[4]; q.story = t[0];
			q.choices = allT.map(function (c) { return { show: { t: "emoji", e: c[0], w: c[1] }, v: c[1], say: c[1], no: c === t[2] ? "" : noThing(c, t[2]) }; });
			q.choices.forEach(function (c, k) { if (c.v === t[2][1]) q.ans = k; });
			return q;
		}
		var n = NAMES[Math.floor(r() * NAMES.length)], optsN = shuffle(n[3], r).slice(0, nc - 1), allN = shuffle([n[2]].concat(optsN), r);
		q.key = "n:" + n[1]; q.text = n[1]; q.say = n[1]; q.right = n[4]; q.story = n[0];
		q.choices = allN.map(function (w) { return { show: { t: "word", w: w }, v: w, say: w, no: w === n[2] ? "" : noName(w, n) }; });
		q.choices.forEach(function (c, k) { if (c.v === n[2]) q.ans = k; });
		return q;
	}
	// which page's picture stands for the whole story in the quiz
	var COVER = { creation: 4, noah: 2, abraham: 2, joseph: 1, moses: 2, "red-sea": 3, david: 4, jonah: 4, daniel: 4, "jesus-born": 3, storm: 4, loaves: 2, samaritan: 3, "lost-sheep": 4 };
	function coverPage(s) { return COVER[s.id] || 1; }

	// every fixed sentence the Bible page can say (voice clips)
	function extraLines() {
		var out = [];
		K.ITEMS.forEach(function (it) { if (it.story) { out.push(storyText(it, false)); if (it.verse) out.push(verseSay(it)); } });
		BIBLE.forEach(function (s) { out.push(findStory(s), rightStory(s)); BIBLE.forEach(function (o) { if (o !== s) out.push(noStory(o, s)); }); });
		THINGS.forEach(function (t) { out.push(t[1], t[4]); t[3].forEach(function (c) { out.push(noThing(c, t[2])); }); });
		NAMES.forEach(function (n) { out.push(n[1], n[4]); n[3].forEach(function (w) { out.push(noName(w, n)); }); });
		out.push("Let's read a Bible story!");
		return out;
	}

	K.BIBLE = BIBLE; K.BIBLE_BY = BY_STORY; K.BAGES = BAGES; K.BTHINGS = THINGS; K.BNAMES = NAMES;
	K.bibleQ = bibleQ; K.isStory = isStory; K.storyText = storyText; K.verseSay = verseSay; K.sayRef = sayRef; K.coverPage = coverPage;
	K.extraLines = extraLines;
	if (typeof module !== "undefined" && module.exports) module.exports = K;
})(this);
