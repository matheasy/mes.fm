/* MES Things I Use (mes.fm/things-i-use).
   THE DATA TABLE: edit PRODUCTS below. Each product:
     id    short name, used as #id link
     name  what it is
     cat   category (chips are made from these)
     ic    emoji shown until a picture exists
     img   optional picture path, e.g. "/things-i-use/img/socks.jpg"
     note  why I use it (my own words)
     q     words for the Amazon search link (used when ca / us are empty)
     ca    optional exact Amazon.ca product link (paste the SiteStripe link here)
     us    optional exact Amazon.com product link
     mes   optional [label, link] to a mes.fm page about it
   TAG.ca / TAG.us = the Associates tracking ids (e.g. "mesfm-20"). Once set, every link carries
   them, including the search links, so the page earns even before exact links are pasted. */
(function () {
	"use strict";
	var TAG = { ca: "mes01b-20", us: "" };
	var PRODUCTS = [
		{ id: "toe-socks", name: "Azarxis toe socks (five-finger)", cat: "Clothes", ic: "🧦",
		  note: "Each toe gets its own pocket, so the toes spread out and don't rub. Thin, breathable cotton.",
		  q: "azarxis toe socks", ca: "https://www.amazon.ca/dp/B0F8MSMRN1" },
		{ id: "barefoot-shoes", name: "Barefoot five-toed trail shoes", cat: "Clothes", ic: "👟",
		  note: "The shoe version of the toe socks: every toe gets its own pocket and the sole is thin, so the feet move more naturally.",
		  q: "barefoot five toed shoes", ca: "https://www.amazon.ca/dp/B0F94MTDS5" },
		{ id: "cocoa", name: "Viva Naturals organic cacao powder", cat: "Food", ic: "🍫",
		  note: "Unsweetened cacao for drinks and smoothies, so I choose how sweet it gets. I keep buying it again.",
		  q: "viva naturals organic cacao powder", ca: "https://www.amazon.ca/dp/B00P6TUO5G" },
		{ id: "pur-gum", name: "PUR xylitol chewing gum", cat: "Food", ic: "🍬",
		  note: "Sugar-free gum sweetened only with xylitol, no aspartame. Chocolate mint is my favourite.",
		  q: "pur gum xylitol", ca: "https://www.amazon.ca/dp/B01CU5ZJP8" },
		{ id: "hemp-protein", name: "Manitoba Harvest Hemp Yeah! protein + fibre powder", cat: "Food", ic: "🌿",
		  note: "Unsweetened hemp protein that blends into smoothies with the cacao.",
		  q: "manitoba harvest hemp yeah protein fibre", ca: "https://www.amazon.ca/dp/B00FDQO8P4" },
		{ id: "gnome-gyroscope", name: "Gnome 7500 rpm super precision gyroscope", cat: "Science", ic: "🌀",
		  note: "A fast precision gyroscope with gimbals: great for seeing precession and nutation with your own hands, like in the MES Experiments videos.",
		  q: "gnome 7500 rpm super precision gyroscope", ca: "https://www.amazon.ca/dp/B01N4B2L75", mes: ["MES Experiments", "/experiments"] },
		{ id: "tedco-gyroscope", name: "Tedco precision gyroscope", cat: "Science", ic: "🌀",
		  note: "The classic pull-string gyroscope. Cheap, tough and good for first experiments.",
		  q: "tedco precision gyroscope", ca: "https://www.amazon.ca/dp/B000FGIWHM", mes: ["Gyroscope Simulator", "/gyroscope-simulator"] },
		{ id: "tachometer", name: "Ehdis laser photo tachometer", cat: "Science", ic: "⏱️",
		  note: "Measures how fast something spins without touching it (a strip of reflective tape and a laser). Handy for timing gyroscopes and motors in experiments.",
		  q: "laser photo tachometer non contact rpm", ca: "https://www.amazon.ca/dp/B071KC19H2" },
		{ id: "neodymium-magnets", name: "DIYMAG N52 neodymium disc magnets (40 x 20 mm)", cat: "Science", ic: "🧲",
		  note: "Very strong magnets for magnetic field experiments. Careful: they snap together hard and can pinch.",
		  q: "n52 neodymium disc magnet 40x20", ca: "https://www.amazon.ca/dp/B07B8PRB83", mes: ["Magnetic Isopotentials", "/magnetic-isopotentials"] },
		{ id: "multimeter", name: "Digital multimeter", cat: "Science", ic: "🔌",
		  note: "Volts, amps, resistance and diode checks: the first tool to reach for when wiring, testing batteries or checking a circuit.",
		  q: "digital multimeter ohm volt amp", ca: "https://www.amazon.ca/dp/B08VD9TWGM", mes: ["Home Wiring Simulator", "/home-wiring"] },
		{ id: "emf-meter", name: "all-sun 3-in-1 EMF meter", cat: "Science", ic: "📡",
		  note: "Reads electric and magnetic fields plus temperature. Fun for finding fields around wiring, magnets and electronics.",
		  q: "all-sun emf meter 3 in 1", ca: "https://www.amazon.ca/dp/B013LB9UUA", mes: ["Electromagnetic Fields Simulator", "/electromagnetic-fields-simulator"] },
		{ id: "atwood-machine", name: "EISCO Atwood machine kit", cat: "Science", ic: "⚖️",
		  note: "Two masses on a pulley: a classic way to see Newton's second law and measure gravity at home or in class.",
		  q: "eisco atwood machine", ca: "https://www.amazon.ca/dp/B07MZFJGDG" },
		{ id: "bedini-motor", name: "Bedini brushless motor model (24 V)", cat: "Science", ic: "⚙️",
		  note: "A small working Bedini-style pulse motor: magnets on a wheel driven by a coil. Good for seeing how the circuit switches and for free-energy experiments.",
		  q: "bedini motor model", ca: "https://www.amazon.ca/dp/B0D1LNG31G", mes: ["MES Free Energy", "/free-energy"] },
		{ id: "levitation-pen", name: "Qiyun magnetic levitation pen kit", cat: "Science", ic: "🖊️",
		  note: "A pen that floats between magnets, spinning on one point. A simple build that shows magnetic levitation and stability.",
		  q: "magnetic levitation pen kit", ca: "https://www.amazon.ca/dp/B075ZRYK3B" },
		{ id: "ferrofluid", name: "Ferrofluid (30 ml bottle)", cat: "Science", ic: "⚫",
		  note: "Magnetic liquid that spikes and flows along field lines near a magnet. It is also what is inside a ferrocell. Messy: it stains.",
		  q: "ferrofluid 30ml", ca: "https://www.amazon.ca/dp/B01J7EIM0Y", mes: ["Ferrocell", "/ferrocell-specular-reflection"] },
		{ id: "magnet-wire", name: "Remington 28 AWG enamelled magnet wire", cat: "Science", ic: "🧵",
		  note: "Thin enamelled copper wire for winding coils, electromagnets and small motors.",
		  q: "28 awg magnet wire enameled copper", ca: "https://www.amazon.ca/dp/B00I53B2TC" },
		{ id: "soldering-iron", name: "GNI 150 W adjustable soldering iron kit", cat: "Science", ic: "🔥",
		  note: "Temperature-controlled soldering iron with tips and stand: for joining wires and fixing the electronics in experiments.",
		  q: "adjustable temperature soldering iron kit", ca: "https://www.amazon.ca/dp/B0DJ8C5TJP" },
		{ id: "prism", name: "Neewer 10 cm glass prism", cat: "Science", ic: "🔺",
		  note: "Splits white light into a rainbow: the easiest way to show refraction and the light spectrum.",
		  q: "glass triangular prism 10cm", ca: "https://www.amazon.ca/dp/B0097JXZXO", mes: ["Light in a Medium Simulator", "/light-in-a-medium"] },
		{ id: "planetarium-model", name: "Qiyun 3D solar system planetarium model", cat: "Science", ic: "🪐",
		  note: "A build-it-yourself model of the Sun and planets for kids and classrooms.",
		  q: "solar system planetarium model kit", ca: "https://www.amazon.ca/dp/B071WBLBWD", mes: ["Solar System Today", "/solar-system-today"] },
		{ id: "wdttg-book", name: "Where Did the Towers Go? by Dr. Judy Wood", cat: "Books", ic: "📕",
		  note: "The evidence book on what happened to the World Trade Center on 9/11: hundreds of photos and the case for directed free-energy technology.",
		  q: "where did the towers go judy wood", ca: "https://www.amazon.ca/dp/0615412564", mes: ["MES 9/11 Truth", "/911"] },
		{ id: "hutchison-files", name: "Mindbending: The Hutchison Files, 1981 to 1995", cat: "Books", ic: "📘",
		  note: "John Hutchison's lab notes and history of the Hutchison Effect: levitation, metal bending and the strange results of his apparatus.",
		  q: "mindbending the hutchison files", ca: "https://www.amazon.ca/dp/1935023535", mes: ["Hutchison Effect", "/hutchison"] },
		{ id: "spinning-top-book", name: "The Law of Inverse: Novel Spinning Top Physics", cat: "Books", ic: "📙",
		  note: "A book on spinning tops and gyroscope physics, for anyone into the gyroscope experiments.",
		  q: "the law of inverse novel spinning top physics", ca: "https://www.amazon.ca/dp/B0881TSYLT", mes: ["Gyroscope Simulator", "/gyroscope-simulator"] },
		{ id: "meditations", name: "Meditations by Marcus Aurelius (Gregory Hays translation)", cat: "Books", ic: "📓",
		  note: "Short notes a Roman emperor wrote to himself on staying calm and doing what is right. Easy to read a page at a time.",
		  q: "meditations marcus aurelius hays", ca: "https://www.amazon.ca/dp/0812968255" },
		{ id: "cold-fusion-book", name: "Discover Cold Fusion", cat: "Books", ic: "📗",
		  note: "An introduction to cold fusion / LENR: its history and the experiments behind it.",
		  q: "discover cold fusion", ca: "https://www.amazon.ca/dp/B08YBYB7LK", mes: ["Cold Fusion / LENR", "/cold-fusion-lenr"] },
		{ id: "ferrocell", name: "Ferrocell", cat: "Science", ic: "🔘",
		  note: "A thin layer of ferrofluid between two glass plates: with a light behind it, a magnet underneath draws its field lines as rings and patterns.",
		  q: "ferrocell", mes: ["Ferrocell page", "/ferrocell-specular-reflection"] },
		{ id: "balancing-bird", name: "Kasstino balancing bird", cat: "Science", ic: "🐦",
		  note: "Balances on its beak on a fingertip: the weights in the wing tips put the centre of mass below the point it rests on.",
		  q: "balancing bird toy", ca: "https://www.amazon.ca/dp/B01FF4X10G" },
		{ id: "kinetic-weightlifter", name: "Kocome kinetic weightlifter desk toy", cat: "Science", ic: "🏋️",
		  note: "A perpetual-motion-looking desk toy: a little weightlifter that keeps rocking for a long time. A fun way to talk about energy and friction.",
		  q: "kinetic weightlifter desk toy", ca: "https://www.amazon.ca/dp/B01N0ZB0F4" },
		{ id: "magnifier", name: "10x handheld magnifying glass", cat: "Science", ic: "🔍",
		  note: "For looking closely at small parts, coils and fine print.",
		  q: "10x handheld magnifier", ca: "https://www.amazon.ca/dp/B00E1YTGW4" },
		{ id: "screwdriver-set", name: "60-in-1 precision screwdriver set", cat: "Science", ic: "🪛",
		  note: "Tiny magnetic bits for opening electronics, toys and gadgets.",
		  q: "60 in 1 precision screwdriver set", ca: "https://www.amazon.ca/dp/B06XHWL4SK" },
		{ id: "curved-monitor", name: "Samsung 49\" Odyssey G9 curved monitor", cat: "Desk", ic: "🖥️",
		  note: "A super-wide curved screen: room for the video editor, the browser and notes side by side. It is why every mes.fm tool has a Fill window button.",
		  q: "samsung odyssey g9 49", ca: "https://www.amazon.ca/dp/B0CPRL8Z8F" },
		{ id: "standing-desk", name: "Treesland electric standing desk (150 x 60 cm)", cat: "Desk", ic: "🧍",
		  note: "Electric sit-stand desk. I switch between sitting and standing during long editing and livestream days.",
		  q: "treesland electric standing desk", ca: "https://www.amazon.ca/dp/B0D7QBQ1B3" },
		{ id: "standing-mat", name: "PrimeCables anti-fatigue standing mat", cat: "Desk", ic: "🟫",
		  note: "Goes under the standing desk: a cushioned, non-slip mat that makes long standing stretches easier on the feet.",
		  q: "primecables anti-fatigue standing mat", ca: "https://www.amazon.ca/dp/B075CDM3MH" },
		{ id: "keyboard-tray", name: "ERGOMAKER under-desk keyboard tray (65 x 30 cm)", cat: "Desk", ic: "⌨️",
		  note: "Slides out from under the desk so the keyboard and mouse sit lower and the desk top stays free for papers and gear.",
		  q: "ergomaker keyboard tray under desk", ca: "https://www.amazon.ca/dp/B0CQP1ZRQX" },
		{ id: "mic-boom-arm", name: "Aveek overhead mic boom arm", cat: "Desk", ic: "🎙️",
		  note: "Holds the microphone above the desk for livestreams and voice-overs, then swings out of the way. Clamps on the desk, fits 3/8\" and 5/8\" mics.",
		  q: "aveek overhead mic boom arm", ca: "https://www.amazon.ca/dp/B0C5LLP8YF", mes: ["MES Livestreams", "/livestreams"] },
		{ id: "recording-shield", name: "Pyle microphone isolation shield", cat: "Desk", ic: "🔇",
		  note: "A foam booth round the mic that cuts room echo, so voice-overs sound closer and cleaner.",
		  q: "pyle microphone isolation shield", ca: "https://www.amazon.ca/dp/B0117DB5TI" },
		{ id: "lavalier-mic", name: "Mini lavalier clip-on microphone", cat: "Desk", ic: "🎤",
		  note: "Clips to the shirt for recording away from the desk, like the experiment videos.",
		  q: "mini lavalier microphone", ca: "https://www.amazon.ca/dp/B09RW7LL7Z" },
		{ id: "exercise-ball", name: "Trideer exercise ball (yoga ball chair)", cat: "Fitness", ic: "🏐",
		  note: "Thick anti-burst ball for stretching and workouts, or to sit on at the desk for a change.",
		  q: "trideer exercise ball", ca: "https://www.amazon.ca/dp/B07DK9QZV9" },
		{ id: "yoga-mat", name: "REEHUT extra thick yoga mat (1/2 inch)", cat: "Fitness", ic: "🧘",
		  note: "Thick, soft mat for stretching and floor exercises.",
		  q: "reehut extra thick yoga mat", ca: "https://www.amazon.ca/dp/B01CTRKO6Q" },
		{ id: "head-shaver", name: "Mareio wet / dry electric head shaver", cat: "Personal care", ic: "🪒",
		  note: "Rotary head shaver, wet or dry, charges with USB-C and has a travel lock.",
		  q: "mareio electric head shaver", ca: "https://www.amazon.ca/dp/B0HGR1B2SK" }
	];

	var root = document.getElementById("ti");
	if (!root) return;
	var grid = document.getElementById("ti-grid"), chipsEl = document.getElementById("ti-chips"),
		qEl = document.getElementById("ti-q"), noneEl = document.getElementById("ti-none");
	var KEY = "mes-things-i-use:v1", S = {};
	try { S = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { S = {}; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

	function guessStore() {
		var tz = "", lang = (navigator.language || "").toLowerCase();
		try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
		if (/-ca$/.test(lang) || /^America\/(Vancouver|Edmonton|Calgary|Regina|Winnipeg|Toronto|Montreal|Halifax|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit)/.test(tz)) return "ca";
		return "us";
	}
	var store = S.store === "ca" || S.store === "us" ? S.store : guessStore();
	var cat = "All";

	function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function withTag(url, st) {
		var t = TAG[st];
		if (!t) return url;
		try { var u = new URL(url); u.searchParams.set("tag", t); return u.toString(); } catch (e) { return url; }
	}
	function linkFor(p, st) {
		var host = st === "ca" ? "https://www.amazon.ca" : "https://www.amazon.com";
		var url = p[st] || (host + "/s?k=" + encodeURIComponent(p.q || p.name));
		return withTag(url, st);
	}
	function render() {
		var cats = ["All"];
		PRODUCTS.forEach(function (p) { if (cats.indexOf(p.cat) < 0) cats.push(p.cat); });
		chipsEl.innerHTML = cats.map(function (c) {
			return '<button type="button" class="ti-chip" aria-pressed="' + (c === cat) + '" data-cat="' + esc(c) + '">' + esc(c) + "</button>";
		}).join("");
		var words = (qEl.value || "").toLowerCase().split(/\s+/).filter(Boolean);
		var list = PRODUCTS.filter(function (p) {
			if (cat !== "All" && p.cat !== cat) return false;
			var hay = (p.name + " " + p.note + " " + p.cat).toLowerCase();
			return words.every(function (w) { return hay.indexOf(w) >= 0; });
		});
		grid.innerHTML = list.map(function (p) {
			var pic = p.img ? '<img class="ti-img" src="' + esc(p.img) + '" alt="" loading="lazy">' : '<span class="ti-ic" aria-hidden="true">' + p.ic + "</span>";
			var exact = !!p[store];
			return '<article class="ti-card" id="' + esc(p.id) + '">' + pic +
				'<span class="ti-cat">' + esc(p.cat) + '</span><h2 class="ti-name">' + esc(p.name) + '</h2><p class="ti-note">' + esc(p.note) + "</p>" +
				(p.mes ? '<p class="ti-mes"><a href="' + esc(p.mes[1]) + '">' + esc(p.mes[0]) + " &rarr;</a></p>" : "") +
				'<a class="ti-buy" href="' + esc(linkFor(p, store)) + '" target="_blank" rel="sponsored nofollow noopener">' +
				(exact ? "See it on " : "Find it on ") + (store === "ca" ? "Amazon.ca" : "Amazon.com") + "</a></article>";
		}).join("");
		noneEl.hidden = list.length > 0;
		root.querySelectorAll("[data-store]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-store") === store)); });
	}
	chipsEl.addEventListener("click", function (e) { var b = e.target.closest("[data-cat]"); if (b) { cat = b.getAttribute("data-cat"); render(); } });
	root.querySelector(".ti-store").addEventListener("click", function (e) {
		var b = e.target.closest("[data-store]"); if (!b) return;
		store = b.getAttribute("data-store"); S.store = store; save(); render();
	});
	qEl.addEventListener("input", render);
	render();
	if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
	window.MESThingsIUse = { PRODUCTS: PRODUCTS, TAG: TAG, linkFor: linkFor };
})();
