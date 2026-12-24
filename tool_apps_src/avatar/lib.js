/* MESAvatarLib: the parts of mes.fm/avatar that need no page: starter people, "surprise me", an avatar from words, an avatar from a
   picture (plain numbers on ImageData, nothing leaves the device), nicknames, the village model and the backup file.
   Tests: node tool_apps_src/avatar-tests.js. The dolls themselves come from /main_js/avatar-kit.js (MESAvatar). */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make; else root.MESAvatarLib = make(root.MESAvatar); })(typeof window !== "undefined" ? window : this, function (A) {
  "use strict";
  var O = A.options, F = {}; A.fields.forEach(function (f) { F[f[0]] = f; });
  function has(k, id) { return O[k].some(function (o) { return o.id === id; }); }

  /* ---------- palettes ---------- */
  var SKIN = ["#fde4d3", "#fbd5bd", "#f6c6a4", "#efb890", "#e9ab7e", "#dc9a6a", "#c98656", "#b67245", "#9c5d36", "#84492a", "#6b3920", "#532b18", "#41210f", "#2f170b"];
  var HAIR = ["#1c1512", "#2e1f18", "#4a2f1c", "#6b4226", "#8a5a33", "#a9713d", "#c79150", "#e0b56a", "#f2d694", "#f7ecd0", "#c65a2a", "#9c3d1f", "#8b8b92", "#d9d9df", "#ffffff", "#ff7ab8", "#b57edc", "#5b8def", "#36b6a8", "#5dbb63", "#e63946"];
  var EYE = ["#3b2314", "#6b4423", "#9a6b35", "#7b8b3a", "#3f8f56", "#3f86c9", "#7cb7e8", "#8b98a8", "#8a5fc7", "#e0559a"];
  var CLOTH = ["#ffffff", "#e9e4dc", "#b8bcc6", "#5b6170", "#23252e", "#ff8fb1", "#ff5d8f", "#e63946", "#a4243b", "#ff8c42", "#ffd166", "#f7ef7a", "#9be08a", "#2f9e44", "#1b5e3b", "#7fdbca", "#1f9aa8", "#8ecae6", "#4a86e8", "#27408b", "#c9a0ff", "#8b5cf6", "#5a2a82", "#c08552", "#6b4226", "#f2c14e"];
  var MAKE = ["#d1495b", "#e5383b", "#a4133c", "#ff5d8f", "#ff9eb5", "#e8a08c", "#b5655a", "#7b2d3b", "#8e44ad", "#b57edc", "#5b8def", "#36b6a8", "#ffd166", "#f2c14e", "#22181c", "#ffffff"];
  var METAL = ["#f2c14e", "#d7dce3", "#e8b7a0", "#2b2b33", "#ff8fb1", "#8ecae6", "#c9a0ff", "#9be08a", "#ffffff", "#e63946"];

  /* ---------- seeded random, so tests can repeat a surprise ---------- */
  function rng(seed) { var s = (seed == null ? Math.floor(Math.random() * 4294967296) : seed) >>> 0; return function () { s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pick(r, l) { return l[Math.floor(r() * l.length)]; }
  function dark(c, f) { return A.util.mix(c, "#000000", f); }

  /* ---------- the first person after "girl or boy" and an age ---------- */
  function starter(g, age) {
    var a = A.defaults(); a.g = g === "m" ? "m" : "f"; a.age = has("age", age) ? age : "teen"; var m = a.g === "m";
    if (m) { a.hair = a.age === "old" ? "sidepart" : a.age === "adult" ? "sidepart" : a.age === "kid" ? "crop" : "short"; a.topC = "#4a86e8"; a.print = a.age === "kid" ? "rocket" : "none"; a.shoeC2 = "#4a86e8"; a.bgC = "#cfe5ff"; a.bgC2 = "#f1f7ff"; a.lips = "smile"; }
    else { a.hair = { kid: "pigtails", teen: "wavy", adult: "long", old: "curlybob" }[a.age]; a.lips = "smile"; a.print = a.age === "kid" ? "heart" : "none"; }
    if (a.age === "old") { a.hairC = a.hairC2 = "#d9d9df"; a.browC = "#a9a9b2"; a.beardC = "#d9d9df"; a.top = m ? "shirt" : "blouse"; a.topC = m ? "#7fa7d1" : "#c9a0ff"; a.glasses = "round"; a.jacket = "cardigan"; a.jackC = m ? "#6b7a5a" : "#a4243b"; a.bottom = m ? "chino" : "midi"; a.botC = m ? "#8a6f52" : "#5b6170"; a.shoes = "loaf"; a.shoeC = "#6b4226"; if (m) { a.beard = "mous"; } }
    return A.normalize(a);
  }

  /* ---------- surprise me ---------- */
  var FEM = "long wavy curly bob wavybob curlybob pixie pony lowpony sidepony pigtails curlypig bun messybun spacebuns lowbun braids sidebraid boxbraids cornrows locs afro halfup crown shoulder ringlets hime bubble fishtail".split(" "),
    MAS = "buzz short crop quiff slick sidepart spiky curlytop mohawk undercut shaggy bowl manbun waves flat afro locs cornrows curly shoulder surfer".split(" ");
  function surprise(o, seed) {
    o = o || {}; var r = rng(seed), g = o.g || pick(r, ["f", "m"]), age = o.age || pick(r, ["kid", "teen", "adult", "adult", "old"]), a = starter(g, age), m = g === "m", kid = age === "kid", old = age === "old", ids = function (k) { return O[k].map(function (x) { return x.id; }); };
    a.skin = o.skin || pick(r, SKIN); a.hair = pick(r, m ? MAS : FEM); if (m && !kid && r() < .1) a.hair = "bald"; if (old && m && r() < .3) a.hair = pick(r, ["bald", "thinning"]);
    a.hairC = old && r() < .85 ? pick(r, HAIR.slice(12, 15)) : r() < .12 ? pick(r, HAIR.slice(15)) : pick(r, SKIN.indexOf(a.skin) > 6 && r() < .85 ? HAIR.slice(0, 3) : HAIR.slice(0, 12)); a.hairC2 = r() < .1 ? pick(r, HAIR.slice(15)) : a.hairC;
    a.browC = old ? A.util.mix(a.hairC, "#777777", .3) : dark(a.hairC, .25); a.beardC = a.hairC; a.face = pick(r, ids("face")); a.body = kid ? "mid" : pick(r, ids("body"));
    a.eyes = pick(r, "almond round big cat soft down sparkle anime side old hooded".split(" ").slice(0, old ? 11 : 9)); a.eyeC = pick(r, SKIN.indexOf(a.skin) > 7 ? EYE.slice(0, 3) : EYE.slice(0, 8)); a.lips = pick(r, "natural smile big full open wide bite".split(" ")); a.nose = pick(r, ids("nose"));
    if (r() < .18) a.mark = pick(r, ["freckles", "light", "mole", "dimples", "butterfly", "cat", "rainbow"]);
    if (!kid && !m && r() < .6) { a.lipst = pick(r, ["gloss", "matte", "tint", "shine"]); a.lipC = pick(r, MAKE.slice(0, 8)); if (r() < .6) { a.shadow = pick(r, ids("shadow").slice(1)); a.shadowC = pick(r, MAKE.slice(3)); } }
    if (m && (age === "adult" || old) && r() < .55) a.beard = pick(r, ids("beard").slice(1));
    var t = r(); if (t < .2) { a.jersey = pick(r, ids("jersey").slice(1)); a.num = 1 + Math.floor(r() * 30); a.bottom = pick(r, ["sportsh", "track", "shorts"]); a.botC = A.jerseys[a.jersey].c2; if (A.util.lum(a.botC) > .9) a.botC = A.jerseys[a.jersey].c; }
    else {
      if (!m && t < .42) { a.dress = pick(r, "summer skater maxi princess party shirtd knit dungd tiered polo fairy sari kimono hanfu romper".split(" ")); a.dressC = pick(r, CLOTH.slice(5)); a.dressP = r() < .35 ? pick(r, ["dots", "flowers", "stripe", "hearts", "gingham"]) : "plain"; }
      a.top = pick(r, (m ? "tee vneck longtee hoodie sweat sweater shirt polo flannel raglan ringer henley hawaii kurta" : "tee vneck longtee hoodie sweat sweater turtle shirt blouse puff peplum ruffle off square crop embroid ringer").split(" ")); a.topC = pick(r, CLOTH); a.topC2 = pick(r, ["#ffffff", "#ffffff", "#23252e", "#ffd166"]);
      a.topP = r() < .3 ? pick(r, "stripe pin dots plaid hearts stars flowers checker zigzag tiedye camo".split(" ")) : "plain"; a.print = a.topP === "plain" && r() < .5 ? pick(r, ids("print").slice(1)) : "none";
      a.bottom = pick(r, (m ? "jeans skinny wide ripped jogger track cargo chino shorts denimsh berm" : "jeans skinny wide flare ripped jogger chino legging shorts denimsh skirt pleat midi tutu sklegg").split(" ")); a.botC = pick(r, ["#4a6fa5", "#2f4b7c", "#23252e", "#5b6170", "#c08552", "#e9e4dc", "#ff8fb1", "#8b5cf6"]);
      if (r() < .3 && a.dress === "none") { a.jacket = pick(r, "denim leather bomber varsity blazer cardigan puffer track zip wind sherpa".split(" ")); a.jackC = pick(r, CLOTH.slice(3)); }
    }
    a.shoes = pick(r, (m ? "sneak high court run skate slip boot combat loaf" : "sneak high run plat strap slip boot mary flat sandal").split(" ")); a.shoeC = pick(r, CLOTH); a.shoeC2 = pick(r, CLOTH); if (r() < .4) { a.socks = pick(r, ["ankle", "crew", "stripe", "frill"]); a.sockC = pick(r, CLOTH); }
    if (r() < .3) { a.hat = pick(r, (m ? "cap back beanie pom bucket cowboy crown phones" : "beanie pom bucket sun beret flower head bow clips catears bunny tiara").split(" ")); a.hatC = pick(r, CLOTH.slice(3)); }
    if (r() < .3 || old && r() < .5) { a.glasses = pick(r, "round square cat over thin sun avi heart star".split(" ").slice(0, old ? 5 : 9)); a.glasC = pick(r, METAL.slice(0, 6)); } else a.glasses = "none";
    if (r() < .35) { a.bag = pick(r, ids("bag").slice(1)); a.bagC = pick(r, CLOTH.slice(5)); } if (r() < .3) { a.wrist = pick(r, ids("wrist").slice(1)); a.wristC = pick(r, METAL); } if (!m && r() < .5) { a.ear = pick(r, ids("ear").slice(1)); a.earC = pick(r, METAL.slice(0, 5)); } if (r() < .3) { a.neck = pick(r, m ? ["chain", "thick", "medal", "scarf", "phones"].slice(0, 4) : ids("neck").slice(1)); a.neckC = pick(r, METAL); }
    if (r() < .2) { a.click = pick(r, ids("click").slice(1)); a.clickC = pick(r, CLOTH.slice(5)); } if (r() < .3) { a.extra = pick(r, ids("extra").filter(function (x) { return !/none|crutch|wheel|cane/.test(x); })); a.extraC = pick(r, CLOTH.slice(5)); }
    if (r() < .45) { a.pet = pick(r, ids("pet").slice(1)); a.petC = pick(r, ["#d9a066", "#8a5a33", "#f2d694", "#8b8b92", "#3b3230", "#ffffff"]); }
    a.pose = pick(r, ids("pose")); a.bg = pick(r, ids("bg").slice(1)); a.bgC = pick(r, ["#e3d1ff", "#cfe5ff", "#ffd6e5", "#d3f5e0", "#fff0c2", "#ffd9c2"]); a.bgC2 = "#ffffff";
    return A.normalize(a);
  }

  /* ---------- nicknames: offered so that nobody types a real name ---------- */
  var ADJ = "Sunny Happy Brave Jolly Lucky Swift Cosmic Sparkly Mighty Clever Funky Gentle Bouncy Magic Golden Starry Breezy Zippy Cheeky Royal".split(" "), ANI = "Panda Otter Fox Koala Tiger Bunny Owl Dolphin Lynx Robin Puffin Gecko Llama Falcon Turtle Kitten Dragon Unicorn Penguin Badger".split(" ");
  function nickname(seed) { var r = rng(seed), n; do { n = pick(r, ADJ) + " " + pick(r, ANI); } while (n.length > 16); return n; }

  /* ======================== an avatar from words ======================== */
  var COL = {};
  ("black#23252e white#ffffff grey#8b8f9a gray#8b8f9a silver#c9ced6 gold#f2c14e golden#f2c14e red#e63946 crimson#a4133c burgundy#7b1e3a maroon#7b1e3a pink#ff8fb1 hot_pink#ff3d8b light_pink#ffc2d4 rose#f28ca5 orange#ff8c42 peach#ffbf9b yellow#ffd93d lemon#fff27a lime#b5e550 green#2f9e44 light_green#9be08a dark_green#1b5e3b olive#7b8b3a mint#a8ecd0 " +
    "turquoise#36c5bd teal#1f8a8a aqua#6fdfe0 cyan#4fd2ea blue#3b7ddd light_blue#8ecae6 sky_blue#8ecae6 baby_blue#a9d6f5 dark_blue#27408b navy#22335f navy_blue#22335f royal_blue#2b50c8 purple#8b5cf6 light_purple#c9a0ff dark_purple#5a2a82 lilac#c9a0ff lavender#d3c2f7 violet#7a3df0 magenta#d6338a brown#7a4a28 light_brown#b07d4f dark_brown#4a2f1c tan#d2ab7c beige#e9dcc3 cream#fff3d6 khaki#b9a77c bronze#b0733a dark_red#a4243b dark_grey#4a4e59 dark_gray#4a4e59 light_grey#d3d6dc light_gray#d3d6dc")
    .split(" ").forEach(function (s) { var p = s.split("#"); COL[p[0].replace(/_/g, " ")] = "#" + p[1]; });
  var HCOL = { black: "#1c1512", brown: "#6b4226", "light brown": "#a9713d", "dark brown": "#3a2417", blonde: "#f2d694", blond: "#f2d694", "dark blonde": "#c79150", "dirty blonde": "#c79150", "light blonde": "#f7ecd0", ginger: "#c65a2a", red: "#b5411f", auburn: "#8e3b1e", grey: "#a4a4ac", gray: "#a4a4ac", silver: "#cfd0d6", white: "#f4f4f6", golden: "#e0b56a", chestnut: "#7a3f22" };
  var ECOL = { brown: "#6b4423", blue: "#3f86c9", "light blue": "#7cb7e8", green: "#3f8f56", hazel: "#9a7b35", amber: "#c98a2b", grey: "#8b98a8", gray: "#8b98a8", black: "#2a1a12", "dark brown": "#3b2314", "light brown": "#9a6b35" };
  var SCOL = { pale: 0, fair: 1, white: 1, light: 2, "light brown": 6, olive: 5, tan: 5, tanned: 6, medium: 4, brown: 8, "dark brown": 11, dark: 10, black: 11, "very dark": 13, deep: 12 };
  [COL, HCOL, ECOL, SCOL].forEach(function (o) { Object.setPrototypeOf(o, null); });
  // what a colour word in front of (or "is" / "in" behind) a thing belongs to
  var MAIN = { hair: "hairC", eyes: "eyeC", brows: "browC", beard: "beardC", lipst: "lipC", lips: "lipC", shadow: "shadowC", blush: "blushC", top: "topC", jacket: "jackC", dress: "dressC", bottom: "botC", shoes: "shoeC", socks: "sockC", hat: "hatC", glasses: "glasC", bag: "bagC", bottle: "botlC", neck: "neckC", ear: "earC", wrist: "wristC", click: "clickC", extra: "extraC", pet: "petC", car: "carC", jersey: "" },
    SECOND = { hair: "hairC2", top: "topC2", jacket: "jackC2", dress: "dressC2", bottom: "botC2", shoes: "shoeC2", hat: "hatC2", glasses: "lensC", bag: "bagC2", bottle: "botlC2", click: "clickC2", pet: "petC2", car: "carC2" };
  // plain nouns: word -> [field, what to choose when nothing was chosen for it yet]
  var NOUN = { hair: "hair", haired: "hair", eyes: "eyes", eye: "eyes", eyed: "eyes", eyebrows: "brows", eyebrow: "brows", brows: "brows", skin: "skin", skinned: "skin", lips: "lips", mouth: "lips", lipstick: ["lipst", "matte"], beard: ["beard", "full"], bearded: ["beard", "full"], moustache: ["beard", "mous"], mustache: ["beard", "mous"], goatee: ["beard", "goatee"], stubble: ["beard", "stubble"], sideburns: ["beard", "sides"], eyeshadow: ["shadow", "soft"], "eye shadow": ["shadow", "soft"], blush: ["blush", "soft"], makeup: ["shadow", "soft"], "make up": ["shadow", "soft"],
    shirt: ["top", "shirt"], "t shirt": ["top", "tee"], tshirt: ["top", "tee"], tee: ["top", "tee"], top: ["top", "tee"], vest: ["top", "tank"], jumper: ["top", "sweater"], sweater: ["top", "sweater"], pullover: ["top", "sweater"], hoodie: ["top", "hoodie"], blouse: ["top", "blouse"], jacket: ["jacket", "bomber"], coat: ["jacket", "coat"], blazer: ["jacket", "blazer"], suit: ["jacket", "suit"], dress: ["dress", "summer"], gown: ["dress", "evening"], trousers: ["bottom", "chino"], pants: ["bottom", "chino"], jeans: ["bottom", "jeans"], shorts: ["bottom", "shorts"], skirt: ["bottom", "skirt"], leggings: ["bottom", "legging"],
    shoes: ["shoes", "sneak"], trainers: ["shoes", "sneak"], sneakers: ["shoes", "sneak"], boots: ["shoes", "boot"], sandals: ["shoes", "sandal"], heels: ["shoes", "heel"], socks: ["socks", "crew"], sock: ["socks", "crew"], tights: ["socks", "tights"], hat: ["hat", "bucket"], cap: ["hat", "cap"], beanie: ["hat", "beanie"], crown: ["hat", "crown"], bow: ["hat", "bow"], headband: ["hat", "head"], headphones: ["hat", "phones"], hijab: ["hat", "hijab"], headscarf: ["hat", "hijab"], turban: ["hat", "turban"], helmet: ["hat", "helmet"], glasses: ["glasses", "round"], spectacles: ["glasses", "round"], sunglasses: ["glasses", "sun"], shades: ["glasses", "sun"], goggles: ["glasses", "gog"], "eye patch": ["glasses", "patch"], eyepatch: ["glasses", "patch"],
    bag: ["bag", "cross"], handbag: ["bag", "hand"], purse: ["bag", "hand"], backpack: ["bag", "back"], rucksack: ["bag", "back"], "school bag": ["bag", "school"], schoolbag: ["bag", "school"], suitcase: ["bag", "suit"], bottle: ["bottle", "sport"], "water bottle": ["bottle", "sport"], coffee: ["bottle", "coffee"], "bubble tea": ["bottle", "bubble"], boba: ["bottle", "bubble"], drink: ["bottle", "smooth"], necklace: ["neck", "chain"], chain: ["neck", "chain"], scarf: ["neck", "scarf"], medal: ["neck", "medal"], earrings: ["ear", "drop"], earring: ["ear", "one"], bracelet: ["wrist", "beads"], bracelets: ["wrist", "stack"], watch: ["wrist", "watch"], clicker: ["click", "keycap"], keychain: ["click", "bear"], keyring: ["click", "bear"], fidget: ["click", "spin"], wings: ["extra", "wings"], pet: ["pet", "dog"], car: ["car", "hatch"], truck: ["car", "pick"], bike: ["car", "bike"], bicycle: ["car", "bike"], motorbike: ["car", "moto"], scooter: ["car", "moto"], wheelchair: ["extra", "wheel"], freckles: ["mark", "freckles"], wrinkles: ["mark", "wrinkles"], scar: ["mark", "scar"], braces: ["lips", "braces"], jersey: ["jersey", ""], kit: ["jersey", ""] };
  var GARMENT = { top: "topP", dress: "dressP", bottom: "botP" };
  // words that are too common, or mean something else in a sentence, to be taken from the lists by themselves
  var STOP = {}; "none no one two short long tall thin thick big small little medium light dark heart star flower round square straight soft bold side other old young girl boy up down paint space crown top suit fringe tie bow rainbow stripe stripes stripy striped spark smile ball basket wide key chain moon sun dots flowers hearts stars plain fade spiky puffs number hi love math music fish ice paper fair open sport baby loose number bear bike watch swim ski twist hot can letter boa leaf drop drops light patch camera colour color fluffy gold silver pearl stage city park snow beach room sky sunset stars check bubbles lights mask".split(" ").forEach(function (w) { STOP[w] = 1; });
  var ORDER = ["hair", "beard", "glasses", "hat", "dress", "jacket", "top", "bottom", "shoes", "socks", "bag", "bottle", "neck", "ear", "wrist", "click", "extra", "car", "pet", "mark", "shadow", "lipst", "blush", "brows", "eyes", "lips", "nose", "face", "body", "fringe", "lash"];
  function flat(s) { return " " + String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]s\b/g, "").replace(/['\u2019]/g, "").replace(/([,.;!?\n])/g, " , ").replace(/[^a-z0-9, ]+/g, " ").replace(/\s+/g, " ").trim() + " "; }
  var DICT = null;
  function dict() {      // phrase -> [field, id], longest phrases are tried first
    if (DICT) return DICT; DICT = Object.create(null);
    function put(w, k, id) { w = flat(w).trim(); if (w && !STOP[w] && !COL[w] && !HCOL[w] && !/\b(and|with|no|the)\b/.test(w) && !DICT[w]) DICT[w] = [k, id]; }
    Object.keys(NOUN).forEach(function (w) { DICT[w] = [Array.isArray(NOUN[w]) ? NOUN[w][0] : NOUN[w], Array.isArray(NOUN[w]) ? NOUN[w][1] : "", 1]; });
    ORDER.forEach(function (k) { O[k].forEach(function (o) { var full = o.kw ? o.kw : ""; put(o.label, k, o.id); phrases(full).forEach(function (w) { put(w, k, o.id); }); }); });
    var FIX = { "long hair": ["hair", "long"], "short hair": ["hair", "short"], "curly hair": ["hair", "curly"], "curly long hair": ["hair", "curly"], "long curly hair": ["hair", "curly"], "short curly hair": ["hair", "curlytop"], "wavy hair": ["hair", "wavy"], "long wavy hair": ["hair", "wavy"], "straight hair": ["hair", "long"], "long straight hair": ["hair", "long"], "spiky hair": ["hair", "spiky"], "messy hair": ["hair", "shaggy"], "medium hair": ["hair", "shoulder"], "shoulder length hair": ["hair", "shoulder"], "no hair": ["hair", "bald"], "bald": ["hair", "bald"], "shaved head": ["hair", "bald"], "curls": ["hair", "curly"], "bunches": ["hair", "pigtails"], "two buns": ["hair", "spacebuns"], "a bun": ["hair", "bun"], "bun": ["hair", "bun"], "buns": ["hair", "spacebuns"], "ponytail": ["hair", "pony"], "braid": ["hair", "sidebraid"], "braids": ["hair", "braids"], "plaits": ["hair", "braids"], "fringe": ["fringe", "straight"], "bangs": ["fringe", "straight"],
      "long beard": ["beard", "long"], "big beard": ["beard", "full"], "short beard": ["beard", "short"], "handlebar moustache": ["beard", "handle"], "pencil moustache": ["beard", "pencil"], "big smile": ["lips", "big"], "smiling": ["lips", "smile"], "smile": ["lips", "smile"], "laughing": ["lips", "open"], "sad": ["lips", "sad"], "tongue out": ["lips", "tongue"], "bubble gum": ["lips", "gum"], "winking": ["eyes", "wink"], "cat eyes": ["eyes", "cat"], "big eyes": ["eyes", "big"], "round eyes": ["eyes", "round"], "heart eyes": ["eyes", "heart"], "star eyes": ["eyes", "star"], "closed eyes": ["eyes", "closed"], "eyelashes": ["lash", "long"], "long eyelashes": ["lash", "long"], "long lashes": ["lash", "long"], "freckled": ["mark", "freckles"], "thick eyebrows": ["brows", "thick"], "thin eyebrows": ["brows", "thin"], "bushy eyebrows": ["brows", "bushy"], "red lips": ["lipst", "matte", 0, "#e5383b"], "pink lips": ["lipst", "gloss", 0, "#ff5d8f"],
      "round glasses": ["glasses", "round"], "square glasses": ["glasses", "square"], "heart glasses": ["glasses", "heart"], "heart sunglasses": ["glasses", "heart"], "star glasses": ["glasses", "star"], "ripped jeans": ["bottom", "ripped"], "long skirt": ["bottom", "longsk"], "short skirt": ["bottom", "skirt"], "long dress": ["dress", "maxi"], "football": ["extra", "ball"], "soccer ball": ["extra", "ball"], "basketball": ["extra", "basket"], "skateboard": ["extra", "skate"], "football boots": ["shoes", "stud"], "gold chain": ["neck", "thick"], "heart necklace": ["neck", "heart"], "star necklace": ["neck", "star"], "pearl necklace": ["neck", "pearl"], "pearls": ["neck", "pearl"], "hoops": ["ear", "hoop"], "hoop earrings": ["ear", "hoop"], "studs": ["ear", "stud"], "scarf": ["neck", "scarf"], "flower crown": ["hat", "flower"], "cat ears": ["hat", "catears"], "bunny ears": ["hat", "bunny"], "mouse ears": ["hat", "mouse"], "top hat": ["hat", "top"], "cowboy hat": ["hat", "cowboy"], "sun hat": ["hat", "sun"], "party hat": ["hat", "party"], "bow tie": ["top", "bow"], "tie": ["top", "tie"], "hair bow": ["hat", "bow"], "bucket hat": ["hat", "bucket"], "fairy wings": ["extra", "wings"], "angel wings": ["extra", "angel"], "butterfly wings": ["extra", "butter"], "horse": ["pet", "pony"], "bird": ["pet", "budgie"], "hedgehog": ["pet", "hedge"], "kitten": ["pet", "cat"], "puppy": ["pet", "dog"], "cat": ["pet", "cat"], "dog": ["pet", "dog"], "rabbit": ["pet", "rabbit"], "bunny": ["pet", "rabbit"], "turtle": ["pet", "tortoise"], "bear": ["extra", "teddy"], "duck": ["pet", "duck"], "frog": ["pet", "frog"], "robot": ["pet", "robot"], "tiger": ["pet", "tiger"], "unicorn": ["pet", "unicorn"], "fish": ["pet", "fish"], "bicycle": ["car", "bike"], "bike": ["car", "bike"], "bus": ["car", "school"], "fire engine": ["car", "fire"], "police car": ["car", "police"], "sports car": ["car", "sport"], "flowers": ["extra", "flowers"], "chubby": ["body", "round"], "plump": ["body", "round"], "slim": ["body", "slim"], "skinny": ["body", "slim"], "muscular": ["body", "athlete"], "strong": ["body", "broad"], "tall": ["body", "tall"], "curvy": ["body", "curvy"], "round face": ["face", "round"], "long face": ["face", "long"], "square face": ["face", "square"], "heart shaped face": ["face", "heart"], "big nose": ["nose", "big"], "small nose": ["nose", "small"], "long nose": ["nose", "long"], "waving": ["pose", "wave"], "hands on hips": ["pose", "hips"], "cheering": ["pose", "star"], "crop top": ["top", "crop"], "tank top": ["top", "tank"], "long sleeve": ["top", "longtee"], "long sleeves": ["top", "longtee"] };
    Object.keys(FIX).forEach(function (w) { DICT[w] = FIX[w]; });
    return DICT;
  }
  function phrases(kw) {      // the kit keeps loose words; take the whole string, every pair and every single word that is not in STOP
    var w = flat(kw).trim().split(" ").filter(Boolean), out = [w.join(" ")], i; for (i = 0; i + 1 < w.length; i++) out.push(w[i] + " " + w[i + 1]); w.forEach(function (x) { if (x.length > 3) out.push(x); }); return out;
  }
  // whole looks: words that dress the person from head to toe (only parts nothing else was said about)
  var LOOK = { superhero: { dress: "super", dressC: "#3b7ddd", dressC2: "#e63946", extra: "cape", extraC: "#e63946", shoes: "tallb", shoeC: "#e63946", glasses: "mask", glasC: "#e63946" }, astronaut: { dress: "space", dressC: "#ffffff", dressC2: "#ff8c42", hat: "space", hatC: "#ffffff", shoes: "snow", shoeC: "#e9e4dc" }, princess: { dress: "princess", dressC: "#ff8fb1", hat: "tiara", hatC: "#f2c14e", shoes: "flat", neck: "pearl", neckC: "#ffffff" }, prince: { hat: "crown", hatC: "#f2c14e", jacket: "suit", jackC: "#27408b", top: "shirt", topC: "#ffffff", extra: "cape", extraC: "#a4133c" }, king: { hat: "crown", hatC: "#f2c14e", extra: "cape", extraC: "#a4133c" }, queen: { hat: "crown", hatC: "#f2c14e", dress: "evening", dressC: "#8b5cf6" },
    pirate: { hat: "pirate", hatC: "#23252e", glasses: "patch", top: "longtee", topP: "stripe", topC: "#e63946", bottom: "capri", botC: "#23252e", shoes: "tallb", shoeC: "#4a2f1c", extra: "sword", pet: "parrot" }, witch: { hat: "witch", hatC: "#5a2a82", dress: "maxi", dressC: "#23252e", extra: "wand" }, wizard: { hat: "witch", hatC: "#27408b", extra: "wand", beard: "long" }, fairy: { dress: "fairy", extra: "wings", hat: "flower" }, mermaid: { dress: "mermaid", dressC: "#36c5bd" }, ninja: { top: "ninja", topC: "#23252e", bottom: "harem", botC: "#23252e", hat: "head", hatC: "#e63946", extra: "sword" }, cowboy: { hat: "cowboy", hatC: "#a9713d", top: "flannel", topC: "#e63946", bottom: "jeans", shoes: "cowboy", shoeC: "#7a4a28", neck: "band", neckC: "#e63946", pet: "pony" }, cowgirl: { hat: "cowboy", hatC: "#ff8fb1", top: "flannel", bottom: "jeans", shoes: "cowboy", shoeC: "#7a4a28", pet: "pony" }, viking: { hat: "viking", beard: "braided", jacket: "fur", jackC: "#7a4a28" },
    doctor: { top: "shirt", topC: "#8ecae6", jacket: "lab", jackC: "#ffffff", bottom: "chino" }, nurse: { top: "scrub", topC: "#36c5bd", bottom: "jogger", botC: "#36c5bd" }, scientist: { jacket: "lab", jackC: "#ffffff", glasses: "safety", top: "shirt" }, chef: { top: "chef", topC: "#ffffff", hat: "chef", hatC: "#ffffff" }, cook: { top: "chef", topC: "#ffffff", hat: "chef", hatC: "#ffffff" }, builder: { hat: "hard", hatC: "#ffd93d", jacket: "hiviz", jackC: "#ff8c42", bottom: "cargo", shoes: "combat", shoeC: "#a9713d" }, firefighter: { hat: "hard", hatC: "#e63946", jacket: "coat", jackC: "#c98a2b", car: "fire" }, "police officer": { hat: "cap", hatC: "#22335f", top: "shirt", topC: "#8ecae6", topP: "plain", bottom: "suit", botC: "#22335f", car: "police" }, artist: { hat: "beret", hatC: "#e63946", extra: "paint", jacket: "chefj" }, painter: { hat: "beret", extra: "paint" }, singer: { extra: "mic", jacket: "sequin", jackC: "#c9a0ff" }, "rock star": { extra: "guitar", jacket: "leather", jackC: "#23252e", hair: "mohawk" }, rockstar: { extra: "guitar", jacket: "leather", jackC: "#23252e", hair: "mohawk" }, ballerina: { dress: "ballet", dressC: "#ffc2d4", hair: "bun", shoes: "flat", shoeC: "#ffc2d4", socks: "tights", sockC: "#ffffff" }, gamer: { hat: "phones", hatC: "#8b5cf6", extra: "game", top: "hoodie", topC: "#23252e", print: "bolt" }, footballer: { jersey: "soc-northgate-united", bottom: "sportsh", botC: "#ffffff", shoes: "stud", socks: "sport", extra: "ball" }, "football player": { jersey: "soc-northgate-united", bottom: "sportsh", botC: "#ffffff", shoes: "stud", socks: "sport", extra: "ball" }, "soccer player": { jersey: "soc-northgate-united", bottom: "sportsh", botC: "#ffffff", shoes: "stud", socks: "sport", extra: "ball" }, "basketball player": { jersey: "nba-bay-waves", bottom: "sportsh", shoes: "court", extra: "basket" }, "tennis player": { jersey: "ten-centre-court", extra: "racket", hat: "visor", bottom: "sportsh", botC: "#ffffff" }, "santa claus": { hat: "santa", beard: "long", beardC: "#ffffff", hairC: "#ffffff", jacket: "coat", jackC: "#e63946", bottom: "chino", botC: "#e63946", shoes: "tallb", shoeC: "#23252e", age: "old", g: "m", body: "round" }, santa: { hat: "santa", beard: "long", beardC: "#ffffff", hairC: "#ffffff", jacket: "coat", jackC: "#e63946", bottom: "chino", botC: "#e63946", shoes: "tallb", shoeC: "#23252e", age: "old", g: "m", body: "round" }, bride: { dress: "wedding", dressC: "#ffffff", extra: "flowers", hat: "flower" }, goth: { lipst: "black", shadow: "smoky", shadowC: "#23252e", topC: "#23252e", botC: "#23252e", shoes: "combat", shoeC: "#23252e", neck: "choker", neckC: "#23252e", hairC: "#1c1512" }, student: { bag: "back", extra: "book" }, businessman: { jacket: "suit", jackC: "#5b6170", top: "tie", topC: "#ffffff", bottom: "suit", botC: "#5b6170", shoes: "oxford", shoeC: "#23252e", bag: "brief", bagC: "#6b4226" }, businesswoman: { jacket: "blazer", jackC: "#5b6170", top: "blouse", topC: "#ffffff", bottom: "pencil", botC: "#5b6170", shoes: "heel", shoeC: "#23252e", bag: "hand" } };
  var FEMALE = /\b(girl|girls|woman|women|lady|female|she|her|grandma|granny|grandmother|gran|nana|mum|mom|mother|auntie|aunt|sister|daughter|niece|queen|princess|cowgirl|ballerina|bride|wife|businesswoman|witch|mermaid|mama)\b/, MALE = /\b(boy|boys|man|men|guy|male|he|his|him|grandpa|granddad|grandad|grandfather|dad|father|uncle|brother|son|nephew|king|prince|husband|businessman|santa|wizard|papa)\b/;
  var OLDW = /\b(old|older|elderly|senior|grandma|granny|grandmother|gran|nana|grandpa|granddad|grandad|grandfather|aged|pensioner)\b/, KIDW = /\b(kid|child|little (girl|boy)|toddler|small (girl|boy)|young (girl|boy)|baby|children)\b/, TEENW = /\b(teen|teenage|teenager)\b/, ADULTW = /\b(man|woman|lady|guy|adult|mum|mom|mother|dad|father|uncle|aunt|auntie|grown up|husband|wife|bride)\b/;
  function describe(text, base) {
    var t = flat(text), D = dict(), used = [], set = {}, m, g = null, age = null;
    if (!t.trim()) return { av: base ? A.normalize(base) : null, used: [], count: 0 };
    var f = t.search(FEMALE), b = t.search(MALE); if (f >= 0 || b >= 0) g = b < 0 || f >= 0 && f < b ? "f" : "m";
    if (m = /\b(\d{1,3}) ?(years?|yrs?|yr|yo) ?(old)?\b/.exec(t)) { var n = +m[1]; age = n < 13 ? "kid" : n < 20 ? "teen" : n < 60 ? "adult" : "old"; t = t.replace(m[0], " "); }
    else if (TEENW.test(t)) age = "teen"; else if (KIDW.test(t)) age = "kid"; else if (OLDW.test(t.replace(/\bold (school|t shirt|shirt|jeans|hat|car|shoes|fashioned)\b/g, " "))) age = "old"; else if (ADULTW.test(t)) age = "adult"; else if (/\b(girl|boy)\b/.test(t)) age = "teen";
    var a = base ? A.normalize(base) : starter(g || "f", age || "teen"); if (base) { if (g) a.g = g; if (age) a.age = age; }
    if (g) used.push(g === "f" ? "girl / woman" : "boy / man"); if (age) used.push({ kid: "kid", teen: "teen", adult: "adult", old: "old" }[age]);
    function put(k, v, why) { a[k] = v; set[k] = 1; if (why) used.push(why); }
    // whole looks first, details said in words win over them
    Object.keys(LOOK).sort(function (x, y) { return y.length - x.length; }).some(function (w) { if (t.indexOf(" " + w + " ") < 0) return false; if (/^(cowboy|santa|chef|witch|pirate|viking)$/.test(w) && new RegExp(" " + w + " (hat|boots|top|jacket) ").test(t)) return false; var l = LOOK[w]; Object.keys(l).forEach(function (k) { a[k] = l[k]; }); if (l.dress == null && (l.top || l.jacket || l.jersey)) a.dress = "none"; if (!l.jersey && l.top) a.jersey = "none"; used.push(w); t = t.replace(" " + w + " ", " , "); return true; });
    t = t.replace(/ (golden|yellow|black|chocolate|gold)? ?(retriever|labrador|lab) (?!coat)/g, " dog ");      // the colour of the breed is not a colour for the thing before it
    // "long red hair" -> "red long hair", "hair is long and curly" -> "long curly hair": the style words belong next to the noun
    var ST = "(?:long|short|curly|wavy|straight|spiky|messy|medium)";
    t = t.replace(/ hair (?:is|was) ((?:[a-z]+ ){1,5})/g, function (x, q) { var st = (q.match(new RegExp("\\b" + ST + "\\b", "g")) || []), c = q.trim().split(" ").filter(function (y) { return HCOL[y] || COL[y] || /^(light|dark)$/.test(y); }), rest = q.trim().split(" ").filter(function (y) { return st.indexOf(y) < 0 && c.indexOf(y) < 0 && y !== "and" && y !== "very"; }); return st.length || c.length ? " " + c.concat(st).join(" ") + " hair " + (rest.length ? rest.join(" ") + " " : "") : x; });
    t = t.replace(/ ((?:[a-z]+ ){1,6})(hair|haired) /g, function (x, q, h) { var l = q.trim().split(" "), k = l.length, st = [], c = []; while (k > 0) { var y = l[k - 1]; if (new RegExp("^" + ST + "$").test(y)) st.unshift(y); else if (HCOL[y] || COL[y] || /^(light|dark|dirty|hot|very|and)$/.test(y)) c.unshift(y); else break; k--; } if (!st.length) return x; while (c[0] === "and") c.shift(); st.sort(function (p, q) { return (/long|short|medium/.test(p) ? 0 : 1) - (/long|short|medium/.test(q) ? 0 : 1); }); return " " + l.slice(0, k).concat(c.filter(function (y) { return y !== "very"; }), st).join(" ") + " hair "; });
    // jerseys: "Brazil jersey", "number 7"
    if (m = /\b(?:number|no|nr) (\d{1,2})\b/.exec(t)) { put("num", +m[1], "number " + m[1]); t = t.replace(m[0], " "); }
    if (/\b(jersey|kit|football shirt|soccer shirt|basketball shirt|team shirt)\b/.test(t) || /\bshirt\b/.test(t) && Object.keys(A.jerseys).some(function (id) { var j = A.jerseys[id]; return j && j.country && t.indexOf(" " + flat(j.name).trim() + " ") >= 0; })) {
      var best = "", bl = 0; Object.keys(A.jerseys).forEach(function (id) { var j = A.jerseys[id]; if (!j) return; [flat(j.name).trim()].concat({ "united states": ["usa", "america", "american"], netherlands: ["holland", "dutch"], turkey: ["turkiye"], "south korea": ["korea"], "ivory coast": ["cote divoire"], brazil: ["brazilian"], argentina: ["argentinian"], england: ["english"], france: ["french"], germany: ["german"], spain: ["spanish"], italy: ["italian"], mexico: ["mexican"], portugal: ["portuguese"], canada: ["canadian"] }[flat(j.name).trim()] || []).forEach(function (w) { if (t.indexOf(" " + w + " ") >= 0 && w.length > bl) { best = id; bl = w.length; } }); });
      if (!best) best = /basketball/.test(t) ? "nba-bay-waves" : /american football|nfl/.test(t) ? "nfl-harbor-sharks" : /baseball/.test(t) ? "mlb-old-town-socks" : /ice hockey|hockey/.test(t) ? "nhl-frostbite-foxes" : /cricket/.test(t) ? "cri-monsoon-kings" : /rugby/.test(t) ? "rug-scrum-valley" : "soc-northgate-united";
      put("jersey", best, A.jerseys[best].name + " jersey"); a.dress = "none"; a.jacket = "none"; t = t.replace(/ (jersey|kit|football shirt|soccer shirt|basketball shirt|team shirt|shirt) /, " , ").replace(" " + flat(A.jerseys[best].name).trim() + " ", " , ");
    }
    // "a cat on her shirt", "shirt with a rocket", "cat shirt" -> a print
    O.print.forEach(function (o) {
      if (o.id === "none" || set.print) return; var ws = [flat(o.label).trim()].concat(flat(o.kw).trim().split(" ")).filter(function (w) { return w.length > 2 && w !== "ice" && w !== "face"; });
      ws.some(function (w) { var top = "(?:t shirt|tshirt|shirt|top|tee|hoodie|jumper|sweater|sweatshirt)", r1 = new RegExp(" (?:with )?(?:a |an |the )?((?:[a-z]+ )?)" + w + "s? on (?:it|(?:his|her|the|their|a)(?: [a-z]+)? " + top + ") "), r2 = new RegExp(" (" + top + ") with (?:a |an |the )?((?:big |little |cute )?)" + w + "(?: on it)? "), r3 = new RegExp(" " + w + " (" + top + ") "); if (w === "stripe" || w === "smile" && 0) return false;
        if (r1.test(t)) { t = t.replace(r1, function (x) { return / on it $/.test(x) ? " , " : x.replace(/^.* on /, " "); }); } else if (r2.test(t)) t = t.replace(r2, " $1 , "); else if (r3.test(t) && !/^(flower|heart|star|sport|number|hi|love|stripe)$/.test(w + "")) t = t.replace(r3, " $1 "); else return false; put("print", o.id, o.label.toLowerCase() + " on the top"); return true; });
    });
    // now walk through the words: things, colours and patterns
    var w = t.trim().split(" "), i = 0, cols = [], pats = [], last = null, neg = false, items = [];
    function phrase(at, n) { return at + n <= w.length ? w.slice(at, at + n).join(" ") : null; }
    function patOf(s) { for (var j = 1; j < O.pat.length; j++) { var o = O.pat[j]; if (flat(o.label).trim() === s || (" " + { stripe: "striped stripy stripes", dots: "spotted spotty spots dotted polka", hearts: "hearts", stars: "starry stars", flowers: "floral flowery flowers", plaid: "plaid tartan checked", camo: "camo camouflage", tiedye: "tiedye", rainbow: "rainbow", galaxy: "galaxy", leopard: "leopard", zebra: "zebra", sparkle: "sparkly glittery glitter sequin sequins", checker: "chequered checkered", gingham: "gingham", zigzag: "zigzag", cow: "cowprint", argyle: "argyle" }[o.id] + " ").indexOf(" " + s + " ") >= 0) return o.id; } return ""; }
    while (i < w.length) {
      if (w[i] === ",") { if (last && cols.length && w[i + 1] !== "and" && !nextThing(i + 1)) { colour(last, cols); cols = []; } neg = false; last = null; if (!nextThing(i + 1)) cols = []; i++; continue; }
      if (/^(no|without|not|never|dont|doesnt)$/.test(w[i]) && !(w[i] === "no" && phrase(i, 2) === "no hair")) { neg = true; i++; continue; }
      if (/^(and|with|but)$/.test(w[i])) { if (w[i] !== "and") neg = false; i++; continue; }
      var hit = null, n;
      for (n = 4; n >= 1; n--) { var p = phrase(i, n); if (!p) continue; if (Object.prototype.hasOwnProperty.call(D, p)) { hit = D[p]; break; } if (n > 1 && p.slice(-1) === "s" && Object.prototype.hasOwnProperty.call(D, p.slice(0, -1))) { hit = D[p.slice(0, -1)]; break; } }
      // colours (two words, then one); "blond(e)", "ginger" and so on always mean hair
      var c2 = phrase(i, 2), cw = null, cn = 0; [[c2, 2], [w[i], 1]].some(function (z) { if (z[0] && (COL[z[0]] || HCOL[z[0]] && !COL[z[0]] || ECOL[z[0]] || SCOL[z[0]] != null && nextIs(i + z[1], "skin"))) { cw = z[0]; cn = z[1]; return true; } });
      if (cw && !(hit && n > cn)) { if (/blond|ginger|auburn|chestnut/.test(cw) && !/^(hair|haired)$/.test(w[i + cn] || "")) { put("hairC", HCOL[cw], cw + " hair"); a.hairC2 = HCOL[cw]; a.browC = dark(HCOL[cw], .25); } else cols.push(cw); i += cn; continue; }
      if (phrase(i, 1) === "brunette" || phrase(i, 1) === "redhead") { var hc = HCOL[w[i] === "redhead" ? "ginger" : "brown"]; put("hairC", hc, w[i]); a.hairC2 = hc; i++; continue; }
      var pt = n > 1 && hit ? "" : (phrase(i, 2) === "polka dot" || phrase(i, 2) === "polka dots" || phrase(i, 2) === "tie dye" ? (i++, w[i] === "dye" ? "tiedye" : "dots") : patOf(w[i])); if (pt && !(hit && n > 1)) { pats.push(pt); if (last && GARMENT[last] && !nextThing(i + 1)) { put(GARMENT[last], pt, pt); pats = []; } i++; continue; }
      if (hit) {
        var k = hit[0], id = hit[1];
        if (neg) { if (k === "hair") { put("hair", "bald", "no hair"); } else if (k !== "skin" && F[k] && O[k] && has(k, "none")) put(k, "none", "no " + w.slice(i, i + n).join(" ")); else if (k === "shoes") put("shoes", "bare", "no shoes"); if (w[i + n] !== "or" && w[i + n] !== "and") neg = false; i += n; continue; }
        if (id && id !== "none" && k !== "skin" && !(hit[2] && set[k] && k !== "beard")) { put(k, id, w.slice(i, i + n).join(" ")); if (k === "top") { a.dress = "none"; a.jersey = set.jersey ? a.jersey : "none"; } if (k === "bottom") a.dress = "none"; if (k === "dress") { a.jersey = "none"; if (!set.jacket) a.jacket = "none"; } }
        else if (!id && k !== "skin") used.push(w.slice(i, i + n).join(" "));
        if (hit[3]) put("lipC", hit[3]);
        if (cols.length) { colour(k, cols); cols = []; }
        if (pats.length && GARMENT[k]) { put(GARMENT[k], pats[0], pats[0]); pats = []; } else if (pats.length && k === "socks" && pats[0] === "stripe") { put("socks", "stripe"); pats = []; }
        last = k; i += n; items.push(k); continue;
      }
      if (/^(is|are|in|coloured|colored|color|colour|dyed)$/.test(w[i]) && last && !nextThing(i + 1)) { var q = [], z = i + 1; while (z < w.length && w[z] !== "," && !D[w[z]]) { if (COL[phrase(z, 2)] || HCOL[phrase(z, 2)]) { q.push(phrase(z, 2)); z += 2; } else if (COL[w[z]] || HCOL[w[z]] || last === "skin" && SCOL[w[z]] != null) { q.push(w[z]); z++; } else if (w[z] === "and") z++; else break; } if (q.length) { colour(last, q); i = z; continue; } }
      i++;
    }
    if (cols.length && last) colour(last, cols);
    function nextIs(at, k) { var x = D[w[at]]; return !!x && x[0] === k; }
    function nextThing(at) { for (var j = at; j < Math.min(w.length, at + 5) && w[j] !== ","; j++) { for (var n = 3; n >= 1; n--) { var p = w.slice(j, j + n).join(" "); if (D[p]) return true; } if (/^(with|but|is|are|has|have|wears|wearing)$/.test(w[j])) return false; } return false; }
    function colour(k, l) {
      if (k === "skin") { if (SCOL[l[0]] != null) put("skin", SKIN[SCOL[l[0]]], l[0] + " skin"); else if (COL[l[0]]) put("skin", COL[l[0]], l[0] + " skin"); return; }
      if (k === "fringe") k = "hair"; if (k === "lips") { if (a.lipst === "none") a.lipst = "matte"; }
      var f = MAIN[k]; if (!f) return; var tab = k === "hair" || k === "beard" || k === "brows" ? HCOL : k === "eyes" ? ECOL : {}, v = tab[l[0]] || COL[l[0]]; if (!v) return;
      if (k === "glasses" && a.glasses === "sun" || k === "glasses" && /avi|heart|star|visor|ski/.test(a.glasses)) { a.lensC = v; }
      put(f, v, l[0]); if (k === "hair") { a.hairC2 = v; if (!set.browC) a.browC = dark(v, .25); if (!set.beardC) a.beardC = v; }
      if (l[1] && SECOND[k]) { var v2 = tab[l[1]] || COL[l[1]]; if (v2) { put(SECOND[k], v2, l[1]); if (GARMENT[k] && a[GARMENT[k]] === "plain" && k === "top" && a.print === "none" && !set.topP) a.topP = "stripe"; } }
    }
    if (set.beard && a.beard !== "none" && !base && !g) a.g = "m";
    if (set.lipC && !set.lipst && a.lipst === "none") a.lipst = "matte";
    // boys' curly / wavy hair is short unless the words say long; a team shirt without trousers named goes with shorts
    if (set.hair && a.g === "m" && !/ long /.test(" " + String(text).toLowerCase().replace(/[^a-z]+/g, " ") + " ")) { if (a.hair === "curly") a.hair = "curlytop"; else if (a.hair === "wavy") a.hair = "waves"; }
    if (set.jersey && !set.bottom && !base && has("bottom", "shorts")) { a.bottom = "shorts"; a.botC = "#ffffff"; if (!set.socks && has("socks", "knee")) { a.socks = "knee"; a.sockC = "#ffffff"; } }
    var seen = {}; used = used.filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; });
    return { av: A.normalize(a), used: used, count: used.length };
  }

  /* ======================== an avatar from a picture ======================== */
  function lumOf(p) { return (.3 * p[0] + .59 * p[1] + .11 * p[2]) / 255; }
  function dist(p, q) { var dr = p[0] - q[0], dg = p[1] - q[1], db = p[2] - q[2], rm = (p[0] + q[0]) / 512; return Math.sqrt((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 3; }
  function hex(p) { return "#" + p.map(function (v) { return ("0" + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); }).join(""); }
  function rgb(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }
  function med(l) { if (!l.length) return null; return [0, 1, 2].map(function (i) { var s = l.map(function (p) { return p[i]; }).sort(function (x, y) { return x - y; }); return s[s.length >> 1]; }); }
  function sample(im, o, fn, step) {      // pixels of the part of the picture where fn(dx, dy) holds; dx, dy in face-oval units
    var out = [], x0 = Math.max(0, Math.floor(o.cx - o.rx * 2.4)), x1 = Math.min(im.width - 1, Math.ceil(o.cx + o.rx * 2.4)), y0 = Math.max(0, Math.floor(o.cy - o.ry * 1.9)), y1 = Math.min(im.height - 1, Math.ceil(o.cy + o.ry * 3)); step = step || Math.max(1, Math.round(o.rx / 60));
    for (var y = y0; y <= y1; y += step) for (var x = x0; x <= x1; x += step) { var dx = (x - o.cx) / o.rx, dy = (y - o.cy) / o.ry; if (fn(dx, dy)) { var i = (y * im.width + x) * 4; out.push([im.data[i], im.data[i + 1], im.data[i + 2]]); } } return out;
  }
  function box(a, b, c, d) { return function (x, y) { return x >= a && x <= b && y >= c && y <= d; }; }
  function skinny(p) { var r = p[0], g = p[1], b = p[2], cb = 128 - .169 * r - .331 * g + .5 * b, cr = 128 + .5 * r - .419 * g - .081 * b; return cr > 135 && cr < 180 && cb > 80 && cb < 130 && r > 45 && r > b; }
  // the first guess for the oval: slide a face pattern (two dark eyes, a lighter nose bridge and cheeks, a darker and redder mouth, skin
  // colour) over a small copy of the picture; without a clear hit, the biggest patch of skin. The person moves the oval after that.
  function findFace(im) {
    var k = Math.min(1, 150 / Math.max(im.width, im.height)), W = Math.max(8, Math.round(im.width * k)), H = Math.max(8, Math.round(im.height * k)), w1 = W + 1, l = new Float64Array(w1 * (H + 1)), r = new Float64Array(w1 * (H + 1)), s = new Float64Array(w1 * (H + 1)), x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var x0 = Math.floor(x * im.width / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * im.width / W)), y0 = Math.floor(y * im.height / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * im.height / H)), sx = Math.max(1, (x1 - x0) >> 1), sy = Math.max(1, (y1 - y0) >> 1), p = [0, 0, 0], n = 0;
      for (var yy = y0; yy < y1; yy += sy) for (var xx = x0; xx < x1; xx += sx) { var i = (yy * im.width + xx) * 4; p[0] += im.data[i]; p[1] += im.data[i + 1]; p[2] += im.data[i + 2]; n++; }
      p = [p[0] / n, p[1] / n, p[2] / n]; var c = (y + 1) * w1 + x + 1, u = c - w1; l[c] = lumOf(p) + l[c - 1] + l[u] - l[u - 1]; r[c] = (p[0] - p[1]) / (p[0] + p[1] + p[2] + 30) + r[c - 1] + r[u] - r[u - 1]; s[c] = (skinny(p) ? 1 : 0) + s[c - 1] + s[u] - s[u - 1];
    }
    function mean(t, cx, cy, hw, hh) { var a = Math.max(0, Math.round(cx - hw)), b = Math.min(W, Math.round(cx + hw)), c = Math.max(0, Math.round(cy - hh)), d = Math.min(H, Math.round(cy + hh)); if (b <= a) b = a + 1; if (d <= c) d = c + 1; if (b > W || d > H) return 0; return (t[d * w1 + b] - t[c * w1 + b] - t[d * w1 + a] + t[c * w1 + a]) / ((b - a) * (d - c)); }
    var best = null, sc;
    for (var rx = Math.max(7, W * .07); rx < Math.min(W * .5, H * .42); rx *= 1.12) { var ry = rx * 1.32, st = Math.max(1, rx / 12); for (y = ry * .75; y < H - ry * .7; y += st) for (x = rx * .8; x < W - rx * .8; x += st) {
      var cl = mean(l, x - rx * .45, y + ry * .2, rx * .14, ry * .1), cr = mean(l, x + rx * .45, y + ry * .2, rx * .14, ry * .1), ch = (cl + cr) / 2; if (ch < .08) continue; var sk = (mean(s, x - rx * .45, y + ry * .2, rx * .14, ry * .1) + mean(s, x + rx * .45, y + ry * .2, rx * .14, ry * .1) + mean(s, x, y + ry * .05, rx * .1, ry * .12) + mean(s, x, y - ry * .5, rx * .3, ry * .08)) / 4; if (sk < .45) continue;
      var e1 = mean(l, x - rx * .41, y - ry * .13, rx * .17, ry * .06), e2 = mean(l, x + rx * .41, y - ry * .13, rx * .17, ry * .06), br = mean(l, x, y - ry * .12, rx * .09, ry * .06), fo = mean(l, x, y - ry * .48, rx * .35, ry * .08), mo = mean(l, x, y + ry * .5, rx * .22, ry * .05), cn = (mean(l, x, y + ry * .76, rx * .2, ry * .05) + mean(l, x, y + ry * .34, rx * .1, ry * .03)) / 2, rd = mean(r, x, y + ry * .5, rx * .2, ry * .05) - (mean(r, x - rx * .45, y + ry * .2, rx * .14, ry * .1) + mean(r, x + rx * .45, y + ry * .2, rx * .14, ry * .1)) / 2;
      function cap(v, m) { return Math.max(-m, Math.min(m, v)); }
      sc = 2 * cap(Math.min(ch - e1, ch - e2) / ch, .45) + cap((br - (e1 + e2) / 2) / ch, .4) + cap((cn - mo) / ch, .3) + 4 * cap(rd, .1) - 1.2 * Math.abs(cl - cr) / ch - Math.abs(e1 - e2) / ch + cap((fo - (e1 + e2) / 2) / ch, .3) + .9 * sk + .85 * Math.min(.3, rx / W) / .3 - .25 * Math.abs(x / W - .5) - .2 * Math.abs(y / H - .4);
      if (!best || sc > best.sc) best = { sc: sc, x: x, y: y, rx: rx };
    } }
    if (best && best.sc > 1.75) return { cx: best.x / k, cy: best.y / k, rx: best.rx / k, ry: best.rx * 1.32 / k, sure: true, sc: best.sc };
    var o = skinPatch(im); o.sure = false; o.sc = best ? best.sc : 0; return o;
  }
  function skinPatch(im) {      // the biggest patch of skin colour in the upper part. The person moves it after that
    var W = 64, H = Math.max(8, Math.round(64 * im.height / im.width)), g = new Uint8Array(W * H), x, y, best = null; for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var i = (Math.floor((y + .5) * im.height / H) * im.width + Math.floor((x + .5) * im.width / W)) * 4; g[y * W + x] = skinny([im.data[i], im.data[i + 1], im.data[i + 2]]) ? 1 : 0; }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (g[y * W + x] === 1) { var st = [[x, y]], n = 0, a = [x, y, x, y], cols = {}, q; g[y * W + x] = 2; while (q = st.pop()) { n++; a = [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])]; (cols[q[1]] = cols[q[1]] || []).push(q[0]); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var X = q[0] + d[0], Y = q[1] + d[1]; if (X >= 0 && Y >= 0 && X < W && Y < H && g[Y * W + X] === 1) { g[Y * W + X] = 2; st.push([X, Y]); } }); } var sc = n * (1.4 - (a[1] + a[3]) / 2 / H); if (n > 24 && (!best || sc > best.sc)) best = { sc: sc, a: a, cols: cols }; }
    if (!best) return { cx: im.width / 2, cy: im.height * .42, rx: im.width * .2, ry: Math.min(im.height * .26, im.width * .27), sure: false };
    var a2 = best.a, w = 0, mid = 0, k = 0, top = a2[1]; for (y = top; y <= Math.min(a2[3], top + (a2[3] - top) * .55 + 2); y++) { var l = best.cols[y]; if (!l) continue; var mn = Math.min.apply(null, l), mx = Math.max.apply(null, l); w = Math.max(w, mx - mn + 1); mid += (mn + mx) / 2; k++; }
    var s = im.width / W, rx = Math.max(4, w / 2) * s * .98, ry = rx * 1.32; return { cx: (mid / k + .5) * s, cy: Math.min(im.height - ry * .6, top * s + ry * .92), rx: rx, ry: ry, sure: true };
  }
  function nearest(l, p) { var b = 0, bd = 1e9; l.forEach(function (h, i) { var d = dist(rgb(h), p); if (d < bd) { bd = d; b = i; } }); return b; }
  function fromPhoto(im, o, base) {      // im = {data, width, height}, o = the face oval {cx, cy, rx, ry}
    var found = [], a = A.normalize(base || starter("f", "teen")), m = a.g === "m", kid = a.age === "kid";
    var cheeks = sample(im, o, function (x, y) { x = Math.abs(x); return x > .3 && x < .62 && y > .08 && y < .36; }).concat(sample(im, o, box(-.12, .12, -.05, .22))), sk = cheeks.filter(skinny), skin = med(sk.length > cheeks.length * .3 ? sk : cheeks) || [233, 171, 126], L = lumOf(skin);
    var ni = nearest(SKIN, skin); a.skin = A.util.mix(SKIN[ni], hex(skin), .35); found.push("skin");
    function like(p) { return dist(p, skin) < 26 && Math.abs(p[2] / (p[0] + 1) - skin[2] / (skin[0] + 1)) < .07; }      // skin in light or shade; blond hair is yellower
    var bgp = med(sample(im, o, function (x, y) { return Math.abs(x) > 1.95 && y < -.6; })) || med(sample(im, o, function (x, y) { return y < -1.6; }));
    var crown = med(sample(im, o, box(-.5, .5, -1.12, -.92))), hairP = sample(im, o, function (x, y) { x = Math.abs(x); return y > -1.24 && y < -.9 && x < .55 || x > .82 && x < 1.08 && y > -.75 && y < -.35; }).filter(function (p) { return !like(p) && (!bgp || dist(p, bgp) > 22); });
    var total = sample(im, o, function (x, y) { x = Math.abs(x); return y > -1.24 && y < -.9 && x < .55 || x > .82 && x < 1.08 && y > -.75 && y < -.35; }).length || 1, nat = hairP.filter(function (p) { var hi = Math.max.apply(null, p), lo = Math.min.apply(null, p); return p[0] >= p[1] - 6 && p[1] >= p[2] - 6 || hi - lo < 16; }), hc = med(nat.length > hairP.length * .25 ? nat : hairP), bald = crown && (like(crown) || bgp && dist(crown, bgp) < 16) && hairP.length < total * .3;
    if (bald && !kid) { a.hair = "bald"; found.push("no hair"); }
    else if (hc && hairP.length > total * .15) {
      var hx = hex(hc), sat = Math.max.apply(null, hc) - Math.min.apply(null, hc), hi = nearest(HAIR.slice(0, 15), hc); a.hairC = sat > 90 && !(hc[0] > hc[1] && hc[1] >= hc[2] - 10) ? hx : A.util.mix(HAIR[hi], hx, .5); a.hairC2 = a.hairC; a.browC = dark(a.hairC, .25); a.beardC = a.hairC; found.push("hair colour");
      function isHair(y0, y1, x0, x1) { var l = sample(im, o, function (x, y) { x = Math.abs(x); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }); if (!l.length) return -1; return l.filter(function (p) { return dist(p, hc) < 30 && !like(p); }).length / l.length; }
      var ear = isHair(-.1, .25, 1.02, 1.25), jaw = isHair(.6, .95, .85, 1.25), sho = isHair(1.15, 1.5, .55, 1.25), che = isHair(1.7, 2.1, .4, 1.2), up = isHair(-1.75, -1.4, 0, .3), wide = isHair(-.7, -.1, 1.3, 1.6);
      var rough = roughness(im, o, hc);
      if (wide > .5 && up > .3) a.hair = "afro"; else if (che > .4 && sho > .35 && jaw > (m ? .55 : .3)) a.hair = rough > .16 ? "curly" : rough > .1 ? "wavy" : "long"; else if (sho > .4 && jaw > (m ? .5 : .25)) a.hair = rough > .16 ? "curly" : "shoulder"; else if (jaw > (m ? .6 : .4)) a.hair = m ? "shaggy" : rough > .16 ? "curlybob" : "bob"; else if (up > .45) a.hair = m ? "quiff" : "bun"; else if (ear > .45) a.hair = m ? "shaggy" : "pixie"; else a.hair = rough > .18 ? "curlytop" : m ? "short" : "lowpony"; found.push("hair style");
      var fr = sample(im, o, box(-.35, .35, -.68, -.5)), frh = fr.filter(function (p) { return dist(p, hc) < 28 && !like(p); }).length / (fr.length || 1); if (frh > .6) { a.fringe = "straight"; found.push("fringe"); }
    }
    // eyes: the coloured, not too dark pixels where the irises are
    var iris = sample(im, o, function (x, y) { return Math.pow((Math.abs(x) - .41) / .11, 2) + Math.pow((y + .13) / .075, 2) < 1; }, 1).filter(function (p) { var l = lumOf(p); return l > .08 && l < Math.min(.75, L + .1) && dist(p, skin) > 20; }), blue = iris.filter(function (p) { return p[2] > p[0] + 6; }), green = iris.filter(function (p) { return p[1] > p[0] + 4 && p[1] >= p[2]; });
    if (iris.length > 6) { a.eyeC = blue.length > iris.length * .3 ? "#3f86c9" : green.length > iris.length * .3 ? "#3f8f56" : lumOf(med(iris)) > .36 ? "#9a6b35" : lumOf(med(iris)) > .2 ? "#6b4423" : "#3b2314"; found.push("eyes"); }
    // lips: how much redder and darker than the skin
    var lp = med(sample(im, o, function (x, y) { return Math.pow(x / .2, 2) + Math.pow((y - .5) / .055, 2) < 1; })); if (lp) { var red = lp[0] - (lp[1] + lp[2]) / 2 - (skin[0] - (skin[1] + skin[2]) / 2); if (red > 34 && !kid) { a.lipst = "matte"; a.lipC = hex(lp); found.push("lipstick"); } }
    if (!kid && (m || !base)) {
      var chin = sample(im, o, box(-.35, .35, .7, .86)), jawS = sample(im, o, function (x, y) { x = Math.abs(x); return x > .5 && x < .72 && y > .4 && y < .6; }), lipU = sample(im, o, box(-.2, .2, .33, .39)), dk = function (l) { return l.length ? l.filter(function (p) { return lumOf(p) < L * .68 && dist(p, skin) > 24 || lumOf(p) > .5 && Math.max.apply(null, p) - Math.min.apply(null, p) < 26 && skin[0] - skin[2] > 45; }).length / l.length : 0; };
      var c = dk(chin), j = dk(jawS), u = dk(lipU); if (c > .5 && j > .4) a.beard = med(chin) && lumOf(med(chin)) < L * .5 ? "full" : "short"; else if (c > .5 && u > .4) a.beard = "vandyke"; else if (c > .55) a.beard = "goatee"; else if (u > .55) a.beard = "mous"; else a.beard = "none"; if (a.beard !== "none") { a.beardC = a.hair === "bald" ? hex(med(chin.length ? chin : lipU)) : a.hairC; found.push("beard"); if (!base) a.g = "m"; }
    }
    // glasses: a dark or strongly different bridge between the eyes, and a rim under them
    var br = sample(im, o, box(-.09, .09, -.21, -.08), 1), rim = sample(im, o, function (x, y) { x = Math.abs(x); return x > .25 && x < .58 && y > .02 && y < .1; }, 1), eyesA = sample(im, o, function (x, y) { x = Math.abs(x); return x > .22 && x < .62 && y > -.22 && y < -.04; }), dark2 = function (l) { return l.length ? l.filter(function (p) { return lumOf(p) < L * .55; }).length / l.length : 0; };
    if (eyesA.filter(function (p) { return lumOf(p) < L * .36; }).length > eyesA.length * .82 && L > .25) { a.glasses = "sun"; found.push("sunglasses"); } else if (dark2(br) > .1 && dark2(rim) > .1) { a.glasses = "round"; found.push("glasses"); }
    var sh = sample(im, o, function (x, y) { return Math.abs(x) < 1.1 && Math.abs(x) > .25 && y > 1.75 && y < 2.3; }).filter(function (p) { return dist(p, skin) > 18 && !(hc && dist(p, hc) < 18); }), tc = med(sh); if (tc && sh.length > 40) { a.topC = hex(tc); a.topP = "plain"; a.jersey = "none"; a.dress = "none"; found.push("top colour"); }
    return { av: A.normalize(a), found: found };
  }
  function roughness(im, o, hc) {      // straight hair is smooth from pixel to pixel, curls are not
    var s = Math.max(1, Math.round(o.rx / 22)), d = 0, n = 0; for (var y = Math.round(o.cy - o.ry * 1.2); y < o.cy + o.ry * 1.2; y += s) for (var x = Math.round(o.cx - o.rx * 1.3); x < o.cx + o.rx * 1.3; x += s) { if (x < 1 || y < 1 || x + s >= im.width || y + s >= im.height) continue; var i = (y * im.width + x) * 4, p = [im.data[i], im.data[i + 1], im.data[i + 2]]; if (dist(p, hc) > 34) continue; var q = ((y + s) * im.width + x) * 4, r = (y * im.width + x + s) * 4; d += Math.abs(lumOf(p) - lumOf([im.data[q], im.data[q + 1], im.data[q + 2]])) + Math.abs(lumOf(p) - lumOf([im.data[r], im.data[r + 1], im.data[r + 2]])); n++; } return n > 20 ? d / n : 0;
  }

  /* ======================== the village ======================== */
  // {v: 1, sky, ground, objs: [{k: "house" | "item" | "person" | "pet" | "car", ...}], rooms: {houseId: {wall, floor, wallP, objs}}}
  var W = 2400, H = 900, HORIZON = 430, MAXOBJ = 120, KINDS = { house: 1, item: 1, person: 1, pet: 1, car: 1, furn: 1 };
  function num(v, d, a, b) { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, Math.round(v * 100) / 100)) : d; }
  function hexOr(v, d) { return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d; }
  function cleanObj(o, wide) {
    if (!o || !KINDS[o.k]) return null; var r = { id: /^[\w-]{1,24}$/.test(o.id) ? o.id : uid(), k: o.k, x: num(o.x, 300, -60, wide + 60), y: num(o.y, 760, 100, H), s: num(o.s, 1, .3, 3) }; if (o.f) r.f = 1;
    if (o.k === "person" || o.k === "pet" || o.k === "car") { if (o.pid && /^[\w-]{1,40}$/.test(o.pid)) r.pid = o.pid; r.code = typeof o.code === "string" && A.decode(o.code) ? o.code : ""; if (!r.code && !r.pid) return null; }
    else { if (!/^[a-z0-9]{1,14}$/i.test(o.t)) return null; r.t = o.t; ["c", "c2", "c3"].forEach(function (k) { if (hexOr(o[k], "")) r[k] = hexOr(o[k], ""); }); }
    return r;
  }
  function cleanVillage(v) {
    v = v && typeof v === "object" ? v : {}; var o = { v: 1, sky: /^[a-z]{1,12}$/.test(v.sky) ? v.sky : "day", ground: /^[a-z]{1,12}$/.test(v.ground) ? v.ground : "grass", objs: list(v.objs, W), rooms: {} };
    var ids = {}; o.objs.forEach(function (x) { if (x.k === "house") ids[x.id] = 1; });
    Object.keys(v.rooms || {}).forEach(function (id) { if (!ids[id]) return; var r = v.rooms[id] || {}; o.rooms[id] = room(r); }); return o;
    function list(l, w) { return (Array.isArray(l) ? l : []).slice(0, MAXOBJ).map(function (x) { return cleanObj(x, w); }).filter(Boolean); }
    function room(r) { return { wall: hexOr(r.wall, "#ffe3ee"), wall2: hexOr(r.wall2, "#ffffff"), wallP: has("pat", r.wallP) ? r.wallP : "plain", floor: hexOr(r.floor, "#d9a066"), floorT: /^[a-z]{1,10}$/.test(r.floorT) ? r.floorT : "wood", objs: list(r.objs, ROOMW) }; }
  }
  var ROOMW = 1500;
  function uid() { return "o" + Math.floor(Math.random() * 2176782336).toString(36) + (uid.n = (uid.n || 0) + 1).toString(36); }
  function newVillage() {
    var o = [], put = function (k, t, x, y, s, c, c2, c3) { o.push({ id: uid(), k: k, t: t, x: x, y: y, s: s || 1, c: c, c2: c2, c3: c3 }); };
    put("house", "cottage", 420, 560, 1, "#ffd6e5", "#b5545f", "#8b5cf6"); put("house", "town", 1050, 555, 1, "#fff0c2", "#5b7db1", "#e63946"); put("house", "mushroom", 1650, 565, 1, "#fff3d6", "#e63946", "#8a5a33"); put("item", "tree", 730, 560, 1, "#5dbb63"); put("item", "tree", 1370, 555, 1.1, "#4fa85a"); put("item", "bush", 180, 590, 1, "#5dbb63"); put("item", "lamp", 860, 640, 1, "#3b3f4a"); put("item", "flowers", 610, 640, 1, "#ff8fb1"); put("item", "bench", 1240, 680, 1, "#a9713d"); put("item", "pond", 2060, 700, 1, "#8ecae6"); return cleanVillage({ objs: o });
  }
  function newRoom() { var o = [], put = function (t, x, y, s, c, c2, c3) { o.push({ id: uid(), k: "furn", t: t, x: x, y: y, s: s || 1, c: c, c2: c2, c3: c3 }); }; put("window", 420, 300, 1, "#ffffff", "#ff8fb1"); put("picture", 780, 260, 1, "#f2c14e"); put("rug", 720, 800, 1.2, "#c9a0ff", "#ffffff"); put("sofa", 760, 660, 1, "#ff8fb1"); put("plant", 1130, 670, 1, "#5dbb63"); put("lamp", 440, 680, 1, "#ffd166"); return { wall: "#ffe3ee", wall2: "#ffffff", wallP: "plain", floor: "#d9a066", floorT: "wood", objs: o }; }

  /* ======================== the backup file ======================== */
  var FILE = "mes-avatar";
  function backup(store, village, friends) { return JSON.stringify({ app: FILE, v: 1, people: store.list.map(function (x) { return { id: x.id, t: x.t, code: A.encode(x.av) }; }), cur: store.cur, village: cleanVillage(village), friends: (friends || []).map(function (f) { return { id: f.id, t: f.t, code: A.encode(f.av) }; }) }); }
  function readBackup(text) {
    var j; try { j = JSON.parse(text); } catch (e) { return null; } if (!j || j.app !== FILE || !Array.isArray(j.people)) return null;
    function l(x) { return (Array.isArray(x) ? x : []).slice(0, 500).map(function (p) { var av = p && A.decode(p.code); return av ? { id: /^[\w-]{1,40}$/.test(p.id) ? p.id : uid(), t: +p.t || 0, av: av } : null; }).filter(Boolean); }
    return { list: l(j.people), cur: String(j.cur || ""), village: cleanVillage(j.village), friends: l(j.friends) };
  }
  function merge(mine, theirs) {      // both lists together; the same id keeps the newer one
    var by = {}, out = []; mine.concat(theirs).forEach(function (x) { if (!by[x.id]) { by[x.id] = x; out.push(x.id); } else if (x.t > by[x.id].t) by[x.id] = x; }); return out.map(function (id) { return by[id]; }).sort(function (x, y) { return y.t - x.t; });
  }
  // a code or link pasted by the person, or the address of the page
  function readShare(text) { return A.decode(String(text || "").replace(/^.*[#?&]f=/, "")) || A.decode(text); }

  /* the small floating boxes on the picture (name bar, map, arrows): kept as a share of the free room (0 to 1), so they never end up outside it */
  function c01(v) { return v > 0 ? Math.min(1, v) : 0; }
  function floatAt(f, W, H, w, h, m) { return { x: Math.round(m + c01(f.x) * Math.max(0, W - w - 2 * m)), y: Math.round(m + c01(f.y) * Math.max(0, H - h - 2 * m)) }; }
  function floatOf(x, y, W, H, w, h, m) { var a = W - w - 2 * m, b = H - h - 2 * m; return { x: a > 0 ? c01((x - m) / a) : 0, y: b > 0 ? c01((y - m) / b) : 0 }; }
  function mapWidth(w, W, H, ratio, head) { return Math.round(Math.max(Math.min(118, W - 16), Math.min(W - 16, (H * .62 - head) / ratio, w || (W < 520 ? 138 : 200)))); }
  // one step of a walk: moves o at most d towards (x, y); true = there
  function walk(o, x, y, d) { var dx = x - o.x, dy = y - o.y, r = Math.hypot(dx, dy); if (r <= d) { o.x = x; o.y = y; return true; } o.x += dx / r * d; o.y += dy / r * d; return false; }
  // the left edge of the view so that x stays at least m inside it
  function follow(vx, vis, w, x, m) { m = Math.min(m, vis / 2); if (x < vx + m) vx = x - m; else if (x > vx + vis - m) vx = x - vis + m; return vis >= w ? (w - vis) / 2 : Math.max(0, Math.min(w - vis, vx)); }
  return { floatAt: floatAt, floatOf: floatOf, mapWidth: mapWidth, walk: walk, follow: follow, SKIN: SKIN, HAIR: HAIR, EYE: EYE, CLOTH: CLOTH, MAKE: MAKE, METAL: METAL, rng: rng, starter: starter, surprise: surprise, nickname: nickname, describe: describe, findFace: findFace, fromPhoto: fromPhoto, uid: uid, W: W, H: H, HORIZON: HORIZON, ROOMW: ROOMW, MAXOBJ: MAXOBJ, cleanVillage: cleanVillage, newVillage: newVillage, newRoom: newRoom, cleanObj: cleanObj, backup: backup, readBackup: readBackup, merge: merge, readShare: readShare };
});
