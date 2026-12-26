/* MES Bubble Burst: the "Ink on paper" look. Everything here is drawn by code: flat print colours, a wobbly pen line, no gloss.
   ICON = the power-ups and the special bubbles as small SVG drawings; wobble() = a pen circle; paper() = the page behind the board. */
(function () {
	"use strict";
	var K = "#2b2622", P = "#f6eedd";
	function svg(body) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128" fill="none" stroke="' + K + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">' + body + "</svg>"; }
	var ICON = {
		dye: svg('<path fill="' + P + '" d="M25 8h14v13l13 24c4 7-1 13-8 13H20c-7 0-12-6-8-13l13-24z"/><path stroke="none" fill="#d8493c" d="M20 38c8-4 15 4 25-1l6 11c3 5-2 8-7 8H20c-5 0-9-4-6-9z"/><path d="M25 8h14v13l13 24c4 7-1 13-8 13H20c-7 0-12-6-8-13l13-24zM22 8h20"/><circle cx="28" cy="47" r="2.6" fill="' + P + '" stroke="none"/><circle cx="37" cy="44" r="1.8" fill="' + P + '" stroke="none"/>'),
		brush: svg('<path fill="#c98a4b" d="M52 7c5 3 5 6 2 10L35 38l-8-7z"/><path fill="#b9b2a4" d="M27 31l8 7-4 5-9-8z"/><path fill="#3f78b8" d="M22 35l9 8c0 9-9 14-22 14 6-4 5-8 6-12 1-6 3-9 7-10z"/><path d="M18 45c0 3-1 5-3 7"/>'),
		bucket: svg('<path fill="#8a62a8" d="M10 25c-6 4-5 16-5 24 0 5 7 5 7 0 0-6 2-9 8-10z"/><path fill="#cfc7b6" d="M12 24 45 13l9 34c-7 8-19 12-28 9z"/><ellipse cx="28.500" cy="19" rx="17" ry="6.500" transform="rotate(-18 28.500 19)" fill="#8a62a8"/><path d="M15 17C18 3 36 0 43 10"/>'),
		rainbow: svg('<circle cx="32" cy="32" r="27" fill="' + P + '"/><path stroke="none" fill="#d8493c" d="M32 5a27 27 0 0 1 23.400 13.500L32 32z"/><path stroke="none" fill="#e8b13c" d="M55.400 18.500a27 27 0 0 1 0 27L32 32z"/><path stroke="none" fill="#56a064" d="M55.400 45.500A27 27 0 0 1 32 59V32z"/><path stroke="none" fill="#3f78b8" d="M32 59A27 27 0 0 1 8.600 45.500L32 32z"/><path stroke="none" fill="#8a62a8" d="M8.600 45.500a27 27 0 0 1 0-27L32 32z"/><path stroke="none" fill="#5fb9b4" d="M8.600 18.500A27 27 0 0 1 32 5v27z"/><circle cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="7" fill="' + P + '"/>'),
		bomb: svg('<circle cx="29" cy="37" r="21" fill="#4a4540"/><path fill="#8d867b" d="M36 14l10 6-4 7-10-6z"/><path d="M42 16c2-8 8-9 12-6"/><path stroke="#d8493c" d="M55 4l1 3M60 10l-3 1M59 17l-3-2M48 5l2 2"/><path stroke="' + P + '" d="M15 36c0-7 4-11 9-12"/>'),
		fire: svg('<path fill="#d8493c" d="M33 4c2 10 20 16 20 34 0 13-9 21-21 21S11 51 11 39c0-8 4-12 7-17 1 5 3 7 6 8-1-10 3-19 9-26z"/><path fill="#e8b13c" d="M33 29c2 6 9 9 9 17 0 7-4 11-10 11s-10-4-10-10c0-4 2-6 4-9 1 3 2 4 4 4-1-5 0-9 3-13z"/>'),
		coin: svg('<circle cx="32" cy="32" r="25" fill="#e8b13c"/><circle cx="32" cy="32" r="17" stroke-width="2.200"/><path d="M32 23c-5 6-8 9-8 13a8 8 0 0 0 16 0c0-4-3-7-8-13z" fill="' + P + '" stroke-width="2.600"/>'),
		purse: svg('<circle cx="32" cy="32" r="29" fill="#f1dfb4"/><path fill="#c9803f" d="M22 24h20c7 6 11 14 9 22-1 6-6 8-19 8s-18-2-19-8c-2-8 2-16 9-22z"/><path fill="#e8b13c" d="M20 18c4 2 6-2 12-2s8 4 12 2l-3 7H23z"/><circle cx="32" cy="40" r="6.500" fill="#e8b13c" stroke-width="2.600"/>'),
		stone: svg('<path fill="#a59d90" d="M20 6 42 4l15 15 3 19-12 18-22 5L8 48 4 27z"/><path stroke-width="2.400" d="M20 6l6 14-9 9L4 27M26 20l18 2 13-3M44 22l4 16-9 9 9 9M39 47l-13-3-9-15M26 44l0 17"/>'),
		aim: svg('<circle cx="42" cy="15" r="9.500" fill="' + P + '"/><path stroke="#e8b13c" stroke-width="7" stroke-dasharray=".1 11.500" d="M32 59 12 34l19-17"/><path d="M8 24v20"/>'),
		undo: svg('<path stroke="currentColor" stroke-width="5" d="M21 12 8 25l13 13M9 25h28a14.500 14.500 0 0 1 0 29H20"/>'),
		hint: svg('<path fill="#e8b13c" d="M32 6a19 19 0 0 0-11 34.500V47h22v-6.500A19 19 0 0 0 32 6z"/><path fill="#cfc7b6" d="M23 47h18v7c0 3-4 5-9 5s-9-2-9-5z"/><path stroke-width="2.600" d="M27 30l5 5 5-5M32 35v11"/>'),
		look: svg('<path fill="' + P + '" d="M32 7C16 7 5 18 5 32s11 25 25 25c6 0 6-5 4-8-3-5 0-9 5-9h9c7 0 11-4 11-10C59 16 47 7 32 7z"/><circle cx="19" cy="26" r="4.500" fill="#d8493c" stroke-width="2.400"/><circle cx="31" cy="18" r="4.500" fill="#e8b13c" stroke-width="2.400"/><circle cx="45" cy="23" r="4.500" fill="#3f78b8" stroke-width="2.400"/><circle cx="18" cy="40" r="4.500" fill="#56a064" stroke-width="2.400"/>')
	};
	function noise(n) { var x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
	/* a circle as a pen draws it: not quite round, the ends overlap a little */
	function wobble(c, x, y, r, seed, amount) {
		var n = 9, i, pts = []; for (i = 0; i < n; i++) { var a = i / n * Math.PI * 2 + noise(seed) * 6, q = r * (1 + (noise(seed * 9 + i) - 0.5) * (amount == null ? 0.05 : amount)); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
		c.beginPath();
		for (i = 0; i <= n; i++) { var p = pts[i % n], w = pts[(i + 1) % n], mx = (p[0] + w[0]) / 2, my = (p[1] + w[1]) / 2, k = 1.055; mx = x + (mx - x) * k; my = y + (my - y) * k; if (!i) c.moveTo(mx, my); else c.quadraticCurveTo(x + (p[0] - x) * k, y + (p[1] - y) * k, mx, my); }
	}
	/* the page: warm paper (or a dark blue one), fibres, and loose pencil bubbles near the edges */
	function paper(c, w, h, dark) {
		var i, x, y, s = Math.max(120, Math.min(w, h)); c.save();
		c.fillStyle = dark ? "#1f2b33" : "#efe5d0"; c.fillRect(0, 0, w, h); c.lineCap = "round";
		c.strokeStyle = dark ? "rgba(255,255,255,0.05)" : "rgba(110,80,40,0.10)"; c.lineWidth = 1;
		for (i = 0; i < Math.min(420, w * h / 1600); i++) { x = noise(i + 1) * w; y = noise(i + 700) * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (noise(i + 90) - 0.5) * 11, y + (noise(i + 31) - 0.5) * 11); c.stroke(); }
		c.strokeStyle = dark ? "rgba(246,238,221,0.13)" : "rgba(60,48,38,0.15)";
		for (i = 0; i < Math.min(46, w * h / 9000); i++) { var r = s * (0.02 + noise(i + 5) * 0.06); x = noise(i + 41) * w; y = noise(i + 77) * h; c.lineWidth = 1.4; wobble(c, x, y, r, i + 3, 0.12); c.stroke(); if (r > s * 0.03) { c.beginPath(); c.arc(x, y, r * 0.68, 3.5, 4.5); c.stroke(); } }
		c.restore();
	}
	window.MESDyeInk = { ICON: ICON, uri: function (n) { return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ICON[n]); }, wobble: wobble, paper: paper, K: K, P: P };
})();
