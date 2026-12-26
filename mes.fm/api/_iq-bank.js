/* MES IQ Test: the word questions (all written for this page). Everything else is generated in lib.js.
   an = "A is to B as C is to ?" [level, A, B, C, answer, [4 wrong], why]; odd = [level, [4 that belong], odd one, why]; syn = [level, word, answer, [4 wrong], why] */
(function (root) {
	"use strict";
	var B = {};
	B.an = [
		[1, "puppy", "dog", "kitten", "cat", ["lion", "mouse", "paw", "fur"], "A puppy is a young dog; a kitten is a young cat."],
		[1, "glove", "hand", "sock", "foot", ["shoe", "leg", "wool", "finger"], "A glove covers a hand; a sock covers a foot."],
		[1, "day", "night", "summer", "winter", ["sun", "month", "warm", "spring"], "Day and night are opposites; so are summer and winter."],
		[1, "bird", "nest", "bee", "hive", ["honey", "flower", "wing", "sting"], "A bird lives in a nest; a bee lives in a hive."],
		[1, "eye", "see", "ear", "hear", ["sound", "head", "music", "loud"], "You see with an eye; you hear with an ear."],
		[2, "author", "book", "composer", "symphony", ["piano", "concert", "orchestra", "singer"], "An author writes a book; a composer writes a symphony."],
		[2, "thermometer", "temperature", "scale", "weight", ["kitchen", "balance", "height", "metal"], "A thermometer measures temperature; a scale measures weight."],
		[2, "knife", "cut", "shovel", "dig", ["soil", "garden", "handle", "hole"], "A knife is for cutting; a shovel is for digging."],
		[2, "fish", "school", "wolf", "pack", ["forest", "cub", "den", "howl"], "A group of fish is a school; a group of wolves is a pack."],
		[2, "page", "book", "petal", "flower", ["leaf", "garden", "stem", "vase"], "A page is one part of a book; a petal is one part of a flower."],
		[2, "hungry", "eat", "tired", "sleep", ["bed", "work", "night", "yawn"], "Eating ends hunger; sleeping ends tiredness."],
		[2, "whisper", "shout", "stroll", "sprint", ["walk", "path", "slow", "stand"], "A shout is a strong form of speaking and a whisper a weak one; a sprint is fast and a stroll slow."],
		[3, "drought", "rain", "famine", "food", ["hunger", "farm", "desert", "poverty"], "A drought is a lack of rain; a famine is a lack of food."],
		[3, "sculptor", "chisel", "surgeon", "scalpel", ["hospital", "patient", "nurse", "operation"], "Each uses the tool to cut: a chisel, a scalpel."],
		[3, "island", "water", "oasis", "desert", ["palm", "camel", "lake", "heat"], "An island is surrounded by water; an oasis is surrounded by desert."],
		[3, "prologue", "play", "overture", "opera", ["singer", "ending", "theater", "ticket"], "A prologue opens a play; an overture opens an opera."],
		[3, "archipelago", "island", "constellation", "star", ["sky", "planet", "telescope", "night"], "An archipelago is a group of islands; a constellation is a group of stars."],
		[3, "inch", "length", "ounce", "weight", ["pound", "scale", "distance", "gold"], "An inch is a unit of length; an ounce is a unit of weight."],
		[3, "seed", "plant", "spark", "fire", ["light", "match", "ash", "electricity"], "A seed can grow into a plant; a spark can grow into a fire."],
		[3, "lock", "key", "problem", "solution", ["question", "door", "trouble", "teacher"], "A key opens a lock; a solution opens (solves) a problem."],
		[4, "arid", "moist", "frugal", "wasteful", ["careful", "poor", "thrifty", "generous"], "Arid is the opposite of moist; frugal is the opposite of wasteful."],
		[4, "cartographer", "map", "lexicographer", "dictionary", ["letter", "novel", "library", "law"], "A cartographer makes maps; a lexicographer makes dictionaries."],
		[4, "verbose", "words", "opulent", "wealth", ["poverty", "taste", "color", "opera"], "Verbose means having very many words; opulent means having very much wealth."],
		[4, "fragile", "break", "volatile", "evaporate", ["freeze", "fly", "glow", "sink"], "Something fragile breaks easily; something volatile evaporates easily."],
		[4, "novice", "expert", "sapling", "tree", ["forest", "leaf", "seed", "wood"], "A novice may become an expert; a sapling may become a tree."],
		[4, "quarry", "stone", "orchard", "fruit", ["tree", "farmer", "grass", "fence"], "Stone is taken from a quarry; fruit is taken from an orchard."],
		[5, "ephemeral", "lasting", "taciturn", "talkative", ["silent", "calm", "secret", "angry"], "Ephemeral is the opposite of lasting; taciturn is the opposite of talkative."],
		[5, "apiary", "bees", "aviary", "birds", ["planes", "fish", "eggs", "pilots"], "Bees are kept in an apiary; birds are kept in an aviary."],
		[5, "placate", "anger", "slake", "thirst", ["water", "hunger", "fear", "fire"], "To placate is to calm anger; to slake is to end thirst."],
		[5, "alloy", "metal", "chord", "note", ["song", "string", "piano", "melody"], "An alloy is several metals together; a chord is several notes together."]
	];
	B.odd = [
		[1, ["apple", "banana", "cherry", "grape"], "carrot", "The others are fruit."],
		[1, ["hammer", "saw", "drill", "wrench"], "nail", "The others are tools; a nail is what the tool works on."],
		[1, ["car", "bus", "truck", "tram"], "boat", "The others travel on land."],
		[1, ["red", "green", "yellow", "purple"], "bright", "The others are colors."],
		[2, ["violin", "cello", "harp", "guitar"], "trumpet", "The others have strings; a trumpet is blown."],
		[2, ["whale", "dolphin", "seal", "otter"], "shark", "The others are mammals; a shark is a fish."],
		[2, ["minute", "hour", "week", "second"], "clock", "The others are lengths of time."],
		[2, ["triangle", "square", "hexagon", "pentagon"], "circle", "The others have straight sides."],
		[2, ["eagle", "sparrow", "owl", "crow"], "penguin", "The others can fly."],
		[3, ["oxygen", "iron", "gold", "helium"], "water", "The others are elements; water is a compound."],
		[3, ["poem", "novel", "essay", "letter"], "library", "The others are pieces of writing."],
		[3, ["Paris", "Rome", "Madrid", "Cairo"], "Sydney", "The others are capital cities; Australia's capital is Canberra."],
		[3, ["liter", "gallon", "pint", "cup"], "kilogram", "The others measure volume; a kilogram measures mass."],
		[3, ["Mars", "Venus", "Saturn", "Neptune"], "Moon", "The others are planets that go round the Sun."],
		[4, ["8", "27", "64", "125"], "100", "The others are cubes: 2³, 3³, 4³ and 5³."],
		[4, ["level", "radar", "civic", "rotor"], "motor", "The others read the same backwards."],
		[4, ["meander", "stroll", "saunter", "amble"], "dash", "The others mean to walk slowly."],
		[4, ["17", "23", "41", "59"], "51", "The others are prime numbers; 51 = 3 × 17."],
		[5, ["terse", "laconic", "succinct", "brief"], "garrulous", "The others mean using few words."],
		[5, ["listen", "silent", "enlist", "tinsel"], "tensile", "The others use exactly the letters E I L N S T; tensile has an extra E."],
		[5, ["knight", "gnome", "psalm", "wreath"], "kettle", "The others begin with a silent letter."]
	];
	B.syn = [
		[2, "ancient", "very old", ["very large", "very rare", "very quiet", "very cold"], "Ancient means very old."],
		[2, "vanish", "disappear", ["arrive", "polish", "explode", "win"], "To vanish is to disappear."],
		[2, "reluctant", "unwilling", ["relaxed", "reliable", "related", "eager"], "Reluctant means unwilling."],
		[3, "candid", "honest", ["sweet", "hidden", "colorful", "careless"], "Candid means open and honest."],
		[3, "scarce", "hard to find", ["frightening", "expensive", "badly damaged", "easy to see"], "Scarce means there is little of it."],
		[3, "conceal", "hide", ["cancel", "agree", "freeze", "admit"], "To conceal is to hide."],
		[3, "robust", "strong", ["rude", "round", "red", "rusty"], "Robust means strong and healthy."],
		[4, "mitigate", "make less severe", ["move to another country", "copy exactly", "argue in court", "make stronger"], "To mitigate is to make something less severe."],
		[4, "ambiguous", "having more than one meaning", ["very ambitious", "able to use both hands", "completely false", "easy to understand"], "Ambiguous means that it can be understood in more than one way."],
		[4, "tenacious", "not giving up easily", ["easily scared", "very tense", "ten years old", "quick to forgive"], "Tenacious means holding on firmly."],
		[4, "superfluous", "more than is needed", ["of the best quality", "very liquid", "extremely fast", "hard to believe"], "Superfluous means unnecessary because there is already enough."],
		[5, "obfuscate", "make unclear", ["make official", "remove dust", "refuse politely", "surround"], "To obfuscate is to make something hard to understand."],
		[5, "perfunctory", "done with little care", ["done to perfection", "working by itself", "smelling pleasant", "done in secret"], "Perfunctory means done quickly as a routine, without real interest."],
		[5, "equivocal", "deliberately vague", ["equal in size", "spoken loudly", "having one voice", "perfectly balanced"], "Equivocal means open to more than one reading, often on purpose."]
	];
	root.MESIQBank = B;
	if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof window !== "undefined" ? window : globalThis);
