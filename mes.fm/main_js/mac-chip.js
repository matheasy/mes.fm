/* MESMacChip: is this Mac an Apple-chip Mac or an Intel Mac?
   MESMacChip.detect() -> Promise<{os: "mac"|"win"|"", chip: "arm"|"intel"|null, how: string}>
   Chrome / Edge / Brave / Opera tell the CPU type (userAgentData "architecture").
   Elsewhere the graphics card name from WebGL is used ("Apple M2" = Apple chip, "Intel" / "AMD" = Intel Mac).
   Safari hides both ("Apple GPU" on every Mac), so chip stays null there and the page explains how to check. */
(function () {
	function os() { var u = navigator.userAgent; return /Windows/.test(u) ? "win" : /Macintosh|Mac OS X/.test(u) && !/iPhone|iPad/.test(u) ? "mac" : ""; }
	function gpu() {
		try {
			var c = document.createElement("canvas"), g = c.getContext("webgl") || c.getContext("experimental-webgl"); if (!g) return "";
			var e = g.getExtension("WEBGL_debug_renderer_info"), r = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
			var l = g.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); return String(r || "");
		} catch (x) { return ""; }
	}
	function fromGpu(r) { if (/Apple M\d|Apple M |Apple A\d/i.test(r)) return "arm"; if (/Intel|AMD|Radeon|NVIDIA|GeForce/i.test(r)) return "intel"; return null; }
	function detect() {
		var o = os(); if (o !== "mac") return Promise.resolve({ os: o, chip: null, how: "" });
		var ua = navigator.userAgentData;
		var first = ua && ua.getHighEntropyValues ? ua.getHighEntropyValues(["architecture"]).then(function (v) { return v.architecture === "arm" ? "arm" : v.architecture === "x86" ? "intel" : null; }, function () { return null; }) : Promise.resolve(null);
		return first.then(function (c) {
			if (c) return { os: o, chip: c, how: "browser" };
			var g = fromGpu(gpu()); return { os: o, chip: g, how: g ? "graphics" : "" };
		});
	}
	window.MESMacChip = { detect: detect, fromGpu: fromGpu };
})();
