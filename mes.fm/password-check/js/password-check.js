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

/* MES Password Breach Check UI. Logic = MESPw in lib.js (prepended above). The password is hashed in the browser; only the first
   5 hex characters of its SHA-1 go to api.pwnedpasswords.com/range/ (with Add-Padding). Nothing is stored: no localStorage of
   passwords or results, nothing in the address bar (only ?tab=), inputs are emptied when the page is left. */
(function () {
	'use strict';
	var P = MESPw, $ = function (id) { return document.getElementById(id); };
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	var toastT; function toast(m) { var t = $('pwc-toast'); t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2400); }
	function copy(text, msg) {
		(navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast(msg || 'Copied'); }, function () {
			var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg || 'Copied'); } catch (e) { toast('Could not copy'); } ta.remove();
		});
	}
	function num(n) { return Number(n).toLocaleString('en-US'); }
	function bigWords(x) {
		var u = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
		if (x < 1e6) return num(Math.max(1, Math.round(x)));
		if (x >= 1e21) return '10 to the power of ' + Math.floor(Math.log10(x));
		for (var i = 0; i < u.length; i++) if (x >= u[i][0]) { var v = x / u[i][0]; return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + u[i][1]; }
	}

	/* ---------- tabs (only ?tab= ever goes in the address bar) ---------- */
	var TABS = ['one', 'list', 'make'];
	function setTab(t, push) {
		if (TABS.indexOf(t) < 0) t = 'one';
		Array.prototype.forEach.call(document.querySelectorAll('#pwc-tabs [data-tab]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === t)); });
		TABS.forEach(function (k) { $('pwc-p-' + k).hidden = k !== t; });
		if (push) { try { var u = new URL(location.href); u.search = t === 'one' ? '' : '?tab=' + t; history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) {} }
	}
	$('pwc-tabs').onclick = function (e) { var b = e.target.closest('[data-tab]'); if (b) setTab(b.getAttribute('data-tab'), true); };
	(function () {
		var t = 'one'; try { t = new URLSearchParams(location.search).get('tab') || 'one'; } catch (e) {}
		/* anything else in the query is dropped from the address bar at once (nothing secret should ever be there) */
		try { if (location.search && location.search !== '?tab=' + t) history.replaceState(null, '', location.pathname + (TABS.indexOf(t) > 0 ? '?tab=' + t : '') + location.hash); } catch (e) {}
		setTab(t);
	})();

	/* ---------- the lookup ---------- */
	var cache = {};   /* prefix -> range text, only for this page visit (helps the list check) */
	function lookup(prefix) {
		if (cache[prefix]) return Promise.resolve(cache[prefix]);
		return fetch(P.rangeUrl(prefix), { headers: { 'Add-Padding': 'true' }, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' }).then(function (r) {
			if (!r.ok) throw new Error('HTTP ' + r.status);
			return r.text();
		}).then(function (t) { cache[prefix] = t; return t; });
	}
	function check(pw) {
		return P.hash(pw).then(function (h) {
			var sp = P.split(h);
			return lookup(sp.prefix).then(function (txt) {
				var r = P.parseRange(txt);
				return { hash: h, prefix: sp.prefix, suffix: sp.suffix, count: r.map[sp.suffix] || 0, real: r.real, pad: r.pad };
			});
		});
	}

	/* ---------- one password ---------- */
	var inp = $('pwc-in'), gen = 0;
	$('pwc-show').onclick = function () {
		var show = inp.type === 'password'; inp.type = show ? 'text' : 'password';
		this.textContent = show ? 'Hide' : 'Show'; this.setAttribute('aria-pressed', String(show)); this.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password'); inp.focus();
	};
	var SETS = [['lower', 'a-z'], ['upper', 'A-Z'], ['digit', '0-9'], ['symbol', 'symbols'], ['other', 'other letters']];
	var COLORS = ['#c0262d', '#d9670b', '#b88a00', '#3f8f2a', '#167a3a'];
	function strength() {
		var pw = inp.value, a = P.analyze(pw);
		if (!pw) {
			$('pwc-bar').style.width = '0'; $('pwc-word').textContent = 'Type a password to see.'; $('pwc-word').style.color = '';
			$('pwc-sets').innerHTML = ''; $('pwc-times').hidden = true; $('pwc-tips').innerHTML = ''; $('pwc-guess').textContent = ''; return;
		}
		var pct = Math.max(6, Math.min(100, a.lg / 20 * 100));
		$('pwc-bar').style.width = pct + '%'; $('pwc-bar').style.background = COLORS[a.score];
		$('pwc-word').textContent = a.word; $('pwc-word').setAttribute('data-s', a.score);
		$('pwc-sets').innerHTML = '<span class="pwc-chip pwc-chip--len">' + a.length + ' character' + (a.length === 1 ? '' : 's') + '</span>' +
			SETS.filter(function (s) { return s[0] !== 'other' || a.sets.other; }).map(function (s) { return '<span class="pwc-chip' + (a.sets[s[0]] ? ' is-on' : '') + '">' + (a.sets[s[0]] ? '✓ ' : '') + s[1] + '</span>'; }).join('');
		$('pwc-times').hidden = false;
		$('pwc-t-slow').textContent = a.times.slow; $('pwc-t-fast').textContent = a.times.fast; $('pwc-t-online').textContent = a.times.online;
		var tips = a.tips.slice(); if (!tips.length && a.score >= 3) tips.push('No common patterns found. Use it for one site only.');
		$('pwc-tips').innerHTML = tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
		var g = bigWords(a.guesses);
		var found = a.seq.filter(function (s) { return s.kind !== 'brute'; }).map(function (s) { return s.kind; });
		$('pwc-guess').textContent = 'About ' + g + ' guesses (' + Math.round(a.bits) + ' bits)' + (found.length ? '. Patterns found: ' + found.filter(function (k, i) { return found.indexOf(k) === i; }).join(', ') + '.' : '.');
	}
	function resetPrivacy() {
		$('pwc-hash').textContent = 'type a password and press Check it'; $('pwc-sent').textContent = 'nothing yet';
		$('pwc-back').textContent = 'nothing yet'; $('pwc-cmp').textContent = 'nothing yet';
	}
	inp.addEventListener('input', function () { gen++; strength(); $('pwc-res').hidden = true; resetPrivacy(); });
	inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
	function go() {
		var pw = inp.value, my = ++gen, res = $('pwc-res');
		if (!pw) { toast('Type a password first'); inp.focus(); return; }
		res.hidden = false; res.className = 'pwc-res is-wait'; res.innerHTML = '<span class="pwc-spin" aria-hidden="true"></span> Checking…';
		$('pwc-go').disabled = true;
		check(pw).then(function (r) {
			if (my !== gen) return;
			$('pwc-hash').innerHTML = '<mark>' + r.prefix + '</mark>' + r.suffix;
			$('pwc-sent').textContent = P.rangeUrl(r.prefix) + '  (header Add-Padding: true)';
			$('pwc-back').textContent = num(r.real) + ' leaked fingerprints starting with ' + r.prefix + ', plus ' + num(r.pad) + ' fake ones for padding';
			$('pwc-cmp').innerHTML = r.count ? 'Found <b>' + r.suffix.slice(0, 8) + '…</b> in the list' : 'Your other 35 characters are not in the list';
			if (r.count) {
				res.className = 'pwc-res is-bad';
				res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">⚠</div><div><div class="pwc-res__big">Seen ' + num(r.count) + ' time' + (r.count === 1 ? '' : 's') + ' in data breaches</div>' +
					'<div>This password is in the lists criminals try first. <b>Change it everywhere you use it</b>, and don\'t use it again.</div></div>';
			} else {
				res.className = 'pwc-res is-ok';
				res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">✓</div><div><div class="pwc-res__big">Not found in known breaches</div>' +
					'<div>Good news, but that alone doesn\'t make it strong: see how hard it is to guess below. Use it on one site only.</div></div>';
			}
		}, function () {
			if (my !== gen) return;
			res.className = 'pwc-res is-err';
			res.innerHTML = '<div class="pwc-res__icon" aria-hidden="true">!</div><div><div class="pwc-res__big">Couldn\'t reach Have I Been Pwned</div><div>Check your connection (or an ad / tracker blocker) and try again. The strength estimate below still works offline.</div></div>';
		}).then(function () { $('pwc-go').disabled = false; });
	}
	$('pwc-go').onclick = go;
	$('pwc-clear').onclick = function () { inp.value = ''; gen++; strength(); $('pwc-res').hidden = true; resetPrivacy(); inp.focus(); };
	document.querySelector('.pwc-a[href="#pwc-priv"]').addEventListener('click', function (e) { e.preventDefault(); $('pwc-priv').scrollIntoView({ behavior: 'smooth', block: 'start' }); });

	/* ---------- list ---------- */
	var lrun = 0, lrows = [];
	function paintList() {
		var show = $('pwc-lshow').checked;
		$('pwc-lbody').innerHTML = lrows.map(function (r, i) {
			var c = r.count == null ? '<span class="pwc-dim">' + (r.err ? 'could not check' : '…') + '</span>' : r.count ? '<b class="pwc-bad">⚠ ' + num(r.count) + ' times</b>' : '<span class="pwc-good">✓ not found</span>';
			return '<tr class="' + (r.count ? 'is-bad' : '') + '"><td>' + (i + 1) + '</td><td class="pwc-mono">' + esc(show ? r.pw : P.mask(r.pw)) + '</td><td>' + c + '</td><td><span class="pwc-sw" data-s="' + r.a.score + '">' + r.a.word + '</span></td></tr>';
		}).join('');
		var done = lrows.filter(function (r) { return r.count != null; }), bad = done.filter(function (r) { return r.count; }).length;
		$('pwc-lsum').textContent = done.length < lrows.length ? 'Checking ' + done.length + ' of ' + lrows.length + '…' : bad ? bad + ' of ' + lrows.length + ' found in breaches: change those first' : 'None of the ' + lrows.length + ' found in known breaches';
	}
	$('pwc-lshow').onchange = paintList;
	$('pwc-lgo').onclick = function () {
		var list = P.parseList($('pwc-list').value, 100), my = ++lrun;
		if (!list.length) { toast('Paste at least one password'); return; }
		lrows = list.map(function (pw) { return { pw: pw, a: P.analyze(pw), count: null }; });
		$('pwc-lout').hidden = false; $('pwc-lprog').hidden = false; paintList();
		var i = 0;
		(function next() {
			if (my !== lrun) return;
			if (i >= lrows.length) { $('pwc-lprog').hidden = true; paintList(); return; }
			var row = lrows[i]; $('pwc-lbar').style.width = (i / lrows.length * 100) + '%'; $('pwc-ltxt').textContent = (i + 1) + ' / ' + lrows.length;
			check(row.pw).then(function (r) { row.count = r.count; }, function () { row.err = 1; }).then(function () { if (my !== lrun) return; i++; paintList(); setTimeout(next, 120); });
		})();
	};
	$('pwc-lclear').onclick = function () { lrun++; $('pwc-list').value = ''; lrows = []; $('pwc-lout').hidden = true; $('pwc-lprog').hidden = true; };

	/* ---------- passphrase ---------- */
	var lastPP = '';
	function ppOpts() { return { words: +$('pwc-n').value, sep: $('pwc-sep').value, caps: $('pwc-caps').checked, digit: $('pwc-dig').checked }; }
	function make() {
		var o = ppOpts(); lastPP = P.passphrase(o);
		$('pwc-pp').textContent = lastPP; $('pwc-pp').classList.add('is-on');
		$('pwc-ppcopy').disabled = false; $('pwc-ppcheck').disabled = false;
		var bits = P.passphraseBits(o), t = P.timeText(Math.pow(2, bits) / P.RATES.slow);
		$('pwc-ppbits').textContent = 'About ' + Math.round(bits) + ' bits of randomness: ' + t + ' to guess even from a well-stored leak. Write it down somewhere safe until you know it.';
	}
	$('pwc-make').onclick = make;
	['pwc-n', 'pwc-sep', 'pwc-caps', 'pwc-dig'].forEach(function (id) { $(id).onchange = function () { if (lastPP) make(); }; });
	$('pwc-ppcopy').onclick = function () { if (lastPP) copy(lastPP, 'Passphrase copied'); };
	$('pwc-ppcheck').onclick = function () { if (!lastPP) return; setTab('one', true); inp.value = lastPP; inp.type = 'text'; $('pwc-show').textContent = 'Hide'; strength(); go(); };

	/* nothing kept: empty the boxes when the page is left (so the back/forward cache holds no password) */
	window.addEventListener('pagehide', function () { inp.value = ''; $('pwc-list').value = ''; lastPP = ''; $('pwc-pp').textContent = 'Press "Make one"'; });
	strength();
	window.MESPwDebug = { check: check, analyze: P.analyze };
})();
