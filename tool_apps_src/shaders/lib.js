/* MESShx: small pure helpers of mes.fm/shaders (node tests: tool_apps_src/shaders-tests.js). */
var MESShx = (function () {
	"use strict";
	var X = {};
	X.RATIOS = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1], "4:5": [4, 5] };
	X.SIZES = [["Small (720p)", 720], ["Full HD (1080p)", 1080], ["4K", 2160]];
	/* size in pixels: `short` = the short side of a 16:9 frame; square and 4:5 use the same short side */
	X.size = function (ratio, short) {
		var r = X.RATIOS[ratio] || X.RATIOS["16:9"], s = +short || 1080, k = s / Math.min(r[0], r[1]), ev = function (v) { return Math.round(v / 2) * 2; };
		return { w: ev(r[0] * k), h: ev(r[1] * k) };
	};
	X.avcCodec = function (w, h, fps) {
		var mbs = Math.ceil(w / 16) * Math.ceil(h / 16), rate = mbs * fps, L = [["28", 8192, 245760], ["2a", 8704, 522240], ["32", 22080, 589824], ["33", 36864, 983040], ["34", 36864, 2073600]];
		for (var i = 0; i < L.length; i++) if (mbs <= L[i][1] && rate <= L[i][2]) return "avc1.6400" + L[i][0];
		return "avc1.640034";
	};
	X.bitrate = function (w, h, fps) { return Math.round(Math.max(2e6, Math.min(6e7, w * h * fps * 0.14))); };
	/* what a clip of `len` ("loop" or seconds) needs: seconds, frames, and how many loops go by from the first to the frame after the last */
	X.clipPlan = function (loopLen, len, fps, seamless) {
		var secs = len === "loop" ? loopLen : +len, frames = Math.max(1, Math.round(secs * fps)), loops = secs / loopLen;
		if (len === "loop") loops = 1;
		else if (seamless) loops = Math.max(1, Math.round(loops));
		return { secs: frames / fps, frames: frames, loops: loops, rate: loops * loopLen / secs };
	};
	/* phase of frame i of a plan, starting at phase p0 */
	X.phase = function (plan, i, p0) { var x = (p0 || 0) + plan.loops * i / plan.frames; x -= Math.floor(x); return x >= 1 ? 0 : x; };
	X.fmt = function (s) { s = Math.max(0, s); return (Math.round(s * 10) / 10).toFixed(1).replace(/\.0$/, "") + " s"; };
	X.fileName = function (name, ratio) { return ("MES " + name + " " + String(ratio || "").replace(":", "x")).replace(/[^\w .-]+/g, "").trim(); };
	/* the quality of the big picture (share of full size) after a frame that took `ms` on average */
	X.quality = function (q, ms) { return ms > 42 ? Math.max(.3, q * .8) : ms < 19 ? Math.min(1, q * 1.08) : q; };
	if (typeof module !== "undefined" && module.exports) module.exports = X;
	return X;
})();
