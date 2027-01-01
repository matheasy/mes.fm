/* MESPw: pure logic of MES Password Breach Check (mes.fm/password-check). Runs in the browser and in node (tests:
   node tool_apps_src/password-check-tests.js). SHA-1 (own copy, for node / browsers without crypto.subtle), the
   Have I Been Pwned "range" answer parser (k-anonymity: only the first 5 hex characters of the hash are ever sent),
   a rough strength estimate (a small zxcvbn-like pattern search, minimum guesses over the password) and a passphrase
   maker using the EFF short word list 1 (1,296 words, CC BY 3.0 US, Electronic Frontier Foundation;
   its one hyphenated word yo-yo is swapped for yeti so every word is plain a-z). */
(function (root) {
	'use strict';
	var P = {};

	/* ---------- bytes / hex / SHA-1 ---------- */
	function utf8(s) {
		if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
		var b = Buffer.from(s, 'utf8'); return new Uint8Array(b);
	}
	function hex(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += (u8[i] < 16 ? '0' : '') + u8[i].toString(16); return s.toUpperCase(); }
	function sha1(bytes) {
		var ml = bytes.length, nb = ((ml + 8) >> 6) + 1, w = new Uint32Array(nb * 16), i;
		for (i = 0; i < ml; i++) w[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
		w[ml >> 2] |= 0x80 << (24 - (ml & 3) * 8);
		w[nb * 16 - 1] = (ml * 8) >>> 0; w[nb * 16 - 2] = Math.floor(ml / 0x20000000);
		var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0, x = new Uint32Array(80);
		for (var blk = 0; blk < nb; blk++) {
			for (i = 0; i < 16; i++) x[i] = w[blk * 16 + i];
			for (i = 16; i < 80; i++) { var t = x[i - 3] ^ x[i - 8] ^ x[i - 14] ^ x[i - 16]; x[i] = (t << 1) | (t >>> 31); }
			var a = h0, b = h1, c = h2, d = h3, e = h4;
			for (i = 0; i < 80; i++) {
				var f, k;
				if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; } else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
				else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; } else { f = b ^ c ^ d; k = 0xCA62C1D6; }
				var tmp = (((a << 5) | (a >>> 27)) + f + e + k + x[i]) >>> 0;
				e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
			}
			h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
		}
		var out = new Uint8Array(20);
		[h0, h1, h2, h3, h4].forEach(function (v, j) { out[j * 4] = v >>> 24; out[j * 4 + 1] = (v >>> 16) & 255; out[j * 4 + 2] = (v >>> 8) & 255; out[j * 4 + 3] = v & 255; });
		return out;
	}
	P.utf8 = utf8; P.hex = hex;
	P.sha1Hex = function (s) { return hex(sha1(utf8(s))); };
	/* Promise of the uppercase SHA-1 hex: Web Crypto when there, else the copy above. */
	P.hash = function (s) {
		var c = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : null;
		if (c) return c.subtle.digest('SHA-1', utf8(s)).then(function (d) { return hex(new Uint8Array(d)); }, function () { return P.sha1Hex(s); });
		return Promise.resolve(P.sha1Hex(s));
	};
	P.split = function (h) { h = String(h).toUpperCase(); return { prefix: h.slice(0, 5), suffix: h.slice(5) }; };
	P.API = 'https://api.pwnedpasswords.com/range/';
	P.rangeUrl = function (prefix) { if (!/^[0-9A-F]{5}$/.test(prefix)) throw new Error('bad prefix'); return P.API + prefix; };

	/* ---------- the range answer: "SUFFIX:COUNT" lines; padding lines have count 0 ---------- */
	P.parseRange = function (text) {
		var m = {}, lines = String(text).split(/\r?\n/), real = 0, pad = 0;
		lines.forEach(function (l) {
			var mm = /^([0-9A-Fa-f]{35}):(\d+)\s*$/.exec(l); if (!mm) return;
			var n = parseInt(mm[2], 10); if (n > 0) { m[mm[1].toUpperCase()] = n; real++; } else pad++;
		});
		return { map: m, real: real, pad: pad };
	};
	P.countIn = function (text, suffix) { return P.parseRange(text).map[String(suffix).toUpperCase()] || 0; };

	/* ---------- strength ---------- */
	var COMMON = ('123456 password 123456789 12345678 12345 qwerty 1234567 111111 123123 1234567890 abc123 password1 iloveyou 1q2w3e4r 000000 ' +
		'qwerty123 zaq12wsx dragon sunshine princess letmein 654321 monkey 27653 1qaz2wsx 123321 qwertyuiop superman asdfghjkl trustno1 ' +
		'football baseball welcome admin master shadow michael jennifer hunter killer batman 666666 7777777 121212 football1 passw0rd ' +
		'charlie donald login starwars whatever freedom hello secret solo access flower mustang hottie loveme zxcvbnm ninja azerty ' +
		'password123 qazwsx 112233 123qwe aa123456 pokemon cookie computer michelle jordan tigger soccer pepper ginger summer winter ' +
		'iloveyou1 princess1 abcdef abcd1234 a123456 987654321 qwe123 1111 0000 1234 changeme default guest test test123 admin123 ' +
		'samsung google internet chocolate maggie buster daniel andrew joshua matthew thomas robert harley ranger orange banana apple').split(' ');
	var CRANK = {}; COMMON.forEach(function (w, i) { if (!(w in CRANK)) CRANK[w] = i + 1; });
	var EXTRA = ('love pass word secret money dragon monkey summer winter spring autumn hello welcome admin master shadow sunshine princess ' +
		'football baseball soccer hockey batman superman angel baby family friend forever happy lucky magic music angel daniel michael ' +
		'jordan ashley jessica jennifer charlie thomas robert david james john mike chris anna maria sarah emma olivia sophia god jesus ' +
		'qwerty login user test guest dog cat lion tiger bear eagle star moon sun sky blue red green black white pink purple orange ' +
		'apple banana cherry cookie pizza coffee beer school house home car cool killer hunter ninja pokemon minecraft fortnite iphone ' +
		'samsung google facebook letmein trust freedom heart life live dream peace power rock stone fire water earth ice snow rain').split(' ');
	P.WORDS = 'acid acorn acre acts afar affix aged agent agile aging agony ahead aide aids aim ajar alarm alias alibi alien alike alive aloe aloft aloha alone amend amino ample amuse angel anger angle ankle apple april apron aqua area arena argue arise armed armor army aroma array arson art ashen ashes atlas atom attic audio avert avoid awake award awoke axis bacon badge bagel baggy baked baker balmy banjo barge barn bash basil bask batch bath baton bats blade blank blast blaze bleak blend bless blimp blink bloat blob blog blot blunt blurt blush boast boat body boil bok bolt boned boney bonus bony book booth boots boss botch both boxer breed bribe brick bride brim bring brink brisk broad broil broke brook broom brush buck bud buggy bulge bulk bully bunch bunny bunt bush bust busy buzz cable cache cadet cage cake calm cameo canal candy cane canon cape card cargo carol carry carve case cash cause cedar chain chair chant chaos charm chase cheek cheer chef chess chest chew chief chili chill chip chomp chop chow chuck chump chunk churn chute cider cinch city civic civil clad claim clamp clap clash clasp class claw clay clean clear cleat cleft clerk click cling clink clip cloak clock clone cloth cloud clump coach coast coat cod coil coke cola cold colt coma come comic comma cone cope copy coral cork cost cot couch cough cover cozy craft cramp crane crank crate crave crawl crazy creme crepe crept crib cried crisp crook crop cross crowd crown crumb crush crust cub cult cupid cure curl curry curse curve curvy cushy cut cycle dab dad daily dairy daisy dance dandy darn dart dash data date dawn deaf deal dean debit debt debug decaf decal decay deck decor decoy deed delay denim dense dent depth derby desk dial diary dice dig dill dime dimly diner dingy disco dish disk ditch ditzy dizzy dock dodge doing doll dome donor donut dose dot dove down dowry doze drab drama drank draw dress dried drift drill drive drone droop drove drown drum dry duck duct dude dug duke duo dusk dust duty dwarf dwell eagle early earth easel east eaten eats ebay ebony ebook echo edge eel eject elbow elder elf elk elm elope elude elves email emit empty emu enter entry envoy equal erase error erupt essay etch evade even evict evil evoke exact exit fable faced fact fade fall false fancy fang fax feast feed femur fence fend ferry fetal fetch fever fiber fifth fifty film filth final finch fit five flag flaky flame flap flask fled flick fling flint flip flirt float flock flop floss flyer foam foe fog foil folic folk food fool found fox foyer frail frame fray fresh fried frill frisk from front frost froth frown froze fruit gag gains gala game gap gas gave gear gecko geek gem genre gift gig gills given giver glad glass glide gloss glove glow glue goal going golf gong good gooey goofy gore gown grab grain grant grape graph grasp grass grave gravy gray green greet grew grid grief grill grip grit groom grope growl grub grunt guide gulf gulp gummy guru gush gut guy habit half halo halt happy harm hash hasty hatch hate haven hazel hazy heap heat heave hedge hefty help herbs hers hub hug hula hull human humid hump hung hunk hunt hurry hurt hush hut ice icing icon icy igloo image ion iron islam issue item ivory ivy jab jam jaws jazz jeep jelly jet jiffy job jog jolly jolt jot joy judge juice juicy july jumbo jump junky juror jury keep keg kept kick kilt king kite kitty kiwi knee knelt koala kung ladle lady lair lake lance land lapel large lash lasso last latch late lazy left legal lemon lend lens lent level lever lid life lift lilac lily limb limes line lint lion lip list lived liver lunar lunch lung lurch lure lurk lying lyric mace maker malt mama mango manor many map march mardi marry mash match mate math moan mocha moist mold mom moody mop morse most motor motto mount mouse mousy mouth move movie mower mud mug mulch mule mull mumbo mummy mural muse music musky mute nacho nag nail name nanny nap navy near neat neon nerd nest net next niece ninth nutty oak oasis oat ocean oil old olive omen onion only ooze opal open opera opt otter ouch ounce outer oval oven owl ozone pace pagan pager palm panda panic pants panty paper park party pasta patch path patio payer pecan penny pep perch perky perm pest petal petri petty photo plank plant plaza plead plot plow pluck plug plus poach pod poem poet pogo point poise poker polar polio polka polo pond pony poppy pork poser pouch pound pout power prank press print prior prism prize probe prong proof props prude prune pry pug pull pulp pulse puma punch punk pupil puppy purr purse push putt quack quake query quiet quill quilt quit quota quote rabid race rack radar radio raft rage raid rail rake rally ramp ranch range rank rant rash raven reach react ream rebel recap relax relay relic remix repay repel reply rerun reset rhyme rice rich ride rigid rigor rinse riot ripen rise risk ritzy rival river roast robe robin rock rogue roman romp rope rover royal ruby rug ruin rule runny rush rust rut sadly sage said saint salad salon salsa salt same sandy santa satin sauna saved savor sax say scale scam scan scare scarf scary scoff scold scoop scoot scope score scorn scout scowl scrap scrub scuba scuff sect sedan self send sepia serve set seven shack shade shady shaft shaky sham shape share sharp shed sheep sheet shelf shell shine shiny ship shirt shock shop shore shout shove shown showy shred shrug shun shush shut shy sift silk silly silo sip siren sixth size skate skew skid skier skies skip skirt skit sky slab slack slain slam slang slash slate slaw sled sleek sleep sleet slept slice slick slimy sling slip slit slob slot slug slum slurp slush small smash smell smile smirk smog snack snap snare snarl sneak sneer sniff snore snort snout snowy snub snuff speak speed spend spent spew spied spill spiny spoil spoke spoof spool spoon sport spot spout spray spree spur squad squat squid stack staff stage stain stall stamp stand stank stark start stash state stays steam steep stem step stew stick sting stir stock stole stomp stony stood stool stoop stop storm stout stove straw stray strut stuck stud stuff stump stung stunt suds sugar sulk surf sushi swab swan swarm sway swear sweat sweep swell swept swim swing swipe swirl swoop swore syrup tacky taco tag take tall talon tamer tank taper taps tarot tart task taste tasty taunt thank thaw theft theme thigh thing think thong thorn those throb thud thumb thump thus tiara tidal tidy tiger tile tilt tint tiny trace track trade train trait trap trash tray treat tree trek trend trial tribe trick trio trout truce truck trump trunk try tug tulip tummy turf tusk tutor tutu tux tweak tweet twice twine twins twirl twist uncle uncut undo unify union unit untie upon upper urban used user usher utter value vapor vegan venue verse vest veto vice video view viral virus visa visor vixen vocal voice void volt voter vowel wad wafer wager wages wagon wake walk wand wasp watch water wavy wheat whiff whole whoop wick widen widow width wife wifi wilt wimp wind wing wink wipe wired wiry wise wish wispy wok wolf womb wool woozy word work worry wound woven wrath wreck wrist xerox yahoo yam yard year yeast yelp yield yeti yodel yoga yoyo yummy zebra zero zesty zippy zone zoom'.split(' ');
	var DICT = {}; P.WORDS.forEach(function (w, i) { DICT[w] = 1296; }); EXTRA.forEach(function (w) { DICT[w] = 300; }); COMMON.forEach(function (w) { if (/^[a-z]+$/.test(w)) DICT[w] = Math.min(DICT[w] || 1e9, CRANK[w] + 10); });
	var LEET = { '4': 'a', '@': 'a', '8': 'b', '3': 'e', '6': 'g', '1': 'i', '!': 'i', '0': 'o', '$': 's', '5': 's', '7': 't', '+': 't', '2': 'z', '9': 'g' };
	var ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'qazwsxedcrfvtgbyhnujmikolp', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p'];
	function classPool(ch) { if (/[a-z]/.test(ch)) return 26; if (/[A-Z]/.test(ch)) return 26; if (/[0-9]/.test(ch)) return 10; if (/[ -~]/.test(ch)) return 33; return 100; }
	function poolOf(s) {
		var p = 0; if (/[a-z]/.test(s)) p += 26; if (/[A-Z]/.test(s)) p += 26; if (/[0-9]/.test(s)) p += 10; if (/[ -\/:-@\[-`{-~]/.test(s)) p += 33; if (/[^\x00-\x7f]/.test(s)) p += 100;
		return Math.max(p, 1);
	}
	P.poolOf = poolOf;
	function caseMult(sub) { if (sub === sub.toLowerCase()) return 1; if (sub === sub.toUpperCase() || /^[A-Z][^A-Z]*$/.test(sub)) return 2; return Math.pow(2, Math.min(sub.length, 10)) / 4; }
	function lg(x) { return Math.log(x) / Math.LN10; }
	function lfact(n) { var s = 0; for (var i = 2; i <= n; i++) s += lg(i); return s; }
	function isSeq(s) {
		if (s.length < 3) return 0; var d = s.charCodeAt(1) - s.charCodeAt(0); if (Math.abs(d) !== 1) return 0;
		for (var i = 2; i < s.length; i++) if (s.charCodeAt(i) - s.charCodeAt(i - 1) !== d) return 0;
		return /^[a-z]+$|^[A-Z]+$|^[0-9]+$/.test(s) ? (/[0-9]/.test(s) ? 10 : 26) : 0;
	}
	function onRow(s) { if (s.length < 4) return false; var l = s.toLowerCase(); return ROWS.some(function (r) { return r.indexOf(l) >= 0 || r.split('').reverse().join('').indexOf(l) >= 0; }); }
	/* every pattern found in the password: {i, j (exclusive), g (guesses), kind, token} */
	P.matches = function (pw) {
		var out = [], n = pw.length, low = pw.toLowerCase(), i, j;
		var unl = low.split('').map(function (c) { return LEET[c] || c; }).join('');
		for (i = 0; i < n; i++) for (j = i + 3; j <= n; j++) {
			var sub = pw.slice(i, j), l = low.slice(i, j), u = unl.slice(i, j);
			var lt = (l.match(/[^a-z]/g) || []).length; if (lt > 2 || lt * 3 > l.length || !/^[a-z]/.test(l)) u = l;   /* leet only for mostly-letter chunks that start with a letter */
			if (j - i >= 3 && DICT[l]) out.push({ i: i, j: j, g: DICT[l] * caseMult(sub), kind: 'word', token: sub });
			else if (j - i >= 3 && u !== l && DICT[u]) out.push({ i: i, j: j, g: DICT[u] * caseMult(sub) * 4, kind: 'leet', token: sub });
			if (CRANK[l] && j - i >= 4) out.push({ i: i, j: j, g: CRANK[l] * caseMult(sub), kind: 'common', token: sub });
			var sq = isSeq(sub); if (sq) out.push({ i: i, j: j, g: sq * 2 * (j - i), kind: 'sequence', token: sub });
			if (j - i >= 4 && j - i <= 12 && P.wordLike(u) && !DICT[l] && !DICT[u]) out.push({ i: i, j: j, g: 3e4 * caseMult(sub) * (u !== l ? 4 : 1), kind: u !== l ? 'leet' : 'word', token: sub });
			if (onRow(sub)) out.push({ i: i, j: j, g: 40 * (j - i), kind: 'keyboard', token: sub });
			if (/^(.)\1+$/.test(sub)) out.push({ i: i, j: j, g: classPool(sub[0]) * (j - i), kind: 'repeat', token: sub });
			var rm = /^(.{2,}?)\1+$/.exec(sub); if (rm && j - i >= 4 && !/^(.)\1+$/.test(sub)) out.push({ i: i, j: j, g: Math.pow(poolOf(rm[1]), Math.min(rm[1].length, 4)) * 2 * (sub.length / rm[1].length), kind: 'repeat', token: sub });
			if (j - i === 4 && /^(19\d\d|20[0-3]\d)$/.test(sub)) out.push({ i: i, j: j, g: 140, kind: 'year', token: sub });
			if ((j - i === 6 || j - i === 8) && /^\d+$/.test(sub) && P.looksDate(sub)) out.push({ i: i, j: j, g: 365 * 140, kind: 'date', token: sub });
			if (j - i >= 8 && /^\d{2,4}[-\/.]\d{1,2}[-\/.]\d{2,4}$/.test(sub)) out.push({ i: i, j: j, g: 365 * 140 * 3, kind: 'date', token: sub });
		}
		return out;
	};
	/* letters that read like an English word (enough vowels, no long consonant runs): counted as a word from a ~30,000-word list */
	P.wordLike = function (s) {
		if (!/^[a-z]+$/.test(s)) return false; var v = (s.match(/[aeiouy]/g) || []).length;
		return v * 3 >= s.length && v * 5 <= s.length * 3 && !/[^aeiouy]{4}/.test(s) && !/(.)\1\1/.test(s);
	};
	P.looksDate = function (d) {
		function okMD(m, dd) { return m >= 1 && m <= 12 && dd >= 1 && dd <= 31; }
		if (d.length === 8) { var y1 = +d.slice(4), y2 = +d.slice(0, 4); return (y1 >= 1900 && y1 <= 2039 && (okMD(+d.slice(0, 2), +d.slice(2, 4)) || okMD(+d.slice(2, 4), +d.slice(0, 2)))) || (y2 >= 1900 && y2 <= 2039 && okMD(+d.slice(4, 6), +d.slice(6))); }
		var a = +d.slice(0, 2), b = +d.slice(2, 4); return okMD(a, b) || okMD(b, a);
	};
	/* Minimum guesses over the whole password: dynamic programming over matches + brute-force runs. */
	P.estimate = function (pw) {
		pw = String(pw); var n = pw.length;
		if (!n) return { guesses: 0, lg: 0, seq: [], bits: 0 };
		var ms = P.matches(pw), best = new Array(n + 1), i;
		best[0] = { l: 0, k: 0, seq: [] };
		for (var j = 1; j <= n; j++) {
			var cand = null;
			function consider(prev, add, part, isBrute) {
				if (!prev) return; var k = prev.k, seq = prev.seq.slice();
				if (isBrute && seq.length && seq[seq.length - 1].kind === 'brute') { var last = seq.pop(); part = { i: last.i, j: part.j, kind: 'brute', token: pw.slice(last.i, part.j), lg: last.lg + add }; add = part.lg - last.lg; }
				else k++;
				var tot = prev.l + add; if (!isBrute) part.lg = add; else if (part.lg == null) part.lg = add;
				seq.push(part);
				var score = tot + lfact(k);
				if (!cand || score < cand.s) cand = { l: tot, k: k, seq: seq, s: score };
			}
			consider(best[j - 1], lg(Math.max(classPool(pw[j - 1]), 10)), { i: j - 1, j: j, kind: 'brute', token: pw[j - 1] }, true);
			ms.forEach(function (m) { if (m.j === j) consider(best[m.i], lg(Math.max(m.g, 1)), { i: m.i, j: m.j, kind: m.kind, token: m.token }, false); });
			best[j] = cand;
		}
		var b = best[n], L = b.l + lfact(b.k);
		L = Math.min(L, n * lg(poolOf(pw)));
		if (CRANK[pw.toLowerCase()]) L = Math.min(L, lg(CRANK[pw.toLowerCase()] * caseMult(pw)));
		L = Math.max(L, 0);
		return { lg: L, guesses: Math.pow(10, L), bits: L / lg(2), seq: b.seq };
	};
	P.RATES = { online: 10, slow: 1e4, fast: 1e10 };
	P.score = function (L) { return L < 8 ? 0 : L < 11 ? 1 : L < 14 ? 2 : L < 17 ? 3 : 4; };
	P.SCORE_WORDS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
	P.timeText = function (sec) {
		if (!(sec >= 1)) return 'instantly';
		var u = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30.44, 'day'], [12, 'month'], [100, 'year']], v = sec, name = 'second';
		for (var i = 0; i < u.length; i++) { if (v < u[i][0]) { name = u[i][1]; break; } v /= u[i][0]; name = i + 1 < u.length ? u[i + 1][1] : 'century'; }
		if (name === 'century') { var yrs = sec / 31557600; if (yrs > 1.4e10) return 'longer than the age of the universe'; if (yrs >= 1e6) return Math.round(yrs / 1e6).toLocaleString('en-US') + ' million years'; return 'centuries'; }
		var r = Math.round(v); return r + ' ' + name + (r === 1 ? '' : 's');
	};
	P.HINTS = {
		common: 'It is one of the most common passwords: attackers try these first.',
		word: 'It is built from ordinary words or names, which are in every guessing list.',
		leet: 'Swapping letters for look-alike numbers or symbols (p@ssw0rd) does not fool attackers.',
		sequence: 'Runs like abc or 123 are guessed very early.',
		keyboard: 'Keyboard patterns like qwerty or 1qaz are guessed very early.',
		repeat: 'Repeats like aaa or abcabc add almost nothing.',
		year: 'Years are easy to guess, especially birth years.',
		date: 'Dates (birthdays, anniversaries) are easy to guess.'
	};
	P.analyze = function (pw) {
		pw = String(pw); var e = P.estimate(pw), kinds = {}, tips = [], n = Array.from(pw).length;
		e.seq.forEach(function (s) { if (s.kind !== 'brute') kinds[s.kind] = 1; });
		var nw = e.seq.filter(function (s) { return s.kind === 'word'; }).length;
		if (nw >= 4 && e.lg >= 17) delete kinds.word;   /* a passphrase of several random words is the good kind of "words" */
		Object.keys(P.HINTS).forEach(function (k) { if (kinds[k]) tips.push(P.HINTS[k]); });
		if (n && n < 8) tips.unshift('It is short. Use at least 12 characters, or 5 or more random words.');
		else if (n && n < 12 && e.lg < 14) tips.push('Making it longer helps more than adding symbols.');
		if (/^[A-Z][a-z]+\d+[!.?]?$/.test(pw)) tips.push('A capital first letter and numbers at the end is the pattern most people use, so it is tried first.');
		var sets = { lower: /[a-z]/.test(pw), upper: /[A-Z]/.test(pw), digit: /[0-9]/.test(pw), symbol: /[ -\/:-@\[-`{-~]/.test(pw), other: /[^\x00-\x7f]/.test(pw) };
		var t = {}; Object.keys(P.RATES).forEach(function (k) { t[k] = P.timeText(e.guesses / P.RATES[k]); });
		return { length: n, sets: sets, pool: poolOf(pw), guesses: e.guesses, lg: e.lg, bits: e.bits, score: P.score(e.lg), word: P.SCORE_WORDS[P.score(e.lg)], times: t, tips: tips, seq: e.seq };
	};

	/* ---------- passphrase ---------- */
	/* rnd(n) -> a uniform whole number 0..n-1 (crypto.getRandomValues in the page) */
	P.cryptoRandom = function (n) {
		var lim = 65536 - (65536 % n), a = new Uint16Array(1);
		do { crypto.getRandomValues(a); } while (a[0] >= lim);
		return a[0] % n;
	};
	P.passphrase = function (o, rnd) {
		o = o || {}; rnd = rnd || P.cryptoRandom;
		var n = Math.max(3, Math.min(10, o.words || 6)), sep = o.sep == null ? '-' : o.sep, out = [];
		for (var i = 0; i < n; i++) { var w = P.WORDS[rnd(P.WORDS.length)]; out.push(o.caps ? w.charAt(0).toUpperCase() + w.slice(1) : w); }
		if (o.digit) { var at = rnd(n); out[at] = out[at] + rnd(10); }
		return out.join(sep);
	};
	P.passphraseBits = function (o) { o = o || {}; var n = Math.max(3, Math.min(10, o.words || 6)); return n * Math.log2(P.WORDS.length) + (o.digit ? Math.log2(10 * n) : 0); };
	/* "Pass1234" -> "P••••••4" for the list view (never shows the middle) */
	P.mask = function (pw) { var a = Array.from(String(pw)); if (a.length <= 2) return a.map(function () { return '•'; }).join(''); return a[0] + new Array(Math.min(a.length - 2, 12) + 1).join('•') + a[a.length - 1]; };
	P.parseList = function (text, max) { var seen = {}, out = []; String(text).split(/\r?\n/).forEach(function (l) { if (l === '' || seen[l]) return; seen[l] = 1; out.push(l); }); return out.slice(0, max || 100); };

	if (typeof module !== 'undefined' && module.exports) module.exports = P;
	root.MESPw = P;
})(typeof self !== 'undefined' ? self : this);

/* MESVault: the vault behind MES Keys (mes.fm/keys, its offline reader and the MES Keys apps). No page code in here; runs in the
   browser and in node (tests: node tool_apps_src/keys-tests.js). Needs Web Crypto and MESVault.argon2 = hash-wasm's argon2id().

   VAULT FILE, version 1 (a JSON text file, ending .meskeys):
     { "format": "mes-keys-vault", "v": 1, "id": <16 random bytes>, "rev": <counts up with every save>,
       "locks": [ {"id", "kdf": "argon2id", "m": KiB, "t": passes, "p": lanes, "salt": 16 bytes, "iv": 12 bytes, "key": <vault key, sealed>}
                  or {"id", "kdf": "hkdf-sha256", "salt", "iv", "key"}  (a device key: 32 random bytes kept by a phone's keychain) ],
       "index": {"iv", "ct"}, "blobs": { "<random id>": {"iv", "ct"} }, "sum": <SHA-256 of everything above> }
     Bytes are base64. Everything about the items (names, folders, tags, file names, dates, password labels) is inside "index";
     the secrets and files themselves are in "blobs", one each. What a stranger can see: that it is a MES Keys vault, how many
     passwords and items it has, and roughly how big each is.
   KEYS: one random 256-bit vault key per vault. AES-256-GCM (fresh random 96-bit iv every time) seals the index and the blobs with it.
     Each password goes through Argon2id (its own salt) to a 256-bit key that seals a copy of the vault key: a "lock". So several
     passwords open one vault, and one can be added or removed without touching the items.
   KEY FILE (since MES Keys 1.1): a lock may need a file as well as its password: {"kdf": "argon2id+file", "file": <id of the key file>, ...}.
     The file's 32 random bytes go into the same Argon2id as its "secret" input (RFC 9106, K), so without the file not one password can
     even be tried. A vault with such a lock says "v": 2, so MES Keys 1.0 answers "made by a newer MES Keys"; nothing else changes and
     the seals keep saying 1. The key file is a small text file (keyFileText below). A stranger can see that a vault wants a key file,
     and with the file in hand that the two belong together.
   NOTHING CAN BE SWAPPED: every seal is bound (GCM additional data) to its place: vault id, purpose, lock id + settings, blob id, rev.
     A blob gets a new id whenever it is saved and the index lists the ids, so an old blob cannot be put back unnoticed. Only a whole
     older copy of the file can stand in for a newer one; rev and the date inside show that.
   ITEM PASSWORD: the blob's content is sealed once more with a key from that password (its own Argon2id salt).
   PLAINTEXT FRAME: uint32 header length, uint32 data length, header JSON, data, zero padding (hides exact lengths a little).
   "sum" is no protection against a person (anyone can recompute it); it finds copying errors before a password is asked for. */
(function (root) {
	"use strict";
	var S = {}, FORMAT = "mes-keys-vault", V = 1, KF = "argon2id+file";
	S.FORMAT = FORMAT; S.VERSION = 2; S.EXT = ".meskeys";
	S.KDF = { m: 65536, t: 3, p: 4 };                       // RFC 9106's second recommended setting: 64 MiB, 3 passes, 4 lanes
	S.LIMIT = { m: 1048576, t: 24, p: 16, locks: 12 };      // a file asking for more is refused, not tried (it could hang the computer)
	S.argon2 = null;                                        // set by the page: hashwasm.argon2id
	function fail(code, msg) { var e = new Error(msg); e.code = code; return e; }
	S.fail = fail;

	/* ---------- bytes ---------- */
	var te = new TextEncoder();
	function utf8(s) { return te.encode(s); }
	function text(b) { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
	function rnd(n) { var b = new Uint8Array(n); root.crypto.getRandomValues(b); return b; }
	function b64(b) { var s = "", i; for (i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
	function unb64(s) {
		if (typeof s !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4) throw fail("format", "Damaged data in the vault file.");
		var r = atob(s), b = new Uint8Array(r.length), i; for (i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b;
	}
	function hex(b) { return Array.prototype.map.call(b, function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }
	function newId() { return hex(rnd(8)); }
	function wipe(b) { if (b && b.fill) b.fill(0); }
	S.utf8 = utf8; S.text = text; S.random = rnd; S.b64 = b64; S.unb64 = unb64; S.hex = hex; S.newId = newId; S.wipe = wipe;

	/* own small SHA-256: the key finder needs thousands of quick checks, which Web Crypto's promises are too slow for */
	var K = [], H0 = [];
	(function () { var n = 2, c = 0; function fr(x) { return ((x - Math.floor(x)) * 4294967296) | 0; } while (c < 64) { var ok = true; for (var f = 2; f * f <= n; f++) if (n % f === 0) { ok = false; break; } if (ok) { if (c < 8) H0.push(fr(Math.pow(n, 1 / 2))); K.push(fr(Math.pow(n, 1 / 3))); c++; } n++; } })();
	S.sha256 = function (m) {
		var l = m.length, n = ((l + 8 >> 6) + 1) * 64, b = new Uint8Array(n), h = H0.slice(), w = new Int32Array(64), i, j; b.set(m); b[l] = 128;
		var dv = new DataView(b.buffer); dv.setUint32(n - 4, l * 8 >>> 0); dv.setUint32(n - 8, Math.floor(l / 536870912));
		for (i = 0; i < n; i += 64) {
			for (j = 0; j < 16; j++) w[j] = dv.getInt32(i + j * 4);
			for (; j < 64; j++) { var x = w[j - 15], y = w[j - 2]; w[j] = (w[j - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[j - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10)) | 0; }
			var a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], o = h[6], q = h[7];
			for (j = 0; j < 64; j++) {
				var t1 = (q + ((f >>> 6 | f << 26) ^ (f >>> 11 | f << 21) ^ (f >>> 25 | f << 7)) + (f & g ^ ~f & o) + K[j] + w[j]) | 0;
				var t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c ^ a & d ^ c & d)) | 0;
				q = o; o = g; g = f; f = e + t1 | 0; e = d; d = c; c = a; a = t1 + t2 | 0;
			}
			h[0] = h[0] + a | 0; h[1] = h[1] + c | 0; h[2] = h[2] + d | 0; h[3] = h[3] + e | 0; h[4] = h[4] + f | 0; h[5] = h[5] + g | 0; h[6] = h[6] + o | 0; h[7] = h[7] + q | 0;
		}
		var out = new Uint8Array(32), od = new DataView(out.buffer); for (i = 0; i < 8; i++) od.setInt32(i * 4, h[i]); return out;
	};

	/* ---------- keys ---------- */
	S.normPass = function (p) { return String(p).normalize("NFKC"); };
	function aesKey(raw) { return root.crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]); }
	function seal(key, plain, aad) { var iv = rnd(12); return root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: utf8(aad) }, key, plain).then(function (ct) { return { iv: b64(iv), ct: b64(new Uint8Array(ct)) }; }); }
	function unseal(key, box, aad) { return Promise.resolve().then(function () { return root.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv), additionalData: utf8(aad) }, key, unb64(box.ct)); }).then(function (b) { return new Uint8Array(b); }, function () { throw fail("seal", "This part of the vault does not match its seal."); }); }
	/* ---------- the key file: 32 random bytes in a text file that can be checked by itself ---------- */
	function keyFileId(key) { return hex(S.sha256(utf8("mes-keys key file id|" + hex(key)))).slice(0, 16); }
	S.newKeyFile = function () { var k = rnd(32); return { id: keyFileId(k), key: k }; };
	S.keyFileText = function (kf) { return "MES-KEYS-KEY-FILE 1\r\nid " + kf.id + "\r\nkey " + hex(kf.key) + "\r\n\r\nThis file and a password together open a MES Keys vault. Do not change it.\r\nKeep it away from the vault and from the password, and keep a second copy.\r\n"; };
	/* bytes or text -> {id, key}; null = something else; throws if it is a key file but a damaged one (the id is also its check) */
	S.readKeyFile = function (b) {
		if (b instanceof Uint8Array) { if (b.length > 4096) return null; try { b = text(b); } catch (e) { return null; } }
		b = String(b).replace(/^\uFEFF/, ""); if (b.indexOf("MES-KEYS-KEY-FILE") !== 0) return null;
		if (!/^MES-KEYS-KEY-FILE 1\s/.test(b)) throw fail("newer", "This key file was made by a newer MES Keys. Reload the page or update the app.");
		var i = /^id ([0-9a-f]{16})\s*$/m.exec(b), k = /^key ([0-9a-f]{64})\s*$/m.exec(b), key = k && Uint8Array.from(k[1].match(/../g), function (x) { return parseInt(x, 16); });
		if (!i || !k || keyFileId(key) !== i[1]) throw fail("keyfile", "This key file is damaged. Use its second copy."); return { id: i[1], key: key };
	};
	/* which key files a vault asks for, and whether some password opens it alone */
	S.keyFiles = function (f) { return f.locks.filter(function (l) { return l.kdf === KF; }).map(function (l) { return l.file; }).filter(function (x, i, a) { return a.indexOf(x) === i; }); };
	S.lockFile = function (f, id) { var l = f.locks.filter(function (x) { return x.id === id; })[0]; return (l && l.kdf === KF && l.file) || ""; };
	S.fileOnly = function (f) { return f.locks.every(function (l) { return l.kdf !== "argon2id"; }); };

	function isPass(l) { return l.kdf === "argon2id" || l.kdf === KF; }
	function kdfOk(l) { if (l.kdf === KF && !/^[0-9a-f]{16}$/.test(l.file)) return false; return isPass(l) ? [["m", 8192], ["t", 1], ["p", 1]].every(function (x) { return Number.isInteger(l[x[0]]) && l[x[0]] >= x[1] && l[x[0]] <= S.LIMIT[x[0]]; }) : l.kdf === "hkdf-sha256"; }
	function passKey(l, secret, kf) {
		if (l.kdf === "hkdf-sha256") {
			return root.crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]).then(function (k) { return root.crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: unb64(l.salt), info: utf8("mes-keys device lock") }, k, 256); }).then(function (b) { return aesKey(b); });
		}
		if (!S.argon2) return Promise.reject(fail("noargon", "This browser can't run the password lock (Argon2). It needs WebAssembly, which may be switched off here."));
		var a = { password: utf8(S.normPass(secret)), salt: unb64(l.salt), memorySize: l.m, iterations: l.t, parallelism: l.p, hashLength: 32, outputType: "binary" };
		if (l.kdf === KF) { if (!kf || kf.key.length !== 32) return Promise.reject(fail("needfile", "The key file is missing.")); a.secret = kf.key; }
		return Promise.resolve(S.argon2(a)).then(function (raw) { return aesKey(raw).then(function (k) { wipe(raw); return k; }); });
	}
	function lockAad(vid, l) { return [FORMAT, V, vid, "lock", l.id, l.kdf, l.m || 0, l.t || 0, l.p || 0, l.salt].concat(l.kdf === KF ? [l.file] : []).join("|"); }
	function makeLock(vid, raw, secret, kdf, kf) {
		var l = secret instanceof Uint8Array ? { id: newId(), kdf: "hkdf-sha256", salt: b64(rnd(16)) } : { id: newId(), kdf: "argon2id", m: (kdf || S.KDF).m, t: (kdf || S.KDF).t, p: (kdf || S.KDF).p, salt: b64(rnd(16)) };
		if (kf && !(secret instanceof Uint8Array)) { l.kdf = KF; l.file = kf.id; }
		return passKey(l, secret, kf).then(function (k) { return seal(k, raw, lockAad(vid, l)); }).then(function (x) { l.iv = x.iv; l.key = x.ct; return l; });
	}
	/* the vault key itself, from one password (or device key). Tried on every lock of that kind, one after the other. kfs = the key files at
	   hand: a lock that wants one is tried only with its own file. */
	function findKey(file, secret, kfs) {
		var dev = secret instanceof Uint8Array, all = file.locks.filter(function (l) { return isPass(l) !== dev; }), i = 0; kfs = kfs || [];
		function kfOf(l) { return kfs.filter(function (k) { return k.id === l.file; })[0]; }
		var ls = all.filter(function (l) { return l.kdf !== KF || kfOf(l); }), missing = ls.length < all.length;
		if (!dev && (typeof secret !== "string" || !secret)) return Promise.reject(fail("wrong", "Type the password first."));
		function next() {
			if (i >= ls.length) return Promise.reject(!missing ? fail("wrong", "That password does not open this vault.") : !ls.length ? fail("needfile", kfs.length ? "That key file belongs to another vault. Choose the right one." : "This vault also needs its key file. Choose the file first.") : fail("needfile", "That password does not open this vault by itself. If it goes with a key file, choose that file too."));
			var l = ls[i++], kf = l.kdf === KF ? kfOf(l) : null;
			return passKey(l, secret, kf).then(function (k) { return unseal(k, { iv: l.iv, ct: l.key }, lockAad(file.id, l)); }).then(function (raw) {
				if (raw.length !== 32) throw fail("tampered", "This vault file has been changed or damaged."); return { raw: raw, lock: l.id, kf: kf };
			}, function (e) { if (e.code !== "seal") throw e; return next(); });
		}
		return next();
	}

	/* ---------- plaintext frame ---------- */
	function frame(head, data, pad) {
		var h = utf8(JSON.stringify(head)), d = data || new Uint8Array(0), n = 8 + h.length + d.length, total = pad ? Math.ceil(n / pad) * pad : n, b = new Uint8Array(total), v = new DataView(b.buffer);
		v.setUint32(0, h.length); v.setUint32(4, d.length); b.set(h, 8); b.set(d, 8 + h.length); return b;
	}
	function unframe(b) {
		if (b.length < 8) throw fail("tampered", "This vault file has been changed or damaged.");
		var v = new DataView(b.buffer, b.byteOffset, b.length), hl = v.getUint32(0), dl = v.getUint32(4);
		if (8 + hl + dl > b.length) throw fail("tampered", "This vault file has been changed or damaged.");
		return { head: JSON.parse(text(b.subarray(8, 8 + hl))), data: b.slice(8 + hl, 8 + hl + dl) };
	}

	/* ---------- the file ---------- */
	function canon(f) { return JSON.stringify([f.format, f.v, f.id, f.rev, f.locks.map(function (l) { return [l.id, l.kdf, l.m || 0, l.t || 0, l.p || 0, l.salt, l.iv, l.key].concat(l.kdf === KF ? [l.file] : []); }), f.index.iv, f.index.ct, Object.keys(f.blobs).sort().map(function (k) { return [k, f.blobs[k].iv, f.blobs[k].ct]; })]); }
	function sum(f) { return root.crypto.subtle.digest("SHA-256", utf8(canon(f))).then(function (d) { return hex(new Uint8Array(d)); }); }
	S.sum = sum;
	S.stringify = function (f) { return JSON.stringify(f); };
	/* text -> file object; everything is checked, because the file may come from anywhere */
	S.parse = function (s) {
		return Promise.resolve().then(function () {
			var f; if (s instanceof Uint8Array) { try { s = text(s); } catch (e) { throw fail("format", "This is not a MES Keys vault file."); } }
			s = String(s).replace(/^\uFEFF/, "").trim();
			var emb = s.charAt(0) === "<" && /<script type="application\/json" id="vault">([^<]*)<\/script>/.exec(s);       // an offline reader with the vault inside
			if (emb) s = emb[1].trim();
			try { f = JSON.parse(s); } catch (e) { throw fail("format", s.indexOf(FORMAT) >= 0 ? "This vault file is cut off or damaged. Try another copy." : "This is not a MES Keys vault file."); }
			if (!f || f.format !== FORMAT) throw fail("format", "This is not a MES Keys vault file.");
			if (f.v !== 1 && f.v !== 2) throw fail("newer", "This vault was made by a newer MES Keys. Reload the page or update the app, then open it again.");
			var str = function (x) { return typeof x === "string"; }, bad = function () { throw fail("format", "This vault file is damaged. Try another copy."); };
			if (!str(f.id) || !Number.isInteger(f.rev) || !Array.isArray(f.locks) || !f.locks.length || f.locks.length > S.LIMIT.locks || !f.index || !str(f.index.iv) || !str(f.index.ct) || !f.blobs || typeof f.blobs !== "object") bad();
			f.locks.forEach(function (l) { if (!l || !str(l.id) || !str(l.salt) || !str(l.iv) || !str(l.key)) bad(); if (!kdfOk(l)) throw fail("format", "This vault asks for password settings MES Keys does not accept."); if (l.kdf === KF && f.v !== 2) bad(); });
			Object.keys(f.blobs).forEach(function (k) { if (!/^[0-9a-f]{16}$/.test(k) || !f.blobs[k] || !str(f.blobs[k].iv) || !str(f.blobs[k].ct)) bad(); });
			return sum(f).then(function (x) { if (x !== f.sum) throw fail("damaged", "This vault file is damaged or was changed: its check does not match. Try another copy."); return f; });
		});
	};
	function idxAad(f) { return [FORMAT, V, f.id, "index", f.rev].join("|"); }
	function blobAad(vid, bid) { return [FORMAT, V, vid, "blob", bid].join("|"); }
	function itemAad(vid, iid, l) { return [FORMAT, V, vid, "item", iid, l.m, l.t, l.p, l.salt].join("|"); }

	/* a session = {file, vk (cannot be read out), index, lock}. index = {name, made, saved, locks: [{id, label, made, kind}], items: [...], backups: [...], set: {}} */
	/* seals the index again and returns a new file object; the old file object stays valid until then */
	function commit(s) {
		var f = Object.assign({}, s.file, { rev: s.file.rev + 1, locks: s.file.locks.slice(), blobs: {} }), used = {};
		f.v = f.locks.some(function (l) { return l.kdf === KF; }) ? 2 : 1;
		s.index.saved = Date.now();
		s.index.items.forEach(function (it) { if (it.blob && s.file.blobs[it.blob]) used[it.blob] = 1; });
		Object.keys(used).forEach(function (k) { f.blobs[k] = s.file.blobs[k]; });
		return seal(s.vk, frame(s.index, null, 512), idxAad(f)).then(function (x) { f.index = x; delete f.sum; return sum(f); }).then(function (x) { f.sum = x; s.file = f; return f; });
	}
	S.commit = commit;
	S.create = function (pass, o) {
		o = o || {}; var raw = rnd(32), id = b64(rnd(16)), s = { index: { name: o.name || "My vault", made: Date.now(), saved: 0, locks: [], items: [], backups: [], set: {} } };
		return makeLock(id, raw, pass, o.kdf).then(function (l) {
			s.index.locks.push({ id: l.id, label: o.label || "Main password", made: Date.now(), kind: "pass" }); s.lock = l.id;
			s.file = { format: FORMAT, v: V, id: id, rev: 0, locks: [l], index: null, blobs: {} };
			return aesKey(raw);
		}).then(function (k) { wipe(raw); s.vk = k; return commit(s); }).then(function () { return s; });
	};
	S.open = function (file, secret, kfs) {
		var s = { file: file, warnings: [] };
		return findKey(file, secret, kfs).then(function (r) { s.lock = r.lock; return aesKey(r.raw).then(function (k) { wipe(r.raw); s.vk = k; }); }).then(function () { return readIndex(s); });
	};
	/* another copy of a vault that is open already (saved by another tab or another device): the same vault key opens it */
	S.openWith = function (file, session) { return readIndex({ file: file, warnings: [], vk: session.vk, lock: session.lock }); };
	function readIndex(s) {
		var file = s.file;
		return unseal(s.vk, file.index, idxAad(file)).catch(function () { throw fail("tampered", "The password is right, but this vault file has been changed or damaged since it was saved, so it was not opened. Use another copy."); })
			.then(function (b) {
				s.index = unframe(b).head; var ix = s.index; ix.items = ix.items || []; ix.locks = ix.locks || []; ix.backups = ix.backups || []; ix.set = ix.set || {}; ix.gone = ix.gone || {}; ix.folders = ix.folders || {};
				var a = ix.locks.map(function (l) { return l.id; }).sort().join(), c = file.locks.map(function (l) { return l.id; }).sort().join();
				if (a !== c) s.warnings.push({ code: "locks", msg: "The list of passwords in this file is not the one that was saved: somebody or something changed the file." });
				ix.items.forEach(function (it) { if (it.blob && !file.blobs[it.blob]) { it.lost = true; s.warnings.push({ code: "blob", msg: "\"" + it.title + "\" is missing from this file." }); } });
				return s;
			});
	}
	S.check = function (file, pass, kfs) { return findKey(file, pass, kfs).then(function (r) { wipe(r.raw); return r.lock; }); };

	/* ---------- items: body = {head: {secret, user, url, notes, fname, mime}, data: bytes} ---------- */
	S.getItem = function (s, id, pass) {
		var it = S.find(s, id), box = it && s.file.blobs[it.blob]; if (!box) return Promise.reject(fail("lost", "This item is missing from the vault file."));
		return unseal(s.vk, box, blobAad(s.file.id, it.blob)).catch(function () { throw fail("tampered", "\"" + it.title + "\" has been changed or damaged in this file, so it was not opened. Use another copy of the vault."); }).then(unframe).then(function (x) {
			var l = x.head.lock; if (!l) return x;
			if (pass == null) throw fail("itempass", "This item has its own password.");
			if (l.kdf !== "argon2id" || !kdfOk(l)) throw fail("format", "This item asks for password settings MES Keys does not accept.");
			return passKey(l, pass).then(function (k) { return root.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(l.iv), additionalData: utf8(itemAad(s.file.id, it.id, l)) }, k, x.data).then(function (b) { return unframe(new Uint8Array(b)); }, function () { throw fail("wrong", "That is not this item's password."); }); });
		});
	};
	S.find = function (s, id) { return s.index.items.filter(function (x) { return x.id === id; })[0]; };
	/* meta = {id?, title, kind, folder, tags, ...}; pass = the item's own password ("" = none). Call commit() afterwards. */
	S.putItem = function (s, meta, head, data, pass) {
		var old = meta.id && S.find(s, meta.id), it = Object.assign({}, old || { made: Date.now() }, meta, { edited: Date.now() }); it.id = it.id || newId(); it.own = !!pass; it.blob = newId(); delete it.lost;
		it.size = (data && data.length) || utf8(head.secret || "").length;
		var inner = frame(head, data, data && data.length ? 1024 : 256), p;
		if (pass) {
			var l = { kdf: "argon2id", m: S.KDF.m, t: S.KDF.t, p: S.KDF.p, salt: b64(rnd(16)) }, iv = rnd(12); l.iv = b64(iv);
			p = passKey(l, pass).then(function (k) { return root.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: utf8(itemAad(s.file.id, it.id, l)) }, k, inner); }).then(function (ct) { return frame({ lock: l }, new Uint8Array(ct)); });
		} else p = Promise.resolve(inner);
		return p.then(function (b) { return seal(s.vk, b, blobAad(s.file.id, it.blob)); }).then(function (x) {
			s.file.blobs[it.blob] = x; var i = s.index.items.indexOf(old); if (i >= 0) s.index.items[i] = it; else s.index.items.unshift(it); return it;
		});
	};
	S.removeItem = function (s, id) { (s.index.gone = s.index.gone || {})[id] = Date.now(); s.index.items = s.index.items.filter(function (x) { return x.id !== id; }); };

	/* ---------- folders ----------
	   An item's folder is a path: "Hive/mes" = the folder mes inside Hive. Folders exist because an item is in them or because they are in
	   index.folders = {path: {at, off}} (so that an empty one stays; off = taken away at that time, for copies that are joined later).
	   MES Keys 1.0 shows the path as one name and keeps index.folders as it is. */
	function parts(p) { return String(p || "").split("/").map(function (x) { return x.replace(/\s+/g, " ").trim().slice(0, 60).trim(); }).filter(Boolean).slice(0, 10); }
	function within(p, top) { return p === top || p.indexOf(top + "/") === 0; }
	function low(s) { return s.toLowerCase(); }
	S.folderName = function (p) { return parts(p).join("/"); };
	S.inFolder = function (it, top) { return within(S.folderName(it.folder), top); };
	/* every folder in the order of the tree: [{path, name, depth, own: items right in it, all: with its subfolders}] */
	S.folderTree = function (s) {
		var o = Object.create(null), add = function (p, n) { var a = parts(p), i; for (i = 1; i <= a.length; i++) { var k = a.slice(0, i).join("/"), f = o[k] = o[k] || { path: k, name: a[i - 1], depth: i - 1, own: 0, all: 0, a: a.slice(0, i) }; f.all += n; if (i === a.length) f.own += n; } }, m = s.index.folders || {};
		Object.keys(m).forEach(function (k) { if (!m[k].off) add(k, 0); }); s.index.items.forEach(function (i) { add(i.folder, 1); });
		return Object.keys(o).map(function (k) { return o[k]; }).sort(function (x, y) { for (var i = 0; i < x.a.length && i < y.a.length; i++) { var c = x.a[i].localeCompare(y.a[i], undefined, { numeric: true }) || (x.a[i] < y.a[i] ? -1 : x.a[i] > y.a[i] ? 1 : 0); if (c) return c; } return x.a.length - y.a.length; });
	};
	/* "hive / Mes" when there is a folder "Hive": "Hive/Mes", so that capitals never make a second one */
	S.folderFit = function (s, p) {
		var t = S.folderTree(s), out = ""; parts(p).forEach(function (x) { var w = out ? out + "/" + x : x, f = t.filter(function (y) { return y.path === w; })[0] || t.filter(function (y) { return low(y.path) === low(w); })[0]; out = f ? f.path : w; }); return out;
	};
	S.addFolder = function (s, p) { p = S.folderFit(s, p); var m = s.index.folders = s.index.folders || {}, a = parts(p), i, k; for (i = 1; i <= a.length; i++) { k = a.slice(0, i).join("/"); if (!m[k] || m[k].off) m[k] = { at: Date.now() }; } return p; };
	function shift(s, from, to) {      // to = where a path under "from" goes; items only get another path, they are not sealed again
		var m = s.index.folders = s.index.folders || {}, now = Date.now(), all = S.folderTree(s).filter(function (f) { return within(f.path, from); }).map(function (f) { return f.path; });
		s.index.items.forEach(function (i) { var p = S.folderName(i.folder); if (within(p, from)) { i.folder = to(p); i.edited = Math.max(now, i.edited + 1); } });
		all.forEach(function (k) { m[k] = { at: now, off: 1 }; }); all.forEach(function (k) { if (to(k)) m[to(k)] = { at: now }; });
	}
	/* another name and / or another place; its subfolders come along */
	S.moveFolder = function (s, from, to) {
		from = S.folderName(from); var a = parts(to), name = a.pop(), up = S.folderFit(s, a.join("/")); if (!name) throw fail("folder", "Give the folder a name."); to = up ? up + "/" + name : name; if (to === from) return to;
		if (up && within(up, from)) throw fail("folder", "A folder can't go inside itself."); if (low(to) !== low(from) && S.folderTree(s).some(function (f) { return low(f.path) === low(to); })) throw fail("folder", "There is already a folder with this name here.");
		if (up) S.addFolder(s, up); shift(s, from, function (p) { return to + p.slice(from.length); }); return to;
	};
	/* the folder goes, what is in it moves one level up: nothing is ever deleted with a folder */
	S.dropFolder = function (s, path) {
		var a = parts(path), from = a.join("/"), up = (a.pop(), a.join("/")), map = {}; S.folderTree(s).forEach(function (f) { if (within(f.path, from)) { var rest = f.path.slice(from.length + 1); map[f.path] = rest ? S.folderFit(s, up ? up + "/" + rest : rest) : up; } });
		if (map[from] !== undefined) shift(s, from, function (p) { return map[p]; }); return up;
	};
	/* the folders used last, newest first */
	S.recentFolders = function (s, n) {
		var o = Object.create(null), m = s.index.folders || {}; s.index.items.forEach(function (i) { var p = S.folderName(i.folder); if (p) o[p] = Math.max(o[p] || 0, i.edited || 0); }); Object.keys(m).forEach(function (k) { if (!m[k].off) o[k] = Math.max(o[k] || 0, m[k].at || 0); });
		return Object.keys(o).sort(function (a, b) { return o[b] - o[a] || b.length - a.length || a.localeCompare(b); }).slice(0, n || 5);
	};

	/* ---------- passwords ---------- */
	/* o.kfs = key files at hand (for the current password), o.kf = the new password needs this key file too */
	S.addLock = function (s, current, secret, label, o) {
		o = o || {};
		if (s.file.locks.length >= S.LIMIT.locks) return Promise.reject(fail("many", "A vault can have up to " + S.LIMIT.locks + " passwords."));
		return findKey(s.file, current, o.kfs).then(function (r) { return makeLock(s.file.id, r.raw, secret, null, o.kf).then(function (l) { wipe(r.raw); return l; }); }).then(function (l) {
			s.file = Object.assign({}, s.file, { locks: s.file.locks.concat([l]) });
			s.index.locks.push({ id: l.id, label: label || "Password", made: Date.now(), kind: secret instanceof Uint8Array ? "device" : "pass" }); s.index.locksAt = Date.now(); return l.id;
		});
	};
	S.removeLock = function (s, id) {
		var left = s.file.locks.filter(function (l) { return l.id !== id; });
		if (!left.some(isPass)) throw fail("last", "The last password can't be removed: nothing would open the vault any more.");
		s.index.locksAt = Date.now(); s.file = Object.assign({}, s.file, { locks: left }); s.index.locks = s.index.locks.filter(function (l) { return l.id !== id; });
	};
	/* a new vault key: every item is sealed again and only this one password is left. For when a removed password may be known to
	   somebody who also has an older copy of the file (they could have taken the old vault key out of it). */
	S.rekey = function (s, pass, kfs) {
		return S.check(s.file, pass, kfs).then(function (lid) {
			var kf = (kfs || []).filter(function (k) { return k.id === S.lockFile(s.file, lid); })[0], raw = rnd(32), n = { file: { format: FORMAT, v: V, id: s.file.id, rev: s.file.rev, locks: [], index: null, blobs: {} }, index: JSON.parse(JSON.stringify(s.index)), warnings: [] }, old = s.index.locks.filter(function (l) { return l.id === lid; })[0];
			return makeLock(n.file.id, raw, pass, null, kf).then(function (l) { n.file.locks = [l]; n.lock = l.id; n.index.locks = [{ id: l.id, label: (old && old.label) || "Main password", made: Date.now(), kind: "pass" }]; return aesKey(raw); }).then(function (k) {
				wipe(raw); n.vk = k;
				return n.index.items.reduce(function (p, it) { return p.then(function () { return move(s, n, it, it.id); }); }, Promise.resolve());
			}).then(function () { return commit(n); }).then(function () { return n; });
		});
	};
	/* one item from vault a to vault b (its own password, if any, is kept: that seal is bound to the vault id and item id) */
	function move(a, b, it, id) {
		var bid = newId();
		return unseal(a.vk, a.file.blobs[it.blob] || {}, blobAad(a.file.id, it.blob)).then(function (x) { return seal(b.vk, x, blobAad(b.file.id, bid)); }).then(function (x) { b.file.blobs[bid] = x; it.blob = bid; it.id = id; });
	}
	/* a small vault with only some items, for paper or Hive (o.kf: this copy needs the key file too). Same vault id, so items with their own password still open. */
	S.extract = function (s, ids, pass, o) {
		o = o || {};
		return S.create(pass, { name: o.name || s.index.name, label: "Password of this copy" }).then(function (n) {
			n.file = Object.assign({}, n.file, { id: s.file.id, blobs: {} }); var raw = rnd(32);
			return makeLock(n.file.id, raw, pass, null, o.kf).then(function (l) { n.file.locks = [l]; n.lock = l.id; n.index.locks[0].id = l.id; return aesKey(raw); }).then(function (k) {
				wipe(raw); n.vk = k; n.index.items = s.index.items.filter(function (x) { return ids.indexOf(x.id) >= 0; }).map(function (x) { return JSON.parse(JSON.stringify(x)); });
				return n.index.items.reduce(function (p, it) { return p.then(function () { return move(s, n, it, it.id); }); }, Promise.resolve());
			}).then(function () { return commit(n); }).then(function () { return n; });
		});
	};
	/* items of vault a into vault b. Same item (same vault and id): the newer one wins; items with their own password can only come
	   from a copy of the same vault. For a copy of the same vault (sync) items deleted on one side stay deleted, and the newer list of
	   passwords is taken over. -> {added, newer, same, skipped: [titles]} */
	S.merge = function (b, a) {
		var out = { added: 0, newer: 0, same: 0, skipped: [] }, twin = a.file.id === b.file.id, bg = b.index.gone = b.index.gone || {}, ag = a.index.gone || {};
		return a.index.items.reduce(function (p, src) {
			return p.then(function () {
				var it = JSON.parse(JSON.stringify(src)), same = twin, mine = same && S.find(b, it.id);
				if (!a.file.blobs[it.blob] || (it.own && !same)) { out.skipped.push(it.title); return; }
				if (mine && mine.edited >= it.edited || (same && bg[it.id] >= it.edited)) { out.same++; return; }
				return move(a, b, it, same ? it.id : newId()).then(function () { if (mine) { b.index.items[b.index.items.indexOf(mine)] = it; out.newer++; } else { b.index.items.push(it); out.added++; } }, function () { out.skipped.push(it.title); });
			});
		}, Promise.resolve()).then(function () {
			if (twin) {
				b.index.items = b.index.items.filter(function (x) { return !(ag[x.id] >= x.edited); }); Object.keys(ag).forEach(function (k) { bg[k] = Math.max(bg[k] || 0, ag[k]); });
				if (a.vk === b.vk) { b.file = Object.assign({}, b.file, { rev: Math.max(a.file.rev, b.file.rev) }); if ((a.index.locksAt || 0) > (b.index.locksAt || 0)) { b.file.locks = a.file.locks; b.index.locks = a.index.locks; b.index.locksAt = a.index.locksAt; } }
				(a.index.backups || []).forEach(function (x) { if (!b.index.backups.some(function (y) { return y.t === x.t; })) b.index.backups.push(x); });
			}
			var bf = b.index.folders = b.index.folders || {}, af = a.index.folders || {}; Object.keys(af).forEach(function (k) { var x = af[k], y = bf[k]; if (twin ? !y || x.at > y.at : !x.off && (!y || y.off)) bf[k] = twin && x.off ? { at: x.at, off: 1 } : { at: x.at }; });
			return out;
		});
	};

	/* ---------- paper: a vault as QR codes ----------
	   "MK1/<first 8 hex of the SHA-256>/<number>/<how many>/<base45 piece>", all in QR's compact capital-letters mode.
	   The same with "MT1/" = plain text that was too long for one code (an SSH key), not encrypted. */
	var B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
	S.b45 = function (b) { var s = "", i, n; for (i = 0; i + 1 < b.length; i += 2) { n = b[i] * 256 + b[i + 1]; s += B45[n % 45] + B45[Math.floor(n / 45) % 45] + B45[Math.floor(n / 2025)]; } if (i < b.length) s += B45[b[i] % 45] + B45[Math.floor(b[i] / 45)]; return s; };
	S.unb45 = function (s) {
		var o = [], i, a, n; for (i = 0; i < s.length; i += 3) {
			a = s.slice(i, i + 3).split("").map(function (c) { return B45.indexOf(c); }); if (a.length === 1 || a.indexOf(-1) >= 0) throw fail("qr", "Unreadable code.");
			n = a[0] + a[1] * 45 + (a[2] || 0) * 2025; if (a.length === 3) { if (n > 65535) throw fail("qr", "Unreadable code."); o.push(n >> 8, n & 255); } else { if (n > 255) throw fail("qr", "Unreadable code."); o.push(n); }
		} return new Uint8Array(o);
	};
	function stream(b, st) { return new Response(new Blob([b]).stream().pipeThrough(st)).arrayBuffer().then(function (x) { return new Uint8Array(x); }); }
	function codes(tag, bytes, size) {
		return stream(bytes, new CompressionStream("deflate-raw")).then(function (z) {
			var id = hex(S.sha256(z)).slice(0, 8).toUpperCase(), per = Math.floor((size || 540) / 3) * 2, n = Math.ceil(z.length / per), out = [], i;
			for (i = 0; i < n; i++) out.push(tag + "/" + id + "/" + (i + 1) + "/" + n + "/" + S.b45(z.subarray(i * per, (i + 1) * per))); return out;
		});
	}
	S.toCodes = function (file, size) { return codes("MK1", utf8(S.stringify(file)), size); };
	S.textCodes = function (t, size) { return codes("MT1", utf8(t), size); };
	S.readCode = function (t) { var m = /^(MK|MT)1\/([0-9A-F]{8})\/(\d{1,3})\/(\d{1,3})\/([0-9A-Z $%*+\-./:]+)$/.exec(String(t)); if (!m || +m[3] < 1 || +m[3] > +m[4]) return null; return { set: m[2], i: +m[3], n: +m[4], d: m[5], plain: m[1] === "MT" }; };
	/* parts = {number: piece}; -> file object (or the text, for MT1 codes) */
	S.fromCodes = function (set, n, parts, plain) {
		return Promise.resolve().then(function () {
			var a = [], len = 0, i; for (i = 1; i <= n; i++) { if (!parts[i]) throw fail("qr", "Code " + i + " of " + n + " is missing."); a.push(S.unb45(parts[i])); len += a[i - 1].length; }
			var z = new Uint8Array(len), o = 0; a.forEach(function (x) { z.set(x, o); o += x.length; });
			if (hex(S.sha256(z)).slice(0, 8).toUpperCase() !== set) throw fail("qr", "The codes do not fit together: one was misread. Scan them again.");
			return stream(z, new DecompressionStream("deflate-raw"));
		}).then(function (b) { return plain ? text(b) : S.parse(b); });
	};

	/* ---------- finding keys in text (from a PDF, a picture, a pasted page) ---------- */
	var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", XRP = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
	S.unb58 = function (s, abc) {
		abc = abc || B58; var b = [], i, j, c; for (i = 0; i < s.length; i++) { c = abc.indexOf(s[i]); if (c < 0) return null; for (j = 0; j < b.length; j++) { c += b[j] * 58; b[j] = c & 255; c >>= 8; } while (c) { b.push(c & 255); c >>= 8; } }
		for (i = 0; i < s.length && s[i] === abc[0]; i++) b.push(0); return new Uint8Array(b.reverse());
	};
	/* base58 with a built-in check (first 4 bytes of SHA-256 twice): the payload, or null when a letter is wrong */
	S.unb58check = function (s, abc) { var b = S.unb58(s, abc); if (!b || b.length < 5) return null; var h = S.sha256(S.sha256(b.subarray(0, b.length - 4))), i; for (i = 0; i < 4; i++) if (h[i] !== b[b.length - 4 + i]) return null; return b.subarray(0, b.length - 4); };
	var KINDS = {   // how each one starts, its length, what the payload must look like
		wif: { re: /5[HJK]/g, len: 51, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 33 && p[0] === 128; } },
		wifc: { re: /[KL]/g, len: 52, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 34 && p[0] === 128 && p[33] === 1; } },
		master: { re: /P5[HJK]/g, len: 52, ok: function (s) { return KINDS.wif.ok(s.slice(1)); } },
		xprv: { re: /[xyz]prv/g, len: 111, ok: function (s) { var p = S.unb58check(s); return !!p && p.length === 78; } }
	};
	/* letters a camera mixes up. Digits 0 and capital O, I and small l never occur in these keys, so they can only be misreadings. */
	var MIX = { "0": "oDQ", O: "oQDC", I: "1iLJT", l: "1iLt", "1": "iLjt7", i: "1jt", "5": "S", S: "5s", s: "S5", "8": "B", B: "8R", "6": "bG", b: "6h", G: "6C", "2": "Zz", Z: "2z", z: "Z2", c: "Ce", C: "cGo", e: "c", o: "a", a: "q4od", u: "vU", U: "uV", v: "uVyY", V: "vU", w: "Wv", W: "w", x: "X", X: "x", k: "K", K: "k", p: "P", P: "p", y: "Yv", Y: "yV", "9": "gq", g: "9q", q: "ga9", h: "bn", n: "h", J: "j", j: "J", "4": "A", A: "4", D: "o", Q: "o", f: "tF", t: "f", F: "fE", "7": "T1", T: "7", m: "M", M: "m", r: "n", H: "N", N: "H", L: "1", R: "B", E: "F", "3": "8B" };
	/* up to two misread letters put right with the help of the built-in check; null = no luck */
	S.repair = function (s, ok) {
		var a = s.split(""), must = [], i, j, k, m;
		a.forEach(function (c, x) { if (B58.indexOf(c) < 0) must.push(x); }); if (must.length > 3) return null;
		function opts(c) { return (MIX[c] || "").split("").filter(function (x) { return x && B58.indexOf(x) >= 0; }); }
		function sub(list, n, fn) { if (n === list.length) return fn(); var c = a[list[n]], o = opts(c), x; for (x = 0; x < o.length; x++) { a[list[n]] = o[x]; var r = sub(list, n + 1, fn); if (r) { a[list[n]] = c; return r; } } a[list[n]] = c; return null; }
		return sub(must, 0, function () {
			var t = a.join(""); if (ok(t)) return t;
			for (i = 0; i < a.length; i++) { k = a[i]; for (m of opts(k)) { a[i] = m; t = a.join(""); if (ok(t)) { a[i] = k; return t; } } a[i] = k; }
			if (must.length > 1) return null;
			for (i = 0; i < a.length; i++) { k = a[i]; for (m of opts(k)) { a[i] = m; for (j = i + 1; j < a.length; j++) { var kj = a[j]; for (var q of opts(kj)) { a[j] = q; t = a.join(""); if (ok(t)) { a[i] = k; a[j] = kj; return t; } } a[j] = kj; } } a[i] = k; }
			return null;
		});
	};
	/* several camera readings of the same line -> the one key they are all trying to be, or null. The readings are lined up letter by letter;
	   every place gets its possible letters with a cost (often read = cheap, only a known mix-up = dearer), and the cheapest mixes are tried first.
	   The key's own check decides. At most 400,000 tries against a check of 1 in 4 billion, so a wrong key passing is about 1 in 10,000 at worst:
	   the page still asks the person to compare it. */
	S.fuse = function (reads, ms) {
		var stop = Date.now() + (ms || 1500), found = null, tries = 0;
		reads = reads.map(function (r) { return r.replace(/[^A-Za-z0-9]/g, ""); }).filter(function (r) { return r.length > 20; });
		function lineUp(a, b) {        // b against a: for each letter of a what b has there ("" = nothing), and what b has extra after it
			var n = a.length, m = b.length, d = [], x, y; for (x = 0; x <= n; x++) { d[x] = [x]; for (y = 1; y <= m; y++) d[x][y] = x ? Math.min(d[x - 1][y] + 1, d[x][y - 1] + 1, d[x - 1][y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1)) : y; }
			var at = [], extra = []; x = n; y = m;
			while (x || y) { if (x && y && d[x][y] === d[x - 1][y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1)) { at[x - 1] = b[y - 1]; x--; y--; } else if (x && d[x][y] === d[x - 1][y] + 1) { at[x - 1] = ""; x--; } else { extra[x] = b[y - 1] + (extra[x] || ""); y--; } }
			return { far: d[n][m], at: at, extra: extra };
		}
		["master", "wif", "wifc", "xprv"].some(function (k) {
			var L = KINDS[k].len, ok = KINDS[k].ok, head = { master: /^[Pp][5Ss][HJK]/, wif: /^[5Ss][HJK]/, wifc: /^[KL]/, xprv: /^[xyz]prv/ }[k], fix = { master: "P5", wif: "5", wifc: "", xprv: "" }[k];
			var bases = reads.filter(function (r) { return head.test(r) && Math.abs(r.length - L) <= 3; }).slice(0, 3);
			return bases.some(function (base) {
				base = fix + base.slice(fix.length); var cols = [], used = 1, votes = [], ins = [];
				reads.forEach(function (r) { var u = lineUp(base, r); if (u.far > base.length * 0.45) return; used++; for (var i = 0; i < base.length; i++) { votes[i] = votes[i] || {}; votes[i][u.at[i]] = (votes[i][u.at[i]] || 0) + 1; } for (i = 1; i < base.length; i++) if (u.extra[i] && u.extra[i].length === 1) { ins[i] = ins[i] || {}; ins[i][u.extra[i]] = (ins[i][u.extra[i]] || 0) + 1; } });
				for (var i = 0; i < base.length; i++) {
					if (ins[i]) { var e = [["", 0]]; Object.keys(ins[i]).forEach(function (c) { if (B58.indexOf(c) >= 0) e.push([c, ins[i][c] > 1 ? 14 : 20]); }); if (e.length > 1) cols.push(e); }
					var c0 = base[i], o = {}, good = B58.indexOf(c0) >= 0; if (i < fix.length) { cols.push([[c0, 0]]); continue; }
					if (good) o[c0] = 0; else o[""] = 6;
					Object.keys(votes[i] || {}).forEach(function (c) { if (c === c0 || c && B58.indexOf(c) < 0) return; var v = votes[i][c]; o[c] = good ? (v > used / 2 ? 4 : v > 1 ? 8 : 12) : 2; if (c === "" && good) o[c] += 3; });
					(MIX[c0] || "").split("").forEach(function (c) { if (B58.indexOf(c) >= 0 && !(o[c] < 13)) o[c] = good ? 13 : 5; });
					cols.push(Object.keys(o).map(function (c) { return [c, o[c]]; }).sort(function (a, b) { return a[1] - b[1]; }));
				}
				var N = cols.length, min = [], max = [], low = []; min[N] = max[N] = low[N] = 0;
				for (i = N - 1; i >= 0; i--) { min[i] = min[i + 1] + (cols[i].some(function (x) { return !x[0]; }) ? 0 : 1); max[i] = max[i + 1] + (cols[i].some(function (x) { return x[0]; }) ? 1 : 0); low[i] = low[i + 1] + cols[i][0][1]; }
				function go(n, str, left, from) {     // spends between from and left
					if (str.length + min[n] > L || str.length + max[n] < L || left < low[n]) return false;
					if (n === N) { if (left > from) return false; if (++tries > 400000 || (tries & 255) === 0 && Date.now() > stop) { tries = 1e9; return true; } if (ok(str)) { found = { kind: k === "master" ? "password" : "key", secret: str }; return true; } return false; }
					return cols[n].some(function (x) { return x[1] <= left && go(n + 1, str + x[0], left - x[1], from); });
				}
				for (var cap = low[0], prev = -1; cap <= low[0] + 90; prev = cap, cap += 5) if (go(0, "", cap, cap - prev - 1)) break;
				return !!found || tries >= 1e9;
			});
		});
		return found;
	};
	S.phraseOk = function (words) {
		var L = root.MESBip39 || S.words; if (!L || [12, 15, 18, 21, 24].indexOf(words.length) < 0) return false;
		var bits = ""; for (var i = 0; i < words.length; i++) { var n = L.indexOf(words[i]); if (n < 0) return false; bits += ("0000000000" + n.toString(2)).slice(-11); }
		var cs = bits.length / 33, ent = bits.slice(0, bits.length - cs), b = new Uint8Array(ent.length / 8); for (i = 0; i < b.length; i++) b[i] = parseInt(ent.substr(i * 8, 8), 2);
		var h = S.sha256(b), hb = ("0000000" + h[0].toString(2)).slice(-8); return hb.slice(0, cs) === bits.slice(-cs);
	};
	var ROLES = [["owner", "Owner key"], ["active", "Active key"], ["posting", "Posting key"], ["memo", "Memo key"], ["signing", "Block-signing key"], ["witness", "Witness key"], ["master", "Master password"]];
	/* role -> [name, what it can do] */
	S.ROLE = { owner: ["Owner key", "Can change all the other keys. The most important one: keep it offline."], active: ["Active key", "Moves funds."], posting: ["Posting key", "Posts and votes. Can't move funds."], memo: ["Memo key", "Reads and writes private messages."], master: ["Master password", "All the other keys are made from it: whoever has it has everything."], signing: ["Block-signing key", "Signs blocks on a witness server. Can't move funds."], witness: ["Witness key", "Belongs to a witness server."], ssh: ["SSH private key", "Opens servers that know its public key."] };
	S.BY = { math: "✓ Proven: calculated again and it fits", pair: "✓ Named in the file, and the public key printed there belongs to it", label: "Only a guess, from a word next to it in the file", place: "Only a guess, from its place on the page" };
	/* the closest key word before a place in a text: "owner", "active"... or "". Long keys are skipped: their letters mean nothing. */
	S.roleNear = function (src, at, from) { var before = src.slice(Math.max(from || 0, at - 220), at).replace(/[A-Za-z0-9]{40,}/g, " ").toLowerCase(), best = -1, name = ""; ROLES.forEach(function (r) { var re = new RegExp("(^|[^a-z])" + r[0] + "(?![a-z])", "g"), m; while ((m = re.exec(before))) if (m.index > best) { best = m.index; name = r[0]; } }); return name; };
	/* text -> [{kind: key | phrase | password | ssh, title, secret, sure: true (built-in check passed) | false (failed) | null (has none), fixed: n letters, note}] */
	S.findSecrets = function (src, o) {
		o = o || {}; var out = [], seen = {}, taken = [];
		src = String(src).replace(/[\u200B-\u200D\u2060\u00AD\uFEFF]/g, "").replace(/\r\n?/g, "\n");
		function free(a, b) { return !taken.some(function (t) { return a < t[1] && b > t[0]; }); }
		function near(at) { var from = 0; taken.forEach(function (t) { if (t[1] <= at && t[1] > from) from = t[1]; }); return S.roleNear(src, at, from); }      // not further back than the key before it
		function add(x, a, b) { taken.push([a, b]); if (seen[x.secret]) return; seen[x.secret] = 1; x.at = a; out.push(x); }
		var m, re = /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?-----END \1-----/g;
		while ((m = re.exec(src))) add({ kind: "ssh", title: /OPENSSH/.test(m[1]) ? "SSH private key" : /PGP/.test(m[1]) ? "PGP private key" : "Private key (" + m[1].replace(/ ?PRIVATE KEY.*/, "").toLowerCase().replace(/^$/, "PEM") + ")", secret: m[0] + "\n", sure: null }, m.index, m.index + m[0].length);
		/* a run of non-space characters starting at i, going over line breaks a PDF or a picture put inside a long key */
		function run(i, len) { var s = "", j = i; while (j < src.length && s.length < len) { var c = src[j]; if (/\s/.test(c)) { if (j - i > len + 12) break; } else if (/[A-Za-z0-9]/.test(c)) s += c; else break; j++; } return s.length === len ? { s: s, end: j } : null; }
		["master", "xprv", "wif", "wifc"].forEach(function (k) {
			var K1 = KINDS[k]; K1.re.lastIndex = 0;
			while ((m = K1.re.exec(src))) {
				var i = m.index; if (/[A-Za-z0-9]/.test(src[i - 1] || "") || !free(i, i + 4)) continue;
				var r = run(i, K1.len); if (!r) continue; var after = src[r.end] || "";
				var ro = k === "master" ? "master" : k === "wif" ? near(i) : "", title = k === "master" ? "Master password" : k === "xprv" ? "Extended private key" : ro && S.ROLE[ro][0] || (k === "wif" ? "Private key" : "Private key (Bitcoin)");
				if (K1.ok(r.s)) add({ kind: k === "master" ? "password" : "key", title: title, role: ro, secret: r.s, sure: true }, i, r.end);
				else if (!/[A-Za-z0-9]/.test(after) && (k !== "wifc" || !/\s/.test(src.slice(i, r.end)))) {
					var fx = o.repair !== false && S.repair(r.s, K1.ok), n = 0; if (fx) for (var z = 0; z < fx.length; z++) if (fx[z] !== r.s[z]) n++;
					if (fx) add({ kind: k === "master" ? "password" : "key", title: title, role: ro, secret: fx, sure: true, fixed: n }, i, r.end);
					else if (k !== "wifc" || /[0-9]/.test(r.s)) add({ kind: "key", title: title, role: ro, secret: r.s, sure: false }, i, r.end);
				}
			}
		});
		re = /(^|[^A-Za-z0-9])(s[1-9A-HJ-NP-Za-km-z]{27,30})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { var at = m.index + m[1].length; if (free(at, at + 5) && S.unb58check(m[2], XRP)) add({ kind: "key", title: "XRP secret (family seed)", secret: m[2], sure: true }, at, at + m[2].length); }
		re = /(^|[^A-Za-z0-9])(nsec1[02-9ac-hj-np-z]{58})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { at = m.index + m[1].length; add({ kind: "key", title: "Nostr private key", secret: m[2], sure: null }, at, at + m[2].length); }
		re = /(^|[^A-Za-z0-9])((?:0x)?[0-9a-fA-F]{64})(?![A-Za-z0-9])/g;
		while ((m = re.exec(src))) { at = m.index + m[1].length; if (free(at, at + 5) && /priv|secret|key|seed/i.test(src.slice(Math.max(0, at - 80), at))) add({ kind: "key", title: (S.ROLE[near(at)] || ["Private key (hex)"])[0], secret: m[2], sure: null }, at, at + m[2].length); }
		/* recovery phrases: words from the BIP39 list in a row, numbers and dots between them allowed */
		var L = root.MESBip39 || S.words;
		if (L) {
			var set = {}; L.forEach(function (w) { set[w] = 1; }); var ws = [], rw = /[A-Za-z]+/g;
			while ((m = rw.exec(src))) ws.push({ w: m[0].toLowerCase(), a: m.index, b: m.index + m[0].length, cap: /^[A-Z][a-z]/.test(m[0]) });
			for (var i0 = 0; i0 < ws.length;) {
				if (!set[ws[i0].w]) { i0++; continue; }
				var e0 = i0; while (e0 + 1 < ws.length && set[ws[e0 + 1].w] && /^[\s\d.,:;)|\-]*$/.test(src.slice(ws[e0].b, ws[e0 + 1].a))) e0++;
				var cnt = e0 - i0 + 1, hit = null; [24, 21, 18, 15, 12].some(function (n) { for (var q = i0; q + n - 1 <= e0; q++) if (S.phraseOk(ws.slice(q, q + n).map(function (x) { return x.w; }))) { hit = [q, n, true]; return true; } return false; });
				if (!hit && [12, 15, 18, 21, 24].indexOf(cnt) >= 0) hit = [i0, cnt, false];
				if (hit && free(ws[hit[0]].a, ws[hit[0] + hit[1] - 1].b)) add({ kind: "phrase", title: "Recovery phrase (" + hit[1] + " words)", secret: ws.slice(hit[0], hit[0] + hit[1]).map(function (x) { return x.w; }).join(" "), sure: hit[2] }, ws[hit[0]].a, ws[hit[0] + hit[1] - 1].b);
				i0 = e0 + 1;
			}
		}
		re = /(^|\n)[ \t]*([^\n:=]{0,40}?(?:password|passphrase|passcode|pin code|pin|secret|token|api key))[ \t]*[:=][ \t]*(\S[^\n]{3,199})/gi;
		while ((m = re.exec(src))) { var val = m[3].trim(); at = m.index + m[0].length - m[3].length; if (free(at, at + val.length) && !/^(\S+\s+){5,}/.test(val)) add({ kind: "password", title: m[2].trim().replace(/^./, function (c) { return c.toUpperCase(); }), secret: val, sure: null }, at, at + val.length); }
		return out.sort(function (a, b) { return a.at - b.at; }).map(function (x) { delete x.at; return x; });
	};
	/* one secret -> what it is ({kind, title, sure}), for the Add form */
	S.classify = function (t) { var f = S.findSecrets(t, { repair: false }), c = String(t).replace(/\s+/g, " ").trim(); if (f.length === 1 && f[0].secret.replace(/\s+/g, " ").trim().toLowerCase() === c.toLowerCase()) return f[0]; return null; };
	/* must this never go on a public chain? owner / active keys, master passwords, recovery phrases, SSH keys */
	S.tooPrecious = function (it) { return !!it.has || /^(phrase|ssh)$/.test(it.kind) || /^(owner|active|master|signing|witness)$/.test(it.role || "") || /\b(owner|active|master|recovery|seed|signing|witness|private|ssh)\b/i.test(it.title + " " + (it.tags || []).join(" ") + " " + (it.fname || "")); };
	S.safeName = function (n) { return String(n || "file").replace(/[\u0000-\u001f\u007f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]+/g, "-").replace(/^\.+/, "").slice(0, 150) || "file"; };

	root.MESVault = S;
	if (typeof module === "object" && module.exports) module.exports = S;
})(typeof globalThis !== "undefined" ? globalThis : this);

