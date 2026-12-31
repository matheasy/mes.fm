/* MES Kids (tool_apps_src/kids): pure data + logic, no DOM. Runs in node for the tests (tool_apps_src/kids-tests.js).
   window.MESKids = { CATS, ITEMS, SOUNDS, MODES, deck, shuffle, rng, quizChoices, caseWord, speakText, soundFor, filterVoices, ... } */
(function (root) {
	"use strict";

	// ---------- Categories ----------
	var CATS = [
		{ id: "animals", name: "Animals", icon: "🐶" },
		{ id: "colours", name: "Colours", icon: "🎨" },
		{ id: "shapes", name: "Shapes", icon: "🔺" },
		{ id: "letters", name: "Letters", icon: "🔤" },
		{ id: "anabc", name: "Animal ABC", icon: "🐾" },
		{ id: "numbers", name: "Numbers", icon: "🔢" },
		{ id: "food", name: "Food", icon: "🍎" },
		{ id: "things", name: "Things", icon: "🧸" },
		{ id: "vehicles", name: "Vehicles", icon: "🚗" },
		{ id: "body", name: "Body", icon: "👋" }
	];

	// ---------- Animal sound recordings (all public domain or CC0, from Wikimedia Commons and freesound.org; trimmed + loudness-matched MP3s in /kids/sounds/) ----------
	// [file id, Commons file name, Commons page, author, licence]
	var SOUNDS = {
		dog: ["George vuf 1996.ogg", "https://commons.wikimedia.org/wiki/File:George_vuf_1996.ogg", "Broadbeer", "Public domain", "one bark, played twice"],
		cat: ["Meow of a Siamese cat - freemaster2.wav", "https://commons.wikimedia.org/wiki/File:Meow_of_a_Siamese_cat_-_freemaster2.wav", "freemaster2", "CC0"],
		rooster: ["Medium rooster crowing.ogg", "https://commons.wikimedia.org/wiki/File:Medium_rooster_crowing.ogg", "alys", "Public domain"],
		chicken: ["Hen announcing shes lain an egg.ogg", "https://commons.wikimedia.org/wiki/File:Hen_announcing_shes_lain_an_egg.ogg", "alys", "Public domain"],
		sheep: ["Sheep bleating.ogg", "https://commons.wikimedia.org/wiki/File:Sheep_bleating.ogg", "earthcalling", "Public domain"],
		goat: ["Herd of goats bleating.ogg", "https://commons.wikimedia.org/wiki/File:Herd_of_goats_bleating.ogg", "stephan", "Public domain"],
		horse: ["Wiehern.ogg", "https://commons.wikimedia.org/wiki/File:Wiehern.ogg", "Hü.", "Public domain"],
		duck: ["Ducks snatching.ogg", "https://commons.wikimedia.org/wiki/File:Ducks_snatching.ogg", "Bert76", "CC0"],
		pig: ["618483 foleyhaven piglet-squeal-01.flac", "https://commons.wikimedia.org/wiki/File:618483_foleyhaven_piglet-squeal-01.flac", "Foleyhaven (freesound.org)", "CC0", "a piglet squealing"],
		elephant: ["Elephant voice - trumpeting.ogg", "https://commons.wikimedia.org/wiki/File:Elephant_voice_-_trumpeting.ogg", "தகவலுழவன் (Thagaval uzhavan)", "CC0"],
		lion: ["Lion raring-sound1TamilNadu178.ogg", "https://commons.wikimedia.org/wiki/File:Lion_raring-sound1TamilNadu178.ogg", "த*உழவன் (Tha.Uzhavan)", "Public domain"],
		bear: ["Yellowstone sound library - Grizzly Bears Roar - 001.mp3", "https://commons.wikimedia.org/wiki/File:Yellowstone_sound_library_-_Grizzly_Bears_Roar_-_001.mp3", "NPS & MSU Acoustic Atlas / Jennifer Jerrett", "Public domain"],
		wolf: ["Wolf howls.ogg", "https://commons.wikimedia.org/wiki/File:Wolf_howls.ogg", "not named (see the file page)", "Public domain"],
		owl: ["Barred Owl, Yellowstone National Park.oga", "https://commons.wikimedia.org/wiki/File:Barred_Owl,_Yellowstone_National_Park.oga", "National Park Service", "Public domain"],
		frog: ["Edible frogs, sounds. May. The Village of Krzemienica, Łódź Voivodeship, Poland.ogg", "https://commons.wikimedia.org/wiki/File:Edible_frogs,_sounds._May._The_Village_of_Krzemienica,_%C5%81%C3%B3d%C5%BA_Voivodeship,_Poland.ogg", "WrS.tm.pl", "Public domain"],
		bee: ["Bombus buzz.ogg", "https://commons.wikimedia.org/wiki/File:Bombus_buzz.ogg", "Mysid", "Public domain", "a bumblebee"],
		whale: ["Humpbackwhale2.ogg", "https://commons.wikimedia.org/wiki/File:Humpbackwhale2.ogg", "Spyrogumas", "CC0", "humpback whale song"],
		dove: ["Dove cooing.ogg", "https://commons.wikimedia.org/wiki/File:Dove_cooing.ogg", "mary905", "Public domain"],
		goose: ["Geese Honking (loud).ogg", "https://commons.wikimedia.org/wiki/File:Geese_Honking_(loud).ogg", "U.S. Fish and Wildlife Service", "Public domain"],
		turkey: ["Gobbler.ogg", "https://commons.wikimedia.org/wiki/File:Gobbler.ogg", "bod", "Public domain"],
		crow: ["Common Raven.ogg", "https://commons.wikimedia.org/wiki/File:Common_Raven.ogg", "G. McGrane", "Public domain", "a common raven"],
		peacock: ["Pavo cristatus (call).ogg", "https://commons.wikimedia.org/wiki/File:Pavo_cristatus_(call).ogg", "Ke4roh", "Public domain"],
		bison: ["Bison.ogg", "https://commons.wikimedia.org/wiki/File:Bison.ogg", "National Park Service", "Public domain"],
		deer: ["American Elk Bugling.ogg", "https://commons.wikimedia.org/wiki/File:American_Elk_Bugling.ogg", "Jim Pisarowicz", "Public domain", "an elk (a big deer) bugling"],
		eagle: ["Bald Eagle Yellowstone National Park.ogg", "https://commons.wikimedia.org/wiki/File:Bald_Eagle_Yellowstone_National_Park.ogg", "National Park Service", "Public domain"],
		snake: ["Rattlesnake.ogg", "https://commons.wikimedia.org/wiki/File:Rattlesnake.ogg", "not named (see the file page)", "Public domain", "a rattlesnake's rattle"],
		cricket: ["Grasshoppers.ogg", "https://commons.wikimedia.org/wiki/File:Grasshoppers.ogg", "Mysid", "Public domain", "grasshoppers chirping, like a cricket"],
		crocodile: ["Alligatorbellow1.ogg", "https://commons.wikimedia.org/wiki/File:Alligatorbellow1.ogg", "not named (see the file page)", "Public domain", "an alligator (a cousin of the crocodile) bellowing"],
		bird: ["American Robin Yellowstone National Park.ogg", "https://commons.wikimedia.org/wiki/File:American_Robin_Yellowstone_National_Park.ogg", "National Park Service", "Public domain", "an American robin singing"],
		monkey: ["Hylobates syndactylus calling 3588.ogg", "https://commons.wikimedia.org/wiki/File:Hylobates_syndactylus_calling_3588.ogg", "Dori", "Public domain", "siamangs calling (an ape, a cousin of monkeys)"],
		cow: ["Cow moos", "https://freesound.org/people/JosephSardin/sounds/177253/", "JosephSardin (freesound.org)", "CC0"],
		tiger: ["439280 schots angry-tiger.wav", "https://commons.wikimedia.org/wiki/File:439280_schots_angry-tiger.wav", "schots", "CC0", "a tiger growling"],
		mouse: ["Mice Squeaks", "https://freesound.org/people/berboberbo/sounds/727114/", "berboberbo (freesound.org)", "CC0"],
		donkey: ["157763 felix-blume a-donkey-is-braying-in-his-enclosure-in-south-of-france.wav", "https://commons.wikimedia.org/wiki/File:157763_felix-blume_a-donkey-is-braying-in-his-enclosure-in-south-of-france.wav", "felix-blume", "CC0"],
		zebra: ["Zebras - Grant's Zebra Braying", "https://freesound.org/people/TheKingOfGeeks360/sounds/850661/", "TheKingOfGeeks360 (freesound.org)", "CC0", "a Grant's zebra"],
		fox: ["Fennec Singing.ogg", "https://commons.wikimedia.org/wiki/File:Fennec_Singing.ogg", "Eosin-Y", "Public domain", "a fennec, a small desert fox"],
		coyote: ["Coyote_03", "https://freesound.org/people/darcydunes/sounds/833773/", "darcydunes (freesound.org)", "CC0"],
		guineapig: ["Guineapig", "https://freesound.org/people/RICHERlandTV/sounds/435748/", "RICHERlandTV (freesound.org)", "CC0"],
		budgie: ["Budgerigar chirping.ogg", "https://commons.wikimedia.org/wiki/File:Budgerigar_chirping.ogg", "mary905", "Public domain"],
		nightingale: ["Luscinia luscinia.ogg", "https://commons.wikimedia.org/wiki/File:Luscinia_luscinia.ogg", "Oona Räisänen (Mysid)", "Public domain", "a thrush nightingale"],
		quail: ["Fowl - Northern Bobwhite; Two Calls, Insects in Background", "https://freesound.org/people/TheKingOfGeeks360/sounds/826096/", "TheKingOfGeeks360 (freesound.org)", "CC0", "a northern bobwhite, a kind of quail"],
		seagull: ["R01-71-Close up Seagull.wav", "https://freesound.org/people/craigsmith/sounds/479595/", "craigsmith (freesound.org)", "CC0"],
		kookaburra: ["Kingfishers - Laughing Kookaburra; Two Calling, Take 2", "https://freesound.org/people/TheKingOfGeeks360/sounds/861135/", "TheKingOfGeeks360 (freesound.org)", "CC0"],
		loon: ["Loon call.ogg", "https://commons.wikimedia.org/wiki/File:Loon_call.ogg", "stephan", "Public domain"],
		crane: ["Yellowstone sound library - Sandhill Crane - 002.mp3", "https://commons.wikimedia.org/wiki/File:Yellowstone_sound_library_-_Sandhill_Crane_-_002.mp3", "NPS / Shan Burson", "Public domain", "sandhill cranes"]
	};

	// Animal photos that are not ours (added 2026-12-30): public domain / CC0, cropped square. The other card photos were made for MES with AI tools.
	var PHOTO_CREDITS = {
		alligator: ["American Alligator Mouth Open", "https://www.flickr.com/photos/56295925@N07/32821201787", "evergladesnps", "Public domain"],
		budgie: ["Curious Budgerigar", "https://www.flickr.com/photos/197474085@N03/52653656559", "hancongyang495949598", "CC0"],
		coyote: ["Coyote", "https://www.flickr.com/photos/80223459@N05/15725727915", "YellowstoneNPS", "Public domain"],
		crane: ["Pair of Sandhill Cranes", "https://www.flickr.com/photos/94707653@N06/36969999853", "Great Sand Dunes National Park and Preserve", "Public domain"],
		donkey: ["George The Donkey", "https://www.flickr.com/photos/89918055@N05/51578147148", "JOHN K THORNE", "CC0"],
		guineapig: ["HEy, IT's yOu! (Explored)", "https://www.flickr.com/photos/129822560@N05/16837941274", "andymiccone", "CC0"],
		iguana: ["Iguana iguana", "https://www.inaturalist.org/observations/144392416", "an observer (iNaturalist)", "CC0"],
		jay: ["Cyanocitta cristata", "https://www.inaturalist.org/observations/156136915", "an observer (iNaturalist)", "CC0"],
		kookaburra: ["Kookaburra", "https://www.flickr.com/photos/117189642@N04/13364891915", "wyncliffe", "CC0"],
		loon: ["093 - COMMON LOON (03-19-2022) crescent city, del norte co, ca -01", "https://www.flickr.com/photos/8101022@N05/51952957645", "sloalan", "CC0"],
		nightingale: ["Luscinia megarhynchos", "https://www.inaturalist.org/observations/221346781", "an observer (iNaturalist)", "CC0"],
		quail: ["Colinus virginianus", "https://www.inaturalist.org/observations/165794755", "an observer (iNaturalist)", "CC0"],
		seagull: ["Silly Seagull Dance, You Put Your Right Leg Up", "https://www.flickr.com/photos/8398907@N02/3632531691", "moonjazz", "Public domain"],
		urchin: ["Mesocentrotus franciscanus", "https://www.inaturalist.org/observations/107810350", "an observer (iNaturalist)", "CC0"],
		vulture: ["Cathartes aura", "https://www.inaturalist.org/observations/247699630", "an observer (iNaturalist)", "CC0"],
		yak: ["Bos grunniens", "https://www.inaturalist.org/observations/288998049", "an observer (iNaturalist)", "CC0"]
	};

	// ---------- Items ----------
	// pic: an emoji, or "svg:<shape>" / "col:<#hex>" drawn by the page. say = what is spoken (defaults to word). sw = sound word.
	var ITEMS = [];
	function add(cat, list) { list.forEach(function (a) { var o = { cat: cat, id: cat + ":" + a[0], key: a[0], word: a[1], pic: a[2] }; if (a[3]) for (var k in a[3]) o[k] = a[3][k]; ITEMS.push(o); }); }

	add("animals", [
		["dog", "Dog", "🐶", { sw: "Woof woof", snd: "dog" }], ["cat", "Cat", "🐱", { sw: "Meow", snd: "cat" }], ["cow", "Cow", "🐮", { sw: "Moo", snd: "cow" }],
		["pig", "Pig", "🐷", { sw: "Oink oink", snd: "pig" }], ["sheep", "Sheep", "🐑", { sw: "Baa", snd: "sheep" }], ["goat", "Goat", "🐐", { sw: "Maa", snd: "goat" }],
		["horse", "Horse", "🐴", { sw: "Neigh", snd: "horse" }], ["chicken", "Chicken", "🐔", { sw: "Cluck cluck", snd: "chicken" }],
		["rooster", "Rooster", "🐓", { sw: "Cock-a-doodle-doo", snd: "rooster" }], ["duck", "Duck", "🦆", { sw: "Quack quack", snd: "duck" }],
		["goose", "Goose", "🪿", { sw: "Honk honk", snd: "goose" }], ["turkey", "Turkey", "🦃", { sw: "Gobble gobble", snd: "turkey" }],
		["owl", "Owl", "🦉", { sw: "Hoo hoo", snd: "owl" }], ["crow", "Raven", "🐦‍⬛", { sw: "Caw caw", snd: "crow" }], ["dove", "Dove", "🕊️", { sw: "Coo coo", snd: "dove" }],
		["bird", "Bird", "🐦", { sw: "Tweet tweet", snd: "bird" }], ["peacock", "Peacock", "🦚", { sw: "Ee-awe", snd: "peacock" }], ["eagle", "Eagle", "🦅", { sw: "Kee kee", snd: "eagle" }],
		["frog", "Frog", "🐸", { sw: "Ribbit", snd: "frog" }], ["bee", "Bee", "🐝", { sw: "Buzz", snd: "bee" }], ["cricket", "Cricket", "🦗", { sw: "Chirp chirp", snd: "cricket" }],
		["elephant", "Elephant", "🐘", { sw: "Toot toot", snd: "elephant" }], ["lion", "Lion", "🦁", { sw: "Roar", snd: "lion" }], ["tiger", "Tiger", "🐯", { sw: "Grrrowl", snd: "tiger" }],
		["bear", "Bear", "🐻", { sw: "Grrr", snd: "bear" }], ["wolf", "Wolf", "🐺", { sw: "Awoooo", snd: "wolf" }], ["monkey", "Monkey", "🐒", { sw: "Hoo hoo hoo", snd: "monkey" }],
		["whale", "Whale", "🐋", { sw: "Oooooo", snd: "whale" }], ["bison", "Bison", "🦬", { sw: "Hmmph", snd: "bison" }], ["deer", "Deer", "🦌", { sw: "Eee-ooo", snd: "deer" }],
		["snake", "Snake", "🐍", { sw: "Hiss", snd: "snake" }], ["crocodile", "Crocodile", "🐊", { sw: "Rumble", snd: "crocodile" }], ["mouse", "Mouse", "🐭", { sw: "Squeak squeak", snd: "mouse" }],
		["rabbit", "Rabbit", "🐰"], ["fish", "Fish", "🐟"], ["turtle", "Turtle", "🐢"], ["giraffe", "Giraffe", "🦒"], ["zebra", "Zebra", "🦓", { sw: "Kwa-ha-ha", snd: "zebra" }],
		["penguin", "Penguin", "🐧"], ["butterfly", "Butterfly", "🦋"], ["octopus", "Octopus", "🐙"], ["fox", "Fox", "🦊", { sw: "Yap yap yap", snd: "fox" }],
		["donkey", "Donkey", "🫏", { sw: "Hee-haw", snd: "donkey" }], ["coyote", "Coyote", "🐕", { sw: "Yip yip yip", snd: "coyote" }], ["guineapig", "Guinea pig", "🐹", { sw: "Wheek wheek", snd: "guineapig" }],
		["budgie", "Budgie", "🦜", { sw: "Cheep cheep", snd: "budgie" }], ["nightingale", "Nightingale", "🎶", { sw: "Tra-la-la", snd: "nightingale" }], ["quail", "Quail", "🪶", { sw: "Bob white", snd: "quail" }],
		["seagull", "Seagull", "🌊", { sw: "Kyow kyow", snd: "seagull" }], ["kookaburra", "Kookaburra", "😄", { sw: "Koo koo kaa kaa", snd: "kookaburra" }], ["loon", "Loon", "🌙", { sw: "Hoo-loo-loo", snd: "loon" }],
		["crane", "Crane", "🌾", { sw: "Garoo garoo", snd: "crane" }], ["alligator", "Alligator", "🐊"], ["iguana", "Iguana", "🦎"], ["jay", "Blue jay", "💙"], ["urchin", "Sea urchin", "🟣"], ["vulture", "Vulture", "🪽"], ["yak", "Yak", "🐂"]
	]);
	// No emoji of their own: they keep the photo in cartoon mode too (a moon for a loon would only confuse)
	"coyote guineapig nightingale quail seagull kookaburra loon crane jay urchin vulture yak".split(" ").forEach(function (k) { ITEMS.forEach(function (i) { if (i.id === "animals:" + k) i.photoOnly = true; }); });
	// Groups of the animal page (each animal with a sound is in exactly one; tested)
	var GROUPS = {
		farm: "dog cat cow pig sheep goat horse donkey chicken rooster duck goose turkey",
		wild: "elephant lion tiger zebra bear wolf coyote fox monkey bison deer crocodile whale",
		birds: "owl crow dove bird peacock eagle budgie nightingale quail seagull kookaburra loon crane",
		small: "mouse guineapig frog snake bee cricket"
	}, GRP = {};
	Object.keys(GROUPS).forEach(function (g) { GROUPS[g].split(" ").forEach(function (k) { GRP["animals:" + k] = g; }); });
	add("colours", [
		["red", "Red", "col:#e53935"], ["orange", "Orange", "col:#fb8c00"], ["yellow", "Yellow", "col:#fdd835"], ["green", "Green", "col:#43a047"],
		["blue", "Blue", "col:#1e88e5"], ["purple", "Purple", "col:#8e24aa"], ["pink", "Pink", "col:#f06292"], ["brown", "Brown", "col:#795548"],
		["black", "Black", "col:#111111"], ["white", "White", "col:#ffffff"], ["grey", "Grey", "col:#9e9e9e"]
	]);
	add("shapes", [
		["circle", "Circle", "svg:circle"], ["square", "Square", "svg:square"], ["triangle", "Triangle", "svg:triangle"], ["rectangle", "Rectangle", "svg:rectangle"],
		["oval", "Oval", "svg:oval"], ["star", "Star", "svg:star"], ["heart", "Heart", "svg:heart"], ["diamond", "Diamond", "svg:diamond"],
		["pentagon", "Pentagon", "svg:pentagon"], ["hexagon", "Hexagon", "svg:hexagon"], ["crescent", "Crescent", "svg:crescent"], ["arrow", "Arrow", "svg:arrow"]
	]);
	var ABC = [["a", "apple", "🍎"], ["b", "ball", "⚽"], ["c", "cat", "🐱"], ["d", "dog", "🐶"], ["e", "egg", "🥚"], ["f", "fish", "🐟"], ["g", "grapes", "🍇"],
		["h", "hat", "🎩"], ["i", "ice cream", "🍦"], ["j", "juice", "🧃"], ["k", "kite", "🪁"], ["l", "lion", "🦁"], ["m", "moon", "🌙"], ["n", "nose", "👃"],
		["o", "orange", "🍊"], ["p", "pig", "🐷"], ["q", "queen", "👑"], ["r", "rainbow", "🌈"], ["s", "sun", "☀️"], ["t", "tree", "🌳"], ["u", "umbrella", "☂️"],
		["v", "violin", "🎻"], ["w", "watermelon", "🍉"], ["x", "xylophone", "svg:xylophone"], ["y", "yo-yo", "🪀"], ["z", "zebra", "🦓"]];
	add("letters", ABC.map(function (r) { return [r[0], r[0].toUpperCase(), r[2], { letter: r[0], ex: r[1] }]; }));
	// Animal ABC: every letter with an animal, and its real sound where there is a recording. X is at the end of its word.
	var ANABC = [["a", "alligator", "crocodile"], ["b", "bear"], ["c", "cow"], ["d", "dog"], ["e", "elephant"], ["f", "frog"], ["g", "goat"], ["h", "horse"], ["i", "iguana"], ["j", "jay"], ["k", "kookaburra"], ["l", "lion"], ["m", "monkey"],
		["n", "nightingale"], ["o", "owl"], ["p", "pig"], ["q", "quail"], ["r", "rooster"], ["s", "sheep"], ["t", "tiger"], ["u", "urchin"], ["v", "vulture"], ["w", "wolf"], ["x", "fox"], ["y", "yak"], ["z", "zebra"]];
	add("anabc", ANABC.map(function (r) { var a = ITEMS.filter(function (i) { return i.id === "animals:" + r[1]; })[0], o = { letter: r[0], ex: r[1], an: a.id }; if (r[2] || a.snd) o.snd = r[2] || a.snd; if (r[0] === "x") o.end = true; if (a.photoOnly) o.photoOnly = true; return [r[0], r[0].toUpperCase(), a.pic, o]; }));
	var NUMW = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
	var COUNT_PICS = ["⭐", "🍎", "🐞", "🎈", "🐟", "🌸", "🍓", "🚗", "🐥", "🍪"];
	var nums = []; for (var n = 1; n <= 20; n++) nums.push([String(n), String(n), "num:" + n, { n: n, nw: NUMW[n], cp: COUNT_PICS[(n - 1) % COUNT_PICS.length] }]);
	add("numbers", nums);
	add("food", [
		["apple", "Apple", "🍎"], ["banana", "Banana", "🍌"], ["strawberry", "Strawberry", "🍓"], ["grapes", "Grapes", "🍇"], ["orange", "Orange", "🍊"],
		["watermelon", "Watermelon", "🍉"], ["carrot", "Carrot", "🥕"], ["corn", "Corn", "🌽"], ["broccoli", "Broccoli", "🥦"], ["bread", "Bread", "🍞"],
		["cheese", "Cheese", "🧀"], ["egg", "Egg", "🥚"], ["milk", "Milk", "🥛"], ["cookie", "Cookie", "🍪"], ["cake", "Cake", "🍰"], ["pizza", "Pizza", "🍕"],
		["pear", "Pear", "🍐"], ["cherries", "Cherries", "🍒"]
	]);
	add("things", [
		["ball", "Ball", "⚽"], ["teddy", "Teddy bear", "🧸"], ["book", "Book", "📖"], ["cup", "Cup", "🥤"], ["shoe", "Shoe", "👟"], ["hat", "Cap", "🧢"],
		["sock", "Sock", "🧦"], ["spoon", "Spoon", "🥄"], ["bed", "Bed", "🛏️"], ["chair", "Chair", "🪑"], ["key", "Key", "🔑"], ["clock", "Clock", "⏰"],
		["balloon", "Balloon", "🎈"], ["present", "Present", "🎁"], ["umbrella", "Umbrella", "☂️"], ["house", "House", "🏠"], ["tree", "Tree", "🌳"],
		["flower", "Flower", "🌸"], ["sun", "Sun", "☀️"], ["moon", "Moon", "🌙"], ["rainbow", "Rainbow", "🌈"], ["star", "Star", "⭐"]
	]);
	add("vehicles", [
		["car", "Car", "🚗"], ["bus", "Bus", "🚌"], ["truck", "Truck", "🚚"], ["firetruck", "Fire truck", "🚒"], ["police", "Police car", "🚓"],
		["ambulance", "Ambulance", "🚑"], ["train", "Train", "🚂"], ["plane", "Airplane", "✈️"], ["boat", "Boat", "⛵"], ["bike", "Bicycle", "🚲"],
		["tractor", "Tractor", "🚜"], ["helicopter", "Helicopter", "🚁"], ["rocket", "Rocket", "🚀"], ["motorbike", "Motorbike", "🏍️"]
	]);
	add("body", [
		["eye", "Eye", "👁️"], ["ear", "Ear", "👂"], ["nose", "Nose", "👃"], ["mouth", "Mouth", "👄"], ["hand", "Hand", "✋"], ["foot", "Foot", "🦶"],
		["tooth", "Tooth", "🦷"], ["arm", "Arm", "💪"], ["leg", "Leg", "🦵"]
	]);

	// Real photos (AI-made in Grok / ChatGPT / Gemini, 2026-11-11): mes.fm/kids/img/<cat>/<key>.jpg, shown when S.pics = "photo".
	// Every card has one except numbers (shapes = wooden toy shapes, colours = paint splashes, so the picture still teaches the shape / colour); ABC cards reuse a photo whose word matches (apple, ball, cat ...).
	var PHOTOS = {
		animals: "dog cat cow pig sheep goat horse chicken rooster duck goose turkey owl crow dove bird peacock eagle frog bee cricket elephant lion tiger bear wolf monkey whale bison deer snake crocodile mouse rabbit fish turtle giraffe zebra penguin butterfly octopus fox donkey coyote guineapig budgie nightingale quail seagull kookaburra loon crane alligator iguana jay urchin vulture yak",
		food: "apple banana strawberry grapes orange watermelon carrot corn broccoli bread cheese egg milk cookie cake pizza pear cherries",
		things: "ball teddy book cup shoe hat sock spoon bed chair key clock balloon present umbrella house tree flower sun moon rainbow star",
		vehicles: "car bus truck firetruck police ambulance train plane boat bike tractor helicopter rocket motorbike",
		body: "eye ear nose mouth hand foot tooth arm leg",
		colours: "red orange yellow green blue purple pink brown black white grey",   // paint splashes
		shapes: "circle square triangle rectangle oval star heart diamond pentagon hexagon crescent arrow"   // wooden toy shapes (side counts checked by eye)
	};
	var PH = {}; Object.keys(PHOTOS).forEach(function (c) { PHOTOS[c].split(" ").forEach(function (k) { PH[c + ":" + k] = "/kids/img/" + c + "/" + k + ".jpg?v=1"; }); });
	var ABC_PH = { apple: "food:apple", ball: "things:ball", cat: "animals:cat", dog: "animals:dog", egg: "food:egg", fish: "animals:fish", grapes: "food:grapes", lion: "animals:lion", moon: "things:moon", orange: "food:orange", pig: "animals:pig", rainbow: "things:rainbow", sun: "things:sun", tree: "things:tree", umbrella: "things:umbrella", zebra: "animals:zebra", nose: "body:nose" };
	ITEMS.forEach(function (it) { var p = PH[it.an || it.id] || (it.cat === "letters" && PH[ABC_PH[it.ex]]); if (p) it.ph = p; });
	// Counting pictures (number cards + math page): small AI cut-outs on transparent, mes.fm/kids/img/count/<name>.png, used when S.pics = "photo"
	var COUNT_PH = {}; [["🍎", "apple"], ["⭐", "star"], ["🐞", "ladybug"], ["🎈", "balloon"], ["🐟", "fish"], ["🌸", "flower"], ["🍓", "strawberry"], ["🚗", "car"], ["🐥", "chick"], ["🍪", "cookie"], ["🦆", "duck"], ["🧁", "cupcake"]]
		.forEach(function (p) { COUNT_PH[p[0]] = "/kids/img/count/" + p[1] + ".png?v=1"; });
	var BY_ID = {}; ITEMS.forEach(function (it) { BY_ID[it.id] = it; });

	// Each page = a mode: which categories it can show (and which are on by default).
	var MODES = {
		cards: { cats: ["animals", "colours", "shapes", "letters", "numbers", "food", "things", "vehicles", "body"], def: ["animals", "colours", "shapes", "food", "things", "vehicles"] },
		animals: { cats: ["animals", "anabc"], def: ["animals"], onlySound: true },
		abc: { cats: ["letters", "anabc"], def: ["letters"], order: true },
		shapes: { cats: ["shapes", "colours"], def: ["shapes", "colours"] },
		numbers: { cats: ["numbers"], def: ["numbers"], order: true },
		math: { cats: ["numbers"], def: ["numbers"], math: true }
	};

	// Buttons above the cards that pick a set: [id, name, icon, categories, group]
	var SETS = {
		animals: [["all", "All animals", "🐾", ["animals"]], ["farm", "Farm", "🚜", ["animals"], "farm"], ["wild", "Wild", "🌍", ["animals"], "wild"], ["birds", "Birds", "🪶", ["animals"], "birds"], ["small", "Small", "🐸", ["animals"], "small"], ["abc", "Animal ABC", "🔤", ["anabc"]]],
		abc: [["words", "Things", "🍎", ["letters"]], ["animals", "Animals with sounds", "🐾", ["anabc"]]]
	};
	function setOf(s, mode) { var L = SETS[mode], id = s && s.set && s.set[mode]; return L ? L.filter(function (x) { return x[0] === id; })[0] || L[0] : null; }

	// ---------- Random ----------
	function rng(seed) {   // mulberry32; seed undefined = Math.random
		if (seed == null) return Math.random;
		var a = seed >>> 0;
		return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	}
	function shuffle(arr, r) { r = r || Math.random; var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
	// Shuffle but never start with `avoid` (so a reshuffle doesn't show the same card again)
	function reshuffle(arr, avoid, r) { var a = shuffle(arr, r); if (a.length > 1 && a[0] === avoid) { var t = a[0]; a[0] = a[1]; a[1] = t; } return a; }

	function hasSound(it) { return !!(it && (it.snd || it.sw)); }
	// The deck for a mode: ids of every item in the chosen categories (only those a mode allows); opts.maxNum caps numbers; opts.onlySound keeps animals with a sound
	function deck(mode, cats, opts) {
		opts = opts || {};
		var m = MODES[mode] || MODES.cards, allow = {}, out = [];
		(cats && cats.length ? cats : m.def).forEach(function (c) { if (m.cats.indexOf(c) >= 0) allow[c] = 1; });
		if (!Object.keys(allow).length) m.def.forEach(function (c) { allow[c] = 1; });
		var maxNum = opts.maxNum || 10;
		ITEMS.forEach(function (it) {
			if (!allow[it.cat]) return;
			if (it.cat === "numbers" && it.n > maxNum) return;
			if (opts.group && GRP[it.id] !== opts.group) return;
			if ((opts.onlySound || m.onlySound) && it.cat === "animals" && !hasSound(it)) return;
			out.push(it.id);
		});
		return out;
	}
	function step(i, d, len) { if (!len) return 0; return ((i + d) % len + len) % len; }

	// "What's this?" choices: the answer plus n-1 others, same category first, never two with the same word or picture; shuffled
	function quizChoices(id, pool, n, r) {
		n = n || 3; r = r || Math.random;
		var ans = BY_ID[id]; if (!ans) return [];
		var seenW = {}, seenP = {}, sw = String(ans.sw || "").toLowerCase(); seenW[ans.word.toLowerCase()] = 1; seenP[ans.pic] = 1;
		function ok(x) { var it = BY_ID[x]; return it && x !== id && !seenW[it.word.toLowerCase()] && !seenP[it.pic] && !(sw && it.sw && it.sw.toLowerCase() === sw); }
		var same = shuffle(pool.filter(function (x) { return ok(x) && BY_ID[x].cat === ans.cat; }), r);
		var other = shuffle(pool.filter(function (x) { return ok(x) && BY_ID[x].cat !== ans.cat; }), r);
		if (same.length + other.length < n - 1) other = other.concat(shuffle(ITEMS.map(function (i) { return i.id; }).filter(function (x) { return ok(x) && pool.indexOf(x) < 0 && BY_ID[x].cat === ans.cat; }), r));
		var pick = [id], cand = same.concat(other);
		for (var i = 0; i < cand.length && pick.length < n; i++) { var it = BY_ID[cand[i]]; if (seenW[it.word.toLowerCase()] || seenP[it.pic]) continue; seenW[it.word.toLowerCase()] = 1; seenP[it.pic] = 1; pick.push(cand[i]); }
		return shuffle(pick, r);
	}

	// ---------- Words ----------
	function caseWord(word, mode) {   // mode: "upper" | "lower" | "title" | "both" (letters: "Aa")
		word = String(word);
		if (mode === "upper") return word.toUpperCase();
		if (mode === "lower") return word.toLowerCase();
		return word.charAt(0).toUpperCase() + word.slice(1);
	}
	function label(it, letterCase) {     // what the card shows in big letters
		if (it.letter) return letterCase === "upper" ? it.letter.toUpperCase() : letterCase === "lower" ? it.letter : it.letter.toUpperCase() + it.letter;
		if (it.cat === "numbers") return String(it.n);
		return caseWord(it.word, letterCase === "both" ? "title" : letterCase);
	}
	function subLabel(it) {             // the smaller line under the big word
		if (it.letter) return it.ex;
		if (it.cat === "numbers") return it.nw;
		return "";
	}
	// What is spoken when a card appears. opts.count: count numbers out loud; opts.soundWord: say the animal's sound after its name
	function speakText(it, opts) {
		opts = opts || {};
		if (it.letter) { var LT = it.letter.toUpperCase(); return LT + ". " + (it.end ? cap(it.ex) + " ends with " + LT : LT + " is for " + it.ex) + "."; }
		if (it.cat === "numbers") {
			var s = caseWord(it.nw) + ".";
			if (opts.count && it.n <= 20) { var c = []; for (var i = 1; i <= it.n; i++) c.push(NUMW[i]); s += " " + caseWord(c.join(", ")) + "!"; }
			return s;
		}
		if (it.cat === "animals" && opts.soundWord && it.sw) return it.word + ". The " + it.word.toLowerCase() + " says " + it.sw.toLowerCase() + "!";
		return it.word + ".";
	}
	function findPrompt(it) {           // quiz question
		if (it.letter) return "Find the letter " + it.letter.toUpperCase() + "!";
		if (it.cat === "numbers") return "Find " + it.nw + "!";
		if (it.cat === "colours") return "Find " + it.word.toLowerCase() + "!";
		if (it.cat === "animals" && it.snd) return "Who says " + it.sw.toLowerCase() + "? Find the " + it.word.toLowerCase() + "!";
		var w = it.word.toLowerCase();
		return "Find the " + w + "!";
	}
	var GUESS = "Who makes this sound?";
	var PRAISE = ["Yes! Well done!", "Great job!", "You found it!", "Super!", "Hooray!", "Amazing!", "That's right!", "Brilliant!"];
	function praise(it, r) { var p = PRAISE[Math.floor((r || Math.random)() * PRAISE.length)]; return p + " " + (it.letter ? "That's " + it.letter.toUpperCase() + "." : it.cat === "numbers" ? "That's " + it.nw + "." : it.cat === "colours" ? "That's " + it.word.toLowerCase() + "." : "That's the " + it.word.toLowerCase() + "."); }
	function cheer(r) { return PRAISE[Math.floor((r || Math.random)() * PRAISE.length)]; }
	function gentle(it) { return "That's " + (it.letter ? "the letter " + it.letter.toUpperCase() : it.cat === "numbers" ? it.nw : it.cat === "colours" ? it.word.toLowerCase() : "the " + it.word.toLowerCase()) + ". Try again!"; }

	function soundFor(it) { return it && it.snd && SOUNDS[it.snd] ? "/kids/sounds/" + it.snd + ".mp3" : ""; }
	function keyToId(key, pool) {      // a typed letter / digit jumps to that card (ABC + numbers pages)
		if (!key || key.length !== 1) return "";
		var k = key.toLowerCase();
		if (/[a-z]/.test(k) && pool.indexOf("letters:" + k) >= 0) return "letters:" + k;
		if (/[a-z]/.test(k) && pool.indexOf("anabc:" + k) >= 0) return "anabc:" + k;
		if (/[0-9]/.test(k)) { var id = "numbers:" + (k === "0" ? "10" : k); if (pool.indexOf(id) >= 0) return id; }
		return "";
	}

	// ---------- Voices ----------
	function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
	function filterVoices(voices, q) {
		var t = norm(q).split(/\s+/).filter(Boolean);
		return voices.filter(function (v) { var h = norm(v.name + " " + v.lang + (v.localService ? " device" : " online")); return t.every(function (w) { return h.indexOf(w) >= 0; }); });
	}
	// Default voice: the most natural-sounding one the device offers, in the browser's language first, then English.
	// Neural / "Natural" voices (Edge: Microsoft Aria / Jenny / Ana Online (Natural)), Apple Premium / Enhanced voices, Google and Siri voices
	// come first, warm female voices before male ones, novelty voices last. avoid = { voiceKey: 1 } = voices that did not speak here.
	var WARM = /\b(ava|samantha|zoe|allison|susan|karen|moira|tessa|serena|kate|fiona|aria|jenny|ana|michelle|emma|libby|sonia|natasha|clara|joanna|salli|kimberly|ivy|kendra|nicky|zira|hazel|catherine|nora|evie|sara|female)\b/i;
	var MALE = /\b(male|daniel|alex|fred|tom|aaron|arthur|guy|davis|eric|ryan|thomas|oliver|george|rishi|lee|mark|david|james|roger|brian|christopher|andrew|william|liam|steffan|jacob|tony|ralph|junior|gordon)\b/i;
	var OLD = /\b(kathy|fred|junior|ralph|agnes|bruce|vicki|victoria|princess)\b/i;   // the 1990s Mac voices: clear but robotic
	var NOVELTY = /novelty|whisper|bahh|bad news|good news|bells|boing|bubbles|cellos|zarvox|trinoids|albert|hysterical|jester|organ|superstar|wobble|grandpa|grandma|rocko|shelley|\bflo\b|eddy|reed|sandy|deranged/i;
	function voiceScore(v, lang) {
		lang = (lang || "en-US").toLowerCase();
		var base = lang.split("-")[0], l = String(v.lang || "").toLowerCase().replace("_", "-"), n = String(v.name || ""), s = 0;
		if (l === lang) s += 100; else if (l.split("-")[0] === base) s += 80; else if (l.indexOf("en") === 0) s += 20; else return -1;
		if (/natural|neural/i.test(n)) s += 30;
		if (/premium/i.test(n)) s += 26; else if (/enhanced/i.test(n)) s += 20;
		if (/^google\b/i.test(n)) s += 14;
		if (/siri/i.test(n)) s += 14;
		if (/compact|espeak/i.test(n)) s -= 8;
		if (MALE.test(n)) s -= 6; else if (WARM.test(n) || /^google us english$/i.test(n)) s += 8;
		if (OLD.test(n)) s -= 24;
		if (NOVELTY.test(n)) s -= 60;
		if (v.localService) s += 1;
		return s;
	}
	function vKey(v) { return (v.voiceURI || v.name) + "|" + v.lang; }
	function pickVoice(voices, lang, avoid) {
		var best = null, bs = -1;
		(voices || []).forEach(function (v) { if (avoid && avoid[vKey(v)]) return; var s = voiceScore(v, lang); if (s > bs) { bs = s; best = v; } });
		return best;
	}

	// Voice styles for grown-ups: rate / pitch / volume and how the text is said. "teacher" = the default: warm, clear, a little sing-songy.
	var STYLES = {
		teacher: { name: "Teacher", icon: "🍎", rate: 0.82, pitch: 1.18 },
		calm: { name: "Calm", icon: "🌙", rate: 0.72, pitch: 1.02 },
		silly: { name: "Silly high", icon: "🐭", rate: 1.0, pitch: 1.95 },
		giant: { name: "Giant deep", icon: "🦕", rate: 0.66, pitch: 0.5 },
		robot: { name: "Robot", icon: "🤖", rate: 0.9, pitch: 0.62, robot: true },
		whisper: { name: "Whisper", icon: "🤫", rate: 0.7, pitch: 1.12, volume: 0.35 }
	};
	// The text as the style says it: Teacher says a one-word card with a cheerful "!" ("Cow!"); Robot says every word on its own ("Cow. The. Cow. Says. Moo.").
	function styleText(text, style) {
		var st = STYLES[style] || STYLES.teacher;
		text = String(text || "");
		if (st.robot) return text.replace(/[!?,]/g, ".").split(/\s+/).map(function (w) { return w.replace(/\.+$/, ""); }).filter(Boolean).join(". ") + ".";
		if (style === "teacher" || !STYLES[style]) return text.replace(/^([A-Z][a-z]{1,10}( [a-z]{2,10})?)\.$/, "$1!");
		return text;
	}

	// Voices that don't speak (Android lists voices whose data is not installed): the same rules as the Speed Reader's SRLib.speechFailure.
	var VOICE_ERRORS = { "synthesis-unavailable": 1, "synthesis-failed": 1, "voice-unavailable": 1, "language-unavailable": 1, "audio-hardware": 1 };
	function speechFailure(o) {
		o = o || {};
		if (o.error) {
			if (o.error === "interrupted" || o.error === "canceled" || o.error === "not-allowed") return "";
			return VOICE_ERRORS[o.error] || !o.started ? "error" : "";
		}
		if (!o.started) return "nostart";
		if (o.boundary) return "";
		if ((o.words || 0) >= 3 && o.ms < Math.max(300, 0.2 * (o.expectMs || 0))) return "silent";
		return "";
	}
	// remembered bad voices { key: { t, lang } }, forgotten after `days` (default 30: the voice data may get installed later)
	function pruneBadVoices(map, now, days) {
		var out = {}, max = (days || 30) * 864e5;
		if (!map || typeof map !== "object") return out;
		for (var k in map) if (map[k] && typeof map[k].t === "number" && now - map[k].t < max && now >= map[k].t - 6e4) out[k] = { t: map[k].t, lang: String(map[k].lang || "") };
		return out;
	}


	// ---------- Math (the /kids-math page) ----------
	// mathQ(age, r, lastKind) -> one question. age 1 = toddlers (2-3), 2 = ages 4-5, 3 = ages 6-7. No fail state: every choice has a kind "no" line.
	// q = { kind, key, say (spoken), text (shown), parts (the picture: [{t:"group", e, n, gone}, {t:"op", s}, {t:"num", v}, {t:"q"}, {t:"shape", name}]),
	//       choices: [{show: {t:"num", v} | {t:"group", e, n} | {t:"shape", name}, say, no}], ans (index into choices), right (spoken when right) }
	var MATH_AGES = [{ id: 1, name: "Ages 2-3", icon: "👶" }, { id: 2, name: "Ages 4-5", icon: "🧒" }, { id: 3, name: "Ages 6-7", icon: "🎒" }];
	var MATH_KINDS = { 1: ["count", "count", "more"], 2: ["add", "take", "after", "before", "count10"], 3: ["add20", "sub20", "skip", "pattern", "sides"] };
	var MPICS = [["🍎", "apple", "apples"], ["⭐", "star", "stars"], ["🐞", "ladybug", "ladybugs"], ["🎈", "balloon", "balloons"], ["🐟", "fish", "fish"], ["🌸", "flower", "flowers"],
		["🍓", "strawberry", "strawberries"], ["🚗", "car", "cars"], ["🐥", "chick", "chicks"], ["🍪", "cookie", "cookies"], ["🦆", "duck", "ducks"], ["🧁", "cupcake", "cupcakes"]];
	var SIDES = [["triangle", 3], ["square", 4], ["pentagon", 5], ["hexagon", 6]];
	function ri(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }
	function nw(n) { return NUMW[n] || String(n); }
	function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
	function countWords(n) { var c = []; for (var i = 1; i <= n; i++) c.push(nw(i)); return c.join(", "); }
	// n number choices around the answer (all >= lo, distinct), answer at a random place
	function numChoices(ans, n, lo, hi, r) {
		var set = [ans], tries = 0;
		while (set.length < n && tries++ < 200) { var d = ri(r, 1, 3) * (r() < 0.5 ? -1 : 1), v = ans + d; if (v >= lo && v <= hi && set.indexOf(v) < 0) set.push(v); }
		for (var v2 = lo; set.length < n && v2 <= hi + 10; v2++) if (set.indexOf(v2) < 0) set.push(v2);
		return shuffle(set, r);
	}
	function numQ(q, ans, vals, noFn) {
		q.choices = vals.map(function (v) { return { show: { t: "num", v: v }, v: v, say: nw(v), no: v === ans ? "" : noFn(v) }; });
		q.ans = vals.indexOf(ans);
		return q;
	}
	function mathQ(age, r, last, nc) {
		r = r || Math.random; age = [1, 2, 3].indexOf(+age) >= 0 ? +age : 2;
		nc = Math.max(2, Math.min(4, nc || 3)); if (age === 1) nc = Math.min(nc, 3);
		var kinds = MATH_KINDS[age], kind = kinds[Math.floor(r() * kinds.length)], tries = 0, q;
		do { q = makeQ(kind, r, nc); kind = kinds[Math.floor(r() * kinds.length)]; } while (last && q.key === last && tries++ < 8);
		q.age = age;
		return q;
	}
	function makeQ(kind, r, nc) {
		var p = MPICS[Math.floor(r() * MPICS.length)], e = p[0], one = p[1], many = p[2];
		function nm(n) { return nw(n) + " " + (n === 1 ? one : many); }
		var q = { kind: kind, parts: [] }, a, b, n, i;
		if (kind === "count" || kind === "count10") {
			n = kind === "count" ? ri(r, 1, 5) : ri(r, 5, 10);
			q.key = kind + n + e; q.say = "How many " + many + "? Let's count them!"; q.text = "How many?";
			q.parts = [{ t: "group", e: e, n: n }];
			q.right = cap(countWords(n)) + ". " + cap(nm(n)) + "!";
			return numQ(q, n, numChoices(n, nc, 1, kind === "count" ? 6 : 12, r), function (v) { return "That's " + nw(v) + ". Let's count together: " + countWords(n) + ". Try again!"; });
		}
		if (kind === "more") {
			a = ri(r, 1, 5); do { b = ri(r, 1, 5); } while (b === a || Math.abs(a - b) < (a + b > 6 ? 2 : 1));
			q.key = "more" + a + "-" + b; q.say = "Which group has more " + many + "?"; q.text = "Which has more?";
			q.choices = [a, b].map(function (v) { return { show: { t: "group", e: e, n: v }, v: v, say: nm(v), no: "That group has " + nm(v) + ". The other group has more. Try again!" }; });
			q.ans = a > b ? 0 : 1; q.choices[q.ans].no = "";
			q.right = cap(nw(Math.max(a, b))) + " is more than " + nw(Math.min(a, b)) + "!";
			return q;
		}
		if (kind === "add") {
			a = ri(r, 1, 5); b = ri(r, 1, Math.min(5, 10 - a)); n = a + b;
			q.key = "add" + a + "+" + b; q.say = cap(nm(a)) + " and " + nm(b) + ". How many " + many + " altogether?"; q.text = a + " + " + b + " = ?";
			q.parts = [{ t: "group", e: e, n: a }, { t: "op", s: "+" }, { t: "group", e: e, n: b }];
			q.right = cap(nw(a)) + " plus " + nw(b) + " is " + nw(n) + "!";
			return numQ(q, n, numChoices(n, nc, 1, 10, r), function (v) { return "That's " + nw(v) + ". Count all the " + many + " together. Try again!"; });
		}
		if (kind === "take") {
			a = ri(r, 3, 9); b = ri(r, 1, a - 1); n = a - b;
			var go = /balloon/.test(one) ? " fly away" : /duck|chick|ladybug/.test(one) ? " go away" : /cookie|cupcake|apple|strawberry/.test(one) ? " get eaten" : " go away";
			q.key = "take" + a + "-" + b; q.say = "There are " + nm(a) + ". " + cap(nw(b)) + go + ". How many are left?"; q.text = a + " − " + b + " = ?";
			q.parts = [{ t: "group", e: e, n: a, gone: b }];
			q.right = cap(nw(a)) + " take away " + nw(b) + " is " + nw(n) + "!";
			return numQ(q, n, numChoices(n, nc, 0, 9, r), function (v) { return "That's " + nw(v) + ". Count the " + many + " that are still there. Try again!"; });
		}
		if (kind === "after" || kind === "before") {
			n = kind === "after" ? ri(r, 1, 9) : ri(r, 2, 10);
			var ans = kind === "after" ? n + 1 : n - 1;
			q.key = kind + n; q.say = "What number comes " + kind + " " + nw(n) + "?"; q.text = "What comes " + kind + " " + n + "?";
			q.parts = kind === "after" ? [{ t: "num", v: n - 1 }, { t: "num", v: n }, { t: "q" }] : [{ t: "q" }, { t: "num", v: n }, { t: "num", v: n + 1 }];
			if (kind === "after" && n - 1 < 1) q.parts.shift();
			q.right = cap(nw(ans)) + " comes " + kind + " " + nw(n) + "!";
			return numQ(q, ans, numChoices(ans, nc, 1, 11, r), function (v) { return "That's " + nw(v) + ". Count up: " + (kind === "after" ? nw(n) + ", ..." : "..., " + nw(n)) + " Try again!"; });
		}
		if (kind === "add20") {
			a = ri(r, 2, 12); b = ri(r, 2, Math.min(9, 20 - a)); n = a + b;
			q.key = "add20" + a + "+" + b; q.say = "What is " + nw(a) + " plus " + nw(b) + "?"; q.text = a + " + " + b + " = ?";
			q.parts = [{ t: "num", v: a }, { t: "op", s: "+" }, { t: "num", v: b }, { t: "op", s: "=" }, { t: "q" }];
			q.right = cap(nw(a)) + " plus " + nw(b) + " is " + nw(n) + "!";
			var tip = a >= b ? "Start at " + nw(a) + " and count up " + nw(b) + "." : "Start at " + nw(b) + " and count up " + nw(a) + ".";
			return numQ(q, n, numChoices(n, nc, 2, 20, r), function (v) { return "That's " + nw(v) + ". " + tip + " Try again!"; });
		}
		if (kind === "sub20") {
			a = ri(r, 6, 20); b = ri(r, 1, Math.min(9, a - 1)); n = a - b;
			q.key = "sub20" + a + "-" + b; q.say = "What is " + nw(a) + " take away " + nw(b) + "?"; q.text = a + " − " + b + " = ?";
			q.parts = [{ t: "num", v: a }, { t: "op", s: "−" }, { t: "num", v: b }, { t: "op", s: "=" }, { t: "q" }];
			q.right = cap(nw(a)) + " take away " + nw(b) + " is " + nw(n) + "!";
			return numQ(q, n, numChoices(n, nc, 0, 20, r), function (v) { return "That's " + nw(v) + ". Start at " + nw(a) + " and count back " + nw(b) + ". Try again!"; });
		}
		if (kind === "skip") {
			var stp = [2, 5, 10][Math.floor(r() * 3)], start = stp * ri(r, 1, stp === 10 ? 5 : stp === 5 ? 6 : 6), seq = [];
			for (i = 0; i < 4; i++) seq.push(start + i * stp);
			n = seq[3];
			var byW = stp === 2 ? "twos" : stp === 5 ? "fives" : "tens", sayN = function (v) { return v <= 20 ? nw(v) : String(v); };
			q.key = "skip" + stp + "-" + start; q.say = "Count by " + byW + ": " + seq.slice(0, 3).map(sayN).join(", ") + ". What comes next?"; q.text = "Count by " + stp + "s";
			q.parts = seq.slice(0, 3).map(function (v) { return { t: "num", v: v }; }).concat([{ t: "q" }]);
			q.right = cap(seq.map(sayN).join(", ")) + "! Counting by " + byW + "!";
			var vals = [n], cands = [n + stp, n - 1, n + 1, n - stp + 1, n + 2];
			for (i = 0; i < cands.length && vals.length < nc; i++) if (cands[i] > 0 && vals.indexOf(cands[i]) < 0 && cands[i] !== seq[2]) vals.push(cands[i]);
			q.choices = shuffle(vals, r).map(function (v) { return { show: { t: "num", v: v }, v: v, say: sayN(v), no: v === n ? "" : "That's " + sayN(v) + ". Add " + nw(stp) + " to " + sayN(seq[2]) + ". Try again!" }; });
			q.choices.forEach(function (c, k) { if (c.v === n) q.ans = k; });
			return q;
		}
		if (kind === "pattern") {
			var SH = shuffle(["circle", "square", "triangle", "star", "heart", "diamond"], r), unit = r() < 0.5 ? [SH[0], SH[1]] : r() < 0.5 ? [SH[0], SH[1], SH[1]] : [SH[0], SH[1], SH[2]];
			var len = unit.length === 2 ? 5 : 5, row = [];
			for (i = 0; i < len; i++) row.push(unit[i % unit.length]);
			var nxt = unit[len % unit.length], opts = unit.filter(function (x, k, arr) { return arr.indexOf(x) === k; });
			for (i = 0; opts.length < Math.min(nc, 3) && i < SH.length; i++) if (opts.indexOf(SH[i]) < 0) opts.push(SH[i]);
			if (opts.length > nc) opts = [nxt].concat(shuffle(opts.filter(function (x) { return x !== nxt; }), r).slice(0, nc - 1));
			opts = shuffle(opts, r);
			q.key = "pattern" + row.join(","); q.say = "Look at the pattern. Which shape comes next?"; q.text = "What comes next?";
			q.parts = row.map(function (s) { return { t: "shape", name: s }; }).concat([{ t: "q" }]);
			q.choices = opts.map(function (s) { return { show: { t: "shape", name: s }, v: s, say: "the " + s, no: s === nxt ? "" : "That's the " + s + ". Say the pattern out loud: " + row.join(", ") + ". Try again!" }; });
			q.ans = opts.indexOf(nxt);
			q.right = "Yes, the " + nxt + " comes next! " + cap(row.concat([nxt]).join(", ")) + ".";
			return q;
		}
		if (kind === "sides") {
			var pick = SIDES[Math.floor(r() * SIDES.length)], others = shuffle(SIDES.filter(function (x) { return x !== pick; }), r).slice(0, nc - 1);
			var all = shuffle([pick].concat(others), r);
			q.key = "sides" + pick[0]; q.say = "Which shape has " + nw(pick[1]) + " sides?"; q.text = pick[1] + " sides";
			q.parts = [];
			q.choices = all.map(function (x) { return { show: { t: "shape", name: x[0] }, v: x[0], say: "the " + x[0], no: x === pick ? "" : "That's a " + x[0] + ". It has " + nw(x[1]) + " sides. Try again!" }; });
			q.ans = all.indexOf(pick);
			q.right = "Yes! A " + pick[0] + " has " + nw(pick[1]) + " sides!";
			return q;
		}
		return makeQ("count", r, nc);
	}

	// ---------- Settings ----------
	var DEFAULTS = { rate: 0.82, pitch: 1.18, style: "teacher", voice: "", auto: true, sw: true, snd: true, bname: true, showWord: true, lcase: "title", maxNum: 10, count: true, adv: 0, quizN: 3, theme: "bright", age: 2, mute: false, pics: "photo", ai: "af_heart", ailive: false, mine: true };
	function clean(s) {
		s = s && typeof s === "object" ? s : {};
		var o = {};
		for (var k in DEFAULTS) o[k] = DEFAULTS[k];
		function num(v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
		o.rate = num(s.rate, 0.4, 1.5, DEFAULTS.rate); o.pitch = num(s.pitch, 0.5, 2, DEFAULTS.pitch);
		o.voice = typeof s.voice === "string" ? s.voice.slice(0, 300) : "";
		if (STYLES[s.style]) o.style = s.style;
		["auto", "sw", "snd", "showWord", "count", "mute"].forEach(function (k) { if (typeof s[k] === "boolean") o[k] = s[k]; });
		if (["upper", "lower", "title", "both"].indexOf(s.lcase) >= 0) o.lcase = s.lcase;
		if (s.pics === "photo" || s.pics === "cartoon") o.pics = s.pics;
		if (s.ai === "" || AI_VOICES.some(function (v) { return v[0] === s.ai; })) o.ai = s.ai;
		if (typeof s.ailive === "boolean") o.ailive = s.ailive;
		if (typeof s.mine === "boolean") o.mine = s.mine;
		o.ord = {};
		if (s.ord && typeof s.ord === "object") for (var md in MODES) if (s.ord[md] === "order" || s.ord[md] === "shuffle") o.ord[md] = s.ord[md];
		o.maxNum = [5, 10, 20].indexOf(Number(s.maxNum)) >= 0 ? Number(s.maxNum) : 10;
		o.adv = [0, 4, 6, 10, 15].indexOf(Number(s.adv)) >= 0 ? Number(s.adv) : 0;
		o.quizN = [2, 3, 4].indexOf(Number(s.quizN)) >= 0 ? Number(s.quizN) : 3;
		if (["bright", "calm"].indexOf(s.theme) >= 0) o.theme = s.theme;
		o.age = [1, 2, 3].indexOf(Number(s.age)) >= 0 ? Number(s.age) : 2;
		if (typeof s.bname === "boolean") o.bname = s.bname;
		o.set = {}; o.view = {};
		if (s.set && typeof s.set === "object") for (var sm in SETS) if (SETS[sm].some(function (x) { return x[0] === s.set[sm]; })) o.set[sm] = s.set[sm];
		if (s.view && typeof s.view === "object") for (var vm in SETS) if (["board", "learn", "quiz", "guess"].indexOf(s.view[vm]) >= 0) o.view[vm] = s.view[vm];
		o.cats = {};
		if (s.cats && typeof s.cats === "object") for (var m in MODES) if (Array.isArray(s.cats[m])) o.cats[m] = s.cats[m].filter(function (c) { return MODES[m].cats.indexOf(c) >= 0; });
		return o;
	}


	// ---------- My own voice (2026-12-11): a grown-up records the cards on this device ----------
	// Clips live only in this browser (IndexedDB "mes-kids-voice"), keyed "<card id>|say" (the word / story page) or "<card id>|snd" (an animal's sound).
	// A backup / cloud file is JSON {app:"mes-kids-voice", v:1, saved, clips:{key:{t, type, ms, b64}}, del:{key:t}}; deletes are kept as tombstones so
	// two devices merge: for every key the newest of the clip time and the delete time wins.
	var REC_APP = "mes-kids-voice", REC_KEY_RE = /^[\w:.-]{1,80}\|(say|snd)$/;
	function recKey(id, kind) { return String(id) + "|" + (kind === "snd" ? "snd" : "say"); }
	function recSig(clips, del) {
		var a = [];
		Object.keys(clips || {}).sort().forEach(function (k) { a.push(k + "@" + clips[k].t); });
		Object.keys(del || {}).sort().forEach(function (k) { a.push("-" + k + "@" + del[k]); });
		return a.join(",");
	}
	// merge "inc" into "base" ({clips, del}); returns {clips, del, add:[keys whose clip came from inc], drop:[keys deleted by inc]}
	function recMerge(base, inc) {
		var clips = {}, del = {}, add = [], drop = [], k;
		base = base || {}; inc = inc || {};
		for (k in base.clips || {}) clips[k] = base.clips[k];
		for (k in base.del || {}) del[k] = base.del[k];
		for (k in inc.clips || {}) {
			var c = inc.clips[k];
			if ((del[k] || 0) >= c.t) continue;
			if (clips[k] && clips[k].t >= c.t) continue;
			clips[k] = c; delete del[k]; add.push(k);
		}
		for (k in inc.del || {}) {
			var t = inc.del[k];
			if (clips[k] && clips[k].t > t) continue;
			if (clips[k]) drop.push(k);
			delete clips[k]; if (!del[k] || del[k] < t) del[k] = t;
		}
		return { clips: clips, del: del, add: add, drop: drop };
	}
	function recBackup(clips, del, now) { return { app: REC_APP, v: 1, saved: now || Date.now(), clips: clips || {}, del: del || {} }; }
	// read a backup file's text -> {clips, del} with only well-formed entries; throws an Error a person can read for any other file
	function recRead(text) {
		var j; try { j = JSON.parse(text); } catch (e) { throw new Error("This is not an MES Kids voice backup file."); }
		if (!j || j.app !== REC_APP || typeof j.clips !== "object") throw new Error("This is not an MES Kids voice backup file.");
		var clips = {}, del = {}, k;
		for (k in j.clips) {
			var c = j.clips[k];
			if (!REC_KEY_RE.test(k) || !c || typeof c.b64 !== "string" || c.b64.length > 4e6 || !/^[A-Za-z0-9+\/=]*$/.test(c.b64)) continue;
			var t = Number(c.t); if (!isFinite(t) || t <= 0) continue;
			clips[k] = { t: t, type: /^audio\/[\w.+-]+(;\s*codecs=[\w.,"-]+)?$/.test(c.type) ? c.type : "audio/webm", ms: Math.max(0, Math.min(120000, Number(c.ms) || 0)), b64: c.b64 };
		}
		for (k in j.del || {}) { var d = Number(j.del[k]); if (REC_KEY_RE.test(k) && isFinite(d) && d > 0) del[k] = d; }
		return { clips: clips, del: del };
	}
	function recMaxMs(it) { return it && it.story ? 60000 : 10000; }

	// ---------- Natural AI voices (2026-11-17) ----------
	// Every fixed line the cards say is pre-made as a short MP3 per voice with Kokoro-82M (Apache-2.0; the engine of mes.fm/narration) by
	// tool_apps_src/kids/make-voices.mjs: mes.fm/kids/voice/<voice>/<vkey(sentence)>.mp3 + index.json. The page splits a line into sentences and
	// plays the clips one after another; a line with any sentence missing (math questions) is said live by Kokoro (opt-in) or the device voice.
	var AI_VOICES = [["af_heart", "Heart", "US · warm"], ["af_bella", "Bella", "US · bright"], ["bf_emma", "Emma", "UK"], ["am_michael", "Michael", "US · man"], ["am_santa", "Santa", "US · jolly"]];
	var AI_SPEED = 0.9;
	function vkey(sentence) { var t = String(sentence).trim(), h = 2166136261; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
	function vSentences(text) { var out = [], re = /[^.!?]*[.!?]+["'”’)]*\s*|[^.!?]+$/g, m; text = String(text || ""); while ((m = re.exec(text)) && m[0]) { var x = m[0].trim(); if (x) out.push(x); } return out; }
	// what the AI voice is given for a sentence (Kokoro reads single capital letters as letter names by itself: checked with Whisper; "Ay" came out as "I")
	function ttsText(sentence) { return sentence; }
	// every sentence the cards can say with fixed words: [[sentence, isLetterLine], ...] (unique)
	function voiceLines() {
		var seen = {}, out = [];
		function add(text, letter) { vSentences(text).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push([x, !!letter && /(^|[^A-Za-z'])[A-Z](?![A-Za-z'])/.test(x)]); } }); }
		ITEMS.forEach(function (it) {
			if (it.story) return;   // Bible story pages: their lines come from api.extraLines (bible.js)
			var L = !!it.letter;
			add(speakText(it, { count: true }), L); add(speakText(it, { count: false }), L); add(speakText(it, { soundWord: true }), L);
			add(findPrompt(it), L); add(gentle(it), L); add(praise(it, function () { return 0; }), L);
			if (it.sw) { add(it.sw + "!"); add("The " + it.word.toLowerCase() + " says " + it.sw.toLowerCase() + "!"); }
		});
		PRAISE.forEach(function (p) { add(p); });
		["Hello! Look, a cow. Moo!", "Hello! Let's play.", "Try again!", GUESS].forEach(function (t) { add(t); });
		if (api.extraLines) api.extraLines().forEach(function (t) { add(t); });
		return out;
	}

	// Cards in order (ABC, numbers) or shuffled (the rest), unless the grown-up chose
	function orderFor(s, mode) { var st = setOf(s, mode); return (s.ord && s.ord[mode]) || ((MODES[mode] || {}).order || (st && st[3][0] === "anabc") ? "order" : "shuffle"); }

	// ---------- Flash cards to print ----------
	// PRINT = cards a page -> [columns, rows]. sheets(ids, n, two) -> pages of cells [{id, back}] or null; the back page of a two-sided sheet has its columns
	// mirrored, so front and back meet when the paper is flipped along its long edge.
	var PRINT = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] };
	function sheets(ids, n, two) {
		var g = PRINT[n] || PRINT[6], per = g[0] * g[1], out = [];
		for (var i = 0; i < ids.length; i += per) {
			var a = ids.slice(i, i + per).map(function (id) { return { id: id, back: false }; }); while (a.length < per) a.push(null); out.push(a);
			if (two) { var b = []; for (var y = 0; y < g[1]; y++) for (var x = g[0] - 1; x >= 0; x--) { var c = a[y * g[0] + x]; b.push(c && { id: c.id, back: true }); } out.push(b); }
		}
		return out;
	}

	var api = { SETS: SETS, setOf: setOf, GROUPS: GROUPS, GRP: GRP, PHOTO_CREDITS: PHOTO_CREDITS, GUESS: GUESS, PRINT: PRINT, sheets: sheets, COUNT_PH: COUNT_PH, orderFor: orderFor, CATS: CATS, ITEMS: ITEMS, BY_ID: BY_ID, SOUNDS: SOUNDS, MODES: MODES, NUMW: NUMW, DEFAULTS: DEFAULTS,
		rng: rng, shuffle: shuffle, reshuffle: reshuffle, deck: deck, step: step, quizChoices: quizChoices, hasSound: hasSound,
		caseWord: caseWord, label: label, subLabel: subLabel, speakText: speakText, findPrompt: findPrompt, praise: praise, cheer: cheer, gentle: gentle,
		soundFor: soundFor, keyToId: keyToId, filterVoices: filterVoices, pickVoice: pickVoice, voiceScore: voiceScore, vKey: vKey, STYLES: STYLES, styleText: styleText,
		speechFailure: speechFailure, pruneBadVoices: pruneBadVoices, clean: clean,
		recKey: recKey, recSig: recSig, recMerge: recMerge, recBackup: recBackup, recRead: recRead, recMaxMs: recMaxMs, REC_APP: REC_APP,
		AI_VOICES: AI_VOICES, AI_SPEED: AI_SPEED, vkey: vkey, vSentences: vSentences, ttsText: ttsText, voiceLines: voiceLines,
		MATH_AGES: MATH_AGES, MATH_KINDS: MATH_KINDS, mathQ: mathQ, makeQ: makeQ };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	else root.MESKids = api;
})(this);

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

/* MES Kids page script (tool_apps_src/kids/app.js). One script for the hub (/kids) and the five activity pages; data-mode on #kd picks the page.
   Data + pure logic: lib.js (window.MESKids). Settings: localStorage "mes-kids:v1" (shared by all the pages), stars: "mes-kids:stars". */
(function () {
	"use strict";
	var K = window.MESKids, root = document.getElementById("kd");
	if (!K || !root) return;
	var mode = root.getAttribute("data-mode");
	function $(id) { return document.getElementById(id); }
	var toastT;
	function toast(msg) { var t = $("kd-toast"); if (!t) return; t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2600); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	if (mode === "hub") return;
	var MODE = K.MODES[mode] || K.MODES.cards;

	// ---------- settings ----------
	var KEY = "mes-kids:v1", S;
	try { S = K.clean(JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { S = K.clean({}); }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	var stars = 0; try { stars = Math.max(0, parseInt(localStorage.getItem("mes-kids:stars") || "0", 10) || 0); } catch (e) {}
	function saveStars() { try { localStorage.setItem("mes-kids:stars", String(stars)); } catch (e) {} }
	function curSet() { return K.setOf(S, mode); }   // the chosen group on the pages that have the row of group buttons (animals, ABC)
	function cats() { var st = curSet(); if (st) return st[3]; var c = S.cats[mode]; return c && c.length ? c : MODE.def.slice(); }
	root.setAttribute("data-theme", S.theme);

	// ---------- pictures ----------
	var SHAPE_COL = { circle: "#e53935", square: "#1e88e5", triangle: "#fdd835", rectangle: "#43a047", oval: "#8e24aa", star: "#fbc02d", heart: "#e91e63", diamond: "#00acc1", pentagon: "#fb8c00", hexagon: "#5e35b1", crescent: "#ffca28", arrow: "#26a69a" };
	function poly(n, r, rot) { var p = []; for (var i = 0; i < n; i++) { var a = rot + i * 2 * Math.PI / n; p.push((50 + r * Math.cos(a)).toFixed(1) + "," + (50 + r * Math.sin(a)).toFixed(1)); } return p.join(" "); }
	function starPts() { var p = []; for (var i = 0; i < 10; i++) { var r = i % 2 ? 19 : 46, a = -Math.PI / 2 + i * Math.PI / 5; p.push((50 + r * Math.cos(a)).toFixed(1) + "," + (52 + r * Math.sin(a)).toFixed(1)); } return p.join(" "); }
	function shapeSvg(name) {
		var c = SHAPE_COL[name] || "#e53935", st = ' fill="' + c + '" stroke="rgba(0,0,0,.22)" stroke-width="2.5" stroke-linejoin="round"', b;
		switch (name) {
			case "circle": b = '<circle cx="50" cy="50" r="44"' + st + '/>'; break;
			case "square": b = '<rect x="9" y="9" width="82" height="82" rx="3"' + st + '/>'; break;
			case "triangle": b = '<polygon points="50,8 94,88 6,88"' + st + '/>'; break;
			case "rectangle": b = '<rect x="2" y="24" width="96" height="52" rx="3"' + st + '/>'; break;
			case "oval": b = '<ellipse cx="50" cy="50" rx="47" ry="31"' + st + '/>'; break;
			case "star": b = '<polygon points="' + starPts() + '"' + st + '/>'; break;
			case "heart": b = '<path d="M50 88 C20 66 4 50 4 31 C4 16 16 6 29 6 C39 6 46 12 50 20 C54 12 61 6 71 6 C84 6 96 16 96 31 C96 50 80 66 50 88 Z"' + st + '/>'; break;
			case "diamond": b = '<polygon points="50,4 88,50 50,96 12,50"' + st + '/>'; break;
			case "pentagon": b = '<polygon points="' + poly(5, 46, -Math.PI / 2) + '"' + st + '/>'; break;
			case "hexagon": b = '<polygon points="' + poly(6, 46, 0) + '"' + st + '/>'; break;
			case "crescent": b = '<path d="M47.5 6 A44 44 0 1 0 83.8 72.6 A38 38 0 0 1 47.5 6 Z"' + st + '/>'; break;   // outer circle (46,50) r44 minus circle (68,38) r38
			case "arrow": b = '<polygon points="4,38 56,38 56,16 96,50 56,84 56,62 4,62"' + st + '/>'; break;
			case "xylophone":
				b = '<rect x="6" y="66" width="88" height="8" rx="3" fill="#8d6e63"/><rect x="6" y="28" width="88" height="8" rx="3" fill="#8d6e63"/>';
				["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#8e24aa"].forEach(function (col, i) { var h = 70 - i * 7; b += '<rect x="' + (10 + i * 14) + '" y="' + (50 - h / 2) + '" width="11" height="' + h + '" rx="3" fill="' + col + '" stroke="rgba(0,0,0,.2)"/>'; });
				b += '<line x1="70" y1="92" x2="92" y2="70" stroke="#6d4c41" stroke-width="4" stroke-linecap="round"/><circle cx="92" cy="68" r="6" fill="#e53935"/>';
				break;
			default: b = "";
		}
		return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' + b + "</svg>";
	}
	function blobSvg(hex) {
		var ring = hex.toLowerCase() === "#ffffff" ? ' stroke="#9aa0b4" stroke-width="2"' : hex === "#111111" ? ' stroke="#777" stroke-width="2"' : ' stroke="rgba(0,0,0,.15)" stroke-width="2"';
		var d = "M50 6 C64 4 72 14 82 18 C94 24 96 38 92 50 C98 62 92 76 80 82 C70 92 58 96 46 92 C32 96 18 90 12 78 C4 66 6 52 10 42 C6 28 16 14 28 12 C36 6 42 8 50 6 Z";
		return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="' + d + '" fill="' + hex + '"' + ring + '/><ellipse cx="34" cy="30" rx="10" ry="6" fill="rgba(255,255,255,.35)"/></svg>';
	}
	function cpic(e) { var p = S.pics === "photo" && K.COUNT_PH[e]; return p ? '<img class="kd-cimg" src="' + p + '" alt="" draggable="false">' : esc(e); }
	function countHtml(it) {
		var s = "", c = cpic(it.cp); for (var i = 0; i < it.n; i++) s += "<span>" + c + "</span>";
		return '<span class="kd-count' + (it.n <= 5 ? " kd-count--big" : "") + '" style="grid-template-columns:repeat(' + Math.min(5, it.n) + ',1fr)">' + s + "</span>";
	}
	function picHtml(it) {
		var p = it.pic;
		if (it.ph && (S.pics === "photo" || it.photoOnly)) return '<img class="kd-photo" src="' + esc(it.ph) + '" alt="" decoding="async" draggable="false">';
		if (p.indexOf("svg:") === 0) return shapeSvg(p.slice(4));
		if (p.indexOf("col:") === 0) return blobSvg(p.slice(4));
		if (p.indexOf("num:") === 0) return countHtml(it);
		return esc(p);
	}
	// math page: a group of pictures to count (gone = the last ones crossed out), a number, an operator, a "?" box or a shape
	function groupHtml(e, n, gone) {
		var s = ""; for (var i = 0; i < n; i++) s += gone && i >= n - gone ? '<span class="kd-gone"><i>' + cpic(e) + "</i></span>" : "<span>" + cpic(e) + "</span>";
		var cols = n <= 3 ? n : n <= 4 ? 2 : n <= 6 ? 3 : n <= 10 ? 5 : 5;
		return '<span class="kd-grp" style="grid-template-columns:repeat(' + cols + ',1fr)">' + s + "</span>";
	}
	function partHtml(p) {
		if (p.t === "group") return groupHtml(p.e, p.n, p.gone);
		if (p.t === "op") return '<span class="kd-mop">' + esc(p.s) + "</span>";
		if (p.t === "num") return '<span class="kd-mnum">' + p.v + "</span>";
		if (p.t === "q") return '<span class="kd-mnum kd-mq-q">?</span>';
		if (p.t === "shape") return '<span class="kd-mshape">' + shapeSvg(p.name) + "</span>";
		return "";
	}
	function mchoiceHtml(c) {
		var w = c.show;
		if (w.t === "num") return '<span class="kd-cnum">' + w.v + "</span>";
		if (w.t === "group") return groupHtml(w.e, w.n).replace('class="kd-grp"', 'class="kd-grp" data-fs="' + (w.n <= 1 ? 1 : w.n <= 2 ? 2 : w.n <= 4 ? 3 : 4) + '"');
		if (w.t === "shape") return shapeSvg(w.name);
		if (w.t === "pic") return S.pics === "photo" && w.ph ? '<img class="kd-photo" src="' + esc(w.ph) + '" alt="" decoding="async" draggable="false">' : '<span class="kd-cemo">' + esc(w.e) + "</span>";
		if (w.t === "emoji") return '<span class="kd-cemo">' + esc(w.e) + '</span><span class="kd-cw">' + esc(w.w) + "</span>";
		if (w.t === "word") return '<span class="kd-cword">' + esc(w.w) + "</span>";
		return "";
	}
	function choiceHtml(it) {
		if (it.letter) return '<span style="font-family:var(--kd-font);font-weight:900">' + esc(K.label(it, S.lcase === "both" ? "upper" : S.lcase === "lower" ? "lower" : "upper")) + "</span>";
		if (it.cat === "numbers") return it.n <= 5 ? countHtml(it) : '<span style="font-family:var(--kd-font);font-weight:900">' + it.n + "</span>";
		return picHtml(it);
	}

	// ---------- speech + sounds ----------
	var synth = window.speechSynthesis || null, voices = [], token = 0, audio = null, unlocked = false;
	function loadVoices() { if (!synth) return; try { voices = synth.getVoices() || []; } catch (e) { voices = []; } fillVoices(); }
	var vKey = K.vKey;
	// Voices that didn't speak on this device (Android lists voices whose data isn't installed): remembered for 30 days in "mes-kids:badvoices"
	var BADKEY = "mes-kids:badvoices", bad = {}, strikes = {}, anySpoke = false;
	try { bad = K.pruneBadVoices(JSON.parse(localStorage.getItem(BADKEY) || "{}"), Date.now()); } catch (e) { bad = {}; }
	function saveBad() { try { localStorage.setItem(BADKEY, JSON.stringify(bad)); } catch (e) {} }
	function autoVoice() { return K.pickVoice(voices, navigator.language || "en-US", bad); }
	function voice() {
		var v = null, i;
		if (S.voice && !bad[S.voice]) for (i = 0; i < voices.length; i++) if (vKey(voices[i]) === S.voice) { v = voices[i]; break; }
		return v || autoVoice();
	}
	function markBad(v, why) {
		if (!v) return;
		var k = vKey(v); if (bad[k]) return;
		bad[k] = { t: Date.now(), lang: v.lang || "" }; saveBad(); vsig = "";
		var next = autoVoice();
		hint("The voice " + v.name + " didn't speak on this device" + (next ? ", so we switched to " + next.name : "") + ".");
		fillVoices();
	}
	function style() { return K.STYLES[S.style] || K.STYLES.teacher; }
	function stopAll() { token++; try { if (synth) synth.cancel(); } catch (e) {} if (audio) { try { audio.pause(); } catch (e) {} audio = null; } }
	// ---------- natural AI voices (Kokoro clips made by make-voices.mjs; see MESKids.voiceLines) ----------
	// A line whose sentences all have a clip plays the clips; anything else (math questions) is said live by Kokoro in this browser when the
	// grown-up allowed the 92 MB download (S.ailive, via /main_js/narrate.js, the mes.fm/narration engine), else by the device voice.
	var aiIdx = {}, aiIdxP = {}, live = null, liveP = null, liveNoted = false;
	function aiIndex(v) {
		if (aiIdx[v]) return Promise.resolve(aiIdx[v]);
		if (!aiIdxP[v]) aiIdxP[v] = fetch("/kids/voice/" + v + "/index.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) { var set = {}; ((j && j.keys) || []).forEach(function (k) { set[k] = 1; }); return (aiIdx[v] = set); });
		return aiIdxP[v];
	}
	function aiRate() { return Math.max(0.5, Math.min(2, S.rate / K.DEFAULTS.rate)); }
	function liveLoad() {
		if (liveP) return liveP;
		liveP = new Promise(function (res, rej) { if (window.MESNarrate) return res(); var sc = document.createElement("script"); sc.src = "/main_js/narrate.js?v=1"; sc.onload = res; sc.onerror = function () { rej(new Error("load")); }; document.head.appendChild(sc); })
			.then(function () { return window.MESNarrate.load("kokoro", { onProgress: function (f) { var n = $("kd-vnote"); if (n && !setEl.hidden) n.textContent = "Downloading the AI voice engine: " + Math.round(f * 100) + "%"; } }); })
			.then(function () { live = window.MESNarrate; if (!setEl.hidden) aiNote(); });
		liveP.catch(function () { liveP = null; });
		return liveP;
	}
	function sayLive(text, tk) {
		if (!live) { liveLoad(); if (!liveNoted) { liveNoted = true; hint("Getting the AI voice ready for new sentences (one-time download). The device voice speaks until then."); } return sayDevice(text, tk); }
		return live.speak(text, { engine: "kokoro", voice: S.ai, speed: K.AI_SPEED }).then(function (r) {
			if (tk !== token) return;
			var url = URL.createObjectURL(new Blob([live.wav(r.audio, r.sr)], { type: "audio/wav" }));
			return play(url, aiRate(), 30000).then(function () { URL.revokeObjectURL(url); });
		}, function () { return sayDevice(text, tk); });
	}
	function say(text, tk) {
		if (!text || S.mute) return Promise.resolve();
		if (!S.ai) return sayDevice(text, tk);
		return aiIndex(S.ai).then(function (idx) {
			if (tk !== token) return;
			var ks = K.vSentences(text).map(K.vkey);
			if (ks.length && ks.every(function (k) { return idx[k]; })) {
				var chain = Promise.resolve();
				ks.forEach(function (k, i) { chain = chain.then(function () { if (tk !== token) return; return (i ? new Promise(function (r) { setTimeout(r, 90); }) : Promise.resolve()).then(function () { if (tk === token) return play("/kids/voice/" + S.ai + "/" + k + ".mp3", aiRate(), 20000); }); }); });
				return chain;
			}
			return S.ailive ? sayLive(text, tk) : sayDevice(text, tk);
		});
	}
	if (S.ai) aiIndex(S.ai);
	// say(text) -> promise that resolves when speech ends (or right away without speech). A voice that doesn't speak is marked bad and the text is said again with the next one.
	function sayDevice(text, tk, retry) {
		return new Promise(function (res) {
			if (!synth || !text || S.mute) return res();
			var spoken = K.styleText(text, S.style), st = style();
			var u = new SpeechSynthesisUtterance(spoken), v = voice(), done = false, started = false, boundary = false, t0 = 0, err = "";
			if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
			u.rate = S.rate; u.pitch = S.pitch; u.volume = st.volume || 1;
			var words = spoken.split(/\s+/).filter(Boolean).length, expect = words * 420 / S.rate;
			function fin() {
				if (done) return; done = true; clearTimeout(nt);
				var why = tk === token && unlocked && !document.hidden ? K.speechFailure({ error: err, started: started, boundary: boundary, words: words, ms: t0 ? Date.now() - t0 : 0, expectMs: expect }) : "";
				// a voice error marks the voice at once; "never started" / "too quick" only once some voice has really spoken on this page
				// (else the device may simply have no sound output) and only on the second time for the same voice
				var k = v ? vKey(v) : "";
				if (why && why !== "error") { if (!anySpoke) why = ""; else { strikes[k] = (strikes[k] || 0) + 1; if (strikes[k] < 2) why = ""; } }
				if (!why && started) strikes[k] = 0;
				if (why && v && !retry) { markBad(v, why); if (voice() && voice() !== v) return sayDevice(text, tk, true).then(res); }
				res();
			}
			u.onstart = function () { started = true; anySpoke = true; t0 = Date.now(); };
			u.onboundary = function () { boundary = true; };
			u.onend = fin; u.onerror = function (e) { err = (e && e.error) || "error"; fin(); };
			// never wait forever (some voices never fire onend); a voice that never starts counts as not working
			var nt = setTimeout(fin, Math.max(3500, 1500 + spoken.length * 160 / S.rate));
			try { synth.speak(u); } catch (e) { fin(); }
		});
	}
	function play(src, rate, maxMs) {
		return new Promise(function (res) {
			if (!src || S.mute) return res();
			var a = new Audio(src); audio = a;
			if (rate && rate !== 1) { a.playbackRate = rate; a.preservesPitch = true; }
			var done = false; function fin() { if (done) return; done = true; res(); }
			a.onended = fin; a.onerror = fin;
			var p = a.play(); if (p && p.catch) p.catch(fin);
			setTimeout(fin, maxMs || 8000);
		});
	}

	// ---------- my own voice: a grown-up's recordings, kept only in this browser (IndexedDB "mes-kids-voice", store "clips") ----------
	// key = MESKids.recKey(card id, "say" | "snd") -> {t, type, ms, blob}; deletes are remembered as tombstones (localStorage "mes-kids:recdel")
	// so a cloud file / backup merges with another device's (MESKids.recMerge). Nothing is ever sent to mes.fm.
	var MINE = {}, MINE_URL = {}, MDEL = {}, mineDb = null;
	try { MDEL = JSON.parse(localStorage.getItem("mes-kids:recdel") || "{}") || {}; } catch (e) { MDEL = {}; }
	function saveDel() { try { localStorage.setItem("mes-kids:recdel", JSON.stringify(MDEL)); } catch (e) {} }
	function mdb() {
		if (mineDb) return mineDb;
		mineDb = new Promise(function (res, rej) {
			if (!window.indexedDB) return rej(new Error("no IndexedDB"));
			var rq = indexedDB.open("mes-kids-voice", 1);
			rq.onupgradeneeded = function () { rq.result.createObjectStore("clips"); };
			rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); };
		});
		mineDb.catch(function () {});
		return mineDb;
	}
	function mtx(mode_, fn) { return mdb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction("clips", mode_), st = tx.objectStore("clips"), out = fn(st); tx.oncomplete = function () { res(out && "result" in out ? out.result : undefined); }; tx.onerror = function () { rej(tx.error); }; }); }); }
	var mineReady = mdb().then(function (db) {
		return new Promise(function (res) {
			var st = db.transaction("clips").objectStore("clips"), rq = st.openCursor();
			rq.onsuccess = function () { var c = rq.result; if (!c) return res(); var v = c.value; if (v && v.blob) MINE[c.key] = v; c.continue(); };
			rq.onerror = function () { res(); };
		});
	}).catch(function () {}).then(function () { if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
	function mineUrl(key) {
		if (!S.mine || !MINE[key]) return "";
		if (!MINE_URL[key]) MINE_URL[key] = URL.createObjectURL(MINE[key].blob);
		return MINE_URL[key];
	}
	function dropUrl(key) { if (MINE_URL[key]) { URL.revokeObjectURL(MINE_URL[key]); delete MINE_URL[key]; } }
	function putClip(key, v) { MINE[key] = v; dropUrl(key); delete MDEL[key]; saveDel(); return mtx("readwrite", function (st) { st.put(v, key); }); }
	function delClip(key, t) { delete MINE[key]; dropUrl(key); MDEL[key] = t || Date.now(); saveDel(); return mtx("readwrite", function (st) { st.delete(key); }); }
	function sndShown(it) { return !S.mute && it && ((it.cat === "animals" && (it.snd || it.sw || !!mineUrl(K.recKey(it.id, "snd")))) || (it.letter && it.snd && S.snd)); }
	// The full "say this card" sequence; a newer call cancels an older one
	function sayCard(it, opts) {
		opts = opts || {};
		stopAll(); var tk = token;
		if (K.isStory && K.isStory(it)) { var myPage = mineUrl(K.recKey(it.id, "say")); return myPage ? play(myPage, 1, 70000) : say(K.storyText(it, true), tk); }
		if (it.letter && it.snd) {   // Animal ABC: "B is for bear", then the bear
			var ms = mineUrl(K.recKey(it.id, "say"));
			return (opts.soundOnly ? Promise.resolve() : ms ? play(ms, 1, 70000) : say(K.speakText(it), tk)).then(function () { if (tk === token && S.snd) return play(mineUrl(K.recKey(it.an, "snd")) || K.soundFor(it), 1, 15000); });
		}
		var isAnimal = it.cat === "animals", mySay = mineUrl(K.recKey(it.id, "say")), mySnd = isAnimal ? mineUrl(K.recKey(it.id, "snd")) : "";
		var rec = isAnimal && (S.snd || opts.soundOnly) ? mySnd || (S.snd ? K.soundFor(it) : "") : "";
		var text = K.speakText(it, { count: S.count, soundWord: false });
		var p = opts.soundOnly ? Promise.resolve() : mySay ? play(mySay, 1, 70000) : say(text, tk);
		if (isAnimal) {
			p = p.then(function () {
				if (tk !== token) return;
				if (rec) return play(rec, 1, 15000);
				if (it.sw && (S.sw || opts.soundOnly)) return say(it.sw + "!", tk);
			}).then(function () {
				if (tk !== token || opts.soundOnly || opts.board || !rec || !S.sw || !it.sw || mySay || mySnd) return;
				return say("The " + it.word.toLowerCase() + " says " + it.sw.toLowerCase() + "!", tk);
			});
		}
		return p;
	}

	// ---------- deck ----------
	var pool = [], order = [], idx = 0, play_ = "learn", lastDir = 0;
	function rebuild(keepId) {
		boardIds = null; var st = curSet(); pool = K.deck(mode, cats(), { maxNum: S.maxNum, group: st && st[4] });
		order = K.orderFor(S, mode) === "order" ? pool.slice() : K.shuffle(pool);
		idx = keepId && order.indexOf(keepId) >= 0 ? order.indexOf(keepId) : 0;
	}
	function cur() { return K.BY_ID[order[idx]]; }

	var cardEl = $("kd-card"), picEl = $("kd-pic"), wordEl = $("kd-word"), subEl = $("kd-sub"), stage = $("kd-stage"), posEl = $("kd-pos");
	var bgN = 0;
	function paintBg() { bgN = (bgN + 1) % 8; stage.style.setProperty("--kd-cbg", "var(--kd-c" + bgN + ")"); }
	function render(speak) {
		var it = cur(); if (!it) return;
		paintBg();
		stage.classList.toggle("kd-qmode", play_ === "quiz" || play_ === "math" || play_ === "guess" || play_ === "board");
		stage.classList.toggle("kd-bmode", play_ === "board"); $("kd-board").hidden = play_ !== "board";
		if (play_ === "board") return renderBoard();
		if (play_ === "math") return renderMath(speak);
		if (play_ === "quiz" || play_ === "guess") return renderQuiz(speak);
		$("kd-qz").hidden = true; cardEl.hidden = false;
		picEl.innerHTML = picHtml(it);
		picEl.setAttribute("aria-label", "Say it again: " + it.word);
		var story = K.isStory && K.isStory(it);
		cardEl.classList.toggle("kd-story", !!story);
		if (story) {   // Bible story page: picture, the story's title, the page text, and the verse on the last page
			wordEl.textContent = it.word; wordEl.classList.remove("kd-hide");
			subEl.innerHTML = '<p class="kd-stext">' + esc(it.text) + "</p>" + (it.verse ? '<p class="kd-verse"><span>' + esc(it.verse) + "</span> <cite>" + esc(it.ref) + "</cite></p>" : "");
			posEl.textContent = "Page " + it.page + " of " + it.pages;
		} else {
			wordEl.textContent = K.label(it, S.lcase);
			wordEl.classList.toggle("kd-hide", !S.showWord);
			subEl.textContent = S.showWord ? K.subLabel(it) : "";
			posEl.textContent = (idx + 1) + " / " + order.length;
		}
		$("kd-snd").hidden = !sndShown(it);
		cardEl.classList.remove("kd-in", "kd-l", "kd-r"); void cardEl.offsetWidth;
		cardEl.classList.add(lastDir < 0 ? "kd-l" : lastDir > 0 ? "kd-r" : "kd-in");
		if (speak && S.auto && unlocked) sayCard(it);
		armAdv();
	}
	function go(d) { if (play_ === "board") return; if (play_ === "math") { lastDir = d; render(true); return; } if (!order.length) return; lastDir = d; idx = K.step(idx, d, order.length); if (d > 0 && idx === 0 && K.orderFor(S, mode) === "shuffle") { order = K.reshuffle(pool, order[order.length - 1]); } render(true); }
	function shuffleNow() { if (play_ === "board") { boardIds = K.reshuffle(boardIds || pool, ""); render(false); toast("Shuffled!"); return; } order = K.reshuffle(pool, order[idx]); idx = 0; lastDir = 0; render(true); toast("Shuffled!"); }

	// silent mode: no voice, no recordings (settings checkbox + the 🔊/🔇 button by Say it again)
	function muteUi() {
		root.classList.toggle("kd-muted", !!S.mute);
		var b = $("kd-mute"); if (b) { b.setAttribute("aria-pressed", S.mute ? "true" : "false"); b.innerHTML = S.mute ? '<span aria-hidden="true">🔇</span><span class="kd-tl">Sound off</span>' : '<span aria-hidden="true">🔊</span><span class="kd-tl">Sound on</span>'; }
		$("kd-say").hidden = !!S.mute;
		if (S.mute) stopAll();
		if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur());
	}
	// slideshow
	var advT;
	function armAdv() { clearTimeout(advT); if (S.adv && play_ === "learn" && $("kd-set").hidden) advT = setTimeout(function () { go(1); }, S.adv * 1000); }

	// ---------- sound board: every card of the set at once, tap one to hear it ----------
	var boardSig = "", boardIds = null;   // boardIds = the order after 🔀 Shuffle; until then dog, cat, cow ... first
	function renderBoard() {
		cardEl.hidden = true; $("kd-qz").hidden = true; posEl.textContent = "";
		var ids = boardIds || pool, sig = [ids.join(), S.pics, S.lcase].join("|"), box = $("kd-board");
		if (sig === boardSig) return; boardSig = sig;
		box.innerHTML = ids.map(function (id) {
			var it = K.BY_ID[id], h = picHtml(it).replace('decoding="async"', 'decoding="async" loading="lazy"');
			return '<button type="button" class="kd-tl2" data-id="' + esc(id) + '" aria-label="' + esc(it.letter ? it.letter.toUpperCase() + ": " + it.ex : it.word) + '"><span class="kd-tl2-p">' + (h.charAt(0) === "<" ? h : '<span class="kd-tl2-e">' + h + "</span>") + "</span>" +
				(it.letter ? '<b class="kd-tl2-l">' + esc(K.label(it, S.lcase)) + "</b>" : "") + '<span class="kd-tl2-w">' + esc(it.letter ? it.ex : K.label(it, S.lcase)) + "</span></button>";
		}).join("");
	}
	function tapTile(id) {
		var it = K.BY_ID[id], b = $("kd-board").querySelector('[data-id="' + id + '"]'); if (!it || !b) return;
		unlock(); idx = Math.max(0, order.indexOf(id)); 
		[].forEach.call($("kd-board").querySelectorAll(".is-on"), function (x) { x.classList.remove("is-on"); }); void b.offsetWidth; b.classList.add("is-on");
		var p = sayCard(it, { board: true, soundOnly: it.cat === "animals" && !S.bname }), tk = token;
		p.then(function () { if (tk === token) b.classList.remove("is-on"); });
	}
	$("kd-board").addEventListener("click", function (e) { var b = e.target.closest(".kd-tl2"); if (b && !swiped) tapTile(b.getAttribute("data-id")); });
	// ---------- quiz ("What's this?") and "Guess the sound" (plays only the recording) ----------
	var quiz = null;
	function renderQuiz(speak) {
		var it = cur();
		cardEl.hidden = true; $("kd-qz").hidden = false; $("kd-snd").hidden = true; $("kd-mq").hidden = true;
		var ids = K.quizChoices(it.id, pool, S.quizN);
		quiz = { ans: it.id, solved: false };
		var box = $("kd-choices"); box.innerHTML = ""; box.style.setProperty("--kd-n", ids.length); box.setAttribute("data-n", ids.length);
		ids.forEach(function (id) {
			var c = K.BY_ID[id], b = document.createElement("button");
			b.type = "button"; b.className = "kd-choice"; b.setAttribute("data-id", id); b.setAttribute("aria-label", c.cat === "letters" ? "Letter " + c.letter.toUpperCase() : c.word);
			b.innerHTML = choiceHtml(c);
			b.addEventListener("click", function () { pick(b, c); });
			box.appendChild(b);
		});
		$("kd-qq").textContent = play_ === "guess" ? "👂 " + K.GUESS : "🔊 " + K.findPrompt(it);
		if (play_ === "guess" && S.mute) posEl.textContent = "The sound is off: turn it on to play this game."; else
		posEl.textContent = "";
		if (speak && unlocked) askAgain();
	}
	// ---------- math ----------
	var mq = null, lastKey = "";
	function renderMath(speak) {
		cardEl.hidden = true; $("kd-qz").hidden = false; $("kd-snd").hidden = true;
		mq = (MODE.story ? K.bibleQ : K.mathQ)(S.age, null, lastKey, S.quizN); lastKey = mq.key; mq.solved = false;
		var pic = $("kd-mq"); pic.innerHTML = mq.parts.map(partHtml).join(""); pic.hidden = !mq.parts.length;
		pic.setAttribute("data-kind", mq.kind);
		var box = $("kd-choices"); box.innerHTML = ""; box.style.setProperty("--kd-n", mq.choices.length); box.setAttribute("data-n", mq.choices.length);
		box.setAttribute("data-kind", mq.kind);
		mq.choices.forEach(function (c, i) {
			var b = document.createElement("button");
			b.type = "button"; b.className = "kd-choice kd-mchoice"; b.setAttribute("aria-label", c.say);
			b.innerHTML = mchoiceHtml(c);
			b.addEventListener("click", function () { mpick(b, i); });
			box.appendChild(b);
		});
		$("kd-qq").textContent = "🔊 " + mq.text;
		$("kd-qq").setAttribute("aria-label", mq.say + " Tap to hear it again.");
		posEl.textContent = "";
		if (speak && unlocked) askAgain();
	}
	function mpick(btn, i) {
		if (!mq || mq.solved) return;
		unlocked = true;
		var c = mq.choices[i];
		if (i === mq.ans) {
			mq.solved = true; btn.classList.add("kd-yes");
			stars++; saveStars(); $("kd-stars").textContent = stars; burst();
			stopAll(); var tk = token;
			say(K.cheer() + " " + mq.right, tk).then(function () { return new Promise(function (r) { setTimeout(r, 600); }); }).then(function () { if (tk === token && play_ === "math") go(1); });
		} else {
			btn.classList.remove("kd-no"); void btn.offsetWidth; btn.classList.add("kd-no");
			stopAll(); say(c.no, token);
		}
	}
	function setAge(a, user) {
		S.age = a; save();
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.setAttribute("aria-selected", String(+b.getAttribute("data-age") === a)); });
		if (user) { unlock(); lastKey = ""; render(true); }
	}
	function askAgain() { if (play_ === "math") { if (mq) { stopAll(); say(mq.say, token); } return; } var it = cur(); stopAll(); var tk = token;
		if (play_ === "guess") { say(K.GUESS, tk).then(function () { if (tk === token) return play(mineUrl(K.recKey(it.id, "snd")) || K.soundFor(it), 1, 15000); }); return; }
		say(K.findPrompt(it), tk).then(function () { if (tk !== token || it.cat !== "animals" || !S.snd) return; var m = mineUrl(K.recKey(it.id, "snd")); if (m || it.snd) play(m || K.soundFor(it)); }); }
	function pick(btn, it) {
		if (!quiz || quiz.solved) return;
		unlocked = true;
		if (it.id === quiz.ans) {
			quiz.solved = true; btn.classList.add("kd-yes");
			stars++; saveStars(); $("kd-stars").textContent = stars; burst();
			stopAll(); var tk = token;
			say(K.praise(it), tk).then(function () { return new Promise(function (r) { setTimeout(r, 500); }); }).then(function () { if (tk === token && (play_ === "quiz" || play_ === "guess")) go(1); });
		} else {
			btn.classList.remove("kd-no"); void btn.offsetWidth; btn.classList.add("kd-no");
			stopAll(); say(K.gentle(it), token);
		}
	}
	function burst() {
		var b = $("kd-burst"), s = ["⭐", "🌟", "✨", "🎉", "💛", "🎈"];
		b.innerHTML = "";
		for (var i = 0; i < 14; i++) {
			var e = document.createElement("span"), a = Math.random() * Math.PI * 2, r = 120 + Math.random() * 180;
			e.textContent = s[i % s.length]; e.style.setProperty("--x", Math.round(Math.cos(a) * r) + "px"); e.style.setProperty("--y", Math.round(Math.sin(a) * r) + "px"); e.style.setProperty("--r", Math.round(Math.random() * 360 - 180) + "deg");
			b.appendChild(e);
		}
		setTimeout(function () { b.innerHTML = ""; }, 1300);
	}
	// Bible page: "Read a story" = the story cards; "Quiz" = the age-based Bible questions (the math page's question engine)
	function bibleTab(p, user) {
		var q = p === "quiz";
		play_ = q ? "math" : "learn"; stopAll(); clearTimeout(advT);
		$("kd-m-learn").setAttribute("aria-selected", String(!q)); $("kd-m-quiz").setAttribute("aria-selected", String(q));
		$("kd-ages").hidden = !q; $("kd-score").hidden = !q; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = q ? '<span aria-hidden="true">🔊</span> Ask again' : '<span aria-hidden="true">🔊</span> Read it again';
		$("kd-shuf").hidden = true; $("kd-back").hidden = q; $("kd-prev").hidden = q; $("kd-list").hidden = q;
		$("kd-fwd").innerHTML = q ? 'New one <span aria-hidden="true">▶</span>' : 'Next <span aria-hidden="true">▶</span>';
		if (q) lastKey = "";
		if (user) unlock(); render(true);
	}
	function setPlay(p, user) {
		if (MODE.story) return bibleTab(p, user);
		if (p === "guess" && !canGuess()) p = "learn";
		var q = p === "quiz" || p === "guess", bd = p === "board";
		play_ = p; stopAll(); clearTimeout(advT);
		["board", "learn", "quiz", "guess"].forEach(function (x) { $("kd-m-" + x).setAttribute("aria-selected", String(x === p)); });
		if (user && K.SETS[mode]) { S.view[mode] = p; save(); }
		$("kd-back").hidden = bd; $("kd-fwd").hidden = bd; $("kd-list").hidden = bd; $("kd-say").classList.toggle("kd-off", bd);
		$("kd-score").hidden = !q; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = q ? '<span aria-hidden="true">🔊</span> Ask again' : '<span aria-hidden="true">🔊</span> Say it again';
		$("kd-shuf").hidden = q || (bd && curSet()[3][0] !== "animals");
		if (bd) $("kd-snd").hidden = true;
		if (user) unlock(); render(true);
		if (bd) startBtn.hidden = true; else startBtn.hidden = false;
	}
	function canGuess() { return !!K.SETS[mode] && cats()[0] === "animals"; }
	// the row of groups (All, Farm, Wild ... / Things, Animals)
	function setsUi() {
		var L = K.SETS[mode], box = $("kd-sets"); if (!L) return;
		box.hidden = false; $("kd-m-board").hidden = false; $("kd-m-guess").hidden = !canGuess();
		var c = curSet();
		box.innerHTML = L.map(function (s) { return '<button type="button" data-set="' + s[0] + '" aria-pressed="' + (s === c) + '"><span aria-hidden="true">' + s[2] + "</span> " + esc(s[1]) + "</button>"; }).join("");
		var on = box.querySelector('[aria-pressed="true"]'); if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.offsetLeft - 40;
		$("kd-m-board").innerHTML = '<span aria-hidden="true">' + (c[3][0] === "animals" ? "🎹</span> Sound board" : "🔤</span> Alphabet board");
	}
	$("kd-sets").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		S.set[mode] = b.getAttribute("data-set"); save(); rebuild(); setsUi(); setPlay(play_, true);
		var n = $("kd-sets").querySelector('[aria-pressed="true"]'); if (n) n.focus({ preventScroll: true });
	});

	// ---------- start: browsers only speak after the first tap ----------
	var startBtn = document.createElement("button");
	startBtn.type = "button"; startBtn.className = "kd-big kd-big--go kd-start"; startBtn.innerHTML = '<span aria-hidden="true">▶</span> Tap to start';
	startBtn.style.cssText = "position:absolute;left:50%;bottom:2.2em;transform:translateX(-50%);z-index:4;font-size:1.4em;box-shadow:var(--kd-shadow)";
	stage.appendChild(startBtn);
	function unlock() { if (unlocked) return; unlocked = true; startBtn.remove(); }
	startBtn.addEventListener("click", function (e) { e.stopPropagation(); unlock(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); stage.focus({ preventScroll: true }); });

	// ---------- buttons, swipe, keys ----------
	var swiped = false;
	picEl.addEventListener("click", function () { if (swiped) return; unlock(); picEl.classList.remove("kd-wig"); void picEl.offsetWidth; picEl.classList.add("kd-wig"); sayCard(cur()); armAdv(); });
	wordEl.addEventListener("click", function () { unlock(); sayCard(cur()); });
	$("kd-prev").addEventListener("click", function () { unlock(); go(-1); });
	$("kd-next").addEventListener("click", function () { unlock(); go(1); });
	$("kd-back").addEventListener("click", function () { unlock(); go(-1); });
	$("kd-fwd").addEventListener("click", function () { unlock(); go(1); });
	$("kd-shuf").addEventListener("click", function () { unlock(); shuffleNow(); });
	// Real photos or cartoon (emoji) pictures for the animals: toolbar button + Grown-ups setting
	function picsUi() { var b = $("kd-pics"); if (!b) return; var ph = S.pics === "photo"; b.setAttribute("aria-pressed", ph ? "true" : "false"); b.querySelector(".kd-tl").textContent = ph ? "Real photos" : "Cartoon"; b.firstElementChild.textContent = ph ? "📷" : "🐶"; b.hidden = !(MODE.cats.indexOf("numbers") >= 0 || K.ITEMS.some(function (it) { return it.ph && MODE.cats.indexOf(it.cat) >= 0; })); }
	if ($("kd-pics")) $("kd-pics").addEventListener("click", function () { S.pics = S.pics === "photo" ? "cartoon" : "photo"; save(); picsUi(); render(false); var o = $("kd-o-pics"); if (o) [].forEach.call(o.children, function (c) { c.setAttribute("aria-checked", c.getAttribute("data-v") === S.pics ? "true" : "false"); }); toast(S.pics === "photo" ? "Real photos" : "Cartoon pictures"); });
	$("kd-mute").addEventListener("click", function () { S.mute = !S.mute; save(); var c = $("kd-o-mute"); if (c) c.checked = S.mute; muteUi(); toast(S.mute ? "Sound off" : "Sound on"); });
	$("kd-say").addEventListener("click", function () { unlock(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); armAdv(); });
	$("kd-qq").addEventListener("click", function () { unlock(); askAgain(); });
	$("kd-snd").addEventListener("click", function () { unlock(); sayCard(cur(), { soundOnly: true }); armAdv(); });
	$("kd-m-learn").addEventListener("click", function () { setPlay("learn", true); });
	["board", "guess"].forEach(function (x) { $("kd-m-" + x).addEventListener("click", function () { setPlay(x, true); }); });
	$("kd-m-quiz").addEventListener("click", function () { setPlay("quiz", true); });
	var sx = 0, sy = 0, sid = null;
	stage.addEventListener("pointerdown", function (e) { sid = e.pointerId; sx = e.clientX; sy = e.clientY; swiped = false; });
	stage.addEventListener("pointerup", function (e) {
		if (e.pointerId !== sid) return; sid = null;
		var dx = e.clientX - sx, dy = e.clientY - sy;
		if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped = true; unlock(); go(dx < 0 ? 1 : -1); setTimeout(function () { swiped = false; }, 50); }
	});
	stage.addEventListener("pointercancel", function () { sid = null; });
	stage.addEventListener("contextmenu", function (e) { if (kiosk) e.preventDefault(); });


	// ---------- "All cards": a searchable picture list of the deck; tap one to jump to it ----------
	var lstEl = $("kd-lst"), lstQ = $("kd-lst-q"), lstGrid = $("kd-lst-grid"), lstFocus = null;
	function catName(c) { for (var i = 0; i < K.CATS.length; i++) if (K.CATS[i].id === c) return K.CATS[i].icon + " " + K.CATS[i].name; return c; }
	function fold(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	function lstText(it) { return fold([it.word, it.letter, it.ex, it.nw, it.n, it.sw, it.text, it.verse, it.ref, catName(it.cat)].join(" ")); }
	function lstItems() {
		var ids = pool.slice(), byCat = {};
		ids.forEach(function (id) { var it = K.BY_ID[id]; (byCat[it.cat] = byCat[it.cat] || []).push(it); });
		return Object.keys(byCat).map(function (c) {
			var a = byCat[c]; if (c !== "letters" && c !== "anabc" && c !== "numbers" && !MODE.story) a.sort(function (x, y) { return x.word.localeCompare(y.word); });
			return { cat: c, items: a };
		});
	}
	function lstPic(it) { if (it.cat === "numbers") return '<span class="kd-lst-e">' + cpic(it.cp) + "</span>"; var h = picHtml(it); return h.charAt(0) === "<" ? h.replace('decoding="async"', 'decoding="async" loading="lazy"') : '<span class="kd-lst-e">' + h + "</span>"; }
	function renderList() {
		var q = fold(lstQ.value).trim().split(/\s+/).filter(Boolean), groups = lstItems(), html = "", n = 0, tot = 0, curId = order[idx];
		groups.forEach(function (g) {
			var hits = g.items.filter(function (it) { tot++; var t = lstText(it); return q.every(function (w) { return t.indexOf(w) >= 0; }); });
			if (!hits.length) return;
			if (groups.length > 1) html += '<h3 class="kd-lst-h">' + esc(catName(g.cat)) + "</h3>";
			html += '<div class="kd-lst-row">';
			hits.forEach(function (it) {
				n++;
				var sub = K.subLabel(it);
				html += '<button type="button" class="kd-lst-it' + (it.id === curId ? " is-cur" : "") + '" data-id="' + esc(it.id) + '"><span class="kd-lst-pic">' + lstPic(it) + '</span><span class="kd-lst-w">' + esc(K.label(it, S.lcase)) + "</span>" + (sub ? '<span class="kd-lst-s">' + esc(sub) + "</span>" : "") + "</button>";
			});
			html += "</div>";
		});
		lstGrid.innerHTML = html || '<p class="kd-small">No card matches "' + esc(lstQ.value) + '".</p>';
		$("kd-lst-n").textContent = q.length ? n + " of " + tot : tot + " cards";
	}
	function openList() {
		clearTimeout(advT); stopAll(); lstFocus = document.activeElement;
		lstQ.value = ""; renderList(); lstEl.hidden = false;
		var c = lstGrid.querySelector(".is-cur"); if (c) c.scrollIntoView({ block: "center" });
		if (!matchMedia("(pointer: coarse)").matches) lstQ.focus({ preventScroll: true });
	}
	function closeList(back) { if (lstEl.hidden) return; lstEl.hidden = true; if (back && lstFocus && lstFocus.focus) lstFocus.focus({ preventScroll: true }); armAdv(); }
	$("kd-list").addEventListener("click", function () { unlock(); openList(); });
	$("kd-lst-x").addEventListener("click", function () { closeList(true); });
	lstEl.addEventListener("click", function (e) { if (e.target === lstEl) closeList(true); });
	lstQ.addEventListener("input", renderList);
	lstQ.addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = lstGrid.querySelector(".kd-lst-it"); if (b) { e.preventDefault(); b.click(); } } });
	lstGrid.addEventListener("click", function (e) {
		var b = e.target.closest(".kd-lst-it"); if (!b) return;
		var id = b.getAttribute("data-id"), i = order.indexOf(id); if (i < 0) return;
		closeList(false);
		if (play_ === "quiz" || play_ === "guess") setPlay("learn");
		idx = i; lastDir = 0; render(true); stage.focus({ preventScroll: true });
	});

	// ---------- print flash cards ----------
	var prt = $("kd-prt"), P = { what: "all", n: 6, two: "1", pics: "" }, prtBox = null;
	$("kd-print").hidden = !!MODE.math || !!MODE.story || !!window.Capacitor || !window.print;
	function cell(c, tag) {
		if (!c) return '<div class="kp-c kp-c--no"></div>';
		var it = K.BY_ID[c.id], keep = S.pics, h; S.pics = P.pics; h = picHtml(it); S.pics = keep;
		var word = it.letter ? '<b class="kp-L">' + esc(it.letter.toUpperCase() + it.letter) + '</b><span class="kp-w">' + esc(it.ex) + "</span>" : it.cat === "numbers" ? '<b class="kp-L">' + it.n + '</b><span class="kp-w">' + esc(K.subLabel(it) || it.nw || "") + "</span>" : '<span class="kp-w kp-w--big">' + esc(K.label(it, S.lcase)) + "</span>";
		var pic = '<span class="kp-p' + (h.charAt(0) === "<" ? "" : " kp-p--e") + '">' + h + "</span>";
		return '<div class="kp-c">' + (P.two === "2" ? (c.back ? '<span class="kp-back">' + word + "</span>" : pic) : pic + word) + "</div>";
	}
	function prtSheets() { return K.sheets(P.what === "one" && cur() ? [cur().id] : pool.slice(), P.n, P.two === "2"); }
	function sheetHtml(s) { var g = K.PRINT[P.n]; return '<div class="kp-s kp-n' + P.n + (P.two === "2" ? " kp-two" : "") + '" style="grid-template-columns:repeat(' + g[0] + ",1fr);grid-template-rows:repeat(" + g[1] + ',1fr)">' + s.map(cell).join("") + "</div>"; }
	function prtUi() {
		seg2("kd-p-what", "what"); seg2("kd-p-n", "n", true); seg2("kd-p-pics", "pics"); seg2("kd-p-two", "two");
		var sh = prtSheets(), nc = P.what === "one" ? 1 : pool.length, st = curSet();
		$("kd-p-note").textContent = (st ? st[1] + ": " : "") + nc + (nc === 1 ? " card, " : " cards, ") + sh.length + (sh.length === 1 ? " page. " : " pages. ") + (P.two === "2" ? "Print on both sides, flipped on the long edge, so each word lands behind its picture." : "Cut along the dashed lines. Thick paper makes better cards.") + (nc > 60 ? " That is a lot of paper: pick fewer categories in the Grown-ups settings first if you like." : "");
		$("kd-p-prev").innerHTML = sh.slice(0, P.two === "2" ? 2 : 1).map(sheetHtml).join("");
	}
	function seg2(id, key, num) { seg(id, P[key], function (v) { P[key] = num ? +v : v; }); var b = $(id); if (!b.__p) { b.__p = 1; b.addEventListener("click", prtUi); } }
	function openPrt() { stopAll(); clearTimeout(advT); if (!P.pics) P.pics = S.pics; prt.hidden = false; prtUi(); $("kd-prt-x").focus(); }
	function closePrt() { prt.hidden = true; $("kd-print").focus({ preventScroll: true }); armAdv(); }
	$("kd-print").addEventListener("click", openPrt); $("kd-prt-x").addEventListener("click", closePrt);
	prt.addEventListener("click", function (e) { if (e.target === prt) closePrt(); });
	$("kd-p-go").addEventListener("click", function () {
		if (!prtBox) { prtBox = document.createElement("div"); prtBox.id = "kd-paper"; document.body.appendChild(prtBox); }
		prtBox.innerHTML = prtSheets().map(sheetHtml).join("");
		$("kd-p-note").textContent = "Getting the pictures ready…";
		var im = [].slice.call(prtBox.querySelectorAll("img"));
		Promise.race([Promise.all(im.map(function (x) { return x.complete ? 0 : new Promise(function (r) { x.onload = x.onerror = r; }); })), new Promise(function (r) { setTimeout(r, 15000); })]).then(function () {
			document.documentElement.classList.add("kd-printing"); prtUi();
			try { window.print(); } catch (e) {}
		});
	});
	window.addEventListener("afterprint", function () { document.documentElement.classList.remove("kd-printing"); if (prtBox) prtBox.innerHTML = ""; });

	document.addEventListener("keydown", function (e) {
		if (!prt.hidden) { if (e.key === "Escape") { e.preventDefault(); closePrt(); } return; }
		if (!$("kd-set").hidden) { if (e.key === "Escape") { e.preventDefault(); closeSet(); } return; }
		if (!lstEl.hidden) { if (e.key === "Escape") { e.preventDefault(); closeList(true); } return; }
		var t = e.target, tag = t && t.tagName;
		if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || (t && t.isContentEditable)) return;
		var inStage = kiosk || $("kd-wrap").contains(t);
		if (!inStage) return;
		if (e.ctrlKey || e.metaKey || e.altKey) { if (kiosk) hint("Grown-ups: hold ✕ for 2 seconds to leave."); return; }
		var k = e.key;
		if (k === "Escape") { if (kiosk) { e.preventDefault(); hint("Grown-ups: hold ✕ for 2 seconds to leave."); } return; }
		if (k === "Tab") { if (kiosk) { /* keep focus inside the kiosk */ var f = Array.prototype.slice.call($("kd-wrap").querySelectorAll("button:not([hidden])")).filter(function (b) { return b.offsetParent; }); if (f.length && !$("kd-wrap").contains(document.activeElement)) { e.preventDefault(); f[0].focus(); } } return; }
		if (e.target && tag === "BUTTON" && (k === "Enter" || k === " ") && !t.classList.contains("kd-stage")) return;   // a focused button handles its own key
		if (play_ === "board") {   // arrows move from tile to tile, a letter plays its card
			var bl = [].slice.call($("kd-board").children), at = bl.indexOf(document.activeElement), cols = getComputedStyle($("kd-board")).gridTemplateColumns.split(" ").length, mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[k];
			if (mv) { e.preventDefault(); var to = bl[at < 0 ? 0 : Math.max(0, Math.min(bl.length - 1, at + mv))]; if (to) to.focus(); }
			else if (k.length === 1 && k !== " ") { var kid = K.keyToId(k, pool); if (kid) { e.preventDefault(); tapTile(kid); } }
			return;
		}
		unlock();
		if ((play_ === "quiz" || play_ === "guess" || play_ === "math") && /^[1-4]$/.test(k)) { var bs = $("kd-choices").children; if (bs[+k - 1]) bs[+k - 1].click(); e.preventDefault(); return; }
		if (k === "ArrowRight" || k === "PageDown" || k === "Enter") { e.preventDefault(); go(1); return; }
		if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace") { e.preventDefault(); go(-1); return; }
		if (k === " " || k === "ArrowUp" || k === "ArrowDown") { e.preventDefault(); if (play_ === "quiz" || play_ === "guess" || play_ === "math") askAgain(); else sayCard(cur()); return; }
		if (k.length === 1 && play_ === "math") return;
		if (k.length === 1) {   // a typed letter / digit jumps to that card; any other key just shows the next card (keyboard bashing is part of the fun)
			e.preventDefault();
			var id = play_ === "learn" ? K.keyToId(k, order) : "";
			if (id) { idx = order.indexOf(id); lastDir = 0; render(true); } else if (play_ === "learn") go(1);
		}
	});

	var hintT;
	function hint(msg) { var h = $("kd-hint"); h.textContent = msg; toast(msg); clearTimeout(hintT); hintT = setTimeout(function () { h.textContent = ""; }, 4000); }

	// ---------- hold-to-press (parent gate) ----------
	function holdBtn(btn, cb) {
		var t = null, fired = false;
		function start(e) { if (t) return; fired = false; btn.classList.add("kd-holding"); t = setTimeout(function () { t = null; fired = true; btn.classList.remove("kd-holding"); if (navigator.vibrate) try { navigator.vibrate(30); } catch (x) {} cb(); }, 2000); if (e && e.cancelable && e.type === "pointerdown") e.preventDefault(); }
		function stop() { if (t) { clearTimeout(t); t = null; btn.classList.remove("kd-holding"); if (!fired) hint("Grown-ups: keep holding for 2 seconds."); } }
		btn.addEventListener("pointerdown", start);
		["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { btn.addEventListener(ev, stop); });
		btn.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); } });
		btn.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") stop(); });
		btn.addEventListener("click", function (e) { e.preventDefault(); });
		btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	}

	// ---------- kiosk: Fill window / Full screen ----------
	var kiosk = false, pushed = false, wrap = $("kd-wrap");
	function onBefore(e) { e.preventDefault(); e.returnValue = ""; return ""; }
	function onPop() { if (kiosk) { history.pushState({ kd: 1 }, ""); hint("Grown-ups: hold ✕ for 2 seconds to leave."); } }
	function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement; }
	function enterKiosk(fs) {
		closeSet(true);
		if (!kiosk) {
			kiosk = true; wrap.classList.add("kd-on"); document.documentElement.classList.add("kd-lock");
			$("kd-exit").hidden = false;
			window.addEventListener("beforeunload", onBefore);
			try { history.pushState({ kd: 1 }, ""); pushed = true; } catch (e) {}
			window.addEventListener("popstate", onPop);
		}
		if (fs) {
			var r = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
			if (r) { try { var p = r.call(wrap); if (p && p.catch) p.catch(function () { hint("Full screen isn't allowed here; the page fills the window instead."); }); } catch (e) {} }
			else hint("This browser has no full screen for pages; the page fills the window instead.");
		}
		unlock(); stage.focus({ preventScroll: true }); render(false);
	}
	function exitKiosk() {
		if (!kiosk) return;
		kiosk = false; wrap.classList.remove("kd-on"); document.documentElement.classList.remove("kd-lock");
		$("kd-exit").hidden = true;
		window.removeEventListener("beforeunload", onBefore); window.removeEventListener("popstate", onPop);
		if (fsEl()) { var x = document.exitFullscreen || document.webkitExitFullscreen; if (x) try { x.call(document); } catch (e) {} }
		if (pushed) { pushed = false; try { history.back(); } catch (e) {} }
		render(false);
	}
	function onFsChange() { if (kiosk && !fsEl()) hint("Full screen closed; the cards still fill the window. Hold ✕ for 2 seconds to leave."); }
	document.addEventListener("fullscreenchange", onFsChange); document.addEventListener("webkitfullscreenchange", onFsChange);
	$("kd-fill").addEventListener("click", function () { enterKiosk(false); });
	$("kd-fs").addEventListener("click", function () { enterKiosk(true); });
	holdBtn($("kd-exit"), exitKiosk);

	// ---------- settings ----------
	var setEl = $("kd-set");
	holdBtn($("kd-gear"), openSet);
	function seg(id, val, cb) {
		var box = $(id); box.__cb = cb;
		Array.prototype.forEach.call(box.children, function (b) { b.setAttribute("aria-checked", String(b.getAttribute("data-v") === String(val))); });
		if (!box.__w) { box.__w = 1; box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; box.__cb(b.getAttribute("data-v")); if (!setEl.hidden) syncSet(); }); }
	}
	function chk(id, key, after) { var c = $(id); c.checked = !!S[key]; if (!c.__w) { c.__w = 1; c.addEventListener("change", function () { S[key] = c.checked; save(); if (after) after(); }); } }
	function syncSet() {
		var allowed = MODE.cats, on = cats();
		$("kd-sec-cats").hidden = allowed.length < 2 || !!K.SETS[mode];
		var box = $("kd-cats"); box.innerHTML = "";
		allowed.forEach(function (cid) {
			var c = K.CATS.filter(function (x) { return x.id === cid; })[0];
			var n = K.deck(mode, [cid], { maxNum: S.maxNum }).length;
			var b = document.createElement("button"); b.type = "button"; b.className = "kd-cat"; b.setAttribute("aria-pressed", String(on.indexOf(cid) >= 0));
			b.innerHTML = '<span aria-hidden="true">' + c.icon + "</span>" + esc(c.name) + " <small>" + n + "</small>";
			b.addEventListener("click", function () {
				var list = cats().slice(), i = list.indexOf(cid);
				if (i >= 0) { if (list.length === 1) { toast("Keep at least one."); return; } list.splice(i, 1); } else list.push(cid);
				S.cats[mode] = list; save(); rebuild(order[idx]); syncSet(); render(false);
			});
			box.appendChild(b);
		});
		$("kd-count").textContent = pool.length + " cards";
		var hasNum = on.indexOf("numbers") >= 0, hasAnimals = on.indexOf("animals") >= 0 || on.indexOf("anabc") >= 0;
		$("kd-row-bname").hidden = !K.SETS[mode];
		$("kd-row-num").hidden = !hasNum; $("kd-row-count").hidden = !hasNum; $("kd-sec-snd").hidden = !hasAnimals;
		$("kd-row-case").hidden = mode === "numbers" || !!MODE.math || !!MODE.story;
		if (MODE.story) { $("kd-o-order").parentNode.hidden = true; $("kd-o-word").parentNode.hidden = true; $("kd-count").textContent = pool.length / 4 + " stories, " + pool.length + " pages"; }
		if (MODE.math) { $("kd-row-num").hidden = true; $("kd-row-count").hidden = true; }
		chk("kd-o-word", "showWord", function () { render(false); });
		chk("kd-o-count", "count"); chk("kd-o-mute", "mute", muteUi); chk("kd-o-snd", "snd"); chk("kd-o-sw", "sw"); chk("kd-o-bname", "bname"); chk("kd-o-auto", "auto");
		seg("kd-o-case", S.lcase, function (v) { S.lcase = v; save(); render(false); });
		seg("kd-o-order", K.orderFor(S, mode), function (v) { S.ord[mode] = v; save(); rebuild(order[idx]); render(false); });
		seg("kd-o-num", S.maxNum, function (v) { S.maxNum = +v; save(); rebuild(order[idx]); render(false); });
		seg("kd-o-adv", S.adv, function (v) { S.adv = +v; save(); });
		seg("kd-o-qn", S.quizN, function (v) { S.quizN = +v; save(); if (play_ === "quiz" || play_ === "guess") render(false); });
		seg("kd-o-pics", S.pics, function (v) { S.pics = v; save(); picsUi(); render(false); });
		seg("kd-o-theme", S.theme, function (v) { S.theme = v; save(); root.setAttribute("data-theme", v); });
		seg("kd-o-style", S.style, function (v) { var st = K.STYLES[v]; if (!st) return; S.style = v; S.rate = st.rate; S.pitch = st.pitch; save(); stopAll(); unlock(); say("Hello! Look, a cow. Moo!", token); });
		aiUi(); mineUi();
		$("kd-rate").value = S.rate; rateOut();
		$("kd-pitch").value = S.pitch; $("kd-pitch-v").textContent = S.pitch.toFixed(2);
		fillVoices();
	}
	// ABC page: the case buttons read Aa / A / a / Aa; other pages Cat / CAT / cat / Cat
	function caseLabels() {
		var b = $("kd-o-case").children;
		if (mode === "abc") { b[0].textContent = "Aa"; b[1].textContent = "A"; b[2].textContent = "a"; b[3].hidden = true; }
	}
	var lastFocus = null;
	function openSet() {
		lastFocus = document.activeElement; stopAll(); clearTimeout(advT);
		syncSet(); setEl.hidden = false; $("kd-set-x").focus();
	}
	function closeSet(quiet) { if (setEl.hidden) return; stopRec(); setEl.hidden = true; if (!quiet) { render(false); if (lastFocus && lastFocus.focus) lastFocus.focus(); } armAdv(); }
	$("kd-set-x").addEventListener("click", function () { closeSet(); });
	$("kd-set-done").addEventListener("click", function () { closeSet(); });
	setEl.addEventListener("click", function (e) { if (e.target === setEl) closeSet(); });
	function rateOut() { $("kd-rate-v").textContent = (S.ai ? aiRate() : S.rate).toFixed(2) + "×"; }
	$("kd-rate").addEventListener("input", function () { S.rate = +this.value; rateOut(); save(); });
	// Voice: one of the natural AI voices or the device's own voices
	function aiNote() {
		var n = $("kd-vnote"); if (!n || !S.ai) return;
		n.textContent = "Natural AI voices (Kokoro, the voice engine of MES Narration): every card, question and cheer is a ready-made recording, so it plays at once and works on any phone. " +
			(S.ailive ? (live ? "The AI voice engine is ready in this browser for math questions and other new sentences." : "Math questions and other new sentences use the AI voice once its engine has downloaded (92 MB, once).") : "Math questions and other new sentences use this device's voice.");
	}
	function aiUi() {
		var box = $("kd-o-ai"); if (!box) return;
		if (!box.children.length) {
			K.AI_VOICES.concat([["", "This device", "its own voices"]]).forEach(function (v) {
				var b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("data-v", v[0]);
				b.innerHTML = '<span aria-hidden="true">' + (v[0] ? "🌟" : "📱") + "</span> " + esc(v[1]) + " <small>" + esc(v[2]) + "</small>"; box.appendChild(b);
			});
		}
		seg("kd-o-ai", S.ai, function (v) { S.ai = v; save(); stopAll(); unlock(); aiUi(); rateOut(); var tk = token; (v ? aiIndex(v) : Promise.resolve()).then(function () { if (tk === token) say("Hello! Look, a cow. Moo!", tk); }); });
		chk("kd-o-ailive", "ailive", function () { if (S.ailive) liveLoad(); aiNote(); });
		[].forEach.call(root.querySelectorAll(".kd-devonly"), function (el) { el.hidden = !!S.ai; });
		$("kd-row-ailive").hidden = !S.ai;
		if (S.ai) aiNote(); else { vsig = ""; fillVoices(); }
	}
	$("kd-pitch").addEventListener("input", function () { S.pitch = +this.value; $("kd-pitch-v").textContent = S.pitch.toFixed(2); save(); });
	$("kd-rate").addEventListener("change", function () { stopAll(); say("Hello! Let's play.", token); });
	$("kd-pitch").addEventListener("change", function () { stopAll(); say("Hello! Let's play.", token); });
	$("kd-test").addEventListener("click", function () { unlock(); sayCard(cur()); });
	$("kd-vreset").addEventListener("click", function () { var st = style(); S.rate = S.ai ? K.DEFAULTS.rate : st.rate; S.pitch = st.pitch; save(); syncSet(); });
	// voice style buttons, from K.STYLES
	(function () { var box = $("kd-o-style"); if (!box) return; Object.keys(K.STYLES).forEach(function (k) { var st = K.STYLES[k], b = document.createElement("button"); b.type = "button"; b.setAttribute("data-v", k); b.setAttribute("role", "radio"); b.innerHTML = '<span aria-hidden="true">' + st.icon + "</span> " + esc(st.name); box.appendChild(b); }); })();
	$("kd-s-fill").addEventListener("click", function () { enterKiosk(false); });
	$("kd-s-fs").addEventListener("click", function () { enterKiosk(true); });
	$("kd-s-stars").addEventListener("click", function () { stars = 0; saveStars(); $("kd-stars").textContent = "0"; toast("Stars reset."); });

	// voice list: English and the browser's language first; the shared searchable picker (main_js/voice-picker.js) makes it searchable
	var vsel = $("kd-voice"), vsig = "";
	function fillVoices() {
		if (!vsel) return;
		if (!synth) { $("kd-vnote").textContent = "This browser can't speak, so the cards are silent. Animal recordings still play."; vsel.disabled = true; return; }
		var sig = voices.map(vKey).join(",") + "#" + S.voice + "#" + Object.keys(bad).join(",");
		if (sig === vsig) return; vsig = sig;
		var bl = (navigator.language || "en").toLowerCase().split("-")[0];
		var groups = { top: [], en: [], other: [] };
		voices.forEach(function (v) { var b = (v.lang || "").toLowerCase().split(/[-_]/)[0]; (b === bl && bl !== "en" ? groups.top : b === "en" ? groups.en : groups.other).push(v); });
		var auto = autoVoice();
		vsel.innerHTML = "";
		var o = document.createElement("option"); o.value = ""; o.textContent = "Automatic" + (auto ? " (" + auto.name + ")" : ""); vsel.appendChild(o);
		[["top", "Your language"], ["en", "English"], ["other", "Other languages"]].forEach(function (g) {
			if (!groups[g[0]].length) return;
			var og = document.createElement("optgroup"); og.label = g[1];
			groups[g[0]].sort(function (a, b) { return a.lang === b.lang ? a.name.localeCompare(b.name) : a.lang.localeCompare(b.lang); }).forEach(function (v) {
				var op = document.createElement("option"); op.value = vKey(v); op.textContent = (bad[vKey(v)] ? "⚠ " : "") + v.name + " (" + v.lang + ")" + (v.localService ? "" : " · online") + (bad[vKey(v)] ? " · didn't speak here" : ""); og.appendChild(op);
			});
			vsel.appendChild(og);
		});
		vsel.value = S.voice; if (vsel.value !== S.voice) vsel.value = "";
		if (!S.ai) $("kd-vnote").textContent = voices.length ? voices.length + " voices on this device. Automatic picks the most natural one it finds (voices named Natural, Premium, Enhanced or Google sound best; on an iPhone, iPad or Mac you can download more under Settings > Accessibility > Spoken Content > Voices). The voice is your device's own: nothing is sent anywhere." : "Loading voices…";
	}
	if (vsel) vsel.addEventListener("change", function () { S.voice = vsel.value; if (bad[S.voice]) { delete bad[S.voice]; saveBad(); } save(); vsig = ""; stopAll(); unlock(); say("Hello! This is " + (cur() ? cur().word.toLowerCase() : "a cat") + ".", token); });
	if (window.MESVoicePicker && vsel) window.MESVoicePicker.enhance(vsel, { sample: "Hello! Look, a cow. Moo!" });
	if (synth) { loadVoices(); try { synth.addEventListener("voiceschanged", loadVoices); } catch (e) { synth.onvoiceschanged = loadVoices; } setTimeout(loadVoices, 600); }


	// ---------- my own voice: the Grown-ups list (record / play / delete per card), backup file, cloud file ----------
	var recNow = null, minePainted = false;
	function fmtS(ms) { return (ms / 1000).toFixed(1).replace(/\.0$/, "") + " s"; }
	function mineNote(t) { var n = $("kd-mine-note"); if (n) n.textContent = t || ""; }
	function mineRows() {
		var q = fold($("kd-mine-q").value).trim().split(/\s+/).filter(Boolean), out = [];
		var curId = order[idx];
		pool.forEach(function (id) { var it = K.BY_ID[id], t = lstText(it); if (q.every(function (w) { return t.indexOf(w) >= 0; })) out.push(it); });
		out.sort(function (a, b) { return (b.id === curId) - (a.id === curId); });   // the card on screen first
		return out;
	}
	function recCtl(it, kind) {
		var key = K.recKey(it.id, kind), c = MINE[key], on = recNow && recNow.key === key;
		var lab = kind === "snd" ? "Sound" : it.story ? "Page" : "Word";
		return '<span class="kd-mine-k" data-key="' + esc(key) + '"><span class="kd-mine-l">' + lab + "</span>" +
			'<button type="button" class="kd-mbtn kd-mbtn--rec' + (on ? " is-on" : "") + '" data-a="rec" aria-label="' + (on ? "Stop recording" : "Record") + " " + esc(lab.toLowerCase() + ": " + it.word) + '">' + (on ? "■ Stop" : "● Record") + "</button>" +
			(c ? '<button type="button" class="kd-mbtn" data-a="play" aria-label="Play my recording">▶ ' + esc(fmtS(c.ms || 0)) + '</button><button type="button" class="kd-mbtn kd-mbtn--x" data-a="del" aria-label="Delete my recording">✕</button>' : "") + "</span>";
	}
	function paintMine() {
		var box = $("kd-mine-list"); if (!box) return;
		var rows = mineRows(), html = "", n = Object.keys(MINE).length;
		rows.slice(0, 200).forEach(function (it) {
			html += '<div class="kd-mine-row' + (it.id === order[idx] ? " is-cur" : "") + '"><span class="kd-mine-pic">' + lstPic(it) + '</span><span class="kd-mine-w">' + esc(it.story ? it.word + " · page " + it.page : K.label(it, S.lcase)) + "</span>" +
				'<span class="kd-mine-c">' + recCtl(it, "say") + (it.cat === "animals" ? recCtl(it, "snd") : "") + "</span></div>";
		});
		box.innerHTML = html || '<p class="kd-small">No card matches.</p>';
		$("kd-mine-n").textContent = n ? n + " recording" + (n > 1 ? "s" : "") + " on this device" : "No recordings yet";
		minePainted = true;
	}
	function pickMime() { var a = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]; for (var i = 0; i < a.length; i++) try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(a[i])) return a[i]; } catch (e) {} return ""; }
	function stopRec() { if (recNow && recNow.mr && recNow.mr.state !== "inactive") try { recNow.mr.stop(); } catch (e) {} }
	function startRec(key) {
		if (recNow) { var same = recNow.key === key; stopRec(); if (same) return; }
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { mineNote("This browser can't record sound. Try Chrome, Edge, Firefox or Safari (on an iPhone or iPad: Safari 14.5 or newer)."); return; }
		stopAll();
		var it = K.BY_ID[key.split("|")[0]], max = K.recMaxMs(it);
		recNow = { key: key, mr: null };
		paintMine(); mineNote("Getting the microphone…");
		navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
			if (!recNow || recNow.key !== key) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
			var mime = pickMime(), chunks = [], mr, t0 = Date.now();
			try { mr = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream); } catch (e) { mr = new MediaRecorder(stream); }
			recNow.mr = mr;
			mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
			mr.onstop = function () {
				stream.getTracks().forEach(function (t) { t.stop(); });
				clearInterval(recNow && recNow.tick); clearTimeout(recNow && recNow.cut);
				var ms = Date.now() - t0, blob = new Blob(chunks, { type: (mr.mimeType || mime || "audio/webm").split(";")[0] === "audio/mp4" ? "audio/mp4" : mr.mimeType || mime || "audio/webm" });
				recNow = null;
				if (ms < 350 || blob.size < 200) { mineNote("That was too short: press ● Record, speak, then press ■ Stop."); paintMine(); return; }
				putClip(key, { t: Date.now(), type: blob.type, ms: ms, blob: blob }).catch(function () { mineNote("Couldn't save the recording in this browser (private window or no storage space?)."); }).then(function () {
					paintMine(); mineNote("Saved on this device (" + fmtS(ms) + ").");
					if (!S.mine) { S.mine = true; save(); var c = $("kd-o-mine"); if (c) c.checked = true; }
					cloudChanged();
					unlock(); stopAll(); play(MINE_URL[key] || mineUrl(key), 1, 70000);
					if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur());
				});
			};
			mr.start(250);
			recNow.tick = setInterval(function () { mineNote("● Recording " + fmtS(Math.round((Date.now() - t0) / 100) * 100) + " (stops by itself at " + fmtS(max) + ")"); }, 200);
			recNow.cut = setTimeout(stopRec, max);
		}, function (e) {
			recNow = null; paintMine();
			mineNote(e && e.name === "NotAllowedError" ? "The microphone isn't allowed. Allow it for mes.fm in the browser's site settings (the 🔒 or ⓘ next to the address), then try again." : e && e.name === "NotFoundError" ? "No microphone was found on this device." : "Couldn't start the microphone.");
		});
	}
	$("kd-mine-list").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-a]"); if (!b) return;
		var key = b.closest(".kd-mine-k").getAttribute("data-key"), a = b.getAttribute("data-a");
		if (a === "rec") return startRec(key);
		if (a === "play") { unlock(); stopAll(); var u = MINE_URL[key] || (MINE[key] ? (MINE_URL[key] = URL.createObjectURL(MINE[key].blob)) : ""); if (S.mute) mineNote("Silent mode is on, so nothing plays. Untick 🔇 No sound at all above to hear it."); else play(u, 1, 70000); return; }
		if (a === "del") { if (!confirm("Delete this recording? The card goes back to the voice.")) return; delClip(key).then(function () { paintMine(); mineNote("Deleted."); cloudChanged(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); }); }
	});
	$("kd-mine-q").addEventListener("input", paintMine);
	// backup file: JSON with the clips as base64 (MESKids.recBackup); restoring merges (newest wins)
	function b64of(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(",")[1] || ""); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(blob); }); }
	function blobOf(b64, type) { var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: type }); }
	function mineBackupText() {
		var keys = Object.keys(MINE), clips = {};
		return Promise.all(keys.map(function (k) { return b64of(MINE[k].blob).then(function (b) { clips[k] = { t: MINE[k].t, type: MINE[k].type || MINE[k].blob.type, ms: MINE[k].ms || 0, b64: b }; }); })).then(function () { return JSON.stringify(K.recBackup(clips, MDEL)); });
	}
	// restore = a backup file the grown-up picked: its recordings come back even if they were deleted here since (no tombstones);
	// a cloud file is a sync, so a delete made on this device later still wins
	function mineMergeIn(text, restore) {
		var inc = K.recRead(text), base = { clips: {}, del: restore ? {} : MDEL };
		Object.keys(MINE).forEach(function (k) { base.clips[k] = { t: MINE[k].t }; });
		var m = K.recMerge(base, inc), jobs = [];
		m.add.forEach(function (k) { var c = inc.clips[k]; jobs.push(putClip(k, { t: restore ? Date.now() : c.t, type: c.type, ms: c.ms, blob: blobOf(c.b64, c.type) })); });
		m.drop.forEach(function (k) { jobs.push(delClip(k, m.del[k])); });
		Object.keys(m.del).forEach(function (k) { if (!MINE[k] && (!MDEL[k] || MDEL[k] < m.del[k])) MDEL[k] = m.del[k]; }); saveDel();
		return Promise.all(jobs).then(function () { paintMine(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); return m; });
	}
	$("kd-mine-dl").addEventListener("click", function () {
		if (!Object.keys(MINE).length) { mineNote("There are no recordings to back up yet."); return; }
		mineBackupText().then(function (txt) {
			var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = "MES Kids voice.json";
			document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
			mineNote("Downloaded \"MES Kids voice.json\". Open it with ⬆ Restore a backup on another device.");
		});
	});
	$("kd-mine-file").addEventListener("change", function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (t) { return mineMergeIn(t, true); }).then(function (m) { mineNote("Restored: " + m.add.length + " recording" + (m.add.length === 1 ? "" : "s") + " added or updated" + (m.drop.length ? ", " + m.drop.length + " deleted" : "") + "."); cloudChanged(); }, function (e) { mineNote(e.message || "Couldn't read that file."); });
	});
	$("kd-mine-clear").addEventListener("click", function () {
		var keys = Object.keys(MINE); if (!keys.length) { mineNote("There are no recordings yet."); return; }
		if (!confirm("Delete all " + keys.length + " recordings on this device? (A cloud copy updates too, if you use one.)")) return;
		var t = Date.now(); Promise.all(keys.map(function (k) { return delClip(k, t); })).then(function () { paintMine(); mineNote("All recordings deleted."); cloudChanged(); if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
	});
	// cloud: /main_js/cloud-files.js (loaded when the settings open, or at start when a cloud file is already linked) keeps one file
	// "MES Kids voice.json" in MES Apps/Kids of the grown-up's own OneDrive / Google Drive / Dropbox (or a synced folder), merged on open
	var cloud = null, cdoc = { name: "MES Kids voice.json" }, cloudSig = null, cloudP = null, CKEY = "mes-kids:cloud";
	function mineSig() { var c = {}; Object.keys(MINE).forEach(function (k) { c[k] = { t: MINE[k].t }; }); return K.recSig(c, MDEL); }
	function cloudKeep() { var l = cloud && cloud.link(cdoc); try { if (l) localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.ref, name: l.name, ver: l.ver, hid: cdoc.__mclId, dir: l.dir })); } catch (e) {} }
	function cloudChanged() { if (cloud && cloud.linked(cdoc)) cloud.changed(cdoc); }
	function cloudLoad() {
		if (cloudP) return cloudP;
		cloudP = new Promise(function (res, rej) { if (window.MESCloud) return res(); var sc = document.createElement("script"); sc.src = "/main_js/cloud-files.js?v=3"; sc.onload = res; sc.onerror = function () { rej(new Error("load")); }; document.head.appendChild(sc); }).then(function () {
			return mineReady.then(function () {
				cloud = window.MESCloud.attach({
					app: "kids", folder: "MES Apps/Kids", what: "voice file", title: "MES Kids", defExt: "json", btnClass: "kd-sbtn", mount: $("kd-mine-sync"), before: $("kd-mine-dl"),
					toast: function (t) { mineNote(t); toast(t); },
					exts: [".json"], accept: [{ description: "MES Kids voice", accept: { "application/json": [".json"] } }],
					doc: function () { return cdoc; }, name: function (d) { return d.name || "MES Kids voice.json"; },
					bytes: function () { return mineBackupText().then(function (t) { return new TextEncoder().encode(t); }); },
					open: function (u8, name) { cdoc = { name: name }; cloudSig = null; setTimeout(function () { mineMergeIn(new TextDecoder().decode(u8)).then(function (m) { mineNote("Opened " + name + ": " + m.add.length + " recording" + (m.add.length === 1 ? "" : "s") + " added or updated."); cloudKeep(); cloud.changed(cdoc); }, function (e) { mineNote(e.message); }); }, 0); return cdoc; },
					dirty: function () { return cloudSig !== mineSig(); },
					markDirty: function () { cloudSig = null; },
					saved: function (d, name) { d.name = name; cloudSig = mineSig(); cloudKeep(); }
				});
				var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) {}
				if (k && k.p !== "file") { cdoc = { name: k.name, __mcl: { p: k.p, ref: k.ref, name: k.name, ver: k.ver, at: Date.now(), dir: k.dir } }; cloudSig = mineSig(); if (cloud.refresh) cloud.refresh(); }
			});
		});
		cloudP.catch(function () { cloudP = null; mineNote("The cloud part didn't load (offline?). Recordings still work on this device."); });
		return cloudP;
	}
	try { if (localStorage.getItem(CKEY) && !window.Capacitor) setTimeout(cloudLoad, 1500); } catch (e) {}
	function mineUi() {
		var sec = $("kd-sec-mine"); if (!sec) return;
		// not on the math page (its questions are made up as you go: nothing fixed to record) and not in the MES Kids app (no microphone
		// permission there; its privacy policy says it makes no recordings)
		sec.hidden = !!MODE.math || !!window.Capacitor;
		if (sec.hidden) return;
		chk("kd-o-mine", "mine", function () { if (cur() && play_ === "learn") $("kd-snd").hidden = !sndShown(cur()); });
		mineReady.then(paintMine);
		cloudLoad();
	}
	// ---------- credits ----------
	var cl = $("kd-credlist");
	function credit(box, name, s) {
		var li = document.createElement("li");
		li.innerHTML = "<b>" + esc(name) + "</b>" + (s[4] ? " (" + esc(s[4]) + ")" : "") + ': <a href="' + esc(s[1]) + '" rel="noopener" target="_blank">' + esc(s[0]) + "</a>, by " + esc(s[2]) + ". Licence: " + esc(s[3]) + ".";
		box.appendChild(li);
	}
	if (cl) {
		var byS = {}; K.ITEMS.forEach(function (it) { if (it.snd && it.cat === "animals") byS[it.snd] = it; });
		Object.keys(K.SOUNDS).forEach(function (k) {
			credit(cl, byS[k] ? byS[k].word : k, K.SOUNDS[k]);
		});
		Object.keys(K.PHOTO_CREDITS).forEach(function (k) { credit($("kd-photolist"), K.BY_ID["animals:" + k].word, K.PHOTO_CREDITS[k]); });
		if (mode !== "animals" && !(MODE.cats.indexOf("animals") >= 0)) $("kd-credits").hidden = true;
	}

	// ---------- go ----------
	caseLabels();
	rebuild();
	render(false);
	muteUi(); picsUi();
	var q = /[?&]play=quiz\b/.test(location.search);
	if (K.SETS[mode]) {   // ?set=farm  ?play=board|learn|quiz|guess  ?animal=lion  (ABC: ?letter=b)
		var sp = new URLSearchParams(location.search), ss = sp.get("set"), pl = sp.get("play"), an = (sp.get("animal") || "").toLowerCase(), lt = (sp.get("letter") || "").toLowerCase();
		if (ss && K.SETS[mode].some(function (x) { return x[0] === ss; })) S.set[mode] = ss;
		if (an && K.BY_ID["animals:" + an] && mode === "animals") { S.set.animals = "all"; pl = pl || "learn"; }
		rebuild(); if (lt) { an = ""; idx = Math.max(0, order.indexOf(K.keyToId(lt, order))); pl = pl || "learn"; }
		if (an) idx = Math.max(0, order.indexOf("animals:" + an));
		setsUi(); setPlay(["board", "learn", "quiz", "guess"].indexOf(pl) >= 0 ? pl : S.view[mode] || (mode === "animals" ? "board" : "learn"));
	}
	if (MODE.math) {
		play_ = "math";
		var am = /[?&]age=([123])\b/.exec(location.search); if (am) S.age = +am[1];
		$("kd-ages").hidden = false; $("kd-modes").hidden = true;
		$("kd-score").hidden = false; $("kd-stars").textContent = stars;
		$("kd-say").innerHTML = '<span aria-hidden="true">🔊</span> Ask again';
		$("kd-shuf").hidden = true; $("kd-back").hidden = true; $("kd-prev").hidden = true; $("kd-list").hidden = true;
		$("kd-fwd").innerHTML = 'New one <span aria-hidden="true">▶</span>';
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.addEventListener("click", function () { setAge(+b.getAttribute("data-age"), true); }); });
		setAge(S.age, false);
		render(false);
	} else if (MODE.story) {
		var am2 = /[?&]age=([123])\b/.exec(location.search); if (am2) S.age = +am2[1];
		var sm = /[?&]story=([a-z-]+)/.exec(location.search), si = sm ? order.indexOf("b-" + sm[1] + ":1") : -1;
		if (si >= 0) idx = si;
		$("kd-m-learn").innerHTML = '<span aria-hidden="true">📖</span> Read a story';
		$("kd-m-quiz").innerHTML = '<span aria-hidden="true">❓</span> Bible quiz';
		$("kd-list").innerHTML = '<span aria-hidden="true">📚</span> All stories';
		$("kd-lst-h").textContent = "All stories"; $("kd-lst-q").placeholder = "Search, e.g. Noah"; $("kd-lst-q").setAttribute("aria-label", "Search the stories");
		$("kd-row-case").hidden = true;
		Array.prototype.forEach.call($("kd-ages").children, function (b) { b.addEventListener("click", function () { setAge(+b.getAttribute("data-age"), true); }); });
		setAge(S.age, false);
		bibleTab(q ? "quiz" : "learn", false);
	} else if (q && !K.SETS[mode]) setPlay("quiz");
	if (!synth) hint("This browser can't speak. Pictures and animal recordings still work.");
	// Offline copies (main_js/offline.js): the "Save pictures and sounds too" button fetches these through the page's service worker.
	window.MESOfflineFiles = function () {
		var out = [], seen = {};
		function add(u) { if (u && !seen[u]) { seen[u] = 1; out.push(u); } }
		K.ITEMS.forEach(function (it) { if (MODE.cats.indexOf(it.cat) < 0) return; if (it.ph) add(it.ph); add(K.soundFor(it)); });
		if (MODE.cats.indexOf("numbers") >= 0 || mode === "math") Object.keys(K.COUNT_PH).forEach(function (k) { add(K.COUNT_PH[k]); });
		if (!S.ai) return Promise.resolve(out);
		var v = S.ai;
		return fetch("/kids/voice/" + v + "/index.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) {
			add("/kids/voice/" + v + "/index.json");
			((j && j.keys) || []).forEach(function (k) { add("/kids/voice/" + v + "/" + k + ".mp3"); });
			return out;
		});
	};
})();
