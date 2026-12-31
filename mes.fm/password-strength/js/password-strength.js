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

/* MESPS: pure logic of MES Password Strength (mes.fm/password-strength). Browser and node (tests: node tool_apps_src/password-strength-tests.js).
   Works on top of MESPw (tool_apps_src/password-check/lib.js: patterns, words, passphrase maker), which the build puts in front (lib_from).
   Every size is kept as log10, so a 100-character password does not overflow. */
(function (root) {
	'use strict';
	var P = root.MESPw || (typeof require !== 'undefined' ? require('../password-check/lib.js') : null), S = {};
	var L2 = Math.log(2) / Math.LN10;
	function lg(x) { return Math.log(x) / Math.LN10; }
	/* log10(10^a + 10^b) */
	function addLg(a, b) { var m = Math.max(a, b), d = Math.min(a, b) - m; return m + lg(1 + Math.pow(10, d)); }

	/* ---------- hashing speeds: one NVIDIA RTX 5090, Hashcat v6.2.6-851, list published 10 February 2025 by Chick3nman ----------
	   m = measured (the speed line of the list), c = calculated from a measured line (the work grows in step with the rounds). */
	S.SOURCE = { name: 'Hashcat benchmark on one NVIDIA RTX 5090, by Chick3nman', date: '10 February 2025', url: 'https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c' };
	S.HASHES = [
		{ id: 'ntlm', name: 'NTLM', rate: 340.1e9, how: 'm', q: 'bad', where: 'Windows account passwords' },
		{ id: 'md5', name: 'MD5', rate: 220.6e9, how: 'm', q: 'bad', where: 'Old websites and forums' },
		{ id: 'sha256', name: 'SHA-256, one round', rate: 28353.3e6, how: 'm', q: 'bad', where: 'Websites that picked a fast hash' },
		{ id: 'wpa', name: 'WPA2 (4,096 rounds)', rate: 3409.1e3, how: 'm', q: 'mid', where: 'Wi-Fi passwords' },
		{ id: 'bcrypt5', name: 'bcrypt, cost 5', rate: 304.8e3, how: 'm', q: 'mid', where: 'The low setting used in speed tests' },
		{ id: 'pbkdf2', name: 'PBKDF2-SHA-256, 600,000 rounds', rate: 11157.2e3 * 999 / 600000, how: 'c', q: 'good', where: 'Some password managers', from: 'measured 11,157,200 a second at 999 rounds' },
		{ id: 'scrypt', name: 'scrypt (N = 16,384)', rate: 7760, how: 'm', q: 'good', where: 'Websites that store passwords well' },
		{ id: 'bcrypt12', name: 'bcrypt, cost 12', rate: 304.8e3 / 128, how: 'c', q: 'good', where: 'Websites that store passwords well', from: 'measured 304,800 a second at cost 5; every step doubles the work' }
	];
	S.hash = function (id) { return S.HASHES.filter(function (h) { return h.id === id; })[0] || S.HASHES[1]; };

	/* ---------- attackers. online ones do not depend on the hash ---------- */
	S.ONLINE_LIMIT = 100;   /* NIST SP 800-63B: no more than 100 wrong tries in a row, then that login is switched off */
	S.attackers = function (hashId, cards) {
		var r = S.hash(hashId).rate; cards = Math.max(1, cards || 1000);
		return [
			{ id: 'locked', icon: '🔒', name: 'Guessing at a careful login page', sub: 'locked after 100 wrong guesses', limit: S.ONLINE_LIMIT, rate: 10 },
			{ id: 'online', icon: '🌐', name: 'Guessing at a careless login page', sub: '10 guesses a second, no limit', rate: 10 },
			{ id: 'gpu', icon: '🖥️', name: 'One graphics card with a stolen list', sub: S.big(r) + ' guesses a second', rate: r },
			{ id: 'cluster', icon: '🏭', name: S.num(cards) + ' graphics cards together', sub: S.big(r * cards) + ' guesses a second', rate: r * cards }
		];
	};

	/* ---------- how many guesses ---------- */
	/* famous examples from articles about passwords: in every list by now */
	var FAMOUS = ['correcthorsebatterystaple', 'tr0ub4dor&3', 'troub4dor&3', 'hunter2', 'monkey123', 'ncc1701', 'd0g.....................'];
	function flat(s) { return s.toLowerCase().replace(/[\s_.\-]+/g, ''); }
	/* n words of the maker's own list with the same mark between them: 1,296 per word, not more */
	function listWords(pw) {
		var m = /^([A-Za-z]+)(?:([\s\-_.,])[A-Za-z]+)+$/.exec(pw); if (!m) return 0;
		var a = pw.split(m[2]); if (a.length < 2) return 0;
		return a.every(function (w) { return P.WORDS.indexOf(w.toLowerCase()) >= 0; }) ? a.length : 0;
	}
	/* brute force, on average: every shorter length first, then half of this length */
	S.bruteLg = function (n, pool) {
		if (!(n > 0)) return 0; var full = n * lg(pool);
		var shorter = n > 1 ? (n - 1) * lg(pool) + lg(pool / Math.max(pool - 1, 1)) : -Infinity;
		return Math.max(0, addLg(full + lg(0.5), shorter));
	};
	S.MAX = 128;
	/* names, pets and places people build passwords from (a short own list on top of MESPw's words) */
	var NAMES = {}; ('max bella luna charlie lucy cooper bailey rocky buddy molly daisy sadie milo leo oscar simba nala coco rex toby ' +
		'alex anna ben emma jack jake james jane jess john kate kevin laura lily linda liam lisa lucas maria mark mary mia mike noah nina olivia paul peter ryan sam sara sarah sophie steve tim tom will zoe ' +
		'toronto london paris berlin madrid rome york boston chicago dallas texas canada mexico india china japan sydney vancouver dublin lagos cairo brazil spain france italy ' +
		'january february march april may june july august september october november december monday friday sunday arsenal liverpool chelsea lakers yankees barcelona').split(' ').forEach(function (w) { NAMES[w] = 1000; });
	function oddCase(t) { return !(t === t.toLowerCase() || t === t.toUpperCase() || /^[^a-z]?[A-Z][^A-Z]*$/.test(t)); }
	function matches(pw, depth) {
		var out = [], low = pw.toLowerCase(), n = pw.length, i, j;
		P.matches(pw).forEach(function (m) {
			var l = lg(Math.max(1, m.g)), len = m.j - m.i;
			/* "looks like a word" guesses (30,000) on what is really a random mix are left out */
			if ((m.kind === 'word' || m.kind === 'leet') && m.g >= 3e4 && (oddCase(m.token) || (m.kind === 'leet' && (len < 5 || len > 8)))) return;
			if ((m.kind === 'word' || m.kind === 'leet') && m.g >= 3e4 && len > 8) l += (len - 8) / 2;   /* long ones are often two words in one */
			if (m.kind === 'repeat') {
				var r = /^(.+?)\1+$/.exec(m.token); if (!r) return;
				l = (r[1].length > 1 && depth < 1 ? smartLg(r[1], depth + 1).lg : r[1].length * lg(P.poolOf(r[1]))) + lg(len / r[1].length);
			}
			out.push({ i: m.i, j: m.j, l: l, kind: m.kind, token: m.token });
		});
		for (i = 0; i < n; i++) for (j = i + 3; j <= n && j - i <= 9; j++) if (NAMES[low.slice(i, j)]) {
			var t = pw.slice(i, j); if (!oddCase(t)) out.push({ i: i, j: j, l: 3 + (t === t.toLowerCase() ? 0 : L2), kind: 'name', token: t });
		}
		return out;
	}
	/* The cheapest way to read the password: patterns, with random stretches in between. A random stretch of 3 or more costs the whole
	   character set per character, a single mark or digit beside a word only its own kind, and the same mark again next to nothing. */
	function smartLg(pw, depth) {
		var n = pw.length, ms = matches(pw, depth), pool = lg(P.poolOf(pw)), best = [{ l: 0, p: null, m: null }], j, i, ends = [], seps = {};
		if (!n) return { lg: 0, seq: [] };
		for (i = 0; i < n; i++) if (/[^A-Za-z0-9]/.test(pw[i])) seps[pw[i]] = (seps[pw[i]] || 0) + 1;
		ms.forEach(function (m) { (ends[m.j] = ends[m.j] || []).push(m); });
		function kindSize(c) { return /[0-9]/.test(c) ? 1 : /[A-Za-z]/.test(c) ? lg(26) : lg(33); }
		function brute(a, b) {
			var len = b - a, c = 0, k; if (len >= 3) return len * pool;
			for (k = a; k < b; k++) c += len === 1 && a > 0 && seps[pw[k]] > 1 && pw.indexOf(pw[k]) < k ? L2 : Math.min(pool, kindSize(pw[k]));
			return c;
		}
		for (j = 1; j <= n; j++) {
			var c = null;
			for (i = 0; i < j; i++) if (!best[i].m || best[i].m.kind !== 'brute') { var t = best[i].l + brute(i, j); if (!c || t < c.l - 1e-9) c = { l: t, p: i, m: { i: i, j: j, kind: 'brute', token: pw.slice(i, j) } }; }
			(ends[j] || []).forEach(function (m) { var t = best[m.i].l + m.l; if (!c || t < c.l + 1e-9) c = { l: t, p: m.i, m: m }; });
			best[j] = c;
		}
		var seq = [], at = n; while (at > 0) { seq.unshift(best[at].m); at = best[at].p; }
		return { lg: Math.max(0, best[n].l), seq: seq };
	}
	S.smart = function (pw) {
		var e = smartLg(pw, 0), l = e.lg, why = '', low = pw.toLowerCase();
		if (FAMOUS.indexOf(low) >= 0 || FAMOUS.indexOf(flat(pw)) >= 0) { l = Math.min(l, 4); why = 'famous'; }
		var n = listWords(pw); if (n) { var c = n * lg(1296) + L2 * (/[A-Z]/.test(pw) ? 1 : 0); if (c <= l + 1) why = 'list'; l = Math.min(l, c); }
		return { lg: l, seq: e.seq, why: why };
	};
	/* pw = the password, o.known = array of true / false per character (the attacker knows it and its place),
	   o.exactLg = log10 of the number of equally likely results when the page made it itself (exact, not an estimate) */
	S.analyze = function (pw, o) {
		o = o || {}; pw = String(pw).slice(0, S.MAX); var n = pw.length, pool = P.poolOf(pw);
		if (!n) return { n: 0, pool: 0, brute: 0, smart: 0, part: null, bits: 0, seq: [], kinds: {}, score: -1 };
		var brute = S.bruteLg(n, pool), sm = S.smart(pw), smart = Math.min(sm.lg, brute), exact = false;
		if (o.exactLg != null) { smart = Math.max(0, Math.min(o.exactLg + lg(0.5), brute)); exact = true; }
		var part = null, k = o.known || [], left = 0, i;
		for (i = 0; i < n; i++) if (!k[i]) left++;
		if (left < n) {
			/* the unknown runs, each on its own; never more than guessing the whole */
			var sum = 0, run = '';
			for (i = 0; i <= n; i++) { if (i < n && !k[i]) run += pw[i]; else if (run) { sum += Math.min(smartLg(run, 0).lg, run.length * lg(pool)); run = ''; } }
			var bl = left ? left * lg(pool) + lg(0.5) : 0;
			part = { left: left, known: n - left, lg: Math.max(0, Math.min(smart, sum, left ? Math.max(bl, 0) : 0)) };
		}
		var kinds = {}; sm.seq.forEach(function (s) { kinds[s.kind] = 1; });
		return { n: n, pool: pool, brute: brute, smart: smart, exact: exact, part: part, bits: smart / L2, bruteBits: n * lg(pool) / L2, seq: sm.seq, kinds: kinds, why: exact ? 'exact' : sm.why, score: S.score(smart) };
	};
	/* 13: gone in a minute from a careless site, one card; 18: weeks to months; 22: more than a year for 1,000 cards (all at MD5 speed, the worst case) */
	S.score = function (l) { return l < 8 ? 0 : l < 13 ? 1 : l < 18 ? 2 : l < 22 ? 3 : 4; };
	S.WORDS = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

	/* ---------- time ---------- */
	/* log10 of the seconds; null = never (the login is locked first) */
	S.secLg = function (guessLg, a) { if (a.limit && guessLg > lg(a.limit)) return null; return guessLg - lg(a.rate); };
	var YEAR = 31557600, UNI = 13.8e9;
	S.num = function (n) { return Number(n).toLocaleString('en-US'); };
	S.big = function (x) {
		if (x < 1) return x.toFixed(1); if (x < 1e6) return S.num(Math.round(x));
		var u = [[1e18, 'quintillion'], [1e15, 'quadrillion'], [1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
		for (var i = 0; i < u.length; i++) if (x >= u[i][0]) { var v = x / u[i][0]; if (v >= 1000 && i === 0) break; return (v < 10 ? +v.toFixed(1) : Math.round(v)) + ' ' + u[i][1]; }
		return '10' + sup(Math.floor(lg(x)));
	};
	/* a number given as log10, in words */
	S.bigLg = function (l) { return l < 21 ? S.big(Math.pow(10, l)) : '10' + sup(Math.round(l)); };
	function sup(n) { return String(n).replace(/\d/g, function (d) { return '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]; }); }
	function pl(v, w) { v = Math.max(1, Math.round(v)); return S.num(v) + ' ' + w + (v === 1 ? '' : 's'); }
	S.timeText = function (l) {
		if (l === null) return 'Locked out first';
		if (l < 0) return 'Less than a second';
		var s = l < 300 ? Math.pow(10, l) : Infinity;
		if (s < 59.5) return pl(s, 'second'); if (s < 3570) return pl(s / 60, 'minute'); if (s < 84600) return pl(s / 3600, 'hour');
		if (s < 86400 * 30) return pl(s / 86400, 'day'); if (s < YEAR * 0.96) return pl(Math.min(11, s / (YEAR / 12)), 'month');
		var y = l - lg(YEAR);
		if (y < 3) return pl(Math.pow(10, y), 'year');
		if (y < 6) return S.num(+Math.pow(10, y).toPrecision(2)) + ' years';
		if (y < 18) return S.big(Math.pow(10, y)) + ' years';
		return '10' + sup(Math.round(y)) + ' years';
	};
	S.sevOf = function (l) { if (l === null) return 4; var y = l - lg(YEAR); return l < lg(3600) ? 0 : l < lg(86400 * 30) ? 1 : y < 1 ? 2 : y < 3 ? 3 : 4; };
	/* 0..1 on the chart: from 1 second to the age of the universe */
	S.LMAX = lg(UNI * YEAR);
	S.barPos = function (l) { return l === null ? 1 : Math.max(0.012, Math.min(1, l / S.LMAX)); };
	S.TICKS = [[0, '1 second'], [lg(YEAR), '1 year'], [lg(YEAR * 1000), '1,000 years'], [S.LMAX, 'age of the universe']];

	/* ---------- quantum: Grover needs about (pi / 4) * square root of N steps, one after another ---------- */
	S.grover = function (bits, stepsPerSec) { var steps = bits / 2 * L2 + lg(Math.PI / 4); return { bits: bits / 2, stepsLg: steps, secLg: steps - lg(stepsPerSec || 1e6) }; };

	/* ---------- length table ---------- */
	S.SETS = [{ id: 'd', name: 'Numbers', pool: 10 }, { id: 'l', name: 'Small letters', pool: 26 }, { id: 'lu', name: 'Small + capital', pool: 52 }, { id: 'lud', name: '+ numbers', pool: 62 }, { id: 'all', name: '+ symbols', pool: 95 }];
	S.LENGTHS = [4, 6, 8, 10, 12, 14, 16, 18, 20];
	S.cell = function (n, pool, rate) { return S.bruteLg(n, pool) - lg(rate); };

	/* ---------- maker of random characters: rnd(n) = a fair whole number 0..n-1 ---------- */
	S.CH = { l: 'abcdefghijklmnopqrstuvwxyz', u: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', d: '0123456789', s: '!#$%&*+-=?@^_~' };
	S.alphabet = function (o) {
		var a = (o.l ? S.CH.l : '') + (o.u ? S.CH.u : '') + (o.d ? S.CH.d : '') + (o.s ? S.CH.s : '');
		if (o.clear) a = a.replace(/[Il1O0o]/g, '');
		return a || S.CH.l;
	};
	S.randomPw = function (o, rnd) {
		rnd = rnd || P.cryptoRandom; var a = S.alphabet(o), n = Math.max(4, Math.min(64, o.length || 16)), s = '';
		for (var i = 0; i < n; i++) s += a[rnd(a.length)];
		return { pw: s, lg: n * lg(a.length), bits: n * Math.log2(a.length) };
	};
	S.passphrase = function (o, rnd) { var pw = P.passphrase(o, rnd), b = P.passphraseBits(o); return { pw: pw, bits: b, lg: b * L2 }; };

	/* ---------- examples (all made up or taken from public lists of common passwords; none is anyone's real one) ---------- */
	S.EXAMPLES = [
		['Common', '123456', 'At the top of almost every list of common passwords.'],
		['Common', 'password', 'A word everyone thinks of first.'],
		['Common', 'iloveyou', 'A short phrase that very many people use.'],
		['Common', 'qwerty123', 'A row of keys plus 123.'],
		['Common', '1q2w3e4r', 'Looks random, but it is a path over the keyboard.'],
		['Tricks', 'P@ssw0rd', '@ for a and 0 for o: guessing programs do those swaps by themselves.'],
		['Tricks', 'P@ssw0rd123!', 'Twelve characters of four kinds, and still a common word with a common ending.'],
		['Tricks', 'Dr@g0n2024', 'Word, swaps and a year.'],
		['Tricks', 'Summer2026!', 'Season, year, exclamation mark: what people pick when they must change it often.'],
		['Tricks', 'aaaaaaaaaaaa', 'Long, but one key held down.'],
		['Tricks', 'abcabcabcabc', 'A short piece repeated.'],
		['Personal', 'charlie2015', 'A name and a year of birth.'],
		['Personal', '14071989', 'A date of birth: about 50,000 dates to try.'],
		['Personal', 'Bella&Max', 'Two pet names. Often on social media.'],
		['Personal', 'Toronto1998', 'A home town and a year.'],
		['Short', '4829', 'A four-number PIN: 10,000 possible. Fine only where a phone locks after a few tries.'],
		['Short', 'x7#Kq', 'Truly random, but too short.'],
		['Short', 'kV9$mQ2z', 'Eight random characters: too few when the list is stolen from a careless site.'],
		['Good', 'gT7vQ2mXp9Lw', 'Twelve random letters and numbers.'],
		['Good', 'w#8Lr!pZ3vNq@5Yd', 'Sixteen random characters: made for a password manager.'],
		['Good', 'acorn-lunar-tulip', 'Three random words: easy to remember, too short for something important.'],
		['Good', 'royal-jelly-tulip-acorn-mango', 'Five random words: fine where the site stores it well.'],
		['Good', 'oasis-mango-crisp-sixth-dwarf-lunar-royal', 'Seven random words: strong, and you can still learn it.'],
		['Famous', 'correct horse battery staple', 'The well-known example from a comic. Good idea, but this one is in every list now.'],
		['Famous', 'Tr0ub4dor&3', 'The bad example from the same comic.']
	];

	if (typeof module !== 'undefined' && module.exports) module.exports = S;
	root.MESPS = S;
})(typeof self !== 'undefined' ? self : this);

/* MES Password Strength UI. Logic = MESPS (lib.js) on MESPw (password-check/lib.js), both put in front by the build.
   PROMISE OF THE PAGE: what is typed lives only in the box and in the variables below. No network, no storage, no address bar, no console,
   and it is written into the page with textContent only. tool_apps_src/password-strength-tests.js fails when that changes. */
(function () {
	'use strict';
	var S = MESPS, P = MESPw, $ = function (id) { return document.getElementById(id); };
	var st = { pw: '', known: [], hash: 'md5', cards: 1000, show: false, made: null, cat: 'All', mode: 'words' }, out = null, inp = $('pws-in');
	function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
	function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
	var tt; function toast(m) { var t = $('pws-toast'), host = document.querySelector('#pws .mes-pfill') || $('pws'); if (t.parentNode !== host) host.appendChild(t); t.textContent = m; t.classList.add('tu-toast--show'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }

	/* ---------- the tester ---------- */
	var KIND = { common: 'common password', word: 'word', leet: 'word with swaps', sequence: 'abc / 123 run', keyboard: 'keyboard path', repeat: 'repeat', year: 'year', date: 'date', name: 'name or place', brute: 'random part' };
	var TIP = {
		famous: 'This one is a famous example, so every guesser has it.',
		common: 'It uses one of the most common passwords. Those are tried first.',
		leet: 'Swapping letters for look-alikes (@ for a, 0 for o) hardly helps. Programs do it too.',
		name: 'Names, pets and places are easy to find out.', date: 'Dates are few: about 365 for every year.', year: 'Years are guessed very early.',
		keyboard: 'Paths over the keyboard are in every guessing list.', sequence: 'Runs like abc and 123 are guessed very early.', repeat: 'Repeating something adds almost nothing.',
		word: 'It is built from ordinary words. A few words picked by you are easy to guess, many words picked by chance are not.'
	};
	function setPw(v, made) { st.pw = String(v).slice(0, S.MAX); st.known = []; st.made = made || null; if (inp.value !== st.pw) inp.value = st.pw; draw(); }
	function setShow(v) { st.show = v; inp.type = v ? 'text' : 'password'; $('pws-show').textContent = v ? 'Hide' : 'Show'; $('pws-show').setAttribute('aria-pressed', String(v)); if (out) tiles(); }

	function verdict(a) {
		var v = $('pws-verdict'); v.setAttribute('data-s', a.score);
		$('pws-word').textContent = a.score < 0 ? 'Type something to see' : S.WORDS[a.score];
		var at = S.attackers(st.hash, st.cards), t = S.timeText(S.secLg(a.smart, at[2]));
		$('pws-say').textContent = a.score < 0 ? 'The colours below fill in while you type.' :
			'Stolen from a site that used ' + S.hash(st.hash).name + ', one graphics card finds it in about: ' + t.toLowerCase() + '.' + (a.exact ? ' You made this one here by chance, so this is exact.' : '');
	}
	function tiles() {
		var box = $('pws-tiles'), a = out, chars = st.pw.split(''), focus = document.activeElement && document.activeElement.getAttribute('data-i'); box.textContent = '';
		a.seq.forEach(function (m) {
			var g = el('div', 'pws-seg1 s-' + m.kind), row = el('div', 'pws-chs');
			for (var i = m.i; i < m.j; i++) { var b = el('button', 'pws-ch', st.show ? (chars[i] === ' ' ? '␣' : chars[i]) : '•'); b.type = 'button'; b.setAttribute('data-i', i); b.setAttribute('aria-pressed', String(!!st.known[i])); b.setAttribute('aria-label', 'Character ' + (i + 1) + (st.known[i] ? ', known' : ', not known')); row.appendChild(b); }
			g.appendChild(row); g.appendChild(el('span', 'pws-kn', KIND[m.kind])); box.appendChild(g);
		});
		if (focus != null && box.querySelector('[data-i="' + focus + '"]')) box.querySelector('[data-i="' + focus + '"]').focus();
		if (!a.n) box.appendChild(el('span', 'pws-none', 'Nothing typed yet.'));
	}
	function tips(a) {
		var ul = $('pws-tips'), t = []; ul.textContent = ''; if (!a.n) return;
		if (a.why === 'famous') t.push(TIP.famous);
		if (a.exact || (a.why === 'list' && a.score >= 3)) t.push('Picked by chance: there is no pattern to find. The only way in is to try them all.');
		else Object.keys(TIP).forEach(function (k) { if (a.kinds[k] && a.why !== 'famous') t.push(TIP[k]); });
		if (a.n < 12) t.push('It is short. Aim for 16 or more random characters, or 7 random words.');
		if (/^[A-Z][^A-Z]*\d+[!.?]?$/.test(st.pw)) t.push('A capital first and a number at the end is what most people do.');
		if (a.part && a.part.left) t.push('With ' + a.part.known + ' of ' + a.n + ' characters known, ' + a.part.left + ' are left to guess.');
		if (a.part && !a.part.left) t.push('They know all of it. Change it.');
		if (!t.length) t.push('No pattern found.');
		t.slice(0, 5).forEach(function (x) { ul.appendChild(el('li', '', x)); });
	}
	function bar(cls, l, label) {
		var r = el('div', 'pws-bar ' + cls + ' v' + S.sevOf(l)), tr = el('div', 'pws-track'), f = el('i'); f.style.width = (S.barPos(l) * 100).toFixed(1) + '%'; tr.appendChild(f);
		r.appendChild(tr); r.appendChild(el('span', 'pws-t', S.timeText(l))); r.setAttribute('aria-label', label + ': ' + S.timeText(l)); r.setAttribute('role', 'img'); return r;
	}
	function chart(a) {
		var c = $('pws-chart'); c.textContent = '';
		S.attackers(st.hash, st.cards).forEach(function (t) {
			var g = el('div', 'pws-att'), h = el('div', 'pws-ah'); h.appendChild(el('b', '', t.icon + ' ' + t.name)); h.appendChild(el('span', '', t.sub)); g.appendChild(h);
			if (a.n) {
				g.appendChild(bar('b-brute', S.secLg(a.brute, t), 'Tries everything')); g.appendChild(bar('b-smart', S.secLg(a.smart, t), 'Guesses smartly'));
				if (a.part) g.appendChild(bar('b-part', S.secLg(a.part.lg, t), 'Knows a part'));
			}
			c.appendChild(g);
		});
		var ax = el('div', 'pws-axis'); S.TICKS.forEach(function (t, i) { var s = el('span', i ? (i === S.TICKS.length - 1 ? 'is-last' : '') : 'is-first', t[1]); s.style.left = (S.barPos(t[0]) * 100) + '%'; ax.appendChild(s); });
		c.appendChild(ax); $('pws-leg-part').hidden = !a.part;
	}
	function math(a) {
		var m = $('pws-math'); m.textContent = '';
		if (!a.n) { m.appendChild(el('p', '', 'Type a password first.')); return; }
		[['Characters', a.n + ' long, from a set of ' + a.pool + ' (the kinds of characters it uses)'],
			['Tries everything', S.bigLg(a.brute) + ' guesses on average (' + Math.round(a.bruteBits) + ' bits in all)'],
			['Guesses smartly', S.bigLg(a.smart) + ' guesses (' + a.bits.toFixed(0) + ' bits)' + (a.exact ? ', exact: we know how it was picked' : ', our estimate')],
			a.part ? ['Knows a part', S.bigLg(a.part.lg) + ' guesses, when the places and the length are known too'] : null,
			['Time', 'guesses divided by guesses a second']].filter(Boolean).forEach(function (r) { var p = el('p'); p.appendChild(el('b', '', r[0] + ': ')); p.appendChild(document.createTextNode(r[1])); m.appendChild(p); });
	}
	function draw() {
		var a = out = S.analyze(st.pw, { known: st.known, exactLg: st.made && st.made.pw === st.pw ? st.made.lg : null });
		verdict(a); tiles(); tips(a); chart(a); math(a); quantum();
	}
	inp.oninput = function () { setPw(inp.value, st.made); };
	$('pws-show').onclick = function () { setShow(!st.show); };
	$('pws-tiles').onclick = function (e) { var b = e.target.closest('[data-i]'); if (!b) return; var i = +b.getAttribute('data-i'); st.known[i] = !st.known[i]; draw(); };
	each('[data-known]', function (b) { b.onclick = function () { var n = st.pw.length, k = b.getAttribute('data-known'), upto = k === 'half' ? Math.ceil(n / 2) : k === 'last' ? Math.max(0, n - 4) : 0; st.known = st.pw.split('').map(function (_, i) { return i < upto; }); draw(); }; });
	['password', 'P@ssw0rd123!', 'charlie2015', 'kV9$mQ2z', 'oasis-mango-crisp-sixth-dwarf-lunar-royal'].forEach(function (x) { var b = el('button', 'tu-chip', x); b.type = 'button'; b.onclick = function () { setShow(true); setPw(x); }; $('pws-quick').appendChild(b); });

	/* ---------- hash and number of cards: used by the chart, the examples and the table ---------- */
	S.HASHES.forEach(function (h) { var o = el('option', '', h.name + ' (' + (h.q === 'bad' ? 'fast, bad' : h.q === 'mid' ? 'in between' : 'slow, good') + ')'); o.value = h.id; $('pws-hash').appendChild(o); });
	function setHash(id) { st.hash = S.hash(id).id; $('pws-hash').value = st.hash; draw(); examples(); heat(); speeds(); }
	$('pws-hash').onchange = function () { setHash(this.value); };
	$('pws-cards').oninput = function () { st.cards = Math.pow(10, +this.value); $('pws-cards-t').textContent = S.num(st.cards); draw(); heat(); };

	/* ---------- examples ---------- */
	['All'].concat(S.EXAMPLES.map(function (e) { return e[0]; }).filter(function (c, i, a) { return a.indexOf(c) === i; })).forEach(function (c) { var b = el('button', 'tu-chip', c); b.type = 'button'; b.setAttribute('data-c', c); b.onclick = function () { st.cat = c; examples(); }; $('pws-excat').appendChild(b); });
	function examples() {
		var q = $('pws-exq').value.trim().toLowerCase(), box = $('pws-exs'), one = S.attackers(st.hash, 1)[2]; box.textContent = '';
		each('#pws-excat [data-c]', function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-c') === st.cat)); });
		S.EXAMPLES.forEach(function (e) {
			if (st.cat !== 'All' && e[0] !== st.cat) return; if (q && e.join(' ').toLowerCase().indexOf(q) < 0) return;
			var a = S.analyze(e[1]), l = S.secLg(a.smart, one), b = el('button', 'pws-exb'); b.type = 'button'; b.setAttribute('data-s', a.score);
			b.appendChild(el('code', '', e[1])); b.appendChild(el('span', 'pws-ext', S.WORDS[a.score] + ' · ' + S.timeText(l))); b.appendChild(el('span', 'pws-exw', e[2]));
			b.onclick = function () { setShow(true); setPw(e[1]); toTest(); }; box.appendChild(b);
		});
		if (!box.firstChild) box.appendChild(el('p', 'pws-none', 'No example with that. Try "year" or "random".'));
		$('pws-ex-note').textContent = 'one graphics card and a list stored with ' + S.hash(st.hash).name;
	}
	$('pws-exq').oninput = examples;
	function toTest() { if (!document.querySelector('#pws .mes-pfill')) $('pws-test').scrollIntoView({ block: 'start' }); else toast('It is in the test box now'); }

	/* ---------- length table ---------- */
	function heat() {
		var t = $('pws-heat'), r = S.hash(st.hash).rate * st.cards, tr = el('tr'); t.textContent = ''; tr.appendChild(el('th', '', 'Length')); S.SETS.forEach(function (s) { tr.appendChild(el('th', '', s.name)); }); t.appendChild(tr);
		S.LENGTHS.forEach(function (n) { var row = el('tr'); row.appendChild(el('th', '', n)); S.SETS.forEach(function (s) { var l = S.cell(n, s.pool, r); row.appendChild(el('td', 'v' + S.sevOf(l), S.timeText(l))); }); t.appendChild(row); });
		$('pws-len-note').textContent = S.num(st.cards) + ' graphics cards and a list stored with ' + S.hash(st.hash).name + ' (change both in the test above)';
	}
	['under an hour', 'under a month', 'under 10 years', 'under 1,000 years', 'longer'].forEach(function (x, i) { var s = el('span', 'v' + i, x); $('pws-heatkey').appendChild(s); });

	/* ---------- quantum ---------- */
	function quantum() {
		var b = out && out.n ? out.bits : 0, steps = Math.pow(10, +$('pws-qs').value), g = S.grover(b, steps), box = $('pws-qbars'); box.textContent = '';
		[['Your password today', b], ['Against Grover', g.bits], ['Goal: 128 bits, against Grover', 64]].forEach(function (r, i) {
			var d = el('div', 'pws-qb q' + i), tr = el('div', 'pws-track'), f = el('i'); f.style.width = Math.max(0.5, Math.min(100, r[1] / 1.6)) + '%'; tr.appendChild(f);
			d.appendChild(el('span', 'pws-ql', r[0])); d.appendChild(tr); d.appendChild(el('b', '', Math.round(r[1]) + ' bits')); box.appendChild(d);
		});
		$('pws-qs-t').textContent = S.big(steps);
		$('pws-qsay').textContent = b ? 'Then the password in the box would take about: ' + S.timeText(g.secLg).toLowerCase() + '. A random one with 128 bits: ' + S.timeText(S.grover(128, steps).secLg).toLowerCase() + '.' : 'Type a password in the box at the top to see yours. A random one with 128 bits would take about: ' + S.timeText(S.grover(128, steps).secLg).toLowerCase() + '.';
	}
	$('pws-qs').oninput = quantum;

	/* ---------- speeds ---------- */
	function speeds() {
		var box = $('pws-speeds'), top = Math.log10(S.HASHES[0].rate); box.textContent = '';
		S.HASHES.forEach(function (h) {
			var b = el('button', 'pws-sp q-' + h.q); b.type = 'button'; b.setAttribute('aria-pressed', String(h.id === st.hash)); b.onclick = function () { setHash(h.id); toast(h.name + ' is used in the test now'); };
			var a = el('span', 'pws-spn'); a.appendChild(el('b', '', h.name)); a.appendChild(el('small', '', h.where)); b.appendChild(a);
			var tr = el('span', 'pws-track'), f = el('i'); f.style.width = (Math.log10(h.rate) / top * 100).toFixed(1) + '%'; tr.appendChild(f); b.appendChild(tr);
			var c = el('span', 'pws-spr'); c.appendChild(el('b', '', S.big(h.rate) + ' a second')); c.appendChild(el('small', '', h.how === 'm' ? 'measured' : 'calculated: ' + h.from)); b.appendChild(c); box.appendChild(b);
		});
	}
	(function () { var s = $('pws-src'), a = el('a', '', S.SOURCE.name); a.href = S.SOURCE.url; a.target = '_blank'; a.rel = 'noopener'; s.appendChild(document.createTextNode('Source: ')); s.appendChild(a); s.appendChild(document.createTextNode(', published ' + S.SOURCE.date + ' (Hashcat v6.2.6-851). Newer cards will be faster. The bars are not on an even scale: each step is ten times more.')); })();

	/* ---------- maker ---------- */
	var made = null;
	function make() {
		made = st.mode === 'words' ? S.passphrase({ words: +$('pws-nw').value, sep: $('pws-sep').value, caps: $('pws-cap').checked, digit: $('pws-dig').checked })
			: S.randomPw({ length: +$('pws-nc').value, l: $('pws-l').checked, u: $('pws-u').checked, d: $('pws-d').checked, s: $('pws-s').checked, clear: $('pws-clear').checked });
		$('pws-nw-t').textContent = $('pws-nw').value; $('pws-nc-t').textContent = $('pws-nc').value; $('pws-out').textContent = made.pw;
		var sc = S.score(made.lg + Math.log10(0.5)); $('pws-osay').setAttribute('data-s', sc);
		$('pws-osay').textContent = S.WORDS[sc] + ' · ' + Math.floor(made.bits) + ' bits' + (made.bits >= 128 ? ' · enough for the quantum goal too' : '') + ' · 1,000 graphics cards and a badly stored list (MD5): ' + S.timeText(made.lg + Math.log10(0.5) - Math.log10(S.hash('md5').rate * 1000)).toLowerCase();
	}
	$('pws-mode').onclick = function (e) { var b = e.target.closest('[data-m]'); if (!b) return; st.mode = b.getAttribute('data-m'); each('#pws-mode [data-m]', function (x) { x.setAttribute('aria-pressed', String(x === b)); }); each('.pws-mopts', function (x) { x.hidden = x.getAttribute('data-for') !== st.mode; }); make(); };
	each('.pws-mopts input, .pws-mopts select', function (x) { x.oninput = x.onchange = make; });
	$('pws-new').onclick = make;
	$('pws-use').onclick = function () { setShow(true); setPw(made.pw, made); toTest(); };
	$('pws-copy').onclick = function () {
		(navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(made.pw) : Promise.reject()).then(function () { toast('Copied. Paste it into your password manager.'); }, function () {
			try { var r = document.createRange(); r.selectNodeContents($('pws-out')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); toast(document.execCommand('copy') ? 'Copied. Paste it into your password manager.' : 'It is selected: press Copy on your keyboard'); } catch (e) { toast('It is selected: press Copy on your keyboard'); }
		});
	};

	/* ---------- leaving the page empties it (also when the browser keeps the page for the Back button) ---------- */
	function wipe() { setShow(false); setPw(''); inp.value = ''; made = null; $('pws-out').textContent = ''; }
	window.addEventListener('pagehide', wipe);
	window.addEventListener('pageshow', function (e) { if (e.persisted || inp.value) wipe();
		/* the browser may have put the menus and sliders back as they were: follow them */
		$('pws-cards').oninput(); setHash($('pws-hash').value); $('pws-exq').value = ''; examples(); make(); });

	if (window.MESPanel) [['pws-test', 'pws-vb', 'How strong is it?'], ['pws-make', 'pws-vb2', 'Make a good one'], ['pws-ex', 'pws-vb3', 'Examples'], ['pws-len', 'pws-vb4', 'Length table'], ['pws-q', 'pws-vb5', 'Quantum computers'], ['pws-sp', 'pws-vb6', 'Speeds']].forEach(function (x) { window.MESPanel.add($(x[0]), { bar: $(x[1]), title: x[2] }); });
	$('pws-cards-t').textContent = S.num(st.cards); setHash('md5'); make();
})();