/* BIP39 English word list (2,048 words, from the bip39 npm package, ISC / the BIP-39 standard): used to recognise recovery phrases. */
var MESBip39 = (
"abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual adapt add addict address adjust admit adult advance advice aerobic affair afford afraid again age agent agree ahead aim air airport aisle alarm album alcohol alert alien all alley allow almost alone alpha already also alter always amateur amazing among amount amused analyst anchor ancient anger angle angry animal ankle announce annual another answer antenna antique anxiety any apart apology appear apple approve april arch arctic area arena argue arm armed armor army around arrange arrest arrive arrow art artefact artist artwork ask aspect assault asset assist assume asthma athlete atom attack attend attitude attract auction audit august aunt author auto autumn average avocado avoid awake aware away awesome awful awkward axis baby bachelor bacon badge bag balance balcony ball bamboo banana banner bar barely bargain barrel base basic basket battle beach bean beauty because become beef before begin behave behind believe below belt bench benefit best betray better between beyond bicycle bid bike bind biology bird birth bitter black blade blame blanket blast bleak bless blind blood blossom blouse blue blur blush board boat body boil bomb bone bonus book boost border boring borrow boss bottom bounce box boy bracket brain brand brass brave bread breeze brick bridge brief bright bring brisk broccoli broken bronze broom brother brown brush bubble buddy budget buffalo build bulb bulk bullet bundle bunker burden burger burst bus business busy butter buyer buzz cabbage cabin cable cactus cage cake call calm camera camp can canal cancel candy cannon canoe canvas canyon capable capital captain car carbon card cargo carpet carry cart case cash casino castle casual cat catalog catch category cattle caught cause caution cave ceiling celery cement census century cereal certain chair chalk champion change chaos chapter charge chase chat cheap check cheese chef cherry chest chicken chief child chimney choice choose chronic chuckle chunk churn cigar cinnamon circle citizen city civil claim clap clarify claw clay clean clerk clever click client cliff climb clinic clip clock clog close cloth cloud clown club clump cluster clutch coach coast coconut code coffee coil coin collect color column combine come comfort comic common company concert conduct confirm congress connect consider control convince cook cool copper copy coral core corn correct cost cotton couch country couple course cousin cover coyote crack cradle craft cram crane crash crater crawl crazy cream credit creek crew cricket crime crisp critic crop cross crouch crowd crucial cruel cruise crumble crunch crush cry crystal cube culture cup cupboard curious current curtain curve cushion custom cute cycle dad damage damp dance danger daring dash daughter dawn day deal debate debris decade december decide decline decorate decrease deer defense define defy degree delay deliver demand demise denial dentist deny depart depend deposit depth deputy derive describe desert design desk despair destroy detail detect develop device devote diagram dial diamond diary dice diesel diet differ digital dignity dilemma dinner dinosaur direct dirt disagree discover disease dish dismiss disorder display distance divert divide divorce dizzy doctor document dog doll dolphin domain donate donkey donor door dose double dove draft dragon drama drastic draw dream dress drift drill drink drip drive drop drum dry duck dumb dune during dust dutch duty dwarf dynamic eager eagle early earn earth easily east easy echo ecology economy edge edit educate effort egg eight either elbow elder electric elegant element elephant elevator elite else embark embody embrace emerge emotion employ empower empty enable enact end endless endorse enemy energy enforce engage engine enhance enjoy enlist enough enrich enroll ensure enter entire entry envelope episode equal equip era erase erode erosion error erupt escape essay essence estate eternal ethics evidence evil evoke evolve exact example excess exchange excite exclude excuse execute exercise exhaust exhibit exile exist exit exotic expand expect expire explain expose express extend extra eye eyebrow fabric face faculty fade faint faith fall false fame family famous fan fancy fantasy farm fashion fat fatal father fatigue fault favorite feature february federal fee feed feel female fence festival fetch fever few fiber fiction field figure file film filter final find fine finger finish fire firm first fiscal fish fit fitness fix flag flame flash flat flavor flee flight flip float flock floor flower fluid flush fly foam focus fog foil fold follow food foot force forest forget fork fortune forum forward fossil foster found fox fragile frame frequent fresh friend fringe frog front frost frown frozen fruit fuel fun funny furnace fury future gadget gain galaxy gallery game gap garage garbage garden garlic garment gas gasp gate gather gauge gaze general genius genre gentle genuine gesture ghost giant gift giggle ginger giraffe girl give glad glance glare glass glide glimpse globe gloom glory glove glow glue goat goddess gold good goose gorilla gospel gossip govern gown grab grace grain grant grape grass gravity great green grid grief grit grocery group grow grunt guard guess guide guilt guitar gun gym habit hair half hammer hamster hand happy harbor hard harsh harvest hat have hawk hazard head health heart heavy hedgehog height hello helmet help hen hero hidden high hill hint hip hire history hobby hockey hold hole holiday hollow home honey hood hope horn horror horse hospital host hotel hour hover hub huge human humble humor hundred hungry hunt hurdle hurry hurt husband hybrid ice icon idea identify idle ignore ill illegal illness image imitate immense immune impact impose improve impulse inch include income increase index indicate indoor industry infant inflict inform inhale inherit initial inject injury inmate inner innocent input inquiry insane insect inside inspire install intact interest into invest invite involve iron island isolate issue item ivory jacket jaguar jar jazz jealous jeans jelly jewel job join joke journey joy judge juice jump jungle junior junk just kangaroo keen keep ketchup key kick kid kidney kind kingdom kiss kit kitchen kite kitten kiwi knee knife knock know lab label labor ladder lady lake lamp language laptop large later latin laugh laundry lava law lawn lawsuit layer lazy leader leaf learn leave lecture left leg legal legend leisure lemon lend length lens leopard lesson letter level liar liberty library license life lift light like limb limit link lion liquid list little live lizard load loan lobster local lock logic lonely long loop lottery loud lounge love loyal lucky luggage lumber lunar lunch luxury lyrics machine mad magic magnet maid mail main major make mammal man manage mandate mango mansion manual maple marble march margin marine market marriage mask mass master match material math matrix matter maximum maze meadow mean measure meat mechanic medal media melody melt member memory mention menu mercy merge merit merry mesh message metal method middle midnight milk million mimic mind minimum minor minute miracle mirror misery miss mistake mix mixed mixture mobile model modify mom moment monitor monkey monster month moon moral more morning mosquito mother motion motor mountain mouse move movie much muffin mule multiply muscle museum mushroom music must mutual myself mystery myth naive name napkin narrow nasty nation nature near neck need negative neglect neither nephew nerve nest net network neutral never news next nice night noble noise nominee noodle normal north nose notable note nothing notice novel now nuclear number nurse nut oak obey object oblige obscure observe obtain obvious occur ocean october odor off offer office often oil okay old olive olympic omit once one onion online only open opera opinion oppose option orange orbit orchard order ordinary organ orient original orphan ostrich other outdoor outer output outside oval oven over own owner oxygen oyster ozone pact paddle page pair palace palm panda panel panic panther paper parade parent park parrot party pass patch path patient patrol pattern pause pave payment peace peanut pear peasant pelican pen penalty pencil people pepper perfect permit person pet phone photo phrase physical piano picnic picture piece pig pigeon pill pilot pink pioneer pipe pistol pitch pizza place planet plastic plate play please pledge pluck plug plunge poem poet point polar pole police pond pony pool popular portion position possible post potato pottery poverty powder power practice praise predict prefer prepare present pretty prevent price pride primary print priority prison private prize problem process produce profit program project promote proof property prosper protect proud provide public pudding pull pulp pulse pumpkin punch pupil puppy purchase purity purpose purse push put puzzle pyramid quality quantum quarter question quick quit quiz quote rabbit raccoon race rack radar radio rail rain raise rally ramp ranch random range rapid rare rate rather raven raw razor ready real reason rebel rebuild recall receive recipe record recycle reduce reflect reform refuse region regret regular reject relax release relief rely remain remember remind remove render renew rent reopen repair repeat replace report require rescue resemble resist resource response result retire retreat return reunion reveal review reward rhythm rib ribbon rice rich ride ridge rifle right rigid ring riot ripple risk ritual rival river road roast robot robust rocket romance roof rookie room rose rotate rough round route royal rubber rude rug rule run runway rural sad saddle sadness safe sail salad salmon salon salt salute same sample sand satisfy satoshi sauce sausage save say scale scan scare scatter scene scheme school science scissors scorpion scout scrap screen script scrub sea search season seat second secret section security seed seek segment select sell seminar senior sense sentence series service session settle setup seven shadow shaft shallow share shed shell sheriff shield shift shine ship shiver shock shoe shoot shop short shoulder shove shrimp shrug shuffle shy sibling sick side siege sight sign silent silk silly silver similar simple since sing siren sister situate six size skate sketch ski skill skin skirt skull slab slam sleep slender slice slide slight slim slogan slot slow slush small smart smile smoke smooth snack snake snap sniff snow soap soccer social sock soda soft solar soldier solid solution solve someone song soon sorry sort soul sound soup source south space spare spatial spawn speak special speed spell spend sphere spice spider spike spin spirit split spoil sponsor spoon sport spot spray spread spring spy square squeeze squirrel stable stadium staff stage stairs stamp stand start state stay steak steel stem step stereo stick still sting stock stomach stone stool story stove strategy street strike strong struggle student stuff stumble style subject submit subway success such sudden suffer sugar suggest suit summer sun sunny sunset super supply supreme sure surface surge surprise surround survey suspect sustain swallow swamp swap swarm swear sweet swift swim swing switch sword symbol symptom syrup system table tackle tag tail talent talk tank tape target task taste tattoo taxi teach team tell ten tenant tennis tent term test text thank that theme then theory there they thing this thought three thrive throw thumb thunder ticket tide tiger tilt timber time tiny tip tired tissue title toast tobacco today toddler toe together toilet token tomato tomorrow tone tongue tonight tool tooth top topic topple torch tornado tortoise toss total tourist toward tower town toy track trade traffic tragic train transfer trap trash travel tray treat tree trend trial tribe trick trigger trim trip trophy trouble truck true truly trumpet trust truth try tube tuition tumble tuna tunnel turkey turn turtle twelve twenty twice twin twist two type typical ugly umbrella unable unaware uncle uncover under undo unfair unfold unhappy uniform unique unit universe unknown unlock until unusual unveil update upgrade uphold upon upper upset urban urge usage use used useful useless usual utility vacant vacuum vague valid valley valve van vanish vapor various vast vault vehicle velvet vendor venture venue verb verify version very vessel veteran viable vibrant vicious victory video view village vintage violin virtual virus visa visit visual vital vivid vocal voice void volcano volume vote voyage wage wagon wait walk wall walnut want warfare warm warrior wash wasp waste water wave way wealth weapon wear weasel weather web wedding weekend weird welcome west wet whale what wheat wheel when where whip whisper wide width wife wild will win window wine wing wink winner winter wire wisdom wise wish witness wolf woman wonder wood wool word work world worry worth wrap wreck wrestle wrist write wrong yard year yellow you young youth zebra zero zone zoo").split(" ");

