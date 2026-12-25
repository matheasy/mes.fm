/* MES Tools: which of its tools can do something with a text, a picture or any other file. Pure; test: node app-bundles/tools/test-take.mjs */
(function (root) {
	"use strict";
	var L = {
		"define": "Look it up in the dictionary", "translate": "Translate it", "translate:pic": "Read the text in it, or translate it", "pronounce": "Hear how it is said", "speedreader": "Read it aloud or speed read it", "latex": "Show it as a formula", "latex:pic": "Turn the formula in it into LaTeX",
		"domain-lookup": "Who owns this website?", "file-check:url": "Is this link safe?", "file-check": "Is this file safe?", "ping": "Measure the connection to it", "cryptography": "Crack or decode it", "cryptography:file": "Work out its hashes", "fonts": "See it in many fonts", "fonts:file": "Try this font",
		"ai-detector": "Was it written by AI?", "ai-detector:pic": "Was it made by AI?", "exif-viewer": "See its date, camera and place, or remove them", "font-finder": "Which font is this?", "ascii": "Turn it into ASCII art", "parallax": "Move through it in 3D"
	};
	function pick(l) { return l.map(function (k) { return { s: k.split(":")[0], k: k.split(":")[1] || "", t: L[k] }; }); }
	function ext(n) { var m = /\.([a-z0-9]+)$/i.exec(n || ""); return m ? m[1].toLowerCase() : ""; }
	/* a website or a link, else "" ; "e.g." and "3.14" are none */
	function host(t) { var m = /^(?:https?:\/\/)?((?:[a-z0-9\u00a1-\uffff](?:[a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?\.)+[a-z\u00a1-\uffff]{2,})(?::\d+)?(?:[\/?#]\S*)?$/i.exec(t); return m && !/\.(txt|jpg|jpeg|png|pdf|docx?|e|g)$/i.test(m[1]) ? m[1].toLowerCase() : ""; }
	function forText(t) {
		t = String(t || "").trim(); if (!t) return [];
		if (host(t)) return pick(["domain-lookup", "file-check:url", "ping"]);
		var words = t.split(/\s+/).length;
		if (/\\[a-zA-Z]+|\$[^$]+\$|\^\{|_\{/.test(t)) return pick(["latex", "translate", "speedreader"]);
		if (words === 1 && /^[A-Za-z0-9+\/_=-]{16,}$/.test(t) && /[0-9=+\/_]/.test(t)) return pick(["cryptography", "translate"]);
		if (words <= 3 && t.length <= 40 && /^[\p{L}\p{M}'’ -]+$/u.test(t)) return pick(["define", "pronounce", "translate", "fonts"]);
		if (/\p{L}/u.test(t)) return pick(words < 40 ? ["translate", "speedreader", "pronounce", "fonts", "cryptography"] : ["speedreader", "translate", "ai-detector", "cryptography"]);
		return /\d/.test(t) && t.length > 7 ? pick(["cryptography"]) : [];
	}
	function kind(f) {
		var t = f.type || "", e = ext(f.name);
		if (/^image\/(?!svg|vnd)/.test(t) || /^(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/.test(e)) return "pic"; if (/^video\//.test(t) || /^(mp4|mov|m4v|webm|mkv)$/.test(e)) return "video";
		if (t === "application/pdf" || e === "pdf") return "pdf"; if (/^(ttf|otf|woff2?)$/.test(e) || /^font\//.test(t)) return "font"; if (/^(txt|text|md|markdown|html?|csv|srt)$/.test(e) || /^text\/(plain|markdown)/.test(t)) return "text"; return "file";
	}
	function forFiles(l) {
		if (!l.length) return []; var k = l.map(kind), one = k.every(function (x) { return x === k[0]; }) ? k[0] : "file";
		if (one === "pic") return pick(l.length > 1 ? ["translate:pic", "parallax", "file-check"] : ["translate:pic", "ai-detector:pic", "exif-viewer", "font-finder", "ascii", "parallax", "latex:pic", "file-check"]);
		if (l.length > 1) return pick(["file-check"]);
		return pick({ video: ["ai-detector:pic", "ascii", "file-check", "cryptography:file"], pdf: ["translate:pic", "file-check", "cryptography:file"], font: ["fonts:file", "file-check", "cryptography:file"], text: ["speedreader", "ai-detector", "file-check", "cryptography:file"], file: ["file-check", "cryptography:file"] }[one]);
	}
	root.MESTake = { forText: forText, forFiles: forFiles, kind: kind, host: host, labels: L };
})(typeof window === "undefined" ? globalThis : window);
