/* MESChord: the pure part of mes.fm/chords. Spelling, chords, scales, naming, keys, guitar shapes that a hand can play, distances between chords. Needs MESMusic.
   A written note is {l: letter 0 to 6 = C D E F G A B, a: -2 ... 2}. A formula is a list like "1 b3 5 b7". */
(function (g) {
	"use strict";
	var X = {}, MM = g.MESMusic || (typeof require !== "undefined" ? require("../music-kit/lib.js") : null), mod = MM.mod;
	var LET = "CDEFGAB", PCS = [0, 2, 4, 5, 7, 9, 11], ACC = { "-2": "𝄫", "-1": "♭", 0: "", 1: "♯", 2: "𝄪" };
	X.note = function (s) { var m = /^([A-Ga-g])([#♯b♭]{0,2})$/.exec(String(s || "").trim()); if (!m) return null; var a = 0; m[2].split("").forEach(function (c) { a += c === "#" || c === "♯" ? 1 : -1; }); return { l: LET.indexOf(m[1].toUpperCase()), a: a }; };
	X.show = function (n) { return LET[n.l] + ACC[n.a]; }; X.id = function (n) { return LET[n.l] + (n.a > 0 ? "s".repeat(n.a) : "b".repeat(-n.a)); };   // Fs, Bb: for links
	X.fromId = function (s) { var m = /^([A-G])(s{0,2}|b{0,2})$/.exec(s || ""); return m ? { l: LET.indexOf(m[1]), a: m[2][0] === "s" ? m[2].length : -m[2].length } : null; };
	X.pc = function (n) { return mod(PCS[n.l] + n.a, 12); };
	X.ROOTS = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B", "Cb"].map(X.note);
	/* "b3" -> {deg: 3, a: -1, st: 3} */
	X.iv = function (t) { var m = /^([b#]*)(\d+)$/.exec(t), a = 0; m[1].split("").forEach(function (c) { a += c === "#" ? 1 : -1; }); var d = +m[2]; return { deg: d, a: a, st: PCS[(d - 1) % 7] + 12 * Math.floor((d - 1) / 7) + a, t: t }; };
	X.up = function (root, t) { var v = X.iv(t), l = (root.l + v.deg - 1) % 7, want = mod(X.pc(root) + v.st, 12), a = mod(want - PCS[l] + 6, 12) - 6; return a > 2 || a < -2 ? simple(want, a < 0) : { l: l, a: a }; };
	function simple(pc, fl) { return X.note((fl ? MM.FLAT : MM.SHARP)[pc]); } X.simple = simple;
	X.pretty = function (t) { return t.replace(/b/g, "♭").replace(/#/g, "♯"); };
	X.ivName = function (t) { return ({ "1": "root", b2: "minor 2nd", "2": "major 2nd", "#2": "raised 2nd", b3: "minor 3rd", "3": "major 3rd", b4: "lowered 4th", "4": "4th", "#4": "raised 4th", b5: "lowered 5th", "5": "5th", "#5": "raised 5th", b6: "minor 6th", "6": "6th", bb7: "lowered 7th", b7: "minor 7th", "7": "major 7th", b9: "lowered 9th", "9": "9th", "#9": "raised 9th", "11": "11th", "#11": "raised 11th", b13: "lowered 13th", "13": "13th" })[t] || X.pretty(t); };

	/* ---------- chords: [id, symbol, name, formula, group, other ways to write it, in plain words]. ids go into links: never rename one ---------- */
	X.CHORDS = [
		["maj", "", "major", "1 3 5", "Basic", "maj M", "bright and settled"], ["min", "m", "minor", "1 b3 5", "Basic", "min -", "darker, sad or serious"], ["5", "5", "power chord", "1 5", "Basic", "", "strong and neutral, the sound of rock guitar"],
		["dim", "dim", "diminished", "1 b3 b5", "Basic", "° o", "tense, wants to move on"], ["aug", "aug", "augmented", "1 3 #5", "Basic", "+", "dreamy and unsettled"], ["sus4", "sus4", "suspended 4th", "1 4 5", "Basic", "sus", "waits to fall back to major"], ["sus2", "sus2", "suspended 2nd", "1 2 5", "Basic", "", "open and airy"],
		["7", "7", "dominant 7th", "1 3 5 b7", "Seventh", "dom7", "bluesy, pulls to the next chord"], ["maj7", "maj7", "major 7th", "1 3 5 7", "Seventh", "M7 Δ", "soft and jazzy"], ["m7", "m7", "minor 7th", "1 b3 5 b7", "Seventh", "min7 -7", "mellow"], ["mMaj7", "m(maj7)", "minor major 7th", "1 b3 5 7", "Seventh", "mM7", "mysterious, spy film"],
		["m7b5", "m7♭5", "half-diminished 7th", "1 b3 b5 b7", "Seventh", "ø ø7", "sad and searching"], ["dim7", "dim7", "diminished 7th", "1 b3 b5 bb7", "Seventh", "°7 o7", "very tense, silent-film suspense"], ["aug7", "aug7", "augmented 7th", "1 3 #5 b7", "Seventh", "7#5 +7", "sharp and restless"], ["augM7", "maj7♯5", "augmented major 7th", "1 3 #5 7", "Seventh", "+M7", "glassy"],
		["7sus4", "7sus4", "7th suspended 4th", "1 4 5 b7", "Seventh", "", "floating, funk and gospel"], ["7b5", "7♭5", "7th flat 5", "1 3 b5 b7", "Seventh", "", "spicy jazz"],
		["6", "6", "major 6th", "1 3 5 6", "Sixth and added", "M6", "sweet and old-fashioned"], ["m6", "m6", "minor 6th", "1 b3 5 6", "Sixth and added", "min6", "bittersweet"], ["69", "6/9", "6th with 9th", "1 3 5 6 9", "Sixth and added", "6add9", "warm ending chord"], ["add9", "add9", "major with added 9th", "1 3 5 9", "Sixth and added", "add2", "bright with a shimmer"], ["madd9", "m(add9)", "minor with added 9th", "1 b3 5 9", "Sixth and added", "", "tender"], ["add11", "add11", "major with added 11th", "1 3 5 11", "Sixth and added", "add4", "folk ring"],
		["9", "9", "dominant 9th", "1 3 5 b7 9", "Ninth and more", "", "funk"], ["maj9", "maj9", "major 9th", "1 3 5 7 9", "Ninth and more", "M9", "lush"], ["m9", "m9", "minor 9th", "1 b3 5 b7 9", "Ninth and more", "min9", "smooth soul"], ["7b9", "7♭9", "7th flat 9", "1 3 5 b7 b9", "Ninth and more", "", "dramatic pull"], ["7s9", "7♯9", "7th sharp 9", "1 3 5 b7 #9", "Ninth and more", "", "the Hendrix chord"], ["9sus4", "9sus4", "9th suspended 4th", "1 4 5 b7 9", "Ninth and more", "", "wide open"],
		["11", "11", "dominant 11th", "1 3 5 b7 9 11", "Ninth and more", "", "dense"], ["m11", "m11", "minor 11th", "1 b3 5 b7 9 11", "Ninth and more", "min11", "deep and calm"], ["maj7s11", "maj7♯11", "major 7th sharp 11", "1 3 5 7 #11", "Ninth and more", "", "film magic"], ["7s11", "7♯11", "7th sharp 11", "1 3 5 b7 #11", "Ninth and more", "", "cartoon and jazz"], ["13", "13", "dominant 13th", "1 3 5 b7 9 13", "Ninth and more", "", "rich big-band sound"], ["maj13", "maj13", "major 13th", "1 3 5 7 9 13", "Ninth and more", "", "very full"], ["m13", "m13", "minor 13th", "1 b3 5 b7 9 13", "Ninth and more", "", "very full and dark"], ["7b13", "7♭13", "7th flat 13", "1 3 5 b7 b13", "Ninth and more", "", "dark pull"]
	].map(function (c) { return { id: c[0], sym: c[1], name: c[2], f: c[3].split(" "), group: c[4], alt: c[5], say: c[6] }; });
	/* ---------- scales ---------- */
	X.SCALES = [
		["major", "Major", "1 2 3 4 5 6 7", "Common", "Ionian, do re mi", "happy, clear"], ["minor", "Natural minor", "1 2 b3 4 5 b6 b7", "Common", "Aeolian", "sad, serious"], ["majpent", "Major pentatonic", "1 2 3 5 6", "Common", "five notes", "open, folk and country. No wrong notes"], ["minpent", "Minor pentatonic", "1 b3 4 5 b7", "Common", "five notes", "the rock solo scale"], ["blues", "Blues", "1 b3 4 b5 5 b7", "Common", "minor blues", "gritty"], ["majblues", "Major blues", "1 2 b3 3 5 6", "Common", "", "sweet blues"],
		["harm", "Harmonic minor", "1 2 b3 4 5 b6 7", "Common", "", "minor with a strong pull home"], ["mel", "Melodic minor", "1 2 b3 4 5 6 7", "Common", "jazz minor", "minor that climbs smoothly"], ["chrom", "Chromatic", "1 b2 2 b3 3 4 #4 5 b6 6 b7 7", "Common", "all twelve notes", "every key"],
		["dorian", "Dorian", "1 2 b3 4 5 6 b7", "Modes", "", "minor but hopeful"], ["phrygian", "Phrygian", "1 b2 b3 4 5 b6 b7", "Modes", "", "Spanish, dark"], ["lydian", "Lydian", "1 2 3 #4 5 6 7", "Modes", "", "floating, wonder"], ["mixo", "Mixolydian", "1 2 3 4 5 6 b7", "Modes", "dominant", "major with a rock edge"], ["locrian", "Locrian", "1 b2 b3 4 b5 b6 b7", "Modes", "", "unstable"],
		["phrdom", "Phrygian dominant", "1 b2 3 4 5 b6 b7", "World and colour", "Spanish gypsy, Hijaz, Freygish", "Middle Eastern and flamenco"], ["dharm", "Double harmonic", "1 b2 3 4 5 b6 7", "World and colour", "Byzantine, Arabic", "ornate, surf rock Misirlou"], ["hungmin", "Hungarian minor", "1 2 b3 #4 5 b6 7", "World and colour", "gypsy minor", "dramatic"], ["hungmaj", "Hungarian major", "1 #2 3 #4 5 6 b7", "World and colour", "", "bright and strange"], ["ukrdor", "Ukrainian Dorian", "1 2 b3 #4 5 6 b7", "World and colour", "Romanian minor", "Eastern European"], ["neapmin", "Neapolitan minor", "1 b2 b3 4 5 b6 7", "World and colour", "", "tragic opera"], ["neapmaj", "Neapolitan major", "1 b2 b3 4 5 6 7", "World and colour", "", "shadowy"],
		["hira", "Hirajoshi", "1 2 b3 5 b6", "World and colour", "Japan, koto", "calm and sad"], ["insen", "In Sen", "1 b2 4 5 b7", "World and colour", "Japan", "still"], ["iwato", "Iwato", "1 b2 4 b5 b7", "World and colour", "Japan", "eerie"], ["egypt", "Egyptian", "1 2 4 5 b7", "World and colour", "suspended pentatonic", "neutral"], ["pelog", "Pelog style", "1 b2 b3 5 b6", "World and colour", "Bali, gamelan, close to it on a piano", "bell-like"],
		["lyddom", "Lydian dominant", "1 2 3 #4 5 6 b7", "Jazz", "overtone, acoustic", "bright and bluesy"], ["altered", "Altered", "1 b2 #2 3 b5 b6 b7", "Jazz", "super Locrian", "maximum tension"], ["bebdom", "Bebop dominant", "1 2 3 4 5 6 b7 7", "Jazz", "", "runs that land on the beat"], ["bebmaj", "Bebop major", "1 2 3 4 5 b6 6 7", "Jazz", "", "swinging"], ["whole", "Whole tone", "1 2 3 #4 #5 b7", "Jazz", "", "dream sequence"], ["dimhw", "Diminished, half-whole", "1 b2 #2 3 #4 5 6 b7", "Jazz", "octatonic", "tense and even"], ["dimwh", "Diminished, whole-half", "1 2 b3 4 b5 b6 6 7", "Jazz", "octatonic", "tense and even"], ["augsc", "Augmented", "1 #2 3 5 #5 7", "Jazz", "", "puzzling"]
	].map(function (s) { return { id: s[0], name: s[1], f: s[2].split(" "), group: s[3], alt: s[4], say: s[5] }; });
	var byC = {}, byS = {}; X.CHORDS.forEach(function (c) { byC[c.id] = c; c.st = c.f.map(function (t) { return X.iv(t).st; }); c.set = mask(0, c.st); }); X.SCALES.forEach(function (s) { byS[s.id] = s; s.st = s.f.map(function (t) { return X.iv(t).st; }); });
	X.chord = function (id) { return byC[id] || null; }; X.scale = function (id) { return byS[id] || null; };
	function mask(r, st) { var m = 0; st.forEach(function (x) { m |= 1 << mod(r + x, 12); }); return m; } X.mask = mask;
	X.spell = function (root, f) { return f.map(function (t) { return X.up(root, t); }); };
	X.bad = function (notes) { return notes.reduce(function (n, x) { return n + (Math.abs(x.a) > 1 ? 3 : 0) + Math.abs(x.a); }, 0); };
	/* the other name of the same key, when it is easier to write: D♯ major -> E♭ major. null = fine as it is */
	X.easier = function (root, f) { var me = X.bad(X.spell(root, f)), best = null, b = me; X.ROOTS.forEach(function (r) { if (X.pc(r) === X.pc(root) && r.l !== root.l) { var q = X.bad(X.spell(r, f)); if (q < b) { b = q; best = r; } } }); return best && (me - b >= 2) ? best : null; };
	X.root = function (pc, f) { var best = null, b = 1e9; X.ROOTS.forEach(function (r) { if (X.pc(r) !== pc) return; var q = X.bad(X.spell(r, f)) + (r.a < 0 ? 0.1 : 0) + (r.l === 0 && r.a < 0 ? 0.5 : 0); if (q < b) { b = q; best = r; } }); return best; };

	/* ---------- a chord laid out as sound: midi list from the root up, inversion 0, 1, 2 ... ---------- */
	X.voice = function (root, chord, base, inv) { var pc = X.pc(root), b = base + mod(pc - base, 12), a = chord.st.map(function (s) { return b + s; }).sort(function (p, q) { return p - q; }), i; for (i = 0; i < (inv || 0) % a.length; i++) { var x = a.shift(); while (x <= a[a.length - 1]) x += 12; a.push(x); } return a; };
	/* smooth voice leading: 3 to 5 notes near `prev`, bass root added below */
	X.lead = function (pcs, prev, mid) { var best = null, bc = 1e9, n = pcs.length, c = mid || 64; for (var lo = c - 12; lo <= c + 3; lo++) for (var i = 0; i < n; i++) { if (mod(lo, 12) !== pcs[i]) continue; var v = pcs.map(function (p) { return lo + mod(p - lo, 12); }).sort(function (p, q) { return p - q; }), cost = Math.abs(v.reduce(function (p, q) { return p + q; }, 0) / n - c) * 0.4; if (prev) v.forEach(function (x) { cost += Math.min.apply(null, prev.map(function (y) { return Math.abs(x - y); })); }); for (var k = 1; k < n; k++) if (v[k] - v[k - 1] === 1) cost += 1.5; if (cost < bc) { bc = cost; best = v; } } return best; };

	/* ---------- which chord is this? midis (or pitch classes with the lowest first) -> ranked names ----------
	   keyFlats: true / false / null (no key). Each: {root, chord, bass | null, inv, miss: "5" | null, text, score} */
	X.identify = function (midis, keyFlats) {
		var ms = midis.slice().sort(function (p, q) { return p - q; }), bass = mod(ms[0], 12), have = mask(0, ms), n = bits(have), out = []; if (n < 2) return out;
		for (var r = 0; r < 12; r++) if (have >> r & 1) X.CHORDS.forEach(function (c, ci) {
			var full = mask(r, c.st), miss = null; if (full !== have) { if (c.id === "5" || c.st.length < 4 && n < 3 || !(c.f.indexOf("5") >= 0) || (full & ~(1 << mod(r + 7, 12))) !== have) return; miss = "5"; }
			var inv = r === bass ? 0 : c.st.map(function (s) { return mod(r + s, 12); }).indexOf(bass), score = (miss ? 6 : 0) + (inv ? 3.2 : 0) + (c.st.length - 3) * 0.5 + ci * 0.06; if (inv && c.group === "Basic") score -= 1; if (inv && /^(6|m6|sus2|sus4|69|add11|7sus4)$/.test(c.id)) score += 2; if (c.id === "aug" || c.id === "dim7") score += inv ? 2 : -1;
			var fl = keyFlats, rt = fl == null ? X.root(r, c.f) : simple(r, fl); if (fl != null && X.bad(X.spell(rt, c.f)) > 5) rt = X.root(r, c.f); var bs = inv ? X.spell(rt, c.f)[inv] : null;
			var plain = inv > 0 && { add9: ['9', 'maj'], madd9: ['9', 'min'], add11: ['11', 'maj'] }[c.id]; if (plain && c.f[inv] === plain[0]) { c = byC[plain[1]]; inv = 0; score -= 1; }   // D under C E G is written C/D
			out.push({ root: rt, chord: c, bass: bs, inv: Math.max(0, inv), miss: miss, text: X.name(rt, c, bs), score: score });
		});
		return out.sort(function (p, q) { return p.score - q.score; });
	};
	/* the notes above a foreign bass: C over B♭ and so on, when nothing else fits */
	X.slash = function (midis, keyFlats) { var ms = midis.slice().sort(function (p, q) { return p - q; }), b = mod(ms[0], 12), rest = ms.filter(function (m) { return mod(m, 12) !== b; }); if (bits(mask(0, rest)) < 3) return null; var l = X.identify(rest, keyFlats).filter(function (x) { return !x.miss && x.chord.st.length <= 4; })[0]; if (!l) return null; var bn = simple(b, keyFlats == null ? l.root.a < 0 || X.pc(l.root) === 5 || X.bad(X.spell(l.root, l.chord.f)) && X.spell(l.root, l.chord.f).some(function (x) { return x.a < 0; }) : keyFlats); return { root: l.root, chord: l.chord, bass: bn, inv: 0, miss: null, text: X.name(l.root, l.chord, bn), score: 9 }; };
	X.name = function (root, chord, bass) { return X.show(root) + chord.sym + (bass ? "/" + X.show(bass) : ""); };
	X.INTERVALS = ["same note", "minor 2nd (half step)", "major 2nd (whole step)", "minor 3rd", "major 3rd", "perfect 4th", "tritone", "perfect 5th", "minor 6th", "major 6th", "minor 7th", "major 7th", "octave"];
	function bits(m) { var n = 0; while (m) { n += m & 1; m >>= 1; } return n; } X.bits = bits;
	/* scales that hold all these notes, with the given root or any; fewest extra notes first */
	X.scalesWith = function (pcs, root) { var have = mask(0, pcs), o = []; for (var r = 0; r < 12; r++) { if (root != null && r !== root) continue; X.SCALES.forEach(function (s, i) { if (s.id === "chrom") return; var m = mask(r, s.st); if ((have & ~m) === 0) o.push({ root: X.root(r, s.f), scale: s, extra: bits(m) - bits(have), i: i }); }); } return o.sort(function (p, q) { return p.i - q.i || p.extra - q.extra; }); };

	/* ---------- keys ---------- */
	var ROM = ["I", "II", "III", "IV", "V", "VI", "VII"], MAJ = PCS;
	/* chords built on each note of a 7-note scale by taking every second note. size 3 or 4 */
	X.degrees = function (root, scale, size) {
		if (scale.st.length !== 7) return []; var ns = X.spell(root, scale.f), minor = scale.st[2] === 3 && scale.st[1] === 2 && scale.st[3] === 5 && scale.st[4] === 7;
		return ns.map(function (r, i) {
			var st = []; for (var k = 0; k < size; k++) { var j = i + 2 * k; st.push(scale.st[j % 7] + 12 * Math.floor(j / 7) - scale.st[i]); } var ch = X.CHORDS.filter(function (c) { return c.st.length === size && c.st.every(function (x, q) { return x === st[q]; }); })[0];
			if (!ch) return null; return { i: i, root: r, chord: ch, roman: X.roman(scale.f[i], ch, minor && scale.f[i][0] === "b"), text: X.name(r, ch) };
		}).filter(Boolean);
	};
	X.roman = function (deg, ch, plain) { var v = X.iv(deg), low = ch.f.indexOf("b3") >= 0, s = ROM[(v.deg - 1) % 7]; if (low) s = s.toLowerCase(); var tail = { maj: "", min: "", dim: "°", aug: "+", "7": "7", maj7: "maj7", m7: "7", mMaj7: "maj7", m7b5: "ø7", dim7: "°7", augM7: "+maj7", aug7: "+7", "7b5": "7♭5" }[ch.id]; if (tail === undefined) tail = ch.sym.replace(/^m(?!aj)/, ""); return (plain ? "" : v.a < 0 ? "♭".repeat(-v.a) : "♯".repeat(v.a)) + s + tail; };
	/* every known chord whose notes are all in the scale: [{root, chord}] */
	X.fits = function (root, scale) { var m = mask(X.pc(root), scale.st), o = [], ns = X.spell(root, scale.f); ns.forEach(function (r) { X.CHORDS.forEach(function (c) { if ((mask(X.pc(r), c.st) & ~m) === 0) o.push({ root: r, chord: c, text: X.name(r, c) }); }); }); return o; };
	/* keys (major, natural minor, harmonic minor) that hold every one of the chords; [{root, chord}] in, best first */
	X.keysFor = function (list) {
		var o = []; if (!list.length) return o; for (var r = 0; r < 12; r++) ["major", "minor", "harm"].forEach(function (id, k) { var s = byS[id], m = mask(r, s.st), hit = 0, home = 0; list.forEach(function (c, i) { if ((mask(X.pc(c.root), c.chord.st) & ~m) === 0) hit++; if (X.pc(c.root) === r && (c.chord.f.indexOf("b3") >= 0) === (k > 0)) home += i === 0 || i === list.length - 1 ? 1 : 0.4; }); o.push({ root: X.root(r, s.f), scale: s, hit: hit, score: hit * 3 + home - k * 0.35 }); });
		return o.sort(function (p, q) { return q.score - p.score; }).filter(function (x, i, a) { return x.hit === a[0].hit; });
	};
	/* sharps (+) or flats (-) of a major key or its relative minor */
	X.signature = function (root, minor) { var n = X.spell(root, byS[minor ? "minor" : "major"].f); return n.reduce(function (p, q) { return p + q.a; }, 0); };
	X.FIFTHS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"].map(X.note); X.FMIN = ["A", "E", "B", "F#", "C#", "G#", "D#", "Bb", "F", "C", "G", "D"].map(X.note);

	/* progressions by degree. q = a chord id that replaces the one from the scale */
	X.PROGS = [
		{ id: "pop", m: 0, name: "Pop hit", d: "1 5 6 4", say: "hundreds of chart songs" }, { id: "fifties", m: 0, name: "Fifties", d: "1 6 4 5", say: "doo-wop" }, { id: "three", m: 0, name: "Three chords", d: "1 4 5 1", say: "folk, rock and country" }, { id: "sad", m: 0, name: "Pop, starting sad", d: "6 4 1 5", say: "the same four, another start" }, { id: "jazz", m: 0, name: "Jazz ending", d: "2:m7 5:7 1:maj7", say: "ii V I, in most jazz tunes" }, { id: "canon", m: 0, name: "Canon", d: "1 5 6 3 4 1 4 5", say: "Pachelbel and many ballads" }, { id: "blues12", m: 0, name: "12-bar blues", d: "1:7 1:7 1:7 1:7 4:7 4:7 1:7 1:7 5:7 4:7 1:7 5:7", say: "one chord per bar" }, { id: "royal", m: 0, name: "Royal road", d: "4:maj7 5:7 3:m7 6", say: "Japanese pop and anime" }, { id: "circle", m: 0, name: "Round the circle", d: "1:maj7 4:maj7 7:m7b5 3:m7 6:m7 2:m7 5:7 1:maj7", say: "each root a fifth down" }, { id: "rock", m: 0, name: "Rock", d: "1 b7:maj 4 1", say: "borrows ♭VII" },
		{ id: "epic", m: 1, name: "Epic", d: "1 6 3 7", say: "film music and rock" }, { id: "anda", m: 1, name: "Andalusian", d: "1 7 6 5:maj", say: "flamenco, step by step down" }, { id: "minpop", m: 1, name: "Minor pop", d: "1 4 7 3", say: "bittersweet" }, { id: "min25", m: 1, name: "Minor jazz ending", d: "2:m7b5 5:7 1:m7", say: "ii V i" }, { id: "minthree", m: 1, name: "Three minor chords", d: "1 4 5:maj 1", say: "tango and folk" }, { id: "minblues", m: 1, name: "Minor blues", d: "1:m7 1:m7 1:m7 1:m7 4:m7 4:m7 1:m7 1:m7 6:7 5:7 1:m7 5:7", say: "one chord per bar" }
	];
	X.prog = function (root, p) { var s = byS[p.m ? "minor" : "major"], dg = X.degrees(root, s, 3); return p.d.split(" ").map(function (t) { var q = t.split(":"), m = /^(b?)(\d)$/.exec(q[0]), i = +m[2] - 1, b = dg[i], c = q[1] ? byC[q[1]] : b.chord, r = m[1] ? X.up(root, "b" + m[2]) : b.root; return { root: r, chord: c, text: X.name(r, c), roman: X.roman(m[1] ? "b" + m[2] : s.f[i], c, !m[1] && s.f[i][0] === "b") }; }); };

	/* ---------- how far apart are two chords? The fingers' total way in half steps, taking the shortest way for each note ---------- */
	X.move = function (a, b) {   // a, b = pitch class lists. {cost, moves: [[from, to, steps]]}; extra notes double the nearest one
		var A = a, B = b, sw = false; if (A.length > B.length) { A = b; B = a; sw = true; } var best = null, n = B.length;
		(function rec(i, used, cost, mv) { if (best && cost >= best.cost) return; if (i === n) { if (used === (1 << A.length) - 1) best = { cost: cost, moves: mv.slice() }; return; } for (var k = 0; k < A.length; k++) { var d = mod(B[i] - A[k] + 6, 12) - 6; mv.push(sw ? [B[i], A[k], -d] : [A[k], B[i], d]); rec(i + 1, used | 1 << k, cost + Math.abs(d), mv); mv.pop(); } })(0, 0, 0, []); return best;
	};

	/* ---------- shapes on a fretted neck that a hand can play ----------
	   shapes(pcs, {need, bass, tuning, frets}) -> [{f: fret per string (-1 = not played), fing: finger per string (0 none, 1 to 4), barre: {fret, from, to} | null, base, score}]
	   pcs[0] = root; need = notes that must be there; bass = lowest note wanted or null */
	X.shapes = function (pcs, o) {
		var tun = o.tuning, S = tun.length, max = o.frets || 15, all = mask(0, pcs), need = o.need ? mask(0, o.need) : all, out = [], seen = {}, minS = Math.min(S, Math.max(bits(need), S > 4 ? 4 : 3)); if (bits(all) < 3) minS = 2;
		var low = tun.map(function (m, i) { return i; }).sort(function (p, q) { return tun[p] - tun[q]; }), reent = low[0] !== 0;
		for (var base = 1; base <= max - 2; base++) {
			var ch = tun.map(function (m) { var a = [-1]; if (all >> mod(m, 12) & 1) a.push(0); for (var f = base; f <= Math.min(max, base + (base < 5 ? 3 : 4)); f++) if (all >> mod(m + f, 12) & 1) a.push(f); return a; });
			(function rec(s, cur, played, have) {
				if (played + S - s < minS) return; if (s === S) { if ((have & need) === need) test(cur, base); return; }
				for (var i = 0; i < ch[s].length; i++) { var f = ch[s][i]; if (f >= 0) { var st0 = cur.findIndex(function (x) { return x >= 0; }), mu = 0; if (st0 >= 0) for (var q = st0; q < s; q++) if (cur[q] < 0) mu++; if (mu > 1) continue; } cur.push(f); rec(s + 1, cur, played + (f >= 0 ? 1 : 0), f >= 0 ? have | 1 << mod(tun[s] + f, 12) : have); cur.pop(); }
			})(0, [], 0, 0);
		}
		function test(f, base) {
			var k = f.join(); if (seen[k]) return; var fr = f.filter(function (x) { return x > 0; }), lo = fr.length ? Math.min.apply(null, fr) : 0; if (lo > base || (fr.length && lo !== base) || (!fr.length && base > 1)) return; seen[k] = 1;
			var snd = f.map(function (x, i) { return x < 0 ? null : tun[i] + x; }).filter(function (x) { return x != null; }), bs = mod(Math.min.apply(null, snd), 12); if (o.bass != null && bs !== o.bass) return;
			var fg = X.fingers(f); if (!fg) return; var first = f.findIndex(function (x) { return x >= 0; }), last = S - 1; while (f[last] < 0) last--; var inner = 0, gaps = 0, i; for (i = first; i <= last; i++) if (f[i] < 0) inner++; gaps = S - (last - first + 1);
			var open = f.filter(function (x) { return x === 0; }).length, hi = fr.length ? Math.max.apply(null, fr) : 0, miss = bits(all) - bits(mask(0, snd)), dup = 0; for (i = 1; i < S; i++) if (f[i] >= 0 && f[i - 1] >= 0 && tun[i] + f[i] === tun[i - 1] + f[i - 1]) dup++;
			var holes = f.filter(function (x, q) { return x === 0 && f.slice(0, q).some(function (y) { return y > 0; }) && f.slice(q).some(function (y) { return y > 0; }); }).length, two = bits(all) < 3;   // open strings between held ones
			/* small numbers are better: low on the neck, all strings, few fingers, no holes; open strings far from the hand sound odd */
			var sc = lo * 0.75 + (hi - lo) * 0.5 + inner * 4.5 + (two ? Math.abs(last - first - 2) * 2 : (S - 1 - last) * 3.6) + first * (two ? 1.6 : reent ? 3.5 : 1.4) + fg.n * 0.35 + (fg.barre ? 1.6 : 0) + fg.cost + miss * 2.5 + dup * 1.5 + (open && lo > 3 ? 3 : 0) + (lo > 1 && (holes > 1 || (holes && fr.length > 3)) ? 2 : 0) - (open ? 0.6 : 0) + (o.bass == null && bs !== pcs[0] ? 0.4 : 0);
			out.push({ f: f.slice(), fing: fg.fing, barre: fg.barre, base: lo, hi: hi, open: open, miss: miss, notes: snd, score: sc });
		}
		out.sort(function (p, q) { return p.score - q.score; });
		/* drop a shape that is another one with a string left out at the same place */
		o.pcs2 = bits(all) < 3; var keep = []; out.forEach(function (s) { if (o.pcs2 || !keep.some(function (k) { return k.f.every(function (x, i) { return x === s.f[i] || s.f[i] < 0; }); })) keep.push(s); }); return keep;
	};
	/* which finger goes where, or null when no hand can do it. Lower fret = lower finger; on one fret the finger nearer the thumb string comes first; finger 1 may lie flat */
	X.fingers = function (f) {
		var S = f.length, pos = []; f.forEach(function (x, i) { if (x > 0) pos.push([x, i]); }); pos.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; }); if (!pos.length) return { fing: f.map(function () { return 0; }), barre: null, n: 0, cost: 0 };
		var lo = pos[0][0], best = null, same = pos.filter(function (p) { return p[0] === lo; }); function far(fr) { return fr < 5 ? 0 : fr < 9 ? 1 : 2; }
		function fit(rest, first, barre) {   // rest gets fingers from `first` on
			var k = rest.length, av = 5 - first; if (k > av) return; (function rec(i, fn, used) {
				if (i === k) { var c = 0, w = barre ? [[lo, 1]] : [], j; rest.forEach(function (p, q) { w.push([p[0], used[q], p[1]]); }); for (j = 1; j < w.length; j++) { var df = w[j][0] - w[j - 1][0], dn = w[j][1] - w[j - 1][1]; if (df > dn + (dn === 1 && w[j - 1][1] > 1 ? (far(lo) ? 1 : 0) : 1)) return; if (df < dn && df > 0) c += 0.15 * (dn - df); if (df > dn) c += 0.9 * (df - dn); if (df === 0 && w[j - 1][2] != null) { if (dn > 1) c += 0.3; if (Math.abs(w[j][2] - w[j - 1][2]) > 3) c += 1; } } var span = w[w.length - 1][0] - w[0][0]; if (span > 3 + (lo >= 5 ? 1 : 0) || (span > 3 && lo < 5)) return; if (span === 3) c += lo < 4 ? 1 : 0.5; if (span > 3) c += 2.2; if (rest.filter(function (p) { return p[0] === rest[0][0]; }).length > 3) return; if (used[0] === 2 && !barre) c += 0.2;
					if (!best || c + (barre ? 0.8 : 0) < best.cost) { var fg = f.map(function () { return 0; }); if (barre) same.forEach(function (p) { fg[p[1]] = 1; }); rest.forEach(function (p, q) { fg[p[1]] = used[q]; }); best = { fing: fg, barre: barre, n: k + (barre ? 1 : 0), cost: c + (barre ? 0.8 : 0) }; } return; }
				for (var x = fn; x <= 4 - (k - i - 1); x++) { used.push(x); rec(i + 1, x + 1, used); used.pop(); }
			})(0, first, []);
		}
		fit(pos, 1, null);
		/* flat first finger: from the lowest-numbered string it holds to the last one; everything under it must be at or above that fret */
		if (same.length >= 2) { var a = same[0][1], b = same[same.length - 1][1], ok = true; for (var i = a; i <= b; i++) if (f[i] < lo && f[i] !== -1) ok = false; for (i = b + 1; i < S; i++) if (f[i] === 0) ok = false;   /* the flat finger comes from the thin-string side, so nothing beyond it can ring open */ if (ok) fit(pos.filter(function (p) { return p[0] > lo; }), 2, { fret: lo, from: a, to: b }); } return best;
	};
	/* shapes for a chord: leaves out the 5th (and the 9th under 11 / 13) when a neck has too few strings; root in the bass unless another bass is asked for */
	X.chordShapes = function (root, chord, tuning, o) {
		o = o || {}; var r = X.pc(root), pcs = chord.st.map(function (s) { return mod(r + s, 12); }), need = pcs.slice(), S = tuning.length; if (chord.st.length > 3) { var i5 = chord.f.indexOf("5"); if (i5 >= 0) need.splice(i5, 1); } if (chord.st.length > 5) need = need.filter(function (p) { var t = chord.f[pcs.indexOf(p)]; return !(t === "9" && chord.f.length > 5) && !(t === "11" && chord.id === "13"); }); if (S < 5 && need.length > S) need = need.filter(function (p) { return p !== r; }).slice(-S);
		var reent = tuning[0] !== Math.min.apply(null, tuning) || S < 5; return X.shapes(pcs, { tuning: tuning, need: need, bass: o.bass != null ? o.bass : reent ? null : r, frets: o.frets || 15 });
	};
	g.MESChord = X; if (typeof module !== "undefined" && module.exports) module.exports = X;
})(typeof window !== "undefined" ? window : globalThis);