/* MES Keys: which key is this? (window.KVRole, pure, runs in node: tests in tool_apps_src/keys-tests.js). Nothing here uses the network.
   Graphene chains (Hive, Pixagram): private key of a role = sha256(account + role + master key text), so with the master key and the account name a
   role is PROVEN by calculating it again. Without that: the words next to the key, or its place on the page, both only a guess.
   by: "math" proven | "pair" named in the file and the public key printed there belongs to it | "label" only a word near it | "place" only its place */
(function (root) {
	"use strict";
	var S = root.MESVault || (typeof require === "function" ? require("./lib.js") : null), R = {}, ROLES = ["owner", "active", "posting", "memo"], pubs = {};
	var ACC = /^[a-z][a-z0-9-]{2,}(\.[a-z][a-z0-9-]*)*$/;
	R.CHAINS = { PIX: "Pixagram", STM: "Hive" };
	R.isAccount = function (a) { return a.length <= 16 && ACC.test(a) && !/-$/.test(a); };
	function hex(b) { return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
	function sha(t) { return S.sha256(S.utf8(t)); }
	R.id = function (t) { return hex(sha(String(t).trim())).slice(0, 16); };
	/* private key text (5..., 51 letters) -> its 32 bytes, or null */
	R.raw = function (t) { t = String(t).trim(); if (!/^5[HJK][1-9A-Za-z]{49}$/.test(t)) return null; var p = S.unb58check(t); return p && p.length === 33 && p[0] === 128 ? p.subarray(1) : null; };
	R.b58 = function (b) {
		var A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", d = [], i, j, c, s = ""; for (i = 0; i < b.length; i++) { c = b[i]; for (j = 0; j < d.length; j++) { c += d[j] << 8; d[j] = c % 58; c = c / 58 | 0; } while (c) { d.push(c % 58); c = c / 58 | 0; } }
		for (i = 0; i < b.length && b[i] === 0; i++) s += "1"; for (i = d.length - 1; i >= 0; i--) s += A[d[i]]; return s;
	};
	R.pubText = function (bytes, prefix) { var h = root.KVEcc.ripemd160(bytes), x = new Uint8Array(37); x.set(bytes); x.set(h.subarray(0, 4), 33); return prefix + R.b58(x); };
	/* private key text -> public key text; "" when the library is not there or no chain is known */
	R.pub = function (t, prefix) { var d = R.raw(t); if (!d || !prefix || !root.KVEcc) return ""; var k = R.id(t); if (!pubs[k]) pubs[k] = root.KVEcc.pub(d); return R.pubText(pubs[k], prefix); };
	R.forget = function () { pubs = {}; };
	/* public keys printed in a text, only those whose built-in check passes: [{text, prefix, body, at, end}] */
	R.pubsIn = function (src) {
		var out = [], re = /(^|[^A-Za-z0-9])((PIX|STM|TST|BLT)([1-9A-HJ-NP-Za-km-z]{49,51}))(?![A-Za-z0-9])/g, m, b, h; if (!root.KVEcc) return out;
		while ((m = re.exec(src))) { b = S.unb58(m[4]); if (!b || b.length !== 37) continue; h = root.KVEcc.ripemd160(b.subarray(0, 33)); if (h[0] === b[33] && h[1] === b[34] && h[2] === b[35] && h[3] === b[36]) { var at = m.index + m[1].length; out.push({ text: m[2], prefix: m[3], body: m[4], at: at, end: at + m[2].length }); } }
		return out;
	};
	/* file name -> {account, chain, era: "new" | "old" | ""}. A date in the name says when the file was saved, not whether the keys are in use: no guess from it. */
	R.fromName = function (n) {
		n = String(n || "").replace(/^From /, "").replace(/\.[a-z0-9]{2,5}$/i, ""); var m = /KeysOf-([a-z0-9.-]+?)-(?:signing-)?(?:pixa|hive)/i.exec(n) || /^([a-z0-9.-]+?)[-_ ]+(?:hive|pixa(?:gram)?|steem)?[-_ ]*keys?\b/i.exec(n), a = m ? m[1].toLowerCase() : "";
		return { account: R.isAccount(a) && !/^(my|new|old|the|all|private|public|owner|active|posting|memo|master|signing|witness|hive|pixagram|ssh)$/.test(a) ? a : "", chain: /pixa/i.test(n) ? "PIX" : /hive|steem/i.test(n) ? "STM" : "", era: /(^|[^a-z])new([^a-z]|$)/i.test(n) ? "new" : /(^|[^a-z])(old|previous|replaced)([^a-z]|$)/i.test(n) ? "old" : "" };
	};
	/* possible account names in a file name and a text, the likely one first. The others are only tried against the maths. */
	R.accounts = function (name, text) {
		var out = [], add = function (a) { a = String(a || "").toLowerCase().replace(/^@/, "").replace(/[.-]+$/, ""); if (R.isAccount(a) && out.indexOf(a) < 0) out.push(a); }, m, re = /\b(?:account|user)(?:[ _-]?name)?[ \t]*[:=\n][ \t]*@?([a-z][a-z0-9.-]{2,15})(?![a-z0-9])/gi, sure = 0;
		add(R.fromName(name).account); text = String(text || ""); while ((m = re.exec(text))) add(m[1]); sure = out.length;
		re = /@([a-z][a-z0-9.-]{2,15})(?![a-z0-9])/gi; while ((m = re.exec(text)) && out.length < 40) add(m[1]);
		String(name || "").replace(/\.[a-z0-9]{2,5}$/i, "").split(/[\s_()+]+/).forEach(function (p) { add(p); var q = p.split("-"); for (var i = 0; i < q.length && i < 8; i++) for (var j = i + 1; j <= q.length && j <= i + 4; j++) add(q.slice(i, j).join("-")); });
		return { list: out.slice(0, 120), likely: sure ? out[0] : "" };
	};
	/* where the keys of a Pixagram key page stand: the master in the middle, posting | owner above, active | memo below. spots = [{p, x, y, s, w}] from the PDF (y grows upwards) */
	R.places = function (keys, spots) {
		var at = keys.map(function (k) { return (spots || []).filter(function (s) { return s.s.replace(/\s/g, "").indexOf(k.slice(0, 14)) >= 0; })[0]; }), out = {}; if (keys.length !== 5 || at.some(function (a) { return !a || a.p !== at[0].p; })) return out;
		var o = at.map(function (a, i) { return { k: keys[i], x: a.x + (a.sw || 0) / 2, y: a.y, w: a.w }; }).sort(function (a, b) { return Math.abs(a.x - a.w / 2) - Math.abs(b.x - b.w / 2); }), mid = o.shift(), L = o.filter(function (a) { return a.x < mid.x; }).sort(function (a, b) { return b.y - a.y; }), Q = o.filter(function (a) { return a.x > mid.x; }).sort(function (a, b) { return b.y - a.y; });
		if (L.length !== 2 || Q.length !== 2 || L[0].y - L[1].y < 20 || Q[0].y - Q[1].y < 20) return out; out[mid.k] = "master"; out[L[0].k] = "posting"; out[Q[0].k] = "owner"; out[L[1].k] = "active"; out[Q[1].k] = "memo"; return out;
	};
	/* the heart of it. found = [{secret, kind, title, role (a word near it)}], o = {text, spots, accounts: [..], account (typed or likely), chain, masters: [..]}
	   -> {about: [per secret, or null], account, chain, proven: n, keys: n}. about = {role, by, account, chain, pub, set, of} */
	R.solve = function (found, o) {
		o = o || {}; var raws = found.map(function (x) { return R.raw(x.secret); }), byHex = {}, roles = {}, setOf = {}, out, accs = [], keys = 0, proven = 0, chain = o.chain || "", printed = R.pubsIn(o.text || ""), masters = [], good = "";
		raws.forEach(function (r, i) { if (r) { keys++; (byHex[hex(r)] = byHex[hex(r)] || []).push(i); } });
		found.forEach(function (x) { if (/^(key|phrase|password)$/.test(x.kind)) masters.push(x.secret.trim()); }); masters = masters.concat(o.masters || []);
		[o.account].concat(o.accounts || []).forEach(function (a) { a = String(a || "").trim().toLowerCase().replace(/^@/, ""); if (a && accs.indexOf(a) < 0) accs.push(a); });
		if (keys) masters.forEach(function (m) {
			if (m.length > 400) return; var forms = [m]; if (/^P5/.test(m)) forms.push(m.slice(1)); else if (/^5/.test(m)) forms.push("P" + m);
			accs.forEach(function (a) { forms.forEach(function (f) { ROLES.forEach(function (r) { (byHex[hex(sha(a + r + f))] || []).forEach(function (i) {
				if (roles[i]) return; roles[i] = { role: r, by: "math", account: a }; proven++; good = good || a; setOf[i] = R.id("set|" + m.replace(/^P5/, "5"));
				found.forEach(function (x, j) { if (x.secret.trim() === m && !roles[j]) { roles[j] = { role: "master", by: "math", account: a }; setOf[j] = setOf[i]; } });
			}); }); }); });
		});
		/* public keys printed next to them */
		var pair = {}; if (printed.length) raws.forEach(function (r, i) { if (!r) return; var p = R.pub(found[i].secret, "-").slice(1); printed.forEach(function (q) { if (q.body === p) pair[i] = q; }); });
		if (!chain) { var ps = Object.keys(pair).map(function (i) { return pair[i].prefix; }); if (ps.length && R.CHAINS[ps[0]] && ps.every(function (p) { return p === ps[0]; })) chain = ps[0]; }
		var place = o.spots ? R.places(found.filter(function (x, i) { return raws[i]; }).map(function (x) { return x.secret; }), o.spots) : {}, who = String(o.account || good || "").trim().toLowerCase().replace(/^@/, "");
		out = found.map(function (x, i) {
			var a = roles[i], lab = x.role || "", q = pair[i], w = q ? S.roleNear(o.text, q.at, prev(q)) : "";
			if (!a && (raws[i] || x.kind === "password" && lab === "master")) {
				if (q && (w || lab) && (!w || !lab || w === lab)) a = { role: w || lab, by: "pair" }; else if (w || lab) a = { role: lab || w, by: "label" }; else if (place[x.secret]) a = { role: place[x.secret], by: "place" }; else a = { role: "", by: "" }; a.account = who;
			}
			if (!a) return null; a.chain = chain; a.of = R.id(x.secret); a.set = setOf[i] || ""; a.pub = raws[i] && a.role !== "master" ? (q ? q.text : R.pub(x.secret, chain)) : ""; return a;
		});
		function prev(q) { var e = 0; printed.forEach(function (p) { if (p.end <= q.at && p.end > e) e = p.end; }); return e; }
		return { about: out, account: good || who, chain: chain, proven: proven, keys: keys };
	};
	R.title = function (a) { return (a.account ? a.account + ": " : "") + (a.role ? S.ROLE[a.role][0] : "Private key"); };
	/* a name nobody chose: may be replaced by a better one */
	R.plain = function (t) { return /^(?:[a-z0-9.-]{3,16}: )?(Private key( \(\d+\))?|Key|Text of a QR code|Master password|Master key|SSH private key|(Owner|Active|Posting|Memo|Block-signing|Witness) key)$/.test(String(t).trim()); };

	/* SSH private key -> {pub: "ssh-ed25519 AAAA...", fp: "SHA256:..."} or null. The public half stands in the file, readable even when the key has a password. */
	function b64(b) { var s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
	R.ssh = function (t) {
		var m = /-----BEGIN ((?:OPENSSH|RSA) )?PRIVATE KEY-----([\s\S]*?)-----END/.exec(t), b, blob; if (!m || /Proc-Type|DEK-Info/.test(m[2])) return null;
		try { b = Uint8Array.from(atob(m[2].replace(/\s/g, "")), function (c) { return c.charCodeAt(0); }); } catch (e) { return null; }
		function u32(p) { if (p + 4 > b.length) throw 0; return (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0; }
		function der(p) { var l = b[p + 1], q = p + 2, n; if (l & 128) { n = l & 127; if (n > 3) throw 0; l = 0; while (n--) l = l << 8 | b[q++]; } if (q + l > b.length) throw 0; return { tag: b[p], a: q, z: q + l }; }
		try {
			if (m[1] === "OPENSSH ") { if (S.text(b.subarray(0, 14)) !== "openssh-key-v1") return null; var p = 15, i; for (i = 0; i < 3; i++) p += 4 + u32(p); p += 4; var n = u32(p); if (!n || p + 4 + n > b.length) return null; blob = b.slice(p + 4, p + 4 + n); }
			else {   // RSA: SEQUENCE {0, modulus, exponent, ...}, in PKCS#8 one level deeper
				var s = der(0), v = der(s.a), x = der(v.z); if (x.tag === 0x30) { if (hex(b.subarray(x.a, x.z)).indexOf("2a864886f70d010101") < 0) return null; var oct = der(x.z); s = der(oct.a); v = der(s.a); x = der(v.z); }
				var e = der(x.z), parts = [S.utf8("ssh-rsa"), b.subarray(e.a, e.z), b.subarray(x.a, x.z)], len = 0, at = 0; parts.forEach(function (q) { len += 4 + q.length; }); blob = new Uint8Array(len); parts.forEach(function (q) { blob.set([q.length >>> 24, q.length >>> 16 & 255, q.length >>> 8 & 255, q.length & 255], at); blob.set(q, at + 4); at += 4 + q.length; });
			}
			var tl = (blob[0] << 24 | blob[1] << 16 | blob[2] << 8 | blob[3]) >>> 0, type = S.text(blob.subarray(4, 4 + tl)); if (!/^[a-z0-9@.-]{5,60}$/.test(type)) return null;
			return { role: "ssh", by: "math", pub: type + " " + b64(blob), fp: "SHA256:" + b64(S.sha256(blob)).replace(/=+$/, ""), of: R.id(t) };
		} catch (err) { return null; }
	};

	/* ---------- Word and Excel files, tables ---------- */
	function u16(b, p) { return b[p] | b[p + 1] << 8; } function u32l(b, p) { return (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; }
	/* zip -> {names, read(name) -> Promise<text>} ; inflate = async raw deflate -> bytes, stops at max */
	R.zip = function (b, inflate) {
		var i, e = -1, n, p, f = {}; for (i = b.length - 22; i >= 0 && i > b.length - 66000; i--) if (u32l(b, i) === 0x06054b50) { e = i; break; } if (e < 0) return null; n = u16(b, e + 10); p = u32l(b, e + 16);
		for (i = 0; i < n && p + 46 <= b.length && u32l(b, p) === 0x02014b50; i++) { var nl = u16(b, p + 28), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); f[name] = { m: u16(b, p + 10), c: u32l(b, p + 20), o: u32l(b, p + 42) }; p += 46 + nl + u16(b, p + 30) + u16(b, p + 32); }
		return { names: Object.keys(f), read: function (name) { var z = Object.prototype.hasOwnProperty.call(f, name) && f[name]; if (!z) return Promise.resolve(""); var a = z.o + 30 + u16(b, z.o + 26) + u16(b, z.o + 28), d = b.subarray(a, a + z.c); return Promise.resolve(z.m === 0 ? d : z.m === 8 ? inflate(d, 30e6) : new Uint8Array(0)).then(function (x) { return new TextDecoder().decode(x); }); } };
	};
	function unx(s) { return s.replace(/<[^>]*>/g, "").replace(/&(#x?[0-9a-f]+|lt|gt|quot|apos|amp);/gi, function (m, e) { e = e.toLowerCase(); if (e[0] === "#") { var c = e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; } return { lt: "<", gt: ">", quot: "\"", apos: "'", amp: "&" }[e]; }); }
	/* rows of cells -> text the key finder understands: every cell on its own line behind its column's heading, the row's own first cell stays in front */
	R.grid = function (rows) {
		rows = rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); }); if (!rows.length) return ""; var head = rows.length > 1 && rows[0].filter(function (c) { return c.trim(); }).length > 1 && rows[0].every(function (c) { return c.length < 40; }) && rows.slice(1).some(function (r) { return r.some(function (c) { return c.length >= 40; }); }) ? rows[0] : null;
		return (head ? rows.slice(1) : rows).map(function (r) { return r.map(function (c, i) { return c.trim() ? (head && head[i] && head[i].trim() ? head[i].trim() + ": " : "") + c.trim() : ""; }).filter(Boolean).join("\n"); }).join("\n\n");
	};
	R.csv = function (t) {
		var l1 = t.split("\n")[0], d = ["\t", ";", ","].map(function (c) { return [l1.split(c).length, c]; }).sort(function (a, b) { return b[0] - a[0]; })[0]; if (d[0] < 2) return null; var rows = [[]], c = "", q = false, i;
		for (i = 0; i < t.length; i++) { var x = t[i]; if (q) { if (x === "\"") { if (t[i + 1] === "\"") { c += x; i++; } else q = false; } else c += x; } else if (x === "\"" && !c) q = true; else if (x === d[1]) { rows[rows.length - 1].push(c); c = ""; } else if (x === "\n") { rows[rows.length - 1].push(c); c = ""; rows.push([]); } else if (x !== "\r") c += x; }
		rows[rows.length - 1].push(c); return rows;
	};
	function docText(x) {
		var para = function (s) { return unx(s.replace(/<w:instrText[\s\S]*?<\/w:instrText>|<w:delText[\s\S]*?<\/w:delText>/g, "").replace(/<w:tab\s*\/>/g, "\t").replace(/<w:(?:br|cr)\b[^>]*>/g, "\n").replace(/<\/w:p>/g, "\n")); };
		return x.split(/(<w:tbl>(?:(?!<w:tbl>)[\s\S])*?<\/w:tbl>)/).map(function (s) { return /^<w:tbl>/.test(s) ? "\n" + R.grid((s.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).map(function (r) { return (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map(function (c) { return para(c).trim(); }); })) + "\n\n" : para(s); }).join("");
	}
	/* .docx / .xlsx bytes -> Promise<text or null> */
	R.office = function (b, inflate) {
		var z = b[0] === 80 && b[1] === 75 && R.zip(b, inflate); if (!z) return Promise.resolve(null); var seq = function (l) { return l.reduce(function (p, n) { return p.then(function (a) { return z.read(n).then(function (t) { a.push(t); return a; }); }); }, Promise.resolve([])); };
		if (z.names.indexOf("word/document.xml") >= 0) return seq(["word/document.xml"].concat(z.names.filter(function (n) { return /^word\/(header|footer|footnotes|comments)\d*\.xml$/.test(n); }))).then(function (l) { return l.map(docText).join("\n\n"); });
		if (z.names.indexOf("xl/workbook.xml") < 0) return Promise.resolve(null);
		return z.read("xl/sharedStrings.xml").then(function (ss) {
			var str = (ss.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).map(function (s) { return unx(s.replace(/<rPh[\s\S]*?<\/rPh>/g, "")); });
			return seq(z.names.filter(function (n) { return /^xl\/worksheets\/[^/]+\.xml$/.test(n); }).slice(0, 40)).then(function (l) { return l.map(function (x) {
				return R.grid((x.match(/<row[ >][\s\S]*?<\/row>/g) || []).slice(0, 20000).map(function (r) {
					var row = [], re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, m; while ((m = re.exec(r))) { var ref = /\br="([A-Z]+)\d+"/.exec(m[1]), t = /\bt="(\w+)"/.exec(m[1]), k = row.length, v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(m[2] || ""), i; if (ref) { k = 0; for (i = 0; i < ref[1].length; i++) k = k * 26 + ref[1].charCodeAt(i) - 64; k--; } if (k > 200) continue; while (row.length < k) row.push(""); row[k] = t && t[1] === "s" ? str[v ? +v[1] : -1] || "" : t && t[1] === "inlineStr" ? unx(m[2] || "") : v ? unx(v[1]) : ""; }
					return row;
				}));
			}).join("\n\n"); });
		});
	};
	root.KVRole = R; if (typeof module === "object" && module.exports) module.exports = R;
})(typeof globalThis !== "undefined" ? globalThis : this);

/* MES Keys: reading keys out of files, pictures and the camera (window.KVIn). Everything runs in this browser with libraries served from
   mes.fm itself (/keys/js/vendor/): pdf.js, jsQR, Tesseract. Nothing is uploaded. */
(function () {
	"use strict";
	var V = window.KV_VENDOR || "/keys/js/vendor/", I = {}, S = window.MESVault, got = {};
	function load(name, test) {
		if (test()) return Promise.resolve();
		if (!got[name]) got[name] = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = /^\//.test(name) ? name : V + name; s.onload = function () { res(); }; s.onerror = function () { delete got[name]; rej(new Error("A part of the page did not load. Check the connection and try again.")); }; document.head.appendChild(s); });
		return got[name];
	}
	I.load = load;
	I.qrLib = function () { return load("qrcode.js", function () { return !!window.qrcode; }); };
	/* text -> SVG of a QR code */
	I.qrSvg = function (t, level) {
		var q = window.qrcode(0, level || "M"), up = /^[0-9A-Z $%*+\-./:]+$/.test(t), n, d = "", y, x;
		if (up) q.addData(t, "Alphanumeric"); else q.addData(unescape(encodeURIComponent(t)), "Byte"); q.make(); n = q.getModuleCount();
		for (y = 0; y < n; y++) for (x = 0; x < n; x++) if (q.isDark(y, x)) { var w = 1; while (x + w < n && q.isDark(y, x + w)) w++; d += "M" + (x + 4) + " " + (y + 4) + "h" + w + "v1h-" + w + "z"; x += w - 1; }
		return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 8) + " " + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h' + (n + 8) + "v" + (n + 8) + 'H0z"/><path fill="#000" d="' + d + '"/></svg>';
	};

	/* ---------- pictures ---------- */
	I.canvas = function (w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
	I.toCanvas = function (blob, max) {
		return createImageBitmap(blob, { imageOrientation: "from-image" }).catch(function () { throw new Error("This browser can't open that picture. If it is an iPhone HEIC photo, open the page in Safari, or save the photo as JPG first."); }).then(function (b) {
			var k = Math.min(1, (max || 4000) / Math.max(b.width, b.height)), c = I.canvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k)));
			var g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close(); return c;
		});
	};
	function decode(c, fast) { var g = c.getContext("2d", { willReadFrequently: true }), d = g.getImageData(0, 0, c.width, c.height); return window.jsQR(d.data, c.width, c.height, { inversionAttempts: fast ? "dontInvert" : "attemptBoth" }); }
	I.qrQuick = function (c) { var r = decode(c, true); return r && r.data ? r.data : null; };
	/* every QR code in a picture. jsQR finds one code at a time and gets confused by a sheet full of them, so: the whole picture, then
	   smaller and smaller overlapping windows; a code that was read is painted over. */
	I.qrAll = function (src) {
		return load("jsqr.js", function () { return !!window.jsQR; }).then(function () {
			var out = [], seen = {}, boxes = [], W = src.width, H = src.height, base = I.canvas(W, H), bg = base.getContext("2d", { willReadFrequently: true }); bg.drawImage(src, 0, 0);
			function look(x, y, w, h) {
				for (var turn = 0; turn < 8; turn++) {
					var k = Math.min(1, 1100 / Math.max(w, h)), c = I.canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(base, x, y, w, h, 0, 0, c.width, c.height);
					var r = decode(c); if (!r || !r.data) return;
					if (!seen[r.data]) { seen[r.data] = 1; out.push(r.data); }
					var q = r.location; bg.fillStyle = "#fff"; bg.beginPath(); [q.topLeftCorner, q.topRightCorner, q.bottomRightCorner, q.bottomLeftCorner].forEach(function (p, i) { bg[i ? "lineTo" : "moveTo"](x + p.x / k, y + p.y / k); }); bg.closePath(); bg.fill();
					boxes.push([x + (q.topLeftCorner.x + q.bottomRightCorner.x) / 2 / k, y + (q.topLeftCorner.y + q.bottomRightCorner.y) / 2 / k, Math.hypot(q.topRightCorner.x - q.topLeftCorner.x, q.topRightCorner.y - q.topLeftCorner.y) / k]);
				}
			}
			var wins = [[0, 0, W, H]], short = Math.min(W, H);
			[0.62, 0.45].forEach(function (f) { var s = Math.round(short * f); if (s < 220) return; for (var y = 0; ; y += s / 2) { if (y + s > H) y = H - s; for (var x = 0; ; x += s / 2) { if (x + s > W) x = W - s; wins.push([x, y, s, s]); if (x + s >= W - 1) break; } if (y + s >= H - 1) break; } });
			function run(until) { var i = 0; return new Promise(function (res) { (function step() { var t = Date.now(); while (i < wins.length && Date.now() - t < 60 && !until(i)) { look.apply(null, wins[i]); i++; } if (i < wins.length && !until(i)) setTimeout(step, 0); else res(out); })(); }); }
			function native() { if (!window.BarcodeDetector) return Promise.resolve(); return new window.BarcodeDetector({ formats: ["qr_code"] }).detect(base).then(function (l) { l.forEach(function (r) { if (!r.rawValue || !S.readCode(r.rawValue) || seen[r.rawValue]) return; seen[r.rawValue] = 1; out.push(r.rawValue); var p = r.cornerPoints; bg.fillStyle = "#fff"; bg.beginPath(); p.forEach(function (q, i) { bg[i ? "lineTo" : "moveTo"](q.x, q.y); }); bg.closePath(); bg.fill(); boxes.push([(p[0].x + p[2].x) / 2, (p[0].y + p[2].y) / 2, Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)]); }); }).catch(function () { }); }   // the browser's own reader, where there is one
			function whole() { var c = out.length && S.readCode(out[0]); return c && Object.keys(out.reduce(function (o, t) { var x = S.readCode(t); if (x && x.set === c.set) o[x.i] = 1; return o; }, {})).length >= c.n; }
			return (I.noNative ? Promise.resolve() : native()).then(function () { return run(function (i) { return i > 1 && out.length && !S.readCode(out[0]) || i % 8 === 0 && whole(); }); }).then(function () {
				// a paper backup with codes still missing: now the size of a code is known, so look with windows that fit exactly one, where none was read yet
				if (!boxes.length || !S.readCode(out[0]) || whole()) return out;
				var z = boxes.map(function (b) { return b[2]; }).sort(function (a, b) { return a - b; })[boxes.length >> 1], end = Date.now() + 6000; wins = [];
				[1.3, 1.6].forEach(function (f) { var w = z * f, st = z * 0.33; for (var y = -z * 0.1; y + z * 0.9 < H; y += st) for (var x = -z * 0.1; x + z * 0.9 < W; x += st) if (!boxes.some(function (b) { return Math.abs(b[0] - x - w / 2) < z * 0.55 && Math.abs(b[1] - y - w / 2) < z * 0.55; })) wins.push([x, y, w, w]); });
				return run(function (i) { return Date.now() > end || i % 8 === 0 && whole(); });
			});
		});
	};
	var worker = null, onOcr = null;
	I.ocrWorker = function (say) {
		onOcr = say;
		return load("tesseract.min.js", function () { return !!window.Tesseract; }).then(function () {
			if (!worker) worker = window.Tesseract.createWorker("eng", 1, { workerPath: V + "worker.min.js", corePath: V + "tesseract-core-simd-lstm.wasm.js", langPath: V.replace(/\/$/, ""), workerBlobURL: false, gzip: true, logger: function (m) { if (onOcr && m.status === "recognizing text") onOcr(m.progress); }, errorHandler: function () { } });
			return worker;
		}).catch(ocrFail);
	};
	function ocrFail(e) { worker = null; throw new Error("Reading the picture did not work" + (e && e.message ? ": " + e.message : ".") + " The first time needs a connection (about 7 MB)."); }
	I.ocr = function (canvas, say) {
		return I.ocrWorker(say).then(function (w) {
			var k = Math.max(canvas.width, canvas.height) < 1400 ? 2 : 1, c = canvas; if (k > 1) { c = I.canvas(canvas.width * k, canvas.height * k); var g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, c.width, c.height); }
			return w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3" }).then(function () { return w.recognize(c, {}, { text: true, blocks: true }); }).then(function (r) { return keyLines(w, c, r.data, say).then(function (t) { return t; }); });
		}).catch(function (e) { if (/^Reading the picture/.test(e && e.message)) throw e; ocrFail(e); });
	};
	/* a password in a picture: every sign is possible and there is no checksum, so it is read at two sizes, and every different reading is given
	   back for the person to compare. Not through keyLines: that knows only the letters of a key (no dash, no 0). -> [text, ...] */
	I.ocrPass = function (canvas, say) {
		function prep(k) {
			var c = I.canvas(Math.max(1, Math.round(canvas.width * k)), Math.max(1, Math.round(canvas.height * k))), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, c.width, c.height);
			var d = g.getImageData(0, 0, c.width, c.height), b = d.data, sum = 0, i, y; for (i = 0; i < b.length; i += 4) { y = b[i] * 0.3 + b[i + 1] * 0.59 + b[i + 2] * 0.11; b[i] = b[i + 1] = b[i + 2] = y; sum += y; }
			if (sum / (b.length / 4) < 115) for (i = 0; i < b.length; i += 4) b[i] = b[i + 1] = b[i + 2] = 255 - b[i];      // light letters on a dark sheet
			g.putImageData(d, 0, 0); return c;
		}
		return I.ocrWorker(say).then(function (w) {
			var base = Math.max(0.4, Math.min(3, 1500 / canvas.width)), seen = [];
			return w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "6" }).then(function () {
				return [base, base * 0.66].reduce(function (p, k) { return p.then(function () { var c = prep(k); return w.recognize(c).then(function (r) { c.width = c.height = 1; I.passLines(r.data.text).forEach(function (t) { if (seen.indexOf(t) < 0) seen.push(t); }); }); }); }, Promise.resolve());
			}).then(function () { return seen.slice(0, 8); });
		});
	};
	/* the lines of a reading that can be a password; "Helper: abc" also gives "abc" */
	I.passLines = function (text) {
		var out = []; function add(t) { t = t.replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/^[\s|[\]]+|[\s|]+$/g, ""); if (t.length > 3 && /[a-z0-9]{2}/i.test(t) && out.indexOf(t) < 0) out.push(t); }
		String(text || "").split(/\n+/).forEach(function (l) { var m = /^[^:]{2,30}:\s+(\S.*)$/.exec(l.trim()); if (m) add(m[1]); add(l); }); return out;
	};
	/* lines with one very long word are probably keys: each is read again alone, at several sizes, with only the letters a key can have, and the
	   readings are put together (MESVault.fuse). A line that comes out right replaces the first reading in the text. */
	function keyLines(w, c, data, say) {
		var lines = []; (data.blocks || []).forEach(function (b) { b.paragraphs.forEach(function (p) { p.lines.forEach(function (l) { lines.push(l); }); }); }); if (!lines.length) return Promise.resolve(data.text || "");
		var out = [], i = 0, white = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
		return w.setParameters({ tessedit_char_whitelist: white, tessedit_pageseg_mode: "7" }).then(function next() {
			if (i >= lines.length) return out.join("\n");
			var l = lines[i++], t = l.text.replace(/\s+$/, ""), bare = t.replace(/\s/g, "");
			// the key may stand behind a label on the same line ("Memo: 5J..."): cut from the first long word on
			var ws = l.words || [], a = -1; ws.some(function (x, n) { var rest = ws.slice(n).map(function (y) { return y.text; }).join("").replace(/[^A-Za-z0-9]/g, ""); if (/^([Pp]?[5Ss][HJKhjk]|[KL]|[xyz]prv)/.test(x.text) && rest.length >= 45) { a = n; return true; } return false; });
			if (a < 0 || bare.length < 45) { out.push(t); return next(); }
			if (say) say(i / lines.length);
			var x0 = ws[a].bbox.x0, y0 = Math.min.apply(null, ws.slice(a).map(function (x) { return x.bbox.y0; })), x1 = l.bbox.x1, y1 = Math.max.apply(null, ws.slice(a).map(function (x) { return x.bbox.y1; })), h = y1 - y0, reads = [ws.slice(a).map(function (x) { return x.text; }).join("")], sizes = [[34, 0], [48, 0], [64, 0], [48, 1], [80, 0], [40, 1], [28, 0]], n = 0;
			return (function again() {
				if (n >= sizes.length) return Promise.resolve(null); var z = sizes[n++], m = h * 0.45, k = z[0] / h, cc = I.canvas(Math.round((x1 - x0 + 2 * m) * k) + 20, Math.round((h + 2 * m) * k) + 20), g = cc.getContext("2d", { willReadFrequently: true });
				g.fillStyle = "#fff"; g.fillRect(0, 0, cc.width, cc.height); g.imageSmoothingQuality = "high"; if (z[1]) g.filter = "grayscale(1) contrast(1.8)"; g.drawImage(c, x0 - m, y0 - m, x1 - x0 + 2 * m, h + 2 * m, 10, 10, (x1 - x0 + 2 * m) * k, (h + 2 * m) * k);
				return w.recognize(cc).then(function (r) { reads.push(r.data.text); var f = n < 3 ? null : S.fuse(reads, 500); return f || again(); });
			})().then(function (f) { if (window.KVReads) window.KVReads.push(reads); if (!f) f = S.fuse(reads, 3000); out.push(f ? ws.slice(0, a).map(function (x) { return x.text; }).join(" ") + " " + f.secret : t); return next(); });
		});
	}
	/* the reader keeps the last picture in its memory: thrown away when the vault locks */
	I.forget = function () { if (worker) { var w = worker; worker = null; Promise.resolve(w).then(function (x) { x.terminate(); }).catch(function () { }); } };

	/* ---------- PDFs ---------- */
	/* -> {pages, text, codes, needsOcr} ; o = {pass() -> Promise<password | null>, say(text)} */
	I.pdf = function (bytes, o) {
		o = o || {};
		return I.openPdf(bytes, o).then(function (doc) {
			var out = { pages: doc.numPages, text: "", codes: [], pics: [], spots: [] }, n = Math.min(doc.numPages, 40), i = 1;
			function page() {
				if (i > n) return Promise.resolve(out);
				if (o.say) o.say("Reading page " + i + " of " + n + "…");
				return doc.getPage(i).then(function (p) {
					return p.getTextContent().then(function (t) {
						var lastY = null, s = "", pw = p.getViewport({ scale: 1 }).width, no = i; t.items.forEach(function (it) { if (it.str && it.str.trim().length > 13) out.spots.push({ p: no, x: it.transform[4], y: it.transform[5], s: it.str, w: pw, sw: it.width || 0 }); }); t.items.forEach(function (it) { if (it.str == null) return; var y = it.transform[5]; if (lastY !== null && Math.abs(y - lastY) > 2) s += "\n"; else if (s && it.hasEOL) s += "\n"; s += it.str; lastY = y; }); out.text += s + "\n\n";
						return I.pdfPage(p, 1800).then(function (c) { return I.qrAll(c).then(function (q) { q.forEach(function (x) { if (out.codes.indexOf(x) < 0) out.codes.push(x); }); if (s.replace(/\s/g, "").length < 25 && out.pics.length < 10) out.pics.push(c); }); });
					});
				}).then(function () { i++; return page(); });
			}
			return page().then(function (r) { doc.destroy(); return r; });
		});
	};
	I.openPdf = function (bytes, o) {
		return load("pdf.min.js", function () { return !!window.pdfjsLib; }).then(function () {
			window.pdfjsLib.GlobalWorkerOptions.workerSrc = V + "pdf.worker.min.js";
			var task = window.pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false, enableXfa: false, disableFontFace: false });
			task.onPassword = function (set, why) { Promise.resolve(o && o.pass ? o.pass(why === 2) : null).then(function (p) { if (p == null) task.destroy(); else set(p); }); };
			return task.promise;
		}).catch(function (e) { throw new Error(/Password|destroyed/i.test(e && (e.name + e.message)) ? "This PDF has a password, so it was not read." : /did not load/.test(e && e.message) ? e.message : "This PDF could not be read. You can still keep it as a file."); });
	};
	I.pdfPage = function (p, px) { var v = p.getViewport({ scale: 1 }), v2 = p.getViewport({ scale: Math.min(4, px / Math.max(v.width, v.height)) }), c = I.canvas(Math.round(v2.width), Math.round(v2.height)), g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); return p.render({ canvasContext: g, viewport: v2 }).promise.then(function () { return c; }); };

	I.isPdf = function (f, b) { return /\.pdf$/i.test(f.name || "") || (b && b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70); };
	I.isPic = function (f) { return /^image\/(?!svg)/.test(f.type || "") || /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.test(f.name || ""); };
	/* text of a small text-like file, or null */
	I.asText = function (b) { if (b.length > 400000) return null; var i; for (i = 0; i < b.length; i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32)) return null; try { return S.text(b); } catch (e) { return null; } };
	/* the maths for public keys: window.KVEcc. Not there (no connection the first time)? Then the keys are kept without them. */
	I.eccLib = function () { return load("ecc.js", function () { return !!window.KVEcc; }).catch(function () { }); };
	/* raw deflate, as in .docx and .xlsx files; stops at max bytes */
	function inflate(d, max) {
		if (!window.DecompressionStream) return Promise.reject(new Error("This browser is too old to look inside Word and Excel files."));
		var r = new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [], n = 0;
		return (function next() { return r.read().then(function (x) { if (x.done) { var out = new Uint8Array(n), at = 0; parts.forEach(function (p) { out.set(p, at); at += p.length; }); return out; } n += x.value.length; if (n > max) { r.cancel(); throw new Error("This file is too big to look inside."); } parts.push(x.value); return next(); }); })();
	}
	/* text of a Word or Excel file, a table (.csv, .tsv) or a text file -> Promise<text or null> */
	I.textOf = function (f, b) {
		if (b[0] === 80 && b[1] === 75) return window.KVRole.office(b, inflate).catch(function (e) { throw new Error(/^This/.test(e.message) ? e.message : "This file could not be read. You can still keep it as a file."); });
		var t = I.asText(b), g = t && /\.(csv|tsv)$/i.test(f.name || "") && window.KVRole.csv(t); return Promise.resolve(g ? window.KVRole.grid(g) : t);
	};
	/* {text, codes} -> secrets found. A QR code's own text counts as a clean reading. */
	I.collect = function (text, codes, ocr) {
		var all = [], seen = {};
		(codes || []).forEach(function (c) {
			if (S.readCode(c)) return; var f = S.findSecrets(c, { repair: false }), clean = c.trim();
			if (!f.length && clean && !/^https?:\/\//i.test(clean) && clean.length < 3000) f = [{ kind: "note", title: "Text of a QR code", secret: clean, sure: null }];
			f.forEach(function (x) { x.qr = true; if (!seen[x.secret]) { seen[x.secret] = x; all.push(x); } });
		});
		S.findSecrets(text || "").forEach(function (x) { var had = seen[x.secret]; if (had) { if (/^(Private key|Text of a QR code)$/.test(had.title)) had.title = x.title; if (!had.role) had.role = x.role; return; } x.ocr = !!ocr; seen[x.secret] = x; all.push(x); });
		return all;
	};
	window.KVIn = I;
})();

/* MES Keys (mes.fm/keys): the page. The vault itself is lib.js (MESVault), reading files / pictures is import.js (KVIn).
   Rules kept here: secrets are only in memory while the vault is open; nothing about them goes into the address, localStorage, the console or
   a request; whatever is stored or synced is the sealed vault file. window.KVApp (phone / desktop apps) can add: bio, clip, save, print, shield. */
(function () {
	"use strict";
	var S = window.MESVault, I = window.KVIn, PW = window.MESPw, X = window.KVApp || {}, READER = "/keys/js/reader-html.js?v=5";
	var $ = function (i) { return document.getElementById(i); }, R = $("kv"), A = $("kv-app"), DL = $("kv-dlgs"); if (!R || !A) return;
	if (window.hashwasm) S.argon2 = window.hashwasm.argon2id;
	function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
	var G = window.KVRole, KINDS = { key: ["🔑", "Private key"], phrase: ["🌱", "Recovery phrase"], password: ["🔒", "Password"], ssh: ["🖥️", "SSH / server key"], note: ["📝", "Note"], file: ["📄", "File"], picture: ["🖼️", "Picture"] };
	var PREF = "mes-keys:prefs", prefs = { idle: 10, hide: true, clip: 30, last: "" }; try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || "{}")); } catch (e) { }
	function savePrefs() { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) { } }
	var D = null, v = null, demo = false;         // D = the vault file that is loaded (sealed), v = the open session or null
	var ui = { view: "items", sel: "", q: "", f: "", open: null, shown: false, tw: {} };
	var last = Date.now(), quietUntil = 0, cloud = null, urls = [];
	var phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || "") && navigator.maxTouchPoints > 1), ios = phone && !/Android/.test(navigator.userAgent);
	function d8(t) { return t ? new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : ""; }
	function iso(t) { var d = new Date(t || Date.now()), p = function (x) { return (x < 10 ? "0" : "") + x; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
	function kb(n) { return n < 1024 ? n + " bytes" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
	function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : d8(t); }
	function many(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

	/* ---------- messages and windows ---------- */
	var tT = 0; function toast(t, bad, act, fn) {
		var e = $("kv-toast"); e.innerHTML = "<span>" + esc(t) + "</span>" + (act ? '<button type="button" class="kv-link">' + esc(act) + "</button>" : ""); e.className = "kv-toast" + (bad ? " is-bad" : ""); e.hidden = false; clearTimeout(tT); tT = setTimeout(function () { e.hidden = true; }, bad ? 9000 : act ? 7000 : 3800);
		if (act) e.lastChild.onclick = function () { e.hidden = true; fn(); };
	}
	function oops(e) { if (!e || e.name === "AbortError" || e.code === "cancel" || e.code === "abort") return; toast(e.message || String(e), true); }
	var stack = [];
	/* o = {title, html, wide, cls, act(name, element, box), close(value)}; returns {el, close, find}. Esc closes the top one. */
	function win(o) {
		var w = document.createElement("div"), from = document.activeElement; w.className = "kv-modal" + (o.cls ? " " + o.cls : ""); w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); w.setAttribute("aria-label", o.title);
		w.innerHTML = '<div class="kv-box' + (o.wide ? " is-wide" : "") + '"><div class="kv-bar"><h3>' + esc(o.title) + '</h3><button type="button" class="kv-x" data-a="x" aria-label="Close">✕</button></div><div class="kv-in">' + o.html + "</div></div>";
		var me = { el: w, add: !!o.add, find: function (q) { return w.querySelector(q); }, close: function (val) { var i = stack.indexOf(me); if (i < 0) return; stack.splice(i, 1); w.remove(); if (o.close) o.close(val); if (from && from.isConnected) try { from.focus({ preventScroll: true }); } catch (e) { } } };
		w.addEventListener("click", function (e) { if (e.target === w && !o.sticky) return me.close(); var b = e.target.closest("[data-a]"); if (!b || !w.contains(b) || b.disabled) return; var a = b.getAttribute("data-a"); if (a === "x") return me.close(); if (/^(INPUT|SELECT|TEXTAREA)$/.test(b.tagName)) return; if (o.act) o.act(a, b, me, e); });
		w.addEventListener("submit", function (e) { e.preventDefault(); if (o.act) o.act("ok", e.target, me, e); });
		w.addEventListener("keydown", function (e) { if (e.key !== "Tab") return; var f = [].filter.call(w.querySelectorAll("button,input,select,textarea,a[href]"), function (x) { return !x.disabled && x.getClientRects().length; }); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } });
		DL.appendChild(w); stack.push(me); if (o.ready) o.ready(me);
		var f = w.querySelector("[autofocus]") || (phone ? null : w.querySelector(".kv-in input:not([type=checkbox]):not([type=radio]):not([type=file]),.kv-in textarea,.kv-in button")); if (f) f.focus(); return me;
	}
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && stack.length && !document.querySelector(".mes-pp, #mes-pp, .ss-panel:not([hidden])")) { e.preventDefault(); e.stopImmediatePropagation(); stack[stack.length - 1].close(); } }, true);
	function ask(title, html, yes, danger) { return new Promise(function (res) { win({ title: title, html: "<div>" + html + '</div><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button type="button" class="tu-btn tu-btn--primary' + (danger ? " kv-danger" : "") + '" data-a="yes">' + esc(yes) + "</button></div>", act: function (a, b, w) { if (a === "yes") { res(true); w.close(true); } }, close: function (x) { if (!x) res(false); } }); }); }
	function pwField(id, label, o) { o = o || {}; return '<div class="kv-f"><label for="' + id + '">' + esc(label) + '</label><div class="kv-pw"><input class="tu-input" type="password" id="' + id + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-bwignore' + (o.auto ? " autofocus" : "") + ">" + (o.fresh ? "" : '<button type="button" class="kv-eye kv-pwcam" data-pwcam="' + id + '" title="Read the password with the camera" aria-label="Read the password with the camera">📷</button>') + '<button type="button" class="kv-eye" data-eye="' + id + '" aria-label="Show or hide what is typed">Show</button></div></div>'; }
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-eye]"); if (!b) return; var i = $(b.getAttribute("data-eye")), on = i.type === "password"; i.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show"; });
	/* ---------- the key file (optional): a password can need a small file as well, see lib.js ----------
	   KF_LIVE: the button that turns it on. MES Keys 1.0 can't open such a vault, so it stays off until 1.1 is out on every platform
	   (claude-notes/keys.md, "Release of 1.1"). Opening a vault that has a key file always works. */
	var KF_LIVE = false, KF_ON = KF_LIVE || (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && !window.Capacitor && !X.app);
	var KFS = [];      // key files chosen since the last lock: only in memory, never stored
	function kfHave(f) { var ids = S.keyFiles(f); return KFS.filter(function (k) { return ids.indexOf(k.id) >= 0; })[0]; }
	function kfAdd(k) { if (!KFS.some(function (x) { return x.id === k.id; })) KFS.push(k); return k; }
	function kfForget() { KFS.forEach(function (k) { S.wipe(k.key); }); KFS = []; }
	function kfPick() { return pickFiles("", false).then(function (f) { if (!f.length) throw S.fail("cancel", ""); return bytesOf(f[0]); }).then(function (b) { var k = S.readKeyFile(b); if (!k) throw new Error("That is not a MES Keys key file. Its name starts with \"MES key file\"."); return k; }); }
	function kfIn(f) { var h = kfHave(f); return '<b class="kv-lab">Key file' + (h || S.fileOnly(f) ? "" : " (if your password goes with one)") + '</b><div class="kv-row">' + (h ? '<span class="kv-chip is-ok">✓ The key file is here</span>' : '<button type="button" class="tu-btn tu-btn--ghost" data-kfpick>📎 Choose the key file</button>') + "</div>"; }
	/* the row to choose the key file, only for a vault that has one */
	function kfField(f) { return f && S.keyFiles(f).length ? '<div class="kv-f kv-kf" data-ids="' + S.keyFiles(f).join(" ") + '">' + kfIn(f) + "</div>" : ""; }
	function kfTake(k) {
		var rows = [].filter.call(R.querySelectorAll(".kv-kf"), function (x) { return x.getAttribute("data-ids").split(" ").indexOf(k.id) >= 0; }); if (!rows.length) return toast("That key file belongs to another vault.", true);
		kfAdd(k); if ($("kv-ue")) $("kv-ue").textContent = ""; rows.forEach(function (x) { x.innerHTML = '<b class="kv-lab">Key file</b><div class="kv-row"><span class="kv-chip is-ok">✓ The key file is here</span></div>'; });
	}
	R.addEventListener("click", function (e) { if (e.target.closest("[data-kfpick]")) kfPick().then(kfTake).catch(oops); });

	/* asks for a password (and the key file, if the vault file f has one); test(pw) -> Promise; resolves with [pw, result] or null */
	function askPass(title, html, test, yes, f) {
		return new Promise(function (res) {
			win({ title: title, html: "<form>" + (html || "") + kfField(f) + pwField("kv-ap", "Password", { auto: true }) + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + esc(yes || "Open") + "</button></div></form>",
				act: function (a, b, w) { if (a !== "ok") return; var i = w.find("#kv-ap"), er = w.find(".kv-err"), p = i.value, go = w.find(".tu-btn--primary"); if (!p) return; er.textContent = ""; go.disabled = true; go.textContent = "Checking…"; setTimeout(function () { Promise.resolve(test(p)).then(function (r) { res([p, r]); w.close(true); }, function (e) { go.disabled = false; go.textContent = yes || "Open"; er.textContent = e.message; i.select(); }); }, 30); },
				close: function (x) { if (!x) res(null); } });
		});
	}

	/* ---------- choosing a new password ---------- */
	function strength(p) {
		var a = PW.analyze(p), sec = Math.pow(10, a.lg) / 2 / 1e5, lvl = !p ? 0 : a.lg < 9 ? 1 : a.lg < 12 ? 2 : a.lg < 15.5 ? 3 : a.lg < 19 ? 4 : 5;
		return { lvl: lvl, lg: a.lg, word: ["", "Far too weak", "Weak", "Fair", "Strong", "Very strong"][lvl], time: PW.timeText(sec), tips: a.tips || [] };
	}
	function newPass(id, label) { return pwField(id, label || "Password", { fresh: true }) + '<div class="kv-meter" id="' + id + '-m" data-l="0"><i></i><i></i><i></i><i></i><i></i></div><p class="kv-hint" id="' + id + '-t">A few random words are best: easy to write down, very hard to guess.</p><div class="kv-row"><button type="button" class="tu-btn tu-btn--ghost" data-make="' + id + '">🎲 Make a passphrase for me</button></div>' + pwField(id + "2", "The same password again", { fresh: true }) + '<p class="kv-hint" id="' + id + '-s"></p>'; }
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-make]"); if (!b) return; var id = b.getAttribute("data-make"), p = PW.passphrase({ words: 7, sep: "-" }); [id, id + "2"].forEach(function (x, n) { var i = $(x); i.value = n ? "" : p; i.type = "text"; var y = R.querySelector('[data-eye="' + x + '"]'); if (y) y.textContent = "Hide"; i.dispatchEvent(new Event("input", { bubbles: true })); }); $(id).focus(); toast("Write it on paper now, then type it once more."); });
	R.addEventListener("input", function (e) {
		var id = (e.target.id || "").replace(/2$/, ""), m = $(id + "-m"); if (!m) return; var p = $(id).value, s = strength(p), q = $(id + "2").value; m.setAttribute("data-l", s.lvl);
		$(id + "-t").textContent = !p ? "A few random words are best: easy to write down, very hard to guess." : s.word + ". A thief with strong computers (100,000 guesses a second) would need about: " + s.time + "." + (s.lvl < 4 && s.tips[0] ? " " + s.tips[0] : "") + (/^\s|\s$/.test(p) ? " It starts or ends with a space: is that on purpose?" : "");
		$(id + "-s").textContent = !q ? "" : p === q ? "✓ Both are the same." : p.indexOf(q) === 0 ? "" : "The two are not the same yet.";
	});
	/* checks the two fields; returns the password or throws */
	function takePass(id) { var p = $(id).value, s = strength(p); if (p.length < 8) throw new Error("Use at least 8 characters. Seven random words are much better."); if (s.lvl < 2) throw new Error("That password is far too easy to guess. Press \"Make a passphrase for me\"."); if (p !== $(id + "2").value) throw new Error("The two passwords are not the same. Type it again."); return p; }
	function okWeak(p) { return strength(p).lvl >= 3 ? Promise.resolve(true) : ask("This password is weak", "<p>Somebody who gets a copy of your vault could guess it: about <b>" + esc(strength(p).time) + "</b> with strong computers. A passphrase of seven random words would take longer than anyone can wait.</p>", "Use it anyway", true); }

	/* ---------- this browser's store: only sealed vault files ---------- */
	var dbP = null;
	function db() { if (!dbP) { dbP = new Promise(function (res, rej) { var q = indexedDB.open("mes-keys", 1); q.onupgradeneeded = function () { q.result.createObjectStore("vaults", { keyPath: "id" }); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); dbP.catch(function () { dbP = null; }); } return dbP; }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("vaults", mode), q = fn(t.objectStore("vaults")); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { rej(t.error || new Error("The browser could not store the vault.")); }; }); }); }
	var getRec = function (id) { return tx("readonly", function (s) { return s.get(id); }); }, allRecs = function () { return tx("readonly", function (s) { return s.getAll(); }).catch(function () { return []; }); };
	var chan = window.BroadcastChannel ? new BroadcastChannel("mes-keys") : null;
	function record() { var l = D.__mcl, o = { id: D.file.id, json: S.stringify(D.file), sum: D.file.sum, rev: D.file.rev, at: D.at || Date.now(), name: D.name, cloudSum: D.cloudSum || "" }; if (l) o.link = { p: l.p, ref: l.ref, name: l.name, ver: l.ver, dir: l.dir, hid: l.hid, at: l.at }; return o; }
	/* another tab may have saved the same vault in the meantime: then both are joined first */
	function keepHere() {
		if (!D || demo) return Promise.resolve(); if (!D.here) return Promise.resolve();
		return getRec(D.file.id).then(function (old) {
			if (old && D.seen && old.sum !== D.seen && old.sum !== D.file.sum && v) return S.parse(old.json).then(function (f) { return S.openWith(f, v); }).then(function (o) { return S.merge(v, o); }).then(function () { return S.commit(v); }).then(function () { D.file = v.file; }, function () { D.fork = true; });
		}).then(function () { var r = record(); return tx("readwrite", function (s) { return s.put(r); }).then(function () { D.seen = r.sum; if (chan) chan.postMessage({ id: r.id, sum: r.sum }); }); });
	}
	if (chan) chan.onmessage = function (e) {
		if (!D || demo || !D.here || !e.data || e.data.id !== D.file.id || e.data.sum === D.file.sum) return;
		getRec(D.file.id).then(function (r) { if (!r) return; return S.parse(r.json).then(function (f) { if (!v) { D.file = f; D.seen = r.sum; return; } return S.openWith(f, v).then(function (o) { v.file = o.file; v.index = o.index; D.file = o.file; D.seen = r.sum; if (!stack.length) draw(); }, function () { lock("The vault was changed in another tab. Open it again."); D.file = f; D.seen = r.sum; }); }); }).catch(function () { });
	};
	var queue = Promise.resolve();
	/* seals the open vault and stores it everywhere it is kept */
	function save(msg) {
		queue = queue.catch(function () { }).then(function () { if (!v) return; return S.commit(v).then(function () { D.file = v.file; D.at = Date.now(); D.loose = !D.here && !D.__mcl && !demo; return keepHere(); }).then(function () { if (cloud && D.__mcl) cloud.changed(D); if (msg) toast(msg); }); });
		return queue.then(function () { draw(); }, function (e) { D.loose = true; draw(); throw new Error("The vault could not be stored in this browser (" + (e && e.message || e) + "). Save a copy as a file now, or your last change is lost."); });
	}
	function fileName() { return (D && D.name) || "My keys.meskeys"; }

	/* ---------- cloud / a file on this computer: MESCloud, always with the sealed file ---------- */
	function setupCloud() {
		if (!window.MESCloud || cloud) return; var m = document.createElement("div"); m.id = "kv-cloud"; m.hidden = true; R.appendChild(m);
		cloud = window.MESCloud.attach({ app: "keys", what: "vault", title: "Keys", folder: "MES Apps/Keys", exts: [".meskeys"], defExt: "meskeys", accept: [{ description: "MES Keys vault", accept: { "application/octet-stream": [".meskeys"] } }], mount: m, toast: toast,
			doc: function () { return demo ? null : D; }, name: fileName, bytes: function (d) { d.sending = d.file.sum; return Promise.resolve(S.utf8(S.stringify(d.file))); },
			dirty: function (d) { return d.cloudSum !== d.file.sum; }, saved: function (d, name) { d.cloudSum = d.sending; d.loose = false; d.name = name || d.name; keepHere().then(draw, oops); },
			open: function (b, name) { return S.parse(b).then(function (f) { return adopt(f, name).then(function () { D.cloudSum = f.sum; return D; }); }); },
			merge: function (b, name, d) {
				return S.parse(b).then(function (f) {
					if (f.id !== d.file.id) throw new Error("The file \"" + name + "\" now holds another vault. Open the Cloud window and choose another place.");
					if (f.sum === d.file.sum) { d.cloudSum = f.sum; return; }
					if (!v) { if (d.cloudSum === d.file.sum) { d.file = f; d.cloudSum = f.sum; return keepHere().then(draw); } throw new Error("Both copies changed. Unlock the vault: it joins them."); }
					return S.openWith(f, v).then(function (o) { return S.merge(v, o); }).then(function () { return S.commit(v); }).then(function () { d.file = v.file; d.cloudSum = f.sum; toast("Joined with the copy from another device."); return keepHere(); }).then(function () { if (!stack.length) draw(); });
				});
			} });
		var c = $("mcl-dlg"); if (c) DL.appendChild(c); if (D) cloud.refresh();
	}
	function openCloud() { leaveFull(); if (!cloud) return toast("The cloud part of the page did not load. Reload the page.", true); quiet(); cloud.open(); }
	function leaveFull() { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); }

	/* loads a sealed file as the current vault (locked) */
	function adopt(f, name) {
		return getRec(f.id).catch(function () { }).then(function (r) {
			var go = function () {
				lock(null, true); demo = false; D = { file: f, name: name && /\.meskeys$/i.test(name) ? name : name ? name.replace(/\.[a-z]+$/i, "") + ".meskeys" : (r && r.name) || "", at: Date.now(), here: true, seen: r && r.sum };
				prefs.last = f.id; savePrefs(); if (r && r.link) { D.__mcl = r.link; D.cloudSum = r.cloudSum; } return keepHere().then(function () { ui.view = "items"; draw(); });
			};
			if (r && r.sum !== f.sum && r.rev > f.rev) return ask("Older copy", "<p>This browser has a <b>newer</b> copy of the same vault (saved " + r.rev + " times, this file " + f.rev + " times). Opening the file replaces the newer copy in this browser.</p>", "Use the older file", true).then(function (y) { if (y) return go(); throw S.fail("cancel", "Cancelled"); });
			return go();
		});
	}
	function fromRec(r) { return S.parse(r.json).then(function (f) { D = { file: f, name: r.name, at: r.at, here: true, seen: r.sum, cloudSum: r.cloudSum }; if (r.link) D.__mcl = r.link; prefs.last = r.id; savePrefs(); }); }

	/* ---------- lock ---------- */
	function dropOpen() { ui.open = null; ui.shown = false; urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; }
	function lock(why, silent) {
		kfForget();
		var was = !!v; v = null; dropOpen(); ui.sel = ""; ui.q = ""; while (stack.length) stack[stack.length - 1].close(); stopPrint(); I.forget(); G.forget(); if (demo) { demo = false; D = null; }
		if (was) { clipClear(); if (X.shield) X.shield(false); } if (!silent) { draw(); if (why) toast(why); }
	}
	["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "dragover", "drop"].forEach(function (k) { window.addEventListener(k, function () { last = Date.now(); }, { capture: true, passive: true }); });
	/* a file window, the camera app or a sign-in covers the page: that is not "gone" */
	function quiet(ms) { quietUntil = Date.now() + (ms || 180000); }
	var hidAt = 0;
	document.addEventListener("visibilitychange", function () { if (document.hidden) { hidAt = Date.now(); return; } var gone = hidAt ? Date.now() - hidAt : 0; hidAt = 0; tick(gone); });
	/* leaving the page locks AND draws the locked screen: the browser may keep the page as it is and show it again later (back button, tab groups) */
	window.addEventListener("pagehide", function () { if (v && !D.loose) lock(); }); window.addEventListener("pageshow", function (e) { if (!e.persisted) return; if (v) lock("Locked."); else if (D) draw(); });
	/* how long the vault stays open without use. While something is being put in (its window is open) at least 15 minutes, because then you are
	   busy in other windows too; whoever chose less than 5 minutes means it. */
	var TIMES = [[1, "1 minute"], [2, "2 minutes"], [5, "5 minutes"], [10, "10 minutes"], [15, "15 minutes"], [30, "30 minutes"], [60, "1 hour"], [120, "2 hours"], [0, "Never (not safe)"]];
	function adding() { return prefs.idle >= 5 && stack.some(function (w) { return w.add; }); }
	function idleMs() { return (adding() ? Math.max(15, prefs.idle) : prefs.idle) * 60000; }
	function tick(gone) {
		if (!v) { if (R.classList.contains("is-open")) draw(); return; }      // never an open screen without an open vault
		barNow(); var now = Date.now(); if (hidAt && !gone) gone = now - hidAt;
		if (prefs.hide && gone > 20000 && now > quietUntil && !adding()) return lock("Locked, because you left the page.");
		if (prefs.idle && now - last > idleMs()) return lock("Locked after " + many(idleMs() / 60000, "minute") + " without use.");
		var e = $("kv-left"); if (e && prefs.idle) { var s = Math.max(0, Math.round((idleMs() - (now - last)) / 1000)); e.textContent = Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	}
	setInterval(tick, 1000);
	window.addEventListener("beforeunload", function (e) { if (D && D.loose) { e.preventDefault(); e.returnValue = ""; } });

	/* ---------- clipboard ---------- */
	var clipT = 0, clipOn = false;
	function clipClear() { clearInterval(clipT); if (!clipOn) return; clipOn = false; var n = $("kv-clip"); if (n) n.remove(); if (X.clip) return X.clip("", 0); if (navigator.clipboard) navigator.clipboard.writeText("").catch(function () { clipOn = true; window.addEventListener("focus", clipClear, { once: true }); }); }
	function copy(t) {
		(X.clip ? Promise.resolve(X.clip(t, prefs.clip)) : navigator.clipboard.writeText(t)).then(function () {
			if (!prefs.clip) return toast("Copied."); clipOn = true; clearInterval(clipT); var n = $("kv-clip"); if (!n) { n = document.createElement("div"); n.id = "kv-clip"; n.className = "kv-clip"; n.innerHTML = '<span></span><button type="button" class="kv-link" data-c="now">Clear now</button><button type="button" class="kv-link" data-c="keep">Keep it</button>'; R.appendChild(n); n.onclick = function (e) { var c = e.target.getAttribute("data-c"); if (c === "now") { clipClear(); toast("Clipboard cleared."); } if (c === "keep") { clearInterval(clipT); clipOn = false; n.remove(); } }; }
			var end = Date.now() + prefs.clip * 1000, f = function () { var s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) return clipClear(); n.firstChild.textContent = "Copied. The clipboard is cleared in " + s + " s."; }; f(); clipT = setInterval(f, 500);
		}, function () { toast("The browser did not allow copying. Press Show and copy it by hand.", true); });
	}

	/* ---------- files out ---------- */
	function download(bytes, name) { if (X.save) return Promise.resolve(X.save(bytes, name)); quiet(20000); var u = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 30000); return Promise.resolve(); }
	function pickFiles(accept, multi, capture) { return new Promise(function (res) { var i = document.createElement("input"); i.type = "file"; if (accept) i.accept = accept; i.multiple = !!multi; if (capture) i.setAttribute("capture", "environment"); i.style.display = "none"; R.appendChild(i); quiet(); i.onchange = function () { var f = [].slice.call(i.files); i.remove(); res(f); }; i.addEventListener("cancel", function () { i.remove(); res([]); }); i.click(); }); }
	function bytesOf(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
	function readerHtml(file) { return I.load(READER, function () { return !!window.MES_KEYS_READER; }).then(function () { return window.MES_KEYS_READER.replace("<!--VAULT-->", function () { return file ? '<script type="application/json" id="vault">' + S.stringify(file) + "</" + "script>" : ""; }); }); }

	/* ================= screens ================= */
	function btn(a, t, cls, extra) { return '<button type="button" class="tu-btn ' + (cls || "tu-btn--ghost") + '" data-a="' + a + '"' + (extra || "") + ">" + t + "</button>"; }
	function draw() {
		R.classList.toggle("is-open", !!v); R.classList.toggle("is-demo", demo);
		if (!D) return drawStart(); if (!v) return drawLocked(); drawOpen(); if (cloud) cloud.refresh();
	}
	function net() { var on = navigator.onLine; return '<button type="button" class="kv-chip' + (on ? "" : " is-ok") + '" data-a="offline" title="How to use MES Keys without internet">' + (on ? "🌐 Online" : "✈️ Offline: safest") + "</button>"; }
	window.addEventListener("online", function () { netPaint(); }); window.addEventListener("offline", function () { netPaint(); });
	function netPaint() { var n = A.querySelector('[data-a="offline"].kv-chip'); if (n) n.outerHTML = net(); }
	function drawStart() {
		allRecs().then(function (rs) {
			if (D) return;
			A.innerHTML = '<div class="kv-hero"><div class="kv-safe" aria-hidden="true">🗝️</div><div><h2>A locked box for your keys</h2><p>Key files, private keys, recovery phrases and passwords, encrypted on this device before anything is stored.</p></div>' + net() + "</div>" +
				(rs.length ? '<div class="kv-card"><h3>Vaults in this browser</h3>' + rs.map(function (r) { return '<button type="button" class="kv-big" data-a="rec" data-id="' + esc(r.id) + '"><b>🔒 ' + esc((r.name || "My keys.meskeys").replace(/\.meskeys$/, "")) + "</b><span>Saved " + esc(ago(r.at)) + " · " + kb(r.json.length) + "</span></button>"; }).join("") + "</div>" : "") +
				'<div class="kv-tiles"><button type="button" class="kv-tile is-main" data-a="new"><i>➕</i><b>Make a new vault</b><span>Takes a minute. You need paper and a pen.</span></button>' +
				'<button type="button" class="kv-tile" data-a="openfile"><i>📂</i><b>Open a vault file</b><span>From a USB stick, a folder or a download (.meskeys).</span></button>' +
				(window.MESCloud && !X.noCloud ? '<button type="button" class="kv-tile" data-a="cloud"><i>☁️</i><b>Open from a cloud</b><span>OneDrive, Dropbox or Google Drive.</span></button>' : "") +
				'<button type="button" class="kv-tile" data-a="paper"><i>📷</i><b>Scan a paper backup</b><span>The printed QR codes, with the camera or photos.</span></button>' +
				(X.noHive ? "" : '<button type="button" class="kv-tile" data-a="hiveget"><i>⛓️</i><b>Get a copy from Hive</b><span>If you saved one there.</span></button>') +
				'<button type="button" class="kv-tile" data-a="demo"><i>👀</i><b>Just look around</b><span>A pretend vault with made-up keys. Nothing is stored.</span></button></div>' + how();
		});
	}
	function how() { return '<div class="kv-how" aria-label="How it works"><div><i>📄</i><b>Your keys</b><span>PDF, photo, text</span></div><em aria-hidden="true">→</em><div><i>🔐</i><b>Locked here</b><span>with your password, on this device</span></div><em aria-hidden="true">→</em><div><i>🗄️</i><b>Kept where you like</b><span>USB, paper, this browser, cloud</span></div></div>'; }
	function drawLocked() {
		var f = D.file, dev = f.locks.some(function (l) { return l.kdf === "hkdf-sha256"; });
		A.innerHTML = '<div class="kv-lock"><div class="kv-safe" aria-hidden="true">🔒</div><h2>' + esc(fileName().replace(/\.meskeys$/, "")) + '</h2><p class="kv-mut">Saved ' + esc(ago(D.at)) + " · " + kb(S.stringify(f).length) + " · " + many(f.rev, "save") + '</p><form id="kv-uf">' + kfField(f) + pwField("kv-up", "Password") + '<p class="kv-err" id="kv-ue" role="alert"></p><button class="tu-btn tu-btn--primary kv-wide" id="kv-ub">Unlock</button></form>' +
			(dev && X.bio ? '<button type="button" class="tu-btn tu-btn--ghost kv-wide" data-a="bio" id="kv-bio" hidden></button>' : "") + '<div class="kv-row kv-mid">' + net() + btn("other", "Another vault") + btn("forgot", "Forgot the password?") + "</div></div>";
		if (!phone) $("kv-up").focus({ preventScroll: true });
		if (dev && X.bio) X.bio.has(f.id).then(function (n) { var b = $("kv-bio"); if (!n || !b) return; b.textContent = "Unlock with " + n; b.hidden = false; if (!D.bioAsked) { D.bioAsked = true; bioOpen(); } }).catch(function () { });
	}
	A.addEventListener("submit", function (e) { if (e.target.id !== "kv-uf") return; e.preventDefault(); var p = $("kv-up").value, b = $("kv-ub"); if (!p) return; b.disabled = true; b.textContent = "Opening…"; $("kv-ue").textContent = ""; setTimeout(function () { unlock(p).catch(function (er) { if (!$("kv-ub")) return; $("kv-ub").disabled = false; $("kv-ub").textContent = "Unlock"; $("kv-ue").textContent = er.message; $("kv-up").select(); }); }, 30); });
	function unlock(secret) { return S.open(D.file, secret, KFS).then(function (s) { opened(s); if (typeof secret === "string") offerBio(secret); }); }
	function bioOn(pass) { var k = S.random(32); return X.bio.save(D.file.id, k).then(function () { return S.addLock(v, pass, k, X.device || "This device", { kfs: KFS }); }).then(function () { return save("Turned on."); }); }
	/* after the password was typed: offer Face ID / fingerprint, once per vault on this device. Not for a vault with a key file: it would open without the file. */
	function offerBio(pass) {
		var id = D.file.id, no = prefs.bioNo || {}; if (!X.bio || demo || no[id] || S.keyFiles(D.file).length) return;
		X.bio.has(id).then(function (on) {
			if (on || !v || !D || D.file.id !== id || stack.length) return;
			win({ title: "Open it faster next time?", html: "<p>Next time, you can open this vault with " + esc(X.bio.name) + " instead of typing the password on this device.</p><p class=\"kv-hint\">Your password is not stored: a separate random key is kept in this device's secure storage. Whoever can unlock with a finger or face set up on this device can then open the vault. Keep the password on paper: you need it if this stops working. You can turn it off under Passwords.</p>" +
				'<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">No, thanks</button><button type="button" class="tu-btn tu-btn--primary" data-a="on">Turn on</button></div>',
				act: function (a, b, w) { if (a !== "on") return; var p = pass; w.close(true); bioOn(p).catch(oops); },
				close: function (yes) { pass = ""; if (!yes && v) { no[id] = 1; prefs.bioNo = no; savePrefs(); } } });
		}).catch(function () { });
	}
	var pend = null, pendAt = 0;
	function opened(s) {
		v = s; last = Date.now(); ui.view = "items"; ui.f = ""; if (X.shield) X.shield(true); draw(); if (cloud && D.__mcl) { cloud.check(D); if (!demo && D.cloudSum !== D.file.sum) cloud.changed(D); } later();      // a change from just before the program was closed
		if (s.warnings.length) win({ title: "Something is wrong with this file", html: s.warnings.map(function (w) { return "<p>⚠️ " + esc(w.msg) + "</p>"; }).join("") + "<p>The vault is open so that you can save what is there. Compare it with another copy (USB or paper) before you trust it.</p>" });
	}
	function bioOpen() { X.bio.get(D.file.id).then(function (b) { if (b) return unlock(b); }).catch(function (e) { if (e && e.code === "wrong") toast("This phone's key was removed from the vault. Use the password.", true); else oops(e); }); }

	/* ---------- the open vault ---------- */
	var VIEWS = [["items", "🗝️", "Items"], ["places", "🗄️", "Where it is kept"], ["backup", "💾", "Backups"], ["pass", "🔐", "Passwords"], ["set", "⚙️", "Settings"]];
	function lastBackup() { var b = v.index.backups.filter(function (x) { return x.ok; }).sort(function (a, c) { return c.t - a.t; })[0]; return b ? b.t : 0; }
	function saveChip() {
		if (demo) return '<span class="kv-chip is-warn">Pretend vault: nothing is stored</span>'; if (D.loose) return '<button type="button" class="kv-chip is-bad" data-a="places">● Not stored anywhere yet</button>';
		var l = D.__mcl, w = l ? (l.p === "file" ? "file " + l.name : { onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p]) : "", bad = l && l.code; if (bad) return '<button type="button" class="kv-chip is-bad" data-a="cloud">⚠ ' + esc(l.code === "perm" ? "Allow the file again" : l.code === "auth" ? "Sign in again" : l.err || "Not saved") + "</button>";
		return '<button type="button" class="kv-chip is-ok" data-a="places">✓ ' + (D.here ? "In this browser" : "") + (w ? (D.here ? " + " : "Kept in ") + esc(w) : "") + "</button>";
	}
	/* autosave, always in sight above the tabs: off = one button to turn it on, on = where and whether the last change is there */
	var barWas = "";
	function autoBar() {
		if (demo || !cloud || X.noFs) return ""; var l = D.__mcl, on = l && cloud.auto(), w = l && ({ onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p] || "file"), bad = l && l.code, done = l && D.cloudSum === D.file.sum, can = window.showSaveFilePicker || !X.noCloud; if (!l && !can) return "";
		return '<div class="kv-auto' + (bad ? " is-bad" : on ? " is-on" : "") + '"><i aria-hidden="true">' + (bad ? "⚠️" : "☁️") + "</i><span><b>" + (bad ? "Autosave needs you" : on ? "Autosave is on" : "Autosave is off") + "</b> <small>" + (bad ? esc(l.code === "perm" ? "Allow the file again: " + l.name : l.code === "auth" ? "Sign in to " + w + " again" : l.err || "The last change was not saved") : l ? esc((w === "file" ? "" : w + ": ") + l.name) + (done ? " · ✓ everything is saved" : on ? " · saving…" : " · <b>the last changes are not in it yet</b>") : X.desk ? "Keep this vault in a file in your OneDrive, iCloud Drive or Dropbox folder. Every change is then saved there, locked." : "Keep this vault in OneDrive, Dropbox, Google Drive or a file. Every change is then saved there, locked.") + "</small></span>" + btn(on || bad ? "cloud" : "autosave", bad ? "Fix it" : on ? "Change" : "Turn on autosave", on && !bad ? "" : "tu-btn--primary") + "</div>";
	}
	function barNow() { var e = A.querySelector(".kv-auto"), h = e ? autoBar() : ""; if (h && h !== barWas) { barWas = h; e.outerHTML = h; } }
	/* "no backup yet": at the top of the list until it is hidden (per vault, on this device, for a year); then only under Backups */
	function nagDue() { return !demo && !!v.index.items.length && Date.now() - lastBackup() > 365 * 864e5; }
	function nagOff() { return Date.now() - ((prefs.nagOff || {})[D.file.id] || 0) < 365 * 864e5; }
	function nagText() { var b = lastBackup(); return (b ? "⏰ The last checked backup is from " + d8(b) + ". Check it once a year: paper fades and USB sticks die." : D.__mcl && cloud && cloud.auto() ? "💾 Autosave keeps one copy, and every mistake is saved there too. Make a separate backup on a USB stick or paper." : "💾 There is no backup outside this browser yet. If the browser's data is cleared, everything here is gone."); }
	function drawOpen() {
		var t = document.activeElement, keepQ = t && t.id === "kv-q", b = lastBackup(), n = v.index.items.length;
		A.innerHTML = '<div class="kv-top"><b class="kv-name">🔓 ' + esc(v.index.name) + "</b>" + (D.__mcl && !demo && cloud && !X.noFs ? "" : saveChip()) + net() + '<span class="kv-sp"></span><button type="button" class="tu-btn tu-btn--primary kv-locknow" data-a="lock">🔒 Lock now</button><button type="button" class="tu-btn tu-btn--ghost kv-time" data-a="locktime" aria-label="Change when the vault locks by itself">⏱ ' + (prefs.idle ? '<span id="kv-left"></span>' : "Never") + ' <i aria-hidden="true">▾</i></button></div>' + (barWas = autoBar()) +
			'<div class="kv-tabs" role="tablist">' + VIEWS.map(function (x) { return '<button type="button" role="tab" data-v="' + x[0] + '" aria-selected="' + (ui.view === x[0]) + '"><i>' + x[1] + "</i> <span>" + x[2] + "</span></button>"; }).join("") + "</div>" +
			(nagDue() && !nagOff() && ui.view === "items" ? '<div class="kv-banner"><span>' + nagText() + "</span>" + btn("backup", b ? "Check a backup" : "Make a backup", "tu-btn--primary") + btn("naghide", "Hide") + "</div>" : "") +
			'<div class="kv-view" id="kv-view"></div>';
		({ items: vItems, places: vPlaces, backup: vBackup, pass: vPass, set: vSet }[ui.view])($("kv-view")); tick(); if (keepQ && $("kv-q")) { $("kv-q").focus({ preventScroll: true }); $("kv-q").setSelectionRange(99, 99); }
	}
	/* ---------- folders: paths like "Hive/mes", see lib.js ---------- */
	function fp(p) { return S.folderName(p).replace(/\//g, " / "); }
	function inF() { return ui.f.slice(0, 2) === "d:" ? ui.f.slice(2) : ""; }      // the folder that is open in the list
	/* the folders beside the list: with many of them only the top ones and the way to the chosen one are open, until an arrow is pressed */
	function sideFolders() {
		var t = S.folderTree(v), cur = inF(), open = function (p) { return p in ui.tw ? ui.tw[p] : t.length <= 12 || cur === p || cur.indexOf(p + "/") === 0; };
		return t.filter(function (f) { var a = f.path.split("/"); for (var i = 1; i < a.length; i++) if (!open(a.slice(0, i).join("/"))) return false; return true; }).map(function (f) {
			var kids = t.some(function (x) { return x.path.indexOf(f.path + "/") === 0; }), o = open(f.path);
			return '<div class="kv-fd' + (cur.indexOf(f.path + "/") === 0 ? " is-way" : "") + '" data-d="' + Math.min(f.depth, 5) + '">' + (kids ? '<button type="button" class="kv-tw" data-tw="' + esc(f.path) + '" aria-expanded="' + o + '" aria-label="' + (o ? "Close " : "Open ") + esc(f.name) + '">' + (o ? "▾" : "▸") + "</button>" : '<i class="kv-tw0"></i>') + '<button type="button" class="kv-fil" data-f="d:' + esc(f.path) + '" aria-pressed="' + (cur === f.path) + '">📁 ' + esc(f.name) + " <small>" + f.all + "</small></button></div>";
		}).join("");
	}
	function folderOpts(cur, none, skip) { return '<option value="">' + none + "</option>" + S.folderTree(v).filter(function (f) { return !skip || f.path !== skip && f.path.indexOf(skip + "/") !== 0; }).map(function (f) { return '<option value="' + esc(f.path) + '"' + (f.path === cur ? " selected" : "") + ">" + esc(fp(f.path)) + "</option>"; }).join(""); }
	function longSelect(s) { if (s && s.options.length >= 10 && window.MESSelect) window.MESSelect.enhance(s, { placeholder: "Search folders…", noun: "folders" }); }
	/* a new folder (path = ""), or another name or place for one */
	function folderWin(path) {
		var a = path.split("/"), name = path ? a.pop() : "", up = path ? a.join("/") : inF();
		win({ title: path ? "Rename or move the folder" : "Add a folder", html: '<form><div class="kv-f"><label for="kv-dn">Name</label><input class="tu-input" id="kv-dn" maxlength="60" autocomplete="off" spellcheck="false" autofocus placeholder="for example: Hive" value="' + esc(name) + '"></div><div class="kv-f"><label for="kv-di">Inside</label><select class="tu-select" id="kv-di">' + folderOpts(up, "Nothing: at the top", path) + '</select></div><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + (path ? "Save" : "Add the folder") + "</button></div></form>",
			ready: function (w) { longSelect(w.find("#kv-di")); },
			act: function (x, b, w) {
				if (x !== "ok") return; var n = S.folderName(w.find("#kv-dn").value), i = w.find("#kv-di").value, to = (i ? i + "/" : "") + n, er = w.find(".kv-err"); if (!n) { er.textContent = "Give the folder a name."; return; }
				try { if (path) to = S.moveFolder(v, path, to); else { var fit = S.folderFit(v, to); if (S.folderTree(v).some(function (f) { return f.path === fit; })) throw new Error("There is already a folder with this name here."); to = S.addFolder(v, to); } } catch (e) { er.textContent = e.message; return; }
				w.close(true); dropOpen(); ui.view = "items"; ui.sel = ""; ui.q = ""; ui.f = "d:" + to; save(path ? "Saved." : "Folder added.").catch(oops);
			} });
	}
	function folderDel(path) {
		var f = S.folderTree(v).filter(function (x) { return x.path === path; })[0], up = path.split("/").slice(0, -1).join("/"); if (!f) return;
		ask("Remove the folder?", "<p><b>" + esc(fp(path)) + "</b></p><p>" + (f.all ? "Only the folder goes. " + (f.all === 1 ? "The item" : "The " + f.all + " items") + " in it " + (f.all === 1 ? "is" : "are") + " kept and " + (f.all === 1 ? "moves" : "move") + " " + (up ? "to <b>" + esc(fp(up)) + "</b>" : "to the top, outside any folder") + "." : "It holds no items.") + "</p>", "Remove the folder").then(function (y) { if (!y || !v) return; S.dropFolder(v, path); dropOpen(); ui.sel = ""; ui.f = up ? "d:" + up : ""; return save("Folder removed."); }).catch(oops);
	}
	/* many items into another folder at once; inside a folder only its own items are offered */
	function moveWin() {
		var cur = inF(), one = ui.sel; chooser("Move items to a folder", "<p>" + (cur ? "These are the items in <b>" + esc(fp(cur)) + "</b>. " : "") + "Tick the ones to move, then choose the folder below.</p>", folderField("", "Move to"), "Move them", function (ids, w) {
			var to = folderVal(w); if (to) to = S.addFolder(v, to); ids.forEach(function (id) { var i = S.find(v, id); if (i) { i.folder = to; i.edited = Math.max(Date.now(), i.edited + 1); } }); w.close(true); dropOpen(); ui.sel = ""; ui.q = ""; ui.f = to ? "d:" + to : ""; return save(many(ids.length, "item") + " moved.");
		}, { only: function (i) { return !cur || S.inFolder(i, cur); }, on: function (i) { return i.id === one; }, say: function (i) { return [fp(i.folder), i.acct].filter(Boolean).join(" · "); }, ready: folderReady });
	}
	function tags() { var o = {}; v.index.items.forEach(function (i) { (i.tags || []).forEach(function (t) { o[t] = (o[t] || 0) + 1; }); }); return Object.keys(o).sort().map(function (k) { return [k, o[k]]; }); }
	function vItems(el) {
		var c = function (f, t, n) { return '<button type="button" class="kv-fil" data-f="' + esc(f) + '" aria-pressed="' + (ui.f === f) + '">' + t + " <small>" + n + "</small></button>"; }, ks = {}; v.index.items.forEach(function (i) { ks[i.kind] = (ks[i.kind] || 0) + 1; });
		el.innerHTML = '<div class="kv-tools"><input type="search" class="tu-input" id="kv-q" placeholder="Search names, folders, tags" aria-label="Search" autocomplete="off" spellcheck="false" value="' + esc(ui.q) + '">' + btn("text", "✍️ Type or paste", "tu-btn--primary") + btn("file", "📄 File or PDF", "tu-btn--primary") + btn("photo", "📷 Photo or QR code", "tu-btn--primary") + btn("fadd", "📁 Add folder") + (v.index.items.length ? btn("fmove", "📂 Move items") : "") + "</div>" +
			'<div class="kv-main' + (ui.sel ? " has-sel" : "") + '"><nav class="kv-side" aria-label="Folders">' + c("", "All", v.index.items.length) + [["new", "🟢 In use"], ["old", "🗄 Old"]].map(function (e) { var n = v.index.items.filter(function (i) { return i.era === e[0]; }).length; return n ? c("e:" + e[0], e[1], n) : ""; }).join("") + sideFolders() + Object.keys(KINDS).filter(function (k) { return ks[k]; }).map(function (k) { return c("k:" + k, KINDS[k][0] + " " + KINDS[k][1], ks[k]); }).join("") + tags().map(function (t) { return c("t:" + t[0], "# " + esc(t[0]), t[1]); }).join("") + '</nav><div class="kv-list" id="kv-list"></div><section class="kv-det" id="kv-det" aria-live="polite"></section></div>';
		drawList(); drawItem();
	}
	function drawList() {
		var l = $("kv-list"); if (!l) return; var q = ui.q.trim().toLowerCase(), f = ui.f, x = f.slice(2), cur = inF(), head = "", kids = [];
		if (cur) {      // inside a folder: the way to it, its folders, then its own items; a search looks through everything below it
			var tree = S.folderTree(v), way = cur.split("/"); head = '<div class="kv-way"><div><button type="button" class="kv-link" data-f="">All</button>' + way.map(function (n, k) { return " › " + (k < way.length - 1 ? '<button type="button" class="kv-link" data-f="d:' + esc(way.slice(0, k + 1).join("/")) + '">' + esc(n) + "</button>" : "<b>" + esc(n) + "</b>"); }).join("") + '</div><div class="kv-row">' + btn("fadd", "➕ Folder in here") + btn("fren", "✏️ Rename or move") + btn("fdel", "🗑 Remove") + "</div></div>";
			if (!q) kids = tree.filter(function (t) { return t.path.indexOf(cur + "/") === 0 && t.depth === way.length; });
		}
		var a = v.index.items.filter(function (i) { return (!f || (f[0] === "e" ? (i.era || "") === x : f[0] === "d" ? (q ? S.inFolder(i, x) : S.folderName(i.folder) === x) : f[0] === "k" ? i.kind === x : (i.tags || []).indexOf(x) >= 0)) && (!q || [i.title, i.folder, fp(i.folder), i.fname, i.acct, (i.tags || []).join(" "), (KINDS[i.kind] || [])[1]].join(" ").toLowerCase().indexOf(q) >= 0); }).sort(function (a, b) { return (b.star ? 1 : 0) - (a.star ? 1 : 0) || (a.era === "old" ? 1 : 0) - (b.era === "old" ? 1 : 0) || a.title.localeCompare(b.title, undefined, { numeric: true }); });
		l.innerHTML = head + kids.map(function (t) { return '<button type="button" class="kv-it kv-sub" data-f="d:' + esc(t.path) + '"><i>📁</i><span><b>' + esc(t.name) + "</b><small>" + many(t.all, "item") + "</small></span><em>›</em></button>"; }).join("") + (a.length ? a.map(function (i) { return '<button type="button" class="kv-it' + (i.era === "old" ? " is-old" : "") + '" data-i="' + i.id + '" aria-current="' + (ui.sel === i.id) + '"><i>' + (KINDS[i.kind] || KINDS.note)[0] + "</i><span><b>" + (i.star ? "⭐ " : "") + esc(i.title) + "</b><small>" + esc([cur && !q ? "" : fp(i.folder), i.fname && i.fname !== i.title ? i.fname : "", i.data ? kb(i.size) : "", d8(i.edited)].filter(Boolean).join(" · ")) + "</small></span>" + eraTag(i) + (i.own ? '<em title="Has its own password">🔐</em>' : "") + "</button>"; }).join("") :
			kids.length ? "" : cur && !q ? '<p class="kv-empty">This folder is empty. Drop files here, or use the buttons above.</p>' : v.index.items.length ? '<p class="kv-empty">Nothing matches.</p>' : '<div class="kv-empty"><p><b>The vault is empty.</b></p><p>Drop files here, paste a key, or take a photo. From a PDF or a photo, just the keys can be picked out.</p></div>'); if (unknown().length) l.insertAdjacentHTML("beforeend", '<div class="kv-more">' + btn("findout", "🏷 What are these keys?") + "</div>");
	}
	function eraTag(i) { return i.era === "new" ? '<em class="kv-era is-new">In use</em>' : i.era === "old" ? '<em class="kv-era is-gone">Old</em>' : ""; }
	function dots(n) { return "•".repeat(Math.min(24, Math.max(8, n))); }
	function drawItem() {
		var el = $("kv-det"); if (!el) return; var i = ui.sel && S.find(v, ui.sel); if (!i) { ui.sel = ""; el.innerHTML = '<p class="kv-empty">' + (v.index.items.length ? "Choose an item to see it." : "") + "</p>"; return; }
		var o = ui.open, h = '<div class="kv-dh"><button type="button" class="tu-btn tu-btn--ghost kv-back" data-a="back">‹ List</button><h3>' + (KINDS[i.kind] || KINDS.note)[0] + " " + esc(i.title) + "</h3>" + eraTag(i) + "</div>" + '<p class="kv-mut">' + esc([i.folder && "📁 " + fp(i.folder), (i.tags || []).map(function (t) { return "#" + t; }).join(" "), "Changed " + d8(i.edited)].filter(Boolean).join(" · ")) + "</p>";
		if (!o || o.id !== i.id) { el.innerHTML = h + (i.own ? "<p>🔐 This item has its own password.</p>" + btn("itemopen", "Open the item", "tu-btn--primary") : '<p class="kv-mut">Opening…</p>'); if (!i.own) openItem(i); return; }
		var x = o.head, row = function (lab, val, key) { return val ? '<div class="kv-val"><small>' + lab + "</small><code>" + esc(val) + '</code><button type="button" class="tu-btn tu-btn--ghost" data-copy="' + key + '">Copy</button></div>' : ""; };
		var ab = x.about && x.secret && x.about.of === G.id(x.secret) ? x.about : null;
		if (i.era === "old") h += '<p class="kv-warnline">Marked as old: replaced by newer keys.</p>'; if (ab) h += row("Account", ab.account, "@account") + (S.ROLE[ab.role] ? '<p class="kv-hint"><b>' + S.ROLE[ab.role][0] + ".</b> " + esc(S.ROLE[ab.role][1]) + (ab.role !== "ssh" && S.BY[ab.by] ? "<br>" + S.BY[ab.by] + "." : "") + "</p>" : "") + row("Public key", ab.pub, "@pub") + row("Fingerprint", ab.fp, "@fp");
		h += row("User name", x.user, "user") + row("Address", x.url, "url");
		if (x.secret) h += '<div class="kv-sec"><pre class="' + (ui.shown ? "" : "is-dots") + '">' + (ui.shown ? (i.kind === "phrase" ? phraseHtml(x.secret) : esc(x.secret)) : dots(x.secret.length)) + '</pre><div class="kv-row">' + btn("show", ui.shown ? "🙈 Hide" : "👁 Show", "tu-btn--primary") + btn("copy", "📋 Copy", "tu-btn--primary") + (x.secret.length < 1200 ? btn("qr", "▦ QR code") : "") + "</div></div>" + (i.fixed ? '<p class="kv-hint">Read from a picture. ' + many(i.fixed, "letter") + " was misread and put right; the key's built-in check passes.</p>" : i.sure === false ? '<p class="kv-warnline">⚠ This was read from a picture or PDF and its built-in check fails: at least one letter is wrong. Compare it with the original.</p>' : i.sure ? '<p class="kv-hint">✓ The key\'s built-in check passes: no typing mistake in it.</p>' : "");
		if (x.notes) h += '<div class="kv-notes"><small>Notes</small><p>' + (ui.shown || !x.secret ? esc(x.notes).replace(/\n/g, "<br>") : dots(10) + ' <span class="kv-mut">(press Show)</span>') + "</p></div>";
		if (o.data.length) h += '<div class="kv-file"><div class="kv-fh"><b>' + esc(x.fname) + "</b> <small>" + kb(o.data.length) + '</small></div><div id="kv-prev"></div><div class="kv-row">' + btn("preview", ui.shown ? "🙈 Hide preview" : "👁 Preview", "tu-btn--primary") + btn("savefile", "⬇ Save the file") + (I.isPdf({ name: x.fname }, o.data) || I.isPic({ name: x.fname, type: x.mime }) || I.asText(o.data) != null || /\.(docx|xlsx)$/i.test(x.fname) ? btn("find", "🔎 Pick out the keys") : "") + "</div></div>";
		h += '<div class="kv-row kv-acts">' + btn("star", i.star ? "⭐ On top" : "☆ Keep on top") + btn("edit", "✏️ Edit") + (i.k || i.set || i.era ? btn("era", "🔁 New or old?") : "") + btn("own", i.own ? "🔐 Item password…" : "🔐 Give it its own password") + btn("print1", "🖨 Print") + btn("del", "🗑 Delete", "tu-btn--ghost kv-red") + "</div>"; el.innerHTML = h; if (ui.shown && o.data.length) preview();
	}
	function phraseHtml(p) { return '<span class="kv-words">' + p.trim().split(/\s+/).map(function (w, n) { return "<span><small>" + (n + 1) + "</small> " + esc(w) + "</span>"; }).join(" ") + "</span>"; }
	function openItem(i, pass) { return S.getItem(v, i.id, pass).then(function (x) { if (ui.sel !== i.id) return; dropOpen(); ui.open = { id: i.id, head: x.head, data: x.data, pass: pass || "" }; drawItem(); return x; }, function (e) { if (pass != null) throw e; var el = $("kv-det"); if (el) el.insertAdjacentHTML("beforeend", '<p class="kv-warnline">⚠ ' + esc(e.message) + "</p>"); }); }
	function select(id) { dropOpen(); ui.sel = id; var m = A.querySelector(".kv-main"); if (m) m.classList.toggle("has-sel", !!id); drawList(); drawItem(); if (id && innerWidth < 820) $("kv-det").scrollIntoView({ block: "start" }); }
	function preview() {
		var o = ui.open, b = $("kv-prev"), n = o.head.fname, t; if (!b) return; b.innerHTML = '<p class="kv-mut">Opening…</p>';
		if (I.isPic({ name: n, type: o.head.mime })) { var u = URL.createObjectURL(new Blob([o.data], { type: o.head.mime || "image/png" })); urls.push(u); b.innerHTML = '<img alt="">'; b.firstChild.onerror = function () { b.innerHTML = '<p class="kv-mut">This browser can\'t show this kind of picture.</p>'; }; b.firstChild.src = u; b.firstChild.alt = n; }
		else if (I.isPdf({ name: n }, o.data)) I.openPdf(o.data, { pass: pdfPass }).then(function (doc) { var i = 1, max = Math.min(doc.numPages, 20); b.innerHTML = doc.numPages > max ? '<p class="kv-mut">The first ' + max + " of " + doc.numPages + " pages:</p>" : ""; (function next() { if (i > max || ui.open !== o || !b.isConnected) return doc.destroy(); doc.getPage(i++).then(function (p) { return I.pdfPage(p, 1700); }).then(function (c) { if (ui.open === o) b.appendChild(c); next(); }); })(); }).catch(function (e) { b.innerHTML = '<p class="kv-warnline">' + esc(e.message) + "</p>"; });
		else if ((t = I.asText(o.data)) != null) { b.innerHTML = "<pre></pre>"; b.firstChild.textContent = t; }
		else b.innerHTML = '<p class="kv-mut">No preview for this kind of file. "Save the file" puts a normal, unprotected copy on this device: open it, then delete it again.</p>';
	}
	function pdfPass(again) { return askPass("This PDF has a password", "<p>" + (again ? "That was not it. " : "") + "The PDF's own password is needed to read it.</p>", function (p) { return p; }, "Read it").then(function (r) { return r ? r[0] : null; }); }

	/* ---------- add and edit ---------- */
	/* where it goes: the folders used last as buttons, all of them in a list, or a new one (inside the chosen one). In the window: ready: folderReady, then folderVal(w). */
	function folderField(val, label) {
		val = S.folderName(val); var rec = S.recentFolders(v, 5); if (val && rec.indexOf(val) < 0) rec.unshift(val);
		return '<div class="kv-f kv-fold"><label for="kv-fo">' + (label || "Folder (optional)") + "</label>" + (rec.length ? '<div class="kv-rec" role="group" aria-label="Folders used last"><small>Used last:</small>' + rec.map(function (p) { return '<button type="button" class="kv-chip" data-fo="' + esc(p) + '" aria-pressed="' + (p === val) + '">📁 ' + esc(fp(p)) + "</button>"; }).join("") + "</div>" : "") +
			'<div class="kv-fr"><select class="tu-select" id="kv-fo">' + folderOpts(val, "No folder") + '</select><button type="button" class="tu-btn tu-btn--ghost" data-fonew aria-expanded="false">➕ New folder</button></div><div class="kv-fnew" hidden><label for="kv-fn">Name of the new folder</label><input class="tu-input" id="kv-fn" maxlength="120" autocomplete="off" spellcheck="false" placeholder="for example: Hive"></div><p class="kv-hint kv-fsay" aria-live="polite" hidden></p></div>';
	}
	function folderReady(w) { var x = w.find ? w.find("#kv-fo") : null; if (x) { longSelect(x); folderSay(x.closest(".kv-fold")); } }
	function folderVal(w) { var b = w.find(".kv-fold"), n = b.querySelector(".kv-fnew").hidden ? "" : S.folderName(b.querySelector("#kv-fn").value), s = b.querySelector("#kv-fo").value; return S.folderFit(v, (s ? s + "/" : "") + n); }
	function folderSay(b) {
		if (!v || !b) return; var s = b.querySelector("#kv-fo").value, nw = b.querySelector(".kv-fnew"), to = folderVal({ find: function () { return b; } }), p = b.querySelector(".kv-fsay"), isNew = to && !S.folderTree(v).some(function (f) { return f.path === to; });
		[].forEach.call(b.querySelectorAll("[data-fo]"), function (c) { c.setAttribute("aria-pressed", c.getAttribute("data-fo") === s); }); nw.firstChild.textContent = s ? "Name of the new folder in " + fp(s) : "Name of the new folder"; p.hidden = !isNew; p.textContent = isNew ? "New folder: " + fp(to) : "";
	}
	R.addEventListener("click", function (e) {
		var b = e.target.closest("[data-fo],[data-fonew]"), f = b && b.closest(".kv-fold"); if (!f) return; var s = f.querySelector("#kv-fo"), n = f.querySelector(".kv-fnew");
		if (b.hasAttribute("data-fonew")) { n.hidden = !n.hidden; b.setAttribute("aria-expanded", !n.hidden); b.textContent = n.hidden ? "➕ New folder" : "✕ No new folder"; if (!n.hidden) f.querySelector("#kv-fn").focus(); } else s.value = s.value === b.getAttribute("data-fo") ? "" : b.getAttribute("data-fo");
		s.dispatchEvent(new Event("change", { bubbles: true }));
	});
	["input", "change"].forEach(function (k) { R.addEventListener(k, function (e) { if (/^kv-f[on]$/.test(e.target.id)) folderSay(e.target.closest(".kv-fold")); }); });
	function editText(i, o, preset) {
		var x = o ? o.head : { secret: preset || "" }, file = o && o.data.length, kind = i ? i.kind : "key", touched = !!i;
		win({ title: i ? "Edit" : "Type or paste a secret", sticky: true, add: true, html: "<form>" + (file ? "" : '<div class="kv-f"><label for="kv-s">The secret</label><textarea class="tu-input kv-ta" id="kv-s" rows="4" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-gramm="false" data-lpignore="true" placeholder="Paste a private key, a recovery phrase, a password or an SSH key">' + esc(x.secret) + '</textarea><p class="kv-hint" id="kv-what"></p></div>') +
			'<div class="kv-two"><div class="kv-f"><label for="kv-t">Name</label><input class="tu-input" id="kv-t" maxlength="120" autocomplete="off" spellcheck="false" placeholder="for example: Witness owner key" value="' + esc(i ? i.title : "") + '"></div><div class="kv-f"><label for="kv-k">Kind</label><select class="tu-select" id="kv-k">' + Object.keys(KINDS).filter(function (k) { return file ? /file|picture/.test(k) : !/file|picture/.test(k); }).map(function (k) { return '<option value="' + k + '"' + (k === kind ? " selected" : "") + ">" + KINDS[k][0] + " " + KINDS[k][1] + "</option>"; }).join("") + "</select></div></div>" +
			folderField(i ? i.folder : inF()) + '<div class="kv-f"><label for="kv-g">Tags (optional, with commas)</label><input class="tu-input" id="kv-g" autocomplete="off" value="' + esc(i ? (i.tags || []).join(", ") : "") + '"></div>' +
			"<details" + (x.user || x.url || x.notes ? " open" : "") + '><summary>User name, address, notes</summary><div class="kv-two"><div class="kv-f"><label for="kv-u">User name</label><input class="tu-input" id="kv-u" autocomplete="off" spellcheck="false" data-lpignore="true" value="' + esc(x.user) + '"></div><div class="kv-f"><label for="kv-w">Website or server address</label><input class="tu-input" id="kv-w" autocomplete="off" spellcheck="false" value="' + esc(x.url) + '"></div></div><div class="kv-f"><label for="kv-n">Notes</label><textarea class="tu-input" id="kv-n" rows="3" spellcheck="false" data-gramm="false">' + esc(x.notes) + "</textarea></div></details>" +
			'<p class="kv-hint">The name, folder and tags can be read by anyone who opens the vault. Do not write the secret itself into them.</p><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Save</button></div></form>',
			ready: function (w) {
				folderReady(w); var s = w.find("#kv-s"), k = w.find("#kv-k"), t = w.find("#kv-t"); if (!s) return; k.addEventListener("change", function () { touched = true; });
				var look = function () { var c = S.classify(s.value), h = w.find("#kv-what"); h.className = "kv-hint"; if (!c) { h.textContent = ""; return; } if (!touched) k.value = c.kind; t.placeholder = c.title; h.textContent = c.sure ? "✓ Looks like: " + c.title + ". Its built-in check passes." : c.sure === false ? "⚠ Looks like: " + c.title + ", but its built-in check fails. Is a letter missing or wrong?" : "Looks like: " + c.title + "."; if (c.sure === false) h.className = "kv-warnline"; }; s.addEventListener("input", look); if (preset) look();
			},
			act: function (a, b, w) {
				if (a !== "ok") return; var s = w.find("#kv-s"), sec = s ? s.value.replace(/^\s*\n|\s+$/g, "") : x.secret, k = w.find("#kv-k").value, c = s && S.classify(sec), t = w.find("#kv-t").value.trim() || (c && c.title) || (!i && KINDS[k][1]) || ""; if (k === "ssh" && sec) sec += "\n"; else if (k !== "note" && s) sec = sec.trim();
				if (s && !sec) { w.find(".kv-err").textContent = "Type or paste the secret first."; return; } if (!t) { w.find(".kv-err").textContent = "Give it a name."; return; }
				var meta = { title: t, kind: k, folder: folderVal(w), tags: w.find("#kv-g").value.split(",").map(function (g) { return g.trim().replace(/^#/, ""); }).filter(Boolean), sure: c ? c.sure : null }; if (i) { meta.id = i.id; if (file || sec === x.secret) delete meta.sure; else { meta.fixed = 0; meta.role = meta.k = meta.set = meta.look = undefined; } }
				var head = Object.assign({}, x, { secret: sec || undefined, user: w.find("#kv-u").value.trim() || undefined, url: w.find("#kv-w").value.trim() || undefined, notes: w.find("#kv-n").value.trim() || undefined }); if (!file && sec !== x.secret) { var sh = k === "ssh" && G.ssh(sec); head.about = sh ? whoHead({ about: sh }) : undefined; if (sh) meta.k = sh.of; } b.querySelector(".kv-end .tu-btn--primary").disabled = true; if (meta.folder) S.addFolder(v, meta.folder);
				S.putItem(v, meta, head, o ? o.data : null, o ? o.pass : "").then(function (it) { w.close(true); dropOpen(); ui.sel = it.id; if (o && o.pass) ui.open = { id: it.id, head: head, data: o.data, pass: o.pass }; if (!i) { ui.f = meta.folder ? "d:" + meta.folder : ""; ui.q = ""; } return save("Saved."); }).catch(oops);
			} });
	}
	function busy(title, add) { var w = win({ title: title, sticky: true, add: add, html: '<p class="kv-say" aria-live="polite">Working…</p><div class="kv-spin"></div>' }); return { say: function (t) { var e = w.find(".kv-say"); if (e) e.textContent = t; }, end: function () { w.close(); }, gone: function () { return stack.indexOf(w) < 0; } }; }
	var BIG = 8 * 1048576, MAX = 60 * 1048576;
	/* files -> what is in them -> the review window. rows = [{name, mime, data, pic, keep, found: [], pages: [canvas]}] */
	function intake(files) {
		if (!v) return; files = files.filter(function (f) { if (/\.meskeys$/i.test(f.name)) { bytesOf(f).then(S.parse).then(joinVault).catch(oops); return false; } if (f.size > MAX) { toast("\"" + f.name + "\" is bigger than 60 MB: too big for a vault.", true); return false; } return true; }); if (!files.length) return;
		var b = busy("Looking for keys", true), rows = [];
		files.reduce(function (p, f) {
			return p.then(function () { b.say("Reading " + f.name + "…"); return bytesOf(f); }).then(function (data) {
				if (data.length < 4096 && (I.asText(data) || "").indexOf("MES-KEYS-KEY-FILE") >= 0) { toast("\"" + f.name + "\" is a key file for a vault. It was left out: a key file inside a vault can't open anything.", true); return; }
				var r = { name: f.name || "file", mime: f.type || "", data: data, found: [], pages: [] }; rows.push(r);
				if (I.isPdf(f, data)) return I.pdf(data, { say: function (t) { b.say(f.name + ": " + t); }, pass: pdfPass }).then(function (x) { r.pages = x.pics; r.codes = x.codes; r.text = x.text; r.spots = x.spots; r.found = I.collect(x.text, x.codes); r.paper = x.codes.filter(S.readCode); }).catch(function (e) { r.err = e.message; });
				if (I.isPic(f)) { r.pic = true; return I.toCanvas(f).then(function (c) { r.pages = [c]; return I.qrAll(c); }).then(function (q) { r.codes = q; r.found = I.collect("", q); r.paper = q.filter(S.readCode); }).catch(function (e) { r.err = e.message; }); }
				return I.textOf(f, data).then(function (t) { if (t != null) { r.text = t; r.found = I.collect(t, []); } }).catch(function (e) { r.err = e.message; });
			});
		}, Promise.resolve()).then(function () {
			var gone = b.gone(); b.end(); if (gone || !v) return; var paper = [].concat.apply([], rows.map(function (r) { return r.paper || []; })); if (paper.length) { paperWin(paper); rows = rows.filter(function (r) { return !(r.paper && r.paper.length); }); } if (rows.length) review(rows);
		}).catch(function (e) { b.end(); oops(e); });
	}
	function badge(x) { return x.sure === true ? '<span class="kv-chip is-ok">✓ ' + (x.fixed ? many(x.fixed, "letter") + " put right, check passes" : "Built-in check passes") + "</span>" : x.sure === false ? '<span class="kv-chip is-bad">⚠ Misread: compare it</span>' : '<span class="kv-chip' + (x.ocr ? " is-warn" : "") + '">' + (x.ocr ? "Can't be checked: compare it" : "Has no built-in check") + "</span>"; }
	/* ---------- which key is this? (roles.js) ---------- */
	/* row = {name, text, spots, found, acct, chain, era}. First look: what the file's name and text say. */
	function whoFirst(r, pool) {
		var n = G.fromName(r.name), a = G.accounts(r.name, r.text), t = r.text || "", px = /pixa/i.test(t), hv = /\bhive\b|steem/i.test(t); var had = r.res && [r.acct, r.chain, r.era]; r.accts = a.list.concat((pool && pool.accts) || []); r.masters = (pool && pool.masters) || []; r.acct = a.likely; r.chain = n.chain || (px !== hv ? (px ? "PIX" : "STM") : ""); r.era = n.era; if (had) { r.acct = had[0] || r.acct; r.chain = had[1] || r.chain; r.era = had[2] || r.era; }      // a second look (after reading a picture) keeps what was typed
		var z = who(r); if (z.proven) r.acct = z.account; if (z.chain) r.chain = z.chain;
		r.found.forEach(function (x) { if (x.on !== false && x.about && v.index.items.some(function (i) { return i.k === x.about.of && i.id !== x.id; })) { x.dup = true; x.on = false; } });
	}
	function who(r) {
		var z = r.res = G.solve(r.found, { text: r.text, spots: r.spots, accounts: r.accts, account: r.acct, chain: r.chain, masters: r.masters });
		r.found.forEach(function (x, m) { x.about = z.about[m] || (x.kind === "ssh" ? G.ssh(x.secret) : null); if (x.about && x.about.role && x.about.role !== "ssh" && !x.titled) x.title = G.title(x.about); }); return z;
	}
	function whoKeys(r) { return r.found.some(function (x) { return x.about && x.about.role !== "ssh"; }); }
	/* everything of the same account that came with other keys (their phrase and file too) */
	function earlier(r) { var a = String(r.res.account || "").toLowerCase(), ks = {}, sets = {}; if (!a) return []; r.found.forEach(function (x) { if (x.about) ks[x.about.of] = 1; }); v.index.items.forEach(function (i) { if (i.set && i.k && ks[i.k]) sets[i.set] = 1; }); return v.index.items.filter(function (i) { return i.acct === a && !ks[i.k] && !sets[i.set]; }); }
	function whoSay(r) {
		var z = r.res, left = r.found.filter(function (x) { return x.about && x.about.role !== "ssh" && !/^(math|pair)$/.test(x.about.by); }).length, e = earlier(r), un = e.filter(function (i) { return i.era !== "old"; }), h = "";
		if (z.proven) h += '<p class="kv-okline">✓ Proven for <b>' + esc(z.account) + "</b>: " + many(z.proven, "key") + " made from the master key in the same file.</p>"; else if (z.keys && left) h += '<p class="kv-hint">' + (r.acct ? "The kind of key can't be proven with this account name. Is it spelled right?" : "Type the account name: then the kind of each key can be proven, if the master key is here too.") + "</p>";
		if (z.keys && !z.chain) h += '<p class="kv-hint">Choose where the keys are used, then their public keys are shown.</p>'; if (z.keys && !window.KVEcc) h += '<p class="kv-warnline">The part that works out public keys did not load. The keys can still be saved: "What are these keys?" under the list adds the rest later.</p>';
		if (r.era === "new" && un.length) h += '<label class="kv-ck"><input type="checkbox" data-rest="' + r.n + '"' + (r.rest === false ? "" : " checked") + "> Mark the " + many(un.length, "other item") + " of " + esc(z.account) + " in the vault as old</label>"; else if (e.length && !r.era) h += '<p class="kv-warnline">The vault already has other keys for ' + esc(z.account) + ". Say above which ones these are.</p>";
		return h;
	}
	var ERAS = [["", "Not marked"], ["new", "In use now"], ["old", "Old, replaced"]];
	function whoBox(r) {
		if (!whoKeys(r)) return ""; var n = r.n;
		return '<div class="kv-who"><div class="kv-three"><div class="kv-f"><label for="kv-ac' + n + '">Account name</label><input class="tu-input" id="kv-ac' + n + '" data-ac="' + n + '" value="' + esc(r.acct) + '" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="without @"></div><div class="kv-f"><label for="kv-cn' + n + '">Used on</label><select class="tu-select" id="kv-cn' + n + '" data-cn="' + n + '">' + [["", "Choose…"], ["PIX", "Pixagram (PIX…)"], ["STM", "Hive (STM…)"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === r.chain ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div><div class="kv-f"><label for="kv-er' + n + '">These keys are</label><select class="tu-select" id="kv-er' + n + '" data-er="' + n + '">' + ERAS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === (r.era || "") ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + '</select></div></div><div data-wh="' + n + '">' + whoSay(r) + "</div></div>";
	}
	function aboutHtml(x, n, m) {
		var a = x.about, h = ""; if (!a) return ""; if (a.role && S.ROLE[a.role]) h += '<p class="kv-hint">' + esc(S.ROLE[a.role][1]) + "</p>"; if (a.role !== "ssh" && a.by) h += '<span class="kv-chip' + (/^(math|pair)$/.test(a.by) ? " is-ok" : " is-warn") + '">' + esc(S.BY[a.by]) + "</span>";
		if (a.pub) h += '<div class="kv-pub"><small>Public key</small><code>' + esc(a.pub) + '</code><button type="button" class="tu-btn tu-btn--ghost" data-a="cpub" data-n="' + n + "." + m + '">Copy</button></div>'; if (a.fp) h += '<div class="kv-pub"><small>Fingerprint</small><code>' + esc(a.fp) + "</code></div>";
		return h + (x.dup ? '<p class="kv-hint">This key is already in the vault.</p>' : "");
	}
	/* typing in the boxes above changes names and notes in place, so nothing jumps and the cursor stays */
	function whoWire(rows, w) {
		function again(n) { var r = rows[n]; who(r); r.found.forEach(function (x, m) { var t = w.find('[data-ti="' + n + "." + m + '"]'), b = w.find('[data-ab="' + n + "." + m + '"]'); if (t && document.activeElement !== t) t.value = x.title; if (b) b.innerHTML = aboutHtml(x, n, m); }); say(n); }
		function say(n) { var e = w.find('[data-wh="' + n + '"]'); if (e) e.innerHTML = whoSay(rows[n]); }
		function hear(e) { var t = e.target, k; if ((k = t.getAttribute("data-ac")) != null) { rows[k].acct = t.value.trim().toLowerCase().replace(/^@/, ""); again(k); } if ((k = t.getAttribute("data-cn")) != null && e.type === "change") { rows[k].chain = t.value; again(k); } if ((k = t.getAttribute("data-er")) != null && e.type === "change") { rows[k].era = t.value; say(k); } if ((k = t.getAttribute("data-rest")) != null) rows[k].rest = t.checked; }
		w.el.addEventListener("input", hear); w.el.addEventListener("change", hear); return again;
	}
	/* what goes with an item: about = locked together with the secret; the rest is in the (also locked) list of the vault */
	function whoMeta(r, x) { var a = x.about, set = r.found.reduce(function (s, y) { return s || (y.about && y.about.set) || ""; }, "") || G.id("file|" + r.name).slice(0, 16), key = a && a.role !== "ssh"; return whoKeys(r) ? { role: (key && a.role) || undefined, acct: (r.res.account || undefined), k: a ? a.of : undefined, set: set, era: r.era || undefined } : { k: a ? a.of : undefined }; }
	function whoHead(x) { var a = x.about; if (!a || !(a.role || a.pub)) return undefined; return { role: a.role || undefined, by: a.by || undefined, account: a.account || undefined, chain: a.chain || undefined, pub: a.pub || undefined, fp: a.fp || undefined, of: a.of }; }
	function eraPairs(rows) { rows.forEach(function (r) { if (r.era === "new" && r.res.account) rows.forEach(function (o) { if (!o.era && o !== r && o.res.account === r.res.account && whoKeys(o)) o.era = "old"; }); }); }
	function whoRest(rows) { rows.forEach(function (r) { if (r.res && r.era === "new" && r.rest !== false) earlier(r).forEach(function (i) { i.era = "old"; i.edited = Date.now(); }); }); }
	/* items that are already in the vault */
	function unknown() { return v.index.items.filter(function (i) { return !i.own && (i.kind === "key" && !i.role || i.kind === "ssh" && !i.k) && !i.look; }); }
	function findOut() {
		var b = busy("Looking at the keys"), groups = {}, rows = [], pool = { accts: [], masters: [] }, all = v.index.items.filter(function (i) { return !i.own && /^(key|ssh|password|phrase)$/.test(i.kind); });
		I.eccLib().then(function () { return all.reduce(function (p, i) { return p.then(function () { return S.getItem(v, i.id); }).then(function (x) {
			var m = /^From (.+)$/m.exec(x.head.notes || ""), g = m ? m[1] : i.folder || i.title, r = groups[g]; if (!x.head.secret) return; if (!r) { r = groups[g] = { name: g, text: "", found: [] }; rows.push(r); }
			r.found.push({ id: i.id, it: i, head: x.head, data: x.data, secret: x.head.secret, kind: i.kind, title: i.title, titled: !G.plain(i.title), role: S.roleNear(i.title, i.title.length), on: true }); if (i.kind !== "ssh") pool.masters.push(x.head.secret.trim()); G.accounts(g, i.title + "\n" + (x.head.user ? "user: " + x.head.user : "")).list.slice(0, 40).forEach(function (a) { if (pool.accts.indexOf(a) < 0) pool.accts.push(a); });
		}); }, Promise.resolve()); }).then(function () {
			var gone = b.gone(); b.end(); if (gone || !v) return; rows.forEach(function (r) { var was = r.found.filter(function (x) { return x.it.era; })[0], ac = r.found.filter(function (x) { return x.it.acct; })[0]; whoFirst(r, pool); if (was) r.era = was.it.era; if (ac && !r.res.proven) { r.acct = ac.it.acct; if (ac.head.about && ac.head.about.chain) r.chain = r.chain || ac.head.about.chain; who(r); } });
			rows = rows.filter(function (r) { return r.found.some(function (x) { return x.about; }); }); rows.forEach(function (r, n) { r.n = n; }); eraPairs(rows); if (!rows.length) { all.forEach(function (i) { if (/key|ssh/.test(i.kind)) i.look = 1; }); save("").catch(oops); drawList(); return toast("There is nothing more to find out about these keys."); }
			win({ title: "What are these keys?", wide: true, sticky: true, html: '<p class="kv-hint">Worked out on this device, nothing is asked on the internet. Untick what should stay as it is.</p>' + rows.map(function (r, n) {
				return '<section class="kv-rev"><h4>' + esc(r.name) + "</h4>" + whoBox(r) + r.found.map(function (x, m) { return x.about ? '<div class="kv-fnd"><input type="checkbox" data-on="' + n + "." + m + '" checked aria-label="Change this one"><div><input class="tu-input" data-ti="' + n + "." + m + '" value="' + esc(x.title) + '" maxlength="120" autocomplete="off" aria-label="Name"><div data-ab="' + n + "." + m + '" class="kv-ab">' + aboutHtml(x, n, m) + "</div></div></div>" : ""; }).join("") + "</section>";
			}).join("") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button>' + btn("save", "Save", "tu-btn--primary") + "</div>",
				ready: function (w) { whoWire(rows, w); w.el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-ti"); if (k) { k = k.split("."); var x = rows[k[0]].found[k[1]]; x.title = e.target.value; x.titled = true; } }); w.el.addEventListener("change", function (e) { var k = e.target.getAttribute("data-on"); if (k) { k = k.split("."); rows[k[0]].found[k[1]].on = e.target.checked; } }); },
				act: function (a, el, w) {
					if (a === "cpub") return copyPub(rows, el); if (a !== "save") return; el.disabled = true; var n = 0; whoRest(rows);
					/* the phrase and the file that belong to them: same set, same mark */
					rows.forEach(function (r) { if (!whoKeys(r)) return; var m = whoMeta(r, {}), ids = r.found.filter(function (x) { return !x.about; }).map(function (x) { return x.id; }); v.index.items.forEach(function (i) { if (ids.indexOf(i.id) >= 0 || i.data && !i.own && i.fname === r.name) { i.set = m.set; i.acct = m.acct; i.era = m.era; i.edited = Date.now(); } }); });
					rows.reduce(function (p, r) { return r.found.reduce(function (q, x) { return q.then(function () { if (!x.on || !x.about || !v) return; n++; return S.putItem(v, Object.assign({ id: x.id, title: x.title.trim() || x.it.title }, whoMeta(r, x)), Object.assign({}, x.head, { about: whoHead(x) }), x.data && x.data.length ? x.data : null, ""); }); }, p); }, Promise.resolve()).then(function () { v.index.items.forEach(function (i) { if (i.kind === "key" && !i.role && !i.k || i.kind === "ssh" && !i.k) i.look = 1; }); w.close(true); dropOpen(); return save(many(n, "key") + " updated."); }).catch(oops);
				} });
		}).catch(function (e) { b.end(); oops(e); });
	}
	function copyPub(rows, b) { var k = b.getAttribute("data-n").split("."); navCopy(rows[k[0]].found[k[1]].about.pub); }
	/* a public key is no secret: copied without the timer that clears the clipboard */
	function navCopy(t) { (X.clip ? Promise.resolve(X.clip(t, 0)) : navigator.clipboard.writeText(t)).then(function () { toast("Copied."); }, function () { toast("The browser did not allow copying.", true); }); }
	/* in use or old: one item, or the whole set it came with */
	function eraWin(i) {
		var set = v.index.items.filter(function (x) { return i.set && x.set === i.set && x.id !== i.id; }), oth = v.index.items.filter(function (x) { return i.acct && x.acct === i.acct && x.set !== i.set && x.era !== "old"; });
		win({ title: "New or old keys?", html: "<p>MES Keys can't see which keys an account uses now, it asks nobody. To be sure, compare the <b>public keys</b> with the ones a block explorer shows for the account.</p><form>" + ERAS.map(function (e) { return '<label class="kv-ck"><input type="radio" name="kv-era" value="' + e[0] + '"' + ((i.era || "") === e[0] ? " checked" : "") + "> " + e[1] + "</label>"; }).join("") + (set.length ? '<hr><label class="kv-ck"><input type="checkbox" id="kv-eset" checked> Also the ' + many(set.length, "other item") + " of the same set</label>" : "") + (oth.length ? '<label class="kv-ck" id="kv-eol" hidden><input type="checkbox" id="kv-eoth" checked> Mark the ' + many(oth.length, "other item") + " of " + esc(i.acct) + " as old</label>" : "") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Save</button></div></form>',
			ready: function (w) { var f = function () { var l = w.find("#kv-eol"), c = w.find("[name=kv-era]:checked"); if (l) l.hidden = !c || c.value !== "new"; }; w.el.addEventListener("change", f); f(); },
			act: function (a, b, w) { if (a !== "ok") return; var e = w.find("[name=kv-era]:checked").value, c = w.find("#kv-eset"), o = w.find("#kv-eoth"), put = function (x, y) { x.era = y || undefined; x.edited = Date.now(); }; put(i, e); if (c && c.checked) set.forEach(function (x) { put(x, e); }); if (e === "new" && o && o.checked) oth.forEach(function (x) { put(x, "old"); }); w.close(true); save("Saved.").catch(oops); } });
	}

	function review(rows) { I.eccLib().then(function () { if (!v) return; rows.forEach(function (r, n) { r.n = n; whoFirst(r); });
		/* two sets of one account added together, one called "new": the other one is old */
		eraPairs(rows); review2(rows); }).catch(oops); }
	function review2(rows) {
		rows.forEach(function (r) { r.found.forEach(function (x) { x.on = !x.dup; }); r.keep = !r.found.length || (r.data.length <= BIG && !r.pic); if (r.pic && !r.found.length) r.keep = !r.fromCam; });
		/* a file with several keys gets its own folder, unless that is unticked */
		var sub = true, subSet = false; function many2(r) { return r.found.length > 1; } function ownF(r) { return S.folderName(r.name.replace(/\.[a-z0-9]+$/i, "").replace(/\//g, " ")) || "Keys"; }
		function body() {
			return rows.map(function (r, n) {
				return '<section class="kv-rev"><h4>' + (r.pic ? "🖼️ " : "📄 ") + esc(r.name) + " <small>" + (r.data ? kb(r.data.length) : "") + "</small></h4>" + (r.err ? '<p class="kv-warnline">' + esc(r.err) + "</p>" : "") +
					(r.found.length ? '<p class="kv-hint">' + many(r.found.length, "secret") + " found. Untick what you don't want.</p>" + whoBox(r) + r.found.map(function (x, m) { return '<div class="kv-fnd"><input type="checkbox" data-on="' + n + "." + m + '"' + (x.on ? " checked" : "") + ' aria-label="Save this one"><div><input class="tu-input" data-ti="' + n + "." + m + '" value="' + esc(x.title) + '" maxlength="120" autocomplete="off" aria-label="Name">' + '<div class="kv-pw"><textarea class="tu-input kv-ta' + (x.vis ? "" : " is-mask") + '" data-se="' + n + "." + m + '" rows="' + (x.secret.length > 60 ? 2 : 1) + '" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="The secret">' + esc(x.secret) + '</textarea><button type="button" class="kv-eye" data-a="vis" data-n="' + n + "." + m + '">' + (x.vis ? "Hide" : "Show") + '</button></div><div data-ba="' + n + "." + m + '">' + badge(x) + '</div><div class="kv-ab" data-ab="' + n + "." + m + '">' + aboutHtml(x, n, m) + "</div></div></div>"; }).join("") : r.err ? "" : '<p class="kv-hint">No keys were found in it' + (r.pages.length && !r.ocrDone ? " yet." : ".") + "</p>") +
					(r.pages.length && !r.ocrDone ? '<div class="kv-row">' + (r.pic ? btn("crop", "✂️ Crop, turn or make clearer", "", ' data-n="' + n + '"') : "") + btn("ocr", "🔎 Read the text in the picture", "tu-btn--primary", ' data-n="' + n + '"') + "</div>" + (r.pic ? '<p class="kv-hint">Reading works best when only the text is in the picture, straight and sharp.</p>' : "") : r.pic ? '<div class="kv-row">' + btn("crop", "✂️ Crop and read again", "", ' data-n="' + n + '"') + "</div>" : "") +
					'<label class="kv-ck"><input type="checkbox" data-keep="' + n + '"' + (r.keep ? " checked" : "") + "> Keep the whole " + (r.pic ? "picture" : "file") + " in the vault too" + (r.data && r.data.length > BIG ? " <b>(big: it makes every copy of the vault " + kb(r.data.length * 1.34) + " bigger)</b>" : "") + "</label></section>";
			}).join("") + folderField(inF()) + (rows.some(many2) ? '<label class="kv-ck"><input type="checkbox" id="kv-fsub"' + (sub ? " checked" : "") + "> " + (rows.length === 1 ? "Put them in their own folder in there, <b>" + esc(ownF(rows[0])) + "</b>" : "Make a folder in there for each file with several keys, named after the file") + "</label>" : "") + '<div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button>' + btn("save", "Put into the vault", "tu-btn--primary") + "</div>";
		}
		function at(s) { s = s.split("."); return rows[s[0]].found[s[1]]; }
		function redo(w) { var old = w.find("#kv-fo").value, nw = w.find(".kv-fnew").hidden ? null : w.find("#kv-fn").value; w.find(".kv-in").innerHTML = body(); w.find("#kv-fo").value = old; if (nw != null) { w.find("[data-fonew]").click(); w.find("#kv-fn").value = nw; } folderReady(w); }
		function ocr(n, w) {
			var r = rows[n], b = busy("Reading the picture"), i = 0, txt = ""; b.say("Getting ready… (the first time loads about 7 MB)");
			(function next() { if (i >= r.pages.length) return Promise.resolve(); return I.ocr(r.pages[i], function (p) { b.say("Reading" + (r.pages.length > 1 ? " page " + (i + 1) + " of " + r.pages.length : "") + "… " + Math.round(p * 100) + "%"); }).then(function (t) { txt += t + "\n\n"; i++; return next(); }); })().then(function () {
				b.end(); r.ocrDone = true; var have = r.found.map(function (x) { return x.secret; }), add = I.collect(txt, [], true).filter(function (x) { return have.indexOf(x.secret) < 0; }); add.forEach(function (x) { x.on = true; }); r.found = r.found.concat(add); r.text = (r.text || "") + "\n" + txt; whoFirst(r);
				if (!add.length && txt.trim().length > 3 && !r.found.length) { r.found.push({ kind: "note", title: "Text from " + r.name, secret: txt.trim(), sure: null, ocr: true, on: false, vis: true }); toast("No key was recognised. The text that was read is shown: tick it if you want to keep it."); } else if (!add.length) toast("Nothing new was found in the picture."); if (r.pic && r.found.length) r.keep = false; redo(w);
			}, function (e) { b.end(); oops(e); });
		}
		win({ title: rows.length === 1 ? "What should be kept?" : "What should be kept from these files?", wide: true, sticky: true, add: true, html: body(),
			ready: function (w) {
				folderReady(w); var again = whoWire(rows, w); w.el.addEventListener("input", function (e) { var t = e.target, k; if ((k = t.getAttribute("data-ti"))) { at(k).title = t.value; at(k).titled = true; } if ((k = t.getAttribute("data-se"))) { var x = at(k), c; x.secret = t.value.trim(); c = S.classify(x.secret); x.sure = c ? c.sure : /key|password/.test(x.kind) && x.sure !== null ? false : null; x.fixed = 0; w.find('[data-ba="' + k + '"]').innerHTML = badge(x); again(k.split(".")[0]); } });
				w.el.addEventListener("change", function (e) { var t = e.target, k; if ((k = t.getAttribute("data-on"))) at(k).on = t.checked; if ((k = t.getAttribute("data-keep")) != null) rows[k].keep = t.checked; if (t.id === "kv-fsub") { sub = t.checked; subSet = true; } });
				/* one file and a new folder typed for it: that is its own folder already */
				w.el.addEventListener("input", function (e) { var c = w.find("#kv-fsub"); if (e.target.id === "kv-fn" && c && !subSet && rows.length === 1) c.checked = sub = !e.target.value.trim(); });
			},
			act: function (a, b, w) {
				var n = b.getAttribute("data-n"); if (a === "vis") { var x = at(n); x.vis = !x.vis; w.find('[data-se="' + n + '"]').classList.toggle("is-mask", !x.vis); b.textContent = x.vis ? "Hide" : "Show"; }
				if (a === "cpub") return copyPub(rows, b); if (a === "ocr") ocr(+n, w); if (a === "crop") editPic(rows[n].orig || rows[n].pages[0]).then(function (c) { if (!c) return; rows[n].orig = rows[n].orig || rows[n].pages[0]; rows[n].pages = [c]; rows[n].ocrDone = false; return I.qrAll(c).then(function (q) { if (q.some(S.readCode)) { w.close(); return paperWin(q); } var h = rows[n].found.map(function (x) { return x.secret; }); I.collect("", q).forEach(function (x) { if (h.indexOf(x.secret) < 0) { x.on = true; rows[n].found.push(x); } }); whoFirst(rows[n]); redo(w); ocr(+n, w); }); }).catch(oops);
				if (a === "save") {
					var base = folderVal(w), jobs = [], src; rows.forEach(function (r) {
						var fo = base; if (sub && many2(r) && r.found.filter(function (x) { return x.on && x.secret; }).length + (r.keep && r.data ? 1 : 0) > 1) fo = S.folderFit(v, (base ? base + "/" : "") + ownF(r));
						r.found.forEach(function (x) { if (x.on && x.secret) jobs.push([Object.assign({ title: x.title.trim() || KINDS[x.kind][1], kind: x.kind, folder: fo, tags: [], sure: x.sure, fixed: x.fixed || 0 }, whoMeta(r, x)), { secret: x.secret, notes: "From " + r.name, about: whoHead(x) }, null]); });
						if (r.keep && r.data) { var im = r.pic || I.isPic(r); jobs.push([Object.assign(whoMeta(r, {}), { title: r.name, kind: im ? "picture" : /(^id_|ssh|\.pem$|\.ppk$)/i.test(r.name) ? "ssh" : "file", folder: fo, tags: [], fname: r.name, data: true, has: r.found.some(function (x) { return x.kind !== "note"; }) || undefined }), { fname: r.name, mime: r.mime }, r.data]); } if (!r.fromCam) src = true;
					});
					if (!jobs.length) return toast("Tick at least one thing to keep.", true); b.disabled = true; whoRest(rows); if (base) S.addFolder(v, base); jobs.forEach(function (j) { if (j[0].folder) S.addFolder(v, j[0].folder); }); var id = "";
					jobs.reduce(function (p, j) { return p.then(function () { return S.putItem(v, j[0], j[1], j[2], ""); }).then(function (it) { id = it.id; }); }, Promise.resolve()).then(function () { w.close(true); var fs = jobs.map(function (j) { return j[0].folder; }), at = fs.every(function (x) { return x === fs[0]; }) ? fs[0] : base; ui.f = at ? "d:" + at : ""; ui.q = ""; dropOpen(); ui.sel = jobs.length === 1 ? id : ""; return save(jobs.length === 1 ? "Saved." : many(jobs.length, "item") + " saved."); }).then(function () { if (src && !demo) originals(); }).catch(oops);
				}
			} });
	}
	function originals() { if (prefs.noOrig) return; win({ title: "The originals are still where they were", html: "<p>The vault holds a locked copy. The files you just added are still lying <b>unprotected</b> in their old folder.</p><ol class=\"kv-ol\"><li>Make a backup of the vault first, and check it.</li><li>Then delete the originals.</li><li>If they were in OneDrive, Dropbox, iCloud or Google Drive, also empty that service's recycle bin on its website.</li></ol><label class=\"kv-ck\"><input type=\"checkbox\" id=\"kv-no\"> Don't show this again</label><div class=\"kv-row kv-end\">" + btn("go", "Make a backup", "tu-btn--primary") + btn("x", "OK") + "</div>", act: function (a, b, w) { if (a === "go") { w.close(); ui.view = "backup"; draw(); } }, ready: function (w) { w.find("#kv-no").onchange = function () { prefs.noOrig = this.checked; savePrefs(); }; } }); }
	function editPic(c) { leaveFull(); return I.load("/main_js/photo-prep.js?v=3", function () { return !!window.MESPhotoPrep; }).then(function () { quiet(); return window.MESPhotoPrep.open(c, { title: "Cut out the part with the key", done: "Use this", mime: "image/png", maxSide: 3000 }); }).then(function (r) { return r && r.canvas; }); }

	/* ---------- camera and paper ---------- */
	/* live camera in `box`; onCodes([text]) for every frame with codes. -> {stop, shot() -> canvas} */
	function camera(box, onCodes) {
		var stop = false, st = null, vid = document.createElement("video"); vid.playsInline = true; vid.muted = true; vid.setAttribute("aria-label", "Camera"); box.textContent = ""; box.appendChild(vid);
		function shot(max) { var k = max ? Math.min(1, max / Math.max(vid.videoWidth, vid.videoHeight)) : 1, c = I.canvas(Math.round(vid.videoWidth * k), Math.round(vid.videoHeight * k)); c.getContext("2d", { willReadFrequently: true }).drawImage(vid, 0, 0, c.width, c.height); return c; }
		var ready = !navigator.mediaDevices ? Promise.reject(new Error("no camera")) : I.load("jsqr.js", function () { return !!window.jsQR; }).then(function () { return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }).then(function (s) { st = s; if (stop) { end(); return; } vid.srcObject = s; return vid.play(); }).then(function () { loop(); });
		ready.catch(function () { if (!stop) box.innerHTML = '<p class="kv-mut">The camera can\'t be used here. Choose photos instead.</p>'; });
		function loop() { if (stop) return; if (vid.videoWidth) { var t = I.qrQuick(shot(1000)); if (t) onCodes([t]); } setTimeout(loop, 90); }
		function end() { stop = true; if (st) st.getTracks().forEach(function (t) { t.stop(); }); vid.srcObject = null; } return { stop: end, shot: function () { return vid.videoWidth ? shot() : null; } };
	}
	function photoWin() {
		var cam; leaveFull(); win({ title: "Photo or QR code", wide: true, html: '<div class="kv-cam" id="kv-camb"></div><p class="kv-hint">Hold a QR code in front of the camera: it is read by itself. For printed or handwritten text, press "Take the photo". The picture stays on this device.</p><div class="kv-row">' + btn("shot", "📸 Take the photo", "tu-btn--primary") + btn("pick", "🖼️ Choose photos") + "</div>",
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { cam.stop(); w.close(); if (S.readCode(q[0])) return paperWin(q); review([{ name: "QR code", pic: true, fromCam: true, data: null, found: I.collect("", q), pages: [], ocrDone: true }]); }); },
			act: function (a, b, w) {
				if (a === "shot") { var c = cam.shot(); if (!c) return pickFiles("image/*", false, true).then(function (f) { if (f.length) { w.close(); intake(f); } }); w.close(); editPic(c).then(function (e) { if (!e) return; return new Promise(function (r) { e.toBlob(r, "image/jpeg", 0.92); }).then(bytesOf).then(function (d) { return I.qrAll(e).then(function (q) { if (q.some(S.readCode)) return paperWin(q); review([{ name: "Photo " + iso() + ".jpg", mime: "image/jpeg", pic: true, fromCam: true, data: d, codes: q, found: I.collect("", q), pages: [e] }]); }); }); }).catch(oops); }
				if (a === "pick") pickFiles("image/*", true).then(function (f) { if (f.length) { w.close(); intake(f); } });
			}, close: function () { cam.stop(); } });
	}
	/* a password shown on another screen or on paper: a QR code is read by itself, text only from the frame, and then the person compares it */
	function pwCam(id) {
		var cam, busyNow = false; leaveFull();
		function put(t, how) { var i = $(id); if (!i) return; i.value = t; i.type = "password"; var y = R.querySelector('[data-eye="' + id + '"]'); if (y) y.textContent = "Show"; i.dispatchEvent(new Event("input", { bubbles: true })); var f = i.form && i.form.querySelector(".tu-btn--primary"); (f || i).focus({ preventScroll: true }); toast("Password filled in from the " + how + "."); }
		function code(q, w) { if (!q || !q.trim()) return false; if (S.readCode(q)) { w.find("#kv-pcs").textContent = "That code is part of a paper backup, not a password."; return false; } cam.stop(); w.close(); put(q.trim(), "QR code"); return true; }
		function show(list, w) {
			var b = w.find("#kv-pcr"); w.find("#kv-pcs").textContent = list.length ? "" : "No text was found. Hold the camera closer and straight, so that the password fills the frame."; if (!list.length) { b.innerHTML = ""; return; }
			b.innerHTML = (list.length > 1 ? '<p class="kv-hint">More than one reading. Tap the right one:</p><div class="kv-pcl">' + list.map(function (t, n) { return '<button type="button" class="tu-btn tu-btn--ghost" data-a="take" data-n="' + n + '">' + esc(t) + "</button>"; }).join("") + "</div>" : "") +
				'<div class="kv-f"><label for="kv-pct">Compare every letter and put it right here</label><input class="tu-input kv-pct" id="kv-pct" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore data-bwignore></div><p class="kv-hint">Easy to mix up: O and 0, l and I and 1, rn and m, small and capital letters. Words are read well; a password of random signs is often read wrong, so a QR code is better for it.</p><button type="button" class="tu-btn tu-btn--primary kv-wide" data-a="use">Use this password</button>';
			w.list = list; w.find("#kv-pct").value = list[0]; b.scrollIntoView({ block: "nearest" });
		}
		function read(c, w) { busyNow = true; w.find("#kv-pcr").innerHTML = ""; w.find("#kv-pcs").textContent = "Reading…"; return I.ocrPass(c).then(function (l) { if (w.el.isConnected) show(l, w); }, function (e) { if (w.el.isConnected) w.find("#kv-pcs").textContent = e.message; }).then(function () { busyNow = false; c.width = c.height = 1; }); }
		win({ title: "Read the password with the camera", wide: true, html: '<div class="kv-scan"><div class="kv-cam" id="kv-camb"></div><i id="kv-pcf" aria-hidden="true"></i></div><p class="kv-hint">A QR code is read by itself. For text, put the password inside the frame and press the button. The picture stays on this device and is not kept.</p><div class="kv-row">' + btn("shot", "📸 Read the text in the frame", "tu-btn--primary") + btn("pick", "🖼️ Choose a photo") + '</div><p id="kv-pcs" role="status"></p><div id="kv-pcr"></div>',
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { if (!busyNow) code(q[0], w); }); },
			act: function (a, b, w) {
				if (a === "take") w.find("#kv-pct").value = w.list[+b.getAttribute("data-n")];
				if (a === "use") { var t = w.find("#kv-pct").value.trim(); if (!t) return; w.close(); put(t, "picture"); }
				if (busyNow) return;
				if (a === "shot") {
					var c = cam.shot(); if (!c) { w.find("#kv-pcs").textContent = "The camera is not ready. Choose a photo instead."; return; }
					var d = w.find("video").getBoundingClientRect(), f = w.find("#kv-pcf").getBoundingClientRect(), k = Math.min(d.width / c.width, d.height / c.height), cw = Math.min(c.width, f.width / k), ch = Math.min(c.height, f.height / k), o = I.canvas(Math.round(cw), Math.round(ch));
					o.getContext("2d", { willReadFrequently: true }).drawImage(c, (c.width - cw) / 2, (c.height - ch) / 2, cw, ch, 0, 0, o.width, o.height); c.width = c.height = 1; read(o, w);
				}
				if (a === "pick") pickFiles("image/*", false).then(function (l) { if (!l.length) return; busyNow = true; return I.toCanvas(l[0], 2600).then(function (c) { return I.qrAll(c).then(function (q) { if (!w.el.isConnected || q.length && code(q[0], w)) return; return read(c, w); }); }); }).catch(function (e) { if (w.el.isConnected && e && e.name !== "AbortError") w.find("#kv-pcs").textContent = e.message || String(e); }).then(function () { busyNow = false; });
			}, close: function () { cam.stop(); } });
	}
	R.addEventListener("click", function (e) { var b = e.target.closest("[data-pwcam]"); if (b) pwCam(b.getAttribute("data-pwcam")); });
	var paper = null;
	function paperWin(codes) {
		var cam; if (!paper) paper = null; leaveFull();
		function take(list, w) {
			var news = 0; list.forEach(function (t) { var c = S.readCode(t); if (!c) return; if (!paper || paper.set !== c.set || paper.n !== c.n) paper = { set: c.set, n: c.n, plain: c.plain, parts: {} }; if (!paper.parts[c.i]) { paper.parts[c.i] = c.d; news++; } });
			if (paper && w) { var h = "", i, m = 0; for (i = 1; i <= paper.n; i++) { h += '<i class="' + (paper.parts[i] ? "is-on" : "") + '">' + i + "</i>"; if (!paper.parts[i]) m++; } w.find("#kv-pp").innerHTML = "<p><b>" + (paper.n - m) + " of " + paper.n + "</b> codes read</p><div class=\"kv-dots\">" + h + "</div>"; if (news && navigator.vibrate) navigator.vibrate(30); if (!m && !paper.done) { paper.done = true; finish(w); } }
		}
		function finish(w) {
			var p = paper; S.fromCodes(p.set, p.n, p.parts, p.plain).then(function (f) {
				paper = null; w.close(); if (p.plain) { if (!v) return ask("A plain text", "<p>These codes hold a plain secret, not a vault. Open or make a vault first, then scan them again to put it in.</p>", "OK"); return review([{ name: "Paper", pic: true, fromCam: true, data: null, found: I.collect(f, []).concat(I.collect(f, []).length ? [] : [{ kind: "note", title: "Text from paper", secret: f, sure: null }]), pages: [], ocrDone: true }]); }
				if (v) return joinVault(f); return adopt(f, "From paper " + iso()).then(function () { toast("All codes read. Now type the password of this paper copy."); });
			}).catch(function (e) { paper = null; w.close(); oops(e); });
		}
		win({ title: "Scan a paper backup", wide: true, html: '<div class="kv-cam" id="kv-camb"></div><div id="kv-pp"><p>Hold the printed codes in front of the camera, one after the other, in any order.</p></div><div class="kv-row">' + btn("pick", "🖼️ Use photos or a PDF scan instead") + "</div>",
			ready: function (w) { cam = camera(w.find("#kv-camb"), function (q) { take(q, w); }); if (codes) setTimeout(function () { take(codes, w); }, 0); },
			act: function (a, b, w) { if (a === "pick") pickFiles("image/*,.pdf", true).then(function (fs) { if (!fs.length) return; var s = busy("Reading the codes"), n = 0; fs.reduce(function (p, f) { return p.then(function () { return bytesOf(f); }).then(function (d) { return I.isPdf(f, d) ? I.pdf(d, { say: s.say }).then(function (x) { return x.codes; }) : I.toCanvas(f).then(I.qrAll); }).then(function (q) { n += q.length; s.end(); take(q, w); }); }, Promise.resolve()).then(function () { s.end(); if (!n) toast("No codes were found. Take the photo closer, from straight above, in good light.", true); }, function (e) { s.end(); oops(e); }); }); },
			close: function () { cam.stop(); } });
	}
	/* another vault file while one is open: take its items over */
	function joinVault(f) {
		return askPass("Take over the items?", "<p>This is " + (f.id === D.file.id ? "another copy of the open vault" : "another vault") + ". Its items can be added to the open one. Type <b>its</b> password.</p>", function (p) { return S.open(f, p, KFS); }, "Add its items", f).then(function (r) { if (!r) return; return S.merge(v, r[1]).then(function (o) { return save(o.added + o.newer ? many(o.added, "new item") + ", " + o.newer + " updated." + (o.skipped.length ? " Not taken over (own password): " + o.skipped.join(", ") : "") : "Nothing new in it: you have everything already."); }); }).catch(oops);
	}

	/* ---------- where it is kept ---------- */
	function safe(n) { return '<span class="kv-safety" role="img" aria-label="Safety ' + n + ' of 5" title="How safe: ' + n + ' of 5"><i class="' + (n > 0 ? "on" : "") + '"></i><i class="' + (n > 1 ? "on" : "") + '"></i><i class="' + (n > 2 ? "on" : "") + '"></i><i class="' + (n > 3 ? "on" : "") + '"></i><i class="' + (n > 4 ? "on" : "") + '"></i></span>'; }
	function place(icon, name, n, text, state, acts) { return '<section class="kv-place"><h3>' + icon + " " + name + "</h3>" + safe(n) + "<p>" + text + "</p>" + (state ? '<p class="kv-state">' + state + "</p>" : "") + '<div class="kv-row">' + acts + "</div></section>"; }
	function vPlaces(el) {
		var l = D.__mcl, fs = !!window.showSaveFilePicker, brave = !!navigator.brave, where = l && (l.p === "file" ? "" : { onedrive: "OneDrive", dropbox: "Dropbox", gdrive: "Google Drive" }[l.p]);
		el.innerHTML = '<p>Every copy is the same locked file. The less a place has to do with the internet, the safer it is.</p><div class="kv-places">' +
			place("🖨️", "Paper", 5, "Can't be hacked, lasts for decades. Keep it dry and away from the password.", "", btn("backup", "Print a copy", "tu-btn--primary")) +
			place("🔌", "USB stick", 5, "Only reachable while it is plugged in. Sticks can fail, so check it once a year.", "", btn("backup", "Copy to a USB stick", "tu-btn--primary")) +
			(X.noFs ? "" : place("💻", "A file on this computer", 4, "You decide the folder. A folder that syncs (OneDrive, iCloud Drive, Dropbox) also puts it into that cloud." + (!fs && !phone ? (brave ? " <b>Brave</b> needs one switch for this: open <code>brave://flags/#file-system-access-api</code>, choose Enabled and restart. Until then use Save a copy." : " This browser can only save copies; Chrome and Edge can also keep one file up to date.") : ""), l && l.p === "file" ? (cloud && cloud.auto() ? "✓ Kept up to date in <b>" : "Saved on request in <b>") + esc(l.name) + "</b>" : "", (fs ? btn("cloud", l && l.p === "file" ? "Change" : "Keep it in a file", "tu-btn--primary") : "") + btn("savecopy", "Save a copy"))) +
			place(X.noFs ? "📱" : "🌐", X.noFs ? "This phone" : X.desk ? "This program" : "This browser", 3, X.noFs ? "Quick to open. Lost when the app is deleted, so make a backup." : "Quick to open. It is gone when the browser's data is cleared, so never let it be the only copy.", D.here ? "✓ A locked copy is here" + (D.persist ? ", and the browser has promised not to throw it away" : "") : "No copy here", btn("here", D.here ? "Remove from this " + (X.noFs ? "phone" : "browser") : "Keep a copy here")) +
			(X.desk ? "" : X.noCloud ? place("☁️", "iCloud, Drive, OneDrive, Dropbox", 3, "Save a locked copy with the phone's own share window. Only your password protects it there.", "", btn("savecopy", "Save a copy to…", "tu-btn--primary")) :
				place("☁️", "OneDrive, Dropbox, Google Drive", 3, "The same vault on all your devices. The company only gets the locked file, so everything depends on a strong password.", where ? (cloud && cloud.auto() ? "✓ Kept up to date in <b>" : "Saved on request in <b>") + where + "</b>: " + esc(l.name) + (l.code ? ' <span class="kv-bad">(' + esc(l.err || l.code) + ")</span>" : "") : "", btn("cloud", where ? "Change" : "Connect", "tu-btn--primary")) +
				place("🍎", "iCloud", 3, ios ? "Save a copy, then choose <b>Files</b> and <b>iCloud Drive</b>. To open it here: Open a vault file." : "On a Mac, keep the file in the <b>iCloud Drive</b> folder. On an iPhone, save a copy into the Files app.", "", fs ? btn("cloud", "Keep it in a file") : btn("savecopy", "Save a copy"))) +
			(X.noHive ? "" : place("⛓️", "Hive blockchain", 1, "<b>Public and permanent.</b> Everyone can download the locked copy, forever, and nobody can delete it, not even you. If its password is ever found, it opens. Not for owner keys or recovery phrases.", "Off", btn("hive", "Save chosen items…") + btn("hiveget", "Get a copy back"))) + "</div>" + '<div class="kv-row">' + btn("offline", "✈️ Use it without internet") + btn("closev", "Close this vault") + "</div>";
		if (navigator.storage && navigator.storage.persisted && D.persist == null) navigator.storage.persisted().then(function (y) { D.persist = !!y; if (y && ui.view === "places" && v) draw(); });
	}
	function offlineWin() {
		win({ title: "Use it without internet", wide: true, html: "<p>MES Keys needs no internet. With the connection off, nothing can get in or out while your keys are on the screen.</p><ol class=\"kv-ol\">" + (X.app ? "" : "<li><b>Open this page once</b> while you are online. After that it opens without internet too.</li>") + "<li><b>Switch Wi-Fi off</b> (or airplane mode). The sign at the top then says Offline.</li><li>Unlock, do what you need, and <b>press Lock now</b>.</li><li>Close the " + (X.app ? "app" : "browser window") + ", then switch Wi-Fi on again.</li></ol><p><b>Even better for the most precious keys:</b> download the offline reader below and open your vault with it from a USB stick. It is one small page that is not allowed to connect to anything, and it works on a computer that never goes online." + (X.app ? "" : " A private window without browser extensions is also a good idea: an extension can read every page you open.") + "</p><div class=\"kv-row\">" + btn("reader", "⬇ Download the offline reader", "tu-btn--primary") + "</div>", act: function (a) { if (a === "reader") readerHtml(null).then(function (h) { return download(S.utf8(h), "MES Keys offline reader.html"); }).catch(oops); } });
	}

	/* ---------- backups ---------- */
	function noteBackup(kind, ok) { v.index.backups.unshift({ t: Date.now(), k: kind, ok: !!ok }); v.index.backups = v.index.backups.slice(0, 40); return save(); }
	function vBackup(el) {
		var K = { usb: "USB stick / folder", paper: "Paper, locked", plain: "Paper, readable", file: "Saved file", check: "Checked a copy" };
		el.innerHTML = (nagDue() && nagOff() ? '<p class="kv-warnbox">' + nagText() + "</p>" : "") + '<p>Two copies in two different places are enough: for example a USB stick at home and paper somewhere else.</p><div class="kv-places">' +
			'<section class="kv-place"><h3>🔌 USB stick</h3><p>Puts the locked vault <b>and</b> the offline reader on it, reads both back and checks them.</p><div class="kv-row">' + btn("usb", window.showDirectoryPicker ? "Choose the USB stick" : "Save the backup files", "tu-btn--primary") + "</div></section>" +
			'<section class="kv-place"><h3>🖨️ Paper, locked</h3><p>QR codes that only open with a password. Good for keys and phrases; whole PDFs are too big. The finder of the paper can\'t read it.</p><div class="kv-row">' + btn("printlock", "Choose and print", "tu-btn--primary") + '</div></section><section class="kv-place"><h3>🖨️ Paper, readable</h3><p>The secrets as text and QR codes. Needs no password and no computer, so <b>whoever finds it has your keys</b>. For a safe or a bank box.</p><div class="kv-row">' + btn("printplain", "Choose and print") + "</div></section>" +
			'<section class="kv-place"><h3>✅ Check a backup</h3><p>Opens a copy, compares it with this vault and tells you if anything is missing or damaged.</p><div class="kv-row">' + btn("check", "Check a file") + btn("checkpaper", "Check paper") + "</div></section></div>" +
			'<h3>Done so far</h3>' + (v.index.backups.length ? '<ul class="kv-hist">' + v.index.backups.slice(0, 12).map(function (b) { return "<li>" + (b.ok ? "✅" : "⬜") + " <b>" + d8(b.t) + "</b> " + esc(K[b.k] || b.k) + (b.ok ? "" : " (not checked)") + "</li>"; }).join("") + "</ul>" : '<p class="kv-mut">No backup yet.</p>') + '<div class="kv-row">' + btn("remind", "📅 Remind me every year (calendar file)") + "</div>";
	}
	function usb() {
		var f = D.file, name = "My keys " + iso() + ".meskeys", html = "Open my keys " + iso() + ".html", txt = "This folder holds a locked MES Keys vault.\r\n\r\n1. \"" + name + "\" is the vault. It opens at https://mes.fm/keys or with the MES Keys apps.\r\n2. \"" + html + "\" is the same vault with an offline reader. Double-click it: it opens in a browser, without internet.\r\n\r\nBoth need the vault's password" + (S.keyFiles(f).length ? " and its key file, which is on another stick" : "") + ". That is not here on purpose.\r\n";
		if (!window.showDirectoryPicker) return readerHtml(f).then(function (h) { return download(S.utf8(S.stringify(f)), name).then(function () { return new Promise(function (r) { setTimeout(r, 600); }); }).then(function () { return download(S.utf8(h), html); }); }).then(function () { return noteBackup("file", false); }).then(function () { win({ title: "Two files were saved", html: "<ol class=\"kv-ol\"><li>Find <b>" + esc(name) + "</b> and <b>" + esc(html) + "</b> (usually in Downloads).</li><li>Copy both to the USB stick.</li><li>Then press Check a file and choose the copy <b>on the stick</b>.</li></ol><div class=\"kv-row kv-end\">" + btn("check", "Check a file", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } }); }).catch(oops);
		quiet(); var b; window.showDirectoryPicker({ mode: "readwrite", id: "mes-keys-usb" }).then(function (d) {
			b = busy("Copying and checking"); function put(n, t) { b.say("Writing " + n + "…"); return d.getFileHandle(n, { create: true }).then(function (h) { return h.createWritable().then(function (w) { return w.write(t).then(function () { return w.close(); }); }).then(function () { return h.getFile(); }); }).then(bytesOf); }
			return readerHtml(f).then(function (h) { return put(name, S.stringify(f)).then(function (x) { b.say("Reading it back…"); return S.parse(x); }).then(function (g) { if (g.sum !== f.sum) throw new Error("The copy is not the same as the vault. Try another stick."); return put(html, h); }).then(function (x) { return S.parse(x); }).then(function (g) { if (g.sum !== f.sum) throw new Error("The reader copy is damaged. Try another stick."); return put("Read me.txt", txt); }); }).then(function () { b.end(); return noteBackup("usb", true); }).then(function () { win({ title: "✅ Copied and checked", html: "<p>Three files are in <b>" + esc(d.name) + "</b>. They were read back and are the same as your vault.</p><ul class=\"kv-ul\"><li>Eject the stick properly before you pull it out.</li><li>Keep it away from the paper with the password" + (S.keyFiles(f).length ? " <b>and from the key file</b>. The key file was not copied to this stick, on purpose" : "") + ".</li><li>Later changes in the vault are not on the stick: copy again after important changes.</li></ul>" }); });
		}).catch(function (e) { if (b) b.end(); oops(e); });
	}
	function chooser(title, intro, extra, yes, fn, o) {
		o = o || {}; var its = v.index.items.filter(o.only || function () { return true; }).sort(function (a, b) { return a.title.localeCompare(b.title); });
		if (!its.length) return toast(o.only ? "There are no items in this folder." : "The vault is empty.", true);
		win({ title: title, wide: true, html: "<form>" + intro + (its.length >= 10 ? '<input type="search" class="tu-input kv-pq" placeholder="Search" aria-label="Search the items" autocomplete="off" spellcheck="false">' : "") + '<div class="kv-row"><button type="button" class="kv-link" data-a="all">All</button><button type="button" class="kv-link" data-a="none">None</button></div><div class="kv-pick">' + its.map(function (i) { var no = o.no && o.no(i); return '<label class="kv-ck' + (no ? " is-no" : "") + '"><input type="checkbox" value="' + i.id + '"' + (no ? " disabled" : o.on ? (o.on(i) ? " checked" : "") : o.off ? "" : ui.sel ? (ui.sel === i.id ? " checked" : "") : i.data ? "" : " checked") + "> " + (KINDS[i.kind] || KINDS.note)[0] + " " + esc(i.title) + " <small>" + (no ? esc(no) : o.say ? esc(o.say(i)) : i.data ? kb(i.size) : "") + "</small></label>"; }).join("") + "</div>" + extra + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + yes + "</button></div></form>",
			ready: function (w) { var q = w.find(".kv-pq"); if (q) { q.addEventListener("input", function () { var t = q.value.trim().toLowerCase().split(/\s+/); [].forEach.call(w.el.querySelectorAll(".kv-pick label"), function (l) { var h = l.textContent.toLowerCase(); l.hidden = !t.every(function (x) { return h.indexOf(x) >= 0; }); }); }); q.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); }); } if (o.ready) o.ready(w); },
			act: function (a, b, w) { var c = [].slice.call(w.el.querySelectorAll(".kv-pick input:not(:disabled)")); if (a === "all" || a === "none") return c.forEach(function (x) { if (!x.closest("label").hidden) x.checked = a === "all"; }); if (a !== "ok") return o.act && o.act(a, b, w); var ids = c.filter(function (x) { return x.checked; }).map(function (x) { return x.value; }), er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"); er.textContent = ""; if (!ids.length) { er.textContent = "Tick at least one item."; return; } go.disabled = true; Promise.resolve().then(function () { return fn(ids, w); }).then(function (x) { if (x === false) go.disabled = false; }, function (e) { go.disabled = false; if (e.code !== "cancel") er.textContent = e.message; }); } });
	}
	function sheet(html) { stopPrint(); var p = document.createElement("div"); p.id = "kv-print"; p.innerHTML = html; document.body.appendChild(p); document.documentElement.classList.add("kv-printing"); return p; }
	function stopPrint() { var p = $("kv-print"); if (p) p.remove(); document.documentElement.classList.remove("kv-printing"); }
	function print(html) { leaveFull(); var p = sheet(html); quiet(600000); if (X.print) return Promise.resolve(X.print(p.innerHTML)).then(stopPrint, function (e) { stopPrint(); throw e; }); return new Promise(function (res) { var end = function () { window.removeEventListener("afterprint", end); setTimeout(function () { stopPrint(); res(); }, 300); }; window.addEventListener("afterprint", end); setTimeout(function () { window.print(); }, 60); }); }
	function codeGrid(cs, id) { return '<div class="p-grid">' + cs.map(function (c, n) { return '<figure><div>' + I.qrSvg(c) + "</div><figcaption>" + (n + 1) + " of " + cs.length + (id ? " · " + id : "") + "</figcaption></figure>"; }).join("") + "</div>"; }
	var MAXC = 48;
	function printLocked() {
		chooser("Print a locked copy", "<p>The ticked items become QR codes that only open with a password. Files need many codes: more than " + MAXC + " codes are not printed.</p>", '<div class="kv-f"><b>Password for this paper</b><p class="kv-hint">Type one of this vault\'s passwords, or a new strong one. Write it down somewhere else, never on the same sheet.</p>' + newPass("kv-pp1", "Password for the paper") + "</div>" + (kfHave(D.file) ? '<label class="kv-ck"><input type="checkbox" id="kv-pk" checked> The paper needs the key file too</label><p class="kv-hint">Without the tick the password alone opens the paper. That helps if the key file is ever lost, and it helps a thief who knows the password.</p>' : ""), "Print", function (ids, w) {
			var p = $("kv-pp1").value, own = false, kf = $("kv-pk") && $("kv-pk").checked ? kfHave(D.file) : null; return S.check(D.file, p, KFS).then(function () { own = true; }, function () { takePass("kv-pp1"); return okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); }); }).then(function () { return I.qrLib(); }).then(function () { return S.extract(v, ids, p, { kf: kf }); }).then(function (n) { return S.toCodes(n.file); }).then(function (cs) {
				if (cs.length > MAXC) throw new Error("That would be " + cs.length + " codes. Untick the big files; put those on a USB stick instead."); var id = S.readCode(cs[0]).set;
				return print('<h1>MES Keys: locked paper backup</h1><p>Printed ' + d8(Date.now()) + " · " + many(ids.length, "item") + " · " + many(cs.length, "code") + " · sheet " + id + "</p><p><b>To open it:</b> go to <b>mes.fm/keys</b> (or the MES Keys app, or the offline reader), press <b>Scan a paper backup</b> and hold all the codes in front of the camera, in any order. Then " + (kf ? "choose the key file and " : "") + "type the password. The codes are useless without " + (kf ? "both: keep them in other places, not with" : "the password: keep it in another place, not on") + " this sheet.</p>" + codeGrid(cs, id)).then(function () { w.close(true); return noteBackup("paper", false); }).then(function () { printed(); });
			});
		});
	}
	function printed() { win({ title: "Now check the paper", html: "<p>Printers smear and cut things off. Scan the sheet once with the camera (or take photos of it): the vault tells you whether every code can be read.</p><p>If you saved it as a PDF instead of printing, remember that this file is another copy.</p><div class=\"kv-row kv-end\">" + btn("x", "Later") + btn("checkpaper", "Check paper", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } }); }
	function printPlain(ids, w) {
		var h = ""; return I.qrLib().then(function () { return ids.reduce(function (p, id) { return p.then(function () { var i = S.find(v, id); return (i.own ? (ui.open && ui.open.id === id ? ui.open : askPass("\"" + i.title + "\" has its own password", "", function (q) { return S.getItem(v, id, q); }).then(function (r) { if (!r) throw S.fail("cancel", ""); return r[1]; })) : S.getItem(v, id)); }).then(function (x) {
			var i = S.find(v, id), t = x.head.secret || (x.data.length ? I.asText(x.data) : ""); if (!t) { h += "<section><h2>" + esc(i.title) + "</h2><p>(A file: it can't be printed as text. Open it and print it from its own program, or put it on a USB stick.)</p></section>"; return; }
			var phrase = i.kind === "phrase", qr = new Blob([t]).size <= 700 ? Promise.resolve([t]) : S.textCodes(t); return qr.then(function (cs) { h += "<section><h2>" + esc(i.title) + "</h2><p>" + esc([i.folder, x.head.user && "User name: " + x.head.user, x.head.url].filter(Boolean).join(" · ")) + "</p>" + (phrase ? "<ol>" + t.trim().split(/\s+/).map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ol>" : '<pre class="' + (t.length > 300 ? "p-long" : "") + '">' + (t.length > 130 || /\s/.test(t) ? esc(t) : t.replace(/.{1,4}/g, function (q) { return "<span>" + esc(q) + "</span>"; })) + "</pre>") + (cs.length > MAXC ? "" : codeGrid(cs)) + (x.head.about && x.head.about.pub && x.head.about.of === G.id(t) ? "<p>" + (i.kind === "ssh" ? "" : "Public key: " + esc(x.head.about.pub)) + (x.head.about.fp ? "Fingerprint: " + esc(x.head.about.fp) : "") + "</p>" : "") + (i.era === "old" ? "<p><b>Old key, replaced.</b></p>" : "") + (x.head.notes ? "<p>" + esc(x.head.notes) + "</p>" : "") + "</section>"; });
		}); }, Promise.resolve()); }).then(function () { return print('<h1>Keys: keep this paper locked away</h1><p>Printed ' + d8(Date.now()) + ' from MES Keys. <b>Not encrypted: whoever has this paper has these keys.</b> The gaps in the text only make it easier to read, the keys have no spaces. Each QR code holds the text above it; with several codes, scan them at mes.fm/keys.</p>' + h); }).then(function () { if (w) w.close(true); return demo ? null : noteBackup("plain", false); });
	}
	function plainWarn(fn) { ask("Print readable keys?", "<p><b>Whoever sees, finds or photographs this paper has your keys.</b></p><ul class=\"kv-ul\"><li>Use your own printer, with a cable if you can. Shared and office printers can keep a copy.</li><li>Don't choose \"Save as PDF\": that makes an unprotected file.</li><li>Don't take a photo of the sheet.</li><li>Keep it in a safe, a bank box, or another place only you can get to.</li></ul>", "I understand, go on", true).then(function (y) { if (y) fn(); }); }
	function compare(f, how) {
		return askPass("Password of this copy", "<p>The file is whole. Now its password, to look inside. This also shows that you still know it.</p>", function (p) { return S.open(f, p, KFS); }, "Check", f).then(function (r) {
			if (!r) return; var o = r[1], bad = [], n = 0; return o.index.items.reduce(function (p, i) { return p.then(function () { return S.getItem(o, i.id); }).then(function () { n++; }, function (e) { if (e.code === "itempass") n++; else bad.push(i.title); }); }, Promise.resolve()).then(function () {
				var same = f.id === D.file.id, miss = same ? v.index.items.filter(function (i) { var x = S.find(o, i.id); return !x || x.edited < i.edited; }) : []; var ok = !bad.length && !o.warnings.length;
				return (ok && same && !demo ? noteBackup("check", true) : Promise.resolve()).then(function () { win({ title: ok ? "✅ This copy is good" : "⚠️ This copy has a problem", html: "<p>" + many(n, "item") + " can be opened. Saved " + d8(o.index.saved) + ".</p>" + (bad.length ? "<p><b>Damaged:</b> " + esc(bad.join(", ")) + "</p>" : "") + (!same ? "<p>It is not a copy of the open vault but another one.</p>" : miss.length ? "<p><b>Newer or missing here:</b> " + esc(miss.map(function (i) { return i.title; }).slice(0, 12).join(", ")) + (miss.length > 12 ? " and more" : "") + ". " + (how === "paper" ? "That is fine if you only printed some items." : "Make a new backup.") + "</p>" : "<p>It has everything that is in your vault now.</p>") }); });
			});
		}).catch(oops);
	}
	function checkFile() { pickFiles(phone ? "" : ".meskeys,.html", false).then(function (f) { if (!f.length) return; return bytesOf(f[0]).then(S.parse).then(function (x) { return compare(x); }); }).catch(function (e) { toast(e.message, true); }); }
	function checkPaper() { var keep = joinVault; joinVault = function (f) { joinVault = keep; return compare(f, "paper"); }; paper = null; paperWin(); var w = stack[stack.length - 1], c = w.close; w.close = function (x) { setTimeout(function () { joinVault = keep; }, 4000); c(x); }; }
	function remind() { var d = new Date(Date.now() + 365 * 864e5), z = function (x) { return iso(x).replace(/-/g, ""); }; download(S.utf8("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//mes.fm//MES Keys//EN\r\nBEGIN:VEVENT\r\nUID:" + S.newId() + "@mes.fm\r\nDTSTAMP:" + z() + "T000000Z\r\nDTSTART;VALUE=DATE:" + z(d) + "\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:Check the backup (USB stick and paper)\r\nDESCRIPTION:mes.fm/keys > Backups > Check a backup\r\nTRANSP:TRANSPARENT\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Check the backup\r\nTRIGGER:PT9H\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"), "check-backup.ics"); toast("Open the file to add the reminder to your calendar."); }

	/* ---------- passwords ---------- */
	function vPass(el) {
		el.innerHTML = "<p>Each of these opens the whole vault. Give another person their own one, or keep a second one for emergencies.</p><ul class=\"kv-locks\">" + v.index.locks.map(function (l) { return "<li><span>" + (l.kind === "device" ? "📱" : "🔑") + " <b>" + esc(l.label) + "</b><small>" + (l.kind === "device" ? "Face ID or fingerprint, " : "") + (S.lockFile(D.file, l.id) ? "password <b>and</b> key file, " : "") + "added " + d8(l.made) + (l.id === v.lock ? " · used now" : "") + "</small></span>" + (S.lockFile(D.file, l.id) ? btn("kfoff", "Without key file", "", ' data-id="' + l.id + '"') : "") + btn("rmlock", "Remove", "tu-btn--ghost kv-red", ' data-id="' + l.id + '"') + "</li>"; }).join("") + "</ul>" + kfAlone() + '<div class="kv-row">' + btn("addlock", "➕ Add a password", "tu-btn--primary") + btn("chlock", "Change a password") + (KF_ON && v.index.locks.some(function (l) { return l.kind !== "device" && !S.lockFile(D.file, l.id); }) ? btn("kfon", "📎 Also ask for a key file") : "") + (X.bio ? btn("bioadd", "📱 Unlock with " + esc(X.bio.name || "Face ID / fingerprint")) : "") + "</div>" + (X.app && !X.bio ? '<p class="kv-hint">📱 To open the vault with a fingerprint or face, set one up in the settings of this device first, then start the app again.</p>' : "") +
			"<details class=\"kv-more\"><summary>Somebody knows a password they should not</summary><p>Removing a password locks this vault for it. But an <b>older copy</b> of the file (on a stick, in a cloud) still opens with the old password, and whoever opened it could have kept its inner key. So: </p><ol class=\"kv-ol\"><li>Start with a new inner key (button below). Every item is locked again, and only the password you type then is left.</li><li>Delete old copies and make new backups.</li><li>If they may have seen the keys themselves, change those keys: no vault can undo that.</li></ol><div class=\"kv-row\">" + btn("rekey", "Lock everything again with a new inner key") + "</div></details>";
	}
	/* once one password needs the key file: what still opens the vault without it */
	function kfAlone() {
		if (!S.keyFiles(D.file).length) return ""; var a = v.index.locks.filter(function (l) { return !S.lockFile(D.file, l.id); }); if (!a.length) return "";
		return '<div class="kv-warnbox"><b>' + a.map(function (l) { return esc(l.label); }).join(", ") + "</b> still open" + (a.length === 1 ? "s" : "") + " this vault <b>without</b> the key file. That can be on purpose, as an emergency way in. If not, remove it" + (KF_ON && a.some(function (l) { return l.kind !== "device"; }) ? " or ask for the key file there too" : "") + ".</div>";
	}
	/* another inner key: the new session takes the place of the open one */
	function swapped(n) {
		v = n; D.seen = D.file.sum; D.file = v.file; D.at = Date.now(); D.cloudSum = ""; return (D.here ? tx("readwrite", function (s) { return s.put(record()); }).then(function () { D.seen = D.file.sum; }) : Promise.resolve()).then(function () { if (cloud && D.__mcl) cloud.changed(D); });
	}
	/* the password p now needs the key file kf; the only password of the vault: a new inner key too, so that older copies are no way in */
	function kfTurn(p, kf) {
		return S.check(D.file, p, KFS).then(function (old) {
			if (S.lockFile(D.file, old)) throw new Error("This password asks for the key file already."); var l = v.index.locks.filter(function (x) { return x.id === old; })[0];
			return S.addLock(v, p, p, (l && l.label) || "Password", { kf: kf, kfs: KFS }).then(function (id) { S.removeLock(v, old); if (v.lock === old) v.lock = id; kfAdd(kf); });
		}).then(function () { if (v.index.locks.length > 1) return save().then(function () { return false; }); return S.rekey(v, p, KFS).then(swapped).then(function () { draw(); return true; }); });
	}
	function kfDone(all) {
		win({ title: "✅ The key file is turned on", html: '<ul class="kv-ul"><li><b>To open the vault:</b> choose the key file, then type the password. It asks every time after locking.</li><li><b>Take the stick out</b> when the vault is open, and never keep the key file next to the vault: not in the same folder, not in the same cloud.</li><li><b>Older copies</b> of the vault (USB, paper, cloud) still open with the password alone. Make new backups now, then delete the old ones.</li></ul>' + kfAlone() + (all ? "" : "<p>Whoever has an older copy <b>and</b> the password could also get into the new vault. To close that way too, lock everything again with a new inner key. Only one password is left then; add the others again.</p>") + '<div class="kv-row kv-end">' + (all ? "" : btn("rekey", "New inner key")) + btn("backup", "Make a new backup", "tu-btn--primary") + "</div>", act: function (a, b, w) { w.close(); act(a); } });
	}
	function kfOn() {
		if (demo) return toast("This is only a pretend vault.");
		var intro = "<p>To open the vault you then need two things: your password <b>and</b> a small file that you keep on a USB stick. Somebody who finds out the password still can't get in.</p>";
		if (S.keyFiles(D.file).length) return askPass("Also ask for the key file", "<p>Type the password that should need the vault's key file from now on.</p>", function (p) { var k = kfHave(D.file); if (!k) throw new Error("Choose the key file first."); return kfTurn(p, k); }, "Turn it on", D.file).then(function (r) { if (r) kfDone(r[1]); }).catch(oops);
		var kf = S.newKeyFile(), name = "MES key file " + kf.id.slice(0, 4) + ".keyfile", saved = [null, null], ok = [false, false], fs = window.showSaveFilePicker && !X.noFs;
		function row(n) {
			return "<section class=\"kv-place kv-copy\"><h3>" + (n ? "2️⃣ The second copy" : "1️⃣ The copy you will use") + "</h3><p>" + (n ? "For the day the first one is lost: another stick, kept in another place." : "On a USB stick" + (X.noFs ? " or somewhere else you can choose files from." : ".")) + '</p><div class="kv-row">' + (ok[n] ? '<span class="kv-chip is-ok">✓ Saved and checked</span>' : btn("save" + n, saved[n] ? "⬇ Save it again" : "⬇ Save it", saved[n] ? "" : "tu-btn--primary") + (fs || !saved[n] ? "" : btn("show" + n, "Check it", "tu-btn--primary"))) + "</div>" + (!fs && saved[n] && !ok[n] ? '<p class="kv-hint">Put it where it should stay, then press Check it and choose it <b>there</b>' + (n ? ", not the first copy" : "") + ".</p>" : "") + "</section>";
		}
		function same(b) { var k = S.readKeyFile(b); if (!k || k.id !== kf.id) throw new Error("That is not the key file you just saved. Choose \"" + name + "\"."); }
		win({ title: "Also ask for a key file", sticky: true, wide: true, html: "<form>" + intro + '<div class="kv-warnbox"><b>If every copy of the file is lost, this way in is gone for good.</b> Nobody can make the file again. That is why you save it twice now, in two different places.</div><p class="kv-hint">All your devices need MES Keys 1.1 or newer to open the vault afterwards.</p><div class="kv-places" id="kv-kc">' + row(0) + row(1) + "</div>" + pwField("kv-kp", "The password that should need the file") + '<p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Turn it on</button></div></form>',
			act: function (a, b, w) {
				var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), m = /^(save|show)([01])$/.exec(a), n = m && +m[2], done = function () { w.find("#kv-kc").innerHTML = row(0) + row(1); quiet(600000); }, bad = function (e) { quiet(600000); if (e.code !== "cancel" && e.name !== "AbortError") er.textContent = e.message; }; er.textContent = ""; quiet(600000);
				if (m && m[1] === "save") {
					var bytes = S.utf8(S.keyFileText(kf)); if (!fs) return Promise.resolve(download(bytes, name)).then(function () { saved[n] = true; done(); }).catch(bad);
					return window.showSaveFilePicker({ suggestedName: name, id: "mes-keys-kf" + n }).then(function (h) {
						return (saved[1 - n] ? h.isSameEntry(saved[1 - n]) : Promise.resolve(false)).then(function (y) { if (y) throw new Error("That is the same place as the other copy. Choose another stick or folder."); return h.createWritable(); }).then(function (o) { return o.write(bytes).then(function () { return o.close(); }); }).then(function () { return h.getFile(); }).then(bytesOf).then(function (x) { same(x); saved[n] = h; ok[n] = true; done(); });
					}).catch(bad);
				}
				if (m) return pickFiles("", false).then(function (f) { if (f.length) return bytesOf(f[0]).then(function (x) { same(x); ok[n] = true; done(); }); }).catch(bad);
				if (a !== "ok") return; var p = $("kv-kp").value; if (!ok[0] || !ok[1]) { er.textContent = "First save both copies" + (fs ? "." : " and check them."); return; } if (!p) { er.textContent = "Type the password."; return; }
				go.disabled = true; go.textContent = "Locking…"; setTimeout(function () { kfTurn(p, kf).then(function (all) { w.close(true); quiet(1); kfDone(all); }, function (e) { go.disabled = false; go.textContent = "Turn it on"; er.textContent = e.message; }); }, 30);
			} });
	}
	function kfOff(id) {
		var l = v.index.locks.filter(function (x) { return x.id === id; })[0];
		return askPass("Open without the key file?", "<p>\"" + esc(l.label) + "\" then opens the vault by itself again, without the file.</p>", function (p) {
			return S.check(D.file, p, KFS).then(function (lid) { if (lid !== id) throw new Error("That is another password of this vault."); return S.addLock(v, p, p, l.label, { kfs: KFS }); }).then(function (n) { S.removeLock(v, id); if (v.lock === id) v.lock = n; return save("The password alone opens it again."); });
		}, "Without key file", D.file).catch(oops);
	}
	function lockWin(change) {
		var ls = v.index.locks.filter(function (l) { return l.kind !== "device"; }), hasKf = S.keyFiles(D.file).length;
		win({ title: change ? "Change a password" : "Add a password", sticky: true, html: "<form>" + (change ? '<div class="kv-f"><label for="kv-wl">Which one</label><select class="tu-select" id="kv-wl">' + ls.map(function (l) { return '<option value="' + l.id + '"' + (l.id === v.lock ? " selected" : "") + ">" + esc(l.label) + "</option>"; }).join("") + "</select></div>" : '<div class="kv-f"><label for="kv-ll">Whose or what for</label><input class="tu-input" id="kv-ll" maxlength="60" autocomplete="off" placeholder="for example: Emergency, in the safe"></div>') + kfField(D.file) + pwField("kv-cur", "A password that works now") + newPass("kv-np", "New password") + (hasKf && !change ? '<label class="kv-ck"><input type="checkbox" id="kv-nk" checked> This password needs the key file too</label>' : "") + '<label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote the new password on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">' + (change ? "Change it" : "Add it") + "</button></div></form>",
			act: function (a, b, w) {
				if (a !== "ok") return; var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), p; er.textContent = ""; try { p = takePass("kv-np"); if (!$("kv-wr").checked) throw new Error("Write it down first, then tick the box. Nobody can reset it for you."); } catch (e) { er.textContent = e.message; return; }
				var old = change && $("kv-wl").value, lab = change ? ls.filter(function (l) { return l.id === old; })[0].label : $("kv-ll").value.trim() || "Password " + (ls.length + 1), want = change ? S.lockFile(D.file, old) : hasKf && $("kv-nk").checked, kf = want ? KFS.filter(function (k) { return want === true || k.id === want; })[0] : null; if (want && !kf) { er.textContent = "Choose the key file first."; return; } go.disabled = true;
				okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); return S.addLock(v, $("kv-cur").value, p, lab, { kfs: KFS, kf: kf }); }).then(function (id) { if (old) { S.removeLock(v, old); if (v.lock === old) v.lock = id; } w.close(true); return save(change ? "Password changed. Older copies of the vault still open with the old one." : "Password added."); }).catch(function (e) { go.disabled = false; er.textContent = e.code === "wrong" ? "The password that works now is not right." : e.message; });
			} });
	}
	function ownPass() {
		var i = S.find(v, ui.sel), o = ui.open; if (!o) return;
		win({ title: i.own ? "The item's own password" : "Give it its own password", sticky: true, html: "<form><p>" + (i.own ? "Set a new one, or remove it." : "The item then needs this second password, even when the vault is open. Its name stays visible in the list.") + "</p>" + newPass("kv-ip", "Password for this item") + '<label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote it on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end">' + (i.own ? btn("rm", "Remove the item password") : "") + '<button class="tu-btn tu-btn--primary">Set it</button></div></form>',
			act: function (a, b, w) { var p = "", er = w.find(".kv-err"); if (a === "ok") { try { p = takePass("kv-ip"); if (!$("kv-wr").checked) throw new Error("Write it down first, then tick the box."); } catch (e) { er.textContent = e.message; return; } } else if (a !== "rm") return; (p ? okWeak(p) : Promise.resolve(true)).then(function (y) { if (!y) return; return S.putItem(v, { id: i.id }, o.head, o.data, p).then(function () { w.close(true); dropOpen(); ui.sel = p ? "" : i.id; return save(p ? "The item is locked with its own password." : "The item password is removed."); }); }).catch(oops); } });
	}

	/* ---------- settings ---------- */
	function vSet(el) {
		var opt = function (id, cur, a) { return '<select class="tu-select" id="' + id + '">' + a.map(function (x) { return '<option value="' + x[0] + '"' + (String(cur) === String(x[0]) ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>"; };
		el.innerHTML = '<div class="kv-set"><div class="kv-f"><label for="kv-vn">Name of the vault</label><input class="tu-input" id="kv-vn" maxlength="60" autocomplete="off" value="' + esc(v.index.name) + '"></div><div class="kv-f"><label for="kv-id">Lock by itself after</label>' + opt("kv-id", prefs.idle, TIMES) + '</div><div class="kv-f"><label for="kv-cl">Clear copied secrets from the clipboard after</label>' + opt("kv-cl", prefs.clip, [[15, "15 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [0, "Never"]]) + '</div><label class="kv-ck"><input type="checkbox" id="kv-hi"' + (prefs.hide ? " checked" : "") + "> Lock when I leave the page for more than 20 seconds (another tab, another app)</label>" +
			'<p class="kv-hint">Some clipboard programs keep a history (Windows + V, or Paste on a new Mac or iPhone). Turn that off, or clear it, if you copy secrets.</p></div><h3>About this vault</h3><p class="kv-mut">Format ' + D.file.v + ' · AES-256-GCM · Argon2id (64 MB, 3 rounds) · saved ' + many(D.file.rev, "time") + " · made " + d8(v.index.made) + " · " + kb(S.stringify(D.file).length) + '. No outside security company has checked MES Keys. <a href="/privacy-policy#keys">Privacy</a></p><div class="kv-row">' + btn("wipe", "🗑 Delete the vault from this " + (X.noFs ? "phone" : "browser"), "tu-btn--ghost kv-red") + "</div>";
	}
	A.addEventListener("change", function (e) { var t = e.target, i = t.id; if (i === "kv-id") prefs.idle = +t.value; else if (i === "kv-cl") prefs.clip = +t.value; else if (i === "kv-hi") prefs.hide = t.checked; else if (i === "kv-vn" && v) { v.index.name = t.value.trim() || "My vault"; return save("Renamed.").catch(oops); } else return; savePrefs(); toast("Kept."); if (v) drawOpen(); });
	A.addEventListener("input", function (e) { if (e.target.id === "kv-q") { ui.q = e.target.value; drawList(); } });

	/* the clock next to "Lock now" */
	function timeWin() {
		win({ title: "Lock by itself after", html: '<p>The clock starts again whenever you do something here.</p><div class="kv-times" role="group" aria-label="Lock by itself after">' + TIMES.map(function (t) { return '<button type="button" class="tu-btn ' + (t[0] === prefs.idle ? "tu-btn--primary" : "tu-btn--ghost") + '" data-a="t" data-n="' + t[0] + '" aria-pressed="' + (t[0] === prefs.idle) + '">' + t[1] + "</button>"; }).join("") + '</div><label class="kv-ck"><input type="checkbox" id="kv-h2"' + (prefs.hide ? " checked" : "") + "> Lock when I leave the page for more than 20 seconds (another tab, another app)</label>" +
			'<p class="kv-hint">While you are adding something, the vault stays open for at least 15 minutes, also when you go to another window for it. That does not count if you choose less than 5 minutes.</p>',
			ready: function (w) { w.find("#kv-h2").addEventListener("change", function (e) { prefs.hide = e.target.checked; savePrefs(); toast("Kept."); }); },
			act: function (a, b, w) { if (a !== "t") return; prefs.idle = +b.getAttribute("data-n"); savePrefs(); w.close(true); if (v) drawOpen(); toast(prefs.idle ? "The vault locks after " + many(prefs.idle, "minute") + " without use." : "The vault no longer locks by itself. Press Lock now when you are done."); } });
	}

	/* ---------- a new vault ---------- */
	function create() {
		win({ title: "Make a new vault", sticky: true, html: '<form><div class="kv-f"><label for="kv-nn">Name</label><input class="tu-input" id="kv-nn" maxlength="60" autocomplete="off" value="My keys"></div>' + newPass("kv-n1", "Password for the vault") + '<div class="kv-warnbox"><b>Nobody can reset this password.</b> Not mes.fm, not the app, nobody. If it is lost, everything in the vault is lost. Write it on paper and keep the paper somewhere safe.</div><label class="kv-ck"><input type="checkbox" id="kv-wr"> I wrote the password on paper</label><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button type="button" class="tu-btn tu-btn--ghost" data-a="x">Cancel</button><button class="tu-btn tu-btn--primary">Make the vault</button></div></form>',
			act: function (a, b, w) {
				if (a !== "ok") return; var er = w.find(".kv-err"), go = w.find(".kv-end .tu-btn--primary"), p, n = $("kv-nn").value.trim() || "My keys"; er.textContent = ""; try { p = takePass("kv-n1"); if (!$("kv-wr").checked) throw new Error("Write the password down first, then tick the box."); } catch (e) { er.textContent = e.message; return; }
				go.disabled = true; okWeak(p).then(function (y) { if (!y) throw S.fail("cancel", ""); go.textContent = "Making it…"; return S.create(p, { name: n }); }).then(function (s) {
					w.close(true); demo = false; D = { file: s.file, name: S.safeName(n) + ".meskeys", at: Date.now(), here: true }; prefs.last = s.file.id; savePrefs(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (y) { if (D) D.persist = y; }).catch(function () { }); return keepHere().then(function () { opened(s); toast("Your vault is ready. Put something in."); }, function (e) { D.here = false; D.loose = true; opened(s); toast("This browser can't store it (a private window?). Save a copy as a file before you leave.", true); });
				}).catch(function (e) { go.disabled = false; go.textContent = "Make the vault"; if (e.code !== "cancel") er.textContent = e.message; });
			} });
	}
	function lookAround() {
		var b = busy("Making a pretend vault"); S.create("pretend", { name: "Pretend vault" }).then(function (s) {
			var put = [["Witness owner key", "key", "Pixagram server", ["pretend"], { secret: "5J_THIS_IS_NOT_A_REAL_KEY_xxxxxxxxxxxxxxxxxxxxxxxxx", notes: "Made up. Only for looking around." }], ["Recovery phrase", "phrase", "Wallets", ["pretend"], { secret: "legal winner thank year wave sausage worth useful legal winner thank yellow", notes: "The public test phrase of the BIP39 standard." }], ["Server SSH key", "ssh", "Pixagram server", ["pretend"], { secret: "-----BEGIN OPENSSH PRIVATE KEY-----\nbWFkZSB1cCwgbm90IGEgcmVhbCBrZXk=\n-----END OPENSSH PRIVATE KEY-----\n" }], ["Wifi at home", "password", "", [], { secret: "lamp-otter-violin-42", user: "HomeNet" }], ["Where the paper copy is", "note", "", [], { secret: "In the blue folder, second drawer." }]];
			return put.reduce(function (p, x) { return p.then(function () { return S.putItem(s, { title: x[0], kind: x[1], folder: x[2], tags: x[3] }, x[4], null, ""); }); }, Promise.resolve()).then(function () { return S.commit(s); }).then(function () { b.end(); demo = true; D = { file: s.file, name: "", at: Date.now() }; opened(s); });
		}).catch(function (e) { b.end(); oops(e); });
	}

	/* ---------- Hive ---------- */
	function hiveLibs() { return I.load("/main_js/hive.js", function () { return !!window.MESHive; }).then(function () { return I.load("/main_js/hive-store.js?v=5", function () { return !!window.MESHiveStore; }); }); }
	function hiveUser() { return hiveLibs().then(function () { var u = window.MESHive.user(); if (u) return u.name; return new Promise(function (res, rej) { win({ title: "Log in with Hive", html: '<form><p>Hive Keychain asks you to confirm. Your Hive keys stay in Keychain.</p><div class="kv-f"><label for="kv-hu">Hive account name</label><input class="tu-input" id="kv-hu" autocomplete="off" autocapitalize="off" spellcheck="false"></div><p class="kv-err" role="alert"></p><div class="kv-row kv-end"><button class="tu-btn tu-btn--primary">Log in</button></div></form>', act: function (a, b, w) { if (a !== "ok") return; var n = w.find("#kv-hu").value.trim().toLowerCase().replace(/^@/, ""); if (!n) return; leaveFull(); quiet(); window.MESHive.login(n).then(function () { res(window.MESHive.user().name); w.close(true); }, function (e) { w.find(".kv-err").textContent = e.message; }); }, close: function (x) { if (!x) rej(S.fail("cancel", "")); } }); }); }); }
	function hiveSave() {
		chooser("Save chosen items on Hive", '<div class="kv-warnbox"><b>Read this first.</b> A copy on Hive is public and permanent. It is locked, but anyone can download it today and keep trying passwords for the rest of time. You can never delete it. Private keys, owner keys, recovery phrases and SSH keys can\'t be chosen: keep those on USB and paper.</div>', newPass("kv-hp", "Password for this copy (only a very strong one is accepted)") + '<label class="kv-ck"><input type="checkbox" id="kv-hk"> I understand that this copy is public and can never be deleted</label>', "Save on Hive", function (ids, w) {
			if (!$("kv-hk").checked) throw new Error("Tick the box if you want to go on."); var p = takePass("kv-hp"); if (strength(p).lvl < 5) throw new Error("For a public copy the password must be very strong. Press \"Make a passphrase for me\".");
			return S.extract(v, ids, p).then(function (n) { if (S.stringify(n.file).length > 100000) throw new Error("Too big for Hive (about 100 KB at most). Choose fewer items."); return hiveUser().then(function () { var b = busy("Saving on Hive"); quiet(600000); return window.MESHiveStore.save("keys", "vault", n.file, { encrypt: true, lock: "pass", pass: p, onProgress: function (t) { b.say(t); } }).then(function () { b.end(); w.close(true); toast("Saved on Hive, locked twice with that password."); }, function (e) { b.end(); throw e; }); }); });
		}, { off: true, no: function (i) { return S.tooPrecious(i) || i.kind === "key" ? "not on a public chain" : i.data && i.size > 60000 ? "too big" : ""; } });
	}
	function hiveGet() {
		hiveUser().then(function (n) { var b = busy("Looking on Hive"); return window.MESHiveStore.list(n, { app: "keys", name: "vault" }).then(function (r) { b.end(); return Array.isArray(r) ? r : r.saves || r.list || []; }, function (e) { b.end(); throw e; }); }).then(function (l) {
			l = l.filter(function (e) { return e.complete && !e.forgotten; }); if (!l.length) return toast("There is no MES Keys copy on this Hive account.");
			win({ title: "Copies on Hive", html: l.slice(0, 20).map(function (e, n) { return '<button type="button" class="kv-big" data-a="get" data-n="' + n + '"><b>⛓️ ' + esc(d8(Date.parse(e.time + (/Z$/.test(e.time) ? "" : "Z")))) + "</b><span>locked</span></button>"; }).join(""), act: function (a, b, w) { if (a !== "get") return; quiet(); window.MESHiveStore.load(l[b.getAttribute("data-n")]).then(function (x) { return S.parse(JSON.stringify(x)); }).then(function (f) { w.close(); return v ? joinVault(f) : adopt(f, "From Hive " + iso()); }).catch(oops); } });
		}).catch(oops);
	}

	/* ---------- what the buttons do ---------- */
	function act(a, b) {
		var i = ui.sel && v && S.find(v, ui.sel), o = ui.open;
		switch (a) {
			case "new": return create(); case "demo": return lookAround(); case "lock": return lock("Locked."); case "bio": return bioOpen();
			case "openfile": return pickFiles(phone ? "" : ".meskeys,.html", false).then(function (f) { if (f.length) return openFile(f[0]); }).catch(oops);
			case "rec": return getRec(b.getAttribute("data-id")).then(fromRec).then(draw).catch(oops);
			case "other": lock(null, true); D = null; prefs.last = ""; savePrefs(); return draw();
			case "forgot": return win({ title: "Forgot the password?", html: "<p>It can't be reset. That is what keeps others out too. What can still help:</p><ul class=\"kv-ul\"><li>Look for the paper on which you wrote it.</li><li>Check capital letters, the dashes between words and the keyboard language.</li><li>Another password of the same vault opens it too. Did you give one to somebody?</li><li>A readable paper print needs no password.</li><li>An older copy may still have an older password.</li>" + (D && S.keyFiles(D.file).length ? "<li><b>The key file is lost?</b> Its second copy does the same. A password that needs no key file, a paper print or an older copy of the vault can help too.</li>" : "") + "</ul>" });
			case "cloud": return openCloud(); case "paper": paper = null; return paperWin(); case "offline": return offlineWin();
			case "places": case "backup": ui.view = a; return draw();
			case "text": return editText(null, null); case "file": return pickFiles("", true).then(function (f) { if (f.length) intake(f); }); case "photo": return photoWin();
			case "fadd": return folderWin(""); case "fren": return folderWin(inF()); case "fdel": return folderDel(inF()); case "fmove": return moveWin(); case "locktime": return timeWin(); case "autosave": if (!cloud) return openCloud(); cloud.auto(true); if (!D.__mcl) return openCloud(); barNow(); return toast("Autosave is on.");
			case "back": return select(""); case "itemopen": return askPass("Open \"" + i.title + "\"", "<p>This item has its own password.</p>", function (p) { return S.getItem(v, i.id, p); }).then(function (r) { if (r && ui.sel === i.id) { dropOpen(); ui.open = { id: i.id, head: r[1].head, data: r[1].data, pass: r[0] }; drawItem(); } });
			case "show": case "preview": ui.shown = !ui.shown; return drawItem(); case "copy": return copy(o.head.secret.replace(/\n$/, ""));
			case "qr": return I.qrLib().then(function () { win({ title: i.title, html: "<p class=\"kv-hint\">Anyone who can see the screen can scan this.</p><div class=\"kv-qr\">" + I.qrSvg(o.head.secret.trim()) + "</div>" }); }).catch(oops);
			case "savefile": return ask("Save an unprotected copy?", "<p>The saved file is not encrypted. Delete it again when you are done, also from the recycle bin.</p>", "Save it").then(function (y) { if (y && ui.open === o) return download(o.data, S.safeName(o.head.fname)); }).catch(oops);
			case "find": return intake2(o); case "findout": return findOut(); case "era": return eraWin(i);
			case "star": i.star = !i.star; return save().catch(oops); case "edit": return editText(i, o); case "own": return ownPass(); case "print1": return plainWarn(function () { printPlain([i.id]).catch(oops); });
			case "del": return ask("Delete \"" + i.title + "\"?", "<p>It disappears from this vault for good. Older copies of the vault still have it.</p>", "Delete it", true).then(function (y) { if (!y || !v) return; S.removeItem(v, i.id); dropOpen(); ui.sel = ""; return save("Deleted."); }).catch(oops);
			case "usb": return usb(); case "printlock": return printLocked(); case "printplain": return plainWarn(function () { chooser("Print readable keys", "<p>Choose what to print.</p>", "", "Print", printPlain); }); case "check": return checkFile(); case "checkpaper": return checkPaper(); case "remind": return remind();
			case "savecopy": return download(S.utf8(S.stringify(D.file)), fileName()).then(function () { D.loose = false; return noteBackup("file", false); }).then(function () { toast("Saved: " + fileName()); }).catch(oops);
			case "here": if (demo) return toast("This is only a pretend vault."); if (!D.here) { D.here = true; D.seen = ""; return keepHere().then(function () { D.loose = false; draw(); }, oops); }
				return ask("Remove it from here?", "<p>The locked copy in this " + (X.noFs ? "app" : "browser") + " is deleted. " + (D.__mcl ? "The one in " + esc(D.__mcl.name) + " stays." : "<b>No other copy is linked.</b> Make sure you have a checked backup, or everything is lost.") + "</p>", "Remove it", true).then(function (y) { if (!y) return; return tx("readwrite", function (s) { return s.delete(D.file.id); }).then(function () { D.here = false; D.loose = !D.__mcl; prefs.last = ""; savePrefs(); draw(); }); }).catch(oops);
			case "closev": lock(null, true); D = null; prefs.last = ""; savePrefs(); return draw();
			case "wipe": if (demo) return toast("This is only a pretend vault."); return askPass("Delete the vault from here?", "<p>This deletes the copy in this " + (X.noFs ? "app" : "browser") + ". Copies on USB, on paper or in a cloud stay. <b>Without such a copy everything is gone.</b> Type the vault's password to go on.</p>", function (p) { return S.check(D.file, p, KFS); }, "Delete it", D.file).then(function (r) { if (!r) return; return tx("readwrite", function (s) { return s.delete(D.file.id); }).then(function () { if (X.bio) X.bio.remove(D.file.id); D.loose = false; lock(null, true); D = null; prefs.last = ""; savePrefs(); draw(); toast("Deleted from here."); }); }).catch(oops);
			case "addlock": return lockWin(false); case "chlock": return lockWin(true); case "rmlock": var id = b.getAttribute("data-id"), l = v.index.locks.filter(function (x) { return x.id === id; })[0]; return ask("Remove \"" + l.label + "\"?", "<p>It no longer opens this vault. Older copies of the vault still open with it.</p>", "Remove it", true).then(function (y) { if (!y || !v) return; S.removeLock(v, id); if (l.kind === "device" && X.bio) X.bio.remove(D.file.id); return save("Removed."); }).catch(oops);
			case "rekey": return askPass("New inner key", "<p>Everything is locked again with a new inner key. Only the password you type here stays; add the others again afterwards.</p>", function (p) { return S.rekey(v, p, KFS); }, "Do it", D.file).then(function (r) { if (!r) return; return swapped(r[1]).then(function () { draw(); toast("Done. Make new backups and delete the old ones."); }); }).catch(oops);
			case "kfon": return kfOn(); case "kfoff": return kfOff(b.getAttribute("data-id"));
			case "naghide": prefs.nagOff = prefs.nagOff || {}; prefs.nagOff[D.file.id] = Date.now(); savePrefs(); drawOpen(); return toast("Hidden. The reminder stays under Backups.");
			case "bioadd": return askPass("Unlock with " + (X.bio.name || "Face ID / fingerprint"), "<p>A separate random key is kept in this device's secure storage. Your password is not stored. You can remove it here at any time.</p>" + (S.keyFiles(D.file).length ? "<p><b>It opens the vault without the key file:</b> this device and your face or finger are then enough.</p>" : ""), function (p) { return S.check(D.file, p, KFS); }, "Turn on", D.file).then(function (r) { if (!r) return; return bioOn(r[0]); }).catch(oops);
			case "hive": if (demo) return toast("This is only a pretend vault."); return hiveSave(); case "hiveget": return hiveGet();
		}
	}
	function intake2(o) { intake([new File([o.data], o.head.fname, { type: o.head.mime || "" })]); }
	A.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || !A.contains(b) || b.disabled) return; var x;
		if ((x = b.getAttribute("data-v"))) { ui.view = x; dropOpen(); ui.sel = ""; return draw(); } if ((x = b.getAttribute("data-i"))) return select(x); if ((x = b.getAttribute("data-tw"))) { ui.tw[x] = b.getAttribute("aria-expanded") !== "true"; return vItems($("kv-view")); } if (b.hasAttribute("data-f")) { ui.f = b.getAttribute("data-f"); return vItems($("kv-view")); } if ((x = b.getAttribute("data-copy"))) return x[0] === "@" ? navCopy(ui.open.head.about[x.slice(1)]) : copy(ui.open.head[x]);
		if ((x = b.getAttribute("data-a"))) act(x, b);
	});
	/* drop files on the page; a vault file opens, everything else goes in */
	var over = 0; R.addEventListener("dragenter", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { over++; R.classList.add("is-drop"); } }); R.addEventListener("dragleave", function () { if (--over <= 0) { over = 0; R.classList.remove("is-drop"); } });
	R.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
	R.addEventListener("drop", function (e) { var f = e.dataTransfer && [].slice.call(e.dataTransfer.files); over = 0; R.classList.remove("is-drop"); if (!f || !f.length) return; e.preventDefault(); take(f); });
	/* a file that came while the vault was locked waits (in memory only) until it is open, 5 minutes at most */
	function later() { var f = pend; pend = null; if (f && Date.now() - pendAt < 300000) setTimeout(function () { if (v && !demo && !stack.length) intake(f); }, 300); }
	function openFile(f) { return bytesOf(f).then(function (b) { var k = S.readKeyFile(b); if (!k) return S.parse(b).then(function (x) { return adopt(x, f.name); }); if (D && !v) kfTake(k); else toast("That is a key file, not a vault. Open the vault first, then choose the key file.", true); }); }
	function take(f) { pendAt = Date.now(); if (v) { if (!stack.length) intake(f); return; } openFile(f[0]).catch(function (e) { if (e.code !== "format") return toast(e.message, true); pend = f; toast(D ? "Unlock the vault, then the file goes in." : "Open or make a vault, then the file goes in."); }); }
	document.addEventListener("paste", function (e) { if (!v || stack.length || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return; var c = e.clipboardData; if (!c) return; if (c.files.length) { e.preventDefault(); return intake([].slice.call(c.files)); } var t = c.getData("text/plain"); if (t && t.trim()) { e.preventDefault(); editText(null, null, t); } });
	window.KVState = function () { return { has: !!D, open: !!v, demo: demo, loose: !!(D && D.loose), name: D ? fileName() : "" }; };   // nothing secret in it
	window.KVAct = act; window.KVRedraw = function () { if (!v && !stack.length) draw(); }; window.KVBack = function () { if (stack.length) { stack[stack.length - 1].close(); return true; } if (v && ui.sel && phone) { select(""); return true; } if (v && ui.view !== "items") { ui.view = "items"; draw(); return true; } return false; };
	window.KVTake = take;            // the apps: a file opened with / shared into MES Keys

	setupCloud();
	(prefs.last ? getRec(prefs.last).then(function (r) { if (r) return fromRec(r); }) : Promise.resolve()).catch(function (e) { if (e && e.code) toast(e.message, true); }).then(function () { draw(); if (cloud) cloud.refresh(); });
	if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname) && !window.Capacitor) window.KVDebug = { state: function () { return { D: D, v: v, ui: ui, demo: demo, stack: stack.length }; }, act: act, intake: intake, lock: lock, save: save, take: take };
})();
